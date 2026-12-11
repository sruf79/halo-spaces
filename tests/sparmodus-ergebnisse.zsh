#!/bin/zsh
# Ergebnisse der Sparmodus-Arbeit gesammelt in einer Datei (Termin „Sparmodus-Arbeit in den Lücken“, ERGÄNZUNG director
# 8.12.2026: „Ergebnisse gesammelt in einer Datei unter ~/halo-nacht (Bild vorher und nachher je Abweichung) und als kurze
# Liste im Morgenbrief; KEINE automatischen Board-Einträge, der director entscheidet morgens“). Ohne Claude, ohne Netz.
#   sparmodus-ergebnisse.zsh [<JJJJ-MM-TT>]   → ~/halo-nacht/<Tag>-sparmodus-ergebnisse.md (jedes Mal neu geschrieben)
# Quellen: <Tag>-sparmodus-arbeit.tsv (gestartete Läufe und ihre Ergebnisse, Listen), VERGLEICH.md der Rundgänge
# rundgang-<Tag>-<Commit>/ (Abweichungen mit Bild vorher, nachher, markiert), sparmodus-messung.tsv (Verlauf der Messwerte,
# sobald die Messung gebaut ist). Abschnitt „## Kurz“ (höchstens 5 Zeilen) liest der Morgenbrief.
# Aufgerufen von tests/sparmodus-arbeit.zsh und tests/rundgang-d1.zsh am Ende. Zum Proben: HALO_NACHT_DIR, HALO_JETZT.
emulate -L zsh
export TZ=Europe/Vienna
N=${HALO_NACHT_DIR:-$HOME/halo-nacht}
TAG=${1:-${HALO_JETZT[1,10]}}; [[ -n $TAG ]] || TAG=$(date +%F)
[[ $TAG == <1900-2999>-<01-12>-<01-31> ]] || { print -u2 "Aufruf: ${0:t} [<JJJJ-MM-TT>]"; exit 2 }
[[ -e $N/$TAG-sparmodus-arbeit.tsv ]] || exit 0
python3 -X utf8 -I - $N $TAG <<'EOF'
import glob, os, re, sys
n, tag = sys.argv[1:]
def lies(p):
    try: return open(p, encoding="utf-8", errors="replace").read().splitlines()
    except OSError: return []
rows = [z.split("\t") for z in lies(os.path.join(n, tag + "-sparmodus-arbeit.tsv"))]
rows = [r for r in rows if len(r) >= 7]
erg = {r[2]: r[4] for r in rows if r[1] == "ergebnis"}
ART = {"voll": "voller Lauf", "windows": "Windows-Lauf", "flacker": "Flacker Linux", "flackermw": "Flacker Mac/Windows"}
laeufe, rot = [], []
for r in rows:
    if r[1] in ART and r[4] == "gestartet" and r[5].isdigit():
        e = erg.get(r[5], "läuft noch")
        laeufe.append("- %s %s %s: %s (https://github.com/sruf79/halo-spaces/actions/runs/%s)" % (r[0], ART[r[1]], r[2][:100], e, r[5]))
        if e not in ("success", "skipped", "cancelled", "läuft noch"): rot.append("%s %s rot (%s)" % (ART[r[1]], r[2][:60], e))
    elif r[1] in ART and r[4] == "fehler":
        laeufe.append("- %s %s %s: nicht gestartet (%s)" % (r[0], ART[r[1]], r[2][:100], r[6][:120]))
aufn = ["- %s %s: %s" % (r[0], "Vergleichsbilder" if r[2] == "basis" else "Rundgang D1", r[6][:300])
        for r in rows if r[1] == "ergebnis" and r[2] in ("d1", "basis")]
listen = ["- %s %s: %s" % (r[0], r[1], r[6][:120]) for r in rows if r[1] in ("zweige", "aufraeumen") and r[4] == "liste"]
# Bildvergleich: Abschnitte „Abweichungen“ und „Seit Release geändert“ aus VERGLEICH.md der Rundgänge dieses Tages
bild, abw_n = [], 0
for d in sorted(glob.glob(os.path.join(n, "rundgang-%s-*" % tag))):
    v = lies(os.path.join(d, "VERGLEICH.md"))
    if not v: continue
    bild.append("### %s" % os.path.basename(d)); bild.append("")
    bild += [z for z in v if z.startswith(("Vergleichsbilder:", "Ergebnis:"))] + [""]
    teil = None
    for z in v:
        if z.startswith("## "): teil = z[3:].strip(); continue
        if teil in ("Abweichungen", "Seit Release geändert") and z.startswith("- ") and z != "- keine":
            bild.append("- %s: %s" % (teil, z[2:]))
            if teil == "Abweichungen": abw_n += 1
    bild.append("")
mess = lies(os.path.join(n, "sparmodus-messung.tsv"))
L = ["# Sparmodus-Arbeit %s: Ergebnisse" % tag, "",
     "Ohne Claude gesammelt (tests/sparmodus-ergebnisse.zsh). Keine automatischen Board-Einträge; der director entscheidet morgens.", "",
     "## Kurz", ""]
kurz = rot[:3]
if abw_n: kurz.append("Bildvergleich: %d Abweichung%s seit dem letzten Release (Bilder vorher und nachher unten)" % (abw_n, "en" if abw_n != 1 else ""))
fertig = [r for r in rows if r[1] in ART and r[4] == "gestartet" and erg.get(r[5]) == "success"]
if fertig: kurz.append("%d Prüflauf%s grün" % (len(fertig), "e" if len(fertig) != 1 else ""))
L += ["- " + k for k in kurz[:5]] or ["- nichts Auffälliges"]
L += ["", "## Prüfläufe (CI)", ""] + (laeufe or ["- keine"])
L += ["", "## Aufnahmen (Rundgang D1, Vergleichsbilder)", ""] + (aufn or ["- keine"])
L += ["", "## Bildvergleich mit dem letzten Release", ""] + (bild or ["- kein Vergleich an diesem Tag"])
L += ["## Messwerte (Verlauf)", ""] + (["- " + z.replace("\t", " | ") for z in mess[-20:]] if mess else
      ["- noch keine: Ladezeit je Kachel und Mail-Öffnen sowie Bilder mit alten Symbolen sind in diesem Bau nur Trockenlauf"])
L += ["", "## Listen", ""] + (listen or ["- keine"])
open(os.path.join(n, tag + "-sparmodus-ergebnisse.md"), "w", encoding="utf-8").write("\n".join(L).rstrip() + "\n")
EOF
