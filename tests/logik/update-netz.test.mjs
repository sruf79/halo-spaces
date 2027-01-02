// Info-Fenster: Update im Netz suchen und sofort oder beim nächsten Start einspielen (findNetworkUpdate, findUpdate)
import { test } from "node:test";
import assert from "node:assert/strict";
import { lade } from "./lader.mjs";

const ST = { STATE_POSTPONED: 7, STATE_DOWNLOADING: 3, STATE_DOWNLOADED: 4, STATE_INSTALLED: 9 };
const ID = "mail-cards@sebastian.local";

function installation(mehr = {}) {
  const i = { version: "3.61.0", hoerer: [], installiert: 0, fortgesetzt: 0, addListener: l => i.hoerer.push(l),
    install: async () => { i.installiert++; }, continuePostponedInstall: () => { i.fortgesetzt++; },
    melde: name => i.hoerer.forEach(l => l[name]?.()), ...mehr };
  return i;
}
function suche({ netz = null, fehler = 0, installs = [], addon = { id: ID } } = {}) {
  const x = lade();
  const A = { ...ST, UPDATE_WHEN_USER_REQUESTED: 1, getAddonByID: async () => addon, getAllInstalls: async () => installs };
  if (addon) {
    addon.findUpdates = (l, grund) => {
      assert.equal(grund, 1);
      netz && l.onUpdateAvailable(addon, netz);
      l.onUpdateFinished(addon, fehler);
    };
  }
  x.context.ChromeUtils.importESModule = () => ({ AddonManager: A });
  const p = x.CardEnhancer.prototype;
  return { netz: () => p.findNetworkUpdate(addon, A), alles: () => p.findUpdate.call(p) };
}

test("Update im Netz: gefunden, keines, Fehler; ein gefundenes gilt auch, wenn die Suche mit Fehler endet", async () => {
  const r = await suche({ netz: installation() }).netz();
  assert.deepEqual([r.available, r.version], [true, "3.61.0"]);
  assert.deepEqual({ ...await suche().netz() }, {});
  assert.deepEqual({ ...await suche({ fehler: -1 }).netz() }, { error: true });
  assert.equal((await suche({ netz: installation(), fehler: -1 }).netz()).available, true);
});

test("Update im Netz: ohne „jetzt“ nur laden, kein Zuhörer; mit „jetzt“ erst fertig, wenn es eingespielt ist", async () => {
  const i = installation();
  const r = await suche({ netz: i }).netz();
  await r.install();
  assert.deepEqual([i.installiert, i.hoerer.length], [1, 0]);
  let fertig = false;
  const p = r.install(true).then(() => (fertig = true));
  await new Promise(res => setImmediate(res));
  assert.equal(fertig, false, "noch nicht eingespielt");
  i.melde("onInstallPostponed"); // background.js stellt zurück: gleich fortsetzen
  assert.equal(i.fortgesetzt, 1);
  i.melde("onInstallEnded");
  await p;
  assert.equal(fertig, true);
});

test("Update im Netz: Laden, Einspielen oder Abbruch gescheitert meldet den Grund; ein abgelehntes install() allein nicht", async () => {
  for (const [name, grund] of [["onInstallFailed", /install failed/], ["onDownloadFailed", /download failed/], ["onInstallCancelled", /cancelled/]]) {
    const i = installation({ install: async () => {
      throw new Error("abgelehnt");
    } });
    const r = await suche({ netz: i }).netz();
    const p = r.install(true);
    i.melde(name);
    await assert.rejects(p, grund, name);
  }
});

test("Update: schon geladene Installation – ohne „jetzt“ bleibt sie liegen, geladen und nicht zurückgestellt wird nichts doppelt angestoßen", async () => {
  const i = installation({ version: "3.60.1", state: ST.STATE_DOWNLOADED, addon: { id: ID } });
  const r = await suche({ installs: [i] }).alles();
  assert.equal(r.version, "3.60.1");
  await r.install();
  assert.deepEqual([i.hoerer.length, i.fortgesetzt], [0, 0]);
  const p = r.install(true);
  assert.equal(i.fortgesetzt, 0);
  i.melde("onInstallPostponed");
  assert.equal(i.fortgesetzt, 1);
  i.melde("onDownloadFailed");
  await assert.rejects(p, /download failed/);
});

test("Update: fremde oder erledigte Installationen zählen nicht, ohne Add-on ein Fehler, Fehler im Netz verdeckt Geladenes nicht", async () => {
  const fremd = installation({ state: ST.STATE_POSTPONED, existingAddon: { id: "anderes@x" } });
  const fertig = installation({ state: ST.STATE_INSTALLED, existingAddon: { id: ID } });
  assert.deepEqual({ ...await suche({ installs: [fremd, fertig] }).alles() }, {});
  assert.deepEqual({ ...await suche({ addon: null }).alles() }, { error: true });
  const da = installation({ state: ST.STATE_POSTPONED, existingAddon: { id: ID }, version: "3.60.1" });
  assert.equal((await suche({ fehler: -1, installs: [da] }).alles()).version, "3.60.1");
});
