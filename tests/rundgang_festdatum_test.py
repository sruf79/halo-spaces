#!/usr/bin/env python3
"""Test ohne Thunderbird: Rundgang D1 legt Kalendertermine und Wochenansicht auf ein festes Datum (FESTDATUM).

Prüft per node, dass „anker()“ aus ui_tour.DATA_JS unabhängig vom Tagesdatum immer das feste Datum liefert (auch an
Monatsenden), und dass Rundgang und Testdaten es nutzen. Ohne die Änderung fällt der Test rot aus.
  python3 tests/rundgang_festdatum_test.py [Ordner mit tests/]   → eine Zeile OK/FEHLER je Prüfung
"""
import os
import re
import shutil
import subprocess
import sys

HIER = sys.argv[1] if len(sys.argv) > 1 else os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HIER)
fehler = 0


def check(name, ok, info=""):
    global fehler
    print(("OK      " if ok else "FEHLER  ") + name + ("" if ok else f" – {info}"))
    fehler += 0 if ok else 1


import ui_tour as ut  # noqa: E402
import rundgang_d1 as rd  # noqa: E402

fest = getattr(rd, "FESTDATUM", None)
check("Rundgang D1 hat ein festes Datum", bool(fest and re.fullmatch(r"\d{4}-\d\d-\d\d", fest)), fest)
check("Rundgang D1 stellt FESTDATUM jedem Skript voran", "FESTDATUM" in getattr(rd, "FEST_JS", ""), "FEST_JS fehlt")
check("Kalenderszene springt auf das feste Datum", "goToDay(anker())" in rd.GEHE["kalender"], rd.GEHE["kalender"][:80])
m = re.search(r"const anker = \(\) => \{.*?return t; \};", ut.DATA_JS, re.S)
check("Testdaten legen Termine am festen Datum an", bool(m) and "const at = (days, h, m = 0) => { const t = anker();" in ut.DATA_JS
      and "const day = days => { const t = anker();" in ut.DATA_JS)

if m and fest and shutil.which("node"):
    js = r"""
class DT { constructor(d) { this.d = d; }
  get year() { return this.d.getFullYear(); } set year(v) { this.d.setFullYear(v); }
  get month() { return this.d.getMonth(); } set month(v) { this.d.setMonth(v); }
  get day() { return this.d.getDate(); } set day(v) { this.d.setDate(v); } }
const FESTDATUM = process.argv[1];
for (const jetzt of ["2026-12-11T10:00:00", "2027-01-31T23:00:00", "2028-02-29T00:30:00", "2026-03-03T12:00:00"]) {
  const cal = { dtz: { now: () => new DT(new Date(jetzt)) } };
  %s
  const t = anker(); console.log(jetzt + " " + t.year + "-" + (t.month + 1) + "-" + t.day);
}""" % m.group(0)
    r = subprocess.run(["node", "-e", js, fest], capture_output=True, text=True)
    soll = "-".join(str(int(x)) for x in fest.split("-"))
    zeilen = r.stdout.strip().splitlines()
    check("anker() liefert an jedem Tagesdatum das feste Datum", len(zeilen) == 4 and all(z.split()[1] == soll for z in zeilen), r.stdout + r.stderr)
elif not shutil.which("node"):
    check("node vorhanden", False, "node fehlt")
sys.exit(1 if fehler else 0)
