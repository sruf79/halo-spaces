#!/bin/zsh
# Prüfung von tests/board-nach-release.zsh ohne Claude, ohne Netz, im Wegwerf-Ordner: ein kleines Git-Repo mit zwei
# Release-Tags, die Aufgabenliste ist eine Attrappe für tests/board.sh ($T/board.json; notiz hängt an, status done
# entfernt den Eintrag wie das Archivieren), an_neon nur ausgegeben (HALO_PUSH_TROCKEN). Das echte Board wird nie
# aufgerufen. Aufruf: zsh tests/board_nach_release_test.zsh → je Fall eine Zeile OK/FEHLER, Exitcode 1 bei einem Fehler.
emulate -L zsh
HIER=${0:A:h}
T=$(mktemp -d) || exit 1
trap 'rm -rf $T' EXIT
FEHLER=0
ok() { print "OK      $1" }
fehler() { print "FEHLER  $1${2:+ – $2}"; FEHLER=1 }
pruefe() { local n=$1; shift; if eval "$@" >/dev/null 2>&1; then ok $n; else fehler $n; fi }

# --- Repo: v1.0.0, dann Commits, v1.1.0; ein Commit auf einem Nebenzweig, der als gleicher Patch in den Release kam ---
R=$T/repo; mkdir -p $R; cd $R
git init -q -b main . && git config user.email t@t && git config user.name t
c() { print -r -- $2 >> $1; git add $1; git commit -q -m $3; git rev-parse HEAD }
c a.txt 0 "Start" >/dev/null; git tag v1.0.0
git checkout -q -b neben; RB=$(c b.txt neben "Mail: Nebenzweig-Fix"); git checkout -q main
A=$(c a.txt 1 "Mail: Liste zeigt Fehler")
B=$(c a.txt 2 "Kalender: Termin springt (GitHub #5)")
C=$(c a.txt 3 "Mail: Codes erkennen (GitHub #7, teilweise)")
D=$(c a.txt 4 "Aufgaben: Umbau Schritt 2")
E=$(c a.txt 5 "Mail: Suche")
F=$(c a.txt 6 "Felder: Höhe")
git cherry-pick $RB >/dev/null 2>&1; RM=$(git rev-parse HEAD)
git checkout -q -b worker HEAD~1; WX=$(c w.txt worker "Worker: Ursprung des Cherry-Picks"); git checkout -q main   # (nie im Release)
git tag v1.1.0
cd $HIER

# --- board.sh-Attrappe ---
cat > $T/board.sh <<'ENDE'
B=${0:h}/board.json
print -r -- "board $*" >> ${0:h}/board.log
case $1 in
  export) [[ -r $B ]] || { print -u2 "FEHLER: Board nicht lesbar"; exit 1 }; cat $B ;;
  notiz) print -r -- "notiz $2 $3" >> ${0:h}/folge.log
         jq --arg i $2 --arg t $3 '(.items[] | select(.id == $i) | .body) += "\n\n" + $t' $B > $B.neu && mv $B.neu $B ;;
  status) print -r -- "status $2 $3 $4" >> ${0:h}/folge.log
         if [[ $3 == done ]]; then jq --arg i $2 'del(.items[] | select(.id == $i))' $B > $B.neu && mv $B.neu $B
         else   # (andere Status ändern nur den Status, wie board.sh)
           typeset -A S=(todo Todo arbeit "In Progress" pruefung "Wartet auf Prüfung" ok "Wartet auf OK")
           jq --arg i $2 --arg s "$S[$3]" '(.items[] | select(.id == $i) | .status) = $s' $B > $B.neu && mv $B.neu $B
         fi ;;
  *) exit 2 ;;
esac
ENDE
k() { print -r -- ${1[1,7]} }
jq -n --arg A $(k $A) --arg D $(k $D) --arg E $(k $E) --arg F $(k $F) --arg RB $(k $RB) '{items: [
 {id: "PVTI_treffer", status: "In Progress", title: "Mail: Liste zeigt Fehler", body: "Wo: Mail\n\ncommittet, wartet auf Push/CI (\($A))"},
 {id: "PVTI_gh", status: "In Progress", title: "Kalender: Termin springt [GitHub #5]", body: "Wo: Kalender"},
 {id: "PVTI_teil", status: "In Progress", title: "Mail: Codes erkennen [GitHub #7]", body: "Wo: Mail"},
 {id: "PVTI_ok", status: "Wartet auf OK", title: "Mail: Suche", body: "committet \($E), wartet auf Push/CI"},
 {id: "PVTI_pau", status: "Pausiert", title: "Mail: zurückgestellt", body: "committet \($A), wartet auf Push/CI"},
 {id: "PVTI_reihe", status: "In Progress", title: "Aufgaben: Umbau (2/5) – Tabelle", body: "committet, wartet auf Push/CI (\($D))"},
 {id: "PVTI_rest", status: "In Progress", title: "Mail: Suche Teil B", body: "committet \($E), wartet auf Push/CI\n\nOffen: Hervorhebung im Dunkelmodus"},
 {id: "PVTI_todo", status: "Todo", title: "Mail: Liste Teil C", body: "committet \($A), wartet auf Push/CI. Kein Fix, Status bleibt Todo"},
 {id: "PVTI_neuer", status: "In Progress", title: "Mail: Liste Teil D", body: "committet \($A), wartet auf Push/CI\n\ncommittet auf pruef/worker-1, wartet auf Prüfzweig-CI"},
 {id: "PVTI_nurerwaehnt", status: "In Progress", title: "Mail: Liste Teil E", body: "Ursache: siehe \($A) und Lauf 43788504065"},
 {id: "PVTI_rebase", status: "In Progress", title: "Mail: Nebenzweig", body: "committet auf pruef/x (\($RB)), wartet auf Push/CI"},
 {id: "PVTI_mass", status: "In Progress", title: "Felder: Höhe 30/24 px wie die Knöpfe", body: "committet \($F), wartet auf Push/CI"},
 {id: "PVTI_quer", status: "Todo", title: "Kalender: anderes", body: "gleicher Bereich wie GitHub #5"},
 {id: "PVTI_fertig", status: "Done", title: "Mail: alt", body: "committet \($A)"}
]}' > $T/board.json
cp $T/board.json $T/board.anfang.json

export HALO_REPO=$R HALO_BNR_BOARD="zsh $T/board.sh" HALO_BNR_ZWEIFEL=$T/zweifel.md HALO_BNR_LOG=$T/bnr.log HALO_PUSH_TROCKEN=1 \
  HALO_BNR_STAND=$T/stand.tsv HALO_ARCHIV=$T/archiv.md BNR_FRIST_TAGE=7 HALO_BNR_GEFRAGT=$T/gefragt.txt   # (Datumsfälle unten mit Frist 7)
lauf() { zsh $HIER/board-nach-release.zsh "$@" 2>&1 }
zeile() { print -r -- $aus | grep -q -- "$1" }

# --- Probelauf: zeigt, schreibt nichts ---
aus=$(lauf --probe 1.1.0); rc=$?
pruefe "Probe: Exitcode 0" '(( rc == 0 ))'
pruefe "Probe: Treffer über Hash in „committet“-Notiz" 'zeile "^würde schließen: PVTI_treffer "'
pruefe "Probe: Treffer über GitHub #n im Titel" 'zeile "^würde schließen: PVTI_gh "'
pruefe "Probe: Treffer nach Rebase (gleicher Patch)" 'zeile "^würde schließen: PVTI_rebase .*(${RM[1,7]})"'
pruefe "Probe: Maß 30/24 px ist keine Reihe" 'zeile "^würde schließen: PVTI_mass "'
pruefe "Probe: nichts ins Board geschrieben" '[[ ! -e $T/folge.log ]] && cmp -s $T/board.json $T/board.anfang.json'
pruefe "Probe: keine Zweifel-Datei" '[[ ! -e $T/zweifel.md ]]'
pruefe "Probe: Board einmal geladen" '[[ $(cat $T/board.log) == "board export" ]]'

# --- echter Lauf ---
: > $T/board.log
aus=$(lauf 1.1.0); rc=$?
pruefe "Lauf: Exitcode 0" '(( rc == 0 ))'
pruefe "Treffer: erst Notiz, dann Done mit Hash" '[[ $(grep PVTI_treffer $T/folge.log | xargs) == "notiz PVTI_treffer erledigt in v1.1.0 (${A[1,7]}), automatisch geschlossen status PVTI_treffer done ${A[1,7]}" ]]'
pruefe "GitHub #n: geschlossen" 'grep -q "^status PVTI_gh done ${B[1,7]}$" $T/folge.log'
pruefe "Rebase: geschlossen mit Hash aus dem Release" 'grep -q "^status PVTI_rebase done ${RM[1,7]}$" $T/folge.log'
pruefe "Reihe: Notiz Schritt 2, dann Wartet auf OK (nie Done)" '[[ $(grep PVTI_reihe $T/folge.log | sed "s/ ([0-9a-f]*)//" | xargs) == "notiz PVTI_reihe Schritt 2 in v1.1.0 enthalten, automatisch vermerkt; nächster Schritt nach OK status PVTI_reihe ok" ]]'
pruefe "Wartet auf OK: unberührt" '! grep -q PVTI_ok $T/folge.log && zeile "^unberührt (Wartet auf OK): PVTI_ok "'
pruefe "Pausiert mit Commit im Release: unberührt, kein Zweifel" '! grep -q PVTI_pau $T/folge.log && zeile "^unberührt (Pausiert): PVTI_pau " && ! zeile "^Zweifel: PVTI_pau "'
pruefe "Teil-Fix: nicht geschlossen, Zweifel" '! grep -q PVTI_teil $T/folge.log && grep -q "| v1.1.0 | PVTI_teil | .*Teil-Fix" $T/zweifel.md'
pruefe "offener Rest: nicht geschlossen, Zweifel" '! grep -q PVTI_rest $T/folge.log && grep -q "| PVTI_rest | .*offener Rest" $T/zweifel.md'
pruefe "Status Todo: nicht geschlossen, Zweifel" '! grep -q PVTI_todo $T/folge.log && grep -q "| PVTI_todo | .*Status Todo" $T/zweifel.md'
pruefe "neuere Arbeit danach: nicht geschlossen, Zweifel" '! grep -q PVTI_neuer $T/folge.log && grep -q "| PVTI_neuer | .*neuere Arbeit" $T/zweifel.md'
pruefe "Hash nur erwähnt (ohne „committet“): unberührt" '! grep -q PVTI_nurerwaehnt $T/folge.log $T/zweifel.md'
pruefe "Querverweis GitHub #n im Text: unberührt" '! grep -q PVTI_quer $T/folge.log $T/zweifel.md'
pruefe "Summenzeile" 'zeile "^Board nach Release v1.1.0 (v1.0.0..v1.1.0): geschlossen 4, Reihen vermerkt 1, Zweifel 4 (Entscheid 4, Abnahme 0), Wartet auf OK unberührt 1, Pausiert unberührt 1; Wartet auf Prüfung gesamt 0, davon ohne Ausgang 0$"'
pruefe "kein an_neon bei Erfolg" '! zeile "TROCKEN: an_neon"'

# --- Doppellauf: nichts mehr ---
cp $T/folge.log $T/folge.vorher; cp $T/zweifel.md $T/zweifel.vorher
aus=$(lauf 1.1.0); rc=$?
pruefe "Doppellauf: nichts geschrieben" '(( rc == 0 )) && cmp -s $T/folge.log $T/folge.vorher'
pruefe "Doppellauf: Zweifel nicht doppelt" 'cmp -s $T/zweifel.md $T/zweifel.vorher'
pruefe "Doppellauf: Summe ohne Schließen (die Reihe steht jetzt auf Wartet auf OK)" 'zeile "geschlossen 0, Reihen vermerkt 0, Zweifel 4 (Entscheid 4, Abnahme 0), Wartet auf OK unberührt 2, Pausiert unberührt 1; Wartet auf Prüfung gesamt 0, davon ohne Ausgang 0$"'

# --- Notiz schon da, Status fehlte (z. B. Warteschlange): nur Status ---
jq --arg A ${A[1,7]} '.items += [{id: "PVTI_halb", status: "In Progress", title: "Mail: halb", body: "committet \($A), wartet auf Push/CI\n\nerledigt in v1.1.0 (\($A)), automatisch geschlossen"}]' $T/board.json > $T/x && mv $T/x $T/board.json
aus=$(lauf 1.1.0)
pruefe "Notiz schon da: keine zweite Notiz, Status Done" '! grep -q "^notiz PVTI_halb" $T/folge.log && grep -q "^status PVTI_halb done" $T/folge.log'

# --- Notiz des Nachtlaufs „committet auf main: <Hash> (cherry-pick von <Hash>), gepusht <Spitze>“ (v3.32.0, 19.11.2026:
#     die Spitze 63fa6f5 trug „teilweise“ und machte 24 Einträge zu Teil-Fixen) ---
jq --arg A ${A[1,7]} --arg C ${C[1,7]} --arg W ${WX[1,7]} '.items += [
 {id: "PVTI_push", status: "In Progress", title: "Mail: Nachtlauf", body: "Wo: Mail\n\nNachtlauf 19.11.2026: committet auf main: \($A) (cherry-pick von \($W), Module-Aufteilung berücksichtigt), --only hell grün, gepusht \($C), wartet auf Push/CI."},
 {id: "PVTI_pushteil", status: "In Progress", title: "Mail: Codes erkennen Teil 2", body: "Nachtlauf: committet auf main: \($C) (cherry-pick von \($W)), gepusht \($C), wartet auf Push/CI."}
]' $T/board.json > $T/x && mv $T/x $T/board.json
: > $T/folge.log
aus=$(lauf 1.1.0)
pruefe "gepusht <Hash>: Spitze des Pushs zählt nicht als Commit des Eintrags (kein Teil-Fix), geschlossen mit eigenem Hash" 'grep -q "^status PVTI_push done ${A[1,7]}$" $T/folge.log && ! grep -q "| PVTI_push |" $T/zweifel.md'
pruefe "cherry-pick von <Hash> außerhalb der Releases: kein „weiterer Commit“" '! grep -q "| PVTI_push | .*weiterer Commit" $T/zweifel.md'
pruefe "eigener Commit mit „teilweise“ bleibt Teil-Fix, auch wenn er zugleich die Spitze ist" '! grep -q PVTI_pushteil $T/folge.log && grep -q "| PVTI_pushteil | .*Teil-Fix" $T/zweifel.md'
jq '.items |= map(select(.id != "PVTI_pushteil"))' $T/board.json > $T/x && mv $T/x $T/board.json

# --- Design-Einträge: „zur Abnahme“ (Designer) ohne „abgenommen“: Status „Wartet auf Prüfung“ (Abnahme je Lauf), Zeile in der
#     Stand-Datei (Art abnahme) und im Protokoll, Frist BNR_FRIST_TAGE (hier 7), Vorrang vor dem Hash ---
a=${A[1,7]}
jq --arg A $a '.items += [
 {id: "PVTI_abn1", status: "In Progress", title: "Optik: eins", body: "Wo: Mail\n\ncommittet, wartet auf Push/CI (\($A)); zur Abnahme, 2026-11-16"},
 {id: "PVTI_abn2", status: "In Progress", title: "Optik: zwei", body: "committet, wartet auf Push/CI (\($A)); zur Abnahme, 2026-11-10\n\nabgenommen vom Maintainer"},
 {id: "PVTI_abn3", status: "In Progress", title: "Optik: drei", body: "committet, wartet auf Push/CI (\($A)); zur Abnahme, 2026-11-01"},
 {id: "PVTI_abn4", status: "In Progress", title: "Optik: vier", body: "committet, wartet auf Push/CI (\($A)); zur Abnahme 2026-11-16\n\nabgenommen\n\nÜberarbeitet, committet (\($A)); zur Abnahme 2026-11-17"},
 {id: "PVTI_abn5", status: "In Progress", title: "Optik: fünf", body: "committet (\($A)); ZUR ABNAHME 2026-11-01\n\nABGENOMMEN vom Designer"},
 {id: "PVTI_abn6", status: "In Progress", title: "Optik: sechs (ohne Datum)", body: "committet, wartet auf Push/CI (\($A)); zur Abnahme"},
 {id: "PVTI_abn7", status: "In Progress", title: "Optik: sieben (Datum deutsch)", body: "committet (\($A)); Zur Abnahme am 3.11.2026"},
 {id: "PVTI_abn8", status: "Todo", title: "Optik: acht (Rest offen)", body: "committet (\($A)); zur Abnahme 2026-11-01\n\nAbnahme: Rest offen – Abstand unten, Eigentümer designer (geprüft: Höhe 28 px; automatische Abnahme v1.0.9, 2026-11-02)"},
 {id: "PVTI_abn9", status: "Todo", title: "Optik: neun (Mangel)", body: "committet (\($A)); zur Abnahme 2026-11-01\n\nAbnahme: Mangel – Rand 2 px zu breit (automatische Abnahme v1.0.9, 2026-11-02)"}
]' $T/board.json > $T/x && mv $T/x $T/board.json
print -r -- "- 2026-11-05 10:00 | v1.0.5 | PVTI_abn6 | Optik: sechs | Abnahme steht aus (zur Abnahme seit 2026-11-05, Frist bis 2026-11-12) (abc1234)" >> $T/zweifel.md
: > $T/folge.log
aus=$(HALO_BNR_HEUTE=2026-11-18 lauf 1.1.0)
pruefe "Abnahme: zur Abnahme ohne abgenommen, Frist läuft: nicht geschlossen, Wartet auf Prüfung, Zweifel" '[[ $(grep PVTI_abn1 $T/folge.log) == "status PVTI_abn1 pruefung " ]] && grep -q "| PVTI_abn1 | .*Abnahme steht aus (zur Abnahme seit 2026-11-16, Frist bis 2026-11-23)" $T/zweifel.md'
pruefe "Abnahme: Stand-Datei mit Art abnahme und Datum der Frist" 'grep -qx "PVTI_abn1	abnahme	2026-11-16	Abnahme steht aus (zur Abnahme seit 2026-11-16, Frist bis 2026-11-23)	${A[1,7]}	Optik: eins" $T/stand.tsv'
pruefe "Abnahme: mit abgenommen danach: normaler Treffer, geschlossen" 'grep -q "^status PVTI_abn2 done ${A[1,7]}$" $T/folge.log && ! grep -q PVTI_abn2 $T/zweifel.md'
pruefe "Abnahme: Frist abgelaufen: Zweifel „Abnahme überfällig, seit“" '[[ $(grep PVTI_abn3 $T/folge.log) == "status PVTI_abn3 pruefung " ]] && grep -q "| PVTI_abn3 | .*Abnahme überfällig, seit 2026-11-01" $T/zweifel.md'
pruefe "Abnahme: Mischfall (abgenommen, dann erneut zur Abnahme): Zweifel, nicht geschlossen" '[[ $(grep PVTI_abn4 $T/folge.log) == "status PVTI_abn4 pruefung " ]] && grep -q "| PVTI_abn4 | .*Abnahme steht aus (zur Abnahme seit 2026-11-17" $T/zweifel.md'
pruefe "Abnahme: Groß-/Kleinschreibung egal (ZUR ABNAHME, ABGENOMMEN)" 'grep -q "^status PVTI_abn5 done" $T/folge.log'
pruefe "Abnahme: ohne Datum in der Notiz zählt das erste Auftreten im Protokoll" '! grep -q "PVTI_abn6 done" $T/folge.log && grep -q "| v1.1.0 | PVTI_abn6 | .*Abnahme überfällig, seit 2026-11-05" $T/zweifel.md'
pruefe "Abnahme: „Abnahme: Rest offen“ nach „zur Abnahme“: unberührt, kein Zweifel (für den Bau wählbar)" '! grep -q PVTI_abn8 $T/folge.log $T/zweifel.md $T/stand.tsv && ! zeile PVTI_abn8'
pruefe "Abnahme: „Abnahme: Mangel“ nach „zur Abnahme“: unberührt, kein Zweifel (für den Bau wählbar)" '! grep -q PVTI_abn9 $T/folge.log $T/zweifel.md $T/stand.tsv && ! zeile PVTI_abn9'
pruefe "Abnahme: Frist überschritten: AUFTRAG an den director mit den Einträgen" 'zeile "^TROCKEN: an_neon AUFTRAG: Board nach Release v1.1.0: [0-9]* Einträge seit über 7 Tagen ohne Ausgang: .*Optik: drei (abnahme, seit 2026-11-01)"'
pruefe "Abnahme: deutsches Datum in der Notiz (3.11.2026)" 'grep -q "| PVTI_abn7 | .*Abnahme überfällig, seit 2026-11-03" $T/zweifel.md'
: > $T/folge.log; cp $T/zweifel.md $T/zweifel.vorher
aus=$(HALO_BNR_HEUTE=2026-11-18 lauf 1.1.0)
pruefe "Abnahme: Doppellauf schreibt nichts nochmals" '[[ ! -s $T/folge.log ]] && cmp -s $T/zweifel.md $T/zweifel.vorher'
pruefe "Punkt 4: Auftrag an den director gemerkt (Schlüssel je Eintrag und Text)" 'grep -q "^director PVTI_abn3 [0-9a-f]\{12\}$" $T/gefragt.txt'
pruefe "Punkt 4: Doppellauf, Text unverändert: kein zweiter AUFTRAG an den director" '! zeile "AUFTRAG" && zeile "(neu an den director 0)"'
jq '(.items[] | select(.id == "PVTI_abn3") | .body) += "\n\nNotiz: Abstand nachgemessen"' $T/board.json > $T/x && mv $T/x $T/board.json
aus=$(HALO_BNR_HEUTE=2026-11-18 lauf 1.1.0)
pruefe "Punkt 4: Text geändert: AUFTRAG nur für diesen Eintrag" 'zeile "^TROCKEN: an_neon AUFTRAG: Board nach Release v1.1.0: 1 Einträge .*Optik: drei (abnahme" && ! zeile "AUFTRAG.*Optik: sieben"'
aus=$(HALO_BNR_HEUTE=2026-11-18 lauf --probe 1.1.0)
pruefe "Abnahme: Probe zeigt Zweifel, schreibt nichts" 'zeile "^Zweifel: PVTI_abn3 " && [[ ! -s $T/folge.log ]]'
aus=$(BNR_FRIST_TAGE= HALO_BNR_HEUTE=2026-11-18 lauf --probe 1.1.0)
pruefe "Abnahme: Standardfrist 3 Tage (M3, Maintainer 20.12.2026)" 'zeile "^Zweifel: PVTI_abn1 .*Frist bis 2026-11-19)"'
jq '.items |= map(select(.id | startswith("PVTI_abn") | not))' $T/board.json > $T/x && mv $T/x $T/board.json

# --- Alle Releases zählen (Schließweg 20.12.2026; vorher nur mit „abgenommen“ bzw. --nur-abgenommen) ---
S=$(git -C $R rev-parse v1.0.0); s=${S[1,7]}
jq --arg S $s --arg A $a '.items += [
 {id: "PVTI_fr_abg", status: "In Progress", title: "Optik: früh abgenommen", body: "committet, wartet auf Push/CI (\($S)); zur Abnahme 2026-11-16\n\nabgenommen 2026-11-19 (automatische Abnahme v1.1.0): Höhe 28 px wie Vorlage, nichts offen"},
 {id: "PVTI_fr_offen", status: "In Progress", title: "Optik: früh, nicht abgenommen", body: "committet, wartet auf Push/CI (\($S)); zur Abnahme 2026-11-16"},
 {id: "PVTI_fr_rest", status: "In Progress", title: "Optik: abgenommen mit Rest", body: "committet (\($S)); zur Abnahme 2026-11-16\n\nabgenommen 2026-11-19\n\nOffen: Dunkelmodus"},
 {id: "PVTI_fr_ohne", status: "In Progress", title: "Mail: früh, ohne Abnahme", body: "committet (\($S)), wartet auf Push/CI"},
 {id: "PVTI_nur_todo", status: "Todo", title: "Mail: anderes", body: "committet \($A), wartet auf Push/CI\n\nRest: Hervorhebung, nächster Bau"}
]' $T/board.json > $T/x && mv $T/x $T/board.json
: > $T/folge.log; cp $T/zweifel.md $T/zweifel.vorher
aus=$(HALO_BNR_HEUTE=2026-11-20 lauf --probe 1.1.0); rc=$?
pruefe "früheres Release, Probe: zeigt, schreibt nichts" '(( rc == 0 )) && zeile "^würde schließen: PVTI_fr_abg " && zeile "^würde schließen: PVTI_fr_ohne " && [[ ! -s $T/folge.log ]] && cmp -s $T/zweifel.md $T/zweifel.vorher'
aus=$(HALO_BNR_HEUTE=2026-11-20 lauf 1.1.0); rc=$?
pruefe "früherer Commit, abgenommen: geschlossen mit Notiz „erledigt bis … nach Abnahme“" '(( rc == 0 )) && grep -q "^notiz PVTI_fr_abg erledigt bis v1.1.0 ($s, nach Abnahme), automatisch geschlossen" $T/folge.log && grep -q "^status PVTI_fr_abg done $s$" $T/folge.log'
pruefe "früherer Commit ohne Design-Abnahme: geschlossen mit „erledigt bis“ (ohne „nach Abnahme“)" 'grep -qx "notiz PVTI_fr_ohne erledigt bis v1.1.0 ($s), automatisch geschlossen" $T/folge.log && grep -q "^status PVTI_fr_ohne done $s$" $T/folge.log'
pruefe "„offen“ in der Begründung der Abnahme ist kein Rest" '! zeile "Zweifel: PVTI_fr_abg "'
pruefe "früherer Commit, zur Abnahme ohne abgenommen: Wartet auf Prüfung, nicht geschlossen" '[[ $(grep PVTI_fr_offen $T/folge.log) == "status PVTI_fr_offen pruefung " ]] && zeile "^Zweifel: PVTI_fr_offen .*Abnahme steht aus"'
pruefe "Todo mit letztem Vermerk „Rest:“: unberührt, kein Zweifel (der Bau nimmt ihn)" '! grep -q PVTI_nur_todo $T/folge.log && ! zeile PVTI_nur_todo && ! grep -q PVTI_nur_todo $T/stand.tsv'
pruefe "Rest nach der Abnahme bleibt Zweifel, Zeile im Protokoll und in der Stand-Datei (Art entscheid)" 'zeile "^Zweifel: PVTI_fr_rest .*offener Rest" && ! grep -q PVTI_fr_rest $T/folge.log && grep -q "| v1.1.0 | PVTI_fr_rest |" $T/zweifel.md && grep -q "^PVTI_fr_rest[[:space:]]entscheid[[:space:]]" $T/stand.tsv'
pruefe "Stand-Datei: Zweifel aus früheren Läufen behalten ihr Datum" 'grep -q "^PVTI_teil[[:space:]]entscheid[[:space:]]$(TZ=Europe/Vienna date +%F)[[:space:]]" $T/stand.tsv'
pruefe "Summenzeile" 'zeile "^Board nach Release v1.1.0 (v1.0.0..v1.1.0): geschlossen 2, Reihen vermerkt 0, Zweifel [0-9]* ([^)]*), Wartet auf OK unberührt 2, Pausiert unberührt 1"'
aus=$(HALO_BNR_HEUTE=2026-11-20 lauf 1.1.0)
pruefe "früheres Release: Doppellauf schließt nichts mehr" 'zeile "geschlossen 0, " && [[ $(grep -c PVTI_fr_abg $T/folge.log) == 2 ]]'
# normaler Lauf: abgenommener Eintrag mit früherem Commit schließt ebenfalls (Abnahme von Hand nach dem Release)
jq --arg S $s '.items += [{id: "PVTI_fr_hand", status: "In Progress", title: "Optik: von Hand abgenommen", body: "committet (\($S)); zur Abnahme 2026-11-12\n\nabgenommen vom Designer 2026-11-19"}]' $T/board.json > $T/x && mv $T/x $T/board.json
aus=$(HALO_BNR_HEUTE=2026-11-20 lauf 1.1.0)
pruefe "normaler Lauf: abgenommen, Commit aus früherem Release: geschlossen" 'grep -q "^status PVTI_fr_hand done $s$" $T/folge.log'
pruefe "normaler Lauf: früherer Commit ohne Abnahme bleibt offen (Wartet auf Prüfung, nie Done)" '! grep -q "PVTI_fr_offen done" $T/folge.log && [[ $(jq -r ".items[] | select(.id == \"PVTI_fr_offen\") | .status" $T/board.json) == "Wartet auf Prüfung" ]]'
pruefe "falsche Option (auch das gestrichene --nur-abgenommen): Exitcode 2" '( lauf --gibtsnicht 1.1.0 >/dev/null; (( $? == 2 )) ) && ( lauf --nur-abgenommen 1.1.0 >/dev/null; (( $? == 2 )) )'
jq '.items |= map(select(.id | test("^PVTI_(fr_|nur_)") | not))' $T/board.json > $T/x && mv $T/x $T/board.json

# --- Ohne Treffer, Klammern, Reihen „Tests: …“, Fehlgeschlagen, Rücknahme schon vermerkt ---
cd $R; G=$(c a.txt 7 "Mail: nach dem Release"); cd $HIER   # (auf main, in keinem Release)
w=${WX[1,7]}
jq --arg G ${G[1,7]} --arg W $w --arg A $a '.items += [
 {id: "PVTI_main", status: "In Progress", title: "Mail: auf main", body: "committet, auf main als \($G)", statusSeit: "2026-11-01T08:00:00Z"},
 {id: "PVTI_main_wp", status: "Wartet auf Prüfung", title: "Mail: auf main, wartet", body: "committet \($G)", statusSeit: "2026-11-01T08:00:00Z"},
 {id: "PVTI_fremd_alt", status: "In Progress", title: "Mail: Prüfzweig verworfen", body: "committet auf pruef/x (\($W))", statusSeit: "2026-11-01T08:00:00Z"},
 {id: "PVTI_fremd_wp", status: "Wartet auf Prüfung", title: "Mail: Prüfzweig, wartet", body: "committet auf pruef/x (\($W))", statusSeit: "2026-11-01T08:00:00Z"},
 {id: "PVTI_fremd_neu", status: "In Progress", title: "Mail: Prüfzweig frisch", body: "committet auf pruef/y (\($W))", statusSeit: "2026-11-18T08:00:00Z"},
 {id: "PVTI_ohnehash", status: "In Progress", title: "Mail: ohne Hash, ohne Datum", body: "committet auf pruef/z, wartet auf CI"},
 {id: "PVTI_teste", status: "In Progress", title: "Tests: beta 1/4 flackert", body: "committet \($A)"},
 {id: "PVTI_unbel_titel", status: "In Progress", title: "Tests: flackert – Knöpfe (linux beta 1/4, nur durch Wiederholung grün)", body: "committet \($A)"},
 {id: "PVTI_unbel_notiz", status: "In Progress", title: "Tests: flackert – Ports", body: "committet \($A)\n\nbleibt offen, Ursache nur vermutet"},
 {id: "PVTI_fg", status: "Fehlgeschlagen", title: "Mail: zweimal rot", body: "committet \($A)\n\nFehlversuch 2: rot"},
 {id: "PVTI_klam_xyz12", status: "In Progress", title: "Mail: Klammer", body: "Aufwand: 1 · Modell: Sonnet · wartet auf Teile"},
 {id: "PVTI_klam_offen", status: "In Progress", title: "Mail: Klammer mit offenem Teil", body: "Aufwand: 1 · Modell: Sonnet"},
 {id: "PVTI_teil_offen", status: "Todo", title: "Mail: Teil zwei (Teil von offen)", body: "x"}
]' $T/board.json > $T/x && mv $T/x $T/board.json
print -r -- "2026-11-10 | PVTI_teil_eins | Bug | Mail: Teil eins (Teil von xyz12) | ${a}" >> $T/archiv.md
print -r -- "2026-11-10 | PVTI_teil_drei | Bug | Mail: Teil drei (Teil von offen) | ${a}" >> $T/archiv.md
: > $T/folge.log
aus=$(HALO_BNR_HEUTE=2026-11-20 lauf --probe 1.1.0)
pruefe "Probe: alle Commits auf main → würde Wartet auf Prüfung, Fremdes über 7 Tagen → Zweifel, nichts geschrieben" 'zeile "^würde auf Wartet auf Prüfung setzen (wartet auf Release): PVTI_main " && zeile "^Zweifel: PVTI_fremd_alt " && ! zeile "zurück auf Todo" && [[ ! -s $T/folge.log ]]'
aus=$(HALO_BNR_HEUTE=2026-11-20 lauf 1.1.0)
pruefe "ohne Treffer, alle Commits auf main: Wartet auf Prüfung, keine Notiz" '[[ $(grep PVTI_main $T/folge.log) == "status PVTI_main pruefung " ]]'
pruefe "ohne Treffer, schon Wartet auf Prüfung: nur gezählt" '! grep -q PVTI_main_wp $T/folge.log && zeile "^wartet auf Release: PVTI_main_wp "'
pruefe "Punkt 1: Commit seit über 7 Tagen nur auf einem Zweig: nie zurück auf Todo, sondern Entscheid (Stand-Datei)" '! grep -q PVTI_fremd_alt $T/folge.log && zeile "^Zweifel: PVTI_fremd_alt .*Commit $w seit 2026-11-01 nicht auf main (über 7 Tage" && grep -q "^PVTI_fremd_alt[[:space:]]entscheid[[:space:]]" $T/stand.tsv'
pruefe "Punkt 1: Wartet auf Prüfung, Commit seit über 7 Tagen nur auf einem Zweig: Entscheid, Status unverändert" '! grep -q PVTI_fremd_wp $T/folge.log && grep -q "^PVTI_fremd_wp[[:space:]]entscheid[[:space:]]" $T/stand.tsv'
pruefe "Punkt 3: Commit nicht auf main, unter 7 Tagen: eigener Ausgang „wartet auf Zweig“, nichts geschrieben" '! grep -q PVTI_fremd_neu $T/folge.log && zeile "^wartet auf Zweig: PVTI_fremd_neu "'
pruefe "„committet“ ohne Hash und ohne statusSeit: wartet auf Zweig, nichts geschrieben" '! grep -q PVTI_ohnehash $T/folge.log && zeile "^wartet auf Zweig: PVTI_ohnehash "'
pruefe "Titel „Tests: beta 1/4“ ist keine Reihe (geschlossen)" 'grep -q "^status PVTI_teste done" $T/folge.log && ! grep -q "^notiz PVTI_teste Schritt" $T/folge.log'
pruefe "Ursache nicht belegt im Titel („nur durch Wiederholung grün“): Zweifel, nicht geschlossen" '! grep -q PVTI_unbel_titel $T/folge.log && zeile "^Zweifel: PVTI_unbel_titel .*Ursache nicht belegt"'
pruefe "Ursache nicht belegt in der Notiz („Ursache nur vermutet“): Zweifel, nicht geschlossen" '! grep -q PVTI_unbel_notiz $T/folge.log && zeile "^Zweifel: PVTI_unbel_notiz .*Ursache nicht belegt"'
pruefe "Fehlgeschlagen: unberührt, kein Zweifel" '! grep -q PVTI_fg $T/folge.log && ! zeile PVTI_fg'
pruefe "Klammer, alle Teile archiviert: Notiz und Done" '[[ $(grep PVTI_klam_xyz12 $T/folge.log | xargs) == "notiz PVTI_klam_xyz12 alle Teile erledigt, automatisch geschlossen (nach Release v1.1.0) status PVTI_klam_xyz12 done" ]]'
pruefe "Klammer mit offenem Teil: unberührt" '! grep -q PVTI_klam_offen $T/folge.log'
pruefe "Summenzeile mit wartet auf Release, wartet auf Zweig, Klammern, ohne „zurück auf Todo“" 'zeile ", wartet auf Release 2, wartet auf Zweig 2, Klammern 1" && ! zeile "zurück auf Todo"'
pruefe "Punkt 3: Summenzeile „Wartet auf Prüfung gesamt n, davon ohne Ausgang 0“" 'zeile "; Wartet auf Prüfung gesamt 2, davon ohne Ausgang 0$"'
jq '.items |= map(select(.id | test("^PVTI_(main|fremd_|ohnehash|teste|unbel_|fg|klam_|teil_offen)") | not))' $T/board.json > $T/x && mv $T/x $T/board.json

# --- Punkt 2: eine Zuordnung für alle Status (Hash im „committet“-Absatz, sonst gleicher Patch bis origin/main, sonst gleicher
#     Betreff; Hashes anderer Absätze nur bei „Wartet auf Prüfung“); Punkt 3: Auffangnetz für „Wartet auf Prüfung“ ---
cd $R
git checkout -q -b pz $G~1; git cherry-pick $G >/dev/null 2>&1; git commit -q --amend -m "Mail: auf main, vom Prüfzweig"; PZ=$(git rev-parse HEAD)   # (gleicher Patch wie G, G liegt auf main, in keinem Release)
git checkout -q -b bz v1.0.0; BZ=$(c z.txt 1 "Mail: Suche")   # (gleicher Betreff wie E im Release, anderer Patch)
git checkout -q main; RV0=$(c r.txt 1 "Mail: kommt und wird zurückgenommen"); git revert --no-edit $RV0 >/dev/null 2>&1; cd $HIER   # (auf main zurückgenommen)
e7=${E[1,7]}
jq --arg PZ ${PZ[1,7]} --arg BZ ${BZ[1,7]} --arg E $e7 --arg G ${G[1,7]} --arg W $w --arg RV ${RV0[1,7]} --arg B ${B[1,7]} '.items += [
 {id: "PVTI_p2_patch", status: "Wartet auf Prüfung", title: "Mail: Patch auf main", body: "committet auf pruef/pz (\($PZ))", statusSeit: "2026-11-01T08:00:00Z"},
 {id: "PVTI_p2_betreff", status: "Wartet auf Prüfung", title: "Mail: gleicher Betreff", body: "committet auf pruef/bz (\($BZ))", statusSeit: "2026-11-19T08:00:00Z"},
 {id: "PVTI_p2_andere", status: "Wartet auf Prüfung", title: "Mail: Hash ohne committet", body: "Zweig pruef/q, Commit \($E), gebaut"},
 {id: "PVTI_p2_vorrang", status: "Wartet auf Prüfung", title: "Mail: committet vor Stand", body: "Wo: mail.js (main \($E))\n\ncommittet auf pruef/pz (\($PZ))"},
 {id: "PVTI_n1_main", status: "Wartet auf Prüfung", title: "Mail: Stand und Commit auf main", body: "Fehlersuche, Stand \($E)\n\nZweig pruef/g, Commit \($G), gebaut"},
 {id: "PVTI_n1_zweig", status: "Wartet auf Prüfung", title: "Mail: Stand und Commit auf Zweig", body: "Fehlersuche, Stand \($E)\n\nZweig pruef/w, Commit \($W), gebaut", statusSeit: "2026-11-19T08:00:00Z"},
 {id: "PVTI_rv_ip", status: "In Progress", title: "Mail: zurückgenommen, in Arbeit", body: "committet auf main (\($RV))"},
 {id: "PVTI_rv_wp", status: "Wartet auf Prüfung", title: "Mail: zurückgenommen, gebaut", body: "committet auf main (\($RV))"},
 {id: "PVTI_n3_letzter", status: "Wartet auf Prüfung", title: "Mail: Stand, dann Abgleich", body: "Fehlersuche, Stand \($E)\n\nAbgleich 27.12.: Commit \($B) steckt im Release"},
 {id: "PVTI_p2_todo", status: "Todo", title: "Mail: Stand in der Fehlersuche", body: "Fehlersuche, Stand \($E)"},
 {id: "PVTI_p3_ohne", status: "Wartet auf Prüfung", title: "Mail: ohne Commit", body: "gebaut am Laptop, nur die Prüfung am Gerät fehlt"}
]' $T/board.json > $T/x && mv $T/x $T/board.json
: > $T/folge.log
aus=$(HALO_BNR_HEUTE=2026-11-20 lauf 1.1.0)
pruefe "Punkt 2: Zweig-Hash, gleicher Patch auf main (Tabelle bis origin/main): wartet auf Release, nicht wartet auf Zweig" 'zeile "^wartet auf Release: PVTI_p2_patch .*(${G[1,7]})" && ! grep -q PVTI_p2_patch $T/folge.log'
pruefe "Punkt 2: gleicher Betreff im Release, Patch verändert: Entscheid, nie automatisch geschlossen" 'zeile "^Zweifel: PVTI_p2_betreff .*gleicher Betreff im Release als $e7" && ! grep -q PVTI_p2_betreff $T/folge.log'
pruefe "Punkt 2: Wartet auf Prüfung, Hash nur außerhalb „committet“ im Release: Entscheid, nicht geschlossen" 'zeile "^Zweifel: PVTI_p2_andere .*Commit $e7 steckt im Release, steht aber in keinem" && ! grep -q PVTI_p2_andere $T/folge.log'
pruefe "Punkt 2: „committet“-Hash geht vor einem Hash aus einem anderen Absatz („main <Hash>“ als Stand)" 'zeile "^wartet auf Release: PVTI_p2_vorrang " && ! zeile "^Zweifel: PVTI_p2_vorrang "'
pruefe "Nachbesserung 1: außerhalb „committet“: Commit auf main geht vor Release-Stand → wartet auf Release" 'zeile "^wartet auf Release: PVTI_n1_main .*(${G[1,7]})" && ! zeile "^Zweifel: PVTI_n1_main "'
pruefe "Nachbesserung 1: außerhalb „committet“: Commit nur auf einem Zweig geht vor Release-Stand → wartet auf Zweig" 'zeile "^wartet auf Zweig: PVTI_n1_zweig .*($w)" && ! zeile "^Zweifel: PVTI_n1_zweig "'
pruefe "Nachbesserung b1: Commit auf main zurückgenommen, In Progress: unverändert, nicht „wartet auf Release“" '! zeile PVTI_rv_ip && ! grep -q PVTI_rv_ip $T/folge.log'
pruefe "Nachbesserung b1: Commit auf main zurückgenommen, Wartet auf Prüfung: Entscheid „auf main zurückgenommen“" 'zeile "^Zweifel: PVTI_rv_wp .*Commit ${RV0[1,7]} auf main zurückgenommen" && ! zeile "^wartet auf Release: PVTI_rv_wp "'
pruefe "Nachbesserung b3: mehrere Release-Hashes außerhalb „committet“: der letzte (Abgleich) wird genannt" 'zeile "^Zweifel: PVTI_n3_letzter .*Commit ${B[1,7]} steckt im Release"'
pruefe "Punkt 2: Todo, Hash nur außerhalb „committet“ („Stand …“): unberührt" '! zeile PVTI_p2_todo && ! grep -q PVTI_p2_todo $T/folge.log $T/stand.tsv'
pruefe "Punkt 3: Wartet auf Prüfung ohne jeden Commit: Auffangnetz, Entscheid in der Stand-Datei" 'zeile "^Zweifel: PVTI_p3_ohne .*Auffangnetz" && grep -q "^PVTI_p3_ohne[[:space:]]entscheid[[:space:]]" $T/stand.tsv'
pruefe "Punkt 3: jeder Eintrag „Wartet auf Prüfung“ hat einen Ausgang" 'zeile "; Wartet auf Prüfung gesamt [0-9]*, davon ohne Ausgang 0$" && ! zeile "ohne Ausgang:"'
jq '.items |= map(select(.id | test("^PVTI_p[23]_") | not))' $T/board.json > $T/x && mv $T/x $T/board.json

# --- Nachbesserung 3: AUFTRAG an den director je Text UND Lage (Grund, Hash der Stand-Datei) einmal, ohne Datum ---
aus=$(HALO_BNR_HEUTE=2027-01-10 lauf 1.1.0)
pruefe "Nachbesserung 3: überfälliger Entscheid geht an den director" 'zeile "^TROCKEN: an_neon AUFTRAG: .*Mail: Liste Teil C (entscheid"'
aus=$(HALO_BNR_HEUTE=2027-01-11 lauf 1.1.0)
pruefe "Nachbesserung 3: gleicher Text, gleiche Lage, anderer Tag: kein zweiter Auftrag" '! zeile "AUFTRAG.*Mail: Liste Teil C"'
jq '(.items[] | select(.id == "PVTI_todo") | .status) = "In Progress"' $T/board.json > $T/x && mv $T/x $T/board.json
aus=$(HALO_BNR_HEUTE=2027-01-11 lauf 1.1.0)
pruefe "Nachbesserung 3: Text gleich, Grund geändert (Status Todo → In Progress): neuer Auftrag" 'zeile "^TROCKEN: an_neon AUFTRAG: .*Mail: Liste Teil C (entscheid"'

# --- Board-Zeile im Commit (OKoEM, Maintainer 27.12.2026): Treffer über „Board: PVTI_…“ auch bei Todo und ohne „committet“,
#     nach Rebase mit neuem Hash; „teilweise“ schließt nie; Rücknahme zählt als zurückgenommen; Betreff „Board: …“ trifft nie;
#     Schutzregeln bleiben ---
jq '.items |= map(select(.id == "PVTI_todo" | not))' $T/board.json > $T/x && mv $T/x $T/board.json   # (aus Nachbesserung 3)
cd $R
bc() { print -r -- $2 >> $1; git add $1; git commit -q -m $3 -m $4; git rev-parse HEAD }
git checkout -q -b bzweig v1.1.0; BZ1=$(bc bz1.txt 1 "Mail: Board-Zeile, gebaut auf Zweig" "Board: PVTI_bz_todo"); git checkout -q main
git cherry-pick $BZ1 >/dev/null 2>&1; BZ1M=$(git rev-parse HEAD)   # (Rebase: neuer Hash, gleicher Patch)
BZT=$(bc bz2.txt 1 "Mail: erster Teil" "Board: PVTI_bz_teil, teilweise")
BZR=$(bc bz3.txt 1 "Mail: kommt und geht" "Board: PVTI_bz_rv"); git revert --no-edit $BZR >/dev/null 2>&1
git commit -q --allow-empty -m "Board: Teile für PVTI_bz_betreff im Betreff"   # (alte Form: Thema „Board: …“, nie ein Treffer)
BZM=$(bc bz4.txt 1 "Mail: zwei Einträge" "Board: PVTI_bz_m1, PVTI_bz_m2")
BZS=$(bc bz5.txt 1 "Mail: Schutzfälle" "Board: PVTI_bz_ok, PVTI_bz_rest, PVTI_bz_bild, PVTI_bz_rueck, PVTI_bz_frueh, PVTI_bz_obenrest")
git tag v1.2.0
BZN=$(bc bz6.txt 1 "Mail: nach dem Release" "Board: PVTI_bz_main")   # (auf main, in keinem Release)
cd $HIER
jq '.items += [
 {id: "PVTI_bz_todo", status: "Todo", title: "Mail: Todo ohne committet", body: "Wo: Mail\n\nIst: Liste bleibt leer"},
 {id: "PVTI_bz_teil", status: "In Progress", title: "Mail: teilweise", body: "Wo: Mail"},
 {id: "PVTI_bz_rv", status: "Wartet auf Prüfung", title: "Mail: zurückgenommen", body: "Wo: Mail"},
 {id: "PVTI_bz_betreff", status: "Todo", title: "Mail: nur Betreff", body: "Wo: Mail"},
 {id: "PVTI_bz_m1", status: "In Progress", title: "Mail: eins von zwei", body: "Wo: Mail"},
 {id: "PVTI_bz_m2", status: "Wartet auf Prüfung", title: "Mail: zwei von zwei", body: "Wo: Mail"},
 {id: "PVTI_bz_ok", status: "Wartet auf OK", title: "Mail: wartet auf OK", body: "Wo: Mail"},
 {id: "PVTI_bz_rest", status: "Todo", title: "Mail: mit Rest", body: "Wo: Mail\n\nRest: Dunkelmodus"},
 {id: "PVTI_bz_bild", status: "In Progress", title: "Mail: Bildabnahme", body: "Wo: Mail\n\nAbnahme designer offen, Bilder Mo"},
 {id: "PVTI_bz_main", status: "In Progress", title: "Mail: auf main", body: "Wo: Mail"},
 {id: "PVTI_bz_rueck", status: "Todo", title: "Mail: zurückgegeben", body: "Wo: Mail\n\ncommittet auf pruef/g\n\nFehlversuch 1: rot im Gruppentest, zurück auf Todo"},
 {id: "PVTI_bz_obenrest", status: "In Progress", title: "Mail: Rest weiter oben", body: "Wo: Mail\n\nDunkelmodus noch nicht angepasst\n\nGeprüft am Mac, hell"}
]' $T/board.json > $T/x && mv $T/x $T/board.json
: > $T/folge.log
aus=$(HALO_BNR_HEUTE=2026-11-20 lauf --probe 1.2.0)
pruefe "Board-Zeile, Probe: Todo ohne „committet“, Rebase mit neuem Hash → würde schließen (Hash auf main)" 'zeile "^würde schließen: PVTI_bz_todo .*(${BZ1M[1,7]})" && [[ ! -s $T/folge.log ]]'
aus=$(HALO_BNR_HEUTE=2026-11-20 lauf 1.2.0)
pruefe "Board-Zeile: Todo nach Rebase geschlossen (Notiz, Done mit neuem Hash)" 'grep -q "^notiz PVTI_bz_todo erledigt in v1.2.0 (${BZ1M[1,7]})" $T/folge.log && grep -q "^status PVTI_bz_todo done ${BZ1M[1,7]}$" $T/folge.log'
pruefe "Board-Zeile: „teilweise“ schließt nie" '! grep -q PVTI_bz_teil $T/folge.log $T/stand.tsv'
pruefe "Board-Zeile: zurückgenommen → nicht geschlossen, Entscheid „zurückgenommen“" '! grep -q PVTI_bz_rv $T/folge.log && zeile "^Zweifel: PVTI_bz_rv .*mit Board-Zeile zurückgenommen"'
pruefe "Board-Zeile: Betreff „Board: … PVTI_…“ trifft nicht" '! grep -q PVTI_bz_betreff $T/folge.log $T/stand.tsv && ! zeile PVTI_bz_betreff'
pruefe "Board-Zeile: zwei Kennungen in einer Zeile → beide geschlossen" 'grep -q "^status PVTI_bz_m1 done ${BZM[1,7]}$" $T/folge.log && grep -q "^status PVTI_bz_m2 done ${BZM[1,7]}$" $T/folge.log'
pruefe "Board-Zeile: Wartet auf OK bleibt unberührt" '! grep -q PVTI_bz_ok $T/folge.log && zeile "^unberührt (Wartet auf OK): PVTI_bz_ok "'
pruefe "Board-Zeile: Todo mit „Rest:“ bleibt still offen" '! grep -q PVTI_bz_rest $T/folge.log $T/stand.tsv'
pruefe "Board-Zeile: „Abnahme designer offen“ → Entscheid, nicht geschlossen" '! grep -q PVTI_bz_bild $T/folge.log && zeile "^Zweifel: PVTI_bz_bild .*Sperre"'
pruefe "Board-Zeile: Commit nur auf main → Wartet auf Prüfung (wartet auf Release)" '[[ $(grep PVTI_bz_main $T/folge.log) == "status PVTI_bz_main pruefung " ]]'
pruefe "Nachbesserung 1a: Todo, nach dem Commit zurückgegeben (Fehlversuch): still offen, nicht geschlossen" '! grep -q PVTI_bz_rueck $T/folge.log $T/stand.tsv && ! zeile PVTI_bz_rueck'
pruefe "Nachbesserung 2: nur Board-Zeile, Rest im vorletzten Absatz: Entscheid statt Schließen" '! grep -q PVTI_bz_obenrest $T/folge.log && zeile "^Zweifel: PVTI_bz_obenrest .*offener Rest"'
# Nachbesserung 1b: Todo, Commit mit Board-Zeile nur in einem früheren Release (v1.2.0), Lauf für v1.3.0: Entscheid, nie schließen
git -C $R tag v1.3.0
jq '.items += [{id: "PVTI_bz_frueh", status: "Todo", title: "Mail: wieder geöffnet", body: "Wo: Mail"}]' $T/board.json > $T/x && mv $T/x $T/board.json
: > $T/folge.log
aus=$(HALO_BNR_HEUTE=2026-11-20 lauf 1.3.0)
pruefe "Nachbesserung 1b: Todo, Commit nur in einem früheren Release: nicht geschlossen, Entscheid „wieder geöffnet?“" '! grep -q PVTI_bz_frueh $T/folge.log && zeile "^Zweifel: PVTI_bz_frueh .*früheren Release enthalten: wieder geöffnet?"'
# --- OKoEM Schritt 2: Lage (--lage, nur lesen), Sperre in der Gruppenwahl, Status folgt der Lage in tests/lauf.sh, Zahlen ---
cd $R
git checkout -q -b neben-l2 main; bc lv.txt 1 "Adressbuch: gebaut, dann zurückgegeben" "Board: PVTI_lgGNMK1, PVTI_lgGNMG1, PVTI_lgLAUF1, PVTI_lgFVNEU, PVTI_lgFVURS, PVTI_lgABNHG, PVTI_lgABNRS, PVTI_lgAUFZT" >/dev/null; git checkout -q main
git checkout -q -b neben-l1 main; LZ=$(bc lz.txt 1 "Adressbuch: gebaut, nur auf Zweig" "Board: PVTI_lgZW001, PVTI_lgRG001, PVTI_lgIA001"); git checkout -q main
LM=$(bc lm.txt 1 "Adressbuch: auf main, dann Gruppe zurück" "Board: PVTI_lgRV001")
git revert --no-commit $LM >/dev/null 2>&1; git commit -q -m "Gruppe: vorerst zurückgenommen, weil die CI rot war (tests/gruppe-nach-main.zsh)" -m "This reverts commit $LM."
mkdir -p extension; print 1 > extension/p.js; git add extension; git commit -q -m "Mail: Produkt ohne Zeile"
print 2 >> extension/p.js; git add extension; git commit -q -m "Mail: Produkt mit Zeile" -m "Board: PVTI_lgPR001"
cd $HIER
jq '.items += [
 {id: "PVTI_lgZW001", status: "Todo", title: "Adressbuch: gebaut, Todo", body: "Wo: Adressbuch\n\nAufwand: 2 · Modell: Sonnet"},
 {id: "PVTI_lgRG001", status: "Todo", title: "Adressbuch: abgelehnt", body: "Wo: Adressbuch\n\nAufwand: 2 · Modell: Sonnet\n\nAbnahme: Mangel – Rand 2 px zu breit"},
 {id: "PVTI_lgIA001", status: "In Progress", title: "Adressbuch: gerade in Arbeit", body: "Wo: Adressbuch\n\nAufwand: 2 · Modell: Sonnet"},
 {id: "PVTI_lgRV001", status: "Wartet auf Prüfung", title: "Adressbuch: zurückgenommen", body: "Wo: Adressbuch"},
 {id: "PVTI_lgKN001", status: "Todo", title: "Adressbuch: ohne Commit", body: "Wo: Adressbuch\n\nAufwand: 2 · Modell: Sonnet"},
# Rückgabe-Vermerke aller Stellen, die „arbeit“ oder „todo“ setzen (Wortlaut aus dem jeweiligen Skript; director 27.12.2026)
 {id: "PVTI_lgGNMK1", status: "In Progress", title: "Adressbuch: Rückgabe GNMK1", body: "Wo: Adressbuch\n\nAufwand: 2 · Modell: Sonnet\n\ncommittet, wartet auf Push/CI (abcdef1)\n\n**27.12.2026 18:00:** Gruppe pruef/gruppe-20261227-1 ließ sich nicht konfliktfrei auf main nachziehen: zurück ohne Fehlversuch (Bauplan Lücke 10), Zweig bleibt stehen."},
 {id: "PVTI_lgGNMG1", status: "In Progress", title: "Adressbuch: Rückgabe GNMG1", body: "Wo: Adressbuch\n\nAufwand: 2 · Modell: Sonnet\n\ncommittet, wartet auf Push/CI (abcdef1)\n\n**27.12.2026 18:00:** Gruppe pruef/gruppe-20261227-1 auf main rot, kein Verursacher: ganze Gruppe zurückgenommen (ohne Fehlversuch, Bauplan Lücke 10); die Änderung liegt auf pruef/gruppe-20261227-1-zurueck (Commit abcdef1)."},
 {id: "PVTI_lgLAUF1", status: "In Progress", title: "Adressbuch: Rückgabe LAUF1", body: "Wo: Adressbuch\n\nAufwand: 2 · Modell: Sonnet\n\ncommittet, wartet auf Push/CI (abcdef1)\n\n**27.12.2026 18:00:** Bau-Runde der Schleife ohne Ergebnis: zurück ohne Fehlversuch."},
 {id: "PVTI_lgFVNEU", status: "In Progress", title: "Adressbuch: Rückgabe FVNEU", body: "Wo: Adressbuch\n\nAufwand: 2 · Modell: Sonnet\n\ncommittet, wartet auf Push/CI (abcdef1)\n\nFehlversuch 1: Rücknahme, Release-CI rot (Lauf 1), Änderung auf pruef/rot-x (rot-nebenzweig, 27.12.2026 18:00)"},
 {id: "PVTI_lgFVURS", status: "Todo", title: "Adressbuch: Rückgabe FVURS", body: "Wo: Adressbuch\n\nAufwand: 2 · Modell: Sonnet\n\ncommittet, wartet auf Push/CI (abcdef1)\n\nUrsache gefunden (27.12.2026 18:00): Prüfung wartete zu kurz. Fehlversuch-Zähler: 0"},
 {id: "PVTI_lgABNHG", status: "In Progress", title: "Adressbuch: Rückgabe ABNHG", body: "Wo: Adressbuch\n\nAufwand: 2 · Modell: Sonnet\n\ncommittet, wartet auf Push/CI (abcdef1)\n\nzurück auf In Progress: Abnahme-Urteil offen (Urteil Mangel/Rest ohne Statuswechsel und ohne Nachbau; Abnahme je Lauf, 2026-12-27 18:00)"},
 {id: "PVTI_lgABNRS", status: "In Progress", title: "Adressbuch: Rückgabe ABNRS", body: "Wo: Adressbuch\n\nAufwand: 2 · Modell: Sonnet\n\ncommittet, wartet auf Push/CI (abcdef1)\n\nAbnahme: Rest offen – Abstand unten (geprüft: Höhe; Abnahme je Lauf, abc1234, 2026-12-27)"},
 {id: "PVTI_lgAUFZT", status: "Todo", title: "Adressbuch: Rückgabe AUFZT", body: "Wo: Adressbuch\n\nAufwand: 2 · Modell: Sonnet\n\ncommittet, wartet auf Push/CI (abcdef1)\n\nzurück auf Todo (Entscheid nach Release v1.2.0): Rest nicht gebaut"}
]' $T/board.json > $T/x && mv $T/x $T/board.json
cp $T/board.json $T/board.lage.json; : > $T/folge.log
aus=$(lauf --lage); rc=$?
lz() { print -r -- $aus | awk -F'\t' -v i=$1 '$1 == i { print $3 " " $5 " " $6 " " $8 }' }
pruefe "Lage: Exitcode 0, schreibt nichts" '(( rc == 0 )) && [[ ! -s $T/folge.log ]] && cmp -s $T/board.json $T/board.lage.json'
pruefe "Lage: Commit nur auf einem Zweig → zweig <Name>" '[[ $(lz PVTI_lgZW001) == "zweig neben-l1 - -" ]]'
pruefe "Lage: Abnahme-Urteil Mangel nach dem Commit → Rückgabe vermerkt" '[[ $(lz PVTI_lgRG001) == "zweig neben-l1 - rueckgabe" ]]'
pruefe "Lage: Commit auf main, danach Gruppen-Rücknahme → zurueck, nicht main (Fall 23.12.)" '[[ $(lz PVTI_lgRV001) == "zurueck - - -" ]]'
pruefe "Lage: ohne Commit mit Zeile → kein" '[[ $(lz PVTI_lgKN001) == "kein - - -" ]]'
pruefe "Lage: im Release mit „teilweise“ → release, teilweise" '[[ $(lz PVTI_bz_teil) == "release - teilweise -" ]]'
pruefe "Lage: Betreff „Board: … PVTI_…“ zählt nicht → kein" '[[ $(lz PVTI_bz_betreff) == "kein - - -" ]]'
# Gruppenwahl (tests/gruppe-waehlen.zsh): gebauter Todo-Eintrag nicht wählbar, mit Grund; zurückgegebener bleibt wählbar
: > $T/in-arbeit.leer
gw=$(HALO_GW_BOARD=$T/board.json HALO_SPACES_REPO=$R HALO_IN_ARBEIT=$T/in-arbeit.leer HALO_NICHT_WAEHLBAR=$T/nw.tsv HALO_VORRANG=$T/keine \
  HALO_GW_VERBRAUCH=$T/keine HALO_LAUF_CONF=$HIER/lauf.conf HALO_BNR_BOARD=false zsh $HIER/gruppe-waehlen.zsh --frei 100 --phase tag --bis 20:30 2>&1)
pruefe "Gruppenwahl: gebauter Todo-Eintrag (Commit mit Board-Zeile auf Zweig) nicht wählbar, Grund im Protokoll" 'print -r -- $gw | grep -q "^nicht wählbar ZW001 .*schon gebaut auf neben-l1 (Commit ${LZ[1,8]}, Board-Zeile)" && grep -q "^PVTI_lgZW001	L	" $T/nw.tsv'
pruefe "Gruppenwahl: zurückgegebener Eintrag (Abnahme: Mangel) bleibt wählbar" '! print -r -- $gw | grep -q "RG001 .*schon gebaut" && ! grep -q "^PVTI_lgRG001	L" $T/nw.tsv'
pruefe "Gruppenwahl: Commit auf main zurückgenommen → nicht gesperrt" '! grep -q "^PVTI_lgRV001	L" $T/nw.tsv'
gw=$(HALO_GW_BOARD=$T/board.json HALO_SPACES_REPO=$T/keins HALO_IN_ARBEIT=$T/in-arbeit.leer HALO_NICHT_WAEHLBAR=$T/nw2.tsv HALO_VORRANG=$T/keine \
  HALO_GW_VERBRAUCH=$T/keine HALO_LAUF_CONF=$HIER/lauf.conf zsh $HIER/gruppe-waehlen.zsh --frei 100 --phase tag --bis 20:30 2>&1); rc=$?
pruefe "Gruppenwahl: Lage nicht lesbar → eine Zeile, nichts gesperrt, Wahl läuft" '(( rc == 0 )) && print -r -- $gw | grep -q "Baubar-Prüfung L übersprungen" && ! grep -q "	L	" $T/nw2.tsv'
# Status folgt der Lage (Funktionen aus tests/lauf.sh mit Attrappen für board, log, jetzt)
LOG=$T/lauf.log PFX=$T/lauf REPO=$R BNR_SKRIPT=$HIER/board-nach-release.zsh IN_ARBEIT=$T/in-arbeit.tsv BOARD_ZEILE_AB=2000-01-01
printf '%s\tPVTI_lgIA001\tAdressbuch: gerade in Arbeit\t1\tneben-l1\t/x\tlauf\n' $(date +%s) > $IN_ARBEIT
board() { print -r -- "board $*" >> $T/lf.log }; log() { print -r -- "$*" >> $LOG }; jetzt() { date +%s }
eval "$(sed -n '/^lage_lesen() {/,/^}/p;/^lage_folgen() {/,/^}/p;/^lage_zahlen() {/,/^}/p' $HIER/lauf.sh)"
: > $T/lf.log; lage_folgen
pruefe "Schleife: Todo mit Commit auf Zweig → Wartet auf Prüfung (Notiz, Status)" 'grep -q "^board status PVTI_lgZW001 pruefung$" $T/lf.log && grep -q "^board notiz PVTI_lgZW001 .*Status folgt der Lage" $T/lf.log'
cp $T/lf.log $T/lf.erst.log
pruefe "Schleife: nie nach Rückgabe, nie bei teilweise, nie in Arbeit (in-arbeit.tsv), nie zurückgenommen" '! grep -qE "PVTI_(lgRG001|bz_teil|lgIA001|lgRV001)" $T/lf.log'
: > $T/lf.log
( HALO_BNR_BOARD=false; export HALO_BNR_BOARD; lage_folgen )
pruefe "Rückgabe erkannt, wählbar, nicht auf Wartet auf Prüfung: gruppe-nach-main.zsh, Konflikt beim Nachziehen (auch nach abgelehntem Push)" '[[ $(lz PVTI_lgGNMK1) == "zweig neben-l2 - rueckgabe" ]] && ! grep -q "^PVTI_lgGNMK1	L" $T/nw.tsv && ! grep -q PVTI_lgGNMK1 $T/lf.erst.log'
pruefe "Rückgabe erkannt, wählbar, nicht auf Wartet auf Prüfung: gruppe-nach-main.zsh, ganze Gruppe zurück" '[[ $(lz PVTI_lgGNMG1) == "zweig neben-l2 - rueckgabe" ]] && ! grep -q "^PVTI_lgGNMG1	L" $T/nw.tsv && ! grep -q PVTI_lgGNMG1 $T/lf.erst.log'
pruefe "Rückgabe erkannt, wählbar, nicht auf Wartet auf Prüfung: lauf.sh, Bau-Runde ohne Ergebnis" '[[ $(lz PVTI_lgLAUF1) == "zweig neben-l2 - rueckgabe" ]] && ! grep -q "^PVTI_lgLAUF1	L" $T/nw.tsv && ! grep -q PVTI_lgLAUF1 $T/lf.erst.log'
pruefe "Rückgabe erkannt, wählbar, nicht auf Wartet auf Prüfung: fehlversuch.zsh neu (auch über rot-nebenzweig.sh und spar-aufwand.zsh fehlversuch)" '[[ $(lz PVTI_lgFVNEU) == "zweig neben-l2 - rueckgabe" ]] && ! grep -q "^PVTI_lgFVNEU	L" $T/nw.tsv && ! grep -q PVTI_lgFVNEU $T/lf.erst.log'
pruefe "Rückgabe erkannt, wählbar, nicht auf Wartet auf Prüfung: fehlversuch.zsh ursache gefunden (zurück auf Todo)" '[[ $(lz PVTI_lgFVURS) == "zweig neben-l2 - rueckgabe" ]] && ! grep -q "^PVTI_lgFVURS	L" $T/nw.tsv && ! grep -q PVTI_lgFVURS $T/lf.erst.log'
pruefe "Rückgabe erkannt, wählbar, nicht auf Wartet auf Prüfung: abnahme-je-lauf.zsh, Hänger" '[[ $(lz PVTI_lgABNHG) == "zweig neben-l2 - rueckgabe" ]] && ! grep -q "^PVTI_lgABNHG	L" $T/nw.tsv && ! grep -q PVTI_lgABNHG $T/lf.erst.log'
pruefe "Rückgabe erkannt, wählbar, nicht auf Wartet auf Prüfung: abnahme-je-lauf.zsh, Rest offen" '[[ $(lz PVTI_lgABNRS) == "zweig neben-l2 - rueckgabe" ]] && ! grep -q "^PVTI_lgABNRS	L" $T/nw.tsv && ! grep -q PVTI_lgABNRS $T/lf.erst.log'
pruefe "Rückgabe erkannt, wählbar, nicht auf Wartet auf Prüfung: aufraeumen-nach-release.zsh, zurück auf Todo" '[[ $(lz PVTI_lgAUFZT) == "zweig neben-l2 - rueckgabe" ]] && ! grep -q "^PVTI_lgAUFZT	L" $T/nw.tsv && ! grep -q PVTI_lgAUFZT $T/lf.erst.log'
pruefe "Schleife: Lage nicht lesbar → nichts gesetzt, eine Protokollzeile" '[[ ! -s $T/lf.log ]] && grep -q "^Lage nicht lesbar" $LOG'
git -C $R update-ref refs/remotes/origin/main main   # (der Klon der Schleife hat origin/main)
z=$(lage_zahlen)
git -C $R update-ref -d refs/remotes/origin/main
pruefe "Bericht: „Status passt nicht zur Lage: n“ (ZW001 Todo auf Zweig, RV001 und bz_rv Wartet auf Prüfung zurückgenommen; IA001 in Arbeit zählt nicht)" '[[ $z == *"Status passt nicht zur Lage: 3"* ]]'
pruefe "Bericht: „Produkt-Commits ohne Board-Zeile: 1“ (extension/ ohne Zeile)" '[[ $z == *"Produkt-Commits ohne Board-Zeile: 1 (seit 2000-01-01)"* ]]'
f=$(sed -n '/^if ! nachziehen; then/,/^fi/p;/nachziehen || {/p' $HIER/gruppe-nach-main.zsh)
pruefe "gruppe-nach-main.zsh: beide Konfliktwege (erster Versuch und nach abgelehntem Push) schreiben den Rückgabe-Vermerk" '[[ $(grep -c konflikt_zurueck <<< $f) == 2 ]] && sed -n "/^konflikt_zurueck() {/,/^}/p" $HIER/gruppe-nach-main.zsh | grep -q "notiz .*zurück ohne Fehlversuch"'
jq '.items |= map(select(.id | startswith("PVTI_lg") | not))' $T/board.json > $T/x && mv $T/x $T/board.json
jq '.items |= map(select(.id | startswith("PVTI_bz_") | not))' $T/board.json > $T/x && mv $T/x $T/board.json

# --- Board nicht lesbar: nichts schließen, Meldung an neon, Exitcode 1 ---
mv $T/board.json $T/board.weg; : > $T/folge.log
aus=$(lauf 1.1.0); rc=$?
pruefe "Board nicht lesbar: Exitcode 1, nichts geschrieben" '(( rc == 1 )) && [[ ! -s $T/folge.log ]] && zeile "Board nicht lesbar"'
pruefe "Board nicht lesbar: Meldung an neon" 'zeile "^TROCKEN: an_neon \[board-nach-release\] v1.1.0: Board nicht lesbar"'
pruefe "Board nicht lesbar, Ausgabe ohne „FEHLER“ (Morgenbrief hält das Release sonst für gescheitert)" '! zeile "FEHLER"'
aus=$(lauf --probe 1.1.0); rc=$?
pruefe "Board nicht lesbar, Probe: keine Meldung an neon" '(( rc == 1 )) && ! zeile "an_neon"'
print -r -- '{"fehler": 1}' > $T/board.json
aus=$(lauf 1.1.0); rc=$?
pruefe "Export ohne items: nicht lesbar, nichts geschrieben" '(( rc == 1 )) && [[ ! -s $T/folge.log ]] && zeile "Export ohne items"'

# --- Schreiben scheitert: Status nicht ohne Notiz, Meldung an neon ---
mv $T/board.weg $T/board.json
jq --arg A ${A[1,7]} '.items += [{id: "PVTI_schreib", status: "In Progress", title: "Mail: schreib", body: "committet \($A)"}]' $T/board.json > $T/x && mv $T/x $T/board.json
sed -i '' 's/^  notiz) /  notiz) [[ $2 == PVTI_schreib ]] \&\& { print -u2 "Notiz ließ sich nicht anhängen"; exit 1 }; /' $T/board.sh
aus=$(lauf 1.1.0); rc=$?
pruefe "Schreibfehler: kein Status ohne Notiz, Exitcode 1, an neon" '(( rc == 1 )) && ! grep -q "^status PVTI_schreib" $T/folge.log && zeile "nicht geschrieben 1" && zeile "TROCKEN: an_neon .*Schreibvorgänge"'

# --- falscher Aufruf ---
aus=$(lauf 1.1); rc=$?
pruefe "Aufruf ohne x.y.z: Exitcode 2" '(( rc == 2 ))'

(( FEHLER )) && { print "board_nach_release_test: FEHLER"; exit 1 }
print "board_nach_release_test: alle Fälle grün"
