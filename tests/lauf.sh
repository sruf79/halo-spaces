#!/bin/zsh
export HALO_LAUF=lauf
# 24-Stunden-Schleife (Bauplan ~/halo-director/2026-12-20-fable-bauplan-24h.md, Schritt C; Maintainer 20.12.2026 „alle
# empfehlungen von dir sind ok“, ENTSCHEIDUNGEN.md „24-Stunden-Schleife“). Ein Lauf statt Tagesroutine und Nachtlauf:
# von START (01:30) bis RUHE_AB (23:00) jede Runde dieselben Schritte, Tag und Nacht unterscheiden sich nur durch die
# Werte in tests/lauf.conf (Kopie ~/.config/halo-spaces/lauf.conf, HALO_LAUF_CONF):
#   1. Pflicht zur Uhrzeit (Release der Nacht ab START, solange main grün mit Produkt-Commits; Morgen-Release
#      MORGEN_GRUEN bis MORGEN_RELEASE_BIS; Nachtbericht danach; Tagesbericht ab RUHE_AB) → erledigen.
#   2. Rot auf main (letzter Push-Lauf rot, keine Gruppe unterwegs) bzw. roter Nebenzweig pruef/rot-* → Reparatur
#      (Claude) bzw. Rücknahme (tests/rot-nebenzweig.sh): nachts Reparatur bis REPARATUR_BIS, tagsüber höchstens eine.
#   3. Ursachensuche für „Fehlgeschlagen“ (tests/ursachensuche.zsh, Opus ≤ 20 Min., W7) und Abnahme der Design-Einträge
#      (tests/abnahme-je-lauf.zsh, einziger Abnahme-Weg; Opus; prüft frei > 0 und Mac selbst), beide nur bei frei > 0.
#   4. Freies Kontingent messen (tests/frei-messen.zsh, Schritt A), 5-Stunden-Fenster tagsüber, Woche bis WOCHE_MAX.
#   5. Gruppe wählen (tests/gruppe-waehlen.zsh, Schritt A, Auswahlregel), aber erst, wenn auf dem Mac kein Testlauf läuft oder
#      ansteht (mac_testet in tests/lauf-hilfen.zsh; Maintainer 22.12.2026, ersetzt das gleichzeitige Bauen und Testen des
#      Bauplans vom 20.12.): sonst Arbeit ohne Claude bis zum nächsten Takt; Pflichten, Rot, Gruppen nach main laufen weiter.
#      Wartet die Bau-Runde länger als CI_MAX Minuten (Test hängt), baut sie trotzdem und meldet es dem director.
#   6. Gruppe bauen: Claude-Runde nach tests/lauf-auftrag.md im eigenen Klon ~/halo-lauf/repo, Zweig
#      pruef/gruppe-<datum>-<nr>, Arbeitskopie ~/halo-lauf/gruppe-<datum>-<nr>, Agenten AGENTEN_NACHT bzw. AGENTEN_TAG.
#   7. Fertige Gruppe nach main: tests/gruppe-nach-main.zsh abgekoppelt (eine zugleich, Sperre gruppe.lock); die nächste
#      Bau-Runde wartet bis zum Ende ihrer Testrunde (Schritt 5). Nach LETZTER_PUSH wartet eine Gruppe auf die Nacht.
#   8. Nichts wählbar → Arbeit ohne Claude (ARBEIT_OHNE_CLAUDE, tests/sparmodus-arbeit.zsh), warten bis zur nächsten
#      vollen Viertelstunde (TAKT).
# Puls: zu Beginn jedes Schritts eine Zeile nach ~/halo-nacht/lauf.puls (Tab: Zeit, Schritt, „wartet bis“ HH:MM oder -,
# PID der Claude-Runde oder -, Text; im Trockenlauf „TROCKEN“ vor dem Text) für Stillstand-Wächter und Leitstand.
# Höchstdauern: jede Claude-Runde RUNDE_MAX (Abnahme ABNAHME_MAX), höchstens bis RUHE_AB und nachts bis MORGEN_GRUEN, solange
# das Morgen-Release offen ist; eine Wache beendet sie, ihre Einträge gehen ohne Fehlversuch zurück auf In Progress.
# Kein Schritt wartet ohne Grenze. Sperren: ~/halo-nacht/schleife.lock („PID Startzeit“, tote PID oder andere Startzeit wird
# übernommen); ~/halo-nacht/lauf.lock (nur PID, Bedeutung wie bisher „Nacht-Teil läuft“) nur von START bis zum Nachtbericht.
# Berichte (vorerst zwei, Maintainer 20.12. F4): ~/halo-berichte/<datum>-nachtlauf.md und <datum>-tagesroutine.md.
# Protokoll: nachts ~/halo-nacht/<datum>.log (wie der Nachtlauf), tagsüber <datum>-lauf.log.
#   lauf.sh [<Repo>]                           scharf (Dienst at.halo-spaces.lauf; Repo Standard ~/halo-lauf/repo, eigener Klon,
#                                              nie ~/halo-spaces); endet ab RUHE_AB (der Dienst startet um START neu)
#   lauf.sh --trocken [--einmal] [--bis <ISO>] [<Repo>]
#                                              schreibt je Schritt nur „würde jetzt: …“ (Protokoll <datum>-lauf-trocken.log, Puls
#                                              lauf-trocken.puls mit TROCKEN, Ergebnisse lauf-gnm-* bleiben unberührt, Berichte
#                                              nach ~/halo-nacht/<datum>-lauf-trocken-*.md): kein Claude, kein
#                                              Push, kein Board, keine Arbeitskopie, kein lauf.lock; liest git, gh und Board. Läuft
#                                              durch die Ruhezeit (24-Stunden-Probe). Mit HALO_JETZT=<ISO-Zeit> läuft eine
#                                              simulierte Uhr (Warten springt), --bis <ISO> beendet die Probe, --einmal nach einer Runde.
# Pausen: ~/halo-nacht/pausen.txt, nachts Routine „nachtlauf“, tagsüber „tagesroutine“ (oder „alle“).
# Schnittstellen der Skripte aus Schritt A und Teilen 5–7 (fehlt eines, überspringt die Schleife den Schritt mit einer Zeile):
#   tests/frei-messen.zsh [--jetzt <ISO>] [--gespeichert] letzte Zeile „frei <Punkte> …“ (Wertesatz nach HALO_LAUF_PHASE)
#   tests/gruppe-waehlen.zsh --frei <n> --phase <p> --bis <HH:MM> --ohne <IDs>   Zeile 1 „gruppe <Name>“, danach je Eintrag
#                                                        „<Item-ID>\t<Aufwand>\t<Modell>\t<Titel>“; Exitcode ≠ 0 = nichts wählbar
#   tests/abnahme-je-lauf.zsh --frei <n>                 Abnahme samt Board (Teil 5); „Abnahme je Lauf: keine …/verschoben …“ = nichts getan
#   tests/fehlversuch.zsh kandidaten                     „Fehlgeschlagen“ ohne Ursachensuche (Teil 6); neu <id> <Grund> aus
#                                                        tests/gruppe-nach-main.zsh und tests/rot-nebenzweig.sh
#   tests/ursachensuche.zsh 1                            Ursachensuche für einen Eintrag (Teil 6)
emulate -L zsh
setopt extendedglob
export TZ=Europe/Vienna
zmodload zsh/datetime
path=(~/.local/bin /opt/homebrew/bin /usr/local/bin /Library/Frameworks/Python.framework/Versions/Current/bin $path)

TROCKEN= EINMAL= BIS_SIM=
while (( $# )); do
  case $1 in
    --trocken) TROCKEN=1 ;;
    --einmal) EINMAL=1 ;;
    --bis) BIS_SIM=$2; shift ;;
    --*) print -u2 "Aufruf: ${0:t} [--trocken [--einmal] [--bis <ISO>]] [<Repo>]"; exit 2 ;;
    *) break ;;
  esac
  shift
done
HIER=${0:A:h}
NACHT=${HALO_NACHT_DIR:-$HOME/halo-nacht}
BERICHTE=${HALO_BERICHTE:-$HOME/halo-berichte}
LAUF_DIR=${HALO_LAUF_DIR:-$HOME/halo-lauf}
SPACES=${HALO_SPACES_REPO:-$HOME/halo-spaces}
SPACES=${SPACES:A}   # zweistufig: in ${${…:-…-…}:A} bliebe das „-“ als internes Zeichen (Byte 0x9b) im Pfad
REPO=${1:-${HALO_LAUF_REPO:-$LAUF_DIR/repo}}
[[ -n $TROCKEN && ! -e $REPO/.git && -z $1 ]] && REPO=$SPACES   # Trockenlauf vor der Einrichtung: liest nur
REPO=${REPO:A}
R=sruf79/halo-spaces
if [[ ! -e $REPO/.git ]]; then print -u2 "FEHLER: kein Klon unter $REPO (einrichten: git clone … $LAUF_DIR/repo)"; exit 2; fi
if [[ -z $TROCKEN && $REPO == $SPACES ]]; then print -u2 "FEHLER: die Schleife arbeitet nie in ~/halo-spaces (Bauplan Punkt 4)"; exit 2; fi
T=$REPO/tests
mkdir -p $NACHT $BERICHTE

# --- Werte: Standard, dann lauf.conf (nur SCHLÜSSEL=Wert) ---
typeset -A K
K=(START 01:30 TAG_AB 06:30 REPARATUR_BIS 03:30 MORGEN_GRUEN 07:30 MORGEN_RELEASE_BIS 08:15
   MORGEN_RELEASE_MIN 3 LETZTER_BEGINN 21:15 LETZTER_PUSH 21:30 RUHE_AB 23:00 NUR_TAG nein
   AGENTEN_NACHT 4 AGENTEN_TAG 2 LANG_NACHT ja LANG_TAG nein FUENF_STUNDEN_MAX_TAG 80 WOCHE_MAX 98
   RUNDE_MAX 120 RELEASE_MIN 45 ABNAHME_MAX 60 CI_MAX 180 TESTRUNDE 90 TROCKEN_RUNDE 30 LIMIT_PAUSE 30 TAKT 15 MODELL_STARK opus MODELL_ROUTINE sonnet
   ARBEIT_OHNE_CLAUDE aus BOARD_DURCHGANG an FREI_BIS_TAG 20:30 GRUPPE_MIN 3 GRUPPE_MAX_NACHT 6 GRUPPE_MAX_TAG 4
   PUNKTE_JE_AUFWAND_SONNET 0.3 PUNKTE_JE_AUFWAND_OPUS 0.8)
KONF_DATEI=${HALO_LAUF_CONF:-$HOME/.config/halo-spaces/lauf.conf}
[[ -r $KONF_DATEI ]] || KONF_DATEI=$HIER/lauf.conf
# danach lauf-lokal.conf neben der Kopie (eigene Werte des Testrechners, z. B. NUR_TAG=ja in Stufe 1): die Kopierliste
# tests/sk-paare.zsh überschreibt lauf.conf mit dem Repo-Stand, lauf-lokal.conf nie
for f in $KONF_DATEI ${KONF_DATEI:h}/lauf-lokal.conf; do
  [[ -r $f ]] || continue
  while IFS= read -r z; do
    z=${z%%\#*}; z=${z##[[:space:]]##}; z=${z%%[[:space:]]##}
    [[ $z == (#b)([A-Z0-9_]##)=(*) ]] || continue
    (( ${+K[$match[1]]} )) || { print -u2 "${f:t}: unbekannter Schlüssel $match[1] – übergangen"; continue }
    K[$match[1]]=$match[2]
  done < $f
done

LOG=/dev/null
source $HIER/lauf-hilfen.zsh   # log, an_neon, pause_*, mac_belegt, vorrang_datei
iso_epoch() { date -j -v0S -f '%Y-%m-%dT%H:%M%z' "${1%:*}${1##*:}" +%s 2>/dev/null }
SIM=
if [[ -n $HALO_JETZT ]]; then
  [[ -n $TROCKEN ]] || { print -u2 "HALO_JETZT nur mit --trocken"; exit 2 }
  SIM=$(iso_epoch $HALO_JETZT) || { print -u2 "HALO_JETZT unlesbar (Form 2026-12-20T03:00+01:00)"; exit 2 }
fi
SIM_ENDE=; [[ -n $BIS_SIM ]] && { SIM_ENDE=$(iso_epoch $BIS_SIM) || { print -u2 "--bis unlesbar"; exit 2 } }
jetzt() { print -r -- ${SIM:-$EPOCHSECONDS} }
hm() { date -r ${1:-$(jetzt)} +%H:%M }
uhr() { date -j -r $(jetzt) -v${1%%:*}H -v${1##*:}M -v0S +%s }   # HH:MM am Tag von jetzt
log() { print -r -- "$(date -r $(jetzt) '+%F %T')${SIM:+ (sim)} $*" >> $LOG }
PULS=$NACHT/lauf.puls; [[ -n $TROCKEN ]] && PULS=$NACHT/lauf-trocken.puls   # nie in den echten Puls (Fable A17/F3 b)
puls() {   # <Schritt> [<wartet bis Epoch>] [<PID>] [<Text>]
  local wb=-; [[ $2 == <-> ]] && wb=$(hm $2)
  print -r -- "$(date -r $(jetzt) '+%FT%T%z')"$'\t'"$1"$'\t'"$wb"$'\t'"${3:--}"$'\t'"${TROCKEN:+TROCKEN }$4" >> $PULS
}
zeilen() { if [[ -r $1 ]]; then wc -l < $1 | tr -d ' '; else print 0; fi }
puls_kuerzen() { (( $(zeilen $PULS) > 2000 )) && { tail -1000 $PULS > $PULS.neu && mv -f $PULS.neu $PULS } }
wuerde() { log "würde jetzt: $*"; [[ -n $TROCKEN ]] && print -r -- "$(hm) würde jetzt: $*" }

# --- Tag, Phase, Dateien (je Runde neu: die Uhr geht über Mitternacht) ---
phase() {
  local t=$(jetzt)
  if (( t >= $(uhr $K[RUHE_AB]) || t < $(uhr $K[START]) )); then print ruhe
  elif (( t < $(uhr $K[TAG_AB]) )); then print nacht
  elif (( t < $(uhr $K[LETZTER_BEGINN]) )); then print tag
  else print abend; fi
}
dateien_setzen() {
  TAG=$(date -r $(jetzt) +%F) PHASE=$(phase)
  if [[ -n $TROCKEN ]]; then LOG=$NACHT/$TAG-lauf-trocken.log PFX=$NACHT/$TAG-lauf-trocken
  elif [[ $PHASE == nacht ]]; then LOG=$NACHT/$TAG.log PFX=$NACHT/$TAG-lauf
  else LOG=$NACHT/$TAG-lauf.log PFX=$NACHT/$TAG-lauf; fi
  RUNDEN=$PFX-runden.tsv GRUPPEN=$PFX-gruppen.tsv
}
WARTESCHLANGE=$NACHT/lauf-gruppen-warten.tsv; [[ -n $TROCKEN ]] && WARTESCHLANGE=$NACHT/lauf-trocken-gruppen-warten.tsv
marke() { print -r -- $NACHT/$TAG.${TROCKEN:+trocken-}pflicht-$1 }
erledigt() { [[ -e $(marke $1) ]] }
markieren() { print -r -- "$2" > $(marke $1); log "Pflicht $1: $2" }

warten_bis() {   # <Epoch> <Grund> – ohne Claude; simulierte Uhr springt
  local bis=$1
  (( bis > $(jetzt) )) || return 0
  GEWARTET=1   # Merker für die Mindestdauer am Schleifenkopf
  puls warten $bis - "$2"
  log "Wartezeit ohne Claude bis $(hm $bis) ($2)"
  if [[ -n $SIM ]]; then SIM=$bis; return 0; fi
  while (( EPOCHSECONDS < bis )); do sleep $(( bis - EPOCHSECONDS > 60 ? 60 : bis - EPOCHSECONDS )); done
}
viertelstunde() { local q=$(( K[TAKT] * 60 )); print $(( ($(jetzt) / q + 1) * q )) }

# --- Sperren ---
SCHLEIFE_LOCK=$NACHT/schleife.lock; [[ -n $TROCKEN ]] && SCHLEIFE_LOCK=$NACHT/schleife-trocken.lock
LAUF_LOCK=$NACHT/lauf.lock
export HALO_SCHLEIFE_PID=$$   # K0: mac_belegt (auch in mac-frei.zsh) zählt die eigene lauf.lock nicht als „Nachtlauf“
# Startzeit ohne doppelte und angehängte Leerzeichen (ps füllt den Tag auf und hängt Leerzeichen an; read kürzt sie)
lstart() { local a; a=(${="$(ps -o lstart= -p $1 2>/dev/null)"}); print -r -- "${(j: :)a}" }
sperre_lebt() { local p s; [[ -r $1 ]] || return 1; read -r p s < $1; [[ $p == <-> ]] && kill -0 $p 2>/dev/null && [[ $(lstart $p) == "${(j: :)${=s}}" ]] }
dateien_setzen
if sperre_lebt $SCHLEIFE_LOCK; then log "Schleife läuft schon ($(<$SCHLEIFE_LOCK)) – Ende"; exit 0; fi
[[ -e $SCHLEIFE_LOCK ]] && log "Sperre $SCHLEIFE_LOCK übernommen (Prozess $(cut -d' ' -f1 $SCHLEIFE_LOCK) lebt nicht mehr)"
print -r -- "$$ $(lstart $$)" > $SCHLEIFE_LOCK
WACHE= RUNDE_SID=
lauf_lock_weg() { [[ -z $TROCKEN && -r $LAUF_LOCK && $(<$LAUF_LOCK) == $$ ]] && rm -f $LAUF_LOCK }
trap 'puls ende - - "Schleife beendet"; rm -f $SCHLEIFE_LOCK; lauf_lock_weg; [[ -n $WACHE ]] && kill $WACHE 2>/dev/null; [[ -n $RUNDE_SID ]] && pkill -f -- "--session-id $RUNDE_SID"' EXIT
trap 'exit 1' INT TERM HUP
puls_kuerzen
puls start - - "Schleife gestartet (PID $$, ${TROCKEN:+Trockenlauf, }Repo $REPO, Werte $KONF_DATEI)"
log "Start ${TROCKEN:+(Trockenlauf) }PID $$, Repo $REPO, Werte $KONF_DATEI"
# Testrunde durch Neustart abgerissen (lauf-gnm-*.zeile ohne .rc und ohne .rc.gelesen, gruppe.lock tot, Protokoll über eine
# Minute alt): Ergebnis 6 schreiben, nach_main reiht sie wie „abgelehnt“ wieder ein, schon gepusht nur noch als --pruefen
# (Fable-Prüfung 22.12.2026 A3 und Gegenprüfung; nur beim Start)
if [[ -z $TROCKEN ]] && ! sperre_lebt $NACHT/gruppe.lock; then
  for z in $NACHT/lauf-gnm-*.zeile(N); do
    b=${z%.zeile}
    [[ -e $b.rc || -e $b.rc.gelesen ]] && continue
    (( EPOCHSECONDS - $(stat -f %m $b.txt 2>/dev/null || print 0) > 60 )) || continue
    print 6 > $b.rc; log "${b:t}: Testrunde abgerissen (Neustart) – wird wieder eingereiht"
  done
fi
# Release-Runde durch Neustart abgerissen (Merker .laeuft aus release_runde liegt noch): sofort an den director, ein halb
# fertiges Release (Marke da, nicht veröffentlicht) ginge sonst still als „nichts zu veröffentlichen“ durch (Fable 27.12.2026 M4/A6)
if [[ -z $TROCKEN ]]; then
  for z in $NACHT/*-lauf-(release-nacht|morgen-release).laeuft(N); do
    log "${z:t}: Release-Runde abgerissen (Neustart) – director gemeldet"
    HALO_NEON_SITZUNG=director an_neon "INFO [lauf] Release-Runde ${${z:t}%.laeuft} durch Neustart der Schleife abgerissen (gestartet $(<$z)). Bitte prüfen, ob release.sh eine Marke ohne Veröffentlichung hinterließ." lauf >/dev/null 2>&1
    rm -f $z
  done
fi

# --- Claude-Runde mit Wache ---
RUNDE_NR=0 RUNDE_RC=0 RUNDE_OUT= ABGEBROCHEN=
frist() {   # <Minuten> → Epoch: höchstens RUHE_AB, nachts höchstens MORGEN_GRUEN, solange das Morgen-Release offen ist
  local f=$(( $(jetzt) + $1 * 60 )) r=$(uhr $K[RUHE_AB]) m=$(uhr $K[MORGEN_GRUEN]) t=$(jetzt)
  (( r > t && r < f )) && f=$r
  [[ $K[NUR_TAG] != ja ]] && ! erledigt morgen-release && (( t < m && m < f )) && f=$m
  print $f
}
claude_runde() {   # <Art> <Modell> <Prompt> <Ordner> <Frist>
  local art=$1 modell=$2 prompt=$3 ordner=$4 fr=$5 sid out t0=$(jetzt) cpid
  RUNDE_NR=$(( $(zeilen $RUNDEN) + 1 ))
  ABGEBROCHEN= RUNDE_OUT=$PFX-runde$RUNDE_NR.txt
  if [[ -n $TROCKEN ]]; then
    puls runde-$art $fr - "würde Claude-Runde $art mit $modell starten"
    wuerde "Claude-Runde $art mit $modell in $ordner, Frist $(hm $fr)"
    print -r -- "$RUNDE_NR"$'\t'"$PHASE"$'\t'"$art"$'\t'"$(hm $t0)"$'\t'"-"$'\t'"trocken" >> $RUNDEN
    # angenommene Dauer der Runde, damit der Trockenlauf im Takt eines echten Tages bleibt (simulierte Uhr springt)
    local d=$(( t0 + K[TROCKEN_RUNDE] * 60 )); (( d > fr )) && d=$fr
    warten_bis $d "Trockenlauf: angenommene Dauer der Runde $art"
    RUNDE_RC=0; return 0
  fi
  sid=$(uuidgen | tr A-Z a-z) RUNDE_SID=$sid
  ( while (( EPOCHSECONDS < fr )); do sleep 30; done; pkill -f -- "--session-id $sid" ) &
  WACHE=$!
  ( cd $ordner && claude -p --model $modell --session-id $sid --permission-mode auto "$prompt" ) > $RUNDE_OUT 2>&1 &
  cpid=$!
  puls runde-$art $fr $cpid "Modell $modell, Sitzung $sid"
  log "Runde $RUNDE_NR ($art) mit $modell, Sitzung $sid, Frist $(hm $fr)"
  wait $cpid; RUNDE_RC=$?
  kill $WACHE 2>/dev/null; WACHE= RUNDE_SID=
  (( EPOCHSECONDS >= fr )) && ABGEBROCHEN=1
  log "Runde $RUNDE_NR beendet (Exitcode $RUNDE_RC${ABGEBROCHEN:+, von der Wache beendet}): $(tail -c 300 $RUNDE_OUT | tr '\n' ' ')"
  print -r -- "$RUNDE_NR"$'\t'"$PHASE"$'\t'"$art"$'\t'"$(hm $t0)"$'\t'"$(hm)"$'\t'"$RUNDE_RC${ABGEBROCHEN:+ abgebrochen}" >> $RUNDEN
  if grep -qiE "usage limit|hit your limit|limit reached|rate limit" $RUNDE_OUT; then
    RUNDE_RC=9; warten_bis $(( $(jetzt) + K[LIMIT_PAUSE] * 60 )) "Limit"
  fi
  return 0
}
kopf() {   # <JETZT-Zeile> <Ergebnisdatei> <Abschnittsdatei> [<Ordner> <Zweig>]
  print -r -- "JETZT: $1
Heute: $TAG. Phase: $PHASE (Werte: Agenten $( [[ $PHASE == nacht ]] && print $K[AGENTEN_NACHT] || print $K[AGENTEN_TAG] ), lange Läufe ohne Claude $( [[ $PHASE == nacht ]] && print $K[LANG_NACHT] || print $K[LANG_TAG] )). Jetzt: $(hm). Diese Runde endet spätestens $(hm $(frist $K[RUNDE_MAX])).
Ergebnisdatei: $2. Berichtsabschnitt: $3. Rückfragen an den Maintainer: $PFX-rueckfragen.md. Protokoll: $LOG.
Klon der Schleife: $REPO (main).${4:+ Arbeitsordner: $4 (Zweig $5).}
Kontingent: ${FREI_ZEILE:-nicht gemessen}

$(<$T/lauf-auftrag.md)"
}
ergebnis_zeile() { [[ -r $1 ]] && head -1 $1 }
abschnitt() {   # <Name> → Pfad des Berichtsabschnitts; erste Zeile merkt die Phase (Nacht- bzw. Tagesbericht)
  local f=$PFX-$1-abschnitt.md
  [[ -z $TROCKEN && ! -e $f ]] && print -r -- "<!-- phase: $PHASE -->" > $f
  print -r -- $f
}

# --- Board (nur scharf) ---
# board.sh und gruppe-waehlen.zsh aus der Kopie neben lauf.sh (~/.config/halo-spaces, tests/sk-paare.zsh) wie gruppe-nach-main.zsh,
# sonst aus dem Klon: so wirken neue Befehle (board.sh wartet) gleich nach dem Erneuern der Kopien, nicht erst nach dem Push
BOARD_SH=$HIER/board.sh; [[ -r $BOARD_SH ]] || BOARD_SH=$T/board.sh
board() { if [[ -n $TROCKEN ]]; then wuerde "board.sh $1 $2 ${3[1,100]}"; return 0; fi; zsh $BOARD_SH "$@" >/dev/null 2>&1 || log "WARNUNG: board.sh $1 $2 gescheitert" }
# Nicht wählbare Einträge (tests/gruppe-waehlen.zsh schreibt A/B, rueckgaben_auswerten „wartet“; Fable 25.12.2026 Abschnitt 5)
NW=${HALO_NICHT_WAEHLBAR:-$NACHT/nicht-waehlbar.tsv}; [[ -n $TROCKEN ]] && NW=$NACHT/lauf-trocken-nicht-waehlbar.tsv
nw_merken() {   # <id> <Art> <Grund> <Titel> – Zeile setzen oder ersetzen, Beginn und „gemeldet“ einer alten Zeile bleiben
  local alt seit=$(jetzt) gem=-
  alt=$(awk -F'\t' -v i=$1 -v a=$2 '$1 == i && $2 == a' $NW 2>/dev/null | head -1)
  [[ -n $alt ]] && seit=$(cut -f3 <<< $alt) gem=$(cut -f6 <<< $alt)
  { awk -F'\t' -v i=$1 -v a=$2 '!($1 == i && $2 == a)' $NW 2>/dev/null
    print -r -- "$1"$'\t'"$2"$'\t'"$seit"$'\t'"${3//$'\t'/ }"$'\t'"${4//$'\t'/ }"$'\t'"${gem:--}" } > $NW.neu && mv -f $NW.neu $NW
}
nw_melden() {   # Einträge über 3 Tage in der Liste: einmal je Eintrag eine INFO an den director (Teil D)
  [[ -z $TROCKEN && -s $NW ]] || return 0
  local t=$(jetzt) z
  z=$(awk -F'\t' -v t=$t '$3 ~ /^[0-9]+$/ && t - $3 > 3 * 86400 && $6 == "-" { printf "%s%s (%s: %s)", (n++ ? "; " : ""), substr($1, length($1) - 4), $2, $4 }' $NW)
  [[ -n $z ]] || return 0
  awk -F'\t' -v OFS='\t' -v t=$t '$3 ~ /^[0-9]+$/ && t - $3 > 3 * 86400 && $6 == "-" { $6 = t } { print }' $NW > $NW.neu && mv -f $NW.neu $NW
  log "nicht wählbar über 3 Tage, an director: ${z[1,300]}"
  HALO_NEON_SITZUNG=director an_neon "INFO [lauf] Seit über 3 Tagen nicht wählbar: ${z[1,1500]}. Liste $NW; die Sperre löst sich mit dem nächsten Status, dem Commit auf main, nach 14 Tagen bzw. wenn der Zusatz „wartet auf“ am Board fällt." lauf >/dev/null 2>&1
  return 0
}

# --- Status folgt der Lage (OKoEM Schritt 2, Maintainer 27.12.2026: „der Status am Board folgt daraus automatisch“) ---
# Lage aus den Board-Zeilen der Commits (eine Stelle: tests/board-nach-release.zsh --lage, im eigenen Klon). Je Runde: Todo oder
# In Progress mit nicht zurückgenommenem Commit „Board: <Kennung>“ ohne „teilweise“ auf einem Zweig oder auf main → „Wartet auf
# Prüfung“. Nie für Einträge mit Zeile in in-arbeit.tsv (gerade in Arbeit), nie bei „teilweise“, nie nach einer Rückgabe (letzter
# Vermerk Fehlversuch, zurück auf Todo, „Abnahme: Rest“/„Mangel“; director 27.12.2026), nie Done. Lage nicht lesbar (git oder
# Board): nichts setzen, eine Zeile im Protokoll, die Wahl läuft wie bisher.
BNR_SKRIPT=$HIER/board-nach-release.zsh; [[ -r $BNR_SKRIPT ]] || BNR_SKRIPT=$T/board-nach-release.zsh
IN_ARBEIT=${HALO_IN_ARBEIT:-$NACHT/in-arbeit.tsv}
BOARD_ZEILE_AB=${HALO_BOARD_ZEILE_AB:-2026-12-28}   # Einführung der Board-Zeile (Zählung „Produkt-Commits ohne Board-Zeile“)
lage_lesen() {   # → $PFX-lage.tsv; 1 = nicht lesbar
  HALO_REPO=$REPO zsh $BNR_SKRIPT --lage > $PFX-lage.tsv.neu 2>>$LOG && mv -f $PFX-lage.tsv.neu $PFX-lage.tsv && return 0
  rm -f $PFX-lage.tsv.neu; return 1
}
lage_folgen() {
  local id st lage h zw tw titel rg n=0
  [[ -r $BNR_SKRIPT ]] || { log "Lage: ${BNR_SKRIPT:t} fehlt – Status unverändert"; return 0 }
  lage_lesen || { log "Lage nicht lesbar (git oder Board) – Status unverändert, Wahl wie bisher"; return 0 }
  while IFS=$'\t' read -r id st lage h zw tw titel rg; do
    [[ $st == (Todo|In\ Progress) && $lage == (zweig|main) && $tw == - && $rg != rueckgabe ]] || continue
    [[ -s $IN_ARBEIT ]] && cut -f2 $IN_ARBEIT 2>/dev/null | grep -qxF -- $id && continue
    board notiz $id "**$(date -r $(jetzt) '+%d.%m.%Y %H:%M'):** Status folgt der Lage: Commit $h mit Board-Zeile auf ${${zw:#-}:-main} (tests/lauf.sh), Wartet auf Prüfung."
    board status $id pruefung
    log "Lage: $id ($titel) $st → Wartet auf Prüfung (Commit $h auf ${${zw:#-}:-main})"
    n=$(( n + 1 ))
  done < $PFX-lage.tsv
  (( n )) && log "Lage: $n Einträge auf Wartet auf Prüfung"
  return 0
}
zweig_bauten_text() {   # Text für den Kopf der Bau-Runde: Zeilen aus zweig-bauten.tsv ohne die Einträge der eigenen Gruppe, höchstens 40
  local f=$NACHT/zweig-bauten.tsv z own=${(j:|:)${(f)"$(cut -f1 <<< $AUSWAHL)"}}
  local -a zl
  if [[ -s $f ]]; then
    while IFS=$'\t' read -r k id zw h al titel; do
      [[ -n $own && $id == (${~own}) ]] && continue
      zl+=("$k, $zw, $h, $titel")
    done < $f
  fi
  if (( ${#zl} )); then print -r -- "Gebaut, noch nicht auf main (Kennung, Zweig, Commit, Titel):"$'\n'"${(F)${(@)zl[1,40]}}"
  else print -r -- "Gebaut, noch nicht auf main: nichts bekannt"; fi
}
zweig_bauten() {   # → $NACHT/zweig-bauten.tsv: Einträge mit Lage „zweig“ (gebaut, noch nicht auf main), ältester zuerst (Fable 30.12.2026)
  local id st lage h zw tw titel rg ct alter n=0 out=$NACHT/zweig-bauten.tsv
  [[ -r $PFX-lage.tsv ]] || { log "Zweig-Bauten: ${PFX:t}-lage.tsv fehlt oder nicht lesbar – Datei bleibt, Runde wie bisher"; return 0 }
  : > $out.neu 2>/dev/null || { log "Zweig-Bauten: $out.neu nicht schreibbar – Datei bleibt"; return 0 }
  while IFS=$'\t' read -r id st lage h zw tw titel rg; do
    [[ $lage == zweig ]] || continue
    ct=$(git -C $REPO log -1 --format=%ct $h 2>/dev/null)
    [[ $ct == <-> ]] && alter=$(( (${$(jetzt)} - ct) / 3600 )) || alter=0
    print -r -- "${id[-5,-1]}"$'\t'"$id"$'\t'"${zw:--}"$'\t'"$h"$'\t'"$alter"$'\t'"$titel"
  done < $PFX-lage.tsv | sort -t$'\t' -k5,5nr > $out.neu
  mv -f $out.neu $out 2>/dev/null || { rm -f $out.neu; log "Zweig-Bauten: Datei nicht ersetzt"; return 0 }
  return 0
}
lage_zahlen() {   # zwei feste Zeilen für den Bericht an den director (täglich mit dem Tages- und Nachtbericht)
  local n=? m=? c h
  if [[ -r $BNR_SKRIPT ]] && lage_lesen; then
    # Status passt nicht zur Lage: was lage_folgen setzen würde (Todo/In Progress mit Commit ohne „teilweise“ und ohne Rückgabe
    # auf Zweig oder main, nicht in Arbeit) und Wartet auf Prüfung mit nur zurückgenommenen Commits; im Release entscheidet
    # tests/board-nach-release.zsh
    n=$(awk -F'\t' 'FILENAME != ARGV[ARGC-1] { ia[$2] = 1; next }
                    ($2 == "Todo" || $2 == "In Progress") && ($3 == "zweig" || $3 == "main") && $6 == "-" && $8 != "rueckgabe" && !($1 in ia) { k++ }
                    $2 == "Wartet auf Prüfung" && $3 == "zurueck" { k++ } END { print k + 0 }' ${IN_ARBEIT:A}(N) $PFX-lage.tsv)
  fi
  # Produkt-Commits ohne Board-Zeile: Commits auf origin/main seit der Einführung, die extension/ ändern, ohne Zeile „Board: PVTI_…“
  if c=$(git -C $REPO log --no-merges --since="$BOARD_ZEILE_AB 00:00" --format='%H' origin/main -- extension 2>/dev/null); then
    m=0
    for h in ${(f)c}; do git -C $REPO log -1 --format=%b $h | grep -qE '^Board:.*PVTI_' || m=$(( m + 1 )); done
  fi
  print -r -- "Status passt nicht zur Lage: $n"
  print -r -- "Produkt-Commits ohne Board-Zeile: $m (seit $BOARD_ZEILE_AB)"
}

# ======================= Schritt 1: Pflichten =======================
letzte_version() { git -C $REPO describe --tags --abbrev=0 --match 'v[0-9]*' origin/main 2>/dev/null | sed 's/^v//' }
# Fehler: leer und Exit ≠ 0, nie „0“ – sonst setzte ein Netzaussetzer „entfällt: keine Produkt-Commits“ (Fable 27.12.2026 M5/A15)
produkt_commits() { [[ -n $1 ]] && git -C $REPO rev-list --count --no-merges v$1..origin/main -- extension chrome 2>/dev/null }
windows_gruen_stand() {   # → Commit des jüngsten grünen Windows-Laufs auf main (Lauf von Hand mit Job windows), sonst Exit 1
  local id sha j erg
  erg=$(gh run list -R $R -w test.yml -b main -e workflow_dispatch -L 20 --json databaseId,status,conclusion,headSha --jq '.[] | select(.status == "completed" and .conclusion == "success") | "\(.databaseId) \(.headSha)"' 2>/dev/null | while read -r id sha; do
    j=$(gh run view $id -R $R --json jobs --jq '[.jobs[] | select(.name == "windows")] | if length == 0 then "fehlt" else (.[0].conclusion // "fehlt") end' 2>/dev/null)
    [[ $j == success ]] && { print -r -- $sha; break }
  done)
  [[ -n $erg ]] && print -r -- $erg
}
main_ci() {   # → „gruen“, „rot <Lauf>“, „laeuft“ oder „unbekannt“: letzter Push-Lauf auf main UND Windows-Lauf (ziel=windows) desselben Stands
  local s sha hd w id st j
  s=$(gh run list -R $R -w test.yml -b main -e push -L 1 --json databaseId,status,conclusion,headSha --jq '.[0] | "\(.status) \(.conclusion) \(.databaseId) \(.headSha)"' 2>/dev/null)
  sha=${s##* } s=${s% *}
  # Der Windows-Lauf (gh workflow run --ref main) prüft die Spitze von main, nicht den Push-Stand: Wächter und Suche brauchen diese Kennung
  # (Push-Stand ≠ Spitze, wenn spätere Commits keine CI brauchten; sonst startet jede Runde einen neuen Lauf und bricht den vorigen ab)
  hd=$(gh api repos/$R/commits/main --jq .sha 2>/dev/null); [[ $hd == [0-9a-f](#c40) ]] || hd=$sha
  case $s in
    "completed success "*) ;;
    "completed failure "*) print "rot ${s##* }"; return ;;
    completed*|"") print unbekannt; return ;;
    *) print laeuft; return ;;
  esac
  # Windows läuft nicht bei Push: jüngster Lauf von Hand für denselben Stand mit Job windows (wie tests/ci-warten.sh --windows)
  w=$(gh run list -R $R -w test.yml -b main -e workflow_dispatch -c $hd -L 5 --json databaseId,status --jq '.[] | "\(.databaseId) \(.status)"' 2>/dev/null | while read -r id st; do
        [[ $st != completed ]] && { print -r -- "$id $st -"; break }   # läuft noch (Jobs evtl. noch nicht angelegt)
        j=$(gh run view $id -R $R --json jobs --jq '[.jobs[] | select(.name == "windows")] | if length == 0 then "fehlt" else (.[0].conclusion // "fehlt") end | if . == "skipped" then "fehlt" else . end' 2>/dev/null)
        [[ $j == fehlt ]] && continue
        print -r -- "$id $st $j"; break
      done)
  # Seit dem jüngsten grünen Windows-Lauf auf main nur Text oder Versionszeile geändert: derselbe Befund, kein neuer Lauf
  # (Fable 22.12.2026 Teil B Vorschlag 1, Maintainer 22.12.2026; nur bei Erfolg des älteren Laufs, im Zweifel neuer Lauf)
  if [[ -z $w ]]; then
    ws=$(windows_gruen_stand) && text_seit_gruen $ws $hd $REPO \
      && { log "main ${hd[1,7]}: seit grünem Windows-Lauf (${ws[1,7]}) nur Text oder Version geändert – kein neuer Lauf"; w="0 completed success"; }
  fi
  case $w in
    "") if zsh $T/ci-lauf-offen.sh $hd; then log "main ${hd[1,7]}: Testlauf läuft oder wartet schon (oder gh unklar) – kein neuer Windows-Lauf"
        elif [[ -n $TROCKEN ]]; then wuerde "Windows-Lauf für main ${hd[1,7]} starten (gh workflow run test.yml -f ziel=windows --ref main)"
        else gh workflow run test.yml -R $R -f ziel=windows --ref main >>$LOG 2>&1 && log "main ${hd[1,7]}: Push-Lauf grün, kein Windows-Lauf – gestartet"; fi
        print laeuft ;;
    *" completed success") print gruen ;;
    *" completed failure") print "rot ${w%% *}" ;;
    *" completed "*) print unbekannt ;;
    *) print laeuft ;;
  esac
}
release_runde() {   # <Pflicht> <JETZT-Text>
  local erg=$PFX-$1.erg abschnitt=$(abschnitt $1) e fr=$(frist $K[RUNDE_MAX]) laeuft=$PFX-$1.laeuft
  # nicht mehr beginnen, wenn bis zur Frist (nachts MORGEN_GRUEN) weniger als RELEASE_MIN Minuten bleiben: die Wache beendete
  # die Runde sonst mitten im Release (Fable 27.12.2026 M4/A6)
  if (( fr - $(jetzt) < K[RELEASE_MIN] * 60 )); then
    markieren $1 "entfällt: nur noch $(( (fr - $(jetzt)) / 60 )) Min. bis $(hm $fr) (mindestens $K[RELEASE_MIN])"; return 0
  fi
  rm -f $erg
  [[ -z $TROCKEN ]] && print -r -- "$(hm) PID $$" > $laeuft
  claude_runde $1 $K[MODELL_STARK] "$(kopf "$2" $erg $abschnitt)" $REPO $fr
  rm -f $laeuft
  [[ -n $TROCKEN ]] && { markieren $1 "trocken: würde veröffentlichen"; return 0 }
  e=$(ergebnis_zeile $erg)
  if [[ $e == release\ * ]]; then markieren $1 "$e"
  elif [[ -n $ABGEBROCHEN || -z $e ]]; then log "Pflicht $1: Runde ohne Ergebnis${ABGEBROCHEN:+ (Höchstdauer)} – nächste Runde prüft erneut, director gemeldet"
    HALO_NEON_SITZUNG=director an_neon "INFO [lauf] Release-Runde $1 ohne Ergebnis${ABGEBROCHEN:+ (von der Wache um $(hm $fr) beendet)}, Protokoll $RUNDE_OUT. Bitte prüfen, ob release.sh eine Marke ohne Veröffentlichung hinterließ; die nächste Runde prüft erneut." lauf >/dev/null 2>&1
  else markieren $1 "entfällt: ${e#kein_release }"; fi
}
pflichten() {
  local t=$(jetzt) v n ci g p gl=
  [[ $PHASE == ruhe ]] && return 0
  # Pause „nachtlauf“ gilt für die drei Nacht-Pflichten bis zum Morgen, auch ab TAG_AB, wenn die Schleife schon nach
  # „tagesroutine“ fragt (Fable 27.12.2026 M3/A5)
  if [[ $K[NUR_TAG] != ja ]] && ! erledigt nachtbericht && g=$(pause_aktiv nachtlauf); then
    for p in release-nacht morgen-release nachtbericht; do erledigt $p || markieren $p "entfällt: pausiert (${g[1,120]})"; done
    lauf_lock_weg; return 0
  fi
  # Nacht-Teil: lauf.lock (wie bisher „Nacht-Teil läuft“) von START bis zum Nachtbericht; eine fremde lebende nie
  # überschreiben (die Hauptschleife wartet dann und meldet, Fable 27.12.2026 M2/A16)
  if [[ $K[NUR_TAG] != ja && -z $TROCKEN ]] && ! erledigt nachtbericht && (( t < $(uhr $K[MORGEN_RELEASE_BIS]) + 3600 )); then
    if [[ -r $LAUF_LOCK && $(<$LAUF_LOCK) != $$ ]] && kill -0 $(<$LAUF_LOCK) 2>/dev/null; then log "Pflichten: lauf.lock gehört Prozess $(<$LAUF_LOCK) – wartet"; return 0; fi
    [[ -r $LAUF_LOCK && $(<$LAUF_LOCK) == $$ ]] || print $$ > $LAUF_LOCK
  fi
  # kein Release, solange eine Gruppe unterwegs ist (Release kommt zuerst, nach_main hält die nächste zurück; M1/A4)
  sperre_lebt $NACHT/gruppe.lock && gl=1
  # Release der Nacht: von START bis MORGEN_GRUEN, sobald main grün ist und Produkt-Commits seit dem letzten Release liegen
  if [[ $K[NUR_TAG] != ja ]] && ! erledigt release-nacht; then
    if (( t >= $(uhr $K[MORGEN_GRUEN]) )); then markieren release-nacht "entfällt: bis $(hm $(uhr $K[MORGEN_GRUEN])) kein grüner Stand"
    else
      puls pflicht-release-nacht
      n=; git -C $REPO fetch -q origin 2>/dev/null && v=$(letzte_version) && n=$(produkt_commits $v)
      if [[ $n != <-> ]]; then log "Release der Nacht: wartet (Abruf von GitHub oder Zählung gescheitert)"
      elif (( n == 0 )); then markieren release-nacht "entfällt: keine Produkt-Commits seit v$v"
      elif [[ -n $gl ]]; then log "Release der Nacht: wartet (Gruppe unterwegs nach main, gruppe.lock; $n Produkt-Commits seit v$v)"
      elif ci=$(main_ci); [[ $ci == gruen ]]; then release_runde release-nacht "Pflicht Release der Nacht (Abschnitt „Release“ des Auftrags; $n Produkt-Commits seit v$v, letzter Push-Lauf auf main grün)"
      else log "Release der Nacht: wartet (main: $ci, $n Produkt-Commits seit v$v)"; fi
    fi
  fi
  # Morgen-Release: MORGEN_GRUEN bis MORGEN_RELEASE_BIS, nur nach einem Release der Nacht, mindestens MORGEN_RELEASE_MIN Produkt-Commits
  if [[ $K[NUR_TAG] != ja ]] && ! erledigt morgen-release && (( t >= $(uhr $K[MORGEN_GRUEN]) )); then
    v=$( [[ -r $(marke release-nacht) ]] && cat $(marke release-nacht) )
    if (( t >= $(uhr $K[MORGEN_RELEASE_BIS]) )); then markieren morgen-release "entfällt: $(hm $(uhr $K[MORGEN_RELEASE_BIS])) überschritten"
    elif [[ $v != release\ * && $v != trocken:* ]]; then markieren morgen-release "entfällt: kein Release der Nacht (${v:-keine Marke})"
    else
      puls pflicht-morgen-release
      v=${${v#release }%% *} n=
      git -C $REPO fetch -q origin 2>/dev/null && { [[ $v == <->.<->.<-> ]] || v=$(letzte_version) } && n=$(produkt_commits $v)
      if [[ $n != <-> ]]; then log "Morgen-Release: wartet (Abruf von GitHub oder Zählung gescheitert)"
      elif (( n < K[MORGEN_RELEASE_MIN] )); then markieren morgen-release "entfällt: $n Produkt-Commits seit v$v (mindestens $K[MORGEN_RELEASE_MIN])"
      elif [[ -n $gl ]]; then log "Morgen-Release: wartet (Gruppe unterwegs nach main, gruppe.lock)"
      elif ci=$(main_ci); [[ $ci == gruen ]]; then release_runde morgen-release "Pflicht Morgen-Release (Abschnitt „Release“ des Auftrags; $n Produkt-Commits seit v$v)"
      elif [[ $ci == rot* ]]; then markieren morgen-release "entfällt: main rot (${ci#rot })"
      else log "Morgen-Release: wartet (main: $ci)"; fi
    fi
  fi
  # Nachtbericht: nach dem Morgen-Release bzw. ab MORGEN_RELEASE_BIS
  if [[ $K[NUR_TAG] != ja ]] && ! erledigt nachtbericht && erledigt morgen-release; then
    puls pflicht-nachtbericht; bericht_schreiben nacht; markieren nachtbericht "geschrieben"; lauf_lock_weg
  fi
}

# --- Berichte (Skript, ohne Claude) ---
nicht_gepusht() {   # Commits im Klon ~/halo-lauf/repo (lokaler main, lokale Zweige), die weder auf main noch auf ihrem Zweig auf GitHub liegen
  local b n z=()
  n=$(git -C $REPO rev-list --count origin/main..main 2>/dev/null); (( n > 0 )) && z+=("main: $n Commit(s)")
  for b in $(git -C $REPO for-each-ref --format='%(refname:short)' refs/heads 2>/dev/null); do
    [[ $b == main ]] && continue
    n=$(git -C $REPO rev-list --count $b --not origin/main --remotes=origin 2>/dev/null)
    (( n > 0 )) && z+=("$b: $n Commit(s)")
  done
  print -r -- ${${(j:; :)z}:-nichts}
}
rot_art() {   # je roter Testrunde von tests/gruppe-nach-main.zsh (Zeile „ROT: Lauf <id>“) heute: flackert (Wiederholung grün laut
              # ~/halo-nacht/flackern.log) oder echt
  local f id z=()
  for f in $NACHT/lauf-gnm-$TAG-*.txt(N); do
    for id in ${(f)"$(sed -n 's/^.*ROT[^:]*: Lauf \([0-9][0-9]*\).*$/\1/p' $f | sort -u)"}; do
      [[ -n $id ]] || continue
      if awk -F'\t' -v i=$id '$3 == i && $2 ~ /^flackert/ { f = 1 } END { exit !f }' $NACHT/flackern.log 2>/dev/null; then z+=("Lauf $id flackert")
      else z+=("Lauf $id echt"); fi
    done
  done
  print -r -- ${${(j:; :)z}:-keine roten Testrunden}
}
bericht_schreiben() {   # nacht|tag
  local art=$1 datei titel kurz rel z p
  if [[ $art == nacht ]]; then titel="Nachtlauf" datei=$BERICHTE/$TAG-nachtlauf.md
  else titel="Tagesroutine" datei=$BERICHTE/$TAG-tagesroutine.md; fi
  [[ -n $TROCKEN ]] && datei=$PFX-$art.md
  # Bericht eines alten Laufs (Nachtlauf, Tagesroutine) nie überschreiben: dann daneben
  [[ -s $datei ]] && ! head -1 $datei | grep -q '24-Stunden-Schleife' && datei=$PFX-$art.md
  local -a phasen; [[ $art == nacht ]] && phasen=(nacht) || phasen=(tag abend)
  local gr=0 ro=0 zu=0 ng=0 g
  for g in ${(f)"$(awk -F'\t' -v p="${(j:|:)phasen}" '$3 ~ "^(" p ")$" { print $4 }' $GRUPPEN 2>/dev/null)"}; do
    case $g in gruen) gr=$((gr+1)) ;; rot) ro=$((ro+1)) ;; zurueck) zu=$((zu+1)) ;; *) ng=$((ng+1)) ;; esac
  done
  rel=$(cat $(marke release-nacht) $(marke morgen-release) 2>/dev/null | grep '^release ' | sed 's/^release //' | cut -d' ' -f1 | tr '\n' ' ')
  kurz=
  if [[ $art == nacht ]]; then [[ -n $rel ]] && kurz="Release ${rel% }; " || kurz="kein Release; "; fi
  kurz+="Gruppen grün $gr, Verursacher zurück $ro, ganz zurück $zu, offen $ng"
  {
    print "# halo.spaces $titel $TAG – 24-Stunden-Schleife${TROCKEN:+ (Trockenlauf)}"
    print; print "Kurz: $kurz"; print
    print "$(date '+%F %T'), $(hostname -s), tests/lauf.sh"
    print; print "## Rückfragen an den Maintainer"; print
    [[ -s $PFX-rueckfragen.md ]] && cat $PFX-rueckfragen.md || print -r -- "- keine"
    if [[ $art == nacht ]]; then
      print; print "## Release"; print
      for z in release-nacht morgen-release; do print -r -- "- $z: $(cat $(marke $z) 2>/dev/null || print offen)"; done
      [[ -z $rel ]] && print "Release unter Tage: Wunsch nein – die Schleife bringt Tagesarbeit laufend nach main; kein automatisches Release unter Tage, nur auf Urteil director über tests/release-unter-tage.sh (OpT7w)"
    fi
    print; print "## Gruppen"; print
    awk -F'\t' -v p="${(j:|:)phasen}" '$3 ~ "^(" p ")$" { print "- " $1 " " $2 ": " $4 " " $5 }' $GRUPPEN 2>/dev/null
    # Selbstprüfung (Board O4e60): zwei feste Zeilen
    print; print "Nicht gepusht: $(nicht_gepusht)"
    print "Rot: $(rot_art)"
    lage_zahlen
    print; print "## Runden"; print
    awk -F'\t' -v p="${(j:|:)phasen}" '$2 ~ "^(" p ")$" { print "- Runde " $1 " " $3 ", " $4 "–" $5 ", " $6 }' $RUNDEN 2>/dev/null
    for z in $PFX-*-abschnitt.md(N); do
      p=$(head -1 $z | sed -n 's/^<!-- phase: \(.*\) -->$/\1/p')
      [[ -z $p && $art == tag ]] || (( ${phasen[(Ie)$p]} )) || continue   # ohne Marke: in den Tagesbericht
      print; sed '/^<!-- phase:/d' $z
    done
  } > $datei
  [[ $art == nacht ]] && abschluss_nacht >> $datei
  log "Bericht $datei: $kurz"
}
abschluss_nacht() {   # Abschluss-Teile des Nachtlaufs (nachtlauf.sh ci_abschluss, aufraeumen_abschluss, kopien, werkzeug)
  local start=$(uhr $K[START]) z
  print; print "## Aufgeräumt (lauf.sh)"; print
  # Klon der Schleife und Hauptordner ~/halo-spaces (das tägliche Löschen lief für ihn sonst nur im alten Nachtlauf; Fable 27.12.2026 M8)
  for z in $REPO ${SPACES:#$REPO}; do
    if [[ -n $TROCKEN ]]; then zsh $T/aufraeumen.sh --trocken $z 2>&1 | head -40; else LOG=$LOG zsh $T/aufraeumen.sh $z 2>&1; fi
  done
  print; print "## CI-Runde der Nacht (lauf.sh)"; print
  # nur zählen: nicht auf laufende Läufe warten, keine Vollrunde starten (hielt die Schleife bis zu 3 Stunden an; Fable 27.12.2026 M6/F21)
  ( source $T/ci-runde.zsh && { [[ -n $TROCKEN ]] && CI_TROCKEN=1; CI_NUR_ZAEHLEN=1 ci_nacht_abschluss $start $(( start + 9 * 3600 )) } ) 2>/dev/null
  print; print "## Rote Nebenzweige (lauf.sh)"; print
  z=$(for b in $(git -C $REPO for-each-ref --format='%(refname:lstrip=3)' 'refs/remotes/origin/pruef/rot-*' 2>/dev/null); do
        git -C $REPO merge-base --is-ancestor origin/$b origin/main 2>/dev/null || print -r -- "- $b (Untersuchung in Schritt 2 der Schleife)"; done)
  print -r -- ${z:-- keine offenen}
  if [[ -z $TROCKEN ]]; then
    [[ -r $T/sk-paare.zsh ]] && ( source $T/sk-paare.zsh && sk_kopien_melden $T $SK_DIR ) >/dev/null 2>&1
    [[ -r $T/werkzeug-stand.zsh ]] && zsh $T/werkzeug-stand.zsh </dev/null >> $LOG 2>&1
  fi
}

# ======================= Schritt 2: Rot =======================
ROT_DATEI=$NACHT/lauf-rot.tsv ZWEIGE_DATEI=$NACHT/lauf-rot-zweige.tsv
[[ -n $TROCKEN ]] && ROT_DATEI=$NACHT/lauf-trocken-rot.tsv ZWEIGE_DATEI=$NACHT/lauf-trocken-rot-zweige.tsv
rot_reparaturen() {   # Reparaturen seit dem letzten Grün
  [[ -r $ROT_DATEI ]] || { print 0; return }
  awk -F'\t' 'BEGIN { n = 0 } $3 == "gruen" { n = 0 } $3 == "reparatur" { n++ } END { print n }' $ROT_DATEI
}
rot_merken() { print -r -- "$(jetzt)"$'\t'"$1"$'\t'"$2" >> $ROT_DATEI }
rot() {   # 0 = etwas getan (Runde zu Ende), 1 = nichts rot
  local ci lauf erg abschnitt zw z t=$(jetzt)
  if sperre_lebt $NACHT/gruppe.lock; then :   # eine Gruppe ist unterwegs: ihr Rot behandelt gruppe-nach-main.zsh
  else
    ci=$(main_ci)
    if [[ $ci == gruen ]]; then [[ $(tail -1 $ROT_DATEI 2>/dev/null | cut -f3) == gruen ]] || rot_merken - gruen
    elif [[ $ci == rot* ]] && ! grep -q "^[0-9]*"$'\t'"${ci#rot }"$'\t' $ROT_DATEI 2>/dev/null; then   # behandelter Lauf: die neue CI läuft
      lauf=${ci#rot }
      puls rot - - "main rot (Lauf $lauf)"
      if { [[ $PHASE == nacht ]] && (( t < $(uhr $K[REPARATUR_BIS]) )) } || { [[ $PHASE != nacht ]] && (( $(rot_reparaturen) == 0 )) }; then
        # Reparatur auf eigenem Zweig; nach main bringt sie tests/gruppe-nach-main.zsh (vorne in der Warteschlange)
        zw=pruef/gruppe-${TAG//-/}-r$lauf z=$LAUF_DIR/gruppe-${TAG//-/}-r$lauf
        erg=$PFX-rot-$lauf.erg abschnitt=$(abschnitt rot-$lauf)
        rot_merken $lauf reparatur
        arbeitskopie $zw $z || { rot_ruecknahme $lauf; return 0 }
        claude_runde rot $K[MODELL_STARK] "$(kopf "Rot auf main: Lauf $lauf (Abschnitt „Rot“ des Auftrags; Reparatur, höchstens diese eine Runde)" $erg $abschnitt $z $zw)" ${${TROCKEN:+$REPO}:-$z} $(frist $K[RUNDE_MAX])
        nach_bau r$lauf $zw $z $erg $PFX-rot-$lauf.karten "Reparatur Lauf $lauf" vorne
        # ohne Reparatur-Commit sofort zurücknehmen (der Lauf gilt danach als behandelt)
        [[ -n $TROCKEN ]] || grep -q "^$zw"$'\t' $WARTESCHLANGE 2>/dev/null || rot_ruecknahme $lauf
      else
        rot_ruecknahme $lauf
      fi
      return 0
    fi
  fi
  # rote Nebenzweige pruef/rot-<Karte>, die nicht in main stecken: je Zweig und Tag eine Untersuchung; der Fix kommt auf
  # einen Zweig pruef/gruppe-<datum>-z<n> vom Nebenzweig und über die Warteschlange nach main (nur mit gemeldeter Karte)
  local n=0
  for zw in $(git -C $REPO for-each-ref --format='%(refname:lstrip=3)' 'refs/remotes/origin/pruef/rot-*' 2>/dev/null); do
    git -C $REPO merge-base --is-ancestor origin/$zw origin/main 2>/dev/null && continue
    grep -qE -- "^($TAG|alle)"$'\t'"$zw\$" $ZWEIGE_DATEI 2>/dev/null && continue
    print -r -- "$TAG"$'\t'"$zw" >> $ZWEIGE_DATEI
    n=$(grep -c "^$TAG"$'\t' $ZWEIGE_DATEI)
    z=pruef/gruppe-${TAG//-/}-z$n
    puls rot-zweig - - $zw
    erg=$PFX-${zw//\//-}.erg
    arbeitskopie $z $LAUF_DIR/gruppe-${TAG//-/}-z$n origin/$zw || return 0
    claude_runde rot-zweig $K[MODELL_STARK] "$(kopf "Roter Nebenzweig $zw: Untersuchung und Fix (Abschnitt „Rot“ des Auftrags; immer Opus, W7)" $erg $(abschnitt ${zw//\//-}) $LAUF_DIR/gruppe-${TAG//-/}-z$n $z)" ${${TROCKEN:+$REPO}:-$LAUF_DIR/gruppe-${TAG//-/}-z$n} $(frist $K[RUNDE_MAX])
    nach_bau z$n $z $LAUF_DIR/gruppe-${TAG//-/}-z$n $erg $PFX-${zw//\//-}.karten "Nebenzweig $zw"
    [[ -z $TROCKEN ]] && grep -q "^$z"$'\t' $WARTESCHLANGE 2>/dev/null && print -r -- "alle"$'\t'"$zw" >> $ZWEIGE_DATEI
    return 0
  done
  return 1
}
rot_ruecknahme() {   # <Lauf> – Verursacher über tests/rot-nebenzweig.sh herausnehmen, main pushen, Windows-Lauf starten
  rot_merken $1 ruecknahme
  if [[ -n $TROCKEN ]]; then wuerde "Rücknahme: tests/rot-nebenzweig.sh --lauf $1 $REPO, dann git push origin main"; return 0; fi
  local z
  git -C $REPO fetch -q origin 2>/dev/null; git -C $REPO merge -q --ff-only origin/main >>$LOG 2>&1
  z=$(zsh $T/rot-nebenzweig.sh --lauf $1 $REPO 2>&1); log "Rücknahme (rot-nebenzweig.sh): ${z//$'\n'/ | }"
  if [[ $z == *NEBENZWEIG* ]] && git -C $REPO push -q origin main >>$LOG 2>&1; then
    if zsh $T/ci-lauf-offen.sh $(git -C $REPO rev-parse HEAD); then log "Rücknahme gepusht ($(git -C $REPO rev-parse --short HEAD)); Testlauf läuft oder wartet schon, kein Windows-Lauf"
    else log "Rücknahme gepusht ($(git -C $REPO rev-parse --short HEAD)); Windows-Lauf gestartet"
      gh workflow run test.yml -R $R -f ziel=windows --ref main >>$LOG 2>&1; fi
  else
    HALO_NEON_SITZUNG=director an_neon "INFO [lauf] main rot (Lauf $1), Rücknahme nicht möglich: ${${z//$'\n'/ }[1,300]}. Die Schleife baut weiter; Ursache belegen, dann tests/rot-nebenzweig.sh --commit <Hash>." lauf >/dev/null 2>&1
  fi
}

# ======================= Schritt 3: Ursachensuche und Abnahme (Teile 5–7) =======================
# Beide Skripte starten Claude (Opus) selbst, mit eigener Uhr; die Schleife ruft sie, schreibt Puls und Rundenzeile und
# hängt die Ausgabe an einen Berichtsabschnitt. Im Trockenlauf nur ihre Probe (liest Board und git, kein Claude).
skript_runde() {   # <Art> <Minuten> <Ausgabedatei> <Befehl …> – setzt RUNDE_RC
  local art=$1 min=$2 out=$3 t0=$(jetzt) pid; shift 3
  RUNDE_NR=$(( $(zeilen $RUNDEN) + 1 ))
  ( cd $REPO && HALO_REPO=$REPO "$@" ) > $out 2>&1 &
  pid=$!
  puls runde-$art $(( t0 + min * 60 )) $pid "${TROCKEN:+Probe }${2:t}"
  wait $pid; RUNDE_RC=$?
  print -r -- "$RUNDE_NR"$'\t'"$PHASE"$'\t'"$art"$'\t'"$(hm $t0)"$'\t'"$(hm)"$'\t'"$RUNDE_RC${TROCKEN:+ trocken}" >> $RUNDEN
  log "$art ($RUNDE_RC): $(tail -3 $out | tr '\n' ' ' | cut -c1-300)"
}
# Nur eine Runde mit Urteil zählt als getan (urteil_da in lauf-hilfen.zsh; Maintainer 24.12.2026, Ausfall: eine Abnahme, die
# denselben Eintrag immer wieder ausließ, hielt mit „abnahme && continue“ die Bau-Runde eine Stunde lang auf). Ohne Urteil
# (ausgelassen, ohne Ergebnis, läuft schon, Fehler) Rückgabe 1: die Runde fällt zur Bau-Runde durch.
ursache() {   # 0 = Runde mit Urteil (ein Eintrag „Fehlgeschlagen“ untersucht: gefunden oder ohne Befund, W7)
  local us=$T/ursachensuche.zsh fv=$T/fehlversuch.zsh k s=ursache-$(hm | tr -d :)
  (( FREI > 0 )) || return 1
  [[ -r $us && -r $fv ]] || { log "Ursachensuche: ${us:t} oder ${fv:t} fehlt (Teile 5–7) – übersprungen"; return 1 }
  k=$(zsh $fv kandidaten 2>/dev/null | head -1)
  [[ -n $k ]] || return 1
  puls ursache - - "${k%%$'\t'*}"
  if [[ -n $TROCKEN ]]; then
    skript_runde ursache 1 $PFX-$s.txt zsh $us --probe
    wuerde "Ursachensuche (Opus, höchstens 20 Min.) für ${k//$'\t'/ }"
  else
    skript_runde ursache 25 $PFX-$s.txt zsh $us 1
  fi
  { print "Ursachensuche $(hm): ${k//$'\t'/ – }"; tail -5 $PFX-$s.txt } >> $(abschnitt $s)
  [[ -n $TROCKEN ]] && return 0
  urteil_da ursache $PFX-$s.txt && return 0
  log "Ursachensuche ohne Urteil – zählt als nichts getan, weiter zur Bau-Runde"
  return 1
}
abnahme() {   # 0 = Runde mit Urteil; einziger Abnahme-Weg: tests/abnahme-je-lauf.zsh (Kandidaten, Mac, frei, Board selbst)
  local abj=$T/abnahme-je-lauf.zsh s=abnahme-$(hm | tr -d :) z
  (( FREI > 0 )) || return 1
  [[ -r $abj ]] || { log "Abnahme: ${abj:t} fehlt (Teile 5–7) – übersprungen"; return 1 }
  if [[ -n $TROCKEN ]]; then
    skript_runde abnahme 1 $PFX-$s.txt zsh $abj --probe
  else
    ABJ_DAUER=$K[ABNAHME_MAX] skript_runde abnahme $(( K[ABNAHME_MAX] + 5 )) $PFX-$s.txt zsh $abj --frei $FREI
  fi
  z=$(grep -m1 '^Abnahme je Lauf: ' $PFX-$s.txt)
  # nichts getan (keine Kandidaten, verschoben) oder Fehler (Board nicht lesbar) → nächster Schritt
  [[ $z == 'Abnahme je Lauf: '(keine|verschoben)* ]] && return 1
  [[ -n $TROCKEN ]] && { (( RUNDE_RC == 0 )) || return 1; return 0 }
  { print "Abnahme je Lauf $(hm):"; tail -8 $PFX-$s.txt } >> $(abschnitt $s)
  # ohne Urteil (nur ausgelassen, ohne Ergebnis, läuft schon, Fehler): nichts getan, weiter zur Bau-Runde
  urteil_da abnahme $PFX-$s.txt && return 0
  log "Abnahme ohne Urteil – zählt als nichts getan, weiter zur Bau-Runde"
  return 1
}

# ======================= Schritt 4: frei messen =======================
FREI=0 FREI_ZAHL=0 FREI_ZEILE=
frei_messen() {
  local fm=$T/frei-messen.zsh aus w5 ende5
  FREI=0 FREI_ZAHL=0 FREI_ZEILE=
  if [[ ! -r $fm ]]; then FREI_ZEILE="nicht gemessen: ${fm:t} fehlt (Schritt A)"; log "Frei: $FREI_ZEILE"; return 1; fi
  aus=$(HALO_LAUF_CONF=$KONF_DATEI HALO_LAUF_PHASE=$PHASE zsh $fm ${SIM:+--jetzt} ${SIM:+$(date -r $(jetzt) '+%FT%H:%M%z')} ${TROCKEN:+--gespeichert} 2>&1 | tail -1)
  FREI_ZEILE=$aus
  [[ $aus == (#b)frei\ (-#[0-9.]##)* ]] && FREI=${match[1]%%.*} FREI_ZAHL=$match[1]   # ganze Punkte für Vergleiche, Zahl für die Wahl
  # 98-%-Grenze in jeder Phase, auch nachts (der Nachtanteil gilt nur darunter; Befund orga 20.12.2026); frei-messen.zsh
  # setzt sie selbst, hier zur Sicherheit noch einmal aus „Ist <w> %“
  if [[ $aus == (#b)*Ist\ ([0-9.]##)\ %* ]] && (( ${match[1]%%.*} >= K[WOCHE_MAX] )); then
    FREI=0 FREI_ZAHL=0 FREI_ZEILE+=" | Woche ${match[1]} % ≥ $K[WOCHE_MAX] %: nichts Neues"
  fi
  # tagsüber: 5-Stunden-Fenster ab FUENF_STUNDEN_MAX_TAG → nichts Neues bis zum Fensterende (höchstens volle Stunde)
  if [[ $PHASE != nacht && -r $NACHT/kontingent.json ]]; then
    read -r w5 ende5 <<< $(python3 -I -c '
import json, sys
h = json.load(open(sys.argv[1]))["info"].get("unifiedWindows", {}).get("five_hour", {})
print(round(100 * h.get("utilization", 0)), int(h.get("resetsAt") or 0))' $NACHT/kontingent.json 2>/dev/null)
    if [[ $w5 == <-> ]] && (( w5 >= K[FUENF_STUNDEN_MAX_TAG] )); then
      FREI=0 FREI_ZEILE+=" | 5-Stunden-Fenster $w5 % ≥ $K[FUENF_STUNDEN_MAX_TAG] %: nichts Neues bis $(hm ${ende5:-0})"
      FENSTER_BIS=$ende5
    fi
  fi
  log "Frei: $FREI_ZEILE (frei=$FREI)"
  return 0
}

# ======================= Schritte 5–7: Gruppe =======================
gruppe_waehlen() {   # setzt AUSWAHL (Zeilen „<Item-ID>\t<Aufwand>\t<Modell>\t<Titel>“) und GRUPPE_NAME; 1 = nichts wählbar
  local gw=$HIER/gruppe-waehlen.zsh aus rc
  [[ -r $gw ]] || gw=$T/gruppe-waehlen.zsh
  AUSWAHL= GRUPPE_NAME=
  [[ -r $gw ]] || { log "Gruppe wählen: ${gw:t} fehlt (Schritt A)"; return 1 }
  # Einträge der Gruppen in der Warteschlange bzw. unterwegs nach main nicht noch einmal wählen
  cut -f2 $WARTESCHLANGE 2>/dev/null | while read -r z; do [[ -r $z ]] && cut -f1 $z; done > $PFX-ohne.txt
  for z in $NACHT/lauf-gnm-*.kd(N); do [[ -e ${z%.kd}.rc || -e ${z%.kd}.rc.gelesen ]] || cut -f1 $(<$z) 2>/dev/null; done >> $PFX-ohne.txt
  # heute schon „zurück“ gemeldete Einträge nicht noch einmal anbieten (unbaubarer Vorzug blockierte sonst alles, Fable A13/F6)
  sed -nE 's/^(zurück|zurueck) ([^ ]+).*$/\2/p' $PFX-gruppe-*.erg(N) /dev/null >> $PFX-ohne.txt
  # kein Eintrag am selben Tag zweimal gewählt (Maintainer 22.12.2026, Auswahlregel Satz 5; $PFX trägt das Datum)
  cat $PFX-gewaehlt.txt 2>/dev/null >> $PFX-ohne.txt
  aus=$(HALO_LAUF_CONF=$KONF_DATEI HALO_LAUF_PHASE=$PHASE HALO_NICHT_WAEHLBAR=$NW HALO_SPACES_REPO=$SPACES zsh $gw --frei $FREI_ZAHL --phase $PHASE --bis $(hm $(uhr $K[MORGEN_GRUEN])) --ohne $PFX-ohne.txt ${SIM:+--jetzt} ${SIM:+$(date -r $(jetzt) '+%FT%H:%M%z')} 2>>$LOG); rc=$?
  (( rc >= 2 )) && log "Gruppe wählen: ${gw:t} endete mit Exitcode $rc (Aufruf oder Board nicht lesbar; Baubar-Prüfung lief nicht)"
  (( rc == 0 )) || return 1
  GRUPPE_NAME=${${(f)aus}[1]#gruppe }
  AUSWAHL=${(F)${(f)aus}[2,-1]}
  [[ -n $AUSWAHL ]] || return 1
  log "Gruppe gewählt: $GRUPPE_NAME (${#${(f)AUSWAHL}} Einträge)"
  return 0
}
bau_wartet() {   # 0 = die Bau-Runde wartet (Grund in BAU_GRUND): Testlauf läuft oder steht an (Maintainer 22.12.2026)
  local seit=$PFX-bau-wartet-seit t=$(jetzt) s
  BAU_GRUND=
  BAU_GRUND=$(mac_testet $NACHT $WARTESCHLANGE) || { rm -f $seit; return 1 }
  [[ -s $seit ]] || print $t > $seit
  s=$(<$seit)
  if (( t - s >= K[CI_MAX] * 60 )); then   # hängender Test hält die Schleife nicht ewig
    log "Bau-Runde: wartet seit $(hm $s) über $K[CI_MAX] Min. auf den Mac ($BAU_GRUND) – baut trotzdem"
    [[ -z $TROCKEN ]] && HALO_NEON_SITZUNG=director an_neon "INFO [lauf] Bau-Runde wartete seit $(hm $s) über $K[CI_MAX] Min. auf den Mac ($BAU_GRUND), baut jetzt trotzdem. Test hängt?" lauf >/dev/null 2>&1
    rm -f $seit; return 1
  fi
  log "Bau-Runde wartet: $BAU_GRUND (seit $(hm $s))"
  return 0
}
arbeitskopie() {   # <Zweig> <Ordner> [<Basis>] – Arbeitskopie im eigenen Klon, Basis Standard origin/main
  if [[ -n $TROCKEN ]]; then wuerde "Arbeitskopie $2 auf Zweig $1 von ${3:-origin/main} anlegen"; return 0; fi
  git -C $REPO fetch -q origin 2>/dev/null
  git -C $REPO worktree add -q -b $1 $2 ${3:-origin/main} >>$LOG 2>&1 || { log "FEHLER: Arbeitskopie $2 nicht angelegt"; return 1 }
}
nach_bau() {   # <Nr> <Zweig> <Ordner> <Ergebnisdatei> <Kartendatei> <Name> [vorne] – Ergebnis lesen, Zweig in die Warteschlange
  local nr=$1 zw=$2 wt=$3 erg=$4 kd=$5 name=$6 z
  if [[ -n $TROCKEN ]]; then
    print -r -- "$nr"$'\t'"$zw"$'\t'"$PHASE"$'\t'"trocken"$'\t'"$name" >> $GRUPPEN
    wuerde "danach $zw in die Warteschlange${7:+ (vorne)}; tests/gruppe-nach-main.zsh --karten $kd $zw $REPO (abgekoppelt)"
    return 0
  fi
  # Ergebnis: „erledigt <Item-ID> <Hash>“, „zurück <Item-ID> <Grund>“
  : > $kd
  for z in ${(f)"$(cat $erg 2>/dev/null)"}; do
    [[ $z == (#b)erledigt\ ([^ ]##)\ ([0-9a-f](#c7,40))* ]] && print -r -- "$match[1]"$'\t'"$match[2]" >> $kd
  done
  git -C $REPO worktree remove $wt >>$LOG 2>&1 || log "Arbeitskopie $wt bleibt (Ungespeichertes)"
  # Gruppen und Nebenzweige nur mit gemeldeter Karte; eine Reparatur („vorne“) genügt ein Commit
  if [[ -s $kd || -n $7 ]] && [[ -n $(git -C $REPO rev-list origin/main..$zw 2>/dev/null) ]]; then
    print -r -- "$nr"$'\t'"$zw"$'\t'"$PHASE"$'\t'"wartet"$'\t'"$name" >> $GRUPPEN
    z="$zw"$'\t'"$kd"$'\t'"$nr"$'\t'"$TAG"
    if [[ -n $7 && -s $WARTESCHLANGE ]]; then { print -r -- $z; cat $WARTESCHLANGE } > $WARTESCHLANGE.neu && mv -f $WARTESCHLANGE.neu $WARTESCHLANGE
    else print -r -- $z >> $WARTESCHLANGE; fi
    log "$name fertig gebaut ($(zeilen $kd) Karten), wartet auf main"
  elif [[ $nr == <-> ]] && z=$(git -C $REPO rev-list --count origin/main..$zw 2>/dev/null) && (( z > 0 )); then
    # echte Gruppe ohne gemeldete Karte, aber mit eigenen Commits (Abbruch, Limit, Absturz): Zweig nicht löschen, director
    # melden; die Karten behält gruppe_bauen (keine Notiz „ohne Ergebnis“), bis er entschieden hat (Fable A7/F13, Gegenprüfung)
    print -r -- "$nr"$'\t'"$zw"$'\t'"$PHASE"$'\t'"liegt"$'\t'"$name" >> $GRUPPEN
    HALO_NEON_SITZUNG=director an_neon "INFO [lauf] $name: Bau-Runde ohne gemeldete Karte${ABGEBROCHEN:+ (von der Wache beendet)}, Zweig $zw mit $z Commit(s) bleibt im Klon $REPO stehen (nicht gelöscht, nicht nach main); Karten unverändert. Bitte entscheiden." lauf >/dev/null 2>&1
    log "$name: Runde ohne Ergebnis, Zweig $zw mit $z Commit(s) bleibt stehen (director gemeldet)"
  else
    print -r -- "$nr"$'\t'"$zw"$'\t'"$PHASE"$'\t'"leer"$'\t'"$name" >> $GRUPPEN
    git -C $REPO branch -q -D $zw 2>/dev/null
  fi
}
gruppe_bauen() {
  local nr zw wt erg abschnitt modell=$K[MODELL_ROUTINE] id kd
  nr=$(( $(zeilen $GRUPPEN) + 1 ))
  # Nummer belegt (Neustart mitten in einer Bau-Runde: Zweig, Ordner oder Abschnittsdatei der Nummer liegen schon da) →
  # nächste freie, jede Nummer am Tag nur einmal (Fable-Prüfung 22.12.2026 A1/F2 und Gegenprüfung; sonst scheitert jede
  # weitere Runde des Tages an „branch already exists“)
  while git -C $REPO rev-parse -q --verify refs/heads/pruef/gruppe-${TAG//-/}-$nr >/dev/null || [[ -e $LAUF_DIR/gruppe-${TAG//-/}-$nr \
        || -e $PFX-gruppe-$nr-abschnitt.md || -e $PFX-gruppe-$nr.erg ]] || grep -q "^$nr"$'\t' $GRUPPEN 2>/dev/null; do (( nr++ )); done
  zw=pruef/gruppe-${TAG//-/}-$nr wt=$LAUF_DIR/gruppe-${TAG//-/}-$nr
  erg=$PFX-gruppe-$nr.erg abschnitt=$(abschnitt gruppe-$nr) kd=$PFX-gruppe-$nr.karten
  [[ $AUSWAHL == *$'\t'(#i)opus$'\t'* ]] && modell=$K[MODELL_STARK]
  rm -f $erg
  puls bauen - - "Gruppe $nr $GRUPPE_NAME"
  arbeitskopie $zw $wt || return 1
  cut -f1 <<< $AUSWAHL >> $PFX-gewaehlt.txt
  local zb=$(zweig_bauten_text)
  claude_runde bauen $modell "$(kopf "Gruppe $nr „$GRUPPE_NAME“ bauen (Abschnitt „Bau-Runde“ des Auftrags). Rückgabe-Wörter, die am Board wirken: „zurück <Item-ID> gebaut <Hash> …“ (schon gebaut, Hashes auf origin/main), „zurück <Item-ID> wartet <worauf>“ (nichts zu bauen, bis etwas anderes da ist, auch nur Bilder oder Messung offen). Einträge (Item-ID, Aufwand, Modell, Titel):
$AUSWAHL
$zb" $erg $abschnitt $wt $zw)" ${${TROCKEN:+$REPO}:-$wt} $(frist $K[RUNDE_MAX])
  rueckgaben_auswerten $erg
  # nicht gemeldete Einträge ohne Fehlversuch zurück; nicht, wenn nichts gemeldet ist, der Zweig aber Commits trägt (nach_bau
  # lässt ihn dann stehen und meldet ihn dem director, Gegenprüfung Punkt 4)
  [[ -z $TROCKEN ]] && { grep -q '^erledigt ' $erg 2>/dev/null || (( $(git -C $REPO rev-list --count origin/main..$zw 2>/dev/null || print 0) == 0 )) } \
    && for id in ${(f)"$(cut -f1 <<< $AUSWAHL)"}; do
    grep -qE "^(erledigt|zurück|zurueck) $id( |$)" $erg 2>/dev/null && continue
    board notiz $id "**$(date '+%d.%m.%Y %H:%M'):** Bau-Runde der Schleife ohne Ergebnis${ABGEBROCHEN:+ (Höchstdauer $K[RUNDE_MAX] Min.)}: zurück ohne Fehlversuch."
    board status $id arbeit
  done
  nach_bau $nr $zw $wt $erg $kd "$GRUPPE_NAME"
  return 0
}
# Rückgabe-Wörter der Bau-Runde (Fable 25.12.2026 Abschnitt 5 Teil C, Maintainer 25.12.2026): „zurück <id> gebaut <Hash> …“ → jeder
# Hash muss auf origin/main liegen, dann Notiz „committet, auf main als <Hash>“ und Status „Wartet auf Prüfung“ (danach schließen
# ihn Abnahme und Board nach dem Release); „zurück <id> wartet <worauf>“ → Zusatz „ · wartet auf <worauf>“ in der Aufwandszeile
# (board.sh wartet) und Zeile „wartet“ in nicht-waehlbar.tsv. Nur Einträge der gewählten Gruppe; jeder andere Grund wie bisher.
rueckgaben_auswerten() {   # <Ergebnisdatei>
  local z id wort rest h ok
  local -a hs
  [[ -z $TROCKEN && -r $1 ]] || return 0
  git -C $REPO fetch -q origin 2>/dev/null
  for z in ${(f)"$(<$1)"}; do
    [[ $z == (#b)(zurück|zurueck)\ ([^ ]##)\ (gebaut|wartet)(\ *|) ]] || continue
    id=$match[2] wort=$match[3] rest=${${match[4]##[[:space:]]##}%%[[:space:]]##}
    [[ $'\n'$(cut -f1 <<< $AUSWAHL)$'\n' == *$'\n'$id$'\n'* ]] || { log "Rückgabe $wort für $id: nicht in der Gruppe – übergangen"; continue }
    if [[ $wort == gebaut ]]; then
      hs=() ok=1
      for h in ${=rest}; do h=${h%%[,;.]}; [[ $h == [0-9a-f](#c7,40) ]] || break; hs+=($h); done
      (( ${#hs} )) || ok=
      for h in $hs; do git -C $REPO merge-base --is-ancestor $h origin/main 2>/dev/null || { ok=; break }; done
      if [[ -n $ok ]]; then
        board notiz $id "**$(date '+%d.%m.%Y %H:%M'):** committet, auf main als ${(j:, :)hs} (Bau-Runde der Schleife: schon gebaut)."
        board status $id pruefung
        log "Rückgabe gebaut: $id auf main als ${(j: :)hs} – Wartet auf Prüfung"
      else log "Rückgabe gebaut: $id – kein Hash oder nicht auf origin/main (${rest[1,80]}), Board unverändert"; fi
    elif [[ -n $rest ]]; then
      board wartet $id "$rest"
      nw_merken $id wartet "wartet auf $rest" "$(awk -F'\t' -v i=$id '$1 == i { print $4; exit }' <<< $AUSWAHL)"
      log "Rückgabe wartet: $id wartet auf $rest"
    fi
  done
  return 0
}
leer_melden() {   # drei Bau-Runden ohne Ergebnis in Folge: einmal am Tag an den director (Teil D)
  local m=$NACHT/$TAG.lauf-leer-gemeldet
  [[ -n $TROCKEN || -e $m ]] && return 0
  : > $m
  HALO_NEON_SITZUNG=director an_neon "INFO [lauf] Drei Bau-Runden ohne Ergebnis in Folge (zuletzt Gruppe „$GRUPPE_NAME“); die Schleife wartet bis zum nächsten Takt. Gründe in den Ergebnisdateien $PFX-gruppe-*.erg." lauf >/dev/null 2>&1
  return 0
}
gruppe_status() {   # <Tag> <Nr> <Status> <Text> – Zeile in der Gruppen-Datei des Tags ersetzen
  local f=$NACHT/$1-lauf-gruppen.tsv
  [[ -r $f ]] || return 0
  awk -F'\t' -v OFS='\t' -v n=$2 -v s=$3 -v t="$4" '$1 == n { $4 = s; $5 = $5 " – " t } { print }' $f > $f.neu && mv -f $f.neu $f
}
alt_pruefen() {   # Auswahlregel Punkt 8: „Wartet auf Prüfung“ über 2 Tage ohne Testlauf → Testrunde von origin/main zuerst
  local gw=$T/gruppe-waehlen.zsh aus sha
  [[ -r $gw ]] || return 0
  grep -q -- '^--pruefen ' $WARTESCHLANGE 2>/dev/null && return 0   # eine Testrunde wartet schon (sie prüft den neuesten Stand)
  git -C $REPO fetch -q origin main 2>>$LOG
  aus=$(zsh $gw --ungetestet --repo $REPO ${SIM:+--jetzt} ${SIM:+$(date -r $(jetzt) '+%FT%H:%M%z')} 2>>$LOG) || return 0
  sha=$(git -C $REPO rev-parse -q --verify origin/main) || return 0
  { print -r -- "--pruefen ${sha[1,12]}"$'\t'"-"$'\t'"alt$(date +%H%M)"$'\t'"$TAG"; cat $WARTESCHLANGE 2>/dev/null } > $WARTESCHLANGE.neu \
    && mv -f $WARTESCHLANGE.neu $WARTESCHLANGE
  log "Punkt 8: ${#${(f)aus}} Einträge „Wartet auf Prüfung“ über 2 Tage ohne Testlauf ($(cut -f1 <<< $aus | paste -sd' ' -)) → Testrunde ${sha[1,7]} zuerst"
}
gruppe_wieder_vorn() {   # <lauf-gnm-Basis> <Tag> <Nr> <Grund> – abgelehnte Gruppe mit ihrer Zeile (.zeile) wieder vorn in die
                         # Warteschlange, höchstens dreimal, dann Meldung an den director (Fable-Prüfung 22.12.2026 A2/F12, A3);
                         # war der Push schon durch, nur noch „--pruefen <Stand>“, nie den Zweig (sonst „grün“ ohne Test)
  local b=$1 z n p
  [[ -r $b.zeile ]] && z=$(<$b.zeile)
  [[ -n $z ]] || { log "Gruppe $2-$3 ($4): keine Zeile $b.zeile – nicht wieder eingereiht"; return 0 }
  if [[ $z != --pruefen\ * ]]; then
    p=$(sed -n 's/^nach main gepusht: [0-9a-f]*\.\.\([0-9a-f]*\)$/\1/p' $b.txt 2>/dev/null | tail -1)
    [[ -n $p ]] && z="--pruefen $p"$'\t'"-"$'\t'"$3"$'\t'"$2"
  fi
  n=$(( $(cat $b.versuche 2>/dev/null || print 0) + 1 ))
  if (( n > 3 )); then
    HALO_NEON_SITZUNG=director an_neon "INFO [lauf] Gruppe $2-$3 (${z%%$'\t'*}) zum vierten Mal abgelehnt ($4), nicht mehr eingereiht. Protokoll $b.txt. Die Schleife baut weiter." lauf >/dev/null 2>&1
    log "Gruppe $2-$3 ($4): dreimal wieder eingereiht, jetzt Meldung an director"; return 0
  fi
  print $n > $b.versuche
  { print -r -- $z; [[ -r $WARTESCHLANGE ]] && cat $WARTESCHLANGE; true } > $WARTESCHLANGE.neu && mv -f $WARTESCHLANGE.neu $WARTESCHLANGE
  log "Gruppe $2-$3 ($4): wieder vorn in der Warteschlange (Versuch $n von 3)"
}
nach_main() {   # Ergebnis der letzten Gruppe abholen, nächste aus der Warteschlange abgekoppelt starten
  local z zw kd nr tg rc t=$(jetzt) gnm=$HIER/gruppe-nach-main.zsh
  [[ -r $gnm ]] || gnm=$T/gruppe-nach-main.zsh
  # Ergebnisse von gruppe-nach-main.zsh gehören der echten Schleife: der Trockenlauf liest, ändert und meldet nichts (Fable A17)
  [[ -z $TROCKEN ]] && for z in $NACHT/lauf-gnm-*.rc(N); do
    rc=$(<$z) tg=${${z:t}#lauf-gnm-}; nr=${${tg%.rc}##*-}; tg=${tg%-*}
    case $rc in
      0) gruppe_status $tg $nr gruen "grün auf main" ;;
      1) gruppe_status $tg $nr rot "Verursacher zurück, Rest grün" ;;
      3) gruppe_status $tg $nr zurueck "ganze Gruppe zurück" ;;
      4) gruppe_status $tg $nr ungeprueft "nicht geprüft"
         zw=$(grep -o -- '--pruefen [0-9a-f]*' ${z%.rc}.txt | tail -1)
         if grep -q '^Prüfen:' ${z%.rc}.txt; then   # zweimal hintereinander nicht geprüft → director (Bauplan Abschnitt 3)
           HALO_NEON_SITZUNG=director an_neon "INFO [lauf] Gruppe $tg-$nr zweimal hintereinander nicht geprüft (${zw#--pruefen }): Test hängt oder fehlt, Protokoll ${z%.rc}.txt. Die Schleife baut weiter." lauf >/dev/null 2>&1
         elif [[ -n $zw ]]; then print -r -- "$zw"$'\t'"-"$'\t'"$nr"$'\t'"$tg" >> $WARTESCHLANGE; fi ;;
      *) gruppe_status $tg $nr wartet "abgelehnt (Exitcode $rc), neuer Versuch"
         gruppe_wieder_vorn ${z%.rc} $tg $nr "Exitcode $rc" ;;
    esac
    log "gruppe-nach-main Gruppe $tg-$nr: Exitcode $rc"
    mv -f $z $z.gelesen
  done
  sperre_lebt $NACHT/gruppe.lock && return 0
  [[ $PHASE == ruhe ]] && return 0
  alt_pruefen
  [[ -s $WARTESCHLANGE ]] || return 0
  (( t >= $(uhr $K[LETZTER_PUSH]) )) && { log "nach main: nach $K[LETZTER_PUSH] keine Gruppe mehr (wartet auf die Nacht)"; return 0 }
  # Morgen-Release offen: keine Gruppe, deren Testrunde über MORGEN_GRUEN hinausreicht (main soll dann grün sein)
  if [[ $K[NUR_TAG] != ja ]] && ! erledigt morgen-release && (( t < $(uhr $K[MORGEN_GRUEN]) && t + K[TESTRUNDE] * 60 > $(uhr $K[MORGEN_GRUEN]) )); then
    log "nach main: Testrunde reicht über $K[MORGEN_GRUEN] (Morgen-Release) – Gruppe wartet"; return 0
  fi
  # Wochen-, Doku-Prüfung und Design-Rundgang belegen den Testrechner: bauen ja, testen nein (Bauplan Abschnitt 1)
  for z in woche doku rundgang; do
    [[ -r $NACHT/$z.lock ]] && kill -0 $(<$NACHT/$z.lock) 2>/dev/null && { log "nach main: $z.lock lebt – Gruppe wartet"; return 0 }
  done
  IFS=$'\t' read -r zw kd nr tg < $WARTESCHLANGE
  # Release kommt zuerst: solange das Release der Nacht (bis MORGEN_GRUEN) oder ab MORGEN_GRUEN das Morgen-Release offen ist,
  # geht keine Gruppe und keine Testrunde nach main; nur eine Reparatur (…-r<Lauf>), die main für das Release grün macht
  # (Fable 27.12.2026 M1/A4; pflichten beginnt kein Release, solange gruppe.lock lebt)
  if [[ $K[NUR_TAG] != ja && $zw != *-r<-> ]] && { { ! erledigt release-nacht && (( t < $(uhr $K[MORGEN_GRUEN]) )) } \
       || { ! erledigt morgen-release && (( t >= $(uhr $K[MORGEN_GRUEN]) )) } }; then
    log "nach main: Release der Nacht bzw. Morgen-Release offen – Gruppe $zw wartet"; return 0
  fi
  # main rot (letzte Zeile der Rot-Datei nicht „gruen“): keine Gruppe darauf schieben, sie erbte das Rot; Reparatur-Zweige
  # (…-r<Lauf>) und Testrunden (--pruefen) gehen weiter (Fable-Prüfung 22.12.2026 F15)
  if [[ $zw != (--pruefen\ *|*-r<->) && -s $ROT_DATEI && $(tail -1 $ROT_DATEI | cut -f3) != gruen ]]; then
    log "nach main: main rot ($(tail -1 $ROT_DATEI | cut -f2,3 | tr '\t' ' ')) – Gruppe $zw wartet"; return 0
  fi
  sed -i '' 1d $WARTESCHLANGE
  puls nach-main - - "$zw"
  if [[ -n $TROCKEN ]]; then
    wuerde "tests/gruppe-nach-main.zsh ${${zw:#--pruefen *}:+--karten $kd }$zw $REPO abgekoppelt starten"
    return 0
  fi
  # Zeile für gruppe_wieder_vorn (abgelehnt, abgerissen); ohne alte .rc.gelesen ist ein laufender Versuch am Start erkennbar
  print -r -- "$zw"$'\t'"$kd"$'\t'"$nr"$'\t'"$tg" > $NACHT/lauf-gnm-$tg-$nr.zeile; rm -f $NACHT/lauf-gnm-$tg-$nr.rc.gelesen
  if [[ $zw == --pruefen\ * ]]; then
    ( CI_MAX=$K[CI_MAX] HALO_RUHE_AB=$K[RUHE_AB] HALO_START=$K[START] zsh $gnm --pruefen ${zw#--pruefen } $REPO > $NACHT/lauf-gnm-$tg-$nr.txt 2>&1; print $? > $NACHT/lauf-gnm-$tg-$nr.rc ) &!
  else
    gruppe_status $tg $nr unterwegs "nach main $(hm)"
    print -r -- $kd > $NACHT/lauf-gnm-$tg-$nr.kd   # Karten der Gruppe unterwegs (gruppe_waehlen nimmt sie nicht noch einmal)
    ( CI_MAX=$K[CI_MAX] HALO_RUHE_AB=$K[RUHE_AB] HALO_START=$K[START] zsh $gnm --karten $kd $zw $REPO > $NACHT/lauf-gnm-$tg-$nr.txt 2>&1; print $? > $NACHT/lauf-gnm-$tg-$nr.rc ) &!
  fi
  log "gruppe-nach-main gestartet: $zw (Gruppe $tg-$nr)"
}

# ======================= Schritt 8: ohne Claude =======================
ohne_claude() {   # <Grund>
  local bis=$(viertelstunde) sa=$T/sparmodus-arbeit.zsh lang=$K[LANG_TAG] nl=
  [[ $PHASE == nacht ]] && lang=$K[LANG_NACHT]
  [[ $lang == ja ]] || nl=1   # ohne lange Läufe nur die kurzen Linux-Arbeiten (Flacker-Wiederholung, Listen)
  if [[ $K[ARBEIT_OHNE_CLAUDE] != aus && -r $sa ]]; then
    puls ohne-claude $bis - "$1"
    if [[ -n $TROCKEN || $K[ARBEIT_OHNE_CLAUDE] == trocken ]]; then wuerde "Arbeit ohne Claude: ${sa:t} --trocken bis $(hm $bis) „lauf: $1“${nl:+ (nur Linux)}"
    else SPAR_ARBEIT=$K[ARBEIT_OHNE_CLAUDE] SPAR_ARBEIT_NUR_LINUX=$nl zsh $sa $bis "lauf: $1" $REPO >>$LOG 2>&1; fi
  fi
  warten_bis $bis "$1"
}

# Täglicher Board-Durchgang (Sonnet, höchstens 20 Min.; Maintainer 8.12.2026, ENTSCHEIDUNGEN.md; seit 21.12. lief er nicht mehr,
# weil nur tests/tagesroutine.sh ihn startete). Ob er heute fällig ist, Sperre (board-durchgang.lock.d), Zählung, Bericht und
# Ausgabe regelt tests/board-durchgang.zsh selbst („faellig luecke“: einmal je Kalendertag, nach ok/leer oder zwei Fehlversuchen
# nicht mehr). Hier nur: Tagphase (tag/abend, nie Nacht oder Ruhe), nie im Trockenlauf, Schalter BOARD_DURCHGANG, und nur zwischen
# den Runden (die Schleife ist sequentiell: keine Claude-Runde läuft währenddessen). Braucht keinen Testrechner.
BD_SKRIPT=$HIER/board-durchgang.zsh
[[ -r $BD_SKRIPT ]] || BD_SKRIPT=$T/board-durchgang.zsh
board_durchgang_tag() {
  [[ -z $TROCKEN && $K[BOARD_DURCHGANG] == an && $PHASE == (tag|abend) && -r $BD_SKRIPT ]] || return 0
  local f
  f=$(zsh $BD_SKRIPT faellig luecke 2>>$LOG) || return 0
  puls board-durchgang - - "Board-Durchgang: $f"
  log "Board-Durchgang: $f, Lauf mit Sonnet (höchstens 20 Min.)"
  f=$(LOG=$LOG zsh $BD_SKRIPT lauf $REPO 2>>$LOG | tail -1)
  log "Board-Durchgang: ${f:-keine Ausgabe}"
  return 0
}

# ======================= Hauptschleife =======================
ITER=0 RUNDE_T0= LEER_FOLGE=0 LEER_SOFORT=
while true; do
  (( ++ITER > 1 )) && [[ -n $EINMAL ]] && break
  dateien_setzen
  [[ -n $SIM_ENDE ]] && (( $(jetzt) >= SIM_ENDE )) && { log "Probe beendet (--bis)"; break }
  # Mindestdauer: war die vorige Runde kürzer als eine Minute und hat sie nicht selbst gewartet (schnelles Scheitern von
  # Ursachensuche, Abnahme, Arbeitskopie), bis zum nächsten Takt warten statt im Sekundentakt zu kreisen (Fable A9); nicht nach
  # einer leeren Bau-Runde vor dem Zähler (Teil D, LEER_SOFORT)
  [[ -n $RUNDE_T0 && -z $GEWARTET && -z $LEER_SOFORT ]] && (( $(jetzt) - RUNDE_T0 < 60 )) && { warten_bis $(viertelstunde) "vorige Runde kürzer als eine Minute"; dateien_setzen }
  RUNDE_T0=$(jetzt) GEWARTET= LEER_SOFORT=
  # Ruhe: Tagesbericht, dann enden (scharf) bzw. bis START warten (Trockenlauf)
  if [[ $PHASE == ruhe ]]; then
    if (( $(jetzt) >= $(uhr $K[RUHE_AB]) )) && ! erledigt tagesbericht; then
      puls pflicht-tagesbericht; bericht_schreiben tag; markieren tagesbericht "geschrieben"
    fi
    if [[ -z $TROCKEN ]]; then log "Ruhezeit – Ende (Dienst startet um $K[START])"; break; fi
    s=$(uhr $K[START]); (( s <= $(jetzt) )) && s=$(( s + 86400 ))
    warten_bis $s "Ruhezeit bis $K[START]"
    continue
  fi
  # Stufe 1 (nur Tag): nachts arbeitet der alte Nachtlauf; erst nach seinem Ende und frühestens TAG_AB (Lücke 9)
  if [[ $K[NUR_TAG] == ja && $PHASE == nacht ]]; then warten_bis $(uhr $K[TAG_AB]) "nur Tag (NUR_TAG=ja)"; continue; fi
  # fremde lebende lauf.lock (alter Nachtlauf): warten, nie überschreiben; in Stufe 2 ist das ein Fehler beim Wechsel, dann
  # einmal am Tag an den director (Fable 27.12.2026 M2/A16)
  if [[ -r $LAUF_LOCK ]] && kill -0 $(<$LAUF_LOCK) 2>/dev/null && [[ $(<$LAUF_LOCK) != $$ ]]; then
    if [[ $K[NUR_TAG] != ja && -z $TROCKEN && ! -e $NACHT/$TAG.lauf-lock-fremd-gemeldet ]]; then
      : > $NACHT/$TAG.lauf-lock-fremd-gemeldet; log "lauf.lock gehört Prozess $(<$LAUF_LOCK) – Schleife wartet, director gemeldet"
      HALO_NEON_SITZUNG=director an_neon "INFO [lauf] Stufe 2 (NUR_TAG=nein), aber lauf.lock gehört dem lebenden Prozess $(<$LAUF_LOCK) (alter Nachtlauf noch geladen?). Die Schleife überschreibt die Sperre nicht und wartet je Viertelstunde, auch mit dem Release." lauf >/dev/null 2>&1
    fi
    warten_bis $(viertelstunde) "Nachtlauf läuft noch (lauf.lock)"; continue
  fi
  if HALO_PAUSE_EINMAL=1 pause_start $([[ $PHASE == nacht ]] && print nachtlauf || print tagesroutine); then
    warten_bis $(viertelstunde) "pausiert $PAUSE_GRUND"; continue
  fi
  board_durchgang_tag                        # täglich, einmal (nur Tagphase)
  puls runde - - "Phase $PHASE"
  nach_main                                  # Ergebnis der letzten Gruppe, nächste nach main
  lage_folgen                                # Status folgt der Lage (Board-Zeile im Commit)
  zweig_bauten                               # Liste „Gebaut, noch nicht auf main“ für die Bau-Runde (Fable 30.12.2026)
  nw_melden                                  # über 3 Tage nicht wählbar → einmal an den director
  pflichten                                  # 1
  rot && continue                            # 2
  FENSTER_BIS=
  puls frei; frei_messen                     # 4 (vor 3: Abnahme nur bei frei > 0)
  ursache && continue                        # 3a Ursachensuche (Fehlgeschlagen); ohne Urteil weiter
  abnahme && continue                        # 3b Abnahme je Lauf; ohne Urteil weiter zur Bau-Runde
  if [[ $PHASE == abend ]]; then
    ohne_claude "nach $K[LETZTER_BEGINN] keine neue Gruppe"
  elif [[ -n $FENSTER_BIS ]] && (( FENSTER_BIS > $(jetzt) )); then
    # nur bis zum nächsten Takt (die Messung kommt jede Runde neu): am Stück bis 60 Min. verpasste sonst Morgen-Release 08:15,
    # Rot und 21:30 (Fable 22.12.2026 A8, 27.12.2026 Paket 2)
    f=$(( FENSTER_BIS < $(viertelstunde) ? FENSTER_BIS : $(viertelstunde) ))
    warten_bis $f "5-Stunden-Fenster"
  elif bau_wartet; then                      # vor der Wahl: sonst wären die Einträge für den Tag verbraucht
    ohne_claude "Bau wartet auf den Mac: $BAU_GRUND"
  elif puls waehlen - - "frei $FREI" && gruppe_waehlen; then   # 5 (bei frei ≤ 0 wählt das Skript nur Vorzug und kritische Fehler, W2)
    gruppe_bauen                             # 6
    nach_main                                # 7
    # Gruppe ohne Ergebnis (alle Karten „zurück“, nichts gebaut): sofort die nächste Wahl (Fable 25.12.2026 Teil D; die Gewählten
    # stehen für den Tag in --ohne, dieselbe Auswahl kommt nicht wieder); nach drei leeren Runden in Folge bis zum nächsten Takt
    # warten und einmal am Tag dem director melden
    if [[ -z $TROCKEN && $(tail -1 $GRUPPEN 2>/dev/null | cut -f4) == leer ]]; then
      if (( ++LEER_FOLGE >= 3 )); then
        LEER_FOLGE=0; leer_melden
        warten_bis $(viertelstunde) "drei Gruppen ohne Ergebnis in Folge"
      else LEER_SOFORT=1; log "Gruppe ohne Ergebnis ($LEER_FOLGE in Folge) – sofort die nächste Wahl"; fi
    elif [[ -z $TROCKEN ]]; then LEER_FOLGE=0; fi
  else
    ohne_claude "nichts wählbar (frei $FREI)"   # 8
  fi
done
exit 0
