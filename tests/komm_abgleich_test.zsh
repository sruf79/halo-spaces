#!/bin/zsh
# Prüfung des Stand-Abgleichs (tests/komm-abgleich.sh) und seines Aufrufs in tests/github-vorpruefung.sh ohne Claude,
# ohne Thunderbird, ohne Netz, im Wegwerf-Ordner: gh ist ein Ersatzskript vorn im PATH (Issues, Releases, Kommentare
# als Dateien); jeder schreibende gh-Aufruf wird festgehalten und scheitert. HOME zeigt in den Wegwerf-Ordner.
# Gegenproben: trocken schreibt github-komm-stand.md nie, scharf nur mit Schalter.
# Aufruf: zsh tests/komm_abgleich_test.zsh → je Fall eine Zeile OK/FEHLER, Exitcode 1 bei einem Fehler.
emulate -L zsh
HIER=${0:A:h}
T=$(mktemp -d) || exit 1
trap 'rm -rf $T' EXIT
FEHLER=0
ok() { print "OK      $1" }
fehler() { print "FEHLER  $1${2:+ – $2}"; FEHLER=1 }
pruefe() { local n=$1; shift; if eval "$@" >/dev/null 2>&1; then ok $n; else fehler $n; fi }

# --- gh-Ersatz ---
mkdir -p $T/bin $T/gh $T/a
cat > $T/bin/gh <<'ENDE'
#!/bin/zsh
setopt extended_glob
D=${0:A:h:h}
print -r -- "gh $*" >> $D/gh.log
schreib() { print -r -- "gh $*" >> $D/schreib.log; exit 1 }
case "$1 $2" in
  "issue list") [[ -r $D/gh/issues.json ]] && cat $D/gh/issues.json || { print -u2 "HTTP 502"; exit 1 } ;;
  "release list") cat $D/gh/releases.json ;;
  "api "*)
    [[ " $* " == *" -X "* || " $* " == *" --method "* || " $* " == *" -f "* || " $* " == *" -F "* ]] && schreib "$@"
    if [[ $2 == (#b)repos/*/issues/([0-9]##)/comments* ]]; then
      cat $D/gh/k-$match[1].json 2>/dev/null || print -r -- '[]'
    elif [[ " $* " == *" --jq "* ]]; then :      # Vorprüfung: nichts Neues
    else print -r -- '[]'
    fi ;;
  *) schreib "$@" ;;
esac
ENDE
chmod +x $T/bin/gh
# github-vorpruefung.sh stellt ~/.local/bin vor Homebrew: dort liegt der Ersatz ebenfalls (HOME=$T)
mkdir -p $T/.local/bin && cp $T/bin/gh $T/.local/bin/gh
export PATH=$T/bin:$PATH HOME=$T
[[ $(whence -p gh) == $T/bin/gh ]] || { print "FEHLER  gh-Ersatz nicht vorn im PATH, Abbruch"; exit 1 }

# --- Daten ---
iss() { jq -cn --argjson n $1 --arg z $2 --arg g "${3:-}" --arg c "${4:-}" '{number: $n, state: $z, stateReason: (if $g == "" then null else $g end), closedAt: (if $c == "" then null else $c end)}' }
{ print '['; print -r -- "$(iss 10 CLOSED COMPLETED 2026-11-23T13:48:11Z),$(iss 11 CLOSED COMPLETED 2026-11-24T10:00:00Z),
$(iss 12 CLOSED COMPLETED 2026-11-25T10:00:00Z),$(iss 13 OPEN),$(iss 14 OPEN),$(iss 15 CLOSED NOT_PLANNED 2026-11-26T10:00:00Z),
$(iss 16 CLOSED NOT_PLANNED 2026-12-03T23:30:00Z),$(iss 17 CLOSED NOT_PLANNED 2026-12-01T10:00:00Z),$(iss 18 CLOSED COMPLETED 2026-11-20T10:00:00Z)"; print ']'; } > $T/gh/issues.json
print -r -- '[{"tagName":"v3.45.0"},{"tagName":"v3.37.0"}]' > $T/gh/releases.json
kom() { print -r -- "{\"user\":{\"login\":\"$1\"},\"body\":\"$2\"}" }
print -r -- "[$(kom nutzer 'still broken'),$(kom sruf79 'Fixed in 3.37.0. Thunderbird installs the update automatically. Thanks for reporting!')]" > $T/gh/k-10.json
print -r -- "[$(kom sruf79 'Fixed in 9.9.9. Thanks!')]" > $T/gh/k-11.json
print -r -- "[$(kom sruf79 'Fixed in 3.37.0. Thanks!')]" > $T/gh/k-12.json
print -r -- "[$(kom sruf79 'Closing due to inactivity, since we have not heard back. Feel free to reopen this issue with more details at any time. Thanks!')]" > $T/gh/k-16.json
print -r -- "[$(kom nutzer 'Closing due to inactivity')]" > $T/gh/k-17.json
JETZT=$(TZ=UTC date -j -f %Y-%m-%dT%H:%M:%SZ 2026-12-10T09:00:00Z +%s)
export HALO_KA_JETZT=$JETZT HALO_AUFGABEN=$T/a
print -r -- '{"zeit":"2026-12-10T05:20:49Z","nummern":[12,16,31],"titel":[12,31]}' > $T/a/board-issue-nummern.json
print -r -- '2026-11-23 | PVTI_lAHODEPpks4BoBQwzhOILCWs | Bug | Tasten: Kürzel unter Linux [GitHub #10] | abc1234' > $T/a/archiv.md
cat > $T/stand.orig <<'ENDE'
# Stand GitHub-Kommunikation (Test)

Letzte Prüfung: 2026-12-10T08:11Z (Test): #10 offen
## Offen
### Offene Fäden (je eine Zeile)
- #10 (nutzer, Kürzel): Eintrag ILCWs, Nächstes: auf Release warten
- #11 (nutzer): Fix kommt
- #12 (nutzer): Fix kommt
- #13 ERLEDIGT 1.12.2026 (nutzer): erledigt
- #14 (nutzer): wartet auf Antwort
- #15 (GESCHLOSSEN 26.11. wegen Inaktivität) (nutzer)
- #16 (nutzer): Nachfrage gepostet, danach lange Geschichte mit vielen Einzelheiten, die niemand mehr braucht, Ende
- #17 (nutzer): Nachfrage gepostet
- #99 (nutzer): Tippfehler
- Übrige ältere Fäden (#18): nur im Archiv
### Dauerregeln (Wortlaut unverändert)
- #18 bleibt hier offen stehen
## Forks
ENDE
STAND=$T/a/github-komm-stand.md
neu() { cp $T/stand.orig $STAND; rm -f $T/a/komm-funde.md $T/a/github-komm-stand.schatten.md $STAND.vor-abgleich-*(N) $T/schreib.log }
ka() { zsh $HIER/komm-abgleich.sh "$@" > $T/aus 2>&1; RC=$? }
zeile() { grep -F -- "$1" $2 }

# --- 1. trocken ohne Option ---
neu; ka
pruefe "trocken: Exitcode 1 bei Funden" '(( RC == 1 ))'
pruefe "trocken: Stand unverändert (Gegenprobe)" 'cmp -s $STAND $T/stand.orig'
pruefe "trocken: keine Sicherung des Stands" '[[ -z $(print $STAND.vor-abgleich-*(N)) ]]'
pruefe "trocken: Funde und Schattenstand geschrieben" '[[ -s $T/a/komm-funde.md && -s $T/a/github-komm-stand.schatten.md ]]'
S=$T/a/github-komm-stand.schatten.md F=$T/a/komm-funde.md
pruefe "#10 completed, Fixed in 3.37.0, Release da, kein offener Eintrag → ERLEDIGT mit Beleg" \
  'zeile "- #10 ERLEDIGT 23.11.2026 (automatisch, Fixed in 3.37.0, Release v3.37.0, Board archiviert …ILCWs, kein offener Board-Eintrag); bisher: (nutzer, Kürzel): Eintrag ILCWs, Nächstes: auf Release warten" $S'
pruefe "#16 Inaktivität (Schließtext von sruf79) → ERLEDIGT, Datum in Wiener Zeit" \
  'zeile "- #16 ERLEDIGT 4.12.2026 (automatisch, wegen Inaktivität geschlossen, kein offener Board-Eintrag); bisher: (nutzer): Nachfrage gepostet, danach lange Geschichte mit vielen Einzelheiten, d" $S && ! zeile "niemand mehr" $S'
pruefe "Zeilenformat: alter Text auf höchstens 80 Zeichen gekürzt" '[[ $(grep -F -- "- #16 ERLEDIGT" $S | sed "s/.*; bisher: //") == "(nutzer): Nachfrage gepostet, danach lange Geschichte mit vielen Einzelheiten, d" ]]'
pruefe "#11 Fixed in ohne Release → FUND" 'zeile "FUND #11:" $F && zeile "kein Release v9.9.9" $F'
pruefe "#16 nur in einer Notiz erwähnt (nicht im Titel): Querverweis hält ERLEDIGT nicht auf" 'zeile "- #16 ERLEDIGT" $S'
pruefe "#12 offener Board-Eintrag → FUND" 'zeile "FUND #12:" $F && zeile "offener Board-Eintrag verweist noch auf GitHub #12" $F'
pruefe "#13 ERLEDIGT im Stand, Issue offen → FUND" 'zeile "FUND #13: Stand sagt erledigt" $F'
pruefe "#17 Schließtext nicht von sruf79 → FUND" 'zeile "FUND #17:" $F'
pruefe "#99 kein Issue → FUND" 'zeile "FUND #99:" $F'
pruefe "#14 offen/offen und #15 geschlossen/GESCHLOSSEN → kein Fund" '! grep -qE "FUND #1[45]:" $F'
pruefe "Dauerregeln, Übrige Fäden und Letzte Prüfung bleiben unverändert" \
  'zeile "- #18 bleibt hier offen stehen" $S && zeile "- Übrige ältere Fäden (#18): nur im Archiv" $S && zeile "Letzte Prüfung: 2026-12-10T08:11Z (Test): #10 offen" $S && ! zeile "FUND #18" $F'
pruefe "Schattenstand weicht nur in den Zeilen #10 und #16 ab" \
  '[[ $(diff $T/stand.orig $S | grep -c "^>") == 2 && $(diff $T/stand.orig $S | grep "^>" | grep -c -E "^> - #1[06] ERLEDIGT") == 2 ]]'
pruefe "Funde enthalten den ganzen Unterschied" 'zeile "+- #10 ERLEDIGT" $F && zeile "-- #10 (nutzer, Kürzel)" $F'
pruefe "Ausgabe: Kopfzeile trocken" '[[ $(head -1 $T/aus) == "STAND-ABGLEICH trocken: 5 Fund(e), 2 erledigt (nur im Schattenstand)" ]]'
cp $S $T/schatten.trocken

# --- 2. --trocken ausdrücklich ---
neu; ka --trocken
pruefe "--trocken: Stand unverändert (Gegenprobe)" '(( RC == 1 )) && cmp -s $STAND $T/stand.orig'

# --- 3. --anzeigen schreibt nichts ---
neu; ka --anzeigen
pruefe "--anzeigen: keine Datei geschrieben, Stand unverändert" '(( RC == 1 )) && [[ ! -e $T/a/komm-funde.md && ! -e $S ]] && cmp -s $STAND $T/stand.orig'

# --- 4. scharf ---
neu; ka --scharf
pruefe "scharf: Stand = Schattenstand des trockenen Laufs" '(( RC == 1 )) && cmp -s $STAND $T/schatten.trocken'
SICH=($STAND.vor-abgleich-*(N))
pruefe "scharf: genau eine Sicherung, gleich dem alten Stand" '(( $#SICH == 1 )) && cmp -s $SICH[1] $T/stand.orig'
pruefe "scharf: keinen Schattenstand, Funde mit Sicherung" '[[ ! -e $S ]] && zeile "Sicherung: " $F && zeile "FUND #12:" $F'
pruefe "scharf: keine Reste neuer Dateien" '[[ -z $(print $T/a/.*neu*(N)) ]]'
ka --scharf
pruefe "scharf zweimal: nichts mehr zu ändern, keine zweite Sicherung" \
  '(( RC == 1 )) && cmp -s $STAND $T/schatten.trocken && [[ $(print -l $STAND.vor-abgleich-*(N) | wc -l) -eq 1 && $(head -1 $T/aus) == *"0 erledigt"* ]]'

# --- 5. Stand ändert sich während des scharfen Laufs ---
neu; HALO_KA_PROBE_VOR_MV="print -r -- '- #77 neu von comms' >> $STAND" ka --scharf
pruefe "scharf, Stand zwischendurch geändert: Fehler, nichts überschrieben" \
  '(( RC == 2 )) && [[ $(tail -1 $T/aus) == FEHLER*geändert* ]] && zeile "- #77 neu von comms" $STAND && zeile "- #10 (nutzer, Kürzel)" $STAND && [[ -z $(print $STAND.vor-abgleich-*(N)) ]]'

# --- 6. Board-Datei zu alt: kein eindeutiger Beleg ---
neu; print -r -- '{"zeit":"2026-12-07T05:00:00Z","nummern":[]}' > $T/a/board-issue-nummern.json; ka --scharf
pruefe "Nummern-Datei älter als 24 Stunden: nichts erledigt, Stand unverändert, FUND mit Grund" \
  '(( RC == 1 )) && cmp -s $STAND $T/stand.orig && zeile "FUND #10:" $F && zeile "älter als 24 Stunden" $F'
print -r -- '{"zeit":"2026-12-10T05:20:49Z","nummern":[12,31]}' > $T/a/board-issue-nummern.json

# --- 7. GitHub nicht lesbar ---
neu; print -r -- alt > $F; mv $T/gh/issues.json $T/gh/issues.weg; ka --scharf
pruefe "Issues nicht lesbar: Exitcode 2, FEHLER, Stand und alte Funde unverändert" \
  '(( RC == 2 )) && [[ $(tail -1 $T/aus) == "FEHLER Issues nicht lesbar"* ]] && cmp -s $STAND $T/stand.orig && [[ $(<$F) == alt ]]'
mv $T/gh/issues.weg $T/gh/issues.json

# --- 8. unbekannte Option ---
neu; ka --scharf-bitte
pruefe "unbekannte Option: Exitcode 2, nichts geschrieben" '(( RC == 2 )) && cmp -s $STAND $T/stand.orig && [[ ! -e $F ]]'

# --- 9. nie schreibend auf GitHub ---
pruefe "nur lesende gh-Aufrufe (issue list, release list, api …/comments)" \
  '[[ ! -e $T/schreib.log ]] && ! grep -vE "^gh (issue list|release list|api repos/sruf79/halo-spaces/issues/[0-9]+/comments)" $T/gh.log'

# --- 10. Aufruf in github-vorpruefung.sh (Kopie ohne Nachbarskripte, Abgleich durch Aufzeichner ersetzt) ---
mkdir -p $T/v; cp $HIER/github-vorpruefung.sh $T/v/
cat > $T/v/aufz.sh <<'ENDE'
print -r -- "$*" >> ${0:A:h}/aufz.log
[[ -r ${0:A:h}/aufz.rc ]] && { rc=$(<${0:A:h}/aufz.rc); print "STAND-ABGLEICH x: 1 Fund(e)"
  (( rc == 1 )) && print "FUND #12: auf GitHub geschlossen, offener Board-Eintrag" || print "FEHLER Probe"; exit $rc }
print "STAND-ABGLEICH x: 0 Fund(e)"; exit 0
ENDE
neu
vp() { rm -f $T/v/aufz.log; HALO_GITHUB_STAND=$STAND HALO_UEBERSPRUNGEN_LOG=$T/uebersprungen.log HALO_INA_AUSNAHMEN=$T/keine \
  HALO_KOMM_ABGLEICH=$T/v/aufz.sh HALO_KOMM_SCHALTER=$T/komm-abgleich.scharf zsh $T/v/github-vorpruefung.sh "$@" > $T/vaus 2>&1; VRC=$? }
vp
pruefe "Vorprüfung ohne Schalter: Abgleich trocken" '[[ $(<$T/v/aufz.log) == --trocken ]]'
touch $T/komm-abgleich.scharf; vp
pruefe "Vorprüfung mit Schalterdatei: Abgleich scharf" '[[ $(<$T/v/aufz.log) == --scharf ]]'
vp --trocken
pruefe "Vorprüfung --trocken mit Schalterdatei: Abgleich nur anzeigen" '[[ $(<$T/v/aufz.log) == --anzeigen ]]'
rm -f $T/komm-abgleich.scharf
print 1 > $T/v/aufz.rc; vp
pruefe "Vorprüfung trocken: Funde des Abgleichs sind Hinweis, wecken nicht" '(( VRC == 0 )) && grep -q "^NICHTS NEU" $T/vaus && grep -q "Hinweis: STAND-ABGLEICH x: 1 Fund(e)" $T/vaus'
touch $T/komm-abgleich.scharf; vp
pruefe "Vorprüfung scharf: Fund des Abgleichs weckt (NEU, Exitcode 1)" '(( VRC == 1 )) && grep -q "^NEU seit .*: 1 Fund(e)" $T/vaus && grep -q "^Stand-Abgleich: FUND #12:" $T/vaus'
rm -f $T/v/aufz.rc; vp
pruefe "Vorprüfung scharf ohne Fund: wie bisher NICHTS NEU" '(( VRC == 0 )) && grep -q "^NICHTS NEU" $T/vaus && ! grep -q "Stand-Abgleich" $T/vaus'
rm -f $T/komm-abgleich.scharf
print 2 > $T/v/aufz.rc; vp
pruefe "Vorprüfung: Fehler des Abgleichs ist Hinweis, kein Fund" '(( VRC == 0 )) && grep -q "Stand-Abgleich nicht möglich (FEHLER Probe)" $T/vaus'
pruefe "Vorprüfung: Stand unberührt, nur lesende gh-Aufrufe" 'cmp -s $STAND $T/stand.orig && [[ ! -e $T/schreib.log ]]'

(( FEHLER )) && { print "komm_abgleich_test: FEHLER"; exit 1 }
print "komm_abgleich_test: alle Fälle grün"
