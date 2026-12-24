# Prüfung „ausgelassen“ in tests/abnahme-je-lauf.zsh (Maintainer 24.12.2026, Ausfall: „Die Abnahme prüft einen ausgelassenen
# Eintrag erst wieder, wenn sein Text am Board geändert ist oder am nächsten Tag, und meldet den Grund einmal dem director.“)
# ohne Claude, ohne Netz, im Wegwerf-Ordner: Board-, Claude- und Meldeweg-Attrappen, Mac „frei“.
# Aufruf: zsh tests/abnahme_ausgelassen_test.zsh   → je Fall eine Zeile OK/FEHLER, Exitcode 1 bei einem Fehler
emulate -L zsh
HIER=${0:A:h}
T=$(mktemp -d) || exit 1
trap 'rm -rf $T' EXIT
FEHLER=0
pruefe() { if eval "$2" >/dev/null 2>&1; then print "OK      $1"; else print "FEHLER  $1"; FEHLER=1; fi }

export GIT_AUTHOR_NAME=t GIT_AUTHOR_EMAIL=t@t GIT_COMMITTER_NAME=t GIT_COMMITTER_EMAIL=t@t
mkdir -p $T/repo $T/nacht
( cd $T/repo && git init -q && git commit -q --allow-empty -m a && print x > f && git add f && git commit -q -m c1 ) \
  || { print "FEHLER  Wegwerf-Repo nicht anlegbar"; exit 1 }
C1=$(git -C $T/repo rev-parse --short HEAD)
board() {   # <Zusatz am Text von A>: Board mit zwei Kandidaten A und B
  python3 -I - $T/board.json $C1 "$1" <<'PY'
import json, sys
f, c1, zusatz = sys.argv[1:]
z = "committet %s, zur Abnahme" % c1
def it(i, b): return {"id": i, "title": "Mail: " + i, "status": "Wartet auf Prüfung", "body": b}
json.dump({"items": [it("PVTI_A", z + zusatz), it("PVTI_B", z)]}, open(f, "w"))
PY
}
print -r -- '#!/bin/zsh
if [[ $1 == export ]]; then cat '$T'/board.json; else print -r -- "$*" >> '$T'/board.log; fi' > $T/board.zsh
# Claude-Attrappe: zählt Aufrufe, schreibt für jede geprüfte id die Zeile aus $T/urteil-<id> (Standard „ausgelassen“)
print -r -- '#!/bin/zsh
p=${@[-1]}; print x >> '$T'/claude.n
e=$(print -r -- $p | sed -n "s/^Ergebnisdatei: //p")
for id in $(print -r -- $p | sed -n "s/^- \(PVTI_[A-Z]*\) |.*/\1/p"); do
  u=$(cat '$T'/urteil-$id 2>/dev/null); print -r -- "${u:-ausgelassen}	$id	Board-Hash d6978aff falsch, bitte berichtigen" >> $e
done' > $T/claude.zsh
print -r -- '#!/bin/zsh
[[ -e '$T'/melden-geht-nicht ]] && exit 1
print -r -- "$1" >> '$T'/gemeldet.txt' > $T/melden.zsh
chmod +x $T/claude.zsh $T/melden.zsh
print abgenommen > $T/urteil-PVTI_B
export HALO_REPO=$T/repo HALO_ABJ_BOARD="zsh $T/board.zsh" HALO_ABJ_NACHT=$T/nacht HALO_ABJ_BERICHTE=$T/b \
  HALO_ABJ_GRUEN=$(git -C $T/repo rev-parse HEAD) HALO_ABJ_KONTINGENT="Woche 10 % · 5 Stunden 10 %" \
  HALO_ABJ_MAC=frei HALO_ABJ_CLAUDE="zsh $T/claude.zsh" HALO_ABJ_WT=$T/wt HALO_ABJ_FRAGEN=$T/fragen.md HALO_ABJ_REST=$T/rest.md \
  HALO_ABJ_MELDEN="zsh $T/melden.zsh" HALO_ABJ_HEUTE=2026-12-24 HALO_ABJ_FV=true
n() { if [[ -r $1 ]]; then grep -c "${2:-.}" $1; else print 0; fi }
lauf() { zsh $HIER/abnahme-je-lauf.zsh --frei 10 2>&1 </dev/null }

board ""
S=$(lauf)
pruefe "1. Lauf: A ausgelassen, B abgenommen" '[[ $S == *"abgenommen 1,"*"ausgelassen 1,"* ]]'
pruefe "1. Lauf: A gemerkt (Datum, Text-Hash, gemeldet)" 'grep -q "^PVTI_A	2026-12-24	[0-9a-f]\{12\}	1	" $T/nacht/abnahme-ausgelassen.txt'
pruefe "1. Lauf: genau eine Meldung an den director, mit Grund" '[[ $(n $T/gemeldet.txt) == 1 ]] && grep -q "^INFO \[abnahme\].*PVTI_A ausgelassen: Board-Hash d6978aff falsch" $T/gemeldet.txt'
pruefe "Gegenprobe: B (abgenommen) nicht gemerkt" '! grep -q PVTI_B $T/nacht/abnahme-ausgelassen.txt'

# B ist abgenommen (nicht mehr Kandidat): das Board zeigt jetzt nur noch A mit unverändertem Text
print -r -- "" > $T/urteil-PVTI_B
python3 -I -c 'import json,sys; d=json.load(open(sys.argv[1])); d["items"][1]["status"]="Done"; json.dump(d,open(sys.argv[1],"w"))' $T/board.json
S=$(lauf)
pruefe "2. Lauf gleicher Tag, Text unverändert: keine Abnahme, A zurückgestellt" '[[ $S == *"keine Design-Einträge zur Abnahme"*"1 heute ausgelassen und zurückgestellt"* ]]'
pruefe "2. Lauf: Claude nicht gestartet" '[[ $(n $T/claude.n) == 1 ]]'
pruefe "2. Lauf: keine zweite Meldung" '[[ $(n $T/gemeldet.txt) == 1 ]]'

board $'\n\nKorrektur: committet '$C1' (Hash berichtigt)'
python3 -I -c 'import json,sys; d=json.load(open(sys.argv[1])); d["items"][1]["status"]="Done"; json.dump(d,open(sys.argv[1],"w"))' $T/board.json
S=$(lauf)
pruefe "3. Lauf: Text am Board geändert → A wird wieder geprüft" '[[ $(n $T/claude.n) == 2 && $S == *"ausgelassen 1,"* ]]'
pruefe "3. Lauf: neue Auslassung, eine neue Meldung (zusammen zwei)" '[[ $(n $T/gemeldet.txt) == 2 ]]'
pruefe "3. Lauf: Merkzeile ersetzt, nicht verdoppelt" '[[ $(n $T/nacht/abnahme-ausgelassen.txt PVTI_A) == 1 ]]'

S=$(HALO_ABJ_HEUTE=2026-12-25 lauf)
pruefe "nächster Tag, Text unverändert: A wird wieder geprüft" '[[ $(n $T/claude.n) == 3 ]]'
pruefe "nächster Tag: Merkdatei trägt nur noch den neuen Tag" '[[ $(n $T/nacht/abnahme-ausgelassen.txt 2026-12-24) == 0 && $(n $T/nacht/abnahme-ausgelassen.txt 2026-12-25) == 1 ]]'

# Meldeweg scheitert: nicht als gemeldet vermerkt, der nächste Lauf holt die Meldung genau einmal nach
: > $T/melden-geht-nicht
S=$(HALO_ABJ_HEUTE=2026-12-26 lauf)
pruefe "Meldeweg scheitert: Merkzeile mit gemeldet 0" 'grep -q "^PVTI_A	2026-12-26	[0-9a-f]*	0	" $T/nacht/abnahme-ausgelassen.txt'
rm $T/melden-geht-nicht; k=$(n $T/gemeldet.txt)
S=$(HALO_ABJ_HEUTE=2026-12-26 lauf)
pruefe "Meldeweg wieder da: Meldung nachgeholt (genau eine), Claude nicht erneut" '[[ $(n $T/gemeldet.txt) == $(( k + 1 )) && $(n $T/claude.n) == 4 ]]'
S=$(HALO_ABJ_HEUTE=2026-12-26 lauf)
pruefe "Gegenprobe: danach keine weitere Meldung" '[[ $(n $T/gemeldet.txt) == $(( k + 1 )) ]]'

P=$(HALO_ABJ_HEUTE=2026-12-26 zsh $HIER/abnahme-je-lauf.zsh --probe 2>&1 </dev/null)
pruefe "Probe: zurückgestellter Eintrag wird nicht als Kandidat gezeigt" '[[ $P != *"würde prüfen: PVTI_A"* ]]'
exit $FEHLER
