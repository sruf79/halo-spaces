#!/usr/bin/env python3
"""Neue und geänderte Prüfungen eines Stands vor dem Push auf allen Systemen laufen lassen (Plan Prüfzeit Nr. 9).

Ermittelt aus dem Diff von tests/halo_test.py (Basis bis Ziel), welche Prüfungen neu sind oder sich geändert haben, und
gibt den Ausdruck für --only und die Läufe für Mac, Windows-VM, Linux und ESR aus. Eine Prüfung gilt als geändert, wenn
sich eine Zeile in ihrem Abschnitt geändert hat (vom Ende der vorigen Prüfung bis zum Ende ihres check(…)-Aufrufs, also
mit Vorbereitung und Prüffunktion) oder wenn sie eine geänderte Hilfe (Funktion außerhalb der Prüfabschnitte) beim Namen
nennt. Ist PRELUDE (die Hilfen aller Prüfungen in Thunderbird) geändert, sind alle betroffen: dann der volle Lauf.
Betrifft eine geänderte Prüfung Farbe, Schatten, Licht oder Kanten, gehören Mac und Windows auch dunkel dazu (Bedingung
des designers 4.12.2026).

  python3 tests/geaenderte_pruefungen.py [--basis origin/main] [--ziel HEAD|arbeitskopie] [--ref <zweig>]
  python3 tests/geaenderte_pruefungen.py --regex      nur den Ausdruck für --only (leer: nichts zu prüfen)
  python3 tests/geaenderte_pruefungen.py --json       Ergebnis als JSON (für tests/gezielte_runde.py), mit „fremd“: geänderte
                                                      Zeilen außerhalb jedes Prüfabschnitts (Hilfen, PRELUDE, Kopf)

Startet selbst nichts: Testläufe auf neon nur, solange keine CI läuft (AGENTS.md, „Gemeinsame Sperren“).
Exitcode 0: ausgegeben, 2: Fehler (Basis unbekannt, Quelltext nicht lesbar).
"""
import argparse
import ast
import json
import os
import re
import subprocess
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATEI = "tests/halo_test.py"
# Farbe, Schatten, Licht, Kante (Bedingung des designers): im Zweifel betroffen
FARBE = re.compile(r"farb|colou?r|rgba?\(|hsla?\(|#[0-9a-f]{6}\b|schatten|shadow|licht|schein|glow|glanz|kante|rand\b|ränder|"
                   r"border|outline|hintergrund|background|dunkel|dark|tönung|tint|accent|filter|opacity|deckkraft", re.I)


def _konstanten(baum):
    konst = {}
    for n in ast.walk(baum):
        if isinstance(n, ast.Assign) and len(n.targets) == 1 and isinstance(n.targets[0], ast.Name) \
                and isinstance(n.value, ast.Constant) and isinstance(n.value.value, str):
            konst[n.targets[0].id] = n.value.value
    return konst


def _name(x, konst):
    """(Anzeige, Ausdruck für --only) des ersten Arguments von check(); f-Strings: feste Teile, dazwischen .*"""
    if isinstance(x, ast.Constant) and isinstance(x.value, str):
        return x.value, re.escape(x.value)
    if isinstance(x, ast.Name) and x.id in konst:
        return konst[x.id], re.escape(konst[x.id])
    if isinstance(x, ast.JoinedStr):
        teile = [v.value if isinstance(v, ast.Constant) else None for v in x.values]
        anzeige = "".join(t if t is not None else "…" for t in teile)
        ausdruck = "".join(re.escape(t) if t is not None else ".*" for t in teile)
        return anzeige, ausdruck
    return None, None


def pruefungen(quelle):
    """Alle check(…)-Aufrufe: [{name, ausdruck, von, bis, text, funktion}] – Abschnitt von..bis (Zeilen, 1-basiert) vom
    Ende der vorigen Prüfung derselben Funktion (bzw. ihrem Anfang) bis zum Ende des Aufrufs. Dazu die übrigen Funktionen
    der obersten Ebene als Hilfen: {name: (von, bis)}; PRELUDE: (von, bis)."""
    baum = ast.parse(quelle)
    konst = _konstanten(baum)
    zeilen = quelle.splitlines()
    liste, hilfen, prelude = [], {}, None
    for oben in baum.body:
        if isinstance(oben, ast.Assign) and any(isinstance(t, ast.Name) and t.id == "PRELUDE" for t in oben.targets):
            prelude = (oben.lineno, oben.end_lineno)
        if not isinstance(oben, (ast.FunctionDef, ast.AsyncFunctionDef)):
            continue
        aufrufe = sorted((n for n in ast.walk(oben) if isinstance(n, ast.Call) and isinstance(n.func, ast.Name)
                          and n.func.id == "check" and len(n.args) >= 3), key=lambda n: n.lineno)
        if not aufrufe:
            hilfen[oben.name] = (oben.lineno, oben.end_lineno)
            continue
        von = oben.lineno
        for n in aufrufe:
            anzeige, ausdruck = _name(n.args[0], konst)
            liste.append({"name": anzeige, "ausdruck": ausdruck, "von": von, "bis": n.end_lineno,
                          "text": "\n".join(zeilen[von - 1:n.end_lineno]), "funktion": oben.name})
            von = n.end_lineno + 1
    return liste, hilfen, prelude


def geaenderte_zeilen(diff):
    """Zeilen (neue Seite, 1-basiert) aus einem Diff mit -U0; reine Löschungen zählen an der Zeile danach."""
    zeilen = set()
    for m in re.finditer(r"^@@ -\d+(?:,\d+)? \+(\d+)(?:,(\d+))? @@", diff, re.M):
        start, zahl = int(m.group(1)), int(m.group(2) or 1)
        zeilen.update(range(start, start + zahl) if zahl else (start, start + 1))
    return zeilen


def betroffen(neu_quelle, alt_quelle, zeilen):
    """Ergebnis für den Diff: {neu, geaendert, entfernt (Namen), hilfen (geänderte Hilfen), prelude (bool), liste
    (betroffene Prüfungen aus neu_quelle in Reihenfolge)}. alt_quelle None: alle gelten als neu."""
    liste, hilfen, prelude = pruefungen(neu_quelle)
    alt = {p["name"] for p in pruefungen(alt_quelle)[0]} if alt_quelle is not None else set()
    geaenderte_hilfen = sorted(h for h, (a, b) in hilfen.items() if any(a <= z <= b for z in zeilen))
    prelude_geaendert = bool(prelude and any(prelude[0] <= z <= prelude[1] for z in zeilen))
    nennt = re.compile(r"\b(" + "|".join(map(re.escape, geaenderte_hilfen)) + r")\b") if geaenderte_hilfen else None
    treffer = []
    for p in liste:
        if any(p["von"] <= z <= p["bis"] for z in zeilen) or (nennt and nennt.search(p["text"])) or p["name"] not in alt:
            treffer.append(p)
    namen = {p["name"] for p in liste}
    # PRELUDE oder check() selbst geändert: jede Prüfung betroffen, nur der volle Lauf hilft
    voll = prelude_geaendert or "check" in geaenderte_hilfen
    fremd = sorted(z for z in zeilen if not any(p["von"] <= z <= p["bis"] for p in liste))
    return {"voll": voll, "fremd": fremd, "neu": [p["name"] for p in treffer if p["name"] not in alt],
            "geaendert": [p["name"] for p in treffer if p["name"] in alt],
            "entfernt": sorted(alt - namen), "hilfen": geaenderte_hilfen, "prelude": prelude_geaendert, "liste": treffer}


def only_ausdruck(liste):
    """Ausdruck für --only (re.search, ohne Groß-/Kleinschreibung) aus den betroffenen Prüfungen, ohne Doppelte."""
    teile = []
    for p in liste:
        a = (p["ausdruck"] or "").replace("\\ ", " ")  # (re.escape maskiert Leerzeichen, nötig ist es nicht)
        if a and a not in teile:
            teile.append(a)
    return "|".join(teile)


def dunkel_noetig(liste):
    """Gründe für den Lauf auch dunkel: Prüfungen, deren Name oder Abschnitt Farbe, Schatten, Licht oder Kante nennt."""
    return [p["name"] for p in liste if FARBE.search(p["name"] or "") or FARBE.search(p["text"])]


def _git(*a):
    return subprocess.run(["git", "-C", ROOT, *a], capture_output=True, text=True)


def main():
    ap = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    ap.add_argument("--basis", default="origin/main", help="Vergleichsstand (Standard origin/main)")
    ap.add_argument("--ziel", default="HEAD", help="Stand (Standard HEAD; „arbeitskopie“: ungespeicherte Änderungen mit)")
    ap.add_argument("--ref", help="Zweig für den gezielten GitHub-Lauf (Standard: aktueller Zweig)")
    ap.add_argument("--regex", action="store_true", help="nur den Ausdruck für --only ausgeben")
    ap.add_argument("--json", action="store_true", help="Ergebnis als JSON (Namen, Ausdrücke, fremde Zeilen, dunkel)")
    args = ap.parse_args()
    if _git("cat-file", "-e", f"{args.basis}^{{commit}}").returncode:
        print(f"Basis unbekannt: {args.basis}", file=sys.stderr)
        return 2
    if args.ziel == "arbeitskopie":
        neu = open(os.path.join(ROOT, DATEI), encoding="utf-8").read()
        diff = _git("diff", "-U0", args.basis, "--", DATEI).stdout
        produkt = _git("diff", "--name-only", args.basis, "--", "chrome", "extension").stdout.split()
    else:
        neu = _git("show", f"{args.ziel}:{DATEI}").stdout
        diff = _git("diff", "-U0", args.basis, args.ziel, "--", DATEI).stdout
        produkt = _git("diff", "--name-only", args.basis, args.ziel, "--", "chrome", "extension").stdout.split()
    alt_lauf = _git("show", f"{args.basis}:{DATEI}")
    if not neu:
        print(f"{DATEI} in {args.ziel} nicht lesbar", file=sys.stderr)
        return 2
    erg = betroffen(neu, alt_lauf.stdout if alt_lauf.returncode == 0 else None, geaenderte_zeilen(diff))
    ausdruck = "" if erg["voll"] else only_ausdruck(erg["liste"])
    if args.regex:
        print(ausdruck)
        return 0
    if args.json:
        print(json.dumps({**{k: v for k, v in erg.items() if k != "liste"},
                          "pruefungen": [{"name": p["name"], "ausdruck": p["ausdruck"]} for p in erg["liste"]],
                          "dunkel": dunkel_noetig(erg["liste"]), "produkt": produkt, "ausdruck_only": ausdruck},
                         ensure_ascii=False))
        return 0
    dunkel = dunkel_noetig(erg["liste"])
    ref = args.ref or _git("rev-parse", "--abbrev-ref", "HEAD").stdout.strip()
    print(f"Prüfungen {args.basis}..{args.ziel}: {len(erg['neu'])} neu, {len(erg['geaendert'])} geändert, {len(erg['entfernt'])} entfernt")
    if erg["voll"]:
        print("PRELUDE oder check() geändert: alle Prüfungen betroffen – voller Lauf statt Auswahl (Mac hell und dunkel, "
              "Windows-VM, CI)" + (f"; geänderte Hilfen: {', '.join(erg['hilfen'])}" if erg["hilfen"] else ""))
        return 0
    for art in ("neu", "geaendert", "entfernt"):
        for n in erg[art]:
            print(f"  {'geändert' if art == 'geaendert' else art:<9} {n}")
    if erg["hilfen"]:
        print("Geänderte Hilfen (Prüfungen, die sie nennen, sind oben dabei): " + ", ".join(erg["hilfen"]))
    if produkt:
        print(f"Produkt geändert ({len(produkt)} Dateien unter chrome/, extension/): die Auswahl deckt nur die geänderten "
              "Prüfungen ab, nicht die Wirkung aufs Produkt (dafür die CI)")
    if not ausdruck:
        print("Keine neue oder geänderte Prüfung – nichts vorab zu prüfen")
        return 0
    if dunkel:
        print(f"Auch dunkel (Farbe, Schatten, Licht oder Kante): {len(dunkel)} Prüfung(en), z. B. „{dunkel[0][:80]}“")
    q = "'" + ausdruck.replace("'", "'\\''") + "'"
    print("Vor dem Push je eine OK-Zeile von Mac, Windows, Linux und ESR (Testläufe auf neon nur ohne laufende CI):")
    print(f"  python3 tests/halo_test.py --port 2850 --only {q}")
    if dunkel:
        print(f"  python3 tests/halo_test.py --port 2850 --dark --only {q}")
    print(f"  python3 tests/halo_test.py --vm --port 2851 --only {q}")
    if dunkel:
        print(f"  python3 tests/halo_test.py --vm --port 2851 --dark --only {q}")
    print(f"  gh workflow run test.yml -R sruf79/halo-spaces --ref {ref} -f only={q} -f ziel=linux   "
          "(Linux Release, Beta und ESR auf GitHub, belegt neon nicht; Zweig vorher pushen)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
