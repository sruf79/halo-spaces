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
#   spar-aufwand.zsh gruppen-notiz [--trocken]  Gruppen der Häufung (~/halo-nacht/<heute>-haeufung.tsv, HALO_SPAR_HAEUFUNG): ganze Gruppe im selben Bereich, die in die Grenzen passt,
#                                         steht in `waehlen` am Stück vorn; sonst stehen die passenden Mitglieder nebeneinander (nie weniger Kandidaten als ohne Häufung);
#                                         `gruppen-notiz` setzt an zu große Todo-Mitglieder die Notiz „Rest der Gruppe <…> für Nachtlauf/Opus“ (board.sh notiz, einmal).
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
# Gruppen der Häufung (Maintainer 13.12.2026 über director): Zeilen „gruppe“ der TSV von tests/haeufung.py → [{n, ids}]; fehlt die Datei: keine Gruppen
haeufung_datei() { print -r -- ${HALO_SPAR_HAEUFUNG:-${HALO_NACHT_DIR:-$HOME/halo-nacht}/$(date +%F)-haeufung.tsv} }
gruppen_json() {
  local j
  j=$(awk -F'\t' '$1 == "gruppe" { print $2 "\t" $6 }' $(haeufung_datei) 2>/dev/null \
    | jq -R -s -c 'split("\n") | map(select(length > 0) | split("\t") | {n: .[0], ids: (.[1] | split(","))})' 2>/dev/null)
  print -r -- ${j:-[]}
}
# Kandidaten wie bisher (Bedingungen unverändert, nur die Reihenfolge ändert sich): eine ganze Gruppe im selben Bereich, die komplett
# in die Grenzen passt (tier 0), geht am Stück vor; Teilgruppen und Einzelne (tier 1) wie bisher, Gruppenmitglieder nebeneinander.
JQ_KAND='
  # Testzeit-Eintrag zu einer oft flackernden Prüfung (RAS_o, Maintainer 14.12.2026): Titelanfang „Tests“ und der Name einer
  # Prüfung aus $fl (tests/flacker-zaehlen.py, mindestens 5 Läufe in 7 Tagen nur durch Wiederholung grün) steht in Titel oder
  # Text (erste 60 Zeichen des Namens, das Board kürzt lange Namen); sonst bleiben Tests und Betrieb nie automatisch
  def flackertest: (.title | test("^Tests([ :/,(-]|$)")) and ((.title + "\n" + (.body // "")) as $t | any($fl[]; (.[0:60]) as $n | (($n | length) >= 12) and ($t | contains($n))));
  def zeile: [(.body // "") | split("\n")[] | select(test($z))] | first;
  def aufwand: zeile | capture("^Aufwand: (?<a>[0-9]+) · Modell: (?<m>[A-Za-z]+)");
  def kand: ($v | split(" ") | map(select(. != ""))) as $vor
    | [.items[] | select(.status == "Todo"
        and ((.title | test($app)) or (flackertest))
        and ((.body // "") | contains($marke) | not)
        and (zeile != null) and (zeile | test(" · wartet auf ") | not) and ((aufwand.a | tonumber) <= $g) and (aufwand.m == "Sonnet"))]
    | map(. + {a: (aufwand.a | tonumber),
               vr: (.id as $i | ($vor | index($i)) // 1000),
               bug: (if .typ == "Bug" then 0 else 1 end),
               ber: ((.title | split(":")[0]) as $b | (["Seitenleiste","Bausteine","Mail","Kalender","Adressbuch","Aufgaben","Einstellungen","Chat"] | index($b)))});
  def gruppiert: . as $c | ($c | map(.id)) as $cid
    | map(. + {g: (.id as $i | first($gr[] | select(.ids | index($i)) | .n) // null)}) as $cg
    | $cg | map(. as $x
        | (if $x.g then [$cg[] | select(.g == $x.g)] else [$x] end) as $m
        | ((if $x.g then first($gr[] | select(.n == $x.g)) | .ids else [] end) | all(. as $i | $cid | index($i))) as $ganz
        | $x + {gvr: ($m | map(.vr) | min), gbug: ($m | map(.bug) | min), gber: ($m | map(.ber) | min), gtitel: ($m | map(.title) | min),
                tier: (if $x.g and $ganz and ($m | map(.ber) | unique | length) == 1 and $m[0].ber != null then 0 else 1 end)});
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
    g=$(grenze)
    export_json | jq -r --argjson g $g --argjson n $n --arg marke $MARKE --arg z $ZEILE --arg app $APP --arg v "$(vorrang_ids | paste -sd' ' -)" --argjson fl "$(flacker_json)" \
      --argjson gr "$(gruppen_json)" "$JQ_KAND"'
      kand | gruppiert | sort_by([.gvr, .tier, .gbug, .gber, .gtitel, .g // "", .vr, .bug, .ber, .title])[:$n][] | "\(.id)\t\(.a)\t\(.title)"'
    ;;
  (kandidaten)
    # Vollständige Kandidatenliste der Sparmodus-Runde (Ergänzungen a und c, director 14.12.2026; Regel docs/alltagsmodus.md
    # „Sparmodus“ Zeile „Höchstens“ unverändert): zuerst die Board-Zeilen der Vorrang-Liste im Status Todo, dann `waehlen 20`,
    # ohne Doppelte, ohne die heute schon bearbeiteten (erste Spalte von <Heute-Datei>). Ausgabe <id><TAB><Hinweis><TAB><Titel>;
    # der Hinweis sagt nur, was KEIN Ausschlussgrund ist: Design mit festem Soll (Bedingung 5), Mac-Messung (erlaubt, wenn
    # der Mac frei ist) und der Rest eines größeren Eintrags (Maintainer 8.12.2026 „prüft ab sofort IMMER“, auch Reste großer
    # Einträge: geprüft wird nur der Rest). Board nicht lesbar: Exitcode 1, keine Ausgabe (dann prüft das Skript die Liste nicht).
    tmp=$(mktemp -t spar-kand) || exit 1
    if ! export_json > $tmp 2>/dev/null || ! jq -e '.items' $tmp >/dev/null 2>&1; then rm -f $tmp; print -u2 "Board nicht lesbar"; exit 1; fi
    d=${HALO_VORRANG:-${HALO_NACHT_DIR:-$HOME/halo-nacht}/vorrang.txt}
    vt=$(grep -v -e '^[[:space:]]*#' -e '^[[:space:]]*$' -e '^[[:space:]]*spar:' $d 2>/dev/null)
    wl=$(HALO_SPAR_BOARD=$tmp zsh ${0:A} waehlen 20 | cut -f1 | paste -sd' ' -)
    hl=$(cut -f1 ${2:-/dev/null} 2>/dev/null | paste -sd' ' -)
    jq -r --arg vt "$vt" --arg w "$wl" --arg h "$hl" '
      ($vt | split("\n") | map(select(length > 0) | capture("^\\s*(?<id>\\S+)\\s*(?<t>.*)$"))) as $vor
      | ($h | split(" ") | map(select(. != ""))) as $heute
      | (.items | map({key: .id, value: .}) | from_entries) as $by
      | ([$vor[] | .id as $i | select($by[$i] and $by[$i].status == "Todo") | $i] + ($w | split(" ") | map(select(. != ""))))
      | reduce .[] as $i ([]; if index([$i]) then . else . + [$i] end)
      | map(select(. as $i | $heute | index($i) | not))[]
      | . as $i | $by[$i] as $e | ((first($vor[] | select(.id == $i) | .t)) // "") as $vtext
      | (($e.body // "") + "\n" + $vtext) as $txt
      | [ (if ($txt | test("(^|\\n)Soll:|festes Soll|festgelegte[ns]? Soll|Soll vom Maintainer"; "i")) then "Design mit festem Soll: zulässig (Bedingung 5)" else empty end),
          (if ($txt | test("Mac-Messung|am Mac|Mac nur wenn frei|Bildfolge")) then "Mac-Messung: zulässig, wenn der Mac frei ist (mac-frei.zsh)" else empty end),
          (if ($txt | test("Rest:")) then "Rest eines größeren Eintrags: nur den Rest prüfen (Maintainer 8.12.2026)" else empty end) ] as $hw
      | "\($i)\t\(if ($hw | length) > 0 then ($hw | join("; ")) else "-" end)\t\($e.title)"' $tmp
    rc=$?; rm -f $tmp; exit $rc
    ;;
  (gruppen-notiz)
    # Gruppen der Häufung (Maintainer 13.12.2026 über director): zu große Todo-Einträge einer Gruppe, aus der der Sparmodus
    # etwas nimmt, bekommen die Notiz „Rest der Gruppe …“ (einmal; --trocken gibt nur die Zeilen aus: <id><TAB><Notiztext>)
    g=$(grenze)
    export_json | jq -r --argjson g $g --arg marke $MARKE --arg z $ZEILE --arg app $APP --arg v "$(vorrang_ids | paste -sd' ' -)" --argjson fl "$(flacker_json)" \
      --argjson gr "$(gruppen_json)" "$JQ_KAND"'
      kand as $c | ($c | map(.id)) as $cid | [.items[]] as $alle
      | [$gr[] | select(any(.ids[]; . as $i | $cid | index($i)))] | .[]
      | . as $grp | ($grp.ids | map(select(. as $i | $cid | index($i) | not))) as $rest
      | $alle[] | select(.id as $i | ($rest | index($i)) and .status == "Todo" and ((.body // "") | contains("Rest der Gruppe") | not))
      | "\(.id)\t" + "Rest der Gruppe \($grp.n) (" + ($grp.ids | map(.[-5:]) | join(", ")) + ") für Nachtlauf/Opus: zu groß für den Sparmodus, die passenden Einträge der Gruppe nimmt er zusammen"' |
    while IFS=$'\t' read -r id text; do
      if [[ $2 == --trocken ]]; then print -r -- "$id"$'\t'"$text"; else zsh $BOARD_SH notiz $id "$text" >/dev/null && print -r -- "$id Notiz: Rest der Gruppe"; fi
    done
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
