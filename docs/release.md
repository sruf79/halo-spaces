# release.md

Release in voller Länge (Ablauf, Marke, Hotfix, `publish.sh`, Bericht, Issues, Store), aus `AGENTS.md` ausgelagert (9.11.2026). Vor jedem Release lesen; `release.sh` und `publish.sh` nur auf neon.

## Höchstens zwei Releases pro Tag

**Höchstens zwei reguläre Releases pro Kalendertag:** das Release der Nacht (Zuerst-Release) und das Morgen-Release am Ende der CI-Runde des Nachtlaufs (Maintainer 16.12.2026 „ja“ auf Fable R2, `ENTSCHEIDUNGEN.md`; es ersetzt das Tag-Release um 13:00, das vom 3.12. bis 16.12.2026 galt) (im Volldampf Zwischen-Releases nach Abschnitt „Volldampf“). Was nach dem Morgen-Release fertig wird, wartet auf den nächsten Nachtlauf. Notfall-Release nur bei einem schweren Fehler bei Nutzern. (Herkunft der Grundregel „höchstens ein reguläres Release pro Tag“: Freigabe des Maintainers vom 9.11.2026, Wortlaut in `ENTSCHEIDUNGEN.md`; gilt zusätzlich zu „Wann“ unten. Herkunft der Probe: Maintainer 30.11.2026 „Fable soll das überprüfen und entscheiden. Seine entscheidung gilt dann auch für den neuen 24h-ablauf“, Bericht `~/halo-berichte/2026-11-30-release-entscheidung-fable.md`.)

## Morgen-Release (seit 16.12.2026, statt Tag-Release)

Herkunft: Maintainer 16.12.2026 „ja“ (über den director) auf R2 im Bericht `~/halo-berichte/2026-12-16-fable-ablauf-analyse.md` Abschnitt 6; Wortlaut in `ENTSCHEIDUNGEN.md`. Hebt Fable 30.11.2026 „Kein zweites Release in der Nacht“ auf.

1. **Wann:** Der Nachtlauf veröffentlicht am Ende seiner CI-Runde (`tests/nachtlauf-auftrag.md` Schritt 4 b) ein zweites Mal, wenn in dieser Nacht schon das Zuerst-Release hinausging. Das Zuerst-Release zu Beginn der Nacht bleibt.
2. **Inhalt:** seit dem Release der Nacht mindestens **drei** Commits mit Produktcode (`extension/`, `chrome/`) auf `main`.
3. **Tests unverändert:** Linux, Mac und Windows für diesen Stand grün (Push-Lauf und Windows-Lauf der CI-Runde), Update-Test, Testmarke, `NUR_CI=1`. Nie `SKIP_TESTS`, nie Hotfix, nie eine Marke von Hand.
4. **Zeit:** spätester Beginn 08:15 (README-Commit, `release.sh`); sonst nimmt die nächste Nacht den Stand mit, ohne Nachholen am Tag.
5. **Höchstens zwei** reguläre Releases je Kalendertag. Nach einer Nacht ohne Release gibt es kein Morgen-Release, sondern höchstens ein Release unter Tage (unten).
6. Bericht: Zeile „Morgen-Release: <Version> | entfällt – <Grund>“ unter „## Release“ im Nachtlauf-Bericht.

Entfallen mit dem Tag-Release (16.12.2026): Tag-Release um 13:00 (`tests/release-unter-tage.sh --tag`, Vorprüfung `--tag --vorab`, Tag-Release-Runde der Tagesroutine), Mac-Lauf vorab (RAS5Y), die Sperre des Mac mini 12:00 bis 16:00 (`mac_frei_bis` in `tests/lauf-hilfen.zsh`), die Übernahme-Pause 11:30 bis 16:00 und der Tag-Release-Vorrang ab 12:30 (15.12.2026).

**Urteil „Release JA“ erzeugt sofort einen Termin** (Maintainer 9.12.2026, `ENTSCHEIDUNGEN.md`): Sobald ein Urteil „Release JA“ vorliegt (`~/halo-nacht/release-urteil.txt`, gesetzt von `tests/release-unter-tage.sh`), trägt neon ohne eigenen Auftrag sofort einen Termin in `termine.txt` ein: Wer neon, Text „Release unter Tage starten (tests/release-unter-tage.sh), Urteil JA <Uhrzeit>“, Zeit der nächste freie Start, spätestens 22:00. Absage nur durch den director, ausdrücklich und mit Grund.

## Volldampf und Zwischen-Release

**Entfallen** (Maintainer 20.12.2026: Zwischen-Release im Volldampf und Eil-Release des directors, Schritte 8 und 9, entfallen; auch im Volldampf nur Release der Nacht, Morgen-Release und Release unter Tage auf Urteil des directors). Wortlaut und Verlauf der früheren Regeln (17.11. bis 21.11.2026): `docs/entscheidungen/2026-11.md`.

## Release unter Tage nach fehlgeschlagenem Nachtlauf

Maintainer 15.11.2026 (Wortlaut in `ENTSCHEIDUNGEN.md`): „der direktor soll bitte ab sofort bei fehlgeschlagenen
nachtläufen selbst entscheiden, ob die commits und änderungen des fehlgeschlagenen nachtlaufs so wichtig sind dass
diese aufgrund des fehlgeschlagenen nachtlaufs einen release unter tage rechtfertigen“; dazu: „wenn der
fehlgeschlagene release des nachtlaufs wichtig genug ist damit es am tag dennoch released wird sollte der wunsch
des direktors im morgenbericht stehen damit ich es weiss“.

- **Nachtlauf** (ohne Release): eine Zeile im Bericht unter „## Release“, feste Anfangsworte für den Morgenbrief:
  `Release unter Tage: Wunsch ja – <Grund>` bzw. `Release unter Tage: Wunsch nein – <Grund>`. Er löst nichts aus.
- **Tagesroutine**, nur erste Plan-Runde: `tests/release-nachtlauf-gescheitert.sh` (ohne Sprachmodell) meldet
  `ja <Grund>` (Bericht „Kurz:“ mit „kein Release“, oder kein Release an dem Tag trotz Thunderbird-Änderungen) oder
  `nein <Grund>`. Bei „ja“ entscheidet der Director endgültig nach den Kriterien unten, begründet in Bericht und
  Plan-Datei (Abweichung vom Wunsch mit Grund) und veröffentlicht nur über `tests/release-unter-tage.sh` (Ablauf
  Schritt für Schritt: `tests/tagesroutine-auftrag.md` „Release unter Tage“).
- **Bedingungen unverändert, vom Skript erzwungen:** 09:00–22:00, höchstens ein Release unter Tage am Tag, nur nach einer Nacht ohne Release (das Skript erzwingt es), nichts belegt
  (Runner.Worker, Testlauf, andere Sitzung, Ungespeichertes, Nachtlauf), lokale Commits über `origin/main` ohne
  Thunderbird-Änderung, README-Commit „What's new in x.y.z“, Notizdatei; dann `NUR_CI=1 ./release.sh` (Marke nur
  bei vollständig grüner CI samt Windows, keine eigenen Tests als Ersatz) und `./publish.sh`. Rot oder Marke fehlt:
  kein Release, Grund im Bericht, Eintrag „Tests: …“ (vorhanden oder neu).
- **Morgen-Release** (oben): gibt es nur nach einem Release der Nacht; das Release unter Tage nur nach einer Nacht ohne
  Release. Beide schließen sich damit aus.

### Release am Tag: Kriterien

Eine gemeinsame Liste für alle Releases am Tag: den Wunsch des Nachtlaufs („Release unter Tage: Wunsch …“), die
Entscheidung der Tagesroutine über das Release unter Tage. Maintainer 21.11.2026 (`docs/entscheidungen/2026-11.md` „Director statt Wortliste
für Zwischen-Releases …“): „Ansonsten folge ich den fable Empfehlungen“; die Liste ist die geschärfte Fassung aus dem
Bericht `~/halo-berichte/2026-11-21-director-zwischenrelease.md`.

**Ja** nur, wenn mindestens ein Commit seit dem letzten Release unter `extension/` oder `chrome/` einen Fehler behebt,
**den es in der zuletzt veröffentlichten Version gibt**, und der Fehler eines davon ist:

1. Absturz, Datenverlust, hängende oder unbenutzbare Oberfläche;
2. Mail-Grundfunktion gestört (lesen, schreiben, senden, suchen, Ordner, Konten, Anhänge);
3. Sicherheit oder Datenschutz;
4. ein Bedienelement oder eine Anzeige ist für alle Nutzer einer Plattform blockiert, oder derselbe Fehler wurde von
   mehreren Nutzern unabhängig gemeldet (Maßstab vom 13.11.2026).

**Nein** (allein kein Grund): eine Einzelmeldung mit kleinem Fix, auch mit „(GitHub #n)“ (ein „(GitHub #n)“ allein
genügt nie, Maintainer 21.11.2026, auch nicht für das Release unter Tage); Tastenkürzel, Optik und Design-Feinheiten;
neue Funktionen; Ablauf-, Doku-, Test- oder Code-Aufräum-Änderungen; Fehler, die es in keiner veröffentlichten Version
gab; Unfertiges oder Arbeit, die auf einem Paketzweig wartet (Lichtschein und Kachel nur zusammen, `ENTSCHEIDUNGEN.md`
14.11.2026). **Im Zweifel nein:** der nächste Nachtlauf veröffentlicht ohnehin.

Grenzen: Ein Release am Tag läuft immer mit vollen Tests samt Windows und Testmarke (`NUR_CI=1 ./release.sh` über
`tests/release-unter-tage.sh`); nie `HOTFIX`, `SKIP_TESTS`, `FORCE_TESTS` oder eine Marke von Hand. Das
**Notfall-Release** (`notfall-release.yml`, Hotfix) verordnet und startet allein der Maintainer (21.11.2026: „Ich alleine
sollte die Notwendigkeit eines Notfall releases verordnen.“); kein Director und keine Sitzung löst es aus oder verordnet
es, ein Director darf im Bericht nur auf einen möglichen Notfall hinweisen.

### Zwischen-Release: Urteil des Directors (entfallen 20.12.2026)

Entfallen mit dem Zwischen-Release (siehe oben); Wortlaut vom 21.11.2026: `docs/entscheidungen/2026-11.md` „Director statt Wortliste für Zwischen-Releases …“. „Release am Tag: Kriterien“ oben gilt weiter für das Release unter Tage.

## Release aus eigenem Worktree (Umbau P5, Probebetrieb)

Maintainer 27.11.2026 „ja ja“ (Sammelfrage S5, `ENTSCHEIDUNGEN.md`). Standard bleibt der Aufruf in `~/halo-spaces` auf `main`;
der neue Weg nur mit dem Schalter `HALO_RELEASE_WORKTREE=1`, bis ein Release aus dem Worktree gelang (Stufe C).
- `zsh tests/release-worktree.zsh anlegen <version>`: `git fetch`, Worktree `~/halo-release-<version>` (Zweig `rel/<version>`,
  Upstream `origin/main`) auf `origin/main`, `repo.conf` kopiert; `~/halo-spaces` bleibt unberührt, dessen lokale Commits
  und Ungespeichertes kommen nicht mit. Dort README-Commit, dann `HALO_RELEASE_WORKTREE=1` vor `release.sh`, `publish.sh`
  bzw. `tests/release-unter-tage.sh`.
- Mit Schalter prüfen alle drei `tests/release-worktree.zsh pruefen` (eigener Worktree, nicht `main`, Upstream `origin/main`,
  darüber nichts für Thunderbird, nichts Ungespeichertes; `publish.sh` erlaubt nur die Release-Dateien) statt „Zweig main“;
  `publish.sh` pusht über den Upstream. Unverändert: Testmarke, `NUR_CI`, Windows, Zeitfenster, Push-Sperre, Grenze der Releases je Tag (Abschnitt „Höchstens zwei Releases pro Tag“).
- Ohne Schalter (Standardweg im Hauptordner) bricht `release.sh` und `publish.sh` ab (`tests/release-worktree.zsh haupt`), wenn über `origin/main` lokale Commits mit anderen Dateien als `README.md` liegen (oder `origin/main` nicht in `HEAD` ist): sie würden ungeprüft mitveröffentlicht. Erst pushen und CI abwarten oder im Worktree arbeiten.
- Prüfung (Wegwerf-Repo, Attrappen für gh und curl, kein Netz): `zsh tests/release_worktree_test.zsh`.

## Rote Änderung auf einen Nebenzweig (Maintainer 18.11.2026)

Ist eine Prüfung für ein Release rot, wird erst belegt, ob es eine Regression ist (Wiederholung, Gegenprobe mit dem letzten Release, Bisect). Ein belegter, sauber trennbarer Verursacher (Revert ohne Konflikte, Funktion und Test zusammen) kommt auf einen Nebenzweig; der Rest wird als neuer Stand mit voller CI, Windows und neuer Testmarke veröffentlicht, README und Notizen werden neu geschrieben, ein Board-Eintrag hält die Wiederaufnahme fest. Steht der Fehler schon im letzten Release oder hängt er an der Umgebung, wird er mit `check(…, bekannt=True)` samt Board-Eintrag festgehalten oder behoben. Je öfter derselbe Commit rot wird und auf einem Nebenzweig landet, desto höher das untersuchende Modell, immer mit Skill `systematic-debugging` (1. Opus, 2. und 3. Fable nach den Grenzen aus „Rot bleibt rot“ in `docs/neon-sitzung.md` Schritte 0–6, danach Übergabe an den Maintainer). Nie die Sperre umgehen.

Jede Rücknahme eines Commits wegen einer roten Release-CI ist ein Nebenzweig-Fall, auch wenn danach der Rest veröffentlicht wird und das Release also nicht mehr gesperrt ist (19.11.2026, Bericht `~/halo-berichte/2026-11-19-rot-regel.md`). Sie läuft immer über `zsh tests/rot-nebenzweig.sh --lauf <Lauf-ID>` (bzw. `--pruefung "<Name>"`), nie von Hand: Das Skript ordnet die roten Prüfungen dem Commit zu, der sie in `tests/halo_test.py` ändert (genau einer, sonst `ZWEIFEL` und nichts zurückgenommen; mit belegter Ursache `--commit <Hash>`), nimmt ihn auf main zurück, legt ihn als eigenen Commit auf `pruef/rot-<Karte>` (ohne Karte `pruef/rot-<Hash>`; `tests/aufraeumen.sh` lässt den Zweig stehen, bis er nach main zurückkommt), zählt ihn mit `rot_eintragen` (Schlüssel Board-Karte, ersatzweise `patch:<git patch-id>`, ältere Hash-Zeilen zählen mit), schreibt die Notiz an die Karte, setzt sie auf Todo (eine Karte mit Status „Pausiert“ behält ihn, nur Notiz und Zeile „HINWEIS“) und gibt „Modellstufe: …“ aus; `--probe` zeigt nur. Danach meldet `tests/nachtlauf.sh` neue Zweige `pruef/rot-*` mit der Modellstufe an neon und warnt im Bericht vor Reverts der Nacht ohne Zählerzeile; die Tagesroutine plant die Untersuchung als ersten Eintrag, auch nach einem Release. Test: `zsh tests/rot_nebenzweig_test.zsh`.

## Pull Requests nach dem Release schließen

Nach dem Schließen der Issues ruft `publish.sh` `tests/pr-schliessen.sh <version>` auf: Es schließt nur
offene PRs mit Eintrag in `tests/pr-freigaben.txt`, deren Issue-Fix „(GitHub #n)“ im Release liegt
(Dank-Kommentar, kein Merge), verschiebt die Zeile nach `tests/pr-freigaben-erledigt.txt` und committet
beide Listen lokal (der nächste Push nimmt sie mit). Alles andere (nicht in der Liste, ohne Issue,
„hold“, schon zu, Kandidaten mit „Closes #n“) steht nur im Bericht; Fehler stehen dort als „FEHLER“ und
halten das Release nicht auf. Probe ohne Änderung: `./publish.sh --trocken x.y.z` bzw.
`zsh tests/pr-schliessen.sh x.y.z --trocken`; Test ohne Netz: `zsh tests/pr_schliessen_test.zsh`
(Entscheidung vom 9.11.2026, `ENTSCHEIDUNGEN.md`).

## Board nach dem Release (Maintainer 18.11.2026; Schließweg 20.12.2026)

Auftrag des Maintainers (18.11.2026): „bitte hier einen opus oder fable agenten einen automatismus für das
automatische schliessen von tasks nach einem release erstellen lassen“. Seit 20.12.2026 ein **Schließweg mit zwei
Schritten, einer Frist und einer Stelle je Ausgang**: Kein Zweifel bleibt ohne Status; das Skript schließt nur Belegtes,
Urteile fällt der Entscheid-Schritt, Überfälliges der director (ersetzt die Regel des directors vom 3.12. „Zweifel nie
automatisch schließen“; M1 bis M3 mit Wortlaut des Maintainers in `ENTSCHEIDUNGEN.md`).

**Schritt 1, ohne Claude:** Als letzten Schritt ruft `publish.sh` `tests/board-nach-release.zsh <version>` auf (alle
Release-Wege enden dort: Nachtlauf, Release unter Tage, Zwischen-Release). Es liest das Board einmal und prüft **alle**
offenen Einträge gegen **alle** Releases bis `v<version>`, mit einer Zuordnung für alle Status (director 27.12.2026 nach
der Fable-Prüfung, Maintainer 27.12.2026 „wir brauchen hier endlich eine lösung, das muss absolute priorität haben“ und
„ja aber warum so lange warten?“): Commit-Hash in einem „committet“-Absatz, sonst derselbe Patch (Patch-Tabelle bis zum
Release und bis `origin/main`), sonst genau derselbe Betreff; Hashes aus anderen Absätzen nur bei „Wartet auf Prüfung“,
nie bei Todo; dazu „(GitHub #n)“ im Commit gegen „GitHub #n“ im Titel. **Automatisch geschlossen** wird nur über einen
„committet“-Hash, denselben Patch oder „GitHub #n“, nie über den Betreff oder Hashes anderer Absätze (die gehen in den
Entscheid). Das Skript setzt nie „zurück auf Todo“. Unberührt bleiben „Wartet auf OK“, „Pausiert“, „Fehlgeschlagen“ und
Einträge mit Abnahme-Urteil Rest oder Mangel (die nimmt der Bau; steht ein solcher auf „Wartet auf Prüfung“, Entscheid).

| Fall | Ausgang | Wer |
|---|---|---|
| Commit in einem Release, nichts offen | Notiz „erledigt in vX.Y.Z (<Hash>), automatisch geschlossen“, Done (archiviert) | Skript |
| Design, „zur Abnahme“ ohne Urteil | „Wartet auf Prüfung“ (die Abnahme je Lauf nimmt ihn) | Skript, dann designer |
| Abnahme-Urteil Rest oder Mangel | kein Zweifel; „In Progress“, für den Bau wählbar | Bau-Lauf |
| Reihe n/m, Schritt im Release | Notiz „Schritt n in vX.Y.Z enthalten“, „Wartet auf OK“ (Titel „Tests: …“ sind nie Reihen) | Skript, dann Maintainer |
| Alle Commits auf main (auch als gleicher Patch oder Betreff), noch kein Release | „wartet auf Release“ („In Progress“ wird „Wartet auf Prüfung“) | Skript |
| Commit nur auf einem Zweig (oder „committet“ ohne Hash) | „wartet auf Zweig“, nach 7 Tagen (`BNR_ZWEIG_TAGE`, ab Statuswechsel) Entscheid | Skript, dann Lauf mit Claude |
| Gleicher Betreff im Release, aber anderer Patch | Entscheid-Schritt (Schritt 2) | Lauf mit Claude |
| „Wartet auf Prüfung“ ohne „committet“-Absatz, nur andere Hashes: Commit auf main → „wartet auf Release“, sonst Commit nur auf einem Zweig → „wartet auf Zweig“, sonst nur ein Release-Stand → Entscheid | wie links | Skript, dann Lauf mit Claude |
| Klammer, alle Teile archiviert | Notiz „alle Teile erledigt, automatisch geschlossen“, Done | Skript |
| Rest, Teil-Fix, Todo trotz Commit, Revert ohne Vermerk, neuere Arbeit nicht auf main | Entscheid-Schritt (Schritt 2) | Lauf mit Claude |
| „Wartet auf Prüfung“ ohne einen der Ausgänge oben (Auffangnetz, auch mit vermerkter Rücknahme) | Entscheid-Schritt (Schritt 2) | Lauf mit Claude |
| Zweifel älter als 3 Tage | AUFTRAG an den director mit Liste, je Eintrag und unverändertem Text einmal | director |

Die Summenzeile endet auf „Wartet auf Prüfung gesamt n, davon ohne Ausgang m“ (m aus dem Export gegengezählt; m > 0 ist
ein Fehler des Skripts und geht als Meldung an neon). „wartet auf Release“ und „wartet auf Zweig“ sind eigene, gezählte
Ausgänge.

**Frist** 3 Tage (`BNR_FRIST_TAGE`; M3, Maintainer 20.12.2026), auch für die Abnahme. **Stand-Datei**
`~/halo-aufgaben/board-offen.tsv` (`HALO_BNR_STAND`), bei jedem echten Lauf neu geschrieben, je Eintrag ohne Ausgang
eine Zeile `<id> <abnahme|entscheid> <seit> <Grund> <Hash> <Titel>`; `seit` bleibt aus dem vorigen Lauf. Der
Morgenbrief nennt „Board: n Einträge warten auf Entscheid, m auf Abnahme“ und je Zeile über der Frist „Überfällig seit
<Datum>: <Titel> – <Grund>“. `~/halo-aufgaben/board-nach-release-zweifel.md` bleibt reines Protokoll. Board nicht
lesbar oder Schreiben gescheitert: nichts bzw. nur Fehlendes, Meldung an neon (`an_neon`); das Release scheitert daran
nie. Idempotent. Probe ohne Änderung: `zsh tests/board-nach-release.zsh --probe x.y.z` (auch in
`./publish.sh --trocken x.y.z`); Test ohne Netz: `zsh tests/board_nach_release_test.zsh`.

**Design-Einträge zur Abnahme** (Maintainer 18.11.2026: „wir folgen den empfehlungen des opus agenten“): Steht in einer
Notiz „zur Abnahme“ und danach kein „abgenommen“ (Groß-/Kleinschreibung egal), schließt Schritt 1 nicht, sondern setzt
„Wartet auf Prüfung“; die Abnahme je Lauf (`tests/abnahme-je-lauf.zsh`, `AGENTS.md` Auswahlregel Punkt 8) urteilt. Mit
„abgenommen“ gilt der Treffer wie sonst, auch für einen Commit in einem früheren Release (Notiz „erledigt bis vX.Y.Z
(<Hash>, nach Abnahme), automatisch geschlossen“). Die frühere Abnahme nach dem Release
(`tests/abnahme-nach-release.zsh`, Maintainer 20.11.2026) ist seit 20.12.2026 gelöscht.

**Schritt 2, Entscheid (Aufräumen nach dem Release;** Maintainer 21.11.2026, Sitzung neon: „wir brauchen einen
automatismus der nach jedem release erneut mit einem opus agenten durch alle einträge auf dem board geht und schliesst
was geht“, eingeengt durch M1 am 20.12.2026**):** Nach Schritt 1 startet `publish.sh` abgekoppelt
`tests/aufraeumen-nach-release.zsh --hintergrund <version>` (Zeile im Release-Bericht; `./publish.sh --trocken` zeigt
die Summe aus `--probe`). Kandidaten: nur die Einträge mit Art `entscheid` aus der Stand-Datei, jeder mit Pflicht-Urteil
und Grund im Auftrag, dazu alle offenen GitHub-Issues (Pull Requests nie); alle übrigen Einträge prüft der tägliche
Board-Durchgang. Warten: Pause `release-aufraeumen` in `pausen.txt`, 09:00–23:00, neon frei, Kontingent; höchstens 24
Stunden, nur neon belegt: läuft trotzdem. Dann Arbeitskopie am Release-Stand und Opus mit `tests/aufraeumen-auftrag.md`
(höchstens 180 Minuten, Gedächtnis `~/halo-nacht/aufraeumen-gedaechtnis.md`); Claude schreibt nur Ergebnisdatei und
Bericht, das Skript schreibt, nachdem es Board und Issues neu gelesen hat (nur Offenes, seit der Prüfung Unverändertes):
- **erledigt** nur, wenn jeder genannte Hash ein Commit auf `origin/main` ist und im Tag `v<version>` steckt (Board
  auch: derselbe Patch), keine Abnahme offen ist, ein Satz belegt, dass kein Punkt des Eintrags offen ist, und der Text
  keine Sperre („ · wartet auf …“ in der Aufwandszeile), keine Zeile „Offen:“ oder „Rest:“ und kein „Abnahme designer offen“ ohne spätere „abgenommen“ hat (director 27.12.2026): Board Notiz „erledigt in vX.Y.Z (<Hash>), Aufräumen nach Release
  …“ und Done (nie Reihen n/m, erkannt wie in Schritt 1, Tabelle „Reihe n/m“: Titel „Tests: …“ und Maße sind keine Reihen); Issue `gh issue close --reason completed` mit festem Text „Fixed in <erstes Release mit
  allen Hashes>. Thunderbird installs the update automatically. Thanks for reporting!“ (kein Text von Claude nach außen);
- **rest**: neuer Eintrag für den Rest, der alte Done; **abnahme** (auch für „gebaut, nur die Prüfung am Gerät fehlt“):
  mit Hash, geprüft wie bei „erledigt“, Notiz „committet (<Hash>), zur Abnahme: <was am Gerät zu prüfen ist>“ und „Wartet
  auf Prüfung“, damit die Abnahme je Lauf ihn als Kandidaten nimmt und Schritt 1 ihn nach „abgenommen“ schließt;
  **zurueck**: Todo mit Grund (nur dieses Urteil setzt Todo, nie das Skript in Schritt 1), aber nie, wenn im Text ein
  Commit auf main oder nur auf einem Zweig steht (Release-Stände zählen nicht; dann abgelehnt, der Status bleibt);
- **maintainer**: „Wartet auf OK“ und Ja/Nein-Frage nach `~/halo-aufgaben/aufraeumen-maintainer.md` (Morgenbrief,
  [handeln]), Notiz „Entscheidung fehlt seit <Datum>: <Frage>“;
- **offen**/**ausgelassen**: nur für Issues, nur Bericht; bei Board-Einträgen zählen sie als „Board ohne Urteil“ (der
  Eintrag kommt beim nächsten Release wieder); was danach über der Frist in der Stand-Datei steht, meldet Schritt 1 dem director.

**Ein Urteil je unverändertem Text** (director 27.12.2026): Nach jedem geschriebenen Urteil (maintainer, abnahme,
zurueck) und nach jedem Auftrag an den director steht eine Zeile in `~/halo-nacht/aufraeumen-gefragt.txt`; ein Eintrag mit
unverändertem Text (ohne die Notizen der Abläufe nach dem Release) und unveränderter Lage (Grund und Hash der
Stand-Datei; ohne Datum) kommt weder wieder in den Auftrag an Opus noch wieder zum director. **Portionen:** je 60 Board-Einträge (`AUF_PORTION`) eine Claude-Runde, alle zusammen höchstens 180 Minuten
(`AUF_DAUER`); was nicht passt, bleibt fürs nächste Release.
Schließen wegen Inaktivität bleibt bei `tests/inaktivitaet.sh` und der GitHub-Routine. Board nicht lesbar: nichts tun,
Meldung an neon; Issues nicht lesbar: nur das Board. Protokoll `~/halo-nacht/aufraeumen-nach-release.log` (geschlossene
Issues zusätzlich `aufraeumen-issues.log`), Bericht `~/halo-berichte/<datum>-aufraeumen-v<version>.md`. Test:
`zsh tests/aufraeumen_nach_release_test.zsh`.

**Verwandte Einträge nach jedem Release** (Maintainer 7.12.2026, Wortlaut in `ENTSCHEIDUNGEN.md` „Verwandte Einträge nach jedem Release suchen und schließen“, Kurzfassung in `AGENTS.md` „Aufgabenliste“): neon-board sucht nach jedem Release zu jedem erledigten Eintrag die verwandten offenen Einträge (gleicher Fehler, gleiche Stelle, gleiches GitHub-Issue). Ist deren Soll durch die Korrektur nachweislich erfüllt, schließt neon-board sie mit Verweis (Done heißt archivieren); sonst Notiz „vermutlich mit <Version> erledigt, prüfen“. Stand: beschlossen, noch nicht als eigener Schritt gebaut; bis dahin geht das „Aufräumen nach dem Release“ (oben) durch alle offenen Einträge und deckt verwandte mit ab. Beschlossen ist die engere Fassung (nur vom Release berührte Einträge); der Umbau steht aus.

## Vollständiger Wortlaut aus `AGENTS.md` (Stand 9.11.2026, vor der Kürzung)

Bei der Kürzung von `AGENTS.md` (9.11.2026, Ablauf-Analyse Stufe 5) damals unverändert hierher verschoben (historisch: seither nicht nachgeführt und teils überholt, im Zweifel gilt `AGENTS.md`, nicht dieser Block; Beispiele überholter Stellen: „keine Scrollbalken“, `git revert` statt `tests/rot-nebenzweig.sh`); nur die Überschriften stehen eine Ebene tiefer. Verweise wie „oben“, „unten“ oder „dieser Datei“ meinen das damalige `AGENTS.md`. Die Kurzfassung für jede Sitzung steht im Kern `AGENTS.md`; Wortlaute der Entscheidungen: `ENTSCHEIDUNGEN.md`.

### Release (selbstständig auf neon)

```bash
./release.sh 3.1.0              # Version, update_url, Tests hell (dunkel bei Farben), updates.json, Testmarke
./publish.sh 3.1.0 notes.md     # Sperre prüfen, commit, push, GitHub-Release, Hash- und Update-Prüfung, Bericht
```

**Wann:** Jede Sitzung darf ohne Rückfrage veröffentlichen – auch
unbeaufsichtigt nachts (Entscheidung des Maintainers vom 2.11.2026: schlechte
Releases werden mit einem neuen Update nach vorn korrigiert, Thunderbird stuft
nicht zurück). Sie entscheidet selbst, ob ihre Änderungen groß genug für ein
eigenes Release sind (z. B. ein Bug, den Nutzer spüren, oder eine neue
Funktion). Wenn nicht, bleibt es beim Commit: Der nächste Nachtlauf
veröffentlicht alle noch nicht veröffentlichten Bugs und Features
automatisch, sobald die CI dazu grün ist (Entscheidung des Maintainers vom
5.11.2026). Tagsüber (außerhalb des Nachtlaufs) veröffentlicht eine
Sitzung nur, was Nutzer gerade spüren (Fix für einen gemeldeten oder
spürbaren Bug); alles andere geht ins Release des Nachtlaufs (Entscheidung
des Maintainers vom 5.11.2026). Ablauf: Versionshinweise im `README.md` schreiben (eigener
Commit „README: Versionshinweise x.y.z“), Notizen für den GitHub-Release als
Datei (englisch, gleicher Inhalt), `./release.sh x.y.z`, bei grünen Tests
direkt `./publish.sh x.y.z notes.md`. Version: Patch für Korrekturen, Minor
für neue Funktionen. Kleine Einzelkorrekturen (Abstände, Farben, Tests)
lohnen meist kein eigenes Release. `release.sh` und `publish.sh` laufen
**nur auf neon**, nie auf dem Laptop oder in Cloud-Sessions – die
beauftragen dafür neon (nach dem Push). Ausnahme: Notfall-Release nach `docs/notfall.md`
(startet und gibt nur der Maintainer von Hand frei, nie eine Sitzung).

**Einzige Bedingung: grüne Tests.** `release.sh` schreibt nur dann die Marke
`dist/release-<version>.ok` (Version, Hash des Pakets, gelaufene Tests, ob
dunkel lief), wenn hell (und ggf. dunkel) grün waren – oder die CI denselben Stand vollständig
grün getestet hat (Linux mit Beta und `mac` im Push-Lauf, `windows` im eigenen Lauf von Hand
`ziel=windows` zum selben oder einem späteren Stand ohne Thunderbird-Änderung; Linux und `mac` grün
ohne grünen Windows-Lauf heißt kein Release; dann werden die Tests
übersprungen, solange seitdem nichts geändert wurde, was Thunderbird direkt
betrifft (`tests/ci-noetig.sh`, siehe „CI nur für Thunderbird“); `FORCE_TESTS=1` testet trotzdem). Bei einem
Testfehler setzt `release.sh` Manifest und `updates.json` zurück und bricht
ab. `publish.sh` veröffentlicht ohne passende Marke nicht. `SKIP_TESTS=1`
ist nur zum Ausprobieren – ohne Marke kein Release.
Die Sperre nicht umgehen; ist ein Test rot, erst beheben.

**Gezielte Reparaturrunde** (Plan Prüfzeit Nr. 3; Fable 4.12.2026 im Auftrag des Maintainers, Bedingungen (a) bis (d) vom designer). `release.sh` schreibt die Marke auch dann, wenn alle folgenden Punkte belegt sind:
1. Der Vorstand hat eine Vollrunde (Linux, `mac`, `windows`), in der auf Mac und Windows genau die jetzt korrigierten Prüfungen rot und alle anderen grün waren.
2. Die Reparatur ändert nur `tests/halo_test.py`, dort nur die zuvor roten Prüfungen; die Hilfen in `PRELUDE` sind unverändert, keine Prüfung kommt hinzu oder entfällt.
3. Das Paket ist bytegleich (Hash des Pakets vor und nach der Reparatur gleich).
4. Die Korrektur lockert keine Schwelle, keine Toleranz, keinen Messpunkt und keinen Messzeitpunkt. Tut sie es, gilt dieser Abschnitt nicht (Vollrunde); bei Design-Prüfungen urteilt vorher der designer. Ein Agent, der die Korrektur nicht geschrieben hat, bestätigt den Punkt im Nachtbericht.
5. Der Nachtbericht belegt mit Messung oder Bild, warum die Prüfung falsch war; „flackert“ allein genügt nicht.
6. Auf dem neuen Stand sind grün: Linux voll (alle Kanäle, alle Teile, Job `teile`) und auf Mac und Windows die zuvor roten Prüfungen (`only`); auf dem Mac hell und dunkel, wenn sie Farbe, Schatten, Licht oder Kante berühren.
7. Höchstens eine gezielte Runde je Release; ist danach wieder etwas rot, folgt eine Vollrunde.

Die Marke vermerkt „gezielte Reparaturrunde“ mit dem Vorstand und den Namen der Prüfungen. Die nächste Nacht prüft wieder alles. Fehlt ein Punkt, gilt die Vollrunde wie bisher.

Umsetzung (engineer, keine zusätzliche Regel): Der Reparatur-Commit trägt „[gezielt]“ in der Nachricht (der Push-Lauf prüft dann Linux voll ohne `mac`); danach `gh workflow run test.yml -f ziel=mac-windows -f only="$(python3 tests/geaenderte_pruefungen.py --basis <Vorstand> --regex)" --ref main` (Mac hell und dunkel, Windows) und `tests/ci-warten.sh --gezielt HEAD 9`; Release mit `GEZIELT=<Vorstand> ./release.sh x.y.z`. `tests/gezielte_runde.py` prüft die Punkte 1, 2, 3 (Inhalt des Pakets, beide Stände frisch gebaut), 6 und 7 und gibt die Zeilen der Marke aus; die Punkte 4 und 5 prüft kein Skript. Ohne die beiden Zeilen im Nachtbericht startet der Nachtlauf die Vollrunde.

**Hotfix** (Entscheidung des Maintainers vom 4.11.2026): nur auf seine
ausdrückliche Anweisung und nur für dringende Korrekturen ohne Änderung am
Aussehen `HOTFIX="<Muster der betroffenen Prüfungen>" ./release.sh x.y.z` –
testet nur diese Prüfungen (hell), die Marke vermerkt „Hotfix“; die CI zum
Push testet danach vollständig, Rot wird nach vorn korrigiert.

`publish.sh` committet nur `extension/manifest.json`, `updates.json` und ggf.
`README.md`; andere geänderte oder neue Dateien bleiben draußen (Warnung).
Danach prüft es den Download von GitHub (Hash) und die `updates.json`, die
Thunderbird über `update_url` abruft (neue Version, Hash, Download-Adresse) –
schlägt das fehl, meldet es laut „FEHLER“, Exitcode 1: dann sofort klären,
sonst bekommen Nutzer das Update nicht. Am Ende liegt ein Bericht in
`~/halo-berichte/<datum>-halo.spaces-<version>.md` (Version, Neues/Behobenes,
Tests, Veröffentlichung, Store-Upload); den Bericht im Gespräch bzw. als
Morgenbericht kurz zusammenfassen.

Zwischen `release.sh` und `publish.sh` darf nicht neu gebaut werden, sonst
passt der Hash nicht mehr (Marke und `updates.json`) und Thunderbird lehnt
das Update ab. Danach die behobenen GitHub-Issues mit „Fixed in x.y.z“
schließen (siehe unten). `store/max-version` mit neuen Thunderbird-Versionen
anheben (nach Test).
