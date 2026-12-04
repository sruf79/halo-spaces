# Prüfung der automatischen CI-Wiederholung (tests/ci-wiederholen.sh) ohne Claude, ohne Thunderbird, ohne Netz,
# im Wegwerf-Ordner (gh durch eine Attrappe ersetzt).
# Aufruf: zsh tests/ci_wiederholen_test.zsh   → je Fall eine Zeile OK/FEHLER, Exitcode 1 bei einem Fehler
emulate -L zsh
setopt extendedglob
HIER=${0:A:h}
T=$(mktemp -d) || exit 1
trap 'rm -rf $T' EXIT
FEHLER=0 N=0
ok() { print "OK      $1"; N=$((N + 1)) }
fehler() { print "FEHLER  $1${2:+ – $2}"; FEHLER=1; N=$((N + 1)) }
pruefe() { # <Name> <Befehl …>: Erfolg = Exitcode 0
  local n=$1; shift
  if eval "$@" >/dev/null 2>&1; then ok $n; else fehler $n; fi
}

# --- Attrappe für gh: liest Läufe, Jobs und Protokolle aus $T/gh, merkt sich Wiederholungen in $T/aufrufe ---
mkdir -p $T/gh $T/nacht $T/aufgaben
cat > $T/gh-attrappe <<'E'
#!/bin/zsh
D=$GH_DATEN
if [[ $1 == run && $2 == list ]]; then cat $D/liste; exit 0; fi
if [[ $1 == run && $2 == rerun ]]; then print -r -- "$*" >> $D/../aufrufe; exit $(<$D/rerun-rc); fi
if [[ $1 == run && $2 == view ]]; then
  id=$3 att= art=
  while (( $# )); do
    case $1 in --attempt) shift; att=$1 ;; --log-failed) art=log ;; --log) art=voll ;; --json) shift; art=json; feld=$1 ;; esac
    shift
  done
  [[ -z $att ]] && att=$(<$D/versuch-$id)
  if [[ $art == log ]]; then cat $D/log-$id-$att 2>/dev/null; exit 0; fi
  if [[ $art == voll ]]; then cat $D/voll-$id-$att 2>/dev/null; exit 0; fi
  [[ $feld == databaseId* ]] && { grep "^$id " $D/liste; exit 0 }
  jq --argjson a $att '. + {attempt: $a}' $D/jobs-$id-$att; exit 0
fi
exit 1
E
chmod +x $T/gh-attrappe
export GH_WDH_BEFEHL=$T/gh-attrappe GH_DATEN=$T/gh
export HALO_REPO=$T/kein-repo   # ohne Repo zählt jeder Lauf wie bisher (Fälle 16–19 setzen ein Wegwerf-Repo)
export HALO_NACHT_DIR=$T/nacht HALO_WAECHTER_LOG=$T/aufgaben/ci-waechter.log HALO_WAECHTER_STAND=$T/aufgaben/ci-waechter.stand
FLOG=$T/nacht/flackern.log FSTAND=$T/nacht/flackern.stand
print 0 > $T/gh/rerun-rc

JETZT_ISO=2026-11-18T15:00+01:00
BEGINN=$(python3 -I -c 'import sys, datetime; print(int(datetime.datetime.fromisoformat(sys.argv[1]).timestamp()) - 1800)' $JETZT_ISO)
# lauf <ID> <status> <conclusion> <Ereignis> <Versuch> <Zweig> [<Minuten vor jetzt>]: Zeile für „gh run list“
lauf() { print -r -- "$1 $2 $3 $(( BEGINN + 1800 - ${7:-30} * 60 )) ${SHA:-sha$1} $4 $5 $6"; print $5 > $T/gh/versuch-$1 }
# jobs <ID> <Versuch> <Job>=<Ergebnis>[:<roter Schritt>] … [teil]
jobs() {
  local id=$1 att=$2 x teil=skipped j=(); shift 2
  for x in "$@"; do
    [[ $x == teil ]] && { teil=success; continue }
    local name=${x%%=*} rest=${x#*=}
    j+=("$(jq -n --arg n $name --arg c ${rest%%:*} --arg s "${${rest#*:}:#$rest}" '{name: $n, conclusion: $c, steps: (if $s != "" then [{name: $s, conclusion: "failure"}] else [] end)}')")
  done
  print -rl -- $j | jq -s --arg t $teil '{jobs: ([{name: "changes", conclusion: "success", steps: [{name: "Nur Teil der Prüfungen", conclusion: $t}]}] + .)}' > $T/gh/jobs-$id-$att
}
# protokoll <ID> <Versuch> <Job> <Prüfung> <Text> …  (je drei Angaben eine FEHLER-Zeile)
protokoll() {
  local id=$1 att=$2; shift 2; : > $T/gh/log-$id-$att
  while (( $# >= 3 )); do print -r -- "$1	Test	2026-11-18T13:00:00.0000000Z FEHLER  $2 – $3" >> $T/gh/log-$id-$att; shift 3; done
}
los() { HALO_JETZT=${JETZT:-$JETZT_ISO} HALO_PUSH_TROCKEN=1 zsh $HIER/ci-wiederholen.sh "$@" 2>$T/err >$T/out }
neu() { rm -f $FLOG $FSTAND $T/nacht/flackern-job.stand $T/gh/voll-*(N) $T/aufrufe $T/aufgaben/*(N) $T/gh/liste $T/gh/jobs-*(N) $T/gh/log-*(N) $T/nacht/*.lock(N); print 0 > $T/gh/rerun-rc; JETZT= }
wdh() { [[ -r $T/aufrufe ]] && wc -l < $T/aufrufe | tr -d ' ' || print 0 }
P="Today-Pane: Ein-/Ausblenden flüssig (kein Sprung)"

# 1. Linux rot auf einem Prüfzweig, erster Versuch: einmal wiederholen, Prüfung mit Messwert im Protokoll
neu
lauf 100 completed failure push 1 pruef/a > $T/gh/liste
jobs 100 1 "linux (esr)=failure:Test" "linux (beta)=success" "mac=skipped"
protokoll 100 1 "linux (esr)" $P "{'ein schmal': {'steps': 12, 'maxJump': 149, 'maxFrameMs': 77}}"
los
pruefe "Linux rot, erster Versuch: genau eine Wiederholung mit --failed" '[[ $(wdh) == 1 ]] && grep -q "run rerun 100 .*--failed" $T/aufrufe'
pruefe "Protokoll: Zeile „rot“ mit Lauf, Versuch, Zweig, Plattform, Prüfung und Messwert" \
  'awk -F"\t" -v p="$P" '"'"'$2 == "rot" && $3 == 100 && $4 == 1 && $5 == "pruef/a" && $7 == "linux (esr)" && $8 == p && $9 ~ /maxFrameMs.: 77/ { t = 1 } END { exit !t }'"'"' $FLOG'
pruefe "Protokoll: Zeile „wiederholt“, Stand „wiederholt“" 'grep -q "	wiederholt	100	2	" $FLOG && grep -qx "100 wiederholt" $FSTAND'
# 2. Wiederholung läuft noch: nichts Neues
lauf 100 in_progress - push 2 pruef/a > $T/gh/liste
los
pruefe "Wiederholung läuft: keine zweite Wiederholung, keine neue Zeile" '[[ $(wdh) == 1 ]] && [[ $(wc -l < $FLOG | tr -d " ") == 2 ]]'
# 3. Wiederholung grün: geflackert
lauf 100 completed success push 2 pruef/a > $T/gh/liste
jobs 100 2 "linux (esr)=success" "linux (beta)=success" "mac=skipped"
los
pruefe "Wiederholung grün: Zeile „flackert“ mit Prüfung und Plattform, Stand „fertig“" \
  'awk -F"\t" -v p="$P" '"'"'$2 == "flackert" && $3 == 100 && $7 == "linux (esr)" && $8 == p { t = 1 } END { exit !t }'"'"' $FLOG && grep -qx "100 fertig" $FSTAND'
pruefe "Prüfzweig: keine Zeile im Protokoll des CI-Wächters" '[[ ! -s $T/aufgaben/ci-waechter.log ]]'
los
pruefe "fertiger Lauf: kein weiterer Durchgang ändert etwas" '[[ $(wdh) == 1 ]] && [[ $(grep -c "	flackert	" $FLOG) == 1 ]]'

# 4. zweites Rot bleibt rot: keine weitere Wiederholung
neu
lauf 110 completed failure push 1 pruef/b > $T/gh/liste
jobs 110 1 "linux (esr)=failure:Test"; protokoll 110 1 "linux (esr)" $P "erster Messwert" "linux (esr)" "Andere Prüfung" "x"
los
lauf 110 completed failure push 2 pruef/b > $T/gh/liste
jobs 110 2 "linux (esr)=failure:Test"; protokoll 110 2 "linux (esr)" $P "zweiter Messwert"
los; los
pruefe "zweites Rot: „bleibt-rot“ mit dem Messwert der Wiederholung, die andere Prüfung „flackert“" \
  'grep -q "	bleibt-rot	110	2	pruef/b	sha110	linux (esr)	$P	zweiter Messwert" $FLOG && grep -q "	flackert	110	2	.*	Andere Prüfung	" $FLOG'
pruefe "zweites Rot: nur eine Wiederholung, auch nach weiteren Durchgängen" '[[ $(wdh) == 1 ]]'

# 4a. langes Protokoll (grep -q hörte früh auf, die Kette scheiterte mit pipefail): keine erfundene Zeile „Job ohne FEHLER-Zeile“
neu
lauf 115 completed failure push 1 pruef/b2 > $T/gh/liste
jobs 115 1 "linux (esr)=failure:Test"; protokoll 115 1 "linux (esr)" $P "x"
for i in {1..20000}; do print -r -- "linux (esr)	Test	2026-11-18T13:00:00.0000000Z OK      Prüfung $i – {'wert': $i}"; done >> $T/gh/log-115-1
los
pruefe "langes Protokoll: Job mit FEHLER-Zeile bekommt keine Zeile „Job ohne FEHLER-Zeile“" '[[ $(grep -c "	rot	115	" $FLOG) == 1 ]]'

# 5. schon von Hand wiederholt (Versuch 2) und rot: nicht anfassen
neu
lauf 120 completed failure push 2 pruef/c > $T/gh/liste
jobs 120 2 "linux (esr)=failure:Test"; protokoll 120 2 "linux (esr)" $P "x"
los
pruefe "Versuch 2 schon rot: keine Wiederholung, kein Protokoll" '[[ $(wdh) == 0 ]] && [[ ! -s $FLOG ]]'

# 6. viele rote Prüfungen: echter Fehler, keine Wiederholung
neu
lauf 130 completed failure push 1 pruef/d > $T/gh/liste
jobs 130 1 "linux (esr)=failure:Test"
protokoll 130 1 "linux (esr)" A a "linux (esr)" B b "linux (esr)" C c "linux (esr)" D d "linux (esr)" E e "linux (esr)" F f
los; los
pruefe "6 rote Prüfungen in einem Job: keine Wiederholung, einmal „ausgelassen“" '[[ $(wdh) == 0 ]] && [[ $(grep -c "	ausgelassen	130	" $FLOG) == 1 ]]'
# 6b. Linux geteilt: 3 + 3 rote Prüfungen in den beiden Hälften eines Kanals zählen zusammen (6 > 5), 3 + 2 nicht
neu
lauf 131 completed failure push 1 pruef/d2 > $T/gh/liste
jobs 131 1 "linux (esr, 1/2)=failure:Test" "linux (esr, 2/2)=failure:Test"
protokoll 131 1 "linux (esr, 1/2)" A a "linux (esr, 1/2)" B b "linux (esr, 1/2)" C c "linux (esr, 2/2)" D d "linux (esr, 2/2)" E e "linux (esr, 2/2)" F f
los; los
pruefe "geteilt: 3 + 3 rote Prüfungen in einem Kanal: keine Wiederholung, „ausgelassen“ nennt linux (esr)" '[[ $(wdh) == 0 ]] && grep -q "	ausgelassen	131	.*linux (esr): 6" $FLOG'
neu
lauf 132 completed failure push 1 pruef/d3 > $T/gh/liste
jobs 132 1 "linux (esr, 1/2)=failure:Test" "linux (beta, 2/2)=failure:Test"
protokoll 132 1 "linux (esr, 1/2)" A a "linux (esr, 1/2)" B b "linux (esr, 1/2)" C c "linux (beta, 2/2)" D d "linux (beta, 2/2)" E e "linux (beta, 2/2)" F f
los
pruefe "geteilt: je 3 rote Prüfungen in zwei Kanälen: einmal wiederholen, Jobname mit Hälfte im Protokoll" '[[ $(wdh) == 1 ]] && grep -q "	rot	132	1	pruef/d3	sha132	linux (beta, 2/2)	D	" $FLOG'

# 7. roter Mac-Job: nachts nicht, ab 09:00 schon
neu
lauf 140 completed failure push 1 pruef/e > $T/gh/liste
jobs 140 1 "linux (esr)=success" "mac=failure:Test hell"; protokoll 140 1 "mac" $P "x"
JETZT=2026-11-18T00:45+01:00; BEGINN_ALT=$BEGINN
BEGINN=$(python3 -I -c 'import sys, datetime; print(int(datetime.datetime.fromisoformat(sys.argv[1]).timestamp()) - 1800)' $JETZT)
lauf 140 completed failure push 1 pruef/e > $T/gh/liste
los
pruefe "Mac rot um 00:45: keine Wiederholung, kein Stand (später erneut)" '[[ $(wdh) == 0 ]] && [[ ! -s $FSTAND ]]'
JETZT=2026-11-18T00:20+01:00
los
pruefe "Mac rot um 00:20: keine Wiederholung (Startgrenze 00:00, gemeinsam mit dem Zwischen-Release-Wächter)" '[[ $(wdh) == 0 ]] && [[ ! -s $FSTAND ]]'
JETZT=2026-11-17T23:50+01:00
los
pruefe "Mac rot um 23:50: Wiederholung" '[[ $(wdh) == 1 ]]'
neu
JETZT=2026-11-18T03:00+01:00
lauf 141 completed failure push 1 pruef/e > $T/gh/liste
jobs 141 1 "linux (esr)=failure:Test" "mac=skipped"; protokoll 141 1 "linux (esr)" $P "x"
los
pruefe "nur Linux rot um 03:00: Wiederholung (belegt neon nicht)" '[[ $(wdh) == 1 ]]'
BEGINN=$BEGINN_ALT

# 8. Nachtlauf läuft: rote neon-Jobs bleiben ihm überlassen
neu
lauf 150 completed failure workflow_dispatch 1 main > $T/gh/liste
jobs 150 1 "windows=failure:Test Windows hell"; protokoll 150 1 "windows" "Testkonto: abgelehnte Mail" "Ausnahme: Unexpected alert dialog detected"
print 150 > $T/aufgaben/ci-waechter.stand
print $$ > $T/nacht/lauf.lock
los
pruefe "Nachtlauf läuft, Windows rot: keine Wiederholung" '[[ $(wdh) == 0 ]]'
los --lauf 150
pruefe "--lauf von Hand: Wiederholung trotz Nachtlauf, mit Protokoll" '[[ $(wdh) == 1 ]] && grep -q "	rot	150	1	main	sha150	windows	Testkonto: abgelehnte Mail	" $FLOG'

# 9. main: erst nach dem CI-Wächter; geflackert steht auch in seinem Protokoll
neu
lauf 160 completed failure push 1 main > $T/gh/liste
jobs 160 1 "linux (beta)=failure:Test" "mac=skipped"; protokoll 160 1 "linux (beta)" $P "x"
print 159 > $T/aufgaben/ci-waechter.stand
los
pruefe "main, vom CI-Wächter noch nicht ausgewertet: keine Wiederholung" '[[ $(wdh) == 0 ]] && [[ ! -s $FSTAND ]]'
print 160 > $T/aufgaben/ci-waechter.stand
los
pruefe "main, vom CI-Wächter ausgewertet: Wiederholung" '[[ $(wdh) == 1 ]]'
lauf 160 completed success push 2 main > $T/gh/liste
jobs 160 2 "linux (beta)=success" "mac=success"
los
pruefe "main geflackert: Zeile „flackert:“ im Protokoll des CI-Wächters (Wochenprüfung zählt sie)" \
  'grep -Eq "^[0-9-]+ [0-9:]+   flackert: linux \(beta\): Today-Pane" $T/aufgaben/ci-waechter.log'

# 10. nie: pull_request, Lauf mit Auswahl von Prüfungen, nur windows-github rot, älter als 6 Stunden
neu
{ lauf 170 completed failure pull_request 1 fremd; lauf 171 completed failure workflow_dispatch 1 pruef/f
  lauf 172 completed failure workflow_dispatch 1 pruef/g; lauf 173 completed failure push 1 pruef/h 400 } > $T/gh/liste
jobs 170 1 "linux (esr)=failure:Test"; protokoll 170 1 "linux (esr)" $P "x"
jobs 171 1 "linux (esr)=failure:Test" teil; protokoll 171 1 "linux (esr)" $P "x"
jobs 172 1 "windows-github=failure:Test Windows hell" "windows=success"; protokoll 172 1 "windows-github" $P "x"
jobs 173 1 "linux (esr)=failure:Test"; protokoll 173 1 "linux (esr)" $P "x"
los
pruefe "pull_request, Teil-Lauf, nur windows-github, älter als 6 Stunden: keine Wiederholung" '[[ $(wdh) == 0 ]] && ! grep -q "	rot	" $FLOG 2>/dev/null'

# 11. Job ohne FEHLER-Zeile (Pakete, Start): wiederholen; grün danach heißt geflackert
neu
lauf 180 completed failure push 1 pruef/i > $T/gh/liste
jobs 180 1 "linux (release)=failure:Pakete"; protokoll 180 1
los
pruefe "Job ohne FEHLER-Zeile: Wiederholung, Zeile nennt den roten Schritt" '[[ $(wdh) == 1 ]] && grep -q "	rot	180	1	pruef/i	sha180	linux (release)	(Job ohne FEHLER-Zeile: Pakete)" $FLOG'
lauf 180 completed success push 2 pruef/i > $T/gh/liste
jobs 180 2 "linux (release)=success"
los
pruefe "Job ohne FEHLER-Zeile, danach grün: „flackert“" 'grep -q "	flackert	180	2	.*(Job ohne FEHLER-Zeile: Pakete)" $FLOG'

# 12. Trockenlauf: nichts auslösen, nichts schreiben
neu
lauf 190 completed failure push 1 pruef/j > $T/gh/liste
jobs 190 1 "linux (esr)=failure:Test"; protokoll 190 1 "linux (esr)" $P "x"
los --trocken
pruefe "--trocken: keine Wiederholung, kein Protokoll, kein Stand; zeigt die Prüfung" '[[ $(wdh) == 0 ]] && [[ ! -e $FLOG && ! -e $FSTAND ]] && grep -q "Today-Pane" $T/err'

# 13. gh run rerun scheitert: festhalten, nicht endlos versuchen
neu
lauf 200 completed failure push 1 pruef/k > $T/gh/liste
jobs 200 1 "linux (esr)=failure:Test"; protokoll 200 1 "linux (esr)" $P "x"
print 1 > $T/gh/rerun-rc
los; RC1=$?; los
pruefe "gh run rerun scheitert: Exitcode 1, „ausgelassen“, kein weiterer Versuch" '(( RC1 == 1 )) && [[ $(wdh) == 1 ]] && grep -q "	ausgelassen	200	.*gh run rerun gescheitert" $FLOG'

# 14. dieselbe Prüfung zum zweiten Mal in 7 Tagen nur durch Wiederholung grün: sofort an neon (an_neon), Zeile „zweimal“
neu
print -r -- "2026-11-14 10:00:00	flackert	90	2	pruef/alt	sha90	linux (beta)	$P	in der Wiederholung grün" > $FLOG
print -r -- "2026-11-05 10:00:00	flackert	80	2	pruef/alt	sha80	linux (esr)	Andere Prüfung	in der Wiederholung grün" >> $FLOG
lauf 210 completed failure push 1 pruef/m > $T/gh/liste
jobs 210 1 "linux (esr)=failure:Test"; protokoll 210 1 "linux (esr)" $P "x" "linux (esr)" "Andere Prüfung" "y"
los
lauf 210 completed success push 2 pruef/m > $T/gh/liste
jobs 210 2 "linux (esr)=success"
los
pruefe "zweites Flackern in 7 Tagen: Zeile „zweimal“ mit Prüfung, Meldung an neon mit Lauf, Prüfung und früherem Lauf" \
  'grep -q "	zweimal	210	2	pruef/m	sha210	linux (esr)	$P	" $FLOG && grep -q "^TROCKEN: an_neon \[flackern\] Prüfung zum zweiten Mal in 7 Tagen" $T/out && grep -q "^- linux (esr): $P – vorher nur durch Wiederholung grün: Lauf 90 (2026-11-14 10:00, linux (beta))" $T/out'
pruefe "älter als 7 Tage zählt nicht (Andere Prüfung, 5.11.)" '! grep -q "	zweimal	210	.*Andere Prüfung" $FLOG && ! grep -q "Andere Prüfung" $T/out'
pruefe "zweites Flackern: nicht aufs iPhone, solange neon erreichbar" '! grep -q "TROCKEN: push" $T/out'
# 15. erstes Flackern: keine Meldung
neu
lauf 220 completed failure push 1 pruef/n > $T/gh/liste
jobs 220 1 "linux (esr)=failure:Test"; protokoll 220 1 "linux (esr)" $P "x"
los; lauf 220 completed success push 2 pruef/n > $T/gh/liste; jobs 220 2 "linux (esr)=success"; los
pruefe "erstes Flackern: nur „flackert“, keine Meldung an neon" 'grep -q "	flackert	220	" $FLOG && ! grep -q "zweimal" $FLOG && [[ ! -s $T/out ]]'

# 16.–19. veralteter Stand (21.11.2026): Lauf auf einem Zweig, dem Änderungen von main an Prüfungen oder Code fehlen
G=$T/origin.git; git init -q --bare -b main $G
K=$T/klon; git clone -q $G $K 2>/dev/null
gc() { git -C $K add -A; git -C $K -c user.name=t -c user.email=t@t commit -q -m "$1" }
mkdir -p $K/tests $K/docs; print a > $K/tests/halo_test.py; print a > $K/docs/x.md; gc basis
git -C $K push -q origin main 2>/dev/null
git -C $K switch -q -c pruef/alt-doku; print d > $K/d; gc "Arbeit auf dem Zweig (Doku-Fall)"; SHA_DOKU=$(git -C $K rev-parse --short=7 HEAD)
git -C $K switch -q -c pruef/alt-code main; print z > $K/z; gc "Arbeit auf dem Zweig"; SHA_ALT=$(git -C $K rev-parse --short=7 HEAD)
git -C $K switch -q main; print b >> $K/docs/x.md; gc "nur Doku"; git -C $K push -q origin main 2>/dev/null
# flackern <ID> <Zweig> <Commit>: früheres Flackern derselben Prüfung liegt vor, Lauf rot, Wiederholung grün
flackern() {
  neu
  print -r -- "2026-11-14 10:00:00	flackert	90	2	pruef/alt	sha90	linux (beta)	$P	in der Wiederholung grün" > $FLOG
  SHA=$3 lauf $1 completed failure push 1 $2 > $T/gh/liste
  jobs $1 1 "linux (esr)=failure:Test"; protokoll $1 1 "linux (esr)" $P "x"
  HALO_REPO=$K los
  SHA=$3 lauf $1 completed success push 2 $2 > $T/gh/liste; jobs $1 2 "linux (esr)=success"
  HALO_REPO=$K los
}
flackern 310 pruef/alt-doku $SHA_DOKU
pruefe "hinter main, aber main änderte nur Doku: zählt wie bisher („flackert“, „zweimal“, Meldung an neon)" \
  'grep -q "	flackert	310	" $FLOG && grep -q "	zweimal	310	" $FLOG && grep -q "^TROCKEN: an_neon \[flackern\]" $T/out'
# jetzt ändert main die Prüfungen; der Klon kennt das erst nach dem git fetch des Skripts (origin/main zurückgesetzt)
ALT_MAIN=$(git -C $K rev-parse main)
print fix >> $K/tests/halo_test.py; gc "Fix der Prüfung"; git -C $K push -q origin main 2>/dev/null
git -C $K switch -q -c pruef/frisch main; print y > $K/y; gc "Arbeit auf frischem Zweig"; SHA_FRISCH=$(git -C $K rev-parse --short=7 HEAD)
git -C $K switch -q main; git -C $K reset -q --hard $ALT_MAIN; git -C $K update-ref refs/remotes/origin/main $ALT_MAIN
flackern 300 pruef/alt-code $SHA_ALT
pruefe "veralteter Stand (main änderte die Prüfungen): trotzdem einmal wiederholt" '[[ $(wdh) == 1 ]]'
pruefe "veralteter Stand: Zeile „flackert-alt“ mit Grund, keine Zeile „flackert“ oder „zweimal“ zum Lauf, keine Meldung an neon" \
  'grep -q "	flackert-alt	300	2	pruef/alt-code	$SHA_ALT	linux (esr)	$P	in der Wiederholung grün; zählt nicht: Stand ohne 1 Commit(s) von main" $FLOG && ! grep -q "	flackert	300	" $FLOG && ! grep -q "	zweimal	" $FLOG && [[ ! -s $T/out ]]'
pruefe "veralteter Stand: main in der Arbeitskopie bleibt unberührt (nur origin/main geholt)" \
  '[[ $(git -C $K rev-parse main) == $ALT_MAIN && $(git -C $K rev-parse origin/main) != $ALT_MAIN && -z $(git -C $K status --porcelain) ]]'
flackern 320 pruef/frisch $SHA_FRISCH
pruefe "Zweig enthält main: zählt wie bisher" 'grep -q "	flackert	320	" $FLOG && grep -q "	zweimal	320	" $FLOG'
# ein späteres Flackern auf aktuellem Stand zählt „flackert-alt“ nicht als früheres Flackern
neu
print -r -- "2026-11-17 10:00:00	flackert-alt	95	2	pruef/alt	sha95	linux (beta)	$P	in der Wiederholung grün; zählt nicht: …" > $FLOG
lauf 330 completed failure push 1 pruef/q > $T/gh/liste; jobs 330 1 "linux (esr)=failure:Test"; protokoll 330 1 "linux (esr)" $P "x"
los; lauf 330 completed success push 2 pruef/q > $T/gh/liste; jobs 330 2 "linux (esr)=success"; los
pruefe "„flackert-alt“ zählt nicht als früheres Flackern; ohne Repo bzw. mit unbekanntem Commit zählt der Lauf wie bisher" \
  'grep -q "	flackert	330	" $FLOG && ! grep -q "zweimal" $FLOG && [[ ! -s $T/out ]]'

# langer Messwert mit Umlauten (flackern.log vom 2.12.2026): auf 300 Zeichen gekürzt, nie mitten in einem UTF-8-Zeichen
neu
lauf 340 completed failure push 1 pruef/u > $T/gh/liste; jobs 340 1 "linux (esr)=failure:Test"
protokoll 340 1 "linux (esr)" $P "$(python3 -I -c 'print("a" + "ü" * 400)')"
los
pruefe "langer Messwert mit Umlauten: gültiges UTF-8, genau 300 Zeichen" \
  'python3 -I -c "import sys; z = [l for l in open(sys.argv[1], encoding=\"utf-8\").read().splitlines() if \"\trot\t340\t\" in l]; sys.exit(not (len(z) == 1 and z[0].split(\"\t\")[8] == \"a\" + \"ü\" * 299))" $FLOG'

# 20. Wiederholung im selben Job (halo_test.py --wiederholen, Plan Prüfzeit Nr. 6): Zeilen FLACKERT, REIHENFOLGEABHÄNGIG
# aus dem Protokoll ins flackern.log, zweimal in 7 Tagen an neon; Jobs mit FEHLER-Zeile und Wiederholung im Job nicht neu
voll() { local id=$1; shift; : > $T/gh/voll-$id-1; for z in "$@"; do print -r -- "linux (esr, 2/4)	Test	2026-11-18T13:00:00.0000000Z $z" >> $T/gh/voll-$id-1; done }
neu
lauf 400 completed success push 1 pruef/w > $T/gh/liste; jobs 400 1 "linux (esr, 2/4)=success"
voll 400 "FEHLER  $P – 1001 > 1000" "FLACKERT  $P – in der Wiederholung mit 3 vorangehenden Prüfungen des Bereichs „Today-Pane“ grün (frisches Profil)"
los
pruefe "im Job geflackert: Ereignis flackert (Versuch 1), keine Wiederholung des Laufs" \
  'awk -F"\t" -v p="$P" '"'"'$2 == "flackert" && $3 == 400 && $4 == 1 && $8 == p && $9 ~ /^Wiederholung im Job: / { t = 1 } END { exit !t }'"'"' $FLOG && [[ $(wdh) == 0 ]]'
los
pruefe "im Job geflackert: je Lauf nur einmal eingetragen" '[[ $(grep -c "	flackert	400	" $FLOG) == 1 ]]'
lauf 401 completed success push 1 pruef/w > $T/gh/liste; jobs 401 1 "linux (esr, 2/4)=success"
voll 401 "FLACKERT  $P – in der Wiederholung grün"
los
pruefe "zum zweiten Mal in 7 Tagen im Job geflackert: zweimal" 'grep -q "	zweimal	401	" $FLOG'
neu
lauf 402 completed failure push 1 pruef/w > $T/gh/liste; jobs 402 1 "linux (esr, 2/4)=failure:Test"
protokoll 402 1 "linux (esr, 2/4)" $P "1001 > 1000"
print -r -- "linux (esr, 2/4)	Test	2026-11-18T13:00:00.0000000Z Wiederholung im Job: 1 rote Prüfung(en)" >> $T/gh/log-402-1
voll 402 "FEHLER  $P – 1001 > 1000" "REIHENFOLGEABHÄNGIG  $P – mit 3 vorangehenden Prüfungen des Bereichs „Today-Pane“ wieder rot, allein grün"
los
pruefe "Job mit FEHLER-Zeile nach Wiederholung im Job: keine Wiederholung des Laufs, ausgelassen" \
  '[[ $(wdh) == 0 ]] && grep -q "	ausgelassen	402	.*Wiederholung im Job schon gelaufen" $FLOG && grep -qx "402 fertig" $FSTAND'
pruefe "reihenfolgeabhängig steht als eigenes Ereignis im flackern.log, nicht als flackert" \
  'grep -q "	reihenfolgeabhängig	402	1	" $FLOG && ! grep -q "	flackert	402	" $FLOG'
neu
lauf 403 completed failure push 1 pruef/w > $T/gh/liste; jobs 403 1 "linux (esr, 2/4)=failure:Test" "linux (beta, 1/4)=failure:Pakete"
protokoll 403 1 "linux (esr, 2/4)" $P "1001 > 1000"
print -r -- "linux (esr, 2/4)	Test	2026-11-18T13:00:00.0000000Z Wiederholung im Job: 1 rote Prüfung(en)" >> $T/gh/log-403-1
print '{"jobs":[{"name":"linux (esr, 2/4)","conclusion":"failure","databaseId":71,"steps":[]},{"name":"linux (beta, 1/4)","conclusion":"failure","databaseId":72,"steps":[{"name":"Pakete","conclusion":"failure"}]}]}' > $T/gh/jobs-403-1
los
pruefe "Job ohne FEHLER-Zeile daneben: nur dieser Job wird wiederholt (--job)" '[[ $(wdh) == 1 ]] && grep -q "run rerun 403 .*--job 72" $T/aufrufe'

print "\n$N Prüfungen, $( (( FEHLER )) && print "mit Fehlern" || print "alle OK")"
exit $FEHLER
