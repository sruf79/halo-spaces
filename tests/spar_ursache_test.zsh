# Prüfung der festen Grenze der Ursachensuche im Sparmodus (tests/spar-ursache-wache.zsh, spar_ursache_abbruch in
# tests/tagesroutine.sh, Grund in tests/spar-aufwand.zsh fehlversuch (bis 20.12.2026 hochstufen); director 8.12.2026) ohne Claude, ohne Board und ohne Netz.
# Eine Ersatz-„Sitzung“ ist ein perl-Prozess mit „--session-id <id>“ in der Befehlszeile.
# Aufruf: zsh tests/spar_ursache_test.zsh   → je Fall eine Zeile OK/FEHLER, Exitcode 1 bei einem Fehler
emulate -L zsh
HIER=${0:A:h}
T=$(mktemp -d) || exit 1
SITZ=()
trap 'for p in $SITZ; do kill $p 2>/dev/null; done; rm -rf $T' EXIT
FEHLER=0
ok() { print "OK      $1" }
fehler() { print "FEHLER  $1"; FEHLER=1 }
pruefe() { local n=$1; shift; if eval "$@" >/dev/null 2>&1; then ok $n; else fehler $n; fi }
export HALO_WACHE_TAKT=1 HALO_URSACHE_SEK=2

sitzung() {   # <id>: Ersatz-Sitzung starten, PID in $SP
  perl -e 'sleep 60' -- --session-id sid-$1 &
  SP=$!; SITZ+=($SP)
}
wache() {   # <Name> [<Skript>]: Wache im Vordergrund, Exitcode in $WRC
  local w=${2:-$HIER/spar-ursache-wache.zsh}
  zsh $w $T/$1.suche $T/$1.befund sid-$1 $T/$1.abbruch 20 > $T/$1.aus 2>&1; WRC=$?
}

# 1) gewählt, kein Befund → nach der Grenze Marke, Sitzung beendet, Exitcode 3
sitzung a; print -r -- "eintrag PVTI_abc Mail: Probe" > $T/a.suche
wache a
pruefe "ohne Befund: Exitcode 3 und Marke mit Eintrag" '(( WRC == 3 )) && grep -q "eintrag PVTI_abc Mail: Probe" $T/a.abbruch'
sleep 0.3   # pkill ist zugestellt, perl beendet sich sofort
pruefe "ohne Befund: Sitzung beendet (pkill auf --session-id)" '! pgrep -f -- "--session-id sid-a"'

# 2) Befund vor der Grenze → Exitcode 0, keine Marke, Sitzung läuft weiter
sitzung b; print -r -- "eintrag PVTI_b Mail: Probe" > $T/b.suche; print -r -- "befund Ursache belegt" > $T/b.befund
wache b
pruefe "Befund da: Exitcode 0, keine Marke, Sitzung läuft" '(( WRC == 0 )) && [[ ! -e $T/b.abbruch ]] && kill -0 $SP'

# 3) noch kein Eintrag gewählt → die Uhr läuft nicht (nach mehr als der Grenze keine Marke)
sitzung c
zsh $HIER/spar-ursache-wache.zsh $T/c.suche $T/c.befund sid-c $T/c.abbruch 20 >/dev/null 2>&1 &
WP=$!; sleep 4
pruefe "ohne Suchdatei: keine Marke, Sitzung läuft" '[[ ! -e $T/c.abbruch ]] && kill -0 $SP && kill -0 $WP'
kill $WP 2>/dev/null

# 4) Uhr ab dem ersten Sehen der Suchdatei, nicht ab dem Start der Wache
sitzung d
zsh $HIER/spar-ursache-wache.zsh $T/d.suche $T/d.befund sid-d $T/d.abbruch 20 >/dev/null 2>&1 &
WP=$!; sleep 3; print -r -- "eintrag PVTI_d Mail: spät" > $T/d.suche; sleep 1
pruefe "Uhr ab der Wahl: 1 s nach der Wahl noch keine Marke" '[[ ! -e $T/d.abbruch ]] && kill -0 $SP'
sleep 3
pruefe "Uhr ab der Wahl: nach der Grenze Marke" '[[ -s $T/d.abbruch ]]'
kill $WP 2>/dev/null

pruefe "falscher Aufruf: Exitcode 2" 'zsh $HIER/spar-ursache-wache.zsh a b; (( $? == 2 ))'

# 5) spar_ursache_abbruch aus tagesroutine.sh: Ergebnisdatei, Notiz am Eintrag (fehlversuch mit Grund), stash der Reste
cat > $T/aufwand.zsh <<'AW'
print -r -- "$*" >> $AW_LOG
AW
abbruch() {   # <Marke> <Ergebnisdatei>
  ( source <(sed -n '/^spar_ursache_abbruch()/,/^}/p' $HIER/tagesroutine.sh)
    log() { print -r -- "$*" >> $T/tr.log }
    export HALO_SPAR_AUFWAND=$T/aufwand.zsh AW_LOG=$T/aw.log; LOG=$T/tr.log WT=$T/wt HIER=$T REPO=$T
    spar_ursache_abbruch $1 $2 20 )
}
git init -q -b pruef/x $T/wt && print a > $T/wt/f && git -C $T/wt add f && git -C $T/wt -c user.name=t -c user.email=t@t commit -q -m a
print b > $T/wt/f
print -r -- "14:20 eintrag PVTI_abc Mail: Probe" > $T/m.abbruch
print -r -- "zurück halb fertig" > $T/m.erg
abbruch $T/m.abbruch $T/m.erg; ARC=$?
pruefe "Abbruch: Ergebnis nichts_passend mit Grund, Zeile 2 eintrag" '(( ARC == 0 )) && [[ $(sed -n 1p $T/m.erg) == "nichts_passend Ursachensuche nach 20 Min. ohne Befund, Abbruch durch das Skript" && $(sed -n 2p $T/m.erg) == "eintrag PVTI_abc Mail: Probe" ]]'
pruefe "Abbruch: Notiz am Eintrag über fehlversuch mit Grund" 'grep -qx "fehlversuch PVTI_abc Ursachensuche nach 20 Min. ohne Befund, Abbruch durch das Skript" $T/aw.log'
pruefe "Abbruch: Ungespeichertes der Runde mit git stash gesichert, nicht verworfen" '[[ -z $(git -C $T/wt status --porcelain --untracked-files=no) ]] && git -C $T/wt stash list | grep -q "Abbruch Ursachensuche PVTI_abc"'
pruefe "Abbruch: Protokollzeile" 'grep -q "Ursachensuche nach 20 Min. ohne Befund abgebrochen" $T/tr.log'
: > $T/aw.log; print -r -- "erledigt" > $T/n.erg
abbruch $T/keine.abbruch $T/n.erg; ARC=$?
pruefe "Gegenprobe ohne Marke: Rückgabe 1, Ergebnis unverändert, keine Notiz" '(( ARC == 1 )) && [[ $(<$T/n.erg) == erledigt && ! -s $T/aw.log ]]'

# 6) spar-aufwand.zsh fehlversuch <id> <Grund> (seit 20.12.2026 weiter an tests/fehlversuch.zsh neu … sparmodus, W7): Grund steht
#    in der Notiz „Fehlversuch n: <Grund> (sparmodus, <Datum Zeit>)“ (Protokoll und Morgenbrief-Datei hier in $T, nie die echten)
cat > $T/board.json <<'BJ'
{"items": [{"id": "PVTI_abc", "title": "Mail: Probe", "status": "Todo", "typ": "Bug", "body": "Wo: x\nAufwand: 2 · Modell: Sonnet"}]}
BJ
print -r -- 'print -r -- "$*" >> '$T'/board.log' > $T/board.sh
FV=(LOG=$T/fv.log HALO_FV_DATEI=$T/fg.md HALO_PUSH_TROCKEN=1 HALO_SPAR_BOARD=$T/board.json HALO_SPAR_BOARD_SH=$T/board.sh)
env $FV zsh $HIER/spar-aufwand.zsh fehlversuch PVTI_abc "Ursachensuche nach 20 Min. ohne Befund" >/dev/null 2>&1
pruefe "fehlversuch mit Grund: Notiz „Fehlversuch 1: <Grund> (sparmodus, <Zeit>)“, In Progress, Aufwand bleibt" 'grep -q "^notiz PVTI_abc Fehlversuch 1: Ursachensuche nach 20 Min. ohne Befund (sparmodus, [0-9-]* [0-9:]*)$" $T/board.log && grep -qx "status PVTI_abc arbeit" $T/board.log && ! grep -q "^text" $T/board.log'
: > $T/board.log
env $FV zsh $HIER/spar-aufwand.zsh fehlversuch PVTI_abc >/dev/null 2>&1
pruefe "fehlversuch ohne Grund: Notiz „Fehlversuch 1: ohne Grund (sparmodus, <Zeit>)“" 'grep -q "^notiz PVTI_abc Fehlversuch 1: ohne Grund (sparmodus, [0-9-]* [0-9:]*)$" $T/board.log'

# 7) Verdrahtung in tagesroutine.sh: Sparmodus-Runde startet die Wache mit derselben Sitzungs-ID wie die Runde
pruefe "Tagesroutine: runde() nimmt RUNDE_SID, Sparmodus-Runde startet die Wache und wertet die Marke aus" \
  'grep -q "local sid=\${RUNDE_SID:-" $HIER/tagesroutine.sh && grep -q "zsh \$UW \$US \$UB \$RUNDE_SID \$UM \$KONF\[SPAR_URSACHE_MIN\]" $HIER/tagesroutine.sh && grep -q "spar_ursache_abbruch \$UM \$ERG \$KONF\[SPAR_URSACHE_MIN\] && rc=0" $HIER/tagesroutine.sh'
pruefe "Tagesroutine: Schlüssel SPAR_URSACHE_MIN bekannt (Standard 20, in tagesroutine.conf)" \
  'grep -q "SPAR_URSACHE_MIN 20" $HIER/tagesroutine.sh && grep -q "^SPAR_URSACHE_MIN=20 " $HIER/tagesroutine.conf'

# 8) Ergänzung b (director 14.12.2026): Restzeit der Ursachensuche, vorzeitige Aufgabe „Zeit aufgebraucht“ erkennen.
#    Alle Zeiten relativ zu jetzt (uhrzeitunabhängig).
pruefe "Wache schreibt den Beginn der Uhr (<Suchdatei>.beginn, Unix-Sekunden)" '[[ $(<$T/a.suche.beginn) == <-> ]]'
J=$(date +%s)
print -r -- $(( J - 300 )) > $T/r.suche.beginn
pruefe "--rest: 5 Min. nach Beginn bei Grenze 20 → Rest 15 Min." '[[ $(zsh $HIER/spar-ursache-wache.zsh --rest $T/r.suche 20) == "Rest 15 Min. von 20 "* ]]'
pruefe "--rest: Grenze erreicht → Rest 0" 'print -r -- $(( J - 1500 )) > $T/r.suche.beginn; [[ $(zsh $HIER/spar-ursache-wache.zsh --rest $T/r.suche 20) == "Rest 0 Min. von 20 "* ]]'
pruefe "--rest: Uhr noch nicht gestartet → volle Zeit" '[[ $(zsh $HIER/spar-ursache-wache.zsh --rest $T/keine.suche 20) == "Uhr läuft noch nicht"*"volle 20 Min." ]]'
UVF=$(sed -n '/^ursache_vorzeitig()/,/^}/p' $HIER/tagesroutine.sh)
uv() { ( eval "$UVF"; ursache_vorzeitig "$@" ) }
print -r -- $(( J - 300 )) > $T/p.suche.beginn
print -r -- "Ergebnis: zurück. Weitere Kandidaten nicht geprüft (Zeit der Ursachensuche aufgebraucht)." > $T/p.md
print -r -- "zurück PcBik: nicht nachstellbar" > $T/p.erg
pruefe "PcBik 14.12.: nach 5 von 20 Min. mit „Zeit … aufgebraucht“ → vorzeitig 5" '[[ $(uv $T/p.suche $T/p.marke $J 20 $T/p.erg $T/p.md) == "vorzeitig 5" ]]'
pruefe "Gegenprobe: Abbruch durch die Wache (Marke da) → nichts" 'print x > $T/p.marke; [[ -z $(uv $T/p.suche $T/p.marke $J 20 $T/p.erg $T/p.md) ]]; r=$?; rm -f $T/p.marke; (( r == 0 ))'
pruefe "Gegenprobe: 20 Min. erreicht → nichts" 'print -r -- $(( J - 1200 )) > $T/q.suche.beginn; [[ -z $(uv $T/q.suche $T/q.marke $J 20 $T/p.md) ]]'
pruefe "Gegenprobe: ohne Zeit als Grund → nichts" 'print -r -- "zurück Prüfung rot" > $T/o.md; [[ -z $(uv $T/p.suche $T/p.marke $J 20 $T/o.md) ]]'
pruefe "Gegenprobe: Uhr nie gestartet (kein .beginn) → nichts" '[[ -z $(uv $T/x.suche $T/p.marke $J 20 $T/p.md) ]]'
pruefe "Tagesroutine: Beginn-Datei vor der Runde gelöscht, Restzeit im JETZT-Kopf, Prüfung nach der Runde" \
  'grep -q "rm -f \$US \$US.beginn \$UB \$UM" $HIER/tagesroutine.sh && grep -q "Restzeit: zsh tests/spar-ursache-wache.zsh --rest \$US" $HIER/tagesroutine.sh && grep -q "UV=\$(ursache_vorzeitig \$US \$UM" $HIER/tagesroutine.sh'
pruefe "Auftrag: volle 20 Minuten, nie vorher wegen der Zeit aufgeben, Vermutung ist kein Befund" \
  'grep -q "nie vor dem" $HIER/tagesroutine-auftrag.md && grep -q "Eine Vermutung ist kein Befund" $HIER/tagesroutine-auftrag.md && grep -q "spar-ursache-wache.zsh --rest" $HIER/tagesroutine-auftrag.md'
# Rote Gegenprobe zu 8: ursache_vorzeitig, die nie meldet, muss den PcBik-Fall rot machen
UVF_ECHT=$UVF; UVF=${UVF//print -r -- \"vorzeitig \$n\"/:}
if [[ $UVF == $UVF_ECHT ]]; then fehler "Gegenprobe vorzeitig: Ersetzung greift nicht"
elif [[ $(uv $T/p.suche $T/p.marke $J 20 $T/p.erg $T/p.md) == "vorzeitig 5" ]]; then fehler "Gegenprobe vorzeitig: Prüfung wäre grün"
else ok "Gegenprobe vorzeitig ohne Meldung: Prüfung erkennt den Fehler"; fi
UVF=$UVF_ECHT

# Rote Gegenprobe: verdorbene Wache (bricht nie ab) muss Fall 1 rot machen
sed -e 's/print -r -- "$(date +%H:%M) $(head -1 $SUCHE)" > $MARKE/:/' $HIER/spar-ursache-wache.zsh > $T/mut.zsh
if cmp -s $HIER/spar-ursache-wache.zsh $T/mut.zsh; then fehler "Gegenprobe Wache: Ersetzung greift nicht"
else
  sitzung g; print -r -- "eintrag PVTI_g x" > $T/g.suche; wache g $T/mut.zsh
  if [[ -s $T/g.abbruch ]]; then fehler "Gegenprobe Wache ohne Marke: Prüfung wäre grün"; else ok "Gegenprobe Wache ohne Marke: Prüfung erkennt den Fehler"; fi
fi
exit $FEHLER
