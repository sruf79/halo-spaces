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
      URI, server: { type: server }, mails,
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
  SendLater.queueRaw = async (raw, ziel) => {
    if (ziel == lokal) {
      lokal.lege("lokal@x", raw);
    } else {
      gesendet.push(raw);
    }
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
        if (lage.panne == "abbruch") {
          horcher.get("compose-prepare-message-completed")?.({ detail: { exception: new Error("Send aborted by the user") } });
          return;
        }
        if (lage.panne == "senden") {
          return;
        }
        fields.messageId = "<fertig@x>";
        fields.forcePlainText = true;
        postausgang.lege("fertig@x", "X-Mozilla-Status: 0800\r\n" + fertig, { origURIs: "mail#1", queuedDisposition: "replied" }).flags = 0x800;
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
        h.mime2DecodedSubject = "Halo Plan";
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
  return { SendLater, context, win, kopf, horcher, ablauf, dateien, gesendet, hinweise, entwuerfe, postausgang, lokal, lage, neustart, kontoWeg };
}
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

test("Später senden: während des Planens weist das Fenster den Schließknopf („close“) ab und ist nach jedem Schritt gesperrt; scheitert das Planen, wird es wieder entsperrt", async () => {
  for (const panne of ["", "entwurf"]) {
    const w = werkstatt({ panne });
    const sperre = [], abgewiesen = [];
    w.win.ToggleWindowLock = an => sperre.push(an);
    const echt = w.win.GenericSendMessage;
    w.win.GenericSendMessage = async modus => {
      w.horcher.get("close")?.({ target: w.win, preventDefault: () => abgewiesen.push(modus) });
      return echt(modus);
    };
    assert.equal(await w.SendLater.schedule(w.win, new Date(Date.now() + 60000)), !panne);
    assert.deepEqual(abgewiesen, [1, 4]);
    assert.deepEqual(sperre, panne ? [true, true, false] : [true, true]);
    assert.equal(w.horcher.has("close"), false); // danach schließt das Fenster wieder normal
  }
});

test("Später senden: geht das Fenster zwischen fertiger Mail und Entwurf trotzdem zu, liegt die fertige Mail mit einem Hinweis in den lokalen Entwürfen", async () => {
  const w = werkstatt();
  const echt = w.win.GenericSendMessage;
  w.win.GenericSendMessage = async modus => {
    if (modus == 4) {
      w.win.closed = true; // erzwungen geschlossen, der Entwurf wird nicht mehr gespeichert
      return;
    }
    return echt(modus);
  };
  assert.equal(await w.SendLater.schedule(w.win, new Date(Date.now() + 60000)), false);
  await w.SendLater.check(true);
  assert.deepEqual([w.lokal.mails.map(m => m.raw), w.hinweise.length, w.dateien.size, w.gesendet, w.postausgang.mails.length], [[FERTIG], 1, 0, [], 0]);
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
  assert.equal(byteText(w.dateien.get("/p/halo-spaces/send-later/plan-1.eml")), FERTIG);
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

test("Später senden, Bearbeiten: ohne Hauptfenster gespeichert und nicht neu geplant – der Hinweis wartet im Profil und kommt nach dem Neustart mit Hauptfenster genau einmal", async () => {
  const w = await geoeffnet();
  let fenster = false; // Hauptfenster offen?
  w.SendLater.notify = text => fenster && w.hinweise.push(text) > 0;
  await w.win.GenericSendMessage(9); // automatisch gespeichert
  w.win.closed = true; // Hauptfenster schon zu, Verfassen-Fenster mit „Nicht speichern“ geschlossen
  await w.SendLater.check();
  await w.SendLater.check();
  const offen = () => JSON.parse(w.context.Services.prefs.getStringPref("extensions.mailcards.sendLaterNotices", "[]")).length;
  assert.deepEqual([w.gesendet.length, w.hinweise.length, offen(), w.entwuerfe.mails.length], [0, 0, 1, 1]);
  w.neustart();
  fenster = true;
  await w.SendLater.check(true);
  await w.ruhe();
  await w.SendLater.check(true);
  await w.ruhe();
  assert.deepEqual([w.gesendet.length, w.hinweise, offen(), w.entwuerfe.mails.length],
    [0, ["A scheduled message was not sent. It is in Drafts: open it and send it again."], 0, 1]);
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

// Beenden mit einer geänderten, gespeicherten geplanten Mail im offenen Fenster; Thunderbirds Beobachter und das Beenden
// sind Attrappen (zuletzt angemeldet kommt zuerst dran, wie in Thunderbird). panne: das Neuplanen scheitert
async function beendeGeoeffnet(data, panne = "") {
  const w = await geoeffnet();
  const { context } = w;
  const FRAGE = "quit-application-requested";
  Object.assign(context.Ci.nsIAppStartup, { eAttemptQuit: 2, eRestart: 16 });
  context.Services.tm.dispatchToMainThread = fn => setImmediate(fn);
  const merker = () => ({ data: false, QueryInterface() { return this; } });
  context.Cc["@mozilla.org/supports-PRBool;1"].createInstance = merker;
  const beobachter = [], anfragen = [], beendet = [];
  context.Services.obs.addObserver = (o, t) => t == FRAGE && beobachter.push(o);
  context.Services.obs.removeObserver = (o, t) => t == FRAGE && beobachter.splice(beobachter.indexOf(o), 1);
  context.Services.obs.notifyObservers = (subject, t, d) => {
    if (t == FRAGE) {
      anfragen.push(d);
      [...beobachter].reverse().forEach(o => o.observe(subject, t, d));
    }
  };
  context.Services.startup.quit = mode => beendet.push(mode);
  w.SendLater.observeQuit?.();
  // Verfassen-Fenster wie Thunderbird: fragt ComposeCanClose, „nein“ sagt das Beenden ab
  beobachter.push({ observe: subject => {
    if (!subject.data && !w.win.closed && !w.win.ComposeCanClose()) {
      subject.data = true;
    }
  } });
  await w.win.GenericSendMessage(4); // geändert und gespeichert, noch nicht neu geplant
  w.lage.panne = panne;
  const erste = merker();
  context.Services.obs.notifyObservers(erste, FRAGE, data);
  for (let i = 0; i < 40; i++) {
    await new Promise(r => setImmediate(r));
  }
  return { ...w, erste, anfragen, beendet };
}

test("Später senden, Bearbeiten: Beenden mit geänderter, gespeicherter geplanter Mail – nach dem Neuplanen wird das Beenden fortgesetzt, ein Neustart bleibt ein Neustart", async () => {
  for (const [data, modus] of [[null, 2], ["restart", 18]]) {
    const w = await beendeGeoeffnet(data);
    assert.equal(w.erste.data, true); // die erste Anfrage sagt canClose ab, um neu zu planen
    assert.deepEqual([w.win.closed, [...w.SendLater.jobs.values()].map(j => [j.id, !!j.stale])], [true, [["plan-2", false]]]);
    assert.deepEqual([w.anfragen, w.beendet], [[data, data], [modus]]);
  }
});

test("Später senden, Bearbeiten: scheitert beim Beenden das Neuplanen, bleibt Thunderbird offen", async () => {
  const w = await beendeGeoeffnet(null, "senden");
  assert.deepEqual([w.erste.data, w.win.closed, w.anfragen.length, w.beendet], [true, false, 1, []]);
});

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

test("Später senden: zurück und wieder vor – unter alt Geplantes ohne Nachweis geht nie, ein drei Tage überfälliger Auftrag geht in der ersten frischen Runde", async () => {
  const w = await geplant({}, 3 * 24 * 60 * 60 * 1000);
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
  const lesen = w.postausgang.msgDatabase.enumerateMessages;
  let erster = true;
  w.postausgang.msgDatabase.enumerateMessages = () => {
    if (erster) {
      erster = false;
      throw new Error("NS_ERROR_NOT_INITIALIZED");
    }
    return lesen();
  };
  assert.equal(await w.SendLater.schedule(w.win, new Date(Date.now() + 60000)), true);
  assert.deepEqual([w.postausgang.mails.length, w.SendLater.jobs.size, w.win.closed], [0, 1, true]);
});

test("Später senden: scheitert das Planen, und die Kopie ist nicht zu löschen, ohne dass ein Merker entsteht, heißt der Hinweis, sie selbst zu löschen", async () => {
  const w = werkstatt();
  w.context.setTimeout = f => setTimeout(f, 0);
  w.postausgang.deleteMessages = () => {}; // Kopie bleibt liegen
  w.SendLater.readRaw = async () => {
    throw new Error("message not readable"); // scheitert vor dem Merker
  };
  assert.equal(await w.SendLater.schedule(w.win, new Date(Date.now() + 60000)), false);
  assert.deepEqual([w.postausgang.mails.length, (w.SendLater.jobs?.size ?? 0), w.dateien.size, w.hinweise, w.win.closed], [1, 0, 0, [HINWEIS_OHNE_MERKER], false]);
});

test("Später senden: baut Thunderbird still nichts und liegt schon eine eigene Mail mit gleicher Message-ID im Postausgang, ist nichts geplant und seine Mail unberührt", async () => {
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
  return { SendLater, aufrufe, mails, dateien, abschluesse, postausgang, entwuerfe, laeufe };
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
  k.mails.push({ messageId: "kopie@x", flags: 0x10000 });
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

// ---- Zeitgeber (tick): gelesen wird nur nach Änderungen, zu fälligen Zeiten und alle 10 Minuten zur Sicherheit
// Uhr des Prüflings verstellbar; liefert die neue Zeit (Date.now im Kontext von mail.js)
const stellbar = context => {
  const D = vm.runInContext("Date", context);
  const echt = D.now.bind(D);
  let plus = 0;
  D.now = () => echt() + plus;
  return (ms = 0) => {
    plus += ms;
    return D.now();
  };
};
// Durchläufe durch einen Ordner zählen
const durchlaeufe = folder => {
  const db = folder.msgDatabase, echt = db.enumerateMessages;
  let n = 0;
  db.enumerateMessages = () => {
    n++;
    return echt();
  };
  return () => n;
};
const rundeFertig = async S => {
  while (S.busy) {
    await new Promise(r => setTimeout(r, 1));
  }
};
// eine Runde des Zeitgebers zur Zeit now; true: es wurde gelesen
const takt = async (S, now) => {
  const gelesen = S.tick(now);
  await rundeFertig(S);
  return gelesen;
};

test("Später senden, Zeitgeber: ohne geplante Mail liest der erste tick jeden Entwurfsordner einmal, zehn weitere über 5 Minuten nicht mehr, nach 10 Minuten einmal zur Sicherheit", async () => {
  const w = werkstatt();
  const vor = stellbar(w.context), n = durchlaeufe(w.entwuerfe);
  assert.equal(await takt(w.SendLater, vor()), true);
  assert.equal(n(), 1);
  const ruhe = [];
  for (let i = 0; i < 10; i++) {
    ruhe.push(await takt(w.SendLater, vor(30000)));
  }
  assert.deepEqual([n(), ruhe.filter(Boolean).length], [1, 0]);
  assert.equal(await takt(w.SendLater, vor(5 * 60000 + 1000)), true);
  assert.equal(n(), 2);
  assert.equal(await takt(w.SendLater, vor(30000)), false);
});

test("Später senden, Zeitgeber: geplante Mail – vor der Sendezeit ruht er, zur Sendezeit geht sie genau einmal; danach eine Runde für die eigenen Änderungen, dann Ruhe", async () => {
  const w = await geplant({}, -60000);
  const vor = stellbar(w.context), n = durchlaeufe(w.entwuerfe);
  w.SendLater.touch(w.entwuerfe); // Meldung des Ordners, in dem der Auftrag seinen Entwurf hat
  assert.equal(await takt(w.SendLater, vor()), true);
  assert.equal(await takt(w.SendLater, vor(30000)), false);
  assert.equal(w.gesendet.length, 0);
  assert.equal(await takt(w.SendLater, vor(31000)), true);
  assert.equal(w.gesendet.length, 1);
  await takt(w.SendLater, vor(30000));
  const bisher = n();
  assert.equal(await takt(w.SendLater, vor(30000)), false);
  assert.deepEqual([w.gesendet.length, n()], [1, bisher]);
});

test("Später senden, Zeitgeber: Planen, Absagen (saveJob, dropJob), check(true) während einer Runde und Meldungen eines Entwurfsordners lassen den nächsten tick lesen; fremde Ordner nicht", async () => {
  const w = werkstatt();
  const vor = stellbar(w.context);
  await takt(w.SendLater, vor());
  assert.equal(await takt(w.SendLater, vor(30000)), false);
  w.SendLater.touch({ URI: "anderswo", isSpecialFolder: () => false });
  assert.equal(await takt(w.SendLater, vor(30000)), false);
  w.SendLater.touch({ URI: "irgendwo/Drafts", isSpecialFolder: flag => flag == w.context.Ci.nsMsgFolderFlags.Drafts });
  assert.equal(await takt(w.SendLater, vor(30000)), true);
  await w.SendLater.saveJob({ id: "j", at: Date.now() + 3600000, messageId: "j@x", folder: "entwuerfe" });
  assert.equal(await takt(w.SendLater, vor(30000)), true);
  await w.SendLater.dropJob({ id: "j" });
  assert.equal(await takt(w.SendLater, vor(30000)), true);
  // eine Bitte um eine volle Runde, während eine läuft, geht nicht verloren
  w.SendLater.busy = true;
  await w.SendLater.check(true);
  w.SendLater.busy = false;
  assert.equal(await takt(w.SendLater, vor(30000)), true);
  assert.equal(await takt(w.SendLater, vor(30000)), false);
});

test("Später senden, Zeitgeber: fälliger Entwurf im Verfassen-Fenster offen – jeder tick liest, nach dem Schließen geht er hinaus", async () => {
  const w = await geplant();
  const vor = stellbar(w.context);
  w.SendLater.openDrafts = () => new Set(["plan-1"]);
  w.SendLater.touch(w.entwuerfe);
  assert.equal(await takt(w.SendLater, vor()), true);
  assert.equal(await takt(w.SendLater, vor(30000)), true);
  assert.equal(w.gesendet.length, 0);
  w.SendLater.openDrafts = () => new Set();
  assert.equal(await takt(w.SendLater, vor(30000)), true);
  assert.equal(w.gesendet.length, 1);
});

test("Später senden, Zeitgeber: Entwurf ohne Nachweis – vor Ablauf der 15 Minuten ruht er, danach genau ein Hinweis", async () => {
  const x = pruefling(() => {}, [entwurf("fremd@example.invalid", Date.now() - 1000)], { ids: [], told: [], altPending: [] });
  x.SendLater.laterFolder = () => ({ msgDatabase: { enumerateMessages: () => [] } });
  const vor = stellbar(x.context);
  assert.equal(await takt(x.SendLater, vor()), true);
  assert.equal(await takt(x.SendLater, vor(9 * 60000)), false);
  assert.deepEqual(x.hinweise, []);
  assert.equal(await takt(x.SendLater, vor(7 * 60000)), true);
  assert.deepEqual([x.hinweise, x.eingestellt.length], [["fremd@example.invalid"], 0]);
});

test("Später senden, Zeitgeber: scheitert der Abruf bei fälliger Mail, versucht es der nächste tick wieder; ein nachgelesener Auftrag geht in der nächsten Runde", async () => {
  const w = await geplant();
  const vor = stellbar(w.context);
  w.SendLater.refresh = async () => false;
  w.SendLater.touch(w.entwuerfe);
  assert.equal(await takt(w.SendLater, vor()), true);
  assert.equal(await takt(w.SendLater, vor(30000)), true);
  assert.equal(w.gesendet.length, 0);
  w.SendLater.refresh = async () => true;
  assert.equal(await takt(w.SendLater, vor(30000)), true);
  assert.equal(w.gesendet.length, 1);
  // Kennung ohne Auftrag (Update ohne Neustart): nach dem Nachlesen sofort die nächste Runde
  const b = await geplant();
  const vorB = stellbar(b.context);
  b.SendLater.jobs.delete("plan-1");
  const kennung = "0123abcd-0123-4abc-8def-0123456789ab";
  b.entwuerfe.mails[0].setStringProperty("x-halo-scheduled", `${b.job.at} ${kennung}`);
  b.dateien.set(`/p/halo-spaces/send-later/${kennung}.json`, JSON.stringify({ ...b.job, id: kennung }));
  b.dateien.set(`/p/halo-spaces/send-later/${kennung}.eml`, b.dateien.get("/p/halo-spaces/send-later/plan-1.eml"));
  await b.SendLater.check(); // gewöhnliche Runde: liest die Datei nach
  assert.equal(b.gesendet.length, 0);
  assert.equal(await takt(b.SendLater, vorB(30000)), true);
  assert.equal(b.gesendet.length, 1);
});

test("Später senden, Zeitgeber: zurückgestellte Uhr, offenes Kopieren und liegengebliebene Kopie lassen ihn nicht ruhen", async () => {
  const w = werkstatt();
  const vor = stellbar(w.context);
  await takt(w.SendLater, vor());
  assert.equal(await takt(w.SendLater, vor(30000)), false);
  assert.equal(await takt(w.SendLater, vor(-11 * 60000)), true);
  assert.equal(await takt(w.SendLater, vor(30000)), false);
  w.SendLater.hung.set("postausgang <x@x>", "wait");
  assert.equal(await takt(w.SendLater, vor(30000)), true);
  w.SendLater.hung.clear();
  w.SendLater.copiesCleared = false;
  w.SendLater.clearCopies = async () => {}; // Kopie lässt sich nicht entfernen
  assert.equal(await takt(w.SendLater, vor(30000)), true);
  assert.equal(await takt(w.SendLater, vor(30000)), true);
});

test("Später senden, Zeitgeber: die Zeile „Send Later“ wird nach einer Runde ohne Änderung nicht neu gezählt, nach dem Senden einmal", async () => {
  const w = await geplant();
  const vor = stellbar(w.context);
  let gezaehlt = 0;
  w.context.enhancer = { restorers: [], countScheduled: () => gezaehlt++ };
  try {
    w.SendLater.touch(w.entwuerfe);
    assert.equal(await takt(w.SendLater, vor()), true);
    assert.deepEqual([w.gesendet.length, gezaehlt], [1, 1]);
    await takt(w.SendLater, vor(30000)); // Runde nach den eigenen Änderungen
    await takt(w.SendLater, vor(11 * 60000)); // Sicherheitsrunde
    assert.equal(gezaehlt, 1);
    await w.SendLater.check(true); // volle Runde (Start, nach dem Planen): zählt
    assert.equal(gezaehlt, 2);
  } finally {
    w.context.enhancer = null;
  }
});

test("Später senden, Zeitgeber: start() hängt den Zeitgeber an tick und einen Ordner-Lauscher an, der Abbau nimmt beides weg und beginnt neu", async () => {
  const w = werkstatt();
  const lauscher = [];
  w.context.MailServices.mailSession = { AddFolderListener: l => lauscher.push(l), RemoveFolderListener: l => lauscher.splice(lauscher.indexOf(l), 1) };
  const enhancer = { restorers: [], countScheduled() {} };
  w.context.enhancer = enhancer;
  w.context.Services.wm.getMostRecentWindow = () => ({});
  const intervalle = [];
  Object.assign(w.context, { setInterval: f => { intervalle.push(f); return 1; }, clearInterval() {}, setTimeout: () => 2, clearTimeout() {} });
  try {
    w.SendLater.start();
    assert.equal(lauscher.length, 1);
    let getickt = 0;
    w.SendLater.tick = () => getickt++;
    intervalle[0]();
    assert.equal(getickt, 1);
    w.SendLater.dirty = false;
    lauscher[0].onMessageAdded({ URI: "x", isSpecialFolder: () => true });
    assert.equal(w.SendLater.dirty, true);
    w.SendLater.dirty = false;
    lauscher[0].onFolderPropertyFlagChanged({ folder: { URI: "x", isSpecialFolder: () => true } }, "Flags", 0, w.context.Ci.nsMsgMessageFlags.IMAPDeleted);
    assert.equal(w.SendLater.dirty, true);
    w.SendLater.nextDue = 5;
    w.SendLater.dirty = false;
    enhancer.restorers.splice(0).forEach(r => r());
    assert.deepEqual([lauscher.length, w.SendLater.dirty, w.SendLater.nextDue], [0, true, 0]);
  } finally {
    enhancer.restorers.splice(0).forEach(r => r());
    w.context.enhancer = null;
  }
});

// ---- geplante Mail nicht mehr geplant: Entwurf verschwindet, ohne dass es in diesem Thunderbird geschah
const NICHT_MEHR = "“Halo Plan” is no longer scheduled and will not be sent. Its draft was changed, moved or deleted, possibly on another device. If it is still in Drafts, open it and schedule it again.";

for (const typ of ["imap", "none"]) {
  test(`Später senden: Entwurf von außen ersetzt (neue Message-ID, ohne Kopfzeile; ${typ}) – ein einziger Hinweis mit Betreff, nichts im Postausgang, auch nach drei Runden und einem Neustart`, async () => {
    const w = await geplant({ typ }, -60000);
    assert.equal(w.job.subject, "Halo Plan");
    const [alt] = w.entwuerfe.mails.splice(0);
    const neu = w.entwuerfe.lege("anderswo@x", "Subject: Halo Plan\r\n\r\nam Handy geändert\r\n");
    neu.mime2DecodedSubject = alt.mime2DecodedSubject;
    for (let i = 0; i < 3; i++) {
      await w.SendLater.check();
    }
    w.neustart();
    await w.SendLater.check();
    w.job.at = Date.now() - 1000; // auch zur Sendezeit nichts
    await w.SendLater.check(true);
    assert.deepEqual([w.hinweise, w.gesendet, w.postausgang.mails.length, w.entwuerfe.mails], [[NICHT_MEHR], [], 0, [neu]]);
  });
}

test("Später senden: Entwurf hier verschoben oder in einem lokalen Ordner gelöscht (Lauscher gemeldet) – kein Hinweis; ein Löschen, das IMAP meldet, gilt als anderswo", async () => {
  const w = await geplant({}, -60000);
  const [alt] = w.entwuerfe.mails.splice(0);
  w.SendLater.goneHere([alt], true); // verschoben (auch IMAP „in den Papierkorb“)
  await w.SendLater.check();
  await w.SendLater.check(true);
  assert.deepEqual([w.hinweise, w.gesendet, w.SendLater.jobs.get("plan-1").gone], [[], [], true]);
  const l = await geplant({ typ: "none" }, -60000);
  const [lokal] = l.entwuerfe.mails.splice(0);
  l.SendLater.goneHere([lokal], false);
  await l.SendLater.check();
  await l.SendLater.check(true);
  assert.deepEqual([l.hinweise, l.gesendet], [[], []]);
  const i = await geplant({}, -60000);
  const [imap] = i.entwuerfe.mails.splice(0);
  i.SendLater.goneHere([imap], false); // IMAP meldet so auch das Verschwinden am Server
  await i.SendLater.check();
  await i.SendLater.check();
  assert.deepEqual(i.hinweise, [NICHT_MEHR]);
});

test("Später senden: hat ein zweiter Rechner mit halo den Entwurf übernommen (gleicher Betreff, fremde Kennung), kommt kein Hinweis; eine schon vor dem Update abgesagte Planung bleibt still", async () => {
  const w = await geplant({}, -60000);
  w.entwuerfe.mails.splice(0);
  const neu = w.entwuerfe.lege("zweiter@x", "Subject: Halo Plan\r\n\r\nText\r\n", { "x-halo-scheduled": `${w.job.at} 0123abcd-0123-4abc-8def-0123456789ab` });
  neu.mime2DecodedSubject = "Halo Plan";
  await w.SendLater.check();
  await w.SendLater.check();
  await w.SendLater.check(true);
  assert.deepEqual([w.hinweise, w.gesendet], [[], []]);
  // abgesagt in einer früheren Fassung (gone ohne lost): kein Hinweis nach dem Update
  const a = await geplant({}, -60000);
  a.entwuerfe.mails.splice(0);
  a.job.gone = true;
  await a.SendLater.saveJob(a.job);
  await a.SendLater.check(true);
  await a.SendLater.check(true);
  assert.deepEqual(a.hinweise, []);
});

test("Später senden: taucht der Entwurf nach dem Hinweis wieder auf, ist die Mail wieder geplant und geht hinaus; ein zweites Verschwinden bringt keinen zweiten Hinweis", async () => {
  const w = await geplant({ typ: "none" }, -60000);
  const [alt] = w.entwuerfe.mails.splice(0);
  await w.SendLater.check();
  assert.equal(w.hinweise.length, 1);
  w.entwuerfe.mails.push(alt);
  await w.SendLater.check();
  assert.deepEqual([!!w.SendLater.jobs.get("plan-1").gone, w.SendLater.jobs.get("plan-1").told], [false, true]);
  w.entwuerfe.mails.splice(0);
  await w.SendLater.check();
  await w.SendLater.check(true);
  assert.equal(w.hinweise.length, 1);
  w.entwuerfe.mails.push(alt);
  w.job.at = Date.now() - 1000;
  alt.setStringProperty("x-halo-scheduled", `${w.job.at} plan-1`);
  await w.SendLater.check();
  assert.equal(w.gesendet.length, 1);
});

for (const typ of ["none", "imap"]) {
  test(`Später senden: Entwurfsordner gerade nicht lesbar (${typ}, msgDatabase wirft) – kein Hinweis „nicht mehr geplant“, nichts abgesagt; wieder lesbar geht die Mail genau einmal hinaus`, async () => {
    const w = await geplant({ typ }, -60000);
    const db = Object.getOwnPropertyDescriptor(w.entwuerfe, "msgDatabase");
    Object.defineProperty(w.entwuerfe, "msgDatabase", { configurable: true, get() { throw new Error("NS_MSG_ERROR_FOLDER_SUMMARY_OUT_OF_DATE"); } });
    await w.SendLater.check();
    await w.SendLater.check(true);
    const job = w.SendLater.jobs.get("plan-1");
    assert.deepEqual([w.hinweise, w.gesendet.length, !!job.gone, !!job.lost, !!job.told], [[], 0, false, false, false]);
    Object.defineProperty(w.entwuerfe, "msgDatabase", db);
    w.job.at = Date.now() - 1000;
    w.entwuerfe.mails[0].setStringProperty("x-halo-scheduled", `${w.job.at} plan-1`);
    await w.SendLater.check();
    await w.SendLater.check();
    assert.deepEqual([w.hinweise, w.gesendet.length], [[], 1]);
  });
}

test("Später senden: Entwurfsordner gelöscht oder umbenannt, Konto noch da – nach 5 Minuten genau ein Hinweis „nicht mehr geplant“, nichts im Postausgang, danach ruht der Zeitgeber statt alle 30 s eine volle Runde", async () => {
  const w = await geplant({}, -60000);
  w.context.MailServices.folderLookup.getFolderForURL = () => null; // Ordner weg, das Konto (allServers) bleibt
  w.SendLater.draftFolders = async () => [];
  const vor = stellbar(w.context);
  w.SendLater.touch(w.entwuerfe);
  assert.equal(await takt(w.SendLater, vor()), true);
  assert.deepEqual([w.hinweise, w.gesendet.length], [[], 0]); // in der ersten Runde fehlend: noch kein Hinweis
  assert.equal(await takt(w.SendLater, vor(30000)), true); // gewartet wird mit Runden alle 30 s
  assert.deepEqual(w.hinweise, []);
  await takt(w.SendLater, vor(5 * 60 * 1000));
  assert.deepEqual([w.hinweise, w.gesendet.length], [[NICHT_MEHR], 0]);
  await takt(w.SendLater, vor(30000)); // Runde für die eigenen Änderungen (Auftrag gespeichert)
  assert.equal(await takt(w.SendLater, vor(30000)), false);
  assert.equal(await takt(w.SendLater, vor(30000)), false);
  await w.SendLater.check(true);
  assert.deepEqual([w.hinweise, w.gesendet.length], [[NICHT_MEHR], 0]);
});

test("Später senden, Zeitgeber: ohne Hauptfenster festgehaltene Hinweise kommen in Ruhe spätestens mit dem nächsten tick (30 s), sobald ein Hauptfenster offen ist", async () => {
  // festgehalten im Profil (tell)
  const w = werkstatt();
  let fenster = false;
  w.SendLater.notify = text => fenster && w.hinweise.push(text) > 0;
  const vor = stellbar(w.context);
  await takt(w.SendLater, vor());
  assert.equal(await takt(w.SendLater, vor(30000)), false);
  w.SendLater.tell("Festgehalten", "id-1");
  assert.deepEqual(w.hinweise, []);
  fenster = true;
  await takt(w.SendLater, vor(30000));
  assert.deepEqual(w.hinweise, ["Festgehalten"]);
  // Entwurf ohne Nachweis (tellNotSent ohne Hauptfenster nicht gezeigt)
  const x = pruefling(() => {}, [entwurf("fremd@example.invalid", Date.now() - VIERTEL - 1000)], { ids: [], told: [], altPending: [] });
  x.SendLater.laterFolder = () => ({ msgDatabase: { enumerateMessages: () => [] } });
  let offen = false;
  x.context.Services.wm.getMostRecentWindow = () => (offen ? { closed: false } : null);
  x.SendLater.tellNotSent = h => offen && x.hinweise.push(h.messageId) > 0;
  const vorX = stellbar(x.context);
  assert.equal(await takt(x.SendLater, vorX()), true);
  assert.equal(await takt(x.SendLater, vorX(30000)), false); // ohne Fenster keine Dauerrunde
  assert.deepEqual(x.hinweise, []);
  offen = true;
  await takt(x.SendLater, vorX(30000));
  assert.deepEqual(x.hinweise, ["fremd@example.invalid"]);
  assert.equal(await takt(x.SendLater, vorX(30000)), false);
});

const UNLESBAR = "“Halo Plan” has not been sent yet because its drafts folder cannot be read. Open the folder so Thunderbird can repair it; the message will then be sent.";
test("Später senden: bleibt ein lokaler Entwurfsordner mit fälliger Mail unlesbar, wird sein Neuaufbau angestoßen (höchstens alle 5 Minuten) und nach 15 Minuten genau einmal Bescheid gegeben; wieder lesbar geht die Mail genau einmal hinaus", async () => {
  const w = await geplant({ typ: "none" });
  const vor = stellbar(w.context);
  const db = Object.getOwnPropertyDescriptor(w.entwuerfe, "msgDatabase");
  Object.defineProperty(w.entwuerfe, "msgDatabase", { configurable: true, get() { throw new Error("NS_MSG_ERROR_FOLDER_SUMMARY_OUT_OF_DATE"); } });
  let aufbau = 0;
  w.entwuerfe.updateFolder = () => { aufbau++; };
  await w.SendLater.check();
  await w.SendLater.check();
  assert.deepEqual([aufbau, w.hinweise, w.gesendet.length], [1, [], 0]);
  vor(5 * 60 * 1000);
  await w.SendLater.check();
  assert.deepEqual([aufbau, w.hinweise], [2, []]);
  vor(10 * 60 * 1000);
  await w.SendLater.check();
  vor(5 * 60 * 1000);
  await w.SendLater.check();
  await w.SendLater.check(true);
  assert.deepEqual([w.hinweise, w.gesendet.length, !!w.SendLater.jobs.get("plan-1").gone], [[UNLESBAR], 0, false]);
  Object.defineProperty(w.entwuerfe, "msgDatabase", db);
  await w.SendLater.check();
  await w.SendLater.check();
  assert.deepEqual([w.hinweise, w.gesendet.length], [[UNLESBAR], 1]);
});

test("Später senden: lokaler Entwurfsordner gelöscht, aber noch als Entwurfsordner eingetragen (ESR 153: leeres Ordnerobjekt, Verzeichnis nicht lesbar) – gilt als fehlend: genau ein Hinweis „nicht mehr geplant“, nichts im Postausgang", async () => {
  const w = await geplant({ typ: "none" });
  w.context.MailServices.folderLookup.getFolderForURL = () => null; // nicht im Ordnerbaum, das Konto bleibt
  // draftFolders liefert ihn weiter (getOrCreateFolderForURL), sein Verzeichnis ist nicht lesbar
  Object.defineProperty(w.entwuerfe, "msgDatabase", { configurable: true, get() { throw new Error("NS_ERROR_FILE_NOT_FOUND"); } });
  const vor = stellbar(w.context);
  await w.SendLater.check();
  vor(5 * 60 * 1000); // fehlend gilt erst in einer späteren Runde nach 5 Minuten
  await w.SendLater.check();
  await w.SendLater.check(true);
  assert.deepEqual([w.hinweise, w.gesendet.length], [[NICHT_MEHR], 0]);
});

test("Später senden: kennt Thunderbird den Entwurfsordner eines Auftrags in einer Runde nicht (Ordner noch nicht eingelesen, vom Server einmal nicht aufgelistet), kommt kein Hinweis; wieder da geht die Mail genau einmal hinaus; die Ordner des Kontos werden vorher eingelesen", async () => {
  const w = await geplant({});
  const echt = w.context.MailServices.folderLookup.getFolderForURL;
  w.context.MailServices.folderLookup.getFolderForURL = () => null;
  w.SendLater.draftFolders = async () => [];
  await w.SendLater.check();
  await w.SendLater.check(true);
  assert.deepEqual([w.hinweise, w.gesendet.length], [[], 0]);
  w.context.MailServices.folderLookup.getFolderForURL = echt;
  w.SendLater.draftFolders = async () => [w.entwuerfe];
  await w.SendLater.check();
  await w.SendLater.check();
  assert.deepEqual([w.hinweise, w.gesendet.length], [[], 1]);
  // erst nach dem Einlesen der Ordner des Kontos bekannt: gleich in derselben Runde gesendet
  const e = await geplant({});
  let eingelesen = false;
  e.context.MailServices.folderLookup.getFolderForURL = uri => (eingelesen && uri == "entwuerfe" ? e.entwuerfe : null);
  e.context.MailServices.accounts.allServers[0].rootFolder = { get descendants() { eingelesen = true; return []; } };
  e.SendLater.draftFolders = async () => [];
  await e.SendLater.check();
  assert.deepEqual([e.hinweise, e.gesendet.length], [[], 1]);
});

test("Später senden: über 7 Tage überfällig und Entwurfsordner beim Start unbekannt – die Startrunde räumt den Auftrag nicht weg; nach 5 Minuten genau ein Hinweis „nicht mehr geplant“, nichts im Postausgang", async () => {
  const w = await geplant({}, 8 * 24 * 60 * 60 * 1000);
  w.context.MailServices.folderLookup.getFolderForURL = () => null; // Ordner (noch) nicht bekannt, das Konto bleibt
  w.SendLater.draftFolders = async () => [];
  const vor = stellbar(w.context);
  await w.SendLater.check(true); // Startrunde: alle Ordner gelten als frisch gelesen
  assert.equal(w.SendLater.jobs.has("plan-1"), true);
  assert.equal(w.dateien.has("/p/halo-spaces/send-later/plan-1.eml"), true);
  assert.deepEqual([w.hinweise, w.gesendet.length], [[], 0]);
  vor(5 * 60 * 1000);
  await w.SendLater.check();
  await w.SendLater.check(true);
  assert.deepEqual([w.hinweise, w.gesendet.length], [[NICHT_MEHR], 0]);
});

test("Später senden: über 7 Tage überfällig, Hinweis „nicht mehr geplant“ schon gegeben, Neustart, Entwurfsordner fehlt weiter – die Startrunde räumt den Auftrag samt fertiger Mail weg, kein zweiter Hinweis, auch wenn der Ordner später wieder auftaucht", async () => {
  const w = await geplant({}, 8 * 24 * 60 * 60 * 1000);
  const echt = w.context.MailServices.folderLookup.getFolderForURL;
  w.context.MailServices.folderLookup.getFolderForURL = () => null; // Ordner gelöscht oder umbenannt, das Konto bleibt
  w.SendLater.draftFolders = async () => [];
  const vor = stellbar(w.context);
  await w.SendLater.check(true);
  vor(5 * 60 * 1000);
  await w.SendLater.check();
  assert.deepEqual([w.hinweise, w.SendLater.jobs.get("plan-1")?.told], [[NICHT_MEHR], true]);
  w.neustart();
  w.SendLater.absent.clear(); // nach dem Neustart ist der Ordner wieder nur vorgemerkt
  await w.SendLater.check(true); // Startrunde
  assert.equal(w.SendLater.jobs.has("plan-1"), false);
  assert.equal(w.dateien.has("/p/halo-spaces/send-later/plan-1.eml"), false);
  assert.deepEqual([w.hinweise, w.gesendet.length], [[NICHT_MEHR], 0]);
  // Wochen später taucht der Ordner samt Entwurf wieder auf: es geht nichts hinaus
  w.context.MailServices.folderLookup.getFolderForURL = echt;
  w.SendLater.draftFolders = async () => [w.entwuerfe];
  vor(14 * 24 * 60 * 60 * 1000);
  await w.SendLater.check(true);
  await w.SendLater.check(true);
  assert.deepEqual([w.hinweise, w.gesendet.length, w.postausgang.mails.length], [[NICHT_MEHR], 0, 0]);
});

test("Später senden: geplanten Entwurf gelöscht (abgesagt), danach lokaler Entwurfsordner unlesbar – auch nach 15 Minuten kein Hinweis „wird danach gesendet“, kein Neuaufbau, nichts im Postausgang", async () => {
  const w = await geplant({ typ: "none" });
  w.entwuerfe.mails.length = 0; // Entwurf gelöscht: abgesagt
  await w.SendLater.check();
  assert.equal(!!w.SendLater.jobs.get("plan-1").gone, true);
  assert.deepEqual([w.hinweise, w.gesendet.length], [[NICHT_MEHR], 0]);
  const vor = stellbar(w.context);
  Object.defineProperty(w.entwuerfe, "msgDatabase", { configurable: true, get() { throw new Error("NS_MSG_ERROR_FOLDER_SUMMARY_OUT_OF_DATE"); } });
  let aufbau = 0;
  w.entwuerfe.updateFolder = () => { aufbau++; };
  await w.SendLater.check();
  vor(20 * 60 * 1000);
  await w.SendLater.check();
  await w.SendLater.check(true);
  assert.deepEqual([w.hinweise, w.gesendet.length, aufbau], [[NICHT_MEHR], 0, 0]);
});

test("Später senden: Start über 15 Minuten nach der Sendezeit mit unlesbarem Entwurfsordner – Bescheid erst, wenn er ab dem ersten unlesbaren Stand 15 Minuten unlesbar bleibt; gelöschter Ordner (ESR 153) bekommt nur „nicht mehr geplant“", async () => {
  const w = await geplant({ typ: "none" }, 20 * 60 * 1000);
  const vor = stellbar(w.context);
  Object.defineProperty(w.entwuerfe, "msgDatabase", { configurable: true, get() { throw new Error("NS_MSG_ERROR_FOLDER_SUMMARY_OUT_OF_DATE"); } });
  let aufbau = 0;
  w.entwuerfe.updateFolder = () => { aufbau++; };
  await w.SendLater.check(true); // Startrunde: Neuaufbau angestoßen, noch kein Bescheid
  assert.deepEqual([aufbau, w.hinweise], [1, []]);
  vor(14 * 60 * 1000);
  await w.SendLater.check();
  assert.deepEqual(w.hinweise, []);
  vor(60 * 1000);
  await w.SendLater.check();
  await w.SendLater.check();
  assert.deepEqual([w.hinweise, w.gesendet.length], [[UNLESBAR], 0]);
  // Nebenfall: Ordner gelöscht, aber noch als Entwurfsordner eingetragen
  const g = await geplant({ typ: "none" }, 20 * 60 * 1000);
  g.context.MailServices.folderLookup.getFolderForURL = () => null;
  Object.defineProperty(g.entwuerfe, "msgDatabase", { configurable: true, get() { throw new Error("NS_ERROR_FILE_NOT_FOUND"); } });
  const vorG = stellbar(g.context);
  await g.SendLater.check(true);
  vorG(5 * 60 * 1000);
  await g.SendLater.check();
  await g.SendLater.check(true);
  assert.deepEqual([g.hinweise, g.gesendet.length], [[NICHT_MEHR], 0]);
});
