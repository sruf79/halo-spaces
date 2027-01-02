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

// Markup als kleiner Baum (Elemente mit "…"-Attributen und Text) und zurück, für Thunderbirds Filter und Anzeige
const baue = html => {
  const doc = fenster().document, wurzel = el(doc, "body");
  let hier = wurzel;
  for (const [, zu, name, attrs, roh] of html.matchAll(/<(\/?)(\w+)((?:\s+[\w-]+="[^"]*")*)\s*>|([^<]+)/g)) {
    if (roh) {
      hier.append(roh);
    } else if (zu) {
      hier = hier.parentNode;
    } else {
      const e = el(doc, name, Object.fromEntries([...attrs.matchAll(/([\w-]+)="([^"]*)"/g)].map(m => [m[1], m[2]])));
      hier.append(e);
      hier = name == "img" ? hier : e;
    }
  }
  return Object.defineProperty(wurzel, "innerHTML", { get: () => wurzel.childNodes.map(markup).join("") });
};
const markup = k => (typeof k == "string" ? k : k.nodeType == 3 ? k.data : k.localName == "body" ? k.innerHTML
  : `<${k.localName}${[...k.attrs].map(([n, v]) => ` ${n}="${v}"`).join("")}>${k.localName == "img" ? "" : `${k.childNodes.map(markup).join("")}</${k.localName}>`}`);
// wie textToHtmlDocumentFragment: wirft Bilder (SanitizerDropMedia) und Stile hinaus
const gereinigt = html => html.replace(/<img\b[^>]*>/g, "").replace(/ (style|on\w+)="[^"]*"/g, "");

// Aufgabe wie CalTodo: isCompleted = false entfernt Status, Prozent und Datum; Text und HTML der Notiz sind eine Eigenschaft
class Aufgabe {
  constructor(werte) {
    Object.assign(this, { id: "1", title: "Milch", entryDate: null, dueDate: null, completedDate: null, status: null, percentComplete: 0,
      priority: 0, privacy: null, recurrenceInfo: null, recurrenceId: null, serie: null, notiz: { text: "", html: null },
      kategorien: [], erinnerungen: [], eigen: {} }, werte);
  }
  // (wie calItemBase: der Kalender gehört dazu, nach „Move to List“ ist es eine andere)
  get hashId() { return `${this.id}#${this.recurrenceId || ""}#${this.calendar?.id || ""}`; }
  get parentItem() { return this.serie || this; }
  get recurrenceStartDate() { return this.entryDate || this.dueDate; }
  get isCompleted() { return !!this.completedDate || this.percentComplete == 100 || this.status == "COMPLETED"; }
  set isCompleted(an) {
    Object.assign(this, an ? { completedDate: new Zeit(2026, 11, 1, 8), percentComplete: 100, status: "COMPLETED" }
      : { completedDate: null, percentComplete: 0, status: null });
  }
  get descriptionText() { return this.notiz.text; }
  get descriptionHTML() { return this.notiz.html ?? (this.notiz.text?.replace(/\n/g, "<br>") || null); }
  set descriptionText(t) { this.notiz = { text: t, html: null }; }
  // wie calItemBase: das Markup hängt am Text (ALTREP); ergibt es keinen (ein Bild ohne alt), bleibt nichts übrig
  set descriptionHTML(h) {
    const t = (h || "").replace(/<img\b[^>]* alt="([^"]*)"[^>]*>/g, "$1").replace(/<[^>]*>/g, "");
    this.notiz = { text: t, html: t ? h : null };
  }
  setPropertyParameter(k, p, v) {
    assert.deepEqual([k, p, !!this.notiz.text], ["DESCRIPTION", "ALTREP", true]);
    this.notiz = { ...this.notiz, html: decodeURIComponent(v.slice("data:text/html,".length)) };
  }
  isTodo() { return true; }
  getProperty(k) { return this.eigen[k] ?? null; }
  setProperty(k, v) { k == "DESCRIPTION" ? (this.descriptionText = v) : (this.eigen[k] = v); }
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

// Details mit gewählter Aufgabe; solo: eigenes Fenster der Aufgabe; context: weiteres Fenster derselben Erweiterung
function details(gewaehlt, { solo = false, antwort = 1, context = lade().context } = {}) {
  const r = { tx: [], gefragt: 0, zu: 0, halt: null, lehnt: false, antwort, datum: null, ja: true,
    listen: [gewaehlt.calendar] };
  r.context = context;
  const win = (r.win = fenster({ getComputedStyle: () => ({ boxSizing: "content-box" }), requestAnimationFrame: () => 0 }));
  const doc = win.document;
  doc.hasFocus = () => true;
  // (Thunderbirds Filter mit Bildern und Stilen: nur Ereignisse fallen weg; das Ergebnis ist die Knotenliste)
  context.Cc = { "@mozilla.org/parserutils;1": { getService: () => ({ SanitizerDropForms: 16, SanitizerAllowStyle: 2, SanitizerDropMedia: 32,
    parseFragment: (h, flags, xml, uri, im) => {
      assert.equal(flags, 18, "ohne Formulare, mit Stilen, Bilder bleiben");
      assert.equal(im.ruht, true, "nur im ruhenden Dokument, sonst lädt ein fremdes Bild");
      return [...baue(h.replace(/ on\w+="[^"]*"/g, "")).childNodes];
    } }) } };
  const xul = doc.createXULElement;
  doc.createXULElement = name => Object.assign(xul(name), { openPopup() {}, hidePopup() {} });
  const html = doc.createElementNS;
  doc.createElementNS = (ns, name) => Object.assign(html(ns, name), { select() {} });
  const frame = el(doc, "iframe#calendar-task-details-description");
  const ndoc = (r.ndoc = Object.assign(fenster().document, { designMode: "off", importNode: h => h, baseURI: "about:blank",
    implementation: { createHTMLDocument: () => ({ createElement: () => { const box = baue(""), dazu = box.append; return Object.assign(box, { ruht: true, append: liste => dazu.call(box, ...liste) }); } }) }, execCommand() {}, queryCommandState: () => false,
    createRange: () => ({ selectNodeContents() {}, getBoundingClientRect: () => ({ height: 20 }) }) }));
  // (der Rahmen kennt Text und Markup nur als Zeichenkette; Formatierung: Selektor gegen die Elementnamen darin)
  let inhalt = "";
  Object.defineProperties(ndoc.body, {
    innerHTML: { get: () => inhalt, set: h => (inhalt = h) }, innerText: { get: () => inhalt.replace(/<[^>]*>/g, "") },
    textContent: { get: () => inhalt.replace(/<[^>]*>/g, "") }, replaceChildren: { value: (...h) => (inhalt = h.map(markup).join("")) },
    querySelector: { value: s => {
      const namen = s.split(",").map(x => x.trim());
      return [...inhalt.matchAll(/<(\w+)/g)].some(m => namen.includes(m[1])) ||
        [...inhalt.matchAll(/<(\w+)[^>]* style=/g)].some(m => namen.includes(`${m[1]}[style]`)) || null;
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
    inhalt = gereinigt(t?.descriptionHTML || "");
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
      item.calendar = ziel;
      ziel.stand.set(item.id, item);
      if (alt && alt.calendar != ziel) {
        alt.calendar.stand.delete(alt.id);
      }
    }
  };
  const schreibbar = c => !c.fest;
  const cal = { acl: { isCalendarWritable: schreibbar, userCanModifyItem: t => schreibbar(t.calendar) },
    createDateTime: () => new Zeit(), createDuration: () => ({}), category: { fromPrefs: () => ["Arbeit", "Privat"] },
    manager: { getCalendars: () => r.listen }, window: { promptDeleteItems: () => r.ja },
    view: { textToHtmlDocumentFragment: (_, __, h) => baue(gereinigt(h)) },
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
  // (eigenes Fenster wie in openTaskWindow: füllen und zeichnen; ein Abgleich wartet bei offener Eingabe)
  const eigen = solo ? { tree: r.tree, close: () => r.zu++, reshow: () => {
    const notiz = inhalt;
    zeige();
    inhalt = ndoc.designMode == "on" ? notiz : inhalt;
    neuZeichnen();
  } } : null;
  const neuZeichnen = context.hookTaskInfo(win, r.abbau, eigen);
  r.abgleich = () => eigen.defer() || eigen.reshow();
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
    d.notiz(d.ndoc.body.innerHTML.replace("2", "3")); // (geändert wird, was zu sehen ist)
    d.verlasseNotiz();
    d.win.weiter(0);
    await ruhe();
    assert.equal(d.frisch().notiz.text, "3");
    assert.equal(d.frisch().notiz.html, html.replace("2", "3"));
  }
});

test("Notiz: bleibt nur ein Bild ohne Text übrig, bleibt das Bild", async () => {
  const k = kalender(), d = details(k.lege({ notiz: { text: "2", html: "<img src=\"cid:1\">2" } }));
  d.notiz(d.ndoc.body.innerHTML.replace("2", ""));
  d.verlasseNotiz();
  d.win.weiter(0);
  await ruhe();
  assert.equal(d.frisch().notiz.html, "<img src=\"cid:1\">");
});

test("Notiz: ein eingefügtes Bild statt des Textes wird gespeichert, steht nach dem Neuzeichnen da und bleibt beim Weitertippen", async () => {
  const bild = "<img src=\"data:image/png;base64,AA\">", d = details(kalender().lege({ notiz: { text: "2 Liter", html: null } }));
  const schreibe = async wert => {
    d.notiz(wert);
    d.verlasseNotiz();
    d.win.weiter(0);
    await ruhe();
    d.tree.currentTask = d.frisch();
    d.win.taskDetailsView.onSelect();
  };
  await schreibe(bild);
  assert.deepEqual([d.frisch().notiz, d.ndoc.body.innerHTML], [{ text: "Image", html: bild }, bild]);
  await schreibe(`${d.ndoc.body.innerHTML}3 Liter`);
  assert.deepEqual([d.frisch().notiz, d.ndoc.body.innerHTML], [{ text: "3 Liter", html: `${bild}3 Liter` }, `${bild}3 Liter`]);
});

test("Notiz: aus einer fremden Notiz lädt kein Bild aus dem Netz und läuft kein Skript; das Bild bleibt beim Bearbeiten erhalten", async () => {
  const html = "<b>2</b><img src=\"https://x.test/a.png\" alt=\"Milch\"><img src=\"data:image/png;base64,AA\" onload=\"x()\">";
  const d = details(kalender().lege({ notiz: { text: "2", html } }));
  assert.equal(d.ndoc.body.innerHTML, "<b>2</b><img data-mc-src=\"https://x.test/a.png\" alt=\"Milch\"><img src=\"data:image/png;base64,AA\">");
  d.notiz(d.ndoc.body.innerHTML.replace("2", "3"));
  d.verlasseNotiz();
  d.win.weiter(0);
  await ruhe();
  assert.equal(d.frisch().notiz.html, "<b>3</b><img src=\"https://x.test/a.png\" alt=\"Milch\"><img src=\"data:image/png;base64,AA\">");
});

test("Notiz: nach gescheitertem Speichern steht Eingefügtes mit Bild und Stil wieder da, aber ohne Ereignisse", async () => {
  const d = details(kalender().lege({ notiz: { text: "2 Liter", html: null } }));
  d.lehnt = true;
  d.notiz("<b style=\"color: red\">3</b><img src=\"data:image/png;base64,AA\" onerror=\"x()\">");
  d.verlasseNotiz();
  d.win.weiter(0);
  await ruhe();
  assert.equal(d.ndoc.body.innerHTML, "<b style=\"color: red\">3</b><img src=\"data:image/png;base64,AA\">");
});

test("Notiz: wird die Liste beim Tippen schreibgeschützt, bleibt das Getippte stehen und wird gespeichert, sobald es wieder geht", async () => {
  for (const spaet of [false, true]) { // (spaet: erst, wenn das Speichern an die Reihe kommt)
    const k = kalender(), d = details(k.lege({ notiz: { text: "2 Liter", html: null } }));
    const andere = kalender("b").lege({ id: "2", title: "Brot", notiz: { text: "Roggen", html: null } }), erste = d.tree.currentTask;
    const zeige = async t => {
      d.tree.currentTask = t;
      d.win.taskDetailsView.onSelect();
      await ruhe();
    };
    d.notiz("3 Liter");
    k.fest = !spaet;
    d.verlasseNotiz();
    d.win.weiter(0);
    k.fest = true;
    await ruhe();
    assert.deepEqual([d.frisch().notiz.text, d.tx, d.ndoc.body.innerHTML, d.ndoc.designMode], ["2 Liter", [], "3 Liter", "off"]);
    await zeige(andere);
    assert.equal(d.ndoc.body.innerHTML, "Roggen");
    await zeige(erste);
    assert.equal(d.ndoc.body.innerHTML, "3 Liter");
    k.fest = false;
    await zeige(erste);
    await zeige(andere);
    assert.equal(k.stand.get("1").notiz.text, "3 Liter");
  }
});

test("Notiz eines Vorkommens: „Abbrechen“ in der Rückfrage verwirft das Getippte wie bisher, es kommt nicht wieder", async () => {
  const k = kalender(), v = am(serie(k, { notiz: { text: "2 Liter", html: null } }), 10), d = details(v, { antwort: 0 });
  d.notiz("3 Liter");
  d.verlasseNotiz();
  d.win.weiter(0);
  await ruhe();
  d.win.taskDetailsView.onSelect();
  assert.deepEqual([d.gefragt, d.tx, d.ndoc.body.innerHTML], [1, [], "2 Liter"]);
});

test("Notiz: lehnt der Server ab, speichert erneutes Verlassen das Getippte; danach gilt es als gespeichert", async () => {
  const k = kalender(), d = details(k.lege({ notiz: { text: "2 Liter", html: null } }));
  const verlasse = async () => {
    d.verlasseNotiz();
    d.win.weiter(0);
    await ruhe();
  };
  d.lehnt = true;
  d.notiz("3 Liter");
  await verlasse();
  await verlasse(); // (auch ein zweiter Fehlschlag verliert nichts)
  assert.deepEqual([d.frisch().notiz.text, d.ndoc.body.innerHTML, d.tx.length], ["2 Liter", "3 Liter", 2]);
  d.lehnt = false;
  d.ndoc.body.feuere("click");
  await verlasse();
  assert.deepEqual([d.frisch().notiz.text, d.ndoc.designMode], ["3 Liter", "off"]);
  // zurück auf den Text von vor dem Fehler ist wieder eine Änderung
  d.notiz("2 Liter");
  await verlasse();
  assert.deepEqual([d.frisch().notiz.text, d.tx.length], ["2 Liter", 4]);
});

test("Notiz abgelehnt: ein Abgleich nimmt das Getippte nicht weg, der Wechsel der Aufgabe speichert es an der alten", async () => {
  const k = kalender(), d = details(k.lege({ notiz: { text: "2 Liter", html: null } }));
  const andere = k.lege({ id: "2", title: "Brot", notiz: { text: "Roggen", html: null } });
  d.lehnt = true;
  d.notiz("3 Liter");
  d.verlasseNotiz();
  d.win.weiter(0);
  await ruhe();
  d.lehnt = false;
  d.win.taskDetailsView.onSelect();
  assert.equal(d.ndoc.body.innerHTML, "3 Liter");
  d.tree.currentTask = andere;
  d.win.taskDetailsView.onSelect();
  await ruhe();
  assert.deepEqual([k.stand.get("1").notiz.text, k.stand.get("2").notiz.text, d.ndoc.body.innerHTML], ["3 Liter", "Roggen", "Roggen"]);
});

test("Notiz abgelehnt, dann Titel oder Datum angeklickt: die Notiz wird gespeichert und nimmt nie den Text einer anderen Aufgabe auf", async () => {
  for (const oeffne of [d => d.titelzeile.feuere("click"), d => d.zeile("clock").feuere("click")]) {
    const k = kalender(), d = details(k.lege({ dueDate: new Zeit(2026, 11, 10, 10), notiz: { text: "2 Liter", html: null } }));
    const andere = k.lege({ id: "2", title: "Brot", notiz: { text: "Roggen", html: null } });
    d.lehnt = true;
    d.notiz("3 Liter");
    d.verlasseNotiz();
    d.win.weiter(0);
    await ruhe();
    d.lehnt = false;
    oeffne(d);
    await ruhe();
    assert.equal(d.ndoc.designMode, "off");
    d.tree.currentTask = andere;
    d.win.taskDetailsView.onSelect();
    d.verlasseNotiz();
    d.win.weiter(0);
    await ruhe();
    assert.deepEqual([k.stand.get("1").notiz.text, k.stand.get("2").notiz.text], ["3 Liter", "Roggen"]);
  }
});

test("Notiz abgelehnt, während schon weitergetippt wird: Verlassen ohne neue Änderung speichert trotzdem", async () => {
  const k = kalender(), d = details(k.lege({ notiz: { text: "2 Liter", html: null } }));
  let weiter;
  d.halt = new Promise(r => (weiter = r));
  d.lehnt = true;
  d.notiz("3 Liter");
  d.verlasseNotiz();
  d.win.weiter(0);
  await ruhe();
  d.ndoc.body.feuere("click");
  weiter();
  await ruhe();
  d.lehnt = false;
  d.verlasseNotiz();
  d.win.weiter(0);
  await ruhe();
  assert.equal(d.frisch().notiz.text, "3 Liter");
});

test("Notiz nur mit Bild: sie ist zu sehen; leer bleibt sie weg", () => {
  for (const [html, da] of [["<img src=\"cid:1\">", true], ["<b></b>", false], ["<b>2</b>", true]]) {
    const d = details(kalender().lege({ notiz: { text: "", html } }));
    assert.equal(d.win.document.documentElement.hasAttribute("mc-task-note"), da, html);
  }
});

// Notiz tippen, verlassen und am Server scheitern lassen
const scheitere = async (d, wert) => {
  d.lehnt = true;
  d.notiz(wert);
  d.verlasseNotiz();
  d.win.weiter(0);
  await ruhe();
  d.lehnt = false;
};

test("Notiz abgelehnt: spätere Änderungen erscheinen sofort, das Getippte bleibt stehen; mit Fokus in der Notiz erst danach", async () => {
  for (const solo of [false, true]) {
    const k = kalender(), d = details(k.lege({ notiz: { text: "2 Liter", html: null } }), { solo });
    const neu = werte => {
      d.tree.currentTask = k.lege({ notiz: { text: "2 Liter", html: null }, ...werte });
      solo ? d.abgleich() : d.win.taskDetailsView.onSelect();
    };
    const ort = () => d.zeile("location").querySelector(".mc-ti-value").textContent;
    await scheitere(d, "<b>3</b> Liter");
    neu({ title: "Hafermilch", eigen: { LOCATION: "Markt" } });
    assert.deepEqual([d.titelzeile.textContent, ort(), d.ndoc.body.innerHTML, d.ndoc.designMode], ["Hafermilch", "Markt", "<b>3</b> Liter", "on"]);
    const doc = d.win.document;
    doc.activeElement = doc.getElementById("calendar-task-details-description");
    neu({ title: "Hafermilch", eigen: { LOCATION: "Hof" } });
    assert.equal(ort(), "Markt");
    doc.activeElement = doc.body;
    d.verlasseNotiz();
    d.win.weiter(0);
    await ruhe();
    assert.deepEqual([d.frisch().notiz.html, d.frisch().eigen.LOCATION, ort()], ["<b>3</b> Liter", "Hof", "Hof"]);
  }
});

test("Titel und Ort abgelehnt und verlassen: spätere Änderungen erscheinen, das Getippte bleibt im Feld und lässt sich speichern", async () => {
  for (const [oeffne, wo, wert] of [[d => d.titelzeile.feuere("click"), d => d.titelzeile, t => t.title],
    [d => d.zeile("location").feuere("click"), d => d.zeile("location"), t => t.eigen.LOCATION]]) {
    const k = kalender(), d = details(k.lege({ eigen: { LOCATION: "Markt" } })), doc = d.win.document;
    oeffne(d);
    wo(d).querySelector("input").value = "Hafermilch";
    d.lehnt = true;
    doc.activeElement = doc.body;
    wo(d).querySelector("input").feuere("blur");
    d.win.weiter(0);
    await ruhe();
    d.lehnt = false;
    d.tree.currentTask = k.lege({ priority: 1, eigen: { LOCATION: "Markt" } });
    d.win.taskDetailsView.onSelect();
    assert.match(d.zeile("star").textContent, /High/);
    const feld = wo(d).querySelector("input");
    assert.equal(feld?.value, "Hafermilch");
    feld.feuere("keydown", { key: "Enter" });
    await ruhe();
    assert.deepEqual([wert(d.frisch()), d.frisch().priority], ["Hafermilch", 1]);
  }
});

test("Notiz: scheitert das Speichern erst nach dem Wechsel der Aufgabe, steht das Getippte beim Zurückkehren da und wird gespeichert", async () => {
  const k = kalender(), d = details(k.lege({ notiz: { text: "2 Liter", html: null } })), erste = d.tree.currentTask;
  const andere = k.lege({ id: "2", title: "Brot", notiz: { text: "Roggen", html: null } });
  const zeige = async t => {
    d.tree.currentTask = t;
    d.win.taskDetailsView.onSelect();
    await ruhe();
  };
  let weiter;
  d.halt = new Promise(r => (weiter = r));
  d.lehnt = true;
  d.notiz("3 Liter");
  await zeige(andere);
  weiter();
  await ruhe();
  d.lehnt = false;
  assert.deepEqual([d.ndoc.body.innerHTML, d.ndoc.designMode], ["Roggen", "off"]);
  await zeige(erste);
  assert.equal(d.ndoc.body.innerHTML, "3 Liter");
  await zeige(andere);
  assert.deepEqual([k.stand.get("1").notiz.text, k.stand.get("2").notiz.text], ["3 Liter", "Roggen"]);
  // gespeichert: kein altes Getipptes mehr, das einen neueren Stand verdeckt
  await zeige(k.lege({ notiz: { text: "4 Liter", html: null } }));
  assert.deepEqual([d.ndoc.body.innerHTML, d.ndoc.designMode], ["4 Liter", "off"]);
});

test("Notiz im eigenen Fenster: scheitert das Speichern erst nach dem Schließen, zeigen Hauptfenster und neues Fenster das Getippte", async () => {
  const k = kalender(), t = k.lege({ notiz: { text: "2 Liter", html: null } });
  const haupt = details(t), d = details(t, { solo: true, context: haupt.context });
  d.lehnt = true;
  d.notiz("3 Liter");
  d.win.rufe({ type: "unload" }, false);
  d.abbau.forEach(f => f());
  await ruhe();
  assert.equal(d.frisch().notiz.text, "2 Liter");
  assert.equal(haupt.ndoc.body.innerHTML, "3 Liter");
  const neu = details(t, { solo: true, context: haupt.context });
  neu.abgleich();
  assert.equal(neu.ndoc.body.innerHTML, "3 Liter");
  neu.verlasseNotiz();
  neu.win.weiter(0);
  await ruhe();
  assert.equal(neu.frisch().notiz.text, "3 Liter");
  // das Hauptfenster hält das Getippte nicht weiter offen: dort erscheint der nächste Stand
  haupt.tree.currentTask = k.lege({ notiz: { text: "4 Liter", html: null } });
  haupt.win.taskDetailsView.onSelect();
  assert.deepEqual([haupt.ndoc.body.innerHTML, haupt.ndoc.designMode], ["4 Liter", "off"]);
});

test("Notiz abgelehnt, von Hand zurück auf den alten Text: nichts zu speichern, und das Getippte kommt nicht wieder", async () => {
  const k = kalender(), d = details(k.lege({ notiz: { text: "2 Liter", html: null } }));
  await scheitere(d, "3 Liter");
  d.ndoc.body.innerHTML = "2 Liter";
  d.verlasseNotiz();
  d.win.weiter(0);
  await ruhe();
  d.win.taskDetailsView.onSelect();
  assert.deepEqual([d.ndoc.body.innerHTML, d.ndoc.designMode, d.tx.length], ["2 Liter", "off", 1]);
});

test("Notiz abgelehnt, dann „Move to List“: das Getippte kommt in die neue Liste mit", async () => {
  const k = kalender(), b = kalender("b"), d = details(k.lege({ notiz: { text: "2 Liter", html: null } }));
  d.listen.push(b);
  await scheitere(d, "3 Liter");
  d.win.document.getElementById("mcTaskMore").feuere("command");
  d.win.document.querySelectorAll("#mcTaskMoreMenu menuitem").find(m => m.getAttribute("label") == "Liste b").feuere("command");
  await ruhe();
  assert.deepEqual([b.stand.get("1")?.notiz.text, k.stand.size], ["3 Liter", 0]);
});

const ziehUm = async (d, name) => {
  d.win.document.getElementById("mcTaskMore").feuere("command");
  d.win.document.querySelectorAll("#mcTaskMoreMenu menuitem").find(m => m.getAttribute("label") == name).feuere("command");
  await ruhe();
};

test("Notiz abgelehnt, „Move to List“ gelingt, die Notiz aber wieder nicht: das Getippte steht in der neuen Liste da und wird dort gespeichert", async () => {
  for (const alsSerie of [false, true]) {
    const k = kalender(), b = kalender("b"), werte = { notiz: { text: "2 Liter", html: null } };
    const t = alsSerie ? serie(k, werte) : k.lege(werte), d = details(alsSerie ? am(t, 8) : t);
    d.listen.push(b);
    const tx = d.win.doTransaction;
    d.win.doTransaction = async (was, item, ...rest) => {
      if (item.notiz.text == "3 Liter" || [...item.recurrenceInfo?.geaendert.values() || []].some(v => v.notiz.text == "3 Liter")) {
        throw new Error("abgelehnt");
      }
      return tx(was, item, ...rest);
    };
    d.notiz("3 Liter");
    d.verlasseNotiz();
    d.win.weiter(0);
    await ruhe();
    await ziehUm(d, "Liste b");
    d.win.doTransaction = tx;
    assert.deepEqual([k.stand.size, b.stand.size], [0, 1]);
    const neu = () => (alsSerie ? am(b.stand.get("1"), 8) : b.stand.get("1"));
    assert.equal(neu().notiz.text, "2 Liter");
    d.tree.currentTask = neu();
    d.win.taskDetailsView.onSelect();
    await ruhe();
    assert.equal(d.ndoc.body.innerHTML, "3 Liter");
    d.verlasseNotiz();
    d.win.weiter(0);
    await ruhe();
    assert.equal(neu().notiz.text, "3 Liter");
  }
});

test("Notiz abgelehnt, inzwischen kam eine andere vom iPhone: Ansehen und Weitergehen überschreibt sie nie, erst neues Tippen", async () => {
  for (const wechsel of [true, false]) {
    const k = kalender(), d = details(k.lege({ notiz: { text: "2 Liter", html: null } }));
    const andere = k.lege({ id: "2", title: "Brot", notiz: { text: "Roggen", html: null } });
    const zeige = async t => {
      d.tree.currentTask = t;
      d.win.taskDetailsView.onSelect();
      await ruhe();
    };
    await scheitere(d, "3 Liter");
    if (wechsel) {
      d.lehnt = true;
      await zeige(andere);
      d.lehnt = false;
    }
    const neu = k.lege({ notiz: { text: "vom iPhone", html: null } });
    for (let i = 0; i < 2; i++) {
      await zeige(neu);
      assert.equal(d.ndoc.body.innerHTML, "3 Liter");
      d.verlasseNotiz();
      d.win.weiter(0);
      await ruhe();
      await zeige(andere);
      assert.equal(d.frisch().notiz.text, "vom iPhone");
    }
    await zeige(neu);
    d.ndoc.body.innerHTML = "3 Liter, vom iPhone";
    d.verlasseNotiz();
    d.win.weiter(0);
    await ruhe();
    assert.equal(d.frisch().notiz.text, "3 Liter, vom iPhone");
  }
});

test("Notiz abgelehnt, die andere vom iPhone ist noch nicht angezeigt: auch dann wird sie nicht überschrieben", async () => {
  const k = kalender(), d = details(k.lege({ notiz: { text: "2 Liter", html: null } }));
  await scheitere(d, "3 Liter");
  k.lege({ notiz: { text: "vom iPhone", html: null } });
  d.verlasseNotiz();
  d.win.weiter(0);
  await ruhe();
  assert.deepEqual([d.frisch().notiz.text, d.ndoc.body.innerHTML], ["vom iPhone", "3 Liter"]);
});

test("Notiz mit eingefügtem Bild oder Stil abgelehnt: beides steht nach dem Neuzeichnen wieder da und wird gespeichert, auch nach Weitertippen", async () => {
  for (const wert of ["2 Liter<img src=\"data:x\">", "<img src=\"data:x\">", "<span style=\"color:red\">3</span>"]) {
    for (const dazu of ["", " bio"]) {
      const k = kalender(), d = details(k.lege({ notiz: { text: "2 Liter", html: null } }));
      await scheitere(d, wert);
      d.win.taskDetailsView.onSelect();
      assert.equal(d.ndoc.body.innerHTML, wert);
      d.ndoc.body.innerHTML += dazu;
      d.verlasseNotiz();
      d.win.weiter(0);
      await ruhe();
      assert.equal(d.frisch().notiz.html, wert + dazu);
    }
  }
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

// erste Änderung hängt am Server; was danach kommt, geht sofort durch
const haengt = d => {
  let weiter;
  d.halt = new Promise(r => (weiter = r));
  return async () => {
    weiter();
    await ruhe();
  };
};

test("Löschen im eigenen Fenster, solange noch gespeichert wird: einzelne Aufgabe und „alle“ bleiben gelöscht", async () => {
  for (const wiederholt of [false, true]) {
    const k = kalender(), d = details(wiederholt ? am(serie(k), 10) : k.lege({}), { solo: true, antwort: 3 });
    const weiter = haengt(d);
    d.titel("Hafermilch");
    await ruhe();
    d.halt = null;
    await loesche(d);
    assert.deepEqual(d.tx, ["modify"], "wartet");
    await weiter();
    assert.deepEqual([d.tx, k.stand.size], [["modify", "delete"], 0]);
  }
});

// Hauptfenster: „Delete Task“ ruft Thunderbirds Befehl, der calendarViewController.deleteOccurrences mit der Auswahl
// (calendar-task-tree-utils.js); original: wie Thunderbirds calendar-views-utils.js, sofort und auf dem gezeigten Stand
function hauptfenster(d, auswahl = null) {
  const win = d.win;
  d.original = 0;
  d.stapel = [];
  Object.assign(win, {
    modifyEventWithDialog() {}, countOccurrences: t => (t.parentItem.recurrenceInfo ? 9 : 1),
    startBatchTransaction: () => d.stapel.push("an"), endBatchTransaction: () => d.stapel.push("aus"),
    promptOccurrenceModification: t => (t == t.parentItem ? [t, false, 3] : (d.gefragt++,
      [d.antwort == 3 ? t.parentItem : d.antwort ? t : undefined, false, d.antwort])),
    calendarViewController: { deleteOccurrences(items) {
      d.original++;
      for (const t of items) {
        const [ziel, , antwort] = win.promptOccurrenceModification(t, false, "delete");
        if (antwort && ziel == ziel.parentItem) {
          win.doTransaction("delete", ziel, ziel.calendar, null, null);
        } else if (antwort) {
          const neu = ziel.parentItem.clone();
          neu.recurrenceInfo.removeOccurrenceAt(ziel.recurrenceId);
          win.doTransaction("modify", neu, neu.calendar, ziel.parentItem, null);
        }
      }
    } },
    goDoCommand: was => was == "calendar_delete_todo_command" &&
      win.calendarViewController.deleteOccurrences(auswahl || [d.tree.currentTask], false, undefined),
  });
  d.context.hookFollowingOccurrences(win, d.abbau);
  return d;
}

test("Löschen im Hauptfenster, solange noch gespeichert wird: einzelne Aufgabe und „alle“ bleiben gelöscht", async () => {
  for (const wiederholt of [false, true]) {
    const k = kalender(), d = hauptfenster(details(wiederholt ? am(serie(k), 10) : k.lege({}), { antwort: 3 }));
    const weiter = haengt(d);
    d.titel("Hafermilch");
    await ruhe();
    d.halt = null;
    await loesche(d);
    assert.deepEqual(d.tx, ["modify"], "wartet");
    await weiter();
    assert.deepEqual([d.tx, k.stand.size], [["modify", "delete"], 0]);
  }
});

test("„nur dieses“ im Hauptfenster löschen, solange eine Änderung an der Serie gespeichert wird: die Änderung bleibt", async () => {
  const k = kalender(), v = am(serie(k), 10), d = hauptfenster(details(v, { antwort: 3 }));
  const weiter = haengt(d);
  d.titel("Hafermilch");
  await ruhe();
  d.halt = null;
  d.antwort = 1;
  await loesche(d);
  await weiter();
  assert.deepEqual([d.frisch().title, [...d.frisch().recurrenceInfo.weg]], ["Hafermilch", [v.recurrenceId.ms]]);
});

test("Löschen im Hauptfenster während „Move to List“: gelöscht wird in der neuen Liste", async () => {
  const k = kalender(), b = kalender("b"), t = k.lege({}), d = hauptfenster(details(t));
  const weiter = haengt(d);
  const umzug = d.context.saveTaskChange(d.win, t, alt => ({ item: Object.assign(alt.clone(), { calendar: b }), old: alt, calendar: b }));
  await ruhe();
  d.halt = null;
  await loesche(d);
  await weiter();
  await umzug;
  assert.deepEqual([k.stand.size, b.stand.size], [0, 0]);
});

test("Mehrere löschen im Hauptfenster: eine Rückfrage, ein Schritt zum Rückgängigmachen; Abbrechen und Schreibschutz löschen nichts", async () => {
  for (const [antwort, rest] of [[1, ["1"]], [3, []], [0, ["1", "2"]]]) {
    const k = kalender(), s = serie(k), zweite = k.lege({ id: "2", title: "Brot" }), fest = kalender("f");
    fest.fest = true;
    const d = hauptfenster(details(am(s, 10), { antwort }), [zweite, am(s, 10), am(s, 11), fest.lege({ id: "3" })]);
    await loesche(d);
    assert.deepEqual([[...k.stand.keys()], fest.stand.size, d.gefragt], [rest, 1, 1]);
    assert.deepEqual(d.stapel, antwort ? ["an", "aus"] : []);
    assert.deepEqual(d.tx, { 0: [], 1: ["delete", "modify"], 3: ["delete", "delete"] }[antwort]);
    if (antwort == 1) {
      assert.deepEqual([...k.stand.get("1").recurrenceInfo.weg], [10, 11].map(tag => am(s, tag).recurrenceId.ms));
    }
  }
});

test("Gleiche Kennung in zwei Listen: gelöscht wird die gewählte, auch solange die andere noch speichert", async () => {
  const a = kalender("a"), b = kalender("b"), ta = a.lege({}), tb = b.lege({}), d = hauptfenster(details(ta), [tb]);
  const weiter = haengt(d);
  d.titel("Hafermilch");
  await ruhe();
  d.halt = null;
  await loesche(d);
  assert.deepEqual([a.stand.size, b.stand.size], [1, 0], "wartet nicht auf die andere Liste");
  await weiter();
  assert.deepEqual([a.stand.get("1").title, b.stand.size], ["Hafermilch", 0]);
});

test("Gleiche Kennung in zwei Listen, beide gewählt: jede Liste verliert ihre Aufgabe bzw. ihr Vorkommen", async () => {
  const a = kalender("a"), b = kalender("b"), sa = serie(a), sb = serie(b);
  await loesche(hauptfenster(details(am(sa, 10)), [am(sa, 10), am(sb, 11)]));
  assert.deepEqual([a, b].map(k => [...k.stand.get("1").recurrenceInfo.weg]), [[am(sa, 10).recurrenceId.ms], [am(sb, 11).recurrenceId.ms]]);
  const c = kalender("c"), e = kalender("e"), tc = c.lege({});
  await loesche(hauptfenster(details(tc), [tc, e.lege({})]));
  assert.deepEqual([c.stand.size, e.stand.size], [0, 0]);
});

// Thunderbirds Stapel (calendar-item-editing.js): doTransaction nimmt beim Aufruf den offenen, sonst einen eigenen Schritt
function stapelnd(d) {
  const win = d.win, tx = win.doTransaction;
  const mgr = (win.gCalTransactionMgr = { undoStack: [] });
  win.gCalBatchTransaction = null;
  win.startBatchTransaction = () => mgr.undoStack.push(win.gCalBatchTransaction = []);
  win.endBatchTransaction = () => (win.gCalBatchTransaction = null);
  win.doTransaction = (was, item, ...rest) => {
    win.gCalBatchTransaction ? win.gCalBatchTransaction.push(was + item.id) : mgr.undoStack.push(was + item.id);
    return tx(was, item, ...rest);
  };
  return mgr;
}

test("Mehrere löschen, der Server hängt: anderes bleibt ein eigener Schritt zum Rückgängigmachen, Nachzügler kommen in den gemeinsamen", async () => {
  for (const zurueck of [false, true]) {
    const k = kalender(), t = k.lege({}), zweite = k.lege({ id: "2" }), dritte = k.lege({ id: "3" });
    const d = hauptfenster(details(t), [t, zweite]), mgr = stapelnd(d);
    const weiter = haengt(d);
    d.titel("Hafermilch");
    await ruhe();
    await loesche(d); // „2“ hängt am Server, „1“ wartet auf den Titel
    assert.equal(d.win.gCalBatchTransaction, null, "Stapel beendet");
    d.win.doTransaction("delete", dritte, k, null, null);
    assert.deepEqual(mgr.undoStack, ["modify1", ["delete2"], "delete3"]);
    zurueck && mgr.undoStack.splice(1, 1); // (schon rückgängig gemacht: der Nachzügler bleibt für sich rückgängig machbar)
    await weiter();
    assert.deepEqual(mgr.undoStack, zurueck ? ["modify1", "delete3", "delete1"] : ["modify1", ["delete2", "delete1"], "delete3"]);
    assert.deepEqual([k.stand.size, d.win.gCalBatchTransaction], [0, null]);
  }
});

// Archivieren und Menü „Status“ für mehrere gewählte Aufgaben: [Name, auslösen, erledigt?]
const SAMMEL = [
  ["Archivieren", (d, auswahl) => void d.context.archiveTasks(d.win, auswahl, true), t => t.eigen["X-HALO-ARCHIVED"] == "1"],
  ["Status", (d, auswahl) => {
    const doc = d.win.document, popup = el(doc, "menupopup", { is: "calendar-task-progress-menupopup" });
    doc.body.append(el(doc, "menu", {}, popup));
    d.win.getSelectedTasks = () => auswahl;
    d.context.hookTaskStageMenus(d.win, d.abbau);
    popup.feuere("popupshowing");
    popup.querySelectorAll(":scope > menuitem.mc-stage")[2].feuere("command");
  }, t => t.isCompleted],
];

for (const [name, los, erledigt] of SAMMEL) {
  test(`${name} für mehrere, der Server hängt: anderes bleibt ein eigener Schritt zum Rückgängigmachen, Nachzügler kommen in den gemeinsamen`, async () => {
    for (const zurueck of [false, true]) {
      const k = kalender(), t = k.lege({}), zweite = k.lege({ id: "2" }), dritte = k.lege({ id: "3" });
      const d = details(t), mgr = stapelnd(d), weiter = haengt(d);
      d.titel("Hafermilch");
      await ruhe();
      d.halt = null;
      los(d, [t, zweite]); // „1“ wartet auf den Titel
      await ruhe();
      assert.equal(d.win.gCalBatchTransaction, null, "Stapel beendet");
      d.win.doTransaction("delete", dritte, k, null, null);
      assert.deepEqual(mgr.undoStack, ["modify1", ["modify2"], "delete3"]);
      zurueck && mgr.undoStack.splice(1, 1);
      await weiter();
      assert.deepEqual(mgr.undoStack, zurueck ? ["modify1", "delete3", "modify1"] : ["modify1", ["modify2", "modify1"], "delete3"]);
      assert.deepEqual([k.stand.get("1").title, erledigt(k.stand.get("1")), erledigt(k.stand.get("2"))], ["Hafermilch", true, true]);
    }
  });

  test(`${name}, gleiche Kennung in zwei Listen: die gewählte ändert sich sofort, beide gewählt ändern sich beide in einem Schritt`, async () => {
    const a = kalender("a"), b = kalender("b"), ta = a.lege({}), tb = b.lege({ title: "Brot" }), d = details(ta), weiter = haengt(d);
    d.titel("Hafermilch");
    await ruhe();
    d.halt = null;
    los(d, [tb]);
    await ruhe();
    assert.deepEqual([erledigt(a.stand.get("1")), erledigt(b.stand.get("1"))], [false, true], "wartet nicht auf die andere Liste");
    await weiter();
    assert.deepEqual([a, b].map(k => [k.stand.get("1").title, erledigt(k.stand.get("1"))]), [["Hafermilch", false], ["Brot", true]]);
    const c = kalender("c"), e = kalender("e"), tc = c.lege({}), zwei = details(tc), mgr = stapelnd(zwei);
    los(zwei, [tc, e.lege({ title: "Brot" })]);
    await ruhe();
    assert.deepEqual([c, e].map(k => [k.stand.get("1").title, erledigt(k.stand.get("1"))]), [["Milch", true], ["Brot", true]]);
    assert.deepEqual(mgr.undoStack, [["modify1", "modify1"]]);
  });
}

test("Löschen im Hauptfenster: ohne Ja zu Thunderbirds Rückfrage nichts; Termine löscht weiter Thunderbird", async () => {
  const k = kalender(), d = hauptfenster(details(k.lege({})));
  d.ja = false;
  await loesche(d);
  assert.deepEqual([d.tx, k.stand.size, d.original], [[], 1, 0]);
  const termin = { isTodo: () => false, isEvent: () => true, calendar: k };
  termin.parentItem = termin;
  d.win.calendarViewController.deleteOccurrences([termin], false, false);
  assert.equal(d.original, 1);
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
