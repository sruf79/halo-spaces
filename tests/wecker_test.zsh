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

# --- A: jeder neon-Termin zu seiner Zeit direkt ins tmux-Fenster (Umbau 8.12.2026) ---
tippzahl() { zahl "an neon (tmux)" }
neu 2026-12-05T10:00+01:00
termin_eintragen 2026-12-05T09:30+01:00 neon "Übergabe lesen" Plan >/dev/null
termin_eintragen 2026-12-05T09:45+01:00 Neon "Kopien prüfen" Plan >/dev/null
termin_eintragen 2026-12-05T11:00+01:00 neon "später fällig" Plan >/dev/null
termin_eintragen 2026-12-05T09:00+01:00 director "nicht für neon" Plan >/dev/null
termin_eintragen 2026-12-04T09:00+01:00 neon "älter als 24 Std" Plan >/dev/null
wecker_pruefen $T
pruefe "A: trocken schreibt „würde tippen“ für neon (tmux)" '[[ $(wlog) == *"trocken an neon (tmux): würde tippen"* ]]'
pruefe "A: je fälligem Termin ein eigener Anstoß mit Zeit und Text" '(( $(tippzahl) == 2 )) && grep -q "Termin 05.12. 09:30 (Anstoß 1/3): Übergabe lesen" $T/n/wecker.log && grep -q "Termin 05.12. 09:45 (Anstoß 1/3): Kopien prüfen" $T/n/wecker.log'
pruefe "A: nicht fällig, fremde Sitzung und über 24 Std. alt nicht dabei" '[[ $(wlog) != *"später fällig"* && $(wlog) != *"älter als 24"* ]] && ! grep "an neon (tmux)" $T/n/wecker.log | grep -q "nicht für neon"'
pruefe "A: Anstoß sagt „nicht ausführbar → termin verschieben …“ samt Hilfen" '[[ $(wlog) == *"nicht ausführbar → termin verschieben mit neuer Uhrzeit und Grund statt offen lassen"*termin_eintragen* ]]'
pruefe "A: Vermerk vor dem Senden (2 Termine, 2 Anstöße)" '(( $(grep -c "${TAB}anstoss${TAB}" $T/n/wecker-stand.tsv) == 2 && $(grep -c "anstoss-nachricht" $T/n/wecker-stand.tsv) == 2 ))'
HALO_JETZT=2026-12-05T10:05+01:00 wecker_pruefen $T
pruefe "A: neon war untätig → kein zweiter Anstoß" '(( $(tippzahl) == 2 ))'
termin_eintragen 2026-12-05T10:02+01:00 neon "neu dazu" Plan >/dev/null
HALO_JETZT=2026-12-05T10:05+01:00 wecker_pruefen $T
pruefe "A: neuer fälliger Termin → nur er" '(( $(tippzahl) == 3 )) && [[ $(tail -1 $T/n/wecker.log) == *"neu dazu"* ]]'
HALO_JETZT=2026-12-05T11:30+01:00 wecker_pruefen $T
pruefe "A: kein director, wenn neon untätig angestoßen wurde; 11:00 zu seiner Zeit" '(( $(zahl "Anstößen beschäftigt") == 0 )) && (( $(tippzahl) == 4 ))'

# „sobald frei“ (Termin 10.12.2026 Punkt 5): Mac frei → Anstoß vor der Uhrzeit; belegt → warten, Grund einmal ins Protokoll
neu 2026-12-05T10:00+01:00
termin_eintragen 2026-12-05T12:00+01:00 neon "Messlauf sobald frei" Plan >/dev/null
termin_eintragen 2026-12-05T12:30+01:00 neon "Volltest ohne Zusatz" Plan >/dev/null
termin_eintragen 2026-12-06T09:00+01:00 neon "morgen sobald frei" Plan >/dev/null
HALO_WECKER_MAC_BELEGT="CI läuft (Runner.Worker)" wecker_pruefen $T
HALO_WECKER_MAC_BELEGT="CI läuft (Runner.Worker)" HALO_JETZT=2026-12-05T10:05+01:00 wecker_pruefen $T
pruefe "sobald frei: Mac belegt → kein Anstoß" '(( $(tippzahl) == 0 ))'
pruefe "sobald frei: belegt → Grund genau einmal im Protokoll" '(( $(zahl "„sobald frei“ wartet: Mac belegt (CI läuft (Runner.Worker))") == 1 ))'
HALO_WECKER_MAC_BELEGT=- HALO_JETZT=2026-12-05T10:10+01:00 wecker_pruefen $T
pruefe "sobald frei: Mac frei → Anstoß vor 12:00" '(( $(tippzahl) == 1 )) && [[ $(wlog) == *"Termin 05.12. 12:00 (Anstoß 1/3): Messlauf sobald frei"* ]]'
pruefe "sobald frei: ohne Zusatz und morgiger Termin nicht vorgezogen" '[[ $(wlog) != *"Volltest ohne Zusatz"* && $(wlog) != *"morgen sobald frei"* ]]'
HALO_WECKER_MAC_BELEGT=- HALO_JETZT=2026-12-05T10:15+01:00 wecker_pruefen $T
pruefe "sobald frei: kein zweiter Anstoß" '(( $(tippzahl) == 1 ))'
HALO_WECKER_MAC_BELEGT="CI läuft" HALO_JETZT=2026-12-05T12:31+01:00 wecker_pruefen $T
pruefe "sobald frei: Termin ohne Zusatz zur Uhrzeit trotz belegtem Mac" '(( $(tippzahl) == 2 )) && [[ $(tail -1 $T/n/wecker.log) == *"Volltest ohne Zusatz"* ]]'
neu 2026-12-05T10:00+01:00
termin_eintragen 2026-12-05T12:00+01:00 neon "wenn Mac frei: Messung" Plan >/dev/null
print -r -- "Runner.Worker" > $T/n/belegt-probe
mac_belegt() { cat $T/n/belegt-probe; return 0 }
unset HALO_WECKER_MAC_BELEGT
wecker_pruefen $T
pruefe "sobald frei: ohne Probe fragt der Wecker mac_belegt() (belegt)" '(( $(tippzahl) == 0 )) && (( $(zahl "Mac belegt (Runner.Worker)") == 1 ))'
mac_belegt() { return 1 }
HALO_JETZT=2026-12-05T10:05+01:00 wecker_pruefen $T
pruefe "sobald frei: ohne Probe, mac_belegt() frei → Anstoß" '(( $(tippzahl) == 1 ))'
source $HIER/lauf-hilfen.zsh

# rund um die Uhr: Nachtlauf, Abend, wartende Tagesroutine halten nichts auf
neu 2026-12-06T02:30+01:00
termin_eintragen 2026-12-06T02:30+01:00 neon "mitten im Nachtlauf" Plan >/dev/null
HALO_WECKER_RELEASE=1 wecker_pruefen $T
pruefe "A: 02:30 im Nachtlauf getippt, auch wenn dabei ein Release läuft" '(( $(tippzahl) == 1 )) && [[ $(wlog) == *"02:30"*"mitten im Nachtlauf"* ]]'
neu 2026-12-05T23:59+01:00
termin_eintragen 2026-12-05T23:59+01:00 neon "Mitternacht" Plan >/dev/null
HALO_WECKER_RELEASE=1 wecker_pruefen $T
pruefe "A: um Mitternacht blockiert ein Release nicht" '(( $(tippzahl) == 1 ))'
neu 2026-12-05T21:40+01:00
termin_eintragen 2026-12-05T21:40+01:00 neon "abends" Plan >/dev/null
termin_eintragen 2026-12-06T08:30+01:00 neon "morgen früh" Plan >/dev/null
wecker_pruefen $T
pruefe "A: 21:40 Abendtermin getippt, morgiger erst zu seiner Zeit" '(( $(tippzahl) == 1 )) && [[ $(wlog) == *abends* && $(wlog) != *"morgen früh"* ]]'
HALO_JETZT=2026-12-06T08:30+01:00 wecker_pruefen $T
pruefe "A: 08:30 morgiger Termin zu seiner Zeit" '(( $(tippzahl) == 2 )) && [[ $(tail -1 $T/n/wecker.log) == *"morgen früh"* ]]'
neu 2026-12-02T13:00+01:00
termin_eintragen 2026-12-02T12:50+01:00 neon "mittags" Plan >/dev/null
print -r -- "2026-12-02 12:58:00 warte: Claude-Sitzung 904fd5df arbeitet gerade am Repo" > $T/n/2026-12-02-tagesroutine.log
wecker_pruefen $T
pruefe "A: wartende Tagesroutine hält den Anstoß nicht auf" '(( $(tippzahl) == 1 ))'

# Ruhe während eines Releases (tagsüber): Anstoß wartet, bis es fertig ist
neu 2026-12-05T10:00+01:00
termin_eintragen 2026-12-05T09:58+01:00 neon "nach dem Release" Plan >/dev/null
HALO_WECKER_RELEASE=1 wecker_pruefen $T; HALO_WECKER_RELEASE=1 HALO_JETZT=2026-12-05T10:30+01:00 wecker_pruefen $T
pruefe "Release läuft: kein Anstoß, einmal „wartet: Release läuft“ im Protokoll" '(( $(tippzahl) == 0 && $(zahl "wartet: Release läuft") == 1 ))'
HALO_JETZT=2026-12-05T10:35+01:00 wecker_pruefen $T
pruefe "Release fertig: Anstoß folgt" '(( $(tippzahl) == 1 )) && [[ $(tail -1 $T/n/wecker.log) == *"nach dem Release"* ]]'
# Kein Haltegrund mehr: das Tag-Release-Fenster 12:45-16:00 allein (10.12.2026); nur ein laufendes Release hält zurück
neu 2026-12-10T12:46+01:00
termin_eintragen 2026-12-10T12:45+01:00 neon "Kontingent-Bericht" Plan >/dev/null
wecker_pruefen $T
pruefe "12:45 im Fenster, kein Release: Anstoß, nicht „wartet“" '(( $(tippzahl) == 1 && $(zahl "wartet") == 0 )) && grep -q "${TAB}anstoss${TAB}" $T/n/wecker-stand.tsv'
neu 2026-12-10T12:46+01:00
termin_eintragen 2026-12-10T12:45+01:00 neon "Kontingent-Bericht" Plan >/dev/null
HALO_WECKER_RELEASE=1 wecker_pruefen $T
pruefe "12:45 im Fenster, Release läuft: wartet" '(( $(tippzahl) == 0 && $(zahl "wartet: Release läuft") == 1 ))'
HALO_JETZT=2026-12-10T12:51+01:00 wecker_pruefen $T
pruefe "Release endet im Fenster (kein Ergebnisdatei): nächster Lauf stößt sofort an" '(( $(tippzahl) == 1 )) && grep -q "${TAB}anstoss${TAB}" $T/n/wecker-stand.tsv'

# neon beschäftigt: nicht in die Warteschlange tippen, warten bis frei
neu 2026-12-05T10:00+01:00
export HALO_WECKER_NEON_MIN=-
termin_eintragen 2026-12-05T09:58+01:00 neon "Bericht lesen" Plan >/dev/null
for z in 10:00 10:05 10:10 10:15 10:20 11:00; do HALO_JETZT=2026-12-05T$z+01:00 wecker_pruefen $T; done
pruefe "beschäftigt: nichts getippt, kein director, einmal „wartet: neon beschäftigt“" '(( $(tippzahl) == 0 && $(zahl "nicht erkennbar") == 0 && $(zahl "wartet: neon beschäftigt") == 1 ))'
HALO_WECKER_NEON_MIN=0 HALO_JETZT=2026-12-05T11:05+01:00 wecker_pruefen $T
pruefe "beschäftigt, dann frei: genau ein Anstoß" '(( $(tippzahl) == 1 )) && grep -q "${TAB}anstoss${TAB}" $T/n/wecker-stand.tsv'
HALO_WECKER_NEON_MIN=20 HALO_JETZT=2026-12-05T11:30+01:00 wecker_pruefen $T
pruefe "frei angestoßen: kein zweiter Anstoß" '(( $(tippzahl) == 1 ))'
neu 2026-12-05T10:00+01:00
export HALO_WECKER_NEON_MIN=-
termin_eintragen 2026-12-05T09:58+01:00 neon "Bericht lesen" Plan >/dev/null
wecker_pruefen $T
HALO_JETZT=2026-12-05T10:06+01:00 termin_abhaken "Bericht lesen" >/dev/null
HALO_WECKER_NEON_MIN=5 HALO_JETZT=2026-12-05T10:10+01:00 wecker_pruefen $T
pruefe "beschäftigt, inzwischen abgehakt (termine.txt neu gelesen): kein Anstoß, wenn neon frei wird" '(( $(tippzahl) == 0 ))'

# Zustand von neon nicht erkennbar: höchstens drei Anstöße im 5-Min.-Abstand, dann director
neu 2026-12-05T10:00+01:00
export HALO_WECKER_NEON_MIN='?'
termin_eintragen 2026-12-05T09:58+01:00 neon "Bericht lesen" Plan >/dev/null
wecker_pruefen $T
pruefe "unbekannt: erster Anstoß, Vermerk anstoss-blind" '(( $(tippzahl) == 1 )) && grep -q "${TAB}anstoss-blind${TAB}" $T/n/wecker-stand.tsv'
HALO_JETZT=2026-12-05T10:04+01:00 wecker_pruefen $T
pruefe "unbekannt: vor Ablauf von 5 Min. kein neuer Anstoß" '(( $(tippzahl) == 1 ))'
HALO_JETZT=2026-12-05T10:05+01:00 wecker_pruefen $T
pruefe "unbekannt: nach 5 Min. Anstoß 2/3" '(( $(tippzahl) == 2 )) && [[ $(tail -1 $T/n/wecker.log) == *"Anstoß 2/3, Zustand von neon unbekannt"* ]]'
HALO_JETZT=2026-12-05T10:10+01:00 wecker_pruefen $T
HALO_JETZT=2026-12-05T10:15+01:00 wecker_pruefen $T
pruefe "unbekannt: höchstens drei Anstöße, danach einmal an director" '(( $(tippzahl) == 3 && $(zahl "nicht erkennbar") == 1 )) && [[ $(grep "nicht erkennbar" $T/n/wecker.log) == *"Bericht lesen"* ]]'
HALO_JETZT=2026-12-05T10:20+01:00 wecker_pruefen $T; HALO_JETZT=2026-12-05T11:00+01:00 wecker_pruefen $T
pruefe "unbekannt: danach Ruhe (kein vierter Anstoß, director nur einmal)" '(( $(tippzahl) == 3 && $(zahl "nicht erkennbar") == 1 ))'
neu 2026-12-05T10:00+01:00
export HALO_WECKER_NEON_MIN='?'
termin_eintragen 2026-12-05T09:58+01:00 neon "Bericht lesen" Plan >/dev/null
wecker_pruefen $T; HALO_JETZT=2026-12-05T10:05+01:00 wecker_pruefen $T
HALO_JETZT=2026-12-05T10:06+01:00 termin_abhaken "Bericht lesen" >/dev/null
HALO_JETZT=2026-12-05T10:10+01:00 wecker_pruefen $T; HALO_JETZT=2026-12-05T10:20+01:00 wecker_pruefen $T
pruefe "unbekannt, abgehakt: kein weiterer Anstoß, kein director" '(( $(tippzahl) == 2 && $(zahl "nicht erkennbar") == 0 ))'
neu 2026-12-05T10:00+01:00
export HALO_WECKER_NEON_MIN=30 HALO_WECKER_NEON_FEHLT=1 HALO_HANDELN_LOG=$T/n/handeln.log
termin_eintragen 2026-12-05T09:58+01:00 neon "Bericht lesen" Plan >/dev/null
wecker_pruefen $T
pruefe "Sitzung nicht gefunden gilt als unbekannt (Anstoß 1/3, blind)" 'grep -q "Anstoß 1/3, Zustand von neon unbekannt" $T/n/wecker.log && grep -q "${TAB}anstoss-blind${TAB}" $T/n/wecker-stand.tsv'
unset HALO_WECKER_NEON_FEHLT HALO_HANDELN_LOG
neu 2026-12-05T23:58+01:00
export HALO_WECKER_NEON_MIN='?'
termin_eintragen 2026-12-05T23:58+01:00 neon "um Mitternacht" Plan >/dev/null
wecker_pruefen $T; HALO_JETZT=2026-12-06T00:01+01:00 wecker_pruefen $T
pruefe "unbekannt über Mitternacht: 5-Min.-Abstand gilt tagübergreifend" '(( $(tippzahl) == 1 ))'
HALO_JETZT=2026-12-06T00:03+01:00 wecker_pruefen $T
pruefe "unbekannt über Mitternacht: Anstoß 2/3 am neuen Tag" '(( $(tippzahl) == 2 )) && [[ $(tail -1 $T/n/wecker.log) == *"Anstoß 2/3"* ]]'
export HALO_WECKER_NEON_MIN=30
neu 2026-12-05T10:00+01:00
for i in {1..9}; do termin_eintragen 2026-12-05T09:0${i}+01:00 neon "Termin $i" Plan >/dev/null; done
wecker_pruefen $T
pruefe "keine Tagesobergrenze: neun fällige Termine, neun Anstöße" '(( $(tippzahl) == 9 )) && [[ $(wlog) != *Obergrenze* ]]'

neu 2026-12-05T10:00+01:00
termin_eintragen 2026-12-05T09:30+01:00 neon "Übergabe lesen" Plan >/dev/null
pause_setzen wecker 2026-12-05T12:00+01:00 Probe >/dev/null 2>&1
wecker_pruefen $T
pruefe "A: Pause wecker → nichts" '(( $(tippzahl) == 0 ))'
rm -f $T/n/pausen.txt
wecker_pruefen $T
pruefe "A: danach Anstoß" '(( $(tippzahl) == 1 ))'
neu 2026-12-05T10:00+01:00
termin_eintragen 2026-12-05T09:30+01:00 neon "Übergabe lesen" Plan >/dev/null
k=$(print -rn -- "2026-12-05T09:30+01:00|neon|Übergabe lesen" | shasum | cut -c1-10)
print -r -- "2026-12-05${TAB}anstoss${TAB}$k${TAB}09:31" > $T/n/wecker-stand.tsv
wecker_pruefen $T
pruefe "A: Vermerk „anstoss“ aus der alten Fassung zählt (kein doppelter Anstoß)" '(( $(tippzahl) == 0 ))'

# --- an: Anstoß per tmux (Attrappe), ohne Fenster ersatzweise an_neon (Trockenschalter von an_neon) ---
print -r -- '#!/bin/zsh
print -r -- "$*" >> ${TMUX_ARGS:?}
[[ -n $TMUX_FEHLT && $3 == has-session ]] && exit 1
exit 0' > $T/tmux; chmod +x $T/tmux
neu 2026-12-05T10:00+01:00 an
export HALO_TMUX=$T/tmux TMUX_ARGS=$T/tmux.args HALO_WECKER_TIPP_PAUSE=0; rm -f $T/tmux.args
termin_eintragen 2026-12-05T09:30+01:00 neon "Übergabe lesen" Plan >/dev/null
wecker_pruefen $T
pruefe "an: Text per send-keys -l ins Fenster halo-neon, dann Enter" '[[ $(sed -n 1p $T/tmux.args) == "-L halo-neon has-session -t =halo-neon" && $(sed -n 2p $T/tmux.args) == "-L halo-neon send-keys -t =halo-neon: -l Wecker 10:00, Termin 05.12. 09:30"*"Übergabe lesen"* && $(sed -n 3p $T/tmux.args) == "-L halo-neon send-keys -t =halo-neon: Enter" ]]'
pruefe "an: Protokoll „getippt in tmux halo-neon“" '[[ $(wlog) == *"an an neon (tmux): getippt in tmux halo-neon"* ]]'
neu 2026-12-05T10:00+01:00 an
rm -f $T/tmux.args
termin_eintragen 2026-12-05T09:30+01:00 neon "Übergabe lesen" Plan >/dev/null
TMUX_FEHLT=1 wecker_pruefen $T
pruefe "an: Fenster fehlt → ersatzweise an_neon, nichts getippt" '[[ $(wlog) == *"nicht erreichbar, ersatzweise an_neon: gesendet"* ]] && ! grep -q send-keys $T/tmux.args'
neu 2026-12-05T10:00+01:00 trocken
rm -f $T/tmux.args
termin_eintragen 2026-12-05T09:30+01:00 neon "Übergabe lesen" Plan >/dev/null
wecker_pruefen $T
pruefe "trocken: tmux wird nie aufgerufen" '[[ ! -e $T/tmux.args ]] && (( $(tippzahl) == 1 ))'
unset HALO_TMUX TMUX_ARGS HALO_WECKER_TIPP_PAUSE

# --- Wer = ausführende Sitzung; überfällig für alle (Maintainer 10.12.2026) ---
neu 2026-12-05T10:00+01:00
termin_eintragen 2026-12-05T09:30+01:00 orga "Stufe-1-Bau der Kopien" Plan >/dev/null 2>&1
termin_eintragen 2026-12-05T09:31+01:00 orga "Kopien gegenlesen, nur lesend" Plan >/dev/null 2>&1
wecker_pruefen $T
pruefe "Wer: Bau-Zeile mit Wer orga meldet an neon und director" '(( $(zahl "an neon: würde senden.*falschem Wer") == 1 && $(zahl "an director: würde senden.*falschem Wer") == 1 ))'
pruefe "Wer: Bau-Zeile mit Wer orga stößt neon trotzdem an" '(( $(tippzahl) == 1 )) && grep -q "an neon (tmux).*Stufe-1-Bau der Kopien" $T/n/wecker.log'
pruefe "Wer: reine orga-Prüfzeile (Gegenlesen) meldet nicht und stößt neon nicht an" '! grep -q "gegenlesen" <<<"$(grep "falschem Wer\|an neon (tmux)" $T/n/wecker.log)"'
HALO_JETZT=2026-12-05T10:03+01:00 wecker_pruefen $T
pruefe "Wer: Meldung nur einmal je Zeile" '(( $(zahl "falschem Wer") == 2 ))'
neu 2026-12-05T10:00+01:00
termin_eintragen 2026-12-05T09:30+01:00 orga "Morgenbrief-Entwurf vorlegen" Plan >/dev/null 2>&1
termin_eintragen 2026-12-05T09:50+01:00 designer "Seitenleiste ansehen" Plan >/dev/null 2>&1
termin_eintragen 2026-12-05T09:30+01:00 nachtlauf "Routine-Zeile" Plan >/dev/null 2>&1
wecker_pruefen $T
pruefe "überfällig: orga-Zeile (über 15 Min.) stößt orga an, Protokollzeile „Anstoß an orga“" '(( $(zahl "Anstoß an orga:") == 1 && $(zahl "an orga: würde senden.*Morgenbrief-Entwurf vorlegen") == 1 )) && (( $(zahl "falschem Wer") == 0 ))'
pruefe "überfällig: unter 15 Min. noch kein Anstoß (designer 09:50)" '(( $(zahl "Anstoß an designer") == 0 ))'
pruefe "überfällig: Routine ist keine Sitzung, nur Protokollzeile" '(( $(zahl "Kein Anstoß an nachtlauf") == 1 && $(zahl ": würde senden.*Routine-Zeile") == 0 && $(zahl "nachtlauf: würde") == 0 ))'
HALO_JETZT=2026-12-05T10:10+01:00 wecker_pruefen $T
pruefe "überfällig: designer nach 15 Min. angestoßen, orga nicht zweimal" '(( $(zahl "Anstoß an designer:") == 1 && $(zahl "Anstoß an orga:") == 1 ))'
HALO_JETZT=2026-12-05T22:00+01:00 wecker_pruefen $T
neu 2026-12-05T22:00+01:00
termin_eintragen 2026-12-05T21:00+01:00 orga "Nachts nicht stören" Plan >/dev/null 2>&1
wecker_pruefen $T
pruefe "überfällig: nachts (ab 21:30) kein Anstoß an andere Sitzungen" '(( $(zahl "Anstoß an orga") == 0 ))'
neu 2026-12-05T10:00+01:00
termin_eintragen 2026-12-05T09:00+01:00 orga "Erledigt" Plan >/dev/null 2>&1; termin_abhaken Erledigt >/dev/null 2>&1
wecker_pruefen $T
pruefe "überfällig: erledigte Zeile stößt nicht an" '(( $(zahl "Anstoß an orga") == 0 ))'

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
pruefe "frei: Sa 12.12. 10:00 → vor dem Tag-Release-Fenster nur bis 12:00 (dauerhaft)" '[[ $(mac_frei_bis $(u "2026-12-12 10:00") $T/m) == "frei $(u "2026-12-12 12:00") $(u "2026-12-12 12:00")" ]]'
pruefe "frei: Sa 12.12. 16:30 → letzter Start 20:30, Ende 22:00" '[[ $(mac_frei_bis $(u "2026-12-12 16:30") $T/m) == "frei $(u "2026-12-12 20:30") $(u "2026-12-12 22:00")" ]]'
# Maintainer 8.12.2026 Punkt 5: frei auch bis 00:40 und vom Ende des Nachtlaufs bis 09:00
pruefe "frei: Do 10.12. 17:00 → bis 00:40 des Folgetags" '[[ $(mac_frei_bis $(u "2026-12-10 17:00") $T/m) == "frei $(u "2026-12-11 00:40") $(u "2026-12-11 00:40")" ]]'
pruefe "frei: Do 10.12. 21:05 (keine Sperre ab 21:00 mehr)" '[[ $(mac_frei_bis $(u "2026-12-10 21:05") $T/m) == "frei $(u "2026-12-11 00:40") $(u "2026-12-11 00:40")" ]]'
pruefe "frei: Fr 11.12. 00:10 → bis 00:40" '[[ $(mac_frei_bis $(u "2026-12-11 00:10") $T/m) == "frei $(u "2026-12-11 00:40") $(u "2026-12-11 00:40")" ]]'
pruefe "Sperre: Fr 11.12. 01:00 bis zum Nachtlauf" '[[ $(mac_frei_bis $(u "2026-12-11 01:00") $T/m) == gesperrt\ 00:40* ]]'
pruefe "Sperre: Fr 11.12. 05:00 ohne Protokoll des Nachtlaufs" '[[ $(mac_frei_bis $(u "2026-12-11 05:00") $T/m) == "gesperrt bis zum Ende des Nachtlaufs" ]]'
: > $T/m/2026-12-11.log; print $$ > $T/m/lauf.lock
pruefe "Sperre: Fr 11.12. 05:00 Nachtlauf läuft (lauf.lock lebt)" '! mac_frei_bis $(u "2026-12-11 05:00") $T/m'
rm -f $T/m/lauf.lock
pruefe "frei: Fr 11.12. 05:00 nach dem Nachtlauf → bis 09:00" '[[ $(mac_frei_bis $(u "2026-12-11 05:00") $T/m) == "frei $(u "2026-12-11 09:00") $(u "2026-12-11 09:00")" ]]'
pruefe "Sperre: Sa 12.12. 21:00 (Design-Rundgang)" '[[ $(mac_frei_bis $(u "2026-12-12 21:00") $T/m) == gesperrt\ kein\ Start\ ab\ 20:30* ]]'
pruefe "Probetag 10:00: frei nur bis 12:00" '[[ $(mac_frei_bis $(u "2026-12-07 10:00") $T/m) == "frei $(u "2026-12-07 12:00") $(u "2026-12-07 12:00")" ]]'
pruefe "Probetag 13:00: Tag-Release-Fenster gesperrt" '[[ $(mac_frei_bis $(u "2026-12-07 13:00") $T/m) == gesperrt\ Tag-Release* ]]'
print -r -- "2026-12-07 13:20:00 Tag-Release: fällt heute aus: zu wenig" > $T/m/2026-12-07-tagesroutine.log
pruefe "Probetag 13:30 nach „fällt heute aus“: frei bis 00:40" '[[ $(mac_frei_bis $(u "2026-12-07 13:30") $T/m) == "frei $(u "2026-12-08 00:40") $(u "2026-12-08 00:40")" ]]'
# Mac-Termine „Mac bis HH:MM“ (Termin 10.12. Punkt 8, Maintainer 11.12.2026 „ok“ über director)
ALT_TERMINE=$HALO_TERMINE; export HALO_TERMINE=$T/m/termine.txt
print -r -- "2026-12-10T19:00+01:00${TAB}neon${TAB}Probe 11, Mac bis 21:00${TAB}director${TAB}offen" > $T/m/termine.txt
pruefe "Mac-Termin 19:00 bis 21:00: um 17:00 frei nur bis 19:00" '[[ $(mac_frei_bis $(u "2026-12-10 17:00") $T/m) == "frei $(u "2026-12-10 19:00") $(u "2026-12-10 19:00")" ]]'
pruefe "Mac-Termin: um 20:00 gesperrt mit Grund" '[[ $(mac_frei_bis $(u "2026-12-10 20:00") $T/m) == "gesperrt Mac reserviert 19:00 bis 21:00 (Termin: Probe 11, Mac bis 21:00)" ]]'
pruefe "Mac-Termin: ab 21:00 wieder frei bis 00:40" '[[ $(mac_frei_bis $(u "2026-12-10 21:00") $T/m) == "frei $(u "2026-12-11 00:40") $(u "2026-12-11 00:40")" ]]'
print -r -- "2026-12-10T23:30+01:00${TAB}neon${TAB}Messlauf, Mac bis 00:20${TAB}director${TAB}offen" > $T/m/termine.txt
pruefe "Mac-Termin über Mitternacht (23:30 bis 00:20): um 00:10 gesperrt" '[[ $(mac_frei_bis $(u "2026-12-11 00:10") $T/m) == gesperrt\ Mac\ reserviert\ 23:30\ bis\ 00:20* ]]'
print -r -- "2026-12-10T19:00+01:00${TAB}neon${TAB}Probe 11, Mac bis 21:00${TAB}director${TAB}erledigt 21:05" > $T/m/termine.txt
pruefe "Gegenfall: erledigter Mac-Termin reserviert nichts" '[[ $(mac_frei_bis $(u "2026-12-10 20:00") $T/m) == "frei $(u "2026-12-11 00:40") $(u "2026-12-11 00:40")" ]]'
print -r -- "2026-12-10T19:00+01:00${TAB}neon${TAB}Probe 11 sobald frei${TAB}director${TAB}offen" > $T/m/termine.txt
pruefe "Gegenfall: Termin ohne „Mac bis“ reserviert nichts" '[[ $(mac_frei_bis $(u "2026-12-10 20:00") $T/m) == "frei $(u "2026-12-11 00:40") $(u "2026-12-11 00:40")" ]]'
rm -f $T/m/termine.txt; export HALO_TERMINE=$ALT_TERMINE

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
pruefe "blind: je Tag einmal Meldung an neon und an director (trocken: würde senden)" '(( $(zahl "trocken an neon: würde senden.*Wecker blind (Leitstand)") == 2 && $(zahl "trocken an director: würde senden.*Wecker blind (Leitstand)") == 2 ))'
# scharf: Zustellung über an_neon mit Ziel neon bzw. director (Attrappe, keine echte Meldung), nie push/iPhone
neu 2026-12-05T10:00+01:00 an
export HALO_HANDELN_LOG=$T/n/handeln.log HALO_WECKER_NEON_FEHLT=1
( an_neon() { print -r -- "$HALO_NEON_SITZUNG|$2|$1" >> $T/n/an_neon.txt }; push() { print -r -- "$*" >> $T/n/push.txt }
  wecker_pruefen $T; HALO_JETZT=2026-12-05T10:05+01:00 wecker_pruefen $T )
pruefe "blind scharf: an_neon je einmal an neon und director (Routine wecker), kein push" '(( $(grep -c "^neon|wecker|Wecker blind (Leitstand)" $T/n/an_neon.txt) == 1 && $(grep -c "^director|wecker|Wecker blind (Leitstand)" $T/n/an_neon.txt) == 1 )) && [[ ! -e $T/n/push.txt ]] && (( $(zahl "an director: gesendet: Wecker blind") == 1 ))'
neu 2026-12-05T10:00+01:00
export HALO_HANDELN_LOG=$T/n/handeln.log HALO_WECKER_NEON_FEHLT=0
: > $T/n/2026-12-05-tagesroutine.log; chmod 000 $T/n/2026-12-05-tagesroutine.log
wecker_pruefen $T; chmod 600 $T/n/2026-12-05-tagesroutine.log
pruefe "blind: Tagesroutine-Log unlesbar" '(( $(grep -c "Tagesroutine-Log unlesbar" $HALO_HANDELN_LOG) == 1 )) || [[ $(id -u) == 0 ]]'
pruefe "blind: Tagesroutine-Log unlesbar an neon und director" '(( $(zahl "an neon: würde senden.*Tagesroutine-Log unlesbar") == 1 && $(zahl "an director: würde senden.*Tagesroutine-Log unlesbar") == 1 )) || [[ $(id -u) == 0 ]]'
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
