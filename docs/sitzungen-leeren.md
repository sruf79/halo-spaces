# Dauerhafte Sitzungen automatisch leeren

Stand 30.11.2026: gebaut und an einer Wegwerf-Sitzung belegt, am 4.12.2026 nachgebessert, **scharf seit 12.12.2026** (täglich 00:00 bis 01:15, Maintainer 12.12.2026 „ja“,
`ENTSCHEIDUNGEN.md`); der Einschaltplan unten ist erledigt und bleibt als Verlauf stehen. Wunsch des Maintainers vom
20.11.2026: „ich brauche eine lösung für clear welche automatisch und ohne mein handeln funktioniert“;
ein Neustart des Mac ist keine Option. Am 30.11.2026 vorgezogen: „Bitte fable den task mit dem
automatischen clear für jede session so bald wie möglich zu erledigen und einzubauen“. Alles Weitere
hier ist Befund und Deutung des Agenten.

## Befund

Geprüft am 30.11.2026 mit Claude Code 2.1.332 auf neon, nur an einer eigenen Wegwerf-Sitzung.

| Weg | Ergebnis |
|---|---|
| Dienst neu starten (`launchctl kickstart -k`) | nicht leer: der Server meldet dieselbe Umgebung wieder an und bekommt die alte Unterhaltung zurück |
| Merker `bridge-pointer.json` löschen, dann starten | kein Weg: der Server lehnt ab („This folder is already served …“) |
| neue Unterhaltung anlegen lassen (Server beim Start, andere Sitzung, `--spawn`, `--session-id`, `--continue`) | kein Weg: mit „Vertrauenswürdige Geräte“ darf nur ein Gerät des Maintainers eine Unterhaltung im Server anlegen, archivieren oder ansprechen; auf neon endet das mit „elevated session requires a trusted device“ |
| geplante Aufgabe in der Sitzung mit dem Text `/clear` | kein Weg: geplante Aufträge werden ausdrücklich nicht als Befehl ausgeführt; ebenso Nachrichten anderer Sitzungen |
| **interaktive Sitzung in tmux, `/clear` wird getippt** | **leer, belegt** (unten) |

Der letzte Weg im Einzelnen: Statt des Servers `claude remote-control` läuft je Sitzung
`claude --remote-control <Name>` in einem eigenen tmux-Fenster. Ein Skript tippt dort `/clear`.

- Vor dem Leeren kannte die Wegwerf-Sitzung ein Kennwort, danach antwortete sie „KEINES“.
- Die Kennung des Gesprächs in `~/.claude/sessions/<pid>.json` wechselt beim Leeren. Daran erkennt das
  Skript „geleert“.
- Die Unterhaltung in der App bleibt dieselbe (gleicher Link), sie ist danach nur leer. Es entsteht
  keine zweite Unterhaltung, der Maintainer muss nichts öffnen.
- Der Name bleibt: Eine Nachricht an den Namen kam vor dem Leeren, danach und nach einem Neustart an.
- Der SessionStart-Hook läuft beim Leeren (Quelle „clear“) und lädt Rolle und offene Aufträge.
- Ein Neustart des Dienstes setzt das geleerte Gespräch fort (`--resume` mit der gemerkten Kennung),
  wieder in derselben Unterhaltung.
- Die interaktive Sitzung durfte ihre Unterhaltung auf neon selbst anlegen, ohne Gerät des Maintainers.

## Was gebaut ist

| Datei | Aufgabe |
|---|---|
| `tests/mac-remote-control.sh` | neue Startart `HALO_RC_ART=tmux` (Standard bleibt `server`): eigener tmux-Server `halo-<Name>`, das Skript bleibt als Aufpasser im Vordergrund und merkt sich das Gespräch in `~/halo-nacht/sitzung-<Name>.id` |
| `tests/sitzungen-leeren.sh` | entscheidet alle 30 Minuten je Sitzung und tippt `/clear`; ohne `--scharf` nur Trockenlauf |
| `tests/at.halo-spaces.sitzungen-leeren.plist` | Vorlage für den Dienst, als Trockenlauf |
| `tests/sitzungen_leeren_test.zsh` | Prüfung mit Probedaten, ohne Claude und ohne tmux |

**Fenster für alle Sitzungen (Maintainer 12.12.2026, „ja“ auf „Deine 00:00-Regel gilt für alle Sitzungen … ohne Probenächte, gleich scharf?“):** täglich 00:00 bis 01:15 (Wiener Zeit), für neon-board, designer, director, orga, comms, inspector und neon gleich; höchstens ein Leeren je Tag und Sitzung (Marke `leeren-<Name>.heute`). Die Fenster 07:00 bis 09:00 und bis 12:00 bzw. samstags 16:00 entfallen.

**Zweites Fenster (Maintainer 15.12.2026, ersetzt seinen Satz vom 12.12. „andere Uhrzeiten gibt es nicht“):** „Wurde eine Sitzung im Fenster 00:00 bis 01:15 nicht geleert, versucht das Skript es direkt nach dem Ende des Nachtlaufs erneut, dann alle 30 Minuten bis spätestens 09:00. Alle Sicherungen bleiben, mit einer Ausnahme: ‚Warten auf die CI‘ hält nur noch die Sitzung auf, die selbst wartet, nicht alle. Gelingt das Leeren bis 09:00 nicht, kommt eine Zeile mit Grund in den Morgenbrief.“ Umsetzung: Nachtlauf beendet heißt Bericht `<Tag>-nachtlauf.md` da und `lauf.lock` tot; von 01:15 bis dahin kein Versuch (Zeile „Nachtlauf läuft noch“ im Grundlog). Danach versucht jeder Lauf (LaunchAgent alle 30 Minuten) die Sitzungen, die heute noch nicht geleert sind, mit allen Sicherungen. Nur „geleert“ zählt als erledigt; die Marke „ausgelassen“ (erst ab 09:00) sperrt vorher nichts. „Warten auf die CI“ wird über den Prozessbaum zugeordnet (nächster Vorfahre des `ci-warten.sh`-Prozesses, der eine lebende Sitzung aus `~/.claude/sessions` ist); nicht zuzuordnen (z. B. von launchd gestartet) hält wie bisher alle auf. Ab 09:00 ist das Fenster zu. Endet es ohne Leeren, steht einmal „übersprungen <Name> <Grund>“ im Protokoll und in `sitzungen-leeren-gruende.log` und je Sitzung eine Zeile in `~/halo-nacht/sitzungen-leeren-morgen.txt` (Tag, Name, offen oder zu, Grund), die `tests/morgenbrief.sh` als Briefzeile „Nicht geleert: …“ liest (heute auch „bisher“ nicht geleerte, gestern nur „zu“, weil der Brief um 08:30 vor Fensterende erscheint); beim Leeren verschwindet die Zeile. Das ist kein Fehler (Maintainer: „wenn einmal leeren ausfällt ist es kein problem“): keine Meldung, kein Eintrag in `uebersprungen.log`, kein Push. Entfallen sind: „letzte Antwort älter als 12 h“, „Mac mini belegt“ (CI-Lauf, Testläufe, Windows-VM), „erst nach dem Nachtlauf des Tages“ für das erste Fenster (gilt nur für das zweite) samt den Zusätzen für Samstag und Sonntag, die Sperre für comms zu den Stunden 9, 14, 19 und für neon die eigenen Regeln (offene Aufträge laut `neon-stand.sh zeige`, Sperren von Tagesroutine und Nachtlauf, Runner); neon gilt wie die übrigen Sitzungen. Es bleiben: Status „idle“ und 20 Minuten Ruhe (`HALO_LEEREN_RUHE`), kein laufender Befehl im Prozessbaum, keine abgekoppelte Arbeit (`kurz.sh`, `ci-warten.sh`), keine ungespeicherten Änderungen, kein Board-Eintrag in Arbeit, 60 Minuten nach der letzten Nachricht des Maintainers (neon, director, designer), Notfall-Stopp und Pausen, neon nur mit SessionStart-Hook, Schalter (Volldampf, Testmarke), Sichern des Offenen vor dem Leeren, Übergabe nach dem Leeren. Die Tabelle unten nennt die Prüfungen; Zeilen zu den entfallenen Bedingungen gelten nicht mehr.

Sicherungen des Skripts (je Sitzung, nachgebessert am 4.12.2026 nach Fable 1.12.2026, Punkte B2 bis B6 und
Schutzbedingungen 2 bis 11, und dem Plan von orga vom 2.12.2026); jede nicht erfüllte heißt überspringen, nächster
Versuch in 30 Minuten:

| Bedingung | Prüfung |
|---|---|
| Fenster | täglich 00:00 bis 01:15 und, falls dann nicht geleert, nach dem Ende des Nachtlaufs bis 09:00 (alle 30 Minuten); höchstens einmal je Tag geleert (seit 15.12.2026, siehe oben) |
| Schalter (2) | nicht im Volldampf, nicht solange eine Testmarke von `release.sh` ohne Veröffentlichung liegt (Tag fehlt, Marke jünger als 24 h); der Notfall-Stopp hält über die Pause „alle“ alles an |
| Ruhe | Status „idle“, 20 Minuten ohne Statusänderung, ohne Eintrag im Verlauf oder bei einem Unteragenten (gezählt nach dem jüngsten Eintrag mit Zeitstempel, nicht nach der Dateizeit; Zeilen ohne Zeit wie `file-history-snapshot` zählen nicht; Maintainer 16.12.2026), kein Befehl im ganzen Prozessbaum der Sitzung (B6) |
| Abgekoppelte Arbeit (3, B6) | `kurz.sh` im Hintergrund (hält alle auf) und `ci-warten.sh` (hält nur die wartende Sitzung auf, seit 15.12.2026); die Belegt-Prüfung der Läufe (CI, Testläufe, Windows-VM) entfällt seit 12.12.2026 |
| Arbeitsordner (4) | keine ungespeicherten Änderungen im Ordner der Sitzung |
| Board (5) | kein Eintrag der Sitzung in `in-arbeit.tsv`, solange dafür ein Unteragent läuft (Verlauf unter `<Kennung>/` mit Zeitstempel jünger als 30 Minuten, `HALO_LEEREN_AGENT_ALTER`); ein Halter ohne laufenden Agent hält nicht mehr auf (Maintainer 16.12.2026); das Skript liest Notizen im Board nicht |
| Termine (6) | kein heute offener Termin der Sitzung in `termine.txt`, der VOR 06:00 Wiener Zeit liegt (14.12.2026; Termine ab 06:00 halten nicht auf, sie bleiben in `termine.txt`/`offen.md`; Grenze: 05:59 hält, 06:00 nicht) |
| Aufträge (7, B2, B3) | neon und neon-board: kein „Stand: angenommen“ jünger als 24 h; übrige: keine Sperre; die Merkliste (`offen.md`, `stand.md`, `github-komm-stand.md`, Gedächtnis-Datei) hält nicht mehr auf, die Dateien überleben `/clear` (Maintainer 16.12.2026 „ja“, gestrichen) |
| Gespräch (8) | neon, director, designer: 60 Minuten nach der letzten Nachricht des Maintainers (im Verlauf `origin.kind` „human“) |
| Ungelesen (entfällt seit 12.12.2026) | Maintainer 1.12.2026 „4. nein“, Erkennung nach Wahl des director (2.12.2026, Variante b): gelesen, wenn die letzte Antwort älter als 12 Stunden ist. Ein Fragezeichen in der letzten Antwort hält nicht mehr auf, wenn die offenen Fragen vorher gesichert sind (7.12.2026, siehe unten); für neon gilt die Regel nicht. „unread“ des Servers zählt nicht (B7) |
| Server (9) | **nicht gebaut**: Ob ein Claude-Aufruf ohne Bildschirm die Sitzungsliste lesen darf, ist nicht belegt; Variante (b) deckt „needs_action“ ab |
| Nachprüfung (10, B5) | Kennung gewechselt und Starttext angekommen: `neon-hook.sh` schreibt je Start „Zeit Rolle Quelle Bytes“ nach `~/halo-nacht/hook-start.log`; verlangt wird eine Zeile „clear“ nach dem Tippen unter 8000 Bytes; director, orga, inspector (ohne Hook): `CLAUDE.md` im Ordner da und unter 8000 Bytes |
| Rückholen (11) | alte und neue Kennung voll in `~/halo-nacht/sitzungen-leeren-gespraeche.tsv` |

**neon:** bis 12.12.2026 eigene Fenster (00:00 bis 01:15 und 07:00 bis 09:00) mit eigenen Regeln; seit 12.12.2026 gilt für neon das Fenster und die Regeln aller Sitzungen (oben).

**Offene Fragen sichern (alle Sitzungen)** (Maintainer 7.12.2026 „ja für neon gilt die 12-stunden-regel nicht, allerdings
sollen weiterhin alle offenen fragen an den maintainer vor dem clear … vermerkt werden“ und „ja.“ zur Ausweitung): Als letzten
Schritt vor dem Leeren schreibt das Skript ohne Claude alle Antworten der Sitzung seit der letzten Nachricht des Maintainers,
die ein Fragezeichen enthalten, wörtlich mit Zeitstempel nach `~/halo-nacht/<Sitzung>-offene-fragen.md` (nur ergänzen, kein
Eintrag doppelt; anderer Ordner über `HALO_OFFENE_FRAGEN_DIR`). Klappt das nicht (Datei oder Ordner nicht beschreibbar), wird
nicht geleert; das Protokoll nennt den Grund, der nächste Lauf versucht es erneut. Nach dem Leeren lädt `tests/neon-hook.sh`
die Datei (neon, neon-board, designer, comms) unter „Offene Fragen an den Maintainer (vor dem Leeren gesichert)“, höchstens
die letzten 2000 Bytes; gestrichen wird erst nach der Antwort des Maintainers. director, orga und inspector haben keinen Hook:
eine Zeile in ihrer `CLAUDE.md` („nach dem Start zuerst `~/halo-nacht/<Rolle>-offene-fragen.md` lesen“) ist Klasse C und
steht noch aus.
Jedes „?“ in einem Antworttext zählt als Frage an den Maintainer; die Datei kann also auch unechte Fragen sammeln
(Rückfragen an andere Sitzungen, Zitate). Streichen darf nur die Sitzung selbst, erst nach der Antwort des Maintainers.
Obergrenze: Einträge älter als 14 Tage meldet das Skript nur als „Offene Fragen <Name>: n Einträge älter als 14 Tage, prüfen“
im Protokoll, gelöscht wird nichts.

Fehler (Kennung bleibt oder Nachprüfung scheitert): „FEHLER“ im Protokoll, Meldung an neon (`an_neon`, nicht aufs
iPhone und nicht in `handeln.log`; Maintainer 2.12.2026 zum Plan von orga), Pause nur dieser Sitzung für 7 Tage in
`~/halo-nacht/sitzungen-leeren-pausen.txt` (Zeile löschen hebt sie auf). Der Trockenlauf bewertet auch Sitzungen der
alten Startart mit allen Bedingungen (B4). Protokoll `~/halo-nacht/sitzungen-leeren.log` mit „geleert <Name>“ oder
„übersprungen <Name> <Grund>“.
Zusätzlich je Lauf und Sitzung eine Zeile mit Ergebnis und Grund in `~/halo-nacht/sitzungen-leeren-gruende.log` (geleert, würde leeren, übersprungen, FEHLER; director 7.12.2026).

Der Hook erkennt comms auch in der Startart tmux (`claude --remote-control comms`, ohne `--name`) und gibt director,
orga und inspector nie die Hinweise von neon (Plan orga 2.12.2026, Abschnitt 1.4). Der Aufpasser der Startart tmux
meldet eine abgebrochene Verbindung (keine Unterhaltung mehr in der Sitzungsdatei oder „disconnected“ auf dem Schirm,
Deutung, nicht an einer echten Sitzung belegt) nach 10 Minuten an neon; ist die Sitzung ruhig, startet er tmux neu und
setzt das Gespräch fort.

Übergabe nach dem Leeren: neon, neon-board, designer und comms bekommen Rolle und offene Aufträge über
`tests/neon-hook.sh`. director, orga und inspector haben keinen Hook; sie lesen `CLAUDE.md`
ihres Ordners (Rolle, Stellenkarte, Gedächtnis-Datei), das Claude nach `/clear` neu lädt. Was eine
Sitzung zugesagt, aber nirgends notiert hat, ist nach dem Leeren weg. Deshalb zählt die Regel
„Aufträge in die Stand-Datei“ dann noch mehr.

## Einschaltplan (erledigt, scharf seit 12.12.2026; Klasse C, nur mit Satz des Maintainers direkt in neon)

Der Plan ändert den Programmaufruf der Dienste der dauerhaften Sitzungen, startet sie je einmal neu und
legt einen neuen Dienst an. Das ist Klasse C (`docs/dauerfreigaben.md`).

1. **Sicherung:** `~/.config/halo-spaces` und `~/Library/LaunchAgents/at.halo-spaces.*.plist` nach
   `~/halo-sicherung/<Datum>-auto-clear/`. Danach die Kopien erneuern (`tests/mac-mini-setup.sh`,
   startet nichts neu) und `sitzungen-leeren.sh` nach `~/.config/halo-spaces/` kopieren.
2. **Probe mit neon-board** (unwichtigste Sitzung, ruhige Zeit, kein offener Board-Auftrag): in ihrer
   Dienst-Datei `HALO_RC_ART=tmux` ergänzen, Dienst neu laden. Prüfen: Protokoll zeigt „Start … in
   tmux“, Nachricht an den Namen kommt an, der Maintainer sieht die Sitzung in der App und kann
   schreiben. Die bisherige Unterhaltung „neon-board“ bleibt in der App stehen und ist dann ohne
   Verbindung; die neue heißt gleich.
3. **Trockenlauf zwei bis drei Tage** (Maintainer 7.12.2026: „ja kürzerer probebetrieb“, statt einer Woche):
   Dienst `at.halo-spaces.sitzungen-leeren` aus der Vorlage laden (ohne `--scharf`); er läuft seit Sa 5.12.2026.
   Er schreibt je Tag „TROCKEN würde leeren …“ oder „TROCKEN übersprungen …“. Gezählt wird ab Mo 7.12.2026,
   nachdem die Probe an neon-board (einmal von Hand scharf, `HALO_LEEREN_SITZUNGEN=neon-board
   sitzungen-leeren.sh --scharf`) am 7.12.2026 11:36 bestanden war. Die übrigen Sitzungen laufen seit
   5.12.2026 in der neuen Startart, außer neon (Umstellung Mo 7.12.2026 22:30). Auswertung nach zwei bis drei Läufen (geplant Mi 9.12.2026).
4. **Übrige Sitzungen umstellen**, je eine, jeweils wenn sie ruhig ist: designer, director, orga,
   inspector, comms (nicht in den Stunden 9, 14, 19), zuletzt neon. neon nur nach `/bereit` mit „Frei
   für /clear“ und nie, während der Maintainer mit ihr arbeitet; neon kann sich nicht selbst umstellen,
   das macht ein Lauf von außen (z. B. orga über ein Skript) oder der Maintainer stößt ihn an.
5. **Scharf:** nach zwei bis drei Tagen Trockenlauf ohne Fehler und mit Satz des Maintainers in der
   Dienst-Datei `--scharf` ergänzen und neu laden. Zeitpunkt des Leerens: im Fenster 00:00 bis 01:15 (seit 12.12.2026).
6. **Rückweg:** Pause setzen (`pause_setzen sitzungen-leeren <bis> <Grund>`) hält das Leeren sofort an.
   Ganz zurück: `HALO_RC_ART` aus der Dienst-Datei nehmen und neu laden, dann läuft wieder der Server;
   Dienst `sitzungen-leeren` entladen; Sicherung zurück. Laut Doku von Claude Code nimmt der Server
   seine alte Unterhaltung nur etwa vier Stunden nach seinem Ende wieder auf. Danach muss der
   Maintainer je Sitzung einmal den Link der Umgebung öffnen, wie bei der ersten Einrichtung.

## Was der Maintainer tun muss

- Den Satz zum Einschalten in neon (Klasse C).
- Bei jeder Umstellung einer Sitzung einmal die neue Unterhaltung in der App ansehen und die alte
  archivieren (das darf nur er). Danach nichts mehr, auch nicht täglich.
- Erscheint beim ersten Start ein Dialog (z. B. Vertrauen in den Ordner), steht das im Protokoll der
  Sitzung („keine Remote-Control-Verbindung, Schirm: …“); dann einmal `tmux -L halo-<Name> attach`.

## Offene Punkte

- Nur an einer Wegwerf-Sitzung über Minuten geprüft, nicht über Tage. Ob eine interaktive Sitzung über
  Tage verbunden bleibt, zeigt erst die Probe. Bricht die Verbindung, endet anders als beim Server nicht
  der Prozess; woran der Wächter den Abbruch erkennt (Sitzungsdatei, Schirmtext), ist eine Deutung und
  in der Probe zu prüfen.
- Probefrage „Wer bist du, was ist offen?“ nach jedem Leeren in der ersten Woche nach dem
  Scharfschalten stellt neon von Hand; das Skript stellt sie nicht.
- Die interaktive Sitzung nimmt genau eine Unterhaltung an. Der Server konnte mehrere (z. B. von einer
  Cloud-Sitzung im Ordner gestartete). Wer das braucht, verliert es.
- Ob Cloud-Sitzungen die umgestellte Sitzung über den Namen erreichen wie bisher, ist nur von neon aus
  geprüft (lokal: ja).
- Modell und Effort kommen weiter aus der Dienst-Datei (`ANTHROPIC_MODEL`, `CLAUDE_CODE_EFFORT_LEVEL`);
  an der Wegwerf-Sitzung galt das Modell. Nach jeder Umstellung mit `get_session` prüfen.
- „Ruhig“ ist eine Messung von außen. Zusagen ohne Notiz erkennt sie nicht.

**Aufträge des Zweig-Wächters (Maintainer 18.12.2026 „ja“ über director):** Offene Aufträge „von zweig-waechter“ in `neon-stand.md` halten das Leeren nicht auf (`stand_grund`); sie kamen täglich neu und hielten neon dauerhaft auf. Alle anderen Bedingungen gelten unverändert.
