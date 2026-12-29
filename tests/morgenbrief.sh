#!/bin/zsh
export HALO_LAUF=morgenbrief
# Morgenbrief auf neon (Auftrag stufe-6 Übergabe Punkt 1, 10.11.2026; geladen 11.11.2026): täglich 08:30
# eine einzige iPhone-Meldung, am Wochenende nur bei Auffälligkeiten ([handeln]), sonst nichts; ohne Sprachmodell zusammengestellt (nur die Zustellung über push() nutzt den
# kurzen Haiku-Aufruf aus lauf-hilfen.zsh). Ersetzt die geplante Laptop-Aufgabe „halo-morgenblock“.
# Seit 15.11.2026 („ja wir sollten nur einen bericht haben …“, ENTSCHEIDUNGEN.md) schreibt es täglich (auch Sa/So)
# den einzigen Tagesbericht ~/halo-berichte/<heute>-bericht.md: Kurzfassung in einfachen Worten (höchstens 10 Zeilen:
# Nacht, Tests, Ja/Nein-Fragen und Punkte für den Maintainer, Vorschau Tagesroutine, Kontingent), darunter die Technik
# als <details>-Blöcke (Nachtlauf-Bericht, alle Briefzeilen, Release/CI/Windows, Aufräumen, Tagesroutine, Vorschau-Liste).
# Vorschau ohne Sprachmodell: offene Einträge aus „board.sh export“ in Regel-Reihenfolge (docs/board.md), dazu
# pausen.txt (Routine tagesroutine) und volldampf.txt; unverbindlich, die Plan-Runde um 09:00 entscheidet.
# Geöffnet wird der Bericht in der Sitzung neon mit /bericht (Seite), die Meldung nennt weder Pfade noch Hashes.
# Gestartet vom LaunchAgent at.halo-spaces.morgenbrief (Interpreter /bin/zsh), die Datei liegt wie
# nachtlauf.sh als Kopie in ~/.config/halo-spaces/.
#   morgenbrief.sh [<Repo-Ordner>]
#   morgenbrief.sh --trocken [<Repo>]   kein Netz (kein gh, kein kontingent.sh), kein echter Push,
#                                       nichts nach ~/halo-berichte oder ~/halo-nacht geschrieben
# Gelesen (seit dem letzten Brief = voriger Werktag 08:30; Sa/So: gestern 08:30):
#   ~/halo-berichte/<heute>-nachtlauf.md (Zeile „Kurz:“, Zeilen „- …“ unter „## Rückfragen an den Maintainer“),
#   ~/halo-nacht/<heute>.fertig, lauf.lock
#   ~/halo-berichte/<Datum>-tagesroutine.md für jeden Tag seit dem letzten Brief bis gestern, auch Sa/So (Zeile „Kurz:“)
#   ~/halo-berichte/<Datum>-halo.spaces-<Version>.md (FEHLER von publish.sh)
#   gh release list, gh run list (test.yml auf main; workflow_dispatch = Windows-Lauf der Nacht)
#   ~/halo-nacht/handeln.log (ohne eigene Zeilen „morgenbrief“), ~/halo-nacht/pausen.txt
#   ~/halo-nacht/zweige-heute.txt und zweig-waechter.lauf (tests/zweig-waechter.sh, 08:15; Marke nicht von heute = Meldung)
#   ~/halo-nacht/termine.txt (offene Termine vom Tag des letzten Briefs bis gestern; nur Briefzeile, kein [handeln])
#   Kontingent: tests/kontingent.sh; Soll = Stunden seit Reset (Di 00:00 UTC) / 168 × 100 %, auch nach einem freien
#   Reset (wochen_soll, lauf-hilfen.zsh, Maintainer 23.11.2026)
#   tests/board.sh export (Vorschau), ~/halo-nacht/volldampf.txt, ~/.config/halo-spaces/tagesroutine.conf (Schwellen)
#   tests/budget.conf und die Kontingent-Zeilen der Nachtlauf-/Tagesroutine-Berichte seit Di (Zeile „verbraucht/Budget“),
#   Zweige im Repo gegen origin/main (git cherry, nur lesend, kein fetch; Zeile „fertig, nicht in main“, nur Zweige
#   jünger als 7 Tage, pruef/rot-* nur mit Fix-Commit; Umbau P2 K4)
# Geschrieben (nur echter Lauf): ~/halo-berichte/<heute>-bericht.md, ~/halo-nacht/<heute>-morgenbrief.log,
#   ~/halo-nacht/kontingent-tage.tsv (eine Zeile je Tag, Grundlage für vergleich-6-12.sh)
# Empfänger (Maintainer-Anordnung 29.12.2026 „P4“, Wochenplan Entscheidung 2 und Nachtrag Abschnitt 3): der Brief geht als
# INFO an den director; aufs iPhone gehen nur die Gründe Anmeldung, Berechtigung (Werkzeug) und Notfall; die Info-Zeilen der
# Prüfungen fallen dort weg. Dazu täglich, auch ohne Brief: „Gestern nicht gelaufen: …“ als INFO an den director, nur wenn
# etwas ausfiel (Sicherungsplatte fehlt, Zweig-Liste 08:15, Rundgang, Schließen nach einem Release); die Zeile steht auch im Brief.
# Scheitert die Zustellung an den director (Sitzung nicht gefunden oder „nicht gesendet“), geht derselbe Text an neon, für
# den Brief und für „Gestern nicht gelaufen“ (an_director, Anordnung director 29.12.2026 P4).
#   Proben: HALO_MB_PLATTE (Ordner der Sicherungsplatte, sonst /Volumes/neon.backup), HALO_MB_RUNDGANG (rundgang-kennzahlen.json),
#   HALO_MB_BNR_LOG (board-nach-release.log).
# Meldung: erste Zeile „Du musst heute: …“ oder „Nichts nötig“, danach höchstens 2 Zeilen und der Hinweis auf /bericht.
# [handeln], wenn der Maintainer etwas tun muss, sonst [info]. Beides nur noch für die Gründe oben bzw. an den director. push() macht aus Zeilenumbrüchen
# Leerzeichen; die Zeilen werden darum mit „ / “ verbunden, der Bericht behält sie einzeln.
# Vorprüfung (Maintainer 7.12.2026 „Variante a“, ENTSCHEIDUNGEN.md): Bericht und Meldung nur, wenn der Maintainer etwas
# entscheiden oder tun muss (a offene Frage, b Eil-Release oder rote Prüfung nur für ihn, c Meldung „handeln“,
# d Anmeldung läuft ab oder Klasse-C-Satz wartet, e Berechtigung neu freigeben); sonst nur die Protokollzeile
# „Vorprüfung: kein Brief: <Grund>“. Gestörte Vorprüfung: Brief wie bisher, Fehler nur an neon (an_neon).
#   Überfällige Entscheidungen allein: nur montags (Maintainer 8.12.2026 „ja“).
#   Proben: HALO_MB_ANMELDUNG=<ISO-Zeit>|keine|ABGEMELDET (statt claude auth status), HALO_MB_ANMELDUNG_H (Vorlauf, 72),
#   HALO_MB_WERKZEUG (werkzeug-stand.tsv), HALO_ROT_ZAEHLER (rot-zaehler.txt), HALO_TERMINE (termine.txt)
# Zum Proben (auch ohne --trocken): HALO_JETZT=<ISO-Zeit mit Zone>; HALO_MB_BERICHTE, HALO_MB_NACHT
# (Ordner), HALO_MB_HANDELN (handeln.log zum Lesen), HALO_PAUSEN_DATEI, HALO_TERMINE; HALO_KONTINGENT_WOCHE /
# HALO_KONTINGENT_5H (Prozent); HALO_MB_RELEASES und HALO_MB_CI (JSON-Dateien wie `gh release list
# --json tagName,publishedAt` bzw. `gh run list --json databaseId,headSha,status,conclusion,event,createdAt`);
# HALO_BUDGET_CONF, HALO_MB_UMBAU=ja|nein (statt tests/umbau-woche.sh aktiv), HALO_MB_ZWEIGE_REPO (Repo für die Zweige);
# HALO_MB_ZURTEIL/HALO_MB_ZERGEBNIS (zwischen-urteil.txt, zwischen-ergebnis.txt); HALO_MB_WINDOWS=success|failure|cancelled|läuft|keiner (Ergebnis des Jobs „windows“); HALO_MB_BOARD (JSON wie
# `board.sh export`), HALO_BNR_STAND (Stand-Datei board-offen.tsv von board-nach-release.zsh), HALO_ABN_FRAGEN (Fragen der Abnahme), HALO_ABN_REST (Rest-Urteile der Abnahme),HALO_VOLLDAMPF_DATEI, HALO_TAGESROUTINE_CONF; HALO_MB_AUSGABE: im Trockenlauf den Bericht dorthin
# schreiben (sonst schreibt der Trockenlauf keinen Bericht).
emulate -L zsh
setopt extendedglob
export TZ=Europe/Vienna

TROCKEN=
[[ $1 == --trocken ]] && { TROCKEN=1; shift }
REPO=${1:-$HOME/halo-spaces}
HIER=${0:A:h}
path=(~/.local/bin /opt/homebrew/bin /usr/local/bin /Library/Frameworks/Python.framework/Versions/Current/bin $path)

BERICHTE=${HALO_MB_BERICHTE:-$HOME/halo-berichte}
NACHT=${HALO_MB_NACHT:-$HOME/halo-nacht}
HANDELN_LESEN=${HALO_MB_HANDELN:-$NACHT/handeln.log}
PAUSEN=${HALO_PAUSEN_DATEI:-$NACHT/pausen.txt}
KONT_SKRIPT=$HIER/kontingent.sh
[[ -r $KONT_SKRIPT ]] || KONT_SKRIPT=$REPO/tests/kontingent.sh
HILFEN=$HIER/lauf-hilfen.zsh
[[ -r $HILFEN ]] || HILFEN=$REPO/tests/lauf-hilfen.zsh
# SPAR_MAX bremst die Tagesroutine seit 12.12.2026 nicht mehr (Maintainer): auch weit über dem Soll Sparmodus, kein „nichts Neues“
KONT_KNAPP=95            # ab hier und mehr als 24 h bis zum Reset: Entscheidung nötig
REPO_GH=sruf79/halo-spaces

if [[ -n $TROCKEN ]]; then
  LOG=/dev/null
  export HALO_PUSH_TROCKEN=1 HALO_UEBERSPRUNGEN_LOG=/dev/null HALO_PAUSE_TROCKEN=1
  # push() schreibt [handeln] vor der Trocken-Prüfung in handeln.log: im Trockenlauf nie in die echte Datei
  export HALO_HANDELN_LOG=${HALO_MB_HANDELN_SCHREIBEN:-${TMPDIR:-/tmp}/morgenbrief-trocken-handeln.log}
else
  mkdir -p $NACHT $BERICHTE
  LOG=$NACHT/$(date +%F)-morgenbrief.log
fi
# Der LaunchAgent hat keine Locale: zsh schnitte dann in kurz() mitten durch ein „ä“ (Bytes statt Zeichen), Python bekäme
# ungültiges UTF-8 und der Bericht bliebe leer (24.11.2026, UnicodeEncodeError); darum UTF-8 festlegen.
export LC_ALL=en_US.UTF-8
source $HILFEN || { print -u2 "FEHLER: $HILFEN nicht lesbar"; exit 2 }
(( ${PAUSEN_ROUTINEN[(Ie)morgenbrief]} )) || PAUSEN_ROUTINEN+=(morgenbrief)
export HALO_ROUTINEN="$PAUSEN_ROUTINEN"

# --- Zeit: heute, Wochentag, letzter Brief, voriger Werktag, Sollkurve ---
typeset -A T
while IFS='=' read -r k v; do T[$k]=$v; done < <(python3 -X utf8 -I -c '
import os, datetime as dt
from zoneinfo import ZoneInfo
W = ZoneInfo("Europe/Vienna"); UTC = dt.timezone.utc
j = os.environ.get("HALO_JETZT")
jetzt = dt.datetime.fromisoformat(j).astimezone(W) if j else dt.datetime.now(W)
d = jetzt.date() - dt.timedelta(days=1)
while d.isoweekday() > 5: d -= dt.timedelta(days=1)
s = jetzt.date() - dt.timedelta(days=1) if jetzt.isoweekday() > 5 else d
seit = dt.datetime(s.year, s.month, s.day, 8, 30, tzinfo=W)
# Reset fest Di 00:00 UTC (Sommerzeit ändert ihn nicht; Maintainer 12.11.2026)
ju = jetzt.astimezone(UTC)
r = ju.date() - dt.timedelta(days=(ju.isoweekday() - 2) % 7)
reset = dt.datetime(r.year, r.month, r.day, 0, 0, tzinfo=UTC)
if reset > ju:
    r -= dt.timedelta(days=7); reset = dt.datetime(r.year, r.month, r.day, 0, 0, tzinfo=UTC)
r2 = r + dt.timedelta(days=7); naechster = dt.datetime(r2.year, r2.month, r2.day, 0, 0, tzinfo=UTC).astimezone(W)
std = (jetzt.astimezone(UTC) - reset.astimezone(UTC)).total_seconds() / 3600
print("JETZT=" + jetzt.isoformat(timespec="minutes")); print("HEUTE=" + jetzt.strftime("%Y-%m-%d"))
print("WT=%d" % jetzt.isoweekday()); print("SEIT=" + seit.isoformat(timespec="minutes"))
print("VORTAG=" + d.isoformat()); print("SOLL=%.1f" % min(100, std / 1.68))
print("BIS_RESET_H=%.0f" % ((naechster - jetzt).total_seconds() / 3600))
print("NAECHSTER=" + naechster.strftime("%d.%m. %H:%M"))
print("TERMIN_VON=" + dt.datetime(s.year, s.month, s.day, tzinfo=W).isoformat(timespec="minutes"))
print("TERMIN_BIS=" + dt.datetime(jetzt.year, jetzt.month, jetzt.day, tzinfo=W).isoformat(timespec="minutes"))
')
[[ -n $T[HEUTE] ]] || { print -u2 "FEHLER: Zeitberechnung (python3/zoneinfo?)"; exit 1 }
# Soll aus dem gemeinsamen Rechenstück (lauf-hilfen.zsh): immer 168 h ab dem Reset Di 01:00, auch nach einem freien
# Reset (Maintainer 23.11.2026, ersetzt „Soll bis nächster Reset“ ab dem Anker vom 18.11.2026)
SOLL_TEXT="Soll"
ws=($(HALO_JETZT=$T[JETZT] wochen_soll 168)) && T[SOLL]=$ws[2]
HEUTE=$T[HEUTE]
WOCHENENDE=; (( T[WT] > 5 )) && WOCHENENDE=1   # Sa/So: Meldung nur bei [handeln]
if [[ -z $TROCKEN ]] && g=$(pause_aktiv morgenbrief); then log "ÜBERSPRUNGEN morgenbrief pausiert $g"; exit 0; fi

typeset -a HANDELN INFO      # HANDELN: kurze Gründe für die erste Zeile; INFO: Zeilen danach
typeset -a HANDELN_NEU       # Gründe, die noch nicht in handeln.log stehen (nur die zählen neu)
typeset -a TB_LISTE; RF_ZEILE= NACHT_ZUSTAND= CI_ZEILE=
# Gekürzte Texte landen mit ihrer Vollversion in $MB_VOLL (Zeile „gekürzt<Tab>voll“): der Bericht bleibt kurz, die
# iPhone-Meldung bekommt den ungekürzten Text (kein „…“ in Push-Meldungen, Maintainer 17.12.2026 über director)
MB_VOLL=$(mktemp ${TMPDIR:-/tmp}/morgenbrief-voll.XXXXXX); trap 'rm -f $MB_VOLL' EXIT
kurz() { local s=${1//$'\n'/ } k; s=${s//$'\t'/ }
  if (( ${#s} > ${2:-150} )); then k="${s[1,${2:-150}-1]}…"; print -r -- "$k"$'\t'"$s" >> $MB_VOLL; print -r -- $k; else print -r -- $s; fi }

# --- 1. handeln.log seit dem letzten Brief (eigene Zeilen „morgenbrief“ zählen nicht) ---
if [[ -r $HANDELN_LESEN ]]; then
  while IFS=$'\t' read -r q t; do
    HANDELN+=("$q: $(kurz $t 160)")
  done < <(SEIT=$T[SEIT] JETZT=$T[JETZT] python3 -X utf8 -I -c '
import os, sys, datetime as dt
from zoneinfo import ZoneInfo
W = ZoneInfo("Europe/Vienna")
seit = dt.datetime.fromisoformat(os.environ["SEIT"]); jetzt = dt.datetime.fromisoformat(os.environ["JETZT"])
for z in open(sys.argv[1], encoding="utf-8", errors="replace"):
    t = z.rstrip("\n").split(" ", 3)
    if len(t) < 4: continue
    try: ts = dt.datetime.fromisoformat(t[0] + "T" + t[1]).replace(tzinfo=W)
    except ValueError: continue
    if seit < ts <= jetzt and t[2] != "morgenbrief":
        print(t[2] + "\t" + t[3])
' $HANDELN_LESEN)
fi
VP_HLOG=$#HANDELN   # Vorprüfung: Zahl der Zeilen aus handeln.log (Grund c)

# --- 2. Notfall-Pause aktiv? ---
if g=$(HALO_JETZT=$T[JETZT] HALO_PAUSEN_DATEI=$PAUSEN pause_aktiv nachtlauf 2>/dev/null) && [[ $g == *NOTFALL* ]]; then
  HANDELN+=("Notfall-Pause $(kurz $g 60) – docs/notfall.md, „weiter“ erst nach Klärung")
  HANDELN_NEU+=(notfall)
fi

# --- 3. Nachtlauf ---
NB=$BERICHTE/$HEUTE-nachtlauf.md
if [[ -r $NB ]]; then
  k=$(grep -m1 '^Kurz:' $NB); k=${k#Kurz: }
  INFO+=("Nacht: $(kurz ${k:-Bericht ohne Kurzzeile} 160)")
  # Rückfragen des Directors (tests/nachtlauf-auftrag.md Schritt 1a f, Maintainer 13.11.2026): Zeilen „- …“
  # unter „## Rückfragen an den Maintainer“ bis zur nächsten Überschrift; Einträge stehen auf „Wartet auf OK“
  # (auch nummeriert „1. …“); die Kurzfassung des Berichts macht daraus kurze Ja/Nein-Fragen (BERICHT_PY)
  rf=(${(f)"$(sed -En '/^## Rückfragen an den Maintainer/,/^## /{/^(- |[0-9]+\. )/s/^(- *|[0-9]+\. *)//p;}' $NB 2>/dev/null)"})
  if (( $#rf )); then
    RF_ZEILE="$#rf Rückfrage$( (( $#rf > 1 )) && print n ) des Directors (Einträge auf „Wartet auf OK“): $(kurz ${(j:; :)rf} 400)"
    HANDELN+=("$RF_ZEILE")
    HANDELN_NEU+=(rueckfragen)
  fi
  # Aufräumen am Ende der Nacht (tests/aufraeumen.sh, Maintainer 14.11.2026): stehen gebliebene Reste mit Risiko als Hinweis
  ar=$(grep -a '^Rest mit Risiko, nichts angefasst: ' $NB 2>/dev/null | tail -1); ar=${ar##*: }
  [[ $ar == <-> ]] && (( ar > 0 )) && INFO+=("Aufräumen: $ar Rest$( (( ar > 1 )) && print e ) mit Risiko stehen gelassen (Bericht, Abschnitt Aufgeräumt)")
elif [[ -e $NACHT/lauf.lock ]] && kill -0 $(<$NACHT/lauf.lock) 2>/dev/null; then
  INFO+=("Nacht: läuft noch (Bericht folgt)"); NACHT_ZUSTAND=läuft
else
  NACHT_ZUSTAND=ohne
  g=$(grep -m1 '^Grund:' $NACHT/$HEUTE.fertig 2>/dev/null)
  HANDELN+=("Nachtlauf ohne Bericht${g:+ (${g#Grund: })} – ~/halo-nacht/$HEUTE.log ansehen")
  HANDELN_NEU+=(nachtlauf)
fi
# 24-Stunden-Schleife (tests/lauf.sh): Pflicht-Marken ~/halo-nacht/<Tag>.pflicht-<Name>. Nur wenn die Schleife läuft bzw.
# lief (eine Marke von heute oder gestern besteht oder schleife.lock): fehlende Pflichten der Nacht und des Vortags nennen,
# mit dem Protokoll (nachts <Tag>.log, tagsüber <Tag>-lauf.log); das Morgen-Release ist zur Briefzeit noch nicht fällig
pf_gestern=$(date -j -v-1d -f %F $HEUTE +%F 2>/dev/null || date -d "$HEUTE - 1 day" +%F)
pf=($NACHT/$HEUTE.pflicht-*(N) $NACHT/$pf_gestern.pflicht-*(N))
if [[ -e $NACHT/schleife.lock ]] || (( $#pf )); then
  pf=()
  for z in release-nacht nachtbericht; do [[ -e $NACHT/$HEUTE.pflicht-$z ]] || pf+=("$z (~/halo-nacht/$HEUTE.log)"); done
  [[ -e $NACHT/$pf_gestern.pflicht-tagesbericht ]] || pf+=("tagesbericht ${pf_gestern[9,10]}.${pf_gestern[6,7]}. (~/halo-nacht/$pf_gestern-lauf.log)")
  (( $#pf )) && INFO+=("Schleife: Pflicht ohne Marke: ${(j:, :)pf}")
fi

# --- 4. Tagesroutine seit dem letzten Brief (Maintainer 14.11.2026: auch Sa/So) ---
# Alle Tage vom Tag des letzten Briefs bis gestern: Mo also Fr, Sa, So; Di–Fr der Vortag; Sa Fr, So Sa.
for td in ${(f)"$(SEIT=$T[SEIT] HEUTE=$HEUTE python3 -X utf8 -I -c '
import os, datetime as dt
d = dt.date.fromisoformat(os.environ["SEIT"][:10]); h = dt.date.fromisoformat(os.environ["HEUTE"])
while d < h: print(d.isoformat()); d += dt.timedelta(days=1)
')"}; do
  TB=$BERICHTE/$td-tagesroutine.md
  [[ -r $TB ]] || continue   # kein Bericht: Tagesroutine aus oder pausiert, keine Zeile
  TB_LISTE+=($TB)
  k=$(grep -m1 '^Kurz:' $TB); INFO+=("Tag ${td[9,10]}.${td[6,7]}.: $(kurz ${${k#Kurz: }:-ohne Kurzzeile} 120)")
done

# --- 4-Termine. Termine von gestern (Tagesliste Stufe 1, Maintainer 1.12.2026 „Ja ja“): offene Zeilen aus termine.txt
# vom Tag des letzten Briefs bis gestern (wie die Tagesroutine-Berichte oben); nur eine Briefzeile, keine eigene Meldung
# und kein Grund für [handeln]; ohne Datei oder ohne offene Termine keine Zeile
te=(${(f)"$(HALO_TERMINE=${HALO_TERMINE:-$NACHT/termine.txt} termine_offen $T[TERMIN_VON] $T[TERMIN_BIS])"})
(( $#te )) && INFO+=("Termine von gestern offen: $#te – $(kurz ${(j:; :)te} 300)")

# --- 4-Leeren. Sitzungen, die nicht geleert wurden (tests/sitzungen-leeren.sh, Maintainer 15.12.2026): Zeilen
# „<Tag>\t<Name>\t<offen|zu>\t<Grund>“ aus ~/halo-nacht/sitzungen-leeren-morgen.txt; heute (offen = bisher nicht geleert,
# Fenster bis 09:00 läuft noch) und gestern nur „zu“ (bis 09:00 nicht geleert, nach dem letzten Brief entstanden); nur
# eine Briefzeile, kein [handeln]; ohne Datei oder ohne Zeilen keine Zeile
gestern_l=$(date -j -v-1d -f %F $HEUTE +%F 2>/dev/null || date -d "$HEUTE - 1 day" +%F)
sl=(${(f)"$(awk -F'\t' -v h=$HEUTE -v g=$gestern_l '$1 == h || ($1 == g && $3 == "zu") { print ($1 == h && $3 == "offen" ? "bisher " : "") $2 ($1 == g ? " (gestern)" : "") ": " $4 }' $NACHT/sitzungen-leeren-morgen.txt 2>/dev/null)"})
(( $#sl )) && INFO+=("Nicht geleert: $(kurz ${(j:; :)sl} 300)")

# --- 4a. GitHub-Issues wegen Inaktivität geschlossen (tests/inaktivitaet.sh in der GitHub-Routine, Maintainer
# 15.11.2026): Zeilen „<Datum> <Zeit> geschlossen #n …“ aus ~/halo-nacht/inaktivitaet.log seit dem letzten Brief
ina=(${(u)${(f)"$(awk -v s="${T[SEIT][1,10]} ${T[SEIT][12,16]}" -v j="${T[JETZT][1,10]} ${T[JETZT][12,16]}" \
  '$3 == "geschlossen" { z = $1 " " substr($2, 1, 5); if (z > s && z <= j) print $4 }' $NACHT/inaktivitaet.log 2>/dev/null)"}})
(( $#ina )) && INFO+=("GitHub: geschlossen wegen Inaktivität: ${(j:, :)ina}")
# Zustellfehler (14.12.2026: 37× „command not found: claude“ unbemerkt): Zeilen „<Datum> <Zeit> AN-NEON-FEHLER <Routine> <Grund>“ aus
# uebersprungen.log (HALO_MB_UEBERSPRUNGEN, Standard $NACHT; --trocken setzt HALO_UEBERSPRUNGEN_LOG=/dev/null) seit dem letzten Brief; eine Zeile mit Zahl, Routinen und letztem Grund, nur bei N > 0
zf=(${(f)"$(awk -v s="${T[SEIT][1,10]} ${T[SEIT][12,16]}" -v j="${T[JETZT][1,10]} ${T[JETZT][12,16]}" \
  '$3 == "AN-NEON-FEHLER" { z = $1 " " substr($2, 1, 5); if (z > s && z <= j) print $4 "|" substr($0, index($0, $5)) }' ${HALO_MB_UEBERSPRUNGEN:-$NACHT/uebersprungen.log} 2>/dev/null)"})
(( $#zf )) && INFO+=("Zustellfehler seit dem letzten Brief: $#zf (${(j:, :)${(u)${zf%%|*}}}, letzter Grund: ${${zf[-1]#*|}[1,120]})")

# --- 4b. Board nach Release: Stand-Datei des Schließwegs (tests/board-nach-release.zsh, ~/halo-aufgaben/board-offen.tsv,
# Zeilen „<id>\t<abnahme|entscheid>\t<seit>\t<Grund>\t<Hash>\t<Titel>“): eine Zeile mit den Zahlen, je Eintrag über der
# Frist (BNR_FRIST_TAGE, Standard 3 Tage; Maintainer 20.12.2026) ein eigener Satz
bnr_ent=0 bnr_abn=0 bnr_grenze=
zmodload -F zsh/datetime b:strftime
bnr_s=; strftime -r -s bnr_s '%Y-%m-%d' $HEUTE 2>/dev/null && strftime -s bnr_grenze '%Y-%m-%d' $(( bnr_s - ${BNR_FRIST_TAGE:-3} * 86400 ))
bnr_ueber=() bnr_datei=${HALO_BNR_STAND:-$HOME/halo-aufgaben/board-offen.tsv}
[[ -r $bnr_datei ]] && while IFS=$'\t' read -r b_id b_art b_seit b_grund b_hash b_titel; do
  case $b_art in entscheid) (( bnr_ent++ )) ;; abnahme) (( bnr_abn++ )) ;; *) continue ;; esac
  [[ -n $bnr_grenze && $b_seit == [0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9] && $b_seit < $bnr_grenze ]] && \
    bnr_ueber+=("Überfällig seit $b_seit: $(kurz $b_titel 60) – $(kurz $b_grund 80)")
done < $bnr_datei
(( bnr_ent + bnr_abn )) && INFO+=("Board: $bnr_ent Einträge warten auf Entscheid, $bnr_abn auf Abnahme" $bnr_ueber)
# Abnahme-Urteil „rest“ (Abnahme je Lauf, tests/abnahme-je-lauf.zsh; Maintainer „alles ja“ 2.12.2026, Punkt 4 des designers):
# halb fertige Design-Einträge als „teilweise fertig, Rest: …“, nicht als Fehler und ohne [handeln]; Zeilen
# „- <Datum> <Zeit> | v<Version> | <id> | <Titel> | <Rest>“ aus ~/halo-aufgaben/abnahme-rest.md seit dem letzten Brief
for z in ${(f)"$(awk -F' [|] ' -v s="${T[SEIT][1,10]} ${T[SEIT][12,16]}" -v j="${T[JETZT][1,10]} ${T[JETZT][12,16]}" \
  '/^- [0-9-]+ [0-9:]+ [|]/ { split($1, a, " "); z = a[2] " " a[3]; if (z > s && z <= j) print $4 "\t" $5 }' \
  ${HALO_ABN_REST:-$HOME/halo-aufgaben/abnahme-rest.md} 2>/dev/null)"}; do
  INFO+=("$(kurz ${z%%$'\t'*} 60): teilweise fertig, Rest: $(kurz ${z#*$'\t'} 160)")
done
# Fehlgeschlagen (tests/fehlversuch.zsh, Auswahlregel Teil 6, Maintainer 20.12.2026: „Zweimal rot: Status Fehlgeschlagen,
# nicht mehr automatisch, Meldung im Morgenbrief“; erneut gescheitert → Entscheid director): Zeilen
# „- <Datum> <Zeit> | <Art> | <id> | <Titel> | <Grund>“ aus ~/halo-aufgaben/fehlgeschlagen.md seit dem letzten Brief
for z in ${(f)"$(awk -F' [|] ' -v s="${T[SEIT][1,10]} ${T[SEIT][12,16]}" -v j="${T[JETZT][1,10]} ${T[JETZT][12,16]}" \
  '/^- [0-9-]+ [0-9:]+ [|]/ { split($1, a, " "); z = a[2] " " a[3]; if (z > s && z <= j) print $2 "\t" $4 "\t" $5 }' \
  ${HALO_FV_DATEI:-$HOME/halo-aufgaben/fehlgeschlagen.md} 2>/dev/null)"}; do
  f=("${(@ps:\t:)z}")
  case $f[1] in
    fehlgeschlagen) INFO+=("Fehlgeschlagen: $(kurz $f[2] 60) – $(kurz $f[3] 160)") ;;
    ohne-befund) INFO+=("Fehlgeschlagen, Ursache nicht gefunden (Entscheid director): $(kurz $f[2] 60) – $(kurz $f[3] 160)") ;;
    gefunden) INFO+=("Fehlgeschlagen, Ursache gefunden, zurück auf Todo: $(kurz $f[2] 60) – $(kurz $f[3] 160)") ;;
  esac
done
# kennung_titel "<Kennung>\t<Titel>\t<Frage>" → „[PVTI_… ]<Titel>: <Frage>“: die Board-Kennung bleibt für die Prüfung
# „schon entschieden“ (Abschnitt 8a) in der Zeile, einfach() nimmt sie im Brief wieder heraus; Issues (#n) ohne Kennung
kennung_titel() { local k=${1%%$'\t'*} r=${1#*$'\t'}; print -r -- "${${(M)k:#PVTI_*}:+$k }$(kurz ${r%%$'\t'*} 60): $(kurz ${r#*$'\t'} 160)" }
# Automatische Abnahme nach dem Release (seit 20.12.2026 tests/abnahme-je-lauf.zsh, gleiche Datei): Geschmacksfragen ohne
# Regelgrundlage, Zeilen „- <Datum> <Zeit> | v<Version> | <id> | <Titel> | <Frage>“ seit dem letzten Brief; der Eintrag
# bleibt offen, bis der Maintainer entscheidet. „Abnahme überfällig“ oben bleibt der Rückfall, falls die Abnahme nicht lief.
for z in ${(f)"$(awk -F' [|] ' -v s="${T[SEIT][1,10]} ${T[SEIT][12,16]}" -v j="${T[JETZT][1,10]} ${T[JETZT][12,16]}" \
  '/^- [0-9-]+ [0-9:]+ [|]/ { split($1, a, " "); z = a[2] " " a[3]; if (z > s && z <= j) print $3 "\t" $4 "\t" $5 }' \
  ${HALO_ABN_FRAGEN:-$HOME/halo-aufgaben/abnahme-maintainer.md} 2>/dev/null)"}; do
  HANDELN+=("Abnahme, deine Entscheidung: $(kennung_titel $z)")
  HANDELN_NEU+=(abnahme)
done
# Aufräumen nach dem Release (tests/aufraeumen-nach-release.zsh, Maintainer 21.11.2026): Fragen zu Einträgen und Issues, die
# nur der Maintainer entscheiden kann, gleiches Zeilenformat wie oben; Eintrag bzw. Issue bleibt offen.
for z in ${(f)"$(awk -F' [|] ' -v s="${T[SEIT][1,10]} ${T[SEIT][12,16]}" -v j="${T[JETZT][1,10]} ${T[JETZT][12,16]}" \
  '/^- [0-9-]+ [0-9:]+ [|]/ { split($1, a, " "); z = a[2] " " a[3]; if (z > s && z <= j) print $3 "\t" $4 "\t" $5 }' \
  ${HALO_AUF_FRAGEN:-$HOME/halo-aufgaben/aufraeumen-maintainer.md} 2>/dev/null)"}; do
  HANDELN+=("Aufräumen, deine Entscheidung: $(kennung_titel $z)")
  HANDELN_NEU+=(aufraeumen)
done

# --- 4c. Zwischen-Releases und Urteile des Directors seit dem letzten Brief (tests/zwischen-schleife.zsh, Maintainer
# 21.11.2026, docs/release.md „Zwischen-Release: Urteil des Directors“): eine Zeile mit Zahl der Veröffentlichungen, den
# Urteilen (Modus, ja/nein/Ausfall) und den Sätzen der „ja“-Urteile; ein NOTFALL-HINWEIS ist ein Punkt für den Maintainer
# (nur er verordnet ein Notfall-Release). Zeilen: zwischen-ergebnis.txt „<Zeit> | <Version> | <Stand> | <Zweig> | <Ergebnis> | …“,
# zwischen-urteil.txt „<Zeit> | <Stand> | <Zweig> | <Modus> | <ja|nein|ausfall|notfall-hinweis> | <Commit> | <Kriterium> | <Satz> | …“
ZU=${HALO_MB_ZURTEIL:-$NACHT/zwischen-urteil.txt} ZE=${HALO_MB_ZERGEBNIS:-$NACHT/zwischen-ergebnis.txt}
ZS_AWK_ZEIT='{ z = substr($1, 1, 16); if (!(z > s && z <= j)) next }'
zr_n=$(awk -F' [|] ' -v s="${T[SEIT][1,10]} ${T[SEIT][12,16]}" -v j="${T[JETZT][1,10]} ${T[JETZT][12,16]}" \
  "$ZS_AWK_ZEIT"' $5 == "veröffentlicht" { n++ } END { print n + 0 }' $ZE 2>/dev/null)
zu=$(awk -F' [|] ' -v s="${T[SEIT][1,10]} ${T[SEIT][12,16]}" -v j="${T[JETZT][1,10]} ${T[JETZT][12,16]}" \
  "$ZS_AWK_ZEIT"' $5 == "ja" { ja++; if (ja <= 3) saetze = saetze "; " $8 } $5 == "nein" { nein++ } $5 == "ausfall" { aus++ }
   $5 ~ /^(ja|nein|ausfall)$/ { m = $4 } END { if (ja + nein + aus) printf "Director (%s): %d ja, %d nein, %d Ausfall%s", m, ja, nein, aus, (saetze ? "; ja: " substr(saetze, 3) : "") }' $ZU 2>/dev/null)
if [[ -n $zu || ${zr_n:-0} -gt 0 ]]; then
  INFO+=("Zwischen-Releases: ${zr_n:-0} veröffentlicht${zu:+; $(kurz $zu 300)}")
fi
for z in ${(f)"$(awk -F' [|] ' -v s="${T[SEIT][1,10]} ${T[SEIT][12,16]}" -v j="${T[JETZT][1,10]} ${T[JETZT][12,16]}" \
  "$ZS_AWK_ZEIT"' $5 == "notfall-hinweis" { print $8 }' $ZU 2>/dev/null)"}; do
  HANDELN+=("Möglicher Notfall laut Director: $(kurz ${z%.} 140). Ein Notfall-Release verordnest nur du")
  HANDELN_NEU+=(notfall-hinweis)
done

# --- 5. Releases seit dem letzten Brief, FEHLER von publish.sh ---
if [[ -n $HALO_MB_RELEASES ]]; then REL_JSON=$(<$HALO_MB_RELEASES)
elif [[ -z $TROCKEN ]]; then REL_JSON=$(gh release list -R $REPO_GH -L 5 --json tagName,publishedAt,isDraft 2>/dev/null)
fi
if [[ -n $REL_JSON ]]; then
  r=$(print -r -- $REL_JSON | SEIT=$T[SEIT] python3 -X utf8 -I -c '
import os, sys, json, datetime as dt
from zoneinfo import ZoneInfo
W = ZoneInfo("Europe/Vienna"); seit = dt.datetime.fromisoformat(os.environ["SEIT"])
l = [x for x in json.load(sys.stdin) if not x.get("isDraft")]
def z(x): return dt.datetime.fromisoformat(x["publishedAt"].replace("Z", "+00:00")).astimezone(W)
neu = [x for x in l if z(x) > seit]
if neu: print("Release: " + ", ".join("%s (%s)" % (x["tagName"], z(x).strftime("%d.%m. %H:%M")) for x in neu))
elif l: print("Release: keins seit %s, zuletzt %s vom %s" % (seit.strftime("%d.%m. %H:%M"), l[0]["tagName"], z(l[0]).strftime("%d.%m.")))
else: print("Release: keine gefunden")
' 2>/dev/null)
  INFO+=("${r:-Release: Liste nicht lesbar}")
else
  INFO+=("Release: nicht geprüft${TROCKEN:+ (trocken)}")
fi
for f in $BERICHTE/{$T[VORTAG],$HEUTE}-halo.spaces-*.md(N); do
  if grep -q 'FEHLER' $f; then
    HANDELN+=("${${f:t:r}#*-*-*-} meldet FEHLER – sonst kein Update für Nutzer")
    HANDELN_NEU+=(release)
  fi
done

# --- 6. CI auf main und Windows-Lauf der Nacht ---
if [[ -n $HALO_MB_CI ]]; then CI_JSON=$(<$HALO_MB_CI)
elif [[ -z $TROCKEN ]]; then
  CI_JSON=$(gh run list -R $REPO_GH -w test.yml -b main -L 20 --json databaseId,headSha,status,conclusion,event,createdAt 2>/dev/null)
fi
WIN=$HALO_MB_WINDOWS
if [[ -n $CI_JSON ]]; then
  c=$(print -r -- $CI_JSON | SEIT=$T[SEIT] python3 -X utf8 -I -c '
import os, sys, json, datetime as dt
seit = dt.datetime.fromisoformat(os.environ["SEIT"])
l = sorted(json.load(sys.stdin), key=lambda x: x["createdAt"], reverse=True)
def z(x): return dt.datetime.fromisoformat(x["createdAt"].replace("Z", "+00:00"))
neu = [x for x in l if z(x) > seit and x["event"] == "push"]
fertig = [x for x in l if x["event"] == "push" and x["status"] == "completed"]
s = "CI main: %d Läufe seit gestern" % len(neu)
if fertig:
    x = fertig[0]; s += ", letzter %s %s" % (x["headSha"][:7], {"success": "grün", "failure": "rot"}.get(x["conclusion"], x["conclusion"]))
print(s)
w = [x for x in l if x["event"] == "workflow_dispatch" and z(x) > seit]
print("WINLAUF=%s" % (w[0]["databaseId"] if w else ""))
' 2>/dev/null)
  CI_ZEILE=${c%%$'\n'*}; INFO+=("$CI_ZEILE")
  WINLAUF=${${c##*WINLAUF=}%%$'\n'*}
  if [[ -z $WIN ]]; then
    if [[ -n $WINLAUF && -z $TROCKEN ]]; then
      WIN=$(gh run view $WINLAUF -R $REPO_GH --json jobs --jq '.jobs[] | select(.name == "windows") | if .status == "completed" then .conclusion else "läuft" end' 2>/dev/null)
    fi
    WIN=${WIN:-keiner}
  fi
else
  INFO+=("CI main: nicht geprüft${TROCKEN:+ (trocken)}")
fi
case $WIN in
  success) INFO+=("Windows: grün") ;;
  failure) INFO+=("Windows: rot – Release wartet, der Nachtlauf repariert") ;;
  läuft)   INFO+=("Windows: läuft noch") ;;
  keiner)  INFO+=("Windows: kein Lauf seit gestern 08:30") ;;
  "")      ;;
  *)       INFO+=("Windows: $WIN") ;;
esac

# --- 7. Kontingent gegen die Sollkurve ---
KW= K5=
if [[ -n $HALO_KONTINGENT_WOCHE ]]; then KW=$HALO_KONTINGENT_WOCHE K5=${HALO_KONTINGENT_5H:-?}
elif [[ -z $TROCKEN ]]; then
  # ohne Claude, wenn der Leitstand das Kontingent frisch gelesen hat (kontingent.json höchstens 25 Min. alt; er erneuert sie
  # ab 15 Min. Alter, Takt 5 Min.; Vorprüfung „kein Bedarf = kein Claude-Aufruf“, orga 8.12.2026); sonst wie bisher
  # tests/kontingent.sh (kurzer Haiku-Aufruf)
  z=$(MB_JETZT=$T[JETZT] python3 -X utf8 -I -c '
import os, sys, json, datetime as dt
d = json.load(open(sys.argv[1], encoding="utf-8", errors="replace")); w = d["info"].get("unifiedWindows", {})
alter = dt.datetime.fromisoformat(os.environ["MB_JETZT"]) - dt.datetime.strptime(d["stand"], "%Y-%m-%dT%H:%M:%S%z")
if not dt.timedelta(0) <= alter <= dt.timedelta(minutes=25): sys.exit(1)
print("Woche %d %% (kontingent.json), 5 Stunden %d %%" % (round(100 * w["seven_day"]["utilization"]),
      round(100 * w.get("five_hour", {}).get("utilization", 0))))
' ${HALO_KONTINGENT_JSON:-$HOME/halo-nacht/kontingent.json} 2>/dev/null) || z=$(zsh $KONT_SKRIPT 2>/dev/null)
  [[ $z == (#b)Woche\ ([0-9]##)\ %*5\ Stunden\ ([0-9]##)\ %* ]] && KW=$match[1] K5=$match[2]
  # freien Reset erkennen (kein zusätzlicher Haiku-Aufruf; Anker für Volldampf-Pause, das Soll ändert er nicht)
  [[ -n $KW ]] && wochen_reset_erkennen $KW >/dev/null
fi
if [[ -n $KW ]]; then
  ab=$(python3 -X utf8 -I -c 'import sys; print("%+.1f" % (float(sys.argv[1]) - float(sys.argv[2])))' $KW $T[SOLL])
  zeile="Kontingent: Woche $KW % ($SOLL_TEXT $T[SOLL] %, $ab), 5 h $K5 %"
  if (( KW >= KONT_KNAPP && T[BIS_RESET_H] > 24 )); then
    HANDELN+=("Kontingent $KW % bei $T[BIS_RESET_H] h bis Reset: Empfehlung Tagesroutine pausieren (pause_setzen tagesroutine <bis> …)")
    HANDELN_NEU+=(kontingent)
  elif HALO_JETZT=$T[JETZT] volldampf_aktiv >/dev/null 2>&1; then
    :   # Volldampf: Sollkurve und Sparmodus bremsen nicht (die Zeile hieß bis 18.11.2026 trotzdem „nichts Neues“)
  elif (( ${ab%.*} > 0 )); then
    zeile+=" – über Soll, Tagesroutine im Sparmodus (Empfehlung: nichts tun)"
  fi
  INFO+=("$zeile")
  # Tageswert für die Vier-Wochen-Messung (vergleich-6-12.sh): Datum, Woche %, Soll %, 5 h %
  [[ -z $TROCKEN ]] && print -r -- "$HEUTE	$KW	$T[SOLL]	$K5" >> $NACHT/kontingent-tage.tsv
else
  INFO+=("Kontingent: nicht gelesen${TROCKEN:+ (trocken)}")
fi

# --- 7b. Budget der Woche und Zweige außerhalb von main (Umbau-Woche P2 K4, Satz P2 des Maintainers 25.11.2026) ---
# verbraucht/Budget: Nacht = Summe (Ende − Anfang) der Zeile „Kontingent Start … Woche x % … Ende … Woche y %“ der
# Nachtlauf-Berichte seit dem Wochenbeginn (Di), Tag = Summe (Ende − Anfang) der Abschnitte „## Kontingent“ der
# Tagesroutine-Berichte; Rest = Woche − Nacht − Tag (Fable, Reserve, Sitzungen). Budgets aus tests/budget.conf
# (HALO_BUDGET_CONF), Satz Umbau-Woche solange tests/umbau-woche.sh aktiv (Probe: HALO_MB_UMBAU=ja|nein), sonst Alltag.
BUDGET_CONF=${HALO_BUDGET_CONF:-$HIER/budget.conf}
[[ -r $BUDGET_CONF ]] || BUDGET_CONF=$REPO/tests/budget.conf
if [[ -n $HALO_MB_UMBAU ]]; then UMBAU=${HALO_MB_UMBAU:#nein}
else UMBAU=; zsh $REPO/tests/umbau-woche.sh aktiv >/dev/null 2>&1 && UMBAU=ja
fi
BUDGET_ZEILE=$(MB_KW=$KW MB_UMBAU=$UMBAU MB_JETZT=$T[JETZT] python3 -X utf8 -I -c '
import os, re, sys, datetime as dt
from zoneinfo import ZoneInfo
conf, ber = sys.argv[1], sys.argv[2]
k = {}
try:
    for z in open(conf, encoding="utf-8", errors="replace"):
        m = re.match(r"\s*([A-Z_]+)\s*=\s*([0-9]+)", z)
        if m: k[m.group(1)] = int(m.group(2))
except OSError:
    print("Budget: verbraucht/Budget nicht lesbar (budget.conf fehlt)"); sys.exit()
satz = "UMBAU" if os.environ.get("MB_UMBAU") else "ALLTAG"
b = {t: k.get(satz + "_" + t) for t in ("NACHT", "TAG", "FABLE", "SITZUNGEN", "RESERVE")}
if None in (b["NACHT"], b["TAG"], b["RESERVE"]):
    print("Budget: verbraucht/Budget nicht lesbar (Schlüssel fehlen in budget.conf)"); sys.exit()
W = ZoneInfo("Europe/Vienna"); UTC = dt.timezone.utc
jetzt = dt.datetime.fromisoformat(os.environ["MB_JETZT"]).astimezone(W)
ju = jetzt.astimezone(UTC)
beginn = ju.date() - dt.timedelta(days=(ju.isoweekday() - 2) % 7)   # Reset Di 00:00 UTC = Di 01:00 Wien
tage = [beginn + dt.timedelta(days=i) for i in range((jetzt.date() - beginn).days + 1)]
def lesen(pfad, muster):
    try: t = open(pfad, encoding="utf-8", errors="replace").read()
    except OSError: return None
    m = re.search(muster, t, re.S | re.M)
    return max(0, int(m.group(2)) - int(m.group(1))) if m else None
nacht = [lesen(os.path.join(ber, "%s-nachtlauf.md" % d), r"Kontingent Start:?\s*Woche (\d+) %.*?Ende:?\s*Woche (\d+) %") for d in tage]
tag = [lesen(os.path.join(ber, "%s-tagesroutine.md" % d), r"^## Kontingent.*?^- Anfang: Woche (\d+) %.*?^- Ende: Woche (\d+) %") for d in tage if d < jetzt.date()]
def teil(name, werte, budget):
    g = [w for w in werte if w is not None]
    s = "%s %d/%d" % (name, sum(g), budget)
    return s + (" (%d von %d gelesen)" % (len(g), len(werte)) if len(g) < len(werte) else "")
n = sum(w for w in nacht if w is not None); t = sum(w for w in tag if w is not None)
kw = os.environ.get("MB_KW") or ""
# Sitzungen von Hand haben seit Maintainer 8.12.2026 Punkt 1 einen eigenen Anteil (ALLTAG_SITZUNGEN); er steckt im Rest
rb = (b["FABLE"] or 0) + (b["SITZUNGEN"] or 0) + b["RESERVE"]
rname = " und ".join([n for n, w in (("Fable", b["FABLE"]), ("Sitzungen", b["SITZUNGEN"])) if w] + ["Reserve"])
rest = ("Rest %d/%d (%s)" % (max(0, int(kw) - n - t), rb, rname)) if kw else "Rest ?/%d (%s)" % (rb, rname)
print("Budget %s: verbraucht/Budget: %s, %s, %s" % ("Umbau-Woche" if satz == "UMBAU" else "Alltag",
      teil("Nacht", nacht, b["NACHT"]), teil("Tag", tag, b["TAG"]), rest))
' $BUDGET_CONF $BERICHTE 2>/dev/null)
INFO+=("${BUDGET_ZEILE:-Budget: verbraucht/Budget nicht berechnet}")
# fertig, nicht in main: Zweige (lokal und origin, ohne main und ohne diag/flackern/probe) mit mindestens einem Commit,
# dessen Änderung nicht in origin/main steht (Patch-Vergleich git cherry); nur lesend, kein fetch. Probe: HALO_MB_ZWEIGE_REPO
# Gezählt nur Zweige, deren letzter Commit jünger als 7 Tage ist (eigene Deutung nach der Empfehlung in neon vom
# 26.11.2026, kein Wortlaut des Maintainers), und pruef/rot-* nur mit Fix-Commit: ein eigener Commit, der weder der
# zurückgenommene Verursacher (Cherry-pick „(cherry picked from commit …)“, tests/rot-nebenzweig.sh) noch ein Revert
# („This reverts commit …“) noch eine Diagnose („<Bereich>: Diagnose …“) ist. Die Refs kommen
# nach Datum sortiert; ab dem ersten älteren endet die Schleife, git cherry läuft also nur für junge Zweige.
ZR=${HALO_MB_ZWEIGE_REPO:-$REPO}
if git -C $ZR rev-parse -q --verify origin/main >/dev/null 2>&1; then
  typeset -A gesehen; typeset -a zw_neu zw_eigen; typeset zb zn zt zc zfix zgrenze=$(( $(date +%s) - 7 * 86400 ))
  for zt zb in $(git -C $ZR for-each-ref --sort=-committerdate --format='%(committerdate:unix) %(refname:short)' refs/heads refs/remotes/origin 2>/dev/null); do
    (( zt > zgrenze )) || break
    zn=${zb#origin/}
    [[ $zn == (main|HEAD|origin) || $zn == *(diag|flackern|probe)* || -n ${gesehen[$zn]} ]] && continue
    gesehen[$zn]=1
    zw_eigen=(${(f)"$(git -C $ZR cherry origin/main $zb 2>/dev/null | sed -n 's/^+ //p')"})
    (( $#zw_eigen )) || continue
    if [[ $zn == pruef/rot-* ]]; then
      zfix=
      for zc in $zw_eigen; do
        git -C $ZR log -1 --format=%B $zc 2>/dev/null | grep -qE '^\(cherry picked from commit|^This reverts commit|^[^ ]+: Diagnose' \
          || { zfix=1; break }
      done
      [[ -n $zfix ]] || continue
    fi
    zw_neu+=($zn)
  done
  INFO+=("fertig, nicht in main: $#zw_neu Zweige mit Commit in den letzten 7 Tagen${zw_neu:+: ${(j:, :)zw_neu[1,5]}${${zw_neu[6]:+ …}:-}}")
else
  INFO+=("fertig, nicht in main: nicht gezählt (kein origin/main)")
fi

# Nacht-Commits gesichert (tests/nacht-sichern.zsh): Zeilen aus der Übergabe des Tages; die gesicherten Zweige zählt die Zeile
# „fertig, nicht in main“ oben schon mit (pruef/nacht-* ist nicht ausgenommen)
NS=$NACHT/uebergabe-$HEUTE.md
[[ -r $NS ]] && while IFS= read -r nsz; do INFO+=("${nsz#- }"); done < <(grep -E '^- Nacht-Commit (gesichert|NICHT gesichert)' $NS)

# Zweig-Wächter (tests/zweig-waechter.sh, 08:15, Maintainer 13.12.2026): Zeilen aus ~/halo-nacht/zweige-heute.txt (INFO: Zweige
# über 24 h; NEON: Hinweis, steht im Bericht; MAINTAINER: über 48 h unentschieden = „Heute von dir“). Selbstüberwachung: die
# Marke zweig-waechter.lauf muss heute „ok“ sagen; fehlt sie ganz (Wächter nie gelaufen), wird nichts geprüft (noch nicht
# eingerichtet), steht ein anderes Datum oder „gestartet“ darin, ist das eine Meldung (ZW_FEHLER → Vorprüfung gestört, Brief).
ZW_FEHLER=
ZWL=$NACHT/zweig-waechter.lauf
if [[ -r $ZWL ]]; then
  zwl=$(<$ZWL)
  if [[ $zwl == "$HEUTE ok" ]]; then
    while IFS=$'\t' read -r zwa zwt; do
      case $zwa in
        INFO) INFO+=("$zwt") ;;
        NEON) INFO+=("Zweig-Wächter, Punkt für neon: $zwt") ;;
        MAINTAINER) HANDELN+=("Zweige: $zwt"); HANDELN_NEU+=(zweige) ;;
      esac
    done < $NACHT/zweige-heute.txt
  elif [[ $zwl == "$HEUTE gestartet" ]]; then
    ZW_FEHLER="Zweig-Wächter: heute abgebrochen (Marke steht auf „gestartet“), Zweige heute nicht geprüft"
  else
    ZW_FEHLER="Zweig-Wächter: lief heute nicht (letzte Marke: ${zwl:-leer}), Zweige heute nicht geprüft"
  fi
  [[ -n $ZW_FEHLER ]] && INFO+=("$ZW_FEHLER")
fi
# Frist 7 Tage für Zweige ohne Board-Zeile (tests/aufraeumen.sh, Maintainer 27.12.2026 über director): je gelöschtem Bündel
# eine Zeile mit Namen und Bündel aus ~/halo-nacht/aufraeumen-frist.txt (Datum heute oder gestern, Lauf der Nacht)
if [[ -r $NACHT/aufraeumen-frist.txt ]]; then
  GESTERN_AF=$(date -j -v-1d -f %F $HEUTE +%F 2>/dev/null)
  while IFS=$'\t' read -r afd aft; do
    [[ $afd == ($HEUTE|$GESTERN_AF) && -n $aft ]] && INFO+=("$aft")
  done < $NACHT/aufraeumen-frist.txt
fi
# Abnahme am Abend (tests/abnahme-je-lauf.zsh --abend/--abend-ohne, Maintainer 27.12.2026, Regel Sätze 3 und 4): je Abend eine
# Zeile mit Ergebnis und Liste „nicht geprüft, Grund“ aus ~/halo-nacht/abnahme-abend-brief.txt (Datum = Tag des Briefs)
if [[ -r $NACHT/abnahme-abend-brief.txt ]]; then
  while IFS=$'\t' read -r aad aat; do
    [[ $aad == $HEUTE && -n $aat ]] && INFO+=("$aat")
  done < $NACHT/abnahme-abend-brief.txt
fi

# Stillstands-Wächter (tests/stillstand-waechter.sh, alle 15 Minuten): die Marke stillstand-waechter.lauf trägt die Epoche des
# letzten Laufs; älter als 45 Minuten (der Brief läuft tagsüber) = Wächter ausgefallen, Meldung statt Schweigen. Fehlt die
# Marke ganz (Wächter nie gelaufen), wird nichts geprüft (noch nicht eingerichtet).
SWL=$NACHT/stillstand-waechter.lauf
if [[ -r $SWL ]]; then
  sw_jetzt=$(python3 -I -c 'import sys,datetime; print(int(datetime.datetime.fromisoformat(sys.argv[1]).timestamp()))' $T[JETZT] 2>/dev/null)
  sw_letzt=$(<$SWL)
  if [[ $sw_jetzt == <-> && $sw_letzt == <-> ]] && (( sw_jetzt - sw_letzt > 45 * 60 )); then
    INFO+=("Stillstands-Wächter: letzter Lauf vor $(( (sw_jetzt - sw_letzt) / 60 )) Minuten, Bauten werden nicht überwacht")
  fi
fi

# --- 8. Vorschau Tagesroutine: Pause, Volldampf, Schwellen, offene Einträge (ohne Sprachmodell) ---
TR_CONF=${HALO_TAGESROUTINE_CONF:-$HOME/.config/halo-spaces/tagesroutine.conf}
cv() { local w; w=$(grep -m1 "^$1=" $TR_CONF 2>/dev/null); w=${${w#*=}%%[[:space:]]#\#*}; print -r -- ${w:-$2} }
TR_START=$(cv START 09:00); (( T[WT] > 5 )) && TR_START=$(cv START_WOCHENENDE $TR_START)
TR_PAUSE=$(HALO_JETZT=$T[JETZT] HALO_PAUSEN_DATEI=$PAUSEN pause_aktiv tagesroutine 2>/dev/null)
TR_VD=$(HALO_JETZT=$T[JETZT] volldampf_status 2>/dev/null)
BOARD_JSON= BOARD_INFO=
if [[ -n $HALO_MB_BOARD ]]; then BOARD_JSON=$HALO_MB_BOARD
elif [[ -z $TROCKEN ]]; then
  BS=$HIER/board.sh; [[ -r $BS ]] || BS=$REPO/tests/board.sh
  BOARD_JSON=$(mktemp -t morgenbrief-board) && zsh $BS export > $BOARD_JSON 2>/dev/null \
    || { BOARD_INFO="Aufgabenliste nicht lesbar"; rm -f $BOARD_JSON; BOARD_JSON= }
else BOARD_INFO="Aufgabenliste im Trockenlauf nicht gelesen"
fi
# Wartet auf Prüfung (Auswahlregel Teil 1, 24-Stunden-Schleife): Einträge grün auf main, Done mit dem nächsten Release
if [[ -n $BOARD_JSON ]]; then
  wp=$(jq '[.items[] | select((.status // "") == "Wartet auf Prüfung")] | length' $BOARD_JSON 2>/dev/null)
  [[ $wp == <1-> ]] && INFO+=("Wartet auf Prüfung: $wp Eintr$( (( wp > 1 )) && print äge || print ag ) (grün auf main, Done mit dem nächsten Release)")
fi

# --- 8a. Schon entschiedene Fragen heraus (Bericht orga 2.12.2026 Vorschlag (a)–(c); Maintainer 2.12.2026: „ja neon darf
# den morgenbrief heute schon korrigieren“). Eine Frage zu einem Board-Eintrag entfällt, wenn (a) der Eintrag nicht mehr
# auf der Liste steht oder Done ist, (b) im Text UNTER der letzten Fragezeile („Entscheidung fehlt/offen …“, „Rückfrage …“
# oder der Fragetext) eine Antwort steht („Entscheidung …“ außer fehlt/offen, „Freigabe“, „Wortlaut des Maintainers“,
# „Maintainer <Datum>:“, „Antwort auf die Rückfrage“, „Halt aufgehoben“; nie mit „?“), oder (c) darunter „Wartet bewusst bis
# <Datum>“ mit Datum ab heute steht (abgelaufen: Frage kommt wieder; die Zeile zählt dann auch nicht als Antwort).
# Zuordnung: Fragen-Dateien über die Kennung PVTI_…, Zeilen aus handeln.log nur über einen Titel in „…“, der genau gleich
# einem Board-Titel ist (Reihen n/m also nie verwechselt); ohne Zuordnung bleibt die Frage. Die Sammelzeile „N Einträge
# brauchen eine Entscheidung“ ohne Kennung bleibt; mit Kennungen (Tagesroutine, Maintainer über director 2.12.2026)
# entfällt sie nur, wenn alle genannten Einträge entschieden sind. Board nicht lesbar: alles bleibt, Hinweis „nicht geprüft“.
# Läuft vor der Festlegung von [handeln]: entfallene Fragen machen die Meldung nicht dringend.
ENTSCHIEDEN_PY='
import re, datetime as dt
EDATUM = r"(20\d\d-\d\d-\d\d|\d{1,2}\.\d{1,2}\.20\d\d)"
def edatum(s):
    try:
        if "-" in s: return dt.date.fromisoformat(s[:10])
        d, m, j = s.split("."); return dt.date(int(j), int(m), int(d))
    except ValueError: return None
def antwort(z):
    if "?" in z: return False
    if re.match(r"Entscheidung\b", z): return not re.match(r"Entscheidung\s+(?:fehlt|offen)\b", z)
    # „Maintainer: ja, 14 px (2.12.2026, …)“ (Datum nach dem Doppelpunkt) und „Designer <Datum>: Frage … entschieden“
    # (director 3.12.2026)
    if re.match(r"Maintainer:.*" + EDATUM, z):   # „Maintainer: noch offen (2.12.2026)“ bleibt Frage
        return not re.search(r"offen|fehlt|keine Antwort|Rückfrage|noch nicht", z, re.I)
    if re.match(r"Designer (?:\d{1,2}\.\d{1,2}\.(?:20\d\d)?|20\d\d-\d\d-\d\d):\s*Frage\b.*\bentschieden\b", z): return True
    return bool(re.search(r"Freigabe|Wortlaut des Maintainers|Maintainer (?:\d{1,2}\.\d{1,2}\.(?:20\d\d)?|20\d\d-\d\d-\d\d):"
                          r"|Antwort auf die Rückfrage|Halt aufgehoben", z))
def entschieden(body, heute, frage="", ganz=False, abnahme=False):
    # Grund, warum die Frage nicht mehr gestellt wird, sonst None. ganz: ohne Fragezeile zählt „Wartet bewusst“ überall.
    # abnahme: ohne Fragezeile zählt die letzte Zeile mit „auf main seit“ oder „wartet auf Abnahme“ (director 3.12.2026)
    zl = [re.sub(r"^[\s>*-]*(?:\d+\.\s+)?", "", z).replace("**", "").strip() for z in (body or "").split("\n")]
    f = re.sub(r"\s+", " ", frage or "").strip()[:50]
    pos = None
    for i, z in enumerate(zl):
        if not z or "Wartet bewusst bis " in z or antwort(z): continue
        if re.match(r"Entscheidung\s+(?:fehlt|offen)\b", z) or "Rückfrage" in z or (len(f) >= 20 and f in re.sub(r"\s+", " ", z)):
            pos = i
    if pos is None and abnahme:
        for i, z in enumerate(zl):
            if re.search(r"auf main seit|wartet auf Abnahme", z, re.I): pos = i
    if pos is None and not ganz: return None
    for z in zl[0 if pos is None else pos + 1:]:
        m = re.search(r"Wartet bewusst bis " + EDATUM, z)
        if m:
            d = edatum(m.group(1))
            if d and d >= heute: return "wartet bewusst bis %s" % d.strftime("%d.%m.%Y")
            continue
        if pos is not None and antwort(z): return "beantwortet: " + (z if len(z) <= 120 else z[:119] + "…")
    return None
'
typeset -a ENTFALLEN
if (( $#HANDELN )); then
  typeset -a hb; hb=()
  for z in ${(f)"$(MB_HANDELN=${(F)HANDELN} MB_BOARD=$BOARD_JSON MB_HEUTE=$HEUTE python3 -X utf8 -I -c $ENTSCHIEDEN_PY'
import os, json
heute = dt.date.fromisoformat(os.environ["MB_HEUTE"])
try: items = json.load(open(os.environ["MB_BOARD"], encoding="utf-8"))["items"]
except Exception: items = None
zeilen = [z for z in os.environ.get("MB_HANDELN", "").split("\n") if z.strip()]
if items is None:
    print("N\t-")
    for z in zeilen: print("K\t" + z)
    raise SystemExit
nach_id = {it.get("id"): it for it in items}
def nach_kennung(z, k):
    it = nach_id.get(k.group(0))
    if it is None: return "nicht mehr auf der Aufgabenliste"
    if (it.get("status") or "") == "Done": return "erledigt (Done)"
    rest = z[k.end():].strip(); t = it.get("title") or ""
    for tk in (t, t[:59]):
        if tk and rest.startswith(tk): rest = rest[len(tk):].lstrip("…").lstrip(": "); break
    return entschieden(it.get("body"), heute, rest, abnahme=z.startswith("Abnahme, deine Entscheidung:"))
for z in zeilen:
    grund = None
    ks = list(re.finditer(r"\bPVTI_\w+", z))
    if ks:
        # Sammelzeile der Tagesroutine mit mehreren Kennungen: entfällt nur, wenn alle Einträge entschieden sind;
        # „+k ohne Kennung“ (Einträge ohne Kennung, nicht prüfbar) lässt sie immer stehen (orga, 2.12.2026)
        gr = [nach_kennung(z, k) for k in ks]
        if all(gr) and not re.search(r"\+\d+ ohne Kennung", z): grund = gr[0] if len(gr) == 1 else "alle Einträge entschieden: " + "; ".join(gr)
    else:
        for q in re.findall(r"„([^“]+)“", z):
            treffer = [it for it in items if (it.get("title") or "") == q]
            if len(treffer) == 1:
                it = treffer[0]
                grund = "erledigt (Done)" if (it.get("status") or "") == "Done" else entschieden(it.get("body"), heute, z.split("“", 1)[-1].lstrip(": "))
                break
    print("E\t%s – %s" % (z, grund) if grund else "K\t" + z)
' 2>/dev/null)"}; do
    case ${z[1,2]} in
      K$'\t') hb+=("${z[3,-1]}") ;;
      E$'\t') ENTFALLEN+=("${z[3,-1]}") ;;
      N$'\t') INFO+=("Fragen gegen die Aufgabenliste: nicht geprüft (${BOARD_INFO:-Aufgabenliste nicht lesbar})") ;;
    esac
  done
  if (( $#hb + $#ENTFALLEN == $#HANDELN )); then   # sonst (python3 gescheitert) alles lassen
    HANDELN=("${hb[@]}")
    [[ -n ${(M)HANDELN:#Abnahme, deine Entscheidung: *} ]] || HANDELN_NEU=(${HANDELN_NEU:#abnahme})
    [[ -n ${(M)HANDELN:#Aufräumen, deine Entscheidung: *} ]] || HANDELN_NEU=(${HANDELN_NEU:#aufraeumen})
  else
    ENTFALLEN=(); INFO+=("Fragen gegen die Aufgabenliste: nicht geprüft (Prüfung gescheitert)")
  fi
fi

# --- 8b. Vorprüfung, Teil 1 (Maintainer 7.12.2026 „Variante a“): Gründe, die bisher keine eigene Zeile hatten. Ohne Modell,
# ohne Netz; nach 8a, damit die Board-Prüfung sie nicht anfasst. Fehler: VP_FEHLER (Brief zur Sicherheit, Meldung nur an neon)
typeset -a VP_FEHLER VP_HINWEIS
[[ -n $ZW_FEHLER ]] && VP_FEHLER+=($ZW_FEHLER)
zmodload -F zsh/datetime b:strftime
VP_JETZT_S=; strftime -r -s VP_JETZT_S '%Y-%m-%dT%H:%M' ${T[JETZT][1,16]} 2>/dev/null
# Fenster der Gründe b und e ist T[SEIT] (voriger Werktag 08:30, Sa/So gestern 08:30), nicht der Zeitpunkt des letzten
# tatsächlich gesendeten Briefs: ein Ereignis zwischen Fr 08:30 und Sa 08:30 löst Sa und Mo je einen Brief aus (bekannte
# Doppelung, harmlos; docs/testrechner.md „Morgenbrief“).
# (b) rote Prüfung, die nur der Maintainer lösen kann: Schlüssel mit neuem Eintrag seit T[SEIT] und rot_stufe
# „Maintainer“ (ab 4 Einträgen in 14 Tagen, AGENTS.md „Rot bleibt rot“, docs/release.md)
ROT_DATEI=${HALO_ROT_ZAEHLER:-$NACHT/rot-zaehler.txt}
if [[ -r $ROT_DATEI && -n $VP_JETZT_S ]]; then
  for k in ${(u)${(f)"$(awk -F'\t' -v s="${T[SEIT][1,10]} ${T[SEIT][12,16]}" -v j="${T[JETZT][1,10]} ${T[JETZT][12,16]}" \
      '{ z = substr($1, 1, 16); if (z > s && z <= j && $2 != "") print $2 }' $ROT_DATEI 2>/dev/null)"}}; do
    rn=$(HALO_ROT_ZAEHLER=$ROT_DATEI HALO_ROT_JETZT=$VP_JETZT_S rot_anzahl $k 2>/dev/null)
    [[ $rn == <-> ]] || { VP_FEHLER+=("rot-zaehler.txt: Zahl für $(kurz $k 40) nicht lesbar"); continue }
    if [[ $(rot_wort $rn) == Maintainer ]]; then
      HANDELN+=("Rot: dieselbe Prüfung ist in 14 Tagen $rn Mal rot geworden ($k) – laut Regel entscheidest jetzt du, wie es weitergeht")
      HANDELN_NEU+=(rot-maintainer)
    fi
  done
fi
# (d) Anmeldung von Claude Code: loginExpiresAt aus „claude auth status“ (lokal, ohne Netz; nur dieses Feld wird gelesen)
VP_ANM=
if [[ -n $HALO_MB_ANMELDUNG ]]; then VP_ANM=${HALO_MB_ANMELDUNG:#keine}
elif [[ -z $TROCKEN ]]; then
  VP_ANM=$(timeout 20 claude auth status 2>/dev/null | python3 -X utf8 -I -c '
import sys, json
d = json.load(sys.stdin)
print("ABGEMELDET" if d.get("loggedIn") is False else (d.get("loginExpiresAt") or ""))' 2>/dev/null) \
    || { VP_ANM=; VP_FEHLER+=("Anmeldung: claude auth status nicht lesbar") }
else VP_HINWEIS+=("Anmeldung nicht geprüft (trocken)")
fi
if [[ $VP_ANM == ABGEMELDET ]]; then
  HANDELN+=("Anmeldung: Claude Code ist nicht angemeldet – bitte neu anmelden, sonst laufen Nacht und Tag nicht")
  HANDELN_NEU+=(anmeldung)
elif [[ -n $VP_ANM ]]; then
  ar=$(MB_ANM=$VP_ANM MB_JETZT=$T[JETZT] python3 -X utf8 -I -c '
import os, datetime as dt
from zoneinfo import ZoneInfo
a = dt.datetime.fromisoformat(os.environ["MB_ANM"].replace("Z", "+00:00")); j = dt.datetime.fromisoformat(os.environ["MB_JETZT"])
print("%d\t%s" % ((a - j).total_seconds() // 3600, a.astimezone(ZoneInfo("Europe/Vienna")).strftime("%d.%m. um %H:%M")))' 2>/dev/null)
  if [[ ${ar%%$'\t'*} == (-|)<-> ]]; then
    if (( ${ar%%$'\t'*} <= ${HALO_MB_ANMELDUNG_H:-72} )); then
      HANDELN+=("Anmeldung: Die Anmeldung von Claude Code endet am ${ar#*$'\t'} – bitte vorher erneuern")
      HANDELN_NEU+=(anmeldung)
    else VP_HINWEIS+=("Anmeldung bis ${ar#*$'\t'}")
    fi
  else VP_FEHLER+=("Anmeldung: Ablaufzeit nicht lesbar ($(kurz $VP_ANM 40))")
  fi
fi
# (d) wartender Klasse-C-Satz: offene Zeile in termine.txt mit wer „maintainer“, fällig bis jetzt (director 8.12.2026: der
# director lässt sie über neon eintragen, neon hakt nach dem Satz ab)
for z in ${(f)"$(HALO_TERMINE=${HALO_TERMINE:-$NACHT/termine.txt} termine_offen 2000-01-01T00:00+00:00 $T[JETZT] 2>/dev/null \
    | grep -i '^[0-9.]* [0-9:]* maintainer: ')"}; do
  HANDELN+=("Satz: Dein Satz wird gebraucht (Klasse C): $(kurz ${z#*: } 160)")
  HANDELN_NEU+=(klasse-c)
done
# (e) Berechtigung neu freigeben: Zeilen „Berechtigung neu freigeben: …“ in werkzeug-stand.tsv seit T[SEIT] (voriger Werktag 08:30)
# (Zeit im ersten Feld; Zeile ohne lesbare Zeit zählt zur Sicherheit, Hinweis an neon). Datei fehlt: ruhig, kein Grund.
WZ=${HALO_MB_WERKZEUG:-$NACHT/werkzeug-stand.tsv}
if [[ ! -e $WZ ]]; then VP_HINWEIS+=("Werkzeug-Stand fehlt, nicht geprüft")
elif [[ ! -r $WZ ]]; then VP_FEHLER+=("werkzeug-stand.tsv nicht lesbar")
elif wz=$(SEIT=$T[SEIT] JETZT=$T[JETZT] python3 -X utf8 -I -c '
import os, re, sys, datetime as dt
from zoneinfo import ZoneInfo
W = ZoneInfo("Europe/Vienna")
seit = dt.datetime.fromisoformat(os.environ["SEIT"]); jetzt = dt.datetime.fromisoformat(os.environ["JETZT"])
for z in open(sys.argv[1], encoding="utf-8", errors="replace"):
    m = re.search(r"Berechtigung neu freigeben: [^\t\n]+", z)
    if not m: continue
    try:
        ts = dt.datetime.fromisoformat(z.split("\t", 1)[0].strip().replace(" ", "T"))
        if ts.tzinfo is None: ts = ts.replace(tzinfo=W)
    except ValueError:
        print("?\t" + m.group(0)); continue
    if seit < ts <= jetzt: print("+\t" + m.group(0))
' $WZ 2>/dev/null); then
  for z in ${(f)wz}; do
    HANDELN+=("Werkzeug: ${z#*$'\t'}"); HANDELN_NEU+=(werkzeug)
    [[ $z == '?'* ]] && VP_FEHLER+=("werkzeug-stand.tsv: Zeile ohne lesbare Zeit, zählt trotzdem: $(kurz ${z#*$'\t'} 80)")
  done
  (( $#wz )) || VP_HINWEIS+=("Werkzeug-Stand ohne neue Freigabe")
else VP_FEHLER+=("werkzeug-stand.tsv: Prüfung gescheitert")
fi

# --- Bericht und Meldung (BERICHT_PY: Kurzfassung, <details>-Blöcke, Meldungszeilen) ---
BERICHT_PY='
import os, re, sys, json, datetime as dt
E = os.environ.get
def zeilen(k): return [z for z in (E(k) or "").split("\n") if z.strip()]
HEUTE = dt.date.fromisoformat(E("MB_HEUTE"))
VOLL = {}   # gekürzter Text -> Vollversion (aus kurz() in der Shell und aus einfach()); nur für die iPhone-Meldung
for z in open(E("MB_VOLL"), encoding="utf-8", errors="replace") if E("MB_VOLL") and os.path.exists(E("MB_VOLL")) else []:
    t = z.rstrip("\n").split("\t", 1)
    if len(t) == 2 and t[0].endswith("…"): VOLL[t[0]] = t[1]
def voll(s):
    # Vollversion für die Meldung aufs iPhone: gekürzte Stellen wieder durch den vollen Text ersetzen
    for k in sorted(VOLL, key=len, reverse=True):
        if k in s: s = s.replace(k, VOLL[k])
    return s
def einfach(s, n=0):
    r = einfach_(voll(s or ""), n)
    if r.endswith("…") and n: VOLL[r] = einfach_(voll(s or ""), 0)
    return r
def einfach_(s, n=0):
    # Technik heraus: Klammern, Code, Hashes und Lauf-Nummern, Board-ids, Pfade, Fettdruck
    s = (s or "").replace("**", "")
    alt = None
    while alt != s:
        alt = s; s = re.sub(r"\s*\([^()]*\)", "", s)
    s = re.sub(r"`[^`]*`", "", s)
    s = re.sub(r"\b(?=[0-9a-f]*[0-9])[0-9a-f]{7,40}\b", "", s)
    s = re.sub(r"\bPVTI_\w+", "", s)
    s = re.sub(r"(?:~|/Users/|/private/|\.\./)\S*", "", s)
    s = re.sub(r"\s+([,;.:?!])", r"\1", s)
    s = re.sub(r"\s*[–-]\s*(?:siehe\s+|im\s+)?Bericht\s*$", "", s)
    s = re.sub(r"([,;:])(?=[,;.])", "", s)
    s = re.sub(r"\s{2,}", " ", s).strip(" ,;")
    s = s[:1].upper() + s[1:]
    if n and len(s) > n: s = s[:n - 1].rstrip() + "…"
    return s
def frage(z):
    # Rückfrage „<Bereich>: … <Frage>?“ → „<Bereich>: <letzter Satz mit ?>“
    z = re.sub(r"^\s*(?:-|\d+\.)\s*", "", z).replace("**", "")
    bereich = z.split(":", 1)[0].strip() if ":" in z else ""
    saetze = re.split(r"(?<=[.!?])\s+(?=[A-ZÄÖÜ„])", z)
    f = [s for s in saetze if s.rstrip(" )").endswith("?") or "?" in s]
    f = f[-1] if f else z
    f = f[:f.rfind("?") + 1] if "?" in f else f
    if bereich and f.startswith(bereich): f = f[len(bereich):].lstrip(" :")
    f = einfach(f, 180)
    b = einfach(bereich, 40)
    return (b + ": " if b else "") + f
# --- Quellen ---
NB = E("MB_NB") or ""
nb = open(NB, encoding="utf-8", errors="replace").read() if NB and os.path.exists(NB) else ""
def abschnitt(text, titel):
    m = re.search(r"^## " + re.escape(titel) + r"[^\n]*\n(.*?)(?=^## |\Z)", text, re.S | re.M)
    return m.group(1).strip() if m else ""
kurz = (re.search(r"^Kurz:\s*(.*)$", nb, re.M) or [None, ""])[1] if nb else ""
rf_roh = [z for z in abschnitt(nb, "Rückfragen an den Maintainer").split("\n") if re.match(r"\s*(?:-|\d+\.)\s+\S", z)]
fragen = [frage(z) for z in rf_roh]
rf_zeile = E("MB_RF_ZEILE") or ""
sonst = [einfach(re.sub(r"^\w[\w.-]*: ", "", h), 160) for h in zeilen("MB_HANDELN") if h != rf_zeile]
zustand = E("MB_NACHT_ZUSTAND") or ""
if nb: nacht = einfach(kurz, 220) or "Bericht ohne Kurzzeile."
elif zustand == "läuft": nacht = "Der Nachtlauf läuft noch, sein Bericht folgt."
else: nacht = "Der Nachtlauf hat keinen Bericht geschrieben."
if nacht and nacht[-1] not in ".!?…": nacht += "."
# Wunsch des Directors nach einem Release am Tag (Maintainer 15.11.2026: „wenn der fehlgeschlagene release des nachtlaufs
# wichtig genug ist damit es am tag dennoch released wird sollte der wunsch des direktors im morgenbericht stehen damit ich
# es weiss“): Zeile „Release unter Tage: Wunsch ja|nein …“ im Nachtlauf-Bericht; fehlt sie, entfällt der Satz
m = re.search(r"^\W*Release unter Tage:\s*Wunsch (ja|nein)\b[\s:–,;.-]*(.*)$", nb, re.M | re.I)
if m:
    g = einfach(m.group(2), 160).rstrip(".")
    if m.group(1).lower() == "ja":
        nacht += " Der Director wünscht ein Release heute" + (": " + g if g else "") + ". Die Tagesroutine entscheidet um 09:00."
    else:
        nacht += " Der Director wünscht kein Release am Tag" + (": " + g if g else "") + "."
# Tests: was rot ist
ci, win = E("MB_CI") or "", E("MB_WIN") or ""
rot = []
if ci.endswith(" rot"): rot.append("auf main (Linux/Mac)")
if win == "failure": rot.append("unter Windows")
if rot: tests = "Rot " + " und ".join(rot) + " – ohne grüne Tests gibt es kein Release, die Nacht repariert."
elif ci.startswith("CI main: nicht"): tests = "nicht geprüft."
elif win == "läuft": tests = "letzter Lauf grün, Windows läuft noch."
else: tests = "alles grün."
# Kontingent und Tagesroutine-Stufe
kw, soll, k5 = E("MB_KW") or "", E("MB_SOLL") or "", E("MB_K5") or ""
ab = None
if kw:
    ab = float(kw) - float(soll)
    lage = "im Plan" if ab <= float(E("MB_IM_SOLL") or 3) else "über dem Plan"
    if ab < -float(E("MB_IM_SOLL") or 3): lage = "unter dem Plan, es ist Luft"
    kont = "Woche %s %% verbraucht, %s jetzt %.0f %% – %s." % (kw, E("MB_SOLL_TEXT") or "Soll", float(soll), lage)
else:
    kont = "nicht gelesen."
# --- Vorschau Tagesroutine ---
BEREICHE = ["global", "Mail", "Kalender", "Adressbuch", "Aufgaben", "Einstellungen", "Chat", "sonstige"]
def bereich(t):
    p = t.split(":", 1)[0].lower() if ":" in t else t.lower()
    for i, muster in ((1, r"mail|nachricht|konversation|gespräch|verfass|anhäng|posteingang|ordner|konto|import|e-mail|markieren"),
                      (2, r"kalender|termin|today"), (3, r"adressbuch|kontakt"), (4, r"aufgabe"), (5, r"einstellung"), (6, r"chat"),
                      (0, r"global|seitenleiste|sidebar|spaces|dialog|menü|symbol|kapsel|css|fenster|darstellung|statusleiste|windows|design")):
        if re.search(muster, p): return i
    return 7
SCHWER = r"absturz|stürzt|abgestürzt|datenverlust|daten.?verlust|crash|falsche mail|nicht (?:senden|empfangen|abrufen)|gelöscht"
def alter_tage(body, created=None):
    # Anlagedatum aus board.sh export (createdAt), nur ohne dieses das älteste Datum im Text (Rückfall)
    if created:
        try: return max(0, (HEUTE - dt.date.fromisoformat(str(created)[:10])).days)
        except ValueError: pass
    ds = []
    for d, m, j in re.findall(r"\b(\d{1,2})\.(\d{1,2})\.(20\d\d)\b", body):
        try: ds.append(dt.date(int(j), int(m), int(d)))
        except ValueError: pass
    for j, m, d in re.findall(r"\b(20\d\d)-(\d\d)-(\d\d)\b", body):
        try: ds.append(dt.date(int(j), int(m), int(d)))
        except ValueError: pass
    ds = [d for d in ds if d <= HEUTE]
    return (HEUTE - min(ds)).days if ds else None
# „wartet auf Push/CI“ nicht glauben: belegt nur, solange die Hashes nicht auf origin/main sind und keine spätere Notiz
# „auf main seit …“ steht (Belegung aus tests/haeufung.py, director 3.12.2026); ohne haeufung.py oder Repo wie bisher belegt
try:
    import importlib.util
    _sp = importlib.util.spec_from_file_location("haeufung", E("MB_HAEUFUNG") or "")
    _hf = importlib.util.module_from_spec(_sp); _sp.loader.exec_module(_hf)
    _git = _hf.Git(E("MB_REPO") or "")
    def belegt(it):   # wirft belegung() bei einem einzelnen Eintrag: belegt wie bisher, der Brief läuft weiter
        try: return _hf.belegung(it, _git, {})[2] != "veraltet"
        except Exception: return True
except Exception:
    def belegt(it): return True
vorschau, liste, hinweis_board = [], [], ""
B = E("MB_BOARD") or ""
try:
    items = json.load(open(B, encoding="utf-8"))["items"] if B else None
except Exception:
    items = None
if items is None:
    hinweis_board = E("MB_BOARD_INFO") or "Aufgabenliste nicht gelesen"
else:
    reihen = {}
    for it in items:
        m = re.search(r"\b(\d+)[a-z]?/(\d+)[a-z]?\b", it.get("title", ""))
        if m and (it.get("status") or "") != "Done":
            k = (it["title"][:m.start()].strip(" –-:"), m.group(2))
            if k not in reihen or int(m.group(1)) < reihen[k][0]: reihen[k] = (int(m.group(1)), it["id"])
    for it in items:
        t, st, body = it.get("title", ""), it.get("status") or "", it.get("body") or ""
        if st not in ("Todo", "In Progress"): continue
        if st == "In Progress" and re.search(r"wartet auf Push/CI", body, re.I) and belegt(it): continue
        if re.match(r"\s*(Ablauf|Release)\b", t): continue
        m = re.search(r"\b(\d+)[a-z]?/(\d+)[a-z]?\b", t)
        if m and reihen.get((t[:m.start()].strip(" –-:"), m.group(2)), (0, it["id"]))[1] != it["id"]: continue
        schwer = bool(re.search(SCHWER, t + " " + body, re.I))
        stufe = 2 if m else (0 if (it.get("typ") or "") == "Bug" else 1)
        a = alter_tage(body, it.get("createdAt")); b = bereich(t)
        # Alters-Zuschlag wie tests/haeufung.py: +0,5 je volle 7 Tage, höchstens +1,5 (hier in Bereichsstufen)
        za = min(1.5, (a // 7) * 0.5) if a is not None else 0
        rang = b - za
        grund = [BEREICHE[b]] + (["schwer"] if schwer else []) + (["%d Tage offen, +%g" % (a, za)] if za else []) \
                + (["Bug"] if stufe == 0 else ["Reihe, nächster Schritt"] if stufe == 2 else ["Feature"])
        liste.append(((0 if schwer else 1, stufe, rang, t.lower()), t, ", ".join(grund)))
    liste.sort()
# Überfällige Entscheidungen (Board-Eintrag „Ablauf: Alter der Einträge wirksam machen …“, 20.11.2026; Festlegung des
# Fable-Agenten, kein Wortlaut): Notiz „Entscheidung fehlt seit <Datum>: <Frage>“ (Aufträge von Nachtlauf und
# Tagesroutine) oder Status „Wartet auf OK“, jeweils über 7 Tage. Seit wann „Wartet auf OK“: statusSeit aus
# board.sh export, sonst das jüngste Datum einer Notiz „Rückfrage …“; ohne Datum nicht gezählt.
DATUM = r"(20\d\d-\d\d-\d\d|\d{1,2}\.\d{1,2}\.20\d\d)"
def datum_lesen(s):
    try:
        if "-" in s: return dt.date.fromisoformat(s[:10])
        d, m, j = s.split("."); return dt.date(int(j), int(m), int(d))
    except ValueError: return None
UE_ENTF = []
def ueberfaellig(items, heute, grenze=7):
    aus = []
    for it in items or []:
        t, st, body = it.get("title", ""), it.get("status") or "", it.get("body") or ""
        if st == "Done": continue
        seit, frage = None, ""
        m = re.search(r"Entscheidung fehlt seit " + DATUM + r":?\s*([^\n]*)", body)
        if m: seit, frage = datum_lesen(m.group(1)), m.group(2).strip()
        if st == "Wartet auf OK":
            s2 = datum_lesen(it.get("statusSeit") or "") if it.get("statusSeit") else None
            rf = re.findall(r"Rückfrage[^\n:]*?" + DATUM + r"[^\n:]*:\s*([^\n]*)", body)
            if s2 is None and rf:
                ds = [(datum_lesen(d), f) for d, f in rf if datum_lesen(d)]
                if ds: s2 = max(ds)[0]
            if not frage and rf: frage = rf[-1][1].strip()
            if s2 and (seit is None or s2 < seit): seit = s2
        if seit is None: continue
        tage = (heute - seit).days
        if tage <= grenze: continue
        # gleiche Prüfung wie Abschnitt 8a: Antwort unter der Frage oder „Wartet bewusst bis <Datum ab heute>“ (ohne
        # Fragezeile zählt „Wartet bewusst“ überall; bis 2.12.2026 schloss es auch abgelaufen aus)
        g = entschieden(body, heute, frage, ganz=True)
        if g: UE_ENTF.append("Überfällig: %s – %s" % (t, g))
        else: aus.append((tage, t, frage or "Frage nicht notiert"))
    return sorted(aus, key=lambda x: (-x[0], x[1].lower()))
ueber_e = ueberfaellig(items, HEUTE)
if ueber_e:
    sonst.append("%d Entscheidung%s seit über 7 Tagen offen, siehe Details „Überfällig“" % (len(ueber_e), "en" if len(ueber_e) != 1 else ""))
pause, vd = E("MB_PAUSE") or "", E("MB_VOLLDAMPF") or ""
start = E("MB_START") or "09:00"
rot_zuerst = bool(rot) and kurz.lower().startswith("kein release")
if pause:
    heute = "Tagesroutine pausiert %s – sie beginnt heute nichts." % pause.split(" – ")[0]
else:
    teil = []
    if vd.startswith("Volldampf aktiv"): teil.append("Volldampf (ohne Sparmodus)")
    elif ab is not None and ab > float(E("MB_IM_SOLL") or 3): teil.append("Sparmodus: höchstens kleine Einträge")
    if k5 and k5.isdigit() and int(k5) >= int(E("MB_5H_MAX") or 80): teil.append("wartet zuerst, bis das 5-Stunden-Fenster frei ist")
    was = (["zuerst die rote Prüfung der Nacht"] if rot_zuerst else []) + [einfach(x[1], 70) for x in liste[:3 - rot_zuerst]]
    if was:
        rest = len(liste) - (3 - rot_zuerst)
        heute = "ab %s: %s%s" % (start, "; ".join(was), " (+%d weitere)" % rest if rest > 0 else "")
    elif items is None:
        heute = "ab %s (%s)" % (start, hinweis_board)
    else:
        heute = "ab %s: nichts Passendes offen" % start
    if teil: heute += " – " + ", ".join(teil)
    heute += "."
heute = heute[:1].upper() + heute[1:]
# --- Bericht ---
t = HEUTE.strftime("%d.%m.%Y")
WT = ["Montag", "Dienstag", "Mittwoch", "Donnerstag", "Freitag", "Samstag", "Sonntag"][HEUTE.weekday()]
aufgaben = ["Ja/Nein: " + f for f in fragen] + ["Zu tun: " + s for s in sonst]
ueber = len(aufgaben) - 5
kf = ["- **Nacht:** " + nacht, "- **Tests:** " + tests]
if aufgaben:
    kf.append("- **Heute von dir (%d):**" % len(aufgaben))
    kf += ["  %d. %s" % (i + 1, a) for i, a in enumerate(aufgaben[:5 if ueber <= 0 else 4])]
    if ueber > 0: kf.append("  5. … und %d weitere, siehe Details." % (ueber + 1))
else:
    kf.append("- **Heute von dir:** nichts nötig.")
kf.append("- **Tagesroutine heute (Vorschau, unverbindlich):** " + heute)
kf.append("- **Kontingent:** " + kont)
# Sparmodus-Arbeit (Termin „Sparmodus-Arbeit in den Lücken“, director 8.12.2026): kurze Liste aus dem Abschnitt „Kurz“ der
# Ergebnisdateien von gestern und heute; keine Board-Einträge, der director entscheidet
sp = zeilen("MB_SPAR")
if sp: kf.append("- **Sparmodus-Arbeit (ohne Claude):** " + "; ".join(sp[:5]) + " (Details unten)")
B_ = ["# Bericht %s (%s)" % (t, WT), "", "## Kurzfassung", ""] + kf + ["", "## Details", ""]
def block(titel, inhalt):
    if not inhalt.strip(): return
    B_.extend(["<details><summary>%s</summary>" % titel, "", inhalt.strip(), "", "</details>", ""])
def tiefer(md):
    return re.sub(r"^(#{1,4}) ", lambda m: "#" * min(6, len(m.group(1)) + 2) + " ", md, flags=re.M)
if nb: block("Nachtlauf: ausführlicher Bericht", tiefer(nb))
else: block("Nachtlauf", "- " + nacht)
block("Morgenbrief: alle Zeilen", "\n".join("- " + z for z in zeilen("MB_HANDELN") + zeilen("MB_INFO")))
block("Release, CI und Windows", "\n".join("- " + z for z in zeilen("MB_INFO") if re.match(r"(Release|CI main|Windows):", z)))
ar = abschnitt(nb, "Aufgeräumt")
if ar: block("Aufräumen der Nacht", ar)
for p in zeilen("MB_TB"):
    try: tb = open(p, encoding="utf-8", errors="replace").read()
    except OSError: continue
    d = os.path.basename(p)[:10]
    block("Tagesroutine %s.%s." % (d[8:10], d[5:7]), tiefer(tb))
v = ["Unverbindlich: die erste Plan-Runde der Tagesroutine um %s entscheidet. Ändert der Maintainer den Ablauf von Hand " % start
     + "(Pause, Volldampf, Anweisung im Gespräch), gilt das.", "",
     "- Pause: " + (pause or "keine"), "- Volldampf: " + (vd or "nicht angemeldet")]
if rot_zuerst: v.append("- Vorrang: rote Prüfung der Nacht (Tagesroutine Schritt 1b)")
v += ["", "Reihenfolge nach den Regeln (schwer zuerst; Bugs, Features, Reihen; Bereichsfolge global, Mail, Kalender, Adressbuch, "
      "Aufgaben, Einstellungen, Chat; Alters-Zuschlag +0,5 Stufe je volle 7 Tage, höchstens +1,5, Alter aus dem Anlagedatum, sonst dem ältesten Datum im Text). Ohne „Wartet auf OK“, "
      "Ablauf- und Release-Einträge, ohne Einträge, die auf Push/CI warten; von Reihen nur der nächste Schritt.", ""]
if items is None: v.append("- " + hinweis_board)
else: v += ["%d. %s (%s)" % (i + 1, x[1], x[2]) for i, x in enumerate(liste[:30])] + (["", "… und %d weitere." % (len(liste) - 30)] if len(liste) > 30 else [])
block("Vorschau Tagesroutine: offene Einträge in Regel-Reihenfolge", "\n".join(v))
if sp or zeilen("MB_SPAR_DATEIEN"):
    block("Sparmodus-Arbeit: Ergebnisse (ohne Claude, keine Board-Einträge)", "\n".join(["- " + z for z in sp] or ["- nichts Auffälliges"])
          + "\n\nGesammelt (Bilder vorher und nachher je Abweichung): " + ", ".join(zeilen("MB_SPAR_DATEIEN")))
bd = zeilen("MB_BD")
if bd:
    block("Board-Durchgang: Vorschläge (der Maintainer entscheidet, der director legt vor)",
          "\n".join("- " + " · ".join(z.split("\t")[1:5]) for z in bd))
vb = zeilen("MB_VB")
if vb:
    block("Vorrang-Liste: Befunde der Sparrunden (Board unverändert)",
          "\n".join("- %s: %s – %s (%s)" % tuple((z.split("\t") + ["", "", "", "", ""])[1:5]) for z in vb))
if ueber_e:
    block("Überfällig: Entscheidungen über 7 Tage offen", "\n".join("- %s – %d Tage – %s" % (t, n, f) for n, t, f in ueber_e))
entf = zeilen("MB_ENTFALLEN") + UE_ENTF
if entf:
    block("Schon entschieden, nicht mehr gefragt", "Laut Aufgabenliste schon beantwortet, wartend oder nicht mehr offen:\n\n"
          + "\n".join("- " + z for z in entf))
if len(sys.argv) > 1 and sys.argv[1]:
    with open(sys.argv[1], "w", encoding="utf-8", errors="replace") as f: f.write("\n".join(B_).rstrip() + "\n")
# --- iPhone: höchstens 3 Zeilen plus Hinweis, ohne Pfade und Hashes ---
print("Du musst heute: %d Punkt%s" % (len(aufgaben), "e" if len(aufgaben) != 1 else "") if aufgaben else "Nichts nötig")
print("Nacht: " + voll(einfach(nacht, 160)))
print(voll(einfach(aufgaben[0], 160)) if aufgaben else ("Tests: " + tests if rot else "Heute: " + voll(einfach(heute, 120))))
print("Bericht in der Sitzung neon mit /bericht öffnen")
'

# --- „Gestern nicht gelaufen“ (Maintainer 29.12.2026 „P4“, Wochenplan Entscheidung 2): eine Nachricht an den director an jedem
# Tag, an dem etwas ausfiel, auch wenn kein Brief entsteht; gibt es einen Brief, steht die Zeile dort zusätzlich. Belege je
# Aufgabe: Platte unter /Volumes lesbar (Time Machine, stündlich; „Sicherungsplatte fehlt“), Marke des Zweig-Wächters (08:15),
# Kennzahl „ausgelassen“ des Rundgangs für gestern, Zeile „Board nach Release <Tag>“ im Protokoll des Schließens für jedes
# Release seit dem letzten Brief. Fehlt ein Beleg-Ordner oder eine Beleg-Datei ganz (Dienst nie eingerichtet), wird sie nicht
# bewertet, wie bei der Marke des Zweig-Wächters. Ohne Netz im Trockenlauf; nur lesend, ändert Brief und Vorprüfung nie.
typeset -a NICHT_GELAUFEN
GESTERN_NG=$(date -j -v-1d -f %F $HEUTE +%F 2>/dev/null)
NG_PLATTE=${HALO_MB_PLATTE:-/Volumes/neon.backup}
[[ -d $NG_PLATTE && -r $NG_PLATTE ]] || NICHT_GELAUFEN+=("Sicherungsplatte fehlt (Time Machine, ${NG_PLATTE:t} nicht eingehängt oder nicht lesbar)")
[[ -n $ZW_FEHLER ]] && NICHT_GELAUFEN+=("${ZW_FEHLER%%, Zweige heute*}")
NG_RUNDGANG=${HALO_MB_RUNDGANG:-$HOME/halo-aufgaben/rundgang-kennzahlen.json}
if [[ -r $NG_RUNDGANG && -n $GESTERN_NG ]] && python3 -X utf8 -I -c '
import json, sys
d = json.load(open(sys.argv[1]))
sys.exit(0 if any(x.get("datum") == sys.argv[2] and x.get("status") == "ausgelassen" for x in d) else 1)' $NG_RUNDGANG $GESTERN_NG 2>/dev/null; then
  NICHT_GELAUFEN+=("Rundgang am $GESTERN_NG ausgelassen (Ersatzplatz Montag 08:30)")
fi
NG_BNR=${HALO_MB_BNR_LOG:-$NACHT/board-nach-release.log}
if [[ -n $REL_JSON && -r $NG_BNR ]]; then
  for ngt in ${(f)"$(print -r -- $REL_JSON | SEIT=$T[SEIT] python3 -X utf8 -I -c '
import os, sys, json, datetime as dt
seit = dt.datetime.fromisoformat(os.environ["SEIT"])
for x in json.load(sys.stdin):
    if not x.get("isDraft") and dt.datetime.fromisoformat(x["publishedAt"].replace("Z", "+00:00")) > seit: print(x["tagName"])
' 2>/dev/null)"}; do
    grep -qF "Board nach Release $ngt " $NG_BNR || NICHT_GELAUFEN+=("Schließen nach $ngt nicht gelaufen (keine Zeile im Protokoll des Schließens)")
  done
fi
(( $#NICHT_GELAUFEN )) && INFO+=("Gestern nicht gelaufen: ${(j:; :)NICHT_GELAUFEN}")

# an_director <Text> <Was>: Zustellung an den director; scheitert sie (Sitzung nicht gefunden oder „nicht gesendet“, an_neon
# gibt 1 zurück), geht derselbe Text an neon (Anordnung director 29.12.2026 P4). AN_DIR_WEG nennt danach den Empfänger.
# Prüfhilfe nur im Trockenlauf: HALO_MB_DIRECTOR_FEHLT=1 lässt die Zustellung an den director scheitern.
an_director() {
  AN_DIR_WEG=director
  if [[ -n $TROCKEN && -n $HALO_MB_DIRECTOR_FEHLT ]]; then :
  elif HALO_NEON_SITZUNG=director an_neon "$1" morgenbrief 2>/dev/null; then return 0; fi
  AN_DIR_WEG=neon
  log "$2: Zustellung an den director gescheitert, derselbe Text an neon"
  [[ -n $TROCKEN ]] && print -r -- "TROCKEN: director nicht erreicht, derselbe Text an neon"
  HALO_NEON_SITZUNG=neon an_neon "$1" morgenbrief 2>/dev/null
}
if (( $#NICHT_GELAUFEN )); then
  [[ -n $TROCKEN ]] && print -r -- "Gestern nicht gelaufen: ${(j:; :)NICHT_GELAUFEN}"
  an_director "INFO Gestern nicht gelaufen ($HEUTE): ${(j:; :)NICHT_GELAUFEN}" "Gestern nicht gelaufen" \
    && log "Gestern nicht gelaufen: ${(j:; :)NICHT_GELAUFEN} (an $AN_DIR_WEG)" \
    || log "Gestern nicht gelaufen: Zustellung an den director und an neon gescheitert: ${(j:; :)NICHT_GELAUFEN}"
fi

ART=info; (( $#HANDELN )) && ART=handeln
AUSGABE=$BERICHTE/$HEUTE-bericht.md
[[ -n $TROCKEN ]] && AUSGABE=${HALO_MB_AUSGABE:-}
# Sparmodus-Arbeit: Abschnitt „## Kurz“ der Ergebnisdateien von gestern und heute (tests/sparmodus-ergebnisse.zsh)
typeset -a SPAR_KURZ SPAR_DATEIEN
for f in $NACHT/$(date -j -v-1d -f %F $HEUTE +%F 2>/dev/null)-sparmodus-ergebnisse.md(N) $NACHT/$HEUTE-sparmodus-ergebnisse.md(N); do
  SPAR_DATEIEN+=(${f/#$HOME/~})
  SPAR_KURZ+=(${(f)"$(awk '/^## Kurz/{k=1;next} /^## /{k=0} k && /^- / && !/^- nichts Auffälliges/ {sub(/^- /,""); print}' $f)"})
done
# Board-Durchgang: noch nicht gemeldete Vorschläge (tests/board-durchgang.zsh)
BD_NEU=$(awk -F'\t' '$6 == "neu"' $NACHT/board-durchgang-vorschlaege.txt 2>/dev/null)
# Vorrang-Befunde der Sparrunden (tests/board-abgleich.zsh spar, Termin 10.12.2026 Punkt 3): noch nicht gemeldete Zeilen
VB_NEU=$(awk -F'\t' '$6 == "neu"' $NACHT/vorrang-befunde.txt 2>/dev/null)
ZEILEN=(${(f)"$(MB_BD=$BD_NEU MB_VB=$VB_NEU MB_SPAR=${(F)SPAR_KURZ} MB_SPAR_DATEIEN=${(F)SPAR_DATEIEN} MB_HEUTE=$HEUTE MB_NB=$NB MB_NACHT_ZUSTAND=$NACHT_ZUSTAND MB_HANDELN=${(F)HANDELN} MB_RF_ZEILE=$RF_ZEILE \
  MB_INFO=${(F)INFO} MB_TB=${(F)TB_LISTE} MB_KW=$KW MB_K5=$K5 MB_SOLL=$T[SOLL] MB_SOLL_TEXT=$SOLL_TEXT MB_WIN=$WIN MB_CI=$CI_ZEILE \
  MB_PAUSE=$TR_PAUSE MB_VOLLDAMPF=$TR_VD MB_BOARD=$BOARD_JSON MB_BOARD_INFO=$BOARD_INFO MB_START=$TR_START \
  MB_VOLL=$MB_VOLL MB_HAEUFUNG=$HIER/haeufung.py MB_REPO=$ZR \
  MB_IM_SOLL=$(cv IM_SOLL 3) MB_SPAR_MAX=$(cv SPAR_MAX 10) MB_5H_MAX=$(cv FUENF_STUNDEN_MAX 80) MB_ENTFALLEN=${(F)ENTFALLEN} \
  python3 -X utf8 -I -c $ENTSCHIEDEN_PY$BERICHT_PY "${AUSGABE:+$AUSGABE.neu}")"})
[[ -z $HALO_MB_BOARD && -n $BOARD_JSON ]] && rm -f $BOARD_JSON
(( $#ZEILEN )) || ZEILEN=("Morgenbrief: Bericht ließ sich nicht bauen (python3?)" "Bericht in der Sitzung neon mit /bericht öffnen")
TEXT="Morgenbrief ${HEUTE[9,10]}.${HEUTE[6,7]}.: ${(j: / :)ZEILEN}"

# --- Protokollblick (Punkt 17, Auftrag #86; Entscheidung orga 10.12.2026): genau ein Aufruf, vor allen Ausgängen des
# Briefs (Vorprüfung „kein Brief“, Wochenende, Push). Ohne Modell, harte Grenze HALO_MB_PB_SEK (10 s) über perl alarm
# (macOS hat kein timeout), danach endet die ganze Prozessgruppe (auch Kinder, die die Ausgabe offen halten).
# Ändert nichts am Brief: nur lokale Variablen, Rückgabe immer 0, eine Protokollzeile.
# Schalter: ~/halo-nacht/protokollblick.scharf; fehlt er, nur die Protokollzeile „Protokollblick (Trockenlauf)“, niemand
# wird geweckt. Scharf und neu (Exitcode 3): Wecken von orga über an_neon, danach „zugestellt <Datum>“ an die Ausgabe;
# scheitert es, kommt die Auffälligkeit morgen wieder. Jeder andere Exitcode: Protokollzeile und Meldung nur an neon,
# nie push(). Im Trockenlauf des Briefs läuft er nicht (schreibt nichts nach ~/halo-nacht).
# Probe: HALO_MB_PB_SKRIPT (anderes Zählskript), HALO_MB_PB_SEK (Grenze in Sekunden).
protokollblick() {
  [[ -n $TROCKEN ]] && return 0
  local pb=${HALO_MB_PB_SKRIPT:-$HIER/protokollblick.zsh} aus=$NACHT/protokollblick.txt out rc
  [[ -n $HALO_MB_PB_SKRIPT || -r $pb ]] || pb=$REPO/tests/protokollblick.zsh
  out=$(HALO_PB_NACHT=$NACHT HALO_PB_AUSGABE=$aus HALO_PB_HEUTE=$HEUTE \
    perl -e '$s = shift; $p = fork // exit 126; unless ($p) { setpgrp(0, 0); exec @ARGV or exit 127 }
      setpgrp($p, $p); $SIG{ALRM} = sub { kill "KILL", -$p; exit 142 }; alarm $s; waitpid($p, 0);
      exit(($? & 127) ? 128 + ($? & 127) : $? >> 8)' ${HALO_MB_PB_SEK:-10} zsh $pb </dev/null 2>&1); rc=$?
  out=${${out//$'\n'/ | }[1,160]}
  case $rc in
    0) log "Protokollblick: $out" ;;
    3) if [[ ! -e $NACHT/protokollblick.scharf ]]; then log "Protokollblick (Trockenlauf): $out"
       elif HALO_NEON_SITZUNG=orga an_neon "INFO Protokollblick: neue Auffälligkeit. Bitte nur die Zeilen ohne # in ~/halo-nacht/protokollblick.txt lesen." protokollblick >/dev/null 2>&1; then
         print -r -- "zugestellt $HEUTE" >> $aus
         log "Protokollblick: $out; an orga zugestellt"
       else log "Protokollblick: $out; Zustellung an orga gescheitert, morgen erneut"; fi ;;
    *) log "PROTOKOLLBLICK-FEHLER rc=$rc $out"
       HALO_NEON_SITZUNG=neon an_neon "INFO Protokollblick: Fehler (rc=$rc) $out. Bitte tests/protokollblick.zsh prüfen." protokollblick >/dev/null 2>&1 ;;
  esac
  return 0
}
protokollblick || true

# --- Stand-Abgleich ohne Claude (Board-Pflege, Maintainer 8.12.2026 Punkt 1: täglich und nach jedem Push): tests/board-stand.zsh
# hält oben in jedem Eintrag mit Commit-Kennung eine Zeile „Stand …: … [Abgleich]“ aktuell (board.sh stand), schließt nichts,
# ändert keinen Status, schreibt ~/halo-nacht/board-auffaellig.txt für den Board-Durchgang. Harte Grenze HALO_MB_BS_SEK
# (120 s), Rückgabe immer 0, eine Protokollzeile. Nach jedem Push ruft ihn der Leitstand mit --wenn-neu. Nicht im Trockenlauf.
board_stand() {
  [[ -n $TROCKEN ]] && return 0
  local bs=${HALO_MB_BS_SKRIPT:-$HIER/board-stand.zsh} out
  [[ -n $HALO_MB_BS_SKRIPT || -r $bs ]] || bs=$REPO/tests/board-stand.zsh
  [[ -r $bs ]] || return 0
  out=$(HALO_BS_NACHT=$NACHT HALO_BS_HEUTE=$HEUTE HALO_BS_REPO=$REPO \
    perl -e '$s = shift; $p = fork // exit 126; unless ($p) { setpgrp(0, 0); exec @ARGV or exit 127 }
      setpgrp($p, $p); $SIG{ALRM} = sub { kill "KILL", -$p; exit 142 }; alarm $s; waitpid($p, 0);
      exit(($? & 127) ? 128 + ($? & 127) : $? >> 8)' ${HALO_MB_BS_SEK:-120} zsh $bs </dev/null 2>&1)
  log "${${(f)out}[-1][1,200]:-Stand-Abgleich: keine Ausgabe}"
  return 0
}
board_stand || true

# --- Board-/Vorrang-Abgleich (Maintainer 10.12.2026 „einen automatismus, damit beides täglich up to date gehalten wird“):
# tests/board-abgleich.zsh, ohne Modell, nur lesend am Board, setzt nie einen Status. Harte Grenze HALO_MB_BA_SEK (60 s)
# wie beim Protokollblick; ändert nichts am Brief, Rückgabe immer 0, eine Protokollzeile. „Vorrang-Liste neu sortieren“ geht
# als INFO an den director (Done-Kandidaten entfallen, M2, Maintainer 20.12.2026; fertige Einträge schließt
# tests/board-nach-release.zsh).
# Im Trockenlauf des Briefs läuft er nicht (schreibt nach ~/halo-nacht). Probe: HALO_MB_BA_SKRIPT, HALO_MB_BA_SEK.
board_abgleich() {
  [[ -n $TROCKEN ]] && return 0
  local ba=${HALO_MB_BA_SKRIPT:-$HIER/board-abgleich.zsh} out rc zeilen meld
  [[ -n $HALO_MB_BA_SKRIPT || -r $ba ]] || ba=$REPO/tests/board-abgleich.zsh
  [[ -r $ba ]] || return 0
  out=$(HALO_BA_NACHT=$NACHT HALO_BA_HEUTE=$HEUTE \
    perl -e '$s = shift; $p = fork // exit 126; unless ($p) { setpgrp(0, 0); exec @ARGV or exit 127 }
      setpgrp($p, $p); $SIG{ALRM} = sub { kill "KILL", -$p; exit 142 }; alarm $s; waitpid($p, 0);
      exit(($? & 127) ? 128 + ($? & 127) : $? >> 8)' ${HALO_MB_BA_SEK:-60} zsh $ba </dev/null 2>&1); rc=$?
  zeilen=(${(f)out}); meld=${(F)${(M)zeilen:#MELDUNG director:*}}; zeilen=$zeilen[-1]
  log "${zeilen[1,200]:-Board-Abgleich: keine Ausgabe (rc=$rc)}"
  (( rc == 0 )) || return 0
  [[ -n $meld ]] || return 0
  HALO_NEON_SITZUNG=director an_neon "INFO Board-Abgleich: ${meld//MELDUNG director: /}." board-abgleich >/dev/null 2>&1 \
    || log "Board-Abgleich: Zustellung an director gescheitert, morgen erneut"
  return 0
}
board_abgleich || true
# Vorrang-Befunde der Sparrunden: im Bericht (Block oben, falls er gebaut wird) und, weil die Vorprüfung den Bericht oft
# verwirft, als eine INFO an den director (er sortiert die Liste); nach der Zustellung wird „neu“ zu „gemeldet“, sonst morgen
# erneut. Nicht im Trockenlauf.
if [[ -z $TROCKEN && -n $VB_NEU ]]; then
  ba=${HALO_MB_BA_SKRIPT:-$HIER/board-abgleich.zsh}; [[ -n $HALO_MB_BA_SKRIPT || -r $ba ]] || ba=$REPO/tests/board-abgleich.zsh
  vbz=(${(f)"$(print -r -- $VB_NEU | awk -F'\t' '{print $2 ": " $3 ", " $4 " (" $5 ")"}')"})
  if HALO_NEON_SITZUNG=director an_neon "INFO Vorrang-Befunde der Sparrunden (Board unverändert): ${(j:; :)vbz}. Liste ~/halo-nacht/vorrang-befunde.txt." board-abgleich >/dev/null 2>&1; then
    HALO_BA_NACHT=$NACHT zsh $ba --befunde-gemeldet >/dev/null 2>&1; log "Vorrang-Befunde: $#vbz an den director"
  else log "Vorrang-Befunde: Zustellung an director gescheitert, morgen erneut"; fi
fi

# --- Board-Durchgang (Maintainer 8.12.2026 „Alles andere kommt als Vorschlag in den Morgenbrief“; Board-Pflege 8.12.2026:
# Vorschläge an den director, der freitags höchstens 5 Ja/Nein-Fragen vorlegt): neue Zeilen aus
# ~/halo-nacht/board-durchgang-vorschlaege.txt (tests/board-durchgang.zsh) gehen als eine INFO an den director, danach
# „zugestellt“ (scheitert die Zustellung, kommen sie morgen wieder). Ohne neue Zeilen nichts, auch keine Protokollzeile.
# Im Trockenlauf des Briefs nicht. Der Bericht zeigt sie im Block „Board-Durchgang: Vorschläge“.
board_durchgang_melden() {
  [[ -n $TROCKEN ]] && return 0
  local v=$NACHT/board-durchgang-vorschlaege.txt bd=$HIER/board-durchgang.zsh z n g
  [[ -r $v ]] || return 0
  [[ -r $bd ]] || bd=$REPO/tests/board-durchgang.zsh
  typeset -A G; G=()
  n=0; while IFS=$'\t' read -r _ _ g _ _ z; do [[ $z == neu ]] || continue; (( n++, G[$g]++ )); done < $v
  (( n )) || return 0
  z=(); for g in SCHLIESSEN ZUSAMMENLEGEN VERALTET BEHALTEN; do (( ${G[$g]:-0} )) && z+=("${G[$g]} ${g:l}"); done
  if HALO_NEON_SITZUNG=director an_neon "INFO Board-Durchgang: $n neue Vorschläge (${(j:, :)z}); Liste in ~/halo-nacht/board-durchgang-vorschlaege.txt (Spalte 6 „neu“). Schließen ohne Beleg, Überholtes und alles an Design und Wünschen entscheidet der Maintainer (freitags höchstens 5 Ja/Nein-Fragen, ohne Antwort bleibt der Eintrag offen)." board-durchgang >/dev/null 2>&1; then
    log "Board-Durchgang: $n Vorschläge an den director"
    HALO_BD_NACHT=$NACHT zsh $bd zugestellt >/dev/null 2>&1
  else log "Board-Durchgang: Zustellung an director gescheitert, morgen erneut"; fi
  return 0
}
board_durchgang_melden || true

# --- Vorprüfung, Teil 2 (Maintainer 7.12.2026 „Variante a“): Brief nur, wenn die erste Zeile „Du musst heute …“ lautet
# (Punkte aus HANDELN oder überfällige Entscheidungen), der Bericht nicht gebaut wurde oder die Vorprüfung gestört war (im
# Zweifel Brief). Überfällige Entscheidungen allein (einziger Punkt, kein HANDELN) nur montags (Maintainer 8.12.2026 „ja“).
# Sonst: kein Bericht, keine Meldung, eine Protokollzeile. kontingent-tage.tsv ist schon geschrieben.
typeset -A VP_ART; VP_ART=(rueckfragen a abnahme a aufraeumen a release b notfall-hinweis b notfall b nachtlauf b
  rot-maintainer b kontingent c anmeldung d klasse-c d werkzeug e zweige a)
typeset -a VP_G; VP_G=()
for g in ${(u)HANDELN_NEU}; do VP_G+=("${VP_ART[$g]:-?} $g"); done
(( VP_HLOG )) && VP_G+=("c handeln.log ($VP_HLOG)")
VP_NUR_UE=   # einziger Punkt ist die Zeile „N Entscheidung(en) seit über 7 Tagen offen“ (BERICHT_PY), nichts aus HANDELN
[[ $#HANDELN -eq 0 && $ZEILEN[1] == "Du musst heute: 1 Punkt" && $ZEILEN[3] == "Zu tun: "*" seit über 7 Tagen offen"* ]] && VP_NUR_UE=1
[[ -n $VP_NUR_UE ]] && VP_G+=("a überfällige Entscheidungen (montags)")
[[ $ZEILEN[1] == "Du musst heute"* && $#HANDELN -eq 0 && -z $VP_NUR_UE ]] && VP_G+=("a weitere Punkte im Bericht")
[[ $ZEILEN[1] == ("Du musst heute"*|"Nichts nötig") ]] || VP_G+=("Bericht nicht gebaut (sicher)")
(( $#VP_FEHLER )) && VP_G+=("Vorprüfung gestört (sicher)")
if [[ -n $VP_NUR_UE && $T[WT] -ne 1 && $#VP_FEHLER -eq 0 ]]; then
  VP_TEXT="kein Brief: nur überfällige Entscheidungen, Erinnerung nur montags (Maintainer 8.12.2026); sonst nichts für den Maintainer (${(j:; :)VP_HINWEIS})"
  [[ -n $AUSGABE ]] && rm -f $AUSGABE.neu
  if [[ -n $TROCKEN ]]; then print -r -- "Vorprüfung: $VP_TEXT"; else log "Vorprüfung: $VP_TEXT"; fi
  exit 0
fi
if [[ $ZEILEN[1] == "Nichts nötig" && $#HANDELN -eq 0 && $#VP_FEHLER -eq 0 ]]; then
  VP_TEXT="kein Brief: nichts für den Maintainer (keine offene Frage, keine Meldung „handeln“, keine rote Prüfung nur für ihn, kein wartender Satz; ${(j:; :)VP_HINWEIS})"
  [[ -n $AUSGABE ]] && rm -f $AUSGABE.neu
  if [[ -n $TROCKEN ]]; then print -r -- "Vorprüfung: $VP_TEXT"; else log "Vorprüfung: $VP_TEXT"; fi
  exit 0
fi
[[ -n $AUSGABE && -e $AUSGABE.neu ]] && mv -f $AUSGABE.neu $AUSGABE
if [[ -n $TROCKEN ]]; then print -r -- "Vorprüfung: Brief nötig: ${(j:, :)VP_G}"; else log "Vorprüfung: Brief nötig: ${(j:, :)VP_G}"; fi
if (( $#VP_FEHLER )); then
  an_neon "Morgenbrief-Vorprüfung $HEUTE gestört, Brief zur Sicherheit gebaut: ${(j:; :)VP_FEHLER}" morgenbrief \
    || log "Vorprüfung: Meldung an neon nicht zugestellt"
fi

if [[ -n $TROCKEN ]]; then
  print "Morgenbrief – Trockenlauf (kein Netz, kein echter Push, nichts in ~/halo-nacht${HALO_MB_AUSGABE:+, Bericht nach $HALO_MB_AUSGABE})"
  print "Jetzt $T[JETZT], seit $T[SEIT], Art [$ART]; Meldung zeilenweise:"
  print -rl -- "  "${^ZEILEN}
else
  log "Bericht $AUSGABE, Brief [$ART]: $TEXT"
fi

# --- Wochenende ohne Auffälligkeit: Bericht ja, Meldung nein ---
if [[ -n $WOCHENENDE && $ART == info ]]; then
  if [[ -n $TROCKEN ]]; then print "Wochenende ($T[JETZT]), nichts Auffälliges: Bericht ja, keine Meldung"
  else log "Wochenende – nichts Auffälliges, keine Meldung (Bericht geschrieben)"; fi
  exit 0
fi
# Empfänger (Maintainer 29.12.2026 „P4“): der Brief geht als INFO an den director; aufs iPhone nur die Gründe Anmeldung,
# Berechtigung (Werkzeug) und Notfall, ohne die Info-Zeilen der Prüfungen. Gründe aus handeln.log sind dort schon gezählt
# (Pflichtzeit-Messung): handeln.log nur um neue Gründe ergänzen.
IPHONE=(${(M)HANDELN:#(Anmeldung:|Werkzeug:|Notfall-Pause|Möglicher Notfall)*})
if (( $#IPHONE )); then
  IPHONE_TEXT="Morgenbrief ${HEUTE[9,10]}.${HEUTE[6,7]}.: Du musst heute: ${(j: / :)IPHONE}"
  if [[ $#HANDELN_NEU -eq 0 ]]; then
    HALO_HANDELN_LOG=/dev/null push "$IPHONE_TEXT" morgenbrief handeln
  else
    push "$IPHONE_TEXT" morgenbrief handeln
  fi
fi
an_director "INFO $TEXT" Morgenbrief \
  || log "Morgenbrief: Zustellung an den director und an neon gescheitert"
exit 0
