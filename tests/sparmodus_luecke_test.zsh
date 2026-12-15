# Prüfung der Sparmodus-Arbeit außerhalb der Tagesroutine (tests/sparmodus-luecke.zsh; Termin „Sparmodus-Arbeit in den
# Lücken“, director 8.12.2026) ohne Claude, ohne Netz und ohne ~/halo-nacht: die Sparmodus-Arbeit selbst ersetzt ein
# Probeskript (HALO_SL_SA), das nur Aufruf und Schalter mitschreibt.
# Aufruf: zsh tests/sparmodus_luecke_test.zsh   → je Fall eine Zeile OK/FEHLER, Exitcode 1 bei einem Fehler
emulate -L zsh
HIER=${0:A:h}
T=$(mktemp -d) || exit 1
trap 'rm -rf $T' EXIT
FEHLER=0
ok() { print "OK      $1" }
fehler() { print "FEHLER  $1"; FEHLER=1 }
pruefe() { local n=$1; shift; if eval "$@" >/dev/null 2>&1; then ok $n; else fehler $n; fi }
print -r -- 'print -r -- "$1 $2 SPAR_ARBEIT=$SPAR_ARBEIT STARTS=$SPAR_ARBEIT_MAC_STARTS_TAG" >> $SL_AUFRUFE' > $T/sa.zsh
print -r -- "SPAR_ARBEIT=an" > $T/an.conf
print -r -- "SPAR_ARBEIT=aus" > $T/aus.conf
u() { date -j -f '%F %H:%M:%S' "$1:00" +%s }
neu() {   # <ISO-Zeit> [<Abstand>]
  rm -rf $T/n; mkdir -p $T/n
  export HALO_NACHT_DIR=$T/n HALO_JETZT=$1 HALO_SL_SA=$T/sa.zsh SL_AUFRUFE=$T/n/aufrufe.txt HALO_TAGESROUTINE_CONF=$T/an.conf
  export HALO_PAUSEN_DATEI=$T/n/pausen.txt HALO_VOLLDAMPF_DATEI=$T/n/volldampf.txt HALO_UEBERSPRUNGEN_LOG=$T/n/ueb.log HALO_PUSH_TROCKEN=1
  export HALO_SL_ABSTAND=${2-3.0}
  unset HALO_KONTINGENT_JSON HALO_WOCHENANKER
}
lauf() { zsh ${SL:-$HIER/sparmodus-luecke.zsh} "$@" $T/repo >/dev/null 2>&1 }
aufrufe() { cat $T/n/aufrufe.txt 2>/dev/null }
prot() { cat $T/n/*-sparmodus-luecke.log 2>/dev/null }

neu 2026-12-10T23:00+01:00
lauf
pruefe "23:00, Sparmodus aktiv: Sparmodus-Arbeit bis 00:40, Grund luecke, Schalter aus tagesroutine.conf" '[[ $(aufrufe) == "$(u "2026-12-11 00:40") luecke SPAR_ARBEIT=an STARTS=6" ]] && [[ $(prot) == *"Sparmodus aktiv (Abstand +3.0 Punkte), Lücke bis 00:40"* ]]'
neu 2026-12-11T00:20+01:00
lauf
pruefe "00:20: noch in der Lücke bis 00:40" '[[ $(aufrufe) == "$(u "2026-12-11 00:40") luecke"* ]]'
neu 2026-12-10T15:00+01:00
lauf
pruefe "15:00 (Tagesroutine zuständig): nichts, keine Zeile" '[[ -z $(aufrufe) && -z $(prot) ]]'
neu 2026-12-11T00:50+01:00
lauf
pruefe "00:50 (Sperre bis zum Nachtlauf): nichts" '[[ -z $(aufrufe) ]]'
neu 2026-12-10T23:00+01:00
print -r -- "2026-12-10T22:30+01:00"$'\t'"neon"$'\t'"Messlauf, Mac bis 00:30"$'\t'"director"$'\t'"offen" > $T/n/termine.txt
lauf
pruefe "Mac-Termin 22:30 bis 00:30: um 23:00 keine Sparmodus-Arbeit, Grund im Protokoll" '[[ -z $(aufrufe) ]] && [[ $(prot) == *"gesperrt: gesperrt Mac reserviert 22:30 bis 00:30"* ]]'
neu 2026-12-10T23:00+01:00 -2.0
lauf
pruefe "Kontingent da (Abstand −2): keine Sparmodus-Arbeit in der Lücke" '[[ -z $(aufrufe) ]] && [[ $(prot) == *"Kontingent da (Abstand -2.0 Punkte zum Soll)"* ]]'
neu 2026-12-10T23:00+01:00 ""
lauf
pruefe "Kontingent nicht lesbar: nichts" '[[ -z $(aufrufe) ]] && [[ $(prot) == *"Kontingent nicht lesbar"* ]]'
neu 2026-12-11T06:00+01:00
lauf
pruefe "06:00 ohne Protokoll des Nachtlaufs: gesperrt, nichts" '[[ -z $(aufrufe) ]] && [[ $(prot) == *"gesperrt"* ]]'
neu 2026-12-11T06:00+01:00
: > $T/n/2026-12-11.log
lauf
pruefe "06:00 nach dem Nachtlauf: Sparmodus-Arbeit bis 09:00" '[[ $(aufrufe) == "$(u "2026-12-11 09:00") luecke"* ]]'
neu 2026-12-11T06:00+01:00
: > $T/n/2026-12-11.log; print $$ > $T/n/lauf.lock
lauf
pruefe "06:00, Nachtlauf läuft noch: nichts" '[[ -z $(aufrufe) ]]'
neu 2026-12-10T23:00+01:00
print $$ > $T/n/tagesroutine.lock
lauf
pruefe "Tagesroutine läuft (Volldampf bis 23:59): nichts, sie ruft selbst" '[[ -z $(aufrufe) ]] && [[ $(prot) == *"Tagesroutine läuft"* ]]'
neu 2026-12-10T23:00+01:00
print -r -- "volldampf 2026-12-10T08:00+01:00 2026-12-11T08:00+01:00 Probe" > $T/n/volldampf.txt
lauf
pruefe "Volldampf: nichts" '[[ -z $(aufrufe) ]]'
neu 2026-12-10T23:00+01:00
HALO_TAGESROUTINE_CONF=$T/aus.conf lauf
pruefe "Schalter SPAR_ARBEIT=aus: nichts" '[[ -z $(aufrufe) ]] && [[ $(prot) == *"SPAR_ARBEIT=aus"* ]]'
# echter Abstand aus kontingent.json (höchstens 3 Stunden alt) und der Sollkurve: Do 11.12. 23:00 → Soll 94/168 = 56 %
kj() { print -r -- '{"stand": "2026-12-11T22:30:00+0100", "info": {"unifiedWindows": {"seven_day": {"utilization": '$1'}}}}' > $T/n/kontingent.json }
neu 2026-12-11T23:00+01:00; unset HALO_SL_ABSTAND; export HALO_KONTINGENT_JSON=$T/n/kontingent.json HALO_WOCHENANKER=$T/n/kein-anker.txt
kj 0.70; lauf
pruefe "kontingent.json 70 % bei Soll 56 %: Sparmodus aktiv, Sparmodus-Arbeit" '[[ -n $(aufrufe) ]] && [[ $(prot) == *"Sparmodus aktiv (Abstand +14"* ]]'
: > $T/n/aufrufe.txt; kj 0.40; lauf
pruefe "Gegenprobe kontingent.json 40 %: Kontingent da, nichts" '[[ -z $(aufrufe) ]] && [[ $(prot) == *"Kontingent da (Abstand -16"* ]]'
# Schleife: ein Durchgang (HALO_SL_EINMAL), Sperrdatei danach weg; läuft schon eine, nichts
neu 2026-12-10T23:00+01:00
HALO_SL_EINMAL=1 lauf --schleife
pruefe "Schleife: Durchgang ruft die Sparmodus-Arbeit, Sperre danach frei" '[[ -n $(aufrufe) && ! -e $T/n/sparmodus-luecke.lock ]]'
neu 2026-12-10T23:00+01:00
print $$ > $T/n/sparmodus-luecke.lock
HALO_SL_EINMAL=1 lauf --schleife
pruefe "Schleife läuft schon: keine zweite" '[[ -z $(aufrufe) ]]'
pruefe "Verdrahtung: Nachtlauf (Ende) und Tagesroutine (Ende) starten die Schleife im Hintergrund, nicht im Trockenlauf" \
  'grep -q "nohup zsh \$SL --schleife \$REPO" $HIER/nachtlauf.sh && grep -q "^\[\[ -z \$TROCKEN && -r \$SL \]\]" $HIER/nachtlauf.sh && grep -q "nohup zsh \$SL --schleife \$REPO" $HIER/tagesroutine.sh'

# Rote Gegenprobe: ohne die Sparmodus-Bedingung liefe die Arbeit auch mit Kontingent
sed -e 's/sys.exit(0 if float(sys.argv\[1\]) > 0 else 1)/sys.exit(0)/' $HIER/sparmodus-luecke.zsh > $T/mut.zsh
cp $HIER/lauf-hilfen.zsh $T/
if cmp -s $HIER/sparmodus-luecke.zsh $T/mut.zsh; then fehler "Gegenprobe: Ersetzung greift nicht"
else
  neu 2026-12-10T23:00+01:00 -2.0
  SL=$T/mut.zsh lauf
  if [[ -z $(aufrufe) ]]; then fehler "Gegenprobe ohne Sparmodus-Bedingung: Prüfung wäre grün"; else ok "Gegenprobe ohne Sparmodus-Bedingung: Prüfung erkennt den Fehler"; fi
fi
exit $FEHLER
