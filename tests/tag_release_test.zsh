#!/bin/zsh
# Prüft die Sperre „belegt“ mit Ausnahme der aufrufenden Sitzung (aufrufende_sitzung, belegt --ohne-aufrufer in
# tests/lauf-hilfen.zsh) und den Schalter --tag (Tag-Release, ab 10.12.2026 dauerhaft, Probe 3.–9.12.2026, docs/release.md „Tag-Release“) von
# tests/release-unter-tage.sh. Ohne Claude, ohne Thunderbird, ohne Netz (Attrappen-HOME, Attrappen-Repo mit lokalem origin).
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
# arbeitende Sitzung: letzter Eintrag eine Eingabe, gerade eben
PROJ=$H/.claude/projects/${H//[\/.]/-}-halo-spaces; mkdir -p $PROJ
transkript() {   # <sessionId>
  python3 -I -c 'import json,sys,datetime
t=datetime.datetime.now(datetime.timezone.utc).isoformat()
print(json.dumps({"type":"user","timestamp":t,"message":{"role":"user","content":"Arbeite weiter"}},separators=(",",":")))' > $PROJ/$1.jsonl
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

# Tagesroutine um 13:00: Runde = claude -p mit eigener Sitzungs-ID im Protokoll unter ~/halo-nacht (schon bisher übergangen)
# und echter Vorfahre des Skripts (jetzt zusätzlich belegt). Nachbau: Sitzung arbeitet, ID nur im Protokoll
rm -f $H/.claude/sessions/$$.json; RUNDE=33333333-aaaa-4bbb-8ccc-000000000003; transkript $RUNDE
print -r -- "2026-12-03 13:00:05 Runde mit opus, Sitzung $RUNDE" > $H/halo-nacht/2026-12-03-tagesroutine.log
pruefe "Tagesroutine-Runde (ID im Protokoll) hält das Tag-Release nicht auf" "$(L 'belegt --ohne-aufrufer; print rc=$?')" "!Claude-Sitzung ${RUNDE[1,8]}"
rm $H/halo-nacht/2026-12-03-tagesroutine.log; sitzungsdatei $$ $RUNDE
pruefe "Tagesroutine-Runde als Vorfahre (ohne Protokollzeile) hält das Tag-Release nicht auf" "$(L 'belegt --ohne-aufrufer; print rc=$?')" "!Claude-Sitzung ${RUNDE[1,8]}"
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
RT() {   # Tag-Release prüfen; JZ, HT (Datum), BL, KT, CI, ZUS (weitere Optionen)
  HOME=$H HALO_REPO=$R HALO_BERICHTE=$T/b HALO_HEUTE=${HT:-2026-12-03} HALO_JETZT=${JZ:-1300} HALO_BELEGT=${BL:-} \
    HALO_TAG_KONTINGENT=${KT:-40 35} HALO_TAG_CI=${CI:-success 2026-12-03T11:50:00Z mac} \
    zsh $HIER/release-unter-tage.sh --tag ${=ZUS:-} --pruefen 3.41.0 $T/notes.md 2>&1; print rc=$? }
aufbau 2
pruefe "Tag-Release vor der Probe (2.12.) inaktiv" "$(HT=2026-12-02 RT)" 'ABBRUCH: Tag-Release erst ab 2026-12-03' 'rc=1'
pruefe "Tag-Release 12:59: zu früh" "$(JZ=1259 RT)" 'ABBRUCH: Tag-Release nur zwischen 13:00 und 15:00' 'rc=1'
pruefe "Tag-Release 15:01: zu spät (fällt aus)" "$(JZ=1501 RT)" 'ABBRUCH: Tag-Release nur zwischen 13:00 und 15:00' 'rc=1'
pruefe "Tag-Release: Woche mehr als 10 Punkte über Soll → fällt aus" "$(KT='50 39' RT)" 'ABBRUCH: Kontingent: Woche 50 % liegt 11 Punkte über dem Soll 39 %' 'rc=1'
pruefe "Tag-Release: Kontingent unlesbar → fällt aus" "$(KT='-' RT)" 'ABBRUCH: Kontingent nicht lesbar' 'rc=1'
pruefe "Tag-Release: belegt bleibt Sperre" "$(BL='CI-Lauf auf dem GitHub-Runner' RT)" 'ABBRUCH: neon belegt: CI-Lauf' 'rc=1'
pruefe "Tag-Release: nur 2 Produkt-Commits seit dem Release → kein Tag-Release" "$(RT)" 'ABBRUCH: nur 2 Commits mit Produktcode' 'rc=1'
pruefe "Tag-Release: weniger als 3 nur mit Fehler-Urteil des Directors" "$(ZUS='--director-fehler Absturz_beim_Start' RT)" \
  'OK: Bedingungen erfüllt \(Tag-Release.*2 Commits mit Produktcode.*Director: Absturz_beim_Start' 'rc=0'
aufbau 3
pruefe "Tag-Release: 3 Produkt-Commits, Stand um 13:00 grün → Bedingungen erfüllt" "$(RT)" 'OK: Bedingungen erfüllt \(Tag-Release' '3 Commits mit Produktcode' 'rc=0'
pruefe "Tag-Release ab 10.12. dauerhaft zugelassen (Maintainer 9.12.)" "$(HT=2026-12-10 RT)" 'OK: Bedingungen erfüllt \(Tag-Release' 'rc=0'
pruefe "Tag-Release 10.12. außerhalb 13:00 bis 15:00 weiter abgelehnt" "$(HT=2026-12-10 JZ=1530 RT)" 'ABBRUCH: Tag-Release nur zwischen 13:00 und 15:00' 'rc=1'
pruefe "Tag-Release: Stand erst nach 13:00 auf main → fällt aus" "$(CI='success 2026-12-03T12:05:00Z mac' RT)" 'ABBRUCH: Stand .* kam erst nach 13:00 auf main' 'rc=1'
pruefe "Tag-Release: Push-Lauf nicht grün → fällt aus" "$(CI='failure 2026-12-03T11:50:00Z mac' RT)" 'ABBRUCH: Stand .* auf main nicht vollständig grün' 'rc=1'
pruefe "Tag-Release: ohne grünen Mac-Job → fällt aus" "$(CI='success 2026-12-03T11:50:00Z -' RT)" 'ABBRUCH: Stand .* auf main nicht vollständig grün' 'rc=1'
c extension/d.js 2026-12-03T12:30:00+01:00
pruefe "Tag-Release: Code-Commit über origin/main (eigener Push) → kein Tag-Release" "$(RT)" 'ABBRUCH: lokale Commits über origin/main ändern Thunderbird' 'rc=1'
aufbau 3
GIT_COMMITTER_DATE=2026-12-03T09:30:00+01:00 git -C $R tag v3.40.1 origin/main~2   # Release unter Tage, Stand von 09:30
pruefe "Tag-Release und Release unter Tage schließen sich aus (Release am Tag 09:30)" "$(RT)" 'ABBRUCH: heute gab es schon ein Release am Tag \(v3\.40\.1' 'rc=1'
git -C $R tag -d v3.40.1 >/dev/null
pruefe "Tag-Release und Volldampf nicht zusammen" "$(ZUS=--volldampf RT)" 'ABBRUCH: --tag und --volldampf' 'rc=1'
# Release unter Tage (ohne --tag) nach einem Tag-Release: heute schon ein Release
pruefe "Release unter Tage nach einem Release heute: Abbruch (Ausschluss in Gegenrichtung)" \
  "$(HOME=$H HALO_REPO=$R HALO_BERICHTE=$T/b HALO_HEUTE=2026-12-03 HALO_JETZT=1400 HALO_BELEGT= HALO_GESCHEITERT='ja Test' \
      zsh $HIER/release-unter-tage.sh --pruefen 3.41.0 $T/notes.md 2>&1; print rc=$?)" 'ABBRUCH: heute schon ein Release' 'rc=1'
# --vorab (Vorprüfung der Tagesroutine ohne Sprachmodell): alles außer Version, README und Notizen, ändert nichts
RTV() { HOME=$H HALO_REPO=$R HALO_BERICHTE=$T/b HALO_HEUTE=${HT:-2026-12-03} HALO_JETZT=${JZ:-1300} HALO_BELEGT=${BL:-} \
    HALO_TAG_KONTINGENT=${KT:-40 35} HALO_TAG_CI=${CI:-success 2026-12-03T11:50:00Z mac} \
    zsh $HIER/release-unter-tage.sh --tag --vorab 2>&1; print rc=$? }
aufbau 3; git -C $R reset -q --hard origin/main   # ohne README-Commit: die Runde schreibt ihn erst
VK=$(git -C $R rev-parse HEAD)
pruefe "--vorab: 3 Produkt-Commits, grün um 13:00 → OK ohne Version, README und Notizen" "$(RTV)" \
  'OK: Bedingungen erfüllt \(Tag-Release.*3 Commits mit Produktcode.*Vorprüfung ohne Version, README und Notizen' 'rc=0'
pruefe "--vorab ändert nichts im Repo" "$(git -C $R rev-parse HEAD; git -C $R status --porcelain)" "^$VK\$"
pruefe "--vorab: belegt → Abbruch mit Grund (Tagesroutine wiederholt)" "$(BL='Testlauf (halo_test.py o. ä.)' RTV)" 'ABBRUCH: neon belegt: Testlauf' 'rc=1'
pruefe "--vorab: vor 13:00 → Abbruch" "$(JZ=1255 RTV)" 'ABBRUCH: Tag-Release nur zwischen 13:00 und 15:00' 'rc=1'
pruefe "--vorab: Stand nach 13:00 → Abbruch" "$(CI='success 2026-12-03T12:10:00Z mac' RTV)" 'ABBRUCH: Stand .* kam erst nach 13:00' 'rc=1'
aufbau 1; git -C $R reset -q --hard origin/main
pruefe "--vorab: 1 Produkt-Commit → Abbruch, Director-Urteil nötig" "$(RTV)" 'ABBRUCH: nur 1 Commits mit Produktcode' 'rc=1'
pruefe "--vorab nur mit --tag" "$(HOME=$H HALO_REPO=$R zsh $HIER/release-unter-tage.sh --vorab 2>&1; print rc=$?)" '--vorab nur mit --tag' 'rc=2'
# Einmalige Ausnahme 9.12.2026: nur die Zeitprüfung entfällt, nur mit Variable, am 9.12., vor 22:30
aufbau 3
RA() { HALO_TAGREL_AUSNAHME=${AV-2026-12-09} RT; }
pruefe "Ausnahme: ohne Variable 19:00 am 9.12. abgelehnt" "$(AV= HT=2026-12-09 JZ=1900 RA)" 'ABBRUCH: Tag-Release nur zwischen 13:00 und 15:00' '!AUSNAHME' 'rc=1'
pruefe "Ausnahme: Variable, anderes Datum abgelehnt" "$(HT=2026-12-10 JZ=1900 RA)" 'ABBRUCH: Tag-Release nur zwischen 13:00 und 15:00' '!AUSNAHME' 'rc=1'
pruefe "Ausnahme: Variable, 9.12. nach 22:30 abgelehnt" "$(HT=2026-12-09 JZ=2230 RA)" 'ABBRUCH: Tag-Release nur zwischen 13:00 und 15:00' '!AUSNAHME' 'rc=1'
pruefe "Ausnahme: Variable, 9.12. 19:00 zugelassen, Rest unverändert" "$(HT=2026-12-09 JZ=1900 RA)" 'AUSNAHME 9.12.2026 genutzt' 'OK: Bedingungen erfüllt' 'rc=0'
pruefe "Ausnahme: belegt bleibt auch mit Ausnahme abgelehnt" "$(BL='Testlauf (halo_test.py o. ä.)' HT=2026-12-09 JZ=1900 RA)" 'ABBRUCH: neon belegt' 'rc=1'
# 16:00-Prüfung vor publish.sh (Funktion tagrel_ende_pruefen) getrennt: Definition aus dem Skript, gleiche Uhr wie die 13-15-Uhr-Prüfung
EP() {   # <Variable> <Datum> <HHMM>
  { print -r -- 'TAGREL=1 HALO_TAGREL_AUSNAHME=$1 HEUTE=$2 J=$3'
    print -r -- 'abbruch() { print -r -- "ABBRUCH: $1"; exit 1 }'
    sed -n '/^ausnahme_ok()/p;/^tagrel_ende_pruefen()/,/^}/p' $HIER/release-unter-tage.sh
    print -r -- 'tagrel_ende_pruefen; print rc=$?'; } > $T/ende.zsh
  zsh $T/ende.zsh "$@" 2>&1; }
pruefe "Ende 16:00: Variable, 9.12. 19:00 zugelassen" "$(EP 2026-12-09 2026-12-09 1900)" 'AUSNAHME 9.12.2026 genutzt: Grenze 16:00' 'rc=0'
pruefe "Ende 16:00: ohne Variable 19:00 abgelehnt" "$(EP '' 2026-12-09 1900)" 'ABBRUCH: nach 16:00' '!AUSNAHME'
pruefe "Ende 16:00: 10.12. abgelehnt" "$(EP 2026-12-09 2026-12-10 1900)" 'ABBRUCH: nach 16:00' '!AUSNAHME'
pruefe "Ende 16:00: 9.12. 22:30 abgelehnt" "$(EP 2026-12-09 2026-12-09 2230)" 'ABBRUCH: nach 16:00' '!AUSNAHME'
pruefe "Ende 16:00: 15:59 ohne Variable ok" "$(EP '' 2026-12-09 1559)" 'rc=0' '!ABBRUCH'
pruefe "Skript: 16:00-Prüfung liest keine echte Uhr mehr" "$(grep -vE '^#' $HIER/release-unter-tage.sh | grep -cE 'date \+%H%M\) *>= *1600')" '^0$'
pruefe "Skript: Tag-Release nie SKIP_TESTS, release.sh nur mit NUR_CI, Veröffentlichung spätestens 16:00" \
  "$(grep -vE '^#' $HIER/release-unter-tage.sh | grep -cE 'SKIP_TESTS|FORCE_TESTS|HOTFIX='; grep -c '^NUR_CI=1 ./release.sh' $HIER/release-unter-tage.sh; grep -c 'nach 16:00' $HIER/release-unter-tage.sh)" '^0$' '^1$' '^[1-9]'
exit $FEHLER
