# board.md

Aufgabenliste (GitHub-Project „halo.spaces Aufgaben“), Bilder und Apple-Vorlagen: Einzelheiten, aus
`AGENTS.md` „Aufgabenliste“ ausgelagert (Stufe 5 des Stufenplans, 6.11.2026). Die Pflichtregeln
(Board nie öffentlich, Reihenfolge eines Laufs, Status-Pflege, Grenze von fünf
begonnenen Einträgen, Zitate erst nach Zustimmung) stehen weiter in `AGENTS.md`. Wortlaute: `ENTSCHEIDUNGEN.md`.

## Neue Bugs und Wünsche, Bilder

- **Wünsche und Meldungen von Nutzern** (Reddit, Issues, E-Mail, hineinkopiert) nie sofort eintragen:
  erst Einschätzung zu Machbarkeit und Sinn mit Empfehlung, Eintrag erst nach ausdrücklichem OK des
  Maintainers (Entscheidung vom 9.11.2026). Ausnahme: von Nutzern gemeldete Bugs dürfen immer sofort
  eingetragen werden (Entwurf, Todo; Entscheidung vom 10.11.2026), Features und Wünsche nicht.
  **Bug oder Feature (Typ):** Ein Bug ist etwas, das nicht tut, was es nach Beschreibung oder nach der
  Apple-App tun soll, oder einen Fehler, Absturz oder Darstellungsfehler zeigt. Alles andere ist ein
  Feature, auch ein als Bug getarnter Wunsch („wie vorher“, anderes Verhalten gewünscht). Im Zweifel
  Feature: dann erst nach Absprache eintragen (Maintainer in neon, 10.11.2026: „ja“ zum Vorschlag).
- Eigene Bugs/Wünsche des Maintainers aus dem Gespräch sofort und ohne Rückfrage dort als
  Entwurf anlegen (ein Zitat des Maintainers darin erst nach seiner
  Zustimmung, siehe „Zitate erst nach Zustimmung“) (Typ setzen, Status Todo); Screenshots liegen in
  `~/halo-aufgaben/bilder/` mit Index `bilder/index.md` (der Maintainer schickt sie mit `halobild <name>`,
  siehe `tests/MAC-MINI.md` Abschnitt 10, und nennt im Gespräch nur den Namen). `halobild` legt sie
  im Eingang `~/halo-aufgaben/eingang/` ab; `tests/bilder-eingang.zsh` sortiert sie alle 15 Minuten
  ohne Sitzung ein (Hash geprüft, Indexzeile, Zeile in `bilder-offen.md` ausgetragen), die
  Beschreibung ergänzt eine kurze Claude-Sitzung (`tests/MAC-MINI.md` Abschnitt 18). Den Eingang
  nicht von Hand leeren; wer von Hand in `bilder/` oder `apple/` arbeitet, legt solange
  `~/halo-aufgaben/bilder-eingang.sperre` an.
  Jeder Screenshot, den der Maintainer einer Sitzung direkt ins Gespräch legt
  – auch ohne Board-Eintrag –, wird von der Sitzung automatisch und ohne
  Rückfrage an `neon-board`, ersatzweise an `neon`, übermittelt und dort unter
  einem sprechenden Namen gespeichert (Bereich, Oberfläche, Besonderheit, z. B.
  `kalender-termin-zusammenfassung-ort`), damit er später wiederzufinden ist
  (Entscheidungen des Maintainers vom 5.11.2026 und 7.11.2026, Wortlaut in
  `ENTSCHEIDUNGEN.md`; Empfänger seit 6.11.2026, siehe „neon erreichen“). Sitzungen auf neon speichern es selbst unter
  `~/halo-aufgaben/bilder/`. Alle anderen (Cloud, Laptop, iPhone, …): **das Bild als eigene Datei
  neben einer minimalen privaten Artifact-Seite** (`Artifact`, nicht freigeben; `files`: `{"name.png": "<Pfad>"}`,
  die Seite zeigt es nur per `<img src="name.png">`; Originaldatei unverändert, nicht verkleinern oder
  umkodieren; bis 15 MB je Datei, größere als Assets mit `asset: true`). **Nie als data:-URI in die Seite und nie als
  base64 in die Nachricht:** `neon-board` müsste dann die ganze Seite lesen, was rund 60.000–70.000 Tokens
  seines Kontexts belegt (Messung vom 7.11.2026, 250 KB-Seite). Die Nachricht an `neon-board` (bzw. `neon`) nennt
  Link, Dateinamen im Artifact, SHA-256, Pixelgröße und den Zielnamen. Es holt die Datei mit `Artifact`
  (`action: "read"`, `path: "name.png"`, nie ohne `path`, nicht WebFetch; speichert lokal, rund 150 Tokens),
  prüft die SHA-256 und legt sie unter `~/halo-aufgaben/bilder/` ab und vermerkt die
  Dateinamen im Eintrag. Nie über das Repo – die Bilder zeigen echte Mails.
  Bildqualität: keine feste Mindestgröße (auch kleine Ausschnitte sind in
  Ordnung); maßgeblich ist, ob die für den Eintrag entscheidenden Details
  (Schrift, Linien, Farben, Abstände) klar erkennbar sind. Das prüft die
  empfangende Sitzung sofort und sagt dem Maintainer gleich im Gespräch,
  was nicht erkennbar ist (mit Pixelgröße), und bittet um eine bessere
  Aufnahme, am besten per `halobild` (die Claude-App verkleinert Bilder
  beim Hochladen teils). neon-board (bzw. neon) prüft nach dem Speichern ebenso, meldet ein
  zu schwaches Bild an die Sitzung zurück (die es weitergibt) und vermerkt
  im Eintrag „Bild unzureichend: …“.
  Ursache klären und Lösungsidee in den Eintrag
  schreiben ist erwünscht – aber nicht mitten in der laufenden Aufgabe
  nebenbei umsetzen und auch nicht anbieten; umgesetzt wird er wie jeder
  Eintrag über die Liste (siehe „Wer die Liste abarbeitet“). Gehört der Punkt zu einem offenen Eintrag, diesen
  ergänzen statt einen neuen anzulegen.

## Apple-Vorlagen

- **Apple-Vorlagen** (Entscheidung des Maintainers vom 5.11.2026): Jeder
  Screenshot einer Apple-App (Mail, Kalender, Kontakte, Erinnerungen,
  Systemeinstellungen, …), den der Maintainer schickt, kommt automatisch
  und ohne Rückfrage zusätzlich als Vorlage für spätere Vergleiche nach
  `~/halo-aufgaben/apple/` auf neon – auch wenn er nur nebenbei im
  Gespräch auftaucht. Weg wie bei den Bildern oben (Sitzungen auf neon
  speichern selbst, alle anderen über eine private Artifact-Seite mit dem Bild als eigene Datei an
  `neon-board`, ersatzweise `neon`;
  Originaldatei unverändert, SHA-256 prüfen, Qualität prüfen und
  melden), vom Laptop mit `halobild apple-<name>` (`tests/MAC-MINI.md`
  Abschnitt 10; `tests/bilder-eingang.zsh` sortiert aus dem Eingang nach `apple/` ein und legt
  die Indexzeile an, Abschnitt 18). Name `<app>-<oberfläche>[-dunkel]`, klein, mit
  Bindestrichen (z. B. `mail-kontextmenue-mailliste`,
  `kalender-termin-popover-dunkel`); gleicher Name ersetzt die ältere
  Fassung (Index-Zeile mit neuem Datum und Hash). Je Bild eine
  Zeile in `~/halo-aufgaben/apple/index.md`: Name, App, macOS-Version
  (falls bekannt), was zu sehen ist, passende `ui_tour.py`-ids, Datum,
  SHA-256. Nie ins Repo, nie in README oder Store (oft echte Mails).
  Wer Aussehen oder Verhalten gestaltet oder prüft (Einträge aus der
  Liste, Design-Durchsicht mit `ui_tour.py`), schaut zuerst im Index
  nach einer passenden Vorlage und vergleicht damit; fehlt eine, im
  Bericht bzw. Gespräch nennen, welche Vorlage helfen würde.
- **Bildvarianten** (Freigabe des Maintainers 11.11.2026): Für neue Einträge mit sichtbarem Aussehen und ohne
  Apple-Vorlage erstellt die Tagesroutine vor dem Bauen zwei Varianten (A/B) als Bild aus dem Testprofil (keine echten
  Mails; Datei neben einer privaten Artifact-Seite, Link mit Name und SHA-256) und legt sie in den Morgenbrief; der
  Maintainer antwortet „A“ oder „B“. Apple-Vorlage und Vorschaubild vor der Veröffentlichung bleiben wie bisher.

## Bilder-Erinnerung

- **Bilder-Erinnerung** (Entscheidung des Maintainers vom 5.11.2026,
  Wortlaut in `ENTSCHEIDUNGEN.md`; gilt für jede von Hand gestartete Sitzung zwischen 08:00 und 22:00 täglich): Jede von Hand
  gestartete Sitzung, die zwischen 08:00 und 22:00 (Wiener Zeit) beginnt,
  nennt dem Maintainer in ihrer ersten Antwort die offenen Bilder aus
  `~/halo-aufgaben/bilder-offen.md` – Pflicht zuerst, optional knapp, mit
  fertigen `halobild`-Befehlen (Apple-Vorlagen mit Vorsatz `apple-`); leere Liste → nichts. Nie in
  automatischen Läufen (Nachtlauf, Wochen-/Doku-Prüfung, Rundgang,
  CI-Wächter, GitHub-Kommunikation, geplante Aufgaben). Auf neon erscheint die Liste
  beim Start (nicht aus `tests/neon-hook.sh`, Quelle des Hooks nicht geklärt); Cloud- und Laptop-Sitzungen fragen sie zu
  Beginn bei `neon-board` ab, ersatzweise bei `neon` („offene
  Bilderliste?“). Die Liste pflegt neon-board (bzw. neon, wer das Bild
  speichert): neu
  eintragen, wenn ein Eintrag „braucht Bild“, „Bild unzureichend“ oder
  „Vorlage fehlt“ bekommt; austragen, sobald das Bild gespeichert und
  geprüft ist.

## Titelanfang und Verweiszeile (Maintainer-OK 10.12.2026)

- **Titel beginnen mit einem von elf Anfängen** (Liste aus dem Bericht `2026-12-10-board-bereiche-fable.md` Abschnitt d):
  `Mail:` (mit Suche, Verfassen, Lesefenster), `Kalender:` (mit Today Pane), `Adressbuch:`, `Aufgaben:`, `Chat:`,
  `Einstellungen:` (mit Add-ons, Assistenten, Konto), `Seitenleiste:` (mit Kacheln und Licht), `Bausteine:` (Knöpfe,
  Symbole, Menüs, Dialoge, Fenster, Toolbar, Schrift), `Tests:`, `Betrieb:` (mit Ablauf und Doku), `Store:` (mit README,
  Logo, Werbung). Kein „Design allgemein“. Einträge „Ablauf: …“ für Regelvorschläge (AGENTS.md) sind Betrieb und
  bleiben so; einzelne Feinheiten nach dem Doppelpunkt. Bestehende Titel bringt neon-board einmalig mit `board.sh titel`
  auf diese Liste (Schritt 3 des Berichts).
- **Pflichtzeile beim Anlegen und bei neuen Entscheidungen:** `Überholt durch / Ersetzt: <Kurz-ID oder –>`. Wer einen
  Eintrag anlegt oder eine Entscheidung nachträgt, die einen älteren ganz oder teilweise überholt, sucht vorher einmal
  (`board.sh suche`, `board.sh liste <Stelle>`) und schreibt in den älteren Eintrag „Überholt durch <Kurz-ID>: <welcher
  Teil>“, in den neuen „Ersetzt: <Kurz-ID>, <Teil>“; ohne Vorgänger steht „Ersetzt: –“. Textzeile, kein Feld.
- **Verwandt-Zeile (Maintainer 13.12.2026 über director, „ja variante 1 und 2 bauen“):** `board.sh neu` fragt nach dem Anlegen die Häufung
  (`tests/haeufung.py --zu <id>`; Probe: `HALO_HAEUFUNG_BEFEHL`) und hängt an den neuen Eintrag die Zeile `Verwandt: <Kurz-IDs> (Häufung)`
  (Kurz-ID = letzte 5 Zeichen), ohne Treffer `Verwandt: –`, an jeden gefundenen Eintrag eine Notiz `Verwandt: <neue Kurz-ID>`. Nur Treffer des
  Skripts, kein eigenes Urteil, nur Hinweis (Gruppen für die Auswahlregel bildet der Titelanfang, `AGENTS.md` „Aufgabenliste“); scheitert die Häufung, bleibt der Eintrag angelegt (Warnung, Zeile mit `notiz` nachtragen). Auch der Sparmodus
  sortiert seit 16.12.2026 nicht mehr nach der Häufung, sondern nach der Auswahlregel (`tests/spar-aufwand.zsh`).
- **Aufwandszeile (Maintainer 11.12.2026 über director):** Jeder neue Eintrag enthält als eigene Zeile
  `Aufwand: <1–10> · Modell: Sonnet|Opus` (z. B. `Aufwand: 3 · Modell: Sonnet`). Skala: **1–2 ein Wert oder Text in einer
  Datei; 3–4 eine Stelle im Code plus Prüfung; 5–6 mehrere Dateien; 7–8 neue Funktion; 9–10 großer Umbau.** Abgegeben wird
  sie von der **veranlassenden** Sitzung (designer, orga, director …), auch wenn neon-board den Eintrag anlegt; neon-board
  schätzt nicht. Wer später Wesentliches ergänzt, passt die Zeile an. `board.sh neu` lehnt einen Text ohne gültige Zeile
  (`^Aufwand: ([1-9]|10) · Modell: (Sonnet|Opus)$`; auch 0, 11 und „klein“ nicht) ab. Die Zeile wählt das Modell
  (bis Aufwand 4 immer Sonnet, ab 5 das genannte; Auswahlregel `AGENTS.md`, Maintainer 16.12. und 20.12.2026): eine Zeile
  wie „Aufwand: 4 · Modell: Opus“ wird trotzdem mit Sonnet gebaut (Ausnahme nur rote Prüfungen); wer so eine Zeile
  anlegt oder findet, setzt sie auf Sonnet oder hebt den Aufwand auf 5, wenn Opus wirklich nötig ist. Die Runde ohne Mac nimmt
  nur offene App-Einträge (Titelanfänge: Liste `APP` in `tests/spar-aufwand.zsh`, nie Tests, Betrieb, Ablauf, Doku, Store,
  Werbung, Release), deren Zeile Sonnet ergibt. Ein Fehlversuch (rot im Gruppentest oder in der CI durch den Eintrag, Rücknahme,
  Ablehnung des designers) bekommt die Notiz „Fehlversuch n: <Grund>“ (`tests/spar-aufwand.zsh fehlversuch`), beim zweiten
  Status „Fehlgeschlagen“; „Aufwand + 2, nie wieder automatisch“ entfällt (20.12.2026). Hat der Eintrag eine offene Abhängigkeit, steht hinter der Zeile
  ` · wartet auf <Kennung>` (z. B. `Aufwand: 3 · Modell: Sonnet · wartet auf I6FHI`); solche Einträge nimmt die Automatik nicht. Setzen und lösen auch der tägliche Board-Durchgang
  („Täglicher Board-Durchgang“ unten) und `board.sh wartet <id> <Text>` bzw. `--frei`.
- **Mehrteilige Einträge teilen (Maintainer 12.12.2026 über director, nur Text, keine Sperre in `board.sh`):** Hat ein Eintrag mehrere unabhängig baubare Teile (eigene Abnahme, eigene Stelle, eigenes Modell), legt die anlegende Sitzung jeden Teil als eigenen Eintrag mit eigener Aufwandszeile an, Titel in der Form „<Titelanfang des Haupteintrags>: … (Teil von <Kennung>)“ (der Sparmodus erkennt App-Einträge nur am Titelanfang). Der Haupteintrag bleibt als Klammer, ohne Aufwandszeile für Bau („Aufwand: 1 · Modell: Sonnet · wartet auf <Teilkennungen>“), und geht auf Done, wenn der letzte Teil Done ist. Abnahmepunkte eines einzelnen Teils sind kein Grund zum Teilen.
- Gilt für alle, die Einträge anlegen (neon-board, designer, Sitzungen, Skill „aufgabe“); der Skill liegt außerhalb des
  Repos (`~/.claude/skills/aufgabe/SKILL.md`, Eigentum neon-board).

## Board: Adresse, Titel, gh-Befehle, Felder

- Board: <https://github.com/users/sruf79/projects/1> (Nummer `1`, Besitzer
  `sruf79`). Die Einträge sind Entwürfe im Board (Draft Issues), keine
  Issues im Repo.
- Titel auf Deutsch im Commit-Stil: `Bereich: kurze Beschreibung` (Bereich = einer der elf Anfänge, Abschnitt „Titelanfang und Verweiszeile“)
  (z. B. `Kalender: …`, `Mail: …`), Details in den Text. Einträge aus einem
  GitHub-Issue oder Pull Request enden auf „[GitHub #n]“ (z. B.
  `Kalender: Termin verschwindet beim Verschieben [GitHub #42]`, siehe `docs/github-komm.md`).
- Lokal: Zugriff über `gh` mit Scope `project` (auf neon per Homebrew, siehe
  `tests/MAC-MINI.md` Abschnitt 3; `mac-mini-setup.sh --check` prüft die Anmeldung).

```bash
gh project item-list 1 --owner sruf79 --limit 200 --format json      # lesen
gh project item-create 1 --owner sruf79 --title "Bereich: …" --body "…" --format json   # neu, liefert die id
gh project item-edit --project-id PVT_kwHODEPpks4BoBQw --id <id> \
  --field-id <Feld> --single-select-option-id <Option>                 # Typ/Status setzen
```

| Feld | Feld-ID | Optionen |
|---|---|---|
| Typ | `PVTSSF_lAHODEPpks4BoBQwzhmjN8Y` | Feature `39bb4253`, Bug `ff678ae2` |
| Status | `PVTSSF_lAHODEPpks4BoBQwzhmjN5E` | Todo `f75ad846`, In Progress `47fc9ee4`, Wartet auf Prüfung `c7ad85b1` (seit 20.12.2026, blau: gebaut und committet, wartet auf grünen Testlauf und bei Design auf die Abnahme; setzt auch der Schließweg nach dem Release für offene Abnahmen und Commits auf main ohne Release; `board.sh status <id> pruefung`), Wartet auf OK `2327eecc`, Pausiert `63db51ef` (seit 22.11.2026, grau: bewusst zurückgestellt, Grund in der Notiz; nicht planen, nicht bearbeiten, nicht schließen; `board.sh status <id> pausiert`; `board.sh neu` mit dem Titel eines pausierten Eintrags legt nichts an und nennt dessen id), Fehlgeschlagen `f069c27a` (seit 20.12.2026, rot: zweimal gescheitert, wird nicht mehr automatisch gebaut, bis die Ursachensuche ihn freigibt; `board.sh status <id> fehlgeschlagen`), Done `98236657`. Die zwei neuen Status kamen am 20.12.2026 über die Schnittstelle dazu, die Kennungen der alten blieben gleich (vorher und nachher verglichen) |

**Abfragelimit von GitHub** (Wochenprüfung W46, Freigabe des Maintainers 15.11.2026: „ja“): `board.sh`,
`ci-waechter.sh` und `ci-runde.zsh` rufen `gh` über `tests/gh-wdh.zsh` auf. Meldet GitHub ein Abfragelimit,
warten sie bis zum Reset (höchstens 15 Minuten je Pause) und versuchen es bis zu dreimal. Kommt eine Notiz oder
ein Status von `board.sh` trotzdem nicht an, landet er in `~/halo-nacht/board-warteschlange.txt` (Warnung, Exitcode
0 – nicht selbst wiederholen, sonst steht die Notiz doppelt da). Der nächste `board.sh`-Aufruf, der das Board lesen
kann, trägt ihn nach; `board.sh nachtragen` tut das gezielt und zeigt, was offen bleibt.

**Einträge bearbeiten** (laut neon-board erlaubte der Maintainer am 20.11.2026: „du darfst ab sofort für jetzt und
später immer vorhandene board-einträge bearbeiten“; Wortlaut nicht selbst geprüft): `board.sh titel <id|Muster>
<neuer Titel>` ersetzt den Titel, `board.sh text <id|Muster> <neuer Text>` den ganzen Text, nur bei genau einem
offenen Eintrag (nicht Done, nicht archiviert); Typ und Status bleiben. Titel nicht leer, einzeilig, höchstens 256
Zeichen; Text nicht leer. Der alte Wert steht vorher einzeilig in `~/halo-nacht/board-aenderungen.log` (Zeit, Befehl,
id, alter Wert, neuer Wert gekürzt auf 200 Zeichen; Umbrüche als `\n`), damit sich ein Versehen rückgängig machen
lässt. Scheitert das Schreiben, gilt die Warteschlange wie bei `notiz`; steht der Wert schon, tut der Befehl nichts.

## Fertigmachen vor Neuanfangen

Entscheidung des Maintainers vom 2.12.2026 („alles ja“, Gespräch director; Wortlaut der drei Fragen in
`ENTSCHEIDUNGEN.md`, Bewertung `~/halo-director/2026-12-02-fable-fertigmachen.md` Abschnitt 2).

- **Gleichstand:** aufgegangen in der Auswahlregel (`AGENTS.md` „Aufgabenliste“, Maintainer 16.12.2026): Gruppen mit
  Einträgen „In Progress“ kommen vor Todo-Gruppen; die Regel steht nur dort.
- **Grenze von fünf:** Insgesamt (alle Sitzungen und Läufe) sind höchstens fünf begonnene Einträge offen.
  Gezählt wird, was auf In Progress steht und dessen Arbeit noch nicht auf `main` ist (begonnen oder
  committet, nicht übernommen; Zählung nach Möglichkeit wie in `tests/board.sh` bzw. `tests/haeufung.py`, damit
  jede Sitzung gleich zählt). Einträge auf Todo, auch mit „Rest: …“, zählen nicht: ihr veröffentlichter Teil ist
  auf `main`. Veröffentlichtes, das nur auf Abnahme wartet, zählt nicht. Ausnahmen: Regel 0 und ausdrückliche
  Wünsche des Maintainers. Die frühere Grenze von drei je Sitzung entfällt (Maintainer 20.12.2026).
- **Altlast** (Maintainer 11.12.2026 über den director): Der Nachtlauf nimmt begonnene Einträge (In Progress) mit
  fertigem, nicht übernommenem Zweig von selbst zuerst (nach Regel 0), auch wenn die Übergabe sie nicht nennt;
  höchstens eine solche Altlast je Nacht, die älteste zuerst; scheitert der Rebase oder die CI, bleibt der Eintrag
  In Progress mit Notiz und wird in der nächsten Nacht nicht erneut genommen, sondern an den director gemeldet
  (`tests/nachtlauf-auftrag.md` Schritt 1a, 0b). Die Notiz beginnt mit „Altlast gescheitert <Datum>: <Grund>“; Einträge mit
  dieser Notiz nimmt 0b nie wieder.
- **Teil-Erledigtes mit veröffentlichtem ersten Teil** geht mit Notiz „Rest: …“ zurück auf Todo (z. B. „Teil in
  vX.Y.Z veröffentlicht, Rest: …“) statt auf In Progress zu bleiben; damit ist der Rest wieder planbar. Das ersetzt
  für diesen Fall den Satz „Teilweise Erledigtes bleibt In Progress mit Notiz, was fehlt“ im Wortlaut-Abschnitt
  unten (der Abschnitt bleibt als Stand vom 9.11.2026 stehen, mit Verweis hierher). Ist noch nichts
  veröffentlicht, gilt weiter „Offen: …“ (Abschnitt „Archiv“); `tests/board-nach-release.zsh` erkennt „Rest“ wie
  „offen“ und lässt den Eintrag offen.
- **Alte Abnahme-Notiz:** Mit der Notiz „Rest: …“ gilt ein früheres „zur Abnahme“ als erledigt; ein neues „zur
  Abnahme“ schreibt der designer erst, wenn der Rest fertig ist. Halter der Abnahme ist der designer (Abnahme je Lauf,
  `tests/abnahme-je-lauf.zsh`; die frühere `tests/abnahme-nach-release.zsh` ist seit 20.12.2026 gelöscht).

## Archiv und „War das schon einmal da?“

**Done heißt immer auch archivieren** (Entscheidung des Maintainers vom 12.11.2026): `board.sh status <id> done [<Hash>]`
setzt den Status und archiviert gleich mit (der Hash kommt ins Archivverzeichnis); ein Eintrag mit Status Done
und ohne Archivierung bleibt sonst im Board sichtbar. Wer den Status von Hand oder über den Cloud-Weg setzt,
archiviert im selben Zug.

**Done durch den Release-Weg** (Maintainer 18.11.2026, `docs/release.md` „Board nach dem Release“): Nach jedem
Release setzt `publish.sh` über `tests/board-nach-release.zsh` die Einträge auf Done und archiviert sie, deren
Commit-Hash aus einer Notiz „committet, wartet auf Push/CI (<Hash>)“ oder deren „GitHub #n“ im Titel (Commit
„(GitHub #n)“) im Release steckt. Deshalb den Hash immer in die „committet“-Notiz schreiben; Teil-Fixe mit
„teilweise“ im Commit kennzeichnen und offene Reste als „Offen: …“ notieren, dann bleibt der Eintrag offen;
nach dem Release mit Notiz „Rest: …“ zurück auf Todo (Abschnitt „Fertigmachen vor Neuanfangen“).
Seit 20.12.2026 bringt dieser Schließweg jeden offenen Eintrag mit Commit in einen Status (Tabelle „Ausgang je Fall“
in `docs/release.md`): offene Abnahme oder Commit nur auf main „Wartet auf Prüfung“, Reihen n/m „Wartet auf OK“, Commit
über 3 Tage nicht auf main zurück auf Todo, Klammern ohne offenen Teil Done; Zweifel stehen in der Stand-Datei
`~/halo-aufgaben/board-offen.tsv` (Morgenbrief), der Entscheid-Schritt (Aufräumen nach dem Release) urteilt über sie,
was über 3 Tage offen bleibt, geht an den director. Unberührt bleiben „Wartet auf OK“, „Pausiert“ und „Fehlgeschlagen“. Eine Sitzung setzt Done selbst nur, wenn sie belegt hat, dass der Commit in einem veröffentlichten Release steckt (Maintainer 14.12.2026, „Ein Eintrag ist erst Done, wenn sein Commit in einem veröffentlichten Release steckt?“ – „ja“, `ENTSCHEIDUNGEN.md`; `git merge-base --is-ancestor <Hash> v<Version>`).
**Abgenommen und im Release heißt geschlossen** (Maintainer 2.1.2027 zum director, Zustimmung „ja bin ich“, vom director
an neon übermittelt, `ENTSCHEIDUNGEN.md`):
1. „Ist der letzte Vermerk eines Eintrags ‚abgenommen‘ und steckt seine Arbeit im Release, wird er geschlossen, auch wenn ältere Notizen noch ‚offen‘ oder ‚noch nicht‘ sagen.“
2. „Nimmt die Abnahme einen Haupteintrag ab, gelten seine Teile als mit abgenommen, wenn sie keinen eigenen Mangel oder Rest haben.“

Dazu (director): Was nach der Abnahme als offen vermerkt wird, und Einträge mit „Ursache nicht belegt“ bleiben offen.
Zeilen „Offen:“ und „Rest:“, die älter als dieses „abgenommen“ sind, halten nicht mehr auf; das Protokoll nennt sie als
„alter Vermerk übergangen: …“. „Abnahme: Mangel“ oder „Abnahme: Rest“ als letztes Urteil hält weiter auf.

**Nachtlauf schließt nur, was im Release steckt** (Maintainer 11.12.2026): Im Schritt „Einträge abschließen“ setzt der
Nachtlauf Done und Archiv nur, wenn der Commit im Release dieser Nacht steckt (`git merge-base --is-ancestor <Hash>
v<Version>`). Sonst bleibt der Eintrag In Progress mit Notiz „committet, wartet auf Push/CI (<Hash>)“, damit
`board-nach-release.zsh` ihn beim nächsten Release schließt. Zu früh Archiviertes holt `board.sh wiederherstellen <id>
[<Status>]` zurück (Abschnitt „Archiv“).

Archivierte Einträge kommen aus der API nicht mehr in der Liste (nur einzeln per id). Deshalb schreibt
`board.sh archiv <id> [<Hash>]` vor dem Archivieren eine Zeile (Datum | id | Typ | Titel | Hash, keine Texte)
nach `~/halo-aufgaben/archiv.md` (nicht im Repo; auch der CI-Wächter schreibt sie). `board.sh suche <Begriff>`
durchsucht offene, Done- und archivierte Einträge (höchstens 10 Zeilen), `board.sh archiv-zeige <id>` holt
Status und Text eines archivierten Eintrags. `board.sh wiederherstellen <id> [<Status>]` holt einen archivierten
Eintrag zurück (Standard Todo; die API lehnt status/notiz an archivierten Einträgen ab), nimmt seine Zeile aus
`archiv.md` und vermerkt sie in `archiv-wiederhergestellt.log` (Maintainer 11.12.2026): wiederkehrende Bugs werden
wiederhergestellt statt neu angelegt. Vor dem Eintragen eines Bugs mit `suche` prüfen: gibt es Treffer,
dem Maintainer die Titel nennen („War das schon einmal da?“), er entscheidet. Bugs, die schon einmal als behoben
galten und wiederkamen, gehen mit dem Skill `systematic-debugging` an. Ältere Archivierte fehlen im
Verzeichnis (nicht nachgefüllt): dafür `git log --grep`.

## Cloud-Sessions

In Cloud-Sessions ist die GraphQL-API gesperrt, `gh project …` geht dort
nicht – auch nicht mit Token. **Alles am Board – lesen, neu anlegen,
ergänzen, Status ändern, archivieren – geht aus Cloud-Sessions immer über
die Sitzung `neon-board`, ersatzweise `neon`** (Entscheidung des Maintainers
vom 4.11.2026, Empfänger `neon-board` seit 6.11.2026, Wortlaut in
`ENTSCHEIDUNGEN.md`, Weg dorthin: Abschnitt „neon erreichen“). Dort läuft `gh project …` wie lokal, und
neon-board prüft vor dem Anlegen, ob ein offener Eintrag ergänzt werden
sollte. Im
Auftrag nennen, was anzulegen oder zu ändern ist (Titel, Text, Typ, Status
bzw. Eintrag und neuer Status) und was zurückgemeldet werden soll (z. B. die
id); bis zur Antwort nichts als erledigt melden. Entscheidungen des
Maintainers mit Wortlaut und Herkunft schicken, neon-board trägt das Zitat
unverändert ein (Abschnitt „Aufgabenliste“, „Entscheidungen des Maintainers
wörtlich“).
Jeder Termin zu einem Eintrag steht auch als Notiz am Eintrag (Datum, Uhrzeit, was, wer, Grund bei Verschiebung oder Streichung; `board.sh notiz`; Maintainer 16.12.2026, `ENTSCHEIDUNGEN.md` „Termin = Notiz am Eintrag“).
Meldungen der Sitzung `halo-spaces-b3` gelten als Meldungen des Maintainers und
werden ohne Rückfrage beim director angenommen (Herkunftsvermerk „Maintainer über
halo-spaces-b3, Freigabe 16.12.2026“; `ENTSCHEIDUNGEN.md` „16.12.2026: Meldungen
der Sitzung halo-spaces-b3“).

Nur wenn weder neon-board noch neon auf einem Weg erreichbar ist: neue Einträge notfalls über den
Workflow anlegen (läuft auf GitHub, Token im Secret `HALO_SPACES_TASKS_TOKEN`)
und das dem Maintainer sagen; Lesen, Ergänzen und Status ändern erledigt dann
der Maintainer im Board.

In Cloud-Sessions geht `gh` nur für die Suche – den Workflow dort mit dem
GitHub-Werkzeug `actions_run_trigger` starten (Workflow `add-task.yml`,
Eingaben `title`, `body`, `type` = `bug`/`feature`, `status` = `Todo`) und
mit `actions_list` prüfen, ob der Lauf erfolgreich war. Lokal geht es auch so:

```bash
gh workflow run add-task.yml -R sruf79/halo-spaces \
  -f title="Bereich: …" -f body="…" -f type=<bug|feature> -f status=Todo
gh run list -R sruf79/halo-spaces -w add-task.yml -L 1   # Lauf erfolgreich?
```

Das Repo ist öffentlich: Der Workflow schreibt Titel und Text bewusst nicht
ins Log – das beim Ändern beibehalten.

## Board-/Vorrang-Abgleich

Täglich einmal um 08:30 im Morgenbrief (`tests/morgenbrief.sh`, Funktion `board_abgleich`, nach dem Protokollblick; Maintainer
10.12.2026: „einen automatismus, damit beides täglich up to date gehalten wird“). Kein eigener LaunchAgent. Aufruf von Hand:
`zsh tests/board-abgleich.zsh` (Probe ohne echtes Board: `HALO_BOARD_DATEN=<Datei „ID<TAB>Status“>` oder `HALO_BOARD_CMD`);
Test: `zsh tests/board_abgleich_test.zsh`. Das Skript liest das Board nur (`liste`, `archiv-zeige`), **setzt nie einen Status**
und sendet nichts; die Aufrufseite meldet an den director und hängt die Protokollzeile an.

- **Done-Kandidaten** entfallen (Maintainer 20.12.2026: „Ja ich bin mit m1, m2 und m3 einverstanden“, M2): fertige
  Einträge schließt allein der Schließweg nach dem Release (`tests/board-nach-release.zsh`, `docs/release.md`).
- **Vorrang-Liste** (`~/halo-nacht/vorrang.txt`): Zeilen, deren Eintrag Done oder archiviert ist, wandern mit Datum nach
  `vorrang-erledigt.txt` (anhängen, dann atomar entfernen, Änderungszeit bleibt, Sicherung `vorrang.txt.sicherung`). Ist
  keine Board-Zeile mehr übrig oder die Datei älter als 3 Tage: Meldung „Vorrang-Liste neu sortieren“ an den director.
- **Protokoll:** eine Zeile „Board-Abgleich <Datum>: …“ im Morgenbrief-Protokoll; Board nicht lesbar: nichts geändert (Exitcode 2).
- Die Kopie nach `~/.config/halo-spaces/` (Liste `tests/sk-paare.zsh`) gibt es nur mit Satz des Maintainers; bis dahin läuft das
  Skript aus dem Repo (`tests/`).

## Stand-Zeile und Stand-Abgleich ohne Claude

Board-Pflege (Maintainer 8.12.2026, ENTSCHEIDUNGEN.md; Fable-Bericht `~/halo-director/2026-12-08-fable-board-durchgang.md`
Vorschlag 1; Bau Kette 1c 14.12.2026). Notizen werden angehängt, der Stand oben aber **ersetzt**:

- **`board.sh stand <id|Muster> "<Text>"`** setzt oder ersetzt genau EINE Zeile „Stand <TT.MM.JJJJ>: <Text>“ ganz oben im
  Eintragstext, der übrige Text bleibt unverändert (gleicher Text an einem neuen Tag: nichts geschrieben). Erkannt wird auch
  die Handform „Stand 10.12.2026 (berichtigt): …“ und „Stand 19.11.: …“. **`board.sh stand <id> --nach-oben`** holt die
  letzte solche Zeile weiter unten unverändert nach oben (so verschiebt neon-board die von Hand geschriebenen Stand-Zeilen,
  z. B. O6lHg, JIuWc, IaEAU, I6FHI, Ja6u8, JHcn8, H8rPo). Alter Text ins Änderungsprotokoll, Warteschlange wie `text`;
  bei `HALO_BOARD_NUR_LESEN` gesperrt. Test: `zsh tests/board_test.zsh` (Abschnitt 10).
- **Stand-Abgleich** `tests/board-stand.zsh`: täglich im Morgenbrief (`board_stand`, vor dem Board-/Vorrang-Abgleich) und nach
  jedem Push auf `main` (Leitstand alle 5 Min. mit `--wenn-neu`: still, solange `origin/main` unverändert ist, Stand in
  `~/halo-nacht/board-stand.main`). Liest das Board einmal (`board.sh export`, nur lesend), prüft je Commit-Kennung im Text
  (7 bis 40 Hex-Zeichen mit mindestens einem Buchstaben, echter Commit), ob sie auf `main` liegt und in welchem Release, und
  schreibt oben „Stand …: neuester Commit <Hash> auf main seit <Version> | in keinem Release; nicht auf main: …; Rest offen;
  Abnahme offen [Abgleich]“. Sagt nie „erledigt“, schließt nichts, ändert keinen Status; Board-IDs kommen nie in Commits.
  Eine Stand-Zeile von Hand (ohne „[Abgleich]“) bleibt stehen. Einträge ohne Commit-Kennung bekommen keine Zeile.
- **Auffällige** für den Board-Durchgang: `~/halo-nacht/board-auffaellig.txt` (`<id><TAB><Gründe><TAB><Titel>`): In Progress
  seit über 14 Tagen ohne Commit auf main, Datum im Titel abgelaufen, Abnahme wartet seit über 3 Tagen, Text über 5000
  Zeichen, Stand-Zeile von Hand älter als der neueste Commit. App-Commits ohne Eintrag erkennt das Skript nicht (Urteil).
- `--trocken` schreibt nichts ans Board (nur „würde: …“). Test: `zsh tests/board_stand_test.zsh`. Scharf erst mit der Kopie
  von `board-stand.zsh`, `board.sh`, `morgenbrief.sh` und `leitstand-status.zsh` nach `~/.config/halo-spaces/` (Satz des
  Maintainers).

## Täglicher Board-Durchgang

Maintainer 8.12.2026 (ENTSCHEIDUNGEN.md „Täglicher Board-Durchgang“ und „Board-Pflege“): einmal am Tag prüft Sonnet offene
Einträge, die in den letzten 14 Tagen nicht geprüft wurden, sodass das ganze Board reihum drankommt (seit 10.12.2026 je Tag
ein Thema statt der 15 ältesten, unten). Gestartet aus der
Tagesroutine (`board_durchgang`, bevorzugt in einer Lücke, sonst ab 20:00 bzw. am Ende; docs/alltagsmodus.md „Runde ohne Mac und weitere Teile der Tagesroutine“).
Skript `tests/board-durchgang.zsh`, Auftrag `tests/board-durchgang-auftrag.md`, Test `zsh tests/board_durchgang_test.zsh`.

- **Auswahl (ohne Claude):** zuerst die auffälligen, höchstens 10 (Zeile in `~/halo-nacht/board-auffaellig.txt` vom
  Stand-Abgleich oben, Grund aus Spalte 2; In Progress seit über 14 Tagen, Text über 5000 Zeichen), dann **ein Thema** statt
  „15 älteste“ (geändert 10.12.2026, director/Maintainer; Fable-Bericht `~/halo-berichte/2026-12-10-board-bereiche-fable.md`
  Abschnitt d): Themen sind die elf Titelanfänge (Mail, Kalender, Adressbuch, Aufgaben, Chat, Einstellungen, Seitenleiste,
  Bausteine, Tests, Betrieb, Store; ältere Anfänge wie „Today Pane“, „Lichtschiene“, „Ablauf“ zählen mit, ohne Treffer
  „Sonstige“). Dran ist das Thema mit fälligen Einträgen, das am längsten nicht geprüft wurde
  (`~/halo-nacht/board-durchgang-themen.tsv`, nie geprüft zuerst); seine fälligen Einträge kommen bis `BD_ANZAHL` (25)
  insgesamt, sonst „(Teil)“ und das Thema bleibt für morgen. Sonnet bekommt dazu die Übersicht aller offenen Einträge des
  Themas (`board-durchgang.zsh thema <Thema>`), um Doppeltes und „überholt durch einen neueren Eintrag“ zu sehen. Das Thema
  gilt als geprüft, wenn es ganz in der Auswahl war und jeder Eintrag ein Ergebnis hat. Done und in den letzten 14 Tagen
  Geprüfte nie. Prüfstand je Eintrag: `~/halo-nacht/board-durchgang-stand.tsv` (nicht als Notiz).
- **Sonnet** prüft erledigt, doppelt, überholt durch eine Entscheidung, hängt seit über 14 Tagen und schreibt nur eine
  Ergebnisdatei (Gruppen SCHLIESSEN, ZUSAMMENLEGEN, VERALTET, BEHALTEN, WARTET; ohne Beleg BEHALTEN). Sonnet liest nur
  (`HALO_BOARD_NUR_LESEN=1` sperrt in `tests/board.sh` jeden Schreibbefehl); das Skript schreibt nach geprüftem Beleg den
  Zusatz „wartet auf“ und löst ihn (unten). Kein Code, keine Prüfung wird gelockert.
- **Zusatz „wartet auf“** (Fable 25.12.2026 `~/halo-director/2026-12-25-fable-baubar-dauerhaft.md` Abschnitt 3, Maintainer
  25.12.2026 direkt in neon): *Freigabe ohne Claude* vor Sonnet (läuft auch, wenn Sonnet scheitert): Todo/In Progress, deren
  Zusatz nur Kennungen nennt (Komma oder „und“), von denen keine mehr offen ist und jede im Archivverzeichnis steht, oder genau
  einen Commit, der auf `origin/main` liegt → `board.sh wartet <id> --frei` und Notiz „freigegeben <Datum>: …“; nie Klammern
  („(Teil von <Kennung>)“ in einem Titel), nie anderer Text, höchstens 20 je Tag; im Bericht „freigegeben: …“ und „warten: <Zahl>,
  ohne lesbare Voraussetzung <Zahl> (häufigste Gründe)“. *Frage „jetzt baubar?“*: bis zu 25 wählbare Einträge (ohne Zusatz, kein
  „Ablauf“/„Betrieb“ am Titelanfang), neu oder mit geändertem Text (`~/halo-nacht/baubar-stand.tsv`); gesperrt wird nur mit
  wörtlichem Zitat (mindestens 20 Zeichen) aus dem Eintrag, nie Vorzug (`vorrang.txt`) oder „Kritisch: ja“ (dann Vorschlag),
  höchstens 8 je Tag: `board.sh wartet`, Notiz „gesperrt <Datum> (Board-Durchgang): <Zitat>“, Zeile „wartet“ in
  `~/halo-nacht/nicht-waehlbar.tsv`. Eine gewöhnliche Notiz am Eintrag („nicht baubar, erst nach …“) genügt, den Zusatz macht
  der Durchgang daraus. Protokoll beider Wege: `~/halo-nacht/board-durchgang-wartet.tsv`.
- **Beleg prüft das Skript:** erledigt nur, wenn jeder genannte Commit auf `main` und in einem Release-Tag liegt, ohne „Rest:“,
  ohne offene Abnahme, ohne Reihe n/m, ohne „wartet auf“ in der Aufwandszeile, nicht „Wartet auf OK“/„Pausiert“; doppelt nur,
  wenn einer den anderen nennt oder beide dasselbe „GitHub #n“ tragen. Belegtes geht als ein AUFTRAG an neon-board (Notiz mit
  Beleg, dann `board.sh status <id> done`), Liste `~/halo-nacht/board-durchgang-schliessen.txt`; das Skript setzt nie selbst
  einen Status (nur den Zusatz „wartet auf“ oben).
- **Alles andere ist ein Vorschlag** (schließen, zusammenlegen, veraltet, behalten) in `~/halo-nacht/board-durchgang-vorschlaege.txt`;
  der Morgenbrief zeigt die neuen im Bericht und meldet sie als INFO an den director (`board_durchgang_melden`), der dem
  Maintainer freitags höchstens 5 Ja/Nein-Fragen vorlegt; ohne Antwort bleibt ein Eintrag offen.
- Zählt nicht als Eintrag der Tagesroutine. Bericht `~/halo-nacht/<Datum>-board-durchgang.md`, Versuche in
  `~/halo-nacht/board-durchgang.lauf` (höchstens 2 am Tag).

## Vollständiger Wortlaut aus `AGENTS.md` (Stand 9.11.2026, vor der Kürzung)

Bei der Kürzung von `AGENTS.md` (9.11.2026, Ablauf-Analyse Stufe 5) damals unverändert hierher verschoben (historisch: seither nicht nachgeführt und teils überholt, im Zweifel gilt `AGENTS.md`, nicht dieser Block; Beispiele überholter Stellen: „keine Scrollbalken“, `git revert` statt `tests/rot-nebenzweig.sh`); nur die Überschriften stehen eine Ebene tiefer. Verweise wie „oben“, „unten“ oder „dieser Datei“ meinen das damalige `AGENTS.md`. Die Kurzfassung für jede Sitzung steht im Kern `AGENTS.md`; Wortlaute der Entscheidungen: `ENTSCHEIDUNGEN.md`.

### Aufgabenliste

Bugs und Wünsche führt der Maintainer in einem privaten GitHub-Project
„halo.spaces Aufgaben“ (Konto `sruf79`, Felder Typ = Feature/Bug und Status).
Lokal direkt über `gh project …` (siehe unten); in Cloud-Sessions immer über
die Sitzung `neon-board`, ersatzweise `neon` (Abschnitt „Cloud-Sessions“). Das Board wird nicht
automatisch geladen: erst zu Beginn eines Laufs (nach Schritt 1 der Reihenfolge unten) gezielt abrufen
(`tests/board.sh liste [Muster]` bzw. über `neon-board`). Der SessionStart-Hook auf neon lädt nur die
offenen Aufträge aus `neon-stand.md`.

- Die Liste ist die Vorlage für die Arbeit: offene Einträge berücksichtigen
  und passende Aufgaben nennen – in der Reihenfolge unten.
- **Reihenfolge eines Laufs** (Entscheidung des Maintainers vom 4.11.2026,
  abends; gilt für jede Sitzung, die die Liste abarbeitet, 5.11.2026):
  0. vor allem anderen ein Fehler, der jedes Release verhindert (rote oder
  flackernde Prüfung, die die Testmarke blockiert), auch vor Schwere und
  Bereichsfolge; Vorgehen nach AGENTS.md „Rot bleibt rot“ (Maintainer
  15.11.2026, Wortlaut in `ENTSCHEIDUNGEN.md`), 1. neue bzw. nicht gepushte Commits durchsehen (Regeln dieser
  Datei, offensichtliche Fehler), 2. erst dann die Aufgabenliste laden und
  offene GitHub-Issues/Pull Requests prüfen (siehe „GitHub-Issues und Pull Requests von Nutzern“, `docs/github-komm.md`), 3. Bugs,
  4. einfache Features, 5. zuletzt Reihen (n/m); Einträge „aus einem Guss“
  (Einheitlichkeit, vier Grundbausteine) nach den Bugs vor neuen reinen
  Funktionen (Maintainer 15.11.2026, `docs/design-vorgaben.md` 2b Punkt 4) – Einzelheiten unter
  „Reihenfolge beim Abarbeiten“ (der Nachtlauf-Auftrag wiederholt sie für
  den Lauf; bei Änderungen beide Stellen anpassen).
- **Wer die Liste abarbeitet** (Entscheidung des Maintainers vom 5.11.2026):
  Der Nachtlauf immer von sich aus. Jede andere Sitzung nur, wenn der
  Maintainer sie dazu auffordert (ganze Liste oder einzelne Einträge) – dann
  in der Reihenfolge oben, ohne weitere Rückfrage je Eintrag. Tagsüber dürfen
  so Bugs und Features umgesetzt werden: je Eintrag committen, gepusht wird
  gesammelt am Ende eines Arbeitsblocks (siehe „Testrechner“), veröffentlicht
  nur Dringendes (siehe „Release“) – Entscheidung des Maintainers vom 5.11.2026.
- **Regeländerungen wöchentlich bündeln** (Entscheidung des Maintainers vom
  5.11.2026): Ideen für Abläufe und Regeln dieser Datei sammelt jede Sitzung
  als Eintrag „Ablauf: …“ mit Status „Wartet auf OK“, statt sie gleich
  umzusetzen. Der Maintainer entscheidet dienstags in der Wochenrunde (Wochenprüfung Di 06:00); die
  freigegebenen werden dann in einem Commit übernommen. Ausnahme: Sicherheit
  und Datenschutz (sofort). Eine Entscheidung, die der Maintainer im Gespräch
  ausdrücklich trifft, gilt wie bisher gleich. Wünsche und Entscheidungen des
  Maintainers selbst zu Ablauf, Tests und Betrieb kommen seit 8.12.2026 nicht
  aufs Board, sondern in `termine.txt` und `ENTSCHEIDUNGEN.md` (AGENTS.md
  „Aufgabenliste“); das Board bleibt für die App.
- **Reihenfolge beim Abarbeiten:** zuerst alle offenen Einträge nach Bereich
  (Titelpräfix) gruppieren und auf Zusammenhänge prüfen – Doppelte
  zusammenlegen; Bugs, die ein Feature ohnehin behebt, an dieses Feature
  hängen (Notiz in beiden Einträgen). Dann **erst alle Bugs,
  danach einfache Features, zuletzt Reihen** (Bugs fixen ist in jedem Lauf
  wichtiger als neue Features): jeweils Bereich für Bereich in der Bereichsfolge (global, Mail, Kalender,
  Adressbuch, Aufgaben, Einstellungen, Chat; Schwere geht vor Bereich, Alter zählt als Zuschlag im
  Nutzen: +0,5 Stufe je volle 7 Tage seit Anlage, höchstens +1,5, gerechnet von `tests/haeufung.py` (Abschnitt
  „Alter (Skript)“, verbindlich wie die Häufung; Festlegung des Fable-Agenten vom 20.11.2026 auf Weisung des
  Maintainers, ersetzt „über 7 Tage offen rückt eine Stufe vor“ vom 11.11.2026), ausdrückliche Wünsche im Gespräch haben Vorrang; Maintainer 11.11.2026, gilt für Nachtlauf und
  Tag), kleine vor
  großen; die nächste Stufe erst, wenn in der vorigen nichts Machbares übrig
  ist; von Reihen n/m nur der nächste Schritt – steht er auf Todo und der
  vorige ist Done, ohne weitere Nennung durch den Maintainer (nur „Wartet auf
  OK“ hält an; Klarstellung vom 5.11.2026, ältere Eintragstexte mit „erst
  nach Nennung“ gelten nicht mehr). Ausnahme: Ein Feature, das
  einen Bug vermutlich mitbehebt, wird zusammen mit ihm erledigt.
  Zusammenhänge und Zusammenlegungen im Gespräch bzw. Bericht nennen.
  Die Reihenfolge in Tagesroutine, neon-Tagesarbeit und Nachtlauf bestimmt die Auswahlregel in `AGENTS.md`
  „Aufgabenliste“ (Maintainer 16.12.2026).
- Eigene Bugs/Wünsche des Maintainers (nicht Nutzerwünsche, siehe oben) aus dem Gespräch sofort und ohne Rückfrage als Entwurf anlegen (Typ setzen,
  Status Todo; ein Zitat des Maintainers darin erst nach seiner Zustimmung, siehe „Zitate erst
  nach Zustimmung“). Ursache klären und Lösungsidee in den Eintrag schreiben ist erwünscht, aber nicht
  mitten in der laufenden Aufgabe nebenbei umsetzen und nicht anbieten; umgesetzt wird er wie jeder
  Eintrag über die Liste („Wer die Liste abarbeitet“). Gehört der Punkt zu einem offenen Eintrag,
  diesen ergänzen. Jeder Screenshot, den der Maintainer ins Gespräch legt, geht automatisch an `neon-board`
  (ersatzweise `neon`) und wird dort mit sprechendem Namen gespeichert (7.11.2026); Screenshots von Apple-Apps zusätzlich als Vorlage; Bilder nie über das Repo
  (echte Mails). **Bildübergabe aus Cloud-/Laptop-/iPhone-Sitzungen (Entscheidung des Maintainers vom 7.11.2026):** Bild als eigene Datei
  neben einer minimalen privaten `Artifact`-Seite (`files`), Nachricht an `neon-board` mit Link, Dateiname, SHA-256 und
  Zielname; `neon-board` liest mit `action: "read"` und `path` (rund 150 statt 60.000 Tokens); nie als data:-URI in der
  Seite, nie als base64 in der Nachricht. Qualitätsprüfung, Namen, Einzelheiten: `docs/board.md`.
- **Bilder und Vorlagen** (Freigabe des Maintainers vom 7.11.2026, Wortlaut in `ENTSCHEIDUNGEN.md`):
  auf neon unter `~/halo-aufgaben/`: `eingang/` (unbearbeitet, `halobild` legt hier ab, wird alle
  15 Min. einsortiert), `bilder/` (Bilder zu Board-Einträgen, Index `bilder/index.md`), `apple/`
  (Apple-Vorlagen, Index `apple/index.md`, Name `<app>-<oberfläche>[-dunkel]`). Wer Aussehen oder
  Verhalten gestaltet oder prüft, schaut zuerst in den Index und vergleicht; fehlt eine Vorlage,
  im Bericht bzw. Gespräch nennen, welche helfen würde. Cloud- und Laptop-Sitzungen sehen die
  Ordner nicht und fragen bei `neon-board` (ersatzweise `neon`) nach, nie eigene Pfade. Nie ins
  Repo (echte Mails). Einzelheiten: `docs/board.md`.
- **Bilder-Erinnerung** (Entscheidung des Maintainers vom 5.11.2026): Jede von Hand gestartete Sitzung
  zwischen 08:00 und 22:00 (Wiener Zeit) nennt in ihrer ersten Antwort die offenen Bilder aus
  `~/halo-aufgaben/bilder-offen.md` (Cloud/Laptop: bei `neon-board` erfragen); nie in automatischen
  Läufen. Einzelheiten: `docs/board.md`.
- Bei Arbeitsbeginn Status In Progress; nach dem Commit Notiz mit
  Commit-Hash („committet, wartet auf Push/CI“) und Status „Wartet auf Prüfung“ (`board.sh status <id> pruefung`,
  Maintainer 20.12.2026; gepusht wird gesammelt, siehe „Testrechner“). Erst wenn der Commit auf
  `main` ist, die CI dazu grün war und er in einem veröffentlichten Release steckt (Maintainer 14.12.2026, `ENTSCHEIDUNGEN.md`): Status Done, dann archivieren. Das
  übernimmt, wer pusht und die CI prüft (Nachtlauf, Cloud-Session über
  `neon-board`, ersatzweise `neon`).
  Wird ein Commit bei roter CI zurückgenommen (`git revert`), bleibt der
  Eintrag offen mit Notiz zum Grund. Teilweise Erledigtes bleibt
  In Progress mit Notiz, was fehlt (gilt nicht, wenn ein erster Teil veröffentlicht ist: siehe Abschnitt
  „Fertigmachen vor Neuanfangen“).
- **Höchstens drei Einträge in Arbeit je Sitzung** (5.11.2026) entfällt (Maintainer 20.12.2026); es bleibt die Grenze
  von fünf begonnenen insgesamt. Am Ende eines Laufs bzw. einer Sitzung geht, woran nicht mehr gearbeitet wird und was
  nicht committet ist, mit Notiz zum Stand zurück auf Todo.
- **Entscheidungen des Maintainers wörtlich** (Entscheidung des
  Maintainers vom 5.11.2026, gilt sofort; der Wortlaut jeder Entscheidung
  steht in `ENTSCHEIDUNGEN.md`, neue Entscheidungen dort eintragen): Jede Sitzung schickt eine
  Entscheidung des Maintainers – nach seiner Zustimmung (siehe nächster
  Punkt) – an `neon-board` (ersatzweise `neon`) bzw. trägt sie selbst ein –
  mit seinem Wortlaut als Zitat und der Herkunft (Sitzung/Titel, Datum),
  keine Umschreibung. Board-Notizen zu Entscheidungen enthalten dieses Zitat
  unverändert. Ein späterer Vermerk darf eine Entscheidung nur ändern oder
  aufheben, wenn er ein neues Zitat des Maintainers mitbringt; sonst
  Rückfrage beim Maintainer. Wer Stände aus dem Board weitergibt (an
  Sitzungen oder den Maintainer), zitiert die Notiz statt sie
  zusammenzufassen; eigene Deutungen als solche kennzeichnen.
- **Zitate erst nach Zustimmung, Konzeptrunden ohne neon** (Entscheidung
  des Maintainers vom 6.11.2026, Sitzung halo-spaces-72, Wortlaut in `ENTSCHEIDUNGEN.md`):
  Während einer Konzeptrunde (Vorschaubilder, Varianten, Zwischenmeinungen)
  geht nichts an neon oder neon-board. Ein Zitat des Maintainers – auch für neue Einträge
  und Entscheidungen – übermittelt eine Sitzung erst, wenn er zugestimmt
  hat (z. B. „ja, so an neon“); dann einmal, wörtlich, mit dem Ergebnis.
  Abfragen von Informationen bei neon bzw. neon-board (Board lesen, Code-Stand, Messungen)
  gehen weiter ohne Rückfrage. Die Bildübergabe (oben) bleibt automatisch.
- Inhalte der Liste nie öffentlich machen: keine Verweise in Commits,
  README, Store-Texten oder öffentlichen Issues.

- Board: <https://github.com/users/sruf79/projects/1> (Nummer `1`, Besitzer `sruf79`), Einträge sind
  Entwürfe; Feld-IDs, `gh project …`-Befehle, Titelform und Zugang aus Cloud-Sitzungen (nur über
  `neon-board`, ersatzweise `neon`; Notweg Workflow `add-task.yml`): `docs/board.md`. Das Repo ist
  öffentlich: den Workflow nie so ändern, dass er Titel oder Text ins Log schreibt.

#### Cloud-Sessions

In Cloud-Sessions geht `gh project …` nicht (GraphQL gesperrt): **Alles am Board – lesen, neu anlegen,
ergänzen, Status ändern, archivieren – geht aus Cloud-Sessions immer über die Sitzung `neon-board`,
ersatzweise `neon`** (Entscheidung des Maintainers vom 4.11.2026, Wortlaut in `ENTSCHEIDUNGEN.md`,
Weg: „neon erreichen“). Im Auftrag nennen, was anzulegen oder zu ändern ist und was zurückgemeldet
werden soll; bis zur Antwort nichts als erledigt melden. Entscheidungen des Maintainers mit Wortlaut
und Herkunft schicken. Notweg ohne neon-board und neon und Einzelheiten: `docs/board.md`.

**neon aus der Cloud steuern:** über die Remote-Control-Sitzung `neon`
(kein SSH, kein Tailscale im Container) – Wege und Ablauf unter „neon
erreichen“. Auftrag vollständig formulieren (Zweig bzw. Commit, Befehl, Port
ab 2850, was zurückgemeldet werden soll); die Regeln aus „Testrechner“
gelten dort unverändert.

**Änderungen direkt nach `main`** (Entscheidung des Maintainers vom
4.11.2026): Cloud-Sessions arbeiten auf ihrem zugewiesenen Zweig, bringen
fertige Arbeit aber ohne Rückfrage selbst nach `main` – kein Pull Request,
kein Merge durch den Maintainer. Ablauf am Ende eines Arbeitsblocks:
`git fetch origin main`, auf `origin/main` rebasen, `git push origin
HEAD:main`; den eigenen Zweig `claude/…` stehen lassen – der Nachtlauf
löscht Zweige `claude/…` ohne eigene Commits über `main` hinaus und ohne
offenen Pull Request (Entscheidung des Maintainers vom 7.11.2026, ersetzt
das Löschen durch die Sitzung vom 5.11.2026). Dabei:

- Gesammelt pushen wie unter „Testrechner“ (je Eintrag committen, einmal am
  Ende pushen).
- Vorher die betroffenen Prüfungen über neon laufen lassen (`--only`, Zweig
  nennen), wenn neon erreichbar und frei ist; sonst ohne und das im Gespräch
  sagen. Den Volllauf macht die CI, Rot meldet der CI-Wächter.
- Push-Sperre 01:30–09:00 und ab 23:00 kein Push mit Codeänderung: wie
  unter „Testrechner“.
- Release: siehe „Release“ (nur auf neon); den Board-Status über
  `neon-board` (ersatzweise `neon`) oder den Maintainer pflegen.
