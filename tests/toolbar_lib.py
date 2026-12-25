"""Gemeinsame Hilfen für die Toolbar-Messung (toolbar_messung.py) und die Prüfung in halo_test.py (ohne Import von halo_test)."""

# ein Messbild: Toolbar-Einträge, Suchfeld, Überlauf, Today-Pane
MESS = r"""
w.__mcTb = w.__mcTb || {};
w.__mcTb.mess = () => {
  const content = d.getElementById("unifiedToolbarContent");
  const R = e => { const r = e.getBoundingClientRect(); return Math.round(r.width * 10) / 10; };
  const items = [...content.children].map(li => {
    const id = li.getAttribute("item-id") || li.id;
    const cs = w.getComputedStyle(li);
    const vis = !li.hidden && cs.display != "none" && !li.hasAttribute("mc-squeezed") && R(li) > 0;
    return [id, R(li), vis ? 1 : 0];
  });
  const search = content.querySelector(':scope > li[item-id="search-bar"]');
  const tp = d.getElementById("today-pane-panel");
  const tpw = tp && w.TodayPane?.isVisible && !tp.collapsed ? R(tp) : 0;
  const st = d.getElementById("unifiedToolbarContainer").style;
  // nur für die Fehlermeldung (umfeld): Mailansicht im selben Bild und was die Toolbar-Zeile von ihr schon übernommen hat
  const lead = [...content.children].find(li => li.getAttribute("item-id") == "spacer" && R(li) > 0);
  const br = tm.currentTabInfo?.chromeBrowser, a3d = br?.contentDocument;
  const mr = id => { const r = a3d?.getElementById(id)?.getBoundingClientRect(); return r ? Math.round(r.width * 10) / 10 : null; };
  const lr = a3d?.getElementById("threadPane")?.getBoundingClientRect();
  const lage = { liste: mr("threadPane"), mail: mr("messagePane"), ansicht: br ? R(br) : null, zeile: R(content), einzug: st.getPropertyValue("--mc-toolbar-offset"),
                 anfang: lead ? Math.round(lead.getBoundingClientRect().right * 10) / 10 : null,
                 anfangSoll: lr ? Math.round((br.getBoundingClientRect().left + lr.right + 6) * 10) / 10 : null };
  return { w: w.outerWidth, inner: w.innerWidth, items, search: search ? R(search) : null, searchMax: search ? w.getComputedStyle(search).maxWidth : null,
           tp: tpw, tpLeft: tp && tpw ? Math.round(tp.getBoundingClientRect().left) : null, gap: st.getPropertyValue("--mc-write-gap"), fit: st.getPropertyValue("--mc-search-fit"), lage,
           t: Math.round(performance.now()) };
};
"""


def umfeld(daten, breite, n=2):
    """Messbilder um den Schritt auf diese Fensterbreite (n davor, n danach) für die Fehlermeldung: Fenster, Suchfeld, Abstand
    nach „Verfassen“, Zeit und Lage der Mailansicht – zeigt, ob die Zeile der Liste (anfang gegen anfangSoll) nachhinkt."""
    i = next((k for k, x in enumerate(daten) if x["w"] == breite and not x.get("ruhe")), None)
    if i is None:
        return []
    out = []
    for k in range(max(0, i - n), min(len(daten), i + n + 1)):
        x = daten[k]
        # Einträge der Zeile (samt Abstandhaltern), deren Breite oder Sichtbarkeit sich gegenüber dem Bild davor geändert hat
        vor = daten[k - 1]["items"] if k else []
        anders = [(a[0], a[1:], b[1:]) for a, b in zip(vor, x["items"]) if a != b] if len(vor) == len(x["items"]) else "andere Einträge" if vor else []
        out.append({**{f: x.get(f) for f in ("w", "inner", "t", "search", "gap", "lage")}, "anders": anders})
    return out


def auswerten(daten, richtung):
    """Richtungswechsel beim Verkleinern (bzw. Vergrößern): Suchfeld, Pillen, Überlauf, Today-Pane, Abstandhalter."""
    s = 1 if richtung == "kleiner" else -1  # erwartet: nicht breiter (kleiner) bzw. nicht schmaler (groesser)
    out = {"suche": [], "pillen": [], "today": [], "lupe": [], "fenster": [], "nicht_angekommen": [], "anfang": []}
    for x in daten:
        if x.get("an") == 0:
            out["nicht_angekommen"].append(x["w"])
        # Beginn der Knöpfe folgt der Mailliste (höchstens 1 px), solange das Suchfeld breiter als die Lupe ist
        lg = x.get("lage") or {}
        if x["search"] is not None and x["search"] > 41 and lg.get("anfang") is not None and lg.get("anfangSoll") is not None \
                and abs(lg["anfang"] - lg["anfangSoll"]) > 1:
            out["anfang"].append((x["w"], lg["anfang"], lg["anfangSoll"]))
    for a, b in zip(daten, daten[1:]):
        if (a["w"] - b["w"]) * s < 0 and not b.get("ruhe"):
            out["fenster"].append((a["w"], b["w"]))
        if a["search"] is not None and b["search"] is not None and (b["search"] - a["search"]) * s > 0.5:
            out["suche"].append((a["w"], b["w"], a["search"], b["search"]))
        if a["search"] is not None and a["search"] <= 41 and b["search"] is not None and b["search"] > 41 and s > 0:
            out["lupe"].append((a["w"], b["w"], a["search"], b["search"]))
        va = {i[0] for i in a["items"] if i[2]}
        vb = {i[0] for i in b["items"] if i[2]}
        zurueck = (vb - va) if s > 0 else (va - vb)
        zurueck -= {"mcToolbarOverflow"}
        if zurueck:
            out["pillen"].append((a["w"], b["w"], sorted(zurueck)))
        if (b["tp"] - a["tp"]) * s > 0.5:
            out["today"].append((a["w"], b["w"], a["tp"], b["tp"]))
    return out
