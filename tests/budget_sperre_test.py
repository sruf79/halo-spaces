#!/usr/bin/env python3
"""Test für die Messung je Sitzung und Tag (tests/token-bilanz.py --tag) und die Budget-Sperre
(tests/budget-sperre-hook.sh), ohne Claude, ohne Netz, im Wegwerf-Ordner.

Gegenproben: unter und über dem Anteil der Sitzungen (5 Punkte), Tageswechsel (gestern zählt nicht,
Sperre von gestern gilt heute nicht), Unteragenten bei ihrer Hauptsitzung, Läufe und Worker nicht von
Hand, Reset der Woche, Trockenlauf und scharf, Läufe (HALO_LAUF) nie gesperrt.
  python3 tests/budget_sperre_test.py      → eine Zeile OK/FEHLER je Prüfung, Exitcode 0 nur bei Erfolg
"""
import importlib.util
import json
import os
import subprocess
import tempfile
from datetime import datetime, timedelta

HIER = os.path.dirname(os.path.abspath(__file__))
spec = importlib.util.spec_from_file_location("token_bilanz", os.path.join(HIER, "token-bilanz.py"))
tb = importlib.util.module_from_spec(spec)
spec.loader.exec_module(tb)
HOOK = os.path.join(HIER, "budget-sperre-hook.sh")

fehler = 0


def check(name, ok, info=""):
    global fehler
    print(("OK      " if ok else "FEHLER  ") + name + ("" if ok else f" – {info}"))
    fehler += 0 if ok else 1


HEUTE = datetime.now().strftime("%Y-%m-%d")
GESTERN = (datetime.now() - timedelta(days=1)).strftime("%Y-%m-%d")


def um(tag, stunde, minute=0):
    return datetime.strptime(f"{tag} {stunde:02d}:{minute:02d}", "%Y-%m-%d %H:%M").astimezone()


def schreibe(pfad, zeilen):
    os.makedirs(os.path.dirname(pfad), exist_ok=True)
    with open(pfad, "w", encoding="utf-8") as f:
        for z in zeilen:
            f.write(json.dumps(z, ensure_ascii=False) + "\n")


def user(text, cwd):
    return {"type": "user", "cwd": cwd, "message": {"role": "user", "content": text}}


def antwort(nr, summe, wann, cwd):
    """Eine Antwort mit genau summe Tokens (Hälfte Cache-Lesen)."""
    return {"type": "assistant", "cwd": cwd, "timestamp": wann.isoformat(), "requestId": f"r{nr}", "uuid": f"u{nr}",
            "message": {"id": f"m{nr}", "model": "claude-opus-5-5",
                        "usage": {"input_tokens": summe // 2, "output_tokens": 0,
                                  "cache_creation_input_tokens": 0, "cache_read_input_tokens": summe - summe // 2}}}


def sid(n):
    return f"{n:08d}-0000-0000-0000-000000000000"


def hook(ereignis, werkzeug, sperre, schalter=None, heute=HEUTE, lauf=None, log=None):
    env = {k: v for k, v in os.environ.items() if k != "HALO_LAUF"}
    env.update({"HALO_BUDGET_SPERRE": sperre, "HALO_HEUTE": heute, "HALO_SPERRE_AUS": "/nicht/da",
                "HALO_BUDGET_SCHALTER": schalter or "/nicht/da", "HALO_BUDGET_LOG": log or os.devnull})
    if lauf:
        env["HALO_LAUF"] = lauf
    ein = {"hook_event_name": ereignis, "session_id": "x"}
    if werkzeug:
        ein["tool_name"] = werkzeug
        ein["tool_input"] = {"prompt": "geheimer Nachrichtentext"}
    r = subprocess.run(["zsh", HOOK], input=json.dumps(ein), capture_output=True, text=True, env=env, timeout=30)
    return r.returncode, r.stdout, r.stderr


with tempfile.TemporaryDirectory() as t:
    tb.HOME = t
    tb.PROJEKTE = os.path.join(t, "projects")
    tb.LOGS = os.path.join(t, "nacht")
    tb.NAMEN = {}
    os.makedirs(tb.LOGS)
    sp = os.path.join(t, "projects", "-x-halo-spaces")
    spaces, worker = "/x/halo-spaces", "/x/halo-worker/worker-20261210-1"
    with open(os.path.join(tb.LOGS, HEUTE + ".log"), "w") as f:
        f.write(f"Start Sitzung {sid(2)}\n")
    # neon: Hauptsitzung 3000 heute + 5000 gestern, Unteragent 1000 heute (zählt zu neon)
    schreibe(os.path.join(sp, sid(1) + ".jsonl"),
             [{"type": "custom-title", "customTitle": "neon"}, user("geheimer Nachrichtentext", spaces),
              antwort(1, 5000, um(GESTERN, 15), spaces), antwort(2, 3000, um(HEUTE, 0, 30), spaces)])
    schreibe(os.path.join(sp, sid(1), "subagents", "agent-a.jsonl"),
             [user("Unteragent geheimer Nachrichtentext", spaces), antwort(3, 1000, um(HEUTE, 0, 40), spaces)])
    # Nachtlauf (Lauf-Log) 4000 heute; Worker 2000 heute
    schreibe(os.path.join(sp, sid(2) + ".jsonl"),
             [user("Unbeaufsichtigter Nachtlauf", spaces), antwort(4, 4000, um(HEUTE, 0, 10), spaces)])
    schreibe(os.path.join(t, "projects", "-x-halo-worker", sid(3) + ".jsonl"),
             [user("Worker-Auftrag", worker), antwort(5, 2000, um(HEUTE, 0, 20), worker)])

    check("Anteil der Sitzungen aus budget.conf: ALLTAG_SITZUNGEN / 7 = 5 Punkte",
          tb.anteil_sitzungen_tag() == 5.0, tb.anteil_sitzungen_tag())
    basis = int(um(HEUTE, 0).timestamp()) - 600
    R1, R2 = 1797292800, 1797897600
    unter = [(basis, 40.0, R1), (basis + 3600, 45.0, R1), (basis + 7200, 50.0, R1)]
    ueber = [(basis, 40.0, R1), (basis + 7200, 60.0, R1)]
    p, voll = tb.punkte_zwischen(unter, um(HEUTE, 0).timestamp(), um(HEUTE, 0).timestamp() + 86400)
    check("Punkte des Tages = Anstieg der Woche ab der Probe vor Mitternacht (10)", (p, voll) == (10.0, True), (p, voll))
    p, voll = tb.punkte_zwischen([(basis, 95.0, R1), (basis + 3600, 99.0, R1), (basis + 7200, 3.0, R2)],
                                 um(HEUTE, 0).timestamp(), um(HEUTE, 0).timestamp() + 86400)
    check("Reset der Woche: Anstieg bis zum Reset plus neuer Stand (4 + 3 = 7)", p == 7.0, p)
    p, _ = tb.punkte_zwischen([(basis - 86400, 10.0, R1), (basis + 3600, 30.0, R1)],
                              um(HEUTE, 0).timestamp(), um(HEUTE, 0).timestamp() + 86400)
    check("Gegenprobe: eine Probe am Tag ohne frischen Ausgangswert ist nicht messbar", p is None, p)

    v = tb.tag_verbrauch(HEUTE, unter, 5.0)
    s = {x["sitzung"]: x for x in v["sitzungen"]}
    check("Unteragent bei der Hauptsitzung: neon heute 3000 + 1000 = 4000 Tokens", s.get("neon", {}).get("tokens") == 4000, s)
    check("Tageswechsel: Tokens von gestern zählen heute nicht (alle heute 10000)", v["tokens_tag"] == 10000, v["tokens_tag"])
    check("Läufe und Worker nicht von Hand (nachtlauf, worker)",
          s.get("nachtlauf", {}).get("von_hand") is False and s.get("worker", {}).get("von_hand") is False, s)
    check("unter 5 Punkten: Sitzungen von Hand 4,0 Punkte, nicht gesperrt",
          v["von_hand"]["punkte"] == 4.0 and v["gesperrt"] is False, v["von_hand"])
    check("neon getrennt: selbst 3000 Tokens 3,0 Punkte, beauftragte Agenten 1000 Tokens 1,0 Punkte",
          v["neon"] == {"eigen": {"tokens": 3000, "punkte": 3.0}, "unteragenten": {"tokens": 1000, "punkte": 1.0}}, v["neon"])
    check("Gegenprobe: Sitzung ohne Unteragenten (nachtlauf) hat 0 bei den Agenten",
          s["nachtlauf"]["unteragenten"]["tokens"] == 0 and s["nachtlauf"]["eigen"]["tokens"] == 4000, s["nachtlauf"])
    check("Verteilung als Schätzung benannt", v["punkte_methode"].startswith("Schätzung"), v["punkte_methode"])
    genau = tb.tag_verbrauch(HEUTE, [(basis, 40.0, R1), (basis + 7200, 52.5, R1)], 5.0)
    check("Schwelle über 5: genau 5,0 Punkte ist nicht gesperrt",
          genau["von_hand"]["punkte"] == 5.0 and genau["gesperrt"] is False, genau["von_hand"])
    w = tb.tag_verbrauch(HEUTE, ueber, 5.0)
    check("über 5 Punkten: Sitzungen von Hand 8,0 Punkte, gesperrt",
          w["von_hand"]["punkte"] == 8.0 and w["gesperrt"] is True, w["von_hand"])
    g = tb.tag_verbrauch(GESTERN, [], 5.0)
    check("Tageswechsel: gestern 5000 Tokens bei neon, ohne Proben nicht messbar und nicht gesperrt",
          g["tokens_tag"] == 5000 and g["punkte_tag"] is None and g["gesperrt"] is None, g)
    check("keine Nachrichtentexte im Ergebnis", "geheim" not in json.dumps([v, w, g]))

    # Proben anhängen: nur neuere Stände, alte fallen weg
    kj, pr = os.path.join(t, "kontingent.json"), os.path.join(t, "leitstand", "proben.tsv")
    with open(kj, "w") as f:
        json.dump({"stand": "2026-12-10T09:43:12+0100", "info": {"unifiedWindows": {
            "seven_day": {"utilization": 0.4, "resetsAt": R1}}}}, f)
    jetzt = datetime.strptime("2026-12-10T10:00:00+0100", "%Y-%m-%dT%H:%M:%S%z").timestamp()
    os.makedirs(os.path.dirname(pr))
    with open(pr, "w") as f:
        f.write(f"{int(jetzt) - 9 * 86400}\t1.0\t{R1}\nkaputt\n")
    a = tb.probe_anhaengen(kj, pr, jetzt)
    b = tb.probe_anhaengen(kj, pr, jetzt)
    check("Probe aus kontingent.json angehängt (40 %), einmal, alte und kaputte Zeilen weg",
          a == b == [(int(jetzt) - 1008, 40.0, R1)], (a, b))

    # Sperrdatei und Mitschrift: eine Zeile beim ersten Verbrauch des Tages
    sj, ml = os.path.join(t, "budget-sperre.json"), os.path.join(t, "budget-sperre.log")
    e1 = tb.schreibe_sperre(sj, v, ml)
    e2 = tb.schreibe_sperre(sj, w, ml)
    e3 = tb.schreibe_sperre(sj, w, ml)
    zeilen = open(ml).read().splitlines()
    verb = [z for z in zeilen if "verbraucht" in z]
    check("Mitschrift: genau eine Zeile beim ersten Verbrauch (8.0 von 5.0), neon getrennt, als Schätzung benannt",
          (e1, e2, e3) == (False, True, False) and len(verb) == 1 and "8.0 von 5.0" in verb[0]
          and "neon selbst 3.000 Tokens" in verb[0] and "beauftragte Agenten 1.000 Tokens" in verb[0]
          and "Schätzung" in verb[0], (e1, e2, e3, zeilen))
    stand = [z for z in zeilen if " Stand " in z]
    check("Mitschrift: Stand höchstens einmal je Stunde (Gegenprobe: drei Schreibvorgänge, eine Zeile)",
          len(stand) == 1 and "neon selbst" in stand[0], zeilen)

    # Hook: heute gesperrt (w liegt in sj)
    sch = os.path.join(t, "budget-sperre.txt")
    with open(sch, "w") as f:
        f.write("scharf\n")
    hl = os.path.join(t, "hook.log")
    rc, _, err = hook("PreToolUse", "Agent", sj, sch, log=hl)
    check("scharf: Agent gesperrt (Exitcode 2, Grund auf stderr)", rc == 2 and "Budget-Sperre" in err, (rc, err))
    rc, _, _ = hook("PreToolUse", "SendMessage", sj, sch, log=hl)
    rc2, _, _ = hook("PreToolUse", "mcp__sessions__send_message", sj, sch, log=hl)
    check("scharf: SendMessage und send_message gesperrt", rc == 2 and rc2 == 2, (rc, rc2))
    rc, _, _ = hook("PreToolUse", "Bash", sj, sch, log=hl)
    check("Gegenprobe: anderes Werkzeug (Bash) nicht gesperrt", rc == 0, rc)
    rc, out, _ = hook("UserPromptSubmit", None, sj, sch, log=hl)
    check("scharf: Hinweis beim Eingang einer Nachricht (nur dem Maintainer antworten)",
          rc == 0 and "nur dem Maintainer antworten" in out, (rc, out))
    rc, _, _ = hook("PreToolUse", "Agent", sj, sch, lauf="tagesroutine", log=hl)
    check("Gegenprobe: Läufe (HALO_LAUF) nie gesperrt", rc == 0, rc)
    rc, _, _ = hook("PreToolUse", "Agent", sj, sch, heute=(datetime.now() + timedelta(days=1)).strftime("%Y-%m-%d"), log=hl)
    check("Tageswechsel: Sperre von gestern gilt heute nicht", rc == 0, rc)
    tl = os.path.join(t, "trocken.log")
    rc, out, _ = hook("PreToolUse", "Agent", sj, None, log=tl)
    rc2, out2, _ = hook("UserPromptSubmit", None, sj, None, log=tl)
    tz = open(tl).read().splitlines() if os.path.exists(tl) else []
    check("Trockenlauf (ohne Schalter): nichts gesperrt, Mitschrift „TROCKEN würde sperren Agent“",
          rc == 0 and rc2 == 0 and not out2 and len(tz) == 1 and "TROCKEN würde sperren Agent" in tz[0], (rc, rc2, tz))
    tb.schreibe_sperre(sj, v)
    rc, _, _ = hook("PreToolUse", "Agent", sj, sch, log=hl)
    check("Gegenprobe: unter 5 Punkten auch scharf nicht gesperrt", rc == 0, rc)
    with open(sj, "w") as f:
        f.write("{kaputt")
    rc, _, _ = hook("PreToolUse", "Agent", sj, sch, log=hl)
    check("Fail open: kaputte Sperrdatei sperrt nicht", rc == 0, rc)
    check("keine Nachrichtentexte in den Mitschriften", "geheim" not in open(hl).read() + "".join(tz))

print("Ergebnis: " + ("alle OK" if not fehler else f"{fehler} FEHLER"))
raise SystemExit(1 if fehler else 0)
