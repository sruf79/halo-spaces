// „Unsubscribe“ über einer Verteiler-Mail (decorateHeader, mailkarten.js; Merkliste in lesen.js): es trifft immer genau den
// Verteiler der gezeigten Mail, höchstens einmal, und als abgemeldet gilt nur, was wirklich abgemeldet wurde. Anders als
// verteiler-abmelden.test.mjs (Adresse, Identität, Rückfrage) mit der echten Merkliste und mehreren Mails nacheinander
import { test } from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { lade } from "./lader.mjs";
import { fenster, el } from "./minidom.mjs";

const EIN_KLICK = "List-Unsubscribe=One-Click";
const PREF = "extensions.mailcards.unsubscribedLists";
const ruhe = async () => { for (let i = 0; i < 8; i++) await new Promise(r => setImmediate(r)); };

// Ein Fenster, in dem nacheinander Mails gezeigt werden. antworten: Warteschlange der Rückfrage (Vorgabe: bestätigen)
function leser({ abruf = async () => ({ ok: true, status: 200 }), rueckfrage = async () => 0, konten = ["A", "B"] } = {}) {
  const { context, CardEnhancer, prefs } = lade();
  const s = { verfasst: [], seiten: [], posts: [], gefragt: [], identitaetVon: [] };
  context.Ci.nsMsgFolderFlags = { Junk: 1 };
  context.log = (...a) => { throw new Error(a.join(" ")); };
  context.readHeader = async (hdr, name) => (name == "list-unsubscribe-post" ? hdr.post : "");
  context.fetchWithTimeout = async (_w, url, o) => (s.posts.push([url, o]), abruf(url));
  context.ChromeUtils.importESModule = () => ({ MailUtils: {
    getIdentityForHeader: hdr => (s.identitaetVon.push(hdr.messageId), [{ key: `id-${hdr.konto}` }, ""]),
  } });
  // wie nsIIOService.newURI: Zeilenumbruch und Tabulator fallen weg, Leerzeichen werden zu %20
  context.Services.io.newURI = u => ({ spec: u.replace(/[\t\r\n]/g, "").replace(/ /g, "%20") });
  context.Services.prompt.asyncConfirmEx = async (_bc, _typ, titel) => {
    s.gefragt.push(titel);
    const knopf = await rueckfrage();
    return { getProperty: () => knopf };
  };
  const M = vm.runInContext("MailServices", context);
  M.compose.OpenComposeWindowWithURI = (_u, uri, id) => s.verfasst.push([uri.spec, id?.key ?? null]);
  M.headerParser.parseDecodedHeader = a => [{ name: "", email: a }];
  // Konto X gehört zum Server X; „lokal“ sind die lokalen Ordner
  M.accounts = {
    accounts: [...konten, "lokal"].map(key => ({ key, incomingServer: { key, type: key == "lokal" ? "none" : "imap" } })),
    getAccount: key => M.accounts.accounts.find(a => a.key == key) ?? null,
  };
  const win = fenster({ openLinkExternally: u => s.seiten.push(u), browsingContext: {} });
  const doc = win.document;
  doc.body.append(el(doc, "div#messageHeader", {}, el(doc, "span#dateLabel")));
  const ich = Object.assign(Object.create(CardEnhancer.prototype), { keepDateInMeta() {}, writeHeaderDate() {}, addWinRestorer() {} });
  const knopf = () => doc.querySelector(".mc-lb-unsub");
  return Object.assign(s, {
    knopf,
    text: () => doc.querySelector(".mc-lb-text")?.textContent,
    merke: liste => prefs.set(PREF, JSON.stringify(liste)),
    merkliste: () => JSON.parse(prefs.get(PREF) || "[]"),
    zeige({ id, kopf, liste = null, post = "", konto = "A", ordner = konto, von = "news@liste.invalid" }) {
      win.currentHeaderData = { "list-unsubscribe": { headerValue: kopf }, ...(liste ? { "list-id": { headerValue: liste } } : {}) };
      ich.decorateHeader(doc, { messageId: id, author: von, post, konto, accountKey: konto,
        folder: { URI: `imap://${ordner}/INBOX`, getFlag: () => false, isSpecialFolder: () => false, server: { type: ordner == "lokal" ? "none" : "imap", key: ordner } } });
    },
    async klick() {
      knopf().feuere("click");
      await ruhe();
    },
  });
}
const NACHRICHTEN = { kopf: "<https://liste.invalid/ab?an=a>, <mailto:ab@liste.invalid>", liste: "Neues <neues.liste.invalid>", post: EIN_KLICK };

test("Abmelden: wechselt die Mail während der Rückfrage, trifft die Abmeldung den Verteiler, nach dem gefragt wurde", async () => {
  let antworte;
  const l = leser({ rueckfrage: () => new Promise(r => (antworte = r)) });
  l.zeige({ id: "m1", ...NACHRICHTEN });
  await l.klick();
  l.zeige({ id: "m2", kopf: "<https://andere.invalid/ab>", liste: "<andere.invalid>", post: EIN_KLICK });
  antworte(0);
  await ruhe();
  assert.deepEqual(l.posts.map(p => p[0]), ["https://liste.invalid/ab?an=a"]);
  assert.deepEqual(l.merkliste(), ["list:neues.liste.invalid|A"]);
  assert.ok(l.knopf() !== null, "der Hinweis der jetzt gezeigten Mail bleibt unberührt");
  assert.equal(l.text(), "This message is from a mailing list.");
});

test("Abmelden: jede Mail nimmt ihren eigenen Link und ihre eigene Identität, auch nach einem Wechsel", async () => {
  const l = leser();
  l.zeige({ id: "m1", kopf: "<mailto:ab-1@liste.invalid>", konto: "A" });
  l.zeige({ id: "m2", kopf: "<mailto:ab-2@andere.invalid>", konto: "B" });
  await l.klick();
  assert.deepEqual(l.verfasst, [["mailto:ab-2@andere.invalid", "id-B"]]);
  assert.deepEqual(l.identitaetVon, ["m2"]);
});

test("Abmelden mit einem Klick: danach gilt es für weitere Mails dieses Verteilers, nicht für andere desselben Absenders", async () => {
  const l = leser();
  l.zeige({ id: "m1", ...NACHRICHTEN });
  await l.klick();
  assert.equal(l.text(), "You unsubscribed from this mailing list.");
  l.zeige({ id: "m2", ...NACHRICHTEN });
  assert.ok(l.knopf() === null);
  assert.equal(l.text(), "You unsubscribed from this mailing list.");
  l.zeige({ id: "m3", ...NACHRICHTEN, liste: "Angebote <angebote.liste.invalid>" });
  assert.ok(l.knopf() !== null);
  assert.equal(l.text(), "This message is from a mailing list.");
});

test("Abmelden über Seite oder Mail: nur diese Mail bietet es nicht mehr an, der Verteiler gilt nicht als abgemeldet", async () => {
  for (const kopf of ["<https://liste.invalid/ab>", "<mailto:ab@liste.invalid>"]) {
    const l = leser(), liste = NACHRICHTEN.liste;
    l.zeige({ id: "m1", kopf, liste });
    await l.klick();
    l.zeige({ id: "m1", kopf, liste });
    assert.ok(l.knopf() === null);
    assert.equal(l.text(), "This message is from a mailing list.");
    l.zeige({ id: "m2", kopf, liste });
    assert.ok(l.knopf() !== null, kopf);
  }
});

test("Abmelden mit einem Klick: scheitert der Abruf ohne Abmelde-Adresse, öffnet sich die Seite und nichts gilt als abgemeldet", async () => {
  for (const abruf of [async () => ({ ok: false, status: 404 }), async () => { throw new Error("timeout"); }]) {
    const l = leser({ abruf });
    l.zeige({ id: "m1", kopf: "<https://liste.invalid/ab>", liste: NACHRICHTEN.liste, post: EIN_KLICK });
    await l.klick();
    assert.deepEqual([l.posts.length, l.seiten, l.verfasst], [1, ["https://liste.invalid/ab"], []]);
    assert.deepEqual(l.merkliste(), ["msg:m1"]);
    assert.equal(l.text(), "This message is from a mailing list.");
  }
});

test("Abmelden: still gesendet wird nur, wenn die Mail Ein-Klick zusagt und eine https-Adresse nennt; Umleitungen wird nicht gefolgt", async () => {
  const ohne = leser();
  ohne.zeige({ id: "m1", kopf: "<https://liste.invalid/ab>", post: "List-Unsubscribe=Other" });
  await ohne.klick();
  assert.deepEqual([ohne.posts, ohne.gefragt, ohne.seiten], [[], [], ["https://liste.invalid/ab"]]);
  const http = leser();
  http.zeige({ id: "m1", kopf: "<http://liste.invalid/ab>, <mailto:ab@liste.invalid>", post: EIN_KLICK });
  await http.klick();
  assert.deepEqual([http.posts, http.gefragt, http.verfasst.length], [[], [], 1]);
  const ja = leser();
  ja.zeige({ id: "m1", ...NACHRICHTEN });
  await ja.klick();
  const [, o] = ja.posts[0];
  assert.deepEqual([o.method, o.body, o.followRedirects, o.nurErgebnis], ["POST", EIN_KLICK, false, true]);
});

// Der Klick liest erst den Kopf List-Unsubscribe-Post (bis 5 s); bis dahin bleibt der Knopf sichtbar
test("Abmelden, Doppelklick: die Rückfrage kommt nur einmal", async () => {
  const l = leser({ rueckfrage: async () => 1 });
  l.zeige({ id: "m1", ...NACHRICHTEN });
  l.knopf().feuere("click");
  await l.klick();
  assert.equal(l.gefragt.length, 1);
  await l.klick();
  assert.equal(l.gefragt.length, 2, "nach „Abbrechen“ lässt sich wieder abmelden");
});
test("Abmelden, Doppelklick: die Abmeldeseite öffnet sich nur einmal", async () => {
  const l = leser();
  l.zeige({ id: "m1", kopf: "<https://liste.invalid/ab>" });
  l.knopf().feuere("click");
  await l.klick();
  assert.equal(l.seiten.length, 1);
});

// An der zweiten Adresse läuft der Verteiler weiter
test("Abmelden: derselbe Verteiler an einem anderen Konto gilt nicht als abgemeldet", async () => {
  const l = leser();
  l.zeige({ id: "m1", ...NACHRICHTEN, konto: "A" });
  await l.klick();
  assert.equal(l.posts.length, 1);
  l.zeige({ id: "m2", ...NACHRICHTEN, kopf: "<https://liste.invalid/ab?an=b>", konto: "B" });
  assert.ok(l.knopf() !== null);
  await l.klick();
  assert.deepEqual(l.posts.map(p => p[0]), ["https://liste.invalid/ab?an=a", "https://liste.invalid/ab?an=b"]);
});
test("Abmelden: im gemeinsamen Posteingang der lokalen Ordner zählt das Konto der Mail", async () => {
  const l = leser();
  l.zeige({ id: "m1", ...NACHRICHTEN, konto: "A", ordner: "lokal" });
  await l.klick();
  assert.deepEqual(l.merkliste(), ["list:neues.liste.invalid|A"]);
  l.zeige({ id: "m2", ...NACHRICHTEN, konto: "B", ordner: "lokal" });
  assert.ok(l.knopf() !== null);
});
test("Abmelden: ein älterer Vermerk ohne Konto gilt nur, wenn es ein einziges Mailkonto gibt", () => {
  for (const [konten, weg] of [[["A"], true], [["A", "B"], false]]) {
    const l = leser({ konten });
    l.merke(["list:neues.liste.invalid"]);
    l.zeige({ id: "m1", ...NACHRICHTEN });
    assert.equal(l.knopf() === null, weg);
  }
});

// RFC 2369, Abschnitt 2: Leerraum in den spitzen Klammern (umbrochene Kopfzeile) gehört nicht zur Adresse
for (const [was, kopf, soll] of [
  ["Abmelde-Mail", "<mailto:ab-\r\n 4711@liste.invalid>", "mailto:ab-4711@liste.invalid"],
  ["Abmelde-Mail (Umbruch als Leerzeichen)", "<mailto:ab- 4711@liste.invalid>", "mailto:ab-4711@liste.invalid"],
  ["Abmeldeseite", "<https://liste.invalid/ab?an=\r\n 4711>", "https://liste.invalid/ab?an=4711"],
]) {
  test(`${was}: eine in der Kopfzeile umbrochene Adresse wird ohne den Umbruch benutzt`, async () => {
    const l = leser();
    l.zeige({ id: "m1", kopf });
    await l.klick();
    const ziele = [...l.verfasst.map(v => v[0]), ...l.seiten];
    assert.deepEqual(ziele, [soll]);
  });
}
