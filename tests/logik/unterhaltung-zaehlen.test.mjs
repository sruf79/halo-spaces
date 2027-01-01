// Reine Funktionen aus api/unterhaltung.js: dieselbe Mail, Zahl der Mails einer angezeigten Konversation
import { test } from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { lade } from "./lader.mjs";

const { context } = lade();
const [sameMail, total, update] = ["sameMail", "conversationTotal", "updateConversationCount"].map(n => vm.runInContext(n, context));

const mail = (messageKey, uri) => ({ messageKey, folder: uri ? { URI: uri } : null });

test("sameMail: gleicher Ordner und Schlüssel auch als zweites Objekt", () => {
  const a = mail(5, "mailbox://a");
  assert.equal(sameMail(a, a), true);
  assert.equal(sameMail(a, mail(5, "mailbox://a")), true);
  assert.equal(sameMail(a, mail(6, "mailbox://a")), false);
  assert.equal(sameMail(a, mail(5, "mailbox://b")), false);
  assert.equal(sameMail(a, null), false);
  assert.equal(sameMail(mail(5), mail(5)), false);
});

test("Zahl der Mails: Karten samt noch nicht gezeigten älteren", () => {
  const zaehler = { textContent: "" };
  const box = { __mcRest: [1, 2], querySelectorAll: () => ({ length: 3 }), querySelector: () => zaehler };
  assert.equal(total(box), 5);
  assert.equal(total({ querySelectorAll: () => ({ length: 1 }) }), 1);
  update(box);
  assert.equal(zaehler.textContent, "5 messages");
  update(null);
  update({ querySelector: () => null });
});
