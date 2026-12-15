#!/bin/zsh
# Prüft tests/flacker-zaehlen.py (RAS_o): mindestens 5 verschiedene Läufe in 7 Tagen nur durch Wiederholung grün.
# Ohne Netz, ohne Board.   zsh tests/flacker_zaehlen_test.zsh   eine Zeile OK/FEHLER je Fall, Exitcode 1 bei einem Fehler
emulate -L zsh
HIER=${0:A:h}; T=$(mktemp -d); trap 'rm -rf $T' EXIT; F=0
Z=$HIER/flacker-zaehlen.py TAB=$'\t'
pruefe() { if eval "$2" >/dev/null 2>&1; then print "OK      $1"; else print "FEHLER  $1"; F=1; fi }
L=$T/flackern.log
z() {   # <Zeit> <Ereignis> <Lauf> <Prüfung>
  print -r -- "$1	$2	$3	1	main	abc1234	linux (esr, 1/4)	$4	Messwert" >> $L
}
: > $L
# A: fünf verschiedene Läufe, davon einer mit zwei Jobs (zählt einmal) -> zählt 5
for i in 1 2 3 4 5; do z "2026-12-12 10:0$i:00" flackert 10$i "Prüfung A"; done
z "2026-12-12 10:05:30" flackert 105 "Prüfung A"
# B: vier Läufe -> zu wenig
for i in 1 2 3 4; do z "2026-12-13 10:0$i:00" flackert 20$i "Prüfung B"; done
# C: viele Ereignisse, die nicht zählen (flackert-alt, bleibt-rot, rot, zweimal, reihenfolgeabhängig)
for i in 1 2 3 4 5 6; do z "2026-12-13 11:0$i:00" flackert-alt 30$i "Prüfung C"; z "2026-12-13 11:0$i:00" bleibt-rot 30$i "Prüfung C"; z "2026-12-13 11:0$i:00" rot 30$i "Prüfung C"; z "2026-12-13 11:0$i:00" zweimal 30$i "Prüfung C"; z "2026-12-13 11:0$i:00" reihenfolgeabhängig 30$i "Prüfung C"; done
# D: fünf Läufe, aber vier davon älter als 7 Tage -> zu wenig im Fenster
z "2026-12-14 09:00:00" flackert 401 "Prüfung D"
for i in 2 3 4 5; do z "2026-12-0$i 09:00:00" flackert 40$i "Prüfung D"; done
# E: Rand: Fenster 7 Tage bis Ende des Stichtags (7.12. 23:59:59 liegt außerhalb, 8.12. 00:00:00 innerhalb); E hat einen Lauf außen, Randfall alle innen
z "2026-12-07 23:59:59" flackert 501 "Prüfung E"; for i in 2 3 4 5; do z "2026-12-08 00:00:0$i" flackert 50$i "Prüfung E"; z "2026-12-08 00:00:0$i" flackert 60$i "Randfall innen"; done; z "2026-12-08 00:00:00" flackert 601 "Randfall innen"
# F: ungültiges Byte, Kurzzeile und falsches Datum stören nicht
printf '2026-12-14 08:00:00\tflackert\t601\t1\tmain\tabc\tjob\tPr\xc3\n' >> $L
print -r -- "kaputt" >> $L; print -r -- "nicht-datum	flackert	1	1	main	a	j	Prüfung G	x" >> $L
aus() { python3 -I $Z --log $L --datum 2026-12-14 "$@" }
pruefe "A mit 5 verschiedenen Läufen steht in der Liste (derselbe Lauf mit zwei Jobs zählt einmal)" '[[ "$(aus --namen)" == *"Prüfung A"* ]]'
pruefe "Gegenprobe B: nur 4 Läufe, nicht in der Liste" '[[ "$(aus --namen)" != *"Prüfung B"* ]]'
pruefe "Gegenprobe C: flackert-alt, bleibt-rot, rot, zweimal und reihenfolgeabhängig zählen nicht" '[[ "$(aus --namen)" != *"Prüfung C"* ]]'
pruefe "Gegenprobe D: Läufe außerhalb der 7 Tage zählen nicht" '[[ "$(aus --namen)" != *"Prüfung D"* ]]'
pruefe "Rand E: das Fenster beginnt nach dem 7. Tag davor (7.12. 23:59:59 außen, 8.12. 00:00:00 innen)" '[[ "$(aus --namen)" != *"Prüfung E"* && "$(aus --namen)" == *"Randfall innen"* ]]'
pruefe "--min 4 nimmt B dazu (Schwelle ist ein Parameter)" '[[ "$(aus --namen --min 4)" == *"Prüfung B"* ]]'
pruefe "--tage 14 nimmt D dazu" '[[ "$(aus --namen --tage 14)" == *"Prüfung D"* ]]'
pruefe "Zeile für den Auftrag nennt Anzahl und Läufe" '[[ "$(aus)" == "2 Prüfung(en) mit mindestens 5 Wiederholungen in 7 Tagen (nur durch Wiederholung grün): Prüfung A (5); Randfall innen (5)" ]]'
pruefe "--aus schreibt <datum>-flacker.tsv (Prüfung, Läufe, zuletzt)" 'aus --aus $T >/dev/null && [[ "$(head -1 $T/2026-12-14-flacker.tsv)" == "Prüfung A${TAB}5${TAB}2026-12-12 10:05" && "$(grep -c . $T/2026-12-14-flacker.tsv)" == 2 ]]'
pruefe "fehlendes Protokoll: „keine“, Exitcode 0" '[[ "$(python3 -I $Z --log $T/nichts.log --datum 2026-12-14)" == keine ]]'
pruefe "ungültiges Datum: Exitcode 2" 'python3 -I $Z --log $L --datum quark; [[ $? == 2 ]]'
# Tagesroutine: flacker_zeile liefert die Zeile für den Auftrag; Verdrahtung in der Plan-Runde
SK=$HIER/tagesroutine.sh
FZ=$(sed -n '/^flacker_zeile() {/,/^}/p' $SK)
fz() { ( DIR=$T TAG=2026-12-14 FLACKER_SKRIPT=$Z; export HALO_FLACKERN_LOG=$L; eval $FZ; flacker_zeile ) }
pruefe "flacker_zeile: nennt die Prüfungen, die Zulassung als Testzeit-Eintrag und das Verbot der Lockerung" '[[ "$(fz)" == *"Prüfung A (5)"* && "$(fz)" == *"Testzeit-Einträge (Regel 0"* && "$(fz)" == *"nie die Prüfung abschwächen"* ]]'
pruefe "flacker_zeile: ohne Treffer „keine Prüfung …“, ohne Zulassung" '[[ "$( ( DIR=$T TAG=2026-12-14 FLACKER_SKRIPT=$Z; export HALO_FLACKERN_LOG=$T/nichts.log; eval $FZ; flacker_zeile ) )" == "keine Prüfung mit mindestens 5 Wiederholungen in 7 Tagen" ]]'
pruefe "flacker_zeile: Skript scheitert (Datum ungültig) → FEHLER-Zeile, Flacker-Einträge nicht zugelassen" '[[ "$( ( DIR=$T TAG=quark FLACKER_SKRIPT=$Z; export HALO_FLACKERN_LOG=$L; eval $FZ; flacker_zeile ) )" == FEHLER*"nicht zugelassen"* ]]'
SKT=$(<$SK)
pruefe "Verdrahtung: Plan-Runde zählt nach der Häufung und gibt „Flacker (Skript)“ in den Auftrag" '[[ $SKT == *"log \"Häufung: \$HAEUFUNG\""*"FLACKER=\$(flacker_zeile)"*"Häufung (Skript): \$HAEUFUNG"*"Flacker (Skript): \${FLACKER:-nicht gezählt}"* ]]'
exit $F
