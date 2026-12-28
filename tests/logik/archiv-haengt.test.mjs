// Konto lokal archivieren: fällt der Server mitten im Kopieren aus, endet der Lauf nach einer Frist ohne Fortschritt
// als „nicht vollständig“; „Anhalten“ und Schließen des Fensters wirken auch bei hängendem Kopieren; ein später doch
// noch gemeldetes Ende ändert nichts mehr und ein neuer Lauf kopiert nichts doppelt; am Server wird nie gelöscht
import { test } from "node:test";
import assert from "node:assert/strict";
import { lade } from "./lader.mjs";

function ordner(name, { mails = [], subs = [] } = {}) {
  const liste = mails.map(id => ({ messageId: id, flags: 0 }));
  return { name, prettyName: name, URI: `imap://x/${name}`, flags: 0, subFolders: subs, liste,
    getFlag: () => false, getTotalMessages: () => liste.length, msgDatabase: { enumerateMessages: () => [...liste] } };
}

// Umgebung mit falscher Uhr; copyMessages antwortet nur, wenn der Test es sagt (aufrufe[i].fertig())
function umgebung(t) {
  const { ArchiveAccount: A, PstImport, context } = lade();
  t.mock.timers.enable({ apis: ["setTimeout", "Date"] });
  context.Date = globalThis.Date;
  context.Components = { isSuccessCode: c => c >= 0 };
  A.timers = () => ({ setTimeout: globalThis.setTimeout, clearTimeout: globalThis.clearTimeout });
  const aufrufe = [];
  context.MailServices = { copy: { copyMessages(src, hdrs, dest, isMove, listener) {
    const a = { src, hdrs: [...hdrs], dest, isMove, listener,
      fertig(status = 0) {
        status >= 0 && dest.liste.push(...a.hdrs.map(h => ({ ...h })));
        listener.onStopCopy(status);
      } };
    aufrufe.push(a);
  } } };
  const inbox = ordner("INBOX", { mails: ["a", "b", "c"] });
  const projekte = ordner("Projekte", { mails: ["d"] });
  const server = { type: "imap", prettyName: "Halo", rootFolder: ordner("root", { subs: [inbox, projekte] }) };
  A.SKIP = 1;
  A.targetName = () => "Halo (Archive)";
  const ziele = new Map();
  A.child = async (parent, name) => {
    ziele.has(name) || ziele.set(name, ordner(`ziel/${name}`));
    return ziele.get(name);
  };
  A.update = async () => ({ refreshed: "yes", server: null });
  A.runExtras = async () => {};
  context.Services.io.offline = false;
  PstImport.localRoot = () => ordner("Lokale Ordner");
  const planned = A.plan(server).map(p => ({ URI: p.folder.URI, name: p.name }));
  return { A, server, aufrufe, ziele, planned };
}

const ruhe = () => new Promise(r => setImmediate(r));
// Zeit in Schritten vorrücken, bis bedingung() wahr ist oder ms vergangen sind
async function warte(t, ms, bedingung = () => false) {
  for (let x = 0; x < ms && !bedingung(); x += 500) {
    t.mock.timers.tick(500);
    await ruhe();
  }
}
const starte = (A, server) => {
  const r = { job: null };
  A.run(server, null, () => {}, () => {}).then(j => { r.job = j; });
  return r;
};
const ids = liste => [...liste].map(h => h.messageId).sort();

test("Archiv: Server antwortet beim Kopieren nicht mehr – nach der Frist ohne Fortschritt endet der Lauf „nicht vollständig“", async t => {
  const { A, server, aufrufe, planned } = umgebung(t);
  const r = starte(A, server);
  await warte(t, A.COPY_IDLE_MS - 1000, () => r.job);
  assert.equal(r.job, null, "vor der Frist läuft der Lauf noch");
  assert.equal(aufrufe.length, 1);
  await warte(t, 3000, () => r.job);
  assert.ok(r.job, "nach der Frist ist der Lauf zu Ende");
  assert.equal(r.job.hung, true);
  assert.equal(A.running, null, "ein neuer Lauf ist wieder möglich");
  // kein Einzelversuch je Mail, „Projekte“ nicht mehr versucht
  assert.equal(aufrufe.length, 1);
  assert.equal(r.job.results.find(x => x.name == "INBOX").ok, false);
  assert.equal(r.job.results.find(x => x.name == "INBOX").reason, "copy-failed");
  const end = A.summary(r.job, planned, "12:00");
  assert.equal(end.ok, false);
  assert.equal(end.lines[0], "Archived incompletely. Don't remove the account yet.");
  assert.match(end.lines.join(" "), /Projekte \(not copied\)/);
  assert.ok(aufrufe.every(a => a.isMove === false), "nur kopieren, am Server nie löschen");
});

test("Archiv: Gegenprobe – solange Fortschritt kommt, wird auch über die Frist hinaus gewartet", async t => {
  const { A, server, aufrufe, planned } = umgebung(t);
  const r = starte(A, server);
  await ruhe();
  // insgesamt dreimal so lang wie die Frist, aber alle 60 s ein Fortschritt
  for (let i = 0; i < 3 * A.COPY_IDLE_MS / 60000; i++) {
    await warte(t, 60000);
    aufrufe[0].listener.onProgress(i, 3);
  }
  assert.equal(r.job, null, "kein Abbruch trotz langer Gesamtdauer");
  aufrufe[0].fertig();
  await warte(t, 5000, () => aufrufe.length > 1);
  aufrufe[1].fertig();
  await warte(t, 5000, () => r.job);
  assert.equal(r.job.hung, false);
  assert.equal(A.summary(r.job, planned, "12:00").ok, true);
});

test("Archiv: „Anhalten“ wirkt auch, wenn das Kopieren hängt", async t => {
  const { A, server, aufrufe, planned } = umgebung(t);
  const r = starte(A, server);
  await warte(t, 10000, () => r.job);
  assert.equal(r.job, null, "Gegenprobe: ohne Anhalten läuft der Lauf weiter");
  // „Anhalten“ und Schließen des Fensters setzen beide nur stop
  A.running.stop = true;
  await warte(t, 1500, () => r.job);
  assert.ok(r.job, "Anhalten beendet den Lauf binnen einer Sekunde");
  assert.equal(r.job.hung, false);
  assert.equal(A.running, null);
  assert.equal(aufrufe.length, 1);
  const end = A.summary(r.job, planned, "12:00");
  assert.equal(end.lines[0], "Archiving stopped. The archive is incomplete.");
  assert.equal(r.job.results.find(x => x.name == "INBOX").ok, false);
  assert.equal(r.job.copyBroken, undefined, "Anhalten ist kein gescheitertes Kopieren");
});

test("Archiv: ein nach der Frist doch noch gemeldetes Ende ändert das Ergebnis nicht und kopiert nichts nach", async t => {
  const { A, server, aufrufe, ziele } = umgebung(t);
  const r = starte(A, server);
  await warte(t, A.COPY_IDLE_MS + 2000, () => r.job);
  const vorher = JSON.stringify({ copied: r.job.copied, results: r.job.results });
  // der Server meldet sich doch noch: die Mails kommen im Archiv an
  aufrufe[0].fertig();
  await warte(t, 5000);
  assert.equal(JSON.stringify({ copied: r.job.copied, results: r.job.results }), vorher);
  assert.equal(aufrufe.length, 1, "kein weiterer Kopierauftrag");
  assert.deepEqual(ids(ziele.get("INBOX").liste), ["a", "b", "c"], "jede Mail genau einmal");
  assert.equal(A.inFlight.size, 0);
});

test("Archiv: ein neuer Lauf nach dem Ausfall kopiert nur Fehlendes, auch solange der alte Kopierauftrag noch aussteht", async t => {
  const { A, server, aufrufe, ziele, planned } = umgebung(t);
  // Lauf 1: hängt, endet nach der Frist
  const r1 = starte(A, server);
  await warte(t, A.COPY_IDLE_MS + 2000, () => r1.job);
  assert.equal(r1.job.hung, true);
  // Lauf 2: der alte Auftrag (a, b, c) steht noch aus – nicht noch einmal kopieren; „Projekte“ wird kopiert
  const r2 = starte(A, server);
  await warte(t, 5000, () => aufrufe.length > 1);
  assert.deepEqual(ids(aufrufe[1].hdrs), ["d"], "keine Mail des ausstehenden Auftrags ein zweites Mal");
  aufrufe[1].fertig();
  await warte(t, 5000, () => r2.job);
  assert.equal(r2.job.results.find(x => x.name == "INBOX").ok, false, "INBOX ohne „✓“, solange die Mails fehlen");
  assert.equal(A.summary(r2.job, planned, "12:00").ok, false);
  // der alte Auftrag kommt spät doch noch an
  aufrufe[0].fertig();
  // Lauf 3: alles da, nichts mehr zu kopieren, jede Mail genau einmal
  const r3 = starte(A, server);
  await warte(t, 5000, () => r3.job);
  assert.equal(aufrufe.length, 2, "Lauf 3 kopiert nichts");
  assert.deepEqual(ids(ziele.get("INBOX").liste), ["a", "b", "c"]);
  assert.deepEqual(ids(ziele.get("Projekte").liste), ["d"]);
  assert.equal(A.summary(r3.job, planned, "12:00").ok, true);
});

test("Archiv: Gegenprobe – ohne ausstehenden Auftrag setzt ein neuer Lauf nach Anhalten das Kopieren fort", async t => {
  const { A, server, aufrufe, ziele, planned } = umgebung(t);
  const r1 = starte(A, server);
  await warte(t, 2000);
  A.running.stop = true;
  await warte(t, 1500, () => r1.job);
  // der angehaltene Auftrag scheitert spät (Verbindung weg): nichts im Archiv, nichts mehr unterwegs
  aufrufe[0].fertig(-1);
  const r2 = starte(A, server);
  await warte(t, 5000, () => aufrufe.length > 1);
  assert.deepEqual(ids(aufrufe[1].hdrs), ["a", "b", "c"]);
  aufrufe[1].fertig();
  await warte(t, 5000, () => aufrufe.length > 2);
  aufrufe[2].fertig();
  await warte(t, 5000, () => r2.job);
  assert.deepEqual(ids(ziele.get("INBOX").liste), ["a", "b", "c"]);
  assert.equal(A.summary(r2.job, planned, "12:00").ok, true);
});

const HINWEIS = "Restart Thunderbird, then archive again.";

test("Archiv: hängendes Kopieren – Abschluss und neuer Start nennen den Neustart, ohne zweite Wartezeit", async t => {
  const { A, server, aufrufe, ziele, planned } = umgebung(t);
  // der Ordner hat mehr Mails als ein Päckchen: nach dem Ausfall fehlen auch solche, die nicht unterwegs sind
  const inbox = server.rootFolder.subFolders[0];
  for (let i = 0; i < 150; i++) {
    inbox.liste.push({ messageId: `m${i}`, flags: 0 });
  }
  const r1 = starte(A, server);
  await warte(t, A.COPY_IDLE_MS + 2000, () => r1.job);
  assert.ok(A.summary(r1.job, planned, "12:00").lines.includes(HINWEIS), "Hinweis im Abschluss");

  const stand = [];
  const r2 = { job: null };
  A.run(server, null, s => stand.push(s), () => {}).then(j => { r2.job = j; });
  await ruhe();
  assert.equal(stand[0], HINWEIS, "Hinweis gleich beim Start");
  await warte(t, 5000, () => aufrufe.length > 1);
  // in den blockierten Ordner nichts mehr kopieren (das Kopieren hinge hinter dem alten), die übrigen normal
  assert.deepEqual(ids(aufrufe[1].hdrs), ["d"]);
  aufrufe[1].fertig();
  await warte(t, 5000, () => r2.job);
  assert.ok(r2.job, "neuer Lauf endet ohne zweite Wartezeit");
  assert.equal(aufrufe.length, 2);
  assert.equal(r2.job.results.find(x => x.name == "INBOX").ok, false, "kein „✓“, solange Mails fehlen");
  const end = A.summary(r2.job, planned, "12:00");
  assert.equal(end.ok, false);
  assert.ok(end.lines.includes(HINWEIS), "Hinweis im Abschluss des neuen Laufs");

  // das alte Kopieren kommt doch noch an: Hinweis weg, der nächste Lauf geht normal
  aufrufe[0].fertig();
  assert.ok(!A.summary(r2.job, planned, "12:00").lines.includes(HINWEIS), "Hinweis verschwindet");
  const stand3 = [];
  const r3 = { job: null };
  A.run(server, null, s => stand3.push(s), () => {}).then(j => { r3.job = j; });
  await warte(t, 5000, () => aufrufe.length > 2);
  aufrufe[2].fertig();
  await warte(t, 5000, () => r3.job);
  assert.ok(!stand3.includes(HINWEIS));
  assert.equal(A.summary(r3.job, planned, "12:00").ok, true);
  assert.equal(new Set(ids(ziele.get("INBOX").liste)).size, ziele.get("INBOX").liste.length, "keine Mail doppelt");
  assert.equal(ziele.get("INBOX").liste.length, 153);
});

test("Archiv: Gegenprobe – ohne ausstehendes Kopieren kein Hinweis auf den Neustart", async t => {
  const { A, server, aufrufe, planned } = umgebung(t);
  // angehalten (nicht aufgegeben): kein Hinweis
  const r1 = starte(A, server);
  await warte(t, 2000);
  A.running.stop = true;
  await warte(t, 1500, () => r1.job);
  assert.ok(!A.summary(r1.job, planned, "12:00").lines.includes(HINWEIS));
  aufrufe[0].fertig(-1);
  // gescheitertes Kopieren: kein Hinweis
  const stand = [];
  const r2 = { job: null };
  A.run(server, null, s => stand.push(s), () => {}).then(j => { r2.job = j; });
  for (let i = 1; i < 20 && !r2.job; i++) {
    await warte(t, 1000, () => aufrufe.length > i);
    aufrufe[i]?.fertig(-1);
  }
  await warte(t, 5000, () => r2.job);
  assert.equal(A.summary(r2.job, planned, "12:00").ok, false);
  assert.ok(!A.summary(r2.job, planned, "12:00").lines.includes(HINWEIS));
  assert.ok(!stand.includes(HINWEIS));
});
