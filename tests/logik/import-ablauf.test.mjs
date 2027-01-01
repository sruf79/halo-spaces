// Import: Überblick über die Quelle, Ablauf mit Abbruch, Ordner anlegen (erfundene Ordner, nie eine echte Datei)
import { test } from "node:test";
import assert from "node:assert/strict";
import { lade } from "./lader.mjs";

const flach = x => JSON.parse(JSON.stringify(x));

test("Überblick: Ordner mit Tiefe und Summe, die Datei wird immer geschlossen", () => {
  const { PstImport } = lade();
  let zu = 0;
  const d = Object.create(PstImport);
  d.openFile = () => ({ pst: { getMessageStore: () => ({ displayName: "Probe" }) }, close: () => zu++ });
  d.scan = () => ({ children: [{ name: "A", count: 2, children: [{ name: "B", count: 3, children: [] }] }] });
  assert.deepEqual(flach(d.read("x")), { name: "Probe", folders: [{ name: "A", count: 2, depth: 0 }, { name: "B", count: 3, depth: 1 }], total: 5 });
  d.scan = () => { throw new Error("kaputt"); };
  assert.throws(() => d.read("x"), /kaputt/);
  assert.equal(zu, 2);
});

function lauf(anpassen = () => {}) {
  const l = lade();
  const spur = [];
  l.StatusBaustein.melden = (art, m) => spur.push(["baustein", m.start ? "start" : m.text]);
  const d = Object.create(l.PstImport);
  Object.assign(d, {
    runMail: async () => spur.push("mail"), runContacts: async () => spur.push("kontakte"), runCalendar: async () => spur.push("kalender"),
    counts: () => ({ contacts: 1, calendar: 1 }), flushStatus: () => spur.push("leeren"),
  });
  anpassen(d, spur);
  return { d, spur };
}

test("Import: Mail, Kontakte, Kalender nacheinander mit klarem Ende; kein zweiter Lauf daneben", async () => {
  const { d, spur } = lauf();
  const job = await d.run({ mail: [1], broken: "2" }, {});
  assert.equal(job.lostFolders, 2);
  assert.deepEqual(spur.filter(x => typeof x === "string"), ["mail", "kontakte", "kalender", "leeren"]);
  assert.deepEqual(flach(spur.at(-2)), ["baustein", "Import finished."]);
  assert.equal(d.running, null);
  d.running = {};
  assert.equal(await d.run({ mail: [1] }, {}), null);
});

test("Import: abgewählte Teile bleiben aus; Abbruch und Fehler enden sauber", async () => {
  const a = lauf();
  await a.d.run({ mail: [] }, {}, undefined, undefined, { mail: true, contacts: false, calendar: false });
  assert.deepEqual(a.spur.filter(x => typeof x === "string"), ["leeren"]);
  const b = lauf(d => (d.runMail = async job => (job.stop = true)));
  await b.d.run({ mail: [1] }, {});
  assert.deepEqual(flach(b.spur.at(-2)), ["baustein", "Import stopped."]);
  const c = lauf(d => (d.runContacts = async () => { throw new Error("Buch gesperrt"); }));
  await assert.rejects(c.d.run({}, {}), /gesperrt/);
  assert.equal(c.d.running, null);
  assert.equal(c.spur.at(-1), "leeren");
});

test("Archiv-Ordner: vorhandenen nehmen, sonst anlegen und auf ihn warten", async () => {
  const { ArchiveAccount } = lade();
  const d = Object.create(ArchiveAccount);
  d.timers = () => ({ setTimeout: f => f() });
  const da = { getChildNamed: () => "vorhanden", createSubfolder: () => assert.fail("nicht anlegen") };
  assert.equal(await d.child(da, "x"), "vorhanden");
  let fragen = 0, angelegt = 0;
  const spaet = { getChildNamed: () => (++fragen > 3 ? "neu" : null), createSubfolder: () => angelegt++ };
  assert.equal(await d.child(spaet, "x"), "neu");
  assert.equal(angelegt, 1);
  const nie = { getChildNamed: () => null, createSubfolder: () => { throw new Error("gibt es schon"); } };
  assert.equal(await d.child(nie, "x"), null);
});
