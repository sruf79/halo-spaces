#!/bin/zsh
# Verbrauch je Eintrag (Maintainer 16.12.2026 über den director, Punkt B).
# Zählt nach einem fertigen Eintrag die Tokens des ausführenden Agenten aus dessen Gesprächsdatei
# (jsonl) und hängt eine Zeile an ~/halo-nacht/verbrauch-je-eintrag.tsv an.
#   zsh tests/verbrauch-je-eintrag.sh <Kurz-ID> <Aufwand 1-10> <Sonnet|Opus> <Pfad zur jsonl>
#   zsh tests/verbrauch-je-eintrag.sh --mittel     Mittel je Aufwand+Modell (Anzahl, Mittelwert)
# Spalten: Datum, Kurz-ID, Aufwand, Modell, Tokens gesamt, Tokens ohne Cache-Lesen, Quelle.
# Unteragent-jsonl liegen unter ~/.claude/projects/<projekt>/<sitzung>/subagents/agent-*.jsonl,
# Sitzungs-jsonl unter ~/.claude/projects/<projekt>/<sitzung>.jsonl.
# Zum Proben: HALO_VERBRAUCH_DATEI ersetzt die Zieldatei. Fehler: Meldung auf stderr, Exit 1.

ZIEL=${HALO_VERBRAUCH_DATEI:-$HOME/halo-nacht/verbrauch-je-eintrag.tsv}
KOPF=$'Datum\tKurz-ID\tAufwand\tModell\tTokens gesamt\tTokens ohne Cache-Lesen\tQuelle'
fehler() { print -u2 -r -- "FEHLER: $*"; exit 1 }

if [[ $1 == --mittel ]]; then
  [[ -s $ZIEL ]] || { print "keine Messwerte"; exit 0 }
  python3 -I - "$ZIEL" <<'PY'
import sys, collections
g = collections.defaultdict(list)
for z in open(sys.argv[1], encoding="utf-8").read().splitlines()[1:]:
    t = z.split("\t")
    if len(t) < 7: continue
    try: g[(int(t[2]), t[3])].append((int(t[4]), int(t[5])))
    except ValueError: continue
if not g:
    print("keine Messwerte"); sys.exit(0)
print("Aufwand\tModell\tAnzahl\tMittel gesamt\tMittel ohne Cache-Lesen")
for (a, m), w in sorted(g.items()):
    n = len(w)
    print(f"{a}\t{m}\t{n}\t{sum(x[0] for x in w)//n}\t{sum(x[1] for x in w)//n}")
PY
  exit $?
fi

(( $# == 4 )) || fehler "Aufruf: verbrauch-je-eintrag.sh <Kurz-ID> <Aufwand 1-10> <Sonnet|Opus> <jsonl> | --mittel"
id=$1 aufwand=$2 modell=$3 quelle=$4
[[ $aufwand == <1-10> ]] || fehler "Aufwand muss 1 bis 10 sein: $aufwand"
[[ $modell == (Sonnet|Opus) ]] || fehler "Modell muss Sonnet oder Opus sein: $modell"
[[ $id =~ ^[A-Za-z0-9_.-]+$ ]] || fehler "Kurz-ID unzulässig: $id"
[[ -r $quelle ]] || fehler "Gesprächsdatei fehlt oder ist nicht lesbar: $quelle"

# Je Nachrichten-ID einmal zählen (eine Antwort steht oft mehrfach in der Datei).
zahlen=$(python3 -I - "$quelle" <<'PY'
import sys, json
seen = {}
for z in open(sys.argv[1], encoding="utf-8", errors="replace"):
    try: d = json.loads(z)
    except ValueError: continue
    m = d.get("message") if isinstance(d, dict) else None
    u = m.get("usage") if isinstance(m, dict) else None
    if not isinstance(u, dict): continue
    seen[m.get("id") or "z%d" % len(seen)] = u
if not seen: sys.exit(3)
s = lambda k: sum(int(u.get(k) or 0) for u in seen.values())
ein, aus, neu, lies = s("input_tokens"), s("output_tokens"), s("cache_creation_input_tokens"), s("cache_read_input_tokens")
print(ein + aus + neu + lies, ein + aus + neu)
PY
) || fehler "keine usage-Zeilen in $quelle"

mkdir -p ${ZIEL:h} || fehler "Zielordner nicht anlegbar: ${ZIEL:h}"
[[ -s $ZIEL ]] || print -r -- $KOPF > $ZIEL || fehler "Zieldatei nicht schreibbar: $ZIEL"
gesamt=${zahlen% *} ohne=${zahlen#* }
print -r -- "$(date +%F)"$'\t'"$id"$'\t'"$aufwand"$'\t'"$modell"$'\t'"$gesamt"$'\t'"$ohne"$'\t'"${quelle:t}" >> $ZIEL || fehler "Anhängen fehlgeschlagen: $ZIEL"
print "OK $id: $gesamt Tokens gesamt, $ohne ohne Cache-Lesen"
