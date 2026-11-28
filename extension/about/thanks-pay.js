// „Say Thanks“: die beiden Wege zum Spenden als Kapseln nebeneinander, links
// PayPal, rechts Buy Me a Coffee (Entscheidung des Maintainers 24.11.2026).
// Gemeinsam für das Info-Fenster (Fläche unter dem Knopf) und die
// Einstellungen (Sprechblase). Logos unverändert aus den Markenpaketen
// (NOTICE.txt); Buy Me a Coffee im Dunkeln als Ausschnitt des schwarzen
// Knopfs, deshalb <picture> statt Umfärben. Was ein Klick tut, legt die
// jeweilige Seite fest (data-provider: paypal | bmc)
"use strict";

function thanksPayButtons(base) {
  const pay = document.createElement("div");
  pay.className = "thanks-pay";
  const button = (provider, label) => {
    const b = document.createElement("button");
    b.type = "button";
    b.id = `pay-${provider}`;
    b.className = `pay-btn ${provider}`;
    b.dataset.provider = provider;
    b.setAttribute("aria-label", label);
    b.title = label;
    return b;
  };
  const img = (src, cls) => {
    const i = document.createElement("img");
    i.src = base + src;
    i.alt = "";
    i.className = cls;
    i.draggable = false;
    return i;
  };
  const paypal = button("paypal", "PayPal");
  paypal.append(img("paypal-color.svg", "logo"));
  const bmc = button("bmc", "Buy Me a Coffee");
  const picture = document.createElement("picture");
  const dark = document.createElement("source");
  dark.media = "(prefers-color-scheme: dark)";
  dark.srcset = base + "bmc-logo-dunkel.png";
  picture.append(dark, img("bmc-full-logo.svg", "logo"));
  bmc.append(picture);
  pay.append(paypal, bmc);
  return pay;
}
