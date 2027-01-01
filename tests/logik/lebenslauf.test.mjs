// Lebenslauf der Erweiterung: Update, Neustart, Abschalten, Wiedereinschalten und Entfernen. Gemerktes, Werte des
// Nutzers und Ausstehendes dürfen dabei weder verloren gehen noch doppelt ausgeführt werden. Das Profil ist die Map der
// Einstellungen: jede neue „Sitzung“ lädt den Code frisch und bekommt nur, was im Profil steht.
// („Später senden“ hat eigene Tests: spaeter-senden.test.mjs)
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { lade } from "./lader.mjs";

const ID = "mail-cards@sebastian.local";
const H = "extensions.mailcards.";
const INDEX = "mailnews.database.global.indexer.enabled";
const MIN = 60 * 1000;

// Thunderbirds eigene Vorgaben (im Lader gibt es keine): gelten, solange der Nutzer nichts gesetzt hat
const VORGABEN = {
  "calendar.item.promptDelete": true, "calendar.event.defaultlength": 60, "mail.tabs.drawInTitlebar": true, [INDEX]: true,
};

// eine Programmsitzung auf dem Profil: einschalten (auch: Start, neue Fassung), abschalten, entfernen, beenden
function sitzung(profil = {}) {
  const h = lade({ prefs: profil });
  const { context } = h;
  for (const art of ["getBoolPref", "getIntPref"]) {
    const lies = context.Services.prefs[art];
    context.Services.prefs[art] = (k, d) => lies(k, k in VORGABEN ? VORGABEN[k] : d);
  }
  const innen = code => vm.runInContext(code, context);
  const hoerer = new Set();
  const AddonManager = {
    PENDING_UNINSTALL: 4,
    addAddonListener: l => hoerer.add(l),
    removeAddonListener: l => hoerer.delete(l),
  };
  const melde = was => [...hoerer].forEach(l => l[was]?.({ id: ID, isActive: false, pendingOperations: 0 }));
  const laden = context.ChromeUtils.importESModule;
  context.ChromeUtils.importESModule = name => (name.endsWith("/AddonManager.sys.mjs") ? { AddonManager } : laden(name));
  // Zeitgeber laufen hier nie ab: geprüft wird, was Start und Ende selbst tun
  context.setTimeout = () => 0;
  context.clearTimeout = () => {};
  innen("log = () => {}");
  let an = null;
  return {
    ...h,
    innen,
    einschalten() {
      an = new h.CardEnhancer({});
      context.__an = an;
      innen("enhancer = __an");
      an.startBasics();
    },
    abbauen() {
      innen("enhancer = null");
      an.restorers.splice(0).forEach(fn => {
        try {
          fn();
        } catch {} // gewollt: wie stop(), Teile ohne Fenster scheitern an den Attrappen
      });
    },
    abschalten() {
      melde("onDisabling");
      this.abbauen();
    },
    entfernen() {
      melde("onUninstalling");
      this.abbauen();
      melde("onUninstalled");
    },
    profil: () => Object.fromEntries(h.prefs),
  };
}

const EIGENE = {
  "calendar.item.promptDelete": true,
  "calendar.event.defaultlength": 45,
  "mail.pane_config.dynamic": 1,
  "mail.tabs.drawInTitlebar": false,
};
const nur = (profil, namen) => Object.fromEntries(Object.keys(namen).map(k => [k, profil[k]]));

test("Lebenslauf: Werte des Nutzers überstehen Neustart und Update, nach dem Abschalten sind alle wieder da", () => {
  let profil = { ...EIGENE };
  for (let i = 0; i < 3; i++) { // Erstinstallation, Neustart, Start mit der neuen Fassung (Beenden baut nichts ab)
    const s = sitzung(profil);
    s.einschalten();
    profil = s.profil();
    assert.equal(profil["calendar.event.defaultlength"], 60);
    assert.equal(profil["mail.pane_config.dynamic"], 2);
  }
  const s = sitzung(profil);
  s.einschalten();
  s.abschalten();
  assert.deepEqual(nur(s.profil(), EIGENE), EIGENE);
});

test("Lebenslauf: Update ohne Neustart (Abbau ohne Abschalten) behält die gemerkten Werte für das spätere Abschalten", () => {
  const alt = sitzung({ ...EIGENE });
  alt.einschalten();
  alt.abbauen();
  const neu = sitzung(alt.profil());
  neu.einschalten();
  neu.abschalten();
  assert.deepEqual(nur(neu.profil(), EIGENE), EIGENE);
});

test("Lebenslauf: aus, ein, aus: abweichende Werte des Nutzers kommen auch beim zweiten Mal zurück", () => {
  let profil = { ...EIGENE };
  for (let i = 0; i < 2; i++) {
    const s = sitzung(profil);
    s.einschalten();
    s.abschalten();
    profil = s.profil();
    assert.deepEqual(nur(profil, EIGENE), EIGENE, `Runde ${i + 1}`);
  }
});

// Wert des Nutzers, der dem von halo.spaces gleicht: einmal aus und zweimal aus
const GLEICH = { "calendar.item.promptDelete": false };
function ausUndEin(runden) {
  let profil = { ...GLEICH };
  for (let i = 0; i < runden; i++) {
    const s = sitzung(profil);
    s.einschalten();
    s.abschalten();
    profil = s.profil();
  }
  return nur(profil, GLEICH);
}
test("Lebenslauf: nach der Erstinstallation abgeschaltet bleibt ein Wert des Nutzers, der dem von halo.spaces gleicht", () => {
  assert.deepEqual(ausUndEin(1), GLEICH);
});
// beim Wiedereinschalten ist es keine Erstinstallation mehr; der gleiche Wert gehört trotzdem dem Nutzer
test("Lebenslauf: aus, ein, aus behält einen Wert des Nutzers, der dem von halo.spaces gleicht", () => {
  assert.deepEqual(ausUndEin(2), GLEICH);
});

test("Lebenslauf: wer die Suchindizierung nach der Ersteinrichtung abschaltet, behält das über Neustart und Update", () => {
  const erste = sitzung();
  erste.einschalten();
  assert.equal(erste.prefs.get(INDEX), true);
  erste.prefs.set(INDEX, false);
  const zweite = sitzung(erste.profil());
  zweite.einschalten();
  assert.equal(zweite.prefs.get(INDEX), false);
});

test("Lebenslauf: Entfernen löscht alle eigenen Einstellungen und lässt fremde stehen", () => {
  const s = sitzung({ ...EIGENE, "mail.fremd": 7 });
  const zweig = [];
  s.context.Services.prefs.getBranch = name => ({ deleteBranch: () => {
    zweig.push(name);
    [...s.prefs.keys()].filter(k => k.startsWith(name)).forEach(k => s.prefs.delete(k));
  } });
  s.einschalten();
  s.entfernen();
  assert.deepEqual(zweig, [H], "genau einmal aufgeräumt");
  assert.deepEqual([...s.prefs.keys()].filter(k => k.startsWith(H)), []);
  assert.deepEqual(nur(s.profil(), EIGENE), EIGENE);
  assert.equal(s.prefs.get("mail.fremd"), 7);
});
test("Lebenslauf: vor halo.spaces abgeschaltete Suchindizierung ist nach dem Entfernen wieder aus", () => {
  const s = sitzung({ [INDEX]: false });
  s.einschalten();
  s.entfernen();
  assert.equal(s.prefs.get(INDEX), false);
});

test("Lebenslauf: Nutzungstag zählt am selben Tag über Neustarts nur einmal, der Dank-Klick ebenso", () => {
  let profil = {};
  for (let i = 0; i < 3; i++) {
    const s = sitzung(profil);
    s.Thanks.today = () => "2027-01-01";
    s.Thanks.countDay();
    s.Thanks.ack();
    assert.deepEqual([s.Thanks.days(), s.Thanks.count()], [1, 1], `Start ${i + 1}`);
    profil = s.profil();
  }
});

test("Lebenslauf: Start über das Manifest und die Hintergrundseite baut nur einmal auf; Beenden baut nicht ab, Abschalten einmal", async () => {
  const s = sitzung();
  const zaehler = { start: 0, stop: 0, flush: 0 };
  s.context.__zaehler = zaehler;
  s.innen(`CardEnhancer = class {
    avatars = { cache: { flush: () => __zaehler.flush++ } };
    start() { __zaehler.start++; }
    stop() { __zaehler.stop++; }
  }`);
  const Api = s.context.mailCards;
  const api = Object.create(Api.prototype);
  const extension = { rootURI: "r", version: "9.9.9", baseURL: "b", manifest: {} };
  Object.defineProperty(api, "extension", { value: extension });
  api.onStartup();
  api.onStartup();
  await api.getAPI({ extension }).mailCards.start({ version: "9.9.9" });
  assert.deepEqual(zaehler, { start: 1, stop: 0, flush: 0 });
  api.onShutdown(true);
  assert.deepEqual(zaehler, { start: 1, stop: 0, flush: 1 });
  api.onShutdown(false);
  api.onShutdown(false);
  assert.deepEqual(zaehler, { start: 1, stop: 1, flush: 2 });
});

test("Lebenslauf: ein Update im laufenden Betrieb wird nur gemeldet, nicht eingespielt", () => {
  const code = readFileSync(new URL("../../extension/background.js", import.meta.url), "utf8");
  const rufe = [];
  let gemeldet = null;
  const browser = {
    mailCards: { start: o => rufe.push(["start", o.version]), updateReady: v => rufe.push(["updateReady", v]) },
    runtime: {
      getManifest: () => ({ version: "1.0" }),
      onUpdateAvailable: { addListener: fn => { gemeldet = fn; } },
      reload: () => rufe.push(["reload"]),
    },
  };
  vm.runInNewContext(code, { browser });
  gemeldet({ version: "1.1" });
  assert.deepEqual(rufe, [["start", "1.0"], ["updateReady", "1.1"]]);
});

test("Lebenslauf: Abschalten während „Senden rückgängig“ schickt jede wartende Mail genau einmal, der Zeitgeber danach keine zweite", async () => {
  const { UndoSend, context } = lade({ prefs: { [`${H}undoSend`]: 10 } });
  const { Services, Ci } = context;
  Object.assign(Ci.nsIMsgCompDeliverMode, { Now: 0, Background: 8 });
  Services.io.offline = false;
  const beobachter = new Set();
  Services.obs.addObserver = o => beobachter.add(o);
  Services.obs.removeObserver = o => beobachter.delete(o);
  const restorers = [];
  context.__an = { restorers };
  vm.runInContext("enhancer = __an", context);
  UndoSend.setVisible = () => {};
  const fenster = () => {
    const win = {
      closed: false, gesendet: 0, zeitgeber: [], document: { getElementById: () => null }, focus() {},
      setTimeout: fn => win.zeitgeber.push(fn), clearTimeout() {}, addEventListener() {}, removeEventListener() {},
      async CompleteGenericSendMessage() {
        win.gesendet++;
        await null;
        win.closed = true;
      },
    };
    return win;
  };
  const wins = [fenster(), fenster()];
  wins.forEach(w => UndoSend.hold(w, 0));
  assert.deepEqual([UndoSend.pending.size, beobachter.size], [2, 1]);
  vm.runInContext("enhancer = null", context);
  restorers.splice(0).forEach(fn => fn());
  wins.forEach(w => w.zeitgeber.forEach(fn => fn())); // schon eingereihter Zeitgeber feuert trotzdem noch
  await new Promise(r => setImmediate(r));
  assert.deepEqual(wins.map(w => w.gesendet), [1, 1]);
  assert.deepEqual([UndoSend.pending.size, UndoSend.sending.size, beobachter.size], [0, 0, 0]);
});

// Zwei fällige Erinnerungen; beim Zurücklegen der zweiten (Server antwortet nicht) endet Thunderbird. Danach neue
// Sitzung auf demselben Profil, Prüfungen über zwölf Minuten (Abstand unter fünf, sonst gilt es als Ruhezustand)
async function neustartBeimErinnern() {
  const PREF = `${H}reminders`;
  const koepfe = { a: { messageId: "a@x" }, b: { messageId: "b@x" } };
  const mails = [koepfe.a, koepfe.b];
  const inbox = { URI: "imap://k/INBOX" };
  const remind = {
    URI: "imap://k/Erinnern", markMessagesRead() {}, updateFolder() {},
    msgDatabase: { getMsgHdrForMessageID: id => mails.find(m => m.messageId == id) || null },
  };
  const mitteilungen = [], verschoben = [];
  const start = profil => {
    const { Remind, prefs, context } = lade({ prefs: profil });
    context.MailServices = { folderLookup: { getFolderForURL: uri => (uri == inbox.URI ? inbox : remind) } };
    context.setTimeout = fn => setTimeout(fn, 0);
    Remind.notify = e => mitteilungen.push(e.id);
    return { Remind, prefs, context };
  };
  const weg = hdr => {
    verschoben.push(hdr.messageId);
    mails.splice(mails.indexOf(hdr), 1);
    return true;
  };
  const eintrag = id => ({ id, at: 1, back: inbox.URI, folder: remind.URI, subject: id });
  const eins = start({ [PREF]: JSON.stringify([eintrag("a@x"), eintrag("b@x")]) });
  await new Promise(haengt => {
    eins.Remind.move = async (src, [hdr]) => {
      if (hdr == koepfe.b) {
        haengt();
        return new Promise(() => {});
      }
      return weg(hdr);
    };
    eins.Remind.check();
  });
  const vorher = [...mitteilungen];
  const zwei = start(Object.fromEntries(eins.prefs));
  zwei.Remind.move = async (src, [hdr]) => weg(hdr);
  const beginn = Date.now();
  for (const min of [0, 4, 8, 12]) {
    vm.runInContext(`Date.now = () => ${beginn + min * MIN}`, zwei.context);
    await zwei.Remind.check();
  }
  return { vorher, mitteilungen, verschoben };
}
test("Lebenslauf: endet Thunderbird mitten im Zurücklegen, kommt jede erinnerte Mail genau einmal zurück", async () => {
  const { vorher, verschoben, mitteilungen } = await neustartBeimErinnern();
  assert.deepEqual(vorher, ["a@x"]);
  assert.deepEqual(verschoben, ["a@x", "b@x"]);
  assert.equal(mitteilungen.filter(id => id == "b@x").length, 1);
});
test("Lebenslauf: endet Thunderbird mitten im Zurücklegen, meldet sich die schon zurückgelegte Mail nicht noch einmal", async () => {
  const { mitteilungen } = await neustartBeimErinnern();
  assert.equal(mitteilungen.filter(id => id == "a@x").length, 1);
});

// Detailspalte der Aufgaben mit offenem Feld „Ort“: die Knoten sind Attrappen, das Feld hängt an der Spalte (remove)
function aufgabeMitOffenemOrt(getippt) {
  const { context } = lade();
  const neu = () => new context.Cu.Attrappe();
  const zeilen = new Map(), gespeichert = [];
  let spalteDa = true, feld = null;
  const knoten = tag => {
    const k = neu();
    k.childNodes = [];
    k.querySelector = sel => {
      if (!zeilen.has(sel)) {
        const z = knoten("div");
        z.klick = null;
        z.addEventListener = (art, fn) => art == "click" && (z.klick = fn);
        zeilen.set(sel, z);
      }
      return zeilen.get(sel);
    };
    k.remove = () => k.id == "mcTaskInfo" && (spalteDa = false);
    if (tag == "input") {
      Object.defineProperty(k, "isConnected", { get: () => spalteDa });
      feld = k;
    }
    return k;
  };
  const aufgabe = ort => ({
    id: "t1", hashId: "t1", title: "Milch", ort, priority: 0, privacy: "PUBLIC", entryDate: null, dueDate: null,
    isCompleted: false, recurrenceInfo: null, calendar: { id: "k", name: "K", getProperty: () => null, getItem: async () => aufgabe("") },
    getProperty: n => (n == "LOCATION" ? ort : null), setProperty(n, v) { if (n == "LOCATION") this.ort = v; },
    deleteProperty() {}, getCategories: () => [], getAlarms: () => [], getAttachments: () => [],
    clone() { return aufgabe(this.ort); },
  });
  const tree = knoten("tree"), teile = { "calendar-task-tree": tree };
  tree.currentTask = aufgabe("");
  for (const id of ["calendar-task-details-description-wrapper", "calendar-task-details-description"]) {
    teile[id] = knoten("div");
  }
  const win = neu();
  win.document = neu();
  win.document.getElementById = id => teile[id] || null;
  win.document.createElementNS = (ns, tag) => knoten(tag);
  win.taskDetailsView = { onSelect() {} };
  win.doTransaction = async (art, item) => gespeichert.push([art, item.ort]);
  const restorers = [];
  context.__info = { win, restorers };
  vm.runInContext("hookTaskInfo(__info.win, __info.restorers)", context);
  zeilen.get('.mc-ti-row[data-icon="location"]').klick({ target: { closest: () => null } });
  feld.value = getippt;
  return { gespeichert, abbauen: () => restorers.splice(0).forEach(fn => fn()), spalteDa: () => spalteDa };
}
test("Lebenslauf: Abschalten mitten im Tippen speichert die offene Eingabe der Aufgabe genau einmal", async () => {
  const s = aufgabeMitOffenemOrt("Wien");
  s.abbauen();
  await new Promise(r => setImmediate(r));
  assert.equal(s.spalteDa(), false);
  assert.deepEqual(s.gespeichert, [["modify", "Wien"]]);
});
test("Lebenslauf: Abschalten mit offenem, unverändertem Feld speichert nichts", async () => {
  const s = aufgabeMitOffenemOrt("");
  s.abbauen();
  await new Promise(r => setImmediate(r));
  assert.deepEqual(s.gespeichert, []);
});
