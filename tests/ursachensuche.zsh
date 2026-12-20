#!/bin/zsh
# Ursachensuche für Einträge mit Status „Fehlgeschlagen“ (Auswahlregel Teil 6; neue Fassung Punkt 12, Maintainer 20.12.2026:
# „Fehlgeschlagen automatisch: beim 2. Fehlversuch; nächster Lauf startet Ursachensuche Opus ≤ 20 Min. (wie
# spar-ursache-wache.zsh); Ursache gefunden → Todo mit Notiz + neuer Aufwandszeile (Design: designer passt Soll an);
# erneut gescheitert → Morgenbrief, Entscheid director“). Gerufen von den alten Läufen und der 24-Stunden-Schleife gleich,
# am Anfang eines Laufs; über das Kontingent entscheidet der Aufrufer.
#
#   tests/ursachensuche.zsh [--probe] [<höchstens Einträge>]   (Standard 1 Eintrag je Aufruf)
#     --probe   zeigt nur die Kandidaten (tests/fehlversuch.zsh kandidaten), kein Claude, schreibt nichts
#
# Je Eintrag: Arbeitskopie am Stand origin/main (nur lesen), claude -p --model opus mit dem Eintrag und dem Auftrag unten;
# die Uhr (tests/spar-ursache-wache.zsh, URSACHE_MIN, Standard 20 Min.) beginnt beim Start und beendet die Sitzung.
# Claude schreibt nur die Ergebnisdatei, eine Zeile:
#   gefunden<TAB><Ursache mit Beleg, ein Satz><TAB><Aufwand: <1–10> · Modell: Sonnet|Opus>
#   ohne<TAB><was geprüft wurde, ein Satz>
# Das Skript schreibt ins Board (tests/fehlversuch.zsh ursache …): gefunden → Todo, Zähler 0, neue Aufwandszeile;
# ohne oder Zeit abgelaufen → bleibt Fehlgeschlagen, Morgenbrief „Entscheid director“, nie wieder automatisch.
# Bricht Claude ohne Ergebnis und ohne Zeitablauf ab (Anmeldung, Netz), bleibt der Eintrag Kandidat für den nächsten Lauf.
# Ein Lauf zur Zeit (Sperre ~/halo-nacht/ursachensuche.lock.d). Protokoll ~/halo-nacht/ursachensuche.log.
# Zum Proben: HALO_REPO, HALO_US_FV (Befehl statt „zsh tests/fehlversuch.zsh“), HALO_US_CLAUDE (statt „claude“),
# HALO_US_BOARD (statt „zsh tests/board.sh“ für zeige), HALO_US_NACHT, HALO_US_WT, HALO_URSACHE_SEK und HALO_WACHE_TAKT (an spar-ursache-wache.zsh).
emulate -L zsh
setopt pipe_fail
HIER=${0:A:h} NAME=${0:t}
REPO=${HALO_REPO:-${HIER:h}}
FV_CMD=(${=${HALO_US_FV:-zsh $HIER/fehlversuch.zsh}})
CLAUDE_CMD=(${=${HALO_US_CLAUDE:-claude}})
NACHT=${HALO_US_NACHT:-$HOME/halo-nacht}
WT_BASIS=${HALO_US_WT:-$HOME/halo-ursache}
LOG=$NACHT/ursachensuche.log
mkdir -p $NACHT 2>/dev/null || LOG=/dev/null
source $HIER/lauf-hilfen.zsh   # log
MIN=${URSACHE_MIN:-20}
PROBE=; [[ $1 == --probe ]] && { PROBE=1; shift }
ANZAHL=${1:-1}
[[ $ANZAHL == <1-> ]] || { print -u2 "Aufruf: $NAME [--probe] [<höchstens Einträge>]"; exit 2 }
ende() { print -r -- "Ursachensuche: $1"; log "$1"; exit ${2:-0} }

T=$(mktemp -d) || ende "kein Zwischenordner, nichts getan" 1
"${FV_CMD[@]}" kandidaten > $T/kand 2>$T/kand.err || { rm -rf $T; ende "Kandidaten nicht lesbar ($(head -c 150 $T/kand.err 2>/dev/null | tr '\n' ' '))" 1 }
typeset -i N=$(grep -c . $T/kand)
if (( ! N )); then rm -rf $T; ende "keine fehlgeschlagenen Einträge ohne Ursachensuche"; fi
if [[ -n $PROBE ]]; then
  while IFS=$'\t' read -r id titel; do print -r -- "würde suchen: $id $titel"; done < $T/kand
  rm -rf $T; ende "Probe, $N Einträge"
fi

SPERRE=$NACHT/ursachensuche.lock.d
if ! mkdir $SPERRE 2>/dev/null; then
  p=$(<$SPERRE/pid 2>/dev/null)
  [[ -n $p ]] && kill -0 $p 2>/dev/null && { rm -rf $T; ende "läuft schon (PID $p)" }
  rm -rf $SPERRE; mkdir $SPERRE 2>/dev/null || { rm -rf $T; ende "Sperre nicht anlegbar" 1 }
fi
print $$ > $SPERRE/pid
WT= WACHE=
aufraeumen() {
  [[ -n $WACHE ]] && { pkill -P $WACHE sleep 2>/dev/null; kill $WACHE 2>/dev/null }
  [[ -n $WT && -d $WT ]] && { git -C $REPO worktree remove --force $WT 2>/dev/null; git -C $REPO worktree prune 2>/dev/null }
  rm -rf $T $SPERRE
}
trap aufraeumen EXIT
trap 'exit 1' INT TERM

git -C $REPO fetch -q origin main 2>/dev/null || true
STAND=$(git -C $REPO rev-parse -q --verify origin/main 2>/dev/null) || STAND=$(git -C $REPO rev-parse HEAD) || ende "Stand nicht lesbar" 1
typeset -i GEF=0 OHNE=0 OFFEN=0 i=0
while IFS=$'\t' read -r -u 3 id titel; do
  (( i++ >= ANZAHL )) && break
  mkdir -p $WT_BASIS
  WT=$WT_BASIS/${id}-$$
  git -C $REPO worktree add -q --detach $WT $STAND 2>/dev/null || { log "$id Arbeitskopie nicht anlegbar"; WT=; OFFEN+=1; continue }
  ERG=$T/$id.ergebnis SUCHE=$T/$id.suche MARKE=$T/$id.abbruch
  rm -f $ERG $MARKE
  print -r -- "eintrag $id $titel" > $SUCHE
  TEXT=$(${=${HALO_US_BOARD:-zsh $HIER/board.sh}} zeige $id 2>/dev/null </dev/null)
  SID=$(uuidgen | tr A-Z a-z)
  PROMPT="JETZT: Ursachensuche für einen fehlgeschlagenen Eintrag von halo.spaces, $(TZ=Europe/Vienna date '+%F %H:%M').
Arbeitskopie (Stand origin/main ${STAND[1,9]}, nur lesen): $WT
Ergebnisdatei (genau eine Zeile, mit Tabulatoren): $ERG
Zeitgrenze: $MIN Minuten; danach beendet das Skript die Sitzung (Rest: zsh $HIER/spar-ursache-wache.zsh --rest $SUCHE $MIN).

Auftrag (Maintainer 20.12.2026, neue Auswahlregel Punkt 12): Der Eintrag unten ist zweimal gescheitert (Notizen
„Fehlversuch n: …“). Finde die Ursache, belegt (Skill systematic-debugging: erst Belege, dann Schluss). Du änderst nichts:
kein Code, kein Commit, kein Push, keine Board-Schreibbefehle (tests/board.sh nur zeige, suche, export). Eigene Testläufe nur,
wenn zsh tests/mac-frei.zsh „frei“ meldet, nur mit --only und --port 2865. Ergebnis als eine Zeile in die Ergebnisdatei:
  gefunden<TAB><Ursache mit Beleg, ein Satz><TAB>Aufwand: <1–10> · Modell: Sonnet|Opus
  ohne<TAB><was geprüft wurde und warum ohne Befund, ein Satz>
Die Aufwandszeile schätzt den Bau mit der gefundenen Ursache neu (Skala in AGENTS.md „Aufwandszeile“; bis Aufwand 4 immer
Sonnet). Design-Einträge („zur Abnahme“): nur die technische Ursache; das Soll passt der designer an.

Eintrag:
$TEXT"
  log "$id Start Claude (opus), Sitzung $SID, Grenze $MIN Min."
  # (stdin /dev/null: Claude und Wache lesen nie mit)
  zsh $HIER/spar-ursache-wache.zsh $SUCHE $ERG $SID $MARKE $MIN </dev/null &
  WACHE=$!
  ( cd $WT && "${CLAUDE_CMD[@]}" -p --model opus --session-id $SID --permission-mode auto "$PROMPT" ) </dev/null > $T/$id.out 2>&1
  RC=$?
  pkill -P $WACHE sleep 2>/dev/null; kill $WACHE 2>/dev/null; wait $WACHE 2>/dev/null; WACHE=
  git -C $REPO worktree remove --force $WT 2>/dev/null; WT=
  z=$(grep -m1 -E $'^(gefunden|ohne)\t' $ERG 2>/dev/null)
  if [[ $z == gefunden$'\t'* ]]; then
    f=("${(@ps:\t:)z}")
    "${FV_CMD[@]}" ursache $id gefunden "$f[2]" ${f[3]:+"$f[3]"} >> $LOG 2>&1 || log "$id Board-Schreiben gescheitert (gefunden)"
    GEF+=1; log "$id gefunden: $f[2]"
  elif [[ $z == ohne$'\t'* ]]; then
    "${FV_CMD[@]}" ursache $id ohne "${z#ohne$'\t'}" >> $LOG 2>&1 || log "$id Board-Schreiben gescheitert (ohne)"
    OHNE+=1; log "$id ohne Befund: ${z#ohne$'\t'}"
  elif [[ -s $MARKE ]]; then
    "${FV_CMD[@]}" ursache $id ohne "nach $MIN Minuten ohne Befund abgebrochen" >> $LOG 2>&1 || log "$id Board-Schreiben gescheitert (Zeit)"
    OHNE+=1; log "$id nach $MIN Min. ohne Befund abgebrochen"
  else
    OFFEN+=1; log "$id ohne Ergebnis (Exitcode $RC, kein Zeitablauf): bleibt Kandidat; $(tail -c 200 $T/$id.out | tr '\n' ' ')"
  fi
done 3< $T/kand
ende "gefunden $GEF, ohne Befund $OHNE, ohne Ergebnis $OFFEN (von $N Kandidaten, höchstens $ANZAHL je Aufruf)"
