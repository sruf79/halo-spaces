#!/bin/zsh
# Aufräumen unbenötigter Reste (Maintainer 14.11.2026, Gespräch neon, Wortlaut in ENTSCHEIDUNGEN.md: „unbenötigte reste
# sollten immer am ende des nachtlaufs automatisch aufgeräumt werden ohne nachfrage wenn das risiko null ist“). Läuft am Ende
# des Nachtlaufs (tests/nachtlauf-auftrag.md Schritt 6a, Rückfall in tests/nachtlauf.sh, lauf.sh abschluss_nacht) und von
# Hand. Kopie in ~/.config/halo-spaces/ (SK_PAARE in tests/sk-paare.zsh).
# Umbau „fertige Arbeitskopien und Zweige verschwinden wirklich“ (Maintainer 27.12.2026 im Gespräch mit director; Frage: „Soll
# neon das Aufräum-Skript so umbauen, als Ausnahme von der Betriebs-Pause, damit es am Dienstag um 11:00 nach einer Probeliste
# zum ersten Mal löscht und danach täglich von selbst, samt der 7-Tage-Frist für Zweige ohne Kennung?“ Antwort: „sofort
# einbauen sobald der neue modus für die einträge fertig ist, nicht erst bis dienstag warten“). Ersetzt für diesen Weg „nein
# lieber 29.12“ (26.12.), für Arbeitskopien „7 Tage nach der Übernahme … nichts ohne Liste“ (docs/stellen/orga.md, 24.11.)
# und die 48-Stunden-Sätze (ENTSCHEIDUNGEN.md, 15.12.). Grundlage: ~/halo-director/2026-12-27-fable-grundursache-zweige.md.
#   aufraeumen.sh [--trocken] [--ohne-zweige] [--liste <Datei>] [<Repo-Ordner>]
#     --trocken: nur auflisten, nichts entfernen; --ohne-zweige: Zweige auslassen (kein Netz, kein Board);
#     --liste: jede Entscheidung als Zeile (Tabulator): Ort, Name, weg|frist|bleibt, Grund, anderer Zweig
# Entfernt wird NUR, wenn ALLE Bedingungen erfüllt sind; sonst bleibt der Rest stehen.
#   a) JEDE Arbeitskopie des Repos (git worktree list) außer der Bleibeliste: Hauptkopie, ~/halo-tagesroutine,
#      ~/halo-lauf/repo, ~/halo-release-* solange release.sh/publish.sh/release-unter-tage.sh läuft. Bedingungen: nichts
#      Ungespeichertes und nichts Unversioniertes; ignorierte Dateien nur erzeugte (dist/, extension/theme.css,
#      __pycache__/, node_modules/, *.xpi, *.pyc, tests/shots/, .DS_Store) oder repo.conf gleich der des Repos; nicht
#      gesperrt (git worktree lock); kein Prozess mit Arbeitsordner darin; keine Datei und kein Protokoll eines
#      Hilfsagenten jünger als 24 Stunden; die Arbeit ist sicher (Spitze Vorfahr von origin/main, alle Commits patch-gleich
#      dort, oder die Spitze steckt in einem anderen Zweig) oder ihr Zweig fällt unter die Frist (e). git worktree remove
#      ohne --force, danach git worktree prune. Der Zweig wird danach nach c) entschieden.
#   b) Sperrdateien ~/halo-nacht/*.lock: die Prozessnummer darin existiert nicht (ps) und die Datei ist älter als 1 Stunde;
#      unmittelbar vor dem Löschen wird der Inhalt erneut verglichen.
#   c) ALLE Zweige außer main, lokal und auf GitHub. „Sicher“ (dann gelöscht): Vorfahr von origin/main, ODER alle Commits
#      patch-gleich in origin/main (git rev-list --cherry-pick, ohne Merges), ODER die Spitze steckt in einem anderen Zweig
#      desselben Orts, der BLEIBT (nach jeder Löschung neu geprüft: zwei Zweige mit gleicher Spitze löschen sich nie
#      gegenseitig). Auf GitHub nur, wenn GitHub den Inhalt selbst noch hält (origin/main oder ein bleibender origin/…).
#      Nie, solange: offener Pull Request (gh nicht lesbar: kein Zweig gelöscht); in einer bleibenden Arbeitskopie
#      ausgecheckt; in den letzten 24 Stunden bewegt (Reflog, sonst Commit-Zeit der Spitze); in der Warteschlange der
#      Schleife (~/halo-nacht/lauf-gruppen-warten.tsv).
#   d) Nie gelöscht: Zweige auf …-zurueck und Zweige, deren Commit auf main zurückgenommen ist (Revert, auch als
#      patch-gleiche Kopie wie pruef/rot-…), solange ihr Board-Eintrag offen ist (Zeile „Board: PVTI_…“; ohne
#      zuzuordnenden Eintrag gilt die Frist e); Zweige, die eine offene Zeile von ~/halo-nacht/termine.txt nennt; Zweige,
#      deren Arbeit NICHT in main ist (weder Vorfahr noch patch-gleich, oder zurückgenommen) und die ein offener Board-Eintrag
#      irgendwo in Titel oder Text nennt, mit Namen oder mit einem Commit, der nicht auf main ist und im Zweig steckt (Satz 4,
#      ~/halo-director/2026-12-29-fable-sperrlogik.md); ist die Arbeit ganz in main, wird der Zweig trotz Nennung gelöscht.
#      Ein genannter Zweig fällt weder unter die Frist e) noch unter „Spitze steckt in anderem Zweig“; die Liste NIE unten (sicherung/entscheidungen-2412 bis zur Erledigung, Termin 28.12.
#      12:00; bau/h9kzs-20261120). Board nicht lesbar: in diesem Lauf kein Zweig gelöscht, eine Protokollzeile.
#   e) Frist (director 27.12.2026 abends ergänzt): für nicht Übernommenes ohne Board-Zeile (keiner der fehlenden Commits trägt
#      „Board: PVTI_…“), für nicht Übernommenes, dessen Board-Zeilen keinen einzigen OFFENEN Eintrag mehr nennen (ein Eintrag,
#      der weder offen noch im Archiv ~/halo-aufgaben/archiv.md steht, zählt als offen), und für Zurückgenommenes ohne
#      zuzuordnenden Board-Eintrag (auch als Vorfahr von main; Board nicht lesbar: bleibt): Spitze älter als 7 Tage, gezählt frühestens ab 28.12.2026 (erste Löschung also ab 4.1.2027) → Bündel ~/halo-sicherung/
#      zweige-frist-<Datum>[-<Ort>].bundle mit Spitzen-Liste (wie altzweige-2026-12-22), git bundle verify, erst dann
#      löschen; eine Zeile für den Morgenbrief in ~/halo-nacht/aufraeumen-frist.txt (Datum, Namen, Bündel). Nennt eine
#      Board-Zeile mindestens einen offenen Eintrag, bleibt der Zweig. Die Bündel bleiben mindestens 90 Tage (orga.md S2-3).
#   Dasselbe (a, c, d, e ohne GitHub) für den Klon der Schleife ~/halo-lauf/repo (HALO_AUFR_KLON, leer = aus).
#   Nichts anderes: keine Berichte, Bilder, Sitzungen, Sicherungen, kein dist/, nichts im Arbeitsbaum von main.
# Ausgabe: „Aufgeräumt: …“ und „Rest mit Risiko, nichts angefasst: …“ als Listen (Zweige mit eigenen Commits sind kein Rest);
# je Entfernung eine Zeile in $LOG (falls gesetzt). Exitcode 0, außer der Repo-Ordner fehlt (2).
# Zum Proben: HALO_NACHT_DIR, HALO_CLAUDE_PROJEKTE, HALO_AUFR_STUNDEN (Standard 24), HALO_AUFR_LOCK_MIN (60), HALO_AUFR_PRS
# (Datei mit Namen offener PR-Zweige statt gh), HALO_AUFR_BOARD (Datei im Format von board.sh export statt Board; fehlt sie:
# Board nicht lesbar), HALO_AUFR_KLON, HALO_AUFR_TAGESROUTINE, HALO_AUFR_SICHERUNG, HALO_AUFR_FRIST_AB (Unix-Sekunden),
# HALO_AUFR_FRIST_TAGE (7), HALO_AUFR_ARCHIV (Archivverzeichnis der Aufgabenliste), HALO_TERMINE, HALO_JETZT.
emulate -L zsh
setopt extendedglob nullglob
path=(~/.local/bin /opt/homebrew/bin /usr/local/bin $path)

TROCKEN= OHNE_ZWEIGE= LISTE=
while [[ $1 == --* ]]; do
  case $1 in
    --trocken) TROCKEN=1 ;;
    --ohne-zweige) OHNE_ZWEIGE=1 ;;
    --liste) LISTE=$2; shift ;;
    *) print -u2 "FEHLER: unbekannte Option $1"; exit 2 ;;
  esac
  shift
done
REPO=${1:-$HOME/halo-spaces}
REPO=${REPO:A}
if [[ ! -e $REPO/.git ]]; then
  print -u2 "FEHLER: kein Git-Repo unter „$REPO“"; exit 2
fi
NACHT=${HALO_NACHT_DIR:-$HOME/halo-nacht}
PROJEKTE=${HALO_CLAUDE_PROJEKTE:-$HOME/.claude/projects}
STUNDEN=${HALO_AUFR_STUNDEN:-24}
LOCK_MIN=${HALO_AUFR_LOCK_MIN:-60}
KLON=${HALO_AUFR_KLON-$HOME/halo-lauf/repo}
TAGESROUTINE=${HALO_AUFR_TAGESROUTINE:-$HOME/halo-tagesroutine}
SICHERUNG=${HALO_AUFR_SICHERUNG:-$HOME/halo-sicherung}
TERMINE=${HALO_TERMINE:-$NACHT/termine.txt}
FRIST_TAGE=${HALO_AUFR_FRIST_TAGE:-7}
FRIST_AB=${HALO_AUFR_FRIST_AB:-1798412400}   # 2026-12-28 00:00 Wiener Zeit: für den heutigen Bestand zählt die Frist ab da
JETZT=${HALO_JETZT:-$(date +%s)}
HEUTE=$(date -r $JETZT +%F)
# Nie löschen (Auftrag director 27.12.2026, Maintainer 27.12.): erst streichen, wenn erledigt
NIE=(sicherung/entscheidungen-2412 bau/h9kzs-20261120)

WEG=() REST=()
weg() {   # <Text> – entfernt (bzw. im Probelauf: würde entfernt)
  WEG+=("$1")
  [[ -z $TROCKEN && -n $LOG ]] && print -r -- "$(date '+%F %T') AUFRÄUMEN entfernt: $1" >> $LOG
  return 0
}
rest() { REST+=("$1") }
protokoll() { [[ -z $TROCKEN && -n $LOG ]] && print -r -- "$(date '+%F %T') AUFRÄUMEN: $1" >> $LOG; return 0 }
liste() { [[ -n $LISTE ]] && print -r -- "$1"$'\t'"$2"$'\t'"$3"$'\t'"$4"$'\t'"$5" >> $LISTE; return 0 }   # Ort Name Entscheid Grund anderer
kurz() { print -r -- ${1/#$HOME/~} }
lebt() { [[ $1 == <-> ]] && ps -p $1 >/dev/null 2>&1 }
[[ -n $LISTE ]] && : > $LISTE

# --- Board (nur lesend) und termine.txt: offene Einträge, genannte Zweige ---
BOARD_OK=0
typeset -A OFFEN_ID NENNT BNAME BHASH
if [[ -z $OHNE_ZWEIGE ]]; then
  if [[ -n ${HALO_AUFR_BOARD+x} ]]; then bj=$(cat -- $HALO_AUFR_BOARD 2>/dev/null)
  else bj=$(HALO_BOARD_NUR_LESEN=1 zsh ${0:A:h}/board.sh export 2>/dev/null)
  fi
  if print -r -- $bj | jq -e '.items | type == "array"' >/dev/null 2>&1; then
    BOARD_OK=1
    for i in ${(f)"$(print -r -- $bj | jq -r '.items[].id')"}; do OFFEN_ID[$i]=1; done
    # ganzer Titel und Text jedes offenen Eintrags (Satz 4, 29.12.2026): jedes Wort aus Zweignamen-Zeichen → BNAME
    # (Name → Kennung), jede Hex-Folge mit 7–40 Zeichen → BHASH (Hash → Kennung); ob ein Hash ein Commit ist, der nicht
    # auf main liegt, und in welchem Zweig er steckt, prüft repo_lauf je Repo
    typeset zl bid btx bt bp
    for zl in ${(f)"$(print -r -- $bj | jq -r '.items[] | "\(.id)\t\(((.title // "") + " " + (.body // "")) | gsub("[\n\r\t]"; " "))"')"}; do
      bid=${zl%%$'\t'*} btx=${zl#*$'\t'}
      for bt in ${=${btx//[^A-Za-z0-9._\/-]/ }}; do
        bt=${bt%%[.,;:-]##}
        [[ -n $bt ]] || continue
        BNAME[$bt]=${BNAME[$bt]:-$bid}
        [[ $bt == (origin|refs/heads|refs/remotes/origin)/?* ]] && { bp=${${${bt#refs/remotes/}#refs/heads/}#origin/}; BNAME[$bp]=${BNAME[$bp]:-$bid} }
        for bp in ${(s:.:)${bt//[\/-]/.}}; do [[ $bp == [0-9a-f](#c7,40) ]] && BHASH[$bp]=${BHASH[$bp]:-$bid}; done
      done
    done
  fi
  if [[ -r $TERMINE ]]; then
    for t in ${(f)"$(awk -F'\t' 'tolower($5) !~ /^(erledigt|entfällt|entfaellt)/' $TERMINE | grep -oE '[A-Za-z0-9._-]+(/[A-Za-z0-9._-]+)+' | sed 's/[.,;:-]*$//')"}; do
      NENNT[$t]=${NENNT[$t]:-termine.txt}
    done
  fi
fi
# Archiv der Aufgabenliste (board.sh: Datum | id | Typ | Titel | Hash): ein Eintrag, der weder offen noch im Archiv steht
# (nicht zu finden), zählt als offen (director 27.12.2026)
typeset -A ARCHIV_ID
ARCHIV_DATEI=${HALO_AUFR_ARCHIV:-${HALO_ARCHIV:-$HOME/halo-aufgaben/archiv.md}}
if [[ -r $ARCHIV_DATEI ]]; then
  for i in ${(f)"$(grep -oE 'PVTI_[A-Za-z0-9_-]+' $ARCHIV_DATEI)"}; do ARCHIV_ID[$i]=1; done
fi
eintrag_offen() { (( ${+OFFEN_ID[$1]} )) || (( ! ${+ARCHIV_ID[$1]} )) }
WARTEN=()
[[ -r $NACHT/lauf-gruppen-warten.tsv ]] && WARTEN=(${(f)"$(cut -f1 $NACHT/lauf-gruppen-warten.tsv)"})

# offene Pull Requests (nur GitHub-Zweige des Hauptrepos und gleichnamige lokale)
OFFEN= PRS_OK=1
if [[ -n $OHNE_ZWEIGE ]]; then :
elif [[ -n $HALO_AUFR_PRS ]]; then OFFEN=$(<$HALO_AUFR_PRS)
elif ! OFFEN=$(gh pr list -R sruf79/halo-spaces --state open -L 200 --json headRefName --jq '.[].headRefName' 2>/dev/null); then
  PRS_OK=0
fi
(( PRS_OK )) || rest "Zweige: offene Pull Requests nicht lesbar (gh), kein Zweig gelöscht"
if [[ -z $OHNE_ZWEIGE ]] && (( ! BOARD_OK )); then
  rest "Zweige: Board nicht lesbar, in diesem Lauf kein Zweig gelöscht"
  protokoll "Board nicht lesbar, in diesem Lauf keine Zweige gelöscht"
fi

# erzeugte, jederzeit ersetzbare Dateien (ignoriert); alles andere Ignorierte = Zweifel
ersetzbar() {
  [[ $1 == (dist/*|extension/theme.css|(*/|)__pycache__/*|(*/|)node_modules/*|*.xpi|*.pyc|tests/shots/*|(*/|).DS_Store) ]]
}
# Arbeitsordner aller Prozesse (einmal lesen)
CWDS=(${(f)"$(lsof -n -d cwd -Fn 2>/dev/null | sed -n 's/^n//p')"})
RELEASE_LAEUFT=0
pgrep -f 'release\.sh|publish\.sh|release-unter-tage\.sh' >/dev/null 2>&1 && RELEASE_LAEUFT=1

# ======================= je Repo (Hauptrepo mit GitHub, Klon ohne) =======================
repo_lauf() {   # <Repo> <mit GitHub 0|1> <Ortsname>
  local R=$1 GH=$2 ORT=$3
  local HAUPT GD z pfad zweig k grund st f kopf admin pid c prot neu name b t ent
  local -A KOPIE_ZWEIG KOPIE_KOPF ENT GRUND ANDERER RV REVERTIERT RPID BOARDZ BCOMMIT
  local -a lokal fern kopien
  g() { git -C $R "$@" }

  # Netz: Stand von GitHub holen; scheitert es, bleiben in diesem Repo alle Zweige stehen
  local NETZ=1
  if [[ -n $OHNE_ZWEIGE ]]; then NETZ=0
  else g fetch -q ${${TROCKEN:+--no-prune}:---prune} origin 2>/dev/null || { NETZ=0; rest "Zweige ($ORT): git fetch fehlgeschlagen, nicht geprüft" }   # Probelauf: nichts entfernen, auch keine Verweise
  fi
  HAUPT=origin/main
  g rev-parse -q --verify $HAUPT >/dev/null || HAUPT=main
  GD=$(g rev-parse --path-format=absolute --git-common-dir 2>/dev/null)

  # vom Board genannte Commits, die nicht auf main liegen (Bauhinweis a): jeder Zweig, der einen davon enthält → BCOMMIT
  local h hc
  for h in ${(k)BHASH}; do
    hc=$(g rev-parse -q --verify "$h^{commit}" 2>/dev/null) || continue
    g merge-base --is-ancestor $hc $HAUPT 2>/dev/null && continue
    for z in ${(f)"$(g for-each-ref --contains $hc --format='%(refname)' refs/heads/ refs/remotes/origin/ 2>/dev/null)"}; do
      [[ -n $z ]] && BCOMMIT[$z]=${BCOMMIT[$z]:-$h in $BHASH[$h]}
    done
  done

  # zurückgenommene Commits auf main (Revert; ein zurückgenommener Revert hebt auf) und ihre Patch-Kennungen
  local -a rz
  for z in ${(f)"$(g log $HAUPT --format='%H %b' --grep='This reverts commit' 2>/dev/null | grep -oE '^[0-9a-f]{40}|This reverts commit [0-9a-f]{7,40}' | sed 's/This reverts commit /R /')"}; do
    if [[ $z == R\ * ]]; then [[ -n $c ]] && RV[${z#R }]=$c
    else c=$z
    fi
  done
  c=
  for t in ${(k)RV}; do
    local rr=$RV[$t] wieder=
    for z in ${(k)RV}; do [[ $rr == $z* ]] && { wieder=1; break }; done   # Revert des Reverts
    [[ -z $wieder ]] && { t=$(g rev-parse -q --verify "$t^{commit}" 2>/dev/null) && REVERTIERT[$t]=1 }
  done
  if (( ${#REVERTIERT} )); then
    for z in ${(f)"$(g show ${(k)REVERTIERT} 2>/dev/null | git patch-id --stable 2>/dev/null)"}; do RPID[${z%% *}]=1; done
  fi

  # Reflog lesen: <ref> → Zeit der letzten Bewegung (Ausgabe) bzw. Spitze bei Anlage (reflog_anfang)
  reflog_zeit() { local l=$GD/logs/$1; [[ -r $l ]] || return 1; local z=$(tail -1 $l); z=${z%%$'\t'*}; local w=(${=z}); print -r -- $w[-2] }
  reflog_anfang() { local l=$GD/logs/$1; [[ -r $l ]] || return 1; local z=$(head -1 $l); local w=(${=z}); [[ $w[1] == (#s)0##(#e) ]] && print -r -- $w[2] }
  # eigene Commits eines Zweigs: ab Anlage (Reflog), sonst was nicht in main ist, sonst nur die Spitze
  eigene() {   # <ref> <Name> (Anlage aus dem Reflog des lokalen Zweigs gleichen Namens)
    local a; a=$(reflog_anfang refs/heads/$2) && a=$(g rev-list $a..$1 2>/dev/null) && [[ -n $a ]] && { print -r -- $a; return }
    a=$(g rev-list $HAUPT..$1 2>/dev/null); [[ -n $a ]] && { print -r -- $a; return }
    g rev-parse $1
  }
  zurueckgenommen() {   # <ref> <Name> → 0, wenn ein eigener Commit (oder eine Kopie davon) auf main zurückgenommen ist
    (( ${#REVERTIERT} )) || return 1
    local s
    for s in ${(f)"$(eigene $1 $2)"}; do (( ${+REVERTIERT[$s]} )) && return 0; done
    [[ -n $(g rev-list -n1 $HAUPT..$1 2>/dev/null) ]] || return 1
    for s in ${(f)"$(g log -p --no-merges $HAUPT..$1 2>/dev/null | git patch-id --stable 2>/dev/null)"}; do
      (( ${+RPID[${s%% *}]} )) && return 0
    done
    return 1
  }
  boardzeilen() {   # <ref> <Name> <alle eigenen: 1> → Kennungen aus Zeilen „Board: PVTI_…“
    if [[ $3 == 1 ]]; then g log --format=%B --no-walk ${(f)"$(eigene $1 $2)"} 2>/dev/null
    else g log --format=%B $HAUPT..$1 2>/dev/null
    fi | grep -E '^Board: *PVTI_' | grep -oE 'PVTI_[A-Za-z0-9_-]+' | sort -u
  }

  # Entscheidung je Zweig (ohne „anderer Zweig“, der kommt im zweiten Durchgang): ENT weg|offen|frist|bleibt
  frist_faellig() {   # <ref> → 0, wenn die Spitze älter als FRIST_TAGE ist (gezählt frühestens ab FRIST_AB)
    local tz=$(g log -1 --format=%ct $1 2>/dev/null)
    [[ $tz == <-> ]] || return 1
    (( JETZT - (tz > FRIST_AB ? tz : FRIST_AB) > FRIST_TAGE * 86400 ))
  }
  entscheide() {   # <Schlüssel> <ref> <Name> <reflog-ref>
    local key=$1 ref=$2 nm=$3 rl=$4 ids i zt rev_frist= offen_id= gen
    ENT[$key]=bleibt
    if (( ${NIE[(Ie)$nm]} )); then GRUND[$key]="nie löschen (Liste im Skript)"; return; fi
    if [[ $nm == *-zurueck ]] || zurueckgenommen $ref $nm; then
      ids=(${(f)"$(boardzeilen $ref $nm 1)"})
      if (( ! BOARD_OK )); then GRUND[$key]="zurückgenommen, Board nicht lesbar"; return; fi
      for i in $ids; do eintrag_offen $i && { GRUND[$key]="zurückgenommen, Board-Eintrag $i offen"; return }; done
      (( $#ids )) || rev_frist=1    # kein Eintrag zuzuordnen: Frist nach e), auch als Vorfahr von main (director 27.12.2026)
    fi
    if [[ -n ${NENNT[$nm]} ]]; then GRUND[$key]="genannt: ${NENNT[$nm]}"; return; fi
    if (( ${WARTEN[(Ie)$nm]} )); then GRUND[$key]="Warteschlange der Schleife"; return; fi
    zt=$(reflog_zeit $rl) || zt=$(g log -1 --format=%ct $ref 2>/dev/null)
    if [[ $zt == <-> ]] && (( JETZT - zt < STUNDEN * 3600 )); then GRUND[$key]="in den letzten $STUNDEN Stunden bewegt"; return; fi
    # Board nennt den Zweig (Name oder Commit nicht auf main); zählt erst, wenn die Arbeit nicht ganz in main ist (Satz 4)
    gen=
    if [[ -n ${BNAME[$nm]} ]]; then gen="genannt: Board, Name in ${BNAME[$nm]}"
    elif [[ -n ${BCOMMIT[$ref]} ]]; then gen="genannt: Board, Commit ${BCOMMIT[$ref]}"
    fi
    if [[ -n $rev_frist ]]; then
      if [[ -n $gen ]]; then GRUND[$key]="zurückgenommen, $gen"
      elif frist_faellig $ref; then ENT[$key]=frist; GRUND[$key]="Frist: zurückgenommen ohne Board-Eintrag, älter als $FRIST_TAGE Tage"
      else GRUND[$key]="zurückgenommen, kein Board-Eintrag zuzuordnen (Frist $FRIST_TAGE Tage läuft)"
      fi
      return
    fi
    if g merge-base --is-ancestor $ref $HAUPT 2>/dev/null; then ENT[$key]=weg; GRUND[$key]="sicher: Vorfahr von main${gen:+ (trotz Nennung)}"; return; fi
    if [[ -z $(g rev-list -n1 --cherry-pick --right-only --no-merges $HAUPT...$ref 2>/dev/null) ]]; then
      ENT[$key]=weg; GRUND[$key]="sicher: patch-gleich in main${gen:+ (trotz Nennung)}"; return
    fi
    if [[ -n $gen ]]; then GRUND[$key]=$gen; return; fi   # bleibt: keine Frist, kein „anderer Zweig“
    ids=(${(f)"$(boardzeilen $ref $nm 0)"})
    BOARDZ[$key]=${(j:,:)ids}
    ENT[$key]=offen; GRUND[$key]="eigene Commits${BOARDZ[$key]:+, Board-Zeile ${BOARDZ[$key]}}"
    for i in $ids; do eintrag_offen $i && { offen_id=$i; break }; done
    if [[ -n $offen_id ]]; then GRUND[$key]+=" ($offen_id offen)"; return; fi
    (( $#ids && ! BOARD_OK )) && return    # Board nicht lesbar: keine Frist über Board-Zeilen
    if frist_faellig $ref; then
      ENT[$key]=frist
      (( $#ids )) && GRUND[$key]="Frist: kein Board-Eintrag mehr offen (${BOARDZ[$key]}), älter als $FRIST_TAGE Tage" \
                  || GRUND[$key]="Frist: ohne Board-Zeile, älter als $FRIST_TAGE Tage"
    fi
  }

  # --- Arbeitskopien einlesen ---
  local erste=
  pfad= zweig= kopf=
  while IFS= read -r z; do
    case $z in
      worktree\ *) pfad=${z#worktree } ;;
      HEAD\ *) kopf=${z#HEAD } ;;
      branch\ *) zweig=${z#branch refs/heads/} ;;
      '') if [[ -n $pfad ]]; then
            [[ -z $erste ]] && erste=$pfad
            KOPIE_ZWEIG[$pfad]=$zweig KOPIE_KOPF[$pfad]=$kopf; kopien+=($pfad)
          fi
          pfad= zweig= kopf= ;;
    esac
  done < <(g worktree list --porcelain 2>/dev/null; print)

  # --- Entscheidungen für lokale Zweige (vor den Arbeitskopien: die Frist entscheidet auch über Kopien) ---
  lokal=(${(f)"$(g for-each-ref --format='%(refname:short)' refs/heads/ 2>/dev/null)"})
  lokal=(${lokal:#main})
  if [[ -z $OHNE_ZWEIGE ]] && (( NETZ )); then
    for b in $lokal; do entscheide "L:$b" refs/heads/$b $b refs/heads/$b; done
  fi

  # --- a) Arbeitskopien ---
  local entfernt_kopie=0 art sicher
  for pfad in $kopien; do
    [[ $pfad == $erste ]] && continue                                  # Hauptkopie
    [[ ${pfad:A} == ${TAGESROUTINE:A} || ( -n $KLON && ${pfad:A} == ${KLON:A} ) ]] && continue
    [[ ${pfad:t} == halo-release-* ]] && (( RELEASE_LAEUFT )) && { rest "Arbeitskopie $(kurz $pfad): Release läuft"; continue }
    zweig=$KOPIE_ZWEIG[$pfad] kopf=$KOPIE_KOPF[$pfad] k=$(kurz $pfad) grund=
    art=; [[ $pfad == */.claude/worktrees/agent-* ]] && art=agent
    admin=$(git -C $pfad rev-parse --absolute-git-dir 2>/dev/null)
    [[ -d $pfad && -n $admin ]] || continue    # Ordner fehlt: erledigt git worktree prune unten
    st=$(git -C $pfad status --porcelain 2>/dev/null) || grund="git status scheitert"
    [[ -z $grund && -n $st ]] && grund="ungespeicherte oder unversionierte Dateien ($(print -r -- $st | wc -l | tr -d ' '))"
    if [[ -z $grund ]]; then
      for f in ${(f)"$(git -C $pfad status --porcelain --ignored 2>/dev/null | sed -n 's/^!! //p')"}; do
        ersetzbar $f && continue
        [[ $f == repo.conf ]] && cmp -s $pfad/repo.conf $R/repo.conf && continue   # Kopie aus dem Repo
        grund="ignorierte Datei nicht sicher ersetzbar: $f"; break
      done
    fi
    if [[ -z $grund ]]; then
      # Arbeit sicher: in main (Vorfahr/patch-gleich), in einem anderen Zweig, oder der Zweig fällt unter die Frist
      sicher=
      if g merge-base --is-ancestor $kopf $HAUPT 2>/dev/null; then sicher=1
      elif [[ -z $(g rev-list -n1 --cherry-pick --right-only --no-merges $HAUPT...$kopf 2>/dev/null) ]]; then sicher=1
      else
        for c in ${(f)"$(g for-each-ref --contains $kopf --format='%(refname:short)' refs/heads/ refs/remotes/origin/ 2>/dev/null)"}; do
          [[ $c == ($zweig|origin/$zweig|origin/HEAD|origin) || -z $c ]] && continue
          sicher=1; break
        done
        [[ -z $sicher && -n $zweig && ${ENT[L:$zweig]} == frist ]] && sicher=1
      fi
      [[ -z $sicher ]] && grund="Arbeit nicht in main und in keinem anderen Zweig"
    fi
    if [[ -z $grund && -f $admin/locked ]]; then
      pid=$(sed -n 's/.*pid \([0-9][0-9]*\).*/\1/p' $admin/locked | head -1)
      if [[ -z $pid ]]; then grund="gesperrt (git worktree lock)"
      elif lebt $pid; then grund="gesperrt von laufendem Prozess $pid"
      else grund="gesperrt von beendetem Prozess $pid (git worktree remove lehnt gesperrte Kopien ab)"
      fi
    fi
    if [[ -z $grund ]]; then
      for c in $CWDS; do
        [[ $c == $pfad || $c == $pfad/* ]] && { grund="ein Prozess arbeitet darin ($c)"; break }
      done
    fi
    if [[ -z $grund && $art == agent ]]; then
      prot=($PROJEKTE/*/*/subagents/${pfad:t}.jsonl(N.mm-$((STUNDEN * 60))))
      (( $#prot )) && grund="Hilfsagent schrieb vor weniger als $STUNDEN Stunden"
    fi
    if [[ -z $grund ]]; then
      neu=$(find $pfad -mmin -$((STUNDEN * 60)) -print -quit 2>/dev/null)
      [[ -n $neu ]] && grund="Änderung jünger als $STUNDEN Stunden (${${neu#$pfad}#/}${${(M)neu:#$pfad}:+Ordner selbst})"
    fi
    if [[ -n $grund ]]; then
      liste "Arbeitskopie $ORT" $k bleibt "$grund" "$zweig"
      # Zweige mit eigenen Commits sind kein Rest; nur Kopien, die eigentlich fertig wären
      [[ $grund != "Arbeit nicht in main"* ]] && rest "Arbeitskopie $k: $grund"
      continue
    fi
    liste "Arbeitskopie $ORT" $k weg "sauber, $STUNDEN Stunden unberührt, Arbeit sicher" "$zweig"
    if [[ -n $TROCKEN ]]; then
      weg "Arbeitskopie $k${zweig:+ (Zweig $zweig)}"
      unset "KOPIE_ZWEIG[$pfad]"
    elif fehler=$(g worktree remove $pfad 2>&1); then
      entfernt_kopie=1
      unset "KOPIE_ZWEIG[$pfad]"
      weg "Arbeitskopie $k${zweig:+ (Zweig $zweig: Entscheidung unter Zweige)}"
    else
      rest "Arbeitskopie $k: git worktree remove lehnt ab (${fehler//$'\n'/ })"
    fi
  done
  # Verwaltungseinträge von Arbeitskopien, deren Ordner fehlt
  local pr=$(g worktree prune -n -v 2>&1)
  if [[ -n $pr ]]; then
    if [[ -n $TROCKEN ]] || g worktree prune 2>/dev/null; then
      weg "Verwaltungseinträge fehlender Arbeitskopien ($ORT): ${pr//$'\n'/; }"
    fi
  elif (( entfernt_kopie )); then
    g worktree prune 2>/dev/null
  fi

  [[ -n $OHNE_ZWEIGE ]] && return 0
  (( NETZ )) || return 0
  local sperre=
  (( BOARD_OK )) || sperre="Board nicht lesbar"
  (( PRS_OK )) || sperre="offene Pull Requests nicht lesbar"

  # --- c) lokale Zweige ---
  local -a ausgecheckt tot frist_l
  ausgecheckt=(${(v)KOPIE_ZWEIG})
  for b in $lokal; do
    k="L:$b"
    if (( ${ausgecheckt[(Ie)$b]} )); then ENT[$k]=bleibt; GRUND[$k]="in einer Arbeitskopie ausgecheckt"
    elif [[ -n $sperre ]]; then ENT[$k]=bleibt; GRUND[$k]=$sperre
    elif (( GH )) && print -r -- $OFFEN | grep -qxF -- $b; then ENT[$k]=bleibt; GRUND[$k]="offener Pull Request"
    fi
  done
  loesche_lokal() {   # <Name> <Grund> [<anderer>]
    liste "lokal $ORT" $1 weg "$2" "$3"
    if [[ -n $TROCKEN ]] || g branch -D $1 >/dev/null 2>&1; then
      tot+=($1); weg "Zweig $1 (lokal $ORT, $2${3:+ $3})"
    else
      rest "Zweig $1 ($ORT): git branch -D lehnt ab"
    fi
  }
  for b in $lokal; do [[ $ENT[L:$b] == weg ]] && loesche_lokal $b $GRUND[L:$b]; done
  # Frist: erst Bündel, Lesbarkeit prüfen, dann löschen
  for b in $lokal; do [[ $ENT[L:$b] == frist ]] && frist_l+=($b); done
  (( $#frist_l )) && frist_buendel lokal "$ORT" refs/heads/ $frist_l
  # anderer Zweig, der bleibt (nach jeder Löschung neu geprüft)
  for b in $lokal; do
    [[ $ENT[L:$b] == offen ]] || continue
    t=
    for c in ${(f)"$(g for-each-ref --contains refs/heads/$b --format='%(refname:short)' refs/heads/ 2>/dev/null)"}; do
      [[ -z $c || $c == $b || $c == main ]] && continue
      (( ${tot[(Ie)$c]} )) && continue
      t=$c; break
    done
    if [[ -n $t ]]; then loesche_lokal $b "sicher: Spitze steckt in anderem Zweig" $t
    else liste "lokal $ORT" $b bleibt $GRUND[L:$b] ""
    fi
  done
  for b in $lokal; do [[ $ENT[L:$b] == bleibt ]] && liste "lokal $ORT" $b bleibt $GRUND[L:$b] ""; done

  # --- c) GitHub (nur Hauptrepo) ---
  (( GH )) || return 0
  fern=(${(f)"$(g for-each-ref --format='%(refname:strip=3)' refs/remotes/origin/ 2>/dev/null)"})
  fern=(${fern:#(main|HEAD)})
  local -a tot_f frist_f
  for b in $fern; do
    k="F:$b"
    entscheide $k refs/remotes/origin/$b $b refs/remotes/origin/$b
    if [[ $ENT[$k] != bleibt ]]; then
      if [[ -n $sperre ]]; then ENT[$k]=bleibt; GRUND[$k]=$sperre
      elif print -r -- $OFFEN | grep -qxF -- $b; then ENT[$k]=bleibt; GRUND[$k]="offener Pull Request"
      fi
    fi
  done
  loesche_fern() {   # <Name> <Grund> [<anderer>]
    liste "GitHub" $1 weg "$2" "$3"
    if [[ -n $TROCKEN ]] || g push -q origin --delete $1 2>/dev/null; then
      tot_f+=($1); weg "Zweig origin/$1 (auf GitHub, $2${3:+ origin/$3})"
    else
      rest "Zweig origin/$1: Löschen auf GitHub fehlgeschlagen"
    fi
  }
  for b in $fern; do [[ $ENT[F:$b] == weg ]] && loesche_fern $b $GRUND[F:$b]; done
  for b in $fern; do [[ $ENT[F:$b] == frist ]] && frist_f+=($b); done
  (( $#frist_f )) && frist_buendel GitHub "" refs/remotes/origin/ $frist_f
  for b in $fern; do
    [[ $ENT[F:$b] == offen ]] || continue
    t=
    for c in ${(f)"$(g for-each-ref --contains refs/remotes/origin/$b --format='%(refname:strip=3)' refs/remotes/origin/ 2>/dev/null)"}; do
      [[ -z $c || $c == $b || $c == (main|HEAD) ]] && continue
      (( ${tot_f[(Ie)$c]} )) && continue
      t=$c; break
    done
    if [[ -n $t ]]; then loesche_fern $b "sicher: Spitze steckt in anderem Zweig" $t
    else liste "GitHub" $b bleibt $GRUND[F:$b] ""
    fi
  done
  for b in $fern; do [[ $ENT[F:$b] == bleibt ]] && liste "GitHub" $b bleibt $GRUND[F:$b] ""; done
  return 0
}

# Frist: Bündel nach dem Muster altzweige-<Datum>.bundle (+ -spitzen.tsv), git bundle verify, erst dann löschen
frist_buendel() {   # <lokal|GitHub> <Ortsname> <Ref-Präfix> <Namen…>   (läuft in repo_lauf: g, loesche_*, tot*)
  local art=$1 ort=$2 pre=$3; shift 3
  local datei=$SICHERUNG/zweige-frist-$HEUTE${ort:+-${ort//\//-}}${${art:#lokal}:+-github}.bundle n
  if [[ -n $TROCKEN ]]; then
    for n in $@; do
      if [[ $art == lokal ]]; then loesche_lokal $n "${GRUND[L:$n]:-Frist}, Bündel $(kurz $datei)"
      else loesche_fern $n "${GRUND[F:$n]:-Frist}, Bündel $(kurz $datei)"; fi
    done
    return 0
  fi
  mkdir -p $SICHERUNG
  local i=1; while [[ -e $datei ]]; do datei=${datei%.bundle}-$((++i)).bundle; done
  if ! g bundle create $datei ${pre}${^@} >/dev/null 2>&1 || ! g bundle verify $datei >/dev/null 2>&1; then
    rest "Frist ($art${ort:+ $ort}): Bündel nicht anlegbar oder nicht lesbar, nichts gelöscht: ${(j:, :)@}"
    for n in $@; do liste "${art/lokal/lokal $ort}" $n bleibt "Frist: Bündel nicht lesbar" ""; done
    return 0
  fi
  for n in $@; do print -r -- "$pre$n"$'\t'"$(g rev-parse $pre$n)"; done > ${datei%.bundle}-spitzen.tsv
  for n in $@; do
    if [[ $art == lokal ]]; then loesche_lokal $n "${GRUND[L:$n]:-Frist}, Bündel $(kurz $datei)"
    else loesche_fern $n "${GRUND[F:$n]:-Frist}, Bündel $(kurz $datei)"; fi
  done
  mkdir -p $NACHT
  print -r -- "$HEUTE"$'\t'"Aufräumen, Frist 7 Tage ($art${ort:+ $ort}): ${(j:, :)@} gelöscht, Bündel $(kurz $datei)" >> $NACHT/aufraeumen-frist.txt
}

repo_lauf $REPO 1 ${REPO:t}
if [[ -n $KLON && -e $KLON/.git ]]; then
  k1=$(git -C $REPO rev-parse --path-format=absolute --git-common-dir 2>/dev/null)
  k2=$(git -C $KLON rev-parse --path-format=absolute --git-common-dir 2>/dev/null)
  [[ -n $k2 && ${k1:A} != ${k2:A} ]] && repo_lauf ${KLON:A} 0 halo-lauf/repo
fi

# --- b) tote Sperrdateien ---
for f in $NACHT/*.lock(N.); do
  inhalt=$(<$f) k=$(kurz $f)
  teile=(${=inhalt}) pid=$teile[1]
  alter=$(( (JETZT - $(stat -f %m $f)) / 60 ))
  if [[ $pid != <-> ]]; then rest "Sperrdatei $k: keine Prozessnummer lesbar"
  elif lebt $pid; then :     # lebender Prozess: nie anfassen, kein Rest
  elif (( alter < LOCK_MIN )); then rest "Sperrdatei $k: Prozess $pid beendet, aber erst $alter Minuten alt"
  elif [[ -n $TROCKEN ]]; then weg "Sperrdatei $k (Prozess $pid existiert nicht, $(stat -f '%Sm' -t '%d.%m. %H:%M' $f))"
  elif [[ $(<$f) == $inhalt ]] && ! lebt $pid && rm -f -- $f; then
    weg "Sperrdatei $k (Prozess $pid existiert nicht, $(( alter / 60 )) Stunden alt)"
  else
    rest "Sperrdatei $k: hat sich beim Löschen geändert"
  fi
done

# --- Ausgabe ---
print "Aufgeräumt${TROCKEN:+ (Probelauf, nichts entfernt)}: $#WEG"
for z in $WEG; do print -r -- "- $z"; done
print "Rest mit Risiko, nichts angefasst: $#REST"
for z in $REST; do print -r -- "- $z"; done
exit 0
