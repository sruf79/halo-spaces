#!/bin/zsh
# Stand-Abgleich comms (Board „Ablauf: Stand-Abgleich automatisch (tests/komm-abgleich.sh)“; Maintainer 5.12.2026
# „anlegen“, Opus-Entscheidung 5.12.2026 und S9, ENTSCHEIDUNGEN.md; Anlass: #59 stand zwei Wochen falsch auf offen).
# Ohne Claude, gegenüber GitHub nur lesend (gh issue list, gh release list, gh api …/comments; nie schließen, nie
# kommentieren, nie Labels). Vergleicht jede Zeile „- #n …“ im Abschnitt „### Offene Fäden“ von
# ~/halo-aufgaben/github-komm-stand.md mit dem Zustand des Issues auf GitHub, den offenen Board-Einträgen
# (~/halo-aufgaben/board-issue-nummern.json, tests/board-nummern.zsh) und den Releases:
#   Issue geschlossen, Zeile nicht erledigt, eindeutiger Beleg → Zeile wird „- #n ERLEDIGT <Datum> (automatisch,
#     <Beleg>); bisher: <höchstens die ersten 80 Zeichen des alten Textes>“ (comms 10.12.2026). Eindeutig heißt: kein offener Board-Eintrag verweist auf GitHub #n (Nummern-Datei
#     höchstens 24 Stunden alt) und entweder „completed“ mit Kommentar von sruf79 „Fixed in x.y.z“ und Release vx.y.z
#     auf GitHub, oder „not planned“ mit dem Schließtext der Inaktivitätsregel von sruf79 (tests/inaktivitaet.sh).
#     Archivierte Board-Einträge mit „GitHub #n“ aus ~/halo-aufgaben/archiv.md stehen im Beleg.
#   sonst ein FUND in ~/halo-aufgaben/komm-funde.md: geschlossen ohne eindeutigen Beleg, geschlossen mit offenem
#     Board-Eintrag, Zeile sagt ERLEDIGT/GESCHLOSSEN bei offenem Issue, Nummer auf GitHub nicht als Issue vorhanden.
# Andere Abschnitte (Dauerregeln, Forks, „Letzte Prüfung“) und Zeilen ohne „- #n“ am Anfang bleiben unberührt.
#   komm-abgleich.sh [--trocken]   Standard: schreibt komm-funde.md und den Schattenstand
#                                  ~/halo-aufgaben/github-komm-stand.schatten.md, nie github-komm-stand.md
#   komm-abgleich.sh --scharf      schreibt komm-funde.md und, nur bei Änderungen, github-komm-stand.md: vorher
#                                  Sicherung <Stand>.vor-abgleich-<Zeit>, neue Datei daneben und mv (atomar), direkt
#                                  davor Vergleich mit dem gelesenen Stand (geändert: nichts schreiben, Fehler),
#                                  danach cmp; der ganze Unterschied steht in der Ausgabe und in komm-funde.md
#   komm-abgleich.sh --anzeigen    schreibt nichts (für github-vorpruefung.sh --trocken)
# Schreibkonflikt mit comms: eine Sperre der Routine gibt es nicht (geprüft 10.12.2026); die Vorprüfung ist der erste
# Schritt derselben Routine, deren Schreiben folgt erst danach; andere Schreiber erkennt der Vergleich vor dem mv.
# Aufruf im Betrieb: tests/github-vorpruefung.sh (Routine 9/14/19); scharf nur, wenn dort die Schalterdatei
# ~/halo-nacht/komm-abgleich.scharf besteht (Opus-Entscheidung 5.12.: Di/Mi trocken, scharf erst nach den S7-Kopien
# und dem Ende der Probe des Tag-Release (Tag-Release entfallen 16.12.2026); bei Fehler im Stand Schalterdatei löschen, comms schreibt wieder selbst,
# Meldung an den director).
# Ausgabe: erste Zeile „STAND-ABGLEICH <Modus>: <n> Fund(e), <m> erledigt …“, darunter Funde und Unterschied.
# Exitcode 0 ohne Funde, 1 mit Funden, 2 bei Fehler („FEHLER …“ als letzte Zeile; dann wird nichts geschrieben).
# Proben: HALO_AUFGABEN (statt ~/halo-aufgaben), HALO_GITHUB_STAND, HALO_KA_FUNDE, HALO_KA_SCHATTEN, HALO_KA_NUMMERN,
# HALO_KA_ARCHIV, HALO_KA_JETZT (Unix-Sekunden statt der Uhr), HALO_KA_PROBE_VOR_MV (Befehl direkt vor dem
# Vergleich im scharfen Lauf, nur für den Test).
# Test ohne Netz und ohne Claude: zsh tests/komm_abgleich_test.zsh (gh-Ersatzskript im Wegwerf-Ordner).
emulate -L zsh
setopt pipe_fail extended_glob
# angehängt, nicht vorangestellt: eine gh-Attrappe im Test bleibt vorn (Panne „echtes gh“, Fehleranalyse 6.12.2026)
path=($path ~/.local/bin /opt/homebrew/bin /usr/local/bin)

MODUS=trocken
case ${1:-} in
  ''|--trocken) ;;
  --scharf) MODUS=scharf ;;
  --anzeigen) MODUS=anzeigen ;;
  *) print -r -- "FEHLER unbekannte Option „$1“ (--trocken, --scharf, --anzeigen)"; exit 2 ;;
esac

R=sruf79/halo-spaces
EIGENER=sruf79
AUFG=${HALO_AUFGABEN:-$HOME/halo-aufgaben}
STAND=${HALO_GITHUB_STAND:-$AUFG/github-komm-stand.md}
FUNDE_DATEI=${HALO_KA_FUNDE:-$AUFG/komm-funde.md}
SCHATTEN=${HALO_KA_SCHATTEN:-$AUFG/github-komm-stand.schatten.md}
NUMMERN=${HALO_KA_NUMMERN:-$AUFG/board-issue-nummern.json}
ARCHIV=${HALO_KA_ARCHIV:-$AUFG/archiv.md}
JETZT=${HALO_KA_JETZT:-$(date +%s)}
INA_SCHLUSS='Closing due to inactivity'

T=$(mktemp -d) || { print "FEHLER kein Arbeitsordner"; exit 2 }
trap 'rm -rf $T' EXIT
fehler() { print -r -- "FEHLER $1"; exit 2 }

# --- Stand lesen (Kopie für den Vergleich vor dem Schreiben) ---
[[ -r $STAND ]] || fehler "Stand $STAND fehlt"
cp $STAND $T/alt || fehler "Stand nicht lesbar"
ZEILEN=("${(@f)$(<$T/alt)}")

# --- GitHub lesen ---
gh issue list -R $R --state all --limit 1000 --json number,state,stateReason,closedAt > $T/issues.json 2>$T/err \
  || fehler "Issues nicht lesbar ($(head -c 200 $T/err | tr '\n' ' '))"
jq -e 'type == "array"' $T/issues.json >/dev/null 2>&1 || fehler "Issues-Liste unlesbar"
typeset -A ZUST GRUND ZU
while read -r n z g c; do
  [[ -n $n ]] || continue
  ZUST[$n]=$z GRUND[$n]=$g ZU[$n]=$c
done < <(jq -r '.[] | "\(.number) \(.state) \(.stateReason // "-") \(.closedAt // "-")"' $T/issues.json)
gh release list -R $R --limit 200 --json tagName > $T/rel.json 2>$T/err \
  || fehler "Releases nicht lesbar ($(head -c 200 $T/err | tr '\n' ' '))"
RELEASES=(${(f)"$(jq -r '.[].tagName' $T/rel.json 2>/dev/null)"})
(( $#RELEASES )) || fehler "Release-Liste leer oder unlesbar"

# --- Board: offene Einträge aus der Nummern-Datei (nur „titel“: Querverweise in Notizen zählen nicht; ältere Dateien ohne „titel“: „nummern“) (höchstens 24 Stunden alt, wie tests/inaktivitaet.sh) ---
BOARD_OK= BOARD_GRUND= OFFEN_NR=()
if [[ ! -r $NUMMERN ]]; then
  BOARD_GRUND="Nummern-Datei ${NUMMERN/#$HOME/~} fehlt"
else
  bz=$(jq -r '.zeit // empty' $NUMMERN 2>/dev/null)
  bs=$(TZ=UTC date -j -f %Y-%m-%dT%H:%M:%SZ "$bz" +%s 2>/dev/null)
  if [[ -z $bs ]]; then BOARD_GRUND="Zeit in der Nummern-Datei unlesbar"
  elif (( JETZT - bs > 86400 )); then BOARD_GRUND="Nummern-Datei älter als 24 Stunden ($bz)"
  else
    OFFEN_NR=(${(f)"$(jq -r '(.titel // .nummern)[]' $NUMMERN 2>/dev/null)"}) && BOARD_OK=1 || BOARD_GRUND="Nummern-Datei unlesbar"
  fi
fi

# Datum für die Zeile wie im Stand üblich (Wiener Zeit, „23.11.2026“)
datum() { local s; s=$(TZ=UTC date -j -f %Y-%m-%dT%H:%M:%SZ $1 +%s 2>/dev/null) || { print -r -- $1; return }; TZ=Europe/Vienna date -r $s +%-d.%-m.%Y }

# Beleg für ein geschlossenes Issue; leer = kein eindeutiger Beleg (Grund in BELEG_FEHLT)
BELEG= BELEG_FEHLT=
beleg() {   # <n>
  local n=$1 g=$GRUND[$1] koerper fix arch treffer
  BELEG= BELEG_FEHLT=
  if [[ -z $BOARD_OK ]]; then BELEG_FEHLT="Board nicht prüfbar: $BOARD_GRUND"; return; fi
  if (( ${OFFEN_NR[(Ie)$n]} )); then BELEG_FEHLT="offener Board-Eintrag verweist noch auf GitHub #$n"; return; fi
  if ! gh api "repos/$R/issues/$n/comments?per_page=100" --paginate > $T/k-$n.json 2>/dev/null \
     || ! koerper=$(jq -rs --arg e $EIGENER 'add // [] | [.[] | select(.user.login == $e) | .body] | join("\n\u0001\n")' $T/k-$n.json 2>/dev/null); then
    BELEG_FEHLT="Kommentare nicht lesbar"; return
  fi
  case $g in
    COMPLETED)
      treffer=(${(M)${(f)koerper}:#*Fixed in [0-9]##.[0-9]##.[0-9]##*}); fix=${treffer[-1]:-}
      [[ $fix =~ 'Fixed in ([0-9]+\.[0-9]+\.[0-9]+)' ]] && fix=$match[1] || fix=
      if [[ -z $fix ]]; then BELEG_FEHLT="geschlossen (completed) ohne Kommentar „Fixed in x.y.z“ von $EIGENER"; return; fi
      if (( ! ${RELEASES[(Ie)v$fix]} )); then BELEG_FEHLT="„Fixed in $fix“, aber kein Release v$fix auf GitHub"; return; fi
      BELEG="Fixed in $fix, Release v$fix" ;;
    NOT_PLANNED)
      if [[ $koerper != *"$INA_SCHLUSS"* ]]; then BELEG_FEHLT="geschlossen (not planned) ohne Schließtext der Inaktivitätsregel"; return; fi
      BELEG="wegen Inaktivität geschlossen" ;;
    *) BELEG_FEHLT="geschlossen ($g), Grund nicht eindeutig"; return ;;
  esac
  if [[ -r $ARCHIV ]]; then
    arch=(${(f)"$(grep -E "GitHub #$n([^0-9]|\$)" $ARCHIV 2>/dev/null | sed -n 's/^[^|]*| *PVTI_[A-Za-z0-9_-]*\([A-Za-z0-9_-]\{5\}\) *|.*/…\1/p')"})
    (( $#arch )) && BELEG+=", Board archiviert ${(j:, :)arch}"
  fi
  BELEG+=", kein offener Board-Eintrag"
}

# --- Zeilen im Abschnitt „### Offene Fäden“ prüfen ---
FUNDE=() ERLEDIGT=() NEU=() im=
for z in "$ZEILEN[@]"; do
  if [[ $z == '### Offene Fäden'* ]]; then im=1; NEU+=("$z"); continue; fi
  [[ $z == \#* ]] && im=
  if [[ -z $im || $z != (#b)'- #'([0-9]##)(*) ]]; then NEU+=("$z"); continue; fi
  n=$match[1] rest=$match[2]
  if [[ -z $ZUST[$n] ]]; then
    FUNDE+=("FUND #$n: steht im Stand, ist auf GitHub kein Issue (Pull Request oder falsche Nummer?)")
  elif [[ $ZUST[$n] == OPEN ]]; then
    [[ $rest == *(ERLEDIGT|GESCHLOSSEN)* ]] && FUNDE+=("FUND #$n: Stand sagt erledigt bzw. geschlossen, das Issue ist auf GitHub offen")
  elif [[ ${rest:l} != *(erledigt|geschlossen)* ]]; then
    beleg $n
    if [[ -n $BELEG ]]; then
      d=$(datum $ZU[$n])
      rest=${${rest##[[:space:]:]#}%%[[:space:]]#}
      z="- #$n ERLEDIGT $d (automatisch, $BELEG)${rest:+; bisher: ${rest[1,80]}}"
      ERLEDIGT+=("#$n ERLEDIGT $d ($BELEG)")
    else
      FUNDE+=("FUND #$n: auf GitHub geschlossen (${GRUND[$n]:l}, $(datum $ZU[$n])), im Stand offen; kein eindeutiger Beleg: $BELEG_FEHLT")
    fi
  fi
  NEU+=("$z")
done
print -rl -- "$NEU[@]" > $T/neu
diff -u --label "${STAND:t} (bisher)" --label "${STAND:t} (abgeglichen)" $T/alt $T/neu > $T/diff

# --- Ausgabe und Dateien ---
case $MODUS in
  scharf) wo="in den Stand geschrieben" ;;
  *) wo="nur im Schattenstand" ;;
esac
KOPF="STAND-ABGLEICH $MODUS: $#FUNDE Fund(e), $#ERLEDIGT erledigt ($wo)"
{
  print -r -- "# Funde Stand-Abgleich (tests/komm-abgleich.sh; nur das Skript schreibt diese Datei)"
  print -r -- ""
  print -r -- "Lauf: $(TZ=UTC date -r $JETZT +%Y-%m-%dT%H:%MZ), Modus $MODUS, Stand ${STAND/#$HOME/~}${BOARD_GRUND:+ (Board: $BOARD_GRUND)}"
  print -r -- ""
  print -r -- "## Funde (comms prüft sie zuerst)"
  (( $#FUNDE )) && print -rl -- "- "${^FUNDE} || print -r -- "- keine"
  print -r -- ""
  print -r -- "## Automatisch erledigt ($wo)"
  (( $#ERLEDIGT )) && print -rl -- "- "${^ERLEDIGT} || print -r -- "- keine"
  print -r -- ""
  print -r -- "## Ganzer Unterschied"
  print -r -- '```diff'
  [[ -s $T/diff ]] && cat $T/diff || print -r -- "(kein Unterschied)"
  print -r -- '```'
} > $T/funde

schreiben() {   # <Inhalt> <Ziel>: neue Datei daneben, dann mv (nie halb)
  local tmp=$2:h/.${2:t}.neu.$$
  mkdir -p $2:h && cp $1 $tmp && mv -f $tmp $2 || { rm -f $tmp; fehler "${2/#$HOME/~} nicht schreibbar" }
}

case $MODUS in
  anzeigen) ;;
  trocken)
    schreiben $T/funde $FUNDE_DATEI
    schreiben $T/neu $SCHATTEN ;;
  scharf)
    if [[ -s $T/diff ]]; then
      [[ -n $HALO_KA_PROBE_VOR_MV ]] && zsh -c "$HALO_KA_PROBE_VOR_MV"
      cmp -s $STAND $T/alt || fehler "Stand wurde während des Abgleichs geändert, nichts geschrieben"
      SICHERUNG=$STAND.vor-abgleich-$(date -r $JETZT +%Y%m%d-%H%M%S)
      cp -p $STAND $SICHERUNG || fehler "Sicherung $SICHERUNG nicht schreibbar"
      tmp=$STAND:h/.${STAND:t}.neu.$$
      cp $T/neu $tmp && mv -f $tmp $STAND || { rm -f $tmp; fehler "Stand nicht schreibbar (Sicherung ${SICHERUNG/#$HOME/~})" }
      cmp -s $STAND $T/neu || fehler "Stand nach dem Schreiben abweichend (Sicherung ${SICHERUNG/#$HOME/~})"
      print -r -- "" >> $T/funde
      print -r -- "Sicherung: ${SICHERUNG/#$HOME/~}" >> $T/funde
    fi
    schreiben $T/funde $FUNDE_DATEI ;;
esac

print -r -- $KOPF
(( $#FUNDE )) && print -rl -- $FUNDE
(( $#ERLEDIGT )) && print -rl -- $ERLEDIGT
[[ -s $T/diff ]] && cat $T/diff
[[ -n $SICHERUNG ]] && print -r -- "Sicherung: ${SICHERUNG/#$HOME/~}"
(( $#FUNDE )) && exit 1
exit 0
