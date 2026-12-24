// halo.spaces – Begrüßung: am Mac ohne Titelleiste des Systems, der Pfeil
// „Zurück“ steht dann neben den Fensterknöpfen. Muss vor dem ersten Bild
// gesetzt sein: nachträglich wirkt customtitlebar bei HTML-Seiten nicht.
// Ob es gegriffen hat, prüft halofenster.js (sonst bleibt die Titelleiste,
// der Inhalt wird 504 px hoch und der Pfeil steht oben links im Inhalt)
"use strict";

if (/^Mac/.test(navigator.platform)) {
  document.documentElement.setAttribute("customtitlebar", "true");
  document.documentElement.setAttribute("chromemargin", "0,-1,-1,-1");
}
