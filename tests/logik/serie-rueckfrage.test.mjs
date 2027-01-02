// Serientermin ändern oder löschen: Thunderbirds Rückfrage über unsere Kachel (hookOccurrencePrompt, openOccurrencePrompt,
// setupOccurrencePrompt, extension/api/kalender.js): jede Antwort trifft genau ihren Umfang, Abbrechen nichts
import { test } from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { lade } from "./lader.mjs";
import { el, dokument } from "./dom-attrappe.mjs";

const SERIE = { id: "serie" };
SERIE.parentItem = SERIE;
const vorkommen = (id, serie = SERIE) => ({ id, parentItem: serie, isEvent: () => true });

// antwort: Wert, den die Rückfrage setzt (0 Abbrechen, 1 dieses, 2 dieses und folgende, 3 alle)
function kalender(antwort, { kachel = false, scheitert = false } = {}) {
  const { context } = lade();
  const r = { anThunderbird: 0, offen: [], beobachter: 0 };
  context.Cr.NS_ERROR_NOT_IMPLEMENTED = 0x80004001;
  context.Components = { Exception: (_t, result) => Object.assign(new Error("nicht umgesetzt"), { result }) };
  context.Services.ww.registerNotification = () => r.beobachter++;
  context.Services.ww.unregisterNotification = () => r.beobachter--;
  context.Services.obs.addObserver = () => r.beobachter++;
  context.Services.obs.removeObserver = () => r.beobachter--;
  context.Services.tm.spinEventLoopUntil = () => {};
  const original = () => {
    r.anThunderbird++;
    return ["original"];
  };
  const antworte = rv => {
    r.offen.push([rv.action, rv.items.length]);
    if (scheitert) {
      throw new Error("NS_ERROR_FAILURE");
    }
    rv.value = antwort;
  };
  const win = { promptOccurrenceModification: original, openDialog: (_u, _n, _f, rv) => antworte(rv) };
  win.browsingContext = { topChromeWindow: kachel ? { gDialogBox: { open: async (_u, rv) => antworte(rv) } } : win };
  const restorers = [];
  vm.runInContext("hookOccurrencePrompt", context)(win, restorers);
  return Object.assign(r, { win, original, restorers, context });
}

test("Serien-Rückfrage: dieses Vorkommen, die ganze Serie oder (Abbrechen) nichts – als Fenster und als Kachel", () => {
  const v = vorkommen("v1");
  for (const kachel of [false, true]) {
    for (const [antwort, soll] of [[0, undefined], [1, v], [3, SERIE]]) {
      const k = kalender(antwort, { kachel });
      const [item, folgende, wert] = k.win.promptOccurrenceModification(v, false, "delete");
      assert.equal(item, soll);
      assert.deepEqual([folgende, wert], [false, antwort]);
      assert.deepEqual([k.offen, k.anThunderbird, k.beobachter], [[["delete", 1]], 0, 0]);
    }
  }
});

test("Serien-Rückfrage: mehrere Termine bleiben eine Liste; Abbrechen ergibt eine leere", () => {
  const andere = { id: "andere" }, a = vorkommen("a"), b = vorkommen("b", andere);
  for (const [antwort, soll] of [[0, []], [1, [a, b]], [3, [SERIE, andere]]]) {
    const [items] = kalender(antwort).win.promptOccurrenceModification([a, b], false, "delete");
    assert.equal(items.length, soll.length);
    soll.forEach((x, i) => assert.equal(items[i], x));
  }
});

test("Serien-Rückfrage: „dieses und folgende“ wird hier nie still zu „alle“ oder „dieses“, sondern bricht ab", () => {
  assert.throws(() => kalender(2).win.promptOccurrenceModification(vorkommen("v"), true, "delete"), e => e.result == 0x80004001);
});

test("Serien-Rückfrage: einzelne Termine und leere Auswahl fragt weiter Thunderbird", () => {
  const k = kalender(3);
  for (const wert of [SERIE, [SERIE], null, []]) {
    assert.deepEqual(k.win.promptOccurrenceModification(wert, false, "edit"), ["original"]);
  }
  assert.deepEqual([k.anThunderbird, k.offen.length], [4, 0]);
  // gemischt mit einem Vorkommen: fragen
  k.win.promptOccurrenceModification([SERIE, vorkommen("v")], false, "edit");
  assert.equal(k.offen.length, 1);
});

test("Serien-Rückfrage: geht sie nicht auf, gilt nichts als gewählt und kein Beobachter bleibt zurück", () => {
  const fenster = kalender(3, { scheitert: true });
  assert.throws(() => fenster.win.promptOccurrenceModification(vorkommen("v"), false, "delete"), /NS_ERROR_FAILURE/);
  const kachel = kalender(3, { kachel: true, scheitert: true });
  const [item, , wert] = kachel.win.promptOccurrenceModification(vorkommen("v"), false, "delete");
  assert.deepEqual([item, wert], [undefined, 0]);
  assert.deepEqual([fenster.beobachter, kachel.beobachter], [0, 0]);
});

test("Serien-Rückfrage: einmal je Fenster, Abschalten stellt Thunderbirds Fassung wieder her", () => {
  const k = kalender(1);
  const unsere = k.win.promptOccurrenceModification;
  vm.runInContext("hookOccurrencePrompt", k.context)(k.win, k.restorers);
  assert.equal(k.win.promptOccurrenceModification, unsere);
  k.restorers.forEach(f => f());
  assert.equal(k.win.promptOccurrenceModification, k.original);
  assert.equal("__mcOccurrencePrompt" in k.win, false);
});

// Umbau der geladenen Rückfrage: die Beschriftung gehört zu Thunderbirds Knopf mit derselben Wirkung
function rueckfrage({ action = "delete", items = [vorkommen("v")], folgende = false } = {}) {
  const { context } = lade();
  const ids = {};
  for (const id of ["accept-occurrence-button", "accept-allfollowing-button", "accept-parent-button"]) {
    ids[id] = el("button");
    ids[id].sel[".button-box"] = el("box");
  }
  ids["accept-allfollowing-button"].hidden = true;
  const box = (ids["accept-buttons-box"] = el("box"));
  el("body").append(box);
  const dlg = el("dialog", { abgebrochen: 0, cancelDialog: () => dlg.abgebrochen++ });
  const doc = dokument(ids);
  doc.title = "Thunderbirds Titel";
  doc.sel.dialog = dlg;
  const knopf = ids["accept-allfollowing-button"], weg = knopf.removeAttribute;
  knopf.removeAttribute = n => (n == "hidden" ? (knopf.hidden = false) : weg(n));
  const pw = { document: doc, arguments: [{ value: 0, items, action, mcFollowing: folgende }] };
  const umbau = () => vm.runInContext("setupOccurrencePrompt", context)(pw);
  umbau();
  const text = id => ids[id].getAttribute("aria-label");
  return { doc, dlg, box, umbau, ids, texte: [text("accept-occurrence-button"), text("accept-allfollowing-button"), text("accept-parent-button")] };
}

test("Serien-Rückfrage, Umbau: Beschriftung je Knopf beim Löschen und Ändern", () => {
  const l = rueckfrage(), a = rueckfrage({ action: "edit" });
  assert.deepEqual([l.texte[0], l.texte[2]], ["Delete Only This Event", "Delete All Occurrences"]);
  assert.deepEqual([a.texte[0], a.texte[2]], ["Change Only This Event", "Change All Occurrences"]);
  assert.equal(l.doc.documentElement.getAttribute("mc-alert"), "delete");
  assert.equal(a.doc.documentElement.getAttribute("mc-alert"), "");
  // mit „folgende“: dieser Knopf ist da, „alle“ ist ausgeblendet
  const f = rueckfrage({ folgende: true });
  assert.equal(f.texte[1], "Delete All Future Events");
  assert.equal(f.ids["accept-parent-button"].hasAttribute("hidden"), true);
});

test("Serien-Rückfrage, Umbau: mehrere Termine und Ausschneiden behalten Thunderbirds Texte", () => {
  for (const opts of [{ items: [vorkommen("a"), vorkommen("b")] }, { action: "cut" }]) {
    const u = rueckfrage(opts);
    assert.deepEqual(u.texte, [null, null, null]);
    assert.notEqual(u.doc.documentElement.getAttribute("mc-alert"), "delete");
  }
});

test("Serien-Rückfrage, Umbau: „Cancel“ bricht ab; ein zweiter Umbau ändert nichts", () => {
  const u = rueckfrage();
  const zahl = u.box.children.length;
  u.umbau();
  assert.equal(u.box.children.length, zahl);
  u.box.children.at(-1).fire("command");
  assert.equal(u.dlg.abgebrochen, 1);
});
