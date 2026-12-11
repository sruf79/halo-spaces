#!/bin/zsh
# Aufwandsauswahl des Sparmodus (Maintainer 11.12.2026 über director: Pflichtzeile „Aufwand: <1–10> · Modell: Sonnet|Opus“
# in jedem Board-Eintrag, docs/board.md „Aufwandszeile“). Ohne Claude, nur Board-Text und Konfiguration.
#   spar-aufwand.zsh waehlen [<Anzahl>]   gibt höchstens <Anzahl> (Standard 20; keine Tagesgrenze, die Kostenprüfung der Tagesroutine bremst) Kandidaten aus:
#                                         <id><TAB><Aufwand><TAB><Titel>; zuerst die Board-Zeilen der Vorrang-Liste des directors
#                                         (~/halo-nacht/vorrang.txt) in ihrer Reihenfolge, danach die übrigen: Fehler vor Funktionen,
#                                         Bereichsfolge (Seitenleiste/Bausteine, Mail, Kalender, Adressbuch, Aufgaben, Einstellungen,
#                                         Chat), dann Titel. Aufgenommen wird nur ein offener App-Eintrag (Titelanfang laut APP unten,
#                                         nicht Tests/Betrieb/Ablauf/Doku/Store/Werbung/Release) im Status Todo mit gültiger Zeile, Aufwand ≤ SPAR_MAX_AUFWAND
#                                         (tagesroutine.conf, Standard 4), Modell Sonnet und ohne Vermerk „Sparmodus-Automatik:
#                                         gescheitert“. Die Bedingungen 1 bis 5 der Sparmodus-Runde prüft danach weiter der Agent.
#   spar-aufwand.zsh hochstufen <id> [<Grund>]  Sparmodus-Eintrag gescheitert (Grund steht in der Notiz): Aufwand + 2 (höchstens 10) über board.sh text, Notiz mit Vermerk
#                                         „Sparmodus-Automatik: gescheitert“; der Eintrag wird nie wieder automatisch genommen.
#                                         Zeilen mit Zusatz „ · wartet auf <Kennung>“ (offene Abhängigkeit) werden nie automatisch genommen.
# Zum Proben: HALO_SPAR_BOARD (JSON wie „board.sh export“ statt des Boards), HALO_SPAR_BOARD_SH (Ersatz für tests/board.sh),
# SPAR_MAX_AUFWAND, HALO_VORRANG (Vorrang-Datei), HALO_TAGESROUTINE_CONF.
emulate -L zsh
HIER=${0:A:h}
BOARD_SH=${HALO_SPAR_BOARD_SH:-$HIER/board.sh}
MARKE="Sparmodus-Automatik: gescheitert"
# App-Anfänge: aus den 118 eingeschätzten Einträgen vom 11.12.2026 abgeleitet (alles, was die App betrifft). Nie automatisch:
# Tests, Betrieb, Ablauf, Doku, Store, Werbung, Release, Organigramm, Sparmodus, Rundgang, Designvorgaben, Logo (nur Store/README), Linux-VM.
APP='^(Mail|Mail-Suche|Mailansicht|Mail und Adressbuch|Verfassen|Verfassen-Fenster|Lesefenster|Ordnerliste|Suche|Such- und Eingabefelder|Kalender|Adressbuch|Kontakte|Aufgaben|Erinnerung|Chat|Einstellungen|Einstellungen-Kachel|Seitenleiste|Inaktive Kacheln|Lichtschiene|Bausteine|Today Pane|Toolbar|Statusleiste|Trennlinie|Übergang|Menü|Menüs|Menü View|Windows-Menü|Dialoge|Knöpfe|Symbole|Schrift|Fenster|Import|Design|CSS|Spenden|Logo neu|Beim Öffnen|Leistung|Aufbau)([ :/,(-]|$)'
ZEILE='^Aufwand: ([1-9]|10) · Modell: (Sonnet|Opus)( · wartet auf .+)?$'

grenze() {
  local g=$SPAR_MAX_AUFWAND k
  if [[ -z $g ]]; then
    k=${HALO_TAGESROUTINE_CONF:-$HOME/.config/halo-spaces/tagesroutine.conf}; [[ -r $k ]] || k=$HIER/tagesroutine.conf
    g=$(sed -n 's/^SPAR_MAX_AUFWAND=\([0-9]*\).*/\1/p' $k 2>/dev/null | tail -1)
  fi
  [[ $g == <-> ]] && print $g || print 4
}
vorrang_ids() {
  local d=${HALO_VORRANG:-${HALO_NACHT_DIR:-$HOME/halo-nacht}/vorrang.txt}
  grep -v -e '^[[:space:]]*#' -e '^[[:space:]]*$' -e '^[[:space:]]*spar:' $d 2>/dev/null | awk '{print $1}'
}
export_json() { if [[ -n $HALO_SPAR_BOARD ]]; then cat $HALO_SPAR_BOARD; else zsh $BOARD_SH export; fi }

case $1 in
  (waehlen)
    n=${2:-20}; [[ $n == <-> ]] || { print -u2 "Aufruf: ${0:t} waehlen [<Anzahl>]"; exit 2 }
    g=$(grenze)
    export_json | jq -r --argjson g $g --argjson n $n --arg marke $MARKE --arg z $ZEILE --arg app $APP --arg v "$(vorrang_ids | paste -sd' ' -)" '
      def zeile: [(.body // "") | split("\n")[] | select(test($z))] | first;
      def aufwand: zeile | capture("^Aufwand: (?<a>[0-9]+) · Modell: (?<m>[A-Za-z]+)");
      ($v | split(" ") | map(select(. != ""))) as $vor
      | [.items[] | select(.status == "Todo"
          and (.title | test($app))
          and ((.body // "") | contains($marke) | not)
          and (zeile != null) and (zeile | test(" · wartet auf ") | not) and ((aufwand.a | tonumber) <= $g) and (aufwand.m == "Sonnet"))]
      | map(. + {a: (aufwand.a | tonumber),
                 vr: (.id as $i | ($vor | index($i)) // 1000),
                 bug: (if .typ == "Bug" then 0 else 1 end),
                 ber: ((.title | split(":")[0]) as $b | (["Seitenleiste","Bausteine","Mail","Kalender","Adressbuch","Aufgaben","Einstellungen","Chat"] | index($b)))})
      | sort_by([.vr, .bug, .ber, .title])[:$n][] | "\(.id)\t\(.a)\t\(.title)"'
    ;;
  (hochstufen)
    id=$2; [[ $id == PVTI_* ]] || { print -u2 "Aufruf: ${0:t} hochstufen <id>"; exit 2 }
    body=$(export_json | jq -r --arg i $id '.items[] | select(.id == $i) | .body // ""')
    [[ -n $body ]] || { print -u2 "Eintrag $id nicht gefunden oder ohne Text"; exit 1 }
    alt=$(print -r -- "$body" | grep -E "$ZEILE" | head -1)
    [[ -n $alt ]] || { print -u2 "Eintrag $id ohne gültige Aufwandszeile – nur Notiz"; zsh $BOARD_SH notiz $id "$MARKE${3:+ ($3)} (Zeile fehlte, nicht mehr automatisch)"; exit 1 }
    a=${${alt#Aufwand: }%% *}; m=${${alt#*Modell: }%% *}; rest=${alt#*Modell: $m}
    neu=$(( a + 2 > 10 ? 10 : a + 2 ))
    nz="Aufwand: $neu · Modell: $m$rest"
    zsh $BOARD_SH text $id "${body//$alt/$nz}" || exit 1
    zsh $BOARD_SH notiz $id "$MARKE im Sparmodus am $(date +%F)${3:+ ($3)}: Aufwand $a → $neu, wird nicht mehr automatisch genommen" || exit 1
    print "$id Aufwand $a -> $neu"
    ;;
  (*) print -u2 "Aufruf: ${0:t} waehlen [<Anzahl>] | hochstufen <id>"; exit 2 ;;
esac
