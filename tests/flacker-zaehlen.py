#!/usr/bin/env python3
"""Zählt flackernde Prüfungen (Board RAS_o, Maintainer 14.12.2026 „ja freigeben zu RAS_o“).

Eine Prüfung gilt als „flackert oft“, wenn sie in den letzten 7 Tagen an mindestens 5 verschiedenen CI-Läufen nur durch
die Wiederholung grün wurde (Ereignis „flackert“ in ~/halo-nacht/flackern.log, Aufbau siehe tests/ci-wiederholen.sh:
Zeit, Ereignis, Lauf, Versuch, Zweig, Commit, Job, Prüfung, Messwert; Tabulator-getrennt). Gezählt wird je Prüfung die Zahl
der verschiedenen Läufe (derselbe Lauf mit mehreren Jobs oder Versuchen zählt einmal). Nicht gezählt: „flackert-alt“ (Stand
ohne die Änderungen von main), „bleibt-rot“ (nie grün geworden), „reihenfolgeabhängig“, „zweimal“ (Meldung), „rot“.

Solche Prüfungen sind Testzeit-Einträge (AGENTS.md Aufgabenliste Regel 0): Nachtlauf, Tagesroutine und Sparmodus lassen die
zugehörigen Board-Einträge zu, obwohl sie nicht an der App hängen. Repariert wird die Ursache, nie Toleranz oder Zeitgrenze
lockern und nie die Prüfung abschwächen („Rot bleibt rot“).

  flacker-zaehlen.py [--log <flackern.log>] [--datum JJJJ-MM-TT] [--tage 7] [--min 5] [--aus <Ordner>] [--namen]
    ohne --namen: eine Zeile für den Auftrag auf stdout; mit --aus zusätzlich <Ordner>/<datum>-flacker.tsv
                  (Prüfung, Läufe, zuletzt; absteigend nach Läufen)
    mit --namen:  nur die Prüfungen ab --min, eine je Zeile (für tests/spar-aufwand.zsh)
Das Fenster endet mit dem Ende von <datum> (Standard: heute, Wiener Zeit). Ein fehlendes oder unlesbares Protokoll ergibt
„keine“ und Exitcode 0 (ein ungültiges Byte bricht nie ab). Zum Proben: HALO_FLACKERN_LOG, HALO_HEUTE.
"""
import argparse
import datetime
import os
import sys


def lesen(pfad, ende, tage):
    """-> {Prüfung: (Menge der Läufe, letzte Zeit)}"""
    von = ende - datetime.timedelta(days=tage)
    ergebnis = {}
    try:
        with open(pfad, encoding="utf-8", errors="replace") as f:
            for zeile in f:
                s = zeile.rstrip("\n").split("\t")
                if len(s) < 8 or s[1] != "flackert":
                    continue
                try:
                    zeit = datetime.datetime.strptime(s[0], "%Y-%m-%d %H:%M:%S")
                except ValueError:
                    continue
                if not (von < zeit <= ende):
                    continue
                name, lauf = s[7].strip(), s[2].strip()
                if not name or not lauf:
                    continue
                laeufe, zuletzt = ergebnis.get(name, (set(), zeit))
                laeufe.add(lauf)
                ergebnis[name] = (laeufe, max(zuletzt, zeit))
    except OSError:
        pass
    return ergebnis


def haeufige(pfad, datum, tage=7, minimum=5):
    """-> [(Prüfung, Läufe, letzte Zeit)] ab <minimum> Läufen, absteigend"""
    ende = datetime.datetime.strptime(datum, "%Y-%m-%d") + datetime.timedelta(days=1) - datetime.timedelta(seconds=1)
    z = lesen(pfad, ende, tage)
    liste = [(n, len(l), t) for n, (l, t) in z.items() if len(l) >= minimum]
    return sorted(liste, key=lambda x: (-x[1], x[0]))


def main():
    heute = os.environ.get("HALO_HEUTE") or datetime.date.today().isoformat()
    p = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    p.add_argument("--log", default=os.environ.get("HALO_FLACKERN_LOG") or os.path.expanduser("~/halo-nacht/flackern.log"))
    p.add_argument("--datum", default=heute)
    p.add_argument("--tage", type=int, default=7)
    p.add_argument("--min", type=int, default=5)
    p.add_argument("--aus")
    p.add_argument("--namen", action="store_true")
    a = p.parse_args()
    try:
        liste = haeufige(a.log, a.datum, a.tage, a.min)
    except ValueError:
        print("Datum ungültig: " + a.datum, file=sys.stderr)
        return 2
    if a.namen:
        for n, _, _ in liste:
            print(n)
        return 0
    if a.aus:
        try:
            with open(os.path.join(a.aus, a.datum + "-flacker.tsv"), "w", encoding="utf-8") as f:
                for n, k, t in liste:
                    f.write("%s\t%d\t%s\n" % (n, k, t.strftime("%Y-%m-%d %H:%M")))
        except OSError as e:
            print("Datei nicht schreibbar: %s" % e, file=sys.stderr)
    if liste:
        print("%d Prüfung(en) mit mindestens %d Wiederholungen in %d Tagen (nur durch Wiederholung grün): %s"
              % (len(liste), a.min, a.tage, "; ".join("%s (%d)" % (n[:120], k) for n, k, _ in liste)))
    else:
        print("keine")
    return 0


if __name__ == "__main__":
    sys.exit(main())
