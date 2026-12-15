#!/bin/zsh
# Prüfung des Board-/Vorrang-Abgleichs (tests/board-abgleich.zsh) im Wegwerf-Ordner: eigenes Git-Repo, Attrappe statt board.sh
# (zählt Schreibaufrufe), keine Netzzugriffe, nichts in ~/halo-nacht oder ~/.config. Abläufe brauchen keine CI.
# Aufruf: zsh tests/board_abgleich_test.zsh   → je Fall eine Zeile OK/FEHLER, Exitcode 1 bei einem Fehler
emulate -L zsh
HIER=${0:A:h}
T=$(mktemp -d) || exit 1
[[ -n $HALO_BA_BEHALTEN ]] && print -u2 "Ordner: $T" || trap 'rm -rf $T' EXIT   # BEHALTEN zum Fehlersuchen
FEHLER=0
ok() { if eval "$2"; then print -r -- "OK      $1"; else print -r -- "FEHLER  $1"; FEHLER=1; fi }
N=$T/nacht; R=$T/repo; B=$T/berichte
A1=PVTI_lAHODEPpks4BoBQwzhAAA11; A2=PVTI_lAHODEPpks4BoBQwzhBBB22; A3=PVTI_lAHODEPpks4BoBQwzhCCC33
A4=PVTI_lAHODEPpks4BoBQwzhDDD44; A5=PVTI_lAHODEPpks4BoBQwzhEEE55; A6=PVTI_lAHODEPpks4BoBQwzhFFF66
# Attrappe: liste/archiv-zeige lesen aus $T/liste.txt, jeder andere Aufruf zählt als Schreibaufruf
cat > $T/attrappe.zsh <<'E'
#!/bin/zsh
case $1 in
  liste) cat $HALO_TEST_LISTE ;;
  archiv-zeige) grep -F "$2" $HALO_TEST_ARCHIV | head -1 ;;
  *) print -r -- "$*" >> $HALO_TEST_SCHREIB ;;
esac
E
export HALO_TEST_LISTE=$T/liste.txt HALO_TEST_ARCHIV=$T/archiv.txt HALO_TEST_SCHREIB=$T/schreib.txt
mkdir -p $N $R $B
: > $T/schreib.txt
{ print "$A1  bug  In Progress  Eins"; print "$A2  feature  Todo  Zwei"; print "$A3  bug  Todo  Drei"
  print "$A4  bug  Todo  Vier"; print "$A5  bug  Wartet auf OK  Fuenf" } > $T/liste.txt
{ print "$A6  archiviert  Done"; } > $T/archiv.txt
git -C $R init -q -b main && git -C $R config user.email t@t && git -C $R config user.name t
git -C $R commit -q --allow-empty -m "Mail: Commit ohne Kennung"
git -C $R commit -q --allow-empty -m "Mail: Leiste gerade (Board AAA11)"
git -C $R commit -q --allow-empty -m "Kalender: nur ein Teil (Board BBB22, teilweise)"
git -C $R commit -q --allow-empty -m "Adressbuch: voll ($A3)"
git -C $R commit -q --allow-empty -m "Tests: zurückgenommen pruef/rot-$A4 vorerst"
git -C $R commit -q --allow-empty -m "Tests: Nebenzweig pruef/rot-$A4 übernommen"
print -r -- "- DDD44: Ergebnis „erledigt abcdef1“ (Teil, Rest: noch offen)" > $B/2026-12-10-nachtlauf.md
print -r -- "- EEE55: Ergebnis „erledigt 1234567“" >> $B/2026-12-10-nachtlauf.md
print -r -- "- AAA11: Ergebnis „erledigt 7654321“" > $B/2026-01-01-nachtlauf.md   # zu alt
{ print "# Kommentar"; print "$A6 Erledigter Eintrag"; print "$A1 Offener Eintrag"; print "spar: windows pruef/x"
  print "PVTI_fremd_unbekannt Unbekannter Eintrag"; } > $N/vorrang.txt
touch -t 202612010000 $N/vorrang.txt

lauf() {   # [Argumente]: Ausgabe nach $T/out.txt, RC merken
  HALO_BA_NACHT=$N HALO_BA_REPO=$R HALO_BA_BERICHTE=$B HALO_BA_HEUTE=2026-12-10 HALO_BA_JETZT=$(date -j -f %F 2026-12-10 +%s 2>/dev/null || date -d 2026-12-10 +%s) \
    HALO_BOARD_CMD="zsh $T/attrappe.zsh" zsh $HIER/board-abgleich.zsh "$@" > $T/out.txt 2>$T/err.txt
  RC=$?
}
lauf
D=$N/board-abgleich-done.txt
ok "Lauf: Exitcode 0, letzte Zeile ist die Protokollzeile" '(( RC == 0 )) && [[ $(tail -1 $T/out.txt) == PROTOKOLL:* ]]'
ok "Commit mit Kennung („Board AAA11“) wird Done-Kandidat mit Commit und Quelle" 'grep -q "^$A1	[0-9a-f]\{7,\}	Commit auf main	" $D'
ok "Volle PVTI-Kennung im Commit wird Done-Kandidat" 'grep -q "^$A3	" $D'
ok "Gegenprobe: Commit ohne Kennung ergibt keinen Treffer (nur 3 Kandidaten: 1, 3, 5)" '[[ $(grep -vc "^#" $D) == 3 ]] && ! grep -q "^$A2	" $D'
ok "Gegenprobe: Teil-Commit („teilweise“) ist kein Kandidat, nur eine Notiz-Zeile" '! grep -q "^$A2	" $D && grep -q "^# Notiz: $A2 teilweise" $D'
ok "Gegenprobe: „pruef/rot-PVTI“-Commits zählen nicht; Bericht mit „Rest:“ ist nur Notiz, kein Kandidat" '! grep -q "^$A4" $D'
ok "Bericht „- EEE55: … erledigt 1234567“ wird Kandidat (Quelle Bericht), Status Wartet auf OK mitgeführt" 'grep -q "^$A5	1234567	Bericht 2026-12-10-nachtlauf.md	.*	Wartet auf OK$" $D'
ok "Gegenprobe: zu alter Bericht (älter als 14 Tage) zählt nicht" '! grep -q "7654321" $D'
ok "Ohne Schalterdatei: Markierung „wartet auf Ja des directors“, nie „Setzen erlaubt“" 'grep -q "wartet auf Ja des directors" $D && ! grep -q "Setzen erlaubt" $D'
ok "Meldung nennt jeden neuen Kandidaten mit ID, Commit, Quelle" '[[ $(grep -c "^MELDUNG director: Done-Kandidat: " $T/out.txt) == 3 ]]'
ok "Vorrang: erledigter Eintrag (archiviert) aus vorrang.txt entfernt, offener bleibt" '! grep -q "^$A6" $N/vorrang.txt && grep -q "^$A1 " $N/vorrang.txt'
ok "Vorrang: erledigter Eintrag mit Datum in vorrang-erledigt.txt, Sicherung daneben" '[[ $(cat $N/vorrang-erledigt.txt) == "2026-12-10	$A6 Erledigter Eintrag" ]] && grep -q "^$A6" $N/vorrang.txt.sicherung'
ok "Vorrang: Kommentar, spar:-Zeile und unbekannter Eintrag bleiben unberührt" 'grep -q "^# Kommentar" $N/vorrang.txt && grep -q "^spar: windows" $N/vorrang.txt && grep -q "^PVTI_fremd_unbekannt " $N/vorrang.txt'
ok "Vorrang: Datei älter als 3 Tage → Zeile „neu sortieren“, Änderungszeit trotz Umschreiben nicht erneuert" 'grep -q "^MELDUNG director: Vorrang-Liste neu sortieren (älter als 3 Tage)" $T/out.txt && [[ $(stat -f %Sm -t %Y%m%d $N/vorrang.txt 2>/dev/null || stat -c %y $N/vorrang.txt | tr -d - | cut -c1-8) == 20261201 ]]'
ok "Skript setzt nie einen Status: Attrappe zählt 0 Schreibaufrufe" '[[ ! -s $T/schreib.txt ]]'
# Zweiter Lauf: gemeldet, nicht erneut
lauf --zugestellt
ok "--zugestellt: „neu“ wird „gemeldet“, Kommentar bleibt" '! grep -q "	neu	" $D && grep -q "	gemeldet	" $D && head -1 $D | grep -q "^# Done-Kandidaten"'
lauf
ok "Zweiter Lauf: keine erneute Meldung der Kandidaten, Vorrang nicht erneut verschoben (idempotent)" '! grep -q "Done-Kandidat:" $T/out.txt && [[ $(wc -l < $N/vorrang-erledigt.txt | tr -d " ") == 1 ]] && grep -q "0 Vorrang-Zeile" $T/out.txt'
# Schalter scharf: nur Markierung
: > $N/board-abgleich-done.scharf
lauf
ok "Schalterdatei scharf: Markierung „Setzen erlaubt“, trotzdem 0 Schreibaufrufe" 'grep -q "Setzen erlaubt" $D && [[ ! -s $T/schreib.txt ]]'
rm -f $N/board-abgleich-done.scharf
# Leere Liste
print -r -- "# nur Kommentar" > $N/vorrang.txt
lauf
ok "Leere Vorrang-Liste → Zeile „Vorrang-Liste neu sortieren (leer)“" 'grep -q "^MELDUNG director: Vorrang-Liste neu sortieren (leer)" $T/out.txt'
# Frische Liste, nicht leer: keine Meldung
print -r -- "$A1 Offen" > $N/vorrang.txt; touch $N/vorrang.txt
lauf
ok "Gegenprobe: frische, nicht leere Liste → keine „neu sortieren“-Meldung" '! grep -q "neu sortieren (" $T/out.txt'
# Datei Board-Daten statt Befehl
printf '%s\t%s\n%s\t%s\n' $A1 Done $A2 Todo > $T/daten.txt
print -r -- "$A1 Eins"$'\n'"$A2 Zwei" > $N/vorrang.txt
HALO_BOARD_DATEN=$T/daten.txt lauf
ok "HALO_BOARD_DATEN: Done-Zeile verschoben, offene bleibt" '! grep -q "^$A1" $N/vorrang.txt && grep -q "^$A2" $N/vorrang.txt && grep -q "$A1 Eins" $N/vorrang-erledigt.txt'
# Board nicht lesbar
: > $T/liste.txt
lauf
ok "Board nicht lesbar: Exitcode 2, Vorrang unverändert, Protokollzeile sagt es" '(( RC == 2 )) && grep -q "nicht lesbar" $T/out.txt && grep -q "^$A2" $N/vorrang.txt'
ok "Schreibaufrufe auch dort 0" '[[ ! -s $T/schreib.txt ]]'
# Sparlauf-Ergänzung (Termin 10.12.2026 Punkt 3): Befund einer Sparrunde zu einer Vorrang-Zeile
HM=$(git -C $R rev-parse --short=8 HEAD)
git -C $R switch -q -c neben && git -C $R commit -q --allow-empty -m "nur Nebenzweig" && HN=$(git -C $R rev-parse --short=8 HEAD) && git -C $R switch -q main
{ print "# Liste"; print "$A1 Eins"; print "$A2 Zwei"; print "$A3 Drei"; print "$A4 Vier"; print "spar: windows pruef/x"; } > $N/vorrang.txt
touch -t 202612010000 $N/vorrang.txt; rm -f $N/vorrang-erledigt.txt $N/vorrang-befunde.txt; : > $T/schreib.txt
sp() { HALO_BA_NACHT=$N HALO_BA_REPO=$R HALO_BA_HEUTE=2026-12-10 HALO_BOARD_CMD="zsh $T/attrappe.zsh" zsh $HIER/board-abgleich.zsh spar "$@" > $T/out.txt 2>&1; RC=$? }
VB=$N/vorrang-befunde.txt
sp AAA11 erledigt "Fix $HM auf main, Prüfung grün"
ok "spar erledigt mit Commit auf main: Zeile weg, nach vorrang-erledigt mit Vermerk, Morgenbrief-Zeile (ID, Befund, Beleg)" \
  '(( RC == 0 )) && ! grep -q "^$A1" $N/vorrang.txt && grep -q "^2026-12-10	$A1 Eins	spar erledigt: Fix $HM" $N/vorrang-erledigt.txt && [[ $(grep "^2026-12-10	$A1	" $VB | cut -f3,5,6) == $'"'"'erledigt\tZeile entfernt\tneu'"'"' ]] && grep -q "	Fix $HM auf main" $VB'
sp BBB22 wartet "wartet auf Rückmeldung des Melders (GitHub #12)"
ok "spar wartet: Zeile weg, Morgenbrief-Zeile mit Grund" '! grep -q "^$A2" $N/vorrang.txt && grep -q "^2026-12-10	$A2	wartet	wartet auf Rückmeldung des Melders (GitHub #12)	Zeile entfernt	neu$" $VB'
sp CCC33 offen "nicht erledigt"
ok "Gegenprobe spar offen (nicht erledigt): Zeile bleibt, keine Morgenbrief-Zeile" 'grep -q "^$A3 Drei" $N/vorrang.txt && ! grep -q "	$A3	" $VB'
sp CCC33 erledigt "Fix $HN"
ok "Gegenprobe spar erledigt, Commit nur auf Nebenzweig: Zeile bleibt, Morgenbrief-Zeile nennt den Grund" 'grep -q "^$A3 Drei" $N/vorrang.txt && grep -q "^2026-12-10	$A3	erledigt	Fix $HN (Beleg nennt keinen Commit auf main)	Zeile bleibt	neu$" $VB'
sp DDD44 teilweise "Punkte 2 und 3 in $HM"
ok "spar teilweise: Zeile bleibt, Morgenbrief-Zeile „neu fassen“" 'grep -q "^$A4 Vier" $N/vorrang.txt && grep -q "^2026-12-10	$A4	teilweise	.*neu fassen.*	Zeile bleibt	neu$" $VB'
sp EEE55 erledigt "Fix $HM"
ok "spar: Kennung nicht in vorrang.txt → nichts geändert" '(( RC == 0 )) && grep -q "0 passende Zeilen" $T/out.txt && (( $(grep -c . $VB) == 4 ))'
ok "spar: Kommentar, spar:-Zeile und Änderungszeit der Liste bleiben" 'grep -q "^# Liste" $N/vorrang.txt && grep -q "^spar: windows" $N/vorrang.txt && [[ $(stat -f %Sm -t %Y%m%d $N/vorrang.txt) == 20261201 ]]'
sp AAA11 kaputt x
ok "spar: unbekannter Befund → Exitcode 2" '(( RC == 2 ))'
HALO_BA_NACHT=$N zsh $HIER/board-abgleich.zsh --befunde-gemeldet
ok "--befunde-gemeldet: alle „neu“ werden „gemeldet“" '! grep -q "	neu$" $VB && (( $(grep -c "	gemeldet$" $VB) == 4 ))'
ok "spar: nie ein Schreibaufruf am Board" '[[ ! -s $T/schreib.txt ]]'
ok "Tagesroutine reicht „vorrang“-Zeilen der Sparrunde an board-abgleich.zsh spar weiter" 'grep -q "board-abgleich.zsh} spar" $HIER/tagesroutine.sh || grep -q "spar \$vk \$vb" $HIER/tagesroutine.sh'
ok "Morgenbrief zeigt neue Vorrang-Befunde und meldet sie danach als gemeldet" 'grep -q "MB_VB=" $HIER/morgenbrief.sh && grep -q -- "--befunde-gemeldet" $HIER/morgenbrief.sh'
ok "Sparmodus-Auftrag nennt die Zeile „vorrang <Kennung> <Befund> <Beleg>“" 'grep -q "vorrang <Kennung> <erledigt|wartet|teilweise>" $HIER/tagesroutine-auftrag.md'

# Whitelist
ok "Skript enthält keinen Aufruf von status/notiz/neu/archiv/titel/text am Board" '! grep -nE "board +(status|notiz|neu|archiv|titel|text|nachtragen)( |$)" $HIER/board-abgleich.zsh | grep -v "^[0-9]*:#"'
exit $FEHLER
