// Geburtstagskalender: wann CardEnhancer.hookBirthdays (extension/api/mailkarten.js) abgleicht, und dass nach dem
// Abschalten kein Kalender zurückbleibt
import { test } from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { lade } from "./lader.mjs";

const ruhe = async () => {
  for (let i = 0; i < 10; i++) {
    await new Promise(r => setImmediate(r));
  }
};

// syncBirthdays wartet, bis der Test ihn mit weiter() beendet; die Uhr stellt der Test mit vor(ms)
function aufbau({ kalenderNach = 0 } = {}) {
  const { context } = lade();
  const m = Object.create(vm.runInContext("CardEnhancer", context).prototype);
  m.restorers = [];
  let jetzt = 0, nr = 0;
  const uhren = new Map();
  context.setTimeout = (fn, ms) => (uhren.set(++nr, { fn, um: jetzt + ms }), nr);
  context.clearTimeout = id => uhren.delete(id);
  const vor = async ms => {
    const ende = jetzt + ms;
    for (;;) {
      const [id, u] = [...uhren].filter(([, x]) => x.um <= ende).sort((a, b) => a[1].um - b[1].um)[0] || [];
      if (!u) {
        break;
      }
      jetzt = u.um;
      uhren.delete(id);
      u.fn();
      await ruhe();
    }
    jetzt = ende;
  };
  const beobachter = new Map();
  context.Services.obs.addObserver = (o, t) => beobachter.set(t, o);
  context.Services.obs.removeObserver = (o, t) => beobachter.get(t) == o && beobachter.delete(t);
  const addons = new Set();
  const manager = { get mCache() { return jetzt >= kalenderNach ? {} : null; } };
  context.ChromeUtils.importESModule = name => name.includes("AddonManager")
    ? { AddonManager: { addAddonListener: l => addons.add(l), removeAddonListener: l => addons.delete(l) } }
    : { cal: { manager: { wrappedJSObject: manager } } };
  // was goodbye() sonst noch aufräumt, prüfen andere Tests
  vm.runInContext("restorePersonalBookName = restoreUserPrefs = () => {}; EarlyTheme.syncing = null; EarlyTheme.remove = async () => {}; ToolbarStart.forget = () => {}", context);
  m.removeSearchFolder = () => {};
  const stand = { kalender: false, angelegt: [], laeufe: 0, zugleich: 0, hoechstens: 0 };
  m.birthdayCalendar = () => {
    stand.kalender || stand.angelegt.push(jetzt);
    stand.kalender = true;
  };
  m.removeBirthdayCalendar = () => { stand.kalender = false; };
  const offen = [];
  m.syncBirthdays = async () => {
    stand.laeufe++;
    stand.hoechstens = Math.max(stand.hoechstens, ++stand.zugleich);
    m.birthdayCalendar();
    try {
      await new Promise((ja, nein) => offen.push({ ja, nein }));
    } finally {
      stand.zugleich--;
    }
  };
  m.hookBirthdays();
  return { stand, vor, uhren, beobachter, addons,
    weiter: async (fehler = null) => {
      const o = offen.shift();
      fehler ? o.nein(fehler) : o.ja();
      await ruhe();
    },
    kontakt: () => beobachter.get("addrbook-contact-updated").observe(),
    abschalten: () => [...addons].forEach(l => l.onDisabling({ id: "mail-cards@sebastian.local" })),
    abbauen: () => m.restorers.forEach(f => f()) };
}

test("Geburtstage: der Kalender steht, sobald Thunderbirds Kalenderliste da ist, der erste Abgleich folgt nach 9 Sekunden", async () => {
  const g = aufbau({ kalenderNach: 450 });
  await g.vor(8999);
  assert.deepEqual([g.stand.angelegt, g.stand.laeufe], [[500], 0]);
  await g.vor(1);
  assert.equal(g.stand.laeufe, 1);
});

test("Geburtstage: viele Änderungen an Kontakten ergeben einen Abgleich, drei Sekunden nach der letzten", async () => {
  const g = aufbau();
  await g.vor(9000);
  await g.weiter();
  for (let i = 0; i < 20; i++) {
    g.kontakt();
    await g.vor(1000);
  }
  assert.equal(g.stand.laeufe, 1);
  await g.vor(2000);
  assert.equal(g.stand.laeufe, 2);
});

test("Geburtstage: nie zwei Abgleiche zugleich; Änderungen währenddessen ergeben genau einen weiteren, auch wenn der erste scheitert", async () => {
  for (const fehler of [null, new Error("voll")]) {
    const g = aufbau();
    await g.vor(9000);
    for (let i = 0; i < 3; i++) {
      g.kontakt();
      await g.vor(3000);
    }
    assert.equal(g.stand.laeufe, 1);
    await g.weiter(fehler);
    assert.equal(g.stand.laeufe, 2);
    await g.weiter();
    assert.deepEqual([g.stand.laeufe, g.stand.hoechstens, g.stand.zugleich], [2, 1, 0]);
    g.kontakt();
    await g.vor(3000);
    assert.equal(g.stand.laeufe, 3);
  }
});

test("Geburtstage: abgeschaltet, während ein Abgleich läuft und ein weiterer ansteht – kein neuer Kalender bleibt zurück", async () => {
  const g = aufbau();
  await g.vor(9000);
  g.kontakt();
  await g.vor(3000);
  g.abschalten();
  await g.weiter();
  g.abbauen();
  await g.vor(60000);
  assert.deepEqual([g.stand.kalender, g.stand.laeufe], [false, 1]);
});

test("Geburtstage: zwischen Abschalten und Abbau abgelaufene Wartezeiten legen den Kalender nicht wieder an", async () => {
  const g = aufbau({ kalenderNach: 500 });
  g.abschalten();
  await g.vor(20000);
  g.abbauen();
  assert.deepEqual([g.stand.kalender, g.stand.laeufe], [false, 0]);
});

test("Geburtstage: Abbau ohne Abschalten (Beenden, Update) lässt den Kalender stehen und meldet alles ab; ein anderes Add-on stört nicht", async () => {
  const g = aufbau();
  await g.vor(9000);
  await g.weiter();
  [...g.addons].forEach(l => l.onDisabling({ id: "anderes@example.com" }));
  assert.equal(g.stand.kalender, true);
  g.kontakt();
  g.abbauen();
  await g.vor(60000);
  assert.deepEqual([g.stand.kalender, g.stand.laeufe, g.uhren.size, g.beobachter.size, g.addons.size], [true, 1, 0, 0, 0]);
});
