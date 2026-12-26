// Umhüllungen (wrapFn): Abschalten ohne Neustart setzt in jeder Reihenfolge des
// Aufräumens Thunderbirds eigene Funktion wieder ein, fremde Hüllen obenauf bleiben
import { test } from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { lade } from "./lader.mjs";

const { wrapFn } = lade();

// zwei halo-Hüllen übereinander, wie Termin-Rückfrage (unten) und Aufgabenfenster (oben)
function zwei() {
  const calls = [];
  const tb = function (x) {
    calls.push(`tb:${x}`);
    return x;
  };
  const win = { modify: tb };
  const unten = wrapFn(win, "modify", orig => function (x) {
    calls.push("unten");
    return orig.call(this, x);
  });
  const oben = wrapFn(win, "modify", orig => function (x) {
    calls.push("oben");
    return orig.call(this, x);
  });
  return { tb, win, unten, oben, calls };
}

test("Umhüllung: Aufräumen in Anlege-Reihenfolge bringt Thunderbirds Funktion zurück", () => {
  const { tb, win, unten, oben } = zwei();
  unten.restore();
  oben.restore();
  assert.equal(win.modify, tb);
});

test("Umhüllung: Aufräumen in umgekehrter Reihenfolge bringt Thunderbirds Funktion zurück", () => {
  const { tb, win, unten, oben } = zwei();
  oben.restore();
  unten.restore();
  assert.equal(win.modify, tb);
});

test("Umhüllung: eine abgeschaltete Hülle unter einer lebenden reicht nur noch durch", () => {
  const { win, unten, calls } = zwei();
  unten.restore();
  win.modify(1);
  assert.deepEqual(calls, ["oben", "tb:1"]);
});

test("Umhüllung: fremde Hülle obenauf bleibt, ein Aufruf erreicht Thunderbirds Funktion ohne halo", () => {
  const { tb, win, unten, oben, calls } = zwei();
  const halo = win.modify;
  const fremd = function (x) {
    calls.push("fremd");
    return halo.call(this, x);
  };
  win.modify = fremd;
  unten.restore();
  oben.restore();
  assert.equal(win.modify, fremd);
  assert.equal(win.modify(2), 2);
  assert.deepEqual(calls, ["fremd", "tb:2"]);
  assert.notEqual(tb, fremd);
});

test("Umhüllung: Funktion der Klasse (tabmail.openTab) – danach keine eigene Eigenschaft mehr", () => {
  class Tabmail {
    openTab(mode) {
      return `tab:${mode}`;
    }
  }
  for (const reihenfolge of [[0, 1], [1, 0]]) {
    const tm = new Tabmail();
    const h = [0, 1].map(() => wrapFn(tm, "openTab", orig => function (mode) {
      return orig.call(this, mode);
    }));
    assert.equal(Object.hasOwn(tm, "openTab"), true);
    assert.equal(tm.openTab("a"), "tab:a");
    reihenfolge.forEach(i => h[i].restore());
    assert.equal(Object.hasOwn(tm, "openTab"), false, `Reihenfolge ${reihenfolge}`);
    assert.equal(tm.openTab, Tabmail.prototype.openTab);
  }
});

test("Umhüllung: fremde Hülle obenauf einer Klassenfunktion wird nicht gelöscht", () => {
  class Tabmail {
    openTab(mode) {
      return `tab:${mode}`;
    }
  }
  const tm = new Tabmail();
  const h = wrapFn(tm, "openTab", orig => function (mode) {
    return `halo:${orig.call(this, mode)}`;
  });
  const halo = tm.openTab;
  const fremd = function (mode) {
    return halo.call(this, mode);
  };
  tm.openTab = fremd;
  h.restore();
  assert.equal(tm.openTab, fremd);
  assert.equal(tm.openTab("b"), "tab:b");
});

test("Umhüllung: Termin-Rückfrage (hookFollowingOccurrences) unter einer zweiten Hülle – Aufräumen in Anlege-Reihenfolge lässt sie nicht stehen", () => {
  const x = lade();
  const tb = () => "tb";
  const win = { calendarViewController: { deleteOccurrences() {} }, modifyEventWithDialog: tb };
  const restorers = [];
  x.hookFollowingOccurrences(win, restorers);
  assert.notEqual(win.modifyEventWithDialog, tb);
  const oben = x.wrapFn(win, "modifyEventWithDialog", orig => function (...a) {
    return orig.apply(this, a);
  });
  restorers.push(oben.restore);
  restorers.splice(0).forEach(r => r());
  assert.equal(win.modifyEventWithDialog, tb);
  assert.equal(win.__mcFollowing, undefined);
});

// Nachricht im eigenen Fenster: Konversations-Hülle (hookWindowConversation, Kennzeichen __mcConv) und Hülle der
// Einladungsleiste (hookImipReset) übereinander; nach dem Abschalten gilt wieder Thunderbirds displayMessage
function mailfenster() {
  const x = lade();
  const P = vm.runInContext("CardEnhancer.prototype", x.context);
  const tb = function (uri) {
    return `tb:${uri}`;
  };
  const conv = { syncing: false, hide() {}, enabled: () => false, show() {}, hdrFromURI: () => null };
  const stack = { __mcConversation: conv, classList: { add() {}, remove() {} } };
  const browser = { id: "messageBrowser", parentNode: stack };
  const mwin = { frameElement: browser, displayMessage: tb };
  mwin.top = mwin;
  const restorers = [];
  // Kartenbefehle (hookCardCommands aus der Konversation) sind hier nicht Gegenstand: Attrappe ohne eigene Hülle
  const halo = { addWinRestorer: (w, fn) => restorers.push(fn), hookCardCommands: () => ({ hookController: () => true, menuCard: () => null }) };
  return {
    tb, mwin, restorers,
    fenster: () => P.hookWindowConversation.call(halo, mwin),
    imip: () => restorers.push(P.hookImipReset.call(halo, mwin)),
  };
}

for (const [name, anlegen] of [["Konversation unten", ["fenster", "imip"]], ["Konversation oben", ["imip", "fenster"]]]) {
  for (const umgekehrt of [false, true]) {
    test(`Umhüllung: displayMessage im Mailfenster (${name}, Aufräumen ${umgekehrt ? "umgekehrt" : "in Anlege-Reihenfolge"}) – Kennzeichen außen, danach Thunderbirds Funktion`, () => {
      const m = mailfenster();
      anlegen.forEach(a => m[a]());
      assert.equal(m.mwin.displayMessage.__mcConv, true, "Kennzeichen __mcConv fehlt an der äußeren Funktion");
      m.fenster(); // zweiter Aufruf legt keine weitere Hülle an
      assert.equal(m.restorers.length, 2);
      assert.equal(m.mwin.displayMessage("a"), "tb:a");
      (umgekehrt ? m.restorers.reverse() : m.restorers).forEach(r => r());
      assert.equal(m.mwin.displayMessage, m.tb);
    });
  }
}

test("Umhüllung: displayMessage im Mailfenster – fremde Hülle obenauf bleibt, Aufruf erreicht Thunderbird", () => {
  const m = mailfenster();
  m.fenster();
  m.imip();
  const halo = m.mwin.displayMessage;
  const fremd = function (uri) {
    return halo.call(this, uri);
  };
  m.mwin.displayMessage = fremd;
  m.restorers.forEach(r => r());
  assert.equal(m.mwin.displayMessage, fremd);
  assert.equal(m.mwin.displayMessage("b"), "tb:b");
});
