#!/bin/zsh
# Stillstands-Wächter (Maintainer 13.12.2026 „ja“ über director): läuft ohne Claude alle 15 Minuten (Vorlage
# tests/at.halo-spaces.stillstand-waechter.plist, nicht geladen) und meldet Bauten, die stehen.
# Nur lesen und melden: kein Push, kein Löschen, nichts am Repo (einziger Zugriff: git/gh lesend).
# Was ein „Bau“ ist (Schlüssel = Zweig, sonst Board-ID):
#   - Zeilen aus ~/halo-nacht/in-arbeit.tsv (tests/board.sh status <id> arbeit: Epoche, ID, Titel, PID-Kette, Zweig,
#     Ordner), jünger als 24 h und mit mindestens einem lebenden Prozess der Kette (ohne die erste PID = board.sh selbst);
#   - Zeilen aus ~/halo-nacht/bauten.txt (HALO_ST_BAUTEN, Tab: Zweig, Start-Epoche, Notiz) für Aufträge ohne Board-Eintrag
#     (der director trägt sie von Hand ein und streicht sie wieder; älter als 24 h zählen nicht).
# Fortschritt = das Späteste aus: Start des Baus; letzter Commit auf origin/<Zweig> oder dem lokalen Zweig; Änderungszeit
# der Logdatei ~/halo-nacht/bau/<Zweig mit - statt />.log (falls vorhanden); laufender oder wartender CI-Lauf für den
# Zweig (gh run list; dann gilt „jetzt“). Die Agentenliste von Claude ist ohne Claude nicht lesbar und bleibt weg.
# Schwellen: 45 Minuten ohne Fortschritt → INFO an neon „Bau <Schlüssel> steht seit <Minuten> Minuten“; 90 Minuten →
# zusätzlich an director. Je Bau und Stufe nur EINE Meldung, bis es wieder Fortschritt gibt (Zustandsdatei
# ~/halo-nacht/stillstand-waechter.zustand: Schlüssel, letzter Fortschritt, Stufe 1 gemeldet, Stufe 2 gemeldet). Eine nicht
# zugestellte Meldung gilt nicht als gesendet und wird beim nächsten Lauf wiederholt. Schweigt 23:30–01:15 Wiener Zeit
# (keine Meldung, die Marke wird trotzdem geschrieben; danach wird Stehengebliebenes gemeldet).
# Selbstüberwachung: ~/halo-nacht/stillstand-waechter.lauf trägt die Epoche des letzten Laufs; der Morgenbrief meldet
# einen Lauf, der älter als 45 Minuten ist (erst ab dem ersten Lauf).
# Meldeweg: an_neon() aus tests/lauf-hilfen.zsh (HALO_NEON_SITZUNG je Ziel); HALO_PUSH_TROCKEN=1 sendet nichts.
# Proben (Umgebung): HALO_ST_JETZT=<Epoche>, HALO_NACHT_DIR, HALO_IN_ARBEIT, HALO_ST_BAUTEN, HALO_ST_REPO (Standard
# ~/halo-spaces), HALO_ST_LAUF_REPO (Klon der Schleife, Standard ~/halo-lauf/repo), HALO_ST_GH (Standard gh), HALO_ST_MELDEN (Befehl „<Ziel> <Text>“ statt an_neon, Rückgabe 0 = zugestellt).
emulate -L zsh
export TZ=Europe/Vienna LC_ALL=en_US.UTF-8
zmodload zsh/datetime
zmodload zsh/stat
path=(/opt/homebrew/bin /usr/local/bin $path)

NACHT=${HALO_NACHT_DIR:-$HOME/halo-nacht}
REPO=${HALO_ST_REPO:-$HOME/halo-spaces}
LREPO=${HALO_ST_LAUF_REPO:-$HOME/halo-lauf/repo}   # Gruppen-Zweige der Schleife liegen dort, nicht in ~/halo-spaces (Fable F3 a)
GH=${HALO_ST_GH:-gh}
GHREPO=${HALO_ST_GHREPO:-sruf79/halo-spaces}
IN_ARBEIT=${HALO_IN_ARBEIT:-$NACHT/in-arbeit.tsv}
BAUTEN=${HALO_ST_BAUTEN:-$NACHT/bauten.txt}
ZUSTAND=$NACHT/stillstand-waechter.zustand
MARKE=$NACHT/stillstand-waechter.lauf
LOG=$NACHT/stillstand-waechter.log
JETZT=${HALO_ST_JETZT:-$EPOCHSECONDS}
GRENZE_NEON=$(( 45 * 60 )) GRENZE_DIRECTOR=$(( 90 * 60 ))
mkdir -p $NACHT || { print -u2 "FEHLER: Ordner nicht anlegbar"; exit 1 }

if [[ -z $HALO_ST_MELDEN ]]; then source ${0:A:h}/lauf-hilfen.zsh; fi
melden() {   # <Ziel> <Text>: 0 = zugestellt
  if [[ -n $HALO_ST_MELDEN ]]; then ${=HALO_ST_MELDEN} "$1" "$2"; return; fi
  HALO_NEON_SITZUNG=$1 an_neon "$2" stillstand-waechter
}

print -r -- $JETZT > $MARKE   # Selbstüberwachung: der Lauf lebt (auch im Schweigefenster)

strftime -s HM '%H%M' $JETZT
HM=$(( 10#$HM ))
STILL=; (( HM >= 2330 || HM < 115 )) && STILL=1

typeset -A B_START B_TITEL B_ZWEIG
typeset -a SCHLUESSEL
bau() {   # <Schlüssel> <Start> <Titel> <Zweig>
  [[ -n ${B_START[$1]} ]] && return
  SCHLUESSEL+=($1); B_START[$1]=$2; B_TITEL[$1]=$3; B_ZWEIG[$1]=$4
}
lebt() {   # <Kette mit Komma>: lebt ein Prozess außer dem ersten?
  local p; local -a k=(${(s:,:)1})
  shift k
  for p in $k; do kill -0 $p 2>/dev/null && return 0; done
  return 1
}
if [[ -r $IN_ARBEIT ]]; then
  while IFS=$'\t' read -r ep id titel kette zw ord; do
    [[ $ep == <-> ]] && (( JETZT - ep <= 86400 )) || continue
    lebt "$kette" || continue
    z=$zw; [[ $z == - || $z == main || $z == HEAD ]] && z=
    bau "${z:-$id}" $ep "$titel" "$z"
  done < $IN_ARBEIT
fi
if [[ -r $BAUTEN ]]; then
  while IFS=$'\t' read -r zw ep notiz; do
    [[ -z $zw || $zw == \#* || $ep != <-> ]] && continue
    (( JETZT - ep <= 86400 )) || continue
    bau $zw $ep "${notiz:-$zw}" $zw
  done < $BAUTEN
fi
# 24-Stunden-Schleife (tests/lauf.sh, Bauplan 20.12.2026 Abschnitt 3 „Stillstand“): ein Bau „Schleife“, solange
# ~/halo-nacht/schleife.lock lebt (PID und Startzeit). Fortschritt = Zeit der letzten Puls-Zeile (~/halo-nacht/lauf.puls,
# Tab: ISO-Zeit, Schritt, „wartet bis“ HH:MM oder -, PID der Claude-Runde oder -, Text); ein „wartet bis“ in der Zukunft
# und eine lebende Claude-Runde jünger als SCHLEIFE_RUNDE_MAX Minuten (Standard 135, über RUNDE_MAX hinaus beendet die
# Wache sie) zählen als Fortschritt „jetzt“, solange auch für die Zweige pruef/gruppe-* (Bau-Runde ohne Commit). Ruhezeit
# der Schleife (Puls „ende“) meldet nichts; fehlt die Schleife von 06:30 bis 23:00 (kein lebendes schleife.lock), ist das
# ein Bau „Schleife-fehlt“ ab der letzten Puls-Zeile, frühestens 06:30 (Fable-Prüfung 22.12.2026 F3 c).
PULS=${HALO_ST_PULS:-$NACHT/lauf.puls} SLOCK=${HALO_ST_SCHLEIFE_LOCK:-$NACHT/schleife.lock}
S_FORT= S_RUNDE= S_LEBT=
if [[ -r $SLOCK && -r $PULS ]]; then
  read -r sp ss < $SLOCK
  if [[ $sp == <-> ]] && kill -0 $sp 2>/dev/null && [[ -z $ss || ${(j: :)${=$(ps -o lstart= -p $sp 2>/dev/null)}} == "${(j: :)${=ss}}" ]]; then   # Leerzeichen vereinheitlicht (Tag einstellig, angehängte Leerzeichen)
    S_LEBT=1
    IFS=$'\t' read -r pz pschritt pwb ppid ptext <<< "$(tail -1 $PULS)"
    pe=$(date -j -f '%Y-%m-%dT%H:%M:%S%z' "$pz" +%s 2>/dev/null)
    if [[ $pe == <-> && $pschritt != ende ]]; then
      S_FORT=$pe
      if [[ $pwb == [0-2][0-9]:[0-5][0-9] ]]; then   # „wartet bis“ HH:MM, am Tag der Puls-Zeile oder am nächsten
        we=$(date -j -r $pe -v${pwb%%:*}H -v${pwb##*:}M -v0S +%s 2>/dev/null)
        [[ $we == <-> ]] && { (( we < pe )) && (( we += 86400 )); (( we > JETZT )) && S_FORT=$JETZT }
      fi
      [[ $ppid == <-> ]] && kill -0 $ppid 2>/dev/null && (( JETZT - pe < ${SCHLEIFE_RUNDE_MAX:-135} * 60 )) && S_FORT=$JETZT S_RUNDE=1
      bau Schleife $pe "24-Stunden-Schleife, Schritt $pschritt" ""
    fi
  fi
fi
if [[ -z $S_LEBT && -r $PULS ]] && (( HM >= 630 && HM < 2300 )); then
  pz=$(tail -1 $PULS | cut -f1); pe=$(date -j -f '%Y-%m-%dT%H:%M:%S%z' "$pz" +%s 2>/dev/null)
  ab=$(date -j -r $JETZT -v6H -v30M -v0S +%s)
  [[ $pe == <-> ]] && (( pe > ab )) && ab=$pe
  bau Schleife-fehlt $ab "24-Stunden-Schleife läuft nicht (kein lebendes schleife.lock)" ""
fi

fortschritt() {   # <Schlüssel> → Epoche des letzten Fortschritts
  local z=${B_ZWEIG[$1]} f=${B_START[$1]} t n r ref lg
  [[ $1 == Schleife && -n $S_FORT ]] && { print -r -- $S_FORT; return }
  if [[ -n $z ]]; then
    for r in $REPO $LREPO; do
      for ref in refs/remotes/origin/$z refs/heads/$z; do
        t=$(git -C $r log -1 --format=%ct $ref -- 2>/dev/null)
        [[ $t == <-> ]] && (( t > f )) && f=$t
      done
    done
    [[ $z == pruef/gruppe-* && -n $S_RUNDE ]] && f=$JETZT   # Bau-Runde der Schleife läuft (Puls mit lebender Claude-Runde)
    lg=$NACHT/bau/${z//\//-}.log
    if [[ -e $lg ]]; then
      t=$(zstat +mtime $lg 2>/dev/null)
      [[ $t == <-> ]] && (( t > f )) && f=$t
    fi
    n=$(${=GH} run list -R $GHREPO --branch $z --limit 10 --json status \
        --jq '[.[]|select(.status=="in_progress" or .status=="queued" or .status=="waiting" or .status=="pending")]|length' 2>/dev/null)
    [[ $n == <-> ]] && (( n > 0 )) && f=$JETZT
  fi
  print -r -- $f
}

typeset -A Z_FORT Z_S1 Z_S2
if [[ -r $ZUSTAND ]]; then
  while IFS=$'\t' read -r k f s1 s2; do
    [[ -n $k ]] && { Z_FORT[$k]=$f; Z_S1[$k]=${s1:-0}; Z_S2[$k]=${s2:-0} }
  done < $ZUSTAND
fi

typeset -a NEU
for k in $SCHLUESSEL; do
  f=$(fortschritt $k)
  s1=${Z_S1[$k]:-0} s2=${Z_S2[$k]:-0}
  if [[ -n ${Z_FORT[$k]} ]] && (( f > Z_FORT[$k] )); then s1=0 s2=0; fi   # neuer Fortschritt: wieder scharf
  (( ${Z_FORT[$k]:-0} > f )) && f=${Z_FORT[$k]}
  min=$(( (JETZT - f) / 60 ))
  if [[ -z $STILL ]]; then
    strftime -s hm '%H:%M' $f
    txt="INFO Stillstands-Wächter: Bau $k steht seit $min Minuten (letzter Fortschritt $hm, ${B_TITEL[$k][1,80]})"
    if (( JETZT - f >= GRENZE_NEON )) && [[ $s1 != 1 ]]; then
      if melden neon "$txt"; then s1=1; else print -r -- "$(date '+%F %T') MELDUNG NEON FEHLGESCHLAGEN $k" >> $LOG; fi
    fi
    if (( JETZT - f >= GRENZE_DIRECTOR )) && [[ $s2 != 1 ]]; then
      if melden director "$txt"; then s2=1; else print -r -- "$(date '+%F %T') MELDUNG DIRECTOR FEHLGESCHLAGEN $k" >> $LOG; fi
    fi
  fi
  NEU+=("$k"$'\t'"$f"$'\t'"$s1"$'\t'"$s2")
done
if (( $#NEU )); then print -rl -- $NEU > $ZUSTAND.neu; else : > $ZUSTAND.neu; fi
mv $ZUSTAND.neu $ZUSTAND
print "Stillstands-Wächter: $#SCHLUESSEL Bauten geprüft${STILL:+ (Schweigefenster)}"
