// Halo Spaces – Info-Fenster. Texte und Knöpfe verbindet die Erweiterung,
// sobald das Fenster geladen ist (die Seite selbst hat keine Sonderrechte).
"use strict";

// Escape schließt das Fenster; ist die Fläche unter „Say Thanks“ offen,
// klappt Escape zuerst nur sie zu (halofenster.js)
window.addEventListener("keydown", event => {
  if (event.key == "Escape" && !document.getElementById("thanks-fold")?.classList.contains("open")) {
    window.close();
  }
});

// „Say Thanks“ mit Tasse und Dampf wie im Comment Ranker (coffee-button.js)
coffeeButton(document.getElementById("donate"), null, "coffee.svg");
// darunter die Fläche mit PayPal und Buy Me a Coffee (thanks-pay.js)
document.querySelector("#thanks-fold .thanks-box").append(thanksPayButtons(""));
