#!/bin/zsh
# Prüfung von tests/stillstand-waechter.sh ohne Netz, ohne Claude, ohne Thunderbird: Wegwerf-Ordner statt ~/halo-nacht,
# Wegwerf-Repo, Attrappen für gh und den Meldeweg (nichts wird gesendet). Jeder Fall hat eine Gegenprobe.
#   zsh tests/stillstand-waechter_test.zsh    eine Zeile OK/FEHLER je Prüfung, Exitcode 1 bei einem Fehler
emulate -L zsh
HIER=${0:A:h}
W=$HIER/stillstand-waechter.sh
T=$(mktemp -d); trap 'rm -rf $T' EXIT
export GIT_AUTHOR_NAME=t GIT_AUTHOR_EMAIL=t@t GIT_COMMITTER_NAME=t GIT_COMMITTER_EMAIL=t@t
FEHLER=0
pruefe() { if eval "$2" >/dev/null 2>&1; then print "OK      $1"; else print "FEHLER  $1"; FEHLER=1; fi }

NACHT=$T/nacht; mkdir -p $NACHT $T/ci
# Attrappe gh: „run list -R <Repo> --branch <Zweig> …“ gibt die Zahl laufender Läufe aus $T/ci/<Zweig mit - statt />
cat > $T/gh <<'EOF'
#!/bin/zsh
z=; while (( $# )); do [[ $1 == --branch ]] && z=$2; shift; done
f=${0:h}/ci/${z//\//-}; [[ -r $f ]] && cat $f || print 0
EOF
# Attrappe Meldeweg: „<Ziel> <Text>“ → Zeile in gemeldet.txt (Rückgabe 0); mit $T/melden-geht-nicht: Rückgabe 1
cat > $T/melden <<'EOF'
#!/bin/zsh
f=${0:h}
[[ -e $f/melden-geht-nicht ]] && exit 1
print -r -- "$1	$2" >> $f/gemeldet.txt
EOF
chmod +x $T/gh $T/melden

# Mittag Wiener Zeit als Bezug (Epoche), alle Zeiten davon abhängig
# Sekunden ausdrücklich :00: BSD date -j füllt sie sonst aus der echten Uhr (Ursache des Flackerns, 14.12.2026)
J0=$(TZ=Europe/Vienna date -j -f '%Y-%m-%d %H:%M:%S' '2026-12-14 12:00:00' +%s)
min() { print $(( J0 + $1 * 60 )) }   # Epoche für „Minuten nach 12:00“ (negativ erlaubt)

# Wegwerf-Repo mit Zweig pruef/x. Der Start-Commit liegt einen Tag vor dem Bezug: mit der echten Uhr datiert lag er ab dem
# 15.12.2026 nach der simulierten Zeit, galt als Fortschritt „in der Zukunft“ und kein Stillstand wurde mehr gemeldet
# (15 FEHLER auf main, Befund 20.12.2026)
d0="@$(min -1440) +0100"
git init -q -b main $T/r; GIT_AUTHOR_DATE=$d0 GIT_COMMITTER_DATE=$d0 git -C $T/r commit -q --allow-empty -m "Start"
git -C $T/r branch pruef/x; git -C $T/r branch pruef/y

bau_eintragen() {   # <Start-Minute> <id> <Titel> <Zweig>: Kette „PID des Tests“ (der erste Eintrag wird übersprungen, wie board.sh)
  print -r -- "$(min $1)	$2	$3	$$,$$	$4	$T/r" >> $T/in-arbeit.tsv
}
lauf() {   # lauf <Minute nach 12:00>
  HALO_ST_JETZT=$(min $1) HALO_NACHT_DIR=$NACHT HALO_IN_ARBEIT=$T/in-arbeit.tsv HALO_ST_BAUTEN=$T/bauten.txt HALO_ST_REPO=$T/r \
  HALO_ST_GH=$T/gh HALO_ST_MELDEN=$T/melden zsh $W 2>&1
}
zahl() { if [[ -r $T/gemeldet.txt ]]; then grep -c "$1" $T/gemeldet.txt; else print 0; fi }   # Zeilen mit Muster
neu() { rm -rf $T/in-arbeit.tsv $T/bauten.txt $T/gemeldet.txt $T/melden-geht-nicht $NACHT/*(N) $T/ci; mkdir -p $T/ci $NACHT; }

# --- (b) Stillstand: 45 Minuten → neon, 90 Minuten → zusätzlich director ---
neu; bau_eintragen 0 A1 "Mail: Probe" pruef/x
lauf 30 >/dev/null
pruefe "unter 45 Minuten ohne Fortschritt: keine Meldung" '[[ ! -e $T/gemeldet.txt ]]'
lauf 50 >/dev/null
pruefe "nach 50 Minuten: eine Meldung an neon „Bau pruef/x steht seit 50 Minuten“" '[[ $(zahl "^neon.*INFO Stillstands-Wächter: Bau pruef/x steht seit 50 Minuten") == 1 ]]'
pruefe "Gegenprobe: nach 50 Minuten noch keine Meldung an director" '[[ $(zahl "^director") == 0 ]]'
# --- (c) je Stufe nur einmal ---
lauf 65 >/dev/null; lauf 80 >/dev/null
pruefe "weitere Läufe unter 90 Minuten: neon bleibt bei einer Meldung" '[[ $(zahl "^neon") == 1 ]]'
lauf 95 >/dev/null
pruefe "nach 95 Minuten: zusätzlich eine Meldung an director, neon weiter nur eine" '[[ $(zahl "^director.*steht seit 95 Minuten") == 1 && $(zahl "^neon") == 1 ]]'
lauf 110 >/dev/null; lauf 200 >/dev/null
pruefe "Gegenprobe: spätere Läufe melden nichts mehr (je Stufe eine Meldung)" '[[ $(zahl "^neon") == 1 && $(zahl "^director") == 1 ]]'
pruefe "Lauf-Marke wird geschrieben (Selbstüberwachung)" '[[ $(<$NACHT/stillstand-waechter.lauf) == $(min 200) ]]'

# --- (e) nach neuem Fortschritt wieder scharf (Commit auf dem Zweig) ---
d="@$(min 205) +0100"
git -C $T/r checkout -q pruef/x; print a > $T/r/a; git -C $T/r add a
GIT_AUTHOR_DATE=$d GIT_COMMITTER_DATE=$d git -C $T/r commit -qm "Mail: Fortschritt"; git -C $T/r checkout -q main
lauf 230 >/dev/null
pruefe "Commit vor 25 Minuten ist Fortschritt: keine neue Meldung" '[[ $(zahl "^neon") == 1 && $(zahl "^director") == 1 ]]'
lauf 260 >/dev/null
pruefe "55 Minuten nach dem Commit: wieder scharf, neon bekommt eine zweite Meldung (steht seit 55 Minuten)" '[[ $(zahl "^neon.*steht seit 55 Minuten") == 1 && $(zahl "^neon") == 2 ]]'
pruefe "Gegenprobe: director erst nach weiteren 45 Minuten, jetzt noch nicht" '[[ $(zahl "^director") == 1 ]]'
lauf 300 >/dev/null
pruefe "95 Minuten nach dem Commit: director bekommt die zweite Meldung" '[[ $(zahl "^director") == 2 ]]'

# --- (a) laufender CI-Lauf = Fortschritt ---
neu; bau_eintragen 0 A2 "Mail: CI" pruef/y
print 1 > $T/ci/pruef-y
lauf 50 >/dev/null; lauf 100 >/dev/null
pruefe "laufender CI-Lauf: auch nach 100 Minuten keine Meldung" '[[ ! -e $T/gemeldet.txt ]]'
print 0 > $T/ci/pruef-y
lauf 120 >/dev/null
pruefe "CI-Lauf zuletzt bei 100 Minuten gesehen, jetzt 20 Minuten Pause: keine Meldung" '[[ ! -e $T/gemeldet.txt ]]'
lauf 150 >/dev/null
pruefe "Gegenprobe: 50 Minuten nach dem letzten CI-Lauf: Meldung an neon" '[[ $(zahl "^neon.*Bau pruef/y steht seit 50 Minuten") == 1 ]]'

# --- Logdatei des Agenten als Fortschritt ---
neu; bau_eintragen 0 A3 "Mail: Log" pruef/y
mkdir -p $NACHT/bau; print Zeile > $NACHT/bau/pruef-y.log; touch -t $(TZ=Europe/Vienna date -j -r $(min 70) +%Y%m%d%H%M.%S) $NACHT/bau/pruef-y.log
lauf 100 >/dev/null
pruefe "neue Ausgabezeile in der Logdatei (vor 30 Minuten) ist Fortschritt: keine Meldung" '[[ ! -e $T/gemeldet.txt ]]'
rm -rf $NACHT/bau
lauf 130 >/dev/null
pruefe "Gegenprobe: ohne Logdatei ist der Bau seit dem Start still, Meldung" '[[ $(zahl "^neon") == 1 ]]'

# --- Eintrag ohne lebenden Prozess und ohne Zweig, Bauten-Datei ---
neu; print -r -- "$(min 0)	A4	Mail: tot	999999,999998	pruef/y	$T/r" > $T/in-arbeit.tsv
lauf 100 >/dev/null
pruefe "Eintrag ohne lebenden Prozess der Kette: kein Bau, keine Meldung" '[[ ! -e $T/gemeldet.txt ]]'
neu; print -r -- "pruef/y	$(min 0)	Auftrag director" > $T/bauten.txt
lauf 100 >/dev/null
pruefe "Eintrag in bauten.txt (Auftrag ohne Board-Eintrag): wird überwacht und gemeldet" '[[ $(zahl "^neon.*pruef/y steht seit 100 Minuten") == 1 ]]'
neu; bau_eintragen 0 A5 "Mail: ohne Zweig" -
lauf 100 >/dev/null
pruefe "Bau ohne Zweig (Schlüssel = Board-ID, nur Start als Fortschritt): Meldung mit der ID" '[[ $(zahl "^neon.*Bau A5 steht seit 100 Minuten") == 1 ]]'

# --- Zustellung scheitert: nicht als gesendet gewertet, nächster Lauf versucht es erneut ---
neu; bau_eintragen 0 A6 "Mail: Zustellung" pruef/y; : > $T/melden-geht-nicht
lauf 50 >/dev/null
pruefe "Meldeweg scheitert: Fehlerzeile im Protokoll, nichts als gesendet vermerkt" 'grep -q "MELDUNG NEON FEHLGESCHLAGEN pruef/y" $NACHT/stillstand-waechter.log && [[ ! -e $T/gemeldet.txt ]]'
rm $T/melden-geht-nicht; lauf 65 >/dev/null
pruefe "Meldeweg wieder da: die Meldung kommt beim nächsten Lauf (genau einmal)" '[[ $(zahl "^neon") == 1 ]]'

# --- (d) Schweigefenster 23:30–01:15 ---
nacht() { print $(( ($(TZ=Europe/Vienna date -j -f "%Y-%m-%d %H:%M:%S" "$1:00" +%s) - J0) / 60 )) }
neu; bau_eintragen $(( $(nacht '2026-12-14 20:00') )) A7 "Mail: Nacht" pruef/y
lauf $(nacht '2026-12-14 23:29') >/dev/null
pruefe "23:29: noch kein Schweigefenster, Meldung kommt" '[[ $(zahl "^neon") == 1 ]]'
neu; bau_eintragen $(nacht '2026-12-14 20:00') A7 "Mail: Nacht" pruef/y
lauf $(nacht '2026-12-14 23:30') >/dev/null; lauf $(nacht '2026-12-15 00:30') >/dev/null; lauf $(nacht '2026-12-15 01:14') >/dev/null
pruefe "23:30 bis 01:14: keine Meldung" '[[ ! -e $T/gemeldet.txt ]]'
pruefe "im Schweigefenster wird trotzdem die Lauf-Marke geschrieben" '[[ $(<$NACHT/stillstand-waechter.lauf) == $(( J0 + 60 * $(nacht "2026-12-15 01:14") )) ]]'
lauf $(nacht '2026-12-15 01:15') >/dev/null
pruefe "Gegenprobe: ab 01:15 wird der stehengebliebene Bau gemeldet" '[[ $(zahl "^neon") == 1 && $(zahl "^director") == 1 ]]'

# --- Schleife baut nicht (Maintainer 24.12.2026): 30 Minuten ohne Bau-Runde und ohne erlaubten Grund → neon und director einmal ---
schleife() { print -r -- "$$ $(ps -o lstart= -p $$)" > $NACHT/schleife.lock }   # lebende Schleife (PID des Tests)
pz() {   # <Minute> <Schritt> <wartet bis: Minute oder -> <PID oder -> <Text>
  local wb=-; [[ $3 != - ]] && wb=$(TZ=Europe/Vienna date -r $(min $3) +%H:%M)
  print -r -- "$(TZ=Europe/Vienna date -r $(min $1) '+%FT%T%z')	$2	$wb	$4	$5" >> $NACHT/lauf.puls
}
sb() { zahl "^$1.*Schleife beginnt seit" }
neu; schleife
pz -21 runde-bauen 100 999999 "Modell opus"; pz -20 runde - - "Phase tag"; pz -12 runde abnahme; pz -11 runde-abnahme 50 999998 abnahme-je-lauf.zsh
pz -10 warten 0 - "vorige Runde kürzer als eine Minute"; pz 0 runde - - "Phase tag"; pz 1 runde-abnahme 60 999997 abnahme-je-lauf.zsh
pz 2 warten 15 - "vorige Runde kürzer als eine Minute"
lauf 5 >/dev/null
pruefe "Vorfall nachgestellt: 25 Minuten nach der letzten Bau-Runde noch keine Meldung" '[[ $(sb neon) == 0 && $(sb director) == 0 ]]'
lauf 12 >/dev/null
pruefe "32 Minuten ohne Bau-Runde, nur „vorige Runde kürzer als eine Minute“: je eine Meldung an neon und director" '[[ $(sb neon) == 1 && $(sb director) == 1 ]]'
pruefe "Meldung nennt Beginn der Strecke und die letzte Puls-Zeile" 'grep -q "^neon.*seit 11:40).*zuletzt im Puls: warten: vorige Runde kürzer als eine Minute" $T/gemeldet.txt'
pz 15 warten 30 - "vorige Runde kürzer als eine Minute"; lauf 27 >/dev/null; lauf 42 >/dev/null
pruefe "Gegenprobe: dieselbe Strecke meldet nicht noch einmal" '[[ $(sb neon) == 1 && $(sb director) == 1 ]]'
pz 45 runde-bauen 145 999996 "Modell opus"; lauf 50 >/dev/null
pruefe "Bau-Runde begonnen: keine Meldung, Zustand gelöscht (wieder scharf)" '[[ $(sb neon) == 1 && ! -e $NACHT/stillstand-waechter.schleife ]]'
pz 47 warten 60 - "Gruppe ohne Ergebnis"; pz 60 warten 75 - "vorige Runde kürzer als eine Minute"; lauf 77 >/dev/null
pruefe "neue Strecke („Gruppe ohne Ergebnis“ ist kein erlaubter Grund): zweite Meldung an beide" '[[ $(sb neon) == 2 && $(sb director) == 2 ]]'

neu; schleife; pz -55 runde-bauen 65 999995 "Modell opus"; pz 0 warten 15 - "Gruppe ohne Ergebnis"; lauf 1 >/dev/null
pruefe "lange Runde (55 Min.), dann Gruppe ohne Ergebnis: keine Meldung „baut nicht“" '[[ $(sb neon) == 0 && $(sb director) == 0 ]]'
lauf 31 >/dev/null
pruefe "Gegenprobe: 31 Minuten nach dem Ende der Runde ohne weiteren Grund: Meldung" '[[ $(sb neon) == 1 && $(sb director) == 1 ]]'

neu; schleife
for m in -60 -45 -30 -15 0; do pz $m warten $(( m + 15 )) - "Bau wartet auf den Mac: CI-Lauf auf dem GitHub-Runner"; done
lauf 10 >/dev/null
pruefe "erlaubt: Mac belegt seit 70 Minuten, keine Meldung" '[[ ! -e $T/gemeldet.txt ]]'
neu; schleife; pz -50 warten 10 - "5-Stunden-Fenster"; lauf 30 >/dev/null
pruefe "erlaubt: 5-Stunden-Fenster bis 12:10, um 12:30 keine Meldung „baut nicht“" '[[ $(sb neon) == 0 && $(sb director) == 0 ]]'
lauf 45 >/dev/null
pruefe "Gegenprobe: 35 Minuten nach dem Ende der Wartezeit ohne weiteren Grund: Meldung" '[[ $(sb neon) == 1 ]]'
for g in "pausiert bis 2026-12-14T14:00 – Probe" "Nachtlauf läuft noch (lauf.lock)" "nach 21:15 keine neue Gruppe" "nichts wählbar (frei 0)" "nichts wählbar (frei -3)" "Limit"; do
  neu; schleife; for m in -45 -30 -15 0; do pz $m warten $(( m + 15 )) - "$g"; done; lauf 10 >/dev/null
  pruefe "erlaubt: „$g“, keine Meldung" '[[ ! -e $T/gemeldet.txt ]]'
done
for g in "nichts wählbar (frei 47)" "ein neuer unbekannter Grund"; do
  neu; schleife; for m in -45 -30 -15 0; do pz $m warten $(( m + 15 )) - "$g"; done; lauf 10 >/dev/null
  pruefe "nicht erlaubt: „$g“, Meldung an neon und director" '[[ $(sb neon) == 1 && $(sb director) == 1 ]]'
done
neu; schleife; pz -100 runde-bauen 20 $$ "Modell opus"; lauf 0 >/dev/null
pruefe "lange laufende Bau-Runde (PID lebt, 100 Minuten): keine Meldung" '[[ ! -e $T/gemeldet.txt ]]'
neu; schleife; pz -50 runde-abnahme 20 $$ abnahme-je-lauf.zsh; lauf 0 >/dev/null
pruefe "laufende Abnahme (PID lebt, 50 Minuten): keine Meldung" '[[ ! -e $T/gemeldet.txt ]]'
neu; for m in -45 -30 -15 0; do pz $m warten $(( m + 15 )) - "vorige Runde kürzer als eine Minute"; done; lauf 10 >/dev/null
pruefe "Schleife lebt nicht (kein schleife.lock): keine Meldung „baut nicht“" '[[ $(sb neon) == 0 ]]'
neu; schleife; for m in 545 560 575 590; do pz $m warten $(( m + 15 )) - "vorige Runde kürzer als eine Minute"; done; lauf 600 >/dev/null
pruefe "Abend (22:00): keine Meldung" '[[ ! -e $T/gemeldet.txt ]]'
neu; schleife; : > $T/melden-geht-nicht
for m in -45 -30 -15 0; do pz $m warten $(( m + 15 )) - "vorige Runde kürzer als eine Minute"; done; lauf 10 >/dev/null
pruefe "Meldeweg scheitert: Fehlerzeile, nichts als gemeldet vermerkt" 'grep -q "MELDUNG NEON FEHLGESCHLAGEN Schleife-baut-nicht" $NACHT/stillstand-waechter.log && [[ ! -e $T/gemeldet.txt ]]'
rm $T/melden-geht-nicht; lauf 12 >/dev/null; lauf 14 >/dev/null
pruefe "Meldeweg wieder da: je genau eine Meldung nachgeholt" '[[ $(sb neon) == 1 && $(sb director) == 1 ]]'

exit $FEHLER
