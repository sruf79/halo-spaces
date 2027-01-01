// Inter in Dokumenten, die sie nicht selbst laden dürfen: addDocumentFont (extension/api/aufgabeninfo.js) im
// Aufgabenfenster und in der Notiz des Termin-Fensters (styleItemDescription, extension/api/kalenderfenster.js)
import { test } from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { lade } from "./lader.mjs";

function aufbau({ os = "Linux", prefs = { "extensions.mailcards.bundledTheme": true } } = {}) {
  const { context } = lade({ os, prefs });
  context.Cu.cloneInto = (daten, ziel) => ({ daten, ziel });
  const geladen = [];
  const stand = { fehler: false };
  const main = { closed: false, fetch: async url => {
    geladen.push(url.split("/").pop());
    if (stand.fehler) throw new Error("weg");
    return { arrayBuffer: async () => `Daten ${url.split("/").pop()}` };
  } };
  const ziel = () => {
    const schriften = [], blaetter = [];
    const w = { FontFace: function (name, quelle, wie) { Object.assign(this, { name, quelle, wie }); },
      windowUtils: { USER_SHEET: 1, loadSheetUsingURIString: (uri, art) => { assert.equal(art, 1); blaetter.push(decodeURIComponent(uri)); } },
      document: { body: {}, fonts: { add: f => schriften.push(f) } } };
    return Object.assign(w, { schriften, blaetter });
  };
  return { main, geladen, stand, ziel, addDocumentFont: vm.runInContext("addDocumentFont", context),
    styleItemDescription: vm.runInContext("EnhancerKalender.prototype.styleItemDescription", context) };
}
const gleich = () => new Promise(r => setTimeout(r, 0));

test("Schrift im Dokument: gerade und kursiv aus Daten, die dem Zielfenster gehören; die Dateien nur einmal gelesen", async () => {
  const a = aufbau(), eins = a.ziel(), zwei = a.ziel();
  await a.addDocumentFont(a.main, eins);
  await a.addDocumentFont(a.main, zwei);
  assert.deepEqual(a.geladen, ["InterVariable.woff2", "InterVariable-Italic.woff2"]);
  for (const w of [eins, zwei]) {
    assert.deepEqual(w.schriften.map(f => [f.name, f.wie.style, f.quelle.daten]),
      [["Inter", "normal", "Daten InterVariable.woff2"], ["Inter", "italic", "Daten InterVariable-Italic.woff2"]]);
    assert.ok(w.schriften.every(f => f.quelle.ziel == w));
  }
});

test("Schrift im Dokument: ein Lesefehler wirft nicht, das nächste Fenster liest neu", async () => {
  const a = aufbau(), eins = a.ziel(), zwei = a.ziel();
  a.stand.fehler = true;
  await a.addDocumentFont(a.main, eins);
  assert.equal(eins.schriften.length, 0);
  a.stand.fehler = false;
  await a.addDocumentFont(a.main, zwei);
  assert.equal(zwei.schriften.length, 2);
});

// Termin-Fenster mit der Notiz als Editor; die Wiederholungen löst der Test selbst aus
function termin(a, cw) {
  const timer = [];
  const iw = { ...a.main, setTimeout: fn => timer.push(fn), document: { querySelector: s => (iw.gesucht = s, iw.editor) }, editor: { contentWindow: cw } };
  const self = { styleItemDescription: a.styleItemDescription };
  return { iw, timer, start: (...args) => self.styleItemDescription(iw, ...args) };
}

test("Notiz im Termin-Fenster: unter Linux und Windows steht Inter vorn, am Mac bleibt die Systemschrift", async () => {
  for (const [os, eigene] of [["Linux", true], ["WINNT", true], ["Darwin", false]]) {
    const a = aufbau({ os }), cw = a.ziel();
    termin(a, cw).start();
    await gleich();
    assert.match(cw.blaetter[0], /event-description\.css/);
    assert.equal(cw.blaetter.length, eigene ? 2 : 1, os);
    if (eigene) assert.match(cw.blaetter[1], /font-family: "Inter"/);
    assert.equal(cw.schriften.length, 2, `${os}: die Schrift selbst ist überall da`);
  }
});

test("Notiz im Termin-Fenster: jedes Dokument einmal, ein ersetztes Dokument erneut, nach 5 s ist Schluss", async () => {
  const a = aufbau(), cw = a.ziel(), t = termin(a, cw);
  t.start(0, ".item-description");
  assert.equal(t.iw.gesucht, ".item-description");
  t.timer.shift()();
  await gleich();
  assert.equal(cw.blaetter.length, 2);
  const neu = a.ziel();
  t.iw.editor = { contentWindow: neu };
  let runden = 1;
  while (t.timer.length) {
    t.timer.shift()();
    assert.equal(t.iw.gesucht, ".item-description");
    runden++;
  }
  await gleich();
  assert.equal(runden, 20);
  assert.equal(neu.blaetter.length, 2);
  assert.equal(neu.schriften.length, 2);
  assert.equal(a.geladen.length, 2);
});

test("Notiz im Termin-Fenster: ohne das Design, bei geschlossenem Fenster und ohne Editor geschieht nichts", async () => {
  const aus = aufbau({ prefs: { "extensions.mailcards.bundledTheme": false } }), cw = aus.ziel();
  const t = termin(aus, cw);
  t.start();
  assert.deepEqual([cw.blaetter.length, t.timer.length], [0, 0]);
  const a = aufbau(), zu = termin(a, a.ziel());
  zu.iw.closed = true;
  zu.start();
  assert.equal(zu.timer.length, 0);
  const ohne = termin(a, null);
  ohne.iw.editor = null;
  ohne.start();
  assert.equal(ohne.timer.length, 1, "der Editor kann noch kommen");
  await gleich();
  assert.deepEqual(a.geladen, []);
});
