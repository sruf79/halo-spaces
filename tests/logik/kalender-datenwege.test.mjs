// Kalender (kalender.js): Wege, auf denen ein Termin still eine andere Zeit bekäme oder die falsche Serie träfe –
// angefangene Ziffer im Endzeit-Feld samt Auswahlliste, Zeitangaben im Schnellfenster, Antworten der Serien-Rückfrage
// (ohne das Teilen selbst), Einladungen und das zurückgestellte „erledigt“ nach einem Kalenderwechsel. Nur Attrappen
import { test } from "node:test";
import assert from "node:assert/strict";
import { lade } from "./lader.mjs";
import { bekannterFehler } from "./bekannt.mjs";

class El {
  constructor() { this.attrs = {}; this.children = []; this.hoerer = {}; this.dataset = {}; this.textContent = ""; this.state = "closed"; }
  setAttribute(k, v) { this.attrs[k] = String(v); }
  getAttribute(k) { return this.attrs[k] ?? null; }
  removeAttribute(k) { delete this.attrs[k]; }
  toggleAttribute(k, an) { an ? (this.attrs[k] = "") : delete this.attrs[k]; }
  hasAttribute(k) { return k in this.attrs; }
  append(...c) { this.children.push(...c); }
  replaceChildren() { this.children = []; }
  addEventListener(t, fn) { (this.hoerer[t] ||= []).push(fn); }
  sende(t, ev = {}) {
    const e = { target: this, button: 0, preventDefault() {}, stopPropagation() {}, ...ev };
    for (const fn of this.hoerer[t] || []) fn(e);
  }
  focus() {}
  contains(e) { return e == this || this.children.includes(e); }
  closest(s) { return s == ".mc-time-seg" && this.className == "mc-time-seg" ? this : null; }
  querySelectorAll() { return []; }
  getBoundingClientRect() { return { left: 0, width: 100 }; }
  openPopup() { this.state = "open"; }
  hidePopup() { this.state = "closed"; }
}

// Uhrzeit des Endes (10:00) mit der echten Auswahlliste darunter, Beginn 9:00, wie im Termin-Fenster verdrahtet
function endzeit() {
  const { context } = lade();
  const fmt = new Intl.DateTimeFormat("en-US", { hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
  context.Services.intl.DateTimeFormat = function () { return fmt; };
  const doc = { createElementNS: () => new El(), createXULElement: () => new El(), querySelector: () => null, documentElement: new El() };
  const win = { document: doc };
  let ende = new Date(2027, 0, 11, 10, 0);
  const uhr = () => [ende.getHours(), ende.getMinutes()];
  const edit = context.timeSegEdit(win, { get: uhr, set: ([h, m]) => (ende = new Date(2027, 0, 11, h, m)), off: () => false });
  const list = context.endTimeMenu(win, edit, { start: () => new Date(2027, 0, 11, 9, 0), end: () => ende, usable: () => true,
    set: t => { ende = t; edit.render(); } });
  return { edit, list, uhr, box: edit.box,
    taste: (key, extra) => edit.box.sende("keydown", { key, target: edit.segs[0], ...extra }),
    verlassen: () => edit.box.sende("focusout", { relatedTarget: null }) };
}

test("Endzeit: Wahl aus der Liste ohne angefangene Ziffer bleibt auch nach dem Verlassen des Felds", () => {
  const f = endzeit();
  f.box.sende("mousedown", { target: f.edit.segs[0] });
  assert.equal(f.list.state, "open");
  f.list.children[4].sende("command");
  f.verlassen();
  assert.deepEqual(f.uhr(), [11, 30]);
});

test("Endzeit: mit Alt+↓ und Eingabetaste gewählt, überschreibt eine angefangene Ziffer die Wahl nicht", () => {
  const f = endzeit();
  f.taste("1");
  f.taste("ArrowDown", { altKey: true });
  f.taste("ArrowDown");
  const zeile = f.list.children.find(m => m.hasAttribute("_moz-menuactive")).getAttribute("label");
  f.taste("Enter");
  f.verlassen();
  assert.equal(f.uhr().map(x => String(x).padStart(2, "0")).join(":"), zeile);
});

// Klick ins Feld öffnet die Liste, „1“ getippt, dann doch eine Zeile angeklickt: die Wahl gilt zunächst, beim
// Verlassen des Felds darf die angefangene „1“ sie nicht überschreiben (Ende war dann 01:00 statt 11:30)
test("Endzeit: nach einer angefangenen Ziffer angeklickte Zeile der Liste bleibt beim Verlassen des Felds", () => {
  const f = endzeit();
  f.box.sende("mousedown", { target: f.edit.segs[0] });
  f.taste("1");
  f.list.children[4].sende("command");
  f.verlassen();
  assert.deepEqual(f.uhr(), [11, 30]);
});

// dasselbe mit dem Mausrad
test("Zeitfeld: nach einer angefangenen Ziffer mit dem Mausrad eingestellte Uhrzeit bleibt beim Verlassen des Felds", () => {
  const f = endzeit();
  f.taste("1");
  f.box.sende("wheel", { deltaY: -1, deltaMode: 1, clientX: 10 });
  const eingestellt = f.uhr();
  f.verlassen();
  assert.deepEqual(f.uhr(), eingestellt);
});

// wie bei ↑/↓: das Mausrad zählt von dem weiter, was im Feld steht
test("Zeitfeld: das Mausrad zählt nach einer angefangenen Ziffer vom gezeigten Wert weiter", () => {
  const f = endzeit();
  f.taste("1");
  f.box.sende("wheel", { deltaY: -1, deltaMode: 1, clientX: 10 });
  assert.deepEqual(f.uhr(), [2, 0]);
});

// die schon geltende Zeile angeklickt: keine Änderung, das Feld zeigt trotzdem wieder 10:00 statt der angefangenen 01:00
test("Endzeit: Klick auf die Zeile mit Häkchen verwirft die angefangene Ziffer auch in der Anzeige", () => {
  const f = endzeit();
  f.box.sende("mousedown", { target: f.edit.segs[0] });
  f.taste("1");
  f.list.children[1].sende("command");
  const text = () => f.box.children.map(c => c.textContent).join("");
  assert.equal(text(), "10:00");
  f.verlassen();
  assert.deepEqual([text(), f.uhr()], ["10:00", [10, 0]]);
});

test("Zeitfeld: nach Wahl oder Mausrad gilt eine neu getippte Uhrzeit ganz normal", () => {
  const f = endzeit();
  f.box.sende("wheel", { deltaY: -1, deltaMode: 1, clientX: 10 });
  f.taste("1");
  f.taste("4");
  assert.deepEqual(f.uhr(), [14, 0]);
});

const JETZT = new Date(2027, 0, 4, 8, 0);

test("Schnellfenster: Minuten bis 59 gelten genau wie getippt", () => {
  const { parseNatural } = lade();
  const r = parseNatural("Treffen 10:59", JETZT);
  assert.deepEqual([r.title, r.start.getHours(), r.start.getMinutes()], ["Treffen", 10, 59]);
});

// „24:00“ und „25:00“ gelten als nicht erkannt, Minuten ab 60 ebenso (früher still 10:75 → 11:15)
test("Schnellfenster: eine Uhrzeit mit Minuten ab 60 wird nicht erkannt statt in die nächste Stunde zu rutschen", () => {
  const { parseNatural } = lade();
  for (const text of ["Treffen 10:75", "Treffen um 9:60", "Treffen 10:00-11:90"]) {
    assert.equal(parseNatural(text, JETZT).start, undefined, text);
  }
});

const ergebnis = text => {
  const r = lade().parseNatural(text, JETZT), t = d => d && [d.getFullYear(), d.getMonth() + 1, d.getDate(), d.getHours(), d.getMinutes()];
  return [r.title, t(r.start), r.allDay];
};

// früher zählte nur die Uhrzeit: Termin heute um 10:00, das Datum blieb im Titel stehen
test("Schnellfenster: Datum in der Form 2026-12-31 gilt mit und ohne Uhrzeit", () => {
  assert.deepEqual(ergebnis("Feier 2026-12-31 10:00"), ["Feier", [2026, 12, 31, 10, 0], false]);
  assert.deepEqual(ergebnis("2027-02-03 10-12 Uhr Workshop"), ["Workshop", [2027, 2, 3, 10, 0], false]);
  assert.deepEqual(ergebnis("Urlaub 2027-02-03"), ["Urlaub", [2027, 2, 3, 0, 0], true]);
});

test("Schnellfenster: ein Datum wie 2027-02-31 gibt es nicht, nichts wird erkannt", () => {
  assert.deepEqual(ergebnis("Feier 2027-02-31 10:00"), ["Feier 2027-02-31 10:00", undefined, undefined]);
});

test("Schnellfenster: Nummern, die nur wie ein Datum aussehen, bleiben im Titel", () => {
  for (const nr of ["2027-99-17", "4711-2027-02-03", "2027-02-03-5", "2026-27"]) {
    assert.deepEqual(ergebnis(`Ticket ${nr} um 10:00`), [`Ticket ${nr}`, [2027, 1, 4, 10, 0], false], nr);
  }
});

test("Schnellfenster: ein Datum wie 2027-02-03 neben einem anderen Tag, in Dateinamen und Pfaden bleibt im Titel", () => {
  assert.deepEqual(ergebnis("Abgabe 17.10. Rechnung 2027-02-03"), ["Abgabe Rechnung 2027-02-03", [2027, 10, 17, 0, 0], true]);
  assert.deepEqual(ergebnis("Abgabe 17. Oktober Rechnung 2027-02-03"), ["Abgabe Rechnung 2027-02-03", [2027, 10, 17, 0, 0], true]);
  assert.deepEqual(ergebnis("Freitag Rechnung 2027-02-03"), ["Rechnung 2027-02-03", [2027, 1, 8, 0, 0], true]);
  for (const text of ["Datei 2027-02-03.pdf", "Ordner/2027-02-03", "Scan_2027-02-03", "2027-02-03_Scan", "2027-02-03/Fotos", "v1.2027-02-03"]) {
    assert.deepEqual(ergebnis(text), [text, undefined, undefined], text);
  }
});

test("Schnellfenster: vor einem Datum wie 2027-02-03 gehört „am“ nach einer Zahl zur Uhrzeit, sonst zum Datum; ein Punkt am Satzende stört nicht", () => {
  assert.deepEqual(ergebnis("Abflug 12:00 am 2027-02-03"), ["Abflug", [2027, 2, 3, 0, 0], false]);
  assert.deepEqual(ergebnis("Feier am 2027-02-03 um 18 Uhr"), ["Feier", [2027, 2, 3, 18, 0], false]);
  assert.deepEqual(ergebnis("Feier um 18 Uhr am 2027-02-03.")[1], [2027, 2, 3, 18, 0]);
});

// Serie mit einem Vorkommen in einem Attrappen-Fenster; antwort wie Thunderbirds Rückfrage (0 Abbrechen, 1 dieses, 3 alle)
function serie({ antwort = 0, einladung = false, schreibbar = true, sicher = true, offen = false } = {}) {
  const x = lade(), c = x.context;
  const cal = {
    acl: { isCalendarWritable: () => schreibbar, userCanModifyItem: () => true },
    item: { findWindow: it => (offen && it === parent ? {} : null) },
    window: { promptDeleteItems: () => sicher },
  };
  c.ChromeUtils.importESModule = name => (String(name).includes("calUtils") ? { cal } : {});
  const log = { fragen: [], aendern: [], loeschen: [], ansehen: [], geschrieben: [] };
  c.askOccurrenceFollowing = (_w, _it, art) => (log.fragen.push(art), antwort);
  c.splitSeries = () => assert.fail("ohne „diesen und folgende“ wird nie geteilt");
  const calendar = { id: "k", supportsScheduling: true, getSchedulingSupport: () => ({ isInvitation: () => einladung }) };
  const parent = { calendar, isEvent: () => true };
  parent.parentItem = parent;
  const occ = { calendar, isEvent: () => true, parentItem: parent, recurrenceId: {} };
  const win = {
    modifyEventWithDialog: (...a) => log.aendern.push(a),
    openEventDialogForViewing: it => log.ansehen.push(it),
    openEventDialog: () => log.geschrieben.push("dialog"),
    doTransaction: (...a) => log.geschrieben.push(a),
    calendarViewController: { deleteOccurrences: (...a) => log.loeschen.push(a) },
  };
  const zurueck = [];
  c.hookFollowingOccurrences(win, zurueck);
  return { win, occ, parent, log, zurueck, loesche: (...a) => win.calendarViewController.deleteOccurrences(...a) };
}

test("Serie löschen: „nur dieses“ löscht das Vorkommen, „alle“ die Serie, Abbrechen nichts; ohne zweite Rückfrage", () => {
  for (const [antwort, ganze] of [[1, false], [3, true], [0, null]]) {
    const s = serie({ antwort });
    s.loesche([s.occ], false, false);
    assert.deepEqual(s.log.fragen, ["delete"]);
    assert.equal(s.log.loeschen.length, ganze === null ? 0 : 1, `Antwort ${antwort}`);
    if (ganze !== null) {
      const [items, useParent, noConfirm] = s.log.loeschen[0];
      assert.equal(items.length, 1);
      assert.equal(items[0], s.occ);
      assert.deepEqual([useParent, noConfirm], [ganze, true]);
    }
    assert.equal(s.log.geschrieben.length, 0);
  }
});

test("Serie löschen: nach „Nein“ bei „Wirklich löschen?“ wird weder weitergefragt noch gelöscht", () => {
  const s = serie({ antwort: 3, sicher: false });
  s.loesche([s.occ], false, false);
  assert.deepEqual([s.log.fragen.length, s.log.loeschen.length], [0, 0]);
});

test("Serie löschen: mehrere Termine, die ganze Serie und schreibgeschützte Kalender bleiben unverändert bei Thunderbird", () => {
  const s = serie({ antwort: 3 });
  s.loesche([s.occ, s.occ], false, false);
  s.loesche([s.occ], true, false);
  s.loesche([s.parent], false, false);
  assert.deepEqual(s.log.loeschen.map(a => a.slice(1)), [[false, false], [true, false], [false, false]]);
  const fest = serie({ antwort: 3, schreibbar: false });
  fest.loesche([fest.occ], false, false);
  assert.deepEqual(fest.log.loeschen[0].slice(1), [false, false]);
  assert.equal(s.log.fragen.length + fest.log.fragen.length, 0);
});

test("Serie bearbeiten: „nur dieses“ öffnet das Vorkommen, „alle“ die Serie, Abbrechen öffnet und ändert nichts", () => {
  for (const [antwort, ziel] of [[1, "occ"], [3, "parent"], [0, null]]) {
    const s = serie({ antwort });
    s.win.modifyEventWithDialog(s.occ, true);
    assert.deepEqual(s.log.fragen, ["edit"]);
    assert.equal(s.log.aendern.length, ziel ? 1 : 0, `Antwort ${antwort}`);
    if (ziel) {
      assert.equal(s.log.aendern[0][0], s[ziel]);
      assert.equal(s.log.aendern[0][1], false);
    }
    assert.equal(s.log.geschrieben.length, 0);
  }
});

test("Serie bearbeiten: ist sie schon in einem Fenster offen, entscheidet Thunderbird und niemand fragt", () => {
  const s = serie({ antwort: 3, offen: true });
  s.win.modifyEventWithDialog(s.occ, true);
  assert.equal(s.log.fragen.length, 0);
  assert.equal(s.log.aendern[0][0], s.occ);
  assert.equal(s.log.aendern[0][1], true);
});

test("Einladung oder schreibgeschützter Termin: Doppelklick zeigt nur die Übersicht, nie Rückfrage oder Bearbeiten-Dialog", () => {
  for (const art of [{ einladung: true }, { schreibbar: false }]) {
    const s = serie({ antwort: 3, ...art });
    s.win.modifyEventWithDialog(s.occ, true);
    s.win.modifyEventWithDialog(s.parent);
    assert.deepEqual([s.log.ansehen.length, s.log.fragen.length, s.log.aendern.length], [2, 0, 0], JSON.stringify(art));
  }
});

test("Serien-Rückfrage: Abschalten gibt Bearbeiten und Löschen an Thunderbird zurück", () => {
  const s = serie({ antwort: 0 });
  s.zurueck.forEach(f => f());
  s.win.modifyEventWithDialog(s.occ, true);
  s.loesche([s.occ], false, false);
  assert.deepEqual([s.log.fragen.length, s.log.aendern.length, s.log.loeschen.length], [0, 1, 1]);
});

test("Erinnerung: im Bearbeiten-Fenster in einen anderen Kalender verschoben – „erledigt“ gilt dem Termin dort, abgeschaltete zählen nicht", async () => {
  const { AlarmAlerts: AA, context } = lade();
  const kalender = (id, da, aus = false) => ({ id, name: id, getItem: async () => (da ? { id: "t", von: id, calendar: { name: id }, getProperty: () => null,
    getAlarms: () => [] } : null), getProperty: n => n == "disabled" && aus });
  const alt = kalender("alt", false), aus = kalender("aus", true, true), neu = kalender("neu", true);
  context.ChromeUtils.importESModule = () => ({ cal: { manager: { getCalendars: () => [alt, aus, neu] } } });
  const erledigt = [];
  AA.observer = {};
  AA.service = { dismissAlarm: it => erledigt.push(it.von), removeObserver() {} };
  let offen = true;
  AA.editing = () => offen;
  try {
    AA.hold({ id: "t", calendar: alt, getProperty: () => null }, { icalString: "A" });
    await AA.release();
    offen = false;
    await AA.release();
    assert.deepEqual(erledigt, [], "Thunderbird speichert noch");
    await AA.release();
    assert.deepEqual(erledigt, ["neu"]);
    assert.equal(AA.pending.size, 0);
  } finally {
    AA.stop();
  }
});

// Montag, 4.1.2027; angezeigt ist der 20.1. Gilt ein Datum im Titel, zählt es, sonst der angezeigte Tag
const gelesen = titel => {
  const r = lade().parseNatural(titel, new Date(2027, 0, 4, 9), new Date(2027, 0, 20));
  const zeit = d => d && `${d.getDate()}.${d.getMonth() + 1}. ${d.getHours()}:${String(d.getMinutes()).padStart(2, "0")}`;
  return [r.title, r.allDay ? "ganztägig" : zeit(r.end) || "", zeit(r.start) || ""];
};

test("Schnellfenster: Datum JJJJ-MM-TT neben Zeitraum, Dauer und Mitternacht", () => {
  assert.deepEqual(gelesen("2027-01-07 9-10 Uhr Kurs"), ["Kurs", "7.1. 10:00", "7.1. 9:00"]);
  assert.deepEqual(gelesen("Kurs am 2027-01-07 um 9"), ["Kurs", "7.1. 10:00", "7.1. 9:00"]);
  assert.deepEqual(gelesen("Kurs 2027-01-07 at 3pm for 2 hours"), ["Kurs", "7.1. 17:00", "7.1. 15:00"]);
  assert.deepEqual(gelesen("Party 2027-12-31 22:00-02:00"), ["Party", "1.1. 2:00", "31.12. 22:00"]);
  assert.deepEqual(gelesen("Frist 2027-01-07T10:00"), ["Frist 2027-01-07T10:00", "", ""]); // technische Angabe bleibt Text
});

test("Schnellfenster: Nummern, Versionen und Spielstände im Titel sind keine Uhrzeit und kein Datum", () => {
  for (const t of ["Kapitel 3-4 lesen", "Kauf 3.5 Liter Milch", "Team 2:1 gewonnen", "Tel. 01 234 56 78", "Arzt 10.30", "Mai 2027 planen"]) {
    assert.deepEqual(gelesen(t), [t, "", ""], t);
  }
  assert.deepEqual(gelesen("Raum 4.12 Besprechung 14 Uhr"), ["Raum 4.12 Besprechung", "20.1. 15:00", "20.1. 14:00"]);
  assert.deepEqual(gelesen("Flug LH 1234 am 6.1. um 6:05"), ["Flug LH 1234", "6.1. 7:05", "6.1. 6:05"]);
});

// Ein Zeitraum aus zwei Tagen wird nicht erkannt: Nur ein Tag davon zählt, der andere bleibt als Bruchstück im Titel
// („Urlaub vom bis 9.1.“). Richtig wäre der ganze Zeitraum oder gar nichts erkannt
for (const [titel, tag] of [["Urlaub vom 5.1. bis 9.1.", "5.1. 0:00"], ["Urlaub 5.1. - 9.1.", "5.1. 0:00"], ["Urlaub 5.-9. Januar", "5.1. 0:00"],
  ["Vacation Jan 5-9", "5.1. 0:00"], ["Kurs 2027-01-07 - 2027-01-09", "7.1. 0:00"]]) {
  bekannterFehler(`Schnellfenster: „${titel}“ beginnt am ersten Tag oder bleibt ganz Text, ohne Bruchstücke im Titel`, () => {
    const [name, , start] = gelesen(titel);
    assert.ok(name == titel && !start || /^\p{L}+$/u.test(name) && start == tag, `${name} | ${start}`);
  });
}
