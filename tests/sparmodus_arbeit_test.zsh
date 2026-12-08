# Prüfung der Sparmodus-Arbeit (tests/sparmodus-arbeit.zsh) ohne Claude und ohne Netz: gh ist ein Ersatzskript im PATH,
# git arbeitet gegen ein lokales Wegwerf-Repo; ~/halo-nacht und GitHub bleiben unberührt.
# Aufruf: zsh tests/sparmodus_arbeit_test.zsh   → je Fall eine Zeile OK/FEHLER, Exitcode 1 bei einem Fehler
emulate -L zsh
HIER=${0:A:h}
T=$(mktemp -d) || exit 1
trap 'rm -rf $T' EXIT
FEHLER=0
ok() { print "OK      $1" }
fehler() { print "FEHLER  $1"; FEHLER=1 }
pruefe() { local n=$1; shift; if eval "$@" >/dev/null 2>&1; then ok $n; else fehler $n; fi }
TAB=$'\t'
# --- Ersatz für gh ---
mkdir -p $T/bin
cat > $T/bin/gh <<'GH'
#!/bin/zsh
print -r -- "$*" >> $FAKE_GH_LOG
case "$*" in
  (*"run view"*) print -r -- "${FAKE_VIEW:-completed success}" ;;
  (*databaseId*) print 4711 ;;
  (*conclusion*) print -r -- ${FAKE_LINUX:-success} ;;
  (*"workflow run"*) exit ${FAKE_RUN_RC:-0} ;;
  (*) print 0 ;;
esac
GH
chmod +x $T/bin/gh
path=($T/bin $path)
[[ $(zsh -c 'path=($path ~/.local/bin /opt/homebrew/bin /usr/local/bin); whence -p gh') == $T/bin/gh ]] || { print "FEHLER  Ersatz-gh nicht vorn im PATH – abgebrochen (sonst echte GitHub-Läufe)"; exit 1 }
# --- lokales Repo mit origin (für die Zweig-Liste) und Ersatz für aufraeumen.sh ---
git init -q --bare -b main $T/origin.git
git init -q -b main $T/repo && git -C $T/repo remote add origin $T/origin.git
git -C $T/repo -c user.name=t -c user.email=t@t commit -q --allow-empty -m eins && git -C $T/repo push -q origin main
git -C $T/repo switch -q -c pruef/alt && git -C $T/repo -c user.name=t -c user.email=t@t commit -q --allow-empty -m zwei && git -C $T/repo push -q origin pruef/alt
git -C $T/repo switch -q main
mkdir -p $T/repo/tests && print -r -- 'print "Liste (Probe)"' > $T/repo/tests/aufraeumen.sh

neu() {   # <ISO-Zeit> <Modus>
  rm -rf $T/n; mkdir -p $T/n; : > $T/gh.log
  export HALO_NACHT_DIR=$T/n HALO_JETZT=$1 SPAR_ARBEIT=$2 LOG=$T/n/tr.log FAKE_GH_LOG=$T/gh.log HALO_PUSH_TROCKEN=1
  export HALO_PAUSEN_DATEI=$T/n/pausen.txt HALO_VOLLDAMPF_DATEI=$T/n/volldampf.txt HALO_UEBERSPRUNGEN_LOG=$T/n/ueb.log HALO_VORRANG=$T/n/vorrang.txt
  export HALO_SA_BELEGT=- HALO_SA_SCHLANGE=0 HALO_SA_ZWEIG_SHA=1234567890abcdef1234567890abcdef12345678 HALO_SA_ZWEIG_LINUX=success
  export HALO_SA_MAIN_SHA=abcdef0123456789abcdef0123456789abcdef01 HALO_SA_PAUSE=0 HALO_SA_BILDER_DIR=$T/n/bilder
  unset FAKE_VIEW FAKE_LINUX FAKE_RUN_RC
  print -rl -- "2026-12-09 17:01:37${TAB}zweimal${TAB}1${TAB}2${TAB}main${TAB}10447ae${TAB}linux${TAB}Today-Pane: Ein-/Ausblenden flüssig (kein Sprung), Suchfeld${TAB}x" \
    "2026-11-20 10:00:00${TAB}zweimal${TAB}1${TAB}2${TAB}main${TAB}aaaaaaa${TAB}linux${TAB}Zu alt${TAB}x" > $T/n/flackern.log
}
u() { date -j -f '%F %H:%M:%S' "$1:00" +%s }
lauf() { zsh $HIER/sparmodus-arbeit.zsh "$1" "${2:--}" $T/repo >/dev/null 2>&1 }
tsv() { cat $T/n/*-sparmodus-arbeit.tsv 2>/dev/null }
mdt() { cat $T/n/*-sparmodus-arbeit.md 2>/dev/null }
arten() { awk -F'\t' '{print $2 ":" $5}' $T/n/*-sparmodus-arbeit.tsv 2>/dev/null | tr '\n' ' ' }

neu 2026-12-10T15:00+01:00 aus
lauf $(u "2026-12-10 16:00")
pruefe "aus (Standard): nichts geschrieben, kein gh" '[[ -z $(tsv) && ! -s $T/n/tr.log && ! -s $T/gh.log ]]'
pruefe "falscher Aufruf: Exitcode 2" 'zsh $HIER/sparmodus-arbeit.zsh morgen; (( $? == 2 ))'

neu 2026-12-10T15:00+01:00 trocken
lauf $(u "2026-12-10 16:00") nichts_passend_nein
pruefe "trocken: voller Lauf (110 Min.) passt nicht vor den nächsten Versuch" '[[ $(arten) != *voll* ]]'
pruefe "trocken: Reihenfolge windows, flacker, zweige, aufraeumen; Rundgang/Messung erst nach einer Stunde" '[[ $(arten) == "windows:trocken flacker:trocken zweige:trocken aufraeumen:trocken " ]]'
pruefe "trocken: alte Flacker-Zeile (über 7 Tage) nicht dabei" '[[ $(tsv) != *"Zu alt"* ]]'
pruefe "trocken: kein gh workflow run, nur „würde“ im Bericht" '! grep -q "workflow run" $T/gh.log && [[ $(mdt) == *"würde: Windows-Lauf auf pruef/tagesroutine-20261210"* ]]'
pruefe "trocken: Protokollzeile „Sparmodus-Arbeit: Start (trocken)“ (für den Wecker)" 'grep -q "Sparmodus-Arbeit: Start (trocken) windows" $T/n/tr.log'
pruefe "Gegenprobe Auswahl: ohne Absturz kein „Fehler Auswahl“ und keine Meldung an neon" '! grep -q "Fehler Auswahl" $T/n/tr.log && [[ $(tsv) != *"${TAB}meldung${TAB}"* ]]'
HALO_JETZT=2026-12-10T15:10+01:00 lauf $(u "2026-12-10 16:00")
pruefe "zweiter Aufruf: Windows je Zweig und Tag nur einmal, Listen nur einmal" '(( $(grep -c "${TAB}windows${TAB}" <<< "$(tsv)") == 1 && $(grep -c "${TAB}zweige${TAB}" <<< "$(tsv)") == 1 ))'
pruefe "zweiter Aufruf: Linux-Lauf läuft noch (20 Min.) → kein zweiter Flacker-Lauf" '(( $(grep -c "${TAB}flacker${TAB}" <<< "$(tsv)") == 1 ))'
HALO_JETZT=2026-12-10T15:30+01:00 lauf $(u "2026-12-10 17:00")
HALO_JETZT=2026-12-10T15:55+01:00 lauf $(u "2026-12-10 17:00")
HALO_JETZT=2026-12-10T16:20+01:00 lauf $(u "2026-12-10 18:00")
pruefe "Flacker: höchstens 3 je Prüfung und Tag" '(( $(grep -c "${TAB}flacker${TAB}" <<< "$(tsv)") == 3 ))'
pruefe "nach einer Stunde: Rundgang-Aufnahme (nur Trockenlauf) mit Ablage rundgang-<Datum>-<Commit>" '[[ $(mdt) == *"Rundgang-Aufnahme (D1) nach ~/halo-nacht/rundgang-2026-12-10-abcdef0/"* ]]'

neu 2026-12-10T15:00+01:00 trocken
lauf $(u "2026-12-10 16:00") nichts_passend
pruefe "Grund nichts_passend: voller Lauf darf über den nächsten Versuch hinaus" '[[ $(arten) == voll:trocken* ]]'

neu 2026-12-10T15:00+01:00 trocken
HALO_SA_BELEGT="CI-Lauf auf dem GitHub-Runner" lauf $(u "2026-12-10 16:00")
pruefe "Mac belegt: nur Flacker (Linux) und Listen" '[[ $(arten) == "flacker:trocken zweige:trocken aufraeumen:trocken " ]]'
neu 2026-12-10T15:00+01:00 trocken
HALO_SA_SCHLANGE=1 lauf $(u "2026-12-10 16:00")
pruefe "test.yml mit Mac/Windows wartet: kein Mac" '[[ $(arten) != *windows* ]]'
neu 2026-12-07T13:00+01:00 trocken
lauf $(u "2026-12-07 14:00")
pruefe "Probetag 13:00 (Tag-Release-Fenster): kein Mac, Flacker erlaubt" '[[ $(arten) == "flacker:trocken zweige:trocken aufraeumen:trocken " ]]'
# Sperrfenster seit Maintainer 8.12.2026 Punkt 5: auch 21:00 bis 00:40 und vom Ende des Nachtlaufs bis 09:00
neu 2026-12-10T21:05+01:00 trocken
lauf $(u "2026-12-10 22:00")
pruefe "21:05: Start mit Mac mini erlaubt (Sperre erst 00:40)" '[[ $(arten) == windows:trocken* ]]'
neu 2026-12-10T23:30+01:00 trocken
lauf $(u "2026-12-11 01:00")
pruefe "23:30: Windows-Lauf (40 Min.) endet vor 00:40 → erlaubt" '[[ $(arten) == windows:trocken* ]]'
neu 2026-12-11T00:20+01:00 trocken
lauf $(u "2026-12-11 01:30")
pruefe "00:20: Windows-Lauf endete nach 00:40 → kein Mac" '[[ $(arten) != *windows* ]]'
neu 2026-12-11T00:50+01:00 trocken
lauf $(u "2026-12-11 02:00")
pruefe "00:50: gesperrt bis zum Nachtlauf, nur Linux und Listen" '[[ $(arten) != *windows* && $(arten) == *zweige:trocken* ]]'
neu 2026-12-11T06:00+01:00 trocken
lauf $(u "2026-12-11 08:00")
pruefe "06:00 ohne Protokoll des Nachtlaufs: gesperrt" '[[ $(arten) != *windows* ]]'
neu 2026-12-11T06:00+01:00 trocken
: > $T/n/2026-12-11.log; print 999999 > $T/n/lauf.lock
lauf $(u "2026-12-11 08:00")
pruefe "06:00 nach dem Nachtlauf (Protokoll da, lauf.lock ohne lebenden Prozess): voller Lauf passt vor 08:00" '[[ $(arten) == voll:trocken* ]]'
neu 2026-12-11T06:00+01:00 trocken
: > $T/n/2026-12-11.log; print $$ > $T/n/lauf.lock
lauf $(u "2026-12-11 08:00")
pruefe "06:00 lauf.lock mit lebendem Prozess: gesperrt" '[[ $(arten) != *windows* ]]'
neu 2026-12-11T08:30+01:00 trocken
: > $T/n/2026-12-11.log
lauf $(u "2026-12-11 10:00")
pruefe "08:30 nach dem Nachtlauf: Windows-Lauf endete nach 09:00 → kein Mac" '[[ $(arten) != *windows* ]]'
neu 2026-12-10T15:00+01:00 trocken
HALO_SA_ZWEIG_LINUX=failure lauf $(u "2026-12-10 16:00")
pruefe "Tageszweig auf Linux nicht grün: kein voller und kein Windows-Lauf" '[[ $(arten) != *windows* && $(arten) != *voll* ]]'
neu 2026-12-10T15:00+01:00 trocken
print -r -- "09:00${TAB}windows${TAB}pruef/a${TAB}210${TAB}gestartet${TAB}1${TAB}x" > $T/n/2026-12-10-sparmodus-arbeit.tsv
lauf $(u "2026-12-10 16:00")
pruefe "keine Tagesgrenze in Minuten mehr (Maintainer 8.12.2026): nach 210 Min. noch ein Windows-Lauf" '(( $(grep -c "${TAB}windows${TAB}" $T/n/2026-12-10-sparmodus-arbeit.tsv) == 2 ))'
neu 2026-12-10T15:00+01:00 trocken
lauf $(u "2026-12-10 15:15")
pruefe "weniger als 20 Min. bis zum nächsten Versuch: nichts" '[[ -z $(tsv) ]] && grep -q "weniger als 20 Min" $T/n/tr.log'
neu 2026-12-10T15:00+01:00 trocken
print -r -- "volldampf 2026-12-10T08:00+01:00 2026-12-10T23:00+01:00 Probe" > $T/n/volldampf.txt
lauf $(u "2026-12-10 16:00")
pruefe "Volldampf: nichts" '[[ -z $(tsv) ]] && grep -q "Volldampf aktiv" $T/n/tr.log'
neu 2026-12-10T15:00+01:00 trocken
print -r -- "sparmodus-arbeit 2026-12-10T18:00+01:00 Probe" > $T/n/pausen.txt
lauf $(u "2026-12-10 16:00")
pruefe "Pause sparmodus-arbeit: nichts" '[[ -z $(tsv) ]] && grep -q "pausiert" $T/n/tr.log'
neu 2026-12-10T15:00+01:00 trocken
# abgeschnittene Zeile mit halbem UTF-8-Zeichen (wie flackern.log vom 2.12.2026): kein Absturz, Plantext vollständig
printf '2026-12-02 13:56:00\tzweimal\t1\t2\tmain\taaaaaaa\tlinux\tToday-Pane True, zur\xc3\n' >> $T/n/flackern.log
zsh $HIER/sparmodus-arbeit.zsh $(u "2026-12-10 16:00") - $T/repo > $T/aus.txt 2>&1
pruefe "flackern.log mit ungültigem Byte: kein Absturz, „würde …“ vollständig" '! grep -qE "Traceback|UnicodeDecodeError" $T/aus.txt $T/n/tr.log && grep -q "Start (trocken) windows pruef/tagesroutine-20261210: würde Windows-Lauf auf pruef/tagesroutine-20261210" $T/n/tr.log'

# --- an ---
neu 2026-12-10T15:00+01:00 an
lauf $(u "2026-12-10 16:00")
pruefe "an: Windows-Lauf über gh workflow run auf dem Tageszweig" 'grep -q "workflow run test.yml -R sruf79/halo-spaces --ref pruef/tagesroutine-20261210 -f ziel=windows" $T/gh.log'
pruefe "an: Zeile gestartet mit Lauf-ID, laufende Arbeit für den Leitstand" '[[ $(tsv) == *"${TAB}windows${TAB}pruef/tagesroutine-20261210${TAB}40${TAB}gestartet${TAB}4711${TAB}"* ]] && [[ $(<$T/n/sparmodus-arbeit.txt) == "windows pruef/tagesroutine-20261210 seit 15:00 bis 15:40 lauf 4711" ]]'
pruefe "an: Flacker-Lauf nur Linux auf main mit maskiertem Namen" 'grep -q -- "--ref main -f ziel=linux-release -f only=Today\\\\-Pane:" $T/gh.log'
pruefe "an: Zweig-Liste und Aufräum-Liste geschrieben (nichts gelöscht)" 'grep -q "origin/pruef/alt" $T/n/2026-12-10-zweige.txt && grep -q "Liste (Probe)" $T/n/2026-12-10-aufraeumen-liste.txt'
pruefe "an: Protokoll „Sparmodus-Arbeit: Start windows“" 'grep -q "Sparmodus-Arbeit: Start windows" $T/n/tr.log'
pruefe "Gegenprobe Listen: ohne Fehler keine Fehlerzeile und keine Meldung an neon" '! grep -qE "Fehler (zweige|aufraeumen)" $T/n/tr.log && [[ $(tsv) != *"${TAB}meldung${TAB}"* ]]'
FAKE_VIEW="completed failure" HALO_JETZT=2026-12-10T15:45+01:00 lauf $(u "2026-12-10 17:00")
pruefe "an: Ergebnis abgeholt (rot) → Zeile im Bericht und gebündelte Meldung an neon" '[[ $(mdt) == *"Ergebnis windows pruef/tagesroutine-20261210: failure (Lauf 4711)"* ]] && [[ $(tsv) == *"${TAB}meldung${TAB}"* ]]'
pruefe "an: laufende Arbeit nach dem Ergebnis entfernt" '[[ ! -e $T/n/sparmodus-arbeit.txt ]]'
HALO_JETZT=2026-12-10T15:50+01:00 lauf $(u "2026-12-10 17:00")
pruefe "an: Ergebnis nur einmal abgeholt" '(( $(grep -c "Ergebnis windows" <<< "$(mdt)") == 1 ))'

# Fehlerpfad (director 7.12.2026): Zweig- und Aufräum-Liste scheitern → Protokollzeile und Meldung an neon; nie iPhone,
# HALO_PUSH_TROCKEN aus neu() verhindert echten Versand
git init -q -b main $T/kaputt && git -C $T/kaputt remote add origin $T/gibt-es-nicht.git
mkdir -p $T/kaputt/tests && print -r -- 'print "kaputt (Probe)"; exit 1' > $T/kaputt/tests/aufraeumen.sh
neu 2026-12-10T15:00+01:00 an
zsh $HIER/sparmodus-arbeit.zsh $(u "2026-12-10 16:00") - $T/kaputt > $T/aus.txt 2>&1
pruefe "Zweig-Liste scheitert: Protokollzeile und Meldung an neon" 'grep -q "Sparmodus-Arbeit: Fehler zweige" $T/n/tr.log && [[ $(tsv) == *"${TAB}meldung${TAB}"*"Zweig-Liste gescheitert"* ]]'
pruefe "Aufräum-Liste scheitert: Protokollzeile und Meldung an neon" 'grep -q "Sparmodus-Arbeit: Fehler aufraeumen" $T/n/tr.log && [[ $(tsv) == *"${TAB}meldung${TAB}"*"Aufräum-Liste gescheitert"* ]]'
pruefe "Listen scheitern: kein push-Weg (iPhone)" '! grep -q "TROCKEN: push" $T/aus.txt $T/n/tr.log'

# Absturz der Python-Auswahl (hier: ungültige Startgrenze) → Protokollzeile und Meldung an neon statt stillem Abbruch
neu 2026-12-10T15:00+01:00 trocken
SPAR_ARBEIT_MAC_STARTS_TAG=x lauf $(u "2026-12-10 16:00")
pruefe "Auswahl stürzt ab: Protokollzeile und Meldung an neon" 'grep -q "Sparmodus-Arbeit: Fehler Auswahl (python3, Exitcode 1)" $T/n/tr.log && [[ $(tsv) == *"${TAB}meldung${TAB}"*"Auswahl abgestürzt"* ]]'
pruefe "Auswahl stürzt ab: keine Arbeitszeile mit leerer Art, Fehler im Bericht" '[[ $(arten) == "meldung:gesendet " && $(mdt) == *"Fehler: Auswahl"* ]]'

neu 2026-12-10T15:00+01:00 an
print -rl -- "# director" "spar: windows pruef/foo Abnahme" "spar: bilder seitenleiste" > $T/n/vorrang.txt
FAKE_LINUX=failure lauf $(u "2026-12-10 16:00")
pruefe "Vorrang: spar-Zeile zuerst; Linux nicht grün → Fehler, kein Start" '[[ $(arten) == windows:fehler* ]] && ! grep -q "workflow run.*pruef/foo" $T/gh.log'
pruefe "Vorrang: Bildauftrag (D2) nur Trockenlauf mit Ablage bilder/<Thema>-<Datum>-<Commit>, hell und dunkel" '[[ $(mdt) == *"würde: Bilder (D2) zu „seitenleiste“ nach ~/halo-aufgaben/bilder/seitenleiste-2026-12-10-abcdef0/ (hell und dunkel)"*"nur Trockenlauf"* ]]'
HALO_JETZT=2026-12-10T15:05+01:00 lauf $(u "2026-12-10 16:00")
pruefe "Fehler: dieselbe Arbeit heute nicht wieder" '(( $(grep -c "pruef/foo" <<< "$(tsv)") == 1 ))'

neu 2026-12-10T15:00+01:00 trocken
print -r -- "spar: bilder seitenleiste" > $T/n/vorrang.txt
mkdir -p $T/n/bilder/seitenleiste-2026-12-10-abcdef0 $T/n/bilder/seitenleiste-2026-12-10-abcdef0-2
lauf $(u "2026-12-10 16:00")
pruefe "D2: Ordner (und -2) gibt es schon → neuer Ordner -3, nie hinein" '[[ $(mdt) == *"bilder/seitenleiste-2026-12-10-abcdef0-3/ (hell und dunkel)"* ]] && [[ -z $(ls -A $T/n/bilder/seitenleiste-2026-12-10-abcdef0) ]]'

exit $FEHLER
