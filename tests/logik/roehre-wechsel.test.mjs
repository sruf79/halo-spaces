// Glasröhre: Schritt des Wechsels aus updateGlow (roehreWechsel). Beim ersten Öffnen der Webseite ist kurz kein Knopf
// aktiv (Thunderbird nimmt dem alten Knopf „current“, bevor der neue Tab als fünfter Bereich gilt); ein Aufruf von
// updateGlow in dieser Lücke darf den Wechsel nicht verhindern
import { test } from "node:test";
import assert from "node:assert/strict";
import { lade } from "./lader.mjs";

const { roehreWechsel, ROEHRE_LUECKE } = lade();
const IDS = "mailButton,calendarButton,addressBookButton,tasksButton,chatButton";
const TILES = IDS.split(",");
const ja = () => true;
// Folge von Aufrufen [Platz, Zeit] wie aus updateGlow; liefert die Aktionen
const folge = (schritte, { laeuft = false, erlaubt = ja } = {}) => {
  let vor = null;
  return schritte.map(([i, t], n) => {
    // (ein Wechsel läuft erst ab dem zweiten Aufruf)
    const r = roehreWechsel(vor, IDS, i, i >= 0 ? TILES[i] : null, t, laeuft && n > 0, erlaubt);
    vor = r.vor;
    return r.aktion == "start" ? `start ${r.von}→${i}` : r.aktion;
  });
};

test("Lücke ohne aktiven Knopf (erstes Öffnen der Webseite): der Wechsel von Mail zur Webseite beginnt trotzdem", () => {
  assert.deepEqual(folge([[0, 0], [-1, 10], [4, 12]]), [null, null, "start 0→4"]);
  // (mehrere Aufrufe in der Lücke)
  assert.deepEqual(folge([[0, 0], [-1, 10], [-1, 300], [4, 600]]), [null, null, null, "start 0→4"]);
});

test("Gegenprobe: ohne Lücke unverändert; zurück auf denselben Knopf kein Wechsel", () => {
  assert.deepEqual(folge([[0, 0], [1, 5]]), [null, "start 0→1"]);
  assert.deepEqual(folge([[0, 0], [-1, 10], [0, 20]]), [null, null, null]);
  assert.deepEqual(folge([[2, 0], [2, 50]]), [null, null]);
});

test("Lücke ab ROEHRE_LUECKE ms: kein Wechsel mehr (der alte Knopf gilt nicht mehr als vorher aktiv)", () => {
  assert.equal(ROEHRE_LUECKE, 1000);
  assert.deepEqual(folge([[0, 0], [-1, 10], [4, 10 + ROEHRE_LUECKE]]), [null, null, null]);
  assert.deepEqual(folge([[0, 0], [-1, 10], [-1, 10 + ROEHRE_LUECKE], [4, 20 + ROEHRE_LUECKE]]), [null, null, null, null]);
  assert.deepEqual(folge([[0, 0], [-1, 10], [4, 9 + ROEHRE_LUECKE]]), [null, null, "start 0→4"]);
});

test("laufender Wechsel: in der kurzen Lücke läuft er weiter, nach ihr oder bei geänderten Knöpfen endet er", () => {
  assert.deepEqual(folge([[0, 0], [-1, 10]], { laeuft: true }), [null, null]);
  assert.deepEqual(folge([[0, 0], [-1, 10], [-1, 10 + ROEHRE_LUECKE]], { laeuft: true }), [null, null, "ende"]);
  let vor = roehreWechsel(null, IDS, 0, TILES[0], 0, false, ja).vor;
  assert.equal(roehreWechsel(vor, "mailButton,chatButton", -1, null, 5, true, ja).aktion, "ende");
  assert.equal(roehreWechsel(vor, IDS, 1, TILES[1], 5, true, () => false).aktion, "ende");
});

test("nicht erlaubt oder andere Knöpfe: kein Wechsel; erlaubt wird nur bei Bedarf gefragt", () => {
  assert.deepEqual(folge([[0, 0], [1, 5]], { erlaubt: () => false }), [null, null]);
  const vor = roehreWechsel(null, IDS, 0, TILES[0], 0, false, ja).vor;
  assert.equal(roehreWechsel(vor, "calendarButton,mailButton", 1, "mailButton", 5, false, ja).aktion, null);
  let gefragt = 0;
  roehreWechsel(vor, IDS, 0, TILES[0], 5, false, () => ++gefragt);
  roehreWechsel(vor, IDS, -1, null, 5, true, () => ++gefragt);
  assert.equal(gefragt, 0);
});
