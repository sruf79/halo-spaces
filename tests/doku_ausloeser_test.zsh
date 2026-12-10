#!/bin/zsh
# Logik-Test für den Takt der Doku-Prüfung (tests/vorpruefung.zsh doku_geaendert, doku_director_punkte; Maintainer
# 9.12.2026, ENTSCHEIDUNGEN.md „9.12.2026: Vier Entscheidungen zur Fable-md-Prüfung“): Auslöser Samstag, Zuwachs über
# 150 Zeilen in AGENTS.md bzw. ENTSCHEIDUNGEN.md an einem Werktag, Vollprüfung am ersten Samstag im Monat, kein
# Auslöser; je mit Gegenproben. Dazu tests/wochenpruefung.sh --doku ohne Auslöser bzw. ohne Arbeit von Anfang bis Ende
# und der vorgezogene Start aus der Tagesroutine (doku_vorziehen, director 10.12.2026: im Hintergrund, blockiert nicht,
# kein Doppelstart, ohne Auslöser kein Start, samstags nur der LaunchAgent).
# Wegwerf-Ordner mit eigenem Git-Repo (origin = lokales Bare-Repo), gestelltes Datum über HALO_DOKU_DATUM,
# ohne Claude (ein falsches „claude“ im Pfad schlägt Alarm) und ohne Netz.
# Je Fall eine Zeile OK/FEHLER, Exitcode 0 nur bei Erfolg.
#   zsh tests/doku_ausloeser_test.zsh
emulate -L zsh
setopt extendedglob
HIER=${0:A:h}
T=$(mktemp -d)
trap 'rm -rf $T' EXIT
export HALO_UEBERSPRUNGEN_LOG=$T/uebersprungen.log
export HALO_DOKU_STAND=$T/doku-pruefung.stand HALO_DOKU_VOLL=$T/DOKU-VOLL
export GIT_AUTHOR_NAME=test GIT_AUTHOR_EMAIL=test@example.invalid GIT_COMMITTER_NAME=test GIT_COMMITTER_EMAIL=test@example.invalid
zeit() { print 00:00 }
log() { : }
source $HIER/vorpruefung.zsh
fehler=0
pruefe() {   # <Name> <Bedingung>
  if eval $2; then print -r -- "OK $1"; else print -r -- "FEHLER $1"; fehler=1; fi
}

# Wegwerf-Repo: main mit AGENTS.md, ENTSCHEIDUNGEN.md, docs/a.md, tests/dokupruefung-auftrag.md; origin als Bare-Repo
REPO=$T/repo
git init -q -b main $REPO
mkdir -p $REPO/docs $REPO/tests
zeilen() { local i; for i in {1..$2}; do print "Zeile $i $3"; done >> $REPO/$1 }
zeilen AGENTS.md 300 alt; zeilen ENTSCHEIDUNGEN.md 400 alt; zeilen docs/a.md 10 alt
print Auftrag > $REPO/tests/dokupruefung-auftrag.md
git -C $REPO add -A && git -C $REPO commit -qm Anfang
git clone -q --bare $REPO $T/origin.git
git -C $REPO remote add origin $T/origin.git
git -C $REPO fetch -q origin
BASIS=$(git -C $REPO rev-parse main)
commit() { git -C $REPO add -A && git -C $REPO commit -qm "${1:-Änderung}" && git -C $REPO push -q origin main }
zurueck() {   # Repo auf die Basis, Marke auf die Basis, keine DOKU-VOLL
  git -C $REPO reset -q --hard $BASIS && git -C $REPO push -q -f origin main
  print $BASIS > $HALO_DOKU_STAND; rm -f $HALO_DOKU_VOLL
}
fall() {   # <Datum> – setzt RC und AUS; nicht in $(…), damit DOKU_VOLL und DOKU_VORGEZOGEN erhalten bleiben
  HALO_DOKU_DATUM=$1 doku_geaendert > $T/aus; RC=$?
  AUS=$(<$T/aus)
}
# Kalender Dezember 2026: Sa 5.12. erster Samstag, Mo 7.12., Do 10.12., Sa 12.12. zweiter Samstag
SA1=2026-12-05 MO=2026-12-07 DO=2026-12-10 SA2=2026-12-12

# --- Auslöser Samstag ---
zurueck; zeilen docs/a.md 3 neu; commit
fall $SA2
pruefe "Samstag mit geänderter .md: prüfen" '(( RC == 0 ))'
pruefe "Samstag: Teilprüfung, nicht voll, nicht vorgezogen" '[[ -z $DOKU_VOLL && -z $DOKU_VORGEZOGEN ]]'
pruefe "Samstag: geänderte .md in der Liste" '[[ ${DOKU_GEAENDERT[(I)docs/a.md]} -gt 0 ]]'
fall $DO
pruefe "Gegenprobe: dieselbe kleine Änderung am Donnerstag ohne Lauf (still)" '(( RC == 2 ))'
zurueck
fall $SA2
pruefe "Gegenprobe: Samstag ohne Änderung übersprungen (mit Bericht)" '(( RC == 1 ))'

# --- Auslöser Monats-Samstag ---
zurueck
fall $SA1
pruefe "erster Samstag im Monat ohne Änderung: Vollprüfung" '(( RC == 0 && DOKU_VOLL == 1 ))'
pruefe "erster Samstag: Grund nennt die Vollprüfung" '[[ $AUS == *"erster Samstag im Monat"* ]]'
fall $MO
pruefe "Gegenprobe: Montag 7.12. (Monatstag ≤ 7, kein Samstag) ohne Lauf" '(( RC == 2 )) && [[ -z $DOKU_VOLL ]]'
zeilen docs/a.md 3 neu; commit
fall $SA2
pruefe "Gegenprobe: zweiter Samstag mit Änderung nur Teilprüfung" '(( RC == 0 )) && [[ -z $DOKU_VOLL ]]'

# --- Auslöser +150 Zeilen an einem Werktag ---
zurueck; zeilen AGENTS.md 151 neu; commit
fall $DO
pruefe "Donnerstag, AGENTS.md +151: vorgezogen" '(( RC == 0 && DOKU_VORGEZOGEN == 1 ))'
pruefe "vorgezogen ist Teilprüfung, nicht voll" '[[ -z $DOKU_VOLL ]]'
pruefe "vorgezogen: Grund nennt AGENTS.md +151" '[[ $AUS == *"vorgezogen: AGENTS.md +151 Zeilen"* ]]'
pruefe "vorgezogen: AGENTS.md in der Liste der geänderten .md" '[[ ${DOKU_GEAENDERT[(I)AGENTS.md]} -gt 0 ]]'
zurueck; zeilen ENTSCHEIDUNGEN.md 200 neu; commit
fall $DO
pruefe "Donnerstag, ENTSCHEIDUNGEN.md +200: vorgezogen" '(( RC == 0 && DOKU_VORGEZOGEN == 1 ))'
zurueck; zeilen AGENTS.md 150 neu; commit
fall $DO
pruefe "Gegenprobe: genau +150 Zeilen löst nicht aus" '(( RC == 2 )) && [[ -z $DOKU_VORGEZOGEN ]]'
pruefe "Gegenprobe: Grund nennt den Zuwachs" '[[ $AUS == *"AGENTS.md +150"* ]]'
zurueck; zeilen AGENTS.md 100 neu; zeilen ENTSCHEIDUNGEN.md 100 neu; commit
fall $DO
pruefe "Gegenprobe: je Datei +100 (zusammen 200) löst nicht aus" '(( RC == 2 ))'
zurueck; zeilen docs/a.md 500 neu; commit
fall $DO
pruefe "Gegenprobe: +500 Zeilen in einer anderen .md lösen nicht aus" '(( RC == 2 ))'
zurueck; zeilen AGENTS.md 80 neu; commit; zeilen AGENTS.md 80 neu2; commit
fall $DO
pruefe "Zuwachs über mehrere Commits seit der Marke zählt (+160)" '(( RC == 0 && DOKU_VORGEZOGEN == 1 ))'
doku_stand_merken
fall $DO
pruefe "Gegenprobe: nach fertiger Prüfung (neue Marke) kein Auslöser mehr" '(( RC == 2 ))'
# Auslagern abgeschlossener Monate verkleinert die Datei, neue Einträge zählen trotzdem
zurueck; sed -i '' '1,300d' $REPO/ENTSCHEIDUNGEN.md; zeilen ENTSCHEIDUNGEN.md 160 neu; commit
fall $DO
pruefe "ENTSCHEIDUNGEN.md: 300 Zeilen ausgelagert, 160 neu: vorgezogen" '(( RC == 0 && DOKU_VORGEZOGEN == 1 ))'
# Zuwachs nur auf origin/main (lokales main noch alt): zählt ebenfalls
zurueck; zeilen AGENTS.md 151 neu; commit; git -C $REPO reset -q --hard $BASIS
fall $DO
pruefe "Zuwachs nur auf origin/main zählt" '(( RC == 0 && DOKU_VORGEZOGEN == 1 ))'
git -C $REPO reset -q --hard origin/main

# --- Schalter und fehlende Marke ---
zurueck; : > $HALO_DOKU_VOLL
fall $DO
pruefe "Donnerstag mit DOKU-VOLL: Vollprüfung" '(( RC == 0 && DOKU_VOLL == 1 ))'
zurueck; rm -f $HALO_DOKU_STAND
fall $DO
pruefe "Donnerstag ohne Marke: kein Lauf, wartet auf den Samstag" '(( RC == 2 ))'
fall $SA2
pruefe "Samstag ohne Marke: Vollprüfung" '(( RC == 0 && DOKU_VOLL == 1 ))'

# --- Punkte für den director im Bericht ---
B=$T/bericht.md
print -l '# Doku-Prüfung' 'Kurz: x' '## Funde' '1. kein Punkt für den director' '## Für den director' '' '1. Widerspruch A' '2. Ermessen B' '3. Lücke C' '   Fortsetzung' '## Offen aus Vorwochen' '4. alt' > $B
pruefe "director: drei nummerierte Punkte gezählt (andere Abschnitte nicht)" '[[ $(doku_director_punkte $B) == 3 ]]'
print -l '# Doku-Prüfung' '## Für den director' 'keine' > $B
pruefe "director: „keine“ ergibt 0" '[[ $(doku_director_punkte $B) == 0 ]]'
pruefe "director: fehlender Bericht ergibt 0" '[[ $(doku_director_punkte $T/fehlt.md) == 0 ]]'

# --- Vorgezogene Prüfung aus der Tagesroutine (doku_vorziehen, director 10.12.2026) ---
# Statt wochenpruefung.sh ein Attrappen-Skript: schreibt Aufruf und PID, schläft 4 Sekunden (dauert länger als der
# Aufruf dauern darf), dann „fertig“. Kein Claude, kein Netz.
NA=$T/nacht; mkdir -p $NA
FAKE=$T/vp-attrappe.zsh
print -l '#!/bin/zsh' "print -r -- \"\$\$ \$*\" >> $T/vp-starts" 'sleep 4' "print fertig >> $T/vp-fertig" > $FAKE
DOKU_PGREP_MUSTER='zsh [^ ]*vp-attrappe\.zsh --doku( |$)'
vp() {   # <Datum> – setzt VRC, VAUS, VDAUER (Sekunden)
  local t0=$EPOCHREALTIME
  HALO_DOKU_DATUM=$1 doku_vorziehen $FAKE $REPO $NA > $T/vaus; VRC=$?
  VAUS=$(<$T/vaus); VDAUER=$(( EPOCHREALTIME - t0 ))
}
zmodload zsh/datetime
starts() { [[ -r $T/vp-starts ]] && wc -l < $T/vp-starts | tr -d ' ' || print 0 }
# Werktag mit Auslöser: startet im Hintergrund und blockiert nicht
zurueck; zeilen AGENTS.md 151 neu; commit; rm -f $T/vp-starts $T/vp-fertig $NA/*(N)
vp $DO
pruefe "Tagesroutine, Werktag mit Auslöser: gestartet (Rückgabe 0)" '(( VRC == 0 )) && [[ $VAUS == "im Hintergrund gestartet"*"vorgezogen: AGENTS.md +151"* ]]'
pruefe "Tagesroutine, Werktag mit Auslöser: Aufruf kehrt sofort zurück (unter 3 s, Attrappe läuft 4 s)" '(( VDAUER < 3 ))'
for i in {1..20}; do [[ -s $T/vp-starts ]] && break; sleep 0.1; done
pruefe "Tagesroutine, Werktag mit Auslöser: Attrappe läuft mit --doku <Repo>" '[[ $(<$T/vp-starts) == *" --doku $REPO" ]] && [[ ! -e $T/vp-fertig ]]'
VPID=$(cut -d" " -f1 $T/vp-starts)
pruefe "Tagesroutine: Prüfung abgekoppelt (setsid: eigene Prozessgruppe, nicht die des Aufrufers)" \
  '[[ $VPID == <-> && $(ps -o pgid= -p $VPID | tr -d " ") == $VPID && $(ps -o pgid= -p $$ | tr -d " ") != $VPID ]]'
pruefe "Tagesroutine: Marke des Tages angelegt" '[[ -e $NA/$DO-doku-vorgezogen.gestartet ]]'
# bereits laufende Prüfung: kein zweiter Start (Prozess; Marke entfernt, damit der Prozess allein entscheidet)
rm -f $NA/$DO-doku-vorgezogen.gestartet
vp $DO
pruefe "Doppelstart: laufende Prüfung (Prozess) startet nicht noch einmal" '(( VRC == 1 )) && [[ $VAUS == "läuft schon (PID "* ]] && [[ $(starts) == 1 ]]'
for i in {1..60}; do [[ -e $T/vp-fertig ]] && break; sleep 0.1; done
pruefe "Attrappe lief im Hintergrund zu Ende" '[[ -e $T/vp-fertig ]]'
# Sperrdatei der Prüfung lebt (wochenpruefung.sh doku.lock): kein zweiter Start
print $$ > $NA/doku.lock
vp $DO
pruefe "Doppelstart: lebende Sperrdatei doku.lock startet nicht noch einmal" '(( VRC == 1 )) && [[ $VAUS == *Sperrdatei* ]] && [[ $(starts) == 1 ]]'
print 999999 > $NA/doku.lock
# Marke des Tages: nach Ende der ersten Prüfung kein zweiter Start am selben Tag (z. B. Neustart der Tagesroutine)
print "$DO früher" > $NA/$DO-doku-vorgezogen.gestartet
vp $DO
pruefe "Doppelstart: heute schon vorgezogen gestartet (Marke), tote Sperrdatei zählt nicht" '(( VRC == 1 )) && [[ $VAUS == "heute schon vorgezogen gestartet"* ]] && [[ $(starts) == 1 ]]'
rm -f $NA/*(N)
# Werktag ohne Auslöser: startet nicht
zurueck; zeilen AGENTS.md 150 neu; commit; rm -f $T/vp-starts
vp $DO
pruefe "Tagesroutine, Werktag ohne Auslöser (+150): nicht gestartet" '(( VRC == 1 )) && [[ $VAUS == "kein Auslöser – "* ]]'
sleep 0.5
pruefe "Tagesroutine, Werktag ohne Auslöser: kein Prozess, keine Marke" '[[ $(starts) == 0 && ! -e $NA/$DO-doku-vorgezogen.gestartet ]]'
# Samstag: die Tagesroutine startet nichts, auch mit Auslöser (das macht der LaunchAgent)
zurueck; zeilen AGENTS.md 200 neu; commit
vp $SA2
pruefe "Samstag mit Zuwachs: Tagesroutine startet nicht (LaunchAgent)" '(( VRC == 1 )) && [[ $VAUS == Samstag:* ]]'
sleep 0.5
pruefe "Samstag: kein Prozess, keine Marke" '[[ $(starts) == 0 && ! -e $NA/$SA2-doku-vorgezogen.gestartet ]]'
# Aufrufer und LaunchAgent (Text)
TR=$(<$HIER/tagesroutine.sh)
pruefe "tagesroutine.sh ruft doku_vorziehen vor der Hauptschleife auf, in einer Unterschale" \
  '[[ ${TR%%\# --- Hauptschleife*} == *'"'"'log "Doku-Prüfung: $( source $DOKU_VP; doku_vorziehen $DOKU_WP $REPO $DIR'"'"'* ]] && [[ ${TR#*\# --- Hauptschleife} != *doku_vorziehen* ]]'
pruefe "tagesroutine.sh: doku_vorziehen nach der Sperre der Tagesroutine (ein Aufruf je Lauf)" \
  '[[ ${${TR#*print \$\$ > \$LOCK}%%\# --- Hauptschleife*} == *doku_vorziehen* ]]'
pruefe "LaunchAgent at.halo-spaces.dokupruefung bleibt samstags 08:00 (kein Umbau auf täglich)" \
  'grep -A3 "at.halo-spaces.dokupruefung wochenpruefung.sh" $HIER/mac-mini-setup.sh | grep -q "<key>Weekday</key><integer>6</integer><key>Hour</key><integer>8</integer>"'

# --- wochenpruefung.sh --doku von Anfang bis Ende, ohne Claude ---
H=$T/home
mkdir -p $H/.local/bin
print -l '#!/bin/zsh' "print claude-aufgerufen >> $T/claude-aufrufe" > $H/.local/bin/claude
chmod 755 $H/.local/bin/claude
mkdir -p $REPO/tests && print Auftrag > $REPO/tests/dokupruefung-auftrag.md
zurueck; zeilen docs/a.md 3 neu; commit
AUS=$(HOME=$H HALO_DOKU_DATUM=$DO HALO_PUSH_TROCKEN=1 zsh $HIER/wochenpruefung.sh --doku $REPO 2>&1); RC=$?
pruefe "Skript, Werktag ohne Auslöser: Ende mit 0" '(( RC == 0 ))'
pruefe "Skript, Werktag ohne Auslöser: eine Zeile „kein Auslöser“" '[[ $AUS == *"Doku-Prüfung: kein Auslöser"* ]]'
pruefe "Skript, Werktag ohne Auslöser: kein Bericht, kein Protokoll, keine Sperre" '[[ -z $(print -l $H/halo-berichte/*(N) $H/halo-nacht/*(N)) ]]'
pruefe "Skript, Werktag ohne Auslöser: keine Zeile in uebersprungen.log" '[[ ! -s $HALO_UEBERSPRUNGEN_LOG ]]'
zurueck
AUS=$(HOME=$H HALO_DOKU_DATUM=$SA2 HALO_PUSH_TROCKEN=1 zsh $HIER/wochenpruefung.sh --doku $REPO 2>&1); RC=$?
pruefe "Gegenprobe Skript, Samstag ohne Arbeit: Bericht „übersprungen“" '(( RC == 0 )) && grep -q "übersprungen" $H/halo-berichte/*-dokupruefung.md(N)'
pruefe "Gegenprobe Skript, Samstag ohne Arbeit: Zeile in uebersprungen.log" 'grep -q "ÜBERSPRUNGEN dokupruefung" $HALO_UEBERSPRUNGEN_LOG'
pruefe "Skript: Claude nie aufgerufen" '[[ ! -e $T/claude-aufrufe ]]'
pruefe "Skript: Modell der Doku-Prüfung ist Fable" 'grep -q "MODELL=(--model fable)" $HIER/wochenpruefung.sh && ! grep -q -- "--model opus --effort medium" $HIER/wochenpruefung.sh'
exit $fehler
