# Prüfung: an_neon() und push() finden `claude` auch mit dem Minimal-PATH von launchd (Befund 14.12.2026:
# 37× „AN-NEON-FEHLER stillstand-waechter an_neon:17: command not found: claude“, `claude` liegt in ~/.local/bin).
# Ohne Netz, ohne echten Claude: eine Attrappe in einem Wegwerf-HOME. Nicht unter tests/logik/ (Abläufe brauchen keine CI).
# Aufruf: zsh tests/an_neon_pfad_test.zsh   → je Fall eine Zeile OK/FEHLER, Exitcode 1 bei einem Fehler
emulate -L zsh
HIER=${0:A:h}
T=$(mktemp -d) || exit 1
trap 'rm -rf $T' EXIT
FEHLER=0
pruefe() {   # <Name> <Bedingung als zsh-Ausdruck>
  if eval "$2"; then print "OK      $1"; else print "FEHLER  $1"; FEHLER=1; fi
}
mkdir -p $T/home/.local/bin $T/sitz
print -r -- '#!/bin/sh
cat >/dev/null; echo gesendet' > $T/home/.local/bin/claude
chmod +x $T/home/.local/bin/claude
print -r -- "{\"pid\":$$,\"name\":\"neon\",\"sessionId\":\"x\",\"cwd\":\"/x\",\"updatedAt\":1}" > $T/sitz/1.json
# Aufruf wie vom LaunchAgent: Minimal-PATH ohne ~/.local/bin
rufe() {   # <Funktion> → Exitcode der Funktion
  env -i HOME=$T/home PATH=/usr/bin:/bin:/usr/sbin:/sbin LOG=$T/log HALO_UEBERSPRUNGEN_LOG=$T/fehler.log \
    HALO_SITZUNGEN_DIR=$T/sitz HALO_SITZUNGEN_DATEI=$T/sitzungen.json HALO_NEON_STAND=/nicht/da HALO_PUSH_SITZUNG=neon \
    /bin/zsh -c "source $HIER/lauf-hilfen.zsh; $1 'Probe' pfadtest"
}
: > $T/fehler.log
rufe an_neon >/dev/null 2>&1; rc=$?
pruefe "an_neon mit Minimal-PATH: zugestellt (Rückgabe 0)" '(( rc == 0 ))'
pruefe "an_neon mit Minimal-PATH: kein AN-NEON-FEHLER in uebersprungen.log" '! grep -q "AN-NEON-FEHLER" $T/fehler.log'
: > $T/fehler.log
rufe push >/dev/null 2>&1; rc=$?
pruefe "push mit Minimal-PATH: zugestellt (Rückgabe 0)" '(( rc == 0 ))'
pruefe "push mit Minimal-PATH: kein PUSH-FEHLER in uebersprungen.log" '! grep -q "PUSH-FEHLER" $T/fehler.log'
# Gegenprobe: ohne die Attrappe bleibt es ein Fehler (der Test misst wirklich den Pfad)
rm $T/home/.local/bin/claude
: > $T/fehler.log
rufe an_neon >/dev/null 2>&1; rc=$?
pruefe "Gegenprobe: ohne claude im Pfad Rückgabe 1 und AN-NEON-FEHLER" '(( rc == 1 )) && grep -q "AN-NEON-FEHLER" $T/fehler.log'
# PATH wird nur ergänzt, nicht doppelt
n=$(env -i HOME=$T/home PATH=/usr/bin:/bin:$T/home/.local/bin /bin/zsh -c "source $HIER/lauf-hilfen.zsh; pfad_ergaenzen; pfad_ergaenzen; print -r -- \$PATH" 2>/dev/null | tr ':' '\n' | grep -c "^$T/home/.local/bin$")
pruefe "pfad_ergaenzen: vorhandener Eintrag wird nicht verdoppelt" '(( n == 1 ))'
exit $FEHLER
