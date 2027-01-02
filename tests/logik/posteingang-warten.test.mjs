// Sammelordner einmalig einschalten (enableUnifiedOnce): ohne Posteingang warten, ein neu angelegter Ordner prüft sofort
// (watchNewInbox, unwatchNewInbox)
import { test } from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { lade } from "./lader.mjs";
import { fenster } from "./minidom.mjs";

const PREF = "extensions.mailcards.unifiedApplied";
function aufbau(ordner = []) {
  const x = lade();
  x.context.log = () => {};
  const hoerer = new Set(), ab = [];
  x.context.Ci = { nsMsgFolderFlags: { Inbox: 0x1000 } };
  x.context.T = { accounts: { get allFolders() {
    if (!ordner) throw new Error("NS_ERROR_FAILURE");
    return ordner;
  } }, mfn: { folderAdded: 8, addListener: (l, was) => (assert.equal(was, 8), hoerer.add(l)), removeListener: l => hoerer.delete(l) } };
  vm.runInContext("MailServices = T", x.context);
  const win = fenster({ folderPane: { isInitialized: true, activeModes: ["all"] } });
  const karten = Object.assign(Object.create(x.CardEnhancer.prototype), { addWinRestorer: (_w, fn) => ab.push(fn) });
  return { x, win, hoerer, ab, karten, ordner, an: () => x.prefs.get(PREF) === true, neuerOrdner: o => {
    ordner.push(o);
    hoerer.forEach(l => l.folderAdded(o));
  } };
}
const INBOX = { flags: 0x1004 }, ARCHIV = { flags: 0x4000 };

test("Sammelordner: mit Posteingang sofort und nur einmal, danach bleibt die Wahl des Nutzers", () => {
  const a = aufbau([ARCHIV, INBOX]);
  a.karten.enableUnifiedOnce(a.win);
  assert.deepEqual([...a.win.folderPane.activeModes], ["smart", "all"]);
  assert.equal(a.an(), true);
  a.win.folderPane.activeModes = ["all"];
  a.karten.enableUnifiedOnce(a.win);
  assert.deepEqual(a.win.folderPane.activeModes, ["all"]);
  // schon eingeschaltet: nicht doppelt
  const b = aufbau([INBOX]);
  b.win.folderPane.activeModes = ["all", "smart"];
  b.karten.enableUnifiedOnce(b.win);
  assert.deepEqual(b.win.folderPane.activeModes, ["all", "smart"]);
  assert.equal(b.an(), true);
});

test("Sammelordner: ohne Posteingang mit wachsendem Abstand erneut prüfen, ein Zeitgeber und ein Hörer", () => {
  const a = aufbau([ARCHIV]);
  a.karten.enableUnifiedOnce(a.win);
  const abstaende = [];
  for (let i = 0; i < 7; i++) {
    assert.equal(a.win.wartend().length, 1);
    abstaende.push(a.win.wartend()[0]);
    a.win.weiter(a.win.wartend()[0]);
  }
  assert.deepEqual(abstaende, [2000, 4000, 8000, 16000, 32000, 60000, 60000]);
  assert.equal(a.hoerer.size, 1);
  assert.equal(a.an(), false);
});

test("Sammelordner: neuer Posteingang schaltet nach 0,3 s ein, danach hört und wartet nichts mehr", () => {
  const a = aufbau([]);
  a.karten.enableUnifiedOnce(a.win);
  a.win.weiter(2000);
  a.neuerOrdner(INBOX);
  assert.deepEqual(a.win.wartend(), [300]);
  a.win.weiter(299);
  assert.equal(a.an(), false);
  a.win.weiter(1);
  assert.equal(a.an(), true);
  assert.deepEqual([a.hoerer.size, a.win.wartend().length], [0, 0]);
});

test("Sammelordner: ein anderer neuer Ordner beginnt den Abstand wieder bei 2 s", () => {
  const a = aufbau([]);
  a.karten.enableUnifiedOnce(a.win);
  a.win.weiter(2000 + 4000);
  assert.deepEqual(a.win.wartend(), [8000]);
  a.neuerOrdner(ARCHIV);
  a.neuerOrdner(ARCHIV);
  a.win.weiter(300);
  assert.deepEqual(a.win.wartend(), [2000]);
  assert.equal(a.hoerer.size, 1);
});

test("Sammelordner: Fenster zu oder abgeschaltet – kein Hörer, kein Zeitgeber", () => {
  const a = aufbau([]);
  a.karten.enableUnifiedOnce(a.win);
  a.ab.forEach(fn => fn());
  assert.deepEqual([a.hoerer.size, a.win.wartend().length], [0, 0]);
  a.karten.unwatchNewInbox(a.win); // zweites Abmelden: nichts
  const b = aufbau([]);
  b.karten.enableUnifiedOnce(b.win);
  const [l] = b.hoerer;
  b.win.closed = true;
  b.win.rufe({ type: "unload" }, false);
  assert.equal(b.hoerer.size, 0);
  l.folderAdded();
  b.win.weiter(5000);
  assert.deepEqual([b.hoerer.size, b.win.wartend().length, b.an()], [0, 0, false]);
});

test("Sammelordner: Ordnerliste noch nicht bereit – alle 0,5 s, höchstens 40 Mal; Konten nicht lesbar: einschalten", () => {
  const a = aufbau([INBOX]);
  a.win.folderPane.isInitialized = false;
  a.karten.enableUnifiedOnce(a.win);
  a.win.weiter(1000);
  a.win.folderPane.isInitialized = true;
  a.win.weiter(500);
  assert.equal(a.an(), true);
  const b = aufbau([INBOX]);
  b.win.folderPane = null;
  b.karten.enableUnifiedOnce(b.win);
  b.win.weiter(19999);
  assert.equal(b.win.wartend().length, 1);
  b.win.weiter(1);
  assert.equal(b.win.wartend().length, 0);
  const c = aufbau(null);
  c.karten.enableUnifiedOnce(c.win);
  assert.equal(c.an(), true);
});
