#!/bin/zsh
# Abnahme der Design-Einträge je Lauf, unabhängig vom Release (Auswahlregel Teil 5; neue Fassung Punkt 11, Maintainer
# 20.12.2026 „ja“: „Jede Tagesroutine-Runde und jeder Nachtlauf nimmt zuerst Design-Einträge ‚Wartet auf Prüfung‘ ab, deren
# Commit grün auf main ist (designer-Unteragent, tests/abnahme-auftrag.md); abgelehnt → In Bearbeitung + Fehlversuch.
# abnahme-nach-release.zsh (Aufruf aus publish.sh) … entfallen“; ersetzt „Abnahme nach jedem Release“ vom 20.11.2026, W12;
# Lücken 6 und 8 „ja“). Gerufen von den alten Läufen und der 24-Stunden-Schleife gleich, vor der Auswahl einer Gruppe.
#
#   tests/abnahme-je-lauf.zsh [--probe] [--frei <Punkte>] [--abend]
#   tests/abnahme-je-lauf.zsh --abend-ohne | --abend-melden
#     --probe   Kandidaten ohne Claude zeigen (liest Board, git, gh), schreibt nichts (mit --abend auch die Liste „nicht geprüft“)
#     --frei    freies Kontingent des Aufrufers (Soll am Fensterende − Verbrauch); ≤ 0 → keine Abnahme (Lücke 8)
#
# Abnahme am Abend (Maintainer 27.12.2026 direkt in neon: „Baut am Mo 28.12. nach OKoEM Schritt 2 die tägliche Abnahme um
# 23:00 laut Regelwortlaut und Abschnitt 4 in ~/halo-director/2026-12-27-fable-abnahme-regel.md, mit Opus.“; Ergänzungen des
# directors 28.12.2026). Den Start macht tests/leitstand-status.zsh 23:00 bis 00:00 alle 5 Minuten, solange für den Abend kein
# Vermerk steht; ein Lauf nach 00:00 gehört zum Vortag (Abendtag, HALO_ABJ_ABEND_TAG).
#     --abend   ohne die Sperre „heute ausgelassen“; erkennt zusätzlich jeden Absatz mit „Abnahme“ und „designer“ (jede
#               Schreibweise, ohne Urteil) und nimmt die Lage aus tests/board-nach-release.zsh --lage (Zeile „Board:“ im
#               Commit; main/release statt der Hash-Suche, sonst Hash-Suche wie oben); Claude höchstens 40 Minuten und nie über
#               00:40; Liste „nicht geprüft, Grund“ (kein Commit erkannt, nicht im Hauptstand, nicht grün, zurückgenommen,
#               ausgelassen, ohne Ergebnis). Vermerk ~/halo-nacht/abnahme-abend.txt („<Abendtag>\t<Ergebnis>\t<Zeit>“) erst nach
#               einem echten Ergebnis (keine Kandidaten oder Urteile geschrieben); verschoben, läuft schon, Board nicht lesbar
#               oder Claude ohne Ergebnis: kein Vermerk, der Leitstand versucht es 5 Minuten später wieder. Die Liste geht
#               einmal je Abend in den Morgenbrief (abnahme-abend-brief.txt) und als Meldung an den director, zugestellt ab
#               06:30 (abnahme-abend-melden.txt); ein Eintrag, der zum zweiten Abend offen ist, steht dort als „director
#               entscheidet heute“ (Regel Satz 5, abnahme-abende.tsv), die Meldung beginnt dann mit AUFTRAG.
#     --abend-ohne   ab 00:00 ohne Vermerk: einmal Zeile „um 00:00 nichts abgenommen, Grund …“ mit der Liste des letzten
#               Versuchs (abnahme-abend-liste.txt) für Morgenbrief und director, Vermerk „ohne“ (Regel Satz 4)
#     --abend-melden zugestellt eine wartende Meldung an den director (an_neon), ab 06:30 vom Leitstand gerufen
#
# Kandidaten (ein Skriptschritt ohne Claude, Lücke 8): Status „Wartet auf Prüfung“, ein Absatz „zur Abnahme“ ohne spätere
# Notiz „abgenommen“, „Abnahme: Mangel“ oder „Abnahme: Rest“; alle Hashes der „committet“-Absätze liegen auf origin/main
# (Vorfahr oder derselbe Patch), mindestens einer, und sind „grün“ (Lücke 6: der Commit liegt auf main und ein voller
# CI-Lauf von test.yml eines Standes, der ihn enthält, war grün; ein Release-Tag, der ihn enthält, zählt ebenso).
# Schon an den Maintainer gegebene Fragen nicht nochmals (~/halo-nacht/abnahme-gefragt.txt).
# Hänger-Prüfung im Kandidaten-Schritt (Lücke 1, Fable-Prüfung 22.12.2026 Abschnitt 7 d, Auftrag director/Maintainer
# 23.12.2026): Steht nach dem letzten „zur Abnahme“ als letztes Urteil „Abnahme: Mangel“ oder „Abnahme: Rest“ und folgt
# danach ein „committet“-Absatz (Nachbau ohne neues „zur Abnahme“), gilt der Eintrag als Kandidat (Hashes wie oben). Folgt
# keiner, ist das Urteil da, der Statuswechsel aber nicht geschehen: Notiz „zurück auf In Progress: Abnahme-Urteil offen“
# und Status In Progress (die Wörter „zurück auf“ machen ihn für gruppe-waehlen.zsh wählbar); bei --probe nur Anzeige.
# Nur bei Treffern, freiem Mac (tests/mac-frei.zsh) und frei > 0 startet ein Opus-Unteragent für alle Treffer zusammen
# (Abnahme des designers immer Opus, W4), höchstens ABJ_DAUER Minuten (Standard 60, Bauplan 24 h „Abnahme hängt“), in
# einer Arbeitskopie am Stand origin/main. Nicht frei: Ausgabe „verschoben“, Exitcode 0, der nächste Lauf versucht es.
# Ergebnis (Zeilen „<art>\t<id>\t<Text>“ wie in tests/abnahme-auftrag.md), das Skript schreibt ins Board:
#   abgenommen  → Notiz „abgenommen <Datum> (Abnahme je Lauf, main <Hash>): …“; Status bleibt „Wartet auf Prüfung“,
#                 Done setzt board-nach-release.zsh mit dem nächsten Release (Lücke 6)
#   mangel      → Notiz „Abnahme: Mangel – …“, dann Fehlversuch (tests/fehlversuch.zsh: In Progress, beim zweiten Fehlgeschlagen)
#   rest        → Notiz „Abnahme: Rest offen – …“, Zeile in ~/halo-aufgaben/abnahme-rest.md (Morgenbrief), Status In Progress
#                 (der Rest ist der nächste Schritt; kein Fehlversuch, der geprüfte Teil hielt)
#   maintainer  → Zeile in ~/halo-aufgaben/abnahme-maintainer.md (Morgenbrief, [handeln]), Status „Wartet auf OK“ (NF 10)
#   ausgelassen → Zeile in ~/halo-nacht/abnahme-ausgelassen.txt (id, Datum, Hash des Eintragstexts, gemeldet 0/1) und einmal
#                 je Auslassung INFO an den director mit dem Grund; der Eintrag ist erst wieder Kandidat, wenn sein Text am
#                 Board geändert ist (anderer Hash) oder ab dem nächsten Kalendertag (Maintainer 24.12.2026, Ausfall: am
#                 Eintrag stand ein falscher Commit, jede Runde der Schleife prüfte ihn vergeblich neu); eine nicht
#                 zugestellte Meldung versucht der nächste Lauf erneut
# Nie Done, nie Code, nie Push. Board nicht lesbar: nichts tun, Exitcode 1. Ein Lauf zur Zeit (~/halo-nacht/abnahme-lauf.lock.d).
# Protokoll ~/halo-nacht/abnahme-je-lauf.log, Bericht ~/halo-berichte/<datum>-abnahme-lauf.md.
# Zum Proben: HALO_REPO, HALO_ABJ_BOARD (statt „zsh tests/board.sh“), HALO_ABJ_FV (statt „zsh tests/fehlversuch.zsh“),
# HALO_ABJ_CLAUDE (statt „claude“), HALO_ABJ_NACHT, HALO_ABJ_BERICHTE, HALO_ABJ_FRAGEN, HALO_ABJ_REST, HALO_ABJ_WT,
# HALO_ABJ_GRUEN (grüne main-Stände, durch Leerzeichen getrennt, statt gh), HALO_ABJ_MAC (frei | <Grund>),
# HALO_ABJ_KONTINGENT (Zeile wie kontingent.sh), HALO_ABJ_MELDEN (Befehl „<Text>“ statt an_neon an den director, 0 = zugestellt),
# HALO_ABJ_HEUTE (Datum JJJJ-MM-TT statt heute), HALO_ABJ_ABEND_TAG (Abendtag), HALO_ABJ_LAGE (Datei wie
# board-nach-release.zsh --lage), HALO_ABJ_ABEND_OUT (Ausgabe des letzten Abendlaufs, Standard ~/halo-nacht/abnahme-abend.out).
emulate -L zsh
setopt pipe_fail extendedglob
HIER=${0:A:h} NAME=${0:t}
REPO=${HALO_REPO:-${HIER:h}}
BOARD_CMD=(${=${HALO_ABJ_BOARD:-zsh $HIER/board.sh}})
FV_CMD=(${=${HALO_ABJ_FV:-zsh $HIER/fehlversuch.zsh}})
CLAUDE_CMD=(${=${HALO_ABJ_CLAUDE:-claude}})
NACHT=${HALO_ABJ_NACHT:-$HOME/halo-nacht}
BERICHTE=${HALO_ABJ_BERICHTE:-$HOME/halo-berichte}
FRAGEN=${HALO_ABJ_FRAGEN:-$HOME/halo-aufgaben/abnahme-maintainer.md}
REST=${HALO_ABJ_REST:-$HOME/halo-aufgaben/abnahme-rest.md}
GEFRAGT=$NACHT/abnahme-gefragt.txt
AUSGELASSEN=$NACHT/abnahme-ausgelassen.txt   # <id>\t<Datum>\t<Hash des Texts>\t<gemeldet 0|1>\t<Grund>
HEUTE_AUS=${HALO_ABJ_HEUTE:-$(TZ=Europe/Vienna date +%F)}
GEDAECHTNIS=$NACHT/abnahme-gedaechtnis.md
WT_BASIS=${HALO_ABJ_WT:-$HOME/halo-abnahme}
LOG=$NACHT/abnahme-je-lauf.log
mkdir -p $NACHT 2>/dev/null || LOG=/dev/null
source $HIER/lauf-hilfen.zsh   # log
GH=sruf79/halo-spaces
ABJ_DAUER=${ABJ_DAUER:-60}   # Minuten
KONF=${HALO_TAGESROUTINE_CONF:-$HOME/.config/halo-spaces/tagesroutine.conf}
FUENF_MAX=$(sed -n 's/^FUENF_STUNDEN_MAX=\([0-9]*\).*/\1/p' $KONF 2>/dev/null | head -1); FUENF_MAX=${FUENF_MAX:-80}

PROBE= FREI= ABEND= ABEND_ART=
while [[ $1 == --* ]]; do
  case $1 in
    --probe) PROBE=1; shift ;;
    --frei) FREI=$2; shift 2 ;;
    --abend) ABEND=1; shift ;;
    --abend-ohne|--abend-melden) ABEND_ART=${1#--abend-}; shift ;;
    *) print -u2 "Aufruf: $NAME [--probe] [--frei <Punkte>] [--abend] | --abend-ohne | --abend-melden"; exit 2 ;;
  esac
done
[[ -z $FREI || $FREI == (-|)<->(.<->|) ]] || { print -u2 "Aufruf: $NAME [--probe] [--frei <Punkte>] (Punkte als Zahl)"; exit 2 }
ende() { print -r -- "Abnahme je Lauf: $1"; log "$1"; exit ${2:-0} }

# --- Abnahme am Abend: Abendtag, Dateien, Abschluss (Vermerk, Liste für Morgenbrief und director, Satz 5) ---
ABEND_TAG=${HALO_ABJ_ABEND_TAG:-}
if [[ -z $ABEND_TAG ]]; then   # ein Lauf nach 00:00 gehört zum Vortag
  if (( $(TZ=Europe/Vienna date +%H) < 12 )); then ABEND_TAG=$(TZ=Europe/Vienna date -v-1d +%F); else ABEND_TAG=$(TZ=Europe/Vienna date +%F); fi
fi
ABEND_VERMERK=$NACHT/abnahme-abend.txt      # <Abendtag>\t<Ergebnis>\t<Zeit>
ABEND_LISTE=$NACHT/abnahme-abend-liste.txt  # „# <Abendtag>“, dann <id>\t<Titel>\t<Grund> (letzter Versuch)
ABEND_ABENDE=$NACHT/abnahme-abende.tsv      # <id>\t<Abendtag>: an welchen Abenden offen (Satz 5)
ABEND_MELDEN=$NACHT/abnahme-abend-melden.txt   # wartende Meldung an den director (ab 06:30)
ABEND_BRIEF=$NACHT/abnahme-abend-brief.txt  # <Datum des Briefs (Abendtag + 1)>\t<Zeile> für den Morgenbrief
ABEND_OUT=${HALO_ABJ_ABEND_OUT:-$NACHT/abnahme-abend.out}
abj_melden() {   # <Text>: 0 = zugestellt
  if [[ -n $HALO_ABJ_MELDEN ]]; then ${=HALO_ABJ_MELDEN} "$1"; return; fi
  HALO_NEON_SITZUNG=director an_neon "$1" abnahme-je-lauf >/dev/null 2>&1
}
abend_abschluss() {   # <Ergebnis> <Datei mit offenen Einträgen „<id>\t<Titel>\t<Grund>“>
  local erg=$1 offen=$2 id titel grund kopf=INFO teile=() fall=()
  local -i n=0
  print -r -- "$ABEND_TAG"$'\t'"$erg"$'\t'"$(TZ=Europe/Vienna date '+%F %H:%M')" >> $ABEND_VERMERK
  [[ -s $offen ]] || { log "Abnahme am Abend $ABEND_TAG: $erg, nichts offen"; return 0 }
  # Satz 5: offene Abende je Eintrag merken (14 Tage), zum zweiten Abend offen → der director entscheidet heute
  { awk -F'\t' -v g=$(TZ=Europe/Vienna date -v-14d +%F) '$2 >= g' $ABEND_ABENDE 2>/dev/null
    while IFS=$'\t' read -r id titel grund; do [[ $id == PVTI_* ]] && print -r -- "$id"$'\t'"$ABEND_TAG"; done < $offen } | sort -u > $ABEND_ABENDE.neu \
    && mv -f $ABEND_ABENDE.neu $ABEND_ABENDE
  while IFS=$'\t' read -r id titel grund; do
    [[ -n $id ]] || continue
    n+=1; teile+=("${titel[1,70]} (${id: -5}) – $grund")
    [[ $id == PVTI_* ]] && (( $(awk -F'\t' -v i=$id '$1 == i' $ABEND_ABENDE | wc -l) >= 2 )) && fall+=("${titel[1,70]} (${id: -5})")
  done < $offen
  (( $#fall )) && kopf=AUFTRAG
  local text="$kopf [abnahme] Abnahme am Abend $ABEND_TAG: $erg. Nicht geprüft ($n): ${(j:; :)teile}."
  (( $#fall )) && text+=" Seit zwei Abenden offen, bitte heute entscheiden (Regel Satz 5): ${(j:; :)fall}."
  { [[ -s $ABEND_MELDEN ]] && print; print -r -- "$text" } >> $ABEND_MELDEN
  print -r -- "$(date -j -v+1d -f %F $ABEND_TAG +%F)"$'\t'"${${text#* \[abnahme\] }[1,600]}" >> $ABEND_BRIEF   # Brief am Morgen danach
  log "Abnahme am Abend $ABEND_TAG: $erg, $n nicht geprüft, $#fall seit zwei Abenden; Meldung ab 06:30"
}
if [[ $ABEND_ART == melden ]]; then
  [[ -s $ABEND_MELDEN ]] || ende "Abend: keine Meldung offen"
  abj_melden "$(<$ABEND_MELDEN)" || ende "Abend: Meldung an den director nicht zugestellt, der nächste Aufruf versucht es erneut" 1
  rm -f $ABEND_MELDEN; ende "Abend: Meldung dem director zugestellt"
fi
if [[ $ABEND_ART == ohne ]]; then
  grep -q "^$ABEND_TAG"$'\t' $ABEND_VERMERK 2>/dev/null && ende "Abend $ABEND_TAG: Vermerk steht schon, nichts getan"
  g=$(grep '^Abnahme je Lauf: ' $ABEND_OUT 2>/dev/null | tail -1); g=${${g#Abnahme je Lauf: }:-kein Abendlauf gestartet oder ohne Schlusszeile}
  o=$(mktemp) || ende "kein Zwischenordner, nichts getan" 1
  if [[ $(head -1 $ABEND_LISTE 2>/dev/null) == "# $ABEND_TAG" ]]; then sed 1d $ABEND_LISTE > $o
  else print -r -- "-"$'\t'"(Liste nicht lesbar: kein Versuch las das Board)"$'\t'"unbekannt" > $o; fi
  abend_abschluss "ohne: um 00:00 nichts abgenommen, Grund: ${g[1,200]}; die erste Runde am Morgen holt nach" $o
  rm -f $o; ende "Abend $ABEND_TAG: ohne Abnahme vermerkt, Meldung ab 06:30"
fi
cd $REPO || ende "kein Checkout unter $REPO, nichts getan" 1

T=$(mktemp -d) || ende "kein Zwischenordner, nichts getan" 1
WT= WACHE= SPERRE=
aufraeumen() {
  [[ -n $WACHE ]] && { pkill -P $WACHE sleep 2>/dev/null; kill $WACHE 2>/dev/null }
  [[ -n $WT && -d $WT ]] && { git -C $REPO worktree remove --force $WT 2>/dev/null; git -C $REPO worktree prune 2>/dev/null }
  rm -rf $T
  [[ -n $SPERRE ]] && rm -rf $SPERRE
}
trap aufraeumen EXIT
trap 'exit 1' INT TERM

git fetch -q --tags origin main 2>/dev/null || true
MAIN=$(git rev-parse -q --verify origin/main 2>/dev/null) || MAIN=$(git rev-parse HEAD) || ende "Stand von main nicht lesbar" 1
# grüne Stände: volle CI auf main (Push oder von Hand gestartet, Ergebnis success), dazu das neueste Release-Tag
GRUEN=${HALO_ABJ_GRUEN-$(gh run list -R $GH -w test.yml -b main -L 30 --json headSha,conclusion,event \
  --jq '.[] | select(.conclusion == "success" and (.event == "push" or .event == "workflow_dispatch")) | .headSha' 2>/dev/null | sort -u | tr '\n' ' ')}
TAG=$(git tag -l 'v[0-9]*' --sort=-v:refname 2>/dev/null | head -1)
[[ -n $TAG ]] && GRUEN+=" $(git rev-parse -q --verify "$TAG^{commit}" 2>/dev/null)"

# Kandidaten: <id> \t <Titel> \t <Hashes> \t <Schlüssel der Notiz>
kandidaten() {   # <Ausgabe>
  "${BOARD_CMD[@]}" export > $T/board.json 2>$T/board.err || ende "Board nicht lesbar ($(head -c 200 $T/board.err | tr '\n' ' ')), nichts getan" 1
  jq -e '.items | type == "array"' $T/board.json >/dev/null 2>&1 || ende "Board nicht lesbar (Export ohne items), nichts getan" 1
  : > $1.haenger
  : > $1.zurueck
  : > $1.nicht
  python3 -I - $T/board.json $MAIN $GEFRAGT "$GRUEN" $1.haenger $AUSGELASSEN $HEUTE_AUS $1.zurueck "$ABEND" $T/lage.tsv $1.nicht > $1 <<'PY' || ende "Auswertung gescheitert, nichts getan" 1
import hashlib, json, re, subprocess, sys
board, main, gefragt_f, gruen, haenger_f, ausgel_f, heute, zurueck_f, abend, lage_f, nicht_f = sys.argv[1:12]
ausgel = {}   # id → Hash des Texts bei der Auslassung heute (am Abend nicht angewandt)
try:
    for z in open(ausgel_f, encoding="utf-8"):
        f = z.rstrip("\n").split("\t")
        if len(f) >= 3 and f[1] == heute and not abend: ausgel[f[0]] = f[2]
except OSError: pass
blage = {}   # Abend: id → (Lage, Hash, Zweig) aus board-nach-release.zsh --lage
if abend:
    try:
        for z in open(lage_f, encoding="utf-8"):
            f = z.rstrip("\n").split("\t")
            if len(f) >= 5 and f[0].startswith("PVTI_"): blage[f[0]] = (f[2], f[3], f[4])
    except OSError: pass
nicht_out = open(nicht_f, "w", encoding="utf-8")
def nicht_geprueft(iid, titel, grund):
    if abend: nicht_out.write("\t".join(x.replace("\t", " ").replace("\n", " ") for x in (iid, titel, grund)) + "\n")
zurueck = open(zurueck_f, "w", encoding="utf-8")
def texthash(t): return hashlib.sha1(t.encode("utf-8")).hexdigest()[:12]
haenger = open(haenger_f, "w", encoding="utf-8")
gruen = [g for g in gruen.split() if g]
items = json.load(open(board, encoding="utf-8"))["items"]
try: gefragt = set(open(gefragt_f, encoding="utf-8").read().split("\n"))
except OSError: gefragt = set()
def git(*a, eingabe=None):
    r = subprocess.run(["git", *a], capture_output=True, text=True, input=eingabe)
    return r.returncode, r.stdout.strip()
def anc(a, b): return git("merge-base", "--is-ancestor", a, b)[0] == 0
pcache = {}
def patch_ids(bis):   # Patches der letzten 500 Commits bis <bis> (gleicher Patch nach Rebase oder Cherry-Pick)
    if bis not in pcache:
        out = git("log", "-p", "--no-merges", "-500", bis)[1]
        pcache[bis] = {z.split()[0]: None for z in git("patch-id", "--stable", eingabe=out + "\n")[1].splitlines() if z.strip()}
    return pcache[bis]
def gleicher_patch_in(sha, bis):
    p = git("patch-id", "--stable", eingabe=git("show", sha)[1] + "\n")[1].split()
    return bool(p) and p[0] in patch_ids(bis)
cache = {}
def lage(tok):   # "gruen" | "main" (auf main, nicht grün) | "fremd" (Commit, nicht auf main) | None (kein Commit)
    if tok in cache: return cache[tok]
    rc, sha = git("rev-parse", "-q", "--verify", tok + "^{commit}")
    erg = None
    if rc == 0 and sha:
        if anc(sha, main) or gleicher_patch_in(sha, main):
            erg = "gruen" if any(anc(sha, g) or gleicher_patch_in(sha, g) for g in gruen) else "main"
        else: erg = "fremd"
    cache[tok] = erg
    return erg
ABN = re.compile(r"zur\s+Abnahme", re.I)
ZU = re.compile(r"abgenommen|Abnahme:\s*(?:Mangel|Rest)", re.I)
MR = re.compile(r"Abnahme:\s*(?:Mangel|Rest)", re.I)
COMMIT = re.compile(r"committet", re.I)
HEX = re.compile(r"(?<![0-9A-Za-z#])[0-9a-f]{7,40}(?![0-9A-Za-z])")
PUSH = re.compile(r"\bgepusht(?:\s+(?:bis|als|mit|auf))?\s*\(?\s*([0-9a-f]{7,40})(?![0-9A-Za-z])", re.I)
PICK = re.compile(r"\bcherry[- ]pick(?:ed)?(?:\s+(?:von|from|aus))?\s*\(?\s*([0-9a-f]{7,40})(?![0-9A-Za-z])", re.I)
ABN_W, DES_W = re.compile(r"abnahme", re.I), re.compile(r"designer", re.I)
def verlangt(a):   # Absatz verlangt eine Abnahme; am Abend auch „Abnahme“ mit „designer“ ohne Urteil (Regel Satz 3)
    return bool(ABN.search(a)) or bool(abend and ABN_W.search(a) and DES_W.search(a) and not ZU.search(a))
for it in items:
    if (it.get("status") or "") != "Wartet auf Prüfung": continue
    iid, titel, body = it.get("id", ""), it.get("title") or "", it.get("body") or ""
    abs_ = re.split(r"\n\s*\n", body)
    za = [i for i, a in enumerate(abs_) if verlangt(a)]
    if not za: continue
    urteile = [i for i in range(za[-1] + 1, len(abs_)) if ZU.search(abs_[i])]
    schl_abs = abs_[za[-1]]
    if urteile:   # Lücke 1: Urteil nach dem letzten „zur Abnahme“
        u = urteile[-1]
        if not MR.search(abs_[u]): continue   # abgenommen: wartet auf das Release
        nach = [i for i in range(u + 1, len(abs_)) if COMMIT.search(abs_[i])]
        if not nach:   # Urteil da, Status nicht gewechselt → zurück auf In Progress
            haenger.write("\t".join(x.replace("\t", " ").replace("\n", " ") for x in (iid, titel)) + "\n")
            continue
        schl_abs = abs_[nach[-1]]   # Nachbau ohne neues „zur Abnahme“: Kandidat
    hashes, nicht, arten = [], False, set()
    bl = blage.get(iid)
    if bl and bl[0] in ("main", "release"):   # Abend: Commit mit Zeile „Board:“ im Hauptstand ersetzt die Hash-Suche
        r = lage(bl[1])
        if r == "gruen": hashes.append(bl[1])
        else: nicht = True; arten.add(r or "fremd")
    elif bl and bl[0] == "zweig": nicht = True; arten.add("zweig:" + bl[2])
    elif bl and bl[0] == "zurueck": nicht = True; arten.add("zurueck")
    else:
        for a in abs_:
            if not re.search(r"committet", a, re.I): continue
            weg = {m.start(1) for m in PUSH.finditer(a)} | {m.start(1) for m in PICK.finditer(a)}
            for m in HEX.finditer(a):
                if m.start() in weg or (m.group(0).isdigit() and len(m.group(0)) >= 10): continue   # Lauf-Nummern (11 Ziffern) sind kein Hash, kurze Ziffernfolgen schon
                r = lage(m.group(0))
                if r is None: continue
                if r == "gruen": hashes.append(m.group(0))
                else: nicht = True; arten.add(r)
    if nicht or not hashes:
        if not arten: g = "kein Commit erkannt"
        elif any(x.startswith("zweig:") for x in arten): g = "Commit nicht im Hauptstand (nur auf Zweig %s)" % next(x[6:] for x in arten if x.startswith("zweig:"))
        elif "fremd" in arten: g = "Commit nicht im Hauptstand"
        elif "zurueck" in arten: g = "Commit zurückgenommen"
        else: g = "Commit im Hauptstand, aber nicht grün"
        nicht_geprueft(iid, titel, g)
        continue
    schl = hashlib.sha1(schl_abs.encode("utf-8")).hexdigest()[:12]
    if "%s %s" % (iid, schl) in gefragt: continue
    th = texthash(titel + "\n" + body)
    if ausgel.get(iid) == th:   # heute ausgelassen, Text seither unverändert: erst nach Änderung oder morgen
        zurueck.write(iid + "\n"); continue
    print("\t".join(x.replace("\t", " ").replace("\n", " ") for x in (iid, titel, ",".join(dict.fromkeys(hashes)), schl, th)))
PY
}
if [[ -n $ABEND ]]; then   # Lage aus der Zeile „Board:“ im Commit (OKoEM Schritt 2); scheitert sie, bleibt die Hash-Suche
  if [[ -n $HALO_ABJ_LAGE ]]; then cp $HALO_ABJ_LAGE $T/lage.tsv 2>/dev/null
  else HALO_REPO=$REPO zsh $HIER/board-nach-release.zsh --lage > $T/lage.tsv 2>$T/lage.err || { log "Abend: --lage gescheitert ($(head -c 150 $T/lage.err | tr '\n' ' ')), nur Hash-Suche"; : > $T/lage.tsv }; fi
fi
kandidaten $T/kand
# Lücke 1: Hänger (Urteil Mangel/Rest ohne Statuswechsel und ohne Nachbau) zurück auf In Progress, ohne Claude
typeset -i HAENGER=0 HAENGER_FEHL=0
while IFS=$'\t' read -r id titel; do
  [[ -n $id ]] || continue
  if [[ -n $PROBE ]]; then print -r -- "würde zurücksetzen (Abnahme-Urteil offen): $id $titel"; HAENGER+=1; continue; fi
  if "${BOARD_CMD[@]}" notiz $id "zurück auf In Progress: Abnahme-Urteil offen (Urteil Mangel/Rest ohne Statuswechsel und ohne Nachbau; Abnahme je Lauf, $(TZ=Europe/Vienna date '+%F %H:%M'))" >/dev/null 2>&1 \
    && "${BOARD_CMD[@]}" status $id arbeit >/dev/null 2>&1; then
    HAENGER+=1; log "Hänger zurück auf In Progress: $id $titel"
  else
    HAENGER_FEHL+=1; log "Hänger $id: board.sh notiz/status gescheitert"
  fi
done < $T/kand.haenger
(( HAENGER || HAENGER_FEHL )) && log "Hänger: $HAENGER zurückgesetzt, $HAENGER_FEHL gescheitert"
# Auslassungen: noch nicht zugestellte Meldungen an den director nachholen (nur heutige, ältere Zeilen fallen weg)
ausgelassen_melden() {
  [[ -n $PROBE || ! -s $AUSGELASSEN ]] && return 0
  local id d h g grund neu=$T/ausgelassen.neu
  : > $neu
  while IFS=$'\t' read -r id d h g grund; do
    [[ -n $id && $d == $HEUTE_AUS ]] || continue
    if [[ $g != 1 ]]; then
      if abj_melden "INFO [abnahme] Abnahme je Lauf: Eintrag $id ausgelassen: $grund. Er wird erst wieder geprüft, wenn sein Text am Board geändert ist (z. B. Hash berichtigt) oder ab morgen."; then
        g=1; log "Auslassung $id dem director gemeldet"
      else log "Auslassung $id: Meldung an den director gescheitert, nächster Lauf versucht es erneut"; fi
    fi
    print -r -- "$id"$'\t'"$d"$'\t'"$h"$'\t'"$g"$'\t'"$grund" >> $neu
  done < $AUSGELASSEN
  mv -f $neu $AUSGELASSEN
}
[[ -n $ABEND ]] || ausgelassen_melden   # am Abend nennt die Liste des Abends die Auslassungen (zugestellt ab 06:30)
typeset -i N=$(grep -c . $T/kand) ZURUECK=$(grep -c . $T/kand.zurueck) NICHT=$(grep -c . $T/kand.nicht)
(( ZURUECK )) && log "zurückgestellt (heute ausgelassen, Text unverändert): $(tr '\n' ' ' < $T/kand.zurueck)"
if [[ -n $ABEND && -z $PROBE ]]; then   # Liste dieses Versuchs für --abend-ohne (Satz 4)
  { print -r -- "# $ABEND_TAG"
    while IFS=$'\t' read -r id titel hashes schl th; do print -r -- "$id"$'\t'"$titel"$'\t'"wartet auf Abnahme"; done < $T/kand
    cat $T/kand.nicht } > $ABEND_LISTE
fi
if [[ -n $PROBE && -n $ABEND ]]; then
  while IFS=$'\t' read -r id titel grund; do print -r -- "nicht geprüft: $id $titel – $grund"; done < $T/kand.nicht
fi
if (( ! N )); then
  [[ -n $ABEND && -z $PROBE ]] && abend_abschluss "keine Kandidaten" $T/kand.nicht
  ende "keine Design-Einträge zur Abnahme (Wartet auf Prüfung, grün auf main)$( (( ZURUECK )) && print -rn -- ", $ZURUECK heute ausgelassen und zurückgestellt")$( [[ -n $ABEND ]] && print -rn -- ", nicht geprüft $NICHT")"
fi
if [[ -n $PROBE ]]; then
  while IFS=$'\t' read -r id titel hashes schl th; do print -r -- "würde prüfen: $id $titel ($hashes)"; done < $T/kand
  ende "Probe, $N Einträge würden geprüft$( [[ -n $ABEND ]] && print -rn -- ", nicht geprüft $NICHT")"
fi

# --- Bedingungen: frei > 0, Kontingent, Mac frei (sonst verschoben, nächster Lauf) ---
if [[ -n $FREI ]] && python3 -I -c 'import sys; sys.exit(0 if float(sys.argv[1]) <= 0 else 1)' $FREI; then
  ende "verschoben: freies Kontingent $FREI ≤ 0 (Lücke 8), $N Einträge warten"
fi
z=${HALO_ABJ_KONTINGENT:-$(zsh $HIER/kontingent.sh 2>/dev/null)}
if [[ $z == Woche* ]]; then
  w=${${z#Woche }%% *} h=${${z#*5 Stunden }%% *}
  [[ $w == <-> ]] && (( w >= ${VOLLDAMPF_WOCHE_ENDE:-98} )) && ende "verschoben: Woche $w % (Wochenlimit), $N Einträge warten"
  [[ $h == <-> ]] && (( h >= FUENF_MAX )) && ende "verschoben: 5-Stunden-Fenster $h % (ab $FUENF_MAX % nichts Neues), $N Einträge warten"
fi
mac=${HALO_ABJ_MAC:-$(zsh $HIER/mac-frei.zsh 2>/dev/null)}
[[ $mac == frei ]] || ende "verschoben: Mac ${mac:-nicht prüfbar}, $N Einträge warten"
SPERRE=$NACHT/abnahme-lauf.lock.d
if ! mkdir $SPERRE 2>/dev/null; then
  p=$(<$SPERRE/pid 2>/dev/null)
  if [[ -n $p ]] && kill -0 $p 2>/dev/null; then SPERRE=; ende "läuft schon (PID $p), dieser Lauf entfällt"; fi
  rm -rf $SPERRE; mkdir $SPERRE 2>/dev/null || { SPERRE=; ende "Sperre nicht anlegbar, nichts getan" 1 }
fi
print $$ > $SPERRE/pid
if [[ -n $ABEND ]]; then   # höchstens 40 Minuten, nie über 00:40 (VM-Kaltstart 00:45, Nacht 01:30)
  typeset -i ABEND_REST=$(( ( $(TZ=Europe/Vienna date -j -v+1d -f '%F %H:%M:%S' "$ABEND_TAG 00:40:00" +%s) - $(date +%s) ) / 60 ))
  (( ABEND_REST < 5 )) && ende "verschoben: Abend zu spät (Ende 00:40), $N Einträge warten"
  ABJ_DAUER=$(( ABEND_REST < 40 ? ABEND_REST : 40 ))
fi
log "$N Einträge zur Abnahme: $(cut -f1 $T/kand | tr '\n' ' ')"

# --- Arbeitskopie am Stand main, Claude ---
mkdir -p $WT_BASIS
WT=$WT_BASIS/lauf-$$
git -C $REPO worktree add -q --detach $WT $MAIN 2>$T/wt.err || { WT=; ende "Arbeitskopie nicht anlegbar ($(head -c 150 $T/wt.err | tr '\n' ' ')), nichts getan" 1 }
HEUTE=$(TZ=Europe/Vienna date +%F)
BERICHT=$BERICHTE/$HEUTE-abnahme-lauf.md
ERGEBNIS=$T/ergebnis
BILDER=$HOME/halo-aufgaben/abnahme/$HEUTE-lauf-$(date +%H%M)
mkdir -p $BERICHTE ${FRAGEN:h} ${REST:h}
{
  print -r -- "# Abnahme je Lauf ($(TZ=Europe/Vienna date '+%d.%m.%Y %H:%M'))"
  print
  print -r -- "Gestartet von tests/abnahme-je-lauf.zsh${HALO_LAUF:+ (Lauf $HALO_LAUF)}, Modell opus, $N Einträge, Stand main ${MAIN[1,9]} (grün auf main)."
  print
} >> $BERICHT
PROMPT="JETZT: Abnahme je Lauf, $(TZ=Europe/Vienna date '+%F %H:%M'). Anlass geändert (Maintainer 20.12.2026, ersetzt die
Abnahme nach jedem Release): abgenommen wird, was grün auf main ist; wo der Auftrag unten „Release“ oder „Release-Stand“ sagt,
gilt der Stand main unten, wo er „v<version>“ schreibt, schreibe „main ${MAIN[1,9]}“.
Repo: $REPO. Arbeitskopie (Stand main ${MAIN[1,9]}, nur lesen und testen): $WT
Release-CI: grün (volle CI auf main bzw. Release-Tag, der die Commits enthält)
Testläufe: erlaubt nach zsh tests/mac-frei.zsh, Port 2860 (bei Belegung 2861–2864)
Bilderordner: $BILDER
Ergebnisdatei: $ERGEBNIS
Bericht (anhängen): $BERICHT
Gedächtnis: $GEDAECHTNIS
Einträge (id, Titel, Commits):
$(while IFS=$'\t' read -r id titel hashes schl th; do print -r -- "- $id | $titel | $hashes"; done < $T/kand)

$(<$HIER/abnahme-auftrag.md)"
SID=$(uuidgen | tr A-Z a-z)
log "Start Claude (opus), Sitzung $SID, Arbeitskopie $WT, höchstens $ABJ_DAUER Min."
( typeset -i t=0; while (( t < ABJ_DAUER * 60 )); do sleep 30; t+=30; done; pkill -f -- "--session-id $SID" ) </dev/null >/dev/null 2>&1 &
WACHE=$!
( cd $WT && "${CLAUDE_CMD[@]}" -p --model opus --session-id $SID --permission-mode auto "$PROMPT" ) </dev/null > $T/claude.out 2>&1
RC=$?
pkill -P $WACHE sleep 2>/dev/null; kill $WACHE 2>/dev/null; WACHE=
log "Claude beendet (Exitcode $RC): $(tail -c 300 $T/claude.out | tr '\n' ' ')"
if [[ ! -s $ERGEBNIS ]]; then
  print -l -- "## Ergebnis (Skript)" "" "Claude ohne Ergebnis (Exitcode $RC), nichts geschrieben; der nächste Lauf versucht es erneut." >> $BERICHT
  ende "Claude ohne Ergebnis (Exitcode $RC), nichts geschrieben" 1
fi

# --- Ergebnis ins Board (Board neu lesen: nur Einträge, die noch Kandidat sind) ---
kandidaten $T/kand2
typeset -A OFFEN TITEL SCHL TH HAT_MANGEL ERLEDIGT
while IFS=$'\t' read -r id titel hashes schl th; do OFFEN[$id]=1 TITEL[$id]=$titel SCHL[$id]=$schl TH[$id]=$th; done < $T/kand2
typeset -i ABG=0 MAN=0 RST=0 FRA=0 AUSG=0 FEHL=0
typeset -a ZEILEN
schreibe() { "${BOARD_CMD[@]}" "$@" >/dev/null 2>&1 || { FEHL+=1; log "board.sh $1 $2 gescheitert"; return 1 } }
saeubern() {   # <Text> <Höchstlänge>: einzeilig, ohne Markierungswörter
  local s=${1//[$'\t\n\r']/ }
  s=${s//(#i)zur Abnahme/zur Ab-nahme}
  print -r -- ${s[1,$2]}
}
DATUM=$(TZ=Europe/Vienna date +%F) JETZT=$(TZ=Europe/Vienna date '+%F %H:%M') STAND="main ${MAIN[1,7]}"
# Mangel geht vor Rest (designer 2.12.2026)
while IFS=$'\t' read -r art id text; do [[ $art == mangel ]] && HAT_MANGEL[$id]=1; done < $ERGEBNIS
while IFS=$'\t' read -r art id text; do
  [[ -n $art ]] || continue
  [[ $art == rest && -n $HAT_MANGEL[$id] ]] && continue
  [[ -z $OFFEN[$id] ]] && { log "übergangen (nicht mehr Kandidat oder nicht verlangt): $art $id"; continue }
  [[ -n $ERLEDIGT[$id] ]] && continue
  ERLEDIGT[$id]=1
  case $art in
    abgenommen)
      text=$(saeubern "$text" 400)
      schreibe notiz $id "abgenommen $DATUM (Abnahme je Lauf, $STAND): $text" && { ABG+=1; ZEILEN+=("abgenommen: $TITEL[$id]") } ;;
    mangel)
      text=$(saeubern "${text//(#i)abgenommen/ab-genommen}" 400)
      schreibe notiz $id "Abnahme: Mangel – $text (Abnahme je Lauf, $STAND, $DATUM)" \
        && { "${FV_CMD[@]}" neu $id "Abnahme abgelehnt: ${text[1,200]}" abnahme >> $LOG 2>&1 || { FEHL+=1; log "Fehlversuch für $id nicht eingetragen" } } \
        && { MAN+=1; ZEILEN+=("Mangel: $TITEL[$id] – $text") } ;;
    rest)   # „<geprüfter Teil mit Messwerten>; Rest: <Rest mit Eigentümer>“
      text=$(saeubern "${text//(#i)abgenommen/ab-genommen}" 500)
      RREST=${text##*(#i)Rest[[:space:]]#:[[:space:]]#} RTEIL=${text%(#i)Rest[[:space:]]#:*}
      [[ $RREST == $text ]] && RTEIL=
      RTEIL=${${RTEIL%%[[:space:];,.–-]#}:-ohne Angabe}
      schreibe notiz $id "Abnahme: Rest offen – $RREST (geprüft: $RTEIL; Abnahme je Lauf, $STAND, $DATUM)" && schreibe status $id arbeit \
        && { print -r -- "- $JETZT | $STAND | $id | $TITEL[$id] | $RREST" >> $REST; RST+=1; ZEILEN+=("teilweise fertig: $TITEL[$id] – Rest: $RREST") } ;;
    maintainer)
      text=$(saeubern "$text" 300)
      print -r -- "- $JETZT | $STAND | $id | $TITEL[$id] | $text" >> $FRAGEN
      print -r -- "$id $SCHL[$id]" >> $GEFRAGT
      schreibe status $id ok
      FRA+=1; ZEILEN+=("an den Maintainer: $TITEL[$id] – $text") ;;
    ausgelassen)   # merken (Text-Hash) und einmal dem director melden; nicht mehr am selben Tag bei unverändertem Text
      text=$(saeubern "$text" 300)
      # am Abend gemeldet über die Liste des Abends (gemeldet 1), nicht nochmals einzeln
      { grep -v "^$id"$'\t' $AUSGELASSEN 2>/dev/null; print -r -- "$id"$'\t'"$HEUTE_AUS"$'\t'"$TH[$id]"$'\t'"${ABEND:-0}"$'\t'"$text" } > $T/ausg.neu \
        && mv -f $T/ausg.neu $AUSGELASSEN
      print -r -- "$id"$'\t'"$TITEL[$id]"$'\t'"ausgelassen: ${text[1,200]}" >> $T/abend.offen
      AUSG+=1; ZEILEN+=("ausgelassen: $TITEL[$id] – ${text[1,200]}") ;;
    *) ERLEDIGT[$id]=; log "unbekannte Ergebniszeile: $art $id" ;;
  esac
done < $ERGEBNIS
[[ -n $ABEND ]] || ausgelassen_melden
SUMME="abgenommen $ABG, Mangel $MAN, Rest offen $RST, an den Maintainer $FRA, ausgelassen $AUSG, ohne Ergebnis $(( ${#OFFEN} - ${#${(@)ERLEDIGT:#}} ))"
(( FEHL )) && SUMME+=", nicht geschrieben $FEHL"
{
  print -r -- "## Ergebnis (Skript)"
  print
  for z in "${ZEILEN[@]}"; do print -r -- "- $z"; done
  print -r -- "- $SUMME"
} >> $BERICHT
if [[ -n $ABEND ]]; then   # echtes Ergebnis: Vermerk, Liste „nicht geprüft“ (ausgelassen, ohne Ergebnis, nicht erkannt) einmal je Abend
  for id in ${(k)OFFEN}; do [[ -z $ERLEDIGT[$id] ]] && print -r -- "$id"$'\t'"$TITEL[$id]"$'\t'"ohne Ergebnis der Abnahme" >> $T/abend.offen; done
  cat $T/kand2.nicht >> $T/abend.offen 2>/dev/null
  abend_abschluss "$SUMME" $T/abend.offen
fi
ende "$SUMME" $(( FEHL ? 1 : 0 ))
