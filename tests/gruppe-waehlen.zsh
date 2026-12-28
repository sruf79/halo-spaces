#!/bin/zsh
# Gruppe wählen für die 24-Stunden-Schleife (Bauplan ~/halo-director/2026-12-20-fable-bauplan-24h.md Schritt A; ohne
# Claude, nur Board-Text). Regel: AGENTS.md „Auswahlregel“ (Maintainer 20.12.2026), Stufen 2–5 (Stufe 1, rote Prüfungen,
# behandelt tests/lauf.sh selbst):
#   2. Vorzug: Einträge aus ~/halo-nacht/vorrang.txt (erste Spalte Board-Kennung; nur Vorzüge des Maintainers) → Gruppe „vorzug“
#   3. kritisch: Zeile „Kritisch: ja“ → Gruppe „kritisch“ (darf allein)
#   4./5. Gruppen nach Titelanfang (Maintainer 22.12.2026): mit „In Progress“ vor den übrigen, dann mit mindestens GRUPPE_MIN (3)
#      passenden Einträgen, dann höchster Gesamtaufwand (Summe der Aufwandszahlen), mehr Einträge, Name im Alphabet. In der
#      Gruppe angefangene zuerst, dann größter Aufwand (Gleichstand Titel), so viele, wie GRUPPE_MAX_NACHT bzw. GRUPPE_MAX_TAG
#      erlauben und ins freie Kontingent passen (Schätzung ~/halo-nacht/verbrauch-je-eintrag.tsv „<id>\t<Punkte>“, sonst
#      Aufwand × PUNKTE_JE_AUFWAND_<SONNET|OPUS>). Am selben Tag schon Gewähltes steht in --ohne (tests/lauf.sh).
#   Frei ≤ 0: nur Stufen 2 und 3. Nachts nur, wenn Bau (RUNDE_MAX) und Testrunde (TESTRUNDE) bis --bis reichen (Punkt 7).
# Genommen werden nur Einträge „Todo“ oder „In Progress“ (nie Wartet auf OK, Pausiert, Wartet auf Prüfung, Fehlgeschlagen),
# ohne „ · wartet auf …“ in der Aufwandszeile, nicht unterwegs (nur „In Progress“: letzter Vermerk „committet …“ ohne späteres
# „zurück“, „Fehlversuch“, „zurückgenommen“, „Abnahme: Rest“; Todo ist nie unterwegs) und nicht in --ohne. Ablauf und Betrieb nie (Punkt 10); „Tests: …“ nur Flacker-Einträge.
# Modell nach der Aufwandszeile, bis Aufwand 4 immer Sonnet (Punkt 6); ohne gültige Zeile Aufwand 5, Opus.
# Baubar-Prüfung vor der Wahl (Fable 25.12.2026 Abschnitt 5 Teil B; AGENTS.md Auswahlregel Punkt 5, Maintainer 25.12.2026): nicht
# gewählt wird ein Eintrag, wenn
#   A von Hand belegt: in ~/halo-nacht/in-arbeit.tsv (HALO_IN_ARBEIT) steht eine Zeile mit „wer“ = hand, jünger als 3 Tage
#     (Zeilen der Läufe sperren nie; der nächste Status räumt die Zeile, tests/board.sh);
#   B auf einem Nebenzweig: der Text nennt (nach dem letzten Vermerk „Fehlversuch“/„zurückgenommen“, und nur in einem Satz mit
#     „gebaut“, „committet“ oder „fertig“; Maintainer 25.12.2026) einen Commit, der im
#     Checkout ~/halo-spaces (HALO_SPACES_REPO) höchstens 14 Tage alt ist, auf einem Zweig liegt und nicht auf main bzw.
#     origin/main (auch nicht als gleicher Patch); oder ein höchstens 14 Tage alter Zweig trägt die Kurz-Kennung (letzte fünf
#     Zeichen der Item-ID) im Namen und hat Commits, die nicht auf main sind.
#   L schon gebaut laut Board-Zeile (OKoEM Schritt 2, Maintainer 27.12.2026): tests/board-nach-release.zsh --lage (Checkout wie B)
#     meldet einen nicht zurückgenommenen Commit mit „Board: <Kennung>“ ohne „teilweise“ auf einem Zweig oder auf main; nicht,
#     wenn der letzte Vermerk im Text eine Rückgabe ist (Fehlversuch, zurück auf Todo, „Abnahme: Rest“/„Mangel“; director
#     27.12.2026: ein abgelehnter Eintrag muss nachbaubar bleiben). Lage nicht lesbar: eine Zeile, nichts gesperrt.
# Jeder übersprungene Eintrag steht mit Grund und Beginn in ~/halo-nacht/nicht-waehlbar.tsv (HALO_NICHT_WAEHLBAR; Spalten
# Item-ID, Art A|B|wartet, seit (Epoche), Grund, Titel, gemeldet (Epoche oder -)); Zeilen „wartet“ schreibt tests/lauf.sh, hier
# bleiben sie, solange der Eintrag offen ist und den Zusatz trägt. Grund je Eintrag auf stderr. Fehlt in-arbeit.tsv, der Checkout
# oder der Commit, wird nicht gesperrt (ein Fehler der Prüfung sperrt nie).
#
#   tests/gruppe-waehlen.zsh --frei <Punkte> --phase nacht|tag|abend --bis <HH:MM> [--ohne <Datei mit IDs>] [--jetzt <ISO>]
# Ausgabe: Zeile 1 „gruppe <Name>“, danach je Eintrag „<Item-ID>\t<Aufwand>\t<Modell>\t<Titel>“; eine Begründung auf
# stderr. Exitcode 1 = nichts wählbar, 2 = Aufruf, 3 = Board nicht lesbar.
#
#   tests/gruppe-waehlen.zsh --ungetestet --repo <Repo> [--jetzt <ISO>]
# Auswahlregel Punkt 8 (AGENTS.md; director 20.12.2026): „ein Eintrag „Wartet auf Prüfung“ ohne Testlauf seit über 2 Tagen
# wird zuerst getestet“. Ausgabe je solchem Eintrag „<Item-ID>\t<Hash>\t<Titel>“; tests/lauf.sh stellt dann eine Testrunde
# des Stands origin/main (--pruefen) vor die Warteschlange. Seit über 2 Tagen: Status seit mehr als 48 Stunden „Wartet auf
# Prüfung“ (statusSeit aus board.sh export, sonst Commit-Zeit). Ohne Testlauf: kein beendeter Lauf von test.yml auf main
# (grün oder rot, Push oder von Hand) enthält seinen Commit (Hash aus „auf main als <Hash>“, sonst aus einem Absatz
# „committet“; nur Commits auf origin/main zählen, ohne solchen kein Treffer). Exitcode 1 = keiner, 3 = Board oder CI-Liste nicht lesbar.
# Werte aus tests/lauf.conf (wie tests/frei-messen.zsh). Zum Proben: HALO_GW_BOARD (JSON wie „board.sh export“),
# HALO_VORRANG, HALO_GW_VERBRAUCH, HALO_GW_GETESTET (Hashes der getesteten main-Stände statt gh run list).
emulate -L zsh
setopt extendedglob
export TZ=Europe/Vienna
HIER=${0:A:h}

FREI= PHASE= BIS= OHNE= JETZT= UNG= REPO=
while (( $# )); do
  case $1 in
    --ungetestet) UNG=1; shift ;;
    --repo) REPO=$2; shift 2 ;;
    --frei) FREI=$2; shift 2 ;;
    --phase) PHASE=$2; shift 2 ;;
    --bis) BIS=$2; shift 2 ;;
    --ohne) OHNE=$2; shift 2 ;;
    --jetzt) JETZT=$2; shift 2 ;;
    *) print -u2 "Aufruf: ${0:t} --frei <Punkte> --phase <p> --bis <HH:MM> [--ohne <Datei>] [--jetzt <ISO>]"; exit 2 ;;
  esac
done
if [[ -n $UNG ]]; then [[ -d $REPO ]] || { print -u2 "Aufruf: ${0:t} --ungetestet --repo <Repo> [--jetzt <ISO>]"; exit 2 }
else [[ $FREI == (-|)<->(.<->|) && -n $PHASE && $BIS == <->:<-> ]]; fi || { print -u2 "Aufruf: ${0:t} --frei <Punkte> --phase <p> --bis <HH:MM>"; exit 2 }

typeset -A K
K=(GRUPPE_MIN 3 GRUPPE_MAX_NACHT 6 GRUPPE_MAX_TAG 4 PUNKTE_JE_AUFWAND_SONNET 0.3 PUNKTE_JE_AUFWAND_OPUS 0.8 RUNDE_MAX 120 TESTRUNDE 90)
KONF=${HALO_LAUF_CONF:-$HOME/.config/halo-spaces/lauf.conf}
[[ -r $KONF ]] || KONF=$HIER/lauf.conf
for f in $KONF ${KONF:h}/lauf-lokal.conf; do
  [[ -r $f ]] || continue
  while IFS= read -r z; do
    [[ $z == (#b)([A-Z_]##)=([^ #]#)* ]] || continue
    (( ${+K[$match[1]]} )) && K[$match[1]]=$match[2]
  done < $f
done

T=$(mktemp -d) || exit 1
trap 'rm -rf $T' EXIT
if [[ -n $HALO_GW_BOARD ]]; then cp $HALO_GW_BOARD $T/board.json
else zsh $HIER/board.sh export > $T/board.json 2>/dev/null || { print -u2 "Board nicht lesbar"; exit 3 }; fi

# --- Punkt 8: „Wartet auf Prüfung“ über 2 Tage ohne Testlauf ---
if [[ -n $UNG ]]; then
  jq -e '.items | type == "array"' $T/board.json >/dev/null 2>&1 || { print -u2 "Board nicht lesbar"; exit 3 }
  # beendete Läufe von test.yml auf main (grün oder rot); gh nicht lesbar: Exitcode 3 (sonst gälte jeder als ungetestet)
  if (( ${+HALO_GW_GETESTET} )); then GET=$HALO_GW_GETESTET
  else
    GET=$(gh run list -R sruf79/halo-spaces -w test.yml -b main -L 50 --json headSha,conclusion,event \
      --jq '.[] | select((.conclusion == "success" or .conclusion == "failure") and (.event == "push" or .event == "workflow_dispatch")) | .headSha' 2>/dev/null) \
      || { print -u2 "CI-Liste nicht lesbar (gh run list)"; exit 3 }
    GET=${(j: :)${(f)GET}}
  fi
  GW_JETZT=$JETZT GW_GET=$GET python3 -X utf8 -I - $T/board.json $REPO <<'PY'
import json, os, re, subprocess, sys, datetime as dt
from zoneinfo import ZoneInfo
e = os.environ
W = ZoneInfo("Europe/Vienna")
jetzt = dt.datetime.fromisoformat(e["GW_JETZT"]).astimezone(W) if e.get("GW_JETZT") else dt.datetime.now(W)
repo = sys.argv[2]
get = [g for g in (e.get("GW_GET") or "").split() if g]
def git(*a):
    r = subprocess.run(["git", "-C", repo, *a], capture_output=True, text=True)
    return r.returncode, r.stdout.strip()
def auf_main(h): return git("merge-base", "--is-ancestor", h, "origin/main")[0] == 0
def getestet(h): return any(git("merge-base", "--is-ancestor", h, g)[0] == 0 for g in get)
ALS = re.compile(r"auf main als ([0-9a-f]{7,40})(?![0-9A-Za-z])")
HEX = re.compile(r"(?<![0-9A-Za-z#])[0-9a-f]{7,40}(?![0-9A-Za-z])")
treffer = 0
for it in json.load(open(sys.argv[1], encoding="utf-8"))["items"]:
    if (it.get("status") or "") != "Wartet auf Prüfung": continue
    body = it.get("body") or ""
    hs = ALS.findall(body)
    if not hs:
        hs = [m for a in re.split(r"\n\s*\n", body) if re.search(r"committet", a, re.I) for m in HEX.findall(a) if not m.isdigit()]
    hs = [h for h in dict.fromkeys(hs) if git("rev-parse", "-q", "--verify", h + "^{commit}")[0] == 0 and auf_main(h)]
    if not hs: continue
    seit = it.get("statusSeit")
    if seit: seit = dt.datetime.fromisoformat(seit.replace("Z", "+00:00"))
    else: seit = dt.datetime.fromtimestamp(max(int(git("log", "-1", "--format=%ct", h)[1] or 0) for h in hs), dt.timezone.utc)
    if jetzt - seit <= dt.timedelta(hours=48): continue
    offen = [h for h in hs if not getestet(h)]
    if not offen: continue
    treffer += 1
    print("%s\t%s\t%s" % (it["id"], offen[0], " ".join((it.get("title") or "").split())))
if not treffer: print("keine Einträge „Wartet auf Prüfung“ über 2 Tage ohne Testlauf", file=sys.stderr); sys.exit(1)
PY
  exit $?
fi

# Lage aus den Board-Zeilen (eine Stelle: tests/board-nach-release.zsh --lage), mit dem schon geladenen Board
SPACES=${HALO_SPACES_REPO:-$HOME/halo-spaces}
BNR=$HIER/board-nach-release.zsh; [[ -r $BNR ]] || BNR=$SPACES/tests/board-nach-release.zsh
print -r -- "[[ \$1 == export ]] && cat $T/board.json" > $T/board-attrappe.zsh
if [[ -r $BNR ]] && HALO_REPO=$SPACES HALO_BNR_BOARD="zsh $T/board-attrappe.zsh" zsh $BNR --lage > $T/lage.tsv 2>$T/lage.err; then :
else print -u2 "Baubar-Prüfung L übersprungen (Lage nicht lesbar: $(head -c 160 $T/lage.err 2>/dev/null | tr '\n' ' ')) – sperrt nichts"; rm -f $T/lage.tsv; fi
GW_LAGE=$T/lage.tsv \
GW_IN_ARBEIT=${HALO_IN_ARBEIT:-$HOME/halo-nacht/in-arbeit.tsv} GW_SPACES=${HALO_SPACES_REPO:-$HOME/halo-spaces} \
GW_NW=${HALO_NICHT_WAEHLBAR:-$HOME/halo-nacht/nicht-waehlbar.tsv} \
GW_FREI=$FREI GW_PHASE=$PHASE GW_BIS=$BIS GW_JETZT=$JETZT GW_OHNE=$OHNE \
GW_VORRANG=${HALO_VORRANG:-$HOME/halo-nacht/vorrang.txt} GW_VERBRAUCH=${HALO_GW_VERBRAUCH:-$HOME/halo-nacht/verbrauch-je-eintrag.tsv} \
GW_MIN=$K[GRUPPE_MIN] GW_MAX=$( [[ $PHASE == nacht ]] && print $K[GRUPPE_MAX_NACHT] || print $K[GRUPPE_MAX_TAG] ) \
GW_PS=$K[PUNKTE_JE_AUFWAND_SONNET] GW_PO=$K[PUNKTE_JE_AUFWAND_OPUS] GW_BAU=$K[RUNDE_MAX] GW_TEST=$K[TESTRUNDE] \
python3 -X utf8 -I - $T/board.json <<'PY'
import json, os, re, subprocess, sys, time, datetime as dt
from zoneinfo import ZoneInfo
e = os.environ
W = ZoneInfo("Europe/Vienna")
jetzt = dt.datetime.fromisoformat(e["GW_JETZT"]).astimezone(W) if e.get("GW_JETZT") else dt.datetime.now(W)
frei, phase = float(e["GW_FREI"]), e["GW_PHASE"]
gmin, gmax = int(e["GW_MIN"]), int(e["GW_MAX"])
def warum(s): print(s, file=sys.stderr)
def lies(p):
    try: return open(p, encoding="utf-8").read().splitlines()
    except OSError: return []
items = json.load(open(sys.argv[1], encoding="utf-8"))["items"]
ohne = {z.split()[0] for z in lies(e.get("GW_OHNE") or "") if z.strip()}
vorrang = [z.split()[0] for z in lies(e["GW_VORRANG"]) if z.strip() and not z.lstrip().startswith("#") and not z.lstrip().startswith("spar:")]
verbrauch = {}
for z in lies(e["GW_VERBRAUCH"]):
    t = z.split("\t")
    if len(t) >= 2:
        try: verbrauch[t[0]] = float(t[1])
        except ValueError: pass
ZEILE = re.compile(r"^Aufwand: ([1-9]|10) · Modell: (Sonnet|Opus)( · wartet auf .+)?$", re.M)
VERMERK = re.compile(r"committet|Fehlversuch|zurückgenommen|zurück ohne|zurück auf|ganze Gruppe zurück|ohne Ergebnis|Abnahme:\s*Rest", re.I)
def unterwegs(body):
    last = None
    for a in re.split(r"\n\s*\n", body or ""):
        m = VERMERK.search(a)
        if m: last = m.group(0).lower()
    return last == "committet"
def anfang(t):
    return re.split(r"[:(/,]", t, maxsplit=1)[0].strip() or t

# --- Baubar-Prüfung (Teil B); jeder Fehler hier sperrt nichts ---
JETZT_S = int(jetzt.timestamp())
TAG3, TAG14 = 3 * 86400, 14 * 86400
def von_hand():   # Frage A: {Item-ID: Grund}
    aus = {}
    zeilen = lies(e.get("GW_IN_ARBEIT") or "")
    if not zeilen: warum("Baubar-Prüfung A: %s fehlt oder ist leer – nichts von Hand belegt" % (e.get("GW_IN_ARBEIT") or "in-arbeit.tsv"))
    for z in zeilen:
        t = z.split("\t")
        if len(t) >= 7 and t[0].isdigit() and t[6].strip() == "hand" and 0 <= JETZT_S - int(t[0]) < TAG3:
            aus[t[1]] = "von Hand belegt seit %s (in-arbeit.tsv, Zweig %s)" % (
                dt.datetime.fromtimestamp(int(t[0]), W).strftime("%d.%m. %H:%M"), t[4] or "-")
    return aus
class Repo:
    def __init__(self, pfad):
        self.p = pfad
        self.mains = [r for r in ("origin/main", "main") if self.git("rev-parse", "-q", "--verify", r + "^{commit}")[0] == 0]
        self.pids = None
        if not self.mains: raise RuntimeError("kein main")
        refs = self.git("for-each-ref", "--format=%(refname)\t%(refname:short)\t%(committerdate:unix)", "refs/heads", "refs/remotes", streng=True)[1]
        self.zweige = []
        for z in refs.splitlines():
            t = z.split("\t")
            if len(t) == 3 and t[0] not in ("refs/heads/main", "refs/remotes/origin/main", "refs/remotes/origin/HEAD") and t[2].isdigit():
                self.zweige.append((t[0], t[1], int(t[2])))
    def git(self, *a, eingabe=None, streng=False):   # streng: Fehler von git ist ein Fehler der Prüfung (wird gemeldet, sperrt nichts)
        r = subprocess.run(["git", "-C", self.p, *a], capture_output=True, text=True, input=eingabe, timeout=60)
        if streng and r.returncode != 0: raise RuntimeError("git %s: Exitcode %d %s" % (a[0], r.returncode, r.stderr.strip()[:120]))
        return r.returncode, r.stdout.strip()
    def auf_main(self, h):
        return any(self.git("merge-base", "--is-ancestor", h, m)[0] == 0 for m in self.mains)
    def patch_id(self, h):
        r = subprocess.run("git -C '%s' show %s | git patch-id --stable" % (self.p, h), shell=True, capture_output=True, text=True, timeout=60)
        return (r.stdout.split() or [None])[0]
    def patch_auf_main(self, h):
        if self.pids is None:
            r = subprocess.run("git -C '%s' log --no-merges --since=30.days -p %s | git patch-id --stable" % (self.p, " ".join(self.mains)),
                               shell=True, capture_output=True, text=True, timeout=120)
            self.pids = {z.split()[0] for z in r.stdout.splitlines() if z.strip()}
        pid = self.patch_id(h)
        return bool(pid) and pid in self.pids
    def neben(self, h):   # Commit nur auf einem Nebenzweig → Name des Zweigs, sonst None
        if self.auf_main(h) or self.patch_auf_main(h): return None
        z = self.git("for-each-ref", "--contains", h, "--format=%(refname:short)", "refs/heads", "refs/remotes", streng=True)[1].split()
        z = [x for x in z if x not in ("main", "origin/main", "origin/HEAD", "origin")]
        return z[0] if z else None
HEXW = re.compile(r"(?<![0-9A-Za-z#/])[0-9a-f]{7,40}(?![0-9A-Za-z])")
LOESCHT = re.compile(r"Fehlversuch|zurückgenommen|Rücknahme", re.I)
# Maintainer 25.12.2026 (direkt in neon): ein genannter Commit sperrt nur, wenn im selben Satz „gebaut“, „committet“ oder „fertig“
# steht (Groß-/Kleinschreibung und Beugung egal, nur diese drei Wörter); Satzgrenze: Punkt vor Leerraum/Zeilenende oder Zeilenumbruch
GEBAUT = re.compile(r"(?<![A-Za-zÄÖÜäöüß])(?:gebaut|committet|fertig)(?:e|en|er|es|em)?(?![A-Za-zÄÖÜäöüß])", re.I)
SATZ = re.compile(r"\.(?:\s|$)|\n")
def gebaute_hashes(absatz):
    return [m for s_ in SATZ.split(absatz) if GEBAUT.search(s_) for m in HEXW.findall(s_) if not m.isdigit() and re.search(r"[a-f]", m)]
def nebenzweig(kand_items):   # Frage B: {Item-ID: Grund}
    aus = {}
    sp = e.get("GW_SPACES") or ""
    if not os.path.isdir(os.path.join(sp, ".git")) and not os.path.isfile(os.path.join(sp, ".git")):
        warum("Baubar-Prüfung B übersprungen (Checkout %r ohne .git) – sperrt nichts" % sp); return aus
    r = Repo(sp)
    # Hashes je Eintrag: nur Absätze nach dem letzten Vermerk „Fehlversuch“/„zurückgenommen“ (der Commit gilt dann nicht mehr)
    je = {}
    for it in kand_items:
        abs_ = re.split(r"\n\s*\n", it.get("body") or "")
        letzte = max([i for i, a in enumerate(abs_) if LOESCHT.search(a)] or [-1])
        hs = [m for a in abs_[letzte + 1:] for m in gebaute_hashes(a)]
        if hs: je[it["id"]] = list(dict.fromkeys(hs))
    alle = sorted({h for hs in je.values() for h in hs})
    voll = {}
    if alle:
        rc, out = r.git("cat-file", "--batch-check=%(objectname) %(objecttype)", eingabe="".join(h + "^{commit}\n" for h in alle), streng=True)
        for h, z in zip(alle, out.splitlines()):
            t = z.split()
            if len(t) == 2 and t[1] == "commit": voll[h] = t[0]
    alter = {}
    if voll:
        out = r.git("log", "--no-walk=unsorted", "--format=%H %ct", *sorted(set(voll.values())), streng=True)[1]
        for z in out.splitlines():
            t = z.split()
            if len(t) == 2 and t[1].isdigit(): alter[t[0]] = int(t[1])
    geprueft = {}
    for i, hs in je.items():
        for h in hs:
            f = voll.get(h)
            if not f or JETZT_S - alter.get(f, 0) > TAG14: continue
            if f not in geprueft: geprueft[f] = r.neben(f)
            if geprueft[f]:
                aus[i] = "Text nennt Commit %s, nur auf Nebenzweig %s" % (h[:8], geprueft[f]); break
    # Zweig mit Kurz-Kennung im Namen, höchstens 14 Tage alt, mit Commits nicht auf main
    junge = [z for z in r.zweige if JETZT_S - z[2] <= TAG14]
    warum("Baubar-Prüfung B: %d Einträge geprüft, %d mit gebautem Commit im Satz (%d Hashes, %d im Checkout gefunden, %d jünger als 14 Tage), %d Zweige jünger als 14 Tage, %d vorerst gesperrt" % (
        len(kand_items), len(je), len(alle), len(voll), sum(1 for f in voll.values() if JETZT_S - alter.get(f, 0) <= TAG14), len(junge), len(aus)))
    for it in kand_items:
        if it["id"] in aus: continue
        k = it["id"][-5:]
        muster = re.compile(r"(?:^|[/_.-])%s(?:[/_.-]|$)" % re.escape(k), re.I)
        for ref, kurz, _ in junge:
            if not muster.search(kurz.split("/", 1)[1] if kurz.startswith("origin/") else kurz): continue
            offen = [z[2:] for z in r.git("cherry", r.mains[0], ref)[1].splitlines() if z.startswith("+ ")]
            offen = [c for c in offen if not r.auf_main(c)]
            if offen:
                aus[it["id"]] = "Zweig %s mit %d Commit(s) nicht auf main" % (kurz, len(offen)); break
    return aus
def schon_gebaut():   # Frage L: {Item-ID: Grund}
    aus = {}
    p = e.get("GW_LAGE") or ""
    if not os.path.isfile(p): return aus
    for z in lies(p):
        t = z.split("\t")
        if len(t) >= 8 and t[2] in ("zweig", "main") and t[5] == "-" and t[7] != "rueckgabe":
            aus[t[0]] = "schon gebaut auf %s (Commit %s, Board-Zeile)" % (t[4] if t[2] == "zweig" else "main", t[3])
    return aus
gesperrt = {}
def sonst_waehlbar(it):   # dieselben Bedingungen wie unten, ohne die Baubar-Prüfung (nur solche Einträge prüfen und auflisten)
    st, body = it.get("status") or "", it.get("body") or ""
    if st not in ("Todo", "In Progress") or it["id"] in ohne or (st == "In Progress" and unterwegs(body)): return False
    m = ZEILE.search(body)
    return not (m and m.group(3))
offen_items = [it for it in items if sonst_waehlbar(it)]
for art, f in (("L", lambda: schon_gebaut()), ("A", lambda: von_hand()), ("B", lambda: nebenzweig(offen_items))):
    try:
        for i, g in f().items(): gesperrt.setdefault(i, (art, g))
    except Exception as x:
        warum("Baubar-Prüfung %s übersprungen (%s) – sperrt nichts" % (art, x))
warum("Baubar-Prüfung: %d Kandidaten geprüft, %d gesperrt" % (len(offen_items), len(gesperrt)))
kand = []
for it in items:
    st, t, body = it.get("status") or "", it.get("title") or "", it.get("body") or ""
    if st not in ("Todo", "In Progress") or it["id"] in ohne or (st == "In Progress" and unterwegs(body)): continue
    m = ZEILE.search(body)
    if m and m.group(3): continue
    if it["id"] in gesperrt:
        warum("nicht %s %s „%s“: %s" % ("wählbar" if gesperrt[it["id"]][0] == "L" else "baubar", it["id"][-5:], " ".join(t.split())[:70], gesperrt[it["id"]][1])); continue
    a, mod = (int(m.group(1)), m.group(2)) if m else (5, "Opus")
    modell = "sonnet" if a <= 4 else mod.lower()
    kosten = verbrauch.get(it["id"], a * float(e["GW_PS"] if modell == "sonnet" else e["GW_PO"]))
    kand.append(dict(id=it["id"], t=t, a=a, m=modell, k=kosten, ip=st == "In Progress", g=anfang(t),
                     krit=bool(re.search(r"^Kritisch: ja\s*$", body, re.M)),
                     flacker=bool(re.search(r"flacker", t + "\n" + body, re.I))))
# Liste der nicht wählbaren Einträge: A/B neu aus dieser Prüfung (Beginn bleibt), „wartet“ (tests/lauf.sh) bleibt, solange der
# Eintrag offen ist und den Zusatz trägt
def liste_schreiben():
    p = e.get("GW_NW") or ""
    if not p: return
    alt = {}
    for z in lies(p):
        t = z.split("\t")
        if len(t) >= 6 and t[2].isdigit(): alt[(t[0], t[1])] = t
    offen = {it["id"]: it for it in items if (it.get("status") or "") != "Done"}
    neu = []
    for (i, art), t in alt.items():
        if art == "wartet" and i in offen:
            m = ZEILE.search(offen[i].get("body") or "")
            if m and m.group(3): neu.append(t[:6])
    for i, (art, g) in gesperrt.items():
        if i not in offen: continue
        a = alt.get((i, art))
        ti = " ".join((offen[i].get("title") or "").split())
        neu.append([i, art, a[2] if a else str(JETZT_S), g.replace("\t", " "), ti.replace("\t", " "), a[5] if a else "-"])
    try:
        with open(p + ".neu", "w", encoding="utf-8") as f:
            for t in neu: f.write("\t".join(t) + "\n")
        os.replace(p + ".neu", p)
    except OSError as x:
        warum("nicht-waehlbar.tsv nicht schreibbar (%s)" % x)
liste_schreiben()
def ausgabe(name, liste, grund):
    warum("%s: %s" % (name, grund))
    print("gruppe %s" % name)
    for k in liste: print("%s\t%d\t%s\t%s" % (k["id"], k["a"], k["m"], k["t"].replace("\t", " ")))
    sys.exit(0)
# Stufe 2: Vorzug (auch bei frei ≤ 0)
vz = [k for v in vorrang for k in kand if k["id"] == v][:gmax]
if vz: ausgabe("vorzug", vz, "Vorzug aus vorrang.txt (%d)" % len(vz))
# Stufe 3: kritisch (darf allein)
kr = sorted([k for k in kand if k["krit"]], key=lambda k: (not k["ip"], -k["a"], k["t"], k["id"]))[:gmax]
if kr: ausgabe("kritisch", kr, "Zeile „Kritisch: ja“ (%d)" % len(kr))
if frei <= 0:
    warum("frei %.1f ≤ 0: nur Vorzug und kritische Fehler, keine vorhanden" % frei); sys.exit(1)
# Nachts nur, was bis --bis grün auf main sein kann
if phase == "nacht":
    h, mi = map(int, e["GW_BIS"].split(":"))
    bis = jetzt.replace(hour=h, minute=mi, second=0, microsecond=0)
    if bis <= jetzt: bis += dt.timedelta(days=1)
    if jetzt + dt.timedelta(minutes=int(e["GW_BAU"]) + int(e["GW_TEST"])) > bis:
        warum("nachts: Bau %s + Testrunde %s Min. reichen nicht bis %s" % (e["GW_BAU"], e["GW_TEST"], e["GW_BIS"])); sys.exit(1)
# Stufen 4/5: Gruppen nach Titelanfang
gruppen = {}
for k in kand:
    if re.match(r"(Ablauf|Betrieb)\b", k["g"]): continue
    if re.match(r"Tests\b", k["g"]) and not k["flacker"]: continue
    gruppen.setdefault(k["g"], []).append(k)
beste = None
for name, liste in gruppen.items():
    liste.sort(key=lambda k: (not k["ip"], -k["a"], k["t"], k["id"]))
    wahl, summe = [], 0.0
    for k in liste:
        if len(wahl) >= gmax: break
        if summe + k["k"] <= frei: wahl.append(k); summe += k["k"]
    if not wahl: continue
    schluessel = (any(k["ip"] for k in liste), len(wahl) >= gmin, sum(k["a"] for k in liste), len(liste))
    if beste is None or schluessel > beste[0] or (schluessel == beste[0] and name < beste[1]): beste = (schluessel, name, wahl, summe)
if not beste:
    warum("frei %.1f: keine Gruppe mit passendem Eintrag (%d Kandidaten)" % (frei, len(kand))); sys.exit(1)
s, name, wahl, summe = beste
ausgabe(name, wahl, "%s, Gesamtaufwand %d aus %d Einträgen, gewählt %d, geschätzt %.1f von %.1f Punkten%s" % (
    "mit In Progress" if s[0] else "Todo", s[2], s[3], len(wahl), summe, frei, "" if s[1] else ", weniger als %d (keine größere Gruppe passt)" % gmin))
PY
