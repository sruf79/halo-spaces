#!/bin/zsh
# Prüft Stufe 1 „Sitzung im Repo hält Tagesroutine und Sitzungen-Leeren nicht mehr auf“ (Maintainer 9.12.2026,
# ENTSCHEIDUNGEN.md; Fable-Bericht ~/halo-berichte/2026-12-09-fable-tagesroutine-mac-belegt.md Abschnitt 12 Schritte 1–5):
# Schalter BELEGT_OHNE_SITZUNG in belegt(), mac_belegt, Frei-Prüfung tests/mac-frei.zsh und ihre Aufrufer, mit Gegenproben
# (echter Testlauf, CI und Sperrdatei halten weiter auf; ohne Schalter altes Verhalten; Nachtlauf und Release unverändert).
# Ohne Claude, ohne Thunderbird, ohne Netz: Attrappen-HOME mit nachgebauter arbeitender Sitzung, pgrep/lsof als Attrappe
# (echte Prozesse des Rechners, z. B. ein gerade laufender halo_test.py, zählen nicht), Probeprozesse nur als Attrappe.
#   zsh tests/mac_frei_test.zsh   eine Zeile OK/FEHLER je Fall, Exitcode 1 bei einem Fehler
emulate -L zsh
HIER=${0:A:h}
T=$(mktemp -d) || exit 1
T=${T:A}
trap 'rm -rf $T' EXIT
FEHLER=0
# pruefe <Name> <Ausgabe> <Muster …>  (alle Muster müssen vorkommen, grep -E); Muster mit „!“ vorne darf nicht vorkommen
pruefe() {
  local name=$1 aus=$2 m; shift 2
  for m in "$@"; do
    if [[ $m == '!'* ]]; then
      print -r -- "$aus" | grep -qE -- "${m#!}" || continue
      print -r -- "FEHLER  $name – unerwartet: ${m#!}"
    else
      print -r -- "$aus" | grep -qE -- "$m" && continue
      print -r -- "FEHLER  $name – fehlt: $m"
    fi
    FEHLER=1; print -r -- "$aus" | sed 's/^/    /' | head -20; return
  done
  print -r -- "OK      $name"
}

# --- Attrappen: HOME mit einer arbeitenden Sitzung im Repo, Nacht-Ordner, leeres Repo, pgrep/lsof im PATH ---
H=$T/home N=$T/nacht; mkdir -p $H/.claude/sessions $H/halo-nacht $N $T/leer $T/bin
SITZ=55555555-aaaa-4bbb-8ccc-000000000005
PROJ=$H/.claude/projects/${H//[\/.]/-}-halo-spaces; mkdir -p $PROJ
sitzung_an() {   # arbeitende Sitzung: letzter Eintrag eine Eingabe, gerade eben
  python3 -I -c 'import json,sys,datetime
t=datetime.datetime.now(datetime.timezone.utc).isoformat()
print(json.dumps({"type":"user","timestamp":t,"message":{"role":"user","content":"Arbeite weiter"}},separators=(",",":")))' > $PROJ/$SITZ.jsonl
}
sitzung_aus() { rm -f $PROJ/$SITZ.jsonl }
# pgrep-Attrappe: meldet nur das Muster, das in $T/pgrep-treffer steht (eine Zeile, Teilzeichenkette des Musters)
cat > $T/bin/pgrep <<E
#!/bin/zsh
t=\$(cat $T/pgrep-treffer 2>/dev/null)
[[ -n \$t && "\$*" == *\$t* ]] && { print 4242; exit 0 }
exit 1
E
print -r -- '#!/bin/sh
exit 1' > $T/bin/lsof
chmod +x $T/bin/pgrep $T/bin/lsof
treffer() { print -r -- "$1" > $T/pgrep-treffer }   # Runner\.Worker | halo_test | leer
# L: lauf-hilfen.zsh in der Attrappe (pgrep/lsof aus $T/bin), dann der Befehl
L() { HOME=$H REPO=$T/leer PATH=$T/bin:$PATH zsh -c "LOG=/dev/null; source $HIER/lauf-hilfen.zsh; $1" 2>&1 }
# F: Frei-Prüfung als eigenes Skript, wie die Runde sie aufruft
uz() { date -j -f '%F %H:%M:%S' "$1:00" +%s }   # Unix-Sekunden einer Wiener Ortszeit (Mac mini läuft in Wien)
# feste Uhrzeit 10:00 (vor dem Vorrang des Tag-Release 12:30), damit die Fälle nicht von der echten Uhrzeit abhängen
F() { HOME=$H HALO_NACHT_DIR=$N HALO_JETZT_UNIX=${FJ:-$(uz "2026-12-14 10:00")} PATH=$T/bin:$PATH zsh $HIER/mac-frei.zsh 2>&1; print rc=$? }

# --- Schritt 1: Schalter in belegt() ---
treffer ''; sitzung_an
pruefe "Gegenprobe Schalter aus: arbeitende Sitzung im Repo hält belegt() auf (altes Verhalten)" "$(L 'belegt; print rc=$?')" \
  "Claude-Sitzung ${SITZ[1,8]} arbeitet gerade am Repo" '^rc=0$'
pruefe "Schalter an: Sitzung im Repo allein hält belegt() nicht auf" "$(L 'BELEGT_OHNE_SITZUNG=1 belegt; print rc=$?')" '!Claude-Sitzung' '^rc=1$'
treffer 'Runner\.Worker'
pruefe "Schalter an, Sitzung und CI auf dem Runner: belegt (CI)" "$(L 'BELEGT_OHNE_SITZUNG=1 belegt; print rc=$?')" '^CI-Lauf auf dem GitHub-Runner$' '^rc=0$'
treffer 'halo_test'
pruefe "Schalter an, Sitzung mit echtem Testlauf: belegt (Testlauf)" "$(L 'BELEGT_OHNE_SITZUNG=1 belegt; print rc=$?')" '^Testlauf \(halo_test\.py o\. ä\.\)$' '^rc=0$'
treffer 'release|publish'
pruefe "Schalter an, release.sh läuft: belegt" "$(L 'BELEGT_OHNE_SITZUNG=1 belegt; print rc=$?')" '^release\.sh/publish\.sh läuft$' '^rc=0$'
treffer ''
pruefe "Schalter gilt nur für den Aufruf: danach zählt die Sitzung wieder" "$(L 'BELEGT_OHNE_SITZUNG=1 belegt >/dev/null; belegt; print rc=$?')" \
  "Claude-Sitzung ${SITZ[1,8]}" '^rc=0$'
pruefe "--ohne-aufrufer mit Schalter: keine Sitzungsprüfung, kein Fehler" "$(L 'BELEGT_OHNE_SITZUNG=1 belegt --ohne-aufrufer; print rc=$?')" '!Claude-Sitzung' '^rc=1$'
pruefe "belegt(): Prozess-, Port-, VM- und Release-Sperren unverändert" "$(sed -n '/^belegt()/,/^}/p' $HIER/lauf-hilfen.zsh)" \
  'BELEGT_CI_MUSTER' 'BELEGT_TEST_MUSTER' 'BELEGT_TB_MUSTER' '2839 2845 \{2850\.\.2869\}' 'halo-vm/lauf\.lock' 'BELEGT_RELEASE_MUSTER'

# --- mac_belegt: Sperrdateien der Routinen und harte Signale, ohne Sitzung und ohne Ungespeichertes ---
pruefe "mac_belegt: Sitzung im Repo allein → frei" "$(L "mac_belegt $N; print rc=\$?")" '!Claude-Sitzung' '^rc=1$'
print $$ > $N/lauf.lock
pruefe "mac_belegt: laufender Nachtlauf (lebende Sperrdatei) → belegt" "$(L "mac_belegt $N; print rc=\$?")" '^Nachtlauf läuft oder wartet$' '^rc=0$'
print 1234567 > $N/lauf.lock
pruefe "mac_belegt: Sperrdatei eines toten Nachtlaufs zählt nicht" "$(L "mac_belegt $N; print rc=\$?")" '^rc=1$'
rm -f $N/lauf.lock; print $$ > $N/rundgang.lock
pruefe "mac_belegt: Design-Rundgang läuft → belegt" "$(L "mac_belegt $N; print rc=\$?")" '^Design-Rundgang läuft oder wartet$' '^rc=0$'
rm -f $N/rundgang.lock
git -C $T init -q repo && print a > $T/repo/f && git -C $T/repo add f && git -C $T/repo -c user.name=t -c user.email=t@t commit -qm a && print b > $T/repo/f
pruefe "mac_belegt: Ungespeichertes in \$REPO zählt nicht (belegt() selbst meldet es)" \
  "$(HOME=$H REPO=$T/repo PATH=$T/bin:$PATH zsh -c "LOG=/dev/null; source $HIER/lauf-hilfen.zsh; mac_belegt $N; print rc=\$?; BELEGT_OHNE_SITZUNG=1 belegt" 2>&1)" \
  '^rc=1$' '^ungespeicherte Änderungen in '

# --- Schritt 2: Frei-Prüfung tests/mac-frei.zsh vor jedem eigenen Testlauf ---
pruefe "mac-frei.zsh: Sitzung im Repo, sonst nichts → frei" "$(F)" '^frei$' '^rc=0$'
treffer 'halo_test'
pruefe "mac-frei.zsh: Sitzung mit echtem Testlauf → belegt, Exitcode 1" "$(F)" '^belegt: Testlauf \(halo_test\.py o\. ä\.\)$' '^rc=1$'
treffer 'Runner\.Worker'
pruefe "mac-frei.zsh: CI auf dem Runner → belegt" "$(F)" '^belegt: CI-Lauf auf dem GitHub-Runner$' '^rc=1$'
treffer ''; print $$ > $N/doku.lock
pruefe "mac-frei.zsh: Doku-Prüfung läuft am Samstag (LaunchAgent) → belegt" "$(HALO_WOCHENTAG=6 F)" '^belegt: Doku-Prüfung läuft oder wartet$' '^rc=1$'
# werktags läuft sie nur vorgezogen im Hintergrund der Tagesroutine, die nicht auf sie wartet (director 10.12.2026)
pruefe "mac-frei.zsh: Doku-Prüfung läuft an einem Werktag → frei" "$(HALO_WOCHENTAG=4 F)" '^frei$' '^rc=0$'
print $$ > $N/lauf.lock
pruefe "Gegenprobe Werktag: Nachtlauf-Sperre zählt weiter" "$(HALO_WOCHENTAG=4 F)" '^belegt: Nachtlauf läuft oder wartet$' '^rc=1$'
rm -f $N/doku.lock $N/lauf.lock; sitzung_aus
pruefe "mac-frei.zsh: ohne Sitzung und ohne Signal → frei" "$(F)" '^frei$' '^rc=0$'
AUF=$(<$HIER/tagesroutine-auftrag.md)
pruefe "Auftrag: Frei-Prüfung vor jedem lokalen Testlauf, Sitzung in ~/halo-spaces kein Grund" "$AUF" \
  'unmittelbar davor zsh tests/mac-frei\.zsh' 'nur bei „frei“' 'nicht umgehen' 'Ergebnis „zurück Mac mini belegt' 'nur in ~/halo-spaces'

# --- Aufrufer: Tagesroutine und Sitzungen-Leeren nutzen den Schalter; Nachtlauf, Release, Rundgang, Wochenprüfung nicht ---
pruefe "Tagesroutine: belegt_tag fragt mac_belegt (ohne Sitzungsprüfung)" "$(sed -n '/^belegt_tag() {/,/^}/p' $HIER/tagesroutine.sh)" \
  'mac_belegt \$DIR' '!aktive_sitzung'
# Maintainer 9.12.2026 (andere Sitzung im Repo hält das Leeren nicht auf, 4ecae0d3) und 12.12.2026 (Belegt-Prüfung beim Leeren
# gestrichen, 2ab3bcb0): abgekoppelt_grund ruft belegt/mac_belegt nicht mehr auf, prüft aber weiter kurz.sh und ci-warten.sh
pruefe "Sitzungen leeren: abgekoppelt_grund ohne Mac-mini-Belegt-Prüfung, kurz.sh und ci-warten.sh weiter" "$(sed -n '/^abgekoppelt_grund() {/,/^}/p' $HIER/sitzungen-leeren.sh)" \
  'kurz\\\.sh' 'ci-warten\\\.sh' 'HALO_LEEREN_BELEGT' '!BELEGT_OHNE_|Mac mini belegt|[( ]belegt[ )]'
pruefe "Gegenprobe: Nachtlauf, Release unter Tage, Zwischen-Release, Rundgang, Vorprüfung ohne Schalter" \
  "$(grep -l 'BELEGT_OHNE_SITZUNG' $HIER/nachtlauf.sh $HIER/vorpruefung.zsh $HIER/release-unter-tage.sh $HIER/zwischen-release.zsh \
      $HIER/zwischen-schleife.zsh $HIER/rundgang-woche.sh $HIER/wochenpruefung.sh $HIER/neon-neustart.sh 2>/dev/null; print ende)" '^ende$' '!\.(sh|zsh)$'
# Schritt 3: Sparmodus-Arbeit auch in der Belegt-Warteschleife, einmal zu Beginn jeder Wartezeit, vor der Zeile „warte:“
TR=$(<$HIER/tagesroutine.sh)
if [[ $TR == *'while GRUND=$(belegt_tag) &&'*'if (( w == 0 )); then'*'spar_arbeit $sa_bis belegt'*'log "warte: $GRUND"'*'sleep 300; w=$((w + 5))'* ]]; then
  print "OK      Tagesroutine: Sparmodus-Arbeit zu Beginn jeder Belegt-Wartezeit (vor „warte:“)"
else
  print "FEHLER  Tagesroutine: Sparmodus-Arbeit fehlt in der Belegt-Warteschleife"; FEHLER=1
fi
pruefe "Tagesroutine: Wartezeit der Sparmodus-Arbeit höchstens BELEGT_WARTEN, nie über LETZTER_BEGINN" "$TR" \
  'sa_bis=\$\(\( \$\(date \+%s\) \+ KONF\[BELEGT_WARTEN\] \* 60 \)\); \(\( sa_bis > LETZTER \)\) && sa_bis=\$LETZTER'
# Sparmodus-Arbeit selbst prüft für ihre Arbeiten mit Mac mini weiter auch die Sitzung (Bericht Abschnitt 10, unverändert)
pruefe "Gegenprobe: Sparmodus-Arbeit sperrt Arbeiten mit Mac mini weiter auch bei Sitzung (ohne Schalter)" \
  "$(grep -n 'belegt' $HIER/sparmodus-arbeit.zsh)" 'BELEGT_OHNE_REPO=1 belegt' '!BELEGT_OHNE_SITZUNG'

# --- Tag-Release hat Vorrang (Maintainer 15.12.2026): ab 12:30 keine neuen langen Läufe am Mac mini, bis der Versuch des Tages
# gelaufen ist oder 15:00 vorbei ist; Laufendes wird nie angefasst, belegt_tag/mac_belegt bleiben unverändert ---
treffer ''; sitzung_aus; rm -f $N/2026-12-15-tag-release.erg $N/2026-12-15-tagesroutine.log
TV() { HOME=$H PATH=$T/bin:$PATH zsh -c "source $HIER/lauf-hilfen.zsh; tag_vorrang $(uz "$1") $N; print rc=\$?" 2>&1 }
pruefe "Vorrang: 12:29 noch nicht" "$(TV '2026-12-15 12:29')" '^rc=1$' '!Vorrang'
pruefe "Vorrang: 12:30 gilt" "$(TV '2026-12-15 12:30')" 'Tag-Release hat Vorrang' '^rc=0$'
pruefe "Vorrang: 14:59 gilt noch" "$(TV '2026-12-15 14:59')" 'Tag-Release hat Vorrang' '^rc=0$'
pruefe "Vorrang: 15:00 vorbei" "$(TV '2026-12-15 15:00')" '^rc=1$' '!Vorrang'
pruefe "Vorrang: vor dem Probebeginn (2.12.2026) nie" "$(TV '2026-12-02 13:00')" '^rc=1$'
pruefe "Frei-Prüfung 13:00 ohne Tag-Release-Ergebnis: belegt, Exitcode 1" "$(FJ=$(uz '2026-12-15 13:00') F)" '^belegt: Tag-Release hat Vorrang' '^rc=1$'
pruefe "Gegenprobe Frei-Prüfung 11:00: frei" "$(FJ=$(uz '2026-12-15 11:00') F)" '^frei$' '^rc=0$'
print -r -- "release 3.49.0 um 13:40" > $N/2026-12-15-tag-release.erg
pruefe "Vorrang endet mit der Ergebnisdatei des Tag-Release" "$(TV '2026-12-15 13:50')" '^rc=1$' '!Vorrang'
print -r -- "belegt: Mac mini (CI)" > $N/2026-12-15-tag-release.erg
pruefe "Gegenprobe: Ergebnis „belegt…“ (Versuch wartet nur) → Vorrang bleibt" "$(TV '2026-12-15 13:50')" '^rc=0$' 'Vorrang'
rm -f $N/2026-12-15-tag-release.erg; print -r -- "2026-12-15 13:05:00 Tag-Release: fällt heute aus: Kontingent" > $N/2026-12-15-tagesroutine.log
pruefe "Vorrang endet, wenn das Tag-Release heute ausfällt" "$(TV '2026-12-15 13:50')" '^rc=1$' '!Vorrang'
rm -f $N/2026-12-15-tagesroutine.log
# mac_belegt bleibt davon unberührt, sonst sperrte sich das Tag-Release (belegt_tag vor tagrel_schritt) selbst
pruefe "mac_belegt meldet den Vorrang nicht (Tag-Release sperrt sich nicht selbst)" "$(HALO_JETZT=2026-12-15T13:00+01:00 L "mac_belegt $N; print rc=\$?")" '^rc=1$' '!Vorrang'
exit $FEHLER
