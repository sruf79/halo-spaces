// Später senden: liegen gebliebene Mails im Postausgang erneut anstoßen (Board UxaNY): Abstand, höchstens ein
// erneuter Anstoß je Mail, „Queued“ zählt nicht, offline und laufender Versand halten auf
import { test } from "node:test";
import assert from "node:assert/strict";
import { lade } from "./lader.mjs";

const { outboxRetryPick: pick, SEND_OUTBOX_RETRY } = lade();
const outboxRetryPick = a => [...pick(a)]; // (Feld aus dem vm-Kontext: für deepEqual kopieren)
const basis = () => ({ now: 10 * SEND_OUTBOX_RETRY, kicked: 0, offline: false, sending: false, copying: false,
  mails: [{ id: "a", queued: false }], kicks: new Map() });

test("liegen gebliebene Mail ohne Queued: Anstoß", () => {
  assert.deepEqual(outboxRetryPick(basis()), ["a"]);
});

test("Abstand: vor Ablauf von 5 Minuten kein Anstoß, danach wieder möglich", () => {
  const b = basis();
  b.kicked = b.now - SEND_OUTBOX_RETRY + 1;
  assert.deepEqual(outboxRetryPick(b), []);
  b.kicked = b.now - SEND_OUTBOX_RETRY;
  assert.deepEqual(outboxRetryPick(b), ["a"]);
});

test("höchstens ein erneuter Anstoß je Message-ID", () => {
  const b = basis();
  b.kicks.set("a", 1);
  assert.deepEqual(outboxRetryPick(b), []);
});

test("neue Mail neben einer schon angestoßenen: beide, die neue ist der Grund", () => {
  const b = basis();
  b.mails.push({ id: "b", queued: false });
  b.kicks.set("a", 1);
  assert.deepEqual(outboxRetryPick(b), ["a", "b"]);
});

test("zurückgehaltene Mails (Queued) zählen nie", () => {
  const b = basis();
  b.mails = [{ id: "q", queued: true }];
  assert.deepEqual(outboxRetryPick(b), []);
});

test("offline, laufender Versand, laufendes Kopieren: kein Anstoß", () => {
  for (const k of ["offline", "sending", "copying"]) {
    assert.deepEqual(outboxRetryPick({ ...basis(), [k]: true }), [], k);
  }
});

test("leerer Postausgang: kein Anstoß", () => {
  assert.deepEqual(outboxRetryPick({ ...basis(), mails: [] }), []);
});
