"""Gemeinsame Hilfen für die Sprungmessung (sprung_messung.py) und die Prüfung in halo_test.py (ohne Import von halo_test).

Messfühler im Chrome-Kontext: zeichnet mit jedem Bildwechsel die Lage aller Knöpfe und Trennlinien der oberen Zeilen
(Hauptfenster und eingebettetes Dokument), der Ampel-Fläche (.titlebar-buttonbox) und der Seitenleiste auf.
"""

SAMPLER = r"""
w.__mcSpr = w.__mcSpr || {};
const S = w.__mcSpr;
S.kern = (modus) => {
  if (modus == "mail") return tm.tabInfo[0]?.chromeBrowser?.contentWindow?.document.getElementById("folderPane");
  if (modus == "addressbook") return tm.currentTabInfo?.browser?.contentDocument?.getElementById("booksPane");
  if (modus == "settings") return tm.currentTabInfo?.browser?.contentDocument?.getElementById("pref-category-box");
  if (modus == "chat") return d.getElementById("listPaneBox");
  return d.getElementById("calSidebar");
};
// Versatz eines eingebetteten Dokuments im Hauptfenster, jetzt gemessen: die Bereiche-Leiste läuft mit der Seitenleiste
// zugleich, das Dokument wandert also in jedem Bild (vorher einmal vor der Bewegung gemessen: die Kante der Ordnerliste
// machte dann laut Messung kleinere Schritte als in Wirklichkeit, 70 statt 96 px, und die Knöpfe schienen zu springen)
S.versatz = e => { if (!e) return [0, 0]; try { const r = e.getBoundingClientRect(); return [r.left, r.top]; } catch { return [0, 0]; } };
// Elemente der oberen Zeilen einmal einsammeln (Knöpfe, Trennlinien, Ampel-Fläche), mit dem Browser ihres Dokuments
S.sammle = (modus) => {
  const list = [];
  const add = (doc, prefix, rahmen, sel, maxY) => {
    const seen = new Set();
    doc.querySelectorAll(sel).forEach((el, i) => {
      if (seen.has(el)) return; seen.add(el);
      const r = el.getBoundingClientRect();
      if (!r.width || r.top > maxY) return;
      const key = prefix + ":" + (el.id ? "#" + el.id : el.getAttribute("item-id") ? "[" + el.getAttribute("item-id") + "]" : el.localName + "." + String(el.className || "").split(" ").filter(Boolean).slice(0, 2).join(".")) + "@" + i;
      list.push({ key, el, rahmen });
    });
  };
  const SEL = "button, toolbarbutton, radio, hr, toolbarseparator, [role=separator], li[item-id], .titlebar-buttonbox-container, .titlebar-buttonbox, #spacesPinnedButton, #mcTodayToggle, search-bar, input[type=search], .mc-ab-count, h1, h2";
  add(d, "top", null, SEL, 140);
  let inner = null;
  if (modus == "addressbook" || modus == "settings") inner = tm.currentTabInfo?.browser;
  if (inner?.contentDocument) { const b = inner.getBoundingClientRect(); add(inner.contentDocument, "ab", inner, SEL, 140 - b.top + 60); }
  // Kalender: auch das Raster selbst (erste zwei Tagesspalten der Monats- bzw. Wochenansicht, Ansichtsrahmen)
  if (modus == "calendar") add(d, "cal", null, "#month-view calendar-month-day-box:nth-child(-n+2), #week-view calendar-event-column:nth-child(-n+2), #view-box, #calendar-view-box", 100000);
  const kern = S.kern(modus);
  S.liste = list; S.kernEl = kern; S.modus = modus;
  S.kernRahmen = (() => { try { const win = kern.ownerDocument.defaultView; return win != w ? win.browsingContext?.embedderElement : null; } catch { return null; } })();
  return list.map(x => x.key);
};
// Chat, nur für die Meldung (selten springt dort ein Abstandhalter am Ende um 90 px, Ursache offen): Lage und Breite der
// Toolbar-Zeile, ihres Inhalts, jedes sichtbaren Abstandhalters, des Suchfelds und der Chat-Knöpfe, die Werte der Zeile
// und ob die Bereiche-Leiste ruht
S.zeile = () => {
  const row = d.getElementById("unifiedToolbarContainer"), inhalt = d.getElementById("unifiedToolbarContent");
  const lb = el => { const r = el?.getBoundingClientRect(); return r?.width ? [Math.round(r.left * 10) / 10, Math.round(r.width * 10) / 10] : null; };
  const z = { zeile: lb(row), inhalt: lb(inhalt), suche: lb(inhalt?.querySelector(':scope > li[item-id="search-bar"]')), chat: lb(d.getElementById("chat-view-toolbox")),
              halter: [...(inhalt?.querySelectorAll(':scope > li[item-id="spacer"]') || [])].map(lb).filter(Boolean), inline: row?.style.inlineSize || "",
              ruht: !!d.getElementById("spacesToolbar")?.hasAttribute("mc-ruht") };
  const cs = row && w.getComputedStyle(row);
  for (const n of ["--mc-tab-offset", "--mc-chat-search-max", "--mc-tl-flow", "--mc-tl-reserve"]) z[n] = cs?.getPropertyValue(n).trim() || "";
  return z;
};
S.mess = () => {
  const f = { t: Math.round(performance.now() * 100) / 100, e: {} };
  const k = S.kernEl ? S.kernEl.getBoundingClientRect() : null;
  f.kern = k ? [Math.round((k.left + S.versatz(S.kernRahmen)[0]) * 10) / 10, Math.round(k.width * 10) / 10] : null;
  const lagen = new Map();
  for (const { key, el, rahmen } of S.liste) {
    if (!lagen.has(rahmen)) lagen.set(rahmen, S.versatz(rahmen));
    const [ox, oy] = lagen.get(rahmen);
    const r = el.getBoundingClientRect();
    const cs = el.ownerDocument.defaultView.getComputedStyle(el);
    const vis = r.width && cs.display != "none" && cs.visibility != "hidden" ? parseFloat(cs.opacity) : 0;
    f.e[key] = [Math.round((r.left + ox) * 10) / 10, Math.round((r.top + oy) * 10) / 10, Math.round(r.width * 10) / 10, Math.round(r.height * 10) / 10, vis];
  }
  f.win = [w.outerWidth, w.outerHeight, w.innerWidth, w.innerHeight, w.mozInnerScreenX, w.mozInnerScreenY, w.screenX, w.screenY];
  f.flags = (w.__mcSpacesAnimating ? "S" : "") + (S.kernEl?.__mcAnimating ? "K" : "") + (tm.tabInfo[0]?.chromeBrowser?.contentWindow?.__mcAnimating ? "M" : "");
  try { const cs = w.getComputedStyle(d.getElementById("unifiedToolbarContainer")); f.vars = [cs.getPropertyValue("--mc-side-right").trim(), cs.getPropertyValue("--mc-tab-offset").trim(), cs.getPropertyValue("--mc-tl-reserve").trim()];
    const st = d.getElementById("unifiedToolbarContainer").style; f.bar = {}; for (let i = 0; i < st.length; i++) { const n = st[i]; if (n.startsWith("--mc-")) f.bar[n] = st.getPropertyValue(n); }
    const ta = d.getElementById("task-actions-toolbar")?.style; if (ta) f.bar["ta:--mc-ta-left"] = ta.getPropertyValue("--mc-ta-left"); } catch {}
  f.spacesHidden = !!w.gSpacesToolbar?.isHidden;
  if (S.modus == "chat") f.zeile = S.zeile();
  return f;
};
S.start = () => {
  S.daten = []; S.stop = false; S.fertig = false;
  const loop = () => { S.daten.push(S.mess()); if (!S.stop) w.requestAnimationFrame(loop); else S.fertig = true; };
  w.requestAnimationFrame(loop);
};
S.ende = async () => { S.stop = true; await until(() => S.fertig, 2000); return S.daten; };
"""


def messen(m, modus, click_js, nachlauf_ms=600):
    """Fühler starten, Knopf drücken, nachlaufen lassen, Fühler beenden, Ruhezustand als letztes Bild anhängen."""
    # Zwei Aufrufe statt fünf (jeder Aufruf über Marionette kostet Zeit, die Prüfung in halo_test.py misst 44-mal).
    # Gedrückt wird, sobald drei Bilder der Ausgangslage aufgezeichnet sind, höchstens nach 100 ms (früher fest 100 ms);
    # Nachlauf, Ruhe und Ruhezustand wie bisher
    daten = m.js(SAMPLER + f'w.__mcSpr.sammle("{modus}"); w.__mcSpr.start(); await until(() => w.__mcSpr.daten.length >= 3, 100); '
                 + click_js + f' await wait({nachlauf_ms}); return await w.__mcSpr.ende();')
    daten.append(m.js(SAMPLER + "await ruhig(1500); return w.__mcSpr.mess();"))
    return daten


def auswerten(fr, toleranz=2):
    """Liefert dict: ende (Sprünge > 1 px nach dem Ende der Bewegung), ruck (Einzelschritte über dem Schritt der
    Seitenleistenkante in demselben Bild + toleranz, und Richtungswechsel), luecken (> 20 ms), win (Fensteränderungen), kante (größter Schritt)."""
    out = {"bilder": len(fr), "ende": {}, "ruck": {}, "luecken": [], "win": [], "i0": None, "i1": None}
    ts = [f["t"] for f in fr[:-1]]
    out["luecken"] = [round(b - a, 1) for a, b in zip(ts, ts[1:]) if b - a > 20]
    ws = [f["kern"][1] if f.get("kern") else 0 for f in fr]
    # rechte Kante der Seitenleiste im Fenster (mit der Bereiche-Leiste davor): das Maß, dem die Knöpfe folgen dürfen
    kanten = [(f["kern"][0] + f["kern"][1]) if f.get("kern") else 0 for f in fr]
    # jede Breitenänderung zählt als Bewegung, auch der letzte halbe Pixel der Kurve (205,5 → 206 px): sonst galt das
    # letzte Bild der Animation als „nach dem Ende“ und die Pillen schienen um 1,2 px nachzurücken
    bewegt = [i for i in range(1, len(ws)) if abs(ws[i] - ws[i - 1]) > 0.05]
    if not bewegt:
        out["fehler"] = "keine Breitenänderung der Seitenleiste"
        return out
    i0, i1 = bewegt[0], bewegt[-1]
    out["i0"], out["i1"] = i0, i1
    out["dauer_ms"] = round(ts[min(i1, len(ts) - 1)] - ts[i0 - 1])
    # Bildzeiten während der Bewegung (Ruckeln: einzelne Bilder weit über 16,7 ms)
    zeiten = [round(ts[i] - ts[i - 1], 1) for i in range(i0, min(i1, len(ts) - 1) + 1)]
    out["bild_max"] = max(zeiten) if zeiten else None
    out["bild_mittel"] = round(sum(zeiten) / len(zeiten), 1) if zeiten else None
    out["bildzeiten"] = zeiten
    out["breite"] = [ws[0], ws[-1]]
    kante_max = max(abs(kanten[i] - kanten[i - 1]) for i in range(i0, i1 + 1))
    kante_weg = abs(kanten[i1] - kanten[i0 - 1]) or 1
    out["kante"] = round(kante_max, 1)
    out["schritte"] = [round(abs(kanten[i] - kanten[i - 1]), 1) for i in range(i0, i1 + 1)]  # je Bild der Bewegung
    out["weg"] = {}
    keys = set(k for f in fr for k in f["e"])
    for k in sorted(keys):
        serie = [f["e"].get(k) for f in fr]
        # Ein Element darf je Bild so viel Weg machen wie die Seitenleistenkante, anteilig seines Gesamtwegs: die Knöpfe
        # im Adressbuch folgen der Kontaktliste, die sich mit der Seitenleiste zugleich verbreitert (Weg 1,4 × Kante),
        # und laufen mit derselben Kurve – gleichmäßig, aber schneller als die Kante; ein Sprung bleibt ein Sprung
        # (der frühere Satz 207 px in einem Bild lag beim Fünffachen).
        a0, a1 = serie[i0 - 1], serie[i1]
        weg = max(abs(a1[0] - a0[0]), abs(a1[2] - a0[2])) if a0 and a1 else 0
        anteil = max(1.0, weg / kante_weg)
        if anteil > 1.0:
            out["weg"][k] = round(anteil, 2)
        for i in range(i1 + 1, len(fr)):
            a, b = serie[i - 1], serie[i]
            if not a or not b or (a[4] == 0 and b[4] == 0):
                continue
            dx = max(abs(a[0] - b[0]), abs(a[1] - b[1]), abs(a[2] - b[2]), abs(a[3] - b[3]))
            if dx > 1:
                out["ende"].setdefault(k, []).append((i - i1, round(dx, 1), [round(a[j] - b[j], 1) for j in range(4)]))
        # Maß ist der Schritt der Kante in demselben Bild, nicht der größte der ganzen Bewegung: sonst dürfte ein Knopf
        # am Anfang und am Ende, wo die Kante nur noch wenige Pixel macht, so weit springen wie sie in der Mitte
        erlaubt = lambda i: abs(kanten[i] - kanten[i - 1]) * anteil + toleranz
        steps = []
        for i in range(i0, i1 + 1):
            a, b = serie[i - 1], serie[i]
            if not a or not b or (a[4] == 0 and b[4] == 0):
                continue
            steps.append((i, b[0] - a[0], b[2] - a[2], b[1] - a[1]))
        big = [(i, round(dl, 1), round(dw, 1), round(dt, 1)) for i, dl, dw, dt in steps if max(abs(dl), abs(dw), abs(dt)) > erlaubt(i)]
        dirs = [1 if dl > 0.5 else -1 for _, dl, _, _ in steps if abs(dl) > 0.5]
        wechsel = sum(1 for a, b in zip(dirs, dirs[1:]) if a != b)
        if big or wechsel:
            out["ruck"][k] = {"gross": big[:5], "richtungswechsel": wechsel}
    w0, w1 = fr[0]["win"], fr[-1]["win"]
    if w0 != w1:
        out["win"] = [w0, w1]
    for i in range(1, len(fr)):
        if fr[i]["win"] != fr[i - 1]["win"]:
            out.setdefault("win_wann", []).append((i, fr[i]["win"]))
    out["vars"] = [fr[0].get("vars"), fr[i1].get("vars") if i1 < len(fr) else None, fr[-1].get("vars")]
    return out
