# Prüfung von tests/gruppe-nach-main.zsh bei Rot, ohne Netz, Claude und Thunderbird, in Wegwerf-Repos (Maintainer 22.12.2026):
#   - Frühmeldung (Lauf läuft noch, ein Job schon rot): erst das Ende des Laufs abwarten, dann rot-nebenzweig.sh
#   - ganze Gruppe zurück: Zweig <Gruppe>-zurueck landet auf origin (Refspec "${NEU}:refs/heads/…", nicht $NEU:r…)
# Attrappen: ci-warten.sh, ci-noetig.sh, ci-lauf-offen.sh, rot-nebenzweig.sh im Klon, gh in $HOME/.local/bin.
# Aufruf: zsh tests/gnm_rot_abwarten_test.zsh   → je Fall eine Zeile OK/FEHLER, Exitcode 1 bei einem Fehler
emulate -L zsh
HIER=${0:A:h}
T=$(mktemp -d) || exit 1
trap 'rm -rf $T' EXIT
FEHLER=0
ok() { print "OK      $1" }
fehler() { print "FEHLER  $1"; FEHLER=1 }
export GIT_AUTHOR_NAME=t GIT_AUTHOR_EMAIL=t@l GIT_COMMITTER_NAME=t GIT_COMMITTER_EMAIL=t@l
SEQ=$T/folge.txt; : > $SEQ
git init -q --bare -b main $T/origin.git
R=$T/repo; git clone -q $T/origin.git $R 2>/dev/null; git -C $R checkout -q -b main 2>/dev/null
mkdir -p $R/tests $T/home/.local/bin $T/nacht
# ci-warten.sh: Push-Lauf erst Frühmeldung (rot, läuft noch), beim nächsten Aufruf Ende rot; Windows grün
cat > $R/tests/ci-warten.sh <<EOF
if [[ \$1 == --windows ]]; then print "Windows-CI-Lauf 222 für x: grün nach 1 Min."; print windows >> $SEQ; exit 0; fi
if [[ ! -e $T/frueh-gemeldet ]]; then
  : > $T/frueh-gemeldet; print push-frueh >> $SEQ
  print "CI-Lauf 111 für x: rot (Frühmeldung: gescheitert: linux; der Lauf läuft noch zu Ende) (https://x)"; exit 1
fi
print push-ende >> $SEQ; print "CI-Lauf 111 für x: rot nach 30 Min. (https://x)"; exit 1
EOF
print 'exit 0' > $R/tests/ci-noetig.sh
print 'exit 0' > $R/tests/ci-lauf-offen.sh
print "print rnz >> $SEQ; print ZWEIFEL; exit 1" > $R/tests/rot-nebenzweig.sh
print 'exit 0' > $T/home/.local/bin/gh; chmod +x $T/home/.local/bin/gh
print a > $R/a.txt
git -C $R add -A; git -C $R commit -qm basis; git -C $R push -q origin main 2>/dev/null
git -C $R checkout -q -b pruef/gruppe-test-1
print b >> $R/a.txt; git -C $R commit -qam eintrag
git -C $R checkout -q main
: > $T/karten.tsv
HOME=$T/home HALO_NACHT_DIR=$T/nacht HALO_SPACES_REPO=$T/keins HALO_GNM_BOARD=true HALO_JETZT=2026-12-22T12:00+01:00 \
  HALO_RUHE_AB=23:00 CI_MAX=2 LOG=$T/gnm.log \
  zsh $HIER/gruppe-nach-main.zsh --karten $T/karten.tsv pruef/gruppe-test-1 $R > $T/aus.txt 2>&1
RC=$?
[[ $RC == 3 ]] && ok "ganze Gruppe zurück (Exitcode 3)" || { fehler "Exitcode $RC statt 3"; cat $T/aus.txt }
[[ "$(grep -v windows $SEQ | tr '\n' ' ')" == "push-frueh push-ende rnz " ]] \
  && ok "Frühmeldung: erst Ende des Laufs abgewartet, dann rot-nebenzweig.sh" \
  || fehler "Reihenfolge falsch: $(tr '\n' ' ' < $SEQ)"
git -C $T/origin.git rev-parse -q --verify refs/heads/pruef/gruppe-test-1-zurueck >/dev/null \
  && ok "Zweig pruef/gruppe-test-1-zurueck auf origin" || fehler "Zweig -zurueck fehlt auf origin"
grep -q 'Gruppe liegt auf pruef/gruppe-test-1-zurueck' $T/aus.txt \
  && ok "Zeile „Gruppe liegt auf …“" || fehler "keine Zeile „Gruppe liegt auf …“"
[[ $(git -C $T/origin.git show main:a.txt) == a ]] && ok "Rücknahme auf origin/main" || fehler "Rücknahme fehlt auf origin/main"
exit $FEHLER
