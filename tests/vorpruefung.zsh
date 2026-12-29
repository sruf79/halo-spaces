# Vorprüfungen der Läufe auf neon (tests/MAC-MINI.md Abschnitte 13, 16, 17;
# Entscheidung des Maintainers vom 6.11.2026, Sitzung global.design.comparison,
# Wortlaut: „ja, punkt 2 und 3 umsetzen.“): Claude wird nur gestartet, wenn es
# etwas zu tun gibt. Die Prüfung läuft ohne Claude (nur git, gh, python3).
# nachtlauf.sh, rundgang-woche.sh und wochenpruefung.sh (--doku) laden diese
# Datei mit `source`; wie lauf-hilfen.zsh wird sie nach ~/.config/halo-spaces/
# kopiert (tests/mac-mini-setup.sh). Erwartet $LOG, $REPO und die Funktionen
# zeit() und log() aus lauf-hilfen.zsh.
#
# Jede Funktion gibt den Grund aus und antwortet mit 0 („Claude nötig“) oder 1
# („nichts zu tun“). Im Zweifel (gh, git oder Daten nicht lesbar) immer 0.
# Ein übersprungener Lauf schreibt mit uebersprungen() eine Zeile
# „ÜBERSPRUNGEN <Routine> <Grund>“ ins eigene Protokoll und in
# ~/halo-nacht/uebersprungen.log (für die Wochenprüfung), schickt aber keinen
# Push aufs iPhone.
# ~/halo-nacht/IMMER erzwingt den Nachtlauf trotz leerer Liste.

UEBERSPRUNGEN_LOG=${HALO_UEBERSPRUNGEN_LOG:-$HOME/halo-nacht/uebersprungen.log}

uebersprungen() {   # <Routine> <Grund>
  mkdir -p ${UEBERSPRUNGEN_LOG:h}
  print -r -- "$(zeit) ÜBERSPRUNGEN $1 $2" >> $UEBERSPRUNGEN_LOG
  [[ -n $LOG ]] && log "ÜBERSPRUNGEN $1 $2"
}

# Anzahl machbarer Einträge aus der JSON-Ausgabe von `gh project item-list`
# (stdin): Status Todo und In Progress, nicht „Wartet auf OK“ und nicht Done.
board_machbar() {
  jq '[.items[] | select(.status == "Todo" or .status == "In Progress")] | length'
}

# Nachtlauf: gibt es etwas zu tun? Machbare Einträge (Todo, In Progress), nicht
# gepushte Commits, offene Änderungen im Checkout, unveröffentlichte
# Änderungen am Paket (seit dem letzten Release-Tag).
nachtlauf_arbeit() {
  local n tag
  [[ -e $HOME/halo-nacht/IMMER ]] && { print "~/halo-nacht/IMMER vorhanden"; return 0 }
  [[ -n $(git -C $REPO status --porcelain 2>/dev/null) ]] && { print "offene Änderungen im Checkout"; return 0 }
  git -C $REPO fetch -q origin 2>/dev/null || { print "git fetch gescheitert, im Zweifel Lauf"; return 0 }
  n=$(git -C $REPO rev-list --count origin/main..main 2>/dev/null) || { print "Commits nicht lesbar, im Zweifel Lauf"; return 0 }
  (( n > 0 )) && { print "$n nicht gepushte Commits"; return 0 }
  tag=$(git -C $REPO describe --tags --abbrev=0 --match 'v[0-9]*' origin/main 2>/dev/null) || { print "kein Release-Tag, im Zweifel Lauf"; return 0 }
  git -C $REPO diff --quiet $tag origin/main -- extension chrome icons 2>/dev/null
  (( $? == 0 )) || { print "unveröffentlichte Änderungen am Paket seit $tag"; return 0 }
  n=$(gh project item-list 1 --owner sruf79 --limit 1000 --format json 2>/dev/null | board_machbar 2>/dev/null)
  [[ $n == <-> ]] || { print "Board nicht lesbar, im Zweifel Lauf"; return 0 }
  (( n > 0 )) && { print "$n machbare Einträge im Board (Todo/In Progress)"; return 0 }
  print "keine machbaren Einträge (Todo/In Progress), keine nicht gepushten Commits, keine offenen Änderungen, nichts Unveröffentlichtes seit $tag"
  return 1
}

# Nachtlauf, Schritt 5 (Entscheidung des Maintainers vom 8.11.2026, Wortlaut in ENTSCHEIDUNGEN.md):
# Claude hat die Fertig-Datei angelegt – ist das ein gültiges Ende oder soll eine neue Runde
# „Schritt 5 fortsetzen“ starten? Gültige Endegründe (Zeile „Grund: …“ der Fertig-Datei bzw.
# hier festgestellt): nichts Machbares mehr, 06:30 erreicht, Sechs-Commits-Grenze, Limit, rote CI
# in Schritt 4. „Wegen der Uhrzeit“ vor 06:30 zählt nicht. Gibt den Grund aus; 0 = fortsetzen,
# 1 = Ende. NACHT_GRENZE (HH:MM, Standard 06:30) und NACHT_MAX_COMMITS (Standard 6) zum Proben;
# HALO_JETZT_HM (HH:MM) ersetzt die Uhr.
NACHT_GRENZE=${NACHT_GRENZE:-06:30}
NACHT_MAX_COMMITS=${NACHT_MAX_COMMITS:-6}
nachtlauf_fortsetzen() {   # <Fertig-Datei>
  local fertig=$1 jetzt=${HALO_JETZT_HM:-$(date +%H:%M)} grund n
  [[ $jetzt < $NACHT_GRENZE ]] || { print "$NACHT_GRENZE erreicht"; return 1 }
  grund=$(grep -m1 -i '^Grund:' $fertig 2>/dev/null | sed 's/^[Gg]rund: *//')
  if print -r -- $grund | grep -qiE 'rote CI|CI rot|Sechs-Commits|Commit-Grenze|Limit'; then
    print -r -- "Ende laut Fertig-Datei: $grund"; return 1
  fi
  git -C $REPO fetch -q origin 2>/dev/null
  n=$(git -C $REPO rev-list --count origin/main..main 2>/dev/null) || n=0
  (( n >= NACHT_MAX_COMMITS )) && { print "Commit-Grenze erreicht ($n nicht gepushte Commits, Grenze $NACHT_MAX_COMMITS)"; return 1 }
  n=$(gh project item-list 1 --owner sruf79 --limit 1000 --format json 2>/dev/null | board_machbar 2>/dev/null)
  [[ $n == <-> ]] || { print "Board nicht lesbar, im Zweifel fortsetzen (Grund in der Fertig-Datei: ${grund:-keiner})"; return 0 }
  (( n > 0 )) || { print "nichts Machbares mehr (keine Einträge Todo/In Progress)"; return 1 }
  print -r -- "$n machbare Einträge im Board vor $NACHT_GRENZE (Grund in der Fertig-Datei: ${grund:-keiner})"
  return 0
}

# Design-Rundgang: ist eine Auswertung durch Claude nötig? Nur bei neuen oder
# geänderten Ausreißern, neu nicht erreichten Oberflächen, neuen
# Original-Symbolen, oder wenn es keinen Vergleich mit der Vorwoche gibt
# (erster Lauf, neues Farbschema). Eingabe: vergleich.json von
# rundgang_vergleich.py.
rundgang_auswertung_noetig() {   # <vergleich.json>
  python3 - $1 <<'EOF'
import json, sys
try:
    v = json.load(open(sys.argv[1]))
except Exception as e:
    print(f"Vergleich nicht lesbar ({e}), im Zweifel Auswertung"); sys.exit(0)
if not v.get("vorher") or not v.get("verglichen"):
    print("kein Vergleich mit einem vorigen Rundgang"); sys.exit(0)
neu_schema = sorted(set(v.get("schemata", [])) - set(v["verglichen"]))
if neu_schema:
    print("nicht verglichen (" + ", ".join(neu_schema) + "), Werte ohne Vorgänger"); sys.exit(0)
teile = []
if v.get("neu"): teile.append(f"{len(v['neu'])} neue Ausreißer")
if v.get("geaendert"): teile.append(f"{len(v['geaendert'])} geänderte Werte")
nn = sum(len(d) for d in (v.get("neu_nicht_erreicht") or {}).values())
if nn: teile.append(f"{nn} neu nicht erreichte Oberflächen")
if v.get("neue_original_symbole"): teile.append(f"{len(v['neue_original_symbole'])} neue Original-Symbole")
if teile:
    print(", ".join(teile)); sys.exit(0)
print("keine neuen oder geänderten Ausreißer, keine neu nicht erreichten Oberflächen, keine neuen Original-Symbole")
sys.exit(1)
EOF
}

# Ältere Rundgänge ausdünnen (tests/MAC-MINI.md Abschnitt Rundgang): Ordner
# <Tour>/<datum>* älter als <Tage> (Standard 56 = 8 Wochen) verlieren Bilder und
# Logs, die JSON-Dateien bleiben. Ausgenommen sind dauerhafte Ordner mit einer
# Datei DAUERHAFT darin (Entscheidung des Maintainers vom 15.11.2026: Bestandsaufnahme
# vom 15.11.2026 und je veröffentlichter Version ein Rundgang, nie löschen) und
# Verweise (symbolische Links), deren Ziel woanders liegt. Gibt je gelöschtem
# Ordner eine Zeile aus.
rundgang_ausduennen() {   # <Tour-Ordner> [<Tage>]
  emulate -L zsh
  setopt extendedglob
  local tour=$1 tage=${2:-56} d
  for d in $tour/20[0-9][0-9]-[0-9][0-9]-[0-9][0-9]*(N/m+$tage); do
    [[ -L $d || -e $d/DAUERHAFT ]] && continue
    rm -f $d/*.png(N) $d/tour-*.log(N)
    print -r -- "Rundgang: Bilder in ${d:t} gelöscht (älter als 8 Wochen)"
  done
}

# Doku-Prüfung (Entscheidung des Maintainers vom 6.11.2026, Sitzung
# global.design.comparison, Wortlaut: „nein die doku prüfung soll auch
# widersprüche sehen“; die Regeln unten sind die Deutung dieser Sitzung):
#  1. geänderte .md seit der letzten Prüfung gründlich, dazu Abgleich gegen alle
#     anderen .md (Widersprüche, Doppeltes), die übrigen nur dafür;
#  2. .md, die ein geändertes Skript beschreiben, ebenfalls gründlich, auch
#     unverändert. Regel: geändert seit dem Stand sind *.sh, *.zsh, *.py (tests/ und
#     Hauptordner) und .github/workflows/*; eine .md „beschreibt“ sie, wenn der
#     Dateiname (Basisname) im Text vorkommt. extension/ und chrome/ zählen nicht
#     (sie ändern sich täglich, AGENTS.md nennt sie ohnehin);
#  3. Vollprüfung aller .md am ersten Samstag im Monat oder wenn
#     ~/halo-nacht/DOKU-VOLL existiert (der Lauf löscht sie nach der Prüfung);
#  4. überspringen nur, wenn nichts davon zutrifft.
# Takt (Maintainer 9.12.2026, „ich folge all deinen empfehlungen“, Empfehlung 2 des directors, ENTSCHEIDUNGEN.md
# „9.12.2026: Vier Entscheidungen zur Fable-md-Prüfung“): Der Dienst at.halo-spaces.dokupruefung startet wie bisher
# nur samstags 08:00 (director 10.12.2026: kein Umbau auf täglich); dann gelten 1–4. An den übrigen Tagen startet
# die Tagesroutine in ihrer ersten Runde doku_vorziehen (unten), und die Prüfung läuft nur vorgezogen, wenn AGENTS.md oder ENTSCHEIDUNGEN.md seit der Marke um
# mehr als DOKU_VORZIEHEN_ZEILEN (150) Zeilen gewachsen sind (je Datei; gezählt werden die hinzugekommenen Zeilen
# laut git diff --numstat, damit das Auslagern abgeschlossener Monate den Zuwachs nicht verdeckt – Deutung dieser
# Umsetzung), oder wenn DOKU-VOLL existiert; sonst Rückgabe 2 (still, kein Bericht, keine Zeile in
# uebersprungen.log). Ohne bekannten Stand wartet ein Werktag auf den Samstag.
# Stand: Commit von main nach der letzten fertigen Prüfung in
# ~/halo-aufgaben/doku-pruefung.stand. Setzt DOKU_STAND, DOKU_GEAENDERT (.md
# geändert), DOKU_SKRIPTE (Skripte geändert, die eine .md nennt), DOKU_BETROFFEN
# (.md, die sie nennen, ohne die schon geänderten) und DOKU_VOLL (1 = Vollprüfung).
DOKU_STAND_DATEI=${HALO_DOKU_STAND:-$HOME/halo-aufgaben/doku-pruefung.stand}
DOKU_VOLL_DATEI=${HALO_DOKU_VOLL:-$HOME/halo-nacht/DOKU-VOLL}
DOKU_VORZIEHEN_ZEILEN=${HALO_DOKU_VORZIEHEN:-150}
DOKU_GEAENDERT=() DOKU_SKRIPTE=() DOKU_BETROFFEN=() DOKU_STAND= DOKU_VOLL= DOKU_VORGEZOGEN=
# doku_zuwachs <Datei>: hinzugekommene Zeilen seit DOKU_STAND (größerer Wert aus main und origin/main)
doku_zuwachs() {
  local r n max=0
  for r in main origin/main; do
    n=$(git -C $REPO diff --numstat $DOKU_STAND $r -- $1 2>/dev/null | awk '{s += $1} END {print s + 0}')
    (( n > max )) && max=$n
  done
  print $max
}
# Rückgabe 0 = prüfen (Grund auf stdout), 1 = Samstag ohne Arbeit (übersprungen, mit Bericht),
# 2 = Werktag ohne Auslöser (still). Heute für Proben: HALO_DOKU_DATUM=JJJJ-MM-TT.
doku_geaendert() {
  local a b c f mds z grund=() heute=${HALO_DOKU_DATUM:-$(date +%F)} tag tm vor=()
  tag=$(date -j -f %F $heute +%u) tm=$(date -j -f %F $heute +%d)
  DOKU_GEAENDERT=() DOKU_SKRIPTE=() DOKU_BETROFFEN=() DOKU_STAND= DOKU_VOLL= DOKU_VORGEZOGEN=
  git -C $REPO fetch -q origin 2>/dev/null
  if [[ -e $DOKU_VOLL_DATEI ]]; then DOKU_VOLL=1; grund+=("Vollprüfung ($DOKU_VOLL_DATEI)")
  elif (( tag == 6 && 10#$tm <= 7 )); then DOKU_VOLL=1; grund+=("Vollprüfung (erster Samstag im Monat)"); fi
  [[ -r $DOKU_STAND_DATEI ]] && DOKU_STAND=$(<$DOKU_STAND_DATEI)
  if ! { [[ -n $DOKU_STAND ]] && git -C $REPO cat-file -e "${DOKU_STAND}^{commit}" 2>/dev/null }; then
    DOKU_STAND=
    if (( tag != 6 )) && [[ -z $DOKU_VOLL ]]; then print "kein Samstag, kein bekannter Stand der letzten Prüfung: Vollprüfung am Samstag"; return 2; fi
    DOKU_VOLL=1; print "kein bekannter Stand der letzten Prüfung, alle .md-Dateien"; return 0
  fi
  # Werktag: nur vorgezogen bei Zuwachs über der Schwelle (oder mit DOKU-VOLL)
  if (( tag != 6 )) && [[ -z $DOKU_VOLL ]]; then
    for f in AGENTS.md ENTSCHEIDUNGEN.md; do
      z=$(doku_zuwachs $f)
      (( z > DOKU_VORZIEHEN_ZEILEN )) && vor+=("$f +$z Zeilen") || mds+=("$f +$z")
    done
    if (( ! $#vor )); then
      print -r -- "kein Samstag und kein Zuwachs über $DOKU_VORZIEHEN_ZEILEN Zeilen seit ${DOKU_STAND[1,7]} (${(j:, :)mds})"
      return 2
    fi
    DOKU_VORGEZOGEN=1; grund+=("vorgezogen: ${(j:, :)vor} seit ${DOKU_STAND[1,7]} (Schwelle $DOKU_VORZIEHEN_ZEILEN)")
    mds=()
  fi
  a=$(git -C $REPO diff --name-only $DOKU_STAND main 2>/dev/null) || { DOKU_STAND=; DOKU_VOLL=1; print "Vergleich gescheitert, im Zweifel alle .md-Dateien"; return 0 }
  b=$(git -C $REPO diff --name-only $DOKU_STAND origin/main 2>/dev/null)
  c=(${(f)"$(print -r -- $a$'\n'$b | sort -u | sed '/^$/d')"})
  DOKU_GEAENDERT=(${(M)c:#*.md})
  DOKU_GEAENDERT=(${DOKU_GEAENDERT:#extension/vendor/*})
  for f in ${(M)c:#(*.sh|*.zsh|*.py|.github/workflows/*)}; do
    [[ $f == extension/* ]] && continue
    mds=(${(f)"$(git -C $REPO grep -l -F -- ${f:t} main -- '*.md' ':(exclude)extension/vendor' 2>/dev/null | sed 's/^main://')"})
    (( $#mds )) || continue
    DOKU_SKRIPTE+=($f)
    DOKU_BETROFFEN+=($mds)
  done
  DOKU_BETROFFEN=(${${(u)DOKU_BETROFFEN}:|DOKU_GEAENDERT})
  (( $#DOKU_GEAENDERT )) && grund+=("$#DOKU_GEAENDERT geänderte .md seit ${DOKU_STAND[1,7]}: ${(j:, :)DOKU_GEAENDERT[1,6]}${${DOKU_GEAENDERT[7]}:+, …}")
  (( $#DOKU_SKRIPTE )) && grund+=("$#DOKU_SKRIPTE geänderte Skripte, die eine .md nennt (${(j:, :)DOKU_SKRIPTE[1,4]}${${DOKU_SKRIPTE[5]}:+, …}), betrifft ${(j:, :)DOKU_BETROFFEN[1,4]}${${DOKU_BETROFFEN[5]}:+, …}")
  if (( $#grund )); then print -r -- ${(j:; :)grund}; return 0; fi
  print "keine .md und keine beschriebenen Skripte geändert seit ${DOKU_STAND[1,7]}, keine Vollprüfung fällig"
  return 1
}
# Punkte für den director im Bericht der Doku-Prüfung (Maintainer 9.12.2026, Entscheidung 3: Widersprüche zwischen
# Regeln und alles mit Ermessen gehen als Bericht an den director): nummerierte Zeilen im Abschnitt
# „## Für den director“. doku_director_punkte <Bericht> → Anzahl auf stdout (0 ohne Abschnitt)
doku_director_punkte() {
  [[ -r $1 ]] || { print 0; return }
  awk '/^## /{ab = ($0 ~ /^## Für den director/)} ab && /^[0-9]+\. /{n++} END {print n + 0}' $1
}
doku_stand_merken() {   # nach einer fertigen Prüfung (auch mit eigenen Commits)
  mkdir -p ${DOKU_STAND_DATEI:h}
  git -C $REPO rev-parse main > $DOKU_STAND_DATEI 2>/dev/null
}

# Vorgezogene Doku-Prüfung an Werktagen (director 10.12.2026: kein Umbau des LaunchAgent, die Tagesroutine löst in
# ihrer ersten Runde aus und wartet nicht auf die Prüfung). Auslöser ist doku_geaendert (oben, dieselbe Regel wie in
# wochenpruefung.sh --doku, kein zweites Auslöse-Skript). Startet <Skript> --doku <Repo> abgekoppelt (fork, setsid:
# eigene Sitzung, überlebt das Ende der Tagesroutine, launchd beendet sie nicht mit deren Prozessgruppe) und kehrt
# sofort zurück. Nicht gestartet wird: samstags (das macht der LaunchAgent, unverändert), wenn die Doku-Prüfung schon
# läuft (lebende Sperrdatei doku.lock oder Prozess „… wochenpruefung.sh --doku“), wenn sie heute schon vorgezogen
# gestartet wurde (Marke <Nacht-Ordner>/<Tag>-doku-vorgezogen.gestartet) und ohne Auslöser (Rückgabe 2).
#   doku_vorziehen <Skript> <Repo> [<Nacht-Ordner>]   Ausgabe eine Zeile; Rückgabe 0 = gestartet, 1 = nicht gestartet
# Proben: HALO_DOKU_DATUM (Tag), HALO_DOKU_PGREP_MUSTER (Prozessmuster, ERE).
DOKU_PGREP_MUSTER=${HALO_DOKU_PGREP_MUSTER:-'^[^ ]*zsh [^ ]*wochenpruefung\.sh --doku( |$)'}
doku_vorziehen() {
  local skript=$1 repo=$2 nacht=${3:-$HOME/halo-nacht} heute=${HALO_DOKU_DATUM:-$(date +%F)} marke aus rc p
  marke=$nacht/$heute-doku-vorgezogen.gestartet
  if [[ $(date -j -f %F $heute +%u) == 6 ]]; then
    print "Samstag: startet der LaunchAgent at.halo-spaces.dokupruefung (08:00), nicht die Tagesroutine"; return 1
  fi
  if [[ -e $nacht/doku.lock ]] && kill -0 $(<$nacht/doku.lock) 2>/dev/null; then
    print "läuft schon (PID $(<$nacht/doku.lock), Sperrdatei) – kein zweiter Start"; return 1
  fi
  if p=$(pgrep -f -- "$DOKU_PGREP_MUSTER" | head -1) && [[ -n $p ]]; then
    print "läuft schon (PID $p) – kein zweiter Start"; return 1
  fi
  [[ -e $marke ]] && { print "heute schon vorgezogen gestartet ($(<$marke)) – kein zweiter Start"; return 1 }
  aus=$(mktemp)
  REPO=$repo doku_geaendert > $aus; rc=$?
  local grund=$(<$aus); rm -f $aus
  (( rc == 0 )) || { print -r -- "kein Auslöser – $grund"; return 1 }
  mkdir -p $nacht
  print -r -- "$(date '+%F %T') $grund" > $marke
  python3 -I -c '
import os, sys
if os.fork(): sys.exit(0)
os.setsid()
fd = os.open(sys.argv[1], os.O_WRONLY | os.O_CREAT | os.O_APPEND, 0o644)
os.dup2(fd, 1); os.dup2(fd, 2); os.dup2(os.open(os.devnull, os.O_RDONLY), 0)
os.execvp("zsh", ["zsh"] + sys.argv[2:])' $nacht/$heute-doku-vorgezogen.out $skript --doku $repo ||
    { rm -f $marke; print -r -- "Start gescheitert (python3) – $grund"; return 1 }
  print -r -- "im Hintergrund gestartet (Protokoll ${nacht/#$HOME/~}/$heute-doku.log) – $grund"
  return 0
}

# Nachtlauf: vor dem Start auf Belegung warten (Maintainer 18.11.2026, Wortlaut in ENTSCHEIDUNGEN.md:
# „warum wartet der nachtlauf bei einer laufenden CI nur 90 minuten und startet einfach dann automatisch wenn
# die CI fertig ist?“, dann „ja ich folge deinen empfehlungen“; vorher fest 90 Minuten nur auf die CI).
# Dieselbe Logik nutzt die Wochenprüfung über woche_warten (Maintainer 18.11.2026: „ja die wochenprüfung
# ebenfalls“), nur mit eigener Grenze.
#   nachtlauf_warten <Grenze-Epoch> [<Test-Sekunden>] [<Release-Sekunden>] [<Takt-Sekunden>]
# Rückgabe 0 = frei (starten); 1 = belegt, Grund auf stdout (auslassen). Je Art der Belegung:
#   CI-Lauf auf dem Runner          bis zur Grenze (nachtlauf.sh: 03:30, wochenpruefung.sh: 10:00)
#   Testlauf, Thunderbird, Port     ab dem ersten Sehen höchstens 60 Minuten (Worker, Läufe von Hand)
#   release.sh/publish.sh           ab dem ersten Sehen höchstens 20 Minuten (dauert wenige Minuten)
#   alles andere                    sofort auslassen: andere Claude-Sitzung (Maintainer 4.11.2026, sein
#                                   Lauf geht immer vor), Windows-VM, ungespeicherte Änderungen
#   NL_SITZUNG_BIS=<Epoch> (nur woche_warten): andere Sitzung und ungespeicherte Änderungen warten bis dahin
#                                   (höchstens bis zur Grenze), statt sofort auszulassen (Maintainer-Anordnung
#                                   29.12.2026 „P4“, Wochenplan Entscheidung 9b); der Nachtlauf setzt es nie
# Keine Wartezeit reicht über die Grenze hinaus. Zeit über nl_jetzt(), Takt über sleep (Tests ersetzen beide).
nl_jetzt() { date +%s }
nachtlauf_warten() {
  local grenze=$1 test_max=${2:-3600} rel_max=${3:-1200} takt=${4:-300} grund art bis jetzt
  local -A gesehen
  while true; do
    grund=$(belegt) || return 0
    jetzt=$(nl_jetzt)
    case $grund in
      CI-*) art=ci ;;
      Testlauf*|Thunderbird\ mit\ Marionette*|Marionette-Port*) art=test ;;
      release.sh/publish.sh*) art=release ;;
      Claude-Sitzung*|ungespeicherte\ Änderungen*) [[ -n $NL_SITZUNG_BIS ]] && art=sitzung || { print -r -- $grund; return 1 } ;;
      *) print -r -- $grund; return 1 ;;
    esac
    [[ -z ${gesehen[$art]} ]] && gesehen[$art]=$jetzt
    case $art in
      ci) bis=$grenze ;;
      test) bis=$(( gesehen[test] + test_max )) ;;
      release) bis=$(( gesehen[release] + rel_max )) ;;
      sitzung) bis=$NL_SITZUNG_BIS ;;
    esac
    (( bis > grenze )) && bis=$grenze
    if (( jetzt >= bis )); then
      print -r -- "$grund (gewartet bis $(date -r $bis +%H:%M))"
      return 1
    fi
    [[ -n $LOG ]] && log "warte: $grund"
    sleep $takt
  done
}

# Wochen- und Doku-Prüfung (So bzw. Sa 08:00): vor dem Start warten.
#   woche_warten <Nachtlauf-bis-Epoch> <Grenze-Epoch> [doku] [<Ersatzplatz-Epoch>]
# Rückgabe 0 = starten; 1 = auslassen, Grund auf stdout. Zuerst auf einen noch laufenden Nachtlauf bis
# <Nachtlauf-bis> (09:15, er wird um 09:00 hart beendet). Danach die Wochenprüfung wie der Nachtlauf
# (nachtlauf_warten bis <Grenze>, Maintainer 18.11.2026: „ja die wochenprüfung ebenfalls“; vorher fest
# 90 Minuten nur auf die CI). Die Doku-Prüfung (doku) ändert nur .md-Dateien und testet nichts: CI,
# Testläufe und Windows-VM stören sie nicht. Arbeitet eine andere Claude-Sitzung am Repo (oder liegen ungespeicherte
# Änderungen), wartet sie darauf bis zum Ersatzplatz (4. Argument, Standard die Grenze), statt sofort auszufallen (Maintainer-
# Anordnung 29.12.2026 „P4“, Wochenplan Entscheidung 9b); alles andere lässt sie sofort aus (unverändert). Die Wochenprüfung
# wartet bei einer Sitzung bis zur Grenze.
nachtlauf_aktiv() {
  local l=$HOME/halo-nacht/lauf.lock
  [[ -e $l ]] && kill -0 $(<$l) 2>/dev/null
}
woche_warten() {
  local nacht_bis=$1 grenze=$2 doku=$3 ersatz=${4:-$2} grund
  while nachtlauf_aktiv && (( $(nl_jetzt) < nacht_bis )); do
    [[ -n $LOG ]] && log "warte: Nachtlauf"
    sleep 300
  done
  nachtlauf_aktiv && { print Nachtlauf; return 1 }
  if [[ -n $doku ]]; then
    while true; do
      grund=$(belegt) || return 0
      [[ $grund == (CI-*|Testlauf*|Thunderbird\ mit\ Marionette|Marionette-Port*|Lauf\ in\ der\ Windows-VM) ]] && return 0
      if [[ $grund == (Claude-Sitzung*|ungespeicherte\ Änderungen*) ]] && (( $(nl_jetzt) < ersatz )); then
        [[ -n $LOG ]] && log "warte: $grund"
        sleep 300
        continue
      fi
      print -r -- $grund
      return 1
    done
  fi
  NL_SITZUNG_BIS=$grenze nachtlauf_warten $grenze
}
