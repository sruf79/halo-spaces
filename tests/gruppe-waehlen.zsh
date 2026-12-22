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

GW_FREI=$FREI GW_PHASE=$PHASE GW_BIS=$BIS GW_JETZT=$JETZT GW_OHNE=$OHNE \
GW_VORRANG=${HALO_VORRANG:-$HOME/halo-nacht/vorrang.txt} GW_VERBRAUCH=${HALO_GW_VERBRAUCH:-$HOME/halo-nacht/verbrauch-je-eintrag.tsv} \
GW_MIN=$K[GRUPPE_MIN] GW_MAX=$( [[ $PHASE == nacht ]] && print $K[GRUPPE_MAX_NACHT] || print $K[GRUPPE_MAX_TAG] ) \
GW_PS=$K[PUNKTE_JE_AUFWAND_SONNET] GW_PO=$K[PUNKTE_JE_AUFWAND_OPUS] GW_BAU=$K[RUNDE_MAX] GW_TEST=$K[TESTRUNDE] \
python3 -X utf8 -I - $T/board.json <<'PY'
import json, os, re, sys, datetime as dt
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
kand = []
for it in items:
    st, t, body = it.get("status") or "", it.get("title") or "", it.get("body") or ""
    if st not in ("Todo", "In Progress") or it["id"] in ohne or (st == "In Progress" and unterwegs(body)): continue
    m = ZEILE.search(body)
    if m and m.group(3): continue
    a, mod = (int(m.group(1)), m.group(2)) if m else (5, "Opus")
    modell = "sonnet" if a <= 4 else mod.lower()
    kosten = verbrauch.get(it["id"], a * float(e["GW_PS"] if modell == "sonnet" else e["GW_PO"]))
    kand.append(dict(id=it["id"], t=t, a=a, m=modell, k=kosten, ip=st == "In Progress", g=anfang(t),
                     krit=bool(re.search(r"^Kritisch: ja\s*$", body, re.M)),
                     flacker=bool(re.search(r"flacker", t + "\n" + body, re.I))))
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
