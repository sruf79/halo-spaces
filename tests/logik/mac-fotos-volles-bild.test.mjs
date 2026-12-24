// Mac: Kontaktfotos – Kontakte ohne Vorschaubild bekommen das volle Foto verkleinert; beschädigte Bilder überspringen nur den Kontakt (GitHub #89)
// Läuft das echte Hilfsskript mit erfundenen Kontakten und Bildern, nie mit den Kontakten des Rechners (nur macOS).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, writeFileSync, mkdtempSync, rmSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";

const quelle = readFileSync(new URL("../../extension/api/grundlagen.js", import.meta.url), "utf8");
const skript = quelle.match(/const MAC_PHOTOS_SCRIPT = `([\s\S]*?)`;/)[1];

// Ersatz für CNContactStore: nil ist $(), Bilder entstehen im Skript selbst
const ersatz = `(function () {
  function bild(w, h, typ) {
    const rep = $.NSBitmapImageRep.alloc.initWithBitmapDataPlanesPixelsWidePixelsHighBitsPerSampleSamplesPerPixelHasAlphaIsPlanarColorSpaceNameBytesPerRowBitsPerPixel(
      null, w, h, 8, 4, true, false, $.NSCalibratedRGBColorSpace, 0, 0);
    return rep.representationUsingTypeProperties(typ, $({}));
  }
  const gross = bild(2000, 1000, $.NSBitmapImageFileTypeTIFF);
  const kontakte = [
    ["kaputt", $(), $("kein Bild").dataUsingEncoding($.NSUTF8StringEncoding)],
    ["abgeschnitten", $(), gross.subdataWithRange($.NSMakeRange(0, 100))],
    ["leer", $(), $.NSData.data],
    ["ohne", $(), $()],
    ["voll", $(), gross],
    ["vorschau", bild(40, 40, $.NSBitmapImageFileTypePNG), $()],
  ];
  return {
    enumerateContactsWithFetchRequestErrorUsingBlock: function (req, err, fn) {
      for (const k of kontakte) {
        fn({ imageDataAvailable: true, identifier: $(k[0]), thumbnailImageData: k[1], givenName: $(k[0]),
          familyName: $(""), organizationName: $(""), emailAddresses: { count: 0 } });
      }
    },
    unifiedContactWithIdentifierKeysToFetchError: function (id) {
      return { isNil: () => false, imageData: kontakte.find(k => k[0] == ObjC.unwrap(id))[2] };
    },
  };
})()`;

test("Kontaktfotos: volles Foto verkleinert ohne Vorschaubild, beschädigte Bilder brechen den Abgleich nicht ab",
  { skip: process.platform != "darwin" }, () => {
    const dir = mkdtempSync(join(tmpdir(), "halo-fotos-"));
    try {
      const alt = "$.CNContactStore.alloc.init;";
      assert.ok(skript.includes(alt));
      const datei = join(dir, "skript.js");
      writeFileSync(datei, skript.replace(alt, () => ersatz + ";"));
      const out = execFileSync("/usr/bin/osascript", ["-l", "JavaScript", datei, dir], { encoding: "utf8" });
      assert.equal(out.trim(), "2 1");
      // zweiter Lauf ohne Änderung: nichts neu geschrieben
      const out2 = execFileSync("/usr/bin/osascript", ["-l", "JavaScript", datei, dir], { encoding: "utf8" });
      assert.equal(out2.trim(), "2 0");
      const liste = JSON.parse(readFileSync(join(dir, "index.json"), "utf8"));
      assert.deepEqual(liste.map(e => e.n), ["voll", "vorschau"]);
      const jpg = readFileSync(join(dir, "voll.img"));
      assert.deepEqual([...jpg.subarray(0, 2)], [0xff, 0xd8]);
      // Maße aus dem SOF-Segment: längste Kante 320 px
      let i = 2;
      while (![0xc0, 0xc2].includes(jpg[i + 1])) i += 2 + jpg.readUInt16BE(i + 2);
      assert.deepEqual([jpg.readUInt16BE(i + 7), jpg.readUInt16BE(i + 5)], [320, 160]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
