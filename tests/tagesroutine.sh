#!/bin/zsh
export HALO_LAUF=tagesroutine
# Tagesroutine auf neon (Auftrag stufe-6, 10.11.2026): Mo–Fr ab 09:00, Sa/So ab 09:00 (Maintainer 13.11.2026,
# START_WOCHENENDE) arbeitet Claude Code die Aufgabenliste ab, bis spätestens 22:00. Gestartet vom LaunchAgent at.halo-spaces.tagesroutine
# (Interpreter /bin/zsh: keine Bildschirmprüfungen mit Maus); die Datei wird wie nachtlauf.sh nach
# ~/.config/halo-spaces/ kopiert, nicht aus dem Checkout benutzt.
#   tagesroutine.sh [<Repo-Ordner>]
#   tagesroutine.sh --trocken [<Repo>]   nur Sollkurve, Modellwahl und Entscheidung zeigen: kein Claude,
#                                        keine Pause, kein Push, kein Board, nichts geschrieben
# Regeln (Auftrag): je Eintrag committen, nie nach main pushen – es pusht nur der Nachtlauf. Seit 18.11.2026
# (Maintainer: „hier folge ich deiner empfehlung“, ENTSCHEIDUNGEN.md) arbeitet Claude in einer eigenen Arbeitskopie
# ~/halo-tagesroutine (HALO_TR_WT) auf dem Zweig pruef/tagesroutine-<datum> (neu von origin/main) und committet nur
# dort; main in ~/halo-spaces bleibt frei von Commits der Tagesroutine (vorher blockierten sie Release unter Tage).
# Fertiges schiebt das Skript (nicht Claude) ohne Force auf den gleichnamigen Prüfzweig auf GitHub (nur Linux und
# statisch, belegt neon nicht). Nach main kommt der Zweig im Volldampf über den Wächter tests/zwischen-schleife.zsh
# (grüner Stand), sonst nimmt ihn der Nachtlauf mit (Schritt 0 b: git merge nach main). Am Ende des Tages löscht das
# Skript den Zweig auf GitHub nur, wenn er schon in origin/main steckt, und löst die Arbeitskopie vom Zweig
# (detached), damit tests/aufraeumen.sh ihn nach der Übernahme löschen kann. Nichts veröffentlichen.
#   Probe: HALO_TR_WT=<Ordner> tagesroutine.sh --arbeitskopie <Zweig> [<Repo>]   Arbeitskopie anlegen bzw. umschalten
# Vor jeder Claude-Runde zieht das Skript origin/main in den Zweig nach (main_nachziehen: git merge --no-ff, nie Rebase,
# der Zweig liegt schon auf GitHub; Fable-Agent im Auftrag des Maintainers, 21.11.2026). Anlass: der Zweig entstand
# morgens von origin/main und lag abends 22 Commits zurück, seine CI-Läufe meldeten Flackern von Prüfungen, die auf
# main schon behoben waren. Bei Ungespeichertem oder Konflikt bleibt der Zweig, wie er ist (Zeile im Protokoll).
#   Probe: HALO_TR_WT=<Ordner> tagesroutine.sh --nachziehen <Zweig> [<Repo>]     origin/main in den Zweig übernehmen
# Einzige Ausnahme (Maintainer 15.11.2026, ENTSCHEIDUNGEN.md): Release unter Tage nach fehlgeschlagenem Nachtlauf.
#   Erste Plan-Runde bekommt rut_zeile (tests/release-nachtlauf-gescheitert.sh); bei „ja“ entscheidet der Director
#   und veröffentlicht nur über tests/release-unter-tage.sh (erzwingt Uhrzeit, ein Release je Tag, belegt, grüne CI
#   samt Windows über NUR_CI=1 release.sh). Ergebnis in <datum>-release-unter-tage.erg → Bericht, iPhone [info].
# Tag-Release (Probe ab Do 3.12.2026, seit 10.12.2026 dauerhaft und täglich; Fable 30.11.2026 im Auftrag des Maintainers, docs/release.md „Tag-Release“
#   Punkte 1–8; verdrahtet im Auftrag des director 1.12.2026): ab TAGREL_BEGINN (13:00) zwischen zwei Runden zuerst die
#   Vorprüfung ohne Sprachmodell tests/release-unter-tage.sh --tag --vorab. Belegt (Mac mini, Ungespeichertes, Fetch): ohne
#   Claude warten, alle TAGREL_ABSTAND Minuten erneut, neue Versuche bis TAGREL_LETZTER_VERSUCH (14:50, damit die Runde das
#   Skript vor 15:00 aufruft); sonst fällt es aus. Passt der Stand (oder entscheidet der Director über weniger als drei
#   Produkt-Commits), eine Tag-Release-Runde (Auftrag „Tag-Release“): Version, README-Commit, Notizen, dann
#   tests/release-unter-tage.sh --tag (erzwingt alles erneut, Windows einmal wiederholt, Veröffentlichung bis 16:00).
#   Endet der Lauf vorher, wartet das Skript ohne Claude auf 13:00 bzw. den nächsten Versuch. Ergebnis
#   <datum>-tag-release.erg → Bericht „## Tag-Release“, iPhone [info]. Vor dem 3.12.2026 nichts.
#   Probe: HALO_JETZT=<ISO> tagesroutine.sh --tag-release faellig <stand: -|warten|fertig> <bis Unix-Sek.> [<Repo>]
#          tagesroutine.sh --tag-release deuten "<Zeile der Vorprüfung>" [<Repo>]
# Zwischen-Releases im Volldampf (Maintainer 17.11.2026) macht nicht dieses Skript, sondern der eigenständige Wächter
#   tests/zwischen-schleife.zsh (von Hand gestartet, eigener Worktree); hier nur sein Zustand in Trockenlauf und Bericht.
# Kontingent vor jedem neuen Eintrag (tests/kontingent.sh), Sollkurve statt Tagesanteil:
#   Soll = Stunden seit dem Reset (Di 00:00 UTC, Wiener Zeit 01:00 im Winter, 02:00 im Sommer) / 168 × 100 %, Abstand = Ist − Soll.
#   Auch nach einem freien Reset (Anker, wochen_reset_erkennen in lauf-hilfen.zsh) gilt diese Kurve (Maintainer 23.11.2026:
#   „immer von dienstag 01:00 auf dienstag 01:00“; ersetzt „Soll bis nächster Reset“ ab dem Anker vom 18.11.2026), der
#   Anker steht nur noch als Information im Trockenlauf. Rechenstück wochen_soll aus lauf-hilfen.zsh (WOCHE_DEF_PY).
#   Im Volldampf zeigt Soll die vergangene Zeit der Kalenderwoche (Maintainer 20.11.2026, kalender_woche in WOCHE_DEF_PY,
#   resetsAt aus kontingent.json, auch nach einem freien Reset); es bremst dort nicht (Volldampf ist der Override).
#   Abstand > 0 → Sparmodus, auch über SPAR_MAX (Maintainer 12.12.2026, Punkt (f): kein „nichts Neues“ mehr bei Abstand > SPAR_MAX;
#   SPAR_MAX bleibt als Schlüssel bestehen, bremst hier nicht mehr; Maintainer 12.11.2026): Rate = (100 − Ist − RESERVE_NACHT) / Stunden bis zum Reset (nie negativ; montags Reserve 1 statt
#   RESERVE_NACHT, Ziel 99 %, Maintainer 8.12.2026 Punkt 3); seit START
#   angesparte Punkte (Rate × Stunden − heute im Sparmodus verbraucht) müssen die geschätzten Kosten je
#   Eintrag decken (SPAR_KOSTEN_JE_EINTRAG, ab 3 Messungen deren Mittel), sonst bis zur vollen Stunde
#   warten; nur SPAR_MODELL (Standard sonnet, bis 8.12.2026 haiku; Maintainer 8.12.2026 Punkt 4: „mit Sonnet statt Haiku
#   bis zu fünf kleine App-Einträge am Tag“; die feste Tagesgrenze entfällt seit Maintainer 11.12.2026, es zählt nur die
#   Kostenprüfung oben), nur vom director vorsortierte Einträge und danach Einträge mit „Aufwand: <n> · Modell: Sonnet“,
#   n ≤ SPAR_MAX_AUFWAND (Standard 4, tests/spar-aufwand.zsh); Messungen in ~/halo-nacht/tagesroutine-spar.tsv (HALO_SPAR_DATEI).
#   Design-Ausnahme (Maintainer „Ja“ 2.12.2026): steht das heutige Datum in ~/halo-nacht/design-ausnahme.txt
#   (HALO_DESIGN_AUSNAHME; eine Zeile JJJJ-MM-TT, „#“ Kommentar), bearbeitet der Sparmodus Einträge „design“ mit
#   MODELL_STARK (eine Plan-Runde, falls noch kein Plan); alle anderen Einträge bleiben im Sparmodus.
#   < −WEIT_DARUNTER → alle mit Opus (Fable nur nach Regel); sonst komplexe Opus, Routine Sonnet.
#   Im Volldampf zusätzlich der Fenster-Takt (18.11.2026, fenster_takt in lauf-hilfen.zsh, wie der Auslastungswächter):
#   5-Stunden-Fenster über verstrichenem Anteil + FENSTER_RESERVE (25) → nichts Neues, bis der Takt aufholt (höchstens volle Stunde).
#   Im Volldampf außerdem die Kontingent-Drossel (19.11.2026, seit 20.11.2026 Verbrauch gegen vergangene Zeit der Kalenderwoche,
#   drossel_stufe in lauf-hilfen.zsh, Stufe gemeinsam mit dem Auslastungswächter): ab 0/5/15 Punkten über der Zeit Stufe 1 kein
#   Fable; 2 nur jede zweite Runde; 3 nichts Neues bis zur vollen Stunde (roter Prüfzweig und Release unter Tage nie gebremst).
#   5-Stunden-Fenster ≥ FUENF_STUNDEN_MAX → nichts Neues bis zum Fensterende, höchstens bis zur vollen
#   Stunde (Pause über pausen.txt), dann neu entscheiden. Jedes Warten ohne Claude, nur bis LETZTER_BEGINN
#   (danach beginnt kein Eintrag mehr; Maintainer 12.11.2026: warten statt enden, höchstens bis 22:00).
# Plan abgearbeitet (Maintainer 13.11.2026, „Ja“ zum Vorschlag): kein Ende, sondern ohne Claude bis zur
#   nächsten vollen Stunde warten (nichts_passend_weiter, nur vor LETZTER_BEGINN), Kontingent neu lesen und
#   eine neue Plan-Runde (Plan <datum>-tagesroutine-plan-<n>.tsv, heute Bearbeitetes ausgeschlossen).
#   Ein leerer Plan ist ebenfalls kein Ende (Berichtigung von neon 14.11.2026): warten wie oben, Bericht
#   „Plan-Runde n: 0 Einträge, nächste Planung HH:00“. Ende nur nach LETZTER_BEGINN oder nach 3 Plan-Runden
#   hintereinander mit Einträgen, aber ohne erledigten (leere Pläne zählen nicht; nach_plan).
#   Nach einem leeren Plan wird die nächste Plan-Runde ohne Claude ausgelassen, solange sich nichts geändert hat
#   (Fingerabdruck, plan_fingerabdruck; Logikprüfung 27.11.2026 Punkt 7), spätestens nach 4 Stunden wieder echt.
# Sparmodus-Arbeit (Maintainer 2.12.2026, Entwurf orga ~/halo-orga/vorschlag-sparmodus.md, Bau Fr 4.12., scharf Mo 7.12. 09:00):
#   an jeder Wartestelle ohne Claude (warten/spar_warten, nichts_passend, ausgelassene, leere bzw. abgearbeitete Plan-Runde,
#   seit 10.12.2026 auch zu Beginn jeder Wartezeit bei belegtem Mac mini, Grund „belegt“)
#   schreibt das Skript „Wartezeit ohne Claude bis HH:MM (<Grund>)“ ins Protokoll (der Wecker im Leitstand liest sie) und ruft
#   bei SPAR_ARBEIT=an|trocken tests/sparmodus-arbeit.zsh <bis> <Grund> auf (kein Sprachmodell, kehrt sofort zurück);
#   Bericht „## Sparmodus-Arbeit“ aus ~/halo-nacht/<datum>-sparmodus-arbeit.md. Standard SPAR_ARBEIT=aus.
#   Vorrang-Liste des directors (~/halo-nacht/vorrang.txt, vorrang_eintraege in lauf-hilfen.zsh): Board-Zeilen gehen jeder
#   Plan-Runde als „zuerst planen“ mit; Zeilen „spar: …“ liest nur die Sparmodus-Arbeit.
# Häufung (Maintainer 14.11.2026, „der automatismus soll natürlich bei der tagesroutine und auch bei der
#   nachtroutine automatisch eingesetzt werden“): vor jeder Plan-Runde (auch beim stündlichen Neuplanen)
#   tests/haeufung.py; Gruppen und Zuschläge aus ~/halo-nacht/<datum>-haeufung.md sind für den Plan verbindlich.
#   Dieselbe Datei hat den Abschnitt „Alter (Skript)“ (Alters-Zuschlag, Board-Eintrag „Ablauf: Alter der Einträge …“, 20.11.2026).
# Tageslimit MAX_COMMITS_TAG zählt nur Commits dieses Laufs: Autorzeit innerhalb einer eigenen Claude-Runde
#   (übersteht Rebase und Amend, fremde Commits außerhalb der Runden zählen nicht). Probe:
#   HALO_RUNDEN_ZEIT="<von> <bis>;…" (Unix-Sekunden) tagesroutine.sh --zaehlen [<Repo>]
# Volldampf (Maintainer 13.11.2026, docs/testrechner.md „Volldampf“, Datei ~/halo-nacht/volldampf.txt, Hilfen in
#   lauf-hilfen.zsh): solange aktiv, bremsen Sollkurve und Sparmodus nicht (Modellwahl wie im Normalbetrieb),
#   statt MAX_COMMITS_TAG gilt MAX_COMMITS_VOLLDAMPF (0 = keine Grenze, Maintainer 17.11.2026), Fable ohne Soll-Bedingung bei 5-Stunden-Fenster unter FABLE_5H_MAX_VOLLDAMPF und
#   „Fable only“ höchstens FABLE_WOCHE_MAX (nicht lesbar: kein Halt, im Bericht vermerkt); das 5-Stunden-Fenster
#   bremst wie sonst. Vor jeder Entscheidung pausiert volldampf_wochenlimit_pruefen Volldampf, sobald die Woche
#   VOLLDAMPF_WOCHE_ENDE erreicht (dann normale Regeln); nach dem erkannten freien Reset läuft er von selbst weiter
#   (Maintainer 18.11.2026, vorher dauerhaftes Ende). Bericht und „Kurz:“ nennen den Zustand. Probe: HALO_VOLLDAMPF_DATEI.
#   Beginn (Maintainer 16.11.2026: „nur solange volldampf läuft“): der LaunchAgent startet täglich um 08:45; mit
#   Volldampf beginnt das Zeitfenster um START_VOLLDAMPF (nahtlos nach dem Nachtlauf, der bis 08:45 Fortsetzungen
#   macht; die Tagesroutine wartet auf sein Ende, lauf.lock), ohne Volldampf wartet das Skript ohne Claude bis
#   START bzw. START_WOCHENENDE (WARTE_START, höchstens 60 Minuten vor dem Beginn).
# Schwellen: ~/.config/halo-spaces/tagesroutine.conf (HALO_TAGESROUTINE_CONF), sonst die neben dem Skript.
# Zum Proben: HALO_JETZT=<ISO-Zeit mit Zone> ersetzt die Uhr; HALO_KONTINGENT_WOCHE / HALO_KONTINGENT_5H
# (Prozent) ersetzen kontingent.sh, HALO_KONTINGENT_5H_ENDE=<ISO-Zeit> das Ende des 5-Stunden-Fensters.
# Bericht: ~/halo-berichte/<datum>-tagesroutine.md (immer, auch bei „nichts Neues“). Pausieren: nur über
# ~/halo-nacht/pausen.txt (pause_setzen tagesroutine <bis> <Grund>, tests/lauf-hilfen.zsh).
emulate -L zsh
setopt extendedglob
export TZ=Europe/Vienna

TROCKEN= ZAEHLEN= NICHTSPASSEND= AK_PROBE=
[[ $1 == --arbeitskopie ]] && { AK_PROBE=$2; shift 2 }
[[ $1 == --nachziehen ]] && { NZ_PROBE=$2; shift 2 }
[[ $1 == --nichts-passend ]] && { NICHTSPASSEND=1; shift }
PAUSEPROBE=; [[ $1 == --pause-schritt ]] && { PAUSEPROBE=1; shift }
FP_PROBE= AUSLASSEN_PROBE=()
[[ $1 == --fingerabdruck ]] && { FP_PROBE=1; shift }
[[ $1 == --auslassen ]] && { AUSLASSEN_PROBE=("$2" "$3" "$4"); shift 4 }
TR_PROBE=()
[[ $1 == --tag-release ]] && { TR_PROBE=("$2" "$3" "$4"); [[ $2 == deuten ]] && shift 3 || shift 4 }
[[ $1 == --trocken ]] && { TROCKEN=1; shift }
[[ $1 == --zaehlen ]] && { ZAEHLEN=1; shift }
REPO=${1:-$HOME/halo-spaces}
HIER=${0:A:h}
if [[ ! -e $REPO/.git ]]; then   # -e: in einem Worktree ist .git eine Datei
  print -u2 "FEHLER: kein halo.spaces-Checkout unter „$REPO“ (Aufruf: ${0:t} [--trocken] [<Repo-Ordner>]) – abgebrochen"
  exit 2
fi
# LaunchAgents lesen ~/.zprofile nicht: claude, gh und python3 ergänzen
path=(~/.local/bin /opt/homebrew/bin /usr/local/bin /Library/Frameworks/Python.framework/Versions/Current/bin $path)

# --- Schwellen: Standard, dann tagesroutine.conf ---
typeset -A KONF
KONF=(
  WOCHENTAGE "1 2 3 4 5 6 7"  START 09:00  START_WOCHENENDE 09:00  START_VOLLDAMPF 08:45  LETZTER_BEGINN 20:30  ENDE 22:00  LETZTER_BEGINN_VOLLDAMPF 23:30  ENDE_VOLLDAMPF 23:59
  RESET_WOCHENTAG 2  RESET_ZEIT 00:00
  WEIT_DARUNTER 8  IM_SOLL 3
  SPAR_MAX 10  RESERVE_NACHT 15  SPAR_KOSTEN_JE_EINTRAG 1.0  SPAR_MODELL sonnet  SPAR_MAX_AUFWAND 4  SPAR_URSACHE_MIN 20
  FUENF_STUNDEN_MAX 80  PAUSE_OHNE_ENDE 60  FENSTER_RESERVE ''
  MODELL_STARK opus  MODELL_ROUTINE sonnet  MODELL_FABLE fable  FABLE_5H_MAX 50  FABLE_JE_LAUF 1
  MAX_COMMITS_TAG 40 BELEGT_WARTEN 60  MAX_COMMITS_VOLLDAMPF 0
  FABLE_5H_MAX_VOLLDAMPF 100  FABLE_WOCHE_MAX 100  VOLLDAMPF_WOCHE_ENDE 98
  TAGREL_BEGINN 13:00  TAGREL_LETZTER_VERSUCH 14:50  TAGREL_ABSTAND 15
  MACVORAB an  MACVORAB_BEGINN 11:00  MACVORAB_LETZTER 11:45  MACVORAB_MIN_COMMITS 3
  SPAR_ARBEIT aus  SPAR_ARBEIT_MAC_STARTS_TAG 6
  BOARD_DURCHGANG an  BOARD_DURCHGANG_AB 20:00
)
KONF_DATEI=${HALO_TAGESROUTINE_CONF:-$HOME/.config/halo-spaces/tagesroutine.conf}
[[ -r $KONF_DATEI ]] || KONF_DATEI=$HIER/tagesroutine.conf
conf_laden() {   # nur SCHLÜSSEL=Wert, kein Code wird ausgeführt
  local z k v
  [[ -r $KONF_DATEI ]] || { KONF_DATEI="(keine, Standardwerte)"; return 0 }
  while IFS= read -r z; do
    z=${z%%\#*}; z=${z##[[:space:]]##}; z=${z%%[[:space:]]##}
    [[ $z == (#b)([A-Z0-9_]##)=(*) ]] || continue
    k=$match[1] v=$match[2]
    [[ $k == DROSSEL_* ]] && continue   # Schwellen der Kontingent-Drossel liest drossel_stufe selbst (lauf-hilfen.zsh)
    [[ $k == SPAR_MAX_EINTRAEGE_TAG ]] && continue   # entfallen (Maintainer 11.12.2026), alte Kopien still übergehen
    (( ${+KONF[$k]} )) || { print -u2 "tagesroutine.conf: unbekannter Schlüssel $k – übergangen"; continue }
    KONF[$k]=$v
  done < $KONF_DATEI
}
conf_laden

# zeit, log, push, belegt, pause_*: gemeinsam mit den anderen Läufen
HILFEN=$HIER/lauf-hilfen.zsh
[[ -r $HILFEN ]] || HILFEN=$REPO/tests/lauf-hilfen.zsh
VOLLDAMPF_WOCHE_ENDE=$KONF[VOLLDAMPF_WOCHE_ENDE]   # Volldampf pausiert ab diesem Wochenwert bis zum freien Reset (lauf-hilfen.zsh)
source $HILFEN
[[ -n $KONF[FENSTER_RESERVE] ]] || KONF[FENSTER_RESERVE]=$FENSTER_RESERVE_STANDARD   # Fenster-Takt wie im Auslastungswächter (lauf-hilfen.zsh)
# Nur mit Volldampf gelten die späteren Zeiten (Maintainer 17.11.2026: kein Zeitlimit abends außer Nachtlauf); ohne Volldampf die normalen.
# Bei jeder Entscheidung neu gesetzt (volldampf_lesen), damit „aus“, Ablauf und Wochenlimit SOFORT wirken (Maintainer 17.11.2026:
# „wir müssen dann sofort weiter aktiv im regulären modus laufen.“); vorher galt der Stand beim Start für den ganzen Tag.
LB_NORMAL=$KONF[LETZTER_BEGINN] ENDE_NORMAL=$KONF[ENDE]
grenzen_setzen() {   # [ja|nein] – Volldampf (ohne Argument: selbst lesen); setzt KONF[LETZTER_BEGINN], KONF[ENDE], LETZTER, HART
  local vd=$1
  [[ -n $vd ]] || { volldampf_aktiv >/dev/null 2>&1 && vd=ja || vd=nein }
  if [[ $vd == ja ]]; then KONF[LETZTER_BEGINN]=$KONF[LETZTER_BEGINN_VOLLDAMPF]; KONF[ENDE]=$KONF[ENDE_VOLLDAMPF]
  else KONF[LETZTER_BEGINN]=$LB_NORMAL; KONF[ENDE]=$ENDE_NORMAL; fi
  if [[ -n $TAG ]] && (( $+functions[uhr] )); then LETZTER=$(uhr $KONF[LETZTER_BEGINN]); HART=$(uhr $KONF[ENDE]); fi
  return 0
}
grenzen_setzen

DIR=$HOME/halo-nacht
BERICHTE=$HOME/halo-berichte
KONT_JSON=$DIR/kontingent.json
SPAR_DATEI=${HALO_SPAR_DATEI:-$DIR/tagesroutine-spar.tsv}   # Messungen des Sparmodus (eine Zeile je Runde)
KONT_SKRIPT=$HIER/kontingent.sh
[[ -r $KONT_SKRIPT ]] || KONT_SKRIPT=$REPO/tests/kontingent.sh
AUFTRAG_DATEI=$REPO/tests/tagesroutine-auftrag.md
[[ -r $AUFTRAG_DATEI ]] || AUFTRAG_DATEI=$HIER/tagesroutine-auftrag.md
HAEUFUNG_SKRIPT=$HIER/haeufung.py   # Kopie neben dem Skript (mac-mini-setup.sh), sonst aus dem Checkout
[[ -r $HAEUFUNG_SKRIPT ]] || HAEUFUNG_SKRIPT=$REPO/tests/haeufung.py
# Release unter Tage nach fehlgeschlagenem Nachtlauf (Maintainer 15.11.2026, ENTSCHEIDUNGEN.md): nur in der ersten
# Plan-Runde; Fakten ohne Sprachmodell, der Director entscheidet (Auftrag „Release unter Tage“)
rut_zeile() {   # <datum> → eine Zeile für den Auftrag der ersten Plan-Runde
  local g w
  g=$(zsh $REPO/tests/release-nachtlauf-gescheitert.sh $1 2>/dev/null) || g=
  [[ -n $g ]] || g="nein Prüfung gescheitert (tests/release-nachtlauf-gescheitert.sh)"
  w=$(grep -m1 '^Release unter Tage: Wunsch ' ${HALO_BERICHTE:-$BERICHTE}/$1-nachtlauf.md 2>/dev/null)
  if [[ $g == ja* ]]; then
    print -r -- "${g} – du entscheidest jetzt (Abschnitt „Release unter Tage“ des Auftrags). Nachtlauf: ${w:-kein Wunsch im Bericht}"
  else
    print -r -- "${g} – nichts zu entscheiden"
  fi
}
# Tag-Release (seit 10.12.2026 dauerhaft, Kopf der Datei). tagrel_faellig: reine Zeitlogik, gibt aus
#   „nein <Grund>“ (heute nichts mehr), „spaeter <Unix-Sek.>“ (vor 13:00, normale Arbeit geht weiter),
#   „warten <Unix-Sek.>“ (belegt, ohne Claude bis zum nächsten Versuch warten) oder „jetzt“ (Vorprüfung fällig).
tagrel_faellig() {   # <jetzt Unix-Sek.> <datum> <stand: leer|-|warten|fertig> <nächster Versuch Unix-Sek.>
  local b l
  [[ $2 > 2026-12-02 ]] || { print -r -- "nein kein Probetag (Tag-Release erst ab 2026-12-03)"; return 0 }
  [[ $3 == fertig ]] && { print -r -- "nein heute schon entschieden"; return 0 }
  b=$(date -j -f '%F %H:%M:%S' "$2 $KONF[TAGREL_BEGINN]:00" +%s) l=$(date -j -f '%F %H:%M:%S' "$2 $KONF[TAGREL_LETZTER_VERSUCH]:00" +%s)
  (( $1 < b )) && { print -r -- "spaeter $b"; return 0 }
  (( $1 > l )) && { print -r -- "nein nach $KONF[TAGREL_LETZTER_VERSUCH] kein neuer Versuch (Beginn bis 15:00)"; return 0 }
  [[ $3 == warten ]] && (( $1 < $4 )) && { print -r -- "warten $4"; return 0 }
  print jetzt
}
# tagrel_deuten <letzte Zeile der Vorprüfung> → „runde“ (Tag-Release-Runde mit Claude), „warten <Grund>“ (später erneut)
# oder „ende <Grund>“ (heute kein Tag-Release, ohne Claude)
tagrel_deuten() {
  case $1 in
    (OK:*) print runde ;;
    # weniger als drei Produkt-Commits: nur mit Fehler-Urteil des Directors (Punkt 4), das fällt die Runde; ohne einen nie
    ("ABBRUCH: nur 0 Commits mit Produktcode"*) print -r -- "ende keine Commits mit Produktcode seit dem letzten Release" ;;
    ("ABBRUCH: nur "<->" Commits mit Produktcode"*) print runde ;;
    # main in ~/halo-spaces hinter origin/main: die Runde gleicht vorwärts ab (git merge --ff-only), dann prüft das Skript neu
    ("ABBRUCH: origin/main ist nicht in main enthalten"*) print runde ;;
    ("ABBRUCH: neon belegt"*|"ABBRUCH: git fetch gescheitert"*|"ABBRUCH: ungespeicherte Änderungen"*|"ABBRUCH: nicht auf Zweig main"*)
      print -r -- "warten ${${1#ABBRUCH: }% – kein Tag-Release}" ;;
    (ABBRUCH:*) print -r -- "ende ${${1#ABBRUCH: }% – kein Tag-Release}" ;;
    (*) print -r -- "ende Vorprüfung ohne Ergebnis (${1[1,120]})" ;;
  esac
}
# Zeile für Trockenlauf und Auftrag
tagrel_text() {   # <jetzt Unix-Sek.> <datum>
  local f=$(tagrel_faellig $1 $2 - 0)
  case $f in
    (nein\ kein*) print -r -- "inaktiv (${f#nein }; danach gilt wieder ein reguläres Release je Tag)" ;;
    (spaeter\ *)  print -r -- "Probetag: Vorprüfung ab $KONF[TAGREL_BEGINN] zwischen den Runden (tests/release-unter-tage.sh --tag --vorab), belegt: alle $KONF[TAGREL_ABSTAND] Min. erneut bis $KONF[TAGREL_LETZTER_VERSUCH], dann Tag-Release-Runde; Veröffentlichung bis 16:00" ;;
    (jetzt)        print -r -- "fällig: Vorprüfung jetzt (tests/release-unter-tage.sh --tag --vorab), belegt: alle $KONF[TAGREL_ABSTAND] Min. erneut bis $KONF[TAGREL_LETZTER_VERSUCH]" ;;
    (*)            print -r -- "heute nicht mehr (${f#nein })" ;;
  esac
}
# Oft flackernde Prüfungen (RAS_o, Maintainer 14.12.2026): mindestens 5 Läufe in 7 Tagen nur durch Wiederholung grün
# (tests/flacker-zaehlen.py, Quelle ~/halo-nacht/flackern.log); Board-Einträge „Tests: …“ zu diesen Prüfungen sind
# Testzeit-Einträge (Regel 0) und im Plan zugelassen. Gibt die Zeile für den Auftrag aus, scheitert nie.
FLACKER_SKRIPT=$HIER/flacker-zaehlen.py   # Kopie neben dem Skript (mac-mini-setup.sh), sonst aus dem Checkout
[[ -r $FLACKER_SKRIPT ]] || FLACKER_SKRIPT=$REPO/tests/flacker-zaehlen.py
flacker_zeile() {
  local aus
  if aus=$(python3 -I $FLACKER_SKRIPT --aus $DIR --datum $TAG 2>&1); then
    if [[ ${aus##*$'\n'} == keine ]]; then print -r -- "keine Prüfung mit mindestens 5 Wiederholungen in 7 Tagen"
    else print -r -- "${aus##*$'\n'} – Einträge „Tests: …“ zu diesen Prüfungen sind Testzeit-Einträge (Regel 0, zugelassen trotz „nur App“; Liste ~/halo-nacht/$TAG-flacker.tsv); Reparatur = Ursache beheben, nie Toleranz oder Zeitgrenze lockern, nie die Prüfung abschwächen"; fi
  else
    print -r -- "FEHLER, Skript gescheitert (${${aus//$'\n'/ }[1,200]}) – Flacker-Einträge nicht zugelassen, im Plan vermerken"
  fi
}
# Häufung vor einer Plan-Runde: gibt die Zeile für den Auftrag aus (Erfolg oder Rückfall), scheitert nie
haeufung_zeile() {
  local aus
  if aus=$(python3 $HAEUFUNG_SKRIPT --aus $DIR --datum $TAG 2>&1); then
    print -r -- "${aus##*$'\n'} – Gruppen und Zuschläge verbindlich (Auftrag Schritt 2)"
  else
    print -r -- "FEHLER, Skript gescheitert (${${aus//$'\n'/ }[1,200]}) – selbst gruppieren und im Plan vermerken (Auftrag Schritt 2)"
  fi
}

# --- Sollkurve und Entscheidung (rein rechnerisch, ohne Claude). Eingabe über K_*-Variablen,
# Ausgabe Zeilen SCHLÜSSEL=Wert, die entscheiden() in E[...] übernimmt ---
ENTSCHEID_PY='
import os, math, datetime as dt
from zoneinfo import ZoneInfo
W, UTC, e = ZoneInfo("Europe/Vienna"), dt.timezone.utc, os.environ
def zahl(k, d=float("nan")):
    try: return float(e.get(k, ""))
    except ValueError: return d
def hm(s):
    h, m = s.split(":"); return int(h), int(m)
j = e.get("HALO_JETZT")
jetzt = dt.datetime.fromisoformat(j).astimezone(W) if j else dt.datetime.now(W)
rt = int(e["K_RESET_WOCHENTAG"]); rh, rm = hm(e["K_RESET_ZEIT"])
# letzter Reset: Wochentag rt, Uhrzeit rh:rm in UTC (fest, Sommerzeit ändert ihn nicht; Maintainer 12.11.2026), nicht nach jetzt
ju = jetzt.astimezone(UTC)
d = ju.date() - dt.timedelta(days=(ju.isoweekday() - rt) % 7)
reset = dt.datetime(d.year, d.month, d.day, rh, rm, tzinfo=UTC)
if reset > ju:
    d -= dt.timedelta(days=7); reset = dt.datetime(d.year, d.month, d.day, rh, rm, tzinfo=UTC)
d2 = d + dt.timedelta(days=7); naechster = dt.datetime(d2.year, d2.month, d2.day, rh, rm, tzinfo=UTC).astimezone(W)
reset = reset.astimezone(W)
# Sollkurve aus lauf-hilfen.zsh (WOCHE_DEF_PY, eine Stelle): 168 h ab dem Reset, auch nach einem freien Reset (Maintainer
# 23.11.2026); der Anker (wochenanker.txt) nur als Information
std, soll, soll_art, _n, soll_bezug = wochen_soll(jetzt, 168, e.get("K_WOCHENANKER", ""), rt, rh, rm)
anker = wochen_anker(jetzt, e.get("K_WOCHENANKER", ""), rt, rh, rm) if e.get("K_WOCHENANKER") else None
# Volldampf (Maintainer 20.11.2026: „es sind doch bereits 48% vom wochen rythmus vergangen, welcher immer von dienstag 01:00
# bis dienstag 01:00 geht“): Soll = vergangene Zeit der Kalenderwoche, ohne Anker (bremst im Volldampf nicht, nur Anzeige)
if e.get("K_VOLLDAMPF") == "ja":
    std, soll, _q, _n, soll_bezug = kalender_woche(jetzt, e.get("K_KONT_JSON", ""), rt, rh, rm); soll_art = "kalender"
woche, h5 = zahl("K_WOCHE"), zahl("K_5H")
weit, band = zahl("K_WEIT_DARUNTER", 8), zahl("K_IM_SOLL", 3)
h5max, fmax = zahl("K_FUENF_STUNDEN_MAX", 80), zahl("K_FABLE_5H_MAX", 50)
stark, routine = e["K_MODELL_STARK"], e["K_MODELL_ROUTINE"]
spar_max, reserve = zahl("K_SPAR_MAX", 10), zahl("K_RESERVE_NACHT", 15)
kosten0 = zahl("K_SPAR_KOSTEN_JE_EINTRAG", 1.0)
spar_m = e.get("K_SPAR_MODELL") or "sonnet"
# Montag (Maintainer 8.12.2026 Punkt 3, Satz h: „die Reserve von 15 Punkten entfällt am Montag nach dem Nachtlauf“): die
# Tagesroutine beginnt erst nach dem Nachtlauf; montags zählt nur das Wochenziel 99 %, also Reserve 1 (100 − 99)
if jetzt.isoweekday() == 1:
    reserve = min(reserve, 1.0)
def spar_rate(ist, std_bis_reset, reserve):
    """Punkte je Stunde: (Rest − Reserve) / Stunden bis zum Reset, nie negativ"""
    if std_bis_reset <= 0: return 0.0
    return max(0.0, (100 - ist - reserve) / std_bis_reset)
# Sparmodus-Messungen (Tabulator: Datum Zeit Item Modell vor nach Kosten Minuten Ergebnis [Quelle der Kosten]), nur lesen
zeilen = []
try:
    with open(e.get("K_SPAR_DATEI", ""), encoding="utf-8", errors="replace") as f:
        zeilen = [t for t in (z.rstrip("\n").split("\t") for z in f if z.strip() and not z.startswith("#")) if len(t) >= 9]
except OSError:
    pass
def fl(x):
    try: return float(x)
    except ValueError: return None
heute_z = [t for t in zeilen if t[0] == jetzt.strftime("%Y-%m-%d")]
eintraege = sum(1 for t in heute_z if t[8] != "nichts_passend")
verbraucht = sum(max(0.0, fl(t[6]) or 0.0) for t in heute_z)
gemessen = [fl(t[6]) for t in zeilen if t[8] == "erledigt" and fl(t[6]) is not None]
# Zeitfenster
tage = {int(x) for x in e["K_WOCHENTAGE"].split()}
def heute(s):
    h, m = hm(s); return jetzt.replace(hour=h, minute=m, second=0, microsecond=0)
# Beginn: Sa/So START_WOCHENENDE (Maintainer 13.11.2026, zuerst 12:00, dann „um 10::00 starten“), sonst START
start = heute(e.get("K_START_WOCHENENDE") or e["K_START"]) if jetzt.isoweekday() >= 6 else heute(e["K_START"])
volldampf = e.get("K_VOLLDAMPF") == "ja"
# Volldampf (Maintainer 16.11.2026: „nur solange volldampf läuft“): Beginn START_VOLLDAMPF, nahtlos nach dem Nachtlauf
if volldampf and e.get("K_START_VOLLDAMPF"):
    start = min(start, heute(e["K_START_VOLLDAMPF"]))
# vor dem Beginn am Arbeitstag (LaunchAgent 08:45 ohne Volldampf): ohne Claude bis zum Beginn warten, höchstens 60 Min.
warte_start = jetzt.isoweekday() in tage and jetzt < start and (start - jetzt) <= dt.timedelta(minutes=60)
fenster = jetzt.isoweekday() in tage and start <= jetzt < heute(e["K_ENDE"])
neu_zeit = fenster and jetzt < heute(e["K_LETZTER_BEGINN"])
volle = (jetzt + dt.timedelta(hours=1)).replace(minute=0, second=0, microsecond=0)   # nächste volle Stunde
def wt(x): return "MoDiMiDoFrSaSo"[2 * x.isoweekday() - 2:2 * x.isoweekday()] + x.strftime(" %Y-%m-%d %H:%M")
aus = {"JETZT": wt(jetzt), "TAG": jetzt.strftime("%Y-%m-%d"), "RESET": wt(reset), "NAECHSTER": wt(naechster),
       "STUNDEN": "%.1f" % std, "START": start.strftime("%H:%M"), "SOLL": "%.1f" % soll, "SOLL_ART": soll_art,
       "ANKER": wt(anker.astimezone(W)) if anker else "", "FENSTER": "ja" if fenster else "nein",
       "NEU_ZEIT": "ja" if neu_zeit else "nein", "PAUSE_BIS": "", "FABLE": "nein",
       "WARTE_START": start.isoformat(timespec="minutes") if warte_start else "",
       "VOLLE": volle.isoformat(timespec="minutes")}   # nächste volle Stunde (Drossel Stufe 3, drossel_anwenden)
fable_woche = zahl("K_FABLE_WOCHE")      # „Fable only“ in Prozent, nan = nicht lesbar
if math.isnan(woche):
    aus.update(ABSTAND="?", STUFE="unbekannt", ENTSCHEIDUNG="nichts", M_KOMPLEX="-", M_ROUTINE="-",
               GRUND="Kontingent nicht lesbar – nichts Neues beginnen")
else:
    a = woche - soll
    aus["ABSTAND"] = "%+.1f" % a
    if volldampf:
        # Volldampf (Maintainer 13.11.2026, „Ist wie ein override schalter“): Sollkurve, Sparmodus und Reserve
        # bremsen nicht; Modellwahl wie im Normalbetrieb (komplex/Plan stark, Routine routine). Fable freier:
        # 5-Stunden-Fenster unter FABLE_5H_MAX_VOLLDAMPF, ohne Soll-Bedingung, nicht bei „Fable only“ über
        # FABLE_WOCHE_MAX. Das 5-Stunden-Fenster bremst weiter (unten).
        aus.update(STUFE="Volldampf (Sollkurve bremst nicht)", ENTSCHEIDUNG="neu", M_KOMPLEX=stark, M_ROUTINE=routine,
                   GRUND="Volldampf aktiv – Sollkurve und Sparmodus ausgesetzt")
        if not math.isnan(h5) and h5 < zahl("K_FABLE_5H_MAX_VOLLDAMPF", 100) and \
           (math.isnan(fable_woche) or fable_woche <= zahl("K_FABLE_WOCHE_MAX", 100)):
            aus["FABLE"] = "ja"
    elif a > 0:
        # Sparmodus (Maintainer 12.11.2026): Restkontingent abzüglich Reserve auf die Stunden bis zum Reset
        # verteilen; seit Tagesbeginn (START) angespart, minus heute im Sparmodus verbraucht
        std_rest = (naechster.astimezone(UTC) - ju).total_seconds() / 3600
        rest, rate = 100 - woche, spar_rate(woche, std_rest, reserve)
        seit = max(0.0, (jetzt - start).total_seconds() / 3600)
        angespart = rate * seit - verbraucht
        kosten, quelle = (sum(gemessen) / len(gemessen), "Mittel aus %d Messungen" % len(gemessen)) \
            if len(gemessen) >= 3 else (kosten0, "Standard, %d von 3 gemessen" % len(gemessen))
        bis = volle
        aus.update(STUFE="Sparmodus (Abstand > 0)", M_KOMPLEX=spar_m, M_ROUTINE=spar_m,
                   SPAR_RATE="%.2f" % rate, SPAR_REST="%.1f" % rest, SPAR_RESERVE="%g" % reserve,
                   SPAR_STD="%.1f" % std_rest, SPAR_ANGESPART="%.2f" % angespart, SPAR_KOSTEN="%.2f" % kosten,
                   SPAR_KOSTEN_QUELLE=quelle, SPAR_HEUTE="%d" % eintraege,
                   SPAR_GRENZE="keine (nur Kostenprüfung)",
                   SPAR_VERBRAUCHT="%.2f" % verbraucht, SPAR_MODELL=spar_m)
        if rate <= 0:
            aus.update(ENTSCHEIDUNG="nichts", M_KOMPLEX="-", M_ROUTINE="-",
                       GRUND="Sparmodus: Rest %.1f nicht über der Reserve %g – nichts Neues bis zum Reset" % (rest, reserve))
        elif angespart < kosten:
            aus.update(ENTSCHEIDUNG="spar_warten", SPAR_WARTEN_BIS=bis.isoformat(timespec="minutes"),
                       WARTEN_BIS=bis.isoformat(timespec="minutes"),
                       GRUND="Sparmodus: warte, Rate %.2f Punkte/h, angespart %.2f von %.2f Punkten – nächster Versuch %s" % (
                           rate, angespart, kosten, bis.strftime("%H:%M")))
        else:
            aus.update(ENTSCHEIDUNG="spar",
                       GRUND="Sparmodus: angespart %.2f ≥ Kosten %.2f – ein Eintrag mit %s" % (angespart, kosten, spar_m))
    elif a < -weit:
        aus.update(STUFE="weit darunter (< -%g)" % weit, ENTSCHEIDUNG="neu", M_KOMPLEX=stark, M_ROUTINE=stark,
                   GRUND="weit unter dem Soll – aufholen")
        if not math.isnan(h5) and h5 < fmax:
            aus["FABLE"] = "ja"
    else:
        aus.update(STUFE=("im Soll (±%g)" % band) if abs(a) <= band else "darunter", ENTSCHEIDUNG="neu",
                   M_KOMPLEX=stark, M_ROUTINE=routine, GRUND="im Soll" if abs(a) <= band else "unter dem Soll")
    # Fenster-Takt nur im Volldampf (Maintainer 18.11.2026: „ich folge allen empfehlungen von dir.“, Empfehlung 3: derselbe
    # Takt wie im Auslastungswächter, fenster_takt aus lauf-hilfen.zsh): nichts Neues, solange das 5-Stunden-Fenster
    # schneller verbraucht ist als die verstrichene Zeit plus FENSTER_RESERVE; warten, bis der Takt aufholt, höchstens
    # bis zur vollen Stunde. Fensterende unbekannt: kein Takt (dann bremst nur FUENF_STUNDEN_MAX).
    if volldampf and not math.isnan(h5) and e.get("K_5H_ENDE"):
        try:
            fe_t = dt.datetime.fromisoformat(e["K_5H_ENDE"]).astimezone(W)
        except ValueError:
            fe_t = None
        fres = zahl("K_FENSTER_RESERVE", 25)
        takt = fenster_takt((fe_t - jetzt).total_seconds(), fres) if fe_t is not None else None
        if takt is not None and h5 > takt:
            frei = dt.datetime.fromtimestamp(fenster_takt_frei(fe_t.timestamp(), h5, fres), W)
            bis = max(jetzt + dt.timedelta(minutes=1), min(frei, volle))
            aus.update(ENTSCHEIDUNG="warten", M_KOMPLEX="-", M_ROUTINE="-", FABLE="nein", WARTEN_BIS=bis.isoformat(timespec="minutes"),
                       GRUND="Fenster-Takt: 5-Stunden-Fenster %.0f %% über %d %% (verstrichene Zeit + %g Punkte Reserve), Fensterende %s – nichts Neues, nächster Versuch %s" % (
                           h5, takt, fres, fe_t.strftime("%H:%M"), bis.strftime("%H:%M")))
    # zweite Bremse: 5-Stunden-Fenster. Warten (Pause über pausen.txt) bis zum Fensterende, höchstens bis
    # zur nächsten vollen Stunde, dann neu entscheiden (Maintainer 12.11.2026)
    if not math.isnan(h5) and h5 >= h5max:
        ende = e.get("K_5H_ENDE", "")
        try:
            fe = dt.datetime.fromisoformat(ende).astimezone(W)
        except ValueError:
            fe = jetzt + dt.timedelta(minutes=zahl("K_PAUSE_OHNE_ENDE", 60))
        bis = max(jetzt + dt.timedelta(minutes=1), min(fe, volle))
        aus.update(ENTSCHEIDUNG="warten", M_KOMPLEX="-", M_ROUTINE="-", FABLE="nein",
                   PAUSE_BIS=bis.isoformat(timespec="minutes"), WARTEN_BIS=bis.isoformat(timespec="minutes"),
                   GRUND="5-Stunden-Fenster %.0f %% ≥ %g %% – nichts Neues, Fensterende %s%s, nächster Versuch %s" % (
                       h5, h5max, fe.strftime("%H:%M"), "" if ende else " (unbekannt, %g Min.)" % zahl("K_PAUSE_OHNE_ENDE", 60),
                       bis.strftime("%H:%M")))
# Design-Ausnahme (Maintainer „Ja“ 2.12.2026, über director): nur im Sparmodus (Abstand > 0, Rate > 0, kein
# 5-Stunden-Fenster, kein Volldampf) und nur an einem Datum aus design-ausnahme.txt (eine Zeile JJJJ-MM-TT, „#“ Kommentar):
# Einträge der Art „design“ mit MODELL_STARK (D_KOMPLEX), alle anderen bleiben im Sparmodus (Schleife: design_ausnahme_pruefen)
da = "nein"
if not volldampf and aus.get("STUFE", "").startswith("Sparmodus") and aus.get("ENTSCHEIDUNG") in ("spar", "spar_warten", "nichts") \
   and (fl(aus.get("SPAR_RATE", "0")) or 0.0) > 0:
    try:
        with open(e.get("K_DESIGN_AUSNAHME", ""), encoding="utf-8", errors="replace") as f:
            if jetzt.strftime("%Y-%m-%d") in {z.split("#")[0].strip() for z in f}:
                da = "ja"
    except OSError:
        pass
aus["DESIGN_AUSNAHME"] = da
if da == "ja":
    aus["D_KOMPLEX"] = stark
for k, v in aus.items():
    print("%s=%s" % (k, v))
'

# Kontingent lesen: simuliert (HALO_KONTINGENT_*), im Trockenlauf aus kontingent.json, sonst kontingent.sh.
# Setzt K_WOCHE, K_5H, K_5H_ENDE, K_QUELLE, K_FABLE (Fable-Zähler, falls das rate_limit_event einen hat).
kontingent_lesen() {
  K_WOCHE= K_5H= K_5H_ENDE= K_FABLE= K_QUELLE=
  if [[ -n $HALO_KONTINGENT_WOCHE ]]; then
    K_WOCHE=$HALO_KONTINGENT_WOCHE K_5H=${HALO_KONTINGENT_5H:-0} K_5H_ENDE=${HALO_KONTINGENT_5H_ENDE:-}
    K_QUELLE="simuliert (HALO_KONTINGENT_WOCHE/_5H)"
    return 0
  fi
  local zeile
  if [[ -n $TROCKEN ]]; then
    K_QUELLE="zwischengespeichert ($KONT_JSON, kein Aufruf im Trockenlauf)"
  else
    zeile=$(zsh $KONT_SKRIPT 2>/dev/null)
    K_QUELLE="kontingent.sh: $zeile"
    [[ $zeile == Woche* ]] || return 1
  fi
  # Zahlen und Fensterende aus kontingent.json (schreibt kontingent.sh bei jedem Aufruf)
  local werte
  werte=$(python3 -I -c '
import json, sys, datetime as dt
from zoneinfo import ZoneInfo
d = json.load(open(sys.argv[1]))["info"]; w = d.get("unifiedWindows", {})
wo, h = w.get("seven_day", {}), w.get("five_hour", {})
ende = dt.datetime.fromtimestamp(h["resetsAt"], ZoneInfo("Europe/Vienna")).isoformat(timespec="minutes") if h.get("resetsAt") else ""
fable = [k for k in w if "fable" in k.lower()]
# Woche nur aus seven_day bzw. einem Wochen-Ereignis (sonst 5-Stunden-Wert oder 0, 18.11.2026): nicht lesbar = Fehler
u = wo["utilization"] if "utilization" in wo else d["utilization"] if d.get("rateLimitType") == "seven_day" else None
if u is None: sys.exit(1)
print(round(100 * u), round(100 * h.get("utilization", 0)), ende or "-",
      ("%s=%d%%" % (fable[0], round(100 * w[fable[0]].get("utilization", 0)))) if fable else "-", d.get("stand", ""))
' $KONT_JSON 2>/dev/null) || return 1
  local t=(${=werte})
  K_WOCHE=$t[1] K_5H=$t[2] K_5H_ENDE=${t[3]:#-} K_FABLE=${t[4]:#-}
  [[ -n $TROCKEN ]] && K_QUELLE+=", Stand $(stat -f '%Sm' -t '%F %H:%M' $KONT_JSON)"
  return 0
}

# Entscheidung berechnen → Feld E (SOLL, ABSTAND, STUFE, ENTSCHEIDUNG, M_KOMPLEX, M_ROUTINE, FABLE, PAUSE_BIS, GRUND …)
typeset -A E
entscheiden() {
  local k v
  E=()
  kontingent_lesen || K_WOCHE=
  volldampf_lesen
  while IFS='=' read -r k v; do E[$k]=$v; done < <(
    K_WOCHE=$K_WOCHE K_5H=$K_5H K_5H_ENDE=$K_5H_ENDE \
    K_RESET_WOCHENTAG=$KONF[RESET_WOCHENTAG] K_RESET_ZEIT=$KONF[RESET_ZEIT] K_WOCHENTAGE=$KONF[WOCHENTAGE] \
    K_START=$KONF[START] K_START_WOCHENENDE=$KONF[START_WOCHENENDE] K_START_VOLLDAMPF=$KONF[START_VOLLDAMPF] K_ENDE=$KONF[ENDE] K_LETZTER_BEGINN=$KONF[LETZTER_BEGINN] \
    K_WEIT_DARUNTER=$KONF[WEIT_DARUNTER] K_IM_SOLL=$KONF[IM_SOLL] K_FUENF_STUNDEN_MAX=$KONF[FUENF_STUNDEN_MAX] \
    K_SPAR_MAX=$KONF[SPAR_MAX] K_RESERVE_NACHT=$KONF[RESERVE_NACHT] \
    K_SPAR_KOSTEN_JE_EINTRAG=$KONF[SPAR_KOSTEN_JE_EINTRAG] K_SPAR_MODELL=$KONF[SPAR_MODELL] K_SPAR_DATEI=$SPAR_DATEI \
    K_PAUSE_OHNE_ENDE=$KONF[PAUSE_OHNE_ENDE] K_FABLE_5H_MAX=$KONF[FABLE_5H_MAX] K_FENSTER_RESERVE=$KONF[FENSTER_RESERVE] \
    K_MODELL_STARK=$KONF[MODELL_STARK] K_MODELL_ROUTINE=$KONF[MODELL_ROUTINE] \
    K_VOLLDAMPF=$VD K_FABLE_5H_MAX_VOLLDAMPF=$KONF[FABLE_5H_MAX_VOLLDAMPF] K_FABLE_WOCHE_MAX=$KONF[FABLE_WOCHE_MAX] \
    K_FABLE_WOCHE=${${K_FABLE##*=}%\%} \
    K_DESIGN_AUSNAHME=${HALO_DESIGN_AUSNAHME:-$DIR/design-ausnahme.txt} \
    K_WOCHENANKER=$(wochenanker_datei) K_KONT_JSON=${HALO_KONTINGENT_JSON:-$KONT_JSON} python3 -I -c "$WOCHE_DEF_PY$FENSTER_DEF_PY$ENTSCHEID_PY")
  # Kontingent-Drossel (Maintainer 19.11.2026, drossel_stufe in lauf-hilfen.zsh, dieselbe Stufe wie der Auslastungswächter):
  # seit 20.11.2026 Verbrauch gegen vergangene Zeit der Kalenderwoche (kontingent.json dieses Laufs);
  # nur im Volldampf und mit gelesener Woche; ab Stufe 1 kein Fable (Plan und komplexe Einträge bleiben MODELL_STARK, Routine ist
  # im Volldampf ohnehin MODELL_ROUTINE; Zweitlesung 19.11.2026: die frühere Umschaltung war wirkungslos). Stufe 2 und 3
  # (jede zweite Runde, bis zur vollen Stunde) wirken erst in drossel_anwenden vor einem neuen Eintrag.
  E[DROSSEL]= DROSSEL_STUFE=0
  if [[ $VD == ja && -z $NUR_ZEIT && -n $K_WOCHE ]]; then
    E[DROSSEL]=$(HALO_KONTINGENT_JSON=${HALO_KONTINGENT_JSON:-$KONT_JSON} drossel_stufe $K_WOCHE); DROSSEL_STUFE=${E[DROSSEL]%% *}; E[DROSSEL]=${E[DROSSEL]#* }
    [[ $DROSSEL_STUFE == <1-3> && $E[ENTSCHEIDUNG] == neu ]] && E[FABLE]=nein
  fi
  [[ -n $E[SOLL] ]]
}
# Drossel Stufe 2 und 3 vor einem neuen Eintrag (nur bei Entscheidung „neu“; laufende Arbeit bleibt unberührt). Stufe 3: nichts
# Neues bis zur vollen Stunde (derselbe Warteweg wie „deutlich über dem Soll“). Stufe 2: nur jede zweite Runde; die ausgesetzte
# Runde wartet ohne Claude so lange, wie die letzte Claude-Runde dauerte (mindestens 10, höchstens 60 Minuten; Deutung der
# umsetzenden Sitzung: halbiert die Zeit mit Claude). DROSSEL_AUSSETZEN setzt nur runde() nach einem echten Claude-Aufruf bei
# Stufe 2 (Zweitlesung 19.11.2026: vorher auch ohne Runde, z. B. nach Warten oder übersprungenem Design-Eintrag).
# Nie gebremst (Bremse 4a): die Reparatur des roten Prüfzweigs (pruef_rot meldet einen neuen roten Lauf) und die erste
# Plan-Runde, wenn „Release unter Tage“ fällig ist (rut_zeile beginnt mit „ja“).
DROSSEL_STUFE=0 DROSSEL_AUSSETZEN=
drossel_anwenden() {
  [[ $E[ENTSCHEIDUNG] == neu ]] || return 0
  local bis min letzte r
  if (( DROSSEL_STUFE >= 2 )); then
    if [[ -n $PRUEF ]] && (( $+functions[pruef_rot] )); then
      r=$(pruef_rot); [[ -n $r && $r != $ROT_GEMELDET ]] && { E[GRUND]+="; Drossel $E[DROSSEL] – nicht gebremst: roter Prüfzweig wird repariert"; return 0 }
    fi
    if (( ${PLANRUNDE:-0} == 0 )) && [[ -z $GEPLANT && $(rut_zeile ${TAG:-$E[TAG]} 2>/dev/null) == ja* ]]; then
      E[GRUND]+="; Drossel $E[DROSSEL] – nicht gebremst: Release unter Tage fällig"; return 0
    fi
  fi
  if (( DROSSEL_STUFE >= 3 )); then
    E[ENTSCHEIDUNG]=warten E[WARTEN_BIS]=$E[VOLLE] E[M_KOMPLEX]=- E[M_ROUTINE]=- E[FABLE]=nein
    E[GRUND]="Drossel $E[DROSSEL] – nächster Versuch ${${E[VOLLE]}[12,16]}"
  elif (( DROSSEL_STUFE == 2 )); then
    if [[ -n $DROSSEL_AUSSETZEN ]]; then
      letzte=${RUNDEN_ZEIT[-1]:-}
      [[ -n $letzte ]] && min=$(( (${letzte##* } - ${letzte%% *} + 59) / 60 )) || min=10
      (( min < 10 )) && min=10; (( min > 60 )) && min=60
      bis=$(python3 -I -c 'import os,sys,datetime as d;j=os.environ.get("HALO_JETZT");n=d.datetime.fromisoformat(j).astimezone() if j else d.datetime.now().astimezone();print((n+d.timedelta(minutes=int(sys.argv[1]))).isoformat(timespec="minutes"))' $min)
      E[ENTSCHEIDUNG]=warten E[WARTEN_BIS]=$bis E[M_KOMPLEX]=- E[M_ROUTINE]=- E[FABLE]=nein
      E[GRUND]="Drossel $E[DROSSEL] – diese Runde ausgesetzt ($min Min. wie die letzte Runde), nächster Versuch ${bis[12,16]}"
      DROSSEL_AUSSETZEN=
    fi
  else
    DROSSEL_AUSSETZEN=
  fi
  return 0
}
# Volldampf (Maintainer 13.11.2026, docs/testrechner.md „Volldampf“): erst freien Reset und Wochenlimit prüfen
# (pausiert Volldampf bis zum freien Reset, nicht im Trockenlauf), dann Zustand lesen. Setzt VD (ja/nein), VD_STATUS (Berichtszeile)
# und MAX_COMMITS (im Volldampf MAX_COMMITS_VOLLDAMPF, 0 = keine Grenze; Maintainer 17.11.2026).
VD=nein VD_STATUS= VD_BERICHT= MAX_COMMITS=$KONF[MAX_COMMITS_TAG]
volldampf_lesen() {
  # NUR_ZEIT: Platzhalter-Woche 0 (nur Tag und Zeitfenster) darf weder Wochenstand noch Anker noch Erinnerung schreiben –
  # sonst galt der Sturz „Woche vorher → 0“ um 08:45 als freier Reset (falscher Anker, falsche Meldung; 18.11.2026)
  [[ -z $TROCKEN && -z $NUR_ZEIT && -n $K_WOCHE ]] && volldampf_wochenlimit_pruefen $K_WOCHE
  [[ -z $TROCKEN && -z $NUR_ZEIT && -n $K_WOCHE ]] && volldampf_reset_erinnern $K_WOCHE   # einmal ab 90 % (eigener Commit)
  if volldampf_aktiv >/dev/null; then VD=ja; else VD=nein; fi
  VD_STATUS=$(volldampf_status)
  VD_BERICHT=${VD_STATUS:#*angemeldet*}   # Bericht, Kurz-Zeile, Auftrag: nur aktiv bzw. beendet
  [[ $VD == ja ]] && MAX_COMMITS=$KONF[MAX_COMMITS_VOLLDAMPF] || MAX_COMMITS=$KONF[MAX_COMMITS_TAG]
  grenzen_setzen $VD
}
tageslimit_text() { (( MAX_COMMITS > 0 )) && print -r -- "Tageslimit $MAX_COMMITS eigene Commits" || print -r -- "kein Tageslimit für Commits (Volldampf)" }
# Wächter für Zwischen-Releases (tests/zwischen-schleife.zsh, Maintainer 17.11.2026): läuft er?
zs_zustand() {
  local l=${HALO_ZS_LOCK:-$HOME/halo-nacht/zwischen-schleife.lock}   # Probe: eigene Sperrdatei, damit der echte Wächter das Ergebnis nicht verändert
  [[ -e $l ]] && kill -0 $(<$l) 2>/dev/null && { print -r -- "Wächter tests/zwischen-schleife.zsh läuft (PID $(<$l))"; return 0 }
  [[ $VD == ja ]] && print -r -- "Wächter tests/zwischen-schleife.zsh läuft nicht (von Hand starten, docs/release.md „Volldampf“)" \
    || print -r -- "aus (nur im Volldampf)"
}
entscheidung_text() {
  case $E[ENTSCHEIDUNG] in
    neu)        print -r -- "neu beginnen" ;;
    spar)       print -r -- "Sparmodus: ein Eintrag mit $E[SPAR_MODELL]" ;;
    spar_warten) print -r -- "Sparmodus: warten" ;;
    warten)     print -r -- "warten bis ${${E[WARTEN_BIS]}[12,16]}" ;;
    *)          print -r -- "nichts Neues" ;;
  esac
}
kontingent_zeile() {   # eine Zeile für Protokoll und Bericht
  print -r -- "${VD_BERICHT:+$VD_BERICHT; }Woche ${K_WOCHE:-?} % ($(soll_text) %, Abstand $E[ABSTAND] Punkte, $E[STUFE]), 5 Stunden ${K_5H:-?} %${K_5H_ENDE:+ bis ${K_5H_ENDE[12,16]}}${K_FABLE:+, Fable $K_FABLE}${E[DROSSEL]:+; Drossel $E[DROSSEL]} → $(entscheidung_text)${E[SPAR_RATE]:+; $(spar_zeile)}"
}
soll_text() {
  case $E[SOLL_ART] in
    kalender) print -r -- "Soll Kalenderwoche $E[SOLL]" ;;
    *)        print -r -- "Soll $E[SOLL]" ;;
  esac
}
spar_zeile() {   # Messzeile des Sparmodus (Auftrag 12.11.2026)
  print -r -- "Sparmodus: Rate $E[SPAR_RATE] Punkte/h, Rest $E[SPAR_REST], Reserve $E[SPAR_RESERVE] (noch $E[SPAR_STD] h bis zum Reset; angespart $E[SPAR_ANGESPART], Kosten je Eintrag $E[SPAR_KOSTEN] ($E[SPAR_KOSTEN_QUELLE]), heute $E[SPAR_HEUTE] Einträge, Grenze $E[SPAR_GRENZE])"
}

# Commits dieses Laufs: auf dem Zweig COMMIT_ZWEIG (im echten Lauf der Prüfzweig, Probe: HALO_TR_ZWEIG, sonst main), Autorzeit (%at) innerhalb einer eigenen Runde (RUNDEN_ZEIT: „<von> <bis>“).
# Früher START_KOPF..main: nach einem Rebase von main (12.11.2026, 10:29) war START_KOPF kein Vorfahr mehr,
# alle neu geschriebenen Commits zählten mit („8 Commits heute erreicht“, ohne eigenen Commit).
typeset -a RUNDEN_ZEIT
COMMIT_ZWEIG=${HALO_TR_ZWEIG:-main}
eigene_commits() {
  (( $#RUNDEN_ZEIT )) || return 0
  local at z iv zw=($COMMIT_ZWEIG)
  # Stufe 2: Commits der Runden ohne Mac liegen auf dem eigenen Zweig (nach der Übernahme zweiter Elternteil) und zählen mit
  [[ -n $COMMIT_ZWEIG_OM ]] && git -C $REPO show-ref -q --verify refs/heads/$COMMIT_ZWEIG_OM && zw+=($COMMIT_ZWEIG_OM)
  # --first-parent: was main_nachziehen aus main in den Zweig holt (zweiter Elternteil), ist kein eigener Commit
  git -C $REPO log -n 500 --first-parent $zw --format='%at %h %s' 2>/dev/null | while read -r at z; do
    for iv in $RUNDEN_ZEIT; do
      (( at >= ${iv%% *} && at <= ${iv##* } )) && { print -r -- "- ${z[1,198]}"; break }
    done
  done
}
eigene_commits_zahl() { eigene_commits | grep -c . }
# Arbeitskopie der Tagesroutine (Maintainer 18.11.2026, „hier folge ich deiner empfehlung“): <Ordner> als git worktree auf
# <Zweig>; gibt es den Zweig noch nicht, neu von origin/main. Ungespeichertes eines abgebrochenen Vortags wird nie
# verworfen, sondern mit git stash gesichert (Meldung in AK_INFO für den Bericht). Exitcode 1, wenn es nicht geht
# (dann arbeitet die Tagesroutine nicht, nie ersatzweise auf main).
AK_INFO=
arbeitskopie_bereit() {   # <Ordner> <Zweig>
  local wt=$1 zw=$2 alt
  git -C $REPO fetch -q origin main 2>>$LOG || log "Arbeitskopie: git fetch gescheitert, origin/main evtl. alt"
  git -C $REPO worktree prune 2>>$LOG
  if [[ ! -e $wt/.git ]]; then
    [[ -e $wt ]] && { AK_INFO="$wt ist keine Arbeitskopie (Ordner ohne .git)"; return 1 }
    if git -C $REPO show-ref -q --verify refs/heads/$zw; then git -C $REPO worktree add -q $wt $zw 2>>$LOG
    else git -C $REPO worktree add -q -b $zw $wt origin/main 2>>$LOG; fi \
      || { AK_INFO="git worktree add $wt ($zw) gescheitert"; return 1 }
    AK_INFO="$wt neu angelegt auf $zw"; return 0
  fi
  [[ $(git -C $wt branch --show-current 2>/dev/null) == $zw ]] && { AK_INFO="$wt auf $zw"; return 0 }
  if [[ -n $(git -C $wt status --porcelain --untracked-files=no 2>/dev/null) ]]; then
    alt=$(git -C $wt branch --show-current 2>/dev/null); alt=${alt:-$(git -C $wt rev-parse --short HEAD)}
    git -C $wt stash push -q -m "Tagesroutine: Ungespeichertes von $alt vor $zw" 2>>$LOG \
      || { AK_INFO="$wt: Ungespeichertes auf $alt, git stash gescheitert"; return 1 }
    AK_INFO="Ungespeichertes von $alt mit git stash gesichert ($wt, git stash list); "
  fi
  if git -C $REPO show-ref -q --verify refs/heads/$zw; then git -C $wt switch -q $zw 2>>$LOG
  else git -C $wt switch -q -c $zw origin/main 2>>$LOG; fi \
    || { AK_INFO+="git switch $zw in $wt gescheitert"; return 1 }
  AK_INFO+="$wt auf $zw"
}
# origin/main in den Zweig der Arbeitskopie nachziehen (vor jeder Claude-Runde, Kopf der Datei). Immer ein Merge mit
# eigenem Commit (--no-ff): so bleiben die Commits von main zweiter Elternteil und zählen nicht als eigene. Nichts
# tun bei: anderem Zweig, Ungespeichertem (auch ein laufender Merge), main schon enthalten. Konflikt: abbrechen
# (git merge --abort), Zweig unverändert; ebenso bei jedem anderen Fehler des Merge. Setzt NZ_INFO; Exitcode 1 nur, wenn nicht nachgezogen werden konnte.
NZ_INFO=
main_nachziehen() {   # <Ordner> <Zweig>
  local wt=$1 zw=$2 n
  NZ_INFO=
  [[ $(git -C $wt branch --show-current 2>/dev/null) == $zw ]] || { NZ_INFO="nicht nachgezogen: $wt nicht auf $zw"; return 1 }
  git -C $wt fetch -q origin main 2>>$LOG || { NZ_INFO="nicht nachgezogen: git fetch gescheitert"; return 1 }
  git -C $wt merge-base --is-ancestor origin/main HEAD 2>/dev/null && { NZ_INFO="main schon enthalten"; return 0 }
  [[ -n $(git -C $wt status --porcelain --untracked-files=no 2>/dev/null) ]] \
    && { NZ_INFO="nicht nachgezogen: Ungespeichertes in $wt"; return 1 }
  n=$(git -C $wt rev-list --count HEAD..origin/main 2>/dev/null)
  if git -C $wt merge -q --no-ff --no-edit -m "Tagesroutine: origin/main in $zw übernommen" origin/main >>$LOG 2>&1; then
    NZ_INFO="${n:-?} Commit(s) von main übernommen ($(git -C $wt rev-parse --short origin/main))"; return 0
  fi
  local was="Merge gescheitert"
  git -C $wt rev-parse -q --verify MERGE_HEAD >/dev/null 2>&1 && { was="Konflikt mit origin/main"; git -C $wt merge --abort 2>>$LOG }
  NZ_INFO="nicht nachgezogen: $was ($(git -C $wt rev-parse --short origin/main)), Zweig unverändert"; return 1
}
# Nach einer Sparmodus-Runde „nichts_passend“ (Maintainer 12.11.2026, „einfachere variante umsetzen mit jeder
# stunde“): kein Ende, sondern ohne Claude bis zur nächsten vollen Stunde warten und neu entscheiden; nur
# solange die nächste volle Stunde vor dem letzten Beginn liegt. Ausgabe: „warten <Unix-Sekunden>“ oder „ende“.
nichts_passend_weiter() {   # <jetzt> <letzter Beginn> (Unix-Sekunden)
  local bis=$(( $1 - $1 % 3600 + 3600 ))
  (( bis < $2 )) && print "warten $bis" || print ende
}
# Nach einer Plan-Runde ohne offenen Eintrag (leerer Plan oder Plan abgearbeitet; Maintainer 13.11.2026, „Ja“;
# leerer Plan ab 14.11.2026 kein Ende mehr, Berichtigung von neon): Leerlauf-Schutz zählt nur Pläne MIT
# Einträgen, von denen keiner erledigt wurde; leere Pläne lassen den Zähler stehen.
# Ausgabe: „leerlauf <n>“ (3 Pläne ohne Ergebnis, Ende), „ende <n>“ (nächste volle Stunde nach dem letzten
# Beginn) oder „warten <Unix-Sekunden> <n>“; <n> ist der neue Zählerstand.
nach_plan() {   # <geplante Einträge> <davon erledigt> <Zähler bisher> <jetzt> <letzter Beginn>
  local o=$3 w
  if (( $1 > 0 )); then (( $2 > 0 )) && o=0 || o=$(( o + 1 )); fi
  (( o >= 3 )) && { print "leerlauf $o"; return }
  w=$(nichts_passend_weiter $4 $5)
  [[ $w == ende ]] && print "ende $o" || print "$w $o"
}
# Leere Plan-Runde nicht stündlich wiederholen (Logikprüfung 27.11.2026, Punkt 7; Bericht #7, Fehler 3): nach einer
# Plan-Runde mit 0 Einträgen merkt sich die Routine einen Fingerabdruck ihrer Eingaben. Ist er zur nächsten vollen
# Stunde gleich, kein Claude-Aufruf, nur „Plan-Runde ausgelassen: nichts geändert“, und wieder bis zur nächsten vollen
# Stunde warten. Spätestens 4 Stunden nach Beginn der letzten echten Plan-Runde wieder eine echte Runde (5 Minuten
# Spiel, weil das Warten erst bis zu 2 Minuten nach der vollen Stunde endet). Die Regel vom 14.11. („leerer Plan ist
# kein Ende“) bleibt: es wird nur nicht doppelt geplant.
# plan_fingerabdruck: Häufung (~/halo-nacht/<datum>-haeufung.md ohne die Erzeugungszeit), Stand von origin/main (vorher
# git fetch durch den Aufrufer), Inhalt des Schalters der Umbau-Woche (HALO_UMBAU_DATEI) und der Lockerung
# (HALO_UMBAU_LOCKERUNG, wie tests/umbau-woche.py), Liste „heute erledigt“. Ausgabe: Prüfsumme (16 Zeichen).
AUSLASSEN_MAX_S=$(( 4*3600 - 300 ))
plan_fingerabdruck() {
  local umbau=${HALO_UMBAU_DATEI:-$DIR/umbau-woche.txt}
  local lockerung=${HALO_UMBAU_LOCKERUNG:-${umbau:h}/umbau-lockerung.txt}
  {
    print -r -- "Häufung:"
    if [[ -r $DIR/$TAG-haeufung.md ]]; then
      sed -E '/^Erzeugt /s/[0-9]{4}-[0-9]{2}-[0-9]{2} [0-9]{2}:[0-9]{2}//' $DIR/$TAG-haeufung.md
    else print -r -- "(fehlt)"; fi
    print -r -- "origin/main: $(git -C $REPO rev-parse -q --verify refs/remotes/origin/main 2>/dev/null || print '(fehlt)')"
    print -r -- "Umbau-Woche:"; cat $umbau 2>/dev/null || print -r -- "(fehlt)"
    print -r -- "Lockerung:"; cat $lockerung 2>/dev/null || print -r -- "(fehlt)"
    print -r -- "erledigt:"; cat $DIR/$TAG-tagesroutine-erledigt.txt 2>/dev/null || print -r -- "(fehlt)"
  } | shasum -a 256 | cut -c1-16
}
# plan_auslassen <Fingerabdruck der letzten leeren Runde> <Fingerabdruck jetzt> <Beginn der letzten echten Runde> <jetzt>
# (Unix-Sekunden) → „auslassen“, „runde geändert“ (auch: kein alter oder kein neuer Abdruck) oder „runde 4 Stunden“
plan_auslassen() {
  [[ -n $1 && -n $2 && $1 == $2 ]] || { print "runde geändert"; return }
  (( $4 - $3 >= AUSLASSEN_MAX_S )) && { print "runde 4 Stunden"; return }
  print auslassen
}
# Text für den Trockenlauf: was nach abgearbeitetem Plan geschähe (HALO_JETZT oder jetzt)
nichts_passend_weiter_text() {
  local j l w
  read j l < <(python3 -I -c 'import sys,datetime as d
from zoneinfo import ZoneInfo
j=d.datetime.fromisoformat(sys.argv[1]).astimezone(ZoneInfo("Europe/Vienna")) if sys.argv[1] else d.datetime.now(ZoneInfo("Europe/Vienna"))
h,m=map(int,sys.argv[2].split(":"))
print(int(j.timestamp()), int(j.replace(hour=h,minute=m,second=0,microsecond=0).timestamp()))' "${HALO_JETZT:-}" $KONF[LETZTER_BEGINN])
  w=$(nichts_passend_weiter $j $l)
  [[ $w == ende ]] && print -r -- "Ende (nächste volle Stunde nach $KONF[LETZTER_BEGINN]), kein neuer Plan" \
    || print -r -- "ohne Claude warten bis $(date -r ${w#warten } +%H:%M), dann Kontingent neu lesen und neu planen (heute Bearbeitetes ausgeschlossen)"
}
if [[ -n $NICHTSPASSEND ]]; then   # Probe: HALO_JETZT (ISO mit Zone), letzter Beginn aus der Konfiguration
  python3 -I -c 'import sys,datetime as d
j=d.datetime.fromisoformat(sys.argv[1]); h,m=map(int,sys.argv[2].split(":"))
print(int(j.timestamp()), int(j.replace(hour=h,minute=m,second=0).timestamp()))' $HALO_JETZT $KONF[LETZTER_BEGINN] \
    | { read j l; nichts_passend_weiter $j $l }
  exit 0
fi
# Proben zum Auslassen leerer Plan-Runden (tests/tagesroutine_test.zsh), ohne Claude, ohne Fetch, schreiben nichts:
#   HALO_NACHT_DIR=<Ordner> HALO_TAG=<datum> [HALO_UMBAU_DATEI=… HALO_UMBAU_LOCKERUNG=…] tagesroutine.sh --fingerabdruck <Repo>
#   [HALO_JETZT=<ISO>] tagesroutine.sh --auslassen <Abdruck alt> <Abdruck neu> <Beginn letzte Runde, Unix-Sek.> <Repo>
if (( $#TR_PROBE )); then   # Proben zum Tag-Release (tests/tagesroutine_test.zsh), kein Claude, kein Netz, schreiben nichts
  if [[ $TR_PROBE[1] == deuten ]]; then tagrel_deuten "$TR_PROBE[2]"; exit 0; fi
  j=$(python3 -I -c 'import sys,datetime as d,zoneinfo as z;n=d.datetime.fromisoformat(sys.argv[1]).astimezone(z.ZoneInfo("Europe/Vienna")) if sys.argv[1] else d.datetime.now();print(int(n.timestamp()), n.strftime("%F"))' "${HALO_JETZT:-}")
  tagrel_faellig ${j% *} ${j#* } "$TR_PROBE[2]" "$TR_PROBE[3]"; exit 0
fi
if [[ -n $FP_PROBE ]]; then
  DIR=${HALO_NACHT_DIR:-$DIR} TAG=${HALO_TAG:-$(date +%F)}
  plan_fingerabdruck; exit 0
fi
if (( $#AUSLASSEN_PROBE )); then
  j=$(python3 -I -c 'import sys,datetime as d;print(int(d.datetime.fromisoformat(sys.argv[1]).timestamp()) if sys.argv[1] else int(d.datetime.now().timestamp()))' "${HALO_JETZT:-}")
  plan_auslassen "$AUSLASSEN_PROBE[1]" "$AUSLASSEN_PROBE[2]" "$AUSLASSEN_PROBE[3]" $j; exit 0
fi
if [[ -n $AK_PROBE ]]; then
  LOG=/dev/stderr
  arbeitskopie_bereit ${HALO_TR_WT:?HALO_TR_WT fehlt} $AK_PROBE; rc=$?
  print -r -- "Arbeitskopie: $AK_INFO"; exit $rc
fi
if [[ -n $NZ_PROBE ]]; then
  LOG=/dev/stderr
  main_nachziehen ${HALO_TR_WT:?HALO_TR_WT fehlt} $NZ_PROBE; rc=$?
  print -r -- "Nachziehen: $NZ_INFO"; exit $rc
fi
if [[ -n $ZAEHLEN ]]; then
  RUNDEN_ZEIT=(${(s:;:)HALO_RUNDEN_ZEIT})
  print "Eigene Commits: $(eigene_commits_zahl)"; eigene_commits
  exit 0
fi

# Designer (Freigabe des Maintainers 14.11.2026, docs/design-vorgaben.md): Einträge der Art „design“ bearbeitet
# die Runde als Director, der den Designer (tests/designer-auftrag.md) mit mindestens Opus beauftragt.
# designer_modell <Modell für komplexe Einträge>: gibt das Modell aus oder nichts, wenn es unter Opus liegt
# (dann wird der Eintrag heute nicht beauftragt, statt mit einem kleineren Modell zu gestalten).
designer_modell() {
  [[ ${1:l} == *(opus|fable)* ]] && print -r -- $1
}
# Design-Ausnahme (Maintainer „Ja“ 2.12.2026): design_zuerst <1|leer> filtert Planzeilen (id, Art, Titel) auf die Art „design“
design_zuerst() {
  if [[ -n $1 ]]; then awk -F'\t' '$2 == "design"'; else cat; fi
}
# Designfragen sofort aufs iPhone (Maintainer 14.11.2026: „wenn unklarheiten bezüglich design auftreten die ich
# sofort entscheiden muss möchte ich die nachricht aufs iphone geschickt haben“). designfrage_melden <Art> <Titel>
# <Ergebniszeile> [<Kennung>]: bei „vorschau …“ (immer) und bei „entscheidung …“ eines Design-Eintrags sofort eine
# [handeln]-Meldung über push() (lauf-hilfen.zsh), Ausgabe „sofort“; sonst nichts (Meldung am Tagesende wie bisher).
# Mit Kennung des Board-Eintrags (Maintainer über director 2.12.2026: „ja ich folge deiner empfehlung“) steht die Zeile
# wie kennung_titel im Morgenbrief: „Designfrage: <Kennung> <Titel>: <Frage>“; ohne Kennung unverändert.
designfrage_melden() {
  local art=$1 titel=$2 z=$3 rest link frage text kopf="Designfrage „$2“" klog
  klog=$kopf; [[ -n $4 ]] && klog="Designfrage: $4 $2"
  case $z in
    vorschau\ *)
      rest=${z#vorschau }; rest=${rest#*[[:space:]]}          # <id> weg
      link=${rest%%[[:space:]]*}; frage=${rest#$link}; frage=${frage# }
      text="${frage:-siehe Eintrag} – Bilder: ${link:-fehlt}"
      push_handeln "$kopf: $text" "$klog: $text"
      print sofort ;;
    entscheidung*)
      [[ $art == design ]] || return 0
      text=${${z#entscheidung}# }
      push_handeln "$kopf: $text" "$klog: $text"
      print sofort ;;
  esac
}

# push_handeln <Text fürs iPhone> <Zeile für handeln.log>: [handeln]-Meldung über push() (lauf-hilfen.zsh); die Kennung
# steht nur in handeln.log, nicht im Text der iPhone-Meldung (orga, 2.12.2026), push() schreibt dabei nichts nach handeln.log
push_handeln() {
  local hlog=${HALO_HANDELN_LOG:-$HOME/halo-nacht/handeln.log}
  mkdir -p ${hlog:h} 2>/dev/null
  print -r -- "$(zeit) tagesroutine $2" >> $hlog
  HALO_HANDELN_LOG=/dev/null push "$1" tagesroutine handeln
}

# entscheidung_kennungen <Anzahl> <Kennung …>: „ (PVTI_a, PVTI_b)“ für die Sammelzeile in handeln.log, damit der Morgenbrief
# sie gegen die Aufgabenliste prüfen kann (Maintainer über director 2.12.2026); ohne Kennungen nichts (Zeile wie bisher).
# Jede Kennung nur einmal (Reihenfolge bleibt); zählt die Anzahl mehr Einträge als Kennungen, folgt „+k ohne Kennung“,
# damit der Morgenbrief die Zeile nicht wegfallen lässt, solange ein Eintrag ohne Kennung offen ist (orga, 2.12.2026)
entscheidung_kennungen() {
  local n=$1; shift
  local -aU ids; ids=("$@")
  (( $#ids )) || return 0
  (( n > $#ids )) && ids+=("+$(( n - $#ids )) ohne Kennung")
  print -r -- " (${(j:, :)ids})"
}

# =================================== Trockenlauf ===================================
if [[ -n $TROCKEN ]]; then
  LOG=/dev/null                         # pause_aktiv & Co. schreiben nichts
  export HALO_PAUSE_TROCKEN=1 HALO_UEBERSPRUNGEN_LOG=/dev/null
  entscheiden || { print -u2 "FEHLER: Entscheidung nicht berechenbar (python3/zoneinfo?)"; exit 1 }
  print "Tagesroutine – Trockenlauf (nichts geschrieben, kein Claude, kein Push)"
  print "Jetzt:        $E[JETZT] (Wiener Zeit${HALO_JETZT:+, HALO_JETZT})"
  print "Schwellen:    $KONF_DATEI"
  print "Zeitfenster:  Tage $KONF[WOCHENTAGE] $KONF[START]–$KONF[ENDE] (Sa/So ab $KONF[START_WOCHENENDE], mit Volldampf ab $KONF[START_VOLLDAMPF]), heute ab $E[START]: $E[FENSTER]; neuer Eintrag (vor $KONF[LETZTER_BEGINN]): $E[NEU_ZEIT]"
  print "Reset:        $E[RESET] → nächster $E[NAECHSTER]; verstrichen $E[STUNDEN] h von 168 h${E[ANKER]:+; freier Reset $E[ANKER] (zählt für das Soll nicht)}"
  print "Kontingent:   $K_QUELLE"
  print "Soll:         $E[SOLL] %$( [[ $E[SOLL_ART] == kalender ]] && print -rn -- " (vergangene Zeit der Kalenderwoche)")   Ist Woche: ${K_WOCHE:-?} %   Abstand: $E[ABSTAND] Punkte → $E[STUFE]"
  print "5 Stunden:    ${K_5H:-?} % (Grenze $KONF[FUENF_STUNDEN_MAX] %${${VD:#nein}:+, Fenster-Takt mit Reserve $KONF[FENSTER_RESERVE] Punkte})${K_5H_ENDE:+, Fensterende $K_5H_ENDE}"
  print "Volldampf:    ${VD_STATUS:-keine Zeile in ${HALO_VOLLDAMPF_DATEI:-~/halo-nacht/volldampf.txt}}; $(tageslimit_text)"
  print -r -- "Zwischen-Release: $(zs_zustand)"
  print -r -- "Sparmodus-Arbeit: $KONF[SPAR_ARBEIT] (an jeder Wartestelle ohne Claude tests/sparmodus-arbeit.zsh; Mac mini höchstens $KONF[SPAR_ARBEIT_MAC_STARTS_TAG] Starts am Tag, keine Minutengrenze); Vorrang-Liste: $(vorrang_eintraege | grep -c .) Einträge, $(vorrang_spar | grep -c .) spar-Zeilen"
  print -r -- "Ohne Mac:     Mac mini belegt → statt zu schlafen Sparmodus-Runde ohne Mac (Stufe 2) in ${HALO_TR_WT_OM:-~/halo-tagesroutine-ohne-mac} auf pruef/tagesroutine-${E[TAG]//-/}-ohne-mac, nur bei Entscheidung spar/neu, nicht bei Nachtlauf oder fälligem Tag-Release; Übernahme in den Tageszweig erst bei freiem Mac ohne laufendes Release, danach ci-noetig.sh"
  print -r -- "Mac-Lauf vorab: $KONF[MACVORAB] ($KONF[MACVORAB_BEGINN] bis $KONF[MACVORAB_LETZTER]: Push-Lauf zum Stand von origin/main ohne grünen Mac-Job neu starten, ab $KONF[MACVORAB_MIN_COMMITS] Produkt-Commits seit dem Release; höchstens zwei Starts je Tag)"
  print -r -- "Tag-Release: $(tagrel_text $(python3 -I -c 'import sys,datetime as d;print(int(d.datetime.fromisoformat(sys.argv[1]).timestamp()) if sys.argv[1] else int(d.datetime.now().timestamp()))' "${HALO_JETZT:-}") $E[TAG])"
  print "Modellwahl:   komplexe Einträge: $E[M_KOMPLEX], Routine: $E[M_ROUTINE]; Fable: $( [[ $E[FABLE] == ja ]] && print "erlaubt ($KONF[MODELL_FABLE], nur nach Opus-Fehlschlag, nacheinander, höchstens $KONF[FABLE_JE_LAUF])" || print nein ); Fable-Woche: ${K_FABLE:-nicht lesbar}"
  print "Designer:     Einträge „design“ $( m=$(designer_modell $E[M_KOMPLEX]) && print "mit $m (Director beauftragt den Designer, Designfragen sofort aufs iPhone)" || print "heute nicht (Modellstufe $E[M_KOMPLEX] unter Opus)" )"
  print -r -- "Design-Ausnahme: $E[DESIGN_AUSNAHME]$( [[ $E[DESIGN_AUSNAHME] == ja ]] && print -rn -- " (${HALO_DESIGN_AUSNAHME:-~/halo-nacht/design-ausnahme.txt}: heute Einträge „design“ mit $E[D_KOMPLEX], übrige Einträge Sparmodus)")"
  [[ -n $E[SPAR_RATE] ]] && print -r -- "Sparen:       $(spar_zeile); Modell $E[SPAR_MODELL]; Messungen $SPAR_DATEI"
  [[ $VD == ja ]] && print -r -- "Drossel:      ${E[DROSSEL]:-Woche nicht lesbar, keine Drossel}$( (( DROSSEL_STUFE == 2 )) && print -r -- " (diese Runde läuft, die nächste wird ausgesetzt)")"
  drossel_anwenden
  print "Entscheidung: $(entscheidung_text) – $E[GRUND]"
  if [[ -n $E[PAUSE_BIS] ]]; then
    print "Pause:        würde in ${HALO_PAUSEN_DATEI:-~/halo-nacht/pausen.txt} schreiben (Trockenlauf: NICHT geschrieben):"
    print "              tagesroutine $E[PAUSE_BIS] 5-Stunden-Fenster ${K_5H} % ≥ $KONF[FUENF_STUNDEN_MAX] %, keine neuen Einträge"
  fi
  if g=$(pause_aktiv tagesroutine); then print "Pause aktiv:  $g"; else print "Pause aktiv:  nein"; fi
  [[ $E[FENSTER] == ja && $E[DESIGN_AUSNAHME] == ja ]] && \
    print -r -- "Würde:        Design-Ausnahme: einmal Plan-Runde mit $E[D_KOMPLEX] (ohne Plan), dann nur Einträge „design“ mit $E[D_KOMPLEX]; sonst wie folgt"
  if [[ $E[FENSTER] != ja && -n $E[WARTE_START] ]]; then
    print "Würde:        ohne Claude warten bis ${${E[WARTE_START]}[12,16]} (Beginn ohne Volldampf), dann neu entscheiden"
  elif [[ $E[FENSTER] != ja ]]; then
    print "Würde:        nichts tun (außerhalb des Zeitfensters), kein Bericht"
  elif [[ $E[ENTSCHEIDUNG] == nichts ]]; then
    print "Würde:        Bericht „nichts Neues“, Lauf beenden"
  elif [[ $E[ENTSCHEIDUNG] == (warten|spar_warten) ]]; then
    print "Würde:        kein Claude, ${E[PAUSE_BIS]:+Pause schreiben, }warten bis ${${E[WARTEN_BIS]}[12,16]} (höchstens bis $KONF[LETZTER_BEGINN], sonst Lauf beenden), dann Kontingent neu lesen und neu entscheiden"
  elif [[ $E[ENTSCHEIDUNG] == spar ]]; then
    print "Würde:        eine Sparmodus-Runde mit claude -p --model $E[SPAR_MODELL] (kein Plan-Lauf): Einstufung, höchstens ein passender Eintrag,"
    print "              Messung vor/nach in $SPAR_DATEI; Arbeitskopie ${HALO_TR_WT:-~/halo-tagesroutine}, Zweig und Prüfzweig pruef/tagesroutine-${E[TAG]//-/}"
  else
    print -r -- "Release:      erste Plan-Runde, Release unter Tage: $(rut_zeile $E[TAG])"
    print "Häufung:      vor jeder Plan-Runde python3 $HAEUFUNG_SKRIPT → ~/halo-nacht/$E[TAG]-haeufung.md (verbindlich im Plan)"
    print "Würde:        Plan-Runde mit $E[M_KOMPLEX], dann je Eintrag Kontingent prüfen und claude -p --model <komplex: $E[M_KOMPLEX] | Routine: $E[M_ROUTINE]>;"
    print "              Arbeitskopie ${HALO_TR_WT:-~/halo-tagesroutine} auf Zweig pruef/tagesroutine-${E[TAG]//-/} (nie main), Fertiges ohne Force"
    print "              auf den gleichnamigen Prüfzweig, nach main über Zwischen-Release oder Nachtlauf; Bericht ~/halo-berichte/$E[TAG]-tagesroutine.md"
    print "              Plan abgearbeitet: $(nichts_passend_weiter_text);"
    print "              leerer Plan genauso (warten, neu planen, kein Ende); danach Plan-Runde ausgelassen, solange der Fingerabdruck"
    print "              (Häufung, origin/main, Umbau-Woche, Lockerung, heute erledigt) gleich ist, spätestens nach 4 h wieder echt;"
    print "              Ende nur nach $KONF[LETZTER_BEGINN] oder nach 3 Plan-Runden hintereinander mit Einträgen, aber ohne erledigten"
  fi
  exit 0
fi

# =================================== echter Lauf ===================================
mkdir -p $DIR $BERICHTE
NUR_ZEIT=1 HALO_KONTINGENT_WOCHE=0 entscheiden >/dev/null 2>&1 || true   # nur TAG und Zeitfenster, ohne kontingent.sh
TAG=${E[TAG]:-$(date +%F)}
LOG=$DIR/$TAG-tagesroutine.log
BERICHT=$BERICHTE/$TAG-tagesroutine.md
PLAN=$DIR/$TAG-tagesroutine-plan.tsv
LOCK=$DIR/tagesroutine.lock
PRUEF=pruef/tagesroutine-${TAG//-/}
WT=${HALO_TR_WT:-$HOME/halo-tagesroutine}   # Arbeitskopie (Maintainer 18.11.2026), Claude committet nur dort
COMMIT_ZWEIG=$PRUEF
OM_WT=${HALO_TR_WT_OM:-$HOME/halo-tagesroutine-ohne-mac} OM_ZWEIG=$PRUEF-ohne-mac   # Stufe 2 (Runde ohne Mac, unten)
COMMIT_ZWEIG_OM=$OM_ZWEIG
uhr() { date -j -f '%F %H:%M' "$TAG $1" +%s }
LETZTER=$(uhr $KONF[LETZTER_BEGINN])
HART=$(uhr $KONF[ENDE])
VERWAIST_N=0   # verwaiste Test-Thunderbird, die verwaiste_tb_beenden heute beendet hat
typeset -a ENTSCHEIDUNG_IDS   # Kennungen der Einträge mit „entscheidung“ für die Sammelzeile
ENDGRUND= ERLEDIGT=0 ZURUECK=0 ENTSCHEIDUNG_NOETIG=0 FABLE_LAEUFE=0 N=0 SPAR_MESSUNG= DESIGNFRAGEN=
RUT_INFO= RUT_ERG=   # Release unter Tage (Maintainer 15.11.2026)
TR_STAND= TR_BIS=0 TR_INFO= TR_VERSUCHE=0 TR_RC=0   # Tag-Release (Probe 3.–9.12.2026): Stand leer|warten|fertig, nächster Versuch
PLANRUNDE=0 OHNE_ERGEBNIS=0 ERLEDIGT_VOR_PLAN=0 PLAN_RUNDEN=   # Neuplanen nach abgearbeitetem Plan (13.11.2026)
FP_LEER= FP_ZEIT= FP_NEU= FP_RUNDE= FP_START=   # Auslassen leerer Plan-Runden (plan_fingerabdruck, plan_auslassen)
typeset -a MODELLE_GENUTZT ABSCHNITTE

# Bericht: Kopf + Abschnitte der Runden + Ende; immer geschrieben
bericht_schreiben() {
  local titel=$1 f
  {
    print "# halo.spaces Tagesroutine $TAG – $titel"
    print
    print "Kurz: ${VD_BERICHT:+${VD_BERICHT%% – *}; }$titel – $ERLEDIGT erledigt, $ZURUECK zurück auf Todo${ENDGRUND:+, Ende: $ENDGRUND}"
    print
    print "$(zeit), $(hostname -s); Schwellen: $KONF_DATEI"
    print
    print "## Kontingent"
    print
    print -r -- "- Anfang: ${K_ANFANG:-nicht gelesen}"
    print -r -- "- Ende: ${K_ENDE:-nicht gelesen}"
    [[ -n $VD_BERICHT ]] && print -r -- "- $VD_BERICHT; $(tageslimit_text)"
    print -r -- "- Fable-Wochenzähler: ${K_FABLE:-Fable only nicht lesbar, Stopp nur über die Zahl der Agenten (kein Fable-Wert im rate_limit_event von kontingent.sh)}"
    print -r -- "- Fable-Läufe heute: $FABLE_LAEUFE"
    [[ -n $SPAR_MESSUNG ]] && print -r -- "- Sparmodus-Runden heute:" && print -r -- "$SPAR_MESSUNG"
    print
    if [[ -n $RUT_INFO ]]; then
      print "## Release unter Tage"
      print
      print -r -- "- $RUT_INFO (Begründung im Abschnitt „Plan“)"
      print
    fi
    if [[ -n $TR_INFO ]]; then
      print "## Tag-Release"
      print
      print -r -- "$TR_INFO"
      print
    fi
    if [[ -s $SA_MD ]]; then
      print "## Sparmodus-Arbeit"
      print
      print -r -- "$(<$SA_MD)"
      print
    fi
    if [[ -n $OM_BERICHT ]]; then
      print "## Ohne Mac (Stufe 2)"
      print
      print -r -- "$OM_BERICHT"
      print
    fi
    [[ $VD == ja ]] && print -r -- "- Zwischen-Release: $(zs_zustand), Protokoll ~/halo-nacht/$TAG-zwischen-schleife.log" && print
    if [[ -n $PLAN_RUNDEN ]]; then
      print "## Plan-Runden"
      print
      print -r -- "$PLAN_RUNDEN"
      print
    fi
    print "## Modelle"
    print
    (( $#MODELLE_GENUTZT )) && print -rl -- "- "${^MODELLE_GENUTZT} || print -r -- "- keine Claude-Runde"
    for f in $ABSCHNITTE; do [[ -s $f ]] && { print; cat $f }; done
    print
    print "## Commits heute (Zweig $PRUEF, Arbeitskopie $WT; nach main über Zwischen-Release oder Nachtlauf)"
    print
    eigene_commits | grep . || print -r -- "- keine"
    print
    print "## Prüfzweig"
    print
    print -r -- "- ${PRUEF_INFO:-nicht benutzt}"
    print -r -- "- Arbeitskopie: ${AK_INFO:-nicht vorbereitet}"
    print
    print "## Ende"
    print
    print -r -- "- ${ENDGRUND:-unbekannt} ($(date +%H:%M))"
    print -r -- "- Verwaiste Testprozesse beendet: $VERWAIST_N"
  } > $BERICHT
}

# Pause abwarten (Maintainer 12.12.2026: „die tagesroutine darf pausiert werden, sollte aber automatisiert wieder weiterlaufen
# wenn der ursprüngliche grund der pause nicht mehr existiert“). pause_schritt <jetzt s> <letzter s> gibt aus:
#   frei | warten <bis s> <Pause> | ende <Pause> (LETZTER_BEGINN erreicht, die Pause besteht noch); bis = Pauseende, höchstens
#   15 Minuten, höchstens LETZTER_BEGINN
pause_schritt() {
  local g pb
  g=$(pause_aktiv tagesroutine) || { print -r -- frei; return }
  (( $1 >= $2 )) && { print -r -- "ende $g"; return }
  pb=$(python3 -I -c 'import sys,datetime as d;print(int(d.datetime.fromisoformat(sys.argv[1]).timestamp()))' ${${g#bis }%% – *})
  [[ $pb == <-> ]] || pb=$(( $1 + 900 ))
  (( pb > $1 + 900 )) && pb=$(( $1 + 900 ))
  (( pb > $2 )) && pb=$2
  print -r -- "warten $pb $g"
}
if [[ -n $PAUSEPROBE ]]; then   # Probe: HALO_JETZT (ISO mit Zone), HALO_PAUSEN_DATEI; gibt pause_schritt aus, ohne zu warten
  python3 -I -c 'import sys,datetime as d
j=d.datetime.fromisoformat(sys.argv[1]); h,m=map(int,sys.argv[2].split(":"))
print(int(j.timestamp()), int(j.replace(hour=h,minute=m,second=0).timestamp()))' $HALO_JETZT $KONF[LETZTER_BEGINN] \
    | { read j l; r=$(pause_schritt $j $l)
        [[ $r == warten\ * ]] && r="warten $(date -r ${${r#warten }%% *} +%H:%M) ${${r#warten }#* }"
        print -r -- $r }
  exit 0
fi
PAUSE_ENDE=
pause_warten() {   # 0 = keine Pause (mehr), 1 = LETZTER_BEGINN erreicht, Pause besteht noch (PAUSE_ENDE = Pause)
  local s
  while true; do
    s=$(pause_schritt $(date +%s) $LETZTER)
    case $s in
      frei) [[ -n $PAUSE_ENDE ]] && log "Pause aufgehoben bzw. abgelaufen – weiter"; PAUSE_ENDE=; return 0 ;;
      ende*) PAUSE_ENDE=${s#ende }; log "Pause $PAUSE_ENDE – $KONF[LETZTER_BEGINN] erreicht, ohne Runde"; return 1 ;;
      warten*) PAUSE_ENDE=${${s#warten }#* }
        log "Pause $PAUSE_ENDE – warte ohne Claude bis $(date -r ${${s#warten }%% *} +%H:%M), dann neu entscheiden"
        while (( $(date +%s) < ${${s#warten }%% *} )); do sleep 20; done ;;
    esac
  done
}
ohne_runde_melden() {   # Protokollzeile, Kurzzeile des Berichts (Morgenbrief) trägt „ohne Runde: <Grund>“
  log "Tagesroutine ohne Runde: $ENDGRUND"
  ENDGRUND="ohne Runde: $ENDGRUND"
}

# LaunchAgent 08:45, ohne Volldampf Beginn 09:00 (Maintainer 16.11.2026): ohne Claude bis zum Beginn warten
if [[ $E[FENSTER] != ja && -n $E[WARTE_START] ]]; then
  log "vor dem Beginn ${${E[WARTE_START]}[12,16]} (kein Volldampf) – warte ohne Claude"
  bis=$(python3 -I -c 'import sys,datetime as d;print(int(d.datetime.fromisoformat(sys.argv[1]).timestamp()))' $E[WARTE_START])
  while (( $(date +%s) < bis )); do sleep 20; done
  NUR_ZEIT=1 HALO_KONTINGENT_WOCHE=0 entscheiden >/dev/null 2>&1 || true
fi
if [[ $E[FENSTER] != ja ]]; then
  log "außerhalb des Zeitfensters ($KONF[WOCHENTAGE] $KONF[START]–$KONF[ENDE], Sa/So ab $KONF[START_WOCHENENDE]) – kein Lauf"
  exit 0
fi
pause_start tagesroutine   # übernimmt alte Pausen-Dateien und vermerkt eine aktive Pause (Rückgabe 0 = pausiert; warten statt beenden: unten)
if [[ -e $LOCK ]] && kill -0 $(<$LOCK) 2>/dev/null; then
  log "eigener Lauf (PID $(<$LOCK)) läuft noch – ausgelassen"; exit 0
fi
print $$ > $LOCK
WACHE=
trap 'rm -f $LOCK; [[ -n $WACHE ]] && kill $WACHE 2>/dev/null' EXIT
# Pause beim Start: warten statt beenden (Maintainer 12.12.2026), bis zum Pauseende, sonst alle 15 Minuten neu prüfen, nur bis LETZTER_BEGINN
if ! pause_warten; then
  ENDGRUND="Pause $PAUSE_ENDE"; ohne_runde_melden; bericht_schreiben "ohne Runde"; exit 0
fi

# Nachtlauf noch nicht fertig (claude endet spätestens 09:00; mit Volldampf beginnen wir schon 08:45)? Bis 30 Minuten
# warten, minütlich prüfen, damit der Übergang nahtlos ist; danach wartet belegt_tag weiter (nie zwei Läufe zugleich).
for i in {1..30}; do
  [[ -e $DIR/lauf.lock ]] && kill -0 $(<$DIR/lauf.lock) 2>/dev/null || break
  (( i == 1 )) && log "warte: Nachtlauf läuft noch"; sleep 60
done

# Erste Runde: vorgezogene Doku-Prüfung an Werktagen (director 10.12.2026; Auslöser doku_geaendert in vorpruefung.zsh:
# mehr als 150 hinzugekommene Zeilen in AGENTS.md oder ENTSCHEIDUNGEN.md seit der Marke). Startet abgekoppelt im
# Hintergrund, die Tagesroutine wartet nicht auf sie (mac_belegt zählt doku.lock werktags nicht); samstags startet sie
# wie bisher der LaunchAgent. In einer Unterschale, damit vorpruefung.zsh nichts in diesem Skript überschreibt.
DOKU_VP=$HIER/vorpruefung.zsh DOKU_WP=$HIER/wochenpruefung.sh
[[ -r $DOKU_VP && -r $DOKU_WP ]] || DOKU_VP=$REPO/tests/vorpruefung.zsh DOKU_WP=$REPO/tests/wochenpruefung.sh
log "Doku-Prüfung: $( source $DOKU_VP; doku_vorziehen $DOKU_WP $REPO $DIR 2>>$LOG )"

# Arbeitskopie auf dem Zweig des Tages (Maintainer 18.11.2026); ohne sie keine Runde, nie ersatzweise main
if ! arbeitskopie_bereit $WT $PRUEF; then
  log "Arbeitskopie nicht bereit: $AK_INFO – kein Lauf"
  ENDGRUND="Arbeitskopie nicht bereit ($AK_INFO)"; bericht_schreiben "nicht begonnen"
  push "Tagesroutine $TAG: nicht begonnen, Arbeitskopie nicht bereit ($AK_INFO)" tagesroutine
  exit 1
fi
log "Arbeitskopie: $AK_INFO"

# eine Claude-Runde mit Wache bis ENDE; Sitzungs-ID ins Protokoll (aktive_sitzung() übergeht eigene Läufe)
runde() {   # <Modell> <Prompt> <Ausgabe>
  # ohne Modell oder Ausgabedatei nichts starten (15.12.2026: ein leeres, unquotiertes Modell verschob die Argumente – Prompt
  # als Modell, Ausgabe nach „“ – und jede Runde endete ohne Claude mit Exitcode 1); Rückgabe 2, gilt als Fehlstart
  if (( $# != 3 )) || [[ -z $1 || -z $3 ]]; then
    log "Runde nicht gestartet: Modell „${1[1,40]}“ bzw. Ausgabedatei fehlt ($# Argumente) – Aufruffehler im Skript"; return 2
  fi
  # vor der Runde main nachziehen (vor t0: der Merge-Commit liegt in keiner Runde und zählt nicht als eigener)
  main_nachziehen $WT $PRUEF; log "Prüfzweig: $NZ_INFO"
  local sid=${RUNDE_SID:-$(uuidgen | tr A-Z a-z)} t0=$(date +%s)   # RUNDE_SID: Sparmodus-Runde (Wache der Ursachensuche)
  log "Runde mit $1, Sitzung $sid"
  # harte Grenze jede Minute neu: nach „Volldampf aus“ gilt sofort ENDE ohne Volldampf (22:00)
  ( while (( $(date +%s) < $(grenzen_setzen; print $HART) )); do sleep 60; done; pkill -f -- "--session-id $sid" ) &
  WACHE=$!
  ( cd $WT && claude -p --model $1 --session-id $sid --permission-mode auto "$2" ) > $3 2>&1
  local rc=$?
  RUNDEN_ZEIT+=("$t0 $(date +%s)")   # für eigene_commits (Tageslimit, Bericht)
  (( DROSSEL_STUFE == 2 )) && DROSSEL_AUSSETZEN=1   # Drossel Stufe 2: nach einer echten Runde die nächste aussetzen
  kill $WACHE 2>/dev/null; WACHE=
  log "Runde beendet (Exitcode $rc): $(tail -c 300 $3 | tr '\n' ' ')"
  grep -qiE "usage limit|hit your limit|limit reached|rate limit" $3 && return 9
  return $rc
}
kopf() {
  # Umbau-Woche (Freigabe 20.11.2026, tests/umbau-woche.sh, läuft aus dem Checkout): Zeile nur, solange sie gilt
  UMBAU_ZEILE=$(zsh $REPO/tests/umbau-woche.sh status 2>/dev/null); [[ $? == [04] ]] || UMBAU_ZEILE=
  print -r -- "Heute: $TAG. Protokoll: $LOG. Plan: $PLAN. Jetzt: $(date +%H:%M); kein neuer Eintrag nach $KONF[LETZTER_BEGINN], harte Grenze $KONF[ENDE].
Kontingent (Skript): $(kontingent_zeile)${UMBAU_ZEILE:+
Umbau-Woche: $UMBAU_ZEILE (nur P4 und spürbare Nutzer-Bugs, Abschnitt „Umbau-Woche“ des Auftrags)}
Arbeitsordner: $WT (Zweig $PRUEF) – nur hier arbeiten und committen, nie in $REPO auf main; Release unter Tage und Tag-Release nur in $REPO auf main.

$(<$AUFTRAG_DATEI)"
}
# Prüfzweig ohne Force: Stand des Zweigs der Arbeitskopie dorthin (nur Fertiges; Claude pusht nie selbst)
PRUEF_INFO= ROT_GEMELDET=
pruef_pushen() {
  if git -C $WT push -q origin refs/heads/${PRUEF}:refs/heads/${PRUEF} 2>>$LOG; then
    PRUEF_INFO="$PRUEF zuletzt $(git -C $WT rev-parse --short $PRUEF) ($(date +%H:%M))"
    log "Prüfzweig: $PRUEF_INFO"
  else
    log "Prüfzweig: Push abgelehnt (kein Force) – Stand nicht geprüft"
  fi
}
pruef_rot() {   # gibt „<Lauf-ID> <Commit>“ aus, wenn der letzte abgeschlossene Lauf rot ist
  gh run list -R sruf79/halo-spaces -b $PRUEF -L 1 --json databaseId,headSha,status,conclusion \
    --jq '.[0] | select(.status == "completed" and .conclusion == "failure") | "\(.databaseId) \(.headSha[:7])"' 2>/dev/null
}

# Tag-Release (Probe 3.–9.12.2026, Kopf der Datei): ein Versuch = Vorprüfung ohne Claude, bei Erfolg eine Tag-Release-Runde
tagrel_info() { TR_INFO+="${TR_INFO:+
}- $(date +%H:%M) $*"; log "Tag-Release: $*" }
tagrel_versuch() {
  local v d z erg=$DIR/$TAG-tag-release.erg md=$DIR/$TAG-tag-release.md
  TR_VERSUCHE=$((TR_VERSUCHE + 1)) TR_RC=0
  v=$(zsh $REPO/tests/release-unter-tage.sh --tag --vorab 2>&1 | tail -1)
  d=$(tagrel_deuten "$v")
  case $d in
    (warten*)
      TR_STAND=warten TR_BIS=$(( $(date +%s) + KONF[TAGREL_ABSTAND] * 60 ))
      tagrel_info "Vorprüfung $TR_VERSUCHE: ${d#warten } – nächster Versuch $(date -r $TR_BIS +%H:%M) (neue Versuche bis $KONF[TAGREL_LETZTER_VERSUCH])"
      return 0 ;;
    (ende*) TR_STAND=fertig; tagrel_info "Vorprüfung $TR_VERSUCHE: kein Tag-Release – ${d#ende }"; return 0 ;;
  esac
  tagrel_info "Vorprüfung $TR_VERSUCHE: ${v[1,200]} – Tag-Release-Runde"
  TR_STAND=fertig
  rm -f $erg
  (( ${ABSCHNITTE[(Ie)$md]} )) || ABSCHNITTE+=($md)
  # Modell immer opus (docs/alltagsmodus.md „Modelle je Stelle und Sitzung“: Releases im Nachtlauf und Abnahme nach dem
  # Release „Opus, nie darunter“), nicht E[M_KOMPLEX] der letzten Entscheidung: das wäre im Sparmodus haiku und beim
  # Warten (Sollkurve, 5-Stunden-Fenster) „-“; ob das Kontingent ein Tag-Release erlaubt, prüft schon die Vorprüfung
  MODELLE_GENUTZT+=("Tag-Release-Runde $TR_VERSUCHE: opus")
  runde opus "$(kopf)

JETZT: Tag-Release-Runde (Abschnitt „Tag-Release“ des Auftrags). Keinen Eintrag der Liste bearbeiten. Vorprüfung (Skript, $(date +%H:%M)): $v
Das Skript tests/release-unter-tage.sh --tag muss vor 15:00 aufgerufen werden. Ergebnisdatei Tag-Release: $erg. Berichtsabschnitt: $md." \
    $DIR/$TAG-tag-release-$TR_VERSUCHE.txt
  TR_RC=$?
  z=$(head -1 $erg 2>/dev/null)
  case $z in
    (belegt*)
      TR_STAND=warten TR_BIS=$(( $(date +%s) + KONF[TAGREL_ABSTAND] * 60 ))
      tagrel_info "Runde: $z – nächster Versuch $(date -r $TR_BIS +%H:%M)" ;;
    (release\ *)
      tagrel_info "Runde: $z"
      push "Tagesroutine $TAG: Tag-Release ${${z#release }%% *} veröffentlicht – Bericht ~/halo-berichte/$TAG-tagesroutine.md" tagesroutine ;;
    ('') tagrel_info "Runde ohne Ergebnisdatei (Exitcode $TR_RC) – kein Tag-Release" ;;
    (*) tagrel_info "Runde: $z" ;;
  esac
  return 0
}
# Mac-Lauf vorab (RAS5Y, Maintainer 14.12.2026 „ja zu RAS5Y“): Das Tag-Release (13:00) verlangt einen Push-Lauf auf main samt grünem
# Mac-Job zum Stand (release-unter-tage.sh --tag, unverändert); ist Linux im Push-Lauf rot oder der Mac-Job übersprungen, stößt
# niemand ihn vormittags neu an. Ab MACVORAB_BEGINN (11:00) bis MACVORAB_LETZTER startet die Routine ohne Claude genau diesen
# Push-Lauf neu (gh run rerun --failed: Ereignis „push“ und Erstellzeit bleiben, die Prüfung im Release-Skript greift also
# unverändert; kein workflow_dispatch, der würde sie nicht erfüllen), wenn seit dem letzten Release mindestens
# MACVORAB_MIN_COMMITS Produkt-Commits vorliegen und zum Stand von origin/main noch kein grüner Mac-Lauf existiert.
# Höchstens zwei Starts je Tag, jeder Stand nur einmal; Mac frei (belegt_tag) setzt die Schleife voraus.
# macvorab_faellig <jetzt Unix-Sek.> <datum> <bisherige Starts heute> → „jetzt“ | „spaeter“ | „nein <Grund>“
macvorab_faellig() {
  local b l
  [[ $KONF[MACVORAB] == an ]] || { print -r -- "nein Schalter MACVORAB aus"; return 0 }
  (( $3 >= 2 )) && { print -r -- "nein heute schon $3 Starts"; return 0 }
  b=$(date -j -f '%F %H:%M:%S' "$2 $KONF[MACVORAB_BEGINN]:00" +%s) l=$(date -j -f '%F %H:%M:%S' "$2 $KONF[MACVORAB_LETZTER]:00" +%s)
  (( $1 < b )) && { print -r -- spaeter; return 0 }
  (( $1 > l )) && { print -r -- "nein nach $KONF[MACVORAB_LETZTER]"; return 0 }
  print jetzt
}
# macvorab_entscheiden <Produkt-Commits seit dem Release> <Zustand des Push-Laufs zum Stand> → „anstossen“ | „nein <Grund>“
# Zustand: kein_lauf | laeuft | mac_gruen | ohne_mac (Lauf grün, Mac-Job nicht gelaufen) | rot (Lauf oder Mac-Job rot/übersprungen/abgebrochen)
macvorab_entscheiden() {
  (( $1 >= KONF[MACVORAB_MIN_COMMITS] )) || { print -r -- "nein nur $1 Produkt-Commits seit dem Release (mindestens $KONF[MACVORAB_MIN_COMMITS])"; return 0 }
  case $2 in
    (mac_gruen) print -r -- "nein zum Stand liegt schon ein grüner Mac-Lauf" ;;
    (laeuft)    print -r -- "nein der Push-Lauf zum Stand läuft noch" ;;
    (kein_lauf) print -r -- "nein kein Push-Lauf zum Stand (nichts neu zu starten, die Release-Bedingung bleibt unverändert)" ;;
    (ohne_mac)  print -r -- "nein der Push-Lauf ist grün, aber ohne Mac-Job (ein neuer Start ergäbe dasselbe)" ;;
    (rot)       print anstossen ;;
    (*)         print -r -- "nein Zustand unbekannt ($2)" ;;
  esac
}
# macvorab_zustand <sha> → „<Zustand> <Lauf-ID>“ (Zustände wie oben; Abfrage wie in release-unter-tage.sh --tag)
macvorab_zustand() {
  local z m
  z=$(gh run list -R sruf79/halo-spaces -w test.yml -b main -c $1 -e push -L 1 --json databaseId,status,conclusion \
        --jq '.[0] | select(. != null) | "\(.databaseId) \(.status) \(.conclusion)"' 2>/dev/null) || z=
  z=(${=z})
  [[ -n $z[1] ]] || { print "kein_lauf -"; return 0 }
  [[ $z[2] == completed ]] || { print "laeuft $z[1]"; return 0 }
  m=$(gh run view $z[1] -R sruf79/halo-spaces --json jobs --jq '[.jobs[] | select(.name == "mac") | .conclusion] | first // "-"' 2>/dev/null) || m=-
  if [[ $z[3] == success && $m == success ]]; then print "mac_gruen $z[1]"
  elif [[ $z[3] == success ]]; then print "ohne_mac $z[1]"
  else print "rot $z[1]"; fi
}
MV_STARTS=()   # Stände (Kurz-SHA), für die heute schon ein Neustart lief
MV_GESPERRT=   # 1: ein Neustart brachte keinen Mac-Job, heute kein weiterer Start
MV_OFFEN=()    # „<Lauf>:<Kurz-SHA>“: neu gestartete Läufe, deren Mac-Job beim Beleg noch nicht entschieden war
# Beleg nach dem Neustart (RAS5Y-Nachbesserung, director): die Jobs des neuen Versuchs ins Protokoll; ist der Job „mac“ nicht
# gestartet (fehlt oder übersprungen), Meldung an neon und eine Zeile für den Morgenbrief, heute kein weiterer Start.
# macvorab_mac_gestartet: Zeilen „<Name><TAB><Status><TAB><Ergebnis>“ auf stdin → 0, wenn „mac“ vorhanden und nicht „skipped“
macvorab_mac_gestartet() { awk -F'\t' '$1 == "mac" && $3 != "skipped" { ok = 1 } END { exit !ok }' }
macvorab_jobs() {   # <Lauf-ID> → Zeilen „<Name><TAB><Status><TAB><Ergebnis>“ des neuesten Versuchs
  gh run view $1 -R sruf79/halo-spaces --json jobs --jq '.jobs[] | [.name, .status, (.conclusion // "")] | @tsv' 2>/dev/null
}
macvorab_melden() {   # <Lauf-ID> <Kurz-SHA> <Grund>
  local t="Mac-Lauf vorab: Push-Lauf $1 zu $2 neu gestartet, aber der Job „mac“ ist im neuen Versuch nicht gestartet ($3); heute kein weiterer Start"
  MV_GESPERRT=1
  print -r -- "$(date '+%F %H:%M:%S') kein-mac $1 $2 $3" >> $DIR/mac-vorab.log   # Morgenbrief liest diese Datei
  tagrel_info "$t"
  an_neon "$t" tagesroutine >>$LOG 2>&1 || log "Mac-Lauf vorab: Meldung an neon nicht zugestellt"
}
macvorab_beleg() {   # <Lauf-ID> <Kurz-SHA>: wartet höchstens 60 s, bis die Jobs des neuen Versuchs sichtbar sind
  local j i
  for i in 1 2 3 4 5 6; do
    j=$(macvorab_jobs $1)
    [[ -n $j ]] && print -r -- "$j" | grep -q '^mac	' && break
    sleep ${MV_WARTEN:-10}
  done
  log "Mac-Lauf vorab: Jobs von Lauf $1: ${${j//$'\t'/ }//$'\n'/; }"
  if [[ -z $j ]] || ! print -r -- "$j" | macvorab_mac_gestartet; then macvorab_melden $1 $2 $(print -r -- "$j" | grep -q "^mac" && print übersprungen || print fehlt)
  else MV_OFFEN+=("$1:$2"); fi   # gestartet oder wartet: später prüfen, ob der Lauf den Mac-Job ausführt
}
macvorab_nachpruefen() {   # offene Läufe: ist der Lauf fertig und der Mac-Job übersprungen oder fehlt, melden
  local e id sha j neu=()
  for e in $MV_OFFEN; do
    id=${e%%:*} sha=${e#*:}
    j=$(macvorab_jobs $id)
    if print -r -- "$j" | grep -q '	\(queued\|in_progress\|waiting\|pending\)	'; then neu+=($e); continue; fi
    print -r -- "$j" | macvorab_mac_gestartet || macvorab_melden $id $sha "Lauf beendet ohne Mac-Job"
  done
  MV_OFFEN=($neu)
}
macvorab_schritt() {
  local f=$(macvorab_faellig $(date +%s) $TAG ${#MV_STARTS}) sha n zs id e
  (( $#MV_OFFEN )) && macvorab_nachpruefen
  [[ -z $MV_GESPERRT && $f == jetzt ]] || return 0
  git -C $REPO fetch -q origin 2>/dev/null || { log "Mac-Lauf vorab: git fetch gescheitert"; return 0 }
  sha=$(git -C $REPO rev-parse origin/main) || return 0
  (( ${MV_STARTS[(Ie)${sha[1,7]}]} )) && return 0
  n=$(git -C $REPO rev-list --count --no-merges $(git -C $REPO tag -l 'v[0-9]*' --sort=-v:refname | head -1)..origin/main -- extension chrome 2>/dev/null) || n=0
  zs=($(macvorab_zustand $sha)); id=$zs[2]
  e=$(macvorab_entscheiden ${n:-0} $zs[1])
  if [[ $e == anstossen ]]; then
    MV_STARTS+=(${sha[1,7]})
    if gh run rerun $id -R sruf79/halo-spaces --failed >/dev/null 2>&1; then
      tagrel_info "Mac-Lauf vorab: Push-Lauf $id zu ${sha[1,7]} neu gestartet ($n Produkt-Commits seit dem Release, Zustand $zs[1])"
      macvorab_beleg $id ${sha[1,7]}
    else
      tagrel_info "Mac-Lauf vorab: Neustart von Push-Lauf $id zu ${sha[1,7]} gescheitert (gh run rerun)"
    fi
  elif [[ $zs[1] != laeuft ]]; then
    MV_STARTS+=(${sha[1,7]}); log "Mac-Lauf vorab: kein Start für ${sha[1,7]}: ${e#nein }"   # je Stand nur einmal prüfen und melden
  fi
  return 0
}
# tagrel_schritt [nach_ende] – 0 nichts zu tun (normale Arbeit), 1 gewartet oder versucht, 2 heute nichts mehr, 9 Limit.
# Im Lauf wartet nur ein belegter Versuch (ohne Claude, Punkt 3); vor 13:00 geht die normale Arbeit weiter, nach dem
# Ende des Laufs (nach_ende) wartet das Skript auch auf 13:00
tagrel_schritt() {
  local f=$(tagrel_faellig $(date +%s) $TAG "$TR_STAND" $TR_BIS) bis
  case $f in
    (jetzt) tagrel_versuch; (( TR_RC == 9 )) && return 9; return 1 ;;
    (warten\ *|spaeter\ *)
      [[ $f == spaeter* && -z $1 ]] && return 0
      bis=${f#* }
      log "Tag-Release: warte ohne Claude bis $(date -r $bis +%H:%M)${1:+ (Lauf zu Ende: $ENDGRUND)}"
      while (( $(date +%s) < bis )); do sleep 60; done
      return 1 ;;
    (nein\ nach*)
      [[ $TR_STAND != fertig ]] && { TR_STAND=fertig; tagrel_info "fällt heute aus: ${f#nein } (Vorprüfungen bis dahin: $TR_VERSUCHE)" }
      return 2 ;;
    (*) return 2 ;;
  esac
}

# offene Zeilen des aktuellen Plans: ohne Kommentare, Leerzeilen und heute schon Bearbeitetes
# Design-Ausnahme nach entscheiden (E[DESIGN_AUSNAHME]=ja nur im Sparmodus an einem freigegebenen Datum): offener
# Design-Eintrag im Plan, oder noch kein Plan und heute noch keine Ausnahme-Plan-Runde → Entscheidung „neu“ mit D_KOMPLEX,
# NUR_DESIGN=1 (nur Einträge „design“); sonst bleibt alles beim Sparmodus
NUR_DESIGN= DA_GEPLANT=
design_ausnahme_pruefen() {
  NUR_DESIGN=
  if [[ $E[DESIGN_AUSNAHME] != ja ]]; then log "Design-Ausnahme: nein"; return 0; fi
  if [[ -n $GEPLANT ]]; then
    [[ -n $(offene_planzeilen | design_zuerst 1 | head -1) ]] || { log "Design-Ausnahme: ja – kein offener Eintrag „design“ im Plan, weiter Sparmodus"; return 0 }
  elif [[ -n $DA_GEPLANT ]]; then
    log "Design-Ausnahme: ja – Plan-Runde der Ausnahme heute schon gelaufen, weiter Sparmodus"; return 0
  fi
  NUR_DESIGN=1 E[ENTSCHEIDUNG]=neu E[M_KOMPLEX]=$E[D_KOMPLEX] E[M_ROUTINE]=$E[D_KOMPLEX]
  log "Design-Ausnahme: ja – Einträge „design“ mit $E[D_KOMPLEX], übrige Einträge Sparmodus"
}
offene_planzeilen() {
  grep -v -e '^#' -e '^[[:space:]]*$' $PLAN 2>/dev/null \
    | grep -vFf <(cut -f1 $DIR/$TAG-tagesroutine-erledigt.txt 2>/dev/null; print -- '@@')
}


# Nach einer Sparmodus-Runde: hat tests/spar-ursache-wache.zsh die Ursachensuche abgebrochen (Marke da), Ergebnisdatei
# „nichts_passend …“ samt Eintrag schreiben, Notiz am Eintrag (spar-aufwand.zsh hochstufen: Aufwand + 2, nie wieder
# automatisch) und Ungespeichertes der Runde in der Arbeitskopie mit git stash sichern. Rückgabe 1 ohne Marke.
spar_ursache_abbruch() {   # <Marke> <Ergebnisdatei> <Minuten>
  [[ -s $1 ]] || return 1
  local z=$(head -1 $1) e id sa=${HALO_SPAR_AUFWAND:-$HIER/spar-aufwand.zsh}
  [[ -r $sa ]] || sa=$REPO/tests/spar-aufwand.zsh
  e=${${z#* }#eintrag }; id=${e%%[[:space:]]*}
  print -rl -- "nichts_passend Ursachensuche nach $3 Min. ohne Befund, Abbruch durch das Skript" "eintrag $e" > $2
  log "Sparmodus: Ursachensuche nach $3 Min. ohne Befund abgebrochen (${e:-ohne Eintrag})"
  if [[ $id == PVTI_* ]]; then
    zsh $sa hochstufen $id "Ursachensuche nach $3 Min. ohne Befund, Abbruch durch das Skript" >>$LOG 2>&1 \
      || log "Sparmodus: Notiz am Eintrag $id gescheitert (spar-aufwand.zsh hochstufen)"
  fi
  if [[ -n ${WT:-} && -n $(git -C $WT status --porcelain --untracked-files=no 2>/dev/null) ]]; then
    git -C $WT stash push -q -m "Tagesroutine: Abbruch Ursachensuche ${id:-?}" 2>>$LOG && log "Sparmodus: Ungespeichertes der Runde mit git stash gesichert"
  fi
  return 0
}
# Ursachensuche vorzeitig beendet? (Ergänzung b, director 14.12.2026: PcBik kam 14.12. 10:07 nach rund 5 Min. mit „Zeit der
# Ursachensuche aufgebraucht“ zurück. Ursache: nicht das Skript – SPAR_URSACHE_MIN ist 20 in Skript und tagesroutine.conf,
# die Wache endete, weil die Runde eine Vermutung als „befund“ schrieb –, sondern die Runde selbst; sie kannte ihre Restzeit
# nicht.) Gibt „vorzeitig <n>“ aus, wenn die Wache nicht abgebrochen hat (keine Marke), die Uhr lief (<Suchdatei>.beginn),
# weniger als <Minuten> vergangen sind und eine der Dateien die Zeit als Grund nennt; sonst nichts.
ursache_vorzeitig() {   # <Suchdatei> <Marke> <Ende Unix-Sek.> <Minuten> <Datei …>
  local b n
  [[ -s $2 ]] && return 0
  b=$(head -1 $1.beginn 2>/dev/null); [[ $b == <-> ]] || return 0
  n=$(( ($3 - b) / 60 )); (( n < $4 )) || return 0
  grep -qsiE 'Zeit (der Ursachensuche )?(war |ist )?(aufgebraucht|abgelaufen|vorbei|um([^a-zäöüß]|$))|Zeitgrenze (erreicht|aufgebraucht)' "${@[5,-1]}" \
    && print -r -- "vorzeitig $n"
  return 0
}

# Kandidatenliste der Sparmodus-Runde nachzählen (Ergänzung a, director 14.12.2026; Regel docs/alltagsmodus.md „Sparmodus“:
# „nichts_passend“ nur nach Prüfung jedes einzelnen Kandidaten). Die Runde nennt jeden Kandidaten mit „kandidat <Kennung>
# <Grund>“ (Kennung ganz oder die letzten 5 Zeichen, Grund nicht leer) in Ergebnisdatei bzw. Berichtsabschnitt. Ausgabe
# „ok <n>“ oder „fehler <genannt> von <n>; fehlt: <Kurzkennungen>“; Rückgabe 1 bei Fehler.
kandidaten_pruefen() {   # <Kandidatendatei (id<TAB>Hinweis<TAB>Titel)> <Datei …>
  setopt localoptions extendedglob
  local -a ids gen fehlt; local id k z ok n=0
  ids=(${(f)"$(cut -f1 $1 2>/dev/null | grep .)"})
  for z in ${(f)"$(cat "${@[2,-1]}" 2>/dev/null)"}; do
    [[ $z == (#b)[-*[:space:]]#kandidat[:[:space:]]##([^[:space:]:]##)[:[:space:]]##(*[^[:space:]]*) ]] && gen+=($match[1])
  done
  for id in $ids; do
    ok=
    for k in $gen; do
      [[ $id == $k ]] && { ok=1; break }
      (( ${#k} >= 5 )) && [[ ${id[-${#k},-1]} == $k ]] && { ok=1; break }
    done
    [[ -n $ok ]] && n=$((n + 1)) || fehlt+=(${id[-5,-1]})
  done
  (( n == $#ids )) && { print -r -- "ok $n"; return 0 }
  print -r -- "fehler $n von $#ids; fehlt: ${(j:, :)fehlt}"; return 1
}

# Täglicher Board-Durchgang mit Sonnet (Maintainer 8.12.2026, ENTSCHEIDUNGEN.md; Ergänzung director 8.12.2026: bevorzugt im
# Sparmodus in einer Lücke, in der der Mac sonst nichts zu tun hat; ist bis BOARD_DURCHGANG_AB (20:00) keine gekommen,
# trotzdem, damit er nie ausfällt). Ob er heute fällig ist, entscheidet tests/board-durchgang.zsh („faellig“, ohne Claude);
# er zählt nicht zu den Sparmodus-Einträgen und nicht zu den Runden. Schalter BOARD_DURCHGANG (an|aus). Nie im Trockenlauf.
BD_SKRIPT=$HIER/board-durchgang.zsh
[[ -r $BD_SKRIPT ]] || BD_SKRIPT=$REPO/tests/board-durchgang.zsh
board_durchgang() {   # <luecke|spaet|ende>
  [[ -z $TROCKEN && $KONF[BOARD_DURCHGANG] == an && -r $BD_SKRIPT ]] || return 0
  local f
  f=$(HALO_BD_SPAETESTENS=$KONF[BOARD_DURCHGANG_AB] zsh $BD_SKRIPT faellig $1 2>>$LOG) || return 0
  log "Board-Durchgang: $f, Lauf mit Sonnet (höchstens 20 Min.)"
  f=$(LOG=$LOG zsh $BD_SKRIPT lauf $REPO 2>>$LOG | tail -1)
  log "Board-Durchgang: ${f:-keine Ausgabe}"
  return 0
}

# Sparmodus-Arbeit an einer Wartestelle (Kopf der Datei): Zeile für den Wecker, dann ggf. tests/sparmodus-arbeit.zsh
SA_MD=
spar_arbeit() {   # <bis Unix-Sek.> <Grund>
  local sa=$HIER/sparmodus-arbeit.zsh
  [[ -r $sa ]] || sa=$REPO/tests/sparmodus-arbeit.zsh
  log "Wartezeit ohne Claude bis $(date -r $1 +%H:%M) ($2)"
  # Lücke für den Board-Durchgang: Wartestelle, an der der Mac nicht belegt ist und das 5-Stunden-Fenster nicht bremst
  [[ $2 == (nichts_passend|spar_warten|abgearbeitet|leerer_plan|ausgelassen) ]] && board_durchgang luecke
  [[ $KONF[SPAR_ARBEIT] == (an|trocken) ]] || return 0
  SA_MD=$DIR/$TAG-sparmodus-arbeit.md
  # Grund „belegt“ (Belegt-Warteschleife): nur die Arbeiten ohne Mac mini (Fable-Bericht 9.12.2026 Abschnitt 9 Punkt 2)
  SPAR_ARBEIT=$KONF[SPAR_ARBEIT] SPAR_ARBEIT_MAC_STARTS_TAG=$KONF[SPAR_ARBEIT_MAC_STARTS_TAG] SPAR_ARBEIT_NUR_LINUX=$([[ $2 == belegt ]] && print 1) \
    LOG=$LOG zsh $sa $1 $2 $REPO >/dev/null 2>>$LOG || log "Sparmodus-Arbeit: Exitcode $?"
  return 0
}

# belegt() plus die Routinen mit Sperrdatei (Nachtlauf, Wochen- und Doku-Prüfung, Rundgang): am Wochenende
# laufen Doku-Prüfung (Sa 08:00) bzw. Wochenprüfung (So 08:00) evtl. noch, wenn die Tagesroutine um 09:00 beginnt
# (Doku-Prüfung 7.11.2026 bis 09:57); der Rundgang (Sa 10:00, derzeit pausiert) wartet bis 14:00. Sie sehen
# unsere Claude-Runden nicht als belegt (aktive_sitzung() übergeht eigene Läufe), daher warten wir.
# Ungespeichertes in ~/halo-spaces hält die Tagesroutine nicht mehr auf (BELEGT_OHNE_REPO, Umbau P2 K3, Satz P2 des
# Maintainers 25.11.2026): sie arbeitet seit 18.11.2026 in ~/halo-tagesroutine. Seit 10.12.2026 hält auch eine andere
# Sitzung, die nur im Repo arbeitet, sie nicht mehr auf (Maintainer 9.12.2026, ENTSCHEIDUNGEN.md; mac_belegt in
# lauf-hilfen.zsh); CI, Testläufe, Thunderbird, Ports, Windows-VM und Release zählen weiter. Vor jedem eigenen Testlauf
# prüft die Runde dasselbe mit tests/mac-frei.zsh (tagesroutine-auftrag.md Regel 1).
belegt_tag() {
  mac_belegt $DIR
}

# Sparmodus-Runde (bis 14.12.2026 inline in der Hauptschleife). Ohne Argument: normale Runde in $WT auf $PRUEF. Mit
# <Belegt-Grund>: Runde „ohne Mac“ (Stufe 2, unten) in $OM_WT auf $OM_ZWEIG, ohne lokalen Testlauf. Vor der Runde bildet
# das Skript die verbindliche Kandidatenliste (spar-aufwand.zsh kandidaten), danach zählt es bei „nichts_passend“ nach
# (kandidaten_pruefen; Ergänzung a). Setzt ERGW (erledigt|zurück|entscheidung|nichts_passend|fehler|fehlstart), ERGZ, EZ, EID,
# SR_RC, SR_FEHLER_FOLGE (Fehler hintereinander), SR_FEHLSTART_FOLGE (Fehlstarts hintereinander) und SR_FEHLT (fehlende
# Kennungen für die nächste Runde).
SR_RC=0 SR_FEHLER_FOLGE=0 SR_FEHLSTART_FOLGE=0 SR_FEHLT=
# Fehlstart-Bremse (15.12.2026, 194 Fehlstarts der Runde ohne Mac in 28 Min.): nach FEHLSTART_MAX (3) Fehlstarten hintereinander
# (Runde mit Exitcode ≠ 0 ohne Ergebnisdatei) keine neue Sparmodus-Runde (normal und ohne Mac) bis zur nächsten vollen Stunde:
# Pause „tagesroutine“ in pausen.txt (pause_setzen), Meldung an neon, Zeile im Protokoll. Rückgabe 0 = gebremst (FS_BIS), 1 = weiter
FEHLSTART_MAX=3 FS_BIS=0
fehlstart_bremse() {   # <Art der Runde>
  (( SR_FEHLSTART_FOLGE >= FEHLSTART_MAX )) || return 1
  local j=$(date +%s) iso t
  FS_BIS=$(( j - j % 3600 + 3600 ))
  iso=$(date -r $FS_BIS +%Y-%m-%dT%H:%M%z); iso=${iso[1,-3]}:${iso[-2,-1]}
  t="AUFTRAG [opus]: Tagesroutine $TAG: $SR_FEHLSTART_FOLGE Fehlstarts der $1 hintereinander (zuletzt Exitcode $SR_RC, keine Ergebnisdatei) – keine neue Sparmodus-Runde bis $(date -r $FS_BIS +%H:%M) (Pause in pausen.txt). Ursache im Protokoll $LOG belegen (Rot bleibt rot)."
  log "Fehlstart-Bremse: $SR_FEHLSTART_FOLGE Fehlstarts der $1 hintereinander – Pause bis $(date -r $FS_BIS +%H:%M), Meldung an neon"
  pause_setzen tagesroutine $iso "$SR_FEHLSTART_FOLGE Fehlstarts der $1 hintereinander (Fehlstart-Bremse)" 2>>$LOG || log "Fehlstart-Bremse: Pause nicht gesetzt"
  an_neon "$t" tagesroutine >>$LOG 2>&1 || log "Fehlstart-Bremse: Meldung an neon nicht zugestellt"
  SR_FEHLSTART_FOLGE=0
  return 0
}
# Kosten einer Sparmodus-Runde (Termin 10.12. Punkt 6, Maintainer 11.12.2026 „ja“ über director): jede Runde zählt ihre eigenen
# Token (Sitzungs-ID der Runde samt Unteragenten), tests/token-bilanz.py rechnet sie in Wochenpunkte um. Deutung des directors
# 15.12.: Umrechnung über Punkte des Tages ÷ Token des Tages (token-bilanz.py --tag), 5-Stunden-Wert nicht verwendet. Schätzung
# wie im Leitstand (keine Messung je Sitzung). Nicht messbar → Anstieg der Woche vor/nach wie bisher (ganze Prozent).
#   spar_kosten <Tag> <Sitzungs-ID> <Woche vor> <Woche nach>  → „<Kosten> <Quelle>“, Quelle schaetzung-token|woche
spar_kosten() {
  local tb=${HALO_TOKEN_BILANZ:-$HIER/token-bilanz.py} r
  [[ -r $tb ]] || tb=$REPO/tests/token-bilanz.py
  if [[ -n $2 ]] && r=$(HOME=${HALO_TB_HOME:-$HOME} python3 $tb --tag $1 --runde $2 2>/dev/null) && [[ ${r%% *} == [0-9]##.[0-9]## ]]; then
    print -r -- "${r%% *} schaetzung-token"; return 0
  fi
  if [[ -n $3 && -n $4 ]] && (( $4 >= $3 )); then print -r -- "$(printf '%.1f' $(( $4 - $3 ))) woche"; else print -r -- "- woche"; fi
}
spar_runde() {   # [<Belegt-Grund> → ohne Mac]
  local om=$1 sa kd kz kp art="Sparmodus-Runde" jetzt_text NL=$'\n'
  local WT=$WT PRUEF=$PRUEF   # ohne Mac: runde(), kopf() und spar_ursache_abbruch arbeiten in der eigenen Arbeitskopie
  [[ -n $om ]] && { WT=$OM_WT PRUEF=$OM_ZWEIG art="Sparmodus-Runde ohne Mac" }
  # Modell: E[SPAR_MODELL] gibt es nur im Sparmodus; die Runde ohne Mac läuft auch bei „neu“ (om_faellig), dann das
  # Sparmodus-Modell aus der Konfiguration (15.12.2026: leeres Modell → 194 Fehlstarts in 28 Min.)
  local modell=${E[SPAR_MODELL]:-${KONF[SPAR_MODELL]:-sonnet}}
  N=$((N + 1)) ERG=$DIR/$TAG-tagesroutine-$N.erg
  rm -f $ERG   # nach einem Neustart am selben Tag beginnt N wieder bei 1: eine alte Ergebnisdatei ist kein Ergebnis dieser Runde
  if [[ -n $E[SPAR_RATE] ]]; then SZ=$(spar_zeile); else SZ="kein Sparmodus ($E[STUFE], Abstand $E[ABSTAND] Punkte)"; fi
  VOR=$K_WOCHE T0=$(date +%s)
  ABSCHNITTE+=($DIR/$TAG-tagesroutine-$N.md)
  MODELLE_GENUTZT+=("$art $N: $modell")
  log "$SZ – ${art#Sparmodus-}${om:+ (Mac mini belegt: $om)} mit $modell"
  # verbindliche Kandidatenliste (Ergänzungen a und c, director 14.12.2026)
  sa=${HALO_SPAR_AUFWAND:-$HIER/spar-aufwand.zsh}; [[ -r $sa ]] || sa=$REPO/tests/spar-aufwand.zsh
  kd=$DIR/$TAG-tagesroutine-$N.kandidaten
  if zsh $sa kandidaten $DIR/$TAG-tagesroutine-erledigt.txt > $kd 2>>$LOG; then
    kz="Kandidatenliste (Skript, verbindlich, $(grep -c . $kd) Einträge; Spalten Kennung, Hinweis, Titel): $kd – bei „nichts_passend“ für JEDEN Kandidaten eine Zeile „kandidat <Kennung> <Grund>“ in die Ergebnisdatei, das Skript zählt nach."
  else
    kd= kz="Kandidatenliste: Board nicht lesbar (Skript) – Liste selbst bilden (Auftrag) und jeden Kandidaten mit „kandidat <Kennung> <Grund>“ nennen."
    log "Sparmodus: Kandidatenliste nicht lesbar (spar-aufwand.zsh kandidaten) – Runde ohne Nachzählen"
  fi
  [[ -n $SR_FEHLT ]] && kz+=" Die vorige Runde nannte nicht jeden Kandidaten ($SR_FEHLT) – diese zuerst prüfen."
  # feste Grenze der Ursachensuche (director 8.12.2026, im Code): Wache neben der Runde, Abbruch durch das Skript
  US=$DIR/$TAG-tagesroutine-$N.suche UB=$DIR/$TAG-tagesroutine-$N.befund UM=$DIR/$TAG-tagesroutine-$N.ursache-abbruch
  rm -f $US $US.beginn $UB $UM; RUNDE_SID=$(uuidgen | tr A-Z a-z)
  UW=$HIER/spar-ursache-wache.zsh; [[ -r $UW ]] || UW=$REPO/tests/spar-ursache-wache.zsh
  zsh $UW $US $UB $RUNDE_SID $UM $KONF[SPAR_URSACHE_MIN] 2>>$LOG &
  UWACHE=$!
  if [[ -n $om ]]; then
    jetzt_text="JETZT: Sparmodus-Runde ohne Mac (Abschnitt „Sparmodus-Runde ohne Mac“ des Auftrags; Stufe 2). Mac mini belegt: $om. Modell dieser Runde: $modell. $SZ.
Arbeitsordner dieser Runde: $WT (Zweig $PRUEF), nicht der Arbeitsordner der Tagesroutine. Kein lokaler Testlauf (kein halo_test.py, kein Thunderbird, nicht auf mac-frei.zsh warten); prüfen nur mit Prüfungen ohne Thunderbird (tests/logik, *_test.zsh) und statisch, den Rest prüft die Linux-CI des Zweigs; Übernahme nach $OM_ZWEIG → Tageszweig macht das Skript erst bei freiem Mac und ohne laufendes Release."
  else
    jetzt_text="JETZT: Sparmodus-Runde (Abschnitt „Sparmodus“ des Auftrags). Modell dieser Runde: $modell (Sparmodus-Modell; Kandidaten: Vorrang-Liste des directors, dann Aufwandsauswahl; jeden prüfen, ob er erledigt werden kann, auch Reste großer Einträge). $SZ.$(om_offen_zeile)"
  fi
  runde "$modell" "$(kopf)

$jetzt_text
Heute schon bearbeitet (nicht noch einmal nehmen): $(cut -f1 $DIR/$TAG-tagesroutine-erledigt.txt 2>/dev/null | tr '\n' ' ').
$kz
Ergebnisdatei: $ERG (Zeile 1 Ergebnis, Zeile 2 „eintrag <Item-ID> <Titel>“, siehe Auftrag). Berichtsabschnitt: $DIR/$TAG-tagesroutine-$N.md.
Ursachensuche (Grenze $KONF[SPAR_URSACHE_MIN] Min., das Skript bricht ab): sobald du einen Eintrag gewählt hast, sofort „eintrag <Item-ID> <Titel>“ nach $US schreiben; sobald die Ursache belegt ist, „befund <ein Satz>“ nach $UB (eine Vermutung ist kein Befund). Du hast die vollen $KONF[SPAR_URSACHE_MIN] Min. ab dem Schreiben von $US; nie vorher wegen der Zeit aufgeben, Restzeit: zsh tests/spar-ursache-wache.zsh --rest $US $KONF[SPAR_URSACHE_MIN]." \
    $DIR/$TAG-tagesroutine-$N.txt
  rc=$?
  local rsid=$RUNDE_SID kq
  kill $UWACHE 2>/dev/null; RUNDE_SID= UWACHE=
  spar_ursache_abbruch $UM $ERG $KONF[SPAR_URSACHE_MIN] && rc=0
  UV=$(ursache_vorzeitig $US $UM $(date +%s) $KONF[SPAR_URSACHE_MIN] $ERG $DIR/$TAG-tagesroutine-$N.md $DIR/$TAG-tagesroutine-$N.txt)
  [[ -n $UV ]] && log "Sparmodus: Runde nennt die Zeit der Ursachensuche als Grund, aber nach ${UV#vorzeitig } von $KONF[SPAR_URSACHE_MIN] Min. – Grenze nicht erreicht (Auftrag: bis $KONF[SPAR_URSACHE_MIN] Min. suchen)"
  DAUER=$(( ($(date +%s) - T0 + 59) / 60 ))
  kontingent_lesen || K_WOCHE=
  NACH=$K_WOCHE
  kq=(${=$(spar_kosten $TAG "$rsid" "$VOR" "$NACH")}); KOSTEN=$kq[1] KOSTEN_QUELLE=$kq[2]
  ERGZ=$(head -1 $ERG 2>/dev/null); ERGW=${${ERGZ%% *}:-zurück}
  EZ=$(sed -n '2s/^eintrag[[:space:]]*//p' $ERG 2>/dev/null); EID=${EZ%%[[:space:]]*}
  [[ $ERGW == (erledigt|zurück|entscheidung|nichts_passend) ]] || ERGW=zurück
  # Fehlstart: Exitcode ≠ 0 (nicht Limit) und keine Ergebnisdatei – keine Messung, zählt für die Fehlstart-Bremse
  if (( rc != 0 && rc != 9 )) && [[ ! -s $ERG ]]; then
    ERGW=fehlstart ERGZ= EZ= EID= SR_FEHLSTART_FOLGE=$((SR_FEHLSTART_FOLGE + 1))
    log "$art $N: Fehlstart (Exitcode $rc, keine Ergebnisdatei), $SR_FEHLSTART_FOLGE hintereinander"
  else
    SR_FEHLSTART_FOLGE=0
  fi
  # „nichts_passend“ nur mit jedem Kandidaten samt Grund (Ergänzung a); nicht beim Abbruch durch die Wache (Ergebnis vom Skript)
  SR_FEHLT=
  if [[ $ERGW == nichts_passend && -n $kd && ! -s $UM ]]; then
    if kp=$(kandidaten_pruefen $kd $ERG $DIR/$TAG-tagesroutine-$N.md); then log "$art $N: Kandidatenliste vollständig ($kp)"
    else ERGW=fehler SR_FEHLT=${kp#fehler }; log "$art $N: Fehler – „nichts_passend“ ohne jeden Kandidaten samt Grund ($SR_FEHLT)"; fi
  fi
  [[ $ERGW == fehler ]] && SR_FEHLER_FOLGE=$((SR_FEHLER_FOLGE + 1)) || SR_FEHLER_FOLGE=0
  [[ $ERGW == fehlstart ]] || print -r -- "$TAG	$(date +%H:%M)	${EID:--}	$modell	${VOR:--}	${NACH:--}	$KOSTEN	$DAUER	$ERGW	$KOSTEN_QUELLE" >> $SPAR_DATEI
  SPAR_MESSUNG+="${SPAR_MESSUNG:+$NL}  - ${art#Sparmodus-} $N: $ERGW${EZ:+ ($EZ)}${SR_FEHLT:+, Kandidatenliste unvollständig: $SR_FEHLT}${om:+, Mac mini belegt: $om}, Modell $modell, Woche vor ${VOR:-?} % / nach ${NACH:-?} % (Kosten $KOSTEN Punkte$([[ $KOSTEN_QUELLE == schaetzung-token ]] && print -r -- ", Schätzung nach Token-Anteil am Tag")), Dauer $DAUER Min.${UV:+; Ursachensuche vorzeitig nach ${UV#vorzeitig } von $KONF[SPAR_URSACHE_MIN] Min. mit Zeit als Grund beendet}; $SZ"
  log "$art $N: $ERGW, Woche ${VOR:-?} → ${NACH:-?} %, $DAUER Min."
  [[ -n $EID ]] && print -r -- "$EID	$ERGZ" >> $DIR/$TAG-tagesroutine-erledigt.txt
  # Sparlauf-Ergänzung (Termin 10.12.2026 Punkt 3, in tests/board-abgleich.zsh): Zeilen „vorrang <Kennung> <Befund> <Beleg>“
  # der Ergebnisdatei → erledigt/wartet nimmt die Zeile aus vorrang.txt, Befund und Beleg kommen in den Morgenbrief; Board nie
  local ba vk vb vr
  ba=${HALO_TR_BA_SKRIPT:-$HIER/board-abgleich.zsh}; [[ -r $ba ]] || ba=$REPO/tests/board-abgleich.zsh
  grep -E '^vorrang[[:space:]]' $ERG 2>/dev/null | while read -r _ vk vb vr; do
    log "$(HALO_BA_NACHT=$DIR HALO_BA_REPO=$REPO HALO_BA_HEUTE=$TAG zsh $ba spar $vk $vb "$vr" 2>&1 | tail -1)"
  done
  SR_RC=$rc
  return 0
}

# --- Stufe 2: Sparmodus-Runde „ohne Mac“ (Maintainer 14.12.2026 über den director: „ja“ auf den Vorschlag Stufe 2,
# Abschnitt 9 Punkt 2 und Abschnitt 12 Zeile 7 des Fable-Berichts ~/halo-berichte/2026-12-09-fable-tagesroutine-mac-belegt.md).
# Ist der Mac mini belegt (Testlauf, CI auf dem Mac-Runner, Release …), schläft die Tagesroutine nicht, sondern macht eine
# Sparmodus-Runde ohne lokalen Testlauf in eigener Arbeitskopie $OM_WT auf $OM_ZWEIG (vom Tageszweig); das Skript schiebt
# Fertiges auf GitHub (pruef/**: nur Linux-CI, belegt den Mac nicht). Übernahme in den Tageszweig (und damit Richtung main)
# erst, wenn der Mac frei ist und kein Release läuft (AGENTS.md „Release“: zwischen release.sh und publish.sh nichts nach
# main), danach tests/ci-noetig.sh auf die übernommenen Commits: berühren sie Thunderbird-Pfade, steht „lokale Prüfung
# offen“ für die nächste Runde bei freiem Mac (om_offen_zeile). Kostenprüfung, „Rot bleibt rot“ und die übrigen
# Bedingungen der Sparmodus-Runde bleiben unverändert. Probe der reinen Entscheidungen: om_faellig, om_lage (Logik-Test).
OM_NAECHSTER=0 OM_GRUND_ALT= OM_ROT= OM_BERICHT= OM_LIMIT=
# om_faellig <Belegt-Grund> <Entscheidung|-> <tagrel_faellig-Ausgabe> <jetzt> <frühester Versuch> → „runde“, „pruefen“
# (Entscheidung noch nicht gelesen, alles andere passt) oder „nein <Grund>“
om_faellig() {
  [[ $1 == Nachtlauf* ]] && { print -r -- "nein Nachtlauf läuft (sein Anteil geht vor)"; return }
  [[ $3 == (jetzt|warten*) ]] && { print -r -- "nein Tag-Release fällig (geht vor)"; return }
  (( $4 < $5 )) && { print -r -- "nein nächster Versuch $(date -r $5 +%H:%M)"; return }
  case $2 in
    (-) print pruefen ;;
    (spar|neu) print runde ;;
    (*) print -r -- "nein Entscheidung $2 (Kostenprüfung bzw. 5-Stunden-Fenster)" ;;
  esac
}
# om_lage <Mac-Grund|-> <Release-Grund|-> <ci-noetig: 0 nötig, 1 nicht nötig> <Linux: success|failure|…|laeuft|-> →
# „uebernehmen“, „warten <Grund>“ oder „rot <Grund>“ (Rot bleibt rot: nie übernehmen)
om_lage() {
  [[ $1 != - ]] && { print -r -- "warten Mac mini belegt: $1"; return }
  [[ $2 != - ]] && { print -r -- "warten Release läuft: $2"; return }
  [[ $3 == 1 ]] && { print uebernehmen; return }
  case $4 in
    (success) print uebernehmen ;;
    (failure|cancelled|timed_out|startup_failure|action_required) print -r -- "rot Linux-CI $4 – nicht übernommen (Rot bleibt rot)" ;;
    (*) print -r -- "warten Linux-CI noch ohne Ergebnis" ;;
  esac
}
# release_laeuft → Grund, wenn release.sh/publish.sh läuft oder eine Marke dist/release-<v>.ok jünger als 3 Stunden noch
# keinen Tag v<v> auf GitHub hat (zwischen release.sh und publish.sh); Probe HALO_OM_RELEASE (Grund bzw. „-“ = keins)
release_laeuft() {
  if [[ -n ${HALO_OM_RELEASE+x} ]]; then [[ $HALO_OM_RELEASE == - ]] && return 1; print -r -- $HALO_OM_RELEASE; return 0; fi
  pgrep -f "$BELEGT_RELEASE_MUSTER" >/dev/null && { print "Release-Skript läuft"; return 0 }
  local m v
  for m in $REPO/dist/release-*.ok(N.mh-3); do
    v=${${m:t}#release-}; v=${v%.ok}
    git -C $REPO ls-remote --exit-code -q --tags origin refs/tags/v$v >/dev/null 2>&1 \
      || { print -r -- "Testmarke $v ohne Tag v$v (zwischen Marke und Veröffentlichung)"; return 0 }
  done
  return 1
}
om_log() { [[ $1 != $OM_GRUND_ALT ]] && log "Ohne Mac: $1"; OM_GRUND_ALT=$1 }   # gleiche Zeile nicht alle 5 Minuten
om_bericht() { local NL=$'\n'; OM_BERICHT+="${OM_BERICHT:+$NL}- $(date +%H:%M) $*"; log "Ohne Mac: $*" }
# lokale Prüfung offen: eine Zeile für den JETZT-Kopf der nächsten Runde bei freiem Mac (einmal übergeben)
om_offen_zeile() {
  local f=$DIR/$TAG-ohne-mac-offen.txt
  [[ -s $f ]] || return 0
  print -r -- "
Zuerst (Stufe 2): ohne Mac übernommene Commits berühren Thunderbird-Pfade, lokale Prüfung offen: $(tr '\n' ';' < $f) – vor dem Eintrag mit Frei-Prüfung (Regel 1) die betroffenen --only-Prüfungen nachholen; rot → Regel 4 (Rot bleibt rot)."
  mv -f $f $f.uebergeben
}
# om_versuch <Belegt-Grund> – Rückgabe 0: Runde gelaufen, 1: keine Runde (auch nach der Fehlstart-Bremse), 9: Limit
om_versuch() {
  local f j=$(date +%s) ak=$AK_INFO
  f=$(om_faellig "$1" - "$(tagrel_faellig $j $TAG "$TR_STAND" $TR_BIS)" $j $OM_NAECHSTER)
  [[ $f == pruefen ]] || { om_log "keine Runde – ${f#nein }"; OM_NAECHSTER=$(( j + 900 )); return 1 }
  entscheiden; drossel_anwenden
  f=$(om_faellig "$1" "$E[ENTSCHEIDUNG]" - $j 0)
  if [[ $f != runde ]]; then
    om_log "keine Runde – ${f#nein }"
    OM_NAECHSTER=$(( j + 900 ))
    [[ -n $E[WARTEN_BIS] ]] && OM_NAECHSTER=$(python3 -I -c 'import sys,datetime as d;print(int(d.datetime.fromisoformat(sys.argv[1]).timestamp()))' $E[WARTEN_BIS] 2>/dev/null || print $OM_NAECHSTER)
    return 1
  fi
  git -C $REPO show-ref -q --verify refs/heads/$OM_ZWEIG || git -C $REPO branch -q $OM_ZWEIG $PRUEF 2>>$LOG
  if ! arbeitskopie_bereit $OM_WT $OM_ZWEIG; then
    om_bericht "Arbeitskopie nicht bereit ($AK_INFO) – keine Runde ohne Mac bis zur nächsten vollen Stunde"
    AK_INFO=$ak OM_NAECHSTER=$(( j - j % 3600 + 3600 )); return 1
  fi
  AK_INFO=$ak
  spar_runde "$1"
  (( SR_RC == 9 )) && return 9
  if [[ $ERGW == fehlstart ]] && fehlstart_bremse "Runde ohne Mac"; then
    OM_NAECHSTER=$FS_BIS; om_bericht "Runde $N: Fehlstart-Bremse, nächster Versuch $(date -r $OM_NAECHSTER +%H:%M)"; return 1
  fi
  case $ERGW in
    erledigt)
      ERLEDIGT=$((ERLEDIGT + 1))
      if git -C $OM_WT push -q origin refs/heads/$OM_ZWEIG:refs/heads/$OM_ZWEIG 2>>$LOG; then
        om_bericht "Runde $N erledigt ($EZ), $OM_ZWEIG $(git -C $OM_WT rev-parse --short HEAD) auf GitHub (Linux-CI), Übernahme bei freiem Mac"
      else om_bericht "Runde $N erledigt ($EZ), Push von $OM_ZWEIG abgelehnt (kein Force)"; fi ;;
    entscheidung) ENTSCHEIDUNG_NOETIG=$((ENTSCHEIDUNG_NOETIG + 1)); [[ -n $EID ]] && ENTSCHEIDUNG_IDS+=($EID) ;;
    nichts_passend) OM_NAECHSTER=$(( j - j % 3600 + 3600 )); om_bericht "Runde $N: nichts passend ohne Mac, nächster Versuch $(date -r $OM_NAECHSTER +%H:%M)" ;;
    fehler) (( SR_FEHLER_FOLGE >= 2 )) && { OM_NAECHSTER=$(( j - j % 3600 + 3600 )); SR_FEHLER_FOLGE=0 }
      om_bericht "Runde $N: Kandidatenliste unvollständig ($SR_FEHLT)" ;;
    fehlstart) ;;   # noch unter der Bremse: neuer Versuch, ab FEHLSTART_MAX bremst fehlstart_bremse
    *) ZURUECK=$((ZURUECK + 1)) ;;
  esac
  (( SR_RC == 9 )) && return 9
  return 0
}
# om_uebernahme: ohne Mac fertige Commits in den Tageszweig übernehmen, wenn om_lage „uebernehmen“ sagt (Mac frei, kein
# Release, Linux-CI grün oder nicht nötig); danach ci-noetig.sh auf die übernommenen Commits
om_uebernahme() {
  local n basis cn lage mg rg lx sha vor nach
  git -C $REPO show-ref -q --verify refs/heads/$OM_ZWEIG || return 0
  n=$(git -C $REPO rev-list --count --no-merges $PRUEF..$OM_ZWEIG 2>/dev/null); (( ${n:-0} > 0 )) || return 0
  sha=$(git -C $REPO rev-parse $OM_ZWEIG)
  [[ $sha == $OM_ROT ]] && return 0   # rot, schon gemeldet: bleibt, bis jemand den Zweig ändert
  basis=$(git -C $REPO merge-base $PRUEF $OM_ZWEIG)
  if zsh $WT/tests/ci-noetig.sh $basis $OM_ZWEIG 2>>$LOG; then cn=0; else cn=1; fi
  mg=$(belegt_tag) || mg=-
  rg=$(release_laeuft) || rg=-
  lx=${HALO_OM_LINUX-$(gh run list -R sruf79/halo-spaces -w test.yml -b $OM_ZWEIG -e push -L 1 --json status,conclusion,headSha \
        --jq ".[0] | select(.headSha == \"$sha\") | if .status == \"completed\" then .conclusion else \"laeuft\" end" 2>/dev/null)}
  lage=$(om_lage "$mg" "$rg" $cn "${lx:--}")
  case $lage in
    (warten*) om_log "Übernahme wartet – ${lage#warten }"; return 0 ;;
    (rot*) OM_ROT=$sha; om_bericht "$OM_ZWEIG ${sha[1,7]}: ${lage#rot } – Eintrag zurück auf Todo durch die nächste Runde (Regel 4)"; return 0 ;;
  esac
  [[ -n $(git -C $WT status --porcelain --untracked-files=no 2>/dev/null) ]] && { om_log "Übernahme wartet – Ungespeichertes in $WT"; return 0 }
  vor=$(git -C $WT rev-parse HEAD)
  if ! git -C $WT merge -q --no-ff --no-edit -m "Tagesroutine: ohne Mac bearbeitete Commits von $OM_ZWEIG übernommen" $OM_ZWEIG >>$LOG 2>&1; then
    git -C $WT merge --abort 2>>$LOG
    OM_ROT=$sha; om_bericht "Übernahme von $OM_ZWEIG ${sha[1,7]} gescheitert (Konflikt), Tageszweig unverändert"; return 0
  fi
  nach=$(git -C $WT rev-parse HEAD)
  if zsh $WT/tests/ci-noetig.sh $vor $nach 2>>$LOG; then
    git -C $WT log --no-merges --format='%h %s' $vor..$nach | cut -c1-120 >> $DIR/$TAG-ohne-mac-offen.txt
    om_bericht "$n Commit(s) von $OM_ZWEIG in $PRUEF übernommen; Thunderbird-Pfade berührt (ci-noetig.sh) → lokale Prüfung offen, nächste Runde bei freiem Mac"
  else
    om_bericht "$n Commit(s) von $OM_ZWEIG in $PRUEF übernommen; keine Thunderbird-Pfade (ci-noetig.sh), fertig"
  fi
  pruef_pushen
}

# --- Kontingent am Anfang ---
entscheiden; K_ANFANG=$(kontingent_zeile); log "Kontingent Anfang: $K_ANFANG"

# --- Hauptschleife: erst Plan, dann je Eintrag ---
GEPLANT=
while true; do
  if (( $(date +%s) >= LETZTER )); then ENDGRUND="$KONF[LETZTER_BEGINN] erreicht, kein neuer Eintrag"; break; fi
  # Pause (pausen.txt): warten statt beenden (Maintainer 12.12.2026); endet erst, wenn die Pause aufgehoben ist oder LETZTER_BEGINN erreicht
  if ! pause_warten; then ENDGRUND="Pause $PAUSE_ENDE"; break; fi
  # Board-Durchgang ab BOARD_DURCHGANG_AB, falls heute noch keine Lücke kam (board-durchgang.zsh faellig prüft Uhr und Stand)
  board_durchgang spaet
  # verwaiste Test-Thunderbird zuerst beenden (lauf-hilfen.zsh, Maintainer 25.11.2026), sonst hielten sie die Routine als
  # „Thunderbird mit Marionette“ auf
  VW_ZEILE=$(verwaiste_tb_beenden); [[ ${VW_ZEILE##*: } == <-> ]] && VERWAIST_N=$(( VERWAIST_N + ${VW_ZEILE##*: } ))
  # Mac mini belegt (CI, Testlauf, Thunderbird, Ports, Windows-VM, Release, Routine)? Warten, dann neu versuchen.
  # Zu Beginn jeder Wartezeit einmal die Sparmodus-Arbeit (ihre Linux-Arbeiten brauchen den Mac mini nicht, die Arbeiten
  # mit Mac mini sperrt sie selbst; Fable-Bericht 9.12.2026 Abschnitt 12 Schritt 3); vor „warte:“, damit der Leitstand
  # als letzte Zeile den Grund liest
  w=0 W0=$(date +%s)
  while GRUND=$(belegt_tag) && (( w < KONF[BELEGT_WARTEN] && $(date +%s) < LETZTER )); do
    if (( w == 0 )); then
      sa_bis=$(( $(date +%s) + KONF[BELEGT_WARTEN] * 60 )); (( sa_bis > LETZTER )) && sa_bis=$LETZTER
      spar_arbeit $sa_bis belegt
    fi
    # Stufe 2: statt zu schlafen eine Sparmodus-Runde ohne Mac (om_versuch prüft Tag-Release, Nachtlauf, Kostenprüfung)
    if (( $(date +%s) >= OM_NAECHSTER )); then
      om_versuch "$GRUND"; omr=$?
      (( omr == 9 )) && { OM_LIMIT=1; break }
      (( omr == 0 )) && { w=$(( ($(date +%s) - W0) / 60 )); continue }
    fi
    log "warte: $GRUND"
    # in jeder Warterunde, die an Thunderbird mit Marionette bzw. einem belegten Port hängt, verwaiste Test-Thunderbird
    # beenden (Umbau P2 K2, Satz P2 des Maintainers 25.11.2026); tut nichts, solange ein Testlauf oder die CI läuft
    if [[ $GRUND == (Thunderbird\ mit\ Marionette*|Marionette-Port*) ]]; then
      VW_ZEILE=$(verwaiste_tb_beenden); [[ ${VW_ZEILE##*: } == <-> ]] && VERWAIST_N=$(( VERWAIST_N + ${VW_ZEILE##*: } ))
    fi
    sleep 300; w=$((w + 5))
  done
  [[ -n $OM_LIMIT ]] && { ENDGRUND="Limit erreicht (Runde ohne Mac)"; break }
  if GRUND=$(belegt_tag); then log "belegt nach $w Min.: $GRUND – später erneut"; continue; fi
  # Tag-Release (Probe 3.–9.12.2026): ab 13:00 vor jeder neuen Runde; belegt → ohne Claude warten bis zum nächsten Versuch
  macvorab_schritt   # RAS5Y: 11:00 bis 11:45 den Push-Lauf zum Stand neu starten, wenn der Mac-Job fehlt (ohne Claude)
  tagrel_schritt; case $? in (1) continue ;; (9) ENDGRUND="Limit in der Tag-Release-Runde"; break ;; esac
  # Stufe 2: Mac frei, kein Release der Tagesroutine im Gang → ohne Mac Fertiges in den Tageszweig übernehmen (om_lage)
  om_uebernahme
  if (( MAX_COMMITS > 0 && $(eigene_commits_zahl) >= MAX_COMMITS )); then   # im Volldampf MAX_COMMITS_VOLLDAMPF (0 = keine)
    ENDGRUND="$MAX_COMMITS eigene Commits heute erreicht"; break   # Ende, kein Warten
  fi
  # Kontingent vor jedem neuen Eintrag
  entscheiden; drossel_anwenden; log "Kontingent: $(kontingent_zeile)"
  design_ausnahme_pruefen
  # --- Kontingentgrenzen (5-Stunden-Fenster, Sparmodus noch nicht angespart):
  # ohne Claude warten (bis zur vollen Stunde bzw. zum Fensterende), dann neu entscheiden; nur bis LETZTER_BEGINN ---
  if [[ $E[ENTSCHEIDUNG] == (warten|spar_warten) ]]; then
    log "$E[GRUND]${E[SPAR_RATE]:+; $(spar_zeile)}"
    bis=$(python3 -I -c 'import sys,datetime as d;print(int(d.datetime.fromisoformat(sys.argv[1]).timestamp()))' $E[WARTEN_BIS])
    [[ -n $bis ]] || { ENDGRUND="$E[GRUND] (Wartezeit nicht lesbar)"; break }
    (( bis >= LETZTER )) && { ENDGRUND="$E[GRUND] (nach $KONF[LETZTER_BEGINN], heute kein Versuch mehr)"; break }
    if [[ -n $E[PAUSE_BIS] ]]; then
      pause_setzen tagesroutine $E[PAUSE_BIS] "5-Stunden-Fenster ${K_5H} % ≥ $KONF[FUENF_STUNDEN_MAX] %, keine neuen Einträge" 2>>$LOG
      log "Pause bis $E[PAUSE_BIS] (pausen.txt)"
    fi
    spar_arbeit $bis $E[ENTSCHEIDUNG]
    while (( $(date +%s) < bis )); do sleep 120; done
    continue
  fi
  if [[ $E[ENTSCHEIDUNG] == nichts ]]; then ENDGRUND=$E[GRUND]; break; fi
  # --- Sparmodus: genau eine Runde mit SPAR_MODELL (Sonnet, Maintainer 8.12.2026; vorsortierte Einträge, höchstens ein Eintrag) ---
  if [[ $E[ENTSCHEIDUNG] == spar ]]; then
    spar_runde; rc=$SR_RC
    case $ERGW in
      erledigt)       ERLEDIGT=$((ERLEDIGT + 1)); pruef_pushen ;;
      entscheidung)   ENTSCHEIDUNG_NOETIG=$((ENTSCHEIDUNG_NOETIG + 1)); [[ -n $EID ]] && ENTSCHEIDUNG_IDS+=($EID) ;;
      fehler)
        # Kandidatenliste unvollständig (Ergänzung a): die nächste Runde prüft die fehlenden sofort; nach zwei Fehlern
        # hintereinander wie „nichts_passend“ (warten bis zur vollen Stunde), damit keine Schleife entsteht
        if (( SR_FEHLER_FOLGE < 2 )); then (( rc == 9 )) && { ENDGRUND="Limit erreicht"; break }; continue; fi
        w=$(nichts_passend_weiter $(date +%s) $LETZTER)
        if [[ $w == ende ]]; then ENDGRUND="Sparmodus: Kandidatenliste zweimal unvollständig (bis $KONF[LETZTER_BEGINN])"; break; fi
        log "Sparmodus: Kandidatenliste zweimal hintereinander unvollständig; warte bis $(date -r ${w#warten } +%H:%M) ohne Claude"
        (( rc == 9 )) && { ENDGRUND="Limit erreicht"; break }
        SR_FEHLER_FOLGE=0
        while (( $(date +%s) < ${w#warten } )); do sleep 120; done
        continue ;;
      fehlstart)
        # Runde ohne Ergebnis mit Exitcode ≠ 0: nach FEHLSTART_MAX hintereinander Pause bis zur vollen Stunde (pause_warten oben)
        (( rc == 9 )) && { ENDGRUND="Limit erreicht"; break }
        fehlstart_bremse Sparmodus-Runde
        continue ;;
      nichts_passend)
        # kein Ende: ohne Claude bis zur nächsten vollen Stunde warten, Kontingent neu lesen, neu entscheiden
        w=$(nichts_passend_weiter $(date +%s) $LETZTER)
        if [[ $w == ende ]]; then ENDGRUND="Sparmodus: nichts Passendes (bis $KONF[LETZTER_BEGINN] stündlich geprüft)"; break; fi
        bis=${w#warten }
        log "Sparmodus: nichts Passendes für $E[SPAR_MODELL]; warte bis $(date -r $bis +%H:%M) ohne Claude, dann neu entscheiden"
        (( rc == 9 )) && { ENDGRUND="Limit erreicht"; break }
        spar_arbeit $bis nichts_passend
        while (( $(date +%s) < bis )); do sleep 120; done
        continue ;;
      *)              ZURUECK=$((ZURUECK + 1)) ;;
    esac
    (( rc == 9 )) && { ENDGRUND="Limit erreicht"; break }
    continue      # Tagesgrenze und Kontingent prüft die nächste Entscheidung
  fi

  if [[ -z $GEPLANT ]]; then
    # Häufung vor jeder Plan-Runde (auch vor einer ausgelassenen: sie gehört zum Fingerabdruck)
    HAEUFUNG=$(haeufung_zeile)
    log "Häufung: $HAEUFUNG"
    FLACKER=$(flacker_zeile)
    log "Flacker: $FLACKER"
    # Fingerabdruck der Eingaben (plan_fingerabdruck); scheitert Häufung oder Fetch, keiner (dann immer echte Runde)
    FP_NEU=
    if [[ $HAEUFUNG != FEHLER* ]]; then
      if git -C $REPO fetch -q origin main 2>>$LOG; then FP_NEU=$(plan_fingerabdruck)
      else log "Fingerabdruck: git fetch gescheitert – echte Plan-Runde"; fi
    fi
    if [[ -n $FP_LEER ]]; then
      a=$(plan_auslassen "$FP_LEER" "$FP_NEU" $FP_ZEIT $(date +%s))
      if [[ $a == auslassen ]]; then
        # leere Plan-Runde nicht wiederholen: wie nach einem leeren Plan bis zur nächsten vollen Stunde warten
        w=(${=$(nach_plan 0 0 $OHNE_ERGEBNIS $(date +%s) $LETZTER)})
        OHNE_ERGEBNIS=$w[-1]
        if [[ $w[1] == ende ]]; then
          log "Plan-Runde ausgelassen: nichts geändert"
          PLAN_RUNDEN+="
  - Plan-Runde ausgelassen $(date +%H:%M): nichts geändert, nächste volle Stunde nach $KONF[LETZTER_BEGINN]"
          ENDGRUND="Plan-Runde ausgelassen: nichts geändert, nächste volle Stunde nach $KONF[LETZTER_BEGINN] – kein neuer Plan"; break
        fi
        bis=$w[2]
        log "Plan-Runde ausgelassen: nichts geändert"
        PLAN_RUNDEN+="
  - Plan-Runde ausgelassen $(date +%H:%M): nichts geändert, nächste Planung $(date -r $bis +%H:%M)"
        spar_arbeit $bis ausgelassen
        while (( $(date +%s) < bis )); do sleep 120; done
        continue    # Zeitgrenze, Pause, belegt, Tageslimit und Kontingent prüft der Schleifenanfang
      fi
      log "Fingerabdruck: ${a#runde } – echte Plan-Runde"
    fi
    FP_RUNDE=$FP_NEU FP_START=$(date +%s)
    # Plan-Runde: Commits durchsehen, Liste laden, Plan schreiben (komplexe zuerst). Ab der zweiten Runde
    # (vorheriger Plan abgearbeitet, Maintainer 13.11.2026) eigene Dateien und heute Bearbeitetes ausgeschlossen
    [[ -n $NUR_DESIGN ]] && DA_GEPLANT=1
    PLANRUNDE=$((PLANRUNDE + 1))
    if (( PLANRUNDE == 1 )); then
      PLANMD=$DIR/$TAG-tagesroutine-plan.md UEB="## Plan" NEUPLAN= PTXT=$DIR/$TAG-tagesroutine-plan.txt
      RUT_ERG=$DIR/$TAG-release-unter-tage.erg
      NEUPLAN="Release unter Tage (Skript): $(rut_zeile $TAG). Ergebnisdatei Release unter Tage: $RUT_ERG.
"
      log "Release unter Tage: ${NEUPLAN%%$'\n'*}"
    else
      PLAN=$DIR/$TAG-tagesroutine-plan-$PLANRUNDE.tsv PLANMD=$DIR/$TAG-tagesroutine-plan-$PLANRUNDE.md
      PTXT=$DIR/$TAG-tagesroutine-plan-$PLANRUNDE.txt UEB="## Plan-Runde $PLANRUNDE ($(date +%H:%M))"
      NEUPLAN="Neue Plan-Runde $PLANRUNDE: der vorige Plan ist abgearbeitet. Commits und Liste neu lesen. Heute schon bearbeitet (nicht noch einmal planen): $(cut -f1 $DIR/$TAG-tagesroutine-erledigt.txt 2>/dev/null | tr '\n' ' '). Nur Einträge planen, die heute noch nicht bearbeitet wurden; ist keiner geeignet, leeren Plan lassen.
"
    fi
    ABSCHNITTE+=($PLANMD)
    VORRANG=$(vorrang_eintraege | head -20)
    MODELLE_GENUTZT+=("Plan-Runde $PLANRUNDE: $E[M_KOMPLEX]")
    T0=$(date +%H:%M)
    runde "$E[M_KOMPLEX]" "$(kopf)

JETZT: Plan-Runde (Schritte 1–2 des Auftrags). ${NEUPLAN}Häufung (Skript): $HAEUFUNG
Flacker (Skript): ${FLACKER:-nicht gezählt}${VORRANG:+
Vorrang des directors (~/halo-nacht/vorrang.txt, zuerst planen, sofern heute noch nicht bearbeitet und nicht „Wartet auf OK“): ${VORRANG//$'\n'/; }}
Schreibe den Plan nach $PLAN und den Abschnitt „$UEB“ nach $PLANMD. Keinen Eintrag bearbeiten." \
      $PTXT
    rc=$?
    GEPLANT=1 ERLEDIGT_VOR_PLAN=$ERLEDIGT
    if (( PLANRUNDE == 1 )) && [[ -s $RUT_ERG ]]; then
      RUT_INFO=$(head -1 $RUT_ERG); log "Release unter Tage: $RUT_INFO"
      [[ $RUT_INFO == release\ * ]] && push "Tagesroutine $TAG: Release unter Tage ${${RUT_INFO#release }%% *} veröffentlicht (Nachtlauf ohne Release) – Bericht ~/halo-berichte/$TAG-tagesroutine.md" tagesroutine
    fi
    (( rc == 9 )) && { PLAN_RUNDEN+="${PLAN_RUNDEN:+
}- Plan-Runde $PLANRUNDE ($T0, $E[M_KOMPLEX]): Limit erreicht"; ENDGRUND="Limit in der Plan-Runde"; break }
    NEU=$(offene_planzeilen | grep -c .)
    PLAN_RUNDEN+="${PLAN_RUNDEN:+
}- Plan-Runde $PLANRUNDE ($T0, $E[M_KOMPLEX]): $NEU Einträge geplant (${PLAN:t})"
    # Fingerabdruck nur nach einem leeren Plan merken (plan_auslassen); nach einem Plan mit Einträgen vergessen
    if (( NEU == 0 )); then FP_LEER=$FP_RUNDE FP_ZEIT=$FP_START; else FP_LEER= FP_ZEIT=; fi
    if (( NEU == 0 )); then
      # Leerer Plan ist kein Ende (Berichtigung von neon 14.11.2026 zur Entscheidung 13.11.2026): wie nach
      # „Plan abgearbeitet“ ohne Claude bis zur nächsten vollen Stunde warten, dann neu planen (nur vor
      # LETZTER_BEGINN). Leere Pläne zählen nicht zum Leerlauf-Schutz.
      w=(${=$(nach_plan 0 0 $OHNE_ERGEBNIS $(date +%s) $LETZTER)})
      OHNE_ERGEBNIS=$w[-1]
      if [[ $w[1] == ende ]]; then
        PLAN_RUNDEN+=", nächste volle Stunde nach $KONF[LETZTER_BEGINN]"
        ENDGRUND="Plan-Runde $PLANRUNDE: 0 Einträge, nächste volle Stunde nach $KONF[LETZTER_BEGINN] – kein neuer Plan"; break
      fi
      bis=$w[2]
      log "Plan-Runde $PLANRUNDE: 0 Einträge, nächste Planung $(date -r $bis +%H:%M)"
      PLAN_RUNDEN+="
  - Plan-Runde $PLANRUNDE: 0 Einträge, nächste Planung $(date -r $bis +%H:%M)"
      spar_arbeit $bis leerer_plan
      while (( $(date +%s) < bis )); do sleep 120; done
      GEPLANT=
      continue    # Zeitgrenze, Pause, belegt, Tageslimit und Kontingent prüft der Schleifenanfang
    fi
    continue      # Kontingent vor dem ersten Eintrag erneut prüfen
  fi

  # nächster offener Eintrag aus dem Plan (Spalten: id, komplex|routine, Titel)
  ZEILE=$(offene_planzeilen | design_zuerst $NUR_DESIGN | head -1)
  if [[ -z $ZEILE ]]; then
    # Plan abgearbeitet (Maintainer 13.11.2026, „Ja“): kein Ende, sondern wie nach „nichts_passend“ ohne Claude
    # bis zur nächsten vollen Stunde warten, dann Kontingent neu lesen und neu planen (nur vor LETZTER_BEGINN).
    # Schutz vor Leerlauf: nach 3 Plan-Runden hintereinander mit Einträgen, aber ohne erledigten, Ende.
    w=(${=$(nach_plan 1 $((ERLEDIGT - ERLEDIGT_VOR_PLAN)) $OHNE_ERGEBNIS $(date +%s) $LETZTER)})
    OHNE_ERGEBNIS=$w[-1]
    PLAN_RUNDEN+="
  - abgearbeitet $(date +%H:%M): $((ERLEDIGT - ERLEDIGT_VOR_PLAN)) erledigt"
    if [[ $w[1] == leerlauf ]]; then
      ENDGRUND="Plan abgearbeitet, 3 Plan-Runden hintereinander ohne erledigten Eintrag – kein neuer Plan"; break
    fi
    if [[ $w[1] == ende ]]; then
      ENDGRUND="Plan abgearbeitet, nächste volle Stunde nach $KONF[LETZTER_BEGINN] – kein neuer Plan"; break
    fi
    bis=$w[2]
    log "Plan abgearbeitet: warte bis $(date -r $bis +%H:%M), dann neu planen"
    PLAN_RUNDEN+=", warte bis $(date -r $bis +%H:%M), dann neu planen"
    spar_arbeit $bis abgearbeitet
    while (( $(date +%s) < bis )); do sleep 120; done
    GEPLANT=
    continue      # Zeitgrenze, Pause, belegt, Tageslimit und Kontingent prüft der Schleifenanfang
  fi
  ID=${ZEILE%%$'\t'*} REST=${ZEILE#*$'\t'}; ART=${REST%%$'\t'*} TITEL=${REST#*$'\t'}
  [[ $ART == (komplex|design) ]] && MODELL=$E[M_KOMPLEX] || MODELL=$E[M_ROUTINE]
  if [[ $ART == design ]] && ! MODELL=$(designer_modell $E[M_KOMPLEX]); then
    log "Designer: $ID „$TITEL“ heute nicht beauftragt – Modellstufe $E[M_KOMPLEX] unter Opus"
    print -r -- "$ID	übersprungen Designer braucht mindestens Opus (heute $E[M_KOMPLEX])" >> $DIR/$TAG-tagesroutine-erledigt.txt
    continue
  fi
  DESIGNER=
  [[ $ART == design ]] && DESIGNER="
Design-Eintrag: Du bist der Director und beauftragst den Designer als Unteragent (Agent-Werkzeug, Modell $MODELL, nie kleiner) mit dem Inhalt von $REPO/tests/designer-auftrag.md und dem Kopf aus Abschnitt „Designer“ des Auftrags; Ergebnisdatei des Designers $DIR/$TAG-designer-$ID.erg, Berichtsabschnitt $DIR/$TAG-designer-$ID.md."
  N=$((N + 1)) ERG=$DIR/$TAG-tagesroutine-$N.erg
  ROT=$(pruef_rot); [[ -n $ROT && $ROT != $ROT_GEMELDET ]] || ROT=
  ABSCHNITTE+=($DIR/$TAG-tagesroutine-$N.md)
  MODELLE_GENUTZT+=("Eintrag $N ($ART): $MODELL – $TITEL")
  runde "$MODELL" "$(kopf)

JETZT: genau einen Eintrag bearbeiten (Schritt 3 des Auftrags): $ID ($ART) „$TITEL“. Modell dieser Runde: $MODELL.$(om_offen_zeile)
${ROT:+Zuerst: Prüfzweig $PRUEF ist rot (Lauf ${ROT%% *}, Commit ${ROT##* }) – Ursache beheben oder den Commit mit git revert zurücknehmen (Regel 4).}
Ergebnisdatei: $ERG (eine Zeile, siehe Auftrag). Berichtsabschnitt: $DIR/$TAG-tagesroutine-$N.md.$DESIGNER" $DIR/$TAG-tagesroutine-$N.txt
  rc=$?
  [[ -n $ROT ]] && ROT_GEMELDET=$ROT
  print -r -- "$ID	$(head -1 $ERG 2>/dev/null)" >> $DIR/$TAG-tagesroutine-erledigt.txt
  # Designfragen sofort melden, die Routine arbeitet danach mit dem nächsten Eintrag weiter
  if [[ $(designfrage_melden $ART "$TITEL" "$(head -1 $ERG 2>/dev/null)" $ID) == sofort ]]; then
    DESIGNFRAGEN=$(( ${DESIGNFRAGEN:-0} + 1 )); log "Designfrage zu $ID sofort aufs iPhone gemeldet"
    (( rc == 9 )) && { ENDGRUND="Limit erreicht"; break }
    continue
  fi
  case $(head -1 $ERG 2>/dev/null) in
    erledigt*)    ERLEDIGT=$((ERLEDIGT + 1)); pruef_pushen ;;
    entscheidung*) ENTSCHEIDUNG_NOETIG=$((ENTSCHEIDUNG_NOETIG + 1)); [[ -n $ID ]] && ENTSCHEIDUNG_IDS+=($ID) ;;
    fable*)
      # Fable-Regel: nur weit unter dem Soll, 5-Stunden-Fenster unter FABLE_5H_MAX, nacheinander, höchstens FABLE_JE_LAUF;
      # im Volldampf ohne Soll-Bedingung, 5-Stunden-Fenster unter FABLE_5H_MAX_VOLLDAMPF, „Fable only“ höchstens FABLE_WOCHE_MAX
      entscheiden
      # Umbau-Woche (Sammelfrage S0 b, Maintainer 22.11.2026: „mit allen empfehlungen einverstanden“): kein Fable aus der
      # Tagesroutine, außer nach „Rot bleibt rot“ (rote oder flackernde Prüfung); ohne Woche ändert sich nichts
      if [[ $E[FABLE] == ja ]] && ! zsh $REPO/tests/umbau-woche.sh fable "$TITEL" $ID 2>/dev/null; then
        E[FABLE]=nein; log "Umbau-Woche: kein Fable für $ID (S0 b, nur nach „Rot bleibt rot“)"
      fi
      if [[ $E[FABLE] == ja ]] && (( FABLE_LAEUFE < KONF[FABLE_JE_LAUF] )) && (( $(date +%s) < LETZTER )); then
        FABLE_LAEUFE=$((FABLE_LAEUFE + 1)) N=$((N + 1))
        ABSCHNITTE+=($DIR/$TAG-tagesroutine-$N.md)
        MODELLE_GENUTZT+=("Eintrag $((N - 1)) erneut: $KONF[MODELL_FABLE] (Opus hat ihn nicht gelöst)")
        runde "$KONF[MODELL_FABLE]" "$(kopf)

JETZT: Fable-Runde (Fable-Regel des Auftrags) für $ID „$TITEL“: Opus hat ihn nicht gelöst, Begründung: $(head -1 $ERG). Vorgeschichte in $DIR/$TAG-tagesroutine-$((N - 1)).md. Ergebnisdatei: $DIR/$TAG-tagesroutine-$N.erg. Berichtsabschnitt: $DIR/$TAG-tagesroutine-$N.md." \
          $DIR/$TAG-tagesroutine-$N.txt
        case $(head -1 $DIR/$TAG-tagesroutine-$N.erg 2>/dev/null) in
          erledigt*) ERLEDIGT=$((ERLEDIGT + 1)); pruef_pushen ;;
          *) ZURUECK=$((ZURUECK + 1)) ;;
        esac
      else
        ZURUECK=$((ZURUECK + 1)); log "Fable nicht erlaubt ($(kontingent_zeile)) – Eintrag bleibt zurück auf Todo"
      fi ;;
    *) ZURUECK=$((ZURUECK + 1)) ;;
  esac
  (( rc == 9 )) && { ENDGRUND="Limit erreicht"; break }
done

# Tag-Release nach einem frühen Ende (Tageslimit, nichts Neues, Leerlauf …): ohne Claude auf 13:00 bzw. den nächsten
# Versuch warten, damit die Prüfung um 13:00 nicht ausfällt; nicht bei Pause oder Limit
if [[ $ENDGRUND != (Pause*|Limit*) ]]; then
  while ! pause_aktiv tagesroutine >/dev/null; do tagrel_schritt nach_ende; (( $? == 1 )) || break; done
fi

# Board-Durchgang, falls heute weder eine Lücke noch BOARD_DURCHGANG_AB kam (nicht nach Pause oder Limit)
[[ $ENDGRUND != (Pause*|Limit*) ]] && board_durchgang ende

# Lief bis LETZTER_BEGINN keine Runde, steht der Grund im Protokoll und (über die Kurzzeile des Berichts) im Morgenbrief
(( N == 0 && PLANRUNDE == 0 )) && ohne_runde_melden

# Stufe 2 am Ende: ohne Mac Fertiges ein letztes Mal übernehmen (nur wenn om_lage es erlaubt); was bleibt, nimmt der
# Nachtlauf wie jeden Zweig pruef/tagesroutine-* nur bei grünem Lauf an seiner Spitze mit (nachtlauf-auftrag.md Schritt 0 b)
if git -C $REPO show-ref -q --verify refs/heads/$OM_ZWEIG; then
  om_uebernahme
  n=$(git -C $REPO rev-list --count --no-merges $PRUEF..$OM_ZWEIG 2>/dev/null)
  (( ${n:-0} > 0 )) && om_bericht "am Ende $n Commit(s) auf $OM_ZWEIG nicht im Tageszweig (Übernahme durch den Nachtlauf nur bei grünem Lauf an der Spitze)"
  [[ -e $OM_WT/.git && -z $(git -C $OM_WT status --porcelain --untracked-files=no 2>/dev/null) ]] && git -C $OM_WT switch -q --detach 2>>$LOG
fi

# --- Abschluss: Prüfzweig auswerten, Kontingent, Bericht, eine Zeile aufs iPhone ---
# Den Prüfzweig auf GitHub nur löschen, wenn er schon in origin/main steckt (Zwischen-Release); sonst bleibt er, bis
# der Nachtlauf ihn übernommen hat (Schritt 0 b), tests/aufraeumen.sh löscht ihn danach.
if git -C $REPO ls-remote --exit-code -q origin refs/heads/$PRUEF >/dev/null 2>&1; then
  ST=$(gh run list -R sruf79/halo-spaces -b $PRUEF -L 1 --json databaseId,headSha,status,conclusion \
        --jq '.[0] | "Lauf \(.databaseId) \(.headSha[:7]): \(.status) \(.conclusion)"' 2>/dev/null)
  git -C $REPO fetch -q origin main 2>>$LOG
  if git -C $REPO merge-base --is-ancestor refs/heads/$PRUEF origin/main 2>/dev/null; then
    git -C $REPO push -q origin --delete $PRUEF 2>>$LOG && PRUEF_INFO+="; letzter $ST; in main enthalten, Zweig gelöscht" \
      || PRUEF_INFO+="; letzter $ST; Löschen fehlgeschlagen"
  else
    PRUEF_INFO+="; letzter $ST; Zweig bleibt, der Nachtlauf übernimmt ihn nach main"
  fi
fi
# Arbeitskopie vom Zweig lösen (nur wenn sauber), damit aufraeumen.sh ihn nach der Übernahme löschen kann
if [[ -z $(git -C $WT status --porcelain --untracked-files=no 2>/dev/null) ]]; then
  git -C $WT switch -q --detach 2>>$LOG && AK_INFO+="; am Ende vom Zweig gelöst"
else
  AK_INFO+="; am Ende Ungespeichertes in $WT (nächster Lauf sichert es mit git stash)"
fi
entscheiden; K_ENDE=$(kontingent_zeile)
log "Kontingent Ende: $K_ENDE"
log "Ende: $ENDGRUND"
bericht_schreiben "$ERLEDIGT erledigt"
if (( ENTSCHEIDUNG_NOETIG )); then
  push_handeln "Tagesroutine $TAG: $ENTSCHEIDUNG_NOETIG Einträge brauchen eine Entscheidung${DESIGNFRAGEN:+ (dazu $DESIGNFRAGEN Designfragen, schon gemeldet)} – Bericht ~/halo-berichte/$TAG-tagesroutine.md" \
    "Tagesroutine $TAG: $ENTSCHEIDUNG_NOETIG Einträge brauchen eine Entscheidung$(entscheidung_kennungen $ENTSCHEIDUNG_NOETIG $ENTSCHEIDUNG_IDS)${DESIGNFRAGEN:+ (dazu $DESIGNFRAGEN Designfragen, schon gemeldet)} – Bericht ~/halo-berichte/$TAG-tagesroutine.md"
else
  push "Tagesroutine $TAG: $ERLEDIGT erledigt, $ZURUECK zurück${DESIGNFRAGEN:+, $DESIGNFRAGEN Designfragen (schon gemeldet)}, Ende: $ENDGRUND – Bericht ~/halo-berichte/$TAG-tagesroutine.md" tagesroutine
fi
# Abendlauf des Tageszweigs (Plan Prüfzeit Nr. 4, Fable 4.12.2026 im Auftrag des Maintainers; docs/testrechner.md):
# einmal nach dem Ende Mac hell und Windows zur Spitze des Tageszweigs, nur vor 22:30, ohne Runner.Worker und mit
# Thunderbird-Änderungen auf dem Zweig; wartet höchstens bis 00:00, Rot geht in die Übergabe, Zeilen in den Bericht
if [[ -z $TROCKEN && -r $REPO/tests/abendlauf.zsh ]]; then
  ABEND=$(zsh $REPO/tests/abendlauf.zsh $PRUEF $TAG 2>>$LOG)
  log "Abendlauf: ${ABEND:-keine Ausgabe}"
  [[ -n $ABEND ]] && print -r -- $'\n## Abendlauf des Tageszweigs\n\n'"$ABEND" >> $BERICHT
fi
# Sparmodus-Arbeit in der Lücke 22:00 bis 00:40 (Termin „Sparmodus-Arbeit in den Lücken“, director 8.12.2026): Schleife im
# Hintergrund, nur bei aktivem Sparmodus und freiem Mac mini (tests/sparmodus-luecke.zsh entscheidet selbst, ohne Claude)
if [[ -z $TROCKEN ]]; then
  SL=$HIER/sparmodus-luecke.zsh; [[ -r $SL ]] || SL=$REPO/tests/sparmodus-luecke.zsh
  [[ -r $SL ]] && { nohup zsh $SL --schleife $REPO >/dev/null 2>&1 &! } && log "Sparmodus-Lücke: Schleife gestartet (bis 00:40)"
fi
exit 0
