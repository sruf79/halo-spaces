#!/bin/zsh
# Rundgang D1 der Sparmodus-Arbeit (director 7.12.2026, Maintainer 9.12.2026; Bedingungen des designer
# ~/halo-nacht/lauf-b-bedingungen-designer.md und Ergänzung in termine.txt): nimmt den Stand <Commit> von main ohne KI auf
# (tests/ui_tour.py --d1, hell und dunkel, nur Testprofil mit erfundenen Daten), schreibt LIES-MICH.md und behält danach
# nur die 3 neuesten Ordner rundgang-<Datum>-<Commit> in ~/halo-nacht. Gestartet nur von tests/sparmodus-arbeit.zsh
# (im Hintergrund, die Auswahl prüft Sperren und Grenzen vorher), nie von Hand im echten Profil.
#   rundgang-d1.zsh <Ordner> <Commit> <spätestens Unix-Sek.> [<Repo>]
# Abbruch (Bau gescheitert, Bild fehlt, Zeitgrenze erreicht): der Ordner bleibt mit LIES-MICH (Status abgebrochen),
# gelöscht wird dann nichts. Jede Löschung steht im Bericht (<datum>-sparmodus-arbeit.md) und im Protokoll. Ordner der
# Bildaufträge (D2, ~/halo-aufgaben/bilder) und alles, was nicht genau rundgang-<JJJJ>-<MM>-<TT>-<Commit> heißt, bleibt.
# An neon geht genau eine Zeile (Anzahl der Abweichungen und Ordner; Bedingung 6), nie aufs iPhone.
# Zum Proben: HALO_NACHT_DIR, HALO_JETZT (nur Tag und Uhrzeit der Berichtszeilen), HALO_D1_TOUR (Befehl statt Bau und
# ui_tour.py; bekommt <Ordner> <hell|dunkel> <Quelle>), HALO_D1_BEHALTEN (3), HALO_PUSH_TROCKEN=1.
emulate -L zsh
setopt extendedglob
export TZ=Europe/Vienna
path=($path ~/.local/bin /opt/homebrew/bin /usr/local/bin /Library/Frameworks/Python.framework/Versions/Current/bin)
OUT=$1 COMMIT=$2 HART=$3 REPO=${4:-$HOME/halo-spaces}
[[ -n $OUT && $COMMIT == [0-9a-f](#c7,40) && $HART == <-> ]] || { print -u2 "Aufruf: ${0:t} <Ordner> <Commit> <spätestens Unix-Sek.> [<Repo>]"; exit 2 }
HIER=${0:A:h}
N=${HALO_NACHT_DIR:-$HOME/halo-nacht}
J0=$(date +%s)
# Probe mit HALO_JETZT: die Zeitgrenze kommt in derselben (erfundenen) Uhr, gewartet wird in der echten
JF=$(python3 -I -c 'import os,datetime as d;j=os.environ.get("HALO_JETZT");print(int(d.datetime.fromisoformat(j).timestamp()) if j else 0)')
(( JF > 0 )) && HART=$(( HART - JF + J0 ))
TAG=${HALO_JETZT[1,10]}; [[ -n $TAG ]] || TAG=$(date +%F)
: ${LOG:=$N/$TAG-tagesroutine.log}
HILFEN=$HIER/lauf-hilfen.zsh; [[ -r $HILFEN ]] || HILFEN=$REPO/tests/lauf-hilfen.zsh
source $HILFEN
TSV=$N/$TAG-sparmodus-arbeit.tsv MD=$N/$TAG-sparmodus-arbeit.md LAUFEND=$N/sparmodus-arbeit.txt LOCK=$N/rundgang-d1.lock
BEHALTEN=${HALO_D1_BEHALTEN:-3}
PORT=2857
hm() { if [[ -n $HALO_JETZT ]]; then print ${HALO_JETZT[12,16]}; else date +%H:%M; fi }
slog() { log "Sparmodus-Arbeit: Rundgang D1: $*" }
md() { print -r -- "- $(hm) Rundgang D1: $*" >> $MD }
zeile() { print -r -- "$(hm)	$1	$2	$3	$4	$5	${6//$'\t'/ }" >> $TSV }

if [[ -e $LOCK ]] && kill -0 $(<$LOCK) 2>/dev/null; then slog "läuft schon (PID $(<$LOCK)) – nichts"; exit 0; fi
if [[ -e $OUT ]]; then   # nie über Bestehendes (Bedingung 3)
  slog "Ordner $OUT gibt es schon – nichts aufgenommen"; md "Fehler: Ordner ${OUT/#$HOME/~} gibt es schon, nichts aufgenommen"
  zeile ergebnis d1 0 fehler d1 "Ordner gibt es schon"; exit 1
fi
print $$ > $LOCK
SRC=$(mktemp -d -t halo-d1) || exit 1
WACHE=
aufraeumen() {
  [[ -n $WACHE ]] && kill $WACHE 2>/dev/null
  rm -rf $SRC; rm -f $LOCK
  [[ $(awk '{print $1}' $LAUFEND 2>/dev/null) == rundgang ]] && rm -f $LAUFEND
}
trap aufraeumen EXIT
trap 'exit 1' INT TERM
mkdir -p $OUT
STATUS=fertig GRUND=

# Zeitgrenze: bei <spätestens> alle Aufnahmen beenden (Abbruch, nichts gelöscht)
( while (( $(date +%s) < HART )); do sleep 20; done
  print abgelaufen > $OUT/.zeitgrenze
  pkill -INT -f -- "tests/ui_tour.py --d1 .*--out $OUT" ) &!   # INT: ui_tour.py beendet sein Thunderbird selbst
WACHE=$!

if [[ -n $HALO_D1_TOUR ]]; then
  for sc in hell dunkel; do
    ${(z)HALO_D1_TOUR} $OUT $sc $SRC >> $OUT/tour-$sc.log 2>&1 || { STATUS=abgebrochen GRUND="Aufnahme $sc gescheitert"; break }
  done
  VERSION=probe
else
  if ! git -C $REPO archive $COMMIT 2>>$LOG | tar -x -C $SRC 2>>$LOG; then
    STATUS=abgebrochen GRUND="Stand $COMMIT nicht lesbar (git archive)"
  elif ! ( cd $SRC && ./build.sh ) > $OUT/bau.log 2>&1; then
    STATUS=abgebrochen GRUND="build.sh gescheitert (bau.log)"
  else
    XPI=$(ls -t $SRC/dist/halo-spaces-*.xpi(N) | grep -v -- '-atn\.xpi' | head -1)
    VERSION=$(python3 -I -c 'import json,sys; print(json.load(open(sys.argv[1]))["version"])' $SRC/extension/manifest.json 2>/dev/null)
    for sc in hell dunkel; do
      A=(); [[ $sc == dunkel ]] && A=(--dark)
      slog "$sc: Start (Port $PORT, ${COMMIT[1,7]})"
      python3 -u $SRC/tests/ui_tour.py --d1 --xpi $XPI --port $PORT $A --out $OUT > $OUT/tour-$sc.log 2>&1 \
        || { STATUS=abgebrochen GRUND="Aufnahme $sc: $(tail -1 $OUT/tour-$sc.log)"; break }
    done
  fi
fi
[[ -e $OUT/.zeitgrenze ]] && STATUS=abgebrochen GRUND="Zeitgrenze $(date -r $HART +%H:%M) erreicht"
rm -f $OUT/.zeitgrenze
MIN=$(( ($(date +%s) - J0 + 59) / 60 ))

# LIES-MICH: Version, Commit, Uhrzeit, Faktor und Fenster je Breite, Abweichungen
ZAHLEN=$(python3 -I - $OUT "$STATUS" "$GRUND" "${VERSION:-?}" $COMMIT "$(date -r $J0 '+%F %H:%M')" "$(date '+%H:%M')" $MIN <<'EOF'
import glob, json, os, sys
out, status, grund, version, commit, start, ende, minuten = sys.argv[1:]
zeilen = []
for p in sorted(glob.glob(os.path.join(out, "d1-*.json"))):
    try: zeilen += json.load(open(p, encoding="utf-8"))["bilder"]
    except (OSError, ValueError, KeyError): pass
ab = [z for z in zeilen if z.get("abweichung")]
breiten = {}
for z in zeilen:
    b = z["name"].rsplit(".", 1)[0].split("-")[3]
    breiten.setdefault(b, "Fenster %d × %d CSS-px, Faktor %g (devicePixelRatio %g)" % (z["fenster"][0], z["fenster"][1], z["faktor"], z["dpr"]))
L = ["# Rundgang D1 %s" % os.path.basename(out), "",
     "Status: %s%s" % (status, " (" + grund + ")" if grund else ""),
     "Version: %s" % version, "Commit: %s" % commit, "Uhrzeit: %s bis %s (%s Min.)" % (start, ende, minuten),
     "Bilder: %d (%d mit Abweichung)" % (sum(1 for z in zeilen if z.get("ok")), len(ab)), "",
     "Nur Testprofil mit erfundenen Daten (ui_tour.py), macOS, Aufnahme per drawSnapshot im echten Faktor",
     "(layout.css.devPixelsPerPx); der Faktor hängt an der Bildschirmhöhe (macOS begrenzt die Fensterhöhe).", "",
     "Dateinamen: <bereich>-<hell|dunkel>-<eingeblendet|schwebend>-<breite>[-today-zu|-kompakt].png",
     "standard: Today Pane in Mail offen (-today-zu: zu); 1280: Today Pane offen, wo es sie gibt (im Kalender nicht); 960: zu.", "",
     "## Faktor und Fenster je Breite", ""]
L += ["- %s: %s" % (b, t) for b, t in breiten.items()] or ["- keine Bilder"]
L += ["", "## Abweichungen", ""] + (["- %s: %s" % (z["name"], z["abweichung"]) for z in ab] or ["- keine"])
hw = {}
for z in zeilen:
    if z.get("hinweis"): hw.setdefault(z["hinweis"], []).append(z["name"])
L += ["", "## Hinweise (keine Abweichung)", ""] + (["- %s: %s" % (h, ", ".join(n)) for h, n in hw.items()] or ["- keine"])
open(os.path.join(out, "LIES-MICH.md"), "w", encoding="utf-8").write("\n".join(L) + "\n")
print(sum(1 for z in zeilen if z.get("ok")), len(ab))
EOF
)
BILDER=${ZAHLEN%% *} ABW=${ZAHLEN##* }
KURZ=${OUT/#$HOME/~}

# Nur nach einem fertigen Rundgang: die BEHALTEN neuesten Ordner rundgang-<Datum>-<Commit> bleiben, ältere weg
GELOESCHT=()
if [[ $STATUS == fertig ]]; then
  ALLE=($N/rundgang-<1900-2999>-<01-12>-<01-31>-[0-9a-f](#c7,40)(N/On))
  for d in ${ALLE[$((BEHALTEN + 1)),-1]}; do
    [[ $d == $OUT || ${d:h} != ${N%/} ]] && continue
    if rm -rf -- $d; then GELOESCHT+=(${d:t}); md "gelöscht (nur die $BEHALTEN neuesten bleiben): ${N/#$HOME/~}/${d:t}/"; slog "gelöscht: ${d:t}"
    else md "Fehler: ${d:t} nicht gelöscht"; slog "Fehler beim Löschen: ${d:t}"; fi
  done
else
  slog "abgebrochen – nichts gelöscht"
fi

TEXT="$STATUS, ${BILDER:-0} Bilder, ${ABW:-0} Abweichungen, $MIN Min., Ordner $KURZ/${GRUND:+ ($GRUND)}"
zeile ergebnis d1 0 $STATUS d1 "$TEXT${GELOESCHT:+; gelöscht: ${(j:, :)GELOESCHT}}"
md "$TEXT${STATUS:#fertig}${${STATUS:#fertig}:+ – nichts gelöscht}"
slog "$TEXT"
# genau eine Zeile an neon (gebündelt mit der Sparmodus-Arbeit: höchstens 3 Meldungen am Tag), nie iPhone
if (( $(awk -F'\t' '$2 == "meldung"' $TSV 2>/dev/null | grep -c .) < 3 )); then
  zeile meldung - 0 gesendet - "Rundgang D1 $TEXT"
  an_neon "Sparmodus-Arbeit $TAG $(hm): Rundgang D1 $TEXT" sparmodus-arbeit >/dev/null || slog "Meldung an neon nicht zugestellt"
else
  slog "Meldung an neon unterdrückt (3 heute)"
fi
[[ $STATUS == fertig ]]
