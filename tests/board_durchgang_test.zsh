#!/bin/zsh
# Prüfung des täglichen Board-Durchgangs (tests/board-durchgang.zsh), der Lesesperre in tests/board.sh, des Aufrufs aus
# tests/tagesroutine.sh und des Rest-Hinweises der Sparmodus-Kandidaten (tests/spar-aufwand.zsh) im Wegwerf-Ordner: eigenes
# Git-Repo, Board als JSON-Datei, Attrappe statt claude und gh, HALO_PUSH_TROCKEN=1 (keine Nachricht), feste Daten und
# Uhrzeiten (uhrzeitunabhängig), nichts in ~/halo-nacht oder ~/.config. Abläufe brauchen keine CI.
# Aufruf: zsh tests/board_durchgang_test.zsh   → je Fall eine Zeile OK/FEHLER, Exitcode 1 bei einem Fehler
emulate -L zsh
HIER=${0:A:h}
S=$HIER/board-durchgang.zsh
T=$(mktemp -d) || exit 1
[[ -n $HALO_BD_BEHALTEN ]] && print -u2 "Ordner: $T" || trap 'rm -rf $T' EXIT
FEHLER=0
ok() { if eval "$2"; then print -r -- "OK      $1"; else print -r -- "FEHLER  $1"; FEHLER=1; fi }
export HALO_PUSH_TROCKEN=1 HALO_UEBERSPRUNGEN_LOG=/dev/null LOG=$T/log.txt HALO_BD_HEUTE=2026-12-15 HALO_BD_UHR=10:00
N=$T/nacht; R=$T/repo; mkdir -p $N $R
export HALO_BD_NACHT=$N HALO_BD_REPO=$R HALO_BD_AUFFAELLIG=$T/auffaellig.txt
P=PVTI_lAHODEPpks4BoBQwz   # Präfix der Kennungen

# ---------- faellig ----------
f() { HALO_BD_UHR=${2:-10:00} zsh $S faellig $1 >/dev/null 2>&1 }
ok "faellig: Lücke ohne Lauf heute → fällig" 'f luecke'
ok "faellig: Ende ohne Lauf heute → fällig (auch früh am Tag)" 'f ende 11:00'
ok "faellig: „spaet“ vor 20:00 → nicht fällig" '! f spaet 19:59'
ok "faellig: „spaet“ ab 20:00 → fällig" 'f spaet 20:00'
ok "faellig: „spaet“ mit BOARD_DURCHGANG_AB 18:30 → fällig um 18:30" 'HALO_BD_SPAETESTENS=18:30 f spaet 18:30'
print -r -- "2026-12-14	09:30	ok	gestern" > $N/board-durchgang.lauf
ok "faellig: Lauf von gestern zählt nicht → fällig" 'f luecke'
print -r -- "2026-12-15	09:30	ok	heute" >> $N/board-durchgang.lauf
ok "faellig: heute schon „ok“ → nicht fällig (auch nicht „spaet“ oder „ende“)" '! f luecke && ! f spaet 21:00 && ! f ende'
print -r -- "2026-12-15	09:30	fehler	x" > $N/board-durchgang.lauf
ok "faellig: ein gescheiterter Versuch heute → noch fällig" 'f luecke'
print -r -- "2026-12-15	10:30	fehler	y" >> $N/board-durchgang.lauf
ok "faellig: zwei gescheiterte Versuche heute → nicht fällig" '! f luecke'
print -r -- "2026-12-15	09:30	leer	nichts" > $N/board-durchgang.lauf
ok "faellig: heute „leer“ → nicht fällig" '! f luecke'
ok "faellig: falscher Anlass → Exitcode 2" 'HALO_BD_UHR=10:00 zsh $S faellig sofort >/dev/null 2>&1; (( $? == 2 ))'
rm -f $N/board-durchgang.lauf

# ---------- auswahl ----------
# 20 offene Einträge A01..A20 (angelegt 1.11. + n Tage), dazu ein Done; A05 In Progress seit 20.11. (auffällig), A07 Text über
# 5000 Zeichen (auffällig), A09 in board-auffaellig.txt; A02 am 10.12. geprüft (ausgeschlossen), A03 am 1.12. geprüft (genau
# 14 Tage: wieder dran), A20 ohne Anlagedatum (ganz hinten)
lang=$(printf 'x%.0s' {1..5001})
python3 -I - $T/board.json "$lang" <<'PY'
import json, sys
items = []
for n in range(1, 21):
    i = {"id": "PVTI_lAHODEPpks4BoBQwzA%02d" % n, "typ": "Bug", "status": "Todo", "title": "Mail: Eintrag %d" % n,
         "body": "Aufwand: 2 · Modell: Sonnet", "createdAt": "2026-11-%02dT10:00:00Z" % n, "statusSeit": "2026-12-10T10:00:00Z"}
    items.append(i)
items[4]["status"] = "In Progress"; items[4]["statusSeit"] = "2026-11-20T10:00:00Z"
items[6]["body"] = sys.argv[2]
items[19]["createdAt"] = None
items.append({"id": "PVTI_lAHODEPpks4BoBQwzDONE", "typ": "Bug", "status": "Done", "title": "Mail: fertig", "body": "",
              "createdAt": "2026-10-01T10:00:00Z", "statusSeit": None})
json.dump({"items": items}, open(sys.argv[1], "w"))
PY
print -r -- "${P}A09 Stand: wartet auf Push/CI, Commit auf main" > $T/auffaellig.txt
print -l -- "${P}A02	2026-12-10" "${P}A03	2026-12-01" > $N/board-durchgang-stand.tsv
aw() { HALO_BD_BOARD=$T/board.json zsh $S auswahl "$@" }
ids() { aw "$@" | cut -f1 | sed "s/^$P//" | paste -sd' ' - }
ok "auswahl: auffällige zuerst (älteste zuerst), dann das Thema des Tages (hier nur Mail) bis 25, ohne Done und ohne in 14 Tagen Geprüfte" \
  '[[ "$(ids)" == "A05 A07 A09 A01 A03 A04 A06 A08 A10 A11 A12 A13 A14 A15 A16 A17 A18 A19 A20" ]]'
ok "auswahl: Gründe „In Progress seit …“, „Text über 5000 Zeichen“, „Stand-Abgleich“, sonst „Thema Mail“" \
  '[[ "$(aw | cut -f2 | head -4 | paste -sd"|" -)" == "auffällig: In Progress seit 2026-11-20|auffällig: Text über 5000 Zeichen|auffällig: Stand-Abgleich|Thema Mail" ]]'
ok "auswahl: Gegenprobe A02 (vor 5 Tagen geprüft) fehlt, A03 (vor 14 Tagen) ist dabei" '[[ " $(ids 20) " != *" A02 "* && " $(ids 20) " == *" A03 "* ]]'
ok "auswahl: ohne Anlagedatum ganz hinten" '[[ "$(ids 20)" == *" A20" ]]'
ok "auswahl: Spalten angelegt, Status seit, Status, Titel" '[[ "$(aw 1)" == "${P}A05	auffällig: In Progress seit 2026-11-20	2026-11-05	2026-11-20	In Progress	Mail: Eintrag 5" ]]'
# höchstens 10 auffällige: alle 20 auffällig (Datei) → 10 auffällige, dann 5 ältere ohne Auffälligkeit gibt es nicht mehr → 15 auffällige? nein:
# Grenze greift auf die auffälligen; die übrigen auffälligen zählen als „älteste“ und füllen auf
for n in {01..20}; do print -r -- "${P}A$n"; done > $T/auffaellig.txt
ok "auswahl: höchstens 10 als auffällig, Rest kommt mit dem Thema" \
  '[[ $(aw | cut -f2 | grep -c "^auffällig") == 10 && $(aw | grep -c .) == 19 && $(aw | cut -f2 | grep -c "^Thema Mail$") == 9 ]]'
: > $T/auffaellig.txt
ok "auswahl: alles in 14 Tagen geprüft → leere Auswahl" \
  'for n in {01..20}; do print -r -- "${P}A$n	2026-12-14"; done > $T/stand-voll.tsv; cp $N/board-durchgang-stand.tsv $T/stand.alt; cp $T/stand-voll.tsv $N/board-durchgang-stand.tsv; [[ -z "$(aw)" ]]; r=$?; cp $T/stand.alt $N/board-durchgang-stand.tsv; return $r'

# ---------- Thema statt „15 älteste“ (geändert 10.12.2026, director/Maintainer; Fable-Bericht 2026-12-10 Abschnitt d) ----------
# Gegenprobe: mit der alten Auswahl („die ältesten“) käme K01 (ältester, Betrieb) zuerst; nach Thema kommt das am längsten
# nicht geprüfte Thema dran, auch wenn seine Einträge jünger sind.
python3 -I - $T/b3.json <<'PY'
import json, sys
def e(k, titel, tag, status="Todo"):
    return {"id": "PVTI_lAHODEPpks4BoBQwz" + k, "typ": "Bug", "status": status, "title": titel, "body": "x",
            "createdAt": "2026-%sT10:00:00Z" % tag, "statusSeit": "2026-12-10T10:00:00Z"}
it = [e("K01", "Betrieb: alt", "10-01"), e("K02", "Ablauf: alt zwei", "10-02"), e("K03", "Mail: neu", "12-01"),
      e("K04", "Seitenleiste: Kachel", "11-01"), e("K05", "Einstellungen-Kachel: Schein", "11-02"),
      e("K06", "Today Pane: Wetter", "11-03"), e("K07", "Irgendwas ohne Anfang", "11-04"), e("K08", "Lichtschiene B6", "11-05")]
json.dump({"items": it}, open(sys.argv[1], "w"))
PY
mv $N/board-durchgang-stand.tsv $T/stand.alt2; : > $T/auffaellig.txt
print -l -- "Betrieb	2026-12-14" "Mail	2026-12-01" "Seitenleiste	2026-12-10" "Kalender	2026-12-12" "Sonstige	2026-12-13" > $N/board-durchgang-themen.tsv
aw3() { HALO_BD_BOARD=$T/b3.json zsh $S auswahl "$@" }
ids3() { aw3 "$@" | cut -f1 | sed "s/^$P//" | paste -sd' ' - }
ok "Thema: das am längsten nicht geprüfte Thema (Mail) kommt dran, nicht die ältesten Einträge (Gegenprobe K01)" '[[ "$(ids3)" == "K03" ]] && [[ "$(aw3 | cut -f2)" == "Thema Mail" ]]'
print -l -- "Betrieb	2026-12-14" "Mail	2026-12-01" "Kalender	2026-12-12" "Sonstige	2026-12-13" > $N/board-durchgang-themen.tsv
ok "Thema: nie geprüftes Thema zuerst (Seitenleiste); Einstellungen-Kachel und Lichtschiene gehören dazu" '[[ "$(ids3)" == "K04 K05 K08" ]]'
ok "Thema: Today Pane ist Kalender, ohne Titelanfang „Sonstige“" '[[ "$(BD_THEMA=Kalender ids3)" == "K06" && "$(BD_THEMA=Sonstige ids3)" == "K07" && "$(BD_THEMA=Betrieb ids3)" == "K01 K02" ]]'
ok "Thema: mehr fällig als Platz → „Thema Seitenleiste (Teil)“" '[[ "$(aw3 2 | cut -f2 | sort -u)" == "Thema Seitenleiste (Teil)" && $(aw3 2 | grep -c .) == 2 ]]'
print -r -- "${P}K08	2026-12-14" > $N/board-durchgang-stand.tsv
ok "Thema: Übersicht „thema“ nennt ALLE offenen Einträge des Themas, auch geprüfte (K08); die Auswahl nicht" \
  '[[ "$(HALO_BD_BOARD=$T/b3.json zsh $S thema Seitenleiste | cut -f1 | sed "s/^$P//" | paste -sd" " -)" == "K04 K05 K08" && "$(ids3)" == "K04 K05" ]]'
print -r -- "${P}K06	Abnahme wartet seit über 3 Tagen (abc1234)	Today Pane: Wetter" > $T/auffaellig.txt
ok "Thema: auffällig aus board-auffaellig.txt (Grund aus Spalte 2) zuerst, dann das Thema" \
  '[[ "$(ids3)" == "K06 K04 K05" && "$(aw3 | head -1 | cut -f2)" == "auffällig: Stand-Abgleich: Abnahme wartet seit über 3 Tagen (abc1234)" ]]'
: > $T/auffaellig.txt
# auswerten: Thema gilt als geprüft nur ganz und mit Ergebnis für jeden Eintrag
aw3 > $T/aw3.tsv; for i in $(cut -f1 $T/aw3.tsv); do print -r -- "$i	BEHALTEN	-	ok"; done > $T/erg3.txt
HALO_BD_BOARD=$T/b3.json zsh $S auswerten $T/erg3.txt $T/aw3.tsv > $T/out3.txt 2>&1
ok "auswerten: ganzes Thema geprüft → Datum in board-durchgang-themen.tsv, Protokoll nennt das Thema" \
  'grep -q "^Seitenleiste	2026-12-15$" $N/board-durchgang-themen.tsv && grep -q "^Mail	2026-12-01$" $N/board-durchgang-themen.tsv && grep -q "Board-Durchgang 2026-12-15 (Thema Seitenleiste)" $T/out3.txt'
print -l -- "Betrieb	2026-12-14" "Mail	2026-12-01" "Kalender	2026-12-12" "Sonstige	2026-12-13" > $N/board-durchgang-themen.tsv
: > $N/board-durchgang-stand.tsv
aw3 1 > $T/aw3.tsv; for i in $(cut -f1 $T/aw3.tsv); do print -r -- "$i	BEHALTEN	-	ok"; done > $T/erg3.txt
HALO_BD_BOARD=$T/b3.json zsh $S auswerten $T/erg3.txt $T/aw3.tsv >/dev/null 2>&1
ok "auswerten: Gegenprobe „(Teil)“ → Thema bleibt ungeprüft (kommt morgen wieder)" '! grep -q "^Seitenleiste" $N/board-durchgang-themen.tsv'
aw3 > $T/aw3.tsv; print -r -- "$(head -1 $T/aw3.tsv | cut -f1)	BEHALTEN	-	ok" > $T/erg3.txt
HALO_BD_BOARD=$T/b3.json zsh $S auswerten $T/erg3.txt $T/aw3.tsv >/dev/null 2>&1
ok "auswerten: Gegenprobe ein Eintrag ohne Ergebnis → Thema bleibt ungeprüft" '! grep -q "^Seitenleiste" $N/board-durchgang-themen.tsv'
rm -f $N/board-durchgang-themen.tsv $N/board-durchgang-vorschlaege.txt $N/2026-12-15-board-durchgang.md; mv $T/stand.alt2 $N/board-durchgang-stand.tsv

# ---------- auswerten ----------
git -C $R init -q -b main && git -C $R config user.email t@t && git -C $R config user.name t
git -C $R commit -q --allow-empty -m "Mail: veröffentlicht"; C1=$(git -C $R rev-parse --short=9 HEAD)
git -C $R tag v1.0.0
git -C $R commit -q --allow-empty -m "Mail: auf main, nicht veröffentlicht"; C2=$(git -C $R rev-parse --short=9 HEAD)
git -C $R switch -q -c neben && git -C $R commit -q --allow-empty -m "Mail: nur Nebenzweig" && C3=$(git -C $R rev-parse --short=9 HEAD) && git -C $R switch -q main
python3 -I - $T/b2.json <<'PY'
import json, sys
def e(k, body="Aufwand: 2 · Modell: Sonnet", status="Todo", title=None):
    return {"id": "PVTI_lAHODEPpks4BoBQwz" + k, "typ": "Bug", "status": status, "title": title or ("Mail: " + k),
            "body": body, "createdAt": "2026-11-01T10:00:00Z", "statusSeit": "2026-12-01T10:00:00Z"}
it = [e("E01"), e("E02"), e("E03"), e("E04", "Teil veröffentlicht. Rest: Dunkel"), e("E05", "gleich wie zwzE06"), e("E06"),
      e("E07"), e("E08"), e("E09", "GitHub #12 Absturz"), e("E10", "Meldung GitHub #12"), e("E11", "GitHub #1"),
      e("E12", "GitHub #12"), e("E13"), e("E14"), e("E15", status="Wartet auf OK"), e("E16", "siehe zwzE17"),
      e("E17", "siehe zwzE16"), e("E18", "zur Abnahme 2026-12-09"), e("E19", title="Mail: Reihe (2/3)"),
      e("E20", "Aufwand: 1 · Modell: Sonnet · wartet auf Qy5nk")]
json.dump({"items": it}, open(sys.argv[1], "w"))
PY
for n in {01..20}; do print -r -- "${P}E$n	ältester	2026-11-01	2026-12-01	Todo	Mail: E$n"; done > $T/ausw.tsv
{
  print -r -- "# Kommentar"
  print -r -- "${P}E01	SCHLIESSEN	erledigt $C1	Fix in v1.0.0"
  print -r -- "wzE02	SCHLIESSEN	erledigt $C2	auf main"
  print -r -- "${P}E03	SCHLIESSEN	erledigt $C3	nur Nebenzweig"
  print -r -- "${P}E04	SCHLIESSEN	erledigt $C1	Teil"
  print -r -- "${P}E05	SCHLIESSEN	doppelt wzE06	nennt E06"
  print -r -- "${P}E07	SCHLIESSEN	doppelt ${P}E08	gleiches Thema"
  print -r -- "${P}E09	SCHLIESSEN	doppelt ${P}E10	GitHub #12"
  print -r -- "${P}E11	SCHLIESSEN	doppelt ${P}E12	GitHub #1 vs #12"
  print -r -- "${P}E13	BEHALTEN	-	offen"
  print -r -- "${P}E15	SCHLIESSEN	erledigt $C1	wartet auf OK"
  print -r -- "${P}E16	SCHLIESSEN	doppelt ${P}E17	gegenseitig"
  print -r -- "${P}E17	SCHLIESSEN	doppelt ${P}E16	gegenseitig"
  print -r -- "${P}E18	SCHLIESSEN	erledigt $C1	Abnahme offen"
  print -r -- "${P}E19	SCHLIESSEN	erledigt $C1	Reihe"
  print -r -- "${P}E20	SCHLIESSEN	erledigt $C1	Teile offen"
  print -r -- "${P}E06	ZUSAMMENLEGEN	mit zwzE05	gleich"
  print -r -- "${P}E08	VERALTET	hängt seit 2026-11-20	keine Bewegung"
  print -r -- "${P}E10	SCHLIESSEN	weil	ohne Beleg"
  print -r -- "PVTI_fremd	SCHLIESSEN	erledigt $C1	nicht in der Auswahl"
  print -r -- "${P}E12	LOESCHEN	-	ungültige Gruppe"
  print -r -- "${P}E01	BEHALTEN	-	zweite Zeile zum selben Eintrag zählt nicht"
} > $T/erg.txt
print -l -- "${P}E14	2026-11-01" "${P}A01	2026-11-30" > $N/board-durchgang-stand.tsv
AUS=$(HALO_BD_BOARD=$T/b2.json zsh $S auswerten $T/erg.txt $T/ausw.tsv 2>$T/err.txt); RC=$?; [[ -n $HALO_BD_ZEIGEN ]] && print -r -- "$AUS" >&2
SL=$(cut -f2 $N/board-durchgang-schliessen.txt 2>/dev/null | sed "s/^$P//" | paste -sd' ' -)
VG() { awk -F'\t' -v i="$P$1" '$2 == i {print $3 "|" $5}' $N/board-durchgang-vorschlaege.txt }
ok "auswerten: Exitcode 0 und Protokollzeile" '(( RC == 0 )) && [[ ${${(f)AUS}[-1]} == "PROTOKOLL: Board-Durchgang 2026-12-15: 18/20 geprüft, 4 an neon-board (zugestellt), 14 Vorschläge, 2 ohne Ergebnis" ]]'
ok "auswerten: belegt geschlossen nur E01 (veröffentlicht), E05 (nennt Partner), E09 (gleiches GitHub #12), E16 (nicht auch E17)" '[[ $SL == "E01 E05 E09 E16" ]]'
ok "auswerten: ein AUFTRAG an neon-board (trocken) mit Beleg und board.sh-Befehl" \
  '[[ $AUS == *"TROCKEN: an_neon AUFTRAG Board-Durchgang 2026-12-15"*"${P}E01: erledigt, Fix veröffentlicht ($C1)"*"board.sh status ${P}E01 done $C1"*"${P}E05: doppelt zu ${P}E06"* ]]'
ok "auswerten: Gegenprobe auf main, aber in keinem Release → Vorschlag" '[[ $(VG E02) == "SCHLIESSEN|Beleg reicht nicht ($C2 in keinem Release): auf main" ]]'
ok "auswerten: Gegenprobe nur auf Nebenzweig → Vorschlag" '[[ $(VG E03) == "SCHLIESSEN|Beleg reicht nicht ($C3 nicht auf main): nur Nebenzweig" ]]'
ok "auswerten: Gegenprobe „Rest:“ im Text → Vorschlag" '[[ $(VG E04) == "SCHLIESSEN|Beleg reicht nicht (Text nennt einen Rest): Teil" ]]'
ok "auswerten: Gegenprobe doppelt ohne Nennung und ohne Issue → Vorschlag" '[[ $(VG E07) == SCHLIESSEN\|"Beleg reicht nicht (keiner nennt den anderen, kein gemeinsames GitHub-Issue)"* ]]'
ok "auswerten: Gegenprobe GitHub #1 ist nicht #12 → Vorschlag" '[[ $(VG E11) == SCHLIESSEN\|"Beleg reicht nicht (keiner nennt"* ]]'
ok "auswerten: Gegenprobe Wartet auf OK, offene Abnahme, Reihe n/m, wartet auf Teile → Vorschlag" \
  '[[ $(VG E15) == *"(Status Wartet auf OK)"* && $(VG E18) == *"(Abnahme offen)"* && $(VG E19) == *"(Reihe n/m)"* && $(VG E20) == *"(wartet auf Teil-Einträge)"* ]]'
ok "auswerten: gegenseitig doppelt → nur der erste geschlossen, der zweite Vorschlag" '[[ $(VG E17) == *"(Partner wird selbst als doppelt geschlossen)"* ]]'
ok "auswerten: SCHLIESSEN ohne gültigen Beleg → Vorschlag" '[[ $(VG E10) == *"weder „erledigt <Hash>“ noch „doppelt <Kennung>“"* ]]'
ok "auswerten: ZUSAMMENLEGEN, VERALTET, BEHALTEN → Vorschläge mit Beleg" \
  '[[ $(awk -F"\t" -v i=${P}E06 "\$2 == i {print \$3 \"|\" \$4}" $N/board-durchgang-vorschlaege.txt) == "ZUSAMMENLEGEN|mit zwzE05" && $(VG E08) == "VERALTET|keine Bewegung" && $(VG E13) == "BEHALTEN|offen" ]]'
ok "auswerten: alle Vorschläge „neu“ und mit Datum" '[[ $(awk -F"\t" "\$1 != \"2026-12-15\" || \$6 != \"neu\"" $N/board-durchgang-vorschlaege.txt | wc -l | tr -d " ") == 0 ]]'
ok "auswerten: fremde Kennung, ungültige Gruppe und doppelte Zeile übergangen" '[[ -z $(VG fremd) && -z $(VG E12) && $(grep -c "^2026-12-15	${P}E01	" $N/board-durchgang-vorschlaege.txt) == 0 ]]'
ok "auswerten: Prüfstand für jeden Eintrag mit Ergebnis heute, E14 (ohne Zeile) und E12 (ungültig) bleiben alt, fremde Zeilen bleiben" \
  '[[ $(grep -c "	2026-12-15$" $N/board-durchgang-stand.tsv) == 18 && $(grep "^${P}E14	" $N/board-durchgang-stand.tsv) == *2026-11-01 && -z $(grep "^${P}E12	" $N/board-durchgang-stand.tsv) && $(grep "^${P}A01	" $N/board-durchgang-stand.tsv) == *2026-11-30 ]]'
ok "auswerten: Bericht mit Abschnitt „Ergebnis (Skript)“ und den Fehlenden" '[[ $(<$N/2026-12-15-board-durchgang.md) == *"## Ergebnis (Skript)"*"Ohne Ergebnis (bleiben fällig): ${P}E12, ${P}E14"* ]]'
ok "auswerten: Board nicht lesbar → Exitcode 2, nichts geschrieben" \
  'print kaputt > $T/kaputt.json; cp $N/board-durchgang-stand.tsv $T/st.vor; HALO_BD_BOARD=$T/kaputt.json zsh $S auswerten $T/erg.txt $T/ausw.tsv >/dev/null 2>&1; (( $? == 2 )) && cmp -s $T/st.vor $N/board-durchgang-stand.tsv'
ok "zugestellt: „neu“ wird „gemeldet“" 'zsh $S zugestellt && [[ $(awk -F"\t" "\$6 == \"neu\"" $N/board-durchgang-vorschlaege.txt | wc -l | tr -d " ") == 0 && $(grep -c "	gemeldet$" $N/board-durchgang-vorschlaege.txt) == 14 ]]'

# ---------- Sperren: der Board-Durchgang setzt keine mehr, gibt nur frei (Regelsatz 29.12.2026, Sätze 2, 3, 5) ----------
# (a) WARTET-Zeilen aus der Ergebnisdatei werden ignoriert: kein board.sh wartet, keine Notiz, kein Vorschlag, kein Protokoll „gesperrt“
print -r -- "${P}E13	WARTET	wartet auf ${P}E08	Eintrag nennt: erst nach dem anderen Eintrag bauen, gehört dazu" > $T/erg-w.txt
rm -f $N/board-durchgang-vorschlaege.txt $N/board-durchgang-wartet.tsv
AW2=$(HALO_BD_BOARD=$T/b2.json zsh $S auswerten $T/erg-w.txt $T/ausw.tsv 2>/dev/null)
ok "sperren (a): WARTET-Zeile sperrt nicht (kein wartet, keine Notiz, kein Vorschlag, kein Protokoll)" \
  '[[ $AW2 != *"board.sh wartet"* && $AW2 != *"gesperrt"* && $AW2 != *"notiz"* && ! -s $N/board-durchgang-vorschlaege.txt && ! -e $N/board-durchgang-wartet.tsv ]]'
ok "sperren (a): das Skript schreibt „wartet“ nur noch mit --frei" \
  '[[ -z $(grep -n "board_schreiben wartet" $S | grep -v -- "--frei") ]]'
# (b)/(c) Freigabe im eigenen Git-Repo mit origin/main
G=$T/gitfrei; git init -q -b main $G && git -C $G config user.email t@t && git -C $G config user.name t
print a > $G/a.txt; git -C $G add a.txt; git -C $G commit -q -m "Basis"
git -C $G switch -q -c feat; print b > $G/f.txt; git -C $G add f.txt; git -C $G commit -q -m "Mail: Funktion f"; CF=$(git -C $G rev-parse --short=9 HEAD)
print c > $G/g.txt; git -C $G add g.txt; git -C $G commit -q -m "Mail: Funktion g"; CG=$(git -C $G rev-parse --short=9 HEAD)
git -C $G switch -q main; print x > $G/m.txt; git -C $G add m.txt; git -C $G commit -q -m "Mail: auf main"; CM=$(git -C $G rev-parse --short=9 HEAD)
git -C $G cherry-pick $CF >/dev/null 2>&1; CF2=$(git -C $G rev-parse --short=9 HEAD)
git -C $G update-ref refs/remotes/origin/main main
FREIJ=$T/frei.json; ARCH=$T/frei-archiv.md
print -r -- "x | PVTI_lAHODEPpks4BoBQwzDone5 | Done | Mail: erledigt" > $ARCH
python3 -I - $FREIJ "$CF" "$CG" "$CM" <<'PY'
import json, sys
cf, cg, cm = sys.argv[2:5]
def e(k, w, status="Todo"):
    return {"id": "PVTI_lAHODEPpks4BoBQwz" + k, "typ": "Bug", "status": status, "title": "Mail: " + k,
            "body": "Aufwand: 2 · Modell: Sonnet · wartet auf " + w, "createdAt": "2026-11-01T10:00:00Z", "statusSeit": "2026-12-01T10:00:00Z"}
it = [e("Z01", cf), e("Z02", cg), e("Z03", "pruef/feat-zweig"), e("Z04", "deadbeefcafe1234"), e("Z05", cm), e("Z06", "Done5"),
      e("Z07", "Qy5nk"), e("Z08", cg + " (pruef/feat-zweig)"), e("Z09", "Zweig pruef/weg-20261227", "In Progress"),
      {"id": "PVTI_lAHODEPpks4BoBQwzQy5nk", "typ": "Bug", "status": "Todo", "title": "Mail: offen", "body": "x"}]
json.dump({"items": it}, open(sys.argv[1], "w"))
PY
FR() { HALO_BD_BOARD=$FREIJ HALO_ARCHIV=$ARCH HALO_BD_REPO=$G zsh $S freigeben 2>/dev/null }
rm -rf $N; mkdir -p $N
FO=$(FR)
FM=$(<$N/2026-12-15-board-durchgang-frei.md)
fr() { [[ $FO == *"TROCKEN: board.sh wartet ${P}$1 --frei"* ]] }
ok "sperren (b): gleiche Änderung unter anderer Nummer ($CF als $CF2 auf main) löst die Sperre" 'fr Z01 && [[ $FM == *"$CF ist als gleiche Änderung auf main"* ]]'
ok "sperren (b): Commit ist Vorfahr von main → frei" 'fr Z05'
ok "sperren (b): alle genannten Einträge Done (Archiv) → frei" 'fr Z06'
ok "sperren (b): Gegenprobe Commit nur auf dem Zweig → bleibt, und nicht „nicht prüfbar“" '! fr Z02 && [[ $FM != *"Z02"* ]]'
ok "sperren (b): Gegenprobe genannter Eintrag noch offen → bleibt" '! fr Z07'
ok "sperren (b): Gegenprobe Zweigname allein löst nie (auch Text mit Zweig; Commit nur auf dem Zweig mit Zweig im Hinweis bleibt auch)" '! fr Z03 && ! fr Z08 && ! fr Z09'
ok "sperren (b): Gegenprobe unbekannter oder verschwundener Commit löst nie" '! fr Z04'
ok "sperren (b): nur Z01, Z05, Z06 freigegeben" '[[ $(grep -c "TROCKEN: board.sh wartet" <<< $FO) == 3 ]]'
ok "sperren (c): Bericht nennt Zweig-, Text- und unbekannte-Commit-Sperren mit voller Kennung" \
  '[[ $FM == *"hängende Sperren"*"${P}Z03 (kein Commit"*"${P}Z04 (Commit deadbeefcafe1234 im Klon unbekannt)"*"${P}Z09"* ]]'
ok "sperren (c): Gegenprobe Freigegebene und Wartende mit prüfbarer Voraussetzung stehen nicht darin" \
  '[[ ${FM##*hängende Sperren} != *"${P}Z01"* && ${FM##*hängende Sperren} != *"${P}Z02"* && ${FM##*hängende Sperren} != *"${P}Z05"* && ${FM##*hängende Sperren} != *"${P}Z07"* && ${FM##*hängende Sperren} != *"${P}Z08"* ]]'

# ---------- lauf (Attrappe statt claude) ----------
rm -rf $N; mkdir -p $N
cat > $T/claude.zsh <<'E'
#!/bin/zsh
print -r -- "$*" > $HALO_TEST_ARGS
print -r -- "${HALO_BOARD_NUR_LESEN:-leer}" > $HALO_TEST_NUR
erg=${${${(M)${(f)argv[-1]}:#Ergebnisdatei: /*}[-1]}#Ergebnisdatei: }; erg=${erg%% *}
[[ -n $HALO_TEST_LEER ]] && exit 3
[[ $argv[-1] =~ 'Titel\): ([^[:space:]]+)' ]] && aw=$match[1]
for i in ${(f)"$(cut -f1 ${aw:-/dev/null})"}; do print -r -- "$i	BEHALTEN	-	geprüft"; done > $erg
E
export HALO_TEST_ARGS=$T/args.txt HALO_TEST_NUR=$T/nur.txt
export BD_ANZAHL=15   # (die Läufe unten rechnen mit 15 je Tag; die Themenauswahl prüft der Abschnitt oben)
L() { HALO_BD_BOARD=$T/board.json HALO_BD_CLAUDE="zsh $T/claude.zsh" zsh $S lauf $R 2>>$T/err.txt }
OUT=$(L); RC=$?
ok "lauf: Exitcode 0, Lauf „ok“ vermerkt, danach nicht mehr fällig" '(( RC == 0 )) && [[ $(cut -f3 $N/board-durchgang.lauf) == ok ]] && ! f luecke'
ok "lauf: Sonnet mit --model sonnet und Board nur lesend (HALO_BOARD_NUR_LESEN=1)" '[[ $(<$T/args.txt) == *"-p --model sonnet --permission-mode auto"* && $(<$T/nur.txt) == 1 ]]'
ok "lauf: Auswahldatei und Prüfstand (15 Einträge heute)" '[[ $(grep -c . $N/2026-12-15-board-durchgang-auswahl.tsv) == 15 && $(grep -c "	2026-12-15$" $N/board-durchgang-stand.tsv) == 15 ]]'
ok "lauf: Auftrag (tests/board-durchgang-auftrag.md) im Prompt" '[[ $(<$T/args.txt) == *"Auftrag „Board-Durchgang“"*"JETZT: Board-Durchgang 2026-12-15 mit sonnet"* ]]'
ok "lauf: Thema des Tages und Übersicht aller Einträge des Themas im Prompt" '[[ $(<$T/args.txt) == *"Thema des Tages: Mail. Übersicht ALLER offenen Einträge"*"2026-12-15-board-durchgang-thema.tsv"* ]] && (( $(grep -c . $N/2026-12-15-board-durchgang-thema.tsv) == 20 ))'
ok "lauf: keine Nachricht an neon-board ohne belegtes Schließen" '[[ $OUT != *"AUFTRAG Board-Durchgang"* ]]'
ok "sperren (a): lauf fragt nicht mehr „jetzt baubar?“ (keine Baubar-Datei, nicht im Prompt, keine Merkdatei)" \
  '[[ ! -e $N/2026-12-15-board-durchgang-baubar.tsv && ! -e $N/baubar-stand.tsv && $(<$T/args.txt) != *"nur Zeilen WARTET"* ]]'
rm -f $N/board-durchgang.lauf
OUT=$(HALO_TEST_LEER=1 L); RC=$?
ok "lauf: Sonnet ohne Ergebnis → Exitcode 1, „fehler“, noch fällig (ein Versuch)" '(( RC == 1 )) && [[ $(cut -f3 $N/board-durchgang.lauf) == fehler ]] && f luecke'
OUT=$(HALO_TEST_LEER=1 L)
ok "lauf: nach zwei gescheiterten Versuchen nicht mehr fällig" '! f luecke'
rm -f $N/board-durchgang.lauf
for n in {01..20}; do print -r -- "${P}A$n	2026-12-14"; done > $N/board-durchgang-stand.tsv
rm -f $T/args.txt; OUT=$(L); RC=$?
ok "lauf: nichts fällig → „leer“, kein Claude-Aufruf" '(( RC == 0 )) && [[ $(cut -f3 $N/board-durchgang.lauf) == leer && ! -e $T/args.txt ]]'
mkdir $N/board-durchgang.lock.d
ok "lauf: Sperre → zweiter Lauf beginnt nicht" '[[ $(L) == "Board-Durchgang läuft schon" ]]'
rmdir $N/board-durchgang.lock.d

# ---------- board.sh: Lesesperre ----------
mkdir -p $T/bin; print -r -- '#!/bin/zsh
print -r -- "$*" >> '$T'/gh.log; exit 1' > $T/bin/gh; chmod +x $T/bin/gh
print -r -- '{"items":[{"id":"PVTI_x1","typ":"Bug","status":"Todo","title":"Mail: x","content":{"body":""}}]}' > $T/zw.json
B() { PATH=$T/bin:$PATH GH_WDH_BEFEHL=$T/bin/gh HALO_BOARD_ZWISCHEN=$T/zw.json HALO_BOARD_ZWISCHEN_S=100000 HALO_BOARD_WARTESCHLANGE=$T/ws.txt \
      HALO_BOARD_ALTER=$T/alter.json HALO_BOARD_ALTER_LEITSTAND=/dev/null HALO_ARCHIV=$T/archiv.md zsh $HIER/board.sh "$@" }
for b in status notiz neu titel text archiv wiederherstellen nachtragen; do
  out=$(HALO_BOARD_NUR_LESEN=1 B $b PVTI_x1 done 2>&1); rc=$?
  ok "board.sh: Lesesperre sperrt „$b“ vor jedem gh-Aufruf" '(( rc == 1 )) && [[ $out == *"„$b“ ist gesperrt"* && ! -e $T/gh.log && ! -e $T/ws.txt ]]'
done
print -r -- "2026-12-15 10:00:00	notiz	PVTI_x1	eA==	x" > $T/ws.txt
out=$(HALO_BOARD_NUR_LESEN=1 B liste 2>&1); rc=$?
ok "board.sh: Gegenprobe „liste“ unter der Sperre liest, trägt die Warteschlange nicht nach" '(( rc == 0 )) && [[ $out == *"PVTI_x1  Bug  Todo  Mail: x"* && ! -e $T/gh.log && $(<$T/ws.txt) == *"notiz	PVTI_x1"* ]]'
out=$(B unbekannt 2>&1)
ok "board.sh: Gegenprobe ohne Sperre greift die Lesesperre nicht" '[[ $out != *"ist gesperrt"* ]]'

# ---------- tagesroutine.sh: Aufruf ----------
TR=$HIER/tagesroutine.sh
ok "tagesroutine: Lücke an den Wartestellen ohne belegten Mac und ohne 5-Stunden-Bremse" \
  'grep -qF "[[ \$2 == (nichts_passend|spar_warten|abgearbeitet|leerer_plan|ausgelassen) ]] && board_durchgang luecke" $TR'
ok "tagesroutine: „spaet“ zu Beginn jeder Schleifenrunde, „ende“ nach der Schleife außer nach Pause oder Limit" \
  'grep -qx "  board_durchgang spaet" $TR && grep -qF "[[ \$ENDGRUND != (Pause*|Limit*) ]] && board_durchgang ende" $TR'
ok "tagesroutine: Schlüssel BOARD_DURCHGANG und BOARD_DURCHGANG_AB (Standard an, 20:00) und in tagesroutine.conf" \
  'grep -q "BOARD_DURCHGANG an  BOARD_DURCHGANG_AB 20:00" $TR && grep -qx "BOARD_DURCHGANG=an" $HIER/tagesroutine.conf && grep -qx "BOARD_DURCHGANG_AB=20:00" $HIER/tagesroutine.conf'
# Funktion board_durchgang aus dem Skript mit einer Attrappe für board-durchgang.zsh
fn=$(awk '/^board_durchgang\(\) \{/,/^\}/' $TR)
cat > $T/bd-attrappe.zsh <<'E'
print -r -- "$*" >> $BDA_LOG
[[ $1 == faellig ]] && { [[ -n $BDA_FAELLIG ]] && { print "fällig ($2)"; exit 0 }; print "nicht fällig"; exit 1 }
print "PROTOKOLL: Board-Durchgang: Attrappe"
E
tr_fn() {   # <Schalter> <TROCKEN> <fällig> <Anlass>
  ( typeset -A KONF; KONF=(BOARD_DURCHGANG $1 BOARD_DURCHGANG_AB 20:00); TROCKEN=$2 BD_SKRIPT=$T/bd-attrappe.zsh REPO=$R
    export BDA_LOG=$T/bda.log BDA_FAELLIG=$3; log() { print -r -- "$*" >> $T/trlog.txt }
    eval "$fn"; board_durchgang $4 )
}
rm -f $T/bda.log; tr_fn an "" 1 luecke
ok "tagesroutine: fällig → faellig, dann lauf mit Repo" '[[ $(<$T/bda.log) == "faellig luecke"$'"'"'\n'"'"'"lauf $R" ]]'
rm -f $T/bda.log; tr_fn an "" "" spaet
ok "tagesroutine: Gegenprobe nicht fällig → kein Lauf" '[[ $(<$T/bda.log) == "faellig spaet" ]]'
rm -f $T/bda.log; tr_fn aus "" 1 luecke; tr_fn an 1 1 luecke
ok "tagesroutine: Gegenprobe Schalter aus oder Trockenlauf → nichts" '[[ ! -e $T/bda.log ]]'

# ---------- morgenbrief.sh: Vorschläge an den director ----------
mfn=$(awk '/^board_durchgang_melden\(\) \{/,/^\}/' $HIER/morgenbrief.sh)
mb() {   # <Zustellung 0|1>
  ( NACHT=$T/mb TROCKEN= REPO=$R; log() { print -r -- "$*" >> $T/mblog.txt }
    an_neon() { print -r -- "$HALO_NEON_SITZUNG|$1" >> $T/mbnach.txt; return $MB_RC }
    MB_RC=$1; eval "$mfn"; board_durchgang_melden )
}
mkdir -p $T/mb; rm -f $T/mbnach.txt
print -l -- "2026-12-15	${P}E07	SCHLIESSEN	doppelt x	Beleg reicht nicht	neu" "2026-12-15	${P}E13	BEHALTEN	-	offen	neu" \
  "2026-12-14	${P}E99	VERALTET	hängt	alt	gemeldet" > $T/mb/board-durchgang-vorschlaege.txt
mb 1
ok "morgenbrief: Zustellung gescheitert → Vorschläge bleiben „neu“" '[[ $(grep -c "	neu$" $T/mb/board-durchgang-vorschlaege.txt) == 2 ]]'
rm -f $T/mbnach.txt; mb 0
ok "morgenbrief: eine INFO an den director mit Zahl und Gruppen, danach „gemeldet“" \
  '[[ $(<$T/mbnach.txt) == "director|INFO Board-Durchgang: 2 neue Vorschläge (1 schliessen, 1 behalten);"* && $(grep -c "	neu$" $T/mb/board-durchgang-vorschlaege.txt) == 0 ]]'
rm -f $T/mbnach.txt; mb 0
ok "morgenbrief: Gegenprobe ohne neue Vorschläge → keine Nachricht" '[[ ! -e $T/mbnach.txt ]]'

# ---------- Sparmodus-Kandidaten: Reste großer Einträge ----------
print -r -- '{"items":[{"id":"PVTI_r1","typ":"Bug","status":"Todo","title":"Mail: Rest eines Großen","body":"Teil in v3.41.0 veröffentlicht, Rest: Kopfzeile.\nAufwand: 2 · Modell: Sonnet"},
{"id":"PVTI_r2","typ":"Bug","status":"Todo","title":"Mail: normal","body":"Aufwand: 2 · Modell: Sonnet"}]}' > $T/spar.json
K=$(HALO_SPAR_BOARD=$T/spar.json HALO_VORRANG=/dev/null HALO_SPAR_HAEUFUNG=/dev/null SPAR_MAX_AUFWAND=4 zsh $HIER/spar-aufwand.zsh kandidaten /dev/null 2>/dev/null)
ok "Sparmodus: Rest eines großen Eintrags ist Kandidat mit Hinweis „nur den Rest prüfen“" '[[ $K == *"PVTI_r1	Rest eines größeren Eintrags: nur den Rest prüfen (Maintainer 8.12.2026)	Mail: Rest eines Großen"* ]]'
ok "Sparmodus: Gegenprobe ohne „Rest:“ kein Hinweis" '[[ $K == *"PVTI_r2	-	Mail: normal"* ]]'
ok "Sparmodus-Auftrag: prüft IMMER, auch Reste großer Einträge; ohne Vorrang-Zeilen gilt die Aufwandsauswahl" \
  'grep -q "IMMER" $HIER/tagesroutine-auftrag.md && grep -q "Reste großer Einträge" $HIER/tagesroutine-auftrag.md && ! grep -q "Steht keine Board-Zeile darin: Ergebnis" $HIER/tagesroutine-auftrag.md'

exit $FEHLER
