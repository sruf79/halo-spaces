// PST-Import: ab Thunderbird 162 ist folder.prettyName leer – der übersetzte Name eines Sonderordners (localizedName)
// zählt trotzdem als belegt, eine Datei „Papierkorb.pst“ landet nie im Papierkorb
import { test } from "node:test";
import assert from "node:assert/strict";
import { lade } from "./lader.mjs";

const ordner = (name, localizedName, special) => ({ name, prettyName: undefined, localizedName,
  filePath: { leafName: name }, getFlag: () => special });

test("PST: Sonderordner ohne prettyName (Thunderbird 162) belegt auch seinen übersetzten Namen", () => {
  const { PstImport: P } = lade();
  const lokal = P.topFolders({ subFolders: [ordner("Trash", "Papierkorb", true), ordner("Inbox", "Posteingang", true)] });
  assert.equal(P.targetName("Papierkorb", lokal), "Papierkorb (Outlook)");
  assert.equal(P.targetName("posteingang", lokal), "posteingang (Outlook)");
  assert.equal(P.targetName("Trash", lokal), "Trash (Outlook)");
});

test("PST: Gegenprobe – gewöhnlicher Ordner ohne prettyName sperrt seinen übersetzten Namen nicht", () => {
  const { PstImport: P } = lade();
  const lokal = P.topFolders({ subFolders: [ordner("Projekte", "Projekte alt", false)] });
  assert.equal(P.targetName("Projekte alt", lokal), "Projekte alt");
  assert.equal(P.targetName("Archiv 2025", lokal), "Archiv 2025");
});
