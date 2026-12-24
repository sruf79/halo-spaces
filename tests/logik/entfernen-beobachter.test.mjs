// Erst abschalten, dann entfernen: der Beobachter bleibt nach dem Abschalten angemeldet und räumt nach der Deinstallation auf
import { test } from "node:test";
import assert from "node:assert/strict";
import { lade } from "./lader.mjs";

const ID = "mail-cards@sebastian.local";
function manager() {
  const liste = new Set();
  return {
    liste,
    PENDING_UNINSTALL: 4,
    addAddonListener: l => liste.add(l),
    removeAddonListener: l => liste.delete(l),
    melde: (was, addon) => [...liste].forEach(l => l[was]?.(addon)),
  };
}

test("Entfernen: nach dem Abschalten angemeldet, Deinstallation räumt auf und meldet ab", () => {
  const h = lade();
  const m = manager();
  let aufgeraeumt = 0;
  const w = h.uninstallWatcher(m, ID, () => aufgeraeumt++);
  w.arm({ id: ID }); // onDisabling
  assert.equal(m.liste.size, 1);
  m.melde("onUninstalled", { id: ID });
  assert.equal(aufgeraeumt, 1);
  assert.equal(m.liste.size, 0);
});

test("Entfernen: wieder einschalten, Abbruch und fremde Add-ons räumen nichts auf", () => {
  const h = lade();
  const m = manager();
  let aufgeraeumt = 0;
  const w = h.uninstallWatcher(m, ID, () => aufgeraeumt++);
  w.arm({ id: "anderes@add-on" });
  assert.equal(m.liste.size, 0);
  w.arm({ id: ID });
  w.arm({ id: ID });
  assert.equal(m.liste.size, 1, "nur einmal angemeldet");
  m.melde("onUninstalled", { id: "anderes@add-on" });
  assert.equal(aufgeraeumt, 0);
  m.melde("onEnabled", { id: ID });
  assert.equal(m.liste.size, 0);
  w.arm({ id: ID });
  m.melde("onOperationCancelled", { id: ID, isActive: true, pendingOperations: 0 });
  assert.equal(m.liste.size, 0);
  assert.equal(aufgeraeumt, 0);
});

test("Entfernen: abgebrochen, aber nicht aktiv, bleibt scharf und räumt bei erneutem Entfernen auf", () => {
  const h = lade();
  const m = manager();
  let aufgeraeumt = 0;
  const w = h.uninstallWatcher(m, ID, () => aufgeraeumt++);
  w.arm({ id: ID });
  m.melde("onOperationCancelled", { id: ID, isActive: false, pendingOperations: 0 });
  assert.equal(m.liste.size, 1);
  m.melde("onUninstalled", { id: ID });
  assert.equal(aufgeraeumt, 1);
  assert.equal(m.liste.size, 0);
});
