#!/bin/zsh
# Budget-Sperre der Sitzungen von Hand (Maintainer 8.12.2026 Punkt 1, Wortlaut in ENTSCHEIDUNGEN.md: „Alle von Hand
# geführten Sitzungen zusammen bekommen 5 Punkte am Tag. Ist der Anteil verbraucht, antworten sie bis zum nächsten
# Morgen nur noch mir, geben keine Aufträge weiter, starten keine Agenten und werden geleert. Der Leitstand misst das je
# Sitzung und Tag.“; Regel docs/alltagsmodus.md „Wochenbudget und Endspurt“).
# Hook für die Sitzungen von Hand (neon, neon-board, director, designer, orga, inspector, comms), nicht für Läufe:
#  - PreToolUse (Werkzeuge Agent/Task, SendMessage, …send_message): bei verbrauchtem Anteil gesperrt (Exitcode 2,
#    Meldung auf stderr) – keine Agenten, keine Aufträge an andere Sitzungen.
#  - UserPromptSubmit: bei verbrauchtem Anteil Hinweis als Kontext (stdout), dass die Sitzung bis morgen nur dem
#    Maintainer antwortet.
# Quelle: ~/halo-nacht/budget-sperre.json (tests/token-bilanz.py --tag, vom Leitstand alle 5 Minuten geschrieben); gilt
# nur, wenn „tag“ heute ist und „gesperrt“ true (Tageswechsel = lokales Kalenderdatum).
# Schalter ~/halo-nacht/budget-sperre.txt, erstes Wort: „scharf“ sperrt; alles andere oder keine Datei = Trockenlauf:
# nichts gesperrt, je verhinderter Handlung eine Zeile „TROCKEN würde sperren …“ in ~/halo-nacht/budget-sperre.log
# (Mitschrift). Scharf nur mit Satz des Maintainers (Klasse C, termine.txt 9.12.2026).
# Ausnahmen: HALO_LAUF gesetzt (Läufe der Routinen) oder ~/halo-nacht/SPERRE_AUS. Fail open: bei jedem Fehler Exitcode 0.
# Für Tests: HALO_BUDGET_SPERRE (JSON), HALO_BUDGET_SCHALTER, HALO_BUDGET_LOG, HALO_HEUTE (JJJJ-MM-TT), HALO_SPERRE_AUS.
[[ -e ${HALO_SPERRE_AUS:-$HOME/halo-nacht/SPERRE_AUS} ]] && exit 0
[[ -n ${HALO_LAUF:-} ]] && exit 0
SPERRE=${HALO_BUDGET_SPERRE:-$HOME/halo-nacht/budget-sperre.json}
[[ -r $SPERRE ]] || exit 0
EIN=$(cat 2>/dev/null) || exit 0
[[ -n $EIN ]] || exit 0
HEUTE=${HALO_HEUTE:-$(date +%F)}
# eine Zeile: <Ereignis> <Werkzeug> <gesperrt 0/1> <Punkte> <Anteil>; nur Zahlen und Namen, nie Text der Eingabe
ZEILE=$(HALO_EIN=$EIN python3 -I -c '
import json, os, sys
e = json.loads(os.environ["HALO_EIN"])
try:
    s = json.load(open(sys.argv[1], encoding="utf-8"))
except Exception:
    s = {}
g = isinstance(s, dict) and s.get("tag") == sys.argv[2] and s.get("gesperrt") is True
h = (s.get("von_hand") or {}) if isinstance(s, dict) else {}
print(e.get("hook_event_name") or "-", e.get("tool_name") or "-", 1 if g else 0, h.get("punkte"), s.get("anteil") if isinstance(s, dict) else None)
' $SPERRE $HEUTE 2>/dev/null) || exit 0
F=(${=ZEILE})
(( $#F == 5 )) || exit 0
EREIGNIS=$F[1] WERKZEUG=$F[2] GESPERRT=$F[3] PUNKTE=$F[4] ANTEIL=$F[5]
[[ $GESPERRT == 1 ]] || exit 0
SCHARF=
[[ $(head -1 ${HALO_BUDGET_SCHALTER:-$HOME/halo-nacht/budget-sperre.txt} 2>/dev/null) == scharf* ]] && SCHARF=1
LOG=${HALO_BUDGET_LOG:-$HOME/halo-nacht/budget-sperre.log}
case $EREIGNIS in
  PreToolUse)
    [[ $WERKZEUG == (Agent|Task|SendMessage|send_message|mcp__*send_message) ]] || exit 0
    if [[ -z $SCHARF ]]; then
      print -r -- "$(date '+%FT%T%z') TROCKEN würde sperren $WERKZEUG (Sitzungen von Hand $PUNKTE von $ANTEIL Punkten, geschätzt nach Token-Anteil)" >> $LOG 2>/dev/null
      exit 0
    fi
    print -r -- "$(date '+%FT%T%z') gesperrt $WERKZEUG (Sitzungen von Hand $PUNKTE von $ANTEIL Punkten, geschätzt nach Token-Anteil)" >> $LOG 2>/dev/null
    print -u2 "Budget-Sperre: Der Anteil der Sitzungen von Hand ist heute verbraucht ($PUNKTE von $ANTEIL Punkten, geschätzt nach Token-Anteil).
Grund: Maintainer 8.12.2026 (docs/alltagsmodus.md „Wochenbudget und Endspurt“): bis 00:00 (Ende des Tages) nur dem Maintainer antworten, keine Aufträge weitergeben, keine Agenten starten.
Wie weiter: ohne $WERKZEUG weiterarbeiten oder dem Maintainer berichten; die Sperre endet mit dem Tageswechsel."
    exit 2 ;;
  UserPromptSubmit)
    [[ -n $SCHARF ]] || exit 0
    print -r -- "Budget-Sperre aktiv: Der Anteil der Sitzungen von Hand ist heute verbraucht ($PUNKTE von $ANTEIL Punkten, geschätzt; Maintainer 8.12.2026, docs/alltagsmodus.md „Wochenbudget und Endspurt“). Bis 00:00 (Ende des Tages) nur dem Maintainer antworten, keine Aufträge weitergeben, keine Agenten starten."
    exit 0 ;;
esac
exit 0
