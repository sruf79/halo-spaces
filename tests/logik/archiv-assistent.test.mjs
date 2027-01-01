// Assistent „Konto lokal archivieren“ (ArchiveAccount.openWizard in extension/api/import.js): Übersicht, Kontowahl,
// Lauf, Abbruch und Abschluss; Konten, Fenster und der Lauf selbst sind Attrappen
import { test } from "node:test";
import assert from "node:assert/strict";
import { lade } from "./lader.mjs";
import { fenster } from "./minidom.mjs";
import { bekannterFehler } from "./bekannt.mjs";

const SEITE = "resource://mailcards/about/archive.html";
const ruhe = async () => { for (let i = 0; i < 5; i++) await new Promise(r => setImmediate(r)); };
const ordner = (name, count, depth = 0, size = count * 1e6) => ({ name, count, depth, size, folder: { URI: `x://${name}` } });
const konto = (key, type = "imap") => {
  const server = { key, type, prettyName: `Konto ${key}` };
  server.rootFolder = { isServer: true, server };
  return server;
};

function aufbau({ konten = [konto("a"), konto("b")], plaene = {}, extras = {}, frei = 50e9, gewaehlt, geladen = true } = {}) {
  const h = lade();
  const { ArchiveAccount: A, context } = h;
  context.Cu.isDeadWrapper = x => !!x?.tot;
  context.MailServices = { accounts: { accounts: [...konten, null].map(incomingServer => ({ incomingServer })) } };
  A.plan = s => plaene[s.key] || [];
  A.extras = s => extras[s.key] || [];
  A.archiveBytes = A.archiveCount = () => 0;
  A.freeSpace = () => frei;
  A.stuck = () => false;
  const hw = fenster(), main = fenster();
  Object.assign(hw.document, { documentURI: geladen ? SEITE : "about:blank", readyState: "complete" });
  hw.close = () => (hw.closed = true);
  main.openDialog = (...x) => (main.dialog = x, hw);
  assert.equal(A.openWizard(main, gewaehlt), hw);
  main.weiter(30);
  const q = s => hw.document.body.querySelector(s), knoepfe = hw.document.body.querySelectorAll("button");
  return { h, A, hw, main, q, doc: hw.document, abbruch: knoepfe[0], start: knoepfe[1],
    zeilen: () => hw.document.body.querySelectorAll("tr").map(t => t.children.map(c => c.textContent)),
    lagen: () => hw.document.body.querySelectorAll("tr").map(t => t.dataset.state),
    text: () => q(".summary").textContent };
}
// ein Lauf, den der Test selbst beendet
function laufend(a) {
  const l = {};
  a.A.run = (server, win, status, progress) => {
    Object.assign(l, { server, status, progress });
    a.A.running = l.job = { stop: false };
    return new Promise(r => (l.ende = async job => { a.A.running = null; r(job && Object.assign(l.job, job)); await ruhe(); }));
  };
  a.start.feuere("click");
  return l;
}
const plaene = { a: [ordner("Eingang", 3), ordner("Alt", 1, 1)], b: [ordner("Post", 7)] };
const fertig = (ok = true) => ({ name: "Konto a (Archive)", folders: 2, copied: 4, failed: ok ? [] : ["Alt"],
  results: [{ name: "Eingang", URI: "x://Eingang", ok: true }, { name: "Alt", URI: "x://Alt", ok, reason: ok ? null : "missing" }] });

test("Archiv-Assistent: ein schon offenes Fenster kommt nach vorn, kein zweites", () => {
  const { ArchiveAccount: A, context } = lade();
  let vorn = 0;
  const offen = { location: { href: SEITE }, focus: () => vorn++ };
  context.Services.wm.getEnumerator = () => [{ location: null }, offen];
  assert.equal(A.openWizard({ openDialog: () => assert.fail("zweites Fenster") }, null), offen);
  assert.equal(vorn, 1);
});

test("Archiv-Assistent: baut erst auf, wenn die Seite geladen ist; ein geschlossenes Fenster wird nicht weiter abgefragt", () => {
  const a = aufbau({ plaene, geladen: false });
  a.main.weiter(300);
  assert.equal(a.doc.body.childElementCount, 0);
  a.doc.documentURI = SEITE;
  a.main.weiter(30);
  assert.equal(a.q("h1").textContent, "Archive Account Locally");
  assert.deepEqual(a.main.wartend(), []);
  const b = aufbau({ plaene, geladen: false });
  b.hw.closed = true;
  b.main.weiter(30);
  assert.deepEqual(b.main.wartend(), []);
});

test("Archiv-Assistent: nennt nur archivierbare Konten, zeigt das gewünschte und sonst das erste", () => {
  const konten = [konto("a"), konto("n", "none"), konto("b", "pop3")];
  const a = aufbau({ konten, plaene, gewaehlt: konten[2] });
  assert.deepEqual(a.q("select").children.map(o => [o.value, o.textContent]), [["a", "Konto a"], ["b", "Konto b"]]);
  assert.equal(a.q("select").value, "b");
  assert.deepEqual(a.zeilen(), [["Post", "7"]]);
  assert.equal(aufbau({ konten, plaene, gewaehlt: konten[1] }).q("select").value, "a");
});

test("Archiv-Assistent: Übersicht mit Einrückung, Größe und freiem Platz; Kontowechsel rechnet neu", () => {
  const a = aufbau({ plaene });
  assert.deepEqual(a.zeilen(), [["Eingang", "3"], ["Alt", "1"]]);
  assert.deepEqual(a.doc.body.querySelectorAll(".name").map(z => z.style.paddingInlineStart), ["12px", "26px"]);
  assert.equal(a.text(), "4 messages in 2 folders · about 4 MB · 50.0 GB free");
  assert.equal(a.start.disabled, false);
  a.q("select").value = "b";
  a.q("select").feuere("change");
  assert.deepEqual(a.zeilen(), [["Post", "7"]]);
  assert.match(a.text(), /^7 messages in 1 folder · about 7 MB/);
});

test("Archiv-Assistent: ohne Platz, ohne Ordner und ohne Konto bleibt „Start“ gesperrt", () => {
  const eng = aufbau({ plaene, frei: 100e6 });
  assert.equal(eng.start.disabled, true);
  assert.match(eng.text(), /100 MB free · Not enough free space for the copy\.$/);
  assert.equal(aufbau().start.disabled, true);
  const leer = aufbau({ konten: [] });
  assert.equal(leer.start.disabled, true);
  leer.start.feuere("click");
  assert.equal(leer.abbruch.textContent, "Cancel");
});

test("Archiv-Assistent: Kontakte und Kalender stehen als eigene Zeilen, Termine werden nachgezählt", async () => {
  const extras = { a: [{ kind: "contacts", URI: "ab:1", name: "Buch", count: 2 }, { kind: "calendar", URI: "cal:1", name: "Termine", count: null, source: "k" }] };
  const a = aufbau({ extras });
  let zaehle;
  a.A.events = quelle => (assert.equal(quelle, "k"), new Promise(r => (zaehle = r)));
  a.q("select").feuere("change");
  assert.deepEqual(a.zeilen(), [["Buch", "2"], ["Termine", "…"]]);
  assert.match(a.q(".note").textContent, /local address book and calendar\.$/);
  assert.equal(a.start.disabled, false);
  zaehle([1, 2, 3]);
  await ruhe();
  assert.deepEqual(a.zeilen()[1], ["Termine", "3"]);
});

test("Archiv-Assistent: Lauf zeigt Fortschritt und Ergebnis je Ordner; „Done“ schließt", async () => {
  const a = aufbau({ plaene });
  const l = laufend(a);
  assert.equal(l.server.key, "a");
  assert.deepEqual([a.q("select").disabled, a.start.disabled, a.abbruch.textContent], [true, true, "Stop"]);
  let gerollt = 0;
  a.doc.body.querySelectorAll("tr").forEach(t => (t.scrollIntoView = () => gerollt++));
  l.status("Kopiere");
  assert.equal(a.text(), "Kopiere");
  const [e, alt] = plaene.a.map(p => p.folder);
  l.progress(e, { state: "busy", copied: 1, total: 3 });
  l.progress(alt, { state: "busy" });
  l.progress({ URI: "x://fremd" }, { state: "busy" });
  assert.deepEqual(a.zeilen().map(z => z[1]), ["1 / 3", "…"]);
  assert.equal(gerollt, 2);
  l.progress(e, { state: "done", ok: true, archived: 3, total: 3 });
  l.progress(alt, { state: "done", ok: false, archived: 1, total: 1, server: 3, reason: "count-mismatch" });
  assert.deepEqual(a.zeilen().map(z => z[1]), ["3 ✓", "1 / 3 · 2 more on server, maybe marked deleted"]);
  assert.deepEqual(a.lagen(), ["done", "failed"]);
  await l.ende(fertig());
  assert.match(a.text(), /^Archived completely\. 4 messages copied in 2 folders\./);
  assert.deepEqual([a.abbruch.hidden, a.start.disabled, a.start.textContent], [true, false, "Done"]);
  a.start.feuere("click");
  assert.equal(a.hw.closed, true);
});

test("Archiv-Assistent: Zeilen ohne Ergebnis enden als „not copied“, nicht mit ihrer alten Zahl", async () => {
  const a = aufbau({ plaene });
  const l = laufend(a);
  l.progress(plaene.a[0].folder, { state: "done", ok: true, archived: 3, total: 3 });
  a.abbruch.feuere("click");
  assert.equal(l.job.stop, true);
  assert.equal(a.hw.closed, false);
  await l.ende({ ...fertig(), results: [] });
  assert.match(a.text(), /^Archiving stopped\./);
  assert.deepEqual(a.zeilen().map(z => z[1]), ["3 ✓", "not copied"]);
  assert.deepEqual(a.lagen(), ["done", "failed"]);
});

test("Archiv-Assistent: offline beginnt nichts, danach lässt sich neu starten", async () => {
  const a = aufbau({ plaene });
  await laufend(a).ende({ offline: true });
  assert.match(a.text(), /^Thunderbird is offline\./);
  assert.deepEqual([a.q("select").disabled, a.start.disabled, a.abbruch.textContent], [false, false, "Cancel"]);
  assert.deepEqual(a.zeilen(), [["Eingang", "3"], ["Alt", "1"]]);
  await laufend(a).ende(fertig());
  assert.equal(a.start.textContent, "Done");
});

test("Archiv-Assistent: der Hinweis auf den Neustart verschwindet, sobald das alte Kopieren zu Ende ist", async () => {
  const a = aufbau({ plaene });
  const l = laufend(a);
  let haengt = true;
  a.A.stuck = () => haengt;
  await l.ende(fertig(false));
  assert.match(a.text(), /Restart Thunderbird, then archive again\./);
  a.main.weiter(1000);
  assert.match(a.text(), /Restart Thunderbird/);
  haengt = false;
  a.main.weiter(1000);
  assert.doesNotMatch(a.text(), /Restart Thunderbird/);
  assert.deepEqual(a.main.wartend(), []);
});

test("Archiv-Assistent: Schließen hält den Lauf an, danach schreibt nichts mehr ins tote Fenster", async () => {
  const a = aufbau({ plaene });
  const l = laufend(a);
  a.hw.rufe({ type: "unload" }, false);
  assert.equal(l.job.stop, true);
  a.hw.tot = true;
  l.status("spät");
  l.progress(plaene.a[0].folder, { state: "done", ok: true, archived: 3, total: 3 });
  await l.ende(fertig());
  assert.notEqual(a.text(), "spät");
  assert.deepEqual(a.zeilen().map(z => z[1]), ["3", "1"]);
  // vor dem Start: Abbrechen schließt, ein fremder Lauf bleibt
  const b = aufbau({ plaene });
  b.A.running = { stop: false };
  b.hw.rufe({ type: "unload" }, false);
  assert.equal(b.A.running.stop, false);
  b.abbruch.feuere("click");
  assert.equal(b.hw.closed, true);
});

// Fenster während eines Laufs geschlossen und gleich wieder geöffnet: der alte Lauf endet erst nach seinem Ordner, run()
// gibt solange null zurück; das neue Fenster bleibt dann mit gesperrtem „Start“, „Stop“ und ohne jede Meldung stehen
bekannterFehler("Archiv-Assistent: läuft noch ein Archivieren, bleibt „Start“ nach dem Klick benutzbar oder das Fenster sagt, warum nicht", async () => {
  const a = aufbau({ plaene });
  a.A.running = { stop: true };
  const vorher = a.text();
  a.start.feuere("click");
  await ruhe();
  assert.ok(!a.start.disabled || a.text() != vorher);
});
bekannterFehler("Archiv-Assistent: nach dem Ende des früheren Laufs steht wieder die Übersicht da und „Start“ beginnt", async () => {
  const a = aufbau({ plaene });
  const vorher = a.text();
  a.A.running = { stop: true };
  a.start.feuere("click");
  a.start.feuere("click");
  await ruhe();
  assert.deepEqual([!!a.q("select").disabled, a.start.disabled, a.abbruch.textContent], [false, false, "Cancel"]);
  assert.notEqual(a.text(), vorher);
  assert.equal(a.main.wartend().length, 1);
  a.main.weiter(1000);
  assert.notEqual(a.text(), vorher);
  a.A.running = null;
  a.main.weiter(1000);
  assert.equal(a.text(), vorher);
  assert.deepEqual(a.main.wartend(), []);
  await laufend(a).ende(fertig());
  assert.equal(a.start.textContent, "Done");
});
