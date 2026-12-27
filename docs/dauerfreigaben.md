# Dauerfreigaben

Was neon, die Routinen (Nachtlauf, Tagesroutine, Morgenbrief, Wochen- und Doku-Prüfung) und die
GitHub-Aufgabe ohne Rückfrage tun dürfen. Der Maintainer kümmert sich um die einmalige Festlegung der
Abläufe; Design entscheidet der designer selbstständig (Karte `docs/stellen/designer.md`, Maintainer
24.11.2026); alles andere läuft ohne ihn. Freigegeben vom Maintainer am 11.11.2026
(Auftrag an neon nach dem Entwurf vom 10.11.; der Wortlaut steht, sobald übermittelt, in
`ENTSCHEIDUNGEN.md`). Die Stufen ersetzen keine Regel aus `AGENTS.md`: Push-Sperre, Release-Sperre,
Zeitfenster und Datenschutz gelten weiter. Neons Berechtigungsprüfung bleibt eine eigene
Schutzschicht; lehnt sie etwas ab, wird es nicht umgangen, sondern gemeldet.

Die Stufen A bis D sind Begriffe; welche davon für eine Stelle gilt und wer was tut, nennt ihre Karte
unter `docs/stellen/` (Organigramm und Matrix „Wer darf wen beauftragen“ in `docs/stellen/README.md`).

## A. Immer ohne Rückfrage

Lesen und Auswerten; lokale Commits auf `main`; Zweige `pruef/…` und `rest/…`; Sicherungen
(`tests/notfall.sh sichern`); Board-Einträge zu von Nutzern gemeldeten Bugs und zu eigenen Bugs des
Maintainers; Korrekturen an eigenen Skripten und Doku ohne Regeländerung; Reparatur flackernder
Prüfungen (nie abschwächen); Zusammenlegen von Doppelten; Status und Notizen im Board; Antworten an
Nutzer in GitHub nach `docs/github-komm.md`.

## B. neon entscheidet allein und meldet im Morgenbrief

Reihenfolge der Liste (Auswahlregel in `AGENTS.md` „Aufgabenliste“), Modellwahl nach der Aufwandszeile und 5-Stunden-Fenster, Zurücksetzen
eines Eintrags mit Notiz, Aufteilen großer Einträge in Schritte (`n/m`), Lauf der Tagesroutine,
Kontingent-Schwellen innerhalb von `~/.config/halo-spaces/tagesroutine.conf`.

**PRs zum Schließen eintragen** (Maintainer 14.11.2026, „ja bitte“, Wortlaut in `ENTSCHEIDUNGEN.md`): Der
Director trägt einen PR selbst in `tests/pr-freigaben.txt` ein (Issue-Feld `director`, „Nachweis: <Hashes>,
Release <x.y.z>“), nur wenn (1) unser eigener Code das Problem oder den Wunsch aus dem PR nachweislich ganz löst und geprüft ist (Commit-Vergleich; fehlt ein Teil, bleibt der PR offen, bis auch der Rest veröffentlicht ist; Maintainer 22.12.2026, ersetzt „Inhalt in `main`“ vom 14.11.2026; Ablehnen und Übernehmen von fremdem Code bleibt beim Maintainer), (2) der Fix in einem Release steht bzw. mit dem laufenden kommt und (3) `publish.sh`
dem Autor mit „Fixed in x.y.z“ dankt; geschlossen wird nur durch `publish.sh`, nie per `gh` und nie gemergt.
Bericht: „PRs zum Schließen eingetragen: #n (Nachweis …)“. Abgelehnt, unklar oder Inhalt nicht in `main`:
bleibt beim Maintainer (Vorschlag im Bericht).

**LaunchAgents laden und neu starten** (Maintainer 13.11.2026, „Ja“ auf neons Vorschlag): neon darf die
Zeitplan-Agenten (Tagesroutine, Nachtlauf, Morgenbrief, Wochenprüfung, Doku-Prüfung, Rundgang,
CI-Wächter, Bilder-Eingang, GitHub-Wächter) mit `launchctl bootout`/`bootstrap` laden und neu starten,
damit eine freigegebene Änderung wirkt. Bedingungen: kein Lauf aktiv (`pgrep` und Sperrdateien), neue
plist vorher mit `plutil -lint` geprüft und gelesen, der Nachtlauf nicht zwischen 00:00 und 09:00, jede
Änderung steht im Bericht oder im Morgenbrief. Ausgenommen bleiben die fünf Dienste der dauerhaften
Sitzungen (`remote-control`, `neon-board`, `github-comm`, `designer`, `director`): ein Neustart beendet die Sitzung selbst, dort nennt neon
dem Maintainer Befehl und Zeitpunkt. Neons Berechtigungsprüfung bleibt eigene Schutzschicht (lehnt sie ab,
wird es gemeldet, nicht umgangen).

**Aufräumen unbenötigter Reste mit Risiko null** (Maintainer 14.11.2026, Wortlaut in `ENTSCHEIDUNGEN.md`):
am Ende des Nachtlaufs (Auftrag Schritt 6a, Rückfall in `tests/nachtlauf.sh`), ohne Nachfrage. Was entfernt
wird, legen allein die Kriterien in `tests/aufraeumen.sh` fest: seit 27.12.2026 (Maintainer über director: „sofort einbauen
sobald der neue modus für die einträge fertig ist, nicht erst bis dienstag warten“, Wortlaut und Frage in `ENTSCHEIDUNGEN.md`
„Aufräumen: fertige Arbeitskopien und Zweige verschwinden wirklich“) jede Arbeitskopie außer Hauptkopie, `~/halo-tagesroutine`,
`~/halo-lauf/repo` und laufender Release-Kopie (sauber, nicht gesperrt, kein Prozess, 24 Stunden unberührt, nie `--force`,
Arbeit in `main` oder in einem bleibenden Zweig), jeder Zweig außer main lokal, auf GitHub und im Klon der Schleife, wenn er
Vorfahr von `origin/main` ist, alle Commits dort patch-gleich stecken oder seine Spitze in einem anderen, bleibenden Zweig
steckt (Ausnahmen: `…-zurueck` und zurückgenommene Zweige mit offenem Board-Eintrag, in „wartet auf …“ oder
`termine.txt` genannte Zweige, die Liste im Skript; offene Pull Requests; Board oder gh nicht lesbar: kein Zweig), Zweige ohne
Board-Zeile, ohne noch offenen Board-Eintrag oder zurückgenommen ohne Eintrag (director 27.12.2026) nach 7 Tagen nur mit lesbarem Bündel in `~/halo-sicherung` und Zeile im Morgenbrief (für den Bestand vom 27.12. ab
4.1.2027), dazu tote Sperrdateien in `~/halo-nacht` (früher: nur Arbeitskopien der Hilfsagenten und Worker und in `main`
enthaltene Zweige `claude/…`, `rest/…`, `pruef/…`); alles andere bleibt und steht als „Rest mit Risiko“ im Bericht und im
Morgenbrief. Sitzungen und Dauerprozesse berührt das nicht (bleibt Stufe C).

**Inaktive GitHub-Issues schließen** (Maintainer 15.11.2026, „… automatisch geschieht ohne mich zu fragen“,
Wortlaut in `ENTSCHEIDUNGEN.md`): Allein die GitHub-Routine (Vorprüfung `tests/github-vorpruefung.sh` um
9/14/19 Uhr, nicht der Nachtlauf) schließt über `tests/inaktivitaet.sh` Issues, deren Nachfrage mit der
Markierung „we will close this issue due to inactivity“ über 7 Tage unbeantwortet ist; ausgenommen Label
`keep-open`/`waiting-on-us` und `tests/inaktivitaet-ausnahmen.txt`; nie Pull Requests. Der Morgenbrief nennt
die geschlossenen Issues (`docs/github-komm.md` „Inaktivität“).

**Release unter Tage nach fehlgeschlagenem Nachtlauf** (Maintainer 15.11.2026, Wortlaut in `ENTSCHEIDUNGEN.md`):
der Director der Tagesroutine entscheidet in der ersten Plan-Runde selbst und veröffentlicht nur über
`tests/release-unter-tage.sh` (Bedingungen unverändert: Testmarke nach vollständig grüner CI samt Windows, höchstens
ein Release unter Tage am Tag und nur nach einer Nacht ohne Release (das Morgen-Release gibt es nur nach einem Release der Nacht,
Maintainer 16.12.2026, `docs/release.md`); nicht 01:30–09:00); Entscheidung und Begründung im Bericht der Tagesroutine, `docs/release.md`.

## C. Immer der Maintainer (nur mit seinem Satz direkt in neon)

Regeln in `AGENTS.md`; neue oder inhaltlich geänderte LaunchAgents (Zeitpläne, Programmaufruf; nur auf ausdrücklichen Wunsch des Maintainers im Gespräch, das Laden danach siehe B), Neustart der fünf Dienste der dauerhaften Sitzungen (siehe B); `settings.json` und Hooks (Zeitfenster-Hook,
Hook gegen erzeugte Dateien); Auslöser in `test.yml`; Release-Regeln und Hotfix; Notfall und
Notfall-Release (nur von Hand durch ihn, `docs/notfall.md`); Push-Sperre; Datenschutz; Zitate von ihm an
neon oder neon-board; Design-Rückfragen, die der designer an ihn richtet, und große Umbauten, die er
ihm laut Karte vorlegt (`docs/stellen/designer.md`); strittige Entscheidungen zu Nutzer-Anfragen; Löschen oder Archivieren von Sitzungen und Dauerprozessen.

## D. Ausdrücklich nie automatisch

Veröffentlichen mit abgeschwächten oder ausgesetzten Prüfungen; Aufheben der Windows- oder
Linux-Pflicht; Freigabe fremder Pull Requests (Mergen; Schließen nur wie unter B).

## Nicht Teil der Freigabe

- **M30** (automatisches `/clear` bei neon, wenn neon leer ist): nicht Teil der Freigabe vom 11.11.; inzwischen
  durch den Maintainer am 12.12.2026 beschlossen und scharf (`docs/sitzungen-leeren.md`, `ENTSCHEIDUNGEN.md`).
  `/bereit` bleibt für das Leeren von Hand.
- Unklar, ob ein Fall in A/B oder C gehört: wie C behandeln (Vorschlag im Bericht an den director, kein Board-Eintrag; Maintainer 14.12.2026).
