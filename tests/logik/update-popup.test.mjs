// Info-Fenster: findUpdate() nennt ein schon geladenes oder zurückgestelltes Update als verfügbar
// (sonst stand dort „up to date“, während die Einstellungen die neue Version nannten)
import { test } from "node:test";
import assert from "node:assert/strict";
import { lade } from "./lader.mjs";

const ST = { STATE_POSTPONED: 7, STATE_DOWNLOADING: 3, STATE_DOWNLOADED: 4 };

function aufbau({ installs = [], netz = null }) {
  const x = lade();
  const addon = {
    id: "mail-cards@sebastian.local",
    findUpdates(l) {
      if (netz) {
        l.onUpdateAvailable(addon, netz);
      }
      l.onUpdateFinished(addon, 0);
    },
  };
  x.context.ChromeUtils.importESModule = () => ({
    AddonManager: { ...ST, UPDATE_WHEN_USER_REQUESTED: 1, getAddonByID: async () => addon, getAllInstalls: async () => installs },
  });
  return () => x.CardEnhancer.prototype.findUpdate.call(x.CardEnhancer.prototype);
}

test("Update-Popup: zurückgestellte Installation gilt als verfügbar, Klick setzt sie fort", async () => {
  let fortgesetzt = 0;
  const listener = [];
  const inst = {
    existingAddon: { id: "mail-cards@sebastian.local" }, state: ST.STATE_POSTPONED, version: "3.60.1",
    addListener: l => listener.push(l),
    continuePostponedInstall: () => {
      fortgesetzt++;
      listener.forEach(l => l.onInstallEnded());
    },
  };
  const r = await aufbau({ installs: [inst] })();
  assert.equal(r.available, true);
  assert.equal(r.version, "3.60.1");
  await r.install(true);
  assert.equal(fortgesetzt, 1);
});

test("Update-Popup: ohne Installation und ohne Update bleibt es aktuell", async () => {
  const r = await aufbau({})();
  assert.equal(r.available, undefined);
  assert.equal(r.error, undefined);
});

test("Update-Popup: eine neuere Version im Netz geht vor der zurückgestellten", async () => {
  const inst = { existingAddon: { id: "mail-cards@sebastian.local" }, state: ST.STATE_POSTPONED, version: "3.60.1", addListener() {} };
  const r = await aufbau({ installs: [inst], netz: { version: "3.61.0" } })();
  assert.equal(r.version, "3.61.0");
});
