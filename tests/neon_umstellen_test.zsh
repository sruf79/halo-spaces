#!/bin/zsh
# Prüfung von tests/neon-umstellen.sh ohne echten Dienst, im Wegwerf-Ordner: HOME, Dienst-Datei,
# Sicherungen und Stand-Datei liegen im Wegwerf-Ordner, launchctl und pgrep sind Ersatzskripte,
# die nur mitschreiben. Der echte Dienst at.halo-spaces.remote-control bleibt unberührt.
# Aufruf: zsh tests/neon_umstellen_test.zsh   → je Fall eine Zeile OK/FEHLER, Exitcode 1 bei einem Fehler
emulate -L zsh
HIER=${0:A:h}
T=$(mktemp -d) || exit 1
trap 'rm -rf $T' EXIT
FEHLER=0
ok() { print "OK      $1" }
fehler() { print "FEHLER  $1"; FEHLER=1 }
pruefe() { # <Name> <Bedingung>
  local n=$1; shift
  if eval "$@" >/dev/null 2>&1; then ok $n; else fehler $n; fi
}
LABEL=at.halo-spaces.remote-control
mkdir -p $T/bin
# launchctl-Ersatz: schreibt jeden Aufruf mit, „print“ findet keinen Dienst
cat > $T/bin/launchctl <<'E'
#!/bin/zsh
print -r -- "$*" >> $T_DIR/launchctl.args
[[ $1 == print ]] && exit 113
exit 0
E
# pgrep-Ersatz: keine CI (Runner.Worker) auf diesem Rechner
print -r -- $'#!/bin/zsh\nexit 1' > $T/bin/pgrep
chmod +x $T/bin/launchctl $T/bin/pgrep
export T_DIR=$T PATH=$T/bin:$PATH
# Sicherheitsgurt: ohne Ersatz-launchctl im PATH läuft kein Fall (sonst träfe es den echten Dienst)
[[ $(command -v launchctl) == $T/bin/launchctl ]] || { print "FEHLER  launchctl-Ersatz nicht im PATH, Abbruch"; exit 1 }

plist() { # <Datei> [tmux]: Dienst-Datei wie von tests/mac-mini-setup.sh, mit oder ohne HALO_RC_ART=tmux
  local art=; [[ -n $2 ]] && art="    <key>HALO_RC_ART</key><string>tmux</string>"
  cat > $1 <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>$LABEL</string>
  <key>EnvironmentVariables</key>
  <dict>
$art
    <key>PATH</key><string>/usr/bin:/bin</string>
  </dict>
</dict>
</plist>
EOF
}
neu() { # frische Umgebung: neon läuft in tmux, Sicherung der alten Dienst-Datei (ohne tmux) liegt vor
  rm -rf $T/home $T/sich $T/stand $T/launchctl.args
  mkdir -p $T/home/halo-nacht $T/home/Library/LaunchAgents $T/sich/2026-12-07-neon-umstellen $T/stand
  export HOME=$T/home HALO_NU_PLIST=$T/home/Library/LaunchAgents/$LABEL.plist HALO_NU_SICHERUNG=$T/sich \
    HALO_NEON_STAND=$T/stand
  plist $HALO_NU_PLIST tmux
  plist $T/sich/2026-12-07-neon-umstellen/$LABEL.plist
}
sperre() { print $$ > $T/home/halo-nacht/tagesroutine.lock }   # Tagesroutine läuft (lebende PID)
lauf() { zsh $HIER/neon-umstellen.sh "$@" >$T/aus 2>&1; print $? > $T/rc }
rc() { [[ $(<$T/rc) == $1 ]] }
art() { plutil -extract EnvironmentVariables.HALO_RC_ART raw -o - $HALO_NU_PLIST 2>/dev/null }
geladen() { # wartet bis zu 10 s auf das losgelöste Neuladen (bootout, bootstrap) im Ersatz-launchctl
  local i
  for i in {1..50}; do   # feste Pause nur als Abfragetakt, das Skript lädt nach 3 s neu
    grep -q "^bootstrap " $T/launchctl.args 2>/dev/null && return 0
    sleep 0.2
  done
  return 1
}

# Rückweg immer (Maintainer 6.12.2026, ENTSCHEIDUNGEN.md S14): --zurueck --jetzt ohne Vorprüfung
neu; sperre
lauf --zurueck --jetzt
pruefe "Rückweg: läuft trotz Tagesroutine durch (Exitcode 0)" 'rc 0'
pruefe "Rückweg: Dienst-Datei ist die Sicherung (ohne tmux)" '[[ -z $(art) ]] && cmp -s $HALO_NU_PLIST $T/sich/2026-12-07-neon-umstellen/$LABEL.plist'
pruefe "Rückweg: nennt den Grund als Hinweis, nicht als Abbruch" 'grep -q "HINWEIS: die Tagesroutine läuft" $T/aus && ! grep -q "ABBRUCH" $T/aus'
pruefe "Rückweg: Dienst neu geladen (bootout, dann bootstrap)" 'geladen && grep -q "^bootout gui/" $T/launchctl.args'

# --zurueck --trocken bleibt streng
neu; sperre
lauf --zurueck --trocken
pruefe "Rückweg trocken: Vorprüfung meldet Abbruch (Exitcode 3)" 'rc 3 && grep -q "ABBRUCH: die Tagesroutine läuft" $T/aus'
pruefe "Rückweg trocken: Dienst-Datei unverändert" '[[ $(art) == tmux ]]'

# Umstellen auf tmux bleibt streng geprüft
neu; plist $HALO_NU_PLIST; sperre
lauf --jetzt
pruefe "Umstellung: Tagesroutine blockiert --jetzt (Exitcode 3)" 'rc 3 && grep -q "ABGEBROCHEN: Vorprüfung" $T/aus'
pruefe "Umstellung blockiert: nichts geändert, kein launchctl außer print" '[[ -z $(art) ]] && ! grep -qv "^print " $T/launchctl.args'
neu; plist $HALO_NU_PLIST; sperre
lauf --trocken
pruefe "Umstellung trocken: Vorprüfung meldet Abbruch (Exitcode 3)" 'rc 3 && grep -q "ABBRUCH: die Tagesroutine läuft" $T/aus'

# offene Aufträge blockieren nur das Umstellen
neu; plist $HALO_NU_PLIST
zsh $HIER/neon-stand.sh neu probe "Probeauftrag" >/dev/null
lauf --jetzt
pruefe "Umstellung: offene Aufträge blockieren --jetzt" 'rc 3 && [[ -z $(art) ]]'
neu
zsh $HIER/neon-stand.sh neu probe "Probeauftrag" >/dev/null
lauf --zurueck --jetzt
pruefe "Rückweg: offene Aufträge blockieren nicht" 'rc 0 && [[ -z $(art) ]] && geladen'

exit $FEHLER
