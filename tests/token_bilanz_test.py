#!/usr/bin/env python3
"""Test für tests/token-bilanz.py ohne Thunderbird: Zuordnung je Aufgabe und je Sitzung.

Baut erfundene Protokolle in einem temporären Verzeichnis (Board-ID, Termin, Lauf, Abstimmung,
Vorwoche, Unteragenten) und prüft Summen, Zuordnung, Reihenfolge, Vorwoche und dass keine Nachrichtentexte
in der Ausgabe stehen.
  python3 tests/token_bilanz_test.py      → eine Zeile OK/FEHLER je Prüfung, Exitcode 0 nur bei Erfolg
"""
import contextlib
import importlib.util
import io
import json
import os
import re
import sys
import tempfile
from datetime import datetime, timedelta

spec = importlib.util.spec_from_file_location(
    "token_bilanz", os.path.join(os.path.dirname(os.path.abspath(__file__)), "token-bilanz.py"))
tb = importlib.util.module_from_spec(spec)
spec.loader.exec_module(tb)

fehler = 0


def check(name, ok, info=""):
    global fehler
    print(("OK      " if ok else "FEHLER  ") + name + ("" if ok else f" – {info}"))
    fehler += 0 if ok else 1


def zeit(tage_zurueck):
    return (datetime.now().astimezone() - timedelta(days=tage_zurueck)).isoformat()


def schreibe(pfad, zeilen):
    os.makedirs(os.path.dirname(pfad), exist_ok=True)
    with open(pfad, "w", encoding="utf-8") as f:
        for z in zeilen:
            f.write(json.dumps(z, ensure_ascii=False) + "\n")


def user(text, cwd="/x/halo-spaces"):
    return {"type": "user", "cwd": cwd, "message": {"role": "user", "content": text}}


def antwort(nr, n, tage=0, cwd="/x/halo-spaces"):
    """Eine Antwort mit n Ausgabe-Tokens (Summe = n + 10 Eingabe)."""
    return {"type": "assistant", "cwd": cwd, "timestamp": zeit(tage), "requestId": f"r{nr}", "uuid": f"u{nr}",
            "message": {"id": f"m{nr}", "model": "claude-sonnet-5-5",
                        "usage": {"input_tokens": 10, "output_tokens": n,
                                  "cache_creation_input_tokens": 0, "cache_read_input_tokens": 0}}}


def titel(t):
    return {"type": "custom-title", "customTitle": t}


with tempfile.TemporaryDirectory() as t:
    tb.HOME = t
    tb.PROJEKTE = os.path.join(t, "projects")
    tb.LOGS = os.path.join(t, "nacht")
    tb.NAMEN = {}
    os.makedirs(tb.LOGS)
    p = os.path.join(tb.PROJEKTE, "-x-halo-spaces")
    sid_nacht = "11111111-1111-1111-1111-111111111111"
    with open(os.path.join(tb.LOGS, "2026-12-07.log"), "w") as f:
        f.write(f"Start Sitzung {sid_nacht}\n")
    # Nachtlauf: Hauptsitzung (Auftrag mit mehreren PVTI_ darf nicht zählen) + zwei Unteragenten
    schreibe(os.path.join(p, sid_nacht + ".jsonl"),
             [user("Unbeaufsichtigter Nachtlauf PVTI_listeA PVTI_listeB"), antwort(1, 100)])
    schreibe(os.path.join(p, sid_nacht, "subagents", "agent-a.jsonl"),
             [user("Eintrag PVTI_AAA_1 umsetzen"), antwort(2, 1000), antwort(3, 1000)])
    schreibe(os.path.join(p, sid_nacht, "subagents", "agent-b.jsonl"),
             [user("Eintrag PVTI_BBB-2 umsetzen"), antwort(4, 500)])
    schreibe(os.path.join(p, sid_nacht, "subagents", "agent-c.jsonl"),
             [user("irgendwas ohne Kennzeichen"), antwort(5, 40)])
    # Kurzbeschreibung aus der meta.json (hat Vorrang), zeichenweise auf 60 gekürzt (Umlaute)
    lang = "Ä" * 70
    schreibe(os.path.join(p, sid_nacht, "subagents", "agent-e.jsonl"),
             [user("Erste Zeile egal\nzweite"), antwort(13, 7)])
    with open(os.path.join(p, sid_nacht, "subagents", "agent-e.meta.json"), "w", encoding="utf-8") as mf:
        json.dump({"description": "Statusleiste prüfen"}, mf)
    schreibe(os.path.join(p, sid_nacht, "subagents", "agent-f.jsonl"),
             [user("\n" + lang + "\nzweite Zeile"), antwort(14, 3)])
    schreibe(os.path.join(p, sid_nacht, "subagents", "agent-g.jsonl"),
             [user(""), antwort(15, 2)])
    # Unteragent mit Termin einer Hand-Sitzung director
    sid_dir = "22222222-2222-2222-2222-222222222222"
    schreibe(os.path.join(p, sid_dir + ".jsonl"),
             [titel("director"), user("Bitte prüfen"), antwort(6, 200), antwort(7, 300)])
    schreibe(os.path.join(p, sid_dir, "subagents", "agent-d.jsonl"),
             [user("Termin 2026-12-08T17:00+01:00 abarbeiten"), antwort(8, 50)])
    # Hand-Sitzung ohne Kennzeichen: Abstimmung; Vorwoche mit mehr, dann weniger
    sid_des = "33333333-3333-3333-3333-333333333333"
    schreibe(os.path.join(p, sid_des + ".jsonl"),
             [titel("designer"), user("Kurze Frage"), antwort(9, 400), antwort(10, 800, tage=9)])
    # Unbekannte Sitzung in anderem Ordner
    sid_u = "44444444-4444-4444-4444-444444444444"
    schreibe(os.path.join(tb.PROJEKTE, "-x-anders", sid_u + ".jsonl"),
             [user("Moin", cwd="/x/anders"), antwort(11, 20, cwd="/x/anders")])
    # Hauptsitzung mit Board-ID in erster Eingabe (Auftrag von director)
    sid_o = "55555555-5555-5555-5555-555555555555"
    schreibe(os.path.join(p, sid_o + ".jsonl"),
             [titel("orga"), user("Auftrag PVTI_AAA_1 weiter"), antwort(12, 90)])

    b = tb.bilanz(7)
    auf = {(x["aufgabe"], x["board_id"]): x["tokens"] for x in b["je_aufgabe"]}
    check("Board-ID des Unteragenten, zwei Antworten summiert (Summe inkl. 10 Eingabe)",
          auf.get(("Board-Eintrag", "PVTI_AAA_1")) == 2020 + 100, str(auf))
    check("zweite Board-ID mit Bindestrich", auf.get(("Board-Eintrag", "PVTI_BBB-2")) == 510, str(auf))
    check("Nachtlauf-Hauptsitzung zählt als Lauf, nicht als Board-ID der Liste",
          auf.get(("Lauf nachtlauf", "")) == 110 + 12, str(auf))
    check("Unteragent ohne meta: erste Zeile des Auftrags", auf.get(("irgendwas ohne Kennzeichen", "")) == 50, str(auf))
    check("Unteragent mit meta: description statt erster Zeile", auf.get(("Statusleiste prüfen", "")) == 17, str(auf))
    check("Kürzung auf 60 Zeichen (nicht Bytes), leere Anfangszeile übersprungen",
          auf.get(("Ä" * 60, "")) == 13, str(list(auf)))
    check("Termin des Unteragenten", auf.get(("Termin 2026-12-08T17:00", "")) == 60, str(auf))
    check("Hauptsitzung ohne Kennzeichen: Abstimmung <Sitzung>",
          auf.get(("Abstimmung director", "")) == 520 and auf.get(("Abstimmung designer", "")) == 410, str(auf))
    check("Unbekannte Sitzung: Abstimmung sonstige", auf.get(("Abstimmung sonstige", "")) == 30, str(auf))
    check("Vorwoche zählt nicht in die Aufgaben", sum(auf.values()) == b["gesamt"]["input_tokens"]
          + b["gesamt"]["output_tokens"], f"{sum(auf.values())} vs {b['gesamt']}")
    check("größte zuerst", [x["tokens"] for x in b["je_aufgabe"]] == sorted(
        (x["tokens"] for x in b["je_aufgabe"]), reverse=True))
    sz = b["je_sitzung"]
    check("Sitzung je Rolle und Laufart einzeln", {"director", "designer", "orga", "nachtlauf", "sonstige"} <= set(sz),
          str(list(sz)))
    check("Unteragenten gehören zur Sitzung (nachtlauf)", sz["nachtlauf"]["tokens"] == 110 + 2020 + 510 + 50 + 17 + 13 + 12, str(sz))
    check("director samt Unteragent", sz["director"]["tokens"] == 520 + 60, str(sz))
    check("Vorwoche je Sitzung", sz["designer"]["vorwoche"] == 810 and sz["designer"]["tokens"] == 410, str(sz))
    check("Vorwoche leer bei neuer Sitzung", sz["orga"]["vorwoche"] == 0, str(sz))
    check("Bestehende Summen je Art unverändert (nur Woche)",
          b["gesamt"]["output_tokens"] == 100 + 2000 + 500 + 40 + 500 + 50 + 400 + 20 + 90 + 7 + 3 + 2, str(b["gesamt"]))

    aus = io.StringIO()
    with contextlib.redirect_stdout(aus):
        tb.tabelle_aufgaben(b)
        tb.tabelle_sitzungen(b)
    text = aus.getvalue()
    check("Ausgabe: Spaltenköpfe beider Listen",
          "Aufgabe" in text and "Board-ID" in text and "Anteil an der Woche" in text and "Vorwoche" in text, text)
    check("Ausgabe enthält keine Nachrichtentexte",
          not any(w in text for w in ("umsetzen", "Kurze Frage", "Bitte prüfen", "Moin", "abarbeiten")), text)
    check("Ausgabe: Board-ID und Prozent", "PVTI_AAA_1" in text and " %" in text)

    # Grenzen: nur 15 größte
    big = {"je_aufgabe": [{"aufgabe": f"A{i}", "board_id": "", "tokens": 100 - i} for i in range(20)]}
    aus = io.StringIO()
    with contextlib.redirect_stdout(aus):
        tb.tabelle_aufgaben(big)
    check("Liste auf 15 Zeilen begrenzt", len(re.findall(r"^A\d+ ", aus.getvalue(), re.M)) == 15 and "A15" not in aus.getvalue(),
          aus.getvalue())

    # Gegenprobe: falsche Zuordnung (Lauf-Hauptsitzung mit PVTI_ der Liste) würde rot
    falsch = tb.aufgabe_von("Unbeaufsichtigter Nachtlauf PVTI_listeA", "sonstige", False, "x")
    check("aufgabe_von: Kurzbeschreibung nur ohne Board-ID und Termin, beides fehlt: Lauf",
          tb.aufgabe_von("x PVTI_Z", "nachtlauf", True, "x", "Kurz") == ("Board-Eintrag", "PVTI_Z")
          and tb.aufgabe_von("", "nachtlauf", True, "x", None) == ("Lauf nachtlauf", ""))
    check("Gegenprobe: Hand-Sitzung mit PVTI_ ist ein Board-Eintrag, Lauf nicht",
          falsch == ("Board-Eintrag", "PVTI_listeA")
          and tb.aufgabe_von("PVTI_listeA", "nachtlauf", False, "x") == ("Lauf nachtlauf", ""))

    # Zuordnung nach Arbeitsordner, Titel schlägt Ordner, wecker gegen push
    def art(erste="Hallo", cwd="/x/anders", ti="", sid="s"):
        return tb.sitzung_art({"id": sid, "cwd": cwd, "titel": ti, "erste": erste}, {})
    for ordner, soll in [("halo-designer", "designer"), ("halo-director", "director"), ("halo-orga", "orga"),
                         ("halo-inspector", "inspector"), ("halo-comms", "comms"), ("halo-github", "comms"),
                         ("halo-board", "neon-board"), ("halo-tagesroutine", "tagesroutine")]:
        check("Ordner " + ordner + " → " + soll, art(cwd="/h/" + ordner + "/") == soll, art(cwd="/h/" + ordner))
    check("Titel schlägt Ordner (Art neon, Name director)", art(cwd="/h/halo-orga", ti="neon") == "neon"
          and tb.sitzung_name("director", "orga") == "director")
    check("Ordner ohne Treffer bleibt sonstige", art(cwd="/h/halo-sonst") == "sonstige")
    check("Ordner greift nach Auftragsmarke und Lauf-Log",
          art("Unbeaufsichtigter Nachtlauf", cwd="/h/halo-orga") == "nachtlauf"
          and tb.sitzung_art({"id": "L", "cwd": "/h/halo-orga", "titel": "", "erste": ""}, {"L": "rundgang"}) == "rundgang")
    check("Sitzungsname je Ordner-Art", tb.sitzung_name("", "tagesroutine") == "tagesroutine"
          and tb.sitzung_name("tagesroutine", "sonstige") == "tagesroutine")
    pre = "Aufgabe ohne Rückfrage: Lade bei Bedarf mit ToolSearch die Werkzeuge. Schicke:\n"
    check("wecker: Hilfsaufruf mit Wecker (Leitstand)", art(pre + "Wecker (Leitstand) 10:00: neon …") == "wecker")
    check("push: Hilfsaufruf ohne Wecker bleibt push", art(pre + "PUSH: CI rot") == "push")
    check("Wecker-Text ohne Hilfsaufruf-Anfang ist nicht wecker", art("Wecker (Leitstand) 10:00") == "sonstige")
    check("ARTEN kennt wecker und tagesroutine", "wecker" in tb.ARTEN and "tagesroutine" in tb.ARTEN)

sys.exit(1 if fehler else 0)
