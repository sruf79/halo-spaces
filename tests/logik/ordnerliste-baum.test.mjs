// Ordnerliste am nachgebauten Baum: „On My Mac“ klappt per Klick, „All Inboxes“/„All Sent“ bleiben zu, die Auswahl landet
// nie in einer verborgenen Unterzeile, Zahl am zugeklappten Konto. Die Hörer stehen mitten in decorateFolders
// (extension/api/mailliste.js); der Test schneidet die vier Abschnitte unverändert heraus und hängt sie an den Baum
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { lade } from "./lader.mjs";
import { el, fenster, feuere } from "./kleines-dom.mjs";

const QUELLE = readFileSync(new URL("../../extension/api/mailliste.js", import.meta.url), "utf8");
const START = QUELLE.indexOf("\n  decorateFolders(win) {");
function abschnitt(von, bis) {
  const a = QUELLE.indexOf(von, START), b = QUELLE.indexOf(bis, a);
  assert.ok(START > 0 && a > 0 && b > a, `Abschnitt „${von}“ nicht gefunden`);
  return QUELLE.slice(a, b);
}
const TEILE = [
  abschnitt("const onLocalClick = event => {", "// Taste auf dem Pfeil selbst"),
  abschnitt("const onSideKey = event => {", "// Pfeiltasten überspringen die Zeilen"),
  abschnitt("if (pane && !pane.__mcRowFor", "// Warndreieck statt der Statusleiste"),
  abschnitt("const ACCOUNT_ROW_PREF =", "const apply = () => {"),
];

// Favoriten mit „All Inboxes“ (Unterzeilen der Konten verborgen), darunter Konto A mit Postfach und „On My Mac“
function liste() {
  const { context, prefs } = lade();
  const win = fenster(), doc = win.document;
  const zeile = (name, attrs, ...kinder) => {
    const li = el(doc, "li", { is: "folder-tree-row", ...attrs, class: kinder.length ? "children" : "" },
      el(doc, "div", { class: "container" }, el(doc, "div", { class: "twisty" }), el(doc, "span", { class: "name" }, name)),
      el(doc, "ul", {}, ...kinder));
    li.uri = attrs.uri;
    return li;
  };
  const modus = (mode, ...kinder) => el(doc, "li", { "data-mode": mode }, el(doc, "ul", {}, ...kinder));
  const z = {
    alle: zeile("All Inboxes", { uri: "smart://inbox", "data-mc-noexpand": "" }, zeile("A", { uri: "imap://a/INBOX", "data-mc-hide": "" })),
    konto: zeile("A", { uri: "imap://a", "data-server-type": "imap" }, zeile("Inbox", { uri: "imap://a/INBOX" })),
    lokal: zeile("On My Mac", { uri: "mailbox://l", "data-server-type": "none" }, zeile("Trash", { uri: "mailbox://l/Trash" })),
  };
  z.verborgen = z.alle.querySelector("li");
  z.postfach = z.konto.querySelector("li");
  const tree = el(doc, "ul", { id: "folderTree" }, modus("smart", z.alle), modus("all", z.konto, z.lokal));
  doc.documentElement.append(tree);
  const ruf = [], timer = [];
  Object.assign(tree, {
    selectedRow: null, fokus: 0, focus() { this.fokus++; doc.activeElement = tree; },
    expandRow(li) { li.classList.remove("collapsed"); ruf.push("auf"); },
    collapseRow(li) { li.classList.add("collapsed"); ruf.push("zu"); },
    // wie Thunderbird: Auswahl setzen, dann das Ereignis „select“
    updateSelection(li) { this.selectedRow = li; feuere(tree, "select"); },
  });
  Object.defineProperty(tree, "rows", { get: () => tree.querySelectorAll("li[uri]").filter(li => !li.hasAttribute("data-mc-hide")) });
  win.setTimeout = fn => timer.push(fn);
  const sichtbar = [];
  win.ensureFolderTreeRowIsVisible = li => sichtbar.push(li);
  // Thunderbirds Suche: ohne Abschnitt die erste Zeile im Dokument
  const original = (uri, mode) => tree.querySelectorAll(mode ? `li[data-mode="${mode}"] li[uri]` : "li[uri]").find(li => li.uri == (uri.URI ?? uri)) ?? null;
  const pane = { getRowForFolder: original };
  const { leaveHiddenRow, accountCount, stopp } = vm.runInContext(`(function (tree, doc, win, pane, warnOpen) {
    let stopped = false;
    ${TEILE.join("\n")}
    return { leaveHiddenRow, accountCount, stopp: () => { stopped = true; } };
  })`, context)(tree, doc, win, pane, () => {});
  const spaeter = () => timer.splice(0).forEach(fn => fn());
  return { context, prefs, win, doc, tree, pane, z, ruf, sichtbar, spaeter, leaveHiddenRow, accountCount, stopp, gewaehlt: () => tree.selectedRow };
}
const MERKER = "extensions.mailcards.folderInAccount";

test("Ordnerliste: Klick auf Titel oder Pfeil von „On My Mac“ klappt auf und zu, Thunderbird wählt die Zeile nicht", () => {
  const l = liste();
  const thunderbird = [];
  l.tree.addEventListener("click", ev => thunderbird.push(ev.target));
  const behaelter = l.z.lokal.children[0];
  for (const [ziel, soll] of [[behaelter.querySelector(".name"), "zu"], [behaelter.querySelector(".twisty"), "auf"]]) {
    const ev = feuere(ziel, "click");
    assert.deepEqual([ev.verhindert, ev.gestoppt, l.ruf.at(-1)], [true, true, soll]);
  }
  assert.equal(l.tree.fokus, 1, "der Fokus geht einmal auf die Liste und bleibt dort");
  assert.deepEqual(thunderbird, []);
});

test("Ordnerliste: nur die Titelzeile von „On My Mac“ klappt so, Ordner darin, Konten, rechte Taste und leere Liste nicht", () => {
  const l = liste();
  const name = li => li.children[0].querySelector(".name");
  for (const [ziel, mehr] of [[name(l.z.lokal.querySelector("li"))], [name(l.z.konto)], [name(l.z.alle)], [name(l.z.lokal), { button: 2 }]]) {
    assert.equal(feuere(ziel, "click", mehr).gestoppt, false);
  }
  l.z.lokal.classList.remove("children");
  assert.equal(feuere(name(l.z.lokal), "click").gestoppt, false);
  // „Local Folders“ unter den Favoriten ist eine gewöhnliche Zeile
  l.z.alle.setAttribute("data-server-type", "none");
  assert.equal(feuere(name(l.z.alle), "click").gestoppt, false);
  assert.deepEqual(l.ruf, []);
});

test("Ordnerliste: Pfeil rechts und links klappen „All Inboxes“ nicht auf, an Konten und mit Alt wirken sie weiter", () => {
  const l = liste();
  const thunderbird = [];
  l.tree.addEventListener("keydown", ev => thunderbird.push(ev.key));
  const taste = (key, mehr) => feuere(l.tree, "keydown", { key, ...mehr });
  l.tree.selectedRow = l.z.alle;
  for (const key of ["ArrowRight", "ArrowLeft"]) assert.equal(taste(key).verhindert, true, key);
  assert.equal(l.gewaehlt(), l.z.alle, "auch die Auswahl bleibt");
  assert.deepEqual(thunderbird, []);
  taste("ArrowDown");
  taste("ArrowRight", { altKey: true });
  l.tree.selectedRow = l.z.konto;
  taste("ArrowRight");
  assert.deepEqual(thunderbird, ["ArrowDown", "ArrowRight", "ArrowRight"]);
  // Taste außerhalb der Liste (Mailliste): geht die Ordnerliste nichts an
  l.tree.selectedRow = l.z.alle;
  assert.equal(feuere(l.doc.documentElement, "keydown", { key: "ArrowRight" }).verhindert, false);
});

test("Ordnerliste: ein Postfach wird an der Zeile des Kontos gezeigt, nicht in der verborgenen Unterzeile", () => {
  const l = liste();
  assert.equal(l.pane.getRowForFolder("imap://a/INBOX"), l.z.postfach);
  assert.equal(l.pane.getRowForFolder({ URI: "imap://a/INBOX" }), l.z.postfach);
  assert.equal(l.pane.getRowForFolder("imap://a/INBOX", "smart"), l.z.verborgen, "ausdrücklich verlangter Abschnitt gilt");
  assert.equal(l.pane.getRowForFolder("smart://inbox"), l.z.alle);
  assert.equal(l.pane.getRowForFolder("imap://fehlt"), null);
  // ohne Zeile im Konto bleibt die gefundene
  l.z.postfach.remove();
  assert.equal(l.pane.getRowForFolder("imap://a/INBOX"), l.z.verborgen);
});

test("Ordnerliste: eine verborgene gewählte Unterzeile wird zum Sammelordner, das im Konto gewählte Postfach zur Kontozeile", () => {
  const l = liste();
  // Postfach zuletzt unter den Favoriten gewählt: der Sammelordner
  l.tree.updateSelection(l.z.alle);
  assert.equal(l.prefs.get(MERKER), "");
  l.tree.updateSelection(l.z.verborgen);
  assert.equal(l.gewaehlt(), l.z.verborgen, "erst nach Thunderbirds eigenem Hörer");
  l.spaeter();
  assert.equal(l.gewaehlt(), l.z.alle);
  assert.deepEqual(l.sichtbar, []);
  // im Konto gewählt (auch über einen Neustart): dieselbe Adresse führt zurück ins Konto
  l.tree.updateSelection(l.z.postfach);
  assert.equal(l.prefs.get(MERKER), "imap://a/INBOX");
  l.tree.updateSelection(l.z.verborgen);
  assert.equal(l.prefs.get(MERKER), "imap://a/INBOX", "die verborgene Zeile überschreibt den Merker nicht");
  l.spaeter();
  assert.equal(l.gewaehlt(), l.z.postfach);
  assert.deepEqual(l.sichtbar, [l.z.postfach]);
});

test("Ordnerliste: gemerktes Postfach eines entfernten Kontos führt zum Sammelordner, sichtbare Auswahl und abgeschaltetes Design bleiben", () => {
  const l = liste();
  l.prefs.set(MERKER, "imap://a/INBOX");
  l.z.konto.remove();
  l.tree.selectedRow = l.z.verborgen;
  l.leaveHiddenRow();
  assert.equal(l.gewaehlt(), l.z.alle);
  l.tree.selectedRow = null;
  l.leaveHiddenRow();
  assert.equal(l.gewaehlt(), null);
  l.tree.updateSelection(l.z.verborgen);
  l.stopp();
  l.spaeter();
  assert.equal(l.gewaehlt(), l.z.verborgen);
});

test("Ordnerliste: Zahl nur am zugeklappten Konto, jede weitere Meldung von Thunderbird rechnet neu", () => {
  const l = liste();
  let ungelesen = 3;
  const ordner = { subFolders: [], getFlag: () => false, getNumUnread: () => ungelesen };
  l.context.MailServices = { folderLookup: { getFolderForURL: uri => (uri == "imap://a" ? { subFolders: [ordner] } : null) } };
  const k = l.z.konto;
  l.accountCount(k);
  assert.equal(k.unreadCount, 0, "aufgeklappt zählen die Ordner selbst");
  k.classList.add("collapsed");
  k.updateUnreadMessageCount();
  assert.equal(k.unreadCount, 3);
  const eigene = k.updateUnreadMessageCount;
  ungelesen = 5;
  l.accountCount(k);
  assert.equal(k.unreadCount, 5);
  assert.equal(k.updateUnreadMessageCount, eigene, "nicht bei jedem Durchgang neu gesetzt");
  // Konto gerade entfernt: keine Zahl, kein Fehler
  k.uri = "imap://weg";
  k.updateUnreadMessageCount();
  assert.equal(k.unreadCount, 0);
});
