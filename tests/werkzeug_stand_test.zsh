# Logik-Prüfung von tests/werkzeug-stand.zsh ohne Claude, ohne Netz, im Wegwerf-Ordner: Attrappen-Programme statt der
# echten Liste (HALO_WERKZEUG_LISTE), Datei über HALO_WERKZEUG_STAND/HALO_NACHT_DIR; ~/halo-nacht bleibt unberührt.
# Gegenprobe: Änderung → Handlungszeile, keine Änderung → keine, fehlendes Programm → Vermerk statt Abbruch,
# erste Messung → keine Handlungszeile; dazu der Zeilenvertrag mit der Morgenbrief-Vorprüfung (Grund e) und der
# fehlerrobuste Aufruf im Nachtlauf-Abschluss.
# Aufruf: zsh tests/werkzeug_stand_test.zsh   → je Fall eine Zeile OK/FEHLER, Exitcode 1 bei einem Fehler
emulate -L zsh
HIER=${0:A:h}
T=$(mktemp -d) || exit 1
[[ -n $WZ_BEHALTEN ]] && print "Ordner: $T" || trap "rm -rf $T" EXIT
export HALO_PUSH_TROCKEN=1
FEHLER=0
ok() { print "OK      $1" }
fehler() { print "FEHLER  $1${2:+ – $2}"; FEHLER=1 }
pruefe() { local n=$1; shift; if (eval "$@") >/dev/null 2>&1; then ok $n; else fehler $n; fi }
ECHT=$HOME/halo-nacht/werkzeug-stand.tsv
ECHT_VORHER=$([[ -e $ECHT ]] && shasum -a 256 $ECHT)

TB=$'\t'
mkdir -p $T/bin $T/nacht $T/Apps/Probe.app/Contents/MacOS
attrappe() {   # <Name> <Versionsausgabe> [<Zusatz für die Prüfsumme>]
  print -r -- "#!/bin/sh
echo '$2'
# ${3:-}" > $T/bin/$1
  chmod +x $T/bin/$1
}
app_attrappe() {   # <Version> [<Zusatz>]
  print -r -- "<?xml version=\"1.0\" encoding=\"UTF-8\"?>
<plist version=\"1.0\"><dict><key>CFBundleExecutable</key><string>probe</string>
<key>CFBundleShortVersionString</key><string>$1</string></dict></plist>" > $T/Apps/Probe.app/Contents/Info.plist
  print -r -- "binär ${2:-}" > $T/Apps/Probe.app/Contents/MacOS/probe
}
attrappe frei "frei 1.0 (arm64-apple-darwin26.0)"
attrappe ohne "ohne 2.0"
attrappe weg "weg 3.0"
app_attrappe 10.0
ORT="Systemeinstellungen > Datenschutz & Sicherheit > Bedienungshilfen"
print -rl -- "# Probeliste" \
  "frei|$T/bin/frei|flag:--version|$ORT" \
  "ohne|$T/bin/ohne|flag:--version|" \
  "weg|$T/bin/weg|flag:--version|$ORT" \
  "probeapp|$T/Apps/Probe.app|app|$ORT" > $T/liste
export HALO_WERKZEUG_LISTE=$T/liste HALO_NACHT_DIR=$T/nacht
unset HALO_WERKZEUG_STAND
W=$T/nacht/werkzeug-stand.tsv
lauf() { A=$(HALO_JETZT=$1 zsh $HIER/werkzeug-stand.zsh 2>&1); RC=$? }
zeilen() { grep -v '^#' $W | grep -F "$TB$1$TB" }      # alle Zeilen eines Programms
letzte() { zeilen $1 | tail -1 }
handlung() { grep -c "Berechtigung neu freigeben: " $W }

# 1. erste Messung: Zeilen für alle, keine Handlungszeile
lauf 2026-12-09T01:40:00+01:00
pruefe "erste Messung: Rückgabe 0, Datei unter HALO_NACHT_DIR" '(( RC == 0 )) && [[ -s $W ]]'
pruefe "erste Messung: je Programm eine Zeile „erste Messung“" '[[ $(grep -c "${TB}erste Messung$" $W) == 4 ]]'
pruefe "erste Messung: keine Handlungszeile" '[[ $(handlung) == 0 ]]'
pruefe "erste Messung: Version ohne Klammern, Prüfsumme in Spalte 4" '[[ $(letzte frei | cut -f3) == 1.0 && $(letzte frei | cut -f4) == $(shasum -a 256 $T/bin/frei | cut -d" " -f1) ]]'
pruefe "erste Messung: App-Version aus Info.plist" '[[ $(letzte probeapp | cut -f3) == 10.0 ]]'
pruefe "Zusammenfassung fürs Protokoll" '[[ $A == "Werkzeug-Stand: 4 Programme, 0 geändert, 0 fehlt, 4 erste Messung" ]]'

# 2. keine Änderung: keine Handlungszeile
lauf 2026-12-10T01:40:00+01:00
pruefe "keine Änderung: Vermerk „unverändert“, keine Handlungszeile" '[[ $(letzte frei | cut -f5) == unverändert && $(handlung) == 0 ]]'

# 3. Änderung der Version bei belegter Freigabe → Handlungszeile im Vertrag der Morgenbrief-Vorprüfung
attrappe frei "frei 1.1 (arm64-apple-darwin26.0) deadbeefcafe1234"
lauf 2026-12-11T01:40:00+01:00
pruefe "Änderung: Handlungszeile mit Programm, alt -> neu und Ort" '[[ $(letzte frei | cut -f5) == "Berechtigung neu freigeben: frei 1.0 -> 1.1, $ORT" ]]'
pruefe "Änderung: genau eine Handlungszeile" '[[ $(handlung) == 1 ]]'
pruefe "Änderung: Zusammenfassung nennt den Handlungsbedarf" '[[ $A == *"1 geändert"*"Handlungsbedarf: Berechtigung neu freigeben: frei 1.0 -> 1.1"* ]]'
pruefe "Vertrag: Spalte 1 Zeit mit Zone, kein Tab im Vermerk, keine Klammern oder Hex-Folgen" '[[ $(letzte frei | cut -f1) == 2026-12-11T01:40:00+01:00 ]] && v=$(letzte frei | cut -f5-) && [[ $v != *$TB* && $v != *[\(\)]* ]] && ! print -r -- $v | grep -qE "[0-9A-Fa-f]{7,}"'
# Leser wie in der Morgenbrief-Vorprüfung (Entwurf orga 8.12.2026, Abschnitt 3.5, Grund e)
pruefe "Vertrag: Leser der Vorprüfung findet genau diese Zeile seit dem letzten Brief" '[[ $(python3 -X utf8 -I -c "
import re, sys, datetime as dt
seit = dt.datetime.fromisoformat(\"2026-12-10T08:30:00+01:00\"); jetzt = dt.datetime.fromisoformat(\"2026-12-11T08:30:00+01:00\")
for z in open(sys.argv[1], encoding=\"utf-8\"):
    m = re.search(r\"Berechtigung neu freigeben: [^\t\n]+\", z)
    if not m: continue
    ts = dt.datetime.fromisoformat(z.split(\"\t\", 1)[0].strip())
    if seit < ts <= jetzt: print(m.group(0))
" $W) == "Berechtigung neu freigeben: frei 1.0 -> 1.1, $ORT" ]]'

# 4. gleiche Version, andere Datei → Handlungszeile „neue Datei“
attrappe frei "frei 1.1" neu-gebaut
lauf 2026-12-12T01:40:00+01:00
pruefe "neue Datei bei gleicher Version: Handlungszeile" '[[ $(letzte frei | cut -f5) == "Berechtigung neu freigeben: frei 1.1 -> 1.1 neue Datei, $ORT" ]]'

# 5. Änderung ohne belegte Freigabe → nur festgehalten, keine Handlungszeile
vorher=$(handlung)
attrappe ohne "ohne 2.1"
lauf 2026-12-13T01:40:00+01:00
pruefe "ohne belegte Freigabe: Vermerk, keine Handlungszeile" '[[ $(letzte ohne | cut -f5) == "geändert ohne belegte Freigabe: ohne 2.0 -> 2.1" && $(handlung) == $vorher ]]'

# 6. App-Update bei belegter Freigabe
app_attrappe 11.0 neu
lauf 2026-12-14T01:40:00+01:00
pruefe "App-Update: Handlungszeile mit Version aus Info.plist" '[[ $(letzte probeapp | cut -f5) == "Berechtigung neu freigeben: probeapp 10.0 -> 11.0, $ORT" ]]'

# 7. fehlendes Programm → Vermerk statt Abbruch, die übrigen werden weiter gemessen
mv $T/bin/weg $T/weg.bak
vorher=$(handlung)
lauf 2026-12-15T01:40:00+01:00
pruefe "fehlt: Rückgabe 0 und Vermerk mit Pfad" '(( RC == 0 )) && [[ $(letzte weg) == "2026-12-15T01:40:00+01:00${TB}weg${TB}-${TB}-${TB}fehlt: $T/bin/weg" ]]'
pruefe "fehlt: übrige Programme gemessen, keine Handlungszeile" '[[ $(letzte frei | cut -f1,5) == "2026-12-15T01:40:00+01:00${TB}unverändert" && $(handlung) == $vorher ]]'
pruefe "fehlt: Zusammenfassung zählt es" '[[ $A == *"1 fehlt"* ]]'
# wieder da, unverändert: Vergleich mit der letzten Zeile mit Prüfsumme, kein Fehlalarm
mv $T/weg.bak $T/bin/weg
lauf 2026-12-16T01:40:00+01:00
pruefe "wieder da und gleich: „unverändert“, keine Handlungszeile" '[[ $(letzte weg | cut -f5) == unverändert && $(handlung) == $vorher ]]'

# 8. hängendes Programm: Frist, Version „?“, kein Fehlalarm bei gleicher Datei
print -rl -- "#!/bin/sh" "sleep 30" > $T/bin/haengt; chmod +x $T/bin/haengt
print -r -- "haengt|$T/bin/haengt|flag:--version|$ORT" >> $T/liste
lauf 2026-12-17T01:40:00+01:00
s0=$SECONDS; lauf 2026-12-17T01:41:00+01:00; dauer=$(( SECONDS - s0 ))
pruefe "hängendes Programm: nach der Frist weiter, keine Handlungszeile" '(( RC == 0 && dauer < 15 )) && [[ $(letzte haengt | cut -f5) == unverändert && $(handlung) == $vorher ]]'

# 9. Datei nicht beschreibbar → Rückgabe 1 mit Meldung, kein Absturz
mkdir -p $T/zu; chmod 555 $T/zu
A=$(HALO_WERKZEUG_STAND=$T/zu/x.tsv zsh $HIER/werkzeug-stand.zsh 2>&1); RC=$?
chmod 755 $T/zu
pruefe "nicht beschreibbar: Rückgabe 1, Meldung, nichts angelegt" '(( RC == 1 )) && [[ $A == *"nicht beschreibbar"* && ! -e $T/zu/x.tsv ]]'

# 10. Gegenprobe zum Vertrag: ein Schreiber mit Klammern/Prüfsumme im Vermerk würde gegen den Vertrag verstoßen
pruefe "Gegenprobe: Vertragsprüfung schlägt bei Klammern und Prüfsumme im Vermerk an" 'v="Berechtigung neu freigeben: frei 1.0 (arm64) -> 1.1 deadbeefcafe, Ort"; ! { [[ $v != *[\(\)]* ]] && ! print -r -- $v | grep -qE "[0-9A-Fa-f]{7,}"; }'

# 11. Nachtlauf-Abschluss: ruft die Messung in beiden Enden auf, ein Fehler bricht nicht ab, Ausgabe nur ins Protokoll
pruefe "Nachtlauf: werkzeug_abschluss am Ende und im Weg „übersprungen“" '[[ $(grep -c "^ *werkzeug_abschluss$" $HIER/nachtlauf.sh) == 2 ]]'
eval "$(sed -n "/^werkzeug_abschluss() {/,/^}/p" $HIER/nachtlauf.sh)"
LOG=$T/nacht.log; log() { print -r -- "$*" >> $LOG }
REPO=$T/repo; mkdir -p $REPO/tests
print -rl -- 'print kaputt; print zweite Zeile; exit 3' > $REPO/tests/werkzeug-stand.zsh
werkzeug_abschluss > $T/aus 2>&1; RC=$?
pruefe "Nachtlauf: Fehler des Skripts → Rückgabe 0, eine Protokollzeile, nichts auf dem Bildschirm" '(( RC == 0 )) && [[ $(<$LOG) == "kaputt | zweite Zeile" && ! -s $T/aus ]]'
rm -f $REPO/tests/werkzeug-stand.zsh; : > $LOG
werkzeug_abschluss; RC=$?
pruefe "Nachtlauf: Skript fehlt → Rückgabe 0, Vermerk im Protokoll" '(( RC == 0 )) && grep -q "Werkzeug-Stand: .* fehlt" $LOG'

pruefe "echte Datei ~/halo-nacht/werkzeug-stand.tsv unverändert" '[[ "$([[ -e $ECHT ]] && shasum -a 256 $ECHT)" == "$ECHT_VORHER" ]]'
(( FEHLER )) && exit 1
exit 0
