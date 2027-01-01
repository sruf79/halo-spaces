/* halo.spaces – Lesen und Verfassen (Teil der Experiment-API mailCards).
 *
 * Lädt implementation.js an der alten Stelle in dieselbe Umgebung (gemeinsamer
 * globaler Bereich der Experiment-API): Leseansicht (Einladung, Anhänge,
 * Lesebreite, Mail-Zoom, Scrollkante) und Verfassen-Fenster (Adressvorschläge, Menüleiste,
 * Titelleiste, Zeilen, Kontaktauswahl, Absenderpunkte, Weiterleiten-Kopf)
 * stehen danach dort direkt zur Verfügung. Zur Ladezeit nur Namen nutzen, die
 * vorher schon da sind; Namen aus implementation.js (tr, log …) erst zur Laufzeit.
 * Eintrag „implementation.js in kleinere Teile zerlegen“, Schritt 3.
 */

"use strict";

// Breite Newsletter (feste 600–700 px) wie Apple Mail auf die Lesebreite
// verkleinern statt sie rechts abzuschneiden: der Mailtext bekommt einen Zoom,
// sobald er breiter ist als die Leseansicht. Nur HTML-Mails (Textmails brechen
// selbst um), neu gerechnet bei Größenänderung und nachgeladenen Bildern
// Kurze Mail mit Anhängen: Mailtext nur so hoch wie sein Inhalt, damit die
// Anhangsliste direkt darunter steht wie bei Apple Mail – statt mit großer
// Lücke am unteren Rand. Lange Mails bleiben wie bisher (Text scrollt, Liste
// unten). Nicht in den Karten der Konversation (dort hat jede Karte ohnehin
// Inhaltshöhe)
// Anhänge unter der Mail (Einzelansicht und Karten der Konversation) als
// Kacheln wie Apple Mail: Dateisymbol in 32 px, Name und Endung zusammen in
// .mc-att-text (bis zwei Zeilen; die Größe steht nur im Tooltip hinter dem
// vollen Namen, Eichfall E16),
// je Kachel ein runder Sichern-Knopf (speichert genau diesen Anhang mit
// Dialog); bei einem einzigen Anhang keine Kopfzeile, die Kachel steht immer
// offen (mc-single, Gestaltung in userChrome.css). Ab zwei Anhängen endet die
// Kopfzeile am rechten Rand der rechten Kachelspalte (--mt-att-cols-right).
// Einladung in der Mail (Thunderbirds Einladungsdetails unter dem Text, Variante
// A der Vorschau „Seltene Symbole“, 15.11.2026): wie im Einladungsfenster graue
// Karte, Beschriftungen ohne Doppelpunkt, Personen mit Initialen im grauen Kreis,
// Name und Adresse getrennt (die eigene Adresse als „You“), rechts das Zeichen
// des Zusage-Stands (.mc-inv-st[data-st], Gestaltung in parts.css). Nur bei den
// Teilnehmern: Beim Organisator kennt Thunderbird meist keinen Stand (ORGANIZER
// ohne PARTSTAT gilt als NEEDS-ACTION), dort also kein Zeichen. Rolle und Stand
// stehen weiter im Tooltip der Zeile. Die Leiste über der Mail ersetzt die
// Personen bei einem Abgleich mit dem Kalender neu – daher ein Beobachter
function decorateInvitation(target) {
  try {
    const doc = target?.document || target?.contentDocument || target?.ownerDocument || target;
    const body = doc?.getElementById?.("messagepane")?.contentDocument;
    const table = body?.querySelector?.(".invitation-table");
    if (!table) {
      return;
    }
    const run = () => {
      for (const th of table.querySelectorAll("th.description")) {
        const t = th.textContent, u = t.replace(/\s*:\s*$/, "");
        if (u != t) {
          th.textContent = u;
        }
      }
      let own = null;
      for (const label of table.querySelectorAll(".attendee-label:not([mc-inv])")) {
        const nameEl = label.querySelector(":scope > .attendee-name");
        if (!nameEl) {
          continue;
        }
        label.setAttribute("mc-inv", "");
        const text = nameEl.textContent.trim();
        const m = text.match(/^(.*?)\s*<([^<>]+)>\s*(.*)$/);
        const name = (m ? m[1] : "").replace(/^"(.*)"$/, "$1").trim();
        const mail = (m ? m[2] : text).replace(/^mailto:/i, "").trim();
        const rest = m ? m[3] : "";
        own ||= new Set([...MailServices.accounts.allIdentities].map(i => (i.email || "").toLowerCase()).filter(Boolean));
        const self = own.has(mail.toLowerCase());
        const words = (name || mail.split("@")[0]).split(/[\s._-]+/).filter(Boolean);
        const initials = ((words[0]?.[0] || "") + (words.length > 1 ? words.at(-1)[0] : "")).toUpperCase() || "?";
        const av = body.createElement("span");
        av.className = "mc-inv-av";
        av.textContent = initials;
        const nm = body.createElement("span");
        nm.className = "mc-inv-name";
        nm.textContent = name || mail;
        const sub = body.createElement("span");
        sub.className = "mc-inv-mail";
        sub.textContent = self ? tr("You") : name ? mail : "";
        nameEl.replaceChildren(nm, sub);
        if (rest) {
          nameEl.append(" " + rest);
        }
        label.insertBefore(av, label.firstChild);
        const icon = label.querySelector(":scope > .itip-icon");
        if (label.closest("#imipHtml-attendees-cell") && icon) {
          const st = body.createElement("span");
          st.className = "mc-inv-st";
          st.dataset.st = icon.getAttribute("partstat") || "NEEDS-ACTION";
          label.append(st);
        }
      }
    };
    run();
    if (!table.__mcInvObserver) {
      table.__mcInvObserver = new body.defaultView.MutationObserver(run);
      table.__mcInvObserver.observe(table, { childList: true, subtree: true });
    }
  } catch (e) {
    log("invitation decorate error", e);
  }
}

// Aufräumer für Teile ohne eigene restorers-Liste (Anhangs-Kacheln, Höhe kurzer Mails): stop() ruft sie auf,
// sonst liefen ihre Beobachter nach Deaktivieren oder Update ohne Neustart mit dem alten Code weiter. Ein
// Eintrag je Dokument, er fällt beim Entladen des Dokuments wieder heraus
const DOC_CLEANUPS = new Set();
function onStop(win, fn) {
  const drop = () => DOC_CLEANUPS.delete(entry);
  const entry = () => {
    win.removeEventListener("unload", drop);
    fn();
  };
  DOC_CLEANUPS.add(entry);
  win.addEventListener("unload", drop, { once: true });
}

// Eigenes Mailfenster: die Adresse des Links unter der Maus als Einblendung (userChrome.css, #statusbar-display). Im
// Hauptfenster hat Thunderbird dieses Feld selbst, hier fehlt es: setOverLink (mailWindow.js) schreibt bei „hidden“ der
// Leiste in dessen „label“, sonst in die unsichtbare Leiste. Umkehrzeichen sind dort schon entschärft. Ohne unser
// Design bleibt Thunderbirds eigene Statuszeile sichtbar: dann nichts tun. Rückgabe: Abschalten
function linkAdresse(win) {
  if (!Services.prefs.getBoolPref("extensions.mailcards.bundledTheme", true)) {
    return () => {};
  }
  const doc = win.document;
  const leiste = doc.getElementById("status-bar");
  if (!leiste || doc.getElementById("statusbar-display")) {
    return () => {};
  }
  const feld = doc.createXULElement("hbox");
  feld.id = "statusbar-display";
  feld.hidden = true;
  const text = doc.createXULElement("label");
  text.className = "statuspanel-label";
  text.setAttribute("crop", "center");
  feld.append(text);
  Object.defineProperty(feld, "label", {
    get: () => text.getAttribute("value") || "",
    set(url) {
      text.setAttribute("value", url || "");
      feld.hidden = !url;
    },
  });
  leiste.after(feld);
  // (legt Thunderbird MsgStatusFeedback erst später an, findet es das Feld selbst über die id)
  if (win.MsgStatusFeedback) {
    win.MsgStatusFeedback._statusPanel = feld;
  }
  // „Show Status Bar“ bewirkt hier nichts, nähme der Leiste aber „hidden“ und damit der Einblendung die Adresse
  const eintrag = doc.getElementById("menu_showTaskbar");
  const vorher = [leiste, eintrag].filter(Boolean).map(e => [e, e.hidden]);
  for (const [e] of vorher) {
    e.hidden = true;
  }
  return () => {
    for (const [e, war] of vorher) {
      e.hidden = war;
    }
    if (win.MsgStatusFeedback?._statusPanel == feld) {
      win.MsgStatusFeedback._statusPanel = null;
    }
    feld.remove();
  };
}

// Anhangname für Tooltips: ohne unsichtbare Zeichen, die die Schreibrichtung umkehren – sonst liest sich
// „rechnung‹RLO›fdp.exe“ als „rechnungexe.pdf“. Gespeichert und geöffnet wird weiter mit dem echten Namen
function attTipName(name) {
  return name.replace(/[\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, "");
}

// Anhang-Kachel: passt der Name nicht in zwei Zeilen, wird nur er gekürzt und die Endung steht dahinter
// ([mc-long]), damit sie immer ganz zu sehen ist. Neu gemessen wird bei neuem Namen und sobald die Kachel
// sichtbar wird bzw. sich ihre Größe ändert
function attNameFitter(win) {
  const measure = title => {
    title.removeAttribute("mc-long");
    const ext = title.querySelector(".attachmentcell-extension");
    if (ext?.textContent && title.clientHeight && title.scrollHeight > title.clientHeight + 1) {
      title.setAttribute("mc-long", "");
    }
  };
  const sizes = new win.ResizeObserver(entries => entries.forEach(e => measure(e.target)));
  return {
    fit(title) {
      if (title) {
        sizes.observe(title);
        measure(title);
      }
    },
    stop: () => sizes.disconnect(),
  };
}

// Anhänge der einzelnen Mail in einer Reihe: wie viele Kacheln neben „+N“ und „Save All“ ganz in die Breite passen,
// mindestens eine; passt auch die nicht mit 220 px, wird sie schmaler. n Anhänge, width nutzbare Breite, save Breite
// von „Save All“ (0 bei einem Anhang). Liefert Spalten, Zahl hinter „+N“ (0 = alle passen) und Kachelbreite
const ATT_TILE = 220, ATT_TILE_H = 52, ATT_GAP = 4, ATT_SAVE_GAP = 6, ATT_ROLL_MS = 320;
function attachmentColumns(n, width, save = 0) {
  const right = n > 1 && save ? save + ATT_SAVE_GAP : 0;
  if (n < 2 || n * (ATT_TILE + ATT_GAP) - ATT_GAP + right <= width) {
    return { cols: Math.max(1, n), more: 0, tile: ATT_TILE };
  }
  const room = width - right - ATT_TILE_H;
  const cols = Math.min(n - 1, Math.max(1, Math.floor(room / (ATT_TILE + ATT_GAP))));
  return { cols, more: n - cols, tile: Math.min(ATT_TILE, Math.max(ATT_TILE_H, Math.floor(room - ATT_GAP))) };
}

// Streifen unter der einzelnen Mail (Vorschau und eigenes Fenster, nicht in den Karten der Unterhaltung): immer 72 px
// hoch, was nicht in die Reihe passt, steckt hinter „+N“. Offen stehen die übrigen Kacheln unter der ersten Reihe und
// der ganze Mailbereich (#messagepanebox mit Kopf, Mail und Anhängen) rollt als ein Bereich nach oben. Die weiteren
// Reihen ragen dabei nur unten aus dem Mailbereich heraus (Stilblatt, --mc-att-extra): Höhe, Umbruch und Rollstelle der
// Mail bleiben unberührt, und das Rad reicht am Ende der Mail von selbst an den Mailbereich weiter
function attachmentRow(doc, win, list, view) {
  const box = doc.getElementById("messagepanebox");
  const bar = doc.getElementById("attachmentBar");
  const items = () => [...list.querySelectorAll(":scope > .attachmentItem")];
  const more = doc.createElementNS("http://www.w3.org/1999/xhtml", "button");
  more.type = "button";
  more.id = "mcAttMore";
  more.hidden = true;
  more.setAttribute("aria-controls", "attachmentList");
  list.after(more);
  let row = { cols: 1, more: 0 }, frame = 0, open = false, closing = false;

  const put = (el, name, value) => {
    if (el.style.getPropertyValue(name) != value) {
      el.style.setProperty(name, value);
    }
  };
  const label = () => {
    const text = open ? tr("Hide attachments") : row.more == 1 ? tr("Show 1 more attachment") : tr("Show {n} more attachments", { n: row.more });
    more.textContent = open ? "" : `+${row.more}`;
    more.setAttribute("aria-label", text);
    more.setAttribute("aria-expanded", String(open));
    more.title = open ? text : items().slice(row.cols).map(i => attTipName(i.getAttribute("name") || i.attachment?.name || "")).join("\n");
  };
  const stopRoll = () => {
    win.cancelAnimationFrame(frame);
    frame = 0;
    closing = false;
  };
  // rollt den Mailbereich in 0,32 s mit sanftem An- und Auslauf; „Bewegung reduzieren“: sofort im Endstand
  const roll = (to, done) => {
    stopRoll();
    const from = box.scrollTop;
    if (motionMs(ATT_ROLL_MS) < ATT_ROLL_MS || Math.abs(to - from) < 1) {
      box.scrollTop = to;
      done();
      return;
    }
    let start = 0;
    const step = now => {
      start ||= now;
      const p = Math.min(1, (now - start) / ATT_ROLL_MS);
      box.scrollTop = from + (to - from) * p * p * (3 - 2 * p);
      if (p < 1) {
        frame = win.requestAnimationFrame(step);
      } else {
        frame = 0;
        done();
      }
    };
    frame = win.requestAnimationFrame(step);
  };
  const setOpen = value => {
    open = value;
    box.toggleAttribute("mc-att-open", open);
    // (nur offen: ein Beobachter, der das Rad anhalten darf, bremst sonst das Scrollen jeder Mail)
    if (open) {
      box.addEventListener("wheel", onWheel, { capture: true, passive: false });
    } else {
      box.removeEventListener("wheel", onWheel, { capture: true });
    }
    label();
  };
  // ohne Bewegung zu (andere Mail, alle Kacheln passen wieder in die Reihe)
  const reset = () => {
    stopRoll();
    if (open) {
      box.scrollTop = 0;
      setOpen(false);
    }
  };
  // mit den Tasten gewählte Kachel zeigen, auch wenn sie weiter unten steht
  const reveal = () => {
    if (open && !frame && list.currentItem) {
      list.currentItem.scrollIntoView({ block: "nearest", behavior: "instant" });
    }
  };
  const show = () => {
    setOpen(true);
    // höchstens, bis die erste Reihe oben steht (im eigenen Fenster unter den Knöpfen, scroll-padding-top)
    const top = view.getBoundingClientRect().top - box.getBoundingClientRect().top + box.scrollTop -
      (parseFloat(win.getComputedStyle(box).scrollPaddingTop) || 0);
    roll(Math.max(0, Math.min(box.scrollHeight - box.clientHeight, top)), reveal);
  };
  const hide = () => {
    roll(0, () => {
      closing = false;
      setOpen(false);
    });
    closing = !!frame;
  };
  const onMore = event => {
    event.stopPropagation();
    if (open && !closing) {
      hide();
    } else {
      show();
    }
  };
  // Rad oder Finger während der Bewegung: sie bricht ab, der Bereich bleibt offen
  const onGrab = () => frame && stopRoll();
  // Mausrad über der Mail an deren Ende: Gecko hält das Rad noch 1,5 s bei der Mail fest, darum hier sofort den
  // Mailbereich rollen. Trackpad (Pixel statt Zeilen) reicht Gecko innerhalb einer Geste selbst weiter
  const onWheel = event => {
    const mail = doc.getElementById("messagepane")?.contentWindow;
    if (!open || !mail || !event.deltaY || !event.deltaMode || event.ctrlKey || event.metaKey || event.target.ownerDocument != mail.document) {
      return;
    }
    if (event.deltaY > 0 ? mail.scrollY >= mail.scrollMaxY - 1 : mail.scrollY <= 0) {
      event.preventDefault();
      box.scrollTop += event.deltaY * (event.deltaMode == event.DOM_DELTA_PAGE ? box.clientHeight : 18);
    }
  };
  // Pfeiltasten auf eine verdeckte Kachel öffnen den Bereich (die Liste wertet die Taste erst nach allen Beobachtern aus)
  const onKey = event => {
    if (event.target == list) {
      win.requestAnimationFrame(() => {
        if (row.more && !open && items().indexOf(list.currentItem) >= row.cols) {
          show();
        } else {
          reveal();
        }
      });
    }
  };
  // Enter und Leertaste auf „Save All“ gehören dem Knopf, nicht der Zeile (sie klappt sonst die Liste zu)
  const onSaveKey = event => event.stopPropagation();

  const layout = () => {
    const n = items().length;
    const width = view.clientWidth - 2 * (parseFloat(win.getComputedStyle(list).paddingInlineStart) || 0);
    if (!n || width <= 0) {
      return;
    }
    row = attachmentColumns(n, width, n > 1 ? Math.ceil(bar.getBoundingClientRect().width) : 0);
    put(view, "--mc-att-cols", String(row.cols));
    put(view, "--mc-att-tile", `${row.tile}px`);
    put(box, "--mc-att-extra", `${(Math.ceil(n / row.cols) - 1) * (ATT_TILE_H + ATT_GAP)}px`);
    more.hidden = !row.more;
    if (!row.more) {
      reset();
    }
    label();
  };
  const sizes = new win.ResizeObserver(layout);
  sizes.observe(view);
  sizes.observe(bar);
  const role = bar.getAttribute("role"), tab = bar.getAttribute("tabindex"), tools = doc.getElementById("attachment-view-toolbox");
  bar.removeAttribute("role");
  bar.removeAttribute("tabindex");
  more.addEventListener("click", onMore);
  view.addEventListener("keydown", onKey);
  tools?.addEventListener("keydown", onSaveKey);
  for (const type of ["wheel", "touchstart"]) {
    box.addEventListener(type, onGrab, { capture: true, passive: true });
  }
  return {
    layout,
    reset,
    stop() {
      reset();
      sizes.disconnect();
      more.remove();
      view.removeEventListener("keydown", onKey);
      tools?.removeEventListener("keydown", onSaveKey);
      for (const type of ["wheel", "touchstart"]) {
        box.removeEventListener(type, onGrab, { capture: true });
      }
      bar.setAttribute("role", role || "button");
      bar.setAttribute("tabindex", tab || "0");
      for (const name of ["--mc-att-cols", "--mc-att-tile"]) {
        view.style.removeProperty(name);
      }
      box.style.removeProperty("--mc-att-extra");
    },
  };
}

// Die Liste baut Thunderbird erst nach „MsgLoaded“ fertig – daher über einen
// Beobachter der Liste
function decorateAttachments(target) {
  try {
    const doc = target?.document || target?.contentDocument || target?.ownerDocument || target;
    const list = doc?.getElementById?.("attachmentList");
    const view = doc?.getElementById?.("attachmentView");
    const win = doc?.defaultView;
    if (!list || !view || !win || list.__mcDecorated) {
      return;
    }
    list.__mcDecorated = true;
    const names = attNameFitter(win);
    // einzelne Mail: eine Reihe mit „+N“; Karten der Unterhaltung: Kopfzeile und umbrechende Kacheln
    const row = doc.documentElement.hasAttribute("mc-conv-card") ? null : attachmentRow(doc, win, list, view);
    const update = () => {
      const items = [...list.querySelectorAll(":scope > .attachmentItem")];
      for (const item of items) {
        if (item.querySelector(":scope > .mc-att-save")) {
          continue;
        }
        const btn = doc.createElementNS("http://www.w3.org/1999/xhtml", "button");
        btn.className = "mc-att-save";
        btn.type = "button";
        btn.title = tr("Save Attachment");
        btn.setAttribute("aria-label", btn.title);
        btn.tabIndex = -1;
        // Klick speichert nur, ohne die Zeile zu wählen oder zu öffnen
        for (const type of ["mousedown", "dblclick"]) {
          btn.addEventListener(type, event => {
            event.preventDefault();
            event.stopPropagation();
          });
        }
        btn.addEventListener("click", event => {
          event.preventDefault();
          event.stopPropagation();
          item.attachment?.save(win.browsingContext).catch(e => log("attachment save error", e));
        });
        // Name und Endung in einem Block, damit der Name über zwei Zeilen
        // umbrechen kann (Thunderbird findet beide weiter per querySelector)
        const name = item.querySelector(":scope > .attachmentcell-name");
        const ext = item.querySelector(":scope > .attachmentcell-extension");
        const size = item.querySelector(":scope > .attachmentcell-size");
        if (name && ext && size) {
          const text = doc.createElementNS("http://www.w3.org/1999/xhtml", "div");
          text.className = "mc-att-text";
          const title = doc.createElementNS("http://www.w3.org/1999/xhtml", "div");
          title.className = "mc-att-title";
          item.insertBefore(text, name);
          title.append(name, ext);
          text.append(title, size);
        }
        const after = item.querySelector(":scope > .attach-drop-indicator.after");
        item.insertBefore(btn, after);
      }
      tips();
      bigIcons();
      // (Breite der Zeilen neu, mit dem Symbol – sonst fehlte bei einem
      // Anhang der Dateiname)

      const single = items.length == 1;
      view.toggleAttribute("mc-single", single);
      // eine Datei oder einzelne Mail: immer offen (die Kopfzeile zum Aufklappen fehlt dann)
      if ((single || (row && items.length)) && list.collapsed) {
        try {
          win.toggleAttachmentList?.(true);
        } catch {} // gewollt: Fenster ohne Anhangsliste
      }
      row?.layout();
      fitHeight();
    };
    // voller Name und Größe beim Überfahren (die Kachel kürzt den Namen nach
    // zwei Zeilen und zeigt keine Größe); Thunderbird trägt die Größe teils
    // erst später ein
    const tips = () => {
      for (const item of list.querySelectorAll(":scope > .attachmentItem")) {
        const full = attTipName(item.getAttribute("name") || item.attachment?.name || "");
        const size = item.querySelector(".attachmentcell-size");
        const bytes = size && !size.hidden ? size.textContent.trim() : "";
        const tip = bytes ? `${full} (${bytes})` : full;
        if (item.getAttribute("tooltiptext") != tip) {
          item.setAttribute("tooltiptext", tip);
        }
        names.fit(item.querySelector(".mc-att-title"));
      }
    };
    // Dateisymbol in 32 px statt 16 (scharf statt vergrößert); Thunderbird
    // setzt es beim Laden neu
    const bigIcons = () => {
      for (const img of list.querySelectorAll(".attachmentItem > img.attachmentcell-icon[srcset*='size=16']")) {
        img.setAttribute("srcset", img.getAttribute("srcset").replace(/size=16/g, "size=32"));
      }
    };
    // rechter Rand der rechten Kachelspalte, gemessen ab dem Rand der Ansicht
    const alignBar = () => {
      if (list.collapsed) {
        return;
      }
      const left = view.getBoundingClientRect().left;
      let right = 0;
      for (const item of list.querySelectorAll(":scope > .attachmentItem")) {
        right = Math.max(right, item.getBoundingClientRect().right - left);
      }
      if (right > 0) {
        const px = `${Math.round(right)}px`;
        if (view.style.getPropertyValue("--mt-att-cols-right") != px) {
          view.style.setProperty("--mt-att-cols-right", px);
        }
      }
    };
    // Höhe der aufgeklappten Liste: Thunderbird misst sie einmal beim
    // Aufklappen (--preferred-height) – unsere Zeilen sind höher und bekommen
    // den Speichern-Knopf erst danach, die letzte Datei war dann halb
    // abgeschnitten. Neu messen, sobald sich Liste oder Zeilen ändern
    const fitHeight = () => {
      if (row) {
        return;
      }
      alignBar();
      if (!view.classList.contains("list-expanded") || list.collapsed) {
        return;
      }
      const bar = doc.getElementById("attachmentBar");
      const h = Math.ceil(list.scrollHeight + (bar?.scrollHeight || 0) + 2);
      if (Math.abs((parseFloat(view.style.getPropertyValue("--preferred-height")) || 0) - h) >= 1) {
        view.style.setProperty("--preferred-height", `${h}px`);
      }
    };
    const watchers = [
      [new win.MutationObserver(records => {
        // andere Mail (Thunderbird leert die Liste): der Streifen ist ohne Bewegung wieder zu
        if (records.some(m => [...m.removedNodes].some(n => n.classList?.contains("attachmentItem")))) {
          row?.reset();
        }
        update();
      }), list, { childList: true }],
      [new win.MutationObserver(bigIcons), list, { subtree: true, attributes: true, attributeFilter: ["srcset"] }],
      [new win.MutationObserver(tips), list, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ["name", "hidden"] }],
      [new win.MutationObserver(fitHeight), view, { attributeFilter: ["class"] }],
      [new win.ResizeObserver(fitHeight), list],
    ];
    for (const [obs, node, opts] of watchers) {
      obs.observe(node, opts);
    }
    onStop(win, () => {
      watchers.forEach(([obs]) => obs.disconnect());
      names.stop();
      for (const item of list.querySelectorAll(":scope > .attachmentItem")) {
        item.querySelector(":scope > .mc-att-save")?.remove();
        const text = item.querySelector(":scope > .mc-att-text");
        if (text) {
          text.before(...text.querySelectorAll(".attachmentcell-name, .attachmentcell-extension, .attachmentcell-size"));
          text.remove();
        }
      }
      view.removeAttribute("mc-single");
      view.style.removeProperty("--mt-att-cols-right");
      row?.stop();
      delete list.__mcDecorated;
    });
    update();
  } catch (e) {
    log("attachments decorate error", e);
  }
}

function fitShortMessage(target) {
  try {
    const doc = target?.document || target?.ownerDocument || target;
    const mp = doc?.getElementById?.("messagepane");
    const box = doc?.getElementById?.("messagepanebox");
    const win = doc?.defaultView;
    if (!mp || !box || !win || doc.documentElement.hasAttribute("mc-conv-card")) {
      return;
    }
    const apply = () => {
      try {
        const inner = mp.contentDocument?.documentElement;
        const view = doc.getElementById("attachmentView");
        const shown = view && !view.hidden && !view.collapsed && view.getBoundingClientRect().height > 0;
        if (!inner || !shown) {
          if (mp.style.height) {
            mp.style.removeProperty("flex");
            mp.style.removeProperty("height");
          }
          return;
        }
        // Platz für den Text = Höhe des Bereichs minus alles andere darin
        let others = 0;
        for (const el of box.children) {
          if (el != mp) {
            others += el.getBoundingClientRect().height;
          }
        }
        // (offene Anhänge ragen unten heraus und nehmen der Mail keinen Platz, attachmentRow)
        if (box.hasAttribute("mc-att-open")) {
          others -= parseFloat(box.style.getPropertyValue("--mc-att-extra")) || 0;
        }
        const avail = box.getBoundingClientRect().height - others;
        const body = mp.contentDocument.body;
        // (Höhe im Mailtext in dessen Pixeln; mit Zoom der Mailansicht sind die im Fenster um den Zoomfaktor größer)
        const zoom = (mp.contentWindow?.devicePixelRatio || 1) / (win.devicePixelRatio || 1);
        const need = Math.ceil(Math.max(body?.scrollHeight || 0, body?.getBoundingClientRect().bottom || 0) * zoom) + 16;
        if (need > 0 && need < avail - 24) {
          if (mp.style.height != `${need}px`) {
            mp.style.setProperty("flex", "none");
            mp.style.setProperty("height", `${need}px`);
          }
        } else if (mp.style.height) {
          mp.style.removeProperty("flex");
          mp.style.removeProperty("height");
        }
      } catch (e) {
        // Dokument schon entladen ist gewollt, alles andere ins Protokoll (Mail bliebe ohne angepasste Höhe)
        let gone = true;
        try {
          gone = Cu.isDeadWrapper(doc) || Cu.isDeadWrapper(mp) || !doc.defaultView || doc.defaultView.closed || !mp.contentDocument;
        } catch {} // gewollt: Zugriff scheitert nur, wenn das Fenster schon weg ist
        if (!gone) {
          log("short message height error", e);
        }
      }
    };
    // (nach stop() nichts mehr anpassen: Zeitgeber und Beobachter der alten Version liefen sonst weiter)
    const later = () => win.requestAnimationFrame(() => box.__mcShortFit && apply());
    // neue Mail: erst ohne feste Höhe messen
    mp.style.removeProperty("flex");
    mp.style.removeProperty("height");
    if (!box.__mcShortFit) {
      const state = { ro: new win.ResizeObserver(later), inner: null };
      box.__mcShortFit = state;
      state.ro.observe(box);
      const view = doc.getElementById("attachmentView");
      if (view) {
        state.ro.observe(view);
      }
      onStop(win, () => {
        state.ro.disconnect();
        state.inner?.();
        delete box.__mcShortFit;
        mp.style.removeProperty("flex");
        mp.style.removeProperty("height");
      });
    }
    later();
    win.setTimeout(() => box.__mcShortFit && apply(), 300);
    const iw = mp.contentWindow;
    const mdoc = mp.contentDocument;
    if (iw && mdoc && !mdoc.__mcShortFit) {
      mdoc.__mcShortFit = true;
      // nachgeladene Bilder, aufgeklappte Zitate (nur die gerade gezeigte Mail; ihr Dokument geht mit der nächsten)
      const ro = new iw.ResizeObserver(later);
      ro.observe(mdoc.body || mdoc.documentElement);
      mdoc.addEventListener("load", later, true);
      // Zoomstufe der Mailansicht: applyMailZoom hält die Breite der Seite fest, der Text ändert dann seine Größe in
      // eigenen Pixeln nicht mehr (kein ResizeObserver-Aufruf) – „resize“ des Mailtexts kommt bei jeder Stufe
      iw.addEventListener("resize", later);
      box.__mcShortFit.inner = () => {
        try {
          ro.disconnect();
          mdoc.removeEventListener("load", later, true);
          iw.removeEventListener("resize", later);
          delete mdoc.__mcShortFit;
        } catch {} // gewollt: Dokument der Mail schon entladen
      };
    }
  } catch {} // gewollt: Mail schon entladen, keine Anpassung nötig
}

// Streifen rechts im Mailtext (Vorgabe des designers 23.12.2026): in Vorschau, Tab und eigenem Fenster reicht die
// Mailansicht bis an den rechten Rand, der Rand rechts (--mt-mail-rand, 28 px) liegt als fester Streifen in
// Fensterfarbe in der Mail selbst (noscroll.css, data-mc-strip). Die Scrollleiste liegt im Streifen statt über dem
// Text, Text und Breite bleiben wie vorher, der Streifen sieht mit und ohne Leiste gleich aus; eine Mail mit eigenem
// Hintergrund endet davor. Breite in Bildpunkten bei 100 % (bei Zoom teilt noscroll.css durch die Stufe)
const MAIL_STRIP = 28;

// Farbe des Streifens: helle Mail im dunklen Fenster (data-mc-light) weiß wie ihre Kante links, sonst Fensterfarbe
function mailStripColor(light, windowColor) {
  return light ? "#FFFFFF" : String(windowColor || "").trim() || "#FFFFFF";
}

// verfügbare und gebrauchte Breite der Mail in deren Pixeln (fitWideMessage). Der Streifen (strip, Pixel bei 100 %)
// zählt nicht zur Mail: er geht von der sichtbaren Breite ab; mit Zoom (base, Breite bei 100 % ohne Streifen,
// applyMailZoom) gilt base. Gebraucht wird die rechte Kante des Inhalts: linke Kante des Body in der Seite (sein Rand,
// meist 8 px) plus seine Scrollbreite, ohne Abzug. Die Scrollbreite der Wurzel zählt nur, wo sie über deren Kasten
// (Ansicht bzw. base plus Polster strip / z) hinausreicht: bis dahin enthält sie das Polster, darüber hinaus nicht.
// Unter 100 % ist die Seite schmaler als die Ansicht, die Scrollbreite der Wurzel aber nie kleiner als die Ansicht:
// der Kasten reicht darum mindestens bis zur Ansicht, sonst würde jede Mail ein zweites Mal verkleinert
function mailFitWidths({ clientWidth, rootScrollWidth = 0, bodyLeft = 0, bodyScrollWidth, base, z = 1, strip = 0 }) {
  const box = Math.max(base ? base + strip / (z || 1) : clientWidth, clientWidth);
  return {
    avail: base || clientWidth - strip,
    need: Math.max(bodyLeft + bodyScrollWidth, rootScrollWidth > box + 0.5 ? rootScrollWidth : 0),
  };
}

// Marke hinter dem Inhalt, damit der Scrollbereich um den Streifen (pad) weiterreicht: ragt der Inhalt (rechte Kante
// right in der Seite) über die Inhaltsfläche der Wurzel (Kasten bis boxRight abzüglich pad), steht die Marke an seiner
// rechten Kante (Wert: ihre linke Kante); null, wenn alles davor liegt. Das Polster verlängert den Scrollbereich sonst
// nicht, die letzten Pixel blieben unter dem festen Streifen. Die Seite selbst wird nicht breiter (eine Mindestbreite
// der Wurzel ließe in Textmails jeden Absatz so breit laufen wie die längste Zeile). Die Scrollbreite der Wurzel
// (rootScrollWidth) zählt, wo sie über deren Kasten hinausreicht: gerechnete Kanten können zu klein sein (Body mit
// 100 % Breite und Innenabstand, dessen Prozente beim Verkleinern nicht mitschrumpfen); bis dahin enthält sie das Polster.
// Unter 100 % Zoom ist die Seite schmaler als die Ansicht (clientWidth der Wurzel), ihre Scrollbreite aber mindestens so
// breit wie die Ansicht: bis dahin ist sie kein Überstand, sonst ließe sich die Mail um den Streifen ins Leere scrollen
function mailStripReach({ right, rootScrollWidth = 0, boxRight, pad, clientWidth = 0 }) {
  const edge = Math.max(right, rootScrollWidth > Math.max(boxRight, clientWidth) + 0.5 ? rootScrollWidth : 0);
  return edge > boxRight - pad + 0.5 ? edge : null;
}

// Marke aus mailStripReach zurücknehmen (vor jedem Messen; noscroll.css, --mc-strip-reach)
function stripReachReset(mdoc) {
  if (!mdoc?.__mcStripMin) {
    return;
  }
  delete mdoc.__mcStripMin;
  mdoc.documentElement.style.removeProperty("--mc-strip-reach");
}

// Überbreite neben dem Streifen (nach stripReachReset und dem Anpassen): rechte Kante des Inhalts right in Pixeln der
// Seite, sonst gemessen (linke Kante des Body plus seine Scrollbreite)
function stripReach(mdoc, right) {
  try {
    const root = mdoc?.documentElement;
    const body = mdoc?.body;
    const win = mdoc?.defaultView;
    if (!root?.hasAttribute("data-mc-strip") || !body || !win) {
      return;
    }
    const sx = win.scrollX || 0;
    if (right == null) {
      right = body.getBoundingClientRect().left + sx + body.scrollWidth;
    }
    const r = root.getBoundingClientRect();
    const cs = win.getComputedStyle(root);
    const mark = mailStripReach({ right, rootScrollWidth: root.scrollWidth, boxRight: r.right + sx, pad: parseFloat(cs.paddingRight) || 0, clientWidth: root.clientWidth });
    if (mark != null) {
      root.style.setProperty("--mc-strip-reach", `${Math.ceil(mark)}px`);
      mdoc.__mcStripMin = true;
    }
  } catch {} // gewollt: Mail schon entladen
}

// Breite der Seite bei Zoom z (applyMailZoom): sichtbare Breite bei 100 % ohne den Streifen
function mailZoomBase(clientWidth, z, strip = 0) {
  return Math.round(clientWidth * z) - strip;
}

// Adressen, unter denen Thunderbird eine Mail zeigt (Exchange: x-moz-ews:, x-moz-graph:); dieselben stehen in den
// Stilblättern für den Mailtext (@-moz-document)
const MAIL_ADDRESSES = /^(imap|mailbox|news|nntp|ews|owl|x-moz-ews|x-moz-graph|file):/;

function applyMailStrip(target) {
  try {
    const doc = target?.document || target?.ownerDocument || target;
    const mp = doc?.getElementById?.("messagepane");
    const box = doc?.getElementById?.("messagepanebox");
    const win = doc?.defaultView;
    if (!mp || !box || !win) {
      return;
    }
    const mdoc = mp.contentDocument;
    const root = mdoc?.documentElement;
    // Karten der Unterhaltung scrollen nicht selbst, sie behalten den Rand beidseitig
    const on = !doc.documentElement.hasAttribute("mc-conv-card") && !!root &&
      MAIL_ADDRESSES.test(mdoc.documentURI || "");
    mp.toggleAttribute("mc-strip", on);
    if (!on) {
      return;
    }
    const sync = () => {
      try {
        const r = mp.contentDocument?.documentElement;
        if (!r?.hasAttribute("data-mc-strip")) {
          return;
        }
        const c = mailStripColor(box.hasAttribute("data-mc-light"), win.getComputedStyle(doc.documentElement).getPropertyValue("--mt-window"));
        if (r.style.getPropertyValue("--mc-strip-color") != c) {
          r.style.setProperty("--mc-strip-color", c);
        }
      } catch {} // gewollt: Mail schon entladen
    };
    root.setAttribute("data-mc-strip", "");
    sync();
    // Überbreite neben dem Streifen (stripReach) je Mail, auch im eigenen Fenster und bei Textmails, die fitWideMessage
    // nicht anpasst; wo fitWideMessage misst, rechnet es nach dem Anpassen selbst nach (eigene Beobachter)
    const mwin = mdoc.defaultView;
    if (mwin && !mdoc.__mcStripReach) {
      const reach = () => {
        try {
          if (mdoc.__mcFitHooked || !mdoc.body?.isConnected) {
            return;
          }
          const sx = mwin.scrollX;
          stripReachReset(mdoc);
          stripReach(mdoc);
          if (mwin.scrollX != sx) {
            mwin.scrollTo(sx, mwin.scrollY);
          }
        } catch {} // gewollt: Mail schon entladen
      };
      mdoc.__mcStripReach = reach;
      // (Breite der Ansicht und nachgeladene Bilder)
      const schedule = coalesceFrame(cb => mwin.requestAnimationFrame(cb), reach);
      new mwin.ResizeObserver(schedule).observe(root);
      mdoc.addEventListener("load", schedule, true);
      reach();
    }
    if (!box.__mcStrip) {
      // Wechsel hell/dunkel des Fensters oder der Mail (hookDarkSwitch setzt data-mc-light)
      const mo = new win.MutationObserver(sync);
      mo.observe(box, { attributes: true, attributeFilter: ["data-mc-light"] });
      const dark = win.matchMedia("(prefers-color-scheme: dark)");
      dark.addEventListener("change", sync);
      box.__mcStrip = sync;
      onStop(win, () => {
        mo.disconnect();
        dark.removeEventListener("change", sync);
        delete box.__mcStrip;
        mp.removeAttribute("mc-strip");
        try {
          stripReachReset(mp.contentDocument);
          const r = mp.contentDocument?.documentElement;
          r?.removeAttribute("data-mc-strip");
          r?.style.removeProperty("--mc-strip-color");
        } catch {} // gewollt: Mail schon entladen
      });
    }
  } catch (e) {
    log("mail strip error", String(e).slice(0, 120));
  }
}

function fitWideMessage(target) {
  try {
    const doc = target?.document || target?.ownerDocument || target;
    const mp = doc?.getElementById?.("messagepane");
    const win = mp?.contentWindow;
    const mdoc = mp?.contentDocument;
    if (!win || !mdoc?.body || !MAIL_ADDRESSES.test(mdoc.documentURI)) {
      return;
    }
    const body = mdoc.body;
    if (body.querySelector(":scope > :is(.moz-text-plain, .moz-text-flowed)")) {
      return;
    }
    let busy = false;
    const apply = () => {
      if (busy || !body.isConnected) {
        return;
      }
      busy = true;
      try {
        const root = mdoc.documentElement;
        const sx = win.scrollX;
        // gemessen wird ohne die Mindestbreite für den Streifen (der Body wüchse mit der Wurzel) und ohne Verkleinern
        stripReachReset(mdoc);
        body.style.removeProperty("zoom");
        // vergrößerte Mailansicht (applyMailZoom): gerechnet wird mit der Breite bei 100 %, nicht mit der geschrumpften;
        // ohne den Streifen rechts (applyMailStrip), der gehört nicht zur Breite der Mail; gebraucht wird die rechte
        // Kante des Inhalts samt linkem Rand des Body
        const { avail, need } = mailFitWidths({
          clientWidth: root.clientWidth, rootScrollWidth: root.scrollWidth,
          bodyLeft: body.getBoundingClientRect().left + win.scrollX, bodyScrollWidth: body.scrollWidth,
          base: mdoc.__mcZoomBase, z: mp.browsingContext?.fullZoom || 1, strip: root.hasAttribute("data-mc-strip") ? MAIL_STRIP : 0,
        });
        let f = 1;
        if (avail > 0 && need > avail + 2) {
          // nicht kleiner als die Hälfte – sonst wird die Schrift unlesbar
          f = Math.max(0.5, Math.floor((avail / need) * 1000) / 1000);
          body.style.setProperty("zoom", String(f));
          body.dataset.mcFit = "1";
        } else {
          delete body.dataset.mcFit;
        }
        // reicht die Mail auch verkleinert über die Seite (unter 50 %, überlange Zeile), liegt der Streifen dahinter
        // statt über ihren letzten Pixeln (Rand und Inhalt schrumpfen mit dem Body; was dabei nicht mitschrumpft, misst
        // stripReach an der Scrollbreite der Wurzel nach)
        stripReach(mdoc, need * f);
        if (win.scrollX != sx) {
          win.scrollTo(sx, win.scrollY);
        }
      } finally {
        busy = false;
      }
    };
    apply();
    // (applyMailZoom rechnet nach jeder Zoomstufe neu, die Breite bei 100 % bleibt dabei gleich)
    mdoc.__mcFitApply = apply;
    if (!mdoc.__mcFitHooked) {
      mdoc.__mcFitHooked = true;
      // (Fensterbreite, Today-Pane, Seitenleiste – und nachgeladene Bilder)
      const schedule = coalesceFrame(cb => win.requestAnimationFrame(cb), apply);
      new win.ResizeObserver(schedule).observe(mdoc.documentElement);
      mdoc.addEventListener("load", schedule, true);
    }
  } catch (e) {
    log("fit message error", String(e).slice(0, 120));
  }
}

// Zoom der Mailansicht wie Apple Mail (Board OXJXw): ⌘+ / ⌘− / ⌘0, Menü View › Zoom und Strg/⌘ + Mausrad bleiben
// Thunderbirds Ganzseitenzoom des Mailtexts (browsingContext.fullZoom). Ohne Weiteres bricht eine Mail dabei neu
// um (die Breite in CSS-Pixeln schrumpft mit jeder Stufe), Grafiken in Newslettern mit Breite 100 % bleiben dann
// gleich groß und nur der Text wächst. Darum steht die Seite der Mail bei jeder Stufe auf der Breite, die sie bei
// 100 % hätte: Text und Grafiken wachsen im selben Verhältnis, ist sie breiter als die Ansicht, scrollt sie
// waagrecht. Pinch auf Trackpad oder Touch zoomt stufenlos (50–300 %), die Mitte des Pinchs bleibt stehen. Kopf und
// Anhangsleiste liegen außerhalb des Mailtexts und bleiben unverändert. Die gewählte Stufe gilt auch für die
// nächsten Mails und im eigenen Fenster, bis ⌘0 (Maintainer 15.12.2026); über einen Neustart hinaus nicht
// gespeichert (Deutung des Designers). In den Karten der Konversation zoomen Pinch und ⌘ + Mausrad alle Karten
// gemeinsam (ConversationCards, zoomWheel).
// Ein echter Pinch am Mac ist kein MozMagnifyGesture: Gecko meldet ihn (apz.allow_zooming) als „wheel“ mit ctrlKey, und
// ⌘ + Mausrad rollt in Thunderbird nur (mousewheel.with_meta.action = 1) – beides übernimmt darum mailZoomStep
let MAIL_ZOOM = 1;
const MAIL_ZOOM_MIN = 0.5;
const MAIL_ZOOM_MAX = 3;
// neue Zoomstufe aus einem Rad-Ereignis mit ⌘ oder Strg (Strg ohne Taste: Pinch, deltaY = −100 × Spreizung);
// z ungerundet weiterreichen, sonst bleiben kleine Pinch-Schritte an der Rundung hängen
function mailZoomStep(z, { deltaY = 0, deltaMode = 0, metaKey = false }) {
  const step = metaKey ? deltaY * (deltaMode ? 0.05 : 0.005) : deltaY * (deltaMode ? 0.05 : 0.01);
  // eine Raste am Mausrad zählt überall höchstens 3 Zeilen (rund 15 %): Windows meldet je Raste die doppelte Zahl
  const most = deltaMode ? 0.15 : 0.25;
  const log = Math.max(-most, Math.min(most, -step));
  return Math.max(MAIL_ZOOM_MIN, Math.min(MAIL_ZOOM_MAX, z * Math.exp(log)));
}

// Rad-Ereignisse mit ⌘ oder Strg an target in Zoomstufen umsetzen; zoom(stufe, event) stellt sie ein. Gibt den
// Abmelder zurück
function hookZoomWheel(target, current, zoom) {
  let state = null;
  const onWheel = event => {
    if (!event.ctrlKey && !event.metaKey) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    const now = Date.now();
    const z0 = current();
    if (!state || now - state.at > 500 || Math.abs(Math.round(state.z * 100) / 100 - z0) >= 0.005) {
      state = { z: z0 };
    }
    state.at = now;
    state.z = mailZoomStep(state.z, event);
    const z1 = Math.round(state.z * 100) / 100;
    if (Math.abs(z1 - z0) >= 0.005) {
      zoom(z1, event);
    }
  };
  const options = { capture: true, passive: false };
  target.addEventListener("wheel", onWheel, options);
  return () => target.removeEventListener("wheel", onWheel, options);
}

// Zoomstufe als Text im Zahlenformat der Sprache, ganze Prozent („125 %“, englisch „125%“)
function zoomPercentText(z, locale) {
  return new Intl.NumberFormat(locale, { style: "percent", maximumFractionDigits: 0 }).format(z);
}

// Zoomstufe der Mailansicht kurz einblenden (Vorgabe des designers 23.12.2026): Kapsel mit nur der Zahl, waagrecht mittig
// über dem Bereich, in dem der Mailtext scrollt (area: Mailtext bzw. Kasten der Konversation), 12 px unter seiner
// Oberkante, im obersten Fenster. Weiterzoomen ändert nur die Zahl; 1 s nach der letzten Änderung blendet sie aus.
// Vorleseprogramme bekommen nur den Endwert (unsichtbare Statuszeile, erst beim Ausblenden gefüllt)
function showMailZoom(area, z) {
  try {
    const top = area?.ownerDocument?.defaultView?.top;
    const d = top?.document;
    if (!d?.documentElement || !area.isConnected) {
      return;
    }
    const r = area.getBoundingClientRect();
    let x = r.left + r.width / 2, y = r.top;
    for (let v = area.ownerDocument.defaultView; v && v != top && v.frameElement; v = v.parent) {
      const f = v.frameElement.getBoundingClientRect();
      x += f.left;
      y += f.top;
    }
    let el = d.getElementById("mcZoomInfo");
    if (!el) {
      el = d.createElementNS("http://www.w3.org/1999/xhtml", "div");
      el.id = "mcZoomInfo";
      const num = d.createElementNS("http://www.w3.org/1999/xhtml", "span");
      num.className = "mc-zi-num";
      num.setAttribute("aria-hidden", "true");
      const live = d.createElementNS("http://www.w3.org/1999/xhtml", "span");
      live.className = "mc-zi-live";
      live.setAttribute("role", "status");
      el.append(num, live);
      d.documentElement.append(el);
    }
    const text = zoomPercentText(z, Services.locale.appLocaleAsBCP47);
    el.querySelector(".mc-zi-num").textContent = text;
    el.style.left = `${Math.round(x)}px`;
    el.style.top = `${Math.round(y + 12)}px`;
    el.setAttribute("mc-show", "");
    top.clearTimeout(el.__mcTimer);
    el.__mcTimer = top.setTimeout(() => {
      el.removeAttribute("mc-show");
      el.querySelector(".mc-zi-live").textContent = text;
    }, 1000);
  } catch (e) {
    log("zoom info error", String(e).slice(0, 120));
  }
}

// Kapsel der Zoomstufe sofort entfernen (Mail- oder Tabwechsel)
function hideMailZoom(top) {
  const el = top?.document?.getElementById("mcZoomInfo");
  if (el) {
    top.clearTimeout(el.__mcTimer);
    el.remove();
  }
}

// ⌘+, ⌘−, ⌘0 und Menü View › Zoom laufen über Thunderbirds ZoomManager des Fensters: nach dem Original die Stufe zeigen
// (auch am Anschlag und bei ⌘0), nur wenn eine Mail zu sehen ist. Zeigt die Leseansicht (oder das Mailfenster) eine Konversation, zoomt die
// Taste deren Karten (Thunderbird zoomte nur die verdeckte Einzelansicht darunter). Beim Abschalten gelten wieder
// Thunderbirds Methoden
function hookZoomCommands(top) {
  const zm = top?.ZoomManager;
  if (!zm || top.__mcZoomCmd) {
    return;
  }
  top.__mcZoomCmd = true;
  const saved = {};
  for (const name of ["enlarge", "reduce", "reset"]) {
    const orig = zm[name];
    if (typeof orig != "function") {
      continue;
    }
    saved[name] = Object.getOwnPropertyDescriptor(zm, name) || null;
    zm[name] = function (browser, ...rest) {
      try {
        zoomCommandBase(zm, browser || top.getBrowser?.());
      } catch (e) {
        log("zoom command error", String(e).slice(0, 120));
      }
      const result = orig.call(this, browser, ...rest);
      try {
        mailZoomCommand(top, zm, browser || top.getBrowser?.());
      } catch (e) {
        log("zoom command error", String(e).slice(0, 120));
      }
      return result;
    };
  }
  const hide = () => hideMailZoom(top);
  const tabs = top.document.getElementById("tabmail")?.tabContainer;
  tabs?.addEventListener("TabSelect", hide);
  // neue Mail in der Leseansicht bzw. im Fenster (die Karten der Konversation halten ihr „MsgLoaded“ selbst an)
  top.addEventListener("MsgLoaded", hide);
  onStop(top, () => {
    for (const [name, desc] of Object.entries(saved)) {
      if (desc) {
        Object.defineProperty(zm, name, desc);
      } else {
        delete zm[name];
      }
    }
    tabs?.removeEventListener("TabSelect", hide);
    top.removeEventListener("MsgLoaded", hide);
    hideMailZoom(top);
    delete top.__mcZoomCmd;
  });
}

// Mailtext und Konversation zum Browser, den Thunderbird zoomt. Thunderbird (auch ESR 153) übergibt den Mailtext
// #messagepane selbst (Leseansicht über visibleMessagePaneBrowser, Mail im Tab, eigenes Mailfenster); ältere Aufrufe
// den Browser mit about:message. Die Konversation hängt am Elternelement des Browsers mit about:message (Leseansicht:
// #messagePane, eigenes Fenster: dessen Stapel). Zugeklappter Faden: Thunderbird zoomt seine Zusammenfassung
// (#multiMessageBrowser, auch Kind von #messagePane) unter den Karten
function zoomTargets(browser) {
  if (browser?.id == "multiMessageBrowser") {
    return { mp: null, conv: browser.parentNode?.__mcConversation || null };
  }
  const mp = browser?.id == "messagepane" ? browser : browser?.contentDocument?.getElementById?.("messagepane");
  if (!mp) {
    return { mp: null, conv: null };
  }
  const outer = mp.ownerDocument.defaultView?.frameElement;
  return { mp, conv: outer?.parentNode?.__mcConversation || null };
}

// Karten einer Konversation stehen sichtbar über der Mailansicht
function cardsShown(box) {
  return !!box?.isConnected && !box.classList.contains("mc-stack") && box.getClientRects().length > 0;
}

// Vor ⌘+ und ⌘− bei zugeklapptem Faden mit Karten: Thunderbird rechnet die nächste Stufe von der seiner verdeckten
// Zusammenfassung, die nichts angleicht (stand auf 100 %, Karten auf 150 %: ⌘+ ergab 110 %, die Karten wurden
// kleiner); darum zuerst die Stufe der Karten (z) übernehmen
function zoomCommandBase(zm, browser, z = MAIL_ZOOM) {
  if (browser?.id != "multiMessageBrowser" || !cardsShown(zoomTargets(browser).conv?.box)) {
    return;
  }
  if (Math.abs(zm.getZoomForBrowser(browser) - z) >= 0.005) {
    zm.setZoomForBrowser(browser, z);
  }
}

function mailZoomCommand(top, zm, browser) {
  const { mp, conv } = zoomTargets(browser);
  if (!mp && !conv) {
    return; // Webseite, Einstellungen, mehrere Mails
  }
  // „Zoom Text Only“: getZoomForBrowser liefert dann textZoom
  const z = zm.getZoomForBrowser(browser);
  const box = conv?.box;
  if (cardsShown(box)) {
    const r = box.getBoundingClientRect(), win = conv.win;
    conv.zoomCards(box, z, { screenX: win.mozInnerScreenX + r.left + r.width / 2, screenY: win.mozInnerScreenY + r.top + r.height / 2 });
    return;
  }
  if (!mp) {
    return; // Zusammenfassung ohne Karten
  }
  // der Mailtext folgt der Stufe (nach Pinch stand er sonst auf einer anderen als die Ansicht, ⌘0 schien wirkungslos)
  if (zm.useFullZoomForBrowser(browser) && mp.browsingContext && Math.abs((mp.browsingContext.fullZoom || 1) - z) >= 0.005) {
    mp.browsingContext.fullZoom = z;
  }
  showMailZoom(mp, z);
}

// Wirksame Stufe eines Mailtexts, gemessen: Thunderbird rundet die eingestellte (fullZoom) auf ganze Teiler, unter
// Linux wirkt 1,24 wie 1,25. Lagen im gezoomten Text rechnen mit dieser Stufe in Pixel des Fensters um
function mailZoomWirksam(mp) {
  return (mp.contentWindow?.devicePixelRatio || 1) / (mp.ownerDocument.defaultView?.devicePixelRatio || 1);
}

// Textstelle unter dem Punkt (x, y in CSS-Pixeln des Mailtexts): das Zeichen dort, sonst das Element (Bild, Fläche),
// dazu je Richtung die Lage des Punkts zu ihr als Anteil f ihrer Größe plus Abstand d daneben. Thunderbird rundet
// Zeilenhöhen je Stufe auf ganze Bildpunkte, eine Pixelzahl im Text wandert darum, die Stelle selbst nicht; null ohne
// Treffer
function mailZoomStelle(doc, x, y) {
  let ziel = doc.elementFromPoint(x, y);
  const cp = ziel?.localName != "img" && doc.caretPositionFromPoint(x, y);
  const node = cp?.offsetNode;
  if (node?.nodeType == 3 && node.length) {
    const range = doc.createRange();
    const at = o => {
      range.setStart(node, o);
      range.setEnd(node, o + 1);
      return range.getBoundingClientRect();
    };
    const o = Math.min(cp.offset, node.length - 1);
    let q = at(o);
    // (die Schreibmarke springt ab der halben Breite zum nächsten Zeichen)
    if (o > 0 && x < q.left) {
      q = at(o - 1);
    }
    if (q.height && y >= q.top - 1 && y <= q.bottom + 1) {
      ziel = range;
    }
  }
  if (!ziel || ziel == doc.documentElement || ziel == doc.body) {
    return null;
  }
  const q = ziel.getBoundingClientRect();
  const teil = (start, size, p) => {
    const f = size > 0 ? Math.max(0, Math.min(1, (p - start) / size)) : 0;
    return { f, d: p - start - f * size };
  };
  return { ziel, x: teil(q.left, q.width, x), y: teil(q.top, q.height, y) };
}

// Mailansicht auf Stufe z1; die Textstelle unter dem Zeiger bzw. zwischen den Fingern bleibt stehen
function zoomMessagePane(mp, z1, event) {
  const bc = mp.browsingContext;
  if (!bc) {
    return;
  }
  const iw = mp.contentWindow;
  const doc = mp.contentDocument;
  // im Mailtext liegen clientX/Y in dessen Pixeln (bei der jetzigen Stufe); außerhalb um die Mitte der Ansicht
  const inside = event.target?.ownerDocument == doc;
  const cx = inside ? event.clientX : (iw?.innerWidth || 0) / 2;
  const cy = inside ? event.clientY : (iw?.innerHeight || 0) / 2;
  const e0 = mailZoomWirksam(mp);
  // Stelle der letzten Bewegung weiterverwenden, solange der Zeiger auf demselben Punkt steht und niemand gescrollt hat:
  // sonst summierten sich die Rundungen über viele kleine Schritte (am Dokument gemerkt, geht mit der Mail). Verglichen
  // wird in Pixeln der Mailansicht: clientX/Y sind ganze Pixel des Mailtexts, also je Stufe bis zur halben Stufe daneben;
  // screenX/Y schrumpfen in Thunderbird 153 (ESR) mit der Stufe (907 bei 1, 378 bei 2,4) und zeigten einen ruhenden Zeiger als bewegt
  let a = doc?.__mcZoomStelle;
  const nah = a ? (e0 + a.stufe) / 2 + 0.5 : 0;
  if (!a || Math.abs(a.px - cx * e0) > nah || Math.abs(a.py - cy * e0) > nah ||
      Math.abs(a.scrollX - iw.scrollX) > 1 || Math.abs(a.scrollY - iw.scrollY) > 1) {
    // px/py: Punkt in Pixeln der Mailansicht, der stehen bleibt
    a = { px: cx * e0, py: cy * e0, stufe: e0, stelle: null };
    try {
      a.stelle = doc && mailZoomStelle(doc, cx, cy);
    } catch {} // gewollt: Mail inzwischen gewechselt
  }
  const left = iw?.scrollX || 0, top = iw?.scrollY || 0;
  bc.fullZoom = z1;
  MAIL_ZOOM = z1;
  try {
    // zuerst die Breite der Seite für die neue Stufe setzen (sonst erst nach „resize“): bei der ersten Bewegung war die
    // Seite noch so schmal wie die Ansicht, ließ sich waagrecht nicht scrollen, und der Pinch zoomte um den linken Rand.
    // Beides gleich hier, damit die nächste Bewegung von der richtigen Stelle aus rechnet
    doc?.__mcZoomApply?.();
    const e1 = mailZoomWirksam(mp), s = a.stelle;
    if (s) {
      const q = s.ziel.getBoundingClientRect();
      iw.scrollBy({ left: q.left + s.x.f * q.width + s.x.d - a.px / e1, top: q.top + s.y.f * q.height + s.y.d - a.py / e1, behavior: "instant" });
    } else {
      iw.scrollTo({ left: left + a.px / e0 - a.px / e1, top: top + a.py / e0 - a.py / e1, behavior: "instant" });
    }
    a.scrollX = iw.scrollX;
    a.scrollY = iw.scrollY;
    doc.__mcZoomStelle = a;
  } catch {} // gewollt: Mail inzwischen gewechselt
  showMailZoom(mp, z1);
}

function applyMailZoom(target) {
  try {
    const doc = target?.document || target?.ownerDocument || target;
    const mp = doc?.getElementById?.("messagepane");
    const cwin = doc?.defaultView;
    if (!mp || !cwin) {
      return;
    }
    // Streifen rechts zuerst: die Breite der Seite bei Zoom rechnet ohne ihn
    applyMailStrip(doc);
    // Tasten und Menü View › Zoom: Stufe einblenden (einmal je Fenster)
    hookZoomCommands(cwin.top);
    // Pinch und ⌘ + Rad: einmal je Mailansicht (die Ereignisse des Mailtexts steigen zum Browser-Element auf); in den
    // Karten hört der Kasten der Konversation
    if (!mp.__mcPinch && !doc.documentElement.hasAttribute("mc-conv-card")) {
      let start = null;
      const onGesture = event => {
        const bc = mp.browsingContext;
        if (!bc) {
          return;
        }
        event.preventDefault();
        event.stopPropagation();
        if (event.type == "MozMagnifyGestureStart" || !start) {
          start = { z: bc.fullZoom || 1, acc: 0 };
        }
        if (event.type == "MozMagnifyGestureStart") {
          return;
        }
        start.acc += event.delta || 0;
        const z0 = bc.fullZoom || 1;
        const z1 = Math.max(MAIL_ZOOM_MIN, Math.min(MAIL_ZOOM_MAX, Math.round(start.z * (1 + start.acc / 100) * 100) / 100));
        if (Math.abs(z1 - z0) >= 0.005) {
          zoomMessagePane(mp, z1, event);
        }
      };
      const onEnd = () => {
        start = null;
      };
      const types = ["MozMagnifyGestureStart", "MozMagnifyGestureUpdate"];
      types.forEach(t => mp.addEventListener(t, onGesture, true));
      mp.addEventListener("MozMagnifyGesture", onEnd, true);
      const unhookWheel = hookZoomWheel(mp, () => mp.browsingContext?.fullZoom || 1, (z1, event) => zoomMessagePane(mp, z1, event));
      mp.__mcPinch = true;
      onStop(cwin, () => {
        unhookWheel();
        types.forEach(t => mp.removeEventListener(t, onGesture, true));
        mp.removeEventListener("MozMagnifyGesture", onEnd, true);
        mp.__mcZoomUndo?.();
        delete mp.__mcZoomUndo;
        delete mp.__mcPinch;
      });
    }
    const iw = mp.contentWindow;
    const mdoc = mp.contentDocument;
    const bc = mp.browsingContext;
    if (!iw || !mdoc?.documentElement || !bc || mdoc.__mcZoomHooked) {
      return;
    }
    mdoc.__mcZoomHooked = true;
    const root = mdoc.documentElement;
    const apply = () => {
      try {
        if (!root.isConnected) {
          return;
        }
        const z = bc.fullZoom || 1;
        // Stufe gilt für die nächsten Mails: geänderte Stufe merken (⌘0 = 1 setzt zurück)
        MAIL_ZOOM = z;
        const sc = mdoc.scrollingElement || root;
        if (Math.abs(z - 1) < 0.005) {
          delete mdoc.__mcZoomBase;
          delete mdoc.__mcZoomPane;
          root.style.removeProperty("width");
          root.style.removeProperty("min-width");
          root.style.removeProperty("max-width");
          root.style.removeProperty("--mc-mail-base");
          root.style.removeProperty("--mc-mail-zoom");
        } else {
          // Breite bei 100 % = sichtbare Breite jetzt × Zoom; feste Breite der Seite statt Neuumbruch (die sichtbare
          // Breite des scrollenden Elements hängt nicht an der Breite der Seite)
          // (gleich breite Ansicht: Breite behalten – klassische Scrollleisten zoomen nicht mit und änderten sie sonst
          // je Stufe um ein paar Pixel)
          const pane = Math.round(mp.getBoundingClientRect().width);
          // (ohne den Streifen rechts: er steht als Polster der Seite daneben, applyMailStrip; mit der wirksamen Stufe)
          const strip = root.hasAttribute("data-mc-strip") ? MAIL_STRIP : 0;
          const base = mdoc.__mcZoomBase && mdoc.__mcZoomPane == pane ? mdoc.__mcZoomBase : mailZoomBase(sc.clientWidth, mailZoomWirksam(mp), strip);
          mdoc.__mcZoomPane = pane;
          if (base > 0 && mdoc.__mcZoomBase != base) {
            mdoc.__mcZoomBase = base;
            root.style.setProperty("width", `${base}px`, "important");
            root.style.setProperty("min-width", `${base}px`, "important");
            root.style.setProperty("max-width", "none", "important");
            root.style.setProperty("--mc-mail-base", `${base}px`);
          }
          // (Grenze der Bilder: noscroll.css)
          root.style.setProperty("--mc-mail-zoom", String(mailZoomWirksam(mp)));
        }
        mdoc.__mcFitApply?.();
      } catch {} // gewollt: Mail schon entladen
    };
    // neue Mail: die zuletzt gewählte Stufe übernehmen (setzt Thunderbird sie für das neue Dokument zurück oder ist es ein
    // neues Fenster), danach misst „resize“ jede Änderung
    if (Math.abs((bc.fullZoom || 1) - MAIL_ZOOM) >= 0.005) {
      bc.fullZoom = MAIL_ZOOM;
    }
    mdoc.__mcZoomApply = apply;
    apply();
    // (Zoomstufe und Breite der Ansicht ändern die sichtbare Breite in Pixeln des Mailtexts – beides löst „resize“ aus)
    const onResize = () => iw.requestAnimationFrame(apply);
    iw.addEventListener("resize", onResize);
    // Aufräumen: je Mailansicht nur das Dokument der gerade gezeigten Mail (das nächste ersetzt es)
    mp.__mcZoomUndo = () => {
      try {
        iw.removeEventListener("resize", onResize);
        root.style.removeProperty("width");
        root.style.removeProperty("min-width");
        root.style.removeProperty("max-width");
        root.style.removeProperty("--mc-mail-base");
        root.style.removeProperty("--mc-mail-zoom");
        delete mdoc.__mcZoomBase;
        delete mdoc.__mcZoomStelle;
        delete mdoc.__mcZoomApply;
        delete mdoc.__mcZoomHooked;
      } catch {} // gewollt: Mail schon entladen
    };
  } catch (e) {
    log("mail zoom error", String(e).slice(0, 120));
  }
}

// Verteiler, bei denen die Ein-Klick-Abmeldung geklappt hat (List-ID, sonst
// Absenderadresse, dazu das Konto), als Liste in einer Einstellung – höchstens die letzten 500
const UNSUBSCRIBED_PREF = "extensions.mailcards.unsubscribedLists";
function unsubscribedLists() {
  try {
    const list = JSON.parse(Services.prefs.getStringPref(UNSUBSCRIBED_PREF, "[]"));
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}
function rememberUnsubscribed(key) {
  if (!key) {
    return;
  }
  const list = unsubscribedLists().filter(k => k != key);
  list.push(key);
  Services.prefs.setStringPref(UNSUBSCRIBED_PREF, JSON.stringify(list.slice(-500)));
}
// Server des Kontos, an das die Mail ging; in lokalen Ordnern (POP im gemeinsamen Posteingang) nennt es die Mail selbst
function unsubscribeServer(hdr) {
  const server = hdr?.folder?.server;
  if (server?.type == "none" && hdr.accountKey) {
    try {
      return MailServices.accounts.getAccount(hdr.accountKey)?.incomingServer?.key || server.key;
    } catch {} // gewollt: Konto gibt es nicht mehr, dann der lokale Ordner
  }
  return server?.key || "";
}
// Abgemeldet ist nur die Adresse dieses Kontos. Ältere Vermerke nennen kein Konto: sie gelten nur, solange es
// höchstens ein Mailkonto gibt, sonst wird „Unsubscribe“ lieber noch einmal angeboten
function isUnsubscribed(data, hdr) {
  const list = unsubscribedLists();
  const key = unsubscribeKey(data, hdr);
  if (!key || list.includes(key)) {
    return !!key;
  }
  if (!list.includes(listKeyOf(data, hdr))) {
    return false;
  }
  try {
    return MailServices.accounts.accounts.filter(a => a.incomingServer && a.incomingServer.type != "none").length < 2;
  } catch {
    return false;
  }
}
// "" ohne Verteiler oder ohne Konto (z. B. geöffnete .eml-Datei)
function unsubscribeKey(data, hdr) {
  const key = listKeyOf(data, hdr);
  const server = unsubscribeServer(hdr);
  return key && server ? `${key}|${server}` : "";
}
// Ziele aus List-Unsubscribe. Leerraum in den spitzen Klammern gehört nicht zur Adresse (RFC 2369, Abschnitt 2):
// er stammt vom Umbruch der Kopfzeile, als %20 ginge die Abmeldung an eine falsche Adresse
function unsubscribeLinks(value) {
  return (value || "").match(/<[^>]+>/g)?.map(l => l.slice(1, -1).replace(/\s+/g, "")) || [];
}
function listKeyOf(data, hdr) {
  const id = (data?.["list-id"]?.headerValue || "").match(/<([^>]+)>/)?.[1] || data?.["list-id"]?.headerValue || "";
  if (id.trim()) {
    return "list:" + id.trim().toLowerCase();
  }
  try {
    const email = MailServices.headerParser.parseDecodedHeader(hdr.mime2DecodedAuthor || hdr.author)[0]?.email;
    return email ? "from:" + email.toLowerCase() : "";
  } catch {
    return "";
  }
}

// Termin/Aufgabe: Datum und Uhrzeit wie in Apple Kalender – Klick aufs Datum
// öffnet nur die Datumsauswahl (Thunderbirds Minimonat), Klick auf die Uhrzeit
// nur ein kleines Popover mit dem Uhrzeitfeld (Stunden/Minuten, Pfeiltasten,
// Mausrad) statt Thunderbirds Stundenraster. Werte gehen in die vorhandenen
// Felder zurück – Dauer, Zeitzone und „Ganztägig“ regelt weiter Thunderbird
// Verfassen wie Apple Mail: Formatleiste nur bei Bedarf über „Aa“ (gemerkt),
// Weiterleitungskopf wie bei Apple – „Begin forwarded message:“, Absender
// zuerst, Datum in Ortszeit statt „+0000“ (Rahmen und Balken: compose-body.css)
const COMPOSE_FORMAT_PREF = "extensions.mailcards.composeFormatBar";

// Suchleiste (Verfassen, Leseansicht): Schließen heißt wie beim Mac „Done“
// und steht als Textknopf rechts (userChrome.css zeigt data-mc-label nur
// dann, ohne halo.spaces bleibt Thunderbirds ×). Thunderbird legt die Leiste
// in der Leseansicht erst beim ersten Öffnen an, darum beim Öffnen
// beschriften; kein „label“, das entfernt Fluent beim Übersetzen wieder
function hookFindbarDone(doc) {
  if (!doc || doc.__mcFindDone) {
    return;
  }
  doc.__mcFindDone = true;
  const label = bar => {
    const close = bar?.querySelector?.(".findbar-closebutton");
    if (close && close.dataset.mcLabel != tr("Done")) {
      close.dataset.mcLabel = tr("Done");
    }
  };
  doc.addEventListener("findbaropen", e => label(e.target), true);
  for (const bar of doc.querySelectorAll("findbar")) {
    label(bar);
  }
}

// Stärke des leisen Schattens beim Scrollen (Maintainer 18.12.2026, alle
// Bereiche): min(1, Weg / 12 px), auf zwei Stellen gerundet (gebrochene
// Scrollwege unter Windows und Linux), unter 0 gleich 0. 1 px ergibt 0,08.
function edgeStrength(px) {
  const weg = Math.max(0, Number(px) || 0);
  return Math.round(Math.min(1, weg / 12) * 100) / 100;
}

// Raster von Woche und Tag (nicht die gedrehte Tagesansicht): scrollt unter dem festen Kopf
const MULTIDAY_EDGE_SELECTOR = ":is(#day-view, #week-view) .multiday-grid:not(.multiday-grid-rotated)";

// Leiser Schatten beim Scrollen (Maintainer 18.12.2026: „ich möchte variante 1
// mit dem leisen schatten für alle bereiche“): wo Inhalt unter einer festen
// Kante weiterläuft (Symbolleiste, Kopf einer Liste), markiert data-mc-scrolled
// den gescrollten Zustand, --mc-edge-k die Stärke (edgeStrength, nur bei
// geändertem Wert geschrieben: nach 12 px kostet weiteres Scrollen nichts).
// Den Schatten zeichnet das Stilblatt nur dann, ganz oben nichts. Scroll-
// Ereignisse von Elementen steigen nicht auf, darum im Einfangen am Dokument;
// Attribut und Stärke sitzen am gescrollten Element selbst (Liste,
// Unterhaltung, Kontaktliste). Eigener Merkname (__mcEdgeK): ein Lauscher einer
// älteren Fassung (Update ohne Neustart) setzt nur das Attribut und schadet
// daneben nicht; restorers (mit push) baut den Lauscher wieder ab.
function hookScrollEdge(doc, selector, restorers) {
  if (!doc) {
    return;
  }
  // mehrere Aufrufe (Mailliste, Aufgaben) sammeln ihre Auswahl an einem Lauscher
  if (doc.__mcEdgeK) {
    if (!doc.__mcEdgeK.includes(selector)) {
      doc.__mcEdgeK.push(selector);
    }
    return;
  }
  const selectors = doc.__mcEdgeK = [selector];
  const onScroll = event => {
    const el = event.target;
    if (el?.nodeType == 1 && selectors.some(sel => el.matches(sel))) {
      const on = el.scrollTop > 0;
      if (on && !el.hasAttribute("data-mc-scrolled")) {
        // ein Innenabstand oben schiebt den klebenden Rand von der Kante weg
        // (Listen 2 px): um ihn zurück an die Kante
        el.style.setProperty("--mc-edge-top", `-${el.ownerDocument.defaultView.getComputedStyle(el).paddingTop}`);
      }
      const k = String(edgeStrength(el.scrollTop));
      setVar(el, "--mc-edge-k", k);
      // Kreuzung am Teiler Liste → Unterhaltung: der Teiler ist kein Elternteil
      // der Unterhaltung, er bekommt die Stärke eigens
      if (el.id == "mcConversation") {
        setVar(doc.getElementById("messagePaneSplitter"), "--mc-edge-k", k);
      }
      el.toggleAttribute("data-mc-scrolled", on);
    }
  };
  doc.addEventListener("scroll", onScroll, { capture: true, passive: true });
  restorers?.push(() => {
    doc.removeEventListener("scroll", onScroll, { capture: true });
    if (doc.__mcEdgeK == selectors) {
      delete doc.__mcEdgeK;
    }
  });
}

// Inhalt in einem Browser-Element unter einer festen Kante (einzelne Mail unter
// dem Mailkopf, Chatverlauf unter der Symbolleiste): die Ereignisse kommen am
// Browser-Element an (Ereignis-Eltern des Inhalts); Attribut und Stärke
// (--mc-edge-k, edgeStrength) sitzen an box, die Oberkante des Inhalts in box
// als --mc-pane-top (nur gescrollt gemessen). Neuer Inhalt (load): zurück auf
// den Wert des Inhalts. resize: Größenänderung von Browser und box (eine
// Hinweisleiste darüber schiebt die Oberkante ohne Scroll-Ereignis) misst neu.
function hookBrowserScrollEdge(pane, box, restorers, { resize = false } = {}) {
  if (!pane || !box || pane.__mcBrowserEdge) {
    return;
  }
  pane.__mcBrowserEdge = true;
  const mark = () => {
    const y = pane.contentWindow?.scrollY || 0, on = y > 0;
    if (on) {
      // Oberkante des Inhalts in box (darüber liegt der Kopf)
      const top = pane.getBoundingClientRect().top - box.getBoundingClientRect().top;
      setVar(box, "--mc-pane-top", `${Math.round(top * 100) / 100}px`);
    }
    setVar(box, "--mc-edge-k", String(edgeStrength(y)));
    box.toggleAttribute("data-mc-scrolled", on);
  };
  pane.addEventListener("scroll", mark, { capture: true, passive: true });
  pane.addEventListener("DOMContentLoaded", mark, true);
  pane.addEventListener("load", mark, true);
  const ro = resize && pane.ownerDocument.defaultView?.ResizeObserver ? new pane.ownerDocument.defaultView.ResizeObserver(mark) : null;
  ro?.observe(pane);
  restorers?.push(() => {
    pane.removeEventListener("scroll", mark, { capture: true });
    pane.removeEventListener("DOMContentLoaded", mark, true);
    pane.removeEventListener("load", mark, true);
    ro?.disconnect();
    delete pane.__mcBrowserEdge;
  });
}

// Einzelne Mail: der Text scrollt im Inhaltsfenster unter dem festen Mailkopf;
// Attribut und Stärke sitzen an #messagepanebox. Eigener Merkname wie bei hookScrollEdge.
function hookMessageScrollEdge(doc, restorers) {
  if (!doc || doc.__mcMessageEdgeK) {
    return;
  }
  const pane = doc.getElementById("messagepane"), box = doc.getElementById("messagepanebox");
  if (!pane || !box) {
    return;
  }
  doc.__mcMessageEdgeK = true;
  hookBrowserScrollEdge(pane, box, restorers);
  restorers?.push(() => {
    delete doc.__mcMessageEdgeK;
  });
}

// Chat: der Verlauf der offenen Unterhaltung (Browser in .conv-top des
// chat-conversation) und die früheren Unterhaltungen (#conv-log-browser) laufen
// unter der Symbolleiste; derselbe leise Schatten wie bei der einzelnen Mail
// (Variante R, Board R01cg). Jede Unterhaltung hat ihren eigenen Browser und
// damit ihren Wert; neue Unterhaltungen holt der Beobachter nach.
function hookChatScrollEdge(doc, restorers) {
  const box = doc?.getElementById("conversationsBox");
  if (!box || doc.__mcChatEdge) {
    return;
  }
  doc.__mcChatEdge = true;
  const hookAll = () => {
    for (const conv of doc.querySelectorAll("chat-conversation")) {
      hookBrowserScrollEdge(conv.convBrowser, conv.convTop, restorers, { resize: true });
    }
    const log = doc.getElementById("conv-log-browser");
    hookBrowserScrollEdge(log, log?.parentNode, restorers, { resize: true });
  };
  hookAll();
  const mo = new doc.defaultView.MutationObserver(hookAll);
  mo.observe(box, { childList: true, subtree: true });
  restorers?.push(() => {
    mo.disconnect();
    delete doc.__mcChatEdge;
  });
}

// Wechsel hell/dunkel einer Mail ohne Neuladen (Schalter im Mailkopf, Einstellung
// mail.dark-reader.enabled, „Show with Light Background“). Thunderbirds
// Umfärbung (adaptMessageForDarkMode) löscht Farben aus der Mail unwiderruflich
// und lädt darum beim Zurückschalten neu: erst färbt messageBody.css die noch
// stehende Mail um, dann ist die Fläche leer, dann kommt die neu geladene Mail
// (Flackern). Hier merkt sich halo beim Umfärben, was gelöscht wurde, und gibt
// es beim Zurückschalten wieder zurück.
// k = { attrs: Map(Element → Map(Attribut → alter Wert)), rules: Map(Regel-style → alter cssText) }
const DarkSwitch = {
  // Eigenschaften im style eines Elements, die die Umfärbung entfernt
  COLOR: /^(color|background|mix-blend-mode)/,
  fresh() {
    return { attrs: new Map(), rules: new Map() };
  },
  // vor dem Umfärben: Text jeder Regel der <style>-Blöcke (dort schreibt halo nie)
  keepRules(k, doc) {
    for (const s of doc.querySelectorAll("style")) {
      const list = s.sheet?.cssRules;
      for (let i = 0; i < (list?.length || 0); i++) {
        const style = list[i].style;
        if (style && !k.rules.has(style)) {
          k.rules.set(style, style.cssText);
        }
      }
    }
  },
  // nach dem Umfärben: geänderte Attribute aus den Meldungen eines MutationObserver;
  // je Element und Attribut gilt der erste alte Wert, auch über mehrere Aufrufe
  // (die Umfärbung läuft beim Wechsel zweimal, die zweite fände sonst schon
  // umgefärbte Werte vor)
  keepRecords(k, records) {
    for (const m of records) {
      if (m.type && m.type != "attributes") {
        continue;
      }
      const a = k.attrs.get(m.target) || new Map();
      if (!a.has(m.attributeName)) {
        a.set(m.attributeName, m.oldValue);
      }
      k.attrs.set(m.target, a);
    }
  },
  // zurückgeben: Regeln ganz; Attribute wie vorher; im style nur die Farben,
  // alles andere bleibt, wie es jetzt ist (halo setzt dort zoom für breite Mails
  // und display am eingeklappten Zitat). Nicht mehr eingehängte Elemente
  // überspringen
  restore(k, doc) {
    for (const [style, text] of k.rules) {
      try {
        style.cssText = text;
      } catch {} // gewollt: Stilblatt schon entfernt
    }
    let tmp = null;
    for (const [el, attrs] of k.attrs) {
      if (!el.isConnected) {
        continue;
      }
      for (const [name, old] of attrs) {
        if (name != "style") {
          if (old == null) {
            el.removeAttribute(name);
          } else {
            el.setAttribute(name, old);
          }
          continue;
        }
        if (!old) {
          continue;
        }
        tmp ??= doc.createElement("span");
        tmp.setAttribute("style", old);
        const s = tmp.style;
        for (let i = 0; i < s.length; i++) {
          const prop = s.item(i);
          if (DarkSwitch.COLOR.test(prop)) {
            el.style.setProperty(prop, s.getPropertyValue(prop), s.getPropertyPriority(prop));
          }
        }
      }
    }
  },
};

// mw = Fenster einer Mailansicht (about:message: Vorschau, Tab, eigenes Fenster,
// Karte einer Unterhaltung); jede hat ihre eigene Umfärbung (DarkReader je
// Fenster), darum je Fenster einhängen. Ältere Thunderbird-Fassungen ohne diese
// Namen bleiben wie bisher (Neuladen)
function hookDarkSwitch(mw, restorers) {
  if (!mw || mw.__mcDarkSwitch || typeof mw.adaptMessageForDarkMode != "function" ||
      typeof mw.preferenceObserver?.observe != "function" || typeof mw.getMessagePaneBrowser != "function" ||
      !mw.document?.getElementById("darkReaderToggle")) {
    return;
  }
  const PREF = "mail.dark-reader.enabled";
  const origAdapt = mw.adaptMessageForDarkMode, observer = mw.preferenceObserver, origObserve = observer.observe;
  const kept = new WeakMap();
  const doc = mw.document;
  const darkQuery = mw.matchMedia("(prefers-color-scheme: dark)");
  // „Show with Light Background“ gilt für die angezeigte Mail
  const light = () => !!mw.__mcLight && mw.__mcLight == mw.gMessageURI;
  const enabled = () => Services.prefs.getBoolPref(PREF, true);
  // weiße Fläche unter dem Mailkopf (userChrome.css, data-mc-light)
  const syncLight = () => {
    doc.getElementById("messagepanebox")?.toggleAttribute("data-mc-light", darkQuery.matches && (!enabled() || light()));
  };
  const adapt = browser => {
    const mdoc = browser?.contentDocument;
    if (!mdoc?.documentElement || light()) {
      return;
    }
    const k = kept.get(mdoc) || DarkSwitch.fresh();
    DarkSwitch.keepRules(k, mdoc);
    const mo = new mw.MutationObserver(() => {});
    mo.observe(mdoc, { subtree: true, attributes: true, attributeOldValue: true });
    try {
      origAdapt(browser);
    } finally {
      DarkSwitch.keepRecords(k, mo.takeRecords());
      mo.disconnect();
      kept.set(mdoc, k);
    }
  };
  const restore = mdoc => {
    const k = mdoc && kept.get(mdoc);
    if (k) {
      kept.delete(mdoc);
      DarkSwitch.restore(k, mdoc);
    }
  };
  // lädt Thunderbird beim Wechsel neu? Nur dann, wenn halo nichts gemerkt hat
  // (Erweiterung bei offener Mail installiert oder aktualisiert)
  const needsReload = on => darkQuery.matches && !!mw.gMessageURI && !light() && !on &&
    !kept.has(mw.getMessagePaneBrowser()?.contentDocument);
  Object.defineProperty(mw, "adaptMessageForDarkMode", { configurable: true, writable: true, value: adapt });
  observer.observe = function (subject, topic, data) {
    if (data != PREF) {
      return origObserve.call(this, subject, topic, data);
    }
    const on = enabled();
    const toggle = doc.getElementById("disableDarkReader");
    if (toggle) {
      toggle.checked = !on;
    }
    if (needsReload(on)) {
      syncLight();
      return origObserve.call(this, subject, topic, data);
    }
    // helles Fenster, keine Mail, helle Einzelmail: nichts neu laden
    let fehler = false;
    try {
      if (darkQuery.matches && mw.gMessageURI && !light()) {
        const browser = mw.getMessagePaneBrowser();
        if (on) {
          // sofort und noch einmal vor dem nächsten Bild: die Umfärbung liest die
          // Einstellung über einen Zwischenspeicher, der erst mit seinem eigenen
          // Beobachter verfällt (Reihenfolge der Beobachter liegt im Programmkern)
          adapt(browser);
          mw.requestAnimationFrame(() => {
            try {
              adapt(browser);
            } catch (e) {
              log("dark switch error", e);
            }
          });
        } else {
          restore(browser?.contentDocument);
        }
      }
    } catch (e) {
      log("dark switch error", e);
      fehler = !on;
    } finally {
      syncLight();
    }
    // Fehler beim Zurückgeben (Wechsel auf hell): Thunderbirds eigener Weg
    return fehler ? origObserve.call(this, subject, topic, data) : undefined;
  };
  // Klick auf den Schalter: Thunderbird merkt sich dabei die Scrollstelle und
  // springt beim nächsten Laden dorthin; ohne Neuladen begänne sonst die nächste
  // geöffnete Mail mitten im Text. Darum den Klick selbst ausführen (ohne die
  // Scrollstelle), wenn nicht neu geladen wird; sonst Thunderbirds Weg. Der Klick
  // auf die Beschriftung löst einen zweiten auf dem Häkchen aus, nur der zählt
  const box = doc.getElementById("darkReaderToggle");
  const onClick = event => {
    const toggle = event.target;
    if (toggle?.id != "disableDarkReader" || needsReload(!toggle.checked)) {
      return;
    }
    event.stopPropagation();
    Services.prefs.setBoolPref(PREF, !toggle.checked);
    doc.l10n?.setAttributes(toggle, toggle.checked ? "dark-message-mode-toggle-disabled" : "dark-message-mode-toggle-enabled");
    mw.getMessagePaneBrowser()?.focus();
  };
  box?.addEventListener("click", onClick, true);
  mw.addEventListener("MsgLoaded", syncLight);
  darkQuery.addEventListener("change", syncLight);
  mw.__mcDarkSwitch = { adapt, restore, kept, syncLight };
  syncLight();
  restorers.push(() => {
    try {
      Object.defineProperty(mw, "adaptMessageForDarkMode", { configurable: true, writable: true, value: origAdapt });
      observer.observe = origObserve;
      box?.removeEventListener("click", onClick, true);
      mw.removeEventListener("MsgLoaded", syncLight);
      darkQuery.removeEventListener("change", syncLight);
      doc.getElementById("messagepanebox")?.removeAttribute("data-mc-light");
      delete mw.__mcDarkSwitch;
    } catch {} // gewollt: Fenster schon geschlossen, Rückbau nicht mehr nötig
  });
}

// Empfänger-Vorschläge (Verfassen, Einladungen, Listen-Dialoge): jede Zeile
// „Name — Adresse“ statt „Name <adresse>“, die Adresse grau (Stilblatt,
// --mt-ac-secondary); ohne Namen nur die Adresse; Verteilerlisten nur mit
// Namen und Gruppen-Symbol (mc-ac-list). Ins Feld eingefügt wird weiter der
// Wert der Zeile („Name <adresse>“), wir ändern nur die Anzeige. Thunderbird
// schreibt Name und Beschreibung der Zeile bei jeder neuen Eingabe neu
// (_appendAutocompleteResults, auch in Teilen nacheinander) – darum diese
// Methode der Liste umhüllen. Die Zeile legt Name und Beschreibung im
// Schattenbaum untereinander; ein eigenes Stilblatt dort stellt sie
// nebeneinander. Ältere Zeilen ohne autocomplete-row-item bleiben, wie sie sind.
const ADDRESS_SUGGEST_SHADOW_CSS = `
.labels-container { flex: 1 1 auto; flex-direction: row; align-items: baseline; min-width: 0; overflow: hidden; }
.labels-container > .label { flex: 0 1 auto; min-width: 0; }
.labels-container > .description { flex: 0 1000 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis;
  white-space: nowrap; color: var(--mt-ac-secondary, GrayText); }
.labels-container > .description::before { content: " \\2014  "; white-space: pre; }
`;

function hookAddressSuggest(win, cleanups) {
  const doc = win.document;
  if (doc.__mcAddressSuggest) {
    return;
  }
  doc.__mcAddressSuggest = true;
  let sheet = null;
  const adopt = row => {
    const root = row.shadowRoot;
    if (!root) {
      win.customElements.whenDefined("autocomplete-row-item").then(() => row.shadowRoot && adopt(row), () => {});
      return;
    }
    if (!sheet) {
      sheet = new win.CSSStyleSheet();
      sheet.replaceSync(ADDRESS_SUGGEST_SHADOW_CSS);
    }
    if (!root.adoptedStyleSheets.includes(sheet)) {
      root.adoptedStyleSheets = [...root.adoptedStyleSheets, sheet];
    }
  };
  const listNames = () => {
    const names = new Set();
    for (const dir of MailServices.ab.directories) {
      for (const list of dir.childNodes || []) {
        names.add(list.dirName);
      }
    }
    return names;
  };
  const format = popup => {
    const controller = popup.mInput?.controller;
    const items = popup.richlistbox?.children;
    if (!controller || !items) {
      return;
    }
    let lists = null;
    const count = Math.min(controller.matchCount, items.length);
    for (let i = 0; i < count; i++) {
      const item = items[i];
      const row = item.querySelector(":scope > autocomplete-row-item");
      if (!row || !/-abook$/.test(item.getAttribute("originaltype") || "")) {
        item.removeAttribute("mc-ac-list");
        continue;
      }
      const value = controller.getValueAt(i) || "";
      const label = controller.getLabelAt(i) || value;
      // Adressbuchname hinter dem Wert (mail.autoComplete.commentColumn) bleibt
      const extra = label.startsWith(value) ? label.slice(value.length) : "";
      const m = value.match(/^\s*(.*?)\s*<([^<>]*)>\s*$/);
      const name = (m ? m[1] : "").replace(/^"(.*)"$/, "$1").replace(/\\(["\\])/g, "$1");
      const address = m ? m[2] : value;
      lists ??= listNames();
      const isList = !address.includes("@") || (name && lists.has(name) && address == name);
      item.toggleAttribute("mc-ac-list", isList);
      if (isList) {
        row.label = name || address;
        row.description = extra.replace(/^\s*\u2014\s*/, "") || null;
      } else {
        row.label = (name || address) + (name ? "" : extra);
        row.description = name ? address + extra : null;
      }
      adopt(row);
    }
  };
  const onShowing = event => {
    const popup = event.target;
    if (popup.localName != "panel" || popup.getAttribute("type") != "autocomplete-richlistbox"
        || popup.id == "PopupGlodaAutocomplete" || typeof popup._appendAutocompleteResults != "function") {
      return;
    }
    if (!popup.__mcAddressSuggest) {
      const original = popup._appendAutocompleteResults;
      popup._appendAutocompleteResults = function (...args) {
        const result = original.apply(this, args);
        try {
          format(this);
        } catch (e) {
          log("address suggest error", e);
        }
        return result;
      };
      popup.__mcAddressSuggest = () => {
        popup._appendAutocompleteResults = original;
        delete popup.__mcAddressSuggest;
      };
    }
    // die erste Füllung lief schon vor dem Öffnen
    try {
      format(popup);
    } catch (e) {
      log("address suggest error", e);
    }
  };
  doc.addEventListener("popupshowing", onShowing, true);
  cleanups.add(() => {
    doc.removeEventListener("popupshowing", onShowing, true);
    for (const popup of doc.querySelectorAll('panel[type="autocomplete-richlistbox"]')) {
      popup.__mcAddressSuggest?.();
      for (const item of popup.richlistbox?.children || []) {
        item.removeAttribute("mc-ac-list");
        const root = item.querySelector(":scope > autocomplete-row-item")?.shadowRoot;
        if (root && sheet) {
          root.adoptedStyleSheets = root.adoptedStyleSheets.filter(s => s != sheet);
        }
      }
    }
    delete doc.__mcAddressSuggest;
  });
}

// Doppelte Empfänger-Vorschläge: Thunderbird fasst nur Karten mit gleichem
// „Name <adresse>“ zusammen. Liegt dieselbe Adresse auf einer Karte mit
// Namen und einer ohne (etwa im persönlichen Adressbuch und in „Gesammelte
// Adressen“), erscheint sie zweimal. Die Zeile ohne Namen fällt dann weg;
// Karten mit verschiedenen Namen bleiben beide. Rückgabe: Aufräumen.
function patchAddressDuplicates() {
  let proto;
  try {
    proto = ChromeUtils.importESModule("resource:///modules/AbAutoCompleteSearch.sys.mjs").AbAutoCompleteSearch?.prototype;
  } catch (e) {
    log("address duplicates: module", e);
  }
  const original = proto?._addToResult;
  if (typeof original != "function" || original.__mcOriginal) {
    return () => {};
  }
  const named = card => !!(card?.displayName || "").trim();
  const patched = function (commentColumn, directory, card, emailToUse, isPrimaryEmail, result) {
    try {
      const collected = result?._collectedValues;
      if (collected && card && !card.isMailList && emailToUse) {
        const key = emailToUse.toLowerCase();
        for (const [k, entry] of collected) {
          if (entry.card?.isMailList || (entry.emailToUse || "").toLowerCase() != key) {
            continue;
          }
          if (!named(card) && named(entry.card)) {
            return undefined;
          }
          if (named(card) && !named(entry.card)) {
            collected.delete(k);
          }
        }
      }
    } catch (e) {
      log("address duplicates", e);
    }
    return original.apply(this, arguments);
  };
  patched.__mcOriginal = original;
  proto._addToResult = patched;
  return () => {
    if (proto._addToResult == patched) {
      proto._addToResult = original;
    }
  };
}

function hookComposeApple(win, cleanups) {
  const doc = win.document;
  const bar = doc.getElementById("composeToolbar2");
  if (!bar || bar.__mcApple) {
    return;
  }
  bar.__mcApple = true;
  const root = doc.documentElement;
  // „Aa“: Formatleiste ein/aus
  const toggle = doc.createXULElement("toolbarbutton");
  toggle.id = "mcFormatToggle";
  toggle.className = "toolbarbutton-1";
  toggle.setAttribute("label", "Aa");
  toggle.setAttribute("tooltiptext", tr("Show Format Bar"));
  const apply = () => {
    const shown = Services.prefs.getBoolPref(COMPOSE_FORMAT_PREF, false);
    root.toggleAttribute("mc-format-hidden", !shown);
    toggle.toggleAttribute("checked", shown);
    toggle.setAttribute("tooltiptext", tr(shown ? "Hide Format Bar" : "Show Format Bar"));
  };
  toggle.addEventListener("command", () => {
    Services.prefs.setBoolPref(COMPOSE_FORMAT_PREF, !Services.prefs.getBoolPref(COMPOSE_FORMAT_PREF, false));
  });
  const send = doc.getElementById("button-send");
  (send?.nextElementSibling ? bar.insertBefore(toggle, send.nextElementSibling) : bar.append(toggle));
  const prefObs = () => apply();
  Services.prefs.addObserver(COMPOSE_FORMAT_PREF, prefObs);
  apply();
  // Tab im Betreff: gleich in den Mailtext wie Apple Mail (Thunderbird geht
  // der Reihe nach über den Trenner der Kopfzeilen und die Formatleiste)
  const subject = doc.getElementById("msgSubject");
  const onSubjectTab = event => {
    if (event.key != "Tab" || event.shiftKey || event.ctrlKey || event.altKey || event.metaKey ||
      typeof win.focusMsgBody != "function") {
      return;
    }
    event.preventDefault();
    win.focusMsgBody();
  };
  subject?.addEventListener("keydown", onSubjectTab);
  // Anhänge als Kacheln: Dateisymbol in 32 px statt 16 (scharf statt vergrößert)
  const bucket = doc.getElementById("attachmentBucket");
  const bigIcons = () => {
    for (const img of bucket?.querySelectorAll(".attachmentItem > img.attachmentcell-icon[srcset*='size=16']") || []) {
      img.setAttribute("srcset", img.getAttribute("srcset").replace(/size=16/g, "size=32"));
    }
  };
  // Name und Endung in einen Block (Name bis zwei Zeilen) und die Größe nur im Tooltip „Name (Größe)“, wie die
  // Anhang-Kachel der Leseansicht (E16)
  const names = attNameFitter(win);
  const tiles = () => {
    for (const item of bucket?.querySelectorAll(":scope > .attachmentItem") || []) {
      const name = item.querySelector(":scope > .attachmentcell-name");
      const ext = item.querySelector(":scope > .attachmentcell-extension");
      if (name && !name.parentElement.classList.contains("mc-att-title")) {
        const title = doc.createElementNS("http://www.w3.org/1999/xhtml", "div");
        title.className = "mc-att-title";
        item.insertBefore(title, name);
        title.append(...[name, ext].filter(Boolean));
      }
      const full = attTipName(item.getAttribute("name") || item.attachment?.name || name?.textContent || "");
      const size = item.querySelector(":scope > .attachmentcell-size")?.textContent.trim();
      const tip = size ? `${full} (${size})` : full;
      if (full && item.getAttribute("tooltiptext") != tip) {
        item.setAttribute("tooltiptext", tip);
      }
      names.fit(item.querySelector(":scope > .mc-att-title"));
    }
  };
  const tileObserver = bucket ? new win.MutationObserver(tiles) : null;
  tileObserver?.observe(bucket, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ["name", "tooltiptext"] });
  tiles();
  const iconObserver = bucket ? new win.MutationObserver(bigIcons) : null;
  iconObserver?.observe(bucket, { childList: true, subtree: true, attributes: true, attributeFilter: ["srcset"] });
  bigIcons();
  // Mailtext fertig (Antworten/Weiterleiten): Weiterleitungskopf umbauen
  let listener = null;
  const register = () => {
    if (listener || !win.gMsgCompose) {
      return;
    }
    listener = {
      NotifyComposeFieldsReady() {},
      ComposeProcessDone() {},
      SaveInFolderDone() {},
      NotifyComposeBodyReady() {
        win.setTimeout(() => appleForwardHeader(win), 0);
      },
      QueryInterface: ChromeUtils.generateQI(["nsIMsgComposeStateListener"]),
    };
    win.gMsgCompose.RegisterStateListener(listener);
  };
  // der Mailtext kommt oft schon, bevor das Fenster hier eingerichtet ist –
  // darum zusätzlich einige Sekunden lang nachsehen
  let tries = 0;
  const poll = win.setInterval(() => {
    if (win.closed || ++tries > 40 || appleForwardHeader(win) !== false) {
      win.clearInterval(poll);
    }
  }, 250);
  win.addEventListener("compose-window-init", register, { once: true });
  register();
  cleanups?.add(() => {
    iconObserver?.disconnect();
    tileObserver?.disconnect();
    names.stop();
    subject?.removeEventListener("keydown", onSubjectTab);
    Services.prefs.removeObserver(COMPOSE_FORMAT_PREF, prefObs);
    toggle.remove();
    root.removeAttribute("mc-format-hidden");
    try {
      if (listener) {
        win.gMsgCompose?.UnregisterStateListener(listener);
      }
    } catch {} // gewollt: Verfassen-Fenster schon geschlossen
    delete bar.__mcApple;
  });
}

// Verfassen-Fenster unter Windows und Linux (Fassung 3, Notiz des designers 17.12.2026, Freigabe Maintainer „gut
// fassung 5 passt“; Wortlaut: „Und was ist mit dem Menü oberhalb mit File, Edit, View? Sollten wir das auch per se
// ausblenden und und via gedrückter ALT-taste oder zusätzlichem button einblenden lassen?“): die Menüleiste ist
// anfangs aus; ≡ ganz links in der Kapselzeile blendet sie dauerhaft ein und aus, Alt vorübergehend (Thunderbirds
// AutoHideMenubar, wie im Hauptfenster). Bauart und Wirkung wie ≡ im Hauptfenster (hookMenuToggle): eingeschaltet
// steht das Symbol in der Systemfarbe; der Zustand gilt für alle Verfassen-Fenster und bleibt über den Neustart
// (eigene Einstellung, Thunderbirds xulStore kennt für diese Leiste kein „autohide“). Lage: userChrome.css
// „≡ im Verfassen-Fenster“. macOS: native Menüleiste, kein Knopf
const COMPOSE_MENUBAR_PREF = "extensions.mailcards.composeMenubar";

function hookComposeMenuToggle(win, cleanups) {
  const doc = win.document;
  const bar = doc.getElementById("compose-toolbar-menubar2");
  const tb = doc.getElementById("composeToolbar2");
  if (MENUBAR_MAC || !bar || !tb || bar.__mcMenuToggle) {
    return;
  }
  bar.__mcMenuToggle = true;
  const had = bar.getAttribute("autohide");
  const btn = doc.createXULElement("toolbarbutton");
  btn.id = "mcComposeMenu";
  btn.className = "toolbarbutton-1";
  btn.setAttribute("label", tr("Show Menu Bar"));
  btn.setAttribute("removable", "false");
  const sync = () => {
    // AutoHideMenubar (messenger-customization.js) passt „inactive“ und seine Ereignisse an; vor dessen init direkt
    if (win.AutoHideMenubar?._updateState) {
      win.AutoHideMenubar._updateState();
    } else if (bar.hasAttribute("autohide")) {
      bar.setAttribute("inactive", "true");
    } else {
      bar.removeAttribute("inactive");
    }
  };
  const update = () => {
    const on = !bar.hasAttribute("autohide");
    btn.setAttribute("tooltiptext", tr(on ? "Hide Menu Bar" : "Show Menu Bar"));
    btn.setAttribute("aria-pressed", String(on));
    btn.toggleAttribute("mc-on", on);
  };
  const apply = () => {
    const on = Services.prefs.getBoolPref(COMPOSE_MENUBAR_PREF, false);
    if (on == !bar.hasAttribute("autohide")) {
      update();
      return;
    }
    if (on) {
      bar.removeAttribute("autohide");
    } else {
      bar.setAttribute("autohide", "true");
    }
    sync();
    update();
  };
  btn.addEventListener("command", () => {
    Services.prefs.setBoolPref(COMPOSE_MENUBAR_PREF, bar.hasAttribute("autohide"));
  });
  // auch Thunderbirds „Menu Bar“ im Kontextmenü der Symbolleiste schaltet über autohide: Zustand übernehmen
  const observer = new win.MutationObserver(() => {
    const on = !bar.hasAttribute("autohide");
    if (on != Services.prefs.getBoolPref(COMPOSE_MENUBAR_PREF, false)) {
      Services.prefs.setBoolPref(COMPOSE_MENUBAR_PREF, on);
    }
    update();
  });
  // (gilt für alle offenen Verfassen-Fenster)
  const prefObs = () => apply();
  Services.prefs.addObserver(COMPOSE_MENUBAR_PREF, prefObs);
  tb.prepend(btn);
  apply();
  observer.observe(bar, { attributes: true, attributeFilter: ["autohide"] });
  cleanups?.add(() => {
    observer.disconnect();
    Services.prefs.removeObserver(COMPOSE_MENUBAR_PREF, prefObs);
    btn.remove();
    if (had == null) {
      bar.removeAttribute("autohide");
    } else {
      bar.setAttribute("autohide", had);
    }
    try {
      sync();
    } catch {} // gewollt: Verfassen-Fenster schon geschlossen
    delete bar.__mcMenuToggle;
  });
}

// Verfassen-Fenster unter Windows ohne Systemtitelleiste (Fassung 3, Notiz des designers 17.12.2026, Freigabe
// Maintainer „gut fassung 5 passt“; Wortlaut: „warum hat das fenster einen namen? ("Write: Re: Anfrage.....") - sollten
// wir das weglassen?“): Thunderbird zeichnet hier, anders als im Hauptfenster, die Titelleiste des Systems mit
// „Write: …“. customtitlebar nimmt sie weg (der Name bleibt für Taskleiste und Alt+Tab); die Kapselzeile wird die
// oberste Zeile und Ziehfläche, die Fensterknöpfe (minimieren, maximieren bzw. wiederherstellen, schließen) setzt halo
// selbst rechts hinein, Senden rückt davor (Lage und Zeichnung: spaces.css „Fensterknöpfe im Verfassen-Fenster“).
// Schließen geht über cmd_close wie das Kreuz des Systems (fragt bei Änderungen nach dem Speichern). Linux bleibt bei
// der Titelleiste des Fenstermanagers, macOS hat seine Ampel
function hookComposeTitlebar(win, cleanups) {
  const doc = win.document;
  const root = doc.documentElement;
  const tb = doc.getElementById("composeToolbar2");
  if (Services.appinfo.OS != "WINNT" || !tb || root.hasAttribute("mc-compose-titlebar")) {
    return;
  }
  const hadCustom = root.getAttribute("customtitlebar");
  root.setAttribute("customtitlebar", "true");
  root.setAttribute("mc-compose-titlebar", "");
  const box = doc.createXULElement("hbox");
  box.id = "mcComposeWinButtons";
  const knopf = (cls, label, fn) => {
    const b = doc.createXULElement("toolbarbutton");
    b.className = `mc-win-btn ${cls}`;
    b.setAttribute("tooltiptext", tr(label));
    b.setAttribute("aria-label", tr(label));
    b.setAttribute("removable", "false");
    b.addEventListener("command", fn);
    box.append(b);
  };
  knopf("mc-win-min", "Minimize", () => win.minimize());
  knopf("mc-win-max", "Maximize", () => win.maximize());
  knopf("mc-win-restore", "Restore Down", () => win.restore());
  knopf("mc-win-close", "Close", () => {
    if (typeof win.goDoCommand == "function") {
      win.goDoCommand("cmd_close");
    } else {
      win.close();
    }
  });
  tb.append(box);
  cleanups?.add(() => {
    box.remove();
    if (hadCustom == null) {
      root.removeAttribute("customtitlebar");
    } else {
      root.setAttribute("customtitlebar", hadCustom);
    }
    root.removeAttribute("mc-compose-titlebar");
  });
}

// Häkchen eines ausgeblendeten Knopfs für seinen Eintrag im Menü »: Thunderbird setzt „checked“ teils ohne Wert
// (toggleAttribute, z. B. „Encrypt“), also zählt das Attribut selbst, nur „false“ nicht; „Aa“ zeigt keins
function composeEntryChecked(el) {
  return el.id != "mcFormatToggle" && el.hasAttribute("checked") && el.getAttribute("checked") != "false";
}

// Schmales Verfassen-Fenster: Wie in den Symbolleisten der Spaces (G10) wird nichts abgeschnitten oder umbrochen.
// Kapseln werden von hinten ganz ausgeblendet, ebenso die Elemente der Formatleiste (sie bleibt einzeilig); » zeigt die
// ausgeblendeten Funktionen als Menü. Passt keine Kapsel mehr, rücken Senden und » direkt neben die Ampel (bzw. ≡),
// Attribut „mc-narrow“. Die Mindestbreite des Fensters steht in spaces.css. Gemessen wird nach der Umschaltung auf
// „nur Symbole“ (watchComposeToolbar)
function composeOverflow(win, tb) {
  const doc = win.document;
  const root = doc.documentElement;
  const SQ = "mc-squeezed";
  const fmt = doc.getElementById("FormatToolbar");
  const more = doc.createXULElement("toolbarbutton");
  more.id = "mcComposeOverflow";
  more.className = "toolbarbutton-1";
  more.setAttribute("tooltiptext", tr("More"));
  more.setAttribute("aria-label", tr("More"));
  more.setAttribute("aria-haspopup", "menu");
  more.setAttribute("removable", "false");
  more.hidden = true;
  tb.append(more);
  const rendered = el => !el.hidden && el.getAttribute("collapsed") != "true" && win.getComputedStyle(el).display != "none";
  const caps = () => [...tb.querySelectorAll(":scope > :is(toolbarbutton, toolbaritem)")].filter(b =>
    b != more && !["button-send", "mcSendLater", "mcComposeMenu"].includes(b.id) && !b.hidden && b.getAttribute("collapsed") != "true");
  const unsqueeze = el => el?.querySelectorAll(`:scope > [${SQ}]`).forEach(x => x.removeAttribute(SQ));
  // Kapseln und » liegen mittig zwischen den frei gehaltenen Rändern (Ampel links, Senden rechts)
  const capsFit = () => {
    const cs = win.getComputedStyle(tb);
    const box = tb.getBoundingClientRect();
    const rects = [...caps(), more].map(b => b.getBoundingClientRect()).filter(r => r.width);
    return rects.every(r => r.left >= box.left + parseFloat(cs.paddingLeft) - 0.5 && r.right <= box.right - parseFloat(cs.paddingRight) + 0.5);
  };
  const squeezeFormat = () => {
    if (!fmt?.clientWidth) {
      return;
    }
    const end = () => fmt.getBoundingClientRect().right - parseFloat(win.getComputedStyle(fmt).paddingRight) + 0.5;
    const items = [...fmt.children].filter(rendered);
    for (let i = items.length - 1; i >= 0 && items.some(el => !el.hasAttribute(SQ) && el.getBoundingClientRect().right > end()); i--) {
      items[i].setAttribute(SQ, "true");
    }
  };
  let busy = false;
  const update = () => {
    if (busy || win.closed || !tb.isConnected) {
      return;
    }
    busy = true;
    try {
      unsqueeze(tb);
      unsqueeze(fmt);
      tb.removeAttribute("mc-narrow");
      squeezeFormat();
      more.hidden = !fmt?.querySelector(`:scope > [${SQ}]`);
      const list = caps();
      for (let i = list.length - 1; i >= 0 && !capsFit(); i--) {
        list[i].setAttribute(SQ, "true");
        more.hidden = false;
      }
      if (list.length && list.every(b => b.hasAttribute(SQ))) {
        tb.setAttribute("mc-narrow", "true");
      }
    } finally {
      busy = false;
    }
  };
  // Menüeintrag zu einem ausgeblendeten Knopf, Auswahlfeld oder Farbfeld; Knöpfe mit eigenem Menü und
  // Auswahlfelder als Untermenü (der Befehl läuft über den Eintrag des Originals)
  const entry = el => {
    // („Aa“ heißt im Menü wie sein Tooltip, „Show/Hide Format Bar“)
    const named = el.localName != "menulist" && el.id != "mcFormatToggle" && el.getAttribute("label");
    const label = named || el.getAttribute("tooltiptext") || el.id;
    // (Auswahlfeld, auch wenn es in einem toolbaritem liegt wie die Priorität; die Verschlüsselung hat nur ein Aufklappmenü)
    const list = el.localName == "menulist" ? el : el.localName == "toolbaritem" ? el.querySelector(":scope > menulist") : null;
    const popup = el.querySelector(":scope > menupopup") || list?.querySelector(":scope > menupopup");
    const pureMenu = popup && (list || el.id == "button-encryption-options" || el.getAttribute("type") == "menu" && el.getAttribute("is") != "toolbarbutton-menu-button");
    const item = doc.createXULElement(pureMenu ? "menu" : "menuitem");
    item.setAttribute("label", label);
    item.setAttribute("mc-item", el.id);
    if (el.disabled || el.hasAttribute("disabled")) {
      item.setAttribute("disabled", "true");
    }
    if (composeEntryChecked(el)) {
      item.setAttribute("type", "checkbox");
      item.setAttribute("checked", "true");
    }
    if (pureMenu) {
      const sub = doc.createXULElement("menupopup");
      // Häkchen, Sperren und Sichtbarkeit der Verschlüsselung setzt Thunderbird erst beim Öffnen seines Menüs
      // (onpopupshowing); das Original öffnet hier nie, also vorher selbst – sonst schaltet ein Klick unbemerkt aus
      if (el.id == "button-encryption-options") {
        try {
          win.setSecuritySettings?.("_Toolbar");
        } catch (e) {
          log("Verfassen »: setSecuritySettings", e);
        }
      }
      for (const child of popup.children) {
        if (child.localName == "menuseparator" && !child.hidden) {
          sub.append(doc.createXULElement("menuseparator"));
        } else if (child.localName == "menuitem" && !child.hidden) {
          const copy = doc.createXULElement("menuitem");
          copy.setAttribute("label", child.getAttribute("label"));
          if (child.id) {
            copy.setAttribute("mc-item", child.id);
          }
          // (Thunderbird setzt „disabled“ und „checked“ teils ohne Wert, toggleAttribute)
          if (child.disabled || child.hasAttribute("disabled")) {
            copy.setAttribute("disabled", "true");
          }
          const type = list ? "radio" : child.getAttribute("type");
          if (type == "radio" || type == "checkbox") {
            copy.setAttribute("type", type);
            if (list ? list.selectedItem == child : child.hasAttribute("checked") && child.getAttribute("checked") != "false") {
              copy.setAttribute("checked", "true");
            }
          }
          copy.addEventListener("command", () => {
            if (list) {
              list.selectedItem = child;
              list.doCommand();
            } else {
              child.doCommand();
            }
          });
          sub.append(copy);
        }
      }
      item.append(sub);
    } else {
      // (ausgeblendete Knöpfe haben keinen Rahmen: doCommand statt click; die Farbfelder hören nur auf click)
      item.addEventListener("command", () => (el.classList.contains("color-button") ? el.click() : el.doCommand()));
    }
    return item;
  };
  more.addEventListener("command", event => {
    // (Befehle der Menüeinträge nicht als Klick auf » werten)
    if (event.target != more) {
      return;
    }
    doc.getElementById("mcComposeOverflowMenu")?.remove();
    const menu = doc.createXULElement("menupopup");
    menu.id = "mcComposeOverflowMenu";
    menu.append(...caps().filter(x => x.hasAttribute(SQ)).map(entry));
    const format = [...(fmt?.querySelectorAll(`:scope > [${SQ}]`) || [])].flatMap(el =>
      el.localName == "toolbaritem" ? [...el.querySelectorAll(".color-button, toolbarbutton")] : [el]).filter(el => !["toolbarseparator", "spacer"].includes(el.localName));
    if (format.length) {
      if (menu.children.length) {
        menu.append(doc.createXULElement("menuseparator"));
      }
      menu.append(...format.map(entry));
    }
    (doc.querySelector("popupset") || root).append(menu);
    more.setAttribute("open", "true");
    menu.addEventListener("popuphidden", event => {
      if (event.target == menu) {
        more.removeAttribute("open");
        menu.remove();
      }
    });
    menu.openPopup(more, "after_end", 0, 2, false, false);
  });
  // nach Thunderbirds bzw. watchComposeToolbar Umschaltung im nächsten Bild messen
  let frame = 0;
  const later = () => {
    frame ||= win.requestAnimationFrame(() => {
      frame = 0;
      update();
    });
  };
  const ro = new win.ResizeObserver(later);
  ro.observe(tb);
  if (fmt) {
    ro.observe(fmt);
  }
  const mo = new win.MutationObserver(later);
  // (ein Aufruf: ein zweites observe() auf demselben Element ersetzt die Angaben des ersten)
  mo.observe(tb, { attributes: true, attributeFilter: ["mc-icons-only"], childList: true });
  mo.observe(root, { attributes: true, attributeFilter: ["mc-format-hidden", "sizemode", "mc-compose-titlebar"] });
  later();
  return () => {
    ro.disconnect();
    mo.disconnect();
    if (frame) {
      win.cancelAnimationFrame(frame);
    }
    unsqueeze(tb);
    unsqueeze(fmt);
    tb.removeAttribute("mc-narrow");
    doc.getElementById("mcComposeOverflowMenu")?.remove();
    more.remove();
  };
}

// Schriftfolge der Systemschrift im Verfassen-Fenster (compose-font.css), so wie Thunderbird sie als Schrift an der
// Schreibmarke meldet: ohne Anführungszeichen, Groß- und Kleinschreibung und Leerraum nach Kommas egal
const COMPOSE_FONT_STACK = "-apple-system,blinkmacsystemfont,segoe ui,system-ui,sans-serif";
function isComposeSystemFont(state) {
  return String(state || "").replace(/"/g, "").toLowerCase().replace(/,\s+/g, ",").trim() == COMPOSE_FONT_STACK;
}

// Schriftmenü der Formatleiste: ab 162 meldet Thunderbird auch die Schrift aus dem Stilblatt. Ohne gewählte Schrift
// bleibt dort „Variable Width“ stehen statt „-apple-system, … (not installed)“ (zu breit für schmale Fenster)
function hookComposeFontMenu(win, cleanups) {
  const doc = win.document;
  const orig = win.onFontFaceChange;
  if (typeof orig != "function") {
    return;
  }
  const own = Object.getOwnPropertyDescriptor(win, "onFontFaceChange");
  const update = function (...args) {
    const menu = doc.getElementById("FontFaceSelect");
    if (menu && isComposeSystemFont(doc.getElementById("cmd_fontFace")?.getAttribute("state"))) {
      menu.selectedIndex = 0;
      return undefined;
    }
    return orig.apply(this, args);
  };
  win.onFontFaceChange = update;
  // vor dem Einhängen schon angelegter Eintrag
  const menu = doc.getElementById("FontFaceSelect");
  for (const item of [...(menu?.menupopup?.querySelectorAll('menuitem[used="true"]') || [])]) {
    if (isComposeSystemFont(item.getAttribute("value"))) {
      item.remove();
    }
  }
  if (isComposeSystemFont(doc.getElementById("cmd_fontFace")?.getAttribute("state"))) {
    update();
  }
  cleanups?.add(() => {
    if (win.onFontFaceChange == update) {
      if (own) {
        Object.defineProperty(win, "onFontFaceChange", own);
      } else {
        delete win.onFontFaceChange;
      }
    }
  });
}

function hookComposeOverflow(win, cleanups) {
  const tb = win.document.getElementById("composeToolbar2");
  if (!tb || win.document.getElementById("mcComposeOverflow")) {
    return;
  }
  cleanups?.add(composeOverflow(win, tb));
}

// Kopfzeilen beim Verfassen wie beim Mac (Variante B, Maintainer 21.11.2026:
// „cc und bcc … hier bitte ebenfalls die formulare von apple mail übernehmen“,
// „bei apple mail ist das bcc feld per default ausgeblendet und kann via menü
// view -> BCC Address Field eingeblendet werden“, „variante B“): Cc steht immer
// als eigene Zeile unter To; Bcc, Reply-To, Newsgroup und Followup-To schaltet
// das Menü View als Häkchen-Punkte ein und aus (statt der Knöpfe Cc, Bcc und
// „…“ rechts in der To-Zeile, die CSS ausblendet). Eine eingeschaltete Zeile
// bleibt für die nächsten Mails eingeschaltet. Zeilen mit Empfängern (Antwort,
// Entwurf, Vorlage) zeigt Thunderbird wie bisher von selbst
const COMPOSE_ROW_PREF = "extensions.mailcards.composeRow.";
const COMPOSE_ROWS = [
  ["addressRowBcc", "bcc", "Bcc Address Field"],
  ["addressRowReply", "replyTo", "Reply-To Address Field"],
  ["addressRowNewsgroups", "newsgroups", "Newsgroup Address Field"],
  ["addressRowFollowup", "followupTo", "Followup-To Address Field"],
];

function hookComposeRows(win, cleanups) {
  const doc = win.document;
  const cc = doc.getElementById("addressRowCc");
  const popup = doc.getElementById("menu_View_Popup");
  if (!cc || !popup || popup.__mcRows || typeof win.addressRowSetVisibility != "function") {
    return;
  }
  popup.__mcRows = true;
  const rows = COMPOSE_ROWS.map(([id, key, label]) => ({ row: doc.getElementById(id), pref: COMPOSE_ROW_PREF + key, label })).filter(r => r.row);
  const wanted = r => Services.prefs.getBoolPref(r.pref, false);
  // Cc und eingeschaltete Zeilen bleiben stehen, auch wenn Thunderbird sie
  // leer ausblendet (letzter Empfänger entfernt, Rücktaste im leeren Feld);
  // nur das Menü und das × blenden aus (closing). Während des Sendens sperrt
  // Thunderbird das Einblenden, dann bleibt es beim Stand
  const keep = [{ row: cc, always: true }, ...rows];
  const restore = () => {
    for (const r of keep) {
      if (r.row.classList.contains("hidden") && !r.closing && (r.always || wanted(r))) {
        win.addressRowSetVisibility(r.row, true);
      }
    }
  };
  const observer = new win.MutationObserver(restore);
  for (const r of keep) {
    observer.observe(r.row, { attributes: true, attributeFilter: ["class"] });
  }
  restore();
  const closeRow = async r => {
    r.closing = true;
    try {
      // wie Thunderbirds ×: bei eingetragenen Empfängern erst nachfragen
      await win.hideAddressRowFromWithin(r.row);
      if (r.row.classList.contains("hidden")) {
        Services.prefs.setBoolPref(r.pref, false);
      }
    } finally {
      r.closing = false;
    }
  };
  // Menü View: Thunderbirds „To Field“, „Cc Field“, „Bcc Field“ (nur Einblenden
  // und Fokus; die Tastenkürzel bleiben) weichen den Häkchen-Punkten
  const before = doc.getElementById("viewMenuBeforeAddressSidebarSeparator");
  const tbItems = ["menu_showToField", "menu_showCcField", "menu_showBccField"].map(id => doc.getElementById(id)).filter(Boolean);
  for (const item of tbItems) {
    item.hidden = true;
  }
  const items = rows.map(r => {
    const item = doc.createXULElement("menuitem");
    item.id = `mcShow-${r.row.id}`;
    item.setAttribute("type", "checkbox");
    item.setAttribute("label", tr(r.label));
    item.addEventListener("command", () => {
      if (!r.row.classList.contains("hidden")) {
        closeRow(r);
      } else {
        win.showAndFocusAddressRow(r.row.id);
        Services.prefs.setBoolPref(r.pref, !r.row.classList.contains("hidden"));
      }
    });
    popup.insertBefore(item, before);
    return { item, ...r };
  });
  const onShowing = event => {
    if (event.target != popup) {
      return;
    }
    for (const { item, row } of items) {
      // (Attribut da = Häkchen, auch bei „false“ – darum aus ganz entfernen)
      if (!row.classList.contains("hidden")) {
        item.setAttribute("checked", "true");
      } else {
        item.removeAttribute("checked");
      }
      const tbItem = doc.getElementById(row.dataset.showSelfMenuitem);
      item.disabled = !!tbItem?.hasAttribute("disabled");
    }
    const bccKey = doc.getElementById("menu_showBccField")?.getAttribute("acceltext");
    if (bccKey) {
      items[0]?.item.setAttribute("acceltext", bccKey);
    }
  };
  popup.addEventListener("popupshowing", onShowing);
  // × am Ende einer solchen Zeile: statt Thunderbirds Ausblenden dasselbe wie
  // im Menü, die Zeile bleibt auch für die nächsten Mails aus. Am Cc gibt es
  // kein × (CSS)
  const onRemove = event => {
    const r = rows.find(x => x.row.contains(event.target));
    if (r && event.target.closest?.(".remove-field-button")) {
      event.stopPropagation();
      event.preventDefault();
      closeRow(r);
    }
  };
  doc.addEventListener("click", onRemove, true);
  cleanups?.add(() => {
    observer.disconnect();
    popup.removeEventListener("popupshowing", onShowing);
    doc.removeEventListener("click", onRemove, true);
    for (const { item } of items) {
      item.remove();
    }
    for (const item of tbItems) {
      item.hidden = false;
    }
    delete popup.__mcRows;
  });
}

// Adressbuch: Regel für doppelte Kontakte (Zusammenführen in der Liste, Anzahl
// unten in der Seitenleiste und Mitlöschen). Immer nötig ist derselbe angezeigte
// Name. Haben beide eine E-Mail oder Nummer, ist es derselbe Mensch nur mit
// irgendeiner gemeinsamen E-Mail oder Nummer. Hat mindestens einer weder noch,
// dürfen sich Firma, Geburtstag und Anschrift nicht widersprechen (fehlt eine
// Angabe, ist das kein Widerspruch). Zwei verschiedene Personen gleichen Namens
// dürfen nie zusammenfallen: die zweite wäre unsichtbar und würde beim Löschen
// der ersten mitgelöscht.
// Telefonnummer zum Vergleich: nur Ziffern; ab 8 Ziffern zählen die letzten 8
// (+43 660 …, 0043 660 … und 0660 … sind gleich), kürzere nur ganz gleich
function phoneKey(text) {
  const digits = String(text || "").replace(/\D/g, "");
  return digits.length < 3 ? "" : digits.length > 8 ? digits.slice(-8) : digits;
}
// Geburtstag zum Vergleich: „1980|0501“, ohne Jahr „--|0501“ (Apple speichert ihn
// als 1604 bzw. nennt das Jahr in omit), Unlesbares als Text
function birthdayKey(text, omit = "") {
  const value = String(text || "").trim();
  const m = /^(?:(\d{4})|--)-?(\d{2})-?(\d{2})/.exec(value);
  if (!m) {
    return value.toLowerCase();
  }
  return `${m[1] && m[1] != omit && Number(m[1]) > 1604 ? m[1] : "--"}|${m[2]}${m[3]}`;
}
// Einträge: { name, emails, phones, org, bday, addresses } (addresses: Listen
// gleich geordneter Teile; alles außer name darf ein Getter sein und fehlen)
function contactReachable(e) {
  return !!(e.emails?.length || e.phones?.length);
}
function contactsShareReach(a, b) {
  return (a.emails || []).some(x => b.emails?.includes(x)) || (a.phones || []).some(x => b.phones?.includes(x));
}
function contactFactsFit(a, b) {
  if (a.org && b.org && a.org != b.org) {
    return false;
  }
  if (a.bday && b.bday && a.bday != b.bday &&
    !((a.bday.startsWith("--|") || b.bday.startsWith("--|")) && a.bday.slice(-5) == b.bday.slice(-5))) {
    return false;
  }
  const mine = a.addresses || [], other = b.addresses || [];
  return !mine.length || !other.length ||
    mine.some(x => other.some(y => x.every((part, i) => !part || !y[i] || part == y[i])));
}
function sameContact(a, b) {
  if (!a?.name || a.name != b?.name) {
    return false;
  }
  return contactReachable(a) && contactReachable(b) ? contactsShareReach(a, b) : contactFactsFit(a, b);
}
// Teilt Kontakte in Gruppen desselben Menschen (Liste von Index-Listen in der
// Reihenfolge der Eingabe; null-Einträge stehen allein). Das Ergebnis hängt nicht
// von der Reihenfolge ab, und in einer Gruppe passt jeder zu jedem (keine Ketten:
// Kontakte ohne gemeinsame E-Mail oder Nummer landen nie über einen dritten in
// derselben Gruppe). Zusammen kommen deshalb nur Kontakte mit genau denselben
// Nachbarn; ein Bindeglied zwischen zwei Personen bleibt allein. Kontakte ohne
// E-Mail und Nummer kommen erst danach dazu, wenn sie zu höchstens einer Person passen.
function contactClusters(entries) {
  const clusters = [];
  const byName = new Map();
  entries.forEach((e, i) => {
    if (!e?.name) {
      clusters.push([i]);
      return;
    }
    const list = byName.get(e.name) || [];
    byName.set(e.name, list);
    list.push(i);
  });
  for (const list of byName.values()) {
    clusters.push(...(list.length > 1 ? sameNameClusters(entries, list) : [list]));
  }
  return clusters.map(g => g.sort((x, y) => x - y)).sort((x, y) => x[0] - y[0]);
}
function sameNameClusters(entries, list) {
  // gleiche Angaben zuerst zusammenfassen (hält viele Kontakte gleichen Namens schnell)
  const collect = (items, keyOf) => {
    const map = new Map();
    for (const i of items) {
      const key = keyOf(entries[i]);
      map.has(key) ? map.get(key).push(i) : map.set(key, [i]);
    }
    return [...map.values()];
  };
  const joinBy = (nodes, keyOf) => {
    const map = new Map();
    nodes.forEach((node, n) => {
      const key = keyOf(n);
      map.has(key) ? map.get(key).push(...node) : map.set(key, [...node]);
    });
    return [...map.values()];
  };
  const sorted = set => [...set].sort((x, y) => x - y).join();
  const reach = e => [...new Set([...(e.emails || []).map(x => "@" + x), ...(e.phones || []).map(x => "#" + x)])].sort();

  // 1. Kontakte mit E-Mail oder Nummer
  const nodes = collect(list.filter(i => contactReachable(entries[i])), e => JSON.stringify(reach(e)));
  const byValue = new Map();
  nodes.forEach((node, n) => {
    for (const value of reach(entries[node[0]])) {
      byValue.has(value) ? byValue.get(value).push(n) : byValue.set(value, [n]);
    }
  });
  const persons = joinBy(nodes, n => {
    const near = new Set([n]);
    for (const value of reach(entries[nodes[n][0]])) {
      byValue.get(value).forEach(m => near.add(m));
    }
    return sorted(near);
  });

  // 2. Kontakte mit keinem von beiden
  const bare = collect(list.filter(i => !contactReachable(entries[i])),
    e => JSON.stringify([e.org || "", e.bday || "", e.addresses || []]));
  if (!bare.length) {
    return persons;
  }
  const fits = (n, m) => n == m || contactFactsFit(entries[bare[n][0]], entries[bare[m][0]]);
  const joined = new Map();
  const alone = [];
  bare.forEach((node, n) => {
    const near = bare.map((_, m) => m).filter(m => fits(n, m));
    const hits = persons.filter(p => p.every(i => contactFactsFit(entries[node[0]], entries[i])));
    const clear = hits.length < 2 && near.every(m => near.every(o => m < o || fits(m, o)) &&
      (!hits.length || hits[0].every(i => contactFactsFit(entries[bare[m][0]], entries[i]))));
    if (!clear) {
      alone.push(...node.map(i => [i]));
      return;
    }
    // eindeutig: alle, die zueinander passen, sind einer; die Person kommt dazu, wenn auch zu ihr nur diese passen
    const key = sorted(near);
    if (!joined.has(key)) {
      const person = hits[0];
      const others = person && bare.some((other, m) => !near.includes(m) &&
        person.every(i => contactFactsFit(entries[other[0]], entries[i])));
      joined.set(key, { person: others ? null : person, items: [] });
    }
    joined.get(key).items.push(...node);
  });
  const extra = [...joined.values()];
  return persons.map(p => [...p, ...extra.filter(x => x.person == p).flatMap(x => x.items)])
    .concat(extra.filter(x => !x.person).map(x => x.items), alone);
}
// Welche Fassung eines doppelten Kontakts stehen bleibt: Einträge { writable, score };
// ein beschreibbarer hat Vorrang (nur er lässt sich bearbeiten und löschen), unter
// gleichen entscheidet die höhere Feldzahl, bei Gleichstand der erste. Gibt den Index zurück
function bestContact(items) {
  let best = 0;
  for (let i = 1; i < items.length; i++) {
    const a = items[i], b = items[best];
    if (!!a.writable != !!b.writable ? a.writable : a.score > b.score) {
      best = i;
    }
  }
  return best;
}

// Kontakte am ⊕ der Empfängerzeile (Board „Kontakte auswählen in einem
// schwebenden Fenster“, Maintainer 3.12.2026 auf die Empfehlung A: „ja“): ein
// schwebendes Fenster wie das des Mac statt der Tabelle in der Seitenleiste.
// Reine Logik für die rechte Spalte: Suche über Name und Adressen, Sortierung
// nach Namen, Gruppen nach dem Anfangsbuchstaben (Umlaute beim Grundbuchstaben,
// Ziffern und Zeichen unter „#“ am Ende), derselbe Eintrag aus zwei
// Adressbüchern nur einmal, ein namenloser Doppel weicht dem mit Namen; zwei Namen zur selben Adresse bleiben beide. Einträge:
// { name, email, emails: [], … } – email leer heißt nicht wählbar
function contactPickerGroups(entries, query = "", locale = undefined) {
  const q = String(query || "").trim().toLowerCase();
  const hit = e => !q || e.name.toLowerCase().includes(q) || (e.emails || [e.email]).some(a => a && a.toLowerCase().includes(q));
  const seen = new Set();
  let list = [];
  const has = text => !!text && text.toLowerCase().includes(q);
  for (let e of entries) {
    if (!hit(e)) {
      continue;
    }
    // über eine weitere Adresse gefunden (weder Name noch Hauptadresse passen): diese gilt beim Wählen
    if (q && !has(e.name) && !has(e.email)) {
      e = { ...e, email: e.emails.find(has) };
    }
    // zwei Kontakte mit verschiedenen Namen und derselben Adresse bleiben beide stehen
    const key = e.email ? "@" + e.email.toLowerCase() + "|" + e.name.toLowerCase() : "#" + e.name.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      list.push(e);
    }
  }
  // ohne eigenen Namen (nur die Adresse) weicht jedem Eintrag mit Namen und derselben Adresse
  const named = new Set(list.filter(e => e.email && e.name.toLowerCase() != e.email.toLowerCase()).map(e => e.email.toLowerCase()));
  list = list.filter(e => !e.email || e.name.toLowerCase() != e.email.toLowerCase() || !named.has(e.email.toLowerCase()));
  const letter = e => {
    const c = e.name.normalize("NFD").replace(/[̀-ͯ]/g, "").charAt(0).toUpperCase();
    return /\p{L}/u.test(c) ? c : "#";
  };
  list.sort((a, b) => {
    const la = letter(a), lb = letter(b);
    if ((la == "#") != (lb == "#")) {
      return la == "#" ? 1 : -1;
    }
    return a.name.localeCompare(b.name, locale, { sensitivity: "base" }) || (a.email || "").localeCompare(b.email || "");
  });
  const groups = [];
  for (const e of list) {
    const l = letter(e);
    if (groups.at(-1)?.letter != l) {
      groups.push({ letter: l, items: [] });
    }
    groups.at(-1).items.push(e);
  }
  return groups;
}

// Karte des Adressbuchs als Eintrag der Kontaktauswahl
function contactPickerEntry(card) {
  let emails = [];
  try {
    emails = card.emailAddresses || [];
  } catch {} // gewollt: ältere Karten ohne Liste, die Hauptadresse genügt
  const email = card.primaryEmail || emails[0] || "";
  const name = card.displayName || [card.firstName, card.lastName].filter(Boolean).join(" ").trim() || email ||
    card.getProperty?.("Company", "") || "";
  return { name, email, emails: emails.length ? emails : [email].filter(Boolean) };
}

// Text für die Empfängerzeile: „Name <Adresse>“, aber nur, wenn Thunderbird ihn beim Einsetzen und beim Senden wieder als
// genau diese eine Adresse liest. Ein Name wie „alt@firma.at, Chef“ ergab sonst zwei Empfänger, „Team: A; B“ wird beim
// Lesen zur Gruppe – dann nur die Adresse
function contactPickerAddress(e, parser) {
  if (!e.name || e.name == e.email) {
    return e.email;
  }
  const only = list => list.length == 1 && list[0].email == e.email;
  try {
    const full = parser.makeMimeAddress(e.name, e.email);
    const shown = parser.makeFromDisplayAddress(full);
    return only(shown) && only(parser.parseDecodedHeader(shown[0].toString())) ? full : e.email;
  } catch {
    return e.email; // gewollt: Name nicht lesbar, die Adresse genügt
  }
}

const CONTACT_PICKER_ROWS = ["addressRowTo", "addressRowCc", "addressRowBcc", "addressRowReply"];

// ⊕ rechts in der Empfängerzeile mit dem Cursor (nur dort, nicht beim bloßen
// Überfahren), öffnet das schwebende Fenster unter der Zeile; der Knopf
// „Contacts“ der Symbolleiste öffnet dasselbe Fenster für die Zeile mit dem
// Cursor bzw. To. Die alte Seitenleiste bleibt über View > Contacts Sidebar
// und F9 erreichbar (G2). Esc, ein zweiter Klick auf ⊕ oder den Knopf und ein
// Klick daneben schließen; ein Klick daneben löst sonst nichts aus (Senden
// sendet nicht), nur ein Klick in den Mailtext oder ein anderes Feld setzt
// dort den Cursor
function hookComposeContactPicker(win, cleanups) {
  const doc = win.document;
  const HTML = "http://www.w3.org/1999/xhtml";
  const rows = CONTACT_PICKER_ROWS.map(id => doc.getElementById(id)).filter(Boolean);
  if (!rows.length || doc.getElementById("mcContactPicker") || typeof win.addressRowAddRecipientsArray != "function") {
    return;
  }
  const el = (tag, cls, text) => {
    const e = doc.createElementNS(HTML, tag);
    if (cls) {
      e.className = cls;
    }
    if (text) {
      e.textContent = text;
    }
    return e;
  };
  // ⊕ je Zeile (nicht mit Tab erreichbar: To → Cc → Subject bleibt)
  const pluses = rows.map(row => {
    const plus = el("button", "mc-cp-plus");
    plus.type = "button";
    plus.tabIndex = -1;
    plus.title = tr("Add from Contacts");
    plus.setAttribute("aria-label", tr("Add from Contacts"));
    plus.append(el("img"));
    plus.firstChild.src = "resource://mailcards/icons/circle-add-20.svg";
    plus.firstChild.alt = "";
    const box = row.querySelector(":scope > .address-container");
    (box?.nextSibling ? row.insertBefore(plus, box.nextSibling) : row.append(plus));
    // Fokus bleibt im Feld, sonst wäre die Zeile beim Loslassen schon „ohne Cursor“
    plus.addEventListener("mousedown", event => event.preventDefault());
    plus.addEventListener("click", () => toggle(row));
    return plus;
  });

  const panel = doc.createXULElement("panel");
  panel.id = "mcContactPicker";
  panel.setAttribute("type", "arrow");
  panel.setAttribute("consumeoutsideclicks", "false");
  panel.setAttribute("noautofocus", "true");
  const root = el("div", "mc-cp");
  const books = el("div", "mc-cp-books");
  books.setAttribute("role", "listbox");
  const main = el("div", "mc-cp-main");
  const searchBox = el("div", "mc-cp-search");
  const search = el("input");
  search.type = "search";
  search.placeholder = tr("Search");
  searchBox.append(el("span", "mc-cp-lupe"), search);
  const list = el("div", "mc-cp-list");
  list.setAttribute("role", "listbox");
  main.append(searchBox, list);
  root.append(books, main);
  panel.append(root);
  (doc.getElementById("mainPopupSet") || doc.documentElement).append(panel);

  // rolledAt: Zeitpunkt, zu dem ein Klick daneben das Fenster geschlossen hat
  // (macOS schließt es, bevor der Klick ankommt); swallowedAt: letzter
  // verschluckter Klick
  const state = { row: null, source: "all", reason: "", rolledAt: -1e9, swallowedAt: -1e9, swallow: false, items: [], sel: -1 };
  const now = () => win.performance.now();
  const justRolled = () => now() - state.rolledAt < 300;
  const locale = (() => {
    try {
      return Services.locale.appLocaleAsBCP47;
    } catch {
      return undefined; // gewollt: Sortierung der Umgebung
    }
  })();
  const directories = () => {
    try {
      return MailServices.ab.directories.filter(d => !d.isRemote);
    } catch {
      return [];
    }
  };
  const cardsOf = dir => {
    try {
      return dir.childCards.filter(c => !c.isMailList);
    } catch {
      return [];
    }
  };
  const entriesFor = key => {
    if (key == "all") {
      return directories().flatMap(cardsOf).map(contactPickerEntry);
    }
    const [kind, uri] = [key.slice(0, 1), key.slice(2)];
    const dir = MailServices.ab.getDirectory(uri);
    return dir ? (kind == "b" || kind == "l" ? cardsOf(dir) : []).map(contactPickerEntry) : [];
  };
  // Adressbuch wählen; die gewählte Zeile ist die Tab-Station der Spalte (Pfeile wechseln, Eingabetaste zurück in die Suche)
  const chooseBook = (it, toSearch) => {
    state.source = it.dataset.key;
    for (const b of books.querySelectorAll(".mc-cp-book")) {
      b.toggleAttribute("selected", b == it);
      b.setAttribute("aria-selected", String(b == it));
      b.tabIndex = b == it ? 0 : -1;
    }
    render();
    (toSearch ? search : it).focus();
  };
  const bookItem = (key, label) => {
    const it = el("div", "mc-cp-book", label);
    it.dataset.key = key;
    it.setAttribute("role", "option");
    it.toggleAttribute("selected", key == state.source);
    it.setAttribute("aria-selected", String(key == state.source));
    it.tabIndex = key == state.source ? 0 : -1;
    it.addEventListener("click", () => chooseBook(it, true));
    return it;
  };
  const fillBooks = () => {
    const out = [bookItem("all", tr("All Contacts"))];
    for (const dir of directories()) {
      out.push(el("div", "mc-cp-group", dir.dirName));
      // („All Contacts“ des Adressbuchs „Contacts“ hieße wie die oberste Zeile: dann nur sein Name)
      const all = tr("All {name}", { name: dir.dirName });
      out.push(bookItem("b:" + dir.URI, all.toLowerCase() == tr("All Contacts").toLowerCase() ? dir.dirName : all));
      let lists = [];
      try {
        lists = dir.childNodes || [];
      } catch {} // gewollt: Adressbuch ohne Listen
      for (const l of [...lists].sort((a, b) => a.dirName.localeCompare(b.dirName, locale))) {
        out.push(bookItem("l:" + l.URI, l.dirName));
      }
    }
    if (!out.some(b => b.dataset.key == state.source)) {
      state.source = "all";
      out[0].toggleAttribute("selected", true);
      out[0].setAttribute("aria-selected", "true");
      out[0].tabIndex = 0;
    }
    books.replaceChildren(...out);
  };
  const select = i => {
    state.sel = i;
    state.items.forEach((it, k) => it.toggleAttribute("selected", k == i));
    state.items[i]?.scrollIntoView({ block: "nearest" });
  };
  const render = () => {
    const groups = contactPickerGroups(entriesFor(state.source), search.value, locale);
    const out = [];
    state.items = [];
    for (const g of groups) {
      out.push(el("div", "mc-cp-letter", g.letter));
      for (const e of g.items) {
        const it = el("div", "mc-cp-name", e.name);
        it.setAttribute("role", "option");
        if (e.email) {
          it.title = e.email;
          const k = state.items.length;
          it.addEventListener("mousemove", () => state.sel != k && select(k));
          it.addEventListener("click", () => pick(e));
          it.__mcEntry = e;
          state.items.push(it);
        } else {
          it.setAttribute("aria-disabled", "true");
        }
        out.push(it);
      }
    }
    if (!groups.length) {
      out.push(el("div", "mc-cp-empty", tr(search.value.trim() ? "No Results" : "No Contacts")));
    }
    list.replaceChildren(...out);
    list.scrollTop = 0;
    state.sel = -1;
  };
  const inputOf = row => row?.querySelector("input.address-row-input");
  const close = reason => {
    if (panel.state == "open" || panel.state == "showing") {
      state.reason = reason;
      panel.hidePopup();
    }
  };
  const pick = e => {
    const row = state.row;
    // (ein Kontakt je Öffnen: der zweite Klick eines Doppelklicks setzte ihn sonst doppelt ein)
    if (!row || !e?.email || state.reason || (panel.state != "open" && panel.state != "showing")) {
      return;
    }
    const address = contactPickerAddress(e, MailServices.headerParser);
    close("pick");
    win.addressRowAddRecipientsArray(row, [address]);
  };
  const open = row => {
    const plus = row.querySelector(":scope > .mc-cp-plus");
    if (!plus || row.classList.contains("hidden")) {
      return;
    }
    state.row = row;
    state.reason = "";
    search.value = "";
    fillBooks();
    render();
    row.setAttribute("mc-cp-open", "true");
    const gap = row.getBoundingClientRect().bottom - plus.getBoundingClientRect().bottom + 6;
    panel.openPopup(plus, "after_end", 0, gap);
  };
  function toggle(row) {
    // (gleich nach dem Schließen durch denselben Klick nicht wieder öffnen)
    if (panel.state != "closed") {
      close("toggle");
    } else if (!justRolled()) {
      open(row);
    }
  }
  panel.addEventListener("popupshown", event => {
    if (event.target == panel) {
      search.focus();
    }
  });
  panel.addEventListener("popuphiding", event => {
    if (event.target == panel && !state.reason) {
      state.rolledAt = now();
    }
  });
  panel.addEventListener("popuphidden", event => {
    if (event.target != panel) {
      return;
    }
    const row = state.row;
    row?.removeAttribute("mc-cp-open");
    search.value = "";
    // Cursor zurück in die Zeile (Esc, Auswahl, zweiter Klick, Klick auf einen
    // Knopf); ein Klick in den Mailtext oder ein Feld behält seinen Cursor
    if (state.reason && state.reason != "field") {
      inputOf(row)?.focus();
    }
    state.reason = "";
  });
  const onKey = event => {
    // (Eingabemethode offen, z. B. Japanisch: Enter und Esc gehören ihr)
    if (event.isComposing) {
      return;
    }
    if (event.key == "Escape") {
      event.preventDefault();
      event.stopPropagation();
      close("esc");
    } else if (event.target.closest?.(".mc-cp-book") && (event.key == "ArrowDown" || event.key == "ArrowUp")) {
      // Fokus in der Adressbuch-Spalte: Pfeile wechseln das Adressbuch (nicht die Trefferliste)
      event.preventDefault();
      const all = [...books.querySelectorAll(".mc-cp-book")];
      const to = all[all.indexOf(event.target.closest(".mc-cp-book")) + (event.key == "ArrowDown" ? 1 : -1)];
      if (to) {
        chooseBook(to, false);
      }
    } else if (event.target.closest?.(".mc-cp-book") && event.key == "Enter") {
      event.preventDefault();
      search.focus(); // zurück ins Suchfeld, die Treffer des Adressbuchs stehen schon da
    } else if (event.key == "ArrowDown" || event.key == "ArrowUp") {
      event.preventDefault();
      if (state.items.length) {
        const d = event.key == "ArrowDown" ? 1 : -1;
        select(state.sel < 0 ? (d > 0 ? 0 : state.items.length - 1) : Math.max(0, Math.min(state.items.length - 1, state.sel + d)));
      }
    } else if (event.key == "Enter") {
      event.preventDefault();
      const i = state.sel >= 0 ? state.sel : (search.value.trim() && state.items.length ? 0 : -1);
      if (i >= 0) {
        pick(state.items[i].__mcEntry);
      }
    }
  };
  panel.addEventListener("keydown", onKey);
  search.addEventListener("input", () => render());

  // Klick neben das Fenster: schließt es; außer in einem Textfeld löst er
  // nichts weiter aus (auch nicht der Klick, der ein schon geschlossenes
  // Fenster eben zugemacht hat)
  const textTarget = t => !!t?.closest?.("input:not([type=button], [type=checkbox], [type=radio]), textarea, #messageEditor, .address-container, #msgSubject");
  const onDown = event => {
    if (event.button != 0) {
      return;
    }
    state.swallow = false;
    const t = event.composedTarget || event.target;
    if (panel.contains(t)) {
      return;
    }
    if (panel.state != "open" && panel.state != "showing" && !justRolled()) {
      return;
    }
    const field = textTarget(t) && !t.closest?.(".mc-cp-plus");
    if (panel.state == "open" || panel.state == "showing") {
      close(field ? "field" : "outside");
    }
    if (!field) {
      event.preventDefault();
      event.stopPropagation();
      // (auch der folgende Klick auf ⊕ oder den Knopf schließt nur)
      state.swallow = true;
    }
  };
  const onUpClick = event => {
    if (!state.swallow) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    if (event.type == "click") {
      state.swallow = false;
      state.swallowedAt = now();
    }
  };
  // Knopf „Contacts“ der Symbolleiste: Fenster statt Seitenleiste
  const onCommand = event => {
    // (Befehl aus dem verschluckten Klick, z. B. Senden: nicht ausführen)
    if (state.swallow || now() - state.swallowedAt < 300) {
      event.preventDefault();
      event.stopPropagation();
      return;
    }
    if (event.target?.id != "button-contacts") {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    if (panel.state != "closed" || justRolled()) {
      close("toggle");
      return;
    }
    const focused = doc.activeElement?.closest?.(".address-row");
    const row = rows.find(r => r == focused && !r.classList.contains("hidden")) || rows[0];
    open(row);
  };
  win.addEventListener("mousedown", onDown, true);
  win.addEventListener("mouseup", onUpClick, true);
  win.addEventListener("click", onUpClick, true);
  win.addEventListener("command", onCommand, true);
  cleanups?.add(() => {
    win.removeEventListener("mousedown", onDown, true);
    win.removeEventListener("mouseup", onUpClick, true);
    win.removeEventListener("click", onUpClick, true);
    win.removeEventListener("command", onCommand, true);
    for (const plus of pluses) {
      plus.remove();
    }
    for (const row of rows) {
      row.removeAttribute("mc-cp-open");
    }
    panel.remove();
  });
}

// Kontopunkt vor dem Absender (GitHub #74): derselbe Punkt wie in der
// Ordnerliste (8 px, Kontofarbe accountColor) vor dem gewählten Absender und
// vor jeder Adresse im Menü, bei jedem Konto, nicht nur bei einer in
// Thunderbird gesetzten Farbe. --mc-acc an Eintrag und Feld, gezeichnet von
// userChrome.css (Menü) und parts.css (Feld, ::part); Thunderbirds eigener
// 6-px-Punkt weicht ihm. „Lokale Ordner“ bleiben wie in der Ordnerliste ohne
// Punkt, halten aber den Platz frei, damit die Adressen untereinander stehen
function hookComposeIdentityDots(win, cleanups) {
  const doc = win.document;
  const list = doc.getElementById("msgIdentity");
  const popup = doc.getElementById("msgIdentityPopup");
  if (!list || !popup || list.__mcAccDots) {
    return;
  }
  list.__mcAccDots = true;
  const colorFor = key => {
    try {
      const server = MailServices.accounts.getAccount(key)?.incomingServer;
      return server && server.type != "none" ? accountColor(server.prettyName) : "";
    } catch {
      return ""; // gewollt: Konto inzwischen entfernt, Eintrag ohne Punkt
    }
  };
  const set = (el, color) => {
    if (color) {
      if (el.style.getPropertyValue("--mc-acc") != color) {
        el.style.setProperty("--mc-acc", color);
      }
    } else if (el.style.getPropertyValue("--mc-acc")) {
      el.style.removeProperty("--mc-acc");
    }
  };
  const paint = () => {
    let any = false;
    for (const item of popup.querySelectorAll(":scope > menuitem[accountkey]")) {
      const color = colorFor(item.getAttribute("accountkey"));
      set(item, color);
      any ||= !!color;
    }
    list.toggleAttribute("mc-acc-dots", any);
    set(list, colorFor(list.getAttribute("accountkey")));
  };
  // Thunderbird füllt das Menü erst nach dem Laden (und neu bei geänderter
  // Kontofarbe), die Auswahl setzt accountkey am Feld
  const mo = new win.MutationObserver(paint);
  mo.observe(popup, { childList: true });
  mo.observe(list, { attributes: true, attributeFilter: ["accountkey"] });
  paint();
  cleanups?.add(() => {
    mo.disconnect();
    for (const el of [list, ...popup.children]) {
      el.style?.removeProperty("--mc-acc");
    }
    list.removeAttribute("mc-acc-dots");
    delete list.__mcAccDots;
  });
}

// false: noch kein Weiterleitungstext da (später erneut versuchen)
const appleForwardDone = new WeakSet();

// nsIMsgCompType.ForwardInline (New 0, Reply 1, ReplyAll 2, ForwardAsAttachment 3, ForwardInline 4)
const COMPOSE_FORWARD_INLINE = 4;

function appleForwardHeader(win) {
  try {
    // Art des Fensters noch nicht gesetzt: später erneut versuchen
    if (win.gComposeType == null) {
      return false;
    }
    // nur „Weiterleiten im Text“: in Antwort, Entwurf, Vorlage und „Als neu bearbeiten“ bleibt das Zitat unverändert
    if (win.gComposeType != COMPOSE_FORWARD_INLINE) {
      return true;
    }
    const body = win.GetCurrentEditorElement?.()?.contentDocument?.body;
    const box = body?.querySelector(".moz-forward-container");
    if (!box) {
      return false;
    }
    if (box.closest?.("blockquote")) {
      return true;
    }
    if (appleForwardDone.has(box)) {
      return true;
    }
    appleForwardDone.add(box);
    const compose = win.gMsgCompose;
    const wasModified = compose?.bodyModified;
    // Zeile „-------- Forwarded Message --------“: nur die erste Textzeile vor der Kopftabelle (davor stehen
    // höchstens Zeilenumbrüche). Ein wieder geöffneter Entwurf hat sie schon ersetzt; eine spätere Zeile
    // „-----Original Message-----“ im Zitat bleibt dann unverändert
    for (const node of box.childNodes) {
      if (node.nodeType == 1 && node.localName != "br") {
        break;
      }
      if (node.nodeType != 3 || !node.data.trim()) {
        continue;
      }
      if (/^\s*-{3,}.*-{3,}\s*$/.test(node.data)) {
        node.data = tr("Begin forwarded message:");
      }
      break;
    }
    const table = box.querySelector(":scope > table.moz-email-headers-table");
    if (table) {
      const rows = [...table.querySelectorAll("tr")];
      const label = row => row.querySelector("th")?.textContent.replace(/[:\s]+$/, "").trim();
      // Datum in Ortszeit, lang wie Apple („23. October 2026 at 13:21:33 CEST“);
      // die Zeile erkennt man am Inhalt (RFC-Datum), die Beschriftung ist übersetzt
      const dated = rows.filter(row => /\b\d{1,2} \w{3} \d{4} \d{1,2}:\d{2}(:\d{2})? [+-]\d{4}\b/.test(row.querySelector("td")?.textContent));
      // (die erste Zeile ist immer der Betreff: besteht er selbst nur aus so einem Datum, bleibt er)
      if (dated.length > 1 && dated[0] == rows[0]) {
        dated.shift();
      }
      for (const row of dated) {
        const td = row.querySelector("td");
        const date = new Date(td.textContent.trim());
        if (!isNaN(date)) {
          td.textContent = new Intl.DateTimeFormat(regionLocale(), { dateStyle: "long", timeStyle: "long" }).format(date);
        }
      }
      // Absender zuerst wie bei Apple (From, Subject, Date, To)
      const FROM_LABELS = ["From", "Von", "De", "Da"];
      const from = rows.find(r => FROM_LABELS.includes(label(r)));
      if (from && from != rows[0]) {
        rows[0].before(from);
      }
    }
    // nur zurücksetzen, wenn vorher nichts geändert war: wer schon getippt hat,
    // muss beim Schließen weiter „Änderungen speichern?“ bekommen
    if (!wasModified) {
      if (compose) {
        compose.bodyModified = false;
      }
      win.GetCurrentEditor?.()?.resetModificationCount?.();
    }
    return true;
  } catch (e) {
    log("forward header error", String(e).slice(0, 120));
    return true;
  }
}
