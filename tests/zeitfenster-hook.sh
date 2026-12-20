#!/bin/zsh
# Zeitfenster-Hook (PreToolUse für das Werkzeug Bash, Befund B7, 9.11.2026): setzt drei Regeln aus AGENTS.md
# technisch durch. In ~/.claude/settings.json eingetragen (siehe docs/testrechner.md).
#  1. Push-Sperre: 01:30–09:00 (Wiener Zeit) kein `git push`; 23:00–01:30 nur, wenn
#     tests/ci-noetig.sh origin/main HEAD Exitcode 0 meldet (Codeänderung). Push von Tags allein und
#     `--delete` sind nicht gesperrt. Ausnahme: Push nur auf Zweige pruef/nacht-* (nacht_sichern), nie main.
#     Die Sperre endet mit dem Ende des Nachtlaufs (Lücke 9, Maintainer 20.12.2026 „ja“): Bericht
#     ~/halo-berichte/<heute>-nachtlauf.md da und ~/halo-nacht/lauf.lock ohne lebenden Prozess (wie nachtlauf_fertig in
#     tests/sitzungen-leeren.sh).
#  2. Kein Testlauf (halo_test.py, update_test.py, store_shots.py, ui_tour.py), solange Runner.Worker läuft.
#  3. Kein neuer Testlauf, solange ein Zwischen-Release fällig ist (frische Marke ~/halo-nacht/zwischen-faellig.txt des
#     Wächters tests/zwischen-schleife.zsh, neon-Auftrag #48, 19.11.2026; Prüfung wie zr_vorrang in lauf-hilfen.zsh). Gilt
#     auch mit HALO_LAUF (Tagesroutine, Worker), nur nicht für HALO_LAUF=zwischen-release (der Wächter und seine Release-
#     Skripte), HALO_LAUF=nachtlauf und HALO_LAUF=lauf (24-Stunden-Schleife, kennt kein Zwischen-Release). Laufende
#     Testläufe sieht der Hook nicht und bricht nichts ab. Mit Schritt H gestrichen (KyXzU, Maintainer 20.12.2026).
# Ausnahmen: Umgebungsvariable HALO_LAUF gesetzt (Läufe der Routinen; für Regel 3 siehe dort) oder Datei ~/halo-nacht/SPERRE_AUS.
# Fail open: bei jedem Fehler Exitcode 0 – der Hook darf den Nachtlauf nie blockieren.
# Eingabe: Hook-JSON auf stdin (tool_input.command). Sperre: Exitcode 2 und Meldung auf stderr.
# Für Tests: HALO_JETZT=HHMM, HALO_CI_NOETIG=ja|nein, HALO_RUNNER=ja|nein, HALO_SPERRE_AUS=<Datei>,
# HALO_ZR_FAELLIG=<Marke>, HALO_ZR_JETZT=<Unix-Sekunden>, HALO_NACHT_FERTIG=ja|nein.
cd ${0:A:h:h} 2>/dev/null || exit 0
[[ -e ${HALO_SPERRE_AUS:-$HOME/halo-nacht/SPERRE_AUS} ]] && exit 0
[[ -n ${HALO_LAUF:-} && $HALO_LAUF == (zwischen-release|nachtlauf|lauf) ]] && exit 0   # lauf: 24-Stunden-Schleife (Bauplan Abschnitt 3)

EIN=$(cat 2>/dev/null) || exit 0
[[ -n $EIN ]] || exit 0
if command -v jq >/dev/null 2>&1; then
  BEFEHL=$(print -r -- "$EIN" | jq -r '.tool_input.command // empty' 2>/dev/null) || exit 0
elif command -v python3 >/dev/null 2>&1; then
  BEFEHL=$(print -r -- "$EIN" | python3 -c 'import sys,json; print(json.load(sys.stdin).get("tool_input",{}).get("command",""))' 2>/dev/null) || exit 0
else
  exit 0
fi
[[ -n $BEFEHL ]] || exit 0

sperre() { print -u2 "Zeitfenster-Hook: $1\nGrund: $2\nWie weiter: $3"; exit 2 }
TESTLAUF=
[[ $BEFEHL =~ '(halo_test|update_test|store_shots|ui_tour)\.py' && $BEFEHL =~ 'python' ]] && TESTLAUF=1

# --- Regel 3: Vorrang für ein fälliges Zwischen-Release (gilt auch mit HALO_LAUF, außer zwischen-release/nachtlauf) ---
if [[ -n $TESTLAUF ]]; then
  ZRD=${HALO_ZR_FAELLIG:-$HOME/halo-nacht/zwischen-faellig.txt}
  if [[ -r $ZRD ]]; then
    ZRZ=(${=$(head -1 $ZRD 2>/dev/null)})
    ZRJ=${HALO_ZR_JETZT:-$(date +%s)}
    if (( $#ZRZ >= 4 )) && [[ $ZRZ[1] == <-> && $ZRJ == <-> ]] && (( ZRJ - ZRZ[1] < ${ZR_FAELLIG_MAX:-60} * 60 )) \
       && { [[ $ZRZ[2] != <-> ]] || kill -0 $ZRZ[2] 2>/dev/null }; then
      sperre "Zwischen-Release fällig, bitte warten (Stand ${ZRZ[3][1,7]}, $ZRZ[4], seit ${ZRZ[5]:-?})." \
        "Neuer Testlauf gesperrt, bis der Zwischen-Release-Wächter veröffentlicht hat; laufende Testläufe machen fertig (AGENTS.md, Volldampf)." \
        "Ohne Testlauf weiterarbeiten oder in einigen Minuten erneut versuchen; die Sperre endet von selbst, sobald ~/halo-nacht/zwischen-faellig.txt weg oder älter als 60 Minuten ist."
    fi
  fi
fi
[[ -n ${HALO_LAUF:-} ]] && exit 0

JETZT=${HALO_JETZT:-$(TZ=Europe/Vienna date +%H%M 2>/dev/null)}
[[ $JETZT == [0-9][0-9][0-9][0-9] ]] || exit 0
JETZT=$((10#$JETZT))

# --- Regel 2: Testläufe während der CI ---
if [[ -n $TESTLAUF ]]; then
  LAEUFT=${HALO_RUNNER:-}
  if [[ -z $LAEUFT ]]; then
    pgrep -f 'actions-runner/bin[^/ ]*/[R]unner\.Worker' >/dev/null 2>&1 && LAEUFT=ja || LAEUFT=nein
  fi
  [[ $LAEUFT == ja ]] && sperre "Testlauf gesperrt, solange die CI läuft (Runner.Worker)." \
    "Zwei Testfenster nehmen sich gegenseitig den Fokus (AGENTS.md, Testrechner)." \
    "Warten, bis die CI durch ist (tests/ci-warten.sh), oder Maintainer fragen (~/halo-nacht/SPERRE_AUS)."
fi

# --- Regel 1: Push-Sperre ---
if [[ $BEFEHL =~ '(^|[;&|(]|[[:space:]])git([[:space:]]+(-C|-c)[[:space:]]+[^[:space:]]+)*[[:space:]]+push([[:space:]]|$)' ]]; then
  [[ $BEFEHL =~ '(--delete|[[:space:]]-d[[:space:]]|[[:space:]]:[^[:space:]]+)' ]] && exit 0
  [[ $BEFEHL =~ '--tags' && ! $BEFEHL =~ 'push[[:space:]]+[^;&|]*(main|HEAD|claude/|pruef/)' ]] && exit 0
  # Ausnahme (Maintainer 12.12.2026 über director „ja“): Zweige pruef/nacht-* (gesicherte Nacht-Commits, nacht_sichern in
  # tests/nacht-sichern.zsh) auch in der Sperre; bleibt nach Abzug dieser Refspecs ein main/HEAD/master übrig, gilt sie weiter
  if (( JETZT >= 130 && JETZT < 900 )) && [[ $BEFEHL == *pruef/nacht-* ]]; then
    REST=$(print -r -- $BEFEHL | sed -E 's#[^[:space:]]*pruef/nacht-[^[:space:]]*##g')
    [[ ! $REST =~ '(^|[^[:alnum:]_/.-])(main|master|HEAD)([^[:alnum:]_/.-]|$)' ]] && exit 0
  fi
  NFERTIG=${HALO_NACHT_FERTIG:-}
  if [[ -z $NFERTIG ]]; then
    NFERTIG=nein
    if [[ -e $HOME/halo-berichte/$(TZ=Europe/Vienna date +%F)-nachtlauf.md ]]; then
      NFERTIG=ja
      [[ -e $HOME/halo-nacht/lauf.lock ]] && kill -0 $(<$HOME/halo-nacht/lauf.lock) 2>/dev/null && NFERTIG=nein
    fi
  fi
  if (( JETZT >= 130 && JETZT < 900 )) && [[ $NFERTIG != ja ]]; then
    sperre "Push gesperrt (01:30–09:00 Wiener Zeit, bis der Nachtlauf fertig ist)." \
      "Der Nachtlauf wartet auf die CI genau seines Commits; ein weiterer Push verlängert sie um eine Runde." \
      "Nach dem Ende des Nachtlaufs pushen (Bericht ~/halo-berichte/<datum>-nachtlauf.md da, lauf.lock frei), spätestens ab 09:00."
  fi
  if (( JETZT < 130 || JETZT >= 2300 )); then
    NOETIG=${HALO_CI_NOETIG:-}
    if [[ -z $NOETIG ]]; then
      [[ -x tests/ci-noetig.sh ]] || exit 0
      zsh tests/ci-noetig.sh origin/main HEAD >/dev/null 2>&1; RC=$?
      case $RC in 0) NOETIG=ja ;; 1) NOETIG=nein ;; *) exit 0 ;; esac
    fi
    [[ $NOETIG == ja ]] && sperre "Push mit Codeänderung gesperrt (23:00–01:30 Wiener Zeit)." \
      "Die CI dazu muss bis 01:30 durch sein (AGENTS.md, Nachtlauf nicht behindern)." \
      "Nach 09:00 pushen (Doku-Änderungen ohne Thunderbird-Dateien sind erlaubt)."
  fi
fi
exit 0
