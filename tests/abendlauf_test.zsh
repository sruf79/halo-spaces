# Prüfung des Abendlaufs des Tageszweigs (tests/abendlauf.zsh, Plan Prüfzeit Nr. 4) ohne Netz und ohne Thunderbird:
# gh als Attrappe, Wegwerf-Repo mit origin.
# Aufruf: zsh tests/abendlauf_test.zsh   → je Fall eine Zeile OK/FEHLER, Exitcode 1 bei einem Fehler
emulate -L zsh
HIER=${0:A:h}
T=$(mktemp -d) || exit 1
trap 'rm -rf $T' EXIT
FEHLER=0 N=0
pruefe() { local n=$1; shift; if eval "$@" >/dev/null 2>&1; then print "OK      $n"; else print "FEHLER  $n"; FEHLER=1; fi; N=$((N + 1)) }

# Wegwerf-Repo: origin mit main und Tageszweig; abendlauf.zsh liegt in <repo>/tests (REPO = Ordner darüber)
git init -q --bare $T/origin.git
git clone -q $T/origin.git $T/repo 2>/dev/null
cd $T/repo && git config user.email t@t && git config user.name t
mkdir -p tests extension && cp $HIER/abendlauf.zsh $HIER/ci-noetig.sh tests/ && print a > README.md
git add -A && git commit -qm basis && git push -q origin HEAD:main 2>/dev/null
git switch -qc pruef/tagesroutine-20261204 && print x > extension/x.js && git add -A && git commit -qm tb && git push -q origin HEAD:pruef/tagesroutine-20261204 2>/dev/null
git switch -qc pruef/doku main && print b > README.md && git commit -qam doku && git push -q origin HEAD:pruef/doku 2>/dev/null
cd $T

# gh-Attrappe: workflow run legt einen Lauf an, run list gibt ihn aus, run view meldet Zustand aus $T/zustand
cat > $T/gh <<'E'
#!/bin/zsh
D=${0:h}
case "$1 $2" in
  "workflow run") n=$(( $(cat $D/naechste 2>/dev/null || print 500) + 1 )); print $n > $D/naechste
                  print -r -- "$*" >> $D/aufrufe; print $n >> $D/laeufe; exit 0 ;;
  "run list") jq -n --arg sha "$(git -C $D/repo rev-parse origin/pruef/tagesroutine-20261204)" --rawfile l $D/laeufe \
                '[$l | split("\n")[] | select(. != "") | {databaseId: tonumber, headSha: $sha}]' | jq "${@[-1]}" -r 2>/dev/null
              [[ -s $D/laeufe ]] || print 0; exit 0 ;;
  "run view") [[ -e $D/uhr2 ]] && mv $D/uhr2 $D/uhr
              if [[ "$*" == *--log-failed* ]]; then print "mac	Test hell	2026-12-04T21:00:00Z FEHLER  Kalender: Abstand – 9 px"; exit 0; fi
              f=$(print -r -- "$*" | grep -o -- '--jq [.a-z]*' | cut -d' ' -f2)
              [[ $f == .status ]] && cat $D/zustand || cat $D/ergebnis; exit 0 ;;
  "run cancel") print -r -- "$*" >> $D/abgebrochen; exit 0 ;;
esac
exit 0
E
chmod +x $T/gh
neu() { rm -f $T/aufrufe $T/laeufe $T/abgebrochen $T/naechste $T/nacht/*(N); print completed > $T/zustand; print success > $T/ergebnis }
mkdir -p $T/nacht
los() { HALO_ABEND_GH=$T/gh HALO_NACHT_DIR=$T/nacht HALO_ABEND_RUNNER=${RUNNER:-0} HALO_ABEND_SCHLAF=0 HALO_ABEND_SUCHE=0 \
  HALO_JETZT=${JETZT:-2026-12-04T21:00+01:00} zsh $T/repo/tests/abendlauf.zsh $1 2026-12-04 > $T/out 2>$T/err }

neu; los pruef/tagesroutine-20261204
pruefe "vor 22:30, Thunderbird-Änderungen: Mac hell und Windows gestartet" \
  'grep -q "ziel=mac-hell" $T/aufrufe && grep -q "ziel=windows" $T/aufrufe && [[ $(wc -l < $T/aufrufe) -eq 2 ]]'
pruefe "grün: je eine Zeile für den Bericht, keine Übergabe" 'grep -q "mac-hell: Lauf .* grün" $T/out && grep -q "windows: Lauf .* grün" $T/out && [[ ! -e $T/nacht/uebergabe-2026-12-04.md ]]'
pruefe "Läufe vermerkt (keine Wiederholung durch ci-wiederholen.sh)" '[[ $(wc -l < $T/nacht/abendlauf-laeufe.txt) -eq 2 ]]'
neu; print failure > $T/ergebnis; los pruef/tagesroutine-20261204
pruefe "rot: Punkt mit Job, Prüfung und Fehlerzeile in der Übergabe" 'grep -q "^## Abendlauf des Tageszweigs" $T/nacht/uebergabe-2026-12-04.md && grep -q "^- mac: Kalender: Abstand – 9 px" $T/nacht/uebergabe-2026-12-04.md'
neu; JETZT=2026-12-04T22:31+01:00 los pruef/tagesroutine-20261204
pruefe "nach 22:30: entfällt mit Zeile, nichts gestartet" 'grep -q "entfällt (nach 22:30)" $T/out && [[ ! -e $T/aufrufe ]]'
neu; RUNNER=1 los pruef/tagesroutine-20261204
pruefe "Runner.Worker läuft: entfällt" 'grep -q "entfällt (Runner.Worker" $T/out && [[ ! -e $T/aufrufe ]]'
neu; los pruef/doku
pruefe "ohne Thunderbird-Änderungen: entfällt" 'grep -q "entfällt (keine Thunderbird" $T/out && [[ ! -e $T/aufrufe ]]'
# Start um 22:29, Läufe enden nicht: beim ersten Abfragen des Zustands springt die Uhr auf 00:00:30
neu; print in_progress > $T/zustand; print 2026-12-04T22:29+01:00 > $T/uhr; print 2026-12-05T00:00:30+01:00 > $T/uhr2
JETZT=@$T/uhr los pruef/tagesroutine-20261204
pruefe "um 00:00 nicht fertig: beide abgebrochen und gemeldet, keine Übergabe" \
  '[[ $(wc -l < $T/abgebrochen) -eq 2 ]] && grep -q "mac-hell: Lauf .* um 00:00 nicht fertig, abgebrochen" $T/out && [[ ! -e $T/nacht/uebergabe-2026-12-04.md ]]'
# Start 22:00, Uhr springt auf 23:59, Läufe dann fertig: kein Abbruch
neu; print 2026-12-04T22:00+01:00 > $T/uhr; print 2026-12-04T23:59+01:00 > $T/uhr2
JETZT=@$T/uhr los pruef/tagesroutine-20261204; rm -f $T/uhr2
pruefe "Grenze bleibt 00:00 (vor Mitternacht kein Abbruch)" '[[ ! -e $T/abgebrochen ]] && grep -q "mac-hell: Lauf .* grün" $T/out'

# ci-wiederholen.sh lässt die Läufe des Abendlaufs aus
pruefe "ci-wiederholen.sh kennt abendlauf-laeufe.txt" 'grep -q "abendlauf-laeufe.txt" $HIER/ci-wiederholen.sh'

print "\n$N Prüfungen, $( (( FEHLER )) && print "mit Fehlern" || print "alle OK")"
exit $FEHLER
