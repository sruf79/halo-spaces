# Prüfung von urteil_da (tests/lauf-hilfen.zsh) und seiner Stelle in tests/lauf.sh, ohne Netz, Claude und Thunderbird
# (Maintainer 24.12.2026, Ausfall: „In der Schleife zählt eine Abnahme oder Ursachensuche ohne Urteil als nichts getan, sie
# baut weiter.“). Die Schlusszeilen sind echte Zeilen aus ~/halo-nacht/2026-12-2x-lauf.log bzw. tests/ursachensuche.zsh.
# Aufruf: zsh tests/lauf_urteil_test.zsh   → je Fall eine Zeile OK/FEHLER, Exitcode 1 bei einem Fehler
emulate -L zsh
HIER=${0:A:h}
T=$(mktemp -d) || exit 1
trap 'rm -rf $T' EXIT
FEHLER=0
ok() { print "OK      $1" }
fehler() { print "FEHLER  $1"; FEHLER=1 }
LOG=$T/log REPO=$T
source $HIER/lauf-hilfen.zsh
fall() {   # <Name> <Art> <erwartet 0|1> <Zeile>
  print -r -- "$4" > $T/aus
  urteil_da $2 $T/aus
  if [[ $? == $3 ]]; then ok "$1"; else fehler "$1"; fi
}
fall "Abnahme nur ausgelassen (Vorfall 24.12.): kein Urteil" abnahme 1 \
  "Abnahme je Lauf: abgenommen 0, Mangel 0, Rest offen 0, an den Maintainer 0, ausgelassen 1, ohne Ergebnis 0"
fall "Abnahme ohne Ergebnis: kein Urteil" abnahme 1 \
  "Abnahme je Lauf: abgenommen 0, Mangel 0, Rest offen 0, an den Maintainer 0, ausgelassen 0, ohne Ergebnis 3"
fall "Abnahme mit abgenommen: Urteil" abnahme 0 \
  "Abnahme je Lauf: abgenommen 11, Mangel 2, Rest offen 0, an den Maintainer 0, ausgelassen 0, ohne Ergebnis 0"
fall "Abnahme nur Rest offen: Urteil" abnahme 0 \
  "Abnahme je Lauf: abgenommen 0, Mangel 0, Rest offen 7, an den Maintainer 0, ausgelassen 2, ohne Ergebnis 0"
fall "Abnahme nur Frage an den Maintainer, Board-Schreiben teils gescheitert: Urteil" abnahme 0 \
  "Abnahme je Lauf: abgenommen 0, Mangel 0, Rest offen 0, an den Maintainer 1, ausgelassen 0, ohne Ergebnis 0, nicht geschrieben 1"
fall "Abnahme läuft schon: kein Urteil" abnahme 1 "Abnahme je Lauf: läuft schon (PID 4711), dieser Lauf entfällt"
fall "Abnahme Claude ohne Ergebnis: kein Urteil" abnahme 1 "Abnahme je Lauf: Claude ohne Ergebnis (Exitcode 1), nichts geschrieben"
fall "Abnahme Board nicht lesbar: kein Urteil" abnahme 1 "Abnahme je Lauf: Board nicht lesbar (unknown owner type), nichts getan"
fall "Abnahme leere Ausgabe: kein Urteil" abnahme 1 ""
fall "Ursachensuche gefunden: Urteil" ursache 0 "Ursachensuche: gefunden 1, ohne Befund 0, ohne Ergebnis 0 (von 1 Kandidaten, höchstens 1 je Aufruf)"
fall "Ursachensuche ohne Befund: Urteil" ursache 0 "Ursachensuche: gefunden 0, ohne Befund 1, ohne Ergebnis 0 (von 1 Kandidaten, höchstens 1 je Aufruf)"
fall "Ursachensuche ohne Ergebnis (bleibt Kandidat): kein Urteil" ursache 1 "Ursachensuche: gefunden 0, ohne Befund 0, ohne Ergebnis 1 (von 1 Kandidaten, höchstens 1 je Aufruf)"
fall "Ursachensuche läuft schon: kein Urteil" ursache 1 "Ursachensuche: läuft schon (PID 4711)"
fall "Ursachensuche Kandidaten nicht lesbar: kein Urteil" ursache 1 "Ursachensuche: Kandidaten nicht lesbar (x)"
fall "unbekannte Art: kein Urteil" bauen 1 "Abnahme je Lauf: abgenommen 1, Mangel 0, Rest offen 0, an den Maintainer 0"
# Stelle in lauf.sh: beide Schritte fragen urteil_da, sonst Rückgabe 1 (die Hauptschleife fällt zur Bau-Runde durch)
L=$HIER/lauf.sh
f() { sed -n "/^$1() {/,/^}/p" $L }
[[ $(f ursache) == *'urteil_da ursache $PFX-$s.txt && return 0'*'return 1'* ]] && ok "lauf.sh: ursache fragt urteil_da, sonst 1" || fehler "lauf.sh: ursache fragt urteil_da nicht"
[[ $(f abnahme) == *'urteil_da abnahme $PFX-$s.txt && return 0'*'return 1'* ]] && ok "lauf.sh: abnahme fragt urteil_da, sonst 1" || fehler "lauf.sh: abnahme fragt urteil_da nicht"
[[ $(f abnahme) != *$'(( RUNDE_RC == 0 )) || return 1\n  {'* ]] && ok "Gegenprobe: abnahme gibt nicht mehr allein wegen Exitcode 0 „getan“ zurück" || fehler "abnahme: alter Weg über RUNDE_RC"
a=$(grep -n '^  abnahme && continue' $L | cut -d: -f1); b=$(grep -n 'gruppe_waehlen; then' $L | cut -d: -f1)
[[ -n $a && -n $b ]] && (( a < b )) && ok "lauf.sh: Abnahme vor der Gruppenwahl" || fehler "lauf.sh: Abnahme fehlt oder steht nach der Gruppenwahl"
exit $FEHLER
