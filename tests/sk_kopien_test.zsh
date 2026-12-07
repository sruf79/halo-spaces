# Prüfung der Kopierliste (tests/sk-paare.zsh) und der Meldung veralteter Kopien (sk_kopien_melden) ohne Claude,
# ohne Netz, im Wegwerf-Ordner; an_neon ist eine Attrappe.
# Aufruf: zsh tests/sk_kopien_test.zsh   → je Fall eine Zeile OK/FEHLER, Exitcode 1 bei einem Fehler
emulate -L zsh
HIER=${0:A:h}
T=$(mktemp -d) || exit 1
trap 'rm -rf $T' EXIT
FEHLER=0
ok() { print "OK      $1" }
fehler() { print "FEHLER  $1${2:+ – $2}"; FEHLER=1 }
pruefe() { local n=$1; shift; if (eval "$@") >/dev/null 2>&1; then ok $n; else fehler $n; fi }
source $HIER/sk-paare.zsh
an_neon() { print -r -- "$1" >> $T/meldungen }
# Repo-Stand und Kopie mit denselben Dateien
mkdir -p $T/repo $T/kopie
for q z in $SK_PAARE; do print -r -- "stand-$q" > $T/repo/$q; cp $T/repo/$q $T/kopie/$z; done
meldungen() { [[ -f $T/meldungen ]] && cat $T/meldungen; }

pruefe "Liste: ci-waechter.sh und ci-wiederholen.sh stehen drin" '[[ ${SK_PAARE[(r)ci-waechter.sh]} == ci-waechter.sh && ${SK_PAARE[(r)ci-wiederholen.sh]} == ci-wiederholen.sh && ${SK_PAARE[(r)ci-runde.zsh]} == ci-runde.zsh ]]'
pruefe "Liste: jede Quelle liegt im Repo tests/" 'for q z in $SK_PAARE; do [[ -f $HIER/$q ]] || exit 1; done'
pruefe "Liste: Zielnamen ohne Dopplung" 'z=(); for q n in $SK_PAARE; do z+=($n); done; [[ ${#z} -eq ${#${(u)z}} ]]'

sk_kopien_melden $T/repo $T/kopie
pruefe "aktuell: keine Meldung" '[[ -z "$(meldungen)" ]]'

print -r -- "alt" > $T/kopie/ci-waechter.sh
sk_kopien_melden $T/repo $T/kopie; rc=$?
pruefe "veraltet: Meldung mit Dateiname" 'meldungen | grep -q "ci-waechter.sh"'
pruefe "veraltet: nur die veraltete Datei genannt" '! meldungen | grep -q "ci-runde.zsh"'
pruefe "veraltet: Rückgabe 0" '(( rc == 0 ))'

cp $T/repo/ci-waechter.sh $T/kopie/ci-waechter.sh; rm -f $T/meldungen $T/kopie/ci-runde.zsh
sk_kopien_melden $T/repo $T/kopie
pruefe "fehlende Kopie: Meldung mit Dateiname" 'meldungen | grep -q "ci-runde.zsh"'

rm -f $T/meldungen; rm -rf $T/kopie
sk_kopien_melden $T/repo $T/kopie; rc=$?
pruefe "Zielordner fehlt: Meldung, kein Abbruch" 'meldungen | grep -q "ci-runde.zsh" && (( rc == 0 ))'

# Gegenprobe: wäre die Kopie der Liste alt (ohne ci-waechter.sh), träfe die Prüfung rot
SK_PAARE_ECHT=($SK_PAARE); SK_PAARE=(${SK_PAARE:#ci-waechter.sh})
pruefe "alter Stand rot: Liste ohne ci-waechter.sh wird erkannt" '! [[ ${SK_PAARE[(r)ci-waechter.sh]} == ci-waechter.sh ]]'
SK_PAARE=($SK_PAARE_ECHT)
pruefe "Nachtlauf ruft die Prüfung am Ende auf" 'grep -q "^kopien_abschluss$" $HIER/nachtlauf.sh && grep -q "sk-paare.zsh" $HIER/mac-mini-setup.sh'
(( FEHLER )) && exit 1
exit 0
