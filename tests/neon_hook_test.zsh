# Prüfung des SessionStart-Hooks tests/neon-hook.sh ohne Claude, ohne Netz, im Wegwerf-Ordner:
# Rollenblöcke für github.comm.routine und designer, neon und neon-board unverändert gegenüber dem letzten Commit,
# jeder Rollenblock mit Stellenkarte und Antwortregel; dazu die Sitzungsordner von director, orga und inspector aus
# tests/mac-remote-control.sh (--nur-ordner, im Wegwerf-Ordner) und die plist-Vorlagen von orga und inspector,
# fehlende oder kaputte Sitzungsdateien ändern nichts. Echte Sitzungsdateien (~/.claude/sessions)
# bleiben unberührt: der Test baut eine Kopie im Wegwerf-Ordner nach (HALO_SITZUNGEN_DIR).
# Aufruf: zsh tests/neon_hook_test.zsh   → je Fall eine Zeile OK/FEHLER, Exitcode 1 bei einem Fehler
emulate -L zsh
HIER=${0:A:h}
HOOK=$HIER/neon-hook.sh
T=$(mktemp -d) || exit 1
trap 'rm -rf $T' EXIT
FEHLER=0
ok() { print "OK      $1" }
fehler() { print "FEHLER  $1"; FEHLER=1 }
pruefe() { # <Name> <Bedingung>
  local n=$1; shift
  if eval "$@" >/dev/null 2>&1; then ok $n; else fehler $n; fi
}
# Vergleichsstand „unverändert“: derselbe Hook ohne Sitzungsdateien (HALO_SITZUNGEN_DIR zeigt ins Leere)
ref() { eingabe $2 $3 | HALO_SITZUNGEN_DIR=$T/gibtsnicht HALO_NEON=$1 sh $HOOK 2>&1 }
# Wegwerf-Stand für neon (offene Aufträge, Bilder-Indizes)
mkdir -p $T/stand/apple $T/stand/bilder $T/stand/eingang $T/sitz $T/leer
print -r -- "- #7 | 15.11. 10:00 | von Test | Probeauftrag | offen" > $T/stand/neon-stand.md
print -r -- "- #8 | 15.11. 10:00 | von Test | Board-Probe | offen" > $T/stand/board-stand.md
printf '%s\n' "| Datei | Inhalt |" "|---|---|" "| mail-a.png | unbeschrieben |" > $T/stand/apple/index.md
export HALO_NEON_STAND=$T/stand HALO_BOARD_DIR=$T/kein-board CLAUDE_PROJECT_DIR=$T HALO_NACHT_DIR=$T/nacht
mkdir -p $T/nacht
SID_GH=2777b112-0000-4000-8000-00000000aaaa SID_NEON=8d45f69e-0000-4000-8000-00000000bbbb
eingabe() { print -r -- "{\"session_id\":\"$1\",\"hook_event_name\":\"SessionStart\",\"source\":\"${2:-clear}\"}" }
lauf() { # <Hook> <Sitzungsordner> <sessionId> [source] → Ausgabe
  eingabe $3 $4 | HALO_SITZUNGEN_DIR=$2 sh $1 2>&1
}
sitzung() { # <Datei> <sessionId> <name>
  print -r -- "{\"pid\":${1:t:r},\"sessionId\":\"$2\",\"cwd\":\"$T\",\"kind\":\"interactive\",\"name\":\"$3\",\"status\":\"idle\"}" > $1
}

# 1. github.comm.routine über die sessionId (wie nach /clear), auch wenn die Kette nach neon aussieht
sitzung $T/sitz/40001.json $SID_GH github.comm.routine
sitzung $T/sitz/40002.json $SID_NEON neon
aus=$(HALO_NEON=1 lauf $HOOK $T/sitz $SID_GH clear); rc=$?
pruefe "github per sessionId: Rollenblock mit PushNotification" '[[ $aus == *PushNotification* && $aus == *"comms – Rolle"* ]]'
pruefe "github per sessionId: ohne neon-Auftragsliste und Bilder" '[[ $aus != *"Offene Aufträge"* && $aus != *Probeauftrag* && $aus != *Vorlagen:* && $aus != *"neon – Arbeitsweise"* ]]'
pruefe "github per sessionId: Stand-Datei, Ausnahmen, Rechte-Modus" '[[ $aus == *github-komm-stand.md* && $aus == *"CI rot"* && $aus == *"NOTFALL: Sicherung"* && $aus == *Rechte-Modus* ]]'
pruefe "github per sessionId: Inaktivitätsregel mit Markierung, Skript und Ausnahmen" '[[ $aus == *"we will close this issue due to inactivity"* && $aus == *inaktivitaet.sh* && $aus == *inaktivitaet-ausnahmen.txt* ]]'
pruefe "github: höchstens 15 Zeilen und unter 2600 Zeichen" '(( ${#${(f)aus}} <= 15 && ${#aus} < 2600 ))'
pruefe "github: Exitcode 0" '(( rc == 0 ))'
aus=$(HALO_NEON=1 lauf $HOOK $T/sitz $SID_GH compact)
pruefe "github nach Verdichten: Hinweis und Rollenblock" '[[ $aus == *verdichtet* && $aus == *PushNotification* && $aus != *"Offene Aufträge"* ]]'

# 2. github.comm.routine über die Prozesskette (Datei <pid>.json eines Vorfahren, sessionId noch alt)
rm -f $T/sitz/*; sitzung $T/sitz/$$.json alte-id github.comm.routine
aus=$(HALO_NEON=1 lauf $HOOK $T/sitz $SID_NEON startup)
pruefe "github per Prozesskette: Rollenblock" '[[ $aus == *PushNotification* && $aus != *"Offene Aufträge"* ]]'

# 2a. comms unter dem neuen Namen und in der Startart tmux (docs/sitzungen-leeren.md): HALO_NEON ist für comms
#     gelöscht (mac-remote-control.sh), die Befehlszeile lautet „claude --remote-control comms“ ohne --name
rm -f $T/sitz/*; sitzung $T/sitz/40001.json $SID_GH comms
aus=$(HALO_NEON= lauf $HOOK $T/sitz $SID_GH clear)
pruefe "comms per sessionId (Name comms): Rollenblock, nicht neon" '[[ $aus == *"comms – Rolle"* && $aus != *"neon – Arbeitsweise"* && $aus != *"Offene Aufträge"* ]]'
rm -f $T/sitz/*
ln -sf /bin/sh $T/claude
aus=$(eingabe $SID_GH clear | HALO_NEON= HALO_SITZUNGEN_DIR=$T/sitz $T/claude -c 'sh "$0"; :' $HOOK --remote-control comms --permission-mode auto 2>&1)
pruefe "comms in tmux per Prozesskette (claude --remote-control comms): Rollenblock, nicht neon" '[[ $aus == *"comms – Rolle"* && $aus != *"neon – Arbeitsweise"* && $aus != *Probeauftrag* ]]'
aus=$(eingabe $SID_NEON clear | HALO_NEON= HALO_SITZUNGEN_DIR=$T/sitz $T/claude -c 'sh "$0"; :' $HOOK --remote-control neon-board 2>&1)
pruefe "neon-board in tmux per Prozesskette: eigene Hinweise" '[[ $aus == *"neon-board – nur Board"* && $aus != *"neon – Arbeitsweise"* ]]'
aus=$(eingabe $SID_NEON clear | HALO_NEON= HALO_ROLLE=orga HALO_SITZUNGEN_DIR=$T/sitz $T/claude -c 'sh "$0"; :' $HOOK --remote-control orga 2>&1)
pruefe "orga in tmux (HALO_ROLLE=orga): keine Ausgabe, nicht neon" '[[ -z $aus ]]'
aus=$(eingabe $SID_NEON clear | HALO_NEON= HALO_SITZUNGEN_DIR=$T/sitz $T/claude -c 'sh "$0"; :' $HOOK --remote-control neon 2>&1)
pruefe "neon in tmux per Prozesskette: neon-Hinweise" '[[ $aus == *"neon – Arbeitsweise"* && $aus == *Probeauftrag* ]]'
sitzung $T/sitz/40002.json $SID_NEON neon

# 2b. Startzeile für die Nachprüfung von tests/sitzungen-leeren.sh: Rolle, Quelle, Größe der Ausgabe; Ausgabe unverändert
rm -f $T/nacht/hook-start.log
aus=$(HALO_NEON=1 lauf $HOOK $T/sitz $SID_NEON clear); rc=$?
z=$(tail -1 $T/nacht/hook-start.log 2>/dev/null)
pruefe "Startzeile: neon, clear, Bytes der Ausgabe (B5)" '[[ $z == <->" neon clear "<-> ]] && (( ${z##* } == $(print -r -- $aus | wc -c) )) && (( rc == 0 ))'
sitzung $T/sitz/40001.json $SID_GH comms
aus=$(HALO_NEON= lauf $HOOK $T/sitz $SID_GH compact)
pruefe "Startzeile: comms als github, compact" '[[ $(tail -1 $T/nacht/hook-start.log) == <->" github compact "<-> && $aus == *"comms – Rolle"* ]]'
zeilen_vor=$(wc -l < $T/nacht/hook-start.log)
aus=$(HALO_NEON= HALO_ROLLE=orga lauf $HOOK $T/sitz $SID_NEON clear)
pruefe "ohne Ausgabe keine Startzeile" '[[ -z $aus ]] && (( $(wc -l < $T/nacht/hook-start.log) == zeilen_vor ))'
aus=$(HALO_NACHT_DIR=$T/gibtsnicht HALO_NEON=1 lauf $HOOK $T/sitz $SID_NEON clear)
pruefe "ohne ~/halo-nacht (Cloud): Ausgabe da, keine Datei angelegt" '[[ $aus == *"neon – Arbeitsweise"* && ! -e $T/gibtsnicht ]]'

# 3. andere Sitzungen: Ausgabe wie ohne Sitzungsdateien (neon-Hinweise, keine Rolle)
rm -f $T/sitz/*; sitzung $T/sitz/40002.json $SID_NEON neon; sitzung $T/sitz/40001.json $SID_GH github.comm.routine
for q in startup clear compact; do
  alt=$(ref 1 $SID_NEON $q); neu=$(HALO_NEON=1 lauf $HOOK $T/sitz $SID_NEON $q)
  pruefe "neon ($q): unverändert" '[[ -n $neu && $neu == $alt && $neu == *Probeauftrag* && $neu != *PushNotification* ]]'
done
alt=$(ref board $SID_NEON clear); neu=$(HALO_NEON=board lauf $HOOK $T/sitz $SID_NEON clear)
pruefe "neon-board: unverändert" '[[ -n $neu && $neu == $alt && $neu == *Board-Probe* ]]'

# 3a. designer (Gesprächskanal zum Designer): Rollenblock über sessionId (nach /clear), Prozesskette,
#     HALO_ROLLE und Arbeitsordner; ohne neon-Auftragsliste, auch wenn HALO_NEON gesetzt ist
SID_DES=5c3d0e11-0000-4000-8000-00000000cccc
mkdir -p $T/nacht $T/designer/unter
print x > $T/nacht/2026-11-15-designer-PVTI_probe.md
export HALO_NACHT_DIR=$T/nacht HALO_DESIGNER_DIR=$T/designer
rm -f $T/sitz/*; sitzung $T/sitz/40003.json $SID_DES designer; sitzung $T/sitz/40002.json $SID_NEON neon
aus=$(HALO_NEON=1 lauf $HOOK $T/sitz $SID_DES clear); rc=$?
pruefe "designer per sessionId: Rollenblock" '[[ $aus == *"designer – Gesprächskanal"* && $aus == *design-vorgaben.md* && $aus == *"Abschnitt 10"* ]]'
pruefe "designer per sessionId: ohne neon-Hinweise und ohne github-Rolle" '[[ $aus != *"Offene Aufträge"* && $aus != *Probeauftrag* && $aus != *"neon – Arbeitsweise"* && $aus != *PushNotification* ]]'
pruefe "designer: Grenzen (kein Code, nur Name, Zitate nach Zustimmung) und neueste Berichte" '[[ $aus == *"kein commit/push"* && $aus == *"nie über Kennungen"* && $aus == *"nach Zustimmung"* && $aus == *designer-PVTI_probe.md* ]]'
pruefe "designer: höchstens 12 Zeilen und unter 2600 Zeichen, Exitcode 0" '(( ${#${(f)aus}} <= 12 && ${#aus} < 2600 && rc == 0 ))'
aus=$(HALO_NEON=1 lauf $HOOK $T/sitz $SID_DES compact)
pruefe "designer nach Verdichten: Hinweis und Rollenblock" '[[ $aus == *verdichtet* && $aus == *"designer – Gesprächskanal"* ]]'
rm -f $T/sitz/*; sitzung $T/sitz/$$.json alte-id designer
aus=$(HALO_NEON=1 lauf $HOOK $T/sitz $SID_NEON startup)
pruefe "designer per Prozesskette: Rollenblock" '[[ $aus == *"designer – Gesprächskanal"* && $aus != *"Offene Aufträge"* ]]'
rm -f $T/sitz/*
aus=$(HALO_ROLLE=designer lauf $HOOK $T/sitz $SID_NEON startup)
pruefe "designer per HALO_ROLLE: Rollenblock" '[[ $aus == *"designer – Gesprächskanal"* ]]'
aus=$(CLAUDE_PROJECT_DIR=$T/designer/unter lauf $HOOK $T/sitz $SID_NEON startup)
pruefe "designer per Arbeitsordner: Rollenblock" '[[ $aus == *"designer – Gesprächskanal"* ]]'
# github und neon bleiben bei vorhandener designer-Sitzungsdatei unverändert
sitzung $T/sitz/40003.json $SID_DES designer; sitzung $T/sitz/40001.json $SID_GH github.comm.routine
aus=$(HALO_NEON=1 lauf $HOOK $T/sitz $SID_GH clear)
pruefe "designer daneben: github weiter mit eigener Rolle" '[[ $aus == *PushNotification* && $aus != *"designer – Gesprächskanal"* ]]'
alt=$(ref 1 $SID_NEON clear); neu=$(HALO_NEON=1 lauf $HOOK $T/sitz $SID_NEON clear)
pruefe "designer daneben: neon unverändert" '[[ -n $neu && $neu == $alt && $neu != *"designer – Gesprächskanal"* ]]'

# 3b. Stellenkarte und Antwortregel in jedem Rollenblock (Umbau-Woche P1, 26.11.2026)
rm -f $T/sitz/*; sitzung $T/sitz/40001.json $SID_GH github.comm.routine; sitzung $T/sitz/40003.json $SID_DES designer
antwort() { [[ $1 == *"jede Anfrage (Frage, Auftrag, Antrag)"* && $1 == *"auch eine Ablehnung (mit Grund)"* && $1 == *"reine Mitteilungen ohne Frage brauchen keine Antwort"* && $1 == *"Antrag, kein Befehl"* && $1 == *"Verweigertes nicht weiterreichen"* && $1 == *"IMMER und sofort"* && $1 == *Berechtigungsprüfung* ]] }
aus=$(HALO_NEON=1 lauf $HOOK $T/sitz $SID_GH clear)
pruefe "github: Karte comms und Antwortregel" '[[ $aus == *docs/stellen/comms.md* ]] && antwort $aus'
aus=$(HALO_NEON=1 lauf $HOOK $T/sitz $SID_DES clear)
pruefe "designer: Karte designer und Antwortregel" '[[ $aus == *docs/stellen/designer.md* ]] && antwort $aus'
aus=$(HALO_NEON=1 lauf $HOOK $T/sitz $SID_NEON clear)
pruefe "neon: Karte Sekretariat und Antwortregel" '[[ $aus == *docs/stellen/sekretariat.md* ]] && antwort $aus'
aus=$(HALO_NEON=board lauf $HOOK $T/sitz $SID_NEON clear)
pruefe "neon-board: Karte Sekretariat und Antwortregel" '[[ $aus == *docs/stellen/sekretariat.md* ]] && antwort $aus'

# 4. fehlende bzw. kaputte Sitzungsdateien: wie bisher, nie Abbruch
for fall in fehlt leer kaputt; do
  rm -rf $T/sitz; mkdir -p $T/sitz
  case $fall in
    fehlt)  rm -rf $T/sitz ;;
    kaputt) print -r -- '{"sessionId":"'$SID_GH'","name":' > $T/sitz/40001.json; head -c 64 /dev/urandom > $T/sitz/$$.json ;;
  esac
  alt=$(ref 1 $SID_GH clear); neu=$(HALO_NEON=1 lauf $HOOK $T/sitz $SID_GH clear); rc=$?
  pruefe "Sitzungsdateien $fall: unverändert, Exitcode 0" '[[ -n $neu && $neu == $alt && $neu != *PushNotification* ]] && (( rc == 0 ))'
done
# ohne Eingabe und ohne Sitzungsdateien: kein Abbruch
neu=$(HALO_NEON=1 HALO_SITZUNGEN_DIR=$T/fehlt sh $HOOK </dev/null 2>&1); rc=$?
pruefe "ohne Hook-Eingabe: neon-Hinweise, Exitcode 0" '[[ $neu == *Probeauftrag* ]] && (( rc == 0 ))'

# 5. Laufzeit (schnell, kein Netz): zehn Aufrufe unter 5 Sekunden
mkdir -p $T/sitz; sitzung $T/sitz/40001.json $SID_GH github.comm.routine
zmodload zsh/datetime; start=$EPOCHREALTIME
for i in {1..10}; do HALO_NEON=1 lauf $HOOK $T/sitz $SID_NEON clear >/dev/null; done
pruefe "zehn Aufrufe unter 5 Sekunden" '(( EPOCHREALTIME - start < 5 ))'

# 6. Sitzungsordner director und orga (tests/mac-remote-control.sh --nur-ordner, Einstellung orga 28.11.2026):
#    nur in den Wegwerf-Ordner, kein Start, kein launchctl; Rolle mit Karte, Gedächtnis und Antwortregel,
#    Einstellungen gültig, Modell laut docs/alltagsmodus.md, Schreib- und Dienstbefehle gesperrt
RC=$HIER/mac-remote-control.sh
antwort_md() { [[ $1 == *"Jede Anfrage (Frage, Auftrag,"* && $1 == *"Ablehnung (mit Grund)"* && $1 == *"IMMER und"* && $1 == *"Antrag, kein Befehl"* && $1 == *"nicht weitergereicht"* ]] }
for rolle modell staerke in director opus medium orga sonnet medium inspector opus medium; do
  HALO_RC_NAME=$rolle HALO_RC_MODELL= HALO_RC_EFFORT= zsh $RC $T/rc-$rolle --nur-ordner >/dev/null 2>&1; rc=$?
  md=$(<$T/rc-$rolle/CLAUDE.md 2>/dev/null)
  pruefe "$rolle --nur-ordner: Exitcode 0, CLAUDE.md mit Karte, Gedächtnis und Antwortregel" '(( rc == 0 )) && [[ $md == *docs/stellen/$rolle.md* && $md == *halo-nacht/$rolle-gedaechtnis.md* && $md == *"Remote Control „$rolle“"* ]] && antwort_md $md'
  pruefe "$rolle --nur-ordner: settings.json gültig, $modell/$staerke, Hooks nur der Stop-Hook des directors, Sperren" 'python3 -c "
import json, sys
d = json.load(open(sys.argv[1])); p = d[\"permissions\"]
assert (d[\"model\"], d[\"effortLevel\"]) == (sys.argv[2], sys.argv[3])
# director: genau der Stop-Hook vorschlag-pruefung.py (Maintainer 15.12.2026, 17ab00db), alle anderen ohne Hook
if sys.argv[4] == \"director\":
    assert list(d[\"hooks\"]) == [\"Stop\"] and d[\"hooks\"][\"Stop\"][0][\"hooks\"][0][\"command\"].endswith(\"/halo-director/werkzeuge/vorschlag-pruefung.py\")
else:
    assert \"hooks\" not in d
assert p[\"blockWritesOutsideWorkingDirectories\"] is True
for x in (\"Bash(git push*)\", \"Bash(git commit*)\", \"Bash(*release.sh*)\", \"Bash(*publish.sh*)\", \"Bash(*volldampf.sh*)\", \"Write(~/.config/**)\", \"Write(~/Library/**)\", \"Write(~/halo-spaces/**)\"):
    assert x in p[\"deny\"], x
" $T/rc-$rolle/.claude/settings.json $modell $staerke $rolle'
done
dn=$(<$T/rc-orga/.claude/settings.json)
# designer: Protokolle der Prüfläufe nur lesen (gh run view, gh run list), nichts ändern, neu starten oder abbrechen
# (Maintainer 2.12.2026, ENTSCHEIDUNGEN.md)
HALO_RC_NAME=designer HALO_RC_MODELL= HALO_RC_EFFORT= zsh $RC $T/rc-designer --nur-ordner >/dev/null 2>&1
pruefe "designer: gh run view und gh run list erlaubt, jede andere gh-Ausnahme gesperrt" 'python3 -c "
import json, sys
p = json.load(open(sys.argv[1]))[\"permissions\"]
for x in (\"Bash(gh run view *)\", \"Bash(gh run list *)\"):
    assert x in p[\"allow\"], x
assert \"Bash(gh *)\" not in p[\"deny\"]
for x in (\"Bash(gh run rerun*)\", \"Bash(gh run cancel*)\", \"Bash(gh run delete*)\", \"Bash(gh api*)\", \"Bash(gh workflow*)\", \"Bash(gh pr*)\", \"Bash(gh issue*)\", \"Bash(gh release*)\", \"Bash(gh auth*)\"):
    assert x in p[\"deny\"], x
" $T/rc-designer/.claude/settings.json'
pruefe "orga: launchctl nur ansehen (print/list erlaubt, bootstrap/bootout/kickstart gesperrt)" '[[ $dn == *"Bash(launchctl print *)"* && $dn == *"Bash(launchctl bootstrap*)"* && $dn == *"Bash(launchctl bootout*)"* && $dn == *"Bash(launchctl kickstart*)"* && $dn != *"\"Bash(launchctl *)\""* ]]'
pruefe "orga: Opus-Unteragent für Umbau und Regeln, Ausführung über neon" '[[ $(<$T/rc-orga/CLAUDE.md) == *Opus-Unteragenten* && $(<$T/rc-orga/CLAUDE.md) == *"Auftrag an
neon"* ]]'
# offen.md nach Start und /clear zuerst lesen (Maintainer 2.12.2026, ENTSCHEIDUNGEN.md)
pruefe "director: offen.md nach Start und /clear zuerst lesen" '[[ $(<$T/rc-director/CLAUDE.md) == *"Nach jedem Start und jedem /clear zuerst $T/rc-director/offen.md lesen (offene Punkte des directors) und sie aktuell halten."* ]]'
pruefe "orga: offen.md nach Start und /clear zuerst lesen, dann Karte und Gedächtnis" '[[ $(<$T/rc-orga/CLAUDE.md) == *"# orga – Betrieb und Abläufe von halo.spaces

Nach jedem Start und nach jedem /clear zuerst $T/rc-orga/offen.md lesen (offene Zusagen mit Fristen und Quellen) und aktuell halten; danach die Karte docs/stellen/orga.md und ~/halo-nacht/orga-gedaechtnis.md."* ]]'
pruefe "Startskript setzt HALO_ROLLE=orga ohne HALO_NEON" 'grep -q "^  unset HALO_NEON; export HALO_ROLLE=orga" $RC'
# plist-Vorlage orga: gültig, wie director bis auf Name und Modell, Soll in mac-mini-setup.sh (RC_SOLL) passend
PL=$HIER/at.halo-spaces.orga.plist
pruefe "plist orga: plutil -lint" 'plutil -lint $PL'
pruefe "plist orga: Name, Ordner, Protokoll, sonnet/medium" '[[ $(plutil -extract EnvironmentVariables.HALO_RC_NAME raw $PL) == orga && $(plutil -extract EnvironmentVariables.HALO_RC_MODELL raw $PL) == sonnet && $(plutil -extract EnvironmentVariables.HALO_RC_EFFORT raw $PL) == medium && $(plutil -extract ProgramArguments.2 raw $PL) == /Users/neosky.cat/halo-orga && $(plutil -extract StandardOutPath raw $PL) == /Users/neosky.cat/Library/Logs/halo-orga.log ]]'
pruefe "plist orga: sonst gleich wie director" '[[ "$(sed "s/director/orga/g; s/<string>opus</<string>sonnet</" $HIER/at.halo-spaces.director.plist)" == "$(<$PL)" ]]'
pruefe "mac-mini-setup.sh: RC_SOLL orga sonnet/medium, pruefe_orga aufgerufen" 'grep -q "^ *orga:at.halo-spaces.orga:sonnet:medium" $HIER/mac-mini-setup.sh && grep -q "^pruefe_orga$" $HIER/mac-mini-setup.sh && grep -q "^OG_DIR=\$HOME/halo-orga$" $HIER/mac-mini-setup.sh'

# Sitzung inspector (Einstellung 30.11.2026): nur lesen, Funde über neon-board, Prüfskripte über neon, Vorlage wie orga
im=$(<$T/rc-inspector/CLAUDE.md); dn=$(<$T/rc-inspector/.claude/settings.json)
pruefe "inspector: nur Maintainer, keine Aufträge, Funde als Bericht, Regelvorschläge nie als Board-Eintrag, Wochenbericht" '[[ $im == *"Aufträge nur vom Maintainer"* && $im == *"gibt keine Aufträge"* && $im == *"nie als Board-Eintrag"* && $im == *"Abschnitt „Für den director“"* && $im == *"nur der Wochenbericht"* && $im == *Dazulernen* ]]'
pruefe "inspector: launchctl nur ansehen, Prüfskripte und Betriebs-Tests gesperrt" '[[ $dn == *"Bash(launchctl print *)"* && $dn == *"Bash(launchctl bootstrap*)"* && $dn == *"Bash(*wochenpruefung*)"* && $dn == *"Bash(*_test.zsh*)"* && $dn == *"Write(~/halo-aufgaben/**)"* && $dn != *"\"Bash(launchctl *)\""* ]]'
pruefe "Startskript setzt HALO_ROLLE=inspector ohne HALO_NEON" 'grep -q "^  unset HALO_NEON; export HALO_ROLLE=inspector" $RC'
PL=$HIER/at.halo-spaces.inspector.plist
pruefe "plist inspector: plutil -lint" 'plutil -lint $PL'
pruefe "plist inspector: Name, Ordner, Protokoll, opus/medium" '[[ $(plutil -extract EnvironmentVariables.HALO_RC_NAME raw $PL) == inspector && $(plutil -extract EnvironmentVariables.HALO_RC_MODELL raw $PL) == opus && $(plutil -extract EnvironmentVariables.HALO_RC_EFFORT raw $PL) == medium && $(plutil -extract ProgramArguments.2 raw $PL) == /Users/neosky.cat/halo-inspector && $(plutil -extract StandardOutPath raw $PL) == /Users/neosky.cat/Library/Logs/halo-inspector.log ]]'
pruefe "plist inspector: sonst gleich wie director" '[[ "$(sed "s/director/inspector/g" $HIER/at.halo-spaces.director.plist)" == "$(<$PL)" ]]'
pruefe "mac-mini-setup.sh: RC_SOLL inspector opus/medium, pruefe_inspector aufgerufen" 'grep -q "^ *inspector:at.halo-spaces.inspector:opus:medium" $HIER/mac-mini-setup.sh && grep -q "^pruefe_inspector$" $HIER/mac-mini-setup.sh && grep -q "^IN_DIR=\$HOME/halo-inspector$" $HIER/mac-mini-setup.sh'

# Starttext von neon unter 8 KB, auch bei sehr langem Stand (orga-Auftrag 2.12.2026, Maintainer 1.12. „ja“):
# 40 Aufträge mit je 600 Zeichen; angezeigt werden die neuesten 15, je höchstens 80 Zeichen des Auftrags
mkdir -p $T/stand-gross
for n in {1..40}; do print -r -- "- #$n | 15.11. 10:00 | von Test$n | Auftrag$n ${(l:600::x:)} | Stand: ${(l:300::y:)}" ; done > $T/stand-gross/neon-stand.md
grossneu=$(eingabe $SID_NEON clear | HALO_NEON_STAND=$T/stand-gross HALO_SITZUNGEN_DIR=$T/gibtsnicht HALO_NEON=1 sh $HOOK 2>&1)
grosskomp=$(eingabe $SID_NEON compact | HALO_NEON_STAND=$T/stand-gross HALO_SITZUNGEN_DIR=$T/gibtsnicht HALO_NEON=1 sh $HOOK 2>&1)
pruefe "neon mit 40 langen Aufträgen: Starttext unter 8 KB (clear und compact)" '(( ${#grossneu} < 8000 && ${#grosskomp} < 8000 ))'
pruefe "neon mit 40 langen Aufträgen: neueste 15, ältere gezählt, Auftrag auf 80 Zeichen gekürzt" '[[ $grossneu == *"#40 (Test40)"* && $grossneu == *"#26 (Test26)"* && $grossneu != *"#25 (Test25)"* && $grossneu == *"25 ältere in"* && $grossneu != *xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx* ]]'
pruefe "neon: erste 1,5 KB nennen Rolle, Karte, Antwortregel und neon-stand.md" 'k=${grossneu[1,1500]}; [[ $k == *neon* && $k == *docs/stellen/sekretariat.md* && $k == *Antwortregel* ]] && [[ $grossneu == *neon-stand.md* ]]'

# Tagesliste Stufe 1 (Maintainer 1.12.2026 „Ja ja“): je eine Zeile zu termine.txt im neon-Block und in jeder
# CLAUDE.md-Vorlage von tests/mac-remote-control.sh; neon-Block bleibt unter 8000 Byte
TERMIN_ZEILE="Feste Uhrzeiten nur über ~/halo-nacht/termine.txt (Termin eintragen/abhaken über Auftrag an neon); eine Uhrzeit nur im Berichtstext gilt als nicht geplant."
rm -rf $T/sitz; mkdir -p $T/sitz
aus=$(HALO_NEON=1 lauf $HOOK $T/sitz $SID_NEON clear)
pruefe "neon: Zeile zu termine.txt genau einmal" '[[ $(print -r -- $aus | grep -cF -- "- $TERMIN_ZEILE") == 1 ]]'
blk=$(sed -n "/^neon – Arbeitsweise/,/^EOF$/p" $HOOK)
pruefe "neon-Block unter 8000 Byte (hier $(print -rn -- $blk | wc -c | tr -d " "))" '(( $(print -rn -- $blk | wc -c) < 8000 ))'
pruefe "Termin-Zeile nur im neon-Block, nicht bei neon-board, designer, comms" '[[ $(grep -cF -- "$TERMIN_ZEILE" $HOOK) == 1 ]]'
mkdir -p $T/rc-home
for rolle in neon-board designer director orga inspector; do
  HOME=$T/rc-home HALO_RC_NAME=$rolle HALO_RC_MODELL= HALO_RC_EFFORT= zsh $RC $T/rc2-$rolle --nur-ordner >/dev/null 2>&1
  pruefe "$rolle: CLAUDE.md nennt termine.txt in einer Zeile" '[[ $(grep -cxF -- "$TERMIN_ZEILE" $T/rc2-$rolle/CLAUDE.md) == 1 ]]'
done
pruefe "mac-remote-control.sh: Termin-Zeile in allen fünf Vorlagen" '[[ $(grep -cxF -- "$TERMIN_ZEILE" $RC) == 5 ]]'

# 4. gesicherte offene Fragen (tests/sitzungen-leeren.sh vor dem Leeren): jede Rolle mit Hook lädt ihre Datei
rm -rf $T/sitz; mkdir -p $T/sitz; rm -f $T/nacht/*-offene-fragen.md(N)
FR="Soll ich den Release-Stand pushen?"
for r in neon neon-board designer comms; do printf '## 2026-12-07T10:00:00Z (gesichert x)\n%s (%s)\n\n' $FR $r > $T/nacht/$r-offene-fragen.md; done
sitzung $T/sitz/40002.json $SID_NEON neon
aus=$(HALO_NEON=1 lauf $HOOK $T/sitz $SID_NEON clear)
pruefe "offene Fragen: neon lädt seine Datei unter der Überschrift, nicht die der anderen" '[[ $aus == *"Offene Fragen an den Maintainer (vor dem Leeren gesichert):"* && $aus == *"$FR (neon)"* && $aus != *"(designer)"* && $aus != *"(neon-board)"* && $aus != *"(comms)"* ]]'
aus=$(HALO_NEON=board lauf $HOOK $T/sitz $SID_NEON clear)
pruefe "offene Fragen: neon-board lädt seine Datei" '[[ $aus == *"Offene Fragen an den Maintainer (vor dem Leeren gesichert):"* && $aus == *"$FR (neon-board)"* && $aus != *"$FR (neon)"* ]]'
aus=$(HALO_ROLLE=designer lauf $HOOK $T/sitz $SID_NEON startup)
pruefe "offene Fragen: designer lädt seine Datei" '[[ $aus == *"Offene Fragen an den Maintainer (vor dem Leeren gesichert):"* && $aus == *"$FR (designer)"* ]]'
sitzung $T/sitz/40001.json $SID_GH comms
aus=$(HALO_NEON= lauf $HOOK $T/sitz $SID_GH clear)
pruefe "offene Fragen: comms lädt seine Datei" '[[ $aus == *"Offene Fragen an den Maintainer (vor dem Leeren gesichert):"* && $aus == *"$FR (comms)"* ]]'
rm -f $T/nacht/*-offene-fragen.md(N)
aus=$(HALO_NEON=1 lauf $HOOK $T/sitz $SID_NEON clear)
pruefe "offene Fragen: ohne Datei kein Abschnitt (Gegenprobe)" '[[ $aus != *"Offene Fragen an den Maintainer"* ]]'
head -c 6000 /dev/zero | tr '\0' 'x' > $T/nacht/neon-offene-fragen.md
aus=$(HALO_NEON=1 lauf $HOOK $T/sitz $SID_NEON clear)
pruefe "offene Fragen: große Datei wird gekürzt, Starttext bleibt unter 8000 Byte" '[[ $aus == *"nur das Ende"* ]] && (( $(print -rn -- $aus | wc -c) < 8000 ))'
rm -f $T/nacht/*-offene-fragen.md(N)
aus=$(HALO_ROLLE=orga lauf $HOOK $T/sitz $SID_NEON clear)
pruefe "offene Fragen: orga ohne Hook, keine Ausgabe" '[[ -z $aus ]]'

(( FEHLER )) && print "neon_hook_test: FEHLER" || print "neon_hook_test: alle Fälle grün"
exit $FEHLER
