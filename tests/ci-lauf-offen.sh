#!/bin/zsh
# Nur lesend: Gibt es für einen Commit schon einen Testlauf, der läuft oder wartet (status queued/in_progress/waiting/pending)?
#   tests/ci-lauf-offen.sh <sha> [<Ereignis>]   mit Ereignis (z. B. workflow_dispatch) nur Läufe dieser Art (gruppe-nach-main.zsh:
#                                               der Push-Lauf hat kein Windows, Fable-Prüfung 22.12.2026 F19)
#   Exitcode 0 = ja (oder gh-Aufruf gescheitert: im Zweifel NICHT starten), 1 = nein, es darf gestartet werden.
# Alle Dispatch-Stellen der Schleife (lauf.sh main_ci, rot_ruecknahme, gruppe-nach-main.zsh) fragen vorher hier:
# höchstens ein Testlauf je Commit (Board TctMY).
sha=$1; [[ -n $sha ]] || { print -u2 "Aufruf: ci-lauf-offen.sh <sha>"; exit 0 }
[[ $sha == [0-9a-f](#c40) ]] || sha=$(gh api repos/sruf79/halo-spaces/commits/$sha --jq .sha 2>/dev/null || print -r -- $sha)   # gh run list -c findet nur die volle Kennung
out=$(gh run list -R sruf79/halo-spaces -w test.yml -c $sha ${2:+-e} $2 -L 30 --json status --jq '.[].status' 2>&1) || {
  print -r -- "$(date '+%F %T') ci-lauf-offen: gh run list scheiterte für ${sha[1,7]}, kein Start: ${out[1,120]}" >> ${LOG:-/dev/null}; exit 0 }
print -r -- "$out" | grep -qE '^(queued|in_progress|waiting|pending|requested)$'
