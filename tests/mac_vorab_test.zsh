#!/bin/zsh
# Prüft den Mac-Lauf vorab der Tagesroutine (RAS5Y): macvorab_faellig, macvorab_entscheiden, macvorab_zustand und
# macvorab_schritt aus tests/tagesroutine.sh. Ohne Claude, ohne Thunderbird, ohne Netz (gh-Attrappe, Attrappen-Repo).
#   zsh tests/mac_vorab_test.zsh   eine Zeile OK/FEHLER je Fall, Exitcode 1 bei einem Fehler
emulate -L zsh
HIER=${0:A:h}
SKRIPT=$HIER/tagesroutine.sh
T=$(mktemp -d) || exit 1
T=${T:A}
trap 'rm -rf $T' EXIT
FEHLER=0
pruefe() {   # <Name> <Ausgabe> <Muster …> (mit „!“ vorne: darf nicht vorkommen)
  local name=$1 aus=$2 m; shift 2
  for m in "$@"; do
    if [[ $m == '!'* ]]; then
      print -r -- "$aus" | grep -qE -- "${m#!}" || continue
      print -r -- "FEHLER  $name – unerwartet: ${m#!}"
    else
      print -r -- "$aus" | grep -qE -- "$m" && continue
      print -r -- "FEHLER  $name – fehlt: $m"
    fi
    FEHLER=1; print -r -- "$aus" | sed 's/^/    /' | head -20; return
  done
  print -r -- "OK      $name"
}
FN=$(sed -n '/^macvorab_faellig() {/,/^}/p;/^macvorab_entscheiden() {/,/^}/p;/^macvorab_zustand() {/,/^}/p;/^macvorab_schritt() {/,/^}/p;/^macvorab_mac_gestartet() /p;/^macvorab_jobs() {/,/^}/p;/^macvorab_melden() {/,/^}/p;/^macvorab_beleg() {/,/^}/p;/^macvorab_nachpruefen() {/,/^}/p' $SKRIPT)
[[ -n $FN ]] || { print "FEHLER  Funktionen macvorab_* fehlen in tagesroutine.sh"; exit 1 }
typeset -A KONF; KONF=(MACVORAB an MACVORAB_BEGINN 11:00 MACVORAB_LETZTER 11:45 MACVORAB_MIN_COMMITS 3)   # Standard-Schwellen
eval $FN
rahmen() { :; }
ts() { date -j -f '%F %H:%M:%S' "$1" +%s; }
fa() { ( rahmen; macvorab_faellig $(ts "2026-12-15 $1:00") 2026-12-15 ${2:-0} ) }
pruefe "fällig: 10:59 → spaeter" "$(fa 10:59)" '^spaeter$'
pruefe "fällig: 11:00 → jetzt" "$(fa 11:00)" '^jetzt$'
pruefe "fällig: 11:45 → jetzt" "$(fa 11:45)" '^jetzt$'
pruefe "fällig: 11:46 → nein" "$(fa 11:46)" '^nein nach 11:45'
pruefe "fällig: zwei Starts heute → nein" "$(fa 11:10 2)" '^nein heute schon 2 Starts'
pruefe "fällig: ein Start heute → noch jetzt" "$(fa 11:10 1)" '^jetzt$'
pruefe "fällig: Schalter aus → nein (Gegenprobe zum Schalter)" "$( ( rahmen; KONF[MACVORAB]=aus; macvorab_faellig $(ts '2026-12-15 11:10:00') 2026-12-15 0 ) )" '^nein Schalter MACVORAB aus'
en() { ( rahmen; macvorab_entscheiden $1 $2 ) }
pruefe "entscheiden: 3 Commits, roter Lauf → anstossen" "$(en 3 rot)" '^anstossen$'
pruefe "entscheiden: 2 Commits → nein (Gegenprobe: unter der Schwelle)" "$(en 2 rot)" '^nein nur 2 Produkt-Commits'
pruefe "entscheiden: grüner Mac-Lauf → nein" "$(en 5 mac_gruen)" '^nein zum Stand liegt schon ein grüner Mac-Lauf'
pruefe "entscheiden: Lauf läuft → nein" "$(en 5 laeuft)" '^nein der Push-Lauf zum Stand läuft noch'
pruefe "entscheiden: kein Push-Lauf → nein (kein workflow_dispatch, Release-Bedingung unverändert)" "$(en 5 kein_lauf)" '^nein kein Push-Lauf zum Stand' '!anstossen'
pruefe "entscheiden: grün ohne Mac-Job → nein (kein Endlos-Neustart)" "$(en 5 ohne_mac)" '^nein der Push-Lauf ist grün, aber ohne Mac-Job'
pruefe "entscheiden: unbekannter Zustand → nein" "$(en 5 quark)" '^nein Zustand unbekannt'

# gh-Attrappe: GH_LAUF „<id> <status> <conclusion>“ (leer = kein Lauf), GH_MAC = Schlussfolgerung des Mac-Jobs; rerun wird protokolliert
mkdir -p $T/bin
cat > $T/bin/gh <<'GH'
#!/bin/zsh
case $1 in
  run) case $2 in
    list) [[ -n $GH_LAUF ]] && print -r -- "$GH_LAUF" ;;
    view) if [[ "$*" == *@tsv* ]]; then print -r -- "$GH_JOBS"; else print -r -- ${GH_MAC:--}; fi ;;
    rerun) print -r -- "RERUN $*" >> $GH_PROTOKOLL ;;
  esac ;;
esac
GH
chmod +x $T/bin/gh
zu() { ( rahmen; PATH=$T/bin:$PATH GH_LAUF=$1 GH_MAC=$2 macvorab_zustand abc1234 ) }
pruefe "Zustand: kein Lauf" "$(zu '' '')" '^kein_lauf -$'
pruefe "Zustand: Lauf läuft" "$(zu '7 in_progress ' '')" '^laeuft 7$'
pruefe "Zustand: grün mit grünem Mac" "$(zu '7 completed success' success)" '^mac_gruen 7$'
pruefe "Zustand: grün ohne Mac-Job" "$(zu '7 completed success' skipped)" '^ohne_mac 7$'
pruefe "Zustand: Linux rot, Mac übersprungen" "$(zu '7 completed failure' skipped)" '^rot 7$'
pruefe "Zustand: Mac rot" "$(zu '7 completed failure' failure)" '^rot 7$'

# Schritt mit Attrappen-Repo (lokaler origin): 3 Produkt-Commits nach dem Tag
R=$T/repo O=$T/origin.git
git init -q --bare $O; git init -q -b main $R
git -C $R config user.email t@t; git -C $R config user.name t
git -C $R remote add origin $O
mkdir -p $R/extension; print a > $R/extension/a.js; git -C $R add .; git -C $R commit -qm start; git -C $R tag v1.0.0
for i in 1 2 3; do print $i >> $R/extension/a.js; git -C $R commit -qam "p$i"; done
git -C $R push -q origin main
schritt() {   # <GH_LAUF> <GH_MAC> <Uhrzeit> [<Jobs des neuen Versuchs, \n-getrennt>] → Protokoll und Meldungen
  : > $T/prot; rm -f $T/mac-vorab.log $T/neon.log
  ( rahmen; UHR=$3; export GH_PROTOKOLL=$T/prot GH_LAUF=$1 GH_MAC=$2 GH_JOBS=$4; MV_WARTEN=0 DIR=$T; an_neon() { print -r -- "NEON $*" >> $T/neon.log }; sleep() { :; }; PATH=$T/bin:$PATH GH_PROTOKOLL=$T/prot GH_LAUF=$1 GH_MAC=$2 REPO=$R TAG=2026-12-15 LOG=/dev/null
    date() { if [[ $1 == +%s ]]; then command date -j -f '%F %H:%M:%S' "2026-12-15 $UHR:00" +%s; else command date "$@"; fi }
    tagrel_info() { print -r -- "INFO $*" }; log() { print -r -- "LOG $*" }
    macvorab_schritt; macvorab_schritt   # zweiter Aufruf: derselbe Stand darf nicht noch einmal starten
  ); cat $T/prot $T/neon.log 2>/dev/null
}
pruefe "Schritt: roter Push-Lauf, 11:10 → ein Neustart" "$(schritt '9 completed failure' skipped 11:10 2>&1)" \
  'RERUN run rerun 9 -R sruf79/halo-spaces --failed' 'INFO Mac-Lauf vorab: Push-Lauf 9 zu .* neu gestartet \(3 Produkt-Commits'
pruefe "Schritt: nur ein Neustart trotz zweiten Aufrufs" "$(schritt '9 completed failure' skipped 11:10 2>&1 | grep -c '^RERUN')" '^1$'
pruefe "Schritt: 10:30 (zu früh) → kein Neustart" "$(schritt '9 completed failure' skipped 10:30 2>&1)" '!RERUN'
pruefe "Schritt: 12:00 (zu spät) → kein Neustart" "$(schritt '9 completed failure' skipped 12:00 2>&1)" '!RERUN'
pruefe "Schritt: grüner Mac-Lauf → kein Neustart, Grund im Protokoll" "$(schritt '9 completed success' success 11:10 2>&1)" '!RERUN' 'LOG Mac-Lauf vorab: kein Start für .*grüner Mac-Lauf'
pruefe "Schritt: kein Push-Lauf → kein Neustart" "$(schritt '' '' 11:10 2>&1)" '!RERUN' 'kein Push-Lauf zum Stand'
# Beleg nach dem Neustart: Jobs des neuen Versuchs; „mac“ nicht gestartet → Meldung an neon, Zeile für den Morgenbrief, kein weiterer Start
J=$'linux (esr)\tcompleted\tsuccess\nmac\tqueued\t'
pruefe "Beleg: mac gestartet (wartet) → keine Meldung, Jobs im Protokoll" "$(schritt '9 completed failure' skipped 11:10 "$J" 2>&1; cat $T/mac-vorab.log 2>/dev/null)" 'RERUN' 'LOG Mac-Lauf vorab: Jobs von Lauf 9: linux \(esr\) completed success; mac queued' '!NEON' '!kein-mac'
pruefe "Gegenprobe Beleg: Job mac fehlt im neuen Versuch → Meldung an neon und Zeile im Morgenbrief-Protokoll" "$(schritt '9 completed failure' skipped 11:10 $'linux (esr)\tqueued\t' 2>&1; cat $T/mac-vorab.log)" 'NEON Mac-Lauf vorab: Push-Lauf 9 .*Job „mac“ ist im neuen Versuch nicht gestartet \(fehlt\)' 'kein-mac 9 .* fehlt'
pruefe "Gegenprobe Beleg: Job mac übersprungen → Meldung" "$(schritt '9 completed failure' skipped 11:10 $'linux (esr)\tcompleted\tfailure\nmac\tcompleted\tskipped' 2>&1)" 'NEON .*\(übersprungen\)'
pruefe "Beleg: nach der Meldung heute kein weiterer Start (nur ein RERUN, nur eine Meldung)" "$(schritt '9 completed failure' skipped 11:10 $'linux (esr)\tqueued\t' 2>&1 | grep -c '^RERUN\|^NEON')" '^2$'
# später: Lauf fertig, Mac-Job übersprungen → Meldung (nachpruefen)
np() { rm -f $T/neon.log; ( rahmen; export GH_PROTOKOLL=$T/prot GH_JOBS=$1; PATH=$T/bin:$PATH; DIR=$T; LOG=/dev/null; tagrel_info() { print -r -- "INFO $*" }; log() { :; }; an_neon() { print -r -- "NEON $*" >> $T/neon.log }; MV_OFFEN=(9:abc1234); macvorab_nachpruefen; print -r -- "offen=${#MV_OFFEN}" ); cat $T/neon.log 2>/dev/null }
pruefe "Nachprüfung: Lauf fertig, mac grün → keine Meldung, nichts mehr offen" "$(np $'linux\tcompleted\tsuccess\nmac\tcompleted\tsuccess')" '!NEON' '^offen=0$'
pruefe "Nachprüfung: Lauf läuft noch → bleibt offen, keine Meldung" "$(np $'linux\tin_progress\t\nmac\tqueued\t')" '!NEON' '^offen=1$'
pruefe "Gegenprobe Nachprüfung: Lauf fertig, mac übersprungen → Meldung" "$(np $'linux\tcompleted\tfailure\nmac\tcompleted\tskipped')" 'NEON .*Lauf beendet ohne Mac-Job'

# nur ein Produkt-Commit seit dem Release: unter der Schwelle
git -C $R tag v1.0.1 HEAD~1
pruefe "Schritt: nur 1 Produkt-Commit seit dem Release → kein Neustart" "$(schritt '9 completed failure' skipped 11:10 2>&1)" '!RERUN' 'nur 1 Produkt-Commits'

# Verdrahtung: vor tagrel_schritt in der Schleife, Schalter in KONF und Trockenlauf
SKRIPTTEXT=$(<$SKRIPT)
if [[ $SKRIPTTEXT == *'if GRUND=$(belegt_tag); then log "belegt nach'*'macvorab_schritt   #'*'tagrel_schritt; case $? in (1) continue'* \
   && $SKRIPTTEXT == *'MACVORAB an  MACVORAB_BEGINN 11:00  MACVORAB_LETZTER 11:45  MACVORAB_MIN_COMMITS 3'* && $SKRIPTTEXT == *'Mac-Lauf vorab: $KONF[MACVORAB]'* ]]; then
  print "OK      Mac-Lauf vorab in der Schleife: nach belegt_tag, vor dem Tag-Release; Schwellen in KONF; Zeile im Trockenlauf"
else print "FEHLER  Mac-Lauf vorab: Verdrahtung nicht gefunden"; FEHLER=1; fi
exit $FEHLER
