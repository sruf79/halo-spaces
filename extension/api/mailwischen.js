/* halo.spaces – Wischen auf Karten der Mailliste (Teil der Experiment-API mailCards).
 *
 * Zwei Finger waagerecht über eine Karte der Mailliste: die Karte folgt dem
 * Finger, daneben erscheint eine Fläche mit der Aktion (wie die Wischaktionen
 * in Apple Mail). Das Wischen ist die „Abfrage“: Heben der Finger bricht ab
 * (die Karte schnappt zurück). Die Aktion läuft erst, wenn die Schwelle
 * überschritten wird oder die Geste schnell ist („Schnipsen“). Wischt man über
 * die Mitte zurück, erscheint die Aktion der Gegenrichtung. Je Richtung
 * einstellbar: Archivieren, Löschen, Gelesen/Ungelesen, Stern oder nichts.
 *
 * Aufbau wie die übrigen Teile: implementation.js lädt diese Datei mit
 * loadPart() und hängt die Methoden der Klasse EnhancerMailwischen unverändert
 * an CardEnhancer.prototype an (this ist also weiter der CardEnhancer). Die
 * reinen Funktionen (wisch…) kennen weder Thunderbird noch das DOM und stehen
 * in tests/logik/wischen.test.mjs unter Test.
 *
 * Die Karte (.card-container) wird nur per transform verschoben. Die farbige
 * Fläche daneben ist ein eigenes, frei schwebendes Element (position: fixed
 * im Fenster, nicht in der Liste), das auf die Zeile gesetzt wird. So kann
 * Thunderbirds Liste sie nicht abschneiden und ihr Layout (Zeilenhöhe,
 * -breite) wird nicht berührt.
 *
 * Grenzen (bewusst klein gehalten):
 *  - nur die Kartenansicht (tr[is="thread-card"]); die Tabellenansicht bleibt wie sie ist
 *  - nur Trackpad (Rad-Ereignisse in Pixeln, deltaMode 0)
 *  - das Rad kennt kein „Finger losgelassen“: das Ende der Geste ist die Pause
 *    nach dem letzten Ereignis (WISCH_RUHE_MS); der Schwung nach dem Auslösen
 *    wird verschluckt, damit er nicht die nächste Karte mitnimmt
 *  - die Karte bewegt sich wie der gescrollte Inhalt, also mit dem Finger bei
 *    eingeschaltetem „Natürlich“-Scrollen (macOS)
 */

"use strict";

// Einstellungen (Auswahl je Richtung): archive, delete, read, star, none.
// „left“ ist die Karte, die nach links wandert (Fläche erscheint rechts), „right“ umgekehrt
const WISCH_LEFT_PREF = "extensions.mailcards.swipeLeft";
const WISCH_RIGHT_PREF = "extensions.mailcards.swipeRight";
const WISCH_AKTIONEN = ["archive", "delete", "read", "star", "none"];
const WISCH_LEFT_DEFAULT = "archive";
const WISCH_RIGHT_DEFAULT = "read";
// Anteil der Kartenbreite, ab dem die Aktion auslöst, und wie weit die Karte höchstens wandert
const WISCH_SCHWELLE = 0.4;
const WISCH_MAX = 0.6;
// Pause nach dem letzten Rad-Ereignis, die eine Geste beendet; nach dem Auslösen etwas länger (Schwung)
// (Das Trackpad sendet nichts, solange die Finger stillstehen; wer beim Wischen nachdenkt, soll nicht abgebrochen werden)
const WISCH_RUHE_MS = 450;
// Totzone um die Mitte (Pixel): kleiner als das zeigt die Karte keine Aktion (kein Flackern beim Zittern um die Mitte)
const WISCH_TOTZONE_PX = 8;
// Schnipsen: ab dieser Geschwindigkeit (Pixel je Millisekunde) und mindestens diesem Anteil der Breite gilt die Aktion als bestätigt
const WISCH_FLICK_V = 1.2;
const WISCH_FLICK_MIN = 0.12;
const WISCH_SCHWUNG_MS = 260;
// Wie lange die Pille „Rückgängig“ nach Archivieren/Löschen steht (Gmail: 5 s, Spark/Superhuman ähnlich)
const WISCH_UNDO_MS = 5000;
// Dauer des Herauswischens bzw. Zurückschnappens
const WISCH_ANIM_MS = 160;

// Einstellung lesen; unbekannte Werte fallen auf den Standard zurück
function wischAktion(wert, standard) {
  return WISCH_AKTIONEN.includes(wert) ? wert : standard;
}

// Gehört ein Rad-Ereignis zu einem waagerechten Wischen? Beginn: deutlich mehr
// waagerecht als senkrecht (sonst scrollt die Liste wie immer); laufend: nur
// solange es nicht überwiegend senkrecht wird
function wischZaehlt(dx, dy, laeuft) {
  const ax = Math.abs(dx);
  const ay = Math.abs(dy);
  return laeuft ? ax >= ay : ax >= 2 && ax > ay * 2;
}

// Neue Lage der Karte (Pixel, negativ = nach links). Die Karte folgt dem
// Scrollen (Rad deltaX > 0 = Inhalt nach links), wandert höchstens WISCH_MAX
// der Breite und gar nicht zu einer Seite ohne Aktion
function wischVersatz(x, dx, breite, aktionen) {
  let neu = x - dx;
  const grenze = breite * WISCH_MAX;
  neu = Math.max(-grenze, Math.min(grenze, neu));
  if ((neu < 0 && aktionen.left == "none") || (neu > 0 && aktionen.right == "none")) {
    return 0;
  }
  return neu;
}

// Welche Aktion zeigt die Karte? „left“/„right“ oder null (Totzone um die Mitte)
function wischSeite(x) {
  if (x <= -WISCH_TOTZONE_PX) {
    return "left";
  }
  return x >= WISCH_TOTZONE_PX ? "right" : null;
}

// Geschwindigkeit der Karte (Pixel je ms, negativ = nach links), geglättet,
// damit einzelne Ausreißer nicht als Schnipsen zählen
function wischGeschw(alt, dx, dt) {
  const neu = -dx / Math.max(dt, 4);
  return alt * 0.4 + neu * 0.6;
}

// Schnipsen: schnell genug, in dieselbe Richtung wie die Auslenkung und schon ein Stück weit
function wischFlick(x, v, breite) {
  if (!(breite > 0) || Math.abs(x) < breite * WISCH_FLICK_MIN || Math.abs(v) < WISCH_FLICK_V) {
    return null;
  }
  if (x < 0 && v < 0) {
    return "left";
  }
  return x > 0 && v > 0 ? "right" : null;
}

// Löst die Lage aus? „left“/„right“ (Richtung der Karte) oder null
function wischEntscheid(x, breite) {
  if (!(breite > 0)) {
    return null;
  }
  if (x <= -breite * WISCH_SCHWELLE) {
    return "left";
  }
  if (x >= breite * WISCH_SCHWELLE) {
    return "right";
  }
  return null;
}

// Fortschritt 0…1 bis zur Schwelle (für die Deckkraft der Fläche)
function wischFortschritt(x, breite) {
  return breite > 0 ? Math.min(1, Math.abs(x) / (breite * WISCH_SCHWELLE)) : 0;
}

// Beschriftung der Fläche (englischer Schlüssel für tr()); read und star
// zeigen, was der Wisch jetzt täte (alle gelesen → „als ungelesen“)
function wischText(aktion, alleGelesen, alleMitStern) {
  switch (aktion) {
    case "archive":
      return "Archive";
    case "delete":
      return "Delete";
    case "read":
      return alleGelesen ? "Mark as Unread" : "Mark as Read";
    case "star":
      return alleMitStern ? "Remove Star" : "Star";
    default:
      return "";
  }
}

// Farbe und Symbol je Aktion (Symbole 24×24, Linien wie Apple Mail)
const WISCH_FARBEN = { archive: "#34c759", delete: "#ff3b30", read: "#0a84ff", unread: "#0a84ff", star: "#ff9f0a" };
const WISCH_ICONS = {
  archive: "M3 4h18v4H3z M5 8v11h14V8 M10 12h4",
  delete: "M4 7h16 M9 7V4h6v3 M6 7l1 13h10l1-13 M10 11v6 M14 11v6",
  read: "M3 10l9-6 9 6v10H3z M3 10l9 6 9-6",
  unread: "M3 6h18v13H3z M3 6l9 7 9-7",
  star: "M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z",
};

// Welches Symbol gehört zur Beschriftung (englischer Schlüssel aus wischText)?
function wischIcon(text) {
  if (text == "Mark as Read") {
    return "read";
  }
  if (text == "Mark as Unread") {
    return "unread";
  }
  if (text == "Star" || text == "Remove Star") {
    return "star";
  }
  return text == "Delete" ? "delete" : "archive";
}

// Wie weit das Symbol zur Kartenkante gerutscht ist, 0…1: erste Hälfte des Wegs
// bis zur Schwelle bleibt es am Zeilenrand, in der zweiten Hälfte folgt es der
// Karte und sitzt beim Auslösen an ihrer Kante (Hinweis: gleich geht es los)
function wischRutsch(x, breite) {
  const t = breite * WISCH_SCHWELLE;
  if (!(t > 0)) {
    return 0;
  }
  return Math.max(0, Math.min(1, (Math.abs(x) - t * 0.5) / (t * 0.5)));
}

// Text der Pille nach der Aktion: [englischer Schlüssel, Werte für tr()]
function wischPilleText(aktion, anzahl, betreff) {
  const archiv = aktion == "archive";
  if (anzahl > 1) {
    return [archiv ? "{n} messages archived" : "{n} messages deleted", { n: anzahl }];
  }
  const b = (betreff || "").trim();
  if (!b) {
    return [archiv ? "Archived" : "Deleted", null];
  }
  return [archiv ? "Archived “{s}”" : "Deleted “{s}”", { s: b }];
}

// Geschätzte Breite von Symbol plus Beschriftung (Pixel)
function wischInhaltBreite(label) {
  return Math.max(26, label.length * 6.3);
}

// Abstand des Inhalts (Symbol + Text) zum Zeilenrand: 12 px in Ruhe, beim
// Rutschen bis an die Kartenkante (breite = sichtbare Streifenbreite)
function wischAbstand(breite, inhalt, rutsch) {
  return 12 + rutsch * Math.max(0, breite - 24 - inhalt);
}

const WISCH_CSS = `
#threadTree tr[is="thread-card"] .card-container[data-mc-wisch] { transform: translateX(var(--mc-wisch-x, 0px)); }
#threadTree tr[is="thread-card"] .card-container[data-mc-wisch="zurueck"],
#threadTree tr[is="thread-card"] .card-container[data-mc-wisch="raus"] { transition: transform ${WISCH_ANIM_MS}ms ease-out; }
@media (prefers-reduced-motion: reduce) {
  #threadTree tr[is="thread-card"] .card-container[data-mc-wisch] { transition: none !important; }
}
`;

class EnhancerMailwischen {
  // Alle Mails der Zeile; bei einer zugeklappten Konversation die ganze
  // Konversation (wie Apple Mail), sonst die eine Mail
  wischNachrichten(row) {
    try {
      const view = row.view;
      const index = row._index;
      if (row.classList.contains("children") && row.classList.contains("collapsed")) {
        const thread = view.getThreadContainingIndex(index);
        const hdrs = [];
        for (let i = 0; i < thread.numChildren; i++) {
          hdrs.push(thread.getChildHdrAt(i));
        }
        return hdrs.filter(h => h?.folder);
      }
      const hdr = view.getMsgHdrAt(index);
      return hdr?.folder ? [hdr] : [];
    } catch {
      return []; // gewollt: Zeile nicht mehr in der Ansicht
    }
  }

  // Führt die Aktion für die Mails aus; Rückgabe false, wenn nichts getan werden konnte
  wischAusfuehren(win, aktion, hdrs) {
    if (!hdrs.length) {
      return false;
    }
    const top = Services.wm.getMostRecentWindow("mail:3pane");
    const msgWindow = top?.msgWindow || win.msgWindow || null;
    const nachOrdner = () => {
      const map = new Map();
      for (const h of hdrs) {
        map.set(h.folder, [...(map.get(h.folder) || []), h]);
      }
      return map;
    };
    try {
      if (aktion == "archive") {
        // wie Thunderbirds „Archivieren“ (Archivordner, Ordnerstruktur und
        // Rückgängig kommen von dort)
        const { MessageArchiver } = ChromeUtils.importESModule("resource:///modules/MessageArchiver.sys.mjs");
        const archiver = new MessageArchiver();
        archiver.msgWindow = msgWindow;
        archiver.archiveMessages(hdrs);
      } else if (aktion == "delete") {
        // wie die Maus-Knöpfe in der Leseansicht (cardAction): Papierkorb, mit Rückgängig
        for (const [folder, list] of nachOrdner()) {
          folder.deleteMessages(list, msgWindow, false, false, null, true);
        }
      } else if (aktion == "read") {
        const gelesen = hdrs.every(h => h.isRead);
        for (const [folder, list] of nachOrdner()) {
          folder.markMessagesRead(list, !gelesen);
        }
      } else if (aktion == "star") {
        const stern = hdrs.every(h => h.isFlagged);
        for (const [folder, list] of nachOrdner()) {
          folder.markMessagesFlagged(list, !stern);
        }
      } else {
        return false;
      }
      return true;
    } catch (e) {
      log("swipe action error", aktion, e);
      return false;
    }
  }

  // Alle Ordner, in denen eine Mail nach der Aktion liegen kann: Archiv bzw.
  // Papierkorb samt Unterordnern (das Archiv legt Jahres-/Monatsordner an)
  wischZiele(aktion) {
    const flag = aktion == "archive" ? Ci.nsMsgFolderFlags.Archive : Ci.nsMsgFolderFlags.Trash;
    const ziele = new Set();
    for (const f of MailServices.accounts.allFolders) {
      if (f.getFlag(flag)) {
        ziele.add(f);
        for (const d of f.descendants) {
          ziele.add(d);
        }
      }
    }
    return [...ziele];
  }

  // Schiebt die gemerkten Mails (merk: [{ id, ordner, fertig }]) aus Archiv bzw.
  // Papierkorb in ihren Ursprungsordner zurück; gefundene werden als fertig
  // markiert. Rückgabe: wie viele noch nicht gefunden wurden (Verschieben läuft
  // asynchron, die Mail kann gerade erst ankommen)
  wischZurueck(aktion, merk) {
    const ziele = this.wischZiele(aktion);
    const gruppen = new Map();
    let offen = 0;
    for (const m of merk) {
      if (m.fertig) {
        continue;
      }
      let fund = null;
      for (const z of ziele) {
        if (z != m.ordner && m.id) {
          fund = z.msgDatabase?.getMsgHdrForMessageID(m.id) || null;
        }
        if (fund) {
          break;
        }
      }
      if (!fund) {
        offen++;
        continue;
      }
      m.fertig = true;
      const key = `${fund.folder.URI}>${m.ordner.URI}`;
      if (!gruppen.has(key)) {
        gruppen.set(key, { src: fund.folder, dest: m.ordner, hdrs: [] });
      }
      gruppen.get(key).hdrs.push(fund);
    }
    for (const { src, dest, hdrs } of gruppen.values()) {
      MailServices.copy.copyMessages(src, hdrs, dest, true, null, null, false);
    }
    return offen;
  }

  // mit ein paar Wiederholungen, falls das Archivieren/Löschen noch läuft
  wischRueckgaengig(win, aktion, merk, versuch) {
    let offen = 0;
    try {
      offen = this.wischZurueck(aktion, merk);
    } catch (e) {
      log("swipe undo error", e);
      return;
    }
    if (offen && versuch < 3) {
      win.setTimeout(() => this.wischRueckgaengig(win, aktion, merk, versuch + 1), 800);
    } else if (offen) {
      log("swipe undo: messages not found", offen);
    }
  }

  // Pille unten mittig im Hauptfenster: was passiert ist und „Rückgängig“, mit
  // schrumpfendem Balken als Countdown. Eine neue Pille ersetzt die alte.
  // Rückgängig macht genau diese Aktion rückgängig (nicht „die letzte“ wie ⌘Z):
  // vor der Aktion wurde gemerkt, welche Mails aus welchem Ordner kamen (merk),
  // die Gegenaktion holt sie aus Archiv bzw. Papierkorb dorthin zurück
  wischPille(win, aktion, hdrs, merk) {
    const top = Services.wm.getMostRecentWindow("mail:3pane") || win.top;
    const d = top.document;
    const X = "http://www.w3.org/1999/xhtml";
    const weg = () => {
      const alt = d.getElementById("mcUndoMove");
      if (alt) {
        top.clearTimeout(alt.__zeit);
        alt.remove();
      }
    };
    weg();
    const betreff = hdrs.length == 1 ? hdrs[0].mime2DecodedSubject || hdrs[0].subject : "";
    const [key, vars] = wischPilleText(aktion, hdrs.length, betreff);
    const bar = d.createElementNS(X, "div");
    bar.id = "mcUndoMove";
    bar.setAttribute("role", "status");
    bar.style.setProperty("--mc-um-dauer", `${WISCH_UNDO_MS}ms`);
    const text = d.createElementNS(X, "span");
    text.className = "mc-us-text";
    text.textContent = tr(key, vars);
    const knopf = d.createElementNS(X, "button");
    knopf.className = "mc-us-undo";
    knopf.textContent = tr("Undo");
    knopf.onclick = () => {
      weg();
      this.wischRueckgaengig(win, aktion, merk, 0);
    };
    bar.append(text, knopf);
    d.documentElement.append(bar);
    bar.__zeit = top.setTimeout(weg, WISCH_UNDO_MS);
    this.addWinRestorer(win, weg);
  }

  hookSwipe(win) {
    const tree = win.threadTree;
    if (!tree || tree.__mcWischen) {
      return;
    }
    tree.__mcWischen = true;
    // laufende Geste: { row, karte, breite, x, v, zeit, aktionen, seite, hdrs, nachlauf, fertig }
    let g = null;
    let ruhe = 0;

    const lesen = () => ({
      left: wischAktion(Services.prefs.getStringPref(WISCH_LEFT_PREF, WISCH_LEFT_DEFAULT), WISCH_LEFT_DEFAULT),
      right: wischAktion(Services.prefs.getStringPref(WISCH_RIGHT_PREF, WISCH_RIGHT_DEFAULT), WISCH_RIGHT_DEFAULT),
    });
    // schwebende Fläche: ein Element je Fenster, bei Bedarf angelegt. Symbol und
    // Beschriftung sind echte Elemente (ein bei jeder Bewegung neu erzeugtes
    // Bild lädt asynchron und ließ die Schrift flackern); sie werden nur verschoben
    let flaeche = null;
    let inhalt = null;
    let symbol = null;
    let beschriftung = null;
    const flaecheHolen = () => {
      if (!flaeche) {
        const doc = win.document;
        const X = "http://www.w3.org/1999/xhtml";
        const S = "http://www.w3.org/2000/svg";
        flaeche = doc.createElementNS(X, "div");
        flaeche.style.cssText = "position: fixed; display: none; pointer-events: none; z-index: 5; overflow: hidden;";
        inhalt = doc.createElementNS(X, "div");
        inhalt.style.cssText = "position: absolute; top: 50%; transform: translateY(-50%); display: flex; flex-direction: column; align-items: center; gap: 2px; " +
          "color: #fff; font: 600 11px -apple-system, system-ui, sans-serif; white-space: nowrap;";
        const svg = doc.createElementNS(S, "svg");
        svg.setAttribute("width", "24");
        svg.setAttribute("height", "24");
        svg.setAttribute("viewBox", "0 0 24 24");
        symbol = doc.createElementNS(S, "path");
        for (const [k, v] of [["fill", "none"], ["stroke", "#fff"], ["stroke-width", "2"], ["stroke-linecap", "round"], ["stroke-linejoin", "round"]]) {
          symbol.setAttribute(k, v);
        }
        svg.append(symbol);
        beschriftung = doc.createElementNS(X, "div");
        inhalt.append(svg, beschriftung);
        flaeche.append(inhalt);
        (doc.body || doc.documentElement).append(flaeche);
      }
      return flaeche;
    };
    const flaecheWeg = () => {
      if (flaeche) {
        flaeche.style.display = "none";
        flaeche.style.transition = "none";
      }
    };
    const aufraeumen = geste => {
      const { karte } = geste;
      geste.fertig = true;
      // eine neuere Geste auf derselben Karte gehört ihr: nicht abräumen
      if (karte.__mcWisch && karte.__mcWisch !== geste) {
        return;
      }
      karte.__mcWisch = null;
      karte.removeAttribute("data-mc-wisch");
      flaecheWeg();
      karte.style.removeProperty("--mc-wisch-x");
    };
    const zeigen = geste => {
      const { karte, row } = geste;
      karte.style.setProperty("--mc-wisch-x", `${geste.x}px`);
      const seite = wischSeite(geste.x);
      geste.seite = seite;
      if (!seite) {
        flaecheWeg();
        return;
      }
      const hdrs = geste.hdrs;
      const key = wischText(geste.aktionen[seite], hdrs.length && hdrs.every(h => h.isRead), hdrs.length && hdrs.every(h => h.isFlagged));
      // Streifen = freigelegter Teil plus der Rand neben der Karte (8 px)
      const breite = Math.abs(geste.x) + 8;
      const label = tr(key);
      const r = row.getBoundingClientRect();
      const k = karte.getBoundingClientRect();
      const f = flaecheHolen();
      const st = f.style;
      st.transition = "none";
      st.display = "block";
      st.top = `${k.top}px`;
      st.height = `${k.height}px`;
      st.width = `${breite}px`;
      st.left = `${seite == "left" ? r.right - breite : r.left}px`;
      st.backgroundColor = WISCH_FARBEN[wischIcon(key)];
      // Inhalt nur bei Änderung neu setzen, sonst nur verschieben
      if (f.__key != key) {
        f.__key = key;
        symbol.setAttribute("d", WISCH_ICONS[wischIcon(key)]);
        beschriftung.textContent = label;
      }
      const d = `${wischAbstand(breite, wischInhaltBreite(label), wischRutsch(geste.x, geste.breite))}px`;
      inhalt.style.left = seite == "right" ? d : "auto";
      inhalt.style.right = seite == "left" ? d : "auto";
      geste.flaecheR = r;
    };
    const beginnen = (row, aktionen) => {
      const karte = row.querySelector(".card-container");
      if (!karte) {
        return null;
      }
      karte.setAttribute("data-mc-wisch", "zieht");
      const geste = { row, karte, breite: karte.getBoundingClientRect().width, hoehe: karte.getBoundingClientRect().height, x: 0, v: 0, zeit: 0, aktionen, seite: null, hdrs: this.wischNachrichten(row), nachlauf: false, fertig: false };
      karte.__mcWisch = geste;
      return geste;
    };
    const zurueck = geste => {
      geste.karte.setAttribute("data-mc-wisch", "zurueck");
      geste.karte.style.setProperty("--mc-wisch-x", "0px");
      if (flaeche && flaeche.style.display != "none" && geste.seite) {
        // Fläche schrumpft mit der Karte auf den Rand zurück
        const st = flaeche.style;
        st.transition = `width ${WISCH_ANIM_MS}ms ease-out, left ${WISCH_ANIM_MS}ms ease-out`;
        st.width = "8px";
        st.left = `${geste.seite == "left" ? geste.flaecheR.right - 8 : geste.flaecheR.left}px`;
      }
      win.setTimeout(() => aufraeumen(geste), WISCH_ANIM_MS + 40);
    };
    const ausloesen = (geste, seite) => {
      geste.nachlauf = true;
      const aktion = geste.aktionen[seite];
      geste.karte.setAttribute("data-mc-wisch", "raus");
      if (flaeche && geste.flaecheR) {
        // Fläche wächst mit der herausfliegenden Karte über die ganze Zeile
        const st = flaeche.style;
        st.transition = `width ${WISCH_ANIM_MS}ms ease-out, left ${WISCH_ANIM_MS}ms ease-out`;
        st.width = `${geste.flaecheR.width}px`;
        st.left = `${geste.flaecheR.left}px`;
      }
      geste.karte.style.setProperty("--mc-wisch-x", `${seite == "left" ? -geste.breite : geste.breite}px`);
      win.setTimeout(() => {
        // erst jetzt tun: die Zeile wird danach von Thunderbird neu verwendet
        const hdrs = this.wischNachrichten(geste.row);
        // vor der Aktion merken, was woher kam (danach sind die Köpfe veraltet)
        const merk = hdrs.map(h => ({ id: h.messageId, ordner: h.folder, fertig: false }));
        const ok = this.wischAusfuehren(win, aktion, hdrs);
        if (ok && (aktion == "archive" || aktion == "delete")) {
          this.wischPille(win, aktion, hdrs, merk);
          aufraeumen(geste);
        } else {
          zurueck(geste); // Gelesen/Stern: Karte bleibt, nur die Aktion tat etwas
        }
      }, WISCH_ANIM_MS);
    };
    const warten = ms => {
      win.clearTimeout(ruhe);
      ruhe = win.setTimeout(ende, ms);
    };
    const ende = () => {
      if (!g) {
        return;
      }
      if (g.nachlauf) {
        if (g.fertig) {
          g = null;
        } else {
          warten(80); // Aktion läuft noch
        }
        return;
      }
      // Finger gehoben (keine Ereignisse mehr), Schwelle nicht erreicht: abbrechen
      zurueck(g);
      g = null;
    };

    const onWheel = event => {
      // Pinch (ctrlKey) und Mausrad (deltaMode ≠ 0) gehören Thunderbird
      if (event.ctrlKey || event.deltaMode != 0) {
        return;
      }
      if (g?.nachlauf) {
        // Schwung nach dem Auslösen: nicht an die nächste Karte weitergeben
        event.preventDefault();
        warten(WISCH_SCHWUNG_MS);
        return;
      }
      if (!g) {
        const row = event.target?.closest?.('tr[is="thread-card"]');
        if (!row || (row.dataset.properties || "").split(" ").includes("dummy")) {
          return;
        }
        if (!wischZaehlt(event.deltaX, event.deltaY, false)) {
          return;
        }
        const aktionen = lesen();
        if (aktionen.left == "none" && aktionen.right == "none") {
          return;
        }
        g = beginnen(row, aktionen);
        if (!g) {
          return;
        }
        g.zeit = event.timeStamp;
      } else if (!wischZaehlt(event.deltaX, event.deltaY, true)) {
        // wieder überwiegend senkrecht: Karte zurück, Liste scrollt wie immer
        win.clearTimeout(ruhe);
        zurueck(g);
        g = null;
        return;
      }
      event.preventDefault();
      g.v = wischGeschw(g.v, event.deltaX, event.timeStamp - g.zeit);
      g.zeit = event.timeStamp;
      g.x = wischVersatz(g.x, event.deltaX, g.breite, g.aktionen);
      zeigen(g);
      const seite = wischEntscheid(g.x, g.breite) || wischFlick(g.x, g.v, g.breite);
      if (seite && g.aktionen[seite] != "none") {
        ausloesen(g, seite);
        warten(WISCH_SCHWUNG_MS);
        return;
      }
      warten(WISCH_RUHE_MS);
    };

    tree.addEventListener("wheel", onWheel, { capture: true, passive: false });
    this.addWinRestorer(win, () => {
      tree.removeEventListener("wheel", onWheel, { capture: true });
      win.clearTimeout(ruhe);
      if (g) {
        aufraeumen(g);
        g = null;
      }
      flaeche?.remove();
      flaeche = inhalt = symbol = beschriftung = null;
      tree.__mcWischen = false;
    });
  }
}
