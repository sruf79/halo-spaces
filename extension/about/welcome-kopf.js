// halo.spaces – Begrüßung: am Mac ohne Titelleiste des Systems (eigene
// Titelzeile mit den Fensterknöpfen). Muss vor dem ersten Bild gesetzt sein:
// nachträglich wirkt customtitlebar bei HTML-Seiten nicht. Ob es gegriffen
// hat, prüft halofenster.js (sonst bleibt die Titelleiste und der Inhalt
// wird 504 px hoch)
"use strict";

if (/^Mac/.test(navigator.platform)) {
  document.documentElement.setAttribute("customtitlebar", "true");
  document.documentElement.setAttribute("chromemargin", "0,-1,-1,-1");
}
