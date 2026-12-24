// Scrollleiste bleibt nur am Mac mit „Scrollbalken einblenden: Immer“ stehen
import { test } from "node:test";
import assert from "node:assert/strict";
import { lade } from "./lader.mjs";

const { leistenImmer } = lade();

test("Scrollleiste: stehend nur am Mac mit „Immer“", () => {
  assert.equal(leistenImmer("Darwin", "Always"), true);
  for (const e of ["Automatic", "WhenScrolling", null]) assert.equal(leistenImmer("Darwin", e), false);
  assert.equal(leistenImmer("WINNT", "Always"), true);
  assert.equal(leistenImmer("WINNT", null), false);
  assert.equal(leistenImmer("Linux", "Always"), false);
});
