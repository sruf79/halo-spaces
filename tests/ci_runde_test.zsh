# Prüfung der CI-Runden des Nachtlaufs (tests/ci-runde.zsh, Eintragen über tests/ci-waechter.sh) ohne
# Claude, ohne Thunderbird, ohne Netz, im Wegwerf-Ordner (gh durch Attrappen ersetzt).
# Aufruf: zsh tests/ci_runde_test.zsh          → je Fall eine Zeile OK/FEHLER, Exitcode 1 bei einem Fehler
#         zsh tests/ci_runde_test.zsh --echt   → zusätzlich nur lesend gegen GitHub: letzte Läufe auf main
#                                                einstufen, Kennzahl und Entscheidung zeigen (kein workflow run,
#                                                kein Board)
emulate -L zsh
setopt extendedglob
ECHT=; [[ $1 == --echt ]] && ECHT=1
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
export LOG=$T/lauf.log HALO_UEBERSPRUNGEN_LOG=$T/uebersprungen.log HALO_NACHT_DIR=$T/nacht HALO_CI_CACHE=$T/cache
mkdir -p $T/nacht
: > $LOG
source $HIER/lauf-hilfen.zsh
source $HIER/ci-runde.zsh

# --- Läufe als Testdaten: lauf <ID> <Stunden vor jetzt, mit „m“ Minuten> <Art> [<Ereignis>] [<Commit>] ---
# Arten: gruen, macrot, linuxrot (mac/windows übersprungen), release (alle Testjobs übersprungen, success),
# gezielt, wgrot (alles grün, nur windows-github rot), laeuft
JETZT_ISO=2026-11-07T03:00+01:00          # 02:00 UTC
export HALO_JETZT=$JETZT_ISO
JETZT=$(ci_jetzt)
START=$(( JETZT - 5400 ))                 # Nachtlauf seit 01:30
lauf() {
  local id=$1 h=$2 art=$3 ev=${4:-push} sha=${5:-sha$1} t s
  [[ $h == *m ]] && s=$(( ${h%m} * 60 )) || s=$(( h * 3600 ))
  t=$(TZ=UTC date -r $(( JETZT - s )) +%Y-%m-%dT%H:%M:%SZ)
  jq -n --argjson id $id --arg t $t --arg art $art --arg ev $ev --arg sha $sha '
    def j($n; $c): {name: $n, conclusion: $c, status: (if $c == "" then "in_progress" else "completed" end), steps: []};
    def testjobs($l; $m; $w): [j("linux (release)"; $l), j("linux (beta)"; $l), j("linux (esr)"; $l), j("mac"; $m), j("windows"; $w)];
    # Linux geteilt (test.yml seit 29.11.2026): je Kanal zwei Hälften, dazu Job teile; $r: Ergebnis von „linux (esr, 2/2)“
    def geteilt($r; $t; $m): [("release", "beta", "esr") as $k | (1, 2) as $n | "linux (\($k), \($n)/2)"
                               | j(.; (if . == "linux (esr, 2/2)" then $r else "success" end))] + [j("teile"; $t), j("mac"; $m), j("windows"; "success")];
    # vier Teile je Kanal (test.yml seit 4.12.2026, Plan Prüfzeit Nr. 7); $r: Ergebnis von „linux (beta, 3/4)“
    def viertel($r; $t; $m): [("release", "beta", "esr") as $k | (1, 2, 3, 4) as $n | "linux (\($k), \($n)/4)"
                               | j(.; (if . == "linux (beta, 3/4)" then $r else "success" end))] + [j("teile"; $t), j("mac"; $m), j("windows"; "success")];
    ({gruen: testjobs("success"; "success"; "success"), macrot: testjobs("success"; "failure"; "success"),
      linuxrot: [j("linux (release)"; "success"), j("linux (beta)"; "failure"), j("linux (esr)"; "success"), j("mac"; "skipped"), j("windows"; "skipped")],
      release: testjobs("skipped"; "skipped"; "skipped"), gezielt: testjobs("skipped"; "success"; "skipped"),
      wgrot: testjobs("success"; "success"; "success"), laeuft: testjobs("success"; ""; ""),
      ohnewin: testjobs("success"; "success"; "skipped"), wingruen: testjobs("skipped"; "skipped"; "success"),
      winrot: testjobs("skipped"; "skipped"; "failure"), winteil: testjobs("skipped"; "skipped"; "success"),
      tgruen: geteilt("success"; "success"; "success"), thalbrot: geteilt("failure"; "skipped"; "skipped"),
      tteilerot: geteilt("success"; "failure"; "success"), tohneteile: geteilt("success"; "success"; "success") | map(select(.name != "teile")),
      vgruen: viertel("success"; "success"; "success"), vrot: viertel("failure"; "skipped"; "skipped"),
      vohne4: viertel("success"; "success"; "success") | map(select(.name | test(", 4/4\\)$") | not))}[$art]) as $tj
    | {databaseId: $id, createdAt: $t, updatedAt: $t, status: (if $art == "laeuft" then "in_progress" else "completed" end),
       conclusion: ({gruen: "success", macrot: "failure", linuxrot: "failure", release: "success", gezielt: "success", wgrot: "success", laeuft: "",
                     ohnewin: "success", wingruen: "success", winrot: "failure", winteil: "success",
                     tgruen: "success", thalbrot: "failure", tteilerot: "failure", tohneteile: "success",
                     vgruen: "success", vrot: "failure", vohne4: "success"}[$art]),
       event: $ev, headSha: $sha, displayTitle: "Lauf \($id) \($art)",
       jobs: ([{name: "changes", conclusion: "success", status: "completed",
                steps: (if ($art | IN("gezielt", "wingruen", "winrot", "winteil")) then [{name: "Gezielter Lauf", conclusion: "success"}] else [{name: "Gezielter Lauf", conclusion: "skipped"}] end)
                       + (if $art == "winteil" then [{name: "Nur Teil der Prüfungen", conclusion: "success"}] else [] end)}]
              + $tj + [j("windows-github"; (if $art == "wgrot" then "failure" else "success" end))])}'
}
daten() { jq -s . > $T/d.json }          # stdin: Läufe → Datei

# 1. heute (vor 3 Stunden) eine grüne Vollrunde
lauf 10 3 gruen | daten
pruefe "heute CI gelaufen: keine Vollrunde starten" '! vollrunde_entscheiden $T/d.json $START'
pruefe "heute CI gelaufen: Tage seit grün 0" '[[ $(ci_tage_seit_gruen $T/d.json | cut -d" " -f2) == 0 ]]'
pruefe "Bericht-Zeile in Wiener Zeit" '[[ $(ci_gruen_zeile $T/d.json) == "Letzte vollständig grüne Runde: 07.11.2026 00:00 (vor 0 Tagen)" ]]'

# 2. gestern, innerhalb von 24 Stunden (vor 23 Stunden), rot – lief aber vollständig
lauf 11 23 macrot | daten
pruefe "gestern (23 h) rot vollständig: keine Vollrunde starten" '! vollrunde_entscheiden $T/d.json $START'

# 3. vor 25 Stunden
lauf 12 25 gruen | daten
pruefe "vor 25 Stunden: Vollrunde starten" 'vollrunde_entscheiden $T/d.json $START'
pruefe "vor 25 Stunden: Tage seit grün 1" '[[ $(ci_tage_seit_gruen $T/d.json | cut -d" " -f2) == 1 ]]'

# 4. nur Release-Commit (success, alle Testjobs übersprungen) – zählt weder als Vollrunde noch als grün
{ lauf 13 2 release; lauf 12 25 gruen } | daten
pruefe "nur Release-Commit: Vollrunde starten" 'vollrunde_entscheiden $T/d.json $START'
pruefe "Release-Commit eingestuft als übersprungen" '[[ $(ci_einstufen $T/d.json | grep "^13 ") == "13 übersprungen"* ]]'
pruefe "Release-Commit zählt nicht als grün (letzte grüne vor 25 h)" '[[ $(ci_tage_seit_gruen $T/d.json | cut -d" " -f2) == 1 ]]'
lauf 13 2 release | daten
pruefe "nur Release-Commit (success) in den Daten: keine grüne Runde" '! ci_tage_seit_gruen $T/d.json'

# 5. nur ein gezielter Lauf
{ lauf 14 2 gezielt workflow_dispatch; lauf 12 25 gruen } | daten
pruefe "nur gezielter Lauf: Vollrunde starten" 'vollrunde_entscheiden $T/d.json $START'
pruefe "gezielter Lauf eingestuft als gezielt" '[[ $(ci_einstufen $T/d.json | grep "^14 ") == "14 gezielt"* ]]'
# der vom Nachtlauf gestartete Lauf (ziel=alle, workflow_dispatch, nicht gezielt) zählt
lauf 15 2 gruen workflow_dispatch | daten
pruefe "ziel=alle von Hand zählt als Vollrunde" '! vollrunde_entscheiden $T/d.json $START'

# 6. rot/grün gemischt: grün vor 3 Tagen, danach rot (mac), Linux rot in der Nacht
{ lauf 20 74 gruen; lauf 21 30 macrot; lauf 22 1 linuxrot } | daten
pruefe "gemischt: Tage seit grün 3" '[[ $(ci_tage_seit_gruen $T/d.json | cut -d" " -f2) == 3 ]]'
pruefe "gemischt: Linux rot (mac/windows übersprungen) ist keine Vollrunde" '! ci_vollrunde_24h $T/d.json'
pruefe "gemischt: rote Läufe der Nacht = nur 22" '[[ $(ci_rote_laeufe $T/d.json $START) == 22 ]]'

# 7. windows-github rot wird übergangen
lauf 30 2 wgrot | daten
pruefe "windows-github rot: Lauf gilt als grün" 'ci_tage_seit_gruen $T/d.json'
pruefe "windows-github rot: kein roter Lauf" '[[ -z $(ci_rote_laeufe $T/d.json $START) ]]'

# 8. Windows nur noch im Windows-Lauf des Nachtlaufs (ziel=windows), nicht bei Push
lauf 40 3 ohnewin push shaW | daten
pruefe "Push ohne Windows-Lauf: keine Vollrunde" '! ci_vollrunde_24h $T/d.json'
pruefe "Push ohne Windows-Lauf: nicht grün" '! ci_tage_seit_gruen $T/d.json'
{ lauf 40 3 ohnewin push shaW; lauf 41 2 wingruen workflow_dispatch shaW } | daten
pruefe "Push + grüner Windows-Lauf zum Commit: Vollrunde" '[[ $(ci_vollrunde_24h $T/d.json) == 40 ]]'
pruefe "Push + grüner Windows-Lauf zum Commit: grün" '[[ $(ci_einstufen $T/d.json | grep "^40 ") == "40 grün"* ]]'
pruefe "Windows-Lauf selbst eingestuft als gezielt" '[[ $(ci_einstufen $T/d.json | grep "^41 ") == "41 gezielt"* ]]'
{ lauf 40 3 ohnewin push shaW; lauf 41 2 wingruen workflow_dispatch shaX } | daten
pruefe "Windows-Lauf zu anderem Commit zählt nicht" '! ci_vollrunde_24h $T/d.json'
{ lauf 40 3 ohnewin push shaW; lauf 41 2 winrot workflow_dispatch shaW } | daten
pruefe "Push + roter Windows-Lauf: keine Vollrunde" '! ci_vollrunde_24h $T/d.json'
{ lauf 40 3 ohnewin push shaW; lauf 41 2 winteil workflow_dispatch shaW } | daten
pruefe "Push + Windows-Lauf nur mit Teil der Prüfungen: keine Vollrunde" '! ci_vollrunde_24h $T/d.json'

# 8c. Linux geteilt (je Kanal „linux (<kanal>, 1/2)“ und „…, 2/2“, Job teile): alle sechs Hälften, teile und mac zählen
lauf 45 3 tgruen | daten
pruefe "geteilt: alle Hälften, teile und mac grün → grün" '[[ $(ci_einstufen $T/d.json | grep "^45 ") == "45 grün"* ]]'
pruefe "geteilt: grüne Runde ist Vollrunde" '[[ $(ci_vollrunde_24h $T/d.json) == 45 ]]'
lauf 46 3 thalbrot | daten
pruefe "geteilt: eine Hälfte rot → rot, keine Vollrunde" '[[ $(ci_einstufen $T/d.json | grep "^46 ") == "46 rot"* ]] && ! ci_vollrunde_24h $T/d.json'
lauf 47 3 tteilerot | daten
pruefe "geteilt: Job teile rot → rot, nicht grün" '[[ $(ci_einstufen $T/d.json | grep "^47 ") == "47 rot"* ]] && ! ci_tage_seit_gruen $T/d.json'
lauf 48 3 tohneteile | daten
pruefe "geteilt: ohne Job teile nicht grün" '! ci_tage_seit_gruen $T/d.json && ! ci_vollrunde_24h $T/d.json'
# 8d. vier Teile je Kanal („linux (<kanal>, 1/4)“ bis „…, 4/4“, Plan Prüfzeit Nr. 7): alle zwölf Teile, teile und mac zählen
lauf 49 3 vgruen | daten
pruefe "vier Teile: alle zwölf, teile und mac grün → grün und Vollrunde" '[[ $(ci_einstufen $T/d.json | grep "^49 ") == "49 grün"* && $(ci_vollrunde_24h $T/d.json) == 49 ]]'
lauf 50 3 vrot | daten
pruefe "vier Teile: ein Teil rot → rot, keine Vollrunde" '[[ $(ci_einstufen $T/d.json | grep "^50 ") == "50 rot"* ]] && ! ci_vollrunde_24h $T/d.json'
lauf 51 3 vohne4 | daten
pruefe "vier Teile: fehlt ein Teil je Kanal, nicht grün" '! ci_tage_seit_gruen $T/d.json && ! ci_vollrunde_24h $T/d.json'

# 9. nach 04:30 nicht neu starten (Grenze in Wiener Zeit)
lauf 12 26 gruen | daten
HALO_JETZT=2026-11-07T04:31+01:00 pruefe "04:31: keine Vollrunde mehr" '! vollrunde_entscheiden $T/d.json $START'
HALO_JETZT=2026-11-07T04:29+01:00 pruefe "04:29: Vollrunde starten" 'vollrunde_entscheiden $T/d.json $START'
HALO_JETZT=2026-11-07T03:31+00:00 pruefe "03:31 UTC = 04:31 Wien: keine Vollrunde" '! vollrunde_entscheiden $T/d.json $START'

# 10. Nachtlauf wartet schon auf seinen Push-Lauf (läuft) → nicht starten; reiner Release-Push zählt nicht
{ lauf 40 0 laeuft; lauf 12 26 gruen } | daten
pruefe "eigener Push-Lauf läuft: keine Vollrunde" '! vollrunde_entscheiden $T/d.json $START'
pruefe "eigener Push-Lauf: Grund nennt den Lauf" '[[ $(vollrunde_entscheiden $T/d.json $START) == *"Lauf 40"* ]]'
{ lauf 41 0 release; lauf 12 26 gruen } | daten
pruefe "eigener Release-Push ohne Tests: Vollrunde starten" 'vollrunde_entscheiden $T/d.json $START'
{ lauf 42 1 linuxrot; lauf 12 26 gruen } | daten
pruefe "eigener Push-Lauf rot (Linux): kein zusätzlicher Dispatch" '! vollrunde_entscheiden $T/d.json $START'

# 11. Lauf-ID des gestarteten Laufs: genau ein Treffer auf dem SHA
TR='[{"databaseId":1,"headSha":"aaa"},{"databaseId":2,"headSha":"bbb"},{"databaseId":3,"headSha":"bbb"}]'
pruefe "Lauf-ID: genau ein Treffer" '[[ $(ci_lauf_aus_treffern $TR aaa) == 1 ]]'
pruefe "Lauf-ID: kein Treffer → 1" 'ci_lauf_aus_treffern $TR ccc; (( $? == 1 ))'
pruefe "Lauf-ID: mehrere Treffer → 2" 'ci_lauf_aus_treffern $TR bbb; (( $? == 2 ))'

# 13. In derselben Nacht repariert? (ci_reparatur; Prüfungszeilen je Lauf im Zwischenspeicher <ID>.pruef)
mkdir -p $HALO_CI_CACHE
pz() { print -rl -- "${@[2,-1]}" > $HALO_CI_CACHE/$1.pruef }   # pz <ID> "<Job>\t<Schritt>\t<OK|FEHLER>\t<Prüfung>" …
TAB=$'\t' P=Kalender:\ Scrollen\ ruckelt
# rep [<frei> <bis-Epoch> <Commit des roten Laufs> <Prüfung> <Job|Schritt …>]; roter Lauf 60 vor 80 Minuten
rep() { ci_reparatur $T/d.json ${3:-sha60} $(( JETZT - 80 * 60 )) ${2:-$JETZT} "${4:-$P}" ${@[5,-1]:-"mac|Test hell"} }
ROT="mac${TAB}Test hell${TAB}FEHLER${TAB}$P" GRUEN="mac${TAB}Test hell${TAB}OK${TAB}$P"
pz 60 $ROT
pruefe "Prüfungszeilen aus gh run view --log" '[[ $(print -r -- "mac${TAB}Test dunkel${TAB}2026-11-07T01:00:00.1Z OK      $P – 3 Bilder
mac${TAB}Test dunkel${TAB}2026-11-07T01:00:01.1Z FEHLER  Mailkopf: Abstand – 4 px
mac${TAB}Test dunkel${TAB}2026-11-07T01:00:02.1Z FEHLER  3 von 400 Prüfungen OK
mac${TAB}Test dunkel${TAB}2026-11-07T01:00:03.1Z KONSOLE  irgendwas" | ci_pruefzeilen) == "mac${TAB}Test dunkel${TAB}OK${TAB}$P"$'"'"'\n'"'"'"mac${TAB}Test dunkel${TAB}FEHLER${TAB}Mailkopf: Abstand" ]]'
# rot → Reparaturcommit → grün: repariert (Lauf 61, Commit sha61)
{ lauf 60 80m macrot; lauf 61 40m gruen } | daten; pz 61 $GRUEN
pruefe "rot → Fix → grün: repariert" '[[ $(rep) == "repariert 61 sha61" ]]'
# rot → derselbe Commit grün (Wiederholung): flackert
{ lauf 60 80m macrot; lauf 62 40m gruen workflow_dispatch sha60 } | daten; pz 62 $GRUEN
pruefe "rot → gleicher Commit grün: flackert" '[[ $(rep) == "flackert 62 sha60" ]]'
# flackert bleibt vermerkt, auch wenn danach ein anderer Commit grün ist
{ lauf 60 80m macrot; lauf 62 40m gruen workflow_dispatch sha60; lauf 61 20m gruen } | daten
pruefe "flackert, danach Fix grün: bleibt flackert" '[[ $(rep) == flackert* ]]'
# rot → Fix → wieder rot
{ lauf 60 80m macrot; lauf 63 40m macrot } | daten; pz 63 $ROT
pruefe "rot → Fix → wieder rot: rot (Eintrag)" '[[ $(rep) == rot ]]'
{ lauf 60 80m macrot; lauf 61 40m gruen; lauf 63 20m macrot } | daten
pruefe "rot → Fix grün → später wieder rot: rot" '[[ $(rep) == rot ]]'
# grüner Lauf von gestern (vor dem roten) bzw. nach dem Ende der Nacht zählt nicht
{ lauf 64 26 gruen; lauf 60 80m macrot } | daten; pz 64 $GRUEN
pruefe "Lauf von gestern grün: zählt nicht" '[[ $(rep) == rot ]]'
{ lauf 60 80m macrot; lauf 61 10m gruen } | daten
pruefe "grün nach dem Ende der Nacht: zählt nicht" '[[ $(rep rot $(( JETZT - 1800 ))) == rot ]]'
# grün nur in einem anderen Job bzw. nur hell, rot war dunkel
{ lauf 60 80m macrot; lauf 65 40m gruen } | daten; pz 65 "linux (release)${TAB}Test${TAB}OK${TAB}$P"
pruefe "anderer Job grün: zählt nicht" '[[ $(rep) == rot ]]'
pruefe "rot dunkel, später nur hell grün: zählt nicht" '[[ $(rep x $JETZT sha60 "$P" "mac|Test dunkel") == rot ]]' 
pz 65 $GRUEN "mac${TAB}Test dunkel${TAB}OK${TAB}$P"
pruefe "rot hell und dunkel, beide grün: repariert" '[[ $(rep x $JETZT sha60 "$P" "mac|Test hell" "mac|Test dunkel") == "repariert 65 sha65" ]]'
pz 65 $GRUEN
pruefe "rot hell und dunkel, nur hell grün: rot" '[[ $(rep x $JETZT sha60 "$P" "mac|Test hell" "mac|Test dunkel") == rot ]]'
# nur ein Teil der Prüfungen repariert
pz 60 $ROT "mac${TAB}Test hell${TAB}FEHLER${TAB}Mailkopf: Abstand"
pz 61 $GRUEN "mac${TAB}Test hell${TAB}FEHLER${TAB}Mailkopf: Abstand"
{ lauf 60 80m macrot; lauf 61 40m macrot } | daten
pruefe "Teil repariert: Kalender repariert" '[[ $(rep) == "repariert 61 sha61" ]]'
pruefe "Teil repariert: Mailkopf bleibt rot" '[[ $(rep x $JETZT sha60 "Mailkopf: Abstand") == rot ]]'
# Fix-Lauf ohne Windows (nachts läuft Windows nur einmal vor dem Release; 14.11.: Mac-Lauf 43555831729 grün, nicht erkannt)
pz 60 $ROT
{ lauf 60 80m macrot; lauf 67 40m ohnewin } | daten; pz 67 $GRUEN
pruefe "rot → Fix → grün ohne Windows-Job: repariert" '[[ $(rep) == "repariert 67 sha67" ]]'
# Lauf, in dem der rote Job nicht lief (nur Linux), ändert nichts
{ lauf 60 80m macrot; lauf 68 40m linuxrot } | daten; pz 68 "linux (beta)${TAB}Test${TAB}FEHLER${TAB}Mailkopf: Abstand"
pruefe "späterer Lauf ohne Mac-Job: bleibt rot" '[[ $(rep) == rot ]]'
# gezielter Lauf grün zählt nicht; abgebrochener Schritt: Job später grün = repariert
{ lauf 60 80m macrot; lauf 66 40m gezielt workflow_dispatch } | daten; pz 66 $GRUEN
pruefe "gezielter Lauf grün: zählt nicht" '[[ $(rep) == rot ]]'
{ lauf 60 80m macrot; lauf 61 40m gruen } | daten
pruefe "abgebrochener Schritt, Job später grün: repariert" '[[ $(rep x $JETZT sha60 "Schritt „Test hell“ abgebrochen") == "repariert 61 sha61" ]]'
# Prüfung danach entfernt (Revert über tests/rot-nebenzweig.sh, Bericht 2026-11-19-rot-regel.md L7): späterer Lauf
# mit grünem Job und anderen Prüfungen im selben Schritt, die rote fehlt → „entfernt“, kein „rot“ (kein Board-Eintrag
# für eine Prüfung, die es auf main nicht mehr gibt)
pz 60 $ROT
{ lauf 60 80m macrot; lauf 69 40m gruen } | daten; pz 69 "mac${TAB}Test hell${TAB}OK${TAB}Mailkopf: Abstand"
pruefe "Prüfung danach entfernt (Job grün, Schritt lief): entfernt" '[[ $(rep) == "entfernt 69 sha69" ]]'
{ lauf 60 80m macrot; lauf 69 40m macrot } | daten
pruefe "Prüfung fehlt, Job rot (Abbruch mittendrin): bleibt rot" '[[ $(rep) == rot ]]'
{ lauf 60 80m macrot; lauf 69 40m gruen } | daten; pz 69 "linux (release)${TAB}Test${TAB}OK${TAB}Mailkopf: Abstand"
pruefe "Prüfung fehlt, Schritt lief nicht (keine Zeilen): bleibt rot" '[[ $(rep) == rot ]]'
pz 69 "mac${TAB}Test hell${TAB}OK${TAB}Mailkopf: Abstand"
{ lauf 60 80m macrot; lauf 69 40m gruen; lauf 63 20m macrot } | daten; pz 63 $ROT
pruefe "entfernt, später wieder da und rot: rot" '[[ $(rep) == rot ]]'
pz 60 $ROT; pz 69 "mac${TAB}Test hell${TAB}OK${TAB}Mailkopf: Abstand"
{ lauf 60 80m macrot; lauf 69 40m gruen } | daten
pruefe "ci-waechter.sh: Zustand „entfernt“ ohne Board-Eintrag (nur Zeile, continue)" '[[ $(sed -n "/zustand == entfernt/,/^    fi/p" $HIER/ci-waechter.sh | grep -cE "bericht_zeile|continue") == 2 ]]'
pruefe "abgebrochener Schritt nie „entfernt“" '[[ $(rep x $JETZT sha60 "Schritt „Test hell“ abgebrochen") == "repariert 69 sha69" ]]'

# --- Geteilte Schritte (30.12.2026): „Test hell“ → „Test hell (Teil k/3)“; altes und neues Schema gehen ---
# Übergang: rot unter dem alten Schrittnamen, später grün in irgendeinem Teil des neuen Standes
pz 60 $ROT
{ lauf 60 80m macrot; lauf 61 40m gruen } | daten; pz 61 "mac${TAB}Test hell (Teil 2/3)${TAB}OK${TAB}$P"
pruefe "Übergang: rot „Test hell“, grün in „Test hell (Teil 2/3)“: repariert" '[[ $(rep) == "repariert 61 sha61" ]]'
pz 60 "mac${TAB}Test hell (Teil 3/3)${TAB}FEHLER${TAB}$P"; pz 61 $GRUEN
pruefe "Übergang: rot in „(Teil 3/3)“, später alter Schrittname grün: repariert" '[[ $(rep x $JETZT sha60 "$P" "mac|Test hell (Teil 3/3)") == "repariert 61 sha61" ]]'
pz 61 "mac${TAB}Test hell (Teil 1/3)${TAB}OK${TAB}$P"
pruefe "Prüfung in anderem Teil grün: repariert" '[[ $(rep x $JETZT sha60 "$P" "mac|Test hell (Teil 3/3)") == "repariert 61 sha61" ]]'
{ lauf 60 80m macrot; lauf 63 40m macrot } | daten; pz 63 "mac${TAB}Test hell (Teil 2/3)${TAB}FEHLER${TAB}$P"
pruefe "Übergang: neuer Teilschritt wieder rot: rot" '[[ $(rep) == rot ]]'
{ lauf 60 80m macrot; lauf 61 40m gruen } | daten; pz 61 "mac${TAB}Test dunkel (Teil 1/3)${TAB}OK${TAB}$P"
pruefe "Übergang: rot hell, nur dunkel (Teil) grün: bleibt rot (hell und dunkel getrennt)" '[[ $(rep) == rot ]]'
pz 61 "mac${TAB}Test hell (Teil 2/3)${TAB}OK${TAB}Mailkopf: Abstand"
pruefe "Übergang: Prüfung fehlt, Job grün, Schritt (Teil) lief: entfernt" '[[ $(rep) == "entfernt 61 sha61" ]]'
pruefe "Übergang: abgebrochener alter Schritt, Job später grün: repariert" '[[ $(rep x $JETZT sha60 "Schritt „Test hell“ abgebrochen") == "repariert 61 sha61" ]]'
# abgebrochener Schritt: derselbe Schritt (Teil) rot = FEHLER, Stamm genügt
jq -n '[{databaseId: 77, jobs: [{name: "mac", conclusion: "failure", steps: [{name: "Test hell (Teil 1/3)", conclusion: "success"}, {name: "Test hell (Teil 2/3)", conclusion: "failure"}]}]}]' > $T/st.json
pruefe "abgebrochen: alter Name „Test hell“ findet roten „(Teil 2/3)“: FEHLER" '[[ $(ci_pruef_ergebnis $T/st.json 77 mac "Test hell" "Schritt „Test hell“ abgebrochen") == FEHLER ]]'
pruefe "abgebrochen: „Test dunkel“ trifft „Test hell (Teil 2/3)“ nicht" '[[ -z $(ci_pruef_ergebnis $T/st.json 77 mac "Test dunkel" "Schritt „Test dunkel“ abgebrochen") ]]'
# Schritte je Farbe in release.sh und ci-warten.sh (den jq-Ausdruck aus dem Skript selbst holen): alt ein Schritt, neu drei
RJQ=$(grep -m1 'select(.name | startswith("Test dunkel"))' $HIER/../release.sh | sed -E "s/.*--jq '([^']*)'.*/\1/")
WJQ=$(grep -m1 'startswith("Test dunkel")' $HIER/ci-warten.sh | sed -E "s/.*--jq '([^']*)'.*/\1/")
dk() { local z=${1}; print -r -- "{\"jobs\":[{\"name\":\"mac\",\"steps\":[$z{\"name\":\"Paket\",\"conclusion\":\"success\"}]}]}"; }
T1='{"name":"Test dunkel (Teil 1/3)","conclusion":"success"},{"name":"Test dunkel (Teil 2/3)","conclusion":"success"},{"name":"Test dunkel (Teil 3/3)","conclusion":"success"},'
pruefe "jq-Ausdrücke aus release.sh und ci-warten.sh gefunden" '[[ -n $RJQ && -n $WJQ ]]'
pruefe "release.sh: alt, ein Schritt „Test dunkel“ success: grün" '[[ $(dk "{\"name\":\"Test dunkel\",\"conclusion\":\"success\"}," | jq -r "$RJQ") == true ]]'
pruefe "release.sh: neu, drei Teile success: grün" '[[ $(dk $T1 | jq -r "$RJQ") == true ]]'
pruefe "release.sh: neu, ein Teil failure: rot" '[[ $(dk ${T1/Teil 2\/3)\",\"conclusion\":\"success/Teil 2\/3)\",\"conclusion\":\"failure} | jq -r "$RJQ") == false ]]'
pruefe "release.sh: neu, alle übersprungen: nicht grün (entfiel)" '[[ $(dk ${T1//success/skipped} | jq -r "$RJQ") == false ]]'
pruefe "release.sh: kein Schritt „Test dunkel“: nicht grün" '[[ $(dk "" | jq -r "$RJQ") == false ]]'
pruefe "ci-warten.sh: alt ein Schritt success: success" '[[ $(dk "{\"name\":\"Test dunkel\",\"conclusion\":\"success\"}," | jq -r "$WJQ") == success ]]'
pruefe "ci-warten.sh: neu drei Teile success: success" '[[ $(dk $T1 | jq -r "$WJQ") == success ]]'
pruefe "ci-warten.sh: neu, ein Teil failure: failure" '[[ $(dk ${T1/Teil 2\/3)\",\"conclusion\":\"success/Teil 2\/3)\",\"conclusion\":\"failure} | jq -r "$WJQ") == failure ]]'
pruefe "ci-warten.sh: neu, ein Teil cancelled, Rest skipped: cancelled" '[[ $(dk ${${T1//success/skipped}/Teil 3\/3)\",\"conclusion\":\"skipped/Teil 3\/3)\",\"conclusion\":\"cancelled} | jq -r "$WJQ") == cancelled ]]'
pruefe "ci-warten.sh: neu, alle skipped: skipped" '[[ $(dk ${T1//success/skipped} | jq -r "$WJQ") == skipped ]]'
pruefe "ci-warten.sh: kein Job mac: „kein Job mac“" '[[ $(print "{\"jobs\":[]}" | jq -r "$WJQ") == "kein Job mac" ]]'

# --- Daten holen und Abschluss mit gh-Attrappe (Funktion überdeckt das Programm) ---
FIX=$T/fix; mkdir -p $FIX
{ lauf 50 1 macrot; lauf 51 30 gruen } | jq -s . > $FIX/alle.json
GH_FEHLER=
gh() {   # Attrappe: Läufe aus $FIX/alle.json; workflow run vermerkt den Start in $FIX/dispatch
  local f= out
  (( ${@[(I)--jq]} )) && f=${@[${@[(i)--jq]}+1]}
  [[ -n $GH_FEHLER ]] && return 1
  case "$1 $2" in
    "run list") if [[ $* == *workflow_dispatch* ]]; then out='[{"databaseId":99,"headSha":"main1"}]'
                else out=$(jq 'map(del(.jobs))' $FIX/alle.json); fi ;;
    "run view") if [[ $* == *"--json status"* ]]; then out='{"status":"completed"}'
                else out=$(jq --argjson i $3 '.[] | select(.databaseId == $i) | {jobs}' $FIX/alle.json); fi ;;
    "api "*) out='{"sha":"main1"}' ;;
    "workflow run") print 1 >> $FIX/dispatch; (( ${GH_DISPATCH_RC:-0} )) && return 1
                    [[ -s $FIX/neu.json ]] && cp $FIX/neu.json $FIX/alle.json; return 0 ;;
    *) return 1 ;;
  esac
  if [[ -n $f ]]; then print -r -- $out | jq -r $f; else print -r -- $out; fi
}
pruefe "Daten holen: Jobs je Lauf zusammengeführt" 'ci_laeufe_holen $T/h.json && [[ $(jq "[.[] | .jobs | length] | min" $T/h.json) -ge 6 ]]'
pruefe "Daten holen: abgeschlossene Läufe zwischengespeichert" '[[ -s $HALO_CI_CACHE/50.json ]]'
pruefe "Daten holen: gh nicht lesbar → Rückgabe 1" 'GH_FEHLER=1 ci_laeufe_holen $T/h2.json; (( $? == 1 ))'

# 8. Eintragen über den CI-Wächter: Fehler bricht nicht ab, Liste der eingetragenen Läufe
mkdir -p $T/w
print 'exit ${WAECHTER_RC:-0}' > $T/w/ci-waechter.sh
CI_HIER_ALT=$CI_HIER CI_HIER=$T/w
: > $HALO_UEBERSPRUNGEN_LOG
WAECHTER_RC=3 ci_rot_eintragen 50 51 >/dev/null 2>&1
pruefe "Eintrag scheitert: zwei EINTRAG-FEHLER-Zeilen, weiter" '[[ $(grep -c "EINTRAG-FEHLER nachtlauf Lauf 5[01]" $HALO_UEBERSPRUNGEN_LOG) == 2 ]]'
WAECHTER_RC=0 ci_rot_eintragen 50 >/dev/null 2>&1
pruefe "Eintrag gelingt: Lauf in <datum>.ci-eingetragen" 'grep -qx 50 $T/nacht/*.ci-eingetragen'

# 12. Abschluss: Fehler im neuen Teil brechen nichts ab
: > $HALO_UEBERSPRUNGEN_LOG
A=$(GH_FEHLER=1 ci_nacht_abschluss $START $(( JETZT + 21600 )) 2>/dev/null); RC=$?
pruefe "Abschluss ohne gh: Rückgabe 0" '(( RC == 0 ))'
pruefe "Abschluss ohne gh: VOLLRUNDE-FEHLER im uebersprungen.log" 'grep -q "VOLLRUNDE-FEHLER nachtlauf gh" $HALO_UEBERSPRUNGEN_LOG'
# rot in der Nacht, letzte Vollrunde vor 30 h, kein eigener Push … Lauf 50 ist aber ein eigener Push-Lauf (rot) → kein Dispatch
A=$(ci_nacht_abschluss $START $(( JETZT + 21600 )) 2>/dev/null)
pruefe "Abschluss: roter Lauf der Nacht wird eingetragen" '[[ $A == *"Rote CI-Läufe der Nacht: 50"* ]]'
pruefe "Abschluss: eigener Push-Lauf → kein Dispatch" '[[ ! -e $FIX/dispatch ]] && [[ $A == *"Vollrunde: der Nachtlauf hat CI-auslösend gepusht"* ]]'
pruefe "Abschluss: Bericht-Zeile vorhanden" '[[ $A == *"Letzte vollständig grüne Runde: "*"(vor 1 Tag)"* ]]'
# keine Nachtläufe, letzte Vollrunde vor 30 h → Dispatch; gestarteter Lauf 99 über SHA gefunden
lauf 51 30 gruen | jq -s . > $FIX/alle.json
jq '. + [{databaseId: 99, createdAt: "2026-11-07T02:00:00Z", updatedAt: "2026-11-07T02:00:00Z", status: "completed", conclusion: "success", event: "workflow_dispatch", headSha: "main1", displayTitle: "Vollrunde", jobs: .[0].jobs}]' $FIX/alle.json > $FIX/neu.json
A=$(HALO_CI_VERSUCHE=1 HALO_CI_PAUSE=0 HALO_CI_POLL=0 ci_nacht_abschluss $START $(( JETZT + 21600 )) 2>/dev/null)
pruefe "Abschluss: Vollrunde gestartet und Lauf 99 gefunden" '[[ $A == *"Vollrunde: Lauf 99"* ]]'
pruefe "Abschluss: genau ein Dispatch" '[[ $(wc -l < $FIX/dispatch) -eq 1 ]]'
lauf 51 30 gruen | jq -s . > $FIX/alle.json; rm -f $FIX/neu.json $FIX/dispatch
: > $HALO_UEBERSPRUNGEN_LOG
A=$(GH_DISPATCH_RC=1 ci_nacht_abschluss $START $(( JETZT + 21600 )) 2>/dev/null); RC=$?
pruefe "Dispatch scheitert: VOLLRUNDE-FEHLER, Rückgabe 0, Bericht-Zeile trotzdem" '(( RC == 0 )) && grep -q "VOLLRUNDE-FEHLER nachtlauf gh workflow run" $HALO_UEBERSPRUNGEN_LOG && [[ $A == *"Letzte vollständig grüne Runde"* ]]'
CI_HIER=$CI_HIER_ALT

# 8b. CI-Wächter: offener Eintrag zur selben Prüfung wird ergänzt (keine Dublette), sonst neu; Board nicht lesbar → Exitcode 3
W=$T/home; mkdir -p $W/.local/bin $W/halo-aufgaben $W/halo-nacht
cat > $W/.local/bin/gh <<'EOF'
#!/bin/zsh
f=; (( ${@[(I)--jq]} )) && f=${@[${@[(i)--jq]}+1]}
if [[ -n $LAEUFE ]]; then   # Läufe aus einer Datei (Fall 14), Protokolle aus $LOGS/<ID>.log
  case "$1 $2" in
    "run list") out=$(jq 'map(del(.jobs))' $LAEUFE) ;;
    "run view")
      if (( ${@[(I)--log-failed]} || ${@[(I)--log]} )); then cat $LOGS/$3.log 2>/dev/null; exit 0; fi
      out=$(jq --argjson i $3 '.[] | select(.databaseId == $i) | . + {url: "https://example.invalid/\(.databaseId)"}' $LAEUFE) ;;
    "api "*) out='{"content":""}' ;;
    "project item-list") out=$(<$BOARD_DATEI) ;;
    "project item-edit"|"project item-create"|"project item-archive") print -r -- "$*" >> $AUFRUFE; [[ $2 == item-create ]] && out='{"id":"NEU"}' || exit 0 ;;
    *) exit 1 ;;
  esac
  if [[ -n $f ]]; then print -r -- $out | jq -r $f; else print -r -- $out; fi
  exit 0
fi
case "$1 $2" in
  "run list") out='[{"databaseId":7,"status":"completed","conclusion":"failure","createdAt":"2026-11-07T01:00:00Z","headSha":"abcdef1234"}]' ;;
  "run view")
    if (( ${@[(I)--log-failed]} )); then print "mac	Test hell	2026-11-07T01:00:00Z FEHLER  Kalender: Scrollen ruckelt – 5 Bilder"; exit 0; fi
    (( ${@[(I)--log]} )) && exit 0
    out='{"headSha":"abcdef1234","displayTitle":"Test","url":"https://example.invalid/7","jobs":[{"name":"changes","conclusion":"success","steps":[]},{"name":"mac","conclusion":"failure","steps":[{"name":"Test hell","conclusion":"failure"}]},{"name":"windows-github","conclusion":"failure","steps":[]}]}' ;;
  "api "*) out='{"content":"'$(printf 'jobs:\n  windows-github:\n    continue-on-error: true\n' | base64)'"}' ;;
  "project item-list") [[ -n $BOARD_KAPUTT ]] && exit 1; out=$(<$BOARD_DATEI) ;;
  "project item-edit"|"project item-create") print -r -- "$*" >> $AUFRUFE; [[ $2 == item-create ]] && out='{"id":"NEU"}' || exit 0 ;;
  *) exit 1 ;;
esac
if [[ -n $f ]]; then print -r -- $out | jq -r $f; else print -r -- $out; fi
EOF
print 'print "nicht gesendet: Test"' > $W/.local/bin/claude
chmod 755 $W/.local/bin/gh $W/.local/bin/claude
waechter() { HOME=$W AUFRUFE=$T/aufrufe HALO_UEBERSPRUNGEN_LOG=$T/w-ue.log zsh $HIER/ci-waechter.sh --lauf 7 >/dev/null 2>&1 }
print '{"items":[{"id":"PI_1","status":"Todo","title":"Tests: CI rot – mac: Kalender: Scrollen ruckelt","content":{"id":"DI_1","body":"alt"}}]}' > $T/board1.json
: > $T/aufrufe
BOARD_DATEI=$T/board1.json waechter; RC=$?
pruefe "Wächter --lauf: offener Eintrag wird ergänzt" '(( RC == 0 )) && grep -q "item-edit --id DI_1" $T/aufrufe && ! grep -q item-create $T/aufrufe'
print '{"items":[{"id":"PI_2","status":"Done","title":"Tests: CI rot – mac: Kalender: Scrollen ruckelt","content":{"id":"DI_2","body":"alt"}}]}' > $T/board2.json
: > $T/aufrufe
BOARD_DATEI=$T/board2.json waechter; RC=$?
pruefe "Wächter --lauf: ohne offenen Eintrag neu angelegt" '(( RC == 0 )) && grep -q "item-create.*Tests: CI rot – mac: Kalender: Scrollen ruckelt" $T/aufrufe'
pruefe "Wächter --lauf: windows-github rot ohne Eintrag" '! grep -q windows-github $T/aufrufe'
# pausierter Eintrag (Status „Pausiert“, 22.11.2026) zur selben Prüfung: nicht ergänzt, Status unverändert, neuer Eintrag
print '{"items":[{"id":"PI_3","status":"Pausiert","title":"Tests: CI rot – mac: Kalender: Scrollen ruckelt","content":{"id":"DI_3","body":"alt"}}]}' > $T/board3.json
: > $T/aufrufe
BOARD_DATEI=$T/board3.json waechter; RC=$?
pruefe "Wächter --lauf: pausierter Eintrag bleibt liegen, rote Prüfung neu angelegt" '(( RC == 0 )) && grep -q "item-create.*Tests: CI rot – mac: Kalender: Scrollen ruckelt" $T/aufrufe && ! grep -q "DI_3" $T/aufrufe && ! grep -q "PI_3" $T/aufrufe'
: > $T/aufrufe
BOARD_KAPUTT=1 BOARD_DATEI=$T/board1.json waechter; RC=$?
pruefe "Wächter --lauf: Board nicht lesbar → Exitcode 3, nichts angelegt" '(( RC == 3 )) && [[ ! -s $T/aufrufe ]]'

# 14. CI-Wächter --lauf mit Läufen der Nacht (Fenster aus ~/halo-nacht/<datum>.log): repariert → kein Eintrag bzw.
# offener Eintrag Done + archiviert, Zeile im Nachtlauf-Bericht; flackert → Eintrag mit Notiz, Zeile im Wächter-Protokoll
mkdir -p $T/logs $W/halo-berichte
print "2026-11-07 01:30:00 Start, Sitzung test" > $W/halo-nacht/2026-11-07.log
print "2026-11-07 08:00:00 Ende" >> $W/halo-nacht/2026-11-07.log
print "# Nachtlauf" > $W/halo-berichte/2026-11-07-nachtlauf.md
print "mac${TAB}Test hell${TAB}2026-11-07T00:40:00Z FEHLER  $P – 5 Bilder" > $T/logs/70.log
print "mac${TAB}Test hell${TAB}2026-11-07T01:20:00Z OK      $P" > $T/logs/71.log
nacht() {   # <Board-Datei> → stdout des Wächters in $T/w-aus
  rm -f $HALO_CI_CACHE/7[01].*(N); : > $T/aufrufe
  TZ=Europe/Vienna HOME=$W AUFRUFE=$T/aufrufe LAEUFE=$T/d.json LOGS=$T/logs BOARD_DATEI=$1 HALO_UEBERSPRUNGEN_LOG=$T/w-ue.log \
    zsh $HIER/ci-waechter.sh --lauf 70 > $T/w-aus 2>/dev/null
}
{ lauf 70 80m macrot; lauf 71 40m gruen } | daten
nacht $T/board1.json; RC=$?
pruefe "Nacht repariert, offener Eintrag: Notiz, Done, archiviert, nichts neu" '(( RC == 0 )) && grep -q "item-edit --id DI_1 --body alt" $T/aufrufe && grep -q "in derselben Nacht repariert – rot: Lauf 70 (Commit sha70), grün: Lauf 71" $T/aufrufe && grep -q "item-edit .*--id PI_1 .*98236657" $T/aufrufe && grep -q "item-archive 1 --owner sruf79 --id PI_1" $T/aufrufe && ! grep -q item-create $T/aufrufe'
pruefe "Nacht repariert: Zeile für den Bericht auf stdout" 'grep -qx -- "- CI rot, in derselben Nacht repariert: mac: $P (rot: Lauf 70, grün: Lauf 71, Commit sha71)" $T/w-aus'
pruefe "Nacht repariert, nachgeholt: Zeile im Nachtlauf-Bericht" 'grep -qx -- "- CI rot, in derselben Nacht repariert: mac: $P (rot: Lauf 70, grün: Lauf 71, Commit sha71)" $W/halo-berichte/2026-11-07-nachtlauf.md'
nacht $T/board2.json; RC=$?
pruefe "Nacht repariert, kein offener Eintrag: kein Eintrag" '(( RC == 0 )) && [[ ! -s $T/aufrufe ]]'
nacht $T/board3.json; RC=$?
pruefe "Nacht repariert, nur pausierter Eintrag: nicht geschlossen, nichts geändert" '(( RC == 0 )) && [[ ! -s $T/aufrufe ]]'
pruefe "Bericht-Zeile nicht doppelt" '[[ $(grep -c "Lauf 70, grün: Lauf 71" $W/halo-berichte/2026-11-07-nachtlauf.md) == 1 ]]'
{ lauf 70 80m macrot; lauf 71 40m gruen workflow_dispatch sha70 } | daten
nacht $T/board2.json; RC=$?
pruefe "Nacht flackert: Eintrag mit Notiz „flackert“" '(( RC == 0 )) && grep -q "item-create" $T/aufrufe && grep -q "^flackert: in derselben Nacht ohne Reparaturcommit grün (Lauf 71, gleicher Commit sha70)" $T/aufrufe'
pruefe "Nacht flackert: Zeile im Wächter-Protokoll (Wochenprüfung zählt sie)" 'grep -q "  flackert: mac: $P (rot: Lauf 70" $W/halo-aufgaben/ci-waechter.log'
{ lauf 70 80m macrot; lauf 71 40m macrot } | daten
print "mac${TAB}Test hell${TAB}2026-11-07T01:20:00Z FEHLER  $P – 6 Bilder" > $T/logs/71.log
nacht $T/board2.json; RC=$?
pruefe "Nacht bleibt rot: Eintrag wie bisher" '(( RC == 0 )) && grep -q "item-create.*Tests: CI rot – mac: $P" $T/aufrufe && ! grep -q flackert $T/aufrufe'
# Lauf-Eintrag mit mehreren Prüfungen: nur eine repariert → Notiz, nicht Done
Q="Mailkopf: Absender fehlt"
jq -n --arg b "Wo: CI

Ist: 2 Prüfung(en) rot:
- $P (Job mac)
- $Q (Job mac)

Meldungen:" '{items: [{id: "PI_3", status: "Todo", title: "Tests: CI rot – Lauf 60 (sha60): 2 Prüfungen, u. a. x", content: {id: "DI_3", body: $b}}]}' > $T/board3.json
{ lauf 70 80m macrot; lauf 71 40m gruen } | daten
print "mac${TAB}Test hell${TAB}2026-11-07T01:20:00Z OK      $P" > $T/logs/71.log
nacht $T/board3.json; RC=$?
pruefe "Nacht repariert im Lauf-Eintrag mit 2 Prüfungen: nur Notiz, nicht Done" '(( RC == 0 )) && grep -q "Prüfung „$P“ in derselben Nacht repariert" $T/aufrufe && grep -q "noch offen: „$Q“" $T/aufrufe && ! grep -q item-archive $T/aufrufe && ! grep -q 98236657 $T/aufrufe'

# 15. ein Eintrag je rotem Lauf: mehrere Prüfungen → ein Eintrag mit Liste; offener Lauf-Eintrag wird einmal
# ergänzt; „wackelig“ nach 3× rot ohne Codeänderung (gleicher Commit), einmal je Prüfung und Eintrag
rm -f $W/halo-aufgaben/ci-waechter.rot
lauf_w() {   # <Lauf> <Board-Datei>
  : > $T/aufrufe
  TZ=Europe/Vienna HOME=$W AUFRUFE=$T/aufrufe LAEUFE=$T/d.json LOGS=$T/logs BOARD_DATEI=$2 HALO_UEBERSPRUNGEN_LOG=$T/w-ue.log \
    zsh $HIER/ci-waechter.sh --lauf $1 > /dev/null 2>&1
}
{ for i in 80 81 82 83; do lauf $i 30 macrot push gleich; done; lauf 84 30 macrot push anders } | daten
for i in 80 81 82 83 84; do
  print "mac${TAB}Test hell${TAB}2026-11-06T20:00:00Z FEHLER  $P – 5 Bilder\nmac${TAB}Test hell${TAB}2026-11-06T20:01:00Z FEHLER  $Q – leer" > $T/logs/$i.log
done
lauf_w 80 $T/board2.json; RC=$?
pruefe "Lauf mit 2 roten Prüfungen: genau ein neuer Eintrag mit Liste" '(( RC == 0 )) && [[ $(grep -c item-create $T/aufrufe) == 1 ]] && grep -q "item-create.*Tests: CI rot – Lauf 80 (gleich): 2 Prüfungen" $T/aufrufe && grep -q "^- $P (Job mac)" $T/aufrufe && grep -q "^- $Q (Job mac)" $T/aufrufe'
jq -n --arg b "Wo: CI

Ist: 2 Prüfung(en) rot:
- $P (Job mac)
- $Q (Job mac)
" '{items: [{id: "PI_4", status: "Todo", title: "Tests: CI rot – Lauf 80 (gleich): 2 Prüfungen, u. a. x", content: {id: "DI_4", body: $b}}]}' > $T/board4.json
lauf_w 81 $T/board4.json; RC=$?
pruefe "dieselben Prüfungen erneut rot: offener Lauf-Eintrag einmal ergänzt, nichts neu" '(( RC == 0 )) && [[ $(grep -c "item-edit --id DI_4" $T/aufrufe) == 1 ]] && ! grep -q item-create $T/aufrufe && ! grep -q wackelig $T/aufrufe'
lauf_w 82 $T/board4.json; RC=$?
pruefe "3× rot auf demselben Commit: wackelig je Prüfung" '(( RC == 0 )) && grep -q "^wackelig: „$P“ war 3× rot.*(Läufe 80, 81, 82)" $T/aufrufe && grep -q "^wackelig: „$Q“" $T/aufrufe'
jq --arg w "wackelig: „$P“ war 3× rot" '.items[0].content.body += "\n\n" + $w' $T/board4.json > $T/board5.json
lauf_w 83 $T/board5.json; RC=$?
pruefe "wackelig nur einmal je Prüfung und Eintrag" '(( RC == 0 )) && ! grep -q "^wackelig: „$P“ war 3× rot ohne" $T/aufrufe && grep -q "^wackelig: „$Q“" $T/aufrufe'
lauf_w 84 $T/board4.json; RC=$?
pruefe "anderer Commit (Code unbekannt): nicht wackelig" '(( RC == 0 )) && ! grep -q wackelig $T/aufrufe'
pruefe "Verlauf: je Lauf und Prüfung eine Zeile" '[[ $(grep -c "^8[0-4]${TAB}" $W/halo-aufgaben/ci-waechter.rot) == 10 ]]'
: > $T/aufrufe
TZ=Europe/Vienna HOME=$W AUFRUFE=$T/aufrufe LAEUFE=$T/d.json LOGS=$T/logs BOARD_DATEI=$T/board2.json HALO_UEBERSPRUNGEN_LOG=$T/w-ue.log \
  zsh $HIER/ci-waechter.sh --trocken --lauf 80 > /dev/null 2> $T/w-err
pruefe "Trockenlauf: nichts ans Board, zeigt Liste" '[[ ! -s $T/aufrufe ]] && grep -q "(trocken) würde anlegen: Tests: CI rot – Lauf 80" $T/w-err && grep -q "    - $Q (Job mac)" $T/w-err'

# --- nur lesend gegen GitHub (--echt) ---
if [[ -n $ECHT ]]; then
  unfunction gh; unset HALO_JETZT
  export HALO_CI_CACHE=$T/echt-cache
  if ci_laeufe_holen $T/echt.json 15; then
    print "Läufe auf main (lesend):"; ci_einstufen $T/echt.json | sed 's/^/  /'
    pruefe "echt: jeder Lauf eingestuft" '[[ $(ci_einstufen $T/echt.json | wc -l) -eq $(jq length $T/echt.json) ]]'
    pruefe "echt: Release-Commit (Titel halo.spaces x.y.z, fertig) nie grün" '! ci_einstufen $T/echt.json | grep -E "^[0-9]+ grün halo\.spaces [0-9]"'
    Z=$(ci_gruen_zeile $T/echt.json); print "  $Z"
    pruefe "echt: Kennzahl plausibel" '[[ $Z == "Letzte vollständig grüne Runde: "* ]]'
    print "  Vollrunde jetzt (Start 01:30): $(vollrunde_entscheiden $T/echt.json $(date -j -v1H -v30M -v0S +%s))"
  else
    fehler "echt: gh run list/view nicht lesbar"
  fi
fi

(( FEHLER )) && exit 1
print "OK CI-Runden: $N Fälle grün"
