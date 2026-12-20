#!/bin/zsh
# Freies Kontingent für die 24-Stunden-Schleife (Bauplan ~/halo-director/2026-12-20-fable-bauplan-24h.md Schritt A; aus
# der Entscheidung von tests/tagesroutine.sh herausgelöst, ohne Claude). Regel: AGENTS.md „Auswahlregel“ Punkt 5
# (Maintainer 20.12.2026): freies Kontingent = Soll am Fensterende − Verbrauch jetzt, vor jeder Runde neu gemessen, ohne
# Abzug für Sitzungen von Hand; tagsüber Fensterende FREI_BIS_TAG (20:30), nachts der größere Wert aus Nachtanteil
# (tests/budget.conf ALLTAG_NACHT / 7) und „Soll um MORGEN_GRUEN (07:30) − Verbrauch“. Ab WOCHE_MAX (98 %) nichts Neues;
# im Volldampf bremst die Sollkurve nicht (frei = WOCHE_MAX − Verbrauch).
# Soll = Anteil der Kalenderwoche (Dienstag 01:00 bis Dienstag 01:00, resetsAt aus kontingent.json, sonst die Resetregel;
# kalender_woche in tests/lauf-hilfen.zsh), auf das Fensterende vorgerechnet.
#
#   tests/frei-messen.zsh [--jetzt <ISO>] [--phase nacht|tag|abend] [--gespeichert]
#     --jetzt        simulierte Uhr (Trockenlauf der Schleife); liest dann nur kontingent.json
#     --phase        Wertesatz (sonst HALO_LAUF_PHASE, sonst nach der Uhrzeit: START bis TAG_AB nacht, sonst tag)
#     --gespeichert  kontingent.json lesen statt tests/kontingent.sh aufzurufen (Trockenlauf)
# Ausgabe: eine Zeile (die Schleife liest die letzte)
#   frei <Punkte> Punkte bis <HH:MM> (<Phase>: Soll <HH:MM> <s> % − Ist <w> %[; …]); 5 Stunden <h> %[ bis <HH:MM>]
#   frei 0 Punkte (Kontingent nicht lesbar: …)                                  Exitcode 1
# Werte aus tests/lauf.conf (HALO_LAUF_CONF bzw. ~/.config/halo-spaces/lauf.conf, danach lauf-lokal.conf): START, TAG_AB,
# MORGEN_GRUEN, FREI_BIS_TAG, WOCHE_MAX. Zum Proben: HALO_KONTINGENT_WOCHE / HALO_KONTINGENT_5H (statt Messung),
# HALO_KONTINGENT_JSON, HALO_BUDGET_CONF, HALO_VOLLDAMPF_DATEI.
emulate -L zsh
setopt extendedglob
export TZ=Europe/Vienna
HIER=${0:A:h}
LOG=${LOG:-/dev/null}
source $HIER/lauf-hilfen.zsh   # WOCHE_DEF_PY, volldampf_aktiv

JETZT= PHASE=${HALO_LAUF_PHASE:-} GESPEICHERT=
while (( $# )); do
  case $1 in
    --jetzt) JETZT=$2; GESPEICHERT=1; shift 2 ;;
    --phase) PHASE=$2; shift 2 ;;
    --gespeichert) GESPEICHERT=1; shift ;;
    *) print -u2 "Aufruf: ${0:t} [--jetzt <ISO>] [--phase nacht|tag|abend] [--gespeichert]"; exit 2 ;;
  esac
done

# --- Werte (nur SCHLÜSSEL=Wert; gleiche Reihenfolge wie tests/lauf.sh) ---
typeset -A K
K=(START 01:30 TAG_AB 06:30 MORGEN_GRUEN 07:30 FREI_BIS_TAG 20:30 WOCHE_MAX 98)
KONF=${HALO_LAUF_CONF:-$HOME/.config/halo-spaces/lauf.conf}
[[ -r $KONF ]] || KONF=$HIER/lauf.conf
for f in $KONF ${KONF:h}/lauf-lokal.conf; do
  [[ -r $f ]] || continue
  while IFS= read -r z; do
    [[ $z == (#b)([A-Z_]##)=([^ #]#)* ]] || continue
    (( ${+K[$match[1]]} )) && K[$match[1]]=$match[2]
  done < $f
done

# --- Verbrauch ---
KJ=${HALO_KONTINGENT_JSON:-$HOME/halo-nacht/kontingent.json}
W= H= HE=
if [[ -n $HALO_KONTINGENT_WOCHE ]]; then
  W=$HALO_KONTINGENT_WOCHE H=${HALO_KONTINGENT_5H:-0}
else
  if [[ -z $GESPEICHERT ]]; then
    zsh $HIER/kontingent.sh >/dev/null 2>&1 || { print -r -- "frei 0 Punkte (Kontingent nicht lesbar: kontingent.sh scheiterte)"; exit 1 }
  fi
  read -r W H HE <<< "$(python3 -I -c '
import json, sys, datetime as dt
d = json.load(open(sys.argv[1]))["info"]; w = d.get("unifiedWindows", {})
wo, h = w.get("seven_day", {}), w.get("five_hour", {})
u = wo["utilization"] if "utilization" in wo else d["utilization"] if d.get("rateLimitType") == "seven_day" else None
if u is None: sys.exit(1)
e = dt.datetime.fromtimestamp(h["resetsAt"]).strftime("%H:%M") if h.get("resetsAt") else "-"
print(round(100 * u), round(100 * h.get("utilization", 0)), e)' $KJ 2>/dev/null)"
  [[ $W == <-> ]] || { print -r -- "frei 0 Punkte (Kontingent nicht lesbar: ${KJ:t} ohne Wochenwert)"; exit 1 }
fi

# --- Nachtanteil, Volldampf ---
B=${HALO_BUDGET_CONF:-$HIER/budget.conf}
NA=$(sed -n 's/^ALLTAG_NACHT=\([0-9][0-9]*\).*/\1/p' $B 2>/dev/null | head -1)
[[ $NA == <-> ]] && NA=$(( NA / 7.0 )) || NA=4
VD=; HALO_JETZT=$JETZT volldampf_aktiv >/dev/null 2>&1 && VD=ja

# --- Rechnung ---
HALO_JETZT=$JETZT FM_W=$W FM_H=$H FM_HE=${HE:--} FM_PHASE=$PHASE FM_NA=$NA FM_VD=$VD FM_KJ=$KJ \
FM_START=$K[START] FM_TAG_AB=$K[TAG_AB] FM_NACHT_ENDE=$K[MORGEN_GRUEN] FM_TAG_ENDE=$K[FREI_BIS_TAG] FM_MAX=$K[WOCHE_MAX] \
python3 -I -c "$WOCHE_DEF_PY"'
import os, datetime as dt
from zoneinfo import ZoneInfo
e = os.environ; W = ZoneInfo("Europe/Vienna")
jetzt = dt.datetime.fromisoformat(e["HALO_JETZT"]).astimezone(W) if e.get("HALO_JETZT") else dt.datetime.now(W)
def um(s):
    h, m = s.split(":"); return jetzt.replace(hour=int(h), minute=int(m), second=0, microsecond=0)
woche, h5, wmax, na = float(e["FM_W"]), float(e["FM_H"]), float(e["FM_MAX"]), float(e["FM_NA"])
phase = e.get("FM_PHASE") or ("nacht" if um(e["FM_START"]) <= jetzt < um(e["FM_TAG_AB"]) else "tag")
_std, _p, _q, _n, beginn = kalender_woche(jetzt, e["FM_KJ"])
def soll(t):
    return max(0.0, min(100.0, (t - beginn).total_seconds() / 3600 / 168 * 100))
if phase == "nacht":
    ende = um(e["FM_NACHT_ENDE"])
    if ende <= jetzt: ende += dt.timedelta(days=1)
    s = soll(ende); frei = max(na, s - woche)
    text = "nacht: größerer Wert aus Nachtanteil %.1f und Soll %s %.1f %% − Ist %g %%" % (na, ende.strftime("%H:%M"), s, woche)
else:
    ende = max(jetzt, um(e["FM_TAG_ENDE"]))
    s = soll(ende); frei = s - woche
    text = "%s: Soll %s %.1f %% − Ist %g %%" % (phase, ende.strftime("%H:%M"), s, woche)
if e.get("FM_VD") == "ja":
    frei = wmax - woche; text += "; Volldampf: Sollkurve bremst nicht, Grenze %g %%" % wmax
if woche >= wmax:
    frei = min(frei, 0.0); text += "; Woche ≥ %g %%: nichts Neues" % wmax
he = e.get("FM_HE", "-")
print("frei %.1f Punkte bis %s (%s); 5 Stunden %g %%%s" % (frei, ende.strftime("%H:%M"), text, h5, "" if he in ("", "-") else " bis " + he))
'
