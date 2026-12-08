#!/usr/bin/env python3
"""Test für den kurzen Dunkel-Lauf (Board „Dunkel-Lauf verkleinern“ Schritt 2): tests/dunkel-umfang.sh in einem
Wegwerf-Repo (aus, farben, voll je nach Farben und „[dunkel]“ im Push) und der Filter in release.sh, der einen CI-Lauf
mit nur den Farbprüfungen dunkel nicht als Beleg für dunkel zählt – je mit Gegenprobe."""
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile

HIER = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HIER)
CSS = ".a {\n  width: 10px;\n  color: red;\n}\n"


def git(*a, cwd):
    return subprocess.run(["git", *a], cwd=cwd, capture_output=True, text=True, check=True).stdout.strip()


def commit(d, css, nachricht):
    with open(os.path.join(d, "chrome", "x.css"), "w") as f:
        f.write(css)
    git("commit", "-qam", nachricht, cwd=d)
    return git("rev-parse", "HEAD", cwd=d)


def umfang(d, basis, vorher, ziel="HEAD"):
    r = subprocess.run(["bash", "tests/dunkel-umfang.sh", basis, vorher, ziel], cwd=d, capture_output=True, text=True)
    return r.stdout.strip().splitlines()[-1] if r.stdout.strip() else f"(nichts, Exit {r.returncode}: {r.stderr[-200:]})"


def faelle_umfang():
    with tempfile.TemporaryDirectory() as d:
        os.makedirs(os.path.join(d, "tests"))
        os.makedirs(os.path.join(d, "chrome"))
        for f in ("dunkel-umfang.sh", "farben-betroffen.sh", "farben_css.py"):
            shutil.copy(os.path.join(HIER, f), os.path.join(d, "tests", f))
        git("init", "-q", cwd=d)
        git("config", "user.email", "t@example.invalid", cwd=d)
        git("config", "user.name", "t", cwd=d)
        with open(os.path.join(d, "chrome", "x.css"), "w") as f:
            f.write(CSS)
        git("add", ".", cwd=d)
        git("commit", "-qm", "start", cwd=d)
        basis = git("rev-parse", "HEAD", cwd=d)
        mass = commit(d, CSS.replace("10px", "12px"), "nur Maß")
        farbe = commit(d, CSS.replace("10px", "12px").replace("red", "blue"), "Farbe")
        alt_dunkel = commit(d, CSS.replace("red", "green"), "Farbe [dunkel]")
        danach = commit(d, CSS.replace("red", "teal"), "Farbe danach")
        return [
            # (Name, ist, soll)
            ("nur Maß seit der Basis: aus", umfang(d, basis, basis, mass), "aus"),
            ("Gegenprobe Farbe seit der Basis: nicht aus", umfang(d, basis, basis, farbe), "farben"),
            ("Farbe ohne [dunkel] im Push: farben", umfang(d, basis, mass, farbe), "farben"),
            ("Farbe mit [dunkel] im Push: voll", umfang(d, basis, farbe, alt_dunkel), "voll"),
            ("[dunkel] nur in einem früheren Push: farben", umfang(d, basis, alt_dunkel, danach), "farben"),
            ("Gegenprobe derselbe Stand, Push samt [dunkel]-Commit: voll", umfang(d, basis, farbe, danach), "voll"),
            ("Vorgänger unbekannt (Nullen): nur der letzte Commit zählt", umfang(d, basis, "0" * 40, alt_dunkel), "voll"),
            ("Vorgänger unbekannt, letzter Commit ohne [dunkel]: farben", umfang(d, basis, "", danach), "farben"),
            ("Basis unbekannt: farben (nie aus)", umfang(d, "", alt_dunkel, danach), "farben"),
            ("Basis = Ziel: aus", umfang(d, danach, danach, danach), "aus"),
        ]


def faelle_release():
    """Filter aus release.sh (die jq-Zeile mit „Test dunkel (nur Farben)“) auf Musterläufe anwenden: true = zählt nicht."""
    text = open(os.path.join(ROOT, "release.sh"), encoding="utf-8").read()
    m = re.search(r"--jq '(any\(\.jobs\[\]; \.name == \"mac\" and any\(\.steps\[\]\?; \.name == \"Test dunkel \(nur Farben\)\".*?)' \| grep -q true; then",
                  text, re.S)
    if not m:
        return [("release.sh: Filter für „Test dunkel (nur Farben)“ gefunden", "fehlt", "da")]
    filt = m.group(1)

    def lauf(*schritte):
        return {"jobs": [{"name": "changes", "steps": []},
                         {"name": "mac", "conclusion": "success", "steps": [{"name": n, "conclusion": c} for n, c in schritte]}]}

    def zaehlt_nicht(daten):
        r = subprocess.run(["jq", filt], input=json.dumps(daten), capture_output=True, text=True)
        return r.stdout.strip() if r.returncode == 0 else f"(jq Exit {r.returncode}: {r.stderr[-200:]})"

    return [
        ("release.sh: nur Farbprüfungen dunkel zählt nicht",
         zaehlt_nicht(lauf(("Test hell", "success"), ("Test dunkel", "skipped"), ("Test dunkel (nur Farben)", "success"))), "true"),
        ("release.sh: Gegenprobe voller Dunkel-Lauf zählt",
         zaehlt_nicht(lauf(("Test hell", "success"), ("Test dunkel", "success"), ("Test dunkel (nur Farben)", "skipped"))), "false"),
        ("release.sh: dunkel ganz ausgelassen (keine Farben) bleibt wie bisher",
         zaehlt_nicht(lauf(("Test hell", "success"), ("Test dunkel", "skipped"), ("Test dunkel (nur Farben)", "skipped"))), "false"),
        ("release.sh: alter Lauf ohne den neuen Schritt bleibt wie bisher",
         zaehlt_nicht(lauf(("Test hell", "success"), ("Test dunkel", "success"))), "false"),
    ]


def main():
    faelle = faelle_umfang() + faelle_release()
    fehler = 0
    for name, ist, soll in faelle:
        ok = ist == soll
        fehler += not ok
        print(f"{'OK' if ok else 'FEHLER'}  {name}: {ist}" + ("" if ok else f" (erwartet {soll})"))
    print(f"{len(faelle) - fehler} von {len(faelle)} Fällen OK")
    sys.exit(1 if fehler else 0)


if __name__ == "__main__":
    main()
