/* halo.spaces – Seiten der Einstellungen (Teil der Experiment-API mailCards).
 *
 * Lädt implementation.js an der alten Stelle (nach einstellungen.js: PREF_TOOLS braucht
 * beim Laden RULES_PANE) in dieselbe Umgebung (gemeinsamer
 * globaler Bereich der Experiment-API): eingebettete Seiten (embedPage,
 * loadOptionsPane), Kontoseite (hookAccountPage), Unterpunkte (SUBNAV, attachSubnav), Reihenfolge der Konten (accountReorder)
 * und die Werkzeuge der Einstellungsseiten (PREF_TOOLS, addPrefTools)
 * stehen danach dort direkt zur Verfügung. Zur Ladezeit nur Namen nutzen, die
 * vorher schon da sind; Namen aus implementation.js (tr, log …) erst zur Laufzeit.
 * Eintrag „implementation.js in kleinere Teile zerlegen“, Schritt 1.
 */

"use strict";

// Einstellungen → halo.spaces öffnen (Info-Fenster, Begrüßung): Thunderbird
// springt beim Öffnen sofort zur Kategorie, die gibt es erst kurz danach
async function openHaloSettings(w, pane = HALO_PANE) {
  // (das Versprechen von openPreferencesTab erfüllt sich nur bei einem neuen
  // Tab – ist schon einer offen, wechselt Thunderbird nur dorthin)
  w.openPreferencesTab?.("paneGeneral");
  const prefsWindow = () => {
    const tab = w.document.getElementById("tabmail")?.currentTabInfo;
    return tab?.mode?.name == "preferencesTab" ? tab.browser?.contentWindow : null;
  };
  let pw = null;
  for (let i = 0; i < 80 && !(pw = prefsWindow())?.document?.getElementById("mcCat-" + pane); i++) {
    await new Promise(r => setTimeout(r, 100));
  }
  pw?.gotoPref?.(pane);
}

// Thunderbird-Seite (Kontoeinstellungen, Add-ons) über der Inhaltsfläche des
// Einstellungs-Tabs: eigener Browser wie in ihrem eigenen Tab
function embedPage(host, src) {
  const cdoc = host.ownerDocument;
  host.classList.add("mc-embed-host");
  const browserEl = cdoc.createXULElement("browser");
  browserEl.className = "mc-embed-page";
  browserEl.setAttribute("type", "content");
  browserEl.setAttribute("disableglobalhistory", "true");
  browserEl.setAttribute("src", src);
  browserEl.hidden = true;
  if (src == "about:addons") {
    // Die eingebettete Seite nicht als offene Add-on-Verwaltung melden: Thunderbirds openAddonsMgr sucht sie per
    // „EM-ping“, lud die Ansicht dann unsichtbar hier und scheiterte beim Wechsel in ihren (nicht vorhandenen) Tab –
    // „Add-ons and Themes“ öffnete nichts, solange die Einstellungen mit Add-ons offen waren. So öffnet es einen
    // eigenen Tab. Die Seite meldet sich beim Start an (gViewController.initialize), deshalb gleich danach abmelden
    const quiet = () => {
      const vc = browserEl.contentWindow?.gViewController;
      if (!vc || vc.__mcQuiet) {
        return;
      }
      vc.__mcQuiet = true;
      const observe = vc.observe;
      vc.observe = function (subject, topic, data) {
        if (topic != "EM-ping") {
          return observe.call(this, subject, topic, data);
        }
        return undefined;
      };
    };
    browserEl.addEventListener("DOMContentLoaded", quiet, true);
    browserEl.addEventListener("load", quiet, true);
    // ohne frühere Wahl die Liste der Erweiterungen statt der Empfehlungen (lädt aus dem Netz)
    const onLoad = () => {
      const aw = browserEl.contentWindow;
      if (!aw?.promiseInitialized) {
        return; // erst das leere Startdokument
      }
      browserEl.removeEventListener("load", onLoad, true);
      aw.promiseInitialized.then(() => {
        // (Thunderbird merkt sich die Empfehlungen selbst als zuletzt gewählt)
        if (aw.gViewController?.currentViewId?.startsWith("addons://discover")) {
          aw.gViewController.loadView("addons://list/extension");
        }
        // „Plugins“ ohne Plugins führt bei Thunderbird auf die Empfehlungen –
        // dann wie die übrigen leeren Arten ausblenden (auch in den Unterpunkten)
        const { AddonManager } = ChromeUtils.importESModule("resource://gre/modules/AddonManager.sys.mjs");
        AddonManager.getAddonsByTypes(["plugin"]).then(list => {
          const btn = aw.document?.querySelector("categories-box moz-page-nav-button[view='plugin'], categories-box .category[viewid='addons://list/plugin']");
          if (btn) {
            btn.hidden = !list.length;
          }
        }).catch(e => log("plugins error", e));
      });
    };
    browserEl.addEventListener("load", onLoad, true);
  }
  // Merkmal fürs CSS: eingebettet (Links zurück zu den Einstellungen ausblenden)
  browserEl.addEventListener("DOMContentLoaded", () => {
    browserEl.contentDocument?.documentElement?.setAttribute("mc-embedded", "");
  }, true);
  host.append(browserEl);
  return browserEl;
}

// Kontoeinstellungen nur einmal: Thunderbird hält die Felder der gezeigten
// Konto-Seite im Formular und schreibt beim Verlassen der Seite und bei jeder
// Änderung alle zurück, die vom gespeicherten Wert abweichen. Eine zweite, ältere
// Seite (Thunderbirds eigener Tab neben der eingebetteten, ein zweites Fenster)
// überschrieb so neuere Werte mit alten, z. B. die Signatur.
// accountPageReload liest die gezeigte Seite neu aus den Einstellungen, ohne das
// alte Formular zu speichern (ohne laufendes Konto speichert Thunderbird nichts,
// ohne laufende Seite lädt es die gewählte neu); mit Konto (server) bzw.
// Unterseite wählt sie diese wie Thunderbirds MsgAccountManager
function accountPageReload(aw, server = null, page = null) {
  if (typeof aw?.onAccountTreeSelect != "function") {
    return false;
  }
  aw.accountArray = {};
  aw.currentAccount = aw.currentPageId = null;
  aw.pendingAccount = aw.pendingPageId = null;
  aw.__mcStale = false;
  if (server || page) {
    aw.selectServer?.(server, page);
  }
  // (hat die Wahl die Seite schon angestoßen, nicht ein zweites Mal)
  if (!aw.pendingPageId) {
    aw.onAccountTreeSelect();
  }
  return true;
}

// eingebettete Kontoeinstellungen eines Hauptfensters samt ihrem Einstellungs-Tab
function embeddedAccountPage(win) {
  const doc = win?.document;
  const browserEl = [...(doc?.querySelectorAll("browser.mc-embed-page") || [])]
    .find(b => String(b.currentURI?.spec || "").startsWith("about:accountsettings"));
  const aw = browserEl?.contentWindow;
  if (typeof aw?.onAccountTreeSelect != "function") {
    return null;
  }
  const tab = doc.getElementById("tabmail")?.tabInfo
    .find(t => t.mode?.name == "preferencesTab" && t.browser?.parentNode == browserEl.parentNode);
  return tab ? { browserEl, aw, tab } : null;
}

// Thunderbirds Wege zu den Kontoeinstellungen (Rechtsklick auf ein Konto ›
// Einstellungen, Menüs, Verweise aus Konto-Assistent und Schlüsselverwaltung)
// suchen eine offene Seite nur unter den Tabs und öffneten neben der
// eingebetteten eine zweite: Ist eine eingebettet, führen sie dorthin (Konto und
// Unterseite wie verlangt), sonst bleibt es bei Thunderbirds Weg
function accountManagerVia(orig) {
  const via = function (selectPage = null, server = null) {
    const win = Services.wm.getMostRecentWindow("mail:3pane");
    const found = embeddedAccountPage(win);
    if (!found) {
      return orig.apply(this, arguments);
    }
    const tabmail = win.document.getElementById("tabmail");
    win.focus();
    // (Thunderbird nimmt ohne Konto das des gewählten Ordners)
    accountPageReload(found.aw, server || tabmail.currentAbout3Pane?.gFolder?.server || null, selectPage);
    tabmail.switchToTab(found.tab);
    const pw = found.tab.browser?.contentWindow;
    if (pw?.document?.getElementById("categories")?.selectedItem?.value != "paneMcAccounts") {
      pw?.gotoPref?.("paneMcAccounts");
    }
    return Promise.resolve();
  };
  via.__mcOrig = orig;
  return via;
}

// Eingebettete Kontoeinstellungen frisch halten: Ändert jemand anderes Werte der
// Konten (zweite Seite, Ordnerliste, anderes Fenster), gilt die Seite als
// veraltet; sobald sie wieder gezeigt wird (Kategorie, Tab, Fenster), liest sie
// den Stand neu, bevor sie etwas speichert. Eigenes Speichern zählt nicht
const ACCOUNT_PREF_BRANCHES = ["mail.account.", "mail.identity.", "mail.server.", "mail.smtpserver."];
function accountPageFreshen(browserEl) {
  const aw = browserEl?.contentWindow;
  if (!browserEl || browserEl.hidden || !aw?.__mcStale || aw.__mcSaving) {
    return false;
  }
  return accountPageReload(aw);
}
function watchAccountPage(browserEl, topWin, isShown) {
  const guard = () => {
    const aw = browserEl.contentWindow;
    const orig = aw?.onAccept;
    if (typeof orig != "function" || orig.__mcOrig) {
      return;
    }
    aw.onAccept = function (...args) {
      aw.__mcSaving = true;
      try {
        return orig.apply(this, args);
      } finally {
        aw.__mcSaving = false;
      }
    };
    aw.onAccept.__mcOrig = orig;
  };
  browserEl.addEventListener("load", guard, true);
  const observer = {
    observe() {
      const aw = browserEl.contentWindow;
      if (aw && !aw.__mcSaving) {
        aw.__mcStale = true;
      }
    },
  };
  for (const branch of ACCOUNT_PREF_BRANCHES) {
    Services.prefs.addObserver(branch, observer);
  }
  const again = () => {
    if (isShown()) {
      accountPageFreshen(browserEl);
    }
  };
  const tabs = topWin?.document.getElementById("tabmail")?.tabContainer;
  tabs?.addEventListener("TabSelect", again);
  topWin?.addEventListener("activate", again);
  // Thunderbirds eigene Konten-Seite in diesem Fenster wäre die zweite: schließen
  // (sie hat jede Änderung schon gespeichert)
  const tabmail = topWin?.document.getElementById("tabmail");
  for (const t of [...(tabmail?.tabInfo || [])]) {
    if (t.mode?.name == "contentTab" && String(t.browser?.currentURI?.spec || "").startsWith("about:accountsettings")) {
      tabmail.closeTab(t);
    }
  }
  if (topWin && typeof topWin.MsgAccountManager == "function" && !topWin.MsgAccountManager.__mcOrig) {
    topWin.MsgAccountManager = accountManagerVia(topWin.MsgAccountManager);
  }
  return () => {
    browserEl.removeEventListener("load", guard, true);
    for (const branch of ACCOUNT_PREF_BRANCHES) {
      Services.prefs.removeObserver(branch, observer);
    }
    tabs?.removeEventListener("TabSelect", again);
    topWin?.removeEventListener("activate", again);
    if (topWin?.MsgAccountManager?.__mcOrig) {
      topWin.MsgAccountManager = topWin.MsgAccountManager.__mcOrig;
    }
  };
}

// Zeile eines Kontos im Kontenbaum der Seite (key "smtp": Postausgang), mit page
// die seiner Unterseite; gesucht über _account, kaputte Konten haben keine id
function accountTreeRow(aw, key, page = null) {
  const tree = aw?.document?.getElementById("accounttree");
  const li = [...(tree?.children || [])].find(l => (l._account?.key || l.id) == key) || null;
  return li && page
    ? [...li.querySelectorAll(":scope > ul > li")].find(k => k.getAttribute("PageTag") == page) || null
    : li;
}
// Seite eines Kontos öffnen, wie ein Klick im Kontenbaum: Thunderbird prüft und
// speichert dabei die alte Seite (und bleibt bei ungültigen Angaben auf ihr)
function openAccountPage(aw, key, page = null) {
  const row = accountTreeRow(aw, key, page);
  if (!row) {
    return false;
  }
  const tree = aw.document.getElementById("accounttree");
  const top = accountTreeRow(aw, key);
  if (row != top && top.classList.contains("collapsed")) {
    tree.expandRow(top); // zugeklappt stehen die Unterseiten nicht in rows
  }
  const i = tree.rows.indexOf(row);
  if (i < 0) {
    return false;
  }
  tree.selectedIndex = i;
  return true;
}

// Kopf der Kontoseite: Art des Zeichens und zweite Zeile (Adresse, bei Konten ohne
// Mail die Art des Kontos; „Lokale Ordner“ ohne zweite Zeile)
function accountSummary({ type = "", email = "", user = "", protocol = "" } = {}) {
  switch (type) {
    case "none":
      return { kind: "local", line: "" };
    case "rss":
      return { kind: "feed", line: tr("Feeds") };
    case "nntp":
      return { kind: "news", line: tr("Newsgroups") };
    case "im":
      return { kind: "chat", line: protocol || tr("Chat") };
  }
  return { kind: "mail", line: email || user };
}

// Hauptseiten eines Kontos in den Einstellungen (eingebettet, siehe embedPage): Kopf mit
// Zeichen, Name und Adresse statt „Account Settings - …“, der Kontoname als erste
// Zeile der Karte „Default Identity“, die Unterseiten als Zeilen mit „›“, unten rechts
// „Set as Default“ und „Remove Account…“. Thunderbirds Felder und Knöpfe werden
// verschoben, nicht nachgebaut: Es findet, sperrt und speichert sie über ihre id.
// In Thunderbirds eigenem Tab (mit Kontenliste daneben) bleibt die Seite, wie sie ist
const ACCOUNT_MAIN_PAGE = /\/am-(main|serverwithnoidentities|newsblog|im)\.xhtml$/;
function hookAccountPage(win) {
  const doc = win.document;
  const aw = win.parent;
  const box = doc.getElementById("containerBox");
  const tree = aw?.document?.getElementById("accounttree");
  if (win.frameElement?.id != "contentFrame" || !aw.document.documentElement.hasAttribute("mc-embedded") ||
      !box || !tree || doc.getElementById("mcAccountHead")) {
    return;
  }
  const el = (name, className, ...kids) => {
    const e = doc.createElementNS("http://www.w3.org/1999/xhtml", name);
    e.className = className;
    e.append(...kids);
    return e;
  };
  const mark = el("span", "mc-account-mark");
  const title = el("div", "mc-account-title");
  title.setAttribute("role", "heading");
  title.setAttribute("aria-level", "1");
  const line = el("div", "mc-account-line");
  const head = el("div", "mc-account-head", mark, el("div", "mc-account-names", title, line));
  head.id = "mcAccountHead";
  box.prepend(head);

  // Kontoname samt Farbe als erste Zeile der Karte „Default Identity“
  const firstRow = doc.querySelector(".identity-table tr");
  const nameBox = doc.getElementById("server.prettyName")?.closest(".input-container");
  const nameLabel = doc.getElementById("server.prettyName.label");
  if (firstRow && nameBox && nameLabel) {
    nameBox.classList.add("mc-account-field");
    firstRow.before(el("tr", "", el("th", "", nameLabel), el("td", "", nameBox)));
  }

  const pages = el("div", "mc-account-pages");
  pages.id = "mcAccountPages";
  box.append(pages);
  const buttons = ["defaultAccount", "deleteAccount"].map(id => doc.getElementById(id)).filter(Boolean);
  if (buttons.length) {
    const foot = el("div", "mc-account-foot", ...buttons);
    foot.id = "mcAccountFoot";
    box.append(foot);
  }
  const remove = doc.getElementById("deleteAccount");
  if (remove) {
    const text = () => remove.setAttribute("label", tr("Remove Account…"));
    remove.removeAttribute("data-l10n-id");
    text();
    // (eine schon begonnene Übersetzung der Seite schriebe „Delete“ noch darüber)
    doc.l10n?.ready?.then(text, () => {});
  }
  doc.documentElement.setAttribute("mc-account-page", "");

  let shown = "";
  const render = () => {
    const account = aw.pendingAccount || aw.currentAccount;
    const server = account?.incomingServer;
    if (!server) {
      return;
    }
    const info = accountSummary({
      type: server.type, email: account.defaultIdentity?.email, user: server.username,
      protocol: server.type == "im" ? server.wrappedJSObject?.imAccount?.protocol?.name : "",
    });
    mark.dataset.kind = info.kind;
    title.textContent = title.title = server.prettyName;
    line.textContent = line.title = info.line;
    line.hidden = !info.line;
    // nur, was Thunderbird für dieses Konto anbietet; Unverändertes bleibt stehen (Fokus)
    const kids = [...(accountTreeRow(aw, account.key)?.querySelectorAll(":scope > ul > li") || [])]
      .map(k => [k.getAttribute("PageTag"), k.querySelector(".name")?.textContent.trim() || k.title]);
    const now = JSON.stringify([account.key, kids]);
    if (now == shown) {
      return;
    }
    shown = now;
    pages.hidden = !kids.length;
    pages.replaceChildren(...kids.map(([page, label]) => {
      const row = el("div", "mc-account-row", el("span", "mc-account-row-name", label));
      row.dataset.page = page;
      row.setAttribute("role", "button");
      row.tabIndex = 0;
      const go = () => openAccountPage(aw, account.key, page);
      row.addEventListener("click", go);
      row.addEventListener("keydown", ev => {
        if (keyActivates(ev)) {
          ev.preventDefault();
          go();
        }
      });
      return row;
    }));
  };
  const update = () => {
    // (lädt gerade eine andere Seite, gehört das neue Konto nicht mehr in diese)
    if (aw.pendingPageId) {
      return;
    }
    try {
      render();
    } catch (e) {
      log("account page error", e);
    }
  };
  try {
    render();
  } catch (e) {
    log("account page error", e);
  }
  // Von Konto zu Konto lädt Thunderbird dieselbe Seite nicht neu, es füllt nur die
  // Felder; Namen und Unterseiten ändern sich auch beim Umbenennen und Neuaufbau des Baums
  win.addEventListener("load", update, { once: true });
  tree.addEventListener("select", update);
  const mo = new win.MutationObserver(update);
  mo.observe(tree, { subtree: true, childList: true });
  // geänderte Adresse (Thunderbird speichert vorher, am Feld selbst)
  doc.addEventListener("change", update);
  win.addEventListener("unload", () => {
    tree.removeEventListener("select", update);
    mo.disconnect();
  }, { once: true });
}

// Unterpunkte der eingebetteten Seite (Konten mit ihren Seiten bzw.
// Extensions, Themes …) eingerückt unter ihrer Kategorie in der Seitenleiste
// der Einstellungen – wie die übrigen Kategorien ohne zweite Leiste dazwischen.
// Die Leiste der Seite selbst bleibt im Dokument (blendet nur das CSS aus),
// gewählt wird weiter über sie.
const ADDON_VIEWS = { discover: "addons://discover/", "available-updates": "addons://updates/available", "recent-updates": "addons://updates/recent" };
const SUBNAV = {
  "about:addons": d => {
    const box = d.querySelector("categories-box");
    if (!box) {
      return null;
    }
    const aw = d.defaultView;
    // Thunderbird 140+: moz-page-nav-button[view], 128: button.category[viewid]
    const entries = [...box.querySelectorAll("moz-page-nav-button[view], .category[viewid]")].filter(b => !b.hidden).map(b => {
      const view = b.getAttribute("viewid") || ADDON_VIEWS[b.getAttribute("view")] || `addons://list/${b.getAttribute("view")}`;
      return {
        label: (b.querySelector(".category-name, span[data-l10n-id]") || b).textContent.trim(),
        current: !!(b.selected || b.hasAttribute("selected")),
        level: 1,
        go: () => aw.gViewController?.loadView(view),
      };
    });
    return { watch: box, entries };
  },
  "about:accountsettings": d => {
    const tree = d.getElementById("accounttree");
    if (!tree?.children.length) {
      return null;
    }
    const sel = tree.selectedRow || tree.querySelector("li.selected");
    const pick = li => {
      const top = li.parentNode.closest("li");
      if (top?.classList.contains("collapsed")) {
        tree.expandRow(top);
      }
      const i = tree.rows.indexOf(li);
      if (i >= 0) {
        tree.selectedIndex = i;
      }
    };
    const name = li => li.querySelector(":scope > .container .name")?.textContent.trim() || li.title || "";
    const entries = [];
    // Konten in Thunderbirds aktueller Reihenfolge (auch nach Ziehen in der
    // Ordnerliste, Thunderbirds Kontenbaum sortiert dann nicht neu), der
    // Postausgangs-Server bleibt am Ende
    const order = MailServices.accounts.accounts.map(a => a.key);
    const lis = [...tree.querySelectorAll(":scope > li")];
    const rank = li => order.includes(li.id) ? order.indexOf(li.id) : order.length + lis.indexOf(li);
    lis.sort((a, b) => rank(a) - rank(b));
    for (const li of lis) {
      entries.push({ label: name(li), current: li == sel, level: 1, go: () => pick(li), account: order.includes(li.id) ? li.id : null });
      // Seiten eines Kontos nur beim gewählten Konto (wie aufgeklappt)
      if (sel && li.contains(sel)) {
        for (const kid of li.querySelectorAll(":scope > ul > li")) {
          entries.push({ label: name(kid), current: kid == sel, level: 2, go: () => pick(kid) });
        }
      }
    }
    // „Konto hinzufügen“ (128: „Kontenaktionen“) öffnet Thunderbirds Menü an diesem Eintrag
    const btn = d.getElementById("accountTreeCreateAccount") || d.getElementById("accountActionsButton");
    const popup = d.getElementById("accountAddPopup") || d.getElementById("accountActionsDropdown");
    const label = (btn?.textContent || btn?.getAttribute("label") || "").trim();
    if (popup && label) {
      entries.push({ label: label + "…", level: 1, action: true, go: el => {
        const cw = el.ownerDocument.defaultView, r = el.getBoundingClientRect();
        // Menüs gehen in Inhalts-Browsern nur mit Fokus auf
        d.defaultView.browsingContext.embedderElement?.focus();
        popup.openPopupAtScreen(Math.round(cw.mozInnerScreenX + r.left), Math.round(cw.mozInnerScreenY + r.bottom), false);
      } });
    }
    return { watch: tree, entries };
  },
};
// Konten per Ziehen umsortieren (Einstellungen-Seitenleiste und Ordnerliste),
// wie Apple Mail die Konten in der Seitenleiste: rowOf(Ziel, Start) liefert die
// Zeile eines Kontos, keyOf(Zeile) dessen Schlüssel (nur ziehbare Konten),
// targetKeyOf auch für Zeilen, die nur Ziel sein dürfen („Lokale Ordner“).
// Beim Ablegen gilt Thunderbirds Kontoreihenfolge (mail.accountmanager.accounts)
const ACCOUNTS_ORDERED_PREF = "extensions.mailcards.accountsOrdered";
function accountReorder(container, rowOf, keyOf, targetKeyOf = keyOf) {
  let dragging = null, marked = null;
  const unmark = () => {
    marked?.removeAttribute("mc-drop");
    marked = null;
  };
  const onStart = ev => {
    const row = rowOf(ev.target, true);
    const key = row && keyOf(row);
    if (!key) {
      return;
    }
    // Thunderbirds eigene Behandlung (Ordner ziehen, Server ablehnen) überspringen
    ev.stopPropagation();
    dragging = key;
    ev.dataTransfer?.setData("text/x-mc-account", key);
    if (ev.dataTransfer) {
      ev.dataTransfer.effectAllowed = "move";
    }
  };
  const target = ev => {
    const row = rowOf(ev.target);
    const key = row && targetKeyOf(row);
    if (!key) {
      return null;
    }
    const r = row.getBoundingClientRect();
    return { row, key, after: ev.clientY > r.top + r.height / 2 };
  };
  const onOver = ev => {
    if (!dragging) {
      return;
    }
    ev.stopPropagation();
    ev.preventDefault();
    if (ev.dataTransfer) {
      ev.dataTransfer.dropEffect = "move";
    }
    const t = target(ev);
    if (t?.row != marked) {
      unmark();
    }
    if (t && t.key != dragging) {
      marked = t.row;
      marked.setAttribute("mc-drop", t.after ? "after" : "before");
    }
  };
  const onDrop = ev => {
    if (!dragging) {
      return;
    }
    ev.stopPropagation();
    ev.preventDefault();
    const t = target(ev);
    const key = dragging;
    dragging = null;
    unmark();
    if (!t || t.key == key) {
      return;
    }
    try {
      const keys = MailServices.accounts.accounts.map(a => a.key).filter(k => k != key);
      // beim ersten Mal stehen „Lokale Ordner“ wie angezeigt vorn
      let local = null;
      try {
        local = MailServices.accounts.findAccountForServer(MailServices.accounts.localFoldersServer)?.key;
      } catch {} // gewollt: ohne „Lokale Ordner“
      // (in Thunderbird verborgen fehlen sie in accounts; reorderAccounts bekommt dann wie aus Thunderbirds Kontoeinstellungen
      // nur die sichtbaren Konten)
      if (keys.includes(local) && !Services.prefs.getBoolPref(ACCOUNTS_ORDERED_PREF, false)) {
        keys.splice(keys.indexOf(local), 1);
        keys.unshift(local);
      }
      const i = keys.indexOf(t.key);
      if (i < 0) {
        return;
      }
      keys.splice(t.after ? i + 1 : i, 0, key);
      // ab jetzt gilt die eigene Reihenfolge auch für „Lokale Ordner“
      Services.prefs.setBoolPref(ACCOUNTS_ORDERED_PREF, true);
      MailServices.accounts.reorderAccounts(keys);
    } catch (e) {
      log("account reorder error", e);
    }
  };
  const onEnd = ev => {
    if (dragging) {
      ev.stopPropagation();
    }
    dragging = null;
    unmark();
  };
  const onLeave = ev => {
    if (dragging && !container.contains(ev.relatedTarget)) {
      unmark();
    }
  };
  const handlers = { dragstart: onStart, dragover: onOver, drop: onDrop, dragend: onEnd, dragleave: onLeave };
  for (const [type, fn] of Object.entries(handlers)) {
    container.addEventListener(type, fn, true);
  }
  return () => {
    for (const [type, fn] of Object.entries(handlers)) {
      container.removeEventListener(type, fn, true);
    }
    unmark();
  };
}
function attachSubnav(list, browserEl, src) {
  const read = SUBNAV[src];
  const cdoc = list.ownerDocument;
  let observed = null, timer = 0;
  const mo = new cdoc.defaultView.MutationObserver(() => schedule());
  const render = () => {
    timer = 0;
    const d = browserEl.contentDocument;
    const nav = d && read(d);
    if (nav && nav.watch != observed) {
      mo.disconnect();
      // Inhalt, Übersetzung, Auswahl (Klasse/hidden) und neu aufgebaute Konten
      mo.observe(nav.watch, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ["class", "hidden", "selected"] });
      observed = nav.watch;
    }
    const rows = (nav?.entries || []).filter(e => e.label).map(e => {
      const row = cdoc.createElementNS("http://www.w3.org/1999/xhtml", "div");
      row.className = "mc-subcat" + (e.action ? " mc-subcat-action" : "");
      row.setAttribute("level", e.level);
      row.setAttribute("role", "button");
      row.tabIndex = 0;
      row.toggleAttribute("current", !!e.current);
      row.title = e.label;
      row.textContent = e.label;
      if (e.account) {
        row.dataset.account = e.account;
        row.draggable = true;
      }
      row.addEventListener("click", () => e.go(row));
      row.addEventListener("keydown", ev => {
        if (ev.key == "Enter" || ev.key == " ") {
          ev.preventDefault();
          e.go(row);
        }
      });
      return row;
    });
    list.replaceChildren(...rows);
    list.previousElementSibling?.classList.toggle("mc-has-current", rows.some(r => r.hasAttribute("current")));
  };
  const schedule = () => {
    timer ||= cdoc.defaultView?.setTimeout(render, 30) || 0;
  };
  // Thunderbird 140+ setzt die Auswahl der Add-ons nur als Eigenschaft
  const onView = () => schedule();
  browserEl.addEventListener("load", schedule, true);
  browserEl.addEventListener("view-selected", onView, true);
  browserEl.addEventListener("select", onView, true);
  // Konten per Ziehen umsortieren; neue Reihenfolge (auch aus der Ordnerliste) neu zeichnen
  const prefObs = { observe: () => schedule() };
  Services.prefs.addObserver("mail.accountmanager.accounts", prefObs);
  // angemeldete Unterlisten am Hauptfenster (für den automatischen Test)
  const mainWin = browserEl.ownerDocument.defaultView;
  mainWin.__mcSubnavLive = (mainWin.__mcSubnavLive || 0) + 1;
  // Seiten des gewählten Kontos (Stufe 2) zählen als Ziel zu ihrem Konto
  const accountRow = el => {
    let row = el?.closest?.(".mc-subcat");
    while (row?.getAttribute("level") == "2") {
      row = row.previousElementSibling;
    }
    return row;
  };
  const undrag = accountReorder(list, accountRow, row => row.dataset.account || null);
  schedule();
  let done = false;
  const detach = () => {
    if (done) {
      return;
    }
    done = true;
    if (!Cu.isDeadWrapper(mainWin)) {
      mainWin.__mcSubnavLive--;
    }
    undrag();
    Services.prefs.removeObserver("mail.accountmanager.accounts", prefObs);
    mo.disconnect();
    browserEl.removeEventListener("load", schedule, true);
    browserEl.removeEventListener("view-selected", onView, true);
    browserEl.removeEventListener("select", onView, true);
  };
  // Einstellungs-Tab geschlossen: sofort abmelden – die Restorer des Tabs werden
  // dann nur verworfen, nicht ausgeführt (addWinRestorer); sonst hielte der
  // Beobachter am Einstellungsdienst die geschlossene Seite samt eingebetteter
  // Kontoeinstellungen bzw. Add-ons im Speicher, bei jedem Öffnen eine mehr
  const win = cdoc.defaultView;
  win?.addEventListener("unload", detach, { once: true });
  return () => {
    if (!Cu.isDeadWrapper(win)) {
      win?.removeEventListener("unload", detach);
    }
    detach();
  };
}

// halo.spaces-Einstellungen (options_ui): Erweiterungsseiten laufen in einem
// eigenen Prozess – eingebettet wie in Thunderbirds Add-ons-Verwaltung
// (toolkit inline-options-browser.mjs)
// Einstellungen → Allgemein: Link zu den offiziellen Tastaturkürzeln von
// Thunderbird (Mozilla-Hilfe in der Sprache von Thunderbird), eigene Karte
// unter „Scrolling“; öffnet im Standardbrowser
function shortcutsURL() {
  const loc = Services.locale.appLocaleAsBCP47;
  const lang = loc == "en" || loc.startsWith("en-") ? "en-US" : loc;
  return `https://support.mozilla.org/${lang}/kb/keyboard-shortcuts-thunderbird`;
}
function hookShortcutsLink(cw, restorers = null) {
  const doc = cw.document;
  if (doc.getElementById("mcShortcuts")) {
    return;
  }
  const next = doc.getElementById("languageAndFontsCategory");
  if (!next || next.parentNode?.id != "paneDeck") {
    return;
  }
  const X = "http://www.w3.org/1999/xhtml";
  const card = doc.createElementNS(X, "div");
  card.id = "mcShortcuts";
  card.setAttribute("data-category", "paneGeneral");
  // wie Thunderbirds Karten: nur sichtbar, wenn „Allgemein“ gewählt ist
  card.hidden = next.hidden;
  const set = doc.createElementNS(X, "fieldset");
  const legend = doc.createElementNS(X, "legend");
  legend.textContent = tr("Keyboard Shortcuts");
  const line = doc.createElementNS(X, "div");
  line.className = "mc-shortcuts-line";
  const link = doc.createElementNS(X, "a");
  link.className = "text-link";
  link.href = shortcutsURL();
  link.textContent = tr("Show all keyboard shortcuts of Thunderbird");
  // loadURI braucht seit Thunderbird 140 einen Principal und tat ohne ihn nichts
  // (GitHub #56); wie „Danke sagen“ über Thunderbirds openLinkExternally
  link.addEventListener("click", event => {
    event.preventDefault();
    const main = Services.wm.getMostRecentWindow("mail:3pane");
    if (typeof main?.openLinkExternally == "function") {
      main.openLinkExternally(link.href);
    } else {
      Cc["@mozilla.org/uriloader/external-protocol-service;1"].getService(Ci.nsIExternalProtocolService)
        .loadURI(Services.io.newURI(link.href), Services.scriptSecurityManager.getSystemPrincipal());
    }
  });
  line.append(link);
  set.append(legend, line);
  card.append(set);
  next.before(card);
  restorers?.push(() => card.remove());
}

// Befehle, die aus der Menüleiste gefallen sind, bekommen einen Platz in
// Thunderbirds Einstellungen (Knöpfe bzw. Schalter, die Thunderbirds
// Menüeintrag auslösen; Texte von Thunderbird, die Suche findet sie)
// Gibt zurück, wie viele markierte Mails geladen werden und wie viele schon
// offline lagen (für die Rückmeldung am Knopf: ist der Ordner wie in Thunderbird
// üblich ohnehin offline synchronisiert, gibt es nichts zu laden – ohne
// Rückmeldung sah das aus, als täte der Knopf nichts)
function downloadStarredForOffline(w) {
  const result = { queued: 0, already: 0, folder: "" };
  const folder = w.gFolder;
  if (!folder || folder.isServer) {
    return result;
  }
  result.folder = folderPlainName(folder);
  let folders = [folder];
  if (folder.flags & Ci.nsMsgFolderFlags.Virtual) {
    try {
      const { VirtualFolderHelper } = ChromeUtils.importESModule("resource:///modules/VirtualFolderWrapper.sys.mjs");
      folders = VirtualFolderHelper.wrapVirtualFolder(folder).searchFolders;
    } catch (e) {
      log("download starred scope", e);
    }
  }
  for (const f of folders) {
    try {
      const starred = [...f.messages].filter(h => h.isFlagged);
      const hdrs = starred.filter(h => !(h.flags & Ci.nsMsgMessageFlags.Offline));
      result.already += starred.length - hdrs.length;
      if (hdrs.length) {
        f.downloadMessagesForOffline(hdrs, userAction(null));
        result.queued += hdrs.length;
      }
    } catch (e) {
      log("download starred", e);
    }
  }
  return result;
}

const PREF_TOOLS = [
  // [Karte, Bereich, vor/nach Thunderbird-Abschnitt, Überschrift, Einträge]
  ["mcPrefFiles", "paneGeneral", "languageAndFontsCategory", "Files and Display", [
    { button: "menu_openSavedFilesWnd" },
    // Zustand aus der Einstellung und Umschalten über sie: Thunderbird setzt
    // „checked“ dieser Einträge erst beim Öffnen ihres Menüs
    { toggle: "menu_fullZoomToggle", pref: "browser.zoom.full", def: true, invert: true },
    { toggle: "viewAttachmentsInlineMenuitem", pref: "mail.inline_attachments", def: true },
    // Dichte über ihre Einstellung: Thunderbirds Menüeinträge kennen ihren Wert
    // (mode, checked) erst, wenn das Menü Ansicht → Dichte einmal offen war –
    // über sie stellte jede Wahl „Compact“ ein und die Auswahl sprang zurück
    { choice: "menu_uiDensity", items: ["uiDensityCompact", "uiDensityNormal", "uiDensityTouch"], pref: "mail.uidensity", values: [0, 1, 2] },
  ]],
  ["mcPrefPrivacy", "panePrivacy", null, "History", [{ button: "sanitizeHistory" }]],
  // Filter heißen wie in Apple Mail Regeln: alle Regeln ansehen und anlegen
  ["mcPrefRules", "paneGeneral", null, "Rules", [{ button: "filtersCmd", pane: RULES_PANE }]],
  // „Get Starred Messages“ gilt in Thunderbird für den in der Mail gewählten
  // Ordner; der Befehl kennt nur die Mailansicht (pane3) – über Thunderbirds
  // Menüeintrag lief er im Einstellungen-Tab ins Leere (Knopf ohne Wirkung).
  // Auch der Befehl selbst warf, solange die Mailansicht keine Liste aufgebaut hat
  // (gDBView leer, z. B. Sammelordner): darum lädt downloadStarredForOffline die
  // markierten Mails des Ordners (bzw. der Ordner hinter einem virtuellen) selbst
  ["mcPrefOffline", "paneGeneral", null, "Offline", [
    { button: "menu_synchronizeOffline" },
    { button: "menu_downloadFlagged", pane3: "cmd_downloadFlagged" },
  ]],
  ["mcPrefCalendarView", "paneCalendar", null, "Calendar View", [
    // Arbeitstage und Drehen: Thunderbirds Befehle gelten nur bei offenem
    // Kalender (sonst ohne Wirkung) – darum direkt dessen Umschalter (call)
    { toggle: "calWorkdaysOnlyMenuitem", call: "toggleWorkdaysOnly" },
    { toggle: "calTasksInViewMenuitem" },
    { toggle: "calShowCompletedInViewMenuItem" },
    { toggle: "calViewRotated", call: "toggleOrientation" },
  ]],
];

// Einstellungen › Kalender: Thunderbirds Abschnitt „Multiweek View“ heißt
// „Month“ wie die Ansicht (hookMonthIsMultiweek); „vergangene Wochen“
// entfällt, der Monat beginnt immer mit der Woche des Ersten (Board
// 17.11.2026, Variante A)
function monthPrefs(doc, restorers) {
  const box = doc.getElementById("viewsMultiweekGroupbox");
  const legend = box?.querySelector(":scope > legend");
  const prev = doc.getElementById("previousWeeksBox");
  if (!legend || box.__mcMonth) {
    return;
  }
  box.__mcMonth = true;
  const l10n = legend.getAttribute("data-l10n-id");
  legend.removeAttribute("data-l10n-id");
  legend.textContent = tr("Month");
  const prevHidden = prev?.hidden;
  if (prev) {
    prev.hidden = true;
  }
  restorers?.push(() => {
    delete box.__mcMonth;
    if (l10n) {
      legend.setAttribute("data-l10n-id", l10n);
    }
    if (prev) {
      prev.hidden = !!prevHidden;
    }
  });
}

// Einstellungen › General: „Default Search Engine“ entfällt ohne Lücke (Board TD-k8). Die Karte
// wird für Thunderbirds Einstellungssuche ausgenommen (data-hidden-from-search) und über
// mc-gone ausgeblendet (spaces.css); die gewählte Suchmaschine (Services.search) bleibt
// unberührt, die Websuche im Kontextmenü nutzt sie weiter
function hideSearchEnginePref(doc, restorers) {
  const card = doc.getElementById("defaultWebSearch")?.closest("#paneDeck > div[data-category]");
  if (!card || card.hasAttribute("mc-gone")) {
    return;
  }
  card.setAttribute("mc-gone", "");
  card.setAttribute("data-hidden-from-search", "");
  restorers?.push(() => {
    card.removeAttribute("mc-gone");
    card.removeAttribute("data-hidden-from-search");
  });
}

// Hauptfenster, in dem die Einstellungsseite liegt (nicht das zuletzt benutzte: bei zwei
// Hauptfenstern wirkten die Karten sonst im falschen oder, nach dessen Schließen, in keinem
// Fenster); wird bei jedem Klick neu bestimmt, ersatzweise das zuletzt benutzte
function prefMailWin(doc) {
  let top = null;
  try {
    top = doc.defaultView?.browsingContext?.topChromeWindow;
  } catch {} // gewollt: Fenster schon weg, unten ersatzweise das zuletzt benutzte
  if (top && !top.closed && top.document?.documentElement?.getAttribute("windowtype") == "mail:3pane") {
    return top;
  }
  return Services.wm.getMostRecentWindow("mail:3pane");
}

// Zugriffe auf das Hauptfenster der Einstellungsseite: ohne Hauptfenster (alle zu) tun sie nichts, statt zu werfen
function prefMailItem(doc, id) {
  return prefMailWin(doc)?.document?.getElementById(id) || null;
}

function prefMailRun(doc, name) {
  const mw = prefMailWin(doc);
  if (typeof mw?.[name] != "function") {
    return false;
  }
  mw[name]();
  return true;
}

function prefMailLater(doc, fn, ms) {
  doc.defaultView?.setTimeout(fn, ms);
}

function addPrefTools(doc, restorers) {
  const mailWin = prefMailWin(doc);
  const deck = doc.getElementById("paneDeck");
  if (!mailWin || !deck) {
    return;
  }
  monthPrefs(doc, restorers);
  hideSearchEnginePref(doc, restorers);
  // Thunderbird legt manche Bereiche erst beim ersten Öffnen an – dann nachziehen
  if (!deck.__mcPrefTools) {
    deck.__mcPrefTools = true;
    const mo = new doc.defaultView.MutationObserver(() => addPrefTools(doc, restorers));
    mo.observe(deck, { childList: true });
    restorers?.push(() => {
      mo.disconnect();
      delete deck.__mcPrefTools;
    });
  }
  const X = "http://www.w3.org/1999/xhtml";
  const item = id => prefMailItem(doc, id);
  const label = id => (item(id)?.getAttribute("label") || "").replace(/…$/, "") + (item(id)?.getAttribute("label")?.endsWith("…") ? "…" : "");
  for (const [id, pane, before, legendText, rows] of PREF_TOOLS) {
    if (doc.getElementById(id)) {
      continue;
    }
    const cards = [...deck.children].filter(c => c.getAttribute("data-category") == pane && !c.id.startsWith("mc"));
    if (!cards.length || rows.every(r => !item(r.button || r.toggle || r.choice))) {
      continue;
    }
    const card = doc.createElementNS(X, "div");
    card.id = id;
    card.setAttribute("data-category", pane);
    card.hidden = cards[0].hidden;
    const set = doc.createElementNS(X, "fieldset");
    const legend = doc.createElementNS(X, "legend");
    legend.textContent = tr(legendText);
    set.append(legend);
    for (const row of rows) {
      const src = item(row.button || row.toggle || row.choice);
      if (!src) {
        continue;
      }
      const line = doc.createElementNS(X, "div");
      line.className = "mc-pref-tool";
      if (row.choice) {
        // Auswahl aus Thunderbirds Optionsfeldern (z. B. Dichte)
        const lab = doc.createElementNS(X, "label");
        const select = doc.createElementNS(X, "select");
        for (const id of row.items) {
          const opt = doc.createElementNS(X, "option");
          opt.value = id;
          opt.textContent = label(id);
          select.append(opt);
        }
        const sync = () => (select.value = row.pref
          ? row.items[row.values.indexOf(Services.prefs.getIntPref(row.pref, row.values[1]))] || row.items[1]
          : row.items.find(id => item(id)?.getAttribute("checked") == "true") || row.items[1]);
        sync();
        select.addEventListener("change", () => (row.pref
          ? Services.prefs.setIntPref(row.pref, row.values[row.items.indexOf(select.value)])
          : item(select.value)?.doCommand()));
        card.addEventListener("focusin", sync);
        lab.append(label(row.choice), " ", select);
        line.append(lab);
      } else if (row.button && row.pane3) {
        // Befehl der Mailansicht: dort ausführen; grau, solange Thunderbird ihn
        // nicht anbietet (kein Ordner gewählt, offline) – wie im Menü
        const b = doc.createElementNS(X, "button");
        b.textContent = label(row.button);
        const pane = () => prefMailWin(doc)?.gTabmail?.tabInfo.find(t => t.mode?.name == "mail3PaneTab")?.chromeBrowser?.contentWindow;
        const ctl = () => pane()?.commandController;
        const able = () => {
          try {
            return !!ctl()?.isCommandEnabled(row.pane3);
          } catch {
            return false;
          }
        };
        // Rückmeldung neben dem Knopf (geladen, schon offline, keine markierten Mails)
        const note = doc.createElementNS(X, "span");
        note.className = "mc-pref-tool-note";
        note.setAttribute("role", "status");
        const sync = () => (b.disabled = !able());
        sync();
        b.addEventListener("click", () => {
          if (!able()) {
            return;
          }
          const r = downloadStarredForOffline(pane());
          note.textContent = r.queued
            ? trn("Downloading {n} starred message from {folder}.", "Downloading {n} starred messages from {folder}.", r.queued, { folder: r.folder })
            : r.already
              ? tr("All starred messages in {folder} are already available offline.", { folder: r.folder })
              : tr("No starred messages in {folder}.", { folder: r.folder });
        });
        card.addEventListener("focusin", sync);
        card.addEventListener("mouseover", sync);
        line.append(b, note);
      } else if (row.button) {
        const b = doc.createElementNS(X, "button");
        b.textContent = label(row.button);
        b.addEventListener("click", () => (row.pane ? doc.defaultView.gotoPref(row.pane) : item(row.button)?.doCommand()));
        line.append(b);
      } else {
        const lab = doc.createElementNS(X, "label");
        const box = doc.createElementNS(X, "input");
        box.type = "checkbox";
        // Thunderbird setzt „checked“ meist als leeres Attribut (toggleAttribute),
        // bei Einträgen mit command= am Befehl
        const checked = el => {
          const src = (el?.getAttribute("command") && prefMailItem(doc, el.getAttribute("command"))) || el;
          return !!src?.hasAttribute("checked") && src.getAttribute("checked") != "false";
        };
        const sync = () => (box.checked = row.pref
          ? Services.prefs.getBoolPref(row.pref, row.def) != !!row.invert
          : checked(item(row.toggle)));
        sync();
        box.addEventListener("change", () => {
          if (row.pref) {
            // über die Einstellung: Thunderbirds Befehl (Zoom) ist im
            // Einstellungs-Tab je nach Version gesperrt und bliebe ohne Wirkung
            Services.prefs.setBoolPref(row.pref, box.checked != !!row.invert);
          } else if (row.call && typeof prefMailWin(doc)?.[row.call] == "function") {
            try {
              prefMailRun(doc, row.call);
            } catch (e) {
              // umgeschaltet ist schon; nur das Neuzeichnen der (noch nie gezeigten) Kalenderansicht scheitert
              log("pref tool", row.call, String(e).slice(0, 120));
            }
          } else {
            item(row.toggle)?.doCommand();
          }
          prefMailLater(doc, sync, 50);
        });
        card.addEventListener("focusin", sync);
        lab.append(box, " ", label(row.toggle));
        line.append(lab);
      }
      set.append(line);
    }
    card.append(set);
    const anchor = before && doc.getElementById(before);
    // „Advanced settings“ (about:config) bleibt die letzte Karte unter Allgemein
    const advanced = doc.getElementById("configEditor")?.closest("#paneDeck > div");
    if (anchor && anchor.parentNode == deck) {
      anchor.before(card);
    } else if (advanced && advanced.parentNode == deck && cards.includes(advanced)) {
      advanced.before(card);
    } else {
      cards.at(-1).after(card);
    }
    restorers?.push(() => card.remove());
  }
  mapsPrefs(doc, restorers);
}

// Einstellungen › Kalender: eigene kleine Gruppe „Maps“ unter „Calendar View“
// mit der Auswahl, wo Adressen von Terminen öffnen (designer 1.12.2026, Board
// GwfbQ); Aussehen wie die übrigen Auswahlmenüs der Gruppen (mc-pref-tool)
function mapsPrefs(doc, restorers) {
  const deck = doc.getElementById("paneDeck");
  if (!deck || doc.getElementById("mcPrefMaps")) {
    return;
  }
  const cards = [...deck.children].filter(c => c.getAttribute("data-category") == "paneCalendar" && !c.id.startsWith("mc"));
  if (!cards.length) {
    return;
  }
  const X = "http://www.w3.org/1999/xhtml";
  const os = Services.appinfo.OS;
  const card = doc.createElementNS(X, "div");
  card.id = "mcPrefMaps";
  card.setAttribute("data-category", "paneCalendar");
  card.hidden = cards[0].hidden;
  const set = doc.createElementNS(X, "fieldset");
  const legend = doc.createElementNS(X, "legend");
  legend.textContent = tr("Maps");
  const line = doc.createElementNS(X, "div");
  line.className = "mc-pref-tool";
  const lab = doc.createElementNS(X, "label");
  const select = doc.createElementNS(X, "select");
  select.id = "mcMapsService";
  for (const id of mapsServices(os)) {
    const opt = doc.createElementNS(X, "option");
    opt.value = id;
    opt.textContent = tr(MAPS_NAMES[id]);
    select.append(opt);
  }
  const sync = () => (select.value = mapsService(os));
  sync();
  select.addEventListener("change", () => Services.prefs.setCharPref(MAPS_PREF, select.value));
  card.addEventListener("focusin", sync);
  lab.append(tr("Open addresses in"), " ", select);
  line.append(lab);
  set.append(legend, line);
  card.append(set);
  const view = doc.getElementById("mcPrefCalendarView");
  (view?.parentNode == deck ? view : cards.at(-1)).after(card);
  restorers?.push(() => card.remove());
}

// Optionen der halo.spaces-Seite (dieselbe Liste wie options.js), übersetzt
function haloSections() {
  try {
    const scope = {};
    Services.scriptloader.loadSubScript("resource://mailcards/options/sections.js", scope);
    return scope.SECTIONS(english => tr(english), IS_MAC);
  } catch (e) {
    log("halo sections error", String(e).slice(0, 120));
    return [];
  }
}

function loadOptionsPane(cw, box) {
  const doc = cw.document;
  if (box.firstChild) {
    return;
  }
  const { ExtensionParent } = ChromeUtils.importESModule("resource://gre/modules/ExtensionParent.sys.mjs");
  const { E10SUtils } = ChromeUtils.importESModule("resource://gre/modules/E10SUtils.sys.mjs");
  // ?in=prefs: Seite gestaltet sich wie die übrigen Kategorien der Einstellungen;
  // #s-<key>: aus der Suche gewählte Option zeigen
  // (das Sprungziel wird erst beim Laden gelesen: „Show“ kann zwischen Anlegen und Laden kommen)
  const url = extensionBaseURL + "options/options.html?in=prefs";
  const browserEl = doc.createXULElement("browser");
  browserEl.className = "mc-embed-frame";
  for (const [k, v] of [["type", "content"], ["disableglobalhistory", "true"], ["messagemanagergroup", "webext-browsers"],
    ["transparent", "true"], ["forcemessagemanager", "true"]]) {
    browserEl.setAttribute(k, v);
  }
  const policy = ExtensionParent.WebExtensionPolicy.getByID("mail-cards@sebastian.local");
  if (policy) {
    browserEl.setAttribute("initialBrowsingContextGroupId", policy.browsingContextGroupId);
  }
  const remoteType = ChromeUtils.predictRemoteTypeForURI(url, { window: cw, preferredRemoteType: E10SUtils.EXTENSION_REMOTE_TYPE });
  const remote = remoteType !== E10SUtils.NOT_REMOTE;
  if (remote) {
    browserEl.setAttribute("remote", "true");
    browserEl.setAttribute("remoteType", remoteType);
  }
  const ready = new Promise(resolve => browserEl.addEventListener(remote ? "XULFrameLoaderCreated" : "load", resolve, { once: true, capture: !remote }));
  box.append(browserEl);
  browserEl.clientTop; // Bindungen sofort anwenden
  ready.then(() => {
    const mm = browserEl.messageManager;
    if (!mm) {
      return; // inzwischen entfernt
    }
    ExtensionParent.apiManager.emit("extension-browser-inserted", browserEl);
    mm.loadFrameScript("chrome://extensions/content/ext-browser-content.js", false, true);
    mm.sendAsyncMessage("Extension:InitBrowser", { fixedWidth: false, isInline: true });
    box.__mcHash = box.__mcFocus ? `s-${box.__mcFocus}` : "";
    box.__mcLoadStarted = true;
    browserEl.fixupAndLoadURIString(url + (box.__mcHash ? `#${box.__mcHash}` : ""),
      { triggeringPrincipal: Services.scriptSecurityManager.getSystemPrincipal() });
  }).catch(e => log("halo pane error", e));
}
