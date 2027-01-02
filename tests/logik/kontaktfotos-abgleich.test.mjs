// Fotos aus der Kontakte-App: Liste einlesen und Abgleich mit dem Hilfsskript (MacPhotos.load, sync, forget), ohne
// osascript; das Skript selbst prüfen mac-fotos-*.test.mjs, den Schalter kontaktbilder.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { lade } from "./lader.mjs";

const AN = "extensions.mailcards.contactPhotos";
const ORDNER = "/p/mail-cards-photos";

function fotos({ os = "Darwin", prefs = {}, liste = [], dateien = [], ausgabe = "2 1\n", exitCode = 0, startFehler = false } = {}) {
  const x = lade({ os, prefs });
  const M = x.MacPhotos;
  const r = { liste, geloescht: [], aufrufe: [], meldungen: 0, log: [] };
  M.folder = () => ORDNER;
  M.listeners.add(() => r.meldungen++);
  x.context.log = (...t) => r.log.push(t);
  x.context.clearTimeout = () => {};
  x.context.PathUtils = { join: (...t) => t.join("/"), tempDir: "/tmp", toFileURI: p => `file://${p}` };
  x.context.IOUtils = {
    readJSON: async () => {
      r.beimLesen?.();
      if (!r.liste) {
        throw new Error("NotFoundError");
      }
      return r.liste;
    },
    createUniqueFile: async (o, n) => `${o}/${n}`,
    makeDirectory: async () => {}, writeUTF8: async () => {},
    getChildren: async () => dateien.map(d => `${ORDNER}/${d}`),
    remove: async p => r.geloescht.push(p),
  };
  const importESModule = x.context.ChromeUtils.importESModule;
  x.context.ChromeUtils.importESModule = url => (!url.includes("Subprocess") ? importESModule(url) : { Subprocess: {
    call: async opt => {
      r.aufrufe.push([opt.command, opt.arguments.at(-1)]);
      if (startFehler) {
        throw new Error("nicht da");
      }
      r.waehrend?.();
      return { stdout: { readString: async () => ausgabe }, stderr: { readString: async () => "" }, wait: async () => ({ exitCode }), kill() {} };
    },
  } });
  return Object.assign(r, { M, prefs: x.prefs });
}

const ANNA = { f: "a.img", e: ["anna@example.com", "a@example.org"], n: "Anna Berger", o: "Firma" };
const BEA = { f: "b.img", e: [], n: "Bea Berger", o: "Firma" };

test("Fotoliste: über jede Adresse, Name oder Firma; bei gleicher Firma gilt der erste Kontakt", async () => {
  const x = fotos({ liste: [ANNA, BEA, { f: "c.img", n: "", o: "" }] });
  await x.M.load();
  assert.equal(x.M.lookup(["A@example.org"]), `${ORDNER}/a.img`);
  assert.equal(x.M.lookup(["fremd@example.com"], " bea  BERGER "), `${ORDNER}/b.img`);
  assert.equal(x.M.lookup([], "firma"), `${ORDNER}/a.img`);
  assert.equal(x.M.lookup([null, ""], ""), null, "Kontakt ohne Namen trifft keinen leeren Namen");
  assert.equal(x.M.version, 1);
});

test("Fotoliste: fehlt sie, bleibt das Bisherige; ausgeschaltet wird nicht gelesen", async () => {
  const x = fotos({ liste: [ANNA] });
  await x.M.load();
  x.liste = null;
  await x.M.load();
  assert.equal(x.M.lookup(["anna@example.com"]), `${ORDNER}/a.img`);
  const y = fotos({ liste: [ANNA], prefs: { [AN]: false } });
  await y.M.load();
  assert.deepEqual([y.M.byEmail.size, y.M.version], [0, 0]);
});

test("Fotoliste: neue Liste ersetzt die alte ganz", async () => {
  const x = fotos({ liste: [ANNA] });
  await x.M.load();
  x.liste = [BEA];
  await x.M.load();
  assert.equal(x.M.lookup(["anna@example.com"], "Anna Berger"), null);
  assert.equal(x.M.lookup([], "Firma"), `${ORDNER}/b.img`);
});

test("Kontaktbilder aus: Fotos sofort vergessen, neue Fassung, Meldung an die Anzeigen", async () => {
  const x = fotos({ liste: [ANNA] });
  await x.M.load();
  x.M.forget();
  assert.equal(x.M.lookup(["anna@example.com"], "Anna Berger"), null);
  assert.deepEqual([x.M.version, x.meldungen], [2, 1]);
});

test("Abgleich geändert: Liste laden, Bilder gelöschter Kontakte entfernen, anderes liegen lassen, melden, Skript weg", async () => {
  const x = fotos({ liste: [ANNA, BEA], dateien: ["a.img", "b.img", "weg.img", "index.json"] });
  await x.M.sync();
  assert.deepEqual(x.aufrufe, [["/usr/bin/osascript", ORDNER]]);
  assert.deepEqual(x.geloescht, [`${ORDNER}/weg.img`, "/tmp/mail-cards-contact-photos.js"]);
  assert.deepEqual([x.meldungen, x.M.version, x.M.running], [1, 1, false]);
});

test("Abgleich unverändert: beim ersten Mal wird trotzdem geladen, danach nicht mehr", async () => {
  const x = fotos({ liste: [ANNA], ausgabe: "1 0\n" });
  await x.M.sync();
  await x.M.sync();
  assert.deepEqual([x.aufrufe.length, x.M.version, x.meldungen], [2, 1, 1]);
});

test("Abgleich gescheitert (Zugriff verweigert, kein osascript): Bisheriges bleibt, nichts gelöscht außer dem Skript, wieder möglich", async () => {
  for (const art of [{ exitCode: 1 }, { startFehler: true }]) {
    const x = fotos({ liste: [ANNA], dateien: ["weg.img"], ...art });
    await x.M.load();
    await x.M.sync();
    assert.equal(x.M.lookup(["anna@example.com"]), `${ORDNER}/a.img`);
    assert.deepEqual(x.geloescht, ["/tmp/mail-cards-contact-photos.js"]);
    assert.deepEqual([x.meldungen, x.M.running], [0, false]);
  }
});

test("Abgleich: nie außerhalb von macOS, nie ausgeschaltet, nie zweimal zugleich", async () => {
  for (const opt of [{ os: "WINNT" }, { os: "Linux" }, { prefs: { [AN]: false } }]) {
    const x = fotos(opt);
    await x.M.sync();
    assert.equal(x.aufrufe.length, 0);
  }
  const x = fotos({ liste: [ANNA] });
  x.M.running = true;
  await x.M.sync();
  assert.equal(x.aufrufe.length, 0);
});

test("Kontaktbilder während des Lesens oder des Abgleichs ausgeschaltet: keine Fotos zurück im Speicher, keine Bilddatei gelöscht", async () => {
  for (const wann of ["beimLesen", "waehrend"]) {
    const x = fotos({ liste: [ANNA], dateien: ["a.img", "index.json"] });
    await x.M.load();
    x[wann] = () => {
      x.prefs.set(AN, false);
      x.M.forget();
    };
    await (wann == "waehrend" ? x.M.sync() : x.M.load());
    assert.equal(x.M.byEmail.size + x.M.byName.size, 0, wann);
    assert.ok(!x.geloescht.includes(`${ORDNER}/a.img`), wann);
    assert.equal(x.meldungen, 1, wann);
  }
});

test("Abgleich geändert, die Liste ist aber nicht lesbar: keine Bilddatei wird gelöscht", async () => {
  const x = fotos({ liste: null, dateien: ["a.img", "b.img"] });
  await x.M.sync();
  assert.deepEqual(x.geloescht, ["/tmp/mail-cards-contact-photos.js"]);
  assert.equal(x.M.running, false);
});
