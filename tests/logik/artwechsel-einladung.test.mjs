// Umschalter „Event | Task“ im neuen Termin-Dialog (addTypeSwitch): Einladungen und Sichtbarkeit.
// Thunderbird blendet Teilnehmer und „Notify attendees“ bei Aufgaben aus, verschickt Einladungen aber auch für sie
// (CalItipMessageSender fragt nur X-MOZ-SEND-INVITATIONS): nichts davon darf unsichtbar passieren.
import { test } from "node:test";
import assert from "node:assert/strict";
import { lade } from "./lader.mjs";
import { fenster, el } from "./minidom.mjs";
import { bekannterFehler } from "./bekannt.mjs";

class Eintrag {
  constructor() { Object.assign(this, { props: new Map(), gaeste: [], organizer: null, fest: false }); }
  setProperty(k, v) { this.props.set(k, v); }
  getProperty(k) { return this.props.get(k) ?? null; }
  hasProperty(k) { return this.props.has(k); }
  deleteProperty(k) { this.props.delete(k); }
  addAttendee(a) { this.#offen(); this.gaeste.push(a); }
  getAttendees() { return [...this.gaeste]; }
  removeAllAttendees() { this.#offen(); this.gaeste = []; }
  getAlarms() { return []; }
  getCategories() { return []; }
  getAttachments() { return []; }
  isEvent() { return this.art == "event"; }
  isTodo() { return this.art == "task"; }
  makeImmutable() { this.fest = true; }
  #offen() { if (this.fest) throw new Error("unveränderlich"); }
  clone() {
    const n = new this.constructor();
    n.props = new Map(this.props);
    n.gaeste = [...this.gaeste];
    n.organizer = this.organizer;
    return n;
  }
}
class CalEvent extends Eintrag { art = "event"; }
class CalTodo extends Eintrag { art = "task"; }
const person = id => ({ id, clone() { return person(id); } });

// Dialog mit dem Eintrag; gibt zurück, was „Event“/„Task“ öffnet und was Speichern an Thunderbird übergibt
function dialog(item) {
  const h = lade();
  h.context.ChromeUtils.importESModule = n => (n.includes("CalTodo") ? { CalTodo } : { CalEvent });
  h.context.Ci.calIItipItem = { AUTO: 2, NONE: 0 };
  const geoeffnet = [], gespeichert = [];
  const main = { setDefaultItemValues() {}, setTimeout: fn => fn(),
    createTodoWithDialog: (_k, _d, _t, todo) => geoeffnet.push(todo), createEventWithDialog: (_k, _s, _e, _t, event) => geoeffnet.push(event) };
  h.context.Services.wm.getMostRecentWindow = () => main;
  const dlg = fenster({ location: { href: "chrome://calendar/content/calendar-event-dialog.xhtml" }, close() {}, resizeBy() {},
    requestAnimationFrame() {} });
  dlg.document.body.append(el(dlg.document, "iframe#calendar-item-panel-iframe"));
  const iw = Object.assign(fenster(), { mode: "new", calendarItem: item, saveItem: () => item.clone(), parent: dlg,
    onAcceptCallback: (...a) => gespeichert.push(a) });
  h.context.addTypeSwitch(iw);
  return {
    wechsle() {
      const [termin, aufgabe] = dlg.document.getElementById("mcTypeSwitch").children;
      (item.isEvent() ? aufgabe : termin).feuere("click");
      return geoeffnet.at(-1);
    },
    // wie Thunderbirds onCommandSave
    speichere() {
      const s = iw.saveItem();
      s.makeImmutable();
      iw.onAcceptCallback(s, "kal", item, null, { responseMode: 2 });
      const [neu, , , , antwort] = gespeichert.at(-1);
      return { neu, antwort };
    },
  };
}
const termin = (props = {}, gaeste = ["mailto:anna@example.invalid"]) => {
  const t = new CalEvent();
  t.organizer = gaeste.length ? person("mailto:halo@example.invalid") : null;
  gaeste.forEach(g => t.addAttendee(person(g)));
  Object.entries(props).forEach(([k, v]) => t.setProperty(k, v));
  return t;
};

bekannterFehler("Termin mit Teilnehmern auf „Task“ umgeschaltet und gesichert: niemand wird eingeladen", () => {
  const aufgabe = dialog(termin({ "X-MOZ-SEND-INVITATIONS": "TRUE" })).wechsle();
  const { neu, antwort } = dialog(aufgabe).speichere();
  assert.equal(neu.getAttendees().length, 0);
  assert.equal(neu.organizer, null);
  assert.equal(antwort.responseMode, 0);
});

test("Termin › Aufgabe › Termin: die Teilnehmer sind wieder da und werden eingeladen", () => {
  const zurueck = dialog(dialog(termin()).wechsle()).wechsle();
  assert.deepEqual(zurueck.getAttendees().map(a => a.id), ["mailto:anna@example.invalid"]);
  const { neu, antwort } = dialog(zurueck).speichere();
  assert.equal(neu.getAttendees().length, 1);
  assert.equal(antwort.responseMode, 2);
});

bekannterFehler("Termin › Aufgabe › Termin: „Notify attendees“ aus, getrennte Einladung und Gegenvorschlag bleiben wie gewählt", () => {
  const wahl = { "X-MOZ-SEND-INVITATIONS": "FALSE", "X-MOZ-SEND-INVITATIONS-UNDISCLOSED": "TRUE", "X-MICROSOFT-DISALLOW-COUNTER": "TRUE" };
  const zurueck = dialog(dialog(termin(wahl)).wechsle()).wechsle();
  assert.deepEqual(Object.fromEntries(zurueck.props), wahl);
});

bekannterFehler("Umschalten behält „Private“ und die Priorität", () => {
  const aufgabe = dialog(termin({ CLASS: "PRIVATE", PRIORITY: 1 }, [])).wechsle();
  assert.deepEqual([aufgabe.getProperty("CLASS"), aufgabe.getProperty("PRIORITY")], ["PRIVATE", 1]);
});

test("Umschalten ohne diese Angaben setzt keine; eine Aufgabe ohne Teilnehmer wird unverändert gesichert", () => {
  const aufgabe = dialog(termin({}, [])).wechsle();
  assert.equal(aufgabe.props.size, 0);
  const { neu, antwort } = dialog(aufgabe).speichere();
  assert.equal(neu.fest, true);
  assert.equal(antwort.responseMode, 2);
});
