#!/usr/bin/env python3
"""Rundgang D1 (Sparmodus-Arbeit, Aufnahme ohne KI): feste Bilder je Bereich für den designer.

Nur über ui_tour.py aufrufen, damit belegt() und verwaiste_tb_beenden (lauf-hilfen.zsh) den Lauf als Testlauf sehen:

    python3 tests/ui_tour.py --d1 --xpi <paket> --port 2857 [--dark] --out <ordner> [--ohne kompakt,today-zu]

Bedingungen des designer (über director 7.12.2026, ~/halo-nacht/lauf-b-bedingungen-designer.md und termine.txt):
nur das Testprofil mit den erfundenen Daten aus ui_tour.py (DATA_JS), nur macOS, Bilder per drawSnapshot im echten
Faktor (layout.css.devPixelsPerPx, devicePixelRatio = Faktor), feste Dateinamen
    <bereich>-<hell|dunkel>-<eingeblendet|schwebend>-<breite>[-today-zu|-kompakt].png
Bereiche mail, adressbuch, kalender, aufgaben, chat, einstellungen; je Bereich ein gewählter Eintrag (Mail mit gewählter
Mail und aufgeklappten Favoriten samt Konto).
  standard  1500 × 900 (Fenster des Testprofils), größtmöglicher Faktor bis 2; Seitenleiste eingeblendet und schwebend;
            Today Pane in Mail offen, dazu ein Bild mit Today Pane zu (-today-zu); Mail in Dichte Kompakt (-kompakt);
            im Kalender gibt es die Today Pane bei halo.spaces nicht (Hinweis in der LIES-MICH)
  1280      1280 × 900 mit offenem Today Pane, wo es sie gibt; größtmöglicher Faktor bis 2; eingeblendet und schwebend
  960       960 CSS-px breit, Today Pane zu, Faktor 2 (Höhe so groß, wie der Bildschirm bei Faktor 2 zulässt)
Der Faktor hängt an der Höhe des Bildschirms (macOS begrenzt die Fensterhöhe, nicht die Breite). Je Schema entsteht
<out>/d1-<hell|dunkel>.json mit einer Zeile je Bild (Name, ok, Faktor, Fenster, devicePixelRatio, Abweichung, Hinweis); daraus
schreibt tests/rundgang-d1.zsh die LIES-MICH.
"""

import base64
import json
import os
import shutil
import sys
import time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import halo_test as ht  # noqa: E402

BEREICHE = ("mail", "adressbuch", "kalender", "aufgaben", "chat", "einstellungen")
# Today Pane: im Kalender blendet halo.spaces sie aus (Knopf unsichtbar), deshalb dort immer zu und ohne Bild -today-zu
MIT_TODAY = ("mail",)
# Fenster je Breite (CSS-px); Höhe None = so hoch, wie der Bildschirm beim Faktor zulässt
# Festes Datum der Testprofile im Rundgang (ein Dienstag): Kalendertermine und die Wochenansicht hängen daran, nicht am
# Tagesdatum, damit der Bildvergleich mit dem letzten Release nicht täglich Abweichungen meldet. Nur Testprofil.
FESTDATUM = "2026-03-03"
FEST_JS = f'const FESTDATUM = "{FESTDATUM}";\n'
BREITEN = {"standard": (1500, 900), "1280": (1280, 900), "960": (960, None)}
ZIEL_FAKTOR = 2.0

# Bereich öffnen und einen Eintrag wählen (Hilfen aus PRELUDE und ui_tour.TOUR_JS)
GEHE = {
    "mail": r"""const p = await pick("Inbox", "Treffen am Donnerstag"); const ad = p.document;
      // Favoriten und das Konto (Lokale Ordner) aufklappen
      for (const li of ad.querySelectorAll("#folderTree > li.collapsed, #folderTree > li > ul > li.collapsed")) {
        if (typeof p.folderTree?.expandRow == "function") p.folderTree.expandRow(li); else li.classList.remove("collapsed"); }
      await wait(600); return !!p.gDBView?.hdrForFirstSelectedMessage;""",
    "adressbuch": r"""const ab = await toBook(); await selectCard(ab, "Anna Beispiel"); return ab.document.getElementById("cards").selectedIndex >= 0;""",
    "kalender": r"""await toCalendar(); w.switchCalendarView("week"); w.currentView().goToDay(anker()); await wait(1200);
      const b = [...d.querySelectorAll("#week-view calendar-event-box")].find(x => x.occurrence?.title == "Teamrunde");
      if (b) { w.currentView().setSelectedItems([b.occurrence]); await wait(900); } return !!b;""",
    "aufgaben": r"""await toTasks(); const t = d.getElementById("calendar-task-tree"); await until(() => t.view?.rowCount > 0, 5000);
      d.getElementById("opt_all_filter")?.click(); await wait(800); if (t.view?.rowCount) t.view.selection.select(0); await wait(1200);
      return !!t.view?.rowCount;""",
    "chat": r"""tm.openTab("chat", {}); await wait(1500); const lb = d.getElementById("contactlistbox");
      const it = await until(() => [...lb.querySelectorAll("richlistitem")].find(i => i.getAttribute("displayname") == "#halo"), 8000);
      if (it) { lb.selectedItem = it; await wait(2000); } return !!it;""",
    "einstellungen": r"""await prefs("paneGeneral"); return true;""",
}

HILFEN = r"""
const anker = () => { const t = cal.dtz.now(); const [y, mo, dd] = FESTDATUM.split("-").map(Number); t.day = 1; t.year = y; t.month = mo - 1; t.day = dd; return t; };
const today = async on => { const c = d.getElementById("calendar_toggle_todaypane_command");
  if (!!w.TodayPane?.isVisible != on && c && !c.hasAttribute("disabled")) { c.doCommand(); await until(() => !!w.TodayPane.isVisible == on, 3000); await wait(1200); }
  return !!w.TodayPane?.isVisible; };
const leiste = async aus => { await toMail();
  if (w.gSpacesToolbar.isHidden != aus) { d.getElementById("spacesPinnedButton").click();
    await until(() => w.gSpacesToolbar.isHidden == aus && !w.__mcSpacesAnimating && !tm.currentAbout3Pane?.__mcAnimating, 3000); }
  await wait(600); return w.gSpacesToolbar.isHidden; };
"""


def szenen(ohne=()):
    """Alle Bilder eines Schemas in Aufnahme-Reihenfolge (je Breite erst eingeblendet, dann schwebend, dann Zusätze)."""
    out = []
    for breite in BREITEN:
        zustaende = ("eingeblendet",) if breite == "960" else ("eingeblendet", "schwebend")
        for z in zustaende:
            for b in BEREICHE:
                tp = breite == "1280" or (breite == "standard" and b in MIT_TODAY)
                out.append({"bereich": b, "breite": breite, "seitenleiste": z, "today": tp, "zusatz": ""})
        if breite == "standard":
            if "today-zu" not in ohne:
                out += [{"bereich": b, "breite": breite, "seitenleiste": "eingeblendet", "today": False, "zusatz": "today-zu"} for b in MIT_TODAY]
            if "kompakt" not in ohne:
                out.append({"bereich": "mail", "breite": breite, "seitenleiste": "eingeblendet", "today": True, "zusatz": "kompakt"})
    return out


def name(s, schema):
    return f"{s['bereich']}-{schema}-{s['seitenleiste']}-{s['breite']}" + (f"-{s['zusatz']}" if s["zusatz"] else "") + ".png"


class D1:
    def __init__(self, m, schema, out):
        self.m, self.schema, self.out = m, schema, out
        self.zeilen = []
        self.fenster = (0, 0)
        self.faktor = 1.0

    def js(self, body):
        import ui_tour as ut
        return self.m.js(FEST_JS + ut.TOUR_JS + HILFEN + body)

    def zeiger(self, x, y):
        self.m.cmd("WebDriver:PerformActions", {"actions": [{"type": "pointer", "id": "maus", "parameters": {"pointerType": "mouse"},
                                                             "actions": [{"type": "pointerMove", "x": int(x), "y": int(y), "origin": "viewport", "duration": 30}]}]})
        self.m.cmd("WebDriver:ReleaseActions", {})

    def fenster_setzen(self, breite):
        """Faktor und Fenstergröße: größtmöglicher Faktor in Schritten von 0,25 bis 2, der die Höhe zulässt (960: immer 2)."""
        bw, bh = BREITEN[breite]
        r = self.js("""Services.prefs.setCharPref("layout.css.devPixelsPerPx", "1"); await wait(800);
          return { ah: w.screen.availHeight, dpr: w.devicePixelRatio };""")
        hoch = r["ah"] * r["dpr"]   # nutzbare Höhe in Bildschirmpunkten
        if bh is None:
            f = ZIEL_FAKTOR
            bh = int(hoch // f)
        else:
            f = max(1.0, min(ZIEL_FAKTOR, int(hoch / bh * 4) / 4))
        # Today Pane vorher zu: offen hält sie das Fenster über der Mindestbreite (1290 statt 1280)
        r = self.js(f"""await toMail(); await today(false); Services.prefs.setCharPref("layout.css.devPixelsPerPx", "{f}"); await wait(1200);
          w.moveTo(0, 0); w.resizeTo({bw}, {bh}); await until(() => Math.abs(w.innerWidth - {bw}) < 2 && Math.abs(w.innerHeight - {bh}) < 2, 3000); await wait(1200);
          return {{ iw: w.innerWidth, ih: w.innerHeight, dpr: w.devicePixelRatio }};""")
        self.faktor, self.fenster, self.dpr = f, (round(r["iw"]), round(r["ih"])), r["dpr"]
        ab = []
        if abs(r["iw"] - bw) >= 2 or abs(r["ih"] - bh) >= 2:
            ab.append(f"Fenster {r['iw']:.0f} × {r['ih']:.0f} statt {bw} × {bh}")
        self.fenster_ab = ab   # ein Faktor unter 2 ist keine Abweichung (director 7.12.2026), er steht in der LIES-MICH
        print(f"Breite {breite}: Fenster {self.fenster[0]} × {self.fenster[1]} CSS-px, Faktor {f:g}, devicePixelRatio {r['dpr']}", flush=True)

    def aufnahme(self, pfad):
        bg = "rgb(30,30,30)" if self.schema == "dunkel" else "white"
        r = self.js(f"""const bm = await w.browsingContext.currentWindowGlobal.drawSnapshot(null, {self.faktor}, "{bg}");
          const cv = d.createElementNS("http://www.w3.org/1999/xhtml", "canvas"); cv.width = bm.width; cv.height = bm.height;
          cv.getContext("2d").drawImage(bm, 0, 0); return {{ b: bm.width, h: bm.height, png: cv.toDataURL("image/png").split(",")[1] }};""")
        with open(pfad, "wb") as f:
            f.write(base64.b64decode(r["png"]))
        return r["b"], r["h"]

    def lauf(self, liste):
        breite = zustand = None
        for s in liste:
            n = name(s, self.schema)
            ab, hinweis = [], ""
            ok = False
            try:
                if s["breite"] != breite:
                    if zustand == "schwebend":
                        self.js("await leiste(false); return 1;")
                    self.fenster_setzen(s["breite"])
                    breite, zustand = s["breite"], None
                if s["seitenleiste"] != zustand:
                    aus = self.js(f"return await leiste({'true' if s['seitenleiste'] == 'schwebend' else 'false'});")
                    if aus != (s["seitenleiste"] == "schwebend"):
                        ab.append("Seitenleiste ließ sich nicht umschalten")
                    zustand = s["seitenleiste"]
                if s["zusatz"] == "kompakt":
                    self.js('Services.prefs.setIntPref("mail.uidensity", 0); await wait(1500); return 1;')
                gewaehlt = self.js(GEHE[s["bereich"]])
                if not gewaehlt:
                    ab.append("kein Eintrag gewählt")
                tp = self.js(f"return await today({'true' if s['today'] else 'false'});")
                if tp != s["today"]:
                    if s["today"] and s["bereich"] not in MIT_TODAY:
                        hinweis = "Today Pane gibt es in diesem Bereich nicht"
                    else:
                        ab.append(f"Today Pane {'zu' if s['today'] else 'offen'} (ließ sich nicht umschalten)")
                w, h = self.fenster
                if s["seitenleiste"] == "schwebend":
                    self.zeiger(min(400, w - 10), h / 2)
                    self.zeiger(1, h / 2)
                    st = self.js('await until(() => w.__mcSideFloatState?.() == "on", 3000); await wait(500); return w.__mcSideFloatState?.() || "off";')
                    if st != "on":
                        ab.append(f"schwebt nicht (Zustand {st})")
                else:
                    self.zeiger(w - 3, h - 3)   # Zeiger aus Liste und Leiste (keine Hover-Zustände)
                    self.js("await wait(400); return 1;")
                bb, bh = self.aufnahme(os.path.join(self.out, n))
                if abs(bb - w * self.faktor) > 2 or abs(bh - h * self.faktor) > 2:
                    ab.append(f"Bild {bb} × {bh}")
                ok = True
            except Exception as e:
                ab.append(f"FEHLER {str(e).splitlines()[0][:160]}")
            finally:
                if s["zusatz"] == "kompakt":
                    try:
                        self.js('Services.prefs.clearUserPref("mail.uidensity"); await wait(800); return 1;')
                    except Exception:
                        pass
                if s["seitenleiste"] == "schwebend":
                    try:
                        w, h = self.fenster
                        self.zeiger(w - 3, h / 2)
                        self.js('await until(() => w.__mcSideFloatState?.() != "on", 2500); return 1;')
                    except Exception:
                        pass
            z = {"name": n, "ok": ok, "faktor": self.faktor, "fenster": list(self.fenster), "dpr": self.dpr,
                 "abweichung": "; ".join(self.fenster_ab + ab), "hinweis": hinweis}
            self.zeilen.append(z)
            print(f"{'OK' if ok and not ab else 'ABWEICHUNG' if ok else 'FEHLT'} {n}" + (f" – {z['abweichung']}" if z["abweichung"] else ""), flush=True)
            if not ok and "Marionette" in z["abweichung"]:
                break


def main(args):
    """Aufruf aus ui_tour.py (--d1). Exitcode 0 nur, wenn jedes Bild entstanden ist."""
    import ui_tour as ut
    if args.port == ht.PORT:
        sys.exit(f"Port {ht.PORT} gehört dem normalen Testlauf – bitte einen eigenen Port wählen (--port)")
    if sys.platform != "darwin":
        sys.exit("Rundgang D1 nur unter macOS")
    xpi = args.xpi
    if not xpi or not os.path.exists(xpi):
        sys.exit("Kein Paket (--xpi)")
    out = os.path.abspath(args.out)
    if out.startswith(ht.ROOT + os.sep):
        sys.exit("Bilder nie ins Repo (Bedingung 3 des designer)")
    os.makedirs(out, exist_ok=True)
    schema = "dunkel" if args.dark else "hell"
    ohne = tuple(x for x in (args.ohne or "").split(",") if x)
    liste = szenen(ohne)
    profile = ht.create_profile(xpi, args.port, args.dark, prefix="halo-d1-")
    print(f"Rundgang D1 {schema} · {len(liste)} Bilder · Profil {profile}", flush=True)
    proc = ht.start_thunderbird(args.tb, profile, args.tb_log)
    from testserver import MailServers
    servers = MailServers()
    d1 = None
    t0 = time.time()
    try:
        if not ht.wait_port(args.port):
            sys.exit("Thunderbird hat Marionette nicht geöffnet")
        time.sleep(8)
        m = ut.connect(args.port)
        info = m.js("return { pid: Services.appinfo.processID, profile: PathUtils.profileDir };")
        if info["pid"] != proc.pid or os.path.realpath(info["profile"]) != os.path.realpath(profile):
            sys.exit(f"Marionette auf Port {args.port} gehört nicht zum gestarteten Test-Thunderbird ({info})")
        m.js("""for (const x of [...Services.wm.getEnumerator(null)]) if (!x.location.href.includes("messenger.xhtml")) x.close();
                w.moveTo(0, 0); w.resizeTo(1500, 900); await wait(800); return 1;""")
        print(f"Testdaten: {json.dumps(m.js(FEST_JS + ut.TOUR_JS + ut.DATA_JS), ensure_ascii=False)}", flush=True)
        m.cmd("WebDriver:SetTimeouts", {"script": 120000})
        print(f"Chat: {json.dumps(m.js(ut.TOUR_JS + ut.SERVER_JS % servers.irc_port), ensure_ascii=False)}", flush=True)
        servers.irc.say("#halo", "anna", "Hallo! Kommst du morgen zum Treffen?")
        servers.irc.say("#halo", "ben", "Ich bringe die Unterlagen mit.")
        m.cmd("WebDriver:SetTimeouts", {"script": 60000})
        m.js("await wait(2500); return 1;")
        d1 = D1(m, schema, out)
        d1.lauf(liste)
    finally:
        ht.stop_thunderbird(args.port, proc)
        servers.close()
        shutil.rmtree(profile, ignore_errors=True)
    zeilen = d1.zeilen if d1 else []
    json.dump({"schema": schema, "minuten": round((time.time() - t0) / 60, 1), "bilder": zeilen},
              open(os.path.join(out, f"d1-{schema}.json"), "w"), indent=1, ensure_ascii=False)
    ok = sum(1 for z in zeilen if z["ok"])
    print(f"\nRundgang D1 {schema}: {ok} von {len(liste)} Bildern, {sum(1 for z in zeilen if z['abweichung'])} mit Abweichung, "
          f"{(time.time() - t0) / 60:.1f} Min.", flush=True)
    sys.exit(0 if ok == len(liste) else 1)
