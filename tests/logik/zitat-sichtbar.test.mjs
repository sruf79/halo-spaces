// Konversation: Beim Einklappen des Verlaufs (foldQuotedHistory) darf kein eigener Text verschwinden, nie die ganze Mail,
// und ein Klick auf „See More“ muss alles zurückbringen. Mails im Aufbau der Mailprogramme, so wie Thunderbird sie
// anzeigt (Thunderbird setzt die ganze HTML-Mail in den Rumpf seiner eigenen Seite, ihre <style> stehen damit im Rumpf)
import { test } from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { lade } from "./lader.mjs";
import { bekannterFehler } from "./bekannt.mjs";
import { fenster, el } from "./minidom.mjs";

const falte = vm.runInContext("foldQuotedHistory", lade().context);
const OHNE_ENDE = /^(br|hr|img)$/;

// Mail aus HTML (nur was die Beispiele brauchen) samt dem, was minidom fehlt: previousElementSibling, splitText
function mail(html, uri = "imap://x/INBOX#1") {
  const win = fenster(), d = win.document;
  d.documentURI = uri;
  const Element = Object.getPrototypeOf(d.body), Knoten = Object.getPrototypeOf(Element);
  if (!("previousElementSibling" in Knoten)) {
    Object.defineProperty(Knoten, "previousElementSibling", { get() {
      const l = this.parentNode?.children || [];
      return l[l.indexOf(this) - 1] || null;
    } });
    Knoten.splitText = function (n) {
      const rest = this.ownerDocument.createTextNode(this.data.slice(n));
      this.data = this.data.slice(0, n);
      this.parentNode.insertBefore(rest, this.nextSibling);
      return rest;
    };
    const suche = Element.querySelector;
    Element.querySelector = function (s) {
      return s == ":scope > hr:only-child" ? (this.children.length == 1 && this.children[0].localName == "hr" ? this.children[0] : null) : suche.call(this, s);
    };
  }
  const stapel = [d.body];
  for (const [, zu, name, attrs, text] of html.matchAll(/<(\/?)([a-z0-9]+)([^>]*)>|([^<]+)/g)) {
    if (text) {
      stapel.at(-1).append(text.replaceAll("&lt;", "<").replaceAll("&gt;", ">"));
    } else if (zu) {
      assert.equal(stapel.pop().localName, name, "Beispiel falsch geschachtelt");
    } else {
      const e = d.createElement(name);
      for (const [, k, v] of attrs.matchAll(/([\w-]+)="([^"]*)"/g)) {
        e.setAttribute(k, v);
      }
      stapel.at(-1).append(e);
      if (!OHNE_ENDE.test(name)) {
        stapel.push(e);
      }
    }
  }
  assert.equal(stapel.length, 1, "Beispiel nicht geschlossen");
  // was man sieht: Text ohne Ausgeblendetes, Stile und unseren Knopf; Bilder als [Bild]
  const sicht = k => k.nodeType == 3 ? k.data : k.style?.display == "none" || /^(style|script|title)$/.test(k.localName) || k.className == "mc-show-more" ? ""
    : k.localName == "img" ? "[Bild]" : k.childNodes.map(sicht).join(" ");
  return { d, win, falte: () => falte(d), sichtbar: () => sicht(d.body).replace(/\s+/g, " ").trim(), knopf: () => d.querySelector(".mc-show-more") };
}
const html = (...inhalt) => `<div class="moz-text-html" lang="x-unicode">${inhalt.join("")}</div>`;
const gefaltet = (...a) => {
  const m = mail(...a);
  m.vorher = m.sichtbar();
  m.falte();
  return m;
};

const STIL = '<style type="text/css">P {margin-top:0;margin-bottom:0;}</style>';
const OUTLOOK = (verlauf, davor = "") => STIL + html(davor, '<div id="appendonsend"></div><hr>',
  '<div id="divRplyFwdMsg"><b>From:</b> Ben Muster &lt;ben@example.invalid&gt;<br><b>Sent:</b> Tuesday, December 29, 2026 9:16 AM<br></div>', `<div>${verlauf}</div>`);
const GMAIL_KOPF = '<div class="gmail_attr">On Tue, Dec 29, 2026 at 9:16 AM Ben Muster &lt;ben@example.invalid&gt; wrote:<br></div>';
const gmail = (davor, zitat, kopf = GMAIL_KOPF) => html(`<div>${davor}</div><br>`, `<div class="gmail_quote gmail_quote_container">${kopf}${zitat}</div>`);

test("Einklappen: der eigene Text bleibt, ein Klick zeigt wieder die ganze Mail (Thunderbird, Textmail, Gmail, Outlook)", () => {
  for (const [name, m] of Object.entries({
    thunderbird: gefaltet(html('<p>Eigen</p><div class="moz-cite-prefix">On 29.12.26 09:16, Ben Muster wrote:<br></div><blockquote type="cite"><p>Alt</p></blockquote>')),
    textmail: gefaltet('<div class="moz-text-plain"><pre>Eigen\n\nOn 29.12.26 09:16, Ben Muster wrote:\n<blockquote type="cite">Alt</blockquote></pre></div>'),
    gmail: gefaltet(gmail("Eigen", '<blockquote class="gmail_quote">Alt</blockquote>')),
    outlook: gefaltet(OUTLOOK("Alt", "<div>Eigen</div>")),
  })) {
    assert.equal(m.sichtbar(), "Eigen", name);
    assert.ok(m.knopf().textContent.includes("Ben Muster"), name);
    m.knopf().feuere("click");
    assert.equal(m.sichtbar(), m.vorher, name);
    assert.equal(m.knopf(), null, name);
  }
});

test("Einklappen: Antworten zwischen Zitatblöcken und unter dem Zitat bleiben stehen, auch tief verschachtelt", () => {
  const z = t => `<blockquote type="cite">${t}</blockquote>`;
  // letzter Block ohne Antwort darunter: nur er klappt ein
  const m = gefaltet(html(`<p>Siehe unten</p>${z("Frage 1")}<p>Antwort 1</p>${z("Frage 2")}<p>Antwort 2</p>${z("Rest")}`));
  assert.equal(m.sichtbar(), "Siehe unten Frage 1 Antwort 1 Frage 2 Antwort 2");
  for (const inhalt of [`<p>Oben</p>${z("Alt")}<p>Darunter</p>`, `<p>Oben</p><div><div>${z("Alt")}</div></div><div><p>Darunter</p></div>`,
    `<p>Oben</p>${z("Alt")}<div class="moz-signature">Anna</div>`, `<p>Oben</p>${z("Alt")}<div><img src="cid:1"></div>`]) {
    const n = gefaltet(html(inhalt));
    assert.equal(n.knopf(), null, inhalt);
    assert.equal(n.sichtbar(), n.vorher, inhalt);
  }
});

test("Einklappen: eigener Text unter einem zitierten Outlook-Verlauf bleibt stehen, ebenso ein weiterer Teil der Mail", () => {
  const verlauf = '<p>Ben</p><hr><div id="divRplyFwdMsg"><b>From:</b> Carla Muster<br></div><div>Ganz alt</div>';
  const m = gefaltet(html(`<blockquote type="cite">${verlauf}</blockquote><p>Meine Antwort</p>`));
  assert.equal(m.sichtbar(), "Ben Meine Antwort");
  // z. B. Fußzeile einer Mailingliste oder ein im Text gezeigter Anhang hinter der HTML-Mail
  const n = gefaltet(OUTLOOK("Alt", "<div>Eigen</div>") + '<div class="moz-text-plain"><pre>Fusszeile</pre></div><div class="moz-attached-image-container"><img></div>');
  assert.equal(n.sichtbar(), "Eigen Fusszeile [Bild]");
});

test("Einklappen: ohne eigenen Text bleibt alles offen (nur Zitat, nur Bild davor, reine Bild-Mail, verschlüsselter Text)", () => {
  for (const inhalt of ['<blockquote type="cite">Alt</blockquote>', '<p><img src="cid:1"></p><blockquote type="cite">Alt</blockquote>',
    "<p><br></p>" + OUTLOOK("Alt").replace(STIL, ""), '<a href="https://x.invalid"><img></a>',
    "<pre>-----BEGIN PGP MESSAGE-----\n\nabc:\n-----END PGP MESSAGE-----</pre>", ""]) {
    const m = gefaltet(html(inhalt));
    assert.equal(m.knopf(), null, inhalt);
    assert.equal(m.sichtbar(), m.vorher, inhalt);
  }
});

test("Einklappen: im Text weitergeleitete Mail aus Thunderbird bleibt offen", () => {
  const m = gefaltet(html('<p>Zur Info</p><div class="moz-forward-container"><br>-------- Forwarded Message --------<table><tbody><tr><th>From:</th><td>Ben</td></tr></tbody></table><p>Inhalt</p></div>'));
  assert.equal(m.knopf(), null);
  assert.ok(m.sichtbar().endsWith("Inhalt"));
});

test("Einklappen: das leere Dokument vor der Mail (Entschlüsseln dauert) zählt nicht, die Mail danach schon", () => {
  const m = gefaltet(html('<p>Eigen</p><blockquote type="cite">Alt</blockquote>'), "about:blank");
  assert.equal(m.knopf(), null);
  m.d.documentURI = "imap://x/INBOX#1";
  m.falte();
  assert.equal(m.sichtbar(), "Eigen");
});

test("Einklappen: sehr lange Mail wird nicht gekürzt, nur der Verlauf klappt ein", () => {
  const absaetze = Array.from({ length: 3000 }, (_, i) => `<p>Absatz ${i}</p>`).join("");
  const m = gefaltet(html(`${absaetze}<blockquote type="cite">Alt</blockquote>`));
  assert.ok(m.sichtbar().startsWith("Absatz 0 ") && m.sichtbar().endsWith("Absatz 2999"));
  assert.equal(m.sichtbar().split("Absatz").length, 3001);
});

test("Drucken: eingeklappter Verlauf steht im Druck, danach ist er wieder zu", () => {
  const m = gefaltet('<div class="moz-text-plain"><pre>Eigen\n\nOn 29.12.26 09:16, Ben Muster wrote:\n<blockquote type="cite">Alt</blockquote></pre></div>');
  m.win.rufe({ type: "beforeprint" }, false);
  assert.equal(m.sichtbar(), m.vorher);
  assert.equal(m.knopf().style.display, "none");
  m.win.rufe({ type: "afterprint" }, false);
  assert.equal(m.sichtbar(), "Eigen");
  assert.notEqual(m.knopf().style.display, "none");
});

// Outlook schickt immer einen Stil mit; er ist kein eigener Text, sonst stünde bei einer ohne Kommentar weitergeleiteten
// Mail in der Karte nur „See More“
test("Einklappen: Outlook-Mail ohne eigenen Text, aber mit <style> – der Inhalt bleibt sichtbar", () => {
  assert.ok(gefaltet(OUTLOOK("Inhalt", "<div><br></div>")).sichtbar().includes("Inhalt"));
});

test("Einklappen: nur <style> vor einem Zitat ist kein eigener Text – das Zitat bleibt sichtbar", () => {
  assert.ok(gefaltet(STIL + html('<blockquote type="cite">Inhalt</blockquote>')).sichtbar().includes("Inhalt"));
});

// Gmail setzt Antworten zwischen den Zeilen in den Kasten .gmail_quote, zwischen die blockquote darin
test("Einklappen: Gmail-Antworten zwischen den Zitatblöcken bleiben sichtbar", () => {
  const z = t => `<blockquote class="gmail_quote">${t}</blockquote>`;
  const m = gefaltet(gmail("Siehe unten", `${z("Frage 1")}<div>Antwort 1</div>${z("Frage 2")}<div>Antwort 2</div>`));
  assert.ok(m.sichtbar().includes("Antwort 1") && m.sichtbar().includes("Antwort 2"));
  // Zitat am Ende ohne Antwort darunter: nur dieses klappt ein, mit dem Verfasser aus der Zeile im Kasten
  const n = gefaltet(gmail("Siehe unten", `${z("Frage 1")}<div>Antwort 1</div>${z("Rest")}`));
  assert.ok(n.sichtbar().endsWith("Frage 1 Antwort 1"));
  assert.ok(n.knopf().textContent.includes("Ben Muster"));
  n.knopf().feuere("click");
  assert.equal(n.sichtbar(), n.vorher);
  // ohne Antwort dazwischen klappt weiter der ganze Kasten ein
  assert.equal(gefaltet(gmail("Eigen", `${z("Alt 1")}<br>${z("Alt 2")}`)).sichtbar(), "Eigen");
});

// Eine weitergeleitete Mail ist kein Verlauf, auch wenn Gmail sie in denselben Kasten setzt wie das Zitat einer Antwort
test("Einklappen: von Gmail weitergeleitete Mail bleibt sichtbar wie die aus Thunderbird", () => {
  const kopf = (zeile = "Forwarded message") => `<div class="gmail_attr">---------- ${zeile} ---------<br>From: Ben Muster<br>Date: Tue, Dec 29, 2026<br></div>`;
  assert.ok(gefaltet(gmail("Zur Info", "<div>Inhalt</div>", kopf())).sichtbar().includes("Inhalt"));
  const z = t => `<blockquote class="gmail_quote">${t}</blockquote>`;
  const weiter = `<div class="gmail_quote">${kopf()}<div>Inhalt</div></div>`;
  // andere Sprache, alte Form ohne .gmail_attr, mit eigenem Verlauf und Antworten darin: alles bleibt offen
  for (const m of [gmail("Zur Info", "<div>Inhalt</div>", kopf("Weitergeleitete Nachricht")), gmail("Zur Info", "Inhalt", "---------- Forwarded message ----------<br>From: Ben<br>"),
    gmail("Zur Info", `<div>Inhalt</div><div class="gmail_quote">${GMAIL_KOPF}${z("Alt")}</div>`, kopf()),
    gmail("Zur Info", `${z("Frage")}<div>Inhalt</div>${z("Rest")}`, kopf()),
    // auch unter einer Zeile „… wrote …:“
    html(`<p>Eigen</p><div class="moz-cite-prefix">On 29.12.26 09:16, Ben Muster wrote:<br></div>${weiter}`),
    html(`<p>Eigen</p><p>On 29.12.26 09:16, Ben Muster wrote:</p>${weiter}`), html(`<p>Ben wrote on 29.12.26:</p>${weiter}`)].map(h => gefaltet(h))) {
    assert.equal(m.knopf(), null);
    assert.equal(m.sichtbar(), m.vorher);
    assert.ok(m.sichtbar().includes("Inhalt"));
  }
  // Antwort auf eine weitergeleitete Mail: die Weiterleitung gehört zum Verlauf und klappt mit ein
  for (const m of [gmail("Eigen", z(weiter)), gmail("Eigen", z(weiter), ""), html(`<p>Eigen</p><blockquote type="cite">${weiter}</blockquote>`),
    gmail("Eigen", z("Alt"), "-----Original Message-----<br>")].map(h => gefaltet(h))) {
    assert.equal(m.sichtbar(), "Eigen");
    m.knopf().feuere("click");
    assert.equal(m.sichtbar(), m.vorher);
  }
});

const Z = (t, attrs = 'class="gmail_quote"') => `<blockquote ${attrs}>${t}</blockquote>`;
const KASTEN = t => `<div class="gmail_quote">${t}</div>`;
// nur `zu` klappt ein, alles andere bleibt stehen; zu null: die ganze Mail bleibt offen
const pruefe = (inhalt, zu, bleibt) => {
  const m = gefaltet(inhalt);
  if (zu === null) {
    assert.ok(!m.knopf(), inhalt);
    assert.equal(m.sichtbar(), m.vorher, inhalt);
    return m;
  }
  assert.ok(m.knopf(), inhalt);
  assert.ok(!m.sichtbar().includes(zu), inhalt);
  for (const t of bleibt) {
    assert.ok(m.sichtbar().includes(t), `${t}: ${inhalt}`);
  }
  const name = m.knopf().textContent;
  m.knopf().feuere("click");
  assert.equal(m.sichtbar(), m.vorher, inhalt);
  return { ...m, name };
};

test("Einklappen: eigener Text im Gmail-Kasten vor dem ersten Zitat bleibt sichtbar", () => {
  for (const eigen of ["<div>Antwort oben</div>", "Antwort oben<br>", "<div><div><b>Antwort</b> oben</div></div>", "<div>Antwort oben:</div>",
    "<div>--- Antwort oben ---</div>", "<blockquote>Antwort oben</blockquote>"]) {
    pruefe(gmail("Siehe unten", eigen + Z("Alt")), "Alt", ["Siehe unten", "Antwort", "oben"]);
    pruefe(gmail("Siehe unten", Z("Alt"), eigen + GMAIL_KOPF), "Alt", ["Siehe unten", "Antwort", "oben"]);
  }
  // in die Zeile „On … wrote:“ hineingeschrieben
  pruefe(gmail("Siehe unten", Z("Alt"), GMAIL_KOPF.replace("<br></div>", "<br>Antwort oben</div>")), "Alt", ["Antwort oben"]);
  // ein Bild ist auch eine Antwort
  pruefe(gmail("Siehe unten", '<div><img src="cid:1"></div>' + Z("Alt")), "Alt", ["[Bild]"]);
  // ohne Zitat darin ist nicht zu erkennen, was eigener Text ist
  pruefe(gmail("Siehe unten", "<div>Antwort oder Alt</div>"), null);
  // Gmails Zeile in einer Sprache, die wir nicht kennen: weiter der ganze Kasten
  assert.equal(gefaltet(gmail("Eigen", Z("Alt"), '<div class="gmail_attr">Op di 29 dec 2026 om 09:16 schreef Ben Muster:<br></div>')).sichtbar(), "Eigen");
  // ein eingerückter Absatz ist kein Zitat
  pruefe(gmail("Siehe unten", "<blockquote>Eingerueckt</blockquote>"), null);
});

test("Einklappen: Antworten in einem Gmail-Kasten im Gmail-Kasten bleiben sichtbar", () => {
  const m = pruefe(gmail("Siehe unten", KASTEN(`${Z("Frage 1")}<div>Antwort 1</div>${Z("Rest")}`)), "Rest", ["Frage 1", "Antwort 1"]);
  assert.ok(m.name.includes("Ben Muster"));
  pruefe(gmail("Siehe unten", KASTEN(KASTEN(`<div>Antwort 1</div>${Z("Rest", 'type="cite"')}`))), "Rest", ["Antwort 1"]);
  pruefe(gmail("Siehe unten", KASTEN(`${Z("Frage 1")}<div>Antwort 1</div>`)), null);
  pruefe(gmail("Siehe unten", KASTEN(Z("Frage 1")) + "<div>Antwort 1</div>"), null);
  // der Verfasser steht in der Zeile über dem letzten Zitat
  const n = pruefe(gmail("Siehe unten", `${Z("Frage 1")}<div>Antwort 1</div>${KASTEN(GMAIL_KOPF.replace("Ben", "Carla") + Z("Rest"))}`), "Rest", ["Antwort 1"]);
  assert.ok(n.name.includes("Carla Muster"));
  // ohne eigenen Text klappt der ganze Kasten ein
  assert.equal(gefaltet(gmail("Eigen", KASTEN(GMAIL_KOPF + Z("Alt")))).sichtbar(), "Eigen");
  // Weiterleitung im inneren Kasten: alles bleibt offen, auch ihr eigener Verlauf
  pruefe(gmail("Zur Info", KASTEN(`<div class="gmail_attr">---------- Forwarded message ---------<br>From: Ben<br></div><div>Inhalt</div>${Z("Alt")}`), ""), null);
});

// Apple Mail setzt die weitergeleitete Mail in dasselbe blockquote wie ein Zitat
test("Einklappen: von Apple Mail weitergeleitete Mail bleibt sichtbar", () => {
  const kopf = "<div><b>From: </b>Ben Muster<br></div><div><b>Subject: </b><b>Plan</b><br></div><br><div>Inhalt</div>";
  const cite = t => Z(t, 'type="cite"');
  for (const titel of ["Begin forwarded message:", "Anfang der weitergeleiteten Nachricht:", "Début du message réexpédié :", "転送されたメッセージ："]) {
    pruefe(html(`<div>Zur Info</div><br>${cite(`<div>${titel}</div><br>${kopf}`)}`), null);
    // iPhone: die Zeile steht über dem Zitat
    pruefe(html(`<div>Zur Info</div><br>${titel}<br><br>${cite(kopf)}`), null);
  }
  // mit eigenem Verlauf darin, als Textmail
  pruefe(html(`<div>Zur Info</div>${cite(`<div>Begin forwarded message:</div>${kopf}${cite("Alt")}`)}`), null);
  pruefe('<div class="moz-text-plain"><pre>Zur Info\n\n<blockquote type="cite">&gt; Begin forwarded message:\n&gt; \n&gt; From: Ben Muster\n&gt; \n&gt; Inhalt</blockquote></pre></div>', null);
  // Antwort auf eine solche Mail: die Weiterleitung gehört zum Verlauf
  const zeile = '<div class="moz-cite-prefix">On 29.12.26 09:16, Ben Muster wrote:<br></div>';
  assert.equal(gefaltet(html(`<p>Eigen</p>${zeile}${cite(cite(`<div>Begin forwarded message:</div>${kopf}`))}`)).sichtbar(), "Eigen");
  // gewöhnliche Zitate klappen weiter ein: Anrede mit Doppelpunkt, Mailkopf unter „On … wrote:“
  assert.equal(gefaltet(html(`<p>Eigen</p>${zeile}${cite("<p>Hallo zusammen:</p><p>Der Plan steht.</p>")}`)).sichtbar(), "Eigen");
  assert.equal(gefaltet(html(`<p>Eigen</p>${zeile}${cite(kopf)}`)).sichtbar(), "Eigen");
});

// Outlook: alles nach dem Kopf des Verlaufs klappt ein, ohne nachzusehen, ob dahinter noch eine Signatur oder Antwort steht
bekannterFehler("Einklappen: Outlook-Antwort unter dem Verlauf bleibt sichtbar", () => {
  const m = gefaltet(OUTLOOK("Alt", "<div>Antwort ganz unten</div>").replace(/<\/div>$/, '<div class="elementToProof">Meine Antwort</div></div>'));
  assert.ok(m.sichtbar().includes("Meine Antwort"));
});

// quoteLeadIn nimmt die Zeile davor nur mit, wenn sie zur umbrochenen Zeile „On … wrote:“ gehört
test("Einklappen: eigener Satz mit Datum über „Ben wrote:“ bleibt sichtbar", () => {
  const m = gefaltet(html('<p>Hi Ben,</p><p>On 5 January 2027 I am away.</p><p>Ben wrote:</p><blockquote type="cite">Alt</blockquote>'));
  assert.ok(m.sichtbar().includes("I am away."));
  for (const zeilen of ["On 29.12.26 09:16, Ben Muster<br>wrote:", "On Tue, Dec 29, 2026 at 9:16 AM Ben<br>Muster wrote:", "On Dec 29, 2026 at 9:16 a.m.<br>Ben Muster wrote:",
    "On 2026-12-29 Ben Muster<br>wrote:"]) {
    assert.equal(gefaltet(html(`<p>Eigen</p><p>${zeilen}</p><blockquote type="cite">Alt</blockquote>`)).sichtbar(), "Eigen", zeilen);
  }
  // Leerzeile oder neuer Absatz dazwischen: zwei eigene Zeilen, auch mit Uhrzeit und ohne Punkt am Ende
  const satz = "On 5 January 2027 at 10:00 I am away";
  for (const inhalt of [html(`<p>Hi Ben,</p><p>${satz}</p><p>Ben wrote:</p><blockquote type="cite">Alt</blockquote>`),
    html(`<p>Hi Ben,</p><p>${satz}<br><br>Ben wrote:</p><blockquote type="cite">Alt</blockquote>`),
    `<div class="moz-text-plain"><pre>Hi Ben,\n\n${satz}\n \nBen wrote:\n<blockquote type="cite">Alt</blockquote></pre></div>`]) {
    const n = gefaltet(inhalt);
    assert.ok(n.knopf() && n.sichtbar().includes(satz), inhalt);
  }
});

// Karte mit echter loadCard: laden() meldet die Mail mit ihrem Dokument, wachse() ändert die Höhe des Mailtexts und
// ruft die Beobachter des Dokuments, das gerade gezeigt wird
function karte() {
  const c = lade().context;
  const x = Object.create(vm.runInContext("ConversationCards", c).prototype);
  for (const n of ["decorateAttachments", "decorateInvitation", "foldQuotedHistory", "applyMailZoom"]) {
    c[n] = () => {};
  }
  const aussen = fenster({ requestAnimationFrame() {} }), cw = fenster({ displayMessage() {}, innerHeight: 0 }), cdoc = cw.document;
  const mp = el(cdoc, "browser#messagepane");
  cdoc.body.append(mp);
  const browser = aussen.document.createElement("browser");
  Object.assign(browser, { contentDocument: cdoc, contentWindow: cw });
  aussen.document.createXULElement = () => browser;
  Object.assign(x, { win: aussen, browser: null, keepBelow: () => () => {}, select() {}, keyHandler: () => () => {}, onCardWindow() {},
    isSelectedHdr: () => false, scheduleSeen() {}, checkReady() {}, loaded() {} });
  const card = el(aussen.document, "div");
  card.__mcHdr = { isRead: true, folder: { getUriForMsg: () => "uri" } };
  aussen.document.body.append(card);
  x.loadCard(card);
  browser.feuere("load");
  let mw;
  const setze = h => {
    const inner = mw.document.documentElement;
    Object.assign(inner, { offsetHeight: h, scrollHeight: h, clientHeight: h, clientWidth: 500 });
    mw.document.body.rect = { top: 0, height: h };
    // unsere Attrappe hat kein Layout: außer dem Mailtext ist nichts in der Karte
    cdoc.documentElement.scrollHeight = 0;
  };
  return {
    hoehe: () => parseFloat(browser.style.height),
    laden(h) {
      mw = fenster({ innerHeight: h, scrollY: 0, scrollMaxY: 0, scrollTo() {}, getComputedStyle: () => ({ marginBottom: "0px" }) });
      Object.assign(mw.document, { readyState: "complete", documentURI: "imap://x/INBOX#1" });
      setze(h);
      Object.assign(mp, { contentDocument: mw.document, contentWindow: mw });
      browser.feuere("MsgLoaded");
      mp.feuere("load");
      aussen.weiter(1000);
    },
    // das gezeigte Dokument ist abgebaut: jeder Zugriff auf seinen Beobachter wirft
    abbauen() {
      mw.beobachter.forEach(b => { b.disconnect = () => { throw new TypeError("can't access dead object"); }; });
    },
    wachse(h) {
      setze(h);
      mw.beobachter.filter(b => b.ziele.some(z => z.z == mw.document.documentElement)).forEach(b => b.fn());
    },
  };
}

test("Karte: wächst mit dem aufgeklappten Verlauf, auch eine sehr lange Mail wird nicht abgeschnitten", () => {
  const k = karte();
  k.laden(300);
  assert.equal(k.hoehe(), 302);
  k.wachse(250000);
  assert.equal(k.hoehe(), 250002);
});

// Lädt die Mail neu (z. B. „Externe Inhalte laden“), hat sie ein neues Dokument; der Mailtext scrollt in der Karte
// nicht, ohne Beobachter daran bliebe der Rest abgeschnitten
test("Karte: nach dem Neuladen der Mail wächst sie weiter mit dem aufgeklappten Verlauf", () => {
  const k = karte();
  k.laden(300);
  k.laden(400);
  k.wachse(900);
  assert.equal(k.hoehe(), 902);
});

test("Karte: ist das alte Dokument beim Neuladen schon abgebaut, wächst sie trotzdem mit dem neuen", () => {
  const k = karte();
  k.laden(300);
  k.abbauen();
  k.laden(400);
  k.wachse(900);
  assert.equal(k.hoehe(), 902);
});
