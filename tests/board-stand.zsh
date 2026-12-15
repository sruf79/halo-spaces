#!/bin/zsh
# Stand-Abgleich ohne Claude (Board-Pflege, Maintainer 8.12.2026, ENTSCHEIDUNGEN.md; Fable-Bericht
# ~/halo-director/2026-12-08-fable-board-durchgang.md Vorschlag 1; Termin „engineer-Lauf Opus: (1) Sparmodus-Vorsortierung …“
# Ergänzung Maintainer 8.12. Punkt 1, Kette 1c 14.12.2026). Täglich (tests/morgenbrief.sh) und nach jedem Push auf main
# (Leitstand, „--wenn-neu“) liest das Skript das Board EINMAL (board.sh export, nur lesend), prüft für jede Commit-Kennung
# im Text eines offenen Eintrags, ob sie auf main liegt und in welchem Release, und hält oben im Eintrag genau EINE Zeile
# „Stand <TT.MM.JJJJ>: … [Abgleich]“ aktuell (board.sh stand: ersetzt, hängt nie an). Es schließt nichts, ändert keinen
# Status und sagt nie „erledigt“, nur „auf main“ (ein Teil-Fix sieht aus wie fertig). Board-IDs kommen nie in Commits.
# Eine Stand-Zeile von Hand (ohne „[Abgleich]“) oben bleibt stehen; ist sie älter als der neueste Commit des Eintrags auf
# main, wird der Eintrag auffällig („Stand-Zeile von Hand veraltet“).
# Auffällige Einträge (für den Board-Durchgang, tests/board-durchgang.zsh): ~/halo-nacht/board-auffaellig.txt, je Zeile
# <id><TAB><Gründe, mit „; “ getrennt><TAB><Titel>: In Progress seit über 14 Tagen ohne Commit auf main, Datum im Titel
# abgelaufen, Abnahme wartet seit über 3 Tagen (Commit auf main), Text über 5000 Zeichen, Stand-Zeile von Hand veraltet.
# (App-Commits ohne Eintrag erkennt das Skript nicht: das braucht ein Urteil, Sache des Durchgangs.)
#
#   board-stand.zsh [--trocken] [<Repo>]   Abgleich; --trocken: nichts ans Board, nur Ausgabe „würde: <id> <Zeile>“ und die Datei
#   board-stand.zsh --wenn-neu [<Repo>]    nur wenn origin/main seit dem letzten Lauf neu ist (Stand in board-stand.main), sonst still
# Ausgabe: je geschriebene Zeile „STAND <id>: <Zeile>“, letzte Zeile „PROTOKOLL: …“. Exitcode 0; 2 = Board nicht lesbar.
# Zum Proben: HALO_BS_NACHT, HALO_BS_REPO, HALO_BS_BOARD (JSON wie „board.sh export“), HALO_BS_HEUTE (JJJJ-MM-TT),
# HALO_BS_BOARD_CMD (Befehl statt „zsh tests/board.sh“, bekommt „stand <id> <Text>“), HALO_BS_MAIN (statt origin/main),
# HALO_BS_REMOTE_SHA (statt git ls-remote). Test: zsh tests/board_stand_test.zsh
emulate -L zsh
setopt pipe_fail
export TZ=Europe/Vienna
HIER=${0:A:h}
NACHT=${HALO_BS_NACHT:-${HALO_NACHT_DIR:-$HOME/halo-nacht}}
MODUS=; [[ $1 == --* ]] && { MODUS=$1; shift }
REPO=${HALO_BS_REPO:-${1:-${HIER:h}}}   # (aus ~/.config gestartet: Repo als Argument, sonst wäre ${HIER:h} falsch)
HEUTE=${HALO_BS_HEUTE:-$(date +%F)}
AUFF=${HALO_BS_AUFFAELLIG:-$NACHT/board-auffaellig.txt}
MERK=$NACHT/board-stand.main
TROCKEN=
case $MODUS in
  (--trocken) TROCKEN=1 ;;
  (--wenn-neu)
    sha=${HALO_BS_REMOTE_SHA:-$(git -C $REPO ls-remote origin refs/heads/main 2>/dev/null | cut -c1-40)}
    [[ -n $sha ]] || exit 0
    [[ $sha == "$(cat $MERK 2>/dev/null)" ]] && exit 0
    [[ -n $HALO_BS_REMOTE_SHA ]] || git -C $REPO fetch -q origin main 2>/dev/null
    ;;
  ('') ;;
  (*) print -u2 "Aufruf: ${0:t} [--trocken|--wenn-neu] [<Repo>]"; exit 2 ;;
esac
mkdir -p $NACHT 2>/dev/null
SPERRE=$NACHT/board-stand.lock.d
if ! mkdir $SPERRE 2>/dev/null; then
  if [[ -n $(find $SPERRE -maxdepth 0 -mmin +30 2>/dev/null) ]]; then rm -rf $SPERRE && mkdir $SPERRE || exit 0
  else exit 0; fi
fi
trap 'rm -rf $SPERRE' EXIT

MAIN=${HALO_BS_MAIN:-origin/main}
git -C $REPO rev-parse -q --verify "$MAIN^{commit}" >/dev/null 2>&1 || MAIN=main
BJ=$(mktemp -t bs-board) || exit 1
trap 'rm -rf $SPERRE; rm -f $BJ $BJ.plan' EXIT
if [[ -n $HALO_BS_BOARD ]]; then cat $HALO_BS_BOARD > $BJ 2>/dev/null
else HALO_BOARD_NUR_LESEN=1 zsh $HIER/board.sh export > $BJ 2>/dev/null; fi
if ! jq -e '.items' $BJ >/dev/null 2>&1; then
  print "PROTOKOLL: Stand-Abgleich $HEUTE: Board nicht lesbar, nichts geändert"; exit 2
fi

# Plan ohne Board-Zugriff: je Eintrag „<id>\t<neue Stand-Zeile oder ->“; Auffällige in die Datei
python3 -X utf8 -I - $BJ $REPO $MAIN $HEUTE $AUFF.neu > $BJ.plan <<'PY'
import json, re, subprocess, sys, datetime as dt
bj, repo, main, heute, auff = sys.argv[1:6]
heute_d = dt.date.fromisoformat(heute)
items = json.load(open(bj, encoding="utf-8"))["items"]
STAND = re.compile(r"^Stand (\d{1,2})\.(\d{1,2})\.(\d{4})?[^:\n]{0,40}: ")
HASH = re.compile(r"(?<![0-9A-Za-z])([0-9a-f]{7,40})(?![0-9A-Za-z])")
def git(*a):
    r = subprocess.run(["git", "-C", repo] + list(a), capture_output=True, text=True)
    return r.returncode, r.stdout.strip()
cache = {}
def commit(h):
    """(voller Hash, auf main, Commit-Zeit, erstes Release-Tag) oder None, wenn h kein Commit ist"""
    if h in cache: return cache[h]
    rc, voll = git("rev-parse", "-q", "--verify", h + "^{commit}")
    if rc != 0 or not voll: cache[h] = None; return None
    auf = git("merge-base", "--is-ancestor", voll, main)[0] == 0
    zeit = int(git("log", "-1", "--format=%ct", voll)[1] or 0)
    tag = ""
    if auf:
        tags = git("tag", "--contains", voll, "--list", "v*", "--sort=v:refname")[1].split()
        tag = tags[0] if tags else ""
    cache[h] = (voll, auf, zeit, tag); return cache[h]
def datum_stand(z):
    m = STAND.match(z)
    if not m: return None
    try: return dt.date(int(m.group(3) or heute_d.year), int(m.group(2)), int(m.group(1)))
    except ValueError: return None
TITEL_DATUM = re.compile(r"(?<![\d.])(\d{1,2})\.(\d{1,2})\.(\d{4})?(?![\d])")
grenze14 = heute_d - dt.timedelta(days=14)
auffaellig = []
mit_commit = 0
for it in items:
    if it.get("status") == "Done": continue
    body = it.get("body") or ""
    zeilen = body.split("\n")
    oben = zeilen[0] if zeilen and STAND.match(zeilen[0]) else ""
    rest = "\n".join(zeilen[1:] if oben else zeilen)
    gefunden, gesehen = [], set()
    for h in HASH.findall(rest):
        if not re.search(r"[a-f]", h) or h in gesehen: continue
        gesehen.add(h)
        c = commit(h)
        if c and c[0] not in {g[0] for g in gefunden}: gefunden.append(c)
    auf = sorted([c for c in gefunden if c[1]], key=lambda c: c[2])
    nicht = [c for c in gefunden if not c[1]]
    neu = "-"
    if gefunden:
        mit_commit += 1
        if auf:
            n = auf[-1]
            teile = ["neuester Commit %s auf main %s" % (n[0][:7], ("seit " + n[3].lstrip("v")) if n[3] else "in keinem Release")]
            if len(auf) > 1: teile[0] = "%d Commits auf main, " % len(auf) + teile[0]
        else:
            teile = ["kein Commit auf main"]
        if nicht: teile.append("nicht auf main: " + ", ".join(c[0][:7] for c in nicht[:3]) + (" …" if len(nicht) > 3 else ""))
        if re.search(r"^Rest:", rest, re.M): teile.append("Rest offen")
        abn = ("zur Abnahme" in rest or "wartet auf Abnahme" in rest) and "abgenommen" not in rest
        if abn: teile.append("Abnahme offen")
        zeile = "; ".join(teile) + " [Abgleich]"
        # nur eigene Zeilen ersetzen; eine Zeile von Hand bleibt (sie trägt oft mehr als der Abgleich weiß)
        if not oben or oben.endswith("[Abgleich]"): neu = zeile
    # --- auffällig ---
    g = []
    seit = (it.get("statusSeit") or "")[:10]
    if it.get("status") == "In Progress" and seit and seit <= grenze14.isoformat() and not auf:
        g.append("In Progress seit %s ohne Commit auf main" % seit)
    for m in TITEL_DATUM.finditer(it.get("title") or ""):
        try: d = dt.date(int(m.group(3) or heute_d.year), int(m.group(2)), int(m.group(1)))
        except ValueError: continue
        if d < heute_d: g.append("Datum im Titel abgelaufen (%s)" % m.group(0)); break
    if auf and ("zur Abnahme" in rest or "wartet auf Abnahme" in rest) and "abgenommen" not in rest \
            and dt.date.fromtimestamp(auf[-1][2]) < heute_d - dt.timedelta(days=3):
        g.append("Abnahme wartet seit über 3 Tagen (%s)" % auf[-1][0][:7])
    if len(body) > 5000: g.append("Text über 5000 Zeichen (%d)" % len(body))
    if oben and not oben.endswith("[Abgleich]") and auf:
        d = datum_stand(oben)
        if d and dt.date.fromtimestamp(auf[-1][2]) > d: g.append("Stand-Zeile von Hand veraltet (Commit %s nach %s)" % (auf[-1][0][:7], d.strftime("%d.%m.")))
    if g: auffaellig.append("%s\t%s\t%s" % (it["id"], "; ".join(g), (it.get("title") or "").replace("\t", " ")))
    print("%s\t%s" % (it["id"], neu))
print("#mit_commit\t%d" % mit_commit)
with open(auff, "w", encoding="utf-8") as f:
    f.write("".join(z + "\n" for z in auffaellig))
PY
[[ $? == 0 ]] || { print "PROTOKOLL: Stand-Abgleich $HEUTE: Auswertung gescheitert, nichts geändert"; rm -f $AUFF.neu; exit 1 }
mv $AUFF.neu $AUFF

# Schreiben: board.sh stand setzt „Stand <Datum>: <Text>“ und lässt gleichen Text stehen (kein tägliches Neuschreiben)
BCMD=(${=${HALO_BS_BOARD_CMD:-zsh $HIER/board.sh}})
n=0 g=0 f=0
while IFS=$'\t' read -r id zeile; do
  [[ $id == '#mit_commit' ]] && { n=$zeile; continue }
  [[ $zeile == - || -z $zeile ]] && continue
  alt=$(jq -r --arg i $id '.items[] | select(.id == $i) | (.body // "") | split("\n")[0]' $BJ)
  [[ $alt =~ '^Stand [0-9.]+: (.*)$' && $match[1] == $zeile ]] && continue
  if [[ -n $TROCKEN ]]; then print -r -- "würde: $id Stand: $zeile"; continue; fi
  if $BCMD stand $id "$zeile" >/dev/null 2>&1; then (( g++ )); print -r -- "STAND $id: $zeile"; else (( f++ )); fi
done < $BJ.plan
na=$(grep -c . $AUFF 2>/dev/null)
[[ -z $TROCKEN && -n ${sha:-} ]] && print -r -- $sha > $MERK
[[ -z $TROCKEN && -z ${sha:-} ]] && git -C $REPO rev-parse -q --verify $MAIN 2>/dev/null > $MERK
print -r -- "PROTOKOLL: Stand-Abgleich $HEUTE${TROCKEN:+ (trocken)}: $n Einträge mit Commit-Kennung, $g Stand-Zeile(n) geschrieben$( (( f )) && print -n ", $f gescheitert (Warteschlange von board.sh)"), ${na:-0} auffällig (board-auffaellig.txt)"
exit 0
