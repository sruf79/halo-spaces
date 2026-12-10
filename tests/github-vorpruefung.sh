#!/bin/zsh
# Vorprüfung der geplanten Aufgabe „halo.spaces: GitHub-Kommunikation“
# (Desktop-App, halo-github-kommunikation; tests/MAC-MINI.md Abschnitt 17a,
# AGENTS.md „Feste Routine“; Entscheidung des Maintainers vom 6.11.2026, Sitzung
# global.design.comparison, Wortlaut: „ja, punkt 2 und 3 umsetzen.“). Ohne
# Claude, nur gh: gibt es seit der letzten Prüfung etwas Neues von anderen?
#   github-vorpruefung.sh [--trocken]
#   --trocken    nichts ins Protokoll schreiben
# Ausgabe: erste Zeile „NICHTS NEU …“ (Exitcode 0) oder „NEU …“ (Exitcode 1),
# darunter je Fund eine Zeile. Kann etwas nicht gelesen werden (gh, Zeitmarke):
# „NEU (Prüfung nicht möglich: …)“, Exitcode 2 – im Zweifel normal prüfen.
# Referenzzeit: „Letzte Prüfung: <UTC>“ in ~/halo-aufgaben/github-komm-stand.md
# (die geplante Aufgabe aktualisiert sie nach jeder Prüfung; eine Vorprüfung mit
# „nichts neu“ lässt sie unberührt, so bleibt kein Fund liegen).
# Gezählt wird Neues von anderen als sruf79: neue Issues/PRs, neue Kommentare
# (Issues, PRs, Code-Review), Forks, die neu sind oder seit der Referenzzeit
# gepusht wurden. Eigene Antworten und Label-Änderungen zählen nicht. Außerdem jeder offene Faden,
# dessen letzter Beitrag nicht von sruf79 stammt und bis 24 Stunden vor der Referenzzeit liegt.
# „Nichts neu“ schreibt „ÜBERSPRUNGEN github-kommunikation …“ nach
# ~/halo-nacht/uebersprungen.log (für die Wochenprüfung), kein Push aufs iPhone.
# Dazu der Issue-Abgleich (tests/issue-abgleich.sh, Entscheidung des Maintainers vom 7.11.2026):
# offene Issues mit Fix auf main und grüner CI ohne „behoben“-Antwort zählen als Fund; die Liste
# steht danach in ~/halo-aufgaben/issue-abgleich.txt (Zeilen „antworten #n …“). Ist der Abgleich
# nicht möglich, steht nur ein Hinweis in der Ausgabe (kein Fund).
# Dazu die Inaktivitätsregel (tests/inaktivitaet.sh, Maintainer 15.11.2026): schließt Issues, deren Nachfrage
# über 7 Tage unbeantwortet ist (nicht mit --trocken), und meldet fällige Nachfragen als Fund.
# Dazu der Stand-Abgleich (tests/komm-abgleich.sh, Maintainer 5.12.2026): Standard trocken, scharf nur mit Schalterdatei.
# Die Datei wird nach ~/.config/halo-spaces/ kopiert (tests/mac-mini-setup.sh), inaktivitaet.sh und komm-abgleich.sh daneben.
emulate -L zsh
setopt pipe_fail
path=(~/.local/bin /opt/homebrew/bin /usr/local/bin $path)

TROCKEN=; [[ $1 == --trocken ]] && TROCKEN=1
R=sruf79/halo-spaces
EIGENER=sruf79
STAND=${HALO_GITHUB_STAND:-$HOME/halo-aufgaben/github-komm-stand.md}
PROTOKOLL=${HALO_UEBERSPRUNGEN_LOG:-$HOME/halo-nacht/uebersprungen.log}

# gh ohne Anmeldung: Token aus hosts.yml wie in der geplanten Aufgabe
gh api user >/dev/null 2>&1 || {
  t=$(grep -o 'ghp_[A-Za-z0-9]*' ~/.config/gh/hosts.yml 2>/dev/null | head -1)
  [[ -n $t ]] && export GH_TOKEN=$t
}

# Pause (eine Datei: ~/halo-nacht/pausen.txt, Routine github-komm): wie „nichts neu“; im Trockenlauf
# schreibt pause_start nichts (LOG/uebersprungen.log auf /dev/null)
if [[ -r ${0:A:h}/lauf-hilfen.zsh ]] && source ${0:A:h}/lauf-hilfen.zsh 2>/dev/null; then
  LOG=${PROTOKOLL}
  if [[ -n $TROCKEN ]]; then
    HALO_UEBERSPRUNGEN_LOG=/dev/null LOG=/dev/null HALO_PAUSE_TROCKEN=1 pause_start github-komm && { print "NICHTS NEU (pausiert $PAUSE_GRUND)"; exit 0 }
  else
    mkdir -p ${PROTOKOLL:h}
    pause_start github-komm && { print "NICHTS NEU (pausiert $PAUSE_GRUND)"; exit 0 }
  fi
fi

zweifel() { print "NEU (Prüfung nicht möglich: $1)"; exit 2 }

[[ -r $STAND ]] || zweifel "Stand $STAND fehlt"
T=$(sed -n 's/^Letzte Prüfung: *\([0-9T:-]*Z\).*/\1/p' $STAND | head -1)
[[ -n $T ]] || zweifel "„Letzte Prüfung“ im Stand nicht lesbar"
# die API will Sekunden: 2026-11-06T08:01Z → 2026-11-06T08:01:00Z
[[ $T == [0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T[0-9][0-9]:[0-9][0-9]Z ]] && T=${T%Z}:00Z
[[ $T == [0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T[0-9][0-9]:[0-9][0-9]:[0-9][0-9]Z ]] || zweifel "Zeitmarke „$T“ unlesbar"

FUNDE=()
# neue Issues und Pull Requests (die Liste enthält beide, created_at ab T)
neu=$(gh api "repos/$R/issues?state=all&since=$T&per_page=100" --paginate \
  --jq ".[] | select(.created_at > \"$T\" and .user.login != \"$EIGENER\") | \"#\\(.number) neu von \\(.user.login): \\(.title[:60])\"") \
  || zweifel "Issues nicht lesbar"
FUNDE+=(${(f)neu})
# neue Kommentare an Issues und PRs, Code-Review-Kommentare
for pfad in issues/comments pulls/comments; do
  k=$(gh api "repos/$R/$pfad?since=$T&per_page=100" --paginate \
    --jq ".[] | select(.user.login != \"$EIGENER\") | \"Kommentar von \\(.user.login) (\\(.html_url | sub(\"^.*/\"; \"\") | .[:40]))\"") \
    || zweifel "$pfad nicht lesbar"
  FUNDE+=(${(f)k})
done
# abgeschlossene Reviews anderer
for nr in $(gh api "repos/$R/pulls?state=open&per_page=50" --jq '.[].number' 2>/dev/null); do
  rv=$(gh api "repos/$R/pulls/$nr/reviews" --jq ".[] | select(.submitted_at > \"$T\" and .user.login != \"$EIGENER\") | \"Review von \\(.user.login) an PR #$nr\"" 2>/dev/null)
  FUNDE+=(${(f)rv})
done
# offene Issues/PRs, deren letzter Beitrag von anderen stammt und höchstens 24 Stunden vor T liegt: eine
# Antwort, die während einer Prüfung kam (T danach gesetzt) und dort nicht bearbeitet wurde, bleibt so
# noch drei Läufe lang Arbeit, bis wir antworten (#45 am 6.11.2026); ältere unbeantwortete Fäden (z. B.
# Pull Requests, die auf den Maintainer warten) wecken die Routine nicht jedes Mal
FRUEHER=$(date -u -j -v-24H -f %Y-%m-%dT%H:%M:%SZ $T +%Y-%m-%dT%H:%M:%SZ 2>/dev/null) || zweifel "Zeitmarke „$T“ nicht umrechenbar"
offen=$(gh api "repos/$R/issues?state=open&per_page=100" --paginate --jq '.[] | "\(.number) \(.comments) \(.user.login) \(.created_at)"') \
  || zweifel "offene Issues nicht lesbar"
for nr anz wer wann in ${=offen}; do
  if (( anz > 0 )); then
    letzter=$(gh api "repos/$R/issues/$nr/comments?per_page=100" --paginate --jq '.[-1] | "\(.user.login) \(.created_at)"' | tail -1) \
      || zweifel "Kommentare zu #$nr nicht lesbar"
    wer=${letzter%% *} wann=${letzter#* }
  fi
  [[ -z $wer || $wer == $EIGENER || $wer == *\[bot\] || $wann < $FRUEHER ]] && continue
  FUNDE+=("#$nr: letzter Beitrag von $wer ($wann), noch keine Antwort von $EIGENER")
done
# Forks: neu oder seit T gepusht
f=$(gh api "repos/$R/forks?per_page=100" --paginate \
  --jq ".[] | select(.created_at > \"$T\" or .pushed_at > \"$T\") | \"Fork \\(.full_name): gepusht \\(.pushed_at)\"") \
  || zweifel "Forks nicht lesbar"
FUNDE+=(${(f)f})
# behobene Issues ohne Antwort (Issue-Abgleich; --trocken lässt Liste und Stand unberührt)
HINWEIS=
if ABGL=$(zsh ${0:A:h}/issue-abgleich.sh ${TROCKEN:+--trocken} 2>&1); then
  FUNDE+=(${(f)"$(print -r -- $ABGL | sed -n 's/^antworten \(#[0-9]*\) \([0-9a-f]*\) .*/Issue \1: Fix \2 auf main mit grüner CI, Antwort „behoben“ fehlt (Liste ~\/halo-aufgaben\/issue-abgleich.txt)/p')"})
else
  HINWEIS="Hinweis: Issue-Abgleich nicht möglich (${${(f)ABGL}[-1]})"
fi
# Inaktivitätsregel (tests/inaktivitaet.sh, Maintainer 15.11.2026, docs/github-komm.md „Inaktivität“): Issues,
# deren Nachfrage mit Markierung über 7 Tage ohne Antwort ist, schließt das Skript hier selbst (--trocken: nur
# anzeigen); fällige Nachfragen („anfrage #n …“), Zusagen ohne Board-Eintrag („zusage #n …“) und Geschlossenes zählen als Fund (die Routine postet die
# Nachfrage bzw. trägt das Schließen in den Stand ein). Nicht möglich: nur ein Hinweis.
if [[ -r ${0:A:h}/inaktivitaet.sh ]]; then
  INA=$(zsh ${0:A:h}/inaktivitaet.sh ${TROCKEN:+--trocken} 2>&1); ina_rc=$?
  FUNDE+=(${(f)"$(print -r -- $INA | sed -n \
    -e 's/^anfrage \(#[0-9]*\) \(.*\)/Issue \1: letzte Antwort von '$EIGENER' am \2, seit über 7 Tagen keine Antwort – Nachfrage mit „we will close this issue due to inactivity“ fällig (Inaktivitätsregel)/p' \
    -e 's/^zusage \(#[0-9]*\) \(.*\)/Issue \1: letzte Antwort von '$EIGENER' am \2 ohne Rückfrage und ohne offenen Board-Eintrag – der Nutzer wartet auf uns: Zusage über neon-board mit einem Eintrag „GitHub \1“ verknüpfen, sonst selbst schließen; keine Nachfrage (Inaktivitätsregel)/p' \
    -e 's/^würde schließen \(#[0-9]*\) \(.*\)/Issue \1: würde wegen Inaktivität geschlossen \2 (tests\/inaktivitaet.sh)/p' \
    -e 's/^geschlossen \(#[0-9]*\) \(.*\)/Issue \1: wegen Inaktivität geschlossen \2 (tests\/inaktivitaet.sh), im Stand vermerken/p' \
    -e 's/^weiter \(#[0-9]*\) .*/Issue \1: wegen Inaktivität geschlossen, verlinkter Board-Eintrag läuft weiter (Maintainer 20.11.2026), im Stand vermerken/p')"})
  (( ina_rc == 1 )) && FUNDE+=(${(f)"$(print -r -- $INA | sed -n 's/^\(FEHLER .*\)/Inaktivität: \1/p')"})
  (( ina_rc == 2 )) && HINWEIS+="${HINWEIS:+ }Hinweis: Inaktivitätsregel nicht prüfbar (${${(f)INA}[-1]})"
fi
# Ausnahmen der Inaktivitätsregel regelmäßig prüfen (Maintainer 17.11.2026: „ja natürlich. machst du das nicht regelmässig
# automatisch?“): ein geschlossenes Issue in tests/inaktivitaet-ausnahmen.txt ist ein Fund (Zeile veraltet), offene Ausnahmen
# stehen mit Alter der letzten Aktivität im Hinweis (kein Fund, damit die Routine nicht ständig geweckt wird).
AUSN=${HALO_INA_AUSNAHMEN:-${0:A:h}/inaktivitaet-ausnahmen.txt}
if [[ -r $AUSN ]] && command -v gh >/dev/null; then
  for n in ${(f)"$(sed -n 's/^\([0-9][0-9]*\) |.*/\1/p' $AUSN)"}; do
    z=$(gh issue view $n --json state,updatedAt --jq '.state+" "+.updatedAt' 2>/dev/null) || continue
    if [[ ${z%% *} == CLOSED ]]; then
      FUNDE+=("Issue #$n: geschlossen, Zeile in tests/inaktivitaet-ausnahmen.txt entfernen (Ausnahme-Prüfung)")
    else
      alt=$(( ( $(date +%s) - $(date -j -f %Y-%m-%dT%H:%M:%SZ ${z#* } +%s 2>/dev/null || date +%s) ) / 86400 ))
      AUSN_TXT+="#$n ($alt T) "
    fi
  done
  [[ -n $AUSN_TXT ]] && HINWEIS+="${HINWEIS:+ }Hinweis: Ausnahmen der Inaktivitätsregel offen, Tage seit letzter Aktivität: ${AUSN_TXT% }, prüfen, ob noch nötig."
fi
# Stand-Abgleich (tests/komm-abgleich.sh; Maintainer 5.12.2026 „anlegen“, Opus-Entscheidung 5.12. und S9,
# ENTSCHEIDUNGEN.md): gleicht die Zeilen „- #n“ des Stands mit GitHub ab, nur lesend. Standard trocken (komm-funde.md
# und Schattenstand), scharf (schreibt den Stand) nur, solange die Schalterdatei besteht; --trocken hier: nur anzeigen.
# Funde wecken die Routine nur scharf (trocken: Hinweis; comms 10.12.2026); ein Fehler geht nur an neon.
KA_SKRIPT=${HALO_KOMM_ABGLEICH:-${0:A:h}/komm-abgleich.sh}
KA_SCHALTER=${HALO_KOMM_SCHALTER:-$HOME/halo-nacht/komm-abgleich.scharf}
if [[ -r $KA_SKRIPT ]]; then
  if [[ -n $TROCKEN ]]; then ka_modus=--anzeigen
  elif [[ -e $KA_SCHALTER ]]; then ka_modus=--scharf
  else ka_modus=--trocken
  fi
  KA=$(zsh $KA_SKRIPT $ka_modus 2>&1); ka_rc=$?
  if (( ka_rc == 1 )) && [[ $ka_modus == --scharf ]]; then
    # scharf: jeder FUND weckt die Routine, damit „NICHTS NEU“ ihn nicht verdeckt (comms 10.12.2026)
    FUNDE+=(${(f)"$(print -r -- $KA | sed -n 's/^\(FUND #[0-9]*:.*\)/Stand-Abgleich: \1 (~\/halo-aufgaben\/komm-funde.md, den Stand schreibt nur das Skript)/p')"})
  elif (( ka_rc == 1 )); then
    HINWEIS+="${HINWEIS:+ }Hinweis: ${${(f)KA}[1]} (~/halo-aufgaben/komm-funde.md zuerst lesen; den Stand schreibt nur das Skript)."
  elif (( ka_rc != 0 )); then
    HINWEIS+="${HINWEIS:+ }Hinweis: Stand-Abgleich nicht möglich (${${(f)KA}[-1]})."
    [[ -z $TROCKEN ]] && (( $+functions[an_neon] )) &&
      an_neon "github-vorpruefung: Stand-Abgleich (tests/komm-abgleich.sh $ka_modus) nicht möglich: ${${(f)KA}[-1]}" komm-abgleich >/dev/null 2>&1
  fi
fi
FUNDE=(${(u)FUNDE:#})

if (( $#FUNDE )); then
  print "NEU seit $T: $#FUNDE Fund(e)"
  print -rl -- $FUNDE $HINWEIS
  exit 1
fi
print "NICHTS NEU seit $T"
[[ -n $HINWEIS ]] && print -r -- $HINWEIS
if [[ -z $TROCKEN ]]; then
  mkdir -p ${PROTOKOLL:h}
  print -r -- "$(date '+%F %T') ÜBERSPRUNGEN github-kommunikation nichts neu seit $T" >> $PROTOKOLL
fi
exit 0
