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
  export HALO_SA_MAIN_LINUX= HALO_SA_PRUEF= HALO_SA_RELEASE= HALO_SA_RELEASE_SHA=   # main, übrige Prüfzweige, Vergleichsbilder: eigene Fälle unten
  unset FAKE_VIEW FAKE_LINUX FAKE_RUN_RC
  print -rl -- "2026-12-09 17:01:37${TAB}zweimal${TAB}1${TAB}2${TAB}main${TAB}10447ae${TAB}linux${TAB}Today-Pane: Ein-/Ausblenden flüssig (kein Sprung), Suchfeld${TAB}x" \
    "2026-11-20 10:00:00${TAB}zweimal${TAB}1${TAB}2${TAB}main${TAB}aaaaaaa${TAB}linux${TAB}Zu alt${TAB}x" > $T/n/flackern.log
}
u() { date -j -f '%F %H:%M:%S' "$1:00" +%s }
lauf() { zsh $HIER/sparmodus-arbeit.zsh "$1" "${2:--}" $T/repo >/dev/null 2>&1 }
tsv() { cat $T/n/*-sparmodus-arbeit.tsv 2>/dev/null }
mdt() { cat $T/n/*-sparmodus-arbeit.md 2>/dev/null }
arten() { awk -F'\t' '{print $2 ":" $5}' $T/n/*-sparmodus-arbeit.tsv 2>/dev/null | tr '\n' ' ' }

neu 2026-12-10T17:00+01:00 aus
lauf $(u "2026-12-10 18:00")
pruefe "aus (Standard): nichts geschrieben, kein gh" '[[ -z $(tsv) && ! -s $T/n/tr.log && ! -s $T/gh.log ]]'
pruefe "falscher Aufruf: Exitcode 2" 'zsh $HIER/sparmodus-arbeit.zsh morgen; (( $? == 2 ))'

neu 2026-12-10T17:00+01:00 trocken
lauf $(u "2026-12-10 18:00") nichts_passend_nein
pruefe "trocken: voller Lauf (110 Min.) passt nicht vor den nächsten Versuch" '[[ $(arten) != *voll* ]]'
pruefe "trocken: Reihenfolge windows, flacker, zweige, aufraeumen; Rundgang/Messung erst nach einer Stunde" '[[ $(arten) == "windows:trocken flacker:trocken zweige:trocken aufraeumen:trocken " ]]'
pruefe "trocken: alte Flacker-Zeile (über 7 Tage) nicht dabei" '[[ $(tsv) != *"Zu alt"* ]]'
pruefe "trocken: kein gh workflow run, nur „würde“ im Bericht" '! grep -q "workflow run" $T/gh.log && [[ $(mdt) == *"würde: Windows-Lauf auf pruef/tagesroutine-20261210"* ]]'
pruefe "trocken: Protokollzeile „Sparmodus-Arbeit: Start (trocken)“ (für den Wecker)" 'grep -q "Sparmodus-Arbeit: Start (trocken) windows" $T/n/tr.log'
pruefe "Gegenprobe Auswahl: ohne Absturz kein „Fehler Auswahl“ und keine Meldung an neon" '! grep -q "Fehler Auswahl" $T/n/tr.log && [[ $(tsv) != *"${TAB}meldung${TAB}"* ]]'
HALO_JETZT=2026-12-10T17:10+01:00 lauf $(u "2026-12-10 18:00")
pruefe "zweiter Aufruf: Windows je Zweig und Tag nur einmal, Listen nur einmal" '(( $(grep -c "${TAB}windows${TAB}" <<< "$(tsv)") == 1 && $(grep -c "${TAB}zweige${TAB}" <<< "$(tsv)") == 1 ))'
pruefe "zweiter Aufruf: Linux-Lauf läuft noch (20 Min.) → kein zweiter Flacker-Lauf" '(( $(grep -c "${TAB}flacker${TAB}" <<< "$(tsv)") == 1 ))'
HALO_JETZT=2026-12-10T17:30+01:00 lauf $(u "2026-12-10 19:00")
HALO_JETZT=2026-12-10T17:55+01:00 lauf $(u "2026-12-10 19:00")
HALO_JETZT=2026-12-10T18:20+01:00 lauf $(u "2026-12-10 20:00")
pruefe "Flacker: höchstens 3 je Prüfung und Tag" '(( $(grep -c "${TAB}flacker${TAB}" <<< "$(tsv)") == 3 ))'
pruefe "nach einer Stunde: Flacker-Prüfung auf Mac und Windows-VM (vor dem Rundgang)" '[[ $(tsv) == *"18:20${TAB}flackermw${TAB}Today-Pane: Ein-/Ausblenden flüssig (kein Sprung), Suchfeld${TAB}30${TAB}trocken"* ]]'
HALO_JETZT=2026-12-10T19:25+01:00 lauf $(u "2026-12-10 21:00")
pruefe "nach einer Stunde: Rundgang-Aufnahme (nur Trockenlauf) mit Ablage rundgang-<Datum>-<Commit>" '[[ $(mdt) == *"Rundgang-Aufnahme (D1) nach ~/halo-nacht/rundgang-2026-12-10-abcdef0/"* ]]'

neu 2026-12-10T17:00+01:00 trocken
lauf $(u "2026-12-10 18:00") nichts_passend
pruefe "Grund nichts_passend: voller Lauf darf über den nächsten Versuch hinaus" '[[ $(arten) == voll:trocken* ]]'

neu 2026-12-10T17:00+01:00 trocken
HALO_SA_BELEGT="CI-Lauf auf dem GitHub-Runner" lauf $(u "2026-12-10 18:00")
pruefe "Mac belegt: nur Flacker (Linux) und Listen" '[[ $(arten) == "flacker:trocken zweige:trocken aufraeumen:trocken " ]]'
neu 2026-12-10T17:00+01:00 trocken
HALO_SA_SCHLANGE=1 lauf $(u "2026-12-10 18:00")
pruefe "test.yml mit Mac/Windows wartet: kein Mac" '[[ $(arten) != *windows* ]]'
# Stufe 2 (Maintainer 14.12.2026): Aufruf aus der Belegt-Warteschleife der Tagesroutine „nur Linux“, auch wenn die
# Belegt-Prüfung selbst (noch) frei meldet; Gegenprobe ohne Schalter: Windows wie in „trocken: Reihenfolge …“ oben
neu 2026-12-10T17:00+01:00 trocken
SPAR_ARBEIT_NUR_LINUX=1 lauf $(u "2026-12-10 18:00")
pruefe "nur Linux (Belegt-Warteschleife): kein Mac, Flacker (Linux) und Listen" '[[ $(arten) == "flacker:trocken zweige:trocken aufraeumen:trocken " ]]'
neu 2026-12-10T17:00+01:00 trocken
SPAR_ARBEIT_NUR_LINUX= lauf $(u "2026-12-10 18:00")
pruefe "Gegenprobe nur Linux: leerer Schalter → Windows wie sonst" '[[ $(arten) == windows:trocken* ]]'
# Mac-Termin „Mac bis HH:MM“ (Termin 10.12. Punkt 8): Windows-Lauf (40 Min.) ab 17:00 reichte in den Termin 17:30 → kein Mac;
# Gegenprobe: dieselbe Lage ohne Termin startet Windows (Fall oben)
neu 2026-12-10T17:00+01:00 trocken
print -r -- "2026-12-10T17:30+01:00${TAB}neon${TAB}Probe 11, Mac bis 19:00${TAB}director${TAB}offen" > $T/n/termine.txt
lauf $(u "2026-12-10 18:00")
pruefe "Mac-Termin 17:30: kein Mac-Lauf, der hineinreicht; Linux und Listen bleiben" '[[ $(arten) != *windows* && $(arten) == *zweige:trocken* ]]'
neu 2026-12-10T18:00+01:00 trocken
print -r -- "2026-12-10T17:30+01:00${TAB}neon${TAB}Probe 11, Mac bis 19:00${TAB}director${TAB}offen" > $T/n/termine.txt
lauf $(u "2026-12-10 19:00")
pruefe "Mac-Termin läuft (18:00): kein Mac, Grund „Mac reserviert“" '[[ $(arten) != *windows* ]] && grep -q "Mac reserviert 17:30 bis 19:00" $T/n/*-sparmodus-arbeit.* $T/n/tr.log'
neu 2026-12-07T13:00+01:00 trocken
lauf $(u "2026-12-07 14:00")
pruefe "Probetag 13:00 (Tag-Release-Fenster): kein Mac, Flacker erlaubt" '[[ $(arten) == "flacker:trocken zweige:trocken aufraeumen:trocken " ]]'
# Tag-Release hat Vorrang (Maintainer 15.12.2026): ab 12:30 bis der Versuch gelaufen ist (spätestens 15:00) keine Arbeit mit Mac mini,
# auch wenn eine „belegt“-Ergebnisdatei die ältere Sperre (mac_frei_bis) schon löst; Linux und Listen bleiben erlaubt
neu 2026-12-10T13:30+01:00 trocken
print -r -- "belegt: Mac mini (CI)" > $T/n/2026-12-10-tag-release.erg
lauf $(u "2026-12-10 15:00")
pruefe "Vorrang Tag-Release 13:30 (Versuch wartet nur): kein Mac, Grund im Protokoll, Linux und Listen bleiben" '[[ $(arten) != *windows* && $(arten) == *zweige:trocken* ]] && grep -q "Tag-Release hat Vorrang" $T/n/tr.log'
neu 2026-12-10T15:30+01:00 trocken
print -r -- "belegt: Mac mini (CI)" > $T/n/2026-12-10-tag-release.erg
lauf $(u "2026-12-10 17:00")
pruefe "Gegenprobe: nach 15:00 gilt der Vorrang nicht mehr → Windows-Lauf wieder möglich" '[[ $(arten) == windows:trocken* ]]'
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
neu 2026-12-10T17:00+01:00 trocken
HALO_SA_ZWEIG_LINUX=failure lauf $(u "2026-12-10 18:00")
pruefe "Tageszweig auf Linux nicht grün: kein voller und kein Windows-Lauf" '[[ $(arten) != *windows* && $(arten) != *voll* ]]'
neu 2026-12-10T17:00+01:00 trocken
print -r -- "09:00${TAB}windows${TAB}pruef/a${TAB}210${TAB}gestartet${TAB}1${TAB}x" > $T/n/2026-12-10-sparmodus-arbeit.tsv
lauf $(u "2026-12-10 18:00")
pruefe "keine Tagesgrenze in Minuten mehr (Maintainer 8.12.2026): nach 210 Min. noch ein Windows-Lauf" '(( $(grep -c "${TAB}windows${TAB}" $T/n/2026-12-10-sparmodus-arbeit.tsv) == 2 ))'
neu 2026-12-10T17:00+01:00 trocken
lauf $(u "2026-12-10 17:15")
pruefe "weniger als 20 Min. bis zum nächsten Versuch: nichts" '[[ -z $(tsv) ]] && grep -q "weniger als 20 Min" $T/n/tr.log'
neu 2026-12-10T17:00+01:00 trocken
print -r -- "volldampf 2026-12-10T08:00+01:00 2026-12-10T23:00+01:00 Probe" > $T/n/volldampf.txt
lauf $(u "2026-12-10 18:00")
pruefe "Volldampf: nichts" '[[ -z $(tsv) ]] && grep -q "Volldampf aktiv" $T/n/tr.log'
neu 2026-12-10T17:00+01:00 trocken
print -r -- "sparmodus-arbeit 2026-12-10T20:00+01:00 Probe" > $T/n/pausen.txt
lauf $(u "2026-12-10 18:00")
pruefe "Pause sparmodus-arbeit: nichts" '[[ -z $(tsv) ]] && grep -q "pausiert" $T/n/tr.log'
neu 2026-12-10T17:00+01:00 trocken
# abgeschnittene Zeile mit halbem UTF-8-Zeichen (wie flackern.log vom 2.12.2026): kein Absturz, Plantext vollständig
printf '2026-12-02 13:56:00\tzweimal\t1\t2\tmain\taaaaaaa\tlinux\tToday-Pane True, zur\xc3\n' >> $T/n/flackern.log
zsh $HIER/sparmodus-arbeit.zsh $(u "2026-12-10 18:00") - $T/repo > $T/aus.txt 2>&1
pruefe "flackern.log mit ungültigem Byte: kein Absturz, „würde …“ vollständig" '! grep -qE "Traceback|UnicodeDecodeError" $T/aus.txt $T/n/tr.log && grep -q "Start (trocken) windows pruef/tagesroutine-20261210: würde Windows-Lauf auf pruef/tagesroutine-20261210" $T/n/tr.log'

# --- an ---
neu 2026-12-10T17:00+01:00 an
lauf $(u "2026-12-10 18:00")
pruefe "an: Windows-Lauf über gh workflow run auf dem Tageszweig" 'grep -q "workflow run test.yml -R sruf79/halo-spaces --ref pruef/tagesroutine-20261210 -f ziel=windows" $T/gh.log'
pruefe "an: Zeile gestartet mit Lauf-ID, laufende Arbeit für den Leitstand" '[[ $(tsv) == *"${TAB}windows${TAB}pruef/tagesroutine-20261210${TAB}40${TAB}gestartet${TAB}4711${TAB}"* ]] && [[ $(<$T/n/sparmodus-arbeit.txt) == "windows pruef/tagesroutine-20261210 seit 17:00 bis 17:40 lauf 4711" ]]'
pruefe "an: Flacker-Lauf nur Linux auf main mit maskiertem Namen" 'grep -q -- "--ref main -f ziel=linux-release -f only=Today\\\\-Pane:" $T/gh.log'
pruefe "an: Zweig-Liste und Aufräum-Liste geschrieben (nichts gelöscht)" 'grep -q "origin/pruef/alt" $T/n/2026-12-10-zweige.txt && grep -q "Liste (Probe)" $T/n/2026-12-10-aufraeumen-liste.txt'
pruefe "an: Protokoll „Sparmodus-Arbeit: Start windows“" 'grep -q "Sparmodus-Arbeit: Start windows" $T/n/tr.log'
pruefe "Gegenprobe Listen: ohne Fehler keine Fehlerzeile und keine Meldung an neon" '! grep -qE "Fehler (zweige|aufraeumen)" $T/n/tr.log && [[ $(tsv) != *"${TAB}meldung${TAB}"* ]]'
FAKE_VIEW="completed failure" HALO_JETZT=2026-12-10T17:45+01:00 lauf $(u "2026-12-10 19:00")
pruefe "an: Ergebnis abgeholt (rot) → Zeile im Bericht und gebündelte Meldung an neon" '[[ $(mdt) == *"Ergebnis windows pruef/tagesroutine-20261210: failure (Lauf 4711)"* ]] && [[ $(tsv) == *"${TAB}meldung${TAB}"* ]]'
pruefe "an: laufende Arbeit nach dem Ergebnis entfernt" '[[ ! -e $T/n/sparmodus-arbeit.txt ]]'
pruefe "Ergebnisdatei: roter Lauf in der Kurz-Liste mit Link" 'sed -n "/^## Kurz/,/^## Prüf/p" $T/n/2026-12-10-sparmodus-ergebnisse.md | grep -q "^- Windows-Lauf pruef/tagesroutine-20261210 rot (failure)" && grep -q "Windows-Lauf pruef/tagesroutine-20261210: failure (https://github.com/sruf79/halo-spaces/actions/runs/4711)" $T/n/2026-12-10-sparmodus-ergebnisse.md'
HALO_JETZT=2026-12-10T17:50+01:00 lauf $(u "2026-12-10 19:00")
pruefe "an: Ergebnis nur einmal abgeholt" '(( $(grep -c "Ergebnis windows" <<< "$(mdt)") == 1 ))'

# Fehlerpfad (director 7.12.2026): Zweig- und Aufräum-Liste scheitern → Protokollzeile und Meldung an neon; nie iPhone,
# HALO_PUSH_TROCKEN aus neu() verhindert echten Versand
git init -q -b main $T/kaputt && git -C $T/kaputt remote add origin $T/gibt-es-nicht.git
mkdir -p $T/kaputt/tests && print -r -- 'print "kaputt (Probe)"; exit 1' > $T/kaputt/tests/aufraeumen.sh
neu 2026-12-10T17:00+01:00 an
zsh $HIER/sparmodus-arbeit.zsh $(u "2026-12-10 18:00") - $T/kaputt > $T/aus.txt 2>&1
pruefe "Zweig-Liste scheitert: Protokollzeile und Meldung an neon" 'grep -q "Sparmodus-Arbeit: Fehler zweige" $T/n/tr.log && [[ $(tsv) == *"${TAB}meldung${TAB}"*"Zweig-Liste gescheitert"* ]]'
pruefe "Aufräum-Liste scheitert: Protokollzeile und Meldung an neon" 'grep -q "Sparmodus-Arbeit: Fehler aufraeumen" $T/n/tr.log && [[ $(tsv) == *"${TAB}meldung${TAB}"*"Aufräum-Liste gescheitert"* ]]'
pruefe "Listen scheitern: kein push-Weg (iPhone)" '! grep -q "TROCKEN: push" $T/aus.txt $T/n/tr.log'

# Absturz der Python-Auswahl (hier: ungültige Startgrenze) → Protokollzeile und Meldung an neon statt stillem Abbruch
neu 2026-12-10T17:00+01:00 trocken
SPAR_ARBEIT_MAC_STARTS_TAG=x lauf $(u "2026-12-10 18:00")
pruefe "Auswahl stürzt ab: Protokollzeile und Meldung an neon" 'grep -q "Sparmodus-Arbeit: Fehler Auswahl (python3, Exitcode 1)" $T/n/tr.log && [[ $(tsv) == *"${TAB}meldung${TAB}"*"Auswahl abgestürzt"* ]]'
pruefe "Auswahl stürzt ab: keine Arbeitszeile mit leerer Art, Fehler im Bericht" '[[ $(arten) == "meldung:gesendet " && $(mdt) == *"Fehler: Auswahl"* ]]'

neu 2026-12-10T17:00+01:00 an
print -rl -- "# director" "spar: windows pruef/foo Abnahme" "spar: bilder seitenleiste" > $T/n/vorrang.txt
FAKE_LINUX=failure lauf $(u "2026-12-10 18:00")
pruefe "Vorrang: spar-Zeile zuerst; Linux nicht grün → Fehler, kein Start" '[[ $(arten) == windows:fehler* ]] && ! grep -q "workflow run.*pruef/foo" $T/gh.log'
pruefe "Vorrang: Bildauftrag (D2) nur Trockenlauf mit Ablage bilder/<Thema>-<Datum>-<Commit>, hell und dunkel" '[[ $(mdt) == *"würde: Bilder (D2) zu „seitenleiste“ nach ~/halo-aufgaben/bilder/seitenleiste-2026-12-10-abcdef0/ (hell und dunkel)"*"nur Trockenlauf"* ]]'
HALO_JETZT=2026-12-10T17:05+01:00 lauf $(u "2026-12-10 18:00")
pruefe "Fehler: dieselbe Arbeit heute nicht wieder" '(( $(grep -c "pruef/foo" <<< "$(tsv)") == 1 ))'

neu 2026-12-10T17:00+01:00 trocken
print -r -- "spar: bilder seitenleiste" > $T/n/vorrang.txt
mkdir -p $T/n/bilder/seitenleiste-2026-12-10-abcdef0 $T/n/bilder/seitenleiste-2026-12-10-abcdef0-2
lauf $(u "2026-12-10 18:00")
pruefe "D2: Ordner (und -2) gibt es schon → neuer Ordner -3, nie hinein" '[[ $(mdt) == *"bilder/seitenleiste-2026-12-10-abcdef0-3/ (hell und dunkel)"* ]] && [[ -z $(ls -A $T/n/bilder/seitenleiste-2026-12-10-abcdef0) ]]'

# --- Termin „Sparmodus-Arbeit in den Lücken“ (director 8.12.2026): voller Lauf am aktuellen main, übrige Prüfzweige voll,
# flackernde Prüfungen auch auf Mac und in der Windows-VM ---
lueck_neu() {   # <ISO-Zeit>: nach dem Nachtlauf, ohne Tageszweig und ohne Flacker-Zeilen
  neu $1 an; : > $T/n/${1[1,10]}.log; : > $T/n/flackern.log
  export HALO_SA_ZWEIG_SHA= HALO_SA_MAIN_LINUX=success HALO_SA_PRUEF=$'pruef/a 1111111aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa success\npruef/b 2222222bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb failure'
}
lueck_neu 2026-12-11T03:00+01:00
lauf $(u "2026-12-11 09:00")
pruefe "Lücke: voller Lauf am aktuellen main (gh workflow run --ref main -f ziel=alle)" 'grep -q "workflow run test.yml -R sruf79/halo-spaces --ref main -f ziel=alle" $T/gh.log && [[ $(tsv) == *"${TAB}voll${TAB}main@abcdef0${TAB}110${TAB}gestartet${TAB}4711${TAB}"* ]]'
pruefe "Lücke: in derselben Stunde kein zweiter Start mit Mac mini" '(( $(grep -c "workflow run" $T/gh.log) == 1 ))'
HALO_JETZT=2026-12-11T04:05+01:00 lauf $(u "2026-12-11 09:00")
pruefe "Lücke: danach offener Prüfzweig voll (pruef/a, Linux grün)" 'grep -q "workflow run test.yml -R sruf79/halo-spaces --ref pruef/a -f ziel=alle" $T/gh.log && [[ $(tsv) == *"${TAB}voll${TAB}pruef/a@1111111${TAB}110${TAB}gestartet"* ]]'
HALO_JETZT=2026-12-11T05:10+01:00 lauf $(u "2026-12-11 09:00")
pruefe "Lücke: Prüfzweig mit rotem Linux (pruef/b) nie, main nicht zweimal" '! grep -q -- "--ref pruef/b" $T/gh.log && (( $(grep -c -- "--ref main -f ziel=alle" $T/gh.log) == 1 ))'
# verworfene Zweige (Maintainer 13.12.2026 über director): gleiche Spitze → übersprungen (mit Berichtszeile), neue Spitze und „geplant bis“ → geprüft
lueck_neu 2026-12-11T03:00+01:00
export HALO_SA_MAIN_LINUX= HALO_SA_PRUEF=$'pruef/a 1111111aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa success\npruef/c 3333333cccccccccccccccccccccccccccccccc success\npruef/d 4444444dddddddddddddddddddddddddddddddd success'
print -r -- "# Kopf${TAB}x" > $T/n/zweige-entschieden.tsv
print -r -- "pruef/a${TAB}1111111${TAB}verworfen: Diagnose${TAB}director${TAB}2026-12-13" >> $T/n/zweige-entschieden.tsv
print -r -- "pruef/c${TAB}9999999${TAB}verworfen: alte Spitze${TAB}director${TAB}2026-12-13" >> $T/n/zweige-entschieden.tsv
print -r -- "pruef/d${TAB}4444444${TAB}geplant bis 2099-01-01${TAB}director${TAB}2026-12-13" >> $T/n/zweige-entschieden.tsv
lauf $(u "2026-12-11 09:00")
HALO_JETZT=2026-12-11T04:05+01:00 lauf $(u "2026-12-11 09:00")
HALO_JETZT=2026-12-11T05:10+01:00 lauf $(u "2026-12-11 09:00")
HALO_JETZT=2026-12-11T06:15+01:00 lauf $(u "2026-12-11 09:00")
pruefe "verworfen + gleiche Spitze (pruef/a): nie geprüft" '! grep -q -- "--ref pruef/a" $T/gh.log'
pruefe "Gegenprobe: verworfen, aber neue Spitze (pruef/c): wird geprüft" 'grep -q -- "--ref pruef/c -f ziel=alle" $T/gh.log'
pruefe "Gegenprobe: geplant bis (pruef/d): wird geprüft" 'grep -q -- "--ref pruef/d -f ziel=alle" $T/gh.log'
pruefe "Bericht: eine Zeile „übersprungen: verworfen laut zweige-entschieden.tsv“ je übersprungenem Zweig, nur für pruef/a" '[[ $(mdt) == *"übersprungen: verworfen laut zweige-entschieden.tsv (pruef/a 1111111)"* && $(mdt) != *"(pruef/c"* && $(mdt) != *"(pruef/d"* ]] && (( $(mdt | grep -c "pruef/a 1111111") == 1 ))'
rm -f $T/n/zweige-entschieden.tsv
lueck_neu 2026-12-11T03:00+01:00
export HALO_SA_MAIN_LINUX= HALO_SA_PRUEF=$'pruef/a 1111111aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa success'
lauf $(u "2026-12-11 09:00")
pruefe "Gegenprobe: ohne zweige-entschieden.tsv wird pruef/a geprüft" 'grep -q -- "--ref pruef/a -f ziel=alle" $T/gh.log'
lueck_neu 2026-12-12T03:00+01:00
print -r -- "03:00${TAB}voll${TAB}main@abcdef0${TAB}110${TAB}gestartet${TAB}4711${TAB}x" > $T/n/2026-12-11-sparmodus-arbeit.tsv
HALO_SA_PRUEF= lauf $(u "2026-12-12 09:00")
pruefe "voller Lauf auf main je Stand nur einmal, auch über Tage" '! grep -q -- "--ref main -f ziel=alle" $T/gh.log'
lueck_neu 2026-12-11T03:00+01:00
HALO_SA_MAIN_LINUX=failure HALO_SA_PRUEF= lauf $(u "2026-12-11 09:00")
pruefe "Gegenprobe: letzter Linux-Lauf auf main rot → kein voller Lauf auf main" '! grep -q -- "--ref main -f ziel=alle" $T/gh.log && [[ $(tsv) != *"${TAB}voll${TAB}"* ]]'
neu 2026-12-10T17:00+01:00 an
export HALO_SA_ZWEIG_SHA=
lauf $(u "2026-12-10 18:00")
pruefe "Flacker: Wiederholung auf Mac und Windows-VM (ziel=mac-windows, only=<Prüfung>, auf main)" 'grep -q -- "--ref main -f ziel=mac-windows -f only=Today\\\\-Pane:" $T/gh.log && [[ $(tsv) == *"${TAB}flackermw${TAB}Today-Pane: Ein-/Ausblenden"*"${TAB}30${TAB}gestartet${TAB}4711"* ]]'
pruefe "Flacker: Linux-Wiederholung bleibt daneben" 'grep -q -- "--ref main -f ziel=linux-release -f only=Today" $T/gh.log'
HALO_JETZT=2026-12-10T18:30+01:00 lauf $(u "2026-12-10 20:00")
pruefe "Flacker Mac/Windows: je Prüfung einmal am Tag" '(( $(grep -c "ziel=mac-windows" $T/gh.log) == 1 ))'
neu 2026-12-10T17:00+01:00 an
export HALO_SA_ZWEIG_SHA= HALO_SA_BELEGT="CI-Lauf auf dem GitHub-Runner"
lauf $(u "2026-12-10 18:00")
pruefe "Flacker Mac/Windows: Mac belegt → nicht (nur Linux)" '! grep -q "ziel=mac-windows" $T/gh.log && grep -q "ziel=linux-release" $T/gh.log'

# --- 15.12.2026: grün wiederholte Prüfung nicht nochmals, übrige Flacker-Kandidaten kommen reihum dran ---
flk_neu() {   # zwei Flacker-Prüfungen: A (letzte Zeile der flackern.log, sonst immer zuerst) und B; A lief heute um 09:00
  neu 2026-12-10T17:00+01:00 an; export HALO_SA_ZWEIG_SHA=
  print -rl -- "2026-12-09 17:01:37${TAB}zweimal${TAB}1${TAB}2${TAB}main${TAB}10447ae${TAB}linux${TAB}Pruefung B${TAB}x" \
    "2026-12-09 17:02:37${TAB}zweimal${TAB}1${TAB}2${TAB}main${TAB}10447ae${TAB}linux${TAB}Pruefung A${TAB}x" > $T/n/flackern.log
  print -r -- "09:00${TAB}flacker${TAB}Pruefung A${TAB}0${TAB}gestartet${TAB}111${TAB}x" > $T/n/2026-12-10-sparmodus-arbeit.tsv
}
flk_neu
print -r -- "13:00${TAB}ergebnis${TAB}111${TAB}0${TAB}success${TAB}111${TAB}flacker Pruefung A" >> $T/n/2026-12-10-sparmodus-arbeit.tsv
HALO_JETZT=2026-12-10T18:00+01:00 lauf $(u "2026-12-10 19:00")
pruefe "Flacker: heute grün wiederholte Prüfung nicht nochmals, der nächste Kandidat kommt dran" '! grep -q "ziel=linux-release -f only=Pruefung..A" $T/gh.log && grep -q "ziel=linux-release -f only=Pruefung..B" $T/gh.log'
flk_neu   # A lief heute schon (ohne grünes Ergebnis), B noch nie → B zuerst
HALO_JETZT=2026-12-10T18:00+01:00 lauf $(u "2026-12-10 19:00")
pruefe "Flacker: wer heute weniger Läufe hatte, kommt zuerst (A schon einmal gelaufen → B)" 'grep -q "ziel=linux-release -f only=Pruefung..B" $T/gh.log && ! grep -q "ziel=linux-release -f only=Pruefung..A" $T/gh.log'
flk_neu   # Gegenprobe: ohne Lauf heute bleibt A (Reihenfolge der Datei) erster Kandidat
: > $T/n/2026-12-10-sparmodus-arbeit.tsv
HALO_JETZT=2026-12-10T18:00+01:00 lauf $(u "2026-12-10 19:00")
pruefe "Flacker: Gegenprobe ohne Läufe heute → A zuerst" 'grep -q "ziel=linux-release -f only=Pruefung..A" $T/gh.log'

# --- Rundgang D1 (director 7.12.2026, Maintainer 9.12.2026): bei „an“ wirklich, danach nur die 3 neuesten Ordner ---
# Bau und ui_tour.py ersetzt ein Probeskript (HALO_D1_TOUR): ein Bild und d1-<schema>.json je Schema, eine Abweichung je
# Schema; FAKE_D1_ROT=<schema> lässt die Aufnahme dieses Schemas scheitern (Abbruch)
cat > $T/d1-tour.zsh <<'D1'
out=$1 sc=$2
[[ $sc == ${FAKE_D1_ROT:-x} ]] && { print "Probe: $sc gescheitert"; exit 1 }
print -n png > $out/mail-$sc-eingeblendet-standard.png
print -r -- '{"schema": "'$sc'", "bilder": [{"name": "mail-'$sc'-eingeblendet-standard.png", "ok": true, "faktor": 1, "fenster": [1500, 900], "dpr": 1, "abweichung": "", "hinweis": ""},
 {"name": "chat-'$sc'-schwebend-1280.png", "ok": true, "faktor": 1, "fenster": [1280, 900], "dpr": 1, "abweichung": "schwebt nicht", "hinweis": ""}]}' > $out/d1-$sc.json
D1
d1_neu() {   # <ISO-Zeit> <Modus>: ohne Tageszweig und Flacker-Zeilen, damit der Rundgang an die Reihe kommt; 3 alte Ordner und Fremde
  neu $1 $2
  export HALO_SA_ZWEIG_SHA= HALO_SA_D1_VORDERGRUND=1 HALO_D1_TOUR="zsh $T/d1-tour.zsh"; : > $T/n/flackern.log
  mkdir -p $T/n/rundgang-2026-12-0{1,2,3}-aaaaaaa $T/n/rundgang-notizen $T/n/rundgang-2026-11-30-alt $T/n/bilder/seitenleiste-2026-12-01-aaaaaaa
  touch $T/n/rundgang-2026-12-05.log
}
d1_ordner() { print -l $T/n/rundgang-*(N/:t) | tr '\n' ' ' }
d1_neu 2026-12-10T17:00+01:00 an
lauf $(u "2026-12-10 19:30")
D1=$T/n/rundgang-2026-12-10-abcdef0
pruefe "D1 an: Rundgang ausgeführt, Bilder und LIES-MICH (Version, Commit, Uhrzeit, Faktor, Fenster, Abweichungen) im Ordner rundgang-<Datum>-<Commit>" '[[ -s $D1/mail-hell-eingeblendet-standard.png && -s $D1/mail-dunkel-eingeblendet-standard.png ]] && grep -q "^Status: fertig" $D1/LIES-MICH.md && grep -q "^Commit: abcdef0123456789abcdef0123456789abcdef01" $D1/LIES-MICH.md && grep -q "^Version: " $D1/LIES-MICH.md && grep -q "^Uhrzeit: " $D1/LIES-MICH.md && grep -qx -- "- 1280: Fenster 1280 × 900 CSS-px, Faktor 1 (devicePixelRatio 1)" $D1/LIES-MICH.md && grep -q "chat-dunkel-schwebend-1280.png: schwebt nicht" $D1/LIES-MICH.md'
pruefe "D1 an: Zeilen gestartet und Ergebnis fertig, eine Zeile an neon mit Anzahl der Abweichungen und Ordner" '[[ $(arten) == *"rundgang:gestartet"*"ergebnis:fertig"* ]] && [[ $(tsv) == *"${TAB}meldung${TAB}"*"Rundgang D1 fertig, 4 Bilder, 2 Abweichungen"*"rundgang-2026-12-10-abcdef0"* ]]'
pruefe "D1 an: 4. Ordner (der älteste) gelöscht, Löschung im Bericht" '[[ ! -e $T/n/rundgang-2026-12-01-aaaaaaa && -d $T/n/rundgang-2026-12-02-aaaaaaa && -d $T/n/rundgang-2026-12-03-aaaaaaa && -d $D1 ]] && [[ $(mdt) == *"gelöscht (nur die 3 neuesten bleiben): "*"/rundgang-2026-12-01-aaaaaaa/"* ]]'
pruefe "D1 an: fremde Ordner und Dateien bleiben (rundgang-notizen, rundgang-2026-11-30-alt, D2-Ordner, rundgang-<Datum>.log)" '[[ -d $T/n/rundgang-notizen && -d $T/n/rundgang-2026-11-30-alt && -d $T/n/bilder/seitenleiste-2026-12-01-aaaaaaa && -e $T/n/rundgang-2026-12-05.log ]]'
pruefe "D1 an: Sperre und laufende Arbeit danach frei" '[[ ! -e $T/n/rundgang-d1.lock && ! -e $T/n/sparmodus-arbeit.txt ]]'
HALO_JETZT=2026-12-10T18:30+01:00 lauf $(u "2026-12-10 20:00")
pruefe "D1: höchstens einmal am Tag" '(( $(grep -c "${TAB}rundgang${TAB}" <<< "$(tsv)") == 1 ))'

d1_neu 2026-12-10T17:00+01:00 an
FAKE_D1_ROT=dunkel lauf $(u "2026-12-10 19:30")
pruefe "D1 Abbruch: nichts gelöscht, LIES-MICH mit Status abgebrochen, Bericht „nichts gelöscht“" '[[ $(d1_ordner) == "rundgang-2026-11-30-alt rundgang-2026-12-01-aaaaaaa rundgang-2026-12-02-aaaaaaa rundgang-2026-12-03-aaaaaaa rundgang-2026-12-10-abcdef0 rundgang-notizen " ]] && grep -q "^Status: abgebrochen (Aufnahme dunkel gescheitert)" $D1/LIES-MICH.md && [[ $(mdt) == *"abgebrochen"*"nichts gelöscht"* && $(mdt) != *gelöscht\ \(nur* ]]'

d1_neu 2026-12-10T17:00+01:00 trocken
mkdir -p $T/n/rundgang-2026-12-09-abcdef0
lauf $(u "2026-12-10 19:30")
pruefe "D1: main seit der letzten Aufnahme unverändert → kein Rundgang" '[[ $(arten) != *rundgang* ]]'
d1_neu 2026-12-10T20:52+01:00 trocken
lauf $(u "2026-12-10 22:00")
pruefe "D1: 20:52 → Ende nach 21:00 (Schätzung 10 Min.), kein Rundgang" '[[ $(arten) != *rundgang* && $(arten) == *messung:trocken* ]]'
d1_neu 2026-12-10T20:00+01:00 trocken
lauf $(u "2026-12-10 22:00")
pruefe "D1: 20:00 → Ende vor 21:00, Rundgang (trocken: nur „würde“)" '[[ $(arten) == *rundgang:trocken* && ! -e $D1 ]]'
d1_neu 2026-12-12T19:00+01:00 trocken
lauf $(u "2026-12-12 21:00")
d1_sa=$(arten)
d1_neu 2026-12-12T20:40+01:00 trocken
lauf $(u "2026-12-12 22:00")
pruefe "D1: Sa 20:40 nie (Sa 19:00 schon)" '[[ $d1_sa == *rundgang:trocken* && $(arten) != *rundgang* ]]'
d1_neu 2026-12-10T17:00+01:00 trocken
HALO_SA_BELEGT="CI-Lauf auf dem GitHub-Runner" lauf $(u "2026-12-10 19:30")
pruefe "D1: belegt_tag meldet etwas → kein Rundgang" '[[ $(arten) != *rundgang* ]]'
d1_neu 2026-12-10T09:05+01:00 trocken
: > $T/n/2026-12-10.log
lauf $(u "2026-12-10 11:00")
pruefe "D1: 09:05 (Sperre bis 09:15) → kein Rundgang" '[[ $(arten) != *rundgang* ]]'
d1_neu 2026-12-10T12:30+01:00 trocken
lauf $(u "2026-12-10 14:00")
pruefe "D1: Tag-Release-Fenster 12:30 → kein Rundgang" '[[ $(arten) != *rundgang* ]]'

# --- Bildvergleich mit den Vergleichsbildern des letzten Release (Termin „Sparmodus-Arbeit in den Lücken“, Inhalt 2) ---
# Probeskript mit echten PNG (8 × 6): Mail-Bild mit einem geänderten Pixel bei FAKE_D1_AENDERN=1, Kalender-Bild immer gleich
cat > $T/d1-png.zsh <<D1P
out=\$1 sc=\$2
python3 -I - \$out \$sc "\${FAKE_D1_AENDERN:-0}" <<'PY'
import sys; sys.path.insert(0, "$HIER"); import bildvergleich as B
out, sc, aendern = sys.argv[1:]
for name, mod in (("mail", aendern == "1"), ("kalender", False)):
    z = [bytearray(b"\\x10\\x20\\x30\\xff" * 8) for _ in range(6)]
    if mod: z[3][5 * 4:5 * 4 + 4] = b"\\xff\\x00\\x00\\xff"
    B.png_schreiben("%s/%s-%s-eingeblendet-standard.png" % (out, name, sc), 8, 6, [bytes(r) for r in z])
open("%s/d1-%s.json" % (out, sc), "w").write('{"bilder": [{"name": "mail-%s-eingeblendet-standard.png", "ok": true, "faktor": 1, "fenster": [8, 6], "dpr": 1, "abweichung": "", "hinweis": ""}]}' % sc)
PY
D1P
bv_neu() {   # <ISO-Zeit>: Rundgang mit PNG-Probeskript, letzter Release v3.45.1
  d1_neu $1 an
  export HALO_SEIT_RELEASE_DESIGNER=$T/keine-designer-liste.txt  # Test unabhängig von der echten Datei des designers
  export HALO_D1_TOUR="zsh $T/d1-png.zsh" HALO_SA_RELEASE=v3.45.1 HALO_SA_RELEASE_SHA=fedcba9876543210fedcba9876543210fedcba98
  mkdir -p $T/n/vergleich-3.44.0 $T/n/vergleich-3.44.1 $T/n/vergleich-notizen
}
VG=$T/n/vergleich-3.45.1
bv_neu 2026-12-10T17:00+01:00
lauf $(u "2026-12-10 19:30")
pruefe "Vergleichsbilder fehlen: zuerst Rundgang am Release-Commit nach vergleich-<Version>/ (Status fertig, Commit des Tags)" '[[ $(arten) == *"basis:gestartet"*"ergebnis:fertig"* ]] && grep -q "^Status: fertig" $VG/LIES-MICH.md && grep -q "^Commit: fedcba9876543210fedcba9876543210fedcba98" $VG/LIES-MICH.md && [[ -s $VG/mail-hell-eingeblendet-standard.png ]]'
pruefe "Vergleichsbilder: rundgang-*-Ordner bleiben alle, kein Rundgang in derselben Stunde" '[[ $(d1_ordner) == "rundgang-2026-11-30-alt rundgang-2026-12-01-aaaaaaa rundgang-2026-12-02-aaaaaaa rundgang-2026-12-03-aaaaaaa rundgang-notizen " ]]'
pruefe "Vergleichsbilder: nur die 2 neuesten Versionen bleiben, Löschung im Bericht, fremder Ordner bleibt" '[[ ! -e $T/n/vergleich-3.44.0 && -d $T/n/vergleich-3.44.1 && -d $T/n/vergleich-notizen ]] && [[ $(mdt) == *"gelöscht (nur die 2 neuesten Vergleichsbilder bleiben): "*"vergleich-3.44.0/"* ]]'
FAKE_D1_AENDERN=1 HALO_JETZT=2026-12-10T18:10+01:00 lauf $(u "2026-12-10 19:30")
R=$T/n/rundgang-2026-12-10-abcdef0
pruefe "Rundgang danach: Bildvergleich, 2 Abweichungen (Mail hell und dunkel), Kalender gleich" '[[ $(mdt) == *"Vergleich mit vergleich-3.45.1: 2 Abweichungen, 0 seit Release geändert, 0 fehlen, 0 neu"* ]] && grep -q "^Ergebnis: 2 gleich, 2 Abweichungen" $R/VERGLEICH.md'
pruefe "Abweichung mit Bild vorher, nachher und markiert (Bereich der Änderung)" 'grep -q "mail-hell-eingeblendet-standard.png: geändert im Bereich x 5–5, y 3–3.*vorher $VG/mail-hell-eingeblendet-standard.png, nachher $R/mail-hell-eingeblendet-standard.png, markiert $R/vergleich/mail-hell-eingeblendet-standard.png" $R/VERGLEICH.md && [[ -s $R/vergleich/mail-hell-eingeblendet-standard.png && ! -e $R/vergleich/kalender-hell-eingeblendet-standard.png ]]'
pruefe "Bildvergleich in LIES-MICH, Ergebniszeile und Zeile an neon" 'grep -q "^## Bildvergleich" $R/LIES-MICH.md && [[ $(tsv) == *"${TAB}meldung${TAB}"*"Rundgang D1 fertig"*"Vergleich mit vergleich-3.45.1: 2 Abweichungen"* ]]'
E=$T/n/2026-12-10-sparmodus-ergebnisse.md
pruefe "Ergebnisdatei ~/halo-nacht/<Tag>-sparmodus-ergebnisse.md: Abweichung mit Bild vorher und nachher, Kurz-Liste, kein Board" 'grep -q "^- Abweichungen: mail-hell-eingeblendet-standard.png: .*vorher $VG/mail-hell-eingeblendet-standard.png, nachher $R/mail-hell-eingeblendet-standard.png" $E && sed -n "/^## Kurz/,/^## Prüf/p" $E | grep -q "^- Bildvergleich: 2 Abweichungen seit dem letzten Release" && grep -q "Keine automatischen Board-Einträge; der director entscheidet morgens" $E && grep -q "^- .*Vergleichsbilder: fertig" $E'
pruefe "Ergebnisdatei: Messwerte noch nicht gebaut (Hinweis statt leerem Abschnitt)" 'sed -n "/^## Messwerte/,/^## Listen/p" $E | grep -q "nur Trockenlauf"'
print -rl -- "# designer" "mail-hell-* Board ABC gewollt" > $VG/seit-release-geaendert.txt
pruefe "seit-release-geaendert.txt: gewollte Änderung als „seit Release geändert“, nicht als Abweichung" '[[ $(python3 -I $HIER/bildvergleich.py $VG $R) == "2 1 1 0 0" ]] && grep -q "mail-hell-eingeblendet-standard.png: geändert .* – Board ABC gewollt" $R/VERGLEICH.md'
rm $VG/seit-release-geaendert.txt; print -rl -- "mail-*-standard.png Designer ABC" > $T/designer-liste.txt
pruefe "Designer-Datei (HALO_SEIT_RELEASE_DESIGNER, Muster mail-*-standard.png) ergibt „seit Release geändert“; fehlende Datei ist kein Fehler" '[[ $(HALO_SEIT_RELEASE_DESIGNER=$T/designer-liste.txt python3 -I $HIER/bildvergleich.py $VG $R) == "2 0 2 0 0" ]] && grep -q "– Designer ABC" $R/VERGLEICH.md && [[ $(HALO_SEIT_RELEASE_DESIGNER=$T/fehlt.txt python3 -I $HIER/bildvergleich.py $VG $R) == "2 2 0 0 0" ]]'
mkdir -p $T/bv-mut2; sed -e 's/os.environ.get("HALO_SEIT_RELEASE_DESIGNER", DESIGNER_LISTE)/"\/nichts"/' $HIER/bildvergleich.py > $T/bv-mut2/bildvergleich.py
pruefe "Gegenprobe: ohne Designer-Quelle bleibt die Abweichung eine Abweichung (Prüfung oben wäre rot)" '! cmp -s $HIER/bildvergleich.py $T/bv-mut2/bildvergleich.py && [[ $(HALO_SEIT_RELEASE_DESIGNER=$T/designer-liste.txt python3 -I $T/bv-mut2/bildvergleich.py $VG $R) == "2 2 0 0 0" ]]'
print -rl -- "# designer" "mail-hell-* Board ABC gewollt" > $VG/seit-release-geaendert.txt
pruefe "Bildvergleich ohne sips (einfacher PNG-Leser): dasselbe Ergebnis" '[[ $(HALO_BV_OHNE_SIPS=1 python3 -I $HIER/bildvergleich.py $VG $R) == "2 1 1 0 0" ]]'
rm $R/kalender-dunkel-eingeblendet-standard.png; print -n x > $R/neu-hell.png
pruefe "Bildvergleich: fehlendes und neues Bild gezählt" '[[ $(python3 -I $HIER/bildvergleich.py $VG $R) == "1 1 1 1 1" ]]'
mkdir -p $T/bv-mut; sed -e 's/        if ra == rb: continue/        continue/' $HIER/bildvergleich.py > $T/bv-mut/bildvergleich.py
pruefe "Gegenprobe: Vergleich ohne Pixelprüfung meldet die Abweichung nicht (Prüfung oben wäre rot)" '! cmp -s $HIER/bildvergleich.py $T/bv-mut/bildvergleich.py && [[ $(python3 -I $T/bv-mut/bildvergleich.py $VG $R) != "1 1 1 1 1" ]]'
bv_neu 2026-12-10T17:00+01:00
export HALO_SA_RELEASE= HALO_SA_RELEASE_SHA=
lauf $(u "2026-12-10 19:30")
pruefe "ohne Vergleichsbilder und ohne Release-Tag: Rundgang mit Hinweis „kein Bildvergleich“" '[[ $(mdt) == *"kein Bildvergleich (Vergleichsbilder des letzten Release fehlen noch)"* ]] && [[ ! -e $T/n/rundgang-2026-12-10-abcdef0/VERGLEICH.md ]]'
bv_neu 2026-12-10T17:00+01:00
mkdir -p $VG; print -r -- "Status: abgebrochen" > $VG/LIES-MICH.md
lauf $(u "2026-12-10 19:30")
pruefe "abgebrochene Vergleichsbilder: beiseite gelegt (-abgebrochen-HHMM), neue Aufnahme, nie hinein" '[[ -d $T/n/vergleich-3.45.1-abgebrochen-1700 ]] && grep -q "^Status: abgebrochen" $T/n/vergleich-3.45.1-abgebrochen-1700/LIES-MICH.md && grep -q "^Status: fertig" $VG/LIES-MICH.md'
bv_neu 2026-12-10T20:55+01:00
lauf $(u "2026-12-10 22:00")
pruefe "Vergleichsbilder: 20:55 → Ende nach 21:00, nicht" '[[ $(arten) != *basis* ]]'

# Rote Gegenprobe: dieselben Prüfungen gegen absichtlich verdorbene Kopien von rundgang-d1.zsh müssen fehlschlagen
gegen() {   # <Name> <sed-Ausdruck> <FAKE_D1_ROT> <Bedingung, die mit dem Fehler NICHT gilt>
  rm -rf $T/mut; mkdir -p $T/mut; cp $HIER/sparmodus-arbeit.zsh $HIER/lauf-hilfen.zsh $T/mut/
  sed -e "$2" $HIER/rundgang-d1.zsh > $T/mut/rundgang-d1.zsh
  if cmp -s $HIER/rundgang-d1.zsh $T/mut/rundgang-d1.zsh; then fehler "Gegenprobe $1: Ersetzung greift nicht"; return; fi
  d1_neu 2026-12-10T17:00+01:00 an
  FAKE_D1_ROT=$3 zsh $T/mut/sparmodus-arbeit.zsh $(u "2026-12-10 19:30") - $T/repo >/dev/null 2>&1
  if eval "$4" >/dev/null 2>&1; then fehler "Gegenprobe $1: Prüfung wäre trotz Fehler grün"; else ok "Gegenprobe $1: Prüfung erkennt den Fehler"; fi
}
gegen "4. Ordner bleibt (BEHALTEN 4)" 's/HALO_D1_BEHALTEN:-3/HALO_D1_BEHALTEN:-4/' x '[[ ! -e $T/n/rundgang-2026-12-01-aaaaaaa ]]'
gegen "fremder Ordner gelöscht (Muster rundgang-*)" 's/ALLE=(\$N\/rundgang-<1900-2999>-<01-12>-<01-31>-\[0-9a-f\](#c7,40)(N\/On))/ALLE=($N\/rundgang-*(N\/On))/' x '[[ -d $T/n/rundgang-2026-11-30-alt ]]'
gegen "Abbruch löscht" 's/^elif \[\[ \$STATUS == fertig \]\]; then$/elif true; then/' dunkel '[[ -e $T/n/rundgang-2026-12-01-aaaaaaa ]]'

exit $FEHLER
