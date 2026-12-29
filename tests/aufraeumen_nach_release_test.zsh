#!/bin/zsh
# Prüfung von tests/aufraeumen-nach-release.zsh ohne Claude, ohne Netz, im Wegwerf-Ordner: kleines Git-Repo mit zwei
# Release-Tags und einem Nebenzweig, Attrappen für tests/board.sh ($T/board.json; notiz hängt an, status done entfernt den
# Eintrag wie das Archivieren), gh ($T/issues.json; issue close schließt und merkt den Kommentar) und claude (schreibt
# $T/antwort in die Ergebnisdatei aus dem Prompt, führt $T/claude-hook aus), Kontingent, Uhrzeit und „neon frei“ über
# Umgebungsvariablen, Stand-Datei von tests/board-nach-release.zsh in $T, an_neon nur ausgegeben (HALO_PUSH_TROCKEN). Das echte Board, GitHub und Claude
# werden nie aufgerufen. Aufruf: zsh tests/aufraeumen_nach_release_test.zsh → je Fall OK/FEHLER, Exitcode 1 bei einem Fehler.
emulate -L zsh
HIER=${0:A:h}
T=$(mktemp -d) || exit 1
trap 'rm -rf $T' EXIT
FEHLER=0
ok() { print "OK      $1" }
fehler() { print "FEHLER  $1${2:+ – $2}"; FEHLER=1 }
pruefe() { local n=$1; shift; if eval "$@" >/dev/null 2>&1; then ok $n; else fehler $n; fi }

# --- Repo: S v1.0.0, A, B v1.1.0, X danach auf main; Y nur auf einem Nebenzweig ---
R=$T/repo; mkdir -p $R; cd $R
git init -q -b main . && git config user.email t@t && git config user.name t
c() { print -r -- $2 >> $1; git add $1; git commit -q -m $3; git rev-parse --short=7 HEAD }
S=$(c a.txt 0 "Start"); git tag v1.0.0
A=$(c a.txt 1 "Mail: Fehler A")
B=$(c b.txt 1 "Kalender: Fehler B")
git tag v1.1.0
X=$(c x.txt 1 "Mail: nach dem Release")
git checkout -q -b neben v1.1.0; Y=$(c y.txt 1 "Nebenzweig"); git checkout -q main
mkdir -p dist; print -l "version=1.1.0" "test=CI-Lauf 1 für abc grün: Linux, Mac" > dist/release-1.1.0.ok
cd $HIER

# --- Attrappen ---
cat > $T/board.sh <<'ENDE'
B=${0:h}/board.json
case $1 in
  export) [[ -r $B ]] || { print -u2 "FEHLER: Board nicht lesbar"; exit 1 }; cat $B ;;
  notiz) print -r -- "notiz $2 $3" >> ${0:h}/folge.log
         jq --arg i $2 --arg t $3 '(.items[] | select(.id == $i) | .body) += "\n\n" + $t' $B > $B.neu && mv $B.neu $B ;;
  status) print -r -- "status $2 $3 $4" >> ${0:h}/folge.log
         if [[ $3 == done ]]; then jq --arg i $2 'del(.items[] | select(.id == $i))' $B > $B.neu && mv $B.neu $B
         else typeset -A S=(todo Todo arbeit "In Progress" pruefung "Wartet auf Prüfung" ok "Wartet auf OK")   # (wie board.sh)
           jq --arg i $2 --arg s "$S[$3]" '(.items[] | select(.id == $i) | .status) = $s' $B > $B.neu && mv $B.neu $B; fi ;;
  neu) print -r -- "neu $2 $3 $4" >> ${0:h}/folge.log
       [[ $3 == *Fehlschlag* ]] && { print -u2 "FEHLER: Eintrag ließ sich nicht anlegen"; exit 1 }
       print -r -- "PVTI_neuabc12  neu: $3" ;;
  *) exit 2 ;;
esac
ENDE
cat > $T/gh.sh <<'ENDE'
D=${0:h} I=${0:h}/issues.json
[[ -e $D/gh-kaputt ]] && { print -u2 "HTTP 502"; exit 1 }
case "$1 $2" in
  "issue list") print -r -- "gh $*" >> $D/gh.args; cat $I ;;
  "issue view") jq -r --argjson n $3 'if any(.[]; .number == $n) then "OPEN" else "CLOSED" end' $I ;;
  "issue close") n=$3; shift 3
         while (( $# )); do [[ $1 == --comment ]] && k=$2; [[ $1 == --reason ]] && r=$2; shift; done
         print -r -- "close #$n $r $k" >> $D/folge.log
         jq --argjson n $n 'map(select(.number != $n))' $I > $I.neu && mv $I.neu $I ;;
  *) print -u2 "unerwartet: gh $*"; print -r -- "UNERWARTET gh $*" >> $D/folge.log; exit 2 ;;
esac
ENDE
cat > $T/claude.sh <<'ENDE'
D=${0:h}
print -r -- "$*" > $D/claude.args
print -r -- x >> $D/claude.runden
print -r -- "$PWD" > $D/claude.pwd
p=${@[-1]}
print -r -- $p > $D/claude.prompt
e=$(print -r -- $p | sed -n 's/^Ergebnisdatei: //p')
[[ -r $D/antwort ]] && cp $D/antwort $e
[[ -r $D/claude-hook ]] && zsh $D/claude-hook
print "fertig"
ENDE
jq -n --arg S $S --arg A $A --arg X $X --arg Y $Y '{items: [
 {id: "PVTI_a", status: "Todo", title: "Mail: Fehler A", body: "Wo: Mail"},
 {id: "PVTI_s", status: "In Progress", title: "Mail: früher behoben", body: "committet (\($S))"},
 {id: "PVTI_x", status: "Todo", title: "Mail: nach dem Release", body: "x"},
 {id: "PVTI_y", status: "Todo", title: "Mail: Nebenzweig", body: "y"},
 {id: "PVTI_r", status: "Todo", title: "Kalender: Reihe 2/5", body: "Schritt 2"},
 {id: "PVTI_m", status: "Todo", title: "Optik: Frage", body: "Grau?"},
 {id: "PVTI_o", status: "Todo", title: "Adressbuch: offen", body: "noch nichts"},
 {id: "PVTI_g", status: "Todo", title: "Mail: geändert", body: "vorher"},
 {id: "PVTI_abg", status: "In Progress", title: "Optik: abgenommen", body: "committet (\($A)); zur Abnahme 2026-11-18\n\nabgenommen 2026-11-20"},
 {id: "PVTI_ok", status: "Wartet auf OK", title: "Ablauf: wartet", body: "?"},
 {id: "PVTI_pau", status: "Pausiert", title: "Ablauf: zurückgestellt", body: "?"},
 {id: "PVTI_bew", status: "Todo", title: "Ablauf: bewusst", body: "Frage\n\nWartet bewusst bis 6.12.2026 (Maintainer)"},
 {id: "PVTI_abn", status: "In Progress", title: "Optik: Abnahme offen", body: "committet (\($A)); zur Abnahme 2026-11-18"},
 {id: "PVTI_rst12", status: "In Progress", title: "Mail: mit Rest", body: "committet (\($A))\n\nOffen: Dunkelmodus"},
 {id: "PVTI_rsx", status: "In Progress", title: "Mail: Rest ohne Aufwand", body: "committet (\($A))"},
 {id: "PVTI_rsf", status: "In Progress", title: "Mail: Rest Fehlschlag", body: "committet (\($A))"},
 {id: "PVTI_ab2", status: "In Progress", title: "Optik: Abnahme nötig", body: "committet (\($A))"},
 {id: "PVTI_zu", status: "In Progress", title: "Mail: zurück", body: "committet auf pruef/z"},
 {id: "PVTI_zu2", status: "Wartet auf Prüfung", title: "Mail: auf Zweig gebaut", body: "committet auf pruef/neben (\($Y))"},
 {id: "PVTI_zu3", status: "In Progress", title: "Mail: nur Release-Stand", body: "Fehlersuche, Stand \($S)"},
 {id: "PVTI_ab3", status: "Wartet auf Prüfung", title: "Mail: Abnahme ohne Hash", body: "gebaut"},
 {id: "PVTI_ab4", status: "Wartet auf Prüfung", title: "Mail: Abnahme nach dem Release", body: "committet (\($X))"},
 {id: "PVTI_t", status: "Todo", title: "Tests: flackert beta 1/4", body: "x"},
 {id: "PVTI_px", status: "Todo", title: "Optik: Maß 30/24 px", body: "x"},
 {id: "PVTI_sp", status: "Wartet auf Prüfung", title: "Mail: gesperrt", body: "committet (\($A))\n\nAufwand: 2 · Modell: Sonnet · wartet auf UUxyz"},
 {id: "PVTI_bild", status: "Wartet auf Prüfung", title: "Mail: Bildabnahme offen", body: "committet (\($A))\n\nAbnahme designer offen, Bilder kommen Mo 08:30"},
 {id: "PVTI_bel", status: "Wartet auf Prüfung", title: "Mail: ohne Beleg", body: "committet (\($A))"},
 {id: "PVTI_aus", status: "Wartet auf Prüfung", title: "Mail: ausgelassen", body: "committet (\($A))"},
 {id: "PVTI_kein", status: "Todo", title: "Mail: kein Zweifel", body: "nicht in der Stand-Datei"}
]}' > $T/board.json
print -r -- "PVTI_rst12	entscheid	2026-11-20	offener Rest oder offene Frage in der Notiz	${A[1,7]}	Mail: mit Rest" > $T/stand.tsv
# Stand-Datei von board-nach-release.zsh: alle Attrappen außer PVTI_kein sind Zweifel (Art entscheid; M1: nur sie sind Kandidaten)
jq -r '.items[] | select(.id != "PVTI_kein" and .id != "PVTI_rst12") | [.id, "entscheid", "2026-11-20", "Zweifel", "-", .title] | @tsv' $T/board.json >> $T/stand.tsv
print -l -- PVTI_rest PVTI_man | sed 's/$/	abnahme	2026-11-20	x	-	x/' >> $T/stand.tsv   # (Art abnahme ist keine Pflicht)
jq -n '[
 {number: 10, title: "Fehler B", updatedAt: "2026-11-20T10:00:00Z"},
 {number: 11, title: "Alter Fehler", updatedAt: "2026-11-01T10:00:00Z"},
 {number: 12, title: "Nach dem Release", updatedAt: "2026-11-20T10:00:00Z"},
 {number: 13, title: "Wunsch\tmit Tab", updatedAt: "2026-11-20T10:00:00Z"},
 {number: 14, title: "Nur Nebenzweig", updatedAt: "2026-11-20T10:00:00Z"},
 {number: 15, title: "Neuer Kommentar", updatedAt: "2026-11-20T10:00:00Z"},
 {number: 16, title: "Kein Commit", updatedAt: "2026-11-20T10:00:00Z"}
]' > $T/issues.json
cp $T/board.json $T/board.anfang.json; cp $T/issues.json $T/issues.anfang.json
print -l -- \
  $'erledigt\tPVTI_a\t'$A$'\tFehler A behoben in Mail, zur Abnahme kein Anlass' \
  $'erledigt\tPVTI_s\t'$S$'\tschon in 1.0.0 enthalten' \
  $'erledigt\tPVTI_x\t'$X$'\tdarf nicht schließen (nach dem Release)' \
  $'erledigt\tPVTI_y\t'$Y$'\tdarf nicht schließen (Nebenzweig)' \
  $'erledigt\tPVTI_r\t'$A$'\tdarf nicht schließen (Reihe)' \
  $'maintainer\tPVTI_m\tSoll das Grau bleiben?' \
  $'offen\tPVTI_o\tnoch keine Arbeit' \
  $'erledigt\tPVTI_g\t'$A$'\tdarf nicht schließen (geändert)' \
  $'erledigt\tPVTI_abg\t'$A$'\tabgenommen und im Release' \
  $'erledigt\tPVTI_ok\t'$A$'\tnicht verlangt' \
  $'erledigt\t#10\t'$B$'\tFix B' \
  $'erledigt\t#11\t'$S$'\talter Fix' \
  $'erledigt\t#12\t'$X$'\tnach dem Release' \
  $'maintainer\t#13\tSoll der Wunsch umgesetzt werden?' \
  $'erledigt\t#14\t'$Y$'\tNebenzweig' \
  $'erledigt\t#15\t'$B$'\tgeändert' \
  $'erledigt\t#16\tdeadbeefcafe\tkein Commit' \
  $'erledigt\tPVTI_t\t'$A$'\tCI-Kennung beta 1/4 ist keine Reihe' \
  $'erledigt\tPVTI_px\t'$A$'\tMaß 30/24 px ist keine Reihe' \
  $'erledigt\tPVTI_abn\t'$A$'\tdarf nicht schließen (Abnahme steht aus)' \
  $'rest\tPVTI_rst12\t'$A$'\tAufwand: 3 · Modell: Sonnet\tDunkelmodus fehlt noch' \
  $'rest\tPVTI_rsx\t'$A$'\tAufwand: 99\tx' \
  $'rest\tPVTI_rsf\t'$A$'\tAufwand: 2 · Modell: Sonnet\tRest Fehlschlag' \
  $'abnahme\tPVTI_ab2\t'$A$'\tAbstand der Liste am Mac im echten Profil prüfen' \
  $'abnahme\tPVTI_ab3\t\tnur am Gerät prüfen' \
  $'abnahme\tPVTI_ab4\t'$X$'\tnach dem Release' \
  $'zurueck\tPVTI_zu2\tCommit nur auf einem Prüfzweig' \
  $'zurueck\tPVTI_zu3\tnoch nicht gebaut' \
  $'zurueck\tPVTI_zu\tCommit nur auf einem Prüfzweig' \
  $'erledigt\tPVTI_sp\t'$A$'\tdarf nicht schließen, die Aufwandszeile sperrt mit wartet auf' \
  $'erledigt\tPVTI_bel\t'$A$'\tok' \
  $'erledigt\tPVTI_bild\t'$A$'\tdarf nicht schließen, die Bildabnahme des designers steht aus' \
  $'ausgelassen\tPVTI_aus\tnicht prüfbar' > $T/antwort
# während der Claude-Runde: neue Notiz bei PVTI_g, neuer Kommentar bei #15
cat > $T/claude-hook <<ENDE
jq '(.items[] | select(.id == "PVTI_g") | .body) += "\n\nneue Notiz"' $T/board.json > $T/b.neu && mv $T/b.neu $T/board.json
jq 'map(if .number == 15 then .updatedAt = "2026-11-21T10:00:00Z" else . end)' $T/issues.json > $T/i.neu && mv $T/i.neu $T/issues.json
ENDE

export HALO_REPO=$R HALO_AUF_BOARD="zsh $T/board.sh" HALO_AUF_GH="zsh $T/gh.sh" HALO_AUF_CLAUDE="zsh $T/claude.sh" \
  HALO_AUF_NACHT=$T/nacht HALO_AUF_BERICHTE=$T/berichte HALO_AUF_FRAGEN=$T/fragen.md HALO_AUF_WT=$T/wt HALO_AUF_HEUTE=2026-11-21 \
  HALO_AUF_KONTINGENT="Woche 40 % (Zurücksetzen 01:00), 5 Stunden 20 %, Status allowed" HALO_AUF_SOLL=50 HALO_AUF_FREI=1 \
  HALO_BNR_STAND=$T/stand.tsv HALO_AUF_UHR=1200 HALO_AUF_TAKT=0 HALO_PUSH_TROCKEN=1 HALO_PAUSEN_DATEI=$T/pausen.txt \
  HALO_VOLLDAMPF_DATEI=$T/kein-volldampf.txt HALO_TAGESROUTINE_CONF=$T/keine.conf
lauf() { zsh $HIER/aufraeumen-nach-release.zsh "$@" 2>&1 }
zeile() { print -r -- $aus | grep -q -- "$1" }
heute=$(TZ=Europe/Vienna date +%F)

# --- Reihen-Erkennung identisch mit tests/board-nach-release.zsh (Regex und Funktion, Zeilen ohne Kommentar) ---
reihe_text() { sed -n '/^REIHE = re.compile/,/^    return None/p' $1 | sed 's/   #.*//' }
pruefe "Reihe: Muster und Funktion gleich wie in board-nach-release.zsh" '[[ -n $(reihe_text $HIER/board-nach-release.zsh) && "$(reihe_text $HIER/board-nach-release.zsh)" == "$(reihe_text $HIER/aufraeumen-nach-release.zsh)" ]]'

# --- Probe: zählt, ruft kein Claude, schreibt nichts ---
aus=$(lauf --probe 1.1.0); rc=$?
pruefe "Probe: Exitcode 0" '(( rc == 0 ))'
pruefe "Probe: offene Einträge und Issues" 'zeile "^würde prüfen: PVTI_a \[Todo\] Mail: Fehler A" && zeile "^würde prüfen: PVTI_abg " && zeile "^würde prüfen: Issue #10 Fehler B"'
pruefe "Probe: ohne Wartet auf OK, Pausiert, Wartet bewusst bis; offene Abnahme ist Kandidat (Urteil „abnahme“, nie „erledigt“)" '! zeile PVTI_ok && ! zeile PVTI_pau && ! zeile PVTI_bew && zeile "^würde prüfen: PVTI_abn "'
pruefe "Probe: nur Einträge der Stand-Datei (Art entscheid), nicht alle offenen (M1)" '! zeile PVTI_kein'
pruefe "Probe: Zweifel aus der Stand-Datei als Pflicht mit Grund" 'zeile "^würde prüfen: PVTI_rst12 \[In Progress\] Mail: mit Rest (Pflicht: offener Rest oder offene Frage in der Notiz)"'
pruefe "Probe: Summe mit Release-Bereich" 'zeile "Probe gegen v1.0.0..v1.1.0, 25 Board-Einträge und 7 offene Issues würden geprüft"'
# „Abnahme: Rest offen“ nach „zur Abnahme“ beendet die Abnahme wie „Abnahme: Mangel“ (director 3.12.2026)
cp $T/board.json $T/board.sic
jq --arg A ${A[1,7]} '.items += [
 {id: "PVTI_rest", status: "Todo", title: "Optik: Rest offen", body: "committet (\($A)); zur Abnahme 2026-11-18\n\nAbnahme: Rest offen – Abstand unten, Eigentümer designer (geprüft: Höhe 28 px; automatische Abnahme v1.0.9, 2026-11-19)"},
 {id: "PVTI_man", status: "Todo", title: "Optik: Mangel", body: "committet (\($A)); zur Abnahme 2026-11-18\n\nAbnahme: Mangel – Rand zu breit (automatische Abnahme v1.0.9, 2026-11-19)"}
]' $T/board.sic > $T/board.json
aus=$(lauf --probe 1.1.0)
cp $T/stand.tsv $T/stand.sic; print -l -- PVTI_rest PVTI_man | sed 's/$/	entscheid	2026-11-20	x	-	x/' >> $T/stand.tsv
aus=$(lauf --probe 1.1.0)
pruefe "Probe: „Abnahme: Rest offen“ nach „zur Abnahme“ wie „Abnahme: Mangel“ behandelt (als Zweifel Kandidat)" 'zeile "^würde prüfen: PVTI_rest " && zeile "^würde prüfen: PVTI_man "'
mv $T/stand.sic $T/stand.tsv
mv $T/board.sic $T/board.json
pruefe "Probe: kein Claude, nichts geschrieben" '[[ ! -e $T/claude.args && ! -e $T/folge.log ]] && cmp -s $T/board.json $T/board.anfang.json && cmp -s $T/issues.json $T/issues.anfang.json'
pruefe "Probe: nur offene Issues, ohne Pull Requests (gh issue list --state open)" 'grep -q "issue list -R sruf79/halo-spaces --state open" $T/gh.args'

# --- echter Lauf ---
aus=$(lauf 1.1.0); rc=$?
pruefe "Lauf: Exitcode 1 (ein Schreibvorgang gescheitert: „neu“ für den Rest), an neon" '(( rc == 1 )) && zeile "TROCKEN: an_neon .*PVTI_rsf neu (Rest).*--hintergrund 1.1.0"'
pruefe "Claude: Opus, auto, eigene Sitzung" 'grep -q -- "-p --model opus --session-id [0-9a-f-]* --permission-mode auto" $T/claude.args'
pruefe "Claude: in der Arbeitskopie am Release-Stand" '[[ $(<$T/claude.pwd) == $T/wt/v1.1.0-* && ! -e $(<$T/claude.pwd)/x.txt ]]'
pruefe "Claude: Prompt mit Bereich, CI, Einträgen, Issues und Auftrag" 'grep -q "^Release-Bereich: v1.0.0..v1.1.0" $T/claude.prompt && grep -q "^Release-CI: grün" $T/claude.prompt && grep -q "^- PVTI_a | Todo | Mail: Fehler A | Pflicht: Zweifel$" $T/claude.prompt && grep -q "^- PVTI_rst12 | In Progress | Mail: mit Rest | Pflicht: offener Rest" $T/claude.prompt && grep -q "^- #13 | Wunsch mit Tab" $T/claude.prompt && grep -q "Auftrag „Aufräumen nach dem Release“" $T/claude.prompt'
pruefe "Board erledigt: Notiz mit Version und Beleg, dann Done mit Hash" 'grep -q "^notiz PVTI_a erledigt in v1.1.0 ($A), Aufräumen nach Release v1.1.0: Fehler A behoben in Mail, zur Ab-nahme kein Anlass" $T/folge.log && grep -q "^status PVTI_a done $A" $T/folge.log'
pruefe "Board erledigt, früheres Release: „erledigt bis“" 'grep -q "^notiz PVTI_s erledigt bis v1.1.0 (in v1.0.0) ($S)" $T/folge.log && grep -q "^status PVTI_s done $S" $T/folge.log'
pruefe "Board: abgenommener Design-Eintrag schließt" 'grep -q "^status PVTI_abg done $A" $T/folge.log'
pruefe "Board: nicht geschlossen (nach dem Release, Nebenzweig, Reihe, geändert, nicht verlangt)" '! grep -q "PVTI_x\|PVTI_y\|PVTI_r \|PVTI_g\|PVTI_ok\|PVTI_o " $T/folge.log'   # (PVTI_r mit Leerzeichen: PVTI_rst12 und PVTI_rsf sind eigene Fälle)
pruefe "Board: nur sechs Done (fünf erledigt, einer mit Rest neu)" '[[ $(grep -c "^status .* done" $T/folge.log) == 6 ]]'
pruefe "Reihe wie board-nach-release.zsh: „Tests: …“ und Maße (30/24 px) sind nie Reihen, schließen" 'grep -q "^status PVTI_t done $A" $T/folge.log && grep -q "^status PVTI_px done $A" $T/folge.log && ! grep -q "PVTI_t .*Reihe n/m\|PVTI_px .*Reihe n/m" $T/berichte/2026-11-21-aufraeumen-v1.1.0.md'
pruefe "Board: offene Abnahme nie erledigt (vom Skript abgelehnt)" '! grep -q PVTI_abn $T/folge.log'
pruefe "Punkt 5: Sperre „wartet auf …“ in der Aufwandszeile: nie erledigt (vom Skript abgelehnt)" '! grep -q PVTI_sp $T/folge.log && grep -q "PVTI_sp .*Sperre" $T/berichte/2026-11-21-aufraeumen-v1.1.0.md'
pruefe "Nachbesserung b2: „Abnahme designer offen“ ohne spätere „abgenommen“: nie erledigt" '! grep -q PVTI_bild $T/folge.log && grep -q "PVTI_bild .*Sperre" $T/berichte/2026-11-21-aufraeumen-v1.1.0.md'
pruefe "Punkt 5: „erledigt“ ohne Satz als Beleg: vom Skript abgelehnt" '! grep -q PVTI_bel $T/folge.log && grep -q "PVTI_bel .*ohne Satz als Beleg" $T/berichte/2026-11-21-aufraeumen-v1.1.0.md'
pruefe "Punkt 5: „ausgelassen“ bei Board-Einträgen zählt als „Board ohne Urteil“" 'grep -q "Board ohne Urteil („ausgelassen“): PVTI_aus" $T/berichte/2026-11-21-aufraeumen-v1.1.0.md'
pruefe "rest: neuer Eintrag „<Titel> (Rest)“ mit Rest-Text, Verweis und Aufwandszeile, alter Eintrag Notiz und Done" 'grep -q "^neu feature Mail: mit Rest (Rest) Dunkelmodus fehlt noch" $T/folge.log && grep -q "^Überholt durch / Ersetzt: rst12$" $T/folge.log && grep -q "^Aufwand: 3 · Modell: Sonnet$" $T/folge.log && grep -q "^notiz PVTI_rst12 erledigt in v1.1.0 ($A); Rest weitergeführt als abc12 " $T/folge.log && grep -q "^status PVTI_rst12 done $A" $T/folge.log'
pruefe "rest: ungültige Aufwandszeile → nichts angelegt, nichts geschlossen" '! grep -q "PVTI_rsx\|Rest ohne Aufwand" $T/folge.log'
pruefe "rest: „neu“ scheitert → alter Eintrag bleibt offen, nicht geschrieben gezählt" '! grep -q "PVTI_rsf" $T/folge.log && zeile "nicht geschrieben 1"'
pruefe "Nachbesserung 4: abnahme mit Hash: Notiz „committet (<Hash>), zur Abnahme: …“ und Wartet auf Prüfung" 'grep -q "^notiz PVTI_ab2 committet ($A), zur Abnahme: Abstand der Liste am Mac im echten Profil prüfen (Entscheid nach Release v1.1.0, $heute)" $T/folge.log && grep -q "^status PVTI_ab2 pruefung" $T/folge.log'
pruefe "Nachbesserung 4: abnahme ohne Hash oder mit Hash nach dem Release: abgelehnt, nichts geschrieben" '! grep -q "PVTI_ab3\|PVTI_ab4" $T/folge.log && grep -q "PVTI_ab3 .*„abnahme“ ohne Commit" $T/berichte/2026-11-21-aufraeumen-v1.1.0.md && grep -q "PVTI_ab4 .*nicht auf .* (abnahme)" $T/berichte/2026-11-21-aufraeumen-v1.1.0.md'
pruefe "Nachbesserung 2: zurueck bei Commit auf einem Zweig: abgelehnt, Status bleibt; nur Release-Stand im Text: zurück auf Todo" '! grep -q PVTI_zu2 $T/folge.log && grep -q "PVTI_zu2 .*„zurueck“ abgelehnt.*bleibt Wartet auf Prüfung" $T/berichte/2026-11-21-aufraeumen-v1.1.0.md && grep -q "^status PVTI_zu3 todo" $T/folge.log'
# Beleg zu Nachbesserung 4: abnahme-je-lauf.zsh nimmt den Eintrag danach als Kandidaten, board-nach-release.zsh schließt ihn nach „abgenommen“
mkdir -p $T/kette; cp $T/board.sh $T/kette/board.sh
jq '{items: [.items[] | select(.id == "PVTI_ab2")]}' $T/board.json > $T/kette/board.json
abj=$(HALO_REPO=$R HALO_ABJ_BOARD="zsh $T/kette/board.sh" HALO_ABJ_GRUEN= HALO_ABJ_NACHT=$T/kette/nacht HALO_ABJ_BERICHTE=$T/kette zsh $HIER/abnahme-je-lauf.zsh --probe 2>&1)
pruefe "Nachbesserung 4: abnahme-je-lauf --probe erkennt den Eintrag als Kandidaten" 'print -r -- $abj | grep -q "^würde prüfen: PVTI_ab2 Optik: Abnahme nötig ($A)"'
jq --arg h $heute '(.items[] | select(.id == "PVTI_ab2") | .body) += "\n\nabgenommen \($h) (Abnahme je Lauf, main abc1234): Abstand stimmt"' $T/kette/board.json > $T/kette/b && mv $T/kette/b $T/kette/board.json
bnr=$(HALO_REPO=$R HALO_BNR_BOARD="zsh $T/kette/board.sh" HALO_BNR_ZWEIFEL=$T/kette/z.md HALO_BNR_LOG=$T/kette/bnr.log HALO_BNR_STAND=$T/kette/stand.tsv HALO_ARCHIV=$T/kette/archiv.md HALO_BNR_GEFRAGT=$T/kette/gefragt.txt zsh $HIER/board-nach-release.zsh 1.1.0 2>&1)
pruefe "Nachbesserung 4: nach „abgenommen“ schließt board-nach-release den Eintrag" 'print -r -- $bnr | grep -q "^geschlossen: PVTI_ab2 " && grep -q "^status PVTI_ab2 done ${A[1,7]}" $T/kette/folge.log'
pruefe "zurueck: Notiz „zurück auf Todo (Entscheid …)“ und Todo" 'grep -q "^notiz PVTI_zu zurück auf Todo (Entscheid nach Release v1.1.0): Commit nur auf einem Prüfzweig" $T/folge.log && grep -q "^status PVTI_zu todo" $T/folge.log'
pruefe "Maintainer (Board): Zeile für den Morgenbrief und Notiz „Entscheidung fehlt seit“" 'grep -q "| v1.1.0 | PVTI_m | Optik: Frage | Soll das Grau bleiben?" $T/fragen.md && grep -q "^notiz PVTI_m Entscheidung fehlt seit $heute: Soll das Grau bleiben? (Aufräumen nach Release v1.1.0)" $T/folge.log && grep -q "^status PVTI_m ok" $T/folge.log'
pruefe "Maintainer (Issue): Zeile für den Morgenbrief, nichts auf GitHub" 'grep -q "| v1.1.0 | #13 | Wunsch mit Tab | Soll der Wunsch" $T/fragen.md && ! grep -q "#13" $T/folge.log'
pruefe "Issue erledigt: fester Text mit Version des Release" 'grep -qx "close #10 completed Fixed in 1.1.0. Thunderbird installs the update automatically. Thanks for reporting!" $T/folge.log'
pruefe "Issue erledigt, früheres Release: Fixed in 1.0.0" 'grep -q "^close #11 completed Fixed in 1.0.0\." $T/folge.log'
pruefe "Issue: nicht geschlossen (nach dem Release, Nebenzweig, neuer Kommentar, kein Commit)" '! grep -q "close #1[2456]" $T/folge.log'
pruefe "nie unerwartete gh-Aufrufe (kein Kommentar ohne Schließen, keine PRs)" '! grep -q UNERWARTET $T/folge.log'
pruefe "Summe („offen“ bei Board-Einträgen zählt als „Board ohne Urteil“)" 'zeile "Board geschlossen 5, Issues geschlossen 2, an den Maintainer 2, offen 0, ausgelassen 0, vom Skript abgelehnt 16, ohne Ergebnis 0, Rest neu 1, zur Abnahme 1, zurück auf Todo 2, Board ohne Urteil 2, nicht geschrieben 1"'
B=$T/berichte/2026-11-21-aufraeumen-v1.1.0.md
pruefe "Bericht mit Kopf, Ergebnis und Gründen der Ablehnung" 'grep -q "^# Aufräumen nach Release v1.1.0" $B && grep -q "^## Ergebnis (Skript)" $B && grep -q "PVTI_x .*nicht auf main und im Release" $B && grep -q "PVTI_r .*Reihe n/m" $B && grep -q "PVTI_g .*seit der Prüfung geändert" $B && grep -q "#15 .*seit der Prüfung geändert" $B'
pruefe "Arbeitskopie und Sperre entfernt" '[[ $(git -C $R worktree list | wc -l) -eq 1 && ! -e $T/nacht/aufraeumen-release.lock.d ]]'
pruefe "Protokoll der geschlossenen Issues" 'grep -q "geschlossen #10 (Fixed in 1.1.0" $T/nacht/aufraeumen-issues.log'

sed -i '' '/PVTI_rsf/d' $T/antwort   # (Rest-Fehlschlag nur im ersten Lauf)
# --- zweiter Lauf: Geschlossenes kein Kandidat, Fragen nicht doppelt (auch nach der eigenen Notiz) ---
rm -f $T/claude-hook
aus=$(lauf 1.1.0); rc=$?
pruefe "Zweitlauf: Geschlossenes nicht mehr im Prompt" '! grep -q "^- PVTI_a \|^- PVTI_s \|^- #10 \|^- #11 " $T/claude.prompt'
pruefe "Punkt 4: geurteilte Einträge (maintainer, abnahme, zurueck) mit unverändertem Text nicht mehr im Prompt, gemerkt" '! grep -q "^- PVTI_m \|^- PVTI_ab2 \|^- PVTI_zu " $T/claude.prompt && grep -q "^PVTI_ab2 [0-9a-f]\{12\}$" $T/nacht/aufraeumen-gefragt.txt && grep -q "^PVTI_zu [0-9a-f]\{12\}$" $T/nacht/aufraeumen-gefragt.txt && grep -q "übergangen (schon geurteilt, Text unverändert): .*PVTI_ab2" $T/nacht/aufraeumen-nach-release.log'
pruefe "Punkt 4: ohne Urteil („offen“, „ausgelassen“) und vom Skript abgelehnt: wieder im Prompt" 'grep -q "^- PVTI_o " $T/claude.prompt && grep -q "^- PVTI_aus " $T/claude.prompt && grep -q "^- PVTI_x " $T/claude.prompt'
pruefe "Zweitlauf: Maintainer-Fragen nicht doppelt" '[[ $(grep -c PVTI_m $T/fragen.md) == 1 && $(grep -c "#13" $T/fragen.md) == 1 && $(grep -c "^notiz PVTI_m" $T/folge.log) == 1 ]]'
pruefe "Zweitlauf: Exitcode 0, nichts doppelt geschlossen" '(( rc == 0 )) && [[ $(grep -c "^close #10" $T/folge.log) == 1 ]]'

# --- Punkt 4: Text geändert → wieder Kandidat ---
jq '(.items[] | select(.id == "PVTI_ab2") | .body) += "\n\nNachtrag: Abstand neu"' $T/board.json > $T/b.neu && mv $T/b.neu $T/board.json
aus=$(lauf --probe 1.1.0)
pruefe "Punkt 4: Text geändert: wieder geprüft; unverändert: übergangen" 'zeile "^würde prüfen: PVTI_ab2 " && zeile "^übergangen (schon geurteilt, Text unverändert): PVTI_zu " && zeile "schon geurteilt, Text unverändert)$"'
sed -i '' 's/^\(PVTI_zu	entscheid	[^	]*	\)Zweifel	/\1Commit liegt jetzt anders	/' $T/stand.tsv
aus=$(lauf --probe 1.1.0)
pruefe "Nachbesserung 3: Grund in der Stand-Datei geändert (Text gleich): neues Urteil" 'zeile "^würde prüfen: PVTI_zu "'

# --- Punkt 3: Portionen (AUF_PORTION), Issues nur in der ersten ---
rm -f $T/claude.runden
aus=$(AUF_PORTION=2 lauf 1.1.0)
pruefe "Punkt 3: mehrere Claude-Runden in Portionen, Issues nur in Portion 1" '(( $(grep -c . $T/claude.runden) >= 2 )) && grep -q "^JETZT: .*Portion [0-9]* von [0-9]*\.$" $T/claude.prompt && grep -q "in Portion 1 geprüft" $T/claude.prompt && grep -q "Portion 2 von" $T/nacht/aufraeumen-nach-release.log'

# --- Modell mindestens Opus ---
aus=$(HALO_AUF_MODELL=sonnet lauf 1.1.0)
pruefe "Modell: Sonnet wird zu Opus" 'grep -q -- "--model opus" $T/claude.args'

# --- Neuestes Release (Maintainer 23.12.2026): nach dem Warten das neueste prüfen, am Ende nachsehen, ob eines hinzukam ---
# (a) Während des Wartens erscheint v1.3.0: Prüfung gegen v1.3.0 statt v1.1.0; Zeitraum v1.2.0..v1.3.0
git -C $R tag v1.2.0 main; rm -f $T/claude.args
# (Warten über die Uhrzeit-Datei: nachts, dann 10:00; auf den Mac wartet das Skript nicht mehr, Entscheidung 3a 29.12.2026)
print 0300 > $T/uhr.txt
( sleep 1; git -C $R tag v1.3.0 main; print 1000 > $T/uhr.txt ) &
aus=$(HALO_AUF_UHR_DATEI=$T/uhr.txt HALO_AUF_TAKT=0.2 lauf 1.1.0); rc=$?
wait
pruefe "Neuestes Release nach dem Warten: Prompt mit v1.2.0..v1.3.0 statt v1.1.0" 'grep -q "^Release-Bereich: v1.2.0..v1.3.0" $T/claude.prompt && grep -q "v1.3.0\b" $T/nacht/aufraeumen-nach-release.log && grep -q "neueres Release v1.3.0 erschienen" $T/nacht/aufraeumen-nach-release.log'
pruefe "Neuestes Release: kein Folge-Lauf, wenn nichts Neueres erschienen ist" '! zeile "Durchgang dafür gestartet"'
pruefe "Neuestes Release: Bericht und Ergebnisdatei tragen v1.3.0" '[[ -e $T/berichte/2026-11-21-aufraeumen-v1.3.0.md ]]'
# (b) Während der Claude-Runde erscheint v1.4.0: am Ende startet der Durchgang dafür (abgekoppelt)
git -C $R tag -d v1.2.0 v1.3.0 >/dev/null
cp $T/board.json $T/board.vor; rm -f $T/claude-hook $T/nacht/aufraeumen-v1.4.0.out
print "git -C $R tag v1.4.0 main" > $T/claude-hook
aus=$(lauf 1.1.0); rc=$?
pruefe "Am Ende nachgesehen: neueres Release v1.4.0 erschienen, Durchgang dafür gestartet" 'zeile "neueres Release v1.4.0 erschienen, Durchgang dafür gestartet" && grep -q "inzwischen neueres Release v1.4.0" $T/nacht/aufraeumen-nach-release.log'
for i in {1..100}; do grep -q "Aufräumen nach Release v1.4.0: [Bk]" $T/nacht/aufraeumen-v1.4.0.out 2>/dev/null && ! pgrep -f "aufraeumen-nach-release.zsh.* 1.4.0" >/dev/null && break; sleep 0.2; done   # (Warten auf den abgekoppelten Folge-Lauf)
pruefe "Folge-Lauf für v1.4.0 hat gelaufen (Sperre frei, Ausgabe da)" 'grep -q "Aufräumen nach Release v1.4.0:" $T/nacht/aufraeumen-v1.4.0.out && [[ ! -e $T/nacht/aufraeumen-release.lock.d ]]'
rm -f $T/claude-hook; git -C $R tag -d v1.4.0 >/dev/null

# --- Warten: Uhrzeit, Kontingent (AUF_WARTEN_MAX=0: gleich entscheiden) ---
rm -f $T/claude.args
aus=$(AUF_WARTEN_MAX=0 HALO_AUF_UHR=0300 lauf 1.1.0)
pruefe "Nachtzeit: nicht begonnen" 'zeile "nicht begonnen (außerhalb 09:00–23:00" && [[ ! -e $T/claude.args ]]'
pruefe "24 Stunden Warten ohne Prüfung: Meldung an neon mit Nachhol-Befehl" 'zeile "TROCKEN: an_neon .*Warten ohne Prüfung.*Nachholen mit: zsh tests/aufraeumen-nach-release.zsh --hintergrund 1.1.0"'
aus=$(HALO_AUF_KONTINGENT="Woche 99 % (Zurücksetzen 01:00), 5 Stunden 20 %, Status allowed" lauf 1.1.0); rc=$?
pruefe "Wochenlimit: aufs nächste Release verschoben, kein Claude, keine Meldung (Wochenlimit bleibt)" '(( rc == 0 )) && zeile "aufs nächste Release verschoben" && [[ ! -e $T/claude.args ]] && ! zeile an_neon'
aus=$(AUF_WARTEN_MAX=0 HALO_AUF_KONTINGENT="Woche 40 % (Zurücksetzen 01:00), 5 Stunden 90 %, Status allowed" lauf 1.1.0)
pruefe "5-Stunden-Fenster voll: nicht begonnen" 'zeile "nicht begonnen (Kontingent: 5-Stunden-Fenster 90 %" && [[ ! -e $T/claude.args ]]'
aus=$(AUF_WARTEN_MAX=0 HALO_AUF_SOLL=20 lauf 1.1.0)
pruefe "Woche weit über dem Soll (ohne Volldampf): nicht begonnen" 'zeile "nicht begonnen (Kontingent: Woche 40 %, Soll 20 %" && [[ ! -e $T/claude.args ]]'
rm -f $T/claude.args
aus=$(AUF_WARTEN_MAX=0 HALO_AUF_SOLL=35 lauf 1.1.0)
pruefe "Woche 5 Punkte über dem Soll (≤ SPAR_MAX): läuft, kein „nicht begonnen“" '! zeile "nicht begonnen" && [[ -e $T/claude.args ]]'
rm -f $T/claude.args
aus=$(HALO_AUF_FREI="CI-Lauf auf dem GitHub-Runner" lauf 1.1.0); rc=$?
pruefe "neon belegt (CI-Lauf): kein Warten, läuft sofort (Entscheidung 3a)" '(( rc == 0 )) && [[ -e $T/claude.args ]] && ! zeile "wartet: neon belegt"'

# --- Pause, Sperre ---
rm -f $T/claude.args
print -r -- "release-aufraeumen 2999-12-31T00:00+01:00 Probe" > $T/pausen.txt
aus=$(lauf 1.1.0); rc=$?
pruefe "Pause release-aufraeumen: nichts getan, keine Meldung (Pause bleibt)" '(( rc == 0 )) && zeile "pausiert" && [[ ! -e $T/claude.args ]] && ! zeile an_neon'
rm -f $T/pausen.txt
mkdir -p $T/nacht/aufraeumen-release.lock.d; print $$ > $T/nacht/aufraeumen-release.lock.d/pid
aus=$(lauf 1.1.0)
pruefe "Sperre eines laufenden Laufs: entfällt" 'zeile "läuft schon" && [[ ! -e $T/claude.args ]]'
print 999999 > $T/nacht/aufraeumen-release.lock.d/pid
aus=$(lauf 1.1.0)
pruefe "verwaiste Sperre: übernommen" '[[ -e $T/claude.args && ! -e $T/nacht/aufraeumen-release.lock.d ]]'

# --- Issues nicht lesbar: nur das Board ---
touch $T/gh-kaputt
aus=$(lauf --probe 1.1.0); rc=$?
pruefe "Issues nicht lesbar: Probe mit Board allein" '(( rc == 0 )) && zeile "Board-Einträge und Issues nicht lesbar würden geprüft"'
aus=$(lauf 1.1.0); rc=$?
pruefe "Issues nicht lesbar: Lauf ohne Issues im Prompt" '(( rc == 0 )) && grep -q "nicht lesbar, nur das Board prüfen" $T/claude.prompt'
rm -f $T/gh-kaputt

# --- Claude ohne Ergebnis ---
mv $T/antwort $T/antwort.weg; : > $T/folge.log
aus=$(lauf 1.1.0); rc=$?
pruefe "Claude ohne Ergebnis: Exitcode 1, nichts geschrieben, an neon" '(( rc == 1 )) && [[ ! -s $T/folge.log ]] && zeile "TROCKEN: an_neon .*Claude ohne Ergebnis.*--hintergrund 1.1.0"'
mv $T/antwort.weg $T/antwort

# --- Board nicht lesbar ---
rm -f $T/claude.args; mv $T/board.json $T/board.weg
aus=$(lauf 1.1.0); rc=$?
pruefe "Board nicht lesbar: Exitcode 1, kein Claude, an neon" '(( rc == 1 )) && [[ ! -e $T/claude.args ]] && zeile "TROCKEN: an_neon .*Board nicht lesbar.*--hintergrund 1.1.0"'
aus=$(lauf --probe 1.1.0); rc=$?
pruefe "Board nicht lesbar, Probe: keine Meldung an neon" '(( rc == 1 )) && ! zeile an_neon'
mv $T/board.weg $T/board.json

# --- Hintergrund: kehrt sofort zurück, Lauf schreibt seine Ausgabe ---
print '{"items":[]}' > $T/board.json; print '[]' > $T/issues.json
aus=$(lauf --hintergrund 1.1.0); rc=$?
pruefe "Hintergrund: Exitcode 0, sofort zurück" '(( rc == 0 )) && zeile "im Hintergrund gestartet (Protokoll"'
for i in {1..50}; do grep -q "keine offenen Einträge" $T/nacht/aufraeumen-v1.1.0.out 2>/dev/null && break; sleep 0.2; done   # (Warten auf den abgekoppelten Lauf)
pruefe "Hintergrund: Lauf hat geschrieben" 'grep -q "keine offenen Einträge und Issues" $T/nacht/aufraeumen-v1.1.0.out'

# --- falscher Aufruf ---
aus=$(lauf 1.1); rc=$?
pruefe "Aufruf ohne x.y.z: Exitcode 2" '(( rc == 2 ))'

(( FEHLER )) && { print "aufraeumen_nach_release_test: FEHLER"; exit 1 }
print "aufraeumen_nach_release_test: alle Fälle grün"
