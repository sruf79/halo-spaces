#!/bin/zsh
# Zweig-Wächter (Maintainer 13.12.2026 über director: „keine hängenden Nebenzweige mehr“): täglich um 08:15, vor dem
# Morgenbrief (08:30), erfasst er ALLE Stellen, an denen Arbeit hängen bleiben kann, und meldet, was nicht in main ist.
# Nur lesen und berichten: er löscht nie einen Zweig, pusht nie, ändert keinen Worktree (einziger Schreibzugriff auf das
# Repo ist `git fetch origin`; HALO_ZW_OHNE_FETCH=1 lässt auch den weg).
#   zweig-waechter.sh [<Repo-Ordner>]      Standard ~/halo-spaces; weitere Repos in HALO_ZW_REPOS (Doppelpunkt-Liste,
#                                          Standard ~/halo-tagesroutine und ~/halo-lauf/repo)
# Quellen je Repo: origin/pruef/*, lokale Zweige, Worktrees (auch .claude/worktrees/*, auch losgelöste), ungepushte
# Commits auf dem lokalen main. Gezählt werden nur wirklich fehlende Änderungen:
#   git rev-list --cherry-pick --right-only --no-merges origin/main...<spitze>
# (Patch-gleiche und Merge-Commits zählen nicht); Alter = jüngster fehlender Commit.
# Ausnahmen nur über ~/halo-nacht/zweige-entschieden.tsv, Tabulator-getrennt: Zweig, Spitze (mindestens 7 Zeichen), Urteil
# „verworfen“ (nur mit Grund, Produkt-Commits nur nach Rückfrage beim director) oder „geplant bis <JJJJ-MM-TT>“, wer,
# Datum. Ändert sich die Spitze, gilt die Zeile nicht mehr; „geplant“ läuft am Datum ab.
# Ergebnis (Ordner HALO_NACHT_DIR, Standard ~/halo-nacht):
#   zweige-heute.txt     Zeilen „INFO<TAB>…“ (je Zweig, über 24 h), „NEON<TAB>…“ (ein Punkt: prüfen und übernehmen ODER
#                        in zweige-entschieden.tsv als verworfen), „MAINTAINER<TAB>…“ (über 48 h unentschieden)
#   zweig-waechter.lauf  Marke „<Datum> gestartet“ bzw. „<Datum> ok“; der Morgenbrief prüft sie (läuft der Wächter einen
#                        Tag nicht oder bricht er ab, meldet der Morgenbrief das; Meldung statt Schweigen)
# Erstlauf (keine Marke): ein einmaliges Verzeichnis ~/halo-berichte/<Datum>-zweige.md (Zweig, Anzahl, Alter, Betreff,
# Quelle; HALO_BERICHTE_DIR), im Morgenbrief nur ein Verweis. Sonst entsteht die Liste nur, wenn mehr als 5 Zweige
# gemeldet werden (der Morgenbrief zeigt höchstens 5 Zeilen).
# Neon-Punkt: nur wenn HALO_ZW_NEON_STAND auf tests/neon-stand.sh zeigt (die Vorlage at.halo-spaces.zweig-waechter.plist
# setzt es), einmal je Tag.
# Proben: HALO_JETZT=<Unix-Sekunden>.
emulate -L zsh
setopt extendedglob
export TZ=Europe/Vienna LC_ALL=en_US.UTF-8
zmodload zsh/datetime
path=(/opt/homebrew/bin /usr/local/bin $path)

REPO=${1:-$HOME/halo-spaces}
NACHT=${HALO_NACHT_DIR:-$HOME/halo-nacht}
BERICHTE=${HALO_BERICHTE_DIR:-$HOME/halo-berichte}
REPOS=($REPO ${(s/:/)${HALO_ZW_REPOS-$HOME/halo-tagesroutine:$HOME/halo-lauf/repo}})
JETZT=${HALO_JETZT:-$EPOCHSECONDS}
strftime -s HEUTE '%Y-%m-%d' $JETZT
GRENZE_INFO=24 GRENZE_MAINT=48
MARKE=$NACHT/zweig-waechter.lauf
AUSGABE=$NACHT/zweige-heute.txt
ENTSCHIEDEN=$NACHT/zweige-entschieden.tsv
mkdir -p $NACHT $BERICHTE || { print -u2 "FEHLER: Ordner nicht anlegbar"; exit 1 }

ERSTLAUF=; [[ -e $MARKE ]] || ERSTLAUF=1
BEREITS_HEUTE=; [[ -r $MARKE ]] && [[ $(<$MARKE) == "$HEUTE ok" ]] && BEREITS_HEUTE=1
print -r -- "$HEUTE gestartet" > $MARKE

typeset -a KEYS; typeset -A K_REPO K_NAME K_TIP K_QUELLE
vermerken() {   # <repo> <name> <spitze> <quelle>
  local k="$1|$2|$3"
  if [[ -z ${K_NAME[$k]} ]]; then KEYS+=($k); K_REPO[$k]=$1 K_NAME[$k]=$2 K_TIP[$k]=$3 K_QUELLE[$k]=$4
  elif [[ ${K_QUELLE[$k]} != *"$4"* ]]; then K_QUELLE[$k]+=", $4"; fi
}

typeset -a FETCH_FEHLER
for r in $REPOS; do
  [[ -d $r/.git || -f $r/.git ]] || continue
  git -C $r rev-parse -q --verify origin/main >/dev/null 2>&1 || continue
  if [[ -z $HALO_ZW_OHNE_FETCH ]]; then git -C $r fetch -q origin 2>/dev/null || FETCH_FEHLER+=(${r:t}); fi
  b=${r:t}
  # origin/pruef/*
  while read -r tip ref; do
    [[ -n $ref ]] && vermerken $r ${ref#origin/} $tip "origin"
  done < <(git -C $r for-each-ref --format='%(objectname) %(refname:short)' refs/remotes/origin/pruef 2>/dev/null)
  # lokale Zweige (ohne main)
  while read -r tip ref; do
    [[ -n $ref && $ref != main ]] && vermerken $r $ref $tip "lokal $b"
  done < <(git -C $r for-each-ref --format='%(objectname) %(refname:short)' refs/heads 2>/dev/null)
  # Worktrees (der erste Block ist die Hauptkopie selbst)
  n=0 wt= hd= br=
  while IFS= read -r z; do
    case $z in
      worktree\ *) wt=${z#worktree }; hd= br=; (( n++ )) ;;
      HEAD\ *) hd=${z#HEAD } ;;
      branch\ *) br=${z#branch refs/heads/} ;;
      detached) br=DETACHED ;;
      '') if (( n > 1 )) && [[ -n $hd ]]; then
            if [[ $br == DETACHED || -z $br ]]; then vermerken $r "(losgelöst: ${wt:t})" $hd "Worktree $wt"
            elif [[ $br != main ]]; then vermerken $r $br $hd "Worktree $wt"; fi
          fi ;;
    esac
  done < <(git -C $r worktree list --porcelain 2>/dev/null; print)
  # ungepushte Commits auf dem lokalen main
  if tipm=$(git -C $r rev-parse -q --verify refs/heads/main 2>/dev/null); then
    vermerken $r main $tipm "lokaler main, nicht gepusht ($b)"
  fi
done

# Ausnahmen: Status „verworfen“ oder „geplant bis <Datum>“ (noch gültig) für Zweig + Spitze
ausnahme() {   # <name> <spitze> → Ausgabe: Urteil, wenn gültig
  [[ -r $ENTSCHIEDEN ]] || return 1
  local zw sp ur wer dat
  while IFS=$'\t' read -r zw sp ur wer dat; do
    [[ -z $zw || $zw == \#* ]] && continue
    [[ $zw == $1 && ${#sp} -ge 7 && $2 == ${sp}* ]] || continue
    if [[ $ur == verworfen* ]]; then print -r -- $ur; return 0; fi
    if [[ $ur == "geplant bis "* ]]; then
      [[ ! $HEUTE > ${ur#geplant bis } ]] && { print -r -- $ur; return 0 }
    fi
  done < $ENTSCHIEDEN
  return 1
}

# 24-Stunden-Schleife (tests/lauf.sh, Bauplan 20.12.2026 Schritt E): Gruppenzweige pruef/gruppe-*, die in ihrer
# Warteschlange stehen (~/halo-nacht/lauf-gruppen-warten.tsv) oder gerade von tests/gruppe-nach-main.zsh nach main gebracht
# werden (gruppe.lock lebt, Zweig in dessen Aufruf), hängen nicht: kein Punkt dafür. Der eigene Klon ~/halo-lauf/repo gehört
# zu den Standard-Repos (HALO_ZW_REPOS).
schleife_zweig() {   # <name> → 0, wenn die Schleife den Zweig gerade führt
  [[ $1 == pruef/gruppe-* ]] || return 1
  [[ -r $NACHT/lauf-gruppen-warten.tsv ]] && cut -f1 $NACHT/lauf-gruppen-warten.tsv | grep -qxF -- $1 && return 0
  local p s
  [[ -r $NACHT/gruppe.lock ]] || return 1
  read -r p s < $NACHT/gruppe.lock
  [[ $p == <-> ]] && kill -0 $p 2>/dev/null && [[ " $(ps -o args= -p $p 2>/dev/null) " == *" $1 "* ]]
}

alter_text() { local h=$(( $1 / 3600 )); (( h >= 48 )) && print "$(( h / 24 )) Tage" || print "$h h" }

typeset -a ALLE INFO_Z NAMEN_NEON NAMEN_MAINT
for k in $KEYS; do
  r=$K_REPO[$k] name=$K_NAME[$k] tip=$K_TIP[$k]
  zl=(${(f)"$(git -C $r log --cherry-pick --right-only --no-merges --format='%ct %s' origin/main...$tip 2>/dev/null)"})
  (( $#zl )) || continue
  anz=$#zl ts=${zl[1]%% *} erst=${zl[-1]#* }; (( ${#erst} > 140 )) && erst="${erst[1,139]}…"
  alter=$(( JETZT - ts ))
  ALLE+=("$name"$'\t'"$anz"$'\t'"$(alter_text $alter)"$'\t'"$erst"$'\t'"$K_QUELLE[$k]"$'\t'"$alter")
  ausnahme $name $tip >/dev/null && continue
  schleife_zweig $name && continue
  (( alter > GRENZE_INFO * 3600 )) || continue
  (( anz == 1 )) && wort="Commit fehlt" || wort="Commits fehlen"
  INFO_Z+=("Zweig $name: $anz $wort in main, $(alter_text $alter) alt, erster: $erst ($K_QUELLE[$k])")
  NAMEN_NEON+=($name)
  (( alter > GRENZE_MAINT * 3600 )) && NAMEN_MAINT+=($name)
done

: > $AUSGABE.neu
if [[ -n $ERSTLAUF ]]; then
  print -r -- "INFO	Zweig-Wächter Erstlauf: $#ALLE Zweige mit fehlenden Änderungen, einmalige Liste $BERICHTE/$HEUTE-zweige.md" >> $AUSGABE.neu
else
  for z in $INFO_Z[1,5]; do print -r -- "INFO	$z" >> $AUSGABE.neu; done
  (( $#INFO_Z > 5 )) && print -r -- "INFO	… und $(( $#INFO_Z - 5 )) weitere Zweige, Liste $BERICHTE/$HEUTE-zweige.md" >> $AUSGABE.neu
  if (( $#NAMEN_NEON )); then
    print -r -- "NEON	Zweige prüfen und übernehmen ODER in ~/halo-nacht/zweige-entschieden.tsv als verworfen eintragen (nur mit Grund; Produkt-Commits nur nach Rückfrage beim director): ${(j:, :)NAMEN_NEON[1,8]}${NAMEN_NEON[9]:+ … (insgesamt $#NAMEN_NEON)}" >> $AUSGABE.neu
  fi
  if (( $#NAMEN_MAINT )); then
    (( $#NAMEN_MAINT == 1 )) && wort="Zweig" || wort="Zweige"
    print -r -- "MAINTAINER	$#NAMEN_MAINT $wort seit über 48 h unentschieden: ${(j:, :)NAMEN_MAINT[1,5]}${NAMEN_MAINT[6]:+ …}" >> $AUSGABE.neu
  fi
fi
mv $AUSGABE.neu $AUSGABE

# Liste: beim Erstlauf immer, sonst bei mehr als 5 gemeldeten Zweigen (sortiert nach Alter, älteste zuerst)
if [[ -n $ERSTLAUF ]] || (( $#INFO_Z > 5 )); then
  {
    print "# Zweige mit fehlenden Änderungen ($HEUTE)"
    print
    print "Quelle: tests/zweig-waechter.sh; gezählt wird nur, was nicht in origin/main steht (Patch-Vergleich, ohne Merges)."
    print
    print "| Zweig | fehlende Commits | Alter | Betreff des ersten Commits | Quelle |"
    print "|---|---|---|---|---|"
    for z in ${(f)"$(print -rl -- $ALLE | sort -t$'\t' -k6,6nr)"}; do
      f=("${(@s:	:)z}")
      print -r -- "| ${f[1]} | ${f[2]} | ${f[3]} | ${f[4]//|//} | ${f[5]} |"
    done
  } > $BERICHTE/$HEUTE-zweige.md
fi

# Punkt für neon (einmal je Tag)
if [[ -n $HALO_ZW_NEON_STAND && -z $BEREITS_HEUTE && -z $ERSTLAUF ]] && (( $#NAMEN_NEON )); then
  zsh $HALO_ZW_NEON_STAND neu zweig-waechter "$(grep '^NEON	' $AUSGABE | cut -f2-)" >/dev/null 2>&1
fi
(( $#FETCH_FEHLER )) && print -r -- "INFO	Zweig-Wächter: fetch scheiterte in ${(j:, :)FETCH_FEHLER}, Stand von origin evtl. alt" >> $AUSGABE

print -r -- "$HEUTE ok" > $MARKE
print "Zweig-Wächter $HEUTE: $#ALLE Zweige mit fehlenden Änderungen, $#INFO_Z gemeldet, $#NAMEN_MAINT für den Maintainer"
