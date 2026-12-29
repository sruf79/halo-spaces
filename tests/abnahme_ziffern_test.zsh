# Prüfung: tests/abnahme-je-lauf.zsh wertet einen Hash nur aus Ziffern als Kandidaten, eine 11-stellige Lauf-Nummer nicht.
# Aufruf: zsh tests/abnahme_ziffern_test.zsh   → je Fall eine Zeile OK/FEHLER, Exitcode 1 bei einem Fehler
emulate -L zsh
HIER=${0:A:h}
T=$(mktemp -d) || exit 1
trap 'rm -rf $T' EXIT
FEHLER=0
ok() { print "OK      $1" }
fehler() { print "FEHLER  $1"; FEHLER=1 }
pruefe() { local n=$1; shift; if eval "$@" >/dev/null 2>&1; then ok $n; else fehler $n; fi }

export GIT_AUTHOR_NAME=t GIT_AUTHOR_EMAIL=t@t GIT_COMMITTER_NAME=t GIT_COMMITTER_EMAIL=t@t
mkdir -p $T/repo $T/nacht
cd $T/repo && git init -q && git commit -q --allow-empty -m a || exit 1
# Commit suchen, dessen 7-stelliger Kurz-Hash nur aus Ziffern besteht (Wahrscheinlichkeit je Versuch rund 4 %)
Z=
for i in {1..2000}; do
  git commit -q --allow-empty -m "z$i"
  h=$(git rev-parse --short=7 HEAD)
  if [[ $h == <-> ]]; then Z=$h; break; fi
done
[[ -n $Z ]] || { print "FEHLER  kein Ziffern-Hash gefunden"; exit 1 }
cd $HIER
python3 -I - $T/board.json $Z <<'PY'
import json, sys
f, z = sys.argv[1:]
def it(i, b): return {"id": i, "title": "Mail: " + i, "status": "Wartet auf Prüfung", "body": b}
json.dump({"items": [
  it("PVTI_ziffern", "committet %s, zur Abnahme" % z),
  it("PVTI_lauf", "committet 24543826717, zur Abnahme"),
]}, open(f, "w"))
PY
print -r -- '#!/bin/zsh
if [[ $1 == export ]]; then cat '$T'/board.json; else print -r -- "$*" >> '$T'/board.log; fi' > $T/board.zsh
export HALO_REPO=$T/repo HALO_ABJ_BOARD="zsh $T/board.zsh" HALO_ABJ_NACHT=$T/nacht HALO_ABJ_BERICHTE=$T/b \
  HALO_ABJ_GRUEN=$(git -C $T/repo rev-parse HEAD) HALO_ABJ_KONTINGENT="Woche 10 % · 5 Stunden 10 %" \
  HALO_ABJ_MAC="belegt (Test)" HALO_ABJ_CLAUDE=false HALO_ABJ_WT=$T/wt HALO_ABJ_FRAGEN=$T/fragen.md HALO_ABJ_REST=$T/rest.md
P=$(zsh $HIER/abnahme-je-lauf.zsh --probe 2>&1)
pruefe "Hash nur aus Ziffern ($Z) ist Kandidat" '[[ $P == *"würde prüfen: PVTI_ziffern "* ]]'
pruefe "11-stellige Lauf-Nummer ist kein Kandidat" '[[ $P != *PVTI_lauf* ]]'
exit $FEHLER
