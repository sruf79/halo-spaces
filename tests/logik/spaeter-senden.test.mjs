// Später senden (SendLater, extension/api/mail.js): die interne Kopfzeile geht nicht an die Empfänger
import { test } from "node:test";
import assert from "node:assert/strict";
import { lade } from "./lader.mjs";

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

// Nachbau eines Entwurfsordners für SendLater.check(): ein fälliger Entwurf, Postausgang und Löschen als Attrappe
function pruefling(loeschen) {
  const { SendLater, context } = lade();
  context.Services.io.offline = false;
  context.Ci.nsMsgMessageFlags.Expunged = 0x8;
  context.Ci.nsMsgMessageFlags.IMAPDeleted = 0x200000;
  const props = { "x-halo-send-at": String(Date.now() - 1000) };
  const hdr = { flags: 0, getStringProperty: k => props[k] ?? "", setStringProperty: (k, v) => { props[k] = v; } };
  const folder = { server: { type: "imap" }, msgDatabase: { enumerateMessages: () => [hdr] }, deleteMessages: msgs => loeschen(msgs) };
  const eingestellt = [];
  SendLater.draftFolders = async () => [folder];
  SendLater.outbox = () => ({});
  SendLater.refresh = async () => true;
  SendLater.jobs = new Map();
  SendLater.queueWithoutHeader = async h => {
    eingestellt.push(h);
    return true;
  };
  return { SendLater, eingestellt };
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
  Object.assign(context.Ci.nsMsgMessageFlags, { Expunged: 0x8, IMAPDeleted: 0x200000 });
  context.Ci.nsIMsgCompDeliverMode = { Now: 0, Later: 1, SaveAsDraft: 4 };
  let kennung = 0;
  context.Services.uuid.generateUUID = () => ({ toString: () => `{plan-${++kennung}}` });
  const ablauf = [], dateien = new Map(), gesendet = [], hinweise = [];
  context.PathUtils = { profileDir: "/p", join: (...t) => t.join("/"), parent: f => f.slice(0, f.lastIndexOf("/")) };
  context.IOUtils = {
    exists: async f => [...dateien.keys()].some(k => k == f || k.startsWith(f + "/")),
    getChildren: async d => [...dateien.keys()].filter(k => k.startsWith(d + "/")),
    makeDirectory: async () => {},
    write: async (f, b) => {
      if (panne == "datei") {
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
  const ordner = (URI, server) => {
    const mails = [];
    const f = {
      URI, server: { type: server }, mails,
      msgDatabase: { enumerateMessages: () => [...mails], getMsgHdrForMessageID: id => mails.find(m => m.messageId == id) || null },
      getUriForMsg: h => `${URI}#${h.messageId}`,
      deleteMessages: (msgs, _w, endgueltig) => {
        ablauf.push(`loeschen ${URI} ${endgueltig}`);
        for (const m of msgs) {
          mails.splice(mails.indexOf(m), 1);
        }
      },
      lege: (messageId, raw, props = {}) => {
        const h = { messageId, raw, flags: 0, folder: f, getStringProperty: k => props[k] ?? "", setStringProperty: (k, v) => { props[k] = v; } };
        mails.push(h);
        return h;
      },
    };
    return f;
  };
  const entwuerfe = ordner("entwuerfe", typ), postausgang = ordner("postausgang", "none");
  SendLater.draftFolders = async () => [entwuerfe];
  SendLater.outbox = SendLater.laterFolder = () => postausgang;
  SendLater.refresh = async () => true;
  SendLater.readRaw = async h => h.raw;
  SendLater.notify = text => hinweise.push(text);
  SendLater.queueRaw = async raw => {
    gesendet.push(raw);
    return true;
  };
  context.MailServices.folderLookup = { getFolderForURL: uri => (uri == "entwuerfe" ? entwuerfe : null) };
  const horcher = new Map(), kopf = new Map();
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
    async GenericSendMessage(modus) {
      if (modus == 1) {
        ablauf.push("senden");
        if (panne == "abbruch") {
          horcher.get("compose-prepare-message-completed")?.({ detail: { exception: new Error("Send aborted by the user") } });
          return;
        }
        if (panne == "senden") {
          return;
        }
        fields.messageId = "<fertig@x>";
        fields.forcePlainText = true;
        postausgang.lege("fertig@x", "X-Mozilla-Status: 0800\r\n" + fertig, { origURIs: "mail#1", queuedDisposition: "replied" });
        win.gContentChanged = false;
        win.close();
        return;
      }
      ablauf.push(`entwurf nur Text: ${fields.forcePlainText}`);
      fields.messageId = "<entwurf@x>";
      if (panne != "entwurf") {
        entwuerfe.lege("entwurf@x", "Entwurf", { "x-halo-scheduled": kopf.get("x-halo-scheduled") });
      }
    },
  };
  return { SendLater, context, win, kopf, ablauf, dateien, gesendet, hinweise, entwuerfe, postausgang };
}
const byteText = b => String.fromCharCode(...b);

test("Später senden: Planen nimmt die fertige Mail von Thunderbirds Sendeweg, legt sie als Datei ab, speichert den Entwurf und schließt erst dann", async () => {
  const w = werkstatt();
  const at = Date.now() + 3600000;
  assert.equal(await w.SendLater.schedule(w.win, new Date(at)), true);
  assert.deepEqual(w.ablauf, ["empfaenger", "senden", "schliessen gehalten", "datei", "entwurf nur Text: false", "loeschen postausgang true", "zu"]);
  assert.equal(byteText(w.dateien.get("/p/halo-spaces/send-later/plan-1.eml")), FERTIG);
  const job = JSON.parse(w.dateien.get("/p/halo-spaces/send-later/plan-1.json"));
  assert.deepEqual([job.at, job.messageId, job.folder, job.origURIs, job.disposition], [at, "entwurf@x", "entwuerfe", "mail#1", "replied"]);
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

test("Später senden: Entwurf aus einer früheren Fassung geht weiter hinaus, einer, aus dem sich die Mail nicht wie gedacht senden lässt, nicht", async () => {
  const w = werkstatt();
  const alt = raw => w.entwuerfe.lege("alt@x", raw, { "x-halo-send-at": String(Date.now() - 1000) });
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

test("Sendezeit in der Karte: heute, morgen, sonst ganzes Datum; „Morgen“ nur bei geplanten Mails", () => {
  for (const [locale, heute, morgen] of [["en-US", "Today", "Tomorrow"], ["de", "Heute", "Morgen"], ["fr", "Aujourd’hui", "Demain"], ["es", "Hoy", "Mañana"], ["it", "Oggi", "Domani"]]) {
    const { appleListDate, context } = lade({ locale });
    context.Services.intl.DateTimeFormat = function (_, opts) {
      return new Intl.DateTimeFormat("de-DE", opts);
    };
    const jetzt = new Date(2026, 11, 22, 15, 0);
    const text = (tag, planned) => appleListDate(new Date(2026, 11, tag, 8, 0).getTime(), jetzt, planned);
    assert.equal(text(22, true), `${heute}, 08:00`);
    assert.equal(text(23, true), `${morgen}, 08:00`);
    assert.equal(text(24, true), "24.12.2026, 08:00");
    assert.equal(text(23), "23.12.2026, 08:00");
    assert.equal(text(21, true), text(21));
  }
});
