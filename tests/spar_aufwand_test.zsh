# Prüfung von tests/spar-aufwand.zsh (Kandidaten der Runde ohne Mac; bis 20.12.2026 Aufwandsauswahl des Sparmodus) ohne Netz:
#   zsh tests/spar_aufwand_test.zsh
# Seit der Auswahlregel (Maintainer 20.12.2026): Kandidat ist, wessen Aufwandszeile Sonnet ergibt (Aufwand ≤ 4 oder „Modell: Sonnet“),
# keine Grenze SPAR_MAX_AUFWAND mehr; gescheitert → Notiz „Fehlversuch n: <Grund>“, beim zweiten Status Fehlgeschlagen.
emulate -L zsh
HIER=${0:A:h}; T=$(mktemp -d); trap 'rm -rf $T' EXIT; F=0
pruefe() { if eval "$2" >/dev/null 2>&1; then print "OK      $1"; else print "FEHLER  $1"; F=1; fi }
S=$HIER/spar-aufwand.zsh
# Ersatz für board.sh: schreibt Aufrufe mit Text/Notiz mit
cat > $T/board.sh <<'S'
#!/bin/zsh
print -r -- "$*" >> ${0:h}/aufrufe
S
export HALO_SPAR_BOARD_SH=$T/board.sh HALO_SPAR_BOARD=$T/b.json HALO_TAGESROUTINE_CONF=$T/leer.conf HALO_FLACKERN_LOG=$T/kein-flackern.log   # (nie das echte flackern.log)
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
pruefe "Aufwandszeile ergibt Sonnet: Aufwand ≤ 4 (auch Opus) oder Modell Sonnet; Todo, App, Zeile gültig, ohne Vermerk (Bereichsfolge)" '[[ "$(ids)" == "PVTI_op PVTI_a3 PVTI_a4 PVTI_b2 PVTI_a5 PVTI_a1" ]]'
pruefe "Aufwand 3 mit Modell Opus aufgenommen (bis Aufwand 4 immer Sonnet), Aufwand 5 mit Sonnet auch" '[[ "$(ids)" == *PVTI_op* && "$(ids)" == *PVTI_a5* ]]'
print -r -- "{\"items\":[$(e PVTI_o5 Bug Todo "Mail: Opus fünf" "$(Z '5 · Modell: Opus')"),$(e PVTI_o10 Bug Todo "Mail: Opus zehn" "$(Z '10 · Modell: Opus')")]}" > $T/o.json
pruefe "Gegenprobe: ab Aufwand 5 mit Modell Opus kein Kandidat" '[[ -z "$(HALO_SPAR_BOARD=$T/o.json zsh $S waehlen)" ]]'
print 'SPAR_MAX_AUFWAND=1' > $T/k.conf
pruefe "SPAR_MAX_AUFWAND (Umgebung und tagesroutine.conf) wirkt nicht mehr (entfallen 20.12.2026)" '[[ "$(SPAR_MAX_AUFWAND=1 ids)" == "$(ids)" && "$(HALO_TAGESROUTINE_CONF=$T/k.conf ids)" == "$(ids)" ]]'
pruefe "keine 0, kein „klein“, kein Vermerk, nichts ohne Zeile, nicht Wartet auf OK, kein Tests-Eintrag" '[[ "$(ids 20)" != *PVTI_x0* && "$(ids 20)" != *PVTI_kl* && "$(ids 20)" != *PVTI_gs* && "$(ids 20)" != *PVTI_no* && "$(ids 20)" != *PVTI_ok* && "$(ids 20)" != *PVTI_te* ]]'
pruefe "Höchstens <Anzahl>" '[[ "$(ids 2)" == "PVTI_op PVTI_a3" ]]'
pruefe "Zeile mit „· wartet auf <Kennung>“ wird nie gewählt" '[[ "$(ids 20)" != *PVTI_wa* ]]'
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
# Fehlversuch (Maintainer 20.12.2026: „2 Fehlversuche → Fehlgeschlagen“; Lücke 7: Notiz „Fehlversuch n: <Grund>“, höchste Nummer lesen)
# Seit 20.12.2026 nur ein Weg (W7): spar-aufwand.zsh fehlversuch leitet an tests/fehlversuch.zsh neu … sparmodus weiter
# (Protokoll und Morgenbrief-Datei hier in $T, nie die echten)
export LOG=$T/fv.log HALO_FV_DATEI=$T/fehlgeschlagen.md HALO_PUSH_TROCKEN=1
: > $T/aufrufe
pruefe "fehlversuch: erste Notiz „Fehlversuch 1: <Grund> (sparmodus, <Zeit>)“ über fehlversuch.zsh, Status In Progress, Aufwandszeile bleibt" 'HALO_HEUTE=2026-12-20 zsh $S fehlversuch PVTI_a3 "Prüfung rot" && grep -qx "notiz PVTI_a3 Fehlversuch 1: Prüfung rot (sparmodus, 2026-12-20 00:00)" $T/aufrufe && grep -qx "status PVTI_a3 arbeit" $T/aufrufe && ! grep -q "fehlgeschlagen" $T/aufrufe && ! grep -q "^text" $T/aufrufe && [[ ! -s $T/fehlgeschlagen.md ]]'
: > $T/aufrufe; print -r -- "{\"items\":[$(e PVTI_f1 Bug Todo "Mail: einmal" "Text\nAufwand: 3 · Modell: Sonnet\n\nFehlversuch 1: rot (2026-12-19)")]}" > $T/f1.json
pruefe "fehlversuch: zweiter Fehlversuch → Notiz „Fehlversuch 2“, Status Fehlgeschlagen und Zeile für den Morgenbrief" 'HALO_SPAR_BOARD=$T/f1.json HALO_HEUTE=2026-12-20 zsh $S fehlversuch PVTI_f1 && grep -qx "notiz PVTI_f1 Fehlversuch 2: ohne Grund (sparmodus, 2026-12-20 00:00)" $T/aufrufe && grep -qx "status PVTI_f1 fehlgeschlagen" $T/aufrufe && ! grep -q "status PVTI_f1 arbeit" $T/aufrufe && grep -q "| fehlgeschlagen | PVTI_f1 | Mail: einmal |" $T/fehlgeschlagen.md'
: > $T/aufrufe; print -r -- "{\"items\":[$(e PVTI_f3 Bug Todo "Mail: drei Mal" "Text\nFehlversuch 3: x (2026-12-18)\nFehlversuch 1: y (2026-12-10)")]}" > $T/f3.json
pruefe "fehlversuch: höchste Nummer lesen, nicht zählen (3 vorhanden → 4)" 'HALO_SPAR_BOARD=$T/f3.json zsh $S fehlversuch PVTI_f3 z && grep -q "^notiz PVTI_f3 Fehlversuch 4: z " $T/aufrufe'
: > $T/aufrufe
pruefe "fehlversuch: Eintrag fehlt → Exit ≠ 0, keine Notiz" '! zsh $S fehlversuch PVTI_gibtsnicht && [[ ! -s $T/aufrufe ]]'
: > $T/aufrufe
pruefe "hochstufen ist der alte Name und tut dasselbe (Notiz Fehlversuch, kein Aufwand + 2)" 'zsh $S hochstufen PVTI_a4 && grep -q "^notiz PVTI_a4 Fehlversuch 1: " $T/aufrufe && ! grep -q "^text" $T/aufrufe'
# Altvermerk „Sparmodus-Automatik: gescheitert“ (bis zur einmaligen Umstellung beim Wechsel, Lücke 13) bleibt draußen
print -r -- "{\"items\":[$(e PVTI_h5 Bug Todo "Mail: fünf" "Text\\nAufwand: 5 · Modell: Sonnet\\nSparmodus-Automatik: gescheitert im Sparmodus")]}" > $T/h5.json
pruefe "Altvermerk „Sparmodus-Automatik: gescheitert“: nicht gewählt" '[[ -z "$(HALO_SPAR_BOARD=$T/h5.json zsh $S waehlen)" ]]'
# Design-Eintrag mit festem Soll und „Modell: Sonnet“ (Maintainer 11.12.2026, Beispiel QibBQ) wird genommen; mit „Modell: Opus“
# seit 20.12.2026 bis Aufwand 4 auch (Modell nach der Aufwandszeile), ab 5 nicht
{ print '{"items":['; e PVTI_d4 Feature Todo "Mail: Absenderbild: Logos größer in den Kreis (Variante A)" "$(Z '4 · Modell: Sonnet')"; print ,
  e PVTI_d5 Feature Todo "Mail: Absenderbild: Rand schärfer" "$(Z '4 · Modell: Opus')"; print ,
  e PVTI_d6 Feature Todo "Mail: Absenderbild: Schatten" "$(Z '6 · Modell: Opus')"; print ']}' } > $T/d.json
pruefe "Design-Eintrag (Absenderbild) mit Modell Sonnet und mit Aufwand 4 und Modell Opus wird gewählt" '[[ "$(HALO_SPAR_BOARD=$T/d.json ids)" == "PVTI_d4 PVTI_d5" ]]'
pruefe "Gegenprobe: Design-Eintrag mit Aufwand 6 und Modell Opus wird nicht gewählt" '[[ "$(HALO_SPAR_BOARD=$T/d.json ids)" != *PVTI_d6* ]]'
# Auswahlregel (AGENTS.md „Aufgabenliste“, Maintainer 16.12.2026): Gruppe mit „In Progress“ zuerst, Gruppen nach Bereich am Stück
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
gids() { HALO_SPAR_BOARD=$T/g.json zsh $S waehlen 20 | cut -f1 | paste -sd' ' - }
pruefe "Auswahlregel: Gruppe mit In Progress (Kalender) zuerst, darin In Progress vor Todo, dann Bereichsfolge, Gruppen am Stück" '[[ "$(gids)" == "PVTI_gd1 PVTI_gc1 PVTI_gc2 PVTI_gb1 PVTI_ga1 PVTI_ga2 PVTI_gy1 PVTI_gx1 PVTI_gy2" ]]'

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
print -r -- "PVTI_kh1	erledigt abc" > $T/heute.txt
kand() { HALO_SPAR_BOARD=$T/k.json zsh $S kandidaten $T/heute.txt }
kids() { kand | cut -f1 | paste -sd' ' - }
pruefe "kandidaten: Reihenfolge von waehlen, ohne heute Bearbeitete" '[[ "$(kids)" == "PVTI_kn1 PVTI_kd1 PVTI_ko1 PVTI_km1 PVTI_kv1" ]]'
pruefe "kandidaten (c): Design-Eintrag mit „Soll:“-Zeile ist Kandidat, Hinweis Bedingung 5" '[[ "$(kand)" == *"PVTI_kd1	Design mit festem Soll: zulässig (Bedingung 5)	Design: Griff Variante A"* ]]'
pruefe "kandidaten (c): Eintrag mit Mac-Messung ist Kandidat, Hinweis „wenn der Mac frei ist“" '[[ "$(kand)" == *"PVTI_km1	Mac-Messung: zulässig, wenn der Mac frei ist (mac-frei.zsh)	Fenster: Ausblenden am Mac"* ]]'
pruefe "kandidaten: Hinweis „-“, wenn nichts davon zutrifft" '[[ "$(kand)" == *"PVTI_kn1	-	Kalender: normal"* ]]'
pruefe "Gegenprobe: Eintrag mit Aufwand 6 und Opus, Done und heute Bearbeitetes sind keine Kandidaten (Design Aufwand 3 Opus schon)" '[[ "$(kids)" == *PVTI_ko1* && "$(kids)" != *PVTI_kvo* && "$(kids)" != *PVTI_kv2* && "$(kids)" != *PVTI_kh1* ]]'
pruefe "Board nicht lesbar: Exitcode 1, keine Ausgabe" 'print kaputt > $T/kaputt.json; ! HALO_SPAR_BOARD=$T/kaputt.json zsh $S kandidaten $T/heute.txt && [[ -z "$(HALO_SPAR_BOARD=$T/kaputt.json zsh $S kandidaten 2>/dev/null)" ]]'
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
  e PVTI_fl3 Bug Todo "Tests: Ablauf der Prüfung Today-Pane: Trennstrich gleitet beim Ausblenden mit" "$(Z '6 · Modell: Opus')"; print ,
  e PVTI_fl4 Bug Todo "Betrieb: Today-Pane: Trennstrich gleitet beim Ausblenden mit" "$(Z '2 · Modell: Sonnet')"; print ,
  e PVTI_fl5 Bug Todo "Tests: Fehlerkonsole etwas anderes" "$(Z '2 · Modell: Sonnet')"
  print ']}' } > $T/fl.json
wf() { HALO_SPAR_BOARD=$T/fl.json HALO_FLACKERN_LOG=$FL zsh $S waehlen 20 | cut -f1 | paste -sd' ' - }
pruefe "flacker: Tests-Eintrag zu einer Prüfung mit 5 Wiederholungen in 7 Tagen wird Kandidat" '[[ "$(wf)" == "PVTI_fl1" ]]'
pruefe "flacker Gegenprobe: 4 Wiederholungen, Aufwand 6 mit Modell Opus, Betrieb-Titel und fremder Tests-Eintrag bleiben draußen" '[[ "$(wf)" != *PVTI_fl2* && "$(wf)" != *PVTI_fl3* && "$(wf)" != *PVTI_fl4* && "$(wf)" != *PVTI_fl5* ]]'
pruefe "flacker Gegenprobe: ohne flackern.log bleibt jeder Tests-Eintrag draußen" '[[ -z "$(HALO_SPAR_BOARD=$T/fl.json HALO_FLACKERN_LOG=$T/nichts.log zsh $S waehlen 20)" ]]'
# kritisch (Lücke 5, Maintainer 20.12.2026): nur offene Einträge mit der Zeile „Kritisch: ja“
{ print '{"items":['
  e PVTI_kr1 Bug Todo "Mail: Absturz" "Text\nKritisch: ja\n$(Z '6 · Modell: Opus')"; print ,
  e PVTI_kr2 Bug "In Progress" "Kalender: Datenverlust" "Kritisch: ja"; print ,
  e PVTI_kr3 Bug Done "Mail: alt" "Kritisch: ja"; print ,
  e PVTI_kr4 Bug Todo "Mail: nur erwähnt" "Ist das Kritisch: ja oder nein?"; print ,
  e PVTI_kr5 Bug Todo "Mail: nein" "Kritisch: nein"
  print ']}' } > $T/kr.json
pruefe "kritisch: offene Einträge mit eigener Zeile „Kritisch: ja“ (Todo, In Progress), nichts sonst" '[[ "$(HALO_SPAR_BOARD=$T/kr.json zsh $S kritisch | cut -f1 | paste -sd" " -)" == "PVTI_kr1 PVTI_kr2" ]]'
pruefe "kritisch: Board nicht lesbar → Exitcode 1" '! HALO_SPAR_BOARD=$T/kaputt.json zsh $S kritisch'
exit $F
