// Chat: Hinweis unter „Chat & More“, wenn der fünfte Platz etwas anderes zeigt (hookChatCategory), Zähler am Chat-Symbol bei neuen
// Nachrichten (hookChatBadge), Heute-Leiste im Chat einmal ausblenden (hideTodayPaneInChatOnce)
import { test } from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { lade } from "./lader.mjs";
import { fenster, el } from "./minidom.mjs";

const P = "extensions.mailcards.", ART = `${P}fifthSpace`;

function seite({ prefs = {}, bereiche = [], versteckt = false } = {}) {
  const h = lade({ prefs });
  const S = h.context.Services;
  const beobachter = [];
  S.prefs.addObserver = (k, o) => beobachter.push([k, o]);
  S.prefs.removeObserver = (k, o) => beobachter.splice(beobachter.findIndex(b => b[0] == k && b[1] == o), 1);
  h.context.Cu.isDeadWrapper = () => false;
  const spaces = bereiche.map(([name, title]) => ({ name, isExtensionSpace: true, button: { title } }));
  S.wm.getMostRecentWindow = () => ({ gSpacesToolbar: { spaces } });
  const cw = fenster(), doc = cw.document;
  const name = el(doc, "label.category-name", { "data-l10n-id": "pane-chat-title" }, "Chat");
  const titel = el(doc, "h1", { "data-l10n-id": "pane-chat-title" }, "Chat");
  const kopf = el(doc, "hbox#chatPaneCategory", {}, titel);
  kopf.hidden = versteckt;
  doc.body.append(el(doc, "richlistitem#category-chat", {}, name), kopf);
  const restorers = [];
  const hook = () => vm.runInContext("hookChatCategory", h.context)(cw, restorers);
  hook();
  return { h, cw, doc, name, titel, kopf, spaces, beobachter, restorers, hook,
    hinweis: () => doc.getElementById("mcFifthHint"), art: () => doc.documentElement.getAttribute("mc-fifth"),
    setze(k, v) { h.prefs.set(k, v); beobachter.filter(b => b[0] == k).forEach(b => b[1].observe()); } };
}

test("Chat & More: bei Chat stehen Thunderbirds Einstellungen da, ein unbekannter Wert gilt als Chat", () => {
  for (const prefs of [{}, { [ART]: "chat" }, { [ART]: "quatsch" }]) {
    const s = seite({ prefs });
    assert.equal(s.hinweis().hidden, true);
    assert.equal(s.art(), "chat");
  }
});

test("Chat & More: der Hinweis nennt, was der Platz zeigt, und folgt jeder Änderung", () => {
  const s = seite({ prefs: { [ART]: "none" }, bereiche: [["a", "Notizen"], ["b", "Wiki"]] });
  const text = () => s.hinweis().textContent.split(": ").pop();
  assert.equal(s.hinweis().hidden, false);
  assert.equal(text(), "Nothing");
  s.setze(ART, "web");
  assert.equal(text(), "Website");
  s.setze(`${P}fifthSpaceUrl`, "app.example.org");
  assert.equal(text(), "app.example.org");
  s.setze(ART, "addon");
  assert.equal(text(), "Notizen", "ohne Wahl der erste Bereich");
  s.setze(`${P}fifthSpaceAddon`, "b");
  assert.equal(text(), "Wiki");
  s.spaces.pop();
  s.doc.documentElement.feuere("paneSelected"); // Erweiterung entfernt: beim Öffnen einer Kategorie neu gelesen
  assert.equal(text(), "Notizen");
  s.spaces.pop();
  s.doc.documentElement.feuere("paneSelected");
  assert.equal(text(), "Space of an add-on");
  s.setze(ART, "chat");
  assert.equal(s.hinweis().hidden, true);
  assert.equal(s.art(), "chat");
});

test("Chat & More: der Hinweis ist versteckt, solange die Kategorie nicht gewählt ist; ein zweiter Aufruf hängt nichts doppelt", () => {
  assert.equal(seite({ versteckt: true }).doc.getElementById("mcFifthGroup").hidden, true);
  const s = seite();
  s.hook();
  assert.equal(s.doc.getElementById("mcFifthGroup").hidden, false);
  assert.equal(s.doc.querySelectorAll("#mcFifthGroup").length, 1);
  assert.equal(s.beobachter.length, 3);
});

test("Chat & More: geschlossener Tab meldet sich ab, auch wenn nur die nächste Änderung es merkt", () => {
  const s = seite();
  s.cw.rufe({ type: "unload" }, false);
  assert.equal(s.beobachter.length, 0);
  const t = seite();
  t.cw.closed = true;
  t.setze(ART, "none");
  assert.equal(t.beobachter.length, 0);
  assert.equal(t.art(), "chat", "das geschlossene Dokument bleibt unberührt");
});

test("Chat & More: der Abbau gibt Thunderbirds Beschriftungen und die Chat-Einstellungen zurück", () => {
  const s = seite({ prefs: { [ART]: "none" } });
  assert.deepEqual([s.name.textContent, s.titel.textContent], ["Chat & More", "Chat & More"]);
  assert.equal(s.titel.hasAttribute("data-l10n-id"), false);
  s.restorers.forEach(f => f());
  assert.deepEqual([s.name, s.titel].map(e => e.getAttribute("data-l10n-id")), ["pane-chat-title", "pane-chat-title"]);
  assert.equal(s.doc.getElementById("mcFifthGroup"), null);
  assert.equal(s.art(), null);
  assert.equal(s.beobachter.length, 0);
});

test("Chat-Symbol: jede neue Nachricht aktualisiert „99+“, Lesen nimmt es zurück, der Abbau räumt auf", () => {
  const { CardEnhancer } = lade();
  const w = fenster(), d = w.document;
  const zaehler = el(d, "span.spaces-badge-container", { "data-l10n-args": '{"count":99}' });
  const knopf = el(d, "button#chatButton", {}, zaehler);
  d.body.append(knopf);
  const ab = [];
  CardEnhancer.prototype.hookChatBadge.call({ addWinRestorer: (_w, f) => ab.push(f) }, w);
  const [mo] = w.beobachter;
  assert.equal(mo.ziele[0].z, zaehler);
  const stand = n => {
    zaehler.setAttribute("data-l10n-args", JSON.stringify({ count: n }));
    mo.fn();
    return knopf.hasAttribute("mc-many");
  };
  assert.deepEqual([99, 100, 250, 3].map(stand), [false, true, true, false]);
  stand(100);
  ab.forEach(f => f());
  assert.equal(knopf.hasAttribute("mc-many"), false);
  assert.equal(mo.ziele.length, 0);
});

test("Heute-Leiste im Chat: einmal ausblenden, danach gilt die eigene Wahl; andere Bereiche bleiben eingetragen", () => {
  const merker = `${P}todayPaneChatHidden`;
  const lauf = ({ prefs = {}, firstInstall = false, mode = "chat", leiste = true } = {}) => {
    const h = lade({ prefs });
    const w = fenster({ gCurrentMode: mode, sichtbar: null });
    w.TodayPane = { setVisible: an => (w.sichtbar = an) };
    const pane = el(w.document, "vbox#today-pane-panel", { collapsedinmodes: "calendar,tasks" });
    leiste && w.document.body.append(pane);
    h.CardEnhancer.prototype.hideTodayPaneInChatOnce.call({ firstInstall }, w);
    return { modi: pane.getAttribute("collapsedinmodes"), sichtbar: w.sichtbar, gemerkt: h.prefs.get(merker) };
  };
  assert.deepEqual(lauf(), { modi: "calendar,tasks,chat", sichtbar: false, gemerkt: true });
  assert.deepEqual(lauf({ mode: "mail" }), { modi: "calendar,tasks,chat", sichtbar: null, gemerkt: true });
  assert.deepEqual(lauf({ prefs: { [merker]: true } }), { modi: "calendar,tasks", sichtbar: null, gemerkt: true });
  assert.deepEqual(lauf({ firstInstall: true }), { modi: "calendar,tasks", sichtbar: null, gemerkt: true });
  assert.equal(lauf({ leiste: false }).gemerkt, undefined, "Leiste noch nicht da: nächster Start versucht es wieder");
});
