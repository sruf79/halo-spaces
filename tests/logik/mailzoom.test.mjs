// Zoom der Mailansicht: Stufe aus Rad-Ereignissen mit ⌘ oder Strg (Pinch am Mac)
import { test } from "node:test";
import assert from "node:assert/strict";
import { lade } from "./lader.mjs";

test("Zoom: Pinch und ⌘ + Mausrad vergrößern bei negativem deltaY, in den Grenzen 50–300 %", () => {
  const { mailZoomStep } = lade();
  // Pinch (Strg, Pixel): Spreizung 0,1 ergibt rund +10 %
  assert.ok(Math.abs(mailZoomStep(1, { deltaY: -10, deltaMode: 0 }) - 1.105) < 0.001);
  // ⌘ + Mausrad in Zeilen bzw. Pixeln
  assert.ok(mailZoomStep(1, { deltaY: -3, deltaMode: 1, metaKey: true }) > 1.1);
  assert.ok(mailZoomStep(1, { deltaY: 40, deltaMode: 0, metaKey: true }) < 0.85);
  // ein großer Ausschlag springt nicht, die Grenzen halten
  assert.ok(mailZoomStep(1, { deltaY: -4000, deltaMode: 0 }) < 1.3);
  assert.equal(mailZoomStep(2.9, { deltaY: -400, deltaMode: 0 }), 3);
  assert.equal(mailZoomStep(0.52, { deltaY: 400, deltaMode: 0 }), 0.5);
});

test("Zoom: eine Raste am Mausrad zoomt gleich weit, auch wenn Windows die Zeilen verdoppelt", () => {
  const { mailZoomStep } = lade();
  for (const richtung of [-1, 1]) {
    const mac = mailZoomStep(1, { deltaY: 3 * richtung, deltaMode: 1, metaKey: true });
    const windows = mailZoomStep(1, { deltaY: 6 * richtung, deltaMode: 1, metaKey: true });
    assert.equal(windows, mac);
  }
  // Strg + Mausrad (Windows, Linux) ebenso
  assert.equal(mailZoomStep(1, { deltaY: -6, deltaMode: 1 }), mailZoomStep(1, { deltaY: -3, deltaMode: 1 }));
});

test("Zoom: verkleinerte Mail wird nicht ein zweites Mal auf die Breite verkleinert", () => {
  const { mailWidthNeed } = lade();
  // 80 %: Seite fest auf 800 px, Ansicht 1000 px breit – das Maß der Seite meldet nur die Ansicht
  assert.equal(mailWidthNeed(784, 1000, 1000, true), 784);
  // ragt etwas über die Ansicht hinaus, zählt es weiter
  assert.equal(mailWidthNeed(784, 1600, 1000, true), 1600);
  // ohne festgehaltene Seite wie bisher
  assert.equal(mailWidthNeed(784, 1000, 1000, false), 1000);
  // vergrößert (Ansicht schmaler als die Seite): die Seite zählt
  assert.equal(mailWidthNeed(784, 800, 400, true), 800);
});

test("Zoom: der Punkt unter dem Zeiger bleibt beim Zoomen stehen", () => {
  const { zoomScrollKeep } = lade();
  // 100 → 200 %: Zeiger 300 px vom Rand, Stelle im Text bei 300 px → neuer Scrollstand 150 (150 + 300 / 2 = 300)
  assert.equal(zoomScrollKeep(0, 300, 1, 2), 150);
  // zurück auf 100 %
  assert.equal(zoomScrollKeep(150, 300, 2, 1), 0);
  // am linken Rand bleibt der Stand
  assert.equal(zoomScrollKeep(40, 0, 1.25, 2), 40);
});

test("Zoom: wirksame Stufe – Thunderbird rundet die eingestellte auf ganze Teiler (60 / Bildschirmmaßstab)", () => {
  const { wirksameStufe } = lade();
  const nah = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} statt ${b}`);
  // Linux (Maßstab 1): 1,24 wirkt wie 60 / 48 = 1,25, 1,23 wie 60 / 49, 1,52 wie 60 / 39
  nah(wirksameStufe(1.24, 1), 1.25);
  nah(wirksameStufe(1.23, 1), 60 / 49);
  nah(wirksameStufe(1.52, 1), 60 / 39);
  nah(wirksameStufe(0.62, 1), 60 / 97);
  nah(wirksameStufe(1, 1), 1);
  // Retina (Maßstab 2, Teiler 30): 1,94 wirkt wie 2, 1,1 wie 30 / 27, 1,7 wie 30 / 18
  nah(wirksameStufe(1.94, 2), 2);
  nah(wirksameStufe(1.1, 2), 30 / 27);
  nah(wirksameStufe(1.7, 2), 30 / 18);
  // Windows 150 % (Teiler 40)
  nah(wirksameStufe(1.24, 1.5), 40 / 32);
});

test("Zoom: wirksame Stufe genau auf der Rundungsgrenze wie Thunderbird (einfache Genauigkeit), gemessene Stufe vor der Rechnung", () => {
  const { wirksameStufe, gemesseneStufe } = lade();
  const nah = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} statt ${b}`);
  // je Stufe die Zahl, wie sie eingestellt ist, und wie fullZoom sie liefert (einfache Genauigkeit, 1,600000024)
  const beide = (z, dpr, soll) => [z, Math.fround(z)].forEach(s => nah(wirksameStufe(s, dpr), soll));
  // 60 / 1,6 = 37,5: Thunderbird rundet auf 38 (vorher aus fullZoom 37, 1,622 statt 1,579, Leerraum unter der Karte)
  beide(1.6, 1, 60 / 38);
  // Retina: 80 % wirkt wie 30 / 38 (vorher aus fullZoom 30 / 37), 240 % wie 30 / 12 = 2,5 (vorher 30 / 13, Sprung
  // in der Endlage)
  beide(0.8, 2, 30 / 38);
  beide(2.4, 2, 2.5);
  // gemessen gilt vor der Rechnung (auch Systemschrift unter Windows und Linux), ohne Messung wird gerechnet
  nah(wirksameStufe(1.6, 1, 1.5), 1.5);
  nah(wirksameStufe(1.6, 1, null), 60 / 38);
  nah(wirksameStufe(1.6, 1, 0), 60 / 38);
  // Messung: Bildpunkte je CSS-Pixel des Mailtexts geteilt durch die des Dokuments darüber
  const mp = { contentWindow: { devicePixelRatio: 2 * 30 / 38 }, ownerDocument: { defaultView: { devicePixelRatio: 2 } }, browsingContext: { fullZoom: Math.fround(0.8) } };
  nah(gemesseneStufe(mp), 30 / 38);
  nah(gemesseneStufe(mp, 0.8), 30 / 38);
  // steht der Mailtext noch auf einer anderen Stufe oder ist er entladen: keine Messung
  assert.equal(gemesseneStufe(mp, 1.25), null);
  assert.equal(gemesseneStufe({ contentWindow: null, ownerDocument: mp.ownerDocument }), null);
  assert.equal(gemesseneStufe(null), null);
});

test("Zoom: der Punkt unter dem Zeiger hängt an der Textstelle, nicht an einer Pixelzahl im Text", () => {
  const { zoomAnkerTeil, zoomAnkerZiel, wirksameStufe } = lade();
  // Zeile 102 bei 100 %: 19 px hoch, Oberkante 1938, Zeiger 9,5 px darunter; bei 1,24 wirkt 1,25 und die Zeile ist
  // 24 Bildpunkte hoch (19,2 CSS-Pixel), ihre Oberkante liegt bei 102 × 19,2 = 1958,4
  const sy = zoomAnkerTeil(1938, 19, 1947.5);
  const z1 = wirksameStufe(1.24, 1);
  const soll = 1958.4 + 9.6; // Mitte der Zeile nach dem Zoom
  assert.ok(Math.abs(zoomAnkerZiel(1958.4, 19.2, sy) * z1 - soll * z1) < 1e-9);
  // die alte Rechnung (Pixelzahl × eingestellte Stufe) lag um 45 Bildschirmpixel daneben
  assert.ok(Math.abs(1947.5 * 1.24 - soll * z1) > 40);
  // außerhalb der Stelle (Zeiger rechts neben einem Zeichen) zählt der Abstand zur Kante, nicht ein vervielfachter Anteil
  const sx = zoomAnkerTeil(100, 8, 130);
  assert.equal(zoomAnkerZiel(102, 8.4, sx), 132.4);
  const sv = zoomAnkerTeil(100, 8, 90);
  assert.equal(zoomAnkerZiel(102, 8.4, sv), 92);
  // Stelle ohne Größe: Abstand zur Kante
  assert.equal(zoomAnkerZiel(50, 0, zoomAnkerTeil(40, 0, 45)), 55);
});

test("Zoom: die eingeblendete Stufe steht in ganzen Prozent im Zahlenformat der Sprache", () => {
  const { zoomPercentText } = lade();
  assert.equal(zoomPercentText(1.25, "en-US"), "125%");
  assert.equal(zoomPercentText(1.254, "de-DE"), "125 %");
  assert.equal(zoomPercentText(0.5, "fr-FR").replace(/\D/g, ""), "50");
  assert.equal(zoomPercentText(1, "de-DE"), "100 %");
});

// ⌘+, ⌘−, ⌘0: Thunderbird (auch ESR 153) übergibt ZoomManager den Mailtext #messagepane selbst
// (about3Pane.js cmd_fullZoom* über visibleMessagePaneBrowser, messageWindow.js getBrowser, mailTabs.js tab.browser)
function zoomAttrappen({ mitKonversation }) {
  const aufrufe = [];
  const box = { isConnected: true, classList: { contains: () => false }, getClientRects: () => [{}], getBoundingClientRect: () => ({ left: 0, top: 0, width: 400, height: 300 }) };
  const conv = { box, win: { mozInnerScreenX: 0, mozInnerScreenY: 0 }, zoomCards: (b, z) => aufrufe.push(["karten", z]) };
  // Browser mit about:message (Leseansicht: Kind von #messagePane, Fenster: Kind des Stapels)
  const aussen = { id: "messageBrowser", parentNode: mitKonversation ? { __mcConversation: conv } : {} };
  const mp = { id: "messagepane", ownerDocument: { defaultView: { frameElement: aussen, top: null } }, isConnected: true, browsingContext: { fullZoom: 1 } };
  aussen.contentDocument = { getElementById: id => (id == "messagepane" ? mp : null) };
  const zm = { getZoomForBrowser: () => 1.1, useFullZoomForBrowser: () => true };
  return { aufrufe, mp, aussen, conv, zm };
}

test("Zoom: ⌘+ mit dem Mailtext als Browser zoomt die Karten einer Konversation mit", () => {
  const { mailZoomCommand } = lade();
  const { aufrufe, mp, zm } = zoomAttrappen({ mitKonversation: true });
  mailZoomCommand({}, zm, mp);
  assert.deepEqual(aufrufe, [["karten", 1.1]]);
});

test("Zoom: ⌘+ mit dem Mailtext als Browser erreicht die Einzelmail (keine Rückkehr vorab, Stufe am Mailtext)", () => {
  const { mailZoomCommand } = lade();
  const { aufrufe, mp, zm } = zoomAttrappen({ mitKonversation: false });
  mailZoomCommand({}, zm, mp);
  assert.deepEqual(aufrufe, []);
  assert.equal(mp.browsingContext.fullZoom, 1.1);
});

test("Zoom: Browser mit about:message findet weiter Mailtext und Konversation, Webseite und Sammelansicht nichts", () => {
  const { zoomTargets } = lade();
  const { mp, aussen, conv } = zoomAttrappen({ mitKonversation: true });
  assert.equal(zoomTargets(mp).mp, mp);
  assert.equal(zoomTargets(mp).conv, conv);
  assert.equal(zoomTargets(aussen).mp, mp);
  assert.equal(zoomTargets(aussen).conv, conv);
  assert.equal(zoomTargets({ id: "webBrowser", contentDocument: null }).mp, null);
  assert.equal(zoomTargets({ id: "multiMessageBrowser", contentDocument: { getElementById: () => null } }).mp, null);
  assert.equal(zoomTargets(null).mp, null);
});

test("Zoom: ⌘+ bei zugeklapptem Faden (Thunderbird zoomt seine Zusammenfassung unter den Karten) zoomt die Karten", () => {
  const { mailZoomCommand, zoomTargets } = lade();
  const { aufrufe, aussen, conv, zm } = zoomAttrappen({ mitKonversation: true });
  const sammel = { id: "multiMessageBrowser", parentNode: aussen.parentNode, contentDocument: { getElementById: () => null } };
  assert.equal(zoomTargets(sammel).conv, conv);
  mailZoomCommand({}, zm, sammel);
  assert.deepEqual(aufrufe, [["karten", 1.1]]);
  // ohne Karten bleibt die Zusammenfassung Thunderbirds Sache
  conv.box.getClientRects = () => [];
  mailZoomCommand({}, zm, sammel);
  assert.equal(aufrufe.length, 1);
});

test("Zoom: ⌘+ bei zugeklapptem Faden rechnet von der Stufe der Karten (150 % wird größer, nicht 110 %)", () => {
  const { mailZoomCommand, zoomCommandBase } = lade();
  const { aufrufe, aussen } = zoomAttrappen({ mitKonversation: true });
  // Thunderbirds Zusammenfassung unter den Karten: niemand gleicht ihre Stufe an, sie steht auf 100 %
  const sammel = { id: "multiMessageBrowser", parentNode: aussen.parentNode, fullZoom: 1, contentDocument: { getElementById: () => null } };
  // wie ZoomManager: enlarge nimmt die nächste Stufe nach der des übergebenen Browsers
  const stufen = [1, 1.1, 1.2, 1.33, 1.5, 1.7, 2];
  const zm = {
    getZoomForBrowser: b => b.fullZoom, setZoomForBrowser: (b, z) => (b.fullZoom = z), useFullZoomForBrowser: () => true,
    enlarge(b) {
      const z = this.getZoomForBrowser(b);
      this.setZoomForBrowser(b, stufen.find(s => s > z + 0.005) ?? z);
    },
  };
  // Karten stehen auf 150 % (Mail auf 150 % gestellt oder Pinch)
  zoomCommandBase(zm, sammel, 1.5);
  zm.enlarge(sammel);
  mailZoomCommand({}, zm, sammel);
  assert.deepEqual(aufrufe, [["karten", 1.7]]);
  // Einzelmail und Webseite bleiben unberührt
  const web = { id: "webBrowser", fullZoom: 1, contentDocument: null };
  zoomCommandBase(zm, web, 1.5);
  assert.equal(web.fullZoom, 1);
});

test("Zoom: Zeiger über den Karten kommt aus clientX/Y und der Lage des Mailtexts, auch bei gezoomtem Mailtext", () => {
  const lader = lade();
  // Ergebnis aus dem Kontext des Laders als einfaches Objekt
  const convZoomPoint = (e, d) => { const p = lader.convZoomPoint(e, d); return p && { x: p.x, y: p.y }; };
  const fenster = {}, mail = {};
  const docs = [{ doc: fenster, left: 0, top: 0, z: 1 }, { doc: mail, left: 551, top: 120, z: 1.5 }];
  // im Mailtext bei 150 %: 100 Pixel des Mailtexts sind 150 Pixel des Fensters
  assert.deepEqual(convZoomPoint({ target: { ownerDocument: mail }, clientX: 100, clientY: 40, screenX: 1, screenY: 1 }, docs), { x: 701, y: 180 });
  // im Fenster selbst (Kopf der Karte) und ohne Ziel (⌘+ über die Mitte des Kastens)
  assert.deepEqual(convZoomPoint({ target: { ownerDocument: fenster }, clientX: 30, clientY: 50 }, docs), { x: 30, y: 50 });
  assert.deepEqual(convZoomPoint({ clientX: 200, clientY: 300 }, docs), { x: 200, y: 300 });
  // unbekanntes Dokument oder nur Bildschirmlage: kein Punkt (zoomCards nimmt dann screenX/Y)
  assert.equal(convZoomPoint({ target: { ownerDocument: {} }, clientX: 1, clientY: 1 }, docs), null);
  assert.equal(convZoomPoint({ screenX: 1, screenY: 1 }, docs), null);
});

test("Zoom: die gemerkte Textstelle gilt nach waagrechtem Scrollen des Mailtexts nicht mehr", () => {
  const { zoomStelleGilt } = lade();
  const karte = {};
  const alt = { card: karte, x: 300, y: 200, scroll: 400, scrollX: 120 };
  // Zeiger und Scrollstände gleich (1 px Spiel): weiterverwenden
  assert.equal(zoomStelleGilt(alt, { card: karte, x: 300.6, y: 200, scroll: 400, scrollX: 120.5 }), true);
  // mit zwei Fingern nach rechts gescrollt, Zeiger steht: neu suchen (vorher sprang die Mail zurück)
  assert.equal(zoomStelleGilt(alt, { card: karte, x: 300, y: 200, scroll: 400, scrollX: 260 }), false);
  // senkrecht gescrollt, Zeiger bewegt, andere Karte: neu suchen
  assert.equal(zoomStelleGilt(alt, { card: karte, x: 300, y: 200, scroll: 380, scrollX: 120 }), false);
  assert.equal(zoomStelleGilt(alt, { card: karte, x: 310, y: 200, scroll: 400, scrollX: 120 }), false);
  assert.equal(zoomStelleGilt(alt, { card: {}, x: 300, y: 200, scroll: 400, scrollX: 120 }), false);
  // waagrechter Stand nicht lesbar (Mail gewechselt): neu suchen, auch bei Stand 0
  assert.equal(zoomStelleGilt({ ...alt, scrollX: null }, { card: karte, x: 300, y: 200, scroll: 400, scrollX: 0 }), false);
  assert.equal(zoomStelleGilt(null, { card: karte, x: 300, y: 200, scroll: 400, scrollX: 120 }), false);
});
