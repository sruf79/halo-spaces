// Später senden (SendLater, extension/api/mail.js): die interne Kopfzeile geht nicht an die Empfänger
import { test } from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { lade } from "./lader.mjs";

// Uhr des Prüflings um ms vorstellen (Date.now im Kontext von mail.js)
const uhrVor = (context, ms) => {
  const D = vm.runInContext("Date", context);
  const echt = D.now.bind(D);
  D.now = () => echt() + ms;
};

test("Später senden: X-Halo-Send-At und Thunderbirds Ablagezeilen fallen aus dem Kopfteil, der Rumpf bleibt unverändert", () => {
  const { SendLater } = lade();
  const roh = "From - Tue Nov 17 2026\r\nX-Mozilla-Status: 0001\r\nX-Mozilla-Status2: 00000000\r\nSubject: Hallo\r\n"
    + "X-Halo-Send-At: 1795000000000\r\n\r\nText\r\nX-Halo-Send-At: bleibt im Rumpf\r\n";
  assert.equal(SendLater.stripHeader(roh), "Subject: Hallo\r\n\r\nText\r\nX-Halo-Send-At: bleibt im Rumpf\r\n");
});

test("Später senden: gefaltete Kopfzeile fällt samt Folgezeile weg, Groß- und Kleinschreibung egal, nur \\n als Zeilenende", () => {
  const { SendLater } = lade();
  assert.equal(SendLater.stripHeader("To: a@x\nx-halo-send-at:\n 1795000000000\nSubject: b\n\nRumpf"), "To: a@x\nSubject: b\n\nRumpf");
});

// Entwurf mit Kopfzeile X-Halo-Send-At (at: Sendezeit) als Attrappe
function entwurf(messageId, at, author = "Halo Test <halo@example.invalid>") {
  const props = { "x-halo-send-at": String(at) };
  return { flags: 0, messageId, author, mime2DecodedSubject: `Betreff ${messageId}`, getStringProperty: k => props[k] ?? "", setStringProperty: (k, v) => { props[k] = v; } };
}

// Nachbau von Entwurfsordnern für SendLater.check(): Postausgang, Löschen und Hinweis als Attrappe; nachweis:
// Stand des Nachweises vorab (Message-IDs, die dieses Thunderbird geplant hat, und noch zu erfassende Ordner)
function pruefling(loeschen, hdrs = [entwurf("a@example.invalid", Date.now() - 1000)], nachweis = { ids: ["a@example.invalid"], told: [], altPending: [] }) {
  const { SendLater, context } = lade({ prefs: nachweis ? { "extensions.mailcards.sendLaterProof": JSON.stringify(nachweis) } : {} });
  context.Services.io.offline = false;
  context.Ci.nsMsgMessageFlags.Expunged = 0x8;
  context.Ci.nsMsgMessageFlags.IMAPDeleted = 0x200000;
  const inhalt = [...hdrs];
  const folder = { URI: "imap://halo@example.invalid/Drafts", server: { type: "imap" }, msgDatabase: { enumerateMessages: () => [...inhalt] },
    deleteMessages: msgs => loeschen(msgs, inhalt) };
  const eingestellt = [], hinweise = [];
  SendLater.draftFolders = async () => [folder];
  SendLater.outbox = () => ({});
  SendLater.refresh = async () => true;
  SendLater.jobs = new Map();
  SendLater.ownAddresses = () => new Set(["halo@example.invalid"]);
  SendLater.tellNotSent = h => hinweise.push(h.messageId);
  SendLater.queueWithoutHeader = async h => {
    eingestellt.push(h);
    return true;
  };
  return { SendLater, eingestellt, hinweise, inhalt, context };
}

test("Später senden: IMAP „nur als gelöscht markieren“ – ein gesendeter Entwurf mit Merkmal IMAPDeleted geht in der nächsten Runde nicht erneut hinaus", async () => {
  // Thunderbird löscht dort nicht, sondern setzt nur das Merkmal IMAPDeleted; der Kopf bleibt in der Datenbank
  const { SendLater, eingestellt } = pruefling(msgs => msgs.forEach(h => { h.flags |= 0x200000; }));
  await SendLater.check();
  await SendLater.check();
  assert.equal(eingestellt.length, 1);
});

test("Später senden: scheitert das Löschen des Entwurfs (Ordner beschäftigt), geht die Mail in der nächsten Runde nicht ein zweites Mal hinaus", async () => {
  const { SendLater, eingestellt } = pruefling(() => {
    throw new Error("NS_MSG_FOLDER_BUSY");
  });
  await SendLater.check();
  await SendLater.check();
  assert.equal(eingestellt.length, 1);
});

test("Später senden: ein fälliger Entwurf, der gerade im Verfassen-Fenster offen ist, geht erst nach dem Schließen hinaus", async () => {
  const { SendLater, eingestellt } = pruefling(() => {});
  const [folder] = await SendLater.draftFolders();
  folder.getUriForMsg = () => "mailbox-message://halo@example.invalid/Drafts#1";
  SendLater.openDrafts = () => new Set(["mailbox-message://halo@example.invalid/Drafts#1"]);
  await SendLater.check();
  assert.equal(eingestellt.length, 0);
  SendLater.openDrafts = () => new Set(["mailbox-message://halo@example.invalid/Drafts#2"]);
  await SendLater.check();
  assert.equal(eingestellt.length, 1);
});

test("Später senden: geplante Sendezeit nur mit gültiger Kopfzeile, nicht bei gelöschten Entwürfen", () => {
  const { SendLater, context } = lade();
  context.Ci.nsMsgMessageFlags.Expunged = 0x8;
  context.Ci.nsMsgMessageFlags.IMAPDeleted = 0x200000;
  const at = (wert, flags = 0) => SendLater.scheduledAt({ flags, getStringProperty: k => (k == "x-halo-send-at" ? wert : "") });
  assert.equal(at("1795000000000"), 1795000000000);
  assert.deepEqual([at(""), at("abc"), at("-5"), at("1795000000000", 0x8), at("1795000000000", 0x200000)], [0, 0, 0, 0, 0]);
});

// Nachbau von Verfassen-Fenster, Postausgang, Entwurfsordner und Profil für den ganzen Ablauf. Die Fenster-Attrappe
// verhält sich wie Thunderbird: Fehler verschluckt sie und kehrt normal zurück, nach gelungenem „Später senden“ schließt
// sie das Fenster selbst (abzuhalten über DOMWindowClose). panne: "senden", "entwurf", "datei" oder "abbruch"
const FERTIG = "Message-ID: <fertig@x>\r\nDate: Tue, 22 Dec 2026 10:00:00 +0100\r\nTo: anna@example.invalid\r\nContent-Type: text/plain\r\n\r\nHallo\r\n";
function werkstatt({ panne = "", fertig = FERTIG, typ = "imap" } = {}) {
  const { SendLater, context } = lade();
  context.Services.io.offline = false;
  Object.assign(context.Ci.nsMsgMessageFlags, { Expunged: 0x8, Queued: 0x800, IMAPDeleted: 0x200000 });
  context.Ci.nsMsgFolderFlags.Drafts = 0x400;
  const lage = { panne }; // im Test umzustellen
  Object.assign(context, { setTimeout, clearTimeout });
  context.Ci.nsIMsgCompDeliverMode = { Now: 0, Later: 1, SaveAsDraft: 4, AutoSaveAsDraft: 9 };
  context.Ci.nsIMsgCompType = { New: 0, Draft: 9 };
  let kennung = 0;
  context.Services.uuid.generateUUID = () => ({ toString: () => `{plan-${++kennung}}` });
  const ablauf = [], dateien = new Map(), gesendet = [], hinweise = [];
  context.PathUtils = { profileDir: "/p", join: (...t) => t.join("/"), parent: f => f.slice(0, f.lastIndexOf("/")) };
  context.IOUtils = {
    exists: async f => [...dateien.keys()].some(k => k == f || k.startsWith(f + "/")),
    getChildren: async d => [...dateien.keys()].filter(k => k.startsWith(d + "/")),
    makeDirectory: async () => {},
    write: async (f, b) => {
      if (lage.panne == "datei") {
        throw new Error("NS_ERROR_FILE_NO_DEVICE_SPACE");
      }
      ablauf.push("datei");
      dateien.set(f, b);
    },
    read: async f => dateien.get(f),
    writeJSON: async (f, o) => dateien.set(f, JSON.stringify(o)),
    readJSON: async f => JSON.parse(dateien.get(f)),
    remove: async f => dateien.delete(f),
  };
  let schluessel = 0; // messageKey wie in Thunderbird: je Mail eindeutig
  const ordner = (URI, server) => {
    const mails = [];
    const f = {
      URI, server: { type: server }, mails, getFlag: () => URI == "postausgang",
      msgDatabase: { enumerateMessages: () => [...mails], getMsgHdrForMessageID: id => mails.find(m => m.messageId == id) || null,
        containsKey: k => mails.some(m => m.messageKey == k) },
      getUriForMsg: h => `${URI}#${h.messageId}`,
      deleteMessages: (msgs, _w, endgueltig) => {
        ablauf.push(`loeschen ${URI} ${endgueltig}`);
        for (const m of msgs) {
          mails.splice(mails.indexOf(m), 1);
        }
      },
      lege: (messageId, raw, props = {}) => {
        const h = { messageId, messageKey: ++schluessel, raw, flags: 0, folder: f, getStringProperty: k => props[k] ?? "", setStringProperty: (k, v) => { props[k] = v; } };
        mails.push(h);
        return h;
      },
    };
    return f;
  };
  const entwuerfe = ordner("entwuerfe", typ), postausgang = ordner("postausgang", "none"), lokal = ordner("lokal", "none");
  SendLater.localFolder = flag => (flag == 0x400 ? lokal : null);
  SendLater.draftFolders = async () => [entwuerfe];
  SendLater.outbox = SendLater.laterFolder = () => postausgang;
  SendLater.refresh = async () => true;
  SendLater.readRaw = async h => h.raw;
  SendLater.notify = text => hinweise.push(text);
  const echtQueueRaw = SendLater.queueRaw;
  SendLater.echtQueueRaw = echtQueueRaw;
  SendLater.queueRaw = async (raw, ziel) => {
    if (ziel == lokal) {
      lokal.lege("lokal@x", raw);
    } else {
      gesendet.push(raw);
    }
    return true;
  };
  context.MailServices.folderLookup = { getFolderForURL: uri => (uri == "entwuerfe" ? entwuerfe : null) };
  const horcher = new Map(), kopf = new Map(), bauten = new Set(), sperren = [], sperrenBeiSchritt = [];
  const fields = {
    draftId: "", messageId: "", forcePlainText: false, useMultipartAlternative: false,
    setHeader: (k, v) => kopf.set(k.toLowerCase(), v), deleteHeader: k => kopf.delete(k.toLowerCase()),
  };
  const win = {
    closed: false, gMsgCompose: { compFields: fields, savedFolderURI: "entwuerfe" }, gSendLocked: false, gWindowLocked: false, gNumUploadingAttachments: 0,
    setTimeout, clearTimeout, gContentChanged: true,
    addEventListener: (t, f) => horcher.set(t, f), removeEventListener: t => horcher.delete(t),
    pillifyRecipients: async () => ablauf.push("empfaenger"), updateSendLock() {},
    close() {
      let gehalten = false;
      horcher.get("DOMWindowClose")?.({ target: win, preventDefault: () => { gehalten = true; } });
      ablauf.push(gehalten ? "schliessen gehalten" : "zu");
      win.closed = !gehalten;
    },
    // Sperre des Fensters wie Thunderbird: ToggleWindowLock setzt sie, nach jedem Schritt hebt Thunderbird sie selbst auf
    ToggleWindowLock(an) {
      win.gWindowLocked = an;
      sperren.push(an);
    },
    async GenericSendMessage(modus) {
      sperrenBeiSchritt.push(win.gWindowLocked);
      if (lage.zwischen) {
        lage.zwischen(modus);
      }
      try {
        return await win.schritt(modus);
      } finally {
        win.gWindowLocked = false;
      }
    },
    async schritt(modus) {
      if (modus == 4 && lage.panne == "weg") {
        win.closed = true; // Fenster zwangsweise zu, Thunderbird wirft
        throw new Error("window is gone");
      }
      if (modus == 1) {
        ablauf.push("senden");
        if (lage.panne == "abbruch") {
          horcher.get("compose-prepare-message-completed")?.({ detail: { exception: new Error("Send aborted by the user") } });
          return;
        }
        if (lage.panne == "senden") {
          return;
        }
        // wie Thunderbird: Message-ID des Fensters geleert, beim Bau neu erzeugt und ins Fenster zurückgeschrieben
        // (erster Bau „fertig@x“, jeder weitere eine neue)
        const id = fields.messageId == "<fertig@x>" || bauten.has("fertig@x") ? `fertig${bauten.size + 1}@x` : "fertig@x";
        bauten.add(id);
        fields.messageId = `<${id}>`;
        fields.forcePlainText = true;
        if (lage.nachBau) {
          lage.nachBau(id);
        }
        postausgang.lege(id, "X-Mozilla-Status: 0800\r\n" + fertig.replace("<fertig@x>", `<${id}>`), { origURIs: "mail#1", queuedDisposition: "replied" }).flags = 0x800;
        win.gContentChanged = false;
        win.close();
        return;
      }
      ablauf.push(`entwurf nur Text: ${fields.forcePlainText}`);
      if (lage.panne == "absturz") {
        await new Promise(() => {}); // Thunderbird endet, während der Entwurf gespeichert wird
      }
      fields.messageId = "<entwurf@x>";
      if (lage.panne != "entwurf") {
        // wie Thunderbird: der neue Entwurf ersetzt den bisherigen
        entwuerfe.mails.length = 0;
        fields.messageId = `<entwurf${kennung}@x>`;
        const h = entwuerfe.lege(`entwurf${kennung}@x`, "Entwurf", { "x-halo-scheduled": kopf.get("x-halo-scheduled") });
        fields.draftId = entwuerfe.getUriForMsg(h);
      }
    },
  };
  const konto = { serverURI: "entwuerfe" };
  context.MailServices.accounts.allServers = [konto];
  const kontoWeg = () => { // Konto samt Ordnern entfernt
    context.MailServices.accounts.allServers = [];
    context.MailServices.folderLookup.getFolderForURL = () => null;
    SendLater.draftFolders = async () => [];
  };
  // Thunderbird neu gestartet: Fenster weg, Stand nur noch aus dem Profil
  const neustart = () => {
    win.closed = true;
    context.Services.wm.getEnumerator = () => [];
    Object.assign(SendLater, { jobs: null, busy: false, copiesCleared: false });
  };
  return { SendLater, context, win, kopf, horcher, sperren, sperrenBeiSchritt, ablauf, dateien, gesendet, hinweise, entwuerfe, postausgang, lokal, lage, neustart, kontoWeg };
}
const STUNDE = 60 * 60 * 1000;
const pause = () => new Promise(r => setTimeout(r, 20));
const byteText = b => String.fromCharCode(...b);

test("Später senden: Planen nimmt die fertige Mail von Thunderbirds Sendeweg, legt sie als Datei ab, speichert den Entwurf und schließt erst dann", async () => {
  const w = werkstatt();
  const at = Date.now() + 3600000;
  assert.equal(await w.SendLater.schedule(w.win, new Date(at)), true);
  assert.deepEqual(w.ablauf, ["empfaenger", "senden", "schliessen gehalten", "datei", "loeschen postausgang true", "entwurf nur Text: false", "zu"]);
  assert.equal(byteText(w.dateien.get("/p/halo-spaces/send-later/plan-1.eml")), FERTIG);
  const job = JSON.parse(w.dateien.get("/p/halo-spaces/send-later/plan-1.json"));
  assert.deepEqual([job.at, job.messageId, job.folder, job.origURIs, job.disposition], [at, "entwurf1@x", "entwuerfe", "mail#1", "replied"]);
  assert.equal(w.kopf.has("x-halo-send-at"), false); // eine frühere Fassung auf einem zweiten Rechner sendete sonst den Entwurf
  assert.equal(w.SendLater.scheduledAt(w.entwuerfe.mails[0]), at);
  assert.deepEqual([w.hinweise, w.gesendet], [[], []]);
});

for (const [panne, hinweis] of [["senden", 1], ["datei", 1], ["entwurf", 1], ["abbruch", 0]]) {
  test(`Später senden: scheitert das Planen (${panne}), bleibt das Fenster mit allem offen und nichts bleibt übrig`, async () => {
    const w = werkstatt({ panne });
    w.win.gMsgCompose.compFields.draftId = "alt#1";
    assert.equal(await w.SendLater.schedule(w.win, new Date(Date.now() - 1000)), false);
    assert.equal(w.win.closed, false);
    assert.equal(w.win.gContentChanged, true);
    assert.equal(w.win.gMsgCompose.compFields.draftId, "alt#1");
    assert.equal(w.kopf.has("x-halo-scheduled"), false);
    assert.deepEqual([w.postausgang.mails.length, w.dateien.size, w.hinweise.length], [0, 0, hinweis]);
    await w.SendLater.check();
    assert.deepEqual(w.gesendet, []);
  });
}

test("Später senden: endet Thunderbird, während der Entwurf gespeichert wird, liegt nichts mehr im Postausgang; die Mail liegt danach mit Hinweis in den Entwürfen", async () => {
  const w = werkstatt({ panne: "absturz" });
  w.SendLater.schedule(w.win, new Date(Date.now() + 1000));
  for (let i = 0; i < 100 && !w.ablauf.includes("entwurf nur Text: false"); i++) {
    await new Promise(r => setTimeout(r, 1));
  }
  assert.equal(w.postausgang.mails.length, 0);
  w.neustart();
  await w.SendLater.check(true);
  await w.SendLater.check(true);
  assert.deepEqual([w.lokal.mails.map(m => m.raw), w.hinweise.length, w.dateien.size, w.gesendet], [[FERTIG], 1, 0, []]);
});

test("Später senden: ist der Postausgang gerade beschäftigt, wird das Löschen der Kopie wiederholt; bleibt sie liegen, ist nichts geplant, der Auftrag bleibt als Merker", async () => {
  const w = werkstatt();
  const loesche = w.postausgang.deleteMessages;
  let versuche = 0;
  w.postausgang.deleteMessages = (...a) => {
    if (!versuche++) {
      throw new Error("NS_MSG_FOLDER_BUSY");
    }
    loesche(...a);
  };
  assert.equal(await w.SendLater.schedule(w.win, new Date(Date.now() + 60000)), true);
  assert.deepEqual([versuche, w.postausgang.mails.length], [2, 0]);
  const b = await gescheitert();
  assert.deepEqual([b.win.closed, b.entwuerfe.mails.length, b.postausgang.mails.length, b.hinweise], [false, 0, 1, [HINWEIS_KOPIE]]);
  // Merker: geht nie hinaus (stale), merkt sich die Kopie (copy), Datei zum Vergleich bleibt
  assert.deepEqual([...b.SendLater.jobs.values()].map(j => [j.stale, j.copy, j.messageId]), [[true, "fertig@x", ""]]);
  assert.deepEqual([...b.dateien.keys()].sort(), ["/p/halo-spaces/send-later/plan-1.eml", "/p/halo-spaces/send-later/plan-1.json"]);
  await b.SendLater.check(true);
  assert.deepEqual([b.gesendet, b.lokal.mails.length, b.postausgang.mails.length, b.SendLater.jobs.size], [[], 0, 1, 1]);
});

// Kopie im Postausgang nicht zu löschen (lage.fest: wie Thunderbird kein Fehler, aber nichts gelöscht); Planen scheitert
const HINWEIS_KOPIE = "This message could not be scheduled and is still open. A copy remains in the Outbox and will be removed automatically. Until then, do not send anything from the Outbox.";
const HINWEIS_OHNE_MERKER = "This message could not be scheduled and is still open. A copy remains in the Outbox. Please delete it there before sending anything from the Outbox.";
async function gescheitert(w = werkstatt()) {
  w.context.setTimeout = f => setTimeout(f, 0);
  const loesche = w.postausgang.deleteMessages;
  w.geloescht = []; // Message-ID und Text jeder tatsächlich gelöschten Mail
  w.postausgang.deleteMessages = (msgs, ...rest) => {
    if (w.lage.vorLoeschen) {
      w.lage.vorLoeschen(msgs);
    }
    if (!w.lage.fest) {
      w.geloescht.push(...msgs.map(m => m.raw));
      loesche(msgs, ...rest);
    }
  };
  w.lage.fest = true;
  assert.equal(await w.SendLater.schedule(w.win, new Date(Date.now() + 60000)), false);
  return w;
}
const legeKopie = (w, id, raw, flags = 0x800) => {
  w.postausgang.lege(id, "X-Mozilla-Status: 0800\r\n" + raw, {}).flags = flags;
};

test("Später senden: Merker einer liegengebliebenen Kopie – lässt sich die Kopie wieder löschen, räumt die nächste Runde Kopie und Merker weg, nichts geht hinaus", async () => {
  const w = await gescheitert();
  w.lage.fest = false;
  await w.SendLater.check();
  assert.deepEqual([w.postausgang.mails.length, w.SendLater.jobs.size, w.dateien.size, w.gesendet, w.hinweise.length], [0, 0, 0, [], 1]);
});

test("Später senden: Merker einer liegengebliebenen Kopie – nach dem Neustart räumt die erste Runde Kopie und Merker weg, ohne Entwurf und ohne Hinweis", async () => {
  const w = await gescheitert();
  w.lage.fest = false;
  w.neustart();
  await w.SendLater.check(true);
  assert.deepEqual([w.postausgang.mails.length, w.dateien.size, w.lokal.mails.length, w.gesendet, w.hinweise.length], [0, 0, 0, [], 1]);
});

test("Später senden: Merker räumt nur seine eigene Kopie; fremde Mails und eine mit gleicher Message-ID, aber anderem Text bleiben", async () => {
  const anders = FERTIG.replace("Hallo", "Anders");
  const fremd = FERTIG.replace("fertig@x", "fremd@x");
  const w = await gescheitert();
  legeKopie(w, "fremd@x", fremd);
  legeKopie(w, "fertig@x", anders);
  w.lage.fest = false;
  await w.SendLater.check();
  assert.deepEqual(w.postausgang.mails.map(m => m.raw.slice(24)), [fremd, anders]);
  assert.deepEqual([w.geloescht.length, w.SendLater.jobs.size, w.dateien.size], [1, 0, 0]);
  // Kopie schon weg (vom Nutzer gelöscht): nur der Merker fällt, sonst wird nichts gelöscht
  const v = await gescheitert();
  v.postausgang.mails.length = 0;
  legeKopie(v, "fremd@x", fremd);
  legeKopie(v, "fertig@x", anders);
  v.lage.fest = false;
  await v.SendLater.check();
  assert.deepEqual([v.postausgang.mails.length, v.geloescht, v.SendLater.jobs.size, v.dateien.size], [2, [], 0, 0]);
});

test("Später senden: liegt der Merker und ist die Kopie nicht zu löschen, wird im selben Fenster nicht neu geplant; ist sie weg, klappt es", async () => {
  const w = await gescheitert();
  assert.equal(await w.SendLater.schedule(w.win, new Date(Date.now() + 60000)), false);
  assert.deepEqual([w.postausgang.mails.length, w.SendLater.jobs.size, w.ablauf.filter(a => a == "senden").length, w.hinweise.at(-1), w.win.closed],
    [1, 1, 1, HINWEIS_KOPIE, false]);
  w.lage.fest = false;
  assert.equal(await w.SendLater.schedule(w.win, new Date(Date.now() + 60000)), true);
  const jobs = [...w.SendLater.jobs.values()];
  assert.deepEqual([w.postausgang.mails.length, jobs.length, !!jobs[0].stale, !!jobs[0].copy, w.win.closed], [0, 1, false, false, true]);
});

test("Später senden: ein Merker, dessen Sendezeit über 7 Tage zurückliegt, bleibt, solange die Kopie liegt", async () => {
  const w = await gescheitert();
  w.SendLater.jobs.get("plan-1").at = Date.now() - 8 * 24 * 60 * 60 * 1000;
  await w.SendLater.check(true);
  assert.deepEqual([w.SendLater.jobs.size, w.dateien.size, w.postausgang.mails.length, w.gesendet], [1, 2, 1, []]);
});

test("Später senden: legt der Nutzer, während der Merker seine Kopie löscht, dieselbe Mail selbst in den Postausgang, bleibt seine Mail", async () => {
  const w = await gescheitert();
  const eigene = FERTIG.replace(/^Date: .*$/m, "Date: Tue, 22 Dec 2026 10:05:00 +0100");
  let erster = true;
  w.lage.fest = false;
  w.lage.vorLoeschen = () => {
    if (erster) { // erster Versuch: Ordner beschäftigt, inzwischen kommt die Mail des Nutzers dazu
      erster = false;
      legeKopie(w, "fertig@x", eigene);
      throw new Error("NS_MSG_FOLDER_BUSY");
    }
  };
  await w.SendLater.check();
  assert.deepEqual([w.postausgang.mails.map(m => m.raw.slice(24)), w.SendLater.jobs.size, w.dateien.size], [[eigene], 0, 0]);
});

test("Später senden: liegt im Postausgang eine Kopie ohne Merker, wird trotzdem geplant (die neue Fassung), ohne Hinweis auf automatisches Entfernen", async () => {
  const w = werkstatt();
  const alt = FERTIG.replace("Hallo", "Alt");
  legeKopie(w, "fertig@x", alt);
  w.win.gMsgCompose.compFields.messageId = "<fertig@x>";
  assert.equal(await w.SendLater.schedule(w.win, new Date(Date.now() + 60000)), true);
  assert.equal(w.hinweise.includes(HINWEIS_KOPIE), false);
  // Thunderbird baut mit neuer Message-ID: nur diese Kopie ist die eigene
  assert.equal(byteText(w.dateien.get("/p/halo-spaces/send-later/plan-1.eml")), FERTIG.replace("fertig@x", "fertig1@x"));
  assert.deepEqual(w.postausgang.mails.map(m => m.raw.slice(24)), [alt]); // die vorhandene Mail wird nicht angefasst
});

test("Später senden: entsteht ein Merker, während clearCopies gerade läuft, räumt die nächste Runde trotzdem", async () => {
  const w = werkstatt();
  w.context.setTimeout = f => setTimeout(f, 0);
  const echt = w.SendLater.loadJobs;
  let frei, erster = true;
  const tor = new Promise(r => { frei = r; });
  w.SendLater.loadJobs = async function () {
    const jobs = await echt.call(this);
    if (erster) { // Auftragsliste gelesen, dann wartet der Durchgang
      erster = false;
      const stand = new Map(jobs);
      await tor;
      return stand;
    }
    return jobs;
  };
  const lauf = w.SendLater.clearCopies();
  await new Promise(r => setTimeout(r, 5));
  await gescheitert(w);
  frei();
  await lauf;
  assert.equal(w.SendLater.copiesCleared, false);
  w.lage.fest = false;
  await w.SendLater.check();
  assert.deepEqual([w.postausgang.mails.length, w.SendLater.jobs.size, w.dateien.size], [0, 0, 0]);
});

test("Später senden: nach einem Absturz liegengebliebene Kopie wird beim Start entfernt, eigene Mails des Nutzers im Postausgang bleiben", async () => {
  const w = await geplant({}, -60000);
  const lege = (id, raw, flags) => { w.postausgang.lege(id, "X-Mozilla-Status: 0800\r\n" + raw, {}).flags = flags; };
  lege("fertig@x", FERTIG, 0x800);
  lege("eigene@x", FERTIG.replace("fertig@x", "eigene@x"), 0x800);
  w.neustart();
  await w.SendLater.check();
  assert.deepEqual([w.postausgang.mails.map(m => m.messageId), w.SendLater.jobs.size, w.gesendet.length], [["eigene@x"], 1, 0]);
  // gleiche Message-ID, aber anderer Text oder nicht zurückgehalten: nicht unsere Kopie
  for (const [raw, flags] of [[FERTIG.replace("Hallo", "Anders"), 0x800], [FERTIG, 0]]) {
    w.postausgang.mails.length = 0;
    lege("fertig@x", raw, flags);
    w.neustart();
    await w.SendLater.check();
    assert.equal(w.postausgang.mails.length, 1);
  }
});

test("Später senden: ohne Empfänger, bei gesperrtem Fenster oder laufendem Hochladen wird nicht geplant", async () => {
  for (const sperre of [{ gSendLocked: true }, { gWindowLocked: true }, { gNumUploadingAttachments: 1 }]) {
    const w = werkstatt();
    Object.assign(w.win, sperre);
    assert.equal(await w.SendLater.schedule(w.win, new Date(Date.now() + 1000)), false);
    assert.deepEqual([w.ablauf, w.win.closed, w.hinweise.length], [["empfaenger"], false, 1]);
  }
});

const geplant = async (opt, vorher = 1000) => {
  const w = werkstatt(opt);
  const at = Date.now() + 60000;
  await w.SendLater.schedule(w.win, new Date(at));
  while (w.SendLater.busy) {
    await new Promise(r => setTimeout(r, 1));
  }
  // Sendezeit erreicht
  const job = w.SendLater.jobs.get("plan-1");
  job.at = Date.now() - vorher;
  w.entwuerfe.mails[0].setStringProperty("x-halo-scheduled", `${job.at} plan-1`);
  return { ...w, job };
};

test("Später senden: zur Sendezeit geht die abgelegte Mail hinaus, danach sind Entwurf und Datei weg", async () => {
  const w = await geplant();
  await w.SendLater.check();
  await w.SendLater.check();
  assert.equal(w.gesendet.length, 1);
  assert.equal(w.gesendet[0].replace(/^Date: .*$/m, "Date:"), FERTIG.replace(/^Date: .*$/m, "Date:"));
  assert.equal(Date.parse(/^Date: (.*)$/m.exec(w.gesendet[0])[1]), Math.floor(w.job.at / 1000) * 1000);
  assert.deepEqual([w.entwuerfe.mails.length, w.dateien.size], [0, 0]);
});

test("Später senden: verschlüsselte und signierte Mails gehen Byte für Byte hinaus", async () => {
  for (const typ of ["multipart/encrypted; protocol=x", "multipart/signed; micalg=x", "\r\n application/pkcs7-mime; name=x"]) {
    const fertig = FERTIG.replace("text/plain", typ).replace("Hallo", "H\xe4\xff");
    const w = await geplant({ fertig });
    await w.SendLater.check();
    assert.deepEqual(w.gesendet, [fertig]);
  }
  const inline = FERTIG.replace("Hallo", "-----BEGIN PGP SIGNED MESSAGE-----");
  const w = await geplant({ fertig: inline });
  await w.SendLater.check();
  assert.deepEqual(w.gesendet, [inline]);
});

test("Später senden: Entwurf gelöscht heißt abgesagt; ohne frischen Stand vom Server wird gewartet", async () => {
  const w = await geplant();
  w.SendLater.refresh = async () => false;
  await w.SendLater.check();
  assert.equal(w.gesendet.length, 0);
  w.SendLater.refresh = async () => { // am Handy gelöscht
    w.entwuerfe.mails.length = 0;
    return true;
  };
  await w.SendLater.check();
  await w.SendLater.check(true);
  assert.deepEqual([w.gesendet.length, w.dateien.size], [0, 2]);
  w.job.at -= 8 * 24 * 60 * 60 * 1000;
  await w.SendLater.check(true);
  assert.deepEqual([w.gesendet.length, w.dateien.size], [0, 0]);
});

test("Später senden: Datei fehlt – Entwurf bleibt, ein einziger Hinweis; auf einem anderen Rechner geplant – still", async () => {
  const w = await geplant();
  w.dateien.delete("/p/halo-spaces/send-later/plan-1.eml");
  await w.SendLater.check();
  await w.SendLater.check();
  assert.deepEqual([w.gesendet.length, w.entwuerfe.mails.length, w.hinweise.length], [0, 1, 1]);
  const b = werkstatt();
  b.entwuerfe.lege("fremd@x", "Entwurf", { "x-halo-scheduled": `${Date.now() - 1000} anderswo` });
  await b.SendLater.check();
  assert.deepEqual([b.gesendet.length, b.entwuerfe.mails.length, b.hinweise.length], [0, 1, 0]);
});

test("Später senden: Konto samt Entwurf entfernt – zur Sendezeit liegt die Mail mit einem Hinweis in den lokalen Entwürfen; vorher gelöschter Entwurf heißt weiter abgesagt", async () => {
  const w = await geplant({}, -60000);
  w.kontoWeg();
  await w.SendLater.check(true);
  assert.deepEqual([w.hinweise.length, w.dateien.size], [0, 2]); // Zeit noch nicht da
  w.SendLater.jobs.get("plan-1").at = Date.now() - 1;
  await w.SendLater.check();
  await w.SendLater.check(true);
  assert.deepEqual([w.lokal.mails.map(m => m.raw), w.hinweise.length, w.dateien.size, w.gesendet.length], [[FERTIG], 1, 0, 0]);
  // abgesagt, danach Konto entfernt und neu gestartet: kein Hinweis
  const b = await geplant({}, -60000);
  b.entwuerfe.mails.length = 0;
  await b.SendLater.check();
  b.kontoWeg();
  b.neustart();
  (await b.SendLater.loadJobs()).get("plan-1").at = Date.now() - 1;
  await b.SendLater.check(true);
  assert.deepEqual([b.lokal.mails.length, b.hinweise.length, b.gesendet.length], [0, 0, 0]);
  // nur nicht erreichbar oder Löschen widerrufen: nicht abgesagt
  const c = await geplant({}, 1000);
  c.SendLater.refresh = async () => false;
  await c.SendLater.check();
  assert.equal(!!c.SendLater.jobs.get("plan-1").gone, false);
  const [entwurf] = c.entwuerfe.mails.splice(0);
  c.SendLater.refresh = async () => true;
  await c.SendLater.check();
  assert.equal(c.SendLater.jobs.get("plan-1").gone, true);
  c.job.at = Date.now() + 60000;
  entwurf.setStringProperty("x-halo-scheduled", `${c.job.at} plan-1`);
  c.entwuerfe.mails.push(entwurf);
  await c.SendLater.check();
  assert.equal(!!c.SendLater.jobs.get("plan-1").gone, false);
});

// Der geplante Entwurf wird anderswo ersetzt: der alte ist weg, der neue hat eine neue Nummer. Thunderbird selbst gibt
// jedem Speichern eines Entwurfs eine neue Message-ID (nsMsgCompose::SendMsgToServer leert sie, MimeMessage erzeugt eine
// neue) und übernimmt die Kopfzeile X-Halo-Scheduled nicht; andere Programme können beides behalten
const ersetzt = async (messageId, kopf) => {
  const w = await geplant();
  const [alt] = w.entwuerfe.mails.splice(0);
  const neu = w.entwuerfe.lege(messageId ?? alt.messageId, "Entwurf mit neuem Text", kopf ? { "x-halo-scheduled": alt.getStringProperty("x-halo-scheduled") } : {});
  assert.notEqual(neu.messageKey, alt.messageKey);
  await w.SendLater.check();
  await w.SendLater.check(true);
  return { ...w, neu };
};

test("Später senden: Entwurf in einem anderen Thunderbird geändert (neue Message-ID, ohne Kopfzeile) – der alte Text geht nicht hinaus, der neue Entwurf bleibt", async () => {
  const w = await ersetzt("neu@x", false);
  assert.deepEqual([w.gesendet, w.entwuerfe.mails], [[], [w.neu]]);
});

// (jobFor ordnet über Kennung oder Message-ID zu, ohne Ordner und Nummer des Entwurfs)
for (const [fall, messageId, kopf] of [["gleiche Message-ID, ohne Kopfzeile", undefined, false], ["gleiche Message-ID, mit Kopfzeile", undefined, true],
  ["neue Message-ID, mit Kopfzeile", "neu@x", true]]) {
  test(`Später senden: IMAP-Entwurf von einem anderen Programm ersetzt (${fall}) – der alte Text geht nicht hinaus, der neue Entwurf bleibt`, async () => {
    const w = await ersetzt(messageId, kopf);
    assert.deepEqual([w.gesendet, w.entwuerfe.mails], [[], [w.neu]]);
  });
}

// Kopie des geplanten IMAP-Entwurfs in den lokalen Entwürfen (Kopieren behält die Message-ID), danach am Handy abgesagt
test("Später senden: IMAP-Entwurf am Handy gelöscht, eine Kopie liegt in den lokalen Entwürfen – abgesagt, nichts geht hinaus", async () => {
  const w = await geplant();
  const [alt] = w.entwuerfe.mails.splice(0);
  w.lokal.lege(alt.messageId, "Entwurf");
  w.SendLater.draftFolders = async () => [w.entwuerfe, w.lokal];
  await w.SendLater.check();
  await w.SendLater.check(true);
  assert.deepEqual([w.gesendet, w.lokal.mails.length], [[], 1]);
});

for (const geloescht of [true, false]) {
  test(`Später senden: Auftrag ohne Nummer, zwei Entwürfe mit gleicher Message-ID, der ältere ${geloescht ? "als gelöscht markiert – nichts geht hinaus, ein Hinweis" : "liegt noch – er geht einmal hinaus"}; der jüngere bleibt`, async () => {
    const w = await geplant();
    w.job.key = 0;
    const [alt] = w.entwuerfe.mails;
    const neu = w.entwuerfe.lege(alt.messageId, "Subject: a\r\n\r\nneu\r\n", { "x-halo-scheduled": `${w.job.at} plan-1` });
    w.entwuerfe.mails.reverse(); // Reihenfolge in der Datenbank ist nicht zugesichert
    if (geloescht) {
      alt.flags |= 0x200000;
    }
    await w.SendLater.check();
    await w.SendLater.check();
    assert.deepEqual([w.gesendet.length, w.hinweise.length, w.entwuerfe.mails.includes(neu)], geloescht ? [0, 1, true] : [1, 0, true]);
  });
}

test("Später senden: Kopie in den lokalen Entwürfen, der IMAP-Ordner ist hier noch leer und nicht erreichbar – der Auftrag bleibt und geht mit frischem Stand hinaus", async () => {
  const w = await geplant();
  w.SendLater.draftFolders = async () => [w.lokal, w.entwuerfe];
  const [alt] = w.entwuerfe.mails.splice(0);
  const kopie = w.lokal.lege(alt.messageId, "Subject: a\r\n\r\nalt\r\n");
  w.SendLater.refresh = async () => false;
  await w.SendLater.check();
  assert.deepEqual([w.gesendet.length, w.hinweise.length, w.SendLater.jobs.size], [0, 0, 1]);
  w.SendLater.refresh = async f => {
    if (f == w.entwuerfe && !w.entwuerfe.mails.length && !w.gesendet.length) {
      w.entwuerfe.mails.push(alt);
    }
    return true;
  };
  await w.SendLater.check();
  await w.SendLater.check();
  assert.deepEqual([w.gesendet.length, w.hinweise.length, w.lokal.mails], [1, 0, [kopie]]);
});

// geplanter Entwurf wird anderswo durch einen mit gleicher Message-ID und neuer Nummer ersetzt (am Server oder von einem
// Programm, das die Message-ID behält): ohne Kopfzeile, mit der eigenen oder mit einer fremden Kennung
for (const [fall, kopf] of [["ohne Kopfzeile", () => ({})], ["mit der eigenen Kopfzeile", at => ({ "x-halo-scheduled": `${at} plan-1` })],
  ["mit fremder Kennung", at => ({ "x-halo-scheduled": `${at} 0123abcd-0123-4abc-8def-0123456789ab` })]]) {
  test(`Später senden: Entwurf anderswo ersetzt (${fall}) – nichts geht hinaus, der neue Entwurf bleibt, genau ein Hinweis auch nach zwei Runden`, async () => {
    const w = await geplant();
    const [alt] = w.entwuerfe.mails.splice(0);
    const neu = w.entwuerfe.lege(alt.messageId, "Subject: a\r\n\r\nneu\r\n", kopf(w.job.at));
    await w.SendLater.check();
    await w.SendLater.check(true);
    assert.deepEqual([w.gesendet, w.entwuerfe.mails, w.hinweise.length, w.SendLater.jobs.size], [[], [neu], 1, 0]);
  });
}

test("Später senden: Entwurf anderswo ersetzt, Server nicht erreichbar – weder gesendet noch abgesagt; mit frischem Stand ein Hinweis", async () => {
  const w = await geplant({}, -60000); // Sendezeit noch nicht da: entschieden wird trotzdem gleich
  const [alt] = w.entwuerfe.mails.splice(0);
  w.entwuerfe.lege(alt.messageId, "Subject: a\r\n\r\nneu\r\n");
  w.SendLater.refresh = async () => false;
  await w.SendLater.check();
  assert.deepEqual([w.gesendet.length, w.hinweise.length, w.SendLater.jobs.size], [0, 0, 1]);
  w.SendLater.refresh = async () => true;
  await w.SendLater.check();
  assert.deepEqual([w.gesendet.length, w.hinweise.length, w.SendLater.jobs.size, w.entwuerfe.mails.length], [0, 1, 0, 1]);
});

test("Später senden: Kopie des geplanten Entwurfs mit gleicher Message-ID und neuer Nummer – der geplante geht genau einmal, die Kopie bleibt ohne Merkmal, kein Hinweis", async () => {
  const w = await geplant();
  const [erster] = w.entwuerfe.mails;
  const kopie = w.entwuerfe.lege(erster.messageId, "Entwurf", { "x-halo-scheduled": erster.getStringProperty("x-halo-scheduled") });
  await w.SendLater.check();
  await w.SendLater.check();
  assert.deepEqual([w.gesendet.length, w.entwuerfe.mails, w.hinweise.length], [1, [kopie], 0]);
  assert.equal(w.SendLater.scheduledAt(kopie), 0);
});

test("Später senden: über einen Platzhalter geplant (vorläufige Nummer) – der Auftrag wird in der nächsten frischen Runde an den Entwurf gebunden und geht hinaus", async () => {
  const w = werkstatt();
  const lege = w.entwuerfe.lege;
  w.entwuerfe.lege = (...a) => Object.assign(lege(...a), { getUint32Property: k => (k == "pseudoHdr" ? 1 : 0) });
  await w.SendLater.schedule(w.win, new Date(Date.now() + 60000));
  while (w.SendLater.busy) {
    await new Promise(r => setTimeout(r, 1));
  }
  const job = w.SendLater.jobs.get("plan-1");
  assert.equal(job.key, 0);
  // Thunderbird ersetzt den Platzhalter durch den echten Kopf mit der Nummer vom Server
  const [platzhalter] = w.entwuerfe.mails.splice(0);
  const echt = lege(platzhalter.messageId, platzhalter.raw, { "x-halo-scheduled": platzhalter.getStringProperty("x-halo-scheduled") });
  await w.SendLater.check(true);
  assert.equal(w.SendLater.jobs.get("plan-1").key, echt.messageKey);
  job.at = Date.now() - 1000;
  echt.setStringProperty("x-halo-scheduled", `${job.at} plan-1`);
  await w.SendLater.check();
  assert.deepEqual([w.gesendet.length, w.entwuerfe.mails.length, w.hinweise.length], [1, 0, 0]);
});

// ohne Netz an einem IMAP-Konto geplant: Thunderbird legt den Entwurf mit einer Kunstnummer ab (ab 0xffffff80 abwärts,
// ohne Eigenschaft „pseudoHdr“); wieder online ersetzt der hochgeladene Entwurf mit der Nummer vom Server den Kunstkopf
test("Später senden: zwei ohne Netz geplante Mails (Kunstnummern 0xffffff80 und 0xffffff7f) gehen nach dem Hochladen beide hinaus, ohne Hinweis", async () => {
  const w = werkstatt();
  const lege = w.entwuerfe.lege;
  let kunst = 0xffffff80;
  w.entwuerfe.lege = (...a) => Object.assign(lege(...a), { messageKey: kunst-- });
  w.context.Services.io.offline = true;
  const plane = async () => {
    Object.assign(w.win, { closed: false, gContentChanged: true });
    Object.assign(w.win.gMsgCompose.compFields, { draftId: "", messageId: "" });
    assert.equal(await w.SendLater.schedule(w.win, new Date(Date.now() + 60000)), true);
    while (w.SendLater.busy) {
      await new Promise(r => setTimeout(r, 1));
    }
    return w.entwuerfe.mails.splice(0); // (die Attrappe ersetzt sonst beim nächsten Speichern den Entwurf)
  };
  const kunstkoepfe = [...await plane(), ...await plane()];
  assert.deepEqual(kunstkoepfe.map(h => h.messageKey), [0xffffff80, 0xffffff7f]);
  // wieder online: Thunderbird lädt hoch, löscht die Kunstköpfe, die echten Köpfe tragen die Nummer vom Server
  w.context.Services.io.offline = false;
  const at = Date.now() - 1000;
  for (const h of kunstkoepfe) {
    const id = h.getStringProperty("x-halo-scheduled").split(" ")[1];
    w.SendLater.jobs.get(id).at = at;
    lege(h.messageId, h.raw, { "x-halo-scheduled": `${at} ${id}` });
  }
  await w.SendLater.check();
  await w.SendLater.check();
  assert.deepEqual([w.gesendet.length, w.entwuerfe.mails.length, w.hinweise.length, w.SendLater.jobs.size], [2, 0, 0, 0]);
});

test("Später senden: ein von einer früheren Fassung gespeicherter Auftrag mit Kunstnummer geht nach dem Hochladen hinaus", async () => {
  const w = await geplant();
  w.job.key = 0xffffff7e; // so gespeichert, bevor Kunstnummern als Platzhalter galten
  const [kunstkopf] = w.entwuerfe.mails.splice(0);
  w.entwuerfe.lege(kunstkopf.messageId, kunstkopf.raw, { "x-halo-scheduled": kunstkopf.getStringProperty("x-halo-scheduled") });
  await w.SendLater.check();
  await w.SendLater.check();
  assert.deepEqual([w.gesendet.length, w.entwuerfe.mails.length, w.hinweise.length, w.SendLater.jobs.size], [1, 0, 0, 0]);
});

test("Später senden: über einen Platzhalter geplant und die erste Runde scheitert – eine spätere Runde vor der Sendezeit bindet den Auftrag; danach am Server ersetzt, geht nichts hinaus", async () => {
  const w = werkstatt();
  const lege = w.entwuerfe.lege;
  w.entwuerfe.lege = (...a) => Object.assign(lege(...a), { getUint32Property: k => (k == "pseudoHdr" ? 1 : 0) });
  w.SendLater.refresh = async () => false; // Runde direkt nach dem Planen: Abruf scheitert
  await w.SendLater.schedule(w.win, new Date(Date.now() + 60000));
  while (w.SendLater.busy) {
    await new Promise(r => setTimeout(r, 1));
  }
  const job = w.SendLater.jobs.get("plan-1");
  const [platzhalter] = w.entwuerfe.mails.splice(0);
  const echt = lege(platzhalter.messageId, platzhalter.raw, { "x-halo-scheduled": platzhalter.getStringProperty("x-halo-scheduled") });
  w.SendLater.refresh = async () => true;
  await w.SendLater.check(); // gewöhnliche Runde, Sendezeit noch nicht da
  assert.equal(w.SendLater.jobs.get("plan-1")?.key, echt.messageKey);
  // vor der Sendezeit am Server durch einen Entwurf mit gleicher Message-ID ersetzt
  w.entwuerfe.mails.splice(0);
  job.at = Date.now() - 1000;
  w.entwuerfe.lege(echt.messageId, "Subject: a\r\n\r\nneu\r\n", { "x-halo-scheduled": `${job.at} plan-1` });
  await w.SendLater.check();
  await w.SendLater.check();
  assert.deepEqual([w.gesendet.length, w.entwuerfe.mails.length, w.hinweise.length, w.SendLater.jobs.size], [0, 1, 1, 0]);
});

// Auftrag ohne Nummer vom Server, Entwurf fehlt im Ordner (am Handy gelöscht, bevor er gebunden war)
const ohneNummer = async (vorlauf) => {
  const w = await geplant({}, -vorlauf);
  w.job.key = 0;
  w.entwuerfe.mails.length = 0;
  w.abrufe = 0;
  w.SendLater.refresh = async () => {
    w.abrufe++;
    return true;
  };
  return w;
};

test("Später senden: fehlt die Nummer und der Entwurf, fragt nicht jede 30-Sekunden-Runde den Server – seltener werdend, eine Stunde nach der Sendezeit gar nicht mehr", async () => {
  const w = await ohneNummer(24 * 3600000);
  const D = vm.runInContext("Date", w.context), start = D.now();
  let runde = 0;
  D.now = () => start + runde * 30000;
  const runden = async n => {
    const vorher = w.abrufe;
    for (let i = 0; i < n; i++, runde++) {
      await w.SendLater.check();
    }
    return w.abrufe - vorher;
  };
  const erste = await runden(4), tag = await runden(2880), danach = await runden(240), spaeter = await runden(2880);
  assert.ok(erste >= 3, `erste Runden: ${erste}`);
  assert.ok(tag >= 24 && tag <= 40, `ein Tag: ${tag}`);
  assert.ok(danach <= 2, `nach der Sendezeit: ${danach}`);
  assert.deepEqual([spaeter, w.gesendet.length, w.hinweise.length], [0, 0, 0]);
});

test("Später senden: gedrosselt, aber der Entwurf ist da und fällig – er geht in der nächsten Runde hinaus", async () => {
  const w = await ohneNummer(3600000);
  for (let i = 0; i < 10; i++) {
    await w.SendLater.check();
  }
  assert.ok(w.abrufe <= 3);
  w.entwuerfe.lege(w.job.messageId, "Entwurf", { "x-halo-scheduled": `${w.job.at} plan-1` });
  uhrVor(w.context, 3600000 + 1000);
  await w.SendLater.check();
  await w.SendLater.check();
  assert.deepEqual([w.gesendet.length, w.entwuerfe.mails.length, w.hinweise.length], [1, 0, 0]);
});

for (const [fall, binde] of [["mit Nummer", () => {}], ["noch ohne Nummer", job => { job.key = 0; }]]) {
  test(`Später senden: IMAP-Auftrag ${fall}, Kopie mit gleicher Message-ID in den lokalen Entwürfen, geplanter Entwurf am Handy gelöscht – nichts geht hinaus, die Kopie bleibt`, async () => {
    const w = await geplant();
    binde(w.job);
    w.SendLater.draftFolders = async () => [w.entwuerfe, w.lokal];
    const [erster] = w.entwuerfe.mails.splice(0);
    const kopie = w.lokal.lege(erster.messageId, "Subject: a\r\n\r\nalt\r\n");
    await w.SendLater.check();
    await w.SendLater.check();
    assert.deepEqual([w.gesendet.length, w.lokal.mails, w.SendLater.jobs.size], [0, [kopie], 0]);
    assert.equal(w.SendLater.scheduledAt(kopie), 0);
  });
}

test("Später senden: kennt Thunderbird die Kopfzeile noch nicht, zählt die Message-ID des Entwurfs", async () => {
  const w = await geplant();
  w.entwuerfe.mails[0].setStringProperty("x-halo-scheduled", "");
  await w.SendLater.check();
  assert.equal(w.gesendet.length, 1);
});

test("Später senden: scheitert das Löschen des Entwurfs, geht die abgelegte Mail nicht ein zweites Mal hinaus", async () => {
  const w = await geplant();
  w.entwuerfe.deleteMessages = () => {
    throw new Error("NS_MSG_FOLDER_BUSY");
  };
  await w.SendLater.check();
  w.SendLater.jobs = null; // Neustart, Kopfzeile neu vom Server gelesen
  w.entwuerfe.mails[0].setStringProperty("x-halo-scheduled", `${w.job.at} plan-1`);
  await w.SendLater.check();
  assert.equal(w.gesendet.length, 1);
});

test("Später senden: Entwurf aus einer früheren Fassung mit Nachweis geht weiter hinaus, einer, aus dem sich die Mail nicht wie gedacht senden lässt, nicht", async () => {
  const w = werkstatt();
  // Voraussetzung: Nachweis auf diesem Rechner (beim Update erfasst), je Entwurf eine eigene Message-ID
  w.SendLater.saveProof({ ids: ["alt1@x", "alt2@x", "alt3@x"], told: [], altPending: [] });
  let n = 0;
  const alt = raw => w.entwuerfe.lege(`alt${++n}@x`, raw, { "x-halo-send-at": String(Date.now() - 1000) });
  alt("Subject: a\r\nX-Halo-Send-At: 1\r\nX-Enigmail-Draft-Status: N11220\r\n\r\nText\r\n");
  await w.SendLater.check();
  assert.deepEqual([w.gesendet, w.entwuerfe.mails.length], [["Subject: a\r\n\r\nText\r\n"], 0]);
  for (const raw of ["Content-Type: multipart/encrypted;\r\n protocol=x\r\n\r\nGeheim\r\n", "X-Enigmail-Draft-Status: N21220\r\n\r\nKlar\r\n"]) {
    w.hinweise.length = w.entwuerfe.mails.length = 0;
    alt(raw);
    await w.SendLater.check();
    await w.SendLater.check();
    assert.deepEqual([w.gesendet.length, w.entwuerfe.mails.length, w.hinweise.length], [1, 1, 1]);
  }
});

// geplante Mail (in einer Minute fällig) zum Bearbeiten öffnen; rest: Zeit bis zur Sendezeit
async function geoeffnet(rest = 60000, entwurf = null, vorher = null) {
  const alt = await geplant({}, -rest);
  if (entwurf) {
    alt.entwuerfe.mails.length = 0;
    alt.SendLater.jobs.clear();
    alt.dateien.clear();
    alt.entwuerfe.lege("entwurf1@x", "Subject: a\r\n\r\nalt\r\n", entwurf(alt.job.at));
  }
  const { win } = alt, leiste = [], befehle = [], fragen = [];
  Object.assign(win, {
    closed: false, gLoadingComplete: true, gContentChanged: false, goDoCommand: b => befehle.push(b),
    gComposeNotification: { appendNotification: async (id, { label }) => leiste.push(label) },
    ComposeCanClose: () => true,
  });
  win.gMsgCompose.type = 9;
  win.gMsgCompose.compFields.draftId = "entwuerfe#entwurf1@x";
  alt.SendLater.draftHdr = uri => alt.entwuerfe.mails.find(m => alt.entwuerfe.getUriForMsg(m) == uri) || null;
  alt.context.Services.wm.getEnumerator = () => (win.closed ? [] : [win]);
  alt.ablauf.length = 0;
  vorher?.(alt);
  await alt.SendLater.edit(win, null);
  const ruhe = async () => {
    for (let i = 0; i < 30; i++) {
      await new Promise(r => setTimeout(r, 1));
    }
  };
  // wie Thunderbird: Schließen fragt zuerst ComposeCanClose
  const schliesse = async () => {
    if (win.ComposeCanClose()) {
      win.close();
    }
    await ruhe();
  };
  return { ...alt, leiste, befehle, fragen, schliesse, ruhe };
}

test("Später senden, Bearbeiten: öffnen zeigt die Sendezeit; unverändert geschlossen bleibt alles, wie es war", async () => {
  const w = await geoeffnet();
  assert.equal(w.leiste.length, 1);
  assert.match(w.leiste[0], /^Send Later: /);
  await w.schliesse();
  assert.deepEqual([w.ablauf, w.win.closed, w.SendLater.jobs.get("plan-1").stale], [["zu"], true, undefined]);
  w.job.at = Date.now() - 1;
  w.entwuerfe.mails[0].setStringProperty("x-halo-scheduled", `${w.job.at} plan-1`);
  await w.SendLater.check();
  assert.equal(w.gesendet.length, 1);
});

for (const weg of ["Sichern, dann Schließen", "Speichern in der Rückfrage beim Schließen"]) {
  test(`Später senden, Bearbeiten: geändert (${weg}) wird mit derselben Zeit neu geplant, der alte Text geht nie hinaus`, async () => {
    const w = await geoeffnet();
    const at = w.job.at;
    if (weg.startsWith("Sichern")) {
      await w.win.GenericSendMessage(4);
      assert.equal(w.SendLater.scheduledAt(w.entwuerfe.mails[0]), at); // auch das automatische Speichern behält die Zeit
      assert.equal(w.SendLater.jobs.get("plan-1").stale, true);
      await w.schliesse();
    } else {
      w.win.gCloseWindowAfterSave = true;
      await w.win.GenericSendMessage(9);
      await w.ruhe();
    }
    assert.equal(w.win.closed, true);
    assert.deepEqual([...w.SendLater.jobs.values()].map(j => [j.id, j.at, !!j.stale]), [["plan-2", at, false]]);
    assert.deepEqual([...w.dateien.keys()].sort(), ["/p/halo-spaces/send-later/plan-2.eml", "/p/halo-spaces/send-later/plan-2.json"]);
    assert.deepEqual([w.entwuerfe.mails.length, w.SendLater.scheduledAt(w.entwuerfe.mails[0])], [1, at]);
  });
}

test("Später senden, Bearbeiten: gespeichert, aber nicht neu geplant (Absturz, „Nicht speichern“) – Hinweis statt altem Text", async () => {
  const w = await geoeffnet();
  await w.win.GenericSendMessage(9);
  await w.SendLater.check();
  assert.equal(w.hinweise.length, 0); // noch offen
  w.win.closed = true;
  await w.SendLater.check();
  await w.SendLater.check();
  assert.deepEqual([w.gesendet.length, w.hinweise.length, w.entwuerfe.mails.length, w.SendLater.jobs.size], [0, 1, 1, 0]);
});

for (const [weg, plane] of [
  ["„Speichern“ in der Rückfrage beim Schließen", w => { w.win.gCloseWindowAfterSave = true; return w.win.GenericSendMessage(9); }],
  ["andere Zeit im Menü", w => w.SendLater.schedule(w.win, new Date(Date.now() + 7200000))],
]) {
  test(`Später senden, Bearbeiten: scheitert das neue Planen (${weg}), geht der alte Text nicht mehr hinaus, es kommt ein Hinweis`, async () => {
    for (const panne of ["senden", "datei", "entwurf"]) {
      const w = await geoeffnet();
      w.lage.panne = panne;
      await plane(w);
      assert.deepEqual([w.win.closed, w.hinweise.length], [false, 1]);
      w.lage.panne = "";
      w.neustart(); // Absturz oder „Nicht speichern“
      const [job] = (await w.SendLater.loadJobs()).values();
      job.at = Date.now() - 1; // Sendezeit erreicht
      w.entwuerfe.mails[0].setStringProperty("x-halo-scheduled", `${job.at} ${job.id}`);
      await w.SendLater.check();
      await w.SendLater.check();
      assert.deepEqual([w.gesendet.length, w.hinweise.length, w.entwuerfe.mails.length], [0, 2, 1]);
    }
  });
}

test("Später senden, Bearbeiten: bricht der Nutzer das neue Planen in Thunderbirds Rückfrage ab, bleibt die bisherige Planung gültig", async () => {
  const w = await geoeffnet();
  w.lage.panne = "abbruch";
  assert.equal(await w.SendLater.schedule(w.win, new Date(Date.now() + 7200000)), false);
  w.neustart();
  assert.deepEqual([...(await w.SendLater.loadJobs()).values()].map(j => [j.id, !!j.stale]), [["plan-1", false]]);
});

test("Später senden, Bearbeiten: Zeit vorbei – fragt vor dem Senden; Abbrechen lässt offen, Speichern macht einen gewöhnlichen Entwurf", async () => {
  for (const antwort of ["send", "", "save"]) {
    const w = await geoeffnet(-5);
    w.SendLater.askPassed = async () => {
      w.fragen.push(1);
      return antwort;
    };
    await w.win.GenericSendMessage(4);
    await w.schliesse();
    await w.SendLater.check();
    assert.deepEqual([w.fragen.length, w.gesendet.length, w.befehle], [1, 0, antwort == "send" ? ["cmd_sendButton"] : []]);
    if (antwort == "save") {
      assert.deepEqual([w.win.gCloseWindowAfterSave, w.kopf.has("x-halo-scheduled"), w.dateien.size], [true, false, 0]);
    } else {
      assert.equal(w.win.closed, false);
    }
  }
});

test("Später senden, Bearbeiten: „Senden“ nimmt Kopfzeile und abgelegte Mail mit weg", async () => {
  const w = await geoeffnet();
  await w.win.GenericSendMessage(4);
  assert.equal(w.kopf.has("x-halo-scheduled"), true);
  await w.win.GenericSendMessage(0);
  assert.equal(w.kopf.has("x-halo-scheduled"), false);
  w.horcher.get("aftersend")();
  await w.ruhe();
  assert.deepEqual([w.SendLater.jobs.size, w.dateien.size], [0, 0]);
});

test("Später senden, Bearbeiten: Entwurf aus einer früheren Fassung oder von einem anderen Rechner – dieser übernimmt ihn unter neuer Kennung", async () => {
  for (const kopf of [at => ({ "x-halo-send-at": String(at) }), at => ({ "x-halo-scheduled": `${at} anderswo` })]) {
    const w = await geoeffnet(60000, kopf);
    const at = w.job.at;
    await w.win.GenericSendMessage(4);
    await w.schliesse();
    assert.deepEqual([...w.SendLater.jobs.values()].map(j => [j.id != "anderswo", j.at, !!j.stale]), [[true, at, false]]);
    assert.equal(w.win.closed, true);
  }
});

test("Später senden, Bearbeiten: Entwurf aus einer früheren Fassung ohne Nachweis (Ordner erfasst) zeigt keine Leiste, mit Nachweis schon", async () => {
  const kopf = at => ({ "x-halo-send-at": String(at) });
  const ohne = await geoeffnet(60000, kopf, w => w.SendLater.saveProof({ ids: [], told: [], altPending: [] }));
  assert.deepEqual([ohne.leiste.length, ohne.win.__mcPlan ?? null, ohne.win.GenericSendMessage.toString().includes("onSaveOrSend")], [0, null, false]);
  const mit = await geoeffnet(60000, kopf, w => w.SendLater.saveProof({ ids: ["entwurf1@x"], told: [], altPending: [] }));
  assert.equal(mit.leiste.length, 1);
});

test("Sendezeit in der Karte: heute nur Uhrzeit, morgen, sonst kurzes Datum; „Morgen“ nur bei geplanten Mails", () => {
  for (const [locale, morgen] of [["en-US", "Tomorrow"], ["de", "Morgen"], ["fr", "Demain"], ["es", "Mañana"], ["it", "Domani"]]) {
    const { appleListDate, context } = lade({ locale });
    context.Services.intl.DateTimeFormat = function (_, opts) {
      return new Intl.DateTimeFormat("de-DE", opts);
    };
    const jetzt = new Date(2026, 11, 22, 15, 0);
    const text = (tag, planned) => appleListDate(new Date(2026, 11, tag, 8, 0).getTime(), jetzt, planned);
    assert.equal(text(22, true), "08:00");
    assert.equal(text(23, true), `${morgen}, 08:00`);
    assert.equal(text(24, true), "24.12.26, 08:00");
    assert.equal(text(23), "23.12.26, 08:00");
    assert.equal(text(21, true), text(21));
  }
});

// Nachbau eines IMAP-Ordners für SendLater.refresh(): antworten() bekommt den Zuhörer jeder Bitte um Abruf
function imapOrdner(antworten) {
  const { SendLater, context } = lade();
  Object.assign(context, { Components: { isSuccessCode: code => code == 0 }, setTimeout, clearTimeout });
  let bitten = 0;
  const folder = {
    server: { type: "imap" }, getFlag: () => false, QueryInterface: () => folder,
    updateFolderWithListener: (_, horcher) => antworten(horcher, ++bitten),
  };
  return { SendLater, context, folder, bitten: () => bitten };
}

test("Später senden: scheitert der Abruf, ist der Stand nicht frisch, auch wenn Thunderbird vorher „FolderLoaded“ meldet", async () => {
  let ordnerHorcher;
  const w = imapOrdner(horcher => setTimeout(() => {
    ordnerHorcher?.onFolderEvent(w.folder, "FolderLoaded");
    horcher.OnStopRunningUrl(null, 0x80470002);
  }, 1));
  w.context.MailServices.mailSession = { AddFolderListener: h => { ordnerHorcher = h; }, RemoveFolderListener() {} };
  assert.equal(await w.SendLater.refresh(w.folder), false);
});

test("Später senden: läuft schon ein Abruf und Thunderbird übergeht die Bitte, wird erneut gefragt", { timeout: 20000 }, async () => {
  const w = imapOrdner((horcher, n) => n > 1 && setTimeout(() => horcher.OnStopRunningUrl(null, 0), 1));
  assert.equal(await w.SendLater.refresh(w.folder), true);
  assert.equal(w.bitten(), 2);
});

test("Später senden: eine erst während der Runde fällig gewordene Mail geht nicht ohne frischen Stand hinaus", async () => {
  const { SendLater, eingestellt } = pruefling(() => {});
  let aufrufe = 0, frisch = 0;
  SendLater.refresh = async () => { frisch++; return true; };
  const dueIn = SendLater.dueIn.bind(SendLater);
  // erster Blick: noch nichts fällig; zweiter: die Sendezeit ist eben erreicht
  SendLater.dueIn = (...a) => (++aufrufe == 1 ? [] : dueIn(...a));
  await SendLater.check();
  assert.deepEqual([frisch, eingestellt.length], [0, 0]);
  await SendLater.check();
  assert.deepEqual([frisch, eingestellt.length], [1, 1]);
});

// Sicherheit: früher ging jede Mail im Entwurfsordner mit X-Halo-Send-At und vergangener Zeit hinaus, auch eine
// von außen hineingelegte (anderes Gerät, Server). Jetzt nur mit Nachweis auf diesem Rechner
const VIERTEL = 15 * 60 * 1000;
const gesendet = x => x.eingestellt.map(h => h.messageId);

test("Später senden: ein Entwurf mit der Kopfzeile, der nach dem Erfassen auftaucht, geht nie hinaus; nach 15 Minuten genau ein Hinweis, der Entwurf bleibt", async () => {
  const fremd = entwurf("fremd@example.invalid", Date.now() - 1000);
  const x = pruefling(() => {}, [fremd], { ids: [], told: [], altPending: [] });
  await x.SendLater.check(true);
  assert.deepEqual([gesendet(x), x.hinweise], [[], []]); // vor der Wartezeit still (ein zweiter Rechner sendet vielleicht selbst)
  fremd.setStringProperty("x-halo-send-at", String(Date.now() - VIERTEL - 1000));
  await x.SendLater.check(true);
  await x.SendLater.check(true);
  assert.deepEqual([gesendet(x), x.hinweise, x.inhalt.length], [[], ["fremd@example.invalid"], 1]);
  assert.equal(x.SendLater.scheduledAt(fremd), 0); // nicht mehr als geplant gezählt
});

test("Später senden: nach dem Update erfasste Alt-Entwürfe mit eigenem Absender gehen hinaus, mit fremdem Absender nicht", async () => {
  const eigen = entwurf("eigen@example.invalid", Date.now() - 1000);
  const anders = entwurf("anders@example.invalid", Date.now() - VIERTEL - 1000, "Mallory <mallory@example.invalid>");
  const x = pruefling(() => {}, [eigen, anders], { ids: [], told: [], altPending: "all" });
  await x.SendLater.check(true);
  await x.SendLater.check(true);
  assert.deepEqual(gesendet(x), ["eigen@example.invalid"]);
  assert.deepEqual(x.hinweise, ["anders@example.invalid"]);
  // ein danach hinzugekommener Alt-Entwurf, auch mit eigenem Absender, wird nicht mehr erfasst
  const spaeter = entwurf("spaeter@example.invalid", Date.now() - 1000);
  x.inhalt.push(spaeter);
  await x.SendLater.check(true);
  assert.deepEqual(gesendet(x), ["eigen@example.invalid"]);
});

test("Später senden: ein IMAP-Entwurfsordner wird erst erfasst, wenn er frisch vom Server gelesen ist; bis dahin geht nichts hinaus und kommt kein Hinweis; danach frischt eine spätere Runde ihn von selbst auf (Start ohne Netz, höchstens alle 10 Minuten)", async () => {
  const alt = entwurf("alt@example.invalid", Date.now() - VIERTEL - 1000);
  const x = pruefling(() => {}, [alt], { ids: [], told: [], altPending: "all" });
  let gefragt = 0, frisch = false;
  x.SendLater.refresh = async () => { gefragt++; return frisch; };
  await x.SendLater.check(true); // Runde nach dem Start: Server antwortet nicht
  assert.deepEqual([gesendet(x), x.hinweise, gefragt], [[], [], 1]);
  assert.equal(JSON.stringify(x.SendLater.proof().altPending), JSON.stringify(["imap://halo@example.invalid/Drafts"]));
  frisch = true;
  uhrVor(x.context, 10 * 60 * 1000);
  await x.SendLater.check(false); // Zeitgeber-Runde ohne update: der vorgemerkte Ordner wird trotzdem aufgefrischt
  assert.deepEqual([gesendet(x), x.hinweise, gefragt], [["alt@example.invalid"], [], 2]);
  assert.equal(JSON.stringify(x.SendLater.proof().altPending), "[]");
  await x.SendLater.check(false); // erfasst, nichts mehr fällig: kein weiteres Auffrischen
  assert.equal(gefragt, 2);
});

test("Später senden: ein nicht erreichbarer, noch nicht erfasster Entwurfsordner wird nach der Startrunde höchstens alle 10 Minuten abgefragt und hält die Rettung eines Auftrags aus einem entfernten Konto nicht auf", async () => {
  const w = await geplant();
  w.kontoWeg();
  // darin ein Alt-Entwurf, über der Wartezeit: noch nicht erfasst, also auch kein Hinweis „nicht gesendet“
  const alt = entwurf("alt@example.invalid", Date.now() - VIERTEL - 1000);
  const tot = { URI: "imap://tot@example.invalid/Drafts", server: { type: "imap" }, msgDatabase: { enumerateMessages: () => [alt] } };
  w.SendLater.draftFolders = async () => [tot];
  w.SendLater.saveProof({ ids: [], told: [], altPending: [tot.URI] });
  let gefragt = 0;
  w.SendLater.refresh = async f => {
    assert.equal(f, tot);
    gefragt++;
    return false; // Konto antwortet nie (Passwort abgelaufen, nur über VPN)
  };
  await w.SendLater.check(true); // Startrunde
  for (let i = 0; i < 10; i++) {
    await w.SendLater.check(); // Zeitgeber-Runden, je 30 Sekunden
  }
  assert.equal(gefragt, 1);
  assert.deepEqual([w.lokal.mails.map(m => m.raw), w.hinweise.length, w.dateien.size, w.gesendet.length], [[FERTIG], 1, 0, 0]);
  uhrVor(w.context, 10 * 60 * 1000);
  await w.SendLater.check(); // zehn Minuten später: nächster Versuch, der Ordner bleibt vorgemerkt
  assert.equal(gefragt, 2);
  assert.equal(JSON.stringify(w.SendLater.proof().altPending), JSON.stringify([tot.URI]));
});

// Update ohne Neustart: eine Runde der alten Fassung wartet gerade auf den Server, die neue Fassung beginnt ihre eigene
test("Später senden: eine beim Abbau laufende Runde legt danach nichts mehr ab und schreibt keinen Nachweis; die neu gestartete Fassung sendet jede Mail genau einmal", async () => {
  const w = await geplant();
  w.SendLater.saveProof({ ids: ["alt@x"], told: [], altPending: [] });
  altEntwurf(w, "alt@x");
  const enhancer = { restorers: [], countScheduled() {} };
  w.context.enhancer = enhancer; // Erweiterung läuft
  w.context.Services.wm.getMostRecentWindow = () => null; // (Prüfer wartet nur auf das Hauptfenster)
  w.SendLater.start();
  const neu = { restorers: [], countScheduled() {} };
  try {
  let weiter = null, gefragt = 0;
  w.SendLater.refresh = () => {
    // erster Abruf hängt bis nach dem Abbau, jeder weitere antwortet sofort
    return ++gefragt == 1 ? new Promise(r => { weiter = r; }) : Promise.resolve(true);
  };
    const runde = w.SendLater.check(true);
    while (!weiter) {
      await new Promise(r => setTimeout(r, 1));
    }
    enhancer.restorers.splice(0).forEach(r => r()); // Abbau
    w.context.enhancer = null;
    weiter(true); // der Server antwortet erst jetzt
    await runde;
    const vorher = w.context.Services.prefs.getStringPref("extensions.mailcards.sendLaterProof");
    await w.SendLater.check(true); // z. B. aus einem Planen der alten Fassung: tut nichts mehr
    assert.deepEqual([w.gesendet.length, w.entwuerfe.mails.length, w.dateien.size, gefragt], [0, 2, 2, 1]);
    assert.equal(w.context.Services.prefs.getStringPref("extensions.mailcards.sendLaterProof"), vorher);
    assert.deepEqual([...w.SendLater.proof().ids], ["alt@x"]);
    // neue Fassung (hier dasselbe Objekt, wie beim Umbau über die Fehlerbehebungs-Schalter): genau eine Mail je Entwurf
    w.context.enhancer = neu;
    w.SendLater.start();
    await w.SendLater.check(true);
    await w.SendLater.check(true);
    assert.deepEqual([w.gesendet.length, w.entwuerfe.mails.length, w.dateien.size], [2, 0, 0]);
  } finally {
    // (Warten auf das Hauptfenster beenden, sonst liefe der Test nie aus)
    [...enhancer.restorers.splice(0), ...neu.restorers.splice(0)].forEach(r => r());
  }
});

test("Später senden: zwei Entwürfe zu einer Planung (kopiert, gleiche Message-ID) – genau eine Mail im Postausgang", async () => {
  const at = Date.now() - 1000;
  const x = pruefling(() => {}, [entwurf("a@example.invalid", at), entwurf("a@example.invalid", at)]);
  await x.SendLater.check();
  await x.SendLater.check();
  assert.equal(x.eingestellt.length, 1);
  assert.deepEqual(x.hinweise, []);
});

test("Später senden: erster Start nach einem Update erfasst die vorhandenen Entwürfe, eine Neuinstallation keine", () => {
  for (const [vorher, soll] of [["", []], ["x-other x-halo-send-at", "all"]]) {
    const { SendLater, context } = lade({ prefs: { "mailnews.customDBHeaders": vorher } });
    context.Services.wm.getMostRecentWindow = () => null;
    context.setTimeout = () => 1;
    SendLater.start();
    // JSON: Felder aus dem Kontext des Prüflings (eigene Array-Vorlage)
    assert.equal(JSON.stringify(SendLater.proof()), JSON.stringify({ ids: [], told: [], altPending: soll }));
  }
});

test("Später senden: eigener Absender nur mit der Adresse einer eigenen Identität", () => {
  const { SendLater } = lade();
  const own = new Set(["halo@example.invalid"]);
  assert.deepEqual(["Halo <HALO@example.invalid>", "halo@example.invalid", "Mallory <mallory@example.invalid>", "\"halo@example.invalid\" <mallory@example.invalid>", ""]
    .map(a => SendLater.ownSender(a, own)), [true, true, false, false, false]);
});

// Zusammenführung Neubau und Nachweis: Aufträge des Neubaus fragen den Nachweis nie, Entwürfe aus früheren Fassungen
// gehen nur mit ihm hinaus
const altEntwurf = (w, messageId, at = Date.now() - 1000, props = {}) =>
  w.entwuerfe.lege(messageId, `Message-ID: <${messageId}>\r\nSubject: alt\r\n\r\nText\r\n`, { "x-halo-send-at": String(at), ...props });

test("Später senden: neu geplante Mail geht mit leerem Nachweis und ganz ohne Einstellung hinaus", async () => {
  for (const nachweis of [{ ids: [], told: [], altPending: [] }, null]) {
    const w = await geplant();
    if (nachweis) {
      w.SendLater.saveProof(nachweis);
    } else {
      w.context.Services.prefs.clearUserPref("extensions.mailcards.sendLaterProof");
    }
    await w.SendLater.check();
    assert.deepEqual([w.gesendet.length, w.entwuerfe.mails.length, w.dateien.size], [1, 0, 0]);
  }
});

test("Später senden: im selben Ordner geht der Auftrag und der Alt-Entwurf mit Nachweis hinaus, fremde Alt-Entwürfe nicht", async () => {
  const w = await geplant();
  w.SendLater.saveProof({ ids: ["eigen@x"], told: [], altPending: [] });
  altEntwurf(w, "fremd1@x");
  altEntwurf(w, "eigen@x");
  altEntwurf(w, "fremd2@x");
  await w.SendLater.check();
  await w.SendLater.check();
  assert.equal(w.gesendet.length, 2);
  assert.ok(w.gesendet.some(r => r.includes("<fertig@x>")));
  assert.ok(w.gesendet.some(r => r.includes("<eigen@x>")));
  assert.deepEqual(w.entwuerfe.mails.map(m => m.messageId).sort(), ["fremd1@x", "fremd2@x"]);
  const p = w.SendLater.proof();
  assert.deepEqual([[...p.ids], [...p.told]], [[], ["eigen@x"]]);
});

test("Später senden: Planen schreibt keinen Nachweis und schließt das Fenster genau einmal", async () => {
  const w = werkstatt();
  assert.equal(await w.SendLater.schedule(w.win, new Date(Date.now() + 3600000)), true);
  while (w.SendLater.busy) {
    await new Promise(r => setTimeout(r, 1));
  }
  assert.equal(w.context.Services.prefs.prefHasUserValue("extensions.mailcards.sendLaterProof"), false);
  assert.equal(w.ablauf.filter(a => a == "zu").length, 1);
});

test("Später senden: „Offline arbeiten“ in der ersten Runde lässt den Nachweis unberührt", async () => {
  const x = pruefling(() => {}, [entwurf("alt@example.invalid", Date.now() - 1000)], { ids: [], told: [], altPending: "all" });
  x.context.Services.io.offline = true;
  await x.SendLater.check(true);
  assert.equal(x.SendLater.proof().altPending, "all");
  assert.deepEqual(gesendet(x), []);
});

test("Später senden: liefert die erste Runde keinen Entwurfsordner, bleibt „all“ vorgemerkt, ein Auftrag geht trotzdem hinaus", async () => {
  const w = await geplant();
  w.SendLater.saveProof({ ids: [], told: [], altPending: "all" });
  w.SendLater.draftFolders = async () => [];
  await w.SendLater.check(true);
  assert.equal(w.gesendet.length, 1);
  assert.equal(w.SendLater.proof().altPending, "all");
});

test("Später senden: fremder Entwurf mit Kennung eines anderen Rechners und X-Halo-Send-At wird beim Erfassen übergangen, nie gesendet, kein Hinweis", async () => {
  const w = werkstatt();
  w.SendLater.ownAddresses = () => new Set(["halo@example.invalid"]);
  w.SendLater.saveProof({ ids: [], told: [], altPending: ["entwuerfe"] });
  const at = Date.now() - 20 * 60 * 1000;
  const h = altEntwurf(w, "anderswo@x", at, { "x-halo-scheduled": `${at} unbekannt` });
  h.author = "Halo <halo@example.invalid>";
  await w.SendLater.check(true);
  await w.SendLater.check(true);
  assert.deepEqual([w.gesendet.length, w.hinweise.length, w.entwuerfe.mails.length], [0, 0, 1]);
  assert.deepEqual([...w.SendLater.proof().ids], []);
});

test("Später senden: zwei Entwürfe zu einem Auftrag – genau eine Mail, der zweite bleibt als gewöhnlicher Entwurf", async () => {
  const w = await geplant();
  const [erster] = w.entwuerfe.mails;
  const zweiter = w.entwuerfe.lege("kopie@x", "Entwurf", { "x-halo-scheduled": erster.getStringProperty("x-halo-scheduled") });
  await w.SendLater.check();
  await w.SendLater.check();
  assert.equal(w.gesendet.length, 1);
  assert.deepEqual(w.entwuerfe.mails, [zweiter]);
  assert.equal(w.SendLater.scheduledAt(zweiter), 0);
});

test("Später senden: ohne Hauptfenster geht der Hinweis für einen Entwurf ohne Nachweis nicht verloren", async () => {
  const fremd = entwurf("fremd@example.invalid", Date.now() - VIERTEL - 1000);
  const x = pruefling(() => {}, [fremd], { ids: [], told: [], altPending: [] });
  let fenster = false;
  x.SendLater.tellNotSent = h => fenster && x.hinweise.push(h.messageId) > 0;
  await x.SendLater.check();
  assert.deepEqual([x.hinweise, x.SendLater.proof().told.length, x.SendLater.scheduledAt(fremd) > 0], [[], 0, true]);
  fenster = true;
  await x.SendLater.check();
  await x.SendLater.check();
  assert.deepEqual([x.hinweise, gesendet(x)], [["fremd@example.invalid"], []]);
});

test("Später senden: Nachweis aus der Zwischenfassung gilt weiter, danach ist die Message-ID gemeldet statt nachgewiesen", async () => {
  const x = pruefling(() => {}, [entwurf("x@example.invalid", Date.now() - 1000)], { ids: ["x@example.invalid"], told: [], altPending: [] });
  await x.SendLater.check();
  const p = x.SendLater.proof();
  assert.deepEqual([gesendet(x), [...p.ids], [...p.told]], [["x@example.invalid"], [], ["x@example.invalid"]]);
});

test("Später senden: zurück und wieder vor – unter alt Geplantes ohne Nachweis geht nie, ein überfälliger Auftrag geht in der ersten frischen Runde", async () => {
  const w = await geplant({}, 23.9 * STUNDE);
  w.SendLater.ownAddresses = () => new Set(["halo@example.invalid"]);
  w.SendLater.saveProof({ ids: [], told: [], altPending: [] });
  const h = altEntwurf(w, "unteralt@x", Date.now() - VIERTEL - 1000);
  h.author = "halo@example.invalid";
  w.SendLater.tellNotSent = hdr => w.hinweise.push(hdr.messageId) > 0;
  await w.SendLater.check(true);
  await w.SendLater.check(true);
  assert.deepEqual(w.gesendet.map(r => /<fertig@x>/.test(r)), [true]);
  assert.deepEqual([w.hinweise, w.entwuerfe.mails.map(m => m.messageId)], [["unteralt@x"], ["unteralt@x"]]);
});

// Mehr als 24 Stunden überfällig (Rechner aus, halo.spaces abgeschaltet): nicht mehr von selbst senden, Entwurf bleibt, Hinweis
const ueberfaellig = async (stunden, alt) => {
  const w = alt ? werkstatt() : await geplant({}, stunden * STUNDE);
  if (alt) {
    w.SendLater.saveProof({ ids: ["alt@x"], told: [], altPending: [] });
    altEntwurf(w, "alt@x", Date.now() - stunden * STUNDE);
  }
  await w.SendLater.check(true);
  await w.SendLater.check(true);
  return [w.gesendet.length, w.entwuerfe.mails.length, w.hinweise.length, w.SendLater.jobs.size];
};
for (const [was, alt] of [["Auftrag", false], ["Entwurf aus einer früheren Fassung mit Nachweis", true]]) {
  test(`Später senden: ${was}, knapp unter 24 Stunden überfällig – geht genau einmal hinaus, ohne Hinweis`, async () => {
    assert.deepEqual(await ueberfaellig(23.98, alt), [1, 0, 0, 0]);
  });
  for (const stunden of [24.02, 72]) {
    test(`Später senden: ${was}, ${stunden} Stunden überfällig – nicht gesendet, der Entwurf bleibt, genau ein Hinweis`, async () => {
      assert.deepEqual(await ueberfaellig(stunden, alt), [0, 1, 1, 0]);
    });
  }
}

// Thunderbird endete, nachdem die Mail im Postausgang lag und bevor Entwurf und Auftrag weg waren
const imPostausgang = async (stunden, alt = false) => {
  const w = alt ? werkstatt() : await geplant({}, stunden * STUNDE);
  if (alt) {
    w.SendLater.saveProof({ ids: ["alt@x"], told: [], altPending: [] });
    altEntwurf(w, "alt@x", Date.now() - stunden * STUNDE);
  }
  // echte Prüfung des Postausgangs; laeuft: Thunderbird sendet ihn gerade
  w.mail = w.postausgang.lege(alt ? "alt@x" : "fertig@x", FERTIG);
  w.mail.orFlags = f => { w.mail.flags |= f; };
  w.SendLater.queueRaw = w.SendLater.echtQueueRaw;
  w.SendLater.findById = async () => null;
  w.hoerer = [];
  w.dienst = { laeuft: false, get sendingMessages() { return this.laeuft; }, addListener: l => w.hoerer.push(l), removeListener: l => w.hoerer.splice(w.hoerer.indexOf(l), 1) };
  w.context.Cc["@mozilla.org/messengercompose/sendlater;1"].getService = () => w.dienst;
  return w;
};
const bilanz = w => [w.postausgang.mails.length, w.entwuerfe.mails.length, w.hinweise.length, w.SendLater.jobs.size];
for (const alt of [false, true]) {
  const art = alt ? " (frühere Fassung)" : "";
  test(`Später senden: liegt schon im Postausgang, 1 Stunde überfällig${art} – keine zweite Kopie, kein Hinweis „nicht gesendet“, Entwurf weg`, async () => {
    const w = await imPostausgang(1, alt);
    await w.SendLater.check(true);
    await w.SendLater.check(true);
    assert.deepEqual(bilanz(w), [1, 0, 0, 0]);
  });
  test(`Später senden: liegt schon im Postausgang, 72 Stunden überfällig${art} – kommt dort heraus, der Entwurf bleibt, genau ein Hinweis`, async () => {
    const w = await imPostausgang(72, alt);
    const fremd = w.postausgang.lege("fremd@x", FERTIG);
    await w.SendLater.check(true);
    await w.SendLater.check(true);
    assert.deepEqual([w.postausgang.mails, ...bilanz(w).slice(1)], [[fremd], 1, 1, 0]);
  });
  test(`Später senden: überfällige Mail im Postausgang, Thunderbird sendet ihn gerade${art} – nichts anfassen; gesendet: Entwurf weg ohne Hinweis, gescheitert: heraus, Entwurf bleibt mit Hinweis`, async () => {
    for (const gesendet of [true, false]) {
      const w = await imPostausgang(72, alt);
      w.dienst.laeuft = true;
      await w.SendLater.check(true);
      assert.deepEqual(bilanz(w), [1, 1, 0, alt ? 0 : 1]);
      w.dienst.laeuft = false;
      if (gesendet) {
        w.postausgang.mails.length = 0;
      }
      await w.SendLater.check(true);
      await w.SendLater.check(true);
      assert.deepEqual(bilanz(w), gesendet ? [0, 0, 0, 0] : [0, 1, 1, 0]);
    }
  });
}

test("Später senden: überfällige Mail im Postausgang gerade nicht zu löschen – sie wird zurückgehalten, die nächste Runde nimmt sie heraus, dann erst der Hinweis", async () => {
  const w = await imPostausgang(72);
  const loesche = w.postausgang.deleteMessages;
  w.postausgang.deleteMessages = () => {};
  await w.SendLater.check(true);
  assert.deepEqual([w.mail.flags & 0x800, ...bilanz(w)], [0x800, 1, 1, 0, 1]);
  w.postausgang.deleteMessages = loesche;
  await w.SendLater.check(true);
  await w.SendLater.check(true);
  assert.deepEqual(bilanz(w), [0, 1, 1, 0]);
});

test("Später senden: überfällige Mail im Postausgang, Server der Entwürfe nicht erreichbar oder kein Netz – sie kommt trotzdem sofort heraus; der Hinweis folgt mit frischem Stand", async () => {
  for (const netz of [true, false]) {
    const w = await imPostausgang(72);
    w.entwuerfe.server.type = "imap";
    w.SendLater.refresh = async () => false;
    w.context.Services.io.offline = !netz;
    await w.SendLater.check(true);
    assert.deepEqual(bilanz(w), [0, 1, 0, 1]);
    w.SendLater.refresh = async () => true;
    w.context.Services.io.offline = false;
    await w.SendLater.check(true);
    await w.SendLater.check(true);
    assert.deepEqual(bilanz(w), [0, 1, 1, 0]);
  }
});

test("Später senden: Index des Postausgangs fehlt zu Beginn der Runde, eine überfällige Mail liegt darin, ihr Server ist nicht erreichbar – eine andere fällige Mail geht allein hinaus", async () => {
  const w = await imPostausgang(72);
  w.entwuerfe.server.type = "imap";
  let erreichbar = false;
  w.SendLater.refresh = async f => f != w.entwuerfe || erreichbar;
  // zweite Mail, eben fällig, Entwurf in einem lokalen Ordner
  const at = Date.now() - 1000;
  const { messageKey: key } = w.lokal.lege("b@x", "Entwurf", { "x-halo-scheduled": `${at} plan-b` });
  await w.SendLater.saveJob({ ...w.job, id: "plan-b", at, messageId: "b@x", folder: "lokal", key }, FERTIG.replace("fertig@x", "b-fertig@x"));
  w.context.MailServices.folderLookup.getFolderForURL = u => ({ entwuerfe: w.entwuerfe, lokal: w.lokal })[u] || null;
  // Index erst lesbar, wenn die Runde nach den Entwurfsordnern fragt (bis dahin baut Thunderbird ihn auf)
  const index = w.postausgang.msgDatabase;
  let lesbar = false, vergeblich = 0;
  Object.defineProperty(w.postausgang, "msgDatabase", { get() {
    if (!lesbar) {
      vergeblich++;
      throw new Error("NS_MSG_ERROR_FOLDER_SUMMARY_MISSING");
    }
    return index;
  } });
  w.SendLater.draftFolders = async () => {
    lesbar = true;
    return [w.entwuerfe, w.lokal];
  };
  w.SendLater.queueRaw = async (raw, ziel) => !!ziel.lege(w.SendLater.rawId(raw).slice(1, -1), raw);
  // Thunderbird sendet im Hintergrund alles im Postausgang außer Zurückgehaltenem
  const raus = [];
  w.context.MailServices.accounts.localFoldersServer = { rootFolder: { getFolderWithFlags: () => w.postausgang } };
  w.context.Ci.nsMsgFolderFlags.Queue = 0x800;
  w.dienst.QueryInterface = () => ({ onMessageAdded: ordner => {
    for (const h of ordner.mails.filter(m => !(m.flags & 0x800))) {
      raus.push(h.messageId);
      ordner.mails.splice(ordner.mails.indexOf(h), 1);
    }
  } });
  await w.SendLater.check(true);
  assert.ok(vergeblich > 0);
  assert.deepEqual([raus, w.lokal.mails.length, ...bilanz(w)], [["b-fertig@x"], 0, 0, 1, 0, 1]);
  // Server wieder da: ein Hinweis, der Entwurf bleibt
  erreichbar = true;
  await w.SendLater.check(true);
  await w.SendLater.check(true);
  assert.deepEqual([raus, ...bilanz(w)], [["b-fertig@x"], 0, 1, 1, 0]);
});

// Entwurf aus einer früheren Fassung, 72 Stunden überfällig, liegt schon im Postausgang; Entwürfe auf einem IMAP-Server,
// der nicht antwortet. erfasst: Nachweis liegt vor, sonst ist der Ordner nach dem Update noch zu erfassen
const altOhneServer = async ({ erfasst = true, stunden = 72, absender = "Halo <halo@example.invalid>" } = {}) => {
  const w = await imPostausgang(stunden, true);
  w.SendLater.ownAddresses = () => new Set(["halo@example.invalid"]);
  w.SendLater.saveProof({ ids: erfasst ? ["alt@x"] : [], told: [], altPending: erfasst ? [] : "all" });
  w.entwuerfe.mails[0].author = absender;
  w.entwuerfe.server.type = "imap";
  w.erreichbar = false;
  w.SendLater.refresh = async f => f != w.entwuerfe || w.erreichbar;
  // Thunderbird sendet im Hintergrund alles im Postausgang außer Zurückgehaltenem
  w.raus = [];
  w.sende = () => {
    for (const h of w.postausgang.mails.filter(m => !(m.flags & 0x800))) {
      w.raus.push(h.messageId);
      w.postausgang.mails.splice(w.postausgang.mails.indexOf(h), 1);
    }
  };
  w.context.MailServices.accounts.localFoldersServer = { rootFolder: { getFolderWithFlags: () => w.postausgang } };
  w.context.Ci.nsMsgFolderFlags.Queue = 0x800;
  w.dienst.QueryInterface = () => ({ onMessageAdded: w.sende });
  return w;
};

for (const erfasst of [true, false]) {
  const art = erfasst ? "mit Nachweis" : "Ordner noch nicht erfasst";
  test(`Später senden: überfälliger Entwurf einer früheren Fassung (${art}) im Postausgang, sein Server nicht erreichbar – eine andere fällige Mail geht allein hinaus; danach heraus, Entwurf bleibt, ein Hinweis`, async () => {
    const w = await altOhneServer({ erfasst });
    const at = Date.now() - 1000;
    const { messageKey: key } = w.lokal.lege("b@x", "Entwurf", { "x-halo-scheduled": `${at} plan-b` });
    await w.SendLater.saveJob({ id: "plan-b", at, messageId: "b@x", folder: "lokal", key }, FERTIG.replace("fertig@x", "b-fertig@x"));
    w.context.MailServices.folderLookup.getFolderForURL = u => ({ entwuerfe: w.entwuerfe, lokal: w.lokal })[u] || null;
    w.SendLater.draftFolders = async () => [w.entwuerfe, w.lokal];
    w.SendLater.queueRaw = async (raw, ziel) => !!ziel.lege(w.SendLater.rawId(raw).slice(1, -1), raw);
    await w.SendLater.check(true);
    // ohne frischen Stand nur zurückgehalten: vielleicht ist sie das einzige Exemplar
    assert.deepEqual([w.raus, w.postausgang.mails, w.entwuerfe.mails.length, w.hinweise.length], [["b-fertig@x"], [w.mail], 1, 0]);
    w.erreichbar = true;
    await w.SendLater.check(true);
    await w.SendLater.check(true);
    assert.deepEqual([w.raus, ...bilanz(w)], [["b-fertig@x"], 0, 1, 1, 0]);
  });
  test(`Später senden: dasselbe ohne Netz (${art}) – zurückgehalten, wieder verbunden geht sie nicht hinaus`, async () => {
    const w = await altOhneServer({ erfasst });
    w.context.Services.io.offline = true;
    await w.SendLater.check(true);
    w.sende();
    assert.deepEqual([w.raus, ...bilanz(w)], [[], 1, 1, 0, 0]);
    w.context.Services.io.offline = false;
    w.erreichbar = true;
    await w.SendLater.check(true);
    await w.SendLater.check(true);
    assert.deepEqual([w.raus, ...bilanz(w)], [[], 0, 1, 1, 0]);
  });
}

test("Später senden: überfälliger Entwurf einer früheren Fassung im Postausgang, der Entwurf fehlt am Server schon – die Mail bleibt zurückgehalten im Postausgang, nichts geht verloren", async () => {
  const w = await altOhneServer();
  await w.SendLater.check(true);
  w.erreichbar = true;
  w.entwuerfe.mails.length = 0; // der Abruf zeigt: am Server schon gelöscht
  await w.SendLater.check(true);
  w.sende();
  assert.deepEqual([w.raus, w.postausgang.mails], [[], [w.mail]]);
});

test("Später senden: überfälliger Entwurf einer früheren Fassung in einem lokalen Ordner, Mail im Postausgang, kein Netz – kommt sofort heraus, der Entwurf bleibt", async () => {
  const w = await altOhneServer();
  w.entwuerfe.server.type = "none";
  w.context.Services.io.offline = true;
  await w.SendLater.check(true);
  assert.deepEqual(bilanz(w), [0, 1, 0, 0]);
});

test("Später senden: überfälliger Entwurf einer früheren Fassung, Server nicht erreichbar, Thunderbird sendet den Postausgang gerade – nichts anfassen; gesendet: Entwurf weg ohne Hinweis", async () => {
  const w = await altOhneServer();
  w.dienst.laeuft = true;
  await w.SendLater.check(true);
  assert.deepEqual([w.mail.flags, ...bilanz(w)], [0, 1, 1, 0, 0]);
  w.dienst.laeuft = false;
  w.sende();
  w.erreichbar = true;
  await w.SendLater.check(true);
  await w.SendLater.check(true);
  assert.deepEqual(bilanz(w), [0, 0, 0, 0]);
});

test("Später senden: Entwurfsserver nicht erreichbar – im Postausgang bleibt alles andere unberührt: fremde Mail, selbst Zurückgehaltenes, noch keine 24 Stunden überfällig, fremder Absender, ohne Nachweis", async () => {
  const faelle = [
    [{}, w => { w.mail.messageId = "fremd@x"; }, 0],
    [{}, w => { w.mail.flags = 0x800; }, 0x800],
    [{ stunden: 23.9 }, () => {}, 0],
    [{ erfasst: false, absender: "Eva <eva@example.invalid>" }, () => {}, 0],
    [{}, w => w.SendLater.saveProof({ ids: [], told: [], altPending: [] }), 0],
    [{ erfasst: false }, w => w.SendLater.saveProof({ ids: [], told: ["alt@x"], altPending: "all" }), 0],
  ];
  for (const [i, [lage, aendern, flags]] of faelle.entries()) {
    const w = await altOhneServer(lage);
    aendern(w);
    await w.SendLater.check(true);
    assert.deepEqual([w.postausgang.mails, w.mail.flags, w.mail.getStringProperty("haloRecall"), w.entwuerfe.mails.length], [[w.mail], flags, "", 1], `Fall ${i}`);
  }
});

// Entfernt und neu installiert: Ablage und Entwürfe liegen noch im Profil
const neuInstalliert = async (w, grund) => {
  w.neustart();
  w.context.Services.wm.getMostRecentWindow = () => null;
  vm.runInContext(`enhancer = { restorers: [], countScheduled() {} }; extensionStartupReason = "${grund}";`, w.context);
  w.SendLater.start();
  clearTimeout(w.SendLater.retry);
  w.SendLater.retry = null;
};
for (const [fall, vorher] of [["überfällig", STUNDE], ["Sendezeit noch nicht da", -STUNDE]]) {
  test(`Später senden: nach Entfernen und Neuinstallation (${fall}) geht ein alter Auftrag nie hinaus, auch nach einem Neustart vor der ersten Runde: Entwurf bleibt, ein Hinweis`, async () => {
    const w = await geplant({}, vorher);
    await w.SendLater.saveJob(w.job);
    await neuInstalliert(w, "ADDON_INSTALL");
    await neuInstalliert(w, "APP_STARTUP");
    await w.SendLater.check(true);
    uhrVor(w.context, 2 * STUNDE);
    await w.SendLater.check(true);
    assert.deepEqual([w.gesendet.length, w.entwuerfe.mails.length, w.hinweise.length, w.SendLater.jobs.size], [0, 1, 1, 0]);
  });
}

test("Später senden: nach der Neuinstallation liegt ein alter Auftrag schon im Postausgang – kommt heraus, Entwurf bleibt, ein Hinweis", async () => {
  const w = await imPostausgang(1);
  await w.SendLater.saveJob(w.job);
  await neuInstalliert(w, "ADDON_INSTALL");
  await w.SendLater.check(true);
  await w.SendLater.check(true);
  assert.deepEqual(bilanz(w), [0, 1, 1, 0]);
});

// dasselbe für Entwürfe aus früheren Fassungen: nach der Neuinstallation ist ihr Nachweis leer
const altNeuInstalliert = async lage => {
  const w = await altOhneServer(lage);
  await neuInstalliert(w, "ADDON_INSTALL");
  await neuInstalliert(w, "APP_STARTUP");
  return w;
};
const NICHT_GESENDET = "“(no subject)” was not sent. It is in Drafts: open it and send it again.";
const IM_POSTAUSGANG = "A scheduled message was not sent. It is in the Outbox and will not be sent automatically.";

for (const stunden of [1, 72]) {
  test(`Später senden: nach der Neuinstallation liegt ein ${stunden} Stunden überfälliger Entwurf einer früheren Fassung schon im Postausgang – geht nie hinaus, Entwurf bleibt, ein Hinweis`, async () => {
    for (const lage of ["erreichbar", "Server weg", "kein Netz", "lokaler Ordner"]) {
      const w = await altNeuInstalliert({ stunden });
      w.erreichbar = ["erreichbar", "lokaler Ordner"].includes(lage);
      w.context.Services.io.offline = lage == "kein Netz";
      if (lage == "lokaler Ordner") {
        w.entwuerfe.server.type = "none";
      }
      await w.SendLater.check(true);
      w.sende();
      if (!w.erreichbar) {
        assert.deepEqual([w.raus, ...bilanz(w)], [[], 1, 1, 0, 0], lage);
        await w.SendLater.check(); // ohne frischen Stand weiter zurückgehalten, noch kein Hinweis
        assert.deepEqual([w.raus, ...bilanz(w)], [[], 1, 1, 0, 0], lage);
      }
      w.erreichbar = true;
      w.context.Services.io.offline = false;
      await w.SendLater.check(true);
      await w.SendLater.check(true);
      w.sende();
      assert.deepEqual([w.raus, ...bilanz(w), w.hinweise[0]], [[], 0, 1, 1, 0, NICHT_GESENDET], lage);
    }
  });
}

test("Später senden: nach der Neuinstallation wird der Postausgang gerade gesendet – nichts anfassen, kein Hinweis; gesendet: kein Hinweis „nicht gesendet“, gescheitert: heraus mit Hinweis", async () => {
  for (const gesendet of [true, false]) {
    const w = await altNeuInstalliert();
    w.erreichbar = w.dienst.laeuft = true;
    await w.SendLater.check(true);
    assert.deepEqual([w.mail.flags, ...bilanz(w)], [0, 1, 1, 0, 0]);
    w.dienst.laeuft = false;
    if (gesendet) {
      w.sende();
    }
    await w.SendLater.check(true);
    await w.SendLater.check(true);
    assert.deepEqual([w.raus, ...bilanz(w)], gesendet ? [["alt@x"], 0, 1, 0, 0] : [[], 0, 1, 1, 0]);
  }
});

test("Später senden: nach der Neuinstallation bleibt im Postausgang alles andere unberührt: fremde Mail, selbst Zurückgehaltenes, fremder Absender, schon Gemeldetes, Entwurf ohne Sendezeit", async () => {
  const faelle = [
    w => { w.mail.messageId = "fremd@x"; },
    w => { w.mail.flags = 0x800; },
    w => { w.entwuerfe.mails[0].author = "Eva <eva@example.invalid>"; },
    w => w.SendLater.saveProof({ ...w.SendLater.proof(), told: ["alt@x"] }),
    w => w.entwuerfe.mails[0].setStringProperty("x-halo-send-at", ""),
  ];
  for (const erreichbar of [true, false]) {
    for (const [i, aendern] of faelle.entries()) {
      const w = await altNeuInstalliert();
      w.erreichbar = erreichbar;
      aendern(w);
      const { flags } = w.mail;
      await w.SendLater.check(true);
      await w.SendLater.check(true);
      assert.deepEqual([w.postausgang.mails, w.mail.flags, w.mail.getStringProperty("haloRecall"), w.entwuerfe.mails.length], [[w.mail], flags, "", 1], `Fall ${i}, ${erreichbar}`);
    }
  }
});

for (const neu of [false, true]) {
  test(`Später senden: zurückgehaltene Mail, ihr Entwurf fehlt mit frischem Stand (${neu ? "nach der Neuinstallation" : "mit Nachweis"}) – sie bleibt im Postausgang, genau ein Hinweis, auch nach einem Neustart`, async () => {
    const w = neu ? await altNeuInstalliert() : await altOhneServer();
    await w.SendLater.check(true);
    w.entwuerfe.mails.length = 0;
    await w.SendLater.check(true); // Server nicht erreichbar: leerer Ordner zählt nicht
    assert.deepEqual([w.postausgang.mails, w.hinweise.length], [[w.mail], 0]);
    w.erreichbar = true;
    uhrVor(w.context, 11 * 60 * 1000);
    await w.SendLater.check(); // gewöhnliche Runde: ruft den Ordner dafür selbst ab
    w.neustart();
    await w.SendLater.check(true);
    w.sende();
    assert.deepEqual([w.raus, w.postausgang.mails, w.hinweise], [[], [w.mail], [IM_POSTAUSGANG]]);
  });
}

// „Senden“ im Postausgang durch den Nutzer: wie nsMsgSendLater (SendUnsentMessages) geht alles hinaus, auch
// Zurückgehaltenes. Geglückt: Mail aus dem Postausgang, dann Fortschritt 100/0; gescheitert: Fehler, die Mail bleibt.
// Danach in beiden Fällen Fortschritt 100/100
const nutzerSendet = (w, geglueckt = true) => {
  const melde = (was, ...werte) => [...w.hoerer].forEach(l => l[was](...werte));
  const alle = [...w.postausgang.mails];
  w.dienst.laeuft = true;
  melde("onStartSending", alle.length);
  for (const [i, h] of alle.entries()) {
    melde("onMessageStartSending", i + 1, alle.length, h, null);
    if (geglueckt) {
      w.raus.push(h.messageId);
      w.postausgang.mails.splice(w.postausgang.mails.indexOf(h), 1);
      melde("onMessageSendProgress", i + 1, alle.length, 100, 0);
    } else {
      melde("onMessageSendError", i + 1, h, 0x80004005, null);
    }
    melde("onMessageSendProgress", i + 1, alle.length, 100, 100);
  }
  w.dienst.laeuft = false;
  melde("onStopSending", 0, null, alle.length, geglueckt ? alle.length : 0);
};
// Thunderbird beendet und neu gestartet: auch alles nur im Speicher Gemerkte ist weg
const neuGestartet = async w => {
  w.SendLater.recalled.clear();
  w.SendLater.sentNow?.clear();
  w.SendLater.sentUnsorted?.clear();
  w.SendLater.plannedIds?.clear();
  await neuInstalliert(w, "APP_STARTUP");
};
const vomNutzer = {
  "mit Nachweis": async () => {
    const w = await altOhneServer();
    await neuGestartet(w);
    return w;
  },
  "nach der Neuinstallation": () => altNeuInstalliert(),
  "Auftrag, nicht zu löschen": async () => {
    const w = await altOhneServer();
    w.SendLater.saveProof({ ids: [], told: [], altPending: [] });
    w.postausgang.mails.length = w.entwuerfe.mails.length = 0;
    const at = Date.now() - 72 * STUNDE;
    const { messageKey: key } = w.entwuerfe.lege("b@x", "Entwurf", { "x-halo-scheduled": `${at} plan-b` });
    await w.SendLater.saveJob({ id: "plan-b", at, messageId: "b@x", folder: "entwuerfe", key }, FERTIG);
    w.mail = w.postausgang.lege("fertig@x", FERTIG);
    w.mail.orFlags = f => { w.mail.flags |= f; };
    const loesche = w.postausgang.deleteMessages;
    w.postausgang.deleteMessages = () => {};
    w.loeschbar = () => { w.postausgang.deleteMessages = loesche; };
    await neuGestartet(w);
    return w;
  },
};
for (const [art, aufbau] of Object.entries(vomNutzer)) {
  // nach einer Neuinstallation bleibt der Entwurf liegen (wie beim laufenden Senden), sonst ist er mit dem Senden erledigt
  const entwuerfe = art == "nach der Neuinstallation" ? 1 : 0;
  for (const neustart of [false, true]) {
    test(`Später senden: zurückgehaltene Mail (${art}) vom Nutzer selbst im Postausgang gesendet${neustart ? ", danach Neustart" : ""} – kein Hinweis „nicht gesendet“, kein zweites Senden`, async () => {
      const w = await aufbau();
      await w.SendLater.check(true);
      assert.deepEqual([w.mail.flags & 0x800, w.postausgang.mails.length, w.hinweise], [0x800, 1, []]);
      nutzerSendet(w);
      if (neustart) {
        await neuGestartet(w);
      }
      await w.SendLater.check(true); // Server noch nicht erreichbar
      w.erreichbar = true;
      await w.SendLater.check(true);
      await w.SendLater.check(true);
      w.sende();
      assert.deepEqual([w.raus, w.hinweise, w.entwuerfe.mails.length, w.SendLater.jobs.size], [[w.mail.messageId], [], entwuerfe, 0]);
    });
  }
  test(`Später senden: zurückgehaltene Mail (${art}), das Senden durch den Nutzer scheitert oder er löscht sie dort – nicht gesendet, Entwurf bleibt, genau ein Hinweis`, async () => {
    for (const loescht of [false, true]) {
      const w = await aufbau();
      await w.SendLater.check(true);
      nutzerSendet(w, false);
      w.loeschbar?.();
      if (loescht) {
        w.postausgang.mails.length = 0;
      }
      w.erreichbar = true;
      await w.SendLater.check(true);
      await w.SendLater.check(true);
      w.sende();
      assert.deepEqual([w.raus, w.entwuerfe.mails.length, w.hinweise.length, w.postausgang.mails.length], [[], 1, 1, 0], `gelöscht: ${loescht}`);
    }
  });
}

test("Später senden: zurückgehaltene Mail eines Auftrags vom Nutzer gesendet, dann Konto samt Entwurf entfernt – kein geretteter Entwurf, kein Hinweis", async () => {
  const w = await vomNutzer["Auftrag, nicht zu löschen"]();
  await w.SendLater.check(true);
  nutzerSendet(w);
  await neuGestartet(w);
  w.SendLater.queueRaw = async (raw, ziel) => !!ziel.lege("gerettet@x", raw);
  w.erreichbar = true;
  w.kontoWeg();
  await w.SendLater.check(true);
  await w.SendLater.check(true);
  assert.deepEqual([w.lokal.mails.length, w.hinweise, w.SendLater.jobs.size, w.dateien.size], [0, [], 0, 0]);
});

test("Später senden: gemerkt wird über den Neustart nur Zurückgehaltenes, keine anderen Mails des Nutzers; beim Abbau wird der Beobachter abgemeldet", async () => {
  const w = await vomNutzer["mit Nachweis"]();
  w.postausgang.lege("fremd@x", FERTIG);
  await w.SendLater.check(true);
  nutzerSendet(w);
  assert.deepEqual(JSON.parse(w.context.Services.prefs.getStringPref("extensions.mailcards.sendLaterSent")), ["alt@x"]);
  assert.equal(w.hoerer.length, 1);
  vm.runInContext("enhancer.restorers.forEach(f => f())", w.context);
  assert.equal(w.hoerer.length, 0);
});

// Weniger als 24 Stunden überfällig: nicht zurückgehalten, liegt schon im Postausgang (Thunderbird endete vor dem
// Löschen von Entwurf und Auftrag), der Server der Entwürfe ist nicht erreichbar
const kurzUeberfaellig = {
  Auftrag: async () => {
    const w = await altOhneServer({ stunden: 1 });
    w.SendLater.saveProof({ ids: [], told: [], altPending: [] });
    w.postausgang.mails.length = w.entwuerfe.mails.length = 0;
    const at = Date.now() - STUNDE;
    const { messageKey: key } = w.entwuerfe.lege("b@x", "Entwurf", { "x-halo-scheduled": `${at} plan-b` });
    await w.SendLater.saveJob({ id: "plan-b", at, messageId: "b@x", folder: "entwuerfe", key }, FERTIG);
    w.mail = w.postausgang.lege("fertig@x", FERTIG);
    w.mail.orFlags = f => { w.mail.flags |= f; };
    return w;
  },
  "frühere Fassung mit Nachweis": () => altOhneServer({ stunden: 1 }),
  "frühere Fassung, Ordner noch nicht erfasst": () => altOhneServer({ stunden: 1, erfasst: false }),
};
for (const [art, aufbau] of Object.entries(kurzUeberfaellig)) {
  const bereit = async () => {
    const w = await aufbau();
    // wie queueRaw: liegt sie schon im Postausgang, keine zweite; sonst ablegen
    w.SendLater.queueRaw = async (raw, ziel) => {
      const id = w.SendLater.rawId(raw).slice(1, -1) || "alt@x"; // (Entwurf im Test ohne Kopfteil)
      return ziel.mails.some(h => h.messageId == id) || !!ziel.lege(id, raw);
    };
    await neuGestartet(w);
    return w;
  };
  for (const [wann, runde, neustart, spaeter] of [
    ["nach der ersten Runde", true, false, 0], ["nach der ersten Runde, danach Neustart", true, true, 0],
    ["gleich nach dem Start, danach Neustart", false, true, 0], ["danach Neustart, Server erst nach über 24 Stunden wieder da", true, true, 30],
  ]) {
    test(`Später senden: 1 Stunde überfällig, schon im Postausgang, Entwurfsserver nicht erreichbar (${art}), vom Nutzer selbst gesendet (${wann}) – geht kein zweites Mal hinaus, kein Hinweis, Entwurf weg`, async () => {
      const w = await bereit();
      if (runde) {
        await w.SendLater.check(true);
      }
      assert.deepEqual([w.mail.flags & 0x800, w.postausgang.mails.length, w.hinweise], [0, 1, []]);
      nutzerSendet(w);
      if (neustart) {
        await new Promise(r => setTimeout(r, 20)); // (Merken vor der ersten Runde liest erst die Auftragsdateien)
        await neuGestartet(w);
      }
      await w.SendLater.check(true); // Server noch nicht erreichbar
      if (spaeter) {
        uhrVor(w.context, spaeter * STUNDE);
      }
      w.erreichbar = true;
      await w.SendLater.check(true);
      w.sende();
      await w.SendLater.check(true);
      w.sende();
      assert.deepEqual([w.raus, w.hinweise, w.entwuerfe.mails.length, w.SendLater.jobs.size], [[w.mail.messageId], [], 0, 0]);
    });
  }
  test(`Später senden: 1 Stunde überfällig, schon im Postausgang, Entwurfsserver nicht erreichbar (${art}), das Senden durch den Nutzer scheitert oder er löscht sie dort – geht später genau einmal hinaus`, async () => {
    for (const loescht of [false, true]) {
      const w = await bereit();
      await w.SendLater.check(true);
      nutzerSendet(w, false);
      if (loescht) {
        w.postausgang.mails.length = 0;
      }
      await neuGestartet(w);
      w.erreichbar = true;
      await w.SendLater.check(true);
      w.sende();
      await w.SendLater.check(true);
      w.sende();
      assert.deepEqual([w.raus, w.hinweise, w.entwuerfe.mails.length], [[w.mail.messageId], [], 0], `gelöscht: ${loescht}`);
    }
  });
}

test("Später senden: planmäßig gesendete und fremde Mails kommen nicht in die dauerhafte Liste der gesendeten", async () => {
  const w = await kurzUeberfaellig.Auftrag();
  await neuGestartet(w);
  w.erreichbar = true;
  await w.SendLater.check(true); // Entwurf und Auftrag weg, die Mail liegt noch im Postausgang
  w.postausgang.lege("fremd@x", FERTIG);
  nutzerSendet(w);
  await w.SendLater.check(true);
  assert.deepEqual([w.raus, w.context.Services.prefs.getStringPref("extensions.mailcards.sendLaterSent", "[]")], [["fertig@x", "fremd@x"], "[]"]);
});

// „Senden“ durch den Nutzer glückt, aber Thunderbirds Löschen im Postausgang scheitert (DeleteCurrentMessage, das Ergebnis
// übergeht es): Fortschritt 100/0 kommt trotzdem, die gesendete Mail liegt weiter dort
const gesendetBleibtLiegen = w => {
  const melde = (was, ...werte) => [...w.hoerer].forEach(l => l[was](...werte));
  w.dienst.laeuft = true;
  melde("onMessageStartSending", 1, 1, w.mail, null);
  w.raus.push(w.mail.messageId);
  melde("onMessageSendProgress", 1, 1, 100, 0);
  melde("onMessageSendProgress", 1, 1, 100, 100);
  w.dienst.laeuft = false;
  melde("onStopSending", 0, null, 1, 1);
};
for (const [art, aufbau] of [...Object.entries(vomNutzer), ...Object.entries(kurzUeberfaellig)]) {
  const entwuerfe = art == "nach der Neuinstallation" ? 1 : 0; // (wie oben)
  for (const [neustart, fest] of [[false, false], [true, false], [false, true], [true, true]]) {
    test(`Später senden: vom Nutzer gesendet, bleibt aber im Postausgang liegen (${art}${neustart ? ", danach Neustart" : ""}${fest ? ", weiter nicht zu löschen" : ""}) – kein zweites Mal, kein Hinweis „nicht gesendet“, ${fest ? "zurückgehalten" : "dort weg"}`, async () => {
      const w = await aufbau();
      w.SendLater.queueRaw = async (raw, ziel) => { // (wie oben: keine zweite, wenn sie schon dort liegt)
        const id = w.SendLater.rawId(raw).slice(1, -1) || "alt@x";
        return ziel.mails.some(h => h.messageId == id) || !!ziel.lege(id, raw);
      };
      await neuGestartet(w);
      await w.SendLater.check(true);
      gesendetBleibtLiegen(w);
      w.loeschbar?.();
      const loesche = w.postausgang.deleteMessages;
      if (fest) {
        w.postausgang.deleteMessages = () => {};
      }
      if (neustart) {
        await new Promise(r => setTimeout(r, 20));
        await neuGestartet(w);
      }
      await w.SendLater.check(true); // Server noch nicht erreichbar
      w.sende();
      w.erreichbar = true;
      for (let i = 0; i < 2; i++) {
        await w.SendLater.check(true);
        w.sende();
      }
      const stand = () => [w.raus, w.hinweise, w.entwuerfe.mails.length, w.SendLater.jobs.size, w.postausgang.mails.length];
      assert.deepEqual(stand(), [[w.mail.messageId], [], entwuerfe, 0, fest ? 1 : 0]);
      w.postausgang.deleteMessages = loesche;
      await w.SendLater.check(true); // wieder zu löschen
      assert.deepEqual(stand(), [[w.mail.messageId], [], entwuerfe, 0, 0]);
    });
  }
}

test("Später senden: gesendete Mail bleibt im Postausgang liegen – eine andere mit derselben Message-ID wird nur zurückgehalten, nie gelöscht; eine fremde geht wie gewohnt hinaus", async () => {
  const w = await vomNutzer["mit Nachweis"]();
  await w.SendLater.check(true);
  gesendetBleibtLiegen(w);
  const andere = w.postausgang.lege("alt@x", "anderer Text"), fremd = w.postausgang.lege("fremd@x", FERTIG);
  andere.orFlags = f => { andere.flags |= f; };
  w.erreichbar = true;
  await w.SendLater.check(true);
  await w.SendLater.check(true);
  assert.deepEqual(w.postausgang.mails.map(h => [h.messageId, h.raw, h.flags]), [["alt@x", "anderer Text", 0x800]]);
  assert.deepEqual([w.raus, fremd.flags, w.hinweise], [["alt@x", "fremd@x"], 0, []]);
});

for (const neustart of [false, true]) {
  test(`Später senden: geplante Mail vom Nutzer aus dem Postausgang gesendet, ihr Entwurf am Server ersetzt${neustart ? ", danach Neustart" : ""} – kein Hinweis „nicht gesendet“, der neue Entwurf bleibt, der Auftrag ist erledigt; nicht gesendet: ein Hinweis`, async () => {
    for (const gesendet of [true, false]) {
      const w = await kurzUeberfaellig.Auftrag();
      await neuGestartet(w);
      await w.SendLater.check(true);
      nutzerSendet(w, gesendet);
      w.postausgang.mails.length = 0;
      const [alt] = w.entwuerfe.mails.splice(0);
      w.entwuerfe.lege("b@x", "neuer Text", { "x-halo-scheduled": alt.getStringProperty("x-halo-scheduled") });
      if (neustart) {
        await neuGestartet(w);
      }
      w.erreichbar = true;
      await w.SendLater.check(true);
      await w.SendLater.check(true);
      w.sende();
      assert.deepEqual([w.raus, w.hinweise.length, w.entwuerfe.mails.map(h => h.raw), w.SendLater.jobs.size], [gesendet ? ["fertig@x"] : [], gesendet ? 0 : 1, ["neuer Text"], 0], `gesendet: ${gesendet}`);
    }
  });
}

// Der geplante Entwurf wurde am Server ersetzt, die Mail mit dem alten Text liegt noch ungesendet im Postausgang: erst
// dort heraus, dann der Hinweis. Kommt sie nicht heraus (Senden läuft, nicht zu löschen), noch kein „nicht gesendet“
const ersetztImPostausgang = async () => {
  const w = await kurzUeberfaellig.Auftrag();
  await neuGestartet(w);
  await w.SendLater.check(true);
  const [alt] = w.entwuerfe.mails.splice(0);
  w.entwuerfe.lege("b@x", "neuer Text", { "x-halo-scheduled": alt.getStringProperty("x-halo-scheduled") });
  w.erreichbar = true;
  w.bild = () => [w.raus, w.hinweise.length, w.postausgang.mails.length, w.entwuerfe.mails.map(h => h.raw), w.SendLater.jobs.size];
  return w;
};
test("Später senden: 1 Stunde überfällig, ungesendet im Postausgang, Entwurf am Server ersetzt – die alte Fassung kommt dort heraus und geht nie hinaus, der neue Entwurf bleibt, ein Hinweis", async () => {
  const w = await ersetztImPostausgang();
  w.postausgang.lege("fremd@x", FERTIG);
  await w.SendLater.check(true);
  assert.deepEqual(w.postausgang.mails.map(h => h.messageId), ["fremd@x"]);
  w.sende();
  await w.SendLater.check(true);
  assert.deepEqual(w.bild(), [["fremd@x"], 1, 0, ["neuer Text"], 0]);
});
test("Später senden: dasselbe, die alte Fassung lässt sich im Postausgang nicht löschen – zurückgehalten und noch kein Hinweis; wieder zu löschen: heraus, ein Hinweis, auch nach einem Neustart", async () => {
  for (const neustart of [false, true]) {
    const w = await ersetztImPostausgang();
    const loesche = w.postausgang.deleteMessages;
    w.postausgang.deleteMessages = () => {};
    await w.SendLater.check(true);
    await w.SendLater.check(true);
    w.sende();
    assert.deepEqual(w.bild(), [[], 0, 1, ["neuer Text"], 1]);
    if (neustart) {
      await neuGestartet(w);
    }
    w.postausgang.deleteMessages = loesche;
    await w.SendLater.check(true);
    await w.SendLater.check(true);
    w.sende();
    assert.deepEqual(w.bild(), [[], 1, 0, ["neuer Text"], 0]);
  }
});
test("Später senden: dasselbe, Thunderbird sendet den Postausgang gerade – nichts anfassen; gesendet: kein Hinweis, gescheitert: heraus mit Hinweis", async () => {
  for (const gesendet of [true, false]) {
    const w = await ersetztImPostausgang();
    w.dienst.laeuft = true;
    await w.SendLater.check(true);
    assert.deepEqual([w.mail.flags, ...w.bild()], [0, [], 0, 1, ["neuer Text"], 1]);
    nutzerSendet(w, gesendet);
    await w.SendLater.check(true);
    await w.SendLater.check(true);
    w.sende();
    assert.deepEqual(w.bild(), [gesendet ? ["fertig@x"] : [], gesendet ? 0 : 1, 0, ["neuer Text"], 0], `gesendet: ${gesendet}`);
  }
});

test("Später senden: 1 Stunde überfällig, ungesendet im Postausgang, Entwurf am Server gelöscht – abgesagt: die Mail kommt dort heraus und geht nie hinaus; kein frischer Stand: nichts anfassen", async () => {
  const w = await ersetztImPostausgang();
  const [neu] = w.entwuerfe.mails.splice(0);
  w.erreichbar = false;
  await w.SendLater.check(true);
  assert.deepEqual(w.bild(), [[], 0, 1, [], 1]);
  w.erreichbar = true;
  await w.SendLater.check(true);
  w.sende();
  assert.deepEqual([w.bild(), [...w.SendLater.jobs.values()][0].gone], [[[], 0, 0, [], 1], true]);
  w.entwuerfe.mails.push(Object.assign(neu, { messageKey: [...w.SendLater.jobs.values()][0].key })); // der Entwurf ist doch wieder da
  w.SendLater.queueRaw = async (raw, ziel) => !!ziel.lege(w.SendLater.rawId(raw).slice(1, -1), raw);
  await w.SendLater.check(true);
  w.sende();
  assert.deepEqual(w.bild(), [["fertig@x"], 0, 0, [], 0]);
});

// Planmäßig gesendet (Entwurf und Auftrag sind beim Ablegen schon erledigt), aber Thunderbirds Löschen im Postausgang
// scheitert: auch diese Mail darf mit dem nächsten Senden nicht noch einmal hinaus
for (const [art, aufbau] of Object.entries(kurzUeberfaellig).slice(0, 2)) {
  for (const [neustart, fest] of [["", false], ["vor", false], ["nach", false], ["", true], ["nach", true]]) {
    test(`Später senden: planmäßig gesendet, bleibt im Postausgang liegen (${art}${neustart && `, Neustart ${neustart} dem Senden`}${fest ? ", weiter nicht zu löschen" : ""}) – geht kein zweites Mal hinaus, kein Hinweis, ${fest ? "zurückgehalten" : "gleich nach dem Senden weg"}`, async () => {
      const w = await aufbau();
      await neuGestartet(w);
      w.erreichbar = true;
      w.dienst.QueryInterface = () => ({ onMessageAdded() {} }); // (das Senden im Hintergrund kommt erst unten)
      w.SendLater.queueRaw = async () => true; // liegt schon dort
      await w.SendLater.check(true);
      assert.deepEqual([w.entwuerfe.mails.length, w.SendLater.jobs.size, w.postausgang.mails.length], [0, 0, 1]);
      if (neustart == "vor") {
        await neuGestartet(w);
      }
      const loesche = w.postausgang.deleteMessages;
      if (fest) {
        w.postausgang.deleteMessages = () => {};
      }
      gesendetBleibtLiegen(w);
      w.sende(); // noch vor der nächsten Runde
      await pause();
      assert.equal(w.postausgang.mails.length, fest ? 1 : 0);
      if (neustart == "nach") {
        await neuGestartet(w);
      }
      await w.SendLater.check(true);
      w.sende();
      assert.deepEqual([w.raus, w.hinweise, w.postausgang.mails.length], [[w.mail.messageId], [], fest ? 1 : 0]);
      w.postausgang.deleteMessages = loesche;
      await w.SendLater.check(true);
      assert.equal(w.postausgang.mails.length, 0);
    });
  }
}
test("Später senden: planmäßig Abgelegtes wird nur gemerkt, bis es aus dem Postausgang ist; bleibt eine fremde gesendete Mail dort liegen, rührt halo sie nicht an", async () => {
  const w = await kurzUeberfaellig.Auftrag();
  await neuGestartet(w);
  w.erreichbar = true;
  w.dienst.QueryInterface = () => ({ onMessageAdded() {} });
  const liste = () => JSON.parse(w.context.Services.prefs.getStringPref("extensions.mailcards.sendLaterFiled", "[]"));
  await w.SendLater.check(true);
  assert.deepEqual(liste(), ["fertig@x"]);
  await w.SendLater.check(true); // noch nicht gesendet: bleibt gemerkt
  assert.deepEqual(liste(), ["fertig@x"]);
  w.postausgang.mails.length = 0; // vom Nutzer dort gelöscht
  await w.SendLater.check(true);
  assert.deepEqual(liste(), []);
  w.mail = w.postausgang.lege("fremd@x", FERTIG);
  gesendetBleibtLiegen(w);
  await pause();
  await w.SendLater.check(true);
  assert.deepEqual([w.postausgang.mails.length, w.mail.flags, w.mail.getStringProperty("haloRecall")], [1, 0, ""]);
});

// „Senden“ von Hand (Thunderbirds SendUnsentMessages im Hauptfenster, auch nach „online gehen und senden“) nimmt auch
// Zurückgehaltenes mit: eine schon gesendete Mail, die sich noch nicht löschen lässt, ginge damit ein zweites Mal hinaus
const UNGESENDET = "offline.send.unsent_messages";
const fensterDazu = w => {
  w.original = 0;
  w.online = [];
  // wie Thunderbird: alles, auch Zurückgehaltenes
  const alles = () => {
    w.original++;
    for (const h of [...w.postausgang.mails]) {
      w.raus.push(h.messageId);
      w.postausgang.mails.splice(w.postausgang.mails.indexOf(h), 1);
    }
  };
  // (offline.send.unsent_messages: 0 fragen, 1 immer, 2 nie; w.ja: Antwort des Nutzers)
  w.ja = false;
  const shouldSendUnsentMessages = () => w.postausgang.mails.length > 0 && [w.ja, true, false][w.context.Services.prefs.getIntPref(UNGESENDET, 0)];
  w.fenster = { SendUnsentMessages: alles, MailOfflineMgr: { shouldSendUnsentMessages, offlineManager: {
    inProgress: false,
    synchronizeForOffline: (...a) => w.online.push(["sync", ...a]),
    goOnline: (senden, ...rest) => { w.online.push([senden, ...rest]); w.context.Services.io.offline = false; if (senden) { alles(); } },
  } } };
};
const vonHand = async fest => {
  const w = await vomNutzer["mit Nachweis"]();
  await w.SendLater.check(true);
  gesendetBleibtLiegen(w);
  const loesche = w.postausgang.deleteMessages;
  w.postausgang.deleteMessages = () => {};
  await pause();
  assert.equal(w.postausgang.mails.length, 1);
  w.raus.length = 0;
  if (!fest) {
    w.postausgang.deleteMessages = loesche;
  }
  const lege = (id, flags) => {
    const h = w.postausgang.lege(id, FERTIG);
    h.flags = flags;
    h.andFlags = f => { h.flags &= f; };
    h.orFlags = f => { h.flags |= f; };
    return h;
  };
  lege("spaeter@x", 0x800); // vom Nutzer selbst mit „Später senden“ abgelegt
  lege("frei@x", 0);
  fensterDazu(w);
  w.tb = { ...w.fenster, manager: w.fenster.MailOfflineMgr.offlineManager };
  w.abbau = [];
  w.SendLater.hookOutbox(w.fenster, w.abbau);
  const eigenes = w.fenster.SendUnsentMessages;
  w.fenster.SendUnsentMessages = () => {}; // zweiter Durchlauf, auch wenn jemand die Funktion gerade ersetzt hat: nichts doppelt
  w.SendLater.hookOutbox(w.fenster, w.abbau);
  w.fenster.SendUnsentMessages = eigenes;
  assert.equal(w.abbau.length, 1);
  return w;
};
for (const weg of ["Befehl", "online gehen"]) {
  const sende = async w => {
    if (weg == "Befehl") {
      w.fenster.SendUnsentMessages();
    } else {
      w.context.Services.io.offline = true;
      w.fenster.MailOfflineMgr.offlineManager.goOnline(true, false, null);
    }
    await pause();
  };
  test(`Später senden: „Senden“ im Postausgang von Hand (${weg}), eine schon gesendete Mail lässt sich dort nicht löschen – sie geht nicht noch einmal hinaus, alles andere schon`, async () => {
    const w = await vonHand(true);
    await sende(w);
    assert.deepEqual([w.raus.sort(), w.postausgang.mails.map(h => h.messageId), w.original], [["frei@x", "spaeter@x"], ["alt@x"], 0]);
  });
  test(`Später senden: „Senden“ im Postausgang von Hand (${weg}), die schon gesendete Mail lässt sich wieder löschen – weg, der Rest geht über Thunderbirds eigenen Weg hinaus`, async () => {
    const w = await vonHand(false);
    await sende(w);
    assert.deepEqual([w.raus.sort(), w.postausgang.mails.length, w.original], [["frei@x", "spaeter@x"], 0, 1]);
  });
}
test("Später senden: „Senden“ von Hand ohne liegengebliebene Mail bleibt Thunderbirds eigener Weg, sofort und unverändert; der Abbau gibt beides zurück", async () => {
  const w = await vonHand(true);
  w.context.Services.prefs.setStringPref("extensions.mailcards.sendLaterSent", "[]");
  w.fenster.SendUnsentMessages();
  assert.equal(w.original, 1); // ohne Warten
  const m = w.fenster.MailOfflineMgr.offlineManager;
  m.goOnline(true, true, null);
  m.goOnline(false, true, null);
  m.synchronizeForOffline(1, 2);
  assert.deepEqual([w.online, m.inProgress, w.original], [[[true, true, null], [false, true, null], ["sync", 1, 2]], false, 2]);
  w.abbau.forEach(f => f());
  assert.ok(w.fenster.SendUnsentMessages === w.tb.SendUnsentMessages && w.fenster.MailOfflineMgr.offlineManager === w.tb.manager);
});

// Thunderbirds Einstellung „ungesendete Nachrichten immer senden“ (offline.send.unsent_messages = 1) sendet beim Start und
// beim Onlinegehen ohne Zutun des Nutzers den ganzen Postausgang: von halo Zurückgehaltenes und zu lange Überfälliges
// bleibt dabei liegen, alles andere geht wie gewohnt hinaus
const vonSelbst = {
  "beim Start": w => {
    if (w.fenster.MailOfflineMgr.shouldSendUnsentMessages()) {
      w.fenster.SendUnsentMessages();
    }
  },
  "beim Onlinegehen": w => w.fenster.MailOfflineMgr.offlineManager.goOnline(w.context.Services.prefs.getIntPref(UNGESENDET, 0) == 1, true, true),
};
const fensterSpaet = (w, antwort = 1) => { // halo hängt sich ein, bevor Thunderbird seine Offline-Verwaltung einrichtet (init)
  fensterDazu(w);
  w.context.Services.prefs.setIntPref(UNGESENDET, antwort);
  const verwaltung = w.fenster.MailOfflineMgr.offlineManager;
  w.fenster.MailOfflineMgr.offlineManager = null;
  w.abbau = [];
  w.SendLater.hookOutbox(w.fenster, w.abbau);
  w.fenster.MailOfflineMgr.offlineManager = verwaltung;
  for (const [id, flags] of [["spaeter@x", 0x800], ["frei@x", 0]]) {
    const h = w.postausgang.lege(id, FERTIG);
    Object.assign(h, { flags, andFlags: f => { h.flags &= f; }, orFlags: f => { h.flags |= f; } });
  }
  return verwaltung;
};
for (const [wann, sende] of Object.entries(vonSelbst)) {
  for (const [art, aufbau] of Object.entries(vomNutzer)) {
    for (const runde of [false, true]) {
      test(`Später senden: „immer senden“ ${wann}, 72 Stunden überfällig im Postausgang (${art}, ${runde ? "schon zurückgehalten" : "vor der ersten Runde"}) – sie geht nicht von selbst hinaus, alles andere schon`, async () => {
        const w = await aufbau();
        fensterSpaet(w);
        if (runde) {
          await w.SendLater.check(true);
        }
        sende(w);
        await pause();
        assert.deepEqual([w.raus.sort(), w.postausgang.mails.map(h => h.messageId)], [["frei@x", "spaeter@x"], [w.mail.messageId]]);
      });
    }
  }
  test(`Später senden: „immer senden“ ${wann}, nichts zurückzuhalten – Thunderbirds eigener Weg nimmt alles mit`, async () => {
    const w = await kurzUeberfaellig.Auftrag();
    await neuGestartet(w);
    fensterSpaet(w);
    sende(w);
    await pause();
    assert.deepEqual([w.raus.sort(), w.original], [["fertig@x", "frei@x", "spaeter@x"], 1]);
  });
  test(`Später senden: „immer senden“ ${wann}, der Postausgang ist nicht lesbar – nur im Hintergrund, das übergeht Zurückgehaltenes`, async () => {
    const w = await vomNutzer["mit Nachweis"]();
    await w.SendLater.check(true);
    fensterSpaet(w);
    w.SendLater.reindexLimit = 0;
    Object.defineProperty(w.postausgang, "msgDatabase", { get() { throw new Error("NS_MSG_ERROR_FOLDER_SUMMARY_MISSING"); } });
    sende(w);
    await pause();
    assert.deepEqual([w.raus, w.original], [["frei@x"], 0]);
  });
}
test("Später senden: Hinweis „im Postausgang, wird nicht automatisch gesendet“ – gilt auch mit „immer senden“, auch nach einem Neustart; von Hand geht sie hinaus", async () => {
  const w = await vomNutzer["mit Nachweis"]();
  w.erreichbar = true;
  w.SendLater.refresh = async () => {
    w.entwuerfe.mails.length = 0; // am Server schon weg
    return true;
  };
  await w.SendLater.check(true);
  await w.SendLater.check(true);
  assert.deepEqual(w.hinweise, [IM_POSTAUSGANG]);
  await neuGestartet(w);
  fensterSpaet(w);
  for (const sende of Object.values(vonSelbst)) {
    sende(w);
    await pause();
    assert.deepEqual(w.raus.slice().sort(), ["frei@x", "spaeter@x"]);
  }
  w.fenster.SendUnsentMessages();
  await pause();
  assert.deepEqual([w.raus[2], w.postausgang.mails.length], ["alt@x", 0]);
});
test("Später senden: der Nutzer sendet selbst (Befehl trotz „immer senden“, Rückfrage beim Start, „online gehen und senden“) – Zurückgehaltenes geht mit hinaus, und nur einmal", async () => {
  for (const [antwort, sende] of [[1, w => w.fenster.SendUnsentMessages()], [0, vonSelbst["beim Start"]], [1, w => w.fenster.MailOfflineMgr.offlineManager.goOnline(true, false, true)]]) {
    const w = await vomNutzer["mit Nachweis"]();
    await w.SendLater.check(true);
    fensterSpaet(w, antwort);
    w.ja = true;
    sende(w);
    await pause();
    assert.deepEqual([w.raus.sort(), w.original], [["alt@x", "frei@x", "spaeter@x"], 1]);
  }
});
test("Später senden: Kopie eines gescheiterten oder gerade laufenden Planens im Postausgang – geht mit keinem Senden des ganzen Postausgangs hinaus", async () => {
  for (const laeuft of [false, true]) {
    for (const sende of [...Object.values(vonSelbst), w => w.fenster.SendUnsentMessages()]) {
      const w = await kurzUeberfaellig.Auftrag();
      await neuGestartet(w);
      await w.SendLater.loadJobs();
      w.postausgang.mails.length = 0;
      fensterSpaet(w);
      const kopie = w.postausgang.lege("kopie@x", FERTIG);
      Object.assign(kopie, { flags: 0x800, andFlags: f => { kopie.flags &= f; }, orFlags: f => { kopie.flags |= f; } });
      if (laeuft) {
        const fenster = { __mcScheduling: true, gMsgCompose: { compFields: { messageId: "<kopie@x>" } } };
        w.context.Services.wm.getEnumerator = () => [fenster];
      } else {
        await w.SendLater.markCopy("kopie@x", Date.now() + STUNDE);
      }
      sende(w);
      await pause();
      assert.deepEqual([w.raus.sort(), w.postausgang.mails], [["frei@x", "spaeter@x"], [kopie]]);
    }
  }
});
test("Später senden: „immer senden“ beim Onlinegehen mit Haupt- und Mailfenster zugleich – jede Mail höchstens einmal, die überfällige nicht", async () => {
  const w = await vomNutzer["mit Nachweis"]();
  fensterSpaet(w);
  const haupt = w.fenster;
  fensterDazu(w); // zweites Fenster, eigene Offline-Verwaltung
  w.SendLater.hookOutbox(w.fenster, []);
  for (const f of [haupt, w.fenster]) {
    f.MailOfflineMgr.offlineManager.goOnline(true, true, true);
  }
  await pause();
  assert.deepEqual([w.raus.sort(), w.postausgang.mails], [["frei@x", "spaeter@x"], [w.mail]]);
});
test("Später senden: der Abbau gibt Thunderbirds Offline-Verwaltung unverändert zurück, auch die später eingerichtete", async () => {
  const w = await vomNutzer["mit Nachweis"]();
  const verwaltung = fensterSpaet(w);
  const mgr = w.fenster.MailOfflineMgr;
  assert.ok(mgr.offlineManager !== verwaltung);
  w.abbau.forEach(f => f());
  assert.ok(mgr.offlineManager === verwaltung && Object.getOwnPropertyDescriptor(mgr, "offlineManager").writable);
  assert.equal(mgr.shouldSendUnsentMessages.name, "shouldSendUnsentMessages");
  mgr.offlineManager = null;
  assert.equal(mgr.offlineManager, null);
});

// Im Verfassen-Fenster gesendet oder neu geplant, während die bisherige Fassung durch einen früheren Versuch noch im
// Postausgang liegt: der alte Text darf nicht zusätzlich hinausgehen
test("Später senden: Auftrag durch Senden oder Neuplanen im Fenster abgelöst, die bisherige Fassung liegt noch im Postausgang – sie kommt heraus; nicht zu löschen: zurückgehalten, bis es geht", async () => {
  for (const fest of [false, true]) {
    const w = await kurzUeberfaellig.Auftrag();
    await neuGestartet(w);
    await w.SendLater.loadJobs();
    const loesche = w.postausgang.deleteMessages;
    if (fest) {
      w.postausgang.deleteMessages = () => {};
    }
    w.entwuerfe.mails.length = 0;
    w.postausgang.lege("neu@x", FERTIG);
    await w.SendLater.dropReplaced(w.SendLater.jobs.get("plan-b"));
    assert.equal(w.SendLater.jobs.has("plan-b"), false);
    w.sende();
    assert.deepEqual([w.raus, w.postausgang.mails.length], [["neu@x"], fest ? 1 : 0]);
    w.postausgang.deleteMessages = loesche;
    w.erreichbar = true;
    await w.SendLater.check(true);
    w.sende();
    assert.deepEqual([w.raus, w.postausgang.mails.length, w.hinweise, w.SendLater.jobs.size], [["neu@x"], 0, [], 0]);
  }
});
test("Später senden: geänderter Entwurf fällig, seine alte Fassung liegt noch ungesendet im Postausgang – sie kommt heraus, der Entwurf bleibt, ein Hinweis", async () => {
  const w = await kurzUeberfaellig.Auftrag();
  await neuGestartet(w);
  const job = (await w.SendLater.loadJobs()).get("plan-b");
  job.stale = true;
  await w.SendLater.saveJob(job);
  w.erreichbar = true;
  await w.SendLater.check(true);
  w.sende();
  await w.SendLater.check(true);
  assert.deepEqual([w.raus, w.postausgang.mails.length, w.entwuerfe.mails.length, w.hinweise.length, w.SendLater.jobs.size], [[], 0, 1, 1, 0]);
});

test("Später senden: geänderter Entwurf, seine alte Fassung liegt noch ungesendet im Postausgang, der Entwurfsserver ist nicht erreichbar – der alte Text geht auch dann nicht hinaus; danach ein Hinweis", async () => {
  const w = await kurzUeberfaellig.Auftrag();
  await neuGestartet(w);
  const job = (await w.SendLater.loadJobs()).get("plan-b");
  job.stale = true;
  await w.SendLater.saveJob(job);
  await w.SendLater.check(true);
  w.sende(); // (etwa nach dem Senden einer anderen Mail)
  assert.deepEqual([w.raus, w.hinweise], [[], []]);
  w.erreichbar = true;
  await w.SendLater.check(true);
  await w.SendLater.check(true);
  w.sende();
  assert.deepEqual([w.raus, w.postausgang.mails.length, w.entwuerfe.mails.length, w.hinweise.length, w.SendLater.jobs.size], [[], 0, 1, 1, 0]);
});

test("Später senden: zurückgehalten, weil nicht zu löschen, und danach doch wieder fällig (abgesagter Entwurf ist wieder da) – dieselbe Mail geht hinaus, keine zweite", async () => {
  const w = await kurzUeberfaellig.Auftrag();
  await neuGestartet(w);
  const job = (await w.SendLater.loadJobs()).get("plan-b");
  w.postausgang.deleteMessages = () => {};
  w.mail.andFlags = f => { w.mail.flags &= f; };
  assert.equal(await w.SendLater.takeBack(job), undefined);
  assert.equal(w.mail.flags & 0x800, 0x800);
  w.SendLater.queueRaw = w.SendLater.echtQueueRaw;
  assert.equal(await w.SendLater.queueJob(job, w.postausgang), true);
  assert.deepEqual([w.postausgang.mails.length, w.mail.flags, w.mail.getStringProperty("haloRecall")], [1, 0, ""]);
});

// Entwurf aus einer früheren Fassung (kein Auftrag), 1 Stunde überfällig und durch einen früheren Versuch schon im
// Postausgang, im Verfassen-Fenster geöffnet: die Fassung dort darf weder während des Bearbeitens noch danach hinausgehen.
// fest: im Postausgang nicht zu löschen
const ALT_MAIL = FERTIG.replace("fertig@x", "alt@x");
// art, vorher: andere Ausgangslage (kurzUeberfaellig), Änderung daran vor dem Öffnen
const altGeoeffnet = async (typ, fest = false, art = "frühere Fassung mit Nachweis", vorher = () => {}) => {
  const w = await kurzUeberfaellig[art]();
  await neuGestartet(w);
  w.erreichbar = true;
  w.entwuerfe.server.type = typ;
  w.entwuerfe.mails[0].raw = ALT_MAIL.replace("alt@x", w.entwuerfe.mails[0].messageId);
  w.mail.andFlags = f => { w.mail.flags &= f; };
  const loesche = w.postausgang.deleteMessages;
  if (fest) {
    w.postausgang.deleteMessages = (msgs, ...rest) => loesche(msgs.filter(m => m != w.mail), ...rest);
  }
  w.loeschbar = () => { w.postausgang.deleteMessages = loesche; };
  const { dropHdr } = w.SendLater;
  w.SendLater.dropHdr = h => dropHdr.call(w.SendLater, h, 1); // (ohne die Wartezeit zwischen den Versuchen)
  w.context.Components = { isSuccessCode: code => code == 0 };
  w.SendLater.findById = async (ordner, id) => ordner?.mails.find(m => m.messageId == String(id).replace(/^<|>$/g, "")) || null;
  w.SendLater.queueRaw = async (raw, ziel, job) => { // (nur das Kopieren selbst ist nachgebildet)
    w.context.MailServices.copy.copyFileMessage = (_d, ordner, _a, _b, _c, _e, hoerer) => {
      ordner.lege(w.SendLater.rawId(raw).slice(1, -1), raw);
      hoerer.onStopCopy(0);
    };
    return w.SendLater.echtQueueRaw(raw, ziel, job);
  };
  Object.assign(w.win, {
    closed: false, gLoadingComplete: true, gContentChanged: false, goDoCommand() {}, ComposeCanClose: () => true,
    gComposeNotification: { appendNotification: async () => {} },
  });
  w.win.gMsgCompose.type = 9;
  w.win.gMsgCompose.compFields.draftId = w.entwuerfe.getUriForMsg(w.entwuerfe.mails[0]);
  w.SendLater.draftHdr = uri => w.entwuerfe.mails.find(m => w.entwuerfe.getUriForMsg(m) == uri) || null;
  w.context.Services.wm.getEnumerator = () => (w.win.closed ? [] : [w.win]);
  vorher(w);
  await w.SendLater.edit(w.win, null);
  await pause();
  w.sende();
  await w.SendLater.check(true);
  w.sende();
  return w;
};
for (const typ of ["none", "imap"]) {
  for (const fest of [false, true]) {
    const art = `${typ == "imap" ? "IMAP" : "lokal"}${fest ? ", im Postausgang nicht zu löschen" : ""}`;
    const ende = async w => {
      await pause();
      w.win.closed = true;
      for (let i = 0; i < 2; i++) {
        await w.SendLater.check(true);
        w.sende();
        w.loeschbar();
      }
      await w.SendLater.check(true);
      w.sende();
    };
    test(`Später senden, Bearbeiten: Entwurf aus einer früheren Fassung, schon im Postausgang (${art}), im Fenster gesendet – die alte Fassung geht nie hinaus`, async () => {
      const w = await altGeoeffnet(typ, fest);
      assert.deepEqual([w.raus, w.entwuerfe.mails.length], [[], 1]);
      await w.win.GenericSendMessage(0);
      w.entwuerfe.mails.length = 0; // wie Thunderbird nach dem Senden
      w.horcher.get("aftersend")();
      await ende(w);
      assert.deepEqual([w.raus, w.postausgang.mails.length, w.hinweise, w.SendLater.jobs.size], [[], 0, [], 0]);
    });
    test(`Später senden, Bearbeiten: dasselbe (${art}), geändert gespeichert – die alte Fassung geht nie hinaus, der neue Entwurf bleibt, kein Hinweis auf den Postausgang`, async () => {
      const w = await altGeoeffnet(typ, fest);
      await w.win.GenericSendMessage(4);
      await ende(w);
      assert.deepEqual([w.raus, w.postausgang.mails.length, w.entwuerfe.mails.length, w.SendLater.jobs.size], [[], 0, 1, 0]);
      assert.deepEqual(w.hinweise, ["A scheduled message was not sent. It is in Drafts: open it and send it again."]);
    });
    test(`Später senden, Bearbeiten: dasselbe (${art}), neu geplant – nur die neue Fassung bleibt geplant`, async () => {
      const w = await altGeoeffnet(typ, fest);
      const at = Date.now() + STUNDE;
      assert.equal(await w.SendLater.schedule(w.win, new Date(at)), true);
      await ende(w);
      assert.deepEqual([w.raus, w.postausgang.mails.length, w.entwuerfe.mails.length, w.hinweise, [...w.SendLater.jobs.values()].map(j => [j.at, !!j.stale])], [[], 0, 1, [], [[at, false]]]);
    });
    test(`Später senden, Bearbeiten: dasselbe (${art}), unverändert geschlossen – die Mail geht genau einmal hinaus`, async () => {
      const w = await altGeoeffnet(typ, fest);
      w.win.closed = true;
      for (let i = 0; i < 3; i++) {
        await w.SendLater.check(true);
        w.sende();
      }
      assert.deepEqual([w.raus, w.postausgang.mails.length, w.entwuerfe.mails.length, w.hinweise], [["alt@x"], 0, 0, []]);
    });
  }
}

test("Später senden, Bearbeiten: Entwurf aus einer früheren Fassung offen, seine Mail zurückgehalten im Postausgang, der Entwurf verschwindet am Server – kein Hinweis, solange das Fenster offen ist; danach einer, und die Mail bleibt erhalten", async () => {
  const w = await altGeoeffnet("imap");
  w.entwuerfe.mails.length = 0;
  await w.SendLater.check(true);
  assert.deepEqual([w.hinweise, w.postausgang.mails], [[], [w.mail]]);
  w.win.closed = true;
  for (let i = 0; i < 2; i++) {
    await w.SendLater.check(true);
    w.sende();
  }
  assert.deepEqual([w.raus, w.hinweise, w.postausgang.mails], [[], [IM_POSTAUSGANG], [w.mail]]);
});
test("Später senden, Bearbeiten: Entwurf aus einer früheren Fassung abgelöst, während Thunderbird den Postausgang gerade sendet – nichts anfassen; gesendet: der Merker fällt weg, kein Hinweis", async () => {
  const w = await kurzUeberfaellig["frühere Fassung mit Nachweis"]();
  await neuGestartet(w);
  w.dienst.laeuft = true;
  const plan = { at: Date.now() - STUNDE, old: { id: "alt@x", folder: "entwuerfe", imap: true } };
  await w.SendLater.dropOld(plan);
  assert.deepEqual([w.postausgang.mails, plan.old], [[w.mail], null]);
  // gesendet: der Merker findet nichts mehr und fällt weg
  w.postausgang.mails.length = w.entwuerfe.mails.length = 0;
  w.dienst.laeuft = false;
  w.erreichbar = true;
  await w.SendLater.check(true);
  await w.SendLater.check(true);
  assert.deepEqual([w.SendLater.jobs.size, w.hinweise], [0, []]);
});

// Das Ablegen in den Postausgang hängt (queueRaw: nach 60 Sekunden „offen“), der Nutzer öffnet inzwischen den Entwurf; die
// Kopie kommt erst danach an, und Thunderbird sendet sie gleich darauf von selbst
const haengt = w => {
  w.postausgang.mails.length = 0;
  w.SendLater.hung.set(`${w.postausgang.URI} <${w.mail.messageId}>`, "wait");
};
const kommtAn = async w => {
  const h = w.postausgang.lege(w.mail.messageId, FERTIG.replace("fertig@x", w.mail.messageId));
  Object.assign(h, { flags: 0, andFlags: f => { h.flags &= f; }, orFlags: f => { h.flags |= f; } });
  w.mail = h;
  w.SendLater.hung.set(`${w.postausgang.URI} <${h.messageId}>`, w.SendLater.jobs.has("plan-b") ? "plan-b" : true);
  await w.SendLater.check(); // (wie onStopCopy in queueRaw)
  w.sende();
};
const schliesse = async w => {
  await pause();
  w.win.closed = true;
  for (let i = 0; i < 3; i++) {
    await w.SendLater.check(true);
    w.sende();
  }
};
for (const art of ["Auftrag", "frühere Fassung mit Nachweis"]) {
  for (const typ of ["none", "imap"]) {
    const lage = `${art}, ${typ == "imap" ? "IMAP" : "lokal"}`;
    test(`Später senden, Bearbeiten: die Mail kommt erst während des Bearbeitens verspätet im Postausgang an (${lage}) – sie geht nicht hinaus; unverändert geschlossen genau einmal`, async () => {
      const w = await altGeoeffnet(typ, false, art, haengt);
      await kommtAn(w);
      assert.deepEqual(w.raus, []);
      await schliesse(w);
      assert.deepEqual([w.raus, w.postausgang.mails.length, w.entwuerfe.mails.length, w.hinweise], [[w.mail.messageId], 0, 0, []]);
    });
    test(`Später senden, Bearbeiten: die Mail kommt erst nach dem Senden aus dem Fenster verspätet im Postausgang an (${lage}) – der alte Text geht nicht zusätzlich hinaus`, async () => {
      const w = await altGeoeffnet(typ, false, art, haengt);
      await w.win.GenericSendMessage(0);
      w.entwuerfe.mails.length = 0;
      w.horcher.get("aftersend")();
      await schliesse(w);
      await kommtAn(w);
      await w.SendLater.check(true);
      assert.deepEqual([w.raus, w.postausgang.mails.length, w.hinweise, w.SendLater.jobs.size], [[], 0, [], 0]);
    });
    test(`Später senden, Bearbeiten: verspätet im Postausgang angekommen, beim Öffnen herausgenommen (${lage}), unverändert geschlossen – die Mail geht genau einmal hinaus, nicht verloren`, async () => {
      for (const fest of [false, true]) {
        const w = await altGeoeffnet(typ, fest, art, x => x.SendLater.hung.set(`${x.postausgang.URI} <${x.mail.messageId}>`, art == "Auftrag" ? "plan-b" : true));
        assert.deepEqual(w.raus, []);
        await schliesse(w);
        assert.deepEqual([w.raus, w.postausgang.mails.length, w.entwuerfe.mails.length, w.hinweise], [[w.mail.messageId], 0, 0, []], `fest: ${fest}`);
      }
    });
    test(`Später senden, Bearbeiten: beim Öffnen sendet Thunderbird den Postausgang gerade, das Senden scheitert (${lage}) – die Mail geht während des Bearbeitens auch später nicht hinaus`, async () => {
      const w = await altGeoeffnet(typ, false, art, x => { x.dienst.laeuft = true; x.sendeEcht = x.sende; x.sende = () => {}; });
      w.dienst.laeuft = false; // gescheitert: die Mail liegt noch dort
      w.sende = w.sendeEcht;
      await w.SendLater.check();
      w.sende();
      assert.deepEqual(w.raus, []);
      await schliesse(w);
      assert.deepEqual([w.raus, w.entwuerfe.mails.length, w.hinweise], [[w.mail.messageId], 0, []]);
    });
  }
  test(`Später senden, Bearbeiten: „Senden“ von Hand im Postausgang, während die geplante Mail geöffnet und dort zurückgehalten ist (${art}) – sie bleibt liegen, alles andere geht hinaus`, async () => {
    const w = await altGeoeffnet("imap", true, art);
    fensterDazu(w);
    w.SendLater.hookOutbox(w.fenster, []);
    const frei = w.postausgang.lege("frei@x", FERTIG);
    Object.assign(frei, { flags: 0x800, andFlags: f => { frei.flags &= f; } });
    w.fenster.SendUnsentMessages();
    await pause();
    assert.deepEqual([w.raus, w.postausgang.mails], [["frei@x"], [w.mail]]);
  });
}
test("Später senden: zurückgehaltene Mail aus einer früheren Fassung ist wieder fällig, während der Nutzer den Postausgang gerade sendet – keine zweite daneben", async () => {
  const w = await altGeoeffnet("imap");
  w.win.closed = true;
  w.dienst.laeuft = true;
  await w.SendLater.check(true);
  assert.deepEqual([w.postausgang.mails, w.entwuerfe.mails.length], [[w.mail], 1]);
  w.dienst.laeuft = false;
  nutzerSendet(w);
  for (let i = 0; i < 2; i++) {
    await w.SendLater.check(true);
    w.sende();
  }
  assert.deepEqual([w.raus, w.entwuerfe.mails.length, w.hinweise], [["alt@x"], 0, []]);
});
test("Später senden: abgelöste Mail liegt noch sendebereit im Postausgang und ist nicht zu löschen – kein Senden nimmt sie mit", async () => {
  for (const sende of [null, ...Object.values(vonSelbst), w => w.fenster.SendUnsentMessages()]) {
    const w = await kurzUeberfaellig["frühere Fassung mit Nachweis"]();
    await neuGestartet(w);
    w.SendLater.saveProof({ ids: [], told: [], altPending: [] });
    w.entwuerfe.mails.length = 0;
    w.postausgang.deleteMessages = () => {};
    const { dropHdr } = w.SendLater;
    w.SendLater.dropHdr = h => dropHdr.call(w.SendLater, h, 1);
    await w.SendLater.markCopy("alt@x", Date.now() - STUNDE); // (beim Ablösen lief gerade das Senden, es scheiterte)
    if (sende) {
      fensterSpaet(w);
      sende(w);
      await pause();
    } else {
      await w.SendLater.check(true);
      w.sende();
    }
    assert.deepEqual([w.raus.includes("alt@x"), w.postausgang.mails], [false, [w.mail]]);
  }
});

// Auftragsdatei beim Sperren nach der Neuinstallation nicht lesbar: nachgelesen wird sie in derselben Sitzung oder erst
// nach einem Neustart, gesperrt ist der Auftrag in beiden Fällen; neu Geplantes nicht
for (const neustart of [false, true]) {
  test(`Später senden: Auftragsdatei nach der Neuinstallation erst nicht lesbar, ${neustart ? "nach einem Neustart" : "in der nächsten Runde"} wieder – geht nie hinaus, Entwurf bleibt, ein Hinweis; neu Geplantes geht hinaus`, async () => {
    const w = await geplant({}, STUNDE);
    const id = "0123abcd-0123-4abc-8def-0123456789ab", ablage = "/p/halo-spaces/send-later/";
    w.dateien.set(`${ablage}${id}.json`, JSON.stringify({ ...w.job, id }));
    w.dateien.set(`${ablage}${id}.eml`, w.dateien.get(`${ablage}plan-1.eml`));
    w.dateien.delete(`${ablage}plan-1.json`);
    w.dateien.delete(`${ablage}plan-1.eml`);
    w.entwuerfe.mails[0].setStringProperty("x-halo-scheduled", `${w.job.at} ${id}`);
    const lies = w.context.IOUtils.readJSON;
    w.context.IOUtils.readJSON = async () => { throw new Error("NotReadableError"); };
    await neuInstalliert(w, "ADDON_INSTALL");
    await w.SendLater.loadJobs();
    w.context.IOUtils.readJSON = lies;
    if (neustart) {
      await neuInstalliert(w, "APP_STARTUP");
    }
    const at = Date.now() - 1000;
    const { messageKey: key } = w.entwuerfe.lege("neu@x", "Entwurf", { "x-halo-scheduled": `${at} neu-1` });
    await w.SendLater.saveJob({ ...w.job, id: "neu-1", at, messageId: "neu@x", key }, FERTIG.replace("fertig@x", "neufertig@x"));
    for (let i = 0; i < 3; i++) {
      await w.SendLater.check(true);
    }
    assert.deepEqual([w.gesendet.map(raw => /<neufertig@x>/.test(raw)), w.entwuerfe.mails.map(m => m.messageId), w.hinweise.length, w.SendLater.jobs.size],
      [[true], [w.job.messageId], 1, 0]);
    assert.deepEqual([...w.SendLater.holdLeft()], []);
  });
}

test("Später senden: nach einem Update oder Neustart bleibt ein Auftrag gültig; nach der Neuinstallation neu Geplantes geht hinaus", async () => {
  for (const grund of ["ADDON_UPGRADE", "APP_STARTUP", "ADDON_ENABLE"]) {
    const w = await geplant();
    await w.SendLater.saveJob(w.job);
    await neuInstalliert(w, grund);
    await w.SendLater.check(true);
    assert.deepEqual([w.gesendet.length, w.hinweise.length], [1, 0], grund);
  }
  const w = werkstatt();
  await neuInstalliert(w, "ADDON_INSTALL");
  w.win.closed = false;
  assert.equal(await w.SendLater.schedule(w.win, new Date(Date.now() + 60000)), true);
  w.SendLater.start(); // derselbe Start noch einmal sperrt nichts neu
  clearTimeout(w.SendLater.retry);
  while (w.SendLater.busy) {
    await new Promise(r => setTimeout(r, 1));
  }
  uhrVor(w.context, 120000);
  await w.SendLater.check(true);
  await w.SendLater.check(true);
  assert.deepEqual([w.gesendet.length, w.hinweise.length], [1, 0]);
});

// IMAP-Entwurfsordner nach dem Planen umbenannt: die alte Adresse kennt Thunderbird nicht mehr, das Konto ist noch da
const umbenannt = async (vorher = 1000) => {
  const w = await geplant({}, vorher);
  w.job.folder = "imap://k/Drafts";
  w.entwuerfe.URI = "imap://k/Entwuerfe";
  w.context.MailServices.accounts.allServers = [{ serverURI: "imap://k", rootFolder: { getFoldersWithFlags: () => [w.entwuerfe] } }];
  w.context.MailServices.folderLookup.getFolderForURL = u => (u == w.entwuerfe.URI ? w.entwuerfe : null);
  return w;
};
const stand = w => [w.gesendet.length, w.entwuerfe.mails.length, w.lokal.mails.length, w.hinweise.length, w.SendLater.jobs.size];

test("Später senden: IMAP-Entwurfsordner umbenannt – der Auftrag folgt dem Ordner und geht genau einmal hinaus", async () => {
  const w = await umbenannt();
  await w.SendLater.check();
  await w.SendLater.check();
  await w.SendLater.check(true);
  assert.deepEqual(stand(w), [1, 0, 0, 0, 0]);
});

test("Später senden: umbenannter Ordner noch nicht eingelesen oder Server nicht erreichbar – kein Hinweis, kein Verlust; sobald der Entwurf da ist, geht er hinaus", async () => {
  const w = await umbenannt();
  const [entwurf] = w.entwuerfe.mails.splice(0);
  await w.SendLater.check();
  w.SendLater.refresh = async () => false;
  uhrVor(w.context, 2 * STUNDE);
  await w.SendLater.check(true);
  await w.SendLater.check(true);
  assert.deepEqual(stand(w), [0, 0, 0, 0, 1]);
  w.SendLater.refresh = async () => true;
  w.entwuerfe.mails.push(entwurf);
  await w.SendLater.check();
  await w.SendLater.check();
  assert.deepEqual(stand(w), [1, 0, 0, 0, 0]);
});

test("Später senden: Ordner umbenannt, Entwurf dort am Handy gelöscht – abgesagt, nichts geht hinaus, kein Hinweis", async () => {
  const w = await umbenannt(-60000);
  await w.SendLater.check();
  w.entwuerfe.mails.length = 0;
  uhrVor(w.context, STUNDE);
  await w.SendLater.check(true);
  await w.SendLater.check(true);
  assert.deepEqual(stand(w).slice(0, 4), [0, 0, 0, 0]);
});

// Entwurf nicht sicher wiederzufinden: Hinweis nach 15 Minuten; nach 8 Tagen ebenso, nie still gelöscht
for (const [fall, aendere, soll] of [
  ["liegt dort mit neuer Nummer", w => { w.entwuerfe.mails[0].messageKey += 100; }, [0, 1, 0, 1, 0]],
  ["ist nirgends zu finden", w => { w.entwuerfe.mails.length = 0; }, [0, 0, 1, 1, 0]],
  ["ist nirgends zu finden, auch die fertige Mail fehlt", w => { w.entwuerfe.mails.length = 0; w.dateien.delete("/p/halo-spaces/send-later/plan-1.eml"); }, [0, 0, 0, 1, 0]],
]) {
  for (const tage of [0, 8]) {
    test(`Später senden: Entwurfsordner umbenannt oder gelöscht, der Entwurf ${fall} (${tage} Tage überfällig) – nicht gesendet, genau ein Hinweis`, async () => {
      const w = await umbenannt(tage * 24 * STUNDE + 1000);
      aendere(w);
      await w.SendLater.check(true);
      assert.deepEqual([w.gesendet.length, w.hinweise.length, w.SendLater.jobs.size], [0, 0, 1]); // noch Wartezeit
      uhrVor(w.context, 20 * 60000);
      for (let i = 0; i < 3; i++) {
        await w.SendLater.check(true);
        uhrVor(w.context, STUNDE);
      }
      assert.deepEqual(stand(w), soll);
      assert.ok(w.entwuerfe.mails.every(h => w.SendLater.scheduledAt(h) == 0));
    });
  }
}

test("Später senden: Entwurf gelöscht und danach der Ordner umbenannt – abgesagt bleibt abgesagt, kein Hinweis", async () => {
  const w = await umbenannt(-60000);
  Object.assign(w.job, { gone: true });
  w.entwuerfe.mails.length = 0;
  for (let i = 0; i < 4; i++) {
    await w.SendLater.check(true);
    uhrVor(w.context, STUNDE);
  }
  assert.deepEqual(stand(w).slice(0, 4), [0, 0, 0, 0]);
});

test("Später senden: Ruhezustand ohne Netz – überfälliger Auftrag und Alt-Entwurf mit Nachweis gehen erst mit frischem Stand hinaus, genau einmal", async () => {
  const w = await geplant();
  w.SendLater.saveProof({ ids: ["alt@x"], told: [], altPending: [] });
  altEntwurf(w, "alt@x");
  let runde = 0;
  w.SendLater.refresh = async () => ++runde >= 3;
  await w.SendLater.check();
  await w.SendLater.check();
  assert.equal(w.gesendet.length, 0);
  await w.SendLater.check();
  await w.SendLater.check();
  assert.equal(w.gesendet.length, 2);
});

test("Später senden: verschlüsselter Alt-Entwurf mit Nachweis – nicht gesendet, über zwei Runden genau ein Hinweis, Message-ID gemeldet", async () => {
  const w = werkstatt();
  w.SendLater.saveProof({ ids: ["geheim@x"], told: [], altPending: [] });
  w.entwuerfe.lege("geheim@x", "Content-Type: multipart/encrypted;\r\n protocol=x\r\n\r\nGeheim\r\n", { "x-halo-send-at": String(Date.now() - 1000) });
  await w.SendLater.check();
  await w.SendLater.check();
  const p = w.SendLater.proof();
  assert.deepEqual([w.gesendet.length, w.hinweise.length, w.entwuerfe.mails.length, [...p.ids], [...p.told]], [0, 1, 1, [], ["geheim@x"]]);
});

test("Später senden: lässt sich der Postausgang vor dem Bau nicht lesen, wird trotzdem geplant", async () => {
  const w = werkstatt();
  w.context.setTimeout = f => setTimeout(f, 0);
  w.SendLater.reindexLimit = 20;
  const db = w.postausgang.msgDatabase;
  let vorBau = true;
  Object.defineProperty(w.postausgang, "msgDatabase", { get() { if (vorBau) throw new Error("NS_ERROR_NOT_INITIALIZED"); return db; } });
  w.lage.nachBau = () => { vorBau = false; };
  assert.equal(await w.SendLater.schedule(w.win, new Date(Date.now() + 60000)), true);
  assert.deepEqual([w.postausgang.mails.length, w.SendLater.jobs.size, w.win.closed], [0, 1, true]);
});

test("Später senden: ist die eben gebaute Kopie weder lesbar noch zu löschen, bleibt ein Merker ohne Datei (geht nie hinaus), der Hinweis nennt das automatische Entfernen", async () => {
  const w = werkstatt();
  w.context.setTimeout = f => setTimeout(f, 0);
  w.postausgang.deleteMessages = () => {}; // Kopie bleibt liegen
  w.SendLater.readRaw = async () => {
    throw new Error("message not readable"); // scheitert vor dem Merker
  };
  assert.equal(await w.SendLater.schedule(w.win, new Date(Date.now() + 60000)), false);
  assert.deepEqual([w.postausgang.mails.length, (w.SendLater.jobs?.size ?? 0), w.dateien.size, w.hinweise, w.win.closed], [1, 1, 1, [HINWEIS_KOPIE], false]);
  assert.deepEqual([...w.SendLater.jobs.values()].map(j => [j.stale, j.copy, j.messageId]), [[true, "fertig@x", ""]]);
});

test("Später senden: baut Thunderbird still nichts (Message-ID des Fensters unverändert) und liegt eine Mail mit dieser Message-ID im Postausgang, ist nichts geplant und die Mail unberührt", async () => {
  const w = werkstatt();
  const eigene = FERTIG.replace("Hallo", "Eigene");
  legeKopie(w, "fertig@x", eigene);
  w.win.gMsgCompose.compFields.messageId = "<fertig@x>";
  w.lage.panne = "senden"; // GenericSendMessage kehrt zurück, ohne etwas abzulegen
  assert.equal(await w.SendLater.schedule(w.win, new Date(Date.now() + 60000)), false);
  assert.deepEqual([w.postausgang.mails.map(m => m.raw.slice(24)), w.SendLater.jobs.size, w.dateien.size, w.win.closed, w.gesendet], [[eigene], 0, 0, false, []]);
});

// Entwurf mit Kennung (X-Halo-Scheduled: „<Zeit> <Kennung>“) ohne Auftrag hier, wie nach einem Update ohne Neustart
const KENNUNG = "0123abcd-0123-4abc-8def-0123456789ab";
function mitKennung(messageId, at, kennung) {
  const hdr = entwurf(messageId, at);
  hdr.setStringProperty("x-halo-send-at", "");
  hdr.setStringProperty("x-halo-scheduled", `${at} ${kennung}`);
  return hdr;
}
function ohneAuftrag(kennung, datei, messageId = "k@example.invalid") {
  const p = pruefling((msgs, inhalt) => msgs.forEach(h => inhalt.splice(inhalt.indexOf(h), 1)), [mitKennung(messageId, Date.now() - 1000, kennung)], null);
  const gefragt = [], gesendet = [];
  p.context.IOUtils.exists = async f => (gefragt.push(f), true);
  p.context.IOUtils.readJSON = async () => datei;
  p.context.IOUtils.remove = async () => {};
  p.SendLater.queueJob = async job => (gesendet.push(job.id), true);
  return { ...p, gefragt, gesendet };
}

test("Später senden: Kennung ohne Auftrag (Update ohne Neustart): die Auftragsdatei wird einmal nachgelesen, die nächste Runde sendet genau einmal", async () => {
  const { SendLater, gesendet, gefragt } = ohneAuftrag(KENNUNG, { id: KENNUNG, at: Date.now() - 1000, messageId: "", folder: "" });
  await SendLater.check();
  assert.deepEqual([gesendet.length, SendLater.jobs.has(KENNUNG), SendLater.jobs.get(KENNUNG)?.messageId, gefragt.length], [0, true, "k@example.invalid", 1]);
  await SendLater.check();
  assert.equal(gesendet.length, 1);
  await SendLater.check();
  assert.deepEqual([gesendet.length, gefragt.length], [1, 1]);
});

test("Später senden: Kennung ohne Auftrag und ohne Message-ID im Entwurf, frischer Stand (check(true)): kein rescue in derselben Runde, die zweite Runde sendet genau einmal", async () => {
  const { SendLater, gesendet } = ohneAuftrag(KENNUNG, { id: KENNUNG, at: Date.now() - 1000, messageId: "", folder: "" }, "");
  const gerettet = [];
  SendLater.rescue = async job => gerettet.push(job.id);
  await SendLater.check(true);
  assert.deepEqual([gerettet.length, gesendet.length, SendLater.jobs.has(KENNUNG)], [0, 0, true]);
  await SendLater.check(true);
  assert.deepEqual([gerettet.length, gesendet.length], [0, 1]);
});

test("Später senden: eine Kennung, die kein Dateiname dieser Form ist, wird nie nachgelesen", async () => {
  const { SendLater, gesendet, gefragt } = ohneAuftrag("../../prefs", { id: "../../prefs", at: 1 });
  await SendLater.check();
  await SendLater.check();
  assert.deepEqual([gefragt.length, gesendet.length, SendLater.jobs.size], [0, 0, 0]);
});

test("Später senden: liefert die gelesene Datei eine andere Kennung, entsteht kein Auftrag", async () => {
  const { SendLater, gesendet } = ohneAuftrag(KENNUNG, { id: "fremd", at: Date.now() - 1000 });
  await SendLater.check();
  await SendLater.check();
  assert.deepEqual([gesendet.length, SendLater.jobs.size], [0, 0]);
});

// Anzeige geplanter Mails (plannedAt): ein Entwurf aus einer früheren Fassung ohne Nachweis gilt als gewöhnlicher Entwurf
function anzeige(nachweis) {
  const { SendLater, context } = lade({ prefs: nachweis ? { "extensions.mailcards.sendLaterProof": JSON.stringify(nachweis) } : {} });
  context.Ci.nsMsgMessageFlags.Expunged = 0x8;
  context.Ci.nsMsgMessageFlags.IMAPDeleted = 0x200000;
  SendLater.jobs = new Map();
  const ordner = { URI: "imap://halo@example.invalid/Drafts" };
  const kopf = (id, props) => ({ flags: 0, messageId: id, folder: ordner, getStringProperty: k => props[k] ?? "" });
  return { SendLater, context, ordner, kopf };
}

test("Später senden, Anzeige: Entwurf aus einer früheren Fassung ohne Nachweis zeigt keine Sendezeit, mit Nachweis oder noch nicht erfasstem Ordner schon", () => {
  const AT = String(Date.now() + 60000);
  const ohne = anzeige({ ids: [], told: [], altPending: [] });
  const alt = ohne.kopf("alt@x", { "x-halo-send-at": AT });
  assert.equal(ohne.SendLater.plannedAt(alt), 0);
  assert.equal(ohne.SendLater.plannedAt(ohne.kopf("keins@x", {})), 0);
  const mit = anzeige({ ids: ["alt@x"], told: [], altPending: [] });
  assert.equal(mit.SendLater.plannedAt(mit.kopf("alt@x", { "x-halo-send-at": AT })), Number(AT));
  const offen = anzeige({ ids: [], told: [], altPending: ["imap://halo@example.invalid/Drafts"] });
  assert.equal(offen.SendLater.plannedAt(offen.kopf("alt@x", { "x-halo-send-at": AT })), Number(AT));
  const neu = anzeige(null); // noch kein Nachweis gespeichert: alle Ordner noch zu erfassen
  assert.equal(neu.SendLater.plannedAt(neu.kopf("alt@x", { "x-halo-send-at": AT })), Number(AT));
  // Kennung ohne Auftrag (anderer Rechner) und Entwurf mit Auftrag bleiben geplant
  assert.equal(ohne.SendLater.plannedAt(ohne.kopf("k@x", { "x-halo-scheduled": `${AT} ${KENNUNG}` })), Number(AT));
  ohne.SendLater.jobs.set(KENNUNG, { id: KENNUNG, at: Number(AT), messageId: "j@x" });
  assert.equal(ohne.SendLater.plannedAt(ohne.kopf("j@x", { "x-halo-send-at": AT })), Number(AT));
  // Nachweis wird je Stand der Einstellung nur einmal zerlegt und folgt einer Änderung
  ohne.SendLater.saveProof({ ids: ["alt@x"], told: [], altPending: [] });
  assert.equal(ohne.SendLater.plannedAt(alt), Number(AT));
});

test("Später senden, Anzeige: Karte und Zähler der Zeile „Send Later“ übergehen den Entwurf ohne Nachweis", async () => {
  const AT = String(Date.now() + 60000);
  const x = anzeige({ ids: [], told: [], altPending: [] });
  const alt = x.kopf("alt@x", { "x-halo-send-at": AT });
  const karten = vm.runInContext("EnhancerMailkarten.prototype", x.context);
  karten.scheduledScope = [x.ordner];
  assert.equal(karten.scheduledTime(alt), 0);
  x.SendLater.saveProof({ ids: ["alt@x"], told: [], altPending: [] });
  assert.equal(karten.scheduledTime(alt), Number(AT));
  // Zähler: ein Ordner aus zwei Entwürfen, einer mit, einer ohne Nachweis
  const ohne = x.kopf("ohne@x", { "x-halo-send-at": AT });
  x.ordner.msgDatabase = { enumerateMessages: () => [alt, ohne] };
  x.SendLater.draftFolders = async () => [x.ordner];
  const zaehler = Object.create(karten);
  zaehler.refreshScheduledFolders = zaehler.updateScheduledFolders = () => {};
  await zaehler.countScheduled().catch(() => {});
  assert.equal(zaehler.scheduledCount, 1);
});

test("Später senden: ist die Message-ID eines Entwurfs ohne Nachweis schon gemeldet, verliert die Kopie nur das Merkmal, ohne neuen Hinweis", async () => {
  const kopie = entwurf("fremd@example.invalid", Date.now() - VIERTEL - 20 * 60000);
  const x = pruefling(() => {}, [kopie], { ids: [], told: ["fremd@example.invalid"], altPending: [] });
  await x.SendLater.check();
  assert.deepEqual([x.hinweise, kopie.getStringProperty("x-halo-send-at")], [[], ""]);
});

test("Später senden: streamMessage bekommt ab Thunderbird 162 (ohne nsIMsgWindow) einen Wert weniger", () => {
  const { SendLater, context } = lade();
  assert.deepEqual([...SendLater.streamTail()], [null, false, "", false]);
  context.Ci.nsIMsgWindow = {}; // Thunderbird bis 161: die Schnittstelle gibt es noch
  assert.deepEqual([...SendLater.streamTail()], [null, null, false, "", false]);
});

// ---- queueRaw mit Attrappe des Kopierdiensts: der Abschluss (onStopCopy) kommt nie, verspätet oder sofort
const MAIL = "Message-ID: <kopie@x>\r\nSubject: a\r\n\r\nText\r\n";
function kopierer(art = "sofort") {
  const { SendLater, context } = lade();
  const dateien = new Set(), aufrufe = [], mails = [];
  const ziel = (URI, queue) => ({
    URI, mails, getFlag: () => queue, msgDatabase: { enumerateMessages: () => [...mails] },
  });
  const postausgang = ziel("mailbox://nobody@Local%20Folders/Unsent%20Messages", true);
  const entwuerfe = ziel("mailbox://nobody@Local%20Folders/Drafts", false);
  let nummer = 0;
  Object.assign(context, { Components: { isSuccessCode: code => code == 0 }, setTimeout: (f, ms) => setTimeout(f, ms), clearTimeout });
  Object.assign(context.Ci, { nsIFile: { NORMAL_FILE_TYPE: 0 }, nsMsgFolderFlags: { Queue: 0x800 }, nsMsgMessageFlags: { Queued: 0x10000 } });
  context.Ci.nsMsgFolderFlags.Queue = 0x800;
  context.Cc = { "@mozilla.org/network/file-output-stream;1": { createInstance: () => ({ init() {}, write() {}, close() {} }) } };
  context.ChromeUtils.generateQI = () => ({});
  context.Services.dirsvc.get = () => {
    const name = `datei${++nummer}`;
    return { append() {}, createUnique() { dateien.add(name); }, remove() { dateien.delete(name); } };
  };
  const abschluesse = [];
  context.MailServices.copy.copyFileMessage = (datei, folder, _a, _b, _c, _d, hoerer) => {
    aufrufe.push(folder.URI);
    abschluesse.push(status => {
      if (status == 0) {
        folder.mails.push({ messageId: "kopie@x", flags: 0 });
      }
      hoerer.onStopCopy(status);
    });
    if (art == "sofort") {
      abschluesse.pop()(0);
    }
  };
  SendLater.copyLimit = 20;
  SendLater.findById = async () => null;
  const laeufe = [];
  SendLater.check = async () => laeufe.push("check");
  return { SendLater, context, aufrufe, mails, dateien, abschluesse, postausgang, entwuerfe, laeufe };
}
const warte = ms => new Promise(r => setTimeout(r, ms));

test("Später senden, Kopieren: kommt der Abschluss nie, endet queueRaw nach dem Zeitlimit mit „offen“; weder ein zweiter Versuch noch eine zweite Mail in denselben Ordner", async () => {
  const k = kopierer("nie");
  assert.equal(await k.SendLater.queueRaw(MAIL, k.postausgang), undefined);
  assert.equal(await k.SendLater.queueRaw(MAIL, k.postausgang), undefined);
  assert.equal(await k.SendLater.queueRaw(MAIL.replace("kopie@x", "andere@x"), k.postausgang), undefined);
  assert.deepEqual([k.aufrufe.length, k.mails.length], [1, 0]);
  assert.equal(k.dateien.size, 1); // Zwischendatei bleibt, bis das Kopieren endet
});

test("Später senden, Kopieren: verspätet geglückt – Zwischendatei weg, nächste Runde sofort, die Mail gilt als abgelegt und wird nicht noch einmal kopiert", async () => {
  const k = kopierer("spaet");
  assert.equal(await k.SendLater.queueRaw(MAIL, k.postausgang), undefined);
  k.abschluesse[0](0);
  assert.deepEqual([k.dateien.size, k.laeufe], [0, ["check"]]);
  assert.equal(await k.SendLater.queueRaw(MAIL, k.postausgang), true);
  assert.equal(k.aufrufe.length, 1);
});

test("Später senden, Kopieren: verspätet geglückt, inzwischen abgelöst (Merker) oder zum Bearbeiten geöffnet – gleich zurückgehalten, auch wenn gerade eine Runde läuft; sonst und in den Entwürfen nicht", async () => {
  for (const [lage, ziel, flags, haloRecall] of [
    ["Merker", "postausgang", 0x10000, "1"], ["Fenster", "postausgang", 0x10000, "imap://x/Drafts"],
    ["sonst", "postausgang", 0, ""], ["Merker", "entwuerfe", 0, ""],
  ]) {
    const k = kopierer("spaet");
    k.SendLater.jobs = new Map(lage == "Merker" ? [["m", { id: "m", copy: "kopie@x", stale: true }]] : []);
    k.context.Services.wm.getEnumerator = () => lage == "Fenster" ? [{ __mcPlan: { old: { id: "kopie@x", folder: "imap://x/Drafts" } } }] : [];
    assert.equal(await k.SendLater.queueRaw(MAIL, k[ziel]), undefined);
    const merkmale = {};
    const mail = { messageId: "kopie@x", flags: 0, orFlags: f => { mail.flags |= f; }, setStringProperty: (n, v) => { merkmale[n] = v; } };
    k.mails.push = () => Array.prototype.push.call(k.mails, mail);
    k.abschluesse[0](0);
    assert.deepEqual([mail.flags, merkmale.haloRecall || "", k.laeufe], [flags, haloRecall, ["check"]], `${lage}, ${ziel}`);
  }
});

test("Später senden, Kopieren: verspätet geglückt gilt nur für denselben Auftrag (Kennung, auch als neu geladenes Objekt); ein anderer Auftrag gleicher Message-ID wird kopiert; ohne Auftrag wie bisher", async () => {
  const k = kopierer("spaet");
  assert.equal(await k.SendLater.queueRaw(MAIL, k.postausgang, { id: "A" }), undefined);
  k.abschluesse[0](0);
  assert.equal(await k.SendLater.queueRaw(MAIL, k.postausgang, { id: "A" }), true); // neu geladenes Objekt, gleiche Kennung
  assert.equal(k.aufrufe.length, 1);
  // danach ein anderer Auftrag B mit gleicher Message-ID (Merker war mit dem Abruf verbraucht, daher neu aufbauen)
  const m = kopierer("spaet");
  assert.equal(await m.SendLater.queueRaw(MAIL, m.postausgang, { id: "A" }), undefined);
  m.abschluesse[0](0);
  const b = m.SendLater.queueRaw(MAIL, m.postausgang, { id: "B" });
  await warte(1);
  m.abschluesse[1]?.(0);
  assert.equal(await b, true);
  assert.equal(m.aufrufe.length, 2);
  // ohne Auftrag wie bisher
  const o = kopierer("spaet");
  assert.equal(await o.SendLater.queueRaw(MAIL, o.postausgang), undefined);
  o.abschluesse[0](0);
  assert.equal(await o.SendLater.queueRaw(MAIL, o.postausgang), true);
  assert.equal(o.aufrufe.length, 1);
});

test("Später senden, Kopieren: verspätet gescheitert – die nächste Runde kopiert neu, dann liegt genau eine Mail im Ziel", async () => {
  const k = kopierer("spaet");
  assert.equal(await k.SendLater.queueRaw(MAIL, k.postausgang), undefined);
  k.abschluesse[0](1);
  assert.equal(k.dateien.size, 0);
  const zweiter = k.SendLater.queueRaw(MAIL, k.postausgang);
  await warte(1);
  k.abschluesse[1](0);
  assert.equal(await zweiter, true);
  assert.deepEqual([k.aufrufe.length, k.mails.length], [2, 1]);
});

test("Später senden, Kopieren: im Normalfall sofort true und Zwischendatei weg; liegt die Mail schon im Postausgang, wird nichts kopiert", async () => {
  const k = kopierer("sofort");
  assert.equal(await k.SendLater.queueRaw(MAIL, k.postausgang), true);
  assert.deepEqual([k.aufrufe.length, k.dateien.size, k.mails.length], [1, 0, 1]);
  assert.equal(await k.SendLater.queueRaw(MAIL, k.postausgang), true); // liegt schon
  assert.deepEqual([k.aufrufe.length, k.mails.length], [1, 1]);
});

test("Später senden, Kopieren: eine nur zurückgehaltene Mail gleicher Message-ID zählt nicht als „liegt schon“", async () => {
  const k = kopierer("sofort");
  k.mails.push({ messageId: "kopie@x", flags: 0x10000, getStringProperty: () => "" });
  assert.equal(await k.SendLater.queueRaw(MAIL, k.postausgang), true);
  assert.deepEqual([k.aufrufe.length, k.mails.length], [1, 2]);
});

test("Später senden, Kopieren: in den Entwürfen (Retten) zählt eine Mail gleicher Message-ID nicht als „liegt schon“, die fertige Fassung wird abgelegt", async () => {
  const k = kopierer("sofort");
  k.mails.push({ messageId: "kopie@x", flags: 0 }); // älterer Entwurf derselben Mail
  assert.equal(await k.SendLater.queueRaw(MAIL, k.entwuerfe), true);
  assert.equal(k.aufrufe.length, 1);
});

test("Später senden, Kopieren: hängt der Abschluss beim Retten, bleibt der Auftrag liegen, ohne Hinweis und ohne zweiten Kopierversuch", async () => {
  const k = kopierer("nie");
  assert.equal(await k.SendLater.rescue.call(Object.assign(Object.create(k.SendLater), {
    readJob: async () => MAIL, localFolder: () => k.entwuerfe, dropJob: async () => { throw new Error("Auftrag darf nicht fallen"); }, notify: () => { throw new Error("kein Hinweis"); },
  }), { id: "j" }), undefined);
  assert.equal(k.aufrufe.length, 1);
});

// Index des Postausgangs fehlt oder ist veraltet (NS_MSG_ERROR_FOLDER_SUMMARY_OUT_OF_DATE); die eigene Kopie erkennt
// allein die Message-ID, die Thunderbird für diesen Bau erzeugt und ins Fenster zurückschreibt. Reine Funktionen
test("Später senden: Message-ID der Kopie nur, wenn Thunderbird nach dem Bau eine neue ins Fenster geschrieben hat", () => {
  const { sendLaterBuiltId } = lade();
  assert.equal(sendLaterBuiltId("<entwurf1@x>", "<neu@x>"), "neu@x");
  assert.equal(sendLaterBuiltId("", " <neu@x> "), "neu@x");
  // leer oder wie vorher: nichts gebaut oder unklar
  assert.deepEqual([sendLaterBuiltId("<a@x>", "<a@x>"), sendLaterBuiltId("a@x", "<a@x>"), sendLaterBuiltId("<a@x>", ""), sendLaterBuiltId("", null)], ["", "", "", ""]);
});

test("Später senden: Merker ohne Datei geht nie hinaus und trägt nur die Message-ID der Kopie; gelöscht wird allein nach ihr", () => {
  const { sendLaterCopyMarker, sendLaterCopyHits } = lade();
  assert.deepEqual({ ...sendLaterCopyMarker("p1", 5, "m@x") }, { id: "p1", at: 5, messageId: "", folder: "", stale: true, copy: "m@x" });
  assert.equal(sendLaterCopyMarker("p1", 5, "").copy, true);
  const mails = [{ messageId: "m@x" }, { messageId: "n@x" }, { messageId: "" }];
  assert.deepEqual([...sendLaterCopyHits(mails, "m@x")], [mails[0]]);
  assert.deepEqual([[...sendLaterCopyHits(mails, true)], [...sendLaterCopyHits(mails, "")]], [[], []]);
});

test("Später senden: neu planen gesperrt nur, solange ein Merker die Message-ID aus dem Vermerk am Fenster trägt", () => {
  const { sendLaterLocked } = lade();
  const jobs = [{ copy: "m@x" }, { copy: true }, {}];
  assert.equal(sendLaterLocked(jobs, "m@x"), true);
  assert.deepEqual([sendLaterLocked(jobs, "n@x"), sendLaterLocked(jobs, null), sendLaterLocked(jobs, ""), sendLaterLocked([], "m@x")], [false, false, false, false]);
});

// Ablauf: Postausgang nach dem Bau nicht lesbar (Index fehlt und lässt sich nicht neu aufbauen)
async function ohneIndex({ vorher = true, zu = false } = {}) {
  const w = werkstatt();
  w.context.setTimeout = f => setTimeout(f, 0);
  w.SendLater.reindexLimit = 20;
  const db = w.postausgang.msgDatabase;
  w.lage.lesbar = vorher;
  Object.defineProperty(w.postausgang, "msgDatabase", {
    get() {
      if (!w.lage.lesbar) {
        throw new Error("NS_MSG_ERROR_FOLDER_SUMMARY_OUT_OF_DATE");
      }
      return db;
    },
  });
  w.eigene = FERTIG.replace("fertig@x", "eigene@x");
  legeKopie(w, "eigene@x", w.eigene); // vom Nutzer selbst abgelegt
  w.lage.nachBau = () => {
    w.lage.lesbar = false; // nach dem Bau wirft der Index
    if (zu) {
      w.win.close = () => { w.win.closed = true; }; // Fenster trotz Sperre weg (wie Panne „weg“), noch bevor es einen Auftrag gibt
    }
  };
  assert.equal(await w.SendLater.schedule(w.win, new Date(Date.now() + 60000)), false);
  w.lage.nachBau = null;
  return w;
}

for (const vorher of [true, false]) {
  test(`Später senden ohne Index des Postausgangs: bleibt er nach dem Bau unlesbar, bleibt ein Merker mit der Message-ID der Kopie, Hinweis, Fenster offen; danach räumt er nur diese Kopie (Postausgang vor dem Bau ${vorher ? "lesbar" : "nicht lesbar"})`, async () => {
    const w = await ohneIndex({ vorher });
    assert.deepEqual([w.win.closed, w.hinweise, w.entwuerfe.mails.length, w.win.__mcCopyId], [false, [HINWEIS_KOPIE], 0, "fertig@x"]);
    assert.deepEqual([...w.SendLater.jobs.values()].map(j => [j.stale, j.copy, j.messageId]), [[true, "fertig@x", ""]]);
    assert.deepEqual([...w.dateien.keys()].filter(k => k.endsWith(".eml")), []); // nur der Merker, keine Datei, die hinausginge
    // solange der Index unlesbar ist: nichts gelöscht, der Merker bleibt
    await w.SendLater.check();
    assert.deepEqual([w.postausgang.mails.length, w.SendLater.jobs.size], [2, 1]);
    // wieder lesbar: clearCopies nimmt allein die Mail mit der Message-ID der Kopie heraus, danach den Merker
    w.lage.lesbar = true;
    await w.SendLater.check();
    await w.SendLater.check();
    assert.deepEqual([w.postausgang.mails.map(m => m.raw.slice(24)), w.SendLater.jobs.size, w.dateien.size, w.gesendet], [[w.eigene], 0, 0, []]);
    // danach klappt das Planen im selben Fenster, mit neuer Message-ID
    assert.equal(await w.SendLater.schedule(w.win, new Date(Date.now() + 60000)), true);
    assert.deepEqual(w.postausgang.mails.map(m => m.raw.slice(24)), [w.eigene]);
  });
}

test("Später senden ohne Index des Postausgangs: ist das Fenster nach dem Bau weg, wird die Kopie nicht gelöscht, sondern als Entwurf in die Lokalen Ordner gerettet, sobald der Postausgang lesbar ist", async () => {
  const w = await ohneIndex({ zu: true });
  assert.deepEqual([...w.SendLater.jobs.values()].map(j => [j.stale, j.copy, j.messageId]), [[true, "fertig@x", ""]]);
  await w.SendLater.check(); // noch nicht lesbar: nichts angefasst
  assert.deepEqual([w.postausgang.mails.length, w.lokal.mails.length, w.SendLater.jobs.size], [2, 0, 1]);
  w.lage.lesbar = true;
  await w.SendLater.check();
  await w.SendLater.check();
  assert.deepEqual([w.lokal.mails.map(m => m.raw), w.postausgang.mails.map(m => m.raw.slice(24)), w.SendLater.jobs.size, w.gesendet], [[FERTIG], [w.eigene], 0, []]);
  assert.equal(w.hinweise.filter(h => h == "A scheduled message was not sent. It is in Drafts: open it and send it again.").length, 1); // Hinweis genau einmal
});

test("Später senden ohne Index des Postausgangs: scheitert das Retten der Kopie, bleiben Kopie und Merker, nichts wird gelöscht", async () => {
  const w = await ohneIndex({ zu: true });
  w.SendLater.queueRaw = async () => false;
  w.lage.lesbar = true;
  await w.SendLater.check();
  await w.SendLater.check();
  assert.deepEqual([w.postausgang.mails.length, w.SendLater.jobs.size, w.gesendet], [2, 1, []]);
});

test("Später senden: ist das Fenster nach dem Bau weg und die Kopie nicht lesbar, bleibt sie im Postausgang mit rettendem Merker statt gelöscht zu werden", async () => {
  const w = werkstatt();
  w.context.setTimeout = f => setTimeout(f, 0);
  const lesen = w.SendLater.readRaw;
  let kaputt = true;
  w.SendLater.readRaw = async h => (kaputt && h.messageId == "fertig@x" ? "X-Mozilla-Status: 0800\r\nkaputt" : lesen(h));
  w.lage.nachBau = () => {
    w.win.close = () => { w.win.closed = true; }; // Fenster trotz Sperre weg
  };
  assert.equal(await w.SendLater.schedule(w.win, new Date(Date.now() + 60000)), false);
  assert.deepEqual([w.postausgang.mails.map(m => m.messageId), [...w.SendLater.jobs.values()].map(j => [j.copy, j.rescue])], [["fertig@x"], [["fertig@x", true]]]);
  kaputt = false; // später lesbar: gerettet, dann aus dem Postausgang
  await w.SendLater.check();
  await w.SendLater.check();
  assert.deepEqual([w.lokal.mails.map(m => m.raw), w.postausgang.mails.length, w.SendLater.jobs.size, w.gesendet], [[FERTIG], 0, 0, []]);
});

test("Später senden ohne Index des Postausgangs: hat der Nutzer die Kopie selbst gelöscht, fällt der Merker erst, wenn der Postausgang lesbar war", async () => {
  const w = await ohneIndex();
  w.postausgang.mails.splice(w.postausgang.mails.findIndex(m => m.messageId == "fertig@x"), 1);
  await w.SendLater.check();
  assert.equal(w.SendLater.jobs.size, 1); // noch nicht lesbar: nicht sicher, dass keine Kopie mehr liegt
  w.lage.lesbar = true;
  await w.SendLater.check();
  assert.deepEqual([w.postausgang.mails.map(m => m.raw.slice(24)), w.SendLater.jobs.size, w.gesendet], [[w.eigene], 0, []]);
});

test("Später senden ohne Index des Postausgangs: sendet der Nutzer danach aus demselben Fenster selbst später, bekommt seine Mail eine neue Message-ID, der Merker räumt sie nie", async () => {
  const w = await ohneIndex();
  // Thunderbirds eigenes „Später senden“ im selben Fenster (Merker liegt noch)
  w.lage.lesbar = true;
  await w.win.GenericSendMessage(1);
  const neu = w.postausgang.mails.at(-1);
  assert.notEqual(neu.messageId, "fertig@x");
  assert.equal(neu.messageId, w.win.gMsgCompose.compFields.messageId.replace(/^<|>$/g, ""));
  await w.SendLater.check();
  await w.SendLater.check();
  assert.deepEqual([w.postausgang.mails.map(m => m.messageId).sort(), w.SendLater.jobs.size], [["eigene@x", neu.messageId].sort(), 0]);
});

test("Später senden: sperrt der Merker, gilt das auch nach einem (automatischen) Speichern des Entwurfs mit neuer Message-ID", async () => {
  const w = await ohneIndex();
  await w.win.GenericSendMessage(4); // Entwurf gespeichert: Thunderbird erneuert die Message-ID des Fensters
  assert.equal(w.win.gMsgCompose.compFields.messageId, "<entwurf1@x>");
  const senden = w.ablauf.filter(a => a == "senden").length;
  assert.equal(await w.SendLater.schedule(w.win, new Date(Date.now() + 60000)), false);
  assert.deepEqual([w.ablauf.filter(a => a == "senden").length - senden, w.hinweise.at(-1), w.SendLater.jobs.size], [0, HINWEIS_KOPIE, 1]);
});

test("Später senden: schreibt Thunderbird keine neue Message-ID ins Fenster, wird keine Mail angefasst; ist der Postausgang nicht lesbar, soll der Nutzer sie selbst löschen", async () => {
  const w = werkstatt();
  w.context.setTimeout = f => setTimeout(f, 0);
  w.SendLater.reindexLimit = 20;
  w.win.gMsgCompose.compFields.messageId = "<alt@x>";
  legeKopie(w, "alt@x", FERTIG.replace("fertig@x", "alt@x"));
  const senden = w.win.GenericSendMessage;
  w.win.GenericSendMessage = async modus => {
    await senden(modus);
    if (modus == 1) {
      w.win.gMsgCompose.compFields.messageId = "<alt@x>"; // unklar: dieselbe wie vorher
    }
  };
  assert.equal(await w.SendLater.schedule(w.win, new Date(Date.now() + 60000)), false);
  assert.deepEqual([w.postausgang.mails.length, w.SendLater.jobs?.size ?? 0, w.hinweise, w.win.closed], [2, 0, ["This message could not be scheduled. It is still open and has not been sent."], false]);
  // Postausgang danach nicht lesbar
  const v = werkstatt();
  v.context.setTimeout = f => setTimeout(f, 0);
  v.SendLater.reindexLimit = 20;
  const db = v.postausgang.msgDatabase;
  let lesbar = true;
  Object.defineProperty(v.postausgang, "msgDatabase", { get() { if (!lesbar) throw new Error("NS_MSG_ERROR_FOLDER_SUMMARY_OUT_OF_DATE"); return db; } });
  const s2 = v.win.GenericSendMessage;
  v.win.GenericSendMessage = async modus => {
    await s2(modus);
    if (modus == 1) {
      v.win.gMsgCompose.compFields.messageId = "";
      lesbar = false;
    }
  };
  assert.equal(await v.SendLater.schedule(v.win, new Date(Date.now() + 60000)), false);
  assert.deepEqual([v.postausgang.mails.length, v.SendLater.jobs?.size ?? 0, v.hinweise, v.win.__mcCopyId ?? null], [1, 0, [HINWEIS_OHNE_MERKER], null]);
});

test("Später senden: fehlt der Index des Postausgangs nur kurz (neu aufgebaut), klappt das Planen ohne Hinweis und ohne Merker", async () => {
  const w = werkstatt();
  w.context.setTimeout = f => setTimeout(f, 0);
  const db = w.postausgang.msgDatabase;
  let fehlt = 0;
  Object.defineProperty(w.postausgang, "msgDatabase", {
    get() {
      if (fehlt > 0) {
        fehlt--;
        throw new Error("NS_MSG_ERROR_FOLDER_SUMMARY_OUT_OF_DATE");
      }
      return db;
    },
  });
  w.postausgang.updateFolder = () => {}; // kein lokaler Ordner in der Attrappe: Thunderbird baut beim Lesen neu auf
  const senden = w.win.GenericSendMessage;
  w.win.GenericSendMessage = async modus => {
    await senden(modus);
    if (modus == 1) {
      fehlt = 2;
    }
  };
  assert.equal(await w.SendLater.schedule(w.win, new Date(Date.now() + 60000)), true);
  assert.deepEqual([w.hinweise, w.postausgang.mails.length, [...w.SendLater.jobs.values()].map(j => !!j.copy)], [[], 0, [false]]);
});

test("Später senden: ein Hinweis ohne Hauptfenster bleibt im Profil stehen und kommt mit dem ersten Hauptfenster genau einmal, auch nach einem Neustart", () => {
  const { SendLater, context } = lade();
  const gezeigt = [];
  context.Services.prompt = { MODAL_TYPE_WINDOW: 1, asyncAlert: (_b, _m, _t, text) => {
    gezeigt.push(text);
    return Promise.resolve();
  } };
  const fenster = { closed: false, browsingContext: { top: {} } };
  let offen = null; // getMostRecentWindow: zuerst kein Hauptfenster
  context.Services.wm.getMostRecentWindow = () => offen;
  SendLater.tell("rescue-a", "Mail A nicht gesendet");
  SendLater.tell("rescue-a", "Mail A nicht gesendet"); // je Kennung nur einmal
  SendLater.flush();
  assert.deepEqual(gezeigt, []);
  assert.deepEqual([...SendLater.notices()].map(n => n.id), ["rescue-a"]);
  // Neustart: neuer Prüfling, nur die Einstellungen bleiben
  const { SendLater: neu, context: c2 } = lade({ prefs: { "extensions.mailcards.sendLaterNotices": context.Services.prefs.getStringPref("extensions.mailcards.sendLaterNotices") } });
  c2.Services.prompt = context.Services.prompt;
  c2.Services.wm.getMostRecentWindow = () => offen;
  neu.flush();
  assert.deepEqual(gezeigt, []);
  offen = fenster;
  neu.flush();
  neu.flush();
  assert.deepEqual(gezeigt, ["Mail A nicht gesendet"]);
  assert.equal(neu.notices().length, 0);
});

test("Später senden: Retten ohne Hauptfenster legt die Mail in die Entwürfe und merkt sich den Hinweis, mit Hauptfenster kommt er einmal", async () => {
  const k = kopierer("sofort");
  const gezeigt = [];
  k.context.Services.prompt = { MODAL_TYPE_WINDOW: 1, asyncAlert: (_b, _m, _t, text) => {
    gezeigt.push(text);
    return Promise.resolve();
  } };
  let offen = null;
  k.context.Services.wm.getMostRecentWindow = () => offen;
  const rest = Object.assign(Object.create(k.SendLater), { readJob: async () => MAIL, localFolder: () => k.entwuerfe, dropJob: async () => {} });
  await rest.rescue({ id: "j" });
  assert.deepEqual(gezeigt, []);
  assert.equal(rest.notices().length, 1);
  offen = { closed: false, browsingContext: { top: {} } };
  rest.flush();
  rest.flush();
  assert.equal(gezeigt.length, 1);
});

test("Später senden: während des Planens ist das Fenster gesperrt (Thunderbirds Sendeweg beginnt wie bei „Senden“ frei) und der Schließknopf des Systems wird abgewiesen; danach ist es wieder frei", async () => {
  const w = werkstatt();
  let abgewiesen = null;
  w.lage.zwischen = modus => {
    if (modus == 4) { // zwischen fertiger Mail und Entwurf
      abgewiesen = false;
      w.horcher.get("close")?.({ target: w.win, preventDefault: () => { abgewiesen = true; }, stopImmediatePropagation() {} });
    }
  };
  assert.equal(await w.SendLater.schedule(w.win, new Date(Date.now() + 3600000)), true);
  assert.deepEqual([...w.sperrenBeiSchritt], [false, true]);
  assert.equal(abgewiesen, true);
  assert.equal(w.horcher.has("close"), false);
});

test("Später senden: eine Sperre, die Thunderbird selbst gesetzt hat, bleibt beim abgewiesenen Planen stehen", async () => {
  const w = werkstatt();
  w.win.gWindowLocked = true;
  assert.equal(await w.SendLater.schedule(w.win, new Date(Date.now() + 3600000)), false);
  assert.deepEqual([w.win.gWindowLocked, w.sperren.length], [true, 0]);
});

test("Später senden: scheitert das Planen, wird die Sperre des Fensters wieder gelöst", async () => {
  const w = werkstatt({ panne: "entwurf" });
  assert.equal(await w.SendLater.schedule(w.win, new Date(Date.now() + 3600000)), false);
  assert.equal(w.win.gWindowLocked, false);
  assert.equal(w.sperren.at(-1), false);
});

test("Später senden: ist das Fenster zwischen fertiger Mail und Entwurf trotzdem weg, liegt die fertige Mail mit Hinweis als Entwurf in den Lokalen Ordnern", async () => {
  const w = werkstatt({ panne: "weg" });
  assert.equal(await w.SendLater.schedule(w.win, new Date(Date.now() + 3600000)), false);
  assert.deepEqual([w.lokal.mails.map(m => m.raw), w.hinweise.length, w.dateien.size, w.gesendet, w.postausgang.mails.length], [[FERTIG], 1, 0, [], 0]);
});

// Beenden mit geänderter geplanter Mail: Thunderbirds Beobachter der Verfassen-Fenster (fragt ComposeCanClose),
// Beenden und Neuplanen sind Attrappen. zuerst: das Fenster fragt vor dem Beobachter von halo (Reihenfolge ist offen)
async function beendenAufbau({ zuerst = true, neuplanen = true, zweite = false } = {}) {
  const { SendLater, context } = lade();
  const { Services, Cc } = context;
  const FRAGE = "quit-application-requested";
  Object.assign(context.Ci.nsIAppStartup, { eAttemptQuit: 2, eRestart: 16 });
  Services.tm.dispatchToMainThread = fn => setImmediate(fn);
  Cc["@mozilla.org/supports-PRBool;1"].createInstance = () => ({ data: false, QueryInterface() { return this; } });
  const beobachter = [], anfragen = [], beendet = [];
  Services.obs.addObserver = (o, t) => t == FRAGE && beobachter.push(o);
  Services.obs.removeObserver = (o, t) => t == FRAGE && beobachter.splice(beobachter.indexOf(o), 1);
  Services.obs.notifyObservers = (subject, t, data) => {
    anfragen.push(data);
    (zuerst ? [...beobachter].reverse() : beobachter).forEach(o => o.observe(subject, t, data));
  };
  Services.startup.quit = mode => beendet.push(mode);
  context.enhancer = { restorers: [] };
  // geändert, gespeichert, nicht neu geplant (stale); Neuplanen glückt nach kurzer Zeit oder scheitert
  const plan = { job: { stale: true } };
  const win = { __mcPlan: plan, gContentChanged: false, gMsgCompose: {} };
  SendLater.replan = async w => {
    await new Promise(r => setTimeout(r, 5));
    w.__mcPlan.job.stale = !neuplanen;
    return neuplanen;
  };
  beobachter.push({ observe: subject => { // Thunderbird: ComposeCanClose des Fensters, „false“ bricht das Beenden ab
    if (!SendLater.canClose(win, () => true)) {
      subject.data = true;
    }
  } });
  if (zweite) { // wie Thunderbird: nach einer Ablehnung fragt das nächste Fenster nicht mehr
    const zwei = { __mcPlan: { job: { stale: true } }, gContentChanged: false, gMsgCompose: {} };
    beobachter.push({ observe: subject => {
      if (!subject.data && !SendLater.canClose(zwei, () => true)) {
        subject.data = true;
      }
    } });
    beobachter[0].observe = (o => subject => !subject.data && o(subject))(beobachter[0].observe);
  }
  SendLater.observeQuit();
  const beenden = async data => {
    const subject = { data: false, QueryInterface() { return this; } };
    context.Services.obs.notifyObservers(subject, FRAGE, data);
    await new Promise(r => setTimeout(r, 60));
    return subject.data;
  };
  return { SendLater, beenden, anfragen, beendet };
}

for (const zuerst of [true, false]) {
  test(`Später senden: Beenden mit geänderter geplanter Mail wird nach dem Neuplanen fortgesetzt (Fenster fragt ${zuerst ? "vor" : "nach"} halo)`, async () => {
    const b = await beendenAufbau({ zuerst });
    assert.equal(await b.beenden("data"), true); // erste Anfrage abgelehnt
    assert.deepEqual([...b.anfragen], ["data", "data"]); // nach dem Neuplanen kommt sie erneut
    assert.deepEqual([...b.beendet], [2]); // und wird nicht abgelehnt
  });
}

test("Später senden: scheitert das Neuplanen beim Beenden, bleibt Thunderbird offen; ein Neustart bleibt ein Neustart", async () => {
  const b = await beendenAufbau({ neuplanen: false });
  await b.beenden("data");
  assert.deepEqual([[...b.anfragen], [...b.beendet]], [["data"], []]);
  const c = await beendenAufbau();
  await c.beenden("restart");
  assert.deepEqual([...c.beendet], [18]);
});

test("Später senden: zwei geänderte geplante Mails – das Beenden wird nach beiden fortgesetzt", async () => {
  const b = await beendenAufbau({ zweite: true });
  await b.beenden("data");
  assert.deepEqual([[...b.anfragen], [...b.beendet]], [["data", "data", "data"], [2]]);
});
