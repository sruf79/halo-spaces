# Prüfung von mac_testet (tests/lauf-hilfen.zsh) und seiner Stelle in tests/lauf.sh, ohne Netz, Claude und Thunderbird
# (Maintainer 22.12.2026: „Die Schleife beginnt eine Bau-Runde erst, wenn auf dem Mac kein Testlauf läuft oder ansteht.“).
# Attrappen: mac_belegt (Funktion), gh im Suchpfad.
# Aufruf: zsh tests/lauf_bau_wartet_test.zsh   → je Fall eine Zeile OK/FEHLER, Exitcode 1 bei einem Fehler
emulate -L zsh
HIER=${0:A:h}
T=$(mktemp -d) || exit 1
trap 'rm -rf $T' EXIT
FEHLER=0
ok() { print "OK      $1" }
fehler() { print "FEHLER  $1"; FEHLER=1 }
LOG=$T/log REPO=$T
source $HIER/lauf-hilfen.zsh
MB=1; mac_belegt() { (( MB == 0 )) && { print "CI-Lauf auf dem GitHub-Runner"; return 0 }; return 1 }
N=$T/nacht W=$N/lauf-gruppen-warten.tsv; mkdir -p $N $T/bin
cat > $T/bin/gh <<EOF
#!/bin/zsh
print -r -- "\$(cat $T/gh-aus 2>/dev/null)"; exit \$(cat $T/gh-rc 2>/dev/null || print 0)
EOF
chmod +x $T/bin/gh; PATH=$T/bin:$PATH
gh_setzen() { print -rn -- "$1" > $T/gh-aus; print $2 > $T/gh-rc }
fall() {   # <Name> <erwartet 0|1> [<Muster im Grund>]
  local g rc
  g=$(mac_testet $N $W); rc=$?
  if [[ $rc == $2 && ( -z $3 || $g == *$3* ) ]]; then ok "$1"; else fehler "$1 (Rückgabe $rc, Grund „$g“)"; fi
}
gh_setzen "" 0
fall "alles frei: Bau-Runde darf beginnen" 1
MB=0; fall "Mac belegt (CI auf dem Runner): wartet" 0 Runner; MB=1
print "pruef/gruppe-x	k	3	2026-12-22" > $W; fall "Gruppe in der Warteschlange: wartet" 0 "wartet auf den Mac"; : > $W
print -r -- "--pruefen abc	-	alt	2026-12-22" > $W; fall "Testrunde angekündigt: wartet" 0 "--pruefen"; : > $W
print "$$ x" > $N/gruppe.lock; fall "gruppe.lock lebt: wartet" 0 unterwegs; rm $N/gruppe.lock
print z > $N/lauf-gnm-2026-12-22-5.zeile; fall "gestarteter gnm-Lauf ohne Ergebnis: wartet" 0 unterwegs
: > $N/lauf-gnm-2026-12-22-5.rc.gelesen; fall "gnm-Lauf mit gelesenem Ergebnis: frei" 1
gh_setzen "51045186746 queued" 0; fall "CI-Lauf auf main wartet bei GitHub: wartet" 0 51045186746
gh_setzen "" 1; fall "GitHub nicht lesbar: wartet" 0 "nicht lesbar"
gh_setzen "" 0
# Stelle in lauf.sh: bau_wartet vor der Gruppenwahl (sonst wären die Einträge für den Tag verbraucht)
a=$(grep -n 'elif bau_wartet; then' $HIER/lauf.sh | cut -d: -f1); b=$(grep -n 'gruppe_waehlen; then' $HIER/lauf.sh | cut -d: -f1)
[[ -n $a && -n $b ]] && (( a < b )) && ok "lauf.sh: bau_wartet vor gruppe_waehlen" || fehler "lauf.sh: bau_wartet fehlt oder steht nach gruppe_waehlen"
grep -q 'BAU_GRUND=$(mac_testet $NACHT $WARTESCHLANGE)' $HIER/lauf.sh && ok "lauf.sh: bau_wartet fragt mac_testet" || fehler "lauf.sh: bau_wartet fragt mac_testet nicht"
exit $FEHLER
