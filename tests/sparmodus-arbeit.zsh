#!/bin/zsh
# Sparmodus-Arbeit (Maintainer 2.12.2026 14:30: „sobald dieser eintritt sollten tasks durchgeführt werden, die kaum oder keine
# token kosten … wir brauchen hier einen modus wonach der sparmodus selbst entscheidet, was er tun kann“; Bau nach dem Entwurf
# von orga ~/halo-orga/vorschlag-sparmodus.md, Satz des Maintainers in neon 2.12.2026, ENTSCHEIDUNGEN.md): Wartet die
# Tagesroutine ohne Claude (Sparmodus, „nichts_passend“, über dem Soll, 5-Stunden-Fenster, leerer oder abgearbeiteter Plan),
# ruft sie dieses Skript vor dem Schlafen auf. Es entscheidet NUR mit Uhr, Dateien, git und gh, nie mit Claude, und kehrt
# sofort zurück (CI-Läufe laufen auf GitHub bzw. dem Mac mini weiter, ihr Ergebnis holt der nächste Aufruf ab).
#   sparmodus-arbeit.zsh [--trocken] <bis Unix-Sek.> [<Grund>] [<Repo>]
# Schalter SPAR_ARBEIT (Umgebung, aus tagesroutine.conf): „aus“ (Standard, nichts), „trocken“ (nur mitschreiben: „würde …“)
# oder „an“. --trocken erzwingt „trocken“. SPAR_ARBEIT_NUR_LINUX=1 (Belegt-Warteschleife der Tagesroutine, Stufe 2 14.12.2026):
# keine Arbeit mit Mac mini, nur die Linux-Arbeiten (Flacker-Wiederholung, Zweig- und Aufräumliste). SPAR_ARBEIT_TAGSUEBER=1 (jeder
# Aufruf aus der Tagesroutine; Lücke 11, Maintainer 20.12.2026): Arbeiten mit Mac mini über 30 Min. Schätzung (voll, windows)
# nicht, die laufen nur nachts und in den Randzeiten (sparmodus-luecke.zsh des Nachtlaufs). Dazu SPAR_ARBEIT_MAC_STARTS_TAG (6). Eine Minutengrenze je Tag gibt es nicht mehr
# (Maintainer 8.12.2026 Punkt 5: „ohne die Grenze von 240 Minuten“); SPAR_ARBEIT_MAC_MIN_TAG wird nicht mehr gelesen.
# Vorrang (die erste machbare Arbeit wird gestartet, dann neu geprüft, höchstens 6 je Aufruf):
#   0 Zeilen „spar: …“ der Vorrang-Liste des directors (vorrang_spar in lauf-hilfen.zsh)
#   1 Release: startet dieses Skript NIE (bleibt beim Nachtlauf samt Morgen-Release und beim Release unter Tage)
#   2 voll     voller Lauf (ziel=alle) des Tageszweigs pruef/tagesroutine-<datum>, je Stand einmal, nur wenn Linux dort grün;
#              danach (Termin „Sparmodus-Arbeit in den Lücken“, director 8.12.2026, Inhalt 1 und „Prüfzweige voll prüfen“)
#              der aktuelle main (je Stand einmal, auch über Tage; nur wenn der letzte Push-Lauf auf main grün war) und die
#              übrigen offenen Prüfzweige pruef/* (höchstens 10, je Stand einmal, nur wenn Linux an diesem Stand grün)
#   3 windows  Windows-Lauf (ziel=windows) auf Prüfzweigen, je Zweig und Tag einmal, nur wenn Linux dort grün
#   4 flacker  Prüfungen mit „zweimal“ in ~/halo-nacht/flackern.log (7 Tage): only=<Prüfung>, ziel=linux-release auf main,
#              höchstens 3 je Prüfung und Tag, nur Linux (Mac mini bleibt frei), höchstens ein Linux-Lauf zugleich (20 Min.);
#     flackermw dieselben Prüfungen auf Mac und in der Windows-VM (ziel=mac-windows, only=<Prüfung>, auf main), je Prüfung
#              einmal am Tag, mit allen Sperren des Mac mini (Termin „Sparmodus-Arbeit in den Lücken“)
#   5 rundgang (D1, director 7.12., Maintainer 9.12.2026) bei „an“ wirklich: tests/rundgang-d1.zsh im Hintergrund nimmt main ohne
#              KI auf (ui_tour.py --d1, hell und dunkel) nach ~/halo-nacht/rundgang-<Datum>-<Commit>/ mit LIES-MICH; höchstens
#              einmal am Tag, nur wenn main seit der letzten Aufnahme geändert, Ende vor 21:00 (und vor jeder Sperre, Sa ab 20:30
#              nie); nach einem fertigen Rundgang bleiben nur die 3 neuesten rundgang-*-Ordner (jede Löschung im Bericht), nach
#              einem Abbruch wird nichts gelöscht. Danach Bildvergleich mit den Vergleichsbildern des letzten Release
#              (tests/bildvergleich.py, Termin „Sparmodus-Arbeit in den Lücken“ Inhalt 2). Davor basis: fehlen diese
#              Vergleichsbilder (~/halo-nacht/vergleich-<Version>/ mit Status fertig), nimmt derselbe Rundgang sie am
#              Commit des neuesten Release-Tags auf (D1_ART=basis, je Version einmal am Tag, gleiche Sperren und 21:00).
#              bilder (D2, nur aus einer Zeile „spar: bilder <Thema> [<ids>]“ =
#              Bildauftrag): in diesem Bau NUR Trockenlauf (Zielordner im Bericht); Bedingungen des designer
#              ~/halo-nacht/lauf-b-bedingungen-designer.md
#   6 messung  (E1) Animationen/Sprünge/Werkzeugleiste auf main: in diesem Bau NUR Trockenlauf
#   7 zweige   Liste ungemergter Zweige → ~/halo-nacht/<datum>-zweige.txt; aufraeumen: tests/aufraeumen.sh --trocken →
#              ~/halo-nacht/<datum>-aufraeumen-liste.txt (löscht nichts); je einmal am Tag
# Arbeit ohne Claude (Auswahlregel Teil 7, Maintainer 20.12.2026 Punkt 8 und Lücke 11 „ja“): Rundgang zuletzt unter den
# echten Arbeiten (Maintainer 16.12.2026: nur, wenn sonst nichts zu tun ist); Schätzung voller Lauf 150 Min. (17.12.2026
# belegte er den Mac so lange, früher 110). „Tagsüber nur kurze“ regelt der Aufrufer (Teil 3: SPAR_ARBEIT_TAGSUEBER=1).
# Mac mini (voll, windows, bilder, rundgang, messung) nur, wenn belegt_tag nichts meldet, kein Mac-/Windows-Lauf von test.yml
# wartet, das Sperrfenster frei ist (mac_frei_bis in lauf-hilfen.zsh: gesperrt nur 00:40 bis Ende Nachtlauf, 09:00 bis 09:15,
# Sa ab 20:30; Maintainer 8.12.2026 Punkt 5; Sperre des Tag-Release entfallen 16.12.2026) und das geschätzte Ende vor der Sperre
# und vor <bis> liegt (Ausnahme <bis>: Grund „nichts_passend“). Grenzen: höchstens 1 Start mit Mac mini je Stunde, 6 je Tag.
# Kein Claude außer an_neon (Meldung roter bzw. gescheiterter Arbeit, gebündelt, höchstens 3 am Tag); nie aufs iPhone.
# Dateien (~/halo-nacht): <datum>-sparmodus-arbeit.tsv (je Arbeit eine Zeile: HH:MM, Art, Ziel, Mac-Min., Status, Lauf, Text),
# <datum>-sparmodus-arbeit.md (Bericht der Tagesroutine, Abschnitt „Sparmodus-Arbeit“), sparmodus-arbeit.txt (laufende Arbeit
# für Leitstand und Wecker). Protokoll: $LOG der Tagesroutine, Zeilen „Sparmodus-Arbeit: …“.
# Fehler: Zeile in Protokoll und Bericht (gescheiterte Listen und Absturz der Auswahl zusätzlich an neon), dieselbe Arbeit heute nicht wieder; zweimal hintereinander Fehler derselben Art →
# Art bis morgen aus. Pause: pause_setzen sparmodus-arbeit <bis> <Grund>. Im Volldampf nichts.
# Zum Proben: HALO_JETZT=<ISO-Zeit>, HALO_NACHT_DIR, HALO_SA_BELEGT (Grund, „-“ = frei), HALO_SA_SCHLANGE (0|1),
# HALO_SA_ZWEIG_SHA, HALO_SA_ZWEIG_LINUX, HALO_SA_MAIN_SHA, HALO_SA_BILDER_DIR (Ordner der D2-Bilder; besteht der Zielordner, -2, -3 …), HALO_PUSH_TROCKEN=1; gh über PATH ersetzbar;
# HALO_SA_D1_VORDERGRUND=1 (Rundgang D1 im Vordergrund statt im Hintergrund) und HALO_D1_TOUR (tests/rundgang-d1.zsh).
emulate -L zsh
setopt extendedglob
export TZ=Europe/Vienna
path=($path ~/.local/bin /opt/homebrew/bin /usr/local/bin)   # angehängt: ein gh im PATH des Aufrufers (Probe) geht vor
MODUS=${SPAR_ARBEIT:-aus}
[[ $1 == --trocken ]] && { MODUS=trocken; shift }
BIS=$1 GRUND=${2:--} REPO=${3:-$HOME/halo-spaces}
[[ $BIS == <-> ]] || { print -u2 "Aufruf: ${0:t} [--trocken] <bis Unix-Sek.> [<Grund>] [<Repo>]"; exit 2 }
[[ $MODUS == (an|trocken) ]] || exit 0
HIER=${0:A:h}
N=${HALO_NACHT_DIR:-$HOME/halo-nacht}
GH=sruf79/halo-spaces
JETZT=$(python3 -I -c 'import os,datetime as d;j=os.environ.get("HALO_JETZT");print(int(d.datetime.fromisoformat(j).timestamp()) if j else int(d.datetime.now().timestamp()))')
TAG=$(date -r $JETZT +%F) HM=$(date -r $JETZT +%H:%M)
: ${LOG:=$N/$TAG-tagesroutine.log}
HILFEN=$HIER/lauf-hilfen.zsh; [[ -r $HILFEN ]] || HILFEN=$REPO/tests/lauf-hilfen.zsh
source $HILFEN
TSV=$N/$TAG-sparmodus-arbeit.tsv MD=$N/$TAG-sparmodus-arbeit.md LAUFEND=$N/sparmodus-arbeit.txt
mkdir -p $N
slog() { log "Sparmodus-Arbeit: $*" }
md() { print -r -- "- $HM $*" >> $MD }
zeile() {   # <Art> <Ziel> <Mac-Min.> <Status> <Lauf> <Text>
  print -r -- "$HM	$1	$2	$3	$4	$5	${6//$'\t'/ }" >> $TSV
}

if volldampf_aktiv >/dev/null 2>&1; then slog "Volldampf aktiv – nichts"; exit 0; fi
if g=$(pause_aktiv sparmodus-arbeit); then slog "pausiert $g – nichts"; exit 0; fi
if (( BIS - JETZT < 20 * 60 )); then slog "weniger als 20 Min. bis $(date -r $BIS +%H:%M) – nichts"; exit 0; fi

# --- Ergebnisse gestarteter Läufe abholen (nur „an“) ---
meldungen() { local z; z=$(awk -F'\t' '$2 == "meldung"' $TSV 2>/dev/null | grep -c .); print ${z:-0} }
an_neon_gebuendelt() {   # <Text>: höchstens 3 am Tag, nie iPhone
  (( $(meldungen) >= 3 )) && { slog "Meldung an neon unterdrückt (3 heute): $1"; return 0 }
  zeile meldung - 0 gesendet - "$1"
  an_neon "Sparmodus-Arbeit $TAG $HM: $1" sparmodus-arbeit >/dev/null || slog "Meldung an neon nicht zugestellt (liegt in neon-stand): $1"
}
if [[ $MODUS == an && -s $TSV ]]; then
  awk -F'\t' '$5 == "gestartet" && $6 ~ /^[0-9]+$/ {print $6 "\t" $2 "\t" $3}' $TSV | while IFS=$'\t' read -r lauf art ziel; do
    awk -F'\t' -v l=$lauf '$2 == "ergebnis" && $3 == l' $TSV | grep -q . && continue
    e=$(gh run view $lauf -R $GH --json status,conclusion --jq '"\(.status) \(.conclusion)"' 2>/dev/null) || continue
    [[ $e == completed* ]] || continue
    e=${e#completed }
    zeile ergebnis $lauf 0 $e $lauf "$art $ziel"
    md "Ergebnis $art $ziel: $e (Lauf $lauf)"; slog "Ergebnis $art $ziel: $e (Lauf $lauf)"
    [[ $(awk '{print $NF}' $LAUFEND 2>/dev/null) == $lauf ]] && rm -f $LAUFEND
    [[ $e == (success|skipped|cancelled) ]] || an_neon_gebuendelt "$art $ziel rot ($e), Lauf https://github.com/$GH/actions/runs/$lauf – Zeile im Bericht, nicht wiederholt"
  done
fi

# --- Lage einmal lesen ---
FREI=$(mac_frei_bis $JETZT $N)
BELEGT=${HALO_SA_BELEGT:-}
if [[ -z $BELEGT ]]; then
  BELEGT=-
  for l in lauf:Nachtlauf woche:Wochenprüfung doku:Doku-Prüfung rundgang:Design-Rundgang rundgang-d1:Rundgang\ D1; do
    [[ -e $N/${l%%:*}.lock ]] && kill -0 $(<$N/${l%%:*}.lock) 2>/dev/null && { BELEGT="${l#*:} läuft"; break }
  done
  [[ $BELEGT == - ]] && { g=$(BELEGT_OHNE_REPO=1 belegt) && BELEGT=$g }
fi
SCHLANGE=${HALO_SA_SCHLANGE:-}
if [[ -z $SCHLANGE ]]; then
  # wartende oder laufende test.yml-Läufe, die Mac oder Windows brauchen (Push auf main oder von Hand)
  SCHLANGE=$(gh run list -R $GH -w test.yml -L 20 --json status,event,headBranch \
    --jq '[.[] | select(.status != "completed" and (.event == "workflow_dispatch" or (.event == "push" and .headBranch == "main")))] | length' 2>/dev/null)
  [[ $SCHLANGE == <-> ]] && (( SCHLANGE > 0 )) && SCHLANGE=1 || { [[ $SCHLANGE == 0 ]] || SCHLANGE=1 }
fi
ZWEIG=pruef/tagesroutine-${TAG//-/}
ZWEIG_SHA=${HALO_SA_ZWEIG_SHA-$(git -C $REPO ls-remote origin refs/heads/$ZWEIG 2>/dev/null | cut -c1-40)}
ZWEIG_LINUX=${HALO_SA_ZWEIG_LINUX-$( [[ -n $ZWEIG_SHA ]] && gh run list -R $GH -w test.yml -b $ZWEIG -e push -L 1 --json conclusion,headSha --jq ".[0] | select(.headSha == \"$ZWEIG_SHA\") | .conclusion" 2>/dev/null)}
MAIN_SHA=${HALO_SA_MAIN_SHA-$(git -C $REPO rev-parse -q --verify origin/main 2>/dev/null)}
# letzter Push-Lauf von test.yml auf main (ein Push nur mit .md startet keinen, dann gilt der letzte Lauf davor)
MAIN_LINUX=${HALO_SA_MAIN_LINUX-$( [[ -n $MAIN_SHA ]] && gh run list -R $GH -w test.yml -b main -e push -L 1 --json conclusion --jq '.[0].conclusion' 2>/dev/null)}
# offene Prüfzweige außer dem Tageszweig: „<Zweig> <SHA> <Ergebnis des Linux-Laufs an diesem SHA>“, höchstens 10
PRUEF_ZWEIGE=${HALO_SA_PRUEF-$(git -C $REPO ls-remote origin 'refs/heads/pruef/*' 2>/dev/null | head -10 | while read -r sha ref; do
  z=${ref#refs/heads/}; [[ $z == $ZWEIG ]] && continue
  print -r -- "$z $sha $(gh run list -R $GH -w test.yml -b $z -e push -L 1 --json conclusion,headSha --jq ".[0] | select(.headSha == \"$sha\") | .conclusion" 2>/dev/null)"
done)}
# Verworfene Zweige (Maintainer 13.12.2026 über director): steht Zweig + Spitze (mind. 7 Zeichen) als „verworfen“ in
# ~/halo-nacht/zweige-entschieden.tsv (Logik wie ausnahme() in tests/zweig-waechter.sh), prüft der Sparmodus ihn nicht (voller Lauf,
# Windows, Bildvergleich, Ladezeit); neue Spitze → Eintrag gilt nicht mehr; „geplant bis …“ wird weiter geprüft.
ENTSCHIEDEN=${HALO_ZWEIGE_ENTSCHIEDEN:-$N/zweige-entschieden.tsv}
verworfen() {   # <Zweig> <volle Spitze>
  [[ -r $ENTSCHIEDEN ]] || return 1
  local zw sp ur wer dat
  while IFS=$'\t' read -r zw sp ur wer dat; do
    [[ -z $zw || $zw == \#* ]] && continue
    [[ $zw == $1 && ${#sp} -ge 7 && $2 == ${sp}* && $ur == verworfen* ]] && return 0
  done < $ENTSCHIEDEN
  return 1
}
uebersprungen() {   # <Zweig> <Spitze>: eine Zeile je Zweig und Bericht
  local z="übersprungen: verworfen laut zweige-entschieden.tsv ($1 ${2[1,7]})"
  grep -qsF -- "$z" $MD || md $z
  slog $z
}
if [[ -n $ZWEIG_SHA ]] && verworfen $ZWEIG $ZWEIG_SHA; then uebersprungen $ZWEIG $ZWEIG_SHA; ZWEIG_SHA= ZWEIG_LINUX=; fi
if [[ -n $PRUEF_ZWEIGE ]]; then
  typeset -a pz_neu; local pz
  for pz in "${(@f)PRUEF_ZWEIGE}"; do
    w=(${=pz})
    if verworfen $w[1] $w[2]; then uebersprungen $w[1] $w[2]; else pz_neu+=($pz); fi
  done
  PRUEF_ZWEIGE=${(F)pz_neu}
fi
# letzter Release (neuester Tag v<x>.<y>.<z>) und ob seine Vergleichsbilder schon aufgenommen sind
RELEASE=${HALO_SA_RELEASE-$(git -C $REPO tag -l 'v[0-9]*' --sort=-v:refname 2>/dev/null | head -1)}
RELEASE_SHA=${HALO_SA_RELEASE_SHA-$( [[ -n $RELEASE ]] && git -C $REPO rev-parse -q --verify "$RELEASE^{commit}" 2>/dev/null)}
BASIS_DA=0; grep -qs '^Status: fertig' $N/vergleich-${RELEASE#v}/LIES-MICH.md && BASIS_DA=1
VOLL_FRUEHER=$(cat $N/*-sparmodus-arbeit.tsv(N) /dev/null 2>/dev/null | awk -F'\t' '$2 == "voll" && $5 != "fehler" {print $3}' | sort -u | paste -sd' ' -)
RUNDGANG_LETZT=${${$(print -l $N/rundgang-<->-<->-<->-[0-9a-f]##(N/On) | head -1):t}##*-}
MESSUNG_LETZT=$(cat $N/*-sparmodus-arbeit.tsv(N) /dev/null 2>/dev/null | awk -F'\t' '$2 == "messung" {print $3}' | tail -1)

SPAR_PY='
import os, re, sys, datetime as dt
from zoneinfo import ZoneInfo
W = ZoneInfo("Europe/Vienna"); e = os.environ
J, BIS = int(e["S_J"]), int(e["S_BIS"]); tag = e["S_TAG"]
jetzt = dt.datetime.fromtimestamp(J, W)
# rundgang (D1): gemessen 10.12.2026 auf neon 7 Min. (Bau, hell und dunkel je 32 Bilder), mit Reserve 10; Grenze des designer 90
SCHAETZ = {"voll": 150, "windows": 40, "flackermw": 30, "rundgang": 10, "basis": 10, "bilder": 20, "messung": 30}
NUR_TROCKEN = {"bilder", "messung"}
def lies(p):
    try: return open(p, encoding="utf-8", errors="replace").read().splitlines()
    except OSError: return []
rows = [z.split("\t") for z in lies(e["S_TSV"])]
rows = [r for r in rows if len(r) >= 6]
arbeit = [r for r in rows if r[1] not in ("ergebnis", "meldung")]
def min_seit(hm): return (jetzt.hour * 60 + jetzt.minute) - (int(hm[:2]) * 60 + int(hm[3:5]))
mac = [r for r in arbeit if r[3].isdigit() and int(r[3]) > 0 and r[4] in ("gestartet", "trocken")]
frei = e.get("S_FREI", "").split()
main7 = (e.get("S_MAIN_SHA") or "")[:7]
def mac_grund(art):
    est = SCHAETZ[art]
    # Belegt-Warteschleife der Tagesroutine (SPAR_ARBEIT_NUR_LINUX=1, Fable-Bericht 9.12.2026 Abschnitt 9 Punkt 2): nur Linux
    if e.get("S_NUR_LINUX") == "1": return "nur Linux (Aufruf aus der Belegt-Warteschleife der Tagesroutine)"
    # Vorrang am Testrechner (Lücke 11, Maintainer 20.12.2026 „ja“): Release und CI der Nacht, Gruppentest, Abnahme, dann Arbeit
    # ohne Claude; volle Läufe ohne Claude über 30 Min. nur nachts und in den Randzeiten, tagsüber (Aufruf aus der Tagesroutine)
    # nur kurze
    if e.get("S_TAGSUEBER") == "1" and est > 30: return "über 30 Min. (ca. %d), tagsüber nur kurze Läufe (Vorrang am Testrechner)" % est
    if frei[:1] != ["frei"]: return "Mac mini: " + e.get("S_FREI", "gesperrt")[9:]
    if e.get("S_BELEGT", "-") != "-": return "Mac mini belegt: " + e["S_BELEGT"]
    if e.get("S_SCHLANGE") == "1": return "test.yml-Lauf mit Mac/Windows wartet oder läuft"
    if len(mac) >= int(e.get("S_STARTS", "6")): return "schon %d Starts mit Mac mini heute" % len(mac)
    if any(min_seit(r[0]) < 60 for r in mac): return "schon ein Start mit Mac mini in der letzten Stunde"
    ende = J + est * 60
    if ende > int(frei[2]): return "Ende ca. %s nach der nächsten Sperre" % dt.datetime.fromtimestamp(ende, W).strftime("%H:%M")
    if art in ("rundgang", "basis"):   # Rundgang D1 nie nach 21:00 (director 7.12.2026)
        e21 = int(jetzt.replace(hour=21, minute=0, second=0, microsecond=0).timestamp())
        if J >= e21 or ende > e21: return "Ende ca. %s nach 21:00" % dt.datetime.fromtimestamp(ende, W).strftime("%H:%M")
    if ende > BIS and e.get("S_GRUND") != "nichts_passend": return "Ende ca. %s nach dem nächsten Versuch der Tagesroutine" % dt.datetime.fromtimestamp(ende, W).strftime("%H:%M")
    return None
def gleiche(art, ziel=None): return [r for r in arbeit if r[1] == art and (ziel is None or r[2] == ziel)]
def grund(art, ziel):
    if any(r[4] == "fehler" for r in gleiche(art, ziel)): return "heute gescheitert, nicht wiederholt"
    g = gleiche(art)
    if len(g) >= 2 and all(r[4] == "fehler" for r in g[-2:]): return "zweimal hintereinander Fehler, bis morgen aus"
    if art == "voll" and gleiche(art, ziel): return "voller Lauf für diesen Stand schon heute"
    if art == "voll" and ziel.startswith("main@") and ziel in e.get("S_VOLL_FRUEHER", "").split(): return "voller Lauf für diesen Stand von main schon"
    if art == "flackermw" and gleiche(art, ziel): return "Mac/Windows-Wiederholung heute schon"
    if art == "windows" and gleiche(art, ziel): return "Windows-Lauf für diesen Zweig heute schon"
    if art == "flacker":
        if len(gleiche(art, ziel)) >= 3: return "3 Wiederholungen heute"
        if any(min_seit(r[0]) < 20 for r in gleiche(art)): return "ein Linux-Lauf läuft noch (20 Min.)"
    if art in ("rundgang", "messung", "zweige", "aufraeumen") and gleiche(art): return "heute schon"
    if art == "bilder" and gleiche(art, ziel): return "Bilder zu diesem Thema heute schon"
    if art == "basis" and gleiche(art, ziel): return "Vergleichsbilder dieser Version heute schon versucht"
    if art == "rundgang" and main7 and e.get("S_RUNDGANG_LETZT", "")[:7] == main7: return "main seit der letzten Aufnahme unverändert"
    if art == "messung" and main7 and e.get("S_MESSUNG_LETZT", "")[:7] == main7: return "main seit der letzten Messung unverändert"
    if art in SCHAETZ: return mac_grund(art)
    return None
kand = []
for z in (e.get("S_VORRANG") or "").splitlines():
    t = z.split()
    if len(t) >= 2 and t[0] in ("windows", "voll", "flacker", "bilder"): kand.append((t[0], t[1] if t[0] != "flacker" else " ".join(t[1:]), "Vorrang des directors"))
zw, zsha = e.get("S_ZWEIG", ""), e.get("S_ZWEIG_SHA", "")
if zsha and e.get("S_ZWEIG_LINUX") == "success":
    kand += [("voll", zw + "@" + zsha[:7], "Tageszweig"), ("windows", zw, "Tageszweig")]
grenze = (jetzt - dt.timedelta(days=7)).strftime("%Y-%m-%d %H:%M:%S")
fl = []
for z in reversed(lies(e.get("S_FLACKERN", ""))):
    t = z.split("\t")
    if len(t) >= 8 and t[1] == "zweimal" and t[0] >= grenze and t[7] and t[7] not in fl: fl.append(t[7])
main_sha = e.get("S_MAIN_SHA") or ""
if main7 and e.get("S_MAIN_LINUX") == "success":
    kand.append(("voll", "main@" + main7, "aktueller main"))
for z in (e.get("S_PRUEF") or "").splitlines():
    t = z.split()
    if len(t) >= 3 and t[0].startswith("pruef/") and t[2] == "success":
        kand.append(("voll", t[0] + "@" + t[1][:7], "offener Prüfzweig"))
kand += [("flacker", p, "flackerte zweimal in 7 Tagen") for p in fl]
kand += [("flackermw", p, "flackerte zweimal in 7 Tagen") for p in fl]
rel, rsha = e.get("S_RELEASE", ""), e.get("S_RELEASE_SHA", "")
if rel and rsha and e.get("S_BASIS_DA") != "1":
    kand.append(("basis", rel + "@" + rsha[:7], "Vergleichsbilder des letzten Release fehlen"))
kand += [("zweige", "-", "Liste"), ("aufraeumen", "-", "Liste")]
# Rundgang zuletzt unter den echten Arbeiten; Messung danach (in diesem Bau nur Trockenlauf, sonst sperrte ihre
# Zeile den Rundgang für eine Stunde)
if main7: kand += [("rundgang", "main@" + main7, "Aufnahme ohne KI"), ("messung", "main@" + main7, "Messungen")]
gruende = []
for art, ziel, warum in kand:
    g = grund(art, ziel.split("@")[0] if art == "windows" else ziel)
    if g: gruende.append("%s %s: %s" % (art, ziel, g)); continue
    est = SCHAETZ.get(art, 0)
    if art == "rundgang": text = "Rundgang-Aufnahme (D1) nach ~/halo-nacht/rundgang-%s-%s/ (Bilder hell und dunkel, LIES-MICH)" % (tag, main7)
    elif art == "basis": text = "Vergleichsbilder (Rundgang D1 am Release %s) nach ~/halo-nacht/vergleich-%s/" % (ziel.split("@")[0], ziel.split("@")[0].lstrip("v"))
    elif art == "bilder":
        # nie über Bestehendes (Bedingung 3, Nachtrag designer 4.12.2026): gibt es den Ordner schon, neuer Ordner mit -2, -3 …
        basis = os.path.expanduser(e.get("S_BILDER_DIR") or "~/halo-aufgaben/bilder")
        name, n = "%s-%s-%s" % (ziel, tag, main7), 1
        while os.path.exists(os.path.join(basis, name if n == 1 else "%s-%d" % (name, n))): n += 1
        if n > 1: name = "%s-%d" % (name, n)
        text = "Bilder (D2) zu „%s“ nach ~/halo-aufgaben/bilder/%s/ (hell und dunkel)" % (ziel, name)
    elif art == "messung": text = "Messungen (E1) auf main %s" % main7
    elif art == "flacker": text = "Linux-Wiederholung (ziel=linux-release) der Prüfung „%s“" % ziel[:120]
    elif art == "flackermw": text = "Wiederholung auf Mac und Windows-VM (ziel=mac-windows) der Prüfung „%s“" % ziel[:120]
    elif art == "voll": text = "voller Lauf (ziel=alle) auf %s" % ziel
    elif art == "windows": text = "Windows-Lauf auf %s" % ziel
    elif art == "zweige": text = "Liste ungemergter Zweige"
    else: text = "Aufräum-Liste (tests/aufraeumen.sh --trocken)"
    print("\t".join([art, ziel, str(est), "1" if art in NUR_TROCKEN else "0", "%s (%s, ca. %d Min. Mac mini)" % (text, warum, est)]))
    sys.exit(0)
print("nichts\t" + ("; ".join(gruende[:4]) or "keine Arbeit"))
'
waehlen() {
  S_J=$JETZT S_BIS=$BIS S_TAG=$TAG S_GRUND=$GRUND S_TSV=$TSV S_FREI=$FREI S_BELEGT=$BELEGT S_SCHLANGE=$SCHLANGE S_NUR_LINUX=${SPAR_ARBEIT_NUR_LINUX:-} S_TAGSUEBER=${SPAR_ARBEIT_TAGSUEBER:-} \
  S_STARTS=${SPAR_ARBEIT_MAC_STARTS_TAG:-6} S_VORRANG="$(vorrang_spar)" \
  S_ZWEIG=$ZWEIG S_ZWEIG_SHA=$ZWEIG_SHA S_ZWEIG_LINUX=$ZWEIG_LINUX S_MAIN_SHA=$MAIN_SHA S_FLACKERN=$N/flackern.log \
  S_MAIN_LINUX=$MAIN_LINUX S_PRUEF=$PRUEF_ZWEIGE S_VOLL_FRUEHER=$VOLL_FRUEHER S_RELEASE=$RELEASE S_RELEASE_SHA=$RELEASE_SHA S_BASIS_DA=$BASIS_DA S_RUNDGANG_LETZT=$RUNDGANG_LETZT S_MESSUNG_LETZT=$MESSUNG_LETZT S_BILDER_DIR=${HALO_SA_BILDER_DIR:-$HOME/halo-aufgaben/bilder} python3 -X utf8 -I -c $SPAR_PY
}
linux_gruen() {   # <Zweig>: letzter Push-Lauf von test.yml grün
  [[ $(gh run list -R $GH -w test.yml -b $1 -e push -L 1 --json conclusion --jq '.[0].conclusion' 2>/dev/null) == success ]]
}
starten() {   # <Art> <Ziel>: test.yml von Hand starten, Lauf-ID ausgeben
  local art=$1 ziel=$2 ref flags id z
  case $art in
    (voll) ref=${ziel%@*} flags=(-f ziel=alle) ;;
    (windows) ref=$ziel flags=(-f ziel=windows) ;;
    (flacker|flackermw) ref=main z=linux-release; [[ $art == flackermw ]] && z=mac-windows
      flags=(-f ziel=$z -f "only=$(python3 -I -c 'import re,sys;print(re.escape(re.split(r",| \(", sys.argv[1])[0][:80]))' "$ziel")") ;;
  esac
  # voll auch auf main (Inhalt 1 des Termins), Windows nur auf Prüfzweigen
  if [[ $art == windows && $ziel != pruef/* ]] || [[ $art == voll && $ref != (pruef/*|main) ]]; then print -r -- "kein Prüfzweig: $ziel"; return 1; fi
  if [[ $art == (voll|windows) ]] && ! linux_gruen $ref; then print -r -- "Linux auf $ref nicht grün"; return 1; fi
  gh workflow run test.yml -R $GH --ref $ref $flags 2>&1 || return 1
  sleep ${HALO_SA_PAUSE:-6}   # gh workflow run gibt keine Lauf-ID aus: kurz warten, dann den neuesten Lauf von Hand nehmen
  id=$(gh run list -R $GH -w test.yml -b $ref -e workflow_dispatch -L 1 --json databaseId --jq '.[0].databaseId' 2>/dev/null)
  print -r -- ${id:--}
}

AUSWAHL_ERR=$(mktemp -t sparmodus-auswahl) || AUSWAHL_ERR=/dev/null
for i in {1..6}; do
  aus=$(waehlen 2>$AUSWAHL_ERR); rc=$?
  if (( rc != 0 )) || [[ -z $aus ]]; then
    # Absturz der Python-Auswahl: nicht still abbrechen, sondern Protokoll, Bericht und Meldung an neon (nie iPhone)
    err=$(tail -1 $AUSWAHL_ERR 2>/dev/null)
    slog "Fehler Auswahl (python3, Exitcode $rc): ${err:-keine Ausgabe}"; md "Fehler: Auswahl (python3, Exitcode $rc) – ${err[1,200]:-keine Ausgabe}"
    an_neon_gebuendelt "Auswahl abgestürzt (python3, Exitcode $rc): ${err[1,200]:-keine Ausgabe} – nichts gestartet"
    break
  fi
  w=("${(@ps:\t:)aus}")
  if [[ $w[1] == nichts ]]; then slog "nichts (mehr) machbar: ${w[2]}"; (( i == 1 )) && md "nichts machbar: ${w[2][1,300]}"; break; fi
  art=$w[1] ziel=$w[2] est=$w[3] nurtr=$w[4] text=$w[5]
  if [[ $MODUS == trocken || $nurtr == 1 ]]; then
    zeile $art $ziel $est trocken - "$text"
    md "würde: $text${${nurtr:#0}:+ – in diesem Bau nur Trockenlauf}"
    slog "Start (trocken) $art $ziel: würde $text"
    continue
  fi
  case $art in
    (voll|windows|flacker|flackermw)
      if out=$(starten $art $ziel); then
        zl=(${(f)out}); id=$zl[-1]
        zeile $art $ziel $est gestartet $id "$text"
        (( est > 0 )) && print -r -- "$art $ziel seit $HM bis $(date -r $(( JETZT + est * 60 )) +%H:%M) lauf $id" > $LAUFEND
        md "gestartet: $text, Lauf $id"; slog "Start $art $ziel (Lauf $id)"
      else
        zeile $art $ziel 0 fehler - "${out//$'\n'/ }"
        md "Fehler: $text – ${out//$'\n'/ }"; slog "Fehler $art $ziel: ${out//$'\n'/ }"
        [[ $out == (Linux\ auf*|kein\ Prüfzweig*) ]] || an_neon_gebuendelt "$art $ziel nicht gestartet: ${out//$'\n'/ }"
      fi ;;
    (rundgang|basis)
      # Rundgang D1 im Hintergrund (ca. $est Min.); Zeitgrenze: geschätztes Ende plus die Hälfte, höchstens 21:00 bzw. Sperre
      d1=$N/rundgang-$TAG-${ziel#main@} d1sha=$MAIN_SHA d1art=rundgang
      if [[ $art == basis ]]; then
        d1=$N/vergleich-${${ziel%@*}#v} d1sha=$RELEASE_SHA d1art=basis
        if [[ -e $d1 ]]; then   # abgebrochene Aufnahme: beiseite legen, nie hinein (Bedingung 3)
          mv $d1 $d1-abgebrochen-${HM/:/} && md "abgebrochene Vergleichsbilder beiseite gelegt: ${d1/#$HOME/~}-abgebrochen-${HM/:/}/"
        fi
      fi
      hart=$(( JETZT + est * 90 )) e21=$(date -j -f '%F %H:%M:%S' "$TAG 21:00:00" +%s) fende=${${(s: :)FREI}[3]}
      (( hart > e21 )) && hart=$e21; [[ $fende == <-> ]] && (( hart > fende )) && hart=$fende
      zeile $art $ziel $est gestartet d1 "$text"
      print -r -- "$art $ziel seit $HM bis $(date -r $(( JETZT + est * 60 )) +%H:%M) lauf d1" > $LAUFEND
      md "gestartet: $text, spätestens bis $(date -r $hart +%H:%M)"; slog "Start $art $ziel (D1, bis $(date -r $hart +%H:%M))"
      if [[ -n $HALO_SA_D1_VORDERGRUND ]]; then
        D1_ART=$d1art HALO_NACHT_DIR=$N LOG=$LOG zsh $HIER/rundgang-d1.zsh $d1 $d1sha $hart $REPO >/dev/null 2>&1
      else
        D1_ART=$d1art HALO_NACHT_DIR=$N LOG=$LOG nohup zsh $HIER/rundgang-d1.zsh $d1 $d1sha $hart $REPO >/dev/null 2>&1 &!
      fi ;;
    (zweige)
      if git -C $REPO fetch -q --prune origin 2>>$LOG && git -C $REPO for-each-ref --no-merged origin/main \
           --format='%(refname:short)	%(committerdate:short)' refs/remotes/origin > $N/$TAG-zweige.txt 2>>$LOG; then
        zeile zweige - 0 liste - "$(grep -c . $N/$TAG-zweige.txt) Zweige"
        md "Liste: $(grep -c . $N/$TAG-zweige.txt) ungemergte Zweige → ~/halo-nacht/$TAG-zweige.txt"; slog "Start zweige (Liste)"
      else zeile zweige - 0 fehler - "git fetch/for-each-ref"; md "Fehler: Zweig-Liste"; slog "Fehler zweige: git fetch/for-each-ref"
        an_neon_gebuendelt "Zweig-Liste gescheitert (git fetch/for-each-ref), Einzelheiten im Protokoll"; fi ;;
    (aufraeumen)
      if zsh $REPO/tests/aufraeumen.sh --trocken $REPO > $N/$TAG-aufraeumen-liste.txt 2>&1; then
        zeile aufraeumen - 0 liste - "aufraeumen.sh --trocken"
        md "Liste: Aufräumen (nur Liste, nichts gelöscht) → ~/halo-nacht/$TAG-aufraeumen-liste.txt"; slog "Start aufraeumen (Liste)"
      else zeile aufraeumen - 0 fehler - "aufraeumen.sh --trocken"; md "Fehler: Aufräum-Liste"; slog "Fehler aufraeumen: aufraeumen.sh --trocken"
        an_neon_gebuendelt "Aufräum-Liste gescheitert (aufraeumen.sh --trocken), Ausgabe in ~/halo-nacht/$TAG-aufraeumen-liste.txt"; fi ;;
  esac
done
[[ $AUSWAHL_ERR != /dev/null ]] && rm -f $AUSWAHL_ERR
# Ergebnisse gesammelt in einer Datei (Termin „Sparmodus-Arbeit in den Lücken“): ~/halo-nacht/<datum>-sparmodus-ergebnisse.md
ERGS=$HIER/sparmodus-ergebnisse.zsh; [[ -r $ERGS ]] || ERGS=$REPO/tests/sparmodus-ergebnisse.zsh
HALO_NACHT_DIR=$N zsh $ERGS $TAG >/dev/null 2>>$LOG || slog "Ergebnisdatei nicht geschrieben (sparmodus-ergebnisse.zsh)"
exit 0
