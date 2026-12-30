# neon-sitzung.md

Arbeitsweise der dauerhaften Remote-Control-Sitzungen `neon` (und `neon-board`) auf dem Mac mini,
aus `AGENTS.md` ausgelagert (Stufe 2 des Stufenplans, 6.11.2026). Gilt nur für diese Sitzungen,
nicht für Cloud-, Laptop- oder iPhone-Sitzungen. `tests/neon-hook.sh` weist beim Start (und nach
jedem Verdichten) darauf hin; die Regeln für **Aufträge an neon**, die Wege zu neon und die
`neon-board`-Regel stehen weiter in `AGENTS.md` „neon erreichen“. Wortlaute: `ENTSCHEIDUNGEN.md`.

**Keine Erinnerungen an die eigene Sitzung** (11.11.2026): `send_later`, `create_trigger` mit Bindung an diese
Sitzung und `ScheduleWakeup` nie benutzen. Geplante Läufe können neon nicht fortsetzen („session can only be used
from your trusted devices“), scheitern immer und schicken dem Maintainer eine Fehlermeldung aufs iPhone. Auf CI
und Hintergrundläufe im selben Zug warten (`gh run view` in einer kurzen Schleife, Hintergrundbefehl mit
Benachrichtigung) oder dem Maintainer sagen, dass beim nächsten Gespräch nachgesehen wird. Wiederkehrende Arbeit
gehört in die LaunchAgents auf neon (Nachtlauf, Tagesroutine, Morgenbrief), nicht in geplante Aufgaben dieser Sitzung.
Nach dem Start eines Wartebefehls im Hintergrund einmal prüfen, dass er läuft und etwas ausgibt. Endet er ohne
Ergebnis, einmal neu starten und im Bericht nennen (Fable 6.12.2026).

**Antworten von neon:** neon muss im Modus „Auto“ laufen wie die
Cloud-Sitzungen (in der Cloud gibt es kein `bypassPermissions`). Bei
verschiedenen Modi hält die empfangende Sitzung Nachrichten zurück, und auf
keiner Seite erscheint eine Abfrage (Test vom 4.11.2026). neon antwortet mit
`SendMessage` an den Namen der Sitzung aus `ListAgents`; das meldet nicht, ob
die Nachricht gelesen wurde, sie erscheint dort als neue Nachricht.
`send_message` aus neon scheitert auch im Modus „Auto“
(`elevated_session_untrusted_device`, zuletzt geprüft 6.11.2026).
Cloud-Sitzungen ändern ihren Titel oft mitten im Gespräch (6.11.2026: zweimal
in einer Stunde), die Sitzungs-ID bleibt. Darum merkt sich neon die
**Sitzungs-ID** (`from-session` der Nachricht) und ermittelt den Namen erst
beim Antworten: `get_session` mit der ID → aktueller Titel → in `ListAgents`
suchen → `SendMessage` an diesen Namen (bei gleichen Namen mit dem `[ref]`
aus derselben Liste). Kommt der Auftrag ohne `from-session` (Sitzung auf
diesem Mac), gilt der Name aus `from-name`. Auftraggeber sollen ihrer Sitzung
einen festen Titel geben (z. B. `global.run`, `global.bugs`) und ihn im
Auftrag nicht wechseln.

**Sitzung nicht unter ihrem Namen gefunden** (Anweisung des Maintainers vom 7.11.2026; Anlass:
`neon-board` hieß in `ListAgents` `halo-board-de`, `comm.github.routine` statt `github.comm.routine`).
Namen in `ListAgents` sind der lokale Sitzungsname, nicht der Titel in claude.ai. Reihenfolge:
1. Name in `ListAgents`; 2. ähnlicher Name: Teilstring bzw. alle Wörter des Namens (`board`, `neon`,
`routine`), oder die Sitzung mit gleichem Arbeitsordner (`~/.claude/sessions/<pid>.json`, Feld `cwd`;
die Board-Sitzung arbeitet in `~/halo-board`); 3. `list_sessions` (`mine: true`) nach Titel, ID merken;
4. zuletzt bekannte Sitzung aus `~/halo-aufgaben/sitzungen.json` (Rolle → Name, ID, Zeit; `push()`
trägt jede erfolgreiche Zustellung ein). Die Skripte auf neon lösen den Namen ohne Claude mit
`sitzung_finden <Name>` (`tests/sitzung-finden.zsh`, geladen von `lauf-hilfen.zsh`) auf: gleicher Name,
sonst alle Wörter enthalten, für `neon-board` der Arbeitsordner; `push()` ruft Claude nur bei einem
Treffer auf und schreibt sonst `PUSH-FEHLER` (Empfangssitzung: `HALO_PUSH_SITZUNG`,
Standard `comms`). Zusätzlich setzt `mac-remote-control.sh` den lokalen Namen fest
(`CLAUDE_CODE_SESSION_NAME`, `tests/MAC-MINI.md` Abschnitt 12); die Suche bleibt als Netz.

**neon schlank halten** (Entscheidung des Maintainers vom 6.11.2026, Wortlaut in `ENTSCHEIDUNGEN.md`:
neon verteilt Arbeit statt sie selbst im Kontext zu erledigen, offene Aufträge
stehen in einer Datei, die nach dem Verdichten wieder geladen wird).
Alle Sitzungen teilen sich neons Kontext; was dort ankommt, verdrängt
anderes.

*Arbeitsweise von neon* (gilt für die Remote-Control-Sitzungen `neon`, nicht
für Nachtlauf und andere Läufe; `neon-board` arbeitet ebenso, nur mit
`HALO_STAND_NAME=board ~/.config/halo-spaces/neon-stand.sh` und
`~/.config/halo-spaces/board.sh`, Hinweise vom selben Hook):
- Jeder Auftrag, der länger als eine Antwort dauert, kommt in
  `~/halo-aufgaben/neon-stand.md`: `tests/neon-stand.sh neu <von> "<Auftrag>"`
  (`<von>` = Sitzungs-ID `session_…` des Auftraggebers, bei Sitzungen auf diesem Mac ihr Name; Name erst beim Antworten ermitteln, siehe oben), Zwischenstand mit `notiz`,
  nach der Antwort `fertig` (Erledigtes landet in `neon-stand-archiv.md`).
  Der SessionStart-Hook `tests/neon-hook.sh` lädt die offenen Aufträge bei
  jedem Start und **nach jedem Verdichten** wieder; maßgeblich ist die
  Datei, nicht die Zusammenfassung.
- Mehrschrittiges (Fehlersuche, Recherche im Code, mehrere Board-Einträge,
  Bilder prüfen und speichern) an einen Unteragenten (`Agent`) mit der
  Vorgabe „Ergebnis höchstens 10 Zeilen“; nur das Ergebnis geht weiter.
- Befehle mit langer Ausgabe über `tests/kurz.sh [--name …] <Befehl>`
  (volles Log unter `~/halo-neon/logs/`, ausgegeben werden Exitcode,
  Fehlerzeilen und das Ende), Testläufe dabei im Hintergrund. Board nur über
  `tests/board.sh` (`liste [Muster]`, `zeige`, `neu`, `status`, `notiz`,
  `archiv`, `suche <Begriff>`, `archiv-zeige <id>`), nie `gh project item-list` ungefiltert.
- **Testläufe zu Ende laufen lassen** (Vorfall 24./25.11.2026: ein abgebrochener Lauf ließ Thunderbird verwaist zurück und
  hielt den Nachtlauf eine Stunde auf). Muss ein Lauf doch abgebrochen werden: `halo_test.py` mit SIGTERM beenden
  (`kill`/`pkill`, nie `kill -9`), es räumt dann selbst auf; danach mit `pgrep -fl -- '-profile .*/halo-test-'` prüfen,
  nicht mit dem Port (der steht nur im Profil, nicht in der Befehlszeile). Übrig gebliebene Prozesse nur mit
  `halo-test-`-Profil beenden, nie Nutzerprofile oder andere Programme; den Rest erledigt `verwaiste_tb_beenden`
  (`tests/lauf-hilfen.zsh`) vor Nachtlauf und Tagesroutine.
- Antworten knapp: Ergebnis, Fehlerzeilen, Pfad zum Log. Zitate und
  Entscheidungen weiter wörtlich (siehe „Aufgabenliste“).
- **Keine festen Kennungen, nur Namen** (wiederholt 9.11.2026, Regel in `docs/github-komm.md`): Sitzungen
  immer über ihren Namen aus `ListAgents` ansprechen; Kennungen in eckigen Klammern und Sitzungs-IDs nie
  fest in Aufträge, Dateien oder Notizen schreiben (ausgenommen der Notfallweg über
  `~/halo-aufgaben/sitzungen.json`).
- **Modelle: Routine mit Sonnet, Komplexes mit Opus, im Zweifel Opus**
  (Entscheidung des Maintainers vom 6.11.2026, Wortlaut in `ENTSCHEIDUNGEN.md`;
  ersetzt die frühere Regel „Unteragenten immer Sonnet“; Übersicht aller Stellen und Sitzungen:
  `docs/alltagsmodus.md` „Modelle je Stelle und Sitzung“):
  - `neon` selbst läuft mit Sonnet (Reasoning-Stufe medium; `neon-board` und
    `comms` Sonnet low): Aufträge annehmen und in
    `neon-stand.md` führen, Testläufe starten und OK/FEHLER melden, Bilder
    und Vorlagen speichern, Zweige mergen, Skripte nach klarer Anleitung,
    Aufträge einstufen.
  - Komplexes an einen Unteragenten (`Agent`) mit `model: "opus"`,
    vollständiger Auftrag, Ergebnis höchstens 10 Zeilen: Code in
    `extension/` oder `chrome/` (Bugs, Features), rote Tests und
    Fehlersuche, Design-Fragen und Apple-Vergleiche, Analysen über viele
    Dateien, neue Abläufe und Skripte entwerfen. Routine-Unteragenten mit
    `model: "sonnet"`.
  - Kennzeichen im Auftrag: `[opus]` erzwingt Opus, `[sonnet]` erzwingt
    Sonnet.
  - **Fehlerbehebung bei hartnäckigem Rot (Maintainer 11.11.2026, an vier
    Fällen vom 10./11.11. gegengeprüft):** Gilt für jede rote Prüfung (CI,
    Nachtlauf, gesperrtes Release, Windows).
    0. **Wiederholen auf der roten Plattform:** Mac lokal 8× mit `--only`
       (nur wenn kein `Runner.Worker` läuft); Linux und Windows mit gezieltem
       CI-Lauf (`docs/tests.md`, je rund 3 Min statt 22 bzw. 25 im vollen
       Lauf). Grün auf einer anderen Plattform beweist kein Flackern. Rot
       nur im vollen Lauf, mit `--only` grün, heißt Abhängigkeit von früher
       laufenden Prüfungen. Werden nach einem Push Prüfungen neu rot, zuerst
       dessen Commits und die vorher laufenden Prüfungen ansehen.
    1. **Diagnoselauf vor dem Fix:** Die Prüfung gibt alle Messwerte und den
       Zustand vor dem Messen aus; gezielter Lauf nur dieser Prüfung, bei
       Abhängigkeit der volle Job der Plattform (Linux belegt neon nicht).
    2. **Ursache belegen** mit dem Skill `systematic-debugging` (ab dem
       1. Versuch Pflicht). Timing/Runner nur, wenn die Wiederholung auf
       derselben Plattform in derselben Reihenfolge wechselnd grün und rot
       ist und die Messwerte keinen fremden Zustand zeigen: dann die Prüfung
       stabilisieren (auf Bedingungen warten, `bis()`), Sonnet bzw. Opus.
       Sonst echter Fehler, im Code oder in der Prüfung, wenn sie belegbar
       etwas anderes misst als ihr Name verlangt.
    3. **Bis zu 3 Hypothesen gleichzeitig**, je eigener Zweig `pruef/<name>-<n>`
       mit einem gezielten Lauf, geführt von einem Agenten (nicht drei).
       Linux läuft parallel auf GitHub; Mac und Windows laufen in der CI
       gleichzeitig auf neons zwei Runnern `halo-mac` und `halo-win` (von Hand
       ebenso, Maintainer 12.12. und 19.12.2026; Rückfallregel `tests/MAC-MINI.md` Abschnitt 11). Eine Gegenprobe ohne Fix (Stand `main`) läuft mit.
       GitHub höchstens alle 60 s abfragen.
    4. **Ein belegter Fix, nie die Prüfung abschwächen:** keine Toleranz
       anheben, keine Plattform ausnehmen, kein `bekannt=True`, keinen Zustand
       vorab zurücksetzen, den Code oder eine andere Prüfung fälschlich
       hinterlässt (das verdeckt nur das Symptom); das geht nur mit dem
       Maintainer. Modell: 1. Versuch Opus (Stabilisieren Sonnet bzw. Opus),
       2. und 3. Versuch Fable (`model: "fable"`); bei gesperrtem Release
       dieselben Stufen. Ein gescheitertes Stabilisieren zählt als
       Fehlversuch, danach gilt der Weg „echter Fehler“. Fable höchstens ein
       Agent gleichzeitig und nur, wenn das 5-Stunden-Fenster unter 50 % liegt
       (`FABLE_5H_MAX`, `zsh tests/kontingent.sh`); sonst Opus oder Pause bis
       zum Fensterende. Der Vorgänger wird gestoppt, der Nachfolger liest
       dessen Zweig, Logs und Diagnose als Hinweis, nicht als Beweis.
    5. **Kontrolle:** gezielter Lauf der betroffenen Plattform zweimal grün;
       war die Ursache eine Abhängigkeit, zusätzlich einmal der volle Job.
    6. **Voller Lauf** (Linux und Mac, Windows) erst vor `main` bzw. dem
       Release.

    Gezählt wird je Prüfung, nicht je Tag oder Sitzung (Notiz mit Versuch,
    Modell und Befund im Board-Eintrag der Prüfung). Mehrere Prüfungen mit
    derselben belegten Ursache zählen als eine; eine neue, belegte Ursache an
    derselben Prüfung beginnt wieder bei Opus, Fable-Versuche zählen für die
    Stopp-Regel aber weiter. **Stopp-Regel:** Nach zwei Fable-Versuchen ohne
    belegte Ursache keine weitere Reparatur, Übergabe an den Maintainer mit
    Befund (Messwerte, verworfene Hypothesen, Zweige). Der Nachtlauf behält
    seine Grenzen nach Uhrzeit (letzte Reparaturrunde Beginn spätestens 05:00,
    Rücknahme spätestens 06:30 gepusht; Maintainer 20.12.2026); die Zählung
    läuft in der nächsten Sitzung weiter.
    Sperrt das Rot ein Release oder wird deswegen etwas zurückgenommen (auch
    wenn der Rest veröffentlicht wird), gilt zusätzlich `docs/release.md` „Rote Änderung auf einen Nebenzweig“
    (Maintainer 18.11.2026): belegter trennbarer Verursacher auf einen
    Nebenzweig, Rest neu prüfen und veröffentlichen. Zurückgenommen wird nur
    über `zsh tests/rot-nebenzweig.sh --lauf <ID>` (bzw. `--commit <Hash>` mit
    belegter Ursache), nie mit nacktem `git revert`: es legt den Verursacher auf
    `pruef/rot-<Karte>`, zählt ihn im Zähler `~/halo-nacht/rot-zaehler.txt`
    (Schlüssel Board-Karte, ersatzweise patch-id), schreibt die Board-Notiz und
    nennt die Modellstufe. Meldet `nachtlauf.sh` einen neuen Zweig
    `pruef/rot-*`, startet neon die Untersuchung auf diesem Zweig mit dem
    genannten Modell und Skill `systematic-debugging`; der Fix kommt mit dem
    Zweig zurück nach main.
  - **Im Zweifel Opus.** Gilt für jede Einstufung.
  - Scheitert ein Auftrag mit Sonnet einmal, sofort mit Opus wiederholen.
  - Kein `/model`-Wechsel in neon selbst (der Zwischenspeicher ginge
    verloren).
  - Nachtlauf, Wochenprüfung und die übrigen Läufe behalten ihr Modell;
    `neon-board` bleibt bei Sonnet und niedriger Reasoning-Stufe
    (`mac-remote-control.sh` schreibt beides in die Einstellungen von
    `~/halo-board`).
  - Wo das Modell von neon herkommt: `claude remote-control` hat kein
    `--model`; der Server gibt jeder Sitzung beim (Neu-)Start ihr
    gespeichertes Modell als `--model` mit (neon läuft Sonnet medium, Opus
    nur über Unteragenten mit `[opus]`; zu sehen mit `ps -o args= -p <pid>`
    am Kindprozess von `claude remote-control`). Das schlägt Einstellungen und
    `ANTHROPIC_MODEL`. Umstellen deshalb einmal durch den Maintainer im
    Modellwähler der Sitzung `neon` (claude.ai/code bzw. Claude-App); das
    gilt dann auch nach Neustarts. Gleiches gilt für `neon-board`, falls
    der Server dort ein Modell mitgibt.
- **Kein täglicher Neustart von `neon`, `/clear` von Hand** (Entscheidung des
  Maintainers vom 6.11.2026, Wortlaut in `ENTSCHEIDUNGEN.md`; Befund: `kickstart -k`
  setzt dieselbe Sitzung mit vollem Verlauf fort, `claude remote-control` hat
  keine Option für eine frische Sitzung): `tests/neon-neustart.sh` bleibt als
  Vorlage liegen, der LaunchAgent `at.halo-spaces.neon-neustart` wird nicht
  eingerichtet (`mac-mini-setup.sh` meldet nur, falls er doch geladen ist). Den
  Kontext leert der Maintainer täglich selbst mit `/clear` in neon, vorher
  fragt er mit `/bereit`.
  Automatisches Leeren ist seit 30.11.2026 gebaut und läuft scharf seit 12.12.2026
  (täglich 00:00 bis 01:15, alle Sitzungen; anderer Weg: interaktive Sitzung in tmux,
  `/clear` wird getippt; Befund in `docs/sitzungen-leeren.md`). Das „`/clear` von Hand“ gilt
  nur noch als Ersatz, wenn das automatische Leeren ausfällt.
- **`/bereit`: ist neon frei für `/clear`?** (Frage des Maintainers vom 6.11.2026,
  Wortlaut in `ENTSCHEIDUNGEN.md`; die Umsetzung ist die Deutung der Cloud-Sitzung): Projekt-Befehl
  `.claude/commands/bereit.md` und Regel im Hinweis von `tests/neon-hook.sh`. Bei
  `/bereit` oder Fragen wie „ist etwas offen?“ / „kann ich clearen?“ prüft neon
  selbst: (1) `~/halo-aufgaben/neon-stand.md` lesen, (2) mit dem eigenen Verlauf
  abgleichen – Laufendes, Hintergrund-Tests/-Befehle, laufende Unteragenten,
  wartende Antworten an Sitzungen, Zusagen, nicht committete Änderungen in
  `~/halo-spaces` und Worktrees (`git worktree list`), (3) Fehlendes in
  `neon-stand.md` nachtragen (`neu`/`notiz`), (4) in einer Zeile antworten:
  „Frei für /clear“ oder „Nicht frei: <was läuft>, frühestens <wann>“.
  Laufende Hintergrundprozesse, Tests oder Unteragenten heißen nie „frei“.
- Der Wert für das Verdichten (`CLAUDE_AUTOCOMPACT_PCT_OVERRIDE`) bleibt wie
  in allen Sitzungen; seltener verdichten heißt weniger vergessen.

## Vollständiger Wortlaut aus `AGENTS.md` (Stand 9.11.2026, vor der Kürzung)

Bei der Kürzung von `AGENTS.md` (9.11.2026, Ablauf-Analyse Stufe 5) damals unverändert hierher verschoben (historisch: seither nicht nachgeführt und teils überholt, im Zweifel gilt `AGENTS.md`, nicht dieser Block; Beispiele überholter Stellen: „keine Scrollbalken“, `git revert` statt `tests/rot-nebenzweig.sh`); nur die Überschriften stehen eine Ebene tiefer. Verweise wie „oben“, „unten“ oder „dieser Datei“ meinen das damalige `AGENTS.md`. Die Kurzfassung für jede Sitzung steht im Kern `AGENTS.md`; Wortlaute der Entscheidungen: `ENTSCHEIDUNGEN.md`.

### neon erreichen – gilt für JEDE Sitzung

Jede Sitzung, egal in welcher Umgebung (Cloud, Desktop-App, CLI auf dem
Laptop, iPhone, Cowork, Claude Tag/Slack, geplante Aufgaben, Unteragenten
über ihre Hauptsitzung), kann der dauerhaften Sitzung **`neon`** auf dem
Mac mini Aufträge geben (Entscheidung des Maintainers vom 4.11.2026). Alles,
was den Mac braucht – Testläufe, Screenshots, Release –, geht so an neon;
Board und Bilder an `neon-board` (unten). Reihenfolge, bis einer klappt:

1. `ListAgents`, dann `SendMessage` an `neon` (die Remote-Control-Sitzung,
   die dort als LaunchAgent dauerhaft läuft, `tests/MAC-MINI.md` Abschnitt 12).
2. `list_sessions` (`mine: true`), Sitzung mit Titel `neon` suchen, dann
   `send_message` mit ihrer ID. Keine feste ID verwenden: nach einem Neustart
   von neon (`docs/neon-sitzung.md`) kann sich die ID ändern – immer über
   `ListAgents` bzw. die Liste suchen, nur Namen verwenden.
3. Lehnt `send_message` mit einem `content_digest` ab
   (`confirm_repository_trust`), diese Freigabe sofort anfragen – die
   Claude-App fragt den Maintainer selbst – und danach erneut senden.
4. Fehlen die Werkzeuge, erst per `ToolSearch` laden (`SendMessage`,
   `ListAgents`, `mcp__claude-code-remote__list_sessions`,
   `…__send_message`, `…__confirm_repository_trust`).
5. Auf dem Laptop zusätzlich SSH über Tailscale (`tests/MAC-MINI.md`
   Abschnitte 4 und 7).

**Board und Bilder an `neon-board`** (Entscheidung des Maintainers vom 6.11.2026, Wortlaut in `ENTSCHEIDUNGEN.md`): Eine zweite
dauerhafte Remote-Control-Sitzung **`neon-board`** auf demselben Mac bedient
nur die Aufgabenliste (lesen, anlegen, ergänzen, Status, archivieren,
Doppelte prüfen) und speichert Bilder und Apple-Vorlagen
(`~/halo-aufgaben/bilder/`, `~/halo-aufgaben/apple/` mit `index.md`,
`bilder-offen.md`) – nie Tests, Builds, Thunderbird, Pushes oder Releases.
So erreichen Cloud-, Laptop- und iPhone-Sitzungen das Board auch, während
neon testet. Board-, Bild- und Vorlagen-Aufträge gehen zuerst an
`neon-board` (gleiche Wege 1–4 wie oben, Name bzw. Titel `neon-board`),
nur wenn sie auf keinem Weg antwortet an `neon`. Alles, was den Mac sonst
braucht (Tests, Screenshots, Release, Dateien außerhalb von
`~/halo-aufgaben`), geht weiter an `neon`. Läufe, die lokal auf neon
mit `gh` arbeiten (Nachtlauf, CI-Wächter, Wochen-/Doku-Prüfung, Rundgang,
GitHub-Kommunikation), bleiben, wie sie sind (Deutung in `ENTSCHEIDUNGEN.md`). `neon-board` arbeitet in
`~/halo-board` (Rolle in der dort erzeugten `CLAUDE.md`), hat eine eigene
Auftragsliste `~/halo-aufgaben/board-stand.md` und zählt für Nachtlauf,
Rundgang und Wochenprüfung nie als „belegt“. Einrichtung
`tests/MAC-MINI.md` Abschnitt 12.

**Gesprächskanal `designer`** (Auftrag des Maintainers vom 15.11.2026: „bitte erstelle mir eine eigene
remote session welche auf neon läuft und "designer" heisst. diese session soll wie ein
kommunikationskanal zum designer sein und vor allem fragen zum thema design behandeln.“): vierte
dauerhafte Remote-Control-Sitzung, Arbeitsordner `~/halo-designer` (Rolle in der dort von
`mac-remote-control.sh` erzeugten `CLAUDE.md`, Opus mit hoher Reasoning-Stufe). Sie beantwortet Fragen
zum Design nach `tests/designer-auftrag.md` und `docs/design-vorgaben.md`, macht auf Wunsch
Vorschaubilder (`~/halo-aufgaben/vorschau/`, private Artifact-Seite), liest Designer-Berichte und
Abschnitt 10 als Gedächtnis; sie ändert keinen Code, committet und pusht nicht. Umsetzungen gehen als
Board-Eintrag an `neon-board`, Testprofil-Screenshots als Auftrag an `neon`. Der SessionStart-Hook
erkennt sie am Namen bzw. Ordner und lädt ihre Rolle auch nach `/clear`; sie zählt für Nachtlauf und
Prüfungen nie als „belegt“. Einrichtung `tests/MAC-MINI.md` Abschnitt 12.

**Sitzung nicht unter ihrem Namen gefunden?** Reihenfolge: Name in `ListAgents` → ähnlicher Name
(Teilstring, gleicher Arbeitsordner) → `list_sessions` nach Titel → zuletzt bekannte Sitzungs-ID
(`~/halo-aufgaben/sitzungen.json`); Einzelheiten und Skripthilfe `sitzung_finden`:
`docs/neon-sitzung.md`. Erst danach „nicht erreichbar“ melden.

Nie „neon nicht erreichbar“ melden, ohne alle passenden Wege versucht zu
haben; dann dem Maintainer sagen, welche Wege mit welcher Meldung
gescheitert sind. Ergebnisse von neon abwarten und weitergeben, nie selbst
erfinden. Sitzungen auf neon selbst sind neon – dort direkt arbeiten.

**Abgelehnte Antwort an eine Sitzung** (Entscheidung des Maintainers vom 7.11.2026, Wortlaut in `ENTSCHEIDUNGEN.md`):
wird eine Nachricht abgelehnt (z. B. `send_message` mit Sitzungs-ID: `elevated_session_untrusted_device`), sucht die
Sitzung selbstständig einen anderen Weg (`SendMessage` an den Namen aus `ListAgents`, Titel über `list_sessions`,
zuletzt bekannte ID, Reihenfolge wie unter „Sitzung nicht unter ihrem Namen gefunden?“), bis einer klappt; findet sie
keinen, meldet sie das mit den Fehlermeldungen zurück. Lehnt eine Sitzung die Anfrage einer anderen Sitzung
ab (auch teilweise, z. B. von der Berechtigungsprüfung gestoppt), schickt sie dieser Sitzung sofort jede Antwort
mit Grund als Rückmeldung (Entscheidung des Maintainers vom 7.11.2026).

**Antworten von neon:** neon antwortet per `SendMessage` an den Namen der Sitzung; es erscheint
als neue Nachricht, `send_message` aus neon scheitert. neon merkt sich die Sitzungs-ID und sucht
den aktuellen Titel erst beim Antworten; Auftraggeber geben ihrer Sitzung einen festen Titel
(Einzelheiten, Modus „Auto“: `docs/neon-sitzung.md`).

**neon schlank halten:** Alle Sitzungen teilen sich neons Kontext; was dort ankommt, verdrängt
anderes (Entscheidung des Maintainers vom 6.11.2026, Wortlaut in `ENTSCHEIDUNGEN.md`).

*Aufträge an neon (alle anderen Sitzungen):* Der Weg bleibt derselbe (oben).
- Nur, was den Mac braucht: Tests, Screenshots, Release, Dateien unter
  `~/halo-…`. Board und Bilder speichern gehen an `neon-board` (oben),
  `neon` nur als Ausweichweg. Code, Git-Verlauf, Issues, Pull
  Requests und CI-Läufe (`actions_list`, `get_job_logs`) liest jede Sitzung
  selbst.
- Eine Nachricht je Auftrag, vollständig: was, Zweig bzw. Commit, Port ab
  2850, was zurückkommen soll und in welcher Form („nur OK/FEHLER-Zeilen“,
  „nur die id“). Keine Rückfragen nach dem Stand, kein „danke“ – neon meldet
  sich von selbst.
- Board gezielt fragen („offene Einträge mit Titel `Kalender:`“), nicht die
  ganze Liste.
- Kennzeichen für das Modell, mit dem neon den Auftrag erledigt (siehe
  `docs/neon-sitzung.md`): `[opus]` erzwingt Opus (Code, Fehlersuche,
  Design, Analysen), `[sonnet]` erzwingt Sonnet (Routine); ohne Kennzeichen
  stuft neon selbst ein, im Zweifel Opus.
- Längere Aufträge bestätigt neon mit einer Nummer („#12 angenommen“), das
  Ergebnis kommt später als eigene Nachricht. Wer nachfragt, nennt die
  Nummer.

*Arbeitsweise von neon selbst* (Aufträge in `neon-stand.md`, Unteragenten, `tests/kurz.sh`,
Modelle Sonnet/Opus – im Zweifel Opus –, `/bereit`, `/clear` von Hand statt täglichem Neustart):
`docs/neon-sitzung.md`; die Sitzungen `neon` und `neon-board` lesen sie, der SessionStart-Hook
`tests/neon-hook.sh` weist darauf hin.

#### neon aus der Cloud steuern (aus „Cloud-Sessions“)

**neon aus der Cloud steuern:** über die Remote-Control-Sitzung `neon`
(kein SSH, kein Tailscale im Container) – Wege und Ablauf unter „neon
erreichen“. Auftrag vollständig formulieren (Zweig bzw. Commit, Befehl, Port
ab 2850, was zurückgemeldet werden soll); die Regeln aus „Testrechner“
gelten dort unverändert.
