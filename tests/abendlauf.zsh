#!/bin/zsh
# Abendlauf des Tageszweigs (Plan Prüfzeit Nr. 4; Fable 4.12.2026 im Auftrag des Maintainers, Maintainer S1;
# docs/testrechner.md „Abendlauf des Tageszweigs“). tests/tagesroutine.sh ruft es einmal nach ihrem Ende auf:
#   zsh tests/abendlauf.zsh <zweig> <datum JJJJ-MM-TT>
# Startet zur Spitze des Tageszweigs einen Lauf von Hand ziel=mac-hell (nur hell) und danach ziel=windows. Nur wenn der
# Zweig Thunderbird-Änderungen enthält (tests/ci-noetig.sh), kein Runner.Worker läuft und es vor 22:30 (Wien) ist; sonst
# entfällt der Lauf mit einer Zeile. Wartet bis zum Ende, höchstens bis 00:00: dann bricht es ab und meldet „nicht
# fertig“. Keine Wiederholung durch ci-wiederholen.sh (die Läufe stehen in ~/halo-nacht/abendlauf-laeufe.txt). Rot geht
# mit Job, Prüfung und Fehlerzeile als Punkt in ~/halo-nacht/uebergabe-<datum>.md; der Lauf ändert nichts an main und
# zählt für keine Marke.
# Ausgabe: Zeilen für den Bericht (die Tagesroutine hängt sie an). Exitcode 0 immer (nur Bericht).
# Für Tests: HALO_JETZT (ISO mit Zone) ersetzt die Uhr, HALO_ABEND_GH ersetzt gh, HALO_ABEND_RUNNER=0|1 ersetzt pgrep,
# HALO_ABEND_SCHLAF ersetzt die 60 s Wartezeit, HALO_NACHT_DIR ersetzt ~/halo-nacht.
emulate -L zsh
setopt pipefail
ZWEIG=$1 DATUM=$2
[[ -n $ZWEIG && -n $DATUM ]] || { print -u2 "Aufruf: tests/abendlauf.zsh <zweig> <datum>"; exit 2 }
path=(/opt/homebrew/bin /usr/local/bin $path)
R=sruf79/halo-spaces
REPO=${0:A:h:h}
NACHT=${HALO_NACHT_DIR:-$HOME/halo-nacht}
GH=${HALO_ABEND_GH:-gh}
SCHLAF=${HALO_ABEND_SCHLAF:-60}
mkdir -p $NACHT

jetzt() {
  if [[ -n $HALO_JETZT ]]; then
    local j=$HALO_JETZT
    [[ $j == @* ]] && j=$(<${j#@})   # @<datei>: Uhr aus einer Datei (Tests, die die Zeit vorrücken)
    python3 -I -c 'import sys, datetime; print(int(datetime.datetime.fromisoformat(sys.argv[1]).timestamp()))' $j
  else
    date +%s
  fi
}
wien_min() { local t=$(jetzt); print $(( 10#$(TZ=Europe/Vienna date -r $t +%H) * 60 + 10#$(TZ=Europe/Vienna date -r $t +%M) )) }
zeile() { print -r -- "- Abendlauf des Tageszweigs ($ZWEIG): $*" }

# Grenzen
(( $(wien_min) < 22 * 60 + 30 )) || { zeile "entfällt (nach 22:30)"; exit 0 }
if [[ -n $HALO_ABEND_RUNNER ]]; then (( HALO_ABEND_RUNNER )) && { zeile "entfällt (Runner.Worker läuft)"; exit 0 }
elif pgrep -f Runner.Worker >/dev/null 2>&1; then zeile "entfällt (Runner.Worker läuft)"; exit 0; fi
git -C $REPO fetch -q origin main $ZWEIG 2>/dev/null
SHA=$(git -C $REPO rev-parse -q --verify "origin/$ZWEIG^{commit}" 2>/dev/null) || { zeile "entfällt (Zweig nicht auf GitHub)"; exit 0 }
BASIS=$(git -C $REPO merge-base origin/main $SHA 2>/dev/null) || { zeile "entfällt (gemeinsamer Stand mit main unbekannt)"; exit 0 }
$REPO/tests/ci-noetig.sh $BASIS $SHA || { zeile "entfällt (keine Thunderbird-Änderungen auf dem Zweig)"; exit 0 }

# starten: Mac hell und Windows (seit dem Rückweg in der CI auf demselben Runner halo-mac, sie laufen nacheinander)
typeset -A LAUF
for ZIEL in mac-hell windows; do
  VOR=$($GH run list -R $R -w test.yml -b $ZWEIG -e workflow_dispatch -L 20 --json databaseId --jq '[.[].databaseId] | max // 0' 2>/dev/null)
  $GH workflow run test.yml -R $R -f ziel=$ZIEL --ref $ZWEIG >/dev/null 2>&1 || { zeile "$ZIEL: Start scheiterte"; continue }
  ID=
  for i in {1..12}; do
    ID=$($GH run list -R $R -w test.yml -b $ZWEIG -e workflow_dispatch -L 20 --json databaseId,headSha \
      --jq "[.[] | select(.databaseId > ${VOR:-0} and .headSha == \"$SHA\") | .databaseId] | min // empty" 2>/dev/null)
    [[ -n $ID ]] && break
    sleep ${HALO_ABEND_SUCHE:-5}
  done
  [[ -n $ID ]] || { zeile "$ZIEL: gestartet, Lauf nicht gefunden"; continue }
  LAUF[$ZIEL]=$ID
  print -r -- "$ID	$ZWEIG	$ZIEL	$DATUM" >> $NACHT/abendlauf-laeufe.txt
done
(( ${#LAUF} )) || exit 0

# warten bis zum Ende, höchstens bis 00:00 (Wien); ein späterer Aufruf vor Mitternacht ist nicht möglich (Grenze 22:30)
GRENZE=$(( $(jetzt) + (24 * 60 - $(wien_min)) * 60 ))
while true; do
  OFFEN=0
  for ZIEL in ${(k)LAUF}; do
    [[ $($GH run view $LAUF[$ZIEL] -R $R --json status --jq .status 2>/dev/null) == completed ]] || OFFEN=1
  done
  (( OFFEN )) || break
  if (( $(jetzt) >= GRENZE )); then
    for ZIEL in ${(k)LAUF}; do
      [[ $($GH run view $LAUF[$ZIEL] -R $R --json status --jq .status 2>/dev/null) == completed ]] && continue
      $GH run cancel $LAUF[$ZIEL] -R $R >/dev/null 2>&1
      zeile "$ZIEL: Lauf $LAUF[$ZIEL] um 00:00 nicht fertig, abgebrochen"
      unset "LAUF[$ZIEL]"
    done
    break
  fi
  sleep $SCHLAF
done

# Ergebnis; Rot als Punkt in die Übergabe an den Nachtlauf
UEB=$NACHT/uebergabe-$DATUM.md
for ZIEL in mac-hell windows; do
  [[ -n $LAUF[$ZIEL] ]] || continue
  ERG=$($GH run view $LAUF[$ZIEL] -R $R --json conclusion --jq .conclusion 2>/dev/null)
  if [[ $ERG == success ]]; then
    zeile "$ZIEL: Lauf $LAUF[$ZIEL] zu ${SHA:0:7} grün"
    continue
  fi
  zeile "$ZIEL: Lauf $LAUF[$ZIEL] zu ${SHA:0:7} ${ERG:-unbekannt} (Punkt in $UEB)"
  ROT=$($GH run view $LAUF[$ZIEL] -R $R --log-failed 2>/dev/null | grep -a 'FEHLER  ' \
    | sed -E 's/^([^	]*)	[^	]*	[^ ]* FEHLER  (.*)$/\1: \2/' | cut -c1-240 | head -10)
  {
    [[ -s $UEB ]] || print -r -- "# Übergabe $DATUM an den Nachtlauf"
    print -r -- ""
    print -r -- "## Abendlauf des Tageszweigs $ZWEIG ($ZIEL, Lauf $LAUF[$ZIEL], ${SHA:0:7}): ${ERG:-unbekannt}"
    print -r -- "Rot nur auf dem Tageszweig, main ist unverändert (Plan Prüfzeit Nr. 4). Vor der Übernahme nach main beheben:"
    if [[ -n $ROT ]]; then print -r -- ${(F)${(f)ROT}/#/- }; else print -r -- "- (Job ohne FEHLER-Zeile: gh run view $LAUF[$ZIEL] -R $R --log-failed)"; fi
  } >> $UEB
done
exit 0
