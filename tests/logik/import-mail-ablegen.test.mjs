// Outlook-Import: eine Mail ablegen (PstImport.addMessage, copyFile in extension/api/import.js): Ergebnis nur nach dem
// Ende des Kopierens, Fehler zählen als nicht importiert, die Zwischendatei mit dem Mailtext bleibt nie liegen
import { test } from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { lade } from "./lader.mjs";

// kopiert(listener): was Thunderbirds Kopierdienst tut
function mit({ kopiert = l => l.onStopCopy(0), schreibt = async () => {}, legtAn = async () => "/tmp/halo-pst-1.eml", raeumt = async () => {} } = {}) {
  const h = lade();
  const { context, PstImport } = h;
  const r = { geschrieben: [], weg: [], kopien: [] };
  context.Ci.nsMsgMessageFlags = { Read: 1, Marked: 4 };
  context.Components = { isSuccessCode: s => s === 0 };
  context.ChromeUtils.generateQI = () => () => {};
  context.PathUtils.tempDir = "/tmp";
  context.IOUtils = {
    createUniqueFile: legtAn,
    writeUTF8: async (pfad, text) => {
      await schreibt();
      r.geschrieben.push([pfad, text]);
    },
    remove: async pfad => {
      if (typeof pfad == "string") { // (nicht die Protokolldatei von log())
        r.weg.push(pfad);
        await raeumt();
      }
    },
  };
  context.Cc["@mozilla.org/file/local;1"].createInstance = () => ({ initWithPath(p) { this.path = p; } });
  context.__kopie = (datei, ziel, ersetzt, entwurf, merkmale, _schlagwort, listener) => {
    r.kopien.push([datei.path, ziel, ersetzt, entwurf, merkmale]);
    kopiert(listener);
  };
  vm.runInContext("MailServices.copy.copyFileMessage = __kopie", context);
  PstImport.mime = d => `Subject: ${d.subject}`;
  return { PstImport, r };
}
const mail = { subject: "Probe", read: true, flagged: true };

test("Import-Mail: in den Zielordner kopiert, mit Gelesen und Stern, Zwischendatei danach weg", async () => {
  const u = mit();
  assert.equal(await u.PstImport.addMessage(mail, "Ziel"), true);
  assert.deepEqual(u.r.geschrieben, [["/tmp/halo-pst-1.eml", "Subject: Probe"]]);
  assert.deepEqual(u.r.kopien, [["/tmp/halo-pst-1.eml", "Ziel", null, false, 5]]);
  assert.deepEqual(u.r.weg, ["/tmp/halo-pst-1.eml"]);
  const ohne = mit();
  await ohne.PstImport.addMessage({ subject: "x" }, "Ziel");
  assert.equal(ohne.r.kopien[0][4], 0);
});

test("Import-Mail: das Ergebnis und das Aufräumen warten auf das Ende des Kopierens", async () => {
  let ende;
  const u = mit({ kopiert: l => (ende = l) });
  let fertig = null;
  const lauf = u.PstImport.addMessage(mail, "Ziel").then(x => (fertig = x));
  for (let i = 0; i < 5; i++) {
    await new Promise(r => setTimeout(r, 0));
  }
  assert.equal(fertig, null);
  assert.deepEqual(u.r.weg, []); // die Datei wird noch gelesen
  ende.onStopCopy(0);
  await lauf;
  assert.equal(fertig, true);
  assert.equal(u.r.weg.length, 1);
});

test("Import-Mail: Fehler beim Kopieren (gemeldet, geworfen), beim Schreiben oder beim Anlegen gelten als nicht importiert", async () => {
  const voll = () => {
    throw new Error("NS_ERROR_FILE_NO_DEVICE_SPACE");
  };
  const faelle = { gemeldet: { kopiert: l => l.onStopCopy(0x80550001) }, geworfen: { kopiert: voll }, schreiben: { schreibt: async () => voll() } };
  for (const [name, opts] of Object.entries(faelle)) {
    const u = mit(opts);
    assert.equal(await u.PstImport.addMessage(mail, "Ziel"), false, name);
    assert.deepEqual(u.r.weg, ["/tmp/halo-pst-1.eml"], name);
  }
  const ohne = mit({ legtAn: async () => voll() });
  assert.equal(await ohne.PstImport.addMessage(mail, "Ziel"), false);
  assert.deepEqual([ohne.r.kopien.length, ohne.r.weg.length], [0, 0]);
});

test("Import-Mail: lässt sich die Zwischendatei nicht entfernen, gilt die Mail trotzdem als importiert (sonst käme sie doppelt)", async () => {
  const u = mit({ raeumt: async () => {
    throw new Error("NS_ERROR_FILE_ACCESS_DENIED");
  } });
  assert.equal(await u.PstImport.addMessage(mail, "Ziel"), true);
});

test("Import-Mail: ältere Schreibweise OnStopCopy zählt ebenso", async () => {
  assert.equal(await mit({ kopiert: l => l.OnStopCopy(0) }).PstImport.addMessage(mail, "Ziel"), true);
  assert.equal(await mit({ kopiert: l => l.OnStopCopy(1) }).PstImport.addMessage(mail, "Ziel"), false);
});
