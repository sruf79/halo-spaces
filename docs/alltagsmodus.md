# Alltagsmodus: Tagesroutine, Sparmodus, Nachtlauf

Überblick über alle Zustände, Bremsen und die Aufgabenzuteilung: `docs/regelwerk-kontingent.md`.

Gilt immer, wenn **kein** Volldampf aktiv ist (`volldampf_aktiv` ≠ 0, also keine Zeile, abgelaufen, von Hand
`aus` oder Pausenmarke `volldampf-beendet.txt` bis zum freien Reset). Was Volldampf daran ändert: `docs/volldampf-regelwerk.md`.
Nach dem Ende von Volldampf am automatischen Wochenreset (Di 01:00) gilt ab dem Nachtlauf 01:30 wieder dieser Modus (Maintainer
18.11.2026: „genau und nach dem nächsten automatischen weekly limit reset kommenden dienstag um 01:30 soll wieder der reguläre
modus laufen, wo wir aber dennoch automatisch den verbrauch und die intensität permanent an unser token kontingent knüpfen und
adjustieren“): Sollkurve, Sparmodus und Modellwahl steuern Verbrauch und Intensität fortlaufend nach dem Kontingent; die
Sollkurve ist immer die 168-h-Kurve ab Di 00:00 UTC, ein freier Reset ändert sie nicht (Maintainer 23.11.2026).
Soll = Stand vor Volldampf, belegt durch Skript, `~/.config/halo-spaces/tagesroutine.conf` (Sicherungen in
`~/halo-sicherung/`), git log und `ENTSCHEIDUNGEN.md`. Zeilenangaben beziehen sich auf den Stand dieses Commits.
Zeiten in Wiener Zeit.

## Zeitplan eines Tages

Eine Quelle für die Zeiten der Stellen und Dienste; die Stellenkarten (`docs/stellen/`) verweisen hierher. Übernommen aus
der Plan-Tabelle der Umbau-Woche (`~/halo-berichte/2026-11-25-plan-tabelle.md` Abschnitt 1, Satz P2 des Maintainers
25.11.2026, Schritt K7); keine Startzeit wurde dabei geändert. Ergänzt am 30.11.2026 nach der Entscheidung von Fable im Auftrag des Maintainers („Fable soll das überprüfen und entscheiden. Seine entscheidung gilt dann auch für den neuen 24h-ablauf“): Nachtlauf veröffentlicht zuerst, Übernahme-Wächter, Tag-Release (Probe 3.–9.12.2026, seit 10.12.2026 dauerhaft und täglich).

| Zeit | Wer | Was | Fundstelle |
|---|---|---|---|
| 23:00 | alle von Hand | kein Push mit Codeänderung mehr | AGENTS.md „Den Nachtlauf nicht behindern“ |
| 00:00–01:15 | alle dauerhaften Sitzungen (`tests/sitzungen-leeren.sh`, alle 30 Minuten) | Sitzungen leeren (`/clear`), höchstens einmal je Tag und Sitzung; endet das Fenster ohne Leeren, ist das kein Fehler | `docs/sitzungen-leeren.md`; Maintainer 12.12.2026 |
| 00:45–01:14 | Sekretariat neon (CI-Wächter, 15-Min.-Takt → `vm-frisch.sh --taeglich`) | Windows-VM kalt starten, Kurztest, herunterfahren (bis zum ersten Erfolg je Tag); vorher verwaiste Test-Thunderbird beenden (unten) | Maintainer 18.11.2026, 19.11.2026 („6. ja“); `tests/ci-waechter.sh`, `tests/vm-frisch.sh` |
| 01:30 | Nachtlauf (engineer, Plan-Schritt director) | Start (LaunchAgent), zuerst verwaiste Test-Thunderbird beenden, dann `nachtlauf_warten` (CI bis 03:30, Testlauf 60 Min.). **Dann zuerst: grüner Stand auf `main` → Windows-Lauf → Release (gegen 02:20).** Ohne grünen Stand: alter Ablauf | AGENTS.md „Gemeinsame Sperren und Zeiten“; `tests/nachtlauf.sh`, `tests/vorpruefung.zsh`; Fable 30.11.2026 (`~/halo-berichte/2026-11-30-release-entscheidung-fable.md` Abschnitt 4) |
| nach dem Release bis 04:30 | Nachtlauf | Mitnehmen, Liste laden, Plan des directors, neue Einträge beginnen | `docs/testrechner.md` „Director im Nachtlauf“; Fable 30.11.2026 (`~/halo-berichte/2026-11-30-release-entscheidung-fable.md` Abschnitt 4) |
| ab 04:30 | Nachtlauf | Push, CI warten (Linux, Mac). **Kein zweites Release in der Nacht**, wenn schon eines hinausging (sonst bei Grün Release). Danach Schritt 5 wie bisher | `tests/nachtlauf-auftrag.md`, `tests/ci-runde.zsh`; Fable 30.11.2026 (`~/halo-berichte/2026-11-30-release-entscheidung-fable.md` Abschnitt 4) |
| ab 06:00 | Nachtlauf | kein neuer Designer-Unteragent mehr; vor der Fertig-Datei auf alle laufenden Unteragenten warten | `tests/nachtlauf-auftrag.md` Schritte 2a und 7 (Umbau P2 K5) |
| bis 06:30 | Nachtlauf | Schritt 5: weitere Einträge ohne Push (Fortsetzungen) | `tests/vorpruefung.zsh:59`; docs/entscheidungen/2026-11.md:30 (8.11.2026) |
| 08:00 | Nachtlauf | keine Fortsetzung mehr | `tests/nachtlauf.sh:56` |
| 08:15 | Zweig-Wächter (`tests/zweig-waechter.sh`, Halter offen) | erfasst hängende Nebenzweige, Worktrees und ungepushte Commits, nur lesend, meldet im Morgenbrief | `docs/testrechner.md` „Zweig-Wächter“; Maintainer 13.12.2026 |
| 08:30 | orga (Morgenbrief) | nur bei Handlungsbedarf des Maintainers (Vorprüfung, Maintainer 7.12.2026 „Variante a“; überfällige Entscheidungen allein nur montags) ein Bericht, eine Meldung aufs iPhone, sonst nur die Protokollzeile „Vorprüfung: kein Brief: <Grund>“; Zeilen „verbraucht/Budget“ (Nacht, Tag, Rest) und „fertig, nicht in main: n Zweige“; neu: „Release der Nacht: x.y.z um hh:mm“ bzw. „keins, Grund“ und „Tag-Release heute: möglich / nein, Grund“ | `tests/morgenbrief.sh`, Budgets in `tests/budget.conf` (Umbau P2 K4); Fable 30.11.2026 (`~/halo-berichte/2026-11-30-release-entscheidung-fable.md` Abschnitt 4) |
| 09:00 | Nachtlauf | claude hart beendet; Push-Sperre endet | `tests/nachtlauf.sh:58`; AGENTS.md „Push-Sperre“ |
| 08:45 / 09:00 | Tagesroutine (engineer, Plan-Runde director) | LaunchAgent 08:45, wartet ohne Claude bis `START` 09:00 (Mo–So) | `tagesroutine.conf` `START`, `START_WOCHENENDE`; ENTSCHEIDUNGEN.md:505 (13.11.2026 „Start am Wochenende um 09:00“) |
| 09:00–20:30 | Tagesroutine | je Runde verwaiste Test-Thunderbird beenden, dann `belegt_tag` (bis 60 Min.; in jeder 5-Min.-Warterunde mit Thunderbird mit Marionette bzw. belegtem Port als Grund erneut aufräumen); Ungespeichertes in `~/halo-spaces` hält nicht auf | `tests/tagesroutine.sh` (Umbau P2 K2, K3) |
| 09:15–11:30 | Übernahme-Wächter | darf grüne Tagesarbeit nach `main` übernehmen (höchstens 3 je Tag insgesamt) | Tempo-Regel 3 (ENTSCHEIDUNGEN.md 26.11.2026); Fable 30.11.2026 (`~/halo-berichte/2026-11-30-release-entscheidung-fable.md` Abschnitt 4) |
| 11:00 bis 11:45 | Tagesroutine (ohne Claude) | **Mac-Lauf vorab** (RAS5Y, Maintainer 14.12.2026): Push-Lauf von `main` zum Stand neu starten, wenn der Mac-Job nicht grün ist und seit dem Release mindestens drei Produkt-Commits vorliegen; höchstens zwei Starts je Tag, nur bei freiem Mac mini; Release-Bedingungen unverändert | `docs/release.md` „Tag-Release“ Punkt 9; `tests/mac_vorab_test.zsh` |
| 11:30 bis Ende Tag-Release bzw. bis zum Ausfall, spätestens 16:00 | Übernahme-Wächter | **keine Übernahme**, damit der Mac mini um 13:00 frei ist. Sitzungen von Hand pushen in der Zeit keinen Code nach `main`, außer Dringendes. Der Übernahme-Wächter beginnt keine Übernahme mit Mac-Lauf, die um 13:00 noch läuft; im Zweifel wartet das Tag-Release bis 15:00 | Fable 30.11.2026 (`~/halo-berichte/2026-11-30-release-entscheidung-fable.md` Abschnitt 4); Zusätze Gegenprüfung 30.11.2026, sinngemäß nach Fable 30.11.2026 (`~/halo-berichte/2026-11-30-release-entscheidung-fable.md` Abschnitt 4) |
| ab 12:00 bis Ende Tag-Release | Tagesroutine | keine Testläufe der Tagesroutine auf dem Mac mini (sonst belegt sie ihn um 13:00) | Gegenprüfung 30.11.2026, sinngemäß nach Fable 30.11.2026 (`~/halo-berichte/2026-11-30-release-entscheidung-fable.md` Abschnitt 4) |
| ab 12:30 bis Versuch des Tages gelaufen, spätestens 15:00 | Tagesroutine, Sparmodus-Arbeit, Bau-Läufe | **Tag-Release hat Vorrang** (Maintainer 15.12.2026 über director): keine neuen langen Läufe am Mac mini (volle CI, Mac-Job); Laufendes wird nicht abgebrochen. Prüfung `tag_vorrang` in `tests/lauf-hilfen.zsh`, eingebaut in `tests/mac-frei.zsh` (Frei-Prüfung vor jedem eigenen Testlauf der Runden) und in die Sparmodus-Arbeit; bewusst nicht in `mac_belegt`, damit sich das Tag-Release nicht selbst sperrt. Ende: Ergebnisdatei `<datum>-tag-release.erg` (nicht „belegt …“) oder „fällt heute aus“ | `tests/mac_frei_test.zsh`, `tests/sparmodus_arbeit_test.zsh` |
| 13:00 | Tagesroutine (engineer; director nur bei weniger als drei Commits) | **Tag-Release** (täglich, dauerhaft seit 10.12.2026): prüfen, Windows-Lauf 13:00–13:40, Release gegen 13:50. Letzter Beginn 15:00, veröffentlicht spätestens 16:00 | `docs/release.md` „Tag-Release“; Fable 30.11.2026 (`~/halo-berichte/2026-11-30-release-entscheidung-fable.md` Abschnitt 4) |
| nach dem Tag-Release bis 21:30 | Übernahme-Wächter | Übernahmen wieder erlaubt; letzte um 21:30, damit der Lauf vor 00:00 grün ist | Fable 30.11.2026 (`~/halo-berichte/2026-11-30-release-entscheidung-fable.md` Abschnitt 4) |
| Ende Nachtlauf bis 09:00, 09:15 bis 00:40 | Sparmodus-Arbeit (ohne Claude) | wenn der Mac mini frei ist; Nachtlauf, CI, Übernahme und Tag-Release gehen vor | Abschnitt „Wochenbudget und Endspurt“; `mac_frei_bis` in `tests/lauf-hilfen.zsh` |
| 09:00, 14:00, 19:00 | comms (geplante Aufgabe `halo-github-kommunikation`) | GitHub-Antworten | `docs/testrechner.md`, `docs/github-komm.md` |
| 09:15, 14:15, 19:15 | comms (`github-komm-waechter`) | Wächter, Zustellung | `tests/github-komm-waechter.sh` |
| 20:30 | Tagesroutine | letzter Beginn eines neuen Eintrags | `tagesroutine.conf` `LETZTER_BEGINN`; `tests/tagesroutine.sh:78` |
| 22:00 | Tagesroutine | Ende, Wache beendet claude | `tagesroutine.conf` `ENDE`; `tests/tagesroutine.sh:110–119` |
| 01:30–09:00 | alle außer Nachtlauf, Wochen-, Doku-Prüfung | Push-Sperre | AGENTS.md „Push-Sperre“ |
| alle 5 Min. | orga (`leitstand`) | `status.json`, Kontingent höchstens alle 15 Min. | `tests/leitstand-status.zsh` |
| alle 10 Min. | orga (`volldampf-waechter`) | im Alltag ohne Wirkung | `docs/volldampf-regelwerk.md` |
| alle 15 Min. | Sekretariat neon (`ci-waechter`), neon-board (`bilder-eingang`) | rote CI eintragen, VM 00:45; Bilder einsortieren | `tests/ci-waechter.sh`, `tests/bilder-eingang.zsh` |

### Abweichungen je Wochentag

| Tag | Zeit | Wer | Was | Fundstelle |
|---|---|---|---|---|
| Di | 01:00 | – | automatischer Wochenreset, Sollkurve beginnt neu | Maintainer 19.11.2026, 23.11.2026 (ENTSCHEIDUNGEN.md) |
| Sa (werktags nur vorgezogen bei +150 Zeilen `AGENTS.md`/`ENTSCHEIDUNGEN.md`: Start durch die Tagesroutine in ihrer ersten Runde, im Hintergrund, director 10.12.2026) | 08:00 | inspector (`dokupruefung`, `wochenpruefung.sh --doku`, Dienst nur samstags) | Doku-Prüfung; vorher verwaiste Test-Thunderbird beenden, wartet auf den Nachtlauf bis 09:15, CI bis 10:00 | `tests/wochenpruefung.sh` |
| Sa | 22:15 | designer (`rundgang`) | Design-Rundgang; Start spätestens 23:30, Ende im Skript spätestens So 00:30 (vorher 01:15); vorher und in jeder Warterunde mit Thunderbird als Grund verwaiste Test-Thunderbird beenden. Sammelfrage S3 Punkt 6 (25.11.2026): Rundgang endet spätestens 00:30, der Kaltstart 00:45 bleibt; im Skript umgesetzt am 27.11.2026 (`HART`, Plan Z6) | `tests/rundgang-woche.sh` |
| So | 08:00 | inspector (`wochenpruefung`) | Wochenprüfung; vorher verwaiste Test-Thunderbird beenden, wartet wie die Doku-Prüfung | `tests/wochenpruefung.sh` |
| Sa, So | 09:00 | Tagesroutine | wartet, solange Doku- bzw. Wochenprüfung läuft (`belegt_tag`) | Maintainer 19.11.2026 („7. lieber am morgen machen. ja die tagesroutine läuft wochenende gleich wie werktags“) |

### Verwaiste Test-Thunderbird

`verwaiste_tb_beenden` (`tests/lauf-hilfen.zsh`; Maintainer 25.11.2026, ENTSCHEIDUNGEN.md) beendet ohne Rückfrage nur
Thunderbird mit Profil `…/halo-test-…` und `-marionette`, mit Elternprozess 1 und älter als 3 Stunden, und löscht
unbenutzte `halo-test-*`-Profile über 24 Stunden. Es tut nichts, solange ein Testlauf (`halo_test.py`, `ui_tour.py` des
Rundgangs, `update_test.py`, `store_shots.py`) oder die CI läuft; Nutzerprofile und andere Programme fasst es nie an.
Aufrufer: Nachtlauf, Tagesroutine, Doku- und Wochenprüfung, Rundgang, VM-Kaltstart 00:45, Release unter Tage
(Zeilen oben). Protokoll `~/halo-nacht/aufraeumen-testprozesse.log`; Logik-Test `tests/verwaiste_tb_test.zsh`.

## Modelle je Stelle und Sitzung

Eine Quelle für Modell und Stärke (Bericht `~/halo-berichte/2026-11-25-modelle.md` Abschnitte 2a und 2b, Schritt E5);
die Stellenkarten, `docs/neon-sitzung.md` und `docs/testrechner.md` verweisen hierher. Angenommen vom Maintainer
(25.11.2026: „ja alle empfehlungen von fable folgen ausser punkt 3, wir lassen einfach das modell sonnet low für
neon-board.“). Wann ein höheres Modell: AGENTS.md „Rot bleibt rot“, `docs/regelwerk-kontingent.md`; Modellwahl der
Tagesroutine nach der Sollkurve: Abschnitt „Modellwahl nach Sollkurve“ unten.

| Stelle bzw. Sitzung | Modell | Stärke | Hinweis |
|---|---|---|---|
| director (Plan-Schritt, Urteile; Sitzung ab Fr 27.11.) | Opus | medium | Fable nur als Schiedsrichter nach der Einspruchsregel |
| designer (Unteragent und Sitzung) | Opus, nie darunter (Maintainer 14.11.2026) | high | liegt die Modellstufe des Tages unter Opus, wird der Eintrag nicht beauftragt, statt kleiner zu gestalten. Zusatz (Maintainer 11.12.2026): Ein Design-Eintrag mit festgelegtem Soll, dessen Aufwandszeile „Modell: Sonnet“ nennt, darf im Sparmodus mit Sonnet umgesetzt werden; die Abnahme macht der designer mit Opus |
| engineer (kein Dauerdienst) | Opus für Code, Fehlersuche, Tests; Sonnet für Kleines mit benannter Ursache und im Sparmodus (Maintainer 8.12.2026, vorher Haiku) | Standard | Aufstieg nach „Rot bleibt rot“ |
| orga (Sitzung ab Sa 28.11.) | Sonnet | medium | Umbauvorschläge und Regeländerungen an einen Opus-Unteragenten |
| inspector (Sitzung eingerichtet am 30.11.2026) | Opus | Sitzung medium | Revision nie schwächer als die Geprüften |
| comms (heute `github.comm.routine`) | Sonnet | low | Umstrittenes (Ablehnung, Design, Pull Request) an einen Opus-Unteragenten bzw. den Maintainer |
| neon (Sekretariat) | Sonnet | medium | Komplexes an Opus-Unteragenten, im Zweifel Opus (`docs/neon-sitzung.md`) |
| neon-board (Sekretariat) | Sonnet | low | Maintainer 25.11.2026 (Zitat oben) |
| Nachtlauf | Opus; Fable nur nach „Rot bleibt rot“ | Standard | |
| Tagesroutine | nach Sollkurve | Standard | Abschnitt „Modellwahl nach Sollkurve“ |
| Wochenprüfung | Opus | Standard | `tests/wochenpruefung.sh` (Entscheidung vom 9.11.2026) |
| Doku-Prüfung | Fable (Teil- und Vollprüfung) | Standard | `tests/wochenpruefung.sh` (Maintainer 9.12.2026) |
| Abnahme und Aufräumen nach dem Release | Opus, nie darunter | Standard | |
| Rundgang, Bilder-Eingang | Sonnet | low | gestaltet nicht; Umsetzung durch den designer |
| Morgenbrief, Leitstand, CI-Wächter, GitHub-Wächter | kein Modell | – | Zustellung (`push()`, nur an Tagen mit Brief) und Kontingent lesen mit Haiku (Morgenbrief: nur, wenn `kontingent.json` älter als 25 Min.) |

## Wochenbudget und Endspurt (Maintainer 8.12.2026)

Eine Quelle für die Anteile am Wochenkontingent und den Endspurt; Wortlaut der sechs Punkte in `ENTSCHEIDUNGEN.md`
„8.12.2026: Sechs Vorschläge …“ (Dauerregeln ab 8.12.2026). Andere Dateien nennen keine Zahl, sondern verweisen hierher.
Punkte = Prozentpunkte des Wochenkontingents. Maschinenlesbare Kopie für den Morgenbrief: `tests/budget.conf` (`ALLTAG_*`).

| Anteil (Reihenfolge = Vorrang) | Punkte | Regel |
|---|---|---|
| Nachtlauf | rund 4 je Nacht (28 je Woche) | plant jede Nacht auf diesen Anteil, auch wenn die Woche über dem Soll liegt; nur Einträge an der App (Fehler zuerst, dann kleine Funktionen), mehrere Agenten gleichzeitig wie in der Nacht auf 8.12.; von Tests, Ablauf und Betrieb nur, was das Release der Nacht verhindert, den Rest erledigen engineer-Läufe tagsüber nach Termin (Punkt 2; ersetzt für den Nachtlauf den Testzeit-Vorrang vom 19.11.2026) |
| Tagesroutine | 1 je Tag (7 je Woche) | über dem Soll mit Sonnet kleine, vom director vorsortierte App-Einträge (keine feste Tagesgrenze, nur die Kostenprüfung, Maintainer 11.12.2026), die mit dem Release der Nacht hinausgehen, ohne eigenes Release am Tag (Punkt 4; Abschnitt „Sparmodus“) |
| alle von Hand geführten Sitzungen zusammen | 9 je Tag (63 je Woche) | ist der Anteil verbraucht, antworten sie bis 00:00 (Ende des Tages) nur noch dem Maintainer, geben keine Aufträge weiter, starten keine Agenten und werden geleert |
| Reserve | 1 | Ziel 99 % (4 × 7 + 1 × 7 + 9 × 7 = 98; Zahlen seit Maintainer 15.12.2026, `ENTSCHEIDUNGEN.md`) |

Gemessen wird je Sitzung und Tag im Leitstand (orga). Nach einer Woche stellt der director die Zahlen nach (Punkt 1;
Ausnahme von „Regeln ändern“ auf seiner Karte, nur diese Zahlen, Wortlaut der neuen Zahlen in `ENTSCHEIDUNGEN.md`).

**Messung und Sperre der Sitzungen (gebaut 10.12.2026, Sperre im Trockenlauf).** Der Leitstand (`tests/leitstand-status.zsh`,
alle 5 Minuten) ruft `tests/token-bilanz.py --tag` auf: Wochenstand aus `kontingent.json` als Probe in
`~/halo-nacht/leitstand/kontingent-proben.tsv` (8 Tage), Ergebnis `~/halo-nacht/budget-sperre.json` und Feld `verbrauch` in
`status.json` (Tokens und Punkte je Sitzung, Sitzungen von Hand zusammen, gesperrt ja/nein; nur Zahlen und Sitzungsnamen).
Deutung (kein Wortlaut, Frage an den director offen): Punkte des Tages = Anstieg der Woche vom letzten Stand vor Mitternacht
(höchstens 2 h alt) bis jetzt, bei einem Reset zählt der neue Stand; verteilt nach dem Anteil an allen Tokens des Tages auf
neon (Unteragenten bei ihrer Hauptsitzung), wie die Umrechnung im Fable-Bericht 8.12.2026. Von Hand: neon, neon-board,
director, designer, orga, inspector, comms und „sonstige“; Nachtlauf, Tagesroutine, Prüfungen, Rundgang, GitHub-Routine,
Push, Wecker und Worker nicht. Tag = Kalenderdatum (Wiener Zeit), die Sperre endet um 00:00. Gesperrt, sobald die Sitzungen von
Hand zusammen über dem Tagesanteil (`ALLTAG_SITZUNGEN` / 7 aus `tests/budget.conf`) liegen („über 9“, genau 9,0 sperrt nicht;
director 10.12.2026); je Sitzung getrennt die Sitzung selbst (`eigen`) und ihre beauftragten Agenten (`unteragenten`), für
neon zusätzlich oben im Feld `neon`; die Punkte heißen in JSON, Mitschrift und Leitstand ausdrücklich Schätzung
(`punkte_methode`), die Mitschrift schreibt je Stunde eine Zeile „Stand …“; nicht messbar (weniger als zwei
Proben am Tag) heißt nicht gesperrt. Durchsetzung: `tests/budget-sperre-hook.sh` (PreToolUse für Agent/Task, SendMessage und
send_message: Exitcode 2; UserPromptSubmit: Hinweis „nur dem Maintainer antworten“); Läufe mit `HALO_LAUF` nie. Schalter
`~/halo-nacht/budget-sperre.txt` (erstes Wort `scharf`), sonst Trockenlauf: nichts gesperrt, Mitschrift „TROCKEN würde sperren …“
in `~/halo-nacht/budget-sperre.log`, dort auch je Tag eine Zeile beim ersten Verbrauch. Scharf nur mit Satz des Maintainers;
dazu gehören die Kopie `~/.config/halo-spaces/leitstand-status.zsh` und der Eintrag des Hooks in die Einstellungen der
Sitzungen von Hand. Das Leeren der Sitzungen übernimmt `tests/sitzungen-leeren.sh` (scharf seit 12.12.2026, täglich 00:00 bis 01:15; `docs/sitzungen-leeren.md`). Logik-Prüfungen: `python3 tests/budget_sperre_test.py`, `zsh tests/leitstand_status_test.zsh`.

**Endspurt (Punkt 3).** Jede Woche gilt: Ziel sind 99 % am Dienstag um 00:00. Satz zu h aus
`~/halo-berichte/2026-12-08-fable-mehr-fixes.md`, wörtlich: „Jede Woche gilt: Ziel ist 99 % des Wochenkontingents am
Dienstag um 00:00. Ab Sonntag 18:00 prüft der 24-h-Ablauf stündlich ohne Claude, ob das erreicht wird. Fehlt etwas,
plant der Nachtlauf am Montag voll, die Reserve von 15 Punkten entfällt am Montag nach dem Nachtlauf, und die
Tagesroutine arbeitet am Montag bis 23:30 ohne Sollkurve und Sparmodus mit mehreren Agenten die Vorratsliste des
directors ab: Flackern, Testzeit, liegengebliebene Einträge. Ab 98 % startet nichts Neues, bei 99 % wird alles Laufende
des Endspurts beendet. Ab 20:30 startet Neues nur, solange das 5-Stunden-Fenster den Nachtlauf um 01:30 nicht
behindert.“ Die Reserve von 15 Punkten (`RESERVE_NACHT`) gilt also nur Dienstag bis Sonntag; der Endspurt ist kein
Volldampf (der bleibt auf Zuruf des Maintainers), nutzt aber dessen Regeln der Tagesroutine.

**Sparmodus-Arbeit (Punkt 5).** Läuft immer, wenn der Mac mini frei ist, auch vom Ende des Nachtlaufs bis 09:00 und
von 22:00 bis 00:40, ohne Grenze in Minuten je Tag; ohne Claude; Nachtlauf, CI, Übernahme und Tag-Release gehen vor.
Sperrfenster: `mac_frei_bis` in `tests/lauf-hilfen.zsh` (gesperrt 00:40 bis Ende Nachtlauf, 09:00 bis 09:15, an
Tagen mit Tag-Release 12:00 bis Ende Tag-Release, Sa ab 20:30 wegen des Design-Rundgangs); Arbeiten: `tests/sparmodus-arbeit.zsh`.
Zusätzlich ab 12:30 Vorrang des Tag-Release (`tag_vorrang`, Maintainer 15.12.2026, Tabelle oben): keine Arbeit mit Mac mini, bis der Versuch
gelaufen oder 15:00 vorbei ist. Flacker-Wiederholungen: eine heute grün wiederholte Prüfung kommt am selben Tag nicht nochmals,
die übrigen Kandidaten kommen reihum dran (wer heute weniger Läufe hatte, zuerst; Maintainer 15.12.2026).
Mac-Termine (Maintainer 11.12.2026 „ok“ über director): ein offener Termin in `termine.txt` mit „Mac bis HH:MM“ im Text
reserviert den Mac von seiner Uhrzeit bis HH:MM; darin ist `mac_frei_bis` gesperrt („Mac reserviert …“), davor endet das
freie Fenster zur Uhrzeit des Termins, sodass Sparmodus-Arbeit und Sparmodus-Lücke keinen Lauf starten, der hineinreicht.

Bedingungen der Sparmodus-Runde seit 12.12.2026 (Maintainer direkt in neon): Änderung in höchstens drei Dateien desselben Bereichs (Bedingung 2); vorhandene Prüfung oder neue Prüfung, die vor dem Fix rot und danach grün ist, bestehende Prüfungen unverändert (Bedingung 3); übrige Bedingungen unverändert (`tests/tagesroutine-auftrag.md`).

**Stand des Baus (8.12.2026).** Gebaut: Sperrfenster und Wegfall der 240 Minuten (`tests/lauf-hilfen.zsh`,
`tests/sparmodus-arbeit.zsh`, Prüfungen `tests/wecker_test.zsh`, `tests/sparmodus_arbeit_test.zsh`); montags Reserve 1
im Sparmodus der Tagesroutine und Standard `SPAR_MODELL` sonnet, `SPAR_MAX_EINTRAEGE_TAG` 5 (seit 11.12.2026 entfallen, nur noch die Kostenprüfung; `tests/tagesroutine.sh`,
Prüfung `tests/tagesroutine_test.zsh`; wirkt auf neon erst, wenn `~/.config/halo-spaces/tagesroutine.conf` dort nicht
mehr haiku bzw. 1 setzt); Anteile in `tests/budget.conf` und Morgenbrief-Zeile. Messung je Sitzung und Tag und Sperre (Trockenlauf) seit 10.12.2026, siehe oben. Noch nicht gebaut (bis dahin gilt
die Regel für die Sitzungen und Läufe selbst): scharfe Sperre und Leeren gesperrter Sitzungen; Vorschau ab So 18:00, Endspurt am Montag mit mehreren Agenten und Stopp bei 98/99 %; Messung (Ladezeit je Kachel und Mail-Öffnen, Bilder mit
alten Symbolen) und Bildaufträge D2 (beide nur Trockenlauf).

**Stand des Baus (11.12.2026, Zweig `pruef/spar-arbeit-rest`, Termin „Sparmodus-Arbeit in den Lücken“).** Gebaut: Aufruf
außerhalb der Tagesroutine (`tests/sparmodus-luecke.zsh`, Schleife ab Ende Nachtlauf bis 09:00 und ab Ende Tagesroutine bis
00:40, nur bei aktivem Sparmodus laut `kontingent.json`); voller Lauf am aktuellen main und an allen offenen Prüfzweigen;
Wiederholung flackernder Prüfungen auch auf Mac und Windows-VM (`ziel=mac-windows`); Vergleichsbilder des letzten
Release (`~/halo-nacht/vergleich-<Version>/`) und Bildvergleich jedes Rundgangs (`tests/bildvergleich.py`, gewollte
Änderungen in `seit-release-geaendert.txt` im Vergleichsordner und zusätzlich in der Datei des designers
`/Users/neosky.cat/halo-designer/seit-release-geaendert.txt`, Muster mit `*` erlaubt, Ort per `HALO_SEIT_RELEASE_DESIGNER`); Ergebnisdatei `~/halo-nacht/<datum>-sparmodus-ergebnisse.md` und kurze Liste
im Morgenbrief, keine Board-Einträge; feste Grenze der Ursachensuche der Sparmodus-Runde im Code
(`tests/spar-ursache-wache.zsh`, `SPAR_URSACHE_MIN` 20). Prüfungen: `tests/sparmodus_arbeit_test.zsh`,
`tests/sparmodus_luecke_test.zsh`, `tests/spar_ursache_test.zsh`, `tests/morgenbrief_test.zsh`.

## Tagesroutine (`tests/tagesroutine.sh`, Kopie in `~/.config/halo-spaces/`)

| Wert | Soll | Fundstelle |
|---|---|---|
| Wochentage | Mo–So (`WOCHENTAGE 1–7`) | `tests/tagesroutine.sh:78`; ENTSCHEIDUNGEN.md:487/505 |
| Beginn | 09:00, auch Sa/So | s. o. |
| Letzter Beginn / Ende | 20:30 / 22:00 | `tagesroutine.conf:10–11` |
| Commits je Tag | `MAX_COMMITS_TAG`: 40 (Maintainer 17.11.2026: „40 commits“; Skript-Standard angeglichen) | `tests/tagesroutine.sh` (`MAX_COMMITS_TAG`); ENTSCHEIDUNGEN.md 17.11.2026 („1. 40 commits“) |
| Push | nie nach `main`; nur `pruef/tagesroutine-<datum>` (Linux, statisch); Ausnahme Release unter Tage | `docs/testrechner.md` „Tagesroutine“; ENTSCHEIDUNGEN.md ab :612 (15.11.2026) |
| Commits | nur in der Arbeitskopie `~/halo-tagesroutine` auf `pruef/tagesroutine-<datum>` (von `origin/main`), nie auf `main`; nach `main` über Zwischen-Release (Volldampf) oder Nachtlauf Schritt 0 b (`git merge`) | `tests/tagesroutine.sh` (`arbeitskopie_bereit`); ENTSCHEIDUNGEN.md „18.11.2026 – Tagesroutine committet auf ihren Prüfzweig“ |
| belegt | wartet bis `BELEGT_WARTEN` 60 Min. (CI, Testlauf, Release, andere Sitzung; **ab 9.12.2026** hält eine Sitzung, die nur im Repo arbeitet, Tagesroutine und Leeren der Sitzungen nicht mehr auf, hart gesperrt bleibt nur ein belegter Mac mini; Nachtlauf, Tag-Release, Release unter Tage, Rundgang, Doku- und Wochenprüfung bleiben bei Sitzung im Repo gesperrt; Umbau nach `~/halo-berichte/2026-12-09-fable-tagesroutine-mac-belegt.md`, Stufe 1 gebaut 10.12.2026: `mac_belegt` und Schalter `BELEGT_OHNE_SITZUNG` in `tests/lauf-hilfen.zsh`, Frei-Prüfung `tests/mac-frei.zsh` vor jedem eigenen Testlauf, Sparmodus-Arbeit auch zu Beginn jeder Belegt-Wartezeit; wirkt erst mit den Kopien in `~/.config/halo-spaces/`; Prüfung `zsh tests/mac_frei_test.zsh`); Ungespeichertes in `~/halo-spaces` zählt nicht (`BELEGT_OHNE_REPO`, Umbau P2 K3) | `tests/tagesroutine.sh:84`; `tests/lauf-hilfen.zsh:478` |
| Pausen | nur `~/halo-nacht/pausen.txt` mit Ablaufzeit | `tests/lauf-hilfen.zsh:95, 138` |
| Pause der Tagesroutine | wartet statt zu enden (bis zum Pauseende, sonst alle 15 Min., höchstens bis `LETZTER_BEGINN`), läuft nach Aufhebung selbst weiter; Mac belegt und Release warten wie bisher; lief bis `LETZTER_BEGINN` keine Runde, Zeile „Tagesroutine ohne Runde: <Grund>“ im Protokoll und in der Kurzzeile des Berichts (Morgenbrief) | `tests/tagesroutine.sh` (`pause_schritt`, `pause_warten`); Maintainer 12.12.2026 |

### Modellwahl nach Sollkurve (Soll = Stunden seit Di 00:00 UTC / 168 · 100 %)

Auch nach einem freien Reset in derselben Woche (Anker `~/halo-nacht/wochenanker.txt`) bleibt es bei dieser Kurve (Maintainer
23.11.2026: „die sollkurve soll aber nicht vom freien reset am samstag aus rechnen sondern immer von dienstag 01:00 auf dienstag 01:00“; ersetzt „Soll bis nächster Reset“ ab dem Anker vom 18.11.2026); Rechenstelle
`wochen_soll` in `tests/lauf-hilfen.zsh`, gemeinsam mit Morgenbrief und `volldampf_status`.

| Lage (Woche − Soll) | Entscheidung | Modell Plan/komplex · Routine | Fundstelle |
|---|---|---|---|
| < −8 (`WEIT_DARUNTER`) | neu, aufholen | opus · opus; Fable, wenn 5 h < 50 % (`FABLE_5H_MAX`, 1 je Lauf) | `tests/tagesroutine.sh:277–281` |
| −8 … +0 (Band ±3 = „im Soll“) | neu | opus · sonnet (`MODELL_STARK`, `MODELL_ROUTINE`) | `tests/tagesroutine.sh:282–284` |
| Abstand > 0 (auch über `SPAR_MAX`, Maintainer 12.12.2026 Punkt f) | Sparmodus (unten) | sonnet (Maintainer 8.12.2026 Punkt 4, vorher haiku) | `tests/tagesroutine.sh` (`spar_rate`, ENTSCHEID_PY) |
| (entfallen 12.12.2026) | früher „nichts Neues“ über `SPAR_MAX`; `SPAR_MAX` bleibt als Schlüssel, bremst die Tagesroutine nicht mehr | – | Maintainer 12.12.2026, ersetzt 12.11.2026 |
| Kontingent unlesbar | nichts Neues | – | `tests/tagesroutine.sh:224` |
| 5 h ≥ 80 % (`FUENF_STUNDEN_MAX`) | warten bis Fensterende, höchstens volle Stunde (Pause über `pausen.txt`) | – | `tests/tagesroutine.sh:287–297` |

### Sparmodus

| Wert | Soll | Fundstelle |
|---|---|---|
| Rate | (100 − Woche − `RESERVE_NACHT` 15) / Stunden bis Reset; montags Reserve 1 (Ziel 99 %, Endspurt oben) | `tests/tagesroutine.sh` (ENTSCHEID_PY); Maintainer 12.11.2026 und 8.12.2026 Punkt 3 |
| Angespart | Rate · Stunden seit `START` − heute verbraucht | `tests/tagesroutine.sh:252` |
| Kosten je Eintrag | Mittel aus ≥ 3 Messungen, sonst `SPAR_KOSTEN_JE_EINTRAG` 1.0 | `tests/tagesroutine.sh:253–254` |
| Messung je Runde (Termin 10.12. Punkt 6, Maintainer 11.12.2026 „ja“ über director) | jede Sparmodus-Runde zählt ihre eigenen Token (Sitzungs-ID der Runde samt Unteragenten), `tests/token-bilanz.py --tag <Tag> --runde <ID>` rechnet sie in Wochenpunkte um; Spalte 7 von `tagesroutine-spar.tsv`, Spalte 10 die Quelle (`schaetzung-token`, sonst Rückfall `woche` = Anstieg der Woche vor/nach in ganzen Prozent). Deutung des directors 15.12.: Umrechnung über Punkte des Tages ÷ Token des Tages (token-bilanz.py --tag), 5-Stunden-Wert nicht verwendet. Schätzung wie im Leitstand, keine Messung je Sitzung | `tests/tagesroutine.sh` (`spar_kosten`); `zsh tests/tagesroutine_stufe2_test.zsh` |
| Höchstens | so viele Einträge, wie die Kostenprüfung (Zeilen oben: angespart ≥ Kosten) zulässt, keine feste Tagesgrenze (Maintainer 11.12.2026; vorher 5 je Tag), nur vom director vorsortierte kleine App-Einträge (Board-Zeilen in `~/halo-nacht/vorrang.txt`), danach automatisch Einträge mit „Aufwand: <n> · Modell: Sonnet“, n ≤ `SPAR_MAX_AUFWAND` (Start 4, `tests/spar-aufwand.zsh`; Fehlschlag: Aufwand + 2, nie wieder automatisch), alle Kandidaten der Reihe nach prüfen, „nichts_passend“ nur nach Prüfung jedes einzelnen, „erledigt“ nur mit Hash (12.12.2026); Ursache sucht Sonnet selbst (nach 20 Min. ohne Befund Abbruch mit Notiz am Eintrag; Maintainer 8.12.2026), eine Datei, vorhandene Prüfung, kein Design; mit dem Release der Nacht hinaus | `tests/tagesroutine.sh`, `tests/tagesroutine-auftrag.md` „Sparmodus-Runde“; Maintainer 8.12.2026 Punkt 4 |
| Nachzählen (Ergänzung a, director 14.12.2026) | das Skript bildet die Kandidatenliste (`spar-aufwand.zsh kandidaten`) und gibt sie der Runde; „nichts_passend“ zählt nur, wenn Ergebnisdatei oder Berichtsabschnitt für jeden Kandidaten „kandidat <Kennung> <Grund>“ nennen, sonst gilt die Runde als Fehler (Bericht mit den fehlenden Kennungen, die nächste Runde prüft sie zuerst); keine Regeländerung | `tests/tagesroutine.sh` (`kandidaten_pruefen`, `spar_runde`); `zsh tests/tagesroutine_stufe2_test.zsh` |
| Ursachensuche (Ergänzung b, director 14.12.2026) | 20 Min. stehen ganz zur Verfügung; PcBik wurde 14.12. nach rund 5 Min. zurückgegeben, weil die Runde vorzeitig selbst aufgab (eine Grenze von 5 Min. gibt es nirgends); Restzeit mit `spar-ursache-wache.zsh --rest`, vorzeitiger Abbruch mit Zeit als Grund steht in Protokoll und Bericht | `tests/spar-ursache-wache.zsh`, `tests/tagesroutine.sh` (`ursache_vorzeitig`) |
| Prüft immer (Maintainer 8.12.2026, ENTSCHEIDUNGEN.md) | jede Sparmodus-Runde prüft, ob Fehler oder Funktionen erledigt werden können, auch Reste großer Einträge: ohne Vorrang-Zeilen gelten die Kandidaten der Aufwandsauswahl („nichts_passend keine Vorsortierung“ nur bei leerer Kandidatenliste); bei „Rest: …“ prüft die Runde nur den Rest gegen die Bedingungen 1 bis 5, die Kandidatenliste nennt ihn in der Spalte „Hinweis“ („Rest eines größeren Eintrags“) | `tests/tagesroutine-auftrag.md` „Sparmodus-Runde“; `tests/spar-aufwand.zsh kandidaten`; `zsh tests/board_durchgang_test.zsh` |
| Board-Durchgang (Maintainer 8.12.2026; director 8.12.2026) | einmal am Tag mit Sonnet, bevorzugt an einer Wartestelle ohne belegten Mac und ohne 5-Stunden-Bremse (nichts_passend, spar_warten, abgearbeitet, leerer Plan, ausgelassen), sonst ab `BOARD_DURCHGANG_AB` 20:00 bzw. am Ende der Tagesroutine; höchstens 2 Versuche am Tag; zählt nicht zu den Sparmodus-Einträgen und nicht zur Kostenprüfung; Schalter `BOARD_DURCHGANG` (an) | `tests/tagesroutine.sh` (`board_durchgang`); `tests/board-durchgang.zsh`; docs/board.md „Täglicher Board-Durchgang“ |
| Keine Ausschlussgründe (Ergänzung c, director 14.12.2026) | „braucht Mac-Messung“ und „Design-Umbau“ bei festem Soll und „Modell: Sonnet“ schließen nicht aus (Klarstellung, keine Regeländerung); die Kandidatenliste nennt solche Fälle in der Spalte „Hinweis“ | `tests/tagesroutine-auftrag.md` „Sparmodus-Runde“; `tests/spar-aufwand.zsh kandidaten` |
| Mac belegt (Stufe 2, Maintainer 14.12.2026 über den director) | statt zu schlafen eine Sparmodus-Runde ohne Mac: nur Einträge, die den Mac nicht brauchen, eigene Arbeitskopie `~/halo-tagesroutine-ohne-mac` auf `pruef/tagesroutine-<datum>-ohne-mac`, Prüfung mit Logik-Tests und Linux-CI; Übernahme in den Tageszweig erst bei freiem Mac, ohne laufendes Release und ohne rote Linux-CI, danach `ci-noetig.sh` über die Commits (Thunderbird-Pfade → „lokale Prüfung offen“ für die nächste Runde bei freiem Mac); Kostenprüfung, „Rot bleibt rot“ und übrige Bedingungen unverändert; die Sparmodus-Arbeit in der Belegt-Warteschleife läuft „nur Linux“ (`SPAR_ARBEIT_NUR_LINUX`) | `tests/tagesroutine.sh` (`om_versuch`, `om_uebernahme`, `release_laeuft`); `tests/tagesroutine-auftrag.md` „Sparmodus-Runde ohne Mac“ |
| Flacker-Einträge (RAS_o, Maintainer 14.12.2026 „ja freigeben zu RAS_o“) | Einträge „Tests: …“ zu Prüfungen, die in den letzten 7 Tagen in mindestens 5 verschiedenen Läufen nur durch die Wiederholung grün wurden (`tests/flacker-zaehlen.py`, Quelle `~/halo-nacht/flackern.log`, Ereignis „flackert“), sind Testzeit-Einträge (Regel 0) und zugelassen, obwohl sie nicht an der App hängen: im Nachtlauf als Planschritt (`tests/nachtlauf-auftrag.md`), in der Plan-Runde der Tagesroutine als Zeile „Flacker (Skript)“, im Sparmodus als Kandidaten von `spar-aufwand.zsh waehlen` (Aufwand ≤ Grenze, Modell Sonnet). Repariert wird die Ursache, nie Toleranz oder Zeitgrenze lockern, nie die Prüfung abschwächen („Rot bleibt rot“) | `tests/flacker-zaehlen.py`, `tests/spar-aufwand.zsh`, `tests/tagesroutine.sh` (`flacker_zeile`); Prüfungen `tests/flacker_zaehlen_test.zsh`, `tests/spar_aufwand_test.zsh` |
| Modell | `SPAR_MODELL` sonnet (bis 8.12.2026 haiku), nie Opus/Fable | `tests/tagesroutine.sh` (Standard); `tagesroutine.conf` auf neon muss angeglichen werden |
| Warten | stündlich neu entscheiden, solange vor `LETZTER_BEGINN` 20:30 | `tests/tagesroutine.sh:270`; ENTSCHEIDUNGEN.md:482 |
| Rest ≤ Reserve | nichts Neues bis zum Reset | `tests/tagesroutine.sh:263` |

**Stand des Baus (14.12.2026, Zweig `pruef/tagesroutine-stufe2`).** Gebaut: Stufe 2 (Runde ohne Mac) und die
Ergänzungen a, b, c; Prüfungen `zsh tests/tagesroutine_stufe2_test.zsh`, `zsh tests/tagesroutine_test.zsh`,
`zsh tests/spar_aufwand_test.zsh`, `zsh tests/spar_ursache_test.zsh`, `zsh tests/sparmodus_arbeit_test.zsh`. Auf `main`
übernimmt neon nach der Gegenprüfung. Scharf wird es erst nach der Kopie nach `~/.config/halo-spaces/` (Satz des
Maintainers, ENTSCHEIDUNGEN.md 14.12.2026).

**Stand des Baus (14.12.2026, Zweig `pruef/vorsortierung-board-durchgang`, Kette 1b).** Gebaut: „prüft immer“ samt Resten
großer Einträge (Regeltext und Hinweis der Kandidatenliste) und der tägliche Board-Durchgang (Zeilen oben, docs/board.md);
Prüfung `zsh tests/board_durchgang_test.zsh`. Nicht Teil dieses Baus: Stand-Abgleich ohne Claude (Stand-Zeile oben im
Eintrag; der Durchgang liest dessen Liste `~/halo-nacht/board-auffaellig.txt`, sobald es sie gibt), Kürzen langer Einträge,
Rücksetzen hängender Status. Scharf erst nach der Kopie von `tagesroutine.sh` nach `~/.config/halo-spaces/` (Satz des Maintainers).

**Stand des Baus (14.12.2026, Zweig `pruef/board-durchgang-rest`, Kette 1c).** (a) Stand-Abgleich ohne Claude und
`board.sh stand` (docs/board.md „Stand-Zeile und Stand-Abgleich ohne Claude“), täglich im Morgenbrief und nach jedem Push über
den Leitstand; Prüfungen `zsh tests/board_stand_test.zsh`, `zsh tests/board_test.zsh`. (b) Board-Durchgang nach Thema statt
„15 älteste“, auffällige aus `board-auffaellig.txt` zuerst (docs/board.md „Täglicher Board-Durchgang“); Prüfung
`zsh tests/board_durchgang_test.zsh`.

## Nachtlauf (`tests/nachtlauf.sh`, Kopie in `~/.config/halo-spaces/`)

| Wert | Soll | Fundstelle |
|---|---|---|
| Start | 01:30, nur wenn nichts belegt; wartet auf CI-*, sonst Ausfall | `tests/lauf-hilfen.zsh:478` (`belegt`) |
| Planung | Director; nur App, Fehler vor kleinen Funktionen, mehrere Agenten gleichzeitig; Nachtanteil oben, auch über dem Soll (70–80 %-Vorsicht und Drittel-Reserve entfallen) | `tests/nachtlauf-auftrag.md` 1a; ENTSCHEIDUNGEN.md 13.11.2026 und 8.12.2026 Punkte 1 und 2 |
| Neue Einträge | bis 04:30 | `docs/testrechner.md` „Director im Nachtlauf“ |
| Schritt 5 | bis `NACHT_GRENZE` 06:30, höchstens `NACHT_MAX_COMMITS` 6 nicht gepushte Commits | `tests/vorpruefung.zsh:59–60` |
| Fortsetzungen | höchstens `FORTSETZ_MAX` 4, Ende 08:00, hart 09:00 | `tests/nachtlauf.sh:56–58, 221, 242–243` |
| Modelle | Opus; Fable nur nach „Rot bleibt rot“ (2. und 3. Versuch, ein Agent, 5 h < 50 %) | `docs/neon-sitzung.md` Schritte 0–6 („Rot bleibt rot“); ENTSCHEIDUNGEN.md:423 |
| Release | höchstens eins je Nacht, zuerst der grüne Stand von `main`; nur mit Testmarke; Windows einmal je Nacht | AGENTS.md „Release“; Fable 30.11.2026 (`~/halo-berichte/2026-11-30-release-entscheidung-fable.md` Abschnitt 3, Frage 2) |
| Worker-Einträge | „In Arbeit: worker-…“ sperrt 5 h; „committet auf pruef/worker-…“ per cherry-pick übernehmen | `tests/nachtlauf-auftrag.md` (Commit a83f7b1) |
| Aufräumen | Pausen, abgelaufene Volldampf-Zeile, Zweige | `tests/nachtlauf.sh:172, 182, 276`; `tests/aufraeumen.sh` |

## Zusammenspiel

| Frage | Regel | Fundstelle |
|---|---|---|
| Wer pusht nach `main`? | Nachtlauf (nach 01:30), von Hand gestartete Sitzungen außerhalb der Sperren, Release unter Tage, Übernahme-Wächter (09:15–11:30 und nach dem Tag-Release bis 21:30) | AGENTS.md; `tests/release-unter-tage.sh` |
| Wer wartet? | Tagesroutine wartet auf `lauf.lock` des Nachtlaufs und auf CI/Testläufe (`belegt_tag`) | `tests/tagesroutine.sh`; `docs/testrechner.md` |
| Schutz 01:30 | ab 23:00 kein Code-Push, kein Testlauf über 01:30, Tagesroutine endet 22:00 | AGENTS.md „Den Nachtlauf nicht behindern“ |
| Zwei Claude-Läufe zugleich? | nie im selben Arbeitsordner; Tagesroutine beginnt erst nach dem Nachtlauf; seit 10.12.2026 arbeitet sie neben einer Sitzung in `~/halo-spaces` (eigene Arbeitskopie), vor jedem eigenen Testlauf mit Frei-Prüfung `tests/mac-frei.zsh` (Maintainer 9.12.2026) | `docs/testrechner.md` „Beginn der Tagesroutine“ |
| Wächter, Worker | Auslastungs- und Zwischen-Release-Wächter und Worker laufen im Alltag **nicht** (beenden sich ohne aktive Zeile). Der Übernahme-Wächter läuft (Tempo-Regel 3). Ein zweiter Arbeiter frühestens ab 10.12.2026 und nur nach den Bedingungen im Bericht `2026-11-30-release-entscheidung-fable.md` | `tests/auslastung-schleife.zsh:115`; `tests/zwischen-schleife.zsh` |

## Abweichungen und Fragen

| Stelle | Befund | Stand |
|---|---|---|
| `docs/testrechner.md` Auslastungswächter | „nachts eine weniger“ veraltet seit 9d2b9f0 | berichtigt |
| `docs/testrechner.md` Zwischen-Release | „bis 19:30“, Skript 22:30 (ed43f8d, ENTSCHEIDUNGEN.md:755) | berichtigt |
| `MAX_COMMITS_TAG` | Skript 20, Konfig 40 | entschieden 17.11.2026: 40 („1. 40 commits“) |
| ENTSCHEIDUNGEN.md 13.11. Volldampf | „doppeltes Commit-Tageslimit“, „Fortsetzungen bis 08:00“ durch 16./17.11. überholt (neuere gelten) | nur Hinweis |
| Fable | 13.11. „höchstens zwei je Nacht, einer am Tag“ (bestätigt) gegen 17.11. „bei bedarf auch fable“ | entschieden 17.11.2026: im Volldampf keine Limits für Fable, wenn der Einsatz hilfreich ist und die Produktivität erhöht; im Alltag gelten die Grenzen oben |
| Kopien in `~/.config/halo-spaces/` | `lauf-hilfen.zsh`, `tagesroutine.sh` älter als der Checkout | neon muss sie erneuern |
