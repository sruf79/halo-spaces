// Ganzer Weg einer Erweiterung: Hintergrundseite → Start → Abschalten (Update ohne Neustart) → wieder ein → Entfernen.
// Echtes onStartup/onShutdown mit einer Buchführung statt Thunderbird: alles Angemeldete muss nach dem Abschalten
// wieder weg sein, Thunderbirds Vorgaben und die Werte des Nutzers stehen wie vorher
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { bekannterFehler } from "./bekannt.mjs";
import { lade } from "./lader.mjs";

const datei = name => readFileSync(new URL(`../../extension/${name}`, import.meta.url), "utf8");
const ID = "mail-cards@sebastian.local";
const erweiterung = { rootURI: "root", version: "9.9.9", baseURL: "moz-extension://x/", manifest: { homepage_url: "https://example.com/" } };
const EIGEN = "extensions.mailcards.";
// Thunderbirds Vorgaben, die halo.spaces anfasst (als Nutzerwert oder als Vorgabe für die Laufzeit)
const VORGABEN = {
  "mail.tabs.drawInTitlebar": true, "mail.threadpane.listview": 0, "mail.pane_config.dynamic": 0,
  "mail.threadpane.cardsview.rowcount": 3, "mail.openMessageBehavior": 2, "toolbar.unifiedtoolbar.buttonstyle": 0,
  "calendar.event.defaultlength": 30, "calendar.task.defaultstart": "none", "calendar.task.defaultdue": "none",
  "calendar.item.editInTab": false, "calendar.item.promptDelete": true, "calendar.dialogs.new.enabled": false,
  "mailnews.database.global.indexer.enabled": true, "gloda.show_as_list_by_default": false,
  "mailnews.show_send_progress": true, "mailnews.sendInBackground": false, "intl.regional_prefs.use_os_locales": false,
  "calendar.events.defaultActionEdit": false, "calendar.alarms.show": true, "mailnews.attachments.display.start_expanded": false,
  "mailnews.start_page.enabled": true, "mailnews.default_sort_type": 18, "mailnews.default_sort_order": 1,
  "ui.useOverlayScrollbars": 0, "ui.scrollbarFadeBeginDelay": 300,
};

function welt({ prefs = {}, os = "Darwin" } = {}) {
  const x = lade({ prefs, os });
  const c = x.context, S = c.Services;
  const innen = (code, wert) => {
    c.__wert = wert;
    return vm.runInContext(code, c);
  };
  // Buch: Art → Liste der noch Angemeldeten
  const buch = new Map();
  const an = (art, was) => buch.set(art, [...(buch.get(art) || []), was]);
  const ab = (art, was) => {
    const liste = [...(buch.get(art) || [])];
    const i = liste.indexOf(was);
    if (i >= 0) liste.splice(i, 1);
    buch.set(art, liste);
  };
  const offen = () => Object.fromEntries([...buch].filter(([, l]) => l.length).map(([art, l]) => [art, l.length]));

  // Einstellungen: Nutzerwerte (x.prefs) vor Vorgaben
  const std = new Map(Object.entries(VORGABEN));
  const lies = (key, def) => (x.prefs.has(key) ? x.prefs.get(key) : std.has(key) ? std.get(key) : def);
  const beobachter = [];
  for (const typ of ["Bool", "Int", "Char", "String"]) {
    S.prefs[`get${typ}Pref`] = lies;
    S.prefs[`set${typ}Pref`] = (k, v) => {
      // wie in Thunderbird: ein Wert gleich der Vorgabe steht nicht als Nutzerwert im Profil
      if (std.get(k) === v) x.prefs.delete(k);
      else x.prefs.set(k, v);
    };
  }
  S.prefs.PREF_INT = 64;
  S.prefs.PREF_BOOL = 128;
  S.prefs.getPrefType = k => ({ number: 64, boolean: 128, string: 32 })[typeof lies(k)] ?? 0;
  S.prefs.addObserver = (k, o) => { an(`pref ${k}`, o); beobachter.push([k, o]); };
  S.prefs.removeObserver = (k, o) => ab(`pref ${k}`, o);
  const zweig = {};
  for (const typ of ["Bool", "Int", "Char", "String"]) {
    zweig[`get${typ}Pref`] = (k, def) => {
      if (!std.has(k) && def === undefined) throw new Error("NS_ERROR_UNEXPECTED");
      return std.has(k) ? std.get(k) : def;
    };
    zweig[`set${typ}Pref`] = (k, v) => std.set(k, v);
  }
  zweig.getPrefType = k => (typeof std.get(k) == "number" ? c.Ci.nsIPrefBranch.PREF_INT : -1);
  S.prefs.getDefaultBranch = () => zweig;
  S.prefs.getBranch = prefix => ({ deleteBranch: () => [...x.prefs.keys()].filter(k => k.startsWith(prefix)).forEach(k => x.prefs.delete(k)) });

  S.obs.addObserver = (o, t) => an(`obs ${t}`, o);
  S.obs.removeObserver = (o, t) => ab(`obs ${t}`, o);
  S.wm.getMostRecentWindow = () => null;
  S.tm.dispatchToMainThread = fn => fn();
  c.ExtensionSupport = {
    registerWindowListener: name => an("Fensterbeobachter", name),
    unregisterWindowListener: name => ab("Fensterbeobachter", name),
  };
  const ms = c.MailServices;
  for (const [ort, name, dazu, weg] of [
    [ms.mailSession, "Ordner", "AddFolderListener", "RemoveFolderListener"],
    [ms.mailSession, "Rückmeldung", "addUserFeedbackListener", "removeUserFeedbackListener"],
    [ms.accounts, "Server", "addIncomingServerListener", "removeIncomingServerListener"],
  ]) {
    ort[dazu] = l => an(name, l);
    ort[weg] = l => ab(name, l);
  }
  const dienst = (vertrag, teile) => {
    const d = c.Cc[vertrag].getService();
    Object.assign(d, teile);
    c.Cc[vertrag].getService = () => d;
    return d;
  };
  dienst("@mozilla.org/messengercompose/sendlater;1", { addListener: l => an("Senden", l), removeListener: l => ab("Senden", l) });
  dienst("@mozilla.org/calendar/alarm-service;1", { addObserver: o => an("Wecker", o), removeObserver: o => ab("Wecker", o) });
  const blaetter = new Set();
  dienst("@mozilla.org/content/style-sheet-service;1", {
    sheetRegistered: u => blaetter.has(u), loadAndRegisterSheet: u => blaetter.add(u), unregisterSheet: u => blaetter.delete(u),
  });
  S.io.newURI = u => u;
  const ersatz = new Map();
  S.io.getProtocolHandler = () => ({ QueryInterface: () => ({ setSubstitution: (n, u) => (u ? ersatz.set(n, u) : ersatz.delete(n)) }) });

  const addons = new Set();
  const AddonManager = {
    PENDING_UNINSTALL: 4, addAddonListener: l => addons.add(l), removeAddonListener: l => addons.delete(l),
    getAddonByID: async () => null, getAddonsByTypes: async () => [],
  };
  const importiert = c.ChromeUtils.importESModule;
  const module = new Map();
  c.ChromeUtils.importESModule = url => {
    if (url.endsWith("/AddonManager.sys.mjs")) return { AddonManager };
    if (url.endsWith("/MailConsts.sys.mjs")) return { MailConsts: { OpenMessageBehavior: { NEW_WINDOW: 0 } } };
    if (url.endsWith("/Timer.sys.mjs")) return { setTimeout: c.setTimeout };
    if (!module.has(url)) module.set(url, importiert(url));
    return module.get(url);
  };

  // Uhr: läuft nur auf Zuruf
  let nr = 0;
  const uhr = new Map();
  c.setTimeout = (fn, ms = 0) => { uhr.set(++nr, { fn, ms }); return nr; };
  c.setInterval = (fn, ms) => { uhr.set(++nr, { fn, ms, takt: true }); return nr; };
  c.clearTimeout = c.clearInterval = id => uhr.delete(id);

  Object.assign(c.Ci.nsMsgViewSortType, { byDate: 18 });
  Object.assign(c.Ci.nsMsgViewSortOrder, { descending: 2 });
  const zeilen = [];
  c.log = (...t) => zeilen.push(t.map(String).join(" "));
  // (die Oberklasse ist eine Attrappe, darum ohne new)
  const karten = { extension: { ...erweiterung, startupReason: "APP_STARTUP" } };
  const P = c.mailCards.prototype;
  return {
    ...x, innen, offen, std, uhr, blaetter, ersatz, addons, zeilen,
    wert: k => lies(k),
    // was Thunderbird beim Beenden in prefs.js schreibt: nur Werte, die von der gerade geltenden Vorgabe abweichen
    // (Preferences.cpp, UserValueToStringForSaving)
    gespeichert: () => Object.fromEntries([...x.prefs].filter(([k, v]) => std.get(k) !== v)),
    fremd: () => Object.fromEntries([...x.prefs].filter(([k]) => !k.startsWith(EIGEN)).sort()),
    fehler: () => zeilen.filter(z => /error/i.test(z)),
    // grund wie Extension.startupReason in Thunderbird: APP_STARTUP, ADDON_INSTALL, ADDON_UPGRADE, ADDON_ENABLE …
    hoch: (grund = "APP_STARTUP") => {
      karten.extension.startupReason = grund;
      P.onStartup.call(karten);
    },
    runter: (beenden = false) => P.onShutdown.call(karten, beenden),
    seite: () => P.getAPI.call(karten, { extension: karten.extension }).mailCards,
    melde: was => [...addons].forEach(l => l[was]?.({ id: ID })),
    // Nutzer schaltet ab bzw. entfernt (Meldungen in Thunderbirds Reihenfolge)
    abschalten() {
      this.melde("onDisabling");
      this.runter();
    },
    entfernen() {
      this.melde("onUninstalling");
      this.runter();
      this.melde("onUninstalled");
    },
  };
}

test("Hintergrundseite: startet mit der Version und hält ein Update bis zum nächsten Start zurück", () => {
  const starts = [], bereit = [], hoerer = [];
  const browser = {
    mailCards: { start: async o => starts.push(o.version), updateReady: v => bereit.push(v) },
    runtime: { getManifest: () => ({ version: "3.1.0" }), onUpdateAvailable: { addListener: fn => hoerer.push(fn) } },
  };
  vm.runInNewContext(datei("background.js"), { browser });
  assert.deepEqual(starts, ["3.1.0"]);
  assert.equal(hoerer.length, 1, "im ersten Takt angemeldet: sonst spielt Thunderbird das Update mitten im Betrieb ein");
  hoerer[0]({ version: "3.2.0" });
  assert.deepEqual(bereit, ["3.2.0"]);
});

test("Manifest und Schema: die Dateien gibt es, jede Funktion des Schemas ist da und umgekehrt (sonst startet nichts)", () => {
  const m = JSON.parse(datei("manifest.json"));
  const api = m.experiment_apis.mailCards;
  assert.deepEqual(api.parent.events, ["startup"]);
  assert.match(datei(m.background.page), /<script src="background\.js">/);
  datei(api.parent.script);
  const schema = JSON.parse(datei(api.schema)).find(n => n.namespace == "mailCards");
  const da = Object.keys(welt().seite()).sort();
  assert.deepEqual(schema.functions.map(f => f.name).sort(), da);
  assert.deepEqual(schema.functions.filter(f => f.async !== true).map(f => f.name), []);
});

test("Start und Abschalten: danach ist alles abgemeldet, kein Zeitgeber läuft, Thunderbirds Vorgaben stehen wie vorher – auch beim zweiten Mal", () => {
  for (const os of ["Darwin", "Linux", "WINNT"]) {
    const w = welt({ os });
    for (const runde of [1, 2]) {
      w.hoch();
      assert.deepEqual(w.fehler(), [], `${os}, Start ${runde}`);
      const an = w.offen();
      assert.ok(Object.keys(an).length > 35 && an.Fensterbeobachter >= 8, `${os}: Start lief nicht bis zum Ende`);
      assert.deepEqual([w.addons.size, w.ersatz.get("mailcards")], [1, "root"]);
      assert.ok(w.blaetter.size >= 3 && w.uhr.size >= 5);
      assert.equal(w.std.get("mailnews.sendInBackground"), true);
      w.runter();
      assert.deepEqual(w.offen(), {}, `${os}, nach Abschalten ${runde}`);
      assert.deepEqual([w.addons.size, w.ersatz.size, [...w.blaetter], w.uhr.size], [0, 0, [], 0]);
      assert.deepEqual(Object.fromEntries(w.std), VORGABEN);
    }
  }
});

test("Abschalten durch den Nutzer: Werte aus der Zeit vor halo.spaces sind zurück (Löschen mit Rückfrage, Terminlänge, Layout, Titelleiste, Mail im Tab)", () => {
  const eigen = { "calendar.event.defaultlength": 45, "mail.pane_config.dynamic": 1, "mail.tabs.drawInTitlebar": false, "mail.openMessageBehavior": 1 };
  const w = welt({ prefs: eigen });
  w.hoch();
  assert.deepEqual([w.wert("calendar.event.defaultlength"), w.wert("mail.pane_config.dynamic"), w.wert("mail.tabs.drawInTitlebar"),
    w.wert("mail.openMessageBehavior"), w.wert("calendar.item.promptDelete")], [60, 2, true, 0, false]);
  w.abschalten();
  for (const [k, v] of Object.entries(eigen)) assert.equal(w.wert(k), v, k);
  assert.equal(w.wert("calendar.item.promptDelete"), true);
  assert.equal(w.addons.size, 1, "wartet weiter auf das Entfernen");
});

test("Update ohne Neustart: nichts wird zurückgestellt, die neue Fassung kennt die Werte des Nutzers noch und gibt sie beim Abschalten zurück", () => {
  const alt = welt({ prefs: { "calendar.event.defaultlength": 45, "mail.pane_config.dynamic": 1 } });
  alt.hoch();
  alt.runter(); // (kein onDisabling beim Update)
  assert.equal(alt.wert("calendar.event.defaultlength"), 60);
  assert.equal(alt.addons.size, 0, "die alte Fassung räumt später nicht dazwischen");
  const neu = welt({ prefs: alt.gespeichert() });
  neu.hoch();
  assert.deepEqual(neu.fehler(), []);
  neu.abschalten();
  assert.deepEqual([neu.wert("calendar.event.defaultlength"), neu.wert("mail.pane_config.dynamic")], [45, 1]);
});

test("Beenden von Thunderbird: bereits Umgestelltes bleibt, der nächste Start meldet sich wieder vollständig an", () => {
  const w = welt({ prefs: { "calendar.event.defaultlength": 45 } });
  w.hoch();
  const vorher = JSON.stringify([...w.prefs]);
  w.runter(true);
  assert.equal(JSON.stringify([...w.prefs]), vorher);
  const neu = welt({ prefs: w.gespeichert() });
  neu.hoch();
  assert.deepEqual(neu.fehler(), []);
  assert.deepEqual(neu.offen(), w.offen());
});

test("Entfernen (auch erst abschalten, dann entfernen): keine eigene Einstellung bleibt, Thunderbird steht wieder auf seinen Werten", () => {
  for (const erstAus of [false, true]) {
    const w = welt({ prefs: { "calendar.event.defaultlength": 45 } });
    w.hoch();
    if (erstAus) w.abschalten();
    w.entfernen();
    assert.deepEqual([...w.prefs.keys()].filter(k => k.startsWith(EIGEN)), []);
    const rest = w.fremd();
    delete rest["mailnews.customDBHeaders"]; // (eigener bekannter Fehler unten)
    assert.deepEqual(rest, { "calendar.event.defaultlength": 45 });
    assert.deepEqual(w.offen(), {});
    assert.equal(w.addons.size, 0);
  }
});

// Nachweis für alte geplante Entwürfe (SendLater.start): „all“ heißt, vorhandene Entwürfe mit X-Halo-Send-At dürfen hinaus.
// Nach einer Neuinstallation gilt keiner (spaeter-senden.test.mjs). Die Kopfzeile bleibt beim Entfernen in
// mailnews.customDBHeaders stehen, darum zählt auch der Startgrund
test("Entfernen und neu installieren: alte geplante Entwürfe gelten nicht als freigegeben", () => {
  const w = welt();
  w.hoch("ADDON_INSTALL");
  w.entfernen();
  const neu = welt({ prefs: w.gespeichert() });
  neu.hoch("ADDON_INSTALL");
  assert.equal(JSON.stringify(neu.innen("SendLater.proof().altPending")), "[]");
});

test("Update aus einer Fassung ohne Nachweis (gleich, beim Programmstart oder nach dem Wiedereinschalten): vorhandene geplante Entwürfe bleiben freigegeben", () => {
  for (const grund of ["ADDON_UPGRADE", "APP_STARTUP", "ADDON_ENABLE"]) {
    const w = welt({ prefs: { "mailnews.customDBHeaders": "x-halo-send-at" } });
    w.hoch(grund);
    assert.equal(w.innen("SendLater.proof().altPending"), "all", grund);
  }
});

// Geplante Mail, halo.spaces lange aus (oder entfernt und neu installiert; die Ablage im Profil bleibt liegen)
const TAG = 24 * 60 * 60 * 1000;
// alt: Entwurf aus einer früheren Fassung (nur X-Halo-Send-At, mit Nachweis) statt eines Auftrags
async function geplant(tage, alt = false) {
  const at = Date.now() - tage * TAG, id = "00000000-0000-4000-8000-000000000001";
  const x = lade({ prefs: alt ? { "extensions.mailcards.sendLaterProof": JSON.stringify({ ids: ["m@x"], told: [], altPending: [] }) } : {} });
  const c = x.context;
  const dateien = new Map(alt ? [] : [[`/p/halo-spaces/send-later/${id}.json`, { id, at, messageId: "m@x", folder: "mailbox://l/Drafts" }]]);
  c.PathUtils = { profileDir: "/p", join: (...t) => t.join("/"), parent: f => f.slice(0, f.lastIndexOf("/")) };
  c.IOUtils = {
    exists: async p => [...dateien.keys()].some(k => k.startsWith(p)), getChildren: async () => [...dateien.keys()],
    readJSON: async p => ({ ...dateien.get(p) }), remove: async p => dateien.delete(p), makeDirectory: async () => {}, writeJSON: async () => {},
  };
  c.Services.io.offline = false;
  const zeilen = alt ? { "x-halo-send-at": String(at) } : { "x-halo-scheduled": `${at} ${id}` };
  const hdr = { flags: 0, messageId: "m@x", getStringProperty: k => zeilen[k] ?? "", setStringProperty: (k, v) => { zeilen[k] = v; } };
  const entwuerfe = [hdr], raus = [], hinweise = [];
  const ordner = { URI: "mailbox://l/Drafts", server: { type: "none" }, msgDatabase: { enumerateMessages: () => [...entwuerfe] },
    deleteMessages: weg => weg.forEach(h => entwuerfe.splice(entwuerfe.indexOf(h), 1)) };
  // look: zu lange überfällig, nur nachsehen; im Postausgang liegt hier nichts
  const ab = async (_mail, _ziel, _alive, look) => look ? null : raus.push("m@x") > 0;
  Object.assign(x.SendLater, { draftFolders: async () => [ordner], outbox: () => ({}), openDrafts: () => new Set(),
    tell: (_id, text) => hinweise.push(text), queueJob: ab, queueWithoutHeader: ab });
  await x.SendLater.check(true);
  await x.SendLater.check();
  // Gesendete, Entwürfe, Hinweise, Auftragsdateien, noch als geplant gezählt
  return [raus.length, entwuerfe.length, hinweise.length, dateien.size, x.SendLater.scheduledAt(hdr) > 0 && entwuerfe.length > 0];
}
const GESENDET = [1, 0, 0, 0, false], LIEGT = [0, 1, 1, 0, false];

test("Geplante Mail: nach kurzem Abschalten (bis knapp 24 Stunden) geht sie beim ersten Lauf hinaus, genau einmal", async () => {
  for (const tage of [0.01, 0.5, 0.99]) {
    assert.deepEqual(await geplant(tage), GESENDET, `${tage} Tage`);
    assert.deepEqual(await geplant(tage, true), GESENDET, `${tage} Tage, frühere Fassung`);
  }
});

for (const [was, alt] of [["Geplante Mail", false], ["Geplanter Entwurf aus einer früheren Fassung", true]]) {
  for (const tage of [1.01, 3, 90]) {
    test(`${was}: halo.spaces war ${tage} Tage aus – nicht gesendet, liegt mit genau einem Hinweis in den Entwürfen`, async () => {
      assert.deepEqual(await geplant(tage, alt), LIEGT);
    });
  }
}

// Ein Dienst wirft beim Start: alles danach läuft weiter, das Abschalten räumt ebenso vollständig auf
for (const [name, code] of [["Später senden", "SendLater"], ["Verbindungszustand der Konten", "KontoStatus"]]) {
  test(`Start: wirft „${name}“, sind Design und Beobachter für das Entfernen trotzdem da`, () => {
    const w = welt();
    w.innen(`${code}.start = () => { throw new Error("kaputt"); }`);
    w.hoch();
    assert.equal(w.ersatz.get("mailcards"), "root");
    assert.equal(w.addons.size, 1);
    assert.equal(w.fehler().length, 1, "der Fehler steht im Protokoll");
    w.runter();
    assert.deepEqual(w.offen(), {});
  });
}

// Ersteinrichtung merkt sich einen schon gleichen Wert als Wert des Nutzers (eigene-werte.test.mjs), das
// Wiedereinschalten nach dem Abschalten ebenso
test("Abschalten: war Löschen schon vorher ohne Rückfrage, bleibt es so", () => {
  const w = welt({ prefs: { "calendar.item.promptDelete": false } });
  w.hoch();
  w.abschalten();
  assert.equal(w.wert("calendar.item.promptDelete"), false);
});

test("Aus, ein, aus: war Löschen schon vorher ohne Rückfrage, bleibt dieser eigene Wert auch beim zweiten Abschalten", () => {
  const w = welt({ prefs: { "calendar.item.promptDelete": false } });
  w.hoch();
  w.abschalten();
  w.melde("onEnabled");
  w.hoch();
  w.abschalten();
  assert.equal(w.wert("calendar.item.promptDelete"), false);
});

// Thunderbird speichert keinen Nutzerwert, der gleich der Vorgabe ist; halo.spaces ändert die Vorgabe auf genau diesen Wert
test("Eigene Wahl gleich der Vorgabe von halo.spaces (Startseite aus, Terminerinnerungen aus, Senden im Hintergrund) übersteht Neustart und Abschalten", () => {
  const eigen = { "mailnews.start_page.enabled": false, "calendar.alarms.show": false, "mailnews.sendInBackground": true,
    "mailnews.show_send_progress": false, "intl.regional_prefs.use_os_locales": true, "calendar.events.defaultActionEdit": true,
    "mailnews.attachments.display.start_expanded": true, "mailnews.default_sort_order": 2 };
  const w = welt({ prefs: eigen });
  w.hoch();
  w.runter(true); // Thunderbird beendet
  const neu = welt({ prefs: w.gespeichert() });
  neu.hoch();
  neu.runter(true); // (auch über mehrere Neustarts)
  const dritter = welt({ prefs: neu.gespeichert() });
  dritter.hoch();
  dritter.abschalten();
  assert.deepEqual(Object.fromEntries(Object.keys(eigen).map(k => [k, dritter.wert(k)])), eigen);
  assert.equal(dritter.prefs.has(`${EIGEN}ownChoices`), false, "danach nichts mehr gemerkt");
});

test("Eigene Wahl gleich der Vorgabe: wer sie später selbst ändert, behält das Neue; ohne eigene Wahl bleibt nichts im Profil", () => {
  const w = welt({ prefs: { "mailnews.start_page.enabled": false } });
  w.hoch();
  w.context.Services.prefs.setBoolPref("mailnews.start_page.enabled", true);
  w.runter(true);
  const neu = welt({ prefs: w.gespeichert() });
  neu.hoch();
  neu.abschalten();
  assert.equal(neu.wert("mailnews.start_page.enabled"), true);
  const ohne = welt();
  ohne.hoch();
  ohne.abschalten();
  const beruehrt = ["mailnews.start_page.enabled", "calendar.alarms.show", "mailnews.sendInBackground", "mailnews.default_sort_order"];
  assert.deepEqual(beruehrt.filter(k => ohne.prefs.has(k)), []);
});

test("Entfernen: vor der Installation selbst Gewähltes kommt zurück (globale Suche aus, Karten einzeilig, Symbolleiste mit Text)", () => {
  const eigen = { "mailnews.database.global.indexer.enabled": false, "mail.threadpane.cardsview.rowcount": 1, "toolbar.unifiedtoolbar.buttonstyle": 1 };
  const w = welt({ prefs: eigen });
  w.hoch();
  w.entfernen();
  assert.deepEqual(Object.keys(eigen).map(k => w.wert(k)), Object.values(eigen));
  assert.deepEqual([...w.prefs.keys()].filter(k => k.startsWith(EIGEN)), []);
});

test("Start über die Hintergrundseite (Reserve): die Projektadresse ist da, „Recommend“ im Info-Fenster geht", async () => {
  const w = welt();
  await w.seite().start({});
  assert.equal(w.innen("extensionHomepage"), "https://example.com/");
});
