// Kontoseite in den Einstellungen (hookAccountPage in extension/api/einstellseiten.js): Kopf, Kontoname in „Default
// Identity“, Zeilen zu den Unterseiten und Knöpfe unten; gleiche Seite für das nächste Konto
import { test } from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { lade } from "./lader.mjs";
import { el, fenster, feuere } from "./kleines-dom.mjs";

const { context } = lade();
const hookAccountPage = vm.runInContext("hookAccountPage", context);

const konto = (key, name, server = {}, email = `${key}@example.invalid`) => ({
  key, defaultIdentity: email ? { email } : null, incomingServer: { type: "imap", username: key, prettyName: name, ...server } });

function seite({ eingebettet = true, rahmen = "contentFrame", current = konto("account1", "Arbeit") } = {}) {
  const aw = fenster(), ad = aw.document;
  if (eingebettet) ad.documentElement.setAttribute("mc-embedded", "");
  const zeile = (key, ...seiten) => {
    const li = el(ad, "li", { class: "collapsed" }, el(ad, "ul", {}, ...seiten.map(([page, name]) =>
      Object.assign(el(ad, "li", { PageTag: page }, ...(name ? [el(ad, "span", { class: "name" }, ` ${name} `)] : [])), { title: `Titel ${page}` }))));
    li._account = { key };
    return li;
  };
  const tree = el(ad, "ul", { id: "accounttree" },
    zeile("account1", ["am-server.xhtml", "Server Settings"], ["am-copies.xhtml", "Copies & Folders"]),
    zeile("account2", ["am-junk.xhtml", ""]), zeile("account3"));
  Object.defineProperty(tree, "rows", { get: () => tree.children.flatMap(l => [l, ...(l.classList.contains("collapsed") ? [] : l.children[0].children)]) });
  tree.expandRow = l => l.classList.remove("collapsed");
  ad.documentElement.append(tree);
  aw.currentAccount = current;

  const win = fenster(), doc = win.document;
  const beobachter = [];
  Object.assign(win, { parent: aw, frameElement: { id: rahmen }, MutationObserver: class {
    constructor(fn) { this.fn = fn; beobachter.push(this); }
    observe(ziel) { this.ziel = ziel; }
    disconnect() { this.ziel = null; }
  } });
  let fertig;
  doc.l10n = { ready: new Promise(r => (fertig = r)) };
  doc.documentElement.append(el(doc, "div", { id: "containerBox" },
    el(doc, "div", { class: "input-container", id: "namensfeld" }, el(doc, "input", { id: "server.prettyName" })),
    el(doc, "label", { id: "server.prettyName.label" }),
    el(doc, "table", { class: "identity-table" }, el(doc, "tr", { id: "ersteZeile" })),
    el(doc, "button", { id: "deleteAccount", "data-l10n-id": "account-delete", label: "Delete" }),
    el(doc, "button", { id: "defaultAccount" })));
  const $ = s => doc.querySelector(s);
  return { win, doc, aw, tree, beobachter, fertig, $, zeilen: () => doc.querySelectorAll(".mc-account-row"),
    kopf: () => [$(".mc-account-mark").dataset.kind, $(".mc-account-title").textContent, $(".mc-account-line").textContent, $(".mc-account-line").hidden] };
}

test("Kontoseite: Kopf vorn, Kontoname als erste Zeile der Identität, Knöpfe unten in fester Folge", async () => {
  const s = seite();
  hookAccountPage(s.win);
  const box = s.$("#containerBox");
  assert.equal(box.children[0].id, "mcAccountHead");
  assert.deepEqual(s.kopf(), ["mail", "Arbeit", "account1@example.invalid", false]);
  const [name, erste] = s.$(".identity-table").children;
  assert.equal(erste.id, "ersteZeile");
  assert.equal(name.querySelector("th > label").id, "server.prettyName.label");
  assert.equal(name.querySelector("td > .mc-account-field").id, "namensfeld");
  assert.deepEqual(box.children.slice(-2).map(e => e.id), ["mcAccountPages", "mcAccountFoot"]);
  assert.deepEqual(s.$("#mcAccountFoot").children.map(e => e.id), ["defaultAccount", "deleteAccount"]);
  // die schon laufende Übersetzung der Seite überschreibt den neuen Namen nicht dauerhaft
  const weg = s.$("#deleteAccount");
  assert.equal(weg.hasAttribute("data-l10n-id"), false);
  assert.equal(weg.getAttribute("label"), "Remove Account…");
  weg.setAttribute("label", "Delete");
  s.fertig();
  await new Promise(r => setTimeout(r, 0));
  assert.equal(weg.getAttribute("label"), "Remove Account…");
});

test("Kontoseite: in Thunderbirds eigenem Tab und in fremden Rahmen bleibt alles, zweimal einhängen ergibt einen Kopf", () => {
  for (const wie of [{ eingebettet: false }, { rahmen: "anderer" }]) {
    const s = seite(wie);
    hookAccountPage(s.win);
    assert.equal(s.$("#mcAccountHead"), null);
    assert.equal(s.$("#deleteAccount").getAttribute("label"), "Delete");
    assert.equal(s.tree.hoererZahl("select"), 0);
  }
  const s = seite();
  hookAccountPage(s.win);
  hookAccountPage(s.win);
  assert.equal(s.doc.querySelectorAll("#mcAccountHead").length, 1);
  assert.equal(s.tree.hoererZahl("select"), 1);
});

test("Kontoseite: Unterseiten als Zeilen, Klick, Eingabe- und Leertaste öffnen sie, mit Zusatztaste nicht", () => {
  const s = seite();
  hookAccountPage(s.win);
  assert.deepEqual(s.zeilen().map(z => [z.dataset.page, z.textContent, z.getAttribute("role"), z.tabIndex]),
    [["am-server.xhtml", "Server Settings", "button", 0], ["am-copies.xhtml", "Copies & Folders", "button", 0]]);
  const offen = () => s.tree.rows[s.tree.selectedIndex]?.getAttribute("PageTag");
  feuere(s.zeilen()[1], "click");
  assert.equal(offen(), "am-copies.xhtml");
  assert.equal(feuere(s.zeilen()[0], "keydown", { key: "Enter" }).verhindert, true);
  assert.equal(offen(), "am-server.xhtml");
  assert.equal(feuere(s.zeilen()[1], "keydown", { key: " " }).verhindert, true);
  assert.equal(offen(), "am-copies.xhtml");
  for (const taste of [{ key: "Enter", metaKey: true }, { key: "Tab" }]) {
    assert.equal(feuere(s.zeilen()[0], "keydown", taste).verhindert, false);
    assert.equal(offen(), "am-copies.xhtml");
  }
});

test("Kontoseite: nächstes Konto in derselben Seite, nicht solange Thunderbird eine andere Seite lädt", () => {
  const s = seite();
  hookAccountPage(s.win);
  s.aw.currentAccount = konto("account2", "Privat");
  s.aw.pendingPageId = "am-server.xhtml";
  feuere(s.tree, "select");
  assert.equal(s.kopf()[1], "Arbeit");
  s.aw.pendingPageId = null;
  feuere(s.tree, "select");
  assert.deepEqual(s.kopf(), ["mail", "Privat", "account2@example.invalid", false]);
  assert.deepEqual(s.zeilen().map(z => z.textContent), ["Titel am-junk.xhtml"], "ohne Namen gilt der Titel der Zeile");
  // das schon angeklickte Konto geht vor; eines ohne Unterseiten zeigt keine leere Karte
  s.aw.pendingAccount = konto("account3", "Feeds", { type: "rss" }, null);
  feuere(s.tree, "select");
  assert.deepEqual(s.kopf(), ["feed", "Feeds", "Feeds", false]);
  assert.equal(s.$("#mcAccountPages").hidden, true);
  assert.equal(s.zeilen().length, 0);
});

test("Kontoseite: Umbenennen und neue Adresse ändern nur den Kopf, die Zeilen (Fokus) bleiben dieselben", () => {
  const s = seite();
  hookAccountPage(s.win);
  const vorher = s.zeilen();
  s.aw.currentAccount.incomingServer.prettyName = "Büro";
  s.beobachter[0].fn();
  assert.equal(s.kopf()[1], "Büro");
  s.aw.currentAccount.defaultIdentity.email = "neu@example.invalid";
  feuere(s.$("#ersteZeile"), "change");
  assert.equal(s.kopf()[2], "neu@example.invalid");
  s.zeilen().forEach((z, i) => assert.equal(z, vorher[i]));
});

test("Kontoseite: Chat-Konto mit Protokoll, „Lokale Ordner“ ohne zweite Zeile, ohne Konto kein Fehler", () => {
  const chat = seite({ current: konto("account1", "Chat", { type: "im", wrappedJSObject: { imAccount: { protocol: { name: "XMPP" } } } }, null) });
  hookAccountPage(chat.win);
  assert.deepEqual(chat.kopf(), ["chat", "Chat", "XMPP", false]);
  const lokal = seite({ current: konto("account1", "Local Folders", { type: "none" }, null) });
  hookAccountPage(lokal.win);
  assert.deepEqual(lokal.kopf(), ["local", "Local Folders", "", true]);
  // beim Laden noch kein Konto: der Kopf füllt sich mit dem Ereignis „load“
  const leer = seite({ current: null });
  hookAccountPage(leer.win);
  assert.equal(leer.kopf()[1], "");
  leer.aw.currentAccount = konto("account1", "Arbeit");
  feuere(leer.win, "load");
  assert.equal(leer.kopf()[1], "Arbeit");
});

test("Kontoseite: beim Verlassen hängt nichts mehr am Kontenbaum", () => {
  const s = seite();
  hookAccountPage(s.win);
  assert.equal(s.beobachter[0].ziel, s.tree);
  feuere(s.win, "unload");
  assert.equal(s.tree.hoererZahl("select"), 0);
  assert.equal(s.beobachter[0].ziel, null);
});

test("Kontoseite: gilt nur für die Hauptseiten der Konten, nicht für Unterseiten und Postausgang", () => {
  const muster = vm.runInContext("ACCOUNT_MAIN_PAGE", context);
  const adresse = name => `chrome://messenger/content/${name}.xhtml`;
  for (const ja of ["am-main", "am-serverwithnoidentities", "am-im"]) assert.equal(muster.test(adresse(ja)), true, ja);
  assert.equal(muster.test("chrome://messenger-newsblog/content/am-newsblog.xhtml"), true);
  for (const nein of ["am-server", "am-copies", "am-smtp", "am-junk", "am-identity-edit", "AccountManager"]) assert.equal(muster.test(adresse(nein)), false, nein);
});
