// Mail: Ablage geplanter Mails, Nachweise, Erinnerungen und gewählte Identität (extension/api/mail.js, mailkarten.js)
import { test } from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { lade } from "./lader.mjs";

const hol = (name, opt) => {
  const l = lade(opt);
  return { l, o: vm.runInContext(name, l.context) };
};
// Platte im Speicher
const platte = context => {
  const files = new Map();
  context.PathUtils = { profileDir: "/p", join: (...a) => a.join("/"), parent: p => p.slice(0, p.lastIndexOf("/")) };
  context.IOUtils = {
    exists: async p => files.has(p) || [...files.keys()].some(k => k.startsWith(p + "/")),
    getChildren: async p => [...files.keys()].filter(k => k.startsWith(p + "/")),
    readJSON: async p => JSON.parse(files.get(p)),
    read: async p => files.get(p),
    makeDirectory: async () => {},
    write: async (p, bytes) => files.set(p, bytes),
    writeJSON: async (p, v) => files.set(p, JSON.stringify(v)),
    remove: async p => files.delete(p),
  };
  return files;
};
const DIR = "/p/halo-spaces/send-later";

test("Geplante Mails: ablegen, neu laden, Rohtext unverändert zurück, entfernen", async () => {
  const eins = hol("SendLater");
  const files = platte(eins.l.context);
  // über 32 KiB (wird in Stücken gelesen), mit Bytes über 127
  const raw = "Subject: x\r\n\r\n" + "Ä\u00ff".repeat(30000);
  await eins.o.saveJob({ id: "k1", at: 5 }, raw);
  assert.deepEqual([...files.keys()].sort(), [`${DIR}/k1.eml`, `${DIR}/k1.json`]);
  assert.equal(await eins.o.readJob({ id: "k1" }), raw);
  assert.equal(await eins.o.readJob({ id: "weg" }), null);
  eins.o.jobs = null;
  assert.equal((await eins.o.loadJobs()).get("k1").at, 5);
  await eins.o.dropJob({ id: "k1" });
  assert.equal(files.size, 0);
  assert.equal(eins.o.jobs.has("k1"), false);
});

test("Geplante Mails: eine kaputte Auftragsdatei hält die übrigen nicht auf", async () => {
  const { l, o } = hol("SendLater");
  const files = platte(l.context);
  files.set(`${DIR}/a.json`, "{kaputt");
  files.set(`${DIR}/b.json`, JSON.stringify({ id: "b" }));
  assert.deepEqual([...(await o.loadJobs()).keys()], ["b"]);
});

test("Nachweis: nur eigene Entwürfe früherer Fassungen, noch nicht gemeldete; unlesbarer Ordner bleibt vorgemerkt", () => {
  const { o } = hol("SendLater");
  o.jobs = new Map();
  o.ownAddresses = () => new Set(["ich@x.at"]);
  const hdr = (messageId, author, props = { "x-halo-send-at": "9" }) => ({
    messageId, author, flags: 0, getStringProperty: n => props[n] || "",
  });
  const liste = [
    hdr("eins", "Ich <ich@x.at>"),
    hdr("fremd", "Anna <anna@x.at>"),
    hdr("gemeldet", "ich@x.at"),
    hdr("neu", "ich@x.at", { "x-halo-send-at": "9", "x-halo-scheduled": "9 k" }),
    hdr("", "ich@x.at"),
  ];
  const ids = new Set();
  assert.equal(o.capture({ msgDatabase: { enumerateMessages: () => liste } }, ids, new Set(["gemeldet"])), true);
  assert.deepEqual([...ids], ["eins"]);
  assert.equal(o.capture({ get msgDatabase() { throw new Error("zu"); } }, ids, new Set()), false);
});

test("Kopie im Postausgang löschen: bis sie weg ist; bleibt sie nicht weg, false", async () => {
  const { l, o } = hol("SendLater");
  l.context.setTimeout = fn => fn();
  let versuche = 0;
  const hdr = nach => ({
    messageKey: 1,
    folder: {
      msgDatabase: { containsKey: () => versuche < nach },
      deleteMessages: () => versuche++,
    },
  });
  assert.equal(await o.dropHdr(hdr(3)), true);
  assert.equal(versuche, 3);
  versuche = 0;
  assert.equal(await o.dropHdr(hdr(Infinity)), false);
  assert.equal(versuche, 20);
});

test("Erinnerungen: kaputte oder fremde Einstellung zählt als leer, höchstens 500 bleiben", () => {
  const { l, o } = hol("Remind");
  const PREF = vm.runInContext("REMIND_PREF", l.context);
  l.prefs.set(PREF, "{}");
  assert.equal(o.list().length, 0);
  l.prefs.set(PREF, "kaputt");
  assert.equal(o.list().length, 0);
  o.save(Array.from({ length: 510 }, (_, i) => ({ id: i })));
  assert.equal(o.list().length, 500);
  assert.equal(o.list()[0].id, 10);
});

// Verfassen-Fenster als Attrappe
const fenster = () => {
  const hoerer = {};
  const absender = { contains: n => n == "eintrag", selectedItem: null, getElementsByAttribute: () => ["gewaehlt"] };
  return {
    hoerer, absender, gContentChanged: true, gCurrentIdentity: { key: "id2", email: "a@x.at" }, closed: false, geladen: [],
    Promise, undo: [], zurueckgesetzt: false,
    LoadIdentity(start) { this.geladen.push(start); },
    GetCurrentEditor() {
      return { enableUndo: an => this.undo.push(an), resetModificationCount: () => (this.zurueckgesetzt = true) };
    },
    document: { getElementById: () => absender },
    addEventListener: (typ, fn) => (hoerer[typ] = fn),
    removeEventListener: typ => delete hoerer[typ],
  };
};
const gewaehlt = { key: "id1", email: "A@x.at" };

test("Identität behalten: ohne Eingabe zurück ohne Rückgängig-Schritt, Fenster gilt als unverändert", async () => {
  const { o } = hol("FollowUp");
  const win = fenster();
  o.keepIdentity(win, gewaehlt);
  win.hoerer["compose-from-changed"]();
  await null;
  await null;
  assert.equal(win.absender.selectedItem, "gewaehlt");
  assert.deepEqual(win.undo, [false, true]);
  assert.equal(win.zurueckgesetzt, true);
  assert.equal(win.gContentChanged, false);
  assert.equal(win.hoerer["compose-from-changed"], undefined);
});

test("Identität behalten: nach Tippen anderswo bleibt der Änderungsstand", async () => {
  const { o } = hol("FollowUp");
  const win = fenster();
  o.keepIdentity(win, gewaehlt);
  win.hoerer.keydown({ target: "text" });
  win.hoerer["compose-from-changed"]();
  await null;
  await null;
  assert.equal(win.absender.selectedItem, "gewaehlt");
  assert.deepEqual(win.undo, []);
  assert.equal(win.gContentChanged, true);
});

test("Identität behalten: wer das Absenderfeld bedient, behält seine Wahl", () => {
  const { o } = hol("FollowUp");
  const win = fenster();
  o.keepIdentity(win, gewaehlt);
  win.hoerer.mousedown({ target: "eintrag" });
  assert.equal(win.hoerer["compose-from-changed"], undefined);
  assert.equal(win.absender.selectedItem, null);
});

test("Sendezeit: gelöschte Entwürfe zählen nicht, 0 ist keine Zeit", () => {
  const { l, o } = hol("SendLater");
  l.context.Ci = { nsMsgMessageFlags: { Expunged: 1, IMAPDeleted: 2 } };
  const hdr = (at, flags) => ({ flags, getStringProperty: n => (n == "x-halo-send-at" ? at : "") });
  assert.equal(o.scheduledAt(hdr("5", 0)), 5);
  assert.equal(o.scheduledAt(hdr("5", 1)), 0);
  assert.equal(o.scheduledAt(hdr("5", 2)), 0);
  assert.equal(o.scheduledAt(hdr("-1", 0)), 0);
});

test("Identität behalten: ohne passenden Eintrag im Absenderfeld oder bei geschlossenem Fenster passiert nichts", async () => {
  for (const stelle of [w => (w.absender.getElementsByAttribute = () => []), w => (w.closed = true)]) {
    const { o } = hol("FollowUp");
    const win = fenster();
    o.keepIdentity(win, gewaehlt);
    stelle(win);
    win.hoerer["compose-from-changed"]();
    await null;
    await null;
    assert.deepEqual(win.geladen, []);
  }
});

test("Identität behalten: die zurückgeholte Identität wird nicht wie beim Start geladen", async () => {
  const { o } = hol("FollowUp");
  const win = fenster();
  o.keepIdentity(win, gewaehlt);
  win.hoerer["compose-from-changed"]();
  await null;
  await null;
  assert.deepEqual(win.geladen, [false]);
});
