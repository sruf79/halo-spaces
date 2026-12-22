# Prüfung von text_seit_gruen (tests/lauf-hilfen.zsh) und des Board-Durchgang-Anschlusses der Schleife, ohne Netz, Claude
# und Thunderbird, in einem Wegwerf-Repo.
# Aufruf: zsh tests/lauf_ci_text_test.zsh   → je Fall eine Zeile OK/FEHLER, Exitcode 1 bei einem Fehler
emulate -L zsh
setopt extendedglob   # wie lauf.sh
HIER=${0:A:h}
T=$(mktemp -d) || exit 1
trap 'rm -rf $T' EXIT
FEHLER=0
ok() { print "OK      $1" }
fehler() { print "FEHLER  $1"; FEHLER=1 }
pruefe() { local n=$1; shift; if eval "$@" >/dev/null 2>&1; then ok $n; else fehler $n; fi }
source $HIER/lauf-hilfen.zsh
R=$T/r; mkdir -p $R/tests $R/extension $R/chrome
cp $HIER/ci-noetig.sh $R/tests/
export GIT_AUTHOR_NAME=t GIT_AUTHOR_EMAIL=t@l GIT_COMMITTER_NAME=t GIT_COMMITTER_EMAIL=t@l
g() { git -C $R "$@" }
g init -q
printf '{\n  "name": "x",\n  "version": "1.0.0"\n}\n' > $R/extension/manifest.json
print a > $R/chrome/a.css; print t > $R/README.md; print '{}' > $R/updates.json
g add -A; g commit -qm c0; C0=$(g rev-parse HEAD)
print mehr >> $R/README.md; g commit -qam text; C1=$(g rev-parse HEAD)
sed -i '' 's/1.0.0/1.0.1/' $R/extension/manifest.json; print '{"v":1}' > $R/updates.json; g add -A; g commit -qm rel; C2=$(g rev-parse HEAD)
sed -i '' 's/"x"/"y"/' $R/extension/manifest.json; g commit -qam manifest-anderes; C3=$(g rev-parse HEAD)
print b >> $R/chrome/a.css; g commit -qam css; C4=$(g rev-parse HEAD)
pruefe "nur Text: kein neuer Lauf" 'text_seit_gruen $C0 $C1 $R'
pruefe "Release-Commit (nur Zeile version, updates.json): kein neuer Lauf" 'text_seit_gruen $C0 $C2 $R'
pruefe "andere Manifest-Änderung: neuer Lauf" '! text_seit_gruen $C0 $C3 $R'
pruefe "CSS geändert: neuer Lauf" '! text_seit_gruen $C0 $C4 $R'
pruefe "gleicher Stand: kein neuer Lauf" 'text_seit_gruen $C4 $C4 $R'
pruefe "Rückwärts (von kein Vorfahre): neuer Lauf" '! text_seit_gruen $C2 $C0 $R'
pruefe "unbekannter Commit: neuer Lauf" '! text_seit_gruen 0000000000000000000000000000000000000000 $C1 $R'
pruefe "Version im Manifest der Arbeitskopie unverändert (Index sauber)" '[[ -z $(g status --porcelain) ]]'
L=$HIER/lauf.sh
pruefe "lauf.sh: main_ci fragt zuerst den jüngsten grünen Windows-Lauf (windows_gruen_stand, text_seit_gruen)" 'grep -q "windows_gruen_stand) && text_seit_gruen" $L'
pruefe "lauf.sh: Board-Durchgang in der Hauptschleife nur in Phase tag/abend, nie trocken" 'grep -q "board_durchgang_tag" $L && grep -q "PHASE == (tag|abend)" $L && grep -qx "BOARD_DURCHGANG=an" $HIER/lauf.conf'
exit $FEHLER
