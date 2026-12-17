#!/bin/zsh
# Prüft die Sperre „belegt“ mit Ausnahme der aufrufenden Sitzung (aufrufende_sitzung, belegt --ohne-aufrufer in
# tests/lauf-hilfen.zsh) und den Ausschluss „heute schon ein Release“ von tests/release-unter-tage.sh (der Schalter --tag
# ist mit dem Tag-Release entfallen, Maintainer 16.12.2026). Ohne Claude, ohne Thunderbird, ohne Netz (Attrappen-HOME,
# Attrappen-Repo mit lokalem origin).
#   zsh tests/tag_release_test.zsh   eine Zeile OK/FEHLER je Fall, Exitcode 1 bei einem Fehler
emulate -L zsh
HIER=${0:A:h}
T=$(mktemp -d) || exit 1
T=${T:A}
trap 'rm -rf $T' EXIT
FEHLER=0
# pruefe <Name> <Ausgabe> <Muster …>  (alle Muster müssen vorkommen, grep -E); Muster mit „!“ vorne darf nicht vorkommen
pruefe() {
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

# --- Attrappen-HOME: Sitzungsdatei für diese Testschale (echter Vorfahre jeder zsh -c darunter) ---
H=$T/home; mkdir -p $H/.claude/sessions $H/halo-nacht
EIGEN=11111111-aaaa-4bbb-8ccc-000000000001 FREMD=22222222-aaaa-4bbb-8ccc-000000000002
sitzungsdatei() {   # <pid> <sessionId> [<procStart>]
  local st=${3:-$(TZ=UTC ps -o lstart= -p $1)}
  python3 -I -c 'import json,sys; json.dump({"pid":int(sys.argv[1]),"sessionId":sys.argv[2],"procStart":" ".join(sys.argv[3].split()),"kind":"interactive"},open(sys.argv[4],"w"))' \
    $1 $2 "$st" $H/.claude/sessions/$1.json
}
# arbeitende Sitzung: Gesprächsdatei plus Sitzungsdatei mit status busy und lebendem Prozess
PROJ=$H/.claude/projects/${H//[\/.]/-}-halo-spaces; mkdir -p $PROJ
transkript() {   # <sessionId>
  : > $PROJ/$1.jsonl
  python3 -I -c 'import json,sys; json.dump({"pid":int(sys.argv[1]),"sessionId":sys.argv[2],"status":"busy"},open(sys.argv[3],"w"))' $$ $1 $H/.claude/sessions/busy-$1.json
}
L() { HOME=$H REPO=$T/leer zsh -c "LOG=/dev/null; source $HIER/lauf-hilfen.zsh; $1" 2>&1 }
# Lo: wie L, aber ohne echte Prozesse und Ports des Rechners (pgrep/lsof leer), damit nur die Sitzungsprüfung zählt
# (sonst hält ein gerade laufender halo_test.py oder die CI auf neon belegt auf rc=0, Board PVTI_lAHODEPpks4BoBQwzhP7XJI)
Lo() { HOME=$H REPO=$T/leer zsh -c "LOG=/dev/null; source $HIER/lauf-hilfen.zsh; pgrep() { return 1 }; lsof() { return 1 }; $1" 2>&1 }
mkdir -p $T/leer

pruefe "ohne Sitzungsdatei: keine aufrufende Sitzung" "$(L 'aufrufende_sitzung; print rc=$?')" '^rc=1$'
pruefe "Umgebungsvariable allein belegt nichts (CLAUDE_CODE_SESSION_ID)" \
  "$(CLAUDE_CODE_SESSION_ID=$FREMD L 'aufrufende_sitzung; print rc=$?')" '^rc=1$'
sitzungsdatei $$ $EIGEN "Mon Jan  1 00:00:00 2001"
pruefe "Sitzungsdatei mit falscher Startzeit (alte PID): keine aufrufende Sitzung" "$(L 'aufrufende_sitzung; print rc=$?')" '^rc=1$'
sitzungsdatei $$ $EIGEN
pruefe "echter Vorfahre mit Sitzungsdatei: aufrufende Sitzung erkannt" "$(L 'aufrufende_sitzung; print rc=$?')" "^$EIGEN\$" '^rc=0$'

transkript $EIGEN
pruefe "alte Strenge ohne Schalter: auch die eigene Sitzung zählt als belegt" "$(L 'belegt')" "Claude-Sitzung ${EIGEN[1,8]} arbeitet"
pruefe "belegt --ohne-aufrufer: aufrufende Sitzung zählt nicht" "$(L 'belegt --ohne-aufrufer; print rc=$?')" "!Claude-Sitzung"
transkript $FREMD
pruefe "belegt --ohne-aufrufer: fremde Sitzung bleibt belegt" "$(L 'belegt --ohne-aufrufer')" "Claude-Sitzung ${FREMD[1,8]} arbeitet"
pruefe "fremde Sitzung mit gefälschter Umgebung bleibt belegt" "$(CLAUDE_CODE_SESSION_ID=$FREMD L 'belegt --ohne-aufrufer')" "Claude-Sitzung ${FREMD[1,8]} arbeitet"
rm $PROJ/$FREMD.jsonl
# Prozesse (CI, Testlauf, Ports, VM, release.sh) bleiben unverändert: belegt() prüft sie nach der Sitzung wie bisher
pruefe "belegt(): Prozess-, Port-, VM- und Release-Sperren unverändert" "$(sed -n '/^belegt()/,/^}/p' $HIER/lauf-hilfen.zsh)" \
  'BELEGT_CI_MUSTER' 'BELEGT_TEST_MUSTER' 'BELEGT_TB_MUSTER' '2839 2845 \{2850\.\.2869\}' 'halo-vm/lauf\.lock' 'BELEGT_RELEASE_MUSTER'

# Tagesroutine: Runde = claude -p mit eigener Sitzungs-ID im Protokoll unter ~/halo-nacht (schon bisher übergangen)
# und echter Vorfahre des Skripts (jetzt zusätzlich belegt). Nachbau: Sitzung arbeitet, ID nur im Protokoll
rm -f $H/.claude/sessions/$$.json; RUNDE=33333333-aaaa-4bbb-8ccc-000000000003; transkript $RUNDE
print -r -- "2026-12-03 13:00:05 Runde mit opus, Sitzung $RUNDE" > $H/halo-nacht/2026-12-03-tagesroutine.log
pruefe "Tagesroutine-Runde (ID im Protokoll) hält das Release nicht auf" "$(L 'belegt --ohne-aufrufer; print rc=$?')" "!Claude-Sitzung ${RUNDE[1,8]}"
rm $H/halo-nacht/2026-12-03-tagesroutine.log; sitzungsdatei $$ $RUNDE
pruefe "Tagesroutine-Runde als Vorfahre (ohne Protokollzeile) hält das Release nicht auf" "$(L 'belegt --ohne-aufrufer; print rc=$?')" "!Claude-Sitzung ${RUNDE[1,8]}"
pruefe "Tagesroutine: Runde schreibt die Sitzungs-ID ins Protokoll unter ~/halo-nacht" "$(<$HIER/tagesroutine.sh)" \
  '^DIR=\$HOME/halo-nacht' 'LOG=\$DIR/\$TAG-tagesroutine\.log' 'log "Runde mit \$1, Sitzung \$sid"' 'claude -p --model \$1 --session-id \$sid'
# neon im Gespräch startet eine Runde (claude -p): die Gesprächssitzung ist ein weiterer Vorfahre und wartet auf die Runde
rm -f ${PROJ:?}/${EIGEN:?}.jsonl
GESPR=44444444-aaaa-4bbb-8ccc-000000000004; transkript $GESPR; sitzungsdatei $PPID $GESPR
pruefe "Runde aus neon-Gespräch: beide Vorfahren erkannt" "$(L 'aufrufende_sitzung; print rc=$?')" "^$RUNDE\$" "^$GESPR\$" '^rc=0$'
pruefe "Runde aus neon-Gespräch: wartende Gesprächssitzung hält das Release nicht auf" "$(Lo 'belegt --ohne-aufrufer; print rc=$?')" "!Claude-Sitzung" '^rc=1$'
transkript $FREMD
pruefe "Runde aus neon-Gespräch: fremde Sitzung bleibt belegt" "$(L 'belegt --ohne-aufrufer')" "Claude-Sitzung ${FREMD[1,8]} arbeitet"
rm -f $PROJ/$FREMD.jsonl
# Nachtlauf 17.12.2026: Sitzung mit offenem letzten Eintrag, aber status idle, hält nichts auf
transkript $FREMD; sed -i '' 's/"busy"/"idle"/' $H/.claude/sessions/busy-$FREMD.json
pruefe "fremde Sitzung status idle (Eintrag offen, frisch): hält nicht auf" "$(Lo 'belegt --ohne-aufrufer; print rc=$?')" "!Claude-Sitzung" '^rc=1$'
rm -f $PROJ/*.jsonl $H/.claude/sessions/*.json
pruefe "release-unter-tage.sh ruft belegt --ohne-aufrufer" "$(grep -c 'GR=\$(belegt --ohne-aufrufer)' $HIER/release-unter-tage.sh)" '^1$'

# --- Attrappen-Repo mit lokalem origin: Release des Nachtlaufs 03:00, <n> Produkt-Commits, lokaler README-Commit ---
O=$T/origin.git R=$T/repo
c() {   # <Datei> <Commit-Zeit ISO>
  print -r -- $RANDOM >> $R/$1; git -C $R add $1
  GIT_COMMITTER_DATE=$2 GIT_AUTHOR_DATE=$2 git -C $R -c user.name=t -c user.email=t@t commit -qm "$1"
}
aufbau() {   # <Zahl der Produkt-Commits>
  rm -rf $O $R; git init -q --bare -b main $O && git clone -q $O $R 2>/dev/null
  mkdir -p $R/tests $R/extension; cp $HIER/ci-noetig.sh $R/tests/
  git -C $R add tests/ci-noetig.sh; c tests/basis.txt 2026-12-02T20:00:00+01:00   # ci-noetig.sh unverändert mit hinein
  c README.md 2026-12-03T03:00:00+01:00; git -C $R tag v3.40.0
  local i; for i in {1..$1}; do c extension/$i.js 2026-12-03T0$((8 + i)):30:00+01:00; done
  git -C $R push -q origin main --tags 2>/dev/null
  print -r -- "## What's new in 3.41.0" >> $R/README.md; git -C $R add README.md
  git -C $R -c user.name=t -c user.email=t@t commit -qm "README: Versionshinweise 3.41.0"
}
print -r -- notes > $T/notes.md; mkdir -p $T/b
aufbau 3
# Release unter Tage nach einem Release heute (Release der Nacht um 03:00): heute schon ein Release
pruefe "Release unter Tage nach einem Release heute: Abbruch" \
  "$(HOME=$H HALO_REPO=$R HALO_BERICHTE=$T/b HALO_HEUTE=2026-12-03 HALO_JETZT=1400 HALO_BELEGT= HALO_GESCHEITERT='ja Test' \
      zsh $HIER/release-unter-tage.sh --pruefen 3.41.0 $T/notes.md 2>&1; print rc=$?)" 'ABBRUCH: heute schon ein Release' 'rc=1'
pruefe "Skript: nie SKIP_TESTS, release.sh nur mit NUR_CI" \
  "$(grep -vE '^#' $HIER/release-unter-tage.sh | grep -cE 'SKIP_TESTS|FORCE_TESTS|HOTFIX='; grep -c '^NUR_CI=1 ./release.sh' $HIER/release-unter-tage.sh)" '^0$' '^1$'
exit $FEHLER
