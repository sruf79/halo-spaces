#!/bin/zsh
# NOCH NICHT EINGESCHALTET: Einschaltplan in docs/sitzungen-leeren.md (Klasse C,
# zuerst zwei bis drei Tage Trockenlauf, Maintainer 7.12.2026). Ohne --scharf ändert das Skript nichts.
# Leert die dauerhaften Sitzungen auf neon täglich ohne Handeln des Maintainers
# (Wunsch des Maintainers vom 20.11.2026, Wortlaut: „ich brauche eine lösung für
# clear welche automatisch und ohne mein handeln funktioniert“; vorgezogen am
# 30.11.2026: „Bitte fable den task mit dem automatischen clear für jede session
# so bald wie möglich zu erledigen und einzubauen“). Die Regeln unten sind die
# Deutung des Agenten, übernommen aus tests/neon-neustart.sh.
#   sitzungen-leeren.sh [--scharf] [<Repo-Ordner>]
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
# Sicherungen je Sitzung (in dieser Reihenfolge, Fable 1.12.2026 B2–B6 und Bedingungen 1–11; jede nicht erfüllte heißt
# überspringen, nächster Versuch in 30 Minuten):
# - erst nach dem Nachtlauf des Tages (Bericht da, Sperrdatei tot), samstags
#   zusätzlich Doku-Prüfung und Rundgang, sonntags die Wochenprüfung;
# - spätestens bis 12:00 (samstags 16:00), danach „übersprungen <Grund>“;
# - nicht im Volldampf, keine Testmarke ohne Veröffentlichung; Notfall-Stopp
#   (Pause „alle“) hält alles an;
# - neon nur, wenn der SessionStart-Hook im Checkout steht (sonst kämen die
#   offenen Aufträge nicht zurück); comms nicht in den Stunden ihrer Läufe
#   (9, 14, 19 Uhr);
# - nicht mitten in einer Runde: Status „idle“, seit HALO_LEEREN_RUHE Sekunden
#   (Standard 1200) keine Statusänderung und kein Eintrag im Verlauf oder bei
#   einem Unteragenten, kein laufender Befehl im ganzen Prozessbaum der Sitzung;
# - keine abgekoppelte Arbeit (belegt aus lauf-hilfen.zsh, kurz.sh, ci-warten.sh);
# - keine ungespeicherten Änderungen im Arbeitsordner der Sitzung;
# - kein Board-Eintrag der Sitzung in Arbeit (in-arbeit.tsv);
# - kein heute offener Termin der Sitzung (termine.txt);
# - neon, director, designer: 60 Minuten nach der letzten Nachricht des Maintainers;
# - nichts Ungelesenes: letzte Antwort älter als 12 h (Variante b); Fragen an den Maintainer in Antworten werden vor
#   dem Leeren nach ~/halo-nacht/<Name>-offene-fragen.md gesichert (fragen_sichern, Sichern gescheitert = nicht leeren);
# - neon: statt dieser Tagesregel zwei feste Fenster (neon_lauf: ab 00:00 bis 01:15 und ab 07:00 bis 09:00), je Fenster
#   höchstens ein Leeren, ohne 12-h-Regel und ohne 20 Minuten Ruhe (director und Maintainer 7.12.2026);
# - keine frisch (unter 24 h) angenommenen Aufträge ohne Stand (neon-stand.md,
#   board-stand.md); keine heute fälligen Punkte in der Merkliste der übrigen
#   Sitzungen (offen.md, stand.md, github-komm-stand.md, Gedächtnis-Datei);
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

SCHARF=
[[ $1 == --scharf ]] && { SCHARF=1; shift }
REPO=${1:-$HOME/halo-spaces}
path=(~/.local/bin /opt/homebrew/bin /usr/local/bin $path)
DIR=${HALO_NACHT_DIR:-$HOME/halo-nacht}
BERICHTE=${HALO_BERICHTE_DIR:-$HOME/halo-berichte}
AUFGABEN=${HALO_NEON_STAND:-$HOME/halo-aufgaben}
CLAUDE_DIR=${HALO_CLAUDE_DIR:-$HOME/.claude}
TMUX_BIN=${HALO_TMUX:-tmux}
SITZUNGEN=(${=HALO_LEEREN_SITZUNGEN:-neon-board designer director orga comms inspector neon})
RUHE=${HALO_LEEREN_RUHE:-1200}
MAINTAINER_RUHE=${HALO_LEEREN_MAINTAINER_RUHE:-3600}   # neon, director, designer: Ruhe nach seiner Nachricht (s)
LESE_ALTER=${HALO_LEEREN_LESE_ALTER:-43200}   # letzte Antwort gilt erst nach 12 h als gelesen (Variante b)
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

# lief die Routine heute zu Ende? fertig <Tag> <Bericht-Name> <Sperrdatei-Name>
fertig() {
  [[ -e $BERICHTE/$1-$2.md ]] || return 1
  [[ -e $DIR/$3 ]] && kill -0 $(<$DIR/$3) 2>/dev/null && return 1
  return 0
}

# Grund aus den Läufen des Tages (leer = frei): lauf_grund <Tag> <Wochentag 1–7>
lauf_grund() {
  fertig $1 nachtlauf lauf.lock || { print "Nachtlauf $1 noch nicht beendet"; return }
  if (( $2 == 6 )); then
    fertig $1 dokupruefung doku.lock || { print "Doku-Prüfung $1 noch nicht beendet"; return }
    fertig $1 rundgang rundgang.lock || { print "Design-Rundgang $1 noch nicht beendet"; return }
  elif (( $2 == 7 )); then
    fertig $1 wochenpruefung woche.lock || { print "Wochenprüfung $1 noch nicht beendet"; return }
  fi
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

# Schalter (Fable 1.12.2026 Bedingung 2): nicht im Volldampf und nicht, solange eine Testmarke von release.sh ohne
# Veröffentlichung liegt (dist/release-<Version>.ok jünger als 24 h, Tag v<Version> fehlt im Checkout: zwischen release.sh
# und publish.sh). Ein Notfall-Stopp pausiert „alle“ und damit auch diese Routine (pause_aktiv im Hauptlauf); ein
# laufendes release.sh/publish.sh meldet belegt. Leer = frei.
schalter_grund() {
  local m v
  volldampf_aktiv >/dev/null 2>&1 && { print "Volldampf aktiv"; return }
  for m in $REPO/dist/release-*.ok(N.mh-24); do
    v=${${m:t:r}#release-}
    git -C $REPO rev-parse -q --verify refs/tags/v$v >/dev/null 2>&1 ||
      { print "Testmarke ${m:t} ohne Veröffentlichung (zwischen release.sh und publish.sh)"; return }
  done
}

# Arbeit, die abgekoppelt von jeder Sitzung läuft (Fable 1.12.2026 B6 und Bedingung 3): die Belegt-Prüfung der Läufe
# (belegt aus lauf-hilfen.zsh ohne Sitzungsprüfung, BELEGT_OHNE_SITZUNG seit 10.12.2026: CI auf neon, Testläufe, Thunderbird mit Marionette, Ports, Windows-VM,
# release.sh/publish.sh; ungespeicherte Änderungen prüft sitzung_grund je Sitzung), dazu Hintergrundläufe über
# tests/kurz.sh und Warten auf die CI (ci-warten.sh). Leer = frei. Zum Proben: HALO_LEEREN_BELEGT (1 = frei, sonst Grund).
abgekoppelt_grund() {
  if [[ -n ${HALO_LEEREN_BELEGT+x} ]]; then [[ $HALO_LEEREN_BELEGT == 1 ]] || print -r -- $HALO_LEEREN_BELEGT; return; fi
  local g
  # eine andere Sitzung, die nur im Repo arbeitet, hält das Leeren nicht auf (Maintainer 9.12.2026, ENTSCHEIDUNGEN.md);
  # ob die zu leerende Sitzung selbst ruhig ist, prüft weiter ruhe_grund/sitzung_grund je Sitzung
  g=$(BELEGT_OHNE_SITZUNG=1 BELEGT_OHNE_REPO=1 belegt) && { print -r -- "Mac mini belegt: $g"; return }
  pgrep -f '(^|/)kurz\.sh( |$)|tests/kurz\.sh ' >/dev/null && { print "Hintergrundlauf über kurz.sh"; return }
  pgrep -f '(^|/)ci-warten\.sh( |$)' >/dev/null && { print "Warten auf die CI (ci-warten.sh)"; return }
}

# Grund, warum die Sitzung nicht ruhig ist (leer = ruhig): ruhe_grund <pid> <Kennung> <Status> <Sekunden> <Ordner>
ruhe_grund() {
  local pid=$1 sid=$2 zustand=$3 alt=$4 proj=$CLAUDE_DIR/projects/${5//[\/.]/-} frisch
  [[ $zustand == idle ]] || { print "arbeitet gerade (Status $zustand)"; return }
  (( alt >= RUHE )) || { print "erst seit $((alt / 60)) min ruhig (verlangt $((RUHE / 60)))"; return }
  frisch=($proj/$sid.jsonl(N.ms-$RUHE) $proj/$sid/**/*(N.ms-$RUHE))
  (( $#frisch )) && { print "Verlauf oder Unteragent schrieb vor weniger als $((RUHE / 60)) min"; return }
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
  nr=$(grep -E '^- #[0-9]+ ' $datei | grep 'Stand: angenommen$' | python3 -I -c '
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
board_grund() {   # <pid>
  local datei=${HALO_IN_ARBEIT:-$HOME/halo-nacht/in-arbeit.tsv}
  [[ -s $datei ]] || return
  awk -F'\t' -v p=$1 '{ n = split($4, k, ","); for (i = 1; i <= n; i++) if (k[i] == p) { print "hält Board-Eintrag in Arbeit: " substr($3, 1, 60); exit } }' $datei
}

# offener Termin der Sitzung heute (Fable 1.12.2026 Bedingung 6; ~/halo-nacht/termine.txt, termine_offen aus
# lauf-hilfen.zsh): bis der Termin abgehakt ist, nicht leeren. Leer = frei.
termin_grund() {   # <Name> <Tag JJJJ-MM-TT>
  local z=$(date -j -f %F $2 +%z 2>/dev/null || date -d $2 +%z); z=${z[1,3]}:${z[4,5]}
  local morgen=$(date -j -v+1d -f %F $2 +%F 2>/dev/null || date -d "$2 + 1 day" +%F)
  termine_offen ${2}T00:00$z ${morgen}T00:00$z | awk -v n="$1" '{ w = $3; sub(/:$/, "", w) } w == n { print "offener Termin heute: " $0; exit }'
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

# „ungelesen“ (Maintainer 1.12.2026 auf Frage 4: „nein“, eine Sitzung mit ungelesener letzter Antwort wird nicht
# geleert; Erkennung nach Wahl des director 2.12.2026, Variante (b): eine Sitzung gilt als gelesen, wenn ihre letzte
# Antwort älter als 12 Stunden ist). Geändert 7.12.2026 (Maintainer „ja“ zum Vorschlag des director, Fragen für alle
# Sitzungen zu sichern): Ein Fragezeichen in der letzten Antwort hält das Leeren nicht mehr auf, WENN fragen_sichern vor
# dem Leeren alle offenen Fragen wörtlich nach ~/halo-nacht/<Name>-offene-fragen.md geschrieben hat (letzter Schritt von
# sitzung_grund); scheitert das Sichern, wird nicht geleert. Die 12-h-Altersregel bleibt für alle außer neon (neon: feste
# Fenster, neon_fenster_grund prüft „ungelesen“ nicht). Ohne Antwort im Verlauf: nichts Ungelesenes.
# Das Feld „unread“ des Servers zählt nicht (Fable 1.12.2026 B7: bei 9 von 12 Sitzungen gesetzt). Leer = frei.
gelesen_grund() {   # <Verlauf: Ausgabe von verlauf_lesen>
  local v=(${=1})
  (( v[2] < 0 )) && return
  (( v[2] < LESE_ALTER )) && print "letzte Antwort erst vor $((v[2] / 3600)) h (gilt bis $((LESE_ALTER / 3600)) h als ungelesen)"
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

# Merkliste der übrigen Sitzungen (Fable 1.12.2026 B3 und Bedingung 7, Maintainer 1.12.2026 „7. ja“: jede Sitzung
# führt offene Zusagen im Abschnitt „Offen“): eine Zeile mit dem heutigen Datum (z. B. „4.12.“) ohne „erledigt“,
# „entfällt“ oder „Stand“ hält auf. Gelesen werden offen.md (ganz) und stand.md (Abschnitt „Offen“) im Ordner der
# Sitzung, github-komm-stand.md (comms, Abschnitt „Offen“) und ~/halo-nacht/<Name>-gedaechtnis.md (Abschnitt „Offen“).
merkliste_grund() {   # <Name> <Tag JJJJ-MM-TT>
  local ordner datei dateien=()
  case $1 in
    (director) ordner=${HALO_DIRECTOR_DIR:-$HOME/halo-director} ;;
    (orga) ordner=${HALO_ORGA_DIR:-$HOME/halo-orga} ;;
    (inspector) ordner=${HALO_INSPECTOR_DIR:-$HOME/halo-inspector} ;;
    (designer) ordner=${HALO_DESIGNER_DIR:-$HOME/halo-designer} ;;
    (comms) ordner=${HALO_GITHUB_DIR:-$HOME/halo-github}; dateien+=($AUFGABEN/github-komm-stand.md) ;;
    (*) return ;;
  esac
  dateien+=($ordner/offen.md $ordner/stand.md $DIR/$1-gedaechtnis.md)
  python3 -I -c '
import sys, re, os
j, m, t = (int(x) for x in sys.argv[1].split("-"))
heute = re.compile(r"(?<![\d.])0?%d\.0?%d\." % (t, m))
frei = re.compile(r"erledigt|entfällt|(?<![\w-])Stand(?![\w-])", re.I)   # „Stand-Abgleich“ zählt nicht
for datei in sys.argv[2:]:
    try:
        zeilen = open(datei, encoding="utf-8", errors="replace").read().splitlines()
    except OSError:
        continue
    ganz = os.path.basename(datei) == "offen.md"
    drin = ganz
    for z in zeilen:
        if z.startswith("## "):
            drin = ganz or z[3:].strip().lower().startswith("offen")
            continue
        if drin and heute.search(z) and not frei.search(z):
            print("Merkliste %s nennt heute Offenes: %s" % (datei.replace(os.path.expanduser("~"), "~"), z.strip()[:80]))
            sys.exit(0)
' $2 $dateien
}

# Grund, der das Leeren von <Name> jetzt verhindert (leer = frei)
sitzung_grund() {   # <Name> <Tag> <Wochentag> <Stunde>
  local name=$1 g rc INFO
  g=$(lauf_grund $2 $3); [[ -n $g ]] && { print -r -- $g; return }
  g=$(schalter_grund); [[ -n $g ]] && { print -r -- $g; return }
  INFO=($(sitzung_info $name)); rc=$?
  (( rc )) && { print "Sitzung läuft nicht"; return }
  # alte Startart: scharf gleich überspringen; im Trockenlauf alle Bedingungen bewerten (Fable 1.12.2026 B4)
  [[ $INFO[6] == server && -n $SCHARF ]] && { print "läuft noch in der alten Startart (Server), dort ist Leeren nicht möglich"; return }
  if [[ $name == neon ]]; then
    grep -qs neon-hook.sh $REPO/.claude/settings.json || { print "SessionStart-Hook fehlt in $REPO/.claude/settings.json"; return }
  elif [[ $name == comms ]] && (( 10#$4 == 9 || 10#$4 == 14 || 10#$4 == 19 )); then
    print "Stunde eines Laufs der GitHub-Kommunikation"; return
  fi
  g=$(ruhe_grund $INFO); [[ -n $g ]] && { print -r -- $g; return }
  g=$(abgekoppelt_grund); [[ -n $g ]] && { print -r -- $g; return }
  g=$(ordner_grund $INFO[5]); [[ -n $g ]] && { print -r -- $g; return }
  g=$(board_grund $INFO[1]); [[ -n $g ]] && { print -r -- $g; return }
  g=$(termin_grund $name $2); [[ -n $g ]] && { print -r -- $g; return }
  local verlauf=$(verlauf_lesen $CLAUDE_DIR/projects/${INFO[5]//[\/.]/-}/$INFO[2].jsonl)
  g=$(gespraech_grund $name "$verlauf"); [[ -n $g ]] && { print -r -- $g; return }
  g=$(gelesen_grund "$verlauf"); [[ -n $g ]] && { print -r -- $g; return }
  g=$(stand_grund $name); [[ -n $g ]] && { print -r -- $g; return }
  g=$(merkliste_grund $name $2); [[ -n $g ]] && { print -r -- $g; return }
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

# neon: zwei feste Fenster je Tag (director 7.12.2026, Maintainer: „wir bräuchten eigentlich 2 automatische clears für
# neon pro tag. einmal direkt nach dem nachtlauf und einmal nach der tagesroutine um 00:00“; „ich möchte kein separates
# script hier“; Korrektur director: Fenster 00:00 nur bis 01:15, vor Nachtlauf und 01:20-Sperre). Bedingungen in
# neon_fenster_grund; die 12-h-Regel „ungelesen“ und die 20 Minuten Ruhe gelten hier nicht (Maintainer 7.12.2026: „für neon
# gilt die 12-stunden-regel nicht“). Offene Fragen werden trotzdem vorher gesichert.
NEON_FENSTER=("00 0 75" "07 420 540")   # Schlüssel, Beginn und Ende in Minuten seit Mitternacht (Ende ausgeschlossen)

# Grund, der das Leeren von neon in einem Fenster verhindert (leer = frei): neon_fenster_grund <Tag> <hhmm>
neon_fenster_grund() {
  local tag=$1 hhmm=$2 g rc INFO stand lock z
  g=$(schalter_grund); [[ -n $g ]] && { print -r -- $g; return }
  INFO=($(sitzung_info neon)); rc=$?
  (( rc )) && { print "Sitzung läuft nicht"; return }
  [[ $INFO[6] == server && -n $SCHARF ]] && { print "läuft noch in der alten Startart (Server), dort ist Leeren nicht möglich"; return }
  grep -qs neon-hook.sh $REPO/.claude/settings.json || { print "SessionStart-Hook fehlt in $REPO/.claude/settings.json"; return }
  stand=$(HALO_NEON_STAND=$AUFGABEN zsh $SKRIPT_HIER/neon-stand.sh zeige 2>&1)
  [[ $stand == "keine offenen Aufträge" ]] || { print "neon hat offene Aufträge (neon-stand.sh zeige): $(print -r -- $stand | awk '/^- #/ { printf "%s ", $2 }')"; return }
  if [[ -z $HALO_LEEREN_OHNE_PS ]] && pgrep -f -- "$BELEGT_CI_MUSTER" >/dev/null; then print "CI läuft auf neon (Runner.Worker)"; return; fi
  [[ -e $DIR/tagesroutine.lock ]] && kill -0 $(<$DIR/tagesroutine.lock) 2>/dev/null && { print "Tagesroutine läuft (Sperrdatei)"; return }
  [[ -e $DIR/lauf.lock ]] && kill -0 $(<$DIR/lauf.lock) 2>/dev/null && { print "Nachtlauf läuft (Sperrdatei)"; return }
  # statt 20 Minuten Ruhe nur: Status „idle“ und kein laufender Befehl im Prozessbaum
  [[ $INFO[3] == idle ]] || { print "arbeitet gerade (Status $INFO[3])"; return }
  befehl_laeuft $INFO[1] && { print "ein Befehl der Sitzung läuft noch"; return }
  g=$(abgekoppelt_grund); [[ -n $g ]] && { print -r -- $g; return }
  g=$(ordner_grund $INFO[5]); [[ -n $g ]] && { print -r -- $g; return }
  g=$(board_grund $INFO[1]); [[ -n $g ]] && { print -r -- $g; return }
  # Termine von neon: nur die von 24 h zurück bis jetzt fälligen (ein Termin am Nachmittag hielte sonst jedes Morgenfenster auf)
  z=$(date -j -f %F $tag +%z 2>/dev/null || date -d $tag +%z); z=${z[1,3]}:${z[4,5]}
  # ab 24 Stunden zurück, sonst hielte im Fenster 00:00 (schon der neue Tag) ein offener Termin vom Vortag nicht auf
  local ab=$(date -j -v-1d -f %F $tag +%F 2>/dev/null || date -d "$tag - 1 day" +%F)
  g=$(termine_offen ${ab}T${hhmm}$z ${tag}T${hhmm}$z | awk '{ w = $3; sub(/:$/, "", w) } w == "neon" { print "offener Termin von neon: " $0; exit }')
  [[ -n $g ]] && { print -r -- $g; return }
  local verlauf=$(verlauf_lesen $CLAUDE_DIR/projects/${INFO[5]//[\/.]/-}/$INFO[2].jsonl)
  g=$(gespraech_grund neon "$verlauf"); [[ -n $g ]] && { print -r -- $g; return }
  # letzter Schritt: offene Fragen sichern (scharf schreiben, Trockenlauf nur prüfen)
  fragen_sichern neon $CLAUDE_DIR/projects/${INFO[5]//[\/.]/-}/$INFO[2].jsonl ${SCHARF:-pruefen}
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

# neon in seinen Fenstern: neon_lauf <Tag> <hhmm>  (vor aus hauptlauf)
neon_lauf() {
  local tag=$1 hhmm=$2 f key von bis jetzt_min marke gfile grund pause
  jetzt_min=$(( 10#${hhmm%%:*} * 60 + 10#${hhmm##*:} ))
  for f in $NEON_FENSTER; do
    f=(${=f}); key=$f[1]; von=$f[2]; bis=$f[3]
    (( jetzt_min >= von )) || continue
    marke=$DIR/leeren-neon-$key.heute; [[ -z $SCHARF ]] && marke+=.trocken
    gfile=$marke.grund
    if [[ -r $marke && $(<$marke) == $tag* ]]; then
      (( jetzt_min < bis )) && grund_zeile neon übersprungen "Fenster $key:00 schon erledigt ($(<$marke))"
      continue
    fi
    pause=$(sitzung_pausiert neon)
    if (( jetzt_min < bis )); then grund=${pause:+Pause der Sitzung: $pause}
    else grund=; fi
    if [[ -z $grund ]] && (( jetzt_min < bis )); then grund=$(neon_fenster_grund $tag $hhmm); fi
    INFO=(${=$(sitzung_info neon)})
    if (( jetzt_min >= bis )); then       # Fenster vorbei ohne Leeren: einmal vermerken, letzter Grund aus dem Fenster
      [[ -r $gfile ]] && grund=$(<$gfile)
      [[ -n $grund ]] || grund="kein Lauf im Fenster"
      log "${vor}übersprungen neon Fenster verpasst ($key:00 bis $(printf %02d:%02d $((bis / 60)) $((bis % 60)))): $grund"
      grund_zeile neon übersprungen "Fenster verpasst ($key:00 bis $(printf %02d:%02d $((bis / 60)) $((bis % 60)))): $grund"
      [[ -n $SCHARF ]] && print -r -- "$(zeit) ÜBERSPRUNGEN sitzungen-leeren neon: Fenster $key:00 verpasst: $grund" >> $UEBERSPRUNGEN_LOG
      print -r -- "$tag ausgelassen" > $marke
      rm -f $gfile
      continue
    fi
    if [[ -n $grund ]]; then
      print -r -- $grund > $gfile
      grund_zeile neon übersprungen "$grund (Fenster $key:00, nächster Versuch in 30 Minuten)"
      continue
    fi
    rm -f $gfile
    if [[ -z $SCHARF ]]; then
      log "TROCKEN würde leeren neon (Fenster $key:00, Gespräch ${INFO[2][1,8]})${${INFO[6]:#tmux}:+ – läuft noch in der alten Startart, leeren erst nach der Umstellung möglich}"
      grund_zeile neon "würde leeren" "Fenster $key:00, alle Bedingungen erfüllt${${INFO[6]:#tmux}:+, Startart ${INFO[6]} (leeren erst nach der Umstellung möglich)}"
      print -r -- "$tag trocken" > $marke
      continue
    fi
    leeren_buchen neon $marke $tag
  done
}

hauptlauf() {
  local z tag hhmm wt h ende name grund marke rc vor=
  z=(${=$(jetzt)}); tag=$z[1]; hhmm=$z[2]; wt=$z[3]; h=${hhmm%%:*}; JETZT=($z)
  pause_aktiv sitzungen-leeren >/dev/null && exit 0
  [[ -z $SCHARF ]] && vor="TROCKEN "
  ende=12; (( wt == 6 )) && ende=16
  for name in $SITZUNGEN; do
    if [[ $name == neon ]]; then neon_lauf $tag $hhmm; continue; fi   # neon: feste Fenster, eigene Regeln
    marke=$DIR/leeren-$name.heute; [[ -z $SCHARF ]] && marke+=.trocken
    if [[ -r $marke && $(<$marke) == $tag* ]]; then grund_zeile $name übersprungen "heute schon erledigt ($(<$marke))"; continue; fi
    if sitzung_pausiert $name >/dev/null; then grund_zeile $name übersprungen "Pause der Sitzung: $(sitzung_pausiert $name)"; continue; fi   # nach einem Fehler: wartet auf neon
    grund=$(sitzung_grund $name $tag $wt $h)
    INFO=(${=$(sitzung_info $name)})
    if (( 10#$h >= ende )); then       # Zeitfenster vorbei: einmal vermerken
      log "${vor}übersprungen $name ${grund:-Zeitfenster bis $ende:00 vorbei}"
      grund_zeile $name übersprungen "${grund:-Zeitfenster bis $ende:00 vorbei} (Fenster zu)"
      [[ -n $SCHARF ]] && print -r -- "$(zeit) ÜBERSPRUNGEN sitzungen-leeren $name: ${grund:-Zeitfenster bis $ende:00 vorbei}" >> $UEBERSPRUNGEN_LOG
      print -r -- "$tag ausgelassen" > $marke
      continue
    fi
    if [[ -n $grund ]]; then grund_zeile $name übersprungen "$grund (nächster Versuch in 30 Minuten)"; continue; fi
    if [[ -z $SCHARF ]]; then
      log "TROCKEN würde leeren $name (Gespräch ${INFO[2][1,8]}, ruhig seit $((INFO[4] / 60)) min)${${INFO[6]:#tmux}:+ – läuft noch in der alten Startart, leeren erst nach der Umstellung möglich}"
      grund_zeile $name "würde leeren" "alle Bedingungen erfüllt, ruhig seit $((INFO[4] / 60)) min${${INFO[6]:#tmux}:+, Startart ${INFO[6]} (leeren erst nach der Umstellung möglich)}"
      print -r -- "$tag trocken" > $marke
      continue
    fi
    leeren_buchen $name $marke $tag
  done
  exit 0
}

# HALO_LEEREN_TEST=1: nur die Funktionen laden (Probedaten-Tests)
[[ -n $HALO_LEEREN_TEST ]] && return 0
hauptlauf
