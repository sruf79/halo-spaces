// Info-Fenster und Start: automatisches Update, Weiterempfehlen, Feedback, Fenster-Hilfen, „Allen antworten“
import { test } from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { lade } from "./lader.mjs";

const x = lade();
const { context, prefs } = x;
const run = code => vm.runInContext(code, context);
const P = x.CardEnhancer.prototype;
const PREF = run("AUTO_UPDATE_LAST_PREF");

const hinweise = [];
run("UpdateNote").set = (...a) => hinweise.push(a);

// ein Lauf von autoUpdate mit Attrappen: was wurde gesucht, gemerkt, installiert?
async function lauf({ last = 0, enabled = true, mode = "enable", vorgabe = true, netz = true, addon = true } = {}) {
  prefs.clear();
  if (last) {
    prefs.set(PREF, last);
  }
  hinweise.length = 0;
  const r = { gesucht: 0, installiert: 0 };
  context.ChromeUtils.importESModule = () => ({ AddonManager: {
    updateEnabled: enabled, autoUpdateDefault: vorgabe, AUTOUPDATE_ENABLE: "enable", AUTOUPDATE_DEFAULT: "default",
    getAddonByID: async () => (addon ? { applyBackgroundUpdates: mode } : null),
  } });
  await P.autoUpdate.call({ findUpdate: async () => {
    r.gesucht++;
    return netz ? { available: true, version: "9.9.9", install: async () => r.installiert++ } : {};
  } });
  r.gemerkt = prefs.get(PREF) || 0;
  return r;
}
const jetzt = () => Math.floor(Date.now() / 1000);

test("autoUpdate: höchstens alle 6 Stunden; eine Zeit in der Zukunft hält nicht auf", async () => {
  assert.equal((await lauf({ last: jetzt() - 3600 })).gesucht, 0);
  assert.equal((await lauf({ last: jetzt() - 7 * 3600 })).gesucht, 1);
  assert.equal((await lauf({ last: jetzt() + 86400 })).gesucht, 1);
});

test("autoUpdate: installiert nur, wenn erlaubt, sonst nur der Hinweis", async () => {
  assert.equal((await lauf()).installiert, 1);
  assert.equal((await lauf({ mode: "default" })).installiert, 1);
  for (const opt of [{ mode: "default", vorgabe: false }, { mode: "disable" }]) {
    const r = await lauf(opt);
    assert.equal(r.installiert, 0);
    assert.deepEqual(hinweise.map(h => [...h]), [["9.9.9", false]]);
  }
});

test("autoUpdate: Updates in Thunderbird aus, kein Add-on oder nichts Neues: nichts zu tun", async () => {
  for (const opt of [{ enabled: false }, { addon: false }]) {
    const r = await lauf(opt);
    assert.deepEqual([r.gesucht, r.gemerkt], [0, 0]);
  }
  const r = await lauf({ netz: false });
  assert.deepEqual([r.gesucht, r.installiert, hinweise.length], [1, 0, 0]);
  assert.ok(r.gemerkt > 0);
});

test("findNetworkUpdate: aktuell, Fehler oder neue Version samt Installieren jetzt", async () => {
  const AM = { UPDATE_WHEN_USER_REQUESTED: 1 };
  const addon = (install, error) => ({ findUpdates(l) {
    if (install) l.onUpdateAvailable(this, install);
    l.onUpdateFinished(this, error);
  } });
  assert.deepEqual({ ...await P.findNetworkUpdate(addon(null, 0), AM) }, {});
  assert.deepEqual({ ...await P.findNetworkUpdate(addon(null, -1), AM) }, { error: true });
  let fortgesetzt = 0, listener;
  const inst = {
    version: "4.0", addListener: l => (listener = l),
    continuePostponedInstall: () => { fortgesetzt++; listener.onInstallEnded(); },
    install: async () => listener?.onInstallPostponed(),
  };
  const r = await P.findNetworkUpdate(addon(inst, 0), AM);
  assert.equal(r.version, "4.0");
  await r.install(true);
  assert.equal(fortgesetzt, 1);
  inst.install = async () => listener.onDownloadFailed();
  await assert.rejects(r.install(true), /download failed/);
});

// Installationen, wie der Add-on-Verwalter sie führt: eine wartende zählt nur mit passender Kennung und Stand
async function wartend(installs, netz = {}) {
  const AM = { STATE_POSTPONED: 1, STATE_DOWNLOADING: 2, STATE_DOWNLOADED: 3,
    getAddonByID: async () => ({ id: "halo" }), getAllInstalls: async () => installs };
  context.ChromeUtils.importESModule = () => ({ AddonManager: AM });
  return P.findUpdate.call({ findNetworkUpdate: async () => netz });
}

test("findUpdate: eine wartende Installation gilt, fremde oder fertige nicht; eine neuere im Netz geht vor", async () => {
  const inst = (extra = {}) => ({ version: "5.0", state: 1, existingAddon: { id: "halo" }, ...extra });
  assert.equal((await wartend([inst()])).version, "5.0");
  assert.equal((await wartend([inst({ existingAddon: undefined, addon: { id: "halo" }, state: 3 })])).available, true);
  assert.equal((await wartend([inst({ state: 2 })])).available, true);
  assert.deepEqual({ ...await wartend([inst({ existingAddon: { id: "anderes" } })]) }, {});
  assert.deepEqual({ ...await wartend([inst({ state: 9 })]) }, {});
  assert.equal((await wartend([inst()], { available: true, version: "6.0" })).version, "6.0");
  context.ChromeUtils.importESModule = () => ({ AddonManager: { getAddonByID: async () => null } });
  assert.deepEqual({ ...await P.findUpdate() }, { error: true });
});

test("findUpdate: erst auf Wunsch wird die wartende Installation fortgesetzt", async () => {
  for (const state of [1, 3]) {
    let fort = 0, hoerer;
    const r = await wartend([{ version: "5.0", state, existingAddon: { id: "halo" },
      addListener: l => (hoerer = l), continuePostponedInstall: () => fort++ }]);
    await r.install();
    assert.equal(hoerer, undefined);
    const fertig = r.install(true);
    assert.equal(fort, state == 1 ? 1 : 0);
    hoerer.onInstallEnded();
    await fertig;
  }
});

// Verfassen-Fenster: nur festhalten, was übergeben wird
function verfassen({ identity = { key: "i" } } = {}) {
  const offen = [];
  context.Ci = { nsIMsgCompType: { New: 0 }, nsIMsgCompFormat: { PlainText: 1 } };
  context.Cc = new Proxy({}, { get: () => ({ createInstance: () => ({}) }) });
  context.MailServices = {
    accounts: { defaultAccount: null, allIdentities: identity ? [identity] : [] },
    compose: { OpenComposeWindowWithParams: (_, params) => offen.push(params) },
  };
  return offen;
}

test("recommend: neue Mail ohne Empfänger mit Link; ohne Konto oder Projektseite ein Fehler", () => {
  context.extensionHomepage = "https://example.invalid/halo";
  const offen = verfassen();
  P.recommend();
  assert.equal(offen[0].identity.key, "i");
  assert.equal(offen[0].composeFields.to, undefined);
  assert.equal(offen[0].composeFields.subject, "halo.spaces for Thunderbird");
  assert.match(offen[0].composeFields.body, /https:\/\/example\.invalid\/halo\n$/);
  verfassen({ identity: null });
  assert.throws(() => P.recommend(), /no identity/);
  context.extensionHomepage = "";
  verfassen();
  assert.throws(() => P.recommend(), /no homepage/);
});

test("sendFeedback: Versionen und System stehen im Text, die Adresse ist gesetzt", async () => {
  context.ChromeUtils.importESModule = () => ({ AddonManager: { getAddonByID: async () => ({ version: "3.9.9" }) } });
  context.Services.sysinfo.getProperty = () => "25.1";
  context.Services.appinfo.version = "153.0";
  for (const [os, text] of [["Darwin", "macOS (Darwin 25.1)"], ["WINNT", "Windows (25.1)"], ["Linux", "Linux (25.1)"]]) {
    context.Services.appinfo.OS = os;
    const offen = verfassen();
    await P.sendFeedback();
    const f = offen[0].composeFields;
    assert.equal(f.to, run("FEEDBACK_ADDRESS"));
    assert.equal(f.subject, "halo.spaces 3.9.9 – Feedback");
    assert.ok(f.body.endsWith(`halo.spaces 3.9.9 · Thunderbird 153.0 · ${text}`), f.body);
  }
});

test("closeWithMain: das kleine Fenster schließt mit dem Hauptfenster, ein schon zues bleibt in Ruhe", () => {
  let lauscher;
  const main = { document: { documentElement: { getAttribute: () => "mail:3pane" } }, addEventListener: (t, f) => (lauscher = f) };
  let zu = 0;
  const hw = { closed: false, close: () => zu++ };
  P.closeWithMain(main, hw);
  lauscher();
  hw.closed = true;
  lauscher();
  assert.equal(zu, 1);
  // aus einem anderen Fenster heraus gilt das Hauptfenster
  context.Services.wm.getMostRecentWindow = () => main;
  lauscher = null;
  P.closeWithMain({ document: { documentElement: { getAttribute: () => "other" } } }, hw);
  assert.equal(typeof lauscher, "function");
});

test("whenLoaded: wartet auf die eigene Seite, gibt bei geschlossenem Fenster und nach 100 Versuchen auf", () => {
  const zeit = [];
  const w = { setTimeout: f => zeit.push(f) };
  const laufe = () => { let n = 0; while (zeit.length) { zeit.shift()(); n++; } return n; };
  let bereit = 0;
  const hw = { closed: false, document: { documentURI: "about:blank", readyState: "complete", getElementById: () => ({}) } };
  P.whenLoaded(w, hw, "resource://seite", "id", () => bereit++);
  zeit.shift()();
  hw.document.documentURI = "resource://seite?x";
  laufe();
  assert.equal(bereit, 1);
  hw.document.documentURI = "about:blank";
  P.whenLoaded(w, hw, "resource://seite", "id", () => bereit++);
  assert.equal(laufe(), 102); // 101 Versuche, der nächste Schritt gibt auf
  hw.closed = true;
  P.whenLoaded(w, hw, "resource://seite", "id", () => bereit++);
  assert.equal(laufe(), 1);
  assert.equal(bereit, 1);
});

test("alwaysReplyAll: aus „Reply“ wird „Reply All“ plus „an Absender“, nur bei sichtbarem „Reply“ mit Mail", () => {
  const knoepfe = { hdrReplyButton: {}, hdrReplyAllButton: {}, hdrReplyToSenderButton: {} };
  const stand = (hidden) => Object.assign(knoepfe.hdrReplyButton, { hidden }) && Object.assign(knoepfe.hdrReplyAllButton, { hidden: true })
    && Object.assign(knoepfe.hdrReplyToSenderButton, { hidden: true });
  const win = { gMessage: {}, document: { getElementById: id => knoepfe[id] }, UpdateReplyButtons: () => 5 };
  P.alwaysReplyAll(win);
  const einmal = win.UpdateReplyButtons;
  P.alwaysReplyAll(win);
  assert.equal(win.UpdateReplyButtons, einmal);
  stand(false);
  assert.equal(win.UpdateReplyButtons(), 5);
  assert.deepEqual(Object.values(knoepfe).map(k => k.hidden), [true, false, false]);
  stand(true);
  win.UpdateReplyButtons();
  assert.deepEqual(Object.values(knoepfe).map(k => k.hidden), [true, true, true]);
  stand(false);
  win.gMessage = null;
  win.UpdateReplyButtons();
  assert.deepEqual(Object.values(knoepfe).map(k => k.hidden), [false, true, true]);
});
