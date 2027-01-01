// Ordnernamen wie Apple und die Zeitkurve der Animationen (erfundene Ordner)
import { test } from "node:test";
import assert from "node:assert/strict";
import { lade } from "./lader.mjs";

const lokal = { type: "none", prettyName: "Local Folders" };
function umgebung(locale = "en-US") {
  const l = lade({ locale });
  l.context.Ci = { nsMsgFolderFlags: { Inbox: 1, Drafts: 2, SentMail: 4, Junk: 8, Trash: 16, Archive: 32, Templates: 64, Virtual: 128 } };
  l.context.MailServices = { accounts: { localFoldersServer: lokal } };
  return l;
}
const ordner = (name, flags = 0, mehr = {}) => ({
  name, prettyName: name, URI: `imap://x@mail.example/${name}`, server: { type: "imap", prettyName: "Firma" },
  getFlag: f => !!(flags & f), ...mehr,
});

test("Ordnername: Rollen wie Apple, eigene Ordner unverändert", () => {
  const u = umgebung();
  assert.equal(u.appleFolderName(ordner("INBOX", 1)), "Inbox");
  assert.equal(u.appleFolderName(ordner("Trash", 16)), "Bin");
  assert.equal(u.appleFolderName(ordner("Projekte")), "Projekte");
  assert.equal(u.appleFolderTitle(ordner("INBOX", 1)), "Inbox – Firma");
  assert.equal(u.appleFolderTitle(ordner("Rest", 0, { server: null })), "Rest");
  assert.equal(u.appleFolderTitle(ordner("Trash", 16, { server: lokal })), "Bin – On My Mac");
});

test("Ordnername: andere Sprachen behalten Thunderbirds Namen", () => {
  const u = umgebung("fr-FR");
  assert.equal(u.appleFolderName(ordner("Corbeille", 16)), "Corbeille");
  assert.equal(u.appleFolderTitle(ordner("Corbeille", 16, { server: lokal })), "Corbeille – Local Folders");
});

test("Ordnername: gemeinsame Suchordner, „Starred“ und „Send Later“", () => {
  const u = umgebung();
  const smart = (name, flags) => ordner(name, flags, { URI: `mailbox://nobody@smart%20mailboxes/${name}` });
  assert.equal(u.appleFolderTitle(smart("Inbox", 1)), "All Inboxes");
  assert.equal(u.appleFolderTitle(smart("Sent", 4)), "All Sent");
  assert.equal(u.appleFolderName(smart("Junk", 8)), "Junk");
  const alle = ordner(u.STARRED_FOLDER_NAME, 128, { server: lokal, parent: { isServer: true } });
  const konto = ordner(u.STARRED_FOLDER_NAME, 128, { parent: { isServer: true } });
  assert.equal(u.appleFolderName(alle), "All Starred");
  assert.equal(u.appleFolderName(konto), "Starred");
  assert.equal(u.appleFolderTitle(alle), "All Starred");
  assert.equal(u.appleFolderTitle(konto), "Starred – Firma");
  assert.equal(u.appleFolderName(ordner(u.SCHEDULED_FOLDER_NAME, 128)), "Send Later");
  assert.equal(u.starredOfAccount({ get parent() { throw new Error("weg"); } }), false);
});

test("Zeitkurve: Enden fest, linear bleibt linear, Verlauf steigt", () => {
  const { cubicBezier } = umgebung();
  const linear = cubicBezier(0.25, 0.25, 0.75, 0.75);
  for (const x of [0.1, 0.33, 0.5, 0.9]) {
    assert.ok(Math.abs(linear(x) - x) < 1e-4, String(x));
  }
  const weich = cubicBezier(0.42, 0, 0.58, 1);
  assert.equal(weich(-1), 0);
  assert.equal(weich(0), 0);
  assert.equal(weich(2), 1);
  assert.ok(Math.abs(weich(0.5) - 0.5) < 1e-4);
  assert.ok(weich(0.25) < 0.25 && weich(0.75) > 0.75);
});
