#!/bin/zsh
# Täglicher Board-Durchgang mit Sonnet (Maintainer 8.12.2026, ENTSCHEIDUNGEN.md „Täglicher Board-Durchgang“ und „Board-Pflege“;
# Ergänzung director 8.12.2026; Termin „engineer-Lauf Opus: (1) Sparmodus-Vorsortierung …“, Kette 1b 14.12.2026).
# Jeden Tag prüft Sonnet offene Einträge, die in den letzten 14 Tagen nicht geprüft wurden: zuerst die auffälligen (höchstens
# 10), dann EIN THEMA (geändert 10.12.2026, director/Maintainer: „NACH THEMA statt 15 älteste“; Themen laut Fable-Bericht
# ~/halo-berichte/2026-12-10-board-bereiche-fable.md Abschnitt d, die elf Titelanfänge), mit der Übersicht aller offenen
# Einträge desselben Themas, damit „überholt durch einen neueren Eintrag“ erkennbar wird. Reihum kommt das Thema dran, das am
# längsten nicht geprüft wurde (bei elf Themen das ganze Board in rund zwei Wochen). Geprüft wird: schon erledigt, doppelt, überholt
# durch eine Entscheidung, hängt seit über 14 Tagen. Sonnet schreibt nur eine Ergebnisdatei (Gruppen SCHLIESSEN,
# ZUSAMMENLEGEN, VERALTET, BEHALTEN), das Board liest es nur (HALO_BOARD_NUR_LESEN=1 sperrt in tests/board.sh jeden
# Schreibbefehl). Das Skript prüft den Beleg: belegt erledigt (jeder genannte Commit auf main und in einem Release-Tag) oder
# klar doppelt → AUFTRAG an neon-board, mit Beleg zu schließen; alles andere → Vorschlag (Datei, der Morgenbrief meldet ihn
# dem director). Ändert keinen Code, lockert keine Prüfung, setzt selbst keinen Status, zählt nicht zu den Sparmodus-Einträgen.
#
#   board-durchgang.zsh faellig <luecke|spaet|ende>   Exit 0 und „fällig …“, wenn heute ein Lauf ansteht: „luecke“ (Wartestelle
#                       der Tagesroutine ohne belegten Mac, bevorzugt), „spaet“ (ab BD_SPAETESTENS, Standard 20:00, damit er
#                       nie ausfällt), „ende“ (Tagesroutine endet ohne Lauf). Nicht fällig (Exit 1): heute schon „ok“/„leer“
#                       oder schon BD_VERSUCHE (2) gescheiterte Versuche.
#   board-durchgang.zsh auswahl [<Anzahl>]            Auswahl ohne Claude, Zeilen <id><TAB><Grund><TAB><angelegt><TAB><Status seit>
#                       <TAB><Status><TAB><Titel>. Auffällig (zuerst, höchstens 10, älteste zuerst): Zeile in
#                       ~/halo-nacht/board-auffaellig.txt (Stand-Abgleich tests/board-stand.zsh, Grund aus Spalte 2),
#                       In Progress seit über 14 Tagen, Text über 5000 Zeichen; dann das Thema des Tages (Grund „Thema <X>“,
#                       „(Teil)“, wenn mehr fällig sind als Platz ist) bis <Anzahl> (BD_ANZAHL, Standard 25). Thema des
#                       Tages: unter den Themen mit fälligen Einträgen das mit dem ältesten Datum in board-durchgang-themen.tsv
#                       (nie geprüft zuerst, sonst Reihenfolge THEMEN). Nie: in den letzten 14 Tagen geprüft.
#   board-durchgang.zsh thema <Thema>                 alle offenen Einträge des Themas (<id><TAB><Status><TAB><Titel>), Übersicht für Sonnet
#   board-durchgang.zsh auswerten <Ergebnis> <Auswahl> Beleg prüfen, neon-board beauftragen, Vorschläge und Prüfstand schreiben
#   board-durchgang.zsh lauf [<Repo>]                 alles: Auswahl, Sonnet (claude -p, höchstens BD_DAUER_MIN Min.), auswerten
#   board-durchgang.zsh zugestellt                    der Morgenbrief hat die Vorschläge gemeldet: „neu“ wird „gemeldet“
#
# Dateien (~/halo-nacht): board-durchgang-stand.tsv (Prüfstand je Eintrag: <id><TAB><Datum>), board-durchgang-themen.tsv
# (<Thema><TAB><Datum>, nur wenn alle fälligen des Themas geprüft wurden), board-durchgang.lauf (je Versuch
# <Datum><TAB><HH:MM><TAB>ok|leer|fehler<TAB><Text>), board-durchgang-vorschlaege.txt (<Datum><TAB><id><TAB><Gruppe><TAB><Beleg>
# <TAB><Begründung><TAB>neu|gemeldet), board-durchgang-schliessen.txt (<Datum><TAB><id><TAB><Beleg><TAB><Begründung><TAB>
# zugestellt|nicht zugestellt), <Datum>-board-durchgang-auswahl.tsv, <Datum>-board-durchgang.erg und .md (Bericht).
# Ergebniszeile von Sonnet: <Kennung><TAB><Gruppe><TAB><Beleg><TAB><Begründung>; Kennung ganz oder die letzten 5 Zeichen.
#   SCHLIESSEN  Beleg „erledigt <Hash> [<Hash> …]“ oder „doppelt <Kennung>“; nur mit bestandener Prüfung geht er an neon-board,
#               sonst wird er zum Vorschlag „schließen“ mit dem Grund, warum der Beleg nicht reicht
#   ZUSAMMENLEGEN Beleg „mit <Kennung>“; VERALTET Beleg „überholt <Quelle>“ oder „hängt seit <Datum>“; BEHALTEN Beleg „-“
# Erledigt gilt nur ohne „Rest:“, ohne offene Abnahme („zur Abnahme“ ohne „abgenommen“), ohne Reihe (n/m), ohne „wartet auf“
# in der Aufwandszeile, nicht „Wartet auf OK“ oder „Pausiert“. Doppelt gilt nur, wenn ein Eintrag den anderen nennt oder
# beide dasselbe „GitHub #n“ tragen (Fable-Bericht 8.12.2026 Vorschlag 4) und der Partner nicht selbst geschlossen wird.
# Zum Proben: HALO_BD_NACHT, HALO_BD_HEUTE (JJJJ-MM-TT), HALO_BD_UHR (HH:MM), HALO_BD_BOARD (JSON wie „board.sh export“),
# HALO_BD_REPO, HALO_BD_CLAUDE (statt „claude“), HALO_BD_AUFFAELLIG, HALO_BD_SPAETESTENS, HALO_PUSH_TROCKEN=1 (keine Nachricht).
# Test: zsh tests/board_durchgang_test.zsh
emulate -L zsh
setopt pipe_fail extendedglob
export TZ=Europe/Vienna
HIER=${0:A:h}
NACHT=${HALO_BD_NACHT:-${HALO_NACHT_DIR:-$HOME/halo-nacht}}
HEUTE=${HALO_BD_HEUTE:-$(date +%F)}
UHR=${HALO_BD_UHR:-$(date +%H:%M)}
REPO=${HALO_BD_REPO:-${HIER:h}}
TAGE=${BD_TAGE:-14} ANZAHL=${BD_ANZAHL:-25} AUFF_MAX=${BD_AUFFAELLIG_MAX:-10}
SPAETESTENS=${HALO_BD_SPAETESTENS:-20:00} VERSUCHE=${BD_VERSUCHE:-2}
MODELL=${BD_MODELL:-sonnet} DAUER=${BD_DAUER_MIN:-20}
STAND=$NACHT/board-durchgang-stand.tsv
THEMEN_STAND=$NACHT/board-durchgang-themen.tsv
LAUFD=$NACHT/board-durchgang.lauf
VORSCHL=$NACHT/board-durchgang-vorschlaege.txt
SCHL=$NACHT/board-durchgang-schliessen.txt
AUFF=${HALO_BD_AUFFAELLIG:-$NACHT/board-auffaellig.txt}
AUFTRAG=$HIER/board-durchgang-auftrag.md
[[ -r $AUFTRAG ]] || AUFTRAG=$REPO/tests/board-durchgang-auftrag.md
LOG=${LOG:-$NACHT/board-durchgang.log}
mkdir -p $NACHT 2>/dev/null

blog() { print -r -- "$(date '+%F %T') Board-Durchgang: $*" >> $LOG 2>/dev/null }
grenze() { python3 -I -c 'import sys, datetime as d; print(d.date.fromisoformat(sys.argv[1]) - d.timedelta(days=int(sys.argv[2])))' $HEUTE $TAGE }
export_json() {   # nur lesend (HALO_BOARD_NUR_LESEN sperrt Schreibbefehle in board.sh)
  if [[ -n $HALO_BD_BOARD ]]; then cat $HALO_BD_BOARD
  else HALO_BOARD_NUR_LESEN=1 zsh $HIER/board.sh export; fi
}
lauf_zeile() { print -r -- "$HEUTE"$'\t'"$UHR"$'\t'"$1"$'\t'"$2" >> $LAUFD }
# Themen = die elf Titelanfänge (AGENTS.md „Titelanfang und Verweiszeile“, Fable-Bericht 10.12.2026 d) samt älteren Anfängen,
# die dazugehören; erster Treffer gewinnt (Einstellungen-Kachel ist Seitenleiste). Ohne Treffer: „Sonstige“.
THEMEN_JQ='def thema: (.title // "") as $t | first((
  ["Seitenleiste", "^(Seitenleiste|Inaktive Kacheln|Lichtschiene|Einstellungen-Kachel|Kachel|Licht|Spaces)\\b"],
  ["Mail", "^(Mail|Mailansicht|Mailkopf|Verfassen|Lesefenster|Ordnerliste|Ordner|Nachrichtenliste|Suche|Such- und Eingabefelder)\\b"],
  ["Kalender", "^(Kalender|Today Pane|Termin|Schnelltermin)\\b"],
  ["Adressbuch", "^(Adressbuch|Kontakte)\\b"],
  ["Aufgaben", "^(Aufgaben|Erinnerung)\\b"],
  ["Chat", "^Chat\\b"],
  ["Einstellungen", "^(Einstellungen|Add-ons|Assistent|Konto|Onboarding)\\b"],
  ["Bausteine", "^(Bausteine|Design|CSS|Toolbar|Statusleiste|Trennlinie|Übergang|Menü|Menüs|Windows-Menü|Dialoge|Knöpfe|Symbole|Schrift|Fenster|Import|Beim Öffnen|Leistung|Aufbau|Scrollleiste)\\b"],
  ["Tests", "^(Tests|Test|CI|Prüfung)\\b"],
  ["Betrieb", "^(Betrieb|Ablauf|Doku|Release|Nachtlauf|Tagesroutine|Sparmodus|neon)\\b"],
  ["Store", "^(Store|README|Logo|Werbung|Spenden|Reddit)\\b"],
  ["Sonstige", ""])
  | select(. as $p | $p[1] == "" or ($t | test($p[1]; "i"))) | .[0]);'
THEMEN=(Mail Kalender Adressbuch Aufgaben Chat Einstellungen Seitenleiste Bausteine Tests Betrieb Store Sonstige)

case $1 in
(faellig)
  anlass=$2
  [[ $anlass == (luecke|spaet|ende) ]] || { print -u2 "Aufruf: ${0:t} faellig <luecke|spaet|ende>"; exit 2 }
  heute=(); [[ -r $LAUFD ]] && heute=(${(f)"$(awk -F'\t' -v h=$HEUTE '$1 == h {print $3}' $LAUFD)"})
  if (( ${heute[(I)ok]} || ${heute[(I)leer]} )); then print "nicht fällig: heute schon gelaufen"; exit 1; fi
  nf=${#${(M)heute:#fehler}}
  if (( nf >= VERSUCHE )); then print "nicht fällig: heute schon $nf gescheiterte Versuche"; exit 1; fi
  if [[ $anlass == spaet && $UHR < $SPAETESTENS ]]; then print "nicht fällig: vor $SPAETESTENS keine Lücke nötig"; exit 1; fi
  print "fällig ($anlass)"; exit 0
  ;;
(auswahl)
  n=${2:-$ANZAHL}; [[ $n == <-> ]] || { print -u2 "Aufruf: ${0:t} auswahl [<Anzahl>]"; exit 2 }
  g=$(grenze) || exit 1
  stand='{}'
  [[ -r $STAND ]] && stand=$(jq -R -s -c 'split("\n") | map(select(length > 0) | split("\t") | {key: .[0], value: .[1]}) | from_entries' $STAND)
  # auffällig laut Stand-Abgleich: <id><TAB><Gründe>…; ältere Form (nur Kennung) zählt als „Stand-Abgleich“
  af='{}'
  [[ -r $AUFF ]] && af=$(jq -R -s -c 'split("\n") | map(select(test("^\\s*PVTI_")) | capture("^\\s*(?<id>PVTI_[A-Za-z0-9_-]+)(\t(?<g>[^\t]*))?")
      | {key: .id, value: (.g // "")}) | from_entries' $AUFF 2>/dev/null) || af='{}'
  th='{}'
  [[ -r $THEMEN_STAND ]] && th=$(jq -R -s -c 'split("\n") | map(select(length > 0) | split("\t") | {key: .[0], value: .[1]}) | from_entries' $THEMEN_STAND)
  export_json | jq -r --argjson s "$stand" --arg g $g --argjson af "$af" --argjson n $n --argjson amax $AUFF_MAX \
      --argjson th "$th" --arg fest "${BD_THEMA:-}" --argjson reihe "$(print -rl -- $THEMEN | jq -R . | jq -s -c .)" "$THEMEN_JQ"'
    [.items[] | select(.status != "Done") | select(($s[.id] // "0000-00-00") <= $g)
       | . + {thema: thema, auff: [ (if $af[.id] == null then empty elif $af[.id] == "" then "Stand-Abgleich" else "Stand-Abgleich: " + $af[.id] end),
                      (if .status == "In Progress" and ((.statusSeit // "9999")[:10] <= $g) then "In Progress seit \(.statusSeit[:10])" else empty end),
                      (if ((.body // "") | length) > 5000 then "Text über 5000 Zeichen" else empty end) ]}] as $alle
    | ($alle | map(select(.auff | length > 0)) | sort_by([(.createdAt // "0000"), .id]) | .[:$amax]) as $a
    | ($a | map(.id)) as $aid
    | ($alle | map(select(.id as $i | $aid | index($i) | not))) as $rest
    # Thema des Tages: fest (BD_THEMA) oder unter den Themen mit fälligen Einträgen das am längsten nicht geprüfte
    | ([$rest[].thema] | unique) as $mit
    | (if $fest != "" then $fest
       else ([$reihe | to_entries[] | select(.value as $v | $mit | index($v)) | {t: .value, d: ($th[.value] // "0000-00-00"), r: .key}]
             | sort_by([.d, .r]) | (.[0].t // "")) end) as $heute
    | ($rest | map(select(.thema == $heute)) | sort_by([(.createdAt // "9999"), .id])) as $tl
    | ([0, $n - ($a | length)] | max) as $platz
    | (if ($tl | length) > $platz then " (Teil)" else "" end) as $teil
    | ($a + $tl[:$platz])[:$n][]
    | [.id, (if (.id as $i | $aid | index($i)) then "auffällig: " + (.auff | join(", ")) else "Thema " + $heute + $teil end),
       ((.createdAt // "-")[:10]), ((.statusSeit // "-")[:10]), (.status // "-"), .title] | @tsv'
  ;;
(thema)
  [[ -n $2 ]] || { print -u2 "Aufruf: ${0:t} thema <Thema>"; exit 2 }
  export_json | jq -r --arg x "$2" "$THEMEN_JQ"'.items[] | select(.status != "Done") | select(thema == $x) | [.id, (.status // "-"), .title] | @tsv'
  ;;
(auswerten)
  ERG=$2 AUSW=$3
  [[ -r $ERG && -r $AUSW ]] || { print -u2 "Aufruf: ${0:t} auswerten <Ergebnis> <Auswahl>"; exit 2 }
  BJ=$(mktemp -t bd-board) || exit 1
  trap 'rm -f $BJ' EXIT
  if ! export_json > $BJ 2>/dev/null || ! jq -e '.items' $BJ >/dev/null 2>&1; then
    print "PROTOKOLL: Board-Durchgang $HEUTE: Board nicht lesbar, nichts geschlossen, kein Prüfstand"; exit 2
  fi
  MAIN=main; git -C $REPO rev-parse -q --verify origin/main >/dev/null 2>&1 && MAIN=origin/main
  ausw=(${(f)"$(cut -f1 $AUSW)"})
  offen=(${(f)"$(jq -r '.items[].id' $BJ)"})
  aufloesen() {   # <Kennung> <Liste…> → genau ein Treffer (ganz oder Ende ab 5 Zeichen)
    local k=$1 i t=(); shift
    for i in "$@"; do [[ $i == $k || ( ${#k} -ge 5 && $i == *$k ) ]] && t+=$i; done
    (( $#t == 1 )) && print -r -- $t[1]
  }
  feld() { jq -r --arg i $1 ".items[] | select(.id == \$i) | $2" $BJ }
  # Beide Prüfungen setzen GRUND (leer = belegt); im selben Prozess, damit DOPPELT_ZU erhalten bleibt
  erledigt_pruefen() {   # <id> <Hashes…>
    local id=$1 h body st; shift; GRUND=
    (( $# )) || { GRUND="kein Hash genannt"; return }
    for h in "$@"; do
      git -C $REPO rev-parse -q --verify "$h^{commit}" >/dev/null 2>&1 || { GRUND="$h kein Commit"; return }
      git -C $REPO merge-base --is-ancestor $h $MAIN 2>/dev/null || { GRUND="$h nicht auf main"; return }
      [[ -n $(git -C $REPO tag --contains $h --list 'v*' 2>/dev/null | head -1) ]] || { GRUND="$h in keinem Release"; return }
    done
    st=$(feld $id .status); body=$(feld $id '.body // ""')
    if [[ $st == (Wartet\ auf\ OK|Pausiert) ]]; then GRUND="Status $st"
    elif [[ $body == *Rest:* ]]; then GRUND="Text nennt einen Rest"
    elif [[ $body == *"zur Abnahme"* && $body != *abgenommen* ]]; then GRUND="Abnahme offen"
    elif [[ $(feld $id .title) =~ '\([0-9]+/[0-9]+\)' ]]; then GRUND="Reihe n/m"
    elif print -r -- $body | grep -qE '^Aufwand: .* · wartet auf '; then GRUND="wartet auf Teil-Einträge"; fi
  }
  typeset -A DOPPELT_ZU   # id → Partner (in diesem Lauf als doppelt geschlossen)
  doppelt_pruefen() {   # <id> <Partner-Kennung>
    local id=$1 p st b1 b2 gi; GRUND=
    p=$(aufloesen $2 $offen)
    if [[ -z $p ]]; then GRUND="Partner $2 nicht eindeutig unter den offenen"; return; fi
    if [[ $p == $id ]]; then GRUND="Partner ist der Eintrag selbst"; return; fi
    if [[ -n $DOPPELT_ZU[$p] ]]; then GRUND="Partner wird selbst als doppelt geschlossen"; return; fi
    st=$(feld $id .status); [[ $st == (Wartet\ auf\ OK|Pausiert) ]] && { GRUND="Status $st"; return }
    b1="$(feld $id .title)"$'\n'"$(feld $id '.body // ""')"; b2="$(feld $p .title)"$'\n'"$(feld $p '.body // ""')"
    if [[ $b1 == *${p[-5,-1]}* || $b2 == *${id[-5,-1]}* ]]; then DOPPELT_ZU[$id]=$p; return; fi
    for gi in ${(u)${(f)"$(print -r -- $b1 | grep -oE 'GitHub #[0-9]+')"}}; do
      if print -r -- $b2 | grep -qE "${gi}([^0-9]|\$)"; then DOPPELT_ZU[$id]=$p; return; fi
    done
    GRUND="keiner nennt den anderen, kein gemeinsames GitHub-Issue"
  }
  typeset -A GEPRUEFT ZAHL; ZAHL=(SCHLIESSEN 0 ZUSAMMENLEGEN 0 VERALTET 0 BEHALTEN 0)
  schliessen=() vorschl=() fremd=0
  while IFS=$'\t' read -r kenn gruppe beleg begr || [[ -n $kenn ]]; do
    [[ -z $kenn || $kenn == \#* ]] && continue
    id=$(aufloesen $kenn $ausw)
    if [[ -z $id || $gruppe != (SCHLIESSEN|ZUSAMMENLEGEN|VERALTET|BEHALTEN) ]]; then
      (( fremd++ )); blog "Zeile übergangen (Kennung nicht in der Auswahl oder Gruppe ungültig): ${kenn[1,40]} ${gruppe[1,20]}"; continue
    fi
    [[ -n $GEPRUEFT[$id] ]] && continue
    GEPRUEFT[$id]=$gruppe; (( ZAHL[$gruppe]++ ))
    begr=${${begr//$'\t'/ }:--} beleg=${${beleg//$'\t'/ }:--}
    if [[ $gruppe == SCHLIESSEN ]]; then
      case $beleg in
        (erledigt\ *) erledigt_pruefen $id ${(M)${=${beleg#erledigt }}:#[0-9a-f](#c7,40)} ;;
        (doppelt\ *)  doppelt_pruefen $id ${${beleg#doppelt }%% *} ;;
        (*)           GRUND="Beleg weder „erledigt <Hash>“ noch „doppelt <Kennung>“" ;;
      esac
      if [[ -z $GRUND ]]; then schliessen+=("$id"$'\t'"$beleg"$'\t'"$begr"); continue; fi
      vorschl+=("$HEUTE"$'\t'"$id"$'\t'"SCHLIESSEN"$'\t'"$beleg"$'\t'"Beleg reicht nicht ($GRUND): $begr"$'\t'"neu")
    else
      vorschl+=("$HEUTE"$'\t'"$id"$'\t'"$gruppe"$'\t'"$beleg"$'\t'"$begr"$'\t'"neu")
    fi
  done < $ERG

  # Prüfstand: jeder Eintrag mit gültiger Zeile gilt heute als geprüft; fehlende bleiben fällig
  typeset -A ST
  [[ -r $STAND ]] && while IFS=$'\t' read -r i d; do [[ -n $i ]] && ST[$i]=$d; done < $STAND
  for i in ${(k)GEPRUEFT}; do ST[$i]=$HEUTE; done
  for i in ${(ko)ST}; do print -r -- "$i"$'\t'"$ST[$i]"; done > $STAND.neu && mv $STAND.neu $STAND
  fehlend=(); for i in $ausw; do [[ -z $GEPRUEFT[$i] ]] && fehlend+=$i; done
  # Thema des Tages gilt als geprüft, wenn es ganz in der Auswahl war (kein „(Teil)“) und jeder seiner Einträge ein Ergebnis hat;
  # sonst bleibt es das am längsten nicht geprüfte und kommt am nächsten Tag wieder dran
  thema=$(awk -F'\t' '$2 ~ /^Thema / {sub(/^Thema /, "", $2); print $2; exit}' $AUSW)
  if [[ -n $thema && $thema != *"(Teil)" ]]; then
    tfehlt=0; while IFS=$'\t' read -r i gr _; do [[ $gr == "Thema "* && -z $GEPRUEFT[$i] ]] && tfehlt=1; done < $AUSW
    if (( ! tfehlt )); then
      typeset -A TS; [[ -r $THEMEN_STAND ]] && while IFS=$'\t' read -r i d; do [[ -n $i ]] && TS[$i]=$d; done < $THEMEN_STAND
      TS[$thema]=$HEUTE
      for i in ${(ko)TS}; do print -r -- "$i"$'\t'"$TS[$i]"; done > $THEMEN_STAND.neu && mv $THEMEN_STAND.neu $THEMEN_STAND
    fi
  fi
  (( $#vorschl )) && print -rl -- $vorschl >> $VORSCHL

  # Belegtes: ein AUFTRAG an neon-board (Schließen mit Beleg, Maintainer 8.12.2026); das Skript selbst schreibt nie ins Board
  zust=-
  if (( $#schliessen )); then
    LOG=$LOG REPO=$REPO source $HIER/lauf-hilfen.zsh 2>/dev/null || source $REPO/tests/lauf-hilfen.zsh
    zeilen=()
    for z in $schliessen; do
      i=${z%%$'\t'*} r=${z#*$'\t'}; b=${r%%$'\t'*}; h1=(${=${b#erledigt }})
      if [[ $b == erledigt* ]]; then zeilen+=("$i: erledigt, Fix veröffentlicht (${b#erledigt }) – Notiz mit Beleg, dann board.sh status $i done $h1[1]")
      else zeilen+=("$i: doppelt zu ${DOPPELT_ZU[$i]} – Notiz „doppelt zu ${DOPPELT_ZU[$i][-5,-1]}“, dann board.sh status $i done"); fi
    done
    text="AUFTRAG Board-Durchgang $HEUTE (Maintainer 8.12.2026: belegt erledigt oder klar doppelt über neon-board mit Beleg schließen; Beleg vom Skript geprüft): ${(j:; :)zeilen}. Nur diese Einträge, sonst nichts ändern; Ergebnis bitte nur ins Board."
    if out=$(HALO_NEON_SITZUNG=neon-board an_neon "$text" board-durchgang 2>&1); then zust=zugestellt; else zust="nicht zugestellt"; fi
    [[ -n $out ]] && print -r -- $out
    for z in $schliessen; do print -r -- "$HEUTE"$'\t'"$z"$'\t'"$zust"; done >> $SCHL
  fi

  # Bericht (Sonnet schreibt seinen Teil davor) und Protokollzeile
  zk=; [[ $zust != - ]] && zk=" ($zust)"
  BER=$NACHT/$HEUTE-board-durchgang.md
  {
    print -r -- $'\n## Ergebnis (Skript)\n'
    [[ -n $thema ]] && print -r -- "- Thema: $thema"
    print -r -- "- Geprüft: ${#GEPRUEFT} von ${#ausw} (SCHLIESSEN $ZAHL[SCHLIESSEN], ZUSAMMENLEGEN $ZAHL[ZUSAMMENLEGEN], VERALTET $ZAHL[VERALTET], BEHALTEN $ZAHL[BEHALTEN])"
    print -r -- "- An neon-board zum Schließen mit Beleg: ${#schliessen}$zk"
    print -r -- "- Vorschläge (Morgenbrief, director): ${#vorschl}"
    (( $#fehlend )) && print -r -- "- Ohne Ergebnis (bleiben fällig): ${(j:, :)fehlend}"
    (( fremd )) && print -r -- "- Übergangene Zeilen (Kennung fremd oder Gruppe ungültig): $fremd"
  } >> $BER
  print -r -- "PROTOKOLL: Board-Durchgang $HEUTE${thema:+ (Thema $thema)}: ${#GEPRUEFT}/${#ausw} geprüft, ${#schliessen} an neon-board$zk, ${#vorschl} Vorschläge${fehlend:+, ${#fehlend} ohne Ergebnis}"
  exit 0
  ;;
(lauf)
  [[ -n $2 ]] && REPO=$2
  SPERRE=$NACHT/board-durchgang.lock.d
  if ! mkdir $SPERRE 2>/dev/null; then
    if [[ -n $(find $SPERRE -maxdepth 0 -mmin +90 2>/dev/null) ]]; then rm -rf $SPERRE && mkdir $SPERRE || exit 1
    else print "Board-Durchgang läuft schon"; exit 1; fi
  fi
  trap 'rm -rf $SPERRE' EXIT
  AW=$NACHT/$HEUTE-board-durchgang-auswahl.tsv ERGD=$NACHT/$HEUTE-board-durchgang.erg BER=$NACHT/$HEUTE-board-durchgang.md
  if ! zsh ${0:A} auswahl > $AW.neu 2>>$LOG; then
    rm -f $AW.neu; lauf_zeile fehler "Board nicht lesbar"; print "PROTOKOLL: Board-Durchgang $HEUTE: Board nicht lesbar"; exit 2
  fi
  mv $AW.neu $AW
  if [[ ! -s $AW ]]; then lauf_zeile leer "nichts fällig"; print "PROTOKOLL: Board-Durchgang $HEUTE: kein Eintrag fällig"; exit 0; fi
  rm -f $ERGD
  # Übersicht aller offenen Einträge des Themas (auch schon geprüfte), damit Sonnet Überholtes und Doppeltes im Thema sieht
  TH=$NACHT/$HEUTE-board-durchgang-thema.tsv; thema=$(awk -F'\t' '$2 ~ /^Thema / {sub(/^Thema /, "", $2); sub(/ \(Teil\)$/, "", $2); print $2; exit}' $AW)
  if [[ -n $thema ]] && zsh ${0:A} thema "$thema" > $TH 2>>$LOG; then tz="Thema des Tages: $thema. Übersicht ALLER offenen Einträge dieses Themas (Kennung, Status, Titel; auch schon geprüfte, nur zum Vergleich, keine Zeile in der Ergebnisdatei): $TH"
  else rm -f $TH; tz="Thema des Tages: keins (nur auffällige)."; fi
  PROMPT="$(<$AUFTRAG)

JETZT: Board-Durchgang $HEUTE mit $MODELL. Auswahl (verbindlich, $(grep -c . $AW) Einträge; Spalten Kennung, Grund, angelegt, Status seit, Status, Titel): $AW
$tz
Ergebnisdatei: $ERGD (je Eintrag der Auswahl genau eine Zeile, Form oben). Bericht: $BER. Repo (nur lesen): $REPO.
Heute: $HEUTE. „Hängt“ heißt: Status seit vor $(grenze) oder letzte Notiz älter als $TAGE Tage."
  blog "Lauf mit $MODELL, $(grep -c . $AW) Einträge"
  CLAUDE_CMD=(${=${HALO_BD_CLAUDE:-claude}})
  ( cd $REPO && HALO_BOARD_NUR_LESEN=1 perl -e '$s = shift; $p = fork // exit 126; unless ($p) { setpgrp(0, 0); exec @ARGV or exit 127 }
      setpgrp($p, $p); $SIG{ALRM} = sub { kill "KILL", -$p; exit 142 }; alarm $s; waitpid($p, 0);
      exit(($? & 127) ? 128 + ($? & 127) : $? >> 8)' $(( DAUER * 60 )) \
      "${CLAUDE_CMD[@]}" -p --model $MODELL --permission-mode auto "$PROMPT" ) < /dev/null > $NACHT/$HEUTE-board-durchgang.out 2>&1
  rc=$?
  blog "Claude beendet (Exitcode $rc)"
  if [[ ! -s $ERGD ]]; then
    lauf_zeile fehler "ohne Ergebnis (Exitcode $rc)"; print "PROTOKOLL: Board-Durchgang $HEUTE: Sonnet ohne Ergebnis (Exitcode $rc), nichts geändert"; exit 1
  fi
  out=$(zsh ${0:A} auswerten $ERGD $AW 2>>$LOG); rc=$?
  print -r -- $out
  if (( rc == 0 )); then lauf_zeile ok "${${(f)out}[-1]#PROTOKOLL: }"; else lauf_zeile fehler "Auswertung (Exitcode $rc)"; fi
  exit $rc
  ;;
(zugestellt)
  [[ -r $VORSCHL ]] || exit 0
  awk -F'\t' -v OFS='\t' '$6 == "neu" {$6 = "gemeldet"} {print}' $VORSCHL > $VORSCHL.neu && mv $VORSCHL.neu $VORSCHL
  ;;
(*)
  print -u2 "Aufruf: ${0:t} faellig <luecke|spaet|ende> | auswahl [<Anzahl>] | thema <Thema> | auswerten <Ergebnis> <Auswahl> | lauf [<Repo>] | zugestellt"
  exit 2
  ;;
esac
