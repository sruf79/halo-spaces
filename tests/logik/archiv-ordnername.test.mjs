// Konto lokal archivieren: ab Thunderbird 162 ist folder.prettyName leer – Fortschritt, Ergebnis und Abschluss
// nennen den Ordner trotzdem (localizedName, sonst name), nie „undefined“
import { test } from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { lade } from "./lader.mjs";

// Ordner wie in Thunderbird 162: prettyName leer; mails: Message-IDs in diesem Ordner
function ordner(name, { localizedName, mails = [], subs = [], flags = 0 } = {}) {
  const liste = mails.map(id => ({ messageId: id, flags: 0 }));
  return { name, prettyName: undefined, localizedName, URI: `imap://x/${name}`, flags, subFolders: subs, liste,
    getFlag: () => !!flags, getTotalMessages: () => liste.length, msgDatabase: { enumerateMessages: () => [...liste] } };
}

function lauf({ scheitert = false } = {}) {
  const { ArchiveAccount: A, PstImport, context } = lade();
  const inbox = ordner("INBOX", { localizedName: "Inbox", mails: ["a", "b"] });
  const projekte = ordner("Projekte", { mails: ["c"] });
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
  // Kopieren: die Mails landen im Ziel
  A.copy = async (src, part, dest) => {
    if (scheitert) {
      return false;
    }
    dest.liste.push(...part);
    return true;
  };
  context.Services.io.offline = false;
  PstImport.localRoot = () => ordner("Lokale Ordner");
  return { A, server };
}

test("Archiv: Ordner ohne prettyName (Thunderbird 162) heißen in Fortschritt und Ergebnis nach localizedName bzw. name", async () => {
  const { A, server } = lauf();
  const texte = [];
  const plan = A.plan(server).map(p => p.name);
  const job = await A.run(server, null, t => texte.push(t), () => {});
  assert.deepEqual([...plan], ["Inbox", "Projekte"]);
  assert.deepEqual([...job.results.map(r => r.name)], ["Inbox", "Projekte"]);
  assert.ok(texte.includes("Archiving Inbox…"), texte.join(" | "));
  assert.ok(texte.includes("Archiving Inbox… 2 messages"), texte.join(" | "));
  assert.ok(texte.includes("Archiving Projekte…"), texte.join(" | "));
  assert.ok(!texte.some(t => /undefined/.test(t)), texte.join(" | "));
});

test("Archiv: Abschluss „Incomplete“ nennt Ordner ohne prettyName mit Namen, nicht „undefined“", async () => {
  // Gegenprobe zum Erfolg oben: gescheitertes Kopieren, damit Ordner in der Liste der unvollständigen stehen
  const { A, server } = lauf({ scheitert: true });
  const job = await A.run(server, null, () => {}, () => {});
  const end = A.summary(job, A.plan(server).map(p => ({ URI: p.folder.URI, name: p.name })), "12:00");
  const text = end.lines.join(" ");
  assert.equal(end.ok, false);
  assert.match(text, /Inbox \(/);
  assert.match(text, /Projekte \(/);
  assert.doesNotMatch(text, /undefined/);
});

test("Archiv: Name des Zielordners kommt aus folder.name, nicht aus dem Anzeigenamen", async () => {
  const { A, server } = lauf();
  const namen = [];
  const child = A.child;
  A.child = async (parent, name) => {
    namen.push(name);
    return child(parent, name);
  };
  await A.run(server, null, () => {}, () => {});
  assert.deepEqual(namen, ["Halo (Archive)", "INBOX", "Projekte"]);
});

test("Archiv: der Balken unten beginnt mit dem Lauf, zeigt jeden Stand und endet mit ihm", async () => {
  const { ArchiveAccount: A, PstImport, context } = lade();
  const meldungen = [];
  vm.runInContext("StatusBaustein", context).melden = (quelle, aenderung) => meldungen.push([quelle, { ...aenderung }]);
  A.SKIP = 1;
  A.targetName = () => "Halo (Archive)";
  A.child = async (p, name) => ordner(`ziel/${name}`);
  A.update = async () => ({ refreshed: "yes", server: null });
  A.runExtras = async () => {};
  A.copy = async () => true;
  context.Services.io.offline = false;
  PstImport.localRoot = () => ordner("Lokale Ordner");
  const texte = [];
  await A.run({ type: "imap", prettyName: "Halo", rootFolder: ordner("root") }, null, t => texte.push(t), () => {});
  assert.deepEqual(meldungen[0], ["archiv", { start: true }]);
  assert.deepEqual(meldungen.at(-1), ["archiv", { stopp: true }]);
  assert.deepEqual(meldungen.slice(1, -1).map(m => m[1].text), texte);
});
