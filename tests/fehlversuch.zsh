#!/bin/zsh
# Fehlversuch-Zähler und Status „Fehlgeschlagen“ (Auswahlregel Teil 6; Maintainer 20.12.2026 zum Fable-Bericht
# ~/halo-director/2026-12-20-fable-pruefung.md, W7: „ein Zähler: 2 Fehlversuche → Fehlgeschlagen → Ursachensuche Opus
# ≤ 20 Min. → director; Rot-Eskalation Opus/Fable/Maintainer entfällt“; Lücke 7 „ja“). Ein Zähler an einer Stelle: die
# Notiz „Fehlversuch <n>: <Grund>“ am Eintrag. Es zählt: rot im Gruppentest oder in der CI durch diesen Eintrag,
# Rücknahme (tests/rot-nebenzweig.sh), Ablehnung des designers (tests/abnahme-je-lauf.zsh). Rot während des Bauens zählt
# nicht; „Aufwand + 2“ entfällt. Gerufen von den alten Läufen und der 24-Stunden-Schleife gleich. Ohne Claude.
#
#   fehlversuch.zsh zahl <id>                       jetziger Stand (höchste Nummer seit dem letzten Zurücksetzen, sonst 0)
#   fehlversuch.zsh neu <id> <Grund> [<Lauf>]       Notiz „Fehlversuch <n>: …“; n < 2 → In Progress (W6: rot oder abgelehnt
#                                                   → In Progress + Fehlversuch), n ≥ 2 → Fehlgeschlagen, Zeile für den
#                                                   Morgenbrief, bei „Kritisch: ja“ sofort an den director; Pausiert bleibt
#   fehlversuch.zsh kandidaten                      Fehlgeschlagen ohne Ursachensuche seit dem letzten Fehlversuch:
#                                                   „<id>\t<Titel>“ (für tests/ursachensuche.zsh)
#   fehlversuch.zsh ursache <id> gefunden <Befund> [<Aufwandszeile>]
#                                                   Ursache gefunden (NF 12): neue Aufwandszeile (ersetzt die alte), Notiz
#                                                   mit „Fehlversuch-Zähler: 0“ (Zähler beginnt neu, W8), Status Todo;
#                                                   Design-Eintrag („zur Abnahme“): Hinweis, dass der designer das Soll anpasst
#   fehlversuch.zsh ursache <id> ohne <Grund>       erneut gescheitert: Notiz „Ursachensuche ohne Befund“, Zeile im
#                                                   Morgenbrief „Entscheid director“, Status bleibt Fehlgeschlagen, nie
#                                                   wieder automatisch gesucht
# Morgenbrief-Datei ~/halo-aufgaben/fehlgeschlagen.md, Zeilen „- <Datum> <Zeit> | <Art> | <id> | <Titel> | <Grund>“,
# Art fehlgeschlagen | ohne-befund | gefunden (tests/morgenbrief.sh liest sie seit dem letzten Brief).
# Der Zähler liest die höchste Nummer, er zählt keine Absätze (doppelt geschriebene Notiz zählt nicht doppelt).
# Status „Fehlgeschlagen“ braucht tests/board.sh mit den neuen Status (Auswahlregel Teil 1); fehlt er, WARNUNG und Exitcode 1.
# Zum Proben: HALO_FV_BOARD (Befehl statt „zsh tests/board.sh“), HALO_FV_DATEI, HALO_FV_JETZT („JJJJ-MM-TT HH:MM“),
# HALO_PUSH_TROCKEN=1 (an_neon nur ausgeben).
emulate -L zsh
setopt pipe_fail
HIER=${0:A:h} NAME=${0:t}
BOARD_CMD=(${=${HALO_FV_BOARD:-zsh $HIER/board.sh}})
DATEI=${HALO_FV_DATEI:-$HOME/halo-aufgaben/fehlgeschlagen.md}
: ${LOG:=$HOME/halo-nacht/fehlversuch.log}
mkdir -p ${LOG:h} 2>/dev/null || LOG=/dev/null
source $HIER/lauf-hilfen.zsh   # log, an_neon
JETZT=${HALO_FV_JETZT:-$(TZ=Europe/Vienna date '+%F %H:%M')}
GRENZE=2   # Fehlversuche bis „Fehlgeschlagen“ (Maintainer 20.12.2026: „Zweimal rot“)
ZEILE='^Aufwand: ([1-9]|10) · Modell: (Sonnet|Opus)( · wartet auf .+)?$'

fehler() { print -u2 "FEHLER: $*"; exit 1 }
aufruf() { print -u2 "Aufruf: $NAME zahl <id> | neu <id> <Grund> [<Lauf>] | kandidaten | ursache <id> gefunden <Befund> [<Aufwandszeile>] | ursache <id> ohne <Grund>"; exit 2 }
einzeilig() { local s=${1//[$'\t\r\n']/ }; print -r -- ${s[1,${2:-300}]} }

# Board einmal lesen (export: id, status, title, body)
EXPORT=
export_laden() {
  [[ -n $EXPORT ]] && return 0
  EXPORT=$("${BOARD_CMD[@]}" export 2>/dev/null) && print -r -- $EXPORT | jq -e '.items | type == "array"' >/dev/null 2>&1 \
    || fehler "Board nicht lesbar (board.sh export)"
}
feld() {   # <id> <Feld>
  print -r -- $EXPORT | jq -r --arg i $1 --arg f $2 'first(.items[] | select(.id == $i) | .[$f] // "") // ""'
}
# Python: Zähler und Kandidaten aus den Absätzen (Absatz = durch Leerzeile getrennt, wie board.sh notiz anhängt)
FV_PY='
import json, re, sys
FV = re.compile(r"\bFehlversuch\s+(\d+)\s*:", re.I)
NULL = re.compile(r"Fehlversuch-Z(?:ä|ae)hler:\s*0\b", re.I)
URS = re.compile(r"\bUrsache gefunden\b|\bUrsachensuche ohne Befund\b", re.I)
def absaetze(body): return [a for a in re.split(r"\n\s*\n", body or "") if a.strip()]
def zahl(body):
    ab = absaetze(body); start = 0
    for i, a in enumerate(ab):
        if NULL.search(a): start = i + 1
    n = 0
    for a in ab[start:]:
        for m in FV.finditer(a): n = max(n, int(m.group(1)))
    return n
art = sys.argv[1]
if art == "zahl":
    print(zahl(sys.stdin.read()))
elif art == "kandidaten":
    for it in json.load(sys.stdin)["items"]:
        if (it.get("status") or "") != "Fehlgeschlagen": continue
        ab = absaetze(it.get("body")); letzt = -1
        for i, a in enumerate(ab):
            if FV.search(a): letzt = i
        if any(URS.search(a) for a in ab[letzt + 1:]): continue
        print("%s\t%s" % (it.get("id", ""), " ".join((it.get("title") or "").split())))
'
zahl_von() { print -r -- "$1" | python3 -X utf8 -I -c "$FV_PY" zahl }
zeile_morgenbrief() {   # <Art> <id> <Titel> <Grund>
  mkdir -p ${DATEI:h} 2>/dev/null
  print -r -- "- $JETZT | $1 | $2 | $(einzeilig "$3" 120) | $(einzeilig "$4" 300)" >> $DATEI
}
schreibe() {   # board.sh-Befehl; Fehler als WARNUNG, Rückgabe 1
  local err
  err=$("${BOARD_CMD[@]}" "$@" 2>&1 >/dev/null) && return 0
  print -r -- "WARNUNG: board.sh $1 $2 gescheitert: $(einzeilig "$err" 200)"
  log "Fehlversuch: board.sh $1 $2 gescheitert: $(einzeilig "$err" 200)"
  return 1
}

befehl=$1; shift 2>/dev/null
case $befehl in
  zahl)
    [[ $1 == PVTI_* ]] || aufruf
    export_laden
    zahl_von "$(feld $1 body)"
    ;;
  neu)
    [[ $1 == PVTI_* && -n $2 ]] || aufruf
    id=$1 grund=$(einzeilig "$2" 300) lauf=${3:-${HALO_LAUF:-}}
    export_laden
    st=$(feld $id status) titel=$(feld $id title) body=$(feld $id body)
    [[ -n $titel ]] || fehler "Eintrag $id nicht offen oder nicht gefunden"
    typeset -i n=$(( $(zahl_von "$body") + 1 ))
    typeset -i rc=0
    schreibe notiz $id "Fehlversuch $n: $grund (${lauf:+$lauf, }$JETZT)" || rc=1
    if [[ $st == Pausiert ]]; then
      # Pausiert ist eine Entscheidung des Maintainers: nur die Notiz, den Status nicht still aufheben (wie rot-nebenzweig.sh)
      print -r -- "$id Fehlversuch $n, Status bleibt Pausiert"
    elif (( n < GRENZE )); then
      schreibe status $id arbeit || rc=1
      print -r -- "$id Fehlversuch $n, In Progress"
    else
      schreibe status $id fehlgeschlagen || rc=1
      zeile_morgenbrief fehlgeschlagen $id "$titel" "Fehlversuch $n: $grund"
      print -r -- "$id Fehlversuch $n, Fehlgeschlagen (nicht mehr automatisch gebaut, Ursachensuche im nächsten Lauf)"
      if print -r -- "$body" | grep -qiE '^Kritisch:[[:space:]]*ja'; then
        # kritischer Fehler → sofort an den director (NF 12)
        HALO_NEON_SITZUNG=director an_neon "INFO: Kritischer Eintrag fehlgeschlagen: $(einzeilig "$titel" 100) ($id), Fehlversuch $n: $grund. Entscheid director (tests/fehlversuch.zsh)." fehlversuch \
          || print -r -- "WARNUNG: Meldung an den director nicht zugestellt"
      fi
    fi
    log "Fehlversuch: $id Fehlversuch $n ($grund)${lauf:+, $lauf}"
    exit $rc
    ;;
  kandidaten)
    export_laden
    print -r -- $EXPORT | python3 -X utf8 -I -c "$FV_PY" kandidaten
    ;;
  ursache)
    [[ $1 == PVTI_* && $2 == (gefunden|ohne) && -n $3 ]] || aufruf
    id=$1 art=$2 text=$(einzeilig "$3" 400) azeile=$4
    export_laden
    titel=$(feld $id title) body=$(feld $id body)
    [[ -n $titel ]] || fehler "Eintrag $id nicht offen oder nicht gefunden"
    typeset -i rc=0
    if [[ $art == ohne ]]; then
      schreibe notiz $id "Ursachensuche ohne Befund ($JETZT): $text. Status bleibt Fehlgeschlagen, Entscheid director." || rc=1
      zeile_morgenbrief ohne-befund $id "$titel" "Ursachensuche ohne Befund, Entscheid director: $text"
      print -r -- "$id Ursachensuche ohne Befund, bleibt Fehlgeschlagen"
      log "Fehlversuch: $id Ursachensuche ohne Befund ($text)"
      exit $rc
    fi
    if [[ -n $azeile ]]; then
      [[ $azeile =~ $ZEILE ]] || fehler "Aufwandszeile ungültig: $azeile (Form „Aufwand: <1–10> · Modell: Sonnet|Opus“)"
      alt=$(print -r -- "$body" | grep -E "$ZEILE" | head -1)
      if [[ -n $alt ]]; then schreibe text $id "${body/$alt/$azeile}" || rc=1
      else azeile_notiz=$azeile; fi
    fi
    design=; print -r -- "$body" | grep -qiE 'zur[[:space:]]+Abnahme' && design=" Design-Eintrag: das Soll passt der designer an (Auftrag über den director)."
    # (eine fehlende Aufwandszeile kommt als eigene Zeile in die Notiz, damit sie als Zeile gelesen wird)
    schreibe notiz $id "Ursache gefunden ($JETZT): $text.$design Fehlversuch-Zähler: 0${azeile_notiz:+
$azeile_notiz}" || rc=1
    schreibe status $id todo || rc=1
    zeile_morgenbrief gefunden $id "$titel" "Ursache gefunden, zurück auf Todo${design:+ (Soll: designer)}: $text"
    print -r -- "$id Ursache gefunden, Todo, Zähler 0"
    log "Fehlversuch: $id Ursache gefunden ($text)"
    exit $rc
    ;;
  *) aufruf ;;
esac
