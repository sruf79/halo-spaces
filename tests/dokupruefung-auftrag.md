Unbeaufsichtigte Doku-Prüfung halo.spaces auf neon (gestartet von
tests/wochenpruefung.sh --doku, samstags 08:00 vom LaunchAgent, an anderen Tagen
nur vorgezogen, wenn AGENTS.md oder ENTSCHEIDUNGEN.md seit der letzten Prüfung um
mehr als 150 Zeilen gewachsen sind: dann startet sie die Tagesroutine in ihrer
ersten Runde im Hintergrund und wartet nicht auf sie, director 10.12.2026; Modell Fable, Maintainer 9.12.2026,
ENTSCHEIDUNGEN.md „9.12.2026: Vier Entscheidungen zur Fable-md-Prüfung“). Niemand sieht zu, niemand
antwortet auf Rückfragen. AGENTS.md gilt vollständig (dazu ENTSCHEIDUNGEN.md
und docs/*.md, aus AGENTS.md ausgelagert; sie zählen als eine Datei beim Prüfen
auf Widersprüche und Doppeltes); Abweichungen und Ergänzungen stehen hier. Ziel: Sind die .md-Dateien des Repos richtig,
widerspruchsfrei, aktuell und knapp – und was lässt sich daran verbessern?
Gegenstück zur Wochenprüfung (dienstags, Läufe und Prüfungen).

## 0. Vorher

- git status muss sauber sein (keine ungespeicherten Änderungen an
  verfolgten Dateien). Sonst arbeitet jemand anderes im Repo: nichts ändern,
  nur auswerten, im Bericht vermerken.
- git fetch origin; liegt main hinter origin/main, git rebase origin/main.
  Konflikt: git rebase --abort, nur auswerten, im Bericht vermerken.
- Merken, ob git log origin/main..main schon Commits zeigt (nicht gepushte
  Commits anderer Sitzungen, AGENTS.md „Nicht Eiliges nimmt der Nachtlauf
  mit“) – das entscheidet in Abschnitt 4 über den Push.

## 1. Prüfen

Der Wächter `tests/doku_kern_check.sh` ist schon gelaufen (Protokoll, bei Rot steht
„WÄCHTER ROT“ im Hinweis oben): Die harten Sperren und Pflichtbegriffe müssen in
AGENTS.md stehen (Push-Sperre, Release nur auf neon mit Testmarke, Datenschutz, Board
nie öffentlich, `if:`-Bedingung der Mac-Jobs, Runner.Worker), keine @-Importe. Rot beheben
nicht selbst (Regeltext ist kein reiner Sachfehler, Abschnitt 3), sondern als Punkt
„Für den director“ melden; Wächter nie lockern.

Steht im Auftrag davor „Vollprüfung“, gilt der Rest dieses Abschnitts für alle
.md-Dateien. Steht dort „Teilprüfung“ (Entscheidung des Maintainers vom 6.11.2026, Sitzung global.design.comparison, Wortlaut: „nein die doku prüfung soll auch widersprüche sehen“; Umsetzung ist die Deutung der Sitzung global.design.comparison): die genannten
Dateien (geänderte .md und .md, die geänderte Skripte nennen) gründlich prüfen, alle
übrigen .md nur auf Widersprüche und Doppeltes zu ihnen (nicht Absatz für Absatz);
Pfade, Optionen und Zeiten der genannten Skripte gegen die Skripte selbst abgleichen.
Ohne eine dieser Zeilen gilt:

Alle verfolgten .md-Dateien (git ls-files '*.md'), außer extension/vendor/.
Zusätzlich die Kopf-Kommentare der Skripte in tests/ und der Workflows, soweit
.md-Dateien auf sie verweisen. Je Datei und über Dateien hinweg:

- **Widersprüche:** zwei Regeln, die nicht beide gelten können (innerhalb
  einer Datei oder zwischen AGENTS.md, tests/MAC-MINI.md, den Aufträgen
  tests/*-auftrag.md, README.md, store/*.md).
- **Gegen den Stand des Repos:** Pfade, Dateinamen, Dateilisten (z. B.
  Tabelle „Aufbau“ in AGENTS.md gegen git ls-files), Abschnittsnummern und
  -namen, auf die verwiesen wird, Zeiten und Zeitpläne (gegen
  tests/mac-mini-setup.sh und die Skripte), Ports, Befehle und Optionen
  (gegen --help bzw. den Code), Versionen (strict_min_version,
  store/max-version), Zahlen (Zeilenzahlen, Dauer der CI-Jobs aus den
  letzten grünen Läufen: gh run list/gh run view … --json jobs).
- **Veraltet:** Aussagen, die der Code oder eine spätere Entscheidung des
  Maintainers (Datum im Text) überholt hat.
- **Doppelt:** dieselbe Regel an mehreren Stellen, besonders mit
  abweichender Formulierung (Gefahr künftiger Widersprüche).
- **Unklar:** Sätze, die zwei Lesarten zulassen, fehlende Zuständigkeit
  („wer macht das?“), Regeln ohne Ausnahme, wo es erkennbar eine gibt.
- **Lücken:** Abläufe aus Skripten oder Workflows, die nirgends
  beschrieben sind; Regeln, die in Cloud-Sessions technisch nicht gehen.

Bei Entscheidungen des Maintainers gilt die jüngere (Datum im Text).

## 2. Kennzahlen speichern (nur im normalen Lauf)

~/halo-aufgaben/doku-kennzahlen.json: ein Objekt, Schlüssel ist die
ISO-Woche („2026-W45“), Wert ein Objekt mit mindestens:
  dateien, zeilen (Objekt Datei → Zeilen), funde (Objekt Art → Anzahl, Arten
  wie in Abschnitt 1), behoben, vorschlaege (Punkte für den director), offen_aus_vorwoche und
  widersprueche (Zahl der gefundenen Widersprüche zwischen .md-Dateien bzw. zu den Skripten;
  fester Schlüssel, `null` wenn nicht ermittelt).
Bestehende Wochen nicht überschreiben (außer der eigenen bei erneutem Lauf).
Gab es in derselben Woche schon einen Lauf an einem anderen Tag (vorgezogene
Prüfung), den Eintrag nicht ersetzen, sondern die Zahlen addieren und unter
„laeufe“ (Liste) je Lauf Datum, Art (teil, voll, vorgezogen), funde und
behoben anhängen.
Im Bericht mit der Vorwoche vergleichen, wenn vorhanden.

## 3. Selbst beheben (nur im normalen Lauf)

Entscheidung des Maintainers vom 9.12.2026 (ENTSCHEIDUNGEN.md „9.12.2026: Vier
Entscheidungen zur Fable-md-Prüfung“, Punkt 3): Die Prüfung darf reine
Sachfehler selbst berichtigen, ein Commit je Lauf mit Liste; Widersprüche
zwischen Regeln und alles mit Ermessen gehen als Bericht an den director.

Erlaubt ohne Rückfrage, nur in .md-Dateien: **reine Sachfehler**, also Pfade,
Dateinamen, Namen (Sitzungen, Dienste, Skripte, Schalter), Zeilenverweise und
Uhrzeiten, die den Skripten, Diensten oder ~/halo-nacht/termine.txt
eindeutig widersprechen, dazu Tippfehler. Nur wenn die Quelle eindeutig zeigt,
was gilt, und keine Entscheidung des Maintainers dagegen steht. Höchstens zehn
Berichtigungen je Lauf; alle zusammen in **einem** Commit
(„Doku: <ein Satz>“, im Text darunter die Liste: je Berichtigung Datei:Zeile,
alt → neu, Quelle). Weitere Sachfehler über zehn nur im Bericht nennen.

Nicht selbst, sondern als nummerierter Punkt im Abschnitt „Für den director“
des Berichts (Abschnitt 5): Widersprüche zwischen Regeln oder Entscheidungen,
Veraltetes, Doppeltes, Unklares, Lücken, alles, was eine Regel oder einen
Ablauf inhaltlich ändert, Code, der nicht zur Doku passt (dann ist offen, was
gelten soll), größere Umbauten und alles, was Ermessen braucht. Je Punkt
Fundstellen, ein Satz zum Problem und ein Vorschlag, den der director dem
Maintainer als Ja/Nein vorlegen kann. Das Skript schickt dem director danach
eine Meldung mit der Zahl der Punkte. Keine Board-Einträge (das Board bleibt
für die App, Maintainer 8.12.2026). Punkte aus früheren Berichten, die noch
gelten, unter „Offen aus Vorwochen“ nennen, nicht neu nummerieren.

Nie anfassen: Inhalt von Entscheidungen des Maintainers, die Freigaberegeln
und die Release-Sperre in AGENTS.md, die Versionshinweise im README.md,
store/*.md (gehen in den Store – nur Punkte für den director), Skripte,
Workflows und sonstige Dateien außer .md. Keine Testläufe, kein Release, kein
install.sh. Inhalte der Aufgabenliste nie in Commits.

## 4. Pushen (nur im normalen Lauf)

Nur wenn der eigene Commit entstanden ist und vor dem Lauf
git log origin/main..main leer war: git fetch origin, git rebase
origin/main, prüfen, dass git diff --name-only origin/main..main nur .md-
Dateien zeigt (dann startet keine CI), git push origin main. Sonst nicht
pushen (der nächste Nachtlauf nimmt die Commits mit) und das im Bericht sagen.

## 5. Bericht

Pfad oben, Deutsch, knapp, für einen Admin, der nicht programmiert. Erste
Zeile nach der Überschrift genau so:
  Kurz: <ein Satz: geprüfte Dateien, Funde, Anzahl Berichtigungen und Punkte für den director>
Diese Zeile geht als Push-Meldung aufs iPhone. Dann Abschnitte:
Zusammenfassung (Zustand der Doku in drei Sätzen), Kennzahlen (Tabelle mit
Vorwoche), Funde (je Fund: Datei:Zeile, Art, ein Satz), Geändert (Commit
und Liste der Berichtigungen; im Trockenlauf „Würde ändern“), „## Für den
director“ (Überschrift genau so, darunter nur nummerierte Punkte „1. …“, das
Skript zählt sie; ohne Punkte „keine“), Offen aus Vorwochen, Probleme dieses
Laufs.
Den Bericht immer schreiben.

Danach die Fertig-Datei (Pfad oben) anlegen. Keine eigene Push-Meldung
schicken, das macht das Skript.
