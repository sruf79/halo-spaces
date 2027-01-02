// Sicherheit in Leseansicht und Konversationskarten: Linkziele, Spam-Hinweise, getarnte Anhangnamen und Absender,
// Zeichen aus der Mail in unserer Oberfläche (Abmelden: verteiler-abmelden, externe Inhalte: externe-inhalte)
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import vm from "node:vm";
import { lade } from "./lader.mjs";
import { bekannterFehler } from "./bekannt.mjs";
import { fenster, el } from "./minidom.mjs";

const lies = pfad => readFileSync(new URL(`../../${pfad}`, import.meta.url), "utf8");
const ohneKommentar = css => css.replace(/\/\*[\s\S]*?\*\//g, "");
const RICHTUNG = /[\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]/;
const MARKUP = "<img src=x onerror=alert(1)>";

function ladeLaut() {
  const g = lade();
  g.context.log = (...a) => { throw new Error(a.join(" ")); };
  return g;
}

// ---- Links ----

// Selektoren aller Regeln, die die Statuszeile ausblenden
function statuszeileAus() {
  return [...ohneKommentar(lies("chrome/userChrome.css")).matchAll(/([^{}]+)\{([^{}]*)\}/g)]
    .filter(([, sel, regel]) => /#status-bar(?![\w-])(?!\s*[\w.#:>])/.test(sel) && /display:\s*none|visibility:\s*(hidden|collapse)/.test(regel))
    .map(([, sel]) => sel.trim());
}

test("Linkziel: im Hauptfenster bleibt die Statuszeile, in der Thunderbird das echte Ziel zeigt", () => {
  assert.deepEqual(statuszeileAus().filter(s => !/mail:messageWindow|msgcompose/.test(s)), []);
});

// Thunderbird weicht nur auf das Feld #statusbar-display aus, wenn #status-bar das Attribut „hidden“ hat (setOverLink,
// mailWindow.js, hier nachgestellt); im eigenen Mailfenster gibt es das Feld nicht, linkAdresse legt es an
test("Linkziel im eigenen Mailfenster: beim Überfahren eines Links ist das echte Ziel zu sehen, danach nichts; Abschalten räumt auf", () => {
  const { context } = ladeLaut();
  const win = fenster(), doc = win.document;
  const leiste = el(doc, "hbox#status-bar"), eintrag = el(doc, "menuitem#menu_showTaskbar");
  leiste.hidden = eintrag.hidden = false;
  doc.body.append(eintrag, leiste);
  const urlText = {};
  win.MsgStatusFeedback = { _statusPanel: null, setOverLink(url) {
    if (!leiste.hidden) urlText.value = url;
    else this._statusPanel.label = url;
  } };
  const weg = context.linkAdresse(win);
  const feld = doc.getElementById("statusbar-display");
  assert.deepEqual([feld.hidden, leiste.hidden, eintrag.hidden], [true, true, true]);
  win.MsgStatusFeedback.setOverLink("https://boese.invalid/");
  assert.deepEqual([feld.hidden, feld.querySelector("label").getAttribute("value"), urlText.value], [false, "https://boese.invalid/", undefined]);
  assert.equal(feld.querySelector("label").getAttribute("crop"), "center", "Anfang und Ende bleiben lesbar");
  win.MsgStatusFeedback.setOverLink("");
  assert.equal(feld.hidden, true);
  weg();
  assert.deepEqual([doc.getElementById("statusbar-display") === null, win.MsgStatusFeedback._statusPanel === null, leiste.hidden, eintrag.hidden], [true, true, false, false]);
  assert.match(lies("extension/api/implementation.js"), /messageWindow\.xhtml"\],\s*onLoadWindow: w => linkFelder\.set\(w, linkAdresse\(w\)\)/);
});

test("Linkziel im eigenen Mailfenster ohne unser Design: Thunderbirds Statuszeile und ihr Menüeintrag bleiben, kein eigenes Feld", () => {
  const { context, prefs } = ladeLaut();
  prefs.set("extensions.mailcards.bundledTheme", false);
  const win = fenster(), doc = win.document;
  const leiste = el(doc, "hbox#status-bar"), eintrag = el(doc, "menuitem#menu_showTaskbar");
  leiste.hidden = eintrag.hidden = false;
  doc.body.append(eintrag, leiste);
  win.MsgStatusFeedback = { _statusPanel: null };
  const weg = context.linkAdresse(win);
  const lage = () => [doc.getElementById("statusbar-display") === null, win.MsgStatusFeedback._statusPanel === null, leiste.hidden, eintrag.hidden];
  assert.deepEqual(lage(), [true, true, false, false]);
  weg();
  assert.deepEqual(lage(), [true, true, false, false]);
});

test("Link in einer Karte: der Klick wählt nur die Karte, öffnen (samt Warnung bei falschem Ziel) bleibt bei Thunderbird", () => {
  const { context } = ladeLaut();
  for (const n of ["decorateAttachments", "decorateInvitation", "foldQuotedHistory"]) context[n] = () => {};
  const C = vm.runInContext("ConversationCards", context);
  const win = fenster({ openLinkExternally: () => assert.fail("selbst geöffnet") });
  const karte = el(win.document, "div.mc-conv-card");
  win.document.body.append(karte);
  const innen = fenster({ displayMessage() {} }), text = fenster();
  innen.document.body.append(Object.assign(el(innen.document, "browser#messagepane"), { contentDocument: text.document }));
  const link = el(text.document, "a", { href: "https://boese.invalid/" }, "https://bank.example/");
  text.document.body.append(link);
  const gewaehlt = [];
  const ich = Object.assign(Object.create(C.prototype), { win, browser: null, keepBelow: () => null, select: k => gewaehlt.push(k),
    isSelectedHdr: () => true, scheduleSeen() {}, box: karte });
  karte.__mcHdr = { folder: { getUriForMsg: () => "uri" }, isRead: true };
  ich.loadCard(karte);
  const b = karte.querySelector("browser");
  assert.equal(b.getAttribute("src"), "about:message", "Thunderbirds eigene Mailansicht mit allen Hinweisen");
  Object.assign(b, { contentWindow: innen, contentDocument: innen.document });
  b.feuere("load");
  b.feuere("MsgLoaded");
  const klick = link.feuere("click");
  assert.deepEqual([klick.defaultPrevented, klick.gestoppt, gewaehlt.length], [false, false, 1]);
  const enter = link.feuere("keydown", { key: "Enter" });
  assert.deepEqual([enter.defaultPrevented, enter.gestoppt], [false, false], "Enter auf dem Link ebenso");
});

// ---- Spam ----

const SPAM = { ordner: { junkOrdner: true }, bewertung: { bewertung: "100" }, nichts: {} };
function kopf({ junkOrdner = false, bewertung = "" }) {
  return { messageId: "m1", author: "x@boese.invalid", subject: "Your verification code", mime2DecodedSubject: "Your verification code",
    getStringProperty: n => (n == "junkscore" ? bewertung : ""),
    folder: { getFlag: () => junkOrdner, server: { type: "none" }, isSpecialFolder: () => false } };
}

function abmeldeKnopf(lage) {
  const { context, CardEnhancer } = ladeLaut();
  context.Ci.nsMsgFolderFlags = { Junk: 1 };
  context.unsubscribedLists = () => [];
  context.unsubscribeKey = () => "liste";
  const win = fenster({ currentHeaderData: { "list-unsubscribe": { headerValue: "<https://boese.invalid/ab>" } } });
  win.document.body.append(el(win.document, "div#messageHeader", {}, el(win.document, "span#dateLabel")));
  Object.assign(Object.create(CardEnhancer.prototype), { keepDateInMeta() {}, writeHeaderDate() {}, addWinRestorer() {} })
    .decorateHeader(win.document, kopf(lage));
  return !!win.document.querySelector(".mc-lb-unsub");
}

function codeHinweis(lage) {
  const { context } = ladeLaut();
  context.Ci.nsMsgFolderFlags = { Junk: 1 };
  const win = fenster({ gMessage: kopf(lage) }), text = fenster();
  text.document.body.append("Your verification code is 482913");
  win.document.body.append(el(win.document, "div#msgHeaderView"), Object.assign(el(win.document, "browser#messagepane"), { contentDocument: text.document }));
  vm.runInContext("decorateCode", context)(win);
  return !!win.document.getElementById("mcCodeBanner");
}

test("Spam-Ordner: weder „Unsubscribe“ noch der Code-Hinweis; bei gewöhnlichen Mails beide", () => {
  assert.deepEqual([abmeldeKnopf(SPAM.nichts), codeHinweis(SPAM.nichts)], [true, true]);
  assert.deepEqual([abmeldeKnopf(SPAM.ordner), codeHinweis(SPAM.ordner)], [false, false]);
});

// wie bei den Logos (fillAvatar) zählt auch junkscore 100
test("Als Spam erkannte Mail außerhalb des Spam-Ordners: kein „Unsubscribe“ (bestätigt dem Absender die Adresse)", () => {
  assert.equal(abmeldeKnopf(SPAM.bewertung), false);
});
test("Als Spam erkannte Mail außerhalb des Spam-Ordners: kein Hinweis mit Code zum Kopieren", () => {
  assert.equal(codeHinweis(SPAM.bewertung), false);
});

// ---- Anhänge ----

function anhaenge(...namen) {
  const { context } = ladeLaut();
  const win = fenster({ browsingContext: "bc", goDoCommand: () => assert.fail("geöffnet") });
  const doc = win.document, gesichert = [];
  doc.documentElement.setAttribute("mc-conv-card", "");
  const list = el(doc, "div#attachmentList");
  for (const name of namen) {
    const [, stamm, endung] = /^(.+?)(\.[a-zA-Z0-9]{1,16})?$/.exec(name); // wie Thunderbirds setAttachmentName
    const i = el(doc, "richlistitem.attachmentItem", { name }, el(doc, "span.attachmentcell-name", {}, stamm),
      el(doc, "span.attachmentcell-extension", {}, endung || ""), el(doc, "span.attachmentcell-size", {}, "12 KB"));
    i.attachment = { name, save: async bc => gesichert.push([name, bc]) };
    list.append(i);
  }
  doc.body.append(el(doc, "div#attachmentView", {}, list));
  vm.runInContext("decorateAttachments", context)(doc);
  return { doc, gesichert, kacheln: list.children };
}

test("Anhang-Kachel: „Save Attachment“ sichert genau diesen Anhang, öffnet und wählt nichts; die Endung bleibt ein eigenes Stück", () => {
  const a = anhaenge("plan.pdf", "rechnung.pdf.exe");
  const knopf = a.kacheln[1].querySelector(".mc-att-save");
  for (const art of ["mousedown", "click", "dblclick"]) {
    assert.deepEqual([knopf.feuere(art).gestoppt, art], [true, art]);
  }
  assert.deepEqual(a.gesichert, [["rechnung.pdf.exe", "bc"]]);
  assert.equal(a.kacheln[1].querySelector(".mc-att-title > .attachmentcell-extension").textContent, ".exe");
  assert.equal(a.kacheln[1].getAttribute("tooltiptext"), "rechnung.pdf.exe (12 KB)");
});

test("Anhang-Kachel: Umkehrzeichen im Namen greifen nicht auf die Endung über (beide für sich gesetzt)", () => {
  const css = ohneKommentar(lies("chrome/userChrome.css"));
  for (const teil of ["name", "extension"]) {
    const regeln = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
      .filter(([, s]) => s.trim() == `#attachmentList .attachmentItem .mc-att-title > .attachmentcell-${teil}`);
    assert.ok(regeln.some(([, , r]) => /unicode-bidi:\s*isolate/.test(r)), teil);
  }
});

test("Tooltip der Anhang-Kachel: ein Name mit Umkehrzeichen (rechnung‹RLO›fdp.exe) täuscht keine andere Endung vor", () => {
  const tip = anhaenge("rechnung\u202efdp.exe").kacheln[0].getAttribute("tooltiptext");
  assert.ok(tip.includes("rechnung"));
  assert.doesNotMatch(tip, RICHTUNG);
  assert.equal(tip, "rechnungfdp.exe (12 KB)");
});

// ---- Absender ----

function absender(displayName, emailAddress) {
  const { context, CardEnhancer } = ladeLaut();
  const win = fenster({ gMessage: null, gMessageListeners: [] });
  const doc = win.document;
  const zeile = el(doc, "span.recipient-single-line", {}, `${displayName} <${emailAddress}>`);
  const li = Object.assign(el(doc, "li#fromRecipient0.header-recipient", {}, zeile), { displayName, emailAddress });
  doc.body.append(el(doc, "div#messageHeader", {}, li));
  const ich = Object.assign(Object.create(CardEnhancer.prototype), { headerDocs: new Set(), writeHeaderDate() {}, keepDateInMeta() {},
    addWinRestorer() {}, hookImipReset: () => () => {}, hookNotificationLayout() {}, hookHoverActions() {}, hookAttachmentQuickLook() {} });
  context.Services.prefs.setBoolPref?.("extensions.mailcards.bundledTheme", true);
  ich.hookHeaderAvatar(doc);
  return { text: zeile.textContent, tooltip: li.title };
}

test("Absender im Mailkopf: eine fremde Adresse als Name wird nicht gezeigt, sondern der wahre Anbieter; die Adresse steht im Tooltip", () => {
  assert.deepEqual(absender("service@bank.example", "x@boese.invalid"), { text: "boese.invalid", tooltip: "x@boese.invalid" });
  assert.deepEqual(absender("Anna Berg", "anna@firma.example"), { text: "Anna Berg", tooltip: "anna@firma.example" });
});

test("Absender im Mailkopf: nennt der Name eine andere Adresse („Bank service@bank.example“), ist die wahre Adresse zu sehen", () => {
  assert.match(absender("Bank service@bank.example", "x@boese.invalid").text, /boese/i);
});
test("Absender im Mailkopf: „Bank <service@bank.example>“ als Name wird nicht still zu „Bank“ gekürzt", () => {
  assert.match(absender("Bank <service@bank.example>", "x@boese.invalid").text, /boese/i);
});

test("Absender im Mailkopf: steht im Namen die eigene Adresse oder eine derselben Firma, bleibt der Name", () => {
  assert.equal(absender("Anna Berg <anna@firma.example>", "anna@firma.example").text, "Anna Berg");
  assert.equal(absender("Anna Berg <Anna@Firma.example>", "anna@firma.example").text, "Anna Berg");
  assert.equal(absender("Support support@firma.example", "noreply@mail.firma.example").text, "Support support@firma.example");
  assert.equal(absender("Team @Home", "team@firma.example").text, "Team @Home");
});

// ---- Zeichen aus der Mail in unserer Oberfläche ----

test("Kein Markup aus Text: die Erweiterung setzt nirgends innerHTML und wandelt keinen Text in Elemente um", () => {
  for (const n of readdirSync(new URL("../../extension/api/", import.meta.url)).filter(f => f.endsWith(".js"))) {
    assert.doesNotMatch(lies(`extension/api/${n}`), /\b(inner|outer)HTML\s*\+?=(?!=)|insertAdjacentHTML|createContextualFragment|parseFrom(Safe)?String|document\.write\(/, n);
  }
});

test("Einladung: Markup im Namen bleibt Text, eine zweite Adresse hinter der ersten bleibt sichtbar", () => {
  const { context } = ladeLaut();
  vm.runInContext("MailServices", context).accounts.allIdentities = [{ email: "ich@x.example" }];
  const win = fenster(), text = fenster(), doc = text.document;
  const namen = [`${MARKUP} <x@boese.invalid>`, "Chef <chef@firma.example> <x@boese.invalid>"].map(t => el(doc, "span.attendee-name", {}, t));
  doc.body.append(el(doc, "table.invitation-table", {}, ...namen.map(n => el(doc, "div.attendee-label", {}, n))));
  win.document.body.append(Object.assign(el(win.document, "browser#messagepane"), { contentDocument: doc }));
  vm.runInContext("decorateInvitation", context)(win);
  assert.ok(doc.querySelector("img") === null);
  assert.equal(namen[1].querySelector(".mc-inv-mail").textContent, "chef@firma.example");
  for (const n of namen) {
    assert.match(n.textContent, /<x@boese\.invalid>/);
  }
});
