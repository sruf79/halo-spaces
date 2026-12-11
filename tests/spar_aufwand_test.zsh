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
export HALO_SPAR_BOARD_SH=$T/board.sh HALO_SPAR_BOARD=$T/b.json HALO_VORRANG=$T/vorrang.txt HALO_TAGESROUTINE_CONF=$T/leer.conf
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
# Wortlaut der Regel im Auftrag: Sparmodus Punkt 5 erlaubt Design mit Sonnet, die alte Sperre ist weg
A=$HIER/tagesroutine-auftrag.md
pruefe "Auftrag: Sparmodus Punkt 5 erlaubt Design-Eintrag mit festem Soll und Modell Sonnet" 'grep -q "Design-Einträge nur, wenn ihr Soll festgelegt ist und die Aufwandszeile „Modell: Sonnet“ nennt" $A'
pruefe "Gegenprobe: die alte Sperre „kein Design-Eintrag (der Designer braucht mindestens Opus)“ steht nicht mehr da" '! grep -q "kein Design-Eintrag (der Designer braucht mindestens Opus)" $A'
exit $F
