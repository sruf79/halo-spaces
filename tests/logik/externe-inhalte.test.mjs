// „Externe Inhalte blockiert“ als Zeile über dem Mailkopf (syncRemoteBanner): folgt Thunderbirds Leiste, lädt für diese
// Mail, öffnet Thunderbirds Menü und schließt Thunderbirds Leiste mit
import { test } from "node:test";
import assert from "node:assert/strict";
import { lade } from "./lader.mjs";
import { fenster, el } from "./minidom.mjs";

function aufbau({ prefs = {}, knopf = true } = {}) {
  const { CardEnhancer, context } = lade({ prefs: { "extensions.mailcards.bundledTheme": true, ...prefs } });
  const getan = [];
  const win = fenster({ LoadMsgWithRemoteContent: () => getan.push("laden") }), d = win.document;
  const leiste = el(d, "notification-message", { value: "remoteContent" }, ...(knopf ? [el(d, "button.notification-button")] : []));
  leiste.control = { removeNotification: (n, sofort) => { getan.push(["zu", sofort]); n.remove(); } };
  const menue = el(d, "menupopup#remoteContentOptions");
  menue.openPopup = (anker, lage) => getan.push(["menue", anker.className, lage]);
  const oben = el(d, "div#mail-notification-top", {}, leiste), kopf = el(d, "div#msgHeaderView");
  d.body.append(oben, kopf, menue);
  const sync = () => CardEnhancer.prototype.syncRemoteBanner.call(CardEnhancer.prototype, d);
  return { d, leiste, oben, kopf, getan, sync, context, banner: () => d.getElementById("mcRemoteBanner") };
}

test("Externe Inhalte: eine Zeile direkt über dem Mailkopf, erneutes Abgleichen baut sie nicht neu", () => {
  const a = aufbau();
  a.sync();
  const b = a.banner();
  assert.equal(b.nextElementSibling, a.kopf);
  assert.equal(b.querySelector(".mc-lb-text").textContent, "This message contains remote content.");
  assert.equal(b.querySelector(".mc-remote-load").textContent, "Load Remote Content");
  assert.equal(b.querySelector(".mc-remote-more").getAttribute("aria-haspopup"), "menu");
  a.sync();
  assert.equal(a.banner(), b);
  assert.equal(a.d.querySelectorAll("#mcRemoteBanner").length, 1);
});

test("Externe Inhalte: Laden, Pfeil und Schließen gehen Thunderbirds Wege", () => {
  const a = aufbau();
  a.sync();
  a.banner().querySelector(".mc-remote-load").feuere("click");
  a.banner().querySelector(".mc-remote-more").feuere("click");
  a.banner().querySelector(".mc-lb-close").feuere("click");
  assert.deepEqual(a.getan, ["laden", ["menue", "mc-lb-unsub mc-remote-more", "after_start"], ["zu", true]]);
  a.sync();
  assert.equal(a.banner(), null, "Thunderbirds Leiste weg: Zeile auch");
});

test("Externe Inhalte: ohne Möglichkeiten in Thunderbirds Leiste nur der Hinweis, kommen sie dazu, folgt die Zeile", () => {
  const a = aufbau({ knopf: false });
  a.sync();
  assert.equal(a.banner().querySelector(".mc-remote-split"), null);
  assert.notEqual(a.banner().querySelector(".mc-lb-close"), null);
  a.leiste.append(el(a.d, "button.notification-button"));
  a.sync();
  assert.notEqual(a.banner().querySelector(".mc-remote-split"), null);
  assert.equal(a.d.querySelectorAll("#mcRemoteBanner").length, 1);
});

test("Externe Inhalte: andere Warnungen (Junk, Betrug) zeigen keine Zeile, ohne Mailkopf oder mit abgeschaltetem Design auch nicht", () => {
  const a = aufbau();
  a.leiste.setAttribute("value", "maybeScam");
  a.sync();
  assert.equal(a.banner(), null);
  const b = aufbau({ prefs: { "extensions.mailcards.bundledTheme": false } });
  b.sync();
  assert.equal(b.banner(), null);
  const c = aufbau();
  c.sync();
  c.leiste.remove();
  c.sync();
  assert.equal(c.banner(), null);
  const e = aufbau();
  e.kopf.remove();
  e.sync();
  assert.equal(e.banner(), null);
});
