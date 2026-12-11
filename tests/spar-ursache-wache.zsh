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
# und endet mit Exitcode 3; die Tagesroutine schreibt danach Ergebnis und Notiz am Eintrag (spar-aufwand.zsh hochstufen).
# Befund da oder Aufrufer weg: Exitcode 0. Zum Proben: HALO_URSACHE_SEK (Grenze in Sekunden), HALO_WACHE_TAKT (Sekunden).
emulate -L zsh
SUCHE=$1 BEFUND=$2 SID=$3 MARKE=$4 MIN=${5:-${SPAR_URSACHE_MIN:-20}}
[[ -n $SUCHE && -n $BEFUND && -n $SID && -n $MARKE && $MIN == <-> ]] || { print -u2 "Aufruf: ${0:t} <Suchdatei> <Befunddatei> <Sitzungs-ID> <Abbruchmarke> [<Minuten>]"; exit 2 }
GRENZE=${HALO_URSACHE_SEK:-$(( MIN * 60 ))}
ELTERN=$PPID T0=
while kill -0 $ELTERN 2>/dev/null; do
  [[ -e $BEFUND ]] && exit 0
  if [[ -s $SUCHE ]]; then
    [[ -n $T0 ]] || T0=$(date +%s)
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
