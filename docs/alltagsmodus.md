# Alltagsmodus: Tagesroutine, Arbeit ohne Claude, Nachtlauf

Überblick über alle Zustände, Bremsen und die Aufgabenzuteilung: `docs/regelwerk-kontingent.md`.

Gilt immer, wenn **kein** Volldampf aktiv ist (`volldampf_aktiv` ≠ 0, also keine Zeile, abgelaufen, von Hand
`aus` oder Pausenmarke `volldampf-beendet.txt` bis zum freien Reset). Was Volldampf daran ändert: `docs/volldampf-regelwerk.md`.
Nach dem Ende von Volldampf am automatischen Wochenreset (Di 01:00) gilt ab dem Nachtlauf 01:30 wieder dieser Modus (Maintainer
18.11.2026: „genau und nach dem nächsten automatischen weekly limit reset kommenden dienstag um 01:30 soll wieder der reguläre
modus laufen, wo wir aber dennoch automatisch den verbrauch und die intensität permanent an unser token kontingent knüpfen und
adjustieren“): Sollkurve und freies Kontingent (Auswahlregel in `AGENTS.md`, Maintainer 20.12.2026; bis dahin Sparmodus und
Modellwahl nach Abstand) steuern Verbrauch und Intensität fortlaufend nach dem Kontingent; die
Sollkurve ist immer die 168-h-Kurve ab Di 00:00 UTC, ein freier Reset ändert sie nicht (Maintainer 23.11.2026).
Soll = Stand vor Volldampf, belegt durch Skript, `~/.config/halo-spaces/tagesroutine.conf` (Sicherungen in
`~/halo-sicherung/`), git log und `ENTSCHEIDUNGEN.md`. Zeilenangaben beziehen sich auf den Stand dieses Commits.
Zeiten in Wiener Zeit.

## Volldampf 22.12. bis 4.1.

Ausnahme des Maintainers (21.12.2026: „Volldampf vom 22.12. 01:00 bis 4.1. 01:00“; Umsetzung `ENTSCHEIDUNGEN.md` 21.12.2026): Der Nachtlauf darf bis 08:45 arbeiten. Tagsüber arbeitet die Schleife mit `AGENTEN_TAG=4`; `AGENTEN_NACHT=6` wirkt erst mit Stufe 2, bis dahin arbeitet nachts der Nachtlauf; im 5-Stunden-Fenster beginnt ab 90 % nichts Neues bis zum Fensterende (`FUENF_STUNDEN_MAX_TAG=90`), die Wochengrenze bleibt 98 %. Push-Stopp 23:00 für alle. Es gibt keinen Volldampf-Wächter (Dienst entladen), keine Drossel und kein Zwischen-Release. Der Schalter ist `volldampf_setzen`; am 4.1. 09:15 nimmt neon die drei Werte aus `lauf-lokal.conf` (Termin in `termine.txt`). Die Tabellenzeilen dieser Datei zu Tagesroutine, Wächter und Drossel gelten in dieser Zeit nicht.

## Tagesplan

Die einzige Liste der wiederkehrenden Aufgaben; die Stellenkarten (`docs/stellen/`) verweisen hierher, andere Dateien führen keine eigene Zeitliste. Ersetzt „Zeitplan eines Tages“ (Maintainer-Anordnung „Ausnahme zur Betriebs-Pause“ 29.12.2026, Wochenrunde, P10: „Ein Tagesplan. Die Tabellen aus GP Abschnitt 1, mit P1 bis P4 angepasst, sind die einzige Liste der wiederkehrenden Aufgaben; Volldampf ist derselbe Plan mit zwei anderen Werten (5-Stunden-Grenze, Sollkurve)“). GP = Fable-Gesamtprüfung `~/halo-director/2026-12-28-fable-gesamtplan.md` Abschnitt 1; P1 bis P4 = Vorlage `~/halo-director/2026-12-29-vorlage-wochenrunde.md`. Die frühere Plan-Tabelle der Umbau-Woche (`~/halo-berichte/2026-11-25-plan-tabelle.md`) und die Ergänzungen vom 30.11. und 16.12.2026 (Nachtlauf veröffentlicht zuerst, Morgen-Release am Ende der CI-Runde statt Tag-Release) stehen darin weiter. T = Dauer einer Testrunde (`TESTRUNDE`). Zeiten in Wiener Zeit. Zeilen mit „Bis Wechsel“ gelten, solange nachts der alte Nachtlauf arbeitet (Wechsel der Schleife in die Nacht: So 3.1. 23:05, P2, wenn die Bedingungen B1 bis B7 am So 18:00 erfüllt sind; bis dahin `NUR_TAG=ja`).

### Jeder Tag

| Zeit | Was | Wer / Auslöser | Mac | Ersatz bei Ausfall | Fundstelle |
|---|---|---|---|---|---|
| 23:00 minus T | letzter Stand geht in den Test; letzter Push mit Codeänderung `LETZTER_PUSH` 19:40 (P1, lokal seit 29.12.2026; Skript-Standard 21:30), letzter Baubeginn `LETZTER_BEGINN` 21:15; Werte der Testrunde nacheinander (real 138 bis 225 Min.): `TESTRUNDE` 200, `CI_MAX` 240 in `~/.config/halo-spaces/lauf-lokal.conf` | Schleife (`tests/lauf.sh`, LaunchAgent `at.halo-spaces.lauf`; Halter engineer, überwacht von orga) | ja | nächste Nacht | `tests/lauf.conf`, `lauf-lokal.conf`; P1 |
| 23:00 | Bauschluss, Tagesbericht; `RUHE_AB` 23:00; kein Push mit Codeänderung von Hand mehr | Schleife, alle von Hand | nein | Nachricht 08:30 | AGENTS.md „Den Nachtlauf nicht behindern“ |
| 23:00–00:40 | Abnahme des designers (`tests/abnahme-je-lauf.zsh --abend`, eigene Prozessgruppe): Versuch alle 5 Min. bis 00:00 (letzter Beginn), Ende spätestens 00:40; bei belegtem Mac, Kontingentgrenze oder ohne Ergebnis neuer Versuch; Vermerk `~/halo-nacht/abnahme-abend.txt` erst nach echtem Ergebnis; Liste „nicht geprüft, Grund“ einmal je Abend in Morgenbrief und an den director; um 00:00 ohne Abnahme eine Zeile mit Grund; Mo abends bei Woche ≥ 98 % verschoben | Leitstand, Halter designer | ja | erste Runde der Schleife am Morgen | Maintainer 27.12.2026, `ENTSCHEIDUNGEN.md`; `~/halo-director/2026-12-27-fable-abnahme-regel.md` |
| 00:00–01:15 | Sitzungen leeren (`/clear`), höchstens einmal je Tag und Sitzung; endet das Fenster ohne Leeren, ist das kein Fehler; täglich 00:00–01:15, auch im Volldampf (seit 29.12.2026, P4, Entscheidung 9a); zweites Fenster nach dem Ende der Nacht bis 09:00 (Maintainer 15.12.2026) | `tests/sitzungen-leeren.sh`, alle 30 Min. | nein | nächste Nacht | `docs/sitzungen-leeren.md`; Maintainer 12.12.2026 |
| 00:45–01:14 | Windows-VM kalt starten, Kurztest, herunterfahren (bis zum ersten Erfolg je Tag); vorher verwaiste Test-Thunderbird beenden; nach dem Wechsel auch Thunderbird aktualisieren | Sekretariat neon (CI-Wächter, 15-Min.-Takt, `vm-frisch.sh --taeglich`) | ja | 15 Min. später, sonst nächste Nacht | Maintainer 18. und 19.11.2026; `tests/ci-waechter.sh`, `tests/vm-frisch.sh` |
| 01:30 | Release der Nacht (kommt meist erst gegen 02:45, weil der Windows-Lauf dann erst startet), im selben Schritt Schließen. Bis Wechsel: Nachtlauf (nächste Tabelle) | Schleife | ja | Morgen-Release, sonst Urteil director | GP; AGENTS.md „Release“ |
| 02:45–07:30 | eine Gruppe bauen und testen (höchstens 6 Einträge); Reparatur nur bis 03:30, danach Rücknahme. Bis Wechsel: Nachtlauf baut bis 06:30 | Schleife | ja | nächste Nacht | GP |
| 06:30 | Tag beginnt: Durchsicht, Abnahme nachholen, bauen (jeden Tag, auch Sa/So; `TAG_AB` 06:30). Bis Wechsel: erst nach dem Nachtlauf (`lauf.lock`, höchstens bis 09:05) | Schleife | ja | nächster Morgen | `tests/lauf.conf`; Maintainer 20.12.2026 (Lücke 9) |
| 07:30–08:15 | Morgen-Release (ab drei Produkt-Commits seit dem Release der Nacht, spätester Beginn 08:15), Nachtbericht, Löschen fertiger Zweige (M8), Nacht-Sperre frei | Schleife | ja | nächste Nacht | `docs/release.md` „Morgen-Release“; Maintainer 16.12.2026 |
| 08:15 | Zweig-Wächter: erfasst hängende Nebenzweige, Worktrees und ungepushte Commits, nur lesend, meldet im Morgenbrief | `tests/zweig-waechter.sh`, Halterin orga | nein | director 09:40 | `docs/testrechner.md` „Zweig-Wächter“; Maintainer 13.12.2026 |
| 08:30 | Morgenbrief an den director (Vorprüfung: nur bei Handlungsbedarf des Maintainers ein Bericht, sonst Protokollzeile „Vorprüfung: kein Brief: <Grund>“; Zeilen „verbraucht/Budget“, „fertig, nicht in main: n Zweige“, „Release der Nacht: x.y.z um hh:mm“ bzw. „keins, Grund“; Protokollblick `tests/protokollblick.zsh`); aufs iPhone nur Anmeldung, Berechtigung, Notfall (die Info-Zeilen der Prüfungen fallen dort weg, die GitHub-Meldungen bleiben); Nachricht „Gestern nicht gelaufen“ und Releases nachprüfen; Zeile „Sicherungsplatte fehlt“; scheitert die Zustellung an den director, gehen Brief und „Gestern nicht gelaufen“ an neon | orga (`tests/morgenbrief.sh`, Budgets `tests/budget.conf`) | nein | director 09:40 | P4 (Anordnung director 29.12.2026); Maintainer 7.12.2026 („Variante a“) |
| 09:00 | Push-Sperre endet spätestens hier (sonst mit dem Ende des Nachtlaufs, Zeitfenster-Hook); Entscheiden nach Release (ohne Warten auf den Mac); ein gebündelter Push für Ablauf-Änderungen | Release / neon | nein | nächstes Release | AGENTS.md „Push-Sperre“; GP |
| 09:00, 14:00, 19:00 | GitHub-Antworten (geplante Aufgabe `halo-github-kommunikation`) | comms | nein | Wächter | `docs/testrechner.md`, `docs/github-komm.md` |
| 09:15, 14:15, 19:15 | Wächter, Zustellung (`github-komm-waechter`) | comms | nein | – | `tests/github-komm-waechter.sh` |
| 09:40, 14:00, 20:30 | director vergleicht Plan und Stand | Leitstand | nein | nächster Weckruf | GP |
| tagsüber | bauen und testen nach der Auswahlregel (`AGENTS.md` „Aufgabenliste“); Arbeit ohne Claude, wenn der Mac frei ist (Vorrang am Testrechner: Release und CI der Nacht, Gruppentest, Abnahme, dann Arbeit ohne Claude; Läufe über 30 Min. nur nachts und in den Randzeiten) | Schleife | ja | – | Abschnitt „Wochenbudget und Endspurt“; `mac_frei_bis` in `tests/lauf-hilfen.zsh` |
| alle 5 Min. | `status.json`, Kontingent höchstens alle 15 Min. | orga (`leitstand`) | nein | – | `tests/leitstand-status.zsh` |
| alle 15 Min. | Stillstand der Läufe erkennen, an neon melden | orga (`tests/stillstand-waechter.sh`, `at.halo-spaces.stillstand-waechter`) | nein | – | `docs/stellen/orga.md` |
| alle 15 Min. | rote CI eintragen, VM 00:45; Bilder einsortieren | Sekretariat neon (`ci-waechter`), neon-board (`bilder-eingang`) | nein | – | `tests/ci-waechter.sh`, `tests/bilder-eingang.zsh` |
| 01:30 bis Ende des Nachtlaufs (spätestens 09:00) | Push-Sperre für alle außer Nachtlauf, Wochen- und Doku-Prüfung | – | – | – | AGENTS.md „Push-Sperre“ |

### Wochentage

| Tag | Zeit | Was | Mac | Ersatz |
|---|---|---|---|---|
| Sa | 08:00 | Doku-Prüfung (inspector, `dokupruefung`, `wochenpruefung.sh --doku`, Dienst nur samstags); wartet auf das Ende der Nacht (bis 09:15) und auf arbeitende Sitzungen (WP 9b), CI bis 10:00; vorher verwaiste Test-Thunderbird beenden | nein | Di beim inspector |
| So (Ersatz Mo) | 08:30 | Design-Rundgang (designer, `rundgang`, `tests/rundgang-woche.sh`); letzter Beginn 10:30, höchstens 90 Min., die Schleife steht so lange; eine Sitzung im Repo hält ihn nicht auf (eigener Checkout, `BELEGT_OHNE_SITZUNG`); vorher und in jeder Warterunde verwaiste Test-Thunderbird beenden; erstmals So 3.1.2027 (P4; bisher Sa 22:15, Start spätestens 23:30) | ja, allein | Mo 08:30, nur wenn der Sonntag ausfiel |
| Do (Ersatz Fr bis So) | 01:16 | Wochen-Neustart des Mac minis (`tests/wochen-neustart.zsh`, Dienst seit 31.12.2026, erster Neustart Do 7.1.2027): nur 01:15 bis 01:24, nur bei freiem Mac, ohne arbeitende Sitzung, ohne Release-Runde und Nachtlauf, höchstens alle 6 Tage; wartet nie, sonst nächste Nacht bis So, danach eine Zeile an den director; fünf Minuten nach dem Start Prüfung aller Dienste (Freigabe des Maintainers 30.12.2026 über den director; `~/halo-director/2026-12-30-fable-neustart-takt.md`) | ja | nächste Nacht bis So |
| Di | 01:00 | automatischer Wochenreset des Kontingents, Sollkurve beginnt neu (Kurve immer 168 h ab Di 00:00 UTC; Maintainer 19.11. und 23.11.2026) | – | – |
| Di | 06:00 | Wochenprüfung (inspector, 7 Tage bis Di 06:00; beginnt real 07:30 bis 08:45, wartet wie die Doku-Prüfung auf das Ende der Nacht); vorher verwaiste Test-Thunderbird beenden | nein | inspector vermerkt es |
| Di | 09:00 | Wochenrunden-Prüfung des inspectors (Fable): mit dem Stand, der da ist (fehlt der Wochenbericht, steht das im Bericht), prüft die Änderungen der letzten Woche gegen das ganze Regelwerk; Bericht bis 09:45 `~/halo-berichte/<Datum>-inspector-wochenrunde.md`, je eine Zeile an Maintainer und director (Maintainer 29.12.2026 „P4“, vorher 08:00, Bericht 09:30) | nein | director meldet |
| Di | 10:00 | Wochenrunde mit festem Punkt „alte Zweige“ | nein | neuer Termin |
| Di/Mi | tagsüber | beschlossene Ablauf-Änderungen bauen (P4: ein Bau ohne `lauf.sh`, eigener Zweig, nur Syntax und vorhandene Tests) | teils | nächste Wochenrunde |

### Bis zum Wechsel in die Nacht: Nachtlauf

Gilt bis zum Wechsel, frühestens So 3.1.2027 23:05 (P2, nur mit dem Wort des directors), anstelle der Zeilen „01:30“ bis „07:30“ oben.

| Zeit | Was | Fundstelle |
|---|---|---|
| 01:30 | Start (LaunchAgent), zuerst verwaiste Test-Thunderbird beenden, dann `nachtlauf_warten` (CI bis 03:30, Testlauf 60 Min.). Dann zuerst: grüner Stand auf `main`, Windows-Lauf, Release (gegen 02:20). Ohne grünen Stand: alter Ablauf | `tests/nachtlauf.sh`, `tests/vorpruefung.zsh`; Fable 30.11.2026 (`~/halo-berichte/2026-11-30-release-entscheidung-fable.md` Abschnitt 4) |
| nach dem Release bis 04:30 | Mitnehmen, Liste laden, Plan des directors, neue Einträge beginnen | `docs/testrechner.md` „Director im Nachtlauf“ |
| ab 04:30 | Push, CI warten (Linux, Mac, Windows); bei Grün Release, ging schon eines hinaus Morgen-Release (Bedingungen oben) | `tests/nachtlauf-auftrag.md` Schritt 4 b |
| ab 06:00 | kein neuer Designer-Unteragent mehr; vor der Fertig-Datei auf alle laufenden Unteragenten warten | `tests/nachtlauf-auftrag.md` Schritte 2a und 7 |
| bis 06:30 | Schritt 5: weitere Einträge ohne Push (Fortsetzungen) | `NACHT_GRENZE` in `tests/vorpruefung.zsh` |
| 08:00 / 09:00 | keine Fortsetzung mehr / claude hart beendet | `ENDE` in `tests/nachtlauf.sh` |

### Volldampf: derselbe Plan mit zwei anderen Werten

Volldampf (22.12. bis 4.1., Abschnitt oben) ändert am Tagesplan nur zwei Werte; die Tabellen oben gelten unverändert, mit der Ausnahme unten.

| Wert | Alltag | Volldampf |
|---|---|---|
| 5-Stunden-Grenze (nichts Neues bis zum Fensterende) | 80 % (`FUENF_STUNDEN_MAX_TAG`, Standard in `tests/lauf.conf`) | 90 % (`FUENF_STUNDEN_MAX_TAG`) |
| Sollkurve | bremst: freies Kontingent = Soll am Fensterende − Verbrauch, ≤ 0 nur Stufen 1 bis 3 | bremst nicht (Wochengrenze 98 % bleibt) |

Nur für den laufenden Volldampf bis Mo 4.1.2027 gelten zusätzlich AGENTEN_TAG 4, AGENTEN_NACHT 6 und Nachtlauf bis 08:45 (Abschnitt „Volldampf 22.12. bis 4.1.“); danach entfallen sie.

Verlauf, nicht mehr im Plan: Tagesroutine (ersetzt durch die Schleife, Dienst nicht geladen; Beschreibung im Abschnitt „Tagesroutine“ unten), Übernahme-Wächter (entfallen 20.12.2026), Tag-Release (ersetzt durch das Morgen-Release 16.12.2026).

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
Tagesroutine: nach der Aufwandszeile (Abschnitt „Freies Kontingent und Modell“ unten).

| Stelle bzw. Sitzung | Modell | Stärke | Hinweis |
|---|---|---|---|
| director (Plan-Schritt, Urteile; Sitzung ab Fr 27.11.) | Opus | medium | Fable nur als Schiedsrichter nach der Einspruchsregel |
| designer (Unteragent und Sitzung) | Opus für Entwurf, Entscheidung und Abnahme (Maintainer 14.11.2026; Abnahme immer Opus, 20.12.2026) | high | Umsetzung eines Design-Eintrags nach der Aufwandszeile: bis Aufwand 4 und bei „Modell: Sonnet“ mit festgelegtem Soll Sonnet (Maintainer 11.12. und 20.12.2026) |
| engineer (kein Dauerdienst) | nach der Aufwandszeile: bis Aufwand 4 immer Sonnet, ab 5 das genannte (Maintainer 16.12. und 20.12.2026); Ursachensuche nach zwei Fehlversuchen Opus | Standard | rote Prüfungen nach „Rot bleibt rot“; die Eskalation über Fable entfällt (20.12.2026) |
| orga (Sitzung ab Sa 28.11.) | Sonnet | medium | Umbauvorschläge und Regeländerungen an einen Opus-Unteragenten |
| inspector (Sitzung eingerichtet am 30.11.2026) | Opus | Sitzung medium | Revision nie schwächer als die Geprüften |
| comms (früher `github.comm.routine`) | Sonnet | low | Umstrittenes (Ablehnung, Design, Pull Request) an einen Opus-Unteragenten bzw. den Maintainer |
| neon (Sekretariat) | Sonnet | medium | Komplexes an Opus-Unteragenten, im Zweifel Opus (`docs/neon-sitzung.md`) |
| neon-board (Sekretariat) | Sonnet | low | Maintainer 25.11.2026 (Zitat oben) |
| Nachtlauf | Plan Opus, Einträge nach der Aufwandszeile | Standard | |
| Schleife (ersetzt die Tagesroutine) | Plan Opus, Einträge nach der Aufwandszeile | Standard | `tests/lauf.conf` `MODELL_STARK`/`MODELL_ROUTINE`; Abschnitt „Freies Kontingent und Modell“ |
| Tagesroutine (nicht geladen) | Plan Opus, Einträge nach der Aufwandszeile | Standard | Verlauf |
| Wochenprüfung | Opus | Standard | `tests/wochenpruefung.sh` (Entscheidung vom 9.11.2026) |
| Wochenrunden-Prüfung (inspector, Di) | Fable | Standard | Maintainer 20.12.2026; Start Di 09:00 mit dem vorhandenen Stand (Maintainer 22.12.2026, Zeit 29.12.2026) |
| Doku-Prüfung | Fable (Teil- und Vollprüfung) | Standard | `tests/wochenpruefung.sh` (Maintainer 9.12.2026) |
| Abnahme und Aufräumen nach dem Release | Opus, nie darunter | Standard | |
| Rundgang, Bilder-Eingang | Sonnet | low | gestaltet nicht; Umsetzung durch den designer |
| Morgenbrief, Leitstand, CI-Wächter, GitHub-Wächter | kein Modell | – | Zustellung (`push()`, nur an Tagen mit Brief) und Kontingent lesen mit Haiku (Morgenbrief: nur, wenn `kontingent.json` älter als 25 Min.) |

## Wochenbudget und Endspurt (Maintainer 8.12.2026, neu gefasst 20.12.2026)

Seit der Auswahlregel vom 20.12.2026 (`AGENTS.md` „Aufgabenliste“, Wortlaut `ENTSCHEIDUNGEN.md`) gibt es keine festen Anteile
für Tagesroutine und Sitzungen von Hand mehr (Lücke 2, Maintainer: „auch ich passe meine abfragen gemäß token kontingent an …
nicht sinnvoll mir einen fixen wert an token zuzuweisen“, dann „ja“). Punkte = Prozentpunkte des Wochenkontingents.

| Wert | Regel |
|---|---|
| Freies Kontingent tagsüber | Soll um `LETZTER_BEGINN` (20:30) − Verbrauch jetzt, vor jeder Runde neu gemessen, ohne Abzug für Sitzungen von Hand; ≤ 0 → nur Stufen 1–3 (`tests/tagesroutine.sh`) |
| Nachtanteil | rund 4 je Nacht (`ALLTAG_NACHT` 28 je Woche in `tests/budget.conf`); die Nacht behält ihn (W1, 8.12.2026 bleibt) |
| Freies Kontingent nachts | der größere Wert aus Nachtanteil und Soll um 07:30 − Verbrauch jetzt (Lücke 1); `tests/tagesroutine.sh --nacht-frei` rechnet ihn, `tests/nachtlauf.sh` schreibt ihn als Zeile „Kontingent der Nacht (Skript)“ in den Auftrag |
| Grenze | ab 98 % der Woche nichts Neues (bleibt); im Volldampf dieselbe Regel ohne Kontingentgrenze bis 98 % |
| Endspurt | entfällt (Lücke 3, Maintainer 20.12.2026; die Formel holt einen Rückstand jeden Tag von selbst auf) |

Entfallen am 20.12.2026: die Anteils-Tabelle vom 15.12.2026 (Tag 7, Sitzungen 63, Reserve 1; `ALLTAG_TAG`, `ALLTAG_SITZUNGEN`,
`ALLTAG_RESERVE` stehen nur noch für die Zeile „verbraucht/Budget“ des Morgenbriefs in `tests/budget.conf`) und die
Sitzungs-Sperre (Vorschlag 2: der Hook bleibt im Trockenlauf und wird nicht scharf geschaltet).

**Messung der Sitzungen (gebaut 10.12.2026; die Sperre gibt es seit 20.12.2026 nicht mehr, die Messung bleibt als Anzeige).** Der Leitstand (`tests/leitstand-status.zsh`,
alle 5 Minuten) ruft `tests/token-bilanz.py --tag` auf: Wochenstand aus `kontingent.json` als Probe in
`~/halo-nacht/leitstand/kontingent-proben.tsv` (8 Tage), Ergebnis `~/halo-nacht/budget-sperre.json` und Feld `verbrauch` in
`status.json` (Tokens und Punkte je Sitzung, Sitzungen von Hand zusammen, gesperrt ja/nein; nur Zahlen und Sitzungsnamen).
Deutung (kein Wortlaut, Frage an den director offen): Punkte des Tages = Anstieg der Woche vom letzten Stand vor Mitternacht
(höchstens 2 h alt) bis jetzt, bei einem Reset zählt der neue Stand; verteilt nach dem Anteil an allen Tokens des Tages auf
neon (Unteragenten bei ihrer Hauptsitzung), wie die Umrechnung im Fable-Bericht 8.12.2026. Von Hand: neon, neon-board,
director, designer, orga, inspector, comms und „sonstige“; Nachtlauf, Tagesroutine, Prüfungen, Rundgang, GitHub-Routine,
Push, Wecker und Worker nicht. Tag = Kalenderdatum (Wiener Zeit). Je Sitzung getrennt die Sitzung selbst (`eigen`) und ihre beauftragten Agenten (`unteragenten`), für
neon zusätzlich oben im Feld `neon`; die Punkte heißen in JSON, Mitschrift und Leitstand ausdrücklich Schätzung
(`punkte_methode`), die Mitschrift schreibt je Stunde eine Zeile „Stand …“. Das Leeren der Sitzungen übernimmt `tests/sitzungen-leeren.sh` (scharf seit 12.12.2026, täglich 00:00 bis 01:15; `docs/sitzungen-leeren.md`). Logik-Prüfungen: `python3 tests/budget_sperre_test.py`, `zsh tests/leitstand_status_test.zsh`.

**Endspurt (Punkt 3, entfallen 20.12.2026).** Satz zu h aus `~/halo-berichte/2026-12-08-fable-mehr-fixes.md`, wörtlich (nur
Verlauf, gilt nicht mehr): „Jede Woche gilt: Ziel ist 99 % des Wochenkontingents am
Dienstag um 00:00. Ab Sonntag 18:00 prüft der 24-h-Ablauf stündlich ohne Claude, ob das erreicht wird. Fehlt etwas,
plant der Nachtlauf am Montag voll, die Reserve von 15 Punkten entfällt am Montag nach dem Nachtlauf, und die
Tagesroutine arbeitet am Montag bis 23:30 ohne Sollkurve und Sparmodus mit mehreren Agenten die Vorratsliste des
directors ab: Flackern, Testzeit, liegengebliebene Einträge. Ab 98 % startet nichts Neues, bei 99 % wird alles Laufende
des Endspurts beendet. Ab 20:30 startet Neues nur, solange das 5-Stunden-Fenster den Nachtlauf um 01:30 nicht
behindert.“

**Arbeit ohne Claude (Punkt 5; bis 20.12.2026 „Sparmodus-Arbeit“, Dateien `tests/sparmodus-*.zsh` behalten den Namen).**
Tests, Flacker-Wiederholung, Bildvergleich, Messungen, wann immer der Mac mini frei ist, ohne Grenze in Minuten je Tag; ohne
Claude. Vorrang am Testrechner (Lücke 11, Maintainer 20.12.2026): Release und CI der Nacht, Gruppentest, Abnahme, dann Arbeit
ohne Claude; Läufe über 30 Minuten (voller Lauf, Windows) nur nachts und in den Randzeiten (nach dem Ende der Tagesroutine bis
00:40, nach dem Ende des Nachtlaufs bis zum Beginn der Tagesroutine), aus der Tagesroutine nur kurze (`SPAR_ARBEIT_TAGSUEBER=1`).
Ab Bau Teil 7: Lücke ohne Soll-Bedingung, echte Wiederholung, Rundgang zuletzt, Schätzung voller Lauf 150 Min.
Sperrfenster: `mac_frei_bis` in `tests/lauf-hilfen.zsh` (gesperrt 00:40 bis Ende Nachtlauf, 09:00 bis 09:15,
Sa ab 20:30 wegen des Design-Rundgangs; die Sperre 12:00 bis 16:00 des Tag-Release ist seit 16.12.2026 entfallen); Arbeiten: `tests/sparmodus-arbeit.zsh`.
Mac-Termine (Maintainer 11.12.2026 „ok“ über director): ein offener Termin in `termine.txt` mit „Mac bis HH:MM“ im Text
reserviert den Mac von seiner Uhrzeit bis HH:MM; darin ist `mac_frei_bis` gesperrt („Mac reserviert …“), davor endet das
freie Fenster zur Uhrzeit des Termins, sodass die Arbeit ohne Claude (`sparmodus-arbeit.zsh`, `sparmodus-luecke.zsh`) keinen Lauf startet, der hineinreicht.

Bedingungen der Runde ohne Mac seit 12.12.2026 (Maintainer direkt in neon; bis 20.12.2026 „Sparmodus-Runde“): Änderung in höchstens drei Dateien desselben Bereichs (Bedingung 2); vorhandene Prüfung oder neue Prüfung, die vor dem Fix rot und danach grün ist, bestehende Prüfungen unverändert (Bedingung 3); übrige Bedingungen unverändert (`tests/tagesroutine-auftrag.md`).

**Verlauf, Stand des Baus (8.12.2026).** Gebaut: Sperrfenster und Wegfall der 240 Minuten (`tests/lauf-hilfen.zsh`,
`tests/sparmodus-arbeit.zsh`, Prüfungen `tests/wecker_test.zsh`, `tests/sparmodus_arbeit_test.zsh`); montags Reserve 1
im Sparmodus der Tagesroutine und Standard `SPAR_MODELL` sonnet, `SPAR_MAX_EINTRAEGE_TAG` 5 (seit 11.12.2026 entfallen, nur noch die Kostenprüfung; `tests/tagesroutine.sh`,
Prüfung `tests/tagesroutine_test.zsh`; wirkt auf neon erst, wenn `~/.config/halo-spaces/tagesroutine.conf` dort nicht
mehr haiku bzw. 1 setzt); Anteile in `tests/budget.conf` und Morgenbrief-Zeile. Messung je Sitzung und Tag und Sperre (Trockenlauf) seit 10.12.2026, siehe oben. Noch nicht gebaut (bis dahin gilt
die Regel für die Sitzungen und Läufe selbst): scharfe Sperre und Leeren gesperrter Sitzungen; Vorschau ab So 18:00, Endspurt am Montag mit mehreren Agenten und Stopp bei 98/99 %; Messung (Ladezeit je Kachel und Mail-Öffnen, Bilder mit
alten Symbolen) und Bildaufträge D2 (beide nur Trockenlauf).

**Verlauf, Stand des Baus (11.12.2026, Zweig `pruef/spar-arbeit-rest`, Termin „Sparmodus-Arbeit in den Lücken“).** Gebaut: Aufruf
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
| Wochentage | Mo–So (`WOCHENTAGE 1–7`) | `WOCHENTAGE` in `tagesroutine.conf`; `ENTSCHEIDUNGEN.md` (Tagesroutine Mo–So) |
| Beginn | jeden Tag nach dem Ende des Nachtlaufs, frühestens 06:30 (Maintainer 20.12.2026, Lücke 9, ohne Ausnahme fürs Wochenende) | s. o. |
| Letzter Beginn / Ende | 20:30 / 22:00 | `tagesroutine.conf:10–11` |
| Commits je Tag | `MAX_COMMITS_TAG`: 40 (Maintainer 17.11.2026: „40 commits“; Skript-Standard angeglichen) | `tests/tagesroutine.sh` (`MAX_COMMITS_TAG`); ENTSCHEIDUNGEN.md 17.11.2026 („1. 40 commits“) |
| Push | nie nach `main`; nur `pruef/tagesroutine-<datum>` (Linux, statisch); Ausnahme Release unter Tage | `docs/testrechner.md` „Tagesroutine“; docs/entscheidungen/2026-11.md ab :609 (15.11.2026) |
| Commits | nur in der Arbeitskopie `~/halo-tagesroutine` auf `pruef/tagesroutine-<datum>` (von `origin/main`), Verlauf (vor 20.12.2026); jetzt geht Tagesarbeit laufend nach `main` (ENTSCHEIDUNGEN.md 20.12.2026) | `tests/tagesroutine.sh` (`arbeitskopie_bereit`); ENTSCHEIDUNGEN.md „18.11.2026 – Tagesroutine committet auf ihren Prüfzweig“ |
| belegt | wartet bis `BELEGT_WARTEN` 60 Min. (CI, Testlauf, Release, andere Sitzung; **ab 9.12.2026** hält eine Sitzung, die nur im Repo arbeitet, Tagesroutine und Leeren der Sitzungen nicht mehr auf, hart gesperrt bleibt nur ein belegter Mac mini; Nachtlauf, Release unter Tage, Doku- und Wochenprüfung bleiben bei Sitzung im Repo gesperrt (der Rundgang seit 29.12.2026 nicht mehr); Umbau nach `~/halo-berichte/2026-12-09-fable-tagesroutine-mac-belegt.md`, Stufe 1 gebaut 10.12.2026: `mac_belegt` und Schalter `BELEGT_OHNE_SITZUNG` in `tests/lauf-hilfen.zsh`, Frei-Prüfung `tests/mac-frei.zsh` vor jedem eigenen Testlauf, Sparmodus-Arbeit auch zu Beginn jeder Belegt-Wartezeit; wirkt erst mit den Kopien in `~/.config/halo-spaces/`; Prüfung `zsh tests/mac_frei_test.zsh`); Ungespeichertes in `~/halo-spaces` zählt nicht (`BELEGT_OHNE_REPO`, Umbau P2 K3) | `BELEGT_OHNE_REPO` in `tests/tagesroutine.sh`; `belegt` in `tests/lauf-hilfen.zsh` |
| Pausen | nur `~/halo-nacht/pausen.txt` mit Ablaufzeit | `pausen_aufraeumen`, `pausen_migrieren` in `tests/lauf-hilfen.zsh` |
| Pause der Tagesroutine | wartet statt zu enden (bis zum Pauseende, sonst alle 15 Min., höchstens bis `LETZTER_BEGINN`), läuft nach Aufhebung selbst weiter; Mac belegt und Release warten wie bisher; lief bis `LETZTER_BEGINN` keine Runde, Zeile „Tagesroutine ohne Runde: <Grund>“ im Protokoll und in der Kurzzeile des Berichts (Morgenbrief) | `tests/tagesroutine.sh` (`pause_schritt`, `pause_warten`); Maintainer 12.12.2026 |

### Freies Kontingent und Modell (Soll = Stunden seit Di 00:00 UTC / 168 · 100 %)

Auch nach einem freien Reset in derselben Woche (Anker `~/halo-nacht/wochenanker.txt`) bleibt es bei dieser Kurve (Maintainer
23.11.2026: „die sollkurve soll aber nicht vom freien reset am samstag aus rechnen sondern immer von dienstag 01:00 auf dienstag 01:00“; ersetzt „Soll bis nächster Reset“ ab dem Anker vom 18.11.2026); Rechenstelle
`wochen_soll` in `tests/lauf-hilfen.zsh`, gemeinsam mit Morgenbrief und `volldampf_status`. Seit 20.12.2026 (Auswahlregel)
entfallen Sparmodus und Modellwahl nach dem Abstand zum Soll (`WEIT_DARUNTER`, `IM_SOLL`, `SPAR_MAX`, `RESERVE_NACHT`,
`SPAR_KOSTEN_JE_EINTRAG`, `SPAR_MODELL`, `SPAR_MAX_AUFWAND`; alte Schlüssel in der Kopie übergeht das Skript still).

| Lage | Entscheidung | Modell | Fundstelle |
|---|---|---|---|
| freies Kontingent > 0 (Soll um 20:30 − Woche) | neu, alle Stufen der Auswahlregel | Plan `MODELL_STARK`; je Eintrag nach der Aufwandszeile (bis 4 `MODELL_ROUTINE`, ab 5 das genannte; ohne Zeile komplex stark, Routine routine) | `tests/tagesroutine.sh` (ENTSCHEID_PY, `modell_nach_aufwand`) |
| freies Kontingent ≤ 0 | neu, nur Stufen 1–3 (Rot, Vorzug `~/halo-nacht/vorrang.txt`, kritisch mit „Kritisch: ja“); keine Runde ohne Mac; Wechsel der Stufen plant neu | wie oben | `tests/tagesroutine.sh` (`NUR_STUFEN`, `kritisch_zeile`) |
| Kontingent unlesbar | nichts Neues | – | `tests/tagesroutine.sh` |
| 5 h ≥ 80 % (`FUENF_STUNDEN_MAX`) | warten bis Fensterende, höchstens volle Stunde (Pause über `pausen.txt`); nachts nur die Limit-Pause | – | `tests/tagesroutine.sh` |

### Runde ohne Mac und weitere Teile der Tagesroutine

Die frühere Sparmodus-Runde gibt es nur noch als Runde ohne Mac (Mac mini belegt, freies Kontingent > 0, Modell
`MODELL_ROUTINE`, Kandidaten: Einträge, deren Aufwandszeile Sonnet ergibt, `tests/spar-aufwand.zsh kandidaten`). Scheitert
ein Eintrag, schreibt `spar-aufwand.zsh fehlversuch` die Notiz „Fehlversuch n: <Grund>“, beim zweiten Status „Fehlgeschlagen“.

| Wert | Soll | Fundstelle |
|---|---|---|
| Messung je Runde (Termin 10.12. Punkt 6, Maintainer 11.12.2026 „ja“ über director) | jede Runde ohne Mac zählt ihre eigenen Token (Sitzungs-ID der Runde samt Unteragenten), `tests/token-bilanz.py --tag <Tag> --runde <ID>` rechnet sie in Wochenpunkte um; Spalte 7 von `tagesroutine-spar.tsv`, Spalte 10 die Quelle (`schaetzung-token`, sonst Rückfall `woche` = Anstieg der Woche vor/nach in ganzen Prozent). Deutung des directors 15.12.: Umrechnung über Punkte des Tages ÷ Token des Tages (token-bilanz.py --tag), 5-Stunden-Wert nicht verwendet. Schätzung wie im Leitstand, keine Messung je Sitzung | `tests/tagesroutine.sh` (`spar_kosten`); `zsh tests/tagesroutine_stufe2_test.zsh` |
| Nachzählen (Ergänzung a, director 14.12.2026) | das Skript bildet die Kandidatenliste (`spar-aufwand.zsh kandidaten`) und gibt sie der Runde; „nichts_passend“ zählt nur, wenn Ergebnisdatei oder Berichtsabschnitt für jeden Kandidaten „kandidat <Kennung> <Grund>“ nennen, sonst gilt die Runde als Fehler (Bericht mit den fehlenden Kennungen, die nächste Runde prüft sie zuerst); keine Regeländerung | `tests/tagesroutine.sh` (`kandidaten_pruefen`, `spar_runde`); `zsh tests/tagesroutine_stufe2_test.zsh` |
| Ursachensuche (Ergänzung b, director 14.12.2026) | 20 Min. stehen ganz zur Verfügung; PcBik wurde 14.12. nach rund 5 Min. zurückgegeben, weil die Runde vorzeitig selbst aufgab (eine Grenze von 5 Min. gibt es nirgends); Restzeit mit `spar-ursache-wache.zsh --rest`, vorzeitiger Abbruch mit Zeit als Grund steht in Protokoll und Bericht | `tests/spar-ursache-wache.zsh`, `tests/tagesroutine.sh` (`ursache_vorzeitig`) |
| Prüft immer (Maintainer 8.12.2026, ENTSCHEIDUNGEN.md) | jede Runde ohne Mac prüft, ob Fehler oder Funktionen erledigt werden können, auch Reste großer Einträge: es gelten die Kandidaten der Aufwandsauswahl („nichts_passend keine Vorsortierung“ nur bei leerer Kandidatenliste); bei „Rest: …“ prüft die Runde nur den Rest gegen die Bedingungen 1 bis 5, die Kandidatenliste nennt ihn in der Spalte „Hinweis“ („Rest eines größeren Eintrags“) | `tests/tagesroutine-auftrag.md` „Kandidaten-Runde“; `tests/spar-aufwand.zsh kandidaten`; `zsh tests/board_durchgang_test.zsh` |
| Board-Durchgang (Maintainer 8.12.2026; director 8.12.2026) | einmal am Tag mit Sonnet, bevorzugt an einer Wartestelle ohne belegten Mac und ohne 5-Stunden-Bremse (abgearbeitet, leerer Plan, ausgelassen), sonst ab `BOARD_DURCHGANG_AB` 20:00 bzw. am Ende der Tagesroutine; höchstens 2 Versuche am Tag; zählt nicht als Eintrag; Schalter `BOARD_DURCHGANG` (an) | `tests/tagesroutine.sh` (`board_durchgang`); `tests/board-durchgang.zsh`; docs/board.md „Täglicher Board-Durchgang“ |
| Keine Ausschlussgründe (Ergänzung c, director 14.12.2026) | „braucht Mac-Messung“ und „Design-Umbau“ bei festem Soll und „Modell: Sonnet“ schließen nicht aus (Klarstellung, keine Regeländerung); die Kandidatenliste nennt solche Fälle in der Spalte „Hinweis“ | `tests/tagesroutine-auftrag.md` „Kandidaten-Runde“; `tests/spar-aufwand.zsh kandidaten` |
| Mac belegt (Stufe 2, Maintainer 14.12.2026 über den director) | statt zu schlafen eine Runde ohne Mac: nur Einträge, die den Mac nicht brauchen, eigene Arbeitskopie `~/halo-tagesroutine-ohne-mac` auf `pruef/tagesroutine-<datum>-ohne-mac`, Prüfung mit Logik-Tests und Linux-CI; Übernahme in den Tageszweig erst bei freiem Mac, ohne laufendes Release und ohne rote Linux-CI, danach `ci-noetig.sh` über die Commits (Thunderbird-Pfade → „lokale Prüfung offen“ für die nächste Runde bei freiem Mac); nur bei freiem Kontingent > 0, „Rot bleibt rot“ und übrige Bedingungen unverändert; die Arbeit ohne Claude in der Belegt-Warteschleife läuft „nur Linux“ (`SPAR_ARBEIT_NUR_LINUX`) | `tests/tagesroutine.sh` (`om_versuch`, `om_uebernahme`, `release_laeuft`); `tests/tagesroutine-auftrag.md` „Runde ohne Mac“ |
| Flacker-Einträge (RAS_o, Maintainer 14.12.2026 „ja freigeben zu RAS_o“) | Einträge „Tests: …“ zu Prüfungen, die in den letzten 7 Tagen in mindestens 5 verschiedenen Läufen nur durch die Wiederholung grün wurden (`tests/flacker-zaehlen.py`, Quelle `~/halo-nacht/flackern.log`, Ereignis „flackert“), sind eine normale Gruppe „Tests“ nach der Auswahlregel und zugelassen, obwohl sie nicht an der App hängen (Vorrang nur bei einer roten Prüfung oder wenn das Flackern ein Release tatsächlich verhindert, Maintainer 18.12.2026, `ENTSCHEIDUNGEN.md`): im Nachtlauf als Planschritt (`tests/nachtlauf-auftrag.md`), in der Plan-Runde der Tagesroutine als Zeile „Flacker (Skript)“, in der Runde ohne Mac als Kandidaten von `spar-aufwand.zsh waehlen` (Aufwandszeile ergibt Sonnet); sie bleiben in der täglichen Auswahl (Maintainer 20.12.2026, W9). Repariert wird die Ursache, nie Toleranz oder Zeitgrenze lockern, nie die Prüfung abschwächen („Rot bleibt rot“) | `tests/flacker-zaehlen.py`, `tests/spar-aufwand.zsh`, `tests/tagesroutine.sh` (`flacker_zeile`); Prüfungen `tests/flacker_zaehlen_test.zsh`, `tests/spar_aufwand_test.zsh` |
| Warten | stündlich neu entscheiden, solange vor `LETZTER_BEGINN` 20:30 | `tests/tagesroutine.sh` (Warteschleife bis `LETZTER_BEGINN`); `ENTSCHEIDUNGEN.md` (Tagesroutine stündlich neu entscheiden) |

**Verlauf, Stand des Baus (14.12.2026, Zweig `pruef/tagesroutine-stufe2`).** Gebaut: Stufe 2 (Runde ohne Mac) und die
Ergänzungen a, b, c; Prüfungen `zsh tests/tagesroutine_stufe2_test.zsh`, `zsh tests/tagesroutine_test.zsh`,
`zsh tests/spar_aufwand_test.zsh`, `zsh tests/spar_ursache_test.zsh`, `zsh tests/sparmodus_arbeit_test.zsh`. Auf `main`
übernimmt neon nach der Gegenprüfung. Scharf wird es erst nach der Kopie nach `~/.config/halo-spaces/` (Satz des
Maintainers, ENTSCHEIDUNGEN.md 14.12.2026).

**Verlauf, Stand des Baus (14.12.2026, Zweig `pruef/vorsortierung-board-durchgang`, Kette 1b).** Gebaut: „prüft immer“ samt Resten
großer Einträge (Regeltext und Hinweis der Kandidatenliste) und der tägliche Board-Durchgang (Zeilen oben, docs/board.md);
Prüfung `zsh tests/board_durchgang_test.zsh`. Nicht Teil dieses Baus: Stand-Abgleich ohne Claude (Stand-Zeile oben im
Eintrag; der Durchgang liest dessen Liste `~/halo-nacht/board-auffaellig.txt`, sobald es sie gibt), Kürzen langer Einträge,
Rücksetzen hängender Status. Scharf erst nach der Kopie von `tagesroutine.sh` nach `~/.config/halo-spaces/` (Satz des Maintainers).

**Verlauf, Stand des Baus (14.12.2026, Zweig `pruef/board-durchgang-rest`, Kette 1c).** (a) Stand-Abgleich ohne Claude und
`board.sh stand` (docs/board.md „Stand-Zeile und Stand-Abgleich ohne Claude“), täglich im Morgenbrief und nach jedem Push über
den Leitstand; Prüfungen `zsh tests/board_stand_test.zsh`, `zsh tests/board_test.zsh`. (b) Board-Durchgang nach Thema statt
„15 älteste“, auffällige aus `board-auffaellig.txt` zuerst (docs/board.md „Täglicher Board-Durchgang“); Prüfung
`zsh tests/board_durchgang_test.zsh`.

## Nachtlauf (`tests/nachtlauf.sh`, Kopie in `~/.config/halo-spaces/`)

| Wert | Soll | Fundstelle |
|---|---|---|
| Start | 01:30, nur wenn nichts belegt; wartet auf CI-*, sonst Ausfall | `belegt` in `tests/lauf-hilfen.zsh` |
| Planung | Director nach der Auswahlregel (`AGENTS.md` „Aufgabenliste“, Maintainer 20.12.2026); nur App, mehrere Agenten gleichzeitig; freies Kontingent = größerer Wert aus Nachtanteil und Soll 07:30 − Verbrauch (Zeile „Kontingent der Nacht (Skript)“); nur Gruppen, die bis 07:30 grün auf main sein können | `tests/nachtlauf-auftrag.md` 1a; ENTSCHEIDUNGEN.md 20.12.2026 |
| Neue Einträge | bis 04:30 | `docs/testrechner.md` „Director im Nachtlauf“ |
| Schritt 5 | bis `NACHT_GRENZE` 06:30, höchstens `NACHT_MAX_COMMITS` 6 nicht gepushte Commits | `NACHT_GRENZE`, `NACHT_MAX_COMMITS` in `tests/vorpruefung.zsh` |
| Fortsetzungen | höchstens `FORTSETZ_MAX` 4, Ende 08:00, hart 09:00 | `ENDE`, `NACHT_ENDE_TEXT`, `FORTSETZ_MAX` in `tests/nachtlauf.sh` |
| Modelle | Plan Opus, Einträge nach der Aufwandszeile; rote Prüfungen nach „Rot bleibt rot“, die Eskalation über Fable entfällt (Maintainer 20.12.2026, W7) | `docs/neon-sitzung.md` Schritte 0–6; ENTSCHEIDUNGEN.md 20.12.2026 |
| Release | höchstens eins je Nacht, zuerst der grüne Stand von `main`; nur mit Testmarke; Windows einmal je Nacht | AGENTS.md „Release“; Fable 30.11.2026 (`~/halo-berichte/2026-11-30-release-entscheidung-fable.md` Abschnitt 3, Frage 2) |
| Worker-Einträge | „In Arbeit: worker-…“ sperrt 5 h; „committet auf pruef/worker-…“ per cherry-pick übernehmen | `tests/nachtlauf-auftrag.md` (Commit a83f7b1) |
| Aufräumen | Pausen, abgelaufene Volldampf-Zeile, Zweige | `aufraeumen_abschluss`, `pausen_aufraeumen`, `volldampf_aufraeumen` in `tests/nachtlauf.sh`; `tests/aufraeumen.sh` |

## Zusammenspiel

| Frage | Regel | Fundstelle |
|---|---|---|
| Wer pusht nach `main`? | Nachtlauf (nach 01:30), von Hand gestartete Sitzungen außerhalb der Sperren, Release unter Tage (der Übernahme-Wächter entfällt, 20.12.2026) | AGENTS.md; `tests/release-unter-tage.sh` |
| Wer wartet? | Tagesroutine wartet auf `lauf.lock` des Nachtlaufs und auf CI/Testläufe (`belegt_tag`) | `tests/tagesroutine.sh`; `docs/testrechner.md` |
| Schutz 01:30 | ab 23:00 kein Code-Push, kein Testlauf über 01:30, Tagesroutine endet 22:00 | AGENTS.md „Den Nachtlauf nicht behindern“ |
| Zwei Claude-Läufe zugleich? | nie im selben Arbeitsordner; Tagesroutine beginnt erst nach dem Nachtlauf; seit 10.12.2026 arbeitet sie neben einer Sitzung in `~/halo-spaces` (eigene Arbeitskopie), vor jedem eigenen Testlauf mit Frei-Prüfung `tests/mac-frei.zsh` (Maintainer 9.12.2026) | `docs/testrechner.md` „Beginn der Tagesroutine“ |
| Wächter, Worker | Auslastungs- und Zwischen-Release-Wächter und Worker laufen im Alltag **nicht** (beenden sich ohne aktive Zeile). Einen Übernahme-Wächter gibt es nicht (Lücke 6, 20.12.2026). Ein zweiter Arbeiter frühestens ab 10.12.2026 und nur nach den Bedingungen im Bericht `2026-11-30-release-entscheidung-fable.md` | `KONT_PY` in `tests/auslastung-schleife.zsh`; `tests/zwischen-schleife.zsh` |

## Abweichungen und Fragen

| Stelle | Befund | Stand |
|---|---|---|
| `docs/testrechner.md` Auslastungswächter | „nachts eine weniger“ veraltet seit 9d2b9f0 | berichtigt |
| `docs/testrechner.md` Zwischen-Release | „bis 19:30“, Skript 22:30 (ed43f8d, `ENTSCHEIDUNGEN.md` Volldampf-Zeiten 17.11.2026) | berichtigt |
| `MAX_COMMITS_TAG` | Skript 20, Konfig 40 | entschieden 17.11.2026: 40 („1. 40 commits“) |
| ENTSCHEIDUNGEN.md 13.11. Volldampf | „doppeltes Commit-Tageslimit“, „Fortsetzungen bis 08:00“ durch 16./17.11. überholt (neuere gelten) | nur Hinweis |
| Fable | 13.11. „höchstens zwei je Nacht, einer am Tag“ (bestätigt) gegen 17.11. „bei bedarf auch fable“ | entschieden 17.11.2026: im Volldampf keine Limits für Fable, wenn der Einsatz hilfreich ist und die Produktivität erhöht; im Alltag gelten die Grenzen oben |
| Kopien in `~/.config/halo-spaces/` | `lauf-hilfen.zsh`, `tagesroutine.sh` älter als der Checkout | neon muss sie erneuern |
