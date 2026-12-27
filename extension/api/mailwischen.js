/* Teil von implementation.js (Experiment-API mailCards), geladen mit
 * loadPart("mailwischen.js"); läuft in derselben Umgebung, alle Namen von dort
 * (Services, tr, log, motionMs, msgStillInFolder, discardTo …) gelten hier wie eigene.
 *
 * Wischen auf Karten der Mailliste mit zwei Fingern am Trackpad (Vorgaben des designers vom 17. und 22.12.2026):
 * Nach links erscheint rechts neben der Karte eine Kapsel „Archive“ bzw. „Trash“ (Einstellung „Move discarded
 * messages into“), nach rechts links eine Kapsel „Read“ bzw. „Unread“. Halb gewischt bleibt die Kapsel offen stehen
 * (Klick löst aus), ganz gewischt wächst sie mit der Karte, das Symbol gleitet zur Kartenkante, und liegen die Finger
 * 0,2 s still, löst es aus (das Rad meldet kein Heben der Finger, nur die Pause). Nach links gleitet die Karte
 * hinaus und die Lücke schließt sich (weiches Nachrücken, hookNachruecken), nach rechts gleitet sie zurück.
 * Die Mails stehen beim Beginn der Geste fest (nie über die Zeilennummer nachgefragt): trifft unterdessen eine neue
 * Mail ein, gilt die Aktion trotzdem der gewischten. Rückgängig über „Edit › Undo“, keine eigene Leiste.
 *
 * Übernommen aus PR #88 von DDespo (von Hand übertragen, angepasst): wischZaehlt, wischVersatz, wischSeite,
 * wischFortschritt, wischRutsch und das Grundgerüst von hookSwipe. Reine Rechnung oben (tests/logik/wischen.test.mjs),
 * Thunderbird und Oberfläche darunter. Finger auf dem Touchscreen ist ein eigener Teil.
 */

"use strict";

// Beginn erst nach so viel aufsummiertem waagerechtem Weg (und mehr als doppelt so viel wie senkrecht)
const WISCH_START_PX = 8;
// Totzone um die Mitte: darunter zeigt die Karte keine Kapsel
const WISCH_TOTZONE_PX = 8;
// Kapsel in Ruhe 82 × 30 px, je 10 px Abstand zur Karte und zur alten Kartenkante: Karte steht dann 102 px versetzt
const WISCH_KAPSEL_B = 82;
const WISCH_KAPSEL_H = 30;
const WISCH_RAND = 10;
const WISCH_RUHE_PX = WISCH_KAPSEL_B + 2 * WISCH_RAND;
// halbe Schwelle: darunter zurück, darüber bleibt die Kapsel offen
const WISCH_HALB_PX = 51;
// volle Schwelle als Anteil der Kartenbreite (links Archiv/Papierkorb, rechts Gelesen), nie unter 60 px hinter der Ruhelage
const WISCH_VOLL = { left: 0.8, right: 0.55 };
const WISCH_VOLL_MIN = WISCH_RUHE_PX + 60;
// weiter als die Kartenbreite geht die Karte nicht
const WISCH_MAX = 0.95;
// Pause ohne Rad-Ereignis = Finger liegen still; so lange gleitet auch das Symbol an die Kartenkante
const WISCH_PAUSE_MS = 200;
const WISCH_SYMBOL_MS = 200;
// Nachlauf (Schwung nach dem Heben der Finger): die Schritte werden so oft nacheinander streng kleiner, oder sie
// steigen über ein Fenster von so vielen Schritten nie und der letzte ist kleiner als der erste (gerundete Schritte
// des abklingenden Schwungs bleiben oft gleich: …20, 20, 15, 15…)
const WISCH_NACHLAUF_SCHRITTE = 3;
const WISCH_NACHLAUF_FENSTER = 6;
// erkannter Nachlauf bleibt bis zur Pause gesperrt, außer ein Schritt steigt deutlich (Finger ziehen wieder):
// mehr als das 1,5-Fache des vorigen und mindestens 4 px mehr
const WISCH_ANSTIEG = 1.5;
const WISCH_ANSTIEG_PX = 4;
// Nachlauf nur, wenn zuvor wirklich schnell gezogen wurde: das größte Mittel von 4 Schritten in den letzten 30 Schritten
// (Spitzenmittel) mindestens so viele px; langsames, geführtes Wischen (Schritte 1 bis 4, oft gleich bleibend) ist keiner
const WISCH_NACHLAUF_SPITZE_PX = 8;
const WISCH_NACHLAUF_SPITZE_FENSTER = 30;
// Richtung in der laufenden Geste: Summe der Ereignisse der letzten 100 ms; erst ab 8 px senkrecht und mehr als
// waagerecht bricht sie ab (ein einzelner Zitterschritt mit dy größer als dx nicht)
const WISCH_RICHTUNG_MS = 100;
const WISCH_SENKRECHT_PX = 8;
// Karte gleitet zurück (weich auslaufend), nach dem Auslösen höchstens so lange waagerechtes Rad schlucken
const WISCH_ZURUECK_MS = 400;
const WISCH_SCHLUCKEN_MS = 300;
// Hinausgleiten nach links: Dauer und Weg (Anteil der Breite), Deckkraft am Ende (Vorschau des designers, Variante B)
const WISCH_RAUS_WEG = 1.05;
const WISCH_RAUS_DECKKRAFT = 0.35;
// die Lücke beginnt sich 0,1 s nach dem Auslösen zu schließen
const WISCH_LUECKE_WARTE = 100;
// Archivieren: ist die Mail nach 2 s noch da, kommt die Karte zurück; ohne Rückmeldung nach 30 s Fehlermeldung
const WISCH_ARCHIV_ZURUECK_MS = 2000;
const WISCH_ARCHIV_FRIST_MS = 30000;
// Papierkorb: ist die Mail nach 1,5 s noch da, kommt die Karte zurück; gesperrt bleibt sie, bis sie weg ist (so oft
// nachgesehen), spätestens 30 s
const WISCH_PAPIERKORB_ZURUECK_MS = 1500;
const WISCH_PAPIERKORB_TAKT_MS = 500;
const WISCH_PAPIERKORB_FRIST_MS = 30000;
// Messung am Trackpad (Debug, keine Oberfläche): WISCH_LOG_PREF schreibt je Wisch eine Zeile ins Protokoll
// (mail-cards-debug.log im Profilordner, log() in grundlagen.js): Zeiten in ms seit Beginn, je Rad-Ereignis deltaX,
// deltaY, deltaMode und die Erkennung des Nachlaufs, Kartenbreite, Ausgang und ob Geckos Wisch-Ereignisse (WISCH_MOZ)
// ankommen; nie Inhalte, Betreffs, Ordner, Adressen oder Kennungen von Mails. WISCH_MESSEN_PREF: Wischen bewegt nur die
// Anzeige und löst nichts aus. Die Zeile kommt, wenn der Ausgang feststeht und WISCH_LOG_RUHE_MS kein Ereignis mehr kam
// (der Schwung danach steht mit drin); höchstens WISCH_LOG_MAX Einträge je Liste
const WISCH_LOG_PREF = "extensions.mailcards.wischLog";
const WISCH_MESSEN_PREF = "extensions.mailcards.wischMessen";
const WISCH_LOG_RUHE_MS = 300;
const WISCH_LOG_MAX = 400;
const WISCH_MOZ = ["MozSwipeGestureMayStart", "MozSwipeGestureStart", "MozSwipeGestureUpdate", "MozSwipeGestureEnd", "MozSwipeGesture"];
const WISCH_AUSGAENGE = ["zurück", "offen", "ausgelöst", "abgebrochen"];

// Zeile des Messprotokolls aus p = { breite, ausgang, nachlauf, rad: [[ms, dx, dy, mode, nachlauf]], moz: [[ms, typ, ort]] };
// nimmt nur diese Felder, nur Zahlen und feste Wörter
function wischLogZeile(p) {
  const zahl = v => (Number.isFinite(v) ? Math.round(v * 100) / 100 : null);
  const jaNein = v => (v == null ? null : v ? 1 : 0);
  return JSON.stringify({
    breite: zahl(p.breite),
    ausgang: WISCH_AUSGAENGE.includes(p.ausgang) ? p.ausgang : "-",
    nachlauf: !!p.nachlauf,
    rad: (p.rad || []).slice(0, WISCH_LOG_MAX).map(r => [zahl(r[0]), zahl(r[1]), zahl(r[2]), zahl(r[3]), jaNein(r[4])]),
    moz: (p.moz || []).slice(0, WISCH_LOG_MAX).map(m => [
      zahl(m[0]), WISCH_MOZ.includes(m[1]) ? m[1].slice("MozSwipeGesture".length) || "Gesture" : "-", m[2] == "liste" ? "liste" : "haupt",
    ]),
  });
}

// Gehört ein Rad-Ereignis zu einem waagerechten Wischen? Beginn: aufsummierter Weg mindestens 8 px waagerecht und mehr
// als doppelt so viel wie senkrecht (sonst scrollt die Liste wie immer); laufend: solange es nicht überwiegend senkrecht wird
function wischZaehlt(dx, dy, laeuft) {
  const ax = Math.abs(dx);
  const ay = Math.abs(dy);
  return laeuft ? ax >= ay : ax >= WISCH_START_PX && ax > ay * 2;
}

// Neue Lage der Karte (px, negativ = nach links). Die Karte folgt dem Scrollen (Rad deltaX > 0 = Inhalt nach links),
// höchstens WISCH_MAX der Breite und gar nicht zu einer Seite ohne Aktion (seiten: { left, right } erlaubt)
function wischVersatz(x, dx, breite, seiten) {
  let neu = x - dx;
  const grenze = breite * WISCH_MAX;
  neu = Math.max(-grenze, Math.min(grenze, neu));
  if ((neu < 0 && !seiten.left) || (neu > 0 && !seiten.right)) {
    return 0;
  }
  return neu;
}

// Welche Kapsel zeigt die Karte? „left“ (Karte nach links, Archiv/Papierkorb), „right“ (Gelesen) oder null
function wischSeite(x) {
  if (x <= -WISCH_TOTZONE_PX) {
    return "left";
  }
  return x >= WISCH_TOTZONE_PX ? "right" : null;
}

// Volle Schwelle (px) je Seite
function wischSchwelle(seite, breite) {
  return Math.max(WISCH_VOLL_MIN, Math.round((breite || 0) * (WISCH_VOLL[seite] ?? 1)));
}

// Deckkraft der Kapsel 0…1: blendet ein, während die Karte sie bis zur Ruhelage freigibt
function wischFortschritt(x) {
  return Math.max(0, Math.min(1, Math.abs(x) / WISCH_RUHE_PX));
}

// Steht das Symbol an der Kartenkante (1) oder mittig (0)? Ab der vollen Schwelle gleitet es in 0,2 s hin
// (der designer hat das stufenlose Rutschen aus PR #88 durch diesen Wechsel ersetzt)
function wischRutsch(x, breite) {
  const seite = wischSeite(x);
  return seite && Math.abs(x) >= wischSchwelle(seite, breite) ? 1 : 0;
}

// Breite der Kapsel: in Ruhe 82 px, weiter gezogen wächst sie mit, der Abstand von 10 px zur Karte bleibt
function wischKapselBreite(x) {
  return Math.max(WISCH_KAPSEL_B, Math.abs(x) - 2 * WISCH_RAND);
}

// Nachlauf: die letzten Schritte werden mehrmals nacheinander streng kleiner, oder sie steigen im Fenster nie und der
// letzte ist kleiner als der erste (schritte: Beträge, jüngster zuletzt)
function wischNachlauf(schritte) {
  const fallend = (s, streng) => s.every((v, i) => i == 0 || (streng ? v < s[i - 1] : v <= s[i - 1]));
  const n = WISCH_NACHLAUF_SCHRITTE;
  if (schritte.length >= n + 1 && fallend(schritte.slice(-(n + 1)), true)) {
    return true;
  }
  const f = WISCH_NACHLAUF_FENSTER;
  if (schritte.length < f) {
    return false;
  }
  const s = schritte.slice(-f);
  return fallend(s, false) && s[s.length - 1] < s[0];
}

// Steigt der jüngste Schritt deutlich gegenüber dem vorigen? Dann ziehen die Finger wieder (hebt die Sperre auf)
function wischAnstieg(schritte) {
  if (schritte.length < 2) {
    return false;
  }
  const a = schritte[schritte.length - 2], b = schritte[schritte.length - 1];
  return b > a * WISCH_ANSTIEG && b - a >= WISCH_ANSTIEG_PX;
}

// Spitzenmittel: das größte Mittel von je 4 aufeinander folgenden Schritten in den letzten 30 Schritten (verlauf: Beträge)
function wischSpitze(verlauf) {
  const v = verlauf.slice(-(WISCH_NACHLAUF_SPITZE_FENSTER + 3));
  let spitze = 0;
  for (let i = 0; i + 4 <= v.length; i++) {
    spitze = Math.max(spitze, (v[i] + v[i + 1] + v[i + 2] + v[i + 3]) / 4);
  }
  return spitze;
}

// Überwiegt in der Richtungssumme (letzte 100 ms) das Senkrechte? Erst ab 8 px und mehr als waagerecht
function wischSenkrecht(sx, sy) {
  return Math.abs(sy) >= WISCH_SENKRECHT_PX && Math.abs(sy) > Math.abs(sx);
}

// Zustand der Geste: { phase: zieht|offen|voll|aus|zurueck, x, seite, vollSeit, schritte, verlauf, nachlauf }
function wischNeu() {
  return { phase: "zieht", x: 0, seite: null, vollSeit: null, schritte: [], verlauf: [], nachlauf: false };
}

// Nächster Zustand. Ereignisse: { typ: "bewegung", dx, breite, seiten, t } und { typ: "pause", t }.
// Nachlauf trägt nie über die volle Schwelle (die Karte bleibt knapp davor): einmal erkannt, bleibt er bis zur Pause
// gesperrt (außer bei deutlichem Anstieg); ganz gezogen löst die Pause nur aus, wenn die Karte seit 0,2 s über der
// Schwelle liegt (Symbol an der Kartenkante), sonst kommt { warte: ms }
function wischZustand(z, e) {
  if (e.typ == "bewegung") {
    let schritte = [...z.schritte, Math.abs(e.dx)].slice(-Math.max(WISCH_NACHLAUF_FENSTER, WISCH_NACHLAUF_SCHRITTE + 1));
    let nachlauf = !!z.nachlauf;
    if (nachlauf && wischAnstieg(schritte)) {
      nachlauf = false;
      schritte = schritte.slice(-1);
    }
    const verlauf = [...(z.verlauf || []), Math.abs(e.dx)].slice(-(WISCH_NACHLAUF_SPITZE_FENSTER + 3));
    nachlauf ||= wischNachlauf(schritte) && wischSpitze(verlauf) >= WISCH_NACHLAUF_SPITZE_PX;
    let x = wischVersatz(z.x, e.dx, e.breite, e.seiten);
    const seite = wischSeite(x);
    let voll = false;
    if (seite) {
      const s = wischSchwelle(seite, e.breite);
      if (Math.abs(x) >= s) {
        if (z.phase != "voll" && nachlauf) {
          x = Math.sign(x) * (s - 1);
        } else {
          voll = true;
        }
      }
    }
    return { ...z, x, seite, schritte, verlauf, nachlauf, phase: voll ? "voll" : "zieht", vollSeit: voll ? (z.phase == "voll" ? z.vollSeit : e.t) : null, warte: 0 };
  }
  if (e.typ == "pause") {
    if (z.phase == "voll") {
      const rest = WISCH_SYMBOL_MS - (e.t - z.vollSeit);
      return rest > 0 ? { ...z, warte: rest } : { ...z, phase: "aus", warte: 0 };
    }
    if (z.seite && Math.abs(z.x) >= WISCH_HALB_PX) {
      return { ...z, phase: "offen", x: Math.sign(z.x) * WISCH_RUHE_PX, schritte: [], verlauf: [], nachlauf: false, warte: 0 };
    }
    return { ...z, phase: "zurueck", x: 0, seite: null, schritte: [], verlauf: [], nachlauf: false, warte: 0 };
  }
  return z;
}

// Aktion je Seite: links das Ziel aus der Einstellung (archive|trash), rechts Gelesen: sind alle Mails gelesen,
// „unread“ (alle ungelesen), sonst „read“ (alle gelesen)
function wischArt(seite, ziel, gelesen) {
  if (seite == "left") {
    return ziel == "trash" ? "trash" : "archive";
  }
  return gelesen.length && gelesen.every(Boolean) ? "unread" : "read";
}

// Beschriftung der Kapsel (englischer Schlüssel für tr())
const WISCH_TEXT = { archive: "Archive|folder", trash: "Trash", read: "Read|swipe", unread: "Unread|swipe" };

// Hinausgleiten nach links zur Zeit dt (ms) ab x: Lage und Deckkraft, beschleunigend (Vorschau Variante B)
function wischRaus(x, breite, dt) {
  const p = Math.max(0, Math.min(1, dt / NACHRUECK_RAUS_MS)) ** 2;
  return { x: x + (-WISCH_RAUS_WEG * breite - x) * p, deckkraft: 1 - WISCH_RAUS_DECKKRAFT * p, fertig: p >= 1 };
}

// Aufträge (Archivieren) nacheinander: Thunderbird erlaubt nur einen Archivierer zugleich
function wischSchlange() {
  let kette = Promise.resolve();
  return auftrag => {
    const p = kette.then(() => auftrag());
    kette = p.catch(() => {});
    return p;
  };
}

class EnhancerMailwischen {
  hookSwipe(win) {
    const tree = win.threadTree;
    const doc = win.document;
    if (!tree || win.__mcWischen) {
      return;
    }
    const self = this;
    const X = "http://www.w3.org/1999/xhtml";
    const archiverClass = () => ChromeUtils.importESModule("resource:///modules/MessageArchiver.sys.mjs").MessageArchiver;
    const mailUtils = () => ChromeUtils.importESModule("resource:///modules/MailUtils.sys.mjs").MailUtils;
    const schlange = wischSchlange();
    const jetzt = () => win.performance.now();
    const schluessel = hdr => {
      try {
        return hdr ? `${hdr.folder?.URI}#${hdr.messageKey}` : null;
      } catch {
        return null;
      }
    };
    const zeileHdr = row => {
      try {
        return Number.isInteger(row?._index) ? win.gDBView?.getMsgHdrAt(row._index) : null;
      } catch {
        return null; // gewollt: Zeile nicht mehr in der Ansicht
      }
    };
    // laufende Geste: { row, karte, key, hdrs, z, breite, art, ziel, timer, rahmen, … }
    let g = null;
    // vor dem Beginn: aufsummierter Weg auf einer Karte { row, sx, sy, t, senkrecht }
    let vor = null;
    // Rad-Ereignisse der letzten 100 ms [t, dx, dy] für die Richtung in der laufenden Geste
    let richtung = [];
    // nach dem Auslösen: bis dahin waagerechtes Rad schlucken (Schwung)
    let schlucken = 0;
    // Karten, die hinausgleiten (Zeile → Lauf); Thunderbird füllt die Zeile danach mit einer anderen Mail
    const raus = new Set();
    // Mails mit laufendem Auftrag (Schlüssel): ein zweiter Wisch darauf beginnt nicht, bis der Auftrag entschieden ist
    const laufend = new Set();
    // Welche Mail zeigt eine Zeile gerade? Gemerkt beim Füllen (gefuellt); die Ansicht kann schon weiter sein, weil
    // Thunderbird die Zeile erst im nächsten Bild neu füllt (bzw. im Sammelblock gar nicht meldet)
    const angezeigt = row => row?.__mcWischZeigt;
    // Messprotokoll (WISCH_LOG_PREF): laufende Zeile { t0, rad, moz, g, breite, ausgang, nachlauf, timer }
    let prot = null;
    const logAn = () => Services.prefs.getBoolPref(WISCH_LOG_PREF, false);
    const protSchreiben = () => {
      const p = prot;
      if (!p) {
        return;
      }
      win.clearTimeout(p.timer);
      // Geste noch nicht entschieden (Finger liegen bei voller Schwelle): später
      if (p.g && !p.ausgang && g === p.g) {
        p.timer = win.setTimeout(protSchreiben, WISCH_LOG_RUHE_MS);
        return;
      }
      prot = null;
      if (p.g || p.moz.length) {
        log("swipe log", wischLogZeile(p));
      }
    };
    const protRuhe = () => {
      win.clearTimeout(prot.timer);
      prot.timer = win.setTimeout(protSchreiben, WISCH_LOG_RUHE_MS);
    };
    const protNeu = () => (prot ??= { t0: jetzt(), rad: [], moz: [], g: null, breite: null, ausgang: null, nachlauf: false, timer: 0 });
    // Rad-Ereignis der Geste: Erkennung des Nachlaufs nach dem Schritt (nur gelesen)
    const protGeste = (geste, eintrag) => {
      if (!prot) {
        return;
      }
      if (prot.g && prot.g !== geste) {
        // neue Geste im Nachlauf der vorigen: eigene Zeile
        prot.rad = prot.rad.filter(r => r !== eintrag);
        protSchreiben();
        protNeu();
        if (eintrag) {
          eintrag[0] = 0;
          prot.rad.push(eintrag);
        }
        protRuhe();
      }
      if (!prot.g) {
        prot.g = geste;
        prot.breite = geste.breite;
      }
      if (eintrag) {
        eintrag[4] = !!geste.z.nachlauf;
      }
      prot.nachlauf ||= !!geste.z.nachlauf;
    };
    // erster Ausgang der Geste (danach ändert ein Zurückholen nach dem Auslösen nichts mehr)
    const protAusgang = (geste, ausgang) => {
      if (prot?.g === geste && !prot.ausgang) {
        prot.ausgang = ausgang;
        protRuhe();
      }
    };
    // Geckos Wisch-Ereignisse nur mitzählen (passiv, nie angenommen), Hörer nur bei eingeschaltetem Protokoll
    const haupt = win.browsingContext?.topChromeWindow;
    const mozHoerer = ort => event => {
      if (!logAn()) {
        return;
      }
      const p = protNeu();
      if (p.moz.length < WISCH_LOG_MAX) {
        p.moz.push([jetzt() - p.t0, event.type, ort]);
      }
      protRuhe();
    };
    const mozZiele = [...new Set([haupt, win])]
      .filter(z => typeof z?.addEventListener == "function")
      .map(z => ({ z, f: mozHoerer(z === haupt ? "haupt" : "liste") }));
    let mozDran = false;
    const mozSchalten = () => {
      const an = logAn();
      if (an == mozDran) {
        return;
      }
      mozDran = an;
      for (const { z, f } of mozZiele) {
        for (const typ of WISCH_MOZ) {
          if (an) {
            z.addEventListener(typ, f, { capture: true, passive: true });
          } else {
            z.removeEventListener(typ, f, { capture: true });
          }
        }
      }
    };
    const mozBeobachter = { observe: () => mozSchalten() };
    Services.prefs.addObserver(WISCH_LOG_PREF, mozBeobachter);
    mozSchalten();
    // Beobachter und Hörer an haupt abmelden; beim Schließen des Fensters (unload) und im Restorer, mehrfach harmlos.
    // addWinRestorer führt beim unload nichts aus: ohne diesen Weg hielte der Beobachter win (und damit geschlossene
    // Tabs) über die Closure fest
    let mozAbgemeldet = false;
    const mozAbmelden = () => {
      if (!mozAbgemeldet) {
        mozAbgemeldet = true;
        try {
          Services.prefs.removeObserver(WISCH_LOG_PREF, mozBeobachter);
        } catch {} // gewollt: schon abgemeldet
      }
      if (mozDran) {
        mozDran = false;
        for (const { z, f } of mozZiele) {
          for (const typ of WISCH_MOZ) {
            try {
              z.removeEventListener(typ, f, { capture: true });
            } catch {} // gewollt: Fenster schon zerstört
          }
        }
      }
    };
    win.addEventListener("unload", mozAbmelden, { once: true });

    const karteSetzen = (karte, x, op = 1) => {
      if (!karte) {
        return;
      }
      karte.style.transform = Math.abs(x) < 0.01 ? "" : `translateX(${x}px)`;
      karte.style.opacity = op < 1 ? String(op) : "";
    };
    const karteRuhe = row => {
      const karte = row?.querySelector(".card-container");
      if (karte) {
        karte.style.removeProperty("transform");
        karte.style.removeProperty("transition");
        karte.style.removeProperty("opacity");
      }
      if (row) {
        row.__mcWisch = null;
      }
    };
    // Rahmen genau über dem sichtbaren Teil der Liste (unter dem Listenkopf), schneidet die Kapsel ab
    const rahmenBauen = geste => {
      const rahmen = doc.createElementNS(X, "div");
      rahmen.className = "mc-wisch";
      const streifen = doc.createElementNS(X, "div");
      streifen.className = "mc-wisch-streifen";
      const gruppe = doc.createElementNS(X, "div");
      gruppe.className = "mc-wisch-gruppe";
      const kapsel = doc.createElementNS(X, "button");
      kapsel.className = "mc-wisch-kapsel";
      kapsel.type = "button";
      const symbol = doc.createElementNS(X, "span");
      symbol.className = "mc-wisch-symbol";
      kapsel.append(symbol);
      const text = doc.createElementNS(X, "span");
      text.className = "mc-wisch-text";
      text.setAttribute("aria-hidden", "true");
      gruppe.append(kapsel, text);
      streifen.append(gruppe);
      rahmen.append(streifen);
      kapsel.addEventListener("click", e => {
        e.preventDefault();
        e.stopPropagation();
        if (g === geste && geste.z.phase == "offen") {
          geste.z = { ...geste.z, phase: "aus" };
          ausloesen(geste);
        }
      });
      // Klick auf die Kapsel wählt keine Karte und beginnt kein Ziehen
      for (const typ of ["mousedown", "pointerdown", "dragstart"]) {
        kapsel.addEventListener(typ, e => e.stopPropagation());
      }
      tree.appendChild(rahmen);
      Object.assign(geste, { rahmen, streifen, gruppe, kapsel, text });
    };
    const zeichnen = geste => {
      const { z, karte } = geste;
      if (!karte?.isConnected) {
        return;
      }
      karteSetzen(karte, z.x);
      const seite = z.seite;
      if (!geste.rahmen) {
        rahmenBauen(geste);
      }
      const { rahmen, streifen, gruppe, kapsel, text } = geste;
      if (!seite) {
        streifen.hidden = true;
        return;
      }
      streifen.hidden = false;
      const art = geste.art[seite];
      if (streifen.dataset.art != art) {
        streifen.dataset.art = art;
        text.textContent = tr(WISCH_TEXT[art]);
        kapsel.setAttribute("aria-label", tr(WISCH_TEXT[art]));
      }
      streifen.dataset.seite = seite;
      streifen.toggleAttribute("data-voll", z.phase == "voll" || (z.phase == "aus" && wischRutsch(z.x, geste.breite) == 1));
      // Lage: Rahmen über dem sichtbaren Teil, Streifen über dem freigelegten Stück neben der Karte
      const box = tree.getBoundingClientRect();
      const kopf = tree.querySelector("thead")?.getBoundingClientRect();
      const oben = kopf?.height ? Math.max(box.top, kopf.bottom) : box.top;
      // „fixed“ bezieht sich hier nicht aufs Fenster (wie bei der Schicht des Nachrückens): Ursprung einmal messen
      if (!geste.ursprung) {
        Object.assign(rahmen.style, { top: "0px", left: "0px" });
        const u = rahmen.getBoundingClientRect();
        geste.ursprung = { x: u.left, y: u.top };
      }
      Object.assign(rahmen.style, {
        top: `${oben - geste.ursprung.y}px`, left: `${box.left - geste.ursprung.x}px`, width: `${tree.clientWidth}px`,
        height: `${Math.max(0, box.top + tree.clientHeight - oben)}px`,
      });
      const row = geste.row.getBoundingClientRect();
      const k = { top: row.top + geste.kartenOben, left: row.left + geste.kartenLinks, height: geste.hoehe };
      const breite = Math.abs(z.x);
      Object.assign(streifen.style, {
        top: `${k.top - oben}px`, height: `${k.height}px`, width: `${breite}px`,
        left: `${(seite == "left" ? k.left + geste.breite - breite : k.left) - box.left}px`,
      });
      const mitText = k.height >= 58;
      streifen.toggleAttribute("data-ohne-text", !mitText);
      const hoch = WISCH_KAPSEL_H + (mitText ? 5 + geste.textHoehe : 0);
      Object.assign(gruppe.style, { width: `${wischKapselBreite(z.x)}px`, top: `${Math.round((k.height - hoch) / 2)}px` });
      streifen.style.opacity = String(wischFortschritt(z.x));
    };
    const rahmenWeg = geste => {
      geste.rahmen?.remove();
      geste.rahmen = null;
    };
    const timerAus = geste => {
      if (geste?.timer) {
        win.clearTimeout(geste.timer);
        geste.timer = 0;
      }
    };
    // Karte gleitet zurück, Kapsel blendet aus; danach alles in Ruhe
    const zurueck = geste => {
      protAusgang(geste, "zurück");
      timerAus(geste);
      if (g === geste) {
        g = null;
      }
      geste.z = { ...geste.z, phase: "zurueck", x: 0 };
      const karte = geste.karte, row = geste.row;
      const ms = motionMs(WISCH_ZURUECK_MS);
      if (karte?.isConnected && ms > 1) {
        karte.style.transition = `transform ${ms}ms cubic-bezier(0.22, 1, 0.36, 1)`;
        karte.style.transform = "";
        if (geste.streifen) {
          geste.streifen.style.transition = `opacity ${Math.round(ms / 2)}ms ease-out`;
          geste.streifen.style.opacity = "0";
        }
        win.setTimeout(() => {
          rahmenWeg(geste);
          if (row?.__mcWisch === geste) {
            karteRuhe(row);
          }
        }, ms + 20);
      } else {
        rahmenWeg(geste);
        if (row?.__mcWisch === geste) {
          karteRuhe(row);
        }
      }
    };
    const fertig = geste => {
      protAusgang(geste, "abgebrochen");
      timerAus(geste);
      if (g === geste) {
        g = null;
      }
      rahmenWeg(geste);
      if (geste.row?.__mcWisch === geste) {
        karteRuhe(geste.row);
      }
    };
    // Mails beim Beginn: die Karte (bei zugeklappter Unterhaltung deren sichtbare Mails wie Thunderbirds Befehle)
    const mailsAn = row => {
      try {
        const hdrs = [...(win.gDBView.getCollapsedMsgHdrsAt(row._index) ?? [])].filter(h => h?.folder);
        if (hdrs.length) {
          return hdrs;
        }
      } catch {} // gewollt: ältere Fassung ohne getCollapsedMsgHdrsAt
      const hdr = zeileHdr(row);
      return hdr?.folder ? [hdr] : [];
    };
    const kannArchivieren = hdrs => {
      try {
        return archiverClass().canArchive(hdrs, new Set(hdrs.map(h => h.folder)).size == 1);
      } catch {
        return false;
      }
    };
    // key: die Mail, die die Zeile zeigte, als der Weg begann. Nur beginnen, wenn die Zeile sie noch zeigt und die
    // Ansicht an dieser Stelle dieselbe Mail hat (sonst ist eine Mail angekommen oder weg und die Zeile noch nicht neu
    // gefüllt: die Geste gälte einer anderen Mail als der sichtbaren)
    const beginnen = (row, key) => {
      if (!key || angezeigt(row) !== key || schluessel(zeileHdr(row)) !== key) {
        return null;
      }
      const platz = row.__mcPlatz;
      if (platz && (platz.index !== row._index || schluessel(platz.hdr) !== key)) {
        return null;
      }
      const karte = row.querySelector(".card-container");
      const hdrs = mailsAn(row);
      if (!karte || !hdrs.length || hdrs.some(h => laufend.has(schluessel(h)))) {
        return null;
      }
      // gleitet die Karte von einer früheren Geste noch zurück: sofort in Ruhe, sonst stimmen die Maße nicht
      if (row.__mcWisch) {
        const alt = row.__mcWisch;
        karteRuhe(row);
        rahmenWeg(alt);
      }
      const ziel = discardTo(); // bei jeder Geste neu gelesen
      // links nur, wenn es geht: Archiv eingestellt und im Konto nicht möglich bzw. Löschen nicht erlaubt → keine
      // Kapsel, nie ersatzweise das andere (Vorgabe designer)
      const links = ziel == "trash" ? hdrs.every(h => h.folder.canDeleteMessages) : kannArchivieren(hdrs);
      const r = row.getBoundingClientRect(), k = karte.getBoundingClientRect();
      const geste = {
        row, karte, hdrs, key, keys: hdrs.map(schluessel), z: wischNeu(), ziel,
        seiten: { left: links, right: true },
        art: { left: wischArt("left", ziel, []), right: wischArt("right", ziel, hdrs.map(h => h.isRead)) },
        breite: k.width, hoehe: k.height, kartenOben: k.top - r.top, kartenLinks: k.left - r.left,
        textHoehe: Math.round(13 * (parseFloat(win.getComputedStyle(doc.documentElement).getPropertyValue("--mt-font-scale")) || 1)),
        timer: 0,
      };
      karte.style.removeProperty("transition");
      row.__mcWisch = geste;
      return geste;
    };
    // Pause ohne Rad-Ereignis: Lage entscheiden
    const pause = geste => {
      geste.timer = 0;
      if (g !== geste) {
        return;
      }
      try {
        geste.z = wischZustand(geste.z, { typ: "pause", t: jetzt() });
        if (geste.z.warte > 0) {
          geste.timer = win.setTimeout(() => pause(geste), geste.z.warte);
          return;
        }
        if (geste.z.phase == "aus") {
          ausloesen(geste);
        } else if (geste.z.phase == "offen") {
          protAusgang(geste, "offen");
          // Karte gleitet in die Ruhelage, die Kapsel steht
          const ms = motionMs(WISCH_PAUSE_MS);
          if (ms > 1 && geste.karte) {
            geste.karte.style.transition = `transform ${ms}ms ease-out`;
          }
          zeichnen(geste);
        } else {
          zurueck(geste);
        }
      } catch (e) {
        log("swipe pause error", e);
        fertig(geste);
      }
    };
    // Die Mails der Geste, noch alle im Ordner? Sonst nichts tun
    const nochDa = geste => geste.hdrs.every(h => msgStillInFolder(h));
    const ausloesen = geste => {
      protAusgang(geste, "ausgelöst");
      timerAus(geste);
      if (g === geste) {
        g = null;
      }
      schlucken = jetzt() + WISCH_SCHLUCKEN_MS;
      // Messen am Trackpad: nichts auslösen (kein Archivieren, Löschen, Gelesen, keine Rückfrage), Karte gleitet zurück
      if (Services.prefs.getBoolPref(WISCH_MESSEN_PREF, false)) {
        zurueck(geste);
        return;
      }
      try {
        // nichts auslösen, solange keine sichtbare Karte zur Geste gehört (Zeile neu gefüllt, Liste neu aufgebaut)
        if (!geste.karte?.isConnected || geste.row?.__mcWisch !== geste) {
          fertig(geste);
          return;
        }
        if (!nochDa(geste)) {
          zurueck(geste);
          return;
        }
        const art = geste.art[geste.z.seite];
        const hdrs = geste.hdrs;
        const nachOrdner = () => {
          const map = new Map();
          for (const h of hdrs) {
            map.set(h.folder, [...(map.get(h.folder) || []), h]);
          }
          return map;
        };
        // ist die gewischte Mail gewählt (offen)? Nur dann gilt ihr der Lesezeitgeber
        const gewaehlt = () => {
          try {
            return (win.threadTree?.selectedIndices ?? []).some(i => geste.keys.includes(schluessel(win.gDBView.getMsgHdrAt(i))));
          } catch {
            return false; // gewollt: ohne Auswahl keine
          }
        };
        if (art == "read" || art == "unread") {
          // der Lesezeitgeber setzte die gerade offene Mail sonst gleich wieder auf gelesen; der einer anderen offenen
          // Mail läuft weiter
          if (gewaehlt()) {
            win.commandController?._clearReadTimer?.();
          }
          for (const [folder, list] of nachOrdner()) {
            folder.markMessagesRead(list, art == "read");
          }
          zurueck(geste);
          return;
        }
        const top = win.browsingContext?.topChromeWindow;
        const msgWindow = top?.msgWindow || win.msgWindow || null;
        if (art == "trash") {
          // Rückfrage wie Thunderbird (Papierkorb, zugeklappte Unterhaltung, Newsgruppe), aber für genau diese Karte;
          // liegt irgendeine Mail der Unterhaltung im Papierkorb, fragt sie nach endgültigem Löschen
          const ansicht = { numSelected: hdrs.length, selection: { count: 1 }, hdrForFirstSelectedMessage: hdrs[0] };
          const ordner = hdrs.find(h => {
            try {
              return h.folder.isSpecialFolder(Ci.nsMsgFolderFlags.Trash, true);
            } catch {
              return false; // gewollt: Ordner ohne Angabe gilt als kein Papierkorb
            }
          })?.folder ?? hdrs[0].folder;
          if (!mailUtils().confirmDelete(false, ansicht, ordner) || !nochDa(geste)) {
            zurueck(geste);
            return;
          }
        }
        // ist die gewischte Karte die einzige Auswahl, wählt Thunderbird danach die nächste Mail wie beim Löschen
        try {
          const tv = win.threadTree, view = win.gDBView;
          const sel = tv?.selectedIndices ?? [];
          if (sel.length == 1 && geste.keys.includes(schluessel(view.getMsgHdrAt(sel[0])))) {
            win.dbViewWrapperListener?.threadPaneCommandUpdater?.updateNextMessageAfterDelete?.();
          }
        } catch {} // gewollt: ohne Auswahl nichts zu tun
        // bis der Auftrag entschieden ist, beginnt auf diesen Mails kein zweiter Wisch (sonst zweimal derselbe Auftrag)
        for (const k of geste.keys) {
          laufend.add(k);
        }
        hinaus(geste, hdrs);
        if (art == "trash") {
          for (const [folder, list] of nachOrdner()) {
            folder.deleteMessages(list, userAction(msgWindow), false, false, null, true);
          }
          bisWeg(geste, jetzt());
          return;
        }
        // Archivieren mit Frist: kommt Thunderbirds Rückmeldung nie (Archivordner ließ sich nicht anlegen), nach der
        // Frist Fehlermeldung; die Karte kommt schon nach 2 s zurück, wenn die Mail dann noch da ist
        win.setTimeout(() => {
          if (!geste.entschieden && geste.hdrs.some(h => msgStillInFolder(h))) {
            zurueckHolen(geste);
          }
        }, WISCH_ARCHIV_ZURUECK_MS);
        schlange(() => mitFrist(archivieren(hdrs, msgWindow), WISCH_ARCHIV_FRIST_MS)).then(
          () => nachsehen(geste, 300),
          e => {
            log("swipe archive error", e);
            nachsehen(geste, 0);
            self.showArchiveError?.(top, e)?.catch?.(e2 => log("archive error dialog error", e2));
          });
      } catch (e) {
        log("swipe action error", e);
        nachsehen(geste, 0);
      }
    };
    // Archivieren wie Thunderbird (Archivordner, Ordnerstruktur, „Edit › Undo“); fertig erst mit oncomplete, das
    // auch nach einem Fehler kommt. Läuft gerade ein anderer Archivierer, kurz warten und erneut versuchen
    const archivieren = async (hdrs, msgWindow, versuch = 0) => {
      const Archiver = archiverClass();
      const archiver = new Archiver();
      archiver.interactive = true;
      archiver.msgWindow = msgWindow; // ältere Fassung (ESR): sonst kein Rückgängig
      const ende = new Promise(res => (archiver.oncomplete = res));
      try {
        await archiver.archiveMessages(hdrs);
      } catch (e) {
        if (/one MessageArchiver/.test(String(e)) && versuch < 20) {
          await new Promise(res => win.setTimeout(res, 150));
          return archivieren(hdrs, msgWindow, versuch + 1);
        }
        throw e;
      }
      await ende;
      return undefined;
    };
    // Versprechen mit Frist: nach ms als Fehler entschieden; eine spätere Rückmeldung ändert nichts mehr
    const mitFrist = (p, ms) => new Promise((res, rej) => {
      const t = win.setTimeout(() => rej(new Error("swipe archive timeout")), ms);
      p.then(v => {
        win.clearTimeout(t);
        res(v);
      }, e => {
        win.clearTimeout(t);
        rej(e);
      });
    });
    // Hinausgleiten ab der losgelassenen Lage; die Lücke schließt das Nachrücken 0,1 s nach dem Auslösen
    const hinaus = (geste, hdrs) => {
      const x0 = geste.z.x;
      win.__mcNachrueck?.anmelden?.(hdrs, { x: x0, warte: WISCH_LUECKE_WARTE });
      if (geste.streifen) {
        const ms = motionMs(NACHRUECK_RAUS_MS);
        geste.streifen.style.transition = ms > 1 ? `opacity ${ms}ms ease-in` : "";
        geste.streifen.style.opacity = "0";
      }
      const karte = geste.karte, row = geste.row;
      if (!karte?.isConnected || motionMs(NACHRUECK_RAUS_MS) <= 1) {
        rahmenWeg(geste);
        if (row?.__mcWisch === geste && karte) {
          karte.style.removeProperty("transition");
          karteSetzen(karte, -WISCH_RAUS_WEG * geste.breite);
        }
        return;
      }
      karte.style.removeProperty("transition");
      const t0 = jetzt();
      const lauf = { geste };
      raus.add(lauf);
      const schritt = () => {
        if (!raus.has(lauf)) {
          return;
        }
        const r = wischRaus(x0, geste.breite, jetzt() - t0);
        if (geste.row?.__mcWisch === geste) {
          karteSetzen(geste.karte, r.x, r.deckkraft);
        }
        if (r.fertig) {
          raus.delete(lauf);
          rahmenWeg(geste);
          return;
        }
        lauf.raf = win.requestAnimationFrame(schritt);
      };
      schritt();
    };
    // nach der Aktion: liegen die Mails noch im Ordner (Fehler, Server lehnte ab), Karte zurückholen und abmelden
    // (je Geste nur einmal; danach ist der Auftrag entschieden und die Mails sind wieder frei für einen Wisch)
    const zurueckHolen = geste => {
      if (geste.zurueckGeholt) {
        return;
      }
      geste.zurueckGeholt = true;
      win.__mcNachrueck?.abmelden?.(geste.hdrs);
      for (const l of raus) {
        if (l.geste === geste) {
          raus.delete(l);
        }
      }
      zurueck(geste);
    };
    // Papierkorb: Thunderbird meldet das Ende des Löschens nicht. Ist die Mail weg, entschieden; liegt sie nach 1,5 s
    // noch im Ordner, kommt die Karte zurück, die Sperre bleibt aber, bis sie weg ist oder 30 s um sind (sonst lädt
    // die zurückgekehrte Karte zu einem zweiten Auftrag ein, während der Server noch arbeitet)
    const bisWeg = (geste, t0) => {
      win.setTimeout(() => {
        if (geste.entschieden) {
          return;
        }
        let da;
        try {
          da = geste.hdrs.some(h => msgStillInFolder(h));
        } catch (e) {
          log("swipe check error", e);
          da = false;
        }
        const dauer = jetzt() - t0;
        if (!da || dauer >= WISCH_PAPIERKORB_FRIST_MS) {
          nachsehen(geste, 0);
          return;
        }
        if (dauer >= WISCH_PAPIERKORB_ZURUECK_MS) {
          zurueckHolen(geste);
        }
        bisWeg(geste, t0);
      }, geste.zurueckGeholt ? WISCH_PAPIERKORB_TAKT_MS : WISCH_PAPIERKORB_ZURUECK_MS);
    };
    const nachsehen = (geste, ms) => {
      win.setTimeout(() => {
        if (geste.entschieden) {
          return;
        }
        geste.entschieden = true;
        for (const k of geste.keys) {
          laufend.delete(k);
        }
        try {
          if (geste.hdrs.some(h => msgStillInFolder(h))) {
            zurueckHolen(geste);
          } else {
            fertig(geste);
          }
        } catch (e) {
          log("swipe check error", e);
          fertig(geste);
        }
      }, ms);
    };
    // Thunderbird füllt eine Zeile neu (fillRow-Hülle in mailliste.js): zeigt sie eine andere Mail als die gewischte,
    // kommt die Verschiebung weg; die gewischte Mail an anderer Stelle übernimmt die laufende Geste (neue Mail oben)
    // Thunderbird füllt von oben nach unten: rückt die Mail eine Zeile hinauf, zeigt die neue Zeile sie, bevor die alte
    // eine andere bekommt; darum übernimmt jede Zeile, die die gewischte Mail zeigt, die Geste sofort. Gehört nach dem
    // Füllen keine sichtbare Zeile mehr zur Geste (zwei Bilder später, falls Thunderbird die übrigen Zeilen erst im
    // nächsten Bild füllt): Kapsel weg, Geste ab. Bis dahin löst nichts aus (ausloesen verlangt die sichtbare Karte)
    let pruefenGeplant = false;
    const zuordnungPruefen = () => {
      if (pruefenGeplant) {
        return;
      }
      pruefenGeplant = true;
      win.requestAnimationFrame(() => win.requestAnimationFrame(() => {
        pruefenGeplant = false;
        const geste = g;
        if (geste && (!geste.row?.isConnected || angezeigt(geste.row) !== geste.key || geste.row.__mcWisch !== geste)) {
          fertig(geste);
        }
      }));
    };
    for (const row of tree.querySelectorAll?.('tr[is="thread-card"]') ?? []) {
      row.__mcWischZeigt = schluessel(zeileHdr(row)); // schon gefüllte Zeilen beim Einhängen
    }
    win.__mcWischen = {
      gefuellt(row) {
        const key = schluessel(zeileHdr(row));
        row.__mcWischZeigt = key;
        const geste = row.__mcWisch;
        if (geste && key !== geste.key) {
          karteRuhe(row);
          if (geste.row === row) {
            geste.row = null;
            geste.karte = null;
          }
        }
        if (g && key && key === g.key && g.row !== row) {
          if (g.row?.__mcWisch === g) {
            karteRuhe(g.row);
          }
          g.row = row;
          g.karte = row.querySelector(".card-container");
          row.__mcWisch = g;
          g.karte?.style.removeProperty("transition");
          zeichnen(g);
        }
        if (g) {
          zuordnungPruefen();
        }
      },
      laeuft: () => !!g,
    };

    const onWheel = event => {
      let eintrag = null;
      try {
        // Messprotokoll: jedes Rad-Ereignis auf einer Karte und während einer Geste bzw. Zeile, vor allen Filtern
        if (logAn() && (g || prot || event.target?.closest?.('tr[is="thread-card"]'))) {
          const p = protNeu();
          if (p.rad.length < WISCH_LOG_MAX) {
            eintrag = [jetzt() - p.t0, event.deltaX, event.deltaY, event.deltaMode, null];
            p.rad.push(eintrag);
          }
          protRuhe();
        }
        // Pinch (ctrlKey), Umschalt und Mausrad mit Zeilen (deltaMode ≠ 0) gehören Thunderbird
        if (event.ctrlKey || event.shiftKey || event.deltaMode != 0) {
          return;
        }
        const t = jetzt();
        const waagerecht = Math.abs(event.deltaX) >= Math.abs(event.deltaY);
        if (t < schlucken) {
          // Schwung nach dem Auslösen: nicht an die nächste Karte weitergeben
          if (waagerecht) {
            event.preventDefault();
          }
          return;
        }
        const row = event.target?.closest?.('tr[is="thread-card"]');
        richtung = richtung.filter(r => t - r[0] <= WISCH_RICHTUNG_MS);
        richtung.push([t, event.deltaX, event.deltaY]);
        const senkrecht = wischSenkrecht(richtung.reduce((a, r) => a + r[1], 0), richtung.reduce((a, r) => a + r[2], 0));
        if (g && g.z.phase == "offen" && (row !== g.row || senkrecht)) {
          // offene Kapsel: senkrechtes Scrollen oder Wischen auf einer anderen Karte schließt sie
          zurueck(g);
        }
        if (g) {
          if (senkrecht) {
            // wieder überwiegend senkrecht (Summe der letzten 100 ms, kein einzelner Zitterschritt): Karte zurück, Liste scrollt wie immer
            zurueck(g);
            return;
          }
        } else {
          if (!row || row.classList.contains("dummy") || (row.dataset.properties || "").split(" ").includes("dummy")) {
            vor = null;
            return;
          }
          // die angezeigte Mail gleich am Anfang merken: füllt Thunderbird die Zeile unterdessen neu, beginnt der Weg neu
          if (!vor || vor.row !== row || vor.key !== angezeigt(row) || t - vor.t > WISCH_PAUSE_MS) {
            vor = { row, key: angezeigt(row), sx: 0, sy: 0, t, senkrecht: false };
          }
          vor.t = t;
          vor.sx += event.deltaX;
          vor.sy += event.deltaY;
          if (vor.senkrecht) {
            return;
          }
          if (Math.abs(vor.sy) >= WISCH_START_PX && Math.abs(vor.sy) * 2 >= Math.abs(vor.sx)) {
            vor.senkrecht = true; // diese Bewegung scrollt die Liste
            return;
          }
          if (!wischZaehlt(vor.sx, vor.sy, false)) {
            return;
          }
          const geste = beginnen(row, vor.key);
          const dx = vor.sx;
          const vor0y = vor.sy;
          vor = null;
          if (!geste) {
            return;
          }
          g = geste;
          richtung = [[t, dx, vor0y]];
          event.preventDefault();
          g.z = wischZustand(g.z, { typ: "bewegung", dx, breite: g.breite, seiten: g.seiten, t });
          protGeste(g, eintrag);
          zeichnen(g);
          timerAus(g);
          g.timer = win.setTimeout(() => pause(geste), WISCH_PAUSE_MS);
          return;
        }
        event.preventDefault();
        const geste = g;
        geste.karte?.style.removeProperty("transition");
        geste.z = wischZustand(geste.z, { typ: "bewegung", dx: event.deltaX, breite: geste.breite, seiten: geste.seiten, t });
        protGeste(geste, eintrag);
        zeichnen(geste);
        timerAus(geste);
        geste.timer = win.setTimeout(() => pause(geste), WISCH_PAUSE_MS);
      } catch (e) {
        log("swipe wheel error", e);
        if (g) {
          fertig(g);
        }
      }
    };
    // offene Kapsel: Klick daneben, Escape und Ordnerwechsel schließen sie
    const onDown = event => {
      if (g?.z.phase == "offen" && !g.kapsel?.contains(event.target)) {
        zurueck(g);
      }
    };
    const onKey = event => {
      if (event.key == "Escape" && g?.z.phase == "offen") {
        zurueck(g);
      }
    };
    const onFolder = () => {
      if (g) {
        fertig(g);
      }
      vor = null;
    };
    // die Liste scrollt (Pfeil- und Bild-Tasten, Auswahl): die Karten wandern, die Kapsel stünde neben einer anderen
    const onScroll = () => {
      if (g?.z.phase == "offen") {
        zurueck(g);
      }
    };
    tree.addEventListener("wheel", onWheel, { capture: true, passive: false });
    tree.addEventListener("scroll", onScroll, { capture: true, passive: true });
    win.addEventListener("mousedown", onDown, true);
    win.addEventListener("keydown", onKey, true);
    win.addEventListener("folderURIChanged", onFolder);
    this.addWinRestorer(win, () => {
      tree.removeEventListener("wheel", onWheel, { capture: true });
      tree.removeEventListener("scroll", onScroll, { capture: true });
      win.removeEventListener("mousedown", onDown, true);
      win.removeEventListener("keydown", onKey, true);
      win.removeEventListener("folderURIChanged", onFolder);
      win.removeEventListener("unload", mozAbmelden);
      mozAbmelden();
      if (g) {
        fertig(g);
      }
      protSchreiben();
      for (const l of raus) {
        win.cancelAnimationFrame(l.raf);
        rahmenWeg(l.geste);
        if (l.geste.row?.__mcWisch === l.geste) {
          karteRuhe(l.geste.row);
        }
      }
      raus.clear();
      for (const r of tree.querySelectorAll(":scope > .mc-wisch")) {
        r.remove();
      }
      delete win.__mcWischen;
    });
  }
}
