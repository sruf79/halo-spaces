#!/bin/zsh
# Wöchentlicher Neustart des Mac minis (neon), Donnerstag 01:16 Wiener Zeit. Beschrieben in
# ~/halo-director/2026-12-30-fable-neustart-takt.md Abschnitt 5 (Empfehlung) und 7 (Grenzen); Freigabe des Maintainers
# 30.12.2026 über den director („ja natürlich“); Abschnitt „Wöchentlicher Neustart“ in tests/MAC-MINI.md, Zeile im
# Tagesplan in docs/alltagsmodus.md. Dienste (Probe bestanden und OK des Maintainers
# 31.12.2026): tests/at.halo-spaces.wochen-neustart.plist und -nachher.plist; dieses Skript legt keine an. Ersetzt NICHT die Entscheidung vom 6.11.2026 („täglichen neustart nicht
# aktivieren“, tests/neon-neustart.sh): dort ging es um den Neustart der Sitzung neon, hier um den Mac, einmal die Woche.
#   wochen-neustart.zsh                        ein Versuch (Dienst: Do bis So 01:16): prüft alle Vorbedingungen, startet
#                                              neu oder schreibt eine Protokollzeile und endet; wartet nie
#   wochen-neustart.zsh nachher                Prüfung nach dem Start (Dienst: einmal bei jedem Systemstart; wartet
#                                              bis fünf Minuten nach dem Start, höchstens 5 Minuten)
#   wochen-neustart.zsh --probe                prüft ALLES (Vorbedingungen ohne Uhrzeitfenster und Nachher-Teil),
#                                              eine Zeile je Prüfung in der Ausgabe, löst NIE einen Neustart aus,
#                                              schickt nichts und schreibt nichts ins Protokoll
#   wochen-neustart.zsh --ausloesen-jetzt      NUR DER MAINTAINER AM GERÄT, für die Probe am Tag: ignoriert nur das
#                                              Uhrzeitfenster und die 6-Tage-Grenze, alle anderen Vorbedingungen gelten;
#                                              fragt nicht und startet den Mac einmal selbst neu. Nie aus einer
#                                              Sitzung, einem Lauf oder einem Dienst aufrufen.
# Protokoll: ~/halo-nacht/wochen-neustart.log; Vorher-/Nachher-Liste: ~/halo-nacht/neustart-vorher.txt.
# Zum Proben: HALO_NACHT_DIR, HALO_SITZUNGEN_DIR (Sitzungsdateien), HALO_WN_JETZT (Epochensekunden, ersetzt die Uhr).
emulate -L zsh
path=(~/.local/bin /opt/homebrew/bin /usr/local/bin $path)

PROBE= JETZT_AUSLOESEN= NACHHER=
for a in "$@"; do
  case $a in
    --probe) PROBE=1 ;;
    --ausloesen-jetzt) JETZT_AUSLOESEN=1 ;;
    nachher) NACHHER=1 ;;
    *) print -u2 "Aufruf: ${0:t} [nachher] [--probe | --ausloesen-jetzt]"; exit 2 ;;
  esac
done
# Die Probe löst nie aus, auch zusammen mit --ausloesen-jetzt nicht
[[ -n $PROBE ]] && JETZT_AUSLOESEN=

DIR=${HALO_NACHT_DIR:-$HOME/halo-nacht}
VORHER=$DIR/neustart-vorher.txt
LOG=$DIR/wochen-neustart.log
[[ -n $PROBE ]] && LOG=/dev/null
[[ -n $PROBE ]] && export HALO_PUSH_TROCKEN=1      # an_neon/info_an_director schicken dann nichts
mkdir -p $DIR 2>/dev/null
source ${0:A:h}/lauf-hilfen.zsh     # log, mac_belegt, sitzung_arbeitet, pause_aktiv, an_neon, info_an_director

SITZUNGEN=(neon neon-board designer director orga comms inspector)
RUNNER_DIRS=($HOME/actions-runner $HOME/runner-win/actions-runner)   # wie RUNNER und RUNNER_WIN in tests/mac-mini-setup.sh
# Wechseltage: Tage, an denen Schleife oder Plan umgebaut werden (Wechsel der Schleife in die Nacht So 3.1.2027 23:05,
# Ende des Volldampfs Mo 4.1.2027; docs/alltagsmodus.md). Ein Wechseltag als Datei oder Schalter existiert sonst nicht.
WECHSELTAGE=(${=HALO_WECHSELTAGE:-2027-01-03 2027-01-04})
TMUX_BIN=${commands[tmux]:-tmux}

jetzt() { print -r -- ${HALO_WN_JETZT:-$(date +%s)}; }
# Wiener Zeit: Wochentag (1–7), Datum und HHMM
wien() { TZ=Europe/Vienna date -r $(jetzt) "+%u %F %H%M"; }
boot_epoche() { sysctl -n kern.boottime | sed -n 's/^{ sec = \([0-9]*\).*/\1/p'; }
os_version() { sw_vers -productVersion 2>/dev/null; }

# Sitzungsdatei einer lebenden Sitzung mit diesem Namen: Ausgabe „<pid> <Kennung> <Status>“, Rückgabe 1 = keine
sitzung_info() {
  python3 -I - ${HALO_SITZUNGEN_DIR:-$HOME/.claude/sessions} $1 <<'PY'
import glob, json, os, sys
for f in sorted(glob.glob(os.path.join(sys.argv[1], "*.json"))):
    try:
        d = json.load(open(f)); os.kill(int(d["pid"]), 0)
    except Exception:
        continue
    if d.get("name") == sys.argv[2]:
        print(d["pid"], d.get("sessionId") or "?", d.get("status") or "unbekannt"); sys.exit(0)
sys.exit(1)
PY
}
# letzte Schirmzeilen einer Sitzung (tmux-Socket und -Sitzung heißen halo-<Name>, tests/mac-remote-control.sh)
schirm() { local ts=halo-${1//./-}; $TMUX_BIN -L $ts capture-pane -p -t "=$ts:" 2>/dev/null | grep -v '^[[:space:]]*$' | tail -5 | tr '\n' '|'; }
# steht auf dem Schirm eine Startfrage? (Muster wie in tests/mac-remote-control.sh)
startfrage() { [[ ${1:l} == *(enter\ to\ confirm|yes,\ add\ it|yes,\ trust|trust\ this\ folder|adding\ a\ new\ directory)* ]]; }

tailscale_laeuft() {
  local ts st
  ts=$(command -v tailscale)
  [[ -z $ts && -x /Applications/Tailscale.app/Contents/MacOS/Tailscale ]] && ts=/Applications/Tailscale.app/Contents/MacOS/Tailscale
  [[ -n $ts ]] || return 1
  st=$("$ts" status --json 2>/dev/null | sed -n 's/^ *"BackendState": *"\([^"]*\)".*/\1/p' | head -1)
  [[ $st == Running ]]
}

# ---- Ergebnisse sammeln: pr <ok|nein> <Name> <Text>; in der Probe eine Zeile je Prüfung ----
FEHLT=()
pr() {
  local ok=$1 name=$2 text=$3
  [[ -n $PROBE ]] && print "$( [[ $ok == ok ]] && print OK || print FEHLT )  $name: $text"
  [[ $ok == ok ]] || FEHLT+=("$name: $text")
}

# ---- Vorbedingungen (nur vorhandene Prüfungen aufgerufen) ----
vorbedingungen() {
  local wt datum hm z s info sid grund p
  z=(${=$(wien)}); wt=$z[1]; datum=$z[2]; hm=$z[3]
  # Uhrzeit 01:15–01:24 (Wiener Zeit); --probe und --ausloesen-jetzt ignorieren sie
  if [[ -n $PROBE || -n $JETZT_AUSLOESEN ]]; then pr ok Uhrzeit "ignoriert (jetzt ${hm[1,2]}:${hm[3,4]})"
  elif (( 10#$hm >= 115 && 10#$hm <= 124 )); then pr ok Uhrzeit "${hm[1,2]}:${hm[3,4]}"
  else pr nein Uhrzeit "${hm[1,2]}:${hm[3,4]}, erlaubt 01:15 bis 01:24"; fi
  # letzter Neustart mindestens 6 Tage her (ein Neustart von Hand verschiebt den Takt von selbst)
  local tage=$(( ($(jetzt) - $(boot_epoche)) / 86400 ))
  if [[ -n $JETZT_AUSLOESEN ]]; then pr ok Neustart-Abstand "ignoriert (letzter Neustart vor $tage Tagen)"
  elif (( tage >= 6 )); then pr ok Neustart-Abstand "letzter Neustart vor $tage Tagen"
  else pr nein Neustart-Abstand "letzter Neustart erst vor $tage Tagen (mindestens 6)"; fi
  # Mac belegt: Nachtlauf, Wochen-, Doku-Prüfung, Rundgang, CI-Runner-Job, Testlauf, Test-Thunderbird, Ports, VM, release.sh
  grund=$(mac_belegt) && pr nein Mac-belegt "$grund" || pr ok Mac-belegt "frei"
  # Release-Runde (Merker .laeuft aus release_runde in tests/lauf.sh), lauf.lock (Nachtlauf bzw. Nacht-Teil der Schleife)
  local merker=($DIR/*-lauf-(release-nacht|morgen-release).laeuft(N))
  if (( $#merker )); then pr nein Release-Merker "${merker[1]:t} liegt"; else pr ok Release-Merker "kein .laeuft"; fi
  if [[ -r $DIR/lauf.lock ]] && kill -0 $(<$DIR/lauf.lock) 2>/dev/null; then pr nein lauf.lock "gehört lebendem Prozess $(<$DIR/lauf.lock)"
  else pr ok lauf.lock "frei"; fi
  # Bau-Runde der Schleife: eine Runde ist ein claude -p mit --session-id (RUNDE_SID in tests/lauf.sh); die Sitzungen
  # selbst laufen mit --resume bzw. ohne diese Angabe. Es gibt dafür keine eigene Prüffunktion (Näherung).
  if pgrep -f -- 'claude.* -p .*--session-id' >/dev/null || pgrep -f -- 'claude.* --session-id .* -p ' >/dev/null; then pr nein Bau-Runde "Runde der Schleife läuft (claude -p --session-id)"
  else pr ok Bau-Runde "keine"; fi
  # Keine Sitzung arbeitet (sitzung_arbeitet nimmt eine Gesprächsdatei; es zählt nur der Dateiname = Kennung)
  local arbeitet=()
  for s in $SITZUNGEN; do
    info=$(sitzung_info $s) || continue
    sid=${${=info}[2]}
    sitzung_arbeitet $sid.jsonl && arbeitet+=($s)
  done
  if (( $#arbeitet )); then pr nein Sitzungen-ruhig "arbeiten: ${(j:, :)arbeitet}"; else pr ok Sitzungen-ruhig "keine busy"; fi
  # Wechseltag (Liste oben, nichts Vorhandenes zum Aufrufen)
  if (( ${WECHSELTAGE[(Ie)$datum]} )); then pr nein Wechseltag "$datum ist Wechseltag"; else pr ok Wechseltag "$datum kein Wechseltag"; fi
  # Pausen: eine aktive Pause für diese Routine oder „alle“, und jede aktive Pause mit „kein Neustart“ im Grund
  grund=$(HALO_ROUTINEN="$PAUSEN_ROUTINEN wochen-neustart" pause_aktiv wochen-neustart) && { pr nein Pause "$grund"; return }
  for p in $PAUSEN_ROUTINEN; do
    grund=$(pause_aktiv $p) && [[ ${grund:l} == *"kein neustart"* ]] && { pr nein Pause "$p: $grund"; return }
  done
  pr ok Pause "keine mit „kein Neustart“"
  # heute schon ausgelöst (zweiter Aufruf im Fenster, bevor der Mac herunterfährt)
  [[ -z $PROBE && -r $DIR/wochen-neustart.ausgeloest && $(<$DIR/wochen-neustart.ausgeloest) == $datum ]] && pr nein Schon-ausgeloest "heute schon ausgelöst"
}

# ---- Vorher-Liste (Form der Messung aus dem Bericht, Abschnitt 1.2) ----
vorher_liste() {
  local s info
  {
    print "Vorher $(TZ=Europe/Vienna date -r $(jetzt) '+%F %H:%M') Wiener Zeit, Epoche $(jetzt)"
    print "Laufzeit: $(uptime | sed 's/^ *//')"
    print "macOS: $(os_version)"
    print "Sitzungen:"
    for s in $SITZUNGEN; do
      info=$(sitzung_info $s) && print "  $s: ${${=info}[3]} (Gespräch ${${=info}[2][1,8]})" || print "  $s: nicht da"
    done
    print "Runner:"
    for s in $RUNNER_DIRS; do
      pgrep -f -- "$s/bin/Runner.Listener" >/dev/null && print "  $s: da" || print "  $s: nicht da"
    done
    print "Speicher (vm_stat):"; vm_stat | sed 's/^/  /'
    print "Auslagerung: $(sysctl -n vm.swapusage)"
  } > $VORHER
}

# ---- Neustart: die einzige Stelle, die den Mac neu startet; die Probe erreicht sie nie ----
# Weg: Neustart-Ereignis kAERestart ('rest') an loginwindow, ohne Rückfragefenster; braucht weder System Events noch sudo.
# 'rrst' ist laut AERegistry.h kAEShowRestartDialog und öffnet das Fenster „Neu starten?“ (nie verwenden). Offene Apps
# können den Neustart trotzdem abbrechen (Apple QA1134). Aus einem LaunchAgent zugelassen
# (geprüft 31.12.2026, 12:55); verweigert macOS es künftig, passiert nichts und der nächste Versuch ist die nächste Nacht.
neustart_ausloesen() {
  [[ -n $PROBE ]] && return 3      # Sperre: --probe kommt hier nie vorbei
  [[ -n $HALO_WN_TROCKEN ]] && { log "TROCKEN: würde neu starten"; return 0 }
  osascript -e 'tell application "loginwindow" to «event aevtrest»'
}

versuch() {
  local z grund
  z=(${=$(wien)})
  vorbedingungen
  if [[ -n $PROBE ]]; then
    (( $#FEHLT )) && print "Vorbedingungen: nicht alle erfüllt, ein echter Versuch würde nicht neu starten" || print "Vorbedingungen: alle erfüllt, ein echter Versuch würde neu starten (Probe tut es nicht)"
    return 0
  fi
  if (( $#FEHLT )); then
    grund=${(j:; :)FEHLT}
    log "KEIN NEUSTART $grund"
    # Sonntag ohne Neustart und nicht nur wegen des 6-Tage-Takts: eine Zeile an den director (Form wie in tests/lauf.sh)
    if [[ $z[1] == 7 ]] && (( ${#FEHLT:#Neustart-Abstand*} )); then
      HALO_NEON_SITZUNG=director info_an_director "[wochen-neustart] Diese Woche kein Neustart des Mac minis: ${grund[1,400]}. Protokoll ~/halo-nacht/wochen-neustart.log." wochen-neustart >/dev/null 2>&1
    fi
    return 0
  fi
  vorher_liste
  print -r -- $z[2] > $DIR/wochen-neustart.ausgeloest
  log "NEUSTART wird ausgelöst (Vorher-Liste $VORHER${JETZT_AUSLOESEN:+, Probe am Tag mit --ausloesen-jetzt})"
  neustart_ausloesen || log "NEUSTART gescheitert (osascript lieferte einen Fehler; macOS verweigert es möglicherweise)"
}

# ---- Nachher-Teil ----
nachher() {
  local s n info sid sch up text erwartet boot marke
  boot=$(boot_epoche); marke=$DIR/wochen-neustart.nachher-$boot
  [[ -z $PROBE && -e $marke ]] && return 0       # einmal je Systemstart
  # fünf Minuten nach dem Start (der Dienst läuft bei jedem Systemstart); in der Probe nicht warten
  up=$(( $(jetzt) - boot ))
  [[ -z $PROBE ]] && (( up < 300 )) && sleep $(( 300 - up ))
  [[ -z $PROBE ]] && : > $marke
  FEHLT=()
  for s in $SITZUNGEN; do
    if info=$(sitzung_info $s); then
      sch=$(schirm $s)
      if startfrage "$sch"; then pr nein "Sitzung $s" "wartet in einer Startfrage ($sch)"; else pr ok "Sitzung $s" "da (${${=info}[3]})"; fi
    else pr nein "Sitzung $s" "nicht da"; fi
  done
  for s in $RUNNER_DIRS; do
    n=mac; [[ $s == *runner-win* ]] && n=Windows
    pgrep -f -- "$s/bin/Runner.Listener" >/dev/null && pr ok "Runner $n" "da" || pr nein "Runner $n" "nicht da"
  done
  # nur der Aufruf selbst (zsh oder halo-zsh, ohne Argumente), nicht grep oder Editor auf lauf.sh
  # Von 23:00 bis 01:30 (Wiener Zeit) darf die Schleife fehlen (Wechsel in die Nacht, Start 01:30), auch beim Lauf um 01:16
  local hm=${${=$(wien)}[3]} schleife="Schleife"
  if pgrep -f -- '^([^ ]*/)?(halo-)?zsh ([^ ]*/)?(\.config/halo-spaces|tests)/lauf\.sh$' >/dev/null; then pr ok Schleife "läuft"
  elif (( 10#$hm >= 2300 || 10#$hm < 130 )); then pr ok Schleife "kein lauf.sh-Prozess, zwischen 23:00 und 01:30 nicht verlangt"; schleife="Schleife nicht verlangt"
  else pr nein Schleife "kein lauf.sh-Prozess"; fi
  # Leitstand hat geschrieben: status.json nicht älter als 15 Minuten (Takt 5 Minuten)
  local st=$DIR/leitstand/status.json
  if [[ -f $st ]] && (( $(jetzt) - $(stat -f %m $st) < 900 )); then pr ok Leitstand "status.json vor $(( ($(jetzt) - $(stat -f %m $st)) / 60 )) Min. geschrieben"
  else pr nein Leitstand "status.json fehlt oder älter als 15 Min."; fi
  tailscale_laeuft && pr ok Tailscale "verbunden" || pr nein Tailscale "nicht verbunden"
  pgrep -f -- '/Applications/Claude\.app/Contents/MacOS/' >/dev/null && pr ok Claude-App "offen" || pr nein Claude-App "nicht offen (GitHub-Antworten)"
  # macOS-Version gleich wie vorher (nur, wenn die Vorher-Liste zu diesem Neustart gehört: höchstens 3 Stunden vor dem Start)
  local ep=$(sed -n 's/^Vorher .*Epoche \([0-9]*\).*/\1/p' $VORHER 2>/dev/null | head -1)
  if [[ -n $ep ]] && (( ep < boot && boot - ep < 10800 )); then
    erwartet=$(sed -n 's/^macOS: //p' $VORHER | head -1)
    [[ $erwartet == $(os_version) ]] && pr ok macOS "gleich wie vorher ($erwartet)" || pr nein macOS "vorher $erwartet, jetzt $(os_version)"
    # Speicherwerte neben die Vorher-Liste (die Messung aus Abschnitt 1.2); in der Probe nicht schreiben
    if [[ -z $PROBE ]]; then
      { print; print "Nachher $(TZ=Europe/Vienna date -r $(jetzt) '+%F %H:%M') Wiener Zeit, $(( up / 60 )) Min. nach dem Start"
        print "macOS: $(os_version)"; print "Speicher (vm_stat):"; vm_stat | sed 's/^/  /'
        print "Auslagerung: $(sysctl -n vm.swapusage)" } >> $VORHER
    fi
  else
    pr ok macOS "keine passende Vorher-Liste (Neustart von Hand?), Vergleich entfällt"
  fi
  [[ -n $PROBE ]] && { print "Nachher: ${#FEHLT} Prüfung(en) ohne Erfolg"; return 0 }
  if (( $#FEHLT )); then
    text="${(j:; :)FEHLT}"
    log "NACHHER FEHLT $text"
    HALO_NEON_SITZUNG=neon an_neon "[wochen-neustart] Nach dem Neustart fehlt: ${text[1,600]}. Protokoll ~/halo-nacht/wochen-neustart.log, Liste $VORHER." wochen-neustart >/dev/null 2>&1
    HALO_NEON_SITZUNG=director info_an_director "[wochen-neustart] Nach dem Neustart fehlt: ${text[1,600]}. neon ist benachrichtigt." wochen-neustart >/dev/null 2>&1
  else
    log "NACHHER ALLES DA (7 Sitzungen, 2 Runner, $schleife, Leitstand, Tailscale, Claude-App, macOS $(os_version))"
  fi
}

if [[ -n $PROBE ]]; then
  print "== Probe: Vorbedingungen =="; versuch
  print "== Probe: Nachher-Teil =="; nachher
elif [[ -n $NACHHER ]]; then
  nachher
else
  versuch
fi
exit 0
