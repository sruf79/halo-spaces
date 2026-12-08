#!/bin/zsh
# Prüft den Tagesbericht des Morgenbriefs im Trockenlauf (kein Netz, kein Claude, nichts in ~/halo-berichte oder
# ~/halo-nacht) und tests/bericht-html.py (Maintainer 15.11.2026, „ja wir sollten nur einen bericht haben …“):
# Kurzfassung höchstens 10 Zeilen, Ja/Nein-Fragen, aufklappbare Details, Vorschau der Tagesroutine aus Attrappen
# (Board, pausen.txt, volldampf.txt), iPhone-Meldung ohne Pfade und Hashes.
#   zsh tests/morgenbrief_test.zsh    eine Zeile OK/FEHLER je Prüfung, Exitcode 0 nur bei Erfolg
emulate -L zsh
HIER=${0:A:h}
SKRIPT=$HIER/morgenbrief.sh
T=$(mktemp -d); trap 'rm -rf $T' EXIT
FEHLER=0
pruefe() { if eval "$2" >/dev/null 2>&1; then print "OK      $1"; else print "FEHLER  $1"; FEHLER=1; fi }

mkdir -p $T/berichte $T/nacht
cat > $T/berichte/2026-11-16-nachtlauf.md <<'EOF'
# Nachtlauf 2026-11-16

Kurz: kein Release – die Windows-CI scheiterte an einer Prüfung (Adressbuch, Lauf 43681457048); erledigt sind 2 Einträge (8fce8a3, `paket/x`), 2 Rückfragen.

## Director-Plan

| Nr. | Eintrag | Ergebnis |
|---|---|---|
| 1 | Seitenleiste: Kachel | fertig (8fce8a3) |

## Aufgeräumt

Aufgeräumt: 1
- Zweig pruef/alt (lokal, in main enthalten)
Rest mit Risiko, nichts angefasst: 2
- Arbeitskopie /Users/x/halo-spaces/.claude/worktrees/agent-1: 1 Commit(s) nur in dieser Kopie

## Rückfragen an den Maintainer

- Seitenleiste: aktive Space-Kachel (Kachel d2h): Der Merge wurde zurückgenommen (671880a). Soll der nächste Nachtlauf das Paket erneut zusammenführen (671880a zurücknehmen)?
2. **Today-Pane, GitHub #62:** Der Nutzer hat Text gewählt. Sollen die Knöpfe dort immer nur als Symbol erscheinen? (Eintrag steht auf Wartet auf OK.)

## Ende der Arbeit (nachtlauf.sh)

- Arbeit beendet: 06:30 erreicht
EOF
cat > $T/berichte/2026-11-15-tagesroutine.md <<'EOF'
# halo.spaces Tagesroutine 2026-11-15 – 1 erledigt

Kurz: 1 erledigt – Ende: Plan abgearbeitet
EOF
cat > $T/board.json <<'EOF'
{"items":[
 {"id":"A1","typ":"Feature","status":"Todo","title":"Kalender: Wochenansicht schöner","body":"Maintainer 15.11.2026"},
 {"id":"A2","typ":"Bug","status":"Todo","title":"Kalender: Termin springt","body":"Maintainer 15.11.2026"},
 {"id":"A3","typ":"Bug","status":"Todo","title":"Mail: Absturz beim Senden","body":"Maintainer 15.11.2026"},
 {"id":"A4","typ":"Bug","status":"Wartet auf OK","title":"Mail: wartet auf Entscheidung","body":""},
 {"id":"A5","typ":"Feature","status":"Todo","title":"Ablauf: neue Regel","body":""},
 {"id":"A6","typ":"Bug","status":"In Progress","title":"Mail: schon fertig","body":"committet, wartet auf Push/CI (abc1234)"},
 {"id":"A7","typ":"Feature","status":"Todo","title":"Import: PST 2/3 – Mails","body":""},
 {"id":"A8","typ":"Feature","status":"Todo","title":"Import: PST 3/3 – Kontakte","body":""},
 {"id":"A9","typ":"Bug","status":"Todo","title":"Adressbuch: alter Fehler","body":"Maintainer 1.11.2026"},
 {"id":"A10","typ":"Bug","status":"Todo","title":"Chat: neuer Fehler","body":"Maintainer 15.11.2026"},
 {"id":"PVTI_f","typ":"Feature","status":"Wartet auf OK","title":"Optik: Ungelesen-Zahl","body":""}
]}
EOF
print '[{"tagName":"v3.27.0","publishedAt":"2026-11-14T07:32:00Z","isDraft":false}]' > $T/rel.json
print '[{"databaseId":1,"headSha":"671880a0000","status":"completed","conclusion":"success","event":"push","createdAt":"2026-11-16T04:00:00Z"}]' > $T/ci.json
: > $T/leer.conf
# Eigenes HOME für das Skript: jeder Schreibversuch nach ~/halo-berichte oder ~/halo-nacht landet unter $T/home und
# wird dort gesehen; fremde Schreiber im echten ~/halo-nacht (Leitstand alle 5 Min.) stören die Prüfung nicht mehr.
mkdir -p $T/home

# lauf <Jetzt> [<Ausgabe>]  (weitere Umgebung wie HALO_PAUSEN_DATEI/HALO_VOLLDAMPF_DATEI vom Aufrufer)
lauf() {
  HOME=$T/home HALO_JETZT=$1 HALO_MB_BERICHTE=$T/berichte HALO_MB_NACHT=$T/nacht HALO_MB_HANDELN=$T/nacht/handeln.log \
  HALO_MB_HANDELN_SCHREIBEN=$T/handeln-schreiben.log HALO_BNR_ZWEIFEL=${HALO_BNR_ZWEIFEL:-$T/kein-zweifel.md} HALO_ABN_FRAGEN=${HALO_ABN_FRAGEN:-$T/keine-fragen.md} HALO_ABN_REST=${HALO_ABN_REST:-$T/kein-rest.md} HALO_AUF_FRAGEN=${HALO_AUF_FRAGEN:-$T/keine-auf-fragen.md} HALO_PAUSEN_DATEI=${HALO_PAUSEN_DATEI:-$T/keine-pausen.txt} \
  HALO_VOLLDAMPF_DATEI=${HALO_VOLLDAMPF_DATEI:-$T/kein-volldampf.txt} HALO_VOLLDAMPF_BEENDET=$T/vd-beendet.txt HALO_WOCHENANKER=${HALO_WOCHENANKER:-$T/kein-anker.txt} \
  HALO_KONTINGENT_JSON=$T/kein-kontingent.json HALO_TAGESROUTINE_CONF=$T/leer.conf \
  HALO_MB_RELEASES=$T/rel.json HALO_MB_CI=$T/ci.json HALO_MB_WINDOWS=${HALO_MB_WINDOWS:-failure} HALO_MB_BOARD=$T/board.json \
  HALO_KONTINGENT_WOCHE=${HALO_KONTINGENT_WOCHE:-40} HALO_KONTINGENT_5H=5 HALO_MB_AUSGABE=$2 \
  HALO_MB_ZWEIGE_REPO=${HALO_MB_ZWEIGE_REPO:-$T/kein-repo} HALO_MB_UMBAU=${HALO_MB_UMBAU:-nein} \
    zsh $SKRIPT --trocken 2>&1
}
MO=2026-11-16T08:30:00+01:00   # Montag; Reset Di 10.11. 00:00 UTC → Soll 90 %
AUS=$(lauf $MO $T/b.md); B=$(<$T/b.md 2>/dev/null)
KF=$(sed -n '/^## Kurzfassung/,/^## Details/p' $T/b.md | grep -v '^## ' | grep -c .)
MELDUNG=(${(f)"$(print -r -- $AUS | sed -n '/Meldung zeilenweise:/,/^TROCKEN:/p' | grep '^  ')"})

pruefe "Bericht entsteht nur über HALO_MB_AUSGABE, Überschrift mit Datum" '[[ -s $T/b.md && $B == "# Bericht 16.11.2026 (Montag)"* ]]'
pruefe "Kurzfassung höchstens 10 Zeilen (hier $KF)" '(( KF > 0 && KF <= 10 ))'
pruefe "Kurzfassung: Nacht ohne Hashes, Klammern, Code" '[[ $(grep "^- \*\*Nacht:" $T/b.md) == "- **Nacht:** Kein Release – die Windows-CI scheiterte an einer Prüfung; erledigt sind 2 Einträge, 2 Rückfragen." ]]'
pruefe "Kurzfassung: Tests rot unter Windows" 'grep -q "^- \*\*Tests:\*\* Rot unter Windows" $T/b.md'
pruefe "Rückfragen als kurze Ja/Nein-Fragen (Bindestrich und nummeriert)" 'grep -qx "  1. Ja/Nein: Seitenleiste: Soll der nächste Nachtlauf das Paket erneut zusammenführen?" $T/b.md && grep -qx "  2. Ja/Nein: Today-Pane, GitHub #62: Sollen die Knöpfe dort immer nur als Symbol erscheinen?" $T/b.md'
pruefe "Kurzfassung: Kontingent in einer Zeile" '[[ $(grep -c "^- \*\*Kontingent:\*\* Woche 40 %" $T/b.md) == 1 ]]'
for s in "Nachtlauf: ausführlicher Bericht" "Morgenbrief: alle Zeilen" "Release, CI und Windows" "Aufräumen der Nacht" "Tagesroutine 15.11." "Vorschau Tagesroutine: offene Einträge in Regel-Reihenfolge"; do
  pruefe "aufklappbar: $s" 'grep -qF "<details><summary>$s</summary>" $T/b.md'
done
pruefe "jedes <details> wird geschlossen" '[[ $(grep -c "^<details>" $T/b.md) == $(grep -c "^</details>" $T/b.md) ]]'
pruefe "Nachtlauf-Bericht eingebunden, Überschriften tiefer" 'grep -qx "### Nachtlauf 2026-11-16" $T/b.md && grep -qx "#### Director-Plan" $T/b.md && grep -qF "| 1 | Seitenleiste: Kachel | fertig (8fce8a3) |" $T/b.md'
V=$(sed -n '/Vorschau Tagesroutine: offene/,/<\/details>/p' $T/b.md)
pruefe "Vorschau: schwer zuerst, dann Bugs nach Bereich (alt rückt vor), Features, Reihe zuletzt" '[[ $(print -r -- $V | grep -E "^[0-9]+\. " | cut -d"(" -f1) == $(print -l "1. Mail: Absturz beim Senden " "2. Adressbuch: alter Fehler " "3. Kalender: Termin springt " "4. Chat: neuer Fehler " "5. Kalender: Wochenansicht schöner " "6. Import: PST 2/3 – Mails ") ]]'
pruefe "Vorschau ohne Wartet auf OK, Ablauf, wartet auf Push/CI, übernächsten Reihenschritt" '! print -r -- $V | grep -qE "wartet auf Entscheidung|neue Regel|schon fertig|PST 3/3"'
pruefe "Vorschau: Hinweis unverbindlich, rote Prüfung zuerst" 'print -r -- $V | grep -q "^Unverbindlich: die erste Plan-Runde der Tagesroutine um 09:00 entscheidet" && grep -q "zuerst die rote Prüfung der Nacht; Mail: Absturz beim Senden" $T/b.md'
pruefe "iPhone: höchstens 3 Zeilen plus Hinweis auf /bericht" '(( $#MELDUNG <= 4 )) && [[ $MELDUNG[1] == "  Du musst heute: 2 Punkte" && $MELDUNG[-1] == "  Bericht in der Sitzung neon mit /bericht öffnen" ]]'
pruefe "iPhone: keine Pfade, keine Hashes, keine Lauf-Nummern" '! print -rl -- $MELDUNG | grep -qE "~/|/Users/|halo-berichte|\.md\b|\b[0-9a-f]{7,}\b"'
pruefe "Push als [handeln]" 'print -r -- $AUS | grep -q "^TROCKEN: push \[handeln\] Morgenbrief 16.11.: Du musst heute"'

pruefe "ohne Zeile „Release unter Tage“ kein Satz zum Wunsch des Directors" '! grep -q "Director wünscht" $T/b.md'
cp $T/berichte/2026-11-16-nachtlauf.md $T/nl-ohne.md
print "\n## Release\n\nKein Release.\nRelease unter Tage: Wunsch ja – die Kachel (8fce8a3) behebt einen sichtbaren Fehler für alle Nutzer." >> $T/berichte/2026-11-16-nachtlauf.md
A=$(lauf $MO $T/r.md)
pruefe "„Release unter Tage: Wunsch ja“ steht in der Nacht-Zeile, ohne Hash" 'grep -q "^- \*\*Nacht:\*\* .* Der Director wünscht ein Release heute: Die Kachel behebt einen sichtbaren Fehler für alle Nutzer. Die Tagesroutine entscheidet um 09:00.$" $T/r.md'
sed -i "" "s/Wunsch ja – die Kachel (8fce8a3) behebt/Wunsch nein: kann warten,/" $T/berichte/2026-11-16-nachtlauf.md
A=$(lauf $MO $T/r2.md)
pruefe "„Wunsch nein“ als kurzer Satz" 'grep -q "Der Director wünscht kein Release am Tag: Kann warten, einen sichtbaren Fehler" $T/r2.md'
cp $T/nl-ohne.md $T/berichte/2026-11-16-nachtlauf.md

# Pause und Volldampf aus Attrappen
print "tagesroutine 2026-11-16T14:00+01:00 Test" > $T/pausen.txt
A=$(HALO_PAUSEN_DATEI=$T/pausen.txt lauf $MO $T/p.md)
pruefe "pausen.txt: Tagesroutine pausiert bis …" 'grep -q "Tagesroutine heute (Vorschau, unverbindlich):\*\* Tagesroutine pausiert bis 2026-11-16T14:00+01:00" $T/p.md && grep -q "^- Pause: bis 2026-11-16T14:00+01:00 – Test" $T/p.md'
print "volldampf 2026-11-16T01:00+01:00 2026-11-17T01:00+01:00 Test" > $T/vd.txt
A=$(HALO_VOLLDAMPF_DATEI=$T/vd.txt HALO_KONTINGENT_WOCHE=95 lauf $MO $T/v.md)
pruefe "volldampf.txt aktiv: Volldampf statt Sparmodus/Stopp" 'grep -q "Tagesroutine heute.*Volldampf (ohne Sparmodus)" $T/v.md && grep -q "^- Volldampf: Volldampf aktiv" $T/v.md'
A=$(HALO_KONTINGENT_WOCHE=95 lauf 2026-11-12T08:30:00+01:00 $T/k.md)   # Do: Soll 33 %, also 62 Punkte darüber
pruefe "ohne Volldampf und weit über Soll: nichts Neues" 'grep -q "Tagesroutine beginnt heute nichts Neues" $T/k.md'
A=$(HALO_KONTINGENT_WOCHE=50 lauf 2026-11-12T08:30:00+01:00 $T/k1.md)   # 17 Punkte über Soll (> SPAR_MAX 10)
pruefe "Kontingentzeile: weit über Soll nennt „nichts Neues“" 'grep -q "deutlich über Soll, Tagesroutine beginnt nichts Neues" $T/k1.md'
A=$(HALO_KONTINGENT_WOCHE=38 lauf 2026-11-12T08:30:00+01:00 $T/k2.md)   # 5 Punkte über Soll: Sparmodus, nicht „nichts Neues“
pruefe "Kontingentzeile: wenig über Soll nennt den Sparmodus, nicht „nichts Neues“" 'grep -q "über Soll, Tagesroutine im Sparmodus" $T/k2.md && ! grep -q "beginnt nichts Neues" $T/k2.md'
pruefe "Kontingentzeile im Volldampf: kein „nichts Neues“" '! grep -q "Tagesroutine beginnt nichts Neues" $T/v.md'

# Wochenende ohne Auffälligkeit: Bericht ja, Meldung nein; Trockenlauf ohne Ausgabe schreibt keinen Bericht
mv $T/berichte/2026-11-16-nachtlauf.md $T/nl.md
sed -E '/^## Rückfragen/,/^## Ende/{/^(- |2\.)/d;}' $T/nl.md | sed 's/, 2 Rückfragen//' > $T/berichte/2026-11-15-nachtlauf.md
A=$(HALO_MB_WINDOWS=success lauf 2026-11-15T08:30:00+01:00 $T/w.md)
pruefe "Sonntag ohne Auffälligkeit: Bericht geschrieben, keine Meldung" '[[ -s $T/w.md ]] && print -r -- $A | grep -q "Bericht ja, keine Meldung" && ! print -r -- $A | grep -q "^TROCKEN: push"'
pruefe "Sonntag: Heute von dir nichts nötig, Tests grün" 'grep -q "^- \*\*Heute von dir:\*\* nichts nötig." $T/w.md && grep -q "^- \*\*Tests:\*\* alles grün." $T/w.md'
A=$(lauf $MO "")
# Board nach Release (tests/board-nach-release.zsh): Zweifelsfälle seit dem letzten Brief als Info-Zeile, ältere nicht
print -l -- "- 2026-11-10 14:05 | v3.26.0 | PVTI_alt | Alt | Teil-Fix" "- 2026-11-15 21:10 | v3.27.1 | PVTI_neu | Neu | Status Todo trotz Commit im Release" > $T/zweifel.md
HALO_BNR_ZWEIFEL=$T/zweifel.md lauf $MO $T/z.md >/dev/null
pruefe "Board nach Release: nur neue Zweifelsfälle gezählt" 'grep -q "Board nach Release: 1 Einträge nicht automatisch geschlossen" $T/z.md && ! grep -q "Board nach Release" $T/b.md'
print -l -- "- 2026-11-15 21:10 | v3.27.1 | PVTI_neu | Neu | Status Todo trotz Commit im Release" "- 2026-11-15 21:20 | v3.27.1 | PVTI_a | Optik: Seitenleiste mit sehr langem Titel | Abnahme überfällig, seit 2026-11-05" > $T/zweifel.md
HALO_BNR_ZWEIFEL=$T/zweifel.md lauf $MO $T/z.md >/dev/null
pruefe "Abnahme überfällig: eigener Satz, nicht in der Zweifel-Zahl" 'grep -q "Board nach Release: 1 Einträge nicht automatisch geschlossen" $T/z.md && grep -q "Abnahme überfällig: Optik: Seitenleiste mit sehr langem Titel, seit 2026-11-05" $T/z.md'
# Automatische Abnahme (tests/abnahme-nach-release.zsh): Geschmacksfragen seit dem letzten Brief als [handeln], ältere nicht
print -l -- "- 2026-11-10 14:05 | v3.26.0 | PVTI_alt | Optik: alt | Alte Frage?" "- 2026-11-15 21:30 | v3.27.1 | PVTI_f | Optik: Ungelesen-Zahl | Soll das Grau so blass bleiben wie in der Vorlage?" > $T/fragen.md
HALO_ABN_FRAGEN=$T/fragen.md lauf $MO $T/f.md >/dev/null
pruefe "Abnahme: Frage an den Maintainer im Brief, ältere nicht" 'grep -q "Abnahme, deine Entscheidung: Optik: Ungelesen-Zahl: Soll das Grau so blass bleiben" $T/f.md && ! grep -q "Alte Frage" $T/f.md'
# Abnahme-Urteil „rest“ (tests/abnahme-nach-release.zsh, 2.12.2026): „teilweise fertig, Rest: …“ als Info, kein Fehler,
# kein [handeln]; ältere Zeilen nicht
print -l -- "- 2026-11-10 14:05 | v3.26.0 | PVTI_ra | Optik: alt | Alter Rest" "- 2026-11-15 21:35 | v3.27.1 | PVTI_rn | Optik: Leiste | Store-Text, kein Design (comms)" > $T/rest.md
HALO_ABN_REST=$T/rest.md lauf $MO $T/r.md >/dev/null
pruefe "Abnahme-Rest: „teilweise fertig, Rest: …“ im Brief, ältere nicht, kein Fehler" 'grep -q "Optik: Leiste: teilweise fertig, Rest: Store-Text, kein Design (comms)" $T/r.md && ! grep -q "Alter Rest" $T/r.md && ! grep -q "Mangel.*Optik: Leiste\|handeln.*Optik: Leiste" $T/r.md'
# Aufräumen nach dem Release (tests/aufraeumen-nach-release.zsh): gleiches Format, eigene Datei
print -l -- "- 2026-11-10 14:05 | v3.26.0 | #9 | Alt | Alte Aufräumfrage?" "- 2026-11-15 21:40 | v3.27.1 | #66 | Wunsch Chat-Ansicht | Soll das Issue trotz offener Einzelpunkte geschlossen werden?" > $T/auf-fragen.md
HALO_AUF_FRAGEN=$T/auf-fragen.md lauf $MO $T/af.md >/dev/null
pruefe "Aufräumen: Frage an den Maintainer im Brief, ältere nicht" 'grep -q "Aufräumen, deine Entscheidung: Wunsch Chat-Ansicht: Soll das Issue trotz" $T/af.md && ! grep -q "Alte Aufräumfrage" $T/af.md'
# Überfällige Entscheidungen (Board-Eintrag „Ablauf: Alter der Einträge wirksam machen …“, 20.11.2026): Notiz
# „Entscheidung fehlt seit …“ bzw. „Wartet auf OK“ über 7 Tage; statusSeit vor dem Datum einer Rückfrage-Notiz
cp $T/board.json $T/board-normal.json
cat > $T/board.json <<'EOF'
{"items":[
 {"id":"U1","typ":"Feature","status":"Todo","title":"Mail: Zusage offen","body":"Text\n\nEntscheidung fehlt seit 2026-11-01: Soll der Knopf links stehen?"},
 {"id":"U2","typ":"Feature","status":"Todo","title":"Mail: frisch übersprungen","body":"Entscheidung fehlt seit 2026-11-12: Noch nicht alt?"},
 {"id":"U3","typ":"Bug","status":"Wartet auf OK","title":"Kalender: wartet lange","body":"Rückfrage Director 2026-11-05: Welche Farbe?"},
 {"id":"U4","typ":"Bug","status":"Wartet auf OK","title":"Kalender: Status erst neu","body":"Rückfrage Director 2026-11-01: Alte Frage?","statusSeit":"2026-11-14T10:00:00Z"},
 {"id":"U5","typ":"Bug","status":"Wartet auf OK","title":"Adressbuch: ohne Datum","body":"nichts"},
 {"id":"U6","typ":"Feature","status":"Todo","title":"Chat: genau 7 Tage","body":"Entscheidung fehlt seit 9.11.2026: Grenzfall?"},
 {"id":"U7","typ":"Feature","status":"Done","title":"Mail: erledigt","body":"Entscheidung fehlt seit 2026-10-01: egal"},
 {"id":"U8","typ":"Bug","status":"Todo","title":"Chat: altes Anlagedatum","body":"Maintainer 15.11.2026","createdAt":"2026-10-20T10:00:00Z"},
 {"id":"U9","typ":"Bug","status":"Todo","title":"Chat: Abfrage nur im Text","body":"Maintainer 1.11.2026"},
 {"id":"U10","typ":"Feature","status":"Wartet auf OK","title":"Ablauf: bewusst wartend","body":"Rückfrage Director 2026-11-01: Frage?\n\nWartet bewusst bis 6.12.2026 (Maintainer 21.11.2026: „empfehlung folgen“)"}
]}
EOF
lauf $MO $T/u.md >/dev/null
U=$(sed -n '/<summary>Überfällig: Entscheidungen über 7 Tage offen</,/<\/details>/p' $T/u.md)
pruefe "Überfällig: Notiz und Wartet auf OK über 7 Tage, älteste zuerst, mit Frage" '[[ $(print -r -- $U | grep "^- ") == $(print -l -- "- Mail: Zusage offen – 15 Tage – Soll der Knopf links stehen?" "- Kalender: wartet lange – 11 Tage – Welche Farbe?") ]]'
pruefe "Überfällig: nicht bis 7 Tage, nicht ohne Datum, statusSeit zählt, Done nicht" '! print -r -- $U | grep -qE "frisch|Status erst neu|ohne Datum|genau 7 Tage|erledigt"'
pruefe "Überfällig: „Wartet bewusst bis …“ wird nicht gezählt" '! print -r -- $U | grep -q "bewusst wartend"'
pruefe "Überfällig: eine Zeile „Zu tun“ in der Kurzfassung" 'grep -q "Zu tun: 2 Entscheidungen seit über 7 Tagen offen, siehe Details „Überfällig“" $T/u.md'
pruefe "Vorschau: Alter aus createdAt vor dem Text, Zuschlag mit Deckel; ohne createdAt das Datum im Text" 'grep -qE "^[0-9]+\. Chat: altes Anlagedatum \(Chat, 27 Tage offen, \+1\.5, Bug\)$" $T/u.md && grep -qE "^[0-9]+\. Chat: Abfrage nur im Text \(Chat, 15 Tage offen, \+1, Bug\)$" $T/u.md'
pruefe "Vorschau: älterer Chat-Bug vor jüngerem (Zuschlag 1,5 gegen 1, trotz Titel-Reihenfolge)" '(( $(grep -n "Chat: altes Anlagedatum" $T/u.md | tail -1 | cut -d: -f1) < $(grep -n "Chat: Abfrage nur im Text" $T/u.md | tail -1 | cut -d: -f1) ))'
pruefe "ohne Überfälliges kein Abschnitt" '! grep -q "Überfällig" $T/b.md'
mv $T/board-normal.json $T/board.json
pruefe "Trockenlauf ohne HALO_MB_AUSGABE schreibt keinen Bericht" '[[ -z $(ls $T/berichte | grep -- "-bericht") ]]'
pruefe "nichts in ~/halo-berichte oder ~/halo-nacht geschrieben (eigenes HOME des Skripts bleibt leer)" '[[ -z $(ls -A $T/home) ]]'

# bericht-html.py
cat > $T/h.md <<'EOF'
# Bericht 16.11.2026 (Montag)

## Kurzfassung

- **Nacht:** gut <script>x</script>
- **Heute von dir (1):**
  1. Ja/Nein: Frage?
- `Code` und [Link](https://example.org)

<details><summary>Technik</summary>

| a | b |
|---|---|
| 1 | 2 |

Zeile eins
Zeile zwei

</details>
EOF
python3 -I $HIER/bericht-html.py $T/h.md $T/h.html; H=$(<$T/h.html)
pruefe "HTML: Titel „Bericht <Datum>“, kein eigenes Gerüst" '[[ $H == "<title>Bericht 16.11.2026</title>"* ]] && ! grep -qiE "<!doctype|<html|<body" $T/h.html'
pruefe "HTML: Hell/Dunkel über Farbvariablen, Rand 16 px" 'grep -q "prefers-color-scheme: dark" $T/h.html && grep -qF ":root[data-theme=\"dark\"]" $T/h.html && grep -qF "max(16px, env(safe-area-inset-left, 0px))" $T/h.html'
pruefe "HTML: details/summary, Tabelle, verschachtelte Liste, Umbrüche" 'grep -qF "<details><summary>Technik</summary>" $T/h.html && grep -qF "<td>1</td><td>2</td>" $T/h.html && grep -qF "<ol><li>" $T/h.html && grep -qF "Zeile eins<br>" $T/h.html && [[ $(grep -c "<details>" $T/h.html) == $(grep -c "</details>" $T/h.html) ]]'
pruefe "HTML: Text maskiert, Code, Fett, Link" 'grep -qF "gut &lt;script&gt;x&lt;/script&gt;" $T/h.html && grep -qF "<code>Code</code>" $T/h.html && grep -qF "<strong>Nacht:</strong>" $T/h.html && grep -qF "<a href=\"https://example.org\">Link</a>" $T/h.html'
pruefe "HTML: Probe-Bericht wohlgeformt" 'python3 -I $HIER/bericht-html.py $T/b.md | python3 -I -c "
import sys, html.parser
class P(html.parser.HTMLParser):
    st = []; f = 0
    def handle_starttag(s, t, a):
        if t not in (\"br\", \"meta\"): s.st.append(t)
    def handle_endtag(s, t):
        if s.st and s.st[-1] == t: s.st.pop()
        else: s.f += 1
p = P(); p.feed(sys.stdin.read()); sys.exit(1 if p.st or p.f else 0)"'
# Zwischen-Releases und Urteile des Directors (21.11.2026): Zeile in den Briefzeilen, Notfall-Hinweis als Punkt für den Maintainer
cat > $T/zu.txt <<'EOF2'
2026-11-15 12:00:00 | abcdef123456 | pruef/a | schatten | ja | abcdef1 | 1 | Absturz beim Öffnen behoben. | wortliste ja | quelle director | schlüssel 111111111111
2026-11-15 13:00:00 | bcdef1234567 | pruef/b | schatten | nein | - | - | Nur ein kleiner Fix. | wortliste nein | quelle director | schlüssel 222222222222
2026-11-15 13:00:01 | bcdef1234567 | pruef/b | schatten | notfall-hinweis | - | - | Senden scheitert für alle. | wortliste nein | quelle director | schlüssel 222222222222
2026-11-10 13:00:00 | cdef12345678 | pruef/c | schatten | nein | - | - | Alt, vor dem letzten Brief. | wortliste nein | quelle director | schlüssel 333333333333
EOF2
print -r -- "2026-11-15 14:00:00 | 3.28.0 | abcdef1 | pruef/a | veröffentlicht | - | - | Wiederholung nein" > $T/ze.txt
HALO_MB_ZURTEIL=$T/zu.txt HALO_MB_ZERGEBNIS=$T/ze.txt lauf $MO $T/z.md >/dev/null
pruefe "Zwischen-Releases: Zahl, Urteile des Directors mit Modus und Satz der ja-Urteile (nur seit dem letzten Brief)" \
  'grep -qx "\- Zwischen-Releases: 1 veröffentlicht; Director (schatten): 1 ja, 1 nein, 0 Ausfall; ja: Absturz beim Öffnen behoben." $T/z.md'
pruefe "Notfall-Hinweis des Directors als Punkt für den Maintainer" 'grep -q "Zu tun: Möglicher Notfall laut Director: Senden scheitert für alle. Ein Notfall-Release verordnest nur du" $T/z.md'
pruefe "ohne Urteile und Zwischen-Releases keine Zeile" '! grep -q "Zwischen-Releases:" $T/b.md'
# Soll nach dem freien Reset (Maintainer 23.11.2026: immer ab Di 01:00): Anker Fr 20.11. 10:00, Brief Sa 21.11. 08:30 →
# 103,5 / 168 h = 61,6 %
print -r -- "anker 2026-11-20T10:00+01:00 98 2" > $T/anker.txt
A=$(HALO_WOCHENANKER=$T/anker.txt HALO_KONTINGENT_WOCHE=20 lauf 2026-11-21T08:30:00+01:00 $T/anker.md)
pruefe "Morgenbrief nach freiem Reset: Soll weiter ab Di 01:00, kein „Soll bis nächster Reset“" 'grep -q "Kontingent: Woche 20 % (Soll 61.6 %, -41.6)" $T/anker.md && ! grep -q "Soll bis nächster Reset" $T/anker.md'
A=$(HALO_WOCHENANKER=$T/anker.txt HALO_KONTINGENT_WOCHE=20 lauf 2026-11-24T08:30:00+01:00 $T/anker2.md)
pruefe "Morgenbrief nach dem automatischen Reset: Anker verfallen, 168-h-Kurve" 'grep -q "Kontingent: Woche 20 % (Soll 4.5 %" $T/anker2.md'
# Ohne Locale (LaunchAgent, Python liest Umgebung als ASCII): Sonderzeichen „ä“, „–“, „…“ im Bericht dürfen nicht an UTF-8 scheitern
# (Fehler vom 24.11.2026: UnicodeEncodeError, Brief leer). Mit /usr/bin/python3 und mit dem PATH-Python.
LC_ALL=C LANG=C LC_CTYPE=C lauf $MO $T/c.md >/dev/null
pruefe "Ohne Locale: Bericht mit „ä“, „–“, „…“ wird geschrieben" 'grep -q "schöner" $T/c.md && grep -q "–" $T/c.md'
PATH=/usr/bin:/bin LC_ALL=C LANG=C lauf $MO $T/c2.md >/dev/null
pruefe "Ohne Locale mit /usr/bin/python3: Bericht mit Sonderzeichen wird geschrieben" 'grep -q "schöner" $T/c2.md && grep -q "–" $T/c2.md'
pruefe "Skript legt UTF-8 fest (zsh schneidet sonst mitten durch „ä“) und schreibt den Bericht tolerant" 'grep -q "^export LC_ALL=en_US.UTF-8" $SKRIPT && grep -q "errors=\"replace\") as f: f.write" $SKRIPT'
pruefe "kürzen nach Zeichen statt Bytes unter LC_ALL=en_US.UTF-8" '[[ $(env -i LC_ALL=en_US.UTF-8 zsh -c "s=äöü; print -r -- \${s[1,2]}") == äö ]]'

# Budget der Woche und Zweige außerhalb von main (Umbau-Woche P2 K4, Satz P2 des Maintainers 25.11.2026)
# Woche ab Di 10.11.: Nacht 11.11. 10 → 14 (4), Tag 12.11. 20 → 23 (3); übrige Tage ohne Zahl; Woche 40 → Rest 33
print "# Nachtlauf 2026-11-11\n\nKurz: x\n\n- Zeitbudget 01:30–06:30. Kontingent Start: Woche 10 %, 5 Std. 1 %; Ende: Woche 14 %, 5 Std. 3 %." > $T/berichte/2026-11-11-nachtlauf.md
print "# Tagesroutine 2026-11-12\n\nKurz: x\n\n## Kontingent\n\n- Anfang: Woche 20 % (Soll 19.0 %)\n- Ende: Woche 23 % (Soll 25.6 %)\n" > $T/berichte/2026-11-12-tagesroutine.md
A=$(lauf $MO $T/bu.md)
pruefe "Budget Alltag: Nacht, Tag, Sitzungen und Reserve aus budget.conf (Maintainer 8.12.2026), verbraucht aus den Berichten" 'grep -qF -- "- Budget Alltag: verbraucht/Budget: Nacht 4/42 (1 von 7 gelesen), Tag 3/21 (1 von 6 gelesen), Rest 33/36 (Sitzungen und Reserve)" $T/bu.md'
A=$(HALO_MB_UMBAU=ja lauf $MO $T/bu2.md)
pruefe "Budget Umbau-Woche: Nacht 25, Tag 50, Fable und Reserve 25" 'grep -qF -- "- Budget Umbau-Woche: verbraucht/Budget: Nacht 4/25 (1 von 7 gelesen), Tag 3/50 (1 von 6 gelesen), Rest 33/25 (Fable und Reserve)" $T/bu2.md'
print "ALLTAG_NACHT=50" > $T/budget-halb.conf
A=$(HALO_BUDGET_CONF=$T/budget-halb.conf lauf $MO $T/bu3.md)
pruefe "Budget: fehlende Schlüssel melden statt raten" 'grep -qF -- "- Budget: verbraucht/Budget nicht lesbar (Schlüssel fehlen in budget.conf)" $T/bu3.md'
rm -f $T/berichte/2026-11-11-nachtlauf.md $T/berichte/2026-11-12-tagesroutine.md
pruefe "budget.conf: Werte der Entscheidungen (Umbau 25/50/10/15, Alltag 42/21/35/1 seit 8.12.2026)" '[[ $(grep -E "^(UMBAU|ALLTAG)_" $HIER/budget.conf | tr "\n" " ") == "UMBAU_NACHT=25 UMBAU_TAG=50 UMBAU_FABLE=10 UMBAU_RESERVE=15 ALLTAG_NACHT=42 ALLTAG_TAG=21 ALLTAG_FABLE=0 ALLTAG_SITZUNGEN=35 ALLTAG_RESERVE=1 " ]]'
# Zweige: Probe-Repo mit origin/main; gezählt nur pruef/a (eigene Änderung) und pruef/rot-k2 (Verursacher plus
# Fix-Commit), nicht pruef/b (Änderung schon in main, per cherry-pick), pruef/diag-x (Diagnose), pruef/leer (ohne
# eigenen Commit), pruef/alt (letzter Commit 10 Tage alt), pruef/rot-k1 (Verursacher, Reverts und Diagnose,
# kein Fix)
Z=$T/zrepo; git init -q -b main $Z
g() { git -C $Z -c user.name=t -c user.email=t@t "$@" }
ALT=$(( $(date +%s) - 10 * 86400 ))
print a > $Z/a; GIT_AUTHOR_DATE="@$ALT" GIT_COMMITTER_DATE="@$ALT" g add a; GIT_AUTHOR_DATE="@$ALT" GIT_COMMITTER_DATE="@$ALT" g commit -qm a
g checkout -q -b pruef/alt; print o > $Z/o; g add o; GIT_AUTHOR_DATE="@$ALT" GIT_COMMITTER_DATE="@$ALT" g commit -qm alt
g branch pruef/leer main; g checkout -q -b pruef/a main; print b > $Z/b; g add b; g commit -qm b
g checkout -q -b pruef/b main; print c > $Z/c; g add c; g commit -qm c
g checkout -q -b pruef/diag-x main; print d > $Z/d; g add d; g commit -qm d
g checkout -q -b verursacher main; print e > $Z/e; g add e; g commit -qm verursacher
g checkout -q -b pruef/rot-k1 main; g cherry-pick -x verursacher >/dev/null; g revert --no-edit HEAD >/dev/null
g revert --no-edit HEAD >/dev/null; print g > $Z/g; g add g; g commit -qm "Tests: Diagnose k1 (nur Prüfzweig)"
g checkout -q -b pruef/rot-k2 main; g cherry-pick -x verursacher >/dev/null; print f > $Z/e; g commit -qam fix
g checkout -q main; g branch -q -D verursacher; g cherry-pick pruef/b >/dev/null; g update-ref refs/remotes/origin/main main
A=$(HALO_MB_ZWEIGE_REPO=$Z lauf $MO $T/zw.md)
ZW=$(grep -- "^- fertig, nicht in main:" $T/zw.md)
pruefe "fertig, nicht in main: nur junge Zweige mit eigener Änderung (Patch-Vergleich), ohne Diagnose" '[[ $ZW == "- fertig, nicht in main: 2 Zweige mit Commit in den letzten 7 Tagen: "* && $ZW == *pruef/a* ]] && ! print -r -- $ZW | grep -qE "pruef/(b|leer|diag-x)"'
pruefe "fertig, nicht in main: älter als 7 Tage nicht gezählt" '[[ $ZW != *pruef/alt* ]]'
pruefe "fertig, nicht in main: pruef/rot-* nur mit Fix-Commit (Cherry-pick, Revert, Diagnose zählen nicht)" '[[ $ZW == *pruef/rot-k2* && $ZW != *pruef/rot-k1* ]]'
pruefe "ohne origin/main: nicht gezählt" 'grep -qF -- "- fertig, nicht in main: nicht gezählt (kein origin/main)" $T/b.md'

# Termine von gestern (Tagesliste Stufe 1, Maintainer 1.12.2026): offene Termine seit dem Tag des letzten Briefs bis
# gestern als Briefzeile; keine eigene Meldung, kein [handeln]-Grund; ohne Datei oder ohne offene Termine keine Zeile
A0=$(lauf $MO $T/te-ohne.md)
pruefe "ohne termine.txt keine Zeile „Termine von gestern“" '! grep -q "Termine von gestern" $T/b.md $T/te-ohne.md'
M0=(${(f)"$(print -r -- $A0 | sed -n '/Meldung zeilenweise:/,/^TROCKEN:/p' | grep '^  ')"})
TB=$'\t'
printf '%s\n' "# Kopf" \
  "2026-11-12T22:00+01:00${TB}neon${TB}Älter als der letzte Brief${TB}Plan${TB}offen" \
  "2026-11-13T22:00+01:00${TB}neon${TB}Übergabe-Datei schreiben${TB}Fable-Plan Posten 9${TB}offen" \
  "2026-11-15T21:00+00:00${TB}director${TB}Messpunkt Kontingent${TB}Plan${TB}offen" \
  "2026-11-15T10:00+01:00${TB}comms${TB}Schon erledigt${TB}Plan${TB}erledigt 10:05" \
  "2026-11-15T11:00+01:00${TB}comms${TB}Gestrichen${TB}Plan${TB}entfällt abgesagt" \
  "2026-11-16T07:00+01:00${TB}neon${TB}Heute früh${TB}Plan${TB}offen" > $T/nacht/termine.txt
A=$(lauf $MO $T/te.md)
pruefe "Termine: Zeile mit Zahl und Kurztext der offenen seit Fr bis So, ohne erledigte, ältere, heutige" 'grep -qxF -- "- Termine von gestern offen: 2 – 13.11. 22:00 neon: Übergabe-Datei schreiben; 15.11. 22:00 director: Messpunkt Kontingent" $T/te.md'
MT=(${(f)"$(print -r -- $A | sed -n '/Meldung zeilenweise:/,/^TROCKEN:/p' | grep '^  ')"})
pruefe "Termine: keine eigene iPhone-Meldung, Meldung wie ohne Termine" '(( $#MT )) && [[ ${(j:|:)MT} == ${(j:|:)M0} ]] && ! print -r -- $A | grep -q "Termine"'
pruefe "Termine: kein Punkt „Heute von dir“ dazu" '[[ $(grep "^- \*\*Heute von dir" $T/te.md) == $(grep "^- \*\*Heute von dir" $T/te-ohne.md) ]]'
A=$(HALO_MB_WINDOWS=success lauf 2026-11-15T08:30:00+01:00 $T/te1.md)
pruefe "Termine: Sonntag nur Samstag, offene Termine allein machen kein [handeln] (keine Meldung)" '! grep -q "Termine von gestern" $T/te1.md && print -r -- $A | grep -q "Bericht ja, keine Meldung"'
print -r -- "2026-11-14T09:00+01:00${TB}neon${TB}Samstag offen${TB}Plan${TB}offen" >> $T/nacht/termine.txt
A=$(HALO_MB_WINDOWS=success lauf 2026-11-15T08:30:00+01:00 $T/te2.md)
pruefe "Termine: Sonntag mit offenem Samstag-Termin: Zeile, trotzdem keine Meldung" 'grep -qxF -- "- Termine von gestern offen: 1 – 14.11. 09:00 neon: Samstag offen" $T/te2.md && print -r -- $A | grep -q "Bericht ja, keine Meldung"'
rm -f $T/nacht/termine.txt
# Schon entschiedene Fragen fallen weg (Bericht orga 2.12.2026, Vorschlag (a)–(c); Freigabe des Maintainers 2.12.2026:
# „ja neon darf den morgenbrief heute schon korrigieren“). Sonntag 15.11.: seit Sa 14.11. 08:30, Nacht ohne Rückfragen.
SO=2026-11-15T08:30:00+01:00
cp $T/board.json $T/board-normal.json
cat > $T/board.json <<'EOF'
{"items":[
 {"id":"PVTI_e1","typ":"Bug","status":"Todo","title":"Mail: Frage beantwortet","body":"Text\n\nRückfrage Designer 2026-11-14: A oder B?\n\nEntscheidung director 14.11.2026 abends, Halt aufgehoben: A."},
 {"id":"PVTI_e2","typ":"Bug","status":"Todo","title":"Mail: nur Entscheidung fehlt","body":"Entscheidung fehlt seit 2026-11-14: Soll X so bleiben?"},
 {"id":"PVTI_e3","typ":"Bug","status":"Todo","title":"Mail: neue Frage von Fable","body":"Entscheidung fehlt seit 2026-11-14: Soll Y so bleiben?\n\nEntscheidung Fable 14.11.2026: Vorschlag B, passt das?"},
 {"id":"PVTI_e4","typ":"Bug","status":"Todo","title":"Kalender: wartet bewusst","body":"Entscheidung fehlt seit 2026-11-14: Noch da?\n\nMaintainer 14.11.2026: nicht aufgefallen; Wartet bewusst bis 2026-11-20, dann erneut fragen."},
 {"id":"PVTI_e5","typ":"Bug","status":"Todo","title":"Kalender: wartet abgelaufen","body":"Entscheidung fehlt seit 2026-11-12: Noch da?\n\nWartet bewusst bis 2026-11-14"},
 {"id":"PVTI_r4","typ":"Feature","status":"Todo","title":"Seitenleiste 4/5: Kacheln","body":"Rückfrage Designer 2026-11-14: Kacheln rund oder eckig?\n\nDesigner 14.11.2026, Antwort auf die Rückfrage vom 14.11.: rund."},
 {"id":"PVTI_r5","typ":"Feature","status":"Todo","title":"Seitenleiste 5/5: Schein","body":"Rückfrage Designer 2026-11-14: Soll der Schein so bleiben?"},
 {"id":"PVTI_e7","typ":"Bug","status":"Todo","title":"Adressbuch: alt beantwortet","body":"Entscheidung fehlt seit 2026-11-01: Welche Reihenfolge?\n\nEntscheidung director 3.11.2026: so machen."},
 {"id":"PVTI_e8","typ":"Bug","status":"Wartet auf OK","title":"Adressbuch: alt wartet abgelaufen","body":"Rückfrage Director 2026-11-01: Welche Farbe?\n\nWartet bewusst bis 2026-11-10"}
]}
EOF
cp $T/board.json $T/board-e.json
print -l -- "- 2026-11-14 20:00 | v3.27.1 | PVTI_e1 | Mail: Frage beantwortet | A oder B?" \
  "- 2026-11-14 20:00 | v3.27.1 | PVTI_e2 | Mail: nur Entscheidung fehlt | Soll X so bleiben?" \
  "- 2026-11-14 20:00 | v3.27.1 | PVTI_e3 | Mail: neue Frage von Fable | Soll Y so bleiben?" \
  "- 2026-11-14 20:00 | v3.27.1 | PVTI_e4 | Kalender: wartet bewusst | Noch da?" > $T/fr-e.md
print -l -- "- 2026-11-14 20:00 | v3.27.1 | PVTI_e5 | Kalender: wartet abgelaufen | Noch da, abgelaufen?" \
  "- 2026-11-14 20:00 | v3.27.1 | PVTI_e6 | Mail: nicht mehr auf der Liste | Schließen?" > $T/af-e.md
print -l -- "2026-11-14 20:00:00 tagesroutine Designfrage „Seitenleiste 5/5: Schein“: Soll der Schein so bleiben?" \
  "2026-11-14 20:01:00 tagesroutine Designfrage „Seitenleiste 4/5: Kacheln“: Kacheln rund oder eckig?" > $T/nacht/handeln.log
A=$(HALO_ABN_FRAGEN=$T/fr-e.md HALO_AUF_FRAGEN=$T/af-e.md HALO_MB_WINDOWS=success lauf $SO $T/e.md)
EA=$(sed -n '/<summary>Morgenbrief: alle Zeilen</,/<\/details>/p' $T/e.md)
EE=$(sed -n '/<summary>Schon entschieden, nicht mehr gefragt</,/<\/details>/p' $T/e.md)
EU=$(sed -n '/<summary>Überfällig: Entscheidungen über 7 Tage offen</,/<\/details>/p' $T/e.md)
pruefe "Entschieden: Antwort „Entscheidung director … Halt aufgehoben“ unter der Frage – Frage entfällt" '! print -r -- $EA | grep -q "Frage beantwortet" && print -r -- $EE | grep -q "Frage beantwortet"'
pruefe "Entschieden: nur „Entscheidung fehlt seit …“ – Frage bleibt" 'print -r -- $EA | grep -q "nur Entscheidung fehlt" && ! print -r -- $EE | grep -q "nur Entscheidung fehlt"'
pruefe "Entschieden: „Entscheidung Fable …?“ (neue Frage) unter der Frage – Frage bleibt" 'print -r -- $EA | grep -q "neue Frage von Fable" && ! print -r -- $EE | grep -q "neue Frage von Fable"'
pruefe "Entschieden: „Wartet bewusst bis“ in der Zukunft entfällt, abgelaufen bleibt" '! print -r -- $EA | grep -q "wartet bewusst" && print -r -- $EE | grep -q "wartet bewusst" && print -r -- $EA | grep -q "wartet abgelaufen"'
pruefe "Entschieden: Eintrag nicht mehr auf der Liste – Frage entfällt" '! print -r -- $EA | grep -q "nicht mehr auf der Liste" && print -r -- $EE | grep -q "nicht mehr auf der Liste"'
pruefe "Entschieden: Reihe 4/5 beantwortet entfällt, Frage zu 5/5 bleibt (Titel genau gleich)" '! print -r -- $EA | grep -q "4/5" && print -r -- $EE | grep -q "Seitenleiste 4/5" && print -r -- $EA | grep -q "Seitenleiste 5/5"'
pruefe "Entschieden: Kurzfassung ohne Kennung" '[[ -s $T/e.md ]] && ! sed -n "/^## Kurzfassung/,/^## Details/p" $T/e.md | grep -q PVTI_'
pruefe "Überfällig: beantwortete Entscheidung nicht gezählt, abgelaufenes „Wartet bewusst“ zählt" '! print -r -- $EU | grep -q "alt beantwortet" && print -r -- $EU | grep -q "alt wartet abgelaufen"'
print "kaputt" > $T/board.json
A=$(HALO_ABN_FRAGEN=$T/fr-e.md HALO_AUF_FRAGEN=$T/af-e.md HALO_MB_WINDOWS=success lauf $SO $T/e2.md)
EA2=$(sed -n '/<summary>Morgenbrief: alle Zeilen</,/<\/details>/p' $T/e2.md)
pruefe "Board nicht lesbar: alle Fragen bleiben, Hinweis „nicht geprüft“" '[[ $(print -r -- $EA2 | grep -cE "Frage beantwortet|wartet bewusst|nicht mehr auf der Liste|Seitenleiste 4/5|Seitenleiste 5/5") == 5 ]] && grep -q "Fragen gegen die Aufgabenliste: nicht geprüft" $T/e2.md && ! grep -q "Schon entschieden" $T/e2.md'
# Kennung aus der Tagesroutine (Maintainer über director 2.12.2026: „ja ich folge deiner empfehlung“): Designfrage mit
# Kennung „Designfrage: <Kennung> <Titel>: <Frage>“, Sammelzeile mit allen Kennungen; ohne Kennung wie bisher
cp $T/board-e.json $T/board.json
print -l -- "2026-11-14 20:00:00 tagesroutine Designfrage: PVTI_e1 Mail: Frage beantwortet: A oder B?" \
  "2026-11-14 20:01:00 tagesroutine Designfrage: PVTI_e2 Mail: nur Entscheidung fehlt: Soll X so bleiben?" \
  "2026-11-14 20:02:00 tagesroutine Tagesroutine 2026-11-14: 2 Einträge brauchen eine Entscheidung (PVTI_e1, PVTI_e2) – Bericht ~/halo-berichte/2026-11-14-tagesroutine.md" \
  "2026-11-14 20:03:00 tagesroutine Tagesroutine 2026-11-14: 4 Einträge brauchen eine Entscheidung (PVTI_e1, PVTI_e6) – Bericht ~/halo-berichte/2026-11-14-tagesroutine.md" \
  "2026-11-14 20:04:00 tagesroutine Tagesroutine 2026-11-14: 3 Einträge brauchen eine Entscheidung – Bericht ~/halo-berichte/2026-11-14-tagesroutine.md" \
  "2026-11-14 20:05:00 tagesroutine Tagesroutine 2026-11-14: 5 Einträge brauchen eine Entscheidung (PVTI_e1, PVTI_e6, +3 ohne Kennung) – Bericht ~/halo-berichte/2026-11-14-tagesroutine.md" > $T/nacht/handeln.log
A=$(HALO_MB_WINDOWS=success lauf $SO $T/k.md)
KA=$(sed -n '/<summary>Morgenbrief: alle Zeilen</,/<\/details>/p' $T/k.md)
KE=$(sed -n '/<summary>Schon entschieden, nicht mehr gefragt</,/<\/details>/p' $T/k.md)
pruefe "Kennung: Designfrage mit Kennung, beantwortet – entfällt; offen – bleibt" '! print -r -- $KA | grep -q "Frage beantwortet" && print -r -- $KE | grep -q "Frage beantwortet" && print -r -- $KA | grep -q "nur Entscheidung fehlt"'
pruefe "Kennung: Sammelzeile bleibt, solange einer ihrer Einträge offen ist" 'print -r -- $KA | grep -q "2 Einträge brauchen eine Entscheidung" && ! print -r -- $KE | grep -q "2 Einträge"'
pruefe "Kennung: Sammelzeile entfällt, wenn alle ihre Einträge entschieden sind" '! print -r -- $KA | grep -q "4 Einträge" && print -r -- $KE | grep -q "4 Einträge"'
pruefe "Kennung: Sammelzeile ohne Kennung bleibt wie bisher" 'print -r -- $KA | grep -q "3 Einträge brauchen eine Entscheidung" && ! print -r -- $KE | grep -q "3 Einträge"'
pruefe "Kennung: Sammelzeile mit „+k ohne Kennung“ bleibt, auch wenn alle genannten Kennungen entschieden sind" 'print -r -- $KA | grep -q "5 Einträge brauchen eine Entscheidung" && ! print -r -- $KE | grep -q "5 Einträge"'
pruefe "Kennung: Kurzfassung ohne Kennung" '[[ -s $T/k.md ]] && ! sed -n "/^## Kurzfassung/,/^## Details/p" $T/k.md | grep -q PVTI_'
# nur entfallene Fragen (e1 beantwortet, e4 wartet bewusst): keine Meldung „handeln“
cp $T/board-e.json $T/board.json; rm -f $T/nacht/handeln.log
print -l -- "- 2026-11-14 20:00 | v3.27.1 | PVTI_e1 | Mail: Frage beantwortet | A oder B?" \
  "- 2026-11-14 20:00 | v3.27.1 | PVTI_e4 | Kalender: wartet bewusst | Noch da?" > $T/fr-nur.md
A=$(HALO_ABN_FRAGEN=$T/fr-nur.md HALO_MB_WINDOWS=success lauf $SO $T/e3.md)
pruefe "Nur entfallene Fragen: iPhone-Meldung nicht „handeln“ (Sonntag: keine Meldung)" 'print -r -- $A | grep -q "Art \[info\]" && ! print -r -- $A | grep -q "^TROCKEN: push" && grep -q "Schon entschieden, nicht mehr gefragt" $T/e3.md'
# Antwortformen „Maintainer: … (<Datum>)“ und „Designer <Datum>: Frage … entschieden“; Abnahme-Fragen ohne Fragezeile:
# die letzte Zeile mit „auf main seit“ oder „wartet auf Abnahme“ zählt als Fragezeile (director 3.12.2026, nachgebildet
# nach zwei echten Einträgen vom 2.12.2026: Import-Assistent mit „Maintainer: ja, 14 px (…)“, Kanten ohne Fragezeile)
cat > $T/board.json <<'EOF'
{"items":[
 {"id":"PVTI_m1","typ":"Feature","status":"Todo","title":"Import: Assistent im neuen Stil","body":"Soll: wie Vorlage\n\nAbnahme v3.27.0: Mängel behoben, wartet auf Abnahme (Zeile Zusammenfassung 40 px vom Rand)\n\nMaintainer: ja, 14 px (14.11.2026, über director)"},
 {"id":"PVTI_m2","typ":"Feature","status":"Todo","title":"Fenster: Kanten mit Schatten","body":"Fassung 2\n\nauf main seit 14.11.2026 (abc1234), Release v3.27.0\n\nDesigner 14.11.2026: Frage zum Schatten der Leiste entschieden, bleibt wie im Release."},
 {"id":"PVTI_m3","typ":"Feature","status":"Todo","title":"Fenster: Abnahme ohne Antwort","body":"Designer 13.11.2026: Frage zur Farbe entschieden, grau.\n\nauf main seit 14.11.2026 (abc1234), wartet auf Abnahme"},
 {"id":"PVTI_m4","typ":"Bug","status":"Todo","title":"Mail: Rückfrage mit Maintainer-Antwort","body":"Rückfrage neon 2026-11-14: Tritt es noch auf?\n\nMaintainer: nein, seit v3.27.0 weg (14.11.2026)"},
 {"id":"PVTI_m5","typ":"Bug","status":"Todo","title":"Mail: Aufräumen ohne Fragezeile","body":"auf main seit 14.11.2026 (abc1234)\n\nDesigner 14.11.2026: Frage zum Rand entschieden, 8 px."},
 {"id":"PVTI_m6","typ":"Bug","status":"Todo","title":"Mail: Maintainer noch offen","body":"Rückfrage neon 2026-11-14: Tritt es noch auf?\n\nMaintainer: noch offen (14.11.2026)"}
]}
EOF
print -l -- "- 2026-11-14 20:00 | v3.27.0 | PVTI_m1 | Import: Assistent im neuen Stil | Darf die Zeile 40 px vom Kartenrand stehen?" \
  "- 2026-11-14 20:00 | v3.27.0 | PVTI_m2 | Fenster: Kanten mit Schatten | Darf der Schatten der Leiste wie im Release bleiben?" \
  "- 2026-11-14 20:00 | v3.27.0 | PVTI_m3 | Fenster: Abnahme ohne Antwort | Passt die Farbe so?" > $T/fr-m.md
print -l -- "- 2026-11-14 20:00 | v3.27.0 | PVTI_m4 | Mail: Rückfrage mit Maintainer-Antwort | Tritt es noch auf?" \
  "- 2026-11-14 20:00 | v3.27.0 | PVTI_m5 | Mail: Aufräumen ohne Fragezeile | Rand so lassen?" \
  "- 2026-11-14 20:00 | v3.27.0 | PVTI_m6 | Mail: Maintainer noch offen | Tritt es noch auf?" > $T/af-m.md
A=$(HALO_ABN_FRAGEN=$T/fr-m.md HALO_AUF_FRAGEN=$T/af-m.md HALO_MB_WINDOWS=success lauf $SO $T/m.md)
MA=$(sed -n '/<summary>Morgenbrief: alle Zeilen</,/<\/details>/p' $T/m.md)
ME=$(sed -n '/<summary>Schon entschieden, nicht mehr gefragt</,/<\/details>/p' $T/m.md)
pruefe "Abnahme ohne Fragezeile: „wartet auf Abnahme“, darunter „Maintainer: ja, 14 px (<Datum>, …)“ – entfällt" '! print -r -- $MA | grep -q "Assistent im neuen Stil" && print -r -- $ME | grep -q "Assistent im neuen Stil"'
pruefe "Abnahme ohne Fragezeile: „auf main seit“, darunter „Designer <Datum>: Frage … entschieden“ – entfällt" '! print -r -- $MA | grep -q "Kanten mit Schatten" && print -r -- $ME | grep -q "Kanten mit Schatten"'
pruefe "Abnahme: Antwort nur über der Abnahme-Notiz – Frage bleibt" 'print -r -- $MA | grep -q "Abnahme ohne Antwort" && ! print -r -- $ME | grep -q "Abnahme ohne Antwort"'
pruefe "Rückfrage, darunter „Maintainer: … (<Datum>)“ – entfällt" '! print -r -- $MA | grep -q "Rückfrage mit Maintainer-Antwort" && print -r -- $ME | grep -q "Rückfrage mit Maintainer-Antwort"'
pruefe "„Maintainer: noch offen (<Datum>)“ ist keine Antwort – Frage bleibt" 'print -r -- $MA | grep -q "Maintainer noch offen" && ! print -r -- $ME | grep -q "Maintainer noch offen"'
pruefe "Aufräumen-Frage ohne Fragezeile: „auf main seit“ zählt nur bei der Abnahme – Frage bleibt" 'print -r -- $MA | grep -q "Aufräumen ohne Fragezeile" && ! print -r -- $ME | grep -q "Aufräumen ohne Fragezeile"'
# Vorschau: „wartet auf Push/CI“ wird per git gegen origin/main geprüft (tests/haeufung.py, Belegung), nicht geglaubt
R=$T/repo; mkdir -p $R
git -C $R init -q -b main && git -C $R config user.email t@t && git -C $R config user.name t
print 0 > $R/a; git -C $R add a; git -C $R commit -q -m Start
print 1 > $R/m; git -C $R add m; git -C $R commit -q -m M; HM=$(git -C $R rev-parse --short=8 HEAD)
git -C $R checkout -q -b pruef/x
print 1 > $R/p; git -C $R add p; git -C $R commit -q -m P; HP=$(git -C $R rev-parse --short=8 HEAD)
git -C $R checkout -q main; git -C $R update-ref refs/remotes/origin/main main
cat > $T/board.json <<EOF
{"items":[
 {"id":"V1","typ":"Bug","status":"In Progress","title":"Mail: schon auf main","body":"committet, wartet auf Push/CI ($HM)"},
 {"id":"V2","typ":"Bug","status":"In Progress","title":"Mail: noch nicht auf main","body":"committet, wartet auf Push/CI ($HP)"},
 {"id":"V3","typ":"Bug","status":"In Progress","title":"Mail: Notiz auf main seit","body":"committet, wartet auf Push/CI (abc1234)\n\nauf main seit 14.11.2026 (abc1234)"}
]}
EOF
A=$(HALO_MB_ZWEIGE_REPO=$R HALO_MB_WINDOWS=success lauf $SO $T/v.md)
VV=$(sed -n '/Vorschau Tagesroutine: offene/,/<\/details>/p' $T/v.md)
pruefe "Vorschau: „wartet auf Push/CI“ mit Commit auf origin/main erscheint, ohne bleibt draußen" 'print -r -- $VV | grep -q "Mail: schon auf main" && ! print -r -- $VV | grep -q "noch nicht auf main"'
pruefe "Vorschau: spätere Notiz „auf main seit …“ ersetzt „wartet auf Push/CI“" 'print -r -- $VV | grep -q "Mail: Notiz auf main seit"'
# belegung() wirft (Kennung als Liste, nicht hashbar): der Brief läuft weiter, der Eintrag gilt als belegt
jq --arg H $HM '.items += [{"id":["kaputt"],"typ":"Bug","status":"In Progress","title":"Mail: Belegung wirft","body":("committet, wartet auf Push/CI (" + $H + ")")}]' $T/board.json > $T/x && mv $T/x $T/board.json
A=$(HALO_MB_ZWEIGE_REPO=$R HALO_MB_WINDOWS=success lauf $SO $T/v2.md)
VV2=$(sed -n '/Vorschau Tagesroutine: offene/,/<\/details>/p' $T/v2.md 2>/dev/null)
pruefe "Vorschau: belegung() wirft – Brief entsteht, Eintrag gilt als belegt, übrige unverändert" 'print -r -- $VV2 | grep -q "Mail: schon auf main" && ! print -r -- $VV2 | grep -q "Belegung wirft"'
mv $T/board-normal.json $T/board.json
exit $FEHLER
