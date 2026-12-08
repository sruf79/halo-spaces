#!/bin/bash
# Wie testet der Job mac bei einem Push auf main dunkel? (CI-Job changes; Board „Dunkel-Lauf verkleinern“ Schritt 2,
# Maintainer 19.11.2026: Dunkel bleibt bei jedem Release-Stand Pflicht)
#   tests/dunkel-umfang.sh <basis> <vorher> [<ziel>]
# <basis>: zuletzt voll dunkel grün getesteter Stand auf main (leer: unbekannt), <vorher>: Stand vor dem Push
# (github.event.before; leer oder Nullen: nur der Commit <ziel>), <ziel>: Standard HEAD.
# Letzte Zeile der Ausgabe:
#   aus     seit <basis> keine Farben betroffen (tests/farben-betroffen.sh) – nur hell
#   voll    Farben betroffen und „[dunkel]“ in einer Commit-Nachricht dieses Pushs (Nachtlauf vor dem Release)
#   farben  Farben betroffen, sonst – nur die Farbprüfungen dunkel (halo_test.py --nur-farben, etwa 7 statt 38 Minuten)
# Ein Lauf mit „farben“ ist nie ein voll dunkel getesteter Stand: <basis> bleibt, bis ein voller Lauf grün war, und
# release.sh nimmt ihn nicht als Beleg für dunkel. Von Hand gestartete Läufe testen immer voll (Job changes).
set -u
cd "$(dirname "$0")/.."
BASIS=${1:-}
VORHER=${2:-}
ZIEL=${3:-HEAD}
if ! tests/farben-betroffen.sh "$BASIS" "$ZIEL"; then
  echo aus
  exit 0
fi
# Commits dieses Pushs; ohne bekannten Vorgänger nur der letzte (im Zweifel nicht voll, die Basis bleibt ja stehen)
if [ -n "$VORHER" ] && ! [[ "$VORHER" =~ ^0+$ ]] && git cat-file -e "$VORHER^{commit}" 2>/dev/null; then
  NACHRICHTEN=$(git log --format=%B "$VORHER..$ZIEL" 2>/dev/null)
else
  NACHRICHTEN=$(git log -1 --format=%B "$ZIEL" 2>/dev/null)
fi
if printf '%s\n' "$NACHRICHTEN" | grep -qF '[dunkel]'; then
  echo "Dunkel voll: [dunkel] in einer Commit-Nachricht des Pushs"
  echo voll
else
  echo "Dunkel nur Farbprüfungen (voll erst mit [dunkel] im Push, im Nachtlauf oder von Hand)"
  echo farben
fi
