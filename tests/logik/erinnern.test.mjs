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
    obj.start();
    assert.deepEqual(fenster, []);
    assert.ok(modul.includes("setInterval"));
  });
}
