#!/bin/zsh
# Kandidaten der Runde ohne Mac der Tagesroutine (bis 20.12.2026 Aufwandsauswahl des Sparmodus; Pflichtzeile „Aufwand: <1–10> ·
# Modell: Sonnet|Opus“ in jedem Board-Eintrag, docs/board.md „Aufwandszeile“). Ohne Claude, nur Board-Text. Seit der Auswahlregel
# vom 20.12.2026 (Maintainer: Sparmodus-Auswahl, SPAR_MAX_AUFWAND und „nie wieder automatisch“ entfallen; Modell allein nach der
# Aufwandszeile, bis Aufwand 4 immer Sonnet) nimmt die Liste jeden Eintrag, dessen Aufwandszeile Sonnet ergibt (Aufwand ≤ 4
# oder „Modell: Sonnet“), denn die Runde ohne Mac läuft mit Sonnet; es gibt keine Grenze aus der Konfiguration mehr.
#   spar-aufwand.zsh waehlen [<Anzahl>]   gibt höchstens <Anzahl> (Standard 20) Kandidaten aus:
#                                         <id><TAB><Aufwand><TAB><Titel>, Reihenfolge nach der einen Auswahlregel (AGENTS.md
#                                         „Aufgabenliste“, Maintainer 16.12.2026 über director): Gruppen (Bereich = Titelanfang) mit
#                                         einem Eintrag „In Progress“ vor Todo-Gruppen, Gruppen am Stück in der Bereichsfolge
#                                         (Seitenleiste/Bausteine, Mail, Kalender, Adressbuch, Aufgaben, Einstellungen, Chat, übrige),
#                                         in der Gruppe „In Progress“ vor Todo, dann Titel. Rote Prüfungen und Vorzug des Maintainers
#                                         stehen außerhalb dieses Skripts; vorrang.txt und Häufungs-Gruppen sortieren nicht mehr.
#                                         Aufgenommen wird nur ein offener App-Eintrag (Titelanfang laut APP unten,
#                                         nicht Tests/Betrieb/Ablauf/Doku/Store/Werbung/Release) im Status Todo oder In Progress mit gültiger Zeile,
#                                         die Sonnet ergibt (Aufwand ≤ 4 oder Modell Sonnet), und ohne den Altvermerk „Sparmodus-Automatik:
#                                         gescheitert“ (bis zur einmaligen Umstellung beim Wechsel). „Wartet auf Prüfung“ und „Fehlgeschlagen“
#                                         sind nie Kandidaten (nur Todo und In Progress). Die Bedingungen der Runde prüft danach der Agent.
#   spar-aufwand.zsh kandidaten [<Heute-Datei>]  Ausgabe von `waehlen 20` ohne die heute schon bearbeiteten, mit Spalte Hinweis.
#   spar-aufwand.zsh fehlversuch <id> [<Grund>]  Runde am Eintrag gescheitert: Notiz „Fehlversuch <n>: <Grund> (<Datum>)“ (n = höchste
#                                         vorhandene Nummer + 1),
#                                         beim zweiten Fehlversuch Status Fehlgeschlagen (board.sh status <id> fehlgeschlagen; Auswahlregel,
#                                         Maintainer 20.12.2026: „2 Fehlversuche → Fehlgeschlagen“; ersetzt Aufwand + 2 und „nie wieder
#                                         automatisch“). „hochstufen“ ist der alte Name (Aufrufer in alten Kopien) und tut dasselbe.
#                                         Zeilen mit Zusatz „ · wartet auf <Kennung>“ (offene Abhängigkeit) werden nie automatisch genommen.
#   spar-aufwand.zsh kritisch            offene Einträge (Todo, In Progress) mit der Zeile „Kritisch: ja“ (Lücke 5, Maintainer
#                                         20.12.2026 „ja“: die anlegende Sitzung schreibt die Zeile, die Läufe urteilen nicht selbst):
#                                         <id><TAB><Titel>; Board nicht lesbar: Exitcode 1.
# Zum Proben: HALO_SPAR_BOARD (JSON wie „board.sh export“ statt des Boards), HALO_SPAR_BOARD_SH (Ersatz für tests/board.sh),
# HALO_HEUTE (Datum der Notiz).
emulate -L zsh
HIER=${0:A:h}
BOARD_SH=${HALO_SPAR_BOARD_SH:-$HIER/board.sh}
MARKE="Sparmodus-Automatik: gescheitert"
# App-Anfänge: aus den 118 eingeschätzten Einträgen vom 11.12.2026 abgeleitet (alles, was die App betrifft). Nie automatisch:
# Tests, Betrieb, Ablauf, Doku, Store, Werbung, Release, Organigramm, Sparmodus, Rundgang, Designvorgaben, Logo (nur Store/README), Linux-VM.
APP='^(Mail|Mail-Suche|Mailansicht|Mail und Adressbuch|Verfassen|Verfassen-Fenster|Lesefenster|Ordnerliste|Suche|Such- und Eingabefelder|Kalender|Adressbuch|Kontakte|Aufgaben|Erinnerung|Chat|Einstellungen|Einstellungen-Kachel|Seitenleiste|Inaktive Kacheln|Lichtschiene|Bausteine|Today Pane|Toolbar|Statusleiste|Trennlinie|Übergang|Menü|Menüs|Menü View|Windows-Menü|Dialoge|Knöpfe|Symbole|Schrift|Fenster|Import|Design|CSS|Spenden|Logo neu|Beim Öffnen|Leistung|Aufbau)([ :/,(-]|$)'
ZEILE='^Aufwand: ([1-9]|10) · Modell: (Sonnet|Opus)( · wartet auf .+)?$'

# Kandidaten (Bedingungen unverändert); Gruppe = Titelanfang (APP-Anfang, sonst Text vor dem ersten „:“)
JQ_KAND='
  # Testzeit-Eintrag zu einer oft flackernden Prüfung (RAS_o, Maintainer 14.12.2026): Titelanfang „Tests“ und der Name einer
  # Prüfung aus $fl (tests/flacker-zaehlen.py, mindestens 5 Läufe in 7 Tagen nur durch Wiederholung grün) steht in Titel oder
  # Text (erste 60 Zeichen des Namens, das Board kürzt lange Namen); sonst bleiben Tests und Betrieb nie automatisch
  def flackertest: (.title | test("^Tests([ :/,(-]|$)")) and ((.title + "\n" + (.body // "")) as $t | any($fl[]; (.[0:60]) as $n | (($n | length) >= 12) and ($t | contains($n))));
  def zeile: [(.body // "") | split("\n")[] | select(test($z))] | first;
  def aufwand: zeile | capture("^Aufwand: (?<a>[0-9]+) · Modell: (?<m>[A-Za-z]+)");
  def gruppe: (.title | (try (match($app).captures[0].string) catch null) // (split(":")[0]));
  def kand: ([.items[] | select(.status == "In Progress") | gruppe] | unique) as $ipg
    | [.items[] | select((.status == "Todo" or .status == "In Progress")
        and ((.title | test($app)) or (flackertest))
        and ((.body // "") | contains($marke) | not)
        and (zeile != null) and (zeile | test(" · wartet auf ") | not) and (((aufwand.a | tonumber) <= 4) or (aufwand.m == "Sonnet")))]
    | map(gruppe as $gr | . + {a: (aufwand.a | tonumber), grp: $gr,
               gip: (if ($ipg | index($gr)) then 0 else 1 end),
               st: (if .status == "In Progress" then 0 else 1 end),
               ber: ((["Seitenleiste","Bausteine","Mail","Kalender","Adressbuch","Aufgaben","Einstellungen","Chat"] | index($gr)) // 99)});
'
# Namen der oft flackernden Prüfungen als JSON-Liste (leer, wenn das Zählen scheitert; HALO_FLACKERN_LOG, HALO_HEUTE zum Proben)
flacker_json() {
  local z=$HIER/flacker-zaehlen.py
  [[ -r $z ]] || z=$HOME/halo-spaces/tests/flacker-zaehlen.py
  python3 -I $z --namen 2>/dev/null | jq -R -s -c 'split("\n") | map(select(length > 0))' 2>/dev/null || print -r -- '[]'
}
export_json() { if [[ -n $HALO_SPAR_BOARD ]]; then cat $HALO_SPAR_BOARD; else zsh $BOARD_SH export; fi }

case $1 in
  (waehlen)
    n=${2:-20}; [[ $n == <-> ]] || { print -u2 "Aufruf: ${0:t} waehlen [<Anzahl>]"; exit 2 }
    export_json | jq -r --argjson n $n --arg marke $MARKE --arg z $ZEILE --arg app $APP --argjson fl "$(flacker_json)" "$JQ_KAND"'
      kand | sort_by([.gip, .ber, .grp, .st, .title])[:$n][] | "\(.id)\t\(.a)\t\(.title)"'
    ;;
  (kandidaten)
    # Vollständige Kandidatenliste der Runde ohne Mac (Ergänzungen a und c, director 14.12.2026): `waehlen 20` in dessen
    # Reihenfolge (Auswahlregel, Maintainer 16.12.2026; keine Vorrang-Liste mehr), ohne die heute schon bearbeiteten (erste
    # Spalte von <Heute-Datei>). Ausgabe <id><TAB><Hinweis><TAB><Titel>;
    # der Hinweis sagt nur, was KEIN Ausschlussgrund ist: Design mit festem Soll (Bedingung 5), Mac-Messung (erlaubt, wenn
    # der Mac frei ist) und der Rest eines größeren Eintrags (Maintainer 8.12.2026 „prüft ab sofort IMMER“, auch Reste großer
    # Einträge: geprüft wird nur der Rest). Board nicht lesbar: Exitcode 1, keine Ausgabe (dann prüft das Skript die Liste nicht).
    tmp=$(mktemp -t spar-kand) || exit 1
    if ! export_json > $tmp 2>/dev/null || ! jq -e '.items' $tmp >/dev/null 2>&1; then rm -f $tmp; print -u2 "Board nicht lesbar"; exit 1; fi
    wl=$(HALO_SPAR_BOARD=$tmp zsh ${0:A} waehlen 20 | cut -f1 | paste -sd' ' -)
    hl=$(cut -f1 ${2:-/dev/null} 2>/dev/null | paste -sd' ' -)
    jq -r --arg w "$wl" --arg h "$hl" '
      ($h | split(" ") | map(select(. != ""))) as $heute
      | (.items | map({key: .id, value: .}) | from_entries) as $by
      | ($w | split(" ") | map(select(. != "")))
      | map(select(. as $i | $heute | index($i) | not))[]
      | . as $i | $by[$i] as $e | ($e.body // "") as $txt
      | [ (if ($txt | test("(^|\\n)Soll:|festes Soll|festgelegte[ns]? Soll|Soll vom Maintainer"; "i")) then "Design mit festem Soll: zulässig (Bedingung 5)" else empty end),
          (if ($txt | test("Mac-Messung|am Mac|Mac nur wenn frei|Bildfolge")) then "Mac-Messung: zulässig, wenn der Mac frei ist (mac-frei.zsh)" else empty end),
          (if ($txt | test("Rest:")) then "Rest eines größeren Eintrags: nur den Rest prüfen (Maintainer 8.12.2026)" else empty end) ] as $hw
      | "\($i)\t\(if ($hw | length) > 0 then ($hw | join("; ")) else "-" end)\t\($e.title)"' $tmp
    rc=$?; rm -f $tmp; exit $rc
    ;;
  (kritisch)
    tmp=$(mktemp -t spar-krit) || exit 1
    if ! export_json > $tmp 2>/dev/null || ! jq -e '.items' $tmp >/dev/null 2>&1; then rm -f $tmp; print -u2 "Board nicht lesbar"; exit 1; fi
    jq -r '.items[] | select((.status == "Todo" or .status == "In Progress")
      and ((.body // "") | split("\n") | any(. == "Kritisch: ja"))) | "\(.id)\t\(.title)"' $tmp
    rc=$?; rm -f $tmp; exit $rc
    ;;
  (fehlversuch|hochstufen)
    id=$2; [[ $id == PVTI_* ]] || { print -u2 "Aufruf: ${0:t} fehlversuch <id> [<Grund>]"; exit 2 }
    body=$(export_json | jq -r --arg i $id '.items[] | select(.id == $i) | .body // ""')
    # (ein Eintrag ohne Text zählt bei 0; fehlt er im Export, gibt es keine Notiz)
    export_json | jq -e --arg i $id '.items[] | select(.id == $i)' >/dev/null 2>&1 || { print -u2 "Eintrag $id nicht gefunden"; exit 1 }
    # höchste Nummer lesen, nicht zählen (Lücke 7, Maintainer 20.12.2026 „ja“: Notiz „Fehlversuch n: <Grund>“ am Eintrag)
    n=$(print -r -- "$body" | sed -nE 's/^Fehlversuch ([0-9]+)[: ].*/\1/p' | sort -n | tail -1)
    n=$(( ${n:-0} + 1 ))
    zsh $BOARD_SH notiz $id "Fehlversuch $n: ${3:-ohne Grund} (${HALO_HEUTE:-$(date +%F)})" || exit 1
    if (( n >= 2 )); then
      zsh $BOARD_SH status $id fehlgeschlagen || exit 1
      print "$id Fehlversuch $n -> Fehlgeschlagen"
    else
      print "$id Fehlversuch $n"
    fi
    ;;
  (*) print -u2 "Aufruf: ${0:t} waehlen [<Anzahl>] | kandidaten [<Heute-Datei>] | kritisch | fehlversuch <id> [<Grund>]"; exit 2 ;;
esac
