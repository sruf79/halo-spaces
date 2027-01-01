// Info-Fenster und Update-Suche (api/halofenster.js): Feedback, Weiterempfehlen, automatische Suche, Warten auf die
// Seite, Schließen mit dem Hauptfenster; dazu „Allen antworten“ im Mailkopf
import { test } from "node:test";
import assert from "node:assert/strict";
import { lade } from "./lader.mjs";

const LETZTE = "extensions.mailcards.autoUpdateLast";

function aufbau({ os = "Darwin", locale, prefs, version = "3.70.0", konto = { name: "ich" }, homepage = "https://halo.example/" } = {}) {
  const x = lade({ os, locale, prefs });
  const offen = [];
  Object.assign(x.context, {
    extensionVersion: "3.0.0", extensionHomepage: homepage,
    MailServices: {
      accounts: { defaultAccount: konto && { defaultIdentity: konto }, allIdentities: [] },
      compose: { OpenComposeWindowWithParams: (msg, p) => offen.push(p) },
    },
  });
  x.context.Services.sysinfo.getProperty = () => "27.2.0";
  x.context.Services.appinfo.version = "153.0";
  x.context.Ci.nsIMsgCompType = { New: 0 };
  x.context.Ci.nsIMsgCompFormat = { PlainText: 2 };
  for (const art of ["composeparams", "composefields"]) {
    x.context.Cc[`@mozilla.org/messengercompose/${art};1`] = { createInstance: () => ({}) };
  }
  x.context.ChromeUtils.importESModule = () => ({ AddonManager: { getAddonByID: async () => { if (!version) throw new Error("weg"); return { version }; } } });
  return { ...x, ich: Object.create(x.CardEnhancer.prototype), offen };
}

test("Feedback: reine Textmail an die Feedback-Adresse mit installierter Version, Thunderbird und System", async () => {
  for (const [os, text] of [["Darwin", "macOS (Darwin 27.2.0)"], ["WINNT", "Windows (27.2.0)"], ["Linux", "Linux (27.2.0)"]]) {
    const { ich, offen } = aufbau({ os });
    await ich.sendFeedback();
    const { composeFields: f, format } = offen[0];
    assert.match(f.to, /^[^@\s]+@[^@\s]+$/);
    assert.equal(f.subject, "halo.spaces 3.70.0 – Feedback");
    assert.ok(f.body.endsWith(`halo.spaces 3.70.0 · Thunderbird 153.0 · ${text}`), f.body);
    assert.equal(format, 2);
  }
});

test("Feedback: ohne Add-on-Verwaltung gilt die Version aus dem Manifest", async () => {
  const { ich, offen } = aufbau({ version: null });
  await ich.sendFeedback();
  assert.equal(offen[0].composeFields.subject, "halo.spaces 3.0.0 – Feedback");
});

test("Weiterempfehlen: Empfänger leer, Link am Ende, Standardkonto; ersatzweise die erste Identität", () => {
  const a = aufbau();
  a.ich.recommend();
  const { composeFields: f, identity } = a.offen[0];
  assert.deepEqual([f.to, identity.name], [undefined, "ich"]);
  assert.ok(f.body.endsWith(" https://halo.example/\n"), f.body);
  const b = aufbau({ konto: null });
  b.context.MailServices.accounts.allIdentities = [{ name: "erste" }];
  b.ich.recommend();
  assert.equal(b.offen[0].identity.name, "erste");
});

test("Weiterempfehlen: ohne Konto oder Projektseite wirft es, damit das Fenster den Text kopiert", () => {
  const ohneKonto = aufbau({ konto: null }), ohneSeite = aufbau({ homepage: "" });
  assert.throws(() => ohneKonto.ich.recommend(), /no identity/);
  assert.throws(() => ohneSeite.ich.recommend(), /no homepage/);
  assert.equal(ohneKonto.offen.length + ohneSeite.offen.length, 0);
});

// automatische Suche: alle = Thunderbirds Schalter, modus = Einstellung am Add-on (0 aus, 1 Standard, 2 an)
async function suche({ letzte, alle = true, modus = 1, standard = true, da = true, gefunden = { available: true, version: "3.71.0" } } = {}) {
  const x = lade({ prefs: letzte === undefined ? {} : { [LETZTE]: letzte } });
  const ablauf = [];
  x.context.ChromeUtils.importESModule = () => ({ AddonManager: {
    AUTOUPDATE_ENABLE: 2, AUTOUPDATE_DEFAULT: 1, updateEnabled: alle, autoUpdateDefault: standard,
    getAddonByID: async () => (da ? { applyBackgroundUpdates: modus } : null),
  } });
  x.UpdateNote.set = (version, bereit) => ablauf.push(`Hinweis ${version} ${bereit}`);
  const ich = Object.create(x.CardEnhancer.prototype);
  ich.findUpdate = async () => {
    ablauf.push("Suche");
    return gefunden.available ? { ...gefunden, install: async () => ablauf.push("Installation") } : gefunden;
  };
  await ich.autoUpdate();
  return { ablauf, letzte: x.prefs.get(LETZTE) };
}
const jetzt = () => Math.floor(Date.now() / 1000);

test("Automatisches Update: höchstens alle 6 Stunden; eine Zeit in der Zukunft (Uhr verstellt) sperrt nicht", async () => {
  assert.deepEqual((await suche({ letzte: jetzt() - 5 * 3600 })).ablauf, []);
  assert.deepEqual((await suche({ letzte: jetzt() - 6 * 3600 - 5 })).ablauf, ["Suche", "Installation"]);
  const r = await suche({ letzte: jetzt() + 9 * 86400 });
  assert.deepEqual(r.ablauf, ["Suche", "Installation"]);
  assert.ok(Math.abs(r.letzte - jetzt()) < 60);
});

test("Automatisches Update: am Add-on oder allgemein aus gibt nur den Hinweis, am Add-on an geht vor", async () => {
  assert.deepEqual((await suche({ modus: 0 })).ablauf, ["Suche", "Hinweis 3.71.0 false"]);
  assert.deepEqual((await suche({ modus: 1, standard: false })).ablauf, ["Suche", "Hinweis 3.71.0 false"]);
  assert.deepEqual((await suche({ modus: 2, standard: false })).ablauf, ["Suche", "Installation"]);
});

test("Automatisches Update: gesperrte Updates oder kein Add-on suchen nicht und verbrauchen die Frist nicht; nichts Neues tut nichts", async () => {
  for (const fall of [{ alle: false }, { da: false }]) {
    assert.deepEqual(await suche(fall), { ablauf: [], letzte: undefined });
  }
  for (const gefunden of [{}, { error: true }]) {
    assert.deepEqual((await suche({ gefunden })).ablauf, ["Suche"]);
  }
});

test("Info-Fenster: verbindet erst die eigene, fertig geladene Seite und genau einmal", () => {
  const ich = Object.create(lade().CardEnhancer.prototype);
  const warten = [];
  const w = { setTimeout: fn => warten.push(fn) };
  const doc = { documentURI: "about:blank", readyState: "complete", getElementById: id => (id == "version" ? {} : null) };
  const hw = { document: doc, closed: false };
  let verbunden = 0;
  const takt = () => warten.splice(0).forEach(fn => fn());
  ich.whenLoaded(w, hw, "resource://x/halo.html", "version", () => verbunden++);
  takt();
  Object.assign(doc, { documentURI: "resource://x/halo.html", readyState: "interactive" });
  takt();
  assert.equal(verbunden, 0);
  doc.readyState = "complete";
  takt();
  takt();
  assert.deepEqual([verbunden, warten.length], [1, 0]);
});

test("Info-Fenster: geschlossen oder nie geladen endet das Warten", () => {
  const ich = Object.create(lade().CardEnhancer.prototype);
  const lauf = (hw, max = 1000) => {
    const warten = [];
    ich.whenLoaded({ setTimeout: fn => warten.push(fn) }, hw, "resource://x", "version", () => assert.fail("verbunden"));
    let n = 0;
    while (warten.length && n < max) {
      warten.shift()();
      n++;
    }
    return n;
  };
  assert.equal(lauf({ closed: true }), 1);
  assert.ok(lauf({ closed: false, document: null }) < 1000);
});

test("Info-Fenster: schließt mit dem Hauptfenster, auch wenn es aus einem anderen Fenster geöffnet wurde", () => {
  const x = lade(), ich = Object.create(x.CardEnhancer.prototype);
  const fenster = art => ({ document: { documentElement: { getAttribute: () => art } }, hoerer: [], addEventListener(n, fn) { this.hoerer.push([n, fn]); } });
  const haupt = fenster("mail:3pane"), anderes = fenster("msgcompose");
  x.context.Services.wm.getMostRecentWindow = () => haupt;
  let zu = 0;
  const hw = { closed: false, close() { zu++; this.closed = true; } };
  ich.closeWithMain(anderes, hw);
  ich.closeWithMain(haupt, hw);
  assert.deepEqual([anderes.hoerer.length, haupt.hoerer.map(h => h[0])], [0, ["unload", "unload"]]);
  haupt.hoerer.forEach(h => h[1]());
  assert.equal(zu, 1); // schon geschlossen: kein zweites Mal
  x.context.Services.wm.getMostRecentWindow = () => null;
  ich.closeWithMain(anderes, hw); // ohne Hauptfenster kein Fehler
});

test("Mailkopf: statt „Antworten“ immer „Allen antworten“ und „Absender antworten“; ohne Mail, bei Gruppen und Listen wie Thunderbird", () => {
  const ich = Object.create(lade().CardEnhancer.prototype);
  const knoepfe = Object.fromEntries(["hdrReplyButton", "hdrReplyAllButton", "hdrReplyToSenderButton"].map(id => [id, { hidden: true }]));
  let sichtbar = "hdrReplyButton";
  const win = {
    gMessage: {}, document: { getElementById: id => knoepfe[id] || null },
    UpdateReplyButtons(x) {
      Object.entries(knoepfe).forEach(([id, k]) => (k.hidden = id != sichtbar));
      return [this == win, x];
    },
  };
  ich.alwaysReplyAll(win);
  const einmal = win.UpdateReplyButtons;
  ich.alwaysReplyAll(win);
  assert.equal(win.UpdateReplyButtons, einmal);
  const zeigt = () => Object.keys(knoepfe).filter(id => !knoepfe[id].hidden);
  assert.deepEqual(win.UpdateReplyButtons(5), [true, 5]);
  assert.deepEqual(zeigt(), ["hdrReplyAllButton", "hdrReplyToSenderButton"]);
  win.gMessage = null;
  win.UpdateReplyButtons();
  assert.deepEqual(zeigt(), ["hdrReplyButton"]);
  win.gMessage = {};
  sichtbar = "hdrFollowupButton";
  win.UpdateReplyButtons();
  assert.deepEqual(zeigt(), []);
});
