// Mailkarte mit dem Finger auf einen Ordner ziehen (hookTouchMailDrag): Anheben wählt nicht, gezogen wird erst beim
// ersten Weg; abgelegt wird nur, solange Auswahl und Ziel noch die gemerkten sind
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { lade } from "./lader.mjs";

function ziel(extra = {}) {
  const hoerer = [];
  return Object.assign({
    hoerer,
    addEventListener(type, fn, opt) {
      hoerer.push({ type, fn, opt });
    },
    removeEventListener(type, fn) {
      const i = hoerer.findIndex(x => x.type == type && x.fn == fn);
      if (i >= 0) {
        hoerer.splice(i, 1);
      }
    },
    fire(e) {
      for (const x of hoerer.filter(x => x.type == e.type)) {
        x.fn(e);
      }
      return e;
    },
  }, extra);
}

const klassen = () => {
  const set = new Set();
  return { add: (...k) => k.forEach(x => set.add(x)), remove: (...k) => k.forEach(x => set.delete(x)), contains: k => set.has(k), set };
};

// Mailliste rechts (x ab 100, Zeilen je 20 px hoch), Ordnerliste links (x unter 100, Zeilen je 20 px)
function aufbau({ mails = ["a", "b", "c", "d"], gewaehlt = [], ziele = ["Archiv", "Projekt"] } = {}) {
  const { hookTouchMailDrag, context } = lade();
  const quelle = { URI: "mailbox://q/Inbox", canDeleteMessages: true, flags: 0, canFileMessages: true };
  const ansicht = { hdrs: mails.map(m => ({ folder: quelle, messageKey: m })), sel: [...gewaehlt], waehlen: [] };
  // (nachgeholte Kontextmenüs, die an einer Zeile ankommen)
  const menues = [];
  const zeilen = mails.map((_, i) => ({
    index: i, isConnected: true, classList: klassen(),
    closest(sel) {
      return /^tr/.test(sel) ? this : sel == "tbody" ? {} : null;
    },
    dispatchEvent(e) {
      menues.push({ zeile: i, type: e.type, button: e.button });
      return true;
    },
  }));
  const ordner = new Map([[quelle.URI, quelle]]);
  const ordnerZeilen = [quelle.URI, ...ziele.map(n => `mailbox://q/${n}`)].map(uri => {
    if (!ordner.has(uri)) {
      ordner.set(uri, { URI: uri, canFileMessages: true, isServer: false });
    }
    return {
      uri, isConnected: true, classList: klassen(),
      closest() {
        return this;
      },
    };
  });
  const flaeche = ziel();
  const tree = {
    parentElement: flaeche,
    contains: () => true,
    get selectedIndices() {
      return [...ansicht.sel];
    },
    set selectedIndex(i) {
      ansicht.sel = [i];
      ansicht.waehlen.push(i);
    },
  };
  const folders = {
    contains: () => true,
    querySelector: () => ordnerZeilen.find(z => z.classList.contains("drop-target") && z.classList.contains("mc-touch-drop")) ?? null,
  };
  const uhr = { t: 0 };
  const zeitgeber = [];
  const a3 = ziel({
    performance: { now: () => uhr.t },
    setTimeout: (fn, ms) => zeitgeber.push({ fn, ms, aus: false }) - 1,
    clearTimeout: id => {
      if (zeitgeber[id]) {
        zeitgeber[id].aus = true;
      }
    },
    MouseEvent: class {
      constructor(type, init) {
        Object.assign(this, init, { type });
      }
    },
    document: {
      getElementById: id => ({ threadTree: tree, folderTree: folders })[id] ?? null,
      elementFromPoint: (x, y) => (x < 100 ? ordnerZeilen : zeilen)[Math.floor(y / 20)] ?? null,
    },
    gDBView: {
      getMsgHdrAt: i => ansicht.hdrs[i],
      getSelectedMsgHdrs: () => ansicht.sel.map(i => ansicht.hdrs[i]),
    },
    gViewWrapper: { isExpandedGroupedByHeaderAtIndex: () => false },
    top: { msgWindow: null },
  });
  const kopien = [];
  context.MailServices = {
    folderLookup: { getFolderForURL: uri => ordner.get(uri) ?? null },
    copy: { copyMessages: (src, hdrs, dest, isMove) => kopien.push({ von: src.URI, mails: Array.from(hdrs, h => h.messageKey), nach: dest.URI, isMove }) },
  };
  const restorers = [];
  hookTouchMailDrag(a3, restorers);
  const ev = (type, o = {}) => ({
    type, pointerType: "touch", isPrimary: true, pointerId: 7, cancelable: true, defaultPrevented: false,
    preventDefault() {
      this.defaultPrevented = true;
    },
    stopPropagation() {},
    stopImmediatePropagation() {},
    ...o,
  });
  // Gesten: Finger auf Mail i setzen, halten (langes Drücken des Systems), ziehen nach (x, y), loslassen
  const g = {
    down(i) {
      g.letzt = null;
      g.lage = { x: 200, y: i * 20 + 10, target: zeilen[i] };
      a3.fire(ev("pointerdown", { clientX: g.lage.x, clientY: g.lage.y, target: zeilen[i] }));
    },
    halten() {
      uhr.t += 500;
      flaeche.fire(ev("contextmenu", { clientX: g.lage.x, clientY: g.lage.y, target: g.lage.target }));
    },
    zieh(x, y) {
      g.letzt = { x, y };
      a3.fire(ev("pointermove", { clientX: x, clientY: y }));
    },
    // Ordnerzeile k der Ordnerliste (0 ist der eigene Ordner)
    zuOrdner(k) {
      g.zieh(150, g.lage.y);
      g.zieh(50, k * 20 + 10);
    },
    los(x = g.letzt?.x ?? g.lage.x, y = g.letzt?.y ?? g.lage.y) {
      a3.fire(ev("pointerup", { clientX: x, clientY: y }));
    },
  };
  // Zeitgeber, die bis jetzt fällig wären, laufen lassen
  const laufen = () => {
    for (const z of zeitgeber) {
      if (!z.aus) {
        z.aus = true;
        z.fn();
      }
    }
  };
  return { a3, ansicht, zeilen, ordnerZeilen, ordner, kopien, restorers, g, uhr, flaeche, ev, laufen, zeitgeber, menues };
}

test("Finger Mail: Anheben ändert die Auswahl nicht (keine Mail öffnen, nichts wählen)", () => {
  const { ansicht, g } = aufbau({ gewaehlt: [2] });
  g.down(0);
  g.halten();
  assert.deepEqual(ansicht.sel, [2]);
  assert.deepEqual(ansicht.waehlen, []);
});

test("Finger Mail: gehalten und ohne Weg losgelassen bleibt die Auswahl, es wird nichts verschoben", () => {
  const { ansicht, kopien, g } = aufbau({ gewaehlt: [0, 3] });
  g.down(1);
  g.halten();
  g.los(200, 30);
  assert.deepEqual(ansicht.sel, [0, 3]);
  assert.deepEqual(ansicht.waehlen, []);
  assert.deepEqual(kopien, []);
});

test("Finger Mail: nicht gewählte Mail wird erst beim ersten Weg gewählt und allein verschoben", () => {
  const { ansicht, kopien, g } = aufbau({ gewaehlt: [0, 1] });
  g.down(2);
  g.halten();
  assert.deepEqual(ansicht.sel, [0, 1]);
  g.zuOrdner(1);
  assert.deepEqual(ansicht.sel, [2]);
  g.los();
  assert.deepEqual(kopien, [{ von: "mailbox://q/Inbox", mails: ["c"], nach: "mailbox://q/Archiv", isMove: true }]);
});

test("Finger Mail: Mehrfachauswahl bleibt beim Anheben und Ziehen und wird ganz verschoben", () => {
  const { ansicht, kopien, g } = aufbau({ gewaehlt: [0, 1, 3] });
  g.down(1);
  g.halten();
  g.zuOrdner(2);
  assert.deepEqual(ansicht.sel, [0, 1, 3]);
  assert.deepEqual(ansicht.waehlen, []);
  g.los();
  assert.deepEqual(kopien, [{ von: "mailbox://q/Inbox", mails: ["a", "b", "d"], nach: "mailbox://q/Projekt", isMove: true }]);
});

test("Finger Mail: der eigene Ordner ist kein Ziel", () => {
  const { kopien, ordnerZeilen, g } = aufbau({ gewaehlt: [] });
  g.down(0);
  g.halten();
  g.zuOrdner(0);
  assert.equal(ordnerZeilen[0].classList.contains("drop-target"), false);
  g.los();
  assert.deepEqual(kopien, []);
});

test("Finger Mail: wird die Auswahl während des Ziehens geändert, bleibt alles, wo es ist", () => {
  const { ansicht, kopien, g } = aufbau({ gewaehlt: [0, 1] });
  g.down(0);
  g.halten();
  g.zuOrdner(1);
  ansicht.sel = [3];
  g.los();
  assert.deepEqual(kopien, []);
});

test("Finger Mail: Abbruch durch das System (pointercancel) legt nichts ab und hebt die Markierung auf", () => {
  const { a3, kopien, ordnerZeilen, g, ev } = aufbau({ gewaehlt: [] });
  g.down(0);
  g.halten();
  g.zuOrdner(1);
  assert.equal(ordnerZeilen[1].classList.contains("mc-touch-drop"), true);
  a3.fire(ev("pointercancel", { clientX: 50, clientY: 30 }));
  assert.equal(ordnerZeilen[1].classList.contains("mc-touch-drop"), false);
  assert.deepEqual(kopien, []);
});

test("Finger Mail: kommt während des Haltens oben eine Mail dazu, wird nichts angehoben und nichts verschoben", () => {
  const { ansicht, kopien, flaeche, g, ev } = aufbau({ gewaehlt: [] });
  g.down(1);
  // (Thunderbird behält Zeile und Nummer und füllt sie neu: Zeile 1 zeigt jetzt Mail a statt b)
  ansicht.hdrs.unshift({ folder: ansicht.hdrs[0].folder, messageKey: "neu" });
  const menu = flaeche.fire(ev("contextmenu", { clientX: g.lage.x, clientY: g.lage.y, target: g.lage.target }));
  assert.equal(menu.defaultPrevented, false);
  g.zuOrdner(1);
  g.los();
  assert.deepEqual(ansicht.waehlen, []);
  assert.deepEqual(kopien, []);
});

test("Finger Mail: ändert sich die Liste zwischen Anheben und erstem Weg, wird nichts gewählt und nichts verschoben", () => {
  const { ansicht, kopien, g } = aufbau({ gewaehlt: [] });
  g.down(1);
  g.halten();
  ansicht.hdrs.unshift({ folder: ansicht.hdrs[0].folder, messageKey: "neu" });
  g.zuOrdner(1);
  g.los();
  assert.deepEqual(ansicht.waehlen, []);
  assert.deepEqual(kopien, []);
});

test("Finger Mail: gezogen wird die Mail vom Aufsetzen, auch wenn sie inzwischen in einer anderen Zeile steht", () => {
  const { ansicht, kopien, zeilen, g } = aufbau({ gewaehlt: [] });
  g.down(1);
  g.halten();
  // (dieselbe Mail b steht nach einer Änderung weiter unten, die Zeile zieht mit: Nummer 2)
  ansicht.hdrs.unshift({ folder: ansicht.hdrs[0].folder, messageKey: "neu" });
  zeilen[1].index = 2;
  g.zuOrdner(1);
  g.los();
  assert.deepEqual(ansicht.waehlen, [2]);
  assert.deepEqual(kopien.map(k => k.mails), [["b"]]);
});

test("Finger Mail: verschiebt sich die Ordnerliste unter dem ruhigen Finger, landet die Mail im markierten Ordner", () => {
  const { kopien, ordnerZeilen, g } = aufbau({ gewaehlt: [] });
  g.down(0);
  g.halten();
  g.zuOrdner(1);
  // (ein Ordner kommt dazu: an der Stelle des Fingers liegt jetzt „Projekt“, „Archiv“ bleibt markiert)
  [ordnerZeilen[1], ordnerZeilen[2]] = [ordnerZeilen[2], ordnerZeilen[1]];
  g.los();
  assert.deepEqual(kopien.map(k => k.nach), ["mailbox://q/Archiv"]);
});

test("Finger Mail: ist der markierte Ordner beim Loslassen weg, bleibt alles, wo es ist", () => {
  const { kopien, ordnerZeilen, g } = aufbau({ gewaehlt: [] });
  g.down(0);
  g.halten();
  g.zuOrdner(1);
  // (Abschnitt klappt zu: die Zeile ist fort, an ihrer Stelle liegt der nächste Ordner)
  const [weg] = ordnerZeilen.splice(1, 1);
  weg.isConnected = false;
  g.los();
  assert.deepEqual(kopien, []);
});

test("Finger Mail: wird der markierte Ordner gelöscht, bleibt alles, wo es ist", () => {
  const { kopien, ordner, g } = aufbau({ gewaehlt: [] });
  g.down(0);
  g.halten();
  g.zuOrdner(1);
  ordner.delete("mailbox://q/Archiv");
  g.los();
  assert.deepEqual(kopien, []);
});

test("Finger Mail: Anheben zeigt die Karte wie überfahren mit Schatten, Loslassen nimmt es in 120 ms zurück", () => {
  const { zeilen, zeitgeber, g, laufen } = aufbau({ gewaehlt: [] });
  const k = () => [...zeilen[1].classList.set].sort();
  g.down(1);
  assert.deepEqual(k(), []);
  g.halten();
  assert.deepEqual(k(), ["mc-touch-held", "mc-touch-lift"]);
  g.zuOrdner(1);
  assert.deepEqual(k(), ["mc-touch-held", "mc-touch-lift"]);
  g.los();
  // (die Fläche geht sofort zurück, der Übergang bleibt, bis die Karte zurück ist)
  assert.deepEqual(k(), ["mc-touch-held"]);
  const zurueck = zeitgeber.filter(z => !z.aus).map(z => z.ms);
  assert.ok(zurueck.length == 1 && zurueck[0] >= 120 && zurueck[0] < 200, String(zurueck));
  laufen();
  assert.deepEqual(k(), []);
});

test("Finger Mail: auch Halten ohne Weg und Abbruch durch das System nehmen die Rückmeldung zurück", () => {
  for (const ende of ["pointerup", "pointercancel"]) {
    const { a3, zeilen, g, ev, laufen } = aufbau({ gewaehlt: [] });
    g.down(2);
    g.halten();
    assert.ok(zeilen[2].classList.contains("mc-touch-lift"), ende);
    a3.fire(ev(ende, { clientX: g.lage.x, clientY: g.lage.y }));
    laufen();
    assert.deepEqual([...zeilen[2].classList.set], [], ende);
  }
});

test("Finger Mail: Wischen vor dem Halten und eine andere Mail in der Zeile zeigen keine Rückmeldung", () => {
  const a = aufbau({ gewaehlt: [] });
  a.g.down(1);
  a.g.zieh(200, 60);
  a.g.halten();
  assert.deepEqual([...a.zeilen[1].classList.set], []);
  const b = aufbau({ gewaehlt: [] });
  b.g.down(1);
  b.ansicht.hdrs.unshift({ folder: b.ansicht.hdrs[0].folder, messageKey: "neu" });
  b.g.halten();
  assert.deepEqual([...b.zeilen[1].classList.set], []);
});

test("Finger Mail: Stil der Rückmeldung – Fläche wie überfahren, Schatten hell 16 %, dunkel 40 %, 120 ms, ohne Größenänderung", () => {
  const uc = readFileSync(new URL("../../chrome/userChrome.css", import.meta.url), "utf8");
  const hand = uc.slice(0, uc.indexOf("/* ==== Bereiche:"));
  const schatten = [...hand.matchAll(/--mt-touch-lift-shadow:\s*([^;]+);/g)].map(m => m[1]);
  assert.deepEqual(schatten, ["0 4px 12px rgba(0, 0, 0, 0.16)", "0 4px 12px rgba(0, 0, 0, 0.40)"]);
  const regel = sel => hand.match(new RegExp(`${sel.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")} \\{([^}]*)\\}`))?.[1] ?? "";
  const an = regel('#threadTree tr[is="thread-card"].mc-touch-lift .card-container');
  assert.match(an, /background: var\(--mt-hover\) !important/);
  assert.match(an, /box-shadow: var\(--mt-touch-lift-shadow\) !important/);
  assert.doesNotMatch(an, /transform|scale|margin|padding|width|height/);
  const weg = regel('#threadTree tr[is="thread-card"].mc-touch-held .card-container');
  assert.match(weg, /background-color 120ms/);
  assert.match(weg, /box-shadow 120ms/);
});

// Kleine Kaskade für die Regeln der Mailkarten im handgeschriebenen Teil von userChrome.css: welcher Wert einer
// Eigenschaft gewinnt am .card-container (oder seinem ::after) einer Zeile in einem bestimmten Zustand (Klassen, Auswahl,
// Fokus in der Liste, Antwort in einer Konversation). Wichtig vor normal, dann Spezifität, dann Reihenfolge. Nur
// Selektoren der Form „#threadTree… tr… .card-container[::after]“; eine unbekannte Pseudoklasse bricht ab, statt still
// nicht zu passen
function kaskade() {
  const uc = readFileSync(new URL("../../chrome/userChrome.css", import.meta.url), "utf8");
  const hand = uc.slice(0, uc.indexOf("/* ==== Bereiche:")).replace(/\/\*[\s\S]*?\*\//g, "");
  const teilen = (text, zeichen) => {
    const teile = [];
    let tiefe = 0, start = 0;
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (c == "(" || c == "[") {
        tiefe++;
      } else if (c == ")" || c == "]") {
        tiefe--;
      } else if (c == zeichen && tiefe == 0) {
        teile.push(text.slice(start, i));
        start = i + 1;
      }
    }
    teile.push(text.slice(start));
    return teile.map(t => t.trim()).filter(Boolean);
  };
  // einfache Teile eines zusammengesetzten Selektors: #id, Typ, .klasse, [attr…], :name, :name(…), ::name
  const stuecke = compound => {
    const out = [];
    let i = 0;
    while (i < compound.length) {
      const rest = compound.slice(i);
      let m;
      if ((m = rest.match(/^::[\w-]+/))) {
        out.push({ art: "element", name: m[0].slice(2) });
      } else if ((m = rest.match(/^:([\w-]+)\(/))) {
        let tiefe = 1, j = m[0].length;
        while (tiefe && j < rest.length) {
          tiefe += rest[j] == "(" ? 1 : rest[j] == ")" ? -1 : 0;
          j++;
        }
        out.push({ art: "funktion", name: m[1], arg: rest.slice(m[0].length, j - 1) });
        m = [rest.slice(0, j)];
      } else if ((m = rest.match(/^:[\w-]+/))) {
        out.push({ art: "pseudo", name: m[0].slice(1) });
      } else if ((m = rest.match(/^#[\w-]+/))) {
        out.push({ art: "id", name: m[0].slice(1) });
      } else if ((m = rest.match(/^\.[\w-]+/))) {
        out.push({ art: "klasse", name: m[0].slice(1) });
      } else if ((m = rest.match(/^\[([\w-]+)(?:(~?=)"([^"]*)")?\]/))) {
        out.push({ art: "attr", name: m[1], op: m[2], wert: m[3] });
      } else if ((m = rest.match(/^[\w-]+/))) {
        out.push({ art: "typ", name: m[0] });
      } else {
        throw new Error(`unbekannter Selektor: ${compound}`);
      }
      i += m[0].length;
    }
    return out;
  };
  const plus = (a, b) => a.map((x, k) => x + b[k]);
  const groesser = (a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2];
  const maxSpez = liste => liste.reduce((best, s) => (groesser(s, best) > 0 ? s : best), [0, 0, 0]);
  // passt der zusammengesetzte Selektor auf el? Liefert die Spezifität oder null
  const passt = (compound, el) => {
    let spez = [0, 0, 0];
    for (const t of stuecke(compound)) {
      let ok;
      if (t.art == "id") {
        ok = el.id == t.name;
        spez = plus(spez, [1, 0, 0]);
      } else if (t.art == "typ") {
        ok = el.tag == t.name;
        spez = plus(spez, [0, 0, 1]);
      } else if (t.art == "element") {
        ok = el.element == t.name;
        spez = plus(spez, [0, 0, 1]);
      } else if (t.art == "klasse") {
        ok = el.klassen.has(t.name);
        spez = plus(spez, [0, 1, 0]);
      } else if (t.art == "attr") {
        const v = el.attrs[t.name];
        ok = !t.op ? v != null : t.op == "=" ? v == t.wert : (v ?? "").split(" ").includes(t.wert);
        spez = plus(spez, [0, 1, 0]);
      } else if (t.art == "pseudo") {
        if (!(t.name in el.pseudo)) {
          throw new Error(`unbekannte Pseudoklasse :${t.name} in ${compound}`);
        }
        ok = el.pseudo[t.name];
        spez = plus(spez, [0, 1, 0]);
      } else if (t.name == "is" || t.name == "not") {
        const args = teilen(t.arg, ",");
        const treffer = args.map(a => passt(a, el));
        ok = t.name == "is" ? treffer.some(Boolean) : treffer.every(x => !x);
        spez = plus(spez, maxSpez(args.map(a => passt(a, { ...el, pseudo: new Proxy(el.pseudo, { has: () => true, get: () => true }) }) ?? [0, 1, 0])));
      } else if (t.name == "has" && /^\+\s*/.test(t.arg)) {
        const arg = t.arg.replace(/^\+\s*/, "");
        ok = !!el.naechste && !!passt(arg, el.naechste);
        spez = plus(spez, passt(arg, { tag: "tr", klassen: new Set(), attrs: new Proxy({}, { get: () => "thread-children" }), pseudo: {} }) ?? [0, 1, 1]);
      } else if (t.name == "dir") {
        ok = false;
        spez = plus(spez, [0, 1, 0]);
      } else {
        throw new Error(`unbekannte Funktion :${t.name} in ${compound}`);
      }
      if (!ok) {
        return null;
      }
    }
    return spez;
  };
  // (Regeln unter @media gelten nur unter ihrer Bedingung, z. B. „Bewegung reduzieren“: hier nicht mitgerechnet)
  let ohneMedia = "";
  for (let i = 0; i < hand.length;) {
    const at = hand.indexOf("@media", i);
    if (at < 0) {
      ohneMedia += hand.slice(i);
      break;
    }
    ohneMedia += hand.slice(i, at);
    let j = hand.indexOf("{", at) + 1, tiefe = 1;
    while (tiefe && j < hand.length) {
      tiefe += hand[j] == "{" ? 1 : hand[j] == "}" ? -1 : 0;
      j++;
    }
    i = j;
  }
  const regeln = [];
  for (const m of ohneMedia.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    regeln.push({ selektoren: teilen(m[1], ","), rumpf: m[2] });
  }
  // Wert der Eigenschaft prop am Ziel ("container" oder "after") einer Zeile im Zustand z
  return (prop, z, ziel = "container") => {
    const baum = { tag: "tree", id: "threadTree", klassen: new Set(), attrs: z.baumAttrs ?? {}, pseudo: { "focus-within": !!z.fokus } };
    const zeile = {
      tag: "tr", klassen: new Set(z.klassen ?? []), naechste: z.naechste,
      attrs: { is: "thread-card", "aria-selected": z.klassen?.includes("selected") ? "true" : undefined, "data-properties": z.props ?? "", ...(z.attrs ?? {}) },
      pseudo: { hover: false },
    };
    const kasten = { tag: "div", klassen: new Set(["card-container"]), attrs: {}, pseudo: {}, element: ziel == "after" ? "after" : undefined };
    let best = null;
    regeln.forEach((r, nr) => {
      const d = [...r.rumpf.matchAll(new RegExp(`(?:^|;)\\s*${prop}\\s*:\\s*([^;]+?)\\s*(!important)?\\s*(?=;|$)`, "g"))].pop();
      if (!d) {
        return;
      }
      for (const sel of r.selektoren) {
        const teile = teilen(sel, " ");
        if (teile.length != 3 || !/^#threadTree/.test(teile[0]) || !/^tr\[is="thread-card"\]/.test(teile[1]) ||
            teile[2] != (ziel == "after" ? ".card-container::after" : ".card-container")) {
          continue;
        }
        const s = [teile[0], teile[1], teile[2]].map((c, k) => passt(c, [baum, zeile, kasten][k]));
        if (s.some(x => !x)) {
          continue;
        }
        const kand = { wert: d[1], wichtig: !!d[2], spez: s.reduce(plus), nr };
        const besser = !best || (kand.wichtig != best.wichtig ? kand.wichtig
          : groesser(kand.spez, best.spez) != 0 ? groesser(kand.spez, best.spez) > 0 : kand.nr >= best.nr);
        if (besser) {
          best = kand;
        }
      }
    });
    return best?.wert ?? null;
  };
}

test("Finger Mail: der Schatten beim Anheben gilt auch für gewählte Karten, Mehrfachauswahl und ab dem ersten Weg (berechnet aus der Kaskade)", () => {
  const wert = kaskade();
  const schatten = "var(--mt-touch-lift-shadow)";
  for (const fokus of [false, true]) {
    // nicht gewählt; gewählt (auch jede Karte einer Mehrfachauswahl und die gezogene nach dem ersten Weg)
    assert.equal(wert("box-shadow", { klassen: ["mc-touch-held", "mc-touch-lift"], fokus }), schatten, `nicht gewählt, Fokus ${fokus}`);
    assert.equal(wert("box-shadow", { klassen: ["mc-touch-held", "mc-touch-lift", "selected"], fokus }), schatten, `gewählt, Fokus ${fokus}`);
    assert.equal(wert("box-shadow", { klassen: ["mc-touch-held", "mc-touch-lift"], attrs: { "aria-selected": "true" }, fokus }), schatten, `aria-selected, Fokus ${fokus}`);
    // die Fläche bleibt bei gewählten Karten die der Auswahl
    assert.equal(wert("background", { klassen: ["mc-touch-lift", "selected"], fokus }), fokus ? "var(--mt-selection)" : "var(--mt-selected-unfocused)");
    assert.equal(wert("background", { klassen: ["mc-touch-lift"], fokus }), "var(--mt-hover)");
    // nicht angehoben, auch im Übergang zurück (nur noch mc-touch-held): kein Schatten
    assert.equal(wert("box-shadow", { klassen: ["mc-touch-held", "selected"], fokus }), "none");
    assert.equal(wert("box-shadow", { klassen: [], fokus }), "none");
  }
});

test("Finger Mail: angehobene Antwort einer Konversation – Fläche und Schatten gerundet am ::after, nicht an der eckigen gemeinsamen Fläche", () => {
  const wert = kaskade();
  const schatten = "var(--mt-touch-lift-shadow)";
  const antwort = { props: "thread-children" };
  for (const fokus of [false, true]) {
    for (const naechste of [undefined, { tag: "tr", klassen: new Set(), attrs: { "data-properties": "thread-children" }, pseudo: {} }]) {
      const z = extra => ({ ...antwort, fokus, naechste, ...extra });
      const was = `Fokus ${fokus}, ${naechste ? "mittlere" : "letzte"} Antwort`;
      // nicht gewählt: Fläche wie beim Überfahren und Schatten, beides am gerundeten ::after
      assert.equal(wert("box-shadow", z({ klassen: ["mc-touch-held", "mc-touch-lift"] })), "none", was);
      assert.equal(wert("box-shadow", z({ klassen: ["mc-touch-held", "mc-touch-lift"] }), "after"), schatten, was);
      assert.equal(wert("background", z({ klassen: ["mc-touch-held", "mc-touch-lift"] }), "after"), "var(--mt-hover)", was);
      // gewählt: Fläche der Auswahl bleibt, nur der Schatten kommt dazu
      assert.equal(wert("box-shadow", z({ klassen: ["mc-touch-held", "mc-touch-lift", "selected"] })), "none", was);
      assert.equal(wert("box-shadow", z({ klassen: ["mc-touch-held", "mc-touch-lift", "selected"] }), "after"), schatten, was);
      assert.equal(wert("background", z({ klassen: ["mc-touch-held", "mc-touch-lift", "selected"] }), "after"),
        fokus ? "var(--mt-selection)" : "var(--mt-selected-unfocused)", was);
      // nicht angehoben: kein Schatten
      assert.ok([null, "none"].includes(wert("box-shadow", z({ klassen: ["mc-touch-held"] }), "after")), was);
      // 120 ms hin und zurück am ::after, solange mc-touch-held steht
      assert.match(wert("transition", z({ klassen: ["mc-touch-held"] }), "after") ?? "", /background-color 120ms.*box-shadow 120ms/, was);
    }
  }
  const uc = readFileSync(new URL("../../chrome/userChrome.css", import.meta.url), "utf8");
  const hand = uc.slice(0, uc.indexOf("/* ==== Bereiche:"));
  // bei „Bewegung reduzieren“ ohne Übergang, auch am ::after
  const ruhig = hand.match(/@media \(prefers-reduced-motion: reduce\) \{\s*#threadTree tr\[is="thread-card"\]\.mc-touch-held[^{]*\{[^}]*\}\s*\}/)?.[0] ?? "";
  assert.match(ruhig, /\.mc-touch-held \.card-container::after/);
  assert.match(ruhig, /transition: none !important/);
  // die gehaltene Zeile liegt über den Nachbarn, damit die nächste Antwort den Schatten nicht abdeckt
  const oben = hand.match(/#threadTree tr\[is="thread-card"\]\.mc-touch-held \{([^}]*)\}/)?.[1] ?? "";
  assert.match(oben, /position: relative !important/);
  assert.match(oben, /z-index: [1-9]/);
});

test("Finger Mail: Halten ohne Weg in einer Mehrfachauswahl holt genau ein Menü an der gehaltenen Mail nach, die Auswahl bleibt ganz (das Menü gilt für alle)", () => {
  const { ansicht, kopien, g, menues } = aufbau({ gewaehlt: [0, 1, 2] });
  g.down(1);
  g.halten();
  g.los();
  assert.deepEqual(menues, [{ zeile: 1, type: "contextmenu", button: 2 }]);
  assert.deepEqual(ansicht.sel, [0, 1, 2]);
  assert.deepEqual(ansicht.waehlen, []);
  assert.deepEqual(kopien, []);
});

test("Finger Mail: kommt zwischen Anheben und Loslassen ohne Weg oben eine Mail dazu, kommt kein Menü für die Nachbarmail", () => {
  const { ansicht, kopien, g, menues } = aufbau({ gewaehlt: [3] });
  g.down(1);
  g.halten();
  // (Thunderbird behält Zeile und Nummer und füllt sie neu: in Zeile 1 steht jetzt die Mail darüber)
  ansicht.hdrs.unshift({ folder: ansicht.hdrs[0].folder, messageKey: "neu" });
  g.los();
  assert.deepEqual(menues, []);
  assert.deepEqual(ansicht.sel, [3]);
  assert.deepEqual(kopien, []);
});

test("Finger Mail: aus einem Ordner ohne Löschrecht wird kopiert, sonst verschoben und vorher die nächste Mail gemerkt", () => {
  for (const [darf, gemerkt] of [[false, 0], [true, 1]]) {
    const { a3, ansicht, kopien, g } = aufbau();
    let n = 0;
    a3.dbViewWrapperListener = { threadPaneCommandUpdater: { updateNextMessageAfterDelete: () => n++ } };
    ansicht.hdrs[0].folder.canDeleteMessages = darf;
    g.down(0);
    g.halten();
    g.zuOrdner(1);
    g.los();
    assert.deepEqual(kopien.map(k => k.isMove), [darf]);
    assert.equal(n, gemerkt);
  }
});

test("Finger Mail: gehalten ohne Weg holt das Menü der ersten Zeile als Rechtsklick nach; nach einem Zug kommt keines", () => {
  const { a3, zeilen, g, ev, uhr, flaeche } = aufbau();
  const menues = [];
  zeilen[0].dispatchEvent = e => menues.push(e);
  g.down(0);
  g.halten();
  g.los(200, 10);
  assert.deepEqual(menues.map(e => [e.type, e.button, e.buttons, e.composed, e.bubbles]), [["contextmenu", 2, 2, true, true]]);
  g.down(0);
  g.halten();
  g.zuOrdner(1);
  g.los();
  assert.equal(menues.length, 1);
  // ein langes Drücken, das erst nach dem Loslassen gemeldet wird, öffnet kein Menü mehr (nur vom Finger, 0,4 s lang)
  const spaet = quelle => flaeche.fire(ev("contextmenu", { inputSource: quelle })).defaultPrevented;
  assert.equal(spaet(5), true);
  assert.equal(spaet(1), false);
  uhr.t += 500;
  assert.equal(spaet(5), false);
  assert.ok(a3.hoerer.every(h => h.opt.capture && h.opt.passive));
  assert.ok(flaeche.hoerer.every(h => h.opt.capture));
});
