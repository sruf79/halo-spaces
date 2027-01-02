/* halo.spaces – Einstellungen (Teil der Experiment-API mailCards).
 *
 * Lädt implementation.js an der alten Stelle in dieselbe Umgebung (gemeinsamer
 * globaler Bereich der Experiment-API): Erscheinungsbild, Kategorien der
 * Einstellungen samt Regeln-Seite (hookPrefCategories, buildRulesPane), Beschriftungen ohne
 * Doppelpunkt (hookFieldColons) und Reihenfolge im Add-on-Menü
 * stehen danach dort direkt zur Verfügung. Zur Ladezeit nur Namen nutzen, die
 * vorher schon da sind; Namen aus implementation.js (tr, log …) erst zur Laufzeit.
 * Eintrag „implementation.js in kleinere Teile zerlegen“, Schritt 1.
 */

"use strict";

// Einstellungen → Appearance: „Erscheinungsbild“ Automatisch / Hell / Dunkel.
// Schaltet zwischen Thunderbirds eingebauten Themes um; das Design folgt dem
// über prefers-color-scheme (die Themes „System“, „Light“, „Dark“).
const APPEARANCE_THEMES = {
  auto: "default-theme@mozilla.org",
  light: "thunderbird-compact-light@mozilla.org",
  dark: "thunderbird-compact-dark@mozilla.org",
};
// Kennung dieser geladenen Fassung: Einfügungen einer älteren Fassung (Update
// ohne Neustart, 3.2.0 räumte sie nicht weg) werden ersetzt statt übernommen
const HOOK_OWNER = {};
// vorhandenes Element dieser Fassung liefern, das einer älteren entfernen
function ownedElement(doc, id) {
  const el = doc.getElementById(id);
  if (el && el.__mcOwner !== HOOK_OWNER) {
    el.remove();
    return null;
  }
  return el;
}

// Adressbuch: kleine Überschrift über der Liste wie „Favoriten“ in der Mail
// und „Kalender“ im Kalender
function hookBooksHeader(cw, restorers = null) {
  const doc = cw.document;
  const books = doc.getElementById("books");
  if (!books || ownedElement(doc, "mcBooksHeader")) {
    return;
  }
  const header = doc.createElement("div");
  header.id = "mcBooksHeader";
  header.__mcOwner = HOOK_OWNER;
  header.textContent = tr("Address Books");
  books.before(header);
  restorers?.push(() => header.remove());
}

function hookAppearanceChoice(cw, restorers = null) {
  const doc = cw.document;
  const colorGroup = doc.getElementById("colorGroup");
  if (!colorGroup) {
    return;
  }
  const existing = ownedElement(doc, "mcAppearanceGroup");
  if (existing) {
    // Thunderbird blendet beim Seitenwechsel alles ohne passende Kategorie aus
    existing.setAttribute("data-category", "paneAppearance");
    existing.hidden = colorGroup.hidden;
    return;
  }
  const X = "http://www.w3.org/1999/xhtml";
  const group = doc.createElementNS(X, "fieldset");
  group.id = "mcAppearanceGroup";
  group.__mcOwner = HOOK_OWNER;
  group.setAttribute("data-category", "paneAppearance");
  group.hidden = colorGroup.hidden;
  const legend = doc.createElementNS(X, "legend");
  legend.textContent = tr("Appearance");
  // Bildauswahl wie Thunderbirds „Message list view style“ (Klasse appearance-options):
  // drei Kacheln Hell, Dunkel, Auto mit Fenstergrafik wie in den Systemeinstellungen
  const label = doc.createXULElement("label");
  label.setAttribute("value", tr(IS_MAC ? "Light, dark or follow macOS" : "Light, dark or follow the system"));
  label.setAttribute("control", "mcAppearance");
  const list = doc.createXULElement("radiogroup");
  list.id = "mcAppearance";
  list.className = "indent appearance-options mc-appearance-tiles";
  for (const [value, text, tip] of [["light", tr("Light")], ["dark", tr("Dark")], ["auto", tr("System"), tr("Same as the system")]]) {
    const item = doc.createXULElement("radio");
    item.id = `mcAppearance-${value}`;
    item.setAttribute("value", value);
    item.setAttribute("label", text);
    if (tip) {
      item.setAttribute("tooltiptext", tip);
    }
    list.appendChild(item);
  }
  const row = doc.createXULElement("vbox");
  row.append(label, list);
  // eigenes Theme (keins der drei): nur ein Hinweis, nichts wird umgestellt (GitHub #55)
  const note = doc.createElementNS(X, "p");
  note.id = "mcThemeNote";
  note.className = "mc-theme-note";
  note.textContent = tr("You are using a custom theme. It can change how halo.spaces looks. If something looks wrong, try the default theme first.");
  note.hidden = true;
  group.append(legend, row, note);
  colorGroup.before(group);
  restorers?.push(() => group.remove());
  const { AddonManager } = ChromeUtils.importESModule("resource://gre/modules/AddonManager.sys.mjs");
  const sync = async () => {
    const themes = await AddonManager.getAddonsByTypes(["theme"]);
    const active = themes.find(a => a.isActive)?.id;
    const key = Object.keys(APPEARANCE_THEMES).find(k => APPEARANCE_THEMES[k] == active);
    if (key) {
      list.value = key;
    } else {
      // keine der drei Wahlen trifft zu: Auswahl leer statt fälschlich „Auto“
      list.selectedIndex = -1;
    }
    note.hidden = !!key || !active;
  };
  sync();
  // Theme anderswo gewechselt (Add-ons-Verwaltung): Auswahl und Hinweis nachziehen
  const listener = {
    onEnabled: a => a.type == "theme" && sync(),
    onDisabled: a => a.type == "theme" && sync(),
  };
  AddonManager.addAddonListener(listener);
  const stop = () => AddonManager.removeAddonListener(listener);
  cw.addEventListener("unload", stop, { once: true });
  restorers?.push(stop);
  list.addEventListener("command", async () => {
    const addon = APPEARANCE_THEMES[list.value] && await AddonManager.getAddonByID(APPEARANCE_THEMES[list.value]);
    if (addon) {
      await addon.enable();
    } else {
      sync(); // Theme fehlt: die Auswahl zeigt wieder das geltende
    }
  });
}

// Einstellungen → „Chat & More“ (Kategorie Chat): Thunderbirds Chat-Einstellungen
// nur, wenn auf dem fünften Platz der Bereichsleiste Chat steht (gewählt in den
// halo.spaces-Einstellungen); sonst steht an ihrer Stelle ein Hinweis, was der
// Platz gerade zeigt.
function hookChatCategory(cw, restorers = null) {
  const doc = cw.document;
  const X = "http://www.w3.org/1999/xhtml";
  const cat = doc.getElementById("category-chat");
  // Name der Kategorie und Überschrift der Seite
  const renamed = [];
  for (const el of [cat?.querySelector(".category-name"), doc.querySelector("#chatPaneCategory h1")]) {
    if (el && !el.hasAttribute("mc-renamed")) {
      renamed.push([el, el.getAttribute("data-l10n-id")]);
      el.setAttribute("mc-renamed", "");
      el.removeAttribute("data-l10n-id");
      el.textContent = tr("Chat & More");
    }
  }
  if (cat) {
    cat.setAttribute("tooltiptext", tr("Chat & More"));
  }
  if (renamed.length) {
    restorers?.push(() => {
      for (const [el, id] of renamed) {
        el.removeAttribute("mc-renamed");
        if (id) {
          el.setAttribute("data-l10n-id", id);
        }
      }
    });
  }
  const header = doc.getElementById("chatPaneCategory");
  if (!header || ownedElement(doc, "mcFifthGroup")) {
    return;
  }
  const el = (tag, props = {}) => Object.assign(doc.createElementNS(X, tag), props);
  // die Wahl selbst steht seit 20.11.2026 in den halo.spaces-Einstellungen (Gruppe „Fifth space“,
  // options/sections.js); hier bleibt nur der Hinweis, was der Platz statt Chat zeigt
  const group = el("fieldset", { id: "mcFifthGroup" });
  group.__mcOwner = HOOK_OWNER;
  group.setAttribute("data-category", "paneChat");
  const getPref = (pref, def) => Services.prefs.getStringPref(pref, def);
  const hint = el("p", { id: "mcFifthHint", className: "mc-fifth-hint" });
  group.append(hint);
  // wie die übrigen Teile der Seite: solange „Chat & More“ nicht gewählt ist, versteckt (Thunderbird
  // blendet beim Wechsel nur aus, was schon da war – sonst stand der Hinweis unten in General)
  group.hidden = !!header.hidden;
  header.after(group);
  const fill = () => {
    const mode = FifthSpace.mode();
    const addonText = tr("Space of an add-on");
    const chosen = FifthSpace.addonChoice(Services.wm.getMostRecentWindow("mail:3pane"));
    // Hinweis, solange Thunderbirds Chat-Einstellungen ausgeblendet sind
    const current = mode == "addon" ? chosen?.title || addonText
      : mode == "web" ? getPref(FIFTH_URL_PREF, "") || tr("Website") : tr("Nothing");
    hint.textContent = tr("The chat settings appear here when Chat is chosen. Shown instead: {what}", { what: current });
    hint.hidden = mode == "chat";
    doc.documentElement.setAttribute("mc-fifth", mode);
  };
  fill();
  const prefs = [FIFTH_PREF, FIFTH_ADDON_PREF, FIFTH_URL_PREF];
  // Beobachter mit dem Einstellungs-Tab abmelden: sonst rief jede spätere
  // Änderung der Einstellung fill() im geschlossenen Dokument auf („Refusing
  // to execute function from global in which script is disabled“, tausendfach)
  const unwatch = () => prefs.forEach(pref => Services.prefs.removeObserver(pref, observer));
  const observer = {
    observe: () => {
      if (Cu.isDeadWrapper(doc) || !doc.defaultView || doc.defaultView.closed) {
        unwatch();
        return;
      }
      fill();
    },
  };
  prefs.forEach(pref => Services.prefs.addObserver(pref, observer));
  doc.defaultView?.addEventListener("unload", unwatch, { once: true });
  // Erweiterungen mit eigenem Bereich können später dazukommen: beim Öffnen einer Kategorie neu lesen
  doc.addEventListener("paneSelected", fill);
  restorers?.push(() => {
    unwatch();
    if (Cu.isDeadWrapper(doc)) {
      return;
    }
    doc.defaultView?.removeEventListener("unload", unwatch);
    doc.removeEventListener("paneSelected", fill);
    doc.documentElement.removeAttribute("mc-fifth");
    group.remove();
  });
}

// Einstellungen: Kontoeinstellungen, Add-ons und halo.spaces als eigene
// Kategorien in der Seitenleiste. Ihr Inhalt erscheint rechts im selben Tab
// (die Seitenleiste mit General, Appearance … bleibt stehen) – statt wie bei
// Thunderbird in eigenen Tabs über die Links unten in der Leiste. Diese
// Links bleiben im Dokument (Thunderbird ruft sie evtl. selbst auf), nur
// ausgeblendet. Die halo.spaces-Seite ist dieselbe wie „Add-ons → halo.spaces
// → Einstellungen“ (options_ui), eingebettet wie dort.
const PREF_PANES = [
  { value: "paneMcAccounts", footer: "accountButton", name: "Account Settings", src: "about:accountsettings" },
  // Regeln wie Apple Mail: eine Liste über alle Konten (Entscheidung des
  // Maintainers vom 9.11.2026: letzter Punkt der ersten Gruppe nach Composition)
  { value: "paneMcRules", name: "Rules", rules: true },
  { value: "paneMcAddons", footer: "addonsButton", name: "Add-ons and Themes", src: "about:addons" },
  // Symbol ohne seine weiße Kachel; der Ausschnitt lässt den weichen Rand des Rings ganz drin (enger wirkte er dick und kantig)
  { value: "paneMcHalo", label: "halo.spaces", icon: "resource://mailcards/about/icon.svg", crop: "3 3 58 58", options: true },
];
const HALO_PANE = "paneMcHalo";
const RULES_PANE = "paneMcRules";

// Einstellungen → Regeln: alle Regeln (Thunderbirds Nachrichtenfilter) aller
// Konten in einer Liste wie in Apple Mail – Häkchen schaltet ein/aus, das
// Konto steht unter dem Namen; Hinzufügen, Bearbeiten, Duplizieren, Entfernen
// über Thunderbirds Regel-Editor. Thunderbird führt Regeln je Konto: eine neue
// Regel kommt ins Konto der gewählten Regel bzw. (mehrere Konten) ins
// gewählte aus dem Menü des Knopfs
// Bearbeiten und Duplizieren nur für lesbare Regeln, wie Thunderbirds Filterfenster
function ruleEditable(sel) {
  return !!sel && !sel.filter?.unparseable;
}
function ruleLists() {
  const out = [];
  // (Reihenfolge der Konten wie in Thunderbird)
  for (const server of MailServices.accounts.accounts.map(a => a.incomingServer).filter(Boolean)) {
    try {
      if (server.canHaveFilters) {
        out.push({ server, list: server.rootFolder.getEditableFilterList(null) });
      }
    } catch (e) {
      debugLog("rule list", server?.prettyName);
      log("rule list", e);
    }
  }
  return out;
}

// Titel des nächsten Protokollfensters (gesetzt vor dem Öffnen, angewendet im Fenster-Hook)
let ruleLogTitle = "";

function buildRulesPane(cw, box) {
  const doc = cw.document;
  const X = "http://www.w3.org/1999/xhtml";
  const el = (tag, cls, text) => {
    const e = doc.createElementNS(X, tag);
    if (cls) {
      e.className = cls;
    }
    if (text != null) {
      e.textContent = text;
    }
    return e;
  };
  const wrap = el("div", "mc-rules");
  const head = el("h1", "mc-rules-title", tr("Rules"));
  const list = el("div", "mc-rules-list");
  list.id = "mcRulesList";
  list.setAttribute("role", "listbox");
  list.tabIndex = 0;
  const bar = el("div", "mc-rules-buttons");
  const btn = (id, text) => {
    const b = el("button", null, text);
    b.id = id;
    bar.append(b);
    return b;
  };
  const add = btn("mcRuleAdd", tr("Add Rule"));
  const edit = btn("mcRuleEdit", tr("Edit"));
  const dup = btn("mcRuleDuplicate", tr("Duplicate"));
  const del = btn("mcRuleRemove", tr("Remove"));
  const logBtn = btn("mcRuleLog", tr("Show Log"));
  const menu = doc.createXULElement("menupopup");
  menu.id = "mcRuleAddMenu";
  const ctx = doc.createXULElement("menupopup");
  ctx.id = "mcRuleContextMenu";
  // Vorleseprogramme: neuer Platz nach dem Verschieben
  const say = el("div", "mc-rules-say");
  say.setAttribute("role", "status");
  say.setAttribute("aria-live", "polite");
  wrap.append(head, list, bar, say);
  box.append(wrap, menu, ctx);
  let selected = null; // { list, filter }
  const mailWin = () => Services.wm.getMostRecentWindow("mail:3pane");
  const save = l => {
    try {
      l.saveToDefaultFile();
      return true;
    } catch (e) {
      log("rules save", e);
      return false;
    }
  };
  // Speichern gescheitert: Nach dem Neustart gälte wieder die alte Datei. Der Aufrufer nimmt die Änderung vorher
  // zurück, damit Liste, laufende Regeln und Datei übereinstimmen
  const undone = () => Services.prompt.alert(cw, tr("Rules"),
    tr("The rules couldn’t be saved. Your change was undone. Check that there is enough free disk space and try again."));
  const indexOf = (l, f) => {
    for (let i = 0; i < l.filterCount; i++) {
      if (l.getFilterAt(i) == f) {
        return i;
      }
    }
    return -1;
  };
  const sync = () => {
    del.disabled = !selected;
    edit.disabled = dup.disabled = !ruleEditable(selected);
    add.disabled = !ruleLists().length;
    logBtn.disabled = !ruleLists().length;
  };
  const select = row => {
    for (const r of list.children) {
      r.toggleAttribute("selected", r == row);
      r.setAttribute("aria-selected", r == row);
    }
    selected = row?.__mcRule || null;
    sync();
  };
  const fill = () => {
    const keep = selected?.filter;
    const scroll = list.scrollTop;
    list.replaceChildren();
    selected = null;
    const lists = ruleLists();
    const many = lists.length > 1;
    for (const { server, list: l } of lists) {
      for (let i = 0; i < l.filterCount; i++) {
        const filter = l.getFilterAt(i);
        const row = el("div", "mc-rule");
        row.setAttribute("role", "option");
        row.__mcRule = { list: l, filter };
        const check = el("input");
        check.type = "checkbox";
        check.checked = filter.enabled;
        check.setAttribute("aria-label", filter.filterName);
        check.addEventListener("change", () => {
          if (filter.unparseable && check.checked) {
            check.checked = false;
            return;
          }
          const before = filter.enabled;
          filter.enabled = check.checked;
          if (!save(l)) {
            filter.enabled = check.checked = before;
            undone();
          }
        });
        const text = el("div", "mc-rule-text");
        text.append(el("div", "mc-rule-name", filter.filterName));
        if (many) {
          text.append(el("div", "mc-rule-account", server.prettyName));
        }
        row.append(check, text);
        row.addEventListener("mousedown", e => {
          select(row);
          if (e.button == 0 && e.target != check) {
            startDrag(row, e);
          }
        });
        row.addEventListener("dblclick", e => {
          if (e.target != check) {
            editRule();
          }
        });
        list.append(row);
        if (filter == keep) {
          select(row);
        }
      }
    }
    if (!list.children.length) {
      list.append(el("div", "mc-rules-empty", tr("No Rules")));
    }
    list.scrollTop = scroll;
    sync();
  };
  // Reihenfolge: Thunderbird führt die Regeln je Konto in Listenreihenfolge aus.
  // `to` ist die Einfügestelle 0..Anzahl in der Liste des Kontos vor dem Entfernen
  const moveRule = (sel, to) => {
    const { list: l, filter } = sel;
    const from = indexOf(l, filter);
    if (from < 0 || to == from || to == from + 1 || to < 0 || to > l.filterCount) {
      return false;
    }
    l.removeFilter(filter);
    l.insertFilterAt(to > from ? to - 1 : to, filter);
    if (!save(l)) {
      l.removeFilter(filter);
      l.insertFilterAt(from, filter);
      fill();
      undone();
      return false;
    }
    fill();
    const n = indexOf(l, filter) + 1;
    say.textContent = tr("{name}, {n} of {total}", { name: filter.filterName, n, total: l.filterCount });
    list.querySelector(".mc-rule[selected]")?.scrollIntoView({ block: "nearest" });
    return true;
  };
  const stepRule = dir => {
    if (!selected) {
      return;
    }
    const i = indexOf(selected.list, selected.filter);
    const j = i + dir;
    if (j >= 0 && j < selected.list.filterCount) {
      moveRule(selected, dir > 0 ? j + 1 : j);
    }
  };
  // Ziehen der ganzen Zeile (außer Häkchen): Einfügelinie nur im eigenen Konto
  let drag = null;
  const dropTarget = e => {
    const rows = [...list.querySelectorAll(".mc-rule")].filter(r => r.__mcRule.list == drag.row.__mcRule.list);
    if (!rows.length) {
      return null;
    }
    const lr = list.getBoundingClientRect();
    if (e.clientX < lr.left || e.clientX > lr.right) {
      return null;
    }
    for (const r of rows) {
      const b = r.getBoundingClientRect();
      if (e.clientY >= b.top && e.clientY < b.bottom) {
        const after = e.clientY > b.top + b.height / 2;
        const at = indexOf(r.__mcRule.list, r.__mcRule.filter) + (after ? 1 : 0);
        return { row: r, after, at };
      }
    }
    return null;
  };
  const endDrag = apply => {
    if (!drag) {
      return;
    }
    const d = drag;
    drag = null;
    cw.clearInterval(d.timer);
    doc.removeEventListener("mousemove", d.move, true);
    doc.removeEventListener("mouseup", d.up, true);
    doc.removeEventListener("keydown", d.key, true);
    list.querySelector(".mc-rule[mc-drop]")?.removeAttribute("mc-drop");
    d.row.removeAttribute("mc-dragging");
    if (apply && d.active && d.target && d.target.at != d.from && d.target.at != d.from + 1) {
      moveRule(d.row.__mcRule, d.target.at);
    }
  };
  function startDrag(row, e0) {
    endDrag(false);
    const d = {
      row, active: false, target: null, y: e0.clientY, from: indexOf(row.__mcRule.list, row.__mcRule.filter),
    };
    drag = d;
    d.move = e => {
      d.y = e.clientY;
      if (!d.active) {
        if (Math.abs(e.clientY - e0.clientY) < 4) {
          return;
        }
        d.active = true;
        row.setAttribute("mc-dragging", "");
      }
      list.querySelector(".mc-rule[mc-drop]")?.removeAttribute("mc-drop");
      const t = dropTarget(e);
      d.target = t && t.at != d.from && t.at != d.from + 1 ? t : null;
      d.target?.row.setAttribute("mc-drop", d.target.after ? "after" : "before");
    };
    d.up = () => endDrag(true);
    d.key = e => {
      if (e.key == "Escape") {
        e.preventDefault();
        e.stopPropagation();
        endDrag(false);
      }
    };
    // am oberen und unteren Rand rollt die Liste mit
    d.timer = cw.setInterval(() => {
      if (!d.active) {
        return;
      }
      const lr = list.getBoundingClientRect();
      if (d.y < lr.top + 20) {
        list.scrollTop -= 12;
      } else if (d.y > lr.bottom - 20) {
        list.scrollTop += 12;
      }
    }, 30);
    doc.addEventListener("mousemove", d.move, true);
    doc.addEventListener("mouseup", d.up, true);
    doc.addEventListener("keydown", d.key, true);
  }
  // Thunderbirds Editor (modal): args.refresh nach OK – der Editor schreibt
  // nicht selbst auf die Platte
  const editor = (l, args) => {
    args.filterList = l;
    mailWin()?.openDialog("chrome://messenger/content/FilterEditor.xhtml", "FilterEditor",
      "chrome,modal,titlebar,resizable,centerscreen", args);
    if (args.refresh) {
      const saved = save(l);
      if (args.newFilter) {
        selected = { list: l, filter: args.newFilter };
      }
      fill();
      // Hier nichts zurücknehmen: Der Editor hat die Regel schon geändert, und die Eingaben wären verloren. Sie gilt
      // im laufenden Thunderbird, das nächste gelungene Speichern dieses Kontos schreibt sie mit
      if (!saved) {
        Services.prompt.alert(cw, tr("Rules"), tr("The rule “{name}” couldn’t be saved. It only applies until you quit Thunderbird. To try again, edit the rule and click OK.",
          { name: (args.newFilter || args.filter)?.filterName || "" }));
      }
    }
  };
  const newRule = l => editor(l, { filterPosition: l.filterCount });
  function editRule() {
    if (ruleEditable(selected)) {
      editor(selected.list, { filter: selected.filter });
    }
  }
  add.addEventListener("click", () => {
    const lists = ruleLists();
    if (selected || lists.length == 1) {
      newRule(selected?.list || lists[0].list);
      return;
    }
    menu.replaceChildren();
    for (const { server, list: l } of lists) {
      const item = doc.createXULElement("menuitem");
      item.setAttribute("label", server.prettyName);
      item.addEventListener("command", () => newRule(l));
      menu.append(item);
    }
    menu.openPopup(add, "after_start");
  });
  edit.addEventListener("click", editRule);
  const duplicateRule = () => {
    if (ruleEditable(selected)) {
      editor(selected.list, { copiedFilter: selected.filter, filterPosition: indexOf(selected.list, selected.filter) + 1 });
    }
  };
  dup.addEventListener("click", duplicateRule);
  // Protokoll: Thunderbirds Fenster (nicht sperrend) mit der Regelliste des Kontos
  const showLog = (l, server, many) => {
    ruleLogTitle = many ? tr("Rule Log: {name}", { name: server.prettyName }) : tr("Rule Log");
    mailWin()?.openDialog("chrome://messenger/content/viewLog.xhtml", "",
      "chrome,modeless,titlebar,resizable,centerscreen", { filterList: l });
  };
  logBtn.addEventListener("click", () => {
    const lists = ruleLists();
    if (lists.length == 1) {
      showLog(lists[0].list, lists[0].server, false);
      return;
    }
    menu.replaceChildren();
    for (const { server, list: l } of lists) {
      const item = doc.createXULElement("menuitem");
      item.setAttribute("label", server.prettyName);
      item.addEventListener("command", () => showLog(l, server, true));
      menu.append(item);
    }
    menu.openPopup(logBtn, "after_start");
  });
  // Kontextmenü der Zeile: Edit, Duplicate | Move Up, Move Down | Remove
  const ctxItem = (label, fn, id) => {
    const item = doc.createXULElement("menuitem");
    item.setAttribute("label", tr(label));
    item.id = id;
    item.addEventListener("command", fn);
    ctx.append(item);
    return item;
  };
  const ctxEdit = ctxItem("Edit", () => editRule(), "mcRuleCtxEdit");
  const ctxDup = ctxItem("Duplicate", duplicateRule, "mcRuleCtxDuplicate");
  ctx.append(doc.createXULElement("menuseparator"));
  const ctxUp = ctxItem("Move Up", () => stepRule(-1), "mcRuleCtxUp");
  const ctxDown = ctxItem("Move Down", () => stepRule(1), "mcRuleCtxDown");
  ctx.append(doc.createXULElement("menuseparator"));
  ctxItem("Remove", () => del.click(), "mcRuleCtxRemove");
  ctx.addEventListener("popupshowing", () => {
    ctxEdit.disabled = ctxDup.disabled = !ruleEditable(selected);
    const i = selected ? indexOf(selected.list, selected.filter) : -1;
    ctxUp.disabled = i <= 0;
    ctxDown.disabled = i < 0 || i >= selected.list.filterCount - 1;
  });
  list.addEventListener("contextmenu", e => {
    const row = e.target.closest?.(".mc-rule") || list.querySelector(".mc-rule[selected]");
    if (!row) {
      return;
    }
    e.preventDefault();
    select(row);
    if (e.button == 2 || e.screenX || e.screenY) {
      ctx.openPopupAtScreen(e.screenX, e.screenY, true);
    } else {
      ctx.openPopup(row, "after_start", 0, 0, true);
    }
  });
  del.addEventListener("click", () => {
    if (!selected) {
      return;
    }
    const { list: l, filter } = selected;
    const ok = Services.prompt.confirmEx(cw, tr("Rules"), tr("Remove the rule “{name}”?", { name: filter.filterName }),
      Services.prompt.STD_YES_NO_BUTTONS, "", "", "", null, {}) == 0;
    if (ok) {
      const at = indexOf(l, filter);
      l.removeFilter(filter);
      const saved = save(l);
      if (saved) {
        selected = null;
      } else if (at >= 0) { // sonst war die Regel schon weg, und Stelle -1 läge weit hinter dem Ende (Absturz)
        l.insertFilterAt(at, filter);
      }
      fill();
      if (!saved) {
        undone();
      }
    }
  });
  list.addEventListener("keydown", e => {
    const rows = [...list.querySelectorAll(".mc-rule")];
    const i = rows.findIndex(r => r.hasAttribute("selected"));
    if ((e.key == "ArrowDown" || e.key == "ArrowUp") && e.altKey) {
      e.preventDefault();
      stepRule(e.key == "ArrowDown" ? 1 : -1);
    } else if (e.key == "ArrowDown" || e.key == "ArrowUp") {
      e.preventDefault();
      select(rows[Math.max(0, Math.min(rows.length - 1, i + (e.key == "ArrowDown" ? 1 : -1)))] || null);
    } else if (e.key == "Enter") {
      editRule();
    } else if (e.key == "Backspace" || e.key == "Delete") {
      del.click();
    }
  });
  // beim Zurückkommen neu lesen (Regeln aus „Regel aus E-Mail erstellen …“ oder Thunderbirds Fenster)
  doc.addEventListener("paneSelected", () => {
    if (box.isConnected && !box.hidden) {
      fill();
    }
  });
  fill();
}

// Mail → Rules… und „Regeln …“ unter General öffnen die Seite statt
// Thunderbirds Fenster
async function openRulesSettings(w) {
  return openHaloSettings(w, RULES_PANE);
}
const dataURIs = new Map();
// Zuschnitt eines Symbols: neuer viewBox („x y b h“) und ohne die Kachel. Kachel ist das erste <rect>
// außerhalb von <defs>/<clipPath>/<mask>/<pattern>/<symbol> – nicht das erste beliebige, sonst leert ein
// Rechteck im clipPath den Zuschnitt und vom Symbol bleibt nur die Kachel (leeres weißes Quadrat).
// Besteht die Kachel aus mehreren Rechtecken (Fläche, Lichtkante, Haarlinie), tragen sie die Klasse „kachel“
// und fallen alle weg (sonst blieben die Ecken der Kanten im Zuschnitt sichtbar)
function cropSvg(text, crop) {
  text = text.replace(/viewBox="[^"]*"/, `viewBox="${crop}"`);
  const inDefs = [...text.matchAll(/<(defs|clipPath|mask|pattern|symbol)\b[^>]*>[^]*?<\/\1>/g)].map(m => [m.index, m.index + m[0].length]);
  const draussen = [...text.matchAll(/<rect\b[^>]*\/>/g)].filter(m => !inDefs.some(([a, b]) => m.index >= a && m.index < b));
  const kachel = draussen.filter(m => /\bclass="[^"]*\bkachel\b/.test(m[0]));
  for (const m of (kachel.length ? kachel : draussen.slice(0, 1)).reverse()) {
    text = text.slice(0, m.index) + text.slice(m.index + m[0].length);
  }
  return text;
}
function dataURI(url, crop = null) {
  const key = url + (crop || "");
  if (!dataURIs.has(key)) {
    const channel = NetUtil.newChannel({ uri: url, loadUsingSystemPrincipal: true });
    const stream = channel.open();
    let text = NetUtil.readInputStreamToString(stream, stream.available(), { charset: "UTF-8" });
    stream.close();
    if (crop) {
      text = cropSvg(text, crop);
    }
    dataURIs.set(key, "data:image/svg+xml;charset=utf-8," + encodeURIComponent(text));
  }
  return dataURIs.get(key);
}
function hookPrefCategories(cw, restorers = null) {
  const doc = cw.document;
  const categories = doc.getElementById("categories");
  const deck = doc.getElementById("paneDeck");
  // Fußzeile wartet (mc-footer-wait, gesetzt vor dem ersten Bild im docObserver): jetzt steht fest, ob sie bleibt
  const footerDone = () => doc.documentElement?.removeAttribute("mc-footer-wait");
  if (!categories || !deck || typeof cw.register_module != "function") {
    if (doc.readyState == "complete") {
      footerDone();
    }
    return;
  }
  if (ownedElement(doc, "mcCat-" + HALO_PANE)) {
    footerDone();
    return;
  }
  // Reste einer älteren Fassung (Update ohne Neustart) entfernen – auch die Zeilen der Suchtreffer
  // (.mc-halo-found): blieben sie stehen, hängte jeder Aufruf einen weiteren Satz an, und die Suche
  // zeigte jedes Ergebnis mehrfach
  for (const old of doc.querySelectorAll(".mc-embed-cat, .mc-embed-pane, .mc-subcats, .mc-halo-found")) {
    old.remove();
  }
  // Kontoeinstellungen und Add-ons laufen nicht innerhalb dieser Seite: Sie
  // greifen auf „top“ zu (top.frames.contentFrame …), das wäre hier die
  // Einstellungsseite. Ihr Browser liegt deshalb im Hauptfenster über der
  // Fläche rechts der Seitenleiste – wie in einem eigenen Tab
  const host = cw.browsingContext?.embedderElement?.parentNode;
  const overlays = new Map();
  const detach = [];
  const X = "http://www.w3.org/1999/xhtml";
  // Name wie Thunderbird ihn in der Fußzeile zeigt; ist die nach 6 s noch
  // nicht übersetzt oder fehlt der Link ganz (z. B. Windows), der eigene
  // (sonst fehlten die Kategorien ganz)
  const since = cw.__mcPrefSince || (cw.__mcPrefSince = Date.now());
  const late = Date.now() - since > 6000;
  const labelOf = pane => {
    const link = pane.footer ? doc.getElementById(pane.footer) : null;
    return pane.label || (pane.rules && tr(pane.name)) || link?.querySelector(".sidebar-footer-label")?.textContent.trim() ||
      link?.querySelector(".sidebar-footer-label")?.getAttribute("value") ||
      ((late || (pane.footer && !link)) && pane.name ? tr(pane.name) : "");
  };
  // alle Kategorien auf einmal: ist eine Fußzeile noch nicht übersetzt
  // (langsamer Start, z. B. Linux), gleich noch einmal – sonst stünde
  // halo.spaces schon da und Konten/Add-ons kämen nie dazu (der Aufruf oben
  // bricht dann ab); ein Nachversuch zur Zeit, egal wie oft man gerufen wird
  if (host && PREF_PANES.some(p => !labelOf(p))) {
    if (!cw.__mcPrefRetry) {
      cw.__mcPrefRetry = cw.setTimeout(() => {
        cw.__mcPrefRetry = 0;
        try {
          hookPrefCategories(cw, restorers);
        } catch (e) {
          log("pref categories retry error", e);
        }
      }, 150);
    }
    return;
  }
  cw.__mcPrefSince = 0;
  const added = [];
  for (const pane of PREF_PANES) {
    const link = pane.footer ? doc.getElementById(pane.footer) : null;
    const label = labelOf(pane);
    if (!label || (!pane.options && !pane.rules && !host)) {
      continue;
    }
    const item = doc.createXULElement("richlistitem");
    item.id = "mcCat-" + pane.value;
    item.__mcOwner = HOOK_OWNER;
    item.className = "category mc-embed-cat";
    item.setAttribute("value", pane.value);
    item.setAttribute("align", "center");
    item.setAttribute("tooltiptext", label);
    const img = doc.createElementNS(X, "img");
    img.className = "category-icon";
    img.setAttribute("alt", "");
    // about:preferences lässt Bilder nur aus chrome:, data: … zu (CSP) – eigenes Symbol als data:
    img.src = pane.icon ? dataURI(pane.icon, pane.crop) : link?.querySelector("img")?.src || "";
    const name = doc.createXULElement("label");
    name.className = "category-name";
    name.setAttribute("flex", "1");
    name.textContent = label;
    item.append(img, name);
    categories.append(item);
    if (pane.value == HALO_PANE) {
      item.toggleAttribute("mc-update", !!UpdateNote.pending);
    }
    // Unterpunkte der Seite direkt darunter (nur bei gewählter Kategorie sichtbar)
    let subs = null;
    if (pane.src) {
      subs = doc.createXULElement("vbox");
      subs.className = "mc-subcats";
      subs.id = "mcSub-" + pane.value;
      subs.hidden = true;
      categories.append(subs);
      added.push(subs);
    }
    // Inhalt: leere Fläche (Thunderbird zeigt beim Wechsel nur, was zur
    // Kategorie gehört), die Seite lädt erst beim ersten Öffnen
    const box = doc.createXULElement("vbox");
    box.className = "mc-embed-pane";
    box.id = "mcPane-" + pane.value;
    box.setAttribute("data-category", pane.value);
    // nicht in der Suche der Einstellungen (dort fände man ihren Inhalt nicht)
    box.setAttribute("data-hidden-from-search", "true");
    box.setAttribute("data-subpanel", "true");
    box.hidden = true;
    deck.append(box);
    const init = () => {
      if (pane.rules) {
        if (!box.firstChild) {
          buildRulesPane(cw, box);
        }
      } else if (pane.options) {
        loadOptionsPane(cw, box);
      } else if (!overlays.has(pane.value)) {
        const browserEl = embedPage(host, pane.src);
        overlays.set(pane.value, browserEl);
        detach.push(attachSubnav(subs, browserEl, pane.src));
        if (pane.src == "about:accountsettings") {
          const topWin = host.ownerDocument.defaultView;
          detach.push(watchAccountPage(browserEl, topWin,
            () => topWin.document.getElementById("tabmail")?.currentTabInfo?.browser?.contentWindow == cw));
        }
        mark();
      }
    };
    try {
      cw.register_module(pane.value, { init });
    } catch (e) {
      log("pref pane register error", pane.value, e);
    }
    added.push(item, box);
  }
  if (!added.length) {
    return;
  }
  // Gruppen nach Nutzung, nur durch Abstand getrennt (spaces.css): General,
  // Account Settings, Appearance, Notifications (ab Thunderbird 163, an seinem
  // Platz), Composition · Privacy & Security, Calendar, Chat · Add-ons and
  // Themes, halo.spaces, Kategorien anderer Add-ons, Beta Features (ab 163, nur
  // im Beta-Kanal), Export for Mobile ganz unten
  const calCat = doc.getElementById("category-calendar");
  const calNext = calCat?.nextSibling;
  const qrCat = doc.getElementById("category-qrexport");
  const qrNext = qrCat?.nextSibling;
  const own = value => [doc.getElementById("mcCat-" + value), doc.getElementById("mcSub-" + value)].filter(Boolean);
  const mine = el => el?.parentNode == categories;
  const generalCat = doc.getElementById("category-general");
  if (mine(generalCat)) {
    generalCat.after(...own("paneMcAccounts"));
  }
  const composeCat = doc.getElementById("category-compose") || doc.getElementById("category-composition");
  if (mine(composeCat)) {
    composeCat.after(...own(RULES_PANE));
  }
  const privacyCat = doc.getElementById("category-privacy");
  const chatCat = doc.getElementById("category-chat");
  if (mine(calCat)) {
    if (mine(chatCat)) {
      chatCat.before(calCat);
    } else if (mine(privacyCat)) {
      privacyCat.after(calCat);
    }
  }
  const group3 = [...own("paneMcAddons"), ...own(HALO_PANE)];
  const lastOf2 = [chatCat, calCat, privacyCat].find(mine);
  if (lastOf2 && group3.length) {
    lastOf2.after(...group3);
  }
  if (mine(qrCat)) {
    categories.append(qrCat);
  }
  // Suche der Einstellungen: die halo.spaces-Seite liegt in einem eigenen
  // Browser, den Thunderbirds Suche nicht sieht – jede Option deshalb auch als
  // eigene, durchsuchbare Zeile (nur in den Suchergebnissen sichtbar, eigene
  // Kategorie ohne Eintrag in der Leiste); Klick zeigt die Option auf der Seite
  const haloBox = doc.getElementById("mcPane-" + HALO_PANE);
  if (haloBox) {
    const showOption = key => {
      haloBox.__mcFocus = key;
      try {
        const input = doc.getElementById("searchInput");
        if (input) {
          input.value = "";
        }
        if (cw.gSearchResultsPane) {
          cw.gSearchResultsPane.query = "";
          cw.gSearchResultsPane.getFindSelection(cw).removeAllRanges();
          cw.gSearchResultsPane.removeAllSearchTooltips();
        }
        doc.getElementById("header-searchResults")?.setAttribute("hidden", "true");
        doc.getElementById("no-results-message")?.setAttribute("hidden", "true");
      } catch {} // gewollt: Suchanzeige der Einstellungen schon weg
      cw.gotoPref(HALO_PANE);
      // Die Seite gibt es oft schon, bevor „Show“ kommt: Thunderbirds Suche legt
      // alle Kategorien an (auch unsere, dann ohne Sprungziel). Hat ihr Laden
      // begonnen, wird sie mit dem Sprungziel (neu) geladen – auch wenn die erste
      // Adresse noch nicht angekommen ist (vorher ging „Show“ in diesem Moment
      // verloren); davor nimmt loadOptionsPane das Sprungziel selbst mit
      const frame = haloBox.querySelector("browser");
      if (frame && haloBox.__mcLoadStarted) {
        // derselbe Anker noch einmal löst kein hashchange aus (Gecko springt nur im
        // Dokument) – beim zweiten „Show“ für dieselbe Option deshalb mit „~“ abwechseln
        const hash = haloBox.__mcHash == `s-${key}` ? `s-${key}~` : `s-${key}`;
        haloBox.__mcHash = hash;
        frame.fixupAndLoadURIString(`${extensionBaseURL}options/options.html?in=prefs#${hash}`,
          { triggeringPrincipal: Services.scriptSecurityManager.getSystemPrincipal() });
      }
    };
    for (const [section, rows] of haloSections()) {
      for (const row of rows) {
        if ((row.mac && Services.appinfo.OS != "Darwin") || (row.notMac && Services.appinfo.OS == "Darwin") ||
            (row.needs && !settingNeeds()[row.needs])) {
          continue;
        }
        const entry = doc.createXULElement("hbox");
        entry.className = "mc-halo-found";
        entry.setAttribute("data-category", "paneMcHaloSearch");
        entry.setAttribute("align", "center");
        entry.hidden = true;
        const text = doc.createXULElement("vbox");
        text.setAttribute("flex", "1");
        const where = doc.createElementNS(X, "div");
        where.className = "mc-halo-found-where";
        where.textContent = `halo.spaces › ${section}`;
        const name = doc.createElementNS(X, "div");
        name.className = "mc-halo-found-name";
        name.textContent = row.label;
        const hint = doc.createElementNS(X, "div");
        hint.className = "mc-halo-found-hint";
        hint.textContent = row.hint || "";
        // Thunderbirds Suche liest das Attribut searchkeywords an Elementen ohne Kinder mit (findInPage.js)
        if (row.keywords?.length) {
          hint.setAttribute("searchkeywords", row.keywords.join(" "));
        }
        text.append(where, name, hint);
        const button = doc.createElementNS(X, "button");
        button.className = "mc-halo-found-show";
        button.textContent = tr("Show");
        button.addEventListener("click", () => showOption(row.key));
        entry.append(text, button);
        deck.append(entry);
        added.push(entry);
      }
    }
  }
  // Fußzeile nur weg, wenn ihre Links wirklich als Kategorien da sind
  const footer = doc.querySelector("#pref-category-box .sidebar-footer-list");
  if (footer && PREF_PANES.every(p => !p.footer || doc.getElementById("mcCat-" + p.value))) {
    footer.hidden = true;
  }
  footerDone();
  // Fläche der eingebetteten Seiten: rechts neben der Seitenleiste (folgt
  // ihrem Ein-/Ausblenden und ihrer Breite)
  const sidebar = doc.getElementById("pref-category-box");
  // (Browser verhalten sich wie Bilder: Breite und Höhe ausdrücklich, Abstände allein dehnen sie nicht)
  const place = () => {
    const x = Math.max(0, Math.round(rectOf(sidebar)?.right || 0));
    for (const browserEl of overlays.values()) {
      browserEl.style.insetInlineStart = `${x}px`;
      browserEl.style.width = `${Math.max(0, host.clientWidth - x)}px`;
      browserEl.style.height = `${host.clientHeight}px`;
    }
  };
  const ro = new cw.ResizeObserver(place);
  if (sidebar) {
    ro.observe(sidebar);
  }
  ro.observe(doc.documentElement);
  // gewählte Kategorie: Inhalt ohne Thunderbirds 800-px-Spalte, passende Seite zeigen
  // (Unterpunkte nur bei gewählter Kategorie und nicht von Hand zugeklappt)
  let folded = false;
  function mark(event) {
    const value = categories.selectedItem?.value || "";
    if (event) {
      folded = false; // neue Kategorie: Unterpunkte wieder offen
    }
    doc.documentElement.toggleAttribute("mc-embed", PREF_PANES.some(p => p.value == value && !p.rules));
    for (const [key, browserEl] of overlays) {
      browserEl.hidden = key != value;
    }
    for (const subs of categories.querySelectorAll(".mc-subcats")) {
      subs.hidden = folded || subs.id != "mcSub-" + value;
    }
    categories.selectedItem?.toggleAttribute("mc-folded", folded);
    place();
    // wieder gezeigte Kontoeinstellungen lesen einen fremd geänderten Stand neu
    accountPageFreshen(overlays.get("paneMcAccounts"));
  }
  // erneuter Klick auf die schon gewählte Kategorie klappt ihre Unterpunkte
  // auf bzw. zu (Kontoeinstellungen, Add-ons) – wie Ordner im Finder
  let wasSelected = null;
  const onDown = e => {
    wasSelected = e.button == 0 ? categories.selectedItem : null;
  };
  const onClick = e => {
    const item = e.target.closest?.("richlistitem.mc-embed-cat");
    if (e.button != 0 || !item || item != wasSelected || item != categories.selectedItem ||
      !doc.getElementById("mcSub-" + item.value)) {
      return;
    }
    folded = !folded;
    mark();
  };
  categories.addEventListener("mousedown", onDown, true);
  categories.addEventListener("click", onClick);
  doc.addEventListener("paneSelected", mark);
  mark();
  // Thunderbird wählt beim Öffnen die zuletzt gezeigte Kategorie – war das eine
  // von uns (oder verlangt der Aufruf sie, #mcHalo), gab es sie da noch nicht
  const wanted = (cw.location.hash || "").slice(1);
  const last = Services.xulStore.getValue("about:preferences", "paneDeck", "lastSelected");
  const target = PREF_PANES.find(p => p.value == "pane" + wanted.charAt(0).toUpperCase() + wanted.slice(1)) ||
    (!wanted || wanted == "general" ? PREF_PANES.find(p => p.value == last) : null);
  if (target && doc.getElementById("mcCat-" + target.value)) {
    cw.gotoPref?.(target.value);
  }
  // Beim Öffnen ruft Thunderbird die Startseite (General bzw. die zuletzt
  // gezeigte, auch über die Adresse #general) teils erst Sekunden später auf –
  // bei langsamem Start (Linux) nach einer schon gewählten Kategorie, die
  // Auswahl sprang auf General zurück. Hat der Nutzer seit dem Öffnen selbst
  // gewählt oder schon eine Suche begonnen, wird dieser eine verspätete Aufruf
  // übergangen (sonst waren Suchfeld und Treffer wieder weg)
  const origGoto = cw.gotoPref;
  const startPane = categories.selectedItem?.value || "paneGeneral";
  // Als verspäteter Startaufruf kommt nur noch die Startseite in Frage, die beim Öffnen verlangt wurde: die zuletzt
  // gezeigte hat Thunderbird schon aufgerufen, wenn sie hier gewählt ist (gLastCategory). Wer sie danach verlangt
  // (z. B. ein Menü), will wirklich dorthin – vorher blieb die Seite in den ersten 30 s auf der alten Kategorie
  const wantedPane = cw.browsingContext?.topChromeWindow?.document.getElementById("tabmail")?.tabInfo
    .find(t => t.browser?.contentWindow == cw)?.paneID;
  const startDone = cw.gLastCategory?.category == startPane && wantedPane != startPane;
  const opened = Date.now();
  // Auswahl in der Seitenleiste (Klick, Tasten): Thunderbird ruft gotoPref
  // mitten in ihrem „select“ auf – das ist immer gewollt. Der verspätete
  // Startaufruf kommt dagegen von außerhalb (unter Linux 20–50 ms nach dem Klick);
  // gotoPref() ohne Kategorie folgt nur der Adresse (#…) und bleibt unberührt
  let userPane = null, inSelect = 0, skipped = false;
  const selectStart = () => {
    inSelect++;
    userPane = categories.selectedItem?.value || null;
  };
  const selectEnd = () => (inSelect = Math.max(0, inSelect - 1));
  // laufende Suche: Thunderbird leert beim Löschen der Eingabe erst seine Anfrage
  // und kehrt dann selbst zu General zurück – das bleibt erlaubt
  const searching = () => !!(cw.gSearchResultsPane?.query && doc.getElementById("searchInput")?.value.trim());
  categories.addEventListener("select", selectStart, true);
  categories.addEventListener("select", selectEnd);
  if (typeof origGoto == "function") {
    cw.gotoPref = function (category, ...rest) {
      const late = !inSelect && !skipped && ((userPane && userPane != startPane) || searching()) &&
        Date.now() - opened < 30000 && ((category == startPane && !startDone) || category == "paneGeneral");
      if (late) {
        skipped = true;
        // (für den automatischen Test: der echte verspätete Aufruf kam schon)
        cw.gotoPref.__mcSkipped = true;
        log("pref categories: late start call skipped", category);
        return Promise.resolve();
      }
      return origGoto.call(this, category, ...rest);
    };
    cw.gotoPref.__mcOrig = origGoto;
  }
  restorers?.push(() => {
    categories.removeEventListener("select", selectStart, true);
    categories.removeEventListener("select", selectEnd);
    if (cw.gotoPref?.__mcOrig == origGoto) {
      cw.gotoPref = origGoto;
    }
    doc.removeEventListener("paneSelected", mark);
    categories.removeEventListener("mousedown", onDown, true);
    categories.removeEventListener("click", onClick);
    ro.disconnect();
    detach.forEach(f => f());
    const was = categories.selectedItem?.classList.contains("mc-embed-cat");
    if (calCat?.parentNode == categories && calNext?.parentNode == categories) {
      categories.insertBefore(calCat, calNext);
    }
    if (qrCat?.parentNode == categories && qrNext?.parentNode == categories) {
      categories.insertBefore(qrCat, qrNext);
    }
    added.forEach(el => el.remove());
    overlays.forEach(browserEl => browserEl.remove());
    if (footer) {
      footer.hidden = false;
    }
    doc.documentElement.removeAttribute("mc-embed");
    if (was) {
      cw.gotoPref?.("paneGeneral");
    }
  });
}

// Einstellungen ohne Mausrad bedienbar: ein Klick auf eine freie Stelle der
// Seite gibt dem scrollenden Inhalt den Fokus – danach scrollen Pfeiltasten
// und Bild-ab die Seite. Sonst bliebe der Fokus in der Seitenleiste und die
// Pfeiltasten wechselten die Kategorie (Thunderbird macht das ebenso; ohne
// sichtbare Bildlaufleiste fehlt aber der Ausweg über die Leiste)
function hookPrefKeyboardScroll(cw, restorers = null) {
  const doc = cw.document;
  const box = doc.getElementById("preferencesContainer");
  if (!box || doc.__mcKeyScroll) {
    return;
  }
  doc.__mcKeyScroll = true;
  const hadTabIndex = box.hasAttribute("tabindex");
  if (!hadTabIndex) {
    box.setAttribute("tabindex", "-1");
  }
  const INTERACTIVE = "button, input, textarea, select, menulist, checkbox, radio, richlistbox, label, a, "
    + "toolbarbutton, [tabindex]:not(#preferencesContainer), [contenteditable]";
  const onDown = e => {
    if (e.button != 0 || !box.contains(e.target) || e.target.closest?.(INTERACTIVE)) {
      return;
    }
    box.focus({ preventScroll: true });
  };
  doc.addEventListener("mousedown", onDown);
  restorers?.push(() => {
    doc.removeEventListener("mousedown", onDown);
    if (!hadTabIndex) {
      box.removeAttribute("tabindex");
    }
    delete doc.__mcKeyScroll;
  });
}

// Einstellungen → Appearance: Beschriftungen ohne Doppelpunkt wie die
// übrigen Felder („Select view style“, „Default Threading“). Fluent setzt
// value neu (Sprachwechsel, spätes Übersetzen) → beobachten
function hookPrefLabelColons(cw, restorers = null) {
  const doc = cw.document;
  if (doc.__mcLabelColons) {
    return;
  }
  const SEL = 'label[data-l10n-id="appearance-view-style-select"], label[data-l10n-id="default-flag-label"]';
  const strip = v => v.replace(/\s*:\s*$/, "");
  const fix = () => {
    for (const el of doc.querySelectorAll(SEL)) {
      const v = el.getAttribute("value");
      if (v && strip(v) != v) {
        el.setAttribute("value", strip(v));
      }
    }
  };
  const labels = [...doc.querySelectorAll(SEL)];
  if (!labels.length) {
    return;
  }
  doc.__mcLabelColons = true;
  fix();
  const mo = new cw.MutationObserver(fix);
  for (const el of labels) {
    mo.observe(el, { attributes: true, attributeFilter: ["value"] });
  }
  restorers?.push(() => {
    mo.disconnect();
    delete doc.__mcLabelColons;
    doc.l10n?.translateElements(labels).catch(() => {}); // gewollt: Seite schon entladen, nichts zurückzustellen
  });
}

// Beschriftungen von Feldern ohne Doppelpunkt in Fenstern, Dialogen und
// Einstellungen („Location“, „Filter name“, „Width“), wie in den Einstellungs-
// Dialogen und im Termin-Fenster. Beschriftung heißt: Text direkt vor bzw. zu
// einem Text- oder Auswahlfeld (label control/for, nächstes Geschwister, auch
// Kästchen und Optionen mit Feld dahinter, Kopfzellen der Infotabellen).
// Einleitende Sätze vor einer Liste (Legenden, Beschreibungen, Text vor
// Kästchen oder Optionen) und lange Sätze (Komma oder mehr als acht Wörter)
// behalten ihn. Der Verfassen-Kopf („To:“, „Subject:“) gehört nicht dazu.
// Fluent setzt Texte neu (spätes Übersetzen, Sprachwechsel) → beobachten
const FIELD_SEL = 'input:not([type="checkbox"], [type="radio"], [type="hidden"], [type="button"], [type="submit"], [type="reset"], [type="image"]), menulist, select:not([multiple], [size]), textarea, search-textbox';
const colonDocs = new Set();
function colonLabelText(el) {
  if (el.localName == "moz-input-password" || el.localName == "moz-input-text") {
    return ["label", el.getAttribute("label")];
  }
  if (el.localName == "checkbox" || el.localName == "radio") {
    return ["label", el.getAttribute("label")];
  }
  if (el.hasAttribute("value")) {
    return ["value", el.getAttribute("value")];
  }
  if (el.childElementCount == 0) {
    return ["text", el.textContent];
  }
  return [null, null];
}
function isFieldLabel(el) {
  if (el.localName == "moz-input-password" || el.localName == "moz-input-text") {
    return true;
  }
  const doc = el.ownerDocument;
  const isField = e => !!e && (e.matches(FIELD_SEL) || !!e.firstElementChild?.matches(FIELD_SEL));
  const shown = e => !e.hidden && !e.hasAttribute("hidden") && e.ownerDocument.defaultView?.getComputedStyle(e)?.display != "none";
  const nextOf = e => {
    let n = e.nextElementSibling;
    while (n && !shown(n)) {
      n = n.nextElementSibling;
    }
    return n;
  };
  const next = nextOf(el);
  if (el.localName == "th") {
    return next?.localName == "td";
  }
  const target = el.getAttribute("control") || el.getAttribute("for");
  const ctrl = target ? doc.getElementById(target) : null;
  if (ctrl && ctrl.matches(FIELD_SEL)) {
    return true;
  }
  // Zusammenfassung der Konto-Assistenten: Beschriftung vor ihrem Wert
  // („account.name.label“ vor „account.name.text“)
  if (el.id?.endsWith(".label") && doc.getElementById(el.id.slice(0, -6) + ".text")) {
    return true;
  }
  // Feld in einer eigenen Spalte, das sich auf diese Beschriftung bezieht
  // (Bild-Dialog: Option „Alternate text“ links, Feld rechts)
  const labelled = el.id && doc.querySelector(`[aria-labelledby~="${doc.defaultView.CSS.escape(el.id)}"]`);
  if (labelled && labelled.matches(FIELD_SEL)) {
    return true;
  }
  // Kästchen bzw. Option mit eigenem Text: zählt nur mit Feld dahinter; auch die
  // Beschriftung allein in ihrer hbox, deren Nachbar das Feld ist (Schriften: „Main font style:“)
  const box = el.parentElement;
  return isField(next) || (!next && box?.localName == "hbox" && box.childElementCount == 1 && !!nextOf(box)?.matches(FIELD_SEL));
}
// kurz genug für eine Beschriftung: kein Komma, höchstens acht Wörter
const isShortLabel = core => !!core && !core.includes(",") && core.trim().split(/\s+/).length <= 8;
// Eingabe-Rückfrage: Der Meldungstext ist die Beschriftung des Felds (Thunderbird leert dafür loginLabel).
// Kurz wird er grau (mc-field-label) und verliert den Doppelpunkt, längere Sätze und Fragen bleiben
function fixPromptColon(doc, changed) {
  const body = doc.getElementById("infoBody"), field = doc.getElementById("loginContainer");
  if (!body || !field || field.hidden || doc.getElementById("loginLabel")?.getAttribute("value") !== "") {
    return;
  }
  const text = body.textContent, core = text.replace(/\s*:\s*$/, "");
  if (core == text || !isShortLabel(core)) {
    return;
  }
  if (!changed.has(body)) {
    changed.set(body, ["text", text]);
  }
  body.textContent = core;
  body.setAttribute("mc-field-label", "");
}
function fixFieldColons(doc, changed) {
  // Rückfragen: nur der Meldungstext vor einem Eingabefeld
  if (doc.documentElement.id == "commonDialogWindow") {
    fixPromptColon(doc, changed);
    return;
  }
  for (const el of doc.querySelectorAll("label, th, checkbox, radio, moz-input-password, moz-input-text")) {
    if (el.closest("menupopup, menulist, tree, richlistitem, #MsgHeadersToolbar") ||
        (el.localName == "label" && el.parentElement?.closest("checkbox, radio"))) {
      continue;
    }
    const [kind, text] = colonLabelText(el);
    if (!kind || !text || !/:\s*$/.test(text)) {
      continue;
    }
    const core = text.replace(/\s*:\s*$/, "");
    if (!isShortLabel(core) || !isFieldLabel(el)) {
      continue;
    }
    if (!changed.has(el)) {
      changed.set(el, [kind, text]);
    }
    if (kind == "text") {
      el.textContent = core;
    } else {
      el.setAttribute(kind, core);
    }
  }
}
// Aktivitätsfenster wie Apple Mail „Activity“: Titel, erste Größe 300 × 165 (nur ohne gemerkte Größe), Laufendes
// über Beendetem, leerer Zustand, „Clear List“ nur mit Beendetem; dazu der Balken-Fehler von Thunderbird
// (onProgressChanged nimmt den ersten Balken des Fensters statt den eigenen). Aussehen: userChrome.css „Aktivitäten“
function hookActivityWindow(win) {
  const url = "chrome://messenger/content/activity.xhtml";
  const root = win.document.documentElement;
  if (root && !Services.xulStore.hasValue(url, "activityManager", "width")) {
    root.setAttribute("width", "300");
    root.setAttribute("height", "165");
  }
  win.addEventListener("DOMContentLoaded", () => {
    const doc = win.document;
    doc.querySelector("title")?.removeAttribute("data-l10n-id");
    doc.title = tr("Activity");
    const view = doc.getElementById("activityView");
    if (!view) {
      return;
    }
    view.setAttribute("mc-empty", tr("No activity"));
    const meterOf = li => li.querySelector(":scope > progress.progressmeter");
    const running = li => !!(meterOf(li) && !meterOf(li).hidden);
    const eigenerWert = li => li.activityListener.onProgressChanged(li.activity, li.activity.lastStatusText,
      li.activity.workUnitComplete, li.activity.totalWorkUnits);
    const tidy = () => {
      const items = [...view.querySelectorAll("li[is='activity-process-item']")];
      let neu = false;
      for (const li of items) {
        const meter = meterOf(li);
        if (meter && !li.__mcFixed) {
          li.__mcFixed = true;
          neu = true;
          li.activityListener.onProgressChanged = (act, statusText, done, total) => {
            if (total == 0) {
              meter.removeAttribute("value");
            } else {
              meter.value = (100.0 * done) / total;
            }
            li.statusText = statusText;
          };
        }
        const text = li.querySelector(".displayText");
        if (text) {
          text.title = text.textContent;
        }
      }
      // Beim Einfügen einer Zeile lief noch Thunderbirds alter Listener und schrieb ihren Wert in den ersten Balken
      // des Fensters: dann alle korrigierten Zeilen einmal auf ihren eigenen Wert setzen, nicht nur die neue
      if (neu) {
        for (const li of items) {
          if (li.__mcFixed) {
            try {
              eigenerWert(li);
            } catch (e) {
              debugLog("activity value", String(e).slice(0, 120));
            }
          }
        }
      }
      for (const li of view.querySelectorAll("li.activityitem")) {
        li.toggleAttribute("mc-run", running(li));
      }
      const cards = [];
      for (const li of [...view.children].filter(c => c.localName == "li")) {
        const run = li.classList.contains("activitygroup") ? [...li.querySelectorAll("li.activityitem")].some(running) : running(li);
        li.toggleAttribute("mc-run", run);
        li.toggleAttribute("mc-card", !run);
        li.removeAttribute("mc-top");
        li.removeAttribute("mc-bottom");
        if (!run) {
          cards.push(li);
        }
      }
      cards[0]?.setAttribute("mc-top", "");
      cards.at(-1)?.setAttribute("mc-bottom", "");
      doc.getElementById("activityContainer")?.toggleAttribute("mc-clearable",
        [...view.querySelectorAll("li.activityitem")].some(li => !running(li)));
    };
    new win.MutationObserver(tidy).observe(view, { childList: true, subtree: true, attributes: true, attributeFilter: ["hidden"] });
    tidy();
  }, { once: true });
}

function hookFieldColons(win) {
  const doc = win.document;
  if (!doc?.documentElement || doc.__mcFieldColons) {
    return;
  }
  doc.__mcFieldColons = true;
  const entry = { doc, changed: new Map(), mo: null };
  let queued = false;
  const run = () => {
    queued = false;
    try {
      fixFieldColons(doc, entry.changed);
    } catch (e) {
      log("field colons error", String(e).slice(0, 120));
    }
  };
  run();
  entry.mo = new win.MutationObserver(() => {
    if (!queued) {
      queued = true;
      win.setTimeout(run, 0);
    }
  });
  entry.mo.observe(doc.documentElement, {
    subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ["value", "label"],
  });
  colonDocs.add(entry);
  win.addEventListener("unload", () => {
    entry.mo.disconnect();
    colonDocs.delete(entry);
  }, { once: true });
}
function restoreFieldColons() {
  for (const { doc, changed, mo } of colonDocs) {
    try {
      mo.disconnect();
      for (const [el, [kind, text]] of changed) {
        if (kind == "text") {
          el.textContent = text;
        } else {
          el.setAttribute(kind, text);
        }
      }
      delete doc.__mcFieldColons;
    } catch {} // gewollt: Fenster schon zu
  }
  colonDocs.clear();
}

// Neuer Kalender wie die übrigen kleinen Assistenten (Variante A, Maintainer
// 16.11.2026): Überschrift aus dem Fenstertitel (mc-title, Gestaltung in
// spaces.css), Cancel links, Back und Hauptknopf rechts, das Fenster so hoch
// wie die höchste der drei Hauptseiten (Art wählen, lokal, im Netz) statt
// Thunderbirds fester Mindesthöhe von 380 px mit großer Leerfläche. Läuft im
// load-Ereignis direkt nach dem des Dialogs.
//
// Bauregel Höhe (Linux-VM, 30.11.2026): nicht beim load-Ereignis messen und
// nachträglich verkleinern. Unter Linux und Windows bemisst der Dialog sein
// Fenster erst nach allen load-Handlern (dialog.js _postLoadInit, direkte
// Aufgabe), beim load-Ereignis ist es dort noch 1 px hoch; und Thunderbirds
// Mindesthöhe von 380 px am Wurzelelement bleibt unter GTK Grenze des
// Fensters und zieht es nach jedem Verkleinern wieder auf 380 px. Daher gilt
// diese Mindesthöhe von Anfang an nicht (spaces.css), und während des
// Bemessens steht der Dialog im Zustand mc-sizing: die drei Hauptseiten
// liegen unsichtbar übereinander, ohne 100vh, so dass Thunderbirds eigenes
// sizeToContent gleich die richtige Höhe findet. Unter macOS hat der Dialog
// schon im eigenen load-Handler bemessen, dort wird einmal nachbemessen (vor
// dem ersten Bild). Danach endet mc-sizing; die Seiten nach der Suche im Netz
// behalten ihre Listen (100vh, die Liste füllt die Seite wie bei Thunderbird).
function calendarCreationLayout(win) {
  const doc = win.document, dlg = doc.getElementById("calendar-creation-dialog");
  if (!dlg || dlg.hasAttribute("mc-title")) {
    return;
  }
  if (doc.title) {
    dlg.setAttribute("mc-title", doc.title);
  }
  // Farbfeld mit der ersten freien Farbe der Palette statt Thunderbirds blasser Standardfarbe (eine Wahl des
  // Nutzers oder eine Farbe vom Server gilt)
  const picker = doc.getElementById("local-calendar-color-picker");
  if (picker && isDefaultCalendarColor(picker.value)) {
    const { cal } = ChromeUtils.importESModule("resource:///modules/calendar/calUtils.sys.mjs");
    picker.value = nextCalendarColor(cal.manager.getCalendars());
  }
  for (const [type, order] of [["cancel", -1], ["extra2", 1], ["accept", 2]]) {
    const b = dlg.getButton?.(type);
    if (b) {
      b.style.order = order;
    }
  }
  // Seiten übereinander im Raster des Inhaltsbereichs (Schatten-DOM des
  // Dialogs); 13 px Zugabe ergeben mit dem Abstand der Seite 20 px Luft über
  // der Knopfzeile (30 px bis zu den Knöpfen) auf der höchsten Seite
  const box = dlg.shadowRoot?.querySelector('[part="content-box"]');
  if (!box) {
    return;
  }
  dlg.setAttribute("mc-sizing", "true");
  box.style.display = "grid";
  box.style.paddingBlockEnd = "13px";
  if (IS_MAC) {
    win.sizeToContent();
  }
  // die Mindesthöhe des Fensters (statt Thunderbirds 380 px, spaces.css) ist
  // danach die bemessene Höhe
  Services.tm.dispatchDirectTaskToCurrentThread(() => {
    doc.documentElement.style.setProperty("--mt-calendar-creation-min", `${Math.floor(doc.documentElement.getBoundingClientRect().height)}px`);
    dlg.removeAttribute("mc-sizing");
    box.style.removeProperty("display");
    box.style.removeProperty("padding-block-end");
  });
}

// Add-ons-Verwaltung: Im Menü „…“ einer Karte steht „Remove“ wie im Vorbild
// (Löschen zuletzt in eigener Gruppe) am Ende nach einer Trennlinie, oben
// Preferences und Manage; Thunderbird setzt es als Erstes. Umgestellt wird nur
// die Vorlage der Karten (und schon gebaute Menüs); Befehle, Ein-/Ausblenden
// und Trennlinien regelt weiter Thunderbird. Pfeiltasten folgen der Reihenfolge
// im Dokument und damit der sichtbaren.
const ADDON_MENU_ORDER = ["install-update", "preferences", "expand", "hr", "report", "hr", "remove"];
const addonMenuDocs = new Set();
function orderAddonMenu(list) {
  const items = [...list.children];
  const hrs = items.filter(e => e.localName == "hr");
  const byAction = new Map(items.filter(e => e.localName == "panel-item").map(e => [e.getAttribute("action"), e]));
  if (!byAction.has("remove") || hrs.length < 2) {
    return false;
  }
  let h = 0;
  const order = ADDON_MENU_ORDER.map(a => a == "hr" ? hrs[h++] : byAction.get(a)).filter(Boolean);
  // Unbekanntes (künftige Einträge) bleibt vor der letzten Gruppe
  const rest = items.filter(e => !order.includes(e));
  order.splice(order.length - 2, 0, ...rest);
  list.append(...order);
  return true;
}
function hookAddonMenuOrder(win) {
  win.customElements?.whenDefined("addon-options").then(C => {
    if (C.__mcOrder || win.closed) {
      return;
    }
    C.fragment; // legt die Vorlage an (_template)
    const tpl = C._template?.content.querySelector("panel-list");
    if (!tpl || !orderAddonMenu(tpl)) {
      return;
    }
    C.__mcOrder = true;
    addonMenuDocs.add(Cu.getWeakReference(win));
    // schon gebaute Karten: Trennlinien neu berechnen lassen
    for (const el of win.document.querySelectorAll("addon-options")) {
      const list = el.querySelector(":scope > panel-list");
      if (list && orderAddonMenu(list)) {
        list.querySelectorAll(":scope > hr").forEach(hr => (hr.hidden = false));
        el.updateSeparatorsVisibility?.();
      }
    }
  }).catch(e => log("addon menu order error", String(e).slice(0, 120)));
}
function restoreAddonMenuOrder() {
  // neue Karten wieder aus Thunderbirds eigener Vorlage
  for (const ref of addonMenuDocs) {
    try {
      const C = ref.get()?.customElements?.get("addon-options");
      if (C?.__mcOrder) {
        delete C._template;
        delete C.__mcOrder;
      }
    } catch {} // gewollt: Fenster schon zu
  }
  addonMenuDocs.clear();
}

// Add-ons-Verwaltung: für jede Art eine Liste ohne „Enabled“/„Disabled“ (Maintainer 19.12.2026: „wozu haben wir die
// addons noch in die kategorien enabled/disabled unterteilt wenn man das sowieso am schiebeschalter sieht?“). Aus
// Thunderbirds zwei Abschnitten wird einer mit beiden Filtern: alphabetisch, ohne Überschrift, und eine Karte bleibt
// beim Aus- und Einschalten an ihrer Stelle (reines CSS könnte nur optisch umsortieren). Baut Thunderbird die Seite
// anders auf (keine zwei Abschnitte), bleibt sie wie sie ist
const addonListDocs = new Set();
// Themes als Kacheln (Designvorgaben E39, Festlegungen des designers 23.12.2026): ein Klick auf die Kachel (oder
// Eingabe- bzw. Leertaste) schaltet das Theme ein, Details und Entfernen liegen unter „…“ und auf der rechten Maustaste
function themeTile(card) {
  const addon = card.addon;
  if (addon?.type != "theme") {
    return;
  }
  let preview = card.card?.querySelector("theme-preview");
  // ESR 153 hat noch keinen Baustein theme-preview, nur das img in der Karte: denselben Rahmen darum legen
  const image = !preview && card.card?.querySelector(":scope > .card-heading-image");
  if (image) {
    preview = image.ownerDocument.createElement("theme-preview");
    preview.setAttribute("mc-own", "");
    image.before(preview);
    preview.append(image);
  }
  if (!preview) {
    return;
  }
  preview.setAttribute("role", "button");
  preview.setAttribute("tabindex", "0");
  preview.setAttribute("aria-label", addon.name);
  preview.setAttribute("aria-pressed", String(!!addon.isActive));
  // ein Tab-Halt je Kachel: der Name ist kein eigener mehr
  card.card.querySelector(".addon-name-link")?.setAttribute("tabindex", "-1");
  // Theme ohne Vorschaubild: kleines neutrales Fenster in seinen Farben (das CSS blendet es neben einem Bild aus)
  if (!preview.querySelector(".mc-theme-blank")) {
    const blank = preview.ownerDocument.createElement("span");
    blank.className = "mc-theme-blank";
    preview.prepend(blank);
    try {
      themeColors(preview.ownerDocument.defaultView, addon, blank);
    } catch (e) {
      log("theme colors error", String(e).slice(0, 120));
    }
  }
}
function themeColors(win, addon, blank) {
  // eigener Kanal: die Richtlinie von about:addons sperrt der Seite das Laden aus resource: und file:
  const channel = NetUtil.newChannel({ uri: addon.getResourceURI("manifest.json"), loadUsingSystemPrincipal: true });
  const stream = channel.open();
  const manifest = JSON.parse(NetUtil.readInputStreamToString(stream, stream.available(), { charset: "UTF-8" }));
  stream.close();
  const dark = win.matchMedia("(prefers-color-scheme: dark)").matches;
  const colors = (dark && manifest.dark_theme?.colors) || manifest.theme?.colors || {};
  for (const [name, value] of [["--mc-frame", colors.frame], ["--mc-toolbar", colors.toolbar]]) {
    const color = Array.isArray(value) ? `rgb(${value.slice(0, 3).join(",")})` : value;
    // nur echte Farben: der Wert stammt aus dem fremden Theme
    if (typeof color == "string" && win.CSS.supports("color", color)) {
      blank.style.setProperty(name, color);
    }
  }
}
function themeTileCard(event) {
  return event.target.closest?.("addon-list[mc-tiles] addon-card");
}
function enableThemeTile(card) {
  // über Thunderbirds (ausgeblendeten) Knopf „Enable“; auf dem gewählten hieße er „Disable“
  if (!card.addon.isActive) {
    card.card.querySelector(".theme-enable-button:not([hidden])")?.click();
  }
}
const THEME_TILE_EVENTS = {
  click(event) {
    const card = themeTileCard(event);
    if (!card || event.target.closest(".more-options-button, .theme-enable-button, addon-options, moz-message-bar")) {
      return;
    }
    // sonst öffnete der Klick die Detailseite
    event.preventDefault();
    event.stopPropagation();
    enableThemeTile(card);
  },
  keydown(event) {
    const card = themeTileCard(event);
    if (card && event.target.localName == "theme-preview" && (event.key == "Enter" || event.key == " ")) {
      event.preventDefault();
      enableThemeTile(card);
    }
  },
  contextmenu(event) {
    const card = themeTileCard(event);
    const button = card?.card.querySelector(".more-options-button:not([hidden])");
    if (button) {
      event.preventDefault();
      card.panel.toggle(event, button);
    }
  },
  // (Thunderbird meldet so jede neu gezeichnete Karte, z. B. nach dem Ein- und Ausschalten)
  update(event) {
    if (event.target.matches?.("addon-list[mc-tiles] addon-card")) {
      themeTile(event.target);
    }
  },
};
function hookAddonList(win) {
  win.customElements?.whenDefined("addon-list").then(() => {
    const List = win.customElements.get("addon-list"), Card = win.customElements.get("addon-card");
    const P = List?.prototype, C = Card?.prototype;
    if (!P || !C || P.__mcOne || win.closed || typeof P.setSections != "function" || typeof C.updateMessage != "function") {
      return;
    }
    const orig = { setSections: P.setSections, createSectionHeading: P.createSectionHeading, renderSection: P.renderSection,
      insertCardInto: P.insertCardInto, updateMessage: C.updateMessage };
    P.__mcOne = orig;
    P.setSections = function (sections) {
      const [on, off] = sections;
      const one = sections.length == 2 && on.sectionClass == `${this.type}-enabled-section` &&
        off.sectionClass == `${this.type}-disabled-section`;
      this.toggleAttribute("mc-one", one);
      this.toggleAttribute("mc-tiles", one && this.type == "theme");
      this.toggleAttribute("mc-touch", Services.prefs.getIntPref("mail.uidensity", 1) == 2);
      return orig.setSections.call(this, one
        ? [{ ...on, sectionClass: undefined, filterFn: a => on.filterFn(a) || off.filterFn(a) }]
        : sections);
    };
    P.createSectionHeading = function (index) {
      return this.hasAttribute("mc-one") ? this.ownerDocument.createDocumentFragment() : orig.createSectionHeading.call(this, index);
    };
    // Themes: statt Thunderbirds Karte um die Karten (mit Überschrift, aufklappbar) ein schlichter Abschnitt fürs Raster
    P.renderSection = function (addons, index) {
      const node = orig.renderSection.call(this, addons, index);
      if (!this.hasAttribute("mc-tiles")) {
        return node;
      }
      const section = this.ownerDocument.createElement("section");
      section.setAttribute("section", index);
      const cards = [...node.querySelectorAll(":scope > addon-card")];
      section.append(...cards);
      cards.forEach(themeTile);
      return section;
    };
    P.insertCardInto = function (card, index) {
      orig.insertCardInto.call(this, card, index);
      if (this.hasAttribute("mc-tiles")) {
        themeTile(card);
      }
    };
    for (const [type, listener] of Object.entries(THEME_TILE_EVENTS)) {
      win.document.addEventListener(type, listener, true);
    }
    // Thunderbird liest am Abschnitt ab, ob die Karte ausgeschaltet ist (Hinweis bei eingeschränkt gesperrten
    // Add-ons) – für diese Abfrage trägt der eine Abschnitt kurz dessen Klasse
    C.updateMessage = function () {
      const section = !this.expanded && !this.addon.isActive && this.closest("addon-list[mc-one] [section]");
      const cls = section && `${this.addon.type}-disabled-section`;
      if (cls) {
        section.classList.add(cls);
      }
      try {
        return orig.updateMessage.call(this);
      } finally {
        if (cls) {
          section.classList.remove(cls);
        }
      }
    };
    addonListDocs.add(Cu.getWeakReference(win));
    // schon gebaute Liste neu aufbauen
    for (const list of win.document.querySelectorAll("addon-list")) {
      if (list.sections?.length == 2) {
        list.setSections(list.sections);
        list.render();
      }
    }
  }).catch(e => log("addon list error", String(e).slice(0, 120)));
}
function restoreAddonList() {
  for (const ref of addonListDocs) {
    try {
      const win = ref.get();
      const P = win?.customElements?.get("addon-list")?.prototype;
      if (P?.__mcOne) {
        const { setSections, createSectionHeading, renderSection, insertCardInto, updateMessage } = P.__mcOne;
        Object.assign(P, { setSections, createSectionHeading, renderSection, insertCardInto });
        for (const [type, listener] of Object.entries(THEME_TILE_EVENTS)) {
          win.document.removeEventListener(type, listener, true);
        }
        win.customElements.get("addon-card").prototype.updateMessage = updateMessage;
        delete P.__mcOne;
      }
    } catch {} // gewollt: Fenster schon zu
  }
  addonListDocs.clear();
}
