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
  context.setTimeout = f => (f(), 1); // Warten nach dem Auffrischen vom Server: sofort
  const inhalt = [...hdrs];
  const folder = { URI: "imap://halo@example.invalid/Drafts", server: { type: "imap" }, msgDatabase: { enumerateMessages: () => [...inhalt] },
    deleteMessages: msgs => loeschen(msgs, inhalt), updateFolder() {} };
  const eingestellt = [], hinweise = [];
  SendLater.draftFolders = async () => [folder];
  SendLater.outbox = () => ({});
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

test("Später senden: ein IMAP-Entwurfsordner wird erst erfasst, wenn er frisch vom Server gelesen ist; bis dahin geht nichts hinaus und kommt kein Hinweis", async () => {
  const alt = entwurf("alt@example.invalid", Date.now() - VIERTEL - 1000);
  const x = pruefling(() => {}, [alt], { ids: [], told: [], altPending: "all" });
  await x.SendLater.check(false);
  assert.deepEqual([gesendet(x), x.hinweise], [[], []]);
  await x.SendLater.check(true);
  assert.deepEqual([gesendet(x), x.hinweise], [["alt@example.invalid"], []]);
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
    SendLater.remember("<neu@example.invalid>");
    assert.equal(JSON.stringify(SendLater.proof().ids), JSON.stringify(["neu@example.invalid"]));
  }
});

test("Später senden: eigener Absender nur mit der Adresse einer eigenen Identität", () => {
  const { SendLater } = lade();
  const own = new Set(["halo@example.invalid"]);
  assert.deepEqual(["Halo <HALO@example.invalid>", "halo@example.invalid", "Mallory <mallory@example.invalid>", "\"halo@example.invalid\" <mallory@example.invalid>", ""]
    .map(a => SendLater.ownSender(a, own)), [true, true, false, false, false]);
});
