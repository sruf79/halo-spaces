#!/bin/zsh
# Logik-Test für nacht_sichern (tests/nacht-sichern.zsh) mit temporären Repos und einem lokalen bare-Repo als origin.
#   zsh tests/nacht_sichern_test.zsh        (Gegenprobe: HALO_OHNE_FUNKTION=1 ersetzt sie durch eine leere Funktion → rot)
emulate -L zsh
T=$(mktemp -d)
trap 'rm -rf $T' EXIT
LOG=$T/log; log() { print -r -- "$*" >> $LOG }
source ${0:A:h}/nacht-sichern.zsh
[[ -n $HALO_OHNE_FUNKTION ]] && nacht_sichern() { : }
export GIT_AUTHOR_NAME=t GIT_AUTHOR_EMAIL=t@t GIT_COMMITTER_NAME=t GIT_COMMITTER_EMAIL=t@t
fehler=0
pruefe() { if eval $2; then print -r -- "OK $1"; else print -r -- "FEHLER $1"; fehler=1; fi }
neu() {   # frisches origin (bare) und Klon mit einem Start-Commit
  rm -rf $T/o.git $T/r; git init -q --bare -b main $T/o.git; git clone -q $T/o.git $T/r 2>/dev/null
  git -C $T/r checkout -q -b main 2>/dev/null; print a > $T/r/a; git -C $T/r add a; git -C $T/r commit -qm "Start"
  git -C $T/r push -q origin main; : > $T/ueb; : > $LOG
}
S() { nacht_sichern $T/r $T/ueb 2026-12-13 }

neu; print b > $T/r/b; git -C $T/r add b; git -C $T/r commit -qm "Kalender: Abstand (QQz38)"
SP=$(git -C $T/r rev-parse main); S
pruefe "ungepusht: Zweig auf origin" 'git -C $T/o.git rev-parse -q --verify refs/heads/pruef/nacht-2026-12-13-${SP[1,8]} >/dev/null'
pruefe "ungepusht: Zeile mit Zweig, Titel, Board-ID" 'grep -qF -- "- Nacht-Commit gesichert: pruef/nacht-2026-12-13-${SP[1,8]}, Kalender: Abstand (QQz38), QQz38" $T/ueb'
pruefe "ungepusht: Übergabe-Punkt „Sicherungszweig noch nicht in main“ mit Zweig und Anzahl" 'grep -qxF -- "- Sicherungszweig noch nicht in main: pruef/nacht-2026-12-13-${SP[1,8]}, 1 Commits" $T/ueb'
pruefe "ungepusht: lokales main gleich origin/main" '[[ $(git -C $T/r rev-parse main) == $(git -C $T/o.git rev-parse main) ]]'
pruefe "ungepusht: origin/main selbst unverändert (kein Push auf main)" '! git -C $T/o.git cat-file -e $SP:b 2>/dev/null || [[ $(git -C $T/o.git rev-parse main) != $SP ]]'

neu; S
pruefe "nichts vorne: kein Zweig, keine Zeile" '[[ -z $(git -C $T/o.git branch --list "pruef/*") && ! -s $T/ueb ]]'

neu; print b > $T/r/b; git -C $T/r add b; git -C $T/r commit -qm "Tests: x"; print u > $T/r/u; S
pruefe "unsaubere Arbeitskopie: Zweig gesichert, aber kein Reset" '[[ -n $(git -C $T/o.git branch --list "pruef/nacht-*") && $(git -C $T/r rev-parse main) != $(git -C $T/o.git rev-parse main) ]]'
pruefe "unsaubere Arbeitskopie: Meldung in Übergabe und Protokoll" 'grep -q "Arbeitskopie nicht sauber" $T/ueb && grep -q "Arbeitskopie nicht sauber" $LOG && [[ -e $T/r/u ]]'

neu; print b > $T/r/b; git -C $T/r add b; git -C $T/r commit -qm "Tests: y"; git -C $T/r checkout -q -b anderer; S
pruefe "anderer Zweig ausgecheckt: kein Reset, Meldung" 'grep -q "Zweig ist anderer" $T/ueb && [[ $(git -C $T/r rev-parse main) != $(git -C $T/o.git rev-parse main) ]]'
exit $fehler
