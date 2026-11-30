# Dauerhafte Sitzungen automatisch leeren

Stand 30.11.2026: gebaut und an einer Wegwerf-Sitzung belegt, **noch nicht eingeschaltet**. Bis zum
Einschalten gilt weiter „`/clear` von Hand“ (`docs/neon-sitzung.md`). Wunsch des Maintainers vom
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

Sicherungen des Skripts (je Sitzung): erst nach dem Nachtlauf des Tages, samstags nach Doku-Prüfung und
Rundgang, sonntags nach der Wochenprüfung; spätestens bis 12:00 (samstags 16:00); nur wenn die Sitzung
seit 20 Minuten ruhig ist (Status „idle“, kein Eintrag im Verlauf oder bei einem Unteragenten, kein
laufender Befehl); nicht bei offenen Aufträgen ohne Stand-Notiz (`neon-stand.md`, `board-stand.md`);
neon nur mit SessionStart-Hook im Checkout; comms nicht in den Stunden ihrer Läufe; höchstens einmal je
Tag; Pause über `pausen.txt` mit der Routine `sitzungen-leeren`. Protokoll
`~/halo-nacht/sitzungen-leeren.log` mit „geleert <Name>“ oder „übersprungen <Name> <Grund>“.

Übergabe nach dem Leeren: neon, neon-board und designer bekommen Rolle und offene Aufträge über
`tests/neon-hook.sh`. director, orga, inspector und comms haben keinen Hook; sie lesen `CLAUDE.md`
ihres Ordners (Rolle, Stellenkarte, Gedächtnis-Datei), das Claude nach `/clear` neu lädt. Was eine
Sitzung zugesagt, aber nirgends notiert hat, ist nach dem Leeren weg. Deshalb zählt die Regel
„Aufträge in die Stand-Datei“ dann noch mehr.

## Einschaltplan (Klasse C, nur mit Satz des Maintainers direkt in neon)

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
3. **Trockenlauf eine Woche:** Dienst `at.halo-spaces.sitzungen-leeren` aus der Vorlage laden (ohne
   `--scharf`). Er schreibt je Tag „TROCKEN würde leeren …“ oder „TROCKEN übersprungen …“. In dieser
   Woche läuft nur neon-board in der neuen Startart; für sie einmal von Hand scharf proben
   (`HALO_LEEREN_SITZUNGEN=neon-board sitzungen-leeren.sh --scharf`).
4. **Übrige Sitzungen umstellen**, je eine, jeweils wenn sie ruhig ist: designer, director, orga,
   inspector, comms (nicht in den Stunden 9, 14, 19), zuletzt neon. neon nur nach `/bereit` mit „Frei
   für /clear“ und nie, während der Maintainer mit ihr arbeitet; neon kann sich nicht selbst umstellen,
   das macht ein Lauf von außen (z. B. orga über ein Skript) oder der Maintainer stößt ihn an.
5. **Scharf:** nach einer Woche Trockenlauf ohne Fehler in der Dienst-Datei `--scharf` ergänzen und neu
   laden. Zeitpunkt des Leerens: erster freier Lauf nach dem Nachtlauf, in der Regel zwischen 06:00 und
   09:00, neon damit meist bevor der Maintainer beginnt.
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
  Tage verbunden bleibt, zeigt erst die Probe mit neon-board. Bricht die Verbindung, endet anders als
  beim Server nicht der Prozess; der Aufpasser merkt das bisher nur beim Start.
- Die interaktive Sitzung nimmt genau eine Unterhaltung an. Der Server konnte mehrere (z. B. von einer
  Cloud-Sitzung im Ordner gestartete). Wer das braucht, verliert es.
- Ob Cloud-Sitzungen die umgestellte Sitzung über den Namen erreichen wie bisher, ist nur von neon aus
  geprüft (lokal: ja).
- Modell und Effort kommen weiter aus der Dienst-Datei (`ANTHROPIC_MODEL`, `CLAUDE_CODE_EFFORT_LEVEL`);
  an der Wegwerf-Sitzung galt das Modell. Nach jeder Umstellung mit `get_session` prüfen.
- „Ruhig“ ist eine Messung von außen. Zusagen ohne Notiz erkennt sie nicht.
