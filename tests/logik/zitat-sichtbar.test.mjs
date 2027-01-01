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

// Mail aus HTML (nur was die Beispiele brauchen) samt dem, was minidom fehlt: previousElementSibling, splitText, Range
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
  // wie im Browser: jeder Textknoten zählt, auch der in <style>
  d.createRange = () => ({ setStart() {}, setEndBefore(k) { this.bis = k; }, toString() {
    let text = "";
    const geh = k => k == this.bis || (k.nodeType == 3 ? ((text += k.data), false) : k.childNodes.some(geh));
    geh(d.body);
    return text;
  } });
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

// „davor steht eigener Text“ liest range.toString(), und das nimmt auch den Inhalt von <style> mit. Outlook schickt immer
// einen Stil mit: ohne Kommentar weitergeleitet, steht in der Karte nur „See More“
bekannterFehler("Einklappen: Outlook-Mail ohne eigenen Text, aber mit <style> – der Inhalt bleibt sichtbar", () => {
  assert.ok(gefaltet(OUTLOOK("Inhalt", "<div><br></div>")).sichtbar().includes("Inhalt"));
});

bekannterFehler("Einklappen: nur <style> vor einem Zitat ist kein eigener Text – das Zitat bleibt sichtbar", () => {
  assert.ok(gefaltet(STIL + html('<blockquote type="cite">Inhalt</blockquote>')).sichtbar().includes("Inhalt"));
});

// Gmail setzt Antworten zwischen den Zeilen in den Kasten .gmail_quote, zwischen die blockquote darin; der ganze Kasten klappt ein
bekannterFehler("Einklappen: Gmail-Antworten zwischen den Zitatblöcken bleiben sichtbar", () => {
  const z = t => `<blockquote class="gmail_quote">${t}</blockquote>`;
  const m = gefaltet(gmail("Siehe unten", `${z("Frage 1")}<div>Antwort 1</div>${z("Frage 2")}<div>Antwort 2</div>`));
  assert.ok(m.sichtbar().includes("Antwort 1") && m.sichtbar().includes("Antwort 2"));
});

// Eine weitergeleitete Mail ist kein Verlauf: bei Thunderbird bleibt sie offen, bei Gmail klappt sie ein
bekannterFehler("Einklappen: von Gmail weitergeleitete Mail bleibt sichtbar wie die aus Thunderbird", () => {
  const kopf = '<div class="gmail_attr">---------- Forwarded message ---------<br>From: Ben Muster<br>Date: Tue, Dec 29, 2026<br></div>';
  assert.ok(gefaltet(gmail("Zur Info", "<div>Inhalt</div>", kopf)).sichtbar().includes("Inhalt"));
});

// Outlook: alles nach dem Kopf des Verlaufs klappt ein, ohne nachzusehen, ob dahinter noch eine Signatur oder Antwort steht
bekannterFehler("Einklappen: Outlook-Antwort unter dem Verlauf bleibt sichtbar", () => {
  const m = gefaltet(OUTLOOK("Alt", "<div>Antwort ganz unten</div>").replace(/<\/div>$/, '<div class="elementToProof">Meine Antwort</div></div>'));
  assert.ok(m.sichtbar().includes("Meine Antwort"));
});

// quoteLeadIn nimmt die Zeile davor mit, wenn sie mit „On“/„Am“ … beginnt und ein Datum hat – auch einen ganzen eigenen Satz
bekannterFehler("Einklappen: eigener Satz mit Datum über „Ben wrote:“ bleibt sichtbar", () => {
  const m = gefaltet(html('<p>Hi Ben,</p><p>On 5 January 2027 I am away.</p><p>Ben wrote:</p><blockquote type="cite">Alt</blockquote>'));
  assert.ok(m.sichtbar().includes("I am away."));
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

// Der Beobachter hängt am Dokument der ersten Meldung (mp.__mcFit). Lädt die Mail neu (z. B. „Externe Inhalte laden“),
// wächst die Karte beim Aufklappen nicht mit; der Mailtext scrollt in der Karte nicht, der Rest bleibt abgeschnitten
bekannterFehler("Karte: nach dem Neuladen der Mail wächst sie weiter mit dem aufgeklappten Verlauf", () => {
  const k = karte();
  k.laden(300);
  k.laden(400);
  k.wachse(900);
  assert.equal(k.hoehe(), 902);
});
