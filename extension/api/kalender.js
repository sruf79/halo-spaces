/* halo.spaces – Kalender-Hilfen (Teil der Experiment-API mailCards).
 *
 * Lädt implementation.js an der alten Stelle in dieselbe Umgebung (gemeinsamer
 * globaler Bereich der Experiment-API): Mehrwochen-Ansicht (hookMultiweekScroll,
 * hookMultiweekBuffer), Termin-Dialog (appleEventLayout, Zeit- und Datumsfelder),
 * Kalender-Emoji (emojiFor) und Schnellfenster-Erkennung (parseNatural) stehen
 * danach dort direkt zur Verfügung. Zur Ladezeit nur Namen nutzen, die vorher
 * schon da sind; Namen aus implementation.js (tr, log …) erst zur Laufzeit.
 * Reihe „Code: implementation.js in Module zerlegen“ 5/8.
 */

// Mehrwochen-Ansicht stufenlos scrollen wie Apple Kalender – Reihe in
// fünf Schritten (2/6 bis 6/6); seit 6/6 immer an (vorher nur mit
// extensions.mailcards.multiweekScroll bzw. …multiweekMomentum, beim Start
// aus dem Profil entfernt). Schritt 2: Unterbau. Die Ansicht lädt
// Puffer-Wochen vor und nach dem sichtbaren Teil mit (Termine darin sind schon
// geladen), die Zeilen dazu liegen außerhalb. Wochenzahl
// (calendar.weeks.inview), Überschrift, Pfeile, „Heute“ und Zoom richten sich
// nach dem sichtbaren Teil
const MULTIWEEK_OLD_PREFS = ["extensions.mailcards.multiweekScroll", "extensions.mailcards.multiweekMomentum"];
// Schritt 5/6: Schwung nach einem Wischer am Trackpad: die Ansicht läuft mit
// der zuletzt gemessenen Geschwindigkeit aus und kommt genau auf einer
// Wochengrenze zur Ruhe
// Abklingzeit des Schwungs in ms (zurückgelegt wird etwa Geschwindigkeit * Zeit)
const MULTIWEEK_MOMENTUM_MS = 325;
// je Seite zwölf Wochen Vorrat (erst zwei, dann sechs): beim Scrollen wird
// erst neu aufgebaut, wenn er fast aufgebraucht ist, nach dem Einrasten nur,
// wenn über die Hälfte verbraucht ist – und dann im Leerlauf (Rückmeldung
// 6.11.2026: zu oft nachgeladen, das störte das Scrollen). Mehr Vorrat macht
// jeden Neuaufbau teurer (rund 30 ms bei zwölf Wochen, daher Standbild und
// Neuaufbau in zwei Bildern)
const MULTIWEEK_BUFFER_WEEKS = 12;
// Nacharbeit (9.11.2026, „nach einiger Zeit ruckelt es“): Thunderbird holt bei
// jedem Neuaufbau alle Termine der geladenen Wochen neu und trug sie in einem
// Stück ein – mit vielen Terminen ein langer Halt mitten im Scrollen, und die
// Suche nach dem Tag lief je Termin und Tag über alle Tageszellen. Jetzt: Tag
// über eine Tabelle, Termine der sichtbaren Wochen (eine Woche Rand) sofort,
// die übrigen in Häppchen von höchstens MULTIWEEK_SLICE_MS je Bild, die
// nächstgelegenen zuerst. Unter MULTIWEEK_DEFER_MIN Terminen alles auf einmal
const MULTIWEEK_DEFER_MIN = 60;
const MULTIWEEK_SLICE_MS = 4;
// CI-Rot 22. und 24.11.2026 (Mac): das Bild nach jedem Neuaufbau beim Scrollen
// trug alle Termine der sichtbaren Wochen in einem Stück ein (20–28 ms Eintragen,
// 50–74 ms Bildzeit). Unter dem Standbild sieht man die Tage ohnehin nicht: dort
// kommen auch die sichtbaren Wochen in Häppchen von MULTIWEEK_MASK_SLICE_MS je
// Bild (vorne in der Warteschlange), das Standbild geht erst, wenn sie stehen;
// sofort nur, was unter dem wandernden Standbild schon hervorkommt (nicht unter
// Windows, dort bleibt es beim Eintragen in einem Stück)
const MULTIWEEK_MASK_SLICE_MS = 8;
// Rückmeldung 17.11.2026 („das nachladen dauert noch immer zu lange, wenn man
// ein paar monate in die vergangenheit scrollt“): Thunderbird leert bei jedem
// Neuaufbau alle Tage und fragt die Kalender für den ganzen geladenen Bereich
// neu ab; die neuen Puffer-Wochen blieben leer, bis die Abfrage zurück war (das
// frühere Vorab-Abfragen warf die Ergebnisse weg – der Kalender selbst merkt
// sich keine Vorkommen). Jetzt: Vorkommen je Kalender für ein Jahr vor und
// nach dem geladenen Bereich im Speicher (im Leerlauf beim Betreten des
// Kalenders, neu um die Ansicht, wenn weniger als ein halbes Jahr Vorrat
// bleibt, je Kalender verworfen bei jeder Änderung); jeder Neuaufbau trägt
// sie sofort ein, Thunderbirds eigene Abfrage bestätigt sie danach (Doppelte
// übersprungen, nicht bestätigte entfernt)
const MULTIWEEK_PRELOAD_WEEKS = 52;
const MULTIWEEK_PRELOAD_MARGIN_WEEKS = 26;
// Schritt 4/6: Monat als Zahl (Jahr * 12 + Monat) und sein Name wie in der
// Überschrift von Apple Kalender („December 2026“)
const monthKey = (year, month) => year * 12 + month;
function monthTitle(key) {
  try {
    const locale = Services.locale.appLocalesAsBCP47[0];
    return new Intl.DateTimeFormat(locale, { month: "long", year: "numeric" })
      .format(new Date(Math.floor(key / 12), key % 12, 1));
  } catch {
    return "";
  }
}
// Mausrad mit Rasten: jede Raste setzt ein Ziel, das Raster gleitet hin (designer 25.12.2026; vorher sprang es je Raste
// in einem einzigen Bild). Kritisch gedämpfte Feder: sanfter Anlauf, kein Überschwingen, nach rund 0,2 s zu 95 % da
const MULTIWEEK_WHEEL_LINE = 18; // eine Zeile in Pixeln: etwa eine Textzeile
const MULTIWEEK_WHEEL_OMEGA = 25; // je Sekunde
// Weg einer Raste in Pixeln. Windows meldet je Raste die doppelte Zeilenzahl (Vorgabe 6 statt 3): dort zählt eine Zeile
// halb, die in Windows eingestellte Zeilenzahl wirkt weiter
function wheelNotch(deltaY, page, rowH) {
  const line = Services.appinfo.OS == "WINNT" ? MULTIWEEK_WHEEL_LINE / 2 : MULTIWEEK_WHEEL_LINE;
  return deltaY * (page ? rowH : line);
}
// Feder nach dt Sekunden, genau gerechnet (60 und 120 Bilder je Sekunde ergeben dieselbe Bewegung): rest = Weg bis zum
// Ziel, v = Geschwindigkeit in Pixeln je Sekunde
function wheelSpring(rest, v, dt) {
  const w = MULTIWEEK_WHEEL_OMEGA, c = w * rest - v, e = Math.exp(-w * dt);
  return { rest: (rest + c * dt) * e, v: (v + w * c * dt) * e };
}
// Um so viele Tage muss der gewählte Tag weiter, damit er in einer der weeks sichtbaren Wochen ab first liegt: 0, wenn er
// es schon tut, sonst derselbe Wochentag in der obersten
function dayIntoView(day, first, weeks) {
  const utc = d => Date.UTC(d.year, d.month, d.day);
  const row = Math.floor((utc(day) - utc(first)) / 6048e5);
  return row < 0 || row >= weeks ? -7 * row || 0 : 0;
}
// Schritt 3/6: pixelgenau scrollen wie Apple Kalender (Mausrad und Trackpad
// gleich), nach dem Scrollen weich auf die nächstgelegene ganze Woche
// einrasten. Schwung erst in 5/6. Nacharbeit nach Rückmeldung (5.11.2026,
// 120-Hz-Display: langsam, Termine kamen zu spät, Flackern beim Einrasten):
// - Bewegungen gesammelt und einmal je Bild angewandt, nur als transform am
//   Raster (vorher zwei CSS-Variablen an der ganzen Ansicht je Ereignis →
//   Neuberechnung aller Tageszellen) und mit gemerkter Wochenhöhe
// - neu aufgebaut (Thunderbird zeichnet dabei alle Tage neu und holt die
//   Termine) nur in Ruhe nach dem Einrasten oder kurz vor dem Ende des
//   Vorrats – und dann hinter einem Standbild der Ansicht, bis die Termine
//   wieder stehen
// - Termine um die Ansicht beim Öffnen vorab abgefragt (wärmt die Kalender)
// Zweite Nacharbeit (6.11.2026, „zu oft nachgeladen“): Einrasten baut nicht
// mehr neu auf, es setzt nur den sichtbaren Bereich (Überschrift, Pfeile,
// gewählter Tag) auf die eingerastete Woche; neu aufgebaut wird erst, wenn
// über die Hälfte des Vorrats verbraucht ist, im Leerlauf. Termine werden
// schon kurz nach dem Start von Thunderbird für ein halbes Jahr vorab abgefragt
function hookMultiweekScroll(mv, win, B) {
  // pos: Verschiebung gegen den geladenen Bereich; moved: alles, was seit
  // dem Öffnen um ganze Wochen weitergerückt wurde (für das Standbild)
  let pos = 0, moved = 0, idle = 0, anim = 0, frame = 0, rowCache = 0, mask = null, wheelAt = -1e9;
  // vis: um so viele Wochen ist der sichtbare Bereich gegen den geladenen
  // (Mitte) schon weitergerückt, ohne Neuaufbau; later: Neuaufbau im Leerlauf
  let vis = 0, later = 0, shifting = false, pending = 0;
  // Schritt 4/6: oberste sichtbare Woche (gegen den geladenen Bereich), ihr
  // Monat, erster geladener Tag und die Tage des Rasters
  let topRow = NaN, topKey = -1, rowBase = null, boxes = [];
  // Monat, den der Kopf zuletzt zeigte (bleibt über einen Neuaufbau)
  let shownKey = -1;
  // Zahl der Neuaufbauten durch das Scrollen (für die Prüfung)
  mv.__mcScrollShifts = 0;
  // Höhe einer Woche aus dem Platz, den die Ansicht hat (nicht aus ihrem
  // Inhalt – das Raster ist mit den Puffer-Wochen höher als sichtbar);
  // gemessen bei Größenänderung, nicht bei jeder Bewegung
  // Verborgen (Kalender-Tab hinten, Neuaufbau im Verborgenen) hat die Ansicht keinen Platz: dann die zuletzt
  // gemessene Höhe behalten – sonst stand beim Öffnen aus der Mail bis zur nächsten Messung das ganze geladene Raster
  // in 20 px hohen Zeilen
  let goodRow = 0;
  const measure = () => {
    const headH = mv.querySelector("calendar-day-label")?.getBoundingClientRect().height || 0;
    const weeks = mv.weeksInView || 4;
    const h = (mv.clientHeight - headH) / weeks;
    rowCache = h < 20 && goodRow ? goodRow : Math.max(20, h);
    if (h >= 20) {
      goodRow = rowCache;
    }
    mv.style.setProperty("--mc-mw-row", `${rowCache.toFixed(2)}px`);
    return rowCache;
  };
  const rowH = () => rowCache || measure();
  const active = () => !!mv.__mcVisible && mv.isVisible?.();
  const table = () => mv.querySelector(".monthtable");
  // Puffer-Wochen parken: Solange sich die Breite der Ansicht ändert (Seitenleiste oder Heute-Fenster gleitet,
  // Trennlinie, Fenstergröße), bricht jeder Bildwechsel alle Tage neu um – auch die Puffer-Wochen über und unter dem
  // sichtbaren Bereich (bei 5 sichtbaren Wochen 147 von 196 Tagen). Gemessen (Mac mini, 6 Termine je Tag, 120 Bilder
  // je Sekunde, Seitenleiste ein-/ausblenden): 10 ms Arbeit je Bild statt 5 ms in der Monatsansicht, kein Bild kam
  // rechtzeitig; ohne den Inhalt der Puffer-Tage 6 ms. Der Inhalt der Tage außerhalb des Bildes (eine Woche Rand)
  // kommt deshalb solange aus dem Aufbau (mc-mw-park, spaces.css); die Tage selbst behalten Platz und Lage. Zurück
  // vor jeder Bewegung des Rasters (Scrollen, Einrasten, Neuaufbau) und 300 ms nach der letzten Änderung der Breite
  let parked = false, parkTimer = 0, lastWidth = 0, lastHeight = 0;
  const unpark = () => {
    win.clearTimeout(parkTimer);
    parkTimer = 0;
    if (!parked) {
      return;
    }
    parked = false;
    for (const box of mv.querySelectorAll("calendar-month-day-box[mc-mw-park]")) {
      box.removeAttribute("mc-mw-park");
    }
  };
  const park = () => {
    if (!active() || !mv.hasAttribute("mc-mw-scroll") || anim || pending || shifting || mask) {
      return;
    }
    win.clearTimeout(parkTimer);
    parkTimer = win.setTimeout(unpark, 300);
    if (parked) {
      return;
    }
    const v = mv.getBoundingClientRect(), h = rowH();
    if (!v.height) {
      return;
    }
    parked = true;
    // (erst alle messen, dann schreiben: ein Aufbau statt einer je Tag)
    const out = [...mv.querySelectorAll("calendar-month-day-box")].filter(box => {
      const r = box.getBoundingClientRect();
      return r.bottom < v.top - h || r.top > v.bottom + h;
    });
    for (const box of out) {
      box.setAttribute("mc-mw-park", "");
    }
  };
  // Monat oben (Schritt 4/6): der Monat des letzten Tags der obersten
  // sichtbaren Woche – die Woche mit dem 1. löst den vorigen Monat ab,
  // sobald sie oben ankommt. Überschrift und
  // Ausgrauen der Tage anderer Monate folgen (nur bei einem Wechsel)
  const track = () => {
    if (!rowBase) {
      return;
    }
    const r = B + Math.floor(pos / rowH() + 1e-3);
    if (r == topRow) {
      return;
    }
    topRow = r;
    const d = new Date(rowBase.getFullYear(), rowBase.getMonth(), rowBase.getDate() + 7 * r + 6);
    const key = monthKey(d.getFullYear(), d.getMonth());
    if (key == topKey) {
      return;
    }
    topKey = key;
    mv.__mcTopMonth = key;
    for (const box of boxes) {
      box.toggleAttribute("mc-other", box.__mcKey >= 0 && box.__mcKey != key);
    }
    const changed = key != shownKey, before = shownKey;
    shownKey = key;
    // TRcqo (designer 24.12.2026): der große Name dieses Monats im Raster
    // blendet aus, sobald der Kopf ihn zeigt (rückwärts wieder ein), samt den
    // Tageszahlen darunter – beim Scrollen in 0,15 s wie der Kopf
    if (changed && mv.hasAttribute("mc-mw-moving")) {
      mv.setAttribute("mc-mw-fast", "");
    }
    for (const label of table()?.querySelectorAll(".mc-mw-monthlabel") || []) {
      const top = label.__mcKey == key;
      label.toggleAttribute("mc-mw-top", top);
      for (const box of label.__mcUnder || []) {
        box.toggleAttribute("mc-mw-top", top);
      }
    }
    if (mv.isVisible?.()) {
      const el = mv.ownerDocument.getElementById("intervalDescription");
      if (el) {
        if (changed && mv.hasAttribute("mc-mw-moving")) {
          fadeTitle(el, before);
        }
        el.textContent = monthTitle(key);
      }
    }
  };
  // Kopf beim Scrollen in 0,15 s überblenden (designer 24.12.2026, Rückfall
  // aus Antwort 5): der alte Titel liegt als Abbild darüber und blendet aus,
  // der neue blendet ein. Pfeile, „Today“, Tastatur: sofort (Antwort 7);
  // „Bewegung reduzieren“: ohne Blende (Antwort 8)
  let ghost = null, titleAt = null;
  // Name aus Monat und dünner Jahreszahl wie im Kopf (hookTitle)
  const fillTitle = (el, key) => {
    const title = monthTitle(key), m = title.match(/^(.*\S)(\s+)(\d{4})\s*$/s);
    if (!m) {
      el.textContent = title;
      return;
    }
    const year = mv.ownerDocument.createElementNS("http://www.w3.org/1999/xhtml", "span");
    year.className = "mc-year";
    year.textContent = m[3];
    el.append(m[1] + m[2], year);
  };
  // Lage und Schrift des Titels, einmal bei Beginn der Bewegung (beim Wechsel
  // selbst nicht messen: er kann in das Bild eines Neuaufbaus fallen)
  const measureTitle = () => {
    titleAt = null;
    const el = mv.ownerDocument.getElementById("intervalDescription");
    const head = el?.closest("#calendarViewHeader");
    const r = el?.getBoundingClientRect();
    if (!head || !r.width) {
      return;
    }
    const hr = head.getBoundingClientRect(), cs = win.getComputedStyle(el), style = {};
    for (const k of ["fontFamily", "fontSize", "fontWeight", "letterSpacing", "lineHeight", "color", "paddingTop", "paddingInlineStart"]) {
      style[k] = cs[k];
    }
    style.left = `${r.left - hr.left}px`;
    style.top = `${r.top - hr.top}px`;
    style.width = `${r.width}px`;
    style.height = `${r.height}px`;
    titleAt = { head, style };
  };
  const fadeTitle = (el, before) => {
    ghost?.remove();
    ghost = null;
    const ms = motionMs(150);
    if (ms <= 1 || !titleAt || !(before >= 0)) {
      return;
    }
    try {
      const g = mv.ownerDocument.createElementNS("http://www.w3.org/1999/xhtml", "div");
      g.className = "mc-title-ghost";
      g.setAttribute("aria-hidden", "true");
      fillTitle(g, before);
      Object.assign(g.style, titleAt.style);
      // (nicht neben den Titel: dessen Elternteil hat keinen eigenen Kasten, display: contents)
      titleAt.head.append(g);
      ghost = g;
      const opt = { duration: ms, easing: "linear" };
      g.animate([{ opacity: 1 }, { opacity: 0 }], { ...opt, fill: "forwards" }).finished.then(() => {
        g.remove();
        if (ghost == g) {
          ghost = null;
        }
      }, () => g.remove());
      el.animate([{ opacity: 0 }, { opacity: 1 }], opt);
    } catch (e) {
      log("multiweek title fade error", String(e).slice(0, 120));
    }
  };
  // Name im Raster nur beim Scrollen (TRcqo, Antworten 1 und 2 vom 23.12.2026):
  // ein mit der Bewegung (0,3 s, spaces.css), aus 0,2 s nach dem Stillstand
  // (auch das Einrasten ist fertig), dann 0,3 s; beginnt vorher eine neue
  // Bewegung, bleibt er stehen. Ein Attribut an der Ansicht, nicht je Name.
  // Neuaufbau im Leerlauf erst nach dem Ausblenden (sonst stünde der halb
  // ausgeblendete Name im Standbild)
  let hideTimer = 0, underFrame = 0;
  // Tageszahlen unter dem Namen blenden gegengleich aus: bestimmt bei Beginn
  // der Bewegung, nicht je Bild und nicht beim Aufbau (dort fehlen beim Öffnen
  // noch mc-mw-scroll und damit Größe und Lage des Namens; auch eine geänderte
  // Breite zählt so mit). Erst alles messen, dann schreiben
  const markUnder = () => {
    underFrame = 0;
    const labels = [...(table()?.querySelectorAll(".mc-mw-monthlabel") || [])];
    const hits = labels.map(label => {
      const lr = label.getBoundingClientRect();
      return !lr.width ? [] : [...(label.__mcRow?.querySelectorAll("calendar-month-day-box") || [])].filter(box => {
        const r = box.querySelector(".calendar-month-day-label")?.getBoundingClientRect();
        return r && r.width && r.right > lr.left && r.left < lr.right;
      });
    });
    const all = new Set(hits.flat());
    for (const box of boxes) {
      if (!all.has(box)) {
        box.removeAttribute("mc-mw-under");
        box.removeAttribute("mc-mw-top");
      }
    }
    labels.forEach((label, i) => {
      label.__mcUnder = hits[i];
      for (const box of hits[i]) {
        box.setAttribute("mc-mw-under", "");
        box.toggleAttribute("mc-mw-top", label.hasAttribute("mc-mw-top"));
      }
    });
  };
  const moving = () => {
    win.clearTimeout(hideTimer);
    hideTimer = 0;
    if (!mv.hasAttribute("mc-mw-moving")) {
      markUnder();
      measureTitle();
      mv.removeAttribute("mc-mw-fast");
      mv.setAttribute("mc-mw-moving", "");
    }
  };
  const calm = () => {
    win.clearTimeout(hideTimer);
    if (!mv.hasAttribute("mc-mw-moving")) {
      hideTimer = 0;
      refill();
      return;
    }
    hideTimer = win.setTimeout(() => {
      mv.removeAttribute("mc-mw-fast");
      mv.removeAttribute("mc-mw-moving");
      hideTimer = win.setTimeout(() => {
        hideTimer = 0;
        refill();
      }, motionMs(300));
    }, 200);
  };
  const still = () => {
    win.clearTimeout(hideTimer);
    hideTimer = 0;
    mv.removeAttribute("mc-mw-fast");
    mv.removeAttribute("mc-mw-moving");
  };
  // Monatsnamen (Schritt 4/6, seit TRcqo groß und nur beim Scrollen): in der
  // Woche mit einem Monatsersten; sie liegen im Raster und wandern mit ihm,
  // ohne Arbeit je Bild. Nach jedem Aufbau neu, Einstellung aus: weg
  const months = () => {
    const t = table();
    unpark();
    topRow = NaN;
    topKey = -1;
    rowBase = null;
    delete mv.__mcTopMonth;
    if (!t) {
      return;
    }
    for (const el of t.querySelectorAll(".mc-mw-monthlabel")) {
      el.remove();
    }
    const use = active() && !!mv.mStartDate;
    boxes = [...t.querySelectorAll("calendar-month-day-box")];
    for (const box of boxes) {
      box.removeAttribute("mc-mw-under");
      box.removeAttribute("mc-mw-top");
    }
    const labels = [];
    for (const box of boxes) {
      const row = box.closest("tr");
      const d = use && row && !row.hasAttribute("hidden") ? box.date : null;
      box.__mcKey = d ? monthKey(d.year, d.month) : NaN;
      // „1. Okt.“ nur am 1. (Thunderbird schreibt den Monat auch an den
      // letzten Tag des Monats; im Vorbild steht er nur am 1.)
      if (d && d.day != 1 && box.showMonthLabel) {
        box.showMonthLabel = false;
      }
      if (!use) {
        box.removeAttribute("mc-other");
      } else if (d?.day == 1) {
        // TRcqo (designer 23./24.12.2026): großer Name wie der Kopf (Monat fett,
        // Jahr normal) ganz links in der Zeile der Tageszahlen der Woche mit
        // dem 1., sichtbar nur beim Scrollen (mc-mw-moving, spaces.css)
        const label = mv.ownerDocument.createElementNS("http://www.w3.org/1999/xhtml", "div");
        label.className = "mc-mw-monthlabel";
        label.setAttribute("aria-hidden", "true");
        fillTitle(label, box.__mcKey);
        label.style.gridRow = box.style.gridRow;
        label.style.gridColumn = "1 / -1";
        label.__mcKey = box.__mcKey;
        label.__mcRow = row;
        // derselbe Monat steht schon im Kopf (Neuaufbau mitten im Scrollen):
        // gleich ausgeblendet, ohne Aufblitzen
        label.toggleAttribute("mc-mw-top", box.__mcKey == shownKey);
        t.append(label);
        labels.push(label);
      }
    }
    // Neuaufbau mitten im Scrollen: überdeckte Tageszahlen im nächsten Bild neu
    // bestimmen (hier erzwänge das Messen einen zweiten Umbruch des Rasters)
    if (labels.length && mv.hasAttribute("mc-mw-moving")) {
      underFrame ||= win.requestAnimationFrame(markUnder);
    }
    if (use) {
      const s = mv.mStartDate;
      rowBase = new Date(s.year, s.month, s.day);
    } else {
      boxes = [];
    }
  };
  const paint = () => {
    frame = 0;
    const t = table();
    if (!t) {
      return;
    }
    if (!mv.hasAttribute("mc-mw-scroll")) {
      t.style.removeProperty("transform");
      for (const label of t.querySelectorAll("calendar-day-label")) {
        label.style.removeProperty("transform");
      }
      return;
    }
    const y = -B * rowH() - pos;
    t.style.transform = `translate3d(0, ${y.toFixed(2)}px, 0)`;
    // das Standbild wandert mit, solange es liegt (Weiterrücken mitten im Scrollen)
    if (mask) {
      mask.style.transform = `translate3d(0, ${(mask.__mcAt - (moved + pos)).toFixed(2)}px, 0)`;
    }
    // Kopfzeile (Wochentage) steht still
    for (const label of t.querySelectorAll("calendar-day-label")) {
      label.style.transform = `translate3d(0, ${(-y).toFixed(2)}px, 0)`;
    }
    track();
    // Termine der Wochen im Bild und der nächsten noch nicht eingetragen
    // (Warteschlange nach einem Neuaufbau): jetzt, vor dem Zeichnen
    if (rowBase && mv.__mcQueue) {
      if (mask && mv.__mcMasked) {
        // unter dem Standbild nur die Wochen, die schon unter ihm hervorkommen
        // (es wandert mit); die übrigen kommen in Häppchen, bevor es geht
        const h = rowH(), r = B + Math.floor(pos / h), f = pos - Math.floor(pos / h) * h;
        const off = mask.__mcAt - (moved + pos), H = mask.__mcH || 0;
        const day = 864e5, base = rowBase.getTime(), at = k => base + 7 * k * day;
        if (off < 0) {
          mv.__mcFlush?.(at(r + Math.floor((H + off + f) / h)), at(r + Math.floor((H + f) / h) + 1));
        } else if (off > 0) {
          mv.__mcFlush?.(at(r), at(r + Math.floor((off + f) / h) + 1));
        }
      } else {
        mv.__mcFlush?.(...visibleRange());
      }
    }
  };
  // sichtbare Wochen mit einer Woche Rand davor und zwei danach (ms)
  const visibleRange = () => {
    const r = B + Math.floor(pos / rowH());
    const day = 864e5, base = rowBase.getTime();
    return [base + 7 * (r - 1) * day, base + 7 * (r + (mv.weeksInView || 4) + 2) * day];
  };
  const apply = () => {
    const was = mv.hasAttribute("mc-mw-scroll");
    mv.toggleAttribute("mc-mw-scroll", active());
    if (!was || !rowCache) {
      measure();
    }
    paint();
  };
  const schedule = () => {
    frame ||= win.requestAnimationFrame(paint);
  };
  // Standbild über der Ansicht, solange Thunderbird neu aufbaut (die Tage
  // leeren sich dabei und füllen sich mit den neu abgefragten Terminen)
  const cover = () => {
    if (mask || typeof win.CanvasRenderingContext2D?.prototype.drawWindow != "function") {
      return;
    }
    try {
      // nur die Wochen unter der stehenden Kopfzeile
      const v = mv.getBoundingClientRect(), dpr = win.devicePixelRatio || 1;
      const head = mv.querySelector("calendar-day-label")?.getBoundingClientRect().bottom ?? v.top;
      const r = { left: v.left, top: head, width: v.width, height: v.bottom - head };
      const c = mv.ownerDocument.createElementNS("http://www.w3.org/1999/xhtml", "canvas");
      c.width = Math.ceil(r.width * dpr);
      c.height = Math.ceil(r.height * dpr);
      c.className = "mc-mw-mask";
      c.style.top = `${head - v.top}px`;
      c.style.height = `${r.height}px`;
      const ctx = c.getContext("2d");
      ctx.scale(dpr, dpr);
      ctx.drawWindow(win, r.left, r.top, r.width, r.height, win.getComputedStyle(mv).backgroundColor || "rgb(255,255,255)");
      c.__mcAt = moved + pos;
      c.__mcH = r.height;
      mv.append(c);
      mask = c;
      mv.__mcMasked = Services.appinfo.OS != "WINNT";
    } catch (e) {
      log("multiweek mask error", String(e).slice(0, 120));
    }
  };
  // weg, sobald Thunderbird die Termine des neuen Bereichs geholt und die
  // sichtbaren Wochen eingetragen hat (ready der Ansicht), höchstens 1,5 s.
  // Vorher: weg, wenn die Zahl der Termine drei Bilder lang gleich blieb –
  // mit vielen (wiederkehrenden) Terminen dauert die Abfrage länger, die Zahl
  // blieb solange bei null und die Tage standen leer im Bild
  const uncover = () => {
    const m = mask;
    if (!m) {
      return;
    }
    let gone = false;
    const drop = () => {
      if (gone) {
        return;
      }
      gone = true;
      win.clearTimeout(cap);
      // erst, wenn die sichtbaren Wochen aus der Warteschlange eingetragen
      // sind (Häppchen unter dem Standbild), höchstens 500 ms länger; was
      // dann noch fehlt, sofort
      const t0 = win.performance.now();
      const step = () => {
        if (mask != m) {
          return;
        }
        const range = rowBase && mv.__mcQueue ? visibleRange() : null;
        if (range && mv.__mcMasked && mv.__mcPending?.(...range) && win.performance.now() - t0 < 500) {
          win.requestAnimationFrame(step);
          return;
        }
        mv.__mcMasked = false;
        if (range) {
          mv.__mcFlush?.(...range);
        }
        mask.remove();
        mask = null;
      };
      win.requestAnimationFrame(step);
    };
    const cap = win.setTimeout(drop, 1500);
    try {
      Promise.resolve(mv.ready).then(drop, drop);
    } catch {
      drop();
    }
  };
  // sichtbaren Bereich ohne Neuaufbau auf die Woche k (gegen die Mitte des
  // geladenen) setzen: Überschrift, Pfeile und gewählter Tag folgen
  const show = k => {
    const base = mv.__mcVisible;
    if (!base) {
      return;
    }
    try {
      const s = base[0].clone(), e = base[1].clone();
      s.day += 7 * k;
      e.day += 7 * k;
      if (k != vis) {
        mv.rangeStartDate = s;
        mv.rangeEndDate = e;
        if (mv.isVisible()) {
          (win.wrappedJSObject || win).calendarNavigationBar?.setDateRange(s, e);
        }
      }
      // der gewählte Tag rückt mit und liegt in Ruhe immer in einer sichtbaren Woche. Vorher blieb sein Abstand zur
      // obersten Woche für immer gleich: ein Klick in die oben angeschnittene Woche (möglich, seit das Mausrad mitten in
      // einer Woche ruht) ließ ihn bei jedem weiteren Scrollen eine Woche über dem Bild
      const sel = mv.selectedDay;
      if (sel) {
        const by = 7 * (k - vis);
        sel.day += by;
        const into = dayIntoView(sel, s, mv.weeksInView || 4);
        if (by || into) {
          sel.day += into;
          mv.selectedDay = sel;
        }
      }
    } catch (e) {
      log("multiweek show error", String(e).slice(0, 120));
    }
    vis = k;
  };
  // Wochenzeilen, die beim Weiterrücken um weeks herausfallen, vorher ans andere Ende der benutzten Zeilen: Thunderbird
  // vergibt die Tage der Reihe nach, die bleibenden Wochen bekommen so ihr bisheriges Datum (setDate kehrt dann sofort
  // zurück), neu datiert werden nur die neuen Wochen (bei 11 Wochen 77 statt 210 Tage). Ohne diesen Schritt bleibt es
  // richtig, nur teurer (Thunderbird setzt ohnehin jedes Datum neu)
  const rotate = weeks => {
    const body = mv.monthbody;
    const rows = body ? [...body.children] : [];
    let n = rows.findIndex(r => r.hasAttribute("hidden"));
    n = n < 0 ? rows.length : n;
    if (!weeks || Math.abs(weeks) >= n || rows.slice(n).some(r => !r.hasAttribute("hidden"))) {
      return;
    }
    if (weeks > 0) {
      const ref = rows[n] || null;
      for (const row of rows.slice(0, weeks)) {
        body.insertBefore(row, ref);
      }
    } else {
      for (const row of rows.slice(n + weeks, n)) {
        body.insertBefore(row, rows[0]);
      }
    }
  };
  // um ganze Wochen gegen die Mitte des geladenen Bereichs weiterrücken
  // (Thunderbird baut den Bereich neu); wie moveView, aber vom geladenen
  // statt vom schon weitergerückten sichtbaren Bereich aus
  const shift = weeks => {
    const base = mv.__mcVisible;
    if (later) {
      (win.cancelIdleCallback || win.clearTimeout).call(win, later);
      later = 0;
    }
    unpark();
    shifting = true;
    try {
      cover();
      const date = base[0].clone();
      date.day += 7 * (weeks + Services.prefs.getIntPref("calendar.previousweeks.inview", 0));
      // gewählter Tag rückt mit wie bei moveView (soweit noch nicht über show)
      const sel = mv.selectedDay;
      sel && (sel.day += 7 * (weeks - vis));
      vis = 0;
      mv.__mcScrollShifts++;
      // wochenweise (nicht zum Monatsanfang wie goToDay von außen)
      mv.__mcWeekNav = true;
      try {
        rotate(weeks);
        mv.goToDay(date);
      } finally {
        mv.__mcWeekNav = false;
      }
      if (sel) {
        mv.selectedDay = sel;
      }
    } catch (e) {
      log("multiweek scroll error", String(e).slice(0, 120));
    }
    shifting = false;
    uncover();
  };
  // ganze Wochen der Verschiebung in den Bereich übernehmen
  const settle = () => {
    const h = rowH();
    const weeks = Math.trunc(pos / h);
    if (weeks) {
      pos -= weeks * h;
      goal -= weeks * h; // (gleitet das Raster gerade: Ziel mit versetzt, Geschwindigkeit bleibt)
      moved += weeks * h;
      shift(weeks);
    }
    paint();
  };
  // Neuaufbau im Leerlauf, sobald über die Hälfte des Vorrats verbraucht ist
  const refill = () => {
    if (later || Math.abs(pos) <= (B / 2) * rowH()) {
      return;
    }
    const run = () => {
      later = 0;
      if (!anim && active()) {
        settle();
        show(Math.round(pos / rowH()));
      }
    };
    later = win.requestIdleCallback ? win.requestIdleCallback(run, { timeout: 1500 }) : win.setTimeout(run, 300);
  };
  // einrasten: weich zur nächstgelegenen Woche (mehr als halb im Bild → dorthin),
  // dann nur den sichtbaren Bereich nachziehen – ohne Neuaufbau
  const snap = () => {
    unpark();
    const h = rowH();
    // Schwung: Geschwindigkeit der letzten Pixel-Bewegungen (Trackpad) trägt
    // die Ansicht weiter, das Ziel ist die nächste Wochengrenze davon
    // (höchstens bis kurz vor das Ende des Vorrats)
    const v = glideSpeed();
    samples = [];
    free = false;
    let target = Math.round(pos / h) * h;
    let dur = 180;
    let curve = cubicBezier(0.25, 0.1, 0.25, 1);
    if (v) {
      const limit = (B - 1) * h;
      target = Math.max(-limit, Math.min(limit, Math.round((pos + v * MULTIWEEK_MOMENTUM_MS) / h) * h));
      if (target != pos) {
        // auslaufend (kubisch): Anfangsgeschwindigkeit 3 * Weg / Dauer
        dur = Math.max(300, Math.min(1800, (3 * Math.abs(target - pos)) / Math.abs(v)));
        curve = k => 1 - Math.pow(1 - k, 3);
      }
    }
    glide(target, dur, curve);
  };
  // weich nach target (Pixel gegen den geladenen Bereich) gleiten, am Ende den
  // sichtbaren Bereich nachziehen
  const glide = (target, dur, curve) => {
    const h = rowH();
    const start = pos, t0 = win.performance.now(), ms = motionMs(dur);
    let first = true;
    const step = now => {
      // Zeitstempel des Bildes: unter Windows der des letzten Bildschirmtakts, er kann vor t0 liegen; ohne
      // Untergrenze wäre k dann negativ und die Kurve liefe im ersten Bild ein Stück zurück (Zucken gegen die
      // Richtung). Abstand des ersten Bildes zum Start für die Prüfung
      if (first) {
        first = false;
        mv.__mcSnapLead = now - t0;
      }
      const k = ms ? Math.max(0, Math.min(1, (now - t0) / ms)) : 1;
      pos = start + (target - start) * curve(k);
      if (k < 1) {
        paint();
        anim = win.requestAnimationFrame(step);
        return;
      }
      anim = 0;
      pos = target;
      show(Math.round(pos / h));
      paint();
      calm();
    };
    anim = win.requestAnimationFrame(step);
  };
  // Mausrad mit Rasten: frei wie gescrollt, ohne Einrasten (Maintainer
  // 22.12.2026; vorher je Raste eine ganze Woche). Ein Rad kennt kein
  // Loslassen: in Ruhe folgen nur Überschrift und gewählter Tag der Woche, die
  // am meisten im Bild ist. free: die Lage darf zwischen zwei Wochen stehen
  let free = false;
  const rest = () => {
    show(Math.round(pos / rowH()));
    calm();
  };
  // Ziel des Mausrads (NaN: es gleitet nichts), Geschwindigkeit in px/s und Zeit des letzten Bildes
  let goal = NaN, speed = 0, stepAt = 0;
  // Lage auf ganze Gerätepixel, nie gegen die Richtung dir
  const toPixel = (to, dir) => {
    const dpr = win.devicePixelRatio || 1, base = B * rowH();
    let p = Math.round((base + to) * dpr);
    if (dir && (p / dpr - base - pos) * dir < 0) {
      p += dir;
    }
    pos = p / dpr - base;
  };
  const wheelStep = now => {
    // (Zeitstempel des Bildes kann vor dem der Raste liegen. Höchstens 50 ms je Bild: ein Neuaufbau hält ein Bild auf,
    // danach soll das Raster weitergleiten statt zu springen)
    const dt = Math.max(0, Math.min(50, now - stepAt)) / 1000;
    stepAt = Math.max(stepAt, now);
    const dir = Math.sign(goal - pos), next = wheelSpring(goal - pos, speed, dt);
    if (Math.abs(next.rest) < 0.5) {
      toPixel(goal, dir);
      goal = NaN;
      speed = 0;
      anim = 0;
      paint();
      rest();
      return;
    }
    speed = next.v;
    // (nie über die geladenen Wochen hinaus, bis der Neuaufbau im nächsten Bild weiterrückt)
    pos = Math.max(-B * rowH(), Math.min(B * rowH(), goal - next.rest));
    reserve();
    paint();
    anim = win.requestAnimationFrame(wheelStep);
  };
  // eine Raste um dy: in dieselbe Richtung kommt der Weg zum Ziel dazu, die Bewegung läuft ohne Neustart weiter; in die
  // Gegenrichtung verfällt der restliche Weg, es geht ab der gezeigten Lage zurück
  const wheelTo = dy => {
    const on = goal == goal;
    if (!on || (goal - pos) * dy < 0) {
      goal = pos;
      speed = 0;
    }
    goal += dy;
    mv.__mcDir = Math.sign(dy);
    moving();
    if (!on) {
      stepAt = win.performance.now();
      anim = win.requestAnimationFrame(wheelStep);
    }
  };
  // Klick, Ziehen eines Termins oder ein Finger, während das Raster nach einer Raste gleitet: sofort an der gezeigten
  // Lage anhalten
  const wheelStop = () => {
    if (goal == goal) {
      halt();
      toPixel(pos, 0);
      paint();
      rest();
    }
  };
  // Geschwindigkeit (px/ms) aus den Bewegungen der letzten 100 ms vor dem
  // Ende; 0, wenn zu langsam oder von einem Mausrad
  let samples = [];
  const glideSpeed = () => {
    if (samples.length < 3) {
      return 0;
    }
    const last = samples[samples.length - 1].t;
    const recent = samples.filter(x => last - x.t <= 100);
    const span = Math.max(16, last - recent[0].t);
    const v = recent.reduce((a, x) => a + x.dy, 0) / span;
    return Math.abs(v) >= 0.4 ? v : 0;
  };
  // vor jeder Bewegung von Hand: laufendes Einrasten und geplanten Neuaufbau anhalten
  // (glides: das Gleiten nach einer Raste läuft weiter, die nächste Raste kommt dazu)
  const halt = (glides = false) => {
    wheelAt = win.performance.now();
    unpark();
    if (anim && !(glides && goal == goal)) {
      win.cancelAnimationFrame(anim);
      anim = 0;
      goal = NaN;
      speed = 0;
    }
    if (later) {
      (win.cancelIdleCallback || win.clearTimeout).call(win, later);
      later = 0;
    }
    win.clearTimeout(idle);
    win.clearTimeout(hideTimer);
    hideTimer = 0;
  };
  // das Raster um dy Pixel weiter (Mausrad, Trackpad, Finger)
  const move = dy => {
    // Richtung für die Reihenfolge, in der Termine der Puffer-Wochen kommen
    mv.__mcDir = Math.sign(dy);
    pos += dy;
    moving();
    reserve();
    schedule();
  };
  const reserve = () => {
    // Vorrat fast aufgebraucht (eine Woche Rest): jetzt schon weiterrücken –
    // Standbild in diesem Bild, Neuaufbau im nächsten (beides in einem Bild
    // ließ es länger als zwei Bildwechsel stehen)
    if (Math.abs(pos) > (B - 1) * rowH() && !pending) {
      cover();
      pending = win.requestAnimationFrame(() => {
        pending = 0;
        settle();
      });
    }
  };
  const onWheel = event => {
    if (!active() || event.ctrlKey || event.altKey || event.metaKey || !event.deltaY) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    // (ein Finger zieht gerade: er führt, bis er loslässt)
    if (touch) {
      return;
    }
    // Mausrad mit Rasten (Zeilen bzw. Seiten): nur um den Weg der Raste weiter, gleitend; bei „Bewegung reduzieren“ sofort
    if (event.deltaMode != event.DOM_DELTA_PIXEL) {
      halt(true);
      free = true;
      samples = [];
      const dy = wheelNotch(event.deltaY, event.deltaMode == event.DOM_DELTA_PAGE, rowH());
      if (motionMs(200) > 1) {
        wheelTo(dy);
      } else {
        halt();
        move(dy);
        idle = win.setTimeout(rest, 160);
      }
      return;
    }
    halt();
    free = false;
    // nur Pixel-Bewegungen (Trackpad) tragen Schwung
    samples = [...samples.slice(-12), { t: event.timeStamp, dy: event.deltaY }];
    move(event.deltaY);
    // mit Schwung früher einrasten bzw. loslaufen (die Wartezeit wäre sonst
    // eine Pause zwischen Wischer und Auslaufen)
    idle = win.setTimeout(snap, glideSpeed() ? 70 : 160);
  };
  // Finger auf einem Touchscreen (gemeldet 22.11.2026, Windows-Tablet: Wischen tat nichts). Die Ansicht hat keinen
  // eigenen Rollbereich (das Raster wird verschoben), ein Finger erzeugt deshalb kein Mausrad-Ereignis; der Weg des
  // Fingers kommt aus den Zeiger-Ereignissen (pointerType touch, touch-action: none in spaces.css hält sie am
  // Laufen). Das Raster folgt dem Finger pixelgenau, erst nach TOUCH_SLOP Pixeln (darunter bleibt es ein Tippen:
  // Tag wählen, Termin öffnen); Loslassen rastet ein, ein schneller Wischer läuft mit demselben Schwung aus wie am
  // Trackpad. Ein Finger auf der auslaufenden Ansicht hält sie an. Maus und Stift bleiben, wie sie sind (ziehen
  // Termine). touch: der führende Finger { id, y: letzte Lage, drag: zieht schon, at: Zeit der letzten Bewegung,
  // stopped: hat die Ansicht mitten in einer Bewegung angehalten }
  const TOUCH_SLOP = 6;
  let touch = null;
  const onTouchDown = event => {
    wheelStop();
    if (event.pointerType != "touch" || !event.isPrimary || touch || !active()) {
      return;
    }
    // (läuft die Ansicht gerade aus, rastet ein oder wartet darauf: anhalten, beim Loslassen neu einrasten)
    const h = rowH();
    const stopped = !!anim || !free && Math.abs(pos - Math.round(pos / h) * h) > 0.5;
    touch = { id: event.pointerId, y: event.clientY, drag: false, at: event.timeStamp, stopped };
    samples = [];
    if (stopped) {
      halt();
    }
  };
  const onTouchMove = event => {
    if (!touch || event.pointerId != touch.id) {
      return;
    }
    let dy = touch.y - event.clientY;
    if (!touch.drag) {
      if (Math.abs(dy) < TOUCH_SLOP) {
        return;
      }
      touch.drag = true;
      // (ab hier gehen die Bewegungen an die Ansicht selbst: der berührte Termin kann beim Nachladen verschwinden)
      try {
        mv.setPointerCapture(touch.id);
      } catch {} // gewollt: Finger schon abgehoben, nichts zu fangen
      // (der Weg bis zur Schwelle zählt nicht mit, sonst spränge das Raster beim Loslaufen)
      dy -= Math.sign(dy) * TOUCH_SLOP;
    }
    touch.y = event.clientY;
    touch.at = event.timeStamp;
    if (!dy) {
      return;
    }
    halt();
    samples = [...samples.slice(-12), { t: event.timeStamp, dy }];
    move(dy);
  };
  const onTouchEnd = event => {
    if (!touch || event.pointerId != touch.id) {
      return;
    }
    const { drag, at, stopped } = touch;
    touch = null;
    if (!drag && !stopped) {
      return;
    }
    // (Finger stand vor dem Loslassen still, oder das System hat die Geste abgebrochen: kein Schwung)
    if (event.type == "pointercancel" || event.timeStamp - at > 100) {
      samples = [];
    }
    win.clearTimeout(idle);
    snap();
  };
  // Vorkommen um die Ansicht in den Speicher (beim Start von Thunderbird und
  // beim Einblenden; nichts zu tun, solange der Vorrat reicht – Rückmeldung
  // 17.11.2026, vorher nur abgefragt und verworfen)
  const warm = (force = false) => {
    if (!force && !active()) {
      return;
    }
    mv.__mcPreload?.();
  };
  mv.addEventListener("wheel", onWheel, { capture: true, passive: false });
  const touchEvents = [["pointerdown", onTouchDown], ["pointermove", onTouchMove], ["pointerup", onTouchEnd], ["pointercancel", onTouchEnd]];
  for (const [type, fn] of touchEvents) {
    mv.addEventListener(type, fn, { capture: true, passive: true });
  }
  const ro = new win.ResizeObserver(entries => {
    if (active()) {
      // (nur bei geänderter Breite: die Höhe ändert den Umbruch der Tage nicht mit jedem Bild)
      const e = entries[entries.length - 1];
      const width = Math.round((e?.borderBoxSize?.[0]?.inlineSize ?? e?.contentRect.width ?? 0) * 10) / 10;
      const height = Math.round((e?.borderBoxSize?.[0]?.blockSize ?? e?.contentRect.height ?? 0) * 10) / 10;
      // (andere Höhe: andere Wochen im Bild – neu auswählen)
      if (parked && lastHeight && height && height != lastHeight) {
        unpark();
        park();
      } else if (lastWidth && width && width != lastWidth) {
        park();
      }
      lastWidth = width || lastWidth;
      lastHeight = height || lastHeight;
      measure();
      paint();
      warm();
    }
  });
  ro.observe(mv);
  // schon kurz nach dem Start (im Leerlauf, nach dem Laden der Kalender)
  let startWarm = win.setTimeout(() => {
    startWarm = 0;
    win.requestIdleCallback ? win.requestIdleCallback(() => warm(true), { timeout: 5000 }) : warm(true);
  }, 8000);
  // neuer Bereich von außen (Pfeile, „Heute“, Zoom, Ansichtswechsel): wieder
  // genau an seiner Wochengrenze
  mv.__mcScrollReset = () => {
    if (!shifting) {
      // (Pfeile, „Today“, Tastatur: kein Name im Raster, Antwort 7)
      still();
      const off = pos || vis;
      pos = 0;
      vis = 0;
      if (later) {
        (win.cancelIdleCallback || win.clearTimeout).call(win, later);
        later = 0;
      }
      // laufendes Einrasten setzte pos sonst wieder auf sein Ziel
      if (anim) {
        win.cancelAnimationFrame(anim);
        anim = 0;
        goal = NaN;
        speed = 0;
      }
      // gleicher geladener Bereich (z. B. „Today“ nach Scrollen innerhalb des
      // Vorrats): Thunderbird baut dann nicht neu auf, das Raster stünde ohne
      // dieses Zeichnen weiter an der alten Stelle (Rückmeldung 30.11.2026)
      if (off) {
        paint();
      }
    }
  };
  // nach jedem Neuaufbau (Pfeile, „Heute“, Zoom) wieder an der Wochengrenze
  mv.__mcScrollApply = () => {
    // (nicht beim Weiterrücken durch das Scrollen: die Wochenhöhe bleibt dabei gleich, das Messen erzwang mitten im
    // Bild des Neuaufbaus eine zweite Neuberechnung des ganzen Rasters; Größenänderungen misst der ResizeObserver)
    if (!shifting) {
      rowCache = 0;
    }
    months();
    if (!anim) {
      apply();
    }
  };
  mv.__mcScrollPos = () => pos;
  // gerade gescrollt (Rad, Einrasten, Schwung, Neuaufbau steht an): für den
  // Vorrat, der dann wartet
  mv.__mcScrollBusy = () => !!(anim || pending || touch?.drag) || win.performance.now() - wheelAt < 300;
  // (für Bewegungen, die die Breite gleich ändern: schon vor dem ersten Bild, siehe toggleSpaceSidebar)
  mv.__mcPark = park;
  apply();
  return () => {
    mv.removeEventListener("wheel", onWheel, { capture: true });
    for (const [type, fn] of touchEvents) {
      mv.removeEventListener(type, fn, { capture: true });
    }
    ro.disconnect();
    win.clearTimeout(idle);
    win.clearTimeout(startWarm);
    win.clearTimeout(hideTimer);
    ghost?.remove();
    mv.removeAttribute("mc-mw-moving");
    mv.removeAttribute("mc-mw-fast");
    if (later) {
      (win.cancelIdleCallback || win.clearTimeout).call(win, later);
    }
    for (const id of [anim, frame, pending, underFrame]) {
      if (id) {
        win.cancelAnimationFrame(id);
      }
    }
    mask?.remove();
    delete mv.__mcMasked;
    unpark();
    const t = table();
    if (t) {
      for (const el of t.querySelectorAll(".mc-mw-monthlabel")) {
        el.remove();
      }
      for (const box of t.querySelectorAll("calendar-month-day-box:is([mc-other], [mc-mw-under], [mc-mw-top])")) {
        box.removeAttribute("mc-other");
        box.removeAttribute("mc-mw-under");
        box.removeAttribute("mc-mw-top");
      }
      // „1. Okt.“ wieder auch am letzten Tag wie in Thunderbird
      for (const box of t.querySelectorAll("calendar-month-day-box")) {
        const d = box.date;
        if (d && d.day != 1 && d.day == d.endOfMonth?.day) {
          box.showMonthLabel = true;
        }
      }
      t.style.removeProperty("transform");
      for (const label of t.querySelectorAll("calendar-day-label")) {
        label.style.removeProperty("transform");
      }
    }
    mv.removeAttribute("mc-mw-scroll");
    mv.style.removeProperty("--mc-mw-row");
    delete mv.__mcScrollApply;
    delete mv.__mcScrollPos;
    delete mv.__mcSnapLead;
    delete mv.__mcPark;
    delete mv.__mcScrollReset;
    delete mv.__mcScrollShifts;
    delete mv.__mcDir;
    delete mv.__mcTopMonth;
  };
}

function hookMultiweekBuffer(mv, restorers) {
  // Thunderbirds eigene Sicht auf das Element: Änderungen durch die
  // Schutzschicht der Erweiterung (Xray) sähe der Kalender sonst nicht
  // (über die Klasse: beim ersten Aufruf ist die Ansicht oft noch nicht
  // aufgebaut – dann fehlten monthbody und die eigenen Methoden)
  const win = mv?.ownerDocument?.defaultView;
  mv = mv?.wrappedJSObject || mv;
  const View = (win?.wrappedJSObject || win)?.customElements?.get("calendar-multiweek-view");
  if (!win || !View || View.prototype.__mcBuffer || typeof View.prototype.setDateRange != "function") {
    return;
  }
  const proto = View.prototype;
  proto.__mcBuffer = true;
  const doc = win.document;
  const B = MULTIWEEK_BUFFER_WEEKS;
  // wie Thunderbird die Wochenzeilen anlegt (sechs), nur so viele wie nötig
  const ensureRows = view => {
    const body = view.monthbody;
    const want = Math.max(6, (view.weeksInView || 6) + 2 * B);
    while (body.children.length < want) {
      const row = doc.createElement("tr");
      for (let day = 1; day <= 7; day++) {
        const cell = doc.createElement("td");
        cell.append(doc.createXULElement("calendar-month-day-box"));
        row.append(cell);
      }
      body.append(row);
    }
  };
  // nach jedem Aufbau: Puffer-Zeilen markieren und fortlaufend ins Raster
  // (leere Rasterzeilen nähmen sonst Platz ein). Schritt 3: die Puffer bleiben
  // sichtbar – das ganze Raster wird pixelweise unter der Kopfzeile verschoben
  // (scroll unten), nur der sichtbare Teil liegt im Fenster
  const afterLayout = view => {
    const rows = [...view.monthbody.children];
    const buffered = !!view.__mcVisible;
    const used = rows.filter(r => !r.hasAttribute("hidden"));
    let n = 2;
    rows.forEach((row, i) => {
      const k = used.indexOf(row);
      const buffer = buffered && k >= 0 && (k < B || k >= used.length - B);
      row.toggleAttribute("mc-buffer", buffer);
      for (const cell of row.cells) {
        cell.firstElementChild.style.gridRow = buffered ? (row.hasAttribute("hidden") ? "" : n) : i + 2;
      }
      if (buffered && !row.hasAttribute("hidden")) {
        n++;
      }
    });
  };
  const saved = ["relayout", "adjustWeekdayLength", "setDateRange", "goToDay", "moveView", "findDayBoxForDate", "addItems", "clearItems", "doRemoveItem", "removeItemsFromCalendar"].map(name => [name, Object.hasOwn(proto, name), proto[name]]);
  const orig = Object.fromEntries(saved.map(([name, , fn]) => [name, fn]));
  // gewählter Tag in einer Zeile, die Thunderbird beim Neuaufbau geleert hat
  // (Puffer-Zeilen): seine Auswahl zeigte sonst ins Leere
  // („mSelectedDayBox.date is undefined“) – dann vergessen
  const dropStale = view => {
    if (view.mSelectedDayBox && !view.mSelectedDayBox.date) {
      view.mSelectedDayBox.selected = false;
      view.mSelectedDayBox = null;
    }
  };
  // Vorrat an Vorkommen (Rückmeldung 17.11.2026, MULTIWEEK_PRELOAD_WEEKS): je
  // Kalender { s, e (µs), items: [{ a, b, item }] }, nur für Termine (ohne
  // Aufgaben in der Ansicht wie bisher nur Thunderbirds Abfrage)
  const { cal } = ChromeUtils.importESModule("resource:///modules/calendar/calUtils.sys.mjs");
  const EVENTS = Ci.calICalendar.ITEM_FILTER_TYPE_EVENT;
  const WEEK_US = 7 * 864e8;
  const store = new Map(), version = new Map();
  let loading = null, idleLoad = 0, busyLoad = 0;
  const shown = c => !!c && !c.getProperty("disabled") && !!c.getProperty("calendar-main-in-composite");
  const covers = (st, lo, hi) => st && st.s <= lo && st.e >= hi;
  // Kalender, deren Vorrat den geladenen Bereich nicht mehr um ein halbes Jahr
  // überragt, für ein Jahr davor und danach neu abfragen (im Hintergrund)
  const preload = () => {
    if (loading || mv.itemType && mv.itemType != EVENTS) {
      return loading;
    }
    // vor dem ersten Öffnen der Ansicht (Start von Thunderbird): um heute
    const now = cal.dtz.now();
    const start = mv.startDate || now, end = mv.endDate || now;
    const lo = start.nativeTime, hi = end.nativeTime, margin = MULTIWEEK_PRELOAD_MARGIN_WEEKS * WEEK_US;
    const need = cal.manager.getCalendars().filter(c => shown(c) && !covers(store.get(c.id), lo - margin, hi + margin));
    if (!need.length) {
      return null;
    }
    const s = start.clone(), e = end.clone();
    s.day -= 7 * MULTIWEEK_PRELOAD_WEEKS;
    e.day += 7 * MULTIWEEK_PRELOAD_WEEKS;
    const t0 = win.performance.now();
    loading = Promise.all(need.map(async c => {
      const v = version.get(c.id) || 0;
      try {
        const list = await c.getItemsAsArray(EVENTS | Ci.calICalendar.ITEM_FILTER_CLASS_OCCURRENCES, 0, s, e);
        // inzwischen geändert: verwerfen (der nächste Durchgang holt ihn neu)
        if ((version.get(c.id) || 0) == v) {
          store.set(c.id, { s: s.nativeTime, e: e.nativeTime, items: list.map(span).filter(Boolean) });
        }
      } catch (err) {
        log("multiweek preload error", String(err).slice(0, 120));
      }
    })).then(() => {
      log("multiweek preload", need.length, "calendars", Math.round(win.performance.now() - t0), "ms");
      loading = null;
      mv.__mcPreloads = (mv.__mcPreloads || 0) + 1;
    });
    return loading;
  };
  const preloadLater = () => {
    if (!idleLoad && !busyLoad) {
      const run = () => {
        idleLoad = 0;
        // nicht mitten im Scrollen: das Bild mit dem Ergebnis der Abfrage
        // (zwei Jahre, Aufbereiten rund 12 ms, dazu Häppchen der
        // Puffer-Wochen) dauerte rund 30 ms und wurde unter Last zu einem
        // weiteren langen Bild; der Vorrat reicht noch ein halbes Jahr
        // weiter, also erst, wenn das Scrollen kurz ruht
        if (mv.__mcScrollBusy?.()) {
          busyLoad = win.setTimeout(() => {
            busyLoad = 0;
            preloadLater();
          }, 300);
          return;
        }
        if (mv.__mcVisible && mv.isVisible?.()) {
          preload();
        }
      };
      idleLoad = win.requestIdleCallback ? win.requestIdleCallback(run, { timeout: 2000 }) : win.setTimeout(run, 500);
    }
  };
  // jede Änderung an einem Kalender verwirft seinen Vorrat
  const drop = id => {
    version.set(id, (version.get(id) || 0) + 1);
    store.delete(id);
    preloadLater();
  };
  const observer = {
    QueryInterface: ChromeUtils.generateQI(["calIObserver"]),
    onStartBatch() {},
    onEndBatch() {},
    onLoad: c => c && drop(c.id),
    onAddItem: item => item?.calendar && drop(item.calendar.id),
    onModifyItem: item => item?.calendar && drop(item.calendar.id),
    onDeleteItem: item => item?.calendar && drop(item.calendar.id),
    onError() {},
    onPropertyChanged: c => c && drop(c.id),
    onPropertyDeleting: c => c && drop(c.id),
  };
  cal.manager.addCalendarObserver(observer);
  // nach einem Neuaufbau (Thunderbird hat alle Tage geleert und fragt ab): die
  // Vorkommen des geladenen Bereichs sofort aus dem Vorrat eintragen (sichtbare
  // Wochen sofort, Puffer-Wochen in Häppchen wie sonst). Thunderbirds
  // Ergebnisse dazu werden übersprungen, nicht bestätigte danach entfernt
  const prefill = view => {
    view.__mcPre = null;
    if (!view.__mcVisible || view.itemType != EVENTS || !view.startDate || !view.endDate) {
      return;
    }
    const lo = view.startDate.nativeTime, hi = view.endDate.nativeTime;
    const seen = view.__mcSeen, map = new Map();
    for (const c of cal.manager.getCalendars()) {
      const st = store.get(c.id);
      if (!shown(c) || !covers(st, lo, hi)) {
        continue;
      }
      for (const x of st.items) {
        if (x.a < hi && (x.b > lo || x.a >= lo) && !seen?.has(x.item.hashId)) {
          map.set(x.item.hashId, x.item);
        }
      }
    }
    preloadLater();
    if (!map.size) {
      return;
    }
    view.addItems([...map.values()]);
    const pre = view.__mcPre = { map, ok: new Set() };
    view.__mcPrefills = (view.__mcPrefills || 0) + 1;
    Promise.resolve(view.ready).then(() => {
      if (view.__mcPre != pre) {
        return;
      }
      view.__mcPre = null;
      const stale = [...pre.map].filter(([id]) => !pre.ok.has(id)).map(([, item]) => item);
      if (stale.length) {
        view.removeItems(stale);
      }
    }, () => {});
  };
  // Erstes Bild fertig (Board „Month: erstes Bild beim Öffnen und Blättern unfertig“): deckt der Vorrat den neuen
  // Bereich nicht für jeden gezeigten Kalender (erstes Öffnen nach dem Start, Kalender gerade geändert), kämen die
  // Termine in Schüben – gemessen beim ersten Öffnen: erstes Bild mit 9 von 24 Terminen eines Kalenders, der zweite
  // Kalender ein Bild später. Dann bleibt die Ansicht unsichtbar, bis Thunderbird alle Kalender abgefragt hat (ready),
  // höchstens HOLD_MS. Nicht unter dem Standbild beim Scrollen (das zeigt ohnehin das alte Bild)
  const HOLD_MS = 500;
  const hold = view => {
    if (!view.__mcVisible || !view.isVisible?.() || view.itemType != EVENTS || !view.startDate || !view.endDate
      || view.querySelector(".mc-mw-mask")) {
      return;
    }
    const lo = view.startDate.nativeTime, hi = view.endDate.nativeTime;
    if (cal.manager.getCalendars().every(c => !shown(c) || covers(store.get(c.id), lo, hi))) {
      return;
    }
    const token = {};
    view.__mcHold = token;
    view.setAttribute("mc-mw-wait", "");
    const done = () => {
      if (view.__mcHold != token) {
        return;
      }
      win.clearTimeout(cap);
      view.__mcHold = null;
      view.removeAttribute("mc-mw-wait");
      view.__mcHolds = (view.__mcHolds || 0) + 1;
    };
    const cap = win.setTimeout(done, HOLD_MS);
    Promise.resolve(view.ready).then(done, done);
  };
  proto.relayout = function (...args) {
    dropStale(this);
    const r = orig.relayout.apply(this, args);
    dropStale(this);
    try {
      afterLayout(this);
      this.__mcScrollApply?.();
    } catch (e) {
      log("multiweek buffer layout error", String(e).slice(0, 120));
    }
    // nach dem Aufruf (setDateRange setzt danach erst den sichtbaren Bereich,
    // nach dem sich das Eintragen in Häppchen richtet), noch vor dem Zeichnen.
    // Neuaufbau beim Scrollen (Standbild liegt darüber): erst im nächsten
    // Bild – Neuaufbau (rund 22 ms) und Eintragen der sichtbaren Wochen
    // (rund 25 ms) in einem Bild ergaben über 70 ms Bildzeit; unter dem
    // Standbild sieht man den Unterschied nicht
    const run = () => {
      try {
        prefill(this);
        hold(this);
      } catch (e) {
        log("multiweek prefill error", String(e).slice(0, 120));
      }
    };
    // (nicht unter Windows: dort zeigte das Bild nach dem Neuaufbau am Rand
    // des Standbilds schon leere Tage, gemessen in der Windows-VM; die langen
    // Bilder traten auf dem Mac auf)
    if (this.querySelector(".mc-mw-mask") && Services.appinfo.OS != "WINNT") {
      win.requestAnimationFrame(run);
    } else {
      Promise.resolve().then(run);
    }
    return r;
  };
  // Weiterrücken beim Scrollen (shift, __mcWeekNav): die Breite der Ansicht bleibt gleich, Thunderbirds Prüfung der
  // Wochentagsnamen las clientWidth und erzwang mitten im Bild des Neuaufbaus eine Neuberechnung des ganzen Rasters
  proto.adjustWeekdayLength = function (...args) {
    return this.__mcWeekNav ? undefined : orig.adjustWeekdayLength.apply(this, args);
  };
  proto.setDateRange = function (startDate, endDate) {
    ensureRows(this);
    this.__mcScrollReset?.();
    this.__mcVisible = [startDate.clone(), endDate.clone()];
    const s = startDate.clone();
    const e = endDate.clone();
    s.day -= 7 * B;
    e.day += 7 * B;
    // Thunderbird baut neu, wenn sich der Bereich ändert, und fragt die
    // Kalender für ihn ab; danach wieder der sichtbare Teil als „angezeigter
    // Bereich“ (Überschrift, Pfeile)
    orig.setDateRange.call(this, s, e);
    this.rangeStartDate = startDate;
    this.rangeEndDate = endDate;
    if (this.isVisible()) {
      (win.wrappedJSObject || win).calendarNavigationBar?.setDateRange(startDate, endDate);
    }
    // wieder eingeblendet mit demselben Bereich: Thunderbird baut dann nicht
    // neu auf (kein relayout). Hat es die Ansicht inzwischen im Verborgenen
    // neu aufgebaut (jede Kalender-Einstellung), ist das stufenlose Raster
    // aus und bliebe es – alle geladenen Wochen stünden gestaucht im Bild
    // (CI-Rot 12.12.2026, Windows); also hier nachziehen
    if (this.isVisible() && !this.hasAttribute("mc-mw-scroll")) {
      try {
        this.__mcScrollApply?.();
      } catch (err) {
        log("multiweek show apply error", String(err).slice(0, 120));
      }
    }
    return undefined;
  };
  // Monat (Board 17.11.2026, Variante A: die Mehrwochen-Ansicht ist der Monat
  // wie in Apple Kalender): ein Tag von außen (Öffnen, „Today“, Minikalender,
  // Suche) zeigt seinen Monat mit der Woche des Ersten oben, der Tag bleibt
  // gewählt; „vergangene Wochen“ (calendar.previousweeks.inview) zählt nicht
  // mehr. Scrollen rückt weiter wochenweise (__mcWeekNav, shift)
  // Bei zwei bis vier Wochen (GitHub #94) steht stattdessen die Woche des
  // Tages oben (monthDayOnTop)
  const prevWeeks = () => Services.prefs.getIntPref("calendar.previousweeks.inview", 0);
  proto.goToDay = function (date) {
    if (!date || this.__mcWeekNav) {
      return orig.goToDay.call(this, date);
    }
    const day = this.timezone ? date.getInTimezone(this.timezone) : date.clone();
    const first = day.clone();
    if (!monthDayOnTop(this.weeksInView || Services.prefs.getIntPref("calendar.weeks.inview", MONTH_WEEKS))) {
      first.day = 1;
    }
    // Thunderbird zieht die vergangenen Wochen ab – hier wieder dazu
    first.day += 7 * prevWeeks();
    orig.goToDay.call(this, first);
    this.selectedDay = day;
    return undefined;
  };
  // Pfeile: um einen Monat (Variante A), vom Monat der obersten sichtbaren
  // Woche aus (Monat ihres letzten Tags wie die Überschrift); der gewählte
  // Tag behält seinen Tag im Monat (am Monatsende der letzte). Ohne Zahl
  // („Today“) wie Thunderbird: heute. Bei zwei bis vier Wochen (GitHub #96)
  // stattdessen um genau die gezeigten Wochen ab der obersten sichtbaren, der
  // gewählte Tag um dieselbe Zahl
  proto.moveView = function (monthsToMove) {
    if (!monthsToMove || !this.rangeStartDate) {
      return orig.moveView.call(this, monthsToMove);
    }
    const s = this.rangeStartDate;
    const weeks = monthArrowWeeks(this.weeksInView || Services.prefs.getIntPref("calendar.weeks.inview", MONTH_WEEKS), monthsToMove);
    if (weeks) {
      const next = s.clone();
      next.isDate = true;
      next.day += 7 * weeks;
      const chosen = this.selectedDay?.clone();
      this.goToDay(next);
      if (chosen) {
        chosen.day += 7 * weeks;
        this.selectedDay = chosen;
      }
      return undefined;
    }
    const top = new Date(s.year, s.month, s.day + 6);
    const js = new Date(top.getFullYear(), top.getMonth() + monthsToMove, 1);
    const first = s.clone();
    first.isDate = true;
    // erst der Tag (kein „31. Februar“ zwischendurch)
    first.day = 1;
    first.year = js.getFullYear();
    first.month = js.getMonth();
    const sel = this.selectedDay?.clone();
    this.goToDay(first);
    if (sel) {
      const want = sel.day;
      sel.day = 1;
      sel.year = js.getFullYear();
      sel.month = js.getMonth();
      sel.day = Math.min(want, new Date(js.getFullYear(), js.getMonth() + 1, 0).getDate());
      this.selectedDay = sel;
    }
    return undefined;
  };
  // Tageszelle zu einem Datum über eine Tabelle statt über alle Zellen (mit
  // Puffer rund 200, je Termin und Tag); Treffer zur Sicherheit wie bei
  // Thunderbird verglichen, sonst dessen eigene Suche
  proto.findDayBoxForDate = function (date) {
    const boxes = this.mDateBoxes;
    if (!boxes || !date) {
      return orig.findDayBoxForDate.call(this, date);
    }
    const key = d => d.year * 512 + d.month * 32 + d.day;
    let index = this.__mcBoxIndex;
    if (index?.boxes !== boxes) {
      index = this.__mcBoxIndex = { boxes, map: new Map() };
      for (const box of boxes) {
        if (box.mDate) {
          index.map.set(key(box.mDate), box);
        }
      }
    }
    const box = index.map.get(key(date));
    return box && box.mDate.compare(date) == 0 ? box : orig.findDayBoxForDate.call(this, date);
  };
  // Termine eintragen: die sichtbaren Wochen (eine Woche Rand) sofort, die
  // Puffer-Wochen danach in Häppchen je Bild, nächstgelegene zuerst. Einträge
  // der Warteschlange: { a, b, item } mit Beginn und Ende in µs
  const DAY_US = 864e8;
  const span = item => {
    const a = item.startDate || item.entryDate || item.dueDate;
    const b = item.endDate || item.dueDate || a;
    return a ? { a: a.nativeTime, b: b.nativeTime, item } : null;
  };
  const dropQueue = view => {
    const q = view.__mcQueue;
    if (q) {
      if (q.frame) {
        win.cancelAnimationFrame(q.frame);
      }
      view.__mcQueue = null;
    }
  };
  const done = (view, q) => {
    if (q.items.length) {
      q.frame ||= win.requestAnimationFrame(() => pump(view));
    } else {
      if (q.frame) {
        win.cancelAnimationFrame(q.frame);
      }
      if (view.__mcQueue == q) {
        view.__mcQueue = null;
      }
    }
  };
  const pump = view => {
    const q = view.__mcQueue;
    if (!q) {
      return;
    }
    q.frame = 0;
    const t0 = win.performance.now();
    try {
      const slice = view.__mcMasked ? MULTIWEEK_MASK_SLICE_MS : MULTIWEEK_SLICE_MS;
      while (q.items.length && win.performance.now() - t0 < slice) {
        orig.addItems.call(view, q.items.splice(0, 8).map(x => x.item));
      }
    } catch (e) {
      log("multiweek queue error", String(e).slice(0, 120));
      q.items = [];
    }
    done(view, q);
  };
  // Wochen, die gerade ins Bild kommen (from bis to in ms): ihre wartenden
  // Termine sofort, damit nie ein sichtbarer Tag leer ist (ein Tag Rand
  // gegen Zeitzonen)
  const flush = (view, from, to) => {
    const q = view.__mcQueue;
    if (!q?.items.length) {
      return;
    }
    const s = from * 1000 - DAY_US, e = to * 1000 + DAY_US;
    const now = [], rest = [];
    for (const x of q.items) {
      (x.a < e && x.b >= s ? now : rest).push(x);
    }
    if (!now.length) {
      return;
    }
    q.items = rest;
    try {
      orig.addItems.call(view, now.map(x => x.item));
    } catch (err) {
      log("multiweek queue error", String(err).slice(0, 120));
    }
    done(view, q);
  };
  mv.__mcFlush = (from, to) => flush(mv, from, to);
  // warten noch Termine dieser Wochen (from bis to in ms)?
  mv.__mcPending = (from, to) => {
    const s = from * 1000 - DAY_US, e = to * 1000 + DAY_US;
    return !!mv.__mcQueue?.items.some(x => x.a < e && x.b >= s);
  };
  proto.addItems = function (items) {
    // seit dem letzten Leeren eingetragen (Vorrat überspringt sie); schon aus
    // dem Vorrat eingetragene von Thunderbirds Abfrage nur bestätigen
    const seen = this.__mcSeen ||= new Set();
    const pre = this.__mcPre;
    if (pre) {
      items = items.filter(item => !(pre.map.has(item.hashId) && pre.ok.add(item.hashId)));
    }
    for (const item of items) {
      seen.add(item.hashId);
    }
    if (!items.length) {
      return undefined;
    }
    if (!this.__mcVisible || !this.rangeStartDate || !this.rangeEndDate || items.length < MULTIWEEK_DEFER_MIN) {
      return orig.addItems.call(this, items);
    }
    const s = this.rangeStartDate.clone(), e = this.rangeEndDate.clone();
    s.day -= 7;
    e.day += 8;
    const lo = s.nativeTime - DAY_US, hi = e.nativeTime + DAY_US;
    // Entfernung von der Mitte; in Scrollrichtung zählt sie ein Drittel
    // (dorthin kommt der Nutzer zuerst)
    const mid = (lo + hi) / 2, dir = this.__mcDir || 0;
    const dist = x => Math.abs(x.a - mid) * (dir && Math.sign(x.a - mid) == dir ? 1 : 3);
    const now = [], rest = [];
    for (const item of items) {
      const x = span(item);
      if (!x || x.a < hi && x.b >= lo) {
        now.push(item);
      } else {
        rest.push(x);
      }
    }
    const order = list => list.map(x => [dist(x), x]).sort((x, y) => x[0] - y[0]).map(x => x[1]);
    if (this.__mcMasked) {
      // unter dem Standbild: auch die sichtbaren Wochen in Häppchen, vor allen
      // anderen (MULTIWEEK_MASK_SLICE_MS)
      const first = [], direct = [];
      for (const item of now) {
        const x = span(item);
        x ? first.push(x) : direct.push(item);
      }
      if (direct.length) {
        orig.addItems.call(this, direct);
      }
      const q = this.__mcQueue ||= { items: [], frame: 0 };
      const old = [], vis = [];
      for (const x of q.items) {
        (x.a < hi && x.b >= lo ? vis : old).push(x);
      }
      q.items = order(vis.concat(first)).concat(order(old.concat(rest)));
      done(this, q);
      return undefined;
    }
    orig.addItems.call(this, now);
    if (!rest.length) {
      return undefined;
    }
    // zu den wartenden (mehrere Kalender) und nach Entfernung ordnen
    const q = this.__mcQueue ||= { items: [], frame: 0 };
    q.items = order(q.items.concat(rest));
    done(this, q);
    return undefined;
  };
  proto.clearItems = function (...args) {
    dropQueue(this);
    this.__mcPre = null;
    this.__mcSeen = null;
    return orig.clearItems.apply(this, args);
  };
  proto.doRemoveItem = function (item, ...args) {
    const q = this.__mcQueue;
    if (q && item) {
      q.items = q.items.filter(x => x.item.hashId != item.hashId);
    }
    if (item) {
      this.__mcPre?.map.delete(item.hashId);
      this.__mcSeen?.delete(item.hashId);
    }
    return orig.doRemoveItem.call(this, item, ...args);
  };
  proto.removeItemsFromCalendar = function (calendarId, ...args) {
    const q = this.__mcQueue;
    if (q) {
      q.items = q.items.filter(x => x.item.calendar?.id != calendarId);
    }
    const pre = this.__mcPre;
    for (const [id, item] of pre?.map || []) {
      if (item.calendar?.id == calendarId) {
        pre.map.delete(id);
      }
    }
    return orig.removeItemsFromCalendar.call(this, calendarId, ...args);
  };
  // denselben (sichtbaren) Bereich neu aufbauen: beim Einhängen mit Puffer,
  // beim Aushängen wieder wie Thunderbird (sechs Zeilen, ohne Puffer)
  const rebuild = () => {
    try {
      const start = mv.rangeStartDate?.clone();
      const end = mv.rangeEndDate?.clone();
      mv.mViewStart = null;
      if (start && end && mv.monthbody) {
        mv.setDateRange(start, end);
      }
    } catch (e) {
      log("multiweek buffer rebuild error", String(e).slice(0, 120));
    }
  };
  mv.__mcPreload = preload;
  const stopScroll = hookMultiweekScroll(mv, win, B);
  // Mini-Kalender: Monat des gewählten Tags. Thunderbird gibt ihm den Monat mit den meisten Tagen im Bereich der Ansicht
  // mit – hier samt Puffer-Wochen, also den ersten langen Monat darin: der 5. November stand so im Oktober
  const mini = win.document.getElementById("calMinimonth");
  const selectDate = mini?.selectDate;
  if (selectDate) {
    mini.selectDate = function (date, main) {
      return selectDate.call(this, date, win.currentView?.() == mv ? undefined : main);
    };
  }
  restorers?.push(() => {
    stopScroll();
    if (selectDate) {
      delete mini.selectDate;
    }
    dropQueue(mv);
    delete mv.__mcFlush;
    delete mv.__mcPending;
    cal.manager.removeCalendarObserver(observer);
    if (idleLoad) {
      (win.cancelIdleCallback || win.clearTimeout).call(win, idleLoad);
    }
    win.clearTimeout(busyLoad);
    store.clear();
    for (const name of ["__mcPreload", "__mcScrollBusy", "__mcPre", "__mcSeen", "__mcPreloads", "__mcPrefills", "__mcHold", "__mcHolds"]) {
      delete mv[name];
    }
    mv.removeAttribute("mc-mw-wait");
    for (const [name, own, fn] of saved) {
      if (own) {
        proto[name] = fn;
      } else {
        delete proto[name];
      }
    }
    delete proto.__mcBuffer;
    mv.__mcVisible = null;
    // gewählten Tag behalten (seine Zelle kann in einer Puffer-Zeile liegen)
    let sel = null;
    try {
      sel = mv.selectedDay?.clone();
    } catch {} // gewollt: kein Tag gewählt
    const body = mv.monthbody;
    while (body && body.children.length > 6) {
      if (mv.mSelectedDayBox && body.lastElementChild.contains(mv.mSelectedDayBox)) {
        mv.mSelectedDayBox = null;
      }
      body.lastElementChild.remove();
    }
    // Zeilen wieder fortlaufend wie ohne Puffer (afterLayout)
    [...(body?.children || [])].forEach((row, i) => {
      row.removeAttribute("mc-buffer");
      for (const cell of row.cells) {
        cell.firstElementChild && (cell.firstElementChild.style.gridRow = i + 2);
      }
    });
    rebuild();
    try {
      if (sel && !mv.selectedDay) {
        mv.selectedDay = sel;
      }
    } catch (e) {
      log("multiweek buffer restore error", String(e).slice(0, 120));
    }
  });
  // Einstellungen der Testphase (Schritte 2/6 bis 5/6) nicht mehr nötig
  for (const pref of MULTIWEEK_OLD_PREFS) {
    Services.prefs.clearUserPref(pref);
  }
  rebuild();
}

// Monat statt Monats- und Mehrwochen-Ansicht (Board 17.11.2026, Variante A):
// der Umschalter zeigt Day | Week | Month, „Month“ ist die stufenlose
// Mehrwochen-Ansicht; Thunderbirds Monatsansicht ist über Umschalter, Menü
// und gemerkte Ansicht nicht mehr zu erreichen (alle Wege laufen über
// switchCalendarView). Sichtbar sechs Wochen wie Apple Kalender (nur die Vorgabe –
// eine eigene Einstellung bleibt)
const MONTH_WEEKS = 6;
// Monat mit zwei bis vier sichtbaren Wochen (GitHub #94, ändert Variante A vom
// 17.11.2026 nur dafür): ein Tag von außen zeigt seine Woche oben statt der
// Woche des Monatsersten, sonst läge er oft außerhalb des Bildes; ab fünf
// Wochen bleibt die Woche des Ersten oben
function monthDayOnTop(weeks) {
  return weeks >= 2 && weeks <= 4;
}
// Pfeile bei zwei bis vier sichtbaren Wochen (GitHub #96): um wie viele Wochen
// sie bei months Schritten weitergehen; 0 = wie bisher je Monat
function monthArrowWeeks(weeks, months) {
  return monthDayOnTop(weeks) ? weeks * months : 0;
}
// Monatsansicht „+N more“: welche Einträge eines Tages gekürzt werden. bottoms
// sind die Unterkanten der Einträge, limit die des sichtbaren Bereichs; ragt
// einer hinaus, fallen alle weg, die in die letzten 18 px (Platz für die Zeile
// „+N more“) reichen. Liefert die Nummern der gekürzten Einträge
function monthMoreCut(bottoms, limit) {
  if (!bottoms.some(b => b > limit + 1)) {
    return [];
  }
  return bottoms.flatMap((b, i) => (b > limit - 18 ? [i] : []));
}
// Thunderbirds Vorgabe vor der ersten Änderung (mehrere Fenster)
let monthWeeksDefault = null;
function hookMonthIsMultiweek(win, restorers) {
  const raw = win?.wrappedJSObject || win;
  const doc = win?.document;
  const tabMulti = doc?.getElementById("calTabMultiweek");
  const tabMonth = doc?.getElementById("calTabMonth");
  if (!tabMulti || !tabMonth || raw.__mcMonthIsMultiweek || typeof raw.switchCalendarView != "function") {
    return;
  }
  raw.__mcMonthIsMultiweek = true;
  const origSwitch = raw.switchCalendarView;
  const monthCmd = doc.getElementById("calendar_month-view_command");
  const menuMulti = doc.getElementById("calChangeViewMultiweek");
  // Menü Ansicht › Kalender: „Month“ zeigt den Haken der offenen Ansicht
  // (Thunderbird setzt ihn am Befehl der Ansicht, hier der Mehrwochen-Befehl)
  // (auch wenn Thunderbird die Ansicht ohne switchCalendarView wechselt)
  const multiCmd = doc.getElementById("calendar_multiweek-view_command");
  const syncMenu = () => {
    const on = !!multiCmd?.hasAttribute("checked");
    if (monthCmd && monthCmd.hasAttribute("checked") != on) {
      monthCmd.toggleAttribute("checked", on);
    }
  };
  const mo = multiCmd ? new win.MutationObserver(syncMenu) : null;
  mo?.observe(multiCmd, { attributes: true, attributeFilter: ["checked"] });
  raw.switchCalendarView = function (type, show) {
    return origSwitch(type == "month" ? "multiweek" : type, show);
  };
  const was = {
    value: tabMonth.getAttribute("value"),
    controls: tabMonth.getAttribute("aria-controls"),
    multiControls: tabMulti.getAttribute("aria-controls"),
    hidden: tabMulti.hidden,
    menuHidden: menuMulti?.hidden,
  };
  tabMonth.setAttribute("value", "multiweek");
  tabMonth.setAttribute("aria-controls", "multiweek-view");
  tabMulti.hidden = true;
  // ohne Bezug zur Ansicht: Thunderbird markiert sonst beide Knöpfe
  tabMulti.removeAttribute("aria-controls");
  tabMulti.ariaSelected = false;
  if (menuMulti) {
    menuMulti.hidden = true;
  }
  // Markierung des Umschalters gleich richtig (offene Ansicht)
  const view = raw.currentView?.();
  if (view?.id == "multiweek-view" || view?.id == "month-view") {
    for (const tab of doc.querySelectorAll(".calview-toggle-item")) {
      const on = tab == tabMonth;
      tab.ariaSelected = on;
      tab.tabIndex = on ? 0 : -1;
    }
  }
  // offene alte Monatsansicht (gemerkt) gleich in den Monat umstellen
  if (view?.id == "month-view") {
    try {
      raw.switchCalendarView("multiweek");
    } catch (e) {
      log("month view switch error", String(e).slice(0, 120));
    }
  }
  syncMenu();
  const defaults = Services.prefs.getDefaultBranch("");
  monthWeeksDefault ??= defaults.getIntPref("calendar.weeks.inview", 4);
  rememberOwnChoice("calendar.weeks.inview", MONTH_WEEKS, monthWeeksDefault);
  defaults.setIntPref("calendar.weeks.inview", MONTH_WEEKS);
  // die Ansicht merkt sich die Zahl beim Start und hört nur aktiv auf die
  // Einstellung – ohne eigenen Wert gleich auf die neue Vorgabe (Messung:
  // vier statt sechs Wochen sichtbar)
  const syncWeeks = () => {
    const mv = doc.getElementById("multiweek-view");
    const v = mv?.wrappedJSObject || mv;
    const want = Services.prefs.getIntPref("calendar.weeks.inview", MONTH_WEEKS);
    if (v && "mWeeksInView" in v && v.mWeeksInView != want) {
      v.mWeeksInView = want;
      try {
        if (v.isActive) {
          v.refreshView();
        }
      } catch (e) {
        log("month weeks refresh error", String(e).slice(0, 120));
      }
    }
  };
  syncWeeks();
  restorers?.push(() => {
    raw.switchCalendarView = origSwitch;
    mo?.disconnect();
    delete raw.__mcMonthIsMultiweek;
    tabMulti.setAttribute("aria-controls", was.multiControls || "multiweek-view");
    tabMonth.setAttribute("value", was.value || "month");
    tabMonth.setAttribute("aria-controls", was.controls || "month-view");
    tabMulti.hidden = was.hidden;
    if (menuMulti) {
      menuMulti.hidden = !!was.menuHidden;
    }
    monthCmd?.removeAttribute("checked");
    try {
      defaults.setIntPref("calendar.weeks.inview", monthWeeksDefault);
      restoreOwnChoice("calendar.weeks.inview", MONTH_WEEKS);
      syncWeeks();
    } catch {} // Kandidat fürs Protokoll: Zahl der Wochen bleibt nach dem Entladen verstellt
  });
}

function appleEventLayout(win) {
  const doc = win.document;
  const grid = doc.getElementById("event-grid");
  if (!grid || grid.__mcApple || !win.calendarItem?.isEvent?.()) {
    return;
  }
  grid.__mcApple = true;
  const X = "http://www.w3.org/1999/xhtml";
  const body = grid.tBodies?.[0] || grid;
  const row = id => doc.getElementById(id);
  const calendarRow = doc.getElementById("item-calendar")?.closest("tr");
  // Teilnehmer: eigene Karte „Add Invitees“ (öffnet „Teilnehmer einladen“)
  const invRow = doc.createElementNS(X, "tr");
  invRow.id = "mc-invitees-row";
  const invTh = doc.createElementNS(X, "th");
  const invTd = doc.createElementNS(X, "td");
  const invBtn = doc.createElementNS(X, "button");
  invBtn.type = "button";
  invBtn.className = "mc-invitees";
  invBtn.addEventListener("click", () => win.editAttendees?.());
  invTd.append(invBtn);
  invRow.append(invTh, invTd);
  // Zeitkarte wie Apple Kalender: Beschriftungen „All Day:“, „Starts:“,
  // „Ends:“, „Repeat:“, „Alert:“, „Show As:“ rechtsbündig (Doppelpunkt per
  // CSS), alle Werte in einer Spalte – das Kästchen für „All Day“ steht
  // rechts neben seiner Beschriftung statt mit eigenem Text in der Wertespalte
  const label = (text, control) => {
    const l = doc.createXULElement("label");
    l.setAttribute("value", tr(text));
    if (control) {
      l.setAttribute("control", control);
    }
    return l;
  };
  const allTh = row("event-grid-allday-row")?.querySelector(":scope > th");
  if (allTh && row("event-all-day")) {
    allTh.replaceChildren(label("All Day", "event-all-day"));
    row("event-all-day").setAttribute("aria-label", tr("All Day"));
  }
  for (const [id, text] of [["event-grid-startdate-row", "Starts"], ["event-grid-enddate-row", "Ends"],
    ["event-grid-recurrence-row", "Repeat"], ["event-grid-alarm-row", "Alert"]]) {
    const l = row(id)?.querySelector(":scope > th label.event-only, :scope > th label:not(.todo-only)");
    l?.setAttribute("value", tr(text));
    // Tastenkürzel, dessen Buchstabe im neuen Text fehlt, stünde unter Linux
    // und Windows in Klammern dahinter („Ends (U):“) – dann weglassen
    const key = l?.getAttribute("accesskey");
    if (key && !tr(text).toLowerCase().includes(key.toLowerCase())) {
      l.removeAttribute("accesskey");
    }
  }
  // „Show As“ (frei/beschäftigt) als Zeile der Zeitkarte statt unten in der
  // Statuszeile; ändert über Thunderbirds eigenen Befehl im Fenster
  const pdoc = win.parent?.document;
  const busyItem = pdoc?.getElementById("options-freebusy-busy-menuitem") || pdoc?.getElementById("event-freebusy-busy-menuitem");
  const freeItem = pdoc?.getElementById("options-freebusy-free-menuitem") || pdoc?.getElementById("event-freebusy-free-menuitem");
  const busyLabel = pdoc?.getElementById("status-freebusy-busy-label");
  let showRow = null;
  if (busyItem && freeItem && busyLabel && win.parent.editShowTimeAs) {
    showRow = doc.createElementNS(X, "tr");
    showRow.id = "mc-showas-row";
    const th = doc.createElementNS(X, "th");
    const td = doc.createElementNS(X, "td");
    th.append(label("Show As", "mc-showas"));
    const ml = doc.createXULElement("menulist");
    ml.id = "mc-showas";
    ml.setAttribute("disable-on-readonly", "true");
    const pop = doc.createXULElement("menupopup");
    for (const [value, item] of [["OPAQUE", busyItem], ["TRANSPARENT", freeItem]]) {
      const mi = doc.createXULElement("menuitem");
      mi.setAttribute("label", item.getAttribute("label") || value);
      mi.setAttribute("value", value);
      pop.append(mi);
    }
    ml.append(pop);
    td.append(ml);
    showRow.append(th, td);
    body.append(showRow);
    const sync = () => {
      ml.value = busyLabel.hidden ? "TRANSPARENT" : "OPAQUE";
    };
    sync();
    new win.MutationObserver(sync).observe(busyLabel, { attributes: true, attributeFilter: ["hidden"] });
    ml.addEventListener("command", () => win.parent.editShowTimeAs({ getAttribute: () => ml.value }));
    pdoc.documentElement.setAttribute("mc-showas-row", "");
  }
  const cards = [
    ["title", ["event-grid-title-row"]],
    ["time", ["event-grid-allday-row", "event-grid-startdate-row", "event-grid-enddate-row", "event-grid-recurrence-row", "event-grid-alarm-row", showRow]],
    ["location", ["event-grid-location-row"]],
    ["invitees", [invRow]],
    ["calendar", [calendarRow]],
    ["category", ["event-grid-category-row"]],
    ["link", ["event-grid-link-row"]],
  ];
  // Reihenfolge nur per CSS (order in einer Flex-Spalte): beim Umhängen im Dokument
  // bauten sich Thunderbirds Datum/Uhrzeit-Felder ein zweites Mal auf
  body.append(invRow);
  let order = 0;
  for (const [name, rows] of cards) {
    const els = rows.map(r => (typeof r == "string" ? row(r) : r)).filter(Boolean);
    els.forEach((el, i) => {
      el.dataset.mcCard = name;
      el.toggleAttribute("data-mc-first", i == 0);
      el.toggleAttribute("data-mc-last", i == els.length - 1);
      el.style.order = String(++order);
    });
  }
  // Platzhalter wie Apple Kalender (Felder ohne Beschriftung)
  row("item-title")?.setAttribute("placeholder", tr("Title"));
  row("item-location")?.setAttribute("placeholder", tr("Add Location or Video Call"));
  // Teilnehmer-Karte: „Add Invitees“ bzw. die Namen der Eingeladenen
  const syncInvitees = () => {
    const list = (win.window.attendees || []).filter(a => !a.isOrganizer);
    invBtn.textContent = list.length ? list.map(a => a.commonName || a.toString().replace(/^mailto:/i, "")).join(", ") : tr("Add Invitees");
    invBtn.classList.toggle("mc-has", !!list.length);
    // Reiter unten nur, wenn es Anhänge oder Teilnehmer gibt (sonst wie Apple nur die Notiz)
    const attachments = doc.getElementById("attachment-link")?.itemCount || 0;
    doc.documentElement.toggleAttribute("mc-event-tabs", !!(attachments || list.length));
  };
  syncInvitees();
  const mo = new win.MutationObserver(syncInvitees);
  for (const el of [doc.getElementById("attachment-link"), doc.querySelector(".item-attendees-list-container"), doc.getElementById("event-grid-tab-attendees")]) {
    if (el) {
      mo.observe(el, { childList: true, subtree: true, attributes: true });
    }
  }
  // Streifen in der Kalenderfarbe links neben Titel und Zeitkarte
  const stripe = doc.createElementNS(X, "div");
  stripe.id = "mc-calendar-stripe";
  grid.append(stripe);
  const place = () => {
    const first = row("event-grid-title-row"), last = showRow || row("event-grid-alarm-row");
    const g = grid.getBoundingClientRect();
    if (!first || !last) {
      return;
    }
    stripe.style.top = `${first.getBoundingClientRect().top - g.top + 6}px`;
    stripe.style.height = `${Math.max(0, last.getBoundingClientRect().bottom - first.getBoundingClientRect().top - 12)}px`;
    let color = "";
    try {
      color = calendarColor(win.getCurrentCalendar?.(), "");
    } catch {} // gewollt: Farbe nicht lesbar, Akzentfarbe
    stripe.style.backgroundColor = color || "var(--mt-accent)";
    // dieselbe Farbe für das gewählte Feld der Uhrzeit (.mc-time-seg)
    doc.documentElement.style.setProperty("--mc-item-cal", color || "var(--mt-accent)");
  };
  new win.ResizeObserver(place).observe(grid);
  row("item-calendar")?.addEventListener("command", () => win.setTimeout(place, 0));
  place();
  // Notiz: Platzhalter im leeren Beschreibungsfeld
  const desc = doc.getElementById("item-description");
  const setNotesPlaceholder = () => {
    const b = desc?.contentDocument?.body;
    if (!b) {
      return;
    }
    b.setAttribute("data-mc-placeholder", tr("Add Notes or URL"));
    const update = () => b.classList.toggle("mc-empty", !b.textContent.trim() && !b.querySelector("img"));
    update();
    if (!b.__mcPlaceholder) {
      b.__mcPlaceholder = true;
      b.addEventListener("input", update);
      new desc.contentWindow.MutationObserver(update).observe(b, { childList: true, subtree: true, characterData: true });
    }
  };
  setNotesPlaceholder();
  desc?.addEventListener("load", () => win.setTimeout(setNotesPlaceholder, 0), true);
  win.setTimeout(setNotesPlaceholder, 500);
  doc.documentElement.setAttribute("mc-apple-event", "");
}

// Termin/Aufgabe: Beginn und Ende wie Apple Kalender nur in eine Richtung
// gekoppelt – Beginn verschieben nimmt das Ende mit (gleiche Dauer), Ende
// ändern ändert nur die Dauer. So macht es Thunderbird, solange sein
// Kopplungs-Knopf (Kettensymbol) aus ist; an schob er beim Ändern des Endes
// auch den Beginn mit, mehrtägige Termine ließen sich nicht anlegen. Knopf
// dauerhaft aus (auch ein früher gemerktes „an“) und per CSS ausgeblendet
function keepDurationOneWay(win) {
  const doc = win.document;
  const kdb = doc.getElementById("keepduration-button");
  if (!kdb) {
    return;
  }
  if (kdb.getAttribute("keep") != "false") {
    kdb.setAttribute("keep", "false");
    kdb.setAttribute("aria-pressed", "false");
  }
  doc.getElementById("link-image-top")?.setAttribute("keep", "false");
  doc.documentElement.setAttribute("mc-keep-duration", "");
}

// Uhrzeit im Termin wie Apple Kalender zum Eintippen: Stunden und Minuten
// (ggf. AM/PM) als Text, das gewählte Feld in der Kalenderfarbe hinterlegt.
// Tippen einer Ziffer in ein Feld: liefert neuen Wert [Stunde, Minute], den
// Zwischenstand (erste Ziffer, auf die zweite wird gewartet) und ob es zum
// nächsten Feld weitergeht – wie bei macOS-Uhrzeitfeldern
function timeTypeDigit(seg, buf, digit, [h, m], h12 = false) {
  const digits = buf + digit, n = Number(digits), d = Number(digit);
  if (seg == "m") {
    if (digits.length == 1) {
      return { value: [h, d], buf: d > 5 ? "" : digits, next: d > 5 };
    }
    return { value: [h, n], buf: "", next: true };
  }
  const max = h12 ? 12 : 23, pm = h >= 12;
  const hour = x => (h12 ? (x % 12) + (pm ? 12 : 0) : x);
  if (digits.length == 1) {
    if (d * 10 > max) {
      return { value: [hour(d), m], buf: "", next: true };
    }
    // (12 Stunden: „0“ allein ist keine Stunde, erst mit der zweiten Ziffer)
    return { value: h12 && d == 0 ? [h, m] : [hour(d), m], buf: digits, next: false };
  }
  if (n <= max && !(h12 && n == 0)) {
    return { value: [hour(n), m], buf: "", next: true };
  }
  // zweite Ziffer passt nicht (z. B. „2“, „7“): sie beginnt neu
  return timeTypeDigit(seg, "", digit, [h, m], h12);
}

// Name und Grenzen eines Teilfelds für Vorleser (Rolle spinbutton); Schlüssel
// sind englisch, tr() übersetzt beim Setzen
function segAria(kind, seg) {
  const t = {
    time: { h: ["Hour", 0, 23], m: ["Minute", 0, 59], ap: ["AM/PM", 0, 1] },
    date: { d: ["Day", 1, 31], m: ["Month", 1, 12], y: ["Year", 1, 9999] },
  }[kind][seg];
  return t ? { label: t[0], min: t[1], max: t[2] } : null;
}

function ariaSeg(el, kind, seg) {
  const a = segAria(kind, seg);
  if (a) {
    el.setAttribute("aria-label", tr(a.label));
    el.setAttribute("aria-valuemin", a.min);
    el.setAttribute("aria-valuemax", a.max);
  }
}

// Pfeil hoch/runter: nur das gewählte Feld ändert sich (Minuten 59 → 00 ohne
// die Stunde), AM/PM wechselt die Tageshälfte
function timeStep(seg, [h, m], dir) {
  if (seg == "m") {
    return [h, (m + dir + 60) % 60];
  }
  if (seg == "ap") {
    return [(h + 12) % 24, m];
  }
  return [(h + dir + 24) % 24, m];
}

// Uhrzeit als Text zum Eintippen: Klick wählt Stunden bzw. Minuten, Tab/→
// springt weiter, ↑/↓ und Mausrad ändern den Wert. io: { get() → [Stunde,
// Minute] | null, set([Stunde, Minute]), off() → bool } – für Thunderbirds
// timepicker (inlineTimeEdit) und das Schnellfenster
function timeSegEdit(win, io) {
  const doc = win.document, X = "http://www.w3.org/1999/xhtml";
  const fmt = new Services.intl.DateTimeFormat(undefined, { timeStyle: "short" });
  const parts = d => fmt.formatToParts(d);
  const box = doc.createElementNS(X, "span");
  box.className = "mc-time-edit";
  const segs = [];
  for (const part of parts(new Date(2000, 0, 1, 9, 0))) {
    const el = doc.createElementNS(X, "span");
    const seg = { hour: "h", minute: "m", dayPeriod: "ap" }[part.type];
    if (seg) {
      el.className = "mc-time-seg";
      el.dataset.seg = seg;
      el.tabIndex = 0;
      el.setAttribute("role", "spinbutton");
      ariaSeg(el, "time", seg);
      segs.push(el);
    } else {
      el.className = "mc-time-sep";
    }
    el.dataset.type = part.type;
    box.append(el);
  }
  const h12 = segs.some(el => el.dataset.seg == "ap");
  const off = () => io.off();
  const render = (value = io.get()) => {
    const [h, m] = value || [];
    if (!Number.isInteger(h)) {
      return;
    }
    const list = parts(new Date(2000, 0, 1, h, m));
    [...box.children].forEach((el, i) => {
      const part = list[i]?.type == el.dataset.type ? list[i] : list.find(p => p.type == el.dataset.type);
      if (part && el.textContent != part.value) {
        el.textContent = part.value;
      }
      if (el.dataset.seg) {
        el.setAttribute("aria-valuenow", el.dataset.seg == "h" ? h : el.dataset.seg == "m" ? m : h >= 12 ? 1 : 0);
        el.setAttribute("aria-valuetext", el.textContent);
      }
    });
  };
  const sync = () => {
    box.toggleAttribute("disabled", off());
    for (const el of segs) {
      el.tabIndex = off() ? -1 : 0;
    }
  };
  const write = value => {
    io.set(value); // meldet „change“ nur bei einer Änderung
    render();
  };
  // erste Ziffer, auf deren zweite gewartet wird: nur anzeigen, noch nicht
  // übernehmen (sonst sprang z. B. das Ende beim Tippen von „11“ kurz auf 01:00
  // vor den Beginn) – übernommen mit der zweiten Ziffer oder beim Weitergehen
  let buf = "", pending = null;
  const commit = () => {
    if (pending) {
      const value = pending;
      pending = null;
      write(value);
    }
  };
  // Angefangenes verwerfen: eine Uhrzeit aus der Auswahlliste gilt stattdessen
  const drop = () => {
    pending = null;
    buf = "";
    render();
  };
  // gewähltes Feld als Merkmal (nicht :focus – das gilt nur im aktiven Fenster)
  const mark = target => {
    for (const el of segs) {
      el.toggleAttribute("selected", el == target);
    }
  };
  const pick = el => {
    if (el) {
      commit();
      buf = "";
      el.focus();
      mark(el);
    }
  };
  box.addEventListener("focusin", event => {
    commit();
    buf = "";
    mark(event.target);
  });
  box.addEventListener("focusout", event => {
    if (!box.contains(event.relatedTarget)) {
      commit();
      for (const el of segs) {
        el.removeAttribute("selected");
      }
    }
  });
  box.addEventListener("mousedown", event => {
    if (event.button != 0 || off()) {
      return;
    }
    event.preventDefault();
    const seg = event.target.closest?.(".mc-time-seg");
    const r = box.getBoundingClientRect();
    pick(seg || (event.clientX < r.left + r.width / 2 ? segs[0] : segs[1]) || segs[0]);
  });
  box.addEventListener("keydown", event => {
    const el = event.target.closest?.(".mc-time-seg");
    if (!el || off() || event.metaKey || event.ctrlKey || event.altKey) {
      return;
    }
    const seg = el.dataset.seg, value = io.get(), i = segs.indexOf(el);
    if (!value) {
      return;
    }
    let handled = true;
    if (/^[0-9]$/.test(event.key) && seg != "ap") {
      const r = timeTypeDigit(seg, buf, event.key, pending || value, h12);
      buf = r.buf;
      if (r.buf) {
        pending = r.value;
        render(pending);
      } else {
        pending = null;
        write(r.value);
      }
      if (r.next && segs[i + 1]) {
        pick(segs[i + 1]);
      }
    } else if (seg == "ap" && /^[ap]$/i.test(event.key)) {
      const pm = event.key.toLowerCase() == "p";
      if (pm != value[0] >= 12) {
        write(timeStep("ap", value, 1));
      }
    } else if (event.key == "ArrowUp" || event.key == "ArrowDown") {
      commit();
      buf = "";
      write(timeStep(seg, io.get(), event.key == "ArrowUp" ? 1 : -1));
    } else if (event.key == "ArrowLeft" || event.key == "ArrowRight") {
      pick(segs[i + (event.key == "ArrowRight" ? 1 : -1)]);
    } else if (event.key == "Backspace" || event.key == "Delete") {
      drop();
    } else {
      // Eingabe, Tab o. ä.: Angefangenes übernehmen
      commit();
      handled = false;
    }
    if (handled) {
      event.preventDefault();
      event.stopPropagation();
    }
  });
  // Mausrad über Stunden bzw. Minuten (linke/rechte Hälfte): je Rastung eine
  // Einheit; Trackpad-Schritte werden aufsummiert (~40 px je Einheit)
  let sum = 0;
  box.addEventListener("wheel", event => {
    if (off() || !event.deltaY) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    sum += event.deltaMode == 0 ? event.deltaY / 40 : Math.sign(event.deltaY);
    const units = Math.trunc(sum);
    if (!units) {
      return;
    }
    sum -= units;
    const r = box.getBoundingClientRect();
    const onHour = event.clientX < r.left + r.width / 2;
    // von der angefangenen Ziffer weiter (wie ↑/↓), sonst überschriebe sie den Wert später
    const [h, m] = pending || io.get() || [0, 0];
    pending = null;
    buf = "";
    // Rad nach oben (deltaY < 0) zählt hoch, wie bei macOS-Uhrzeitfeldern
    const total = ((onHour ? h * 60 + m - units * 60 : h * 60 + m - units) % 1440 + 1440) % 1440;
    write([Math.floor(total / 60), total % 60]);
  }, { passive: false });
  render();
  sync();
  return { box, segs, pick, drop, render, sync };
}

// Uhrzeitfeld eines Thunderbird-timepickers als Text zum Eintippen: ersetzt
// dessen Auswahlfeld (bleibt verborgen und hält den Wert)
function inlineTimeEdit(win, tp, set = v => (tp.value = v)) {
  const edit = timeSegEdit(win, {
    get: () => tp.value,
    set,
    off: () => tp.hasAttribute("disabled") || tp.hidden,
  });
  // neuer Wert von Thunderbird: danach (Stunden/Minuten stehen erst nach dem
  // Setzer fest) neu zeichnen
  afterInputBoxValue(tp, () => edit.render());
  new win.MutationObserver(edit.sync).observe(tp, { attributes: true, attributeFilter: ["disabled", "hidden"] });
  tp.append(edit.box);
  tp.setAttribute("mc-inline", "");
  tp.focus = () => edit.pick(edit.segs[0]);
  return edit;
}

// Ende nach einer eingetippten Uhrzeit [Stunde, Minute]: Liegt sie am Tag
// des Beginns vor dem Beginn, gilt der Folgetag (22:00 bis „01:00“ → 3
// Stunden) statt des Hinweises „Ende vor Beginn“. Ein Termin unter 24 Stunden
// rechnet vom Tag des Beginns aus (ein schon auf den Folgetag gesprungenes
// Ende kommt so zurück, wenn die Uhrzeit wieder nach dem Beginn liegt – auch
// beim Tippen von Stunden und dann Minuten); ein längerer behält seinen Endtag
function endFromTime(start, end, [h, m]) {
  // (nach der Uhr gerechnet: der Tag einer Zeitumstellung hat 23 oder 25 Stunden)
  const wall = d => Date.UTC(d.getFullYear(), d.getMonth(), d.getDate(), ...wallHM(d));
  const span = wall(end) - wall(start);
  const t = new Date((span >= 0 && span < 86400000 ? start : end).getTime());
  t.setHours(h, m, 0, 0);
  if (t < start && t.getFullYear() == start.getFullYear() && t.getMonth() == start.getMonth() &&
      t.getDate() == start.getDate()) {
    t.setDate(t.getDate() + 1);
  }
  return t;
}

// Dauer für die Auswahlliste der Endzeit: „30 minutes“, „1 hour“, „1,5 hours“
// (Dezimalzeichen nach der Region des Systems)
function durationText(minutes, locale = regionLocale()) {
  if (minutes < 60) {
    return tr("{n} minutes", { n: minutes });
  }
  if (minutes == 60) {
    return tr("1 hour");
  }
  return tr("{n} hours", { n: new Intl.NumberFormat(locale, { maximumFractionDigits: 2 }).format(minutes / 60) });
}

// Endzeit im Termin wie Apple Kalender: Klick in die Uhrzeit des Endes zeigt
// darunter die nächsten sechs Zeiten im 30-Minuten-Raster ab dem Beginn mit
// der Dauer, die aktuelle mit Häkchen; Tippen geht weiter (die Liste nimmt
// keine Tasten), Klick auf eine Zeile setzt das Ende – auch über Mitternacht
function endTimeList(win, dtp, edit) {
  const doc = win.document;
  const dp = dtp.querySelector("datepicker"), tp = dtp.querySelector("timepicker");
  const list = endTimeMenu(win, edit, {
    start: () => doc.getElementById("event-starttime")?.value,
    end: () => dtp.value,
    // Reihenfolge so, dass das Ende zwischendurch nie vor dem Beginn liegt
    set: t => {
      const date = () => (dp.value = t), time = () => (tp.value = [t.getHours(), t.getMinutes()]);
      if (t > dtp.value) {
        date();
        time();
      } else {
        time();
        date();
      }
    },
    // nur im Termin-Fenster (nicht „Teilnehmer einladen“), nicht ganztägig
    usable: () => doc.documentElement.hasAttribute("mc-apple-event") && !tp.hasAttribute("disabled") &&
      !!doc.getElementById("event-starttime")?.value?.getTime,
  });
  dtp.addEventListener("change", list.__mcRefill);
  return list;
}

let endListCount = 0;

// Liste der Endzeit für ein Uhrzeitfeld (Termin-Dialog und Schnellfenster):
// io.start()/io.end() liefern die Zeitpunkte, io.set(t) setzt das Ende,
// io.usable() sagt, ob die Liste gerade passt (nicht ganztägig); host: das
// Popover, in dem das Feld steht (die Liste als dessen Kind, sonst läge sie
// darunter)
function endTimeMenu(win, edit, io, host = null) {
  const doc = win.document;
  const fmt = new Services.intl.DateTimeFormat(undefined, { timeStyle: "short" });
  const list = doc.createXULElement("menupopup");
  list.className = "mc-end-list";
  list.setAttribute("ignorekeys", "true");
  list.id = `mc-end-list-${++endListCount}`; // ids der Zeilen für Vorleser
  (host || doc.querySelector("popupset") || doc.documentElement).append(list);
  let zeiten = []; // Uhrzeiten der Zeilen
  const fill = () => {
    const start = io.start(), end = io.end();
    list.replaceChildren();
    zeiten = [];
    for (let k = 1; k <= 6; k++) {
      // (io.plus/instant/label: Schnellfenster rechnet in seiner Zeitzone)
      const t = io.plus ? io.plus(start, k * 30) : new Date(start.getTime() + k * 30 * 60000);
      zeiten.push(t);
      const item = doc.createXULElement("menuitem");
      item.id = `${list.id}-${k}`;
      item.setAttribute("type", "checkbox");
      item.setAttribute("label", io.label ? io.label(t) : fmt.format(t));
      item.setAttribute("acceltext", durationText(k * 30));
      const at = io.instant || (x => x.getTime());
      if (end && at(t) == at(end)) {
        item.setAttribute("checked", "true");
      }
      item.addEventListener("command", () => {
        edit.drop(); // angefangene Ziffer, sonst überschreibt sie die Wahl beim Verlassen des Felds
        io.set(t);
      });
      list.append(item);
    }
  };
  edit.box.addEventListener("mousedown", event => {
    if (event.button != 0 || !io.usable() || list.state == "open" || list.state == "showing") {
      return;
    }
    aktiv = -1;
    perTaste = false;
    fill();
    // knapp unter dem Feld, die Zeiten der Liste etwas links der Uhrzeit des
    // Feldes (Häkchen-Spalte davor)
    list.openPopup(edit.box, "after_start", -40, 0, false, false);
  });
  // geänderte Zeiten bei offener Liste: Häkchen und Zeiten nachziehen
  list.__mcRefill = () => {
    if (list.state == "open" && io.usable()) {
      fill();
      aktiv = perTaste ? [...list.children].findIndex(m => m.hasAttribute("checked")) : -1;
      zeigeAktiv();
    }
  };
  edit.box.addEventListener("focusout", event => {
    if (!edit.box.contains(event.relatedTarget)) {
      list.hidePopup();
    }
  });
  // Tastenweg: Alt+↓ öffnet die Liste, ↑/↓ wählen, Eingabetaste übernimmt, Esc schließt; eigene Auswahl, weil die Liste
  // keine Tasten nimmt (ignorekeys)
  let aktiv = -1;
  let perTaste = false; // Liste mit Alt+↓ geöffnet: nur dann gehören Pfeile und Eingabetaste der Liste
  function zeigeAktiv() {
    [...list.children].forEach((m, i) => (i == aktiv ? m.setAttribute("_moz-menuactive", "true") : m.removeAttribute("_moz-menuactive")));
    // Vorleser: das Feld mit dem Fokus nennt die gewählte Zeile
    nenne(list.children[aktiv]?.id);
  }
  function nenne(id) {
    for (const seg of edit.box.querySelectorAll(".mc-time-seg")) {
      if (id && seg == doc.activeElement) {
        seg.setAttribute("aria-activedescendant", id);
      } else {
        seg.removeAttribute("aria-activedescendant");
      }
    }
  }
  // zu (Wahl, Esc, Klick daneben, Fokus weg): keine Zeile mehr
  list.addEventListener("popuphidden", event => {
    if (event.target == list && list.state == "closed") {
      nenne(null);
    }
  });
  edit.box.addEventListener("keydown", event => {
    const offen = list.state == "open";
    if (event.key == "ArrowDown" && event.altKey && !offen && list.state != "showing" && io.usable()) {
      edit.pick(event.target.closest?.(".mc-time-seg")); // angefangene Ziffer zuerst übernehmen, sonst überschreibt sie später die Wahl aus der Liste
      perTaste = true;
      fill();
      aktiv = [...list.children].findIndex(m => m.hasAttribute("checked"));
      list.openPopup(edit.box, "after_start", -40, 0, false, false);
      zeigeAktiv();
    } else if (offen && perTaste && (event.key == "ArrowDown" || event.key == "ArrowUp")) {
      aktiv = Math.max(0, Math.min(list.children.length - 1, aktiv + (event.key == "ArrowDown" ? 1 : -1)));
      zeigeAktiv();
    } else if (offen && perTaste && event.key == "Enter" && aktiv >= 0) {
      // Wahl als Zeitpunkt merken: pick kann __mcRefill auslösen und aktiv neu setzen
      const gewaehlt = zeiten[aktiv];
      edit.pick(event.target.closest?.(".mc-time-seg")); // angefangene Ziffer zuerst übernehmen
      io.set(gewaehlt);
      list.hidePopup();
    } else if (event.key == "Escape" && offen) {
      list.hidePopup();
    } else {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
  }, true);
  return list;
}

// Datum im Termin wie Apple Kalender zum Eintippen: Tag, Monat und Jahr als
// Text im Format des Systems, das gewählte Feld in der Kalenderfarbe; darunter
// ein kleiner Monatskalender. Werte als [Jahr, Monat (0–11), Tag]
// Datum aus einem anderen Fenster (instanceof gilt nur im eigenen)
function isDate(t) {
  return typeof t?.getTime == "function" && !isNaN(t.getTime());
}

function daysInMonth(y, m) {
  const d = new Date(2000, 0, 1);
  d.setFullYear(y, m + 1, 0);
  return d.getDate();
}

// Tag passend zum Monat (31. → 30. bzw. 28./29.)
function clampDate([y, m, d]) {
  return [y, m, Math.min(d, daysInMonth(y, m))];
}

// Tippen einer Ziffer in Tag („d“), Monat („m“) oder Jahr („y“): neuer Wert,
// Zwischenstand (Ziffern, auf deren Rest gewartet wird) und ob es zum
// nächsten Feld weitergeht – wie bei macOS-Datumsfeldern. Ein angefangenes
// Jahr (1–3 Ziffern) steht roh im Wert; dateFinish macht daraus ein Jahr.
// wish: der zuletzt getippte Tag (1–31), auch wenn ihn der Monat von eben nicht
// hat („31“ im November: gezeigt 30, gewünscht 31) – Monat und Jahr danach
// rechnen mit ihm, sonst würde aus „31122026“ der 30.12. bzw. 11.02.
function dateTypeDigit(seg, buf, digit, [y, m, d], wish = 0) {
  const digits = buf + digit, n = Number(digits), k = Number(digit);
  const day = wish || d;
  if (seg == "y") {
    if (digits.length >= 4) {
      return { value: clampDate([Number(digits.slice(-4)), m, day]), buf: "", next: true, wish };
    }
    return { value: [n, m, day], buf: digits, next: false, wish };
  }
  // Tag: beim Tippen immer bis 31 (der Monat kommt bei „Tag vorn“ erst danach)
  const max = seg == "d" ? 31 : 12;
  const put = v => clampDate(seg == "d" ? [y, m, v] : [y, v - 1, day]);
  const keep = v => (seg == "d" ? v : wish);
  if (digits.length == 1) {
    if (k * 10 > max) {
      return { value: put(k), buf: "", next: true, wish: keep(k) };
    }
    // „0“ allein ist kein Tag/Monat: erst mit der zweiten Ziffer
    return { value: k ? put(k) : [y, m, d], buf: digits, next: false, wish: k ? keep(k) : wish };
  }
  if (n >= 1 && n <= max) {
    return { value: put(n), buf: "", next: true, wish: keep(n) };
  }
  // zweite Ziffer passt nicht (z. B. „35“): sie beginnt neu
  return dateTypeDigit(seg, "", digit, [y, m, d], wish);
}

// angefangenes Jahr übernehmen: zweistellig wie Thunderbird als 20xx
function dateFinish([y, m, d]) {
  return clampDate([y < 100 ? 2000 + y : y, m, d]);
}

// Pfeil hoch/runter: nur das gewählte Feld ändert sich (Tag 31 → 1 ohne den
// Monat, Dezember → Januar ohne das Jahr)
function dateStep(seg, [y, m, d], dir) {
  if (seg == "d") {
    const n = daysInMonth(y, m);
    return [y, m, ((d - 1 + dir) % n + n) % n + 1];
  }
  if (seg == "m") {
    return clampDate([y, (m + dir + 12) % 12, d]);
  }
  return clampDate([y + dir, m, d]);
}

// Wochen des kleinen Monatskalenders: immer sechs Zeilen (die Fläche springt
// beim Blättern nicht), beginnend am ersten Wochentag (0 = Sonntag)
function monthWeeks(y, m, weekStart = 1) {
  const first = new Date(2000, 0, 1);
  first.setFullYear(y, m, 1);
  const lead = (first.getDay() - weekStart + 7) % 7;
  const weeks = [];
  for (let w = 0; w < 6; w++) {
    const week = [];
    for (let i = 0; i < 7; i++) {
      const t = new Date(2000, 0, 1);
      t.setFullYear(y, m, 1 + w * 7 + i - lead);
      week.push([t.getFullYear(), t.getMonth(), t.getDate()]);
    }
    weeks.push(week);
  }
  return weeks;
}

// Thunderbird schreibt jeden neuen Wert eines date-/timepickers über
// _inputBoxValue ins (verborgene) Auswahlfeld – danach fn aufrufen
function afterInputBoxValue(picker, fn) {
  let proto = Object.getPrototypeOf(picker), desc = null;
  while (proto && !(desc = Object.getOwnPropertyDescriptor(proto, "_inputBoxValue"))) {
    proto = Object.getPrototypeOf(proto);
  }
  if (desc?.set) {
    Object.defineProperty(picker, "_inputBoxValue", {
      configurable: true,
      get() {
        return desc.get.call(this);
      },
      set(v) {
        desc.set.call(this, v);
        Promise.resolve().then(fn);
      },
    });
  }
}

// Terminerinnerungen wie bei Apple Kalender als Mitteilung des Systems statt
// Thunderbirds Erinnerungsfenster. start() schaltet das Fenster als Vorgabe
// ab (calendar.alarms.show – wer es selbst eingeschaltet hat, behält es, dann
// zeigt Thunderbird wie bisher sein Fenster) und beobachtet die Erinnerungen:
// je Erinnerung eine Mitteilung mit Titel, Zeit und Ort, Klick öffnet den
// Termin. Danach gilt sie als erledigt wie mit „Dismiss“ im Fenster – sonst
// käme sie beim nächsten Start als verpasst wieder. Den Ton spielt weiter
// Thunderbird (calendar.alarms.playsound).
// Scheitert dieses Speichern (der Server lehnt die Änderung ab), meldet Thunderbird das mit einem Fehlerfenster
// „error writing to the calendar“ – hier käme es von selbst, ohne dass jemand etwas geändert hat. Solange das eigene
// Speichern läuft, schließt quietWriteError() dieses Fenster für diesen Kalender gleich wieder; die Erinnerung
// führt Thunderbird danach selbst als erledigt (Liste der ignorierten Erinnerungen). Fehler bei Änderungen des
// Nutzers zeigt Thunderbird wie bisher.
// Ist der Termin (oder seine Serie) gerade in einem Bearbeiten-Fenster offen, kommt die Mitteilung wie sonst, „erledigt“
// wird aber erst nach dem Schließen in den dann aktuellen Termin geschrieben (hold, release): sonst fragt Thunderbird
// im Fenster nach fremden Änderungen und verwirft auf Wunsch die Eingabe. Wird Thunderbird vorher beendet, meldet sich
// die Erinnerung nach dem Neustart noch einmal.
// alerts: Mitteilungsdienst (Tests setzen einen eigenen)
const ALARM_SHOW_PREF = "calendar.alarms.show";
const AlarmAlerts = {
  alerts: null,
  observer: null,
  service: null,
  showBefore: null,
  // Namen der Kalender, in die gerade das eigene „erledigt“ geschrieben wird (Name → Anzahl)
  writing: new Map(),
  // Thunderbirds dismissAlarm nimmt die Zeitgeber ALLER Erinnerungen des Termins weg und stellt die übrigen nur neu,
  // wenn das Speichern gelingt (schreibgeschützter Kalender oder abgelehntes Speichern: die zweite Erinnerung käme
  // nie; wann genau er sie wegnimmt, hängt von der Version ab). Deshalb stellt halo.spaces für die übrigen
  // Erinnerungen eigene Zeitgeber, unabhängig von Thunderbirds Liste: own (Schlüssel → { at, timer }), seen (Schlüssel →
  // Zeit der letzten Mitteilung), damit keine Erinnerung doppelt kommt, wenn Thunderbird sie doch selbst meldet.
  own: new Map(),
  seen: new Map(),
  // Zuschlag auf den eigenen Zeitgeber: Thunderbird meldet zuerst, wenn er die Erinnerung noch selbst gestellt hat
  KEEP_LATE_MS: 1500,
  // weiter voraus stellt halo.spaces keine eigenen Zeitgeber (Thunderbird lädt seine Erinnerungen regelmäßig neu)
  KEEP_AHEAD_MS: 6 * 3600 * 1000,
  // spätestens so oft sieht ein eigener Zeitgeber auf die Uhr: im Ruhezustand kann er stehen bleiben und käme sonst
  // um die Schlafzeit zu spät (Thunderbird stellt seine beim Aufwachen neu)
  KEEP_STEP_MS: 60000,
  // zurückgestelltes „erledigt“ (Bearbeiten-Fenster offen): Schlüssel → { item, alarm, snooze, zu }
  pending: new Map(),
  pendingTimer: null,
  PENDING_MS: 1000,
  // ohne Kalender: auch nach einem Wechsel des Kalenders im Fenster dieselbe Erinnerung
  pendingKey(item, alarm) {
    return `${item.id}|${item.recurrenceId?.nativeTime ?? ""}|${alarm.icalString}`;
  },
  key(item, alarm) {
    return `${item.hashId}|${alarm.icalString}`;
  },
  // Zeitpunkt einer Erinnerung in ms seit 1970 (ganztägige und schwebende Zeiten in der Zeitzone des Nutzers,
  // wie Thunderbirds addAlarmsForItem); null ohne Zeit
  alarmMs(item, alarm) {
    const { cal } = ChromeUtils.importESModule("resource:///modules/calendar/calUtils.sys.mjs");
    const d = cal.alarms.calculateAlarmDate(item, alarm);
    return d ? this.dateMs(cal, d) : null;
  },
  dateMs(cal, d) {
    if (d.isDate || d.timezone?.isFloating) {
      d = d.getInTimezone(cal.dtz.defaultTimezone);
      d.isDate = false;
    }
    return d.nativeTime / 1000;
  },
  // Termin schon zu Ende bzw. Aufgabe schon fällig gewesen? (ohne Zeit: nein)
  over(item) {
    const { cal } = ChromeUtils.importESModule("resource:///modules/calendar/calUtils.sys.mjs");
    const d = item.endDate || item.dueDate || item.startDate || item.entryDate;
    return !!d && this.dateMs(cal, d) < Date.now();
  },
  // nach einer Mitteilung: für die übrigen, noch kommenden Erinnerungen desselben Termins eigene Zeitgeber stellen
  keep(item, fired) {
    let alarms = [];
    try {
      alarms = item.getAlarms();
    } catch (e) {
      log("alarm keep error", String(e).slice(0, 120));
    }
    const now = Date.now();
    for (const alarm of alarms) {
      if (alarm.action != "DISPLAY" || alarm.icalString == fired.icalString) {
        continue;
      }
      let at = null;
      try {
        at = this.alarmMs(item, alarm);
      } catch (e) {
        log("alarm keep time error", String(e).slice(0, 120));
      }
      if (at != null && at > now) {
        this.arm(item, alarm, at);
      }
    }
  },
  // eigener Zeitgeber für die Zeit at; einer zu einer anderen Zeit (Termin verschoben) wird ersetzt
  arm(item, alarm, at) {
    const key = this.key(item, alarm), old = this.own.get(key);
    if (at - Date.now() > this.KEEP_AHEAD_MS || old?.at == at) {
      return;
    }
    clearTimeout(old?.timer);
    const entry = { at, timer: null };
    const tick = () => {
      const rest = at + this.KEEP_LATE_MS - Date.now();
      if (rest > 0) {
        entry.timer = setTimeout(tick, Math.min(rest, this.KEEP_STEP_MS));
        return;
      }
      this.own.delete(key);
      this.fire(key, item, alarm, at).catch(e => log("alarm keep fire error", String(e).slice(0, 120)));
    };
    this.own.set(key, entry);
    tick();
  },
  // der Termin bzw. das Vorkommen, wie es jetzt im Kalender steht; null, wenn es das nicht mehr gibt
  async current(calendar, item) {
    const fresh = await calendar.getItem(item.id);
    if (!fresh || !item.recurrenceId) {
      return fresh || null;
    }
    const info = fresh.recurrenceInfo;
    const rid = item.recurrenceId;
    // getOccurrenceFor liefert auch für gelöschte Tage ein Vorkommen: nur, wenn es noch besteht
    // (Ausnahme für diesen Tag oder Treffer im Bereich von einer Sekunde)
    let besteht = false;
    try {
      if (info?.getExceptionFor?.(rid)) {
        besteht = true;
      } else if (info) {
        // Bereich eine Sekunde (ganztägig: einen Tag) vor bis nach dem Vorkommen, ohne Höchstzahl: bei reinem Datum
        // wirkt „second += 1“ nicht, bei Anfang = Ende und bei Höchstzahl 1 findet Thunderbird das Vorkommen nicht
        const { cal } = ChromeUtils.importESModule("resource:///modules/calendar/calUtils.sys.mjs");
        const von = rid.clone();
        const bis = rid.clone();
        von.addDuration(cal.createDuration(rid.isDate ? "-P1D" : "-PT1S"));
        bis.addDuration(cal.createDuration(rid.isDate ? "P1D" : "PT1S"));
        besteht = (info.getOccurrences(von, bis, 0) || []).some(o => o.recurrenceId && o.recurrenceId.compare(rid) == 0);
      }
    } catch (e) {
      log("alarm occurrence check error", String(e).slice(0, 120));
      besteht = true;
    }
    return besteht ? info.getOccurrenceFor(rid) || null : null;
  },
  // Klick auf die Mitteilung: den Termin öffnen, wie er jetzt im Kalender steht. Der gemeldete Stand ist schon durch
  // „erledigt“ überholt: aus ihm bearbeitet, lehnte ein lokaler Kalender das Sichern ab, ein Serverkalender verlor
  // Neueres. Inzwischen gelöscht: nur das Fenster nach vorn
  openCurrent(cal, item) {
    const show = it => {
      const w = cal.window.getCalendarWindow();
      it ? w?.openEventDialogForViewing(it) : w?.focus();
    };
    if (!item.calendar?.getItem) {
      return show(item);
    }
    return this.current(item.calendar, item).catch(e => {
      log("alarm open current error", String(e).slice(0, 120));
      return item;
    }).then(show);
  },
  // eigener Zeitgeber abgelaufen: nur melden, wenn Thunderbird es nicht selbst getan hat und den Termin samt
  // dieser Erinnerung noch gibt (gelöscht, abgesagt, Kalender aus oder Erinnerung geändert: nichts).
  // planned: Zeit, für die der Zeitgeber gestellt war
  async fire(key, item, alarm, planned) {
    const observer = this.observer;
    if (!observer) {
      return;
    }
    const calendar = item.calendar;
    if (!calendar || calendar.getProperty("disabled") || calendar.getProperty("suppressAlarms")) {
      return;
    }
    let fresh = null;
    try {
      fresh = await this.current(calendar, item);
    } catch (e) {
      // gerade nicht lesbar (Server weg): mit dem zuletzt bekannten Stand melden, außer der Kalender ist entfernt
      log("alarm keep read error", String(e).slice(0, 120));
      const { cal } = ChromeUtils.importESModule("resource:///modules/calendar/calUtils.sys.mjs");
      fresh = cal.manager.getCalendarById(calendar.id) ? item : null;
    }
    // während des Lesens abgeschaltet; erledigte Aufgaben melden nicht (wie Thunderbird)
    if (this.observer != observer || !fresh || fresh.status == "CANCELLED" || fresh.isCompleted) {
      return;
    }
    const same = fresh.getAlarms().find(a => a.action == "DISPLAY" && a.icalString == alarm.icalString);
    const at = same ? this.alarmMs(fresh, same) : null;
    // zu dieser Zeit schon gemeldet; eine Mitteilung zur Zeit vor dem Verschieben zählt nicht
    if (at == null || (this.seen.get(key) ?? -Infinity) >= at - 60000) {
      return;
    }
    const late = Date.now() - at;
    if (late < -60000 - this.KEEP_LATE_MS) {
      // auf später verschoben: zur neuen Zeit
      this.arm(fresh, same, at);
      return;
    }
    // zu spät: nach einem Ruhezustand noch melden, solange der Termin nicht vorbei ist (wie Thunderbird); auf früher
    // verschoben: das meldet Thunderbird beim Ändern selbst
    if (late > 60000 + this.KEEP_LATE_MS && ((planned ?? at) != at || this.over(fresh))) {
      return;
    }
    this.onAlarm(fresh, same);
  },
  // steht der Termin oder seine Serie gerade in einem Bearbeiten-Fenster? (Termine öffnen sich nie im Tab, siehe
  // CAL_FIXED_PREFS; die Zusammenfassung zum Ansehen speichert nichts und hat einen anderen Fenstertyp)
  editing(item) {
    try {
      for (const win of Services.wm.getEnumerator("Calendar:EventDialog")) {
        const shown = win.document.getElementById("calendar-item-panel-iframe")?.contentWindow?.calendarItem
          || win.arguments?.[0]?.calendarEvent;
        if (!win.closed && shown?.id == item.id) {
          return true;
        }
      }
    } catch (e) {
      log("alarm editor check error", String(e).slice(0, 120));
    }
    return false;
  },
  // Wert des Aufschiebens („Snooze“) für diesen Termin bzw. dieses Vorkommen
  snoozeOf(item) {
    const name = item.recurrenceId ? `X-MOZ-SNOOZE-TIME-${item.recurrenceId.nativeTime}` : "X-MOZ-SNOOZE-TIME";
    return String((item.parentItem || item).getProperty(name) ?? "");
  },
  hold(item, alarm) {
    this.pending.set(this.pendingKey(item, alarm), { item, alarm, snooze: this.snoozeOf(item), zu: 0 });
    this.pendingTimer ??= setTimeout(() => this.release(), this.PENDING_MS);
  },
  // zurückgestellte „erledigt“ schreiben, sobald das Fenster zu ist
  async release() {
    for (const [key, held] of [...this.pending]) {
      try {
        if (this.editing(held.item)) {
          held.zu = 0;
          continue;
        }
        // erst beim zweiten Mal: Thunderbird speichert noch, während das Fenster schon zu ist
        if (++held.zu < 2) {
          continue;
        }
        const own = held.item.calendar;
        let fresh = await this.current(own, held.item);
        if (!fresh) {
          // im Fenster in einen anderen Kalender verschoben?
          const { cal } = ChromeUtils.importESModule("resource:///modules/calendar/calUtils.sys.mjs");
          for (const other of cal.manager.getCalendars()) {
            if (other.id != own.id && !other.getProperty("disabled") && (fresh = await this.current(other, held.item))) {
              break;
            }
          }
        }
        // inzwischen abgeschaltet oder wieder geöffnet: liegen lassen
        if (this.pending.get(key) != held || (fresh && this.editing(fresh))) {
          continue;
        }
        // gelöscht: nichts zu schreiben; inzwischen neu aufgeschoben: das Aufschieben nicht wieder entfernen
        if (fresh && this.snoozeOf(fresh) == held.snooze) {
          await this.dismiss(fresh, held.alarm);
        }
      } catch (e) {
        log("alarm held dismiss error", String(e).slice(0, 120));
      }
      this.pending.delete(key);
    }
    this.pendingTimer = this.observer && this.pending.size ? setTimeout(() => this.release(), this.PENDING_MS) : null;
  },
  // wie „Dismiss“ im Erinnerungsfenster (wiederholte Termine: nur dieses Vorkommen)
  dismiss(item, alarm) {
    if (this.editing(item)) {
      this.hold(item, alarm);
      return Promise.resolve();
    }
    try {
      this.keep(item, alarm);
    } catch (e) {
      log("alarm keep error", String(e).slice(0, 120));
    }
    const name = item.calendar?.name || "";
    const done = () => {
      const n = (this.writing.get(name) || 1) - 1;
      n > 0 ? this.writing.set(name, n) : this.writing.delete(name);
    };
    this.writing.set(name, (this.writing.get(name) || 0) + 1);
    let job = null;
    try {
      job = this.service.dismissAlarm(item, alarm);
    } catch (e) {
      log("alarm dismiss error", String(e).slice(0, 120));
    }
    // Kalender mit Offline-Kopie melden den Fehler erst nach der Antwort: zwei Sekunden Nachlauf
    const written = Promise.resolve(job).catch(e => log("alarm dismiss error", String(e).slice(0, 120)));
    written.finally(() => setTimeout(done, 2000));
    return written;
  },
  // Thunderbirds Fehlerfenster (calendar-error-prompt) zu einem Schreibfehler, den das eigene Speichern ausgelöst
  // hat: nach dem Laden schließen (erst dann vergisst Thunderbird die Meldung wieder und zeigt die nächste gleiche)
  quietWriteError(win) {
    try {
      const args = win.arguments?.[0]?.QueryInterface(Ci.nsIDialogParamBlock);
      if (!args || args.GetString(1) != "MODIFICATION_FAILED" || ![...this.writing.keys()].some(n => n && args.GetString(0).includes(n))) {
        return false;
      }
      // nur die Fehlernummern: der Text kann die Antwort des Kalenderservers enthalten
      log("alarm dismiss failed, error window closed", (args.GetString(2).match(/\b(?:0x[0-9a-f]{8}|[1-5]\d\d)\b/gi) || []).join(" "));
      const close = () => win.close();
      win.document.readyState == "complete" ? close() : win.addEventListener("load", close, { once: true });
      return true;
    } catch (e) {
      log("alarm error window", String(e).slice(0, 120));
      return false;
    }
  },
  start() {
    if (this.observer) {
      return;
    }
    const defaults = Services.prefs.getDefaultBranch("");
    this.showBefore = defaults.getBoolPref(ALARM_SHOW_PREF, true);
    rememberOwnChoice(ALARM_SHOW_PREF, false, this.showBefore);
    defaults.setBoolPref(ALARM_SHOW_PREF, false);
    try {
      this.service = Cc["@mozilla.org/calendar/alarm-service;1"].getService(Ci.calIAlarmService);
      this.observer = {
        QueryInterface: ChromeUtils.generateQI(["calIAlarmServiceObserver"]),
        onAlarm: (item, alarm) => this.onAlarm(item, alarm),
        onNotification() {},
        onRemoveAlarmsByItem() {},
        onRemoveAlarmsByCalendar() {},
        onAlarmsLoaded() {},
      };
      this.service.addObserver(this.observer);
      // (U13bA) Thunderbird stellt für archivierte Aufgaben gar keinen Wecker (sonst spielte es den Ton trotzdem)
      const svc = this.service.wrappedJSObject;
      if (svc?.addAlarmsForItem && !svc.__mcAddAlarms) {
        const orig = svc.__mcAddAlarms = svc.addAlarmsForItem;
        svc.addAlarmsForItem = function (item) {
          try {
            if (isTaskArchived(item?.parentItem || item)) {
              return undefined;
            }
          } catch {
            // gewollt: im Zweifel wie Thunderbird
          }
          return orig.call(this, item);
        };
        // (U13bA) auch Wecker, die Thunderbird schon vor halo.spaces gestellt hat: weder Ton noch Fenster
        const fired = svc.__mcAlarmFired = svc.alarmFired;
        // Speichern im Fenster stellt die Wecker neu: eine schon gemeldete, noch nicht vermerkte Erinnerung bleibt still
        svc.alarmFired = function (item, alarm) {
          return isTaskArchived(item?.parentItem || item) || AlarmAlerts.pending.has(AlarmAlerts.pendingKey(item, alarm))
            ? undefined : fired.call(this, item, alarm);
        };
      }
    } catch (e) {
      log("alarm alerts start error", String(e).slice(0, 160));
      this.stop();
    }
  },
  stop() {
    if (this.observer) {
      try {
        this.service.removeObserver(this.observer);
      } catch {
        // gewollt: der Dienst ist beim Beenden schon fort
      }
    }
    try {
      const svc = this.service?.wrappedJSObject;
      if (svc?.__mcAddAlarms) {
        svc.addAlarmsForItem = svc.__mcAddAlarms;
        delete svc.__mcAddAlarms;
        svc.alarmFired = svc.__mcAlarmFired;
        delete svc.__mcAlarmFired;
      }
    } catch {
      // gewollt: der Dienst ist beim Beenden schon fort
    }
    this.observer = null;
    for (const { timer } of this.own.values()) {
      clearTimeout(timer);
    }
    this.own.clear();
    this.seen.clear();
    // Zurückgestelltes verwerfen: beim Abschalten ist das Fenster meist noch offen (Schreiben brächte die Rückfrage) oder
    // Thunderbird beendet sich; die Erinnerung bleibt dann wie ohne halo.spaces offen und kommt wieder
    clearTimeout(this.pendingTimer);
    this.pendingTimer = null;
    this.pending.clear();
    if (this.showBefore != null) {
      Services.prefs.getDefaultBranch("").setBoolPref(ALARM_SHOW_PREF, this.showBefore);
      restoreOwnChoice(ALARM_SHOW_PREF, false);
      this.showBefore = null;
    }
  },
  // Text unter dem Titel: Zeit (wie in Thunderbirds Erinnerungsfenster) und Ort
  text(cal, item) {
    let when = "";
    try {
      when = cal.dtz.formatter.formatItemInterval(item);
    } catch (e) {
      log("alarm alert time error", String(e).slice(0, 120));
    }
    const where = item.getProperty("LOCATION");
    return [when, where].filter(Boolean).join("\n");
  },
  onAlarm(item, alarm) {
    if (alarm.action != "DISPLAY" || Services.prefs.getBoolPref(ALARM_SHOW_PREF, false)) {
      return;
    }
    // (U13bA, designer 25.12.2026) archivierte Aufgaben erinnern nicht – unterdrückt, nicht gelöscht
    if (isTaskArchived(item.parentItem || item)) {
      return;
    }
    // schon gemeldet, „erledigt“ wartet auf das Schließen des Fensters
    if (this.pending.has(this.pendingKey(item, alarm))) {
      return;
    }
    // dieselbe Erinnerung nur einmal melden (Thunderbird und der eigene Zeitgeber, siehe keep())
    const key = this.key(item, alarm), now = Date.now();
    if (now - (this.seen.get(key) ?? -Infinity) < 60000) {
      return;
    }
    for (const [k, t] of this.seen) {
      if (now - t > 600000) {
        this.seen.delete(k);
      }
    }
    this.seen.set(key, now);
    // abgesagte Termine und abgelehnte Einladungen wie Thunderbird nicht melden
    if (item.status == "CANCELLED") {
      return;
    }
    try {
      const { cal } = ChromeUtils.importESModule("resource:///modules/calendar/calUtils.sys.mjs");
      if (item.calendar instanceof Ci.calISchedulingSupport && item.calendar.isInvitation(item)
          && item.calendar.getInvitedAttendee(item)?.participationStatus == "DECLINED") {
        return;
      }
      const alerts = this.alerts || Cc["@mozilla.org/alerts-service;1"].getService(Ci.nsIAlertsService);
      const notice = Cc["@mozilla.org/alert-notification;1"].createInstance(Ci.nsIAlertNotification);
      const fields = {
        name: `mc-alarm-${item.hashId}`,
        // macOS zeigt das Symbol der App selbst
        imageURL: Services.appinfo.OS == "Darwin" ? "" : "chrome://branding/content/icon48.png",
        title: item.title || "",
        text: this.text(cal, item),
        textClickable: true,
      };
      const open = () => this.openCurrent(cal, item);
      // wie Thunderbird selbst (ab 159 mit Rückrufen; ältere Versionen über observe)
      try {
        if (typeof notice.initWithObject == "function" && typeof alerts.showAlertWithCallbacks == "function") {
          notice.initWithObject(fields);
          alerts.showAlertWithCallbacks(notice, {
            QueryInterface: ChromeUtils.generateQI(["nsIAlertCallbacks"]),
            onAlertClick: () => open(),
            onAlertFinished() {},
          });
        } else {
          notice.init(fields.name, fields.imageURL, fields.title, fields.text, true);
          alerts.showAlert(notice, { observe: (subject, topic) => topic == "alertclickcallback" && open() });
        }
      } catch (e) {
        // kein Mitteilungsdienst (z. B. Linux ohne Benachrichtigungsdienst, xvfb): Erinnerung nicht verlieren,
        // sondern wie ohne halo.spaces in Thunderbirds Erinnerungsfenster, dort bleibt sie bis „Dismiss“
        log("alarm alert fallback window", (e?.result ?? 0).toString(16));
        Promise.resolve().then(() => this.showWindow(item, alarm));
        return;
      }
      this.dismiss(item, alarm);
    } catch (e) {
      log("alarm alert error", String(e).slice(0, 160));
    }
  },
  // Thunderbirds Erinnerungsfenster für eine Erinnerung öffnen (wie CalAlarmMonitor.onAlarm bei
  // calendar.alarms.show). Läuft nach den übrigen Beobachtern, der Monitor hat sie dann schon in mAlarms;
  // fehlt sie dort (eigener Aufruf), kommt sie dazu – sonst schlösse das Fenster beim Laden gleich wieder
  showWindow(item, alarm) {
    try {
      const mon = Cc["@mozilla.org/calendar/alarm-monitor;1"].getService(Ci.calIAlarmServiceObserver).wrappedJSObject;
      if (!mon.mAlarms.some(([i, a]) => i == item && a == alarm)) {
        mon.mAlarms.push([item, alarm]);
      }
      const win = Services.wm.getMostRecentWindow("Calendar:AlarmWindow");
      if (!win && (!mon.mWindowOpening || mon.mWindowOpening.closed)) {
        mon.mWindowOpening = Services.ww.openWindow(null, "chrome://calendar/content/calendar-alarm-dialog.xhtml",
          "_blank", "chrome,dialog=yes,all,resizable", mon);
      }
      if (!mon.mWindowOpening) {
        win.addWidgetFor(item, alarm);
      }
    } catch (e) {
      log("alarm window error", String(e).slice(0, 160));
    }
  },
};

// Datumsfeld als Text zum Eintippen. io: { get() → Date|null, set(Date),
// off() → bool } – so auch für andere Felder als Thunderbirds datepicker
function inlineDateEdit(win, io) {
  const doc = win.document, X = "http://www.w3.org/1999/xhtml";
  const fmt = systemDateFormat();
  const dateOf = ([y, m, d]) => {
    const t = new Date(2000, 0, 1);
    t.setFullYear(y, m, d);
    return t;
  };
  const box = doc.createElementNS(X, "span");
  box.className = "mc-date-edit";
  const segs = [];
  for (const part of fmt.formatToParts(new Date(2026, 10, 16))) {
    const el = doc.createElementNS(X, "span");
    const seg = { day: "d", month: "m", year: "y" }[part.type];
    if (seg) {
      el.className = "mc-time-seg mc-date-seg";
      el.dataset.seg = seg;
      el.tabIndex = 0;
      el.setAttribute("role", "spinbutton");
      ariaSeg(el, "date", seg);
      segs.push(el);
    } else {
      el.className = "mc-time-sep";
    }
    el.dataset.type = part.type;
    box.append(el);
  }
  const triple = () => {
    const t = io.get();
    return isDate(t) ? [t.getFullYear(), t.getMonth(), t.getDate()] : null;
  };
  let buf = "", pending = null, typing = null;
  // gewünschter Tag (dateTypeDigit) und der Stand des Feldes, zu dem er gehört: ändert
  // etwas anderes das Datum (Monatskalender, Pfeiltasten, Thunderbird), gilt er nicht mehr
  let wish = 0, wishAt = "";
  const stamp = () => (triple() || []).join("-");
  const render = (value = triple()) => {
    if (!value) {
      return;
    }
    const list = fmt.formatToParts(dateOf(clampDate([Math.max(value[0], 1), value[1], value[2]])));
    [...box.children].forEach((el, i) => {
      const part = list[i]?.type == el.dataset.type ? list[i] : list.find(p => p.type == el.dataset.type);
      // angefangenes Jahr so, wie es getippt wurde
      const text = el.dataset.seg && el.dataset.seg == typing?.seg && typing.buf ? typing.buf : part?.value;
      if (text != null && el.textContent != text) {
        el.textContent = text;
      }
      if (el.dataset.seg) {
        el.setAttribute("aria-valuetext", el.textContent);
        const n = parseInt(el.textContent, 10);
        if (Number.isInteger(n)) {
          el.setAttribute("aria-valuenow", n);
        }
      }
    });
  };
  const write = value => {
    io.set(dateOf(value)); // meldet „change“ nur bei einer Änderung
    render();
  };
  // angefangene Eingabe übernehmen (mit der letzten Ziffer, beim Weitergehen)
  const commit = () => {
    typing = null;
    if (pending) {
      const value = dateFinish(pending);
      pending = null;
      write(value);
    }
  };
  const mark = target => {
    for (const el of segs) {
      el.toggleAttribute("selected", el == target);
    }
  };
  const pick = el => {
    if (el) {
      commit();
      buf = "";
      el.focus();
      mark(el);
    }
  };
  const sync = () => {
    box.toggleAttribute("disabled", io.off());
    for (const el of segs) {
      el.tabIndex = io.off() ? -1 : 0;
    }
  };
  box.addEventListener("focusin", event => {
    commit();
    buf = "";
    mark(event.target);
  });
  box.addEventListener("focusout", event => {
    if (!box.contains(event.relatedTarget)) {
      commit();
      wish = 0;
      for (const el of segs) {
        el.removeAttribute("selected");
      }
    }
  });
  box.addEventListener("mousedown", event => {
    if (event.button != 0 || io.off()) {
      return;
    }
    event.preventDefault();
    const seg = event.target.closest?.(".mc-time-seg");
    if (seg) {
      pick(seg);
      return;
    }
    // zwischen den Feldern: das nächstgelegene
    const near = segs.map(el => {
      const r = el.getBoundingClientRect();
      return [Math.abs(event.clientX - (r.left + r.right) / 2), el];
    }).sort((a, b) => a[0] - b[0])[0];
    pick(near?.[1] || segs[0]);
  });
  box.addEventListener("keydown", event => {
    const el = event.target.closest?.(".mc-time-seg");
    const value = triple();
    if (!el || !value || io.off() || event.metaKey || event.ctrlKey || event.altKey) {
      return;
    }
    const seg = el.dataset.seg, i = segs.indexOf(el);
    let handled = true;
    if (/^[0-9]$/.test(event.key)) {
      const r = dateTypeDigit(seg, buf, event.key, pending || value, wishAt == stamp() ? wish : 0);
      buf = r.buf;
      wish = r.wish;
      if (r.buf) {
        pending = r.value;
        typing = { seg, buf };
        render(seg == "y" ? value : pending);
      } else {
        pending = null;
        typing = null;
        write(r.value);
      }
      wishAt = stamp();
      if (r.next && segs[i + 1]) {
        pick(segs[i + 1]);
      }
    } else if (event.key == "ArrowUp" || event.key == "ArrowDown") {
      commit();
      buf = "";
      wish = 0;
      write(dateStep(seg, triple(), event.key == "ArrowUp" ? 1 : -1));
    } else if (event.key == "ArrowLeft" || event.key == "ArrowRight") {
      pick(segs[i + (event.key == "ArrowRight" ? 1 : -1)]);
    } else if (event.key == "Backspace" || event.key == "Delete") {
      pending = null;
      typing = null;
      buf = "";
      wish = 0;
      render();
    } else {
      // Eingabe, Tab o. ä.: Angefangenes übernehmen
      commit();
      handled = false;
    }
    if (handled) {
      event.preventDefault();
      event.stopPropagation();
    }
  });
  render();
  sync();
  return { box, segs, pick, render, sync, commit };
}

// kleiner Monatskalender unter dem Datum wie Apple Kalender: Monat und Jahr
// fett, rechts ◀ ● ▶ (Monat zurück, heute, vor), Wochentage, Tage anderer
// Monate grau, heute rot, der gewählte Tag grau hinterlegt. Er nimmt nie den
// Fokus – Tippen im Datum geht weiter und blättert mit; Klick auf einen Tag
// übernimmt ihn und schließt
function miniMonthPopover(win, edit, io, host = null, enterSaves = false) {
  const doc = win.document, X = "http://www.w3.org/1999/xhtml";
  const h = (tag, cls, ...kids) => {
    const n = doc.createElementNS(X, tag);
    if (cls) {
      n.className = cls;
    }
    n.append(...kids);
    return n;
  };
  const panel = doc.createXULElement("panel");
  panel.className = "mc-date-panel";
  panel.__mcFor = edit.box;
  panel.setAttribute("noautofocus", "true");
  // (sonst holt er beim Schließen den Fokus ins Datum zurück, und die für die Uhrzeit getippten Ziffern landen dort)
  panel.setAttribute("norestorefocus", "true");
  // Klick in ein anderes Feld des Datums wirkt sofort (nicht erst den Kalender schließen)
  panel.setAttribute("consumeoutsideclicks", "never");
  panel.setAttribute("level", "top");
  let weekStart = 1;
  try {
    weekStart = Services.prefs.getIntPref("calendar.week.start", 1);
  } catch {} // gewollt: Einstellung fehlt, Wochenbeginn Montag
  const title = h("span", "mc-mini-title");
  const nav = (cls, label, dir) => {
    const b = h("span", `mc-mini-nav ${cls}`);
    b.setAttribute("role", "button");
    b.setAttribute("aria-label", label);
    b.title = label;
    b.dataset.dir = dir;
    return b;
  };
  const head = h("div", "mc-mini-head", title,
    nav("mc-mini-prev", tr("Previous Month"), "-1"), nav("mc-mini-today", tr("Today"), "0"), nav("mc-mini-next", tr("Next Month"), "1"));
  const dayNames = new Services.intl.DateTimeFormat(undefined, { weekday: "short" });
  const wd = h("div", "mc-mini-weekdays");
  for (let i = 0; i < 7; i++) {
    // 5.1.2025 war ein Sonntag; zwei Zeichen wie „Mo“, „Tu“ bzw. „Mo“, „Di“
    const name = dayNames.format(new Date(2025, 0, 5 + ((weekStart + i) % 7))).replace(/\.$/, "").slice(0, 2);
    wd.append(h("span", "", name));
  }
  const grid = h("div", "mc-mini-grid");
  panel.append(h("div", "mc-mini", head, wd, grid));
  // (in einem Popover als dessen Kind, sonst läge der Kalender darunter)
  (host || doc.querySelector("popupset") || doc.documentElement).append(panel);
  const monthFmt = new Services.intl.DateTimeFormat(undefined, { month: "short", year: "numeric" });
  let shown = null;
  const fill = () => {
    const t = io.get();
    if (!isDate(t) || !shown) {
      return;
    }
    const [y, m] = shown;
    const first = new Date(2000, 0, 1);
    first.setFullYear(y, m, 1);
    title.textContent = monthFmt.format(first);
    const now = new Date();
    const same = (a, b) => a[0] == b[0] && a[1] == b[1] && a[2] == b[2];
    const sel = [t.getFullYear(), t.getMonth(), t.getDate()], today = [now.getFullYear(), now.getMonth(), now.getDate()];
    grid.replaceChildren();
    for (const week of monthWeeks(y, m, weekStart)) {
      for (const day of week) {
        const c = h("span", "mc-mini-day", String(day[2]));
        c.dataset.date = day.join("-");
        c.toggleAttribute("othermonth", day[1] != m);
        c.toggleAttribute("today", same(day, today));
        c.toggleAttribute("selected", same(day, sel));
        grid.append(c);
      }
    }
  };
  const showMonth = t => {
    shown = [t.getFullYear(), t.getMonth()];
    fill();
  };
  // nie den Fokus nehmen (sonst endet das Tippen im Datum); Ereignisse nicht
  // an ein umgebendes Popover weitergeben (Schnellfenster: dessen
  // popuphidden räumt sonst auf)
  panel.addEventListener("mousedown", event => {
    event.preventDefault();
    event.stopPropagation();
  });
  for (const type of ["popupshowing", "popupshown", "popuphiding", "popuphidden"]) {
    panel.addEventListener(type, event => event.target == panel && event.stopPropagation());
  }
  panel.addEventListener("click", event => {
    event.stopPropagation();
    if (event.button != 0) {
      return;
    }
    const day = event.target.closest?.(".mc-mini-day");
    const b = event.target.closest?.(".mc-mini-nav");
    if (day) {
      edit.commit();
      const [y, m, d] = day.dataset.date.split("-").map(Number);
      const t = new Date(2000, 0, 1);
      t.setFullYear(y, m, d);
      io.set(t);
      edit.render();
      panel.hidePopup();
    } else if (b && shown) {
      const dir = Number(b.dataset.dir);
      if (!dir) {
        showMonth(new Date());
      } else {
        const t = new Date(2000, 0, 1);
        t.setFullYear(shown[0], shown[1] + dir, 1);
        showMonth(t);
      }
    }
  });
  // Mausrad blättert die Monate (aufsummiert wie bei der Uhrzeit)
  let sum = 0;
  panel.addEventListener("wheel", event => {
    if (!shown || !event.deltaY) {
      return;
    }
    event.preventDefault();
    sum += event.deltaMode == 0 ? event.deltaY / 40 : Math.sign(event.deltaY);
    const units = Math.trunc(sum);
    if (units) {
      sum -= units;
      const t = new Date(2000, 0, 1);
      t.setFullYear(shown[0], shown[1] + units, 1);
      showMonth(t);
    }
  }, { passive: false });
  panel.addEventListener("popupshowing", () => edit.box.setAttribute("open", ""));
  panel.addEventListener("popuphidden", () => edit.box.removeAttribute("open"));
  const open = () => panel.state == "open" || panel.state == "showing";
  edit.box.addEventListener("mousedown", event => {
    if (event.button != 0 || io.off() || open() || !isDate(io.get())) {
      return;
    }
    showMonth(io.get());
    // direkt unter dem Datum, links bündig mit seinem Text
    panel.openPopup(edit.box, "after_start", -4, 0, false, false);
  });
  edit.box.addEventListener("focusout", event => {
    if (!edit.box.contains(event.relatedTarget)) {
      panel.hidePopup();
    }
  });
  edit.box.addEventListener("keydown", event => {
    // Alt+↓ öffnet den Monatskalender (show steht darunter und läuft erst beim Tastendruck)
    if (event.key == "ArrowDown" && event.altKey && !open() && !io.off() && isDate(io.get())) {
      show();
      event.preventDefault();
      event.stopPropagation();
      return;
    }
    // (enterSaves: die Eingabetaste geht weiter an den Aufrufer, der speichert und dabei auch den Kalender schließt)
    if ((event.key == "Escape" || (event.key == "Enter" && !enterSaves)) && open()) {
      edit.commit();
      panel.hidePopup();
      event.preventDefault();
      event.stopPropagation();
    }
  }, true);
  // gleich öffnen (Aufgaben-Details: der Klick auf den Wert ist schon vorbei)
  const show = () => {
    if (!open() && isDate(io.get())) {
      showMonth(io.get());
      panel.openPopup(edit.box, "after_start", -4, 0, false, false);
    }
  };
  return { panel, show, sync: () => open() && isDate(io.get()) && showMonth(io.get()) };
}

// Thunderbirds datepicker als Text zum Eintippen mit kleinem Monatskalender:
// dessen Auswahlfeld bleibt verborgen und hält den Wert
function inlineDatePicker(win, dp) {
  const io = {
    get: () => (isDate(dp.value) ? dp.value : null),
    set: t => (dp.value = t),
    off: () => dp.hasAttribute("disabled") || dp.hidden,
  };
  const edit = inlineDateEdit(win, io);
  const mini = miniMonthPopover(win, edit, io);
  afterInputBoxValue(dp, () => {
    edit.render();
    mini.sync();
  });
  new win.MutationObserver(edit.sync).observe(dp, { attributes: true, attributeFilter: ["disabled", "hidden"] });
  dp.append(edit.box);
  dp.setAttribute("mc-inline", "");
  dp.focus = () => edit.pick(edit.segs[0]);
  // Thunderbirds eigene Datumsauswahl nie öffnen: stattdessen das Datum wählen
  dp._popup?.addEventListener("popupshowing", event => {
    if (event.target == dp._popup) {
      event.preventDefault();
      win.setTimeout(() => edit.pick(edit.segs[0]), 0);
    }
  });
  return { edit, mini };
}

function hookDateTimePickers(win) {
  for (const dtp of win.document.querySelectorAll("datetimepicker")) {
    const dp = dtp.querySelector("datepicker"), tp = dtp.querySelector("timepicker");
    const timePopup = tp?._popup;
    if (!dp?._popup || !timePopup || dtp.__mcCombined) {
      continue;
    }
    dtp.__mcCombined = true;
    // Ende: Uhrzeit vor dem Beginn am selben Tag → Folgetag; Reihenfolge so,
    // dass das Ende zwischendurch nie vor dem Beginn liegt (sonst Hinweis)
    const start = () => win.document.getElementById("event-starttime")?.value;
    const edit = inlineTimeEdit(win, tp, dtp.id != "event-endtime" ? undefined : v => {
      const s = start(), e = dtp.value;
      const t = isDate(s) && isDate(e) && !tp.hasAttribute("disabled") ? endFromTime(s, e, v) : null;
      if (!t || t.toDateString() == e.toDateString()) {
        tp.value = v;
      } else if (t > e) {
        dp.value = t;
        tp.value = v;
      } else {
        tp.value = v;
        dp.value = t;
      }
    });
    if (dtp.id == "event-endtime") {
      endTimeList(win, dtp, edit);
    }
    // Thunderbirds Stundenraster nie öffnen (Alt+↓ o. ä.): stattdessen die Stunden wählen
    timePopup.addEventListener("popupshowing", event => {
      if (event.target == timePopup) {
        event.preventDefault();
        win.setTimeout(() => edit.pick(edit.segs[0]), 0);
      }
    });
    // Datum ebenso als Text zum Eintippen, mit kleinem Monatskalender
    inlineDatePicker(win, dp);
  }
}

// ---------------------------------------------------------------------------
// Kalender: passendes Emoji vor dem Titel (nur Anzeige, der Termin bleibt
// unverändert). stems greifen auch in zusammengesetzten Wörtern
// („Geburtstagsfeier“, „Herbstferien“), words nur als ganzes Wort („Bad“
// nicht in „Badminton“). Reihenfolge: Spezielles vor Allgemeinem.
// ---------------------------------------------------------------------------
const EMOJI_PREF = "extensions.mailcards.calendarEmoji";
const EMOJI_RULES = [
  ["🎂", { stems: ["geburtstag", "birthday", "rodjendan", "rođendan", "anniversaire", "cumpleaños", "cumpleanos", "compleanno"], words: ["bday"] }],
  ["🎃", { stems: ["halloween"] }],
  ["🎄", { stems: ["weihnacht", "christmas", "xmas", "nikolaus", "advent"], words: ["noël", "navidad", "natale"] }],
  ["🎆", { stems: ["silvester", "new year", "nouvel an", "nochevieja", "año nuevo", "capodanno", "réveillon"] }],
  ["🐣", { stems: ["ostern", "easter", "pâques"], words: ["pascua", "pasqua"] }],
  ["💍", { stems: ["hochzeit", "wedding", "mariage", "matrimonio", "nozze"], words: ["boda", "bodas", "noces"] }],
  ["🐾", { stems: ["tierarzt", "tierärzt", "vétérinaire", "veterinaire", "veterinario"], words: ["vet", "veterinaria"] }],
  ["🦷", { stems: ["zahnarzt", "zahnärzt", "kieferchirurg", "kieferorthop", "dentist", "zahnreinigung", "dentaire", "dentale", "orthodont", "odontolog"] }],
  ["💉", { stems: ["impfung", "vaccin", "blutabnahme", "vacuna", "prise de sang", "análisis de sangre", "analisi del sangue", "prélèvement sanguin"] }],
  ["🏥", { stems: ["krankenhaus", "spital", "hospital", "hôpital", "hopital", "ospedale", "clinique", "clínica"] }],
  // „Ordination“ nur am Wortanfang (nicht in „Koordination“)
  ["🩺", { stems: ["arzt", "ärztin", "doctor", "therapie", "physio", "untersuchung", "befund", "médecin", "medecin", "docteur", "médico", "dottor", "fisioterap", "kinésith", "visite médicale", "visita medica"], re: /(?<![\p{L}\p{N}])ordination/u }],
  ["💇", { stems: ["friseur", "frisör", "haircut", "beauty", "kosmetik", "maniküre", "pediküre", "coiffeur", "coiffure", "peluquer", "parrucchier", "manucure", "manicura", "estetista"] }],
  ["✈️", { stems: ["flughafen", "airport", "abflug", "rückflug", "flight", "aéroport", "aeroport", "aeropuerto", "aeroporto", "vol retour", "vol aller", "vol pour"], words: ["flug", "vuelo", "volo", "avion", "avión"] }],
  ["🚆", { stems: ["bahnhof", "stazione", "estación"], words: ["zug", "bahn", "train", "öbb", "gare", "tren", "treno", "sncf", "renfe", "trenitalia"] }],
  ["🏖️", { stems: ["urlaub", "ferien", "vacation", "holiday", "strand", "vacances", "vacacion", "vacanz", "playa", "spiaggia", "congés"], words: ["ferie"] }],
  ["🧘", { stems: ["yoga", "pilates", "meditation", "méditation", "meditaci", "meditazion"] }],
  ["🏃", { stems: ["joggen", "laufen", "marathon"], words: ["run", "lauf", "correr", "corsa", "courir"] }],
  ["🏊", { stems: ["schwimm", "natation", "piscine", "natación", "piscina", "nuoto"], words: ["swim", "nager", "nadar"] }],
  ["⚽", { stems: ["fußball", "fussball", "soccer", "fútbol", "futbol"], words: ["match", "calcio", "partido", "partita"] }],
  ["🎾", { stems: ["tennis", "padel"] }],
  ["⛷️", { stems: ["skifahren", "skitag", "skiurlaub"], words: ["ski"] }],
  ["🏋️", { stems: ["training", "fitness", "workout", "turnen", "entraînement", "entrainement", "entrenamiento", "allenamento", "musculation", "gimnasio", "palestra", "salle de sport", "gimnasia", "ginnastica"], words: ["gym", "sport", "deporte"] }],
  ["🎓", { stems: ["sponsion", "graduation", "matura", "abschlussfeier", "remise des diplômes", "graduación", "graduacion", "laurea"] }],
  ["📚", { stems: ["schule", "schul", "englisch", "mathe", "nachhilfe", "prüfung", "hausübung", "hausaufgabe", "vorlesung", "lernen", "exam", "école", "ecole", "escuela", "scuola", "colegio", "esame", "université", "universidad", "università", "lezione", "devoirs", "deberes", "compiti"], words: ["uni", "kurs", "course", "cours", "clase"] }],
  ["🏠", { stems: ["home office", "homeoffice", "télétravail", "teletrabajo", "telelavoro", "smart working"] }],
  ["📞", { stems: ["telefon", "anruf", "téléphon", "teléfon"], words: ["call", "zoom", "teams", "webex", "facetime", "appel", "llamada", "chiamata", "visio", "videollamada", "videochiamata"] }],
  ["👥", { stems: ["meeting", "besprechung", "jour fixe", "standup", "workshop", "réunion", "reunión", "riunione"] }],
  ["☕", { stems: ["kaffee", "coffee", "caffè", "un café"] }],
  ["🍽️", { stems: ["mittagessen", "abendessen", "frühstück", "breakfast", "brunch", "lunch", "dinner", "restaurant", "déjeuner", "dejeuner", "petit-déj", "dîner", "almuerzo", "desayuno", "pranzo", "colazione", "ristorante", "restaurante"], words: ["essen", "cena", "cenar", "comida", "souper"] }],
  ["🍻", { stems: ["stammtisch"], words: ["bier", "drinks", "beer", "apéro", "apero", "aperitivo", "bière", "cerveza", "birra", "copas"] }],
  ["🎉", { stems: ["party", "feier", "fest "], words: ["fête", "fiesta", "festa", "soirée"] }],
  ["🎵", { stems: ["konzert", "concert", "klavier", "gitarre", "musikschule", "chorprobe", "concierto", "guitare", "guitarra", "chitarra"] }],
  ["🎬", { stems: ["kino", "movie", "cinéma"], words: ["cine"] }],
  ["🎭", { stems: ["theater", "musical", "théâtre", "teatro"], words: ["oper", "opéra", "ópera"] }],
  ["⚖️", { stems: ["gericht", "anwalt", "verhandlung", "notar", "avocat", "abogado", "avvocato", "notaire", "notario", "notaio", "juzgado", "udienza"] }],
  // „Steuer“ auch in „Einkommensteuer“, aber nicht in Lenkungsgremien
  // („Steuerung(sgruppe)“, „Steuerkreis“, „Steuergruppe“)
  ["💰", { stems: ["finanzamt", "steuerberat", "impôt", "impuesto", "imposte", "comptable", "commercialista", "contable"], words: ["bank", "banque", "banco", "banca"], re: /steuer(?!ung|kreis|gruppe)/u }],
  ["🛒", { stems: ["einkauf", "shopping", "supermarkt", "supermarché", "supermercado", "supermercato", "faire les courses"], words: ["compras", "spesa", "achats"] }],
  ["📦", { stems: ["umzug", "paket", "lieferung", "déménagement", "mudanza", "trasloco", "paquet", "pacco", "livraison", "consegna"], words: ["colis", "entrega"] }],
  ["🚗", { stems: ["werkstatt", "pickerl", "reifenwechsel", "autoservice", "contrôle technique", "revisione", "meccanico", "mecánico", "mécanicien"], words: ["auto", "voiture", "coche", "macchina", "itv"] }],
  ["🔧", { stems: ["handwerker", "installateur", "reparatur", "elektriker", "plombier", "fontaner", "idraulico", "électricien", "electricista", "elettricista", "réparation", "reparación", "riparazione"] }],
  ["🛁", { stems: ["badezimmer", "salle de bain", "cuarto de baño"], words: ["bad", "bagno", "baño"] }],
  ["💻", { stems: ["laptop", "computer", "ordinateur", "ordenador", "portátil", "portatile"] }],
  ["🧹", { stems: ["putzen", "reinigung", "putzfrau", "nettoyage", "limpieza", "pulizie", "ménage"] }],
  ["👶", { stems: ["baby", "kindergarten", "kita", "bébé", "bebé", "bambin", "crèche", "creche", "guardería", "asilo nido", "maternelle"] }],
  ["🐶", { stems: ["hund", "gassi", "passeggiata col cane", "passeggiata con il cane"], words: ["chien", "perro", "chiot", "cachorro"] }],
].map(([emoji, { stems = [], words = [], re = null }]) => ({
  emoji,
  stems,
  // eigener Ausdruck (auf den kleingeschriebenen Titel) für Sonderfälle
  re,
  // ganze Wörter: davor und danach kein Buchstabe und keine Ziffer
  word: words.length ? new RegExp(`(?<![\\p{L}\\p{N}])(?:${words.join("|")})(?![\\p{L}\\p{N}])`, "iu") : null,
}));
const HAS_EMOJI = /\p{Extended_Pictographic}/u;
// einfarbiges Symbol statt Emoji (GitHub #82): genau ein Symbolzeichen
// (Unicode-Kategorie So, z. B. ★ ✓ ☎ ♪) oder ein Zeichen aus dem privaten
// Bereich (Nerd-Font-Glyphen), höchstens mit Textdarstellungs-Selektor
const SYMBOL_CHAR = "[\\p{So}\\u{E000}-\\u{F8FF}\\u{F0000}-\\u{FFFFD}]";
const ONE_SYMBOL = new RegExp(`^${SYMBOL_CHAR}\\u{FE0E}?$`, "u");
const LEADING_SYMBOL = new RegExp(`^${SYMBOL_CHAR}`, "u");
// Zeichen, das in der Schrift des Titels steht statt in der Emoji-Schrift:
// ein einzelnes Symbol ohne Emoji-Darstellung (☎ ja, ⚽ und ☎️ nein)
function isTextSymbol(s) {
  return ONE_SYMBOL.test(s || "") && !/\p{Emoji_Presentation}|\u{FE0F}/u.test(s);
}
const EMOJI_CUSTOM_PREF = "extensions.mailcards.emojiCustom";
const emojiCache = new Map();
// eigene Stichwörter aus den Einstellungen: je Zeile „Stichwort = Emoji“
// oder „Stichwort = Symbol“; ohne Zeichen rechts („Stichwort =“) bekommt ein
// Termin mit diesem Stichwort gar kein Emoji (GitHub #97)
let customEmoji = null;
function customEmojiRules() {
  if (!customEmoji) {
    customEmoji = [];
    for (const line of Services.prefs.getStringPref(EMOJI_CUSTOM_PREF, "").split(/\r?\n/)) {
      const m = line.match(/^\s*(.+?)\s*[=:]\s*(\S*)\s*$/u);
      if (m && (!m[2] || HAS_EMOJI.test(m[2]) || ONE_SYMBOL.test(m[2]))) {
        customEmoji.push({ stem: m[1].toLocaleLowerCase(), emoji: m[2] });
      }
    }
  }
  return customEmoji;
}
function resetEmojiRules() {
  customEmoji = null;
  emojiCache.clear();
}
function emojiFor(title) {
  const text = String(title || "").trim();
  if (!text || HAS_EMOJI.test(text) || LEADING_SYMBOL.test(text)) {
    return ""; // schon ein Emoji im Titel bzw. ein Symbol vorn – nichts zusätzlich
  }
  if (emojiCache.has(text)) {
    return emojiCache.get(text);
  }
  const lower = text.toLocaleLowerCase();
  // eigene Stichwörter zuerst
  const own = customEmojiRules().find(r => lower.includes(r.stem));
  let found = own ? own.emoji : "";
  for (const rule of own ? [] : EMOJI_RULES) {
    if (rule.stems.some(st => lower.includes(st)) || rule.word?.test(text) || rule.re?.test(lower)) {
      found = rule.emoji;
      break;
    }
  }
  if (emojiCache.size > 2000) {
    emojiCache.clear();
  }
  emojiCache.set(text, found);
  return found;
}

// ---------------------------------------------------------------------------
// Schnellfenster: natürliche Eingabe wie bei Fantastical – „Lunch mit Anna
// morgen 12 Uhr“ → Titel „Lunch mit Anna“, morgen 12:00–13:00. Erkennt
// Deutsch und Englisch: heute/morgen/übermorgen, Wochentage, 17.10.(2026),
// 17. Oktober, Uhrzeiten (12 Uhr, 12:30, 9am), Zeiträume (10–11 Uhr,
// von 10 bis 12), Dauer (für 2 Stunden) und „ganztägig“. Eine Uhrzeit ohne
// Datum gilt am Tag „baseDay“ (im Kalender angeklickt), relative Tage wie
// „morgen“ und „Freitag“ zählen immer ab „now“.
// ---------------------------------------------------------------------------
const NL_MONTHS = {
  jan: 0, januar: 0, jänner: 0, january: 0, feb: 1, februar: 1, february: 1, mär: 2, märz: 2, mar: 2, march: 2,
  apr: 3, april: 3, mai: 4, may: 4, jun: 5, juni: 5, june: 5, jul: 6, juli: 6, july: 6, aug: 7, august: 7,
  sep: 8, sept: 8, september: 8, okt: 9, oktober: 9, oct: 9, october: 9, nov: 10, november: 10, dez: 11, dezember: 11, dec: 11, december: 11,
};
const NL_WEEKDAYS = {
  sonntag: 0, sunday: 0, so: 0, sun: 0, montag: 1, monday: 1, mo: 1, mon: 1, dienstag: 2, tuesday: 2, di: 2, tue: 2,
  mittwoch: 3, wednesday: 3, mi: 3, wed: 3, donnerstag: 4, thursday: 4, do: 4, thu: 4,
  freitag: 5, friday: 5, fr: 5, fri: 5, samstag: 6, saturday: 6, sa: 6, sat: 6,
};
function parseNatural(text, now = new Date(), baseDay = now) {
  let rest = ` ${text} `;
  const take = re => {
    const m = rest.match(re);
    if (m) {
      rest = rest.slice(0, m.index) + " " + rest.slice(m.index + m[0].length);
    }
    return m;
  };
  const B = "(?<![\\p{L}\\p{N}])"; // Wortanfang
  const E = "(?![\\p{L}\\p{N}])"; // Wortende
  let day = null;
  let want = null; // Monat und Tag eines geschriebenen Datums (zum Prüfen)
  let allDay = false;
  // ganztägig
  if (take(new RegExp(`${B}(ganztägig|ganztags|den ganzen tag|all[ -]?day)${E}`, "iu"))) {
    allDay = true;
  }
  const dayNames = Object.keys(NL_WEEKDAYS).filter(k => k.length > 3).join("|");
  // relative Tage („morgen“ nach einem Wochentag ist der Vormittag: „Freitag
  // morgen 8 Uhr“ – nur nach dem ganzen Wort, nach „Karfreitag“ bleibt es morgen)
  let m = take(new RegExp(`${B}(übermorgen|day after tomorrow)${E}`, "iu"));
  if (m) {
    day = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 2);
  } else if ((m = take(new RegExp(`${B}(heute|today|(?<!${B}(?:${dayNames})\\s+)morgen|tomorrow)${E}`, "iu")))) {
    const plus = /^(morgen|tomorrow)$/i.test(m[1]) ? 1 : 0;
    day = new Date(now.getFullYear(), now.getMonth(), now.getDate() + plus);
  }
  // Jahr eines Datums ohne Jahr: dieses Jahr, ist Tag und Monat schon vorbei, das
  // nächste. Erst danach das Datum bilden – sonst wird „29.2.“ im Jahr vor einem
  // Schaltjahr zum 1. März und fällt durch die Prüfung unten
  const nextYear = (month, date) =>
    now.getFullYear() + (month < now.getMonth() || (month == now.getMonth() && date < now.getDate()) ? 1 : 0);
  // Datum 17.10.(2026) / 17/10
  if (!day && (m = take(new RegExp(`${B}(?:am\\s+|on\\s+)?(\\d{1,2})\\.(\\d{1,2})\\.(\\d{2,4})?${E}`, "iu")))) {
    let y = m[3] ? Number(m[3]) : nextYear(Number(m[2]) - 1, Number(m[1]));
    if (y < 100) {
      y += 2000;
    }
    day = new Date(y, Number(m[2]) - 1, Number(m[1]));
    want = [Number(m[2]) - 1, Number(m[1])];
  }
  // 17. Oktober / Oct 17 / October 17th; „Jan 10 Uhr“, „April 12:30“ und „August
  // 10-12 Uhr“ sind ein Vorname (bzw. Monat ohne Tag) vor einer Uhrzeit
  const CLOCK = `(?::\\d{2}|\\s*(?:uhr|h|(?<=(?<!\\d)(?:0?\\d|1[0-2])\\s*)(?:am|pm|a\\.m\\.|p\\.m\\.))${E})`;
  const NOT_CLOCK = `(?!(?:\\s*(?:-|–|bis|to|until)\\s*\\d{1,2})?${CLOCK})`;
  const monthNames = Object.keys(NL_MONTHS).sort((a, b) => b.length - a.length).join("|");
  if (!day && (m = take(new RegExp(`${B}(?:am\\s+|on\\s+)?(\\d{1,2})\\.?\\s*(${monthNames})\\.?(?:\\s+(\\d{4}))?${E}`, "iu")))) {
    want = [NL_MONTHS[m[2].toLowerCase()], Number(m[1])];
    day = new Date(m[3] ? Number(m[3]) : nextYear(...want), ...want);
  } else if (!day && (m = take(new RegExp(`${B}(${monthNames})\\.?\\s+(\\d{1,2})(?!\\d)${NOT_CLOCK}(?:st|nd|rd|th)?(?:,?\\s+(\\d{4}))?${E}`, "iu")))) {
    want = [NL_MONTHS[m[1].toLowerCase()], Number(m[2])];
    day = new Date(m[3] ? Number(m[3]) : nextYear(...want), ...want);
  }
  // Wochentag: ohne Zusatz das nächste Vorkommen (am selben Wochentag in einer
  // Woche); „nächsten Donnerstag“/„next Thursday“ ist der Tag in der Woche nach
  // der laufenden, wie die Datumserkennung von macOS (Mittwoch: „next Thursday“
  // = Donnerstag in 8 Tagen, nicht morgen). Wochenbeginn aus dem Kalender.
  if (!day && (m = take(new RegExp(`${B}(?:(am|on|nächsten|nächste[rn]?|next)\\s+)?(${dayNames})(?:\\s+morgens?)?${E}`, "iu")))) {
    const target = NL_WEEKDAYS[m[2].toLowerCase()];
    let diff = (target - now.getDay() + 7) % 7 || 7;
    if (/^(nächst|next)/i.test(m[1] || "")) {
      let weekStart = 1;
      try {
        weekStart = Services.prefs.getIntPref("calendar.week.start", 1);
      } catch {} // gewollt: Einstellung fehlt, Wochenbeginn Montag
      diff = 7 - (now.getDay() - weekStart + 7) % 7 + (target - weekStart + 7) % 7;
    }
    day = new Date(now.getFullYear(), now.getMonth(), now.getDate() + diff);
  }
  // Datum 2026-12-31; „2026-99-17“ oder ein Teil einer längeren Nummer ist keines
  if (!day && (m = take(new RegExp(`(?<![\\p{L}\\p{N}_/.-])(?:(?:(?<!\\d\\s*)am|on)\\s+)?((?:19|20)\\d{2})-(0[1-9]|1[0-2])-(0[1-9]|[12]\\d|3[01])(?![\\p{L}\\p{N}_/-]|\\.[\\p{L}\\p{N}])`, "iu")))) {
    want = [Number(m[2]) - 1, Number(m[3])];
    day = new Date(Number(m[1]), ...want);
  }
  // Dauer (vor den Uhrzeiten, sonst wird „für 2h“ als 02:00 gelesen)
  let duration = null;
  if ((m = take(new RegExp(`${B}(?:für|for)\\s+(\\d+(?:[.,]5)?)\\s*(stunden?|std\\.?|hours?|hrs?|h|minuten|min\\.?|minutes?|mins?)${E}`, "iu")))) {
    const n = Number(m[1].replace(",", "."));
    duration = /^m/i.test(m[2]) ? n : n * 60;
  }
  // Uhrzeit: Zeitraum oder Einzelzeit
  const T = "(\\d{1,2})(?:[:.](\\d{2}))?\\s*(am|pm|a\\.m\\.|p\\.m\\.)?";
  const toMinutes = (h, min, ap) => {
    if (Number(min || 0) > 59) {
      return Infinity; // „10:75“: keine gültige Uhrzeit, unten wie „25:00“ nicht erkannt
    }
    let hh = Number(h);
    if (ap && /p/i.test(ap) && hh < 12) hh += 12;
    if (ap && /a/i.test(ap) && hh == 12) hh = 0;
    return hh * 60 + Number(min || 0);
  };
  let startMin = null;
  let endMin = null;
  // Zeitraum nur mit einer Angabe zur Uhrzeit (von/um davor, „:“, am/pm oder
  // „Uhr“ danach): „Kapitel 3-4“ und „10-12 Personen“ sind keine; der erste
  // solche gilt („Seite 3-4 von 10-12 Uhr“ → 10–12 Uhr)
  const RANGE = new RegExp(`${B}(von\\s+|from\\s+|um\\s+|at\\s+)?${T}\\s*(?:-|–|bis|to|until)\\s*${T}\\s*(uhr|h)?${E}`, "giu");
  let range = null;
  for (let r; !range && (r = RANGE.exec(rest)); RANGE.lastIndex = r.index + 1) {
    if (r[1] || r[4] || r[7] || r[8] || /\d:\d/.test(r[0])) {
      rest = rest.slice(0, r.index) + " " + rest.slice(r.index + r[0].length);
      range = [r[0], ...r.slice(2, 8)]; // je Stunde, Minute, am/pm für Beginn und Ende
    }
  }
  if (range) {
    startMin = toMinutes(range[1], range[2], range[3]);
    endMin = toMinutes(range[4], range[5], range[6]);
    // „11-12am“ meint umgangssprachlich bis Mittag, nicht bis Mitternacht
    if (!range[3] && /^a/i.test(range[6]) && endMin == 0) {
      endMin = 12 * 60;
    }
    // nur das Ende hat am/pm: der Beginn übernimmt es, wenn er dann vor dem Ende
    // liegt („2-4pm“ → 14–16 Uhr, aber „11-1pm“ → 11–13 Uhr)
    if (!range[3] && range[6] && toMinutes(range[1], range[2], range[6]) < endMin) {
      startMin = toMinutes(range[1], range[2], range[6]);
    }
    // nur das Ende hat „am“ und liegt nach Mitternacht: der Beginn ist am
    // Abend davor („11-1am“ → 23–1 Uhr, nicht 11 Uhr bis 1 Uhr nachts)
    if (!range[3] && /^a/i.test(range[6] || "") && startMin > endMin) {
      const pm = toMinutes(range[1], range[2], "pm");
      if (pm > endMin) {
        startMin = pm;
      }
    }
  } else if ((m = take(new RegExp(`${B}(?:um\\s+|at\\s+)?(\\d{1,2})(?:[:.](\\d{2}))?\\s*(?:uhr|h)${E}`, "iu")))) {
    startMin = toMinutes(m[1], m[2]);
  } else if ((m = take(new RegExp(`${B}(?:um\\s+|at\\s+)?(\\d{1,2})(?:[:.](\\d{2}))?\\s*(am|pm)${E}`, "iu")))) {
    startMin = toMinutes(m[1], m[2], m[3]);
  } else if ((m = take(new RegExp(`${B}(?:um|at)\\s+(\\d{1,2})(?:[:.](\\d{2}))?${E}`, "iu")))) {
    startMin = toMinutes(m[1], m[2]);
  } else if ((m = take(new RegExp(`${B}(\\d{1,2})[:](\\d{2})${E}`, "iu")))) {
    startMin = toMinutes(m[1], m[2]);
  }
  // kein gültiges Datum („31.02.“, „0.5.“, „17.13.“): nichts erkannt – sonst
  // rutschte es still in den Folgemonat (31.02. → 3. März)
  if (want && (day.getMonth() != want[0] || day.getDate() != want[1])) {
    return { title: text.trim() };
  }
  if (startMin != null && (startMin >= 24 * 60 || (endMin != null && endMin >= 24 * 60))) {
    return { title: text.trim() }; // keine gültige Uhrzeit – nichts erkannt
  }
  if (day == null && startMin == null && !allDay) {
    return { title: text.trim() };
  }
  // Füllwörter am Rand entfernen („am“, „um“, „on“, „at“)
  const title = rest.replace(new RegExp(`${B}(am|um|on|at|von|from)\\s*$`, "iu"), "")
    .replace(/\s+/g, " ").replace(/\s+([,.;:!?])/g, "$1").replace(/^[\s,–-]+|[\s,–-]+$/g, "").trim();
  const base = day || new Date(baseDay.getFullYear(), baseDay.getMonth(), baseDay.getDate());
  // Dauer ohne Uhrzeit („Meeting morgen für 2h“): nicht ganztägig, die
  // Uhrzeit kommt aus der Vorbelegung des Schnellfensters
  const result = { title: title || text.trim(), allDay: allDay || (startMin == null && !!day && duration == null) };
  if (duration != null) {
    result.duration = duration;
  }
  if (!result.allDay && startMin != null) {
    // (wallDateAt merkt sich eine Uhrzeit, die es nur am Rechner nicht gibt)
    const at = min => wallDateAt(base.getFullYear(), base.getMonth(), base.getDate(), 0, min);
    result.start = at(startMin);
    let end = endMin != null ? endMin : startMin + (duration ?? 60);
    if (endMin != null && end <= startMin) {
      // Ende vor dem Beginn: „9-5“ → 17:00, „22-2 Uhr“ → 02:00 am Folgetag;
      // 12-Stunden-Lesart nur bei Beginn bis Mittag („18-7 Uhr“ endet um 7 Uhr früh)
      end += !range[6] && startMin < 13 * 60 && end < 12 * 60 && end + 12 * 60 > startMin ? 12 * 60 : 24 * 60;
    }
    result.end = at(end > startMin ? end : startMin + 60);
    if (result.end <= result.start) {
      // Beginn am Rechner eine Stunde weitergerückt: das Ende ebenso, die gemeinte Uhrzeit bleibt gemerkt
      const meant = wallHM(result.end);
      result.end = new Date(result.end.getTime() + 3600 * 1000);
      result.end.__mcHM = meant;
    }
  } else {
    result.start = base;
  }
  return result;
}

// ---------------------------------------------------------------------------
// Kalender-Suche wie Apple Kalender: das Suchfeld oben zeigt die Treffer im
// rechten Bereich neben der Ansicht (statt in Thunderbirds Terminliste unter
// dem Kalender), nach Tagen gruppiert (Today, Tomorrow, Wochentag mit Datum),
// je Zeile Kalenderfarbe, Titel und „all-day“ bzw. Uhrzeit; ohne Treffer
// „No Results“ mittig. Gesucht wird wie in Thunderbirds Terminliste in Titel,
// Beschreibung, Ort und Link über alle sichtbaren Kalender; Wiederholungen
// ein Jahr zurück und zwei voraus. Klick wählt den Termin in der Ansicht
// (springt zu seinem Tag), Doppelklick öffnet ihn; Leeren schließt den Bereich.
// Vorlagen: apple-kalender-suchergebnisse*.png (9.11.2026)

// Tag als Zahl JJJJMMTT (Monat wie in Thunderbird ab 0)
const calDayKey = (y, m, d) => y * 10000 + (m + 1) * 100 + d;

// Treffer wie Thunderbirds Terminliste: Teiltext ohne Groß-/Kleinschreibung
function calSearchMatch(text, fields) {
  const norm = s => String(s).normalize().toLowerCase();
  const needle = norm(text || "").trim();
  return !!needle && fields.some(f => f && norm(f).includes(needle));
}

// Einträge ({ key, allDay, time }) nach Tagen gruppiert und sortiert: ganztägige
// zuerst, dann nach Beginn. „Today“ steht immer da (bei Apple auch leer), damit
// die Liste dort beginnen kann; kind: "today", "tomorrow" oder "date"
function calSearchGroups(entries, today, tomorrow) {
  const sorted = calSearchSort(entries);
  const groups = [];
  for (const e of sorted) {
    const last = groups[groups.length - 1];
    if (last?.key == e.key) {
      last.items.push(e);
    } else {
      groups.push({ key: e.key, items: [e] });
    }
  }
  if (!groups.some(g => g.key == today)) {
    const at = groups.findIndex(g => g.key > today);
    groups.splice(at < 0 ? groups.length : at, 0, { key: today, items: [] });
  }
  for (const g of groups) {
    g.kind = g.key == today ? "today" : g.key == tomorrow ? "tomorrow" : "date";
  }
  return groups;
}

// Trefferliste begrenzen (U7Lc0) und beim Rollen nachladen (U7Hqk): gezeichnet wird ein
// Fenster der sortierten Treffer um heute, am Rand wächst es um CAL_SEARCH_STEP
const CAL_SEARCH_MAX = 400; // erste Zeichnung
const CAL_SEARCH_STEP = 200; // Nachladen je Rand
// dieselbe Folge wie die Tagesgruppen: Tag, ganztägige zuerst, dann nach Beginn
function calSearchSort(entries) {
  return [...entries].sort((a, b) => a.key - b.key || (b.allDay ? 1 : 0) - (a.allDay ? 1 : 0) || a.time - b.time);
}
// erster Treffer ab heute (ohne künftige: hinter dem letzten)
function calSearchTodayIndex(sorted, today) {
  const i = sorted.findIndex(e => e.key >= today);
  return i < 0 ? sorted.length : i;
}
// ohne ext: bis max alles; darüber max um heute (ein Viertel davor, die andere Seite füllt auf);
// mit ext { before, after }: genau dieses Fenster um heute
function calSearchWindow(sorted, today, max, ext) {
  const n = sorted.length, i = calSearchTodayIndex(sorted, today);
  if (ext) {
    return { from: Math.max(0, i - ext.before), to: Math.min(n, i + ext.after) };
  }
  if (n <= max) {
    return { from: 0, to: n };
  }
  const from = Math.max(0, Math.min(i - Math.floor(max / 4), n - max));
  return { from, to: from + max };
}
function calSearchGrow(win, total, dir, step) {
  return dir < 0 ? { from: Math.max(0, win.from - step), to: win.to } : { from: win.from, to: Math.min(total, win.to + step) };
}
// -1 oben nachladen, 1 unten, 0 nichts (unten zuerst)
function calSearchEdge(top, height, full, win, total, near) {
  if (win.to < total && full - top - height < near) {
    return 1;
  }
  if (win.from > 0 && top < near) {
    return -1;
  }
  return 0;
}

// Greift der Pfeil nach unten im Suchfeld in die Kalender-Trefferliste? Nur mit Kalender-Tab vorn,
// sonst gehört die Taste der Suche des jeweiligen Bereichs (Vorschläge der Mail-Suche)
function calSearchKeyApplies(tabMode, key, panelHidden, inSearchBar) {
  return key == "ArrowDown" && tabMode == "calendar" && !panelHidden && !!inSearchBar;
}

// Nächste Zeile der Trefferliste per Tastatur: Pfeil nach unten/oben, Pos1/Ende;
// ohne gewählte Zeile (index < 0) beginnt Pfeil nach unten oben, Pfeil nach oben unten
function calSearchStep(count, index, key) {
  if (count <= 0) {
    return -1;
  }
  if (key == "Home") {
    return 0;
  }
  if (key == "End") {
    return count - 1;
  }
  if (key == "ArrowDown") {
    return index < 0 ? 0 : Math.min(index + 1, count - 1);
  }
  if (key == "ArrowUp") {
    return index < 0 ? count - 1 : Math.max(index - 1, 0);
  }
  return index;
}

const CalSearch = {
  // Zustand je Fenster: Suchbegriff, geladene Termine, Beobachter
  state(w) {
    if (!w.__mcCalSearch) {
      w.__mcCalSearch = { term: "", items: null, loading: null, observer: null, composite: null, selected: null, sorted: null, sortedDay: 0, sortedTerm: "", ext: null, win: null };
    }
    return w.__mcCalSearch;
  },

  panel(w) {
    const d = w.document;
    let panel = d.getElementById("mc-cal-search");
    const box = d.getElementById("calendarDisplayBox");
    if (panel || !box) {
      return panel;
    }
    const X = "http://www.w3.org/1999/xhtml";
    panel = d.createElementNS(X, "div");
    panel.id = "mc-cal-search";
    panel.hidden = true;
    const list = d.createElementNS(X, "div");
    list.className = "mc-cal-search-list";
    list.setAttribute("role", "listbox");
    list.setAttribute("aria-label", tr("Search Calendar"));
    const empty = d.createElementNS(X, "div");
    empty.className = "mc-cal-search-empty";
    empty.textContent = tr("No Results");
    empty.hidden = true;
    panel.append(list, empty);
    box.append(panel);
    panel.addEventListener("scroll", () => this.grow(w), { passive: true });
    const rowOf = event => event.target.closest?.(".mc-cal-search-row");
    panel.addEventListener("click", event => {
      const row = rowOf(event);
      if (row?.__mcItem) {
        this.select(w, row);
      }
    });
    panel.addEventListener("dblclick", event => {
      const item = rowOf(event)?.__mcItem;
      if (item) {
        this.open(w, item);
      }
    });
    // Tastatur: Pfeile wählen, Eingabetaste öffnet, Escape zurück ins Suchfeld
    panel.addEventListener("keydown", event => {
      const rows = [...panel.querySelectorAll(".mc-cal-search-row")];
      const row = rowOf(event);
      if (event.key == "Escape") {
        event.preventDefault();
        this.searchField(w)?.focus();
      } else if (event.key == "Enter" && row?.__mcItem) {
        event.preventDefault();
        this.open(w, row.__mcItem);
      } else if (["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) {
        event.preventDefault();
        const next = rows[calSearchStep(rows.length, rows.indexOf(row), event.key)];
        if (next) {
          this.focusRow(w, next);
        }
      }
    });
    // aus dem Suchfeld mit Pfeil nach unten in die Liste
    if (!w.__mcCalSearchKey) {
      w.__mcCalSearchKey = event => {
        const tabMode = w.document.getElementById("tabmail")?.currentTabInfo?.mode?.name;
        if (!calSearchKeyApplies(tabMode, event.key, panel.hidden, event.target?.closest?.("global-search-bar"))) {
          return;
        }
        const row = panel.querySelector(".mc-cal-search-row[selected]") || panel.querySelector(".mc-cal-search-row");
        if (row) {
          event.preventDefault();
          event.stopPropagation();
          this.focusRow(w, row);
        }
      };
      w.document.addEventListener("keydown", w.__mcCalSearchKey, true);
    }
    return panel;
  },

  searchField(w) {
    return w.document.querySelector("global-search-bar");
  },

  // Zeile fokussieren und wählen (Vorleser: aria-selected)
  focusRow(w, row) {
    row.focus();
    row.scrollIntoView?.({ block: "nearest" });
    this.select(w, row);
    this.keepFocus(w, row);
  },

  // Ein gewählter Termin nimmt sich in der Ansicht selbst den Fokus, nach einem Wechsel der Woche auch verspätet, und
  // mit seinem Kasten geht der Fokus beim Neuzeichnen ganz verloren: die Tastatur bleibt in der Trefferliste
  keepFocus(w, row) {
    const end = Date.now() + 1500, mine = this.state(w).keep = {};
    const stop = () => { mine.off = true; };
    w.addEventListener("mousedown", stop, { capture: true, once: true });
    const check = () => {
      if (mine.off || this.state(w).keep !== mine || !row.isConnected || !row.hasAttribute("selected") || Date.now() > end) {
        w.removeEventListener("mousedown", stop, true);
        return;
      }
      const active = w.document.activeElement;
      if (!active || active == w.document.body || active.localName == "calendar-event-box") {
        row.focus();
      }
      w.setTimeout(check, 30);
    };
    check();
  },

  // Termin öffnen wie der Doppelklick
  open(w, item) {
    try {
      if (Services.prefs.getBoolPref("calendar.events.defaultActionEdit", true)) {
        w.modifyEventWithDialog(item, true);
      } else {
        w.openEventDialogForViewing(item);
      }
    } catch (e) {
      log("cal search open error", e);
    }
  },

  // Bereich samt Zustand entfernen (Erweiterung beendet)
  remove(w) {
    if (w.__mcCalSearchKey) {
      w.document.removeEventListener("keydown", w.__mcCalSearchKey, true);
      delete w.__mcCalSearchKey;
    }
    this.unwatch(w);
    w.document.getElementById("mc-cal-search")?.remove();
    w.document.documentElement.removeAttribute("mc-cal-searching");
    delete w.__mcCalSearch;
  },

  // Termin in der Ansicht wählen, wie Thunderbirds Terminliste (unifinderSelect)
  async select(w, row) {
    const item = row.__mcItem;
    for (const other of w.document.querySelectorAll("#mc-cal-search .mc-cal-search-row[selected]")) {
      other.removeAttribute("selected");
      other.setAttribute("aria-selected", "false");
    }
    row.setAttribute("selected", "");
    row.setAttribute("aria-selected", "true");
    const st = this.state(w);
    st.selected = item.hashId;
    st.picked = item;
    try {
      const view = w.currentView();
      const start = item.startDate;
      if (start && (view.startDate.compare(start) > 0 || view.endDate.compare(start) <= 0)) {
        view.goToDay(start);
        await view.ready;
        // Inzwischen kann ein anderer Treffer markiert oder die Suche zu sein: nie den von vorhin wählen, sonst träfe
        // Entf einen anderen Termin als den markierten
        if (!st.selected) {
          return;
        }
      }
      view.setSelectedItems([st.picked], true);
      w.calendarController?.onSelectionChanged({ detail: [st.picked] });
    } catch (e) {
      log("cal search select error", e);
    }
  },

  // Suchbegriff aus dem Suchfeld oben
  set(w, text) {
    const st = this.state(w);
    const was = st.term;
    st.term = text || "";
    if (st.term != was) {
      // neuer Begriff: wieder höchstens CAL_SEARCH_MAX um heute
      st.sorted = null;
      st.ext = null;
      st.win = null;
    }
    const panel = this.panel(w);
    if (!panel) {
      return;
    }
    if (!st.term.trim()) {
      panel.hidden = true;
      panel.querySelector(".mc-cal-search-list").replaceChildren();
      w.document.documentElement.removeAttribute("mc-cal-searching");
      this.unwatch(w);
      // ohne Beobachter sieht ein noch laufendes Laden spätere Änderungen nicht: verwerfen
      st.gen = (st.gen || 0) + 1;
      st.items = null;
      st.selected = null;
      st.sorted = null;
      st.ext = null;
      st.win = null;
      return;
    }
    panel.hidden = false;
    w.document.documentElement.setAttribute("mc-cal-searching", "");
    this.watch(w);
    this.load(w).then(() => {
      if (st.term == text) {
        this.render(w, was != text);
      }
    });
  },

  // alle Termine (Wiederholungen erst beim Zeichnen aufgelöst) einmal je Suche.
  // st.gen zählt jede Änderung an den Kalendern: eine Abfrage, die vor der
  // Änderung begann, kennt diese nicht – ihr Ergebnis wird verworfen und eine
  // neue Abfrage gestartet (vorher gab load() das laufende alte Laden zurück)
  load(w) {
    const st = this.state(w);
    if (st.items) {
      return Promise.resolve();
    }
    const gen = st.gen || 0;
    if (!st.loading || st.loadingGen !== gen) {
      const { cal } = ChromeUtils.importESModule("resource:///modules/calendar/calUtils.sys.mjs");
      const loading = cal.view.getCompositeCalendar(w)
        .getItemsAsArray(Ci.calICalendar.ITEM_FILTER_TYPE_EVENT, 0, null, null)
        .then(items => {
          if ((st.gen || 0) === gen) {
            st.items = items || [];
          }
        })
        .catch(e => {
          log("cal search load error", e);
          if ((st.gen || 0) === gen) {
            st.items = [];
          }
        })
        .finally(() => {
          if (st.loading === loading) {
            st.loading = null;
          }
        });
      st.loading = loading;
      st.loadingGen = gen;
    }
    // veraltetes Ergebnis verworfen: auf die neue Abfrage warten, solange die Suche läuft
    return st.loading.then(() => (!st.items && st.observer ? this.load(w) : undefined));
  },

  // Änderungen an Terminen während der Suche: neu laden und zeichnen
  watch(w) {
    const st = this.state(w);
    if (st.observer) {
      return;
    }
    const { cal } = ChromeUtils.importESModule("resource:///modules/calendar/calUtils.sys.mjs");
    let timer = null;
    const refresh = () => {
      w.clearTimeout(timer);
      timer = w.setTimeout(() => {
        const term = st.term;
        if (!term || !st.observer) {
          return;
        }
        st.gen = (st.gen || 0) + 1;
        st.items = null;
        // Treffer neu bauen; das nachgeladene Fenster (ext) bleibt
        st.sorted = null;
        this.load(w).then(() => st.term == term && this.render(w, false));
      }, 200);
    };
    st.observer = {
      QueryInterface: ChromeUtils.generateQI(["calIObserver", "calICompositeObserver"]),
      onStartBatch() {},
      onEndBatch: refresh,
      onLoad: refresh,
      onAddItem: refresh,
      onModifyItem: refresh,
      onDeleteItem: refresh,
      onError() {},
      onPropertyChanged: refresh,
      // Ausblenden löscht nur das Merkmal: ohne dies blieben die Termine des Kalenders in der Trefferliste
      onPropertyDeleting: refresh,
      onCalendarAdded: refresh,
      onCalendarRemoved: refresh,
      onDefaultCalendarChanged() {},
    };
    st.composite = cal.view.getCompositeCalendar(w);
    st.composite.addObserver(st.observer);
  },

  unwatch(w) {
    const st = this.state(w);
    if (st.observer) {
      try {
        st.composite?.removeObserver(st.observer);
      } catch {} // gewollt: Beobachter schon entfernt
      st.observer = null;
    }
  },

  render(w, scrollToToday) {
    const st = this.state(w);
    const panel = this.panel(w);
    if (!panel || panel.hidden) {
      return;
    }
    const d = w.document;
    const X = "http://www.w3.org/1999/xhtml";
    const { cal } = ChromeUtils.importESModule("resource:///modules/calendar/calUtils.sys.mjs");
    const tz = cal.dtz.defaultTimezone;
    const now = cal.dtz.now();
    const t = new Date(now.year, now.month, now.day), m = new Date(now.year, now.month, now.day + 1);
    const today = calDayKey(t.getFullYear(), t.getMonth(), t.getDate());
    const tomorrow = calDayKey(m.getFullYear(), m.getMonth(), m.getDate());
    // Treffer nur neu bauen, wenn Termine, Begriff oder Tag sich geändert haben (nicht beim Nachladen)
    if (!st.sorted || st.sortedDay != today || st.sortedTerm != st.term) {
      const from = now.clone(), to = now.clone();
      from.isDate = to.isDate = true;
      from.year -= 1;
      to.year += 2;
      const entries = [];
      const add = item => {
        const start = item.startDate;
        if (!start) {
          return;
        }
        const local = start.isDate ? start : start.getInTimezone(tz);
        entries.push({ item, key: calDayKey(local.year, local.month, local.day), allDay: start.isDate, time: local.nativeTime, local });
      };
      const hit = item => calSearchMatch(st.term, ["SUMMARY", "DESCRIPTION", "LOCATION", "URL"].map(p => item.getProperty(p)));
      for (const item of st.items || []) {
        if (item.recurrenceInfo) {
          // Serie: jedes Vorkommen für sich – ein geändertes Vorkommen (eigener
          // Titel, Ort …) trifft auch ohne die Serie bzw. fehlt trotz der Serie
          try {
            const info = item.recurrenceInfo;
            if (!hit(item) && !info.getExceptionIds().some(id => hit(info.getExceptionFor(id)))) {
              continue;
            }
            for (const occ of info.getOccurrences(from, to, 0)) {
              if (hit(occ)) {
                add(occ);
              }
            }
          } catch (e) {
            log("cal search occurrences error", e);
          }
        } else if (hit(item)) {
          add(item);
        }
      }
      st.sorted = calSearchSort(entries);
      st.sortedDay = today;
      st.sortedTerm = st.term;
    }
    const sorted = st.sorted;
    const list = panel.querySelector(".mc-cal-search-list");
    const empty = panel.querySelector(".mc-cal-search-empty");
    empty.hidden = sorted.length > 0;
    list.hidden = !sorted.length;
    if (!sorted.length) {
      st.win = null;
      list.replaceChildren();
      return;
    }
    const win = st.win = calSearchWindow(sorted, today, CAL_SEARCH_MAX, st.ext);
    const groups = calSearchGroups(sorted.slice(win.from, win.to), today, tomorrow);
    const dayOptions = { weekday: "long", day: "numeric", month: "long", year: "numeric" };
    let dayFormat;
    try {
      dayFormat = new Intl.DateTimeFormat(regionLocale(), dayOptions);
    } catch {
      dayFormat = new Intl.DateTimeFormat(undefined, dayOptions);
    }
    const el = (cls, text) => {
      const node = d.createElementNS(X, "div");
      node.className = cls;
      if (text != null) {
        node.textContent = text;
      }
      return node;
    };
    let todayNode = null;
    const out = [];
    for (const g of groups) {
      const group = el("mc-cal-search-group");
      const y = Math.floor(g.key / 10000), mo = Math.floor(g.key / 100) % 100 - 1, da = g.key % 100;
      const label = g.kind == "today" ? tr("Today") : g.kind == "tomorrow" ? tr("Tomorrow") : dayFormat.format(new Date(y, mo, da));
      const head = el("mc-cal-search-day", label);
      head.toggleAttribute("mc-today", g.kind == "today");
      group.append(head);
      if (g.kind == "today") {
        todayNode = group;
      }
      for (const e of g.items) {
        const row = el("mc-cal-search-row");
        row.setAttribute("role", "option");
        row.setAttribute("tabindex", "-1");
        row.__mcItem = e.item;
        const icon = el("mc-cal-search-icon");
        icon.style.setProperty("--mc-cal-color", calendarColor(e.item.calendar));
        let time = tr("all-day");
        if (!e.allDay) {
          try {
            time = cal.dtz.formatter.formatTime(e.local);
          } catch {
            time = "";
          }
        }
        row.setAttribute("aria-label", `${e.item.title || ""}, ${time}`);
        row.append(icon, el("mc-cal-search-title", e.item.title || ""), el("mc-cal-search-time", time));
        const isSel = !!st.selected && e.item.hashId == st.selected;
        row.toggleAttribute("selected", isSel);
        row.setAttribute("aria-selected", String(isSel));
        group.append(row);
      }
      out.push(group);
    }
    const keep = panel.scrollTop;
    // Fokus auf derselben Zeile halten (Vorkommen über hashId, auch über eine Nachladegrenze)
    const focused = list.contains(d.activeElement) ? d.activeElement.closest?.(".mc-cal-search-row")?.__mcItem?.hashId : null;
    list.replaceChildren(...out);
    panel.scrollTop = scrollToToday && todayNode ? todayNode.offsetTop - list.offsetTop : keep;
    if (focused) {
      [...list.querySelectorAll(".mc-cal-search-row")].find(r => r.__mcItem?.hashId == focused)?.focus({ preventScroll: true });
    }
  },

  // Nachladen beim Rollen (U7Hqk): am Rand das Fenster um CAL_SEARCH_STEP erweitern, Lage halten
  grow(w) {
    const st = this.state(w);
    const panel = this.panel(w);
    const list = panel?.querySelector(".mc-cal-search-list");
    if (!panel || !list || panel.hidden || !st.sorted || !st.win || st.growing) {
      return;
    }
    const total = st.sorted.length;
    const dir = calSearchEdge(panel.scrollTop, panel.clientHeight, panel.scrollHeight, st.win, total, 300);
    if (!dir) {
      return;
    }
    const next = calSearchGrow(st.win, total, dir, CAL_SEARCH_STEP);
    const i = calSearchTodayIndex(st.sorted, st.sortedDay);
    st.ext = { before: i - next.from, after: next.to - i };
    const height = list.scrollHeight, top = panel.scrollTop;
    st.growing = true;
    try {
      this.render(w, false);
      if (dir < 0) {
        panel.scrollTop = top + (list.scrollHeight - height);
      }
    } finally {
      st.growing = false;
    }
  },
};

// Kalender: Rückfrage bei einem Vorkommen einer Serie wie Apple Kalender auch mit
// „Dieses und alle zukünftigen“ (Bearbeiten und Löschen von Terminen). Thunderbird
// hat den Knopf in seiner Rückfrage (calendar-occurrence-prompt), blendet ihn aber
// aus und führt die Antwort nicht aus (promptOccurrenceModification wirft). Hier:
// Knopf einblenden, die Serie am Vorkommen teilen – die bisherige endet vor ihm,
// ab ihm gilt eine neue Serie (neue UID) mit denselben Regeln; beim Löschen endet
// die Serie nur vor dem Vorkommen. Ist das Vorkommen das erste, gilt „alle“.
// Aufgaben haben ihre eigene Rückfrage (hookTaskInfo) und bleiben unberührt.

// Ende (UNTIL) des vorderen Teils kurz vor dem Vorkommen rid: ganztägig der
// Vortag, sonst eine Sekunde vorher
function untilBefore(rid) {
  const { cal } = ChromeUtils.importESModule("resource:///modules/calendar/calUtils.sys.mjs");
  const u = rid.clone();
  u.addDuration(cal.createDuration(u.isDate ? "-P1D" : "-PT1S"));
  return u;
}

// Gibt es vor dem Vorkommen at ein früheres der Serie? Thunderbirds Abfrage sieht ein früheres Vorkommen nicht,
// das vor den Serienbeginn oder hinter at verschoben wurde (es zählt dort mit seinem neuen Beginn). Geänderte
// Vorkommen stehen aber mit ihrem ursprünglichen Platz in getExceptionIds; gelöschte stehen dort nicht
function occurrenceBefore(info, start, at) {
  return info.getOccurrenceDates(start, at, 0).some(d => d.compare(at) < 0)
    || info.getExceptionIds().some(id => id.compare(at) < 0);
}

// Serie parent am Vorkommen rid teilen. Rückgabe { head, tail }: head = Kopie der
// Serie, die vor rid endet (Regeln mit Zahl oder späterem Ende enden vor rid,
// spätere Zusatztermine und geänderte Vorkommen fallen weg); tail = neue Serie ab
// rid (neue UID, Dauer wie die Serie, Regeln mit Zahl um die schon gewesenen
// Vorkommen gekürzt, frühere Zusatz-/Ausnahmedaten und geänderte Vorkommen weg);
// ist rid ein Zusatztermin, beginnt sie am nächsten Regeltermin und behält ihn als Zusatztermin.
// null, wenn vor rid kein Vorkommen liegt (dann ist „ab hier“ die ganze Serie)
function splitSeries(parent, rid) {
  const { cal } = ChromeUtils.importESModule("resource:///modules/calendar/calUtils.sys.mjs");
  const info = parent.recurrenceInfo;
  const start = parent.startDate;
  if (!info || !start || !rid) {
    return null;
  }
  const at = rid.getInTimezone(start.timezone);
  at.isDate = start.isDate;
  const isRule = r => r instanceof Ci.calIRecurrenceRule;
  // Zusatztermine können vor dem Serienbeginn liegen, ebenso geänderte Vorkommen, deren Platz keine Regel mehr ergibt
  // (Thunderbird zeigt auch sie); die Suche nach einem früheren Vorkommen beginnt am frühesten
  const extras = info.getRecurrenceItems().filter(r => !isRule(r) && !r.isNegative && r.date.isDate == start.isDate).map(r => r.date);
  const first = [...extras, ...info.getExceptionIds().filter(id => id.isDate == start.isDate)].reduce((a, d) => (d.compare(a) < 0 ? d : a), start);
  if (!occurrenceBefore(info, first, at)) {
    return null;
  }
  const until = untilBefore(at);
  // Beginn der Serie item umsetzen. Ohne Wiederholung: sonst verschiebt Thunderbird Regeln, Ausnahmen und
  // Ausnahmedaten um dieselbe Spanne mit (onStartDateChange). addDuration rechnet auf der Uhr, die Dauer der Serie liest
  // Thunderbird aber in verstrichener Zeit zurück: Was über eine Zeitumstellung fehlt oder zu viel ist, kommt dazu.
  // Nicht über UTC rechnen: getInTimezone irrt zurück in die Zone Stunden um die Umstellung herum um eine Stunde
  const duration = parent.duration?.clone?.() ?? parent.endDate.subtractDate(start);
  const moveStart = (item, date) => {
    const ri = item.recurrenceInfo;
    item.recurrenceInfo = null;
    item.startDate = date.clone();
    const end = date.clone();
    end.addDuration(duration);
    const rest = cal.createDuration();
    rest.inSeconds = duration.inSeconds - end.subtractDate(date).inSeconds;
    end.addDuration(rest);
    item.endDate = end;
    item.recurrenceInfo = ri;
  };
  // vor rid liegen nur solche: Der Beginn zählt immer als Vorkommen, der vordere Teil muss also am frühesten davon
  // beginnen (sonst bliebe der erste Regeltermin auch vorn stehen), und die Regeln (ab dem bisherigen Beginn) gehören ganz zum neuen Teil
  const onlyExtras = at.compare(start) <= 0 && first.compare(at) < 0;
  const dropExceptions = (ri, keep) => {
    for (const exid of ri.getExceptionIds()) {
      if (!keep(exid.compare(at) < 0)) {
        ri.removeExceptionFor(exid);
      }
    }
  };

  const head = parent.clone();
  const hi = head.recurrenceInfo;
  const headItems = [];
  for (const r of hi.getRecurrenceItems()) {
    const c = r.clone();
    if (onlyExtras && isRule(c) && !c.isNegative) {
      continue;
    }
    if (isRule(c)) {
      // Regel mit Zahl nur kürzen, wenn sie noch Vorkommen ab rid hat – sonst würde
      // UNTIL sie bis vor rid verlängern (z. B. COUNT=3 und ein späterer Zusatztermin)
      const byCountReaches = () => r.getOccurrences(start, start, at, 0).filter(d => d.compare(at) < 0).length < c.count;
      if (!c.isNegative && (c.isByCount ? byCountReaches() : !c.untilDate || c.untilDate.compare(until) > 0)) {
        c.count = 0;
        c.untilDate = until;
      }
    } else if (!c.isNegative && c.date.compare(at) >= 0) {
      continue; // Zusatztermin ab dem Vorkommen gehört zum neuen Teil
    }
    headItems.push(c);
  }
  hi.setRecurrenceItems(headItems);
  dropExceptions(hi, before => before);
  if (onlyExtras) {
    moveStart(head, first.getInTimezone(start.timezone));
  }

  const tail = parent.clone();
  tail.id = cal.getUUID();
  const ti = tail.recurrenceInfo;
  // Die Regeln nehmen Tag, Uhrzeit und Takt vom Beginn. Ist rid ein Zusatztermin, beginnt der neue Teil darum am nächsten
  // Regeltermin (vor dem Serienbeginn: an diesem) und der Zusatztermin bleibt einer. Ohne weiteren Regeltermin beginnt er
  // an rid und hat keine Regel mehr: Sie zählte sonst von dort neu, oder eine bisher nicht ausgewertete zweite gälte
  let from = at;
  let rulesOver = false;
  if (at.compare(start) < 0) {
    from = start;
  } else if (at.compare(start) > 0 && extras.some(d => d.compare(at) == 0)) {
    // nur die erste Regel: weitere wertet Thunderbird nicht aus (CalRecurrenceInfo, MAX_RULES)
    const rule = info.getRecurrenceItems().find(r => isRule(r) && !r.isNegative);
    const next = rule?.getNextOccurrence(start, until);
    from = next?.getInTimezone(start.timezone) ?? at;
    rulesOver = !next;
  }
  moveStart(tail, from);
  const tailItems = [];
  for (const r of ti.getRecurrenceItems()) {
    const c = r.clone();
    if (isRule(c)) {
      if (rulesOver && !c.isNegative) {
        continue;
      }
      if (!c.isNegative && c.isByCount) {
        const past = r.getOccurrences(start, start, at, 0).filter(d => d.compare(at) < 0).length;
        if (c.count - past <= 0) {
          continue;
        }
        c.count = c.count - past;
      }
    } else if (c.date.compare(at) < 0) {
      continue;
    }
    tailItems.push(c);
  }
  ti.setRecurrenceItems(tailItems);
  dropExceptions(ti, before => !before);
  return { head, tail };
}

// Serie parent so, wie sie jetzt im Kalender steht, und ihr Teil vor rid. Zwischen Rückfrage, Dialog und Speichern
// kann sie sich geändert haben (eine gemeldete Erinnerung wird als erledigt in die Serie geschrieben); mit dem alten
// Stand lehnt der Kalender das Kürzen ab, und die alte Serie liefe neben der neuen weiter.
// Scheitert das Nachlesen, wird mit dem bekannten Stand gekürzt (wie bei einer nicht mehr gefundenen Serie):
// sonst wäre der neue Teil schon angelegt und die alte Serie liefe ungekürzt weiter
// head ist null, wenn der sonst unveränderten Serie inzwischen alle früheren Termine fehlen (anderswo gelöscht): dann
// bleibt kein vorderer Teil, und die alte Serie wird gelöscht statt gekürzt. Wurde sie anderswo umgebaut (Beginn, Regel),
// ist nicht mehr zu sagen, welche Termine gemeint waren: Fehler, nichts wird gelöscht. Mit replaced (ein neuer Teil
// ersetzt die Termine ab rid) gilt das auch, wenn noch frühere da sind: der neue Teil kennt nur die Regel vom Öffnen,
// und was es nur in der umgebauten Serie gibt (anderswo verlängert), verschwände ohne Hinweis
async function currentHead(parent, rid, split, replaced = false) {
  let now = null;
  try {
    now = await parent.calendar.getItem(parent.id);
    const fresh = now && splitSeries(now, rid);
    // (beginnt sie jetzt erst ab rid, hält ein geändertes Vorkommen von früher splitSeries nicht vom Kürzen ab: das Ende
    // läge vor dem Beginn, und alle Termine nach dem neuen Beginn gingen verloren)
    const startsLater = now?.startDate && now.startDate.compare(rid) >= 0 && now.startDate.compare(parent.startDate) != 0;
    const rebuilt = replaced && fresh && now.recurrenceInfo && reachesFrom(now.recurrenceInfo, rid) && !sameCourse(now, parent);
    if (fresh && !startsLater && !rebuilt) {
      return { head: fresh.head, old: now };
    }
  } catch (e) {
    log("series reread error", String(e).slice(0, 160));
    return { head: split.head, old: parent };
  }
  if (!now?.startDate) {
    return { head: split.head, old: parent };
  }
  if (!now.recurrenceInfo && now.startDate.compare(rid) < 0) {
    return { head: now.clone(), old: now }; // inzwischen ohne Wiederholung: der einzelne frühere Termin bleibt, wie er ist
  }
  if (!onlyEarlierGone(now, parent)) {
    throw new Error("series changed elsewhere");
  }
  return { head: null, old: now };
}

// Unterscheiden sich zwei Serien höchstens durch einzelne Termine (gleicher Beginn, gleiche Regeln)?
function sameCourse(a, b) {
  const isRule = r => r instanceof Ci.calIRecurrenceRule;
  const rules = item => item.recurrenceInfo.getRecurrenceItems().filter(isRule).map(r => r.icalString).sort().join("\n");
  return a.startDate.isDate == b.startDate.isDate && a.startDate.compare(b.startDate) == 0 && rules(a) == rules(b);
}

// Kann die Wiederholung info ab rid noch Termine haben? Nicht, wenn sie schon gekürzt ist (auch durch ein Kürzen,
// dessen Antwort verloren ging)
function reachesFrom(info, rid) {
  const isRule = r => r instanceof Ci.calIRecurrenceRule;
  return info.getRecurrenceItems().some(r => !r.isNegative && (isRule(r)
    ? r.isByCount || !r.untilDate || r.untilDate.compare(rid) >= 0 : r.date.compare(rid) >= 0));
}

// Unterscheidet sich die Serie now von parent nur durch einzelne Termine, und liegt auch vor ihrem Beginn keiner?
// (Zusatztermine dort sieht splitSeries nicht)
function onlyEarlierGone(now, parent) {
  const isRule = r => r instanceof Ci.calIRecurrenceRule;
  if (!now.recurrenceInfo || !sameCourse(now, parent)) {
    return false;
  }
  const dates = now.recurrenceInfo.getRecurrenceItems().filter(r => !isRule(r));
  return !dates.some(r => !r.isNegative && r.date.compare(now.startDate) < 0 &&
    !dates.some(x => x.isNegative && x.date.compare(r.date) == 0));
}

// Nach dem Löschen: Steht die Serie noch im Kalender? Ein Kalender mit Zwischenspeicher (CalDAV) verschluckt beim Löschen
// Fehler des Servers (CalCachedCalendar.deleteItem). Offline bleibt sie dort stehen, ist aber zum Löschen vermerkt
async function assertDeleted(calendar, id) {
  const item = await calendar.getItem(id);
  const cache = (calendar.wrappedJSObject || calendar).mCachedCalendar;
  if (item && (await cache?.getItemOfflineFlag(item)) != Ci.calIChangeLog.OFFLINE_FLAG_DELETED_RECORD) {
    throw new Error("series still there after delete");
  }
}

// Was seit dem Öffnen des Dialogs anderswo an Terminen nach rid geschah: gelöschte, zusätzliche (added, removed: Einträge
// der Wiederholung), einzeln geänderte (changed) und auf den Stand der Serie zurückgesetzte Termine (reset). Verglichen
// wird die Serie beim Öffnen (parent) mit der im Kalender. Der gewählte Termin selbst zählt nicht: er bleibt, wie der
// Nutzer ihn gerade speichert. null: nicht zu sagen
async function changesElsewhere(parent, rid) {
  try {
    const was = parent.recurrenceInfo;
    const now = (await parent.calendar.getItem(parent.id))?.recurrenceInfo;
    const isRule = r => r instanceof Ci.calIRecurrenceRule;
    // endet die Serie schon vor rid, sagt sie über die späteren nichts
    if (!was || !now || !reachesFrom(now, rid)) {
      return null;
    }
    const dates = info => info.getRecurrenceItems().filter(r => !isRule(r) && r.date.compare(rid) > 0);
    const missingIn = (list, others) => list.filter(r => !others.some(o => sameDate(r, o))).map(r => r.clone());
    return { added: missingIn(dates(now), dates(was)), removed: missingIn(dates(was), dates(now)),
      reset: was.getExceptionIds().filter(id => id.compare(rid) > 0 && !now.getExceptionFor(id)).map(id => id.clone()),
      changed: now.getExceptionIds().filter(id => id.compare(rid) > 0).map(id => now.getExceptionFor(id))
        .filter(ex => was.getExceptionFor(ex.recurrenceId)?.icalString != ex.icalString).map(ex => ex.clone()) };
  } catch (e) {
    log("series compare error", String(e).slice(0, 160));
    return null;
  }
}
const sameDate = (x, y) => x.isNegative == y.isNegative && x.date.compare(y.date) == 0;

// Neuer Teil item (aus dem Dialog, entstanden aus tail) samt changes (changesElsewhere). Hat der Nutzer den Beginn
// verschoben, wandern die Plätze mit, wie bei Thunderbirds onStartDateChange. Der Dialog behält die Wiederholung vom
// Öffnen, deshalb bei jedem Speichern wieder anzuwenden. Scheitert es, gilt item unverändert
function withChanges(item, changes, tail) {
  if (!item.recurrenceInfo || !changes || !Object.values(changes).some(list => list.length)) {
    return item;
  }
  try {
    const { cal } = ChromeUtils.importESModule("resource:///modules/calendar/calUtils.sys.mjs");
    const isRule = r => r instanceof Ci.calIRecurrenceRule;
    const merged = item.clone(); // der Dialog übergibt einen unveränderlichen Termin
    const info = merged.recurrenceInfo;
    const from = tail.startDate, to = merged.startDate;
    const moved = from.compare(to) != 0 || from.isDate != to.isDate;
    const place = date => {
      const d = moved ? date.getInTimezone(to.timezone) : date.clone();
      if (moved) {
        d.addDuration(to.getInTimezone(cal.dtz.UTC).subtractDate(from.getInTimezone(cal.dtz.UTC)));
        d.isDate = to.isDate;
      }
      return d;
    };
    const placed = r => {
      const c = r.clone();
      c.date = place(r.date);
      return c;
    };
    const gone = changes.removed.map(placed), added = changes.added.map(placed);
    const items = info.getRecurrenceItems().filter(r => isRule(r) || !gone.some(g => sameDate(g, r)));
    items.push(...added.filter(r => !items.some(o => !isRule(o) && sameDate(r, o))));
    info.setRecurrenceItems(items);
    for (const c of added.filter(r => r.isNegative)) {
      info.removeExceptionFor(c.date);
    }
    for (const id of changes.reset) {
      info.removeExceptionFor(place(id));
    }
    for (const ex of changes.changed) {
      const c = ex.clone();
      c.parentItem = merged;
      c.id = merged.id;
      c.recurrenceId = place(ex.recurrenceId);
      info.modifyException(c, true);
    }
    return merged;
  } catch (e) {
    log("series merge error", String(e).slice(0, 160));
    return item;
  }
}

// Thunderbirds Rückfrage mit eingeblendetem „… und alle zukünftigen“; Antwort
// 0 Abbrechen, 1 nur dieses, 2 dieses und alle zukünftigen, 3 alle
function askOccurrenceFollowing(win, item, action) {
  const rv = { value: 0, items: [item], action, mcFollowing: true };
  openOccurrencePrompt(win, rv);
  return rv.value;
}

// Rückfrage bei Serien wie das Hinweisfenster von Apple Kalender: als Kachel im
// Fenster (gDialogBox, wie die übrigen Rückfragen) statt als eigenes Fenster mit
// Titelzeile und Fensterknöpfen; fette Überschrift, ein Satz, darunter die Wahlen
// als gleich breite Kapseln übereinander und zuletzt „Cancel“. Wo „… und alle
// zukünftigen“ angeboten wird, entfällt „Alle Vorkommen“ (die ganze Serie löscht
// bzw. ändert man über das erste Vorkommen). Gestaltung: spaces.css „Rückfrage
// wiederholter Termin“. Thunderbirds Antworten bleiben: 0 Abbrechen (Escape),
// 1 nur dieses (Standardknopf, Eingabetaste), 2 dieses und alle zukünftigen, 3 alle
const OCCURRENCE_PROMPT_URL = "chrome://calendar/content/calendar-occurrence-prompt.xhtml";

function occurrencePromptTexts(action, type, following) {
  const del = action == "delete";
  if (type == "event") {
    return {
      title: del ? "You’re deleting an event." : "You’re changing a repeating event.",
      text: del
        ? (following ? "Do you want to delete this and all future occurrences of this event, or only the selected occurrence?"
          : "Do you want to delete all occurrences of this event, or only the selected occurrence?")
        : (following ? "Do you want to change only this occurrence of the event, or this and all future occurrences?"
          : "Do you want to change only this occurrence of the event, or all occurrences?"),
      one: del ? "Delete Only This Event" : "Change Only This Event",
      future: del ? "Delete All Future Events" : "Change All Future Events",
      all: del ? "Delete All Occurrences" : "Change All Occurrences",
    };
  }
  return {
    title: del ? "You’re deleting a task." : "You’re changing a repeating task.",
    text: del ? "Do you want to delete all occurrences of this task, or only the selected occurrence?"
      : "Do you want to change only this occurrence of the task, or all occurrences?",
    one: del ? "Delete Only This Task" : "Change Only This Task",
    future: del ? "Delete All Future Tasks" : "Change All Future Tasks",
    all: del ? "Delete All Occurrences" : "Change All Occurrences",
  };
}

// Inhalt der geladenen Rückfrage umbauen (nach Thunderbirds onLoad); Knopftexte
// als eigene Zeile im Knopf, damit Thunderbirds Übersetzung sie nicht zurücksetzt
function setupOccurrencePrompt(pw) {
  const doc = pw.document, root = doc.documentElement;
  const rv = pw.arguments?.[0];
  const box = doc.getElementById("accept-buttons-box"), dlg = doc.querySelector("dialog");
  if (!rv || !box || !dlg || root.hasAttribute("mc-alert")) {
    return;
  }
  const action = rv.action || "edit";
  const items = rv.items || [];
  const types = new Set(items.map(i => (i.isEvent?.() ? "event" : "task")));
  const type = types.size == 1 ? [...types][0] : "mixed";
  const following = doc.getElementById("accept-allfollowing-button");
  const parent = doc.getElementById("accept-parent-button");
  const one = doc.getElementById("accept-occurrence-button");
  if (rv.mcFollowing) {
    following?.removeAttribute("hidden");
  }
  const withFuture = !!following && !following.hidden;
  if (withFuture) {
    parent?.setAttribute("hidden", "true");
  }
  // eigene Texte nur für ein einzelnes Vorkommen beim Löschen und Ändern; Kopieren,
  // Ausschneiden und mehrere Termine behalten Thunderbirds Texte im neuen Aufbau
  const own = items.length == 1 && type != "mixed" && (action == "delete" || action == "edit")
    ? occurrencePromptTexts(action, type, withFuture) : null;
  const X = "http://www.w3.org/1999/xhtml";
  const head = doc.createElementNS(X, "div");
  head.className = "mc-alert-head";
  const title = doc.createElementNS(X, "div");
  title.className = "mc-alert-title";
  title.textContent = own ? tr(own.title) : doc.title;
  head.append(title);
  if (own) {
    const text = doc.createElementNS(X, "div");
    text.className = "mc-alert-text";
    text.textContent = tr(own.text);
    head.append(text);
  }
  box.before(head);
  const label = (b, text) => {
    const inner = b?.querySelector(".button-box");
    if (!inner || !text) {
      return;
    }
    const span = doc.createElementNS(X, "span");
    span.className = "mc-alert-label";
    span.textContent = text;
    inner.append(span);
    b.setAttribute("mc-own-label", "");
    b.setAttribute("aria-label", text);
  };
  if (own) {
    label(one, tr(own.one));
    label(following, tr(own.future));
    label(parent, tr(own.all));
  }
  // „Cancel“ als letzte Kapsel der Reihe; Thunderbirds Knopfzeile unten rechts entfällt
  const cancel = doc.createXULElement("button");
  cancel.id = "mc-alert-cancel";
  cancel.className = "occurrence-accept-buttons";
  cancel.setAttribute("label", tr("Cancel"));
  cancel.addEventListener("command", () => dlg.cancelDialog());
  box.append(cancel);
  dlg.shadowRoot?.querySelector(".dialog-button-box")?.setAttribute("hidden", "true");
  root.setAttribute("mc-alert", own && action == "delete" ? "delete" : "");
  // Kachel im Fenster: große Rundung und Glas (spaces.css)
  pw.browsingContext?.embedderElement?.closest?.(".dialogBox")?.setAttribute("mc-alert", "");
}

function openOccurrencePrompt(win, rv) {
  const top = win.browsingContext?.topChromeWindow || win;
  const dialogBox = top.gDialogBox;
  // Kachel im Fenster: SubDialog lädt die Rückfrage in einen Rahmen und misst sie
  // erst, wenn mozSubdialogReady erfüllt ist – der Umbau steht dann schon
  if (dialogBox?.open) {
    const observer = {
      observe(pw) {
        try {
          if (pw.arguments?.[0] === rv && pw.location.href == OCCURRENCE_PROMPT_URL) {
            pw.document.mozSubdialogReady = (async () => {
              await pw.document.l10n?.ready;
              setupOccurrencePrompt(pw);
            })().catch(e => log("occurrence prompt setup error", e));
          }
        } catch (e) {
          log("occurrence prompt error", e);
        }
      },
    };
    Services.obs.addObserver(observer, "subdialog-loaded");
    let done = false;
    try {
      dialogBox.open(OCCURRENCE_PROMPT_URL, rv).catch(e => log("occurrence prompt open error", e)).finally(() => {
        done = true;
      });
      // modal wie bisher: die Aufrufer brauchen die Antwort sofort (wie Thunderbirds Prompter)
      Services.tm.spinEventLoopUntil("halo.spaces:occurrence-prompt", () => done || top.closed);
    } finally {
      Services.obs.removeObserver(observer, "subdialog-loaded");
    }
    return rv.value;
  }
  // ohne Kachel (Fenster ohne gDialogBox): eigenes Fenster mit demselben Umbau
  const observer = {
    observe(w, topic) {
      // neues Fenster lädt zuerst about:blank – bis zur Rückfrage weiter horchen
      if (topic == "domwindowopened") {
        const onLoad = () => {
          if (w.location.href.includes("calendar-occurrence-prompt")) {
            w.removeEventListener("load", onLoad, true);
            Promise.resolve(w.document.l10n?.ready).then(() => setupOccurrencePrompt(w))
              .catch(e => log("occurrence prompt setup error", e));
          }
        };
        w.addEventListener("load", onLoad, true);
      }
    },
  };
  Services.ww.registerNotification(observer);
  try {
    win.openDialog(OCCURRENCE_PROMPT_URL, "PromptOccurrenceModification", "centerscreen,chrome,modal,titlebar", rv);
  } finally {
    Services.ww.unregisterNotification(observer);
  }
  return rv.value;
}

// Thunderbirds eigene Rückfrage (Verschieben, Kopieren, Ausschneiden, Löschen
// mehrerer Termine …) über dieselbe Kachel; Ablauf wie promptOccurrenceModification
// in calendar-item-editing.js
function hookOccurrencePrompt(win, restorers) {
  const orig = win.promptOccurrenceModification;
  if (typeof orig != "function" || win.__mcOccurrencePrompt) {
    return;
  }
  const prompt = function (aItem, aNeedsFuture, aAction) {
    const items = Array.isArray(aItem) ? aItem : [aItem];
    if (!aItem || !items.length || items.every(item => item == item.parentItem)) {
      return orig.call(this, aItem, aNeedsFuture, aAction);
    }
    const rv = { value: 0, items, action: aAction };
    openOccurrencePrompt(win, rv);
    let past = [];
    if (rv.value == 3) {
      past = items.map(item => item.parentItem);
    } else if (rv.value == 2) {
      throw Components.Exception("", Cr.NS_ERROR_NOT_IMPLEMENTED);
    } else if (rv.value == 1) {
      past = items;
    }
    return [Array.isArray(aItem) ? past : past[0], false, rv.value];
  };
  win.promptOccurrenceModification = prompt;
  win.__mcOccurrencePrompt = true;
  restorers.push(() => {
    if (win.promptOccurrenceModification === prompt) {
      win.promptOccurrenceModification = orig;
    }
    delete win.__mcOccurrencePrompt;
  });
}

// „Diesen und folgende“ legt den neuen Teil und das Kürzen der alten Serie in einem Stapel an;
// fehlt Thunderbirds Stapel (andere Version), würde nur angelegt und die alte Serie liefe weiter.
// Schon vor dem Dialog prüfen, auch ob der Stapel von außen sichtbar ist (calendar-item-editing.js
// legt ihn mit var an); sonst schlüge erst das Speichern fehl und die Eingabe ginge verloren
function seriesBatchAvailable(win) {
  return typeof win?.startBatchTransaction == "function" && typeof win?.endBatchTransaction == "function" &&
    "gCalBatchTransaction" in win;
}
function seriesBatchStarted(win) {
  return typeof win?.gCalBatchTransaction?.commit == "function";
}

function hookFollowingOccurrences(win, restorers) {
  const { cal } = ChromeUtils.importESModule("resource:///modules/calendar/calUtils.sys.mjs");
  const { CalModifyTransaction, CalDeleteTransaction } = ChromeUtils.importESModule("resource:///modules/CalTransactionManager.sys.mjs");
  const ctrl = win.calendarViewController;
  const origModify = win.modifyEventWithDialog;
  // einmal je Fenster (hookTaskOpen legt seine Hülle darüber oder darunter)
  if (typeof origModify != "function" || win.__mcFollowing || !ctrl?.deleteOccurrences) {
    return;
  }
  win.__mcFollowing = true;
  // nur ein Vorkommen eines Termins einer beschreibbaren Serie; der neue
  // Termin-Dialog von Thunderbird (Einstellung, aus) kennt keinen neuen Termin im
  // Bearbeiten-Modus – dort bleibt alles wie bei Thunderbird. Einladungen anderer
  // Organisatoren nie teilen (wie Apple Kalender): die neue Serie hätte eine UID, die der
  // Organisator nicht kennt, und sein nächstes Update stellte die alte Serie wieder her
  const occurrenceOf = item => {
    try {
      const one = Array.isArray(item) ? (item.length == 1 ? item[0] : null) : item;
      const invitation = it => it.calendar instanceof Ci.calISchedulingSupport && it.calendar.isInvitation(it);
      return one && one.isEvent() && one.parentItem && one.parentItem != one && one.recurrenceId &&
        !invitation(one) && !invitation(one.parentItem) &&
        cal.acl.isCalendarWritable(one.calendar) && cal.acl.userCanModifyItem(one.parentItem) &&
        !Services.prefs.getBoolPref("calendar.event.createEditDialog.enabled", false) ? one : null;
    } catch {
      return null; // gewollt: kein Kalenderobjekt – Thunderbird entscheidet
    }
  };

  // Einladung oder nicht änderbarer Termin: Thunderbird zeigt dafür ohnehin nur die
  // Übersicht – ohne vorherige Rückfrage „dieses / alle Vorkommen“ (sonst stünde vor
  // der Übersicht einer Serien-Einladung eine Frage, deren „folgende“ die fremde Serie
  // teilen würde). Seit Doppelklick direkt bearbeitet (calendar.events.defaultActionEdit)
  // kommen Einladungen hier an und sehen so weiter genau ihr bisheriges Fenster
  const viewOnly = item => {
    try {
      const one = Array.isArray(item) ? (item.length == 1 ? item[0] : null) : item;
      if (!one?.isEvent?.() || !one.calendar) {
        return null;
      }
      const c = one.calendar;
      const invitation = c.supportsScheduling && c.getSchedulingSupport().isInvitation(one);
      return invitation || !cal.acl.isCalendarWritable(c) || !cal.acl.userCanModifyItem(one) ? one : null;
    } catch {
      return null; // gewollt: kein Kalenderobjekt – Thunderbird entscheidet
    }
  };

  const modify = function (item, prompt, initialDate = null, counter, ...rest) {
    const only = prompt !== false && !counter ? viewOnly(item) : null;
    if (only && typeof win.openEventDialogForViewing == "function") {
      return win.openEventDialogForViewing(only);
    }
    const occ = prompt !== false && !counter ? occurrenceOf(item) : null;
    if (!occ) {
      return origModify.call(this, item, prompt, initialDate, counter, ...rest);
    }
    if (cal.item.findWindow(occ) || cal.item.findWindow(occ.parentItem)) {
      return origModify.call(this, item, prompt, initialDate, counter, ...rest);
    }
    const answer = askOccurrenceFollowing(win, occ, "edit");
    if (answer == 1) {
      return origModify.call(this, occ, false, initialDate);
    }
    const parent = occ.parentItem;
    const split = answer == 2 ? splitSeries(parent, occ.recurrenceId) : null;
    if (answer == 2 && split && !seriesBatchAvailable(win)) {
      log("following: no batch transaction, opening whole series");
      return origModify.call(this, parent, false, initialDate);
    }
    if (answer == 3 || (answer == 2 && !split)) {
      return origModify.call(this, parent, false, initialDate);
    }
    if (!split) {
      return undefined;
    }
    // Bearbeiten-Dialog für den neuen Teil; erst beim Speichern kommt der neue Teil
    // dazu und erst danach endet die alte Serie vor dem Vorkommen (ein Schritt zum
    // Rückgängigmachen) – scheitert das Anlegen (z. B. Server lehnt ab), bleibt die alte
    // Serie unverändert; „Speichern“ ohne Schließen ein weiteres Mal ändert nur noch den neuen Teil und holt
    // ein gescheitertes Kürzen nach (sonst liefe die alte Serie neben der neuen weiter)
    let batch = null; // gesetzt, sobald der neue Teil angelegt ist
    let cut = false;
    let saving = Promise.resolve(); // ein Speichern nach dem anderen, sonst entstünde der neue Teil zweimal
    let changes = null; // was anderswo geschah; nach dem Kürzen ist es der alten Serie nicht mehr anzusehen
    let headIn = null; // neuer Kalender, in den der alte Teil schon umgezogen ist, während er im alten noch steht
    const cutOld = async calendar => {
      const { id, calendar: from } = parent;
      if (headIn && await headIn.getItem(id)) {
        // (ohne eigenen Schritt: der Umzug steht schon im Stapel, sein Rückgängig bringt die alte Serie wieder)
        const left = await from.getItem(id);
        left && await from.deleteItem(left);
        return assertDeleted(from, id);
      }
      const { head, old } = await currentHead(parent, occ.recurrenceId, split, true);
      // (wechselt der Kalender, zieht der alte Teil mit um: sonst bliebe er im alten Kalender zurück, der Termin wäre doppelt)
      const target = calendar?.id && calendar.id != from.id ? calendar : from;
      if (head && target != from) {
        head.calendar = target;
      }
      const step = head ? new CalModifyTransaction(head, target, old, null) : new CalDeleteTransaction(old, from, null, null);
      try {
        await batch.commit(step);
        if (!head || target != from) {
          await assertDeleted(from, id);
        }
      } catch (e) {
        // der Schritt gehört nur dann zum Rückgängigmachen, wenn er etwas bewirkt hat
        const steps = batch.transactions || [], at = steps.indexOf(step);
        const copied = !!head && target != from && !!(await target.getItem(id).catch(() => null)); // gewollt: nicht lesbar gilt als nicht umgezogen
        if (copied) {
          headIn = target;
          at < 0 && steps.push(step);
        } else if (at >= 0) {
          steps.splice(at, 1);
        }
        throw e;
      }
      return undefined;
    };
    const onSave = (newItem, calendar, originalItem, listener, extResponse = null) => {
      let started = null;
      if (!batch) {
        win.startBatchTransaction();
        const ok = seriesBatchStarted(win);
        started = win.gCalBatchTransaction;
        win.endBatchTransaction();
        if (!ok) {
          log("following: no batch after start, nothing added");
          throw new Error("no batch transaction");
        }
      }
      const save = async () => {
        if (!cut) {
          changes = await changesElsewhere(parent, occ.recurrenceId) || changes;
        }
        const item = withChanges(newItem, changes, split.tail);
        if (batch) {
          await win.doTransaction("modify", item, calendar, originalItem, listener, extResponse);
        } else {
          // doTransaction nimmt den Stapel beim Aufruf; danach gilt wieder der vorige
          const other = win.gCalBatchTransaction;
          let adding;
          win.gCalBatchTransaction = started;
          try {
            adding = win.doTransaction("add", item, calendar, null, listener, extResponse);
          } finally {
            win.gCalBatchTransaction = other;
          }
          await adding;
          batch = started;
        }
        if (!cut) {
          try {
            await cutOld(calendar);
          } catch (e) {
            log("following: old series not shortened", String(e).slice(0, 160));
            Services.prompt.alert(win, parent.title || "", tr("Your changes were saved, but the original series couldn’t be shortened. Some events may appear twice."));
            throw e;
          }
          cut = true;
        }
      };
      saving = saving.then(save, save);
      return saving;
    };
    win.openEventDialog(split.tail, parent.calendar, "modify", onSave, initialDate);
    return undefined;
  };
  const following = wrapFn(win, "modifyEventWithDialog", () => modify);

  const origDelete = ctrl.deleteOccurrences;
  ctrl.deleteOccurrences = function (items, useParent, noConfirm, ...rest) {
    // Aufgaben: über die Speicher-Reihe (aufgabeninfo.js)
    if (Array.isArray(items) && items.length && items.every(t => t?.isTodo?.())) {
      return deleteTasks(win, items, useParent, noConfirm, ...rest).catch(e => log("task delete error", e));
    }
    const occ = !useParent && !noConfirm ? occurrenceOf(items) : null;
    if (!occ) {
      return origDelete.call(this, items, useParent, noConfirm, ...rest);
    }
    if (!cal.window.promptDeleteItems([occ])) {
      return undefined;
    }
    const answer = askOccurrenceFollowing(win, occ, "delete");
    const parent = occ.parentItem;
    const split = answer == 2 ? splitSeries(parent, occ.recurrenceId) : null;
    if (answer == 1) {
      return origDelete.call(this, [occ], false, true, ...rest);
    }
    if (answer == 3 || (answer == 2 && !split)) {
      return origDelete.call(this, [occ], true, true, ...rest);
    }
    if (split) {
      currentHead(parent, occ.recurrenceId, split)
        .then(({ head, old }) => (head ? win.doTransaction("modify", head, parent.calendar, old, null)
          : win.doTransaction("delete", old, parent.calendar, null, null).then(() => assertDeleted(parent.calendar, parent.id))))
        .catch(e => {
          log("series delete following error", String(e).slice(0, 160));
          Services.prompt.alert(win, parent.title || "", tr("The events couldn’t be deleted. The series may have been changed on another device."));
        });
    }
    return undefined;
  };
  restorers.push(() => {
    following.restore();
    ctrl.deleteOccurrences = origDelete;
    delete win.__mcFollowing;
  });
}
