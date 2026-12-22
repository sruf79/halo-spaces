# Prüfung von board.sh und gh-wdh.zsh mit gefälschtem gh, ohne Netz:   zsh tests/board_test.zsh
# Abfragelimit → warten und wiederholen; Notiz/Status, die nicht ankommen → Warteschlange, nächster Aufruf trägt nach
emulate -L zsh
HIER=${0:A:h}; T=$(mktemp -d); trap 'rm -rf $T' EXIT; F=0
pruefe() { if eval "$2" >/dev/null 2>&1; then print "OK      $1"; else print "FEHLER  $1"; F=1; fi }
# gh-Fälschung: Zähler-Dateien <art>.limit (so oft Abfragelimit), <art>.kaputt (so oft anderer Fehler)
cat > $T/gh <<'S'
#!/bin/zsh
T=${0:h}
art=other
[[ "$1 $2" == "project item-list" ]] && art=list
[[ "$1 $2" == "project item-edit" ]] && art=edit
[[ "$1 $2" == "api graphql" ]] && art=node
[[ "$1 $2" == "project item-create" ]] && art=create
[[ "$1 $2" == "api graphql" && "$*" == *updateProjectV2DraftIssue* ]] && art=mut
[[ "$1 $2" == "api graphql" && "$*" == *"items(first:100,after:"* && "$*" == *"__typename"* ]] && art=liste
[[ "$1 $2" == "api rate_limit" ]] && { print $(( $(date +%s) + 2 )); exit 0 }
print -r -- "$art ${(j: :)@}" >> $T/aufrufe
for f in limit kaputt; do
  if [[ -s $T/$art.$f ]] && (( $(<$T/$art.$f) > 0 )); then
    print $(( $(<$T/$art.$f) - 1 )) > $T/$art.$f
    [[ $f == limit ]] && print -u2 "GraphQL: API rate limit exceeded for user ID 1." || print -u2 "HTTP 502"
    exit 1
  fi
done
[[ $art == list ]] && cat $T/board.json
if [[ $art == liste ]]; then   # (sparsame Abfrage: nur mit liste.an, dann je Eintrag eine Zeile wie nach --jq; sonst Fehler → Rückfall auf item-list)
  [[ -e $T/liste.an ]] || exit 1
  jq -c '.items[] | {id, status, typ, title, content: {id: .content.id, title: .title, body: .content.body, type: "DraftIssue"}}' $T/board.json
fi
[[ $art == create ]] && print PVTI_new
if [[ $art == node ]]; then   # (Einzelabfrage per id: gh wendet --jq an, hier gleich das Ergebnis)
  i=${${(M)@:#i=*}#i=}
  jq -c --arg i $i '.items[] | select(.id == $i) | {id, archiviert: (.archiviert // false), typ, status, title, content: {id: .content.id, body: .content.body}}' $T/board.json
fi
if [[ $art == mut ]]; then   # (Titel bzw. Text eines Entwurfs ersetzen, wie die echte Mutation)
  d=${${(M)@:#d=*}#d=}; v=${${(M)@:#v=*}#v=}
  [[ "$*" == *title:* ]] && feld=title || feld=body
  jq -c --arg d $d --arg v "$v" --arg f $feld '(.items[] | select(.content.id == $d)) |= (if $f == "title" then .title = $v else .content.body = $v end)' $T/board.json > $T/board.neu && mv $T/board.neu $T/board.json
fi
exit 0
S
chmod +x $T/gh
print -r -- '{"items":[{"id":"PVTI_a","title":"Mail: Test","status":"In Progress","typ":"Bug","content":{"id":"DI_a","body":"Text A"}}]}' > $T/board.json
export GH_WDH_BEFEHL=$T/gh GH_WDH_MAX_S=0 HALO_BOARD_WARTESCHLANGE=$T/w.txt HALO_ARCHIV=$T/archiv.md
export HALO_BOARD_ZWISCHEN=$T/zw.json HALO_BOARD_ZWISCHEN_S=0   # (Zwischenspeicher in Abschnitt 6 eigens geprüft)
export HALO_IN_ARBEIT=$T/in-arbeit.tsv   # (nie die echte Datei des Leitstands)
export HALO_BOARD_AENDERUNGEN=$T/aenderungen.log   # (nie das echte Änderungsprotokoll)
B() { zsh $HIER/board.sh "$@" }
anzahl() { local n=$(grep -c "^$1 " $T/aufrufe 2>/dev/null); print ${n:-0} }

# 1. Limit zweimal, dann frei: Notiz kommt an, keine Warteschlange
: > $T/aufrufe; print 2 > $T/edit.limit
B notiz PVTI_a "committet abc1234, wartet auf Push/CI" > $T/aus 2> $T/fe; rc=$?
pruefe "Limit 2×: Notiz nach Wiederholen angekommen" '(( rc == 0 )) && (( $(anzahl edit) == 3 )) && [[ ! -e $T/w.txt ]] && grep -q "Notiz ergänzt" $T/aus'
pruefe "Limit 2×: Hinweis „warte“ in der Fehlerausgabe" 'grep -q "Abfragelimit (graphql) – Versuch 1 von 3" $T/fe'

# 2. anderer Fehler: kein Wiederholen
: > $T/aufrufe; print 1 > $T/edit.kaputt
B notiz PVTI_a "x" 2> $T/fe; rc=$?
pruefe "anderer Fehler: nur ein Versuch" '(( $(anzahl edit) == 1 ))'
pruefe "anderer Fehler: Notiz in der Warteschlange, Exitcode 0 mit Warnung" '(( rc == 0 )) && grep -q WARNUNG $T/fe && (( $(wc -l < $T/w.txt) == 1 ))'
rm -f $T/w.txt

# 3. Limit hält an: nach 3 Versuchen in die Warteschlange (mit Zeilenumbruch und Tab im Text)
: > $T/aufrufe; print 9 > $T/edit.limit
B notiz PVTI_a $'Zeile 1\n\tZeile 2' 2> $T/fe; rc=$?
pruefe "Limit hält an: 3 Versuche, dann Warteschlange" '(( rc == 0 && $(anzahl edit) == 3 )) && (( $(wc -l < $T/w.txt) == 1 )) && [[ $(cut -f2,3 $T/w.txt) == $'"'"'notiz\tPVTI_a'"'"' ]]'
# Board ganz unlesbar: Notiz und Status mit id direkt in die Warteschlange, Liste scheitert
print 99 > $T/list.limit; print 99 > $T/node.limit
B status PVTI_a "In Progress" 2>/dev/null; rc=$?
pruefe "Board unlesbar: Status in die Warteschlange (ein Wort)" '(( rc == 0 )) && [[ $(sed -n 2p $T/w.txt | cut -f2,3) == $'"'"'status\tPVTI_a'"'"' ]] && [[ $(sed -n 2p $T/w.txt | cut -f4 | base64 -D) == arbeit ]]'
B liste >/dev/null 2>&1; rc=$?
pruefe "Board unlesbar: liste scheitert" '(( rc == 1 ))'
B notiz "Mail:" "per Muster" >/dev/null 2>&1; rc=$?
pruefe "Board unlesbar, Muster statt id: Fehler, nicht in die Warteschlange" '(( rc == 1 && $(wc -l < $T/w.txt) == 2 ))'

# 4. nächster Aufruf mit lesbarem Board trägt nach (Text unverändert), Warteschlange leer
: > $T/aufrufe; print 0 > $T/list.limit; print 0 > $T/node.limit; print 0 > $T/edit.limit
B liste > $T/aus 2> $T/fe; rc=$?
pruefe "Nachtragen: Notiz und Status nachgetragen, Warteschlange leer" '(( rc == 0 )) && [[ ! -e $T/w.txt ]] && grep -q "2 nachgetragen, 0 offen" $T/fe'
pruefe "Nachtragen: Notiztext mit Umbruch und Tab erhalten" 'grep -q "Text A" $T/aufrufe && grep -q "	Zeile 2" $T/aufrufe'
pruefe "Nachtragen: Status In Progress gesetzt" 'grep -q "single-select-option-id 47fc9ee4" $T/aufrufe'
pruefe "Nachtragen: danach die Liste ausgegeben" 'grep -q "PVTI_a  Bug  In Progress  Mail: Test" $T/aus'

# 5. Nachtragen scheitert erneut: Zeile bleibt (nicht doppelt)
print 9 > $T/edit.kaputt
B notiz PVTI_a "y" 2>/dev/null; print 0 > $T/edit.kaputt; print 1 > $T/edit.kaputt
B liste >/dev/null 2>&1
pruefe "Nachtragen scheitert: Zeile bleibt einmal stehen" '(( $(wc -l < $T/w.txt) == 1 ))'
print 0 > $T/edit.kaputt
pruefe "board.sh nachtragen: trägt nach, dann leer" '[[ $(B nachtragen 2>/dev/null) == "Warteschlange leer" ]] && [[ ! -e $T/w.txt ]]'

# 6. Zwischenspeicher: lesende Befehle laden das Board höchstens einmal je Minute, Schreibbefehle halten ihn aktuell
export HALO_BOARD_ZWISCHEN_S=60; rm -f $T/zw.json
print -r -- '{"items":[{"id":"PVTI_a","title":"Mail: Test","status":"In Progress","typ":"Bug","content":{"id":"DI_a","body":"Text A"}},{"id":"PVTI_b","title":"Kalender: Zwei","status":"Todo","typ":"Bug","content":{"id":"DI_b","body":"Text B"}}]}' > $T/board.json
: > $T/aufrufe
B liste >/dev/null 2>&1; B zeige PVTI_a >/dev/null 2>&1; B suche Mail >/dev/null 2>&1
pruefe "Zwischenspeicher: drei lesende Aufrufe, ein Laden" '(( $(anzahl list) == 1 ))'
B zeige PVTI_a PVTI_b > $T/aus 2>&1
pruefe "zeige mit mehreren Einträgen: beide ausgegeben" 'grep -q "Text A" $T/aus && grep -q "Text B" $T/aus && (( $(anzahl list) == 1 ))'
B status PVTI_b ok >/dev/null 2>&1
B liste > $T/aus 2>&1
pruefe "status ohne neues Laden, Liste danach mit neuem Status" '(( $(anzahl list) == 1 )) && grep -q "PVTI_b  Bug  Wartet auf OK" $T/aus'
# Status „Pausiert“ (Option 63db51ef, 22.11.2026): gesetzt und im Zwischenspeicher gleich sichtbar (kein leerer Status)
B status PVTI_b pausiert > $T/aus2 2>&1; rc=$?
B liste > $T/aus 2>&1
pruefe "status pausiert: Option 63db51ef gesetzt, Liste ohne Laden mit „Pausiert“" '(( rc == 0 )) && grep -q "single-select-option-id 63db51ef" $T/aufrufe && grep -q "Status pausiert: Kalender: Zwei" $T/aus2 && (( $(anzahl list) == 1 )) && grep -q "PVTI_b  Bug  Pausiert  Kalender: Zwei" $T/aus'
B status PVTI_b Pausiert >/dev/null 2>&1; rc=$?
pruefe "status Pausiert (groß geschrieben) ebenso angenommen" '(( rc == 0 ))'
B status PVTI_b ok >/dev/null 2>&1
B notiz PVTI_a "neu" >/dev/null 2>&1
pruefe "notiz mit id: Einzelabfrage, die Liste wird nicht geladen" '(( $(anzahl list) == 1 && $(anzahl node) == 1 ))'
B zeige PVTI_a > $T/aus 2>&1
pruefe "Notiz im Zwischenspeicher nachgeführt (ohne Laden)" '(( $(anzahl list) == 1 )) && grep -q "^neu" $T/aus'
B status PVTI_b done abc1234 >/dev/null 2>&1; B liste > $T/aus 2>&1
pruefe "Done: archiviert, aus dem Zwischenspeicher entfernt, kein Laden" '(( $(anzahl list) == 1 )) && ! grep -q PVTI_b $T/aus'
touch -t 202001010000 $T/zw.json; B liste >/dev/null 2>&1
pruefe "Zwischenspeicher älter als 60 s: neu geladen" '(( $(anzahl list) == 2 ))'
rm -f $T/zw.json; l=$(anzahl list); n=$(anzahl node)
print -r -- '{"items":[{"id":"PVTI_a","title":"Mail: Test","status":"In Progress","typ":"Bug","content":{"id":"DI_a","body":"Text A"}}]}' > $T/board.json
B status PVTI_a todo > $T/aus 2>&1; rc=$?
pruefe "status mit id ohne Zwischenspeicher: Einzelabfrage, Liste nicht geladen" '(( rc == 0 )) && (( $(anzahl list) == l )) && (( $(anzahl node) == n + 1 )) && grep -q "Status todo: Mail: Test" $T/aus'
# unbekannte id (Zwischenspeicher kennt den eben angelegten Eintrag nicht): einzeln abfragen statt Warteschlange
export HALO_BOARD_ZWISCHEN_S=60
print -r -- '{"items":[{"id":"PVTI_a","title":"Mail: Test","status":"Todo","typ":"Bug","content":{"id":"DI_a","body":"Text A"}}]}' > $T/zw.json
print -r -- '{"items":[{"id":"PVTI_a","title":"Mail: Test","status":"Todo","typ":"Bug","content":{"id":"DI_a","body":"Text A"}},{"id":"PVTI_neu","title":"Mail: Frisch","status":"Todo","typ":"Bug","content":{"id":"DI_neu","body":"x"}}]}' > $T/board.json
rm -f $T/w.txt; l=$(anzahl list); n=$(anzahl node)
B status PVTI_neu done abc1234 > $T/aus 2>&1; rc=$?
pruefe "status mit id, die der Zwischenspeicher nicht kennt: Einzelabfrage, nicht in die Warteschlange" '(( rc == 0 )) && (( $(anzahl node) > n )) && (( $(anzahl list) == l )) && [[ ! -s $T/w.txt ]] && grep -q "Status done: Mail: Frisch" $T/aus'
print -r -- '{"items":[{"id":"PVTI_a","title":"Mail: Test","status":"Todo","typ":"Bug","content":{"id":"DI_a","body":"Text A"}}]}' > $T/board.json
B status PVTI_nix todo > $T/aus 2>&1; rc=$?
pruefe "id auch einzeln unbekannt: Meldung „passt auf 0“, Warteschlange wie bisher" 'grep -q "passt auf 0" $T/aus && grep -q PVTI_nix $T/w.txt'
export HALO_BOARD_ZWISCHEN_S=0; rm -f $T/zw.json $T/w.txt
export HALO_BOARD_ZWISCHEN_S=0

# 7. Leitstand: status arbeit merkt sich Eintrag, Titel und Prozesskette; Notiz „wartet auf Push“, todo und Done räumen
rm -f $T/in-arbeit.tsv $T/w.txt $T/*.limit $T/*.kaputt
print -r -- '{"items":[{"id":"PVTI_a","title":"Mail: Test","status":"Todo","typ":"Bug","content":{"id":"DI_a","body":"Text A"}},{"id":"PVTI_b","title":"Kalender: Zwei","status":"Todo","typ":"Bug","content":{"id":"DI_b","body":"Text B"}}]}' > $T/board.json
B status PVTI_a in_progress > $T/aus 2>&1; rc=$?
pruefe "in_progress: Status gesetzt, Zeile mit id, Titel, eigener Prozesskette" '(( rc == 0 )) && grep -q "Status arbeit: Mail: Test" $T/aus && [[ $(cut -f2,3 $T/in-arbeit.tsv) == $'"'"'PVTI_a\tMail: Test'"'"' ]] && [[ ,$(cut -f4 $T/in-arbeit.tsv), == *,$$,* ]]'
B status PVTI_b arbeit >/dev/null 2>&1; B status PVTI_a arbeit >/dev/null 2>&1
pruefe "arbeit zweimal: eine Zeile je Eintrag" '(( $(wc -l < $T/in-arbeit.tsv) == 2 )) && (( $(grep -c PVTI_a $T/in-arbeit.tsv) == 1 ))'
B notiz PVTI_a "committet abc1234, wartet auf Push/CI" >/dev/null 2>&1
pruefe "Notiz „wartet auf Push“ räumt nur diesen Eintrag" '! grep -q PVTI_a $T/in-arbeit.tsv && grep -q PVTI_b $T/in-arbeit.tsv'
B status PVTI_b todo >/dev/null 2>&1
pruefe "todo räumt" '! grep -q PVTI_b $T/in-arbeit.tsv'
B status PVTI_a arbeit >/dev/null 2>&1; B status PVTI_a done abc1234 >/dev/null 2>&1
pruefe "done räumt" '! grep -q PVTI_a $T/in-arbeit.tsv'
B status PVTI_b arbeit >/dev/null 2>&1; print 99 > $T/node.limit; print 99 > $T/list.limit
B status PVTI_b ok >/dev/null 2>&1; rm -f $T/*.limit
pruefe "Status in der Warteschlange räumt trotzdem" '! grep -q PVTI_b $T/in-arbeit.tsv'

# 8. titel und text: ersetzen, alter Wert ins Protokoll, Typ und Status bleiben, Sperren, Warteschlange, Nachtragen
rm -f $T/w.txt $T/*.limit(N) $T/*.kaputt(N) $T/aenderungen.log
print -r -- '{"items":[{"id":"PVTI_a","title":"Mail: Test","status":"Todo","typ":"Bug","content":{"id":"DI_a","body":"Zeile 1\nZeile 2"}},{"id":"PVTI_b","title":"Kalender: Zwei","status":"Todo","typ":"Bug","content":{"id":"DI_b","body":"Text B"}},{"id":"PVTI_c","title":"Kalender: Drei","status":"Todo","typ":"Bug","content":{"id":"DI_c","body":"Text C"}},{"id":"PVTI_x","title":"Alt: archiviert","status":"Todo","typ":"Bug","archiviert":true,"content":{"id":"DI_x","body":"X"}},{"id":"PVTI_d","title":"Alt: erledigt","status":"Done","typ":"Bug","content":{"id":"DI_d","body":"D"}}]}' > $T/board.json
: > $T/aufrufe
B titel PVTI_a "Mail: Neuer Titel" > $T/aus 2>&1; rc=$?
pruefe "titel mit id: ersetzt, Typ und Status unverändert, keine Feldänderung" '(( rc == 0 )) && grep -q "Titel geändert: Mail: Neuer Titel" $T/aus && [[ $(jq -r ".items[0] | .title, .typ, .status, .content.body" $T/board.json) == $'"'"'Mail: Neuer Titel\nBug\nTodo\nZeile 1\nZeile 2'"'"' ]] && (( $(anzahl edit) == 0 && $(anzahl mut) == 1 ))'
pruefe "titel: alter Wert im Protokoll" '[[ $(cut -f2-5 $T/aenderungen.log) == $'"'"'titel\tPVTI_a\tMail: Test\tMail: Neuer Titel'"'"' ]]'
B text "Mail: Neuer" $'Ganz neu\nmit Umbruch' > $T/aus 2>&1; rc=$?
pruefe "text per Muster: ganzer Text ersetzt, Titel bleibt" '(( rc == 0 )) && [[ $(jq -r ".items[0].content.body" $T/board.json) == $'"'"'Ganz neu\nmit Umbruch'"'"' ]] && [[ $(jq -r ".items[0].title" $T/board.json) == "Mail: Neuer Titel" ]]'
pruefe "text: alter Wert einzeilig im Protokoll (Umbruch als Zeichenfolge)" '[[ $(sed -n 2p $T/aenderungen.log | cut -f4) == "Zeile 1\\nZeile 2" ]] && (( $(wc -l < $T/aenderungen.log) == 2 ))'
B text PVTI_a "$(printf "%0300d" 0)" >/dev/null 2>&1
pruefe "Protokoll: neuer Wert auf 200 Zeichen gekürzt" '(( $(sed -n 3p $T/aenderungen.log | cut -f5 | tr -d "\n" | wc -c) == 200 ))'
: > $T/aufrufe; l=$(wc -l < $T/aenderungen.log)
B titel PVTI_a "Mail: Neuer Titel" > $T/aus 2>&1; rc=$?
pruefe "gleicher Wert: nichts geschrieben, kein Protokoll" '(( rc == 0 && $(anzahl mut) == 0 && $(wc -l < $T/aenderungen.log) == l )) && grep -q unverändert $T/aus'
for fall in "leerer Titel|titel PVTI_b ' '" "Titel mit Umbruch|titel PVTI_b \$'a\\nb'" "Titel über 256 Zeichen|titel PVTI_b \$(printf %0257d 0)" "leerer Text|text PVTI_b ''" "Muster mit mehreren Treffern|titel Kalender: 'Kalender: Neu'" "ohne neuen Wert|titel PVTI_b"; do
  eval "B ${fall#*|}" >/dev/null 2>&1; rc=$?
  pruefe "abgelehnt: ${fall%%|*}" '(( rc == 1 && $(anzahl mut) == 0 )) && [[ $(jq -r ".items[1].title, .items[2].title" $T/board.json) == $'"'"'Kalender: Zwei\nKalender: Drei'"'"' ]]'
done
B titel PVTI_b "$(printf %0256d 0)" >/dev/null 2>&1; rc=$?
pruefe "Titel mit genau 256 Zeichen erlaubt" '(( rc == 0 && $(anzahl mut) == 1 ))'
B titel PVTI_x "Neu" >/dev/null 2>&1; rc1=$?; B text PVTI_d "Neu" >/dev/null 2>&1; rc2=$?
pruefe "archivierter und Done-Eintrag: abgelehnt (Exitcode 3), nichts geschrieben" '(( rc1 == 3 && rc2 == 3 && $(anzahl mut) == 1 ))'
# Schreiben scheitert: Warteschlange, Exitcode 0 mit Warnung, kein eigenes Wiederholen
print 1 > $T/mut.kaputt; : > $T/aufrufe
B titel PVTI_c "Kalender: Drei neu" 2> $T/fe; rc=$?
pruefe "titel scheitert: Warteschlange, Warnung, Exitcode 0, ein Versuch" '(( rc == 0 && $(anzahl mut) == 1 )) && grep -q WARNUNG $T/fe && [[ $(cut -f2,3 $T/w.txt) == $'"'"'titel\tPVTI_c'"'"' ]]'
print 99 > $T/node.limit; print 99 > $T/list.limit
B text PVTI_c $'Neuer Text C\nzweite Zeile' 2>/dev/null; rc=$?
pruefe "Board unlesbar: text mit id in die Warteschlange" '(( rc == 0 )) && [[ $(sed -n 2p $T/w.txt | cut -f2,3) == $'"'"'text\tPVTI_c'"'"' ]]'
B titel "Kalender: Drei" "x" >/dev/null 2>&1; rc=$?
pruefe "Board unlesbar, Muster: Fehler, nicht in die Warteschlange" '(( rc == 1 && $(wc -l < $T/w.txt) == 2 ))'
rm -f $T/*.limit(N) $T/*.kaputt(N); : > $T/aufrufe
B nachtragen > $T/aus 2> $T/fe
pruefe "nachtragen: titel und text nachgetragen, Warteschlange leer" '[[ ! -e $T/w.txt ]] && grep -q "2 nachgetragen, 0 offen" $T/fe && [[ $(jq -r ".items[2].title" $T/board.json) == "Kalender: Drei neu" ]] && [[ $(jq -r ".items[2].content.body" $T/board.json) == $'"'"'Neuer Text C\nzweite Zeile'"'"' ]]'
# nachtragen idempotent: dieselben Zeilen noch einmal → nichts geschrieben
z1=$(print -rn -- "Kalender: Drei neu" | base64); print -r -- "2026-11-20 21:00:00	titel	PVTI_c	$z1	x" > $T/w.txt
: > $T/aufrufe; B nachtragen >/dev/null 2>&1
pruefe "nachtragen ein zweites Mal: Wert steht schon, keine Mutation, Zeile weg" '(( $(anzahl mut) == 0 )) && [[ ! -e $T/w.txt ]]'
# titel für einen inzwischen archivierten Eintrag: Zeile verworfen statt ewig offen
print -r -- "2026-11-20 21:00:00	titel	PVTI_x	$z1	x" > $T/w.txt
B nachtragen >/dev/null 2> $T/fe
pruefe "nachtragen: archivierter Eintrag verworfen" '[[ ! -e $T/w.txt ]] && grep -q verworfen $T/fe'
# ein späterer direkter titel löscht den älteren aus der Warteschlange (sonst überschriebe das Nachtragen ihn)
z2=$(print -rn -- "Kalender: Zwischenstand" | base64); print -r -- "2026-11-20 21:00:00	titel	PVTI_c	$z2	x" > $T/w.txt
export HALO_BOARD_ZWISCHEN_S=60; print -r -- "$(<$T/board.json)" > $T/zw.json
B titel PVTI_c "Kalender: Endstand" >/dev/null 2>&1
export HALO_BOARD_ZWISCHEN_S=0
pruefe "direkter titel räumt älteren titel derselben id aus der Warteschlange" '[[ ! -e $T/w.txt ]] && [[ $(jq -r ".items[2].title" $T/board.json) == "Kalender: Endstand" ]]'
pruefe "Aufrufhilfe nennt titel und text" 'B 2>/dev/null | grep -q "board.sh titel <id|Muster>" && B 2>/dev/null | grep -q "board.sh text <id|Muster>"'

# 9. export mit Anlagedatum und Statuswechsel (Board-Eintrag „Ablauf: Alter der Einträge wirksam machen …“, 20.11.2026)
export HALO_BOARD_ALTER=$T/alter.json HALO_BOARD_ALTER_LEITSTAND=$T/leitstand.json
rm -f $T/w.txt $T/alter.json $T/leitstand.json $T/*.limit(N) $T/*.kaputt(N)
B export > $T/aus 2>&1; rc=$?
pruefe "export ohne Datumsquelle: createdAt und statusSeit null, kein Abbruch" '(( rc == 0 )) && [[ $(jq -c "[.items[] | [.createdAt, .statusSeit]] | unique" $T/aus) == "[[null,null]]" ]]'
print -r -- '[{"id":"PVTI_a","createdAt":"2026-11-01T10:00:00Z","statusSeit":"2026-11-10T09:00:00Z"}]' > $T/alter.json
: > $T/aufrufe; B export > $T/aus 2>&1
pruefe "export: Datum aus dem frischen Zwischenspeicher, keine Abfrage" '[[ $(jq -r ".items[] | select(.id == \"PVTI_a\") | \"\(.createdAt) \(.statusSeit)\"" $T/aus) == "2026-11-01T10:00:00Z 2026-11-10T09:00:00Z" ]] && ! grep -q "api graphql --paginate.*createdAt" $T/aufrufe'
touch -t 202001010000 $T/alter.json
print -r -- '[{"id":"PVTI_b","createdAt":"2026-11-05T10:00:00Z","fieldValueByName":{"name":"Todo","updatedAt":"2026-11-06T10:00:00Z"}}]' > $T/leitstand.json
: > $T/aufrufe; B export > $T/aus 2>&1
pruefe "export: jüngerer Leitstand-Stand zählt, keine Abfrage" '[[ $(jq -r ".items[] | select(.id == \"PVTI_b\") | \"\(.createdAt) \(.statusSeit)\"" $T/aus) == "2026-11-05T10:00:00Z 2026-11-06T10:00:00Z" ]] && ! grep -q "api graphql --paginate.*createdAt" $T/aufrufe'
touch -t 202001010000 $T/alter.json $T/leitstand.json
: > $T/aufrufe; B export > $T/aus 2>&1; rc=$?
pruefe "export: alter Stand → Abfrage; liefert sie nichts, bleibt der alte Stand" '(( rc == 0 )) && grep -q "api graphql --paginate" $T/aufrufe && [[ $(jq -r ".items[] | select(.id == \"PVTI_b\") | .createdAt" $T/aus) == "2026-11-05T10:00:00Z" ]]'

# Häufung gefälscht (nie das echte haeufung.py/Board): $T/hae.out = ids der Treffer, $T/hae.rc = Exitcode
cat > $T/hae <<'S'
#!/bin/zsh
T=${0:h}
print -r -- "$*" > $T/hae.args
[[ -s $T/hae.out ]] && cat $T/hae.out
exit ${$(<$T/hae.rc 2>/dev/null):-0}
S
chmod +x $T/hae; export HALO_HAEUFUNG_BEFEHL=$T/hae
AUFW=$'\nAufwand: 3 · Modell: Sonnet'
# 8. neu mit Titel eines pausierten Eintrags (22.11.2026): nichts angelegt, Meldung nennt id und „Pausiert“
rm -f $T/zw.json $T/w.txt
print -r -- '{"items":[{"id":"PVTI_p","title":"Kalender: Ruht","status":"Pausiert","typ":"Feature","content":{"id":"DI_p","body":"x"}},{"id":"PVTI_o","title":"Mail: Offen","status":"Todo","typ":"Bug","content":{"id":"DI_o","body":"y"}}]}' > $T/board.json
: > $T/aufrufe; B neu feature "Kalender: Ruht" "z${AUFW}" ok > $T/aus 2>&1; rc=$?
pruefe "neu neben pausiertem Eintrag: abgelehnt, Meldung mit id und Pausiert, kein item-create" '(( rc != 0 )) && grep -q "steht auf Pausiert (PVTI_p)" $T/aus && ! grep -q "item-create" $T/aufrufe'
: > $T/aufrufe; B neu bug "Mail: Offen" "z${AUFW}" > $T/aus 2>&1; rc=$?
pruefe "neu neben offenem Eintrag: wie bisher „existiert schon“, kein item-create" '(( rc != 0 )) && grep -q "existiert schon" $T/aus && ! grep -q "item-create" $T/aufrufe'

# 8a. Aufwandszeile (Maintainer 11.12.2026): neu ohne gültige Zeile abgelehnt, mit gültiger angelegt
AUFW=$'\nAufwand: 3 · Modell: Sonnet'
print -r -- '{"items":[]}' > $T/board.json; rm -f $T/zw.json
for schlecht in "z" $'z\nAufwand: klein · Modell: Sonnet' $'z\nAufwand: 0 · Modell: Sonnet' $'z\nAufwand: 11 · Modell: Sonnet' $'z\nAufwand: 5 · Modell: Fable' $'z\nAufwand: 5' $'z\nAufwand: 5, Modell: Sonnet' $'z\nAufwand: 5 · Modell: Sonnet extra' $'z Aufwand: 5 · Modell: Sonnet'; do
  : > $T/aufrufe; B neu bug "Mail: Neu" "$schlecht" > $T/aus 2>&1; rc=$?
  pruefe "neu ohne gültige Aufwandszeile abgelehnt (${schlecht//$'\n'/|})" '(( rc != 0 )) && grep -q "Aufwand" $T/aus && ! grep -q "item-create" $T/aufrufe'
done
for gut in "1 · Modell: Sonnet" "3 · Modell: Sonnet" "4 · Modell: Opus" "10 · Modell: Opus"; do
  : > $T/aufrufe; B neu bug "Mail: Neu" "Text"$'\n'"Aufwand: $gut"$'\n'"Rest" > $T/aus 2>&1
  pruefe "neu mit Aufwandszeile „$gut“ legt an" 'grep -q "item-create" $T/aufrufe'
done


# 8c. Verwandt-Zeile (Maintainer 13.12.2026 über director): nur Treffer der Häufung, ohne Treffer „Verwandt: –“, Häufung kaputt → angelegt mit Warnung
flach() { tr '\n' ' ' < $T/aufrufe }
print -r -- '{"items":[{"id":"PVTI_new","title":"Mail: Frisch angelegt","status":"Todo","typ":"Feature","content":{"id":"DI_new","body":"x"}},{"id":"PVTI_aaaa1","title":"Mail: Alt eins","status":"Todo","typ":"Bug","content":{"id":"DI_a1","body":"x"}},{"id":"PVTI_bbbb2","title":"Mail: Alt zwei","status":"Todo","typ":"Bug","content":{"id":"DI_b2","body":"x"}}]}' > $T/board.json; rm -f $T/zw.json
printf 'PVTI_aaaa1\nPVTI_bbbb2\n' > $T/hae.out; : > $T/aufrufe
B neu feature "Mail: Verwandt neu" "Text"$'\n'"Aufwand: 3 · Modell: Sonnet" > $T/aus 2>&1; rc=$?
pruefe "neu mit Treffern: Häufung für die neue id gefragt (--zu PVTI_new)" '(( rc == 0 )) && [[ "$(<$T/hae.args)" == "--zu PVTI_new" ]]'
pruefe "neu mit Treffern: neuer Eintrag bekommt „Verwandt: aaaa1, bbbb2 (Häufung)“ (Kurz-ID = letzte 5 Zeichen)" 'flach | grep -qE -e "--id DI_new --body x +Verwandt: aaaa1, bbbb2 [(]Häufung[)]"'
pruefe "neu mit Treffern: jeder gefundene Eintrag bekommt „Verwandt: <neue Kurz-ID>“ (I_new)" 'flach | grep -qE -e "--id DI_a1 --body x +Verwandt: I_new" && flach | grep -qE -e "--id DI_b2 --body x +Verwandt: I_new"'
: > $T/hae.out; : > $T/aufrufe; rm -f $T/zw.json
B neu feature "Mail: Verwandt neu" "Text"$'\n'"Aufwand: 3 · Modell: Sonnet" > $T/aus 2>&1; rc=$?
pruefe "neu ohne Treffer: „Verwandt: –“ nur im neuen Eintrag, keine Notiz an andere" '(( rc == 0 )) && flach | grep -qE -e "--id DI_new --body x +Verwandt: –" && ! grep -q "DI_a1" $T/aufrufe && ! grep -q "DI_b2" $T/aufrufe'
print 1 > $T/hae.rc; : > $T/aufrufe; rm -f $T/zw.json
B neu feature "Mail: Verwandt neu" "Text"$'\n'"Aufwand: 3 · Modell: Sonnet" > $T/aus 2>&1; rc=$?
pruefe "Häufung scheitert: Eintrag trotzdem angelegt (Exitcode 0), Warnung, keine Verwandt-Notiz" '(( rc == 0 )) && grep -q "item-create" $T/aufrufe && grep -q "WARNUNG: Häufung" $T/aus && ! grep -q "Verwandt:" $T/aufrufe'
print 0 > $T/hae.rc; : > $T/aufrufe
B neu bug "Mail: Alt eins" "Text"$'\n'"Aufwand: 3 · Modell: Sonnet" > $T/aus 2>&1
pruefe "Gegenprobe: abgelehntes neu (Titel doppelt) fragt die Häufung nicht" '! grep -q "Verwandt:" $T/aufrufe'

# 8b. wiederherstellen (Maintainer 11.12.2026): archivierten Eintrag zurückholen und Status setzen, statt neu anzulegen
rm -f $T/zw.json $T/w.txt
print -r -- '{"items":[{"id":"PVTI_a","title":"Mail: Test","status":"Todo","typ":"Bug","content":{"id":"DI_a","body":"x"}},{"id":"PVTI_r","archiviert":true,"title":"Mail: Kommt wieder","status":"Done","typ":"Bug","content":{"id":"DI_r","body":"y"}}]}' > $T/board.json
print -r -- "2026-12-01 | PVTI_r | Bug | Mail: Kommt wieder | abc1234" > $T/archiv.md
print -r -- "2026-12-02 | PVTI_z | Bug | Mail: Anderer | -" >> $T/archiv.md
: > $T/aufrufe; B wiederherstellen PVTI_r > $T/aus 2>&1; rc=$?
pruefe "wiederherstellen: item-archive --undo und Status Todo gesetzt" '(( rc == 0 )) && grep -q "item-archive 1 --owner sruf79 --id PVTI_r --undo" $T/aufrufe && grep -q "^edit .*--id PVTI_r .*f75ad846" $T/aufrufe && grep -q wiederhergestellt $T/aus'
pruefe "wiederherstellen: Archivzeile entfernt (andere bleibt), Protokoll behält sie" '! grep -q PVTI_r $T/archiv.md && grep -q PVTI_z $T/archiv.md && grep -q "PVTI_r" $T/archiv-wiederhergestellt.log'
: > $T/aufrufe; B wiederherstellen PVTI_a > $T/aus 2>&1; rc=$?
pruefe "wiederherstellen: nicht archivierter Eintrag abgelehnt, nichts geändert" '(( rc != 0 )) && grep -q "nicht archiviert" $T/aus && ! grep -q "item-archive" $T/aufrufe'
: > $T/aufrufe; B wiederherstellen PVTI_r done > $T/aus 2>&1; rc=$?
pruefe "wiederherstellen: Status done abgelehnt, nichts geändert" '(( rc != 0 )) && ! grep -q "item-archive" $T/aufrufe'
: > $T/aufrufe; B wiederherstellen PVTI_r arbeit > $T/aus 2>&1
pruefe "wiederherstellen mit Status arbeit: Option In Progress" 'grep -q "^edit .*--id PVTI_r .*47fc9ee4" $T/aufrufe'

# 10. stand (Board-Pflege, Termin 10.12.2026 Punkt 4): EINE Zeile „Stand <Datum>: …“ ganz oben, ersetzt statt angehängt
rm -f $T/w.txt $T/*.limit(N) $T/*.kaputt(N) $T/aenderungen.log
print -r -- '{"items":[{"id":"PVTI_s","title":"Mail: Stand","status":"Todo","typ":"Bug","content":{"id":"DI_s","body":"Soll: X\n\nNotiz 1\n\nStand 10.12.2026 (berichtigt): auf main abc1234\n\nNotiz 2"}},{"id":"PVTI_t","title":"Mail: ohne","status":"Todo","typ":"Bug","content":{"id":"DI_t","body":"Nur Text"}},{"id":"PVTI_u","title":"Mail: erledigt","status":"Done","typ":"Bug","content":{"id":"DI_u","body":"U"}}]}' > $T/board.json
koerper() { jq -r --arg i $1 '.items[] | select(.id == $i) | .content.body' $T/board.json }
: > $T/aufrufe
HALO_BOARD_HEUTE=14.12.2026 B stand PVTI_t "auf main seit 3.46.0 (abc1234)" > $T/aus 2>&1; rc=$?
pruefe "stand: neue Zeile ganz oben, übriger Text unverändert, eine Mutation" '(( rc == 0 && $(anzahl mut) == 1 && $(anzahl edit) == 0 )) && [[ $(koerper PVTI_t) == $'"'"'Stand 14.12.2026: auf main seit 3.46.0 (abc1234)\n\nNur Text'"'"' ]] && grep -q "Stand gesetzt: Stand 14.12.2026" $T/aus'
HALO_BOARD_HEUTE=15.12.2026 B stand PVTI_t "auf main seit 3.47.0 (def5678)" >/dev/null 2>&1; rc=$?
pruefe "stand zweimal: ERSETZT die oberste Zeile, hängt nicht an (genau eine Stand-Zeile)" '(( rc == 0 )) && [[ $(koerper PVTI_t) == $'"'"'Stand 15.12.2026: auf main seit 3.47.0 (def5678)\n\nNur Text'"'"' ]] && (( $(koerper PVTI_t | grep -c "^Stand ") == 1 ))'
pruefe "stand: alter Text im Änderungsprotokoll (rückgängig machbar)" '[[ $(sed -n 2p $T/aenderungen.log | cut -f2,3) == $'"'"'stand\tPVTI_t'"'"' ]] && sed -n 2p $T/aenderungen.log | cut -f4 | grep -q "^Stand 14.12.2026"'
: > $T/aufrufe
HALO_BOARD_HEUTE=16.12.2026 B stand PVTI_t "auf main seit 3.47.0 (def5678)" > $T/aus 2>&1; rc=$?
pruefe "stand mit gleichem Text an einem neuen Tag: nichts geschrieben (kein tägliches Neuschreiben)" '(( rc == 0 && $(anzahl mut) == 0 )) && grep -q unverändert $T/aus && koerper PVTI_t | grep -q "^Stand 15.12.2026"'
: > $T/aufrufe
B stand PVTI_s --nach-oben > $T/aus 2>&1; rc=$?
pruefe "stand --nach-oben: vorhandene Stand-Zeile unverändert nach oben, unten entfernt (ohne doppelte Leerzeile)" '(( rc == 0 && $(anzahl mut) == 1 )) && [[ $(koerper PVTI_s) == $'"'"'Stand 10.12.2026 (berichtigt): auf main abc1234\n\nSoll: X\n\nNotiz 1\n\nNotiz 2'"'"' ]]'
HALO_BOARD_HEUTE=14.12.2026 B stand PVTI_s "neu" >/dev/null 2>&1
pruefe "stand nach --nach-oben: ersetzt die hochgeholte Zeile (Handform mit Klammer erkannt)" '[[ $(koerper PVTI_s | head -1) == "Stand 14.12.2026: neu" ]] && (( $(koerper PVTI_s | grep -c "^Stand ") == 1 ))'
: > $T/aufrufe
B stand PVTI_t --nach-oben >/dev/null 2>&1; rc1=$?
B stand PVTI_u "x" >/dev/null 2>&1; rc2=$?
B stand PVTI_t $'zwei\nZeilen' >/dev/null 2>&1; rc3=$?
B stand PVTI_t "Stand 1.1.2026: doppelt" >/dev/null 2>&1; rc4=$?
pruefe "stand abgelehnt: --nach-oben ohne Zeile weiter unten (3), Done (3), Umbruch (1), eigenes „Stand <Datum>“ (1); nichts geschrieben" '(( rc1 == 3 && rc2 == 3 && rc3 == 1 && rc4 == 1 && $(anzahl mut) == 0 ))'
HALO_BOARD_NUR_LESEN=1 B stand PVTI_t "x" >/dev/null 2>&1; rc=$?
pruefe "stand bei HALO_BOARD_NUR_LESEN gesperrt" '(( rc == 1 && $(anzahl mut) == 0 ))'
print 1 > $T/mut.kaputt
B stand PVTI_t "in die Schlange" 2> $T/fe; rc=$?
pruefe "stand scheitert: Warteschlange mit dem Stand-Text (nicht dem ganzen Text)" '(( rc == 0 )) && [[ $(cut -f2,3 $T/w.txt) == $'"'"'stand\tPVTI_t'"'"' ]] && [[ $(cut -f4 $T/w.txt | base64 -D) == "in die Schlange" ]]'
rm -f $T/*.kaputt(N)
HALO_BOARD_HEUTE=17.12.2026 B nachtragen >/dev/null 2> $T/fe
pruefe "nachtragen: stand nachgetragen, oberste Zeile ersetzt" '[[ ! -e $T/w.txt ]] && [[ $(koerper PVTI_t | head -1) == "Stand 17.12.2026: in die Schlange" ]] && (( $(koerper PVTI_t | grep -c "^Stand ") == 1 ))'
pruefe "Aufrufhilfe nennt stand" 'B 2>/dev/null | grep -q "board.sh stand <id|Muster> <Text>"'

# 9. Aufträge, die das Board lesen oder ändern, kennen „Pausiert“ (nicht bearbeiten, nicht schließen; 22.11.2026)
for a in nachtlauf tagesroutine designer wochenpruefung rundgang auslastung; do
  pruefe "Auftrag $a-auftrag.md nennt Status „Pausiert“" "grep -q 'Pausiert' $HIER/$a-auftrag.md"
done

# 10. Sparsame Listenabfrage (board-liste.zsh): gültig → keine item-list; leer oder Fehler → Rückfall auf item-list
rm -f $T/w.txt $T/list.limit $T/node.limit $T/zw.json
: > $T/aufrufe; : > $T/liste.an
B liste >/dev/null 2>&1; rc=$?
pruefe "sparsame Abfrage: Liste ohne item-list" '(( rc == 0 )) && (( $(anzahl liste) == 1 )) && (( $(anzahl list) == 0 ))'
rm -f $T/liste.an $T/zw.json; : > $T/aufrufe
B liste >/dev/null 2>&1; rc=$?
pruefe "sparsame Abfrage ohne Antwort: Rückfall auf item-list" '(( rc == 0 )) && (( $(anzahl list) == 1 ))'
exit $F
