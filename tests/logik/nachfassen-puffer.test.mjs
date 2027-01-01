// Nachfassen (FollowUp in extension/api/mail.js): gemerktes Ergebnis, neue Suche im Hintergrund, Anlässe zum Verwerfen
import { test } from "node:test";
import assert from "node:assert/strict";
import { lade } from "./lader.mjs";

const runde = () => new Promise(r => setImmediate(r));
const MINUTE = 60 * 1000;

// scan() wird von Hand beendet; gezeichnet zählt die Hinweise je Fenster
function aufbau() {
  const { FollowUp, context } = lade();
  const suchen = [], gezeichnet = [];
  let jetzt = 1e12;
  context.Date = class extends Date {
    static now() { return jetzt; }
  };
  FollowUp.scan = () => new Promise((fertig, scheitert) => suchen.push({ fertig, scheitert }));
  FollowUp.render = w => gezeichnet.push(w.name);
  FollowUp.alive = hdr => !hdr.weg;
  const fenster = (name, closed = false) => {
    const w = { name, closed, setTimeout: fn => fn() };
    FollowUp.windows.add(w);
    return w;
  };
  const mfn = context.MailServices.mfn = { msgsDeleted: 1, msgsMoveCopyCompleted: 2, msgAdded: 4, hoerer: [],
    addListener(l, was) { this.hoerer.push([l, was]); }, removeListener(l) { this.hoerer = this.hoerer.filter(h => h[0] != l); } };
  return { FollowUp, context, suchen, gezeichnet, fenster, mfn, weiter: ms => { jetzt += ms; } };
}

test("Nachfassen: die erste Frage startet eine Suche, weitere warten auf dieselbe; danach gilt das Ergebnis zehn Minuten", async () => {
  const { FollowUp, suchen, gezeichnet, fenster, weiter } = aufbau();
  fenster("a");
  const hdr = { messageId: "m" };
  assert.equal(FollowUp.current(), null);
  assert.equal(FollowUp.current(), null);
  assert.equal(suchen.length, 1);
  suchen[0].fertig(hdr);
  await runde();
  assert.deepEqual(gezeichnet, ["a"]);
  weiter(10 * MINUTE - 1);
  assert.equal(FollowUp.current(), hdr);
  assert.equal(suchen.length, 1);
  weiter(1);
  assert.equal(FollowUp.current(), hdr, "bis zum neuen Ergebnis bleibt das alte stehen");
  assert.equal(suchen.length, 2);
});

test("Nachfassen: eine inzwischen gelöschte oder beantwortete Mail wird nicht mehr gezeigt", async () => {
  const { FollowUp, suchen } = aufbau();
  const hdr = { messageId: "m" };
  FollowUp.current();
  suchen[0].fertig(hdr);
  await runde();
  hdr.weg = true;
  assert.equal(FollowUp.current(), null);
});

test("Nachfassen: wird während der Suche verworfen, zählt ihr Ergebnis nicht und die nächste Frage sucht neu", async () => {
  const { FollowUp, suchen } = aufbau();
  FollowUp.current();
  FollowUp.invalidate();
  suchen[0].fertig({ messageId: "alt" });
  await runde();
  assert.equal(FollowUp.cache, null);
  assert.equal(FollowUp.current(), null);
  assert.equal(suchen.length, 2);
});

test("Nachfassen: eine gescheiterte Suche gilt als „nichts gefunden“ und wiederholt sich nicht sofort", async () => {
  const { FollowUp, suchen } = aufbau();
  FollowUp.current();
  suchen[0].scheitert(new Error("gesperrt"));
  await runde();
  assert.equal(FollowUp.current(), null);
  assert.equal(suchen.length, 1);
});

test("Nachfassen: geschlossene Fenster fallen heraus, die übrigen werden neu gezeichnet", () => {
  const { FollowUp, gezeichnet, fenster } = aufbau();
  fenster("zu", true);
  fenster("offen");
  FollowUp.renderAll();
  assert.deepEqual(gezeichnet, ["offen"]);
  assert.equal(FollowUp.windows.size, 1);
});

test("Nachfassen: Löschen, Verschieben und eine Antwort auf die gezeigte Mail verwerfen den Hinweis, Kopieren und fremde Mails nicht", () => {
  const { FollowUp, mfn } = aufbau();
  FollowUp.watch();
  FollowUp.watch();
  assert.deepEqual(mfn.hoerer.map(h => h[1]), [7]);
  const [[l]] = mfn.hoerer;
  const mail = (messageId, ...refs) => ({ messageId, numReferences: refs.length, getStringReference: i => refs[i] });
  const verworfen = tat => {
    FollowUp.cache = { time: 0, hdr: { messageId: "m" } };
    tat();
    return FollowUp.cache === null;
  };
  const kaputt = { get messageId() { throw new Error("ungültig"); } };
  const faelle = [
    [true, () => l.msgsDeleted([mail("x"), mail("m")])], [false, () => l.msgsDeleted([mail("x")])], [true, () => l.msgsDeleted([kaputt])], [false, () => l.msgsDeleted(null)],
    [true, () => l.msgsMoveCopyCompleted(true, [mail("m")])], [false, () => l.msgsMoveCopyCompleted(false, [mail("m")])],
    [true, () => l.msgAdded(mail("neu", "x", "m"))], [false, () => l.msgAdded(mail("neu", "x"))], [false, () => l.msgAdded(mail("neu"))],
  ];
  faelle.forEach(([soll, tat]) => assert.equal(verworfen(tat), soll, String(tat)));
  // ohne gezeigte Mail gibt es nichts zu verwerfen
  const gen = FollowUp.gen;
  FollowUp.cache = null;
  l.msgsDeleted([kaputt]);
  l.msgAdded(mail("neu", "m"));
  assert.equal(FollowUp.gen, gen);
});

test("Nachfassen: der Beobachter bleibt, solange ein Fenster offen ist, und geht mit dem letzten", () => {
  const { FollowUp, mfn, fenster } = aufbau();
  const w = fenster("a");
  FollowUp.watch();
  FollowUp.unwatch();
  assert.equal(mfn.hoerer.length, 1);
  w.closed = true;
  FollowUp.unwatch();
  FollowUp.unwatch();
  assert.deepEqual([mfn.hoerer.length, FollowUp.listener], [0, null]);
});
