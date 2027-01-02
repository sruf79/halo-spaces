// Kontoeinstellungen nur einmal: eine ältere (eingebettete) Konten-Seite darf
// neuere Werte nicht mit dem alten Formular überschreiben, und Thunderbirds
// Wege zu den Kontoeinstellungen führen auf die eingebettete Seite statt auf
// eine zweite. Die Attrappe bildet Thunderbirds AccountManager.js nach
// (onAccountTreeSelect, savePage, loadPage, selectServer)
import { test } from "node:test";
import assert from "node:assert/strict";
import { lade } from "./lader.mjs";

const { accountPageReload, embeddedAccountPage, accountManagerVia, accountPageFreshen, accountSummary, openAccountPage, context } = lade();

// gezeigte Seite: Konto X, erste Seite, Formular mit dem Stand beim Laden
function seite(store) {
  const aw = {
    store,
    form: {},
    accountArray: {},
    currentAccount: null,
    currentPageId: null,
    pendingAccount: null,
    pendingPageId: null,
    tree: { account: "X", page: "am-main" },
    // Thunderbird schreibt alle Felder der Seite, die vom gespeicherten Wert abweichen
    savePage(account) {
      if (account) {
        Object.assign(this.store[account], this.form);
      }
    },
    loadPage(page) {
      this.pendingPageId = page;
    },
    // die Unterseite ist geladen: Formular aus dem gespeicherten Stand
    fertig() {
      if (this.pendingPageId) {
        this.currentAccount = this.pendingAccount;
        this.currentPageId = this.pendingPageId;
        this.pendingAccount = this.pendingPageId = null;
        this.form = { ...this.store[this.currentAccount] };
      }
    },
    selectServer(server, page) {
      this.tree = { account: server || "X", page: page || "am-main" };
      this.onAccountTreeSelect();
    },
    onAccountTreeSelect() {
      const { account, page } = this.tree;
      if (page == this.currentPageId && account == this.currentAccount) {
        return true;
      }
      this.savePage(this.currentAccount);
      if (page != this.currentPageId) {
        this.currentAccount = this.currentPageId = null;
        this.pendingAccount = account;
        this.pendingPageId = page;
        this.loadPage(page);
      } else {
        this.currentAccount = account;
        this.form = { ...this.store[account] };
      }
      return true;
    },
    // Feldänderung: Thunderbird speichert die ganze Seite (onAccept → savePage)
    aendern(feld, wert) {
      this.form[feld] = wert;
      this.savePage(this.currentAccount);
    },
  };
  aw.onAccountTreeSelect();
  aw.fertig();
  return aw;
}

test("Kontoeinstellungen: neu gelesene Seite schreibt keine alten Werte zurück", () => {
  const store = { X: { signatur: "alt", name: "Anna" }, Y: { signatur: "y", name: "Bert" } };
  const aw = seite(store);
  assert.equal(aw.form.signatur, "alt");
  // andere Konten-Seite ändert die Signatur
  store.X.signatur = "neu";
  assert.equal(accountPageReload(aw), true);
  assert.equal(store.X.signatur, "neu", "beim Neulesen nichts gespeichert");
  aw.fertig();
  assert.equal(aw.form.signatur, "neu", "Formular zeigt den aktuellen Stand");
  aw.aendern("name", "Anna B.");
  assert.deepEqual(store.X, { signatur: "neu", name: "Anna B." });
});

test("Kontoeinstellungen: Neulesen mit Konto und Unterseite wählt diese ohne alten Stand zu speichern", () => {
  const store = { X: { signatur: "alt" }, Y: { signatur: "y" } };
  const aw = seite(store);
  store.X.signatur = "neu";
  accountPageReload(aw, "Y", "am-server");
  aw.fertig();
  assert.deepEqual(aw.tree, { account: "Y", page: "am-server" });
  assert.equal(aw.currentAccount, "Y");
  assert.equal(store.X.signatur, "neu");
});

test("Kontoeinstellungen: ohne Thunderbirds Seite nichts tun", () => {
  assert.equal(accountPageReload(null), false);
  assert.equal(accountPageReload({}), false);
});

test("Kontoeinstellungen: nur eine wieder gezeigte, veraltete Seite liest neu", () => {
  const store = { X: { signatur: "alt" } };
  const aw = seite(store);
  const browserEl = { hidden: true, contentWindow: aw };
  store.X.signatur = "neu";
  aw.__mcStale = true;
  assert.equal(accountPageFreshen(browserEl), false, "verdeckt");
  browserEl.hidden = false;
  aw.__mcSaving = true;
  assert.equal(accountPageFreshen(browserEl), false, "während sie selbst speichert");
  aw.__mcSaving = false;
  assert.equal(accountPageFreshen(browserEl), true);
  aw.fertig();
  assert.equal(aw.form.signatur, "neu");
  assert.equal(aw.__mcStale, false);
  assert.equal(accountPageFreshen(browserEl), false, "schon frisch");
});

// Hauptfenster mit Einstellungs-Tab und eingebetteter Konten-Seite
function fenster(aw, { eingebettet = true } = {}) {
  const host = {};
  const calls = { switched: null, goto: [], focus: 0 };
  const pw = {
    document: { getElementById: id => (id == "categories" ? { selectedItem: { value: "paneGeneral" } } : null) },
    gotoPref: pane => calls.goto.push(pane),
  };
  const prefsTab = { mode: { name: "preferencesTab" }, browser: { parentNode: host, contentWindow: pw } };
  const mailTab = { mode: { name: "mail3PaneTab" }, browser: null };
  const tabmail = {
    tabInfo: [mailTab, prefsTab],
    currentAbout3Pane: { gFolder: { server: "X" } },
    switchToTab: t => (calls.switched = t),
  };
  const browserEl = { currentURI: { spec: "about:accountsettings" }, contentWindow: aw, parentNode: host };
  const win = {
    focus: () => calls.focus++,
    document: {
      querySelectorAll: sel => (sel == "browser.mc-embed-page" && eingebettet ? [browserEl] : []),
      getElementById: id => (id == "tabmail" ? tabmail : null),
    },
  };
  return { win, calls, prefsTab, browserEl };
}

test("Kontoeinstellungen: eingebettete Seite samt Tab wird gefunden", () => {
  const aw = seite({ X: {} });
  const { win, prefsTab, browserEl } = fenster(aw);
  const found = embeddedAccountPage(win);
  assert.equal(found.aw, aw);
  assert.equal(found.tab, prefsTab);
  assert.ok(found.browserEl === browserEl);
  assert.equal(embeddedAccountPage(fenster(aw, { eingebettet: false }).win), null);
  assert.equal(embeddedAccountPage(null), null);
});

test("Kontoeinstellungen: Thunderbirds Weg führt auf die eingebettete Seite statt auf eine zweite", async () => {
  const store = { X: { signatur: "alt" }, Y: { signatur: "y" } };
  const aw = seite(store);
  const { win, calls, prefsTab } = fenster(aw);
  context.Services.wm.getMostRecentWindow = () => win;
  const orig = [];
  const via = accountManagerVia((...args) => orig.push(args));
  store.X.signatur = "neu";
  await via("am-server", "Y");
  aw.fertig();
  assert.deepEqual(orig, [], "keine zweite Seite");
  assert.equal(calls.switched, prefsTab);
  assert.deepEqual(calls.goto, ["paneMcAccounts"]);
  assert.deepEqual(aw.tree, { account: "Y", page: "am-server" });
  assert.equal(store.X.signatur, "neu", "alter Stand nicht gespeichert");
  // ohne Konto das Konto des gewählten Ordners, wie Thunderbird
  await via();
  aw.fertig();
  assert.equal(aw.currentAccount, "X");
  assert.equal(aw.form.signatur, "neu");
});

test("Kontoeinstellungen: ohne eingebettete Seite bleibt Thunderbirds Weg", () => {
  const aw = seite({ X: {} });
  const { win } = fenster(aw, { eingebettet: false });
  context.Services.wm.getMostRecentWindow = () => win;
  const orig = [];
  const via = accountManagerVia((...args) => orig.push(args));
  via("am-server", "Y");
  assert.deepEqual(orig, [["am-server", "Y"]]);
  assert.equal(typeof via.__mcOrig, "function");
});

// Kontoseite: Kopf und Wege zu den Unterseiten
test("Kopf der Kontoseite: Adresse, ohne Mail die Art des Kontos, „Lokale Ordner“ ohne zweite Zeile", () => {
  const kopf = o => ({ ...accountSummary(o) });
  assert.deepEqual(kopf({ type: "imap", email: "a@example.invalid", user: "a" }), { kind: "mail", line: "a@example.invalid" });
  assert.deepEqual(kopf({ type: "pop3", email: undefined, user: "a" }), { kind: "mail", line: "a" });
  assert.deepEqual(kopf({ type: "rss", user: "nobody" }), { kind: "feed", line: "Feeds" });
  assert.deepEqual(kopf({ type: "nntp", email: "a@example.invalid" }), { kind: "news", line: "Newsgroups" });
  assert.deepEqual(kopf({ type: "im", protocol: "IRC" }), { kind: "chat", line: "IRC" });
  assert.deepEqual(kopf({ type: "im" }), { kind: "chat", line: "Chat" });
  assert.deepEqual(kopf({ type: "none", user: "nobody" }), { kind: "local", line: "" });
});

// Kontenbaum wie Thunderbirds: rows enthält die Unterseiten nur bei aufgeklapptem Konto
function baum() {
  const konto = (key, zu) => {
    const kinder = ["am-server.xhtml", "am-copies.xhtml"].map(page => ({ page, getAttribute: () => page }));
    const klassen = new Set(zu ? ["collapsed"] : []);
    return { key, kinder, _account: { key }, classList: { contains: k => klassen.has(k) }, auf: () => klassen.delete("collapsed"), querySelectorAll: () => kinder };
  };
  const tree = {
    children: [konto("account1", false), konto("account2", true), { id: "smtp", classList: { contains: () => false }, querySelectorAll: () => [] }],
    selectedIndex: 0,
    get rows() {
      return this.children.flatMap(l => [l, ...(l.classList.contains("collapsed") ? [] : l.querySelectorAll())]);
    },
    expandRow: l => l.auf(),
  };
  return { tree, aw: { document: { getElementById: () => tree } } };
}

test("Unterseite öffnen: klappt das Konto auf und wählt die Seite dieses Kontos, Unbekanntes ändert nichts", () => {
  const { tree, aw } = baum();
  assert.equal(openAccountPage(aw, "account2", "am-copies.xhtml"), true);
  assert.equal(tree.rows[tree.selectedIndex], tree.children[1].kinder[1]);
  assert.equal(openAccountPage(aw, "account1"), true);
  assert.equal(tree.selectedIndex, 0);
  assert.equal(openAccountPage(aw, "smtp"), true);
  assert.equal(tree.rows[tree.selectedIndex].id, "smtp");
  const vorher = tree.selectedIndex;
  assert.equal(openAccountPage(aw, "account1", "am-e2e.xhtml"), false);
  assert.equal(openAccountPage(aw, "account9"), false);
  assert.equal(openAccountPage({}, "account1"), false);
  assert.equal(tree.selectedIndex, vorher);
});
