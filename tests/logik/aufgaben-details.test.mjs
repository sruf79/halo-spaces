// Aufgabe in den Details ändern (hookTaskInfo in aufgabeninfo.js): Fälligkeit, Ganztägig, Wiederholung, Priorität,
// Kategorie, Status, Titel, Notiz und Löschen, bedient über die Zeilen selbst; dazu das Ziehen im Kanban (setStage in
// aufgabenkarten.js). Blick auf Datenverlust: nichts Getipptes, nichts Fremdes und keine vorige Änderung geht verloren.
// Nur erfundene Daten; alle Zeiten in einer Zone
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { lade } from "./lader.mjs";
import { fenster, el } from "./minidom.mjs";

// (nie DOM-Knoten oder Aufgaben selbst vergleichen: scheitert es, schreibt Node den ganzen verketteten Baum aus, mehrere GB)
const ruhe = async () => {
  for (let i = 0; i < 5; i++) {
    await new Promise(r => setImmediate(r));
  }
};
const ZONE = { tzid: "Z" };
const START = 1, ENDE = 2; // ALARM_RELATED_START, ALARM_RELATED_END

// Thunderbird-Datum, so weit die Details es brauchen
class Zeit {
  constructor(y = 1970, m = 0, d = 1, h = null, min = 0) {
    Object.assign(this, { isValid: true, isDate: h == null, timezone: ZONE });
    this.ms = Date.UTC(y, m, d, h ?? 0, min);
  }
  get year() { return new Date(this.ms).getUTCFullYear(); }
  get month() { return new Date(this.ms).getUTCMonth(); }
  get day() { return new Date(this.ms).getUTCDate(); }
  get hour() { return new Date(this.ms).getUTCHours(); }
  get minute() { return new Date(this.ms).getUTCMinutes(); }
  get second() { return 0; }
  resetTo(y, m, d, h, min, s) { this.ms = Date.UTC(y, m, d, h, min, s); }
  clone() { return Object.assign(new Zeit(), { ms: this.ms, isDate: this.isDate }); }
  getInTimezone() { return this.clone(); }
  compare(x) { return Math.sign(this.ms - x.ms); }
  subtractDate(x) { return { ms: this.ms - x.ms }; }
  addDuration(d) { this.ms += d.ms; }
  toString() { return new Date(this.ms).toISOString().slice(0, this.isDate ? 10 : 16); }
}
const text = dt => (dt ? String(dt) : null);

// Aufgabe wie CalTodo: isCompleted = false entfernt Status, Prozent und Datum; Text und HTML der Notiz sind eine Eigenschaft
class Aufgabe {
  constructor(werte) {
    Object.assign(this, { id: "1", title: "Milch", entryDate: null, dueDate: null, completedDate: null, status: null, percentComplete: 0,
      priority: 0, privacy: null, recurrenceInfo: null, recurrenceId: null, serie: null, notiz: { text: "", html: null },
      kategorien: [], erinnerungen: [], eigen: {} }, werte);
  }
  get hashId() { return `${this.id}#${this.recurrenceId || ""}`; }
  get parentItem() { return this.serie || this; }
  get recurrenceStartDate() { return this.entryDate || this.dueDate; }
  get isCompleted() { return !!this.completedDate || this.percentComplete == 100 || this.status == "COMPLETED"; }
  set isCompleted(an) {
    Object.assign(this, an ? { completedDate: new Zeit(2026, 11, 1, 8), percentComplete: 100, status: "COMPLETED" }
      : { completedDate: null, percentComplete: 0, status: null });
  }
  set descriptionText(t) { this.notiz = { text: t, html: null }; }
  set descriptionHTML(h) { this.notiz = { text: h.replace(/<[^>]*>/g, ""), html: h }; }
  isTodo() { return true; }
  getProperty(k) { return this.eigen[k] ?? null; }
  setProperty(k, v) { this.eigen[k] = v; }
  deleteProperty(k) { delete this.eigen[k]; }
  getCategories() { return [...this.kategorien]; }
  setCategories(k) { this.kategorien = [...k]; }
  getAlarms() { return [...this.erinnerungen]; }
  clearAlarms() { this.erinnerungen = []; }
  addAlarm(a) { this.erinnerungen.push(a); }
  getAttachments() { return []; }
  clone() {
    const k = new Aufgabe({ ...this, eigen: { ...this.eigen }, notiz: { ...this.notiz }, kategorien: [...this.kategorien],
      erinnerungen: [...this.erinnerungen] });
    k.recurrenceInfo = this.recurrenceInfo?.clone(k) || null;
    return k;
  }
}
// tägliche Serie mit geänderten und gestrichenen Vorkommen
class Serie {
  constructor(item, geaendert = new Map(), weg = new Set()) {
    Object.assign(this, { item, geaendert, weg });
  }
  clone(item = this.item) { return new Serie(item, new Map(this.geaendert), new Set(this.weg)); }
  getRecurrenceItems() {
    return [{ type: "DAILY", interval: 1, isNegative: false }, ...[...this.weg].map(ms => ({ isNegative: true,
      date: Object.assign(new Zeit(), { ms }) }))];
  }
  getOccurrenceFor(rid) {
    const da = this.geaendert.get(rid.ms);
    if (da) {
      return da;
    }
    const v = new Aufgabe({ ...this.item, recurrenceInfo: null, recurrenceId: rid, serie: this.item });
    const d = { ms: rid.ms - this.item.recurrenceStartDate.ms };
    for (const p of ["entryDate", "dueDate"]) {
      v[p] = v[p]?.clone() || null;
      v[p]?.addDuration(d);
    }
    return v;
  }
  removeOccurrenceAt(rid) { this.weg.add(rid.ms); }
}

// Kalender mit Thunderbirds Transaktion: ein geändertes Vorkommen landet in der frischen Serie; halt: Antwort des Servers steht aus
function kalender(id = "a") {
  const k = { id, name: `Liste ${id}`, stand: new Map(), fest: false, getProperty: () => null,
    getItem: async x => k.stand.get(x) || null,
    lege(werte) { const t = new Aufgabe({ calendar: k, ...werte }); k.stand.set(t.id, t); return t; } };
  return k;
}

// Details mit gewählter Aufgabe; solo: eigenes Fenster der Aufgabe
function details(gewaehlt, { solo = false, antwort = 1 } = {}) {
  const r = { tx: [], gefragt: 0, zu: 0, halt: null, lehnt: false, antwort, datum: null };
  const { context } = lade();
  const win = (r.win = fenster({ getComputedStyle: () => ({ boxSizing: "content-box" }), requestAnimationFrame: () => 0 }));
  const doc = win.document;
  const xul = doc.createXULElement;
  doc.createXULElement = name => Object.assign(xul(name), { openPopup() {}, hidePopup() {} });
  const html = doc.createElementNS;
  doc.createElementNS = (ns, name) => Object.assign(html(ns, name), { select() {} });
  const frame = el(doc, "iframe#calendar-task-details-description");
  const ndoc = (r.ndoc = Object.assign(fenster().document, { designMode: "off", execCommand() {}, queryCommandState: () => false,
    createRange: () => ({ selectNodeContents() {}, getBoundingClientRect: () => ({ height: 20 }) }) }));
  // (der Rahmen kennt Text und Markup nur als Zeichenkette; Formatierung: Selektor gegen die Elementnamen darin)
  let inhalt = "";
  Object.defineProperties(ndoc.body, {
    innerHTML: { get: () => inhalt, set: h => (inhalt = h) }, innerText: { get: () => inhalt.replace(/<[^>]*>/g, "") },
    querySelector: { value: s => {
      const namen = s.split(",").map(x => x.trim());
      return [...inhalt.matchAll(/<(\w+)/g)].some(m => namen.includes(m[1])) || null;
    } },
  });
  const rahmen = fenster();
  frame.contentDocument = ndoc;
  frame.contentWindow = Object.assign(rahmen, { focus() {} });
  r.verlasseNotiz = () => rahmen.rufe({ type: "blur" }, false);
  r.tree = el(doc, "div#calendar-task-tree");
  r.tree.currentTask = gewaehlt;
  const titel = el(doc, "div#calendar-task-details-title");
  doc.body.append(r.tree, el(doc, "div#calendar-task-details", {}, el(doc, "div#calendar-task-details-box", {}, titel),
    el(doc, "div#calendar-task-details-description-wrapper", {}, frame)), el(doc, "div#task-actions-toolbar"), el(doc, "div#mainPopupSet"));
  // Thunderbirds Anzeige: Titel und Notiz der gewählten Aufgabe
  const zeige = () => {
    const t = r.tree.currentTask;
    titel.replaceChildren(t?.title || "");
    inhalt = t ? t.notiz.html ?? t.notiz.text : "";
  };
  win.taskDetailsView = { onSelect: zeige };
  zeige();
  win.doTransaction = async (was, item, ziel, alt) => {
    r.tx.push(was);
    await r.halt;
    if (r.lehnt) {
      throw new Error("abgelehnt");
    }
    if (was == "delete") {
      ziel.stand.delete(item.id);
    } else if (item.recurrenceId) {
      const serie = item.serie.clone();
      serie.recurrenceInfo.geaendert.set(item.recurrenceId.ms, Object.assign(item, { serie }));
      ziel.stand.set(item.id, serie);
    } else {
      ziel.stand.set(item.id, item);
      if (alt && alt.calendar != ziel) {
        alt.calendar.stand.delete(alt.id);
      }
    }
  };
  const schreibbar = c => !c.fest;
  const cal = { acl: { isCalendarWritable: schreibbar, userCanModifyItem: t => schreibbar(t.calendar) },
    createDateTime: () => new Zeit(), createDuration: () => ({}), category: { fromPrefs: () => ["Arbeit", "Privat"] },
    manager: { getCalendars: () => [gewaehlt.calendar] },
    dtz: { defaultTimezone: ZONE, floating: ZONE, UTC: ZONE, now: () => new Zeit(2026, 11, 10, 9, 20), dateTimeToJsDate: d => new Date(d.ms) } };
  context.ChromeUtils.importESModule = () => ({ cal, CalAlarm: class {} });
  Object.assign(context.Ci, { calIAlarm: { ALARM_RELATED_START: START, ALARM_RELATED_END: ENDE } });
  context.openOccurrencePrompt = (_, rv) => (r.gefragt++, (rv.value = r.antwort));
  context.Services.prompt.confirm = () => true;
  // Datumsfeld und Monatskalender: nur die Verbindung zum Wert (io)
  context.inlineDateEdit = (_, io) => (r.datum = io, { box: el(doc, "span.datum"), commit() {}, pick() {}, segs: [1] });
  context.timeSegEdit = (_, io) => (r.uhrzeit = io, { box: el(doc, "span.zeit") });
  context.miniMonthPopover = () => ({ panel: Object.assign(el(doc, "panel"), { hidePopup() {} }), show() {} });
  r.abbau = [];
  context.hookTaskInfo(win, r.abbau, solo ? { tree: r.tree, close: () => r.zu++, reshow: zeige } : null);
  r.zeile = icon => doc.querySelector(`#mcTaskInfo .mc-ti-row[data-icon="${icon}"]`);
  // Zeile anklicken und im Menü den Eintrag wählen
  r.waehle = (icon, name) => {
    r.zeile(icon).feuere("click");
    const e = doc.querySelectorAll("#mcTaskInfoMenu menuitem").find(m => m.getAttribute("label") == name);
    assert.ok(e, `Eintrag ${name}`);
    assert.ok(!e.hasAttribute("disabled"), `${name} wählbar`);
    e.feuere("command");
  };
  // Datum eintippen und mit der Taste abschließen
  r.tippe = (icon, tag, uhrzeit = null, key = "Enter") => {
    r.zeile(icon).feuere("click");
    r.datum.set(new Date(...tag));
    uhrzeit && r.uhrzeit.set(uhrzeit);
    doc.querySelector(".mc-ti-dates").feuere("keydown", { key });
  };
  r.titel = (wert, key = "Enter") => {
    titel.feuere("click");
    const feld = titel.querySelector("input");
    assert.ok(feld, "Titelfeld offen");
    feld.value = wert;
    feld.feuere("keydown", { key });
  };
  r.titelzeile = titel;
  r.notiz = wert => {
    ndoc.body.feuere("click");
    assert.equal(ndoc.designMode, "on");
    inhalt = wert;
  };
  r.frisch = () => gewaehlt.calendar.stand.get(gewaehlt.id);
  return r;
}
const serie = (k, werte = {}) => {
  const t = k.lege({ entryDate: new Zeit(2026, 11, 7, 9), dueDate: new Zeit(2026, 11, 7, 10), ...werte });
  t.recurrenceInfo = new Serie(t);
  return t;
};
const am = (t, tag) => t.recurrenceInfo.getOccurrenceFor(new Zeit(2026, 11, tag, 9));

// ---- Fälligkeit und Ganztägig ----

test("Fälligkeit: Enter speichert Tag und Uhrzeit, Esc und ein unveränderter Wert speichern nichts; der Rest bleibt", async () => {
  const k = kalender(), d = details(k.lege({ dueDate: new Zeit(2026, 11, 10, 10), priority: 5, notiz: { text: "2 Liter", html: null },
    eigen: { LOCATION: "Markt", "X-FREMD": "1" } }));
  d.tippe("clock", [2026, 11, 15], [14, 30], "Escape");
  await ruhe();
  d.tippe("clock", [2026, 11, 10]);
  await ruhe();
  assert.deepEqual(d.tx, []);
  d.tippe("clock", [2026, 11, 15], [14, 30]);
  await ruhe();
  const t = d.frisch();
  assert.equal(text(t.dueDate), "2026-12-15T14:30");
  assert.deepEqual([t.priority, t.notiz.text, t.eigen], [5, "2 Liter", { LOCATION: "Markt", "X-FREMD": "1" }]);
});

test("Fälligkeit eines Vorkommens: „nur dieses“ lässt die Serie, „alle“ verschiebt sie um dieselbe Spanne, Abbrechen nichts", async () => {
  for (const [antwort, serienTag, vorkommen] of [[1, "2026-12-07T10:00", "2026-12-12T10:00"], [3, "2026-12-09T10:00", null], [0, "2026-12-07T10:00", null]]) {
    const k = kalender(), t = serie(k), d = details(am(t, 10), { antwort });
    d.tippe("clock", [2026, 11, 12]);
    await ruhe();
    assert.equal(d.gefragt, 1);
    assert.equal(text(d.frisch().dueDate), serienTag);
    assert.ok(d.frisch().recurrenceInfo);
    assert.equal(text(d.frisch().recurrenceInfo.geaendert.get(am(t, 10).recurrenceId.ms)?.dueDate), vorkommen);
    assert.equal(d.tx.length, antwort ? 1 : 0);
  }
});

test("Fälligkeit entfernen: die Aufgabe bleibt; an einer Serie ohne Start wird daraus eine einzelne Aufgabe", async () => {
  for (const wiederholt of [false, true]) {
    const k = kalender(), t = k.lege({ dueDate: new Zeit(2026, 11, 10, 10), notiz: { text: "2 Liter", html: null } });
    t.recurrenceInfo = wiederholt ? new Serie(t) : null;
    const d = details(t);
    d.zeile("clock").feuere("click");
    d.win.document.querySelector(".mc-ti-remove").feuere("click");
    await ruhe();
    assert.deepEqual([text(d.frisch().dueDate), !!d.frisch().recurrenceInfo, d.frisch().notiz.text], [null, false, "2 Liter"]);
  }
});

test("Fälligkeit entfernen: keine Erinnerung bleibt zurück, die sich auf die fehlende Fälligkeit bezieht (sie meldet sich nie)", async () => {
  const k = kalender(), d = details(k.lege({ entryDate: new Zeit(2026, 11, 10, 9), dueDate: new Zeit(2026, 11, 10, 10),
    erinnerungen: [{ action: "DISPLAY", related: ENDE, offset: { inSeconds: -3600 } }] }));
  d.zeile("clock").feuere("click");
  d.win.document.querySelector(".mc-ti-remove").feuere("click");
  await ruhe();
  assert.equal(text(d.frisch().dueDate), null);
  assert.deepEqual(d.frisch().erinnerungen.filter(a => a.related == ENDE), []);
});

test("Start entfernen: nur die Erinnerung zum Start geht mit, die zur Fälligkeit und die mit festem Zeitpunkt bleiben", async () => {
  const k = kalender(), d = details(k.lege({ entryDate: new Zeit(2026, 11, 10, 9), dueDate: new Zeit(2026, 11, 10, 10),
    erinnerungen: [START, ENDE, 0].map(related => ({ action: "DISPLAY", related, offset: { inSeconds: -3600 } })) }));
  d.zeile("calendar").feuere("click");
  d.win.document.querySelector(".mc-ti-remove").feuere("click");
  await ruhe();
  assert.deepEqual([text(d.frisch().entryDate), d.frisch().erinnerungen.map(a => a.related)], [null, [ENDE, 0]]);
});

test("Datum: lehnt der Server ab, steht wieder das alte da und lässt sich erneut ändern", async () => {
  const k = kalender(), d = details(k.lege({ dueDate: new Zeit(2026, 11, 10, 10) }));
  d.lehnt = true;
  d.tippe("clock", [2026, 11, 15]);
  await ruhe();
  assert.ok(!d.win.document.querySelector(".mc-ti-dates"), "kein totes Feld");
  d.lehnt = false;
  d.tippe("clock", [2026, 11, 15]);
  await ruhe();
  assert.equal(text(d.frisch().dueDate), "2026-12-15T10:00");
});

test("Start hinter die Fälligkeit gelegt: die Fälligkeit rückt mit", async () => {
  const k = kalender(), d = details(k.lege({ entryDate: new Zeit(2026, 11, 10, 9), dueDate: new Zeit(2026, 11, 10, 10) }));
  d.tippe("calendar", [2026, 11, 12]);
  await ruhe();
  assert.deepEqual([text(d.frisch().entryDate), text(d.frisch().dueDate)], ["2026-12-12T09:00", "2026-12-12T09:00"]);
});

test("Fälligkeit vor den Start gelegt: gespeichert wird nie eine Aufgabe, die vor ihrem Start fällig ist", async () => {
  const k = kalender(), d = details(k.lege({ entryDate: new Zeit(2026, 11, 10, 9), dueDate: new Zeit(2026, 11, 10, 10) }));
  d.tippe("clock", [2026, 11, 8]);
  await ruhe();
  const t = d.frisch();
  assert.ok(t.entryDate.compare(t.dueDate) <= 0, `${t.entryDate} bis ${t.dueDate}`);
});

test("Ganztägig: an und wieder aus behält die Tage; ohne Datum wird es heute fällig", async () => {
  const k = kalender(), d = details(k.lege({ entryDate: new Zeit(2026, 11, 11, 9), dueDate: new Zeit(2026, 11, 12, 10) }));
  const schalte = an => d.zeile("sun").querySelector("input").feuere("change", { target: { checked: an } });
  schalte(true);
  await ruhe();
  assert.deepEqual([text(d.frisch().entryDate), text(d.frisch().dueDate)], ["2026-12-11", "2026-12-12"]);
  schalte(false);
  await ruhe();
  assert.deepEqual([text(d.frisch().entryDate), text(d.frisch().dueDate)], ["2026-12-11T10:00", "2026-12-12T10:00"]);
  const ohne = details(kalender("b").lege({}));
  ohne.zeile("sun").querySelector("input").feuere("change", { target: { checked: true } });
  await ruhe();
  assert.equal(text(ohne.frisch().dueDate), "2026-12-10");
});

// ---- Wiederholung, Priorität, Kategorie, Status ----

test("Wiederholung „Never“: trifft ohne Rückfrage die ganze Serie, es bleibt eine Aufgabe mit Datum und Notiz", async () => {
  const k = kalender(), d = details(am(serie(k, { notiz: { text: "2 Liter", html: null } }), 10));
  d.waehle("repeat", "Never");
  await ruhe();
  const t = d.frisch();
  assert.deepEqual([d.gefragt, !!t.recurrenceInfo, text(t.dueDate), t.notiz.text], [0, false, "2026-12-07T10:00", "2 Liter"]);
});

test("Priorität, Kategorie und Fälligkeit kurz nacheinander bei langsamem Server: alle drei bleiben", async () => {
  const k = kalender(), d = details(k.lege({ dueDate: new Zeit(2026, 11, 10, 10), kategorien: ["Haus"] }));
  let weiter;
  d.halt = new Promise(r => (weiter = r));
  d.waehle("star", "High");
  d.waehle("tag", "Arbeit");
  d.tippe("clock", [2026, 11, 15]);
  await ruhe();
  assert.equal(d.tx.length, 1, "nacheinander");
  weiter();
  await ruhe();
  const t = d.frisch();
  assert.deepEqual([t.priority, t.kategorien, text(t.dueDate)], [1, ["Haus", "Arbeit"], "2026-12-15T10:00"]);
});

test("Priorität: was inzwischen von einem anderen Gerät kam, bleibt; inzwischen gelöscht wird nicht wiederbelebt", async () => {
  const k = kalender(), d = details(k.lege({}));
  k.lege({ title: "Hafermilch", notiz: { text: "vom Telefon", html: null } });
  d.waehle("star", "Low");
  await ruhe();
  assert.deepEqual([d.frisch().title, d.frisch().notiz.text, d.frisch().priority], ["Hafermilch", "vom Telefon", 9]);
  k.stand.clear();
  d.waehle("star", "High");
  await ruhe();
  assert.deepEqual([k.stand.size, d.tx.length], [0, 1]);
});

test("Status „Completed“ an einem Vorkommen: ohne Rückfrage nur dieses, die Serie bleibt offen", async () => {
  const k = kalender(), t = serie(k), v = am(t, 10), d = details(v);
  d.waehle("status", "Completed");
  await ruhe();
  assert.deepEqual([d.gefragt, d.frisch().isCompleted, d.frisch().recurrenceInfo.geaendert.size], [0, false, 1]);
  assert.equal(d.frisch().recurrenceInfo.geaendert.get(v.recurrenceId.ms).isCompleted, true);
});

test("Schreibgeschützte Liste: keine Zeile, kein Titel und keine Notiz ist bearbeitbar", async () => {
  const k = kalender();
  k.fest = true;
  const d = details(k.lege({ dueDate: new Zeit(2026, 11, 10, 10) }));
  for (const icon of ["clock", "repeat", "star", "status", "tag", "list"]) {
    d.zeile(icon).feuere("click");
  }
  d.titelzeile.feuere("click");
  d.ndoc.body.feuere("click");
  assert.ok(!d.win.document.querySelector("#mcTaskInfoMenu"));
  assert.ok(!d.datum);
  assert.ok(!d.titelzeile.querySelector("input"));
  assert.equal(d.ndoc.designMode, "off");
});

// ---- Titel und Notiz ----

test("Titel: beim Wechsel zu einer anderen Aufgabe wird das Getippte an der alten gespeichert", async () => {
  const k = kalender(), d = details(k.lege({})), andere = k.lege({ id: "2", title: "Brot" });
  d.titelzeile.feuere("click");
  d.titelzeile.querySelector("input").value = "Hafermilch";
  d.tree.currentTask = andere;
  d.win.taskDetailsView.onSelect();
  await ruhe();
  assert.deepEqual([k.stand.get("1").title, k.stand.get("2").title, d.titelzeile.textContent], ["Hafermilch", "Brot", "Brot"]);
});

test("Titel leer bestätigt: der alte Titel steht wieder da und bleibt bearbeitbar", async () => {
  const k = kalender(), d = details(k.lege({}));
  d.titel("  ");
  await ruhe();
  assert.deepEqual([d.frisch().title, d.tx.length], ["Milch", 0]);
  assert.ok(!d.titelzeile.querySelector("input"), "das leere Feld bleibt stehen");
});

test("Titel: lehnt der Server ab, lässt sich das Getippte noch einmal speichern", async () => {
  const k = kalender(), d = details(k.lege({}));
  d.lehnt = true;
  d.titel("Hafermilch");
  await ruhe();
  d.lehnt = false;
  // (Feld noch offen: Enter; Feld zu: neu öffnen und tippen)
  const feld = d.titelzeile.querySelector("input");
  feld ? feld.feuere("keydown", { key: "Enter" }) : d.titel("Hafermilch");
  await ruhe();
  assert.equal(d.frisch().title, "Hafermilch");
});

test("Notiz: Verlassen speichert Text als Text und Formatiertes als HTML, leer entfernt sie; unverändert nichts", async () => {
  for (const [wert, text, html] of [["3 Liter", "3 Liter", null], ["<b>3</b> Liter", "3 Liter", "<b>3</b> Liter"], ["", "", null]]) {
    const k = kalender(), d = details(k.lege({ notiz: { text: "2 Liter", html: null } }));
    d.notiz(wert);
    d.verlasseNotiz();
    d.win.weiter(0);
    await ruhe();
    assert.deepEqual(d.frisch().notiz, { text, html });
  }
  const d = details(kalender().lege({ notiz: { text: "2 Liter", html: null } }));
  d.notiz("2 Liter");
  d.verlasseNotiz();
  d.win.weiter(0);
  await ruhe();
  assert.deepEqual([d.tx, d.ndoc.designMode], [[], "off"]);
});

test("Notiz: beim Wechsel der Aufgabe landet das Getippte bei der alten, die neue behält ihre", async () => {
  const k = kalender(), d = details(k.lege({ notiz: { text: "2 Liter", html: null } }));
  const andere = k.lege({ id: "2", title: "Brot", notiz: { text: "Roggen", html: null } });
  d.notiz("3 Liter");
  d.verlasseNotiz();
  d.tree.currentTask = andere;
  d.win.taskDetailsView.onSelect();
  d.win.weiter(0);
  await ruhe();
  assert.deepEqual([k.stand.get("1").notiz.text, k.stand.get("2").notiz.text, d.tx.length], ["3 Liter", "Roggen", 1]);
});

test("Notiz: ein Abgleich derselben Aufgabe nimmt das Getippte nicht weg, und seine übrigen Werte bleiben", async () => {
  const k = kalender(), d = details(k.lege({ notiz: { text: "2 Liter", html: null } }));
  d.notiz("3 Liter");
  d.tree.currentTask = k.lege({ priority: 1, notiz: { text: "2 Liter", html: null } });
  d.win.taskDetailsView.onSelect();
  assert.equal(d.ndoc.body.innerHTML, "3 Liter");
  d.verlasseNotiz();
  d.win.weiter(0);
  await ruhe();
  assert.deepEqual([d.frisch().notiz.text, d.frisch().priority], ["3 Liter", 1]);
});

test("Notiz im eigenen Fenster: tippen und sofort schließen speichert, bei einem Vorkommen ohne Rückfrage nur dort", async () => {
  const k = kalender(), v = am(serie(k), 10), d = details(v, { solo: true });
  d.notiz("3 Liter");
  d.win.rufe({ type: "unload" }, false);
  await ruhe();
  assert.equal(d.gefragt, 0);
  assert.equal(d.frisch().notiz.text, "");
  assert.equal(d.frisch().recurrenceInfo.geaendert.get(v.recurrenceId.ms).notiz.text, "3 Liter");
});

test("Notiz mit Tabelle, Bild oder Durchgestrichenem: ein Wort ändern macht daraus keinen reinen Text", async () => {
  for (const html of ["<table><tr><td>2</td></tr></table>", "<img src=\"cid:1\">2", "<s>2</s>"]) {
    const k = kalender(), d = details(k.lege({ notiz: { text: "2", html } }));
    d.notiz(html.replace("2", "3"));
    d.verlasseNotiz();
    d.win.weiter(0);
    await ruhe();
    assert.equal(d.frisch().notiz.text, "3");
    assert.equal(d.frisch().notiz.html, html.replace("2", "3"));
  }
});

test("Notiz: bleibt nur ein Bild ohne Text übrig, bleibt das Bild", async () => {
  const k = kalender(), d = details(k.lege({ notiz: { text: "2", html: "<img src=\"cid:1\">2" } }));
  d.notiz("<img src=\"cid:1\">");
  d.verlasseNotiz();
  d.win.weiter(0);
  await ruhe();
  assert.equal(d.frisch().notiz.html, "<img src=\"cid:1\">");
});

// ---- Löschen und Ziehen ----

const loesche = async d => {
  d.win.document.getElementById("mcTaskMore").feuere("command");
  d.win.document.querySelectorAll("#mcTaskMoreMenu menuitem").find(m => m.getAttribute("label") == "Delete Task").feuere("command");
  await ruhe();
};

test("„nur dieses“ löschen: das Vorkommen fehlt, erledigte andere bleiben erledigt", async () => {
  const k = kalender(), t = serie(k), fertig = am(t, 9), v = am(t, 10);
  fertig.isCompleted = true;
  t.recurrenceInfo.geaendert.set(fertig.recurrenceId.ms, fertig);
  const d = details(v, { solo: true });
  await loesche(d);
  const info = d.frisch().recurrenceInfo;
  assert.deepEqual([[...info.weg], info.geaendert.get(fertig.recurrenceId.ms).isCompleted, d.zu], [[v.recurrenceId.ms], true, 1]);
});

test("„nur dieses“ löschen, solange eine Änderung an der Serie noch gespeichert wird: die Änderung bleibt", async () => {
  const k = kalender(), v = am(serie(k), 10), d = details(v, { solo: true, antwort: 3 });
  let weiter;
  d.halt = new Promise(r => (weiter = r));
  d.titel("Hafermilch"); // (alle Vorkommen)
  await ruhe();
  d.antwort = 1;
  await loesche(d);
  weiter();
  await ruhe();
  assert.ok(d.frisch().recurrenceInfo.weg.has(v.recurrenceId.ms), "Vorkommen gelöscht");
  assert.equal(d.zu, 1);
  assert.equal(d.frisch().title, "Hafermilch");
});

test("Kanban: Karte in eine andere Spalte ziehen ändert nur den Zustand, auf frischem Stand; gleiche Spalte und Schreibschutz nichts", async () => {
  const src = readFileSync(new URL("../../extension/api/aufgabenkarten.js", import.meta.url), "utf8");
  const m = /\n {2}const setStage = (async \(task, k\) => \{\n[\s\S]*?\n {2}\});\n/.exec(src);
  assert.ok(m, "setStage in aufgabenkarten.js");
  const { context } = lade();
  const k = kalender(), karte = k.lege({ priority: 1 }), tx = [];
  const win = { doTransaction: async (was, item) => (tx.push(was), k.stand.set(item.id, item)) };
  const cal = { acl: { isCalendarWritable: c => !c.fest, userCanModifyItem: () => true } };
  const setStage = vm.runInContext(`((win, cal, stageOf) => ${m[1]})`, context)(win, cal, context.taskStage);
  k.lege({ priority: 1, title: "Hafermilch", notiz: { text: "vom Telefon", html: null } });
  await setStage(karte, 0);
  assert.deepEqual(tx, []);
  await setStage(karte, 2);
  const t = k.stand.get("1");
  assert.deepEqual([t.isCompleted, t.title, t.notiz.text, t.priority], [true, "Hafermilch", "vom Telefon", 1]);
  await setStage(t, 1);
  assert.deepEqual([k.stand.get("1").isCompleted, k.stand.get("1").status, k.stand.get("1").percentComplete], [false, "IN-PROCESS", 50]);
  k.fest = true;
  await setStage(k.stand.get("1"), 2);
  assert.equal(tx.length, 2);
});
