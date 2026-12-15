#!/bin/zsh
# Logik-Prüfung der Tagesroutine Stufe 2 und der Ergänzungen a und c (director 14.12.2026, Maintainer „ja“): Runde „ohne
# Mac“ statt Schlaf bei belegtem Mac mini, Übernahme erst bei freiem Mac ohne laufendes Release, danach ci-noetig.sh;
# „nichts_passend“ nur mit jedem Kandidaten samt Grund. Ohne Claude, ohne Board, ohne Netz, ohne Thunderbird: die
# Funktionen kommen aus tests/tagesroutine.sh, Claude-Runde, Kontingent und Uhr sind Attrappen; git nur in einem
# Wegwerf-Repo. Uhrzeitunabhängig (keine Uhrzeit fest, nur relativ zu jetzt).
#   zsh tests/tagesroutine_stufe2_test.zsh    eine Zeile OK/FEHLER je Prüfung, Exitcode 0 nur bei Erfolg
emulate -L zsh
setopt extendedglob
HIER=${0:A:h}
SKRIPT=$HIER/tagesroutine.sh
T=$(mktemp -d) || exit 1
trap 'rm -rf $T' EXIT
FEHLER=0
ok() { print -r -- "OK      $1" }
fehler() { print -r -- "FEHLER  $1"; FEHLER=1 }
pruefe() { local n=$1; shift; if eval "$@" >/dev/null 2>&1; then ok $n; else fehler $n; fi }
fn() { local f; for f in "$@"; do sed -n "/^$f() {/,/^}/p" $SKRIPT; done }   # Funktionen aus dem Skript

# ---------------------------------------------------------------- Ergänzung a: kandidaten_pruefen
eval "$(fn kandidaten_pruefen)"
# Kandidatenliste wie am 14.12. 10:08 (Vorrang-Liste und waehlen): sechs Einträge
print -rl -- $'PVTI_lAHODEPpks4BoBQwzhRIYv8\t-\tMail: Scrollleisten flackern' \
  $'PVTI_lAHODEPpks4BoBQwzhRAf7E\t-\tKalender: Ansichtskapsel mittig' \
  $'PVTI_lAHODEPpks4BoBQwzhRIK3k\tMac-Messung: zulässig, wenn der Mac frei ist (mac-frei.zsh)\tKalender: Popup-Pfeil springt' \
  $'PVTI_lAHODEPpks4BoBQwzhRP_H8\tDesign mit festem Soll: zulässig (Bedingung 5)\tMenü View: Show/Hide' \
  $'PVTI_lAHODEPpks4BoBQwzhPF7JA\tDesign mit festem Soll: zulässig (Bedingung 5)\tClear-Symbol' \
  $'PVTI_lAHODEPpks4BoBQwzhPXrww\t-\tSymbole vom designer' > $T/k.tsv
# 14.12. 10:08: drei genannt, Rest als Sammelgrund
print -rl -- "nichts_passend alle Kandidaten geprüft, keiner sicher machbar" \
  "kandidat RIYv8 Flackern nur live sichtbar" "kandidat PVTI_lAHODEPpks4BoBQwzhRAf7E Fix in der CI rot" "kandidat RIK3k Ursache nicht belegt" \
  "übrige: schon bearbeitet oder Design ohne festes Soll" > $T/drei.erg
A=$(kandidaten_pruefen $T/k.tsv $T/drei.erg); r=$?
pruefe "a: 14.12. 10:08 – 3 von 6 genannt → Fehler mit den fehlenden Kennungen" '(( r == 1 )) && [[ $A == "fehler 3 von 6; fehlt: RP_H8, PF7JA, PXrww" ]]'
cp $T/drei.erg $T/alle.erg; print -rl -- "kandidat RP_H8 schon heute bearbeitet (92bf408 auf origin/main)" "kandidat PF7JA Soll fehlt im Eintrag" >> $T/alle.erg
print -rl -- "## Sparmodus-Runde" "- kandidat: PXrww: braucht Symbole vom designer" > $T/alle.md
pruefe "a: jeder Kandidat mit Grund (Ergebnisdatei und Berichtsabschnitt, ganz oder letzte 5 Zeichen) → ok 6" '[[ $(kandidaten_pruefen $T/k.tsv $T/alle.erg $T/alle.md) == "ok 6" ]]'
print -rl -- "nichts_passend x" "kandidat RIYv8 a" "kandidat RAf7E b" "kandidat RIK3k c" "kandidat RP_H8" "kandidat PF7JA e" "kandidat PXrww f" > $T/leer.erg
pruefe "a: Gegenprobe – Kandidat ohne Grund zählt nicht" '[[ $(kandidaten_pruefen $T/k.tsv $T/leer.erg) == "fehler 5 von 6; fehlt: RP_H8" ]]'
print -rl -- "nichts_passend x" "kandidat IYv8 a" "kandidat RAf7E b" "kandidat RIK3k c" "kandidat RP_H8 d" "kandidat PF7JA e" "kandidat PXrww f" > $T/kurz.erg
pruefe "a: Gegenprobe – Kurzkennung unter 5 Zeichen zählt nicht" '[[ $(kandidaten_pruefen $T/k.tsv $T/kurz.erg) == "fehler 5 von 6; fehlt: RIYv8" ]]'
pruefe "a: leere Kandidatenliste → ok 0" ': > $T/null.tsv; [[ $(kandidaten_pruefen $T/null.tsv $T/drei.erg) == "ok 0" ]]'
# rote Gegenprobe: eine Prüfung, die immer „ok“ sagt, muss den Fall vom 14.12. verfehlen
KP=$(fn kandidaten_pruefen); KPM=${KP//return 1/return 0}; KPM=${KPM//print -r -- \"fehler /print -r -- \"ok }
if [[ $KPM == $KP ]]; then fehler "a: Gegenprobe Mutation – Ersetzung greift nicht"
elif ( eval "$KPM"; [[ $(kandidaten_pruefen $T/k.tsv $T/drei.erg) == fehler* ]] ); then fehler "a: Gegenprobe Mutation – Prüfung wäre grün"
else ok "a: Gegenprobe – Nachzählen, das immer „ok“ meldet, fällt am Fall vom 14.12. auf"; fi

# ---------------------------------------------------------------- spar_runde mit Attrappen (a im Ablauf, ohne Mac)
typeset -A KONF E
KONF=(SPAR_URSACHE_MIN 20)
DIR=$T/nacht TAG=2026-01-01 LOG=$T/tr.log N=0 SPAR_DATEI=$T/spar.tsv REPO=$T/kein-repo
WT=$T/wt PRUEF=pruef/tagesroutine-20260101 OM_WT=$T/wt-om OM_ZWEIG=pruef/tagesroutine-20260101-ohne-mac
mkdir -p $DIR
typeset -a ABSCHNITTE MODELLE_GENUTZT
E[SPAR_MODELL]=sonnet
log() { print -r -- "$*" >> $LOG }
kopf() { print -r -- "KOPF $WT $PRUEF" }
spar_zeile() { print -r -- "Sparmodus: Probe" }
kontingent_lesen() { K_WOCHE=95 }
# Ersatz-Kandidatenliste (spar-aufwand.zsh kandidaten)
print -r -- '#!/bin/zsh
[[ $1 == kandidaten ]] && cat '"$T"'/k.tsv' > $T/sa.zsh
export HALO_SPAR_AUFWAND=$T/sa.zsh
# Ersatz-Runde: schreibt die Ergebnisdatei aus $RUNDE_ERG, merkt Ordner, Zweig und Auftrag
runde() { print -r -- "$WT $PRUEF" >> $T/runde.log; print -r -- "$2" > $T/auftrag.txt; cp $RUNDE_ERG $ERG; [[ -n $RUNDE_MD ]] && cp $RUNDE_MD $DIR/$TAG-tagesroutine-$N.md; return 0 }
export HALO_TB_HOME=$T/tb-leer   # token-bilanz.py ohne echte Protokolle (Kosten: Rückfall auf Woche vor/nach)
eval "$(fn spar_ursache_abbruch ursache_vorzeitig spar_kosten spar_runde om_offen_zeile)"
RUNDE_ERG=$T/drei.erg spar_runde
pruefe "a im Ablauf: „nichts_passend“ mit 3 von 6 → Ergebnis fehler, fehlende Kennungen für die nächste Runde" \
  '[[ $ERGW == fehler && $SR_FEHLT == "3 von 6; fehlt: RP_H8, PF7JA, PXrww" && $SR_FEHLER_FOLGE == 1 ]] && grep -q "Fehler – „nichts_passend“ ohne jeden Kandidaten" $LOG && tail -1 $SPAR_DATEI | grep -q "	fehler	woche$"'
pruefe "a im Ablauf: Kandidatenliste steht im Auftrag der Runde (Datei und Pflicht „kandidat …“)" \
  'grep -q "Kandidatenliste (Skript, verbindlich, 6 Einträge" $T/auftrag.txt && grep -q "kandidat <Kennung> <Grund>" $T/auftrag.txt'
RUNDE_ERG=$T/alle.erg RUNDE_MD=$T/alle.md spar_runde   # sechster Kandidat steht nur im Berichtsabschnitt
pruefe "a im Ablauf: nächste Runde nennt die fehlenden zuerst; vollständig → nichts_passend bleibt, Fehlerfolge 0" \
  'grep -q "nannte nicht jeden Kandidaten (3 von 6; fehlt: RP_H8, PF7JA, PXrww)" $T/auftrag.txt && [[ $ERGW == nichts_passend && -z $SR_FEHLT && $SR_FEHLER_FOLGE == 0 ]]'
print -rl -- "erledigt abc1234" "eintrag PVTI_x Mail: x" > $T/erl.erg
RUNDE_ERG=$T/erl.erg spar_runde
pruefe "a im Ablauf: erledigt wird nicht nachgezählt" '[[ $ERGW == erledigt && $EID == PVTI_x ]]'
: > $T/runde.log
RUNDE_ERG=$T/erl.erg spar_runde "Testlauf (halo_test.py o. ä.)"
pruefe "Stufe 2: Runde ohne Mac arbeitet in eigener Arbeitskopie und auf eigenem Zweig, Auftrag ohne lokalen Testlauf" \
  '[[ $(<$T/runde.log) == "$T/wt-om pruef/tagesroutine-20260101-ohne-mac" ]] && grep -q "JETZT: Sparmodus-Runde ohne Mac" $T/auftrag.txt && grep -q "Kein lokaler Testlauf" $T/auftrag.txt && grep -q "Mac mini belegt: Testlauf" $T/auftrag.txt'
pruefe "Stufe 2: nach der Runde ohne Mac gelten wieder Arbeitskopie und Zweig der Tagesroutine" '[[ $WT == $T/wt && $PRUEF == pruef/tagesroutine-20260101 ]]'
: > $T/runde.log; RUNDE_ERG=$T/erl.erg spar_runde
pruefe "Gegenprobe: normale Sparmodus-Runde bleibt in \$WT auf dem Tageszweig" '[[ $(<$T/runde.log) == "$T/wt pruef/tagesroutine-20260101" ]] && ! grep -q "ohne Mac" $T/auftrag.txt'

# ---------------------------------------------------------------- Punkt 6: Kosten je Runde aus den eigenen Token (Schätzung)
# Termin 10.12. Punkt 6 (Maintainer 11.12.2026 „ja“ über director); Deutung des directors 15.12.: Umrechnung über Punkte des
# Tages ÷ Token des Tages (token-bilanz.py --tag), 5-Stunden-Wert nicht verwendet. Woche vor und nach 95 % → bisher 0.0.
TBH=$T/tb; mkdir -p $TBH/.claude/projects/p $TBH/halo-nacht/leitstand
tbz() { print -r -- '{"type":"assistant","timestamp":"'$1'","sessionId":"x","message":{"id":"'$2'","model":"claude-sonnet","usage":{"input_tokens":'$3',"output_tokens":0,"cache_creation_input_tokens":0,"cache_read_input_tokens":0}},"requestId":"'$2'"}' }
# Tag 2026-01-01: Woche steigt von 10 auf 12 Prozent (2 Punkte); Tokens: andere Sitzung 3000, die Runde 800 + Unteragent 200
b=$(date -j -f '%F %T' "2026-01-01 08:00:00" +%s) r=1798000000
print -rl -- "$((b-600))	10.0	$r" "$((b+3600))	11.0	$r" "$((b+7200))	12.0	$r" > $TBH/halo-nacht/leitstand/kontingent-proben.tsv
tbz 2026-01-01T09:00:00Z m1 3000 > $TBH/.claude/projects/p/andere.jsonl
runde() { print -r -- "$WT $PRUEF" >> $T/runde.log; print -r -- "$2" > $T/auftrag.txt; cp $RUNDE_ERG $ERG
  mkdir -p $TBH/.claude/projects/p/$RUNDE_SID/subagents
  tbz 2026-01-01T09:10:00Z m2 800 > $TBH/.claude/projects/p/$RUNDE_SID.jsonl
  tbz 2026-01-01T09:12:00Z m3 200 > $TBH/.claude/projects/p/$RUNDE_SID/subagents/agent-a.jsonl; return 0 }
HALO_TB_HOME=$TBH RUNDE_ERG=$T/erl.erg spar_runde
pruefe "Punkt 6: Runde mit Token → Kosten > 0 in tagesroutine-spar.tsv (2 × 1000/4000 = 0.50), Quelle schaetzung-token" \
  '[[ $(tail -1 $SPAR_DATEI | cut -f5-7,10) == $'"'"'95\t95\t0.50\tschaetzung-token'"'"' ]]'
pruefe "Punkt 6: Bericht kennzeichnet die Kosten als Schätzung" '[[ $SPAR_MESSUNG == *"(Kosten 0.50 Punkte, Schätzung nach Token-Anteil am Tag)"* ]]'
pruefe "Punkt 6: Sitzung ohne Token am Tag → 0.00 (Schätzung)" '[[ $(HALO_TB_HOME=$TBH spar_kosten 2026-01-01 00000000-0000-0000-0000-000000000000 95 95) == "0.00 schaetzung-token" ]]'
pruefe "Punkt 6: ohne Sitzungs-ID oder ohne Proben → Rückfall Woche vor/nach" '[[ $(HALO_TB_HOME=$TBH spar_kosten 2026-01-01 "" 95 96) == "1.0 woche" && $(spar_kosten 2026-01-01 abc 95 95) == "0.0 woche" ]]'
# rote Gegenprobe: die alte Rechnung (nur Woche vor/nach) schreibt bei derselben Runde 0.0
SK=$(fn spar_runde); SKM=${SK//'spar_kosten $TAG "$rsid"'/'spar_kosten $TAG ""'}
if [[ $SKM == $SK ]]; then fehler "Punkt 6: Gegenprobe – Ersetzung greift nicht"
elif ( eval "$SKM"; HALO_TB_HOME=$TBH RUNDE_ERG=$T/erl.erg spar_runde; [[ $(tail -1 $SPAR_DATEI | cut -f7) == 0.0 ]] ); then ok "Punkt 6: Gegenprobe – ohne Token der Runde stünde 0.0 in tagesroutine-spar.tsv"
else fehler "Punkt 6: Gegenprobe – alte Rechnung liefert nicht 0.0"; fi
runde() { print -r -- "$WT $PRUEF" >> $T/runde.log; print -r -- "$2" > $T/auftrag.txt; cp $RUNDE_ERG $ERG; [[ -n $RUNDE_MD ]] && cp $RUNDE_MD $DIR/$TAG-tagesroutine-$N.md; return 0 }

# ---------------------------------------------------------------- Stufe 2: om_faellig (Runde statt Schlaf?)
eval "$(fn om_faellig om_lage release_laeuft)"
J=$(date +%s)
pruefe "Stufe 2: Mac belegt (Testlauf), Tag-Release später → erst Entscheidung lesen („pruefen“)" '[[ $(om_faellig "Testlauf (halo_test.py o. ä.)" - "spaeter $((J+3600))" $J 0) == pruefen ]]'
pruefe "Stufe 2: Mac belegt, Entscheidung spar (Kostenprüfung bestanden) → Runde ohne Mac statt Schlaf" '[[ $(om_faellig "CI-Lauf auf dem GitHub-Runner" spar - $J 0) == runde ]]'
pruefe "Stufe 2: Release läuft (Mac belegt) → Runde ohne Mac" '[[ $(om_faellig "Release-Skript läuft" neu "nein heute schon entschieden" $J 0) == runde ]]'
pruefe "Gegenprobe: Kostenprüfung nicht bestanden (spar_warten) → keine Runde, Schlaf" '[[ $(om_faellig "Testlauf" spar_warten - $J 0) == "nein Entscheidung spar_warten"* ]]'
pruefe "Gegenprobe: 5-Stunden-Fenster (warten) und „nichts“ → keine Runde" '[[ $(om_faellig "Testlauf" warten - $J 0) == nein* && $(om_faellig "Testlauf" nichts - $J 0) == nein* ]]'
pruefe "Gegenprobe: Nachtlauf läuft → keine Runde" '[[ $(om_faellig "Nachtlauf läuft oder wartet" spar - $J 0) == "nein Nachtlauf"* ]]'
pruefe "Gegenprobe: Tag-Release fällig (jetzt bzw. warten) → keine Runde" '[[ $(om_faellig "Testlauf" spar jetzt $J 0) == "nein Tag-Release"* && $(om_faellig "Testlauf" spar "warten $J" $J 0) == "nein Tag-Release"* ]]'
pruefe "Gegenprobe: vor dem nächsten Versuch (nach nichts_passend) → keine Runde" '[[ $(om_faellig "Testlauf" spar - $J $((J+600))) == "nein nächster Versuch"* ]]'

# ---------------------------------------------------------------- Stufe 2: om_lage (Übernahme erst bei freiem Mac, ohne Release)
pruefe "Übernahme: Mac belegt → warten" '[[ $(om_lage "Testlauf" - 0 success) == "warten Mac mini belegt: Testlauf" ]]'
pruefe "Übernahme: Release läuft (zwischen Marke und Veröffentlichung) → warten" '[[ $(om_lage - "Testmarke 3.49.0 ohne Tag" 0 success) == "warten Release läuft:"* ]]'
pruefe "Übernahme: Mac frei, kein Release, Linux grün → übernehmen" '[[ $(om_lage - - 0 success) == uebernehmen ]]'
pruefe "Übernahme: keine Thunderbird-Pfade (ci-noetig.sh 1) → übernehmen ohne CI" '[[ $(om_lage - - 1 -) == uebernehmen ]]'
pruefe "Rot bleibt rot: Linux rot → nie übernehmen" '[[ $(om_lage - - 0 failure) == "rot Linux-CI failure"* ]]'
pruefe "Übernahme: Linux läuft noch bzw. kein Lauf → warten" '[[ $(om_lage - - 0 laeuft) == warten* && $(om_lage - - 0 -) == warten* ]]'
pruefe "release_laeuft: Attrappe „-“ = kein Release, sonst Grund" '! HALO_OM_RELEASE=- release_laeuft && [[ $(HALO_OM_RELEASE="Probe" release_laeuft) == Probe ]]'

# ---------------------------------------------------------------- Stufe 2: om_uebernahme im Wegwerf-Repo (git, ci-noetig.sh)
R=$T/repo
git init -q -b main $R && git -C $R config user.email t@t && git -C $R config user.name t
mkdir -p $R/tests $R/chrome $R/docs && cp $HIER/ci-noetig.sh $R/tests/ && print a > $R/docs/a.md && print x > $R/chrome/x.css
git -C $R add -A && git -C $R commit -q -m start
git -C $R switch -q -c pruef/tagesroutine-20260101
git -C $R branch -q pruef/tagesroutine-20260101-ohne-mac
git -C $R switch -q pruef/tagesroutine-20260101-ohne-mac
print y >> $R/chrome/x.css && git -C $R commit -q -am "Mail: Probe ohne Mac"
git -C $R switch -q pruef/tagesroutine-20260101
REPO=$R WT=$R
eval "$(fn om_log om_bericht om_uebernahme)"
pruef_pushen() { print push >> $T/push.log }
MAC=- ; belegt_tag() { [[ $MAC == - ]] && return 1; print -r -- $MAC; return 0 }
vor=$(git -C $R rev-parse HEAD)
ue() { OM_ROT= OM_GRUND_ALT= OM_BERICHT=; om_uebernahme }
MAC="Testlauf (halo_test.py o. ä.)" HALO_OM_RELEASE=- HALO_OM_LINUX=success ue
pruefe "Übernahme im Repo: Mac belegt → Tageszweig unverändert" '[[ $(git -C $R rev-parse HEAD) == $vor ]] && grep -q "Übernahme wartet – Mac mini belegt" $LOG'
MAC=- HALO_OM_RELEASE="Testmarke 9.9.9 ohne Tag v9.9.9" HALO_OM_LINUX=success ue
pruefe "Übernahme im Repo: Release läuft → Tageszweig unverändert" '[[ $(git -C $R rev-parse HEAD) == $vor ]] && grep -q "Übernahme wartet – Release läuft" $LOG'
MAC=- HALO_OM_RELEASE=- HALO_OM_LINUX=failure ue
pruefe "Übernahme im Repo: Linux rot → nicht übernommen (Rot bleibt rot), vermerkt" '[[ $(git -C $R rev-parse HEAD) == $vor && $OM_BERICHT == *"Rot bleibt rot"* ]]'
: > $T/push.log
MAC=- HALO_OM_RELEASE=- HALO_OM_LINUX=success ue
pruefe "Übernahme im Repo: Mac frei, kein Release, Linux grün → in den Tageszweig gemergt, Prüfzweig geschoben" \
  'git -C $R merge-base --is-ancestor pruef/tagesroutine-20260101-ohne-mac HEAD && [[ $(git -C $R rev-parse HEAD) != $vor && $(<$T/push.log) == push ]]'
pruefe "danach ci-noetig.sh: Thunderbird-Pfad berührt → lokale Prüfung offen für die nächste Runde bei freiem Mac" \
  'grep -q "Mail: Probe ohne Mac" $DIR/$TAG-ohne-mac-offen.txt && [[ $OM_BERICHT == *"lokale Prüfung offen"* ]]'
pruefe "lokale Prüfung offen steht einmal im nächsten Auftrag, dann übergeben" \
  '[[ $(om_offen_zeile) == *"lokale Prüfung offen: "*"Mail: Probe ohne Mac"*"--only-Prüfungen nachholen"* ]] && [[ ! -e $DIR/$TAG-ohne-mac-offen.txt && -z $(om_offen_zeile) ]]'
git -C $R switch -q pruef/tagesroutine-20260101-ohne-mac && print b > $R/docs/b.md && git -C $R add -A && git -C $R commit -q -m "Doku nur" && git -C $R switch -q pruef/tagesroutine-20260101
vor=$(git -C $R rev-parse HEAD)
MAC=- HALO_OM_RELEASE=- HALO_OM_LINUX= ue
pruefe "ci-noetig.sh 1 (keine Thunderbird-Pfade): ohne CI übernommen, keine lokale Prüfung offen" \
  '[[ $(git -C $R rev-parse HEAD) != $vor && ! -s $DIR/$TAG-ohne-mac-offen.txt && $OM_BERICHT == *"keine Thunderbird-Pfade"* ]]'
vor=$(git -C $R rev-parse HEAD); ue
pruefe "nichts Neues auf dem Zweig ohne Mac → nichts zu tun" '[[ $(git -C $R rev-parse HEAD) == $vor && -z $OM_BERICHT ]]'

# ---------------------------------------------------------------- Stufe 2: om_versuch (Belegt-Warteschleife)
eval "$(fn om_versuch)"
OM_WT=$R REPO=$R PRUEF=pruef/tagesroutine-20260101 OM_ZWEIG=pruef/tagesroutine-20260101-ohne-mac TR_STAND= TR_BIS=0
tagrel_faellig() { print -r -- "spaeter $(( $1 + 3600 ))" }
entscheiden() { E[ENTSCHEIDUNG]=$TEST_E E[WARTEN_BIS]= }
drossel_anwenden() { : }
arbeitskopie_bereit() { return 0 }
spar_runde() { print -r -- "$1" >> $T/om-runde.log; ERGW=nichts_passend SR_RC=0 }
: > $T/om-runde.log; OM_NAECHSTER=0
TEST_E=spar om_versuch "Testlauf (halo_test.py o. ä.)"; r=$?
pruefe "Stufe 2: Mac belegt und Kostenprüfung bestanden → Runde ohne Mac (Rückgabe 0, kein Schlaf)" '(( r == 0 )) && [[ $(<$T/om-runde.log) == "Testlauf (halo_test.py o. ä.)" ]]'
pruefe "Stufe 2: nach nichts_passend nächster Versuch erst zur vollen Stunde" '(( OM_NAECHSTER > J && OM_NAECHSTER % 3600 == 0 ))'
: > $T/om-runde.log; OM_NAECHSTER=0
TEST_E=spar_warten om_versuch "Testlauf"; r=$?
pruefe "Gegenprobe: Kostenprüfung nicht bestanden → keine Runde, Rückgabe 1 (Schleife schläft)" '(( r == 1 )) && [[ ! -s $T/om-runde.log ]]'
: > $T/om-runde.log; OM_NAECHSTER=0
TEST_E=spar om_versuch "Nachtlauf läuft oder wartet"; r=$?
pruefe "Gegenprobe: Nachtlauf → keine Runde" '(( r == 1 )) && [[ ! -s $T/om-runde.log ]]'

# ---------------------------------------------------------------- 15.12.2026: Runde ohne Mac bei „neu“ (im Soll), Fehlstarts
# Ab 14:50 liefen 194 Runden ohne Mac in 28 Min. „Exitcode 1“ ohne Claude: entscheiden leert E und setzt SPAR_MODELL nur im
# Sparmodus; om_faellig lässt aber auch „neu“ zu, das leere unquotierte $E[SPAR_MODELL] verschob die Argumente von runde()
# (Prompt als Modell, Ausgabe nach „“). Hier mit der echten runde(), echter spar_runde und einer Attrappe für claude im PATH.
mkdir -p $T/bin $T/wt
print -r -- '#!/bin/zsh
print -r -- "$*" >> '"$T"'/claude.log
exit ${CLAUDE_RC:-1}' > $T/bin/claude; chmod +x $T/bin/claude
OHNE_ATTRAPPE_PATH=$PATH; PATH=$T/bin:$PATH
eval "$(fn runde spar_runde om_versuch fehlstart_bremse)"; FEHLSTART_MAX=3 SR_FEHLSTART_FOLGE=0
main_nachziehen() { NZ_INFO="Probe" }
grenzen_setzen() { HART=$(( $(date +%s) + 3600 )) }
DROSSEL_STUFE=0; typeset -a RUNDEN_ZEIT ENTSCHEIDUNG_IDS
KONF=(SPAR_URSACHE_MIN 20 SPAR_MODELL sonnet)
entscheiden() { E=(ENTSCHEIDUNG neu STUFE "im Soll (±3)" ABSTAND -0.2) }   # wie die echte Ausgabe im Soll: ohne SPAR_*-Werte
pause_setzen() { print -r -- "$*" >> $T/pausen.log }
an_neon() { print -r -- "$1" >> $T/neon.log; return 0 }
ERLEDIGT=0 ZURUECK=0 N=0 OM_NAECHSTER=0 SR_FEHLER_FOLGE=0
: > $T/claude.log; : > $LOG
# Neustart am selben Tag: N beginnt wieder bei 1, die Ergebnisdatei der Vormittagsrunde 1 liegt noch da
print -rl -- "erledigt 1c11da05" "eintrag PVTI_alt Mail: Vormittag" > $DIR/$TAG-tagesroutine-1.erg
CLAUDE_RC=0 om_versuch "CI-Lauf auf dem GitHub-Runner"; r=$?
pruefe "15.12.: Runde ohne Mac bei „neu“ (im Soll) startet claude mit dem Sparmodus-Modell" \
  '[[ $(<$T/claude.log) == "-p --model sonnet --session-id "*" --permission-mode auto "*"JETZT: Sparmodus-Runde ohne Mac"* ]]'
pruefe "15.12.: Modell und Kontingent stehen im Auftrag und im Protokoll (nicht leer)" \
  'grep -q "Modell dieser Runde: sonnet\." $T/claude.log && ! grep -q "Rate  Punkte/h" $LOG && grep -q "Runde mit sonnet, Sitzung" $LOG'
pruefe "15.12.: alte Ergebnisdatei einer früheren Runde gleicher Nummer zählt nicht als Ergebnis" \
  '[[ $ERGW != erledigt && $ERLEDIGT == 0 ]] && ! grep -q "PVTI_alt" $DIR/$TAG-tagesroutine-erledigt.txt'
# Fehlstarts: claude endet mit Exitcode 1 ohne Ergebnisdatei → nach drei hintereinander Bremse (Pause, Meldung, Protokoll)
: > $T/claude.log; : > $LOG; rm -f $T/pausen.log $T/neon.log; OM_NAECHSTER=0
CLAUDE_RC=1 om_versuch "CI-Lauf auf dem GitHub-Runner"; r1=$?
CLAUDE_RC=1 om_versuch "CI-Lauf auf dem GitHub-Runner"; r2=$?
pruefe "Fehlstart 1 und 2: als Fehlstart erkannt (nicht „zurück“), noch keine Bremse" \
  '[[ $ERGW == fehlstart && $SR_FEHLSTART_FOLGE == 2 && ! -e $T/pausen.log && ! -e $T/neon.log ]] && (( r1 == 0 && r2 == 0 ))'
CLAUDE_RC=1 om_versuch "CI-Lauf auf dem GitHub-Runner"; r3=$?
J3=$(date +%s)
pruefe "Fehlstart 3: Bremse – keine neue Runde ohne Mac bis zur vollen Stunde (Rückgabe 1, Schleife schläft)" \
  '(( r3 == 1 && OM_NAECHSTER > J3 && OM_NAECHSTER % 3600 == 0 && SR_FEHLSTART_FOLGE == 0 ))'
pruefe "Fehlstart 3: Pause tagesroutine bis zur vollen Stunde in pausen.txt, Meldung an neon, Zeile im Protokoll" \
  '[[ $(<$T/pausen.log) == "tagesroutine $(date -r $OM_NAECHSTER +%Y-%m-%dT%H:%M)"*" 3 Fehlstarts"* ]] && grep -q "^AUFTRAG.*3 Fehlstarts.*Runde ohne Mac" $T/neon.log && grep -q "Fehlstart-Bremse" $LOG'
pruefe "Fehlstarts kosten nichts und stehen nicht als Messung in tagesroutine-spar.tsv" '! grep -q "	fehlstart	" $SPAR_DATEI'
pruefe "Fehlstart-Bremse: Zeitangabe der Pause ist für pause_setzen lesbar" \
  '( source $HIER/lauf-hilfen.zsh 2>/dev/null; HALO_PAUSEN_DATEI=$T/echte-pausen.txt; pause_setzen() { '"$(sed -n '/^pause_setzen() {/,/^}/p' $HIER/lauf-hilfen.zsh | sed '1d;$d')"' }; pause_setzen tagesroutine "$(head -1 $T/pausen.log | cut -d" " -f2)" Probe )'
# echte runde(): Aufruf ohne Modell startet nichts
: > $T/claude.log; : > $LOG
runde "" "Auftrag" $T/leer-modell.txt; r=$?
pruefe "runde(): leeres Modell → kein claude-Aufruf, Rückgabe ≠ 0, Protokollzeile" '(( r != 0 )) && [[ ! -s $T/claude.log ]] && grep -q "Runde nicht gestartet" $LOG'
PATH=$OHNE_ATTRAPPE_PATH
pruefe "Verdrahtung: normale Sparmodus-Runde bremst Fehlstarts genauso (fehlstart → fehlstart_bremse)" \
  'grep -A3 "^      fehlstart)" $SKRIPT | grep -q "fehlstart_bremse Sparmodus-Runde"'
pruefe "Verdrahtung: alle Aufrufe von runde() mit Modell in Anführungszeichen (leeres Modell verschiebt sonst die Argumente)" \
  '! grep -nE "^[[:space:]]*runde \\\$" $SKRIPT'

# ---------------------------------------------------------------- Verdrahtung im Skript und Doku
S=$(<$SKRIPT)
if [[ $S == *'while GRUND=$(belegt_tag) &&'*'spar_arbeit $sa_bis belegt'*'if (( $(date +%s) >= OM_NAECHSTER )); then'*'om_versuch "$GRUND"; omr=$?'*'(( omr == 0 )) && { w=$(( ($(date +%s) - W0) / 60 )); continue }'*'log "warte: $GRUND"'*'sleep 300; w=$((w + 5))'* ]]; then
  ok "Verdrahtung: Belegt-Warteschleife versucht vor dem Schlafen eine Runde ohne Mac"
else fehler "Verdrahtung: Runde ohne Mac fehlt in der Belegt-Warteschleife"; fi
if [[ $S == *'tagrel_schritt; case $? in (1) continue'*'om_uebernahme'*'if (( MAX_COMMITS > 0'* && $S == *'om_uebernahme'*'# --- Abschluss: Prüfzweig'* ]]; then
  ok "Verdrahtung: Übernahme nach dem Tag-Release-Schritt (Mac frei) und einmal am Ende"
else fehler "Verdrahtung: om_uebernahme nicht an der richtigen Stelle"; fi
pruefe "Verdrahtung: Sparmodus-Arbeit in der Belegt-Warteschleife nur Linux" 'grep -qF "SPAR_ARBEIT_NUR_LINUX=\$([[ \$2 == belegt ]] && print 1)" $SKRIPT && grep -q "S_NUR_LINUX" $HIER/sparmodus-arbeit.zsh'
pruefe "Verdrahtung: normale Sparmodus-Runde über spar_runde, Fehler der Kandidatenliste behandelt" 'grep -q "^    spar_runde; rc=\$SR_RC" $SKRIPT && grep -q "^      fehler)" $SKRIPT'
pruefe "Verdrahtung: Commits der Runden ohne Mac zählen fürs Tageslimit" 'grep -q "COMMIT_ZWEIG_OM=\$OM_ZWEIG" $SKRIPT && grep -q "zw+=(\$COMMIT_ZWEIG_OM)" $SKRIPT'
pruefe "Skript ohne Push nach main und ohne Force (auch Stufe 2)" '! grep -vE "^[[:space:]]*#" $SKRIPT | grep -qE "push[^|;]* origin[^|;]* (HEAD:main|main:)|push .*(--force|-f )"'
AUF=$HIER/tagesroutine-auftrag.md
pruefe "Auftrag: Abschnitt „Sparmodus-Runde ohne Mac“ (kein lokaler Testlauf, Übernahme durch das Skript)" \
  'grep -q "^Sparmodus-Runde ohne Mac" $AUF && grep -q "kein lokaler Testlauf" $AUF'
pruefe "Doku: alltagsmodus.md nennt Stufe 2 und die Ergänzungen a bis c" \
  'grep -q "Stufe 2" $HIER/../docs/alltagsmodus.md && grep -q "Ergänzung a" $HIER/../docs/alltagsmodus.md && grep -q "Ergänzung c" $HIER/../docs/alltagsmodus.md'
exit $FEHLER
