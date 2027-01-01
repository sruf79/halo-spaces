// Popover des Warndreiecks (api/mailliste.js): Name des Kontos, was die Knöpfe tun, Inhalt, Tastatur und Fokus danach
import { test } from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { lade } from "./lader.mjs";
import { fenster, el } from "./minidom.mjs";

function teil() {
  const { context } = lade();
  context.log = () => {};
  const t = Object.fromEntries(["kontoWarnName", "kontoWarnAktion", "kontoWarnFuellen", "kontoWarnPanel", "kontoWarnOeffnen", "KontoStatus"].map(n => [n, vm.runInContext(n, context)]));
  const inbox = { name: "Inbox" };
  const server = { key: "s1", prettyName: "iCloud", type: "imap", rootFolder: { getFolderWithFlags: () => inbox } };
  context.T = { accounts: { getIncomingServer: k => {
    if (k == "weg") throw new Error("NS_ERROR_UNEXPECTED");
    return k == "s1" ? server : null;
  } } };
  vm.runInContext("MailServices = T", context);
  return { ...t, context, server, inbox };
}

test("Warndreieck: Name des Kontos, unbekannt oder gelöscht leer", () => {
  const { kontoWarnName } = teil();
  assert.deepEqual(["s1", "s2", "weg", null].map(k => kontoWarnName(k)), ["iCloud", "", "", ""]);
  const ohneName = teil();
  delete ohneName.server.prettyName;
  assert.equal(ohneName.kontoWarnName("s1"), "", "Konto ohne Namen");
});

function aktionen(t) {
  const getan = [];
  t.context.Services.io = { offline: false, manageOfflineStatus: true };
  t.context.ChromeUtils.importESModule = () => ({ FolderCommands: { editFolder: (f, tab) => getan.push(["ordner", f, tab]) } });
  const top = { MailOfflineMgr: { toggleOfflineStatus: () => getan.push(["online"]) }, GetMessagesForInboxOnServer: s => getan.push(["abrufen", s]),
    MsgAccountManager: (seite, s) => getan.push(["konten", seite, s]) };
  return { getan, top, win: { browsingContext: { topChromeWindow: top } } };
}

test("Warndreieck: jeder Knopf geht Thunderbirds Weg im Hauptfenster", () => {
  const t = teil(), { getan, win } = aktionen(t);
  for (const what of ["online", "nochmal", "einstellungen", "details"]) {
    t.kontoWarnAktion(win, what, "s1");
  }
  assert.deepEqual(getan.map(a => a[0]), ["online", "abrufen", "konten", "ordner"]);
  assert.equal(getan[1][1], t.server);
  assert.deepEqual(getan[2].slice(1), ["am-server.xhtml", t.server]);
  assert.deepEqual(getan[3].slice(1), [t.inbox, "QuotaTab"]);
});

test("Warndreieck: „Try Again“ ohne Netz schaltet online, statt abzurufen", () => {
  const t = teil(), { getan, win } = aktionen(t);
  t.context.Services.io.offline = true;
  t.KontoStatus.offlineLesen();
  assert.equal(t.KontoStatus.offline, "netz");
  t.kontoWarnAktion(win, "nochmal", "s1");
  assert.equal(t.context.Services.io.offline, false);
  assert.equal(t.KontoStatus.offline, null);
  assert.deepEqual(getan, []);
});

test("Warndreieck: Konto inzwischen gelöscht – Knöpfe mit Konto tun nichts, „Go Online“ geht weiter; ohne Posteingang keine Details", () => {
  const t = teil(), { getan, win, top } = aktionen(t);
  for (const key of ["weg", "s2", undefined]) {
    for (const what of ["nochmal", "einstellungen", "details", "sonstwas"]) {
      t.kontoWarnAktion(win, what, key);
    }
  }
  t.server.rootFolder = { getFolderWithFlags: () => null };
  t.kontoWarnAktion(win, "details", "s1");
  assert.deepEqual(getan, []);
  t.kontoWarnAktion(top, "online", "weg"); // schon das Hauptfenster (Listenkopf)
  assert.equal(getan.length, 1);
});

// Fenster mit Dreieck; Popover wie Thunderbirds panel (state, openPopup, hidePopup)
function popover(t) {
  const w = fenster(), d = w.document;
  const createXULElement = d.createXULElement;
  d.createXULElement = n => {
    const p = createXULElement(n);
    p.state = "closed";
    p.geoeffnet = [];
    p.openPopup = (...a) => { p.geoeffnet.push(a); p.state = "open"; p.feuere("popupshown"); };
    p.hidePopup = () => { p.state = "closed"; p.feuere("popuphidden"); };
    return p;
  };
  const btn = el(d, "button.mc-warn", { "data-server-key": "s1" });
  d.body.append(btn);
  d.l10n = { setAttributes: (e, id, args) => { e.setAttribute("data-l10n-id", id); e.setAttribute("data-l10n-args", JSON.stringify(args)); } };
  return { w, d, btn };
}
const knoepfe = panel => panel.querySelectorAll(".mc-warn-button").map(b => b.dataset.what);

test("Warndreieck: Popover einmal je Dokument, Inhalt folgt dem Zustand, Thunderbirds Text nur, wo es einen gibt", () => {
  const t = teil(), { d, btn } = popover(t);
  t.KontoStatus.setzeFehler("s1", "verbindung", { text: "Connection to server a timed out." });
  const panel = t.kontoWarnOeffnen(btn, false);
  assert.equal(t.kontoWarnPanel(d), panel);
  const zeile = panel.querySelector(".mc-warn-line"), detail = panel.querySelector(".mc-warn-detail");
  assert.equal(zeile.textContent, "Cannot connect to iCloud.");
  assert.equal(detail.textContent, "Connection to server a timed out.");
  assert.equal(detail.hidden, false);
  assert.deepEqual(knoepfe(panel), ["nochmal", "einstellungen"]);
  const erster = panel.querySelector(".mc-warn-button");
  // Zertifikat: Text von Fluent, Knöpfe dieselben (nicht neu gebaut, der Fokus bliebe sonst nicht stehen)
  t.KontoStatus.setzeFehler("s1", "zertifikat", { l10n: { id: "cert-error-expired", args: { hostname: "a" } } });
  t.kontoWarnFuellen(panel, btn);
  assert.equal(detail.getAttribute("data-l10n-id"), "cert-error-expired");
  assert.equal(detail.textContent, "");
  assert.equal(panel.querySelector(".mc-warn-button"), erster);
  // offline: kein Text darunter, ein anderer Knopf, der Fluent-Text ist weg
  t.KontoStatus.setzeOffline("gewaehlt");
  t.kontoWarnFuellen(panel, btn);
  assert.equal(detail.hidden, true);
  assert.equal(detail.hasAttribute("data-l10n-id"), false);
  assert.deepEqual(knoepfe(panel), ["online"]);
  assert.equal(panel.querySelector(".mc-warn-button").textContent, "Go Online");
  // behoben: zu
  t.KontoStatus.setzeOffline(null);
  t.KontoStatus.geglueckt("s1");
  t.kontoWarnFuellen(panel, btn);
  assert.equal(panel.state, "closed");
});

test("Warndreieck: per Taste geöffnet steht der Fokus auf dem ersten Knopf und kehrt danach zurück, mit der Maus nicht", () => {
  const t = teil(), { d, btn } = popover(t);
  t.KontoStatus.setzeFehler("s1", "anmeldung", { text: "x" });
  let zurueck = 0;
  const panel = t.kontoWarnOeffnen(btn, true, () => zurueck++);
  assert.equal(d.activeElement, panel.querySelector(".mc-warn-button"));
  const ev = d.activeElement.feuere("keydown", { key: "Escape" });
  assert.equal(ev.defaultPrevented, true);
  assert.equal(panel.state, "closed");
  assert.equal(zurueck, 1);
  d.body.focus();
  t.kontoWarnOeffnen(btn, false, () => zurueck++);
  assert.equal(d.activeElement, d.body);
  panel.feuere("keydown", { key: "a" });
  assert.equal(panel.state, "open");
  panel.hidePopup();
  assert.equal(zurueck, 1);
  // mit der Maus geöffnet, dann in das Popover getabt: zurück
  t.kontoWarnOeffnen(btn, false, () => zurueck++);
  panel.querySelector(".mc-warn-button").focus();
  panel.hidePopup();
  assert.equal(zurueck, 2);
});

test("Warndreieck: Klick auf einen Knopf schließt zuerst und führt dann die Aktion für dieses Konto aus; daneben nichts", () => {
  const t = teil(), { btn } = popover(t);
  const getan = [];
  t.KontoStatus.setzeFehler("s1", "verbindung", {});
  const panel = t.kontoWarnOeffnen(btn, false);
  t.context.kontoWarnAktion = (_w, what, key) => {
    getan.push([what, key, panel.state]);
    throw new Error("Aktion scheitert");
  };
  panel.querySelector(".mc-warn-buttons").feuere("click");
  assert.deepEqual(getan, []);
  panel.querySelectorAll(".mc-warn-button")[1].feuere("click");
  assert.deepEqual(getan, [["einstellungen", "s1", "closed"]]);
  // ist das Popover offen, wird es nicht ein zweites Mal geöffnet
  t.kontoWarnOeffnen(btn, false);
  t.kontoWarnOeffnen(btn, false);
  assert.equal(panel.geoeffnet.length, 2);
});
