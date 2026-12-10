#!/bin/zsh
# Protokollblick (Punkt 17, Auftrag #86; Entscheidung Fable 27.11.2026, ~/halo-berichte/2026-11-27-orga-protokollblick.md;
# Entwurf orga 8.12.2026, ~/halo-orga/protokollblick-zaehlskript-entwurf.md, übernommen mit Korrekturen der Gegenprüfung).
# Zählt ohne Modell die Protokolle der Dienste und Skripte von orga (Leitstand, Morgenbrief, Aufräumen der Nacht,
# Aufräumen nach dem Release, Auslastung). Auffällig: dieselbe Fehlerzeile an drei Kalendertagen in Folge, oder ein Lauf
# endet dreimal in Folge mit Ergebnis 0, obwohl Arbeit vorlag (Läufe zählen, nicht Tage).
#   zsh tests/protokollblick.zsh                          Tageslauf: schreibt NUR die Ausgabedatei (~/halo-nacht/protokollblick.txt)
#   zsh tests/protokollblick.zsh rueckblick <JJJJ-MM-TT>  Rückblick ab Datum bis heute: nur Ausgabe auf den Bildschirm
# Exitcode: 0 nichts Neues, 3 mindestens eine neue Auffälligkeit, sonst Fehler (der Aufrufer meldet ihn an neon).
# Liest nur; kein Netz, kein Claude, kein push(), kein an_neon (das macht der Aufrufer). Ungültige UTF-8-Bytes stören nicht.
# Merkliste: Zeilen „# NEU <Schlüssel>“ / „# gemeldet <Schlüssel>“ in derselben Ausgabedatei; NEU gilt erst als gemeldet,
# wenn der Aufrufer nach der Zustellung „zugestellt <Datum>“ angehängt hat. Der Schlüssel enthält keinen Tag: eine
# Auffälligkeit, die länger dauert als das Lesefenster (31 Tage) oder deren erste Protokolle gelöscht sind, bleibt
# „bekannt“; verschwindet sie und kommt wieder, ist sie neu. „# OFFEN“: neu, aber nicht mehr in den 10 Zeilen, gilt
# deshalb trotz „zugestellt“ nicht als gemeldet.
# Schalter scharf (Datei ~/halo-nacht/protokollblick.scharf, fehlt = aus) und Wecken von orga liegen beim Aufrufer
# (tests/morgenbrief.sh); dieses Skript weckt nie. „erkannt“ = Tag, an dem die Schwelle erreicht ist, „seit“ = erster Tag
# der Serie, beide stehen in jeder Zeile (Entscheidung orga 10.12.2026).
# Zum Proben: HALO_PB_NACHT (Ordner der Protokolle), HALO_PB_AUSGABE (Ausgabedatei), HALO_PB_HEUTE (JJJJ-MM-TT).
# Test: zsh tests/protokollblick_test.zsh
emulate -L zsh
exec python3 -X utf8 -I - "$@" <<'PY'
import os, re, sys, time, unicodedata
from datetime import date, timedelta

T0 = time.monotonic()
NACHT = os.environ.get("HALO_PB_NACHT") or os.path.expanduser("~/halo-nacht")
AUSGABE = os.environ.get("HALO_PB_AUSGABE") or os.path.join(NACHT, "protokollblick.txt")
HEUTE = date.fromisoformat(os.environ.get("HALO_PB_HEUTE") or date.today().isoformat())
SCHWELLE = 3
FENSTER = 31          # Tage zurück, die gelesen werden
MAX_SEK = 8           # Notbremse Laufzeit (die harte Grenze von 10 s setzt der Aufrufer)
MAX_BYTES = 20_000_000
ZEILE_MAX = 160
MODUS = sys.argv[1] if len(sys.argv) > 1 else "tag"
if MODUS == "rueckblick":
    if len(sys.argv) < 3:
        print("Aufruf: protokollblick.zsh rueckblick <JJJJ-MM-TT>", file=sys.stderr)
        sys.exit(2)
    VON = date.fromisoformat(sys.argv[2])
elif MODUS == "tag":
    VON = HEUTE - timedelta(days=FENSTER)
else:
    print("unbekannter Modus: %s (tag oder rueckblick)" % MODUS, file=sys.stderr)
    sys.exit(2)
TS = re.compile(r"^(\d{4}-\d\d-\d\d) \d\d:\d\d:\d\d ")

def lesen(pfad):
    """Datei als Zeilen; ungültige UTF-8-Bytes werden zu U+FFFD, nie ein Abbruch. Fehlt sie: leere Liste.
    Große Dateien (Leitstand wächst ohne Ende): nur die letzten MAX_BYTES, erste angeschnittene Zeile verworfen."""
    try:
        with open(pfad, "rb") as f:
            f.seek(0, 2)
            groesse = f.tell()
            f.seek(max(0, groesse - MAX_BYTES))
            roh = f.read(MAX_BYTES)
    except OSError:
        return []
    zz = unicodedata.normalize("NFC", roh.decode("utf-8", "replace")).splitlines()
    return zz[1:] if groesse > MAX_BYTES else zz

def schluessel(text):
    """Fehlerzeile vergleichbar machen: ohne Zeitstempel, ohne Zahlen, ohne Klammer-Zusatz am Ende, Leerraum zusammengefasst."""
    text = TS.sub("", text)
    text = re.sub(r"\s*\([^()]*\)\s*$", "", text)     # Zusatz in Klammern am Ende, z. B. „(fetch)“
    text = re.sub(r"\d+", "#", text)
    text = re.sub(r"\s+", " ", text).strip()
    return text[:120]

def bremse():
    if time.monotonic() - T0 > MAX_SEK:
        raise TimeoutError("Laufzeit über %d s" % MAX_SEK)

def tag_dateien(endung):
    """{Datum: Pfad} für <NACHT>/<JJJJ-MM-TT><endung>.log im Fenster, aufsteigend."""
    erg = {}
    for i in range((HEUTE - VON).days, -1, -1):
        d = HEUTE - timedelta(days=i)
        p = os.path.join(NACHT, d.isoformat() + endung + ".log")
        if os.path.isfile(p):
            erg[d] = p
    return erg

# ---------- Sammeln: Fehlerzeilen je Tag, Läufe mit Ergebnis ----------
fehler = {}     # (dienst, schluessel) -> {datum: beispielzeile}
laeufe = {}     # dienst -> [(datum, null_trotz_arbeit: bool, beispiel)]
zaehl = {}      # (datum, dienst, art) -> anzahl   (für die Tagestabelle)

def fehler_merken(dienst, d, zeile):
    if d < VON or d > HEUTE:
        return
    k = (dienst, schluessel(zeile))
    fehler.setdefault(k, {}).setdefault(d, zeile.strip())
    zaehl[(d, dienst, "fehler")] = zaehl.get((d, dienst, "fehler"), 0) + 1

def lauf_merken(dienst, d, null, beispiel):
    if d < VON or d > HEUTE:
        return
    laeufe.setdefault(dienst, []).append((d, null, beispiel.strip()))
    zaehl[(d, dienst, "null" if null else "lauf")] = zaehl.get((d, dienst, "null" if null else "lauf"), 0) + 1

# 1) Leitstand: eine Datei. Zeilen mit Zeitstempel und „nicht lesbar“, „FEHLER“ oder „WARNUNG“; dazu Zeilen ohne
#    Zeitstempel, die mit „fatal:“ beginnen (git; Fehlerzeile laut Fable 27.11., Entscheidung orga 10.12.2026). Sie
#    stehen vor der Zeile mit Zeitstempel, die ihre Folge nennt, und bekommen deren Datum; am Dateiende das Datum der
#    letzten Änderung der Datei. Andere Zeilen ohne Zeitstempel (error:, gh, Hinweise von git) zählen nicht.
LS_FEHLER = re.compile(r"nicht lesbar|FEHLER|WARNUNG")
LS_PFAD = os.path.join(NACHT, "leitstand", "leitstand.log")
offen = []
for z in lesen(LS_PFAD):
    m = TS.match(z)
    if not m:
        if z.startswith("fatal:"):
            offen.append(z)
        continue
    try:
        d = date.fromisoformat(m.group(1))
    except ValueError:
        continue
    for f in offen:
        fehler_merken("Leitstand", d, f[:ZEILE_MAX])
    offen = []
    if LS_FEHLER.search(z):
        fehler_merken("Leitstand", d, z[:ZEILE_MAX])
if offen:
    try:
        d = date.fromtimestamp(os.path.getmtime(LS_PFAD))
    except OSError:
        d = HEUTE
    for f in offen:
        fehler_merken("Leitstand", d, f[:ZEILE_MAX])
bremse()

# 2) Morgenbrief: <D>-morgenbrief.log. Arbeit = Zeile „Brief [“ (nicht Wochenende, nicht pausiert); Ergebnis = gesendet.
for d, p in tag_dateien("-morgenbrief").items():
    zz = lesen(p)
    arbeit = any("Brief [" in z for z in zz) and not any(
        "Wochenende – nichts Auffälliges" in z or "ÜBERSPRUNGEN morgenbrief" in z for z in zz)
    gesendet = any("Push: gesendet" in z or z.strip() == "gesendet" for z in zz)
    for z in zz:
        if re.search(r"PUSH-FEHLER|AN-NEON-FEHLER|ließ sich nicht bauen", z):
            fehler_merken("Morgenbrief", d, z[:ZEILE_MAX])
    if arbeit:
        lauf_merken("Morgenbrief", d, not gesendet, next((z for z in zz if "Brief [" in z), "")[:ZEILE_MAX])
bremse()

# 3) Aufräumen der Nacht: <D>.log, Zeile „Aufräumen: Aufgeräumt: <a> | … Rest mit Risiko, nichts angefasst: <r>“
AUFR = re.compile(r"Aufr\S{1,3}umen: Aufger\S{1,3}umt: (\d+)")
REST = re.compile(r"Rest mit Risiko, nichts angefasst: (\d+)")
for d, p in tag_dateien("").items():
    treffer = None
    for z in lesen(p):
        if "FEHLER" in z and re.search(r"Aufr\S{1,3}umen", z):
            fehler_merken("Aufräumen Nacht", d, z[:ZEILE_MAX])
        m = AUFR.search(z)
        if m:
            r = REST.search(z)
            treffer = (int(m.group(1)), int(r.group(1)) if r else 0, z)
    if treffer:                      # letzter Lauf des Tages zählt
        a, r, z = treffer
        lauf_merken("Aufräumen Nacht", d, a == 0 and r > 0, z[:ZEILE_MAX])
bremse()

# 4) Aufräumen nach dem Release: eine Datei; ein Lauf = eine Zeile „Board geschlossen …“
kand = {}
for z in lesen(os.path.join(NACHT, "aufraeumen-nach-release.log")):
    m = TS.match(z)
    if not m:
        continue
    try:
        d = date.fromisoformat(m.group(1))
    except ValueError:
        continue
    v = re.search(r" (v\d+\.\d+\.\d+) ", z)
    ver = v.group(1) if v else "?"
    k = re.search(r"(\d+) Board-Eintr\S+, (\d+) offene Issues", z)
    if k:
        kand[ver] = int(k.group(1)) + int(k.group(2))
    e = re.search(r"Claude beendet \(Exitcode (\d+)\)", z)
    if "FEHLER" in z or (e and e.group(1) != "0"):
        fehler_merken("Aufräumen Release", d, z[:ZEILE_MAX])
    g = re.search(r"Board geschlossen (\d+), Issues geschlossen (\d+), an den Maintainer (\d+)", z)
    if g:
        summe = sum(int(x) for x in g.groups())
        lauf_merken("Aufräumen Release", d, summe == 0 and kand.get(ver, 0) > 0, z[:ZEILE_MAX])
bremse()

# 5) Auslastung (nur im Volldampf): <D>-auslastung.log, Zeilen mit FEHLER
for d, p in tag_dateien("-auslastung").items():
    for z in lesen(p):
        if "FEHLER" in z:
            fehler_merken("Auslastung", d, z[:ZEILE_MAX])
bremse()

# ---------- Auswerten bis Stichtag ----------
def auffaellig(stichtag):
    """Aktive Auffälligkeiten am Stichtag: {schluessel: (dienst, zeichen, seit, erkannt, beispiel)}.
    Schlüssel ohne Datum (siehe Kopf): F|<Dienst>|<Fehlerzeile> bzw. N|<Dienst>."""
    erg = {}
    for (dienst, k), tage in fehler.items():
        # Serie von Kalendertagen, die am Stichtag oder am Vortag endet
        ende = stichtag if stichtag in tage else stichtag - timedelta(days=1)
        if ende not in tage:
            continue
        seit = ende
        while seit - timedelta(days=1) in tage:
            seit -= timedelta(days=1)
        if (ende - seit).days + 1 >= SCHWELLE:
            erg["F|%s|%s" % (dienst, k)] = (dienst, "Fehler 3 Tage", seit,
                                            seit + timedelta(days=SCHWELLE - 1), tage[seit])
    for dienst, ll in laeufe.items():
        ll = [x for x in ll if x[0] <= stichtag]
        n = 0
        for x in reversed(ll):
            if not x[1]:
                break
            n += 1
        if n >= SCHWELLE:
            serie = ll[len(ll) - n:]
            erg["N|%s" % dienst] = (dienst, "Ergebnis 0 dreimal", serie[0][0], serie[SCHWELLE - 1][0], serie[0][2])
    return erg

def zeile(art, a):
    dienst, zeichen, seit, erkannt, bsp = a
    t = "%s %s | %s | seit %s | erkannt %s | %s" % (art, dienst, zeichen, seit.strftime("%d.%m."),
                                                  erkannt.strftime("%d.%m."), bsp)
    return t[:ZEILE_MAX]

def gemeldet_lesen():
    """Merkliste = eigene letzte Ausgabe: „gemeldet“ gilt als bekannt; „NEU“ nur, wenn der Aufrufer danach die Zeile
    „zugestellt <Datum>“ angehängt hat; „OFFEN“ nie."""
    zz = lesen(AUSGABE)
    zugestellt = any(z.startswith("zugestellt ") for z in zz)
    bekannt = set()
    for z in zz:
        m = re.match(r"^# (NEU|gemeldet) (.+)$", z)
        if m and (m.group(1) == "gemeldet" or zugestellt):
            bekannt.add(m.group(2))
    return bekannt

def tagestabelle(von, bis):
    aus = []
    d = von
    while d <= bis:
        teile = []
        for dienst in ("Leitstand", "Morgenbrief", "Aufräumen Nacht", "Aufräumen Release", "Auslastung"):
            f = zaehl.get((d, dienst, "fehler"), 0)
            n = zaehl.get((d, dienst, "null"), 0)
            l = zaehl.get((d, dienst, "lauf"), 0)
            if f or n or l:
                teile.append("%s F%d L%d N%d" % (dienst, f, l + n, n))
        aus.append("%s %s" % (d.strftime("%d.%m."), "; ".join(teile) or "-"))
        d += timedelta(days=1)
    return aus

if MODUS == "rueckblick":
    bekannt = set()
    aus = ["Protokollblick Rückblick %s bis %s (nur lesen, nichts gemeldet)" % (VON, HEUTE)]
    d = VON
    while d <= HEUTE:
        akt = auffaellig(d)
        for k, a in sorted(akt.items()):
            if k not in bekannt:
                aus.append("%s %s" % (d.strftime("%d.%m."), zeile("NEU", a)))
        bekannt = set(akt)          # verschwunden = fällt heraus, kommt es wieder, ist es neu
        d += timedelta(days=1)
    aus += ["", "Zahlen je Tag (F Fehlerzeilen, L Läufe, N davon Ergebnis 0 trotz Arbeit):"] + tagestabelle(VON, HEUTE)
    print("\n".join(aus))
    sys.exit(0)

akt = auffaellig(HEUTE)
bekannt = gemeldet_lesen()
neu = {k: a for k, a in akt.items() if k not in bekannt}
kopf = "Protokollblick %s: %d neu, %d bekannt" % (HEUTE.strftime("%d.%m.%Y"), len(neu), len(akt) - len(neu))
aus = [kopf]
gezeigt = set()
for k, a in sorted(neu.items()):
    if len(aus) < 10:
        aus.append(zeile("NEU", a))
        gezeigt.add(k)
for k, a in sorted(akt.items()):
    if k not in neu and len(aus) < 10:
        aus.append(zeile("bekannt", a))
merk = ["# %s %s" % (("NEU" if k in gezeigt else "OFFEN") if k in neu else "gemeldet", k) for k in sorted(akt)]
tab = ["# Zahlen: " + z for z in tagestabelle(HEUTE - timedelta(days=2), HEUTE)]
tmp = AUSGABE + ".neu"
with open(tmp, "w", encoding="utf-8") as f:
    f.write("\n".join(aus + merk + tab) + "\n")
os.replace(tmp, AUSGABE)
print(kopf)
sys.exit(3 if neu else 0)
PY
