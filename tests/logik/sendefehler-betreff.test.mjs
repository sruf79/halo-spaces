// Dialog „The message could not be sent“ (showSendError in extension/api/mailliste.js): Betreff in Anführungszeichen
import assert from "node:assert/strict";
import { test } from "node:test";
import { lade } from "./lader.mjs";
import { bekannterFehler } from "./bekannt.mjs";

async function text(locale) {
  const { CardEnhancer, context } = lade({ locale });
  let gezeigt = null;
  context.Services.wm.getMostRecentWindow = () => ({ browsingContext: { top: {} } });
  context.Services.prompt.asyncConfirmEx = async (...a) => {
    gezeigt = a[3];
    return { getProperty: () => 0 };
  };
  await CardEnhancer.prototype.showSendError.call({}, { mime2DecodedSubject: "Rechnung" }, "");
  return gezeigt.split("\n")[0];
}

test("Sendefehler: deutscher Dialog nennt den Betreff in deutschen Anführungszeichen", async () => {
  assert.equal(await text("de"), "„Rechnung“");
});

bekannterFehler("Sendefehler: der englische Dialog setzt den Betreff in deutsche („Rechnung“) statt in englische Anführungszeichen (“Rechnung”)", async () => {
  assert.equal(await text("en-US"), "“Rechnung”");
});
