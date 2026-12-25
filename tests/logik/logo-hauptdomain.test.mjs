// Kontaktbilder: Abgefragt wird nur die Hauptdomain, nie eine vom Absender gewählte Unterdomain
// (erfundene Domains; BIMI-Abruf und Website-Logo durch Attrappen ersetzt)
import { test } from "node:test";
import assert from "node:assert/strict";
import { lade } from "./lader.mjs";

const { AvatarResolver } = lade();

test("Kontaktbild: BIMI und Website-Logo nur für die Hauptdomain, Zwischenspeicher je Hauptdomain", async () => {
  const gefragt = [];
  const speicher = new Map();
  const dieses = {
    cache: { loaded: Promise.resolve(), get: k => speicher.get(k), set: (k, v) => speicher.set(k, v) },
    domainPending: new Map(),
    getWindow: () => ({}),
    bimi: async (win, d) => { gefragt.push(`bimi:${d}`); return null; },
    siteIcon: async (win, d) => { gefragt.push(`site:${d}`); return null; },
    normalize: async s => s,
  };
  await AvatarResolver.prototype.domainLogo.call(dieses, "x1.firma.example", "firma.example");
  assert.deepEqual(gefragt, ["bimi:firma.example", "site:firma.example"]);
  assert.ok(!gefragt.some(g => g.includes("x1")));
  await AvatarResolver.prototype.domainLogo.call(dieses, "x2.firma.example", "firma.example");
  assert.equal(gefragt.length, 2, "zweite Unterdomain löst keine weitere Frage aus");
});
