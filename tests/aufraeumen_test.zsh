#!/bin/zsh
# Logik-Test für tests/aufraeumen.sh in einem temporären Repo (kein Eingriff ins echte Repo, kein Netz,
# kein gh). Je Fall eine Zeile OK/FEHLER, Exitcode 0 nur bei Erfolg.
#   zsh tests/aufraeumen_test.zsh
emulate -L zsh
setopt extendedglob nullglob
SKRIPT=${0:A:h}/aufraeumen.sh
T=$(mktemp -d)
SCHLAEFER=
trap 'kill $SCHLAEFER 2>/dev/null; [[ -n $HALO_TEST_BEHALTEN ]] && print -r -- "behalten: $T" || rm -rf $T' EXIT
fehler=0
pruefe() {   # <Name> <Bedingung>
  if eval $2; then print -r -- "OK $1"; else print -r -- "FEHLER $1"; fehler=1; fi
}
alt() { find $1 -exec touch -h -t 202601010000 {} + }   # alles im Ordner auf 1.1.2026 setzen

export GIT_AUTHOR_NAME=Test GIT_AUTHOR_EMAIL=t@t GIT_COMMITTER_NAME=Test GIT_COMMITTER_EMAIL=t@t
git init -q --bare -b main $T/origin.git
git clone -q $T/origin.git $T/repo 2>/dev/null
R=$T/repo
cd $R
git checkout -q -b main 2>/dev/null
print 'dist/\n*.xpi\nvorschau-*.png\n.claude/worktrees/\nrepo.conf' > .gitignore
print 'repo=probe' > repo.conf
print a > a.txt
git add -A && git commit -qm start && git push -q origin main 2>/dev/null
W=$R/.claude/worktrees
mkdir -p $W
# 1 sauber, in main → weg
git worktree add -q -b worktree-agent-a1 $W/agent-a1 main
# 2 ungespeicherte Änderung → bleibt
git worktree add -q -b worktree-agent-a2 $W/agent-a2 main; print x >> $W/agent-a2/a.txt
# 3 Commit nur dort → bleibt
git worktree add -q -b worktree-agent-a3 $W/agent-a3 main; (cd $W/agent-a3 && print b > b.txt && git add b.txt && git commit -qm nur-hier)
# 4 nur erzeugte ignorierte Dateien → weg
git worktree add -q -b worktree-agent-a4 $W/agent-a4 main; mkdir $W/agent-a4/dist && print x > $W/agent-a4/dist/halo.xpi
# 5 ignorierte Datei, die nicht sicher ersetzbar ist → bleibt
git worktree add -q -b worktree-agent-a5 $W/agent-a5 main; print x > $W/agent-a5/vorschau-1.png
# 6 von lebendem Prozess gesperrt → bleibt
git worktree add -q -b worktree-agent-a6 $W/agent-a6 main; git worktree lock --reason "claude agent agent-a6 (pid $$ start x)" $W/agent-a6
# 7 Commit per Rebase/cherry-pick schon in main → Kopie weg, Zweig bleibt (git branch -d lehnt ab)
git worktree add -q -b worktree-agent-a7 $W/agent-a7 main; (cd $W/agent-a7 && print c > c.txt && git add c.txt && git commit -qm gepickt)
print d > d.txt && git add d.txt && git commit -qm vorher && git cherry-pick worktree-agent-a7 >/dev/null && git push -q origin main 2>/dev/null
(cd $W/agent-a7 && git reset -q --hard HEAD)    # Kopie bleibt auf dem eigenen Commit
# 8 sauber, aber frisch → bleibt
git worktree add -q -b worktree-agent-a8 $W/agent-a8 main
# 9 sauber, alt, aber Protokoll des Hilfsagenten frisch → bleibt
git worktree add -q -b worktree-agent-a9 $W/agent-a9 main
mkdir -p $T/proj/p/s1/subagents && print '{}' > $T/proj/p/s1/subagents/agent-a9.jsonl
# 10 sauber, alt, aber ein Prozess arbeitet darin → bleibt
git worktree add -q -b worktree-agent-a10 $W/agent-a10 main
(cd $W/agent-a10 && exec sleep 120) &
SCHLAEFER=$!
for n in 1 2 3 4 5 6 7 9 10; do alt $W/agent-a$n; done
# Worker des Auslastungswächters (~/halo-worker, Maintainer 19.11.2026)
WK=$T/worker; mkdir -p $WK
# w1 leer auf eigenem Zweig, repo.conf wie im Repo → weg, Zweig weg
git worktree add -q -b pruef/worker-w1 $WK/worker-w1 main; cp repo.conf $WK/worker-w1/
# w2 Commit per cherry-pick schon in main → weg, Zweig weg (-D)
git worktree add -q -b pruef/worker-w2 $WK/worker-w2 main; (cd $WK/worker-w2 && print e > e.txt && git add e.txt && git commit -qm w2)
# w3 eigener Commit nicht in main → bleibt
git worktree add -q -b pruef/worker-w3 $WK/worker-w3 main; (cd $WK/worker-w3 && print f > f.txt && git add f.txt && git commit -qm w3)
# w4 repo.conf anders als im Repo → bleibt
git worktree add -q -b pruef/worker-w4 $WK/worker-w4 main; print 'repo=anders' > $WK/worker-w4/repo.conf
# w5 ohne Zweig (neue Worker), leer → weg
git worktree add -q --detach $WK/worker-w5 main
# Zweige ohne Arbeitskopie: Worker-Zweig per cherry-pick in main → lokal und auf GitHub weg; anderer Präfix → bleibt
git branch pruef/worker-gepickt main; git branch pruef/anders-gepickt main
git worktree add -q $T/tmp-g pruef/worker-gepickt; (cd $T/tmp-g && print g > g.txt && git add g.txt && git commit -qm gepickt-g); git worktree remove $T/tmp-g
git worktree add -q $T/tmp-h pruef/anders-gepickt; (cd $T/tmp-h && print h > h.txt && git add h.txt && git commit -qm gepickt-h); git worktree remove $T/tmp-h
git cherry-pick pruef/worker-w2 pruef/worker-gepickt pruef/anders-gepickt >/dev/null && git push -q origin main 2>/dev/null
git push -q origin pruef/worker-gepickt pruef/worker-w3 2>/dev/null
for n in 1 2 3 4 5; do alt $WK/worker-w$n; done
# --- Umbau 27.12.2026 (Fable-Datei Abschnitt 6): jede Arbeitskopie, jeder Zweigname, drei Merkmale für „sicher“ ---
# F1 saubere, alte Kopie außerhalb der alten drei Ordner, Commit per cherry-pick in main → Kopie und Zweig weg
git worktree add -q -b pruef/wt-x $T/halo-wt-x main; (cd $T/halo-wt-x && print x1 > x1.txt && git add x1.txt && git commit -qm wt-x)
# F2 Zweig bau/y patch-gleich in main, ohne Kopie → gelöscht
git branch bau/y main; git worktree add -q $T/tmp-y bau/y; (cd $T/tmp-y && print y > y.txt && git add y.txt && git commit -qm y); git worktree remove $T/tmp-y
git cherry-pick pruef/wt-x bau/y >/dev/null && git push -q origin main 2>/dev/null
alt $T/halo-wt-x
# F3 origin/pruef/z Vorfahr von main, lokal in einer fremden Kopie mit Ungespeichertem → auf GitHub gelöscht, Kopie bleibt
git worktree add -q -b pruef/z $T/fremd main; print offen >> $T/fremd/a.txt; git push -q origin pruef/z 2>/dev/null
# F4 Unterzweig mit Spitze im Sammelzweig (beide mit eigenem Commit, Board-Zeile, damit die Frist nicht greift) → Unterzweig weg, Sammelzweig bleibt
git branch bau/unter main; git worktree add -q $T/tmp-u bau/unter; (cd $T/tmp-u && print u > u.txt && git add u.txt && git commit -qm "unter

Board: PVTI_offen, teilweise"); git worktree remove $T/tmp-u
git branch bau/sammel bau/unter; git worktree add -q $T/tmp-s bau/sammel; (cd $T/tmp-s && print s > s.txt && git add s.txt && git commit -qm "sammel

Board: PVTI_offen, teilweise"); git worktree remove $T/tmp-s
# gleiche Spitze zweimal (eigener Commit, Board-Zeile): genau einer bleibt
git branch bau/zwilling1 main; git worktree add -q $T/tmp-z bau/zwilling1; (cd $T/tmp-z && print zw > zw.txt && git add zw.txt && git commit -qm "zwilling

Board: PVTI_offen"); git worktree remove $T/tmp-z
git branch bau/zwilling2 bau/zwilling1
# Gegenprobe Blatt mit eigenem Commit und Board-Zeile → bleibt
git branch bau/blatt main; git worktree add -q $T/tmp-b bau/blatt; (cd $T/tmp-b && print bl > bl.txt && git add bl.txt && git commit -qm "blatt

Board: PVTI_zu"); git worktree remove $T/tmp-b
# …-zurueck, Vorfahr von main → bleibt
git branch pruef/gruppe-20261227-3-zurueck main
# zurückgenommen auf main: Kopie wie pruef/rot-… (cherry-pick -x über dem Revert), Eintrag offen → bleibt;
# Zweig auf dem zurückgenommenen Commit (Vorfahr), Eintrag zu → gelöscht
print r1 > r1.txt && git add r1.txt && git commit -qm "Mail: rot eins

Board: PVTI_offen" && R1=$(git rev-parse HEAD)
print r2 > r2.txt && git add r2.txt && git commit -qm "Mail: rot zwei

Board: PVTI_zu" && R2=$(git rev-parse HEAD) && git branch pruef/rot-2
git revert --no-edit $R1 >/dev/null && git revert --no-edit $R2 >/dev/null && git push -q origin main 2>/dev/null
git branch pruef/rot-1 main; git worktree add -q $T/tmp-r1 pruef/rot-1
(cd $T/tmp-r1 && git cherry-pick -x $R1 >/dev/null); git worktree remove $T/tmp-r1
# zurückgenommen, Zweig selbst Vorfahr von main (Spitze = zurückgenommener Commit), kein Board-Eintrag zuzuordnen → bleibt
print r3 > r3.txt && git add r3.txt && git commit -qm "Mail: rot drei" && git branch pruef/rot-vorfahr && git revert --no-edit HEAD >/dev/null && git push -q origin main 2>/dev/null
# Sperrtext am Board („wartet auf …“) nennt einen Zweig, der Vorfahr von main ist → gelöscht (Satz 4, 29.12.2026);
# termine.txt nennt den Zweig, Liste NIE → bleiben, obwohl Vorfahr von main
git branch pruef/gesperrt main; git branch pruef/termin main; git branch bau/h9kzs-20261120 main
# Satz 4 (29.12.2026): Board nennt den Zweig irgendwo im Text (nicht in „wartet auf“) mit Namen oder Commit; eigene
# Commits alt, ohne Board-Zeile (sonst Frist) → bleiben, lokal und auf GitHub
alt_commit() {   # <Zweig> <Datei> <Betreff> [<Basis>]
  git branch $1 ${4:-main}; git worktree add -q $T/tmp-n $1
  (cd $T/tmp-n && print $2 > $2.txt && git add $2.txt && GIT_COMMITTER_DATE=2026-01-01T00:00:00 git commit -qm "$3"); git worktree remove $T/tmp-n
}
alt_commit pruef/sammel-name n1 "Diagnose n1"
alt_commit pruef/sammel-commit n2 "Diagnose n2"; HC=$(git rev-parse --short=8 pruef/sammel-commit)
# Kette: genannter Zweig steckt in einem anderen (nicht genannten) Zweig → bleibt; der andere bleibt (eigener Commit, Board-Zeile)
alt_commit pruef/ketten-unter k1 "Diagnose k1"
alt_commit bau/ketten-ober k2 "Mail: k2

Board: PVTI_offen" pruef/ketten-unter
# Gegenprobe (Bauhinweis a): Board nennt nur einen Commit, der auf main liegt → zählt nicht, Frist greift
alt_commit bau/nennt-main-commit n3 "Diagnose n3"; HM=$(git rev-parse --short=9 main)
# Gegenprobe: genannter Commit per cherry-pick in main (Arbeit ganz in main) → trotz Nennung gelöscht
alt_commit bau/gepickt-genannt n4 "Diagnose n4"; HP=$(git rev-parse --short=10 bau/gepickt-genannt)
git cherry-pick bau/gepickt-genannt >/dev/null && git push -q origin main 2>/dev/null
git push -q origin pruef/sammel-name pruef/sammel-commit 2>/dev/null
# Frist: ohne Board-Zeile, Spitze alt → Bündel, dann gelöscht; mit Board-Zeile → bleibt
git branch bau/alt-ohne main; git worktree add -q $T/tmp-ao bau/alt-ohne
(cd $T/tmp-ao && print ao > ao.txt && git add ao.txt && GIT_COMMITTER_DATE=2026-01-01T00:00:00 git commit -qm "Diagnose alt"); git worktree remove $T/tmp-ao
git branch bau/alt-mit main; git worktree add -q $T/tmp-am bau/alt-mit
(cd $T/tmp-am && print am > am.txt && git add am.txt && GIT_COMMITTER_DATE=2026-01-01T00:00:00 git commit -qm "Mail: alt

Board: PVTI_zu"); git worktree remove $T/tmp-am
# Frist über Board-Zeilen (director 27.12.2026 abends): einer von zweien offen → bleibt; Kennung nicht zu finden → bleibt
git branch bau/alt-zwei main; git worktree add -q $T/tmp-a2 bau/alt-zwei
(cd $T/tmp-a2 && print z1 > z1.txt && git add z1.txt && GIT_COMMITTER_DATE=2026-01-01T00:00:00 git commit -qm "Mail: zwei a

Board: PVTI_zu" && print z2 > z2.txt && git add z2.txt && GIT_COMMITTER_DATE=2026-01-01T00:00:00 git commit -qm "Mail: zwei b

Board: PVTI_offen, teilweise"); git worktree remove $T/tmp-a2
git branch bau/alt-fremd main; git worktree add -q $T/tmp-af bau/alt-fremd
(cd $T/tmp-af && print af > af.txt && git add af.txt && GIT_COMMITTER_DATE=2026-01-01T00:00:00 git commit -qm "Mail: fremd

Board: PVTI_unbekannt"); git worktree remove $T/tmp-af
# zurückgenommen ohne Eintrag, Spitze alt (Vorfahr von main) → Frist mit Bündel
print ra > ra.txt && git add ra.txt && GIT_COMMITTER_DATE=2026-01-01T00:00:00 git commit -qm "Mail: rot alt" && git branch pruef/rot-alt && git revert --no-edit HEAD >/dev/null && git push -q origin main 2>/dev/null
git push -q origin bau/alt-ohne 2>/dev/null
# Zweige: lokal und auf GitHub
git branch pruef/fertig main
git branch claude/eigen worktree-agent-a3
git push -q origin main:pruef/fertig worktree-agent-a3:claude/eigen main:rest/offen-pr 2>/dev/null
git fetch -q origin
print rest/offen-pr > $T/prs
# Sperrdateien
mkdir $T/nacht
pid_tot=99999; while ps -p $pid_tot >/dev/null 2>&1; do pid_tot=$((pid_tot - 1)); done
print $pid_tot > $T/nacht/tot-alt.lock; touch -t 202601010000 $T/nacht/tot-alt.lock
print $pid_tot > $T/nacht/tot-jung.lock
print $$ > $T/nacht/lebt.lock; touch -t 202601010000 $T/nacht/lebt.lock

print -r -- '{"items":[{"id":"PVTI_offen","status":"Todo","title":"Mail: offen","body":"Aufwand: 3 · Modell: Sonnet · wartet auf pruef/gesperrt."},
 {"id":"PVTI_notiz","status":"In Progress","title":"Mail: Notiz","body":"Aufwand: 2 · Modell: Sonnet\nNotiz 28.12.: Stand liegt in (pruef/sammel-name), dazu pruef/ketten-unter.\nNotiz: committet '$HC', Basis '$HM'; gepickt '$HP'."}]}' > $T/board.json
print -r -- "2026-12-30T10:00+01:00	neon	pruef/termin übernehmen	director		" > $T/termine.txt
# Reflog altern (sonst gilt jeder Zweig als „in den letzten 24 Stunden bewegt“); danach ein frischer Zweig als Gegenprobe
for f in $(find $R/.git/logs -type f); do sed -E -i '' 's/> [0-9]{9,10} ([+-][0-9]{4})/> 1767225600 \1/' $f; done
git branch pruef/jung main
mkdir -p $T/sich
export HALO_NACHT_DIR=$T/nacht HALO_CLAUDE_PROJEKTE=$T/proj HALO_AUFR_PRS=$T/prs LOG=$T/log HALO_AUFR_KLON= HALO_AUFR_TAGESROUTINE=$T/keine
print -r -- "2026-12-01 | PVTI_zu | Bug | Mail: zu | -" > $T/archiv.md
export HALO_AUFR_ARCHIV=$T/archiv.md
export HALO_AUFR_BOARD=$T/board.json HALO_TERMINE=$T/termine.txt HALO_AUFR_SICHERUNG=$T/sich
vorher=$(git -C $R worktree list | wc -l)
TR=$(zsh $SKRIPT --trocken --liste $T/probe.tsv $R 2>&1)
pruefe "Probelauf: nichts entfernt" '[[ $(git -C $R worktree list | wc -l) == $vorher && -e $T/nacht/tot-alt.lock && ! -e $LOG ]]'
pruefe "Probelauf: listet Kopie 1" '[[ $TR == *"Arbeitskopie "*agent-a1* ]]'
AUS=$(HALO_AUFR_FRIST_AB=0 zsh $SKRIPT --liste $T/liste.tsv $R 2>&1)
pruefe "Kopie ohne Änderungen → entfernt, Zweig gelöscht" '[[ ! -d $W/agent-a1 ]] && ! git -C $R rev-parse -q --verify worktree-agent-a1 >/dev/null'
pruefe "Kopie mit ungespeicherter Änderung → bleibt" '[[ -d $W/agent-a2 && $AUS == *agent-a2:\ ungespeichert* ]]'
pruefe "Kopie, deren Commit auch in claude/eigen steckt → entfernt, ihr Zweig bleibt" '[[ ! -d $W/agent-a3 ]] && git -C $R rev-parse -q --verify worktree-agent-a3 >/dev/null'
pruefe "Kopie nur mit erzeugten ignorierten Dateien → entfernt" '[[ ! -d $W/agent-a4 ]]'
pruefe "Kopie mit nicht ersetzbarer ignorierter Datei → bleibt" '[[ -d $W/agent-a5 && $AUS == *vorschau-1.png* ]]'
pruefe "Kopie gesperrt von lebendem Prozess → bleibt" '[[ -d $W/agent-a6 && $AUS == *"laufendem Prozess $$"* ]]'
pruefe "Kopie mit gepicktem Commit → entfernt, Zweig gelöscht (patch-gleich)" '[[ ! -d $W/agent-a7 ]] && ! git -C $R rev-parse -q --verify worktree-agent-a7 >/dev/null'
pruefe "frische Kopie → bleibt" '[[ -d $W/agent-a8 && $AUS == *agent-a8:\ Änderung\ jünger* ]]'
pruefe "frisches Protokoll des Hilfsagenten → bleibt" '[[ -d $W/agent-a9 && $AUS == *agent-a9:\ Hilfsagent* ]]'
pruefe "Prozess arbeitet in der Kopie → bleibt" '[[ -d $W/agent-a10 && $AUS == *agent-a10:\ ein\ Prozess* ]]'
pruefe "tote alte Sperrdatei → entfernt" '[[ ! -e $T/nacht/tot-alt.lock ]]'
pruefe "tote junge Sperrdatei → bleibt" '[[ -e $T/nacht/tot-jung.lock ]]'
pruefe "Sperrdatei lebender Prozess → bleibt" '[[ -e $T/nacht/lebt.lock ]]'
pruefe "lokaler Zweig in main → gelöscht" '! git -C $R rev-parse -q --verify pruef/fertig >/dev/null'
pruefe "lokaler Zweig mit Spitze in bleibendem Zweig (worktree-agent-a3) → gelöscht" '! git -C $R rev-parse -q --verify claude/eigen >/dev/null && grep -q "claude/eigen.weg.sicher: Spitze steckt in anderem Zweig.worktree-agent-a3" $T/liste.tsv'
pruefe "GitHub-Zweig in main → gelöscht" '! git -C $T/origin.git rev-parse -q --verify pruef/fertig >/dev/null'
pruefe "GitHub-Zweig mit eigenem Commit → bleibt" 'git -C $T/origin.git rev-parse -q --verify claude/eigen >/dev/null'
pruefe "GitHub-Zweig mit offenem Pull Request → bleibt" 'git -C $T/origin.git rev-parse -q --verify rest/offen-pr >/dev/null'
pruefe "Protokoll: eine Zeile je Entfernung" '(( $(grep -c "AUFRÄUMEN entfernt" $LOG) == $(print -r -- $AUS | sed -n "/^Aufgeräumt/,/^Rest/p" | grep -c "^- ") ))'
 ist() { git -C $R rev-parse -q --verify $1 >/dev/null }
pruefe "Probelauf: listet leere Worker-Kopie" '[[ $TR == *"Arbeitskopie "*worker-w1* ]]'
pruefe "Worker: leere Kopie (repo.conf wie im Repo) → entfernt, Zweig gelöscht" '[[ ! -d $WK/worker-w1 ]] && ! ist pruef/worker-w1'
pruefe "Worker: Commit per cherry-pick in main → entfernt, Zweig gelöscht (Patch-Vergleich)" '[[ ! -d $WK/worker-w2 ]] && ! ist pruef/worker-w2 && grep -q "pruef/worker-w2.weg.sicher" $T/liste.tsv'
pruefe "Worker: eigener Commit nur dort (und gleichnamig auf GitHub) → Kopie bleibt" '[[ -d $WK/worker-w3 ]] && ist pruef/worker-w3 && grep -q "worker-w3.bleibt.Arbeit nicht in main" $T/liste.tsv'
pruefe "Worker: repo.conf anders als im Repo → bleibt" '[[ -d $WK/worker-w4 && $AUS == *worker-w4:\ ignorierte\ Datei*repo.conf* ]]'
pruefe "Worker: Kopie ohne Zweig, leer → entfernt" '[[ ! -d $WK/worker-w5 ]]'
pruefe "Worker-Zweig ohne Kopie, per cherry-pick in main → lokal gelöscht" '! ist pruef/worker-gepickt'
pruefe "Worker-Zweig auf GitHub, per cherry-pick in main → gelöscht" '! git -C $T/origin.git rev-parse -q --verify pruef/worker-gepickt >/dev/null'
pruefe "Worker-Zweig auf GitHub mit eigenem Commit → bleibt" 'git -C $T/origin.git rev-parse -q --verify pruef/worker-w3 >/dev/null'
pruefe "anderer Präfix per cherry-pick in main → gelöscht (patch-gleich zählt für jeden Namen; Erwartung umgedreht 27.12.2026)" '! ist pruef/anders-gepickt'
G() { git -C $T/origin.git rev-parse -q --verify $1 >/dev/null }
pruefe "F1 saubere alte Kopie außerhalb der alten Ordner, Commit gepickt → Kopie und Zweig weg" '[[ ! -d $T/halo-wt-x ]] && ! ist pruef/wt-x'
pruefe "F2 bau/y patch-gleich ohne Kopie → gelöscht" '! ist bau/y'
pruefe "F3 origin/pruef/z Vorfahr, lokal in fremder Kopie → auf GitHub gelöscht, Kopie und lokaler Zweig bleiben" '! G pruef/z && [[ -d $T/fremd ]] && ist pruef/z'
pruefe "F4 Unterzweig mit Spitze im Sammelzweig → Unterzweig weg, Sammelzweig bleibt" '! ist bau/unter && ist bau/sammel'
pruefe "gleiche Spitze zweimal → genau einer bleibt" '(( $(git -C $R for-each-ref refs/heads/bau/zwilling1 refs/heads/bau/zwilling2 | wc -l) == 1 ))'
pruefe "Blatt mit eigenem Commit → bleibt" 'ist bau/blatt'
pruefe "…-zurueck → bleibt" 'ist pruef/gruppe-20261227-3-zurueck'
pruefe "zurückgenommen, Board-Eintrag offen → bleibt" 'ist pruef/rot-1 && grep -q "pruef/rot-1.bleibt.zurückgenommen, Board-Eintrag PVTI_offen offen" $T/liste.tsv'
pruefe "zurückgenommen, Vorfahr, Board-Eintrag zu → gelöscht" '! ist pruef/rot-2'
pruefe "zurückgenommen ohne Eintrag, vor der Frist → bleibt" 'ist pruef/rot-vorfahr && grep -q "pruef/rot-vorfahr.bleibt.zurückgenommen, kein Board-Eintrag zuzuordnen (Frist" $T/liste.tsv'
pruefe "zurückgenommen ohne Eintrag, nach der Frist → Bündel, gelöscht (auch als Vorfahr)" '! ist pruef/rot-alt && grep -q "pruef/rot-alt.weg.Frist" $T/liste.tsv && grep -q "pruef/rot-alt" $T/sich/zweige-frist-*-repo-spitzen.tsv'
pruefe "Sperrtext am Board nennt Zweig, der Vorfahr von main ist → gelöscht (Satz 4, Erwartung umgedreht 29.12.2026)" '! ist pruef/gesperrt && grep -q "pruef/gesperrt.weg.sicher: Vorfahr von main (trotz Nennung)" $T/liste.tsv'
pruefe "Satz 4: Name nur in einer Notiz (ohne „wartet auf“), Arbeit nicht in main, Frist fällig → bleibt" 'ist pruef/sammel-name && grep -q "pruef/sammel-name.bleibt.genannt: Board, Name in PVTI_notiz" $T/liste.tsv'
pruefe "Satz 4: nur ein Commit des Zweigs genannt, nicht auf main → bleibt" 'ist pruef/sammel-commit && grep -q "pruef/sammel-commit.bleibt.genannt: Board, Commit $HC" $T/liste.tsv'
pruefe "Satz 4: genannte Zweige auch auf GitHub → bleiben" 'G pruef/sammel-name && G pruef/sammel-commit'
pruefe "Satz 4: genannter Zweig steckt in anderem Zweig → bleibt, der andere auch" 'ist pruef/ketten-unter && ist bau/ketten-ober && ! grep -q "pruef/ketten-unter.weg" $T/liste.tsv'
pruefe "Gegenprobe: genannter Commit liegt auf main → zählt nicht, Frist greift" '! ist bau/nennt-main-commit && grep -q "bau/nennt-main-commit.weg.Frist: ohne Board-Zeile" $T/liste.tsv'
pruefe "Gegenprobe: genannter Commit per cherry-pick in main → trotz Nennung gelöscht" '! ist bau/gepickt-genannt && grep -q "bau/gepickt-genannt.weg.sicher: patch-gleich in main (trotz Nennung)" $T/liste.tsv'
pruefe "Probelauf: genannte Zweige nicht unter „weg“" '! grep -qE "(pruef/sammel-name|pruef/sammel-commit|pruef/ketten-unter).weg" $T/probe.tsv'
pruefe "termine.txt nennt den Zweig → bleibt" 'ist pruef/termin'
pruefe "Liste NIE (bau/h9kzs-20261120) → bleibt" 'ist bau/h9kzs-20261120'
pruefe "in den letzten 24 Stunden bewegt → bleibt" 'ist pruef/jung'
pruefe "Frist: Probelauf vor dem 4.1. (Frist ab 28.12.) → nichts unter Frist" '! grep -q "bau/alt-ohne.weg" $T/probe.tsv'
b=($T/sich/zweige-frist-*-repo.bundle)
pruefe "Frist: ohne Board-Zeile, alt → Bündel lesbar, dann lokal gelöscht" '(( $#b == 1 )) && git -C $R bundle verify $b[1] >/dev/null 2>&1 && ! ist bau/alt-ohne && grep -q "bau/alt-ohne" ${b[1]%.bundle}-spitzen.tsv'
pruefe "Frist: auch auf GitHub mit eigenem Bündel" '! G bau/alt-ohne && [[ -n $(print $T/sich/zweige-frist-*-github.bundle) ]]'
pruefe "Frist: Zeile für den Morgenbrief mit Namen und Bündel" 'grep -q "bau/alt-ohne gelöscht, Bündel .*zweige-frist" $T/nacht/aufraeumen-frist.txt'
pruefe "Frist: alle Einträge der Board-Zeilen Done (im Archiv) → Bündel, gelöscht" '! ist bau/alt-mit && grep -q "bau/alt-mit.weg.Frist: kein Board-Eintrag mehr offen" $T/liste.tsv'
pruefe "Frist: einer von zwei Einträgen offen → bleibt" 'ist bau/alt-zwei && grep -q "bau/alt-zwei.bleibt.*PVTI_offen offen" $T/liste.tsv'
pruefe "Frist: Kennung weder offen noch im Archiv → zählt als offen, bleibt" 'ist bau/alt-fremd'
git -C $R branch pruef/board-weg main; f=$R/.git/logs/refs/heads/pruef/board-weg; sed -E -i '' 's/> [0-9]{9,10} ([+-][0-9]{4})/> 1767225600 \1/' $f
AUS2=$(HALO_AUFR_BOARD=$T/fehlt.json zsh $SKRIPT $R 2>&1)
pruefe "Board nicht lesbar → kein Zweig gelöscht, eine Protokollzeile" 'ist pruef/board-weg && (( $(grep -c "Board nicht lesbar" $LOG) == 1 )) && [[ $AUS2 == *"Board nicht lesbar"* ]]'
pruefe "Arbeitsbaum von main unverändert" '[[ -z $(git -C $R status --porcelain) ]]'
(( fehler )) && { print -r -- "--- Ausgabe ---"; print -r -- $AUS }
exit $fehler
