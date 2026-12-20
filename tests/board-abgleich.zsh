#!/bin/zsh
# Board-/Vorrang-Abgleich (Maintainer 10.12.2026: „einen automatismus, damit beides täglich up to date gehalten wird“).
# Nur lesend am Board: das Skript setzt NIE einen Status und sendet nichts; es schreibt nur Dateien in ~/halo-nacht und
# gibt Zeilen für die Aufrufseite aus (tests/morgenbrief.sh meldet sie an den director und hängt die Protokollzeile an).
#
#   tests/board-abgleich.zsh              Abgleich (a) Done-Kandidaten, (b) Vorrang-Liste, (c) Protokollzeile
#   tests/board-abgleich.zsh --zugestellt die Aufrufseite hat die Meldung zugestellt: „neu“ wird „gemeldet“
#
# Ausgabe: Zeilen „MELDUNG director: …“ (nur Neues) und als letzte Zeile „PROTOKOLL: …“. Exitcode 0; 2 = Board nicht lesbar
# (dann nichts geändert, Protokollzeile sagt es).
#
# (a) Done-Kandidaten: Eintrag nicht Done UND (ein Commit auf main der letzten HALO_BA_TAGE Tage nennt seine Kennung
#     („Board <Kurz-ID>“, „(Board XXXXX)“ oder die volle PVTI_-Kennung; Kurz-ID = letzte 5 Zeichen, nur eindeutig; Kennungen
#     in „pruef/rot-PVTI_…“ zählen nicht) ODER ein Nachtlauf-/Tagesroutine-Bericht führt ihn als „- <Kurz-ID>: … erledigt <Hash>“).
#     Teilerledigung (teilweise, Rest:, Teil-Fix, zurückgenommen, vorerst, nicht erledigt, noch nicht) ist nie Kandidat, nur
#     eine Zeile „# Notiz“ in der Datei. Datei ~/halo-nacht/board-abgleich-done.txt (HALO_BA_DONE), je Zeile
#     ID<TAB>Commit<TAB>Quelle<TAB>Markierung<TAB>neu|gemeldet<TAB>Status. Markierung „Setzen erlaubt“ nur, wenn die
#     Schalterdatei ~/halo-nacht/board-abgleich-done.scharf existiert (fehlt = aus, nur gelesen, scharf erst Mo 14.12.2026
#     10:00), sonst „wartet auf Ja des directors“. Auch „Setzen erlaubt“ setzt das Skript nie selbst; Setzen macht neon-board.
# (b) Vorrang-Liste ~/halo-nacht/vorrang.txt (HALO_VORRANG): Zeilen „PVTI_… Titel“, deren Eintrag Done (oder archiviert) ist,
#     wandern mit Datum nach vorrang-erledigt.txt (anhängen, dann atomar aus vorrang.txt entfernen, Änderungszeit bleibt,
#     Sicherungskopie vorrang.txt.sicherung). Ohne Board-Eintrag der Liste (leer) oder bei Datei älter als 3 Tage:
#     Meldung „Vorrang-Liste neu sortieren“. Zeilen mit „#“, „spar:“ und fremde Kennungen bleiben unberührt.
# Board-Zugriff nur lesend (Whitelist liste, archiv-zeige): HALO_BOARD_DATEN (Datei „ID<TAB>Status“, auch Done-Zeilen) oder
# HALO_BOARD_CMD (Befehl statt „zsh ~/.config/halo-spaces/board.sh“), sonst das echte board.sh.
# Zum Proben: HALO_BA_NACHT, HALO_BA_REPO, HALO_BA_BERICHTE, HALO_BA_HEUTE, HALO_BA_TAGE, HALO_BA_DONE, HALO_VORRANG.
emulate -L zsh
setopt pipe_fail extended_glob
zmodload zsh/stat 2>/dev/null

NACHT=${HALO_BA_NACHT:-${HALO_NACHT_DIR:-$HOME/halo-nacht}}
REPO=${HALO_BA_REPO:-${0:A:h:h}}
BERICHTE=${HALO_BA_BERICHTE:-$HOME/halo-berichte}
HEUTE=${HALO_BA_HEUTE:-$(date +%F)}
TAGE=${HALO_BA_TAGE:-14}
DONE=${HALO_BA_DONE:-$NACHT/board-abgleich-done.txt}
SCHARF=${HALO_BA_SCHARF:-$NACHT/board-abgleich-done.scharf}
VORRANG=${HALO_VORRANG:-$NACHT/vorrang.txt}
ERLEDIGT=${HALO_BA_ERLEDIGT:-$NACHT/vorrang-erledigt.txt}
TEIL='teilweise|Rest:|Teil-Fix|zurückgenommen|vorerst|nicht erledigt|noch nicht'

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

# --- nach Übergabe der Meldung: „neu“ wird „gemeldet“ ---
if [[ $1 == --zugestellt ]]; then
  [[ -r $DONE ]] || exit 0
  awk -F'\t' -v OFS='\t' '/^#/ {print; next} $5 == "neu" {$5 = "gemeldet"} {print}' $DONE > $DONE.neu && mv $DONE.neu $DONE
  exit 0
fi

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

# --- (a) Done-Kandidaten ---
typeset -A KAND NOTIZ   # id → "Commit<TAB>Quelle"
typeset -A TEILID
alte=(); [[ -r $DONE ]] && alte=("${(@f)$(grep -v '^#' $DONE)}")
typeset -A GEMELDET
for z in $alte; do f=("${(@ps:\t:)z}"); [[ $f[5] == gemeldet ]] && GEMELDET[$f[1]]=1; done

zuordnen() {   # <Kennung-Text> → vollständige id (genau ein Treffer unter den nicht erledigten Einträgen), sonst leer
  local tok=$1 id treffer=() st
  for id st in ${(kv)STATUS}; do
    [[ $st == Done ]] && continue
    [[ $id == $tok || ( ${#tok} -ge 5 && $id == *$tok ) ]] && treffer+=$id
  done
  (( $#treffer == 1 )) && print -r -- $treffer[1]
}
merke() {   # <id> <Commit> <Quelle> <teil 0|1>
  if (( $4 )); then TEILID[$1]=1; NOTIZ[$1]="$2${3:+ $3}"; return; fi
  [[ -z $KAND[$1] ]] && KAND[$1]="$2"$'\t'"$3"
}
if git -C $REPO rev-parse --verify -q main >/dev/null 2>&1; then
  commits=$(git -C $REPO log main --since="$TAGE days ago" --format='%h%x1f%B%x1e' 2>/dev/null)
  for c in ${(0)${commits//$'\x1e'/$'\0'}}; do
    c=${c##[[:space:]]#}; h=${c%%$'\x1f'*}; txt=${c#*$'\x1f'}
    [[ -n $h && -n $txt ]] || continue
    txt=${txt//pruef\/rot-PVTI_[A-Za-z0-9_-]##/}
    teil=0; [[ $txt =~ "($TEIL)" || ${txt:l} == *teilweise* ]] && teil=1
    toks=(); t=$txt
    while [[ $t =~ 'Board[ :#]+([A-Za-z0-9_-]{5,})' ]]; do toks+=$match[1]; t=${t#*$MATCH}; done
    t=$txt
    while [[ $t =~ '(PVTI_[A-Za-z0-9_-]+)' ]]; do toks+=$match[1]; t=${t#*$MATCH}; done
    for tok in $toks; do
      id=$(zuordnen $tok); [[ -n $id ]] && merke $id $h "Commit auf main" $teil
    done
  done
fi
if [[ -d $BERICHTE ]]; then
  grenze=$(python3 -I -c 'import sys, datetime as d; print(d.date.fromisoformat(sys.argv[1]) - d.timedelta(days=int(sys.argv[2])))' $HEUTE $TAGE 2>/dev/null)
  for f in $BERICHTE/*-(nachtlauf|tagesroutine).md(N); do
    n=${f:t}; [[ ${n[1,10]} < $grenze ]] && continue
    while IFS= read -r z; do
      [[ $z =~ '^[[:space:]]*[-*][[:space:]]+([A-Za-z0-9_-]{5,}):.*erledigt[[:space:]]+([0-9a-f]{7,40})' ]] || continue
      tok=$match[1]; hash=$match[2]
      id=$(zuordnen $tok); [[ -n $id ]] || continue
      teil=0; [[ $z =~ "($TEIL)" ]] && teil=1
      merke $id $hash "Bericht $n" $teil
    done < $f
  done
fi

mark="wartet auf Ja des directors"; [[ -e $SCHARF ]] && mark="Setzen erlaubt"
zeilen=(); nneu=0; meld=()
for id in ${(ko)KAND}; do
  [[ -n $TEILID[$id] ]] && continue
  c=${KAND[$id]%%$'\t'*}; q=${KAND[$id]#*$'\t'}
  stand=neu; [[ -n $GEMELDET[$id] ]] && stand=gemeldet
  zeilen+=("$id"$'\t'"$c"$'\t'"$q"$'\t'"$mark"$'\t'"$stand"$'\t'"$STATUS[$id]")
  [[ $stand == neu ]] && (( nneu++ ))
  [[ $stand == neu ]] && meld+=("MELDUNG director: Done-Kandidat: $id, $c, $q ($mark)")
done
for id in ${(ko)TEILID}; do zeilen+=("# Notiz: $id teilweise erledigt (${NOTIZ[$id]}), kein Done-Kandidat"); done
mkdir -p ${DONE:h} && {
  print -r -- "# Done-Kandidaten $HEUTE: ID, Commit, Quelle, Markierung, Stand, Status. Das Skript setzt nie einen Status; Setzen macht neon-board nach Ja des directors."
  (( $#zeilen )) && print -r -- ${(F)zeilen}
} > $DONE.neu && mv $DONE.neu $DONE
nkand=$(grep -vc '^#' $DONE)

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
print "PROTOKOLL: Board-Abgleich $HEUTE: $nkand Done-Kandidat(en) ($nneu neu), $verschoben Vorrang-Zeile(n) nach vorrang-erledigt verschoben${sortieren:+, Vorrang-Liste neu sortieren ($sortieren)}"
exit 0
