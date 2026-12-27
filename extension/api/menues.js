/* halo.spaces – Menüs (Teil der Experiment-API mailCards).
 *
 * Lädt implementation.js an der Stelle der Menüleiste in dieselbe Umgebung (gemeinsamer
 * globaler Bereich der Experiment-API): Menüleiste wie in den Apple-Apps
 * (hookMenubar, hookMenuToggle), Kontextmenü der Ordnerliste (hookFolderContextExtras) und
 * Menüs für neue Tabs (hookNewTabMenus)
 * stehen danach dort direkt zur Verfügung. Zur Ladezeit nur Namen nutzen, die
 * vorher schon da sind; Namen aus implementation.js (tr, log …) erst zur Laufzeit.
 * Eintrag „implementation.js in kleinere Teile zerlegen“, Schritt 3.
 */

"use strict";

// Menüleiste wie in den Apple-Apps: sieben feste Menüs – Thunderbird (macOS
// baut es aus Thunderbirds Einträgen selbst), File, Edit, View, Mail, Window,
// Help. Jeder Befehl genau einmal; Go, Events and Tasks und Tools entfallen,
// ihr Inhalt steht in den übrigen Menüs, in den Einstellungen oder in den
// Kontextmenüs der Bereiche. Thunderbirds Einträge werden nur umgehängt
// (Befehle, Tastenkürzel und Ein-/Ausblenden bleiben bei Thunderbird);
// Einträge, die nicht passen, sind ausgegraut statt verschwunden. In der
// nativen macOS-Leiste wirkt nur das hidden-Attribut, kein CSS.
const MENUBAR_MAC = Services.appinfo.OS == "Darwin";
// Tasten für die Menü-Liste (hookMenuList), reine Funktion, siehe tests/logik/menueliste.test.mjs. Wie Windows die
// Menüleiste: Alt allein gedrückt und losgelassen öffnet die Liste, war sie beim Drücken offen, bleibt sie zu (Firefox
// schließt sie schon beim Drücken); Alt mit einer anderen Taste öffnet nichts, Alt mit einem Buchstaben fragt nach dem
// passenden Menü („letter“); AltGr (Strg+Alt), Umschalt, Meta, Mausklick und Fensterwechsel brechen ab. F10 ohne
// Umschalttasten schaltet die Liste wie Alt. state: { down, combo, wasOpen }, ev: { type, key, altKey, ctrlKey,
// shiftKey, metaKey, open } → { state, action: null | "open" | "close" | "toggle" | "letter", prevent }
function menuListKeyStep(state, ev) {
  const idle = { down: false, combo: false, wasOpen: false };
  const s = { ...idle, ...state };
  if (ev.type == "keydown") {
    if (ev.key == "Alt") {
      const plain = !ev.ctrlKey && !ev.shiftKey && !ev.metaKey;
      return { state: plain ? { down: true, combo: false, wasOpen: !!ev.open } : idle, action: null, prevent: false };
    }
    if (ev.key == "F10" && !ev.altKey && !ev.ctrlKey && !ev.shiftKey && !ev.metaKey) {
      return { state: idle, action: "toggle", prevent: true };
    }
    if (ev.altKey && !ev.ctrlKey && !ev.metaKey) {
      const letter = typeof ev.key == "string" && [...ev.key].length == 1 && /[\p{L}\p{N}]/u.test(ev.key);
      return { state: { ...s, combo: true }, action: letter && !ev.open ? "letter" : null, prevent: false };
    }
    return { state: s.down ? { ...s, combo: true } : s, action: null, prevent: false };
  }
  if (ev.type == "keyup" && ev.key == "Alt") {
    if (s.down && !s.combo) {
      return { state: idle, action: s.wasOpen ? "close" : "open", prevent: true };
    }
    return { state: idle, action: null, prevent: false };
  }
  if (ev.type == "mousedown" || ev.type == "blur") {
    return { state: idle, action: null, prevent: false };
  }
  return { state: s, action: null, prevent: false };
}

// Zugriffsbuchstabe für ein Menü der Liste ohne eigenen (umbenanntes „Mail“, eigenes „Window“): der Anfangsbuchstabe
// der Beschriftung (Mail M, Fenster F …), aber nur, wenn ihn kein anderes sichtbares Menü belegt; sonst keiner
// (director 27.12.2026: keine doppelte Taste je Sprache). used: Kleinbuchstaben der übrigen
function menuAccessPick(label, used) {
  const ch = [...String(label || "")].find(c => /\p{L}/u.test(c));
  return ch && !used.has(ch.toLowerCase()) ? ch : "";
}

// Menüleiste des Nutzers zurück beim Abschalten und Entfernen (wie restoreUserPrefs): hookMenuList merkt sich vor dem
// ersten Stilllegen einmal je Fenster-Art, ob und wie Thunderbird „autohide“ der Leiste gespeichert hatte (xulStore;
// „-moz-missing\n“ = eingeblendet), in extensions.mailcards.savedMenubar. restoreMenubars (goodbye beim Abschalten
// und Entfernen, cleanupAfterUninstall) stellt es zurück, auch in offenen Fenstern; beim Beenden von Thunderbird nicht.
// Steht inzwischen etwas anderes da als der Wert von halo.spaces („true“), bleibt es. In offenen Fenstern kommt das
// Attribut so zurück, wie es vor dem Stilllegen am Fenster stand (je Fenster-Art gemerkt, fehlte es: entfernen); das
// Hauptfenster hat von sich aus autohide, das Verfassen-Fenster nicht (Menüzeile immer da; director 27.12.2026).
// Reine Teile: menubarRemember, menubarRestorePlan, menubarAttrPlan (tests/logik/menueliste.test.mjs)
const SAVED_MENUBAR_PREF = "extensions.mailcards.savedMenubar";
// nach dem Zurückstellen legt hookMenuList die Leiste nicht mehr still (die Beobachter laufen bis zum Abbau weiter)
let menubarsReleased = false;
// saved: { "<uri>#<id>": { had, value, attr? } }, now: gespeicherter Wert jetzt { had, value }, attr: Attribut
// „autohide“ am Fenster vor dem Stilllegen { had, value } → neue Sammlung
function menubarRemember(saved, key, now, attr) {
  if (saved && key in saved) {
    return saved;
  }
  const rec = now?.had ? { had: true, value: String(now.value) } : { had: false };
  if (attr) {
    rec.attr = attr.had ? { had: true, value: String(attr.value) } : { had: false };
  }
  return { ...saved, [key]: rec };
}
// Attribut in einem offenen Fenster nach dem Zurückstellen: rec gemerkt, plan aus menubarRestorePlan →
// { remove: true } (Attribut entfernen) | { set: <Wert> }. Ohne gemerktes Attribut (gemerkt vor dem 27.12.2026) wie
// der gespeicherte Wert, ohne ihn Thunderbirds Vorgabe des Hauptfensters („true“)
function menubarAttrPlan(rec, plan) {
  if (rec?.attr) {
    return rec.attr.had ? { set: rec.attr.value } : { remove: true };
  }
  if (!plan || plan.set == "-moz-missing\n") {
    return { remove: true };
  }
  return { set: plan.remove ? "true" : plan.set };
}
// rec: gemerkter Wert, now: Wert jetzt → null (nichts tun) | { remove: true } | { set: <Wert> }
function menubarRestorePlan(rec, now) {
  if (!rec || !now?.had || now.value != "true") {
    return null;
  }
  return rec.had ? { set: rec.value } : { remove: true };
}
function savedMenubars() {
  try {
    return JSON.parse(Services.prefs.getStringPref(SAVED_MENUBAR_PREF, "")) || {};
  } catch {
    return {}; // gewollt: noch nichts gemerkt (oder unlesbar)
  }
}
function menubarStored(uri, id) {
  const x = Services.xulStore;
  return x.hasValue(uri, id, "autohide") ? { had: true, value: x.getValue(uri, id, "autohide") } : { had: false, value: null };
}
function rememberMenubar(uri, id, toolbar) {
  const saved = savedMenubars();
  const attr = toolbar ? { had: toolbar.hasAttribute("autohide"), value: toolbar.getAttribute("autohide") } : undefined;
  const next = menubarRemember(saved, `${uri}#${id}`, menubarStored(uri, id), attr);
  if (next != saved) {
    Services.prefs.setStringPref(SAVED_MENUBAR_PREF, JSON.stringify(next));
  }
}
function restoreMenubars() {
  menubarsReleased = true;
  for (const [key, rec] of Object.entries(savedMenubars())) {
    const cut = key.lastIndexOf("#");
    const uri = key.slice(0, cut), id = key.slice(cut + 1);
    try {
      const plan = menubarRestorePlan(rec, menubarStored(uri, id));
      if (!plan) {
        continue;
      }
      if (plan.remove) {
        Services.xulStore.removeValue(uri, id, "autohide");
      } else {
        Services.xulStore.setValue(uri, id, "autohide", plan.set);
      }
      // offene Fenster gleich mit: das Attribut wie vor dem Stilllegen (menubarAttrPlan)
      const attr = menubarAttrPlan(rec, plan);
      for (const w of Services.wm.getEnumerator(null)) {
        const tb = w.document?.documentURI == uri ? w.document.getElementById(id) : null;
        if (!tb) {
          continue;
        }
        if (attr.remove) {
          tb.removeAttribute("autohide");
        } else {
          tb.setAttribute("autohide", attr.set);
        }
        if (w.AutoHideMenubar?._node == tb) {
          w.AutoHideMenubar._updateState();
        } else if (tb.hasAttribute("autohide")) {
          tb.setAttribute("inactive", "true");
        } else {
          tb.removeAttribute("inactive");
        }
      }
    } catch (e) {
      log("restore menubar error", key, e);
    }
  }
  Services.prefs.clearUserPref(SAVED_MENUBAR_PREF);
}

// Menüs der Menüleiste als Liste an einem Knopf (UCQmo, Maintainer 22.12.2026: „der vorteil ist, dass bei einem druck
// auf diesen button nichts verschoben wird wie es aktuell beim einblenden unseren menüs der fall ist.“, „bei der claude
// app öffnet sich mit der alt taste einfach nur das menü oben links“, Zustimmung „ja“). Die Menüs (File, Edit, View,
// Mail, Window, Help samt ausgeblendeter) wandern dauerhaft aus der Menüleiste in ein eigenes menupopup, dieselben
// Elemente, keine zweite Liste: Befehle, Kürzel, Ausgrauen und wechselnde Texte bleiben bei Thunderbird bzw.
// hookMenubar. Klick auf den Knopf, Alt (drücken und loslassen) und F10 öffnen die Liste unter dem Knopf (gleiche linke
// Kante, 6 px darunter), nochmals schließt sie; Alt+Buchstabe öffnet die Liste mit dem passenden Untermenü und
// wählt dessen ersten Eintrag; Pfeil links ohne offenes Untermenü schließt die Liste, Escape wie in jedem Menü.
// Die leere Menüleiste bleibt im Dokument (Thunderbird greift darauf zu), dauerhaft „autohide“ und „inactive“, Höhe 0
// über toolbar[mc-menu-list] (userChrome.css); ein früher gemerktes Einblenden gilt nicht mehr. Nichts darin ist auf
// das Hauptfenster festgelegt (Bauvorgabe director 23.12.2026, für Verfassen- und Lesefenster). opts: { bar (menubar),
// knopf, popupId, restorers (push), onOpen(event) → false, wenn der Knopf selbst etwas anderes tut, letterTaken(event)
// → true, wenn Alt+Buchstabe schon einem Feld des Fensters gehört (Verfassen: Alt+S → Betreff, Tz9o8) }; ein gesperrter
// Knopf (disabled) öffnet die Liste nicht
function hookMenuList(win, { bar, knopf, popupId, restorers, onOpen = null, letterTaken = null }) {
  const doc = win.document;
  const toolbar = bar?.closest("toolbar");
  if (MENUBAR_MAC || !bar || !knopf || !toolbar || bar.__mcMenuList) {
    return null;
  }
  const list = doc.createXULElement("menupopup");
  list.id = popupId;
  list.classList.add("mc-menu-list");
  (doc.getElementById("mainPopupSet") || doc.documentElement).append(list);
  bar.__mcMenuList = list;
  const moved = [];
  const take = () => {
    for (const el of [...bar.children]) {
      moved.push(el);
      list.append(el);
    }
  };
  take();
  // Menüs, die ein Add-on später an die Menüleiste hängt, ebenfalls in die Liste
  const kids = new win.MutationObserver(() => bar.firstElementChild && take());
  kids.observe(bar, { childList: true });
  // Menüleiste stilllegen: Thunderbird nimmt „inactive“ bei Alt und beim Öffnen eines ihrer Menüs weg, „autohide“
  // mit „Menu Bar“; beides sofort zurück. Gemerkt wird „autohide“, damit sie auch nach dem Neustart aus ist
  const quiet = () => {
    if (menubarsReleased) {
      return;
    }
    if (toolbar.getAttribute("autohide") != "true") {
      toolbar.setAttribute("autohide", "true");
    }
    if (toolbar.getAttribute("inactive") != "true") {
      toolbar.setAttribute("inactive", "true");
    }
  };
  // (vor dem ersten Stilllegen den Wert des Nutzers merken, siehe restoreMenubars)
  menubarsReleased = false;
  try {
    rememberMenubar(doc.documentURI, toolbar.id, toolbar);
  } catch (e) {
    log("remember menubar error", e);
  }
  quiet();
  try {
    Services.xulStore.persist(toolbar, "autohide");
  } catch {} // gewollt: ohne xulStore gilt der Wert bis zum Neustart
  toolbar.setAttribute("mc-menu-list", "true");
  const attrs = new win.MutationObserver(quiet);
  attrs.observe(toolbar, { attributes: true, attributeFilter: ["autohide", "inactive"] });
  // „Menu Bar“ im Kontextmenü der Symbolleiste hätte keine Wirkung mehr
  const toggles = ["menuBarToggleVisible", "menuBarToggleMenuSeparator"].map(id => doc.getElementById(id)).filter(Boolean);
  const togglesHidden = toggles.map(el => el.hidden);
  toggles.forEach(el => (el.hidden = true));

  const isOpen = () => list.state == "open" || list.state == "showing";
  const visibleMenus = () => [...list.children].filter(el => el.localName == "menu" && !el.hidden && !el.collapsed);
  let pending = null;
  let hiddenAt = 0;
  const open = ({ menu = null } = {}) => {
    if (isOpen()) {
      if (menu) {
        openSub(menu);
      }
      return;
    }
    if (knopf.disabled || knopf.getAttribute("disabled") == "true") {
      return;
    }
    pending = { menu };
    list.openPopup(knopf, "after_start", 0, 6, false, false);
  };
  const close = () => {
    if (list.state != "closed") {
      list.hidePopup();
    }
  };
  // Untermenü öffnen, sein erster Eintrag gewählt (wie Alt und danach der Buchstabe)
  const openSub = menu => {
    const sub = menu.menupopup || menu.querySelector(":scope > menupopup");
    if (!sub) {
      return;
    }
    const first = () => {
      const item = [...sub.children].find(el => ["menu", "menuitem"].includes(el.localName) && !el.hidden && !el.collapsed && !el.disabled);
      if (!item) {
        return;
      }
      if ("activeChild" in menu) {
        menu.activeChild = item;
      } else {
        // ohne activeChild (ältere Versionen) wählt Pfeil nach unten den ersten Eintrag
        doc.dispatchEvent(new win.KeyboardEvent("keydown", { key: "ArrowDown", keyCode: 40, bubbles: true }));
      }
    };
    sub.addEventListener("popupshown", first, { once: true });
    menu.openMenu(true);
  };
  const onPopup = event => {
    if (event.target != list) {
      return;
    }
    if (event.type == "popupshowing") {
      knopf.setAttribute("open", "true");
      knopf.setAttribute("aria-expanded", "true");
    } else if (event.type == "popupshown") {
      const p = pending;
      pending = null;
      if (p?.menu) {
        openSub(p.menu);
      }
    } else if (event.type == "popuphiding") {
      hiddenAt = Date.now();
    } else if (event.type == "popuphidden") {
      knopf.removeAttribute("open");
      knopf.setAttribute("aria-expanded", "false");
    }
  };
  for (const type of ["popupshowing", "popupshown", "popuphiding", "popuphidden"]) {
    list.addEventListener(type, onPopup);
  }
  // Knopf: Klick bzw. Leertaste und Eingabe öffnen und schließen, vor Thunderbirds eigenen Zuhörern (PanelUI)
  const onKnopf = event => {
    if (onOpen?.(event) === false) {
      return;
    }
    if (event.type == "mousedown" && event.button != 0) {
      return;
    }
    if (event.type == "keypress" && event.key != " " && event.key != "Enter") {
      return;
    }
    event.stopImmediatePropagation();
    event.preventDefault();
    if (event.type == "click") {
      return;
    }
    // (derselbe Klick hat die offene Liste eben geschlossen; Windows reicht ihn danach an den Knopf weiter)
    if (isOpen() || Date.now() - hiddenAt < 300) {
      close();
    } else {
      open();
    }
  };
  for (const type of ["mousedown", "keypress", "click"]) {
    knopf.addEventListener(type, onKnopf, true);
  }
  knopf.setAttribute("aria-haspopup", "menu");
  knopf.setAttribute("aria-expanded", "false");
  // Tasten: Alt, F10, Alt+Buchstabe; in der Einfangphase am Fenster, vor Firefox (Menüleiste, offene Menüs)
  let keys = { down: false, combo: false, wasOpen: false };
  const byAccess = ev => {
    const k = String(ev.key || "").toLowerCase();
    const c = /^Key([A-Z])$/.exec(ev.code || "")?.[1].toLowerCase();
    const menus = visibleMenus().filter(el => !el.disabled && el.getAttribute("accesskey"));
    return menus.find(el => el.getAttribute("accesskey").toLowerCase() == k) || (c && menus.find(el => el.getAttribute("accesskey").toLowerCase() == c)) || null;
  };
  const onKey = ev => {
    if (!ev.isTrusted) {
      return;
    }
    const type = ev.type == "deactivate" ? "blur" : ev.type;
    const step = menuListKeyStep(keys, { type, key: ev.key, altKey: ev.altKey, ctrlKey: ev.ctrlKey, shiftKey: ev.shiftKey, metaKey: ev.metaKey, open: isOpen() });
    keys = step.state;
    if (type == "keydown" && ev.key == "ArrowLeft" && isOpen() && !visibleMenus().some(el => el.open)) {
      ev.preventDefault();
      ev.stopPropagation();
      close();
      return;
    }
    if (step.action == "letter") {
      // (Feld zuerst: Thunderbird bekommt das Ereignis unverändert)
      if (letterTaken?.(ev)) {
        return;
      }
      const menu = byAccess(ev);
      if (menu) {
        ev.preventDefault();
        ev.stopPropagation();
        open({ menu });
      }
      return;
    }
    if (step.prevent) {
      ev.preventDefault();
      ev.stopPropagation();
    }
    if (step.action == "open") {
      open();
    } else if (step.action == "close") {
      close();
    } else if (step.action == "toggle") {
      if (isOpen()) {
        close();
      } else {
        open();
      }
    }
  };
  for (const type of ["keydown", "keyup", "mousedown"]) {
    win.addEventListener(type, onKey, true);
  }
  win.addEventListener("deactivate", onKey);
  const api = { list, open, close, isOpen };
  restorers.push(() => {
    kids.disconnect();
    attrs.disconnect();
    for (const type of ["keydown", "keyup", "mousedown"]) {
      win.removeEventListener(type, onKey, true);
    }
    win.removeEventListener("deactivate", onKey);
    for (const type of ["mousedown", "keypress", "click"]) {
      knopf.removeEventListener(type, onKnopf, true);
    }
    for (const attr of ["open", "aria-haspopup", "aria-expanded"]) {
      knopf.removeAttribute(attr);
    }
    close();
    // zurück in der alten Reihenfolge; nur, was noch im Dokument steht (eigene Menüs hat hookMenubar schon entfernt)
    for (const el of moved) {
      if (el.isConnected) {
        bar.append(el);
      }
    }
    list.remove();
    toggles.forEach((el, i) => (el.hidden = togglesHidden[i]));
    toolbar.removeAttribute("mc-menu-list");
    delete bar.__mcMenuList;
  });
  return api;
}

// Knopf ≡ unter Windows und Linux (UCQmo, ersetzt das Ein- und Ausblenden der Menüleiste vom 17.12.2026 und den
// Chevron): ein Klick öffnet darunter die Liste mit den Menüs (hookMenuList), Alt und F10 ebenso; nichts im Fenster
// verschiebt sich, die Menüleiste erscheint im Hauptfenster nicht mehr. Meldet Thunderbird etwas am Knopf
// (badge-status, z. B. Neustart für ein Update), öffnet er wie bisher das App-Menü mit dem Hinweis (Punkt 7, bis
// RxQVM ihn an die Einstellungs-Kachel holt). Lage und Aussehen: userChrome.css „≡ unter Windows und Linux“.
// macOS: Knopf ausgeblendet, native Menüleiste
function hookMenuToggle(win, restorers) {
  const doc = win.document;
  const btn = doc.getElementById("button-appmenu");
  const bar = doc.getElementById("mail-menubar");
  if (MENUBAR_MAC || !btn || !bar || btn.__mcMenuToggle) {
    return;
  }
  btn.__mcMenuToggle = true;
  const tip = btn.getAttribute("tooltiptext");
  // fest links oben über den Kacheln: direkt hinter die Bereiche-Leiste, auf deren Ebene (in der Toolbar-Zeile lag
  // er unter ihr, sie fing die Klicks ab); PanelUI hält den Knopf selbst fest und findet ihn auch dort
  const home = [btn.parentNode, btn.nextSibling];
  const spaces = doc.getElementById("spacesToolbar");
  spaces?.after(btn);
  btn.setAttribute("tooltiptext", tr("Menu"));
  const api = hookMenuList(win, {
    bar, knopf: btn, popupId: "mcMenuList", restorers,
    // bei einer Meldung am Knopf bleibt Thunderbirds App-Menü mit dem Hinweis
    onOpen: () => !btn.hasAttribute("badge-status"),
  });
  win.__mcMenuList = api;
  restorers.push(() => {
    if (tip == null) {
      btn.removeAttribute("tooltiptext");
    } else {
      btn.setAttribute("tooltiptext", tip);
    }
    if (spaces && home[0]?.isConnected) {
      home[0].insertBefore(btn, home[1]?.parentNode == home[0] ? home[1] : null);
    }
    delete win.__mcMenuList;
    btn.__mcMenuToggle = false;
  });
}

function hookMenubar(win, restorers) {
  const doc = win.document;
  const bar = doc.getElementById("mail-menubar");
  if (!bar || bar.__mcMenubar) {
    return;
  }
  bar.__mcMenubar = true;
  // Mail → Rules… (auch im App-Menü) zeigt die Regeln in den Einstellungen wie
  // Apple Mail statt Thunderbirds Fenster; „Regel aus E-Mail erstellen …“
  // ruft Thunderbird weiter selbst auf (Editor vorbelegt)
  const onRulesCmd = e => {
    if (e.target?.id == "filtersCmd" || e.target?.id == "appmenu_filtersCmd") {
      e.stopImmediatePropagation();
      e.preventDefault();
      openRulesSettings(win);
    }
  };
  win.addEventListener("command", onRulesCmd, true);
  restorers.push(() => win.removeEventListener("command", onRulesCmd, true));
  const $ = id => doc.getElementById(id);
  const S = "-";
  const created = [];
  const moved = [];
  const relabeled = [];
  const make = (tag, id, label) => {
    const e = doc.createXULElement(tag);
    if (id) {
      e.id = id;
    }
    if (label) {
      e.setAttribute("label", tr(label));
    }
    created.push(e);
    return e;
  };
  const relabel = (el, label) => {
    if (!el || !label) {
      return;
    }
    relabeled.push([el, el.getAttribute("label"), el.getAttribute("data-l10n-id"), el.getAttribute("accesskey")]);
    el.removeAttribute("data-l10n-id");
    el.removeAttribute("accesskey");
    el.setAttribute("label", tr(label));
  };
  const own = (id, label, run) => {
    const item = make("menuitem", id, label);
    item.addEventListener("command", event => {
      event.stopPropagation();
      run();
    });
    return item;
  };
  const tab = () => doc.getElementById("tabmail")?.currentTabInfo;
  const a3 = () => doc.getElementById("tabmail")?.currentAbout3Pane;
  const inMail = () => ["mail3PaneTab", "mailMessageTab"].includes(tab()?.mode?.name);
  const inCalendar = () => tab()?.mode?.name == "calendar";
  const selected = () => {
    try {
      const view = tab()?.mode?.name == "mailMessageTab" ? tab().chromeBrowser?.contentWindow?.gDBView : a3()?.gDBView;
      return [...(view?.getSelectedMsgHdrs() || [])];
    } catch {
      return [];
    }
  };
  // Konversation mit umrandeter Karte: Menüleiste „Message“ zeigt deren Mail (wie das Kontextmenü der Karte);
  // null = kein Kartenziel, die Auswahl der Liste gilt
  const cardHdr = () => (tab()?.mode?.name == "mail3PaneTab" ? cardHdrOf(a3()) : null);

  // eigene Untermenüs
  const msgMenu = make("menu", "mcViewMessageMenu", "Message");
  const msgPopup = make("menupopup", "mcViewMessagePopup");
  msgMenu.append(msgPopup);
  // Window: ohne Mac gibt es das Menü nicht; es steht vor Help und enthält nur „Activity“ (ohne Alt-Kürzel)
  const helpMenu = $("helpMenu");
  if (!$("windowMenu") && helpMenu?.parentNode == bar) {
    const winMenu = make("menu", "mcWindowMenu", "Window");
    winMenu.append(make("menupopup", "mcWindowPopup"));
    helpMenu.before(winMenu);
  }
  const trouble = make("menu", "mcHelpTroubleMenu", "Troubleshooting");
  const troublePopup = make("menupopup", "mcHelpTroublePopup");
  trouble.append(troublePopup);
  const remind = make("menu", "mcMailRemindMenu", "Remind Me");
  const remindPopup = make("menupopup", "mcMailRemindPopup");
  remind.append(remindPopup);
  const wd = new Intl.DateTimeFormat(regionLocale(), { weekday: "short" });
  const fmt = { format: d => `${wd.format(d)}, ${systemTime(d)}` };
  remindPopup.addEventListener("popupshowing", event => {
    if (event.target != remindPopup) {
      return;
    }
    remindPopup.replaceChildren(...Remind.choices().map(([label, when]) => {
      const it = doc.createXULElement("menuitem");
      it.setAttribute("label", `${tr(label)} (${fmt.format(when)})`);
      it.addEventListener("command", () => !cardHdr() && Remind.remind(selected(), when).catch(e => log("remind error", e)));
      return it;
    }));
  });
  const getMail = own("mcMailGetNew", "Get New Mail", () => win.goDoCommand("cmd_getMsgsForAuthAccounts"));
  // zeigt Thunderbirds Kürzel für denselben Befehl (englisch ⇧⌘Y bzw. Strg+Umschalt+Y, alle Konten abrufen)
  getMail.setAttribute("key", "key_getAllNewMessages");
  // wie Apple Erinnerungen: File → New List… (wechselt in den Bereich Aufgaben)
  const newList = own("mcFileNewList", "New List…", () => {
    if (win.document.getElementById("tabmail")?.currentTabInfo?.mode?.name != "tasks") {
      win.document.getElementById("tabmail")?.openTab("tasks", {});
    }
    win.setTimeout(() => win.__mcStartNewList?.(), 300);
  });
  // Outlook-Datendatei (PST): im Import-Assistenten (File → Import…), kein eigener Menüpunkt mehr
  // für den automatischen Test
  win.__mcPstRead = path => PstImport.read(path);
  win.__mcPstIsPst = path => PstImport.isPst(path);
  // Import mit erfundenen Daten (CI hat keine PST) bzw. aus einer echten Datei
  win.__mcPstImport = (source, parts) => PstImport.run(source, win, undefined, undefined, parts);
  win.__mcPstWizard = source => PstImport.openWizard(win, source);
  win.__mcPstSource = path => {
    const file = PstImport.openFile(path);
    return { source: PstImport.source(file.pst, PathUtils.filename(path).replace(/\.(pst|ost)$/i, "")), close: () => file.close() };
  };
  // Link auf die Mail (mid:) – wie im Kontextmenü von Thunderbird, das ihn nicht mehr anbietet
  const copyLink = own("mcEditCopyMessageLink", "Copy Message Link", () => {
    const hdr = selected()[0];
    if (hdr?.messageId) {
      Cc["@mozilla.org/widget/clipboardhelper;1"].getService(Ci.nsIClipboardHelper).copyString(`mid:${hdr.messageId}`);
    }
  });
  // Suchen-Gruppe im Menü „Edit“: „Search…“ führt wie Thunderbirds Kürzel (⌘K bzw. Strg+K) ins Suchfeld oben
  // und zeigt dieses Kürzel (Thunderbirds eigener Eintrag öffnete eine getrennte Suchansicht und hatte keines);
  // „Find Previous“ gibt es bei Thunderbird nur als Kürzel (⇧⌘G), hier steht es auch im Menü – Befehl und
  // Kürzel bleiben die von Thunderbird (ausgegraut wie „Find Again“)
  const searchItem = own("mcEditSearch", "Search…", () => win.QuickSearchFocus?.());
  searchItem.setAttribute("key", "key_quickSearchFocus");
  const findPrev = make("menuitem", "mcEditFindPrevious", "Find Previous");
  findPrev.setAttribute("command", "cmd_findPrevious");
  findPrev.setAttribute("key", "key_findPrev");
  // „Customize Toolbar…“ im Menü „View“: Thunderbirds Eintrag stand im Untermenü „Toolbars“, das hier fehlt –
  // sonst wäre die Anpassung nur über das Kontextmenü der Symbolleiste erreichbar (und für die Hilfe-Suche von
  // macOS unsichtbar); Befehl bleibt der von Thunderbird (ausgegraut, solange die Symbolleiste nicht geladen ist)
  const customize = make("menuitem", "mcViewCustomizeToolbar", "Customize Toolbar…");
  customize.setAttribute("command", "cmd_CustomizeMailToolbar");
  // Textgröße der Oberfläche im Menü „View“: dieselbe Wirkung wie Thunderbirds „Schriftgröße“ im ≡-Menü
  // (mail.uifontsize über UIFontSize, je Schritt 1 px in dessen Grenzen); am Mac ist ≡ ausgeblendet, ohne diese
  // Punkte wäre die Textgröße dort nur über den Konfigurationseditor erreichbar. Befehle als <command>, damit
  // Menüpunkt und Kürzel zusammen ausgegraut sind (an der Grenze bzw. „Default Size“ bei Standardgröße).
  // Kürzel ⌥⌘+ / ⌥⌘− nur am Mac (dort frei); unter Windows und Linux wäre Strg+Alt zugleich AltGr (z. B. „~“
  // auf deutscher Tastatur), dort ohne Kürzel
  let fontSize = null;
  try {
    ({ UIFontSize: fontSize } = ChromeUtils.importESModule("resource:///modules/UIFontSize.sys.mjs"));
  } catch {} // gewollt: ohne UIFontSize keine Punkte zur Textgröße
  const textCmds = make("commandset");
  const textKeys = make("keyset");
  const textItem = (id, label, run, keys) => {
    const cmd = make("command", `${id}Cmd`);
    cmd.addEventListener("command", () => {
      try {
        run();
      } catch (e) {
        log("text size error", e);
      }
    });
    textCmds.append(cmd);
    const item = make("menuitem", id, label);
    item.setAttribute("command", cmd.id);
    for (const [i, key] of (MENUBAR_MAC ? keys : []).entries()) {
      const k = make("key", i ? null : `${id}Key`);
      k.setAttribute("key", key);
      k.setAttribute("modifiers", "accel,alt");
      k.setAttribute("command", cmd.id);
      textKeys.append(k);
      if (!i) {
        item.setAttribute("key", k.id);
      }
    }
    return item;
  };
  const textBigger = textItem("mcViewTextBigger", "Bigger", () => fontSize.increaseSize(), ["+", "="]);
  const textSmaller = textItem("mcViewTextSmaller", "Smaller", () => fontSize.reduceSize(), ["-"]);
  const textDefault = textItem("mcViewTextDefault", "Default Size", () => fontSize.resetSize(), []);
  const textMenu = make("menu", "mcViewTextSizeMenu", "Interface Text Size");
  const textPopup = make("menupopup", "mcViewTextSizePopup");
  textMenu.append(textPopup);
  // „Zoom“ im Menü „View“: Thunderbirds drei Zoom-Punkte (Inhalt der Mail bzw. Seite) als eigenes Untermenü,
  // damit sie von „Interface Text Size“ (Oberfläche) klar getrennt sind
  const zoomMenu = make("menu", "mcViewZoomMenu", "Zoom");
  const zoomPopup = make("menupopup", "mcViewZoomPopup");
  zoomMenu.append(zoomPopup);
  const textState = () => {
    const size = fontSize.size;
    // am Befehl (sperrt auch das Kürzel) und am Punkt selbst (Thunderbird überträgt es vom erst später
    // eingehängten <command> nicht verlässlich); entfernen statt „false“: ein Kürzel gilt schon bei
    // disabled="false" als gesperrt
    const set = (item, off) => [$(item.getAttribute("command")), item].forEach(el => off ? el?.setAttribute("disabled", "true") : el?.removeAttribute("disabled"));
    set(textBigger, size >= fontSize.MAX_VALUE);
    set(textSmaller, size <= fontSize.MIN_VALUE);
    set(textDefault, fontSize.isDefault);
  };
  if (fontSize) {
    doc.documentElement.append(textCmds, textKeys);
    // Zustand auch ohne geöffnetes Menü aktuell halten (sonst bliebe ein Kürzel nach einem Schritt ausgegraut)
    const textObs = () => {
      if (win.closed) {
        Services.prefs.removeObserver("mail.uifontsize", textObs);
      } else {
        win.setTimeout(textState, 0);
      }
    };
    Services.prefs.addObserver("mail.uifontsize", textObs);
    restorers.push(() => Services.prefs.removeObserver("mail.uifontsize", textObs));
    textState();
  }
  // „Show/Hide Message Pane“ im Menü „View“ mit Kürzel (⌃⌘M bzw. Strg+M, paneShortcut); der Text wechselt statt
  // eines Häkchens (onShowing); F8 bleibt wirksam, steht aber nicht im Menü
  const msgPaneCmd = make("command", "mcViewMessagePaneCmd");
  msgPaneCmd.addEventListener("command", () => {
    if (inMail()) {
      win.goDoCommand("cmd_toggleMessagePane");
    }
  });
  const msgPaneKey = make("key", "mcViewMessagePaneKey");
  const msgPaneCombo = paneShortcut("message", Services.appinfo.OS);
  msgPaneKey.setAttribute("key", msgPaneCombo.key);
  msgPaneKey.setAttribute("modifiers", msgPaneCombo.modifiers);
  msgPaneKey.setAttribute("command", msgPaneCmd.id);
  const msgPaneKeys = make("keyset");
  msgPaneKeys.append(msgPaneKey);
  doc.documentElement.append(msgPaneCmd, msgPaneKeys);
  const msgPaneItem = make("menuitem", "mcViewMessagePane", "Hide Message Pane");
  msgPaneItem.setAttribute("command", msgPaneCmd.id);
  msgPaneItem.setAttribute("key", msgPaneKey.id);
  const space = (id, label, button) => {
    const item = own(id, label, () => $(button)?.click());
    item.dataset.space = button;
    // Häkchen setzt onShowing nach dem aktiven Bereich (ein Klick schaltet es nicht selbst um)
    item.setAttribute("type", "checkbox");
    item.setAttribute("autocheck", "false");
    return item;
  };
  const spaces = [
    space("mcWinMail", "Mail", "mailButton"),
    space("mcWinAddressBook", "Address Book", "addressBookButton"),
    space("mcWinCalendar", "Calendar", "calendarButton"),
    space("mcWinTasks", "Tasks", "tasksButton"),
    space("mcWinChat", "Chat", "chatButton"),
  ];

  // [Menü, Einträge] – Zeichenkette = Thunderbirds Eintrag (optional mit
  // eigenem Text), S = Trennlinie
  const L = (id, label) => [$(id), label];
  const layout = [
    ["menu_FilePopup", [
      L("menu_newNewMsgCmd", "New Message"), L("calendar-new-event-menuitem", "New Event…"), L("calendar-new-task-menuitem", "New Task…"), [newList],
      L("menu_newCard", "New Contact…"), S, L("menu_close"), S, L("menu_saveAsFile", "Save As…"),
      // „Open“ (gespeicherte Mail, Kalenderdatei; Thunderbirds Untermenü und Befehle): stand sonst nur im App-Menü ≡,
      // das unter Windows und Linux nur noch die Menüleiste ein- und ausblendet (hookMenuToggle)
      L("menu_saveAsTemplate", "Save as Template"), S, L("menu_Open", "Open"), L("menu_import"), L("menu_export"), S,
      L("printMenuItem"), ...(MENUBAR_MAC ? [] : [S]), L("menu_FileQuitItem"),
    ]],
    ["menu_EditPopup", [
      L("menu_undo"), L("menu_redo"), S, L("menu_cut"), L("menu_copy"), [copyLink], L("menu_paste"), L("menu_delete"),
      L("menu_SelectAll", "Select All"), L("menu_selectThread", "Select Thread"), S, [searchItem],
      L("menu_findCmd", "Find…"), L("menu_findAgainCmd"), [findPrev],
      ...(MENUBAR_MAC ? [] : [S, L("menu_preferences")]),
    ]],
    ["menu_View_Popup", [
      L("menu_showFolderPane", "Show Folder List"), [msgPaneItem], L("calShowTodayPane-2"), L("menu_showTaskbar", "Show Status Bar"), [customize], S,
      L("viewSortMenu"), L("viewMessageViewMenu", "Filter"), L("viewMessagesMenu"), L("menu_FolderViews", "Folder List"),
      // „Layout“ (darin „Message Pane“, F8) und „Preview Lines“ (hookPreviewMenu, läuft vorher): fehlten bis 3.43.4
      // im Menü, F8 und das App-Menü waren der einzige Weg
      L("menu_MessagePaneLayout"), L("mcPreviewLines"), [msgMenu], S,
      L("calChangeViewDay"), L("calChangeViewWeek"), L("calChangeViewMonth"), L("calendar-go-to-today-menuitem", "Go to Today"), S,
      [zoomMenu], ...(fontSize ? [[textMenu]] : []),
      ...(MENUBAR_MAC ? [] : [S, ...spaces.map(x => [x])]),
    ]],
    ["mcViewZoomPopup", [L("menu_fullZoomEnlarge"), L("menu_fullZoomReduce"), L("menu_fullZoomReset", "Actual Size")]],
    ["mcViewTextSizePopup", [[textBigger], [textSmaller], S, [textDefault]]],
    ["mcViewMessagePopup", [
      L("bodyAllowHTML"), L("bodySanitized"), L("bodyAsPlaintext"), S,
      L("viewallheaders", "All Headers"), L("viewnormalheaders", "Normal Headers"), S, L("pageSourceMenuItem"),
    ]],
    ["messageMenuPopup", [
      [getMail], L("goOfflineMenuItem"), S,
      L("replyMainMenu"), L("replySenderMainMenu"), L("menu_replyToAll", "Reply All"), L("menu_replyToList"),
      L("replyNewsgroupMainMenu"), L("menu_forwardMsg"), S,
      L("markReadMenuItem", "Mark as Read"), L("markUnreadMenuItem", "Mark as Unread"), L("markFlaggedMenuItem", "Star"),
      L("menu_markAsJunk", "Mark as Spam"), L("menu_markAsNotJunk", "Mark as Not Spam"), L("tagMenu"), [remind], S,
      L("archiveMainMenu"), L("moveMenu"), S, L("menu_markAllRead", "Mark Folder as Read"), S, L("filtersCmd", "Rules…"),
    ]],
    ["mcHelpTroublePopup", [
      L("aboutsupport_open"), L("helpTroubleshootMode"), S,
      // „Activity“ steht auf allen Systemen im Menü Window (am Mac im vorhandenen, sonst im eigenen, s. u.)
      L("javascriptConsole"), L("devtoolsToolbox"), L("addonDebugging"),
    ]],
    // nur ohne Mac: eigenes Menü Window mit „Activity“ (Thunderbird hat es nur am Mac)
    ["mcWindowPopup", [L("activityManager", "Activity")]],
    ["menu_HelpPopup", [
      L("menu_openHelp"), L("menu_keyboardShortcuts"), S, [trouble], S, L("mcHaloSpaces"), S,
      L("feedbackPage"), L("donationsPage"), S, L("aboutName"),
      // macOS holt diese ins Programm-Menü (aus jedem Menü der Leiste)
      ...(MENUBAR_MAC ? ["menu_preferences", "menu_mac_services", "menu_mac_hide_app", "menu_mac_hide_others", "menu_mac_show_all"].map(id => L(id)) : []),
    ]],
  ];
  const keep = new Set();
  for (const [popupId, entries] of layout) {
    const popup = popupId.startsWith("mc") ? created.find(e => e.id == popupId) : $(popupId);
    if (!popup) {
      continue;
    }
    const items = [];
    for (const entry of entries) {
      if (entry == S) {
        const sep = make("menuseparator");
        sep.classList.add("mc-menu-sep");
        items.push(sep);
        continue;
      }
      const [el, label] = entry;
      if (!el) {
        continue;
      }
      if (!created.includes(el)) {
        moved.push([el, el.parentNode, el.nextSibling]);
        relabel(el, label);
      }
      keep.add(el);
      items.push(el);
    }
    // vorn einreihen; Thunderbirds übrige Einträge bleiben dahinter ausgeblendet
    popup.prepend(...items);
  }
  // Fenster (nur macOS): Bereiche nach Minimieren/Zoomen – „zoomWindow“ gibt
  // es zweimal (Befehl im commandset und Eintrag im Menü); getElementById
  // liefert den Befehl, dort wären die Einträge unsichtbar (auch für die
  // Hilfe-Suche von macOS)
  const zoom = $("windowPopup")?.querySelector(":scope > menuitem#zoomWindow");
  // Thunderbirds eigene Trennlinien im Fenster-Menü: eine vor „Minimize“ und „sep-window-list“ am Ende (die
  // Fensterliste dahinter gibt es nicht mehr) – oben und unten stünde sonst eine Linie; ausgeblendet in sweep()
  const winSeps = MENUBAR_MAC && zoom ? [...zoom.parentNode.children].filter(el => el.localName == "menuseparator") : [];
  if (MENUBAR_MAC && zoom) {
    const sepA = make("menuseparator");
    sepA.classList.add("mc-menu-sep");
    zoom.after(sepA, ...spaces);
    spaces.forEach(x => keep.add(x));
    // „Activity“ (Aktivitätsfenster) wie Apple-Apps unter Window, nach den Bereichen, ohne Kürzel
    const activity = $("activityManager");
    if (activity) {
      const sepB = make("menuseparator");
      sepB.classList.add("mc-menu-sep");
      moved.push([activity, activity.parentNode, activity.nextSibling]);
      relabel(activity, "Activity");
      spaces.at(-1).after(sepB, activity);
      keep.add(activity);
    }
  }
  const menuLabel = $("messageMenu");
  relabel(menuLabel, "Mail");
  // ganze Menüs ohne Aufgabe
  const offIds = ["menu_Go", "menu_Event_Task", "tasksMenu"];
  const offMenus = offIds.map($).filter(Boolean);
  // Zugriffsbuchstaben für Menüs ohne eigenen (Mail nach dem Umbenennen, das eigene Window): ohne Mac öffnet
  // Alt+Buchstabe sie in der Liste am Knopf ≡ (hookMenuList); Mail bekommt beim Abbau über relabel seinen alten zurück
  if (!MENUBAR_MAC) {
    const tops = [...bar.children].filter(el => el.localName == "menu" && !offIds.includes(el.id));
    const used = new Set(tops.map(el => (el.getAttribute("accesskey") || "").toLowerCase()).filter(Boolean));
    for (const el of tops) {
      if (!el.getAttribute("accesskey")) {
        const key = menuAccessPick(el.getAttribute("label"), used);
        if (key) {
          el.setAttribute("accesskey", key);
          used.add(key.toLowerCase());
        }
      }
    }
  }
  const managed = ["menu_FilePopup", "menu_EditPopup", "menu_View_Popup", "messageMenuPopup", "menu_HelpPopup"].map($).filter(Boolean);
  // Ursprünglicher Zustand jedes Eintrags, den wir ein- oder ausblenden (auch beim Öffnen der Menüs), damit
  // Deaktivieren ihn zurückstellt
  const offState = new Map();
  const remember = el => {
    if (!offState.has(el)) {
      offState.set(el, el.hidden);
    }
  };
  const hide = (el, on) => {
    remember(el);
    el.hidden = on;
  };
  let starState = null;
  const toggleState = []; // [Punkt, Typ] der Ein-/Ausblenden-Punkte im Menü View (Typ „checkbox“ kommt beim Aufräumen zurück)
  const sweep = () => {
    for (const m of offMenus) {
      hide(m, true);
    }
    for (const sep of winSeps) {
      hide(sep, true);
    }
    for (const popup of managed) {
      for (const el of popup.children) {
        if (!keep.has(el) && !el.classList.contains("mc-menu-sep")) {
          hide(el, true);
        }
      }
    }
  };
  // Trennlinien: keine doppelten, keine am Anfang oder Ende
  const tidy = popup => {
    let last = null;
    for (const el of popup.children) {
      if (el.classList.contains("mc-menu-sep")) {
        el.hidden = !last || last.localName == "menuseparator";
        if (!el.hidden) {
          last = el;
        }
      } else if (!el.hidden && el.localName != "menuseparator") {
        last = el;
      }
    }
    if (last?.classList?.contains("mc-menu-sep")) {
      last.hidden = true;
    }
  };
  const onShowing = event => {
    const popup = event.target;
    // (ohne Mac stehen die Menüs in der Liste am Knopf ≡, hookMenuList)
    const inBar = bar.contains(popup) || !!bar.__mcMenuList?.contains(popup);
    if (!inBar && popup != msgPopup && popup != troublePopup && popup != textPopup) {
      return;
    }
    sweep();
    if ((popup == textPopup || popup.id == "menu_View_Popup") && fontSize) {
      textState();
    }
    const mail = inMail(), calendar = inCalendar();
    if (popup.id == "menu_View_Popup") {
      for (const id of ["viewSortMenu", "viewMessageViewMenu", "viewMessagesMenu", "menu_FolderViews"]) {
        const el = $(id);
        if (el) {
          hide(el, false); // Thunderbird blendet „Messages“ als alte Ansicht aus
          el.setAttribute("disabled", String(!mail));
        }
      }
      msgMenu.setAttribute("disabled", String(!mail));
      msgPaneItem.setAttribute("label", tr(a3()?.paneLayout?.messagePaneVisible === false ? "Show Message Pane" : "Hide Message Pane"));
      msgPaneItem.setAttribute("disabled", String(!mail));
      // Layout und Vorschauzeilen wirken nur in Mail; entfernen statt „false“ (Thunderbird wertet das Attribut aus)
      for (const id of ["menu_MessagePaneLayout", "mcPreviewLines"]) {
        const el = $(id);
        if (el) {
          hide(el, false);
          if (mail) {
            el.removeAttribute("disabled");
          } else {
            el.setAttribute("disabled", "true");
          }
        }
      }
      for (const id of ["calChangeViewDay", "calChangeViewWeek", "calChangeViewMonth", "calendar-go-to-today-menuitem"]) {
        $(id)?.setAttribute("disabled", String(!calendar));
      }
      // Folder List, Today Pane und Status Bar: wie Message Pane wechselnder Text statt Häkchen
      // („Hide …“ solange sichtbar, sonst „Show …“); Das Häkchen fällt am Punkt weg (Typ
      // entfernen, „checked“ ganz entfernen: das Attribut gilt schon als Häkchen)
      const toggle = (id, shown, name) => {
        const el = $(id);
        if (!el) {
          return;
        }
        if (!toggleState.some(x => x[0] == el)) {
          toggleState.push([el, el.getAttribute("type")]);
        }
        // nur am Punkt, nie am Befehl: Thunderbirds Umschalter (Today Pane) liest dessen „checked“
        el.removeAttribute("checked");
        el.removeAttribute("type");
        el.setAttribute("label", tr((shown ? "Hide " : "Show ") + name));
      };
      toggle("menu_showFolderPane", a3()?.paneLayout?.folderPaneVisible !== false, "Folder List");
      toggle("calShowTodayPane-2", !!win.TodayPane?.isVisible, "Today Pane");
      toggle("menu_showTaskbar", !$("status-bar")?.hidden, "Status Bar");
    }
    if (popup.id == "menu_EditPopup") {
      copyLink.disabled = !selected()[0]?.messageId;
    }
    if (popup.id == "messageMenuPopup") {
      const onCard = cardHdr();
      const hdrs = cardStateHdrs(onCard, selected());
      const unread = hdrs.some(h => !h.isRead);
      const junk = hdrs.length == 1 && hdrs[0].getStringProperty("junkscore") == Ci.nsIJunkMailPlugin.IS_SPAM_SCORE;
      const set = (id, on) => {
        const el = $(id);
        if (el) {
          hide(el, !on);
        }
      };
      set("markReadMenuItem", unread);
      set("markUnreadMenuItem", !unread);
      set("menu_markAsJunk", !junk);
      set("menu_markAsNotJunk", junk);
      // „Reply“ für Mails, „Reply to Sender“ zeigt Thunderbird nur bei Newsgroups
      if (!$("replySenderMainMenu")?.hidden && !$("replyMainMenu")?.hidden) {
        hide($("replySenderMainMenu"), true);
      }
      const star = $("markFlaggedMenuItem");
      if (star) {
        starState ??= [star, star.getAttribute("type")]; // (Beschriftung stellt relabeled zurück)
        star.removeAttribute("type");
        star.setAttribute("label", tr(hdrs[0]?.isFlagged ? "Remove Star" : "Star"));
      }
      // „Erinnern“ hat für eine einzelne Karte keinen Weg (im Kontextmenü der Karte ausgeblendet): grau, nie die Liste
      remind.disabled = !!onCard || !Remind.canRemind(hdrs);
      getMail.disabled = false;
    }
    // aktiver Bereich mit Häkchen (wie das aktive Fenster im Fenster-Menü)
    for (const x of spaces) {
      const button = $(x.dataset.space);
      x.hidden = !button || button.hidden;
      if (x.dataset.space == "chatButton") {
        // fünfter Bereich: bei „keiner“ ausblenden, bei Website/Erweiterung deren Name
        const mode = doc.documentElement.getAttribute("mc-fifth");
        if (mode == "none") {
          x.hidden = true;
        }
        x.setAttribute("label", ["addon", "web"].includes(mode) && button?.title ? button.title : tr("Chat"));
      }
      if (button?.classList.contains("current")) {
        x.setAttribute("checked", "true");
      } else {
        x.removeAttribute("checked");
      }
    }
    tidy(popup);
  };
  doc.addEventListener("popupshowing", onShowing);
  sweep();
  for (const popup of [...managed, msgPopup, troublePopup, textPopup]) {
    tidy(popup);
  }
  restorers.push(() => {
    doc.removeEventListener("popupshowing", onShowing);
    for (const [el, hidden] of offState) {
      el.hidden = hidden;
    }
    if (starState) {
      const [star, type] = starState;
      if (type != null) {
        star.setAttribute("type", type);
      }
    }
    for (const [el, type] of toggleState) {
      if (type != null) {
        el.setAttribute("type", type);
      }
    }
    for (const [el, label, l10n, key] of relabeled) {
      if (label != null) {
        el.setAttribute("label", label);
      }
      if (l10n) {
        el.setAttribute("data-l10n-id", l10n);
      }
      if (key) {
        el.setAttribute("accesskey", key);
      }
    }
    // nur zurück, was noch im Fenster steht: eigene Einträge (halo.spaces im Help-Menü) haben ihre Rücksetzer
    // schon entfernt; zurückgesetzt blieben sie nach einem Update ohne Neustart mit dem Code der alten Version
    // stehen (mit 3.34.0 kopierte „Recommend“ so nur den Text, bis zum Neustart)
    for (const [el, parent, next] of moved.reverse()) {
      if (el.isConnected) {
        parent?.insertBefore(el, next?.parentNode == parent ? next : null);
      }
    }
    created.forEach(e => e.remove());
    delete bar.__mcMenubar;
  });
}

// Kontextmenü der Ordnerliste: „Run Spam Controls“ und „Mark as Read by Date…“
// – sie standen nur in der Menüleiste (Tools bzw. Message › Mark)
function hookFolderContextExtras(a3, restorers) {
  const doc = a3.document;
  const popup = doc.getElementById("folderPaneContext");
  const anchor = doc.getElementById("folderPaneContext-markMailFolderAllRead");
  const mailWin = a3.browsingContext?.topChromeWindow;
  if (!popup || !anchor || !mailWin || doc.getElementById("mcFolderJunk")) {
    return;
  }
  const make = (id, sourceId, command, label = null) => {
    const src = mailWin.document.getElementById(sourceId);
    const item = doc.createXULElement("menuitem");
    item.id = id;
    item.setAttribute("label", label || src?.getAttribute("label") || id);
    item.addEventListener("command", () => {
      const folder = a3.folderPaneContextMenu?.activeFolder;
      const run = () => {
        // nie am falschen Ordner: nur, wenn der gezeigte Ordner der gemeinte ist
        if (folder && a3.gFolder != folder) {
          log("folder command skipped, folder not shown", command);
          return;
        }
        a3.commandController?.doCommand(command);
      };
      if (!folder || folder == a3.gFolder) {
        a3.setTimeout(run, 0);
        return;
      }
      // (läuft eine Suche, zöge sie sofort in den Ordner um und der Befehl träfe den Suchordner:
      // mailliste.js „leave“ wartet, bis der Befehl am Ordner gelaufen ist)
      mailWin.__mcHoldSearch = true;
      const release = () => {
        mailWin.__mcHoldSearch = false;
        const later = mailWin.__mcSearchLeave;
        mailWin.__mcSearchLeave = null;
        later?.();
      };
      try {
        a3.displayFolder(folder);
      } catch (e) {
        log("folder command displayFolder", e);
        release();
        return;
      }
      a3.setTimeout(() => {
        try {
          run();
        } finally {
          release();
        }
      }, 0);
    });
    return item;
  };
  const byDate = make("mcFolderReadByDate", "menu_markReadByDate", "cmd_markReadByDate");
  const junk = make("mcFolderJunk", "runJunkControls", "cmd_runJunkControls");
  // Thunderbirds Menü „Tools“ blendet halo.spaces aus: Filter auf den ganzen
  // Ordner und „Spam löschen“ (nur beim Spam-Ordner, wie Apple Mail) hier
  // Thunderbirds Nachrichtenfilter heißen wie in Apple Mail Regeln
  const filters = make("mcFolderRunFilters", "applyFilters", "cmd_applyFilters", tr("Apply Rules"));
  const eraseJunk = make("mcFolderEraseJunk", "deleteJunk", "cmd_deleteJunk", tr("Erase Junk Mail"));
  anchor.after(byDate, junk, filters, eraseJunk);
  // „On My Mac“ lässt sich nicht ausblenden: wie Apple Mail erscheint es von
  // selbst, sobald darin etwas liegt (decorateFolders)
  const onShow = event => {
    if (event.target != popup) {
      return;
    }
    const folder = a3.folderPaneContextMenu?.activeFolder;
    const mail = !!folder && !folder.isServer && !folder.getFlag(Ci.nsMsgFolderFlags.Virtual);
    byDate.hidden = !mail;
    junk.hidden = !mail || folder.server?.type == "nntp" || folder.server?.type == "rss";
    filters.hidden = !mail || !folder.server?.canHaveFilters;
    eraseJunk.hidden = junk.hidden || !folder.getFlag(Ci.nsMsgFolderFlags.Junk);
  };
  popup.addEventListener("popupshowing", onShow);
  restorers.push(() => {
    popup.removeEventListener("popupshowing", onShow);
    byDate.remove();
    junk.remove();
    filters.remove();
    eraseJunk.remove();
  });
}

// Kontextmenüs ohne „In neuem Tab/Fenster öffnen“ (alle Bereiche; Punkte per CSS
// ausgeblendet). Danach stünden Trennlinien doppelt oder am Rand – beim Öffnen
// aufräumen; ein Menü ohne sichtbare Einträge öffnet sich gar nicht erst
const NEW_TAB_POPUPS = ["folderPaneContext", "mailContext", "otherActionsPopup", "spacesContextMenu", "tabContextMenu"];
function tidyMenuSeparators(popup) {
  const shown = el => !el.hidden && el.getAttribute("collapsed") != "true" && el.ownerDocument.defaultView.getComputedStyle(el).display != "none";
  let last = null, any = false;
  for (const el of popup.children) {
    if (el.localName == "menuseparator") {
      el.toggleAttribute("mc-tidy-hidden", !last || last.localName == "menuseparator");
      if (!el.hasAttribute("mc-tidy-hidden")) {
        last = el;
      }
    } else if (shown(el)) {
      last = el;
      any = true;
    }
  }
  // Trennlinie am Ende
  if (last?.localName == "menuseparator") {
    last.setAttribute("mc-tidy-hidden", "");
  }
  return any;
}
function hookNewTabMenus(doc, restorers = null) {
  for (const id of NEW_TAB_POPUPS) {
    const popup = doc.getElementById(id);
    if (!popup || popup.__mcTidy === HOOK_OWNER) {
      continue;
    }
    popup.__mcTidy = HOOK_OWNER;
    const onShowing = event => {
      if (event.target != popup) {
        return;
      }
      // nach Thunderbirds eigenem onpopupshowing (Attribut, läuft zuerst)
      if (!tidyMenuSeparators(popup)) {
        event.preventDefault();
      }
    };
    // Thunderbird blendet manche Einträge erst danach aus (Ordnermenü) – nochmals aufräumen
    const onShown = event => {
      if (event.target == popup) {
        tidyMenuSeparators(popup);
      }
    };
    popup.addEventListener("popupshowing", onShowing);
    popup.addEventListener("popupshown", onShown);
    restorers?.push(() => {
      popup.removeEventListener("popupshowing", onShowing);
      popup.removeEventListener("popupshown", onShown);
      delete popup.__mcTidy;
      popup.querySelectorAll("[mc-tidy-hidden]").forEach(el => el.removeAttribute("mc-tidy-hidden"));
    });
  }
}
