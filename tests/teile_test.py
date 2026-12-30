#!/usr/bin/env python3
"""Test für die Aufteilung von halo_test.py (--teil k/n, check(…, nach=…), --teile-pruefen) ohne Thunderbird.

Prüft die Zuordnung über Anker, die Fehlermeldung bei unbekanntem Anker, --teile-pruefen mit Ankern und statisch im
Quelltext: jeder Anker nach=… ist der Name einer Prüfung, die vier Teile der CI (test.yml, Plan Prüfzeit Nr. 7) bleiben
bei ±10 %.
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


N = 4  # Zahl der Teile je Kanal in der CI (test.yml)
# zwei Namen in verschiedenen Teilen suchen, damit der Anker wirklich etwas verschiebt
namen = [f"Probe {i}" for i in range(40)]
a = next(x for x in namen if ht.teil_von(x, N) == 1)
b = next(x for x in namen if ht.teil_von(x, N) == 2)
aufrufe = [(a, None), (b, a), ("Stufe zwei", b)]
lauefe = [lauf((k, N), aufrufe) for k in range(1, N + 1)]
g1, o1, r1, k1 = lauefe[0]
check("Anker: abhängige Prüfung läuft im Teil ihres Ankers (auch über zwei Stufen)",
      g1 == [a, b, "Stufe zwei"] and o1 == [] and all(g == [] and o == [a, b, "Stufe zwei"] for g, o, _, _ in lauefe[1:]),
      str([(g, o) for g, o, _, _ in lauefe]))
check("Anker: Liste der Anker für --teile-pruefen", k1 == {b: a, "Stufe zwei": a}, str(k1))
_, _, r3, _ = lauf((1, N), [("Ohne Anker davor", "Gibt es nicht")])
check("Anker: unbekannter Anker ist ein FEHLER, keine stille Zuordnung", len(r3) == 1 and r3[0][1] is False, str(r3))
_, _, r4, _ = lauf(None, [("Voller Lauf", "Gibt es nicht")])
check("Anker: ohne --teil läuft die Prüfung normal", len(r4) == 1 and r4[0][1] is True, str(r4))
ht.TEIL = None


def teile(daten):
    with tempfile.TemporaryDirectory() as t:
        for k, d in daten.items():
            os.makedirs(os.path.join(t, f"test-release-{k}"))
            with open(os.path.join(t, f"test-release-{k}", f"teil-{k}-von-{N}.json"), "w", encoding="utf-8") as f:
                json.dump(d, f, ensure_ascii=False)
        return ht.teile_pruefen(t)


gut = {k: {"teil": k, "n": N, "gelaufen": g1 if k == 1 else [], "andere": [] if k == 1 else g1, "anker": k1} for k in range(1, N + 1)}
z, ok = teile(gut)
check("--teile-pruefen: Prüfungen im Teil ihres Ankers sind richtig", ok, " ".join(z))
ohne = {k: {**v, "anker": {}} for k, v in gut.items()}
z, ok = teile(ohne)
check("--teile-pruefen: ohne Ankerliste gilt die Prüfung als im falschen Teil", not ok and "falschen Teil" in z[0], " ".join(z))
z, ok = teile({k: v for k, v in gut.items() if k != N})
check("--teile-pruefen: fehlt ein Teil, ist das ein FEHLER", not ok, " ".join(z))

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
# Zur Laufzeit kennt check() nur Anker, die schon aufgerufen sind (TEIL_SCHLUESSEL); ein späterer Anker ließ die Prüfung
# in jedem Teil laufen (CI-Job teile: „in mehreren Teilen“). Statisch: der Anker steht weiter oben im Quelltext.
# Reihenfolge der Ausführung: Prüfungen in verschiedenen Funktionen (run_checks, server_checks, …) laufen in der
# Reihenfolge, in der diese aufgerufen werden, nicht in der Reihenfolge im Quelltext. Position einer Zeile = Kette der
# Aufrufzeilen bis zur äußersten Funktion, dann die Zeile selbst (lexikografisch vergleichbar).
oben = {n.name: n for n in baum.body if isinstance(n, ast.FunctionDef)}
def_von = {}  # Zeile → äußerste Funktion, in der sie steht
for f in oben.values():
    for ln in range(f.lineno, f.end_lineno + 1):
        def_von[ln] = f.name
gerufen = {}  # Funktion → erste Zeile, in der eine andere äußerste Funktion sie aufruft
for n in ast.walk(baum):
    if isinstance(n, ast.Call) and isinstance(n.func, ast.Name) and n.func.id in oben \
            and def_von.get(n.lineno) not in (None, n.func.id):
        gerufen[n.func.id] = min(n.lineno, gerufen.get(n.func.id, n.lineno))


def position(ln, tiefe=0):
    f = def_von.get(ln)
    if f is None or f not in gerufen or tiefe > 20:
        return (ln,)
    return position(gerufen[f], tiefe + 1) + (ln,)


erste = {}  # Name → früheste Position (ein Name kann mehrfach vorkommen, z. B. in Zweigen je Plattform)
for ln, nm, _ in aufrufe:
    if nm:
        erste[nm] = min(position(ln), erste.get(nm, position(ln)))
spaet = [f"Zeile {ln}: Anker {wert(nach)!r} läuft erst danach (Zeile {erste[wert(nach)][-1]})" for ln, nm, nach in aufrufe
         if nach is not None and wert(nach) in erste and erste[wert(nach)] > position(ln)]
check("Quelltext: jeder Anker nach=… steht vor seiner Prüfung (sonst läuft sie in jedem Teil)", not spaet, "; ".join(spaet))


def schluessel(nm, nach):
    seen = 0
    while nach is not None and seen < 10:
        ziel = wert(nach)
        nm, nach = ziel, next((x[2] for x in aufrufe if x[1] == ziel), None)
        seen += 1
    return nm


je = {k: 0 for k in range(1, N + 1)}
for ln, nm, nach in aufrufe:
    if nm:
        je[ht.teil_von(schluessel(nm, nach), N)] += 1
gesamt = sum(je.values())
check(f"Quelltext: {N} Teile mit Ankern je bei ±10 % (ohne die f-String-Namen)",
      all(abs(x - gesamt / N) <= 0.1 * gesamt / N for x in je.values()), f"{je} von {gesamt}, {unbekannt} f-Strings")
# Eine Prüfung, die nur aufgerufen wird, wenn eine frühere Prüfung etwas gemessen hat (if … mw.get("res"): check(…)), muss
# denselben Teil wie jene haben (nach=…): sonst ruft sie der Teil der früheren Prüfung auf (zählt als „andere“), im Teil
# ihres eigenen Namens fehlt die Messung und sie läuft nirgends (CI 52773344518, „Jede Prüfung genau einmal“).
# Bedingungen nur aus Plattform und Umgebung (sys, os) sind in jedem Teil gleich und brauchen keinen Anker.
zustand = []


def bedingt(knoten, bedingungen):
    if isinstance(knoten, ast.If):
        for k in knoten.body + knoten.orelse:
            bedingt(k, bedingungen + [knoten.test])
        return
    if isinstance(knoten, ast.Expr) and isinstance(knoten.value, ast.Call) and isinstance(knoten.value.func, ast.Name) \
            and knoten.value.func.id == "check":
        kw = {k.arg for k in knoten.value.keywords}
        for b in bedingungen:
            namen = {x.id for x in ast.walk(b) if isinstance(x, ast.Name)}
            if namen - {"sys", "os", "True", "False", "None"} and "nach" not in kw and "immer" not in kw:
                zustand.append(f"Zeile {knoten.lineno}: {ast.unparse(b)[:70]}")
        return
    for k in ast.iter_child_nodes(knoten):
        bedingt(k, bedingungen)


bedingt(baum, [])
check("Quelltext: Prüfung, deren Aufruf vom Ergebnis einer früheren abhängt, hat nach=… (sonst läuft sie in keinem Teil)",
      not zustand, "; ".join(zustand))
print("Verteilung statisch:" + ", ".join(f"Teil {k} {x}" for k, x in je.items()) + f" ({unbekannt} Namen erst zur Laufzeit)")
sys.exit(1 if fehler else 0)
