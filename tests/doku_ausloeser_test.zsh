#!/bin/zsh
# Logik-Test für den Takt der Doku-Prüfung (tests/vorpruefung.zsh doku_geaendert, doku_director_punkte; Maintainer
# 9.12.2026, ENTSCHEIDUNGEN.md „9.12.2026: Vier Entscheidungen zur Fable-md-Prüfung“): Auslöser Samstag, Zuwachs über
# 150 Zeilen in AGENTS.md bzw. ENTSCHEIDUNGEN.md an einem Werktag, Vollprüfung am ersten Samstag im Monat, kein
# Auslöser; je mit Gegenproben. Dazu tests/wochenpruefung.sh --doku ohne Auslöser bzw. ohne Arbeit von Anfang bis Ende.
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
