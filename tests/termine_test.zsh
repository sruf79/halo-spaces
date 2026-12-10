# Prüfung der Termin-Helfer (tests/lauf-hilfen.zsh: termin_eintragen, termin_abhaken, termine_offen) ohne Claude,
# ohne Netz, im Wegwerf-Ordner; die echte ~/halo-nacht/termine.txt bleibt unberührt (HALO_TERMINE).
# Aufruf: zsh tests/termine_test.zsh   → je Fall eine Zeile OK/FEHLER, Exitcode 1 bei einem Fehler
emulate -L zsh
HIER=${0:A:h}
T=$(mktemp -d) || exit 1
trap 'rm -rf $T' EXIT
FEHLER=0
ok() { print "OK      $1" }
fehler() { print "FEHLER  $1"; FEHLER=1 }
pruefe() { # <Name> <Befehl …>: Erfolg = Exitcode 0
  local n=$1; shift
  if eval "$@" >/dev/null 2>&1; then ok $n; else fehler $n; fi
}
neu() {   # frische Umgebung je Fall
  rm -f $T/termine.txt
  export HALO_TERMINE=$T/termine.txt LOG=$T/lauf.log HALO_JETZT=2026-12-01T22:07+01:00 HALO_PUSH_TROCKEN=1
  : > $LOG
}
TAB=$'\t'
source $HIER/lauf-hilfen.zsh

neu
pruefe "Standard-Datei ist ~/halo-nacht/termine.txt" '[[ $(unset HALO_TERMINE; termine_datei) == $HOME/halo-nacht/termine.txt ]]'
aus=$(termin_eintragen 2026-12-01T22:00+01:00 neon "Übergabe-Datei schreiben" "Fable-Plan Posten 9"); rc=$?
pruefe "eintragen: Exitcode 0, eine Zeile Ausgabe" '(( rc == 0 )) && [[ $aus != *$'"'"'\n'"'"'* && $aus == "Termin eingetragen: 2026-12-01T22:00+01:00 neon – Übergabe-Datei schreiben" ]]'
pruefe "eintragen: fünf Felder mit Tab, Status offen" '[[ $(<$HALO_TERMINE) == "2026-12-01T22:00+01:00${TAB}neon${TAB}Übergabe-Datei schreiben${TAB}Fable-Plan Posten 9${TAB}offen" ]]'
aus=$(termin_eintragen 2026-12-01T22:00+01:00 neon "Übergabe-Datei schreiben" "andere Quelle"); rc=$?
pruefe "eintragen: gleiche Zeit, wer und was kein zweites Mal (Exitcode 0, Hinweis)" '(( rc == 0 )) && [[ $aus == "Termin schon eingetragen: "* ]] && [[ $(wc -l < $HALO_TERMINE) -eq 1 ]]'
pruefe "eintragen: andere Sitzung zur selben Zeit ist kein Doppel" 'termin_eintragen 2026-12-01T22:00+01:00 director "Übergabe-Datei schreiben" Plan && [[ $(wc -l < $HALO_TERMINE) -eq 2 ]]'
pruefe "eintragen: Zeit ohne Zone abgelehnt" '! termin_eintragen 2026-12-01T22:00 neon x Plan'
pruefe "eintragen: Tippfehler in der Zeit abgelehnt" '! termin_eintragen morgen neon x Plan'
pruefe "eintragen: fehlende Quelle abgelehnt" '! termin_eintragen 2026-12-01T23:00+01:00 neon x'
pruefe "eintragen: Tab im Text abgelehnt" '! termin_eintragen 2026-12-01T23:00+01:00 neon "a${TAB}b" Plan'
pruefe "eintragen: nach den Ablehnungen zwei Zeilen" '[[ $(wc -l < $HALO_TERMINE) -eq 2 ]]'

neu
termin_eintragen 2026-12-01T22:00+01:00 neon "Übergabe-Datei schreiben" Plan >/dev/null
termin_eintragen 2026-12-01T22:00+01:00 neon "Messpunkt Kontingent" Plan >/dev/null
termin_eintragen 2026-12-02T09:30+01:00 director "Plan-Runde prüfen" Plan >/dev/null
aus=$(termin_abhaken Übergabe); rc=$?
pruefe "abhaken per Suchmuster: erledigt mit Wiener Uhrzeit" '(( rc == 0 )) && grep -qx "2026-12-01T22:00+01:00${TAB}neon${TAB}Übergabe-Datei schreiben${TAB}Plan${TAB}erledigt 22:07" $HALO_TERMINE'
pruefe "abhaken: eine Zeile Ausgabe" '[[ $aus == "Termin erledigt 22:07: 2026-12-01T22:00+01:00 neon – Übergabe-Datei schreiben" ]]'
pruefe "abhaken: übrige Zeilen bleiben offen" '[[ $(grep -c "${TAB}offen$" $HALO_TERMINE) == 2 ]]'
aus=$(termin_abhaken 2026-12-01T22:00+01:00 2>&1); rc=$?
pruefe "abhaken per Zeit: nur noch ein offener passt, wird erledigt" '(( rc == 0 )) && grep -q "Messpunkt Kontingent${TAB}Plan${TAB}erledigt 22:07$" $HALO_TERMINE'
pruefe "abhaken: schon erledigter Termin wird nicht nochmals gefunden" '! termin_abhaken Übergabe'
aus=$(termin_abhaken Plan-Runde "entfällt Maintainer hat abgesagt"); rc=$?
pruefe "abhaken mit „entfällt <Grund>“" '(( rc == 0 )) && grep -q "Plan-Runde prüfen${TAB}Plan${TAB}entfällt Maintainer hat abgesagt$" $HALO_TERMINE && [[ $aus == "Termin entfällt (Maintainer hat abgesagt): "* ]]'

neu
termin_eintragen 2026-12-01T22:00+01:00 neon "Übergabe A" Plan >/dev/null
termin_eintragen 2026-12-01T22:30+01:00 neon "Übergabe B" Plan >/dev/null
aus=$(termin_abhaken Übergabe 2>&1); rc=$?
pruefe "abhaken: mehrdeutiges Muster abgelehnt, nichts geändert, Treffer genannt" '(( rc != 0 )) && [[ $(grep -c "${TAB}offen$" $HALO_TERMINE) == 2 && $aus == *"Übergabe A"* && $aus == *"Übergabe B"* ]]'
pruefe "abhaken: kein Treffer abgelehnt" '! termin_abhaken gibtsnicht'
pruefe "abhaken: „entfällt“ ohne Grund abgelehnt" '! termin_abhaken "Übergabe A" entfällt'
pruefe "abhaken: unbekannter Status abgelehnt" '! termin_abhaken "Übergabe A" "vielleicht später"'
pruefe "abhaken: nach den Ablehnungen beide offen" '[[ $(grep -c "${TAB}offen$" $HALO_TERMINE) == 2 ]]'
pruefe "abhaken ohne Datei: Fehler, keine Datei angelegt" '(rm -f $HALO_TERMINE; ! termin_abhaken x) && [[ ! -e $HALO_TERMINE ]]'

# termine_offen <von> <bis>: offene Termine im Zeitraum (für den Morgenbrief), Kommentar und kaputte Zeilen zählen nicht
neu
printf '%s\n' "# Kopf" "" "kaputt ohne Tabs" \
  "2026-11-30T22:00+01:00${TAB}neon${TAB}Vorgestern${TAB}Plan${TAB}offen" \
  "2026-12-01T22:00+01:00${TAB}neon${TAB}Übergabe${TAB}Plan${TAB}offen" \
  "2026-12-01T21:00+00:00${TAB}director${TAB}Spät in UTC${TAB}Plan${TAB}offen" \
  "2026-12-01T10:00+01:00${TAB}comms${TAB}Erledigt${TAB}Plan${TAB}erledigt 10:05" \
  "2026-12-02T00:30+01:00${TAB}neon${TAB}Heute${TAB}Plan${TAB}offen" > $HALO_TERMINE
aus=$(termine_offen 2026-12-01T00:00+01:00 2026-12-02T00:00+01:00)
pruefe "offen: nur offene im Zeitraum, nach Zeit, Wiener Uhrzeit" '[[ $aus == $(print -l "01.12. 22:00 neon: Übergabe" "01.12. 22:00 director: Spät in UTC") ]]'
pruefe "offen: ohne Datei leer, Exitcode 0" '[[ -z $(HALO_TERMINE=$T/gibtsnicht termine_offen 2026-12-01T00:00+01:00 2026-12-02T00:00+01:00) ]]'

# Letzte Zeile ohne Zeilenende: neue Zeile klebt nicht an
neu
printf '%s' "2026-12-01T20:00+01:00${TAB}neon${TAB}Ohne Ende${TAB}Plan${TAB}offen" > $HALO_TERMINE
termin_eintragen 2026-12-01T23:00+01:00 neon "Neu dran" Plan >/dev/null
pruefe "eintragen: fehlendes Zeilenende am Dateiende ergänzt, zwei eigene Zeilen" '[[ $(wc -l < $HALO_TERMINE) -eq 2 && $(sed -n 2p $HALO_TERMINE) == "2026-12-01T23:00+01:00${TAB}neon${TAB}Neu dran${TAB}Plan${TAB}offen" ]]'
termin_eintragen 2026-12-01T23:30+01:00 neon "Noch einer" Plan >/dev/null
pruefe "eintragen: mit Zeilenende am Ende keine Leerzeile" '[[ $(wc -l < $HALO_TERMINE) -eq 3 && -z $(grep -c "^$" $HALO_TERMINE | grep -v "^0$") ]]'

# Unlesbare Zeilen: Leser melden sie wie der Wecker an neon (je Zeile und Tag einmal, Vermerk in wecker-stand.tsv),
# ohne dass sich Ausgabe oder Exitcode ändern. Gegenprobe: alter Stand meldete nichts.
neu
export HALO_T_SYNC=1 HALO_WECKER_STAND=$T/stand.tsv
rm -f $HALO_WECKER_STAND
printf '%s\n' "kaputt ohne Tabs" "morgen${TAB}neon${TAB}Zeit falsch${TAB}Plan${TAB}offen" "# Kommentar" "" \
  "2026-12-01T22:00+01:00${TAB}neon${TAB}Gesund${TAB}Plan${TAB}offen" > $HALO_TERMINE
aus=$(termine_offen 2026-12-01T00:00+01:00 2026-12-02T00:00+01:00); rc=$?
pruefe "unlesbar: Ausgabe und Exitcode der Leser unverändert" '(( rc == 0 )) && [[ $aus == "01.12. 22:00 neon: Gesund" ]]'
pruefe "unlesbar: beide Zeilen an neon gemeldet (Kommentar und Leerzeile nicht)" '[[ $(grep -c "an_neon Termin-Leser" $LOG) == 2 && $(<$LOG) == *"(nicht fünf Felder mit Tab)"*"kaputt ohne Tabs"* && $(<$LOG) == *"(Zeit nicht lesbar)"*"morgen | neon | Zeit falsch"* ]]'
pruefe "unlesbar: Vermerke je Zeile mit Tag in wecker-stand.tsv" '[[ $(grep -c "^2026-12-01${TAB}termin-unlesbar${TAB}" $HALO_WECKER_STAND) == 2 ]]'
: > $LOG
termine_offen 2026-12-01T00:00+01:00 2026-12-02T00:00+01:00 >/dev/null
termin_abhaken Gesund >/dev/null
pruefe "unlesbar: je Zeile und Tag nur einmal (auch über abhaken)" '[[ ! -s $LOG ]] && [[ $(grep -c termin-unlesbar $HALO_WECKER_STAND) == 2 ]]'
HALO_JETZT=2026-12-02T10:00+01:00 termine_offen 2026-12-01T00:00+01:00 2026-12-02T00:00+01:00 >/dev/null
pruefe "unlesbar: am nächsten Tag wieder" '[[ $(grep -c "an_neon Termin-Leser" $LOG) == 2 ]]'
neu
printf '%s\n' "kaputt" "2026-12-01T22:00+01:00${TAB}neon${TAB}Gesund${TAB}Plan${TAB}offen" > $HALO_TERMINE
rm -f $HALO_WECKER_STAND
HALO_T_STAND=/gibt/es/nicht termin_abhaken Gesund >/dev/null; rc=$?
pruefe "unlesbar: abhaken meldet ebenfalls, Zeile wird abgehakt, Exitcode 0" '(( rc == 0 )) && grep -q "Gesund${TAB}Plan${TAB}erledigt" $HALO_TERMINE && grep -q "kaputt" $LOG'
neu
print -r -- "kaputt" > $HALO_TERMINE
HALO_WECKER_STAND=/gibt/es/nicht/stand.tsv termine_offen 2026-12-01T00:00+01:00 2026-12-02T00:00+01:00 >/dev/null; rc=$?
pruefe "unlesbar: Stand-Ordner fehlt, kein Abbruch, keine Meldung" '(( rc == 0 )) && [[ ! -s $LOG ]]'
# Sicherung: ohne Trockenlauf und mit Wegwerf-Datei startet der Leser nie eine Sitzung (Attrappe „claude“ schreibt eine Marke)
mkdir -p $T/bin; print -r -- '#!/bin/sh\ntouch "$HALO_MARKE"' > $T/bin/claude; chmod +x $T/bin/claude
neu; unset HALO_PUSH_TROCKEN
print -r -- "kaputt" > $HALO_TERMINE
rm -f $T/marke $HALO_WECKER_STAND
PATH=$T/bin:$PATH HALO_MARKE=$T/marke HALO_NEON_STAND=/nicht/da HALO_UEBERSPRUNGEN_LOG=$T/ue.log termine_offen 2026-12-01T00:00+01:00 2026-12-02T00:00+01:00 >/dev/null
pruefe "unlesbar: Wegwerf-Datei ohne Trockenlauf startet keine Sitzung (keine Meldung, kein claude)" '[[ ! -e $T/marke && ! -s $LOG ]]'
neu
w=$(termin_eintragen 2026-12-01T23:00+01:00 orga "Stufe-1-Bau der Kopien" Plan 2>&1 >/dev/null); rc=$?
pruefe "eintragen: Bau-Text mit Wer orga warnt (stderr), trägt trotzdem ein, Exitcode 0" '(( rc == 0 )) && [[ $w == "Warnung: "*"Wer ist aber „orga“"* ]] && grep -q "Stufe-1-Bau" $HALO_TERMINE'
pruefe "eintragen: Wer neon mit Bau-Text warnt nicht" '[[ -z $(termin_eintragen 2026-12-01T23:10+01:00 neon "Bau der Kopien" Plan 2>&1 >/dev/null) ]]'
pruefe "eintragen: Prüf-/Lesezeile mit Wer orga warnt nicht" '[[ -z $(termin_eintragen 2026-12-01T23:20+01:00 orga "Release-Notizen gegenlesen" Plan 2>&1 >/dev/null) && -z $(termin_eintragen 2026-12-01T23:30+01:00 orga "Tests prüfen" Plan 2>&1 >/dev/null) ]]'
unset HALO_T_SYNC HALO_WECKER_STAND
exit $FEHLER
