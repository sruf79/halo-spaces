# Prüfung der Hänger-Prüfung im Kandidaten-Schritt von tests/abnahme-je-lauf.zsh (Lücke 1) ohne Claude, ohne Netz,
# im Wegwerf-Ordner (Board-Attrappe, Wegwerf-Repo, Mac „belegt“: das Skript endet vor Claude).
# Aufruf: zsh tests/abnahme_haenger_test.zsh   → je Fall eine Zeile OK/FEHLER, Exitcode 1 bei einem Fehler
emulate -L zsh
HIER=${0:A:h}
T=$(mktemp -d) || exit 1
trap 'rm -rf $T' EXIT
FEHLER=0
ok() { print "OK      $1" }
fehler() { print "FEHLER  $1"; FEHLER=1 }
pruefe() { # <Name> <Befehl …>: Erfolg = Exitcode 0
  local n=$1; shift
  if eval "$@" >/dev/null 2>&1; then ok $n; else fehler $n; fi
}

export GIT_AUTHOR_NAME=t GIT_AUTHOR_EMAIL=t@t GIT_COMMITTER_NAME=t GIT_COMMITTER_EMAIL=t@t
mkdir -p $T/repo $T/nacht
( cd $T/repo && git init -q && git commit -q --allow-empty -m a && print x > f && git add f && git commit -q -m c1 \
  && print y > f && git commit -qam c2 ) || { print "FEHLER  Wegwerf-Repo nicht anlegbar"; exit 1 }
C1=$(git -C $T/repo rev-parse --short HEAD~1) C2=$(git -C $T/repo rev-parse --short HEAD)
python3 -I - $T/board.json $C1 $C2 <<'PY'
import json, sys
f, c1, c2 = sys.argv[1:]
z = "committet %s, zur Abnahme" % c1
def it(i, b): return {"id": i, "title": "Mail: " + i, "status": "Wartet auf Prüfung", "body": b}
json.dump({"items": [
  it("PVTI_normal", z),
  it("PVTI_mangel_haengt", z + "\n\nAbnahme: Mangel – x\n\nFehlversuch 1: Abnahme abgelehnt: x"),
  it("PVTI_rest_haengt", z + "\n\nAbnahme: Rest offen – y"),
  it("PVTI_nachbau", z + "\n\nAbnahme: Mangel – x\n\nFehlversuch 1: x\n\ncommittet %s (Nachbau)" % c2),
  it("PVTI_abgenommen", z + "\n\nabgenommen 2026-12-22 (Abnahme je Lauf): ok"),
  it("PVTI_nachbau_abgenommen", z + "\n\nAbnahme: Rest offen – y\n\ncommittet %s\n\nabgenommen 2026-12-23: ok" % c2),
]}, open(f, "w"))
PY
print -r -- '#!/bin/zsh
if [[ $1 == export ]]; then cat '$T'/board.json; else print -r -- "$*" >> '$T'/board.log; fi' > $T/board.zsh
export HALO_REPO=$T/repo HALO_ABJ_BOARD="zsh $T/board.zsh" HALO_ABJ_NACHT=$T/nacht HALO_ABJ_BERICHTE=$T/b \
  HALO_ABJ_GRUEN=$(git -C $T/repo rev-parse HEAD) HALO_ABJ_KONTINGENT="Woche 10 % · 5 Stunden 10 %" \
  HALO_ABJ_MAC="belegt (Test)" HALO_ABJ_CLAUDE=false HALO_ABJ_WT=$T/wt HALO_ABJ_FRAGEN=$T/fragen.md HALO_ABJ_REST=$T/rest.md

P=$(zsh $HIER/abnahme-je-lauf.zsh --probe 2>&1)
pruefe "Probe: normaler Kandidat" '[[ $P == *"würde prüfen: PVTI_normal "* ]]'
pruefe "Probe: Nachbau nach Mangel ist Kandidat" '[[ $P == *"würde prüfen: PVTI_nachbau "* ]]'
pruefe "Probe: Mangel ohne Nachbau wird zurückgesetzt" '[[ $P == *"würde zurücksetzen (Abnahme-Urteil offen): PVTI_mangel_haengt "* ]]'
pruefe "Probe: Rest ohne Nachbau wird zurückgesetzt" '[[ $P == *"würde zurücksetzen (Abnahme-Urteil offen): PVTI_rest_haengt "* ]]'
pruefe "Probe: abgenommen bleibt unberührt" '[[ $P != *PVTI_abgenommen* ]]'
pruefe "Probe: Nachbau abgenommen bleibt unberührt" '[[ $P != *PVTI_nachbau_abgenommen* ]]'
pruefe "Probe: zwei Kandidaten" '[[ $P == *"Probe, 2 Einträge würden geprüft"* ]]'
pruefe "Probe: schreibt nichts ins Board" '[[ ! -s $T/board.log ]]'

S=$(zsh $HIER/abnahme-je-lauf.zsh 2>&1)
pruefe "scharf: endet vor Claude (Mac belegt)" '[[ $S == *"verschoben: Mac belegt (Test), 2 Einträge warten"* ]]'
pruefe "scharf: Notiz mit „zurück auf“ am Mangel-Hänger" 'grep -q "^notiz PVTI_mangel_haengt zurück auf In Progress: Abnahme-Urteil offen" $T/board.log'
pruefe "scharf: Status In Progress am Mangel-Hänger" 'grep -qx "status PVTI_mangel_haengt arbeit" $T/board.log'
pruefe "scharf: Status In Progress am Rest-Hänger" 'grep -qx "status PVTI_rest_haengt arbeit" $T/board.log'
pruefe "scharf: sonst nichts geschrieben" '(( $(wc -l < $T/board.log) == 4 ))'
exit $FEHLER
