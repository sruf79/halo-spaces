// Aufgaben: Fenstertitel der Rückfrage, Status als Änderung, Schutz vor Serien ohne Datum, Archiv-Haken, Links
import { test } from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { lade } from "./lader.mjs";

const { context } = lade();
const run = code => vm.runInContext(code, context);
const tick = () => new Promise(r => setImmediate(r));

test("dropRepeatedTitle: nur ein Titel, der die sichtbare Überschrift wiederholt (Leerraum zählt nicht)", () => {
  const w = (title, head) => ({ document: { title, getElementById: () => head } });
  const gleich = w("Delete  List", { hidden: false, textContent: " Delete\nList " });
  assert.equal(context.dropRepeatedTitle(gleich), true);
  assert.equal(gleich.document.title, "");
  for (const x of [w("Delete List", null), w("Delete List", { hidden: true, textContent: "Delete List" }),
    w("Delete List", { hidden: false, textContent: "Other" }), w("", { hidden: false, textContent: "" })]) {
    const vorher = x.document.title;
    assert.equal(context.dropRepeatedTitle(x), false);
    assert.equal(x.document.title, vorher);
  }
});

test("stageChange: Änderung auf einer Kopie, gelöschte Aufgabe ergibt nichts", () => {
  const change = run("stageChange(2)");
  assert.equal(change(null), null);
  const old = { calendar: "K", clone: () => ({ calendar: "K", isCompleted: false }) };
  const r = change(old);
  assert.equal(r.old, old);
  assert.equal(r.calendar, "K");
  assert.equal(r.item.isCompleted, true);
  assert.equal(old.isCompleted, undefined);
});

test("hookTaskSeriesGuard: Serie ohne Datum und ein Abbruch zeigen die Aufgabe einzeln; einmal gehängt, rücknehmbar", () => {
  const orig = function (item) {
    if (item.kaputt) {
      throw new Error("NS_ERROR");
    }
    return ["ausgedehnt", item];
  };
  const proto = { getOccurrences: orig };
  const win = { calFilter: { prototype: proto } };
  const restorers = [];
  context.hookTaskSeriesGuard(win, restorers);
  context.hookTaskSeriesGuard(win, restorers);
  assert.equal(restorers.length, 1);
  const f = { mFilterProperties: {}, filterItems: l => ["gefiltert", ...l] };
  const ohne = { recurrenceInfo: {} }, kaputt = { kaputt: true }, gut = {};
  assert.deepEqual([...proto.getOccurrences.call(f, ohne)], ["gefiltert", ohne]);
  assert.deepEqual([...proto.getOccurrences.call(f, kaputt)], ["gefiltert", kaputt]);
  assert.deepEqual(proto.getOccurrences.call(f, gut), ["ausgedehnt", gut]);
  assert.equal(proto.getOccurrences.call({ filterItems: f.filterItems }, kaputt), null);
  restorers[0]();
  assert.equal(proto.getOccurrences, orig);
  assert.equal("__mcSeriesGuard" in proto, false);
});

const knoten = () => {
  const lauscher = {};
  return {
    lauscher, attrs: {},
    addEventListener(t, f) { lauscher[t] = f; },
    removeEventListener(t, f) { if (lauscher[t] == f) delete lauscher[t]; },
    setAttribute(k, v) { this.attrs[k] = v; },
    remove() { this.weg = true; },
  };
};
const aufgabe = (archiviert, extra = {}) => ({ isTodo: () => true, getProperty: () => (archiviert ? "1" : null), hashId: Math.random(), ...extra });

function aufgabenFenster(gewaehlt) {
  const menu = Object.assign(knoten(), { eintraege: [], append(x) { this.eintraege.push(x); } });
  const tree = Object.assign(knoten(), { selectedTasks: gewaehlt });
  const byId = { "taskitem-context-menu": menu, "calendar-task-tree": tree };
  const orig = item => item.passt !== false;
  const proto = { propertyFilter(item) { return orig(item); } };
  const propertyFilter = proto.propertyFilter;
  const win = {
    calFilter: { prototype: proto },
    document: { getElementById: id => byId[id] || null, createXULElement: () => knoten() },
    getSelectedTasks: () => gewaehlt,
  };
  return { win, menu, tree, proto, propertyFilter };
}

test("hookTaskArchive: Archivierte nur in der Ansicht „Archived“", () => {
  const { win, proto, propertyFilter } = aufgabenFenster([]);
  const restorers = [];
  context.hookTaskArchive(win, restorers);
  const filter = (item, mcArchived) => proto.propertyFilter.call({ mFilterProperties: { onfilter: { mcArchived } } }, item);
  assert.equal(filter(aufgabe(false)), true);
  assert.equal(filter(aufgabe(true)), false);
  assert.equal(filter(aufgabe(true), true), true);
  assert.equal(filter(aufgabe(true, { passt: false }), true), false);
  restorers[0]();
  assert.equal(proto.propertyFilter, propertyFilter);
});

test("hookTaskArchive: Menüeintrag „Archive“ bzw. „Unarchive“, ohne Auswahl versteckt, schreibgeschützt gesperrt", () => {
  const gewaehlt = [];
  const { win, menu } = aufgabenFenster(gewaehlt);
  context.hookTaskArchive(win, []);
  const [eintrag] = menu.eintraege;
  const zeige = (...tasks) => {
    gewaehlt.splice(0, gewaehlt.length, ...tasks);
    menu.lauscher.popupshowing({ target: menu });
  };
  zeige();
  assert.equal(eintrag.hidden, true);
  zeige(aufgabe(true), aufgabe(false));
  assert.equal(eintrag.attrs.label, "Archive");
  assert.equal(eintrag.disabled, false);
  zeige({ parentItem: aufgabe(true) }, aufgabe(true));
  assert.equal(eintrag.attrs.label, "Unarchive");
  zeige(aufgabe(false, { calendar: { readOnly: true } }));
  assert.equal(eintrag.disabled, true);
});

test("hookTaskArchive: Taste A archiviert die Auswahl, sonst bleibt die Taste frei; Abbau nimmt alles zurück", async () => {
  const gewaehlt = [];
  const { win, menu, tree } = aufgabenFenster(gewaehlt);
  const restorers = [];
  context.hookTaskArchive(win, restorers);
  let n = 0;
  const taste = key => {
    const e = { key, preventDefault: () => n++, stopPropagation() {} };
    tree.lauscher.keydown(e);
  };
  taste("a");
  assert.equal(n, 0);
  const geaendert = [];
  gewaehlt.push(aufgabe(false, { calendar: { modifyItem: async neu => geaendert.push(neu) },
    clone() { return { setProperty: (k, v) => ({ k, v }) }; } }));
  taste("x");
  assert.equal(n, 0);
  taste("a");
  await tick();
  assert.equal(n, 1);
  assert.equal(geaendert.length, 1);
  restorers[0]();
  assert.equal(tree.lauscher.keydown, undefined);
  assert.equal(menu.lauscher.popupshowing, undefined);
  assert.equal(menu.eintraege[0].weg, true);
  assert.equal("__mcArchiveTasks" in win, false);
});

test("hookTaskArchive: Eintrag steht hinter „Als erledigt“, sein Befehl archiviert; ohne Menü oder ohne Filter nichts", async () => {
  const geaendert = [];
  const t = aufgabe(false, { calendar: { modifyItem: async () => geaendert.push(1) }, clone: () => ({ setProperty() {} }) });
  const { win, menu, tree, proto, propertyFilter } = aufgabenFenster([t]);
  const hinter = [];
  const anker = { parentNode: menu, after: x => hinter.push(x) };
  const get = win.document.getElementById;
  win.document.getElementById = id => (id == "calendar-context-markcompleted" ? anker : get(id));
  context.hookTaskArchive(win, []);
  assert.deepEqual([hinter.length, menu.eintraege.length], [1, 0]);
  assert.equal(hinter[0].id, "mcTaskContextArchive");
  hinter[0].lauscher.command();
  await tick();
  assert.equal(geaendert.length, 1);
  await win.__mcArchiveTasks([t], true);
  assert.equal(geaendert.length, 2);
  let gestoppt = 0;
  tree.lauscher.keydown({ key: "a", preventDefault() {}, stopPropagation: () => gestoppt++ });
  assert.equal(gestoppt, 1);
  await tick();
  // schon gehängt: kein zweiter Filter darüber
  const einmal = proto.propertyFilter;
  context.hookTaskArchive(win, []);
  assert.equal(proto.propertyFilter, einmal);
  assert.notEqual(einmal, propertyFilter);
  const ohne = aufgabenFenster([]);
  ohne.win.document.getElementById = () => null;
  context.hookTaskArchive(ohne.win, []);
  assert.equal(ohne.proto.propertyFilter, ohne.propertyFilter);
});

test("openTaskLink: Webseiten im Standardbrowser, alles andere über den Protokolldienst ohne Herkunft", () => {
  const browser = [], protokoll = [];
  let main = { openLinkExternally: u => browser.push(u) };
  context.Services.wm.getMostRecentWindow = () => main;
  context.Services.io.newURI = u => `uri:${u}`;
  context.Ci = { nsIExternalProtocolService: "x" };
  context.Cc = { "@mozilla.org/uriloader/external-protocol-service;1": { getService: () => ({ loadURI: u => protokoll.push(u) }) } };
  context.openTaskLink("HTTPS://example.invalid/a");
  context.openTaskLink("mailto:a@example.invalid");
  main = null;
  context.openTaskLink("http://example.invalid/b");
  assert.deepEqual(browser, ["HTTPS://example.invalid/a"]);
  assert.deepEqual(protokoll, ["uri:mailto:a@example.invalid", "uri:http://example.invalid/b"]);
});

test("Aufgabenfenster: ein offenes kommt nach vorn; lädt die Seite nicht, gibt es keines und auch keinen Merker", async () => {
  const { context } = lade();
  const fenster = vm.runInContext("TASK_WINDOWS", context);
  const item = { calendar: { id: "k" }, hashId: "h" };
  let vorn = 0, offen = 0;
  const alt = { closed: false, focus: () => vorn++ };
  fenster.set("k:h", alt);
  assert.equal(await context.openTaskWindow({}, item), alt);
  assert.equal(vorn, 1);
  fenster.set("k:h", { closed: true });
  const nw = { closed: true, document: {} };
  const main = { openDialog: () => (offen++, nw), setTimeout: fn => fn() };
  assert.equal(await context.openTaskWindow(main, item), null);
  assert.equal(offen, 1);
  assert.equal(fenster.has("k:h"), false);
});
