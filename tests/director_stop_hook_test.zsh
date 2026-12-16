#!/bin/zsh
# Stop-Hook des directors (Maintainer 15.12.2026): mac-remote-control.sh schreibt .claude/settings.json des directors bei
# jedem Start neu; der Hook muss in der Vorlage stehen, sonst überschreibt der nächste Start einen von Hand eingetragenen
# Eintrag (15.12.2026 18:10 passiert). Gegenprobe: die Prüfung erkennt eine Vorlage ohne Hook.
emulate -L zsh
HIER=${0:A:h}; ok=0; fehler=0
pruefe() { if eval "$2"; then print "OK      $1"; ok=$((ok+1)); else print "FEHLER  $1"; fehler=$((fehler+1)); fi }
vorlage() {   # JSON der Director-Vorlage, Variablen ersetzt
  python3 -I - "$1" <<'PY'
import re, sys, json
t = open(sys.argv[1], encoding="utf-8").read()
a = t.index("director_ordner() {")
b = t.index("settings.json.neu <<TEXT", a)
c = t.index("\n{\n", b)
d = t.index("\nTEXT\n", c)
s = t[c+1:d].replace("$HOME", "/h").replace("$r", "/r").replace("$a", "/a").replace("$d", "/d")
print(json.dumps(json.loads(s)))
PY
}
J=$(vorlage $HIER/mac-remote-control.sh)
pruefe "Vorlage des directors ist gültiges JSON" '[[ -n $J ]]'
pruefe "Vorlage enthält den Stop-Hook vorschlag-pruefung.py" 'print -r -- $J | python3 -I -c "import sys,json;d=json.load(sys.stdin);c=d[\"hooks\"][\"Stop\"][0][\"hooks\"][0][\"command\"];sys.exit(0 if c==\"python3 -I /h/halo-director/werkzeuge/vorschlag-pruefung.py\" else 1)"'
T=$(mktemp -d); sed 's/"hooks": {"Stop".*//' $HIER/mac-remote-control.sh > $T/ohne.sh
J2=$(vorlage $T/ohne.sh 2>/dev/null)
pruefe "Gegenprobe: ohne Hook in der Vorlage erkennt die Prüfung den Fehler" '! { print -r -- $J2 | python3 -I -c "import sys,json;json.load(sys.stdin)[\"hooks\"]" 2>/dev/null; }'
rm -rf $T
print "Ergebnis: $ok OK, $fehler FEHLER"; (( fehler == 0 ))
