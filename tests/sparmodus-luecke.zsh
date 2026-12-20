#!/bin/zsh
# Sparmodus-Arbeit außerhalb der Tagesroutine (Termin „Sparmodus-Arbeit in den Lücken“, director 8.12.2026: „Ende
# Nachtlauf bis 09:00, 22:00 bis 00:40: Aufruf außerhalb der Tagesroutine“; ERGÄNZUNG director 8.12. (Maintainer „ja“):
# „NUR wenn mangels Kontingent nichts anderes laufen kann (Sparmodus aktiv), nicht in Lücken wenn Kontingent da ist;
# Nachtlauf, CI, Übernahme, Tag-Release gehen vor; Sperren belegt_tag und mac_frei_bis gelten“). Ohne Claude.
#   sparmodus-luecke.zsh [--schleife] [<Repo>]
# Einmal: nur in einer Lücke (22:00 bis 00:40, 01:30 bis 09:00), nur wenn keine Tagesroutine läuft, mac_frei_bis frei
# meldet (also nach dem Ende des Nachtlaufs) und kein Volldampf läuft, ruft es tests/sparmodus-arbeit.zsh <Ende der Lücke>
# luecke auf; Schalter SPAR_ARBEIT und SPAR_ARBEIT_MAC_STARTS_TAG aus tagesroutine.conf wie die Tagesroutine.
# Arbeit ohne Claude (Auswahlregel Teil 7, Maintainer 20.12.2026 Punkt 8 und Lücke 11 „ja“: „Arbeit ohne Claude … wann immer
# Testrechner frei sind“): keine Bedingung „Sparmodus aktiv / über dem Soll“ mehr (früher Ergänzung director 8.12.2026);
# in der Lücke sind auch lange Läufe (über 30 Min.) erlaubt, tagsüber nur kurze (SPAR_ARBEIT_TAGSUEBER der Tagesroutine).
# Mit --schleife (gestartet am Ende von Nachtlauf und Tagesroutine, im Hintergrund): alle 15 Minuten einmal, bis die
# nächste Lücke vorbei ist (höchstens 12 Stunden); nur eine Schleife zugleich (sparmodus-luecke.lock). Die Schleife koppelt
# sich selbst ab (eigene Sitzung, setsid): am 20.12.2026 prüfte sie nur einmal um 04:15 und endete mit dem Nachtlauf, weil
# launchd beim Ende des Dienstes dessen ganze Prozessgruppe beendet (nohup … &! schützt davor nicht).
# Protokoll: ~/halo-nacht/<datum>-sparmodus-luecke.log (Zeilen „Sparmodus-Lücke: …“ und die der Sparmodus-Arbeit).
# Zum Proben: HALO_JETZT, HALO_NACHT_DIR, HALO_SL_TAKT (Sekunden), HALO_SL_SA (Ersatz für sparmodus-arbeit.zsh),
# HALO_TAGESROUTINE_CONF, HALO_SL_EINMAL=1 (ein Durchgang im Vordergrund, ohne Abkoppeln).
emulate -L zsh
export TZ=Europe/Vienna
SCHLEIFE=; [[ $1 == --schleife ]] && { SCHLEIFE=1; shift }
REPO=${1:-$HOME/halo-spaces}
HIER=${0:A:h}
N=${HALO_NACHT_DIR:-$HOME/halo-nacht}
HILFEN=$HIER/lauf-hilfen.zsh; [[ -r $HILFEN ]] || HILFEN=$REPO/tests/lauf-hilfen.zsh
source $HILFEN
jetzt() { python3 -I -c 'import os,datetime as d;j=os.environ.get("HALO_JETZT");print(int(d.datetime.fromisoformat(j).timestamp()) if j else int(d.datetime.now().timestamp()))' }
slog() { log "Sparmodus-Lücke: $*" }

# Ende der Lücke, in der <Zeit> liegt (Unix-Sek.), sonst leer: 22:00–00:40 → 00:40, 01:30–09:00 → 09:00
luecke_ende() {
  python3 -I -c '
import sys, datetime as dt
from zoneinfo import ZoneInfo
j = dt.datetime.fromtimestamp(int(sys.argv[1]), ZoneInfo("Europe/Vienna"))
def u(h, m, tage=0): return int((j.replace(hour=h, minute=m, second=0, microsecond=0) + dt.timedelta(days=tage)).timestamp())
m = j.hour * 60 + j.minute
if m >= 22 * 60: print(u(0, 40, 1))
elif m < 40: print(u(0, 40))
elif 90 <= m < 9 * 60: print(u(9, 0))' $1
}
konf() {   # <Schlüssel> <Standard>
  local k=${HALO_TAGESROUTINE_CONF:-$HOME/.config/halo-spaces/tagesroutine.conf} v
  [[ -r $k ]] || k=$HIER/tagesroutine.conf; [[ -r $k ]] || k=$REPO/tests/tagesroutine.conf
  v=$(sed -n "s/^$1=\([A-Za-z0-9]*\).*/\1/p" $k 2>/dev/null | tail -1)
  print -r -- ${v:-$2}
}

einmal() {
  local j=$(jetzt) ende frei m sa tag
  tag=$(date -r $j +%F); LOG=$N/$tag-sparmodus-luecke.log
  ende=$(luecke_ende $j)
  [[ -n $ende ]] || return 0                                   # keine Lücke: nichts (keine Zeile, der Takt ist 30 Min.)
  if [[ -e $N/tagesroutine.lock ]] && kill -0 $(<$N/tagesroutine.lock) 2>/dev/null; then slog "Tagesroutine läuft – sie ruft die Sparmodus-Arbeit selbst"; return 0; fi
  frei=$(mac_frei_bis $j $N) || { slog "gesperrt: $frei – nichts"; return 0 }
  if volldampf_aktiv >/dev/null 2>&1; then slog "Volldampf aktiv – nichts"; return 0; fi
  m=$(konf SPAR_ARBEIT aus)
  [[ $m == (an|trocken) ]] || { slog "Schalter SPAR_ARBEIT=$m – nichts"; return 0 }
  sa=${HALO_SL_SA:-$HIER/sparmodus-arbeit.zsh}; [[ -r $sa ]] || sa=$REPO/tests/sparmodus-arbeit.zsh
  slog "Testrechner frei, Lücke bis $(date -r $ende +%H:%M): Arbeit ohne Claude ($m)"
  SPAR_ARBEIT=$m SPAR_ARBEIT_MAC_STARTS_TAG=$(konf SPAR_ARBEIT_MAC_STARTS_TAG 6) LOG=$LOG HALO_NACHT_DIR=$N \
    zsh $sa $ende luecke $REPO >/dev/null 2>>$LOG || slog "Sparmodus-Arbeit: Exitcode $?"
  return 0
}

[[ -n $SCHLEIFE ]] || { einmal; exit 0 }
if [[ -z $HALO_SL_ABGEKOPPELT && -z $HALO_SL_EINMAL ]]; then
  # abkoppeln (fork, setsid): überlebt das Ende des aufrufenden Dienstes (Nachtlauf, Tagesroutine)
  HALO_SL_ABGEKOPPELT=1 python3 -I -c '
import os, sys
if os.fork(): sys.exit(0)
os.setsid()
n = os.open(os.devnull, os.O_RDWR)
for fd in (0, 1, 2): os.dup2(n, fd)
os.execvp("zsh", ["zsh"] + sys.argv[1:])' ${0:A} --schleife $REPO || print -u2 "Sparmodus-Lücke: Schleife nicht abgekoppelt (Hintergrundstart gescheitert)"
  exit 0
fi
LOCK=$N/sparmodus-luecke.lock
mkdir -p $N
if [[ -e $LOCK ]] && kill -0 $(<$LOCK) 2>/dev/null; then exit 0; fi
print $$ > $LOCK
trap 'rm -f $LOCK' EXIT
# Ende der Schleife: Ende der jetzigen oder der nächsten Lücke, höchstens 12 Stunden
J0=$(jetzt); SCHLUSS=$(luecke_ende $J0)
if [[ -z $SCHLUSS ]]; then
  for (( t = J0 + 900; t < J0 + 12 * 3600; t += 900 )); do SCHLUSS=$(luecke_ende $t); [[ -n $SCHLUSS ]] && break; done
fi
[[ -n $SCHLUSS ]] || exit 0
while (( $(jetzt) < SCHLUSS )); do
  einmal
  [[ -n $HALO_SL_EINMAL ]] && break   # Probe: nur ein Durchgang
  sleep ${HALO_SL_TAKT:-900}
done
exit 0
