# CI-Runden des Nachtlaufs (Entscheidung des Maintainers vom 7.11.2026, Wortlaut in ENTSCHEIDUNGEN.md;
# tests/MAC-MINI.md Abschnitte 13 und 15): rote Prüfungen aus den CI-Läufen der Nacht ins Board
# (über tests/ci-waechter.sh --lauf, dieselbe Dublettenprüfung wie der Wächter), mindestens eine
# vollständige CI-Runde je 24 Stunden (ziel=alle von Hand, nur wenn der Nachtlauf nichts CI-Auslösendes
# pusht) und die Kennzahl „Tage seit der letzten vollständig grünen Runde“.
# nachtlauf.sh und wochenpruefung.sh laden diese Datei mit `source` (nach lauf-hilfen.zsh); wie
# vorpruefung.zsh wird sie nach ~/.config/halo-spaces/ kopiert (tests/mac-mini-setup.sh, SK_PAARE).
# Kein Claude, nur gh, jq, python3. Test ohne Netz: zsh tests/ci_runde_test.zsh.
# ci_reparatur: rote Prüfung in derselben Nacht repariert bzw. flackert (Entscheidung vom 7.11.2026);
# tests/ci-waechter.sh lädt diese Datei dafür ebenfalls.
#
# Begriffe (über die Job-Ergebnisse, nie über die Gesamt-Conclusion – ein Lauf mit lauter
# übersprungenen Jobs, z. B. reiner Release-Commit, endet auch mit „success“):
#   Testjobs     linux (release, 1/4) bis linux (release, 4/4), dasselbe für beta und esr, teile, mac, windows
#                (windows-github nicht: Versuchsjob mit continue-on-error); Läufe vom 29.11. bis 4.12.2026 mit zwei
#                Hälften „, 1/2“ und „, 2/2“; Läufe vor der Teilung des Linux-Tests (ohne „, k/n“ im Namen) mit
#                linux (release), linux (beta), linux (esr), mac, windows
#   Windows      läuft nicht mehr bei Push, sondern im Lauf von Hand (ziel=alle) bzw. im Windows-Lauf
#                des Nachtlaufs (ziel=windows, gezielt, ohne „Nur Teil der Prüfungen“). Ein Lauf ohne
#                eigenen Job windows zählt als Vollrunde bzw. grün nur, wenn ein solcher Windows-Lauf
#                zum selben Commit grün war (tests/nachtlauf-auftrag.md Schritt 4a)
#   gezielt      Schritt „Gezielter Lauf“ im Job changes (only/ziel von Hand) – zählt nie; der vom
#                Nachtlauf gestartete Lauf mit ziel=alle ist nicht gezielt und zählt
#   Vollrunde    abgeschlossen, nicht gezielt, alle Testjobs gelaufen (success oder failure)
#   grün         Vollrunde und alle Testjobs success (dunkel nur, wenn der Lauf es testete: laut
#                tests/farben-betroffen.sh bzw. immer bei ziel=alle von Hand; sonst ist „Test dunkel“
#                übersprungen und der Job trotzdem success)
# Uhr: HALO_JETZT=<ISO-Zeit mit Zone> ersetzt sie (Proben); Zeiten nach außen in Wiener Zeit.

CI_R=sruf79/halo-spaces
CI_HIER=${0:A:h}
# gh bei Abfragelimit warten und wiederholen (tests/gh-wdh.zsh; ältere Kopie ohne die Datei: ohne Wiederholen)
source $CI_HIER/gh-wdh.zsh 2>/dev/null || gh_wdh() { gh "$@" }
CI_CACHE=${HALO_CI_CACHE:-$HOME/halo-nacht/ci-jobs}
CI_GRENZE=${HALO_CI_GRENZE:-0430}          # nach 04:30 (Wiener Zeit) keine Vollrunde neu beginnen
CI_TROCKEN=${CI_TROCKEN:-}
CI_NUR_ZAEHLEN=${CI_NUR_ZAEHLEN:-}   # ci_nacht_abschluss: nur Fertiges zählen, nicht warten, keine Vollrunde (tests/lauf.sh, Fable 27.12.2026 M6)

# Eingabe jedes Programms ist die Liste aller Läufe ($alle, für den Windows-Lauf zum selben Commit)
CI_JQ='. as $alle |
# Linux geteilt (je Kanal vier Teile, bis 4.12.2026 zwei Hälften, und Job teile, test.yml), ältere Läufe ungeteilt –
# erkennbar am Jobnamen; die Zahl der Teile steht im Namen („, k/n)“)
def geteilt: any(.jobs[]?; .name | test("^linux \\([a-z]+, [0-9]+/[0-9]+\\)$"));
def teilzahl: [.jobs[]? | .name | capture("^linux \\([a-z]+, [0-9]+/(?<n>[0-9]+)\\)$")? | .n | tonumber] | max // 2;
def kernjobs: if geteilt then (teilzahl as $n | [("release", "beta", "esr") as $k | range(1; $n + 1) as $t | "linux (\($k), \($t)/\($n))"]) + ["teile", "mac"]
              else ["linux (release)", "linux (beta)", "linux (esr)", "mac"] end;
def testjobs: kernjobs + ["windows"];
def job($n): [.jobs[]? | select(.name == $n)][0];
def gezielt: any(.jobs[]?; .name == "changes" and any(.steps[]?; .name == "Gezielter Lauf" and .conclusion == "success"));
def teil: any(.jobs[]?; .name == "changes" and any(.steps[]?; .name == "Nur Teil der Prüfungen" and .conclusion == "success"));
def lief: . != null and (.conclusion == "success" or .conclusion == "failure");
def windows_gruen_fuer($sha): any($alle[]; .headSha == $sha and .status == "completed" and (teil | not) and (job("windows") | . != null and .conclusion == "success"));
def windows_gelaufen: (job("windows") | lief) or windows_gruen_fuer(.headSha);
def windows_success: (job("windows") | . != null and .conclusion == "success") or windows_gruen_fuer(.headSha);
def gelaufen: (. as $l | [kernjobs[] | . as $n | $l | job($n) | lief] | all) and windows_gelaufen;
def alle_uebersprungen: . as $l | [testjobs[] | . as $n | $l | job($n) | (. == null or .conclusion == "skipped")] | all;
def vollrunde: .status == "completed" and (gezielt | not) and gelaufen;
def abgeschlossen: .status == "completed" and (gezielt | not);
def gruen: vollrunde and (. as $l | [kernjobs[] | . as $n | $l | job($n) | .conclusion == "success"] | all) and windows_success;
def rot: .status == "completed" and (gezielt | not) and any(.jobs[]?; .conclusion == "failure" and .name != "windows-github");
def zeit: (.createdAt | fromdate);
def ende: ((.updatedAt // .createdAt) | fromdate);
'

ci_jetzt() {   # Epoch; HALO_JETZT ersetzt die Uhr
  if [[ -n $HALO_JETZT ]]; then
    python3 -I -c 'import sys, datetime; print(int(datetime.datetime.fromisoformat(sys.argv[1]).timestamp()))' $HALO_JETZT
  else
    date +%s
  fi
}
ci_wien() { TZ=Europe/Vienna date -r $1 "+${2:-%d.%m.%Y %H:%M}" }

# Fehler im neuen Teil brechen nichts ab: eine Zeile in Protokoll und uebersprungen.log (Wochenprüfung zählt sie)
ci_fehler() {   # <VOLLRUNDE-FEHLER|EINTRAG-FEHLER> <Grund>
  local z="$1 nachtlauf $2"
  [[ -n $LOG ]] && log $z
  print -r -- "$(zeit) $z" >> ${HALO_UEBERSPRUNGEN_LOG:-$HOME/halo-nacht/uebersprungen.log}
  print -ru2 -- $z
}

# Läufe von test.yml auf main mit ihren Jobs als JSON-Liste in <Datei>; Jobs abgeschlossener Läufe aus dem
# Zwischenspeicher (ändern sich nicht mehr). Rückgabe 1, wenn gh nicht lesbar ist.
ci_laeufe_holen() {   # <Datei> [<Anzahl>, Standard 40]
  local datei=$1 n=${2:-40} liste id st jobs
  liste=$(gh_wdh run list -R $CI_R -w test.yml -b main -L $n \
    --json databaseId,createdAt,updatedAt,status,conclusion,event,headSha,displayTitle 2>/dev/null) || return 1
  [[ -n $liste ]] || return 1
  mkdir -p $CI_CACHE
  print -r -- '[]' > $datei.jobs
  for id st in $(print -r -- $liste | jq -r '.[] | "\(.databaseId) \(.status)"'); do
    if [[ $st == completed && -s $CI_CACHE/$id.json ]]; then
      jobs=$(<$CI_CACHE/$id.json)
    else
      jobs=$(gh_wdh run view $id -R $CI_R --json jobs --jq '.jobs | map({name, conclusion, status, steps: [.steps[]? | {name, conclusion}]})' 2>/dev/null) || return 1
      [[ $st == completed ]] && print -r -- $jobs > $CI_CACHE/$id.json
    fi
    jq --argjson i $id --argjson j "$jobs" '. + [{id: $i, jobs: $j}]' $datei.jobs > $datei.tmp && mv $datei.tmp $datei.jobs
  done
  print -r -- $liste | jq --slurpfile j $datei.jobs \
    '[.[] | . as $l | . + {jobs: ([$j[0][] | select(.id == $l.databaseId) | .jobs][0] // [])}]' > $datei || return 1
  rm -f $datei.jobs
}

# Einstufung je Lauf (Probe und Bericht): „<ID> <grün|rot|vollrunde|übersprungen|gezielt|läuft|abgebrochen|teilweise> <Titel>“
ci_einstufen() {   # <Datei>
  jq -r "$CI_JQ"' .[] | "\(.databaseId) \(if .status != "completed" then "läuft" elif gezielt then "gezielt"
    elif gruen then "grün" elif alle_uebersprungen then "übersprungen" elif rot then "rot" elif vollrunde then "vollrunde"
    elif .conclusion == "cancelled" then "abgebrochen" else "teilweise" end) \(.displayTitle[:60])"' $1
}

# Vollrunde in den letzten 24 Stunden? Gibt die ID aus (Rückgabe 0), sonst Rückgabe 1
ci_vollrunde_24h() {   # <Datei>
  local id
  id=$(jq -r --argjson jetzt $(ci_jetzt) "$CI_JQ"' [.[] | select(vollrunde and zeit >= $jetzt - 86400)] | sort_by(zeit) | last | .databaseId // empty' $1)
  [[ -n $id ]] && { print $id; return 0 }
  return 1
}

# Lauf aus einem Push seit <Start>, der CI auslöst (läuft noch oder hat Testjobs gestartet; ein reiner
# Release-Commit mit lauter übersprungenen Testjobs zählt nicht). Gibt die ID aus.
ci_eigener_push_lauf() {   # <Datei> <Start-Epoch>
  local id
  id=$(jq -r --argjson s $2 "$CI_JQ"' [.[] | select(.event == "push" and zeit >= $s and (gezielt | not)
    and (.status != "completed" or (alle_uebersprungen | not)))] | sort_by(zeit) | last | .databaseId // empty' $1)
  [[ -n $id ]] && { print $id; return 0 }
  return 1
}

# Vollrunde von Hand starten? „starten: <Grund>“ (0) oder „nicht: <Grund>“ (1)
vollrunde_entscheiden() {   # <Datei> <Start-Epoch des Nachtlaufs>
  local id jetzt=$(ci_jetzt) hm
  if id=$(ci_eigener_push_lauf $1 $2); then
    print "nicht: der Nachtlauf hat CI-auslösend gepusht (Lauf $id zählt als Runde der Nacht)"; return 1
  fi
  hm=$(ci_wien $jetzt %H%M)
  if [[ $hm > $CI_GRENZE || $hm == $CI_GRENZE ]] && [[ $hm < 1200 ]]; then
    print "nicht: $(ci_wien $jetzt %H:%M) Uhr – nach ${CI_GRENZE[1,2]}:${CI_GRENZE[3,4]} keine neue Vollrunde"; return 1
  fi
  if id=$(ci_vollrunde_24h $1); then
    print "nicht: Vollrunde in den letzten 24 Stunden (Lauf $id)"; return 1
  fi
  print "starten: seit 24 Stunden keine vollständige CI-Runde auf main"
  return 0
}

# Rote Läufe der Nacht (seit <Start>, nicht gezielt, windows-github zählt nicht): eine ID je Zeile
ci_rote_laeufe() {   # <Datei> <Start-Epoch>
  jq -r --argjson s $2 "$CI_JQ"' [.[] | select(zeit >= $s and rot)] | sort_by(zeit) | .[].databaseId' $1
}
# noch laufende Läufe seit <Start>
ci_laufende() {   # <Datei> <Start-Epoch>
  jq -r --argjson s $2 "$CI_JQ"' .[] | select(zeit >= $s and .status != "completed") | .databaseId' $1
}

# letzte vollständig grüne Runde: „<Ende-Epoch> <Tage>“ (Rückgabe 0) bzw. „- <älteste Epoch>“ (1, keine in den Daten)
ci_tage_seit_gruen() {   # <Datei>
  local z jetzt=$(ci_jetzt)
  z=$(jq -r "$CI_JQ"' [.[] | select(gruen)] | sort_by(ende) | last | if . then ende else empty end' $1)
  if [[ -n $z ]]; then
    print "$z $(( (jetzt - z) / 86400 ))"; return 0
  fi
  print -r -- "- $(jq -r "$CI_JQ"' [.[] | zeit] | min // empty' $1)"
  return 1
}
ci_gruen_zeile() {   # <Datei> → „Letzte vollständig grüne Runde: <Datum, Wiener Zeit> (vor N Tagen)“
  local e t
  if read -r e t <<< $(ci_tage_seit_gruen $1); then
    print "Letzte vollständig grüne Runde: $(ci_wien $e) (vor $t Tag$( (( t == 1 )) || print -n en))"
  elif [[ -n $t ]]; then
    print "Letzte vollständig grüne Runde: keine seit $(ci_wien $t) (älteste gelesene Runde, vor mehr als $(( ($(ci_jetzt) - t) / 86400 )) Tagen)"
  else
    print "Letzte vollständig grüne Runde: unbekannt (keine Läufe gelesen)"
  fi
}

# die per workflow_dispatch gestartete Runde unter den Treffern finden: genau ein Lauf auf <SHA>
# (gh workflow run liefert keine ID). Gibt die ID aus; 1 = keiner, 2 = mehrere (IDs auf stderr)
ci_lauf_aus_treffern() {   # <JSON von gh run list> <SHA>
  local ids
  ids=(${(f)"$(print -r -- $1 | jq -r --arg s $2 '.[] | select(.headSha == $s) | .databaseId')"})
  (( ${#ids} == 1 )) && { print $ids; return 0 }
  (( ${#ids} == 0 )) && return 1
  print -u2 "mehrere Läufe: ${(j:, :)ids}"
  return 2
}
ci_lauf_finden() {   # <Start ISO UTC> <SHA>; wiederholt (HALO_CI_VERSUCHE, Standard 9 × 20 s)
  local i treffer rc=1
  for i in {1..${HALO_CI_VERSUCHE:-9}}; do
    treffer=$(gh_wdh run list -R $CI_R --workflow test.yml --event workflow_dispatch --created ">=$1" \
      --json databaseId,headSha,createdAt 2>/dev/null) || treffer='[]'
    ci_lauf_aus_treffern "$treffer" $2; rc=$?
    (( rc == 1 )) || return $rc
    sleep ${HALO_CI_PAUSE:-20}
  done
  return 1
}

# warten, bis ein Lauf abgeschlossen ist, längstens bis <bis-Epoch>; 0 fertig, 2 läuft noch, 1 nicht lesbar
ci_lauf_abwarten() {   # <ID> <bis-Epoch>
  local st
  while true; do
    st=$(gh_wdh run view $1 -R $CI_R --json status --jq .status 2>/dev/null) || return 1
    [[ $st == completed ]] && return 0
    (( $(ci_jetzt) + ${HALO_CI_POLL:-300} > $2 )) && return 2
    sleep ${HALO_CI_POLL:-300}
  done
}

# --- In derselben Nacht repariert? (Entscheidung des Maintainers vom 7.11.2026, Wortlaut in ENTSCHEIDUNGEN.md:
# „reparierte läufe sollen dann als erledigt gelten wenn sie in der selben nacht repariert werden“)
# Eine rote Prüfung gilt als repariert, wenn ein späterer Vollrunden-Lauf derselben Nacht auf einem anderen Commit
# dieselbe Prüfung im selben Job und Schritt (hell/dunkel) grün zeigt. Grün auf demselben Commit (Wiederholung) ist
# „flackert“ und zählt nicht. Genutzt von tests/ci-waechter.sh rot() – für den Nachtlauf (--lauf) und das Nachholen.

# Prüfungszeilen aus „gh run view --log“ (stdin) als „Job<Tab>Schritt<Tab>OK|FEHLER<Tab>Prüfung“
ci_pruefzeilen() {
  awk -F'\t' '{ r = $3; sub(/^[^ ]* /, "", r)
    if (r ~ /^OK      /) s = "OK"; else if (r ~ /^FEHLER  /) s = "FEHLER"; else next
    n = substr(r, 9); i = index(n, " – "); if (i) n = substr(n, 1, i - 1)
    if (s == "FEHLER" && n ~ /Prüfungen OK/) next
    print $1 "\t" $2 "\t" s "\t" n }'
}
# Prüfungszeilen eines abgeschlossenen Laufs (zwischengespeichert in $CI_CACHE/<ID>.pruef); gibt den Pfad aus
ci_pruef_log() {   # <Lauf-ID>
  setopt localoptions pipefail
  local f=$CI_CACHE/$1.pruef
  if [[ ! -e $f ]]; then
    mkdir -p $CI_CACHE
    gh_wdh run view $1 -R $CI_R --log 2>/dev/null | ci_pruefzeilen > $f.tmp && mv $f.tmp $f || { rm -f $f.tmp; return 1 }
  fi
  print -r -- $f
}
# Schrittname ohne „ (Teil k/n)“ (30.12.2026, Job mac und windows laufen in Teilen): „Test hell“ und „Test hell (Teil 2/3)“
# sind dasselbe Paar; die Teilung ändert nur den Schritt, nicht die Prüfung. Hell und dunkel bleiben getrennt.
ci_stamm() { print -r -- ${1%% \(Teil [0-9]##/[0-9]##\)} }
# Ergebnis einer Prüfung in einem Lauf: OK, FEHLER oder leer (nicht gelaufen); Rückgabe 1, wenn nicht lesbar.
# „Schritt „…“ abgebrochen“ (rot ohne FEHLER-Zeile): Job grün = OK, derselbe Schritt rot = FEHLER
ci_pruef_ergebnis() {   # <Läufe-Datei> <Lauf-ID> <Job> <Schritt> <Prüfung>
  local f s=$(ci_stamm $4)
  if [[ $5 == "Schritt „"*"“ abgebrochen" ]]; then
    jq -r --argjson y $2 --arg j $3 --arg s $s '[.[] | select(.databaseId == $y) | .jobs[] | select(.name == $j)
      | if .conclusion == "success" then "OK" elif any(.steps[]?; (.name | sub(" \\(Teil [0-9]+/[0-9]+\\)$"; "")) == $s and .conclusion == "failure") then "FEHLER" else "" end][0] // ""' $1
    return
  fi
  f=$(ci_pruef_log $2) || return 1
  J=$3 S=$s N=$5 awk -F'\t' '{ sub(/ \(Teil [0-9]+\/[0-9]+\)$/, "", $2) } $1 == ENVIRON["J"] && $2 == ENVIRON["S"] && $4 == ENVIRON["N"] {
    if ($3 == "FEHLER") e = "FEHLER"; else if (e == "") e = "OK" } END { print e }' $f
}
# Zustand einer roten Prüfung am Ende der Nacht: „repariert <Lauf> <Commit>“, „flackert <Lauf> <Commit>“ oder „rot“.
# Je Paar Job|Schritt, in dem sie rot war, die späteren abgeschlossenen Läufe (nicht gezielt) bis <bis> der Reihe nach:
# FEHLER → rot (Bezug: dieser Commit); OK nach rot auf anderem Commit → repariert, auf demselben → flackert (bleibt
# vermerkt, auch wenn später ein anderer Commit grün ist). Repariert nur, wenn alle Paare repariert sind.
# „entfernt <Lauf> <Commit>“ (19.11.2026, Bericht ~/halo-berichte/2026-11-19-rot-regel.md L7): in einem späteren Lauf
# fehlt die Prüfung, während derselbe Job grün ist und derselbe Schritt andere Prüfungen zeigt – sie wurde entfernt
# (Rücknahme über tests/rot-nebenzweig.sh, die Änderung liegt auf pruef/rot-*). Kein „rot“ mehr: sonst entstünde ein
# Board-Eintrag „CI rot“ für eine Prüfung, die es auf main nicht gibt. Taucht sie später wieder rot auf: rot.
ci_reparatur() {   # <Läufe-Datei> <Commit des roten Laufs> <Beginn-Epoch des roten Laufs> <bis-Epoch> <Prüfung> <Job|Schritt …>
  local datei=$1 rsha=$2 von=$3 bis=$4 name=$5 z y ysha p r f gid= gsha= fid= fsha= eid= esha=
  shift 5
  local -a paare laeufe
  paare=(${(u)${(@)@/(#b)(*) \(Teil [0-9]##\/[0-9]##\)/$match[1]}})   # alte und neue Schrittnamen: gleiches Paar (ci_stamm)
  local -A zst bezug flat
  (( ${#paare} )) || { print rot; return }
  for p in $paare; do zst[$p]=rot bezug[$p]=$rsha; done
  # jeder abgeschlossene, nicht gezielte Lauf zählt, auch ohne Windows (nachts läuft Windows nur einmal vor dem
  # Release; mit „vollrunde“ zählte der grüne Mac-Lauf 43555831729 vom 14.11. nicht, die schon reparierte Prüfung
  # kam als neuer Eintrag ins Board). Lief der Job bzw. die Prüfung dort nicht, bleibt der Stand (ci_pruef_ergebnis leer)
  laeufe=(${(f)"$(jq -r --argjson v $von --argjson b $bis "$CI_JQ"' [.[] | select(abgeschlossen and zeit > $v and zeit <= $b)]
    | sort_by(zeit) | .[] | "\(.databaseId) \(.headSha)"' $datei)"})
  for z in $laeufe; do
    y=${z%% *} ysha=${z#* }
    for p in $paare; do
      r=$(ci_pruef_ergebnis $datei $y "${p%%|*}" "${p#*|}" "$name") || continue
      case $r in
        FEHLER) zst[$p]=rot bezug[$p]=$ysha ;;
        OK) [[ ${zst[$p]} == rot ]] || continue
            if [[ $ysha != ${bezug[$p]} ]]; then
              zst[$p]=repariert gid=$y gsha=$ysha
            else
              zst[$p]=flackert flat[$p]=1 fid=$y fsha=$ysha
            fi ;;
        "") [[ ${zst[$p]} == rot && $name != "Schritt „"*"“ abgebrochen" ]] || continue
            [[ $(jq -r --argjson y $y --arg j "${p%%|*}" '[.[] | select(.databaseId == $y) | .jobs[] | select(.name == $j) | .conclusion][0] // ""' $datei) == success ]] || continue
            f=$(ci_pruef_log $y) || continue
            J=${p%%|*} S=${p#*|} awk -F'\t' '{ sub(/ \(Teil [0-9]+\/[0-9]+\)$/, "", $2) } $1 == ENVIRON["J"] && $2 == ENVIRON["S"] { n++ } END { exit !n }' $f || continue
            zst[$p]=entfernt eid=$y esha=$ysha ;;
      esac
    done
  done
  for p in $paare; do [[ ${zst[$p]} == rot ]] && { print rot; return }; done
  (( ${#flat} )) && { print "flackert $fid ${fsha[1,7]}"; return }
  [[ -n $eid && ${(M)${(v)zst}:#entfernt} ]] && { print "entfernt $eid ${esha[1,7]}"; return }
  print "repariert $gid ${gsha[1,7]}"
}

# rote Läufe über den CI-Wächter eintragen (gleiche Dublettenprüfung); eingetragene IDs nach
# ~/halo-nacht/<datum>.ci-eingetragen (der Wächter holt nur Läufe nach, die dort fehlen)
ci_rot_eintragen() {   # <Lauf-ID …>
  local id liste=${HALO_NACHT_DIR:-$HOME/halo-nacht}/$(date +%F).ci-eingetragen
  for id in $@; do
    if [[ -n $CI_TROCKEN ]]; then
      print "(trocken) würde eintragen: ci-waechter.sh --lauf $id"
      continue
    fi
    if zsh $CI_HIER/ci-waechter.sh --lauf $id 2>/dev/null; then
      print $id >> $liste
      [[ -n $LOG ]] && log "CI rot eingetragen: Lauf $id"
    else
      ci_fehler EINTRAG-FEHLER "Lauf $id: ci-waechter.sh --lauf scheiterte (Board oder Lauf nicht lesbar) – der CI-Wächter holt ihn nach"
    fi
  done
}

# Abschluss des Nachtlaufs (nach Claudes lokaler Arbeit): Läufe der Nacht abwarten, Rotes eintragen, bei Bedarf
# Vollrunde starten und abwarten, Zeilen für den Bericht auf stdout. Bricht nie ab (Rückgabe immer 0).
# Mit CI_NUR_ZAEHLEN=1 (24-Stunden-Schleife): laufende Läufe nur nennen (der CI-Wächter wertet sie aus), keine Vollrunde starten.
ci_nacht_abschluss() {   # <Start-Epoch> <spätestes Ende Epoch, z. B. 09:00>
  local start=$1 hart=$2 d=${TMPDIR:-/tmp}/halo-ci-runde.$$ ent vr id sha t0 bis laufend rote
  if ! ci_laeufe_holen $d.json; then
    ci_fehler VOLLRUNDE-FEHLER "gh run list/view nicht lesbar – keine Auswertung der Nacht"
    print -r -- "- CI-Abschluss: gh nicht lesbar (VOLLRUNDE-FEHLER)"
    rm -f $d.json*; return 0
  fi
  # noch laufende Läufe der Nacht abwarten (höchstens 90 Minuten, nicht über das Ende hinaus)
  laufend=(${(f)"$(ci_laufende $d.json $start)"})
  if (( ${#laufend} )) && [[ -n $CI_NUR_ZAEHLEN ]]; then
    print -r -- "- Läuft noch: ${(j:, :)laufend} (nicht abgewartet, der CI-Wächter wertet sie aus)"
  elif (( ${#laufend} )) && [[ -z $CI_TROCKEN ]]; then
    bis=$(( $(ci_jetzt) + 5400 )); (( bis > hart )) && bis=$hart
    for id in $laufend; do ci_lauf_abwarten $id $bis; done
    ci_laeufe_holen $d.json || ci_fehler VOLLRUNDE-FEHLER "gh nach dem Warten nicht lesbar"
  elif (( ${#laufend} )); then
    print "(trocken) würde abwarten: ${(j:, :)laufend}"
  fi
  rote=(${(f)"$(ci_rote_laeufe $d.json $start)"})
  (( ${#rote} )) && ci_rot_eintragen $rote
  print -r -- "- Rote CI-Läufe der Nacht: ${${(j:, :)rote}:-keine}$( (( ${#rote} )) && print -n " (ins Board über ci-waechter.sh --lauf)")"
  ent=$(vollrunde_entscheiden $d.json $start); vr=$?
  if [[ $vr == 0 && -n $CI_NUR_ZAEHLEN ]]; then
    print -r -- "- Vollrunde: ${ent#starten: } – nicht gestartet (nur zählen)"
  elif [[ $vr == 0 ]]; then
    if [[ -n $CI_TROCKEN ]]; then
      print "(trocken) würde starten: gh workflow run test.yml -R $CI_R -f ziel=alle, dann abwarten (bis 90 Minuten, längstens $(ci_wien $hart %H:%M))"
      print -r -- "- Vollrunde: ${ent#starten: } – Probelauf, nicht gestartet"
    else
      sha=$(gh_wdh api repos/$CI_R/commits/main --jq .sha 2>/dev/null)
      t0=$(TZ=UTC date -r $(( $(date +%s) - 60 )) +%Y-%m-%dT%H:%M:%SZ)
      if [[ -z $sha ]] || ! gh workflow run test.yml -R $CI_R -f ziel=alle >/dev/null 2>&1; then
        ci_fehler VOLLRUNDE-FEHLER "gh workflow run test.yml -f ziel=alle scheiterte"
        print -r -- "- Vollrunde: Start scheiterte (VOLLRUNDE-FEHLER)"
      elif ! id=$(ci_lauf_finden $t0 $sha 2>&1); then
        ci_fehler VOLLRUNDE-FEHLER "gestarteter Lauf nicht eindeutig gefunden (${${id:-kein Treffer}//$'\n'/ })"
        print -r -- "- Vollrunde: gestartet, Lauf nicht eindeutig gefunden (VOLLRUNDE-FEHLER)"
      else
        [[ -n $LOG ]] && log "Vollrunde gestartet: Lauf $id (${sha[1,7]}, ziel=alle)"
        bis=$(( $(date +%s) + 5400 )); (( bis > hart )) && bis=$hart
        ci_lauf_abwarten $id $bis
        case $? in
          0) ci_laeufe_holen $d.json || ci_fehler VOLLRUNDE-FEHLER "gh nach der Vollrunde nicht lesbar"
             if [[ -n $(jq -r --argjson i $id "$CI_JQ"' .[] | select(.databaseId == $i and rot) | .databaseId' $d.json) ]]; then
               ci_rot_eintragen $id
               print -r -- "- Vollrunde: Lauf $id (${sha[1,7]}, ziel=alle) rot – Prüfungen im Board"
             else
               print -r -- "- Vollrunde: Lauf $id (${sha[1,7]}, ziel=alle) $(ci_einstufen $d.json | awk -v i=$id '$1 == i { print $2 }')"
             fi ;;
          2) ci_fehler VOLLRUNDE-FEHLER "Lauf $id bis $(ci_wien $bis %H:%M) nicht fertig – der CI-Wächter wertet ihn aus"
             print -r -- "- Vollrunde: Lauf $id läuft noch (der CI-Wächter wertet ihn aus)" ;;
          *) ci_fehler VOLLRUNDE-FEHLER "Lauf $id nicht lesbar"
             print -r -- "- Vollrunde: Lauf $id nicht lesbar (VOLLRUNDE-FEHLER)" ;;
        esac
      fi
    fi
  else
    print -r -- "- Vollrunde: ${ent#nicht: }"
  fi
  ci_gruen_zeile $d.json
  rm -f $d.json*
  return 0
}
