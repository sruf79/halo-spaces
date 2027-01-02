// Umschalter „Event | Task“ im neuen Termin-Dialog (addTypeSwitch): was beim Wechsel in die andere Art mitgeht
import { test } from "node:test";
import assert from "node:assert/strict";
import { lade } from "./lader.mjs";
import { dokument, el } from "./dom-attrappe.mjs";

const datum = tag => ({ tag, clone() { return datum(tag); }, compare(o) { return Math.sign(tag - o.tag); } });

function dialog({ art = "event", saved = null, neu = true } = {}) {
  const { context } = lade();
  context.log = () => {};
  class Item {
    constructor() {
      Object.assign(this, { alarme: ["vorgabe"], teilnehmer: [], anhaenge: [], props: {} });
    }
    setProperty(k, v) { this.props[k] = v; }
    addAttendee(a) { this.teilnehmer.push(a.name); }
    addAlarm(a) { this.alarme.push(a.related); }
    clearAlarms() { this.alarme = []; }
    setCategories(c) { this.kategorien = c; }
    addAttachment(a) { this.anhaenge.push(a.name); }
    isEvent() { return false; }
    isTodo() { return false; }
  }
  class CalEvent extends Item { isEvent() { return true; } }
  class CalTodo extends Item { isTodo() { return true; } }
  context.ChromeUtils.importESModule = n => (n.includes("CalTodo") ? { CalTodo } : { CalEvent });
  context.Ci.calIAlarm = { ALARM_RELATED_START: "start", ALARM_RELATED_END: "ende" };
  const erstellt = [], getan = [];
  const main = {
    setDefaultItemValues(item, kal, _n, a, b) { item.werte = [a?.tag ?? null, b?.tag ?? null]; },
    setTimeout: fn => fn(),
    createTodoWithDialog: (...a) => erstellt.push(["task", ...a]),
    createEventWithDialog: (...a) => erstellt.push(["event", ...a]),
  };
  context.Services.wm.getMostRecentWindow = () => main;
  const iframe = el("iframe"), body = el("body");
  body.append(iframe);
  const doc = dokument({ "calendar-item-panel-iframe": iframe });
  doc.getElementById = id => (id == "calendar-item-panel-iframe" ? iframe : body.children.find(c => c.id == id) ?? null);
  const dlg = el("window", {
    document: doc, location: { href: "chrome://calendar/content/calendar-event-dialog.xhtml" },
    close: () => getan.push("zu"), requestAnimationFrame: fn => fn(), resizeBy: (x, y) => getan.push(y),
    getComputedStyle: () => ({ marginTop: "4px", marginBottom: "6px" }),
  });
  doc.createElementNS = (ns, tag) => el(tag, { getBoundingClientRect: () => ({ height: 27.5 }) });
  const iw = {
    parent: dlg, mode: neu ? "new" : "modify", calendarItem: { isEvent: () => art == "event", calendar: "kal" },
    document: dokument({ "item-title": { value: "Zahnarzt" } }), gStartTime: datum(5), gEndTime: datum(6), gConfirmCancel: true,
    saveItem: () => saved,
  };
  context.addTypeSwitch(iw);
  const seg = () => body.children.find(c => c.id == "mcTypeSwitch");
  return { context, iw, doc, seg, body, erstellt, getan };
}

const stand = (felder, extra = {}) => ({
  ...felder,
  getProperty: k => (k == "LOCATION" ? "Wien" : null),
  descriptionText: "n", descriptionHTML: "<p>n</p>",
  organizer: { clone: () => "org" },
  getAttendees: () => [{ clone: () => ({ name: "anna" }) }],
  getAlarms: () => [{ clone: () => ({ related: "start" }) }, { clone: () => ({ related: "ende" }) }],
  getCategories: () => ["arbeit"],
  getAttachments: () => [{ clone: () => ({ name: "a.pdf" }) }],
  ...extra,
});

test("Umschalter: nur im neuen Dialog, einmal, über dem Formular; Fenster wächst um seine Höhe", () => {
  assert.equal(dialog({ neu: false }).seg(), undefined);
  const h = dialog();
  h.context.addTypeSwitch(h.iw);
  assert.equal(h.body.children.length, 2);
  assert.ok(h.body.children[0] === h.seg());
  assert.deepEqual(h.seg().children.map(b => [b.textContent, b.hasAttribute("selected")]), [["Event", true], ["Task", false]]);
  assert.deepEqual(h.getan, [38]);
  h.seg().children[0].fire("click");
  assert.deepEqual(h.erstellt, []);
});

test("Termin › Aufgabe: Fälligkeit ist der Beginn; Titel, Ort, Notiz und das Übrige gehen mit, Erinnerung am Ende", () => {
  const h = dialog({ saved: stand({ startDate: datum(3), endDate: datum(4) }) });
  h.seg().children[1].fire("click");
  assert.equal(h.iw.gConfirmCancel, false);
  assert.ok(h.getan.includes("zu"));
  const [art, kal, due, titel, item] = h.erstellt[0];
  assert.deepEqual([art, kal, due.tag, titel], ["task", "kal", 3, "Zahnarzt"]);
  assert.deepEqual([item.title, item.props.LOCATION, item.descriptionHTML, item.organizer], ["Zahnarzt", "Wien", "<p>n</p>", "org"]);
  assert.deepEqual([item.teilnehmer, item.kategorien, item.anhaenge], [["anna"], ["arbeit"], ["a.pdf"]]);
  assert.deepEqual(item.alarme, ["ende", "ende"]);
});

test("Aufgabe › Termin: mit Start bleiben die Erinnerungen am Ende, ohne Start wandern sie an den Beginn", () => {
  const lauf = felder => {
    const h = dialog({ art: "task", saved: stand(felder) });
    h.seg().children[0].fire("click");
    const [art, , , , , item] = h.erstellt[0];
    assert.equal(art, "event");
    return item.alarme;
  };
  assert.deepEqual(lauf({ entryDate: datum(1), dueDate: datum(2) }), ["start", "ende"]);
  assert.deepEqual(lauf({ dueDate: datum(2) }), ["start", "start"]);
});

test("Ohne lesbaren Stand: Zeiten aus dem Dialog, Vorgaben bleiben", () => {
  const h = dialog({ art: "task" });
  h.seg().children[0].fire("click");
  const [art, , start, ende, , item] = h.erstellt[0];
  assert.deepEqual([art, start.tag, ende.tag, item.alarme], ["event", 5, 6, ["vorgabe"]]);
});

test("Termin › Aufgabe: ein Start nach der Fälligkeit wird auf die Fälligkeit zurückgesetzt", () => {
  const h = dialog({ saved: stand({ startDate: datum(3) }) });
  h.context.Services.wm.getMostRecentWindow().setDefaultItemValues = item => Object.assign(item, { entryDate: datum(9), dueDate: datum(3) });
  h.seg().children[1].fire("click");
  assert.equal(h.erstellt[0][4].entryDate.tag, 3);
});
