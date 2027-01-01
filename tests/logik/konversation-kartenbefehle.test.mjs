// Konversation: Löschen, Verschieben, Kopieren, Spam, Schlagwörter und Archivieren einer einzelnen Karte (cardRun, setJunk,
// awaitArchive in hookCardCommands, extension/api/mailliste.js): genau diese eine Mail, nie die Auswahl der Liste, und die
// Karte verschwindet nur, wenn die Mail ihren Ordner wirklich verlässt
import { test } from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { lade } from "./lader.mjs";

function klassen() {
  const s = new Set();
  return { add: c => s.add(c), remove: c => s.delete(c), contains: c => s.has(c) };
}
const ruhe = () => new Promise(r => setImmediate(r));
const gleich = (a, b) => assert.deepEqual(JSON.parse(JSON.stringify(a)), b);
const SPAM = 0x40000000, EINGANG = 0x1000;

class Ordner {
  constructor(name, { flags = 0, loeschbar = true, spam = null } = {}) {
    Object.assign(this, { name, URI: `imap://halo@example.invalid/${name}`, flags, canDeleteMessages: loeschbar, ruf: [] });
    this.server = { spamSettings: spam, canHaveFilters: true, rootFolder: { getFolderWithFlags: f => (f == EINGANG ? Ordner.eingang : null) } };
    this.msgDatabase = { setStringProperty: (key, feld, wert) => this.ruf.push(["db", key, feld, wert]) };
  }
  isSpecialFolder(f) { return !!(this.flags & f); }
  getFlag(f) { return !!(this.flags & f); }
  getUriForMsg(h) { return `${this.URI}#${h.messageKey}`; }
  deleteMessages(h, _w, sofort, verschieben, _l, rueckgaengig) {
    this.ruf.push(["löschen", h.map(x => x.messageKey), sofort, verschieben, rueckgaengig]);
  }
  markMessagesRead(h, an) { this.ruf.push(["gelesen", h.map(x => x.messageKey), an]); }
  addKeywordsToMessages(h, k) { this.ruf.push(["+", h.map(x => x.messageKey), k]); }
  removeKeywordsFromMessages(h, k) { this.ruf.push(["-", h.map(x => x.messageKey), k]); }
}

// Leseansicht mit zwei Karten; die erste ist umrandet, in der Liste ist eine andere Mail gewählt
function ansicht({ ordner = new Ordner("Gesendet"), felder = {}, prefs = {}, bestaetigt = true, Archiver = null, kopieren = null } = {}) {
  const h = lade({ prefs });
  const { context, CardEnhancer } = h;
  const { Ci } = context;
  Ci.nsIMsgFolder = Ordner;
  Ci.nsIJunkMailPlugin = { IS_SPAM_SCORE: 100, IS_HAM_SCORE: 0, UNCLASSIFIED: 0, GOOD: 1, JUNK: 2 };
  Ci.nsMsgFolderFlags = { Junk: SPAM, Inbox: EINGANG, Drafts: 0x400, Trash: 0x100, Queue: 0x800 };
  Ci.nsISpamSettings = { MANUAL_MARK_MODE_MOVE: 0, MANUAL_MARK_MODE_DELETE: 1 };
  context.Cr.NS_MSG_ERROR_FOLDER_MISSING = 0x80550013;
  context.Components = { isSuccessCode: s => s === 0 };
  const r = { h, context, kopiert: [], gefragt: [], gelernt: [], meldungen: [], anListe: [], geoeffnet: [], ordnerNach: new Map() };
  context.Cc["@mozilla.org/messenger/filter-plugin;1?name=bayesianfilter"].getService = () => ({
    setMessageClassification: (uri, war, wird) => r.gelernt.push([uri, war, wird]),
  });
  const MailServices = vm.runInContext("MailServices", context);
  MailServices.copy.copyMessages = kopieren?.(r) || ((von, hdrs, nach, verschieben, hoerer) => {
    r.kopiert.push([von.name, hdrs.map(x => x.messageKey), nach.name, verschieben]);
    r.antwort = status => (hoerer?.onStopCopy(status), ruhe()); // der Server hat geantwortet
  });
  MailServices.tags.getAllTags = () => [{ key: "$label1", color: "#f00" }, { key: "$label2", color: "#0f0" }];
  const MailUtils = {
    confirmDelete(sofort, view, f) {
      r.gefragt.push([sofort, view.numSelected, view.hdrForFirstSelectedMessage.messageKey, f.name]);
      return bestaetigt;
    },
    getExistingFolder: uri => r.ordnerNach.get(uri) || null,
  };
  const alt = context.ChromeUtils.importESModule;
  context.ChromeUtils.importESModule = url => (url.includes("MailUtils") ? { MailUtils }
    : url.includes("MessageArchiver") && Archiver ? { MessageArchiver: Archiver } : alt(url));
  context.Services.prompt.asyncAlert = (_bc, _typ, titel, text) => r.meldungen.push([titel, text]);

  const pane = { displayMessage() {}, displayMessages() {}, classList: klassen() };
  const cc = { doCommand: c => r.anListe.push(c), isCommandEnabled: () => true };
  const win = {
    commandController: cc, browsingContext: { top: {} }, closed: false, addEventListener() {},
    document: { getElementById: id => (id == "messagePane" ? pane : null), l10n: { formatValues: async () => ["Titel", "Text"] } },
    gDBView: { getSelectedMsgHdrs: () => [{ folder: new Ordner("Liste"), messageKey: 99 }] },
    top: {
      document: { getElementById: () => null, querySelectorAll: () => [] }, addEventListener() {}, removeEventListener() {},
      ComposeMessage: (...a) => r.geoeffnet.push(a[3]), SaveAsFile: a => r.geoeffnet.push(a),
    },
  };
  const enhancer = { __proto__: CardEnhancer.prototype, addWinRestorer() {}, hookConversationArrivals: () => () => {}, updateStarButton() {} };
  CardEnhancer.prototype.hookConversation.call(enhancer, win);
  const conv = pane.__mcConversation;
  const box = { isConnected: true, classList: klassen(), cards: [] };
  box.querySelectorAll = sel => (sel.includes("mc-selected") ? box.cards.filter(c => c.classList.contains("mc-selected")) : box.cards);
  box.querySelector = sel => box.querySelectorAll(sel)[0] || null;
  r.karte = (messageKey, f = ordner) => {
    const werte = { junkscore: "", keywords: "", ...felder };
    const c = { isConnected: true, parentNode: box, classList: klassen(), querySelector: () => null, closest: () => null,
      __mcHdr: { messageKey, date: messageKey, folder: f, isRead: true, isFlagged: false, getStringProperty: k => werte[k] ?? "" } };
    c.remove = () => {
      box.cards = box.cards.filter(x => x != c);
      c.isConnected = false;
      c.parentNode = null;
    };
    box.cards.push(c);
    return c;
  };
  const karte = r.karte(1);
  r.karte(2);
  conv.box = box;
  conv.select(karte);
  return Object.assign(r, { conv, box, cc, win, ordner, erste: karte, steht: () => box.cards.map(c => c.__mcHdr.messageKey) });
}
const warten = () => new Promise(r => setTimeout(r, 0));

test("Karte löschen: fragt für genau diese Mail; wer abbricht, behält Mail und Karte", () => {
  for (const [befehl, sofort] of [["cmd_deleteMessage", false], ["cmd_shiftDeleteMessage", true]]) {
    const nein = ansicht({ bestaetigt: false });
    nein.cc.doCommand(befehl);
    gleich(nein.gefragt, [[sofort, 1, 1, "Gesendet"]]);
    assert.deepEqual(nein.ordner.ruf, []);
    assert.deepEqual(nein.steht(), [1, 2]);
    const ja = ansicht();
    ja.cc.doCommand(befehl);
    // endgültig nur mit Umschalt, sonst mit Rückgängig in den Papierkorb
    gleich(ja.ordner.ruf, [["löschen", [1], sofort, false, !sofort]]);
    assert.deepEqual(ja.steht(), [2]);
    assert.deepEqual([...nein.anListe, ...ja.anListe], []);
  }
});

test("Karte löschen: scheitert es (Ordner beschäftigt), bleibt die Karte stehen und die Liste unberührt", () => {
  const a = ansicht();
  a.ordner.deleteMessages = () => {
    throw new Error("NS_MSG_FOLDER_BUSY");
  };
  a.cc.doCommand("cmd_deleteMessage");
  assert.deepEqual(a.steht(), [1, 2]);
  assert.deepEqual(a.anListe, []);
  // kein Recht zum Löschen: gar nicht erst fragen
  const b = ansicht({ ordner: new Ordner("Geteilt", { loeschbar: false }) });
  b.cc.doCommand("cmd_deleteMessage");
  b.cc.doCommand("cmd_moveMessage", new Ordner("Ziel"));
  assert.deepEqual([b.gefragt.length, b.kopiert.length, b.ordner.ruf.length, b.anListe.length], [0, 0, 0, 0]);
  assert.deepEqual(b.steht(), [1, 2]);
});

test("Karte verschieben und kopieren: nur beim Verschieben geht die Karte, erst mit der Zusage des Servers; das Ziel wird gemerkt", async () => {
  const ziel = new Ordner("Ziel");
  for (const [befehl, weg] of [["cmd_moveMessage", true], ["cmd_copyMessage", false]]) {
    const a = ansicht();
    a.cc.doCommand(befehl, ziel);
    gleich(a.kopiert, [["Gesendet", [1], "Ziel", weg]]);
    await ruhe();
    assert.deepEqual(a.steht(), [1, 2], "vor der Antwort");
    await a.antwort(0);
    assert.deepEqual(a.steht(), weg ? [2] : [1, 2]);
    assert.equal(a.h.prefs.get("mail.last_msg_movecopy_target_uri"), ziel.URI);
    assert.equal(a.h.prefs.get("mail.last_msg_movecopy_was_move"), weg);
  }
});

test("Karte verschieben: in denselben Ordner, ohne Ordner oder bei einem Fehler bleibt sie und das gemerkte Ziel unverändert", () => {
  const merk = { "mail.last_msg_movecopy_target_uri": "alt" };
  const a = ansicht({ prefs: merk });
  a.cc.doCommand("cmd_moveMessage", a.ordner);
  a.cc.doCommand("cmd_moveMessage", undefined);
  a.cc.doCommand("cmd_moveMessage", { URI: "kein Ordner" });
  assert.deepEqual(a.kopiert, []);
  assert.deepEqual(a.steht(), [1, 2]);
  const b = ansicht({ prefs: merk, kopieren: () => () => {
    throw new Error("NS_MSG_FOLDER_BUSY");
  } });
  b.cc.doCommand("cmd_moveMessage", new Ordner("Ziel"));
  assert.deepEqual(b.steht(), [1, 2]);
  for (const x of [a, b]) {
    assert.equal(x.h.prefs.get("mail.last_msg_movecopy_target_uri"), "alt");
    assert.deepEqual(x.anListe, []);
  }
});

test("Karte verschieben: ältere Fassung mit Nachrichtenfenster statt Ja/Nein, genau einmal kopiert", async () => {
  const a = ansicht({ kopieren: r => (von, hdrs, nach, verschieben, hoerer, fenster) => {
    if (fenster === true) {
      throw new Error("NS_ERROR_XPC_BAD_CONVERT_JS");
    }
    r.kopiert.push([nach.name, hdrs.length, verschieben]);
    hoerer.onStopCopy(0);
  } });
  a.cc.doCommand("cmd_moveMessage", new Ordner("Ziel"));
  await ruhe();
  gleich(a.kopiert, [["Ziel", 1, true]]);
  assert.deepEqual(a.steht(), [2]);
});

test("Karte „Erneut verschieben“: gemerkter Ordner und gemerkte Art; ohne Ordner oder im Ziel selbst gesperrt", async () => {
  const ziel = new Ordner("Ziel");
  const mit = (wert, ordner) => {
    const a = ansicht({ ordner, prefs: { "mail.last_msg_movecopy_target_uri": ziel.URI, "mail.last_msg_movecopy_was_move": wert } });
    a.ordnerNach.set(ziel.URI, ziel);
    return a;
  };
  const verschieben = mit(true), kopieren = mit(false), imZiel = mit(true, ziel), ohne = ansicht();
  for (const a of [verschieben, kopieren, imZiel, ohne]) {
    a.cc.doCommand("cmd_moveToFolderAgain");
    assert.deepEqual(a.anListe, []);
  }
  gleich(verschieben.kopiert, [["Gesendet", [1], "Ziel", true]]);
  await verschieben.antwort(0);
  assert.deepEqual(verschieben.steht(), [2]);
  gleich(kopieren.kopiert, [["Gesendet", [1], "Ziel", false]]);
  assert.deepEqual(kopieren.steht(), [1, 2]);
  for (const a of [imZiel, ohne]) {
    assert.equal(a.cc.isCommandEnabled("cmd_moveToFolderAgain"), false);
    assert.deepEqual([a.kopiert.length, a.steht().length], [0, 2]);
  }
});

test("Karte als Spam: Einstufung, Lernen und Ablage nach den Einstellungen des Kontos", () => {
  const spam = new Ordner("Spam", { flags: SPAM });
  const mit = einst => {
    const a = ansicht({ ordner: new Ordner("Eingang", { spam: einst }) });
    a.ordnerNach.set(spam.URI, spam);
    a.cc.doCommand("cmd_markAsJunk");
    gleich(a.ordner.ruf.slice(0, 3), [["gelesen", [1], true], ["db", 1, "junkscore", "100"], ["db", 1, "junkscoreorigin", "user"]]);
    gleich(a.gelernt, [[`${a.ordner.URI}#1`, 0, 2]]);
    return a;
  };
  // nur einstufen
  const bleibt = mit({ manualMark: false, spamFolderURI: spam.URI });
  assert.deepEqual([bleibt.kopiert.length, bleibt.steht().length, bleibt.ordner.ruf.length], [0, 2, 3]);
  // in den Spam-Ordner
  const ablegen = mit({ manualMark: true, manualMarkMode: 0, spamFolderURI: spam.URI });
  gleich(ablegen.kopiert, [["Eingang", [1], "Spam", true]]);
  assert.deepEqual(ablegen.steht(), [2]);
  // Spam-Ordner gibt es nicht mehr: nichts verschieben, nichts löschen, die Karte bleibt
  const ohne = mit({ manualMark: true, manualMarkMode: 0, spamFolderURI: "imap://weg" });
  assert.deepEqual([ohne.kopiert.length, ohne.steht().length, ohne.ordner.ruf.length], [0, 2, 3]);
  // löschen: in den Papierkorb (nicht sofort), mit Rückgängig
  const loeschen = mit({ manualMark: true, manualMarkMode: 1 });
  gleich(loeschen.ordner.ruf[3], ["löschen", [1], false, false, true]);
  assert.deepEqual(loeschen.steht(), [2]);
});

// Thunderbird löscht dann nicht („If this is in the trash, let's not delete“, nsMsgDBFolder::DetermineActionsForJunkChange);
// dort löschte deleteMessages endgültig und ohne Rückfrage
test("Karte als Spam im Papierkorb: bei „Spam löschen“ nur einstufen, nie endgültig löschen", () => {
  const a = ansicht({ ordner: new Ordner("Papierkorb", { flags: 0x100, spam: { manualMark: true, manualMarkMode: 1 } }) });
  a.cc.doCommand("cmd_markAsJunk");
  assert.equal(a.ordner.ruf.filter(([was]) => was == "löschen").length, 0);
  assert.ok(a.ordner.ruf.some(([was, , feld, wert]) => was == "db" && feld == "junkscore" && wert == "100"));
  assert.equal(a.gelernt.length, 1);
});

test("Karte „Kein Spam“: aus dem Spam-Ordner in den Eingang, sonst nur umstufen; nie löschen", () => {
  Ordner.eingang = new Ordner("Eingang", { flags: EINGANG });
  const a = ansicht({ ordner: new Ordner("Spam", { flags: SPAM, spam: { manualMark: true, manualMarkMode: 1 } }), felder: { junkscore: "100" } });
  a.cc.doCommand("cmd_markAsNotJunk");
  gleich(a.gelernt, [[`${a.ordner.URI}#1`, 2, 1]]);
  gleich(a.kopiert, [["Spam", [1], "Eingang", true]]);
  assert.deepEqual(a.steht(), [2]);
  const b = ansicht({ ordner: new Ordner("Projekte", { spam: { manualMark: true, manualMarkMode: 1 } }), felder: { junkscore: "100" } });
  b.cc.doCommand("cmd_markAsNotJunk");
  assert.deepEqual([b.kopiert.length, b.steht().length], [0, 2]);
  for (const x of [a, b]) {
    assert.equal(x.ordner.ruf.some(([was]) => was == "löschen" || was == "gelesen"), false);
  }
});

test("Karte: Schlagwörter setzen, umschalten und entfernen nach dem Stand der Karte, unbekannte Merkmale bleiben", () => {
  const a = ansicht({ felder: { keywords: "$label1 NonJunk $label2" } });
  a.cc.doCommand("cmd_tag1");
  a.cc.doCommand("cmd_toggleTag", { target: { value: "$label2" } });
  a.cc.doCommand("cmd_removeTags");
  a.cc.doCommand("cmd_tag9"); // neuntes Schlagwort gibt es nicht
  gleich(a.ordner.ruf, [["-", [1], "$label1"], ["-", [1], "$label2"], ["-", [1], "$label1 $label2"]]);
  const b = ansicht();
  b.cc.doCommand("cmd_tag2");
  b.cc.doCommand("cmd_removeTags");
  gleich(b.ordner.ruf, [["+", [1], "$label2"]]);
  assert.deepEqual([...a.anListe, ...b.anListe], []);
  assert.deepEqual(a.steht(), [1, 2]);
});

test("Karte: Entwurf bearbeiten öffnet genau den Entwurf der Karte, bei einer gewöhnlichen Mail nichts", () => {
  const a = ansicht({ ordner: new Ordner("Entwürfe", { flags: 0x400 }) });
  a.cc.doCommand("cmd_editDraftMsg");
  gleich(a.geoeffnet, [[`${a.ordner.URI}#1`]]);
  const b = ansicht();
  b.cc.doCommand("cmd_editDraftMsg");
  assert.deepEqual([b.geoeffnet.length, b.anListe.length], [0, 0]);
});

// Archivieren: ende(fehler) beendet den Lauf des Archivierers
function archivierer() {
  const lauf = { mails: [], ende: null };
  lauf.Archiver = class {
    static canArchive() { return true; }
    archiveMessages(hdrs) {
      lauf.mails.push(...hdrs.map(x => x.messageKey));
      return new Promise((gut, schlecht) => {
        lauf.ende = fehler => (fehler ? schlecht(fehler) : gut());
      });
    }
  };
  return lauf;
}

test("Karte archivieren: sie geht erst nach dem Gelingen; bis dahin tun Löschen, Verschieben und nochmaliges Archivieren nichts", async () => {
  const lauf = archivierer();
  const a = ansicht({ Archiver: lauf.Archiver });
  a.cc.doCommand("cmd_archive");
  assert.deepEqual(a.steht(), [1, 2]);
  for (const c of ["cmd_archive", "cmd_deleteMessage", "cmd_shiftDeleteMessage", "cmd_markAsJunk"]) {
    assert.equal(a.cc.isCommandEnabled(c), false, c);
    a.cc.doCommand(c);
  }
  a.cc.doCommand("cmd_moveMessage", new Ordner("Ziel"));
  assert.deepEqual(lauf.mails, [1]);
  assert.deepEqual([a.ordner.ruf.length, a.kopiert.length, a.anListe.length], [0, 0, 0]);
  lauf.ende();
  await warten();
  assert.deepEqual(a.steht(), [2]);
  assert.deepEqual(a.meldungen, []);
  // danach weiter gesperrt: Entf trifft weder die Nachbarkarte noch die Liste
  a.cc.doCommand("cmd_deleteMessage");
  assert.deepEqual([a.ordner.ruf.length, a.anListe.length], [0, 0]);
});

test("Karte archivieren: scheitert es, bleibt die Karte, eine Meldung kommt und Löschen wirkt wieder auf sie", async () => {
  const lauf = archivierer();
  const a = ansicht({ Archiver: lauf.Archiver });
  a.cc.doCommand("cmd_archive");
  lauf.ende(new Error("kein Platz"));
  await warten();
  assert.deepEqual(a.steht(), [1, 2]);
  assert.equal(a.meldungen.length, 1);
  a.cc.doCommand("cmd_deleteMessage");
  gleich(a.ordner.ruf, [["löschen", [1], false, false, true]]);
  assert.deepEqual(a.anListe, []);
});

test("Karte archivieren: wurde die Konversation inzwischen neu gebaut, geht die neue Karte derselben Mail, keine andere", async () => {
  const lauf = archivierer();
  const a = ansicht({ Archiver: lauf.Archiver });
  a.cc.doCommand("cmd_archive");
  a.erste.remove();
  a.karte(1, new Ordner("Anderswo")); // gleiche Nummer in einem anderen Ordner ist eine andere Mail
  a.karte(1);
  lauf.ende();
  await warten();
  assert.deepEqual(a.box.cards.map(c => `${c.__mcHdr.folder.name} ${c.__mcHdr.messageKey}`), ["Gesendet 2", "Anderswo 1"]);
});

test("Karte archivieren: Fenster inzwischen zu – die Fehlermeldung kommt im Hauptfenster", async () => {
  const lauf = archivierer();
  const a = ansicht({ Archiver: lauf.Archiver });
  let gefragt = 0;
  a.context.Services.wm.getMostRecentWindow = () => {
    gefragt++;
    return { browsingContext: { top: {} } };
  };
  a.cc.doCommand("cmd_archive");
  a.win.closed = true;
  lauf.ende(Object.assign(new Error("weg"), { result: 0x80550013 }));
  await warten();
  assert.equal(gefragt, 1);
  assert.equal(a.meldungen.length, 1);
});
