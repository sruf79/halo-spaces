#!/bin/zsh
# Board nach dem Release: offene Einträge der Aufgabenliste, deren Änderung im eben veröffentlichten Release steckt,
# auf Done setzen und archivieren (Maintainer 18.11.2026: „bitte hier einen opus oder fable agenten einen automatismus
# für das automatische schliessen von tasks nach einem release erstellen lassen“). Anlass: 138 offene Einträge, viele
# längst veröffentlicht; publish.sh schloss nur GitHub-Issues, Done setzte nur, „wer pusht und die CI prüft“.
# Ohne Claude, nur git, jq, python3 und tests/board.sh. Läuft nur auf neon. publish.sh ruft es nach den Issues und PRs
# auf (alle Release-Wege enden dort: Nachtlauf, release-unter-tage.sh, zwischen-release.zsh); Fehler halten das Release
# nie auf (Aufruf mit || true, Zeile im Release-Bericht).
#
#   tests/board-nach-release.zsh [--probe] <version>
#     prüft alle offenen Einträge mit „committet“-Notiz gegen alle Releases bis v<version> (Tag noch nicht lokal: HEAD);
#     --probe zeigt nur, was geschähe (schreibt weder Board noch Stand-Datei noch Protokoll, keine Meldung)
#
# Zuordnung (nie über Textähnlichkeit):
#   - Commit-Hash (7 bis 40 Zeichen) in einem Absatz des Eintrags mit „committet“; Lage: „bereich“ (in diesem Release),
#     „frueher“ (früheres Release, auch als gleicher Patch nach Rebase oder Cherry-Pick, git patch-id über die letzten 2000
#     Commits), „main“ (auf origin/main, noch in keinem Release), „fremd“ (nicht auf main)
#   - „(GitHub #n)“ in der Commit-Nachricht und „GitHub #n“ bzw. „GitHub-Issue #n“ im Titel des Eintrags
# Schließweg (Fable-Plan 20.12.2026 „Fertige Einträge, die offen bleiben“; kein Zweifel bleibt ohne Status: das Skript
# schließt nur Belegtes, Urteile fällt der Entscheid-Schritt tests/aufraeumen-nach-release.zsh, Überfälliges der director).
# Ausgang je Fall:
#   - Commit in einem Release, nichts offen: Notiz „erledigt in|bis vX.Y.Z (<Hash>), automatisch geschlossen“, Done
#   - Design, „zur Abnahme“ ohne späteres „abgenommen“: Status „Wartet auf Prüfung“ (Abnahme je Lauf), Stand-Datei Art
#     abnahme, Frist BNR_FRIST_TAGE (Standard 3) ab Datum in der Notiz, sonst Stand-Datei, sonst Zweifel-Protokoll, sonst heute
#   - „Abnahme: Rest“ oder „Abnahme: Mangel“ nach „zur Abnahme“: kein Zweifel (der Eintrag ist für den Bau wählbar)
#   - Reihe n/m (nicht bei Titeln „Tests: …“): Notiz „Schritt n in vX.Y.Z enthalten“, dann „Wartet auf OK“
#   - ohne Treffer, In Progress oder Wartet auf Prüfung mit „committet“-Absatz: alle Commits auf main → „Wartet auf
#     Prüfung“ (wartet auf das Release); sonst nach BNR_FRIST_TAGE (statusSeit) Notiz „zurück auf Todo: …“, Status Todo,
#     ohne Fehlversuch
#   - Klammer („(Teil von <Kurz-ID>)“ in Titeln der Teile): kein offener Teil mehr, mindestens einer im Archivverzeichnis,
#     keine offene Abnahme → Notiz „alle Teile erledigt, automatisch geschlossen“, Done
#   - Zweifel (Teil-Fix, Revert ohne späteren Vermerk „Fehlversuch“/„zurückgenommen“, Todo mit letztem Vermerk
#     „committet“, offener Rest oder offene Frage, neuere Arbeit nicht auf main): Stand-Datei Art entscheid
#     (Entscheid-Schritt), Zeile im Zweifel-Protokoll (nur Protokoll, je Version einmal)
#   - nie angefasst: Wartet auf OK, Pausiert (nur gezählt), Fehlgeschlagen (eigener Weg, tests/fehlversuch.zsh)
# Stand-Datei ~/halo-aufgaben/board-offen.tsv (HALO_BNR_STAND), bei jedem echten Lauf neu: „<id>\t<abnahme|entscheid>\t<seit>\t
# <Grund>\t<Hash>\t<Titel>“ (seit aus der alten Datei, sonst heute). Zeilen älter als die Frist: AUFTRAG an den director.
# Board nicht lesbar: nichts schließen, Meldung an neon (an_neon), Exitcode 1. Idempotent: geschlossene Einträge sind
# archiviert, Notizen und Zweifel-Zeilen stehen je Version nur einmal da (zweiter Lauf tut nichts).
# Zum Proben: HALO_REPO (Checkout), HALO_BNR_BOARD (Befehl statt „zsh tests/board.sh“), HALO_BNR_ZWEIFEL (Datei),
# HALO_BNR_STAND (Stand-Datei), HALO_ARCHIV (Archivverzeichnis), HALO_BNR_LOG (Protokoll), HALO_BNR_HEUTE (Datum),
# BNR_FRIST_TAGE, HALO_PUSH_TROCKEN=1 (an_neon nur ausgeben). Test: zsh tests/board_nach_release_test.zsh.
emulate -L zsh
setopt pipe_fail
HIER=${0:A:h}
REPO=${HALO_REPO:-${HIER:h}}
BOARD_CMD=(${=${HALO_BNR_BOARD:-zsh $HIER/board.sh}})
ZWEIFEL=${HALO_BNR_ZWEIFEL:-$HOME/halo-aufgaben/board-nach-release-zweifel.md}
STAND=${HALO_BNR_STAND:-$HOME/halo-aufgaben/board-offen.tsv}
ARCHIV=${HALO_ARCHIV:-$HOME/halo-aufgaben/archiv.md}
FRIST=${BNR_FRIST_TAGE:-3}   # Tage (Maintainer 20.12.2026: „Ja ich bin mit m1, m2 und m3 einverstanden“, M3: 3 statt 7)
[[ $FRIST == <-> ]] || FRIST=3
LOG=${HALO_BNR_LOG:-$HOME/halo-nacht/board-nach-release.log}
mkdir -p ${LOG:h} 2>/dev/null || LOG=/dev/null
source $HIER/lauf-hilfen.zsh   # log, an_neon
PROBE=
while [[ $1 == --* ]]; do
  case $1 in
    --probe) PROBE=1 ;;
    *) print -u2 "Aufruf: ${0:t} [--probe] <version>"; exit 2 ;;
  esac
  shift
done
VERSION=$1
[[ $VERSION == <->.<->.<-> ]] || { print -u2 "Aufruf: ${0:t} [--probe] <version>"; exit 2 }
cd $REPO || { print "Board nach Release: kein Checkout unter $REPO, nichts geschlossen"; exit 1 }

melde() {   # <Grund> – nichts geschlossen; an neon (nicht im Probelauf)
  print -r -- "Board nach Release: $1, nichts geschlossen"
  log "v$VERSION $1"
  [[ -n $PROBE ]] || an_neon "[board-nach-release] v$VERSION: $1. Nichts geschlossen; bitte nachholen mit: zsh tests/board-nach-release.zsh $VERSION (erst --probe)." board-nach-release \
    || log "an neon nicht zugestellt"
  exit 1
}

# --- Bereich des Release ---
git fetch -q --tags origin 2>/dev/null || true
BIS=v$VERSION
if git rev-parse -q --verify "$BIS^{commit}" >/dev/null; then
  VON=$(git tag -l 'v[0-9]*' --sort=-v:refname | grep -A1 -x "$BIS" | sed -n 2p)
else
  BIS=HEAD VON=$(git tag -l 'v[0-9]*' --sort=-v:refname | head -1)
fi
[[ -n $VON ]] || melde "kein Release-Tag vor v$VERSION"

T=$(mktemp -d) || melde "kein Zwischenordner"
trap 'rm -rf $T' EXIT
# Commits: <sha>\x1f<Betreff>\x1f<zurückgenommene Commits>
git log --format='%H%x1f%s%x1f%b%x1e' $VON..$BIS > $T/log || melde "git log $VON..$BIS gescheitert"
python3 -I -c '
import re, sys
for rec in open(sys.argv[1], encoding="utf-8", errors="replace").read().split("\x1e"):
    f = rec.strip("\n").split("\x1f")
    if len(f) < 3: continue
    rev = " ".join(re.findall(r"This reverts commit ([0-9a-f]{7,40})", f[2]))
    print("\x1f".join([f[0].strip(), f[1], rev]))
' $T/log > $T/commits || melde "Commits nicht lesbar"
# Patch-ids der letzten 2000 Commits bis zum Release (gleicher Patch nach Rebase oder Cherry-Pick, auch aus früheren Releases)
git log -p --no-merges -2000 $BIS | git patch-id --stable > $T/patchids 2>/dev/null || : > $T/patchids
# Vergleichsstand „main“: origin/main, sonst HEAD
MAIN=$(git rev-parse -q --verify origin/main 2>/dev/null || git rev-parse HEAD)

# --- Board einmal laden ---
"${BOARD_CMD[@]}" export > $T/board.json 2>$T/board.err || melde "Board nicht lesbar ($(head -c 200 $T/board.err | tr '\n' ' ' | sed 's/FEHLER: *//g'))"   # (kein „FEHLER“ im Release-Bericht: der Morgenbrief hielte das Release für gescheitert)
jq -e '.items | type == "array"' $T/board.json >/dev/null 2>&1 || melde "Board nicht lesbar (Export ohne items)"

# --- Zuordnung (reine Auswertung, nichts geschrieben) ---
# Ausgabe je Eintrag: <Art> \t id \t Hash \t Titel \t Grund bzw. Schritt \t Status \t Seit; Art schliessen|reihe|zweifel|
# abnahme|pruefung|zurueck|klammer|wartet|okwarten|pausiert
HEUTE=${HALO_BNR_HEUTE:-$(TZ=Europe/Vienna date +%F)}
FRIST=$FRIST HEUTE=$HEUTE MAIN=$MAIN STAND=$STAND ARCHIV=$ARCHIV python3 -I - $T/board.json $T/commits $T/patchids $BIS $VERSION $ZWEIFEL > $T/plan <<'PY' || melde "Auswertung gescheitert"
import datetime as dt, json, os, re, subprocess, sys
board, commits_f, patch_f, bis, version, zweifel_f = sys.argv[1:7]
e = os.environ
heute = dt.date.fromisoformat(e["HEUTE"])
frist = int(e["FRIST"])
main = e["MAIN"]
items = json.load(open(board, encoding="utf-8"))["items"]
def lies(p):
    try: return open(p, encoding="utf-8", errors="replace").read().splitlines()
    except OSError: return []
commits, reverted = [], set()          # neueste zuerst
for z in open(commits_f, encoding="utf-8", errors="replace").read().splitlines():
    sha, subj, rev = (z.split("\x1f") + ["", ""])[:3]
    commits.append((sha, subj))
    reverted.update(rev.split())
im_bereich = {sha: i for i, (sha, _) in enumerate(commits)}
betreff = dict(commits)
patch = {}                             # patch-id → Commit bis zum Release (Commit im Bereich vor früheren)
for z in open(patch_f, encoding="utf-8", errors="replace").read().splitlines():
    p, c = (z.split() + [""])[:2]
    if p and c and (c in im_bereich or p not in patch): patch[p] = c

def git(*a):
    r = subprocess.run(["git", *a], capture_output=True, text=True)
    return r.returncode, r.stdout.strip()
def anc(a, b): return git("merge-base", "--is-ancestor", a, b)[0] == 0

cache = {}
def aufloesen(tok):
    """→ ("bereich", sha) | ("frueher", sha) | ("main", sha) | ("fremd", sha) | ("fremd", None) (kein Commit)"""
    if tok in cache: return cache[tok]
    erg = ("fremd", None)
    rc, sha = git("rev-parse", "-q", "--verify", tok + "^{commit}")
    if rc == 0 and sha:
        if sha in im_bereich: erg = ("bereich", sha)
        elif anc(sha, bis): erg = ("frueher", sha)
        else:
            c = None
            rc, out = git("show", sha)
            if rc == 0:
                p = subprocess.run(["git", "patch-id", "--stable"], input=out + "\n", capture_output=True, text=True).stdout.split()
                if p: c = patch.get(p[0])
            if c: erg = ("bereich" if c in im_bereich else "frueher", c)
            elif anc(sha, main): erg = ("main", sha)
            else: erg = ("fremd", sha)
    cache[tok] = erg
    return erg

def betreff_von(sha):   # Betreff, auch für Commits aus früheren Releases
    if sha not in betreff: betreff[sha] = git("log", "-1", "--format=%s", sha)[1]
    return betreff[sha]
def teil(sha): return re.search(r"teilweise", betreff_von(sha), re.I) is not None
def zurueck(sha):
    if betreff_von(sha).startswith("Revert ") or any(sha.startswith(r) or r.startswith(sha) for r in reverted): return True
    # früherer Commit: im Verlauf bis zum Release zurückgenommen?
    return sha not in im_bereich and git("log", "-1", "--format=%H", "-F", "--grep=This reverts commit " + sha, sha + ".." + bis)[1] != ""

# GitHub-Fixe im Release: n → [sha …] (Teil-Fixe mit Kennzeichen)
gh = {}
for sha, subj in commits:
    for m in re.finditer(r"\(GitHub (#[0-9]+(?:, #[0-9]+)*)(, teilweise)?\)", subj):
        for n in re.findall(r"#([0-9]+)", m.group(1)):
            gh.setdefault(n, []).append(sha)

HEX = re.compile(r"(?<![0-9A-Za-z#])[0-9a-f]{7,40}(?![0-9A-Za-z])")
# Hashes, die nicht der Commit des Eintrags sind (v3.32.0, 19.11.2026: „gepusht 63fa6f5“ in den Notizen des Nachtlaufs
# ist der Stand von main beim Push; 63fa6f5 trug „(GitHub #67, teilweise)“ und machte 24 Einträge zu Teil-Fixen):
#   - „gepusht <Hash>“: Spitze des Pushs, nie der Commit des Eintrags → übergangen
#   - „cherry-pick von <Hash>“: Ursprung auf dem Prüfzweig; außerhalb der Releases kein „weiterer Commit“ → übergangen
PUSH_HASH = re.compile(r"\bgepusht(?:\s+(?:bis|als|mit|auf))?\s*\(?\s*([0-9a-f]{7,40})(?![0-9A-Za-z])", re.I)
PICK_HASH = re.compile(r"\bcherry[- ]pick(?:ed)?(?:\s+(?:von|from|aus))?\s*\(?\s*([0-9a-f]{7,40})(?![0-9A-Za-z])", re.I)
# offener Rest oder offene Frage ab dem Absatz mit dem Treffer: lieber ein Zweifel zu viel als ein Eintrag zu früh zu
# (18.11.2026: „Rest (gemessen, nicht Teil dieses Fixes)“ stand ohne „Offen:“ in einer Notiz)
REST = re.compile(r"\boffen(?:e[nrs]?)?\b|\bRest\b|teilweise|Rückfrage|kein Fix|nicht behoben|nicht gelöst|nicht Teil|noch nicht|bleibt (?:In Progress|Todo)(?!\s+bis\b[^.\n]*\b(?:Release|Windows|CI|Push))", re.I)
# („bleibt In Progress bis grüner Windows-Lauf“ wartet nur auf das Release, das jetzt da ist)
# Ursache nicht belegt, im Titel oder in irgendeiner Notiz (Maintainer 18.12.2026: „bleibt offen, Ursache nur vermutet“):
# solche Einträge (meist „Tests: flackert …“) schließt der Schließweg nie selbst, sie gehen in den Entscheid-Schritt
UNBELEGT = re.compile(r"bleibt offen|nur durch Wiederholung grün|Ursache nur vermutet", re.I)
REIHE = re.compile(r"(?<![0-9/])([0-9]+)/([0-9]+|n)(?![0-9/])(?!\s*(?:px|pt|%|ms))")
def reihe(titel):   # „(2/5)“, „Teil 3/n“ – keine Maße wie „30/24 px“ (n größer als m); „Tests: …“ nie (CI-Kennungen wie „beta 1/4“)
    if re.match(r"Tests\s*:", titel): return None
    for m in REIHE.finditer(titel):
        if m.group(2) == "n" or int(m.group(1)) <= int(m.group(2)): return m.group(1)
    return None
ABN = re.compile(r"zur\s+Abnahme", re.I)
ABG = re.compile(r"abgenommen", re.I)
NACHB = re.compile(r"Abnahme:\s*(?:Rest|Mangel)", re.I)
# letzter Vermerk wie tests/gruppe-waehlen.zsh (dort VERMERK), dazu „Rest:“
VERMERK = re.compile(r"committet|Fehlversuch|zurückgenommen|zurück ohne|zurück auf|ganze Gruppe zurück|ohne Ergebnis|Abnahme:\s*Rest|\bRest:", re.I)
def letzter_vermerk(abs_):
    last = None
    for a in abs_:
        m = VERMERK.search(a)
        if m: last = m.group(0).lower()
    return last
RUECK = re.compile(r"Fehlversuch|zurückgenommen", re.I)
stand_alt = {}
for z in lies(e["STAND"]):
    t = z.split("\t")
    if len(t) >= 3 and re.match(r"\d{4}-\d{2}-\d{2}$", t[2]): stand_alt[t[0]] = t[2]
def datum(s):
    try: return dt.date.fromisoformat(s)
    except (TypeError, ValueError): return None
def abnahme_seit(iid, absatz):
    """Datum, ab dem die Frist läuft: aus der Notiz, sonst Stand-Datei, sonst erstes Auftreten im Zweifel-Protokoll, sonst heute"""
    m = re.search(r"(\d{4})-(\d{2})-(\d{2})", absatz)
    d = m and (m.group(1), m.group(2), m.group(3))
    if not d:
        m = re.search(r"(\d{1,2})\.\s?(\d{1,2})\.\s?(\d{4})", absatz)
        d = m and (m.group(3), m.group(2).zfill(2), m.group(1).zfill(2))
    if not d and iid in stand_alt: d = tuple(stand_alt[iid].split("-"))
    if not d:
        for z in lies(zweifel_f):
            m = re.match(r"- (\d{4}-\d{2}-\d{2}) [0-9:]+ \| v\S+ \| " + re.escape(iid) + r" \|.*Abnahme", z)
            if m: d = tuple(m.group(1).split("-")); break
    try: return dt.date(*map(int, d)) if d else heute
    except ValueError: return heute
def aus(*f): print("\t".join((str(x).replace("\t", " ").replace("\n", " ") or "-") for x in f))   # (nie leer: Tab in IFS fasst leere Felder zusammen)

# Klammern: Kurz-ID (letzte 5 Zeichen) → Teile offen bzw. archiviert
TEIL = re.compile(r"\(Teil von ([A-Za-z0-9_-]{5})\)")
teile_offen, teile_archiv = set(), set()
for it in items:
    for k in TEIL.findall(it.get("title") or ""): teile_offen.add(k)
for z in lies(e["ARCHIV"]):
    f = z.split(" | ")
    if len(f) >= 4:
        for k in TEIL.findall(f[3]): teile_archiv.add(k)

for it in items:
    st = it.get("status") or ""
    if st in ("Done", "Fehlgeschlagen"): continue   # (Fehlgeschlagen: eigener Weg, tests/fehlversuch.zsh)
    iid, titel, body = it.get("id", ""), it.get("title") or "", it.get("body") or ""
    abs_ = [a for a in re.split(r"\n\s*\n", body)]
    za = [i for i, a in enumerate(abs_) if ABN.search(a)]
    abgen = bool(za) and any(ABG.search(a) for a in abs_[za[-1] + 1:])   # abgenommen nach dem letzten „zur Abnahme“
    kurzid = iid[-5:]
    if st not in ("Wartet auf OK", "Pausiert") and kurzid in teile_archiv and kurzid not in teile_offen and not (za and not abgen):
        aus("klammer", iid, "-", titel, "", st, ""); continue
    treffer = {}                       # sha → Absatz-Index (-1: nur über GitHub #n)
    commit_abs = []                    # (Index, [Auflösungen]) aller „committet“-Absätze
    for i, a in enumerate(abs_):
        if not re.search(r"committet", a, re.I): continue
        loes = []
        push = {m.start(1) for m in PUSH_HASH.finditer(a)}; pick = {m.start(1) for m in PICK_HASH.finditer(a)}   # Stellen, nicht Werte
        for m in HEX.finditer(a):      # („committet auf main: X …, gepusht X“: X zählt an der ersten Stelle)
            tok = m.group(0)
            if m.start() in push: continue
            art, sha = aufloesen(tok)
            if art == "fremd" and (tok.isdigit() or m.start() in pick): continue   # Zahlen (Lauf-Nummern) sind keine Hashes
            loes.append((art, sha))
            if art in ("bereich", "frueher"): treffer[sha] = max(treffer.get(sha, -1), i)   # alle Releases zählen
        commit_abs.append((i, loes))
    for n in set(re.findall(r"GitHub(?:-[A-Za-z]+)? #([0-9]+)(?![0-9])", titel, re.I)):
        for sha in gh.get(n, []): treffer.setdefault(sha, -1)
    if not treffer:
        # ohne Treffer nicht mehr still: In Progress bzw. Wartet auf Prüfung mit „committet“-Absatz
        if st not in ("In Progress", "Wartet auf Prüfung") or not commit_abs: continue
        res = [(art, sha) for _, loes in commit_abs for art, sha in loes if sha]
        if res and all(art == "main" for art, _ in res):
            aus("pruefung", iid, res[-1][1][:7], titel, "alle Commits auf main, wartet auf das Release", st, ""); continue
        seit = it.get("statusSeit")
        try: seit = dt.datetime.fromisoformat(seit.replace("Z", "+00:00")).date() if seit else None
        except ValueError: seit = None
        if seit and (heute - seit).days > frist:
            fr = [sha for art, sha in res if art == "fremd"]
            h = fr[0][:7] if fr else "-"
            aus("zurueck", iid, h, titel, "Commit %s liegt seit %s nicht auf main" % (h if fr else "(ohne Hash)", seit.isoformat()), st, "")
        continue
    neu = min(treffer, key=lambda s: (im_bereich.get(s, len(im_bereich)), s))   # neuester Treffer (Release vor früher)
    kurz = neu[:7]
    if st == "Wartet auf OK": aus("okwarten", iid, kurz, titel, "", st, ""); continue
    if st == "Pausiert": aus("pausiert", iid, kurz, titel, "", st, ""); continue   # (22.11.2026: bewusst zurückgestellt, nie schließen)
    # Abnahme-Urteil Rest oder Mangel nach dem letzten „zur Abnahme“: kein Zweifel, der Eintrag ist für den Bau wählbar
    if za and not abgen and any(NACHB.search(a) for a in abs_[za[-1] + 1:]): continue
    # Todo: nur ein Zweifel, wenn der letzte Vermerk „committet“ ist (sonst arbeitet der Bau daran)
    if st == "Todo" and letzter_vermerk(abs_) != "committet": continue
    # Design-Einträge: „zur Abnahme“ ohne spätere „abgenommen“ → Wartet auf Prüfung (Abnahme je Lauf), Frist BNR_FRIST_TAGE
    if za and not abgen:
        seit = abnahme_seit(iid, abs_[za[-1]])
        if (heute - seit).days > frist: grund = "Abnahme überfällig, seit %s" % seit.isoformat()
        else: grund = "Abnahme steht aus (zur Abnahme seit %s, Frist bis %s)" % (seit.isoformat(), (seit + dt.timedelta(days=frist)).isoformat())
        aus("abnahme", iid, kurz, titel, grund, st, seit.isoformat())
        continue
    j = max(treffer.values())
    if j < 0: j = max([i for i, _ in commit_abs] or [len(abs_) - 1])
    grund, wartet = None, False
    if any(teil(s) for s in treffer): grund = "Teil-Fix („teilweise“ im Commit)"
    elif any(zurueck(s) for s in treffer):
        if any(RUECK.search(a) for a in abs_[j + 1:]): continue   # Rücknahme schon vermerkt (Fehlversuch bzw. zurückgenommen)
        grund = "Commit zurückgenommen (Revert)"
    elif UNBELEGT.search(titel) or any(UNBELEGT.search(a) for a in abs_): grund = "Ursache nicht belegt (bleibt offen, nur durch Wiederholung grün oder Ursache nur vermutet)"
    elif st not in ("In Progress", "Wartet auf Prüfung"): grund = "Status %s trotz Commit im Release" % (st or "leer")   # (Wartet auf Prüfung seit 20.12.2026: gebaut, schließt wie In Progress)
    elif any(REST.search(a) for a in abs_[j:] if not re.match(r"\s*abgenommen", a, re.I)): grund = "offener Rest oder offene Frage in der Notiz"
    else:
        for i, loes in commit_abs:
            if i <= j: continue
            if not loes or any(art == "fremd" for art, _ in loes):
                grund = "neuere Arbeit nach dem Treffer (Commit nicht auf main)"; break
            if any(art == "main" for art, _ in loes): wartet = True
        if grund is None:
            gleich = [art for i, loes in commit_abs if i == j for art, _ in loes]
            if "fremd" in gleich: grund = "weiterer Commit im selben Absatz nicht auf main"
            elif "main" in gleich: wartet = True
    if grund: aus("zweifel", iid, kurz, titel, grund, st, stand_alt.get(iid, heute.isoformat())); continue
    if wartet: aus("wartet", iid, kurz, titel, "neuere Arbeit auf main, wartet auf das Release", st, ""); continue
    n = reihe(titel)
    if n:
        if ("Schritt %s in v%s enthalten" % (n, version)) not in body: aus("reihe", iid, kurz, titel, n, st, "")
        continue
    frueher = neu not in im_bereich
    da = ("erledigt %s v%s" % (frueher and "bis" or "in", version)) in body
    aus("schliessen", iid, kurz, titel, da and "notiz-da" or frueher and (abgen and "frueher-abg" or "frueher") or "", st, "")
PY

# --- Ausführen bzw. zeigen ---
typeset -i ZU=0 REI=0 ZW=0 OKW=0 PAU=0 FEHL=0 ABL=0 WREL=0 ZUR=0 KLA=0
typeset -a FEHLTEXT STANDZ
schreibe() {   # board.sh-Aufruf; Fehler zählen (Warteschlange: Warnung, board.sh trägt später nach)
  local err
  err=$("${BOARD_CMD[@]}" "$@" 2>&1 >/dev/null) || { FEHL+=1; FEHLTEXT+=("$1 $2: ${${err//$'\n'/ }[1,120]}"); return 1 }
  [[ $err == *Warteschlange* ]] && print -r -- "  (Warteschlange: $1 $2, board.sh trägt nach)"
  return 0
}
protokoll() {   # Zeile im Zweifel-Protokoll, je Version und Eintrag einmal (nur Protokoll, Morgenbrief liest die Stand-Datei)
  [[ -z $PROBE ]] && ! grep -qF "| v$VERSION | $id |" $ZWEIFEL 2>/dev/null \
    && mkdir -p ${ZWEIFEL:h} && print -r -- "- $DATUM | v$VERSION | $id | $titel | $extra ($hash)" >> $ZWEIFEL
}
DATUM=$(TZ=Europe/Vienna date '+%F %H:%M')
while IFS=$'\t' read -r art id hash titel extra st seit; do
  case $art in
    okwarten) OKW+=1; print -r -- "unberührt (Wartet auf OK): $id $titel" ;;
    pausiert) PAU+=1; print -r -- "unberührt (Pausiert): $id $titel" ;;
    zweifel)
      ZW+=1; print -r -- "Zweifel: $id $titel – $extra"
      STANDZ+=("$id"$'\t'entscheid$'\t'$seit$'\t'$extra$'\t'$hash$'\t'$titel)
      protokoll ;;
    abnahme)
      ZW+=1; print -r -- "Zweifel: $id $titel – $extra"
      STANDZ+=("$id"$'\t'abnahme$'\t'$seit$'\t'$extra$'\t'$hash$'\t'$titel)
      protokoll
      if [[ $st != "Wartet auf Prüfung" ]]; then
        if [[ -n $PROBE ]]; then print -r -- "würde auf Wartet auf Prüfung setzen (Abnahme): $id $titel"
        else schreibe status $id pruefung && print -r -- "Wartet auf Prüfung (Abnahme): $id $titel"; fi
      fi ;;
    pruefung|wartet)
      WREL+=1
      if [[ $art == pruefung && $st == "In Progress" ]]; then
        if [[ -n $PROBE ]]; then print -r -- "würde auf Wartet auf Prüfung setzen (wartet auf Release): $id $titel ($hash)"
        else schreibe status $id pruefung && print -r -- "Wartet auf Prüfung (wartet auf Release): $id $titel ($hash)"; fi
      else print -r -- "wartet auf Release: $id $titel ($hash) – $extra"; fi ;;
    zurueck)
      ZUR+=1
      if [[ -n $PROBE ]]; then print -r -- "würde zurück auf Todo: $id $titel – $extra"
      else schreibe notiz $id "zurück auf Todo: $extra (nach Release v$VERSION, automatisch, ohne Fehlversuch)" \
        && schreibe status $id todo && print -r -- "zurück auf Todo: $id $titel – $extra"; fi ;;
    klammer)
      KLA+=1
      if [[ -n $PROBE ]]; then print -r -- "würde Klammer schließen: $id $titel"
      else schreibe notiz $id "alle Teile erledigt, automatisch geschlossen (nach Release v$VERSION)" \
        && schreibe status $id done && print -r -- "Klammer geschlossen: $id $titel"; fi ;;
    reihe)
      REI+=1
      if [[ -n $PROBE ]]; then print -r -- "würde Reihe vermerken (Schritt $extra) und auf Wartet auf OK setzen: $id $titel"
      else schreibe notiz $id "Schritt $extra in v$VERSION enthalten ($hash), automatisch vermerkt; nächster Schritt nach OK" \
        && schreibe status $id ok && print -r -- "Reihe vermerkt (Schritt $extra), Wartet auf OK: $id $titel"; fi ;;
    schliessen)
      ZU+=1
      if [[ -n $PROBE ]]; then print -r -- "würde schließen: $id $titel ($hash)"; continue; fi
      if [[ $extra == frueher-abg ]]; then schreibe notiz $id "erledigt bis v$VERSION ($hash, nach Abnahme), automatisch geschlossen" || continue
      elif [[ $extra == frueher ]]; then schreibe notiz $id "erledigt bis v$VERSION ($hash), automatisch geschlossen" || continue
      elif [[ $extra != notiz-da ]]; then schreibe notiz $id "erledigt in v$VERSION ($hash), automatisch geschlossen" || continue; fi
      schreibe status $id done $hash && { print -r -- "geschlossen: $id $titel ($hash)"; log "v$VERSION geschlossen $id ($hash)" }
      # Ablauf-Einträge brauchen eine Zeile in ablauf-aenderungen.json (K2i2w, Maintainer 15.12.2026): fehlt sie, Hinweis im Bericht
      if [[ $titel == Ablauf(:| )* ]] && ! grep -qF -- "${hash[1,7]}" ${HALO_BNR_ABLAUF:-$HOME/halo-aufgaben/ablauf-aenderungen.json} 2>/dev/null; then
        ABL+=1; print -r -- "Hinweis: Ablauf-Eintrag $id $titel ($hash) auf Done ohne Zeile in ~/halo-aufgaben/ablauf-aenderungen.json – nachtragen"
      fi ;;
  esac
done < $T/plan
# Stand-Datei: bei jedem echten Lauf ganz neu (abnahme | entscheid), überfällige Zeilen als AUFTRAG an den director
zmodload zsh/datetime
typeset -a UEBER
typeset -i h0
strftime -r -s h0 '%Y-%m-%d' $HEUTE 2>/dev/null || h0=$EPOCHSECONDS
for z in $STANDZ; do
  typeset -i s0=0
  strftime -r -s s0 '%Y-%m-%d' ${${(ps:\t:)z}[3]} 2>/dev/null || continue
  (( (h0 - s0) / 86400 > FRIST )) && UEBER+=("${${(ps:\t:)z}[6]} (${${(ps:\t:)z}[2]}, seit ${${(ps:\t:)z}[3]})")
done
if [[ -z $PROBE ]]; then
  { mkdir -p ${STAND:h} && print -rl -- $STANDZ > $STAND.neu && mv -f $STAND.neu $STAND } 2>/dev/null \
    || { FEHL+=1; FEHLTEXT+=("Stand-Datei $STAND nicht geschrieben") }
fi
SUMME="Board nach Release v$VERSION ($VON..$BIS): ${PROBE:+Probe, }geschlossen $ZU, Reihen vermerkt $REI, Zweifel $ZW, Wartet auf OK unberührt $OKW"
(( PAU )) && SUMME+=", Pausiert unberührt $PAU"
(( WREL )) && SUMME+=", wartet auf Release $WREL"
(( ZUR )) && SUMME+=", zurück auf Todo $ZUR"
(( KLA )) && SUMME+=", Klammern $KLA"
(( ${#UEBER} )) && SUMME+=", über der Frist $#UEBER"
(( ABL )) && SUMME+=", Ablauf ohne Zeile in ablauf-aenderungen.json $ABL"
(( FEHL )) && SUMME+=", nicht geschrieben $FEHL"
print -r -- $SUMME
log $SUMME
if (( ${#UEBER} )) && [[ -z $PROBE ]]; then
  HALO_NEON_SITZUNG=director an_neon "AUFTRAG: Board nach Release v$VERSION: ${#UEBER} Einträge seit über $FRIST Tagen ohne Ausgang: ${(j:; :)UEBER[1,10]}${${UEBER[11]:+; …}:-}. Bitte entscheiden (schließen, Rest neu, Abnahme anstoßen); Liste: $STAND" board-nach-release \
    || log "an den director nicht zugestellt"
fi
if (( FEHL )); then
  an_neon "[board-nach-release] v$VERSION: $FEHL Schreibvorgänge im Board gescheitert: ${(j:; :)FEHLTEXT}. Bitte prüfen (zweiter Lauf mit zsh tests/board-nach-release.zsh $VERSION holt Fehlendes nach)." board-nach-release \
    || log "an neon nicht zugestellt"
  exit 1
fi
exit 0
