#!/usr/bin/env python3
"""Test für die Aufteilung von halo_test.py (--teil k/n, check(…, nach=…), --teile-pruefen) ohne Thunderbird.

Prüft die Zuordnung über Anker, die Fehlermeldung bei unbekanntem Anker, --teile-pruefen mit Ankern und statisch im
Quelltext: jeder Anker nach=… ist der Name einer Prüfung, die Hälften bleiben bei ±10 %.
  python3 tests/teile_test.py      → eine Zeile OK/FEHLER je Prüfung, Exitcode 0 nur bei Erfolg
"""
import ast
import contextlib
import io
import json
import os
import sys
import tempfile

HIER = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HIER)
import halo_test as ht  # noqa: E402

fehler = 0


def check(name, ok, info=""):
    global fehler
    print(("OK      " if ok else "FEHLER  ") + name + ("" if ok else f" – {info}"))
    fehler += 0 if ok else 1


def lauf(teil, aufrufe):
    """check() von halo_test mit --teil teil für (Name, nach) – gibt (gelaufen, andere, Ergebnisse, Anker) zurück."""
    ht.TEIL, ht.ONLY, ht.CHECK_M = teil, None, None
    ht.TEIL_GELAUFEN.clear(); ht.TEIL_ANDERE.clear(); ht.TEIL_SCHLUESSEL.clear(); ht.TEIL_ANKER.clear()
    res = []
    with contextlib.redirect_stdout(io.StringIO()):  # Zeilen von ht.check() nicht mitschreiben (sonst stünde ein FEHLER da)
        for name, nach in aufrufe:
            ht.check(name, lambda: (True, ""), res, nach=nach)
    return list(ht.TEIL_GELAUFEN), list(ht.TEIL_ANDERE), res, dict(ht.TEIL_ANKER)


# zwei Namen in verschiedenen Hälften suchen, damit der Anker wirklich etwas verschiebt
namen = [f"Probe {i}" for i in range(40)]
a = next(x for x in namen if ht.teil_von(x, 2) == 1)
b = next(x for x in namen if ht.teil_von(x, 2) == 2)
aufrufe = [(a, None), (b, a), ("Stufe zwei", b)]
g1, o1, r1, k1 = lauf((1, 2), aufrufe)
g2, o2, r2, k2 = lauf((2, 2), aufrufe)
check("Anker: abhängige Prüfung läuft im Teil ihres Ankers (auch über zwei Stufen)",
      g1 == [a, b, "Stufe zwei"] and o1 == [] and g2 == [] and o2 == [a, b, "Stufe zwei"], f"{g1} {o1} {g2} {o2}")
check("Anker: Liste der Anker für --teile-pruefen", k1 == {b: a, "Stufe zwei": a}, str(k1))
_, _, r3, _ = lauf((1, 2), [("Ohne Anker davor", "Gibt es nicht")])
check("Anker: unbekannter Anker ist ein FEHLER, keine stille Zuordnung", len(r3) == 1 and r3[0][1] is False, str(r3))
_, _, r4, _ = lauf(None, [("Voller Lauf", "Gibt es nicht")])
check("Anker: ohne --teil läuft die Prüfung normal", len(r4) == 1 and r4[0][1] is True, str(r4))
ht.TEIL = None


def teile(daten):
    with tempfile.TemporaryDirectory() as t:
        for k, d in daten.items():
            os.makedirs(os.path.join(t, f"test-release-{k}"))
            with open(os.path.join(t, f"test-release-{k}", f"teil-{k}-von-2.json"), "w", encoding="utf-8") as f:
                json.dump(d, f, ensure_ascii=False)
        return ht.teile_pruefen(t)


gut = {1: {"teil": 1, "n": 2, "gelaufen": g1, "andere": [], "anker": k1}, 2: {"teil": 2, "n": 2, "gelaufen": [], "andere": g1, "anker": k1}}
z, ok = teile(gut)
check("--teile-pruefen: Prüfungen im Teil ihres Ankers sind richtig", ok, " ".join(z))
ohne = {k: {**v, "anker": {}} for k, v in gut.items()}
z, ok = teile(ohne)
check("--teile-pruefen: ohne Ankerliste gilt die Prüfung als im falschen Teil", not ok and "falschen Teil" in z[0], " ".join(z))

# statisch: alle check(…)-Aufrufe in halo_test.py
quelle = open(os.path.join(HIER, "halo_test.py"), encoding="utf-8").read()
baum = ast.parse(quelle)
konst = {}  # Variable → Zeichenkette (z. B. PRIMARY_NAME = ("…" "…"))
for n in ast.walk(baum):
    if isinstance(n, ast.Assign) and len(n.targets) == 1 and isinstance(n.targets[0], ast.Name) \
            and isinstance(n.value, ast.Constant) and isinstance(n.value.value, str):
        konst[n.targets[0].id] = n.value.value


def wert(x):
    if isinstance(x, ast.Constant) and isinstance(x.value, str):
        return x.value
    if isinstance(x, ast.Name):
        return konst.get(x.id)
    return None


aufrufe, unbekannt = [], 0
for n in ast.walk(baum):
    if isinstance(n, ast.Call) and isinstance(n.func, ast.Name) and n.func.id == "check" and len(n.args) >= 3:
        kw = {k.arg: k.value for k in n.keywords}
        if "immer" in kw:
            continue
        name = wert(n.args[0])
        if name is None:
            unbekannt += 1  # f-String: Name erst zur Laufzeit bekannt
        if "bekannt" in kw and isinstance(kw["bekannt"], ast.Constant) and kw["bekannt"].value and name:
            name = f"BEKANNTER FEHLER: {name}"
        aufrufe.append((n.lineno, name, kw.get("nach")))
zeile = {nm: ln for ln, nm, _ in aufrufe if nm}
falsch = []
for ln, nm, nach in aufrufe:
    if nach is None:
        continue
    ziel = wert(nach)
    if ziel is None or ziel not in zeile:
        falsch.append(f"Zeile {ln}: Anker {ziel!r} ist keine Prüfung")
check("Quelltext: jeder Anker nach=… ist der Name einer Prüfung", not falsch and any(x[2] is not None for x in aufrufe), "; ".join(falsch))


def schluessel(nm, nach):
    seen = 0
    while nach is not None and seen < 10:
        ziel = wert(nach)
        nm, nach = ziel, next((x[2] for x in aufrufe if x[1] == ziel), None)
        seen += 1
    return nm


je = {1: 0, 2: 0}
for ln, nm, nach in aufrufe:
    if nm:
        je[ht.teil_von(schluessel(nm, nach), 2)] += 1
gesamt = je[1] + je[2]
check("Quelltext: Hälften mit Ankern bei ±10 % (ohne die f-String-Namen)", abs(je[1] - gesamt / 2) <= 0.1 * gesamt / 2,
      f"{je} von {gesamt}, {unbekannt} f-Strings")
print(f"Verteilung statisch: Teil 1 {je[1]}, Teil 2 {je[2]} ({unbekannt} Namen erst zur Laufzeit)")
sys.exit(1 if fehler else 0)
