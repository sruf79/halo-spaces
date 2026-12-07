# Prüfung des Weckers und der Sperrfenster (tests/lauf-hilfen.zsh: wecker_pruefen, wecker_schalter, mac_frei_bis,
# vorrang_*, sitzung_datei) ohne Claude, ohne Netz, im Wegwerf-Ordner; nichts in ~/halo-nacht wird berührt.
# Aufruf: zsh tests/wecker_test.zsh   → je Fall eine Zeile OK/FEHLER, Exitcode 1 bei einem Fehler
emulate -L zsh
HIER=${0:A:h}
T=$(mktemp -d) || exit 1
trap 'rm -rf $T' EXIT
FEHLER=0
ok() { print "OK      $1" }
fehler() { print "FEHLER  $1"; FEHLER=1 }
pruefe() { local n=$1; shift; if eval "$@" >/dev/null 2>&1; then ok $n; else fehler $n; fi }
TAB=$'\t'
source $HIER/lauf-hilfen.zsh
neu() {   # frische Umgebung je Fall: <ISO-Zeit> [<Schalter>]
  rm -rf $T/n; mkdir -p $T/n
  export HALO_NACHT_DIR=$T/n HALO_TERMINE=$T/n/termine.txt LOG=$T/lauf.log HALO_JETZT=$1 HALO_PAUSEN_DATEI=$T/n/pausen.txt
  export HALO_WECKER_NEON_MIN=30 HALO_WECKER_MAC_FREI=1 HALO_WECKER_RELEASE=0 HALO_WECKER_RELEASE_ZEIT=0 HALO_PUSH_TROCKEN=1
  print -r -- ${2:-trocken} > $T/n/wecker.txt
  : > $LOG
}
wlog() { cat $T/n/wecker.log 2>/dev/null }
zahl() { local z; z=$(grep -c -- "$1" $T/n/wecker.log 2>/dev/null); print ${z:-0} }

# --- Schalter ---
neu 2026-12-05T10:00+01:00
pruefe "Schalter: ohne Datei aus" '[[ $(HALO_WECKER_SCHALTER=$T/fehlt wecker_schalter) == aus ]]'
print -rl -- "# Kommentar" "trocken seit Sa" > $T/n/wecker.txt
pruefe "Schalter: erstes Wort nach Kommentar (trocken)" '[[ $(wecker_schalter) == trocken ]]'
print -r -- "vielleicht" > $T/n/wecker.txt
pruefe "Schalter: Unbekanntes gilt als aus" '[[ $(wecker_schalter) == aus ]]'
termin_eintragen 2026-12-05T09:30+01:00 neon "Übergabe lesen" Plan >/dev/null
wecker_pruefen $T
pruefe "aus: nichts mitgeschrieben, kein Stand" '[[ ! -e $T/n/wecker.log && ! -e $T/n/wecker-stand.tsv ]]'

# --- A: Anstoß an neon ---
neu 2026-12-05T10:00+01:00
termin_eintragen 2026-12-05T09:30+01:00 neon "Übergabe lesen" Plan >/dev/null
termin_eintragen 2026-12-05T09:45+01:00 Neon "Kopien prüfen" Plan >/dev/null
termin_eintragen 2026-12-05T11:00+01:00 neon "später fällig" Plan >/dev/null
termin_eintragen 2026-12-05T09:00+01:00 director "nicht für neon" Plan >/dev/null
termin_eintragen 2026-12-04T17:00+01:00 neon "von gestern" Plan >/dev/null
wecker_pruefen $T
pruefe "A: trocken schreibt „würde senden“ an neon" '[[ $(wlog) == *"trocken an neon: würde senden"* ]]'
pruefe "A: beide fälligen neon-Termine gebündelt in einer Nachricht" '(( $(zahl "trocken an neon") == 1 )) && [[ $(wlog) == *"09:30 neon: Übergabe lesen"*"09:45 Neon: Kopien prüfen"* ]]'
pruefe "A: nicht fällig, fremde Sitzung und gestern nicht dabei" '[[ $(wlog) != *"später fällig"* && $(wlog) != *"nicht für neon"* && $(wlog) != *"von gestern"* ]]'
pruefe "A: Vermerk vor dem Senden (2 Termine, 1 Nachricht)" '(( $(grep -c "${TAB}anstoss${TAB}" $T/n/wecker-stand.tsv) == 2 && $(grep -c "anstoss-nachricht" $T/n/wecker-stand.tsv) == 1 ))'
HALO_JETZT=2026-12-05T10:05+01:00 wecker_pruefen $T
pruefe "A: kein zweiter Anstoß für dieselben Termine" '(( $(zahl "trocken an neon") == 1 ))'
termin_eintragen 2026-12-05T10:02+01:00 neon "neu dazu" Plan >/dev/null
HALO_JETZT=2026-12-05T10:05+01:00 wecker_pruefen $T
pruefe "A: neuer fälliger Termin → nur er im nächsten Anstoß" '(( $(zahl "trocken an neon") == 2 )) && [[ $(tail -1 $T/n/wecker.log) == *"neu dazu"* && $(tail -1 $T/n/wecker.log) != *"Übergabe lesen"* ]]'
termin_abhaken "Kopien prüfen" >/dev/null
HALO_JETZT=2026-12-05T11:05+01:00 wecker_pruefen $T
pruefe "A: 60 Min. nach dem Anstoß noch offen → einmal an director, Abgehaktes nicht" '[[ $(wlog) == *"an director"*"Übergabe lesen"* && $(grep "trocken an director" $T/n/wecker.log) != *"Kopien prüfen"* ]]'
HALO_JETZT=2026-12-05T11:30+01:00 wecker_pruefen $T
pruefe "A: Meldung an director nur einmal je Termin" '(( $(grep -c "an director.*Übergabe lesen" $T/n/wecker.log) == 1 ))'

neu 2026-12-05T10:00+01:00
termin_eintragen 2026-12-05T09:30+01:00 neon "Übergabe lesen" Plan >/dev/null
HALO_WECKER_NEON_MIN=10 wecker_pruefen $T
pruefe "A: neon erst 10 Min. untätig → kein Anstoß" '(( $(zahl "trocken an neon") == 0 ))'
HALO_WECKER_NEON_MIN=- wecker_pruefen $T
pruefe "A: neon arbeitet → kein Anstoß" '(( $(zahl "trocken an neon") == 0 ))'
HALO_WECKER_RELEASE=1 wecker_pruefen $T
pruefe "A: Release läuft → kein Anstoß" '(( $(zahl "trocken an neon") == 0 ))'
print -r -- "2026-12-05 09:58:00 warte: Claude-Sitzung 904fd5df arbeitet gerade am Repo" > $T/n/2026-12-05-tagesroutine.log
wecker_pruefen $T
pruefe "A: Tagesroutine wartet auf Claude-Sitzung → kein Anstoß" '(( $(zahl "trocken an neon") == 0 ))'
rm $T/n/2026-12-05-tagesroutine.log
pause_setzen wecker 2026-12-05T12:00+01:00 Probe >/dev/null 2>&1
wecker_pruefen $T
pruefe "A: Pause wecker → nichts" '(( $(zahl "trocken an neon") == 0 ))'
rm -f $T/n/pausen.txt
wecker_pruefen $T
pruefe "A: danach Anstoß" '(( $(zahl "trocken an neon") == 1 ))'

neu 2026-12-05T21:40+01:00
termin_eintragen 2026-12-05T21:00+01:00 neon "abends" Plan >/dev/null
wecker_pruefen $T
pruefe "Ruhe 21:30–09:00: Termin von heute löst keinen Tages-Anstoß aus (Nachtmeldung statt dessen)" '(( $(zahl "Termine bis morgen 09:00") == 1 && $(grep -c "anstoss-nachricht" $T/n/wecker-stand.tsv) == 0 ))'

# --- Nacht: Termine bis morgen 09:00, überfällige, nur an neon, Nachtlauf-Schutz ---
neu 2026-12-05T21:40+01:00
termin_eintragen 2026-12-06T08:30+01:00 neon "morgen früh" Plan >/dev/null
termin_eintragen 2026-12-06T09:30+01:00 neon "morgen nach neun" Plan >/dev/null
termin_eintragen 2026-12-06T08:00+01:00 director "für director" Plan >/dev/null
termin_eintragen 2026-12-05T21:10+01:00 neon "überfällig abends" Plan >/dev/null
termin_eintragen 2026-12-04T21:10+01:00 neon "vorgestern offen" Plan >/dev/null
wecker_pruefen $T
pruefe "Nacht 21:40: morgen früh und überfälliger Abendtermin an neon, nur diese" '(( $(zahl "trocken an neon") == 1 )) && [[ $(wlog) == *"morgen früh"*"überfällig abends"* && $(wlog) != *"nach neun"* && $(wlog) != *"für director"* && $(wlog) != *"vorgestern"* ]]'
pruefe "Nacht: nie an director oder iPhone" '(( $(zahl "an director") == 0 )) && [[ $(wlog) != *iphone* && $(wlog) != *push* ]]'
HALO_JETZT=2026-12-05T23:00+01:00 wecker_pruefen $T
pruefe "Nacht: je Termin höchstens einmal" '(( $(zahl "trocken an neon") == 1 ))'
HALO_JETZT=2026-12-06T00:30+01:00 wecker_pruefen $T
pruefe "Nacht nach Mitternacht: kein zweites Mal (Vermerk tagübergreifend)" '(( $(zahl "trocken an neon") == 1 ))'
termin_eintragen 2026-12-06T00:10+01:00 neon "Mitternacht" Plan >/dev/null
HALO_JETZT=2026-12-06T00:30+01:00 wecker_pruefen $T
pruefe "Nacht 00:30: neuer überfälliger Nachttermin einmal gemeldet" '(( $(zahl "trocken an neon") == 2 )) && [[ $(tail -1 $T/n/wecker.log) == *"Mitternacht"* ]]'
termin_eintragen 2026-12-06T01:00+01:00 neon "eins" Plan >/dev/null
for h in 01:20 02:30 08:59; do HALO_JETZT=2026-12-06T$h+01:00 wecker_pruefen $T; done
pruefe "Nachtlauf-Schutz: 01:20 bis 09:00 keine Meldung und kein Anstoß" '(( $(zahl "trocken an neon") == 2 )) && ! grep -q eins $T/n/wecker.log'
neu 2026-12-05T21:40+01:00
termin_eintragen 2026-12-06T08:30+01:00 neon "morgen früh" Plan >/dev/null
HALO_WECKER_NEON_MIN=- wecker_pruefen $T
HALO_WECKER_RELEASE=1 wecker_pruefen $T
pruefe "Nacht: neon arbeitet oder Release läuft → keine Meldung" '(( $(zahl "trocken an neon") == 0 ))'
neu 2026-12-05T21:40+01:00 aus
termin_eintragen 2026-12-06T08:30+01:00 neon "morgen früh" Plan >/dev/null
wecker_pruefen $T
pruefe "Nacht: Schalter aus → nichts" '[[ ! -e $T/n/wecker.log ]]'
neu 2026-12-07T13:00+01:00
termin_eintragen 2026-12-07T12:50+01:00 neon "mittags" Plan >/dev/null
wecker_pruefen $T
pruefe "Probetag 12:45 bis Ende Tag-Release: kein Anstoß" '(( $(zahl "trocken an neon") == 0 ))'
: > $T/n/2026-12-07-tag-release.erg
wecker_pruefen $T
pruefe "Probetag nach dem Tag-Release (Ergebnisdatei): Anstoß" '(( $(zahl "trocken an neon") == 1 ))'
neu 2026-12-10T13:00+01:00
termin_eintragen 2026-12-10T12:50+01:00 neon "mittags" Plan >/dev/null
wecker_pruefen $T
pruefe "kein Probetag (10.12.): mittags Anstoß" '(( $(zahl "trocken an neon") == 1 ))'

neu 2026-12-05T10:00+01:00
for i in {1..9}; do
  termin_eintragen 2026-12-05T09:0${i}+01:00 neon "Termin $i" Plan >/dev/null
  HALO_JETZT=2026-12-05T10:0${i}+01:00 wecker_pruefen $T
done
pruefe "Obergrenze: höchstens 8 Anstöße am Tag, Vermerk im Protokoll" '(( $(zahl "trocken an neon") == 8 )) && [[ $(wlog) == *"Obergrenze 8"* ]]'

# --- B: director wecken ---
neu 2026-12-05T09:40+01:00
wecker_pruefen $T
HALO_JETZT=2026-12-05T09:45+01:00 wecker_pruefen $T
pruefe "B: 09:40 einmal an director" '(( $(zahl "trocken an director") == 1 )) && [[ $(wlog) == *"09:40: Abgleich Übergabe"* ]]'
HALO_JETZT=2026-12-05T14:31+01:00 wecker_pruefen $T
pruefe "B: 14:00 nach mehr als 30 Min. verpasst → nicht nachgeholt" '(( $(zahl "trocken an director") == 1 ))'
HALO_JETZT=2026-12-05T20:35+01:00 wecker_pruefen $T
pruefe "B: 20:30 einmal" '(( $(zahl "trocken an director") == 2 )) && [[ $(tail -1 $T/n/wecker.log) == *"20:30: Abendstand"* ]]'

# --- S: Schweige-Wächter ---
neu 2026-12-05T15:00+01:00
release_urteil_setzen 2026-12-05T12:30+01:00
pruefe "S: release_urteil_setzen schreibt „ja <Zeit>“" '[[ $(<$T/n/release-urteil.txt) == "ja 2026-12-05T12:30+01:00" ]]'
HALO_WECKER_RELEASE_ZEIT=$(date -j -f '%F %T' '2026-12-05 13:00:00' +%s) wecker_pruefen $T
pruefe "S: Release nach dem Urteil → kein Hinweis" '[[ $(wlog) != *Schweige* ]]'
wecker_pruefen $T
pruefe "S: 2 Std. ohne Release → Hinweis an neon und director" '(( $(grep -c Schweige $T/n/wecker.log) == 2 ))'
HALO_JETZT=2026-12-05T15:30+01:00 wecker_pruefen $T
pruefe "S: nur einmal je Urteil" '(( $(grep -c Schweige $T/n/wecker.log) == 2 ))'

# --- Sp: Tagesroutine wartet ohne Sparmodus-Arbeit ---
neu 2026-12-05T15:10+01:00
print -r -- "2026-12-05 14:00:05 Wartezeit ohne Claude bis 16:00 (nichts_passend)" > $T/n/2026-12-05-tagesroutine.log
wecker_pruefen $T
pruefe "Sp: über 60 Min. Warten, Mac frei, keine Arbeit → Hinweis an neon" '[[ $(wlog) == *"an neon"*"Sparmodus-Arbeit"* ]]'
HALO_JETZT=2026-12-05T15:20+01:00 wecker_pruefen $T
pruefe "Sp: einmal am Tag" '(( $(grep -c "keine Sparmodus-Arbeit" $T/n/wecker.log) == 1 ))'
neu 2026-12-05T15:10+01:00
print -rl -- "2026-12-05 14:00:05 Wartezeit ohne Claude bis 16:00 (nichts_passend)" "2026-12-05 14:01:00 Sparmodus-Arbeit: Start windows pruef/x" > $T/n/2026-12-05-tagesroutine.log
wecker_pruefen $T
pruefe "Sp: Sparmodus-Arbeit gestartet → kein Hinweis" '[[ ! -s $T/n/wecker.log ]]'
neu 2026-12-05T15:10+01:00
print -r -- "2026-12-05 14:00:05 Wartezeit ohne Claude bis 16:00 (nichts_passend)" > $T/n/2026-12-05-tagesroutine.log
HALO_WECKER_MAC_FREI=0 wecker_pruefen $T
pruefe "Sp: Mac mini belegt → kein Hinweis" '[[ ! -s $T/n/wecker.log ]]'
neu 2026-12-05T14:30+01:00
print -r -- "2026-12-05 14:00:05 Wartezeit ohne Claude bis 16:00 (nichts_passend)" > $T/n/2026-12-05-tagesroutine.log
wecker_pruefen $T
pruefe "Sp: erst 30 Min. → kein Hinweis" '[[ ! -s $T/n/wecker.log ]]'
# kaputtes Byte im Tagesroutine-Protokoll (halbes UTF-8-Zeichen): Wecker bricht nicht still ab, Hinweis kommt trotzdem
neu 2026-12-05T15:10+01:00
{ print -r -- "2026-12-05 14:00:05 Wartezeit ohne Claude bis 16:00 (nichts_passend)"; printf '2026-12-05 14:00:06 Zeile mit halbem Zeichen zur\xc3\n' } > $T/n/2026-12-05-tagesroutine.log
wecker_pruefen $T
pruefe "Sp: ungültiges Byte im Protokoll → kein Absturz, Hinweis an neon" '[[ $(wlog) != *Traceback* && $(wlog) != *UnicodeDecodeError* && $(wlog) == *"an neon"*"Sparmodus-Arbeit"* ]]'

# --- an: Zustellung über an_neon (Trockenschalter von an_neon), Ziel director über HALO_NEON_SITZUNG ---
neu 2026-12-05T09:41+01:00 an
wecker_pruefen $T
pruefe "an: Ergebnis „gesendet“ im Protokoll" '[[ $(wlog) == *"an an director: gesendet"* ]]'

# --- mac_frei_bis ---
u() { date -j -f '%F %H:%M:%S' "$1:00" +%s }
mkdir -p $T/m
pruefe "Sperre: vor 09:15 gesperrt" '! mac_frei_bis $(u "2026-12-05 09:10") $T/m'
pruefe "frei: Sa 12.12. 10:00 → letzter Start 20:30, Ende 22:00" '[[ $(mac_frei_bis $(u "2026-12-12 10:00") $T/m) == "frei $(u "2026-12-12 20:30") $(u "2026-12-12 22:00")" ]]'
pruefe "frei: Do 10.12. 17:00 → 21:00 / 23:00" '[[ $(mac_frei_bis $(u "2026-12-10 17:00") $T/m) == "frei $(u "2026-12-10 21:00") $(u "2026-12-10 23:00")" ]]'
pruefe "Sperre: Do 10.12. 21:05 kein Start" '[[ $(mac_frei_bis $(u "2026-12-10 21:05") $T/m) == "gesperrt kein Start ab 21:00" ]]'
pruefe "Probetag 10:00: frei nur bis 12:00" '[[ $(mac_frei_bis $(u "2026-12-07 10:00") $T/m) == "frei $(u "2026-12-07 12:00") $(u "2026-12-07 12:00")" ]]'
pruefe "Probetag 13:00: Tag-Release-Fenster gesperrt" '[[ $(mac_frei_bis $(u "2026-12-07 13:00") $T/m) == gesperrt\ Tag-Release* ]]'
print -r -- "2026-12-07 13:20:00 Tag-Release: fällt heute aus: zu wenig" > $T/m/2026-12-07-tagesroutine.log
pruefe "Probetag 13:30 nach „fällt heute aus“: frei bis 21:00" '[[ $(mac_frei_bis $(u "2026-12-07 13:30") $T/m) == "frei $(u "2026-12-07 21:00") $(u "2026-12-07 23:00")" ]]'

# --- Vorrang-Liste ---
print -rl -- "# Liste des directors" "PVTI_abc Seitenleiste zuerst" "" "spar: windows pruef/foo Abnahme" "  spar: flacker Today-Pane" > $T/vorrang.txt
pruefe "Vorrang: Board-Zeilen ohne spar und Kommentar" '[[ $(HALO_VORRANG=$T/vorrang.txt vorrang_eintraege) == "PVTI_abc Seitenleiste zuerst" ]]'
pruefe "Vorrang: spar-Zeilen ohne Vorsatz" '[[ $(HALO_VORRANG=$T/vorrang.txt vorrang_spar) == "windows pruef/foo Abnahme"$'"'"'\n'"'"'"flacker Today-Pane" ]]'

# --- unlesbare Terminzeilen: einmal je Zeile und Tag an neon, Leser läuft weiter ---
neu 2026-12-05T10:00+01:00
printf '%s\n' "kaputt ohne Tabs" "morgen${TAB}neon${TAB}Zeit falsch${TAB}Plan${TAB}offen" > $T/n/termine.txt
# gesunde Zeile von Hand anhängen: termin_eintragen meldet unlesbare Zeilen selbst (gemeinsamer Vermerk), hier soll der Wecker melden
print -r -- "2026-12-05T09:30+01:00${TAB}neon${TAB}Übergabe lesen${TAB}Plan${TAB}offen" >> $T/n/termine.txt
wecker_pruefen $T
pruefe "unlesbar: beide Zeilen an neon gemeldet, gesunder Termin trotzdem angestoßen" '[[ $(wlog) == *"unlesbar (nicht fünf Felder mit Tab)"*"kaputt ohne Tabs"* && $(wlog) == *"unlesbar (Zeit nicht lesbar)"* && $(wlog) == *"Übergabe lesen"* ]]'
HALO_JETZT=2026-12-05T10:05+01:00 wecker_pruefen $T
pruefe "unlesbar: je Zeile und Tag nur einmal" '(( $(zahl "kaputt ohne Tabs") == 1 ))'
HALO_JETZT=2026-12-06T10:05+01:00 wecker_pruefen $T
pruefe "unlesbar: am nächsten Tag wieder" '(( $(zahl "kaputt ohne Tabs") == 2 ))'

# --- Blind: neon nicht gefunden / Log unlesbar ---
neu 2026-12-05T10:00+01:00
export HALO_HANDELN_LOG=$T/n/handeln.log HALO_WECKER_NEON_FEHLT=1
wecker_pruefen $T; HALO_JETZT=2026-12-05T10:05+01:00 wecker_pruefen $T
pruefe "blind: neon nicht gefunden, eine Zeile im wecker.log je Tag" '(( $(zahl "gefunden; Anstöße an neon unsicher") == 1 ))'
pruefe "blind: eine Meldung in handeln.log, Format Zeit wecker Text" '(( $(grep -c " wecker Wecker blind: Sitzung neon" $HALO_HANDELN_LOG) == 1 ))'
HALO_JETZT=2026-12-06T10:05+01:00 wecker_pruefen $T
pruefe "blind: am nächsten Tag wieder" '(( $(grep -c " wecker Wecker blind" $HALO_HANDELN_LOG) == 2 ))'
neu 2026-12-05T10:00+01:00
export HALO_HANDELN_LOG=$T/n/handeln.log HALO_WECKER_NEON_FEHLT=0
: > $T/n/2026-12-05-tagesroutine.log; chmod 000 $T/n/2026-12-05-tagesroutine.log
wecker_pruefen $T; chmod 600 $T/n/2026-12-05-tagesroutine.log
pruefe "blind: Tagesroutine-Log unlesbar" '(( $(grep -c "Tagesroutine-Log unlesbar" $HALO_HANDELN_LOG) == 1 )) || [[ $(id -u) == 0 ]]'
neu 2026-12-05T10:00+01:00
export HALO_HANDELN_LOG=$T/n/handeln.log HALO_WECKER_NEON_FEHLT=0
wecker_pruefen $T
pruefe "blind: neon gefunden, nichts gemeldet" '[[ ! -e $HALO_HANDELN_LOG ]] && (( $(zahl "Wecker blind") == 0 ))'
unset HALO_WECKER_NEON_FEHLT

# --- sitzung_datei ---
mkdir -p $T/s $T/p/-Users-x-halo-spaces
print -r -- "{\"pid\": $$, \"sessionId\": \"abc\", \"cwd\": \"/Users/x/halo-spaces\", \"name\": \"neon\", \"updatedAt\": 1}" > $T/s/1.json
: > $T/p/-Users-x-halo-spaces/abc.jsonl
pruefe "sitzung_datei: Gesprächsdatei der lebenden Sitzung neon" '[[ $(HALO_SITZUNGEN_DIR=$T/s HALO_PROJEKTE_DIR=$T/p sitzung_datei neon) == $T/p/-Users-x-halo-spaces/abc.jsonl ]]'
pruefe "sitzung_datei: unbekannter Name → Rückgabe 1" '! HALO_SITZUNGEN_DIR=$T/s HALO_PROJEKTE_DIR=$T/p sitzung_datei director'
pruefe "Pausen-Namen sparmodus-arbeit und wecker stehen in PAUSEN_ROUTINEN" '(( ${PAUSEN_ROUTINEN[(Ie)sparmodus-arbeit]} && ${PAUSEN_ROUTINEN[(Ie)wecker]} ))'

exit $FEHLER
