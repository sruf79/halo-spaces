#!/bin/zsh
# Prüfung des Stand-Abgleichs ohne Claude (tests/board-stand.zsh) im Wegwerf-Ordner: eigenes Git-Repo mit festen Commit-Daten,
# Board als JSON-Datei, Attrappe statt board.sh (schreibt nur Aufrufe mit), kein Netz, nichts in ~/halo-nacht, uhrzeitunabhängig.
# Aufruf: zsh tests/board_stand_test.zsh   → je Fall eine Zeile OK/FEHLER, Exitcode 1 bei einem Fehler
emulate -L zsh
HIER=${0:A:h}
T=$(mktemp -d) || exit 1
trap 'rm -rf $T' EXIT
FEHLER=0
ok() { if eval "$2"; then print -r -- "OK      $1"; else print -r -- "FEHLER  $1"; FEHLER=1; fi }
N=$T/nacht R=$T/repo
mkdir -p $N $R
git -C $R init -q -b main && git -C $R config user.email t@t && git -C $R config user.name t
c() { GIT_COMMITTER_DATE="$1T12:00:00+01:00" GIT_AUTHOR_DATE="$1T12:00:00+01:00" git -C $R commit -q --allow-empty -m "$2"; git -C $R rev-parse --short=7 HEAD }
h1=$(c 2026-12-01 "Mail: eins"); git -C $R tag v3.44.0
h2=$(c 2026-12-05 "Mail: zwei")
git -C $R checkout -q -b neben; h3=$(c 2026-12-06 "Mail: nur auf dem Nebenzweig"); git -C $R checkout -q main
lang=$(printf 'x%.0s' {1..5100})
cat > $T/board.json <<E
{"items":[
 {"id":"PVTI_aaaaA","status":"Todo","title":"Mail: zwei Commits","body":"Soll.\n\ncommittet $h1, wartet auf Push/CI\n\nnoch $h2"},
 {"id":"PVTI_bbbbB","status":"Todo","title":"Mail: Release","body":"Fix $h1 (Lauf 48835604704)"},
 {"id":"PVTI_ccccC","status":"Todo","title":"Mail: Nebenzweig","body":"auf pruef/x: $h3"},
 {"id":"PVTI_ddddD","status":"Todo","title":"Mail: ohne Commit","body":"Lauf 48835604704, Version 3.44.0, Wort defaced"},
 {"id":"PVTI_eeeeE","status":"Todo","title":"Mail: Hand","body":"Stand 01.12.2026: von Hand, offen: Punkt 2\n\nFix $h2"},
 {"id":"PVTI_ffffF","status":"Todo","title":"Mail: schon aktuell","body":"Stand 10.12.2026: neuester Commit $h1 auf main seit 3.44.0 [Abgleich]\n\nFix $h1"},
 {"id":"PVTI_ggggG","status":"In Progress","statusSeit":"2026-11-01T10:00:00Z","title":"Ablauf: bis 3.12. fertig (3.4.0)","body":"$lang"},
 {"id":"PVTI_hhhhH","status":"Todo","title":"Kalender: Abnahme","body":"Fix $h1, zur Abnahme designer\n\nRest: Farbe"},
 {"id":"PVTI_iiiiI","status":"In Progress","statusSeit":"2026-12-18T10:00:00Z","title":"Mail: frisch 24.12.","body":"neu"}
]}
E
cat > $T/attrappe.zsh <<'E'
#!/bin/zsh
print -r -- "$*" >> $HALO_TEST_SCHREIB
E
export HALO_TEST_SCHREIB=$T/schreib.txt
lauf() {
  : > $T/schreib.txt
  HALO_BS_NACHT=$N HALO_BS_REPO=$R HALO_BS_BOARD=$T/board.json HALO_BS_HEUTE=2026-12-20 HALO_BS_MAIN=main \
    HALO_BS_BOARD_CMD="zsh $T/attrappe.zsh" zsh $HIER/board-stand.zsh "$@" > $T/out.txt 2>$T/err.txt
  RC=$?
}
geschrieben() { grep -F "stand $1 " $T/schreib.txt | cut -d' ' -f3- }
lauf
ok "Lauf: Exitcode 0, letzte Zeile Protokoll" '(( RC == 0 )) && [[ $(tail -1 $T/out.txt) == "PROTOKOLL: Stand-Abgleich 2026-12-20: "* ]]'
ok "zwei Commits auf main, neuester nach dem Release: Zeile nennt Anzahl, neuesten Hash, „in keinem Release“" '[[ $(geschrieben PVTI_aaaaA) == "2 Commits auf main, neuester Commit $h2 auf main in keinem Release [Abgleich]" ]]'
ok "Commit in Release: „auf main seit 3.44.0“, Lauf-Nummer (nur Ziffern) zählt nicht" '[[ $(geschrieben PVTI_bbbbB) == "neuester Commit $h1 auf main seit 3.44.0 [Abgleich]" ]]'
ok "Commit nur auf Nebenzweig: „kein Commit auf main; nicht auf main: <Hash>“" '[[ $(geschrieben PVTI_ccccC) == "kein Commit auf main; nicht auf main: $h3 [Abgleich]" ]]'
ok "nie „erledigt“ in einer Stand-Zeile" '! grep -qi erledigt $T/schreib.txt'
ok "Gegenprobe: ohne Commit-Kennung (Lauf-Nummer, Version, Hex-Wort) keine Stand-Zeile" '[[ -z $(geschrieben PVTI_ddddD) ]]'
ok "Stand-Zeile von Hand bleibt (nicht überschrieben)" '[[ -z $(geschrieben PVTI_eeeeE) ]]'
ok "Gegenprobe: gleiche eigene Zeile schon oben → nichts geschrieben" '[[ -z $(geschrieben PVTI_ffffF) ]]'
ok "Rest und offene Abnahme stehen in der Zeile" '[[ $(geschrieben PVTI_hhhhH) == "neuester Commit $h1 auf main seit 3.44.0; Rest offen; Abnahme offen [Abgleich]" ]]'
ok "genau 4 Schreibaufrufe, alle „stand“" '(( $(wc -l < $T/schreib.txt) == 4 )) && ! grep -qv "^stand PVTI_" $T/schreib.txt'
A=$N/board-auffaellig.txt
ok "auffällig: In Progress seit über 14 Tagen ohne Commit auf main" 'grep -q "^PVTI_ggggG	.*In Progress seit 2026-11-01 ohne Commit auf main" $A'
ok "auffällig: Datum im Titel abgelaufen (3.12.), Versionsnummer 3.4.0 kein Datum" 'grep -q "^PVTI_ggggG	.*Datum im Titel abgelaufen (3.12.)" $A && ! grep -q "abgelaufen (3.4." $A'
ok "auffällig: Text über 5000 Zeichen" 'grep -q "^PVTI_ggggG	.*Text über 5000 Zeichen" $A'
ok "auffällig: Abnahme wartet seit über 3 Tagen" 'grep -q "^PVTI_hhhhH	Abnahme wartet seit über 3 Tagen ($h1)" $A'
ok "auffällig: Stand-Zeile von Hand älter als der neueste Commit" 'grep -q "^PVTI_eeeeE	Stand-Zeile von Hand veraltet" $A'
ok "Gegenprobe: frisch In Progress, Datum im Titel in der Zukunft, kurzer Text → nicht auffällig" '! grep -q PVTI_iiiiI $A && ! grep -q PVTI_bbbbB $A'
ok "Protokoll nennt Einträge, geschriebene Zeilen, Auffällige" 'grep -q "6 Einträge mit Commit-Kennung, 4 Stand-Zeile(n) geschrieben, 3 auffällig" $T/out.txt'
lauf --trocken
ok "--trocken: nichts ans Board, Ausgabe „würde“" '[[ ! -s $T/schreib.txt ]] && (( $(grep -c "^würde: " $T/out.txt) == 4 ))'
print -r -- abc > $N/board-stand.main
HALO_BS_REMOTE_SHA=abc lauf --wenn-neu
ok "--wenn-neu, main unverändert: still, nichts geschrieben" '(( RC == 0 )) && [[ ! -s $T/out.txt && ! -s $T/schreib.txt ]]'
HALO_BS_REMOTE_SHA=def lauf --wenn-neu
ok "--wenn-neu, main neu: Abgleich läuft und merkt sich den Stand" '(( $(wc -l < $T/schreib.txt) == 4 )) && [[ $(<$N/board-stand.main) == def ]]'
print -r -- '{"kaputt":1}' > $T/kaputt.json
: > $T/schreib.txt; cp $A $T/a.vorher
HALO_BS_NACHT=$N HALO_BS_REPO=$R HALO_BS_BOARD=$T/kaputt.json HALO_BS_HEUTE=2026-12-20 HALO_BS_BOARD_CMD="zsh $T/attrappe.zsh" zsh $HIER/board-stand.zsh > $T/out.txt 2>&1; RC=$?
ok "Board nicht lesbar: Exitcode 2, nichts geschrieben, Auffällig-Datei unverändert" '(( RC == 2 )) && [[ ! -s $T/schreib.txt ]] && cmp -s $A $T/a.vorher && grep -q "nicht lesbar" $T/out.txt'
ok "täglich: morgenbrief.sh ruft board_stand mit Repo und Grenze" 'grep -q "^board_stand || true" $HIER/morgenbrief.sh && grep -q "HALO_BS_REPO=\$REPO" $HIER/morgenbrief.sh'
ok "nach jedem Push: Leitstand ruft board-stand.zsh --wenn-neu im Hintergrund" 'grep -q "board-stand.zsh --wenn-neu \$REPO" $HIER/leitstand-status.zsh'
exit $FEHLER
