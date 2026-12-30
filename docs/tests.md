# tests.md

Bauen und testen in voller Länge (CI-Jobs, gezielte CI-Läufe, Update-Test, Fehlerkonsole, Warten auf Bedingungen), aus `AGENTS.md` ausgelagert (9.11.2026). Vor neuen Prüfungen oder Arbeit an CI lesen.

## Vollständiger Wortlaut aus `AGENTS.md` (Stand 9.11.2026, vor der Kürzung)

Bei der Kürzung von `AGENTS.md` (9.11.2026, Ablauf-Analyse Stufe 5) damals unverändert hierher verschoben (historisch: seither nicht nachgeführt und teils überholt, im Zweifel gilt `AGENTS.md`, nicht dieser Block; Beispiele überholter Stellen: „keine Scrollbalken“, `git revert` statt `tests/rot-nebenzweig.sh`); nur die Überschriften stehen eine Ebene tiefer. Verweise wie „oben“, „unten“ oder „dieser Datei“ meinen das damalige `AGENTS.md`. Die Kurzfassung für jede Sitzung steht im Kern `AGENTS.md`; Wortlaute der Entscheidungen: `ENTSCHEIDUNGEN.md`.

### Bauen und testen

```bash
./build.sh                                   # → dist/halo-spaces-<version>.xpi und …-atn.xpi
python3 tests/halo_test.py                   # baut vorher selbst, testet hell
python3 tests/halo_test.py --dark            # dunkel
python3 tests/halo_test.py --xpi dist/….xpi --shots /tmp/shots --keep
```

- Der Test legt ein leeres, temporäres Profil an (keine Konten, keine echten
  Daten), installiert das Paket und prüft per Marionette (Port 2839). Ausgabe:
  eine Zeile `OK`/`FEHLER` je Prüfung, Exitcode 0 nur bei Erfolg.
- Thunderbird muss unter `/Applications/Thunderbird.app` liegen (sonst `--tb` oder
  Umgebungsvariable `HALO_TB`, gilt auch für `release.sh` und `update_test.py`).
- Testfenster, die macOS verdeckt, pausieren Animationen – Animationsprüfungen
  überspringen diesen Fall bewusst.
- CI (`.github/workflows/test.yml`) läuft unter Linux mit xvfb gegen Release,
  Beta und ESR; Linux-spezifische Abweichungen der Toolbar sind dort Warnungen.
  Je Kanal vier Jobs `linux (<kanal>, 1/4)` bis `linux (<kanal>, 4/4)` (`halo_test.py --teil k/4`, Zuordnung nach CRC32 des Prüfungsnamens, jede Prüfung in genau einem Teil; Fehlerkonsole und Fehlerprotokoll in jedem, Screenshots nur in Teil 1; Plan Prüfzeit Nr. 7, Fable 4.12.2026 im Auftrag des Maintainers). Der Job `teile` prüft danach mit `halo_test.py --teile-pruefen`, dass die vier Teile zusammen jede Prüfung genau einmal ausgeführt haben, und gehört zur vollständig grünen Runde (`release.sh`, `tests/ci-runde.zsh`). Von Hand: `--teil 2/4` führt nur das zweite Viertel aus, sonst wie der volle Lauf (keine Nachsicht wie bei `--only`).
  Braucht eine Prüfung den Zustand einer früheren (deren Messung, eine dort
  eingestellte Breite, ein dort angelegtes Konto), bekommt sie
  `check(…, nach="<Name der früheren>")` und läuft im Teil jener;
  `tests/teile_test.py` (Job `statisch`) prüft die Anker und die Balance (±10 %).
  Daneben prüft der Job `statisch` ohne Thunderbird die Logik-Tests
  (`tests/logik/`; neue reine Funktionen dort mit abdecken, auch ohne neon
  lauffähig), die Adressen im Netz
  (`tests/adressen.py` – eine neue Adresse braucht dort einen Eintrag mit
  Zweck, Datenschutzhinweise in `store/privacy-en.md` mitprüfen) und das
  Paket mit Mozillas Add-on-Prüfung (`tests/addon_lint.py`, nur Fehler machen
  rot; erwartet ist der Hinweis auf die Experiment-API).
  Der ESR-Job muss grün sein wie die übrigen. Er testet die neueste ESR
  (`esr-latest`), nicht zwingend die Mindestversion: Nach Erscheinen einer
  neuen ESR prüft er bis zum Anheben von `strict_min_version` die
  Mindestversion nicht mehr.
- **CI gezielt von Hand** (Fehlersuche ohne volle Runde): `gh workflow run
  test.yml -R sruf79/halo-spaces -f only="<Teil des Prüfungsnamens>" -f
  ziel=<alle|linux|linux-release|linux-beta|linux-esr|mac|windows|mac-windows|mac-hell>`. Nur
  Linux belegt neon nicht. Ein gezielter Lauf (Schritt „Gezielter Lauf“ im
  Job `changes`) zählt nicht als vollständig grün für `release.sh`, der
  CI-Wächter trägt ihn nicht ein, `ci-warten.sh` wartet nur auf Läufe aus
  einem Push (mit `--windows` auf den Windows-Lauf von Hand). Ausnahme: der
  Windows-Lauf des Nachtlaufs (`ziel=windows`, ohne `only`) – der Job `windows`
  läuft nicht mehr bei Push; `release.sh` verlangt ihn grün zum Pushstand. `mac`/`windows` gezielt nicht während des Nachtlaufs starten –
  sie warten auf den Runnern des Nachtlaufs und verlängern seine CI-Runde. Mac und
  Windows laufen gleichzeitig, auch in der CI (zwei Runner `halo-mac` und `halo-win`;
  Maintainer 12.12. und 19.12.2026; Rückweg und Rückfallregel `tests/MAC-MINI.md`
  Abschnitt 11). Auflage des designers (19.12.2026): Windows-Bilder aus gleichzeitigen Läufen zählen nicht für
  Abnahmen, bis ein Lauf nur mit Windows auf demselben Stand alle 16 Bilder gegen die gleichzeitige Runde bestanden hat
  (nur Uhrzeit- und Zustandstexte dürfen abweichen, nicht Anordnung, Farbe, Maß); zeigt der Vergleich mehr: Rückweg.
- Mindestversion (`strict_min_version`) ist die aktuelle ESR (153). Ältere
  Versionen bekommen keine Updates mehr; vor dem Anheben auf eine neue ESR
  einen Volltest mit ihr (`--tb`, Thunderbird ESR aus download.mozilla.org).
- `tests/update_test.py` stellt das Update von einer älteren Version nach
  (Standard: das letzte veröffentlichte Release, andere mit `--from`)
  (Einstellungen, Toolbar, Begrüßung, userChrome.css); mit `--github` über das
  veröffentlichte `updates.json`. `release.sh` lässt ihn vor der Marke selbst
  laufen (auch wenn die CI die übrigen Prüfungen übernommen hat; aus nur mit
  `NO_UPDATE_TEST=1`), rot heißt kein Release.
- Nach UI-Änderungen: passende Prüfung in `run_checks()` ergänzen, besonders
  an Stellen, an denen es schon Rückschritte gab.
- **Fehlerkonsole** (Entscheidung des Maintainers vom 5.11.2026): Konsolenfehler
  halten kein Release auf, wenn die Prüfungen grün sind. `halo_test.py`
  schreibt die Fehlerkonsole ab dem Start des Laufs mit (ihr Puffer hält nur
  250 Meldungen) und merkt sich zu jeder Meldung die laufende Prüfung. Am
  Ende steht je Fehler aus halo.spaces (bzw. Thunderbird-Meldung, die auf
  einen Eingriff von uns deutet, z. B. GitHub #38) eine Zeile `KONSOLE  …`;
  die Prüfung „Fehlerkonsole …“ bleibt dabei OK (nur Warnung), auch mit
  `--only` (dann nur für die gelaufenen Prüfungen). `update_test.py` meldet
  ebenso nach dem Start der neuen Version. Startphase (Entscheidung vom
  9.11.2026): Thunderbirds eigene Fehler bis zum Verbinden vergleicht
  `halo_test.py` mit einem Vergleichslauf im frischen Profil ohne
  halo.spaces (einmal je Thunderbird-Version und Plattform, Liste in
  `~/.cache/halo-spaces/konsole-vergleich/` bzw. `$HALO_KONSOLE_VERGLEICH`;
  in der CI ein Zusatzstart je Job, etwa 30 s). Verglichen wird nach Text
  ohne Zahlen, Pfade und Kennungen (`tests/logik/konsole-schluessel.js`);
  was ohne halo.spaces nie auftritt, steht ebenfalls als `KONSOLE  …`.
  `--vergleich-neu` nimmt neu auf (ergänzt die Liste), `--ohne-vergleich`
  lässt den Vergleich aus. Der CI-Wächter trägt jede Zeile
  als Bug „Tests: Fehlerkonsole – …“ ins Board, und dieser wird wie jeder Bug
  abgearbeitet. Löst eine Prüfung absichtlich einen Fehler in halo.spaces
  aus (kein Netz, kaputte Daten, ersetzte Funktion), meldet sie ihn mit
  `erwartet(/Muster/)` an (gilt nur für diese Prüfung). Die Prüfung nicht zu
  einem Fehlschlag machen und keine Liste „bekannter“ Fehler anlegen.
  Ebenso das Fehlerprotokoll der Erweiterung (`mail-cards-debug.log`, Fehler,
  die unser Code selbst abfängt): Prüfung „Fehlerprotokoll …“ nur Warnung, je
  Meldung eine Zeile `PROTOKOLL  …`, Bug „Tests: Fehlerprotokoll – …“.
  Meldungen werden ohne wechselnde Teile (Profil, Temp-Pfade, Kennung der
  Erweiterung) verglichen; Zeilen aus dem Update-Test trägt `release.sh` über
  `ci-waechter.sh --datei` ein. Solche Bugs erst auf Done, wenn der CI-Lauf
  zum Fix mit denselben Jobs (bei „dunkel“ auch dunkel) die Meldung nicht
  mehr nennt (`ci-warten.sh`) – grüne CI allein beweist es nicht.
  Die Wochenprüfung (sonntags) prüft diesen Ablauf an den Zahlen der Woche
  und sieht sich den Code nur an, wenn er sich geändert hat.
- **Warten auf Bedingungen statt auf feste Zeiten** (Entscheidung des
  Maintainers vom 3.11.2026): neue Prüfungen nutzen die Hilfen aus `PRELUDE`
  – `bis(() => …, "was", ms)` für ein Fertig-Zeichen (Element da, Termine
  geladen, Mail dargestellt, Fenster offen; bricht bei Zeitüberschreitung mit
  Meldung ab), `ruhig(ms)` nach einer Bedienung (wartet auf Leerlauf, höchstens
  `ms`), `stabil(fn)` für „Position steht still“. Feste Pausen (`wait`) nur,
  wo bewusst Zeit vergehen soll (Doppelklick-Abstand, „bleibt offen“,
  Animationsbilder) – mit Kommentar. Bei Prüfungen auf Abwesenheit („keine
  Linie“) zuerst auf die fertig aufgebaute Ansicht warten. Am Ende eines Laufs
  stehen Gesamtdauer und die langsamsten Prüfungen, alle Gründe für `ruhig()`
  bis zur Höchstzeit und das Zeitkonto (seit 4.12.2026): je Warte-Hilfe
  (`ruhig`, `ruhig` bis zur Höchstzeit, `bis`/`until`, `stabil`, `wait`,
  `time.sleep`) Zahl, Summe und Anteil, danach je Prüfung eine Zeile
  `ZEIT  <Warten> s von <Dauer> s  <Name>  [<je Hilfe>]`.
  Frühmeldung (seit 4.12.2026): In CI-Jobs auf neon (Mac, Windows-VM) schreibt
  `halo_test.py` jede FEHLER-Zeile sofort nach
  `~/halo-nacht/ci-laufend-<Lauf>-<Versuch>.log` (von Hand:
  `HALO_FRUEHMELDUNG=<datei>`). Nur wenn `~/halo-nacht/fruehmeldung-an`
  existiert (Schalter, Standard aus; director 4.12.2026), meldet
  `tests/ci-warten.sh` damit Rot (Exitcode 1), sobald die erste FEHLER-Zeile
  da ist oder ein Job bzw. Schritt gescheitert ist, auch wenn der Lauf noch
  läuft – einmal je Lauf und Versuch, ein erneuter Aufruf wartet aufs Ende.
  Ohne die Datei Rot wie bisher erst nach Ende des Laufs. Der Lauf läuft in
  jedem Fall zu Ende.
  Geänderte Prüfungen vorab (seit 4.12.2026, Werkzeug, keine Pflicht):
  `python3 tests/geaenderte_pruefungen.py [--basis origin/main]` nennt die
  neuen und geänderten Prüfungen eines Stands (Abschnitt samt Vorbereitung,
  dazu Prüfungen, die eine geänderte Hilfe nennen; PRELUDE oder `check()`
  geändert heißt voller Lauf), den Ausdruck für `--only` und die Läufe für
  Mac, Windows-VM und Linux/ESR (gezielter GitHub-Lauf); nennt eine davon
  Farbe, Schatten, Licht oder Kante, auch dunkel.

Zum Ausprobieren im echten Profil: `./install.sh` (Thunderbird vorher beenden).
Das betrifft das echte Profil des Nutzers – nur auf ausdrücklichen Wunsch.

## Prüfzweig `pruef/<name>` (Probe vom 9.11.2026, grün)

Wer Thunderbird-Änderungen vor dem Push auf `main` absichern will (Cloud, Laptop, Sitzungen ohne Zugriff auf neon), pusht sie
zuerst auf einen Zweig `pruef/<name>` (z. B. `pruef/probe-20261109`), nie mit Force. Dort laufen nur `changes`, `linux`
(Release, Beta, ESR) und `statisch` auf GitHub-Runnern, etwa 17 bis 20 Minuten; `mac`, `windows` und `windows-github` werden
übersprungen und belegen neon nicht (`if:`-Bedingungen unverändert, sie verlangen `main` bzw. `workflow_dispatch`). Bei Grün
kommen die Commits nach `main` (Fast-Forward oder Rebase, kein Force), danach wird der Zweig auf GitHub und lokal gelöscht
(`git push origin --delete pruef/<name>`). Nicht getestet wird dort: macOS, Windows und der Dunkelmodus der Mac-Jobs; diese
Prüfung läuft erst mit dem Push auf `main`. Ausnahme: der Tageszweig `pruef/tagesroutine-<datum>` bekommt abends einen Lauf auf Mac hell und Windows
(`docs/testrechner.md` „Abendlauf des Tageszweigs“). Es gelten dieselben Push-Sperren wie für `main` (01:30–09:00, ab 23:00 keine
Codeänderung); Release und `release.sh` bleiben ausschließlich auf neon.

## Animationen messen: fester Bildtakt (`imTakt`, 18.11.2026)

Prüfungen, die den Verlauf einer Animation beurteilen (kein Sprung, kein Ruck, Endplatz), messen Bild für Bild im festen
Takt von 60 Hz: `imTakt(dauer, jeBild)` aus `PRELUDE` löst jedes Bild selbst aus (`windowUtils.advanceTimeAndRefresh`), die
Uhr der Animation läuft je Bild genau 16,7 ms weiter. So sieht jede Messung dieselben Bilder, gleich wie schnell der Rechner
ist. Anlass: unter xvfb braucht ein Bild der Mail-Seitenleiste je nach CI-Läufer 35–95 ms (Bildabstand in Echtzeit = Aufbauzeit),
von 250 ms Animation blieben 3–8 Bilder, und einzelne Lastbilder ließen Sprünge erscheinen, die es nicht gab
(Auswertung `~/halo-berichte/2026-11-18-flackern.md`). Aufruf direkt nach dem Auslöser (Klick), währenddessen kein
`ruhig()` und kein Warten auf `requestAnimationFrame`. Die Aufbauzeit je Bild (Rückgabe) ist nur Auskunft.
Umgestellt: „Seitenleiste (Mail): Ein-/Ausblenden ohne Ruck“ und (19.11.2026, in der Windows-VM auch auf früher grünen Ständen 10/10 mit ausgefallenen Bildern) „Seitenleiste Adressbuch: Ein-/Ausblenden ohne verlorene Bilder …“. Nur für Prüfungen, die Bilder zählen; die Today-Pane-Prüfung
bleibt in Echtzeit (Maintainer 18.11.2026, über neon: „imTakt nur bei Prüfungen, die Bilder zählen, nicht bei der
Today-Pane“). Sie misst seit 21.11.2026 den Sprung je Bild an der Zeit dieses Bildes (Zeitstempel von
`requestAnimationFrame`, mit dem auch die Animation rechnet): höchstens der Weg, den die Bewegungskurve in dieser Zeit
zulässt (bei 60 Hz 46 statt früher 140 px), dazu die Neuanordnung je Bild (`windowUtils.framesReflowed`, auf jedem Rechner
gleich). Der Takt in Echtzeit (`medianFrameMs`) ist nur mit Grafikkarte ein Fehler; ohne (xvfb, `layerManagerType`
„WebRender (Software)“) schwankt die Bildzeit mit der Last zwischen 17 und 150 ms. Diese Ausnahme gilt nur außerhalb
von macOS (Entscheidung Fable 25.11.2026, `ENTSCHEIDUNGEN.md`); ohne sie verlangt die Prüfung zusätzlich wieder, dass kein
Bild um die halbe Breite der Pane springt (`maxJump < start/2`).
Weitere Prüfungen erst umstellen, wenn sie nachweislich an ausgefallenen Bildern scheitern. Wer nur
prüft, ob Animationen gleichzeitig laufen, nimmt eine Stichprobe je Bild (`requestAnimationFrame`) statt einer festen Pause.

## Datumsreihe (`.github/workflows/datumsreihe.yml`)

Eigener Lauf unter Linux auf GitHub (Plan Prüfzeit Nr. 8, Fable 4.12.2026 im Auftrag des Maintainers): führt die Prüfungen mit Kalender-, Termin- und Fristbezug mit verstellter Uhr an sieben Grenztagen aus (Monatsletzter, Monatserster, 31.12., 29.2., Beginn und Ende der Sommerzeit, Sonntag). Start nur von Hand (`gh workflow run datumsreihe.yml --ref <zweig>`); belegt neon nicht. Je Grenztag vier Jobs (`--teil k/4`, Job `teile` wie in `test.yml`) mit je höchstens 12 Min.: Die verstellte Uhr trifft auch den Runner von GitHub, bei Daten Monate voraus riss er lange Läufe ab (Lauf 50763769033; Begründung im Kopf des Workflows). Bei der Zeitgrenze steht die hängende Prüfung in der Zeile „Abbruch durch Signal …, laufende Prüfung …“. Rot wird wie rote CI behandelt: Ursache belegen, beheben, nie die Prüfung abschwächen.
