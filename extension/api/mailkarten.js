/* halo.spaces – Karten der Mailliste (Teil der Experiment-API mailCards).
 *
 * Methoden von CardEnhancer, ausgelagert aus implementation.js: Aussehen und
 * Absender (decorate, fillSender, fillAvatar), Suche wie Apple Mail
 * (mailSearch, glodaHits …), Markiert-Ordner, Geburtstage (syncBirthdays),
 * Mailkopf (decorateHeader, hookHeaderAvatar …) und Vorschau (requestPreview,
 * flushPreviews …). Sie stehen hier in der Klasse EnhancerMailkarten;
 * implementation.js lädt diese Datei mit loadPart() direkt nach CardEnhancer
 * und hängt die Methoden unverändert an CardEnhancer.prototype an (this ist
 * also weiter der CardEnhancer). Zur Ladezeit nur Namen nutzen, die vorher
 * schon da sind; alles andere erst zur Laufzeit. Reihe „Code: implementation.js
 * in Module zerlegen“ 8/8.
 */

"use strict";

// Erste Zeile der Unterhaltung, zu der Zeile i gehört (Antworten haben eine
// Stufe über 0); -1, wenn die Ansicht die Zeile nicht kennt
function conversationRoot(view, i) {
  try {
    for (let n = 0; i > 0 && n < 10000 && view.getLevel(i) > 0; n++) {
      i--;
    }
    return i;
  } catch {
    return -1; // gewollt: Zeile nicht mehr in der Ansicht
  }
}

// Gemerkte Ergebnisse je Ansicht der Mailliste (Doppelte, neueste Mail einer
// zugeklappten Unterhaltung): fillRow fragt für jede Karte, ohne Merkliste
// liefe jede Karte einer langen Unterhaltung bis zu deren Anfang bzw. durch
// alle ihre Mails. Verworfen, sobald sich Zeilenzahl, Sortierung oder Ansicht
// ändern; memo ist eine WeakMap je Ansicht (null: nichts merken)
const ROW_DUMMY = 0x20000000; // Überschrift einer Gruppe („Grouped by Sort“)
function rowMemoFor(memo, view) {
  if (!memo || !view) {
    return null;
  }
  let key;
  try {
    key = `${view.rowCount}|${view.sortType}|${view.sortOrder}|${view.viewFlags}`;
  } catch {
    return null; // gewollt: Ansicht im Abbau, dann ohne Merkliste
  }
  let m = memo.get(view);
  if (!m || m.key !== key || m.segs.size > 20000 || m.latest.size > 20000) {
    m = { key, segs: new Map(), latest: new Map() };
    memo.set(view, m);
  }
  return m;
}

// Abschnitt einer Unterhaltung um Zeile i: von ihrem Anfang (Ebene 0; nach
// einer Gruppenüberschrift die Zeile danach) bis vor die nächste Ebene 0 bzw.
// Überschrift, mit den Message-IDs aller Zeilen; einmal gelesen gilt er für
// jede seiner Zeilen. null: zu lang, dann ohne Merkliste
function conversationSegment(view, i, m) {
  const known = m.segs.get(i);
  if (known) {
    return known;
  }
  const dummy = k => !!(view.getFlagsAt(k) & ROW_DUMMY);
  let start = i, root = -1;
  for (;;) {
    if (i - start > 10000) {
      return null;
    }
    if (dummy(start)) {
      start++;
      break;
    }
    if (!view.getLevel(start)) {
      root = start;
      break;
    }
    if (start == 0) {
      break;
    }
    start--;
  }
  let end = i + 1;
  const count = view.rowCount;
  while (end < count && end - start <= 10000 && !dummy(end) && view.getLevel(end) > 0) {
    end++;
  }
  const seg = { start, root, ids: [], byId: new Map() };
  for (let k = start; k < end; k++) {
    const id = view.getMsgHdrAt(k)?.messageId || "";
    seg.ids.push(id);
    if (id) {
      if (!seg.byId.has(id)) {
        seg.byId.set(id, []);
      }
      seg.byId.get(id).push(k);
    }
  }
  for (let k = start; k < end; k++) {
    m.segs.set(k, seg);
  }
  return seg;
}

// Hat die Unterhaltung mit Anfang an Zeile index eigene Mails, die in der Unterhaltung an Zeile before fehlen? Dann ist
// ihr Anfang keine bloße Kopie: ausgeblendet wären zugeklappt auch die Antworten weg. Gilt auf- wie zugeklappt, sonst
// verschwände die Karte beim Aufklappen
function hasOwnReplies(view, index, before) {
  try {
    if (!view.isContainer(index)) {
      return false;
    }
    const ids = i => {
      const thread = view.getThreadContainingIndex(i);
      return Array.from({ length: thread.numChildren }, (_, n) => thread.getChildHdrAt(n)?.messageId || "");
    };
    const known = new Set(ids(before));
    return ids(index).some(id => !id || !known.has(id));
  } catch {
    return false; // gewollt: Unterhaltung nicht lesbar, dann zählt nur die Message-ID
  }
}

// Doppelte ohne Merkliste: in der Konversation rückwärts bis zu ihrem Anfang
// (Ebene 0); eine eigenständige Kopie (Ebene 0) mit dem Anfang der vorigen
// Konversation vergleichen (gleiches Datum, steht direkt davor) – höchstens
// 500 Zeilen
function duplicateScan(view, index, top, id) {
  for (let i = index - 1; i >= 0 && index - i <= 500; i--) {
    try {
      if (view.getFlagsAt(i) & ROW_DUMMY) {
        return false;
      }
      const root = !view.getLevel(i);
      if ((!top || root) && view.getMsgHdrAt(i)?.messageId == id) {
        return !(top && hasOwnReplies(view, index, i));
      }
      if (root) {
        return false;
      }
    } catch {
      return false;
    }
  }
  return false;
}

// Weitere Kopie derselben Mail an Zeile index (gleiches Ergebnis wie
// duplicateScan, aber je Unterhaltung einmal gelesen)
function isDuplicateAt(view, index, memo) {
  let hdr, top;
  try {
    top = !view?.getLevel(index);
    hdr = view.getMsgHdrAt(index);
    if (!hdr?.messageId || index < 1 || view.getFlagsAt(index) & ROW_DUMMY) {
      return false;
    }
  } catch {
    return false;
  }
  const id = hdr.messageId;
  const m = rowMemoFor(memo, view);
  if (!m) {
    return duplicateScan(view, index, top, id);
  }
  try {
    const at = top ? index - 1 : index;
    if (top && view.getFlagsAt(at) & ROW_DUMMY) {
      return false;
    }
    // stimmt die gemerkte Zeile (bzw. der Anfang) nicht mehr, neu lesen
    const valid = seg => seg && (top || seg.ids[index - seg.start] === id) && (seg.root < 0 || view.getMsgHdrAt(seg.root)?.messageId == seg.ids[0]);
    let seg = conversationSegment(view, at, m);
    if (!valid(seg)) {
      m.segs.clear();
      m.latest.clear();
      seg = conversationSegment(view, at, m);
      if (!valid(seg)) {
        return duplicateScan(view, index, top, id);
      }
    }
    if (top) {
      return seg.root >= 0 && index - seg.root <= 500 && seg.ids[0] == id && !hasOwnReplies(view, index, seg.root);
    }
    // letzte frühere Zeile mit derselben Message-ID, höchstens 500 Zeilen zurück
    const earlier = s => {
      let prev = -1;
      for (const k of s.byId.get(id) || []) {
        if (k < index) {
          prev = k;
        }
      }
      return prev;
    };
    let prev = earlier(seg);
    // die gemerkte frühere Kopie an ihrer Zeile nachprüfen (Änderung unterhalb
    // des geladenen Ausschnitts bei gleicher Zeilenzahl), sonst neu lesen
    if (prev >= 0 && view.getMsgHdrAt(prev)?.messageId != id) {
      m.segs.clear();
      m.latest.clear();
      seg = conversationSegment(view, at, m);
      if (!valid(seg)) {
        return duplicateScan(view, index, top, id);
      }
      prev = earlier(seg);
    }
    return prev >= 0 && index - prev <= 500;
  } catch {
    return false;
  }
}

// Neueste Mail der zugeklappten Unterhaltung an Zeile index (hdr: ihre erste
// Mail); gemerkt, solange Zeile und Zahl der Mails gleich bleiben
function latestInThread(view, index, hdr, memo) {
  const thread = view.getThreadContainingIndex(index);
  const n = thread.numChildren;
  const m = rowMemoFor(memo, view);
  const key = hdr.messageId || hdr.messageKey;
  const hit = m?.latest.get(index);
  if (hit && hit.key === key && hit.n === n) {
    return hit.hdr;
  }
  let latest = hdr;
  for (let i = 0; i < n; i++) {
    const child = thread.getChildHdrAt(i);
    if (child && child.date > latest.date) {
      latest = child;
    }
  }
  m?.latest.set(index, { key, n, hdr: latest });
  return latest;
}

// Mail, auf die Antworten, Weiterleiten, „Als neue Nachricht bearbeiten“ und
// „Umleiten“ bei einer zugeklappten Konversation wirken (wie Apple Mail):
// die gewählte bzw. neueste Karte der Leseansicht; hat das Kontextmenü die
// Auswahl auf eine andere Zeile umgelenkt (Rechtsklick auf eine nicht gewählte
// Konversation) oder gibt es keine Karten, die neueste Mail dieser Konversation.
// null: keine zugeklappte Konversation, Thunderbird entscheidet selbst.
// count: gewählte Zeilen, numSelected: gewählte Mails (bei einer zugeklappten
// Konversation alle Mails des Fadens), hdrs: deren Köpfe
function threadCommandTarget({ count, numSelected, overridden, card, hdrs }) {
  if (card && !overridden) {
    return card;
  }
  if (count != 1 || !(numSelected > 1)) {
    return null;
  }
  const newest = (hdrs || []).filter(h => h?.folder && !isDraft(h)).reduce((a, b) => (!a || b.date > a.date ? b : a), null);
  return newest ? { __mcHdr: newest } : null;
}

// Ziel der Mailbefehle (Löschen, Umschalt+Entf, Archivieren, Verschieben, Kopieren,
// Gelesen, Stern …) in der Konversation: die Karte unter dem Zeiger des offenen
// Kontextmenüs, sonst die umrandete Karte; ein Kontextmenü der Liste (auch auf
// einer nicht gewählten Zeile) und der Stapel der Mehrfachauswahl bleiben bei
// Thunderbird. Ist die Zielkarte genau die eine in der Liste gewählte Mail, ebenso
// (Folgemail und Rückgängig wie gewohnt). gesperrt: die umrandete Karte wurde
// eben gelöscht, archiviert bzw. verschoben – bis zur nächsten Wahl wirken die
// Befehle auf gar nichts (sonst träfe ein zweites Entf die Liste). menuGone: das
// offene Kontextmenü wurde über einer Karte geöffnet, die inzwischen verschwunden
// ist (Entwurf neu gespeichert, gesendet, gelöscht) – dann tut kein Befehl etwas,
// denn Thunderbirds Menü hängt an der Auswahl der Liste.
// Ergebnis: Karte, „gesperrt“ oder null (Thunderbird wie bisher)
function cardCommandTarget({ stack, menuOpen, menuCard, menuGone, overridden, selectedCard, gesperrt, listHdrs }) {
  if (menuGone) {
    return "gesperrt";
  }
  if (stack) {
    return null;
  }
  const own = card => {
    const hdrs = listHdrs || [];
    return hdrs.length == 1 && hdrs[0] == card.__mcHdr ? null : card;
  };
  if (menuCard?.__mcHdr?.folder) {
    return own(menuCard);
  }
  if (menuOpen || overridden) {
    return null;
  }
  if (selectedCard?.__mcHdr?.folder) {
    return own(selectedCard);
  }
  return gesperrt ? "gesperrt" : null;
}

// Ergebnis eines Archivierens (MessageArchiver). Ohne Promise (ESR) null: das Ergebnis ist nicht zu erfahren.
// Bis Thunderbird 162 meldet das Promise nur den Aufbau; ob das Kopieren gelang, sagt erst onStopCopy, das Ende
// „oncomplete“ (ab 163 lehnt das Promise selbst ab und beides fehlt)
function archiveResult(archiver, hdrs, succeeded = status => Components.isSuccessCode(status)) {
  let done = null, failed = null;
  if ("oncomplete" in archiver) {
    let fail;
    done = new Promise((resolve, reject) => {
      archiver.oncomplete = resolve;
      fail = reject;
    });
    done.catch(() => {}); // gewollt: der Aufrufer bekommt die Ablehnung über die Kette unten
    const { onStopCopy, continueBatch } = archiver;
    if (typeof onStopCopy == "function") {
      archiver.onStopCopy = function (status) {
        if (!succeeded(status)) {
          failed = status;
        }
        return onStopCopy.call(this, status);
      };
    }
    // (Fehler beim Anlegen eines Jahres- oder Monatsordners: sonst käme nie ein Ende)
    if (typeof continueBatch == "function") {
      archiver.continueBatch = function (...args) {
        const step = continueBatch.apply(this, args);
        step?.catch?.(fail);
        return step;
      };
    }
  }
  let result;
  try {
    result = archiver.archiveMessages(hdrs);
  } catch (e) {
    return Promise.reject(e); // z. B. „läuft schon“ in der ESR
  }
  if (typeof result?.then != "function") {
    return null;
  }
  return result.then(() => done).then(() => {
    if (failed !== null) {
      throw Object.assign(new Error("Archive failed to copy"), { result: failed });
    }
  });
}

// Fluent-Schlüssel der Fehlermeldung wie Thunderbird (mailCommon.js, ab 163)
function archiveErrorId(result, folderMissing) {
  return folderMissing !== undefined && result === folderMissing ? "archive-folder-missing" : "archive-message-error";
}

// Markierter Text in der Mailansicht einer Karte zum Zitieren (Promise), wie Thunderbirds _composeMsgByType;
// null: Einstellung aus oder nicht abfragbar
function cardSelection(view) {
  try {
    const browser = view.getMessagePaneBrowser?.();
    if (!browser || browser.isRemoteBrowser || !Services.prefs.getBoolPref("mailnews.reply_quoting_selection", false)) {
      return null;
    }
    return browser.browsingContext.currentWindowGlobal.getActor("MailMessage").sendQuery("MailMessage:GetSelectionForQuoting");
  } catch (e) {
    debugLog("card selection", String(e).slice(0, 120));
    return null;
  }
}

// Steht die Umleitung der Mailbefehle auf Karten? Nur mit Thunderbirds
// Befehlsverteiler der Mailansicht (commandController mit doCommand und
// isCommandEnabled); sonst darf keine Karte Rahmen oder Kontextmenü-Ziel
// werden, denn Löschen, Archivieren, Verschieben träfen die Auswahl der Liste
function commandRedirectReady(cc) {
  return !!cc && typeof cc.doCommand == "function" && typeof cc.isCommandEnabled == "function";
}

// Abstand der erneuten Prüfung auf einen Posteingang (enableUnifiedOnce): 2 s, dann doppelt so lang bis höchstens 60 s
// (Profil nur mit lokalen Ordnern, RSS oder Newsgruppen: sonst liefe die Abfrage alle 2 s ohne Ende)
function unifiedWait(waits) {
  return Math.min(60000, 2000 * 2 ** waits);
}

// Doppelklick bzw. Eingabetaste auf eine Zeile der Liste (Thunderbird: Öffnen, im Ordner „Entwürfe“ Entwurf
// bearbeiten, bei Vorlagen neue Nachricht aus der Vorlage) gilt der Zeile, nie der umrandeten Karte; target: Ziel
// des Ereignisses. „Edit Draft“ im Rechtsklick-Menü einer Karte bleibt bei der Karte (Ziel ist kein Listenelement)
const LIST_ROW_CMDS = new Set(["cmd_openMessage", "cmd_editDraftMsg", "cmd_newMsgFromTemplate"]);
function listRowCommand(command, target) {
  return LIST_ROW_CMDS.has(command) && !!target?.closest?.("#threadTree");
}

// Mailansicht im vorderen Mail-Tab (bzw. eigenes Fenster, das hat keine Tabs): nur sie richtet die Menüs der
// Menüleiste nach ihrer Karte (sonst zeigte das Schlagwort-Menü die Karte eines Tabs im Hintergrund)
function frontMailView(win) {
  const tabs = win?.top?.document?.getElementById("tabmail");
  return !tabs || tabs.currentAbout3Pane == win;
}

// Mail der Karte, auf die die Mailbefehle dieser Mailansicht gerade wirken; null = Auswahl der Liste.
// Einzige Quelle: mailContext.__mcCardHdr (mailliste.js, hookCardCommands)
function cardHdrOf(mailWin) {
  try {
    return mailWin?.document.getElementById("mailContext")?.__mcCardHdr?.() || null;
  } catch {
    return null; // gewollt: Ansicht schon geschlossen
  }
}

// Mails, deren Stand Rechtsklick-Menü, Menüleiste „Message“ und Stern-Knopf zeigen: die Karte, auf die die
// Befehle wirken, sonst die Auswahl der Liste
function cardStateHdrs(cardHdr, listHdrs) {
  return cardHdr ? [cardHdr] : listHdrs || [];
}

class EnhancerMailkarten {
  // Stylesheet der Kartenansicht samt Höhe der Vorschau
  cardStyle() {
    return CSS +
      `#threadTree tr[is="thread-card"] .mc-preview { -webkit-line-clamp: ${this.previewLines}; min-height: calc(${this.previewLines * 16}px * var(--mt-font-scale, 1)); }` +
      // Antworten einer aufgeklappten Unterhaltung haben keinen Betreff: die
      // Vorschau bekommt dessen Zeile dazu (gleiche Kartenhöhe, Name immer
      // an derselben Stelle)
      (this.previewLines ? `
#threadTree:not([data-show-grouped-by-sort="true"]) tr[is="thread-card"][data-properties~="thread-children"] .mc-preview { -webkit-line-clamp: ${this.previewLines + 1}; min-height: calc(${(this.previewLines + 1) * 16}px * var(--mt-font-scale, 1)); }` : "") +
      // ohne Kontaktfoto wie Apple Mail: Text direkt neben dem Ungelesen-Punkt,
      // Punkt bzw. Pfeil auf Höhe der Absenderzeile statt auf der Bildmitte
      (this.contactPhotos ? "" : `
#threadTree tr[is="thread-card"] .card-container { grid-template-columns: 16px minmax(0, 1fr) !important; }
#threadTree tr[is="thread-card"] .mc-avatar { display: none !important; }
#threadTree { --mc-status-top: 7px; }`);
  }

  // Kontaktbilder ein-/ausgeschaltet (Einstellungen): Stil in allen Mailansichten sofort tauschen, gemerkte Bilder
  // vergessen (aus: auch Logos und Fotos aus der Kontakte-App), Karten und Mailkopf in allen Fenstern neu zeichnen
  applyContactPhotos() {
    const on = Services.prefs.getBoolPref(CONTACT_PHOTOS_PREF, true);
    if (on == this.contactPhotos) {
      return;
    }
    this.contactPhotos = on;
    this.avatars.forget();
    if (on) {
      // Die Fotoliste kommt erst nach dem Neuzeichnen unten: das dabei gemerkte „kein Foto“ vergessen und neu zeichnen,
      // sonst bliebe es, wenn der Abgleich danach „unverändert“ meldet
      MacPhotos.load().then(() => {
        if (this.contactPhotos) {
          this.avatars.forget();
          this.redrawContactPhotos();
        }
        return MacPhotos.sync();
      }).catch(e => log("contact photos error", e));
    } else {
      MacPhotos.forget();
    }
    this.redrawContactPhotos();
  }

  // Karten und Mailkopf aller Fenster mit dem aktuellen Stand der Kontaktbilder neu zeichnen
  redrawContactPhotos() {
    for (const win of this.windows) {
      try {
        const style = win.document?.getElementById(STYLE_ID);
        if (style) {
          style.textContent = this.cardStyle();
        }
        win.threadTree?.invalidate();
      } catch (e) {
        log("contact photos error", e);
      }
    }
    for (const doc of this.headerDocs) {
      const box = doc.defaultView && !doc.defaultView.closed && doc.querySelector(".mc-hdr-avatar");
      const hdr = box && doc.defaultView.gMessage;
      if (hdr) {
        try {
          this.fillAvatar(box, hdr);
        } catch (e) {
          log("header avatar error", e);
        }
      }
    }
  }

  // Vorschauzeilen geändert (Menü Ansicht): Stil, Kartenhöhe und Karten in
  // allen Mailansichten sofort anpassen; 0 = Vorschau ganz entfernen
  applyPreviewLines() {
    const lines = Math.max(0, Math.min(4, Services.prefs.getIntPref(PREVIEW_PREF, 1)));
    if (lines == this.previewLines) {
      return;
    }
    this.previewLines = lines;
    for (const win of this.windows) {
      try {
        const doc = win.document;
        const style = doc.getElementById(STYLE_ID);
        if (style) {
          style.textContent = this.cardStyle();
        }
        if (!lines) {
          for (const el of doc.querySelectorAll(".mc-preview")) {
            el.remove();
          }
        }
        // berechnet die Kartenhöhe neu und baut die Zeilen neu auf (decorate)
        win.threadPane?.updateThreadItemSize();
      } catch (e) {
        log("preview lines error", e);
      }
    }
  }

  decorate(win, row) {
    const doc = win.document;
    const container = row.querySelector(".card-container");
    row.removeAttribute("data-mc-dup"); // Zeilen werden wiederverwendet
    if (!container) {
      return;
    }
    let avatar = container.querySelector(":scope > .mc-avatar");
    if (!avatar) {
      avatar = doc.createElement("div");
      avatar.className = "mc-avatar";
      container.insertBefore(avatar, container.children[1] || null);
    }
    let preview = row.querySelector(".mc-preview");
    if (!preview && this.previewLines) {
      preview = doc.createElement("div");
      preview.className = "mc-preview";
      row.querySelector(".thread-card-dynamic-row")?.after(preview);
    }

    if ((row.dataset.properties || "").split(" ").includes("dummy")) {
      return;
    }
    this.markConversation(win, row);

    const hdr = this.hdrForRow(row);
    if (!hdr) {
      return;
    }
    if (this.isDuplicateRow(row)) {
      row.setAttribute("data-mc-dup", "");
      return;
    }

    if (preview) {
      const stored = hdr.getStringProperty("preview");
      const text = cleanPreview(stored, hdr.mime2DecodedSubject);
      preview.textContent = text;
      // nur der Betreff stand drin: die Karte bleibt leer, nachzuholen ist nichts
      if (!text && !cleanPreview(stored)) {
        this.requestPreview(win, hdr);
      }
    }

    const outgoing = this.isOutgoingView(win, row);
    this.fillAvatar(avatar, hdr, outgoing);
    this.fillSender(row, hdr, outgoing);
    const dateEl = row.querySelector(".thread-card-row .date");
    if (dateEl && hdr.date) {
      // geplante Mail („Send Later“): Sendezeit statt Datum, außerhalb der eigenen Ansicht mit kleiner Uhr
      const at = this.scheduledTime(hdr);
      dateEl.textContent = at ? appleListDate(at, new Date(), true) : appleListDate(hdr.date / 1000);
      dateEl.toggleAttribute("data-mc-later", !!at && !this.isScheduledFolder(win.gFolder));
    }
    this.markSearchHits(win, row, hdr, outgoing);
    this.fillLocation(win, row, hdr);
  }

  // Ort jedes Treffers in der Suche wie Apple Mail (Board NAM2M, Soll des
  // designers 15.12.2026): „<Ordner> – <Konto>“ grau in der zweiten Zeile vor
  // Büroklammer und Stern, bei Platzmangel mit „…“ gekürzt (Gestaltung in
  // userChrome.css). Außerhalb der Suche weg (Zeilen werden wiederverwendet)
  fillLocation(win, row, hdr) {
    const info = row.querySelector(".thread-card-icon-info");
    let loc = info?.querySelector(":scope > .mc-loc");
    const folder = hdr?.folder;
    if (!info || !folder || !this.isSearchFolder(win.gFolder)) {
      loc?.remove();
      return;
    }
    let account = "";
    try {
      account = folder.server.type == "none" ? localFoldersName() : folder.server.prettyName;
    } catch {} // gewollt: Konto inzwischen entfernt, dann nur der Ordner
    const text = account ? `${appleFolderName(folder)} – ${account}` : appleFolderName(folder);
    if (!loc) {
      loc = win.document.createElement("span");
      loc.className = "mc-loc";
      info.prepend(loc);
    }
    if (loc.textContent != text) {
      loc.textContent = text;
      loc.title = text;
    }
  }

  // Zeigt die Karte Empfänger statt Absender? Wie Thunderbird: in Ordnern für
  // Ausgehendes, ohne Ordner (Suchergebnisse) je Mail
  isOutgoingView(win, row) {
    try {
      if (win.gFolder) {
        const F = Ci.nsMsgFolderFlags;
        if (this.isScheduledFolder(win.gFolder)) {
          return true;
        }
        return win.gFolder.isSpecialFolder(F.SentMail | F.Drafts | F.Queue | F.Templates, true);
      }
    } catch {} // gewollt: Ordner nicht lesbar, dann entscheidet die Zeile
    return (row.dataset.properties || "").split(" ").includes("outgoing");
  }

  // Zugeklappte Konversation: Bild, Vorschau und Datum stammen von der neuesten
  // Mail (hdrForRow) – dann auch der Name, sonst stünde dort der Absender der
  // ersten Mail neben dem Bild eines anderen. Sonst schreibt Thunderbird den
  // Namen; zeigt es Adressen (Person nicht im Adressbuch, „Anna <anna@…>“ oder
  // nur die Adresse), stehen wie in Apple Mail nur die Namen da – ohne Namen
  // der aus der Domain („rueckgabe@amazon.de“ → „Amazon“). Die Adressen bleiben
  // im Tooltip. Gilt ebenso für die Empfänger in Gesendet, Entwürfen …
  fillSender(row, hdr, outgoing = false) {
    const el = row.querySelector(".thread-card-row .sender");
    if (!el) {
      return;
    }
    let own = null;
    try {
      own = row.view.getMsgHdrAt(row._index);
    } catch {} // gewollt: Zeile nicht mehr in der Ansicht, dann ohne eigene Mail
    const persons = personsFor(hdr, outgoing);
    const label = persons.map(p => senderLabel(p.name, p.email)).filter(Boolean).join(", ");
    if (own && own != hdr && (own.messageKey != hdr.messageKey || own.folder?.URI != hdr.folder?.URI)) {
      if (label && el.textContent != label) {
        el.textContent = label;
        el.title = label;
      }
      return;
    }
    // „Send Later“: Thunderbird kennt den Suchordner nicht als Ausgehendes und schreibt den Absender hin
    if (label && this.isScheduledFolder(row.ownerDocument.defaultView?.gFolder)) {
      el.textContent = label;
      el.title = hdr.mime2DecodedRecipients || label;
      return;
    }
    const text = el.textContent.toLowerCase();
    if (!label || !persons.some(p => p.email && text.includes(p.email))) {
      return;
    }
    if (label != el.textContent) {
      el.textContent = label;
    }
  }

  // Suchtreffer in Absender, Betreff und Vorschau gelb markieren – nur in der
  // Suche (Zeilen werden wiederverwendet: sonst alte Markierungen entfernen).
  // Passt der Begriff auf die Adresse einer Person in der Karte, steht die
  // Adresse dort aber nicht: wie Apple Mail deren angezeigten Namen ganz
  // markieren (eine Person: der ganze Text, sonst ihr Name bzw. Label)
  markSearchHits(win, row, hdr = null, outgoing = false) {
    const term = this.isSearchFolder(win.gFolder) ? this.mailSearchTerm : "";
    const sender = row.querySelector(".sender");
    for (const el of [sender, row.querySelector(".subject"), row.querySelector(".mc-preview")]) {
      if (el && (term || el.querySelector("mark.mc-hit"))) {
        markHits(el, term, el == sender ? this.addressHitNames(el, hdr, outgoing, term) : []);
      }
    }
  }

  addressHitNames(el, hdr, outgoing, term) {
    const needle = (term || "").trim().toLowerCase();
    if (!hdr || needle.length < 2) {
      return [];
    }
    const persons = personsFor(hdr, outgoing);
    const hits = persons.filter(p => p.email && p.email.includes(needle));
    if (!hits.length) {
      return [];
    }
    if (persons.length == 1) {
      return [el.textContent];
    }
    return hits.flatMap(p => [p.name, senderLabel(p.name, p.email)]).filter(Boolean);
  }

  // Lokale Ordner nur zusammenklappen, wenn darin nichts Eigenes liegt
  // (nur leere Standardordner, erkannt am Ordnertyp; ein eigener Ordner zählt
  // auch leer, sonst ließe sich nichts hineinlegen) – POP3-Konten mit globalem Posteingang,
  // Archive oder Filterziele dort bleiben sichtbar. Der eigene Suchordner
  // zählt nicht – er behält nach einer Suche die Trefferzahl; gespeicherte
  // Suchen des Nutzers zählen weiter. Der Postausgang allein zählt nicht, er
  // steht unter den Favoriten (outboxStep)
  localIsEmpty(root) {
    const F = Ci.nsMsgFolderFlags;
    const standard = F.Inbox | F.Drafts | F.Templates | F.SentMail | F.Archive | F.Junk | F.Trash;
    return !root || root.subFolders.every(f => this.isSearchFolder(f) || this.isStarredFolder(f) || this.isScheduledFolder(f) ||
      (!f.hasSubFolders && (!!(f.flags & F.Queue) || (!!(f.flags & standard) && f.getTotalMessages(false) == 0))));
  }

  isSearchFolder(folder) {
    try {
      return !!folder && folder.name == SEARCH_FOLDER_NAME && folder.getFlag(Ci.nsMsgFolderFlags.Virtual) &&
        folder.parent?.isServer && folder.server == MailServices.accounts.localFoldersServer;
    } catch {
      return false;
    }
  }

  isStarredFolder(folder) {
    try {
      return !!folder && folder.name == STARRED_FOLDER_NAME && folder.getFlag(Ci.nsMsgFolderFlags.Virtual) &&
        folder.parent?.isServer && folder.server == MailServices.accounts.localFoldersServer;
    } catch {
      return false;
    }
  }

  // Suchordner für „Markiert“: alle markierten Mails aller Konten ohne
  // Papierkorb, Spam, Entwürfe, Vorlagen und Postausgang; nur lokale
  // Datenbanken (keine Suche auf dem Server). Die Ordnerauswahl wird je
  // Start erneuert, damit neue Konten und Ordner dazukommen
  // Gmail legt jede Mail zusätzlich unter „[Gmail]/Alle Nachrichten“ ab, oft
  // auch unter „Wichtig“ und „Markiert“ – der Suchordner fand sie so bis zu
  // viermal, Thunderbird fasste die Kopien zu einem Faden zusammen und zeigte
  // beim Anklicken nur die Sammelansicht. Bei Gmail daher nur „Alle
  // Nachrichten“ (enthält jede Mail genau einmal, auch archivierte); fehlt
  // der Ordner, bleibt es bei allen Ordnern des Kontos
  starredScope() {
    const F = Ci.nsMsgFolderFlags;
    const scope = this.searchScope().filter(f => !(f.flags & (F.Drafts | F.Templates | F.Queue)));
    const gmailAll = new Map();
    for (const f of scope) {
      if (/^imap:\/\/[^/]*@?imap\.(gmail|googlemail)\.com\//i.test(f.URI) && (f.flags & F.Archive) &&
          /^\[(Gmail|Google Mail)\]$/.test(f.parent?.name || "")) {
        gmailAll.set(f.server, f);
      }
    }
    return scope.filter(f => !gmailAll.has(f.server) || gmailAll.get(f.server) == f);
  }

  starredFolder(create = false) {
    let root = null;
    try {
      root = MailServices.accounts.localFoldersServer?.rootFolder;
    } catch {} // gewollt: ohne „Lokale Ordner“ kein Merkordner (unten behandelt)
    if (!root) {
      return null;
    }
    const { VirtualFolderHelper } = ChromeUtils.importESModule("resource:///modules/VirtualFolderWrapper.sys.mjs");
    const existing = root.subFolders.find(f => this.isStarredFolder(f));
    if (existing) {
      // neue Konten und Ordner aufnehmen (nur wenn sich etwas geändert hat)
      try {
        const wrapped = VirtualFolderHelper.wrapVirtualFolder(existing);
        const scope = this.starredScope();
        if (wrapped.searchFolderURIs != scope.map(f => f.URI).join("|")) {
          wrapped.searchFolders = scope;
        }
      } catch (e) {
        log("starred scope error", e);
      }
      return existing;
    }
    if (!create) {
      return null;
    }
    return VirtualFolderHelper.createNewVirtualFolder(STARRED_FOLDER_NAME, root, this.starredScope(), [this.starredTerm()], false).virtualFolder;
  }

  // „Starred“ je Konto (designer 29.12.2026, Board WHXO8): in jedem Mail-Konto (IMAP, POP, Exchange) ein Suchordner
  // mit demselben Namen und denselben Regeln wie „All Starred“, nur über die Ordner dieses Kontos. Er liegt in der
  // Wurzel des Kontos (Suchordner sind immer nur lokal, auch unter IMAP; nichts geht an den Server), so baut
  // Thunderbird die Zeile, ihren Titel, die Auswahl und die Pfeiltasten selbst. Nicht bei „On My Mac“, Newsgruppen,
  // Feeds und POP-Konten mit globalem Posteingang (deren Mails liegen in „On My Mac“, das Konto hat keine Zeile)
  isAccountStarredFolder(folder) {
    try {
      return !!folder && folder.name == STARRED_FOLDER_NAME && folder.getFlag(Ci.nsMsgFolderFlags.Virtual) &&
        folder.parent?.isServer && folder.server != MailServices.accounts.localFoldersServer;
    } catch {
      return false;
    }
  }

  starredAccountServers() {
    const out = [];
    for (const account of MailServices.accounts.accounts) {
      const server = account.incomingServer;
      if (!server || !["imap", "pop3", "ews", "graph"].includes(server.type)) {
        continue;
      }
      try {
        if (server.type == "pop3" && server.QueryInterface(Ci.nsIPop3IncomingServer).deferredToAccount) {
          continue;
        }
      } catch {} // gewollt: ohne Angabe gilt das Konto als eigenständig
      out.push(server);
    }
    return out;
  }

  // legt fehlende Ordner an (create) und gleicht ihre Ordnerauswahl ab, nur wenn sie sich geändert hat (neue Ordner,
  // Gmail „Alle Nachrichten“ erst nach dem Abruf). Eine Suche über alle Ordner, dann je Konto aufgeteilt
  accountStarredFolders(create = false) {
    const servers = this.starredAccountServers();
    if (!servers.length) {
      return [];
    }
    const { VirtualFolderHelper } = ChromeUtils.importESModule("resource:///modules/VirtualFolderWrapper.sys.mjs");
    const scope = this.starredScope();
    const out = [];
    for (const server of servers) {
      try {
        const root = server.rootFolder;
        const own = scope.filter(f => f.server == server);
        const existing = root.subFolders.find(f => this.isAccountStarredFolder(f));
        if (existing) {
          const wrapped = VirtualFolderHelper.wrapVirtualFolder(existing);
          if (wrapped.searchFolderURIs != own.map(f => f.URI).join("|")) {
            wrapped.searchFolders = own;
          }
          out.push(existing);
        } else if (create) {
          out.push(VirtualFolderHelper.createNewVirtualFolder(STARRED_FOLDER_NAME, root, own, [this.starredTerm()], false).virtualFolder);
        }
      } catch (e) {
        log("account starred error", server.key, e);
      }
    }
    return out;
  }

  starredTerm(session = null) {
    session ??= Cc["@mozilla.org/messenger/searchSession;1"].createInstance(Ci.nsIMsgSearchSession);
    const term = session.createTerm();
    term.attrib = Ci.nsMsgSearchAttrib.MsgStatus;
    term.op = Ci.nsMsgSearchOp.Is;
    const value = term.value;
    value.attrib = Ci.nsMsgSearchAttrib.MsgStatus;
    value.status = Ci.nsMsgMessageFlags.Marked;
    term.value = value;
    term.booleanAnd = true;
    return term;
  }

  // gibt es irgendwo eine markierte Mail? (lokale Datenbanken) – setzt
  // this.starredAny und ruft done()
  countStarred(done) {
    if (this.starredCounting) {
      this.starredCountAgain = done;
      return;
    }
    let found = false;
    let session;
    const finish = () => {
      this.starredCounting = false;
      this.starredAny = found;
      done?.();
      const again = this.starredCountAgain;
      if (again) {
        this.starredCountAgain = null;
        this.countStarred(again);
      }
    };
    try {
      session = Cc["@mozilla.org/messenger/searchSession;1"].createInstance(Ci.nsIMsgSearchSession);
      const scope = this.starredScope();
      if (!scope.length) {
        finish();
        return;
      }
      for (const f of scope) {
        session.addScopeTerm(Ci.nsMsgSearchScope.offlineMail, f);
      }
      session.appendTerm(this.starredTerm(session));
      this.starredCounting = true;
      session.registerListener({
        onNewSearch() {},
        onSearchHit: () => {
          found = true;
        },
        onSearchDone: () => finish(),
      }, Ci.nsIMsgSearchSession.allNotifications);
      session.search(null);
    } catch (e) {
      log("starred count error", e);
      finish();
    }
  }

  // „Send Later“: alle mit SendLater geplanten Mails aller Konten in einem
  // versteckten Suchordner über die Entwurfsordner, in denen SendLater selbst
  // nachsieht (scheduledScope, setzt countScheduled)
  isScheduledFolder(folder) {
    try {
      return !!folder && folder.name == SCHEDULED_FOLDER_NAME && folder.getFlag(Ci.nsMsgFolderFlags.Virtual) &&
        folder.parent?.isServer && folder.server == MailServices.accounts.localFoldersServer;
    } catch {
      return false;
    }
  }

  // Sendezeit (ms), wenn diese Mail wirklich hinausginge – im Papierkorb oder in
  // anderen Ordnern trägt sie die Kopfzeile noch, SendLater sieht dort aber nicht nach
  scheduledTime(hdr) {
    const at = SendLater.plannedAt(hdr);
    return at && this.scheduledScope?.some(f => f == hdr.folder) ? at : 0;
  }

  // eigener Suchbegriff „mit Sendezeit“: Thunderbirds Suche nach Kopfzeilen läse
  // bei jedem gewöhnlichen Entwurf die ganze Mail. Abmelden lässt er sich nicht
  // (keine Schnittstelle), er ist in keiner Auswahl sichtbar und mit dem Beenden
  // weg; nach einem Update bekommt der schon angemeldete die neue Funktion
  scheduledTerm() {
    const id = "halo.spaces@sendLater";
    const match = hdr => !!hdr && SendLater.plannedAt(hdr) > 0;
    const known = MailServices.filters.getCustomTerm(id)?.wrappedJSObject;
    if (known) {
      known.mcMatch = match;
    } else {
      const custom = {
        QueryInterface: ChromeUtils.generateQI(["nsIMsgSearchCustomTerm"]),
        id,
        name: "halo.spaces Send Later",
        needsBody: false,
        mcMatch: match,
        getEnabled: () => false,
        getAvailable: () => true,
        getAvailableOperators: () => [Ci.nsMsgSearchOp.Is],
        match: hdr => custom.mcMatch(hdr),
      };
      custom.wrappedJSObject = custom;
      MailServices.filters.addCustomTerm(custom);
    }
    const session = Cc["@mozilla.org/messenger/searchSession;1"].createInstance(Ci.nsIMsgSearchSession);
    const term = session.createTerm();
    term.attrib = Ci.nsMsgSearchAttrib.Custom;
    term.customId = id;
    term.op = Ci.nsMsgSearchOp.Is;
    const value = term.value;
    value.attrib = Ci.nsMsgSearchAttrib.Custom;
    value.str = "1";
    term.value = value;
    term.booleanAnd = true;
    return term;
  }

  // eigener Suchbegriff „Anhangname“ (Kapsel „Attachment“ im Suchfeld): wahr nur
  // für die Treffer des Suchindex (attachmentHits) der laufenden Suche. Der Wert
  // ist deren Kennung, nie der getippte Begriff: ein Rest im gespeicherten
  // Suchordner (Neustart mitten in der Suche) trifft so keine Mail. Angemeldet
  // schon beim Start (mailliste.js), damit ein solcher Rest nie unbekannt ist.
  // Nie auf dem Server suchen: der kennt die Bedingung nicht
  attachmentTerm(session = null) {
    const id = "halo.spaces@attachmentName";
    const match = (hdr, value) => {
      const current = this.searchAttach;
      return !!hdr && !!current?.hits && current.id == value &&
        !!current.hits.get(hdr.messageKey)?.some(hit => hit.id == hdr.messageId && hit.uri == hdr.folder?.URI);
    };
    const known = MailServices.filters.getCustomTerm(id)?.wrappedJSObject;
    if (known) {
      known.mcMatch = match;
    } else {
      const custom = {
        QueryInterface: ChromeUtils.generateQI(["nsIMsgSearchCustomTerm"]),
        id,
        name: "halo.spaces Attachment Name",
        needsBody: false,
        mcMatch: match,
        getEnabled: () => false,
        getAvailable: scope => scope == Ci.nsMsgSearchScope.offlineMail || scope == Ci.nsMsgSearchScope.onlineManual,
        getAvailableOperators: () => [Ci.nsMsgSearchOp.Is],
        match: (hdr, value) => custom.mcMatch(hdr, value),
      };
      custom.wrappedJSObject = custom;
      MailServices.filters.addCustomTerm(custom);
    }
    if (!session) {
      return null;
    }
    const term = session.createTerm();
    term.attrib = Ci.nsMsgSearchAttrib.Custom;
    term.customId = id;
    term.op = Ci.nsMsgSearchOp.Is;
    const value = term.value;
    value.attrib = Ci.nsMsgSearchAttrib.Custom;
    value.str = this.searchAttach?.id || "0";
    term.value = value;
    term.booleanAnd = true;
    return term;
  }

  // Treffer für den Suchbegriff oben setzen (null: der Index sucht noch, bis
  // dahin trifft keine Mail zu); jede Suche mit eigener Kennung
  setSearchAttach(hits) {
    this.searchAttachCount = (this.searchAttachCount || 0) + 1;
    this.searchAttach = { id: `${Date.now()}-${this.searchAttachCount}`, hits };
  }

  scheduledFolder(create = false) {
    let root = null;
    try {
      root = MailServices.accounts.localFoldersServer?.rootFolder;
    } catch {} // gewollt: ohne „Lokale Ordner“ kein Merkordner (unten behandelt)
    if (!root) {
      return null;
    }
    const existing = root.subFolders.find(f => this.isScheduledFolder(f));
    if (!existing && !create) {
      return null;
    }
    const { VirtualFolderHelper } = ChromeUtils.importESModule("resource:///modules/VirtualFolderWrapper.sys.mjs");
    const scope = this.scheduledScope || [];
    let folder = existing;
    if (!existing) {
      folder = VirtualFolderHelper.createNewVirtualFolder(SCHEDULED_FOLDER_NAME, root, scope, [this.scheduledTerm()], false).virtualFolder;
    } else if (scope.length) {
      const wrapped = VirtualFolderHelper.wrapVirtualFolder(existing);
      if (wrapped.searchFolderURIs != scope.map(f => f.URI).join("|")) {
        wrapped.searchFolders = scope;
      }
    }
    // immer einzelne Mails, nie Unterhaltungen
    const info = folder.msgDatabase.dBFolderInfo;
    if (info.viewFlags != Ci.nsMsgViewFlagsType.kNone) {
      info.viewFlags = Ci.nsMsgViewFlagsType.kNone;
    }
    return folder;
  }

  // geplante Mails zählen (scheduledCount) und die Ordnerlisten nachziehen, wenn
  // sich etwas geändert hat; Aufrufe während eines Durchgangs ergeben genau einen weiteren. War ein Ordner nicht lesbar
  // (beim Start), von selbst noch einmal: nach 2 s, dann in doppelten Abständen, höchstens sechsmal (ein Ordner kann
  // auf Dauer unlesbar sein)
  async countScheduled() {
    if (this.scheduledCounting) {
      this.scheduledAgain = true;
      return;
    }
    this.scheduledCounting = true;
    clearTimeout(this.scheduledRetry);
    let unread = false;
    try {
      do {
        this.scheduledAgain = false;
        unread = false;
        const scope = await SendLater.draftFolders();
        let count = 0;
        for (const folder of scope) {
          try {
            for (const hdr of folder.msgDatabase.enumerateMessages()) {
              count += SendLater.plannedAt(hdr) ? 1 : 0;
            }
          } catch {
            unread = true; // Ordner noch ohne Datenbank: unten wird ein neuer Versuch angesetzt
          }
        }
        const key = [count, ...scope.map(f => f.URI)].join("|");
        this.scheduledScope = scope;
        this.scheduledCount = count;
        if (key != this.scheduledKey) {
          this.scheduledKey = key;
          for (const fn of this.scheduledWatchers || []) {
            fn();
          }
        }
      } while (this.scheduledAgain);
    } catch (e) {
      log("scheduled count error", e);
    } finally {
      this.scheduledCounting = false;
      if (!unread) {
        this.scheduledTries = 0;
      } else if (!this.scheduledEnded && (this.scheduledTries ||= 0) < 6) {
        this.scheduledRetry = setTimeout(() => this.countScheduled(), 2000 * 2 ** this.scheduledTries++);
      }
    }
  }

  // versteckter Suchordner unter „Lokale Ordner“ (nur bei Bedarf angelegt)
  searchFolder(create = false) {
    let root = null;
    try {
      root = MailServices.accounts.localFoldersServer?.rootFolder;
    } catch {} // gewollt: ohne „Lokale Ordner“ kein Suchordner (unten behandelt)
    if (!root) {
      return null;
    }
    const existing = root.subFolders.find(f => this.isSearchFolder(f));
    if (existing || !create) {
      return existing || null;
    }
    const { VirtualFolderHelper } = ChromeUtils.importESModule("resource:///modules/VirtualFolderWrapper.sys.mjs");
    return VirtualFolderHelper.createNewVirtualFolder(SEARCH_FOLDER_NAME, root, this.searchScope(), [], false).virtualFolder;
  }

  // Suchbereich wie Apple Mail: Sammelordner (Alle Eingänge …) und ohne
  // gewählten Ordner alle Postfächer aller Konten – ohne Papierkorb und Spam
  // samt deren Unterordnern und ohne Suchordner; ein Konto: dessen Ordner; sonst nur der gewählte Ordner (auch
  // Papierkorb oder Spam, wenn genau der gewählt ist)
  searchScope(base = null) {
    const F = Ci.nsMsgFolderFlags;
    const all = MailServices.accounts.allFolders.filter(f =>
      !f.isServer && !(f.flags & (F.Virtual | F.ImapNoselect)) && !f.isSpecialFolder(F.Trash | F.Junk, true));
    if (!base || this.isUnifiedFolder(base)) {
      return all;
    }
    if (base.isServer) {
      return all.filter(f => f.server == base.server);
    }
    return [base];
  }

  // Sammelordner („Alle Eingänge“ …, gespeicherte Suchen) – dort global suchen
  isUnifiedFolder(folder) {
    try {
      return !folder || folder.getFlag(Ci.nsMsgFolderFlags.Virtual) || /\/smart%20mailboxes(\/|$)/i.test(folder.URI);
    } catch {
      return true;
    }
  }

  // Ordner, in dem gesucht wird (während der Suche: der gewählte Bereich der
  // Abschnitts „Search“ in der Ordnerliste, Board NAM2M): zu Beginn alle
  // Postfächer wie Apple Mail (Maintainer 15.12.2026: „1. ja wie bei apple.“),
  // „account:<Schlüssel>“ ein Konto mit allen Ordnern (dessen Wurzel), „folder“
  // das Postfach, aus dem gesucht wurde
  searchBase(a3) {
    // die Suche gehört einer anderen Mail-Ansicht: hier begänne sie in allen Postfächern
    if (!this.ownsSearch(a3)) {
      return null;
    }
    // Suche aus einem Kontakt („Search“ am Kontakt): immer alle Postfächer
    if (this.searchAllMailboxes) {
      return null;
    }
    const key = this.searchScopeKey || "all";
    if (key == "all") {
      return null;
    }
    if (key.startsWith("account:")) {
      try {
        return MailServices.accounts.getAccount(key.slice(8))?.incomingServer?.rootFolder || null;
      } catch {
        return null; // gewollt: Konto inzwischen entfernt, dann alle Postfächer
      }
    }
    return this.searchOrigin(a3);
  }

  // Postfach, aus dem gesucht wurde (während der Suche: der Ordner davor)
  searchOrigin(a3) {
    let base = a3?.gFolder;
    if (this.isSearchFolder(base)) {
      try {
        base = this.searchPrevURI ? MailServices.folderLookup.getFolderForURL(this.searchPrevURI) : null;
      } catch {
        base = null;
      }
    }
    return base;
  }

  // Begriff in Betreff, Absender, Empfänger oder Text – oder, wenn er wie ein
  // Datum aussieht („12.10“), Mails von diesem Tag; ohne body nur die
  // Kopfzeilen (stehen in der Ordner-Datenbank, der Text muss je Mail von der
  // Platte gelesen werden)
  // Eingrenzungen aus dem Vorschlagsmenü (Kapseln im Suchfeld,
  // suchvorschlag.js) müssen zusätzlich alle zutreffen. Thunderbird wertet
  // die Bedingungen der Reihe nach aus, ((a ODER b) UND c): darum zuerst die
  // ODER-Gruppe des freien Texts, danach die Eingrenzungen mit UND
  searchTerms(session, text, body = true, filters = this.mailSearchFilters) {
    const A = Ci.nsMsgSearchAttrib;
    const O = Ci.nsMsgSearchOp;
    const terms = [];
    const add = (attrib, op, fill, and = false) => {
      const term = session.createTerm();
      term.attrib = attrib;
      term.op = op;
      const value = term.value;
      value.attrib = attrib;
      fill(value);
      term.value = value;
      term.booleanAnd = and;
      terms.push(term);
    };
    if (text) {
      for (const attrib of body ? [A.Subject, A.Sender, A.ToOrCC, A.Body] : [A.Subject, A.Sender, A.ToOrCC]) {
        add(attrib, O.Contains, v => (v.str = text));
      }
      const date = searchDate(text);
      if (date) {
        add(A.Date, O.Is, v => (v.date = date.getTime() * 1000));
      }
    }
    // eine Person mit mehreren Adressen: ODER-Gruppe ihrer Adressen
    const specs = searchFilterSpecs(filters);
    for (const spec of specs.filter(s => s.attrib != SEARCH_ATTACH_ATTRIB)) {
      (spec.values || [spec.value]).forEach((value, i) => add(A[spec.attrib], O.Contains, v => (v.str = value), i == 0));
    }
    // Anhangname immer zuletzt: so gilt er auch ohne Klammern für alles davor,
    // und Thunderbird sucht nicht auf dem Server (es fragt die letzte Bedingung)
    if (specs.some(s => s.attrib == SEARCH_ATTACH_ATTRIB)) {
      terms.push(this.attachmentTerm(session));
    }
    searchGroupTerms(terms);
    return terms;
  }

  // Bedingungen des Suchordners für die Ansicht: der Ordner speichert sie
  // ohne Klammern; steht eine ODER-Gruppe nicht am Anfang (Person mit
  // mehreren Adressen und freier Text), braucht die Ansicht sie mit Klammern
  // (searchGroupTerms). null, wenn die gespeicherten so stimmen
  searchViewTerms(wrapper) {
    const terms = wrapper.searchTerms;
    return searchGroupTerms(terms) ? terms : null;
  }

  // gerade geöffneter Suchordner: Thunderbird hat die gespeicherten
  // Bedingungen ohne Klammern übernommen – wenn nötig mit Klammern neu
  // suchen (vorher die gemerkten Treffer der falschen Suche leeren)
  searchGroupView(win) {
    try {
      const view = win.gViewWrapper;
      if (!this.isSearchFolder(win.gFolder) || !view?.search) {
        return;
      }
      const { VirtualFolderHelper } = ChromeUtils.importESModule("resource:///modules/VirtualFolderWrapper.sys.mjs");
      const wrapper = VirtualFolderHelper.wrapVirtualFolder(win.gFolder);
      const terms = this.searchViewTerms(wrapper);
      if (terms) {
        this.clearSearchCache(win.gFolder, wrapper.searchFolders);
        view.search.virtualFolderTerms = terms;
      }
    } catch (e) {
      log("search group error", e);
    }
  }

  // Mail-Ansicht (Tab bzw. Fenster), in der gesucht wird: Begriff, Eingrenzungen, Bereich und Suchordner gibt es nur
  // einmal, sie gelten nur dort. Gemerkt ist die Kennung, nicht die Ansicht selbst (sonst bliebe ein geschlossener Tab
  // im Speicher). null ohne Suche; ist die Ansicht inzwischen geschlossen, endet die Suche
  searchView() {
    if (!this.searchViewId) {
      return null;
    }
    for (const w of Services.wm.getEnumerator("mail:3pane")) {
      for (const tab of w.document.getElementById("tabmail")?.tabInfo || []) {
        const bc = tab.mode?.name == "mail3PaneTab" ? tab.chromeBrowser?.browsingContext : null;
        if (bc?.id == this.searchViewId) {
          return { top: w, a3: tab.chromeBrowser.contentWindow };
        }
      }
    }
    this.forgetSearch();
    return null;
  }

  // sucht diese Mail-Ansicht (ohne laufende Suche: jede darf)
  ownsSearch(a3) {
    return !this.searchView() || a3?.browsingContext?.id == this.searchViewId;
  }

  // Eingrenzungen im Suchfeld dieses Fensters (vorderer Mail-Tab)
  searchFiltersIn(w) {
    return this.ownsSearch(w.document.getElementById("tabmail")?.currentAbout3Pane) ? this.mailSearchFilters || [] : [];
  }

  // neue Suche in dieser Mail-Ansicht: die in einer anderen endet dort wie mit geleertem Feld (nur ein Suchordner)
  takeSearch(a3) {
    const old = this.ownsSearch(a3) ? null : this.searchView();
    if (old) {
      this.endSearch(old.top, old.a3);
      if (old.top.document.getElementById("tabmail").currentAbout3Pane == old.a3) {
        old.top.clearTimeout(old.top.__mcMailSearchTimer);
        this.closeSearchSuggest(old.top);
        this.searchFieldBar(old.top)?.overrideSearchTerm?.("");
        this.renderSearchCaps(old.top);
        old.top.__mcSearchSettle?.();
      }
    }
    this.searchViewId = a3.browsingContext.id;
  }

  forgetSearch() {
    this.cancelAttachmentQuery?.();
    this.searchAttach = null;
    this.searchViewId = null;
    this.mailSearchTerm = "";
    this.mailSearchFilters = [];
    this.searchAllMailboxes = false;
    this.searchScopeKey = "all";
    this.searchRun = null;
  }

  // Suche beenden und zum Ordner davor zurück
  endSearch(top, a3) {
    this.forgetSearch();
    a3.document.documentElement.removeAttribute("mc-search-stage");
    a3.document.documentElement.removeAttribute("mc-search-gloda");
    if (this.isSearchFolder(a3.gFolder)) {
      let back = null;
      try {
        back = this.searchPrevURI && MailServices.folderLookup.getFolderForURL(this.searchPrevURI);
      } catch {} // gewollt: vorheriger Ordner nicht mehr da, dann zurück zum Standardkonto
      back ??= MailServices.accounts.defaultAccount?.incomingServer?.rootFolder
        ?.getFolderWithFlags(Ci.nsMsgFolderFlags.Inbox);
      if (back) {
        a3.displayFolder(back.URI);
      }
    }
    this.updateListHeader(top);
  }

  // Suchfeld oben in der Mail: Treffer aus allen Postfächern in der
  // Kartenliste; leeres Feld kehrt zum vorherigen Ordner zurück
  mailSearch(top, text, a3 = top.document.getElementById("tabmail")?.currentAbout3Pane) {
    if (!a3?.displayFolder) {
      return;
    }
    const term = (text || "").trim();
    if (!this.ownsSearch(a3)) {
      // leeres Feld neben einer Suche in einer anderen Ansicht: hier gibt es nichts zu beenden
      if (!term) {
        return;
      }
      this.takeSearch(a3);
    }
    const folder = this.searchFolder(false);
    // Eingrenzungen (Kapseln im Suchfeld) allein sind auch eine Suche
    const filters = searchFilterSpecs(this.mailSearchFilters);
    // Index-Abfrage der vorigen Suche nicht weiterlaufen lassen
    this.cancelAttachmentQuery?.();
    this.searchAttach = null;
    if (!term && !filters.length) {
      this.endSearch(top, a3);
      return;
    }
    this.searchViewId = a3.browsingContext.id;
    // wie Apple Mail zuerst der fertige Index: Thunderbirds Gloda kennt
    // Betreff, Personen und Text der indizierten Mails – seine Treffer stehen
    // sofort in der Liste, die Ordnersuche bestätigt sie im Hintergrund und
    // ergänzt, was Gloda (noch) nicht kennt. Abgeschaltet, leer oder zu
    // langsam: wie bisher erst Kopfzeilen, dann Text
    const run = { term, stage: "index", start: Date.now(), created: Date.now() };
    this.mailSearchTerm = term;
    this.searchRun = run;
    const html = a3.document.documentElement;
    html.removeAttribute("mc-search-gloda");
    const names = filters.filter(f => f.attrib == SEARCH_ATTACH_ATTRIB).map(f => f.value);
    // (mit Eingrenzungen ohne den Index: seine Treffer gelten nur dem freien Text; Ausnahme: allein ein Kontakt,
    // dessen Mails kennt der Index über die Adressen)
    const only = !term && this.mailSearchFilters.length == 1 ? this.mailSearchFilters[0] : null;
    const people = only?.contact && only.field == "any" ? only.addresses : null;
    if (names.length) {
      // Anhangname: nur der Index kennt ihn. Die Suche öffnet sofort, aber leer
      // (kein Treffer, solange die Antwort fehlt), und beginnt mit ihr neu – ohne
      // Zeitgrenze und ohne Obergrenze der Treffer: es gibt keine Ersatzsuche.
      // Scheitert die Abfrage, bleibt die Liste leer und die Suche endet
      this.setSearchAttach(null);
      this.startMailSearch(top, a3, folder, run, null);
      this.attachmentHits(names).then(hits => {
        if (this.searchRun === run) {
          this.setSearchAttach(hits);
          this.startMailSearch(top, a3, this.searchFolder(false), run, null);
        }
      });
    } else if (!this.glodaEnabled() || (!people && (term.length < GLODA_MIN_CHARS || filters.length))) {
      this.startMailSearch(top, a3, folder, run, null);
    } else {
      html.setAttribute("mc-search-stage", "index");
      this.glodaHits(term, people).then(hits => {
        if (this.searchRun === run && this.mailSearchTerm == term) {
          this.startMailSearch(top, a3, this.searchFolder(false), run, hits);
        }
      });
    }
    this.updateListHeader(top);
  }

  // „Search“, „Show All“ und „Recent Mail“ an einem geöffneten Kontakt:
  // Thunderbird öffnet dafür eine eigene Suchansicht ohne Ordnerliste
  // (Gloda-Tab). Stattdessen wie Apple Mail in den Mail-Space wechseln, den
  // Namen als Kapsel ins Suchfeld oben setzen und über alle Postfächer nach
  // allen Adressen suchen, gesendet wie empfangen; die Ordnerliste bleibt
  contactMailSearch(top, name, addresses) {
    const filter = searchContactFilter(name, addresses);
    const tm = top.document.getElementById("tabmail");
    const mailTab = tm?.tabInfo.find(t => t.mode?.name == "mail3PaneTab");
    if (!filter || !mailTab) {
      return false;
    }
    tm.switchToTab(mailTab);
    // Text einer früheren Suche nicht mitnehmen, auch keine noch wartende
    top.clearTimeout(top.__mcMailSearchTimer);
    this.mailSearchFilters = [];
    this.searchAllMailboxes = true;
    // nach dem Tabwechsel: der Wechsel setzt das Suchfeld auf den Begriff des
    // Bereichs zurück (syncSearchForTab)
    top.setTimeout(() => {
      this.takeSearch(tm.currentAbout3Pane);
      this.searchAllMailboxes = true;
      this.searchFieldBar(top)?.overrideSearchTerm?.("");
      this.closeSearchSuggest(top);
      this.setSearchFilters(top, [filter], "");
    }, 0);
    return true;
  }

  // Adressmenü im Mailkopf (Klick auf Absender, An, Cc): „Search for <Name>“
  // wie Apple Mail, sucht wie „Search“ am Kontakt alle Mails von und an diese
  // Person (steht sie im Adressbuch, mit allen ihren Adressen) über alle
  // Postfächer im Mail-Space. Steht unter den
  // Kontakt-Einträgen; Thunderbirds Einträge bleiben unverändert
  hookAddressSearch(doc) {
    const win = doc?.defaultView;
    const popup = doc?.getElementById("emailAddressPopup");
    if (!win || !popup || doc.getElementById("mcSearchAddressItem")) {
      return;
    }
    const item = doc.createXULElement("menuitem");
    item.id = "mcSearchAddressItem";
    item.className = "menuitem-iconic";
    const anchor = doc.getElementById("sendMailToItem");
    popup.insertBefore(item, anchor?.parentNode == popup ? anchor : null);
    const nameOf = field => (field?.displayName || "").trim().replace(/^"?(.*?)"?\s*<[^<>\s]+@[^<>\s]+>$/, "$1").trim();
    const showing = event => {
      if (event.target != popup) {
        return;
      }
      const field = popup.headerField;
      const email = field?.emailAddress || "";
      const name = nameOf(field);
      item.hidden = !email;
      item.setAttribute("label", tr("Search for “{name}”", { name: name || email }));
    };
    const command = event => {
      event.stopPropagation();
      const email = popup.headerField?.emailAddress;
      if (!email) {
        return;
      }
      // Mail im eigenen Fenster: Suche im Hauptfenster
      let top = win.browsingContext?.topChromeWindow;
      if (!top?.document.getElementById("tabmail")) {
        top = Services.wm.getMostRecentWindow("mail:3pane");
        top?.focus();
      }
      if (top) {
        const card = MailServices.ab.cardForEmailAddress(email);
        this.contactMailSearch(top, nameOf(popup.headerField), [email, ...(card?.emailAddresses || [])]);
      }
    };
    popup.addEventListener("popupshowing", showing);
    item.addEventListener("command", command);
    this.addWinRestorer(win, () => {
      popup.removeEventListener("popupshowing", showing);
      item.remove();
    });
  }

  // Bereich der laufenden Suche wechseln (Zeile im Abschnitt „Search“ der
  // Ordnerliste); der Suchbegriff bleibt stehen
  setSearchScope(top, key) {
    if ((this.searchScopeKey || "all") == key && !this.searchAllMailboxes) {
      return;
    }
    this.searchAllMailboxes = false;
    this.searchScopeKey = key;
    this.searchScopeChanged = true;
    this.mailSearch(top, this.mailSearchTerm);
  }

  // Abschnitt „Search“ ganz oben in der Ordnerliste, solange eine Suche läuft
  // (Soll des designers 15.12.2026, Board NAM2M): „All Mailboxes“ mit dem
  // Symbol der Sammelordner, je Konto eine Zeile mit Kontopunkt (alle Ordner
  // des Kontos) und das Postfach, aus dem gesucht wurde (nicht bei
  // Sammelordnern). Die Zeilen sind keine Ordner („unselectable“, Thunderbirds
  // Auswahl übergeht sie); gewählt ist die Zeile mit mc-current. Ohne Suche
  // verschwindet der Abschnitt
  renderSearchSection(a3) {
    const doc = a3?.document;
    const tree = doc?.getElementById("folderTree");
    if (!tree) {
      return;
    }
    let section = tree.querySelector(':scope > li[data-mode="mc-search"]');
    if (!this.isSearchFolder(a3.gFolder)) {
      section?.remove();
      return;
    }
    const top = a3.browsingContext?.topChromeWindow;
    const rows = [{ key: "all", name: tr("All Mailboxes"), type: "inbox" }];
    for (const account of MailServices.accounts.accounts) {
      const server = account.incomingServer;
      if (!server || !["imap", "pop3", "none", "ews", "graph", "owl"].includes(server.type)) {
        continue;
      }
      const local = server.type == "none";
      rows.push({ key: `account:${account.key}`, name: local ? localFoldersName() : server.prettyName, acc: local ? "" : accountColor(server.prettyName) });
    }
    const origin = this.searchOrigin(a3);
    if (origin && !this.isUnifiedFolder(origin) && !origin.isServer) {
      let type = "";
      try {
        type = a3.folderPane?.getRowForFolder?.(origin.URI)?.dataset.folderType || "";
      } catch {} // gewollt: Zeile nicht da (eingeklappt), dann Ordnersymbol
      rows.push({ key: "folder", name: appleFolderName(origin), type });
    }
    const current = this.searchAllMailboxes ? "all" : this.searchScopeKey || "all";
    const sig = JSON.stringify([rows, current]);
    if (section && section.__mcSig == sig && tree.firstElementChild == section) {
      return;
    }
    if (!section) {
      section = doc.createElement("li");
      section.className = "unselectable";
      section.dataset.mode = "mc-search";
      const head = doc.createElement("div");
      head.className = "mode-container";
      const title = doc.createElement("div");
      title.className = "mode-name";
      title.textContent = tr("Search");
      head.append(title);
      section.append(head, doc.createElement("ul"));
      section.addEventListener("click", event => {
        const row = event.target.closest?.("li.mc-search-row");
        if (!row || event.button != 0) {
          return;
        }
        event.stopPropagation();
        this.setSearchScope(top, row.dataset.mcScope);
      });
    }
    this.hookSearchSectionKeys(tree, top);
    if (tree.firstElementChild != section) {
      tree.prepend(section);
    }
    section.__mcSig = sig;
    const list = section.querySelector(":scope > ul");
    // lag der Tastaturfokus im Abschnitt, steht er danach auf der gewählten Zeile
    const hadFocus = section.contains(doc.activeElement);
    list.replaceChildren(...rows.map(r => {
      const li = doc.createElement("li");
      li.className = "unselectable mc-search-row";
      li.tabIndex = -1;
      li.setAttribute("role", "option");
      li.dataset.mcScope = r.key;
      if (r.type) {
        li.dataset.folderType = r.type;
      }
      if (r.key.startsWith("account:")) {
        li.setAttribute("mc-search-account", "");
      }
      if (r.acc) {
        li.style.setProperty("--mc-acc", r.acc);
      }
      li.toggleAttribute("mc-current", r.key == current);
      li.setAttribute("aria-selected", String(r.key == current));
      const box = doc.createElement("div");
      box.className = "container";
      const twisty = doc.createElement("div");
      twisty.className = "twisty";
      const icon = doc.createElement("img");
      icon.className = "icon";
      icon.alt = "";
      const name = doc.createElement("span");
      name.className = "name";
      name.textContent = r.name;
      box.append(twisty, icon, name);
      li.append(box);
      return li;
    }));
    if (hadFocus) {
      list.querySelector(":scope > li[mc-current]")?.focus();
    }
  }

  // Abschnitt „Search“ ohne Maus: Thunderbirds Pfeiltasten übergehen die Zeilen
  // (keine Ordner). Pfeil hoch in der Ordnerliste führt auf die letzte
  // Zeile des Abschnitts, darin Pfeil hoch/runter, von der letzten Zeile Pfeil
  // runter zurück in die Ordnerliste; Eingabe- oder Leertaste wählt den Bereich
  // (einmal je Ordnerliste; der Abschnitt wird je Suche neu angelegt)
  hookSearchSectionKeys(tree, top) {
    if (tree.__mcSearchKeys) {
      return;
    }
    const onKey = event => {
      const section = tree.querySelector(':scope > li[data-mode="mc-search"]');
      if (!section || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) {
        return;
      }
      const rows = [...section.querySelectorAll(":scope > ul > li.mc-search-row")];
      const at = rows.indexOf(event.target);
      let next = null;
      if (at < 0) {
        // Fokus auf der Ordnerliste selbst: solange der Abschnitt steht, ist dort der ausgeblendete Suchordner gewählt.
        // Thunderbird wählte die Zeile darüber, die Suche liefe in diesem Ordner weiter und der Abschnitt bliebe unerreichbar
        if (event.target != tree || event.key != "ArrowUp" || !rows.length) {
          return;
        }
        next = rows.at(-1);
      } else if (event.key == "ArrowUp") {
        next = rows[Math.max(0, at - 1)];
      } else if (event.key == "ArrowDown") {
        next = rows[at + 1] || tree;
      } else if (event.key == "Enter" || event.key == " ") {
        this.setSearchScope(top, rows[at].dataset.mcScope);
      } else {
        return;
      }
      event.preventDefault();
      event.stopPropagation();
      next?.focus();
    };
    tree.__mcSearchKeys = true;
    tree.addEventListener("keydown", onKey, true);
    this.addWinRestorer(tree.ownerDocument.defaultView, () => {
      tree.removeEventListener("keydown", onKey, true);
      delete tree.__mcSearchKeys;
    });
  }

  startMailSearch(top, a3, folder, run, hits) {
    try {
      folder ??= this.searchFolder(true);
      if (folder) {
        this.startMailSearchIn(top, a3, folder, run, hits);
      } else {
        // „Lokale Ordner“ stehen noch nicht bereit (oder der Suchordner ist weg): kein Fehler von halo, der Lauf endet
        // wie bei leerem Begriff; ohne Ordner würfe Thunderbird „this.virtualFolder is null“
        debugLog("search: kein Suchordner");
        if (this.searchRun === run) {
          this.searchRun = null;
        }
        a3.document.documentElement.removeAttribute("mc-search-stage");
        a3.document.documentElement.removeAttribute("mc-search-gloda");
      }
    } catch (e) {
      log("mail search error", e);
    }
    this.updateListHeader(top);
  }

  startMailSearchIn(top, a3, folder, run, hits) {
    const term = run.term;
    {
      const { VirtualFolderHelper } = ChromeUtils.importESModule("resource:///modules/VirtualFolderWrapper.sys.mjs");
      const wrapper = VirtualFolderHelper.wrapVirtualFolder(folder);
      if (a3.gFolder && !this.isSearchFolder(a3.gFolder)) {
        this.searchPrevURI = a3.gFolder.URI;
      }
      const scope = this.searchScope(this.searchBase(a3));
      // Thunderbird zeigt beim Start einer Suche zuerst die gemerkten Treffer
      // der letzten Suche (je Postfach zwischengespeichert) und räumt erst am
      // Ende auf – über viele IMAP-Postfächer dauert das, und bis dahin standen
      // Mails ohne den Begriff in der Liste. Darum vor jeder Suche leeren.
      this.clearSearchCache(folder, [...new Set([...wrapper.searchFolders, ...scope])]);
      // Gloda-Treffer als gemerkte Treffer eintragen: Thunderbird zeigt sie
      // beim Start der Suche sofort, ergänzt nur neue Treffer (keine
      // doppelten Zeilen) und entfernt am Ende eines Postfachs, was die
      // Ordnersuche nicht bestätigt
      const seeded = this.glodaSeed(folder, hits, scope);
      wrapper.searchFolders = scope;
      // zweistufig: erst nur die Kopfzeilen (fast sofort), danach im
      // Hintergrund der Text (searchStageDone); mit Gloda-Treffern gleich
      // der Text – die erste Stufe nähme deren Texttreffer wieder heraus.
      // Einschränkung: Kopfzeilentreffer in Mails, die Gloda noch nicht kennt
      // (neu, Postfach mitten in der Erstindizierung), erscheinen dann erst,
      // wenn die Textsuche ihr Postfach erreicht (die Begriffe gelten für
      // alle Postfächer des Suchordners gemeinsam)
      // ohne freien Text oder mit „Message contains“ gibt es keine schnelle
      // erste Stufe nur über die Kopfzeilen
      const body = seeded > 0 || !term || searchFilterSpecs(this.mailSearchFilters).some(s => s.attrib == "Body");
      // Anhangname, Antwort des Index steht aus: nur diese Bedingung (trifft
      // keine Mail), ohne Mails von der Platte zu lesen
      const waiting = !!this.searchAttach && !this.searchAttach.hits;
      wrapper.searchTerms = waiting ? [this.attachmentTerm(wrapper.searchTermsSession)]
        : this.searchTerms(wrapper.searchTermsSession, term, body);
      wrapper.onlineSearch = false;
      MailServices.accounts.saveVirtualFolders();
      run.stage = waiting ? "index" : body ? "body" : "headers";
      run.start = Date.now();
      debugLog("search: gloda", hits ? `${seeded} hits` : "off", "after", run.start - run.created, "ms");
      a3.document.documentElement.setAttribute("mc-search-stage", run.stage);
      if (seeded > 0) {
        a3.document.documentElement.setAttribute("mc-search-gloda", seeded);
      }
      if (this.isSearchFolder(a3.gFolder) && a3.gViewWrapper?.search && !this.searchScopeChanged) {
        // Suche läuft schon: neue Begriffe direkt in die Ansicht
        a3.gViewWrapper.search.virtualFolderTerms = this.searchViewTerms(wrapper) || wrapper.searchTerms;
      } else {
        this.searchScopeChanged = false;
        if (a3.gFolder && !this.isSearchFolder(a3.gFolder)) {
          this.searchPrevURI = a3.gFolder.URI;
        }
        wrapper.cleanUpMessageDatabase();
        const viewWrapper = (a3.wrappedJSObject || a3).gViewWrapper;
        if (this.isSearchFolder(a3.gFolder) && viewWrapper) {
          // anderer Bereich bei laufender Suche: Thunderbird öffnet denselben Suchordner nicht neu über die
          // Ordnerliste (Zeile schon gewählt), darum die Ansicht direkt mit den neuen Postfächern öffnen
          viewWrapper.open(folder);
        } else {
          a3.displayFolder(folder.URI);
        }
        // frisch angelegt: die Ordnerliste hat die Zeile evtl. erst gleich (nur solange hier noch gesucht wird; ohne
        // Text zählen die Kapseln, sonst öffnete sich der Suchordner nach dem Leeren wieder)
        if (!this.isSearchFolder(a3.gFolder)) {
          top.setTimeout(() => {
            if (this.mailSearchTerm == term && (term || this.mailSearchFilters.length) && this.ownsSearch(a3)) {
              a3.displayFolder(folder.URI);
            }
          }, 300);
        }
      }
      this.clearSearchSelection(a3);
    }
  }

  // Neuer Begriff oder Bereich: keine Mail gewählt, rechts „No Message
  // Selected“. Die Ansicht wird dabei direkt neu gefüllt, ohne Thunderbirds
  // Ordnerwechsel, der die Mailansicht sonst leert: die alte Mail blieb rechts
  // stehen, auch wenn sie nicht unter den Treffern war. Die gemerkte Auswahl
  // muss mit weg, Thunderbird stellte sie nach dem Laden wieder her
  clearSearchSelection(a3) {
    const win = a3.wrappedJSObject || a3;
    win.threadPane?.forgetSavedSelection();
    if (win.threadTree && win.gDBView?.numSelected) {
      win.threadTree.selectedIndex = -1;
    }
    win.messagePane?.clearAll();
    // Antworten, Archivieren, Löschen … fragen Thunderbird nur bei Auswahl, Ordnerwechsel und Laden einer Mail: beim
    // Wechsel des Bereichs kommt nichts davon, sie blieben aktiv (alle Knöpfe: Löschen und Junk sind eigene Arten)
    for (const b of win.top?.document.querySelectorAll("#unifiedToolbarContent button") || []) {
      b.onCommandContextChange?.();
    }
  }

  // Gloda aktiv (Thunderbirds Einstellung „Globale Suche und Indizierung“)
  glodaEnabled() {
    return Services.prefs.getBoolPref("mailnews.database.global.indexer.enabled", false);
  }

  // Treffer aus Gloda je Postfach (Ordner-URI → Nachrichtennummern), zum
  // Begriff oder zu den Adressen eines Kontakts (von und an ihn); null, wenn
  // Gloda nicht oder nicht rechtzeitig antwortet
  glodaHits(term, addresses = null) {
    return new Promise(resolve => {
      let timer = null;
      const finish = value => {
        clearTimeout(timer);
        resolve(value);
      };
      // Begriff als Wortfolge, das letzte Wort darf weitergehen („rechn“ →
      // „Rechnung“); Anführungszeichen und Sterne hätten im Volltext-Index
      // eigene Bedeutung
      const words = term.replace(/["*]/g, " ").trim().split(/\s+/).filter(Boolean);
      if (!words.length && !addresses) {
        finish(null);
        return;
      }
      timer = setTimeout(() => finish(null), GLODA_WAIT_MS);
      try {
        const { Gloda } = ChromeUtils.importESModule("resource:///modules/gloda/GlodaPublic.sys.mjs");
        const { GlodaConstants } = ChromeUtils.importESModule("resource:///modules/gloda/GlodaConstants.sys.mjs");
        const ask = fill => {
          const query = Gloda.newQuery(GlodaConstants.NOUN_MESSAGE);
          fill(query);
          query.orderBy("-date");
          query.limit(GLODA_LIMIT);
          query.getCollection({
            onItemsAdded() {},
            onItemsModified() {},
            onItemsRemoved() {},
            onQueryCompleted: collection => {
              const hits = new Map();
              for (const msg of collection.items) {
                const uri = msg.folderURI;
                const key = msg.messageKey;
                if (uri && key != null) {
                  if (!hits.has(uri)) {
                    hits.set(uri, []);
                  }
                  hits.get(uri).push(key);
                }
              }
              finish(hits);
            },
          });
        };
        if (!addresses) {
          ask(query => query.fulltextMatches(`"${words.join(" ")}*"`));
          return;
        }
        const who = Gloda.newQuery(GlodaConstants.NOUN_IDENTITY);
        who.kind("email");
        who.value(...addresses.map(a => a.toLowerCase()));
        who.getCollection({
          onItemsAdded() {},
          onItemsModified() {},
          onItemsRemoved() {},
          onQueryCompleted: ids => {
            if (!ids.items.length) {
              finish(null);
              return;
            }
            try {
              ask(query => query.involves(...ids.items));
            } catch (e) {
              log("search gloda error", e);
              finish(null);
            }
          },
        });
      } catch (e) {
        log("search gloda error", e);
        finish(null);
      }
    });
  }

  // Abfrage der Mails, deren Anhangnamen infrage kommen. Bewusst nicht über
  // „attachmentNamesMatch“: der Volltext-Index kürzt Wörter auf ihren Stamm
  // („meetin“ findet „Meeting.pdf“ nicht) und trennt nicht am Unterstrich
  // („2026“ findet „Rechnung_2026.pdf“ nicht; gemessen mit Thunderbird 162).
  // Gelesen werden nur Mails mit Anhang (Merkmal „attachmentTypes“)
  attachmentStatement(values) {
    const { GlodaDatastore } = ChromeUtils.importESModule("resource:///modules/gloda/GlodaDatastore.sys.mjs");
    const like = searchAttachLike(values);
    const statement = GlodaDatastore.asyncConnection.createAsyncStatement(
      `SELECT folderLocations.folderURI, messages.messageKey, messages.headerMessageID, messagesText.attachmentNames
        FROM messages
        JOIN folderLocations ON folderLocations.id = messages.folderID
        JOIN messagesText ON messagesText.docid = messages.id
        WHERE messages.id IN (SELECT messageID FROM messageAttributes WHERE attributeID IN
            (SELECT id FROM attributeDefinitions WHERE name = 'attachmentTypes'))
          AND messages.deleted = 0 AND messages.messageKey IS NOT NULL
          ${like.map((_, i) => `AND messagesText.attachmentNames LIKE ?${i + 1} ESCAPE '/'`).join(" ")}`);
    like.forEach((pattern, i) => statement.bindByIndex(i, pattern));
    return statement;
  }

  // Mails mit passendem Anhangnamen aus dem Suchindex: Nachrichtennummer →
  // [{ uri, id }] (Postfach und Message-ID). Endet immer: abgeschaltet,
  // gescheitert oder abgebrochen gibt es keine Treffer
  attachmentHits(values) {
    return new Promise(resolve => {
      const hits = new Map();
      let failed = false;
      let cancel = null;
      const finish = ok => {
        if (cancel && this.cancelAttachmentQuery === cancel) {
          this.cancelAttachmentQuery = null;
        }
        resolve(ok ? hits : new Map());
      };
      if (!this.glodaEnabled()) {
        finish(false);
        return;
      }
      try {
        const statement = this.attachmentStatement(values);
        const pending = statement.executeAsync({
          handleResult: result => {
            try {
              for (let row = result.getNextRow(); row; row = result.getNextRow()) {
                if (searchAttachMatch(row.getResultByIndex(3), values)) {
                  const key = row.getResultByIndex(1);
                  if (!hits.has(key)) {
                    hits.set(key, []);
                  }
                  hits.get(key).push({ uri: row.getResultByIndex(0), id: row.getResultByIndex(2) });
                }
              }
            } catch (e) {
              failed = true;
              log("search attachment row error", e);
            }
          },
          handleError: e => log("search attachment error", e.message),
          handleCompletion: reason => finish(!failed && reason == Ci.mozIStorageStatementCallback.REASON_FINISHED),
        });
        statement.finalize();
        cancel = this.cancelAttachmentQuery = () => {
          this.cancelAttachmentQuery = null;
          pending.cancel();
        };
      } catch (e) {
        log("search attachment error", e);
        finish(false);
      }
    });
  }

  // Gloda-Treffer im Suchbereich als gemerkte Treffer des Suchordners
  // eintragen (nur Mails, die es im Postfach noch gibt); liefert die Anzahl
  glodaSeed(searchFolder, hits, scope) {
    let count = 0;
    if (!hits?.size) {
      return count;
    }
    for (const f of scope) {
      const keys = hits.get(f.URI);
      if (!keys?.length) {
        continue;
      }
      try {
        const db = f.msgDatabase;
        const found = [...new Set(keys)].filter(k => db.containsKey(k)).sort((a, b) => a - b);
        if (found.length) {
          db.refreshCache(searchFolder.URI, found);
          count += found.length;
        }
      } catch (e) {
        log("search gloda seed error", f.URI, e);
      }
    }
    return count;
  }

  // Zweite Stufe der Suche: sind die Kopfzeilen durch, dieselbe Suche mit dem
  // Text dazu. Thunderbird zeigt dabei sofort die gemerkten Treffer der ersten
  // Stufe (je Postfach zwischengespeichert, alle passen weiter) und ergänzt
  // nur die neuen – keine doppelten Zeilen; Mails mit Treffer in den
  // Kopfzeilen liest es nicht noch einmal von der Platte. Pausiert beim
  // Scrollen wie jede Suche (hookSearchPause); ein neuer Begriff oder ein
  // Ordnerwechsel startet wieder mit Stufe eins (mailSearch).
  hookSearchStages(win) {
    const onLoaded = () => win.setTimeout(() => this.searchStageDone(win), 0);
    win.addEventListener("allMessagesLoaded", onLoaded);
    this.addWinRestorer(win, () => {
      win.removeEventListener("allMessagesLoaded", onLoaded);
      win.document.documentElement.removeAttribute("mc-search-stage");
      win.document.documentElement.removeAttribute("mc-search-gloda");
    });
  }

  searchStageDone(win) {
    const run = this.searchRun;
    const root = win.document.documentElement;
    // (Xray-Hülle: Getter wie „searching“ nur am Objekt der Seite sichtbar)
    const page = win.wrappedJSObject || win;
    const view = page.gViewWrapper;
    if (!run || run.stage == "index" || run.term != this.mailSearchTerm || root.getAttribute("mc-search-stage") != run.stage ||
        !this.isSearchFolder(win.gFolder) || !view?.search || view.searching) {
      return;
    }
    const ms = Date.now() - run.start;
    if (run.stage == "body") {
      log("search: body done", ms, "ms,", page.gDBView?.rowCount, "hits");
      this.searchRun = null;
      root.removeAttribute("mc-search-stage");
      return;
    }
    log("search: headers done", ms, "ms,", page.gDBView?.rowCount, "hits");
    try {
      const { VirtualFolderHelper } = ChromeUtils.importESModule("resource:///modules/VirtualFolderWrapper.sys.mjs");
      const wrapper = VirtualFolderHelper.wrapVirtualFolder(win.gFolder);
      const terms = this.searchTerms(wrapper.searchTermsSession, run.term, true);
      // erst im Ordner speichern: nur wenn die Begriffe der Ansicht dort
      // stehen, nimmt Thunderbird die gemerkten Treffer
      wrapper.searchTerms = terms;
      MailServices.accounts.saveVirtualFolders();
      run.stage = "body";
      run.start = Date.now();
      root.setAttribute("mc-search-stage", "body");
      // die Ansicht wird dabei neu angelegt und springt sonst nach oben –
      // weggescrollt: dort bleiben, auch wenn die Suche fertig ist
      const tree = win.threadTree;
      const pane = page.threadPane;
      const scrollTop = tree?.scrollTop || 0;
      view.search.virtualFolderTerms = terms;
      if (scrollTop > 0) {
        tree.scrollTop = scrollTop;
        if (pane) {
          pane.isFirstScroll = false;
          pane.scrollDetected = true;
        }
      }
    } catch (e) {
      log("search body stage error", e);
      this.searchRun = null;
      root.removeAttribute("mc-search-stage");
    }
  }

  clearSearchCache(searchFolder, folders) {
    for (const f of folders) {
      try {
        f.msgDatabase?.refreshCache(searchFolder.URI, []);
      } catch {} // gewollt: Ordner ohne Datenbank, nichts zu leeren
    }
  }

  // Geburtstage aus dem Adressbuch als eigener Kalender wie bei Apple:
  // nur im Speicher und schreibgeschützt, bei jedem Start und bei Änderungen
  // an Kontakten neu gefüllt; synchronisiert nirgendwohin. Ein-/Ausblenden
  // über das Häkchen in der Kalenderliste. Beim Deaktivieren oder
  // Deinstallieren wird er wieder entfernt.
  hookBirthdays() {
    let timer = null;
    // nie zwei Abgleiche zugleich: sonst setzt das Ende des ersten den
    // Kalender schreibgeschützt, während der zweite noch einträgt, und es
    // fehlen Geburtstage. Kommt währenddessen eine Änderung, läuft danach
    // genau ein weiterer Abgleich
    let running = false, again = false;
    let gone = false; // abgeschaltet oder abgebaut: kein Abgleich mehr, er legte den entfernten Kalender wieder an
    const run = async () => {
      if (gone) {
        return;
      }
      if (running) {
        again = true;
        return;
      }
      running = true;
      try {
        do {
          again = false;
          await this.syncBirthdays().catch(e => log("birthdays error", e));
        } while (again && !gone);
      } finally {
        running = false;
      }
    };
    const schedule = (ms = 3000) => {
      clearTimeout(timer);
      timer = setTimeout(run, ms);
    };
    // Den Kalender selbst gleich anlegen, die Geburtstage erst nach 9 s: im frischen Profil ist Thunderbirds „Home“
    // ausgeschaltet, ohne eingeschalteten Kalender gilt der Kalender als deaktiviert (calendar-deactivated) und die
    // Today-Pane ist weg. Kam „Geburtstage“ erst mit dem Abgleich, erschien sie 9 s nach dem Start und nahm einem
    // vorher geöffneten Bereich die Breite (gemessen: Adressbuch kurz nach dem Start, Inhalt 1429 → 1148 px).
    // Beim Start von Thunderbird läuft halo.spaces oft vor dessen Kalenderverwaltung (noch ohne Kalenderliste):
    // dann im kurzen Takt warten, bis sie steht, höchstens bis zum Abgleich
    let earlyTimer = null;
    const early = (tries = 0) => {
      if (gone) {
        return;
      }
      try {
        const { cal } = ChromeUtils.importESModule("resource:///modules/calendar/calUtils.sys.mjs");
        if (cal.manager.wrappedJSObject?.mCache) {
          this.birthdayCalendar();
        } else if (tries < 85) {
          earlyTimer = setTimeout(() => early(tries + 1), 100);
        }
      } catch (e) {
        log("birthdays calendar error", e);
      }
    };
    early();
    schedule(9000);
    const topics = ["addrbook-contact-created", "addrbook-contact-updated", "addrbook-contact-deleted", "addrbook-directory-created", "addrbook-directory-deleted"];
    const obs = { observe: () => schedule() };
    for (const topic of topics) {
      Services.obs.addObserver(obs, topic);
    }
    const prefObs = { observe: () => schedule(200) };
    Services.prefs.addObserver(BDAY_PREF, prefObs);
    // Deaktivieren/Deinstallieren: Kalender entfernen (beim Beenden oder
    // Update bleibt er, sonst bekäme er jedes Mal eine neue Kennung)
    const { AddonManager } = ChromeUtils.importESModule("resource://gre/modules/AddonManager.sys.mjs");
    // (dabei auch den versteckten Suchordner entfernen – ohne halo.spaces
    // stünde er sonst sichtbar unter „Lokale Ordner“)
    const goodbye = addon => {
      if (addon.id == "mail-cards@sebastian.local") {
        gone = true;
        this.removeBirthdayCalendar();
        this.removeSearchFolder();
        restorePersonalBookName();
        restoreUserPrefs();
        Promise.resolve(EarlyTheme.syncing).then(() => EarlyTheme.remove()).catch(e => log("early theme remove error", e));
        ToolbarStart.forget();
      }
    };
    // Einstellungen erst aufräumen, wenn die Deinstallation wirklich
    // geschieht – „Entfernen“ in den Add-ons lässt sich noch rückgängig
    // machen. Der Beobachter bleibt dafür über das Abschalten hinaus
    // angemeldet und meldet sich danach selbst ab
    // (auch nach dem Abschalten: wer erst abschaltet und dann entfernt, soll nichts von halo.spaces zurücklassen;
    // wieder einschalten nimmt den Beobachter zurück)
    const watcher = uninstallWatcher(AddonManager, "mail-cards@sebastian.local", cleanupAfterUninstall);
    const disabling = addon => {
      goodbye(addon);
      watcher.arm(addon);
    };
    const addonListener = { onDisabling: disabling, onUninstalling: disabling };
    AddonManager.addAddonListener(addonListener);
    this.restorers.push(() => {
      gone = true;
      clearTimeout(timer);
      clearTimeout(earlyTimer);
      for (const topic of topics) {
        Services.obs.removeObserver(obs, topic);
      }
      Services.prefs.removeObserver(BDAY_PREF, prefObs);
      AddonManager.removeAddonListener(addonListener);
    });
  }

  removeSearchFolder() {
    try {
      // laufende Index-Abfrage: ihre Antwort startet keine Suche mehr
      this.searchRun = null;
      this.cancelAttachmentQuery?.();
      for (const folder of [this.searchFolder(false), this.starredFolder(false), this.scheduledFolder(false), ...this.accountStarredFolders(false)]) {
        folder?.parent?.propagateDelete(folder, true);
      }
      MailServices.accounts.saveVirtualFolders();
    } catch (e) {
      log("search folder remove error", e);
    }
  }

  removeBirthdayCalendar() {
    try {
      const { cal } = ChromeUtils.importESModule("resource:///modules/calendar/calUtils.sys.mjs");
      const calendar = cal.manager.getCalendarById(Services.prefs.getStringPref(BDAY_CAL_PREF, ""));
      if (calendar) {
        cal.manager.unregisterCalendar(calendar);
      }
    } catch (e) {
      log("birthdays remove error", e);
    }
    Services.prefs.clearUserPref(BDAY_CAL_PREF);
  }

  // Kalender „Geburtstage“ – wie bei Apple immer vorhanden (auch ohne
  // Geburtstage), damit er sich in der Kalenderliste ein- und ausblenden lässt
  birthdayCalendar() {
    const { cal } = ChromeUtils.importESModule("resource:///modules/calendar/calUtils.sys.mjs");
    let calendar = cal.manager.getCalendarById(Services.prefs.getStringPref(BDAY_CAL_PREF, ""));
    if (!calendar) {
      calendar = cal.manager.createCalendar("memory", Services.io.newURI("moz-memory-calendar://"));
      calendar.name = tr("Birthdays");
      calendar.setProperty("color", "#FF2D55");
      calendar.setProperty("suppressAlarms", true);
      cal.manager.registerCalendar(calendar);
      Services.prefs.setStringPref(BDAY_CAL_PREF, calendar.id);
    }
    return calendar;
  }

  async syncBirthdays() {
    const { cal } = ChromeUtils.importESModule("resource:///modules/calendar/calUtils.sys.mjs");
    const { CalEvent } = ChromeUtils.importESModule("resource:///modules/CalEvent.sys.mjs");
    const { CalRecurrenceInfo } = ChromeUtils.importESModule("resource:///modules/CalRecurrenceInfo.sys.mjs");
    // Ein-/Ausblenden wie bei Apple Kalender über das Häkchen am Kalender
    // „Geburtstage“ in der Kalenderliste. Die frühere Option (Pref aus)
    // blendet ihn einmal aus und wird dann gelöscht
    let hide = false;
    if (Services.prefs.prefHasUserValue(BDAY_PREF)) {
      hide = !Services.prefs.getBoolPref(BDAY_PREF, true);
      Services.prefs.clearUserPref(BDAY_PREF);
    }
    // Geburtstage einsammeln (lokale Adressbücher; doppelte Kontakte einmal)
    const found = new Map();
    for (const dir of MailServices.ab.directories) {
      if (dir.isRemote) {
        continue; // LDAP o. Ä. – nicht komplett durchgehen
      }
      let cards = [];
      try {
        cards = dir.childCards;
      } catch {
        continue;
      }
      for (const card of cards) {
        if (card.isMailList) {
          continue;
        }
        let entry = null;
        try {
          entry = card.vCardProperties?.getFirstEntry("bday");
        } catch {} // gewollt: Karte ohne lesbare vCard, dann ohne Geburtstag
        const value = String(entry?.value || "");
        const m = value.match(/^(?:(\d{4})|--)-?(\d{2})-?(\d{2})/);
        if (!m) {
          continue;
        }
        // Apple (Kontakte/iCloud) speichert Geburtstage ohne Jahr als 1604 mit
        // X-APPLE-OMIT-YEAR – das ist kein Geburtsjahr (auch ohne den Parameter)
        const omit = entry.params?.["x-apple-omit-year"];
        const year = m[1] && m[1] != omit && Number(m[1]) > 1604 ? Number(m[1]) : null;
        const name = (card.displayName || `${card.firstName || ""} ${card.lastName || ""}`).trim() || card.primaryEmail;
        if (!name) {
          continue;
        }
        const key = `${name.toLocaleLowerCase()}|${m[2]}${m[3]}`;
        if (!found.has(key) || (!found.get(key).year && year)) {
          found.set(key, { name, year, month: Number(m[2]), day: Number(m[3]) });
        }
      }
    }
    const calendar = this.birthdayCalendar();
    if (hide) {
      // wie das Häkchen: aus der sichtbaren Kalendersammlung jedes Fensters nehmen
      for (const win of Services.wm.getEnumerator("mail:3pane")) {
        try {
          cal.view.getCompositeCalendar(win).removeCalendar(calendar);
        } catch {} // gewollt: Fenster ohne Kalender oder schon geschlossen
      }
      calendar.deleteProperty("calendar-main-in-composite");
    }
    calendar.readOnly = false;
    try {
      for (const item of await calendar.getItemsAsArray(Ci.calICalendar.ITEM_FILTER_ALL_ITEMS, 0, null, null)) {
        await calendar.deleteItem(item);
      }
      for (const b of found.values()) {
        const e = new CalEvent();
        e.id = `halo-bday-${b.month}-${b.day}-${b.name}`;
        e.title = tr("{name}’s Birthday", { name: b.name });
        const start = cal.createDateTime();
        start.resetTo(b.year || 2000, b.month - 1, b.day, 0, 0, 0, cal.dtz.floating);
        start.isDate = true;
        const end = start.clone();
        end.day += 1;
        e.startDate = start;
        e.endDate = end;
        e.setProperty("TRANSP", "TRANSPARENT");
        const info = new CalRecurrenceInfo(e);
        const rule = cal.createRecurrenceRule();
        rule.type = "YEARLY";
        rule.interval = 1;
        // 29. Februar: jährlich am letzten Februartag, sonst fiele er nach
        // RFC 5545 in Nicht-Schaltjahren aus (Apple zeigt ihn am 28.2.)
        if (b.month == 2 && b.day == 29) {
          rule.setComponent("BYMONTH", [2]);
          rule.setComponent("BYMONTHDAY", [-1]);
        }
        info.appendRecurrenceItem(rule);
        e.recurrenceInfo = info;
        if (b.year) {
          e.setProperty("DESCRIPTION", tr("Born {year}", { year: b.year }));
        }
        await calendar.addItem(e);
      }
    } finally {
      calendar.readOnly = true;
    }
    log("birthdays", { count: found.size });
  }

  // Wie Apple Mail: Eine zugeklappte Konversation zeigt Vorschau und Bild der
  // neuesten Nachricht, nicht der ersten. Aufgeklappt hat jede Zeile ihre eigene.
  // Dieselbe Mail (gleiche Message-ID) mehrfach – etwa Gmail-Labels in „Alle
  // Posteingänge“, Kopien in mehreren Ordnern oder in Suchergebnissen: wie
  // Apple Mail nur die erste Karte zeigen, weitere Kopien in derselben
  // Konversation bzw. direkt dahinter blendet das CSS aus (data-mc-dup)
  // Eine laufende Suche (Suchfeld, Sammelordner) arbeitet Thunderbird in
  // Zeitscheiben auf dem Hauptthread ab – über viele Postfächer mit Tausenden
  // Treffern kam dabei jedes zweite Bild der Liste 50–70 ms zu spät, das
  // Scrollen ruckelte, bis die Suche fertig war. Darum die Suche anhalten,
  // solange gescrollt wird, und 300 ms nach der letzten Bewegung weiterlaufen
  // lassen (die Treffer kommen dann wie gewohnt nach). Dasselbe beim Scrollen
  // in einer Mail oder Konversation, auch im eigenen Fenster
  // (hookMessageSearchPause): dort lief die Suche weiter und nahm dem Text
  // bei jedem zweiten Bild die Zeit
  hookSearchPause(win) {
    const tree = win.threadTree;
    let paused = null;
    let timer = null;
    const resume = () => {
      win.clearTimeout(timer);
      timer = null;
      const session = paused;
      paused = null;
      try {
        session?.resumeSearch();
      } catch (e) {
        log("search resume error", e);
      }
    };
    const onScroll = () => {
      if (!paused) {
        // (durch die Xray-Hülle des Fensters wären die Getter „searching“
        // und „session“ unsichtbar – darum das Objekt der Seite selbst)
        const wrapper = (win.wrappedJSObject || win).gViewWrapper;
        const session = wrapper?.searching ? wrapper.search?.session : null;
        if (!session) {
          return;
        }
        try {
          session.pauseSearch();
        } catch {
          return;
        }
        paused = session;
      }
      win.clearTimeout(timer);
      timer = win.setTimeout(resume, 300);
    };
    tree.addEventListener("scroll", onScroll, { passive: true, capture: true });
    tree.addEventListener("wheel", onScroll, { passive: true });
    // Scrollen in einer Mail hält die Suchen aller Mailansichten an
    this.searchPausers.add(onScroll);
    const drop = () => this.searchPausers.delete(onScroll);
    win.addEventListener("unload", drop, { once: true });
    // Konversation: das Feld mit den Karten scrollt in der Mailansicht selbst (Einfangen: „scroll“ steigt nicht auf)
    const onConversation = event => event.target?.id == "mcConversation" && onScroll();
    win.document.addEventListener("scroll", onConversation, { passive: true, capture: true });
    this.addWinRestorer(win, () => {
      tree.removeEventListener("scroll", onScroll, { capture: true });
      tree.removeEventListener("wheel", onScroll);
      win.document.removeEventListener("scroll", onConversation, { capture: true });
      win.removeEventListener("unload", drop);
      drop();
      if (paused) {
        resume();
      }
    });
  }

  // Einzelne Mail (Leseansicht, Karte einer Konversation, eigenes Fenster):
  // der Text scrollt im Inhaltsfenster, dessen Ereignisse kommen am
  // Browser-Element an
  hookMessageSearchPause(doc) {
    const pane = doc?.getElementById("messagepane");
    if (!pane || pane.__mcSearchPause) {
      return;
    }
    pane.__mcSearchPause = true;
    const onScroll = () => {
      for (const pause of this.searchPausers) {
        pause();
      }
    };
    pane.addEventListener("scroll", onScroll, { passive: true, capture: true });
    pane.addEventListener("wheel", onScroll, { passive: true, capture: true });
    this.addWinRestorer(doc.defaultView, () => {
      pane.removeEventListener("scroll", onScroll, { capture: true });
      pane.removeEventListener("wheel", onScroll, { capture: true });
      delete pane.__mcSearchPause;
    });
  }

  isDuplicateRow(row) {
    return isDuplicateAt(row.view, row._index, (this._rowMemo ??= new WeakMap()));
  }

  // dieselbe Abfrage ohne Zeile, nur mit Zeilennummer (Auswahl und Tastatur der Mailliste, dupSelect)
  isDuplicateIndex(view, index) {
    return isDuplicateAt(view, index, (this._rowMemo ??= new WeakMap()));
  }

  // Unterhaltung (Variante A2, Maintainer 1.12.2026): an der ersten Karte
  // die Zahl der Mails für den Knopf rechts (data-mc-count, CSS ::after);
  // jede Karte einer gewählten Unterhaltung bekommt data-mc-conv-sel (die
  // Fläche der Antworten wird dann in der Akzentfarbe getönt, sonst grau)
  markConversation(win, row) {
    const twisty = row.querySelector("button.twisty");
    if (twisty) {
      let count = 0;
      if (row.classList.contains("children") && !(row.dataset.properties || "").split(" ").includes("thread-children")) {
        // Thunderbirds eigene Zahl der Antworten (fillRow setzt sie direkt davor)
        count = (win.document.l10n?.getAttributes(row.querySelector(".thread-replies"))?.args?.count ?? 0) + 1;
        if (count < 2) {
          try {
            count = row.view.getThreadContainingIndex(row._index).numChildren;
          } catch {} // gewollt: ohne Faden keine Zahl
        }
      }
      if (count > 1) {
        twisty.setAttribute("data-mc-count", count);
      } else {
        twisty.removeAttribute("data-mc-count");
      }
    }
    const roots = this.selectedConversations(win);
    row.toggleAttribute("data-mc-conv-sel", roots.size > 0 && roots.has(conversationRoot(row.view, row._index)));
  }

  // Erste Zeilen der Unterhaltungen, in denen gerade etwas gewählt ist; je
  // Auswahl und Zeilenzahl einmal berechnet (fillRow fragt für jede Zeile).
  // Nur in der Ansicht nach Unterhaltungen; bei sehr großer Auswahl (alles
  // markiert) keine Tönung
  selectedConversations(win) {
    const tree = win.threadTree, view = tree?.view;
    let indices = [];
    try {
      indices = win.gViewWrapper?.showThreaded && !win.gViewWrapper.showGroupedBySort ? tree.selectedIndices : [];
    } catch {} // gewollt: Ansicht im Aufbau, dann keine Tönung
    const key = indices.length > 200 ? "" : indices.join(",") + "|" + (view?.rowCount ?? 0);
    const cache = (win.__mcConvSel ??= { key: null, roots: new Set() });
    if (cache.key !== key) {
      cache.key = key;
      cache.roots = new Set(key ? indices.map(i => conversationRoot(view, i)).filter(i => i >= 0) : []);
    }
    return cache.roots;
  }

  // Auswahl geändert: Merkmal an den sichtbaren Karten nachziehen
  updateConversationSelection(win) {
    const roots = this.selectedConversations(win);
    for (const row of win.document.querySelectorAll('#threadTree tr[is="thread-card"]')) {
      if (row.view && !rowGone(row)) {
        row.toggleAttribute("data-mc-conv-sel", roots.size > 0 && roots.has(conversationRoot(row.view, row._index)));
      }
    }
  }

  hdrForRow(row) {
    let hdr;
    try {
      hdr = row.view.getMsgHdrAt(row._index);
    } catch {
      return null;
    }
    if (!hdr || !row.classList.contains("children") || !row.classList.contains("collapsed")) {
      return hdr;
    }
    try {
      return latestInThread(row.view, row._index, hdr, (this._rowMemo ??= new WeakMap()));
    } catch {
      return hdr;
    }
  }

  // Mailkopf: dasselbe Absenderbild wie in der Karte (Logo, Foto oder
  // Initialen mit Verlauf) statt Thunderbirds einzelnem Buchstaben
  // Andere Mail: die Einladungsleiste der vorigen gleich zuklappen (aus hookHeaderAvatar). Über wrapFn, damit das
  // Abschalten ohne Neustart in jeder Reihenfolge Thunderbirds displayMessage zurückbringt, auch wenn die
  // Konversations-Hülle des eigenen Fensters (hookWindowConversation) darunter oder darüber liegt; ihr Kennzeichen
  // __mcConv geht auf die äußere Funktion über, sonst legte hookWindowConversation eine zweite an. Gibt restore zurück
  hookImipReset(win) {
    if (typeof win.displayMessage != "function") {
      return () => {};
    }
    const { outer, restore } = wrapFn(win, "displayMessage", orig => function (uri, ...rest) {
      if (uri != win.gMessageURI) {
        try {
          win.calImipBar?.resetBar();
        } catch (e) {
          log("imip reset error", e);
        }
      }
      return orig.call(this, uri, ...rest);
    });
    outer.__mcConv = outer.__mcOrig.__mcConv;
    return restore;
  }

  hookHeaderAvatar(doc) {
    const win = doc?.defaultView;
    if (!win || doc.__mcHdrAvatar || !Services.prefs.getBoolPref("extensions.mailcards.bundledTheme", true)) {
      return;
    }
    doc.__mcHdrAvatar = true;
    this.headerDocs.add(doc); // Kontaktbilder ein/aus: Bild im Mailkopf neu befüllen
    // (beim Schließen wieder heraus: addWinRestorer verwirft seinen Aufräumer dann nur, und die Sammlung hielte
    //  das Dokument samt Mailansicht des geschlossenen Tabs bis zum Beenden fest)
    win.addEventListener("unload", () => this.headerDocs.delete(doc), { once: true });
    const run = () => {
      // vor der Prüfung unten: Thunderbird schreibt das Datum auch beim Neuladen derselben Mail neu
      this.writeHeaderDate(doc);
      const box = doc.querySelector("#fromRecipient0 .recipient-avatar");
      const hdr = win.gMessage;
      // Thunderbird befüllt das Bild bei Adressbuch-Änderungen (Stern im
      // Mailkopf, CardDAV) neu – mit seinem Buchstaben (<span>) oder Foto
      // (<img data-l10n-id>); fillAvatar erzeugt beides nie. Dann neu befüllen.
      const foreign = box?.querySelector(":scope > span, :scope > img[data-l10n-id]");
      if (!box || !hdr || (box.dataset.mcFor == hdr.messageId && !foreign)) {
        return;
      }
      const same = box.dataset.mcFor == hdr.messageId;
      if (foreign) {
        box.replaceChildren();
      }
      box.dataset.mcFor = hdr.messageId;
      box.classList.add("mc-hdr-avatar");
      try {
        this.fillAvatar(box, hdr);
        if (!same) {
          this.decorateHeader(doc, hdr);
        }
      } catch (e) {
        log("header avatar error", e);
      }
    };
    let pending = false;
    // Empfänger wie Apple Mail: nur der Name, die Adresse als Tooltip beim
    // Überfahren (ohne Namen bleibt die Adresse stehen – beim Absender wie in
    // der Liste der Name aus der Domain, „rueckgabe@amazon.de“ → „Amazon“)
    const shorten = () => {
      for (const li of doc.querySelectorAll("#messageHeader li.header-recipient")) {
        const email = li.emailAddress || "";
        // bei eigenen Adressen (mehrere Identitäten, kein Kontakt) schreibt
        // Thunderbird „Name <Adresse>“ – davon nur den Namen (eine andere Adresse gehört zum Namen und bleibt stehen)
        let name = (li.displayName || "").trim().replace(/^"?(.*?)"?\s*<([^<>\s]+@[^<>\s]+)>$/,
          (all, own, address) => (address.toLowerCase() == email.toLowerCase() ? own : all)).trim();
        if (email && li.id.startsWith("fromRecipient")) {
          name = senderLabel(name, email.toLowerCase());
        }
        if (email && li.title != email) {
          li.title = email;
        }
        for (const el of [li.querySelector(".recipient-single-line"), li.querySelector(".recipient-multi-line-name")]) {
          if (el && name && el.textContent != name) {
            el.textContent = name;
          }
        }
      }
    };
    const mo = new win.MutationObserver(() => {
      if (!pending) {
        pending = true;
        win.setTimeout(() => {
          pending = false;
          run();
          shorten();
          this.keepDateInMeta(doc);
        }, 0);
      }
    });
    mo.observe(doc.getElementById("messageHeader") || doc.documentElement, { childList: true, subtree: true });
    // Neue Mail: eigener Kopf (Ordner, Hinweise, Bild) gleich mit Thunderbirds Kopf, im selben Schritt (onEndHeaders,
    // vor dem nächsten Bild) – über den Beobachter kam er erst eine Aufgabe später, dazwischen stand im ersten Bild
    // Thunderbirds neuer Kopf mit Ordner und Verteiler-Hinweis der vorigen Mail (gemessen nach einem Ordnerwechsel)
    const headerListener = {
      onStartHeaders() {},
      onEndHeaders() {
        try {
          run();
          shorten();
        } catch (e) {
          log("header listener error", e);
        }
      },
    };
    win.gMessageListeners?.push(headerListener);
    // Andere Mail: die Einladungsleiste der vorigen gleich zuklappen – Thunderbird tut das erst, wenn die neue Mail zu
    // laden beginnt (onStartHeaders, eine Aufgabe später); fiel ein Bild dazwischen, stand sie samt „Accept“ bei der
    // neuen Mail (gemessen rund 10 ms)
    const unhookImip = this.hookImipReset(win);
    shorten();
    run();
    this.hookNotificationLayout(doc);
    this.hookHoverActions(doc);
    this.hookAttachmentQuickLook(doc);
    this.addWinRestorer(win, () => {
      mo.disconnect();
      const at = win.gMessageListeners?.indexOf(headerListener) ?? -1;
      if (at >= 0) {
        win.gMessageListeners.splice(at, 1);
      }
      unhookImip();
      delete doc.__mcHdrAvatar;
      this.headerDocs.delete(doc);
      delete doc.__mcDateMoves;
      this.writeHeaderDate(doc, true);
      // Datum zurück an seinen Platz, eigene Elemente entfernen
      const meta = doc.getElementById("mcHdrMeta");
      const date = doc.getElementById("dateLabel");
      if (meta && date && doc.__mcDateHome) {
        doc.__mcDateHome.parent.insertBefore(date, doc.__mcDateHome.next?.parentNode == doc.__mcDateHome.parent ? doc.__mcDateHome.next : null);
      }
      meta?.__mcResize?.disconnect();
      meta?.remove();
      doc.__mcStarPlace?.disconnect();
      delete doc.__mcStarPlace;
      doc.querySelector(".mc-hdr-star")?.remove();
      doc.getElementById("mcListBanner")?.remove();
      doc.getElementById("mcCodeBanner")?.remove();
      for (const box of doc.querySelectorAll(".mc-hdr-avatar")) {
        box.classList.remove("mc-hdr-avatar", "mc-has-img", "mc-small");
        delete box.dataset.mcFor;
      }
    });
  }

  // Kontextmenü eines Anhangs: „Quick Look“ wie in Apple Mail. Die Vorschau
  // selbst ist Thunderbirds eigene (ab 158, nur macOS: echtes Quick-Look-
  // Fenster des Systems, auch per Leertaste in der Anhangsliste); ohne sie
  // (ESR 153, Windows, Linux) bleibt der Eintrag verborgen
  hookAttachmentQuickLook(doc) {
    const win = doc.defaultView;
    const popup = doc.getElementById("attachmentItemContext");
    const open = doc.getElementById("context-openAttachment");
    if (!win || !popup || !open || doc.getElementById("mcContextQuickLook")) {
      return;
    }
    const item = doc.createXULElement("menuitem");
    item.id = "mcContextQuickLook";
    item.setAttribute("label", tr("Quick Look"));
    open.after(item);
    const available = () => {
      try {
        return !!win.gQuickLookManager?.isAvailable;
      } catch {
        return false;
      }
    };
    const chosen = () => {
      const list = doc.getElementById("attachmentList");
      const first = (popup.attachments || [])[0];
      const items = list ? [...list.querySelectorAll("richlistitem")] : [];
      return { list, index: Math.max(0, items.findIndex(i => i.attachment == first)), first };
    };
    const onShowing = event => {
      if (event.target != popup) {
        return;
      }
      const { first } = chosen();
      item.hidden = !available() || !first || first.isDeleted || !first.hasFile;
    };
    // direkt statt über Thunderbirds Ereignis „quicklook“: dafür hängt
    // Thunderbird bei jeder Mail mit Anhängen einen weiteren Empfänger an –
    // nach einigen Mails ging die Vorschau mehrmals auf und wieder zu
    const onCommand = () => {
      const { index } = chosen();
      const atts = win.currentAttachments || [];
      if (atts.length) {
        win.gQuickLookManager?.toggle(atts, index);
      }
    };
    popup.addEventListener("popupshowing", onShowing);
    item.addEventListener("command", onCommand);
    this.addWinRestorer(win, () => {
      popup.removeEventListener("popupshowing", onShowing);
      item.remove();
    });
  }

  // Aktionen beim Überfahren wie Apple Mail: Fährt die Maus über die
  // geöffnete Mail (Kopf oder Text), erscheint mittig auf der Linie unter dem
  // Kopf eine kleine Kapsel mit Löschen | Antworten, Allen antworten,
  // Weiterleiten. Ein-/Ausblenden über :hover im CSS (userChrome.css); die
  // Befehle laufen über Thunderbirds commandController der Leseansicht – wie
  // die Knöpfe im Mailkopf, also auch mit Rückgängig und Folgemail.
  hookHoverActions(doc) {
    const win = doc.defaultView;
    // in den Kopf selbst: die Kapsel liegt ganz darin (#msgHeaderView reicht
    // je nach Version weiter nach unten als die Linie unter dem Kopf)
    const header = doc.getElementById("messageHeader") || doc.getElementById("msgHeaderView");
    if (!win || !header || doc.getElementById("mcHoverActions")) {
      return;
    }
    // in den Karten der Konversationsansicht wirken Thunderbirds Befehle auf
    // die Auswahl der Mailliste (Löschen träfe die gewählte Mail bzw. den
    // ganzen Faden) – dort wirken die Knöpfe direkt auf die Mail der Karte
    let card = null;
    try {
      card = win.frameElement?.classList?.contains("mc-conv-browser") ? win.frameElement.closest(".mc-conv-card") : null;
    } catch {} // gewollt: kein Zugriff auf das Rahmenelement, dann normale Mailansicht
    const X = "http://www.w3.org/1999/xhtml";
    const box = doc.createElementNS(X, "div");
    box.id = "mcHoverActions";
    const buttons = [];
    const act = (cls, label, command) => {
      const b = doc.createElementNS(X, "button");
      b.type = "button";
      // nur für die Maus – per Tastatur gibt es Kopfzeilen-Knöpfe und Kürzel
      b.tabIndex = -1;
      b.className = `mc-hover-action ${cls}`;
      b.title = label;
      b.setAttribute("aria-label", label);
      b.dataset.command = command;
      b.addEventListener("click", event => {
        event.stopPropagation();
        try {
          if (card) {
            this.cardAction(win, card, command, event);
          } else {
            win.commandController?.doCommand(command, event);
          }
        } catch (e) {
          log("hover action error", command, e);
        }
      });
      buttons.push(b);
      return b;
    };
    const sep = doc.createElementNS(X, "span");
    sep.className = "mc-hover-sep";
    // ein Entwurf wird nicht beantwortet: nur Löschen
    box.append(act("mc-hover-delete", tr("Delete"), "cmd_deleteMessage"));
    if (!card?.classList.contains("mc-draft")) {
      box.append(
        sep,
        act("mc-hover-reply", tr("Reply"), "cmd_reply"),
        act("mc-hover-replyall", tr("Reply All"), "cmd_replyall"),
        act("mc-hover-forward", tr("Forward"), "cmd_forward"),
      );
    }
    header.append(box);
    // ausgegraut, was gerade nicht geht (z. B. ohne Identität kein Antworten)
    const update = () => {
      for (const b of buttons) {
        let ok = true;
        try {
          if (card) {
            // (während die Karte lädt, gibt es gMessage noch nicht)
            const hdr = win.gMessage || card.__mcHdr;
            ok = !!hdr?.folder && (b.dataset.command != "cmd_deleteMessage" || hdr.folder.canDeleteMessages);
          } else {
            ok = !!win.commandController?.isCommandEnabled(b.dataset.command);
          }
        } catch {} // gewollt: Befehl nicht prüfbar, Knopf bleibt nutzbar
        b.disabled = !ok;
      }
    };
    doc.documentElement.addEventListener("mouseenter", update);
    this.addWinRestorer(win, () => {
      doc.documentElement.removeEventListener("mouseenter", update);
      box.remove();
    });
  }

  // Kapsel in einer Karte der Konversation: Antworten, Allen antworten und
  // Weiterleiten öffnen das Verfassen-Fenster für genau diese Mail; Löschen
  // legt nur sie in den Papierkorb (mit Rückgängig) und nimmt die Karte weg. event: Umschalttaste beim Antworten
  // nimmt das andere Format (Text statt HTML)
  cardAction(win, card, command, event) {
    const hdr = win.gMessage || card.__mcHdr;
    if (!hdr?.folder || (ANSWER_CMDS.has(command) && isDraft(hdr))) {
      return;
    }
    const top = Services.wm.getMostRecentWindow("mail:3pane");
    const msgWindow = top?.msgWindow || null;
    const uri = hdr.folder.getUriForMsg(hdr);
    const T = Ci.nsIMsgCompType;
    if (command == "cmd_deleteMessage") {
      // wird gerade archiviert: nicht zugleich in den Papierkorb
      if (card.parentNode?.parentNode?.__mcConversation?.archiving.has(`${hdr.folder.URI}#${hdr.messageKey}`)) {
        return;
      }
      // im Papierkorb endgültig: Rückfrage wie Thunderbird und wie die Entf-Taste auf der Karte (cardRun in mailliste.js)
      const { MailUtils } = ChromeUtils.importESModule("resource:///modules/MailUtils.sys.mjs");
      if (!MailUtils.confirmDelete(false, { numSelected: 1, selection: { count: 1 }, hdrForFirstSelectedMessage: hdr }, hdr.folder)) {
        return;
      }
      hdr.folder.deleteMessages([hdr], userAction(msgWindow), false, false, null, true);
      const box = card.parentNode;
      // war die Karte umrandet, träfe ein folgendes Entf sonst die Mail der Liste: bis zur nächsten Wahl nichts
      const conv = box?.parentNode?.__mcConversation;
      if (conv && card.classList.contains("mc-selected")) {
        conv.gesperrt = true;
      }
      card.remove();
      updateConversationCount(box);
      conv?.refreshToolbar();
      return;
    }
    // „Reply“ geht in einer Newsgroup an die Gruppe, wie Thunderbirds cmd_reply (mailCommon.js): auch ein Gruppenbeitrag
    // in einem anderen Ordner (Kopf Newsgroups in currentHeaderData der Karte); „Reply to Sender“ bleibt privat
    const news = command == "cmd_reply" && (!!(hdr.folder.flags & Ci.nsMsgFolderFlags.Newsgroup) || !!win.currentHeaderData?.newsgroups);
    const type = news ? T.ReplyToGroup
      : command == "cmd_reply" || command == "cmd_replySender" ? T.ReplyToSender
      : command == "cmd_replyall" ? T.ReplyAll
      : command == "cmd_editAsNew" ? T.EditAsNew
      : command == "cmd_redirect" ? T.Redirect
      : command == "cmd_replyGroup" ? T.ReplyToGroup
      : command == "cmd_replylist" ? T.ReplyToList
      : command == "cmd_forwardInline" ? T.ForwardInline
      : command == "cmd_forwardAttachment" ? T.ForwardAsAttachment
      : Services.prefs.getIntPref("mail.forward_message_mode", 2) == 0 ? T.ForwardAsAttachment : T.ForwardInline;
    const format = event?.shiftKey ? Ci.nsIMsgCompFormat.OppositeOfDefault : Ci.nsIMsgCompFormat.Default;
    // wie Thunderbirds eigene Knöpfe (Identität, Rückfrage bei „no-reply“ …)
    if (typeof top?.ComposeMessage == "function") {
      const view = card.querySelector?.(".mc-conv-browser")?.contentWindow;
      const open = selection => top.ComposeMessage(type, format, hdr.folder, [uri], selection, !!view?.autodetectCharset);
      // markierter Text der Karte: nur ihn zitieren (Thunderbird, _composeMsgByType); ohne Auskunft die ganze Mail
      const quote = view?.gMessage && sameMail(view.gMessage, hdr) ? cardSelection(view) : null;
      if (quote) {
        quote.then(open, e => {
          log("card selection error", e);
          open();
        });
      } else {
        open();
      }
    } else {
      // ohne Hauptfenster die Identität der Mail selbst mitgeben, sonst
      // nähme das Verfassen-Fenster das Standardkonto
      let identity = null;
      try {
        const { MailUtils } = ChromeUtils.importESModule("resource:///modules/MailUtils.sys.mjs");
        [identity] = MailUtils.getIdentityForHeader(hdr, type);
      } catch (e) {
        debugLog("card action identity", String(e).slice(0, 120));
      }
      MailServices.compose.OpenComposeWindow(null, hdr, uri, type, format, identity || null, null, userAction(msgWindow));
    }
  }

  // Hinweise über der Mail (entfernte Inhalte, Spam …): bei wenig Platz bricht
  // der Text in seiner Spalte um, der Knopf bleibt rechts daneben – statt in
  // eine eigene Zeile darunter zu rutschen. Thunderbirds moz-message-bar legt
  // das im Schatten-DOM fest (flex-wrap ohne Variable), daher eine kleine
  // Stilregel dort hinein. Dazu die Karte: Inhalt mittig, Schließen als runder
  // grauer Symbolknopf (24 px); Flächenfarben setzt userChrome.css.
  hookNotificationLayout(doc) {
    const win = doc.defaultView;
    const box = doc.getElementById("mail-notification-top");
    if (!win || !box || box.__mcLayout) {
      return;
    }
    box.__mcLayout = true;
    const CSS_TEXT = `
      div.container { align-items: center; gap: 10px; min-height: 0; padding: 6px 8px 6px 12px;
        border-radius: inherit; box-shadow: none; }
      .content { flex-wrap: nowrap; column-gap: 12px; }
      .text-container { flex: 1 1 auto; min-width: 0; padding-block: 0; }
      .text-content { padding-block: 0; }
      .actions.active { flex: none; align-items: center; }
      :host([value="remoteContent"]) img.icon { color: var(--mt-text-secondary); }
      moz-button.close {
        margin: 0;
        --button-size-icon: 24px;
        --button-min-height: 24px;
        --button-border-radius: 999px;
        --icon-size: 12px;
        --button-background-color-ghost: var(--mt-control);
        --button-background-color-ghost-hover: var(--mt-control-hover);
        --button-background-color-ghost-active: var(--mt-control-hover);
        --button-text-color-ghost: var(--mt-text-secondary);
        --button-text-color-ghost-hover: var(--mt-text);
        --button-text-color-ghost-active: var(--mt-text);
        --button-border-color-ghost: transparent;
        --button-border-color-ghost-hover: transparent;
        --button-border-color-ghost-active: transparent;
      }
      /* sehr schmal: Knopf doch unter den Text */
      @media (max-width: 420px) { .content { flex-wrap: wrap; } }`;
    const apply = () => {
      this.syncRemoteBanner(doc);
      for (const n of box.querySelectorAll("notification-message")) {
        const root = n.shadowRoot;
        if (root && !root.querySelector("style.mc-layout")) {
          const style = doc.createElementNS("http://www.w3.org/1999/xhtml", "style");
          style.className = "mc-layout";
          style.textContent = CSS_TEXT;
          root.append(style);
        }
      }
    };
    const mo = new win.MutationObserver(() => win.setTimeout(apply, 0));
    mo.observe(box, { childList: true, subtree: true });
    apply();
    this.addWinRestorer(win, () => {
      mo.disconnect();
      delete box.__mcLayout;
      doc.getElementById("mcRemoteBanner")?.remove();
      for (const n of box.querySelectorAll("notification-message")) {
        n.shadowRoot?.querySelector("style.mc-layout")?.remove();
      }
    });
  }

  // „Externe Inhalte blockiert“ als eine Zeile im Baustein des Verteiler-Hinweises
  // (#mcRemoteBanner, an derselben Stelle darunter); Thunderbirds Leiste bleibt
  // und wird nur ausgeblendet (userChrome.css). Der Pfeil öffnet Thunderbirds
  // Menü mit den übrigen Möglichkeiten; Junk- und Betrugswarnungen bleiben
  syncRemoteBanner(doc) {
    const win = doc.defaultView;
    const sel = 'notification-message[value="remoteContent"]';
    const note = doc.getElementById("mail-notification-top")?.querySelector(sel);
    const view = doc.getElementById("msgHeaderView");
    let banner = doc.getElementById("mcRemoteBanner");
    if (!note || !view || !Services.prefs.getBoolPref("extensions.mailcards.bundledTheme", true)) {
      banner?.remove();
      return;
    }
    const options = !!note.querySelector(".notification-button");
    if (banner && !!banner.querySelector(".mc-remote-split") == options) {
      return;
    }
    banner?.remove();
    const X = "http://www.w3.org/1999/xhtml";
    const make = (tag, cls) => {
      const el = doc.createElementNS(X, tag);
      el.className = cls;
      if (tag == "button") {
        el.type = "button";
      }
      return el;
    };
    banner = make("div", "");
    banner.id = "mcRemoteBanner";
    banner.setAttribute("role", "status");
    const text = make("span", "mc-lb-text");
    text.textContent = tr("This message contains remote content.");
    banner.append(make("span", "mc-lb-icon"), text);
    if (options) {
      const split = make("span", "mc-remote-split");
      const load = make("button", "mc-lb-unsub mc-remote-load");
      load.textContent = tr("Load Remote Content");
      load.addEventListener("click", () => win.LoadMsgWithRemoteContent());
      const more = make("button", "mc-lb-unsub mc-remote-more");
      more.title = tr("More");
      more.setAttribute("aria-label", tr("More"));
      more.setAttribute("aria-haspopup", "menu");
      more.addEventListener("click", e =>
        doc.getElementById("remoteContentOptions")?.openPopup(more, "after_start", 0, 0, false, false, e));
      split.append(load, more);
      banner.append(split);
    }
    const close = make("button", "mc-lb-close");
    close.title = tr("Close");
    close.setAttribute("aria-label", tr("Close"));
    close.addEventListener("click", () => {
      // ohne Ausblend-Bewegung: die ausgeblendete Leiste meldet deren Ende nicht
      for (const n of doc.querySelectorAll(sel)) {
        n.control.removeNotification(n, true);
      }
    });
    banner.append(close);
    view.before(banner);
  }

  // Uhrzeit zurück neben den Ordner, wenn sie jemand aus #mcHdrMeta genommen
  // hat (GitHub #52: Add-ons, die den Mailkopf umbauen, setzen das Datum an
  // seinen alten Platz – dort lag es oben rechts genau über dem Ordner).
  // Höchstens fünfmal kurz hintereinander, damit kein Wechselspiel mit einem
  // Add-on entsteht, das sie sofort wieder zurücksetzt; dann steht die Uhrzeit
  // dort, wohin das Add-on sie setzt (userChrome.css: dann ohne feste Lage),
  // bis sie zwei Sekunden lang niemand mehr versetzt hat
  keepDateInMeta(doc) {
    const meta = doc.getElementById("mcHdrMeta");
    const date = doc.getElementById("dateLabel");
    if (!meta || !date || date.parentNode == meta) {
      return;
    }
    const now = Date.now();
    const moves = doc.__mcDateMoves && now - doc.__mcDateMoves.t < 2000 ? doc.__mcDateMoves : { n: 0 };
    if (moves.n >= 5) {
      return;
    }
    doc.__mcDateMoves = { n: moves.n + 1, t: now };
    meta.append(date);
  }

  // Datum älterer Mails ausgeschrieben (headerDateText). Ersetzt nur Thunderbirds eigenen Text: hat ein Add-on ihn
  // geändert, bleibt seiner stehen, und der Beobachter schreibt nicht im Kreis. Im schmalen Mailbereich bleibt
  // Thunderbirds kurzes Datum, sonst bliebe für den Absender kein Platz (headerDateFits). undo: Thunderbirds Text zurück
  writeHeaderDate(doc, undo = false) {
    const date = doc.getElementById("dateLabel");
    const own = doc.defaultView?.currentHeaderData?.["x-mozilla-localizeddate"]?.headerValue;
    const long = own && date ? headerDateText(new Date(date.getAttribute("datetime") ?? NaN)) : null;
    const text = date?.textContent;
    if (!long || (text != own && text != long)) {
      return;
    }
    const want = !undo && this.headerDateFits(doc, date, long) ? long : own;
    if (text != want) {
      date.textContent = want;
    }
  }

  // Bleiben neben Ordner und ausgeschriebenem Datum mindestens 160 px für den Absender? Gerechnet mit der Textbreite
  // des ausgeschriebenen Datums, egal welches gerade dasteht – so springt es an der Grenze nicht hin und her
  headerDateFits(doc, date, long) {
    const meta = doc.getElementById("mcHdrMeta");
    const from = doc.getElementById("fromRecipient0") ?? doc.getElementById("headerSenderToolbarContainer");
    if (!meta || !from || date.parentNode != meta) {
      return false;
    }
    const style = doc.defaultView.getComputedStyle(date);
    const ctx = doc.createElementNS("http://www.w3.org/1999/xhtml", "canvas").getContext("2d");
    ctx.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
    const m = meta.getBoundingClientRect();
    const f = from.getBoundingClientRect();
    const width = m.width - ctx.measureText(date.textContent).width + ctx.measureText(long).width;
    // Abstand vom Anfang des Absenders bis zum Ende der Zeile, auch in Sprachen von rechts nach links
    const row = style.direction == "rtl" ? f.right - m.left : m.right - f.left;
    return row - width - 16 >= 160;
  }

  // Mailkopf wie Apple Mail: oben rechts Ordner und Uhrzeit, darüber bei
  // Verteilern ein Hinweis mit „Abmelden“ (statt List-ID-Zeile)
  decorateHeader(doc, hdr) {
    const win = doc.defaultView;
    const X = "http://www.w3.org/1999/xhtml";
    const header = doc.getElementById("messageHeader");
    const date = doc.getElementById("dateLabel");
    if (!header || !date) {
      return;
    }
    let meta = doc.getElementById("mcHdrMeta");
    if (!meta) {
      meta = doc.createElementNS(X, "div");
      meta.id = "mcHdrMeta";
      const folder = doc.createElementNS(X, "span");
      folder.className = "mc-hdr-folder";
      doc.__mcDateHome = { parent: date.parentNode, next: date.nextSibling };
      meta.append(folder, date);
      header.append(meta);
    }
    this.keepDateInMeta(doc);
    // Entwurf in der Konversation: Hinweis vor dem Ordner, damit er nicht wie gesendet aussieht
    let draft = meta.querySelector(".mc-hdr-draft");
    if (doc.documentElement.hasAttribute("mc-conv-card") && isDraft(hdr)) {
      if (!draft) {
        draft = doc.createElementNS(X, "span");
        draft.className = "mc-hdr-draft";
        meta.prepend(draft);
      }
      draft.textContent = tr("Draft");
    } else {
      draft?.remove();
    }
    const folderEl = meta.querySelector(".mc-hdr-folder");
    let title = "";
    try {
      title = hdr.folder ? appleFolderTitle(hdr.folder) : "";
    } catch {} // gewollt: Ordner ohne Titel, Kopf ohne Ordnernamen
    // Text in eigenem Element – nur so kürzt ein langer Name mit „…“
    let folderText = folderEl.querySelector(".mc-hdr-folder-text");
    if (!folderText) {
      folderText = doc.createElementNS(X, "span");
      folderText.className = "mc-hdr-folder-text";
      folderEl.replaceChildren(folderText);
    }
    folderText.textContent = title;
    folderEl.hidden = !title;
    // Farbpunkt des Kontos vor dem Ordnersymbol (wie in der Ordnerliste);
    // Lokale Ordner ohne Punkt
    let accColor = "";
    try {
      const server = hdr.folder?.server;
      if (server && server.type != "none") {
        accColor = accountColor(server.prettyName);
      }
    } catch {} // gewollt: Konto nicht lesbar, dann ohne Farbpunkt
    let accDot = folderEl.querySelector(".mc-hdr-acc");
    if (accColor) {
      if (!accDot) {
        accDot = doc.createElementNS(X, "span");
        accDot.className = "mc-hdr-acc";
        folderEl.prepend(accDot);
      }
      accDot.style.setProperty("--mc-acc", accColor);
    } else {
      accDot?.remove();
    }
    // markierte Mail: Stern unter der Uhrzeit wie Apples Fahne (nur Anzeige);
    // folgt Änderungen aus Liste, Symbolleiste oder Taste S
    let star = doc.querySelector(".mc-hdr-star");
    if (!star) {
      star = doc.createElementNS(X, "span");
      star.className = "mc-hdr-star";
      star.setAttribute("role", "img");
      date.before(star);
    }
    star.title = tr("Starred");
    star.setAttribute("aria-label", tr("Starred"));
    star.hidden = !hdr.isFlagged;
    doc.__mcStarHdr = hdr;
    // Schalter hell/dunkel sichtbar (nur dunkel): der Stern steht links neben
    // ihm statt unter der Uhrzeit, dort läge er auf dem Schalter. Der
    // Beobachter meldet auch Erscheinen und Verschwinden des Schalters
    const toggle = doc.getElementById("darkReaderToggle");
    const placeStar = () => {
      const el = doc.querySelector(".mc-hdr-star");
      const box = !doc.documentElement.hasAttribute("mc-standalone") && toggle?.getClientRects().length
        ? toggle.getBoundingClientRect() : null;
      if (!el) {
        return;
      }
      if (box?.height) {
        // an der Knopfzeile: Stern und Schloss richten sich danach
        toggle.parentNode.style.setProperty("--mc-toggle-h", `${box.height}px`);
        if (el.nextSibling != toggle) {
          toggle.before(el);
        }
      } else if (el.parentNode != meta) {
        meta.insertBefore(el, date.parentNode == meta ? date : null);
      }
    };
    placeStar();
    if (toggle && !doc.__mcStarPlace) {
      doc.__mcStarPlace = new win.ResizeObserver(placeStar);
      doc.__mcStarPlace.observe(toggle);
    }
    if (!doc.__mcStarListener) {
      const listener = {
        onFolderPropertyFlagChanged: (item, property) => {
          const cur = doc.__mcStarHdr;
          if (property == "Flagged" && cur && item.messageKey == cur.messageKey && item.folder == cur.folder) {
            const el = doc.querySelector(".mc-hdr-star");
            if (el) {
              el.hidden = !item.isFlagged;
            }
          }
        },
      };
      doc.__mcStarListener = listener;
      MailServices.mailSession.AddFolderListener(listener, Ci.nsIFolderListener.propertyFlagChanged);
      const remove = () => {
        MailServices.mailSession.RemoveFolderListener(listener);
        delete doc.__mcStarListener;
        delete doc.__mcStarHdr;
      };
      win.addEventListener("unload", remove, { once: true });
      this.addWinRestorer(win, remove);
    }
    // genau so viel Platz rechts reservieren, wie Ordner und Uhrzeit brauchen
    // (vorher das Datum: ausgeschrieben nur, wenn der Absender daneben Platz hat)
    const measure = () => {
      this.writeHeaderDate(doc);
      header.style.setProperty("--mc-meta-w", `${Math.ceil(meta.getBoundingClientRect().width)}px`);
    };
    measure();
    if (!meta.__mcResize) {
      meta.__mcResize = new win.ResizeObserver(measure);
      meta.__mcResize.observe(meta);
      meta.__mcResize.observe(header);
    }

    // Hinweis bei Verteilern (List-ID/List-Unsubscribe), nicht bei Spam (Abmelden bestätigt dem Absender die Adresse);
    // der Code-Hinweis einer anderen Mail geht hier schon (der neue kommt bei „MsgLoaded“)
    doc.getElementById("mcListBanner")?.remove();
    const codeBanner = doc.getElementById("mcCodeBanner");
    if (codeBanner && codeBanner.dataset.mcFor != hdr.messageId) {
      codeBanner.remove();
    }
    const data = win.currentHeaderData || {};
    const isList = !!(data["list-id"] || data["list-unsubscribe"]);
    if (!isList || isJunkMail(hdr)) {
      return;
    }
    const links = unsubscribeLinks(data["list-unsubscribe"]?.headerValue);
    const web = links.find(l => /^https:\/\//i.test(l));
    const mail = links.find(l => /^mailto:/i.test(l));
    // schon abgemeldet (Ein-Klick bestätigt): je Verteiler und Konto gemerkt, gilt
    // auch für weitere Mails desselben Verteilers an dieses Konto
    const listKey = unsubscribeKey(data, hdr);
    const done = isUnsubscribed(data, hdr);
    // Knopf schon geklickt (Seite geöffnet oder Abmelde-Mail vorbereitet): bei
    // dieser Mail nicht wieder anbieten; ob abgemeldet, ist damit nicht bekannt
    const clickKey = "msg:" + hdr.messageId;
    const clicked = unsubscribedLists().includes(clickKey);
    const banner = doc.createElementNS(X, "div");
    banner.id = "mcListBanner";
    const icon = doc.createElementNS(X, "span");
    icon.className = "mc-lb-icon";
    const text = doc.createElementNS(X, "span");
    text.className = "mc-lb-text";
    text.textContent = done ? tr("You unsubscribed from this mailing list.") : tr("This message is from a mailing list.");
    banner.append(icon, text);
    if ((web || mail) && !done && !clicked) {
      const unsub = doc.createElementNS(X, "button");
      unsub.className = "mc-lb-unsub";
      unsub.type = "button";
      unsub.textContent = tr("Unsubscribe");
      unsub.title = web || mail.replace(/^mailto:/i, "");
      const openWeb = () => {
        // im Standardbrowser öffnen – der Absender bestätigt dort. Wie ein
        // Klick auf einen Link in der Mail (loadURI braucht seit Thunderbird
        // 140 einen Principal und schlug ohne ihn fehl)
        if (typeof win.openLinkExternally == "function") {
          win.openLinkExternally(web);
        } else {
          Cc["@mozilla.org/uriloader/external-protocol-service;1"]
            .getService(Ci.nsIExternalProtocolService)
            .loadURI(Services.io.newURI(web), Services.scriptSecurityManager.getSystemPrincipal());
        }
      };
      // Abmelde-Mail nur vorbereiten – gesendet wird erst durch den Nutzer.
      // Absender ist die Identität, an die die Mail ging (wie Thunderbird bei
      // mailto-Links in Mails), nicht die Standard-Identität: Verteiler melden
      // nach Absender ab, und die private Adresse ginge sonst an den Betreiber
      const composeMail = () => {
        let identity = null;
        try {
          const { MailUtils } = ChromeUtils.importESModule("resource:///modules/MailUtils.sys.mjs");
          [identity] = MailUtils.getIdentityForHeader(hdr);
        } catch (e) {
          debugLog("unsubscribe identity", String(e).slice(0, 120));
        }
        MailServices.compose.OpenComposeWindowWithURI(null, Services.io.newURI(mail), identity);
      };
      const hide = () => {
        rememberUnsubscribed(clickKey);
        unsub.remove();
      };
      const unsubscribeOneClick = async () => {
        let name = "";
        try {
          const parsed = MailServices.headerParser.parseDecodedHeader(hdr.mime2DecodedAuthor || hdr.author)[0];
          name = senderLabel(parsed?.name, (parsed?.email || "").toLowerCase());
        } catch {} // gewollt: Absender nicht lesbar, Rückfrage ohne Namen
        // wie Apple Mail erst nachfragen – die Abmeldung geschieht sofort
        // asynchron: ein modaler Dialog hielte sonst die ganze Oberfläche an
        const flags = Services.prompt.BUTTON_POS_0 * Services.prompt.BUTTON_TITLE_IS_STRING +
          Services.prompt.BUTTON_POS_1 * Services.prompt.BUTTON_TITLE_CANCEL;
        const result = await Services.prompt.asyncConfirmEx(win.browsingContext.top, Services.prompt.MODAL_TYPE_WINDOW,
          tr("Unsubscribe from messages from {name}?", { name: name || hdr.author }),
          tr("The sender will be told directly that you no longer want these messages."),
          flags, tr("Unsubscribe"), null, null, null, false);
        if (result.getProperty("buttonNumClicked") != 0) {
          return;
        }
        unsub.disabled = true;
        try {
          const res = await fetchWithTimeout(win, web, {
            method: "POST",
            headers: { "Content-Type": "application/x-www-form-urlencoded" },
            body: "List-Unsubscribe=One-Click",
            // die Antwortseite selbst wird nicht gebraucht; eine Umleitung auf
            // eine Bestätigungsseite heißt schon „erledigt“
            max: 0,
            truncate: true,
            followRedirects: false,
            // Verteiler im eigenen Netz: kam die Antwort, hat der Server die
            // Abmeldung erhalten, dann kein Abbruch mit „blocked address“
            nurErgebnis: true,
          });
          if (!res.ok) {
            throw new Error(`status ${res.status}`);
          }
          // erledigt: merken, Knopf weg, Hinweis sagt es (Apple Mail: Hinweis verschwindet)
          rememberUnsubscribed(listKey);
          text.textContent = tr("You unsubscribed from this mailing list.");
          unsub.remove();
        } catch (e) {
          // klappt der POST nicht: Abmelde-Mail oder doch die Seite im Browser
          debugLog("one-click unsubscribe failed", String(e).slice(0, 120));
          unsub.disabled = false;
          mail ? composeMail() : openWeb();
          hide();
        }
      };
      // Doppelklick: bis der Kopf gelesen und die Rückfrage beantwortet ist, zählt nur der erste Klick
      let busy = false;
      unsub.addEventListener("click", async () => {
        if (busy) {
          return;
        }
        busy = true;
        try {
          // Ein-Klick-Abmeldung (RFC 8058): der Link erwartet einen POST – im
          // Browser geöffnet zeigt er nur eine leere Seite (z. B. Google).
          // Thunderbird reicht List-Unsubscribe-Post nicht in currentHeaderData durch.
          if (web && /List-Unsubscribe=One-Click/i.test(await readHeader(hdr, "list-unsubscribe-post"))) {
            await unsubscribeOneClick();
          } else {
            web ? openWeb() : composeMail();
            hide();
          }
        } catch (e) {
          log("unsubscribe error", e);
        } finally {
          busy = false;
        }
      });
      banner.append(unsub);
    }
    const close = doc.createElementNS(X, "button");
    close.className = "mc-lb-close";
    close.type = "button";
    close.title = tr("Close");
    close.setAttribute("aria-label", tr("Close"));
    close.addEventListener("click", () => banner.remove());
    banner.append(close);
    const view = doc.getElementById("msgHeaderView");
    (doc.getElementById("mcRemoteBanner") || view || header).before(banner);
  }

  // outgoing: Bild des (ersten) Empfängers wie der Name in der Karte (im
  // Mailkopf bleibt es der Absender)
  fillAvatar(avatar, hdr, outgoing = false) {
    const { name = "", email = "" } = personsFor(hdr, outgoing)[0] || {};

    avatar.dataset.email = email;
    const initials = initialsFor(name, email);
    const show = result => {
      if (avatar.dataset.email != email) {
        return; // Zeile wurde inzwischen für eine andere Nachricht verwendet
      }
      if (result?.src) {
        let img = avatar.querySelector("img");
        if (!img) {
          avatar.textContent = "";
          img = avatar.ownerDocument.createElement("img");
          img.alt = "";
          avatar.appendChild(img);
        }
        if (img.getAttribute("src") != result.src) {
          img.setAttribute("src", result.src);
        }
        avatar.classList.add("mc-has-img");
        avatar.classList.toggle("mc-small", !!result.small);
      } else {
        avatar.classList.remove("mc-has-img", "mc-small");
        avatar.textContent = initials;
      }
    };

    if (!email) {
      show(null);
      return;
    }
    const known = this.avatars.peek(email);
    if (known !== undefined) {
      show(known);
      return;
    }
    show(null);
    // in Werbung/Junk keine Logos laden (das würde Spam-Absendern zeigen,
    // dass die Mail angesehen wurde)
    try {
      if (hdr.folder?.getFlag(Ci.nsMsgFolderFlags.Junk) || hdr.getStringProperty("junkscore") == "100") {
        return;
      }
    } catch {} // Kandidat fürs Protokoll: Spam-Merkmal nicht lesbar, das Logo wird dann geladen
    this.avatars.resolve(email, { name, messageId: hdr.messageId }).then(show);
  }

  requestPreview(win, hdr) {
    const folder = hdr.folder;
    if (!folder) {
      return;
    }
    const id = `${folder.URI}#${hdr.messageKey}`;
    if (this.requested.has(id)) {
      return;
    }
    this.requested.add(id);
    if (!this.pendingPreview.has(folder)) {
      this.pendingPreview.set(folder, []);
    }
    this.pendingPreview.get(folder).push(hdr);
    this.stats.quick++;
    if (!this.previewTimer) {
      // Modul-Timer: ein Fenster-Timer verfällt, wenn der Tab/das Fenster vorher geschlossen wird
      this.previewTimer = setTimeout(() => this.flushPreviews(), 150);
    }
  }

  // Nachladen ruht, solange die Liste scrollt: Treffer der Suche kommen aus vielen
  // Ordnern, bei IMAP ohne gespeicherte Vorschau – Abrufen und Einsetzen
  // während des Scrollens ließen es stark ruckeln
  scrollingRecently() {
    return Date.now() - (this.lastListScroll || 0) < 250;
  }

  flushPreviews() {
    this.previewTimer = null;
    if (this.scrollingRecently()) {
      this.stats.deferred = (this.stats.deferred || 0) + 1;
      this.previewTimer = setTimeout(() => this.flushPreviews(), 250);
      return;
    }
    const batches = [...this.pendingPreview];
    this.pendingPreview.clear();
    for (const [folder, all] of batches) {
      // inzwischen gelöschte/verschobene Mails auslassen (Löschen gleich nach
      // dem Öffnen des Ordners) – deren Schlüssel kennt der Ordner nicht mehr
      const hdrs = all.filter(h => msgStillInFolder(h));
      // gelöscht/verschoben: Anfrage beendet
      for (const h of all) {
        if (!hdrs.includes(h)) {
          this.requested.done(previewKey(h), true);
        }
      }
      if (!hdrs.length) {
        continue;
      }
      // Schritt 2: was danach noch leer ist (z. B. HTML-Mails, deren erste
      // 2 KB nur aus <head>/<style> bestehen), aus der ganzen Nachricht holen.
      const afterQuick = () => {
        this.refreshPreviews();
        for (const hdr of hdrs) {
          if (!cleanPreview(hdr.getStringProperty("preview"))) {
            this.fullQueue.push(hdr);
          } else {
            this.requested.done(previewKey(hdr), true);
          }
        }
        this.pumpFull();
      };
      const listener = {
        QueryInterface: ChromeUtils.generateQI(["nsIUrlListener"]),
        OnStartRunningUrl() {},
        OnStopRunningUrl: () => afterQuick(),
      };
      try {
        // Schritt 1: Thunderbirds eigene, schnelle Vorschau (Anfang der Mail)
        const async = folder.fetchMsgPreviewText(
          hdrs.map(h => h.messageKey),
          listener
        );
        if (!async) {
          afterQuick();
        }
      } catch (e) {
        // bekannt und harmlos: Größe im Ordner stimmt nicht mit der Mail überein –
        // dann fehlt nur der Vorschautext
        if (e?.result == 0x80550023) {
          debugLog("quick preview skipped (unexpected size)");
        } else if (!hdrs.every(h => msgStillInFolder(h))) {
          // während des Abrufs gelöscht/verschoben – erwartbar, kein Fehler
          debugLog("quick preview skipped (message gone)");
        } else {
          log("quick preview error", e);
        }
        afterQuick();
      }
    }
  }

  pumpFull() {
    if (this.scrollingRecently() && this.fullQueue.length) {
      clearTimeout(this.fullTimer);
      this.fullTimer = setTimeout(() => this.pumpFull(), 250);
      return;
    }
    while (this.fullActive < 2 && this.fullQueue.length) {
      const hdr = this.fullQueue.shift();
      if (cleanPreview(hdr.getStringProperty("preview")) || !msgStillInFolder(hdr)) {
        this.requested.done(previewKey(hdr), true);
        continue;
      }
      this.fullActive++;
      let done = false;
      const finish = () => {
        if (done) {
          return;
        }
        done = true;
        this.fullActive--;
        // Anfrage beendet: mit Text frei, ohne Text (Fehlschlag, Zeitablauf) erst nach der Wartezeit
        this.requested.done(previewKey(hdr), !!cleanPreview(hdr.getStringProperty("preview")));
        this.refreshPreviews();
        this.pumpFull();
      };
      setTimeout(finish, 20000);
      try {
        MsgHdrToMimeMessage(
          hdr,
          null,
          (msgHdr, mime) => {
            try {
              const text = mime
                ? cleanPreview(mime.coerceBodyToPlaintext(msgHdr.folder))
                : "";
              if (text) {
                // dauerhaft speichern – Thunderbird nutzt dieselbe Eigenschaft
                msgHdr.setStringProperty("preview", text);
              }
              this.stats.full[text ? "ok" : mime ? "empty" : "nomime"]++;
            } catch (e) {
              log("preview parse error", e);
            }
            finish();
          },
          // nur aus der lokalen Kopie lesen – sonst würde für jede Vorschau
          // die ganze Mail vom Server geladen (IMAP ohne Offline-Kopie, Exchange)
          (() => {
            try {
              const folder = hdr.folder;
              return folder.server.type == "none" || folder.server.type == "pop3" || folder.server.type == "rss" ||
                folder.getFlag(Ci.nsMsgFolderFlags.Offline);
            } catch {
              return false;
            }
          })(),
          { saneBodySize: true, examineEncryptedParts: false }
        );
      } catch (e) {
        if (!msgStillInFolder(hdr)) {
          // während des Abrufs gelöscht/verschoben – erwartbar, kein Fehler
          debugLog("full fetch skipped (message gone)");
        } else {
          this.stats.full.error++;
          if (this.stats.full.error < 5) {
            log("full fetch error", e);
          }
        }
        finish();
      }
    }
    if (!this.fullActive && !this.fullQueue.length && !this.statsLogged) {
      this.statsLogged = true;
      setTimeout(() => {
        log("preview stats", this.stats);
        this.statsLogged = false;
      }, 3000);
    }
  }

  // gebündelt: viele Rückmeldungen kurz hintereinander durchlaufen die Zeilen nur einmal
  refreshPreviews() {
    if (this.refreshTimer) {
      return;
    }
    this.refreshTimer = setTimeout(() => {
      this.refreshTimer = null;
      this.refreshPreviewsNow();
    }, 60);
  }

  refreshPreviewsNow() {
    for (const win of this.windows) {
      if (win.closed) {
        continue;
      }
      for (const row of win.document.querySelectorAll(
        '#threadTree tr[is="thread-card"]'
      )) {
        const preview = row.querySelector(".mc-preview");
        if (!preview || preview.textContent) {
          continue;
        }
        try {
          const hdr = this.hdrForRow(row);
          preview.textContent = cleanPreview(hdr?.getStringProperty("preview"), hdr?.mime2DecodedSubject);
          // mit Mail, sonst verliert der Name seine Markierung bei Adress-Treffern
          this.markSearchHits(win, row, hdr, hdr ? this.isOutgoingView(win, row) : false);
        } catch {} // Kandidat fürs Protokoll: Vorschau einer Zeile nicht gesetzt (Zeile schon weg ist gewollt)
      }
    }
  }
}
