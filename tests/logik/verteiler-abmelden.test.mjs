// „Unsubscribe“ im Hinweis über einer Verteiler-Mail (decorateHeader, mailkarten.js): die Abmelde-Mail geht an die Adresse
// aus der Mail und trägt die Identität, an die sie kam; gesendet wird nie von selbst (Attrappen)
import { test } from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { lade } from "./lader.mjs";
import { fenster, el } from "./minidom.mjs";

const MAILTO = "mailto:abmelden@liste.invalid?subject=unsubscribe";

function verteiler({ kopf, post = "", antwort = true, identitaet = () => [{ key: "id2", email: "alias@x.invalid" }, "alias@x.invalid"], junk = false, abruf = { ok: true } } = {}) {
  const { context, CardEnhancer } = lade();
  const verfasst = [], geoeffnet = [], abgerufen = [], gemerkt = [], gefragt = [];
  context.Ci.nsMsgFolderFlags = { Junk: 1 };
  context.log = (...a) => { throw new Error(a.join(" ")); };
  context.readHeader = async () => post;
  context.rememberUnsubscribed = k => gemerkt.push(k);
  context.unsubscribedLists = () => gemerkt;
  context.unsubscribeKey = () => "liste";
  context.fetchWithTimeout = async (_w, url, o) => (abgerufen.push([url, o.method, o.body]), abruf);
  context.ChromeUtils.importESModule = () => ({ MailUtils: { getIdentityForHeader: identitaet } });
  context.Services.io.newURI = s => ({ spec: s });
  context.Services.prompt.asyncConfirmEx = async () => (gefragt.push(1), { getProperty: () => (antwort ? 0 : 1) });
  const M = vm.runInContext("MailServices", context);
  M.compose.OpenComposeWindowWithURI = (_u, uri, id) => verfasst.push([uri.spec, id?.key ?? null]);
  M.headerParser.parseDecodedHeader = () => [{ name: "Liste", email: "news@liste.invalid" }];
  const win = fenster({ currentHeaderData: { "list-unsubscribe": { headerValue: kopf } }, openLinkExternally: u => geoeffnet.push(u), browsingContext: {} });
  const doc = win.document;
  doc.body.append(el(doc, "div#messageHeader", {}, el(doc, "span#dateLabel")));
  const ich = Object.assign(Object.create(CardEnhancer.prototype), { keepDateInMeta() {}, writeHeaderDate() {}, addWinRestorer() {} });
  const hdr = { messageId: "m1", author: "news@liste.invalid", folder: { getFlag: () => junk, server: { type: "none" }, isSpecialFolder: () => false } };
  ich.decorateHeader(doc, hdr);
  const knopf = () => doc.querySelector(".mc-lb-unsub");
  return { doc, knopf, verfasst, geoeffnet, abgerufen, gemerkt, gefragt,
    async klick() { knopf().feuere("click"); for (let i = 0; i < 5; i++) await new Promise(r => setImmediate(r)); } };
}

test("Abmelden per Mail: Adresse und Betreff aus der Mail, Absender ist die angeschriebene Identität, der Knopf geht weg", async () => {
  const v = verteiler({ kopf: `<${MAILTO}>` });
  assert.equal(v.knopf().title, "abmelden@liste.invalid?subject=unsubscribe");
  assert.deepEqual(v.verfasst, [], "ohne Klick öffnet sich nichts");
  await v.klick();
  assert.deepEqual(v.verfasst, [[MAILTO, "id2"]]);
  assert.equal(v.knopf(), null);
  assert.deepEqual(v.gemerkt, ["msg:m1"], "nur vorbereitet, nicht als abgemeldet gemerkt");
  assert.equal(v.abgerufen.length + v.geoeffnet.length, 0);
});

test("Abmelden per Mail: ist die Identität nicht zu ermitteln, öffnet sich das Fenster trotzdem (Thunderbird wählt)", async () => {
  const v = verteiler({ kopf: `<${MAILTO}>`, identitaet: () => { throw new Error("weg"); } });
  await v.klick();
  assert.deepEqual(v.verfasst, [[MAILTO, null]]);
});

test("Abmelden: Seite geht vor Mail; unverschlüsselte Seite zählt nicht, dann die Mail", async () => {
  const seite = verteiler({ kopf: `<${MAILTO}>, <https://liste.invalid/ab?id=1>` });
  await seite.klick();
  assert.deepEqual([seite.geoeffnet, seite.verfasst], [["https://liste.invalid/ab?id=1"], []]);
  const http = verteiler({ kopf: `<http://liste.invalid/ab>, <${MAILTO}>` });
  await http.klick();
  assert.deepEqual([http.geoeffnet, http.verfasst.length], [[], 1]);
  assert.equal(verteiler({ kopf: "<http://liste.invalid/ab>" }).knopf(), null);
  assert.equal(verteiler({ kopf: `<${MAILTO}>`, junk: true }).knopf(), null, "im Spam nie");
});

test("Abmelden mit einem Klick: erst die Rückfrage; Abbrechen sendet nichts und lässt den Knopf stehen", async () => {
  const kopf = `<https://liste.invalid/ab>, <${MAILTO}>`, post = "List-Unsubscribe=One-Click";
  const nein = verteiler({ kopf, post, antwort: false });
  await nein.klick();
  assert.deepEqual([nein.gefragt.length, nein.abgerufen, nein.verfasst, nein.gemerkt], [1, [], [], []]);
  assert.ok(nein.knopf());
  const ja = verteiler({ kopf, post });
  await ja.klick();
  assert.deepEqual(ja.abgerufen, [["https://liste.invalid/ab", "POST", "List-Unsubscribe=One-Click"]]);
  assert.deepEqual([ja.gemerkt, ja.verfasst, ja.knopf()], [["liste"], [], null]);
});

test("Abmelden mit einem Klick: lehnt der Server ab, wird die Abmelde-Mail mit der richtigen Identität vorbereitet und nichts als abgemeldet gemerkt", async () => {
  const v = verteiler({ kopf: `<https://liste.invalid/ab>, <${MAILTO}>`, post: "List-Unsubscribe=One-Click", abruf: { ok: false, status: 500 } });
  await v.klick();
  assert.deepEqual(v.verfasst, [[MAILTO, "id2"]]);
  assert.deepEqual(v.gemerkt, ["msg:m1"]);
});
