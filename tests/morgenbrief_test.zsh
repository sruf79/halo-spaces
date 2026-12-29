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
  HALO_MB_HANDELN_SCHREIBEN=$T/handeln-schreiben.log HALO_BNR_STAND=${HALO_BNR_STAND:-$T/kein-stand.tsv} HALO_ABN_FRAGEN=${HALO_ABN_FRAGEN:-$T/keine-fragen.md} HALO_ABN_REST=${HALO_ABN_REST:-$T/kein-rest.md} HALO_AUF_FRAGEN=${HALO_AUF_FRAGEN:-$T/keine-auf-fragen.md} HALO_PAUSEN_DATEI=${HALO_PAUSEN_DATEI:-$T/keine-pausen.txt} \
  HALO_VOLLDAMPF_DATEI=${HALO_VOLLDAMPF_DATEI:-$T/kein-volldampf.txt} HALO_VOLLDAMPF_BEENDET=$T/vd-beendet.txt HALO_WOCHENANKER=${HALO_WOCHENANKER:-$T/kein-anker.txt} \
  HALO_KONTINGENT_JSON=$T/kein-kontingent.json HALO_TAGESROUTINE_CONF=$T/leer.conf \
  HALO_MB_RELEASES=$T/rel.json HALO_MB_CI=$T/ci.json HALO_MB_WINDOWS=${HALO_MB_WINDOWS:-failure} HALO_MB_BOARD=$T/board.json \
  HALO_KONTINGENT_WOCHE=${HALO_KONTINGENT_WOCHE:-40} HALO_KONTINGENT_5H=5 HALO_MB_AUSGABE=$2 \
  HALO_MB_ZWEIGE_REPO=${HALO_MB_ZWEIGE_REPO:-$T/kein-repo} HALO_MB_UMBAU=${HALO_MB_UMBAU:-nein} HALO_MB_PLATTE=${HALO_MB_PLATTE:-$T} \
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
pruefe "Brief geht als INFO an den director (Grund Rückfrage), nicht aufs iPhone" 'print -r -- $AUS | grep -q "^TROCKEN: an_neon INFO Morgenbrief 16.11.: Du musst heute" && ! print -r -- $AUS | grep -q "^TROCKEN: push"'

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
pruefe "ohne Volldampf und weit über Soll (62 Punkte, > SPAR_MAX): Sparmodus, kein „nichts Neues“ (12.12.2026)" '! grep -q "Tagesroutine beginnt heute nichts Neues" $T/k.md && grep -q "Tagesroutine heute.*Sparmodus: höchstens kleine Einträge" $T/k.md'
A=$(HALO_KONTINGENT_WOCHE=50 lauf 2026-11-12T08:30:00+01:00 $T/k1.md)   # 17 Punkte über Soll (> SPAR_MAX 10)
pruefe "Kontingentzeile: weit über Soll (> SPAR_MAX) nennt den Sparmodus, kein „nichts Neues“" 'grep -q "über Soll, Tagesroutine im Sparmodus" $T/k1.md && ! grep -q "nichts Neues" $T/k1.md'
A=$(HALO_KONTINGENT_WOCHE=38 lauf 2026-11-12T08:30:00+01:00 $T/k2.md)   # 5 Punkte über Soll: Sparmodus, nicht „nichts Neues“
pruefe "Kontingentzeile: wenig über Soll nennt den Sparmodus, nicht „nichts Neues“" 'grep -q "über Soll, Tagesroutine im Sparmodus" $T/k2.md && ! grep -q "beginnt nichts Neues" $T/k2.md'
pruefe "Kontingentzeile im Volldampf: kein „nichts Neues“" '! grep -q "Tagesroutine beginnt nichts Neues" $T/v.md'

# Wochenende ohne Auffälligkeit: Bericht ja, Meldung nein; Trockenlauf ohne Ausgabe schreibt keinen Bericht
mv $T/berichte/2026-11-16-nachtlauf.md $T/nl.md
sed -E '/^## Rückfragen/,/^## Ende/{/^(- |2\.)/d;}' $T/nl.md | sed 's/, 2 Rückfragen//' > $T/berichte/2026-11-15-nachtlauf.md
A=$(HALO_MB_WINDOWS=success lauf 2026-11-15T08:30:00+01:00 $T/w.md)
pruefe "Sonntag ohne Auffälligkeit: kein Bericht, keine Meldung, Grund im Protokoll (Vorprüfung)" '[[ ! -e $T/w.md && ! -e $T/w.md.neu ]] && print -r -- $A | grep -q "^Vorprüfung: kein Brief: nichts für den Maintainer" && ! print -r -- $A | grep -q "^TROCKEN: push"'
A=$(HALO_MB_WINDOWS=success HALO_MB_ANMELDUNG=2026-11-16T20:00:00+01:00 lauf 2026-11-15T08:30:00+01:00 $T/w.md)
pruefe "Sonntag mit Grund d: Bericht, Meldung [handeln], Tests grün" '[[ -s $T/w.md ]] && grep -q "^- \*\*Tests:\*\* alles grün." $T/w.md && print -r -- $A | grep -q "^TROCKEN: push \[handeln\]"'
A=$(lauf $MO "")
# Board nach Release (tests/board-nach-release.zsh): Stand-Datei board-offen.tsv als Zahlen-Zeile, je Eintrag über der
# Frist von 3 Tagen ein eigener Satz (Brief am 16.11.: Grenze 13.11.)
print -l -- $'PVTI_neu\tentscheid\t2026-11-15\tStatus Todo trotz Commit im Release\tabc1234\tNeu' \
  $'PVTI_a\tabnahme\t2026-11-14\tAbnahme offen\tdef5678\tOptik: Seitenleiste mit sehr langem Titel' \
  $'PVTI_alt\tentscheid\t2026-11-05\tTeil-Fix\t0123abc\tAlt' > $T/stand.tsv
HALO_BNR_STAND=$T/stand.tsv lauf $MO $T/z.md >/dev/null
pruefe "Board nach Release: Einträge je Art aus der Stand-Datei gezählt" 'grep -q "Board: 2 Einträge warten auf Entscheid, 1 auf Abnahme" $T/z.md && ! grep -q "Board: " $T/b.md'
pruefe "Board nach Release: eigener Satz nur für Einträge über der Frist" 'grep -q "Überfällig seit 2026-11-05: Alt – Teil-Fix" $T/z.md && ! grep -q "Überfällig seit 2026-11-1[45]" $T/z.md'
# Automatische Abnahme (tests/abnahme-je-lauf.zsh): Geschmacksfragen seit dem letzten Brief als [handeln], ältere nicht
print -l -- "- 2026-11-10 14:05 | v3.26.0 | PVTI_alt | Optik: alt | Alte Frage?" "- 2026-11-15 21:30 | v3.27.1 | PVTI_f | Optik: Ungelesen-Zahl | Soll das Grau so blass bleiben wie in der Vorlage?" > $T/fragen.md
HALO_ABN_FRAGEN=$T/fragen.md lauf $MO $T/f.md >/dev/null
pruefe "Abnahme: Frage an den Maintainer im Brief, ältere nicht" 'grep -q "Abnahme, deine Entscheidung: Optik: Ungelesen-Zahl: Soll das Grau so blass bleiben" $T/f.md && ! grep -q "Alte Frage" $T/f.md'
# Abnahme-Urteil „rest“ (tests/abnahme-je-lauf.zsh, 2.12.2026): „teilweise fertig, Rest: …“ als Info, kein Fehler,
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
pruefe "Budget Alltag: Nacht, Tag, Sitzungen und Reserve aus budget.conf (Maintainer 8.12.2026), verbraucht aus den Berichten" 'grep -qF -- "- Budget Alltag: verbraucht/Budget: Nacht 4/28 (1 von 7 gelesen), Tag 3/7 (1 von 6 gelesen), Rest 33/64 (Sitzungen und Reserve)" $T/bu.md'
A=$(HALO_MB_UMBAU=ja lauf $MO $T/bu2.md)
pruefe "Budget Umbau-Woche: Nacht 25, Tag 50, Fable und Reserve 25" 'grep -qF -- "- Budget Umbau-Woche: verbraucht/Budget: Nacht 4/25 (1 von 7 gelesen), Tag 3/50 (1 von 6 gelesen), Rest 33/25 (Fable und Reserve)" $T/bu2.md'
print "ALLTAG_NACHT=50" > $T/budget-halb.conf
A=$(HALO_BUDGET_CONF=$T/budget-halb.conf lauf $MO $T/bu3.md)
pruefe "Budget: fehlende Schlüssel melden statt raten" 'grep -qF -- "- Budget: verbraucht/Budget nicht lesbar (Schlüssel fehlen in budget.conf)" $T/bu3.md'
rm -f $T/berichte/2026-11-11-nachtlauf.md $T/berichte/2026-11-12-tagesroutine.md
pruefe "budget.conf: Werte der Entscheidungen (Umbau 25/50/10/15, Alltag 28/7/63/1 seit 15.12.2026)" '[[ $(grep -E "^(UMBAU|ALLTAG)_" $HIER/budget.conf | tr "\n" " ") == "UMBAU_NACHT=25 UMBAU_TAG=50 UMBAU_FABLE=10 UMBAU_RESERVE=15 ALLTAG_NACHT=28 ALLTAG_TAG=7 ALLTAG_FABLE=0 ALLTAG_SITZUNGEN=63 ALLTAG_RESERVE=1 " ]]'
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
# Nacht-Commit gesichert (tests/nacht-sichern.zsh): Zeile aus der Übergabe des Tages im Brief
mkdir -p $T/nacht; print -- "- Nacht-Commit gesichert: pruef/nacht-2026-11-16-ab12cd34, Kalender: X (QQz38), QQz38 (lokales main auf origin/main gesetzt)" > $T/nacht/uebergabe-2026-11-16.md
A=$(HALO_MB_ZWEIGE_REPO=$Z lauf $MO $T/ns.md)
pruefe "Nacht-Commit gesichert: Zeile im Brief" 'grep -qF -- "- Nacht-Commit gesichert: pruef/nacht-2026-11-16-ab12cd34, Kalender: X (QQz38), QQz38" $T/ns.md'
rm -f $T/nacht/uebergabe-2026-11-16.md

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

# Sitzungen nicht geleert (tests/sitzungen-leeren.sh, Maintainer 15.12.2026): eine Zeile mit Grund, nur Sitzungen, die
# ausgelassen wurden (gestern „zu“) bzw. heute bisher nicht geleert sind; ohne Datei keine Zeile
pruefe "ohne sitzungen-leeren-morgen.txt keine Zeile „Nicht geleert“" '! grep -q "Nicht geleert" $T/te.md $T/te-ohne.md'
printf '%s\n' "2026-11-15${TB}orga${TB}zu${TB}arbeitet gerade (Status busy)" \
  "2026-11-15${TB}comms${TB}offen${TB}erst seit 5 min ruhig" \
  "2026-11-16${TB}director${TB}offen${TB}ein Befehl der Sitzung läuft noch" \
  "2026-11-16${TB}neon${TB}zu${TB}Warten auf die CI (ci-warten.sh)" \
  "2026-11-10${TB}inspector${TB}zu${TB}uralt" > $T/nacht/sitzungen-leeren-morgen.txt
A=$(lauf $MO $T/sl.md)
pruefe "Nicht geleert: eine Briefzeile mit Namen und Grund (gestern nur „zu“, heute auch „bisher“, nichts Älteres)" 'grep -qxF -- "- Nicht geleert: orga (gestern): arbeitet gerade (Status busy); bisher director: ein Befehl der Sitzung läuft noch; neon: Warten auf die CI (ci-warten.sh)" $T/sl.md && ! grep -q "inspector\|comms.*erst seit" $T/sl.md'
pruefe "Nicht geleert: keine eigene Meldung aufs iPhone" '! print -r -- $A | sed -n "/Meldung zeilenweise:/,/^TROCKEN:/p" | grep -q "geleert"'
rm -f $T/nacht/sitzungen-leeren-morgen.txt
A=$(HALO_MB_WINDOWS=success lauf 2026-11-15T08:30:00+01:00 $T/te1.md)
pruefe "Termine: Sonntag nur Samstag, offene Termine allein machen kein [handeln] (kein Brief)" '[[ ! -e $T/te1.md ]] && print -r -- $A | grep -q "^Vorprüfung: kein Brief"'
print -r -- "2026-11-14T09:00+01:00${TB}neon${TB}Samstag offen${TB}Plan${TB}offen" >> $T/nacht/termine.txt
A=$(HALO_MB_WINDOWS=success lauf 2026-11-15T08:30:00+01:00 $T/te2.md)
pruefe "Termine: Sonntag mit offenem Samstag-Termin: trotzdem kein Brief" '[[ ! -e $T/te2.md ]] && print -r -- $A | grep -q "^Vorprüfung: kein Brief" && ! print -r -- $A | grep -q "^TROCKEN: push"'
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
pruefe "Nur entfallene Fragen: kein [handeln]; Sonntag, nur Überfälliges: kein Brief (nur montags)" '! print -r -- $A | grep -q "^TROCKEN: push" && [[ ! -e $T/e3.md ]] && print -r -- $A | grep -q "^Vorprüfung: kein Brief: nur überfällige Entscheidungen"'
A=$(HALO_MB_ANMELDUNG=2026-11-16T20:00:00+01:00 HALO_ABN_FRAGEN=$T/fr-nur.md HALO_MB_WINDOWS=success lauf $SO $T/e3.md)
pruefe "Nur entfallene Fragen: Block „Schon entschieden“ im Bericht, keine Abnahme-Frage in der Kurzfassung" 'grep -q "Schon entschieden, nicht mehr gefragt" $T/e3.md && ! sed -n "/^## Kurzfassung/,/^## Details/p" $T/e3.md | grep -q "Abnahme"'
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
A=$(HALO_MB_ANMELDUNG=2026-11-16T20:00:00+01:00 HALO_MB_ZWEIGE_REPO=$R HALO_MB_WINDOWS=success lauf $SO $T/v.md)
VV=$(sed -n '/Vorschau Tagesroutine: offene/,/<\/details>/p' $T/v.md)
pruefe "Vorschau: „wartet auf Push/CI“ mit Commit auf origin/main erscheint, ohne bleibt draußen" 'print -r -- $VV | grep -q "Mail: schon auf main" && ! print -r -- $VV | grep -q "noch nicht auf main"'
pruefe "Vorschau: spätere Notiz „auf main seit …“ ersetzt „wartet auf Push/CI“" 'print -r -- $VV | grep -q "Mail: Notiz auf main seit"'
# belegung() wirft (Kennung als Liste, nicht hashbar): der Brief läuft weiter, der Eintrag gilt als belegt
jq --arg H $HM '.items += [{"id":["kaputt"],"typ":"Bug","status":"In Progress","title":"Mail: Belegung wirft","body":("committet, wartet auf Push/CI (" + $H + ")")}]' $T/board.json > $T/x && mv $T/x $T/board.json
A=$(HALO_MB_ANMELDUNG=2026-11-16T20:00:00+01:00 HALO_MB_ZWEIGE_REPO=$R HALO_MB_WINDOWS=success lauf $SO $T/v2.md)
VV2=$(sed -n '/Vorschau Tagesroutine: offene/,/<\/details>/p' $T/v2.md 2>/dev/null)
pruefe "Vorschau: belegung() wirft – Brief entsteht, Eintrag gilt als belegt, übrige unverändert" 'print -r -- $VV2 | grep -q "Mail: schon auf main" && ! print -r -- $VV2 | grep -q "Belegung wirft"'
mv $T/board-normal.json $T/board.json

# --- Vorprüfung (Maintainer 7.12.2026 „Variante a“): je Grund a–e ein Brief, Gegenprobe ohne Grund kein Brief ---
DI=2026-11-17T08:30:00+01:00   # Dienstag; letzter Brief Mo 16.11. 08:30
sed -E '/^## Rückfragen/,/^## Ende/{/^(- |2\.)/d;}' $T/nl.md | sed 's/, 2 Rückfragen//' > $T/berichte/2026-11-17-nachtlauf.md
cp $T/berichte/2026-11-17-nachtlauf.md $T/nl-ruhig.md
: > $T/nacht/handeln.log; rm -f $T/nacht/termine.txt $T/nacht/rot-zaehler.txt $T/nacht/werkzeug-stand.tsv
vp() { HALO_MB_WINDOWS=success lauf $DI $T/vp.md }
brief() { [[ -s $T/vp.md && ! -e $T/vp.md.neu ]] && print -r -- $A | grep -q "^Vorprüfung: Brief nötig: .*$1" && print -r -- $A | grep -q "^TROCKEN: an_neon INFO Morgenbrief" }
keinbrief() { [[ ! -e $T/vp.md && ! -e $T/vp.md.neu ]] && print -r -- $A | grep -q "^Vorprüfung: kein Brief: ${1:-}" && ! print -r -- $A | grep -q "^TROCKEN: push" }
rm -f $T/vp.md; A=$(vp)
pruefe "Vorprüfung: ruhiger Tag – kein Bericht, keine Meldung, Grund im Protokoll" 'keinbrief "nichts für den Maintainer"'
pruefe "Vorprüfung: Werkzeug-Stand fehlt – ruhig, kein Fehlalarm, kein an_neon" 'print -r -- $A | grep -q "Werkzeug-Stand fehlt, nicht geprüft" && ! print -r -- $A | grep -q "an_neon"'
pruefe "Vorprüfung: Nachtbericht unverändert" 'cmp -s $T/berichte/2026-11-17-nachtlauf.md $T/nl-ruhig.md'
# (a) Rückfrage im Nachtbericht; überfällige Entscheidung allein
cp $T/nl.md $T/berichte/2026-11-17-nachtlauf.md; rm -f $T/vp.md; A=$(vp)
pruefe "Vorprüfung a: Rückfrage im Nachtbericht – Brief an den director, nicht aufs iPhone" 'brief "a rueckfragen" && ! print -r -- $A | grep -q "^TROCKEN: push"'
cp $T/nl-ruhig.md $T/berichte/2026-11-17-nachtlauf.md
cp $T/board.json $T/board-vp.json
jq '.items += [{"id":"U1","typ":"Bug","status":"Todo","title":"Mail: alte Frage","body":"Entscheidung fehlt seit 01.11.2026: Soll das so bleiben?"}]' $T/board-vp.json > $T/board.json
rm -f $T/vp.md; A=$(vp)
pruefe "Vorprüfung a Montagsregel: nur überfällige Entscheidung am Dienstag – kein Brief, Grund „nur montags“" 'keinbrief "nur überfällige Entscheidungen, Erinnerung nur montags"'
rm -f $T/vp.md; A=$(HALO_MB_ANMELDUNG=2026-11-18T20:00:00+01:00 vp)
pruefe "Vorprüfung a Montagsregel Gegenprobe: Dienstag, überfällig und Grund d – Brief sofort" 'brief "d anmeldung"'
MO2=2026-11-23T08:30:00+01:00   # Montag; letzter Brief Fr 20.11. 08:30
cp $T/nl-ruhig.md $T/berichte/2026-11-23-nachtlauf.md
rm -f $T/vp.md; A=$(HALO_MB_WINDOWS=success lauf $MO2 $T/vp.md)
pruefe "Vorprüfung a Montagsregel: nur überfällige Entscheidung am Montag – Brief [info]" 'brief "a überfällige Entscheidungen [(]montags[)]" && ! print -r -- $A | grep -q "^TROCKEN: push" && grep -q "seit über 7 Tagen offen" $T/vp.md'
jq '.items[-1].body += "\n\nMaintainer 16.11.2026: bleibt so"' $T/board.json > $T/x && mv $T/x $T/board.json
rm -f $T/vp.md; A=$(vp)
pruefe "Vorprüfung a Gegenprobe: überfällige Frage beantwortet – kein Brief" 'keinbrief'
mv $T/board-vp.json $T/board.json
rm -f $T/vp.md; A=$(HALO_MB_WINDOWS=success lauf $MO2 $T/vp.md)
pruefe "Vorprüfung a Montagsregel Gegenprobe: Montag ohne überfällige Entscheidung – kein Brief" 'keinbrief "nichts für den Maintainer"'
rm -f $T/berichte/2026-11-23-nachtlauf.md
# (b) rote Prüfung nur für den Maintainer: 4 Einträge in 14 Tagen, der neueste seit dem letzten Brief
TB=$'\t'
print -l -- "2026-11-10 05:00:00${TB}Today-Pane${TB}pruef/a${TB}1" "2026-11-12 05:00:00${TB}Today-Pane${TB}pruef/b${TB}2" \
  "2026-11-14 05:00:00${TB}Today-Pane${TB}pruef/c${TB}3" > $T/nacht/rot-zaehler.txt
rm -f $T/vp.md; A=$(vp)
pruefe "Vorprüfung b Gegenprobe: 3 Einträge (Stufe Fable) – kein Brief" 'keinbrief'
print -r -- "2026-11-17 05:00:00${TB}Today-Pane${TB}pruef/d${TB}4" >> $T/nacht/rot-zaehler.txt
rm -f $T/vp.md; A=$(vp)
pruefe "Vorprüfung b: 4. Eintrag seit dem letzten Brief (Stufe Maintainer) – Brief" 'brief "b rot-maintainer" && grep -q "4 Mal rot" $T/vp.md'
sed -i "" 's/^2026-11-17 05:00:00/2026-11-16 05:00:00/' $T/nacht/rot-zaehler.txt
rm -f $T/vp.md; A=$(vp)
pruefe "Vorprüfung b Gegenprobe: 4. Eintrag vor dem letzten Brief (schon gemeldet) – kein Brief" 'keinbrief'
rm -f $T/nacht/rot-zaehler.txt
# (c) Meldung „handeln“ seit dem letzten Brief; eigene Zeilen „morgenbrief“ zählen nicht
print -r -- "2026-11-16 23:16:07 auslastung Volldampf pausiert, Wochenlimit erreicht (98 %)" > $T/nacht/handeln.log
rm -f $T/vp.md; A=$(vp)
pruefe "Vorprüfung c: Meldung „handeln“ – Brief an den director, nicht aufs iPhone" 'brief "c handeln.log [(]1[)]" && ! print -r -- $A | grep -q "^TROCKEN: push"'
print -r -- "2026-11-16 08:30:13 morgenbrief Morgenbrief 16.11.: Du musst heute: 2 Punkte" > $T/nacht/handeln.log
rm -f $T/vp.md; A=$(vp)
pruefe "Vorprüfung c Gegenprobe: nur eigene Zeile „morgenbrief“ – kein Brief" 'keinbrief'
: > $T/nacht/handeln.log
# (d) Anmeldung: endet in höchstens 72 h, abgemeldet, unlesbar (im Zweifel Brief, Fehler nur an neon)
rm -f $T/vp.md; A=$(HALO_MB_ANMELDUNG=2026-11-19T22:00:00Z vp)
pruefe "Vorprüfung d: Anmeldung endet in 62 h – Brief mit Datum" 'brief "d anmeldung" && grep -q "endet am 19.11. um 23:00" $T/vp.md'
rm -f $T/vp.md; A=$(HALO_MB_ANMELDUNG=2026-11-22T22:47:29.695Z vp)
pruefe "Vorprüfung d Gegenprobe: Anmeldung endet in 5 Tagen – kein Brief, Datum im Protokoll" 'keinbrief && print -r -- $A | grep -q "Anmeldung bis 22.11. um 23:47"'
rm -f $T/vp.md; A=$(HALO_MB_ANMELDUNG=ABGEMELDET vp)
pruefe "Vorprüfung d: nicht angemeldet – Brief" 'brief "d anmeldung"'
rm -f $T/vp.md; A=$(HALO_MB_ANMELDUNG=kaputt vp)
pruefe "Vorprüfung gestört (Ablaufzeit unlesbar): Brief zur Sicherheit, Fehler an neon" 'brief "Vorprüfung gestört" && print -r -- $A | grep -q "^TROCKEN: an_neon Morgenbrief-Vorprüfung"'
# (d) wartender Klasse-C-Satz: termine.txt, wer „maintainer“, offen, fällig
print -r -- "2026-11-16T12:00+01:00${TB}maintainer${TB}Kopie morgenbrief.sh: Satz an neon sagen${TB}director 16.11.${TB}offen" > $T/nacht/termine.txt
rm -f $T/vp.md; A=$(HALO_TERMINE=$T/nacht/termine.txt vp)
pruefe "Vorprüfung d: Klasse-C-Satz wartet – Brief" 'brief "d klasse-c" && grep -q "Kopie morgenbrief.sh: Satz an neon sagen" $T/vp.md'
sed -i "" 's/	offen$/	erledigt 12:05/' $T/nacht/termine.txt
rm -f $T/vp.md; A=$(HALO_TERMINE=$T/nacht/termine.txt vp)
pruefe "Vorprüfung d Gegenprobe: Satz erledigt – kein Brief" 'keinbrief'
print -r -- "2026-11-18T12:00+01:00${TB}maintainer${TB}Später fällig${TB}director 16.11.${TB}offen" > $T/nacht/termine.txt
print -r -- "2026-11-16T12:00+01:00${TB}neon${TB}Satz vorlegen${TB}director 16.11.${TB}offen" >> $T/nacht/termine.txt
rm -f $T/vp.md; A=$(HALO_TERMINE=$T/nacht/termine.txt vp)
pruefe "Vorprüfung d Gegenprobe: Satz erst morgen fällig, Zeile für neon – kein Brief" 'keinbrief'
rm -f $T/nacht/termine.txt
# (e) Berechtigung neu freigeben (werkzeug-stand.tsv)
print -l -- "2026-11-16T03:10:00+01:00${TB}tmux${TB}3.5a${TB}abc123" \
  "2026-11-17T03:10:00+01:00${TB}tmux${TB}3.6${TB}def456${TB}Berechtigung neu freigeben: tmux 3.5a -> 3.6, Systemeinstellungen > Datenschutz & Sicherheit > Bedienungshilfen" > $T/nacht/werkzeug-stand.tsv
rm -f $T/vp.md; A=$(vp)
pruefe "Vorprüfung e: neue Zeile „Berechtigung neu freigeben“ – Brief mit Programm und Ort" 'brief "e werkzeug" && grep -q "Berechtigung neu freigeben: tmux 3.5a -> 3.6, Systemeinstellungen" $T/vp.md'
pruefe "Empfänger: Grund Berechtigung geht aufs iPhone [handeln] und als Brief an den director" 'print -r -- $A | grep -q "^TROCKEN: push \[handeln\]" && print -r -- $A | grep -q "^TROCKEN: an_neon INFO Morgenbrief"'
sed -i "" 's/^2026-11-17T03:10/2026-11-16T03:10/' $T/nacht/werkzeug-stand.tsv
rm -f $T/vp.md; A=$(vp)
pruefe "Vorprüfung e Gegenprobe: Zeile vor dem letzten Brief, Stand-Zeilen ohne Text – kein Brief" 'keinbrief && print -r -- $A | grep -q "Werkzeug-Stand ohne neue Freigabe"'
print -r -- "ohne-zeit${TB}Berechtigung neu freigeben: python3 3.12 -> 3.13, Bedienungshilfen" >> $T/nacht/werkzeug-stand.tsv
rm -f $T/vp.md; A=$(vp)
pruefe "Vorprüfung e: Zeile ohne lesbare Zeit zählt (sicher), Hinweis an neon" 'brief "e werkzeug" && print -r -- $A | grep -q "^TROCKEN: an_neon .*ohne lesbare Zeit"'
rm -f $T/nacht/werkzeug-stand.tsv
# (e) Zeilenvertrag mit dem Schreiber tests/werkzeug-stand.zsh: seine echte Ausgabe (Zeit in Spalte 1, Prüfsumme nur in
# Spalte 4, Vermerk ohne Klammern) löst aus; erste Messung und „unverändert“ nicht
mkdir -p $T/wz; print -r -- '#!/bin/sh'$'\n''echo "wzprobe 1.0"' > $T/wz/wzprobe; chmod +x $T/wz/wzprobe
print -r -- "wzprobe|$T/wz/wzprobe|flag:--version|Systemeinstellungen > Datenschutz & Sicherheit > Bedienungshilfen" > $T/wz/liste
wzl() { HALO_JETZT=$1 HALO_WERKZEUG_LISTE=$T/wz/liste HALO_WERKZEUG_STAND=$T/nacht/werkzeug-stand.tsv zsh $HIER/werkzeug-stand.zsh >/dev/null 2>&1 }
wzl 2026-11-16T03:10:00+01:00; wzl 2026-11-17T03:00:00+01:00
rm -f $T/vp.md; A=$(vp)
pruefe "Vorprüfung e Gegenprobe: echte werkzeug-stand.zsh-Zeilen ohne Änderung – kein Brief" 'keinbrief && print -r -- $A | grep -q "Werkzeug-Stand ohne neue Freigabe"'
print -r -- '#!/bin/sh'$'\n''echo "wzprobe 2.0"' > $T/wz/wzprobe
wzl 2026-11-17T03:10:00+01:00
rm -f $T/vp.md; A=$(vp)
pruefe "Vorprüfung e: echte werkzeug-stand.zsh-Zeile nach Update – Brief mit Programm, Versionen und Ort, ohne Prüfsumme" 'brief "e werkzeug" && ! print -r -- $A | grep -q "^TROCKEN: an_neon [^I]" && grep -q "Berechtigung neu freigeben: wzprobe 1.0 -> 2.0, Systemeinstellungen" $T/vp.md && ! grep -Eq "[0-9a-f]{40}" $T/vp.md'
rm -f $T/nacht/werkzeug-stand.tsv
# Bekannte Doppelung (orga 9.12.2026): Das Fenster ist T[SEIT] (voriger Werktag 08:30, Sa/So gestern 08:30), nicht der
# letzte gesendete Brief. Eine Zeile vom Sa 21.11. 05:00 löst Sa 21.11. 08:30 (seit Fr 08:30) und Mo 23.11. 08:30 (seit
# Fr 08:30) je einen Brief aus. Harmlos; ändert sich das Fenster, wird diese Prüfung rot und ist anzupassen.
print -r -- "2026-11-21T05:00:00+01:00${TB}tmux${TB}3.6${TB}-${TB}Berechtigung neu freigeben: tmux 3.5a -> 3.6, Bedienungshilfen" > $T/nacht/werkzeug-stand.tsv
cp $T/nl-ruhig.md $T/berichte/2026-11-21-nachtlauf.md; cp $T/nl-ruhig.md $T/berichte/2026-11-23-nachtlauf.md
rm -f $T/vp.md; A=$(HALO_MB_WINDOWS=success lauf 2026-11-21T08:30:00+01:00 $T/vp.md); B_SA=$(brief "e werkzeug" && print ja)
rm -f $T/vp.md; A=$(HALO_MB_WINDOWS=success lauf 2026-11-23T08:30:00+01:00 $T/vp.md); B_MO=$(brief "e werkzeug" && print ja)
pruefe "Vorprüfung e, bekannte Doppelung: Zeile vom Samstag 05:00 löst Sa und Mo je einen Brief aus (Fenster voriger Werktag 08:30)" '[[ $B_SA == ja && $B_MO == ja ]]'
rm -f $T/nacht/werkzeug-stand.tsv $T/berichte/2026-11-21-nachtlauf.md $T/berichte/2026-11-23-nachtlauf.md
pruefe "Vorprüfung: Nachtbericht nach allen Proben unverändert" 'cmp -s $T/berichte/2026-11-17-nachtlauf.md $T/nl-ruhig.md'
rm -f $T/berichte/2026-11-17-nachtlauf.md


# --- Empfänger und „Gestern nicht gelaufen“ (Maintainer 29.12.2026 „P4“, Wochenplan Entscheidung 2) ---
A=$(HALO_MB_PLATTE=$T/keine-platte lauf $MO $T/ng.md)
pruefe "Gestern nicht gelaufen: Sicherungsplatte fehlt – Nachricht an den director, Zeile im Brief" 'print -r -- $A | grep -q "^Gestern nicht gelaufen: Sicherungsplatte fehlt" && grep -q "Gestern nicht gelaufen: Sicherungsplatte fehlt" $T/ng.md'
A=$(lauf $MO $T/ng2.md)
pruefe "Gegenprobe: Platte da, nichts ausgefallen – keine Zeile „Gestern nicht gelaufen“" '! print -r -- $A | grep -q "Gestern nicht gelaufen" && ! grep -q "Gestern nicht gelaufen" $T/ng2.md'
print '[{"datum":"2026-11-15","status":"ausgelassen"}]' > $T/rk.json
A=$(HALO_MB_RUNDGANG=$T/rk.json lauf $MO $T/ng3.md)
pruefe "Gestern nicht gelaufen: Rundgang gestern ausgelassen" 'print -r -- $A | grep -q "^Gestern nicht gelaufen: Rundgang am 2026-11-15 ausgelassen"'
print '[{"datum":"2026-11-15","status":"fertig"}]' > $T/rk2.json
A=$(HALO_MB_RUNDGANG=$T/rk2.json lauf $MO $T/ng4.md)
pruefe "Gegenprobe: Rundgang gestern gelaufen – keine Zeile" '! print -r -- $A | grep -q "Gestern nicht gelaufen"'
print "2026-11-14 09:00:00 Board nach Release v3.26.0 (a..b): geschlossen 1" > $T/bnr.log
A=$(HALO_MB_BNR_LOG=$T/bnr.log lauf $MO $T/ng5.md)
pruefe "Gestern nicht gelaufen: Schließen nach v3.27.0 fehlt im Protokoll" 'print -r -- $A | grep -q "^Gestern nicht gelaufen: Schließen nach v3.27.0 nicht gelaufen"'
print "2026-11-14 09:00:00 Board nach Release v3.27.0 (a..b): geschlossen 1" > $T/bnr.log
A=$(HALO_MB_BNR_LOG=$T/bnr.log lauf $MO $T/ng6.md)
pruefe "Gegenprobe: Schließen nach v3.27.0 steht im Protokoll – keine Zeile" '! print -r -- $A | grep -q "Gestern nicht gelaufen"'
# Zustellung an den director scheitert (Sitzung nicht gefunden oder „nicht gesendet“): derselbe Text geht an neon, für den
# Brief und für „Gestern nicht gelaufen“ (Anordnung director 29.12.2026 P4). Prüfhilfe HALO_MB_DIRECTOR_FEHLT, nur im Trockenlauf.
A=$(HALO_MB_DIRECTOR_FEHLT=1 HALO_MB_PLATTE=$T/keine-platte lauf $MO $T/ng7.md)
pruefe "Director nicht erreicht: „Gestern nicht gelaufen“ geht mit demselben Text an neon" 'print -r -- $A | grep -A1 "^TROCKEN: director nicht erreicht" | grep -q "^TROCKEN: an_neon INFO Gestern nicht gelaufen (2026-11-16): Sicherungsplatte fehlt"'
pruefe "Director nicht erreicht: Brief geht mit demselben Text an neon" 'print -r -- $A | grep -A1 "^TROCKEN: director nicht erreicht" | grep -q "^TROCKEN: an_neon INFO Morgenbrief 16.11.: Du musst heute"'
A=$(HALO_MB_PLATTE=$T/keine-platte lauf $MO $T/ng8.md)
pruefe "Gegenprobe: director erreicht – beide Nachrichten einmal, kein Ersatzweg" '! print -r -- $A | grep -q "director nicht erreicht" && [[ $(print -r -- $A | grep -c "^TROCKEN: an_neon INFO Gestern nicht gelaufen") == 1 && $(print -r -- $A | grep -c "^TROCKEN: an_neon INFO Morgenbrief") == 1 ]]'

# --- Vorprüfung ohne --trocken: kein Bedarf = kein Claude-Aufruf (kein Modell, keine Meldung), Protokollzeile mit Grund ---
# Attrappen für claude und gh in $T/home/.local/bin (das Skript stellt ~/.local/bin vorn in den PATH); sie schreiben jeden
# Aufruf nach $T/aufrufe.log. „claude auth status“ ist lokal und kein Modellaufruf; „claude -p“ wäre einer (kontingent.sh,
# push). Push und an_neon bleiben trocken (HALO_PUSH_TROCKEN), geschrieben wird nur unter $T.
mkdir -p $T/home/.local/bin $T/echt-berichte
cat > $T/home/.local/bin/claude <<EOF
#!/bin/zsh
print -r -- "claude \$*" >> $T/aufrufe.log
[[ \$1 == auth ]] && print -r -- '{"loggedIn": true, "loginExpiresAt": "2026-11-22T22:47:29.695Z"}'
exit 0
EOF
print -r -- '#!/bin/zsh'$'\n'"print -r -- \"gh \$*\" >> $T/aufrufe.log" > $T/home/.local/bin/gh
chmod +x $T/home/.local/bin/claude $T/home/.local/bin/gh
cp $T/nl-ruhig.md $T/echt-berichte/2026-11-17-nachtlauf.md
# kontingent.json wie vom Leitstand (Feld stand, info.unifiedWindows)
kj() { print -r -- "{\"stand\": \"$1\", \"info\": {\"unifiedWindows\": {\"five_hour\": {\"utilization\": 0.04}, \"seven_day\": {\"utilization\": 0.13}}}}" > $T/kontingent-echt.json }
# echt [<termine.txt-Vorlage>]: Lauf ohne --trocken am Dienstag 17.11. 08:30 in frischem Nacht-Ordner
echt() {
  rm -rf $T/echt-nacht; mkdir -p $T/echt-nacht; [[ -n $1 ]] && cp $1 $T/echt-nacht/termine.txt
  [[ -n $ECHT_NACHT_VORLAGE ]] && cp -R $ECHT_NACHT_VORLAGE/. $T/echt-nacht/   # Protokollblick: Protokolle, Schalter
  : > $T/aufrufe.log; rm -f $T/echt-berichte/2026-11-17-bericht.md $T/echt-berichte/2026-11-17-bericht.md.neu
  HOME=$T/home HALO_PUSH_TROCKEN=1 HALO_UEBERSPRUNGEN_LOG=/dev/null HALO_HANDELN_LOG=$T/echt-handeln.log \
  HALO_JETZT=${ECHT_JETZT:-$DI} HALO_MB_BERICHTE=$T/echt-berichte HALO_MB_NACHT=$T/echt-nacht HALO_MB_HANDELN=$T/echt-nacht/handeln.log \
  HALO_BNR_STAND=$T/kein-stand.tsv HALO_ABN_FRAGEN=$T/keine-fragen.md HALO_ABN_REST=$T/kein-rest.md HALO_AUF_FRAGEN=$T/keine-auf-fragen.md \
  HALO_PAUSEN_DATEI=$T/keine-pausen.txt HALO_VOLLDAMPF_DATEI=$T/kein-volldampf.txt HALO_VOLLDAMPF_BEENDET=$T/vd-beendet.txt \
  HALO_WOCHENANKER=$T/echt-anker.txt HALO_KONTINGENT_JSON=$T/kontingent-echt.json HALO_TAGESROUTINE_CONF=$T/leer.conf \
  HALO_MB_RELEASES=$T/rel.json HALO_MB_CI=$T/ci.json HALO_MB_WINDOWS=success HALO_MB_BOARD=$T/board.json \
  HALO_MB_ZWEIGE_REPO=$T/kein-repo HALO_MB_UMBAU=nein HALO_TERMINE=$T/echt-nacht/termine.txt \
  HALO_MB_WERKZEUG=$T/echt-nacht/werkzeug-stand.tsv HALO_ROT_ZAEHLER=$T/echt-nacht/rot-zaehler.txt HALO_MB_PLATTE=${HALO_MB_PLATTE:-$T} \
    zsh $SKRIPT 2>&1
}
elog() { cat $T/echt-nacht/*-morgenbrief.log 2>/dev/null }
kj 2026-11-17T08:20:00+0100
A=$(echt)
pruefe "Vorprüfung ohne --trocken, ruhiger Tag: kein Claude-Aufruf mit Modell (kein claude -p), keine Meldung, kein an_neon" '[[ -e $T/aufrufe.log ]] && ! grep -q "^claude .*-p" $T/aufrufe.log && ! print -r -- $A | grep -q "^TROCKEN: \(push\|an_neon\)"'
pruefe "Vorprüfung ohne --trocken, ruhiger Tag: kein Bericht, genau eine Protokollzeile mit Grund" '[[ ! -e $T/echt-berichte/2026-11-17-bericht.md && ! -e $T/echt-berichte/2026-11-17-bericht.md.neu ]] && [[ $(elog | grep -c "Vorprüfung: ") == 1 ]] && elog | grep -q "Vorprüfung: kein Brief: nichts für den Maintainer .*Anmeldung bis 22.11. um 23:47"'
pruefe "Vorprüfung ohne --trocken: Kontingent aus kontingent.json, Tageszeile in kontingent-tage.tsv trotz „kein Brief“" 'grep -q "^2026-11-17	13	" $T/echt-nacht/kontingent-tage.tsv'
pruefe "Vorprüfung ohne --trocken: Nachtbericht unverändert" 'cmp -s $T/echt-berichte/2026-11-17-nachtlauf.md $T/nl-ruhig.md'
# Gegenprobe Brief: Grund d (wartender Klasse-C-Satz) – Bericht, Meldung, Protokollzeile „Brief nötig“
print -r -- "2026-11-16T12:00+01:00${TB}maintainer${TB}Satz zur Kopie sagen${TB}director 16.11.${TB}offen" > $T/termine-echt.txt
A=$(echt $T/termine-echt.txt)
pruefe "Vorprüfung ohne --trocken, Grund d (Klasse C): Bericht, Brief an den director (nicht aufs iPhone), Protokollzeile „Brief nötig: d klasse-c“" '[[ -s $T/echt-berichte/2026-11-17-bericht.md ]] && print -r -- $A | grep -q "^TROCKEN: an_neon INFO Morgenbrief" && ! print -r -- $A | grep -q "^TROCKEN: push" && elog | grep -q "Vorprüfung: Brief nötig: d klasse-c"'
# kontingent.json älter als 25 Min.: wie bisher kontingent.sh (kurzer Haiku-Aufruf)
kj 2026-11-17T07:50:00+0100
A=$(echt)
pruefe "Vorprüfung ohne --trocken: kontingent.json älter als 25 Min. – wie bisher kontingent.sh (claude -p)" 'grep -q "^claude -p ok" $T/aufrufe.log'

# --- Protokollblick (Punkt 17; Entscheidung orga 10.12.2026): genau ein Aufruf vor allen Ausgängen, ohne Modell, Fehler
# ändern Brief und Vorprüfung nie. Läufe ohne --trocken (push und an_neon trocken), Protokolle im Wegwerf-Ordner.
kj 2026-11-17T08:20:00+0100
pbzeilen() { elog | grep -cE "Protokollblick|PROTOKOLLBLICK" }
ohne_pb() { elog | grep -vE "Protokollblick|PROTOKOLLBLICK|Board-Abgleich" | cut -c21- }   # Protokoll ohne Zeitstempel und ohne Protokollblick
A=$(echt); RC_OK=$?; A_OK=$A; L_OK=$(ohne_pb)
pruefe "Protokollblick, Tag ohne Brief: genau eine Zeile, vor der Vorprüfung, Ausgabedatei geschrieben" \
  '[[ $(pbzeilen) == 1 ]] && elog | grep -q "Protokollblick: Protokollblick 17.11.2026: 0 neu, 0 bekannt" && [[ $(elog | grep -nE "Protokollblick|Vorprüfung: kein Brief" | cut -d: -f1 | head -1) == $(elog | grep -n "Protokollblick" | cut -d: -f1) ]] && [[ -s $T/echt-nacht/protokollblick.txt ]]'
elog | grep Abgleich >&2
pruefe "Board-Abgleich: genau eine Protokollzeile (Board in der Probe nicht lesbar), nichts geändert" \
  '[[ $(elog | grep -c "Board-Abgleich") == 1 ]] && elog | grep -q "Board-Abgleich 2026-11-17: Board nicht lesbar, nichts geändert"'
A=$(echt $T/termine-echt.txt); RC_BRIEF=$?; A_BRIEF=$A; L_BRIEF=$(ohne_pb); cp $T/echt-berichte/2026-11-17-bericht.md $T/pb-bericht-ok.md 2>/dev/null
pruefe "Protokollblick, Tag mit Brief: genau eine Zeile, Brief wie sonst" '[[ $(pbzeilen) == 1 ]] && elog | grep -q "Vorprüfung: Brief nötig: d klasse-c" && print -r -- $A | grep -q "^TROCKEN: an_neon INFO Morgenbrief"'
cp $T/nl-ruhig.md $T/echt-berichte/2026-11-15-nachtlauf.md
A=$(ECHT_JETZT=2026-11-15T08:30:00+01:00 echt); RC_WE=$?
pruefe "Protokollblick, Wochenende: genau eine Zeile, Datum Sonntag, Exitcode 0" '(( RC_WE == 0 )) && [[ $(pbzeilen) == 1 ]] && elog | grep -q "Protokollblick 15.11.2026: "'
rm -f $T/echt-berichte/2026-11-15-nachtlauf.md
# drei Tage derselbe Fehler im Leitstand: neu (Exitcode 3)
mkdir -p $T/pb-vorlage/leitstand
for d in 15 16 17; do print -r -- "2026-11-$d 08:00:00 Quelle nicht lesbar: commits.json" >> $T/pb-vorlage/leitstand/leitstand.log; done
A=$(ECHT_NACHT_VORLAGE=$T/pb-vorlage echt)
pruefe "Protokollblick neu, Schalter fehlt: nur Zeile „Trockenlauf“, niemand geweckt, kein „zugestellt“" \
  'elog | grep -q "Protokollblick (Trockenlauf): Protokollblick 17.11.2026: 1 neu" && ! grep -q "^zugestellt" $T/echt-nacht/protokollblick.txt && ! grep -q "^claude .*-p" $T/aufrufe.log'
: > $T/pb-vorlage/protokollblick.scharf
A=$(ECHT_NACHT_VORLAGE=$T/pb-vorlage echt)
pruefe "Protokollblick neu, Schalter scharf: orga geweckt (an_neon trocken), „zugestellt 2026-11-17“ angehängt" \
  'elog | grep -q "Protokollblick: Protokollblick 17.11.2026: 1 neu, 0 bekannt; an orga zugestellt" && [[ $(tail -1 $T/echt-nacht/protokollblick.txt) == "zugestellt 2026-11-17" ]]'
rm -rf $T/pb-vorlage
# Fehler im Aufruf (Exitcode 1, Exitcode 2, hängt): Ausgang, Bildschirm, Bericht und übriges Protokoll unverändert
print -r -- 'print kaputt; exit 1' > $T/pb-1.zsh; print -r -- 'exit 2' > $T/pb-2.zsh; print -r -- 'sleep 30' > $T/pb-haengt.zsh
for f in 1 2 haengt; do
  S0=$SECONDS
  A=$(HALO_MB_PB_SKRIPT=$T/pb-$f.zsh HALO_MB_PB_SEK=2 echt); RC=$?; DAUER=$(( SECONDS - S0 ))
  pruefe "Protokollblick-Fehler ($f), Tag ohne Brief: Exitcode, Bildschirm und Protokoll wie ohne Fehler, eine Fehlerzeile" \
    '(( RC == RC_OK )) && [[ $A == $A_OK && $(ohne_pb) == $L_OK && $(pbzeilen) == 1 ]] && elog | grep -q "PROTOKOLLBLICK-FEHLER rc=" && [[ ! -e $T/echt-berichte/2026-11-17-bericht.md ]]'
  A=$(HALO_MB_PB_SKRIPT=$T/pb-$f.zsh HALO_MB_PB_SEK=2 echt $T/termine-echt.txt); RC=$?
  pruefe "Protokollblick-Fehler ($f), Tag mit Brief: Brief, Bericht und Protokoll unverändert" \
    '(( RC == RC_BRIEF )) && [[ $A == $A_BRIEF && $(ohne_pb) == $L_BRIEF ]] && cmp -s $T/echt-berichte/2026-11-17-bericht.md $T/pb-bericht-ok.md'
done
pruefe "Protokollblick hängt: nach der Grenze abgebrochen (Exitcode 142), Brief läuft weiter" 'elog | grep -q "PROTOKOLLBLICK-FEHLER rc=142" && (( DAUER < 20 ))'
A=$(HALO_MB_PB_SKRIPT=$T/gibt-es-nicht.zsh echt); RC=$?
pruefe "Protokollblick-Skript fehlt: Fehlerzeile, Ausgang unverändert" '(( RC == RC_OK )) && [[ $A == $A_OK ]] && elog | grep -q "PROTOKOLLBLICK-FEHLER rc="'
A=$(lauf $DI $T/pb-trocken.md)
pruefe "Protokollblick: im Trockenlauf des Briefs kein Aufruf (nichts in ~/halo-nacht)" '! print -r -- $A | grep -q Protokollblick && [[ ! -e $T/nacht/protokollblick.txt && ! -e $T/home/halo-nacht/protokollblick.txt ]]'
# Sparmodus-Arbeit (Termin „Sparmodus-Arbeit in den Lücken“, director 8.12.2026): kurze Liste aus den Ergebnisdateien von
# gestern und heute (Abschnitt „## Kurz“), Details mit Pfad; ohne Datei keine Zeile
print -rl -- "# Sparmodus-Arbeit 2026-11-15: Ergebnisse" "" "## Kurz" "" "- voller Lauf main@abc1234 rot (failure)" "- Bildvergleich: 2 Abweichungen seit dem letzten Release (Bilder vorher und nachher unten)" "" "## Prüfläufe (CI)" "" "- 03:00 voller Lauf main@abc1234: failure" > $T/nacht/2026-11-15-sparmodus-ergebnisse.md
print -rl -- "# Sparmodus-Arbeit 2026-11-16: Ergebnisse" "" "## Kurz" "" "- nichts Auffälliges" > $T/nacht/2026-11-16-sparmodus-ergebnisse.md
lauf $MO $T/spar.md >/dev/null
KF=$(sed -n '/^## Kurzfassung/,/^## Details/p' $T/spar.md | grep -c '^- ')
pruefe "Sparmodus-Arbeit: kurze Liste in der Kurzfassung (gestern), „nichts Auffälliges“ nicht gelistet" 'grep -q "^- \*\*Sparmodus-Arbeit (ohne Claude):\*\* voller Lauf main@abc1234 rot (failure); Bildvergleich: 2 Abweichungen seit dem letzten Release" $T/spar.md && ! grep -q "Sparmodus-Arbeit (ohne Claude):.*nichts Auffälliges" $T/spar.md'
pruefe "Sparmodus-Arbeit: Details mit beiden Ergebnisdateien, Kurzfassung bleibt höchstens 10 Zeilen (hier $KF)" 'grep -q "<summary>Sparmodus-Arbeit: Ergebnisse (ohne Claude, keine Board-Einträge)</summary>" $T/spar.md && grep -q "Gesammelt (Bilder vorher und nachher je Abweichung): $T/nacht/2026-11-15-sparmodus-ergebnisse.md, $T/nacht/2026-11-16-sparmodus-ergebnisse.md" $T/spar.md && (( KF <= 10 ))'
rm -f $T/nacht/2026-11-1[56]-sparmodus-ergebnisse.md
lauf $MO $T/ohne-spar.md >/dev/null
pruefe "Gegenprobe Sparmodus-Arbeit: ohne Ergebnisdatei keine Zeile und kein Abschnitt" '! grep -q "Sparmodus-Arbeit" $T/ohne-spar.md'
# Stillstands-Wächter (tests/stillstand-waechter.sh): Marke älter als 45 Minuten = Meldung, frische Marke und fehlende Marke = keine
MOEP=$(python3 -I -c 'import datetime,sys; print(int(datetime.datetime.fromisoformat(sys.argv[1]).timestamp()))' $MO)
print $(( MOEP - 3 * 3600 )) > $T/nacht/stillstand-waechter.lauf
lauf $MO $T/sw1.md >/dev/null
pruefe "Stillstands-Wächter: Marke 3 Stunden alt wird im Brief gemeldet" 'grep -q "Stillstands-Wächter: letzter Lauf vor 180 Minuten" $T/sw1.md'
print $(( MOEP - 10 * 60 )) > $T/nacht/stillstand-waechter.lauf
lauf $MO $T/sw2.md >/dev/null
pruefe "Gegenprobe Stillstands-Wächter: Marke 10 Minuten alt, keine Meldung" '! grep -q "Stillstands-Wächter" $T/sw2.md'
rm -f $T/nacht/stillstand-waechter.lauf
lauf $MO $T/sw3.md >/dev/null
pruefe "Gegenprobe Stillstands-Wächter: ohne Marke (nie gelaufen) keine Meldung" '! grep -q "Stillstands-Wächter" $T/sw3.md'
# Zustellfehler: Zeile nur bei AN-NEON-FEHLER im Fenster seit dem letzten Brief
lauf $MO $T/zf0.md >/dev/null
pruefe "Gegenprobe Zustellfehler: ohne uebersprungen.log keine Zeile" '! grep -q "Zustellfehler" $T/zf0.md'
print "2026-11-16 02:00:00 AN-NEON-FEHLER stillstand-waechter an_neon:17: command not found: claude" > $T/nacht/uebersprungen.log
print "2026-11-16 02:10:00 AN-NEON-FEHLER stillstand-waechter an_neon:17: command not found: claude" >> $T/nacht/uebersprungen.log
lauf $MO $T/zf1.md >/dev/null
pruefe "Zustellfehler: zwei Einträge im Fenster → Zeile mit Zahl, Routine und letztem Grund" 'grep -qF -- "- Zustellfehler seit dem letzten Brief: 2 (stillstand-waechter, letzter Grund: an_neon:17: command not found: claude)" $T/zf1.md'
print "2026-11-01 02:00:00 AN-NEON-FEHLER alt an_neon:17: command not found: claude" > $T/nacht/uebersprungen.log
print "2026-11-16 02:00:00 PUSH-FEHLER andere keine Sitzung" >> $T/nacht/uebersprungen.log
lauf $MO $T/zf2.md >/dev/null
pruefe "Gegenprobe Zustellfehler: alter Eintrag und andere Fehlerart → keine Zeile" '! grep -q "Zustellfehler" $T/zf2.md'
rm -f $T/nacht/uebersprungen.log
exit $FEHLER
