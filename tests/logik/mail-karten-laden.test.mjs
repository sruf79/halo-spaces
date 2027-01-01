// Mail: Absenderbild, Anfrage der Vorschau, Symbole im Schlagwortmenü, Planschritte (extension/api/mailkarten.js, mail.js)
import { test } from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { lade } from "./lader.mjs";

const hol = name => {
  const l = lade();
  return { l, o: vm.runInContext(name, l.context) };
};

test("Vorschau anfragen: je Mail einmal, gesammelt je Ordner, ein Zeitgeber", () => {
  const { l, o: Klasse } = hol("EnhancerMailkarten");
  let zeitgeber = 0;
  l.context.setTimeout = () => ++zeitgeber;
  const diese = { requested: new Set(), pendingPreview: new Map(), stats: { quick: 0 }, previewTimer: null };
  const ordner = { URI: "imap://x/INBOX" };
  const frage = hdr => Klasse.prototype.requestPreview.call(diese, null, hdr);
  frage({ folder: ordner, messageKey: 1 });
  frage({ folder: ordner, messageKey: 1 });
  frage({ folder: ordner, messageKey: 2 });
  frage({ folder: null, messageKey: 3 });
  assert.equal(diese.pendingPreview.get(ordner).length, 2);
  assert.equal(diese.stats.quick, 2);
  assert.equal(zeitgeber, 1);
});

test("Vorschau: solange die Liste scrollt, wird verschoben statt geladen", () => {
  const { l, o: Klasse } = hol("EnhancerMailkarten");
  let ms = 0;
  l.context.setTimeout = (_fn, t) => ((ms = t), 1);
  const diese = { stats: {}, pendingPreview: new Map([["ordner", []]]), scrollingRecently: () => true };
  Klasse.prototype.flushPreviews.call(diese);
  assert.equal(ms, 250);
  assert.equal(diese.stats.deferred, 1);
  assert.equal(diese.pendingPreview.size, 1);
  assert.equal(Klasse.prototype.scrollingRecently.call({ lastListScroll: Date.now() }), true);
  assert.equal(Klasse.prototype.scrollingRecently.call({ lastListScroll: Date.now() - 300 }), false);
});

test("Absenderbild: in Spam und Werbung wird kein Logo geladen", () => {
  const { l, o: Klasse } = hol("EnhancerMailkarten");
  l.context.personsFor = () => [{ name: "Anna Muster", email: "anna@x.at" }];
  const gesucht = [];
  const diese = { avatars: { peek: () => undefined, resolve: (e) => (gesucht.push(e), Promise.resolve(null)) } };
  const zeig = (junk, score = "") => {
    const avatar = { dataset: {}, classList: { add() {}, remove() {}, toggle() {} }, querySelector: () => null, textContent: "" };
    Klasse.prototype.fillAvatar.call(diese, avatar, { folder: { getFlag: () => junk }, getStringProperty: () => score });
    return avatar.textContent;
  };
  assert.equal(zeig(true), "AM");
  zeig(false, "100");
  assert.deepEqual(gesucht, []);
  zeig(false, "0");
  assert.deepEqual(gesucht, ["anna@x.at"]);
});

test("Schlagwort-Symbol: gefüllt in der Farbe, leer nur als Umriss; ohne Farbe Grau", () => {
  const { o } = hol("TagMenus");
  const svg = (...a) => decodeURIComponent(o.icon(...a).split(",")[1]);
  assert.match(svg("#123456", true), /fill="#123456" stroke="#123456"/);
  assert.match(svg("#123456", false), /fill="none" stroke="#123456"/);
  assert.match(svg("", true), /stroke="#8E8E93"/);
});

test("Planen: erst ein laufendes Speichern abwarten, dann senden und wieder abwarten", async () => {
  const { l, o } = hol("SendLater");
  const folge = [];
  const win = { closed: false, gSaveOperationInProgress: true, gSendOperationInProgress: false };
  l.context.setTimeout = fn => {
    folge.push(win.gSaveOperationInProgress ? "speichert" : "sendet");
    win.gSaveOperationInProgress = false;
    win.gSendOperationInProgress = false;
    fn();
  };
  win.GenericSendMessage = async typ => {
    folge.push(typ);
    win.gSendOperationInProgress = true;
  };
  await o.step(win, "Later", () => folge.push("Beginn"));
  assert.deepEqual(folge, ["speichert", "Beginn", "Later", "sendet"]);
});

test("Mail im Ordner finden: nach der Message-ID, ein Fehlschlag gleicht vor dem nächsten Versuch ab", async () => {
  const { o } = hol("SendLater");
  let abgleiche = 0;
  o.refresh = async () => abgleiche++;
  o.folderDb = async () => ({ getMsgHdrForMessageID: id => (id == "a@b" && abgleiche >= 2 ? "treffer" : null) });
  assert.equal(await o.findById({}, "<a@b>", 3), "treffer");
  assert.equal(abgleiche, 2);
  abgleiche = 0;
  assert.equal(await o.findById({}, "<z>", 2), null);
  assert.equal(await o.findById({}, "", 3), null);
  assert.equal(await o.findById(null, "<a@b>", 3), null);
  assert.equal(abgleiche, 1);
});
