// Scrollleiste bleibt nur mit der Systemwahl „immer anzeigen“ stehen (Mac, Windows, Linux)
import { test } from "node:test";
import assert from "node:assert/strict";
import { lade } from "./lader.mjs";

const { leistenImmer } = lade();

test("Scrollleiste: stehend nur mit der Systemwahl „immer“", () => {
  assert.equal(leistenImmer("Darwin", "Always"), true);
  for (const e of ["Automatic", "WhenScrolling", null]) assert.equal(leistenImmer("Darwin", e), false);
  assert.equal(leistenImmer("WINNT", "Always"), true);
  assert.equal(leistenImmer("WINNT", null), false);
  assert.equal(leistenImmer("Linux", "Always"), true);
  assert.equal(leistenImmer("Linux", null), false);
});

test("Scrollleiste: ctypes-Modul von moz-src (163) oder resource (153, 161), beide fehlen wirft", () => {
  const { ladeCtypes } = lade();
  const modul = { ctypes: {} };
  const ohne = adresse => { throw new Error(`fehlt: ${adresse}`); };
  assert.equal(ladeCtypes(a => (a.startsWith("moz-src:") ? modul : ohne(a))), modul);
  assert.equal(ladeCtypes(a => (a.startsWith("resource:") ? modul : ohne(a))), modul);
  assert.throws(() => ladeCtypes(ohne), /fehlt/);
});
