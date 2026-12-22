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
