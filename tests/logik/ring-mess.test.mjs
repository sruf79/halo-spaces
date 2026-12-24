// Messstellen am Ring der Glasröhre (RING_MESS_JS in halo_test.py, Prüfung „Glasröhre nach dem Umsortieren …“): Gecko
// zeichnet den Kasten des Rings (38 px) mit auf Bildpunkte gerundeten Kanten, der Ring (hell 2 px, dunkel 1,5 px) liegt
// außen darum. Für jede Lage der Mitte (in 1/64 px) und für einfache und doppelte Auflösung muss jede Messstelle
// außen ganz im gezeichneten Ring und jede innen ganz in der Fläche liegen. Die frühere Messung (feste 20 / 19,5 px von
// der auf halbe px gerundeten Mitte) traf bei einfacher Auflösung oben die Fläche (Windows-CI 24.12.2026, Mitte 237,5).
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const TESTS = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const quelle = execFileSync("python3", ["-c",
  `import sys\nsys.path.insert(0, ${JSON.stringify(TESTS)})\nimport halo_test as h\nsys.stdout.write(h.RING_MESS_JS)`], { encoding: "utf8" });
const ringMess = new Function(`${quelle}\nreturn ringMess;`)();

const R = 19;
// gezeichnete Kanten des Kastens wie Gecko (je Kante auf Bildpunkte gerundet), in px
const kante = (v, dpr) => Math.round(v * dpr) / dpr;
// Bildpunkt [p, p + 1) im Bild mit Maßstab 1 liegt ganz in [a, b)
const drin = (p, a, b) => p >= a - 1e-9 && p + 1 <= b + 1e-9;

const lagen = function* () {
  for (const dpr of [1, 2]) {
    for (const rw of [2, 1.5]) {
      for (let i = 0; i < 64 * 3; i++) {
        const cy = 237 + i / 64, cx = 44 + ((i * 7) % 64) / 64;
        yield { dpr, rw, cx, cy, r: { top: cy - R, bottom: cy + R, left: cx - R, right: cx + R } };
      }
    }
  }
};

test("Messstellen außen liegen ganz im gezeichneten Ring, innen ganz in der Fläche", () => {
  for (const { dpr, rw, cx, cy, r } of lagen()) {
    const o = kante(r.top, dpr), u = kante(r.bottom, dpr), l = kante(r.left, dpr), re = kante(r.right, dpr);
    const { aussen: [unten, oben, links, rechts], innen } = ringMess(r, rw, dpr);
    const fall = `dpr ${dpr}, Ring ${rw} px, Mitte ${cx}/${cy}`;
    assert.ok(drin(unten[1], u, u + rw), `unten ${unten[1]} nicht im Ring [${u}, ${u + rw}) – ${fall}`);
    assert.ok(drin(oben[1], o - rw, o), `oben ${oben[1]} nicht im Ring [${o - rw}, ${o}) – ${fall}`);
    assert.ok(drin(links[0], l - rw, l), `links ${links[0]} nicht im Ring [${l - rw}, ${l}) – ${fall}`);
    assert.ok(drin(rechts[0], re, re + rw), `rechts ${rechts[0]} nicht im Ring [${re}, ${re + rw}) – ${fall}`);
    for (const [x, y] of [unten, oben]) {
      assert.ok(drin(x, l, re), `Spalte ${x} nicht im Kasten – ${fall}`);
    }
    for (const [x, y] of [links, rechts]) {
      assert.ok(drin(y, o, u), `Zeile ${y} nicht im Kasten – ${fall}`);
    }
    for (const [x, y] of innen) {
      assert.ok(drin(y, o + 2, u - 2) && drin(x, l + 2, re - 2), `innen ${x}/${y} nicht in der Fläche – ${fall}`);
      assert.ok(Math.abs(y + 0.5 - (o + u) / 2) <= 16.5, `innen ${y} weiter als 16 px von der Mitte – ${fall}`);
    }
  }
});

test("frühere Messung traf bei einfacher Auflösung oben die Fläche (Beleg für die Korrektur)", () => {
  // Windows-CI 24.12.2026: Mitte 237,25–237,5 (gemeldet 237,5), Kasten gezeichnet ab 218, Ring 216–218
  const cy = 237.3, o = kante(cy - R, 1), alt = Math.round(Math.round(cy * 2) / 2 - 20);
  assert.equal(o, 218);
  assert.ok(!drin(alt, o - 2, o), `alte Stelle ${alt} läge im Ring`);
  const { aussen: [, oben] } = ringMess({ top: cy - R, bottom: cy + R, left: 25, right: 63 }, 2, 1);
  assert.ok(drin(oben[1], o - 2, o));
});
