// Mailkarten: Geburtstagskalender, Entfernen beim Deinstallieren, Anhalten der Suche beim Scrollen
import { test } from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { lade } from "./lader.mjs";
import { el } from "./dom-attrappe.mjs";

const neu = () => {
  const g = lade();
  const m = Object.create(vm.runInContext("CardEnhancer", g.context).prototype);
  m.auf = [];
  m.addWinRestorer = (win, f) => m.auf.push(f);
  return { g, c: g.context, m };
};
const j = x => JSON.parse(JSON.stringify(x));

function kalender({ buecher = [], pref } = {}) {
  const { g, c, m } = neu();
  const BDAY = vm.runInContext("BDAY_PREF", c), CAL = vm.runInContext("BDAY_CAL_PREF", c);
  if (pref !== undefined) {
    g.prefs.set(BDAY, pref);
  }
  c.Ci = { calICalendar: { ITEM_FILTER_ALL_ITEMS: 0 } };
  const alt = [{ id: "alt" }];
  const kal = new Map();
  const log = [];
  const macheKalender = id => ({ id, props: {}, items: [...alt], setProperty(k, v) { this.props[k] = v; }, deleteProperty: k => log.push(["weg-prop", k]),
    getItemsAsArray: async function () { return [...this.items]; }, deleteItem: async function (i) { assert.equal(this.readOnly, false); this.items.splice(this.items.indexOf(i), 1); },
    addItem: async function (e) { assert.equal(this.readOnly, false); this.items.push(e); } });
  const cal = {
    manager: { getCalendarById: id => kal.get(id) ?? null, createCalendar: () => macheKalender("neu"), registerCalendar: k => (kal.set(k.id, k), log.push(["an", k.id])),
      unregisterCalendar: k => (kal.delete(k.id), log.push(["ab", k.id])) },
    view: { getCompositeCalendar: w => ({ removeCalendar: k => { if (w.zu) { throw new Error("zu"); } log.push(["aus", w.name]); } }) },
    createDateTime: () => ({ resetTo(y, mo, d) { this.y = y; this.m = mo; this.day = d; }, clone() { return Object.assign({}, this); } }),
    createRecurrenceRule: () => ({ teile: {}, setComponent(k, v) { this.teile[k] = v; } }),
    dtz: { floating: "f" },
  };
  c.ChromeUtils.importESModule = name => {
    if (name.includes("calUtils")) return { cal };
    if (name.includes("CalEvent")) return { CalEvent: class { constructor() { this.props = {}; } setProperty(k, v) { this.props[k] = v; } } };
    return { CalRecurrenceInfo: class { constructor() { this.regeln = []; } appendRecurrenceItem(r) { this.regeln.push(r); } } };
  };
  c.MailServices = { ab: { directories: buecher } };
  c.Services.wm.getEnumerator = () => [{ name: "w1" }, { name: "w2", zu: true }];
  return { g, c, m, kal, log, cal, BDAY, CAL };
}
const karte = (name, bday, extra = {}) => ({ displayName: name, vCardProperties: { getFirstEntry: () => (bday ? { value: bday, params: extra.params } : null) }, ...extra });
const buch = (cards, extra = {}) => ({ childCards: cards, ...extra });

test("birthdayCalendar: einmal angelegt, rot und ohne Erinnerungen, Kennung gemerkt; danach derselbe", () => {
  const k = kalender();
  const a = k.m.birthdayCalendar();
  assert.equal(a.name, "Birthdays");
  assert.deepEqual(a.props, { color: "#FF2D55", suppressAlarms: true });
  assert.equal(k.g.prefs.get(k.CAL), "neu");
  assert.equal(k.m.birthdayCalendar(), a);
  assert.equal(k.log.filter(l => l[0] == "an").length, 1);
});

test("syncBirthdays: je Person ein jährlicher Ganztagstermin, Jahr aus dem Doppel, ohne Listen, LDAP und Karten ohne Datum", async () => {
  const k = kalender({ buecher: [
    buch([
      karte("Anna", "--0301"), karte("anna", "1980-03-01"), karte("Bo", "1604-05-06"), karte("Cy", "20000229"), karte("Ed", "2000-02-27"),
      karte("Di", "1990-07-08", { params: { "x-apple-omit-year": "1990" } }), karte("Liste", "1990-01-01", { isMailList: true }),
      karte("Ohne", ""), karte("Kaputt", "bald"), karte("", "1990-01-01", { primaryEmail: "nur@x.org" }), karte("", "1990-01-01"),
      { displayName: "Wirft", vCardProperties: { getFirstEntry: () => { throw new Error("x"); } } },
    ]),
    buch([karte("Fern", "1990-01-01")], { isRemote: true }),
    { get childCards() { throw new Error("x"); } },
  ] });
  await k.m.syncBirthdays();
  const cal = k.kal.get("neu");
  assert.equal(cal.readOnly, true);
  const e = Object.fromEntries(cal.items.map(x => [x.title, x]));
  assert.deepEqual(Object.keys(e).sort(), ["Bo’s Birthday", "Cy’s Birthday", "Di’s Birthday", "Ed’s Birthday", "anna’s Birthday", "nur@x.org’s Birthday"]);
  assert.equal(e["anna’s Birthday"].props.DESCRIPTION, "Born 1980");
  assert.equal(e["Bo’s Birthday"].props.DESCRIPTION, undefined);
  assert.equal(e["Di’s Birthday"].props.DESCRIPTION, undefined);
  assert.equal(e["Bo’s Birthday"].startDate.y, 2000);
  assert.deepEqual([e["Bo’s Birthday"].startDate.m, e["Bo’s Birthday"].startDate.day, e["Bo’s Birthday"].endDate.day], [4, 6, 7]);
  assert.equal(e["Bo’s Birthday"].startDate.isDate, true);
  assert.equal(e["Bo’s Birthday"].props.TRANSP, "TRANSPARENT");
  const regel = x => x.recurrenceInfo.regeln[0];
  assert.deepEqual([regel(e["Cy’s Birthday"]).type, j(regel(e["Cy’s Birthday"]).teile)], ["YEARLY", { BYMONTH: [2], BYMONTHDAY: [-1] }]);
  assert.deepEqual(j(regel(e["Bo’s Birthday"]).teile), {});
  assert.deepEqual(j(regel(e["Ed’s Birthday"]).teile), {});
  assert.ok(!k.log.some(l => l[0] == "aus"));
});

test("syncBirthdays: die frühere Aus-Option blendet den Kalender einmal aus und wird gelöscht; Fehler lässt ihn schreibgeschützt", async () => {
  const k = kalender({ pref: false });
  await k.m.syncBirthdays();
  assert.deepEqual(k.log.filter(l => l[0] != "an"), [["aus", "w1"], ["weg-prop", "calendar-main-in-composite"]]);
  assert.equal(k.g.prefs.has(k.BDAY), false);
  const an = kalender({ pref: true });
  await an.m.syncBirthdays();
  assert.ok(!an.log.some(l => l[0] == "aus"));
  const f = kalender({ buecher: [buch([karte("A", "1990-01-01")])] });
  const cal = f.m.birthdayCalendar();
  cal.addItem = async () => { throw new Error("voll"); };
  await assert.rejects(f.m.syncBirthdays(), /voll/);
  assert.equal(cal.readOnly, true);
});

test("Entfernen: Kalender und Kennung weg; Suchordner samt Kontoordnern gelöscht und gesichert", () => {
  const k = kalender();
  k.m.birthdayCalendar();
  k.m.removeBirthdayCalendar();
  assert.equal(k.kal.size, 0);
  assert.equal(k.g.prefs.has(k.CAL), false);
  const { c, m } = neu();
  const weg = [];
  const ordner = n => ({ n, parent: { propagateDelete: (f, tief) => weg.push([f.n, tief]) } });
  m.searchFolder = create => (assert.equal(create, false), ordner("such"));
  m.starredFolder = () => null;
  m.scheduledFolder = () => ordner("plan");
  m.accountStarredFolders = () => [ordner("k1"), ordner("k2")];
  let gesichert = 0, ab = 0;
  c.MailServices = { accounts: { saveVirtualFolders: () => gesichert++ } };
  m.cancelAttachmentQuery = () => ab++;
  m.searchRun = {};
  m.removeSearchFolder();
  assert.deepEqual(weg, [["such", true], ["plan", true], ["k1", true], ["k2", true]]);
  assert.deepEqual([gesichert, ab, m.searchRun], [1, 1, null]);
});

function pause({ suche = true, wurf = false } = {}) {
  const { m } = neu();
  m.searchPausers = new Set();
  const rufe = [];
  const session = { pauseSearch: () => { if (wurf) { throw new Error("x"); } rufe.push("halt"); }, resumeSearch: () => rufe.push("weiter") };
  const tree = el("tree");
  const uhr = new Map();
  let n = 0;
  const win = el("window", { threadTree: tree, document: el("doc"), gViewWrapper: { searching: suche, search: { session } },
    setTimeout: f => (uhr.set(++n, f), n), clearTimeout: id => uhr.delete(id) });
  m.hookSearchPause(win);
  return { m, win, tree, rufe, uhr };
}

test("Beim Scrollen hält die laufende Suche, nach Ruhe läuft sie weiter; einmal Halt je Ruck", () => {
  const p = pause();
  p.tree.fire("scroll");
  p.tree.fire("wheel");
  assert.deepEqual(p.rufe, ["halt"]);
  assert.equal(p.uhr.size, 1);
  [...p.uhr.values()][0]();
  assert.deepEqual(p.rufe, ["halt", "weiter"]);
  p.win.document.fire("scroll", { target: { id: "anderes" } });
  assert.deepEqual(p.rufe, ["halt", "weiter"]);
  p.win.document.fire("scroll", { target: { id: "mcConversation" } });
  assert.deepEqual(p.rufe, ["halt", "weiter", "halt"]);
});

test("Ohne laufende Suche oder ohne Anhalten passiert nichts; Aufräumen setzt eine angehaltene fort", () => {
  for (const opt of [{ suche: false }, { wurf: true }]) {
    const p = pause(opt);
    p.tree.fire("scroll");
    assert.equal(p.uhr.size, 0);
  }
  const p = pause();
  p.tree.fire("scroll");
  p.m.auf.forEach(f => f());
  assert.deepEqual(p.rufe, ["halt", "weiter"]);
  assert.equal(p.tree.listeners.length, 0);
  assert.equal(p.win.document.listeners.length, 0);
  assert.equal(p.m.searchPausers.size, 0);
  const zu = pause();
  zu.win.fire("unload");
  assert.equal(zu.m.searchPausers.size, 0);
});

test("Scrollen in einer Mail hält die Suchen aller Ansichten; je Mailansicht einmal", () => {
  const { m } = neu();
  let halt = 0;
  m.searchPausers = new Set([() => halt++, () => halt++]);
  const pane = el("browser");
  const doc = { getElementById: () => pane, defaultView: {} };
  m.hookMessageSearchPause(doc);
  m.hookMessageSearchPause(doc);
  assert.equal(pane.listeners.length, 2);
  pane.fire("scroll");
  pane.fire("wheel");
  assert.equal(halt, 4);
  m.auf.forEach(f => f());
  assert.equal(pane.listeners.length, 0);
  assert.equal(pane.__mcSearchPause, undefined);
  m.hookMessageSearchPause({ getElementById: () => null });
  assert.equal(m.auf.length, 1);
});
