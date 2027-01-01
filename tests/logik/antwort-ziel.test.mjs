// Auf welche Mail Antworten, Weiterleiten und „Als neu bearbeiten“ gehen, wenn die Konversation als Karten steht: ganzer Weg
// von Thunderbirds Befehlsverteiler bis zum Verfassen-Fenster, in der Leseansicht und im eigenen Mailfenster
// (mailliste.js, unterhaltung.js, mailkarten.js). Trifft ein Befehl die falsche Mail, stehen falsche Empfänger im
// Fenster. Dazu: Absender beim Nachfassen und die Zeile, in die die Kontaktauswahl einsetzt
import { test } from "node:test";
import assert from "node:assert/strict";
import { lade } from "./lader.mjs";
import { fenster, el } from "./minidom.mjs";

const ART = { ReplyToSender: "Absender", ReplyAll: "Alle", ReplyToGroup: "Gruppe", ReplyToList: "Liste", ForwardInline: "Weiterleiten",
  ForwardAsAttachment: "AlsAnhang", EditAsNew: "Neu", Redirect: "Umleiten" };

// Befehlsverteiler wie Thunderbirds commandController: wirkt auf die Mail seiner eigenen Ansicht
function verteiler(name, an, mail) {
  return { isCommandEnabled: () => true, doCommand: (befehl, ...rest) => an.push([name, befehl, mail()?.name, ...rest]) };
}

// mails: [Name, Datum, Entwurf?]; eigenesFenster: Mail per Doppelklick geöffnet
function konversation(mails, { eigenesFenster = false } = {}) {
  const x = lade();
  const { context } = x;
  const offen = [], thunderbird = [];
  Object.assign(context.Ci.nsIMsgCompType, ART);
  Object.assign(context.Ci.nsIMsgCompFormat, { Default: "normal", OppositeOfDefault: "umgekehrt" });
  const haupt = { ComposeMessage: (art, format, ordner, uris, ...rest) => offen.push({ art, format, mail: uris.join(), rest }) };
  context.Services.wm.getMostRecentWindow = () => haupt;
  const win = fenster({ matchMedia: () => ({ matches: true }), gDBView: { selection: { count: 1 }, numSelected: 1 } });
  const doc = win.document;
  const box = el(doc, "div#mcConversation");
  Object.assign(box, { scrollTop: 0, scrollTo() {}, rect: { top: 0, height: 600 } });
  const koepfe = mails.map(([name, date, entwurf = false], i) => ({
    name, date, messageKey: i + 1, isRead: true, author: `${name}@x.invalid`, folder: { URI: "ordner", flags: 0, isSpecialFolder: () => entwurf, getUriForMsg: h => h.name },
  }));
  const karten = koepfe.map((hdr, i) => {
    const k = el(doc, "div.mc-conv-card");
    k.__mcHdr = hdr;
    k.rect = { top: i * 150, height: 140 };
    box.append(k);
    return k;
  });
  const enhancer = Object.assign(Object.create(x.CardEnhancer.prototype), {
    addWinRestorer() {}, hookConversationArrivals: () => () => {}, updateStarButton() {},
  });
  let cc, conv;
  if (eigenesFenster) {
    const stack = el(doc, "stack");
    const mwin = { frameElement: el(doc, "browser#messageBrowser"), top: win, gMessage: koepfe[0], document: { getElementById: () => null },
      addEventListener() {}, displayMessage(uri) { this.gMessage = koepfe.find(h => h.name == uri); } };
    mwin.frameElement.contentWindow = mwin;
    stack.append(mwin.frameElement, box);
    doc.body.append(stack);
    cc = mwin.commandController = verteiler("Fenster", thunderbird, () => mwin.gMessage);
    const gezeigt = mwin.gMessage;
    mwin.gMessage = null; // (Karten stehen hier schon, kein Nachholen)
    enhancer.hookWindowConversation(mwin);
    mwin.gMessage = gezeigt;
    conv = stack.__mcConversation;
  } else {
    const pane = el(doc, "div#messagePane");
    pane.displayMessage = pane.displayMessages = () => {};
    doc.body.append(pane);
    win.gDBView.getSelectedMsgHdrs = () => [koepfe[0]];
    cc = win.commandController = verteiler("Liste", thunderbird, () => koepfe[0]);
    enhancer.hookConversation(win);
    conv = pane.__mcConversation;
    pane.append(box); // (das Einhängen räumt Karten einer älteren Fassung weg)
  }
  conv.box = box;
  conv.selectedHdr = koepfe[0];
  // Mailansicht einer Karte: dorthin gehen Tasten und Menü, sobald der Fokus in ihr liegt
  const inKarte = i => {
    const cw = { commandController: verteiler("Karte", thunderbird, () => koepfe[i]) };
    conv.onCardWindow(cw);
    return cw.commandController;
  };
  const taste = (key, i) => conv.onCardKey({ key, altKey: key != "Escape", target: karten[i], defaultPrevented: false, preventDefault() {}, stopPropagation() {} }, true);
  const umrandet = () => karten.filter(k => k.classList.contains("mc-selected")).map(k => k.__mcHdr.name).join();
  return { context, conv, cc, karten, koepfe, offen, thunderbird, inKarte, taste, umrandet,
    ziele: () => offen.map(o => `${o.art} ${o.mail}`) };
}
const DREI = [["anna", 100], ["ben", 200], ["clara", 300]];

// ---- Leseansicht ----

test("Leseansicht: ohne Rahmen gehen Antworten und Weiterleiten an die neueste Mail, nicht an die ältere aus der Liste", () => {
  const k = konversation(DREI);
  for (const befehl of ["cmd_reply", "cmd_replySender", "cmd_replyall", "cmd_forwardInline", "cmd_redirect", "cmd_editAsNew"]) k.cc.doCommand(befehl);
  assert.deepEqual(k.ziele(), ["Absender clara", "Absender clara", "Alle clara", "Weiterleiten clara", "Umleiten clara", "Neu clara"]);
  assert.deepEqual(k.thunderbird, []);
});

test("Leseansicht: die umrandete Karte gilt, auch wenn der Fokus noch im Text einer anderen Karte liegt", () => {
  const k = konversation(DREI);
  k.conv.select(k.karten[0]);
  const fokus = k.inKarte(0);
  k.taste("ArrowDown", 0);
  assert.equal(k.umrandet(), "ben");
  fokus.doCommand("cmd_replyall");
  k.cc.doCommand("cmd_replyall");
  assert.deepEqual(k.ziele(), ["Alle ben", "Alle ben"]);
  // Esc: wieder die neueste
  k.taste("Escape", 0);
  assert.equal(k.umrandet(), "");
  fokus.doCommand("cmd_reply");
  assert.equal(k.ziele().at(-1), "Absender clara");
  assert.deepEqual(k.thunderbird, []);
});

test("Leseansicht: ein Entwurf wird nie beantwortet; ohne Rahmen gilt die neueste empfangene Mail", () => {
  const k = konversation([["anna", 100], ["ben", 200], ["entwurf", 300, true]]);
  k.cc.doCommand("cmd_replyall");
  assert.deepEqual(k.ziele(), ["Alle ben"]);
  k.conv.select(k.karten[2]);
  assert.equal(k.cc.isCommandEnabled("cmd_replyall"), false);
  assert.equal(k.cc.isCommandEnabled("cmd_redirect"), false);
  k.cc.doCommand("cmd_replyall");
  k.inKarte(2).doCommand("cmd_forward");
  assert.deepEqual(k.ziele(), ["Alle ben"]);
  assert.deepEqual(k.thunderbird, []);
});

test("Leseansicht: Rechtsklick auf eine Karte geht vor der umrandeten", () => {
  const k = konversation(DREI);
  k.conv.select(k.karten[2]);
  Object.assign(k.conv, { menuOpen: true, menuCard: k.karten[0] });
  k.cc.doCommand("cmd_reply");
  k.inKarte(2).doCommand("cmd_replyall");
  assert.deepEqual(k.ziele(), ["Absender anna", "Alle anna"]);
});

test("Leseansicht: „Antwort an Liste“ geht in der Konversation an die umrandete Karte, bei einer einzelnen Mail bleibt es bei Thunderbird", () => {
  const k = konversation(DREI);
  k.cc.doCommand("cmd_replylist");
  assert.deepEqual(k.thunderbird, [["Liste", "cmd_replylist", "anna"]]);
  k.conv.thread = true;
  k.conv.select(k.karten[1]);
  k.cc.doCommand("cmd_replylist");
  assert.deepEqual(k.ziele(), ["Liste ben"]);
});

test("Leseansicht: mehrere Mails markiert (Stapel) – Thunderbird nimmt alle, keine einzelne Karte", () => {
  const k = konversation(DREI);
  k.conv.box.classList.add("mc-stack");
  k.cc.doCommand("cmd_forwardAttachment");
  assert.deepEqual(k.offen, []);
  assert.equal(k.thunderbird.length, 1);
});

// „Antwort an Newsgroup“ (Menü Message und Rechtsklick, cmd_replyGroup) nimmt dieselbe Karte wie „Antworten“ daneben
test("Leseansicht: „Antwort an Newsgroup“ beantwortet die umrandete Karte, nicht die Mail der Liste", () => {
  const k = konversation(DREI);
  k.conv.select(k.karten[2]);
  k.cc.doCommand("cmd_replyGroup");
  assert.deepEqual([k.ziele(), k.thunderbird], [["Gruppe clara"], []]);
});

test("Leseansicht: „Antwort an Liste“ beantwortet auch mit dem Fokus im Text einer anderen Karte die mit Alt+↓ umrandete", () => {
  const k = konversation(DREI);
  k.conv.thread = true;
  k.conv.select(k.karten[0]);
  const fokus = k.inKarte(0);
  k.taste("ArrowDown", 0);
  fokus.doCommand("cmd_replylist");
  assert.deepEqual([k.ziele(), k.thunderbird], [["Liste ben"], []]);
});

// Thunderbird zitiert bei markiertem Text nur diesen (mailnews.reply_quoting_selection, ab Werk an) und nimmt mit der
// Umschalttaste das andere Format; der Weg über die Karte gibt beides weiter
test("Leseansicht: markierter Text einer Karte – die Antwort zitiert nur die Auswahl", async () => {
  const k = konversation(DREI);
  k.context.Services.prefs.setBoolPref("mailnews.reply_quoting_selection", true);
  const actor = { sendQuery: async () => "nur dieser Satz" };
  const ansicht = { isRemoteBrowser: false, browsingContext: { currentWindowGlobal: { getActor: () => actor } } };
  const browser = el(k.karten[0].ownerDocument, "browser.mc-conv-browser");
  browser.contentWindow = { getMessagePaneBrowser: () => ansicht, gMessage: k.koepfe[0] };
  k.karten[0].append(browser);
  k.conv.select(k.karten[0]);
  k.cc.doCommand("cmd_reply");
  await new Promise(r => setImmediate(r));
  assert.deepEqual(k.ziele(), ["Absender anna"]);
  assert.equal(k.offen[0].rest[0], "nur dieser Satz");
});

test("Leseansicht: Umschalttaste beim Antworten auf eine Karte nimmt das andere Format (Text statt HTML)", () => {
  const k = konversation(DREI);
  k.cc.doCommand("cmd_reply", { shiftKey: true });
  assert.equal(k.offen[0].format, "umgekehrt");
});

// Köpfe der geladenen Karte (currentHeaderData ihrer Mailansicht)
function mitKoepfen(k, i, currentHeaderData) {
  const browser = el(k.karten[i].ownerDocument, "browser.mc-conv-browser");
  browser.contentWindow = { currentHeaderData, gMessage: k.koepfe[i] };
  k.karten[i].append(browser);
  return browser.contentWindow;
}

test("Leseansicht: „Antwort an Newsgroup“ und „Antwort an Liste“ sind nur frei, wenn die umrandete Karte dazu passt", () => {
  const k = konversation(DREI);
  const gruppe = "cmd_replyGroup", liste = "cmd_replylist";
  const frei = () => [gruppe, liste].map(b => k.cc.isCommandEnabled(b));
  k.conv.select(k.karten[0]);
  assert.deepEqual(frei(), [false, true]); // (Karte lädt noch)
  mitKoepfen(k, 0, { from: {} });
  mitKoepfen(k, 1, { newsgroups: {} });
  mitKoepfen(k, 2, { "list-post": {} });
  assert.deepEqual(frei(), [false, false]);
  for (const b of [gruppe, liste]) k.cc.doCommand(b);
  assert.deepEqual([k.ziele(), k.thunderbird], [[], []]);
  k.conv.select(k.karten[1]);
  assert.deepEqual(frei(), [true, false]);
  k.conv.select(k.karten[2]);
  assert.deepEqual(frei(), [false, true]);
  k.cc.doCommand(liste);
  assert.deepEqual(k.ziele(), ["Liste clara"]);
});

test("Leseansicht: Rechtsklick auf eine nicht gewählte Zeile der Liste – „Antwort an Liste“ und „an Newsgroup“ bleiben bei Thunderbird", () => {
  const k = konversation(DREI);
  k.conv.select(k.karten[1]);
  k.conv.win.mailContextMenu = { selectionIsOverridden: true };
  for (const b of ["cmd_replylist", "cmd_replyGroup"]) k.cc.doCommand(b);
  assert.deepEqual([k.ziele(), k.thunderbird.length], [[], 2]);
});

test("Leseansicht: scheitert die Abfrage der Auswahl, geht die Antwort trotzdem auf", async () => {
  const k = konversation(DREI);
  k.context.Services.prefs.setBoolPref("mailnews.reply_quoting_selection", true);
  const sicht = mitKoepfen(k, 2, { from: {} });
  sicht.getMessagePaneBrowser = () => ({ browsingContext: { currentWindowGlobal: { getActor: () => ({ sendQuery: async () => { throw new Error("weg"); } }) } } });
  k.cc.doCommand("cmd_reply");
  await new Promise(r => setImmediate(r));
  sicht.getMessagePaneBrowser = () => { throw new Error("geschlossen"); };
  k.cc.doCommand("cmd_replyall");
  assert.deepEqual(k.ziele(), ["Absender clara", "Alle clara"]);
});

// ---- Mail im eigenen Fenster ----

test("Eigenes Fenster: Knöpfe oben antworten auf die umrandete Karte, nach Esc wieder auf die geöffnete Mail", () => {
  const k = konversation(DREI, { eigenesFenster: true });
  k.cc.doCommand("cmd_reply");
  k.conv.select(k.karten[1]);
  k.cc.doCommand("cmd_replyall");
  k.taste("ArrowDown", 1);
  assert.equal(k.umrandet(), "clara");
  k.cc.doCommand("cmd_replyall");
  k.taste("Escape", 1);
  k.cc.doCommand("cmd_reply");
  assert.deepEqual(k.thunderbird, [["Fenster", "cmd_reply", "anna"], ["Fenster", "cmd_replyall", "ben"], ["Fenster", "cmd_replyall", "clara"],
    ["Fenster", "cmd_reply", "anna"]]);
});

test("Eigenes Fenster: Rechtsklick-Karte und gewählter Entwurf", () => {
  const k = konversation([...DREI, ["entwurf", 400, true]], { eigenesFenster: true });
  Object.assign(k.conv, { menuOpen: true, menuCard: k.karten[2] });
  k.cc.doCommand("cmd_replyall");
  assert.deepEqual(k.ziele(), ["Alle clara"]);
  Object.assign(k.conv, { menuOpen: false, menuCard: null });
  k.conv.select(k.karten[3]);
  assert.equal(k.cc.isCommandEnabled("cmd_reply"), false);
  k.cc.doCommand("cmd_reply");
  assert.deepEqual(k.ziele(), ["Alle clara"]);
  assert.deepEqual(k.thunderbird, []);
});

// Der Klick in Karte 1 lässt den Fokus dort; Alt+↓ umrandet Karte 2, bewegt den Fokus aber nicht. Kürzel und Menü gehen an
// die Mailansicht mit dem Fokus; beide Ansichten lenken sie auf die umrandete Karte um
test("Eigenes Fenster: nach Klick in eine Karte und Alt+↓ antwortet das Kürzel auf die umrandete Karte, nicht auf die alte", () => {
  const k = konversation(DREI, { eigenesFenster: true });
  k.conv.select(k.karten[0]);
  const fokus = k.inKarte(0);
  k.taste("ArrowDown", 0);
  fokus.doCommand("cmd_replyall");
  assert.deepEqual([...k.ziele(), ...k.thunderbird.map(t => t[2])].map(z => z.split(" ").at(-1)), ["ben"]);
});

test("Eigenes Fenster: nach Klick in eine Karte und Esc antwortet das Kürzel auf die geöffnete Mail, nicht auf diese Karte", () => {
  const k = konversation(DREI, { eigenesFenster: true });
  k.conv.select(k.karten[2]);
  const fokus = k.inKarte(2);
  k.taste("Escape", 2);
  fokus.doCommand("cmd_replyall");
  assert.deepEqual([...k.ziele(), ...k.thunderbird.map(t => t[2])].map(z => z.split(" ").at(-1)), ["anna"]);
});

test("Eigenes Fenster: nach Esc gilt die geöffnete Mail auch, wenn sie nicht die erste Karte ist oder ihre Karte fehlt", () => {
  const k = konversation(DREI, { eigenesFenster: true });
  k.conv.selectedHdr = k.koepfe[1];
  const fokus = k.inKarte(2);
  fokus.doCommand("cmd_replyall");
  k.karten[1].remove();
  fokus.doCommand("cmd_replyall");
  assert.deepEqual([k.ziele(), k.thunderbird], [["Alle ben", "Alle ben"], []]);
});

test("Eigenes Fenster: Fokus in der umrandeten Karte selbst bleibt bei Thunderbird; ein umrandeter Entwurf sperrt auch von dort", () => {
  const k = konversation([...DREI, ["entwurf", 400, true]], { eigenesFenster: true });
  const sicht = mitKoepfen(k, 1, { from: {} });
  sicht.commandController = verteiler("Karte", k.thunderbird, () => k.koepfe[1]);
  k.conv.onCardWindow(sicht);
  k.conv.select(k.karten[1]);
  sicht.commandController.doCommand("cmd_replyall");
  assert.deepEqual([k.ziele(), k.thunderbird], [[], [["Karte", "cmd_replyall", "ben"]]]);
  k.conv.select(k.karten[3]);
  assert.equal(sicht.commandController.isCommandEnabled("cmd_replyall"), false);
  sicht.commandController.doCommand("cmd_replyall");
  assert.deepEqual([k.ziele(), k.thunderbird.length], [[], 1]);
});

// ---- Nachfassen: Absender ----

function nachfassen({ kopf, beste = null, adresse, oeffne = () => {} }) {
  const { FollowUp, context } = lade();
  const offen = [], beobachter = new Set(), behalten = [], fehler = [];
  context.log = (...a) => fehler.push(a[0]);
  context.ChromeUtils.importESModule = () => ({ MailUtils: { getIdentityForHeader: kopf, getBestIdentity: () => [beste, beste && {}] } });
  context.MailServices.headerParser.parseDecodedHeader = adresse;
  context.Services.ww.registerNotification = b => beobachter.add(b);
  context.Services.ww.unregisterNotification = b => beobachter.delete(b);
  context.MailServices.compose.OpenComposeWindow = (...a) => {
    offen.push(a[5]);
    oeffne(w => beobachter.forEach(b => b.observe(w, "domwindowopened")));
  };
  FollowUp.keepIdentity = (w, id) => behalten.push([w.name, id.key]);
  return { antworte: () => FollowUp.reply({ author: "B <b@x.invalid>", folder: { getUriForMsg: () => "u" } }, null), offen, beobachter, behalten, fehler };
}
const B = { key: "idB", email: "b@x.invalid" }, C = { key: "idC", email: "c@x.invalid" };
const verfassenFenster = (name, art = "msgcompose") => {
  const w = fenster({ name });
  w.document.documentElement.setAttribute("windowtype", art);
  return w;
};

test("Nachfassen: unlesbarer Absender – die Identität mit der Adresse der Mail gilt; ganz ohne Auskunft wählt Thunderbird, das Fenster geht trotzdem auf", () => {
  const unlesbar = nachfassen({ kopf: () => [C], beste: B, adresse: () => { throw new Error("kaputt"); } });
  unlesbar.antworte();
  assert.deepEqual(unlesbar.offen, [B]);
  const ohne = nachfassen({ kopf: () => { throw new Error("weg"); }, adresse: () => [] });
  ohne.antworte();
  assert.deepEqual(ohne.offen, [null]);
  assert.deepEqual(ohne.fehler, ["follow up identity"]);
});

test("Nachfassen: zwei Fenster behalten je ihre Identität; nur ein Verfassen-Fenster wird überwacht", () => {
  const fensterliste = [verfassenFenster("eins"), verfassenFenster("zwei"), verfassenFenster("anderes", "alert:alert")];
  const ids = [B, C, B];
  let n = 0;
  const f = nachfassen({ kopf: () => [ids[n]], adresse: () => [{ email: ids[n].email }], oeffne: melde => melde(fensterliste[n]) });
  for (; n < 3; n++) f.antworte();
  // geladen wird in anderer Reihenfolge als geöffnet
  for (const w of [...fensterliste].reverse()) w.rufe({ type: "load" }, false);
  assert.deepEqual(f.behalten, [["zwei", "idC"], ["eins", "idB"]]);
  assert.equal(f.beobachter.size, 0);
});

test("Nachfassen: scheitert das Öffnen, bleibt kein Beobachter stehen, der später ein fremdes Fenster umstellt", () => {
  const f = nachfassen({ kopf: () => [B], adresse: () => [{ email: B.email }], oeffne: () => { throw new Error("geht nicht"); } });
  assert.throws(() => f.antworte(), /geht nicht/);
  assert.equal(f.beobachter.size, 0);
  assert.deepEqual(f.behalten, []);
});

// ---- Kontaktauswahl: Zeile und Adresse ----

function kontaktauswahl(kontakte) {
  const { context } = lade();
  const gesetzt = [];
  const win = fenster({ performance: { now: () => 1000 }, addressRowAddRecipientsArray: (zeile, a) => gesetzt.push([zeile.id, ...a]) });
  const doc = win.document;
  const buch = { dirName: "Buch", URI: "b", childNodes: [], isRemote: false,
    childCards: kontakte.map(([displayName, primaryEmail]) => ({ displayName, primaryEmail, emailAddresses: [primaryEmail] })) };
  context.MailServices.ab = { directories: [buch], getDirectory: () => buch };
  context.contactPickerAddress = e => e.email;
  for (const art of ["To", "Cc", "Bcc", "Reply"]) {
    doc.body.append(el(doc, `div#addressRow${art}.address-row`, {}, el(doc, "div.address-container", {}, el(doc, "input.address-row-input"))));
  }
  const neu = doc.createXULElement;
  doc.createXULElement = n => Object.assign(neu(n), { state: "closed", openPopup() { this.state = "open"; },
    hidePopup() { this.state = "closed"; this.feuere("popuphiding"); this.feuere("popuphidden"); } });
  context.hookComposeContactPicker(win, new Set());
  const zeile = art => doc.getElementById(`addressRow${art}`);
  return { doc, gesetzt, zeile, oeffne: art => zeile(art).querySelector(".mc-cp-plus").feuere("click"),
    namen: () => doc.querySelectorAll(".mc-cp-name") };
}

test("Kontaktauswahl: jede Zeile bekommt ihren eigenen Empfänger – Bcc landet nie sichtbar in To oder Cc", () => {
  const k = kontaktauswahl([["Anna", "anna@x.invalid"], ["Ben", "ben@x.invalid"]]);
  for (const [art, n] of [["Bcc", 0], ["Reply", 1], ["Cc", 1], ["To", 0]]) {
    k.oeffne(art);
    // der Cursor steht noch in einer anderen Zeile: maßgeblich bleibt das angeklickte ⊕
    k.zeile("To").querySelector("input").focus();
    k.namen()[n].feuere("click");
    assert.equal(k.doc.activeElement, k.zeile(art).querySelector("input"), art);
  }
  assert.deepEqual(k.gesetzt, [["addressRowBcc", "anna@x.invalid"], ["addressRowReply", "ben@x.invalid"], ["addressRowCc", "ben@x.invalid"],
    ["addressRowTo", "anna@x.invalid"]]);
});

test("Kontaktauswahl: zwei Personen gleichen Namens bleiben unterscheidbar, der Klick setzt die Adresse aus dem Tooltip ein", () => {
  const k = kontaktauswahl([["Max Muster", "max@firma.invalid"], ["Max Muster", "max@privat.invalid"]]);
  k.oeffne("To");
  assert.deepEqual(k.namen().map(n => n.title), ["max@firma.invalid", "max@privat.invalid"]);
  k.namen()[1].feuere("click");
  assert.deepEqual(k.gesetzt, [["addressRowTo", "max@privat.invalid"]]);
});
