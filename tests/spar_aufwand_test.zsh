# Prüfung von tests/spar-aufwand.zsh (Aufwandsauswahl des Sparmodus) ohne Netz:   zsh tests/spar_aufwand_test.zsh
emulate -L zsh
HIER=${0:A:h}; T=$(mktemp -d); trap 'rm -rf $T' EXIT; F=0
pruefe() { if eval "$2" >/dev/null 2>&1; then print "OK      $1"; else print "FEHLER  $1"; F=1; fi }
S=$HIER/spar-aufwand.zsh
# Ersatz für board.sh: schreibt Aufrufe mit Text/Notiz mit
cat > $T/board.sh <<'S'
#!/bin/zsh
print -r -- "$*" >> ${0:h}/aufrufe
S
export HALO_SPAR_BOARD_SH=$T/board.sh HALO_SPAR_BOARD=$T/b.json HALO_VORRANG=$T/vorrang.txt HALO_TAGESROUTINE_CONF=$T/leer.conf HALO_SPAR_HAEUFUNG=$T/keine-haeufung.tsv HALO_FLACKERN_LOG=$T/kein-flackern.log   # (nie die echte Häufung oder das echte flackern.log)
unset SPAR_MAX_AUFWAND; : > $T/leer.conf
e() { print -r -- "{\"id\":\"$1\",\"typ\":\"$2\",\"status\":\"$3\",\"title\":\"$4\",\"body\":\"$5\"}" }
Z() { print -r -- "Text\\nAufwand: $1\\nRest" }
{ print '{"items":['
  e PVTI_a3 Feature Todo "Mail: drei" "$(Z '3 · Modell: Sonnet')"; print ,
  e PVTI_a4 Bug Todo "Kalender: vier" "$(Z '4 · Modell: Sonnet')"; print ,
  e PVTI_a5 Feature Todo "Einstellungen: fünf" "$(Z '5 · Modell: Sonnet')"; print ,
  e PVTI_a1 Feature Todo "Chat: eins" "$(Z '1 · Modell: Sonnet')"; print ,
  e PVTI_b2 Bug Todo "Adressbuch: zwei Bug" "$(Z '2 · Modell: Sonnet')"; print ,
  e PVTI_op Bug Todo "Mail: Opus drei" "$(Z '3 · Modell: Opus')"; print ,
  e PVTI_ok Bug "Wartet auf OK" "Mail: wartet" "$(Z '1 · Modell: Sonnet')"; print ,
  e PVTI_no Bug Todo "Mail: ohne Zeile" "Text ohne Aufwand"; print ,
  e PVTI_te Bug Todo "Tests: Ablauf" "$(Z '1 · Modell: Sonnet')"; print ,
  e PVTI_x0 Bug Todo "Mail: Null" "$(Z '0 · Modell: Sonnet')"; print ,
  e PVTI_kl Bug Todo "Mail: klein" "$(Z 'klein · Modell: Sonnet')"; print ,
  e PVTI_wa Bug Todo "Mail: wartet auf Baustein" "$(Z '1 · Modell: Sonnet · wartet auf I6FHI')"; print ,
  e PVTI_gs Bug Todo "Mail: gescheitert" "Text\\nAufwand: 1 · Modell: Sonnet\\nSparmodus-Automatik: gescheitert"
  print ']}' } > $T/b.json
ids() { zsh $S waehlen ${1:-20} | cut -f1 | paste -sd' ' - }
: > $T/vorrang.txt
pruefe "Standardgrenze 4: nur Aufwand ≤ 4, Sonnet, Todo, App, Zeile gültig, ohne Vermerk (Fehler vor Funktionen, Bereichsfolge)" '[[ "$(ids)" == "PVTI_a4 PVTI_b2 PVTI_a3 PVTI_a1" ]]'
pruefe "Grenzfall 4 aufgenommen, 5 nicht" '[[ "$(ids)" == *PVTI_a4* && "$(ids)" != *PVTI_a5* ]]'
pruefe "Grenze 3 (Umgebung): Aufwand 4 fällt weg" '[[ "$(SPAR_MAX_AUFWAND=3 ids)" == "PVTI_b2 PVTI_a3 PVTI_a1" ]]'
print 'SPAR_MAX_AUFWAND=5' > $T/k.conf
pruefe "Grenze aus tagesroutine.conf (5): Aufwand 5 kommt dazu" '[[ "$(HALO_TAGESROUTINE_CONF=$T/k.conf ids)" == *PVTI_a5* ]]'
pruefe "Grenze 10 nimmt alles mit gültiger Zeile und Sonnet (kein Opus, keine 0, kein klein, kein Vermerk)" '[[ "$(SPAR_MAX_AUFWAND=10 ids 20)" == "PVTI_a4 PVTI_b2 PVTI_a3 PVTI_a5 PVTI_a1" ]]'
pruefe "Höchstens <Anzahl>" '[[ "$(ids 2)" == "PVTI_a4 PVTI_b2" ]]'
print "PVTI_a1 Chat: eins\n# Kommentar\nspar: x" > $T/vorrang.txt
pruefe "Vorrang-Liste zuerst, auch vor Fehlern" '[[ "$(ids)" == "PVTI_a1 PVTI_a4 PVTI_b2 PVTI_a3" ]]'
pruefe "Vorrang-Eintrag über der Grenze wird trotzdem nicht genommen" '[[ "$(print PVTI_a5 > $T/vorrang.txt; ids)" != PVTI_a5* ]]'
pruefe "Zeile mit „· wartet auf <Kennung>“ wird auch bei Grenze 10 nie gewählt" '[[ "$(SPAR_MAX_AUFWAND=10 ids 20)" != *PVTI_wa* ]]'
print -r -- "{\"items\":[$(e PVTI_w3 Bug Todo "Mail: warte drei" "$(Z '3 · Modell: Sonnet · wartet auf I6FHI')")]}" > $T/w.json
: > $T/aufrufe
pruefe "hochstufen behält den Zusatz „wartet auf“" 'HALO_SPAR_BOARD=$T/w.json zsh $S hochstufen PVTI_w3 && grep -q "Aufwand: 5 · Modell: Sonnet · wartet auf I6FHI" $T/aufrufe'
# App-Anfänge (abgeleitet aus den 118 Einträgen vom 11.12.2026): je ein Beispiel, Aufwand 1, Sonnet
app=("Mail-Suche: x" "Mailansicht: x" "Mail und Adressbuch: x" "Verfassen: x" "Verfassen-Fenster: x" "Lesefenster (einzeln geöffnete Mail): x" "Ordnerliste: x" "Suche: x" "Such- und Eingabefelder: x" "Kontakte: x" "Erinnerung „Snooze for“: x" "Einstellungen-Kachel per Ziehen" "Inaktive Kacheln: x" "Lichtschiene B6 statt Kegel" "Today Pane: x" "Toolbar: x" "Statusleiste entfernen, x" "Trennlinie Liste zu Vorschau: x" "Übergang: x" "Menü View: x" "Menüs: x" "Windows-Menü als Ring" "Dialoge: x" "Knöpfe: x" "Symbole: x" "Schrift: x" "Fenster: x" "Import: x" "Design: x" "CSS: x" "Spenden: x" "Logo neu: x" "Beim Öffnen einer Kachel" "Leistung/Tests: x" "Aufbau: x" "Seitenleiste: x" "Bausteine: x")
nein=("Tests: x" "Betrieb: x" "Ablauf: x" "Doku: x" "Store: x" "Store und Manifest: x" "README und Store: x" "Werbung: x" "Release: x" "Logo: Store-Bild" "Organigramm: x" "Sparmodus: x" "Rundgang: x" "Designvorgaben: x" "Linux-VM auf neon" "Mailserver: x" "Designer: x")
{ print '{"items":['; i=0
  for t in $app; do i=$((i+1)); e PVTI_app$i Feature Todo "$t" "$(Z '1 · Modell: Sonnet')"; print ,; done
  for t in $nein; do i=$((i+1)); e PVTI_nein$i Feature Todo "$t" "$(Z '1 · Modell: Sonnet')"; print ,; done
  e PVTI_ende Feature "Wartet auf OK" "Mail: Ende" "$(Z '1 · Modell: Sonnet')"
  print ']}' } > $T/app.json
pruefe "alle App-Anfänge (${#app}) werden gewählt" '[[ "$(HALO_SPAR_BOARD=$T/app.json SPAR_MAX_AUFWAND=10 zsh $S waehlen 100 | grep -c "PVTI_app")" == ${#app} ]]'
pruefe "Tests, Betrieb, Ablauf, Doku, Store, Werbung, Release, Logo (Store), Organigramm, Sparmodus, Rundgang, Designvorgaben, VM und Fremdanfänge (${#nein}) nie" '[[ "$(HALO_SPAR_BOARD=$T/app.json SPAR_MAX_AUFWAND=10 zsh $S waehlen 100 | grep -c "PVTI_nein")" == 0 ]]'
# Hochstufung
: > $T/vorrang.txt; : > $T/aufrufe
pruefe "hochstufen: Aufwand 3 → 5 über text, Notiz mit Vermerk" 'zsh $S hochstufen PVTI_a3 && grep -q "^text PVTI_a3 " $T/aufrufe && grep -q "^Aufwand: 5 · Modell: Sonnet" $T/aufrufe && ! grep -q "^Aufwand: 3" $T/aufrufe && grep -q "^notiz PVTI_a3 Sparmodus-Automatik: gescheitert" $T/aufrufe'
: > $T/aufrufe; print -r -- "{\"items\":[$(e PVTI_h9 Bug Todo "Mail: neun" "$(Z '9 · Modell: Sonnet')")]}" > $T/h.json
pruefe "hochstufen: höchstens 10" 'HALO_SPAR_BOARD=$T/h.json zsh $S hochstufen PVTI_h9 && grep -q "Aufwand: 10 · Modell: Sonnet" $T/aufrufe'
: > $T/aufrufe
pruefe "hochstufen ohne gültige Zeile: nur Notiz mit Vermerk, Exit ≠ 0" '! zsh $S hochstufen PVTI_no && grep -q "^notiz PVTI_no Sparmodus-Automatik: gescheitert" $T/aufrufe && ! grep -q "^text" $T/aufrufe'
# nach der Hochstufung (Vermerk im Text) nie wieder automatisch, auch wenn die Grenze groß genug wäre
print -r -- "{\"items\":[$(e PVTI_h5 Bug Todo "Mail: fünf" "Text\\nAufwand: 5 · Modell: Sonnet\\nSparmodus-Automatik: gescheitert im Sparmodus")]}" > $T/h5.json
pruefe "nach Hochstufung mit Vermerk auch bei Grenze 10 nicht mehr gewählt" '[[ -z "$(HALO_SPAR_BOARD=$T/h5.json SPAR_MAX_AUFWAND=10 zsh $S waehlen)" ]]'
# Design-Eintrag mit festem Soll und „Modell: Sonnet“ (Maintainer 11.12.2026, Beispiel QibBQ) wird genommen; mit „Modell: Opus“ nicht
{ print '{"items":['; e PVTI_d4 Feature Todo "Mail: Absenderbild: Logos größer in den Kreis (Variante A)" "$(Z '4 · Modell: Sonnet')"; print ,
  e PVTI_d5 Feature Todo "Mail: Absenderbild: Rand schärfer" "$(Z '4 · Modell: Opus')"; print ']}' } > $T/d.json
pruefe "Design-Eintrag (Absenderbild) mit Modell Sonnet wird gewählt" '[[ "$(HALO_SPAR_BOARD=$T/d.json ids)" == "PVTI_d4" ]]'
pruefe "Gegenprobe: gleicher Eintrag mit Modell Opus wird nicht gewählt" '[[ "$(HALO_SPAR_BOARD=$T/d.json ids)" != *PVTI_d5* ]]'
# Gruppen der Häufung (Maintainer 13.12.2026 über director): ganze Gruppe am Stück, Teilgruppe zusammen mit Notiz, sonst wie bisher
: > $T/vorrang.txt
{ print '{"items":['
  e PVTI_ga1 Feature Todo "Mail: Gruppe a1" "$(Z '3 · Modell: Sonnet')"; print ,
  e PVTI_ga2 Feature Todo "Mail: Gruppe a2" "$(Z '2 · Modell: Sonnet')"; print ,
  e PVTI_gb1 Feature Todo "Mail: Einzel Fehler" "$(Z '1 · Modell: Sonnet')"; print ,
  e PVTI_gc1 Feature Todo "Kalender: Teil c1" "$(Z '3 · Modell: Sonnet')"; print ,
  e PVTI_gc2 Feature Todo "Kalender: Teil c2" "$(Z '2 · Modell: Sonnet')"; print ,
  e PVTI_gc3 Feature Todo "Kalender: Teil c3 zu groß" "$(Z '8 · Modell: Opus')"; print ,
  e PVTI_gd1 Feature "In Progress" "Kalender: Teil d1 in Arbeit" "$(Z '2 · Modell: Sonnet')"; print ,
  e PVTI_gx1 Feature Todo "Chat: Einzel x" "$(Z '1 · Modell: Sonnet')"; print ,
  e PVTI_gy1 Feature Todo "Adressbuch: quer y1" "$(Z '2 · Modell: Sonnet')"; print ,
  e PVTI_gy2 Feature Todo "Chat: quer y2" "$(Z '2 · Modell: Sonnet')"
  print ']}' } > $T/g.json
H=$T/haeufung.tsv
printf '# art\tgruppe\tzahl\n' > $H
printf 'gruppe\tG1\t2\t0.5\t1\tPVTI_ga1,PVTI_ga2\tx\n' >> $H
printf 'gruppe\tG2\t3\t1\t1\tPVTI_gc1,PVTI_gc2,PVTI_gc3\tx\n' >> $H
printf 'gruppe\tG3\t2\t0.5\t1\tPVTI_gy1,PVTI_gy2\tx\n' >> $H
gids() { HALO_SPAR_BOARD=$T/g.json HALO_SPAR_HAEUFUNG=${H1:-$H} zsh $S waehlen 20 | cut -f1 | paste -sd' ' - }
alle="PVTI_ga1 PVTI_ga2 PVTI_gb1 PVTI_gc1 PVTI_gc2 PVTI_gx1 PVTI_gy1 PVTI_gy2"
pruefe "ohne Häufung: Reihenfolge wie bisher (Bereich, Titel)" '[[ "$(H1=$T/fehlt.tsv gids)" == "PVTI_gb1 PVTI_ga1 PVTI_ga2 PVTI_gc1 PVTI_gc2 PVTI_gy1 PVTI_gx1 PVTI_gy2" ]]'
pruefe "ganze Gruppe im selben Bereich (G1) steht am Stück vor dem Einzel-Fehler, danach unverändert" '[[ "$(gids)" == PVTI_ga1\ PVTI_ga2\ * ]]'
pruefe "Gegenprobe Teilgruppe: G2 (ein Mitglied zu groß) nimmt c1 und c2 trotzdem, nebeneinander" '[[ "$(gids)" == *"PVTI_gc1 PVTI_gc2"* && "$(gids)" != *PVTI_gc3* ]]'
pruefe "Gruppe über zwei Bereiche (G3) zählt nicht als ganze Gruppe, Mitglieder bleiben Kandidaten" '[[ "$(gids)" == *PVTI_gy1* && "$(gids)" == *PVTI_gy2* ]]'
pruefe "nie weniger als ohne Häufung: gleiche Menge mit und ohne Häufung" '[[ "$(gids | tr " " "\n" | sort | paste -sd" " -)" == "$(H1=$T/fehlt.tsv gids | tr " " "\n" | sort | paste -sd" " -)" ]]'
pruefe "Menge der Kandidaten ist genau die erwartete (8 Einträge)" '[[ "$(gids | tr " " "\n" | sort | paste -sd" " -)" == "$(print -r -- $alle | tr " " "\n" | sort | paste -sd" " -)" ]]'
pruefe "keine Häufungsdatei: gleiche Ausgabe wie ohne (kein Fehler)" '[[ "$(H1=$T/fehlt.tsv gids)" == "$(H1=/dev/null gids)" ]]'
# Notizen
pruefe "gruppen-notiz --trocken: nur das zu große Todo-Mitglied (c3) von G2, nicht c1/c2, nicht G1" 'o=$(HALO_SPAR_BOARD=$T/g.json HALO_SPAR_HAEUFUNG=$H zsh $S gruppen-notiz --trocken); [[ $(print -r -- "$o" | wc -l | tr -d " ") == 1 && "$o" == PVTI_gc3$'"'"'\t'"'"'"Rest der Gruppe G2 (I_gc1, I_gc2, I_gc3) für Nachtlauf/Opus"* ]]'
: > $T/aufrufe
pruefe "gruppen-notiz schreibt über board.sh notiz an c3" 'HALO_SPAR_BOARD=$T/g.json HALO_SPAR_HAEUFUNG=$H zsh $S gruppen-notiz >/dev/null && [[ $(wc -l < $T/aufrufe | tr -d " ") == 1 ]] && grep -q "^notiz PVTI_gc3 Rest der Gruppe G2 " $T/aufrufe'
print -r -- "$(jq -c '(.items[] | select(.id == "PVTI_gc3") | .body) += "\nRest der Gruppe G2 (schon)"' $T/g.json)" > $T/g2.json
: > $T/aufrufe
pruefe "Gegenprobe: schon vermerkter Rest bekommt keine zweite Notiz" 'HALO_SPAR_BOARD=$T/g2.json HALO_SPAR_HAEUFUNG=$H zsh $S gruppen-notiz >/dev/null; [[ ! -s $T/aufrufe ]]'
pruefe "ohne Häufung keine Notiz" '[[ -z "$(HALO_SPAR_BOARD=$T/g.json HALO_SPAR_HAEUFUNG=$T/fehlt.tsv zsh $S gruppen-notiz --trocken)" ]]'
printf 'gruppe\tG9\t2\t0.5\t1\tPVTI_gd1,PVTI_gc3\tx\n' > $T/h9.tsv
pruefe "Gegenprobe: Gruppe, aus der nichts passt, nimmt der Sparmodus nicht (keine Notiz); gx1 bleibt Einzelkandidat" '[[ -z "$(HALO_SPAR_BOARD=$T/g.json HALO_SPAR_HAEUFUNG=$T/h9.tsv zsh $S gruppen-notiz --trocken)" ]] && [[ "$(H1=$T/h9.tsv gids)" == *PVTI_gx1* ]]'
# Wortlaut der Regel im Auftrag: Sparmodus Punkt 5 erlaubt Design mit Sonnet, die alte Sperre ist weg
A=$HIER/tagesroutine-auftrag.md
pruefe "Auftrag: Sparmodus Punkt 5 erlaubt Design-Eintrag mit festem Soll und Modell Sonnet" 'grep -q "Design-Einträge nur, wenn ihr Soll festgelegt ist und die Aufwandszeile „Modell: Sonnet“ nennt" $A'
pruefe "Gegenprobe: die alte Sperre „kein Design-Eintrag (der Designer braucht mindestens Opus)“ steht nicht mehr da" '! grep -q "kein Design-Eintrag (der Designer braucht mindestens Opus)" $A'
# kandidaten (Ergänzungen a und c, director 14.12.2026): vollständige Liste; Design mit „Soll:“-Zeile und Mac-Messung sind Kandidaten
{ print '{"items":['
  e PVTI_kv1 Bug Todo "Menü View: Show/Hide statt Häkchen" "Soll: Text Show/Hide\\n$(Z '3 · Modell: Sonnet')"; print ,
  e PVTI_kv2 Bug Done "Mail: schon fertig" "$(Z '1 · Modell: Sonnet')"; print ,
  e PVTI_kvo Bug Todo "Fenster: Vorrang mit Opus" "$(Z '6 · Modell: Opus')"; print ,
  e PVTI_kd1 Feature Todo "Design: Griff Variante A" "Soll: Licht quer zur Länge\\n$(Z '3 · Modell: Sonnet')"; print ,
  e PVTI_km1 Bug Todo "Fenster: Ausblenden am Mac" "Braucht Mac-Messung (Bildfolge)\\n$(Z '3 · Modell: Sonnet')"; print ,
  e PVTI_kn1 Bug Todo "Kalender: normal" "$(Z '2 · Modell: Sonnet')"; print ,
  e PVTI_kh1 Bug Todo "Mail: heute schon" "$(Z '1 · Modell: Sonnet')"; print ,
  e PVTI_ko1 Feature Todo "Design: nur Opus" "Soll: x\\n$(Z '3 · Modell: Opus')"
  print ']}' } > $T/k.json
print -rl -- "PVTI_kv1 Menü View (festes Soll 1–4)" "PVTI_kv2 schon fertig" "PVTI_kvo Fenster vorsortiert" "# Kommentar" "spar: windows pruef/x" > $T/kv.txt
print -r -- "PVTI_kh1	erledigt abc" > $T/heute.txt
kand() { HALO_SPAR_BOARD=$T/k.json HALO_VORRANG=$T/kv.txt zsh $S kandidaten $T/heute.txt }
kids() { kand | cut -f1 | paste -sd' ' - }
pruefe "kandidaten: Vorrang (nur Todo) zuerst, dann waehlen, ohne Doppelte und ohne heute Bearbeitete" '[[ "$(kids)" == "PVTI_kv1 PVTI_kvo PVTI_km1 PVTI_kn1 PVTI_kd1" ]]'
pruefe "kandidaten (c): Design-Eintrag mit „Soll:“-Zeile ist Kandidat, Hinweis Bedingung 5" '[[ "$(kand)" == *"PVTI_kd1	Design mit festem Soll: zulässig (Bedingung 5)	Design: Griff Variante A"* ]]'
pruefe "kandidaten (c): Eintrag mit Mac-Messung ist Kandidat, Hinweis „wenn der Mac frei ist“" '[[ "$(kand)" == *"PVTI_km1	Mac-Messung: zulässig, wenn der Mac frei ist (mac-frei.zsh)	Fenster: Ausblenden am Mac"* ]]'
pruefe "kandidaten: Hinweis „-“, wenn nichts davon zutrifft" '[[ "$(kand)" == *"PVTI_kn1	-	Kalender: normal"* ]]'
pruefe "Gegenprobe: Design mit Modell Opus (nicht vorsortiert), Done und heute Bearbeitetes sind keine Kandidaten" '[[ "$(kids)" != *PVTI_ko1* && "$(kids)" != *PVTI_kv2* && "$(kids)" != *PVTI_kh1* ]]'
pruefe "Board nicht lesbar: Exitcode 1, keine Ausgabe" 'print kaputt > $T/kaputt.json; ! HALO_SPAR_BOARD=$T/kaputt.json HALO_VORRANG=$T/kv.txt zsh $S kandidaten $T/heute.txt && [[ -z "$(HALO_SPAR_BOARD=$T/kaputt.json zsh $S kandidaten 2>/dev/null)" ]]'
pruefe "Auftrag (c): „braucht Mac-Messung“ und „Design-Umbau“ mit festem Soll sind keine Ausschlussgründe" 'grep -q "Keine Ausschlussgründe nach diesen Bedingungen" $A && grep -q "„braucht Mac-Messung“ (Messen am Mac ist erlaubt" $A && grep -q "„Design-Umbau“ bzw. „Design“ bei einem Eintrag mit festem Soll" $A'
# Testzeit-Einträge zu oft flackernden Prüfungen (RAS_o, Maintainer 14.12.2026): „Tests: …“ mit dem Namen einer Prüfung, die in
# den letzten 7 Tagen in mindestens 5 Läufen nur durch Wiederholung grün wurde, ist Kandidat, jeder andere Tests-Eintrag nicht
FL=$T/flackern.log; : > $FL
jetzt="$(date +%F) 10:00:00"
for l in 1 2 3 4 5; do print -r -- "$jetzt	flackert	90$l	1	main	abc1234	linux (esr, 1/4)	Today-Pane: Trennstrich gleitet beim Ausblenden mit	x" >> $FL; done
for l in 1 2 3 4; do print -r -- "$jetzt	flackert	80$l	1	main	abc1234	linux (esr, 1/4)	Kalender: Monatsansicht Ganztagstermine bleiben stehen	x" >> $FL; done
{ print '{"items":['
  e PVTI_fl1 Bug Todo "Tests: Today-Pane: Trennstrich gleitet beim Ausblenden mit flackert" "$(Z '2 · Modell: Sonnet')"; print ,
  e PVTI_fl2 Bug Todo "Tests: Kalender: Monatsansicht Ganztagstermine bleiben stehen flackert" "$(Z '2 · Modell: Sonnet')"; print ,
  e PVTI_fl3 Bug Todo "Tests: Ablauf der Prüfung Today-Pane: Trennstrich gleitet beim Ausblenden mit" "$(Z '2 · Modell: Opus')"; print ,
  e PVTI_fl4 Bug Todo "Betrieb: Today-Pane: Trennstrich gleitet beim Ausblenden mit" "$(Z '2 · Modell: Sonnet')"; print ,
  e PVTI_fl5 Bug Todo "Tests: Fehlerkonsole etwas anderes" "$(Z '2 · Modell: Sonnet')"
  print ']}' } > $T/fl.json
wf() { HALO_SPAR_BOARD=$T/fl.json HALO_FLACKERN_LOG=$FL zsh $S waehlen 20 | cut -f1 | paste -sd' ' - }
pruefe "flacker: Tests-Eintrag zu einer Prüfung mit 5 Wiederholungen in 7 Tagen wird Kandidat" '[[ "$(wf)" == "PVTI_fl1" ]]'
pruefe "flacker Gegenprobe: 4 Wiederholungen, Modell Opus, Betrieb-Titel und fremder Tests-Eintrag bleiben draußen" '[[ "$(wf)" != *PVTI_fl2* && "$(wf)" != *PVTI_fl3* && "$(wf)" != *PVTI_fl4* && "$(wf)" != *PVTI_fl5* ]]'
pruefe "flacker Gegenprobe: ohne flackern.log bleibt jeder Tests-Eintrag draußen" '[[ -z "$(HALO_SPAR_BOARD=$T/fl.json HALO_FLACKERN_LOG=$T/nichts.log zsh $S waehlen 20)" ]]'
exit $F
