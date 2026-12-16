# Regelwerk Kontingent: Zustand, Bremsen, Aufgabenzuteilung

Eine Seite für alle Läufe (Tagesroutine, Nachtlauf, Auslastungswächter, Zwischen-Release-Wächter). Auftrag des
Maintainers (18.11.2026): „wichtig ist, dass wir am ende ein globales regelwerk haben dass unsere produktivität im
hinblick auf das token kontingent steuert und jeweils entsprechende tasks zuweist, je nach token-aufwand bzw.
zeitlichen aufwand“. Diese Seite fasst zusammen und verweist; Einzelheiten und Wortlaute: `docs/alltagsmodus.md`,
`docs/volldampf-regelwerk.md`, `docs/testrechner.md` „Volldampf“, `ENTSCHEIDUNGEN.md`. Zeiten Wiener Zeit, Punkte =
Prozentpunkte des Wochenkontingents („alle Modelle“). Bei Widerspruch gilt der Code (Fundstellen unten), dann diese Seite.

## 1. Messwerte (eine Quelle)

| Wert | Quelle | Regel |
|---|---|---|
| Woche, 5-Stunden-Fenster, Fensterende | `tests/kontingent.sh` → `~/halo-nacht/kontingent.json` | ohne Wochenwert („seven_day“) gilt die Woche als nicht lesbar, nie 0 oder 5-Stunden-Wert |
| Soll (Sollkurve) | `wochen_soll` in `tests/lauf-hilfen.zsh` | Alltag (Tagesroutine, Morgenbrief): Stunden seit Di 00:00 UTC (Di 01:00 Wiener Zeit) / 168 × 100 %, auch nach freiem Reset; der Anker zählt nicht (Maintainer 23.11.2026, ersetzt „Soll bis nächster Reset“ vom 18.11.2026) |
| Soll der Kalenderwoche (Wochenzeit) | `kalender_soll`/`kalender_woche` in `tests/lauf-hilfen.zsh` | Auslastungswächter, Leitstand, Tagesroutine im Volldampf und Drossel (Maintainer 20.11.2026): Wochenzeit % = 100 − (resetsAt − jetzt) / 6048 s, resetsAt aus `kontingent.json` (`seven_day`), sonst Di 00:00 UTC; auch nach freiem Reset (kein Anker, keine 48-h-Kurve) |
| Freier Reset (Anker) | `wochen_reset_erkennen` | Sturz der Woche um ≥ 20 Punkte ohne automatischen Reset dazwischen; nur echte Messwerte (nie Platzhalter); verfällt am automatischen Reset |
| Fenster-Takt | `fenster_takt`/`FENSTER_DEF_PY` in `tests/lauf-hilfen.zsh` (Wächter `pruefen`, Tagesroutine `ENTSCHEID_PY`) | Takt = verstrichener Anteil des 5-Stunden-Fensters + 25 Punkte (`FENSTER_RESERVE`); Fensterende unbekannt = kein Takt |

## 2. Zustände und was je Zustand gilt

| Zustand | Erkennung | Tagesroutine | Nachtlauf | Auslastungswächter | Zwischen-Release-Wächter |
|---|---|---|---|---|---|
| **Alltag** | keine aktive Zeile in `volldampf.txt` | 09:00–20:30 (Ende 22:00); Abstand < −8: alles Opus (Fable bei 5 h < 50 %); −8…0: Opus/Sonnet; über dem Soll (Abstand > 0, auch über `SPAR_MAX`, Maintainer 12.12.2026): Sparmodus Sonnet, Auswahl nach der Auswahlregel in `AGENTS.md` „Aufgabenliste“ (Maintainer 16.12.2026), eingeschränkt auf offene App-Einträge mit „Aufwand: <n> · Modell: Sonnet“, n ≤ `SPAR_MAX_AUFWAND` (Start 4, keine feste Tagesgrenze, nur die Kostenprüfung;  `tests/spar-aufwand.zsh`, Maintainer 11.12.2026); gescheitert: Aufwand + 2, nie wieder automatisch; reichen die angesparten Punkte nicht, stündlich warten | 01:30, Director plant den Nachtanteil auch über dem Soll, nur App, mehrere Agenten (Maintainer 8.12.2026 Punkte 1 und 2), Schritt 5 bis 06:30, Ende 08:00 | läuft nicht | läuft nicht |
| **Endspurt** (Maintainer 8.12.2026 Punkt 3; noch nicht gebaut) | Vorschau ab So 18:00 sagt: Ziel 99 % am Di 00:00 wird verfehlt | Montag nach dem Nachtlauf ohne Sollkurve und Sparmodus, mehrere Agenten, Vorratsliste des directors; Reserve entfällt (gebaut: Sparmodus montags Reserve 1) | Montag 01:30 voll planen | unberührt | unberührt |
| **Volldampf aktiv** | Zeile aktiv (`volldampf_aktiv` = 0) | 08:45–23:30 (Ende 23:59); Soll und Sparmodus bremsen nicht; Fenster-Takt wie der Wächter (über Takt: warten, bis er aufholt, höchstens volle Stunde); Opus/Sonnet, Fable bei 5 h < 100 % | Fortsetzungen bis 08:45, Grenzen 40 Commits / 50 Fortsetzungen | alle 10 Min., bis `MAX_WORKER` (6); tags Start bei Woche < Soll der Kalenderwoche **oder** 5 h < 60 %; nachts (vor 09:00 oder Nachtlauf läuft) nur bei Woche < Soll; Fable bei ≥ `FABLE_ABSTAND` Punkten unter Soll (Standard 20, auslastung.conf auf neon 5) | alle 5 Min., Push-Beginn 09:00–22:30 (danach warten), Release bis 24:00; ab 3 Thunderbird-Commits; Director-Urteil (Opus, nur lesend, höchstens 6 je Tag, je Schlüssel gemerkt, kein Aufruf ab 95 % im 5-Stunden-Fenster) |
| **Volldampf, Fenster knapp** | 5 h ≥ 70 / 80 / 85 / 90 % | ab 80 %: nichts Neues bis Fensterende | Limit-Pause 30 Min. bei Abbruch | ab 70 %: nur Klasse „tokenarm“ (Sonnet, höchstens ein tokenarmer Worker); ab 85 % (bis unter 98 %): Windows-Rundgang, einmal je Tag; ab 90 %: kein Worker-Start | ab 85 %: Release schon ab 1 Thunderbird-Commit (CI und Windows nutzen die Pause) |
| **Volldampf, mehr verbraucht als Woche vergangen** | Drossel-Stufe 1–3 (`drossel_stufe`, `~/halo-nacht/drossel-stufe.txt`; d = Woche − Wochenzeit > 0) | Stufe 1: nur kein Fable (Plan und komplexe Einträge bleiben Opus); 2: nur jede zweite Runde nach einer echten Runde; 3: nichts Neues bis zur vollen Stunde; roter Prüfzweig und Release unter Tage nie gebremst | unberührt | kein neuer Worker; Windows-Rundgang startet (einmal je Tag, 09:00–22:00, nicht belegt) | unberührt |
| **Volldampf pausiert** | Woche ≥ 98 % (Marke `volldampf-beendet.txt`) | Alltagsregeln (weit über Soll: Sparmodus) | Alltagsgrenzen | wartet, liest Kontingent stündlich | wartet |
| **Nach freiem Reset** | Anker in `wochenanker.txt` | Volldampf läuft von selbst weiter; Soll der Kalenderwoche (Alltag: Soll ab Di 01:00, seit 23.11.2026 ohne Anker) | wie Volldampf | Soll der Kalenderwoche (seit 20.11.2026) | wie Volldampf |
| **Automatischer Reset** | Di 00:00 UTC (01:00 Winter, 02:00 Sommer) = `bis` | ab dann Alltag | ab 01:30 Alltag, räumt Zeile weg | endet beim nächsten Takt | endet beim nächsten Takt |

## 3. Bremsen in fester Reihenfolge (die erste, die greift, entscheidet)

1. **Pause** in `~/halo-nacht/pausen.txt` (je Routine, mit Ablauf).
2. **Zeitregeln**: Push-Sperre 01:30–09:00, ab 23:00 kein Code-Push, Nachtlauf-Schutz (kein Worker-Testbeginn 01:10–01:45), Zeitfenster der Tagesroutine.
3. **Belegt** (`belegt()`): CI auf dem Runner, Testlauf, Marionette-Port, Windows-VM, release.sh/publish.sh, andere Sitzung.
   Tagesroutine und Sitzungen-Leeren prüfen seit 10.12.2026 nur den Mac mini selbst (`mac_belegt` bzw. `BELEGT_OHNE_SITZUNG=1`):
   eine andere Sitzung, die nur im Repo arbeitet, hält sie nicht auf; vor jedem eigenen Testlauf prüft die Tagesroutine mit
   `tests/mac-frei.zsh`, ob der Mac mini frei ist (Maintainer 9.12.2026, `ENTSCHEIDUNGEN.md`).
   **Vorrang des Zwischen-Release** (neon-Auftrag #48, 19.11.2026; Anlass: 3.33.0 wartete über 60 Minuten auf „belegt“, weil
   Worker und Tagesroutine laufend neue Testläufe begannen): Hat der Zwischen-Release-Wächter einen fälligen grünen Stand und
   ist neon belegt, schreibt er `~/halo-nacht/zwischen-faellig.txt` (je Takt erneuert, auch während des ganzen Release-Laufs;
   frisch = jünger als 60 Minuten und Wächter lebt). Solange sie frisch ist: der Auslastungswächter startet keine Worker (auch
   keinen Rundgang), der Zeitfenster-Hook weist neue Testläufe ab („Zwischen-Release fällig, bitte warten“), auch mit
   `HALO_LAUF` (Tagesroutine), nur nicht für `HALO_LAUF=zwischen-release` und `nachtlauf`. Laufende Testläufe brechen nie ab,
   der Wächter wartet. Die Marke fällt nach Release, Rot oder Abbruch, wenn kein Stand mehr fällig ist, und nach 120 Minuten
   Warten auf denselben Stand (`ZS_VORRANG_MAX`, Meldung an neon). Die Meldung „belegt über 60 Min.“ an neon bleibt.
   Wartezeiten des Nachtlaufs vor dem Start (Maintainer 18.11.2026, `nachtlauf_warten` in `tests/vorpruefung.zsh`): CI bis zu
   ihrem Ende, längstens 03:30; Testlauf, Thunderbird mit Marionette, Marionette-Port bis 60 Minuten ab dem ersten Sehen;
   release.sh/publish.sh bis 20 Minuten (dauert wenige Minuten); andere Claude-Sitzung (der Lauf des Maintainers geht immer
   vor), Windows-VM und ungespeicherte Änderungen: sofort auslassen. Keine Wartezeit über 03:30 hinaus; danach „ausgelassen“
   mit Bericht und Push. Begründung 03:30 (nicht 04:00): bis 06:30 (Alltag; Volldampf 08:45) bleiben drei Stunden für Arbeit,
   Push, CI-Runde (35–50 Minuten) und Release, die Vollrunde startet noch vor ihrer Grenze 04:30. Die Wochenprüfung (So 08:00)
   wartet seit 18.11.2026 genauso (`woche_warten`, Maintainer: „ja die wochenprüfung ebenfalls“), nach dem Nachtlauf (bis 09:15)
   mit CI-Grenze 10:00 statt fest 90 Minuten (eine CI ab 09:00 ist auch dunkel vorher fertig; die Tagesroutine Sa/So wartet so
   lange). Andere Läufe warten wie bisher.
4. **Wochenlimit**: Status nicht „allowed…“ oder Woche ≥ 98 % → Volldampf pausiert, Alltagsregeln.
4a. **Kontingent-Drossel (Woche)** (nur Volldampf, Wächter und Tagesroutine, seit 19.11.2026; seit 20.11.2026 nach der Kalenderwoche, Maintainer: „aber es geht mir ja immer darum wieviel % token wir noch im vergleich zur verbleibenden restzeit bis zum reset kommenden dienstag um 01:00 haben.“, „ja, stell die ampel so um. wäre es nicht alarmierender, wenn wir mehr % token als % woche verbraucht haben?“): d = Verbrauch der Woche (%) − vergangene Wochenzeit (%, `kalender_woche`, Di 01:00 bis Di 01:00, resetsAt), keine Hochrechnung mehr. Stufe nach d: 0 (d ≤ 0) wie bisher; 1 (0 < d ≤ 5) keine neuen Worker, Tagesroutine nur kein Fable (Plan und komplexe Einträge bleiben Opus, Routine ist im Volldampf ohnehin Sonnet); 2 (5 < d ≤ 15) Tagesroutine nur jede zweite Runde; 3 (d > 15) Tagesroutine nichts Neues bis zur vollen Stunde. Ab 90 % verbraucht Stufe 3 nur, wenn zugleich d > 0 (sonst ist „≥ 90 %“ nur das Rot des Dashboards). Zurück erst 1 Punkt unter der Grenze; keine Drossel (Fail-open), wenn `kontingent.json` fehlt oder unlesbar ist, ihr Stand älter als 3 h ist, jetzt nach resetsAt liegt oder der Stand vor dem Wochenbeginn liegt. Gilt auch nach einem freien Reset (nur die Kalenderwoche zählt). Grenzen 0/5/15 und Hysterese 1 sind eine Deutung von neon (`ENTSCHEIDUNGEN.md` 20.11.2026). Nachtlauf, Zwischen-Release, Tests, Reparatur roter CI (auch der rote Prüfzweig der Tagesroutine), Release unter Tage und Windows-Rundgang nie.
5. **5-Stunden-Fenster hart**: Wächter ab 90 %, Tagesroutine ab 80 %.
6. **Fenster-Takt** (Wächter; Tagesroutine nur im Volldampf, seit 18.11.2026): 5 h über Takt → kein neuer Worker bzw. Eintrag.
7. **Drossel** (nur Wächter, seit 18.11.2026 Aufgabenzuteilung): 5 h ab 70 % → kein tokenschwerer Worker mehr, nur Klasse „tokenarm“ (`MODELL_TOKENARM` sonnet, höchstens `TOKENARM_MAX` 1 gleichzeitig; vorher „höchstens eine Arbeits-Sitzung“).
8. **Sollkurve**: Alltag Tagesroutine (Sparmodus, „nichts Neues“; im Endspurt am Montag nicht); Wächter (Soll der Kalenderwoche) nachts nur unter Soll, tags unter Soll oder Fenster < 60 %. Den Nachtlauf bremst sie nicht: er plant seinen Anteil auch über dem Soll.
8a. **Anteile des Wochenbudgets** (Maintainer 8.12.2026 Punkt 1, Zahlen nur in `docs/alltagsmodus.md` „Wochenbudget und Endspurt“): Vorrang Nachtlauf, dann Tagesroutine, dann die Sitzungen von Hand; ist der Tagesanteil der Sitzungen verbraucht, antworten sie bis 00:00 (Ende des Tages) nur noch dem Maintainer, geben keine Aufträge weiter, starten keine Agenten und werden geleert. Messung im Leitstand noch nicht gebaut.
9. **Modellwahl** (keine Bremse): Abstand und 5 h wählen Haiku/Sonnet/Opus/Fable.

Keine Doppelbremse: 4a wirkt nur im Volldampf auf Wächter und Tagesroutine (Stufe 1–3 erst nach 1–4), 7 wirkt nur auf den Wächter, 5 je Lauf mit eigener Schwelle (Wächter 90 %, Tagesroutine 80 %), 6 auf Wächter und Tagesroutine im Volldampf, 8 auf beide nach eigener Kurve; der Nachtlauf bremst nur
über 1–4 und die Limit-Pause. Laufende Arbeit wird von 4–8 nie abgebrochen, nur kein neuer Beginn.

## 4. Aufgabenzuteilung nach Aufwand

Welche Einträge drankommen, regelt allein die Auswahlregel in `AGENTS.md` „Aufgabenliste“ (Maintainer 16.12.2026); die
Tabelle ordnet nur Modell und Lauf zu. Der Sparmodus gilt nur über dem Soll und bleibt dort unverändert.

| Klasse | Token | Zeit | Beispiele | Wer und wann (heute umgesetzt) |
|---|---|---|---|---|
| T1 schwer | sehr hoch | mittel | Fehlersuche ohne belegte Ursache, Analyse, Design-Grundsatz | Fable nur mit Beleg; Wächter bei ≥ `FABLE_ABSTAND` Punkten unter dem Soll der Kalenderwoche; Tagesroutine nach Opus-Fehlschlag; Nachtlauf „Rot bleibt rot“ |
| T2 Code | hoch | mittel | Bugs, Features, Prüfungen | Opus: Plan und „komplex“ der Tagesroutine, Worker, Nachtlauf; kurz und nur lesend: Director-Urteil über Zwischen-Releases (höchstens 6 je Tag) |
| T3 Routine | mittel | kurz | kleine Korrekturen, Texte in Code | Sonnet: „routine“ der Tagesroutine und Sparmodus (vorsortiert, seit 8.12.2026 statt Haiku); Wächter ab 70 %: Worker Klasse „tokenarm“ (b) |
| T4 Text | niedrig | kurz | README, Notizen, Doku | Sonnet (Zwischen-Release-Vorbereitung) |
| Z1 Prüfen | kaum | lang | CI, Windows-Lauf, Warten auf Tests, Prüfung wiederholen | Zwischen-Release-Wächter (ab 85 % Fenster schon ab 1 Commit), Nachtlauf; Wächter ab 70 %: Worker Klasse „tokenarm“ (a); Sparmodus-Arbeit ohne Claude, immer wenn der Mac mini frei ist (Maintainer 8.12.2026 Punkt 5, Zeiten `docs/alltagsmodus.md`) |
| Z2 Release | kaum | lang | release.sh, publish.sh | Nachtlauf; Volldampf: Zwischen-Release-Wächter (roter Lauf vorher einmal wiederholt, jedes Ergebnis an neon, `docs/release.md`) |
| Z3 VM, Bilder | kaum | lang | Windows-Rundgang, Bilder | Rundgang-Routine nach Plan; Windows-Rundgang (offener Bildauftrag `RUNDGANG_NR` in `neon-stand.md`): Wächter ab 85 % im 5-Stunden-Fenster oder bei greifender Kontingent-Drossel (Stufe ab 1, `RUNDGANG_BEI_DROSSEL`; Maintainer 19.11.2026: „Der start sollte nicht nur das 5h-limit sondern auch das wochenlimit und aktuelle wochenkontingent berücksichtigen“), nie beim Wochenlimit oder ab 98 % im Fenster, 09:00–22:00, nicht belegt, kein Nachtlauf, einmal je Tag, bis erledigt (Sonnet, Rahmen `tests/auslastung-rundgang.md`) |

Klasse „tokenarm“ (Maintainer 18.11.2026: „ich folge allen empfehlungen von dir.“): ab 70 % im 5-Stunden-Fenster startet der
Wächter nur noch Worker dieser Klasse; ihr Auftrag (`tests/auslastung-auftrag.md` „Klasse tokenarm“) erlaubt (a) Prüfaufträge
(Prüfung wiederholen, Ergebnis als Notiz) und (b) kleine Routine mit benannter Ursache in einer Datei, nie T1/T2, Fable,
Bug-Jagd, Reihen oder Features; wird es größer: zurück. Bei Volldampf-Pause startet der Wächter gar nichts.

Grundsatz: Fenster und Woche unter Takt bzw. Soll → T1/T2 zuerst (im Volldampf die token-intensivsten zuerst);
Fenster knapp (≥ 85 %) oder Volldampf pausiert → Z-Klassen, die kaum Token brauchen; nachts nur unter Soll.

Rotes Release (Maintainer 18.11.2026, `docs/release.md` „Rote Änderung auf einen Nebenzweig“): das Modell der Untersuchung
richtet sich nach dem Zähler `~/halo-nacht/rot-zaehler.txt` (`rot_stufe`, 14 Tage; 1 Opus, 2 und 3 Fable unter 50 % im
5-Stunden-Fenster, ab 4 Maintainer), die Bremsen in Abschnitt 3 gelten unverändert davor.

## 4a. Fable und manueller Reset (Stand 21.11.2026)

Wortlaut des Maintainers: `ENTSCHEIDUNGEN.md` „Fable maximal ausnutzen“. Hier nur der laufende Stand:

- Der Maintainer hat zwei „Fable reset“ (laut `docs/testrechner.md` bis 9. März) und löst einen **nur von Hand** aus, erst bei vollem Fable-Anteil der Woche. Keine Sitzung löst ihn aus.
- **Bis zu diesem Reset:** Fable maximal nutzen, wo es Produktivität bringt (Fehlersuche, Analyse, schwierige Umbauten), höchstens ein Fable-Agent zugleich.
- **Nach dem Reset:** wieder die normalen Obergrenzen (`FABLE_JE_LAUF`, `FABLE_5H_MAX`, Sollkurve), kein Ausreizen und kein Nachladen. **Reset durchgeführt: 21.11.2026 am späten Abend (Meldung des Maintainers „Fable reset wurde jetzt durchgeführt“); seitdem gelten die normalen Obergrenzen, einer der zwei „Fable reset“ ist verbraucht, einer bleibt (bis 9. März).**
- Den Fable-Wert kann neon nicht lesen (`tests/kontingent.sh` liefert nur Woche gesamt und 5 Stunden). Der Maintainer meldet ihn; zuletzt 82 % am 21.11.2026 (abends, Woche gesamt 91 %). Wer es für eine Entscheidung braucht, fragt nach dem aktuellen Wert.
- Die Obergrenzen in `~/.config/halo-spaces/tagesroutine.conf` ändern sich nur auf Zahlen des Maintainers.
- **Wirkung des Resets (Maintainer 21.11.2026):** „wenn unser fable kontingent bei 100% steht und damit verbraucht ist werde ich einen manuellen fable reset durchführen. dadurch wird auch unser fable verbrauch wieder vom wochenkontingent abgezogen und wir haben wieder mehr zu verbrauchen“. Nach dem Reset sinkt also auch der Wochenwert aus `tests/kontingent.sh`; der Maintainer meldet den Reset, vorher keine Planung darauf.

## 5. Lücken (Vorschläge, brauchen eine Entscheidung)

