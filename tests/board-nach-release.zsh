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
#     prüft alle offenen Einträge gegen alle Releases bis v<version> (Tag noch nicht lokal: HEAD);
#     --probe zeigt nur, was geschähe (schreibt weder Board noch Stand-Datei noch Protokoll, keine Meldung)
#   tests/board-nach-release.zsh --lage
#     nur lesen (OKoEM Schritt 2, Maintainer 27.12.2026): Lage jedes offenen Eintrags aus den Commits mit Board-Zeile, bezogen
#     auf das letzte Release von origin/main; je Eintrag „<id>\t<Status>\t<Lage>\t<Hash>\t<Zweig>\t<teilweise>\t<Titel>\t<Rückgabe>“,
#     Lage kein (kein Commit mit Zeile) | zweig (nur auf Zweig <Zweig>) | main (auf origin/main, in keinem Release) | release |
#     zurueck (alle Commits mit Zeile zurückgenommen); maßgeblich ist der neueste nicht zurückgenommene Commit, „teilweise“ aus
#     seiner Zeile (sonst „-“); achte Spalte „rueckgabe“, wenn der letzte Vermerk im Text eine Rückgabe ist (Fehlversuch, zurück
#     auf Todo, zurückgenommen, ohne Ergebnis, „Abnahme: Rest“, „Abnahme: Mangel“, „Rest:“; director 27.12.2026), sonst „-“: dann
#     bleibt der Eintrag wählbar und sein Status unverändert. Schreibt nichts, meldet nichts; Board oder git nicht lesbar: Exitcode 1. Fragen: gruppe-waehlen.zsh,
#     lauf.sh (Status folgt der Lage, Zahlen im Bericht).
#
# Zuordnung, eine für alle Status (director 27.12.2026 nach Fable-Prüfung, Maintainer 27.12.2026: „wir brauchen hier endlich
# eine lösung, das muss absolute priorität haben“):
#   - Commit-Hash (7 bis 40 Zeichen) in einem Absatz des Eintrags mit „committet“; Hashes aus anderen Absätzen nur bei
#     „Wartet auf Prüfung“, nie bei Todo („Stand <Hash>“ der Fehlersuche)
#   - sonst derselbe Patch (git patch-id über die letzten 2000 Commits bis zum Release und bis origin/main), sonst genau
#     derselbe Betreff (mindestens 10 Zeichen); Lage: „bereich“ (in diesem Release), „frueher“ (früheres Release), „main“
#     (auf origin/main, noch in keinem Release), „fremd“ (nicht auf main)
#   - „(GitHub #n)“ in der Commit-Nachricht und „GitHub #n“ bzw. „GitHub-Issue #n“ im Titel des Eintrags
#   - Zeile „Board: PVTI_…[, PVTI_…][, teilweise]“ in der Commit-Nachricht (AGENTS.md „Commit-Nachrichten“, Board OKoEM, Maintainer
#     27.12.2026: „ja asap umsetzen“): nur Zeilen mit PVTI_ zählen (ältere Betreffe „Board: …“ nie), gesucht in allen Commits
#     aller Zweige; übersteht Rebase und Cherry-Pick. Treffer auch bei Status Todo und ohne „committet“ in der Notiz, wenn der
#     neueste nicht zurückgenommene Commit mit der Zeile im Release steckt und kein „teilweise“ trägt („teilweise“ schließt nie);
#     ein zurückgenommener Commit (Revert bis zum Release bzw. bis origin/main) zählt als zurückgenommen, eine Kopie auf einem
#     Zweig mit gleichem Patch auf main oder im Release nicht. Ohne Treffer: Commit mit Zeile auf main → wie „alle Commits auf
#     main“, nur auf einem Zweig → „wartet auf Zweig“, zurückgenommen → Entscheid (nur Wartet auf Prüfung). Schutzregeln bleiben
#     (Wartet auf OK, Pausiert, offene Abnahme, Abnahme-Urteil Rest/Mangel, „Abnahme designer offen“, Zeile „Offen:“/„Rest:“,
#     „ · wartet auf …“, offener Rest nach dem Treffer). Die Suche über Hash und Patch bleibt für den Altbestand.
#   - automatisch geschlossen wird nur über einen Hash aus einem „committet“-Absatz, denselben Patch oder „GitHub #n“, nie
#     über den Betreff und nie über Hashes anderer Absätze (die gehen in den Entscheid)
# Schließweg (Fable-Plan 20.12.2026 „Fertige Einträge, die offen bleiben“; kein Zweifel bleibt ohne Status: das Skript
# schließt nur Belegtes, Urteile fällt der Entscheid-Schritt tests/aufraeumen-nach-release.zsh, Überfälliges der director).
# Das Skript setzt nie „zurück auf Todo“ (director 27.12.2026 Punkt 1; früher nach 3 Tagen ohne Commit auf main).
# Ausgang je Fall:
#   - Commit in einem Release, nichts offen: Notiz „erledigt in|bis vX.Y.Z (<Hash>), automatisch geschlossen“, Done
#   - Design, „zur Abnahme“ ohne späteres „abgenommen“: Status „Wartet auf Prüfung“ (Abnahme je Lauf), Stand-Datei Art
#     abnahme, Frist BNR_FRIST_TAGE (Standard 3) ab Datum in der Notiz, sonst Stand-Datei, sonst Zweifel-Protokoll, sonst heute
#   - „Abnahme: Rest“ oder „Abnahme: Mangel“ nach „zur Abnahme“: kein Zweifel (der Eintrag ist für den Bau wählbar)
#   - Reihe n/m (nicht bei Titeln „Tests: …“): Notiz „Schritt n in vX.Y.Z enthalten“, dann „Wartet auf OK“
#   - ohne Treffer, In Progress oder Wartet auf Prüfung: alle Commits auf main (auch als gleicher Patch oder Betreff) →
#     „wartet auf Release“ (In Progress wird „Wartet auf Prüfung“); Commit nur auf einem Zweig oder „committet“ ohne Hash →
#     „wartet auf Zweig“, nach BNR_ZWEIG_TAGE (Standard 7, ab statusSeit) Entscheid; gleicher Betreff im Release → Entscheid;
#     Wartet auf Prüfung ohne „committet“-Absatz: Hashes der übrigen Absätze in der Reihenfolge Commit auf main („wartet auf
#     Release“) vor Commit nur auf einem Zweig („wartet auf Zweig“) vor Release-Stand (Entscheid; director 27.12.2026)
#   - Klammer („(Teil von <Kurz-ID>)“ in Titeln der Teile): kein offener Teil mehr, mindestens einer im Archivverzeichnis,
#     keine offene Abnahme → Notiz „alle Teile erledigt, automatisch geschlossen“, Done
#   - Teil („(Teil von <Kurz-ID>)“) ohne eigenes Urteil (Maintainer 2.1.2027, ENTSCHEIDUNGEN.md, Ä3): das „abgenommen“ des
#     Haupteintrags (letzter Vermerk dort, Haupteintrag noch offen am Board) zählt, wenn es jünger ist als der neueste Commit des
#     Teils; Notiz „abgenommen mit Haupteintrag <Kurz-ID> am <Datum>“. Eigener Mangel oder Rest geht vor
#   - Zweifel (Teil-Fix, Revert ohne späteren Vermerk „Fehlversuch“/„zurückgenommen“, Todo mit letztem Vermerk
#     „committet“, offener Rest oder offene Frage, neuere Arbeit nicht auf main): Stand-Datei Art entscheid
#     (Entscheid-Schritt), Zeile im Zweifel-Protokoll (nur Protokoll, je Version einmal)
#   - Auffangnetz (director 27.12.2026 Punkt 3): jeder Eintrag „Wartet auf Prüfung“ ohne Ausgang wird Entscheid (auch mit
#     vermerkter Rücknahme); Summenzeile „Wartet auf Prüfung gesamt n, davon ohne Ausgang m“, gegengezählt aus dem Export;
#     m > 0 → Meldung an neon
#   - überholte Vermerke (Fable-Plan 2.1.2027 „Status stimmt immer“, Ä2; alle Status außer Done und Fehlgeschlagen): „committet
#     (<Hash>) auf <Zweig>, noch nicht auf main“ wird „… auf main, vorher <Zweig>[, veröffentlicht in vX]“, sobald alle Hashes
#     (auch mit gleichem Inhalt) auf main liegen; „ · wartet auf <Zweig>“ in der Aufwandszeile fällt weg, wenn der Zweig
#     aufgegangen oder weg ist und der Eintrag einen Commit auf main hat. Geschrieben über board.sh text, bewertet wird der
#     berichtigte Text. Neuester Commit mit Board-Zeile nur auf einem Zweig oder „teilweise“: nie schließen, auch wenn ein
#     älterer im Release steckt
#   - letzter Vermerk „abgenommen“ (Notiz beginnt damit; Maintainer 2.1.2027, ENTSCHEIDUNGEN.md, Ä1): ältere „offen“, „noch
#     nicht“, „Rest“ und Zeilen „Offen:“/„Rest:“ halten nicht mehr auf, auch nicht bei Treffern über die Board-Zeile (director
#     2.1.2027), nur was danach vermerkt ist; beim Schließen nennt eine Zeile „alter Vermerk übergangen: …“ sie (Ausgabe und
#     Protokoll). Alle anderen Sperren bleiben: „Abnahme: Mangel“/„Abnahme: Rest“ als letztes Urteil, neuere Arbeit, „teilweise“,
#     „ · wartet auf …“, Ursache nicht belegt, Reihe
#   - nie angefasst: Wartet auf OK, Pausiert (Status nie, nur gezählt), Fehlgeschlagen (eigener Weg, tests/fehlversuch.zsh)
# Stand-Datei ~/halo-aufgaben/board-offen.tsv (HALO_BNR_STAND), bei jedem echten Lauf neu: „<id>\t<abnahme|entscheid>\t<seit>\t
# <Grund>\t<Hash>\t<Titel>“ (seit aus der alten Datei, sonst heute). Zeilen älter als die Frist: AUFTRAG an den director,
# je Eintrag, unverändertem Text und unveränderter Lage nur einmal (Zeile „director <id> <Schlüssel>“ in
# ~/halo-nacht/aufraeumen-gefragt.txt; Schlüssel aus Text ohne die Notizen der Abläufe nach dem Release, Grund und Hash der
# Stand-Datei, ohne Datum, gleich wie im Aufräumen; director 27.12.2026 Punkt 4 und Nachbesserung 3).
# Selbstkontrolle (Fable-Plan 2.1.2027, Ä4): vor der Summenzeile „Einträge mit Arbeit in vX: n · geschlossen: a · offen mit
# Grund: b (je Grund eine Zahl) · offen ohne gültigen Grund: c“ und die Kennungen zu c, beim echten Lauf auch in
# ~/halo-aufgaben/board-nach-release-kontrolle.md (neben der Stand-Datei, je Release ersetzt; HALO_BNR_KONTROLLE). Gezählt
# werden alle offenen Einträge mit Commit in einem Release bis vX. Gültig sind nur die Gründe aus kontrolle(); Ziel c = 0.
# Sicherung (Fable-Plan 2.1.2027, Ä5): würde ein Lauf mehr als BNR_MAX_ZU Einträge (Standard 40, Klammern zählen mit) schließen,
# schließt er keinen und meldet es dem director; alles andere läuft weiter.
# Board nicht lesbar: nichts schließen, Meldung an neon (an_neon), Exitcode 1. Idempotent: geschlossene Einträge sind
# archiviert, Notizen und Zweifel-Zeilen stehen je Version nur einmal da (zweiter Lauf tut nichts).
# Zum Proben: HALO_REPO (Checkout), HALO_BNR_BOARD (Befehl statt „zsh tests/board.sh“), HALO_BNR_ZWEIFEL (Datei),
# HALO_BNR_STAND (Stand-Datei), HALO_ARCHIV (Archivverzeichnis), HALO_BNR_LOG (Protokoll), HALO_BNR_HEUTE (Datum),
# HALO_BNR_GEFRAGT (Liste der Aufträge an den director), BNR_FRIST_TAGE, BNR_ZWEIG_TAGE, HALO_PUSH_TROCKEN=1 (an_neon nur
# ausgeben). Test: zsh tests/board_nach_release_test.zsh.
emulate -L zsh
setopt pipe_fail
HIER=${0:A:h}
REPO=${HALO_REPO:-${HIER:h}}
BOARD_CMD=(${=${HALO_BNR_BOARD:-zsh $HIER/board.sh}})
ZWEIFEL=${HALO_BNR_ZWEIFEL:-$HOME/halo-aufgaben/board-nach-release-zweifel.md}
STAND=${HALO_BNR_STAND:-$HOME/halo-aufgaben/board-offen.tsv}
KONTROLLE=${HALO_BNR_KONTROLLE:-${STAND:h}/board-nach-release-kontrolle.md}   # Selbstkontrolle des letzten Release
ARCHIV=${HALO_ARCHIV:-$HOME/halo-aufgaben/archiv.md}
FRIST=${BNR_FRIST_TAGE:-3}   # Tage (Maintainer 20.12.2026: „Ja ich bin mit m1, m2 und m3 einverstanden“, M3: 3 statt 7)
[[ $FRIST == <-> ]] || FRIST=3
ZWEIG_TAGE=${BNR_ZWEIG_TAGE:-7}   # Tage „wartet auf Zweig“, danach Entscheid (director 27.12.2026 Punkt 3)
[[ $ZWEIG_TAGE == <-> ]] || ZWEIG_TAGE=7
MAX_ZU=${BNR_MAX_ZU:-40}   # mehr Einträge schließt ein Lauf nie (Schutz vor einem Massenfehler)
[[ $MAX_ZU == <-> ]] || MAX_ZU=40
GEFRAGT=${HALO_BNR_GEFRAGT:-$HOME/halo-nacht/aufraeumen-gefragt.txt}   # ein Auftrag an den director je unverändertem Text
LOG=${HALO_BNR_LOG:-$HOME/halo-nacht/board-nach-release.log}
mkdir -p ${LOG:h} 2>/dev/null || LOG=/dev/null
source $HIER/lauf-hilfen.zsh   # log, an_neon
PROBE= LAGE=
while [[ $1 == --* ]]; do
  case $1 in
    --probe) PROBE=1 ;;
    --lage) LAGE=1 PROBE=1 ;;
    *) print -u2 "Aufruf: ${0:t} [--probe] <version>"; exit 2 ;;
  esac
  shift
done
VERSION=$1
cd $REPO || { print "Board nach Release: kein Checkout unter $REPO, nichts geschlossen"; exit 1 }
if [[ -n $LAGE ]]; then   # (Lage: letztes Release von origin/main, sonst HEAD)
  VERSION=$(git describe --tags --abbrev=0 --match 'v[0-9]*' origin/main 2>/dev/null || git describe --tags --abbrev=0 --match 'v[0-9]*' HEAD 2>/dev/null)
  VERSION=${VERSION#v}
  [[ $VERSION == <->.<->.<-> ]] || { print -u2 "Lage: kein Release-Tag lesbar"; exit 1 }
fi
[[ $VERSION == <->.<->.<-> ]] || { print -u2 "Aufruf: ${0:t} [--probe] <version> | --lage"; exit 2 }

melde() {   # <Grund> – nichts geschlossen; an neon (nicht im Probelauf)
  [[ -n $LAGE ]] && { print -u2 "Lage nicht lesbar: $1"; exit 1 }
  print -r -- "Board nach Release: $1, nichts geschlossen"
  log "v$VERSION $1"
  [[ -n $PROBE ]] || an_neon "[board-nach-release] v$VERSION: $1. Nichts geschlossen; bitte nachholen mit: zsh tests/board-nach-release.zsh $VERSION (erst --probe)." board-nach-release \
    || log "an neon nicht zugestellt"
  exit 1
}

# --- Bereich des Release ---
[[ -n $LAGE ]] || git fetch -q --tags origin 2>/dev/null || true   # (Lage: nur lesen, Stand der Refs wie vorgefunden)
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
# Vergleichsstand „main“: origin/main, sonst HEAD
MAIN=$(git rev-parse -q --verify origin/main 2>/dev/null || git rev-parse HEAD)
# Patch-ids und Betreffe der letzten 2000 Commits bis zum Release UND bis origin/main (gleicher Patch nach Rebase oder
# Cherry-Pick, auch aus früheren Releases oder noch in keinem Release; director 27.12.2026, Punkt 2), Commits bis zum Release
git log -p --no-merges -2000 $BIS $MAIN | git patch-id --stable > $T/patchids 2>/dev/null || : > $T/patchids
git log --no-merges -2000 --format='%H%x1f%s' $BIS $MAIN > $T/betreffe 2>/dev/null || : > $T/betreffe
git rev-list -3000 $BIS > $T/imrelease 2>/dev/null || : > $T/imrelease
# Commits mit Board-Zeile in allen Zweigen (OKoEM): <sha>\x1f<Nachricht ohne Betreff>\x1e
git log --all --no-merges -E --grep='^Board:.*PVTI_' --format='%H%x1f%b%x1e' > $T/boardlog 2>/dev/null || : > $T/boardlog

# --- Board einmal laden ---
"${BOARD_CMD[@]}" export > $T/board.json 2>$T/board.err || melde "Board nicht lesbar ($(head -c 200 $T/board.err | tr '\n' ' ' | sed 's/FEHLER: *//g'))"   # (kein „FEHLER“ im Release-Bericht: der Morgenbrief hielte das Release für gescheitert)
jq -e '.items | type == "array"' $T/board.json >/dev/null 2>&1 || melde "Board nicht lesbar (Export ohne items)"

# --- Zuordnung (reine Auswertung, nichts geschrieben) ---
# Ausgabe je Eintrag: <Art> \t id \t Hash \t Titel \t Grund bzw. Schritt \t Status \t Seit; Art schliessen|reihe|zweifel|
# abnahme|pruefung|zurueck|klammer|wartet|okwarten|pausiert
HEUTE=${HALO_BNR_HEUTE:-$(TZ=Europe/Vienna date +%F)}
LAGE=$LAGE BER=$T/berichtigt KTL=$T/kontrolle FRIST=$FRIST ZWEIG_TAGE=$ZWEIG_TAGE HEUTE=$HEUTE MAIN=$MAIN STAND=$STAND ARCHIV=$ARCHIV python3 -I - $T/board.json $T/commits $T/patchids $BIS $VERSION $ZWEIFEL $T/betreffe $T/imrelease $T/schl $T/boardlog > $T/plan <<'PY' || melde "Auswertung gescheitert"
import datetime as dt, hashlib, json, os, re, subprocess, sys
from zoneinfo import ZoneInfo
board, commits_f, patch_f, bis, version, zweifel_f, betreff_f, rel_f, schl_f, boardlog_f = sys.argv[1:11]
e = os.environ
heute = dt.date.fromisoformat(e["HEUTE"])
frist = int(e["FRIST"])
zweig_tage = int(e["ZWEIG_TAGE"])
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
rel = set(open(rel_f, encoding="utf-8", errors="replace").read().split())   # Commits bis zum Release
patch, nach_betreff = {}, {}           # patch-id bzw. Betreff → Commits bis zum Release oder bis origin/main
for z in open(patch_f, encoding="utf-8", errors="replace").read().splitlines():
    p, c = (z.split() + [""])[:2]
    if p and c: patch.setdefault(p, []).append(c)
for z in open(betreff_f, encoding="utf-8", errors="replace").read().splitlines():
    c, s = (z.split("\x1f", 1) + [""])[:2]
    if c and len(s.strip()) >= 10: nach_betreff.setdefault(s, []).append(c)

def git(*a):
    r = subprocess.run(["git", *a], capture_output=True, text=True)
    return r.returncode, r.stdout.strip()
def anc(a, b): return git("merge-base", "--is-ancestor", a, b)[0] == 0
def bester(cs):   # Commit in diesem Release vor früheren Releases vor nur auf main (dort der neueste)
    return min(cs, key=lambda c: (0 if c in im_bereich else 1 if c in rel else 2, im_bereich.get(c, 0)))
def lage(c):
    if c in im_bereich: return "bereich"
    if c in rel or anc(c, bis): return "frueher"
    return "main" if anc(c, main) else "fremd"

cache = {}
def aufloesen(tok):
    """→ (Lage, sha, Weg); Lage bereich|frueher|main|fremd, sha None ohne Commit; Weg hash|patch|betreff
    (eine Zuordnung für alle Status, director 27.12.2026 Punkt 2: Hash, sonst gleicher Patch bis origin/main, sonst genau
    gleicher Betreff; schließen darf nur Hash oder Patch, nie der Betreff)"""
    if tok in cache: return cache[tok]
    erg = ("fremd", None, "hash")
    rc, sha = git("rev-parse", "-q", "--verify", tok + "^{commit}")
    if rc == 0 and sha:
        if sha in im_bereich: erg = ("bereich", sha, "hash")
        elif sha in rel or anc(sha, bis): erg = ("frueher", sha, "hash")
        else:
            cs = []
            rc, out = git("show", sha)
            if rc == 0:
                p = subprocess.run(["git", "patch-id", "--stable"], input=out + "\n", capture_output=True, text=True).stdout.split()
                if p: cs = [c for c in patch.get(p[0], []) if c != sha]
            if cs: c = bester(cs); erg = (lage(c), c, "patch")
            elif anc(sha, main): erg = ("main", sha, "hash")
            else:
                cs = [c for c in nach_betreff.get(git("log", "-1", "--format=%s", sha)[1], []) if c != sha]
                if cs: c = bester(cs); erg = (lage(c), c, "betreff")
                else: erg = ("fremd", sha, "hash")
    cache[tok] = erg
    return erg

def betreff_von(sha):   # Betreff, auch für Commits aus früheren Releases
    if sha not in betreff: betreff[sha] = git("log", "-1", "--format=%s", sha)[1]
    return betreff[sha]
def teil(sha): return re.search(r"teilweise", betreff_von(sha), re.I) is not None
rv_cache = {}
def revert_auf_main(sha):   # → Hash des Revert-Commits bis origin/main, der <sha> zurücknimmt und selbst nicht zurückgenommen ist, sonst ""
    if sha not in rv_cache:
        r = git("log", "-1", "--format=%H", "-F", "--grep=This reverts commit " + sha, sha + ".." + main)[1]
        if r and git("log", "-1", "--format=%H", "-F", "--grep=This reverts commit " + r, r + ".." + main)[1]: r = ""   # (Revert des Reverts)
        rv_cache[sha] = r
    return rv_cache[sha]
def zurueck(sha):
    if betreff_von(sha).startswith("Revert ") or any(sha.startswith(r) or r.startswith(sha) for r in reverted): return True
    # früherer Commit: im Verlauf bis zum Release zurückgenommen?
    return sha not in im_bereich and git("log", "-1", "--format=%H", "-F", "--grep=This reverts commit " + sha, sha + ".." + bis)[1] != ""

# Board-Zeilen (OKoEM): Kennung → [(sha, teilweise)], nur Zeilen „Board: …“ mit PVTI_ im Text nach dem Betreff
BOARDZ = re.compile(r"^Board:[ \t]*(.*PVTI_.*?)[ \t]*$", re.M)
board_c, board_teil = {}, set()
for rec in open(boardlog_f, encoding="utf-8", errors="replace").read().split("\x1e"):
    f = rec.strip("\n").split("\x1f")
    if len(f) < 2 or not f[0].strip(): continue
    sha = f[0].strip()
    for m in BOARDZ.finditer(f[1]):
        teile = [t.strip() for t in m.group(1).split(",")]
        tw = any(t.lower() == "teilweise" for t in teile)
        if tw: board_teil.add(sha)
        for t in teile:
            if re.fullmatch(r"PVTI_[A-Za-z0-9_-]+", t) and (sha, tw) not in board_c.get(t, []): board_c.setdefault(t, []).append((sha, tw))
def pid_von(sha):
    rc, out = git("show", sha)
    p = subprocess.run(["git", "patch-id", "--stable"], input=out + "\n", capture_output=True, text=True).stdout.split() if rc == 0 else []
    return p[0] if p else None
def zeit(sha): return int(git("log", "-1", "--format=%ct", sha)[1] or 0)
def board_lage(iid):
    """Commits mit Board-Zeile für <iid>: [(sha, Lage bereich|frueher|main|fremd, teilweise, zurückgenommen)], neueste zuerst;
    Kopien auf einem Zweig mit gleichem Patch auf main oder im Release fallen weg (dort zählt der übernommene Commit)"""
    aus_ = []
    for sha, tw in board_c.get(iid, []):
        l = lage(sha)
        if l in ("bereich", "frueher"): zr = zurueck(sha)
        elif l == "main": zr = bool(revert_auf_main(sha))
        else:
            p = pid_von(sha)
            if p and any(c != sha for c in patch.get(p, [])): continue
            zr = False
        aus_.append((sha, l, tw, zr))
    return sorted(aus_, key=lambda x: -zeit(x[0]))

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
VERMERK = re.compile(r"committet|Fehlversuch|zurückgenommen|zurück ohne|zurück auf|ganze Gruppe zurück|ohne Ergebnis|Abnahme:\s*(?:Rest|Mangel)|\bRest:", re.I)
def letzter_vermerk(abs_):
    last = None
    for a in abs_:
        m = VERMERK.search(a)
        if m: last = m.group(0).lower()
    return last
RUECK = re.compile(r"Fehlversuch|zurückgenommen", re.I)
SPERRE = re.compile(r"^Aufwand: .* · wartet auf |^\s*(?:Offen|Rest)\s*:", re.M)   # wie tests/aufraeumen-nach-release.zsh
OFFENZ = re.compile(r"^\s*(?:Offen|Rest)\s*:", re.M)
WARTETZ = re.compile(r"^Aufwand: .* · wartet auf ", re.M)
BILD = re.compile(r"Abnahme\s+(?:des\s+)?designers?\s+offen", re.I)
def bild_offen(abs_):   # „Abnahme designer offen“ ohne spätere „abgenommen“ (wie tests/aufraeumen-nach-release.zsh)
    zb = [i for i, a in enumerate(abs_) if BILD.search(a)]
    return bool(zb) and not any(ABG.search(a) for a in abs_[zb[-1] + 1:])
def abg_letzt(abs_):   # Index der Notiz „abgenommen …“, wenn sie der letzte Vermerk ist, sonst None
    last = None
    for i, a in enumerate(abs_):
        if re.match(r"\s*abgenommen", a, re.I): last = i
        elif VERMERK.search(a) or ABN.search(a): last = None
    return last
def nachb_offen(abs_):   # „Abnahme: Mangel“ oder „Abnahme: Rest“ ohne späteres „abgenommen“ und ohne späteren Commit
    offen = False
    for a in abs_:
        if NACHB.search(a): offen = True
        elif re.match(r"\s*abgenommen", a, re.I) or re.search(r"committet", a, re.I): offen = False
    return offen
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
ausgegeben = {}   # id → ausgegebene Zeile
def aus(*f):   # (nie leer: Tab in IFS fasst leere Felder zusammen)
    ausgegeben[f[1]] = f
    print("\t".join((str(x).replace("\t", " ").replace("\n", " ") or "-") for x in f))
# Schlüssel des Textes ohne die Notizen der Abläufe nach dem Release (wie tests/aufraeumen-nach-release.zsh): ein Auftrag an
# den director je unverändertem Text (director 27.12.2026 Punkt 4, Liste ~/halo-nacht/aufraeumen-gefragt.txt)
def schluessel(body):
    eigen = "\n\n".join(a for a in re.split(r"\n\s*\n", body) if "(Aufräumen nach Release v" not in a and "Entscheid nach Release v" not in a)
    return hashlib.sha1(eigen.encode("utf-8")).hexdigest()[:12]
def status_seit(it):
    s = it.get("statusSeit")
    try: return dt.datetime.fromisoformat(s.replace("Z", "+00:00")).date() if s else None
    except ValueError: return None

# Klammern: Kurz-ID (letzte 5 Zeichen) → Teile offen bzw. archiviert
TEIL = re.compile(r"\(Teil von ([A-Za-z0-9_-]{5})\)")
teile_offen, teile_archiv = set(), set()
for it in items:
    for k in TEIL.findall(it.get("title") or ""): teile_offen.add(k)
for z in lies(e["ARCHIV"]):
    f = z.split(" | ")
    if len(f) >= 4:
        for k in TEIL.findall(f[3]): teile_archiv.add(k)

nach_kurz = {(it.get("id") or "")[-5:]: it for it in items}
def von_haupt(titel, abs_, shas):
    """Teil ohne eigenes Urteil: → „abgenommen mit Haupteintrag <Kurz-ID> am <Datum>“, wenn der Haupteintrag nach dem neuesten
    Commit des Teils abgenommen wurde, sonst ''; am selben Tag nur, wenn der geprüfte Stand („main <Hash>“) den Commit enthält"""
    m = TEIL.search(titel)
    h = nach_kurz.get(m.group(1)) if m else None
    if not h or not shas or any(re.match(r"\s*abgenommen", a, re.I) or NACHB.search(a) for a in abs_): return ""
    ha = re.split(r"\n\s*\n", h.get("body") or "")
    i = abg_letzt(ha)
    if i is None: return ""
    t = re.search(r"(\d{4})-(\d{2})-(\d{2})", ha[i])
    d = t and datum(t.group(0))
    if not d:
        t = re.search(r"(\d{1,2})\.\s?(\d{1,2})\.\s?(\d{4})", ha[i])
        d = t and datum("%s-%s-%s" % (t.group(3), t.group(2).zfill(2), t.group(1).zfill(2)))
    if not d: return ""
    neuest = max(shas, key=zeit)
    tag = dt.datetime.fromtimestamp(zeit(neuest), ZoneInfo("Europe/Vienna")).date()
    stand = re.search(r"\bmain ([0-9a-f]{7,40})\b", ha[i])
    if d < tag or (d == tag and not (stand and anc(neuest, stand.group(1)))): return ""
    return "abgenommen mit Haupteintrag %s am %s" % (m.group(1), d.isoformat())

def hashes_in(a):   # Hashes eines Absatzes ohne „gepusht <Spitze>“ und ohne Lauf-Nummern bzw. Cherry-Pick-Ursprung außerhalb
    push = {m.start(1) for m in PUSH_HASH.finditer(a)}; pick = {m.start(1) for m in PICK_HASH.finditer(a)}   # Stellen, nicht Werte
    loes = []
    for m in HEX.finditer(a):          # („committet auf main: X …, gepusht X“: X zählt an der ersten Stelle)
        tok = m.group(0)
        if m.start() in push: continue
        art, sha, weg = aufloesen(tok)
        if art == "fremd" and ((tok.isdigit() and not sha) or m.start() in pick): continue   # Zahlen ohne Commit (Lauf-Nummern) sind keine Hashes; ein Hash nur aus Ziffern schon
        loes.append((art, sha, weg))
    return loes

def zweig_von(sha):
    z = [x for x in git("for-each-ref", "--contains", sha, "--format=%(refname:short)", "refs/heads", "refs/remotes")[1].split()
         if x not in ("main", "origin/main", "origin/HEAD", "origin")]
    return z[0] if z else "-"
def zweig_refs(name): return [r for r in ("refs/heads/" + name, "refs/remotes/origin/" + name) if git("rev-parse", "-q", "--verify", r + "^{commit}")[0] == 0]
ze_cache = {}
def zweig_erledigt(name):   # in origin/main aufgegangen (jeder Commit als Vorfahr oder mit gleichem Inhalt) oder nicht mehr vorhanden
    if name not in ze_cache:
        ok = True
        for r in zweig_refs(name):
            if anc(r, main): continue
            rc, out = git("cherry", main, r)
            if rc != 0 or any(z.startswith("+") for z in out.splitlines()): ok = False; break
        ze_cache[name] = ok
    return ze_cache[name]
def auf_main(x):   # Auflösung (Lage, sha, Weg): über Hash oder Inhalt auf main oder im Release, nicht zurückgenommen
    art, sha, weg = x
    return bool(sha) and weg != "betreff" and art != "fremd" and not (revert_auf_main(sha) if art == "main" else zurueck(sha))
def release_von(x):   # → (3, 69, 0) des ersten Release mit dem Commit, None ohne Release
    art, sha, _ = x
    if art == "main": return None
    t = version if art == "bereich" else git("tag", "-l", "v[0-9]*", "--contains", sha, "--sort=v:refname")[1].split("\n")[0].lstrip("v")
    return tuple(map(int, t.split("."))) if re.fullmatch(r"\d+\.\d+\.\d+", t) else None
# überholter Vermerk bis zum Satzende (Punkt vor Leerraum; „31.12. 12:00“ ist keins)
VERALTET = re.compile(r"committet \(([^()\n]*)\) auf ([^\s,;()]+), noch nicht auf (?:origin/)?main\b((?:[^.\n]|\.(?=\S)|(?<=\d)\.(?=\s+\d))*)")
# Satzteile über die Übernahme selbst fallen weg, alles andere („Mac und Windows offen“, „nicht geprüft“) bleibt stehen
UEBERNAHME = re.compile(r"\s*[;,]?\s*(?:\((?:kein Push|Sammel-Merge)[^()]*\)|Sammel-Merge \S+ läuft|Übernahme in neuen Zweig[^;]*|geht [^;]*nach main)")
WARTET = re.compile(r"^(Aufwand: .*?) · wartet auf (.+?)[ \t]*$", re.M)
def berichtige(iid, body):
    """→ (Text, [was berichtigt wurde]); nur was git belegt"""
    was = []
    def satz(m):
        loes = [aufloesen(t) for t in HEX.findall(m.group(1))]
        if not loes or not all(auf_main(x) for x in loes): return m.group(0)
        rs = [release_von(x) for x in loes]
        v = ", veröffentlicht in v%d.%d.%d" % max(rs) if all(rs) else ""
        was.append("Vermerk (%s) auf %s → auf main%s" % (m.group(1), m.group(2), v))
        return "committet (%s) auf main, vorher %s%s%s" % (m.group(1), m.group(2), v, UEBERNAHME.sub("", m.group(3)))
    neu = VERALTET.sub(satz, body)
    def zusatz(m):
        # nur ein Zweigname (mit Schrägstrich), auch „Zweig …“, „… auf main“ oder mit Klammer; Kennungen bleiben („nach UUpzw“)
        z = re.fullmatch(r"(?:Zweig )?([^\s,;()]+/[^\s,;()]+)(?: auf main)?(?:\s*\(([^()]*)\))?", m.group(2))
        if not z or re.search(r"\bnach [A-Za-z0-9_-]{5}(?![A-Za-z0-9_-])", z.group(2) or "") or not zweig_erledigt(z.group(1)): return m.group(0)
        treffer = any(x[1] != "fremd" and not x[3] for x in (board_lage(iid) if iid in board_c else [])) \
            or any(auf_main(x) for a in re.split(r"\n\s*\n", neu) if re.search(r"committet", a, re.I) for x in hashes_in(a))
        if not treffer: return m.group(0)
        was.append("„wartet auf %s“ gestrichen" % z.group(1))
        return m.group(1)
    return WARTET.sub(zusatz, neu), was

def eintrag(it, st, iid, titel, body):
    abs_ = [a for a in re.split(r"\n\s*\n", body)]
    za = [i for i, a in enumerate(abs_) if ABN.search(a)]
    abgen = bool(za) and any(ABG.search(a) for a in abs_[za[-1] + 1:])   # abgenommen nach dem letzten „zur Abnahme“
    abg = abg_letzt(abs_)              # letzter Vermerk „abgenommen“ (Maintainer 2.1.2027): Rest zählt nur danach
    kurzid = iid[-5:]
    zw_seit = stand_alt.get(iid, heute.isoformat())
    def zweifel(h, grund): aus("zweifel", iid, h, titel, grund, st, zw_seit)
    if st not in ("Wartet auf OK", "Pausiert") and kurzid in teile_archiv and kurzid not in teile_offen and not (za and not abgen):
        aus("klammer", iid, "-", titel, "", st, ""); return
    treffer = {}                       # sha → Absatz-Index (-1: nur über GitHub #n); nur Hash oder Patch, nie Betreff
    commit_abs = []                    # (Index, [Auflösungen]) aller „committet“-Absätze
    andere = []                        # Auflösungen aus anderen Absätzen (nur „Wartet auf Prüfung“, nie Todo: „Stand 0212fe76“)
    for i, a in enumerate(abs_):
        if not re.search(r"committet", a, re.I):
            if st == "Wartet auf Prüfung": andere += [x for x in hashes_in(a) if x[1]]
            continue
        loes = hashes_in(a)
        for art, sha, weg in loes:
            if art in ("bereich", "frueher") and weg != "betreff": treffer[sha] = max(treffer.get(sha, -1), i)   # alle Releases zählen
        commit_abs.append((i, loes))
    for n in set(re.findall(r"GitHub(?:-[A-Za-z]+)? #([0-9]+)(?![0-9])", titel, re.I)):
        for sha in gh.get(n, []): treffer.setdefault(sha, -1)
    # Board-Zeile (OKoEM): Treffer, wenn der neueste nicht zurückgenommene Commit mit der Zeile im Release steckt und kein
    # „teilweise“ trägt; nicht, solange ein neuerer auf main oder einem Zweig liegt
    bl = board_lage(iid) if iid in board_c else []
    b_aktiv = [x for x in bl if not x[3]]
    b_treffer = bool(b_aktiv) and b_aktiv[0][1] in ("bereich", "frueher") and not b_aktiv[0][2]
    if b_treffer:
        for x in b_aktiv:
            if x[1] in ("bereich", "frueher") and not x[2]: treffer.setdefault(x[0], -1)
    if not treffer and bl and st in ("In Progress", "Wartet auf Prüfung"):
        b_voll = [x for x in b_aktiv if not x[2]]
        if b_voll and b_voll[0][1] == "main":
            aus("pruefung", iid, b_voll[0][0][:7], titel, "Commit mit Board-Zeile auf main, wartet auf das Release", st, ""); return
        if b_voll and b_voll[0][1] == "fremd":
            seit = status_seit(it) or heute
            h = b_voll[0][0][:7]
            if (heute - seit).days > zweig_tage:
                zweifel(h, "Commit %s mit Board-Zeile seit %s nicht auf main (über %d Tage nur auf einem Zweig)" % (h, seit.isoformat(), zweig_tage))
            else:
                aus("zweig", iid, h, titel, "Commit %s mit Board-Zeile nicht auf main (Status seit %s, Entscheid nach %d Tagen)" % (h, seit.isoformat(), zweig_tage), st, "")
            return
        if not b_aktiv:
            if st == "Wartet auf Prüfung": zweifel(bl[0][0][:7], "Commit %s mit Board-Zeile zurückgenommen" % bl[0][0][:7])
            return                     # In Progress bleibt unverändert
    if not treffer:
        res = [x for _, loes in commit_abs for x in loes if x[1]]
        im_rel = [x for x in res if x[0] in ("bereich", "frueher")]   # hier nur über den Betreff (Hash und Patch wären Treffer)
        if st == "Todo":               # Todo: nur ein Zweifel, wenn der letzte Vermerk „committet“ ist (sonst arbeitet der Bau daran)
            if im_rel and letzter_vermerk(abs_) == "committet":
                zweifel(im_rel[0][1][:7], "gleicher Betreff im Release als %s (Patch verändert), Status Todo" % im_rel[0][1][:7])
            return
        if st not in ("In Progress", "Wartet auf Prüfung"): return
        if im_rel:
            zweifel(im_rel[0][1][:7], "Commit nicht im Release, aber gleicher Betreff im Release als %s (Patch verändert)" % im_rel[0][1][:7]); return
        def zweig(fr):                 # Commit nur auf einem Zweig (oder „committet“ ohne Hash): wartet, nach ZWEIG_TAGE Entscheid
            seit = status_seit(it) or heute
            h = fr[0][:7] if fr else "-"
            if (heute - seit).days > zweig_tage:
                zweifel(h, "Commit %s seit %s nicht auf main (über %d Tage nur auf einem Zweig)" % (h if fr else "(ohne Hash)", seit.isoformat(), zweig_tage))
            else:
                aus("zweig", iid, h, titel, "Commit %s nicht auf main (Status seit %s, Entscheid nach %d Tagen)" % (h if fr else "(ohne Hash)", seit.isoformat(), zweig_tage), st, "")
        # „committet“-Absätze vor den übrigen: andere Hashes nur, wenn kein „committet“-Absatz da ist (sonst wäre ein
        # „main daa81dd“ als Stand der Fehlersuche stärker als der eigene Commit)
        def main_zurueck(xs):           # Commits auf main, die bis origin/main zurückgenommen sind (director 27.12.2026, Nachbesserung)
            rv = [(x[1], r) for x in xs if x[0] == "main" for r in [revert_auf_main(x[1])] if r]
            if not rv: return False
            if st == "Wartet auf Prüfung":
                zweifel(rv[-1][0][:7], "Commit %s auf main zurückgenommen (%s)" % (rv[-1][0][:7], rv[-1][1][:7]))
            return True                # In Progress bleibt unverändert (ohne Zeile)
        if commit_abs:
            if main_zurueck(res): return
            if res and all(x[0] == "main" for x in res):
                aus("pruefung", iid, res[-1][1][:7], titel, "alle Commits auf main, wartet auf das Release", st, ""); return
            zweig([x[1] for x in res if x[0] == "fremd"]); return
        # nur Hashes anderer Absätze (nur „Wartet auf Prüfung“): ein Commit nur auf main geht vor einem nur auf einem Zweig,
        # der vor einem Release-Stand („Stand 0212fe76“ der Fehlersuche); Patch und Betreff zählen als Lage des gefundenen
        # Commits (director 27.12.2026, Nachbesserung 1)
        am = [x for x in andere if x[0] == "main"]
        if main_zurueck(am): return
        if am:
            aus("pruefung", iid, am[-1][1][:7], titel, "Commit auf main (außerhalb „committet“), wartet auf das Release", st, ""); return
        af = [x[1] for x in andere if x[0] == "fremd"]
        if af: zweig(af); return
        ar = [x for x in andere if x[0] in ("bereich", "frueher")]
        if ar:
            zweifel(ar[-1][1][:7], "Commit %s steckt im Release, steht aber in keinem „committet“-Absatz" % ar[-1][1][:7]); return   # (der letzte: der Abgleich steht nach dem Stand)
        return                         # In Progress ohne Commit: der Bau arbeitet daran; Wartet auf Prüfung: Auffangnetz
    neu = min(treffer, key=lambda s: (im_bereich.get(s, len(im_bereich)), s))   # neuester Treffer (Release vor früher)
    kurz = neu[:7]
    if st == "Wartet auf OK": aus("okwarten", iid, kurz, titel, "", st, ""); return
    if st == "Pausiert": aus("pausiert", iid, kurz, titel, "", st, ""); return   # (22.11.2026: bewusst zurückgestellt, nie schließen)
    mit_haupt = "" if abgen else von_haupt(titel, abs_, list(treffer) + [x[0] for x in b_aktiv])
    if mit_haupt: abgen = True
    # Abnahme-Urteil Rest oder Mangel nach dem letzten „zur Abnahme“: kein Zweifel, der Eintrag ist für den Bau wählbar
    # (auch nach einem früheren „abgenommen“, wenn Rest oder Mangel das letzte Urteil ist)
    nb = max([i for i, a in enumerate(abs_) if NACHB.search(a)], default=-1)
    ga = max([i for i, a in enumerate(abs_) if ABG.search(a)], default=-1)
    if (za and not abgen and nb > za[-1]) or (ga >= 0 and nb > max(ga, za[-1] if za else -1)):
        if st == "Wartet auf Prüfung": zweifel(kurz, "Abnahme-Urteil Rest oder Mangel, Status trotzdem Wartet auf Prüfung")
        return
    # Todo: nur ein Zweifel, wenn der letzte Vermerk „committet“ ist (sonst arbeitet der Bau daran)
    if st == "Todo" and not b_treffer and letzter_vermerk(abs_) != "committet": return
    # Board-Zeile und Todo (director 27.12.2026, Nachbesserung 1): letzter Vermerk vorhanden und nicht „committet“ (Fehlversuch,
    # zurück auf Todo, zurückgenommen, ohne Ergebnis, Rest …) → zurückgegeben, still offen; Commit nur in einem früheren Release →
    # nie schließen, Entscheid (wieder geöffnet?); sonst (kein Vermerk oder „committet“, Commit in diesem Release) schließen
    if st == "Todo" and b_treffer:
        if letzter_vermerk(abs_) not in (None, "committet"): return
        if b_aktiv[0][1] != "bereich":
            zweifel(kurz, "Todo, aber Commit %s mit Board-Zeile seit einem früheren Release enthalten: wieder geöffnet?" % b_aktiv[0][0][:7]); return
    # Board-Zeile: Sperren wie im Aufräumen („Offen:“/„Rest:“, „ · wartet auf …“, „Abnahme designer offen“ ohne spätere
    # „abgenommen“), letzter Vermerk „Rest:“; Todo bleibt dann still (der Bau nimmt ihn), sonst Entscheid
    # (letzter Vermerk „abgenommen“: Zeilen „Offen:“/„Rest:“ zählen nur ab dieser Notiz)
    sperre = SPERRE.search(body) if abg is None else WARTETZ.search(body) or any(OFFENZ.search(a) for a in abs_[abg:])
    if b_treffer and (sperre or bild_offen(abs_) or (abg is None and letzter_vermerk(abs_) in ("rest:", "abnahme: rest"))):
        if st != "Todo": zweifel(kurz, "Commit mit Board-Zeile im Release, aber Sperre im Text (Offen/Rest, wartet auf oder Abnahme designer offen)")
        return
    # Design-Einträge: „zur Abnahme“ ohne spätere „abgenommen“ → Wartet auf Prüfung (Abnahme je Lauf), Frist BNR_FRIST_TAGE
    if za and not abgen:
        seit = abnahme_seit(iid, abs_[za[-1]])
        if (heute - seit).days > frist: grund = "Abnahme überfällig, seit %s" % seit.isoformat()
        else: grund = "Abnahme steht aus (zur Abnahme seit %s, Frist bis %s)" % (seit.isoformat(), (seit + dt.timedelta(days=frist)).isoformat())
        aus("abnahme", iid, kurz, titel, grund, st, seit.isoformat())
        return
    j = max(treffer.values())
    if j < 0: j = max([i for i, _ in commit_abs] or [len(abs_) - 1])
    # maßgeblich ist der neueste nicht zurückgenommene Commit mit Board-Zeile: liegt er nur auf einem Zweig, trägt er „teilweise“
    # oder steckt er in keinem Release, schließt ein älterer Treffer nicht
    b_neu = b_aktiv[0] if b_aktiv and not b_treffer else None
    ab = 0 if b_treffer and not commit_abs else j   # ab hier zählt ein offener Rest (mit „abgenommen“ erst danach)
    grund, wartet = None, bool(b_neu and b_neu[1] == "main")
    if b_neu and b_neu[1] == "fremd": grund = "neuere Arbeit auf Zweig %s (Commit %s mit Board-Zeile)" % (zweig_von(b_neu[0]), b_neu[0][:7])
    elif b_neu and b_neu[2]: grund = "Teil-Fix („teilweise“ in der Board-Zeile von %s)" % b_neu[0][:7]
    elif any(teil(s) or (s in board_teil and not b_treffer) for s in treffer): grund = "Teil-Fix („teilweise“ im Commit)"
    elif any(zurueck(s) for s in treffer):
        if any(RUECK.search(a) for a in abs_[j + 1:]):   # Rücknahme schon vermerkt (Fehlversuch bzw. zurückgenommen)
            if st == "Wartet auf Prüfung": zweifel(kurz, "Commit zurückgenommen (Rücknahme vermerkt), Status trotzdem Wartet auf Prüfung")
            return
        grund = "Commit zurückgenommen (Revert)"
    elif UNBELEGT.search(titel) or any(UNBELEGT.search(a) for a in abs_): grund = "Ursache nicht belegt (bleibt offen, nur durch Wiederholung grün oder Ursache nur vermutet)"
    elif st not in ("In Progress", "Wartet auf Prüfung") and not (b_treffer and st == "Todo"): grund = "Status %s trotz Commit im Release" % (st or "leer")   # (Wartet auf Prüfung seit 20.12.2026: gebaut, schließt wie In Progress)
    # (Treffer nur über die Board-Zeile, kein „committet“-Absatz: Rest in allen Absätzen, director 27.12.2026, Nachbesserung 2)
    elif any(REST.search(a) for a in abs_[abg + 1 if abg is not None else ab:]): grund = "offener Rest oder offene Frage in der Notiz"
    else:
        for i, loes in commit_abs:
            if i <= j: continue
            if not loes or any(art == "fremd" for art, _, _ in loes):
                grund = "neuere Arbeit nach dem Treffer (Commit nicht auf main)"; break
            if any(art == "main" for art, _, _ in loes): wartet = True
        if grund is None:
            gleich = [art for i, loes in commit_abs if i == j for art, _, _ in loes]
            if "fremd" in gleich: grund = "weiterer Commit im selben Absatz nicht auf main"
            elif "main" in gleich: wartet = True
    if grund: zweifel(kurz, grund); return
    if wartet: aus("wartet", iid, kurz, titel, "neuere Arbeit auf main, wartet auf das Release", st, ""); return
    n = reihe(titel)
    if n:
        if ("Schritt %s in v%s enthalten" % (n, version)) not in body: aus("reihe", iid, kurz, titel, n, st, "")
        return                         # (Notiz schon da: bei Wartet auf Prüfung greift das Auffangnetz)
    frueher = neu not in im_bereich
    da = ("erledigt %s v%s" % (frueher and "bis" or "in", version)) in body
    alt = []                           # durch „abgenommen“ übergangene Zeilen, die sonst aufgehalten hätten
    for i, a in enumerate(abs_[:abg or 0]):
        alt += [" ".join(z.split())[:160] for z in a.splitlines() if (b_treffer and OFFENZ.search(z)) or (i >= ab and REST.search(z))]
    aus("schliessen", iid, kurz, titel, da and "notiz-da" or frueher and (abgen and "frueher-abg" or "frueher") or "", st, mit_haupt, " | ".join(alt))   # (mit_haupt: Notiz vor dem Schließen)

IM_RELEASE = ("bereich", "frueher")
def zweig_arbeit(akt, c_abs):   # → Zweig mit der neuesten Arbeit, sonst „-“ (Board-Zeile vor Notiz)
    if akt: return zweig_von(akt[0][0]) if akt[0][1] == "fremd" else "-"
    if not c_abs: return "-"
    a, loes = c_abs[-1]
    fr = [sha for art, sha, _ in loes if art == "fremd" and sha]
    if fr: return zweig_von(fr[-1])
    m = None if loes else re.search(r"\bauf (?:Zweig )?([^\s,;()]+/[^\s,;()]+)", a)
    return m.group(1) if m and zweig_refs(m.group(1)) else "-"
def kontrolle(it, st, iid, titel, body):
    """→ (zu|gilt|ohne, Grund, Einzelheit) für Einträge mit Arbeit in einem Release, sonst None"""
    abs_ = re.split(r"\n\s*\n", body)
    c_abs = [(a, hashes_in(a)) for a in abs_ if re.search(r"committet", a, re.I)]
    akt = [x for x in (board_lage(iid) if iid in board_c else []) if not x[3]]
    z = ausgegeben.get(iid)
    art, h, text = (z[0], z[2], z[4]) if z else ("", "-", "")
    if not (any(x[1] in IM_RELEASE for x in akt)
            or any(l in IM_RELEASE and sha for _, loes in c_abs for l, sha, _ in loes)
            or any(n in gh for n in re.findall(r"GitHub(?:-[A-Za-z]+)? #([0-9]+)(?![0-9])", titel, re.I))
            or (art == "zweifel" and h != "-" and aufloesen(h)[0] in IM_RELEASE)): return None
    if art in ("schliessen", "klammer"): return ("zu", "-", "-")
    if st == "Pausiert": return ("gilt", "Pausiert", "-")
    if art == "reihe" or (st == "Wartet auf OK" and reihe(titel)): return ("gilt", "Schritt einer Reihe", "-")
    zw = zweig_arbeit(akt, c_abs)
    if zw != "-": return ("gilt", "neuere Arbeit auf Zweig", zw)
    if (akt and akt[0][2]) or text.startswith("Teil-Fix"): return ("gilt", "teilweise", "-")
    if nachb_offen(abs_): return ("gilt", "Mangel oder Rest aus der Abnahme", "-")
    if art == "abnahme" and text.startswith("Abnahme steht aus"): return ("gilt", "Abnahme innerhalb der Frist", "-")
    if st == "Wartet auf OK":
        d = [datum(x) for x in re.findall(r"Entscheidung fehlt seit (\d{4}-\d{2}-\d{2})", body)]
        seit = max([x for x in d if x] or [status_seit(it) or dt.date.min])
        if (heute - seit).days < 7: return ("gilt", "Frage beim Maintainer unter 7 Tagen", "-")
        return ("ohne", "-", "Frage beim Maintainer %s" % ("ohne Datum" if seit == dt.date.min else "seit %s" % seit.isoformat()))
    return ("ohne", "-", text or "Status %s, kein gültiger Grund vermerkt" % (st or "leer"))

if e.get("LAGE"):   # Modus --lage: nur lesen, je offenem Eintrag eine Zeile
    for it in items:
        st = it.get("status") or ""
        if st in ("Done", ""): continue
        iid, titel = it.get("id", ""), " ".join((it.get("title") or "").split())
        bl = board_lage(iid) if iid in board_c else []
        akt = [x for x in bl if not x[3]]
        if not bl: z = ("kein", "-", "-", "-")
        elif not akt: z = ("zurueck", bl[0][0][:8], "-", "-")
        else:
            sha, l, tw, _ = akt[0]
            z = ({"bereich": "release", "frueher": "release", "main": "main"}.get(l, "zweig"), sha[:8],
                 zweig_von(sha) if l == "fremd" else "-", "teilweise" if tw else "-")
        abs_ = re.split(r"\n\s*\n", it.get("body") or "")
        rg = "rueckgabe" if letzter_vermerk(abs_) not in (None, "committet") else "-"
        print("\t".join([iid, st, *z, titel.replace("\t", " ") or "-", rg]))
    sys.exit(0)
with open(schl_f, "w", encoding="utf-8") as sf, open(e["BER"], "w", encoding="utf-8") as bf, open(e["KTL"], "w", encoding="utf-8") as kf:
    for it in items:
        st = it.get("status") or ""
        if st in ("Done", "Fehlgeschlagen"): continue   # (Fehlgeschlagen: eigener Weg, tests/fehlversuch.zsh)
        iid, titel, body = it.get("id", ""), it.get("title") or "", it.get("body") or ""
        body, was = berichtige(iid, body)   # bewertet (auch im Schlüssel) wird der berichtigte Text
        if was:
            bf.write("\t".join([iid, " ".join(titel.split()) or "-", "; ".join(was)]) + "\n")
            with open(e["BER"] + "-" + iid, "w", encoding="utf-8") as tf: tf.write(body)
        sf.write("%s\t%s\n" % (iid, schluessel(body)))
        eintrag(it, st, iid, titel, body)
        # Auffangnetz (director 27.12.2026 Punkt 3): jeder Eintrag „Wartet auf Prüfung“ ohne Zeile geht in den Entscheid
        if st == "Wartet auf Prüfung" and iid not in ausgegeben:
            aus("zweifel", iid, "-", titel, "Wartet auf Prüfung ohne zuordenbaren Ausgang (Auffangnetz)", st, stand_alt.get(iid, heute.isoformat()))
        k = kontrolle(it, st, iid, titel, body)
        if k: kf.write("\t".join(" ".join(x.split()) or "-" for x in (iid, *k, titel)) + "\n")
PY

[[ -n $LAGE ]] && { cat $T/plan; exit 0 }
# --- Ausführen bzw. zeigen ---
typeset -i ZU=0 REI=0 ZW=0 ENT=0 OKW=0 PAU=0 FEHL=0 ABL=0 WREL=0 ZWG=0 KLA=0 BERI=0
typeset -a FEHLTEXT STANDZ
typeset -A SCHL ZUID   # (ZUID: in diesem Lauf geschlossen bzw. im Probelauf zu schließen)
while IFS=$'\t' read -r i s; do SCHL[$i]=$s; done < $T/schl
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
# überholte Vermerke zuerst (ganzer Text, darum vor jeder Notiz)
while IFS=$'\t' read -r id titel extra; do
  BERI+=1
  if [[ -n $PROBE ]]; then print -r -- "würde berichtigen: $id $titel – $extra"
  else schreibe text $id "$(<$T/berichtigt-$id)" && { print -r -- "berichtigt: $id $titel – $extra"; log "v$VERSION berichtigt $id: $extra" }; fi
done < $T/berichtigt
typeset -i NZU=$(cut -f1 $T/plan | grep -cxE 'schliessen|klammer')
STOPP=; (( NZU > MAX_ZU )) && STOPP=1
while IFS=$'\t' read -r art id hash titel extra st seit alt; do
  if [[ -n $STOPP && $art == (schliessen|klammer) ]]; then print -r -- "angehalten (Sicherung, $NZU über $MAX_ZU): $id $titel ($hash)"; continue; fi
  case $art in
    okwarten) OKW+=1; print -r -- "unberührt (Wartet auf OK): $id $titel" ;;
    pausiert) PAU+=1; print -r -- "unberührt (Pausiert): $id $titel" ;;
    zweifel)
      ZW+=1; ENT+=1; print -r -- "Zweifel: $id $titel – $extra"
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
    zweig) ZWG+=1; print -r -- "wartet auf Zweig: $id $titel ($hash) – $extra" ;;   # (nie zurück auf Todo, director 27.12.2026 Punkt 1)
    klammer)
      KLA+=1
      if [[ -n $PROBE ]]; then ZUID[$id]=1; print -r -- "würde Klammer schließen: $id $titel"
      else schreibe notiz $id "alle Teile erledigt, automatisch geschlossen (nach Release v$VERSION)" \
        && schreibe status $id done && { ZUID[$id]=1; print -r -- "Klammer geschlossen: $id $titel" }; fi ;;
    reihe)
      REI+=1
      if [[ -n $PROBE ]]; then print -r -- "würde Reihe vermerken (Schritt $extra) und auf Wartet auf OK setzen: $id $titel"
      else schreibe notiz $id "Schritt $extra in v$VERSION enthalten ($hash), automatisch vermerkt; nächster Schritt nach OK" \
        && schreibe status $id ok && print -r -- "Reihe vermerkt (Schritt $extra), Wartet auf OK: $id $titel"; fi ;;
    schliessen)
      ZU+=1
      if [[ -n $PROBE ]]; then ZUID[$id]=1; print -r -- "würde schließen: $id $titel ($hash)${${seit:#-}:+, $seit}"; [[ -n ${alt:#-} ]] && print -r -- "  alter Vermerk übergangen: $id $alt"; continue; fi
      if [[ $seit == "abgenommen mit Haupteintrag "* ]]; then schreibe notiz $id "$seit" || continue; fi
      if [[ $extra == frueher-abg ]]; then schreibe notiz $id "erledigt bis v$VERSION ($hash, nach Abnahme), automatisch geschlossen" || continue
      elif [[ $extra == frueher ]]; then schreibe notiz $id "erledigt bis v$VERSION ($hash), automatisch geschlossen" || continue
      elif [[ $extra != notiz-da ]]; then schreibe notiz $id "erledigt in v$VERSION ($hash), automatisch geschlossen" || continue; fi
      schreibe status $id done $hash && { ZUID[$id]=1; print -r -- "geschlossen: $id $titel ($hash)"; log "v$VERSION geschlossen $id ($hash)"
        [[ -n ${alt:#-} ]] && { print -r -- "  alter Vermerk übergangen: $id $alt"; log "v$VERSION alter Vermerk übergangen: $id $alt" } }
      # Ablauf-Einträge brauchen eine Zeile in ablauf-aenderungen.json (K2i2w, Maintainer 15.12.2026): fehlt sie, Hinweis im Bericht
      if [[ $titel == Ablauf(:| )* ]] && ! grep -qF -- "${hash[1,7]}" ${HALO_BNR_ABLAUF:-$HOME/halo-aufgaben/ablauf-aenderungen.json} 2>/dev/null; then
        ABL+=1; print -r -- "Hinweis: Ablauf-Eintrag $id $titel ($hash) auf Done ohne Zeile in ~/halo-aufgaben/ablauf-aenderungen.json – nachtragen"
      fi ;;
  esac
done < $T/plan
# Kontrolle des Auffangnetzes, unabhängig von der Auswertung: jeder Eintrag „Wartet auf Prüfung“ hat eine Zeile im Plan
typeset -i WAP=$(jq '[.items[] | select(.status == "Wartet auf Prüfung")] | length' $T/board.json 2>/dev/null)
typeset -a WAP_OHNE
WAP_OHNE=(${(f)"$(jq -r '.items[] | select(.status == "Wartet auf Prüfung") | .id' $T/board.json 2>/dev/null | grep -vxF -f <(cut -f2 $T/plan) )"})
# Schlüssel eines Urteils (director 27.12.2026, Nachbesserung 3): Text des Eintrags (ohne die Notizen der Abläufe nach dem
# Release), Grund und Hash der Stand-Datei, ohne Datum; gleich in tests/aufraeumen-nach-release.zsh (urteil_schluessel)
urteil_schluessel() {   # <Textschlüssel> <Grund> <Hash>
  print -rn -- "$1"$'\x1f'"$2"$'\x1f'"$3" | shasum -a 1 | cut -c1-12
}
# Stand-Datei: bei jedem echten Lauf ganz neu (abnahme | entscheid), überfällige Zeilen als AUFTRAG an den director,
# je Eintrag, unverändertem Text und unveränderter Lage nur einmal (director 27.12.2026 Punkt 4 und Nachbesserung 3;
# Schlüssel „director <id> <urteil_schluessel>“)
zmodload zsh/datetime
typeset -a UEBER UEBER_NEU KEYS_NEU
typeset -i h0
strftime -r -s h0 '%Y-%m-%d' $HEUTE 2>/dev/null || h0=$EPOCHSECONDS
for z in $STANDZ; do
  typeset -i s0=0
  strftime -r -s s0 '%Y-%m-%d' ${${(ps:\t:)z}[3]} 2>/dev/null || continue
  (( (h0 - s0) / 86400 > FRIST )) || continue
  zid=${${(ps:\t:)z}[1]}
  UEBER+=("${${(ps:\t:)z}[6]} (${${(ps:\t:)z}[2]}, seit ${${(ps:\t:)z}[3]})")
  k="director $zid $(urteil_schluessel "${SCHL[$zid]:--}" "${${(ps:\t:)z}[4]}" "${${(ps:\t:)z}[5]}")"
  grep -qxF -- "$k" $GEFRAGT 2>/dev/null && continue
  UEBER_NEU+=("${UEBER[-1]}") KEYS_NEU+=("$k")
done
if [[ -z $PROBE ]]; then
  { mkdir -p ${STAND:h} && print -rl -- $STANDZ > $STAND.neu && mv -f $STAND.neu $STAND } 2>/dev/null \
    || { FEHL+=1; FEHLTEXT+=("Stand-Datei $STAND nicht geschrieben") }
fi
# Selbstkontrolle: Einträge mit Arbeit in einem Release bis v$VERSION, jeder geschlossen, mit gültigem Grund offen oder ohne
typeset -i KN=0 KZU=0 KG=0
typeset -A KGRUND
typeset -a KOHNE KTEXT
while IFS=$'\t' read -r id kart kgrund kwas titel; do
  KN+=1
  if [[ $kart == zu && -n ${ZUID[$id]} ]]; then KZU+=1
  elif [[ $kart == gilt ]]; then KG+=1; KGRUND[$kgrund]=$(( ${KGRUND[$kgrund]:-0} + 1 ))
  else
    [[ $kart == zu ]] && kwas="Schließen nicht erfolgt"
    KOHNE+=("- ${id[-5,-1]} – $titel: $kwas")
  fi
done < $T/kontrolle
for k in ${(ok)KGRUND}; do KTEXT+=("$k $KGRUND[$k]"); done
KZEILE="Einträge mit Arbeit in v$VERSION: $KN · geschlossen: $KZU · offen mit Grund: $KG${KTEXT:+ (${(j:, :)KTEXT})} · **offen ohne gültigen Grund: $#KOHNE**"
print -r -- "Selbstkontrolle: $KZEILE"
(( $#KOHNE )) && print -rl -- $KOHNE
if [[ -z $PROBE ]]; then
  { mkdir -p ${KONTROLLE:h} && print -rl -- "# Selbstkontrolle nach Release v$VERSION ($DATUM)" "" "$KZEILE" "" $KOHNE > $KONTROLLE.neu && mv -f $KONTROLLE.neu $KONTROLLE } 2>/dev/null \
    || { FEHL+=1; FEHLTEXT+=("Selbstkontrolle $KONTROLLE nicht geschrieben") }
fi
# (letzte Zeile bleibt die Summe: publish.sh übernimmt nur sie in den Release-Status)
SUMME="Board nach Release v$VERSION ($VON..$BIS): ${PROBE:+Probe, }geschlossen $ZU, Reihen vermerkt $REI, Zweifel $ZW (Entscheid $ENT, Abnahme $(( ZW - ENT ))), Wartet auf OK unberührt $OKW"
(( PAU )) && SUMME+=", Pausiert unberührt $PAU"
(( WREL )) && SUMME+=", wartet auf Release $WREL"
(( ZWG )) && SUMME+=", wartet auf Zweig $ZWG"
(( KLA )) && SUMME+=", Klammern $KLA"
(( ${#UEBER} )) && SUMME+=", über der Frist $#UEBER (neu an den director $#UEBER_NEU)"
[[ -n $STOPP ]] && SUMME+=", Schließen angehalten ($NZU Einträge, höchstens $MAX_ZU)"
(( BERI )) && SUMME+=", Vermerke berichtigt $BERI"
(( ABL )) && SUMME+=", Ablauf ohne Zeile in ablauf-aenderungen.json $ABL"
(( FEHL )) && SUMME+=", nicht geschrieben $FEHL"
SUMME+="; Wartet auf Prüfung gesamt $WAP, davon ohne Ausgang $#WAP_OHNE"
print -r -- $SUMME
log $SUMME
if [[ -n $STOPP && -z $PROBE ]]; then
  HALO_NEON_SITZUNG=director an_neon "AUFTRAG: Board nach Release v$VERSION: $NZU Einträge wären geschlossen worden, mehr als $MAX_ZU; die Sicherung hat keinen geschlossen. Bitte die Liste prüfen (zsh tests/board-nach-release.zsh --probe $VERSION) und entscheiden; stimmt sie, holt BNR_MAX_ZU=$NZU zsh tests/board-nach-release.zsh $VERSION das Schließen nach." board-nach-release \
    || log "Sicherung: an den director nicht zugestellt"
fi
if (( ${#UEBER_NEU} )) && [[ -z $PROBE ]]; then
  HALO_NEON_SITZUNG=director an_neon "AUFTRAG: Board nach Release v$VERSION: ${#UEBER_NEU} Einträge seit über $FRIST Tagen ohne Ausgang: ${(j:; :)UEBER_NEU[1,10]}${${UEBER_NEU[11]:+; …}:-}. Bitte entscheiden (schließen, Rest neu, Abnahme anstoßen); Liste: $STAND" board-nach-release \
    && { mkdir -p ${GEFRAGT:h} && print -rl -- $KEYS_NEU >> $GEFRAGT } \
    || log "an den director nicht zugestellt"
fi
if (( ${#WAP_OHNE} )) && [[ -z $PROBE ]]; then
  an_neon "[board-nach-release] v$VERSION: ${#WAP_OHNE} Einträge „Wartet auf Prüfung“ ohne Ausgang: ${(j:, :)WAP_OHNE[1,10]}. Bitte prüfen (Auffangnetz in tests/board-nach-release.zsh hat nicht gegriffen)." board-nach-release \
    || log "an neon nicht zugestellt"
fi
if (( FEHL )); then
  an_neon "[board-nach-release] v$VERSION: $FEHL Schreibvorgänge im Board gescheitert: ${(j:; :)FEHLTEXT}. Bitte prüfen (zweiter Lauf mit zsh tests/board-nach-release.zsh $VERSION holt Fehlendes nach)." board-nach-release \
    || log "an neon nicht zugestellt"
  exit 1
fi
exit 0
