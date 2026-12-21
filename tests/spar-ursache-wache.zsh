#!/bin/zsh
# Feste Grenze für die Ursachensuche der Sparmodus-Runde (ERGÄNZUNG director 8.12.2026 zum Termin „Sparmodus-Arbeit in den
# Lücken“: „feste 20-Minuten-Grenze für die Ursachensuche (Sparmodus, Sonnet) im Code, Abbruch durch das Skript selbst,
# Notiz am Eintrag“; Maintainer 8.12.2026: „Sonnet sucht die Ursache selbst und bricht nach 20 Minuten ohne Befund mit
# Notiz am Eintrag ab“, ENTSCHEIDUNGEN.md). Läuft neben der Claude-Runde der Tagesroutine, ohne Claude:
#   spar-ursache-wache.zsh <Suchdatei> <Befunddatei> <Sitzungs-ID> <Abbruchmarke> [<Minuten>]
# Die Runde schreibt <Suchdatei> („eintrag <Item-ID> <Titel>“), sobald sie einen Eintrag gewählt hat, und <Befunddatei>
# („befund <Satz>“), sobald die Ursache belegt ist. Ab dem ersten Sehen der Suchdatei zählt die Uhr (ein späteres
# Überschreiben setzt sie nicht zurück). Ist nach <Minuten> (Standard SPAR_URSACHE_MIN, sonst 20) keine Befunddatei da,
# schreibt die Wache die Abbruchmarke („<HH:MM> <Zeile der Suchdatei>“), beendet die Sitzung (pkill auf --session-id)
# und endet mit Exitcode 3; die Tagesroutine schreibt danach Ergebnis und Notiz am Eintrag (spar-aufwand.zsh fehlversuch → fehlversuch.zsh).
# Befund da oder Aufrufer weg: Exitcode 0. Zum Proben: HALO_URSACHE_SEK (Grenze in Sekunden), HALO_WACHE_TAKT (Sekunden).
# Beginn der Uhr steht in <Suchdatei>.beginn (Unix-Sekunden). Restzeit für die Runde (Ergänzung b, director 14.12.2026: die
# Runde gab PcBik nach 5 Min. mit „Zeit der Ursachensuche aufgebraucht“ zurück, die Grenze im Skript ist 20 Min.):
#   spar-ursache-wache.zsh --rest <Suchdatei> [<Minuten>]   „Rest <n> Min. von <m> …“ bzw. „Uhr läuft noch nicht …“
emulate -L zsh
if [[ $1 == --rest ]]; then
  MIN=${3:-${SPAR_URSACHE_MIN:-20}} B=$(head -1 $2.beginn 2>/dev/null)
  [[ $B == <-> ]] || { print -r -- "Uhr läuft noch nicht (Suchdatei noch nicht gesehen): volle $MIN Min."; exit 0 }
  R=$(( (B + MIN * 60 - $(date +%s) + 59) / 60 )); (( R < 0 )) && R=0
  print -r -- "Rest $R Min. von $MIN (Abbruch durch das Skript um $(date -r $(( B + MIN * 60 )) +%H:%M)); vorher nie wegen der Zeit aufgeben"
  exit 0
fi
SUCHE=$1 BEFUND=$2 SID=$3 MARKE=$4 MIN=${5:-${SPAR_URSACHE_MIN:-20}}
[[ -n $SUCHE && -n $BEFUND && -n $SID && -n $MARKE && $MIN == <-> ]] || { print -u2 "Aufruf: ${0:t} <Suchdatei> <Befunddatei> <Sitzungs-ID> <Abbruchmarke> [<Minuten>]"; exit 2 }
GRENZE=${HALO_URSACHE_SEK:-$(( MIN * 60 ))}
ELTERN=$PPID T0=
while kill -0 $ELTERN 2>/dev/null; do
  [[ -e $BEFUND ]] && exit 0
  if [[ -s $SUCHE ]]; then
    [[ -n $T0 ]] || { T0=$(date +%s); print -r -- $T0 > $SUCHE.beginn }
    if (( $(date +%s) - T0 >= GRENZE )); then
      [[ -e $BEFUND ]] && exit 0
      print -r -- "$(date +%H:%M) $(head -1 $SUCHE)" > $MARKE
      pkill -f -- "--session-id $SID"
      exit 3
    fi
  fi
  sleep ${HALO_WACHE_TAKT:-30}
done
exit 0
