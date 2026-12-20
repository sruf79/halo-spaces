# Prüfung von tests/sitzungen-leeren.sh ohne Claude, ohne Netz, ohne tmux, im Wegwerf-Ordner:
# Sitzungsdateien, Berichte, Stand-Dateien und tmux sind nachgebaut; echte Sitzungen bleiben unberührt.
# Aufruf: zsh tests/sitzungen_leeren_test.zsh   → je Fall eine Zeile OK/FEHLER, Exitcode 1 bei einem Fehler
emulate -L zsh
HIER=${0:A:h}
T=$(mktemp -d) || exit 1
trap 'rm -rf $T' EXIT
FEHLER=0
ok() { print "OK      $1" }
fehler() { print "FEHLER  $1"; FEHLER=1 }
pruefe() { # <Name> <Bedingung>
  local n=$1; shift
  if eval "$@" >/dev/null 2>&1; then ok $n; else fehler $n; fi
}
K_ALT=11111111-0000-4000-8000-000000000000 K_NEU=22222222-0000-4000-8000-000000000000
# tmux-Ersatz: schreibt die Aufrufe mit; bei „Enter“ bekommt die Sitzung (außer bei TMUX_STUMM) eine neue Kennung
cat > $T/tmux <<'E'
#!/bin/zsh
print -r -- "$*" >> $T_DIR/tmux.args
if [[ ${@[-1]} == Enter && -z $TMUX_STUMM ]]; then
  name=${${2#halo-}}
  sed -i '' "s/$K_ALT/$K_NEU/" $T_DIR/c/sessions/$name.json
  # wie tests/neon-hook.sh nach /clear: Startzeile mit Rolle und Größe (nicht bei TMUX_OHNE_HOOK)
  case $name in (neon) r=neon ;; (neon-board) r=board ;; (designer) r=designer ;; (comms) r=github ;; (*) r= ;; esac
  [[ -n $r && -z $TMUX_OHNE_HOOK ]] && print -r -- "$(date +%s) $r clear ${TMUX_HOOK_BYTES:-3000}" >> $T_DIR/n/hook-start.log
fi
exit 0
E
chmod +x $T/tmux
neu() {   # frische Umgebung je Fall: Dienstag 1.12.2026 00:30 (im Fenster 00:00 bis 01:15)
  rm -rf $T/n $T/b $T/a $T/c $T/repo $T/tmux.args $T/orga $T/director $T/ordner
  unset HALO_LEEREN_BELEGT
  mkdir -p $T/orga $T/director $T/n $T/b $T/a $T/c/sessions $T/c/projects/-ordner $T/repo/.claude
  export T_DIR=$T K_ALT K_NEU HALO_NACHT_DIR=$T/n HALO_BERICHTE_DIR=$T/b HALO_NEON_STAND=$T/a HALO_CLAUDE_DIR=$T/c \
    HALO_TMUX=$T/tmux HALO_PAUSEN_DATEI=$T/n/pausen.txt HALO_UEBERSPRUNGEN_LOG=$T/n/uebersprungen.log \
    HALO_ORGA_DIR=$T/orga HALO_DIRECTOR_DIR=$T/director HALO_INSPECTOR_DIR=$T/inspector HALO_DESIGNER_DIR=$T/designer \
    HALO_GITHUB_DIR=$T/github HALO_LEEREN_OHNE_PS=1 HALO_LEEREN_BELEGT=1 HALO_VOLLDAMPF_DATEI=$T/n/volldampf.txt \
    HALO_VOLLDAMPF_BEENDET=$T/n/volldampf-beendet.txt HALO_WOCHENANKER=$T/n/wochenanker.txt HALO_TERMINE=$T/n/termine.txt HALO_IN_ARBEIT=$T/n/in-arbeit.tsv HALO_LEEREN_TAKT=0 HALO_LEEREN_WARTEN=3 HALO_LEEREN_TIPP_PAUSE=0 \
    HALO_LEEREN_ZEIT="2026-12-01 00:30 2" HALO_LEEREN_SITZUNGEN=orga HALO_PUSH_TROCKEN=1 HALO_HANDELN_LOG=$T/n/handeln.log
  unset TMUX_STUMM TMUX_OHNE_HOOK TMUX_HOOK_BYTES HALO_LEEREN_RUHE HALO_JETZT
  : > $T/b/2026-12-01-nachtlauf.md
  print -r -- '{"hooks":"neon-hook.sh"}' > $T/repo/.claude/settings.json
  mkdir -p $T/ordner; print -r -- "Rolle orga (Probe)" > $T/ordner/CLAUDE.md
}
sitz() {  # <Name> <Status> <Sekunden seit Statusänderung> [ohne-tmux]: lebende Sitzung (pid dieses Tests)
  local ms=$(( ($(date +%s) - $3) * 1000 )) tm="\"tmux\":\"halo-$1:@0.%0\","
  [[ -n $4 ]] && tm=
  print -r -- "{\"pid\":$$,\"sessionId\":\"$K_ALT\",\"cwd\":\"$T/ordner\",\"kind\":\"interactive\",$tm\"name\":\"$1\",\"status\":\"$2\",\"statusUpdatedAt\":$ms}" > $T/c/sessions/$1.json
}
ts_vor() { date -u -v-${1}S +%Y-%m-%dT%H:%M:%S.000Z 2>/dev/null || date -u -d "$1 seconds ago" +%Y-%m-%dT%H:%M:%S.000Z; }   # <Sekunden>: Zeitstempel wie im Verlauf (UTC)
lauf() { zsh $HIER/sitzungen-leeren.sh "$@" $T/repo >$T/aus 2>&1 }
zeile() { grep -q -- "$1" $T/n/sitzungen-leeren.log 2>/dev/null }
getippt() { [[ -e $T/tmux.args ]] }
getippt_fuer() { grep -q -- "-L halo-$1 " $T/tmux.args 2>/dev/null }

neu; sitz orga idle 3600
lauf
pruefe "Trockenlauf: frei wird nur vermerkt" 'zeile "TROCKEN würde leeren orga" && ! getippt'
pruefe "Trockenlauf: eigene Marke, keine scharfe" '[[ -e $T/n/leeren-orga.heute.trocken && ! -e $T/n/leeren-orga.heute ]]'
lauf
pruefe "Trockenlauf: je Tag nur eine Zeile" '(( $(grep -c orga $T/n/sitzungen-leeren.log) == 1 ))'

neu; sitz orga idle 3600
lauf --scharf
pruefe "scharf: /clear und Enter ins tmux der Sitzung" 'grep -q -- "-L halo-orga send-keys -t =halo-orga: -l /clear" $T/tmux.args && grep -q "Enter$" $T/tmux.args'
pruefe "scharf: Zeile geleert mit alter und neuer Kennung" 'zeile "geleert orga (Gespräch 11111111 -> 22222222"'
pruefe "scharf: neue Kennung für den Aufpasser gemerkt" '[[ $(<$T/n/sitzung-orga.id) == $K_NEU ]]'
pruefe "scharf: alte und neue Kennung voll zum Rückholen vermerkt (Bedingung 11)" '[[ $(cut -f2-4 $T/n/sitzungen-leeren-gespraeche.tsv) == "orga	$K_ALT	$K_NEU" ]]'
rm -f $T/tmux.args; sed -i '' "s/$K_NEU/$K_ALT/" $T/c/sessions/orga.json
lauf --scharf
pruefe "scharf: höchstens einmal je Tag" '! getippt'
HALO_LEEREN_ZEIT="2026-12-02 00:30 3"; : > $T/b/2026-12-02-nachtlauf.md
lauf --scharf
pruefe "scharf: am nächsten Tag wieder" 'getippt'


neu; sitz orga busy 3600
lauf --scharf
pruefe "mitten in einer Runde: wartet" '! getippt'
neu; sitz orga idle 300
lauf --scharf
pruefe "erst kurz ruhig: wartet" '! getippt'
HALO_LEEREN_ZEIT="2026-12-01 09:00 2" lauf --scharf
pruefe "erst kurz ruhig bis Fensterende: Grund im Protokoll" 'zeile "übersprungen orga erst seit 5 min ruhig"'
gz() { grep -q -- "$1" $T/n/sitzungen-leeren-gruende.log 2>/dev/null }
neu; sitz orga idle 300
lauf --scharf
pruefe "Grund je Lauf: wartende Sitzung bekommt eine Zeile mit Grund, Protokoll bleibt leer" 'gz "orga übersprungen erst seit 5 min ruhig.* (nächster Versuch in 30 Minuten)" && [[ ! -s $T/n/sitzungen-leeren.log ]]'
neu; sitz orga idle 3600
lauf
pruefe "Grund je Lauf: Trockenlauf mit TROCKEN und würde leeren" 'gz " TROCKEN orga würde leeren alle Bedingungen erfüllt"'
lauf
pruefe "Grund je Lauf: zweiter Lauf am Tag nennt den Grund statt zu schweigen" 'gz "orga übersprungen heute schon erledigt"'
neu; sitz orga idle 3600
lauf --scharf
pruefe "Grund je Lauf: scharf geleert mit Kennungen" 'gz " orga geleert alle Bedingungen erfüllt, Kennung 11111111 -> 22222222" && ! gz TROCKEN'
neu; sitz orga idle 3600; mkdir -p $T/c/projects/${T//[\/.]/-}-ordner/$K_ALT/subagents; print -r -- "{\"type\":\"assistant\",\"timestamp\":\"$(ts_vor 60)\"}" > $T/c/projects/${T//[\/.]/-}-ordner/$K_ALT/subagents/a.jsonl
lauf --scharf
pruefe "Unteragent schrieb gerade (Eintrag mit Zeit vor 1 min): wartet" '! getippt'
# Gegenprobe: frische Dateizeit, aber nur Zeilen ohne Zeitstempel und der letzte Eintrag mit Zeit ist alt: geleert (Maintainer 16.12.2026)
neu; sitz orga idle 3600; mkdir -p $T/c/projects/${T//[\/.]/-}-ordner/$K_ALT/subagents
print -r -- "{\"type\":\"assistant\",\"timestamp\":\"$(ts_vor 7200)\"}" > $T/c/projects/${T//[\/.]/-}-ordner/$K_ALT/subagents/a.jsonl
print -r -- "{\"type\":\"file-history-snapshot\"}" >> $T/c/projects/${T//[\/.]/-}-ordner/$K_ALT/subagents/a.jsonl
print -r -- "{\"type\":\"artifact-autoreact-ledger\"}" >> $T/c/projects/${T//[\/.]/-}-ordner/$K_ALT/subagents/a.jsonl
lauf --scharf
pruefe "frische Dateizeit, nur Zeilen ohne Zeit neu: geleert" 'zeile "geleert orga"'
neu; sitz orga idle 3600; mkdir -p $T/c/projects/${T//[\/.]/-}-ordner/$K_ALT/subagents; print -r -- "{\"type\":\"assistant\",\"timestamp\":\"$(ts_vor 60)\"}" > $T/c/projects/${T//[\/.]/-}-ordner/$K_ALT/subagents/a.jsonl
touch -t 202611300100 $T/c/projects/${T//[\/.]/-}-ordner/$K_ALT/subagents/a.jsonl
lauf --scharf
pruefe "Unteragent längst fertig: geleert" 'zeile "geleert orga"'

neu; sitz orga idle 3600; export HALO_LEEREN_BELEGT="Mac mini belegt: CI-Lauf auf dem GitHub-Runner"
lauf --scharf
pruefe "abgekoppelte Arbeit (CI, Testlauf, VM, kurz.sh): wartet (B6)" '! getippt'
HALO_LEEREN_ZEIT="2026-12-01 09:00 2" lauf --scharf
pruefe "abgekoppelte Arbeit: Grund im Protokoll" 'zeile "übersprungen orga Mac mini belegt: CI-Lauf"'
# Prozessbaum: ein Befehl der Sitzung als Enkel (Shell-Abbild), nicht nur als Kind
mkdir -p $T/shell-snapshots; print 'sleep 30' > $T/shell-snapshots/probe.sh; print "sh $T/shell-snapshots/probe.sh & wait" > $T/mitte.sh
zsh -c "zsh $T/mitte.sh; :" & BAUM=$!
sleep 30 & FREMD=$!
sleep 1   # Prozesse anlaufen lassen (kurz, kein Warten auf eine Bedingung möglich)
pruefe "Befehl als Enkel der Sitzung wird erkannt (B6)" "HALO_LEEREN_OHNE_PS= HALO_LEEREN_TEST=1 zsh -c 'source $HIER/sitzungen-leeren.sh; befehl_laeuft $BAUM'"
pruefe "fremder Prozessbaum zählt nicht" "! HALO_LEEREN_OHNE_PS= HALO_LEEREN_TEST=1 zsh -c 'source $HIER/sitzungen-leeren.sh; befehl_laeuft $FREMD'"
kill $BAUM $FREMD 2>/dev/null; pkill -f "$T/shell-snapshots/probe.sh" 2>/dev/null

neu; sitz orga idle 3600 ohne-tmux
lauf --scharf
pruefe "alte Startart: nichts getippt" '! getippt'
HALO_LEEREN_ZEIT="2026-12-01 09:00 2" lauf --scharf
pruefe "alte Startart: übersprungen mit Grund" 'zeile "übersprungen orga läuft noch in der alten Startart"'
neu; sitz orga idle 3600 ohne-tmux
lauf
pruefe "alte Startart im Trockenlauf: alle Bedingungen bewertet, Startart vermerkt (B4)" 'zeile "TROCKEN würde leeren orga (Gespräch 11111111, ruhig seit 60 min) – läuft noch in der alten Startart" && ! getippt'
neu; sitz orga busy 3600 ohne-tmux
HALO_LEEREN_ZEIT="2026-12-01 09:00 2" lauf
pruefe "alte Startart im Trockenlauf: echter Grund statt nur Startart" 'zeile "TROCKEN übersprungen orga arbeitet gerade"'
neu
HALO_LEEREN_ZEIT="2026-12-01 09:00 2" lauf --scharf
pruefe "Sitzung läuft nicht: übersprungen mit Grund" 'zeile "übersprungen orga Sitzung läuft nicht"'

neu; export HALO_LEEREN_SITZUNGEN=neon HALO_LEEREN_ZEIT="2026-12-01 00:30 2"; sitz neon idle 3600
print -r -- "- #7 | 01.12. 08:00 | von Test | Probe | Stand: angenommen" > $T/a/neon-stand.md
lauf --scharf
pruefe "neon: offener Auftrag ohne Stand-Notiz hält auf" '! getippt'
rm $T/a/neon-stand.md
lauf --scharf
pruefe "neon: keine offenen Aufträge, geleert" 'zeile "geleert neon"'
neu; export HALO_LEEREN_SITZUNGEN=neon HALO_LEEREN_ZEIT="2026-12-01 00:30 2"; sitz neon idle 3600; rm $T/repo/.claude/settings.json
lauf --scharf
pruefe "neon: ohne SessionStart-Hook kein Leeren" '! getippt'

neu; sitz orga idle 3600
printf '%s\n' "# orga" "| Wann | Was |" "| Do 3.12. | gestern |" "| ERLEDIGT 1.12. | fertig |" > $T/orga/offen.md
printf '%s\n' "## Offen" "| 2.12. | morgen |" "## Erledigt" "| 1.12. | alter Punkt |" > $T/orga/stand.md
lauf --scharf
pruefe "orga: Merkliste ohne heutiges Offenes, geleert (B3)" 'zeile "geleert orga"'
neu; sitz orga idle 3600
printf '%s\n' "## Offen" "| Di 1.12. 12:00 | Antwort an director |" > $T/orga/stand.md
lauf --scharf
pruefe "orga: heute Offenes in stand.md hält nicht mehr auf, geleert (Maintainer 16.12.2026)" 'zeile "geleert orga" && getippt'
neu; sitz orga idle 3600
printf '%s\n' "## Erledigt" "| 1.12. | fertig ohne Wort |" "## Offen" "| 11.12. | später |" "| 01.12. | Stand: 09:00 übergeben |" > $T/orga/stand.md
lauf --scharf
pruefe "orga: heutiges Datum nur außerhalb von Offen oder mit Stand, 11.12. ist nicht 1.12." 'zeile "geleert orga"'
neu; sitz orga idle 3600
printf '%s\n' "## Offen" "| 1.12. | Stand-Abgleich mit director |" > $T/orga/stand.md
lauf --scharf
pruefe "orga: auch „Stand-Abgleich“ in der Merkliste hält nicht auf, geleert" 'zeile "geleert orga"'
neu; export HALO_LEEREN_SITZUNGEN=director; sitz director idle 3600
print -r -- "- Di 01.12.2026: Bericht an Maintainer zusagen" > $T/director/offen.md
lauf --scharf
pruefe "director: offen.md mit heutigem Datum hält nicht mehr auf, geleert (Maintainer 16.12.2026)" 'zeile "geleert director" && getippt'
neu; export HALO_LEEREN_SITZUNGEN=comms; sitz comms idle 3600
printf '%s\n' "## Offen" "- 1.12. Issue #5 Antwort zugesagt" > $T/a/github-komm-stand.md
HALO_LEEREN_ZEIT="2026-12-01 00:30 2" lauf --scharf
pruefe "comms: github-komm-stand.md Abschnitt Offen hält nicht mehr auf, geleert" 'zeile "geleert comms"'


neu; export HALO_LEEREN_SITZUNGEN="orga neon" HALO_LEEREN_ZEIT="2026-12-01 00:30 2"; sitz orga busy 60; sitz neon idle 3600
lauf --scharf
pruefe "mehrere Sitzungen: jede für sich" 'zeile "geleert neon" && ! zeile "orga"'

neu; sitz orga idle 3600
print -r -- "sitzungen-leeren 2999-12-31T00:00+01:00 Probe" > $T/n/pausen.txt
lauf --scharf
pruefe "Pause: nichts getan" '! getippt && [[ ! -s $T/n/sitzungen-leeren.log ]]'

neu; sitz orga idle 3600
print -r -- "alle 2999-12-31T00:00+01:00 NOTFALL Probe" > $T/n/pausen.txt
lauf --scharf
pruefe "Notfall-Stopp (Pause alle): nichts getan (Bedingung 2)" '! getippt && [[ ! -s $T/n/sitzungen-leeren.log ]]'
neu; sitz orga idle 3600
print -r -- "volldampf 2000-01-01T00:00+01:00 2999-12-31T00:00+01:00 Probe" > $T/n/volldampf.txt
lauf --scharf
pruefe "Volldampf: wartet (Bedingung 2)" '! getippt'
HALO_LEEREN_ZEIT="2026-12-01 09:00 2" lauf --scharf
pruefe "Volldampf: Grund im Protokoll" 'zeile "übersprungen orga Volldampf aktiv"'
neu; sitz orga idle 3600; mkdir -p $T/repo/dist; : > $T/repo/dist/release-9.9.9.ok
git -C $T/repo init -q && git -C $T/repo -c user.name=t -c user.email=t@t commit -q --allow-empty -m probe
lauf --scharf
pruefe "Testmarke ohne Veröffentlichung: wartet (Bedingung 2)" '! getippt'
git -C $T/repo tag v9.9.9
lauf --scharf
pruefe "Testmarke mit Tag (veröffentlicht): geleert" 'zeile "geleert orga"'
neu; sitz orga idle 3600; mkdir -p $T/repo/dist; touch -t 202611200000 $T/repo/dist/release-9.9.8.ok
lauf --scharf
pruefe "alte Testmarke (über 24 h) hält nicht auf" 'zeile "geleert orga"'

neu; sitz orga idle 3600; git -C $T/ordner init -q 2>/dev/null || { mkdir -p $T/ordner; git -C $T/ordner init -q }
print a > $T/ordner/datei; git -C $T/ordner add datei; git -C $T/ordner -c user.name=t -c user.email=t@t commit -q -m a
print b > $T/ordner/datei
lauf --scharf
pruefe "ungespeicherte Änderungen im Ordner der Sitzung: wartet (Bedingung 4)" '! getippt'
git -C $T/ordner checkout -q datei
lauf --scharf
pruefe "Ordner sauber: geleert" 'zeile "geleert orga"'

neu; sitz orga idle 3600; export HALO_IN_ARBEIT=$T/n/in-arbeit.tsv
SUB=$T/c/projects/${T//[\/.]/-}-ordner/$K_ALT/subagents; mkdir -p $SUB
print -r -- "{\"type\":\"assistant\",\"timestamp\":\"$(ts_vor 1500)\"}" > $SUB/a.jsonl   # Unteragent vor 25 min (zwischen Ruhe 20 min und Agent-Alter 30 min)
print -r -- "1796344351	PVTI_x	Mail: Probe	1,$$,7	main	/ordner" > $HALO_IN_ARBEIT
lauf --scharf
pruefe "Board-Eintrag in Arbeit mit laufendem Unteragent: wartet (Bedingung 5)" '! getippt'
print -r -- "{\"type\":\"assistant\",\"timestamp\":\"$(ts_vor 3000)\"}" > $SUB/a.jsonl   # Unteragent seit 50 min still
lauf --scharf
pruefe "Gegenprobe: Halter ohne laufenden Unteragent ist frei, geleert (Maintainer 16.12.2026)" 'zeile "geleert orga"'
neu; sitz orga idle 3600; export HALO_IN_ARBEIT=$T/n/in-arbeit.tsv
print -r -- "1796344351	PVTI_x	Mail: Probe	1,99999999	main	/ordner" > $HALO_IN_ARBEIT
lauf --scharf
pruefe "Board-Eintrag einer anderen Sitzung: geleert" 'zeile "geleert orga"'

neu; sitz orga idle 3600; export HALO_TERMINE=$T/n/termine.txt
print -r -- "2026-12-01T05:00+01:00	orga	Bericht an director	Probe	offen" > $HALO_TERMINE
print -r -- "2026-12-01T08:00+01:00	neon	fremder Termin	Probe	offen" >> $HALO_TERMINE
lauf --scharf
pruefe "offener Termin der Sitzung heute: wartet (Bedingung 6)" '! getippt'
HALO_LEEREN_ZEIT="2026-12-01 09:00 2" lauf --scharf
pruefe "offener Termin: Grund im Protokoll" 'zeile "übersprungen orga offener Termin heute: 01.12. 05:00 orga: Bericht an director"'
neu; sitz orga idle 3600; export HALO_TERMINE=$T/n/termine.txt
print -r -- "2026-12-01T05:00+01:00	orga	Bericht an director	Probe	erledigt 05:30" > $HALO_TERMINE
print -r -- "2026-12-02T09:00+01:00	orga	morgen	Probe	offen" >> $HALO_TERMINE
print -r -- "2026-12-01T09:00+01:00	neon	fremder Termin	Probe	offen" >> $HALO_TERMINE
lauf --scharf
pruefe "Termin erledigt, morgen oder fremd: geleert" 'zeile "geleert orga"'

# Terminsperre nur vor 06:00 (Maintainer 14.12.2026): Grenze 05:59 hält auf, 06:00 und später nicht (Uhr fest, kein date)
neu; sitz orga idle 3600; print -r -- "2026-12-01T05:59+01:00	orga	Grenze davor	Probe	offen" > $HALO_TERMINE
lauf --scharf
pruefe "Termin 05:59 heute: hält auf (Gegenprobe zu 06:00)" '! getippt && gz "offener Termin heute: 01.12. 05:59 orga"'
neu; sitz orga idle 3600; print -r -- "2026-12-01T06:00+01:00	orga	Grenze	Probe	offen" > $HALO_TERMINE
lauf --scharf
pruefe "Termin 06:00 heute: hält nicht auf" 'zeile "geleert orga"'
neu; sitz orga idle 3600; print -r -- "2026-12-01T10:00+01:00	orga	Vormittag	Probe	offen" > $HALO_TERMINE
lauf --scharf
pruefe "Termin 10:00 heute: hält nicht auf" 'zeile "geleert orga"'
neu; sitz orga idle 3600; print -r -- "2026-12-01T05:30+01:00	orga	früh	Probe	offen" > $HALO_TERMINE
lauf --scharf
pruefe "Termin 05:30 heute: hält auf" '! getippt && gz "offener Termin heute: 01.12. 05:30 orga"'
neu; sitz orga idle 3600; print -r -- "2026-12-01T05:30+01:00	neon	fremd früh	Probe	offen" > $HALO_TERMINE
lauf --scharf
pruefe "Termin 05:30 einer anderen Sitzung: hält nicht auf" 'zeile "geleert orga"'
neu; sitz orga idle 3600; print -r -- "2026-12-01T05:30+01:00	orga	früh	Probe	erledigt 05:40" > $HALO_TERMINE
lauf --scharf
pruefe "Termin 05:30 erledigt: hält nicht auf" 'zeile "geleert orga"'

# Verlauf nachbauen: <Datei> <Zeilen „art:Sekunden vorher:Text“> (art mensch, peer, antwort)
verlauf() {
  local f=$1 e art vor text; shift
  mkdir -p ${f:h}; : > $f
  for e in "$@"; do
    art=${e%%:*} e=${e#*:} vor=${e%%:*} text=${e#*:}
    python3 -I -c '
import json, sys, time, datetime
art, vor, text = sys.argv[1], int(sys.argv[2]), sys.argv[3]
ts = datetime.datetime.fromtimestamp(time.time() - vor, datetime.timezone.utc).isoformat().replace("+00:00", "Z")
if art == "antwort":
    d = {"type": "assistant", "timestamp": ts, "message": {"role": "assistant", "content": [{"type": "text", "text": text}]}}
else:
    d = {"type": "user", "timestamp": ts, "origin": {"kind": "human" if art == "mensch" else "peer"}, "message": {"role": "user", "content": text}}
print(json.dumps(d, ensure_ascii=False))
' $art $vor $text >> $f
  done
  touch -t 202611300100 $f   # Ruhe der Datei selbst ist nicht Gegenstand dieser Fälle
}
VL=$T/c/projects/${T//[\/.]/-}-ordner/$K_ALT.jsonl
neu; export HALO_LEEREN_SITZUNGEN=director; sitz director idle 3600
verlauf $VL "mensch:1800:Wie weit ist das?" "antwort:50000:Fertig."
lauf --scharf
pruefe "director: Maintainer schrieb vor 30 min, wartet 60 min (Bedingung 8)" '! getippt'
HALO_LEEREN_ZEIT="2026-12-01 09:00 2" lauf --scharf
pruefe "director: Grund im Protokoll" 'zeile "übersprungen director letzte Nachricht des Maintainers vor 30 min (verlangt 60)"'
neu; export HALO_LEEREN_SITZUNGEN=director; sitz director idle 3600
verlauf $VL "mensch:4000:Wie weit ist das?" "peer:600:Nachricht von neon" "antwort:50000:Fertig."
lauf --scharf
pruefe "director: Maintainer vor 66 min, andere Sitzung vor 10 min: geleert" 'zeile "geleert director"'
neu; sitz orga idle 3600
verlauf $VL "mensch:1800:Wie weit ist das?" "antwort:50000:Fertig."
lauf --scharf
pruefe "orga: 60 min gelten nur für neon, director, designer" 'zeile "geleert orga"'

neu; sitz orga idle 3600
verlauf $VL "antwort:50000:Soll ich pushen?"
lauf --scharf
pruefe "Frage in alter Antwort verhindert das Leeren nicht mehr (Sichern klappte, Maintainer 7.12.2026)" 'getippt && zeile "geleert orga" && grep -q "Soll ich pushen?" $T/n/orga-offene-fragen.md'
neu; sitz orga idle 3600
verlauf $VL "antwort:50000:Soll ich pushen?" "antwort:44000:Erledigt."
lauf --scharf
pruefe "gelesen (b): letzte Antwort älter als 12 h ohne Frage, geleert" 'zeile "geleert orga"'

neu; export HALO_LEEREN_SITZUNGEN=neon HALO_LEEREN_ZEIT="2026-12-01 00:30 2"; sitz neon idle 3600; export TMUX_OHNE_HOOK=1
lauf --scharf
pruefe "Nachprüfung: ohne Startzeile des Hooks FEHLER an neon und Pause (B5)" 'zeile "FEHLER neon: geleert (Gespräch 11111111 -> 22222222), aber Nachprüfung gescheitert: keine Startzeile" && grep -q "TROCKEN: an_neon" $T/aus && grep -q "^neon " $T/n/sitzungen-leeren-pausen.txt'
neu; export HALO_LEEREN_SITZUNGEN=comms; sitz comms idle 3600; export TMUX_HOOK_BYTES=11500
HALO_LEEREN_ZEIT="2026-12-01 00:30 2" lauf --scharf
pruefe "Nachprüfung: Starttext über 8000 Bytes ist FEHLER (Bedingung 10)" 'zeile "FEHLER comms: .*Starttext des Hooks 11500 Bytes (Grenze 8000)"'
neu; export HALO_LEEREN_SITZUNGEN=comms; sitz comms idle 3600
print -r -- "1000 github clear 3000" > $T/n/hook-start.log; export TMUX_OHNE_HOOK=1
HALO_LEEREN_ZEIT="2026-12-01 00:30 2" lauf --scharf
pruefe "Nachprüfung: alte Startzeile von vor dem Leeren zählt nicht" 'zeile "FEHLER comms"'
neu; sitz orga idle 3600; rm $T/ordner/CLAUDE.md
lauf --scharf
pruefe "Nachprüfung orga (ohne Hook): CLAUDE.md muss da sein" 'zeile "FEHLER orga: .*CLAUDE.md fehlt"'
neu; export HALO_LEEREN_SITZUNGEN=neon HALO_LEEREN_ZEIT="2026-12-01 00:30 2"; sitz neon idle 3600
lauf --scharf
pruefe "Nachprüfung bestanden: geleert ohne FEHLER" 'zeile "geleert neon" && ! zeile FEHLER'

neu; sitz orga idle 3600; export TMUX_STUMM=1
lauf --scharf
pruefe "Kennung bleibt gleich: FEHLER im Protokoll, nichts geleert" 'zeile "FEHLER orga" && ! zeile "geleert"'
pruefe "Fehler: an neon, nicht aufs iPhone und nicht in handeln.log" 'grep -q "TROCKEN: an_neon sitzungen-leeren: orga ließ sich nicht leeren" $T/aus && ! grep -q "push" $T/aus && [[ ! -e $T/n/handeln.log ]]'
pruefe "Fehler: Pause nur für diese Sitzung, 7 Tage" 'grep -q "^orga 20[0-9-]*T[0-9:]*[+-][0-9][0-9]:[0-9][0-9] Fehler beim Leeren" $T/n/sitzungen-leeren-pausen.txt && ! grep -qs "sitzungen-leeren" $T/n/pausen.txt </dev/null'
rm -f $T/tmux.args; lauf --scharf
pruefe "nach einem Fehler kein zweiter Versuch am selben Tag" '! getippt'
HALO_LEEREN_ZEIT="2026-12-02 00:30 3"; : > $T/b/2026-12-02-nachtlauf.md; unset TMUX_STUMM
lauf --scharf
pruefe "Pause der Sitzung: auch am nächsten Tag nichts getippt" '! getippt'
export HALO_LEEREN_SITZUNGEN="orga neon" HALO_LEEREN_ZEIT="2026-12-02 00:30 3"; sitz neon idle 3600
lauf --scharf
pruefe "Pause der Sitzung: andere Sitzungen laufen weiter" 'zeile "geleert neon" && ! getippt_fuer orga'

# --- Fenster 00:00 bis 01:15 für alle Sitzungen (Maintainer 12.12.2026; vorher nur neon mit zwei Fenstern)
nz() { export HALO_LEEREN_ZEIT="2026-12-02 $1 3"; }
nneu() { neu; export HALO_LEEREN_SITZUNGEN=neon; sitz neon idle 3600; nz $1 }
zuruecksetzen() { rm -f $T/tmux.args; sed -i '' "s/$K_NEU/$K_ALT/" $T/c/sessions/neon.json }
ALLE="neon-board designer director orga comms inspector neon"
alle() { export HALO_LEEREN_SITZUNGEN="$ALLE"; local n; for n in ${=ALLE}; do sitz $n idle 3600; done }
nneu 00:00; alle
lauf --scharf
pruefe "Fenster 00:00: alle sieben Sitzungen werden geleert, ohne Nachtlauf-Bericht des Tages" '(for n in ${=ALLE}; do zeile "geleert $n (" || exit 1; done) && ! [[ -e $T/b/2026-12-02-nachtlauf.md ]]'
nneu 01:14; alle
lauf --scharf
pruefe "Fenster: 01:14 liegt noch im Fenster" 'zeile "geleert orga"'
# Zweites Fenster (Maintainer 15.12.2026): nach dem Ende des Nachtlaufs bis 09:00 alle 30 Minuten, nur für heute noch nicht
# geleerte Sitzungen; ab 09:00 Fenster zu. Bericht des Tages = Nachtlauf beendet (lauf.lock tot).
nachtlauf_da() { : > $T/b/2026-12-02-nachtlauf.md }
mv_() { cat $T/n/sitzungen-leeren-morgen.txt 2>/dev/null }
nneu 01:15; alle
lauf --scharf
pruefe "2. Fenster: 01:15 bis zum Ende des Nachtlaufs kein Versuch, kein Protokoll, Grund im Grundlog, Zeile offen für den Morgenbrief" '! getippt && [[ ! -s $T/n/sitzungen-leeren.log ]] && gz "orga übersprungen Nachtlauf läuft noch" && [[ $(mv_ | grep -c "2026-12-02.orga.offen") == 1 ]] && [[ ! -e $T/n/uebersprungen.log ]] && ! grep -q an_neon $T/aus && ! zeile FEHLER'
nneu 01:15; alle; nachtlauf_da; print $$ > $T/n/lauf.lock
lauf --scharf
pruefe "2. Fenster: Bericht da, aber lauf.lock lebt (Nachtlauf läuft noch): kein Versuch" '! getippt'
nneu 01:15; alle; nachtlauf_da
lauf --scharf
pruefe "2. Fenster: direkt nach dem Ende des Nachtlaufs werden alle noch nicht geleerten Sitzungen geleert" '(for n in ${=ALLE}; do zeile "geleert $n (" || exit 1; done)'
nneu 08:30; alle; nachtlauf_da; print -r -- "2026-12-02 ausgelassen" > $T/n/leeren-neon.heute
lauf --scharf
pruefe "2. Fenster: die Marke „ausgelassen“ sperrt das zweite Fenster nicht (bis 08:30)" 'zeile "geleert neon ("'
nneu 08:30; sitz neon idle 3600; nachtlauf_da; print -r -- "2026-12-02 geleert" > $T/n/leeren-neon.heute
lauf --scharf
pruefe "2. Fenster: schon geleerte Sitzung wird nicht noch einmal geleert (nur „geleert“ zählt als erledigt)" '! getippt'
nneu 08:30; sitz neon busy 3600; nachtlauf_da
lauf --scharf
pruefe "2. Fenster: 08:30 nicht frei: kein Versuch, nächster in 30 Minuten, Zeile offen mit Grund" '! getippt && gz "neon übersprungen arbeitet gerade.* (nächster Versuch in 30 Minuten)" && [[ ! -s $T/n/sitzungen-leeren.log ]] && mv_ | grep -q "2026-12-02.neon.offen.arbeitet gerade"'
nz 09:00; lauf --scharf
pruefe "Fenster zu 09:00: einmal vermerkt (Protokoll, Grundlog, Morgenbrief-Zeile „zu“ mit Grund), nichts getippt, keine Meldung" '! getippt && zeile "übersprungen neon arbeitet gerade" && gz "neon übersprungen arbeitet gerade.* (Fenster zu)" && mv_ | grep -q "2026-12-02.neon.zu.arbeitet gerade" && [[ $(mv_ | grep -c neon) == 1 ]] && [[ ! -e $T/n/uebersprungen.log ]] && ! grep -q an_neon $T/aus && ! zeile FEHLER'
sitz neon idle 3600; nz 09:30; lauf --scharf
pruefe "Nach 09:00: kein Versuch mehr, keine zweite Zeile" '! getippt && (( $(grep -c "übersprungen neon" $T/n/sitzungen-leeren.log) == 1 )) && [[ $(mv_ | grep -c neon) == 1 ]]'
nneu 08:30; sitz neon busy 3600; nachtlauf_da
nneu 08:30; sitz neon busy 3600; nachtlauf_da
lauf --scharf; sitz neon idle 3600
lauf --scharf
pruefe "2. Fenster: nach „offen“ im nächsten Lauf geleert, Zeile für den Morgenbrief verschwindet" 'zeile "geleert neon (" && ! mv_ | grep -q neon'
nneu 07:30; alle; nachtlauf_da
lauf
pruefe "2. Fenster im Trockenlauf: würde leeren, nichts getippt, keine Morgenbrief-Datei" '! getippt && zeile "TROCKEN würde leeren orga" && [[ ! -e $T/n/sitzungen-leeren-morgen.txt ]]'
nneu 09:30; alle; nachtlauf_da
lauf --scharf
pruefe "Fenster: ab 09:00 leert nichts mehr (auch mit Nachtlauf-Bericht)" '! getippt'
# Gegenproben zu den entfallenen Bedingungen (alle im Fenster 00:00 bis 01:15 früher ein Grund zu warten)
nneu 00:00; print $$ > $T/n/lauf.lock; sitz orga idle 3600; export HALO_LEEREN_SITZUNGEN=orga
lauf --scharf
pruefe "entfallen: Nachtlauf-Bericht und Sperrdatei des Nachtlaufs halten nicht mehr auf" 'zeile "geleert orga"'
export HALO_LEEREN_SITZUNGEN=orga
for tag in "2026-12-05 6" "2026-12-06 7"; do
  neu; export HALO_LEEREN_ZEIT="${tag% *} 00:30 ${tag#* }"; sitz orga idle 3600
  lauf --scharf
  pruefe "entfallen: Samstag und Sonntag ohne Doku-Prüfung, Rundgang, Wochenprüfung (${tag% *})" 'zeile "geleert orga"'
done
neu; sitz orga idle 3600
verlauf $VL "antwort:600:Erledigt, Commit abc."
lauf --scharf
pruefe "entfallen: letzte Antwort vor 10 min (12-h-Regel) hält nicht mehr auf" 'zeile "geleert orga"'
neu; sitz orga idle 3600; export HALO_LEEREN_SITZUNGEN=comms; sitz comms idle 3600; export HALO_LEEREN_ZEIT="2026-12-01 00:00 2"
lauf --scharf
pruefe "entfallen: comms nicht mehr an die Stunden ihrer Läufe gebunden (Fenster liegt davor)" 'zeile "geleert comms"'
# bleiben: Ruhe, Befehl, Bereitschaft, Pause, Notfall
neu; sitz orga busy 3600; lauf --scharf
pruefe "bleibt: Status busy hält auf (im Fenster)" '! getippt && gz "orga übersprungen arbeitet gerade"'
neu; sitz orga idle 300; lauf --scharf
pruefe "bleibt: erst 5 min ruhig hält auf (im Fenster)" '! getippt'
neu; export HALO_LEEREN_SITZUNGEN=neon; sitz neon idle 3600; print -r -- "2026-12-01T05:30+01:00	neon	heute	Probe	offen" > $T/n/termine.txt
lauf --scharf
pruefe "bleibt: offener Termin heute (neon) hält auf" '! getippt'
nneu 00:00; export HALO_TERMINE=$T/n/termine.txt; : > $HALO_TERMINE
lauf --scharf
pruefe "neon im Fenster 00:00: geleert, Marke des Tages" 'zeile "geleert neon" && [[ -e $T/n/leeren-neon.heute ]]'
zuruecksetzen; nz 00:30; lauf --scharf
pruefe "Fenster: höchstens ein Leeren je Tag und Sitzung" '! getippt'
nneu 00:00; lauf
pruefe "Trockenlauf im Fenster: würde leeren, eigene Marke, nichts getippt" 'zeile "TROCKEN würde leeren neon" && [[ -e $T/n/leeren-neon.heute.trocken && ! -e $T/n/leeren-neon.heute ]] && ! getippt'
nneu 00:00; print -r -- "- #7 | 01.12. 08:00 | von Test | Probe | Stand: angenommen" > $T/a/neon-stand.md
lauf --scharf
pruefe "neon: frisch angenommener Auftrag ohne Stand hält auf (bleibt)" '! getippt'
nneu 00:00; print -r -- "neon 2999-12-31T00:00+01:00 Fehler beim Leeren: Probe" > $T/n/sitzungen-leeren-pausen.txt
lauf --scharf
pruefe "Pause der Sitzung wirkt im Fenster" '! getippt && gz "neon übersprungen Pause der Sitzung"'

# --- offene Fragen sichern (alle Sitzungen, director 7.12.2026, Maintainer „ja“)
neu; sitz orga idle 3600
verlauf $VL "mensch:90000:Wie weit?" "antwort:60000:Erster Stand, erledigt." "antwort:50000:Soll ich pushen oder erst testen?"
lauf --scharf
pruefe "orga: Frage in der letzten Antwort wörtlich mit Zeitstempel gesichert, dann geleert" 'zeile "geleert orga" && [[ $(grep -c "^## 20[0-9-]*T[0-9:.]*Z (gesichert" $T/n/orga-offene-fragen.md) == 1 ]] && grep -qx "Soll ich pushen oder erst testen?" $T/n/orga-offene-fragen.md && ! grep -q "Erster Stand" $T/n/orga-offene-fragen.md'
neu; sitz orga idle 3600
verlauf $VL "antwort:60000:Soll ich pushen?" "mensch:50000:Ja" "antwort:44000:Erledigt."
lauf --scharf
pruefe "orga: beantwortete Frage (seither Nachricht des Maintainers) wird nicht gesichert" 'zeile "geleert orga" && [[ ! -e $T/n/orga-offene-fragen.md ]]'
neu; sitz orga idle 3600
verlauf $VL "antwort:60000:Erledigt, Commit abc."
lauf --scharf
pruefe "orga: ohne Frage keine Datei" 'zeile "geleert orga" && [[ ! -e $T/n/orga-offene-fragen.md ]]'
neu; sitz orga idle 3600
verlauf $VL "antwort:60000:Soll ich pushen?" "antwort:50000:Und das auch noch: darf ich löschen?"
print -r -- "ältere Frage, bleibt" > $T/n/orga-offene-fragen.md
lauf --scharf
HALO_LEEREN_TEST=1 zsh -c "source $HIER/sitzungen-leeren.sh $T/repo; fragen_sichern orga $VL; fragen_sichern orga $VL"
pruefe "orga: nur ergänzen (Älteres bleibt), beide Fragen, kein Eintrag doppelt" '[[ $(head -1 $T/n/orga-offene-fragen.md) == "ältere Frage, bleibt" && $(grep -c "^## " $T/n/orga-offene-fragen.md) == 2 ]] && grep -q "Soll ich pushen?" $T/n/orga-offene-fragen.md && grep -q "darf ich löschen?" $T/n/orga-offene-fragen.md'
neu; sitz orga idle 3600
verlauf $VL "antwort:7200:Soll ich pushen?"
lauf --scharf
pruefe "orga: junge Antwort (unter 12 h) mit Frage: keine Altersregel mehr, Frage gesichert, geleert (Maintainer 12.12.2026)" 'zeile "geleert orga" && grep -q "Soll ich pushen?" $T/n/orga-offene-fragen.md'
neu; sitz orga idle 3600; mkdir -p $T/n/gibt-es-nicht-als-ordner; print x > $T/n/ist-eine-datei
export HALO_OFFENE_FRAGEN_DIR=$T/n/ist-eine-datei
verlauf $VL "antwort:60000:Soll ich pushen?"
lauf --scharf
pruefe "Schreibfehler (Zielordner unbrauchbar): nicht geleert, Protokoll nennt den Grund, später erneut" '! getippt && gz "orga übersprungen Sichern der offenen Fragen gescheitert.*(nächster Versuch in 30 Minuten)" && ! zeile "geleert"'
lauf
pruefe "Schreibfehler: auch der Trockenlauf meldet es (prüft ohne zu schreiben)" 'gz "TROCKEN orga übersprungen Sichern der offenen Fragen nicht möglich"'
unset HALO_OFFENE_FRAGEN_DIR
neu; sitz orga idle 3600; verlauf $VL "antwort:60000:Soll ich pushen?"
: > $T/n/orga-offene-fragen.md; chmod 444 $T/n/orga-offene-fragen.md
lauf --scharf
pruefe "Schreibfehler (Datei schreibgeschützt): nicht geleert" '! getippt && gz "Sichern der offenen Fragen gescheitert"'
chmod 644 $T/n/orga-offene-fragen.md
lauf --scharf
pruefe "Schreibfehler behoben: beim nächsten Lauf gesichert und geleert" 'zeile "geleert orga" && grep -q "Soll ich pushen?" $T/n/orga-offene-fragen.md'
neu; export HALO_LEEREN_SITZUNGEN=comms HALO_LEEREN_ZEIT="2026-12-01 00:30 2"; sitz comms idle 3600
verlauf $VL "antwort:60000:Soll ich antworten?"
lauf --scharf
pruefe "Sitzung mit Hook (comms): Frage gesichert unter dem Namen der Sitzung, geleert" 'zeile "geleert comms" && grep -q "Soll ich antworten?" $T/n/comms-offene-fragen.md'
neu; sitz orga idle 3600
verlauf $VL "antwort:60000:Soll ich pushen?"
HALO_OFFENE_FRAGEN_DIR=$T/frei lauf --scharf
pruefe "Pfad der Fragen-Datei über HALO_OFFENE_FRAGEN_DIR überschreibbar" 'grep -q "Soll ich pushen?" $T/frei/orga-offene-fragen.md && [[ ! -e $T/n/orga-offene-fragen.md ]]'

nneu 00:00; export HALO_TERMINE=$T/n/termine.txt
print -r -- "2026-12-01T22:30+01:00	neon	Vortag offen	Probe	offen" > $HALO_TERMINE
lauf --scharf
pruefe "Fenster 00:00: offener Termin vom Vortag 22:30 hält nicht auf (nur Termine des neuen Tages)" 'zeile "geleert neon"'
nneu 00:00; print -r -- "2026-12-02T05:15+01:00	neon	heute offen	Probe	offen" > $HALO_TERMINE
lauf --scharf
pruefe "Fenster 00:00: offener Termin der Sitzung am neuen Tag hält auf" '! getippt && gz "offener Termin heute: 02.12. 05:15 neon"'
neu; sitz orga idle 3600; verlauf $VL "antwort:60000:Erledigt."
printf '## 2026-01-01T10:00:00Z (gesichert x)\nalt?\n\n## %s (gesichert x)\njung?\n' $(date -u +%Y-%m-%dT%H:%M:%SZ) > $T/n/orga-offene-fragen.md
lauf --scharf
pruefe "Fragen-Datei: Eintrag älter als 14 Tage wird im Protokoll gekennzeichnet, nichts gelöscht" 'zeile "Offene Fragen orga: 1 Einträge älter als 14 Tage, prüfen" && [[ $(grep -c "^## " $T/n/orga-offene-fragen.md) == 2 ]]'

# Wächter gegen abgebrochene Verbindung (mac-remote-control.sh, Startart tmux): Entscheidung rc_abbruch mit Probedaten
eval "$(sed -n '/^  rc_abbruch() {/,/^  }/p' $HIER/mac-remote-control.sh)"
abbruch() { rc_abbruch "$@"; print -r -- "${RC_AKTION:-nichts}" }
RC_VERBUNDEN= RC_WEG_SEIT=
pruefe "Wächter: nie verbunden meldet nichts (dafür die 2-min-Zeile)" '[[ $(abbruch 1000 "" "" idle) == nichts ]]'
abbruch 1000 env_x "Remote Control active" idle >/dev/null
pruefe "Wächter: verbunden, nichts zu tun" '[[ -n $RC_VERBUNDEN && -z $RC_WEG_SEIT ]]'
abbruch 2000 "" "" busy >/dev/null
pruefe "Wächter: Verbindung weg, erst nach 10 min handeln" '[[ $RC_WEG_SEIT == 2000 && $RC_AKTION == "" ]]'
abbruch 2600 "" "" busy >/dev/null
pruefe "Wächter: nach 10 min, Sitzung arbeitet: nur melden" '[[ $RC_AKTION == melden ]]'
abbruch 2700 "" "" idle >/dev/null
pruefe "Wächter: nach 10 min, Sitzung ruhig: Neustart" '[[ $RC_AKTION == neustart ]]'
abbruch 2800 env_x "Remote Control active" idle >/dev/null
pruefe "Wächter: wieder verbunden setzt zurück" '[[ -z $RC_WEG_SEIT && -z $RC_AKTION ]]'
abbruch 3000 env_x "Remote Control Disconnected, reconnecting" idle >/dev/null
abbruch 3700 env_x "Remote Control Disconnected, reconnecting" idle >/dev/null
pruefe "Wächter: Schirm „disconnected“ zählt als weg, auch mit Unterhaltung" '[[ $RC_AKTION == neustart ]]'
pruefe "Wächter: meldet an neon, nicht aufs iPhone" '! sed -n "/^  RC_VERBUNDEN= RC_WEG_SEIT= gemeldet=/,/^  done/p" $HIER/mac-remote-control.sh | grep -q "push " && sed -n "/^  RC_VERBUNDEN= RC_WEG_SEIT= gemeldet=/,/^  done/p" $HIER/mac-remote-control.sh | grep -q an_neon'

pruefe "Dienstvorlage ist Trockenlauf (kein --scharf)" '! grep -q -- "<string>--scharf" $HIER/at.halo-spaces.sitzungen-leeren.plist && plutil -lint $HIER/at.halo-spaces.sitzungen-leeren.plist'
pruefe "Startart tmux steht im Remote-Control-Skript und ist nicht Standard" 'grep -q "HALO_RC_ART:-server" $HIER/mac-remote-control.sh && zsh -n $HIER/mac-remote-control.sh'
pruefe "CLAUDE.md-Vorlagen von director, orga und inspector nennen ihre Datei der offenen Fragen" 'for r in director orga inspector; do grep -q "~/halo-nacht/$r-offene-fragen.md lesen" $HIER/mac-remote-control.sh || exit 1; done'
pruefe "CLAUDE.md-Vorlagen: alle fünf tragen den Nachrichtenkopf INFO/AUFTRAG/FRAGE (Maintainer 8.12.2026)" '[[ $(grep -c "^Nachrichtenkopf: Jede Nachricht an eine andere Sitzung beginnt mit INFO, AUFTRAG oder" $HIER/mac-remote-control.sh) == 5 ]]'
pruefe "CLAUDE.md-Vorlagen: der Nachrichtenkopf steht vor „Gespräch mit dem Maintainer“ und endet mit „Auch nach eigener erledigter Arbeit …“ (Maintainer 8.12.2026)" '[[ $(grep -c "^Auch nach eigener erledigter Arbeit infolge einer Mitteilung\|^höchstens eine Zeile ins Fenster\." $HIER/mac-remote-control.sh) == 5 && $(awk "/^Nachrichtenkopf: Jede/{k=1} /^Gespräch mit dem Maintainer/{if(k)n++; k=0} END{print n}" $HIER/mac-remote-control.sh) == 5 ]]'

# Stufe 1 (Maintainer 9.12.2026, ENTSCHEIDUNGEN.md): eine andere Sitzung, die nur im Repo arbeitet, hält das Leeren nicht
# mehr auf; CI auf dem Runner hält weiter auf. abgekoppelt_grund aus dem Skript, belegt() aus lauf-hilfen.zsh, Sitzung,
# pgrep und lsof als Attrappe (echte Prozesse des Rechners zählen nicht)
AG=$(sed -n '/^abgekoppelt_grund() {/,/^}/p;/^ci_warten_besitzer() {/,/^}/p' $HIER/sitzungen-leeren.sh)
ag() {   # <pgrep-Treffer oder leer> [<Besitzer der ci-warten-Prozesse, „-“ = nicht zuzuordnen; leer = keiner>] [<pid der Sitzung>]
  ( unset HALO_LEEREN_BELEGT; LOG=/dev/null REPO=$T/repo CLAUDE_DIR=$T/c; source $HIER/lauf-hilfen.zsh; eval $AG
    aktive_sitzung() { print abcdef12-3456 }; lsof() { return 1 }
    AG_T=$1; pgrep() { [[ -n $AG_T && "$*" == *$AG_T* ]] }
    export HALO_LEEREN_CI_BESITZER=$2
    g=$(abgekoppelt_grund $3); print -r -- "${g:-frei}" )
}
pruefe "abgekoppelt: andere Sitzung im Repo hält das Leeren nicht auf" '[[ "$(ag "")" == frei ]]'
pruefe "abgekoppelt: CI auf dem Runner hält das Leeren seit 12.12.2026 nicht mehr auf (Mac mini belegt entfällt)" '[[ "$(ag Runner)" == frei ]]'
pruefe "abgekoppelt: Hintergrundlauf über kurz.sh hält weiter auf" '[[ "$(ag kurz)" == "Hintergrundlauf über kurz.sh" ]]'
# 15.12.2026: ci-warten.sh hält nur die Sitzung auf, die selbst wartet (pid 100 = diese Sitzung, 200 = eine andere)
pruefe "ci-warten: wartet die Sitzung selbst, hält es sie auf" '[[ "$(ag "" 100 100)" == "Warten auf die CI (ci-warten.sh)" ]]'
pruefe "ci-warten: wartet nur eine andere Sitzung, hält es nicht auf (Gegenprobe zu vorher: alle)" '[[ "$(ag "" 200 100)" == frei && "$(ag "" "200 300" 100)" == frei ]]'
pruefe "ci-warten: eine andere und die eigene Sitzung warten: hält auf" '[[ "$(ag "" "200 100" 100)" == "Warten auf die CI (ci-warten.sh)" ]]'
pruefe "ci-warten: nicht zuzuordnen (Besitzer „-“) hält wie bisher alle auf" '[[ "$(ag "" "-" 100)" == "Warten auf die CI (ci-warten.sh)" && "$(ag "" "200 -" 100)" == "Warten auf die CI (ci-warten.sh)" ]]'
pruefe "ci-warten: niemand wartet: frei" '[[ "$(ag "" "" 100)" == frei ]]'
pruefe "ci-warten: ohne pid der Sitzung hält es konservativ auf" '[[ "$(ag "" 200 "")" == "Warten auf die CI (ci-warten.sh)" ]]'
# echte Prozesse: Sitzung A (Wrapper) startet ci-warten.sh als Enkel, Sitzung B (dieser Test) wartet nicht
rm -rf $T/c/sessions; mkdir -p $T/c/sessions
print 'sleep 30' > $T/ci-warten.sh
zsh -c "zsh $T/ci-warten.sh HEAD 9; :" & SA=$!
sleep 1   # Prozesse anlaufen lassen (kurz, kein Warten auf eine Bedingung möglich)
print -r -- "{\"pid\":$SA,\"name\":\"a\"}" > $T/c/sessions/a.json; print -r -- "{\"pid\":$$,\"name\":\"b\"}" > $T/c/sessions/b.json
cb() { ( CLAUDE_DIR=$T/c; eval $AG; unset HALO_LEEREN_CI_BESITZER; ci_warten_besitzer ) }
pruefe "ci-warten (echte Prozesse): Besitzer ist die Sitzung, in deren Prozessbaum es läuft" '[[ "$(cb)" == "$SA" ]]'
pruefe "ci-warten (echte Prozesse): die andere Sitzung wird nicht aufgehalten, die wartende schon" '[[ "$(ag "" "$(cb)" $$)" == frei && "$(ag "" "$(cb)" $SA)" == "Warten auf die CI (ci-warten.sh)" ]]'
rm -f $T/c/sessions/a.json $T/c/sessions/b.json
pruefe "ci-warten (echte Prozesse): Sitzung unbekannt = nicht zuzuordnen (-)" '[[ "$(cb)" == "-" ]]'
kill $SA 2>/dev/null; pkill -f "$T/ci-warten.sh" 2>/dev/null

pruefe "CLAUDE.md-Vorlagen: alle fünf tragen die verschärfte Fensterregel (Maintainer 16.12.2026), die älteren stehen nirgends mehr" '[[ $(grep -c "^Fensterregel (verschärft, Maintainer 16.12.2026): Ins Fenster kommen nur Antworten und Fragen an den Maintainer" $HIER/mac-remote-control.sh) == 5 ]] && ! grep -q "^Fensterregel: Hat die Sitzung ihr Ergebnis\|^Fensterregel: Während der Arbeit" $HIER/mac-remote-control.sh'

exit $FEHLER
