#!/bin/zsh
export HALO_LAUF=lauf
# Gruppe nach main (24-Stunden-Schleife, Bauplan ~/halo-director/2026-12-20-fable-bauplan-24h.md Abschnitt 2, Schritt B;
# Maintainer 20.12.2026 „alle empfehlungen von dir sind ok“, ENTSCHEIDUNGEN.md „24-Stunden-Schleife“: Tagesarbeit geht
# laufend nach main, main darf tagsüber kurz rot sein, Rücknahme spätestens nach einer Testrunde). Ohne Claude. Nur dieses
# Skript schiebt Gruppen der Schleife nach main; eine Sperre (~/halo-nacht/gruppe.lock, PID und Startzeit) lässt immer nur
# eine Gruppe zugleich unterwegs sein.
#   gruppe-nach-main.zsh [--trocken] [--karten <Datei>] <Zweig> [<Repo>]
#   gruppe-nach-main.zsh [--trocken] --pruefen <Commit> [<Repo>]   nur testen (Stand schon auf main, z. B. nach „nicht geprüft“)
#     <Repo>    eigener Klon der Schleife mit main ausgecheckt (Standard ~/halo-lauf/repo, HALO_LAUF_REPO); nie ~/halo-spaces
#     --karten  Zuordnung Board-Karte → Commit (Tab: <Item-ID> <Hash>, „#“ Kommentar); sonst gesucht wie in
#               tests/rot-nebenzweig.sh (Hash in einem Absatz „committet …“ eines offenen Eintrags)
#     --trocken nur zeigen („würde: …“): kein Rebase, kein Push, kein workflow run, kein Board, keine Sperre; git fetch und
#               Lesen des Boards bleiben. Darf auf jedem Checkout laufen.
# Ablauf (scharf):
#   1. Sperre, Uhrzeit (nicht 23:00–01:30), Klon auf main ohne Ungespeichertes und ohne eigene Commits, git fetch.
#   2. Commits des Zweigs über origin/main (keine Merge-Commits); Karten zuordnen.
#   3. Zweig auf origin/main nachziehen (Rebase in einer Wegwerf-Arbeitskopie; Konflikt → ganze Gruppe zurück, Exitcode 3,
#      ohne Fehlversuch, Bauplan Lücke 10); fehlt einem Commit mit bekannter Karte die Zeile „Board: <Kennung>“ (AGENTS.md
#      „Commit-Nachrichten“, Board OKoEM, Maintainer 27.12.2026), ergänzt der Rebase sie (git rebase --exec, auch wenn der
#      Zweig schon auf origin/main liegt); ein Commit ohne Karte, aber mit Board-Zeile, bekommt die erste Kennung daraus als
#      Karte. Dann main vorspulen und pushen (kein Merge-Commit, kein Force; abgelehnt →
#      einmal neu nachziehen). Karten: Notiz „committet, auf main als <Hash> …“ (hält die Suche von rot-nebenzweig.sh
#      gültig) und Status „Wartet auf Prüfung“ (board.sh status <id> pruefung).
#   4. Braucht der Stand CI (tests/ci-noetig.sh): Windows-Lauf starten (gh workflow run test.yml -f ziel=windows --ref main)
#      und mit tests/ci-warten.sh auf Linux, Mac (Push-Lauf) und Windows warten, höchstens CI_MAX Minuten (180).
#   5. Grün: Notiz „grün auf main“, Status bleibt „Wartet auf Prüfung“ (Done setzt board-nach-release.zsh beim nächsten
#      Release), Zweig lokal und auf GitHub gelöscht. Exitcode 0.
#   6. Rot: tests/rot-nebenzweig.sh --lauf <id> --von <origin/main vor dem Push> nimmt den Verursacher heraus (Nebenzweig,
#      Zähler, Notiz), Fehlversuch zählen, Revert pushen, eine zweite Testrunde. Grün → Exitcode 1 (Verursacher zurück, Rest
#      grün). ZWEIFEL, Konflikt oder wieder rot → alle noch nicht zurückgenommenen Commits der Gruppe in einem Commit
#      zurück, Gruppe auf <Zweig>-zurueck (neuer Name, kein Force), Karten zurück auf In Progress ohne Fehlversuch,
#      Exitcode 3. Die Testrunde für diesen Revert startet die Schleife (Stufe „Rot auf main“).
#   Rot heißt erst nach dem Ende des Laufs rot: eine Frühmeldung von ci-warten.sh (Lauf läuft noch, ein Job schon rot) wird
#   nur protokolliert, dann wird bis zum Ende des Laufs weiter gewartet; erst dann rot-nebenzweig.sh (das Protokoll eines
#   laufenden Laufs ist nicht lesbar, ohne es findet es keinen Verursacher; Maintainer 22.12.2026, Gruppe 9).
#   Gewartet wird höchstens CI_MAX Minuten und nie über den Beginn der Ruhezeit (HALO_RUHE_AB) hinaus.
#   Test hängt oder fehlt (ci-warten.sh 3/4, über CI_MAX oder Ruhezeit erreicht): „nicht geprüft“, Exitcode 4; die nächste Runde ruft
#   --pruefen <Commit>. Abgelehnt (Sperre, Uhrzeit, Vorbedingung): Exitcode 5. Aufruf: 2.
# Zeilen auf stdout und ins Protokoll $LOG (Standard ~/halo-nacht/<datum>-gruppe-nach-main.log, im Trockenlauf keines).
# Fehlversuch: zählt tests/rot-nebenzweig.sh selbst (fehlversuch.zsh neu, findet die Karte über die Notiz „committet, auf
# main als …“); nur wenn es keine eindeutige Karte fand, zählt dieses Skript mit HALO_FEHLVERSUCH (Standard
# <Repo>/tests/fehlversuch.zsh, Teile 5–7) „neu <Item-ID> <Grund> gruppe-nach-main“ (nie doppelt); fehlt es, nur eine
# Zeile „Fehlversuch nicht gezählt“.
# Zum Proben: HALO_JETZT=<ISO-Zeit> (Uhr), HALO_GNM_BOARD (Befehl statt „zsh <Repo>/tests/board.sh“), CI_MAX (Minuten).
emulate -L zsh
setopt extendedglob pipe_fail
export TZ=Europe/Vienna
path=(~/.local/bin /opt/homebrew/bin /usr/local/bin /Library/Frameworks/Python.framework/Versions/Current/bin $path)
R=sruf79/halo-spaces
NACHT=${HALO_NACHT_DIR:-$HOME/halo-nacht}

TROCKEN= KARTEN_DATEI= PRUEFEN=
while (( $# )); do
  case $1 in
    --trocken) TROCKEN=1 ;;
    --karten) KARTEN_DATEI=$2; shift ;;
    --pruefen) PRUEFEN=$2; shift ;;
    --*) print -u2 "Unbekannte Option $1"; exit 2 ;;
    *) break ;;
  esac
  shift
done
if [[ -n $PRUEFEN ]]; then ZWEIG=; REPO=${1:-${HALO_LAUF_REPO:-$HOME/halo-lauf/repo}}
else
  ZWEIG=$1; REPO=${2:-${HALO_LAUF_REPO:-$HOME/halo-lauf/repo}}
  [[ -n $ZWEIG ]] || { print -u2 "Aufruf: ${0:t} [--trocken] [--karten <Datei>] <Zweig> [<Repo>] | [--trocken] --pruefen <Commit> [<Repo>]"; exit 2 }
fi
REPO=${REPO:A}
[[ -e $REPO/.git ]] || { print "ABGELEHNT: kein Checkout unter $REPO"; exit 5 }
T=$REPO/tests
CI_MAX=${CI_MAX:-180}
BOARD_CMD=(${=${HALO_GNM_BOARD:-zsh $T/board.sh}})
if [[ -n $TROCKEN ]]; then LOG=/dev/null
else LOG=${LOG:-$NACHT/$(date +%F)-gruppe-nach-main.log}; mkdir -p ${LOG:h}; fi
zeile() { print -r -- "$*"; [[ $LOG == /dev/null ]] || print -r -- "$(date '+%F %T') $*" >> $LOG }
wuerde() { zeile "würde: $*" }
abgelehnt() { zeile "ABGELEHNT: $*"; exit 5 }
jetzt_epoch() {   # HALO_JETZT im Format 2026-12-20T03:00+01:00
  [[ -n $HALO_JETZT ]] && date -j -f '%Y-%m-%dT%H:%M%z' "${HALO_JETZT%:*}${HALO_JETZT##*:}" +%s 2>/dev/null || date +%s
}
lauf_id() { print -r -- $1 | sed -nE 's/.*CI-Lauf ([0-9]+) .*/\1/p' | head -1 }
hhmm() { date -r $(jetzt_epoch) +%H%M }

# --- Sperre: eine Gruppe zugleich. Inhalt „PID Startzeit“ (ps lstart), damit eine wiederverwendete PID nicht sperrt (16.12.) ---
SPERRE=$NACHT/gruppe.lock
lstart() { ps -o lstart= -p $1 2>/dev/null | tr -s ' ' }
sperre_lebt() {   # <Datei> → 0, wenn ein lebender Prozess mit derselben Startzeit sie hält
  local p s
  [[ -r $1 ]] || return 1
  read -r p s < $1
  [[ $p == <-> ]] && kill -0 $p 2>/dev/null && [[ $(lstart $p) == "$s" ]]
}
if [[ -z $TROCKEN ]]; then
  sperre_lebt $SPERRE && abgelehnt "eine andere Gruppe ist unterwegs ($(<$SPERRE))"
  [[ -e $SPERRE ]] && zeile "Sperre $SPERRE übernommen (Prozess $(cut -d' ' -f1 $SPERRE) lebt nicht mehr)"
  print -r -- "$$ $(lstart $$)" > $SPERRE
fi
TMP=$(mktemp -d) || exit 1
trap '[[ -n $WT ]] && git -C $REPO worktree remove --force $WT 2>/dev/null; rm -rf $TMP; [[ -z $TROCKEN ]] && rm -f $SPERRE' EXIT

# --- Vorbedingungen ---
U=$(hhmm)
# Ruhezeit aus lauf.conf (RUHE_AB = Push-Stopp, START), lauf.sh gibt sie mit; einziger Wert (Maintainer 20.12.2026, OpUI4)
RA=${HALO_RUHE_AB:-23:00} ST=${HALO_START:-01:30}
RA=${RA/:/} ST=${ST/:/}
if [[ -z $TROCKEN ]]; then
  (( 10#$U >= 10#$RA || 10#$U < 10#$ST )) && abgelehnt "Ruhezeit ${HALO_RUHE_AB:-23:00}–${HALO_START:-01:30} (kein Push mit Codeänderung)"
  _sp=${HALO_SPACES_REPO:-$HOME/halo-spaces}; [[ $REPO == ${_sp:A} ]] && abgelehnt "nie in ~/halo-spaces (die Schleife arbeitet in ihrem eigenen Klon, Bauplan Punkt 4)"
  [[ $(git -C $REPO symbolic-ref -q --short HEAD) == main ]] || abgelehnt "$REPO ist nicht auf main"
  [[ -z $(git -C $REPO status --porcelain -uno) ]] || abgelehnt "ungespeicherte Änderungen in $REPO"
elif (( 10#$U >= 10#$RA || 10#$U < 10#$ST )); then
  zeile "Hinweis: Ruhezeit ${HALO_RUHE_AB:-23:00}–${HALO_START:-01:30} – scharf würde das Skript hier ablehnen"
fi
git -C $REPO fetch -q origin 2>/dev/null || abgelehnt "git fetch gescheitert"
if [[ -z $TROCKEN ]]; then
  [[ -z $(git -C $REPO rev-list origin/main..main) ]] || abgelehnt "main in $REPO hat Commits, die nicht auf origin/main sind"
  git -C $REPO merge -q --ff-only origin/main 2>/dev/null || abgelehnt "main lässt sich nicht auf origin/main vorspulen"
fi
BASIS=$(git -C $REPO rev-parse origin/main)

# --- Karten (Zuordnung Commit → Item-ID) ---
typeset -A KARTE_VON   # Hash (voll) → Item-ID
typeset -A IDS_VON     # Hash (voll) → alle Item-IDs der Karten-Datei, „, “-getrennt (für die Board-Zeile)
karten_laden() {   # <Hash>…
  local id h c
  if [[ -n $KARTEN_DATEI ]]; then
    [[ -r $KARTEN_DATEI ]] || { zeile "WARNUNG: Karten-Datei $KARTEN_DATEI nicht lesbar – Karten werden gesucht"; KARTEN_DATEI= }
  fi
  if [[ -n $KARTEN_DATEI ]]; then
    while IFS=$'\t' read -r id h; do
      [[ $id == \#* || -z $h ]] && continue
      c=$(git -C $REPO rev-parse -q --verify "$h^{commit}" 2>/dev/null) || continue
      KARTE_VON[$c]=$id
      [[ ", ${IDS_VON[$c]}, " == *", $id, "* ]] || IDS_VON[$c]+="${IDS_VON[$c]:+, }$id"
    done < $KARTEN_DATEI
    return 0
  fi
  "${BOARD_CMD[@]}" export > $TMP/board.json 2>/dev/null && jq -e '.items | type == "array"' $TMP/board.json >/dev/null 2>&1 \
    || { zeile "WARNUNG: Board nicht lesbar – ohne Karten weiter (Notizen fehlen dann)"; return 0 }
  for c in "$@"; do
    id=$(python3 -I - $TMP/board.json $c <<'PY'
import json, re, sys
items = json.load(open(sys.argv[1], encoding="utf-8"))["items"]
h, treffer = sys.argv[2], []
for it in items:
    if (it.get("status") or "") == "Done": continue
    for a in re.split(r"\n\s*\n", it.get("body") or ""):
        if re.search(r"committet", a, re.I) and any(h.startswith(t) for t in re.findall(r"(?<![0-9A-Za-z])[0-9a-f]{7,40}(?![0-9A-Za-z])", a)):
            treffer.append(it["id"]); break
if len(treffer) == 1: print(treffer[0])
PY
)
    [[ -n $id ]] && KARTE_VON[$c]=$id
  done
}
board_zeile() {   # <Commit> → Kennungen aus der Zeile „Board: PVTI_…[, PVTI_…][, teilweise]“ der Nachricht (ohne „teilweise“), sonst leer
  git -C $REPO log -1 --format=%b $1 2>/dev/null | sed -nE '/^Board:.*PVTI_/{s/^Board:[[:space:]]*//;s/,[[:space:]]*teilweise[[:space:]]*$//;p;q;}'
}
karten_aus_zeile() {   # Commits ohne Karte, aber mit Board-Zeile: erste Kennung als Karte
  local c k
  for c in "$@"; do
    [[ -n ${KARTE_VON[$c]} ]] && continue
    k=$(board_zeile $c); k=${${k%%,*}// /}
    [[ $k == PVTI_[A-Za-z0-9_-]## ]] && KARTE_VON[$c]=$k IDS_VON[$c]=$k
  done
}
typeset -i ZEILE_FEHLT=0
zeilen_plan() {   # schreibt $TMP/board-zeilen („<patch-id>\t<Kennungen>“) für Commits mit Karte ohne Board-Zeile; setzt ZEILE_FEHLT
  local c
  : > $TMP/board-zeilen; ZEILE_FEHLT=0
  for c in $ALT; do
    [[ -n ${KARTE_VON[$c]} ]] || continue
    [[ -n $(board_zeile $c) ]] && continue
    print -r -- "$(patch_id $c)"$'\t'"${IDS_VON[$c]:-${KARTE_VON[$c]}}" >> $TMP/board-zeilen
    ZEILE_FEHLT+=1
  done
  cat > $TMP/board-zeile.zsh <<'ZS'
# (von git rebase --exec je Commit aufgerufen, im Ordner der Wegwerf-Arbeitskopie) <Plan-Datei>
p=$(git show HEAD | git patch-id --stable | cut -d' ' -f1)
ids=$(awk -F'\t' -v p="$p" '$1 == p { print $2; exit }' "$1")
[[ -n $ids ]] || exit 0
git log -1 --format=%b HEAD | grep -qE '^Board:.*PVTI_' && exit 0
git log -1 --format=%B HEAD | git interpret-trailers --trailer "Board: $ids" | git commit -q --amend --no-verify --cleanup=whitespace -F -
ZS
}
board() {   # notiz|status <id> <…> – im Trockenlauf nur zeigen; Fehler sind Warnungen
  if [[ -n $TROCKEN ]]; then wuerde "board.sh $1 $2 ${3[1,120]}"; return 0; fi
  "${BOARD_CMD[@]}" "$@" >/dev/null 2>&1 || zeile "WARNUNG: board.sh $1 $2 gescheitert – von Hand nachholen"
}
fehlversuch() {   # <Item-ID> <Grund>
  local f=${HALO_FEHLVERSUCH:-$T/fehlversuch.zsh}
  if [[ -n $TROCKEN ]]; then wuerde "Fehlversuch zählen für $1 ($2)"; return 0; fi
  if [[ -r $f ]]; then zsh $f neu $1 "$2" gruppe-nach-main >> $LOG 2>&1 || zeile "WARNUNG: Fehlversuch für $1 nicht gezählt ($f scheiterte)"
  else zeile "Fehlversuch nicht gezählt für $1: ${f:t} fehlt (Teile 5–7)"; fi
}
stempel() { date '+%d.%m.%Y %H:%M' }

# --- Warten auf Linux/Mac (Push-Lauf) und Windows für <Commit>; setzt ERG (gruen|rot|offen) und ROT_LAUF ---
ERG= ROT_LAUF= LAEUFE=
testrunde() {   # <Commit> <Windows starten ja|nein>
  local sha=$1 l_rc= w_rc= l_out w_out l_frueh= w_frueh= ende=$(( $(date +%s) + CI_MAX * 60 )) ruhe
  ERG= ROT_LAUF= LAEUFE=
  # nie über den Beginn der Ruhezeit hinaus warten (danach kein Push mit Codeänderung, also auch keine Rücknahme)
  ruhe=$(( ( (10#$RA / 100 * 60 + 10#$RA % 100) - (10#$(hhmm) / 100 * 60 + 10#$(hhmm) % 100) ) * 60 ))
  (( ruhe > 0 && $(date +%s) + ruhe < ende )) && ende=$(( $(date +%s) + ruhe ))
  if ! zsh $T/ci-noetig.sh $BASIS $sha >/dev/null 2>&1 && [[ -z $PRUEFEN ]]; then
    zeile "Kein CI-Lauf nötig für ${sha[1,7]} (tests/ci-noetig.sh: nichts, was Thunderbird direkt betrifft)"
    ERG=gruen; return 0
  fi
  if [[ $2 == ja ]]; then
    if [[ -n $TROCKEN ]]; then wuerde "gh workflow run test.yml -f ziel=windows --ref main (für ${sha[1,7]})"
    # nur Läufe von Hand zählen: der Push-Lauf steht nach dem Push schon in der Liste, hat aber kein Windows (Fable F19)
    elif zsh $T/ci-lauf-offen.sh $sha workflow_dispatch; then zeile "Für ${sha[1,7]} läuft oder wartet schon ein Lauf von Hand (oder gh unklar): kein weiterer Windows-Lauf"
    else gh workflow run test.yml -R $R -f ziel=windows --ref main >> $LOG 2>&1 || zeile "WARNUNG: Windows-Lauf nicht gestartet"; fi
  fi
  if [[ -n $TROCKEN ]]; then
    wuerde "tests/ci-warten.sh ${sha[1,7]} 9 und --windows ${sha[1,7]} 9 wiederholen, bis beide fertig sind (höchstens $CI_MAX Min.)"
    ERG=trocken; return 0
  fi
  # Frühmeldung (rot, Lauf läuft noch): nur protokollieren und bis zum Ende des Laufs weiter warten; ein erneuter Aufruf von
  # ci-warten.sh wartet aufs Ende (Marke ci-laufend-<Lauf>-<Versuch>.gemeldet). Eine zweite Frühmeldung derselben Seite
  # (Marke nicht schreibbar) gilt als rot, damit die Schleife nicht leer dreht.
  while true; do
    [[ -z $l_rc || $l_rc == 2 ]] && { l_out=$(zsh $T/ci-warten.sh $sha 9 2>&1); l_rc=$? }
    if (( l_rc == 1 )) && [[ -z $l_frueh && ${l_out%%$'\n'*} == *Frühmeldung* ]]; then
      l_frueh=1 l_rc=2; zeile "Push-Lauf: ${l_out%%$'\n'*} – warte aufs Ende des Laufs, erst dann Verursacher suchen"
    fi
    [[ -z $w_rc || $w_rc == 2 ]] && { w_out=$(zsh $T/ci-warten.sh --windows $sha 9 2>&1); w_rc=$? }
    if (( w_rc == 1 )) && [[ -z $w_frueh && ${w_out%%$'\n'*} == *Frühmeldung* ]]; then
      w_frueh=1 w_rc=2; zeile "Windows-Lauf: ${w_out%%$'\n'*} – warte aufs Ende des Laufs, erst dann Verursacher suchen"
    fi
    (( l_rc != 2 && w_rc != 2 )) && break
    (( $(date +%s) >= ende )) && { zeile "Warten beendet (höchstens $CI_MAX Min., nie über ${HALO_RUHE_AB:-23:00} hinaus)"; break }
  done
  zeile "Push-Lauf: ${l_out%%$'\n'*}"
  zeile "Windows-Lauf: ${w_out%%$'\n'*}"
  LAEUFE="$(lauf_id $l_out)/$(lauf_id $w_out)"
  if (( l_rc == 1 || w_rc == 1 )); then
    ERG=rot
    (( l_rc == 1 )) && ROT_LAUF=$(lauf_id $l_out) || ROT_LAUF=$(lauf_id $w_out)
    print -r -- $l_out $w_out | grep -E '^  .*: ' | grep -vE ': (success|skipped|in_progress|queued)' | head -20 >> $LOG
  elif (( l_rc == 0 && w_rc == 0 )); then ERG=gruen
  else ERG=offen; fi   # 2 nach CI_MAX, 3 abgebrochen, 4 kein Lauf
}

# --- nur testen (--pruefen) ---
if [[ -n $PRUEFEN ]]; then
  sha=$(git -C $REPO rev-parse -q --verify "$PRUEFEN^{commit}") || abgelehnt "Commit $PRUEFEN unbekannt"
  git -C $REPO merge-base --is-ancestor $sha origin/main || abgelehnt "${sha[1,7]} ist nicht auf origin/main"
  BASIS=$(git -C $REPO rev-parse $sha~1)
  zeile "Prüfen: ${sha[1,7]} ($(git -C $REPO log -1 --format=%s $sha | cut -c1-80))"
  # abgebrochenen bzw. gescheiterten Push-Lauf zum Stand einmal neu starten (sonst findet ci-warten.sh ihn wieder)
  alt=$(gh run list -R $R -w test.yml -c $sha -e push -L 1 --json databaseId,conclusion --jq '.[0] | select(.conclusion == "cancelled" or .conclusion == "startup_failure") | .databaseId' 2>/dev/null)
  if [[ -n $alt ]]; then
    if [[ -n $TROCKEN ]]; then wuerde "gh run rerun $alt (Push-Lauf abgebrochen)"; else gh run rerun $alt -R $R >> $LOG 2>&1; fi
  fi
  testrunde $sha ja
  case $ERG in gruen|trocken) exit 0 ;; rot) zeile "ROT: Lauf $ROT_LAUF (Rücknahme: Stufe „Rot auf main“ der Schleife)"; exit 1 ;; *) zeile "NICHT GEPRÜFT: ${sha[1,7]}"; exit 4 ;; esac
fi

# --- Zweig und Commits ---
if git -C $REPO rev-parse -q --verify "refs/heads/$ZWEIG" >/dev/null; then SPITZE=$(git -C $REPO rev-parse "refs/heads/$ZWEIG")
elif git -C $REPO rev-parse -q --verify "refs/remotes/origin/$ZWEIG" >/dev/null; then SPITZE=$(git -C $REPO rev-parse "refs/remotes/origin/$ZWEIG")
else abgelehnt "Zweig $ZWEIG gibt es weder lokal noch auf origin"; fi
[[ -z $(git -C $REPO rev-list --merges origin/main..$SPITZE) ]] || abgelehnt "Zweig $ZWEIG enthält Merge-Commits (Gruppen sind linear)"
ALT=(${(f)"$(git -C $REPO rev-list --reverse origin/main..$SPITZE)"})
if (( ${#ALT} == 0 )); then
  zeile "Zweig $ZWEIG hat nichts über origin/main – nichts zu tun"
  exit 0
fi
karten_laden $ALT
karten_aus_zeile $ALT
zeile "Gruppe $ZWEIG: ${#ALT} Commits über origin/main ${BASIS[1,7]}"
for c in $ALT; do zeile "  ${c[1,7]} ${KARTE_VON[$c]:-(keine Karte)} $(git -C $REPO log -1 --format=%s $c | cut -c1-90)"; done

# --- nachziehen und nach main ---
typeset -A NEU_VON   # alter Hash → neuer Hash
patch_id() { git -C ${2:-$REPO} show $1 | git patch-id --stable | cut -d' ' -f1 }
WT=
nachziehen() {   # setzt NEU (Spitze auf origin/main), NEU_VON; 1 = Konflikt
  local c n
  typeset -A pid_neu
  zeilen_plan
  if git -C $REPO merge-base --is-ancestor origin/main $SPITZE && (( ZEILE_FEHLT == 0 )); then
    NEU=$SPITZE; for c in $ALT; do NEU_VON[$c]=$c; done
    zeile "Zweig liegt schon auf origin/main – kein Nachziehen nötig"
    return 0
  fi
  if [[ -n $TROCKEN ]]; then
    (( ZEILE_FEHLT )) && wuerde "beim Nachziehen die Zeile „Board: <Kennung>“ in $ZEILE_FEHLT Commit(s) ergänzen (git rebase --exec)"
    if git -C $REPO merge-tree --write-tree origin/main $SPITZE >/dev/null 2>&1; then
      wuerde "Zweig auf origin/main nachziehen (Rebase, Probe mit git merge-tree: ohne Konflikt); die Hashes ändern sich"
    else
      wuerde "Zweig auf origin/main nachziehen – Probe mit git merge-tree meldet KONFLIKT: ganze Gruppe zurück ohne Fehlversuch (Exitcode 3)"
    fi
    NEU=$SPITZE; for c in $ALT; do NEU_VON[$c]=$c; done
    return 0
  fi
  WT=$TMP/wt
  git -C $REPO worktree add -q --detach $WT $SPITZE 2>>$LOG || { zeile "FEHLER: Wegwerf-Arbeitskopie nicht angelegt"; return 1 }
  local -a ex=()
  (( ZEILE_FEHLT )) && ex=(--exec "zsh $TMP/board-zeile.zsh $TMP/board-zeilen")
  if ! git -C $WT rebase -q $ex origin/main >>$LOG 2>&1; then
    git -C $WT rebase --abort >/dev/null 2>&1
    git -C $REPO worktree remove --force $WT 2>/dev/null; WT=
    zeile "KONFLIKT beim Nachziehen auf origin/main ${BASIS[1,7]}"
    return 1
  fi
  NEU=$(git -C $WT rev-parse HEAD)
  git -C $REPO worktree remove --force $WT 2>/dev/null; WT=
  for n in $(git -C $REPO rev-list origin/main..$NEU); do pid_neu[$(patch_id $n)]=$n; done
  for c in $ALT; do NEU_VON[$c]=${pid_neu[$(patch_id $c)]}; done
  zeile "nachgezogen: ${SPITZE[1,7]} → ${NEU[1,7]}${${ZEILE_FEHLT:#0}:+ (Board-Zeile in $ZEILE_FEHLT Commit(s) ergänzt)}"
  return 0
}
gruppe_zurueck() {   # <Grund> – alle noch nicht zurückgenommenen Commits der Gruppe in einem Commit zurück (nach dem Push)
  local grund=$1 c n z=${ZWEIG}-zurueck
  typeset -a offen
  for c in ${(Oa)ALT}; do
    n=${NEU_VON[$c]}; [[ -n $n ]] || continue
    git -C $REPO log --format=%b $NEU..HEAD | grep -q "This reverts commit $n" && continue
    offen+=($n)
  done
  if [[ -n $TROCKEN ]]; then wuerde "ganze Gruppe zurück (${#offen} Commits, ein Revert-Commit), Gruppe auf $z, Karten auf In Progress ohne Fehlversuch"; return 0; fi
  if (( ${#offen} )); then
    if ! git -C $REPO revert --no-edit --no-commit $offen >>$LOG 2>&1; then
      git -C $REPO revert --abort >/dev/null 2>&1 || git -C $REPO reset -q --hard HEAD
      zeile "FEHLER: Rücknahme der Gruppe hat Konflikte – main bleibt rot, Meldung an director nötig (Stufe „Rot auf main“)"
      return 1
    fi
    git -C $REPO commit -q -F - <<EOF || { git -C $REPO reset -q --hard HEAD; zeile "FEHLER: Rücknahme nicht committet"; return 1 }
Gruppe: vorerst zurückgenommen, weil die CI rot war und kein Verursacher eindeutig ist ($grund); die Änderungen liegen auf $z (tests/gruppe-nach-main.zsh)

$(for n in $offen; do print "This reverts commit $n."; done)
EOF
    git -C $REPO push -q origin main >>$LOG 2>&1 || { zeile "FEHLER: Rücknahme nicht gepusht – main bleibt rot"; return 1 }
    zeile "Gruppe zurückgenommen: Revert $(git -C $REPO rev-parse --short HEAD) auf main gepusht"
    gh workflow run test.yml -R $R -f ziel=windows --ref main >> $LOG 2>&1 || zeile "WARNUNG: Windows-Lauf für die Rücknahme nicht gestartet"
  fi
  git -C $REPO push -q origin "${NEU}:refs/heads/$z" >>$LOG 2>&1 && zeile "Gruppe liegt auf $z" || zeile "WARNUNG: $z nicht gepusht (Stand ${NEU[1,7]} bleibt lokal als Zweig)"
  git -C $REPO branch -q -f $z $NEU 2>/dev/null
  for c in $ALT; do
    [[ -n ${KARTE_VON[$c]} ]] || continue
    board notiz ${KARTE_VON[$c]} "**$(stempel):** Gruppe $ZWEIG auf main rot, $grund: ganze Gruppe zurückgenommen (ohne Fehlversuch, Bauplan Lücke 10); die Änderung liegt auf $z (Commit ${NEU_VON[$c][1,7]})."
    board status ${KARTE_VON[$c]} arbeit
  done
  return 0
}

konflikt_zurueck() {   # Karten zurück auf In Progress, immer mit Rückgabe-Vermerk („zurück ohne Fehlversuch“): ohne ihn bliebe
                       # „committet“ der letzte Vermerk, lauf.sh setzte den Eintrag wieder auf Wartet auf Prüfung und die
                       # Gruppenwahl sperrte ihn als „schon gebaut“ (director 27.12.2026)
  local c
  for c in $ALT; do
    [[ -n ${KARTE_VON[$c]} ]] || continue
    board notiz ${KARTE_VON[$c]} "**$(stempel):** Gruppe $ZWEIG ließ sich nicht konfliktfrei auf main nachziehen: zurück ohne Fehlversuch (Bauplan Lücke 10), Zweig bleibt stehen."
    board status ${KARTE_VON[$c]} arbeit
  done
}
if ! nachziehen; then
  konflikt_zurueck
  exit 3
fi
if [[ -n $TROCKEN ]]; then
  wuerde "main auf ${NEU[1,7]} vorspulen und pushen (git push origin main, kein Force)"
else
  versuch=1
  while true; do
    git -C $REPO merge -q --ff-only $NEU 2>>$LOG || abgelehnt "main lässt sich nicht auf ${NEU[1,7]} vorspulen"
    git -C $REPO push -q origin main >>$LOG 2>&1 && break
    git -C $REPO reset -q --hard $BASIS
    (( versuch++ >= 2 )) && abgelehnt "Push nach main zweimal abgelehnt (origin/main bewegt sich)"
    zeile "Push abgelehnt – origin/main hat sich bewegt, neu nachziehen"
    git -C $REPO fetch -q origin; git -C $REPO merge -q --ff-only origin/main 2>/dev/null
    BASIS=$(git -C $REPO rev-parse origin/main); SPITZE=$NEU
    ALT_VORHER=($ALT); ALT=(${(f)"$(git -C $REPO rev-list --reverse origin/main..$SPITZE)"})
    typeset -A K2; for c in $ALT_VORHER; do K2[${NEU_VON[$c]}]=${KARTE_VON[$c]}; done
    KARTE_VON=(${(kv)K2}); unset K2; NEU_VON=()
    nachziehen || { konflikt_zurueck; exit 3 }
  done
  zeile "nach main gepusht: ${BASIS[1,7]}..${NEU[1,7]}"
fi
for c in $ALT; do
  [[ -n ${KARTE_VON[$c]} ]] || continue
  board notiz ${KARTE_VON[$c]} "**$(stempel):** committet, auf main als ${NEU_VON[$c][1,7]} (Gruppe $ZWEIG, tests/gruppe-nach-main.zsh), wartet auf CI."
  board status ${KARTE_VON[$c]} pruefung
done

# --- Testrunde 1 ---
testrunde $NEU ja
case $ERG in
  trocken)
    wuerde "bei Grün: Notiz „grün auf main“, Status bleibt „Wartet auf Prüfung“, Zweig $ZWEIG lokal und auf GitHub löschen (Exitcode 0)"
    wuerde "bei Rot: tests/rot-nebenzweig.sh --lauf <id> --von ${BASIS[1,7]} $REPO, Fehlversuch, Revert pushen, zweite Testrunde; ZWEIFEL oder wieder rot: ganze Gruppe zurück (Exitcode 3)"
    exit 0 ;;
  gruen)
    for c in $ALT; do
      [[ -n ${KARTE_VON[$c]} ]] && board notiz ${KARTE_VON[$c]} "**$(stempel):** grün auf main (${NEU_VON[$c][1,7]}, Läufe ${LAEUFE:-ohne CI}); Done mit dem nächsten Release."
    done
    git -C $REPO branch -q -D $ZWEIG 2>/dev/null
    git -C $REPO ls-remote --exit-code -q origin refs/heads/$ZWEIG >/dev/null 2>&1 && git -C $REPO push -q origin --delete $ZWEIG >>$LOG 2>&1
    zeile "GRÜN: Gruppe $ZWEIG auf main (${NEU[1,7]}), Zweig gelöscht"
    exit 0 ;;
  offen)
    zeile "NICHT GEPRÜFT: Gruppe $ZWEIG ist auf main (${NEU[1,7]}), der Test endete ohne Ergebnis; nächste Runde: ${0:t} --pruefen ${NEU[1,7]}"
    exit 4 ;;
esac

# --- Rot: Verursacher heraus, zweite Testrunde ---
zeile "ROT: Lauf $ROT_LAUF – Rücknahme über tests/rot-nebenzweig.sh"
RNZ=$(zsh $T/rot-nebenzweig.sh --lauf $ROT_LAUF --von $BASIS $REPO 2>&1); RNZ_RC=$?
print -r -- $RNZ | while IFS= read -r z; do zeile "  $z"; done
if (( RNZ_RC == 0 )) && [[ $RNZ == *NEBENZWEIG* ]]; then
  for c in $ALT; do
    # rot-nebenzweig.sh hat den Fehlversuch schon gezählt, außer es fand die Karte nicht
    [[ -n ${KARTE_VON[$c]} && $RNZ == *"NEBENZWEIG ${NEU_VON[$c][1,7]}"* && $RNZ == *"keine eindeutige Board-Karte zu ${NEU_VON[$c][1,7]}"* ]] \
      && fehlversuch ${KARTE_VON[$c]} "rot auf main (Lauf $ROT_LAUF)"
  done
  if git -C $REPO push -q origin main >>$LOG 2>&1; then
    zeile "Rücknahme gepusht ($(git -C $REPO rev-parse --short HEAD)) – zweite Testrunde"
    REV=$(git -C $REPO rev-parse HEAD)
    testrunde $REV ja
    if [[ $ERG == gruen ]]; then
      for c in $ALT; do
        [[ -n ${KARTE_VON[$c]} && $RNZ != *"NEBENZWEIG ${NEU_VON[$c][1,7]}"* ]] \
          && board notiz ${KARTE_VON[$c]} "**$(stempel):** grün auf main nach Rücknahme eines anderen Eintrags der Gruppe (${NEU_VON[$c][1,7]}, Läufe $LAEUFE); Done mit dem nächsten Release."
      done
      git -C $REPO branch -q -D $ZWEIG 2>/dev/null
      git -C $REPO ls-remote --exit-code -q origin refs/heads/$ZWEIG >/dev/null 2>&1 && git -C $REPO push -q origin --delete $ZWEIG >>$LOG 2>&1
      zeile "ROT, VERURSACHER ZURÜCK: Rest der Gruppe $ZWEIG grün auf main (${REV[1,7]})"
      exit 1
    fi
    [[ $ERG == offen ]] && { zeile "NICHT GEPRÜFT nach der Rücknahme (${REV[1,7]}); nächste Runde: ${0:t} --pruefen ${REV[1,7]}"; exit 4 }
    gruppe_zurueck "auch nach der Rücknahme rot (Lauf $ROT_LAUF)"; exit 3
  fi
  zeile "FEHLER: Rücknahme nicht gepusht"
  git -C $REPO reset -q --hard origin/main
  gruppe_zurueck "Rücknahme nicht pushbar (Lauf $ROT_LAUF)"; exit 3
fi
gruppe_zurueck "kein Verursacher eindeutig zuordenbar (rot-nebenzweig.sh Exitcode $RNZ_RC, Lauf $ROT_LAUF)"
exit 3
