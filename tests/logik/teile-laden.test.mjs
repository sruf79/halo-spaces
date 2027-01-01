// loadPart(): Adresse des Teils und Liste der geladenen Teile; welche Teile es gibt, prüft teile.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { lade } from "./lader.mjs";

// loadPart nimmt die eigene Adresse aus Error().fileName (gibt es nur in Thunderbird)
function lader(eigene) {
  const x = lade();
  const rufe = [];
  x.context.Error = function () {
    this.fileName = eigene;
  };
  x.context.Services.scriptloader.loadSubScriptWithOptions = (url, opt) => {
    rufe.push([url, opt.target === vm.runInContext("globalThis", x.context), opt.allowUnsafeURL]);
    if (url.includes("fehlt")) {
      throw new TypeError("nicht gefunden");
    }
  };
  return { rufe, loadPart: vm.runInContext("loadPart", x.context), teile: vm.runInContext("loadedParts", x.context) };
}

test("loadPart: Teil liegt neben implementation.js, in der XPI wie im Ordner, geladen in dieselbe Umgebung", () => {
  for (const ordner of ["jar:file:///p/extensions/halo%20spaces.xpi!/api/", "file:///Users/x/halo/extension/api/"]) {
    const x = lader(`${ordner}implementation.js`);
    x.loadPart("neu.js");
    assert.deepEqual(x.rufe, [[`${ordner}neu.js`, true, true]]);
    assert.equal(x.teile.at(-1), "neu.js");
  }
});

test("loadPart: ein fehlender Teil wirft und gilt nicht als geladen", () => {
  const x = lader("file:///p/api/implementation.js");
  const vorher = x.teile.length;
  assert.throws(() => x.loadPart("fehlt.js"), TypeError);
  assert.equal(x.teile.length, vorher);
});
