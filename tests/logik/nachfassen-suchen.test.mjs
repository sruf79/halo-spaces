// „Nachfassen“: welche gesendete Mail wartet noch auf Antwort; Personen aus dem Adressbuch; Kontaktfoto (erfundene Daten)
import { test } from "node:test";
import assert from "node:assert/strict";
import { lade } from "./lader.mjs";

const F = { SentMail: 1, Drafts: 2, Templates: 4, Queue: 8, Junk: 16, Virtual: 32, ImapNoselect: 64, Inbox: 128 };
const TAG = 24 * 60 * 60 * 1000 * 1000;

function mail(id, alter, mehr = {}) {
  const refs = mehr.refs || [];
  return {
    messageId: id, date: Date.now() * 1000 - alter * TAG, flags: 0, recipients: "Gast <gast@firma.example>", ccList: "",
    author: "Gast <gast@firma.example>", numReferences: refs.length, getStringReference: i => refs[i], ...mehr,
  };
}
const ordner = (flags, mails) => ({
  flags, getFlag: f => !!(flags & f), getTotalMessages: () => mails.length, msgDatabase: { enumerateMessages: () => mails },
});

function umgebung(ordnerListe) {
  const l = lade();
  l.context.Ci = { nsMsgFolderFlags: F, nsMsgMessageFlags: { Replied: 2 } };
  l.context.MailServices = { accounts: {
    allIdentities: [{ email: "Ich@Heim.example" }, {}],
    allServers: [{ rootFolder: { descendants: ordnerListe } }, { get rootFolder() { throw new Error("offline"); } }],
  } };
  l.context.Services.tm = { idleDispatchToMainThread: f => f() };
  const lauf = (weg = []) => l.FollowUp.scan.call({ dismissed: () => new Set(weg), alive: () => true });
  return { ...l, lauf };
}

test("Nachfassen: nur gesendete Mails von vor 3 bis 14 Tagen an andere, die jüngste zuerst", async () => {
  const u = umgebung([ordner(F.SentMail, [
    mail("zu-jung", 1), mail("zu-alt", 20), mail("an-mich", 4, { recipients: "ich@heim.example" }),
    mail("beantwortet", 4, { flags: 2 }), mail("weg", 4), mail("aelter", 9), mail("juenger", 5),
  ])]);
  assert.equal((await u.lauf(["weg"])).messageId, "juenger");
});

test("Nachfassen: eine Antwort in einem anderen Ordner erledigt; eigene Antworten und Junk zählen nicht", async () => {
  const gesendet = ordner(F.SentMail, [mail("a", 5), mail("b", 6)]);
  const u = umgebung([
    gesendet,
    ordner(F.Junk, [mail("j", 1, { refs: ["b"] })]),
    ordner(0, [mail("eigen", 1, { refs: ["b"], author: "ich@heim.example" })]),
    ordner(F.Inbox, [mail("r", 2, { refs: ["x", "a"] })]),
    ordner(0, []),
  ]);
  assert.equal((await u.lauf()).messageId, "b");
  const alle = umgebung([gesendet, ordner(F.Inbox, [mail("r", 2, { refs: ["a", "b"] })])]);
  assert.equal(await alle.lauf(), null);
});

test("Personen aus dem Adressbuch: nur Adressen mit @, je Ergebnis die Karte dazu, Ende erst nach der letzten Meldung", async () => {
  const l = lade();
  const K = { RESULT_NOMATCH_ONGOING: 1, RESULT_SUCCESS_ONGOING: 2, RESULT_SUCCESS: 3 };
  class Kartenergebnis {}
  l.context.Ci = { nsIAutoCompleteResult: K, nsIAbAutoCompleteResult: Kartenergebnis, nsIAutoCompleteSearch: {} };
  l.context.MailServices = { headerParser: { makeFromDisplayAddress: s => s.split(";").map(a => ({ name: "", email: a })) } };
  const ergebnis = (status, werte, karte) => Object.assign(karte ? new Kartenergebnis() : {}, {
    searchResult: status, matchCount: werte.length, getValueAt: i => werte[i], getCardAt: () => ({ directoryUID: "d", UID: karte }),
  });
  l.context.Cc = { "@mozilla.org/autocomplete/search;1?name=addrbook": { createInstance: () => ({
    startSearch: (t, p, v, h) => {
      h.onSearchResult(null, ergebnis(K.RESULT_SUCCESS_ONGOING, ["a@firma.example;Verteiler"], "k1"));
      h.onSearchResult(null, ergebnis(K.RESULT_SUCCESS, ["b@firma.example"]));
    },
  }) } };
  const P = l.CardEnhancer.prototype;
  assert.deepEqual(JSON.parse(JSON.stringify(await P.searchPersons.call({}, "a"))),
    [{ name: "", address: "a@firma.example", card: "d/k1" }, { name: "", address: "b@firma.example", card: "" }]);
  l.context.Cc = {};
  assert.equal((await P.searchPersons.call({}, "a")).length, 0);
});

function fotoUmgebung(karte, { antwort = null, prefs = {} } = {}) {
  const l = lade({ prefs });
  l.context.MailServices = { ab: { cardForEmailAddress: () => karte } };
  const gefragt = [];
  l.context.fetchWithTimeout = async (w, url) => { gefragt.push(url); return antwort; };
  const dieses = { getWindow: () => ({ btoa: b => Buffer.from(b, "latin1").toString("base64") }) };
  return { ...l, gefragt, foto: () => l.AvatarResolver.prototype.fromAddressBook.call(dieses, "a@firma.example") };
}
const netz = (typ, laenge, ok = true) => ({ ok, headers: { get: () => typ }, arrayBuffer: async () => new Uint8Array(laenge).buffer });

test("Kontaktfoto: eingebettetes Foto sofort, Netzadresse nur als Bild in passender Größe", async () => {
  assert.equal(await fotoUmgebung({ photoURL: "data:image/png;base64,AA==" }).foto(), "data:image/png;base64,AA==");
  const url = "https://foto.example/a.png";
  const gut = fotoUmgebung({ photoURL: url }, { antwort: netz("image/png; q=1", 200) });
  assert.ok((await gut.foto()).startsWith("data:image/png;base64,"));
  assert.deepEqual(gut.gefragt, [url]);
  assert.equal(await fotoUmgebung({ photoURL: url }, { antwort: netz("text/html", 200) }).foto(), null);
  assert.equal(await fotoUmgebung({ photoURL: url }, { antwort: netz("image/png", 20) }).foto(), null);
  assert.equal(await fotoUmgebung({ photoURL: url }, { antwort: netz("image/png", 200, false) }).foto(), null);
  assert.equal(await fotoUmgebung({ photoURL: url }, { antwort: null }).foto(), null);
  assert.equal(await fotoUmgebung(null).foto(), null);
});

test("Kontaktfoto: mit abgeschalteten Kontaktbildern geht nichts nach außen", async () => {
  const u = fotoUmgebung({ photoURL: "https://foto.example/a.png" }, { prefs: { "extensions.mailcards.contactPhotos": false } });
  assert.equal(await u.foto(), null);
  assert.equal(u.gefragt.length, 0);
});
