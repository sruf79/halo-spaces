# Prüfung des Protokollblicks (tests/protokollblick.zsh) mit gefälschten Protokollen im Wegwerf-Ordner, ohne Netz, ohne Claude.
# Nicht unter tests/logik/: Abläufe brauchen keine CI (tests/ci-noetig.sh). Schreibt nie nach ~/halo-nacht.
# Aufruf: zsh tests/protokollblick_test.zsh   → je Fall eine Zeile OK/FEHLER, Exitcode 1 bei einem Fehler
emulate -L zsh
HIER=${0:A:h}
T=$(mktemp -d) || exit 1
trap 'rm -rf $T' EXIT
FEHLER=0
N=$T/n; AUS=$T/aus.txt
ok() { if eval "$2"; then print -r -- "OK      $1"; else print -r -- "FEHLER  $1"; FEHLER=1; fi }
neu_anlegen() { rm -rf $N $AUS $AUS.neu; mkdir -p $N/leitstand }
lauf() {   # <JJJJ-MM-TT> [Argumente]: Tageslauf (oder Rückblick), RC und Bildschirm merken
  local d=$1; shift
  HALO_PB_NACHT=$N HALO_PB_AUSGABE=$AUS HALO_PB_HEUTE=$d zsh $HIER/protokollblick.zsh "$@" > $T/out.txt 2>$T/err.txt
  RC=$?
}
zugestellt() { print -r -- "zugestellt $1" >> $AUS }
ls_fehler() { print -r -- "$1 10:0${3:-0}:00 $2" >> $N/leitstand/leitstand.log }   # <Datum> <Text> [<Minute>]
aufr() { print -r -- "$1 06:00:00 Aufräumen: Aufgeräumt: $2 | Rest mit Risiko, nichts angefasst: $3 | - Arbeitskopie /x" >> $N/$1.log }
tag() { python3 -I -c 'import sys, datetime as d; print(d.date.fromisoformat(sys.argv[1]) + d.timedelta(days=int(sys.argv[2])))' $1 $2 }
kopf() { [[ $(head -1 $AUS) == *": $1 neu, $2 bekannt" ]] }

# --- Fall 1: dieselbe Fehlerzeile an Kalendertagen in Folge (Zahlen und Klammer-Zusatz zählen nicht) ---
neu_anlegen
ls_fehler 2026-11-19 "Quelle nicht lesbar: commits.json"
ls_fehler 2026-11-19 "Quelle nicht lesbar: commits.json (fetch)" 5
print -r -- "error connecting to api.github.com" >> $N/leitstand/leitstand.log
ls_fehler 2026-11-20 "Quelle nicht lesbar: commits.json"
lauf 2026-11-20
ok "Fehler an 2 Tagen: Exitcode 0, 0 neu" '(( RC == 0 )) && kopf 0 0'
zugestellt 2026-11-20
ls_fehler 2026-11-21 "Quelle nicht lesbar: commits.json (fetch 2)"
lauf 2026-11-21
ok "Fehler am 3. Tag (Klammer-Zusatz am Ende gleich): Exitcode 3, 1 neu" '(( RC == 3 )) && kopf 1 0'
ok "Meldezeile nennt Dienst, Zeichen, seit, erkannt, Beispiel" \
  'grep -qx "NEU Leitstand | Fehler 3 Tage | seit 19.11. | erkannt 21.11. | 2026-11-19 10:00:00 Quelle nicht lesbar: commits.json" $AUS'
ok "Zeile ohne Zeitstempel, die nicht mit fatal: beginnt, zählt nicht" '[[ $(grep -c "^# NEU" $AUS) == 1 ]] && ! grep -q "error connecting" $AUS'
ok "Bildschirm nur Kopfzeile" '[[ $(<$T/out.txt) == "Protokollblick 21.11.2026: 1 neu, 0 bekannt" ]]'
zugestellt 2026-11-21
ls_fehler 2026-11-22 "Quelle nicht lesbar: commits.json"
lauf 2026-11-22
ok "4. Tag: Exitcode 0, 1 bekannt, keine zweite Meldung" '(( RC == 0 )) && kopf 0 1 && grep -q "^bekannt Leitstand" $AUS'
lauf 2026-11-23
ok "5. Tag ohne Fehler (Serie endete gestern): Exitcode 0, 1 bekannt" '(( RC == 0 )) && kopf 0 1'
lauf 2026-11-24
ok "6. Tag (Serie endete vorgestern): verschwunden, 0 bekannt" '(( RC == 0 )) && kopf 0 0 && ! grep -q "^# " <(grep -v "^# Zahlen" $AUS)'
for d in 2026-11-25 2026-11-26; do ls_fehler $d "Quelle nicht lesbar: commits.json"; lauf $d; zugestellt $d; done
ok "wieder 2 Tage: noch keine Meldung" '(( RC == 0 )) && kopf 0 0'
ls_fehler 2026-11-27 "Quelle nicht lesbar: commits.json"
lauf 2026-11-27
ok "verschwunden und am 3. Tag wieder da: neue Meldung (Exitcode 3)" '(( RC == 3 )) && kopf 1 0 && grep -q "seit 25.11." $AUS'
ls_fehler 2026-11-28 "Quelle nicht lesbar: commits.json"
lauf 2026-11-28
ok "Zustellung gescheitert (kein „zugestellt“): am nächsten Tag wieder NEU, Exitcode 3" '(( RC == 3 )) && kopf 1 0'
zugestellt 2026-11-28
ls_fehler 2026-11-29 "Quelle nicht lesbar: ci.json"
lauf 2026-11-29
ok "andere Fehlerzeile an einem Tag: zählt getrennt, alte bleibt bekannt" '(( RC == 0 )) && kopf 0 1'

# --- Fall 1b: „fatal:“ ohne Zeitstempel zählt als Fehlerzeile (Entscheidung orga 10.12.2026), Datum der Folgezeile ---
neu_anlegen
L=$N/leitstand/leitstand.log
for d in 2026-11-19 2026-11-20; do
  print -r -- "fatal: ambiguous argument 'origin/main': unknown revision or path not in the working tree." >> $L
  print -r -- "Use '--' to separate paths from revisions, like this:" >> $L
  ls_fehler $d "Kein Fehlertext"
done
lauf 2026-11-20
ok "fatal: an 2 Tagen: keine Meldung" '(( RC == 0 )) && kopf 0 0'
print -r -- "fatal: ambiguous argument 'origin/main': unknown revision or path not in the working tree." >> $L
ls_fehler 2026-11-21 "Kein Fehlertext"
lauf 2026-11-21
ok "fatal: am 3. Tag (Datum der folgenden Zeile mit Zeitstempel): Meldung" \
  '(( RC == 3 )) && kopf 1 0 && grep -q "^NEU Leitstand | Fehler 3 Tage | seit 19.11. | erkannt 21.11. | fatal: ambiguous argument" $AUS && ! grep -q "Use .--" $AUS'
neu_anlegen
for d in 2026-11-19 2026-11-20; do print -r -- "fatal: unable to access x: Could not resolve host" >> $L; ls_fehler $d "ok"; done
print -r -- "fatal: unable to access x: Could not resolve host" >> $L
touch -t 202611211200 $L
lauf 2026-11-21
ok "fatal: am Dateiende ohne Folgezeile: Datum der letzten Änderung" '(( RC == 3 )) && grep -q "erkannt 21.11. | fatal: unable to access" $AUS'

# --- Fall 2: Aufräumen der Nacht, Läufe statt Tage ---
neu_anlegen
aufr 2026-11-21 0 27; aufr 2026-11-22 0 30
lauf 2026-11-22
ok "Aufgeräumt 0 zweimal: keine Meldung" '(( RC == 0 )) && kopf 0 0'
print -r -- "2026-11-23 02:30:06 ausgelassen: Thunderbird mit Marionette" > $N/2026-11-23.log
lauf 2026-11-23
ok "Tag ohne Lauf: unterbricht nicht, meldet aber noch nicht" '(( RC == 0 )) && kopf 0 0'
aufr 2026-11-24 0 39
lauf 2026-11-24
ok "dritter Lauf mit 0 trotz Rest (über einen Tag ohne Lauf): Meldung" \
  '(( RC == 3 )) && grep -q "^NEU Aufräumen Nacht | Ergebnis 0 dreimal | seit 21.11. | erkannt 24.11." $AUS'
neu_anlegen
aufr 2026-11-21 0 27; aufr 2026-11-22 0 0; aufr 2026-11-23 0 39; aufr 2026-11-24 0 35
lauf 2026-11-24
ok "Aufgeräumt 0 mit Rest 0 dazwischen: unterbricht die Serie" '(( RC == 0 )) && kopf 0 0'
neu_anlegen
aufr 2026-11-21 0 27; aufr 2026-11-22 1 30; aufr 2026-11-23 0 39; aufr 2026-11-24 0 35
lauf 2026-11-24
ok "Aufgeräumt über 0 dazwischen: unterbricht die Serie" '(( RC == 0 )) && kopf 0 0'
neu_anlegen
aufr 2026-11-21 0 27; aufr 2026-11-22 0 30; aufr 2026-11-23 0 31; aufr 2026-11-23 2 31
lauf 2026-11-23
ok "zwei Zeilen an einem Tag: die letzte zählt" '(( RC == 0 )) && kopf 0 0'
print -r -- "2026-11-24 05:05:04 Runde 1 beendet (Exitcode 0): Aufgeräumt wurden 0 Reste, 46 mit Risiko" > $N/2026-11-24.log
lauf 2026-11-24
ok "Text von Claude („Aufgeräumt wurden“) zählt nicht" '(( RC == 0 )) && kopf 0 0'

# --- Fall 3: lange Serie über das Lesefenster (31 Tage) hinaus: nie eine zweite Meldung ---
neu_anlegen
d=2026-11-01; meld=0; zweite=0
for i in {1..40}; do
  aufr $d 0 40; ls_fehler $d "FEHLER Push nach sruf79/halo-status"
  lauf $d; (( RC == 3 )) && { (( meld )) && zweite=1; meld=1 }; (( RC != 0 && RC != 3 )) && zweite=1
  zugestellt $d; d=$(tag $d 1)
done
ok "40 Tage Serie (länger als das Fenster): genau einmal gemeldet" '(( meld == 1 && zweite == 0 )) && kopf 0 2'

# --- Fall 4: Morgenbrief ---
neu_anlegen
mb() { print -r -- "$1 08:30:10 Bericht /x/$1-bericht.md, Brief [handeln]: Morgenbrief: x" > $N/$1-morgenbrief.log }
mb 2026-11-20; print -r -- "2026-11-20 08:30:17 Push: Warning: this sign-in ends soon" >> $N/2026-11-20-morgenbrief.log
print -r -- "gesendet" >> $N/2026-11-20-morgenbrief.log
mb 2026-11-22; print -r -- "2026-11-22 08:30:12 Wochenende – nichts Auffälliges, keine Meldung (Bericht geschrieben)" >> $N/2026-11-22-morgenbrief.log
mb 2026-11-23; mb 2026-11-24
lauf 2026-11-24
ok "Morgenbrief: Wochenende und zweizeiliges „gesendet“ zählen nicht als 0; zwei Läufe ohne Push: keine Meldung" '(( RC == 0 )) && kopf 0 0'
mb 2026-11-25; print -r -- "2026-11-25 08:30:20 PUSH-FEHLER morgenbrief Warning: x 25" >> $N/2026-11-25-morgenbrief.log
lauf 2026-11-25
ok "Morgenbrief: dritter Lauf ohne „Push: gesendet“: Meldung Ergebnis 0" '(( RC == 3 )) && grep -q "^NEU Morgenbrief | Ergebnis 0 dreimal | seit 23.11. | erkannt 25.11." $AUS'
ok "Zahlen der letzten drei Tage stehen als #-Zeilen" '[[ $(grep -c "^# Zahlen: " $AUS) == 3 ]] && grep -q "^# Zahlen: 25.11. Morgenbrief F1 L1 N1" $AUS'

# --- Fall 5: Aufräumen nach dem Release ---
neu_anlegen
R=$N/aufraeumen-nach-release.log
for v d in v1.0.0 2026-11-21 v1.0.1 2026-11-22 v1.0.2 2026-11-23; do
  print -r -- "$d 06:00:00 $v 5 Board-Einträge, 1 offene Issues" >> $R
  print -r -- "$d 09:00:00 $v Claude beendet (Exitcode 0): fertig" >> $R
  print -r -- "$d 09:00:05 $v Board geschlossen 0, Issues geschlossen 0, an den Maintainer 0, offen 9, ausgelassen 0" >> $R
done
lauf 2026-11-23
ok "Release-Aufräumen: dreimal 0 trotz Kandidaten: Meldung" '(( RC == 3 )) && grep -q "^NEU Aufräumen Release | Ergebnis 0 dreimal" $AUS'
neu_anlegen
for v d in v1.0.0 2026-11-21 v1.0.1 2026-11-22 v1.0.2 2026-11-23; do
  print -r -- "$d 06:00:00 $v 0 Board-Einträge, 0 offene Issues" >> $R
  print -r -- "$d 09:00:00 $v Claude beendet (Exitcode 1): kaputt" >> $R
  print -r -- "$d 09:00:05 $v Board geschlossen 0, Issues geschlossen 0, an den Maintainer 0, offen 9, ausgelassen 0" >> $R
done
lauf 2026-11-23
ok "Release-Aufräumen: 0 ohne Kandidaten keine Null-Meldung; Exitcode 1 an 3 Tagen ist ein Fehler" \
  '(( RC == 3 )) && kopf 1 0 && grep -q "^NEU Aufräumen Release | Fehler 3 Tage" $AUS'

# --- Fall 6: kaputte Bytes, Grenzen der Ausgabe ---
neu_anlegen
for d in 2026-11-21 2026-11-22 2026-11-23; do
  printf '%s 10:00:00 FEHLER kaputt \xff\xfe Ende\n' $d >> $N/leitstand/leitstand.log
  for b in {a..k}; do ls_fehler $d "FEHLER Quelle $b nicht lesbar: ${(l:200::x:)}"; done
done
lauf 2026-11-23
ok "Bytes \\xff\\xfe: kein Abbruch" '(( RC == 3 ))'
ok "höchstens 10 Zeilen ohne #, je höchstens 160 Zeichen" \
  '(( $(grep -vc "^#" $AUS) <= 10 )) && [[ -z $(awk "length > 160" $AUS | grep -v "^#") ]]'
ok "Neues über die 10 Zeilen hinaus steht als # OFFEN" '(( $(grep -c "^# OFFEN " $AUS) == 12 - 9 ))'
zugestellt 2026-11-23
for b in {a..k}; do ls_fehler 2026-11-24 "FEHLER Quelle $b nicht lesbar: ${(l:200::x:)}"; done
printf '%s 10:00:00 FEHLER kaputt \xff\xfe Ende\n' 2026-11-24 >> $N/leitstand/leitstand.log
lauf 2026-11-24
ok "OFFEN gilt trotz „zugestellt“ nicht als gemeldet: am nächsten Tag NEU" '(( RC == 3 )) && kopf 3 9'
ok ".neu nicht liegen geblieben" '[[ ! -e $AUS.neu ]]'

# --- Fall 7: Rückblick, Fehlerfälle ---
neu_anlegen
for d in 2026-11-19 2026-11-20 2026-11-21; do ls_fehler $d "Quelle nicht lesbar: commits.json"; done
lauf 2026-11-25 rueckblick 2026-11-19
ok "Rückblick: Fund mit Tag der Erkennung, schreibt nichts" \
  '(( RC == 0 )) && grep -q "^21.11. NEU Leitstand | Fehler 3 Tage | seit 19.11. | erkannt 21.11." $T/out.txt && [[ ! -e $AUS ]]'
lauf 2026-11-25 rueckblick
ok "Rückblick ohne Datum: Exitcode 2" '(( RC == 2 ))'
lauf 2026-11-25 sonstwas
ok "unbekannter Modus: Exitcode 2, nichts geschrieben" '(( RC == 2 )) && [[ ! -e $AUS ]]'
rm -rf $N; AUS=
lauf 2026-11-25
ok "Ordner fehlt (Ausgabe nicht schreibbar): Exitcode 1" '(( RC == 1 ))'
mkdir -p $N; AUS=$T/gibtsnicht/aus.txt
lauf 2026-11-25
ok "Ausgabe in fehlendem Ordner: Exitcode 1" '(( RC == 1 ))'
AUS=$T/aus.txt

# --- Fall 8: das Skript ruft nichts nach außen ---
ok "kein push, claude, gh, curl, an_neon als Aufruf im Skript" \
  '! grep -v "^#" $HIER/protokollblick.zsh | grep -nE "(^|[;&|( ])(push|claude|gh|curl|an_neon|ssh|osascript)( |\(|$)|subprocess|urllib|socket|os\.system|popen"'

exit $FEHLER
