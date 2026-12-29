#!/bin/zsh
# NOCH NICHT EINGESCHALTET: Einschaltplan in docs/sitzungen-leeren.md (Klasse C,
# zuerst zwei bis drei Tage Trockenlauf, Maintainer 7.12.2026). Ohne --scharf ändert das Skript nichts.
# Leert die dauerhaften Sitzungen auf neon täglich ohne Handeln des Maintainers
# (Wunsch des Maintainers vom 20.11.2026, Wortlaut: „ich brauche eine lösung für
# clear welche automatisch und ohne mein handeln funktioniert“; vorgezogen am
# 30.11.2026: „Bitte fable den task mit dem automatischen clear für jede session
# so bald wie möglich zu erledigen und einzubauen“). Die Regeln unten sind die
# Deutung des Agenten, übernommen aus tests/neon-neustart.sh.
#   sitzungen-leeren.sh [--scharf | --probe <Name>] [<Repo-Ordner>]
# Weg (Befund 30.11.2026, docs/sitzungen-leeren.md): Eine Sitzung lässt sich nur
# leeren, wenn sie als interaktive Sitzung in tmux läuft (Startart
# HALO_RC_ART=tmux in tests/mac-remote-control.sh). Dann tippt dieses Skript
# /clear in ihr tmux-Fenster. Geleert ist belegt, wenn die Kennung des Gesprächs
# in ~/.claude/sessions/<pid>.json danach eine andere ist. Die Unterhaltung in
# der App bleibt dieselbe, der Name bleibt, nichts wird neu gestartet. Sitzungen
# der alten Startart (Server) werden scharf übersprungen; der Trockenlauf bewertet
# sie mit allen Bedingungen und vermerkt die Startart in der Zeile.
# Läuft alle 30 Minuten (LaunchAgent at.halo-spaces.sitzungen-leeren, Vorlage
# tests/at.halo-spaces.sitzungen-leeren.plist) und entscheidet je Sitzung selbst.
#
# Fenster für ALLE Sitzungen: täglich 00:00 bis 01:15 (Wiener Zeit; Maintainer 12.12.2026 auf „Deine 00:00-Regel gilt für
# alle Sitzungen … ohne Probenächte, gleich scharf?“: „ja“, ENTSCHEIDUNGEN.md). Zweites Fenster (Maintainer 15.12.2026,
# Wortlaut: „Wurde eine Sitzung im Fenster 00:00 bis 01:15 nicht geleert, versucht das Skript es direkt nach dem Ende des
# Nachtlaufs erneut, dann alle 30 Minuten bis spätestens 09:00. Alle Sicherungen bleiben, mit einer Ausnahme: ‚Warten auf
# die CI‘ hält nur noch die Sitzung auf, die selbst wartet, nicht alle. Gelingt das Leeren bis 09:00 nicht, kommt eine
# Zeile mit Grund in den Morgenbrief.“; ersetzt seinen Satz vom 12.12. „andere Uhrzeiten gibt es nicht“): Ist eine Sitzung
# bis 01:15 nicht geleert, wartet das Skript bis zum Ende des Nachtlaufs (Bericht des Tages da, lauf.lock tot; dazwischen
# kein Versuch) und versucht es dann mit jedem Lauf (alle 30 Minuten) erneut, nur für heute noch nicht geleerte Sitzungen,
# bis 09:00 (ab 09:00 Fenster zu). Nur „geleert“ zählt als erledigt, die Marke „ausgelassen“ (erst ab 09:00) sperrt vorher
# nichts. Gelingt es bis 09:00 nicht, steht einmal „übersprungen <Name> <Grund> (Fenster zu)“ im Protokoll und eine Zeile
# in ~/halo-nacht/sitzungen-leeren-morgen.txt, die tests/morgenbrief.sh liest (kein Push, kein Eintrag in uebersprungen.log;
# „wenn einmal leeren ausfällt ist es kein problem“). Entfallen sind: letzte Antwort älter als 12 h, Mac mini belegt
# (CI-Lauf, Testläufe), Zusatzbedingungen am Samstag und Sonntag, die alten Fenster am Vormittag.
# Sicherungen je Sitzung (in dieser Reihenfolge, Fable 1.12.2026 B2–B6 und Bedingungen 1–11; jede nicht erfüllte heißt
# überspringen, nächster Versuch in 30 Minuten, bis das Fenster zu ist):
# - keine Testmarke ohne Veröffentlichung; Notfall-Stopp (auch im Volldampf wird geleert: Maintainer-Anordnung 29.12.2026
#   „P4“, Wochenplan Entscheidung 9a; vorher „nicht im Volldampf“)
#   (Pause „alle“) hält alles an;
# - neon nur, wenn der SessionStart-Hook im Checkout steht (sonst kämen die
#   offenen Aufträge nicht zurück);
# - nicht mitten in einer Runde: Status „idle“, seit HALO_LEEREN_RUHE Sekunden
#   (Standard 1200) keine Statusänderung und kein Eintrag im Verlauf oder bei
#   einem Unteragenten, kein laufender Befehl im ganzen Prozessbaum der Sitzung;
# - keine abgekoppelte Arbeit (Hintergrundläufe über kurz.sh; Warten auf die CI über ci-warten.sh hält nur die Sitzung auf,
#   in deren Prozessbaum es läuft, nicht zuzuordnen = hält alle auf);
# - keine ungespeicherten Änderungen im Arbeitsordner der Sitzung;
# - kein Board-Eintrag der Sitzung in Arbeit (in-arbeit.tsv);
# - kein heute offener Termin der Sitzung vor 06:00 Wiener Zeit (termine.txt; spätere Termine halten nicht auf, sie
#   stehen in termine.txt/offen.md und gehen nicht verloren; Maintainer 14.12.2026);
# - neon, director, designer: 60 Minuten nach der letzten Nachricht des Maintainers;
# - Fragen an den Maintainer in Antworten werden vor dem Leeren nach ~/halo-nacht/<Name>-offene-fragen.md gesichert
#   (fragen_sichern, Sichern gescheitert = nicht leeren);
# - keine frisch (unter 24 h) angenommenen Aufträge ohne Stand (neon-stand.md,
#   board-stand.md); die Merkliste der übrigen Sitzungen (offen.md, stand.md, github-komm-stand.md,
#   Gedächtnis-Datei) hält das Leeren nicht mehr auf, die Dateien überleben /clear (Maintainer 16.12.2026 „ja“);
# - höchstens einmal je Tag und Sitzung (Marke ~/halo-nacht/leeren-<Name>.heute);
# - Pause über ~/halo-nacht/pausen.txt (Routine „sitzungen-leeren“) und je Sitzung
#   über ~/halo-nacht/sitzungen-leeren-pausen.txt (nach einem Fehler).
# Nach dem Leeren: Kennung gewechselt und Starttext angekommen (Zeile des Hooks in
# hook-start.log unter 8000 Bytes, ohne Hook CLAUDE.md im Ordner); alte und neue
# Kennung in sitzungen-leeren-gespraeche.tsv. Die Abfrage beim Server (Bedingung 9:
# status_bucket, needs_action) ist nicht gebaut; „unread“ zählt nicht (B7).
# Grund je Lauf: ~/halo-nacht/sitzungen-leeren-gruende.log, je Lauf und Sitzung eine Zeile
# (geleert / würde leeren / übersprungen / FEHLER, mit Grund).
# Protokoll ~/halo-nacht/sitzungen-leeren.log, je Tag und Sitzung eine Zeile
# „geleert <Name> …“ oder „übersprungen <Name> <Grund>“ (Trockenlauf: davor
# „TROCKEN“, eigene Marke, nichts in uebersprungen.log). Kein iPhone-Push und
# nichts in handeln.log (Maintainer 2.12.2026 zum Plan von orga: Fehler beim Leeren
# nur an neon, nicht aufs iPhone): ein gescheitertes Leeren steht als „FEHLER
# <Name> …“ im Protokoll, pausiert diese eine Sitzung für 7 Tage
# (~/halo-nacht/sitzungen-leeren-pausen.txt, Form wie pausen.txt, Routine = Name
# der Sitzung; Zeile löschen hebt die Pause auf) und geht per an_neon an neon
# (scheitert die Zustellung, legt an_neon die Meldung als offenen Auftrag in
# neon-stand.md ab).
# Übergabe nach dem Leeren: neon, neon-board, designer und comms bekommen Rolle
# und offene Aufträge über den SessionStart-Hook (tests/neon-hook.sh, läuft auch
# bei /clear); director, orga und inspector lesen CLAUDE.md ihres Ordners (Rolle,
# Stellenkarte, Gedächtnis-Datei, offen.md), das Claude nach /clear neu lädt.
emulate -L zsh

SCHARF= PROBE=
[[ $1 == --scharf ]] && { SCHARF=1; shift }
# Probe von Hand (Board O6i1o): --probe <Name> leert scharf nur diese eine Sitzung, mit allen Sicherungen und ohne das
# Fenster zu umgehen (außerhalb steht nur der Grund im Protokoll), aber mit eigener Marke leeren-<Name>.probe: die
# Tagesmarke leeren-<Name>.heute und der Vermerk für den Morgenbrief bleiben unberührt.
[[ $1 == --probe && -n $2 ]] && { SCHARF=1 PROBE=$2; shift 2 }
REPO=${1:-$HOME/halo-spaces}
path=(~/.local/bin /opt/homebrew/bin /usr/local/bin $path)
DIR=${HALO_NACHT_DIR:-$HOME/halo-nacht}
BERICHTE=${HALO_BERICHTE_DIR:-$HOME/halo-berichte}
AUFGABEN=${HALO_NEON_STAND:-$HOME/halo-aufgaben}
CLAUDE_DIR=${HALO_CLAUDE_DIR:-$HOME/.claude}
TMUX_BIN=${HALO_TMUX:-tmux}
SITZUNGEN=(${=HALO_LEEREN_SITZUNGEN:-neon-board designer director orga comms inspector neon})
[[ -n $PROBE ]] && SITZUNGEN=($PROBE)
RUHE=${HALO_LEEREN_RUHE:-1200}
AGENT_ALTER=${HALO_LEEREN_AGENT_ALTER:-1800}   # Board-Halter zählt nur mit Unteragent-Eintrag jünger als das (s)
MAINTAINER_RUHE=${HALO_LEEREN_MAINTAINER_RUHE:-3600}   # neon, director, designer: Ruhe nach seiner Nachricht (s)
STAND_ALTER=${HALO_LEEREN_STAND_ALTER:-86400}
GRENZE=${HALO_LEEREN_GRENZE:-8000}   # Starttext höchstens so groß (Freigabe des Maintainers 1.12.2026 08:45, unter 8 KB)
HOOK_LOG=${HALO_HOOK_START_LOG:-$DIR/hook-start.log}   # Startzeilen von tests/neon-hook.sh   # „Stand: angenommen“ hält nur so lange auf (Sekunden)
LOG=$DIR/sitzungen-leeren.log
GRUENDE=$DIR/sitzungen-leeren-gruende.log   # je Lauf und Sitzung eine Zeile mit Grund (director 7.12.2026)
PAUSEN_SITZUNG=$DIR/sitzungen-leeren-pausen.txt   # Pause je Sitzung nach einem Fehler
FRAGEN_DIR=${HALO_OFFENE_FRAGEN_DIR:-$DIR}   # <Name>-offene-fragen.md (Sichern vor dem Leeren; tests/neon-hook.sh lädt sie)
SKRIPT_HIER=${0:A:h}
mkdir -p $DIR
source ${0:A:h}/lauf-hilfen.zsh      # zeit, log, pause_aktiv
source ${0:A:h}/vorpruefung.zsh      # uebersprungen

# Zeitpunkt (für Probedaten überschreibbar: HALO_LEEREN_ZEIT="2026-11-07 09:30 6")
jetzt() {
  [[ -n $HALO_LEEREN_ZEIT ]] && { print -r -- $HALO_LEEREN_ZEIT; return }
  date '+%F %H:%M %u'
}

# lebende Sitzung <Name>: Ausgabe „<pid> <Kennung> <Status> <Sekunden seit Statusänderung> <Ordner> <Startart>“
# (Startart tmux oder server; läuft beides, gilt die in tmux); Rückgabe 1 = nicht gefunden
sitzung_info() {
  python3 -I - $CLAUDE_DIR/sessions $1 <<'PY'
import glob, json, os, sys, time
server = None
for f in sorted(glob.glob(os.path.join(sys.argv[1], "*.json"))):
    try:
        d = json.load(open(f)); os.kill(int(d["pid"]), 0)
    except Exception:
        continue
    if d.get("name") != sys.argv[2]:
        continue
    alt = int(time.time() - float(d.get("statusUpdatedAt") or d.get("updatedAt") or 0) / 1000)
    z = [d["pid"], d.get("sessionId") or "?", d.get("status") or "unbekannt", alt, d.get("cwd") or "?"]
    if d.get("tmux"):
        print(*z, "tmux"); sys.exit(0)
    server = server or z
if server:
    print(*server, "server"); sys.exit(0)
sys.exit(1)
PY
}

# laufende Befehle der Sitzung (Nachkommen in jeder Tiefe mit Shell-Abbild von Claude, Fable 1.12.2026 B6: vorher nur
# direkte Kinder); Rückgabe 0 = es läuft einer. Abgekoppelte Läufe (Elternprozess launchd) sieht erst abgekoppelt_grund.
befehl_laeuft() {
  [[ -n $HALO_LEEREN_OHNE_PS ]] && return 1
  ps -axo pid=,ppid=,args= | awk -v p=$1 '
    { pid[NR] = $1; pp[NR] = $2; a = $0; sub(/^ *[0-9]+ +[0-9]+ /, "", a); arg[NR] = a }
    END {
      baum[p] = 1
      do { neu = 0; for (i = 1; i <= NR; i++) if (!(pid[i] in baum) && (pp[i] in baum)) { baum[pid[i]] = 1; neu = 1 } } while (neu)
      for (i = 1; i <= NR; i++) if (pid[i] != p && (pid[i] in baum) && arg[i] ~ /shell-snapshots/) exit 0
      exit 1
    }'
}

# Schalter (Fable 1.12.2026 Bedingung 2; Volldampf zählt seit 29.12.2026 nicht mehr, Entscheidung 9a): nicht, solange eine Testmarke von release.sh ohne
# Veröffentlichung liegt (dist/release-<Version>.ok jünger als 24 h, Tag v<Version> fehlt im Checkout: zwischen release.sh
# und publish.sh). Ein Notfall-Stopp pausiert „alle“ und damit auch diese Routine (pause_aktiv im Hauptlauf); ein
# laufendes release.sh/publish.sh meldet belegt. Leer = frei.
schalter_grund() {
  local m v
  for m in $REPO/dist/release-*.ok(N.mh-24); do
    v=${${m:t:r}#release-}
    git -C $REPO rev-parse -q --verify refs/tags/v$v >/dev/null 2>&1 ||
      { print "Testmarke ${m:t} ohne Veröffentlichung (zwischen release.sh und publish.sh)"; return }
  done
}

# Besitzer der laufenden ci-warten.sh-Prozesse: je Prozess die pid der Sitzung, in deren Prozessbaum er läuft (nächster
# Vorfahre, der eine lebende Sitzung aus ~/.claude/sessions ist), sonst „-“ (nicht zuzuordnen, z. B. von launchd gestartet).
# Keine Ausgabe = es wartet keiner. Zum Proben: HALO_LEEREN_CI_BESITZER (Liste, leer = keiner).
ci_warten_besitzer() {
  [[ -n ${HALO_LEEREN_CI_BESITZER+x} ]] && { print -r -- ${=HALO_LEEREN_CI_BESITZER}; return }
  python3 -I - $CLAUDE_DIR/sessions <<'PY'
import glob, json, os, re, subprocess, sys
sess = set()
for f in glob.glob(os.path.join(sys.argv[1], "*.json")):
    try: sess.add(int(json.load(open(f))["pid"]))
    except Exception: pass
try:
    aus = subprocess.run(["ps", "-axo", "pid=,ppid=,args="], capture_output=True, text=True).stdout
except Exception:
    print("-"); sys.exit(0)        # nicht lesbar: nicht zuzuordnen (hält alle auf)
eltern, args = {}, {}
for z in aus.splitlines():
    m = re.match(r"\s*(\d+)\s+(\d+)\s+(.*)", z)
    if m: eltern[int(m[1])] = int(m[2]); args[int(m[1])] = m[3]
muster = re.compile(r"^((\S*/)?(z|ba)?sh )?(\S*/)?ci-warten\.sh( |$)")
for pid, a in args.items():
    if not muster.match(a): continue
    p, besitzer = eltern.get(pid), "-"
    for _ in range(64):
        if p is None or p <= 1: break
        if p in sess: besitzer = str(p); break
        p = eltern.get(p)
    print(besitzer)
PY
}

# Arbeit, die abgekoppelt von jeder Sitzung läuft: Hintergrundläufe über tests/kurz.sh und Warten auf die CI
# (ci-warten.sh; seit 15.12.2026 hält es nur die Sitzung auf, die selbst wartet: abgekoppelt_grund <pid der Sitzung>;
# ohne pid oder nicht zuzuordnen hält es alle auf). „Mac mini belegt“ (CI-Lauf auf dem Runner, Testläufe, VM) hält das Leeren seit 12.12.2026 nicht mehr auf
# (Maintainer, Fenster 00:00 bis 01:15 für alle). Leer = frei. Zum Proben: HALO_LEEREN_BELEGT (1 = frei, sonst Grund).
abgekoppelt_grund() {   # <pid der Sitzung>
  local b
  if [[ -n ${HALO_LEEREN_BELEGT+x} ]]; then [[ $HALO_LEEREN_BELEGT == 1 ]] || print -r -- $HALO_LEEREN_BELEGT; return; fi
  pgrep -f '(^|/)kurz\.sh( |$)|tests/kurz\.sh ' >/dev/null && { print "Hintergrundlauf über kurz.sh"; return }
  b=(${=$(ci_warten_besitzer)})
  (( $#b )) && [[ -z $1 || ${b[(Ie)-]} -gt 0 || ${b[(Ie)$1]} -gt 0 ]] && { print "Warten auf die CI (ci-warten.sh)"; return }
}

# Alter in Sekunden des jüngsten Eintrags mit Zeitstempel (UTC, Feld "timestamp") in den genannten Verlaufsdateien; ohne
# solche Zeile 999999. Zum Proben: HALO_LEEREN_JETZT_S (Unix-Sekunden).
jsonl_alter() {   # <Datei>...
  python3 -I -c '
import sys, os, re, time, datetime as dt
jetzt = float(os.environ.get("HALO_LEEREN_JETZT_S") or time.time())
neu = None
muster = re.compile(r"\"timestamp\":\s*\"([^\"]+)\"")
for datei in sys.argv[1:]:
    try:
        with open(datei, "rb") as f:
            f.seek(0, 2); n = f.tell(); f.seek(max(0, n - 400000))
            zeilen = f.read().decode("utf-8", "replace").splitlines()
    except OSError:
        continue
    for z in reversed(zeilen):
        m = muster.search(z)
        if not m: continue
        try: t = dt.datetime.fromisoformat(m[1].replace("Z", "+00:00")).timestamp()
        except ValueError: continue
        neu = t if neu is None else max(neu, t)
        break
print(int(jetzt - neu) if neu is not None else 999999)
' "$@"
}

# Grund, warum die Sitzung nicht ruhig ist (leer = ruhig): ruhe_grund <pid> <Kennung> <Status> <Sekunden> <Ordner>
ruhe_grund() {
  local pid=$1 sid=$2 zustand=$3 alt=$4 proj=$CLAUDE_DIR/projects/${5//[\/.]/-} frisch
  [[ $zustand == idle ]] || { print "arbeitet gerade (Status $zustand)"; return }
  (( alt >= RUHE )) || { print "erst seit $((alt / 60)) min ruhig (verlangt $((RUHE / 60)))"; return }
  # nach dem jüngsten Eintrag MIT Zeitstempel, nicht nach der Dateizeit (Maintainer 16.12.2026 „ja“ über director: Zeilen ohne
  # Zeit wie artifact-autoreact-ledger und file-history-snapshot hielten neon trotz idle seit 23:38 bis 01:06 auf)
  frisch=($proj/$sid.jsonl(N.ms-$RUHE) $proj/$sid/**/*.jsonl(N.ms-$RUHE))
  (( $#frisch )) && (( $(jsonl_alter $frisch) < RUHE )) && { print "Verlauf oder Unteragent schrieb vor weniger als $((RUHE / 60)) min"; return }
  befehl_laeuft $pid && { print "ein Befehl der Sitzung läuft noch"; return }
}

# offene Aufträge ohne Stand-Notiz (leer = keine): stand_grund <Name>
stand_grund() {
  local datei nr
  case $1 in
    (neon) datei=$AUFGABEN/neon-stand.md ;;
    (neon-board) datei=$AUFGABEN/board-stand.md ;;
    (*) return ;;
  esac
  [[ -f $datei ]] || return
  # nur frisch angenommene Aufträge halten auf (Fable 1.12.2026, B2: 17 von 40 Aufträgen standen seit Tagen auf
  # „angenommen“ und hätten neon nie leeren lassen); ältere kommen über den Hook zurück und halten nicht auf
  # Aufträge „von zweig-waechter“ zählen nicht (Maintainer 18.12.2026 „ja“ über director): der Wächter schreibt täglich um
  # ~08:21 einen neuen, um 00:00 ist der jüngste immer jünger als 24 h und neon wurde nie geleert (Grundlog 17. und 18.12.)
  nr=$(grep -E '^- #[0-9]+ ' $datei | grep -v '| von zweig-waechter |' | grep 'Stand: angenommen$' | python3 -I -c '
import sys, re, datetime as dt
jetzt = dt.datetime.strptime(" ".join(sys.argv[1:3]), "%Y-%m-%d %H:%M")
alter = int(sys.argv[3])
for z in sys.stdin:
    m = re.match(r"- (#\d+) \| (\d\d)\.(\d\d)\. (\d\d):(\d\d) ", z)
    if not m:
        print(z.split()[1]); continue          # Datum nicht lesbar: hält auf (sichere Richtung)
    t = dt.datetime(jetzt.year, int(m[3]), int(m[2]), int(m[4]), int(m[5]))
    if t > jetzt + dt.timedelta(days=1):
        t = t.replace(year=t.year - 1)         # Dezember im Januar gelesen
    if (jetzt - t).total_seconds() < alter:
        print(m[1])
' ${=JETZT[1,2]} $STAND_ALTER 2>/dev/null | tr '\n' ' ')
  [[ -n $nr ]] && print "offener Auftrag in ${datei:t} ohne Stand-Notiz, jünger als $((STAND_ALTER / 3600)) h: ${nr% }"
}

# ungespeicherte Änderungen im Arbeitsordner der Sitzung (Fable 1.12.2026 Bedingung 4, gleiche Prüfung wie /bereit);
# Ordner ohne git zählen als frei. Leer = frei.
ordner_grund() {   # <Ordner>
  [[ -d $1 ]] || return
  [[ -n $(git -C $1 status --porcelain --untracked-files=no 2>/dev/null) ]] && print -r -- "ungespeicherte Änderungen in ${1/#$HOME/~}"
}

# Board-Eintrag in Arbeit (Fable 1.12.2026 Bedingung 5): hält die Sitzung laut in-arbeit.tsv (board.sh, Prozesskette in
# Spalte 4) einen Eintrag „In Progress“, wird sie nicht geleert. Strenger als die Empfehlung (dort: leeren, wenn der
# Eintrag eine Notiz mit Hash oder Stand hat): Die Notizen stehen nur im Board, und das liest dieses Skript nicht.
board_grund() {   # <pid> <Kennung> <Projektordner>
  local datei=${HALO_IN_ARBEIT:-$HOME/halo-nacht/in-arbeit.tsv} g
  [[ -s $datei ]] || return
  g=$(awk -F'\t' -v p=$1 '{ n = split($4, k, ","); for (i = 1; i <= n; i++) if (k[i] == p) { print "hält Board-Eintrag in Arbeit: " substr($3, 1, 60); exit } }' $datei)
  [[ -n $g ]] || return
  # Halter zählt nur, solange wirklich ein Unteragent läuft (Verlauf unter <Kennung>/ in den letzten AGENT_ALTER s), nicht
  # solange die Sitzung lebt (Maintainer 16.12.2026 „ja“ über director: RSn_4 seit 20:58 und HepK8 seit 20:17 hielten die
  # Sitzungen über Nacht auf, obwohl kein Agent lief)
  local agent=($3/$2/**/*.jsonl(N.ms-$AGENT_ALTER))
  (( $#agent )) && (( $(jsonl_alter $agent) < AGENT_ALTER )) && print -r -- $g
}

# offener Termin der Sitzung heute (Fable 1.12.2026 Bedingung 6; ~/halo-nacht/termine.txt, termine_offen aus
# lauf-hilfen.zsh): bis der Termin abgehakt ist, nicht leeren – aber nur bei Terminen vor 06:00 Wiener Zeit (Maintainer
# 14.12.2026; ab 06:00 bleibt der Termin in termine.txt/offen.md erhalten). Leer = frei.
termin_grund() {   # <Name> <Tag JJJJ-MM-TT>
  local z=$(date -j -f %F $2 +%z 2>/dev/null || date -d $2 +%z); z=${z[1,3]}:${z[4,5]}
  local morgen=$(date -j -v+1d -f %F $2 +%F 2>/dev/null || date -d "$2 + 1 day" +%F)
  termine_offen ${2}T00:00$z ${morgen}T00:00$z | awk -v n="$1" '{ w = $3; sub(/:$/, "", w) } w == n && $2 < "06:00" { print "offener Termin heute: " $0; exit }'
}

# Verlauf der Sitzung lesen: Ausgabe „<Sekunden seit der letzten Nachricht des Maintainers> <Sekunden seit der letzten
# Antwort> <1 = letzte Antwort enthält ein Fragezeichen>“, -1 = keine solche Zeile. Nachrichten des Maintainers tragen
# origin.kind „human“ (Nachrichten anderer Sitzungen „peer“, belegt im Verlauf von director 4.12.2026); Antwort = letzter
# Text des Assistenten außerhalb von Unteragenten. Zum Proben: HALO_LEEREN_JETZT_S (Unix-Sekunden).
verlauf_lesen() {   # <Verlaufsdatei>
  [[ -f $1 ]] || { print -- "-1 -1 0"; return }
  tail -n 3000 $1 | python3 -I -c '
import sys, json, os, time
from datetime import datetime
jetzt = float(os.environ.get("HALO_LEEREN_JETZT_S") or time.time())
mensch = antwort = None; frage = 0
def zeit(d):
    try: return datetime.fromisoformat(d["timestamp"].replace("Z", "+00:00")).timestamp()
    except (KeyError, ValueError): return None
for z in sys.stdin:
    try: d = json.loads(z)
    except ValueError: continue
    if d.get("isSidechain") or d.get("isMeta"): continue
    if d.get("type") == "user" and (d.get("origin") or {}).get("kind") == "human":
        mensch = zeit(d) or mensch
    elif d.get("type") == "assistant":
        c = (d.get("message") or {}).get("content")
        text = c if isinstance(c, str) else "".join(x.get("text", "") for x in c or [] if isinstance(x, dict) and x.get("type") == "text")
        if text.strip():
            antwort = zeit(d) or antwort; frage = 1 if "?" in text else 0
alt = lambda t: -1 if t is None else int(jetzt - t)
print(alt(mensch), alt(antwort), frage)
'
}

# Gespräch mit dem Maintainer (Fable 1.12.2026 Bedingung 8): neon, director und designer erst 60 Minuten nach seiner
# letzten Nachricht leeren (übrige Sitzungen: die allgemeine Ruhe). Leer = frei.
gespraech_grund() {   # <Name> <Verlauf: Ausgabe von verlauf_lesen>
  local v=(${=2})
  [[ $1 == (neon|director|designer) ]] || return
  (( v[1] >= 0 && v[1] < MAINTAINER_RUHE )) && print "letzte Nachricht des Maintainers vor $((v[1] / 60)) min (verlangt $((MAINTAINER_RUHE / 60)))"
}

# Offene Fragen sichern (director 7.12.2026, Maintainer „ja“): schreibt alle Antworten der Sitzung seit der letzten
# Nachricht des Maintainers, die ein Fragezeichen enthalten, wörtlich mit Zeitstempel in $FRAGEN_DIR/<Name>-offene-fragen.md
# (nur ergänzen, nichts löschen; ein Eintrag steht nie zweimal). Ohne Claude. Zweites Argument „pruefen“: nur prüfen, ob
# die Datei beschreibbar ist (Trockenlauf). Leer = geklappt, sonst der Grund (dann wird nicht geleert).
fragen_sichern() {   # <Name> <Verlaufsdatei> [pruefen]
  local datei=$FRAGEN_DIR/$1-offene-fragen.md
  if [[ $3 == pruefen ]]; then
    mkdir -p $FRAGEN_DIR 2>/dev/null
    if [[ -e $datei ]]; then [[ -w $datei ]] || print "Sichern der offenen Fragen nicht möglich: ${datei/#$HOME/~} nicht beschreibbar"
    else [[ -d $FRAGEN_DIR && -w $FRAGEN_DIR ]] || print "Sichern der offenen Fragen nicht möglich: ${FRAGEN_DIR/#$HOME/~} nicht beschreibbar"; fi
    return
  fi
  [[ -f $2 ]] || return
  local fehl alt
  mkdir -p $FRAGEN_DIR 2>/dev/null
  # Einträge älter als 14 Tage nur kennzeichnen (Protokoll), nie löschen; gestrichen wird von der Sitzung nach Antwort des Maintainers
  [[ -f $datei ]] && alt=$(python3 -I -c '
import sys, os, time
from datetime import datetime
jetzt = float(os.environ.get("HALO_LEEREN_JETZT_S") or time.time()); n = 0
for z in open(sys.argv[1], encoding="utf-8", errors="replace"):
    if z.startswith("## "):
        try: n += jetzt - datetime.fromisoformat(z[3:].split()[0].replace("Z", "+00:00")).timestamp() > 14 * 86400
        except ValueError: pass
print(n)' $datei 2>/dev/null) && (( alt > 0 )) &&
    log "Offene Fragen $1: $alt Einträge älter als 14 Tage, prüfen (${datei/#$HOME/~})"
  fehl=$(tail -n 3000 $2 | python3 -I -c '
import sys, json, os
from datetime import datetime
datei, jetzt = sys.argv[1], sys.argv[2]
seit = []   # Antworten seit der letzten Nachricht des Maintainers: (Zeitstempel, Text)
for z in sys.stdin:
    try: d = json.loads(z)
    except ValueError: continue
    if d.get("isSidechain") or d.get("isMeta"): continue
    if d.get("type") == "user" and (d.get("origin") or {}).get("kind") == "human":
        seit = []
    elif d.get("type") == "assistant":
        c = (d.get("message") or {}).get("content")
        text = c if isinstance(c, str) else "".join(x.get("text", "") for x in c or [] if isinstance(x, dict) and x.get("type") == "text")
        if text.strip() and "?" in text:
            seit.append((d.get("timestamp") or "ohne Zeitstempel", text.strip()))
if not seit: sys.exit(0)
try:
    vorhanden = open(datei, encoding="utf-8").read() if os.path.exists(datei) else ""
    neu = ""
    for ts, text in seit:
        kopf = "## %s " % ts
        if any(l.startswith(kopf) for l in vorhanden.splitlines()): continue
        neu += "%s(gesichert %s)\n%s\n\n" % (kopf, jetzt, text)
    if neu:
        with open(datei, "a", encoding="utf-8") as f: f.write(neu)
except OSError as e:
    print("Sichern der offenen Fragen gescheitert: %s" % (e.strerror or e)); sys.exit(1)
' $datei "$(zeit)" 2>&1) || { print -r -- "${fehl:-Sichern der offenen Fragen gescheitert}"; return }
}

# Laufende Runde der 24-Stunden-Schleife (tests/lauf.sh; Befund orga 20.12.2026): schleife.lock lebt (PID, Startzeit mit
# vereinheitlichten Leerzeichen) und die letzte Puls-Zeile ist eine Runde „runde-…“, deren PID lebt → neon nicht leeren
# (Meldungen und Aufträge der Runde gingen sonst verloren). Leer = frei. Zum Proben: HALO_LEEREN_SCHLEIFE_LOCK, HALO_LEEREN_PULS.
schleife_grund() {
  local lk=${HALO_LEEREN_SCHLEIFE_LOCK:-$DIR/schleife.lock} pu=${HALO_LEEREN_PULS:-$DIR/lauf.puls} sp ss z
  [[ -r $lk && -r $pu ]] || return 0
  read -r sp ss < $lk
  [[ $sp == <-> ]] && kill -0 $sp 2>/dev/null || return 0
  [[ -z $ss || ${(j: :)${=$(ps -o lstart= -p $sp 2>/dev/null)}} == "${(j: :)${=ss}}" ]] || return 0
  z=("${(@ps:\t:)$(tail -1 $pu)}")
  [[ $z[2] == runde-* && $z[4] == <-> ]] && kill -0 $z[4] 2>/dev/null && print -r -- "Runde der Schleife läuft ($z[2] seit ${z[1][12,16]})"
}

# Grund, der das Leeren von <Name> jetzt verhindert (leer = frei)
sitzung_grund() {   # <Name> <Tag>
  local name=$1 g rc INFO
  g=$(schalter_grund); [[ -n $g ]] && { print -r -- $g; return }
  INFO=($(sitzung_info $name)); rc=$?
  (( rc )) && { print "Sitzung läuft nicht"; return }
  # alte Startart: scharf gleich überspringen; im Trockenlauf alle Bedingungen bewerten (Fable 1.12.2026 B4)
  [[ $INFO[6] == server && -n $SCHARF ]] && { print "läuft noch in der alten Startart (Server), dort ist Leeren nicht möglich"; return }
  if [[ $name == neon ]]; then
    grep -qs neon-hook.sh $REPO/.claude/settings.json || { print "SessionStart-Hook fehlt in $REPO/.claude/settings.json"; return }
    g=$(schleife_grund); [[ -n $g ]] && { print -r -- $g; return }
  fi
  g=$(ruhe_grund $INFO); [[ -n $g ]] && { print -r -- $g; return }
  g=$(abgekoppelt_grund $INFO[1]); [[ -n $g ]] && { print -r -- $g; return }
  g=$(ordner_grund $INFO[5]); [[ -n $g ]] && { print -r -- $g; return }
  g=$(board_grund $INFO[1] $INFO[2] $CLAUDE_DIR/projects/${INFO[5]//[\/.]/-}); [[ -n $g ]] && { print -r -- $g; return }
  g=$(termin_grund $name $2); [[ -n $g ]] && { print -r -- $g; return }
  local verlauf=$(verlauf_lesen $CLAUDE_DIR/projects/${INFO[5]//[\/.]/-}/$INFO[2].jsonl)
  g=$(gespraech_grund $name "$verlauf"); [[ -n $g ]] && { print -r -- $g; return }
  g=$(stand_grund $name); [[ -n $g ]] && { print -r -- $g; return }
  # letzter Schritt: offene Fragen sichern (scharf schreiben, Trockenlauf nur prüfen); Fehler = nicht leeren
  fragen_sichern $name $CLAUDE_DIR/projects/${INFO[5]//[\/.]/-}/$INFO[2].jsonl ${SCHARF:-pruefen}
}

# Nachprüfung nach dem Leeren (Fable 1.12.2026 B5 und Bedingung 10; am 30.11. kam ein Starttext von 11,5 KB nur als
# 2-KB-Vorschau an): Sitzungen mit Hook (neon, neon-board, designer, comms) brauchen eine Zeile von tests/neon-hook.sh in
# hook-start.log mit Quelle „clear“, nach dem Tippen geschrieben, unter GRENZE Bytes; director, orga und inspector haben
# keinen Hook, bei ihnen muss CLAUDE.md im Ordner der Sitzung da und kleiner als GRENZE sein. Leer = belegt.
nach_grund() {   # <Name> <Unix-Zeit vor dem Tippen> <Ordner>
  local r z b
  case $1 in
    (neon) r=neon ;; (neon-board) r=board ;; (designer) r=designer ;; (comms) r=github ;;
    (*) [[ -f $3/CLAUDE.md ]] || { print "CLAUDE.md fehlt in ${3/#$HOME/~}"; return }
        b=$(wc -c < $3/CLAUDE.md); (( b < GRENZE )) || print "CLAUDE.md hat $b Bytes (Grenze $GRENZE)"
        return ;;
  esac
  z=$(awk -v r=$r -v t=$2 '$2 == r && $3 == "clear" && $1 >= t { z = $0 } END { print z }' $HOOK_LOG 2>/dev/null)
  [[ -n $z ]] || { print "keine Startzeile des Hooks nach dem Leeren (Rolle und Aufträge nicht belegt)"; return }
  b=${z##* }
  (( b < GRENZE )) || print "Starttext des Hooks $b Bytes (Grenze $GRENZE), kommt womöglich nur als Vorschau an"
}

# /clear tippen und prüfen: leeren <Name> <pid> <alte Kennung> <Ordner>; Rückgabe 0 = geleert, 1 = Kennung blieb,
# 2 = geleert, aber die Nachprüfung scheiterte (Grund in NACH); setzt NEU
leeren() {
  local name=$1 ts=halo-${1//./-} i neu start=$(date +%s)
  NEU= NACH=
  $TMUX_BIN -L $ts send-keys -t "=$ts:" -l '/clear' 2>/dev/null || return 1
  sleep ${HALO_LEEREN_TIPP_PAUSE:-1}
  $TMUX_BIN -L $ts send-keys -t "=$ts:" Enter 2>/dev/null || return 1
  for i in {1..${HALO_LEEREN_WARTEN:-30}}; do
    sleep ${HALO_LEEREN_TAKT:-2}
    neu=(${=$(sitzung_info $name)})
    [[ -n $neu[2] && $neu[2] != "?" && $neu[1] == $2 && $neu[2] != $3 ]] || continue
    NEU=$neu[2]
    # der Aufpasser der Sitzung setzt beim nächsten Start dieses Gespräch fort, nicht das alte
    print -r -- $NEU > $DIR/sitzung-$name.id.neu && mv -f $DIR/sitzung-$name.id.neu $DIR/sitzung-$name.id
    for i in {1..${HALO_LEEREN_WARTEN:-30}}; do
      NACH=$(nach_grund $name $start $4); [[ -z $NACH ]] && return 0
      sleep ${HALO_LEEREN_TAKT:-2}
    done
    return 2
  done
  return 1
}

# Pause je Sitzung (nach einem Fehler): Zeilen „<Name> <bis> <Grund>“, gelesen wie pausen.txt
sitzung_pausiert() {   # <Name>; gibt „bis … – Grund“ aus, Rückgabe 0 = pausiert
  HALO_ROUTINEN="$SITZUNGEN" HALO_PAUSEN_DATEI=$PAUSEN_SITZUNG pause_aktiv $1
}
# Fehler beim Leeren: Sitzung 7 Tage pausieren, an neon melden (nicht aufs iPhone, nicht handeln.log)
fehler_melden() {   # <Name> <Text>
  local bis
  bis=$(date -v+7d '+%Y-%m-%dT%H:%M%z' 2>/dev/null || date -d '+7 days' '+%Y-%m-%dT%H:%M%z'); bis=${bis[1,-3]}:${bis[-2,-1]}
  log "FEHLER $1: $2"
  HALO_ROUTINEN="$SITZUNGEN" HALO_PAUSEN_DATEI=$PAUSEN_SITZUNG pause_setzen $1 $bis "Fehler beim Leeren: $2" 2>/dev/null ||
    log "FEHLER $1: Pause nicht gesetzt"
  an_neon "sitzungen-leeren: $1 ließ sich nicht leeren ($2). Diese Sitzung wird bis $bis nicht mehr geleert; Pause aufheben: Zeile „$1 …“ in ${PAUSEN_SITZUNG/#$HOME/~} löschen. Protokoll ${LOG/#$HOME/~}." sitzungen-leeren ||
    log "FEHLER $1: Meldung an neon nicht zugestellt (liegt als Auftrag in neon-stand.md)"
}

# Je Lauf und Sitzung eine Zeile „Zeit [TROCKEN ]Name Ergebnis Grund“ (Ergebnis: geleert, würde leeren, übersprungen,
# FEHLER); das Protokoll sitzungen-leeren.log behält sein Format (je Tag und Sitzung eine Zeile)
grund_zeile() {   # <Name> <Ergebnis> <Grund>
  print -r -- "$(zeit) ${vor}$1 $2 $3" >> $GRUENDE
}

# Ergebnis eines Leeren-Versuchs verbuchen: leeren_buchen <Name> <Marke> <Tag> (INFO und vor aus hauptlauf)
leeren_buchen() {
  local name=$1 marke=$2 tag=$3 rc
  print -r -- "$tag versucht" > $marke
  leeren $name $INFO[1] $INFO[2] $INFO[5]; rc=$?
  # Rückholen (Fable 1.12.2026 Bedingung 11): volle Kennungen alt und neu, Ordner; ob ein Start mit --resume <alt>
  # den Verlauf zurückbringt, klärt erst die Probe (docs/sitzungen-leeren.md)
  [[ -n $NEU ]] && print -r -- "$(zeit)	$name	$INFO[2]	$NEU	$INFO[5]" >> $DIR/sitzungen-leeren-gespraeche.tsv
  case $rc in
    (0) grund_zeile $name geleert "alle Bedingungen erfüllt, Kennung ${INFO[2][1,8]} -> ${NEU[1,8]}"
        log "geleert $name (Gespräch ${INFO[2][1,8]} -> ${NEU[1,8]}, ruhig seit $((INFO[4] / 60)) min)"
        print -r -- "$tag geleert" > $marke ;;
    (2) grund_zeile $name FEHLER "geleert, Nachprüfung gescheitert: $NACH"
        print -r -- "$tag geleert, Nachprüfung gescheitert" > $marke
        fehler_melden $name "geleert (Gespräch ${INFO[2][1,8]} -> ${NEU[1,8]}), aber Nachprüfung gescheitert: $NACH" ;;
    (*) grund_zeile $name FEHLER "Kennung des Gesprächs blieb ${INFO[2][1,8]}"
        fehler_melden $name "/clear getippt, aber die Kennung des Gesprächs blieb ${INFO[2][1,8]}" ;;
  esac
}

# Nachtlauf des Tages zu Ende? (Bericht <Tag>-nachtlauf.md da, Sperrdatei lauf.lock tot; so schon vor dem 15.12.2026 belegt)
# 24-Stunden-Schleife (tests/lauf.sh): ihr Nacht-Teil ist zu Ende, wenn die Pflicht-Marke <Tag>.pflicht-nachtbericht
# steht; lauf.lock hält die Schleife nur im Nacht-Teil (gleiche Bedeutung wie beim alten Nachtlauf, Prüfung unten).
nachtlauf_fertig() {   # <Tag>
  [[ -e $BERICHTE/$1-nachtlauf.md || -e $DIR/$1.pflicht-nachtbericht ]] || return 1
  [[ -e $DIR/lauf.lock ]] && kill -0 $(<$DIR/lauf.lock) 2>/dev/null && return 1
  return 0
}

# Zeile für den Morgenbrief (tests/morgenbrief.sh liest sie): je Tag und Sitzung höchstens eine Zeile
# „<Tag>\t<Name>\t<offen|zu>\t<Grund>“; offen = bisher nicht geleert (Fenster läuft noch), zu = bis 09:00 nicht geleert.
# Nur scharf; Zeilen älter als 3 Tage fallen weg. morgen_vermerk <Name> <Tag> <offen|zu|geleert> [<Grund>]
morgen_vermerk() {
  [[ -z $SCHARF || -n $PROBE ]] && return
  local datei=$DIR/sitzungen-leeren-morgen.txt alt grenze
  grenze=$(date -j -v-3d -f %F $2 +%F 2>/dev/null || date -d "$2 - 3 days" +%F)
  alt=$(awk -F'\t' -v n=$1 -v t=$2 -v g=$grenze '!($1 == t && $2 == n) && $1 > g' $datei 2>/dev/null)
  { [[ -n $alt ]] && print -r -- $alt; [[ $3 == geleert ]] || print -r -- "$2"$'\t'"$1"$'\t'"$3"$'\t'"${4//$'\t'/ }"; } > $datei.neu && mv -f $datei.neu $datei
}

hauptlauf() {
  # Fenster 1: 00:00 bis 01:15 (ende), Fenster 2: nach dem Ende des Nachtlaufs bis 09:00 (schluss); Minuten seit Mitternacht,
  # Ende ausgeschlossen
  local z tag hhmm min name grund marke vor= ende=75 schluss=540 inhalt
  z=(${=$(jetzt)}); tag=$z[1]; hhmm=$z[2]; JETZT=($z)
  min=$(( 10#${hhmm%%:*} * 60 + 10#${hhmm##*:} ))
  pause_aktiv sitzungen-leeren >/dev/null && exit 0
  [[ -z $SCHARF ]] && vor="TROCKEN "
  for name in $SITZUNGEN; do
    marke=$DIR/leeren-$name.heute; [[ -z $SCHARF ]] && marke+=.trocken; [[ -n $PROBE ]] && marke=$DIR/leeren-$name.probe
    if [[ -r $marke && $(<$marke) == $tag* ]]; then
      inhalt=$(<$marke)
      # „ausgelassen“ (Fenster zu) sperrt nichts vor 09:00; sonst zählt jede andere Marke von heute als erledigt
      if [[ $inhalt != "$tag ausgelassen" || $min -ge $schluss ]]; then
        (( min < ende )) && grund_zeile $name übersprungen "heute schon erledigt ($inhalt)"
        continue
      fi
    fi
    if sitzung_pausiert $name >/dev/null; then (( min < ende )) && grund_zeile $name übersprungen "Pause der Sitzung: $(sitzung_pausiert $name)"; continue; fi   # nach einem Fehler: wartet auf neon
    if (( min >= ende && min < schluss )) && ! nachtlauf_fertig $tag; then   # zwischen den Fenstern: kein Versuch
      grund_zeile $name übersprungen "Nachtlauf läuft noch, zweiter Versuch nach seinem Ende (bis 09:00)"
      morgen_vermerk $name $tag offen "Nachtlauf bis jetzt nicht beendet"
      continue
    fi
    grund=$(sitzung_grund $name $tag)
    INFO=(${=$(sitzung_info $name)})
    if (( min >= schluss )); then    # beide Fenster vorbei: einmal vermerken (Zeile im Log und für den Morgenbrief, keine Meldung)
      log "${vor}übersprungen $name ${grund:-Fenster bis 09:00 vorbei}"
      grund_zeile $name übersprungen "${grund:-Fenster bis 09:00 vorbei} (Fenster zu)"
      morgen_vermerk $name $tag zu "${grund:-Fenster bis 09:00 vorbei}"
      print -r -- "$tag ausgelassen" > $marke
      continue
    fi
    if [[ -n $grund ]]; then
      grund_zeile $name übersprungen "$grund (nächster Versuch in 30 Minuten)"
      (( min >= ende )) && morgen_vermerk $name $tag offen "$grund"
      continue
    fi
    if [[ -z $SCHARF ]]; then
      log "TROCKEN würde leeren $name (Gespräch ${INFO[2][1,8]}, ruhig seit $((INFO[4] / 60)) min)${${INFO[6]:#tmux}:+ – läuft noch in der alten Startart, leeren erst nach der Umstellung möglich}"
      grund_zeile $name "würde leeren" "alle Bedingungen erfüllt, ruhig seit $((INFO[4] / 60)) min${${INFO[6]:#tmux}:+, Startart ${INFO[6]} (leeren erst nach der Umstellung möglich)}"
      print -r -- "$tag trocken" > $marke
      continue
    fi
    leeren_buchen $name $marke $tag
    [[ $(<$marke) == "$tag geleert"* ]] && morgen_vermerk $name $tag geleert
  done
  exit 0
}

# HALO_LEEREN_TEST=1: nur die Funktionen laden (Probedaten-Tests)
[[ -n $HALO_LEEREN_TEST ]] && return 0
hauptlauf
