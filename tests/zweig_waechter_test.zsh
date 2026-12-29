#!/bin/zsh
# Prüfung von tests/zweig-waechter.sh (und seiner Anbindung im Morgenbrief) ohne Netz, ohne Claude, mit Wegwerf-Repos:
# ein bare-Repo als origin, ein Klon, Commits mit festen Zeiten. Jeder Fall hat eine Gegenprobe.
#   zsh tests/zweig_waechter_test.zsh    eine Zeile OK/FEHLER je Prüfung, Exitcode 1 bei einem Fehler
emulate -L zsh
HIER=${0:A:h}
W=$HIER/zweig-waechter.sh
T=$(mktemp -d); trap 'rm -rf $T' EXIT
export GIT_AUTHOR_NAME=t GIT_AUTHOR_EMAIL=t@t GIT_COMMITTER_NAME=t GIT_COMMITTER_EMAIL=t@t
FEHLER=0
pruefe() { if eval "$2" >/dev/null 2>&1; then print "OK      $1"; else print "FEHLER  $1"; FEHLER=1; fi }
JETZT=1797150900   # feste „Jetzt“-Zeit (Unix-Sekunden)
HEUTE=$(TZ=Europe/Vienna date -r $JETZT +%F)

neu() {   # frisches origin (bare), Klon R mit Start-Commit auf main, Nacht-/Berichte-Ordner mit Marke von gestern
  rm -rf $T/o.git $T/r $T/n $T/b $T/wt; mkdir -p $T/n $T/b
  git init -q --bare -b main $T/o.git; git clone -q $T/o.git $T/r 2>/dev/null; R=$T/r
  git -C $R checkout -q -b main 2>/dev/null
  c 200 start.txt "Start"; git -C $R push -q origin main
  print "2026-12-12 ok" > $T/n/zweig-waechter.lauf
}
c() {     # c <Stunden alt> <Datei> <Betreff> [<Repo>]: Commit mit Alter in Stunden
  local d="@$(( JETZT - $1 * 3600 )) +0100" r=${4:-$R}
  print -r -- "$3 $RANDOM" > $r/$2; git -C $r add $2
  GIT_AUTHOR_DATE=$d GIT_COMMITTER_DATE=$d git -C $r commit -qm "$3"
}
zweig() {   # zweig <name> <Stunden alt> <Datei> <Betreff>: Zweig von main, ein Commit, auf origin
  git -C $R checkout -q -b $1 main; c $2 $3 "$4"; git -C $R push -q origin $1:$1; git -C $R checkout -q main
}
lauf() { HALO_JETZT=$JETZT HALO_ZW_OHNE_FETCH=1 HALO_ZW_REPOS= HALO_NACHT_DIR=$T/n HALO_BERICHTE_DIR=$T/b zsh $W $R 2>&1 }
H() { cat $T/n/zweige-heute.txt }

# --- Meldung über 24 h, Gegenproben ---
neu; zweig pruef/alt 30 a.txt "Mail: alter Zweig"; zweig pruef/jung 5 j.txt "Mail: junger Zweig"
git -C $R branch -q -D pruef/alt pruef/jung   # nur die Fassungen auf origin bleiben
lauf >/dev/null
pruefe "über 24 h: Zweig auf origin wird gemeldet (Zweig, Anzahl, Betreff des ersten Commits)" 'H | grep -q "^INFO.Zweig pruef/alt: 1 Commit fehlt in main, 30 h alt, erster: Mail: alter Zweig (origin)"'
pruefe "Gegenprobe: Zweig unter 24 h wird nicht gemeldet" '! H | grep -q "pruef/jung"'
pruefe "über 24 h, unter 48 h: keine Sammelzeile NEON mehr (27.12.2026), kein Punkt für den Maintainer" '! H | grep -q "^NEON" && ! H | grep -q "^MAINTAINER"'
pruefe "Marke nach dem Lauf: heute ok" '[[ $(<$T/n/zweig-waechter.lauf) == "$HEUTE ok" ]]'

# --- schon in main per Patch-Gleichheit: nicht gemeldet ---
neu; git -C $R checkout -q -b pruef/gleich main; c 40 g.txt "Mail: gleich"; git -C $R push -q origin pruef/gleich
git -C $R checkout -q main; git -C $R cherry-pick pruef/gleich >/dev/null 2>&1; git -C $R push -q origin main
zweig pruef/anders 40 x.txt "Mail: anders"
lauf >/dev/null
pruefe "cherry-pick-gleich in main: nicht gemeldet" '! H | grep -q "pruef/gleich"'
pruefe "Gegenprobe: ein anderer Zweig derselben Lage wird gemeldet" 'H | grep -q "Zweig pruef/anders: 1 Commit fehlt"'

# --- Merge-Commits zählen nicht ---
neu; git -C $R checkout -q -b pruef/merge main; git -C $R checkout -q main; c 60 m.txt "Mail: Main weiter"; git -C $R push -q origin main
git -C $R checkout -q pruef/merge; GIT_COMMITTER_DATE="@$(( JETZT - 50 * 3600 )) +0100" git -C $R merge -q --no-ff -m "Merge main" main >/dev/null 2>&1
git -C $R push -q origin pruef/merge; git -C $R checkout -q main
zweig pruef/mit-commit 50 e.txt "Mail: eigener Commit"
lauf >/dev/null
pruefe "nur ein Merge-Commit: nicht gemeldet" '! H | grep -q "pruef/merge"'
pruefe "Gegenprobe: Zweig mit eigenem Commit wird gemeldet" 'H | grep -q "pruef/mit-commit"'

# --- Ausnahmen ---
neu; zweig pruef/x 30 x.txt "Mail: x"; SP=$(git -C $R rev-parse pruef/x)
printf 'pruef/x\t%s\tverworfen\tneon\t2026-12-13\n' $SP > $T/n/zweige-entschieden.tsv
lauf >/dev/null
pruefe "Ausnahme verworfen mit passender Spitze: nicht gemeldet" '! H | grep -q "pruef/x"'
git -C $R checkout -q pruef/x; c 29 x2.txt "Mail: x neu"; git -C $R push -q origin pruef/x; git -C $R checkout -q main
lauf >/dev/null
pruefe "Gegenprobe: neue Spitze, Ausnahme gilt nicht mehr, Zweig wird gemeldet" 'H | grep -q "Zweig pruef/x: 2 Commits fehlen"'
neu; zweig pruef/p 30 p.txt "Mail: p"; SP=$(git -C $R rev-parse pruef/p)
printf 'pruef/p\t%s\tgeplant bis 2026-12-20\tdirector\t2026-12-13\n' $SP > $T/n/zweige-entschieden.tsv
lauf >/dev/null
pruefe "Ausnahme geplant bis Datum in der Zukunft: nicht gemeldet" '! H | grep -q "pruef/p"'
printf 'pruef/p\t%s\tgeplant bis 2026-12-12\tdirector\t2026-12-01\n' $SP > $T/n/zweige-entschieden.tsv
lauf >/dev/null
pruefe "Gegenprobe: geplant bis gestern ist abgelaufen, Zweig wird gemeldet" 'H | grep -q "pruef/p"'
printf 'pruef/p\t%s\tgeplant bis %s\tdirector\t2026-12-13\n' $SP $HEUTE > $T/n/zweige-entschieden.tsv
lauf >/dev/null
pruefe "geplant bis heute: gilt noch (läuft erst danach ab)" '! H | grep -q "pruef/p"'

# --- über 48 h: Punkt für den Maintainer ---
neu; zweig pruef/uralt 60 u.txt "Mail: uralt"; zweig pruef/mittel 30 m.txt "Mail: mittel"
lauf >/dev/null
pruefe "über 48 h: Zeile MAINTAINER nennt den Zweig" 'H | grep -q "^MAINTAINER.*1 Zweig seit über 48 h unentschieden: pruef/uralt"'
pruefe "Gegenprobe: der 30-h-Zweig steht nicht in der MAINTAINER-Zeile" '! H | grep "^MAINTAINER" | grep -q "pruef/mittel"'

# --- Quellen: lokaler main, lokaler Zweig, Worktree, losgelöster Worktree ---
neu; c 30 lokal.txt "Mail: nur lokal auf main"
git -C $R branch -q pruef/nurlokal main~1; git -C $R checkout -q pruef/nurlokal; c 31 nl.txt "Mail: nur lokaler Zweig"; git -C $R checkout -q main
git -C $R worktree add -q -b wt-zweig $T/wt main~1 >/dev/null 2>&1; c 32 w.txt "Mail: im Worktree" $T/wt; git -C $T/wt checkout -q wt-zweig 2>/dev/null
git -C $R worktree add -q --detach $T/wt2 main~1 >/dev/null 2>&1; c 33 d.txt "Mail: losgelöst" $T/wt2
lauf >/dev/null
pruefe "ungepushte Commits auf lokalem main werden gefunden" 'H | grep -q "Zweig main: 1 Commit fehlt in main.*nur lokal auf main.*lokaler main, nicht gepusht"'
pruefe "lokaler Zweig ohne origin wird gefunden" 'H | grep -q "Zweig pruef/nurlokal: .*(lokal r)"'
pruefe "Zweig eines Worktrees wird gefunden (Quelle nennt den Worktree)" 'H | grep -q "Zweig wt-zweig: .*Worktree .*/wt)\$"'
pruefe "losgelöster Worktree wird gefunden" 'H | grep -q "Zweig (losgelöst: wt2): .*Worktree"'
pruefe "Gegenprobe: das Repo selbst taucht nicht als Worktree auf" '! H | grep "^INFO" | grep -q "Worktree $R"'
git -C $R worktree remove --force $T/wt2 2>/dev/null; git -C $R worktree remove --force $T/wt 2>/dev/null

# --- Doppelzählung (15.12.2026): zweite Arbeitskopie desselben Repos (Worktree) zählt nicht doppelt ---
# Ursache: ~/halo-tagesroutine ist ein verknüpfter Worktree von ~/halo-spaces und teilt dessen Zweige; der Schlüssel enthielt den Repo-Pfad.
neu; zweig pruef/doppel 30 dp.txt "Mail: doppelt"; git -C $R worktree add -q --detach $T/zwk main >/dev/null 2>&1
HALO_JETZT=$JETZT HALO_ZW_OHNE_FETCH=1 HALO_ZW_REPOS=$T/zwk HALO_NACHT_DIR=$T/n HALO_BERICHTE_DIR=$T/b zsh $W $R >$T/aus.txt 2>&1
pruefe "zweite Arbeitskopie desselben Repos: Zweig wird nur einmal gezählt" '[[ $(grep -c "^INFO.Zweig pruef/doppel:" $T/n/zweige-heute.txt) -eq 1 ]] && grep -q "1 Zweige mit fehlenden Änderungen" $T/aus.txt'
git -C $R worktree remove --force $T/zwk 2>/dev/null
git clone -q $T/o.git $T/r2 2>/dev/null; git -C $T/r2 checkout -q -b pruef/nur-r2 origin/main; c 30 r2.txt "Mail: nur im Klon" $T/r2
HALO_JETZT=$JETZT HALO_ZW_OHNE_FETCH=1 HALO_ZW_REPOS=$T/r2 HALO_NACHT_DIR=$T/n HALO_BERICHTE_DIR=$T/b zsh $W $R >/dev/null 2>&1
pruefe "Gegenprobe: ein unabhängiger Klon bleibt eigenes Repo (sein lokaler Zweig wird mitgezählt)" 'grep -q "^INFO.Zweig pruef/nur-r2:" $T/n/zweige-heute.txt'
rm -rf $T/r2

# --- je Name einmal, Unterzweige nicht melden (27.12.2026, Inhalt von 4321152b plus Fable-Datei Abschnitt 6 Punkt 4) ---
neu; zweig pruef/name 30 nm.txt "Mail: Name"; git -C $R checkout -q pruef/name; c 29 nm2.txt "Mail: Name lokal weiter"; git -C $R checkout -q main
lauf >$T/aus.txt
pruefe "gleicher Name lokal und auf origin mit verschiedener Spitze: eine Zeile, die Spitze mit mehr fehlenden Commits" '[[ $(H | grep -c "^INFO.Zweig pruef/name:") -eq 1 ]] && H | grep -q "Zweig pruef/name: 2 Commits fehlen" && grep -q "1 Zweige mit fehlenden" $T/aus.txt'
neu; zweig pruef/unter 40 un.txt "Mail: Unterzweig"; git -C $R checkout -q -b pruef/sammel pruef/unter; c 35 sa.txt "Mail: Sammel"; git -C $R push -q origin pruef/sammel; git -C $R checkout -q main
lauf >$T/aus.txt
pruefe "Unterzweig (Spitze im Sammelzweig) wird nicht gemeldet" '! H | grep -q "Zweig pruef/unter:" && grep -q "1 Unterzweige nicht gemeldet" $T/aus.txt'
pruefe "Gegenprobe: der Sammelzweig wird gemeldet" 'H | grep -q "Zweig pruef/sammel: 2 Commits fehlen"'

# --- Gegenprobe: sauberes Repo, nichts gemeldet ---
neu; lauf >/dev/null
pruefe "sauberes Repo: keine Zeilen, Marke ok" '[[ ! -s $T/n/zweige-heute.txt ]] && [[ $(<$T/n/zweig-waechter.lauf) == "$HEUTE ok" ]]'

# --- Erstlauf: Liste statt Brieflinien ---
neu; zweig pruef/a1 60 a1.txt "Mail: a1"; zweig pruef/a2 70 a2.txt "Mail: a2"; rm -f $T/n/zweig-waechter.lauf
lauf >/dev/null
pruefe "Erstlauf: Liste ~/halo-berichte/<Datum>-zweige.md mit Zweig, Anzahl, Alter, Betreff" 'grep -q "| pruef/a2 | 1 | 2 Tage | Mail: a2 | origin, lokal r |" $T/b/$HEUTE-zweige.md && grep -q "| pruef/a1 |" $T/b/$HEUTE-zweige.md'
pruefe "Erstlauf: im Morgenbrief nur ein Verweis, keine Zweigzeilen, kein Maintainer-Punkt" '[[ $(H | wc -l) -eq 1 ]] && H | grep -q "^INFO.Zweig-Wächter Erstlauf: 2 Zweige.*zweige.md" && ! H | grep -q "^MAINTAINER"'
lauf >/dev/null
pruefe "Gegenprobe: zweiter Lauf meldet normal (Zweigzeile, MAINTAINER)" 'H | grep -q "^INFO.Zweig pruef/a2:" && H | grep -q "^MAINTAINER"'
neu; for i in 1 2 3 4 5 6 7; do zweig pruef/v$i 30 v$i.txt "Mail: v$i"; done
lauf >/dev/null
pruefe "mehr als 5 Zweige: höchstens 5 Zeilen plus Verweis, Liste geschrieben" '[[ $(H | grep -c "^INFO.Zweig pruef/") -eq 5 ]] && H | grep -q "und 2 weitere Zweige" && [[ -s $T/b/$HEUTE-zweige.md ]]'

# --- nur lesen: nichts gelöscht, nichts verändert ---
neu; zweig pruef/lesen 60 l.txt "Mail: lesen"; V=$(git -C $R for-each-ref | md5)
lauf >/dev/null
pruefe "nur lesend: Zweige und Refs unverändert, origin unverändert" '[[ $(git -C $R for-each-ref | md5) == $V ]] && git -C $T/o.git rev-parse -q --verify refs/heads/pruef/lesen'

# --- Selbstüberwachung im Morgenbrief (trocken) ---
MB=$HIER/morgenbrief.sh
mb() {   # mb <Marke> → Ausgabe von morgenbrief --trocken, Nacht-Ordner $T/mbn
  rm -rf $T/mbn $T/mbb; mkdir -p $T/mbn $T/mbb $T/mbh
  print '{"items":[]}' > $T/mbn/board.json; print '[]' > $T/mbn/r.json; print '[]' > $T/mbn/ci.json
  [[ -n $1 ]] && print -r -- "$1" > $T/mbn/zweig-waechter.lauf
  [[ -r $T/n/zweige-heute.txt ]] && cp $T/n/zweige-heute.txt $T/mbn/zweige-heute.txt
  [[ -r $T/af.txt ]] && cp $T/af.txt $T/mbn/aufraeumen-frist.txt
  HOME=$T/mbh HALO_JETZT=2026-12-14T08:30:00+01:00 HALO_MB_BERICHTE=$T/mbb HALO_MB_NACHT=$T/mbn HALO_MB_HANDELN=$T/mbn/handeln.log \
  HALO_MB_HANDELN_SCHREIBEN=$T/mbh/h.log HALO_PAUSEN_DATEI=$T/mbn/p.txt HALO_VOLLDAMPF_DATEI=$T/mbn/v.txt HALO_TAGESROUTINE_CONF=$T/mbn/c.conf \
  HALO_MB_BOARD=$T/mbn/board.json HALO_MB_RELEASES=$T/mbn/r.json HALO_MB_CI=$T/mbn/ci.json HALO_MB_WINDOWS=keiner HALO_MB_UMBAU=nein \
  HALO_KONTINGENT_WOCHE=40 HALO_KONTINGENT_5H=5 HALO_MB_ZWEIGE_REPO=$T/kein-repo HALO_MB_AUSGABE=$T/mbb/b.md HALO_MB_ANMELDUNG=keine \
  HALO_BNR_STAND=$T/x HALO_ABN_FRAGEN=$T/x HALO_ABN_REST=$T/x HALO_AUF_FRAGEN=$T/x HALO_KONTINGENT_JSON=$T/x \
    zsh $MB --trocken 2>&1
  [[ -r $T/mbb/b.md ]] && cat $T/mbb/b.md
}
neu; zweig pruef/mb 60 mb.txt "Mail: im Brief"
lauf >/dev/null
HEUTE_MB=2026-12-14   # Tag des Briefs
OUT_OK=$(mb "$HEUTE_MB ok" 2>&1)
pruefe "Morgenbrief: Marke von heute, Zweigzeile erscheint" 'print -r -- $OUT_OK | grep -q "Zweig pruef/mb: 1 Commit fehlt"'
pruefe "Morgenbrief: Zeile MAINTAINER wird zu „Heute von dir“" 'print -r -- $OUT_OK | grep -q "Zu tun: 1 Zweig seit über 48 h unentschieden: pruef/mb"'
OUT_ALT=$(mb "2026-12-12 ok" 2>&1)
pruefe "Selbstüberwachung: Marke von gestern → Meldung „lief heute nicht“" 'print -r -- $OUT_ALT | grep -q "Zweig-Wächter: lief heute nicht (letzte Marke: 2026-12-12 ok)"'
pruefe "Selbstüberwachung: veraltete Marke bringt keine Zweigzeilen aus alter Datei" '! print -r -- $OUT_ALT | grep -q "Zweig pruef/mb:"'
OUT_AB=$(mb "$HEUTE_MB gestartet" 2>&1)
pruefe "Selbstüberwachung: Marke „gestartet“ → Meldung „abgebrochen“" 'print -r -- $OUT_AB | grep -q "Zweig-Wächter: heute abgebrochen"'
printf '%s\tAufräumen, Frist 7 Tage (lokal halo-spaces): bau/alt gelöscht, Bündel ~/halo-sicherung/zweige-frist-x.bundle\n2026-12-01\tAufräumen, Frist 7 Tage: bau/uralt gelöscht\n' $HEUTE_MB > $T/af.txt
OUT_AF=$(mb "$HEUTE_MB ok" 2>&1); rm -f $T/af.txt
pruefe "Morgenbrief: Frist-Zeile von aufraeumen.sh (heute) mit Namen und Bündel" 'print -r -- $OUT_AF | grep -q "Frist 7 Tage (lokal halo-spaces): bau/alt gelöscht, Bündel"'
pruefe "Gegenprobe: alte Frist-Zeile erscheint nicht mehr" '! print -r -- $OUT_AF | grep -q "bau/uralt"'
OUT_KEINE=$(mb "" 2>&1)
pruefe "Gegenprobe: Wächter nie eingerichtet (keine Marke) → keine Meldung" '! print -r -- $OUT_KEINE | grep -q "Zweig-Wächter"'

# --- nacht_sichern: Übergabe-Punkt (Vorfall 13.12.2026) ---
LOGF=$T/log; log() { print -r -- "$*" >> $LOGF }
source $HIER/nacht-sichern.zsh
neu; c 2 s.txt "Kalender: gesichert (QQz38)"; : > $T/ueb
nacht_sichern $R $T/ueb 2026-12-13
pruefe "nacht_sichern: Übergabe nennt „Sicherungszweig noch nicht in main“ mit Anzahl" 'grep -q "^- Sicherungszweig noch nicht in main: pruef/nacht-2026-12-13-.*, 1 Commits" $T/ueb'
pruefe "nacht_sichern: der Zweig liegt auf origin (nicht nur lokal verworfen)" 'git -C $T/o.git for-each-ref | grep -q "refs/heads/pruef/nacht-2026-12-13-"'
neu; : > $T/ueb; nacht_sichern $R $T/ueb 2026-12-13
pruefe "Gegenprobe: nichts vorne → kein Punkt" '[[ ! -s $T/ueb ]]'

print; (( FEHLER )) && print "FEHLER: mindestens eine Prüfung rot" || print "alles OK"
exit $FEHLER
