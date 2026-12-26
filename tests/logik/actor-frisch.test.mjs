// Fenster-Helfer „McViewSource“: zweiter Start ohne Neustart darf nicht mit „already registered“ scheitern (TIK7U)
import { test } from "node:test";
import assert from "node:assert/strict";
import { lade } from "./lader.mjs";

const { registerActorFresh } = lade();

// Attrappe: wirft beim Anmelden eines schon angemeldeten Namens, beim Abmelden eines unbekannten ebenso
const chromeUtilsAttrappe = () => {
  const angemeldet = new Map();
  return {
    angemeldet,
    registerWindowActor(name, opt) {
      if (angemeldet.has(name)) throw new Error(`'${name}' actor is already registered`);
      angemeldet.set(name, opt);
    },
    unregisterWindowActor(name) {
      if (!angemeldet.delete(name)) throw new Error("not registered");
    },
  };
};

test("Fenster-Helfer: zweimal anmelden wirft nicht, am Ende genau einmal angemeldet", () => {
  const cu = chromeUtilsAttrappe();
  registerActorFresh(cu, "McViewSource", { v: 1 });
  assert.doesNotThrow(() => registerActorFresh(cu, "McViewSource", { v: 2 }));
  assert.equal(cu.angemeldet.size, 1);
  assert.deepEqual(cu.angemeldet.get("McViewSource"), { v: 2 });
});
