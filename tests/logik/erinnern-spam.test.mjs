// Erinnern (Remind, mail.js) als ganzer Weg hin und zurück sowie Spam-Markierung einer Karte der Konversation
// (setJunk in hookCardCommands, mailliste.js): keine Mail verschwindet, keine fremde wird verschoben.
// Einzelfälle des Zurücklegens (Ablehnung, Zeitlimit, Ordner weg) stehen in erinnern.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { lade } from "./lader.mjs";

const PREF = "extensions.mailcards.reminders";
const EINGANG = "imap://x/INBOX", ARCHIV = "imap://x/Archiv", ERINNERN = "imap://x/Erinnern";

// ---------- Erinnern: kleines Postfach, dessen Kopierdienst Mails wirklich verschiebt ----------
function postfach() {
  const x = lade();
  const { Remind, prefs, context } = x;
  const ordner = {};
  for (const URI of [EINGANG, ARCHIV, ERINNERN]) {
    const f = { URI, mails: [], server: { type: "imap" } };
    f.msgDatabase = { getMsgHdrForMessageID: id => !f.veraltet && f.mails.find(m => m.messageId == id) || null };
    f.markMessagesRead = (hdrs, read) => hdrs.forEach(h => {
      h.isRead = read;
    });
    // Abruf vom Server: danach kennt die Übersicht alle Mails
    f.QueryInterface = () => f;
    f.updateFolderWithListener = (_fenster, l) => {
      welt.abrufe++;
      // offline wirft Thunderbird nicht und ruft auch nicht zurück
      if (welt.offline) {
        return;
      }
      f.veraltet = false;
      setTimeout(() => l.OnStopRunningUrl(null, 0), 0);
    };
    ordner[URI] = f;
  }
  const lege = (URI, id, isRead = true) => {
    const hdr = { messageId: id, mime2DecodedSubject: `Betreff ${id}`, isRead, folder: ordner[URI] };
    ordner[URI].mails.push(hdr);
    return hdr;
  };
  const welt = { ...x, ordner, lege, auftraege: 0, abrufe: 0, offline: false, meldungen: [], lehntAb: () => false };
  context.Services.io.offline = false;
  context.Components = { isSuccessCode: s => s === 0 };
  context.MailServices = {
    folderLookup: { getFolderForURL: uri => ordner[uri] || null },
    copy: {
      copyMessages(src, hdrs, dest, move, listener) {
        welt.auftraege++;
        const ab = welt.lehntAb(src, dest, welt.auftraege);
        if (!ab) {
          for (const h of [...hdrs]) {
            src.mails.splice(src.mails.indexOf(h), 1);
            lege(dest.URI, h.messageId, h.isRead);
          }
        }
        setTimeout(() => listener.onStopCopy(ab ? 1 : 0), 0);
      },
    },
  };
  // (Pause vor dem Zurücklegen verkürzen, das Zeitlimit des Kopierdiensts nicht)
  context.setTimeout = (fn, ms) => setTimeout(fn, ms > 1000 ? ms : 0);
  context.clearTimeout = clearTimeout;
  Remind.folderFor = async () => ordner[ERINNERN];
  Remind.notify = (e, titel) => welt.meldungen.push([e.id, titel || "fällig"]);
  welt.liste = () => JSON.parse(prefs.get(PREF) || "[]");
  welt.ids = URI => ordner[URI].mails.map(m => m.messageId).sort();
  return welt;
}
const vorbei = () => new Date(Date.now() - 1000);
const spaeter = () => new Date(Date.now() + 3600e3);

test("Erinnern: hin und zurück: jede Mail kommt ungelesen in ihren eigenen Ordner, andere Mails bleiben liegen", async () => {
  const w = postfach();
  const a = w.lege(EINGANG, "a@x"), b = w.lege(ARCHIV, "b@x");
  w.lege(EINGANG, "fremd@x");
  w.lege(ERINNERN, "fremd2@x");
  await w.Remind.remind([a, b], vorbei());
  assert.deepEqual([w.ids(EINGANG), w.ids(ARCHIV), w.ids(ERINNERN)], [["fremd@x"], [], ["a@x", "b@x", "fremd2@x"]]);
  await w.Remind.check();
  assert.deepEqual([w.ids(EINGANG), w.ids(ARCHIV), w.ids(ERINNERN)], [["a@x", "fremd@x"], ["b@x"], ["fremd2@x"]]);
  const gelesen = id => Object.values(w.ordner).flatMap(f => f.mails).find(m => m.messageId == id).isRead;
  assert.deepEqual(["a@x", "b@x", "fremd@x", "fremd2@x"].map(gelesen), [false, false, true, true]);
  assert.deepEqual(w.liste(), []);
  assert.deepEqual(w.meldungen, [["a@x", "fällig"], ["b@x", "fällig"]]);
});

test("Erinnern: vor der Zeit bleibt die Mail liegen, danach kommt sie genau einmal zurück", async () => {
  const w = postfach();
  await w.Remind.remind([w.lege(EINGANG, "a@x")], spaeter());
  await w.Remind.check();
  assert.deepEqual([w.auftraege, w.ids(ERINNERN), w.meldungen.length], [1, ["a@x"], 0]);
  w.prefs.set(PREF, JSON.stringify(w.liste().map(e => ({ ...e, at: Date.now() - 1 }))));
  // zweite Prüfung, während die erste noch läuft
  await Promise.all([w.Remind.check(), w.Remind.check()]);
  await w.Remind.check();
  assert.deepEqual([w.auftraege, w.ids(EINGANG), w.meldungen.length], [2, ["a@x"], 1]);
});

test("Erinnern: lehnt der Server das Zurücklegen einmal ab, kommt die Mail bei der nächsten Prüfung, eine Mitteilung", async () => {
  const w = postfach();
  await w.Remind.remind([w.lege(EINGANG, "a@x")], vorbei());
  w.lehntAb = (src, dest, n) => n == 2;
  await w.Remind.check();
  assert.deepEqual([w.ids(ERINNERN), w.liste().length, w.meldungen.length], [["a@x"], 1, 0]);
  await w.Remind.check();
  assert.deepEqual([w.ids(EINGANG), w.ids(ERINNERN), w.liste().length, w.meldungen.length], [["a@x"], [], 0, 1]);
});

test("Erinnern: unlesbare gespeicherte Liste gilt als leer, die nächste Erinnerung wird wieder gemerkt", async () => {
  for (const kaputt of ["{", "{}", "null", ""]) {
    const w = postfach();
    w.prefs.set(PREF, kaputt);
    await w.Remind.check();
    await w.Remind.remind([w.lege(EINGANG, "a@x")], spaeter());
    assert.deepEqual(w.liste().map(e => [e.id, e.back, e.folder]), [["a@x", EINGANG, ERINNERN]], kaputt);
  }
});

// Zeiten im Menü zu einer festen Uhrzeit
function auswahl(...jetzt) {
  const { Remind, context } = lade();
  context.__jetzt = new Date(...jetzt).getTime();
  vm.runInContext(`{ const Echt = Date; globalThis.Date = class extends Echt {
    constructor(...a) { super(...(a.length ? a : [globalThis.__jetzt])); }
    static now() { return globalThis.__jetzt; }
  }; }`, context);
  return Array.from(Remind.choices(), ([name, d]) =>
    [name.replace("Remind Me ", ""), d.getMonth() + 1, d.getDate(), d.getHours(), d.getMinutes()]);
}

test("Erinnern: Zeiten im Menü: 1 Stunde, heute 21 Uhr, morgen 8 Uhr, nächster Montag 8 Uhr", () => {
  // Mittwoch, 6.1.2027
  assert.deepEqual(auswahl(2027, 0, 6, 10, 15), [["in 1 Hour", 1, 6, 11, 15], ["Tonight", 1, 6, 21, 0], ["Tomorrow", 1, 7, 8, 0], ["Next Week", 1, 11, 8, 0]]);
});

test("Erinnern: ab 20 Uhr kein „heute Abend“; Montag meint den nächsten Montag, Sonntag den folgenden Tag; Monats- und Jahreswechsel", () => {
  const namen = x => x.map(z => z[0]);
  assert.ok(namen(auswahl(2027, 0, 6, 19, 59)).includes("Tonight"));
  assert.ok(!namen(auswahl(2027, 0, 6, 20, 0)).includes("Tonight"));
  assert.deepEqual(auswahl(2027, 0, 4, 9, 0).at(-1), ["Next Week", 1, 11, 8, 0]);
  assert.deepEqual(auswahl(2027, 0, 10, 9, 0).at(-1), ["Next Week", 1, 11, 8, 0]);
  // Donnerstag, 31.12.2026, 23:30
  assert.deepEqual(auswahl(2026, 11, 31, 23, 30), [["in 1 Hour", 1, 1, 0, 30], ["Tomorrow", 1, 1, 8, 0], ["Next Week", 1, 4, 8, 0]]);
});

test("Erinnern: bei mehr als 500 Erinnerungen behält jede Mail in „Erinnern“ ihren Eintrag (sonst kommt sie nie zurück)", async () => {
  const w = postfach();
  await w.Remind.remind(Array.from({ length: 501 }, (_, i) => w.lege(EINGANG, `m${i}@x`)), spaeter());
  assert.equal(w.liste().length, w.ids(ERINNERN).length);
});

test("Erinnern: zwei Kopien derselben Mail aus zwei Ordnern eines Kontos kommen beide zurück", async () => {
  const w = postfach();
  await w.Remind.remind([w.lege(EINGANG, "a@x")], vorbei());
  await w.Remind.remind([w.lege(ARCHIV, "a@x")], vorbei());
  await w.Remind.check();
  await w.Remind.check();
  assert.deepEqual(w.ids(ERINNERN), []);
});

test("Erinnern: zwei gleiche Kopien aus einem Ordner, das zweite Zurücklegen scheitert: der Eintrag der zweiten bleibt", async () => {
  const w = postfach();
  await w.Remind.remind([w.lege(EINGANG, "a@x"), w.lege(EINGANG, "a@x")], vorbei());
  w.lehntAb = (src, dest, n) => n == 3;
  await w.Remind.check();
  await w.Remind.check();
  assert.deepEqual(w.ids(ERINNERN), []);
});

test("Erinnern: Mail in „Erinnern“ ohne Eintrag (von Hand hingelegt oder aufgegeben): gemerkt oder gemeldet, nicht still nichts", async () => {
  const w = postfach();
  await w.Remind.remind([w.lege(ERINNERN, "a@x")], spaeter());
  assert.ok(w.liste().length + w.meldungen.length > 0);
});

test("Erinnern: Mail in „Erinnern“ ohne Eintrag kommt zur Zeit in den Posteingang, ohne weiteren Auftrag beim Merken", async () => {
  const w = postfach();
  w.ordner[ERINNERN].server.rootFolder = { getFolderWithFlags: () => w.ordner[EINGANG] };
  w.context.Ci.nsMsgFolderFlags = { Inbox: 0x1000 };
  await w.Remind.remind([w.lege(ERINNERN, "a@x")], vorbei());
  assert.deepEqual([w.auftraege, w.ids(ERINNERN), w.meldungen.length], [0, ["a@x"], 0]);
  await w.Remind.check();
  assert.deepEqual([w.ids(EINGANG), w.ids(ERINNERN), w.liste()], [["a@x"], [], []]);
});

test("Erinnern: von Hand zurückgeholt und neu erinnert: nur die neue Zeit gilt", async () => {
  const w = postfach();
  await w.Remind.remind([w.lege(EINGANG, "a@x")], vorbei());
  w.ordner[ERINNERN].mails.length = 0;
  await w.Remind.remind([w.lege(EINGANG, "b@x"), w.lege(EINGANG, "a@x")], spaeter());
  assert.deepEqual(w.liste().map(e => e.id), ["b@x", "a@x"]);
  await w.Remind.check();
  assert.deepEqual(w.ids(ERINNERN), ["a@x", "b@x"]);
});

test("Erinnern: von Hand aus „Erinnern“ ins Archiv gelegt und von dort neu erinnert: nur die neue Zeit und das Archiv gelten", async () => {
  const w = postfach();
  await w.Remind.remind([w.lege(EINGANG, "a@x")], vorbei());
  w.ordner[ERINNERN].mails.length = 0;
  const um = spaeter();
  await w.Remind.remind([w.lege(ARCHIV, "a@x")], um);
  assert.deepEqual(w.liste().map(e => [e.id, e.back, e.at]), [["a@x", ARCHIV, um.getTime()]]);
  await w.Remind.check();
  assert.deepEqual([w.ids(ERINNERN), w.ids(EINGANG)], [["a@x"], []]);
});

test("Erinnern: kennt die Übersicht die verschobene erste Kopie noch nicht, behält sie ihren Eintrag, auch offline", async () => {
  for (const offline of [false, true]) {
    const w = postfach();
    await w.Remind.remind([w.lege(EINGANG, "a@x")], spaeter());
    w.ordner[ERINNERN].veraltet = true;
    w.offline = w.context.Services.io.offline = offline;
    // offline sofort, nicht erst nach dem Zeitlimit des Abrufs (15 s)
    let uhr;
    const haengt = new Promise(res => {
      uhr = setTimeout(res, 2000, "hängt");
    });
    assert.notEqual(await Promise.race([w.Remind.remind([w.lege(ARCHIV, "a@x")], spaeter()), haengt]), "hängt", String(offline));
    clearTimeout(uhr);
    assert.deepEqual([w.liste().map(e => e.back), w.abrufe], [[EINGANG, ARCHIV], offline ? 0 : 1], String(offline));
  }
});

test("Erinnern: läuft das Verschieben der ersten Kopie noch, behält sie ihren Eintrag", async () => {
  const w = postfach();
  const echt = w.context.MailServices.copy.copyMessages;
  let weiter;
  w.context.MailServices.copy.copyMessages = (...a) => {
    weiter = () => echt(...a);
  };
  const erste = w.Remind.remind([w.lege(EINGANG, "a@x")], spaeter());
  await new Promise(r => setTimeout(r, 5));
  w.context.MailServices.copy.copyMessages = echt;
  await w.Remind.remind([w.lege(ARCHIV, "a@x")], spaeter());
  weiter();
  await erste;
  assert.deepEqual([w.liste().map(e => e.back), w.ids(ERINNERN)], [[EINGANG, ARCHIV], ["a@x", "a@x"]]);
});

test("Erinnern: zwei Kopien in „Erinnern“, neue Zeit für eine: die andere behält ihren Eintrag", async () => {
  const w = postfach();
  await w.Remind.remind([w.lege(EINGANG, "a@x")], spaeter());
  await w.Remind.remind([w.lege(ARCHIV, "a@x")], spaeter());
  await w.Remind.remind([w.ordner[ERINNERN].mails[0]], vorbei());
  assert.deepEqual(w.liste().map(e => e.back).sort(), [ARCHIV, EINGANG].sort());
  await w.Remind.check();
  assert.deepEqual([w.liste().length, w.ids(ERINNERN)], [1, ["a@x"]]);
});

test("Erinnern: zweite Kopie mit gleicher Zeit abgelehnt: der Eintrag der ersten bleibt, die zweite wird gemeldet und bleibt liegen", async () => {
  const w = postfach(), um = spaeter();
  await w.Remind.remind([w.lege(EINGANG, "a@x")], um);
  w.lehntAb = () => true;
  await w.Remind.remind([w.lege(EINGANG, "a@x")], um);
  assert.deepEqual([w.liste().length, w.ids(ERINNERN), w.ids(EINGANG)], [1, ["a@x"], ["a@x"]]);
  assert.deepEqual(w.meldungen.map(m => m[0]), ["a@x"]);
});

test("Erinnern: passt die Liste nicht mehr in die Einstellung, bleiben alle Mails liegen, eine Mitteilung; die alten Einträge bleiben", async () => {
  const w = postfach();
  await w.Remind.remind([w.lege(EINGANG, "alt@x")], spaeter());
  // wie Thunderbird über 1 MB
  w.context.Services.prefs.setStringPref = () => {
    throw new Error("NS_ERROR_ILLEGAL_VALUE");
  };
  await w.Remind.remind([w.lege(EINGANG, "a@x"), w.lege(ARCHIV, "b@x")], spaeter());
  assert.deepEqual([w.ids(EINGANG), w.ids(ARCHIV), w.ids(ERINNERN)], [["a@x"], ["b@x"], ["alt@x"]]);
  assert.deepEqual([w.liste().map(e => e.id), w.meldungen.length], [["alt@x"], 1]);
});

// ---------- Spam: Karte der Konversation ----------
const SPAM = "100", KEIN_SPAM = "0";

function klassen(...namen) {
  const s = new Set(namen);
  return { add: c => s.add(c), remove: c => s.delete(c), contains: c => s.has(c) };
}

// Konversation aus zwei Karten, die erste ist umrandet; in der Liste ist eine andere Mail gewählt
function karten({ inSpam = false, manualMark = true, loeschen = false, ziel = "spam", darfLoeschen = true, wert = "", liestMit = true, wirft = 0, lernfehler = false } = {}) {
  const { CardEnhancer, context } = lade({ prefs: { "mailnews.ui.junk.manualMarkAsJunkMarksRead": liestMit } });
  const tat = { verschoben: [], geloescht: [], gelesen: [], gelernt: [], anListe: [], filter: [] };
  const plugin = { IS_SPAM_SCORE: 100, IS_HAM_SCORE: 0, UNCLASSIFIED: 0, GOOD: 1, JUNK: 2 };
  context.Ci.nsIJunkMailPlugin = plugin;
  context.Ci.nsISpamSettings = { MANUAL_MARK_MODE_MOVE: 0, MANUAL_MARK_MODE_DELETE: 1 };
  context.Ci.nsMsgFolderFlags = { Inbox: 0x1000, Junk: 0x40000000, Drafts: 0x400 };
  context.Cc["@mozilla.org/messenger/filter-plugin;1?name=bayesianfilter"] = {
    getService: () => ({
      setMessageClassification(uri, war, wird) {
        if (lernfehler) {
          throw new Error("Filter");
        }
        tat.gelernt.push([uri, war, wird]);
      },
    }),
  };
  const spam = { URI: "spam" }, eingang = { URI: "eingang" };
  context.ChromeUtils.importESModule = () => ({ MailUtils: { getExistingFolder: uri => (uri == "spam" ? spam : null) } });
  context.MailServices = {
    copy: {
      copyMessages(src, hdrs, dest, move) {
        if (wirft-- > 0) {
          throw new Error("Signatur");
        }
        tat.verschoben.push([...Array.from(hdrs, h => h.messageKey), dest.URI, move]);
      },
    },
    headerParser: { parseDecodedHeader: s => [{ email: s.match(/<(.*)>/)[1] }] },
  };
  const werte = new Map([["1/junkscore", wert], ["2/junkscore", wert]]);
  const folder = {
    URI: "hier", canDeleteMessages: darfLoeschen,
    isSpecialFolder: flag => inSpam && flag == context.Ci.nsMsgFolderFlags.Junk,
    getUriForMsg: h => `mail${h.messageKey}`,
    msgDatabase: { setStringProperty: (key, name, v) => werte.set(`${key}/${name}`, v) },
    deleteMessages: (hdrs, fenster, endgueltig) => tat.geloescht.push([...Array.from(hdrs, h => h.messageKey), endgueltig]),
    markMessagesRead: (hdrs, an) => tat.gelesen.push([...Array.from(hdrs, h => h.messageKey), an]),
    server: {
      canHaveFilters: true,
      spamSettings: { manualMark, manualMarkMode: loeschen ? 1 : 0, spamFolderURI: ziel },
      rootFolder: { getFolderWithFlags: flag => (flag == context.Ci.nsMsgFolderFlags.Inbox ? eingang : null) },
    },
  };
  const box = { isConnected: true, classList: klassen(), cards: [] };
  box.querySelectorAll = sel => (sel.includes("mc-selected") ? box.cards.filter(c => c.classList.contains("mc-selected")) : box.cards);
  box.querySelector = sel => box.querySelectorAll(sel)[0] || null;
  for (const n of [1, 2]) {
    const hdr = { messageKey: n, folder, mime2DecodedAuthor: `Karte ${n} <karte${n}@x>`, getStringProperty: name => werte.get(`${n}/${name}`) ?? "" };
    const card = { isConnected: true, parentNode: box, classList: klassen(...(n == 1 ? ["mc-selected"] : [])), __mcHdr: hdr, querySelector: () => null, closest: () => null };
    card.remove = () => {
      box.cards = box.cards.filter(c => c != card);
      card.isConnected = false;
    };
    box.cards.push(card);
  }
  const win = { document: { getElementById: () => null }, addEventListener() {}, top: { MsgFilters: (absender, f) => tat.filter.push([absender, f.URI]) } };
  const conv = { box, archiving: new Set(), refreshToolbar() {} };
  const enhancer = { __proto__: CardEnhancer.prototype, addWinRestorer() {}, updateStarButton() {} };
  const cc = { doCommand: c => tat.anListe.push(c), isCommandEnabled: () => true };
  const { hookController } = enhancer.hookCardCommands(win, conv, { owner: win, listHdrs: () => [{ messageKey: 9, folder }] });
  assert.equal(hookController(cc, () => null), true);
  return { tat, cc, conv, wert: (n, name = "junkscore") => werte.get(`${n}/${name}`), uebrig: () => box.cards.map(c => c.__mcHdr.messageKey) };
}

test("Spam: nur die umrandete Karte wird eingestuft, gelernt, gelesen und in den Spam-Ordner verschoben, nie die Liste", () => {
  const k = karten();
  k.cc.doCommand("cmd_markAsJunk");
  assert.deepEqual(k.tat, { verschoben: [[1, "spam", true]], geloescht: [], gelesen: [[1, true]], gelernt: [["mail1", 0, 2]], anListe: [], filter: [] });
  assert.deepEqual([k.wert(1), k.wert(1, "junkscoreorigin"), k.wert(2)], [SPAM, "user", ""]);
  assert.deepEqual(k.uebrig(), [2]);
  // danach trifft ein zweites „Spam“ weder die Nachbarkarte noch die Liste
  k.cc.doCommand("cmd_markAsJunk");
  assert.deepEqual([k.tat.verschoben.length, k.tat.anListe.length, k.uebrig()], [1, 0, [2]]);
});

test("Spam: Verschieben im Konto aus, kein oder unbekannter Spam-Ordner, Ordner ohne Löschrecht: eingestuft, die Mail bleibt", () => {
  for (const fall of [{ manualMark: false }, { ziel: "" }, { ziel: "weg" }, { ziel: "weg", inSpam: true }, { darfLoeschen: false }, { darfLoeschen: false, loeschen: true }, { manualMark: false, loeschen: true }]) {
    const k = karten(fall), name = JSON.stringify(fall);
    k.cc.doCommand("cmd_markAsJunk");
    assert.deepEqual([k.tat.verschoben, k.tat.geloescht], [[], []], name);
    assert.deepEqual([k.wert(1), k.uebrig(), !!k.conv.gesperrt], [SPAM, [1, 2], false], name);
  }
});

test("Spam: „löschen“ im Konto legt genau diese Mail in den Papierkorb (nicht endgültig), im Spam-Ordner selbst nicht", () => {
  const k = karten({ loeschen: true });
  k.cc.doCommand("cmd_markAsJunk");
  assert.deepEqual([k.tat.geloescht, k.tat.verschoben, k.uebrig()], [[[1, false]], [], [2]]);
  const im = karten({ loeschen: true, inSpam: true });
  im.cc.doCommand("cmd_markAsJunk");
  assert.deepEqual([im.tat.geloescht, im.tat.verschoben, im.uebrig()], [[], [], [1, 2]]);
});

test("Kein Spam: aus dem Spam-Ordner zurück in den Posteingang, sonst bleibt die Mail; gelesen wird nichts", () => {
  const k = karten({ inSpam: true, wert: SPAM });
  k.cc.doCommand("cmd_markAsNotJunk");
  assert.deepEqual([k.tat.verschoben, k.tat.gelesen, k.tat.gelernt], [[[1, "eingang", true]], [], [["mail1", 2, 1]]]);
  assert.deepEqual([k.wert(1), k.wert(2), k.uebrig()], [KEIN_SPAM, SPAM, [2]]);
  const draussen = karten({ wert: SPAM, loeschen: true });
  draussen.cc.doCommand("cmd_markAsNotJunk");
  assert.deepEqual([draussen.tat.verschoben, draussen.tat.geloescht, draussen.wert(1), draussen.uebrig()], [[], [], KEIN_SPAM, [1, 2]]);
});

test("Spam: schon eingestufte Mail wird nicht noch einmal verschoben; „kein Spam“ nur bei Spam", () => {
  const k = karten({ wert: SPAM });
  assert.deepEqual([k.cc.isCommandEnabled("cmd_markAsJunk"), k.cc.isCommandEnabled("cmd_markAsNotJunk")], [false, true]);
  k.cc.doCommand("cmd_markAsJunk");
  const normal = karten({ wert: KEIN_SPAM, inSpam: true });
  assert.deepEqual([normal.cc.isCommandEnabled("cmd_markAsJunk"), normal.cc.isCommandEnabled("cmd_markAsNotJunk")], [true, false]);
  normal.cc.doCommand("cmd_markAsNotJunk");
  for (const x of [k, normal]) {
    assert.deepEqual([x.tat.verschoben, x.tat.gelernt, x.tat.anListe, x.uebrig()], [[], [], [], [1, 2]]);
  }
});

test("Spam: ältere Aufrufform des Kopierdiensts verschiebt einmal; scheitert beides, bleibt die Karte stehen", () => {
  const alt = karten({ wirft: 1 });
  alt.cc.doCommand("cmd_markAsJunk");
  assert.deepEqual([alt.tat.verschoben, alt.uebrig()], [[[1, "spam", true]], [2]]);
  const beide = karten({ wirft: 2 });
  beide.cc.doCommand("cmd_markAsJunk");
  assert.deepEqual([beide.tat.verschoben, beide.uebrig(), !!beide.conv.gesperrt], [[], [1, 2], false]);
});

test("Spam: Fehler beim Lernen hält das Verschieben nicht auf; „gelesen“ nur, wenn in Thunderbird so eingestellt", () => {
  const k = karten({ lernfehler: true, liestMit: false });
  k.cc.doCommand("cmd_markAsJunk");
  assert.deepEqual([k.tat.verschoben, k.tat.gelesen, k.uebrig()], [[[1, "spam", true]], [], [2]]);
});

// einen eigenen Befehl „Absender blockieren“ hat halo.spaces nicht; am nächsten kommt „Filter aus Nachricht erstellen“
test("Filter aus Nachricht: Vorgabe ist der Absender der umrandeten Karte, nicht der Liste; die Mail bleibt", () => {
  const k = karten();
  k.cc.doCommand("cmd_createFilterFromMenu");
  assert.deepEqual([k.tat.filter, k.tat.anListe, k.tat.verschoben, k.uebrig()], [[["karte1@x", "hier"]], [], [], [1, 2]]);
});
