// Erinnern (Remind, extension/api/mail.js): gemerkte Erinnerungen gehen nicht verloren
import { test } from "node:test";
import assert from "node:assert/strict";
import { lade } from "./lader.mjs";

const PREF = "extensions.mailcards.reminders";

function ordner(name, msgs = []) {
  return {
    URI: `imap://x/${name}`, name,
    msgDatabase: { getMsgHdrForMessageID: id => msgs.find(m => m.messageId == id) || null },
    markMessagesRead() {},
  };
}

test("Erinnern: erneut erinnern an eine Mail im Ordner „Erinnern“ verschiebt nur die Zeit, die Erinnerung bleibt", async () => {
  const { Remind, prefs } = lade();
  const inbox = ordner("INBOX"), remind = ordner("Remind Me");
  const hdr = { messageId: "a@x", folder: remind, mime2DecodedSubject: "Hallo" };
  prefs.set(PREF, JSON.stringify([{ id: "a@x", at: 1000, back: inbox.URI, folder: remind.URI, subject: "Hallo" }]));
  Remind.folderFor = async () => remind;
  const moves = [];
  Remind.move = async (...args) => moves.push(args);
  const when = new Date(5000);
  await Remind.remind([hdr], when);
  const list = JSON.parse(prefs.get(PREF));
  assert.equal(list.length, 1);
  assert.equal(list[0].id, "a@x");
  assert.equal(list[0].at, 5000);
  assert.equal(list[0].back, inbox.URI);
  assert.equal(moves.length, 0);
});

test("Erinnern: eine Erinnerung, die während der Prüfung fälliger Mails dazukommt, bleibt erhalten", async () => {
  const { Remind, prefs, context } = lade();
  const fällig = { messageId: "alt@x" };
  const remind = ordner("Remind Me", [fällig]), inbox = ordner("INBOX");
  const ordnerFür = { [remind.URI]: remind, [inbox.URI]: inbox };
  context.MailServices = { folderLookup: { getFolderForURL: uri => ordnerFür[uri] } };
  context.setTimeout = (fn, ms) => setTimeout(fn, Math.min(ms, 10)); // Thunderbirds Zeitgeber ist im Lader eine Attrappe
  prefs.set(PREF, JSON.stringify([{ id: "alt@x", at: 1, back: inbox.URI, folder: remind.URI, subject: "Alt" }]));
  Remind.notify = () => {};
  // während die fällige Mail zurückwandert, erinnert der Nutzer an eine andere
  Remind.move = async () => {
    const list = Remind.list();
    list.push({ id: "neu@x", at: Date.now() + 3600e3, back: inbox.URI, folder: remind.URI, subject: "Neu" });
    Remind.save(list);
    return true;
  };
  await Remind.check();
  const ids = JSON.parse(prefs.get(PREF)).map(e => e.id);
  assert.deepEqual(ids, ["neu@x"]);
});

test("Erinnern: lehnt der Server das Zurückschieben ab, bleibt die Erinnerung (keine Mitteilung)", async () => {
  const { Remind, prefs, context } = lade();
  const remind = ordner("Remind Me", [{ messageId: "a@x" }]), inbox = ordner("INBOX");
  const ordnerFür = { [remind.URI]: remind, [inbox.URI]: inbox };
  context.MailServices = { folderLookup: { getFolderForURL: uri => ordnerFür[uri] } };
  context.setTimeout = (fn, ms) => setTimeout(fn, Math.min(ms, 10));
  prefs.set(PREF, JSON.stringify([{ id: "a@x", at: Date.now() - 1000, back: inbox.URI, folder: remind.URI, subject: "A" }]));
  const mitteilungen = [];
  Remind.notify = e => mitteilungen.push(e.id);
  Remind.move = async () => false; // onStopCopy mit Fehlerstatus
  await Remind.check();
  assert.deepEqual(JSON.parse(prefs.get(PREF)).map(e => e.id), ["a@x"]);
  assert.deepEqual(mitteilungen, []);
});

test("Erinnern: lehnt der Server das Zurückschieben länger als einen Tag ab, gibt halo.spaces auf (keine endlosen Versuche)", async () => {
  const { Remind, prefs, context } = lade();
  const remind = ordner("Remind Me", [{ messageId: "a@x" }]), inbox = ordner("INBOX");
  const ordnerFür = { [remind.URI]: remind, [inbox.URI]: inbox };
  context.MailServices = { folderLookup: { getFolderForURL: uri => ordnerFür[uri] } };
  context.setTimeout = (fn, ms) => setTimeout(fn, Math.min(ms, 10));
  prefs.set(PREF, JSON.stringify([{ id: "a@x", at: Date.now() - 26 * 3600e3, tried: Date.now() - 25 * 3600e3, back: inbox.URI, folder: remind.URI, subject: "A" }]));
  const mitteilungen = [];
  Remind.notify = e => mitteilungen.push(e.id);
  Remind.move = async () => false;
  await Remind.check();
  // seit dem Start erst kurz versucht: noch nicht aufgeben
  assert.equal(JSON.parse(prefs.get(PREF)).length, 1);
  Remind.failing.forEach((t, k) => Remind.failing.set(k, t - 11 * 60e3));
  await Remind.check();
  assert.deepEqual(JSON.parse(prefs.get(PREF)), []);
  assert.deepEqual(mitteilungen, []);
});

test("Erinnern: kennt die Datenbank des Ordners „Erinnern“ die Mail nicht (IMAP ohne Offline-Synchronisierung), wird der Ordner abgerufen", async () => {
  const { Remind, prefs, context } = lade();
  const remind = ordner("Remind Me"), inbox = ordner("INBOX");
  let abgerufen = 0;
  remind.updateFolder = () => abgerufen++;
  const ordnerFür = { [remind.URI]: remind, [inbox.URI]: inbox };
  context.MailServices = { folderLookup: { getFolderForURL: uri => ordnerFür[uri] } };
  prefs.set(PREF, JSON.stringify([{ id: "a@x", at: Date.now() - 1000, back: inbox.URI, folder: remind.URI, subject: "A" }]));
  await Remind.check();
  assert.equal(abgerufen, 1);
  assert.deepEqual(JSON.parse(prefs.get(PREF)).map(e => e.id), ["a@x"]);
});

test("Erinnern: nur für Mails, die man verschieben kann – Kontextmenü und Menüleiste fragen dieselbe Regel", () => {
  const { Remind, context } = lade();
  const F = { Drafts: 0x400, Queue: 0x800, Templates: 0x400000 };
  context.Ci = { nsMsgFolderFlags: F };
  const mail = (flags = 0, type = "imap") => ({ folder: { isSpecialFolder: f => !!(f & flags), server: { type } } });
  assert.equal(Remind.canRemind([mail()]), true);
  assert.equal(Remind.canRemind([]), false);
  assert.equal(Remind.canRemind([mail(), mail(F.Drafts)]), false);
  assert.equal(Remind.canRemind([mail(F.Queue)]), false);
  assert.equal(Remind.canRemind([mail(F.Templates)]), false);
  assert.equal(Remind.canRemind([mail(0, "nntp")]), false);
  assert.equal(Remind.canRemind([{ folder: null }]), false);
  // ohne Löschrecht (geteilter, nur lesbarer Ordner): keine Erinnerung; fehlendes Feld gilt als erlaubt
  assert.equal(Remind.canRemind([{ folder: { canDeleteMessages: false, isSpecialFolder: () => false, server: { type: "imap" } } }]), false);
});

test("Erinnern: war Thunderbird tagelang zu, kommt die Mail trotzdem zurück, auch wenn sie erst abgerufen werden muss und das Netz noch fehlt", async () => {
  const { Remind, prefs, context } = lade();
  const msgs = [];
  const remind = ordner("Remind Me", msgs), inbox = ordner("INBOX");
  let abgerufen = 0;
  remind.updateFolder = () => abgerufen++;
  const ordnerFür = { [remind.URI]: remind, [inbox.URI]: inbox };
  context.MailServices = { folderLookup: { getFolderForURL: uri => ordnerFür[uri] } };
  context.setTimeout = (fn, ms) => setTimeout(fn, Math.min(ms, 10));
  prefs.set(PREF, JSON.stringify([{ id: "a@x", at: Date.now() - 3 * 24 * 3600e3, back: inbox.URI, folder: remind.URI, subject: "A" }]));
  Remind.notify = () => {};
  const list = () => JSON.parse(prefs.get(PREF));
  await Remind.check();
  assert.deepEqual([list().length, abgerufen], [1, 1]);
  // jetzt bekannt, der Server lehnt noch ab, dann klappt es
  msgs.push({ messageId: "a@x" });
  let netz = false;
  Remind.move = async () => netz;
  await Remind.check();
  assert.equal(list().length, 1);
  netz = true;
  await Remind.check();
  assert.deepEqual(list(), []);
});

test("Erinnern: zwei Erinnerungen kurz hintereinander, während der Ordner erst angelegt wird – beide bleiben", async () => {
  const { Remind, prefs } = lade();
  const inbox = ordner("INBOX"), remind = ordner("Remind Me");
  let angelegt;
  const warten = new Promise(r => { angelegt = r; });
  Remind.folderFor = async () => (await warten, remind);
  Remind.move = async () => true;
  const mail = id => ({ messageId: id, folder: inbox, mime2DecodedSubject: id });
  const beide = [Remind.remind([mail("a@x")], new Date(5000)), Remind.remind([mail("b@x")], new Date(6000))];
  angelegt();
  await Promise.all(beide);
  assert.deepEqual(JSON.parse(prefs.get(PREF)).map(e => e.id), ["a@x", "b@x"]);
});

// Prüfzeitgeber von Erinnern und Später senden: als Modul-Zeitgeber, nicht am
// Hauptfenster – sonst endeten sie mit dem ersten Hauptfenster (ein zweites
// bleibt offen), und start() setzte sie nie wieder auf
for (const name of ["Remind", "SendLater"]) {
  test(`${name}: Prüfzeitgeber hängt nicht am Hauptfenster`, () => {
    const x = lade();
    const obj = x[name];
    const fenster = [];
    const win = { setInterval: () => fenster.push("setInterval"), setTimeout: () => fenster.push("setTimeout"), clearInterval() {} };
    x.context.Services.wm.getMostRecentWindow = () => win;
    const modul = [];
    x.context.setInterval = () => (modul.push("setInterval"), 1);
    x.context.setTimeout = () => (modul.push("setTimeout"), 1);
    x.context.clearInterval = () => {};
    obj.ensureHeaderIndexed = () => {};
    x.context.enhancer = { restorers: [] }; // Erweiterung läuft
    obj.start();
    assert.deepEqual(fenster, []);
    assert.ok(modul.includes("setInterval"));
  });

  // Update ohne Neustart: startet die alte Fassung noch ohne Hauptfenster und wird dann abgebaut, darf ihr
  // Warten auf das Fenster keinen zweiten Prüfer mehr anlegen (zwei Prüfer könnten dieselbe Mail zweimal ablegen)
  test(`${name}: nach dem Abbau startet kein Prüfer mehr, auch nicht aus dem Warten auf das Hauptfenster`, () => {
    const x = lade();
    const obj = x[name];
    const wecker = new Map();
    let nr = 0, laufend = 0;
    x.context.setTimeout = f => (wecker.set(++nr, f), nr);
    x.context.clearTimeout = id => wecker.delete(id);
    x.context.setInterval = () => (laufend++, ++nr);
    x.context.clearInterval = id => id && laufend--;
    obj.ensureHeaderIndexed = () => {};
    obj.check = () => assert.fail("check nach dem Abbau");
    let win = null;
    x.context.Services.wm.getMostRecentWindow = () => win;
    const enhancer = { restorers: [] };
    x.context.enhancer = enhancer;
    obj.start(); // noch kein Hauptfenster: wartet
    assert.equal(wecker.size, 1);
    for (const r of enhancer.restorers.splice(0)) {
      r(); // Abbau
    }
    x.context.enhancer = null;
    win = {};
    for (const f of [...wecker.values()]) {
      f();
    }
    assert.deepEqual([wecker.size, laufend], [0, 0]);
    // neue Fassung startet: genau ein Prüfer, beim nächsten Abbau wieder keiner
    const neu = { restorers: [] };
    x.context.enhancer = neu;
    obj.start();
    obj.start();
    assert.deepEqual([laufend, wecker.size, neu.restorers.length], [1, 1, 1]);
    neu.restorers.splice(0).forEach(r => r());
    assert.deepEqual([laufend, wecker.size], [0, 0]);
  });
}

test("Erinnern: nach langem Ruhezustand wird nicht beim ersten Fehlversuch aufgegeben", async () => {
  const { Remind, prefs, context } = lade();
  const remind = ordner("Remind Me", [{ messageId: "a@x" }]), inbox = ordner("INBOX");
  const ordnerFür = { [remind.URI]: remind, [inbox.URI]: inbox };
  context.MailServices = { folderLookup: { getFolderForURL: uri => ordnerFür[uri] } };
  context.setTimeout = (fn, ms) => setTimeout(fn, Math.min(ms, 10));
  prefs.set(PREF, JSON.stringify([{ id: "a@x", at: Date.now() - 1000, back: inbox.URI, folder: remind.URI, subject: "A" }]));
  Remind.notify = () => {};
  let netz = false;
  Remind.move = async () => netz;
  await Remind.check(); // erster Fehlversuch vor dem Ruhezustand
  // drei Tage Ruhezustand: gespeicherter erster Versuch, Merker im Speicher und letzte Prüfung liegen so weit zurück
  const alt = Date.now() - 3 * 24 * 3600e3;
  prefs.set(PREF, JSON.stringify(JSON.parse(prefs.get(PREF)).map(e => ({ ...e, tried: alt }))));
  Remind.failing.forEach((t, k) => Remind.failing.set(k, alt));
  Remind.beat = alt;
  await Remind.check(); // gleich nach dem Aufwachen, Netz fehlt noch
  assert.equal(JSON.parse(prefs.get(PREF)).length, 1);
  netz = true;
  await Remind.check();
  assert.deepEqual(JSON.parse(prefs.get(PREF)), []);
});

function konto(n) {
  const remind = ordner(`Remind Me${n}`, [{ messageId: "a@x" }]), inbox = ordner(`INBOX${n}`);
  return { remind, inbox };
}

test("Erinnern: dieselbe Mail in zwei Konten ergibt zwei Einträge, die Erinnerung der ersten Kopie bleibt", async () => {
  const { Remind, prefs } = lade();
  const A = konto("A"), B = konto("B");
  const hdrA = { messageId: "a@x", folder: A.inbox, mime2DecodedSubject: "S" };
  const hdrB = { messageId: "a@x", folder: B.inbox, mime2DecodedSubject: "S" };
  Remind.folderFor = async h => (h == hdrA ? A.remind : B.remind);
  Remind.move = async () => true;
  await Remind.remind([hdrA], new Date(5000));
  await Remind.remind([hdrB], new Date(5000));
  const list = JSON.parse(prefs.get(PREF));
  assert.equal(list.length, 2);
  assert.deepEqual(list.map(e => e.back).sort(), [A.inbox.URI, B.inbox.URI].sort());
});

test("Erinnern: zwei Kopien mit gleicher Fälligkeit, eine scheitert: nur der gelungene Eintrag verschwindet", async () => {
  const { Remind, prefs, context } = lade();
  const A = konto("A"), B = konto("B");
  const ordnerFür = { [A.remind.URI]: A.remind, [A.inbox.URI]: A.inbox, [B.remind.URI]: B.remind, [B.inbox.URI]: B.inbox };
  context.MailServices = { folderLookup: { getFolderForURL: uri => ordnerFür[uri] } };
  context.setTimeout = (fn, ms) => setTimeout(fn, Math.min(ms, 10));
  const at = Date.now() - 1000;
  prefs.set(PREF, JSON.stringify([
    { id: "a@x", at, back: A.inbox.URI, folder: A.remind.URI, subject: "S" },
    { id: "a@x", at, back: B.inbox.URI, folder: B.remind.URI, subject: "S" },
  ]));
  Remind.notify = () => {};
  Remind.move = async (src) => src == A.remind;
  await Remind.check();
  const list = JSON.parse(prefs.get(PREF));
  assert.equal(list.length, 1);
  assert.equal(list[0].folder, B.remind.URI);
  assert.ok(list[0].tried);
});

test("Erinnern: liegt die Kopie schon in „Erinnern“ von Konto B, bekommt nur deren Eintrag die neue Zeit", async () => {
  const { Remind, prefs } = lade();
  const A = konto("A"), B = konto("B");
  prefs.set(PREF, JSON.stringify([
    { id: "a@x", at: 1000, back: A.inbox.URI, folder: A.remind.URI, subject: "S" },
    { id: "a@x", at: 1000, back: B.inbox.URI, folder: B.remind.URI, subject: "S" },
  ]));
  const hdr = { messageId: "a@x", folder: B.remind, mime2DecodedSubject: "S" };
  Remind.folderFor = async () => B.remind;
  Remind.move = async () => true;
  await Remind.remind([hdr], new Date(5000));
  const list = JSON.parse(prefs.get(PREF));
  const a = list.find(e => e.folder == A.remind.URI), b = list.find(e => e.folder == B.remind.URI);
  assert.equal(a.at, 1000);
  assert.equal(b.at, 5000);
  assert.equal(b.back, B.inbox.URI);
});

function zweiFaellige(prefs, context, erster) {
  const remind = ordner("Remind Me", [{ messageId: "b@x" }]), inbox = ordner("INBOX");
  const kaputt = { ...ordner("Remind Me kaputt"), URI: "imap://x/kaputt" };
  Object.defineProperties(kaputt, Object.getOwnPropertyDescriptors(erster));
  const ordnerFür = { [remind.URI]: remind, [inbox.URI]: inbox, [kaputt.URI]: kaputt };
  context.MailServices = { folderLookup: { getFolderForURL: uri => ordnerFür[uri] } };
  context.setTimeout = (fn, ms) => setTimeout(fn, Math.min(ms, 10));
  const at = Date.now() - 1000;
  prefs.set(PREF, JSON.stringify([
    { id: "a@x", at, back: inbox.URI, folder: kaputt.URI, subject: "A" },
    { id: "b@x", at, back: inbox.URI, folder: remind.URI, subject: "B" },
  ]));
  return { remind, inbox, kaputt };
}

test("Erinnern: wirft der Ordner des ersten Eintrags, kommt der zweite trotzdem zurück und der erste trägt „tried“", async () => {
  const { Remind, prefs, context } = lade();
  zweiFaellige(prefs, context, { get msgDatabase() { throw new Error("Datenbank unlesbar"); } });
  Remind.notify = () => {};
  Remind.move = async () => true;
  await Remind.check();
  const list = JSON.parse(prefs.get(PREF));
  assert.deepEqual(list.map(e => e.id), ["a@x"]);
  assert.ok(list[0].tried);
});

test("Erinnern: wirft das Markieren beim ersten Eintrag, kommt der zweite trotzdem zurück", async () => {
  const { Remind, prefs, context } = lade();
  zweiFaellige(prefs, context, {
    msgDatabase: { getMsgHdrForMessageID: () => ({ messageId: "a@x" }) },
    markMessagesRead() { throw new Error("kaputt"); },
  });
  Remind.notify = () => {};
  Remind.move = async () => true;
  await Remind.check();
  const list = JSON.parse(prefs.get(PREF));
  assert.deepEqual(list.map(e => e.id), ["a@x"]);
  assert.ok(list[0].tried);
});

test("Erinnern: ohne Rückruf des Kopierdiensts endet das Verschieben nach dem Zeitlimit mit null, ein später Rückruf tut nichts", async () => {
  const { Remind, context } = lade();
  let listener;
  context.MailServices = { copy: { copyMessages: (...a) => { listener = a[4]; } } };
  context.Components = { isSuccessCode: s => s == 0 };
  context.setTimeout = setTimeout;
  context.clearTimeout = clearTimeout;
  const r = await Remind.move({}, [{}], { URI: "x" }, 20);
  assert.equal(r, null);
  listener.onStopCopy(0); // verspäteter Abschluss: kein Fehler
  context.MailServices = { copy: { copyMessages: (...a) => a[4].onStopCopy(1) } };
  assert.equal(await Remind.move({}, [{}], { URI: "x" }, 20), false);
  context.MailServices = { copy: { copyMessages: () => { throw new Error("wirft"); } } };
  assert.equal(await Remind.move({}, [{}], { URI: "x" }, 20), false);
});

test("Erinnern: fehlt die Mail in „Erinnern“ und liegt eine mit gleicher Message-ID im Herkunftsordner, bleibt der Eintrag, genau eine Mitteilung", async () => {
  const { Remind, prefs, context } = lade();
  const remind = ordner("Remind Me"), inbox = ordner("INBOX", [{ messageId: "a@x" }]);
  const ordnerFür = { [remind.URI]: remind, [inbox.URI]: inbox };
  context.MailServices = { folderLookup: { getFolderForURL: uri => ordnerFür[uri] } };
  context.setTimeout = (fn, ms) => setTimeout(fn, Math.min(ms, 10));
  prefs.set(PREF, JSON.stringify([{ id: "a@x", at: Date.now() - 1000, back: inbox.URI, folder: remind.URI, subject: "A" }]));
  const mitteilungen = [];
  Remind.notify = e => mitteilungen.push(e.id);
  await Remind.check(); // erste Prüfung: noch nicht gewartet
  assert.equal(JSON.parse(prefs.get(PREF)).length, 1);
  assert.deepEqual(mitteilungen, []);
  Remind.failing.forEach((t, k) => Remind.failing.set(k, Date.now() - 11 * 60e3));
  await Remind.check(); // nach zehn Minuten: Eintrag bleibt, eine Mitteilung
  const list = JSON.parse(prefs.get(PREF));
  assert.equal(list.length, 1);
  assert.equal(list[0].told, true);
  assert.deepEqual(mitteilungen, ["a@x"]);
  Remind.failing.forEach((t, k) => Remind.failing.set(k, Date.now() - 12 * 60e3));
  await Remind.check();
  assert.equal(JSON.parse(prefs.get(PREF)).length, 1);
  assert.deepEqual(mitteilungen, ["a@x"]);
});

test("Erinnern: Herkunftsordner weg: nach zehn Minuten Wartezeit kommt die Mail in den Posteingang des Kontos", async () => {
  const { Remind, prefs, context } = lade();
  const remind = ordner("Remind Me", [{ messageId: "a@x" }]), inbox = ordner("INBOX");
  remind.server = { rootFolder: { getFolderWithFlags: () => inbox } };
  const ordnerFür = { [remind.URI]: remind, [inbox.URI]: inbox };
  context.Ci = { ...context.Ci, nsMsgFolderFlags: { Inbox: 0x1000 } };
  context.MailServices = { folderLookup: { getFolderForURL: uri => ordnerFür[uri] } };
  context.setTimeout = (fn, ms) => setTimeout(fn, Math.min(ms, 10));
  prefs.set(PREF, JSON.stringify([{ id: "a@x", at: Date.now() - 1000, back: "imap://x/umbenannt", folder: remind.URI, subject: "A" }]));
  const mitteilungen = [], ziele = [];
  Remind.notify = e => mitteilungen.push(e.id);
  Remind.move = async (src, hdrs, dest) => { ziele.push(dest); return true; };
  await Remind.check();
  assert.deepEqual(ziele, []);
  assert.equal(JSON.parse(prefs.get(PREF)).length, 1);
  Remind.failing.forEach((t, k) => Remind.failing.set(k, Date.now() - 11 * 60e3));
  await Remind.check();
  assert.deepEqual(ziele, [inbox]);
  assert.deepEqual(mitteilungen, ["a@x"]);
  assert.deepEqual(JSON.parse(prefs.get(PREF)), []);
});

test("Erinnern: Ordner „Erinnern“ unbekannt: nach der Wartezeit genau eine Mitteilung, der Eintrag trägt „told“", async () => {
  const { Remind, prefs, context } = lade();
  const inbox = ordner("INBOX");
  context.MailServices = { folderLookup: { getFolderForURL: uri => (uri == inbox.URI ? inbox : null) } };
  context.setTimeout = (fn, ms) => setTimeout(fn, Math.min(ms, 10));
  prefs.set(PREF, JSON.stringify([{ id: "a@x", at: Date.now() - 1000, back: inbox.URI, folder: "imap://x/weg", subject: "A" }]));
  const mitteilungen = [];
  Remind.notify = e => mitteilungen.push(e.id);
  await Remind.check();
  assert.deepEqual(mitteilungen, []);
  Remind.failing.forEach((t, k) => Remind.failing.set(k, Date.now() - 11 * 60e3));
  await Remind.check();
  assert.deepEqual(mitteilungen, ["a@x"]);
  const list = JSON.parse(prefs.get(PREF));
  assert.equal(list.length, 1);
  assert.equal(list[0].told, true);
  Remind.failing.forEach((t, k) => Remind.failing.set(k, Date.now() - 12 * 60e3));
  await Remind.check();
  assert.deepEqual(mitteilungen, ["a@x"]);
});

test("Erinnern: unveränderter Herkunftsordner: die Mail geht dorthin zurück, genau eine Mitteilung", async () => {
  const { Remind, prefs, context } = lade();
  const remind = ordner("Remind Me", [{ messageId: "a@x" }]), inbox = ordner("INBOX");
  const ordnerFür = { [remind.URI]: remind, [inbox.URI]: inbox };
  context.MailServices = { folderLookup: { getFolderForURL: uri => ordnerFür[uri] } };
  context.setTimeout = (fn, ms) => setTimeout(fn, Math.min(ms, 10));
  prefs.set(PREF, JSON.stringify([{ id: "a@x", at: Date.now() - 1000, back: inbox.URI, folder: remind.URI, subject: "A" }]));
  const mitteilungen = [], ziele = [];
  Remind.notify = e => mitteilungen.push(e.id);
  Remind.move = async (src, hdrs, dest) => { ziele.push(dest); return true; };
  await Remind.check();
  assert.deepEqual(ziele, [inbox]);
  assert.deepEqual(mitteilungen, ["a@x"]);
});

function zuruecklegen(dests, moveErgebnis) {
  const { Remind, prefs } = lade();
  const A = konto("A"), B = konto("B");
  const hdrs = [
    { messageId: "a@x", folder: A.inbox, mime2DecodedSubject: "Eins" },
    { messageId: "b@x", folder: B.inbox, mime2DecodedSubject: "Zwei" },
  ];
  Remind.folderFor = async h => dests({ A, B }, h, hdrs);
  const mitteilungen = [];
  Remind.notify = (m, titel) => mitteilungen.push([m.subject, titel]);
  Remind.move = async src => moveErgebnis(src, { A, B });
  return { Remind, prefs, A, B, hdrs, mitteilungen };
}

test("Erinnern: lehnt der Kopierdienst das Zurücklegen ab, wird der Eintrag gestrichen und „Reminder Not Set“ gemeldet", async () => {
  const t = zuruecklegen(({ A }) => A.remind, () => false);
  await t.Remind.remind([t.hdrs[0]], new Date(5000));
  assert.deepEqual(JSON.parse(t.prefs.get(PREF)), []);
  assert.deepEqual(t.mitteilungen, [["Eins", "Reminder Not Set"]]);
});

test("Erinnern: Zeitlimit beim Zurücklegen (null): Eintrag bleibt, keine Meldung", async () => {
  const t = zuruecklegen(({ A }) => A.remind, () => null);
  await t.Remind.remind([t.hdrs[0]], new Date(5000));
  assert.equal(JSON.parse(t.prefs.get(PREF)).length, 1);
  assert.deepEqual(t.mitteilungen, []);
});

test("Erinnern: ließ sich der Ordner „Erinnern“ nicht anlegen, kein Eintrag und eine Meldung", async () => {
  const t = zuruecklegen(() => null, () => true);
  await t.Remind.remind([t.hdrs[0]], new Date(5000));
  assert.deepEqual(JSON.parse(t.prefs.get(PREF)), []);
  assert.deepEqual(t.mitteilungen, [["Eins", "Reminder Not Set"]]);
});

test("Erinnern: scheitert nur eine von zwei Gruppen, bleibt der andere Eintrag samt fremder Erinnerung, eine Meldung", async () => {
  const t = zuruecklegen(({ A, B }, h, hdrs) => (h == hdrs[0] ? A.remind : B.remind), (src, { A }) => src != A.inbox);
  t.prefs.set(PREF, JSON.stringify([{ id: "fremd@x", at: 9, back: "imap://x/o", folder: "imap://x/r", subject: "F" }]));
  await t.Remind.remind(t.hdrs, new Date(5000));
  const ids = JSON.parse(t.prefs.get(PREF)).map(e => e.id).sort();
  assert.deepEqual(ids, ["b@x", "fremd@x"]);
  assert.deepEqual(t.mitteilungen, [["Eins", "Reminder Not Set"]]);
});

test("Erinnern: gelungenes Zurücklegen meldet nichts", async () => {
  const t = zuruecklegen(({ A }) => A.remind, () => true);
  await t.Remind.remind([t.hdrs[0]], new Date(5000));
  assert.equal(JSON.parse(t.prefs.get(PREF)).length, 1);
  assert.deepEqual(t.mitteilungen, []);
});

// R2 bis R4 (Kette 1): kein zweiter Auftrag hinter einem hängenden, Ablehnung streicht nichts Fremdes
test("Erinnern: Zeitlimit ohne Rückruf sperrt die Mail, der späte Rückruf gibt sie frei", async () => {
  const { Remind, context } = lade();
  let listener;
  context.MailServices = { copy: { copyMessages: (...a) => { listener = a[4]; } } };
  context.Components = { isSuccessCode: s => s == 0 };
  context.setTimeout = setTimeout;
  context.clearTimeout = clearTimeout;
  const quelle = { URI: "imap://x/INBOX" };
  assert.equal(await Remind.move(quelle, [{ messageId: "a@x" }], { URI: "x" }, 20), null);
  assert.equal(Remind.waiting("a@x", quelle.URI), true);
  assert.equal(Remind.waiting("a@x", quelle.URI, Date.now() + 11 * 60 * 1000), false);
  listener.onStopCopy(0);
  assert.equal(Remind.waiting("a@x", quelle.URI), false);
});

function faellig(Remind, prefs, context) {
  const remind = ordner("Remind Me", [{ messageId: "a@x" }]), inbox = ordner("INBOX");
  const ordnerFür = { [remind.URI]: remind, [inbox.URI]: inbox };
  context.MailServices = { folderLookup: { getFolderForURL: uri => ordnerFür[uri] } };
  context.setTimeout = (fn, ms) => setTimeout(fn, Math.min(ms, 10));
  prefs.set(PREF, JSON.stringify([{ id: "a@x", at: Date.now() - 1000, back: inbox.URI, folder: remind.URI, subject: "A" }]));
  Remind.notify = () => {};
  return { remind, inbox };
}

test("Erinnern: fälliger Eintrag, Zurücklegen hängt noch: kein zweiter Auftrag, Eintrag bleibt", async () => {
  const { Remind, prefs, context } = lade();
  const { remind } = faellig(Remind, prefs, context);
  Remind.hung.set("a@x\n" + remind.URI, Date.now());
  let aufrufe = 0;
  Remind.move = async () => { aufrufe++; return true; };
  await Remind.check();
  assert.equal(aufrufe, 0);
  const list = JSON.parse(prefs.get(PREF));
  assert.equal(list.length, 1);
  assert.ok(list[0].tried);
});

test("Erinnern: fälliger Eintrag, Sperre älter als zehn Minuten: genau ein neuer Auftrag", async () => {
  const { Remind, prefs, context } = lade();
  const { remind } = faellig(Remind, prefs, context);
  Remind.hung.set("a@x\n" + remind.URI, Date.now() - 11 * 60 * 1000);
  let aufrufe = 0;
  Remind.move = async () => { aufrufe++; return true; };
  await Remind.check();
  assert.equal(aufrufe, 1);
});

test("Erinnern: erneutes Erinnern einer Mail mit hängendem Auftrag stellt keinen zweiten, die Zeit wird neu", async () => {
  const { Remind, prefs } = lade();
  const A = konto("A");
  const hdr = { messageId: "a@x", folder: A.inbox, mime2DecodedSubject: "S" };
  Remind.folderFor = async () => A.remind;
  Remind.hung.set("a@x\n" + A.inbox.URI, Date.now());
  let aufrufe = 0;
  Remind.move = async () => { aufrufe++; return true; };
  await Remind.remind([hdr], new Date(7000));
  assert.equal(aufrufe, 0);
  const list = JSON.parse(prefs.get(PREF));
  assert.equal(list.length, 1);
  assert.equal(list[0].at, 7000);
});

test("Erinnern: R3, Ablehnung bei zweiter Kopie derselben Message-ID: der ältere Eintrag kommt zurück, eine Meldung", async () => {
  const t = zuruecklegen(({ A }) => A.remind, () => false);
  const alt = { id: "a@x", at: 1000, back: "imap://x/X", folder: t.A.remind.URI, subject: "Eins" };
  t.prefs.set(PREF, JSON.stringify([alt]));
  await t.Remind.remind([t.hdrs[0]], new Date(5000));
  assert.deepEqual(JSON.parse(t.prefs.get(PREF)), [alt]);
  assert.deepEqual(t.mitteilungen, [["Eins", "Reminder Not Set"]]);
});

function gruppe(lokal) {
  const { Remind, prefs } = lade();
  const inbox = ordner("INBOX", [{ messageId: "a@x" }, { messageId: "b@x" }]);
  const remind = ordner("Remind Me", [{ messageId: "a@x" }]); // nur die erste Mail wurde noch kopiert
  if (lokal) {
    remind.server = { type: "none" };
  }
  const hdrs = [
    { messageId: "a@x", folder: inbox, mime2DecodedSubject: "Eins" },
    { messageId: "b@x", folder: inbox, mime2DecodedSubject: "Zwei" },
  ];
  Remind.folderFor = async () => remind;
  const mitteilungen = [];
  Remind.notify = (m, titel) => mitteilungen.push([m.subject, titel]);
  Remind.move = async () => false;
  return { Remind, prefs, hdrs, mitteilungen };
}

test("Erinnern: R4, Lokale Ordner: abgelehnt, die schon kopierte Mail behält den Eintrag, nur die andere wird gemeldet", async () => {
  const t = gruppe(true);
  await t.Remind.remind(t.hdrs, new Date(5000));
  assert.deepEqual(JSON.parse(t.prefs.get(PREF)).map(e => [e.id, e.at]), [["a@x", 5000]]);
  assert.deepEqual(t.mitteilungen, [["Zwei", "Reminder Not Set"]]);
});

test("Erinnern: R4, IMAP: abgelehnt heißt nichts verschoben, beide Einträge weg, zwei Meldungen", async () => {
  const t = gruppe(false);
  await t.Remind.remind(t.hdrs, new Date(5000));
  assert.deepEqual(JSON.parse(t.prefs.get(PREF)), []);
  assert.deepEqual(t.mitteilungen, [["Eins", "Reminder Not Set"], ["Zwei", "Reminder Not Set"]]);
});

// Kette 15i: zwei Kopien derselben Mail aus zwei Ordnern, eine Gruppe wird abgelehnt
test("Erinnern: zwei Kopien derselben Mail aus zwei Ordnern, eine Gruppe abgelehnt: nur deren Eintrag fällt weg", async () => {
  const { Remind, prefs } = lade();
  const inbox = ordner("INBOX"), sent = ordner("Sent"), remind = ordner("Remind Me");
  const hdrs = [
    { messageId: "a@x", folder: inbox, mime2DecodedSubject: "S" },
    { messageId: "a@x", folder: sent, mime2DecodedSubject: "S" },
  ];
  Remind.folderFor = async () => remind;
  Remind.notify = () => {};
  Remind.move = async src => src != inbox;
  await Remind.remind(hdrs, new Date(5000));
  const list = JSON.parse(prefs.get(PREF));
  assert.deepEqual(list.map(e => e.back), [sent.URI]);
});

test("Erinnern: Feed-Konten (rss) gelten wie lokale Ordner: schon kopierte Mail bleibt mit Eintrag, keine Meldung", async () => {
  const { Remind, prefs } = lade();
  const inbox = ordner("INBOX"), remind = ordner("Remind Me", [{ messageId: "a@x" }]);
  remind.server = { type: "rss" };
  Remind.folderFor = async () => remind;
  const meldungen = [];
  Remind.notify = m => meldungen.push(m.id);
  Remind.move = async () => false;
  await Remind.remind([{ messageId: "a@x", folder: inbox, mime2DecodedSubject: "S" }], new Date(5000));
  assert.equal(JSON.parse(prefs.get(PREF)).length, 1);
  assert.deepEqual(meldungen, []);
});

// K F4: lokales bzw. POP-Konto, „Gesendet“ gelingt zuerst, der Posteingang wird abgelehnt. Die Kopie aus „Gesendet“ liegt
// schon in „Erinnern“ und darf die abgelehnte nicht als verschoben ausgeben: deren Eintrag fällt weg, Meldung kommt
test("Erinnern: zwei Kopien, POP-Konto, die zweite abgelehnt: die schon verschobene erste verschluckt die Meldung nicht", async () => {
  const { Remind, prefs } = lade();
  const msgs = [];
  const sent = ordner("Sent"), inbox = ordner("INBOX"), remind = ordner("Remind Me", msgs);
  remind.server = { type: "pop3" };
  const hdrs = [
    { messageId: "a@x", folder: sent, mime2DecodedSubject: "S" },
    { messageId: "a@x", folder: inbox, mime2DecodedSubject: "S" },
  ];
  Remind.folderFor = async () => remind;
  const meldungen = [];
  Remind.notify = (m, text) => meldungen.push([m.subject, text]);
  Remind.move = async (src, group) => {
    if (src == inbox) {
      return false;
    }
    msgs.push(...group.map(h => ({ messageId: h.messageId })));
    return true;
  };
  await Remind.remind(hdrs, new Date(5000));
  assert.deepEqual(JSON.parse(prefs.get(PREF)).map(e => e.back), [sent.URI]);
  assert.deepEqual(meldungen, [["S", "Reminder Not Set"]]);
});
