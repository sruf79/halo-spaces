#!/usr/bin/env python3
"""Gezielte Reparaturrunde prüfen (Plan Prüfzeit Nr. 3; Fable 4.12.2026 im Auftrag des Maintainers, Bedingungen (a) bis
(d) vom designer; Regeltext docs/release.md „Gezielte Reparaturrunde“). Aufruf durch release.sh mit GEZIELT=<Vorstand>.

Prüft die Punkte 1, 2, 3, 6 und 7 des Abschnitts; Punkt 4 (lockert nichts, bestätigt von einem anderen Agenten) und
Punkt 5 (Beleg mit Messung oder Bild) stehen im Nachtbericht und prüft kein Skript.
  1  Vorstand: Vollrunde (Linux alle Teile und teile grün, mac und windows gelaufen), auf Mac und Windows genau die jetzt
     korrigierten Prüfungen rot, alle anderen grün
  2  nur tests/halo_test.py geändert (unter den Dateien, die Thunderbird betreffen, tests/ci-noetig.sh), dort nur die
     Abschnitte der zuvor roten Prüfungen (tests/geaenderte_pruefungen.py): PRELUDE und Hilfen unverändert, keine Prüfung
     neu oder entfernt, keine geänderte Zeile außerhalb eines Prüfabschnitts
  3  Paket bytegleich: gleicher Inhalt (Hash über Pfade und Inhalte der Dateien im .xpi; der Hash der Zip-Datei selbst
     hängt an den Zeitstempeln des Auscheckens) beim Bauen von Vorstand und Stand
  6  neuer Stand: Linux voll (alle Kanäle, alle Teile, Job teile, Job statisch) grün; ein Lauf von Hand ziel=mac-windows
     mit only grün, darin je zuvor rote Prüfung eine OK-Zeile Mac hell, Mac dunkel und Windows
  7  höchstens eine gezielte Runde je Release: Vorstand selbst keine gezielte Runde (mac lief dort voll), höchstens ein
     Commit „[gezielt]“ zwischen Vorstand und Stand

  python3 tests/gezielte_runde.py --vorstand <commit> [--repo sruf79/halo-spaces] [--branch main]
Ausgabe: je Punkt „OK  …“ bzw. „FEHLT  …“, am Ende Zeilen „test=…“ und „gezielt=…“ für die Marke.
Exitcode 0: alle Punkte belegt; 1: ein Punkt fehlt (Vollrunde wie bisher); 2: Aufruf- oder Lesefehler.
"""
import argparse
import hashlib
import json
import os
import re
import subprocess
import sys
import tempfile
import zipfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
# gleiche Liste wie tests/ci-noetig.sh und die paths in test.yml (Dateien, die Thunderbird direkt betreffen)
CI_NOETIG = re.compile(r"^(extension|chrome|icons)/|^build\.sh$|^tests/(halo_test\.py|perf\.js|update_test\.py|testserver\.py|"
                       r"adressen\.py|addon_lint\.py|teile_test\.py|logik/)")
LINUX = re.compile(r"^linux \([a-z]+, ([0-9]+)/([0-9]+)\)$")
ZEILE = re.compile(r"^([^\t]*)\t([^\t]*)\t\S+ (OK      |FEHLER  )(.*)$")


def git(*a, check=True):
    r = subprocess.run(["git", "-C", ROOT, *a], capture_output=True, text=True)
    if check and r.returncode:
        raise RuntimeError(f"git {' '.join(a)}: {r.stderr.strip()}")
    return r.stdout.strip()


def ist_vorfahr(a, b):
    return subprocess.run(["git", "-C", ROOT, "merge-base", "--is-ancestor", a, b], capture_output=True).returncode == 0


def tb_geaendert(von, bis):
    """Hat sich zwischen von und bis etwas geändert, was Thunderbird direkt betrifft? (wie tests/ci-noetig.sh)"""
    return [f for f in git("diff", "--name-only", von, bis).splitlines() if CI_NOETIG.search(f)]


# ---- reine Funktionen (tests/logik/gezielte-runde.test.mjs) ----

def zeilen_lesen(log):
    """Protokoll eines Jobs (gh run view --job … --log) → [(Schritt, „OK“|„FEHLER“, Text nach dem Kennwort)]"""
    aus = []
    for z in log.splitlines():
        m = ZEILE.match(z)
        if m:
            aus.append((m.group(2), m.group(3).strip(), m.group(4)))
    return aus


def passt(ausdruck, text):
    """Zeile (Text nach OK/FEHLER) gehört zur Prüfung mit diesem Ausdruck (aus geaenderte_pruefungen.py, f-Strings mit .*)"""
    return re.match(r"(?:BEKANNTER FEHLER: )?(?:" + ausdruck + r")(?: – |$)", text) is not None


def rot_gleich_korrigiert(fehler, pruefungen):
    """Punkt 1: jede FEHLER-Zeile gehört zu einer korrigierten Prüfung, und jede korrigierte war rot.
    fehler: [Text]; pruefungen: [{name, ausdruck}]. → (ok, [Gründe])"""
    gruende = []
    for t in fehler:
        if not any(passt(p["ausdruck"], t) for p in pruefungen):
            gruende.append(f"rot im Vorstand, aber nicht korrigiert: {t[:120]}")
    for p in pruefungen:
        if not any(passt(p["ausdruck"], t) for t in fehler):
            gruende.append(f"korrigiert, war im Vorstand auf Mac und Windows nicht rot: {p['name'][:120]}")
    return not gruende, gruende


def nur_rote_geaendert(erg):
    """Punkt 2 aus dem Ergebnis von geaenderte_pruefungen.py --json → (ok, [Gründe])"""
    gruende = []
    if erg.get("voll") or erg.get("prelude"):
        gruende.append("PRELUDE oder check() geändert")
    if erg.get("hilfen"):
        gruende.append("Hilfen geändert: " + ", ".join(erg["hilfen"]))
    if erg.get("neu"):
        gruende.append("Prüfung neu: " + "; ".join(n[:80] for n in erg["neu"]))
    if erg.get("entfernt"):
        gruende.append("Prüfung entfernt: " + "; ".join(n[:80] for n in erg["entfernt"]))
    if erg.get("fremd"):
        gruende.append(f"geänderte Zeilen außerhalb der Prüfabschnitte: {erg['fremd'][:10]}")
    if not erg.get("pruefungen"):
        gruende.append("keine Prüfung geändert")
    return not gruende, gruende


def linux_voll(jobs):
    """Linux in allen Kanälen und Teilen grün, dazu Job teile (bei Teilung) → (ok, Text)"""
    lin = [j for j in jobs if j["name"].startswith("linux")]
    teile = {int(m.group(2)) for j in lin if (m := LINUX.match(j["name"]))}
    if len(teile) > 1 or not lin:
        return False, "Linux-Jobs fehlen oder uneinheitlich geteilt"
    n = teile.pop() if teile else 1
    ok = len(lin) == 3 * n and all(j["conclusion"] == "success" for j in lin)
    if n > 1:
        ok = ok and any(j["name"] == "teile" and j["conclusion"] == "success" for j in jobs)
    return ok, f"Linux {len(lin)} Jobs ({n} Teile je Kanal)"


def schritt(job, name):
    return next((s.get("conclusion") for s in job.get("steps", []) if s.get("name") == name), None)


def schritt_gruppe(job, praefix):
    """Ergebnis aller Schritte, deren Name mit <praefix> beginnt (alt: „Test hell“, neu: „Test hell (Teil k/n)“):
    success nur, wenn alle success; sonst das erste failure/cancelled/timed_out; sonst skipped, wenn alle übersprungen;
    None, wenn es keinen solchen Schritt gibt."""
    erg = [s.get("conclusion") for s in job.get("steps", []) if str(s.get("name", "")).startswith(praefix)]
    if not erg:
        return None
    if all(e == "success" for e in erg):
        return "success"
    for e in erg:
        if e in ("failure", "cancelled", "timed_out"):
            return e
    if all(e == "skipped" for e in erg):
        return "skipped"
    return next(e for e in erg if e != "success")


def schritt_stamm(name):
    """Schrittname ohne „ (Teil k/n)“."""
    return re.sub(r" \(Teil \d+/\d+\)$", "", name)


def gezielt_oder_teil(jobs):
    ch = next((j for j in jobs if j["name"] == "changes"), {})
    return schritt(ch, "Gezielter Lauf") == "success", schritt(ch, "Nur Teil der Prüfungen") == "success"


# ---- GitHub ----

class GH:
    def __init__(self, repo, branch):
        self.repo, self.branch = repo, branch

    def gh(self, *a):
        r = subprocess.run(["gh", *a, "-R", self.repo], capture_output=True, text=True)
        if r.returncode:
            raise RuntimeError(f"gh {' '.join(a[:3])}: {r.stderr.strip()[:200]}")
        return r.stdout

    def laeufe(self):
        return json.loads(self.gh("run", "list", "-w", "test.yml", "-b", self.branch, "-L", "60", "--json",
                                  "databaseId,headSha,event,status,conclusion,createdAt,displayTitle"))

    def jobs(self, run):
        return json.loads(self.gh("run", "view", str(run), "--json", "jobs"))["jobs"]

    def log(self, job_id):
        r = subprocess.run(["gh", "run", "view", "-R", self.repo, "--job", str(job_id), "--log"], capture_output=True, text=True)
        if r.returncode:
            raise RuntimeError(f"Protokoll von Job {job_id} nicht lesbar")
        return r.stdout


def paket_inhalt(commit):
    """Inhalts-Hash des Pakets (dist/halo-spaces-<version>.xpi), gebaut in einer eigenen Arbeitskopie von commit"""
    with tempfile.TemporaryDirectory(prefix="halo-gezielt-") as t:
        wt = os.path.join(t, "wt")
        git("worktree", "add", "--detach", "-q", wt, commit)
        try:
            r = subprocess.run(["./build.sh"], cwd=wt, capture_output=True, text=True)
            if r.returncode:
                raise RuntimeError(f"build.sh für {commit[:7]}: {r.stderr.strip()[:200]}")
            xpi = os.path.join(wt, r.stdout.strip().splitlines()[-1])
            h = hashlib.sha256()
            with zipfile.ZipFile(xpi) as z:
                for n in sorted(z.namelist()):
                    h.update(n.encode() + b"\0" + hashlib.sha256(z.read(n)).digest())
            return h.hexdigest()
        finally:
            git("worktree", "remove", "--force", wt, check=False)


def main():
    ap = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    ap.add_argument("--vorstand", required=True)
    ap.add_argument("--repo", default="sruf79/halo-spaces")
    ap.add_argument("--branch", default="main")
    a = ap.parse_args()
    fehlt = []

    def punkt(nr, ok, text):
        print(f"{'OK    ' if ok else 'FEHLT '} Punkt {nr}: {text}")
        if not ok:
            fehlt.append(nr)

    try:
        v = git("rev-parse", a.vorstand + "^{commit}")
        head = git("rev-parse", "HEAD")
        if v == head or not ist_vorfahr(v, head):
            print(f"Vorstand {a.vorstand} ist kein früherer Stand von HEAD")
            return 2
        g = GH(a.repo, a.branch)
        laeufe = [l for l in g.laeufe() if l["status"] == "completed"]

        # Punkt 2: Diff (vor den GitHub-Läufen: braucht die Namen)
        dateien = tb_geaendert(v, head)
        r = subprocess.run([sys.executable, "-I", os.path.join(ROOT, "tests", "geaenderte_pruefungen.py"), "--basis", v,
                            "--ziel", head, "--json"], capture_output=True, text=True, cwd=ROOT)
        if r.returncode:
            raise RuntimeError("geaenderte_pruefungen.py: " + r.stderr.strip()[:200])
        erg = json.loads(r.stdout)
        ok2, gr2 = nur_rote_geaendert(erg)
        if dateien != ["tests/halo_test.py"]:
            ok2, gr2 = False, gr2 + [f"geänderte Dateien für Thunderbird: {', '.join(dateien) or 'keine'}"]
        punkt(2, ok2, "nur die Abschnitte zuvor roter Prüfungen in tests/halo_test.py geändert" if ok2 else "; ".join(gr2))
        pruef = erg["pruefungen"]
        namen = [p["name"] for p in pruef]

        # Punkt 1: Vollrunde des Vorstands, auf Mac und Windows genau die korrigierten rot
        fehler, quellen, mac_voll = [], [], False
        voll = None
        for l in laeufe:
            if l["headSha"] != v:
                continue
            jobs = g.jobs(l["databaseId"])
            gz, _ = gezielt_oder_teil(jobs)
            mac = next((j for j in jobs if j["name"] == "mac"), None)
            if gz or not mac or schritt_gruppe(mac, "Test hell") not in ("success", "failure") or not linux_voll(jobs)[0]:
                continue
            voll = (l, jobs, mac)
            break
        win = None
        if voll:
            win = next((j for j in voll[1] if j["name"] == "windows" and j["conclusion"] in ("success", "failure")), None)
            win_lauf = voll[0]
            for l in ([] if win else laeufe):
                if l["headSha"] != v or l["event"] != "workflow_dispatch":
                    continue
                jobs = g.jobs(l["databaseId"])
                if gezielt_oder_teil(jobs)[1]:
                    continue
                win = next((j for j in jobs if j["name"] == "windows" and j["conclusion"] in ("success", "failure")), None)
                if win:
                    win_lauf = l
                    break
        if not voll or not win:
            punkt(1, False, f"keine Vollrunde zum Vorstand {v[:7]} (Linux voll, mac und windows gelaufen)")
        else:
            mac_voll = True
            for job, lauf in ((voll[2], voll[0]), (win, win_lauf)):
                z = zeilen_lesen(g.log(job["databaseId"]))
                f = [t for _, k, t in z if k == "FEHLER"]
                if job["conclusion"] == "failure" and not f:
                    fehler.append(f"Job {job['name']} rot ohne FEHLER-Zeile (Absturz oder Umgebung)")
                fehler += f
                quellen.append(f"{job['name']} Lauf {lauf['databaseId']}")
            ok1, gr1 = rot_gleich_korrigiert(fehler, pruef)
            punkt(1, ok1, f"Vorstand {v[:7]} ({', '.join(quellen)}): rot genau {len(namen)} korrigierte Prüfung(en)"
                  if ok1 else "; ".join(gr1[:6]))

        # Punkt 3: Paket bytegleich
        hv, hh = paket_inhalt(v), paket_inhalt(head)
        punkt(3, hv == hh, f"Paketinhalt gleich ({hh[:12]})" if hv == hh else f"Paketinhalt verschieden ({hv[:12]} / {hh[:12]})")

        # Punkt 6: neuer Stand
        def stand_passt(sha):
            return sha != v and ist_vorfahr(v, sha) and ist_vorfahr(sha, head) and not tb_geaendert(sha, head)
        lin = None
        for l in laeufe:
            if not stand_passt(l["headSha"]):
                continue
            jobs = g.jobs(l["databaseId"])
            if gezielt_oder_teil(jobs)[0]:
                continue
            if linux_voll(jobs)[0] and any(j["name"] == "statisch" and j["conclusion"] == "success" for j in jobs):
                lin = l
                break
        neon, gruende6 = None, []
        for l in laeufe:
            if l["event"] != "workflow_dispatch" or not stand_passt(l["headSha"]):
                continue
            jobs = g.jobs(l["databaseId"])
            mac = next((j for j in jobs if j["name"] == "mac" and j["conclusion"] == "success"), None)
            w = next((j for j in jobs if j["name"] == "windows" and j["conclusion"] == "success"), None)
            if not mac or not w:
                continue
            gruende = []
            zm, zw = zeilen_lesen(g.log(mac["databaseId"])), zeilen_lesen(g.log(w["databaseId"]))
            for p in pruef:
                for wo, zz, schr in (("Mac hell", zm, "Test hell"), ("Mac dunkel", zm, "Test dunkel"), ("Windows", zw, None)):
                    if not any(k == "OK" and (schr is None or schritt_stamm(s) == schr) and passt(p["ausdruck"], t) for s, k, t in zz):
                        gruende.append(f"{wo} ohne OK-Zeile: {p['name'][:80]}")
            if not gruende:
                neon = l
                break
            gruende6 = gruende
        ok6 = bool(lin and neon)
        punkt(6, ok6, (f"Linux voll Lauf {lin['databaseId']} ({lin['headSha'][:7]}), Mac hell und dunkel und Windows Lauf "
                       f"{neon['databaseId']} ({neon['headSha'][:7]})") if ok6 else
              ("kein grüner Linux-Lauf (alle Teile, teile, statisch) zum neuen Stand; " if not lin else "")
              + ("kein grüner Lauf ziel=mac-windows mit OK-Zeilen je Prüfung" + (f" ({'; '.join(gruende6[:4])})" if gruende6 else "")
                 if not neon else ""))

        # Punkt 7: höchstens eine gezielte Runde
        markiert = [c for c in git("log", "--format=%H %s", f"{v}..{head}").splitlines() if "[gezielt]" in c]
        ok7 = mac_voll and len(markiert) <= 1
        punkt(7, ok7, f"eine gezielte Runde seit der Vollrunde {v[:7]}" if ok7 else
              f"Vorstand ohne volle Mac-Runde oder {len(markiert)} Commits „[gezielt]“ seit {v[:7]}")
    except (RuntimeError, json.JSONDecodeError) as e:
        print(f"FEHLT  Lesefehler: {e}")
        return 2

    if fehlt:
        print(f"Gezielte Reparaturrunde nicht belegt (Punkt {', '.join(map(str, fehlt))}) – Vollrunde wie bisher")
        return 1
    dunkel = "ja" if schritt_gruppe(voll[2], "Test dunkel") in ("success", "failure") else "nein"
    print(f"test=gezielte Reparaturrunde (docs/release.md): Vorstand {v[:7]} mit Vollrunde, Linux voll Lauf {lin['databaseId']}, "
          f"Mac hell und dunkel und Windows Lauf {neon['databaseId']}, Prüfungen: {' | '.join(n[:80] for n in namen)}")
    print(f"gezielt={v} {len(namen)} Prüfung(en)")
    print(f"dunkel={dunkel}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
