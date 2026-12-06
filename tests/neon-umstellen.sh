#!/bin/zsh
# Stellt den Dienst der Sitzung neon (LaunchAgent at.halo-spaces.remote-control,
# Skript ~/.config/halo-spaces/remote-control.sh) auf die Startart tmux um
# (HALO_RC_ART=tmux, wie neon-board, designer, director, orga, inspector und
# github-comm; docs/sitzungen-leeren.md „Einschaltplan“ Schritt 4: neon zuletzt,
# nur nach /bereit mit „Frei für /clear“, neon kann sich nicht selbst umstellen).
#   tests/neon-umstellen.sh --trocken           zeigt Vorprüfung, Diff und launchctl-Befehle, ändert nichts
#   tests/neon-umstellen.sh --jetzt             Sicherung, Änderung, Dienst neu laden
#   tests/neon-umstellen.sh --zurueck --trocken zeigt die Rücknahme
#   tests/neon-umstellen.sh --zurueck --jetzt   gesicherte alte Dienst-Datei zurück, Dienst neu laden
# Ohne --jetzt endet jeder echte Lauf nach der Vorprüfung mit der Anleitung: das
# Neuladen beendet die laufende Sitzung neon, auch wenn das Skript aus ihr läuft.
# Abbruch, wenn neon offene Aufträge hat (tests/neon-stand.sh), die CI auf neon
# läuft (Runner.Worker), die Tagesroutine läuft (tagesroutine.lock) oder es
# zwischen 01:20 und 09:00 Wiener Zeit ist (Nachtlauf, Push-Sperre).
# Rückweg immer (Maintainer 6.12.2026, ENTSCHEIDUNGEN.md S14): --zurueck --jetzt läuft
# ohne diese Vorprüfung und nennt ihre Gründe nur als Hinweis; für --jetzt (Umstellung)
# und jedes --trocken gilt sie weiter.
# Test: zsh tests/neon_umstellen_test.zsh (Ersatz für launchctl, HALO_NU_PLIST, HALO_NU_SICHERUNG).
emulate -L zsh
setopt pipe_fail

SKRIPT_DIR=${0:A:h}
LABEL=at.halo-spaces.remote-control
PLIST=${HALO_NU_PLIST:-$HOME/Library/LaunchAgents/$LABEL.plist}
DOM=gui/$(id -u)
SICH_BASIS=${HALO_NU_SICHERUNG:-$HOME/halo-sicherung}
SICH=$SICH_BASIS/$(date +%F)-neon-umstellen
LOCK=$HOME/halo-nacht/tagesroutine.lock
LOG=$HOME/Library/Logs/halo-remote-control.log

TROCKEN=0 JETZT=0 ZURUECK=0
for a in $@; do
  case $a in
    --trocken) TROCKEN=1 ;;
    --jetzt)   JETZT=1 ;;
    --zurueck) ZURUECK=1 ;;
    *) sed -n '/^#   tests/s/^#   //p' $0; exit 2 ;;
  esac
done
(( TROCKEN && JETZT )) && { print -u2 "--trocken und --jetzt schließen sich aus"; exit 2 }

[[ -f $PLIST ]] || { print -u2 "FEHLER: Dienst-Datei $PLIST fehlt"; exit 1 }
art() { plutil -extract EnvironmentVariables.HALO_RC_ART raw -o - $1 2>/dev/null }

# ---------------------------------------------------------------- Vorprüfung
GRUENDE=()
stand=$(zsh $SKRIPT_DIR/neon-stand.sh zeige 2>&1)
[[ $stand == "keine offenen Aufträge" ]] ||
  GRUENDE+=("neon hat offene Aufträge (tests/neon-stand.sh zeige):"$'\n'"$stand")
if pgrep -f 'actions-runner/bin[^/ ]*/Runner\.Worker' >/dev/null; then
  GRUENDE+=("die CI läuft auf neon (Runner.Worker); nach dem Lauf erneut versuchen")
fi
if [[ -e $LOCK ]] && kill -0 $(<$LOCK) 2>/dev/null; then
  GRUENDE+=("die Tagesroutine läuft (PID $(<$LOCK) in $LOCK)")
fi
hm=$(TZ=Europe/Vienna date +%H%M)
if (( 10#$hm >= 120 && 10#$hm < 900 )); then
  GRUENDE+=("es ist $(TZ=Europe/Vienna date +%H:%M) Wiener Zeit; zwischen 01:20 und 09:00 wird nicht umgestellt (Nachtlauf, Push-Sperre)")
fi

# Läuft das Skript aus der Sitzung neon selbst? (Vorfahre ist der Prozess des Dienstes)
DIENST_PID=$(launchctl print $DOM/$LABEL 2>/dev/null | awk '$1 == "pid" && $2 == "=" { print $3; exit }')
EIGENE=nein
if [[ -n $DIENST_PID ]]; then
  p=$$
  while [[ -n $p && $p != 0 && $p != 1 ]]; do
    [[ $p == $DIENST_PID ]] && { EIGENE=ja; break }
    p=$(ps -o ppid= -p $p 2>/dev/null | tr -d ' ')
  done
fi

# ---------------------------------------------------------------- Ziel bestimmen
TMP=$(mktemp -d "${TMPDIR:-/tmp}/neon-umstellen.XXXXXX")
trap 'rm -rf $TMP' EXIT
NEU=$TMP/$LABEL.plist
if (( ZURUECK )); then
  ALT=$(print -l $SICH_BASIS/*-neon-umstellen/$LABEL.plist(Nom[1]) 2>/dev/null)
  [[ -n $ALT ]] || { print -u2 "FEHLER: keine Sicherung unter $SICH_BASIS/*-neon-umstellen/"; exit 1 }
  cp $ALT $NEU
  WAS="Rücknahme: gesicherte Dienst-Datei $ALT zurück nach $PLIST"
else
  if [[ $(art $PLIST) == tmux ]]; then
    print "neon läuft schon in der Startart tmux ($PLIST enthält HALO_RC_ART=tmux), nichts zu tun"
    exit 0
  fi
  # eine Zeile direkt nach <dict> von EnvironmentVariables einfügen (kleiner Diff); sonst plutil
  awk '{ print } /<key>EnvironmentVariables<\/key>/ { ev = 1; next }
       ev && /<dict>/ { print "    <key>HALO_RC_ART</key><string>tmux</string>"; ev = 0 }' $PLIST > $NEU
  if [[ $(art $NEU) != tmux ]] || ! plutil -lint -s $NEU; then
    cp $PLIST $NEU
    plutil -extract EnvironmentVariables raw -o - $NEU >/dev/null 2>&1 || plutil -insert EnvironmentVariables -dictionary $NEU
    plutil -replace EnvironmentVariables.HALO_RC_ART -string tmux $NEU
  fi
  WAS="Umstellung: HALO_RC_ART=tmux in $PLIST (Sicherung nach $SICH/)"
fi
plutil -lint -s $NEU || { print -u2 "FEHLER: neue Dienst-Datei ungültig"; exit 1 }
(( ZURUECK )) || [[ $(art $NEU) == tmux ]] || { print -u2 "FEHLER: HALO_RC_ART=tmux nicht gesetzt"; exit 1 }
ZU=; (( ZURUECK )) && ZU="--zurueck "

BEFEHLE=(
  "launchctl bootout $DOM/$LABEL"
  "launchctl bootstrap $DOM $PLIST"
)

anleitung() {
  cat <<EOF
Danach:
  - Protokoll $LOG zeigt „Start: … in tmux halo-neon“; tmux -L halo-neon ls zeigt die Sitzung.
  - In der App erscheint eine neue Unterhaltung „neon“ (in tmux); der Maintainer sieht sie an und
    archiviert die alte (das darf nur er). Erscheint ein Dialog: tmux -L halo-neon attach.
  - Prüfung aus einer anderen Sitzung: ListAgents zeigt genau einen Eintrag „neon“; dann
    SendMessage an „neon“ und Antwort abwarten; Modell mit get_session prüfen.
  - Ist der Dienst danach nicht geladen (launchctl print $DOM/$LABEL scheitert):
    launchctl bootstrap $DOM $PLIST
EOF
}

# ---------------------------------------------------------------- Bericht
print "== neon-umstellen $ZU$( (( TROCKEN )) && print '(TROCKEN, ändert nichts)')"
print "Dienst:   $DOM/$LABEL (PID ${DIENST_PID:-keiner})"
print "Datei:    $PLIST"
print "Startart: jetzt ${$(art $PLIST):-server}, danach ${$(art $NEU):-server}"
print "Aufruf aus neons eigener Sitzung: $EIGENE"
print "Vorhaben: $WAS"
print -r -- "-- Diff"
diff -u --label "$PLIST (jetzt)" --label "$PLIST (danach)" $PLIST $NEU
print -r -- "-- launchctl, in dieser Reihenfolge (nur dieser Dienst)"
print -l "  "${^BEFEHLE}
print -r -- "-- Vorprüfung"
# Rückweg immer: --zurueck --jetzt übergeht die Vorprüfung (Gründe nur als Hinweis)
RUECKWEG=0; (( ZURUECK && JETZT )) && RUECKWEG=1
if (( ${#GRUENDE} && RUECKWEG )); then
  for g in $GRUENDE; do print "  HINWEIS: $g"; done
  print "  Rückweg immer: Vorprüfung übergangen (ENTSCHEIDUNGEN.md S14)"
elif (( ${#GRUENDE} )); then
  for g in $GRUENDE; do print "  ABBRUCH: $g"; done
else
  print "  OK: keine offenen Aufträge, keine CI, keine Tagesroutine, Zeit $(TZ=Europe/Vienna date +%H:%M) Wiener Zeit"
fi

if (( TROCKEN )); then
  print -r -- "-- TROCKEN: nichts geändert"
  (( ${#GRUENDE} )) && exit 3
  exit 0
fi
if (( ${#GRUENDE} && ! RUECKWEG )); then
  print -u2 "ABGEBROCHEN: Vorprüfung nicht bestanden, nichts geändert"
  exit 3
fi
if (( ! JETZT )); then
  cat <<EOF
ABGEBROCHEN ohne --jetzt, nichts geändert: das Neuladen beendet die laufende Sitzung neon
(auch diese, wenn das Skript aus neon läuft; eigene Sitzung: $EIGENE). Erst nach /bereit mit
„Frei für /clear“ und wenn der Maintainer nicht mit neon arbeitet:
  tests/neon-umstellen.sh $ZU--jetzt
EOF
  anleitung
  exit 4
fi

# ---------------------------------------------------------------- echter Lauf
if (( ! ZURUECK )); then
  mkdir -p $SICH
  if [[ -e $SICH/$LABEL.plist ]]; then
    print "Sicherung $SICH/$LABEL.plist besteht schon, bleibt unverändert"
  else
    cp -p $PLIST $SICH/$LABEL.plist || { print -u2 "FEHLER: Sicherung gescheitert, nichts geändert"; exit 1 }
    print "Sicherung: $SICH/$LABEL.plist"
  fi
fi
cp $NEU $PLIST || { print -u2 "FEHLER: $PLIST nicht geschrieben"; exit 1 }
print "Dienst-Datei geschrieben: $PLIST"
anleitung
# Neu laden losgelöst (eigene Prozessgruppe, ohne Terminal): bootout beendet die Sitzung neon
# und damit diesen Aufruf, wenn er aus ihr kommt; bootstrap muss trotzdem folgen.
NLOG=$SICH_BASIS/neon-umstellen.log
mkdir -p $SICH_BASIS
print "Neu laden läuft losgelöst in 3 s, Protokoll $NLOG"
python3 -c 'import os, sys; os.setsid(); os.execvp(sys.argv[1], sys.argv[1:])' \
  /bin/zsh -c "sleep 3; print \"\$(date '+%F %T') ${BEFEHLE[1]}\"; ${BEFEHLE[1]}; sleep 2
               print \"\$(date '+%F %T') ${BEFEHLE[2]}\"; ${BEFEHLE[2]} && print OK || print FEHLER bootstrap" \
  </dev/null >>$NLOG 2>&1 &!
exit 0
