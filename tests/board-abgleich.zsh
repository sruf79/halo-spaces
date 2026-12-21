#!/bin/zsh
# Board-/Vorrang-Abgleich (Maintainer 10.12.2026: „einen automatismus, damit beides täglich up to date gehalten wird“).
# Nur lesend am Board: das Skript setzt NIE einen Status und sendet nichts; es schreibt nur Dateien in ~/halo-nacht und
# gibt Zeilen für die Aufrufseite aus (tests/morgenbrief.sh meldet sie an den director und hängt die Protokollzeile an).
#
#   tests/board-abgleich.zsh              Abgleich (b) Vorrang-Liste, (c) Protokollzeile
#   tests/board-abgleich.zsh --zugestellt ohne Wirkung (früher für die Done-Kandidaten; Aufrufer in alten Kopien)
#
# Ausgabe: Zeilen „MELDUNG director: …“ (nur Neues) und als letzte Zeile „PROTOKOLL: …“. Exitcode 0; 2 = Board nicht lesbar
# (dann nichts geändert, Protokollzeile sagt es).
#
# (a) Done-Kandidaten entfallen (Maintainer 20.12.2026: „Ja ich bin mit m1, m2 und m3 einverstanden“, M2; Fable-Plan
#     „Fertige Einträge, die offen bleiben“ Teil 4b): fertige Einträge schließt allein tests/board-nach-release.zsh.
# (b) Vorrang-Liste ~/halo-nacht/vorrang.txt (HALO_VORRANG): Zeilen „PVTI_… Titel“, deren Eintrag Done (oder archiviert) ist,
#     wandern mit Datum nach vorrang-erledigt.txt (anhängen, dann atomar aus vorrang.txt entfernen, Änderungszeit bleibt,
#     Sicherungskopie vorrang.txt.sicherung). Ohne Board-Eintrag der Liste (leer) oder bei Datei älter als 3 Tage:
#     Meldung „Vorrang-Liste neu sortieren“. Zeilen mit „#“, „spar:“ und fremde Kennungen bleiben unberührt.
# Board-Zugriff nur lesend (Whitelist liste, archiv-zeige): HALO_BOARD_DATEN (Datei „ID<TAB>Status“, auch Done-Zeilen) oder
# HALO_BOARD_CMD (Befehl statt „zsh ~/.config/halo-spaces/board.sh“), sonst das echte board.sh.
# Zum Proben: HALO_BA_NACHT, HALO_BA_REPO, HALO_BA_HEUTE, HALO_VORRANG.
emulate -L zsh
setopt pipe_fail extended_glob
zmodload zsh/stat 2>/dev/null

NACHT=${HALO_BA_NACHT:-${HALO_NACHT_DIR:-$HOME/halo-nacht}}
REPO=${HALO_BA_REPO:-${0:A:h:h}}
HEUTE=${HALO_BA_HEUTE:-$(date +%F)}
VORRANG=${HALO_VORRANG:-$NACHT/vorrang.txt}
ERLEDIGT=${HALO_BA_ERLEDIGT:-$NACHT/vorrang-erledigt.txt}

# Vorrang-Zeilen entfernen (gemeinsam für (b) und die Sparlauf-Ergänzung): Sicherung, an vorrang-erledigt.txt anhängen
# (<Datum><TAB><Zeile>[<TAB><Vermerk>]), dann atomar aus vorrang.txt; Änderungszeit bleibt (sie zeigt, wann der director sortierte)
vorrang_entfernen() {   # <Vermerk oder leer> <Zeile> [<Zeile> …]
  local vm=$1 z e; shift
  (( $# )) || return 0
  cp -p $VORRANG $VORRANG.sicherung
  for z in "$@"; do
    e="$HEUTE"$'\t'"$z"${vm:+$'\t'"$vm"}
    grep -qxF -- $e $ERLEDIGT 2>/dev/null || print -r -- $e >> $ERLEDIGT
  done
  local -a bleibt; local x
  while IFS= read -r x || [[ -n $x ]]; do (( ${@[(Ie)$x]} )) || bleibt+=("$x"); done < $VORRANG
  print -r -- ${(F)bleibt} > $VORRANG.neu && touch -r $VORRANG $VORRANG.neu && mv $VORRANG.neu $VORRANG
}

# --- früher: Done-Kandidaten als gemeldet markieren (entfallen, M2); alte Aufrufer bekommen Exitcode 0 ---
[[ $1 == --zugestellt ]] && exit 0

# --- Sparlauf-Ergänzung (Termin 10.12.2026 Punkt 3, director/Maintainer: „IN tests/board-abgleich.zsh, gleicher Lauf“; Fable-Bericht
# 2026-12-10 g4) ---
#   board-abgleich.zsh spar <Kennung> <erledigt|wartet|teilweise|offen> <Beleg …>
# Die Sparmodus-Runde der Tagesroutine hat einen Eintrag der Vorrang-Liste geprüft (Ergebniszeile „vorrang <Kennung> <Befund>
# <Beleg>“, tests/tagesroutine.sh ruft dies auf). erledigt (Fix auf main, Prüfung grün; Beleg muss einen Commit auf main nennen)
# oder wartet (z. B. auf Melder oder Maintainer; Beleg = Grund): Zeile aus vorrang.txt (nach vorrang-erledigt.txt mit Vermerk)
# und eine Zeile für den Morgenbrief. teilweise: Zeile bleibt, Morgenbrief-Zeile „Vorrang-Zeile neu fassen“ (Fable: O2ZFA).
# offen oder erledigt ohne Commit auf main: Zeile bleibt (bei erledigt mit Morgenbrief-Zeile, warum). Das Board fasst dies nie an.
# Morgenbrief-Zeilen: ~/halo-nacht/vorrang-befunde.txt (HALO_BA_BEFUNDE): <Datum><TAB><id><TAB><Befund><TAB><Beleg><TAB>
# Zeile entfernt|Zeile bleibt<TAB>neu|gemeldet; „--befunde-gemeldet“ (Morgenbrief, nach dem Bericht) macht „neu“ zu „gemeldet“.
BEFUNDE=${HALO_BA_BEFUNDE:-$NACHT/vorrang-befunde.txt}
if [[ $1 == --befunde-gemeldet ]]; then
  [[ -r $BEFUNDE ]] || exit 0
  awk -F'\t' -v OFS='\t' '$6 == "neu" {$6 = "gemeldet"} {print}' $BEFUNDE > $BEFUNDE.neu && mv $BEFUNDE.neu $BEFUNDE
  exit 0
fi
if [[ $1 == spar ]]; then
  kenn=$2 befund=$3; shift 3 2>/dev/null; beleg="${${*//$'\t'/ }:-}"
  [[ -n $kenn && $befund == (erledigt|wartet|teilweise|offen) ]] \
    || { print -u2 "Aufruf: ${0:t} spar <Kennung> <erledigt|wartet|teilweise|offen> <Beleg …>"; exit 2 }
  [[ $befund == offen ]] && { print "PROTOKOLL: Vorrang-Befund $kenn: offen, Zeile bleibt"; exit 0 }
  treffer=()
  [[ -r $VORRANG ]] && while IFS= read -r z || [[ -n $z ]]; do
    [[ $z == PVTI_* ]] || continue
    i=${z%%[[:space:]]*}
    [[ $i == $kenn || ( ${#kenn} -ge 5 && $i == *$kenn ) ]] && treffer+=("$z")
  done < $VORRANG
  if (( $#treffer != 1 )); then print "PROTOKOLL: Vorrang-Befund $kenn ($befund): ${#treffer} passende Zeilen in vorrang.txt, nichts geändert"; exit 0; fi
  z=$treffer[1] id=${treffer[1]%%[[:space:]]*}
  raus=0 grund=
  case $befund in
    (erledigt)
      MAIN=main; git -C $REPO rev-parse -q --verify origin/main >/dev/null 2>&1 && MAIN=origin/main
      ok=0
      for h in ${(M)${=beleg//[^0-9a-f]/ }:#[0-9a-f](#c7,40)}; do
        git -C $REPO rev-parse -q --verify "$h^{commit}" >/dev/null 2>&1 && git -C $REPO merge-base --is-ancestor $h $MAIN 2>/dev/null && { ok=1; break }
      done
      if (( ok )); then raus=1; else grund="Beleg nennt keinen Commit auf main"; fi ;;
    (wartet) [[ -n ${beleg//[[:space:]]/} ]] && raus=1 || grund="ohne Grund" ;;
    (teilweise) grund="Vorrang-Zeile neu fassen (nennt Erledigtes)" ;;
  esac
  (( raus )) && vorrang_entfernen "spar $befund: $beleg" "$z"
  st="Zeile bleibt"; (( raus )) && st="Zeile entfernt"
  mkdir -p ${BEFUNDE:h} && print -r -- "$HEUTE"$'\t'"$id"$'\t'"$befund"$'\t'"${beleg:--}${grund:+ ($grund)}"$'\t'"$st"$'\t'"neu" >> $BEFUNDE
  print "PROTOKOLL: Vorrang-Befund $id: $befund, $st${grund:+ ($grund)}"
  exit 0
fi

# --- Board lesen (nur lesend) ---
typeset -A STATUS ARCHIV
board() {   # Whitelist: nie etwas anderes als lesen
  case $1 in liste|zeige|archiv-zeige|suche) ;; *) print -u2 "Board-Abgleich: Aufruf $1 nicht erlaubt"; return 99 ;; esac
  ${=HALO_BOARD_CMD:-zsh $HOME/.config/halo-spaces/board.sh} "$@"
}
LESBAR=1
if [[ -n $HALO_BOARD_DATEN ]]; then
  if [[ -r $HALO_BOARD_DATEN ]]; then
    while IFS=$'\t' read -r id st _; do [[ $id == PVTI_* ]] && STATUS[$id]=$st; done < $HALO_BOARD_DATEN
  fi
  (( $#STATUS )) || LESBAR=0
else
  out=$(board liste 2>/dev/null) || LESBAR=0
  if (( LESBAR )); then
    while IFS= read -r z; do
      [[ $z =~ '^(PVTI_[A-Za-z0-9_-]+)  [^ ]+  (Todo|In Progress|Wartet auf Prüfung|Wartet auf OK|Pausiert|Fehlgeschlagen|Done|-)  ' ]] && STATUS[$match[1]]=$match[2]
    done <<< $out
    (( $#STATUS )) || LESBAR=0
  fi
fi
if (( ! LESBAR )); then
  print "PROTOKOLL: Board-Abgleich $HEUTE: Board nicht lesbar, nichts geändert"
  exit 2
fi
status_von() {   # <id> → Status; nicht in der Liste: Done/archiviert über archiv-zeige, sonst „unbekannt“
  [[ -n $STATUS[$1] ]] && { print -r -- $STATUS[$1]; return }
  [[ -n $HALO_BOARD_DATEN ]] && { print unbekannt; return }
  local o; o=$(board archiv-zeige $1 2>/dev/null | head -1) || { print unbekannt; return }
  if [[ $o == *"  archiviert  "* ]]; then print Done
  elif [[ $o =~ '  aktiv  (.*)$' ]]; then print -r -- $match[1]
  else print unbekannt; fi
}

meld=()
# --- (b) Vorrang-Liste ---
verschoben=0; sortieren=
if [[ -r $VORRANG ]]; then
  alt=$(( $(zstat +mtime $VORRANG 2>/dev/null || date +%s) ))
  jetzt=${HALO_BA_JETZT:-$(date +%s)}
  behalten=(); weg=()
  while IFS= read -r z || [[ -n $z ]]; do
    if [[ $z == PVTI_* ]] && [[ $(status_von ${z%%[[:space:]]*}) == Done ]]; then weg+=$z; else behalten+=$z; fi
  done < $VORRANG
  if (( $#weg )); then
    vorrang_entfernen "" "${weg[@]}"
    verschoben=$#weg
  fi
  rest=$(grep -v -e '^[[:space:]]*#' -e '^[[:space:]]*$' -e '^[[:space:]]*spar:' $VORRANG | wc -l | tr -d ' ')
  if (( rest == 0 )); then sortieren="leer"
  elif (( jetzt - alt > 3*86400 )); then sortieren="älter als 3 Tage"; fi
else
  sortieren="Datei fehlt"
fi
[[ -n $sortieren ]] && meld+=("MELDUNG director: Vorrang-Liste neu sortieren ($sortieren)")

(( $#meld )) && print -r -- ${(F)meld}
print "PROTOKOLL: Board-Abgleich $HEUTE: $verschoben Vorrang-Zeile(n) nach vorrang-erledigt verschoben${sortieren:+, Vorrang-Liste neu sortieren ($sortieren)}"
exit 0
