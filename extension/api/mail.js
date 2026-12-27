/* halo.spaces – Mail-Zusätze (Teil der Experiment-API mailCards).
 *
 * Lädt implementation.js an der Stelle, an der diese Teile vorher standen,
 * in dieselbe Umgebung (gemeinsamer globaler Bereich der Experiment-API):
 * UndoSend, SendLater, TagMenus, Remind und FollowUp samt ihren Konstanten
 * stehen danach dort direkt zur Verfügung. Zur Ladezeit nur Namen nutzen, die
 * vorher schon da sind; Namen aus implementation.js (tr, enhancer, motionMs …)
 * erst zur Laufzeit.
 * Reihe „Code: implementation.js in Module zerlegen“ 2/8.
 */

"use strict";

// ---------- Senden rückgängig (wie Apple Mail) ----------
// Beim Senden verschwindet das Verfassen-Fenster sofort, unten im Hauptfenster
// steht „Senden rückgängig“. Erst nach der Wartezeit (Einstellung, Standard
// 10 s, 0 = aus) geht die Mail wirklich hinaus; „rückgängig“ zeigt das Fenster
// wieder. Eingehängt wird am cancelable Ereignis „compose-send-message“ –
// Thunderbird hat dann alle Rückfragen (Betreff, Anhang …) schon hinter sich;
// gesendet wird danach mit CompleteGenericSendMessage ohne neue Rückfragen.
// Beendet man Thunderbird währenddessen, gehen wartende Mails vorher hinaus.
const UNDO_SEND_PREF = "extensions.mailcards.undoSend";
const UNDO_SEND_CHOICES = [0, 10, 20, 30];
// Beenden mit denselben Angaben neu anfragen, nicht mitten in der ersten Anfrage: andere offene Fenster fragen nach dem
// Speichern, und nur wenn niemand abbricht und ok() dann noch gilt, wird beendet. owner.quitAsking: die eigene zweite
// Anfrage, die der eigene Beobachter übergeht. Neustart (Update installieren) bleibt ein Neustart
async function quitAgain(data, owner, ok = () => true) {
  await new Promise(r => Services.tm.dispatchToMainThread(r));
  const cancel = Cc["@mozilla.org/supports-PRBool;1"].createInstance(Ci.nsISupportsPRBool);
  cancel.data = false;
  owner.quitAsking = true;
  try {
    Services.obs.notifyObservers(cancel, "quit-application-requested", data);
    if (!cancel.data && ok()) {
      Services.startup.quit(Ci.nsIAppStartup.eAttemptQuit | (data == "restart" ? Ci.nsIAppStartup.eRestart : 0));
      return true;
    }
    return false;
  } finally {
    owner.quitAsking = false;
  }
}
const UndoSend = {
  pending: new Map(), // Verfassen-Fenster → { msgType, timer, until }
  sending: new Map(), // Verfassen-Fenster → { msgType, run }, solange Thunderbird die Mail verschickt
  delay() {
    return Math.max(0, Services.prefs.getIntPref(UNDO_SEND_PREF, 10));
  },
  // im Verfassen-Fenster
  hook(win, cleanups) {
    if (win.__mcUndoSend) {
      return;
    }
    win.__mcUndoSend = true;
    const onSend = event => {
      const msgType = event.detail?.msgType;
      const sending = msgType == Ci.nsIMsgCompDeliverMode.Now || msgType == Ci.nsIMsgCompDeliverMode.Background;
      // ohne Hauptfenster gäbe es keinen Hinweis und keinen Weg zurück: dann wie ohne Wartezeit senden
      const main = Services.wm.getMostRecentWindow("mail:3pane");
      if (!sending || !main || win.__mcSendNow || !this.delay() || Services.io.offline || typeof win.CompleteGenericSendMessage != "function") {
        return;
      }
      event.preventDefault(); // Thunderbird bricht ab wie bei „Abbrechen“, das Fenster bleibt
      this.hold(win, msgType);
    };
    win.addEventListener("compose-send-message", onSend, true);
    // neues Fenster während einer Wartezeit: halo bleibt beim Beenden zuerst dran (nach dem Laden, dann hat
    // Thunderbird den Beobachter des Fensters angemeldet)
    win.setTimeout(() => this.pending.size && this.observeQuit(), 0);
    // (Merkmal mit weg: sonst hängte sich die neue Fassung nach einem Update ohne Neustart in ein offenes
    // Verfassen-Fenster nicht mehr ein, die Mail ging dort ohne Wartezeit hinaus)
    cleanups?.add(() => {
      win.removeEventListener("compose-send-message", onSend, true);
      delete win.__mcUndoSend;
    });
  },
  setVisible(win, visible) {
    try {
      win.docShell.treeOwner.QueryInterface(Ci.nsIInterfaceRequestor).getInterface(Ci.nsIAppWindow)
        .QueryInterface(Ci.nsIBaseWindow).visibility = visible;
    } catch (e) {
      log("undo send visibility error", e);
    }
  },
  hold(win, msgType) {
    const ms = this.delay() * 1000;
    this.setVisible(win, false);
    // während der Wartezeit nichts automatisch speichern: sonst läge beim Senden ein Speichern dazwischen
    win.clearTimeout(win.gAutoSaveTimeout);
    const entry = { msgType, until: Date.now() + ms };
    entry.timer = win.setTimeout(() => this.send(win), ms);
    this.pending.set(win, entry);
    this.observeQuit();
    this.render();
  },
  // true, wenn die Mail draußen ist: Thunderbird fängt Fehler selbst ab und kehrt normal zurück, schließt das
  // Fenster aber nur nach Erfolg
  async send(win) {
    const entry = this.pending.get(win);
    if (!entry) {
      return this.sending.get(win)?.run;
    }
    win.clearTimeout(entry.timer);
    this.pending.delete(win);
    this.render();
    if (win.closed) {
      return true;
    }
    const run = this.complete(win, entry.msgType);
    this.sending.set(win, { msgType: entry.msgType, run });
    try {
      return await run;
    } finally {
      this.sending.delete(win);
    }
  },
  // Thunderbird zeigt das Fenster bei einem Fehler nicht selbst wieder: das geschieht hier, auch schon für jeden
  // Dialog, den es währenddessen öffnet (er hinge sonst an einem unsichtbaren Fenster)
  async complete(win, msgType) {
    const show = () => this.setVisible(win, true);
    // Meldungen als Kasten im Fenster („dialogopen“) oder als eigenes Fenster
    const dialogs = { observe: (w, topic) => topic == "domwindowopened" && w.opener == win && show() };
    try {
      win.addEventListener("dialogopen", show, true);
      Services.ww.registerNotification(dialogs);
      // ein laufendes Speichern abwarten (Thunderbird prüft das beim automatischen Speichern selbst); dauert es,
      // zeigt sich das Fenster
      for (let i = 0; win.gSaveOperationInProgress && !win.closed; i++) {
        if (i == 100) {
          show();
        }
        await new Promise(r => setTimeout(r, 100));
      }
      if (!win.closed) {
        this.restoreHeaders(win);
        win.__mcSendNow = true;
        await win.CompleteGenericSendMessage(msgType);
      }
    } catch (e) {
      log("undo send error", e);
    } finally {
      win.__mcSendNow = false;
      Services.ww.unregisterNotification(dialogs);
      win.removeEventListener("dialogopen", show, true);
    }
    // Thunderbird fängt Fehler selbst ab: offen heißt nicht gesendet
    if (!win.closed) {
      show();
      this.restartAutoSave(win);
      win.focus();
    }
    return win.closed;
  },
  // Mit OpenPGP leert der erste (angehaltene) Durchgang Betreff und Bezüge der fertigen Mail, der zweite nähme die
  // leeren Werte als Original: vorher zurückholen
  restoreHeaders(win) {
    const fields = win.gMsgCompose?.compFields;
    if (!fields) {
      return;
    }
    const subject = win.document.getElementById("msgSubject");
    if (subject) {
      fields.subject = subject.value;
    }
    const references = fields.composeSecure?.wrappedJSObject?.originalReferences;
    if (!fields.references && references) {
      fields.references = references;
    }
  },
  restartAutoSave(win) {
    if (win.gAutoSaveInterval) {
      win.clearTimeout(win.gAutoSaveTimeout);
      win.gAutoSaveTimeout = win.setTimeout(win.AutoSave, win.gAutoSaveInterval);
    }
  },
  undo(win) {
    const entry = this.pending.get(win);
    if (!entry) {
      return;
    }
    win.clearTimeout(entry.timer);
    this.pending.delete(win);
    this.render();
    if (!win.closed) {
      this.restoreHeaders(win);
      this.restartAutoSave(win);
      this.setVisible(win, true);
      win.focus();
    }
  },
  // Thunderbird wird beendet: wartende Mails jetzt senden, danach beenden. Der zuletzt angemeldete Beobachter kommt
  // zuerst dran, deshalb bei jedem Halten neu anmelden: sonst fragt Thunderbird vorher für das unsichtbare Fenster
  // „Speichern?“, legt die Mail in die Entwürfe und schließt es, und sie geht nie hinaus
  observeQuit() {
    if (this.quitObserver) {
      Services.obs.removeObserver(this.quitObserver, "quit-application-requested");
      Services.obs.addObserver(this.quitObserver, "quit-application-requested");
      return;
    }
    this.quitObserver = {
      observe: (subject, topic, data) => {
        // eigene zweite Anfrage (quitAfterSend): die übrigen Fenster dürfen jetzt fragen
        if (this.quitAsking || (!this.quitting && !this.pending.size && !this.sending.size)) {
          return;
        }
        // hat schon jemand das Beenden abgebrochen, nichts tun (die Mail
        // wartet weiter, Thunderbird bleibt offen)
        const cancel = subject.QueryInterface(Ci.nsISupportsPRBool);
        if (cancel.data) {
          return;
        }
        if (this.quitting) {
          // noch einmal Beenden, während eine Mail hinausgeht: Fenster zeigen, Thunderbird fragt
          // selbst „warten oder beenden“ (sonst ließe es sich bei hängendem Server nicht beenden)
          const busy = [...this.sending.keys()].filter(w => !w.closed && (w.gSendOperationInProgress || w.gSaveOperationInProgress));
          if (busy.length) {
            busy.forEach(w => this.setVisible(w, true));
            return;
          }
          cancel.data = true;
          return;
        }
        cancel.data = true;
        this.quitAfterSend(data);
      },
    };
    Services.obs.addObserver(this.quitObserver, "quit-application-requested");
    enhancer?.restorers.push(() => {
      Services.obs.removeObserver(this.quitObserver, "quit-application-requested");
      this.quitObserver = null;
      for (const w of [...this.pending.keys()]) {
        this.send(w);
      }
    });
  },
  // alle wartenden Mails senden, dann das Beenden mit denselben Angaben neu anfragen: andere offene Verfassen-Fenster
  // fragen nach dem Speichern, und nur wenn niemand abbricht, wird beendet. Scheitert ein Senden, bleibt Thunderbird
  // offen und zeigt das Fenster
  async quitAfterSend(data) {
    this.quitting = true;
    try {
      let background = false;
      while (this.pending.size || this.sending.size) {
        const waiting = new Map([...this.sending, ...this.pending]);
        background ||= [...waiting.values()].some(e => e.msgType == Ci.nsIMsgCompDeliverMode.Background);
        const wins = [...waiting.keys()];
        const sent = await Promise.all(wins.map(w => this.send(w)));
        const failed = wins.filter((w, i) => !sent[i]);
        if (failed.length) {
          failed.forEach(w => this.setVisible(w, true));
          failed[0].focus();
          return;
        }
      }
      if (background) {
        await this.outboxSent();
      }
      // (Fragen der Fenster laufen verschachtelt: inzwischen kann eine neue Mail warten)
      await quitAgain(data, this, () => !this.pending.size && !this.sending.size);
    } catch (e) {
      log("undo send quit error", e);
    } finally {
      this.quitting = this.quitAsking = false;
    }
  },
  // „Im Hintergrund senden“ legt die Mail nur in den Postausgang, Thunderbird verschickt sie erst 1 s später –
  // Beenden bräche das ab. Höchstens 3 s auf den Beginn und 10 s insgesamt warten; läuft der Versand dann noch,
  // wartet Thunderbird beim Beenden selbst darauf
  async outboxSent() {
    const outbox = SendLater.outbox();
    const later = Cc["@mozilla.org/messengercompose/sendlater;1"].getService(Ci.nsIMsgSendLater);
    sendOutboxInBackground();
    const start = Date.now();
    let begun = false;
    while (Date.now() - start < (begun ? 10000 : 3000)) {
      const busy = later.sendingMessages;
      if (!busy && (begun || !outbox?.getTotalMessages(false))) {
        return;
      }
      begun ||= busy;
      await new Promise(r => setTimeout(r, 50));
    }
  },
  // Hinweis unten im Hauptfenster: „Wird gesendet … Senden rückgängig“
  render() {
    for (const main of Services.wm.getEnumerator("mail:3pane")) {
      const d = main.document;
      let bar = d.getElementById("mcUndoSend");
      const last = [...this.pending.entries()].pop();
      if (!last) {
        bar?.remove();
        continue;
      }
      const [cw] = last;
      if (!bar) {
        bar = d.createElementNS("http://www.w3.org/1999/xhtml", "div");
        bar.id = "mcUndoSend";
        bar.setAttribute("role", "status");
        const text = d.createElementNS("http://www.w3.org/1999/xhtml", "span");
        text.className = "mc-us-text";
        const btn = d.createElementNS("http://www.w3.org/1999/xhtml", "button");
        btn.className = "mc-us-undo";
        btn.textContent = tr("Undo Send");
        bar.append(text, btn);
        d.documentElement.append(bar);
      }
      const subject = cw.document?.getElementById("msgSubject")?.value?.trim();
      bar.querySelector(".mc-us-text").textContent = this.pending.size > 1
        ? tr("Sending {n} messages …", { n: this.pending.size })
        : subject ? tr("Sending “{s}” …", { s: subject }) : tr("Sending …");
      bar.querySelector(".mc-us-undo").onclick = () => this.undo(cw);
    }
  },
};

// ---------- Später senden (wie Apple Mail) ----------
// Pfeil neben „Senden“ im Verfassen-Fenster: „Heute 21:00“, „Morgen 8:00“
// oder eine eigene Zeit. Beim Planen baut Thunderbird die fertige Mail auf
// seinem echten Sendeweg („Später senden“ in den Postausgang, mit allen
// Rückfragen, Verteilerlisten, Format, Signatur und Verschlüsselung);
// halo.spaces legt sie als Datei im Profil ab (<Profil>/halo-spaces/send-later)
// und nimmt sie wieder aus dem Postausgang. Sichtbar bleibt ein Entwurf mit der
// Kopfzeile X-Halo-Scheduled „<Zeit> <Kennung>“ (in der Datenbank über
// mailnews.customDBHeaders lesbar): zum Bearbeiten, und als Absage, wenn man
// ihn löscht. Jede halbe Minute kommen fällige Mails in den Postausgang,
// Thunderbird sendet sie dann. Läuft Thunderbird zur Zeit nicht, geht die Mail
// beim nächsten Start hinaus, immer nur von dem Rechner, der sie geplant hat.
// Zum Bearbeiten geöffnet bleibt eine Mail geplant (SendLater.edit): beim
// Schließen nach Änderungen wird sie mit derselben Zeit neu gebaut.
// X-Halo-Send-At tragen nur noch Entwürfe aus früheren Fassungen (ohne Datei,
// der Entwurf selbst geht hinaus); neu geschrieben wird sie nie: ein zweiter
// Rechner mit einer früheren Fassung sendete den Entwurf sonst zusätzlich.
const SEND_AT = "x-halo-send-at";
const SCHEDULED = "x-halo-scheduled";
// Datei ohne Entwurf (Planung abgesagt): so lange nach der Sendezeit aufheben
const SEND_LATER_KEEP_MS = 7 * 24 * 60 * 60 * 1000;
// Nachweis für Entwürfe aus früheren Fassungen (nur X-Halo-Send-At, kein Auftrag)
const SEND_PROOF = "extensions.mailcards.sendLaterProof";
// Hinweise zu geplanten Mails, die noch auf ein Hauptfenster warten
const SEND_NOTICES = "extensions.mailcards.sendLaterNotices";
// Entwurf ohne Nachweis: Hinweis erst 15 Minuten nach der Sendezeit (ein zweiter
// Rechner mit einer früheren Fassung sendet ihn bis dahin selbst)
const SEND_ALT_GRACE = 15 * 60 * 1000;
// noch nicht erfasster Entwurfsordner: außer in der Startrunde höchstens so oft vom Server holen (Konto, das nie
// antwortet, hielte sonst jede Runde bis zu einer Minute auf)
const SEND_ALT_RETRY = 10 * 60 * 1000;
// Zeitgeber: ohne Änderung und ohne fällige Mail höchstens so oft zur Sicherheit alle Entwurfsordner lesen
const SEND_SCAN_MAX = 10 * 60 * 1000;
// lokaler Entwurfsordner mit unlesbarem Verzeichnis und fälliger Mail: höchstens so oft neu aufbauen lassen; bleibt er
// so lange nach der Sendezeit unlesbar, einmal Bescheid geben
const SEND_REBUILD_RETRY = 5 * 60 * 1000;
const SEND_UNREAD_NOTICE = 15 * 60 * 1000;
// Ordner eines Auftrags unbekannt: erst so lange danach (in einer späteren Runde) gilt er als gelöscht oder umbenannt
const SEND_MISSING_WAIT = 5 * 60 * 1000;
// Kopieren in den Postausgang: nach so langer Wartezeit ohne Abschluss gilt er als offen (Sperre der Runde frei)
const SEND_COPY_LIMIT_MS = 60 * 1000;
// Kunstnummern: Thunderbird vergibt sie für Köpfe ohne Nummer vom Server (z. B. ohne Netz an IMAP abgelegt), ab
// 0xffffff80 abwärts; Reserve nach unten, echte Nummern vom Server liegen weit darunter
const SEND_PSEUDO_KEY = 0xffff0000;
// Postausgang im Hintergrund senden wie Thunderbird selbst: dessen
// automatischer Weg (nsMsgSendLater, Zeitgeber nach „Nachricht im Postausgang
// abgelegt“) überspringt Mails mit dem Flag „Queued“, also die mit
// Thunderbirds „Später senden“ absichtlich zurückgehaltenen. SendUnsentMessages()
// gilt dagegen als vom Nutzer ausgelöst und sendet den ganzen Postausgang mit.
function sendOutboxInBackground() {
  const outbox = MailServices.accounts.localFoldersServer?.rootFolder?.getFolderWithFlags(Ci.nsMsgFolderFlags.Queue);
  if (!outbox || Services.io.offline) {
    return;
  }
  Cc["@mozilla.org/messengercompose/sendlater;1"].getService(Ci.nsIMsgSendLater)
    .QueryInterface(Ci.nsIFolderListener).onMessageAdded(outbox, null);
}
const SendLater = {
  timer: null,
  // geplante Mails dieses Rechners: Kennung → { id, at, messageId (des Entwurfs), folder, key (Nummer des Entwurfs im
  // Ordner, fehlt bei einem Platzhalter), origURIs, disposition,
  // stale: Entwurf seither geändert, die abgelegte Mail ist veraltet und geht nie hinaus,
  // gone: Entwurf im noch vorhandenen Konto gelöscht, die Planung ist abgesagt,
  // subject: Betreff des Entwurfs (für Hinweise), here: Entwurf in diesem Thunderbird gelöscht oder verschoben,
  // lost: Entwurf verschwunden, ohne dass es hier geschah (Hinweis nach frischem Stand), told: Hinweis gegeben }
  jobs: null,
  // noch nicht erfasste Entwurfsordner: Adresse → Zeit des letzten Abrufs zum Erfassen (nur in dieser Fassung)
  altAsked: new Map(),
  // lokale Entwurfsordner mit unlesbarem Verzeichnis: Adresse → Zeit des letzten angestoßenen Neuaufbaus
  rebuilt: new Map(),
  // Ordner von Aufträgen, die Thunderbird nicht kennt: Adresse → Zeit, seit der er fehlt
  absent: new Map(),
  // Entwurfsordner mit unlesbarem Verzeichnis und fälliger Mail: Adresse → Zeit des ersten unlesbaren Stands (der
  // Hinweis zählt ab hier, nicht ab der Sendezeit; der Eintrag fällt weg, sobald er lesbar ist)
  unreadSince: new Map(),
  // Kennungen ohne Auftrag, deren Auftragsdatei in diesem Programmlauf schon einmal nachgelesen wurde
  reread: new Set(),
  // geplante Sendezeit (ms) einer Mail, sonst 0. IMAPDeleted: IMAP „nur als gelöscht markieren“
  // lässt den gesendeten Entwurf mit diesem Merkmal stehen
  scheduledAt(hdr) {
    const at = Number(hdr.getStringProperty(SEND_AT)) || parseInt(hdr.getStringProperty(SCHEDULED), 10);
    return at > 0 && !(hdr.flags & (Ci.nsMsgMessageFlags.Expunged | Ci.nsMsgMessageFlags.IMAPDeleted)) ? at : 0;
  },
  // Entwurf ist keine geplante Mail mehr (gesendet oder gescheitert)
  unmark(hdr) {
    hdr.setStringProperty(SEND_AT, "");
    hdr.setStringProperty(SCHEDULED, "");
  },
  // geplante Mail dieses Rechners zu einem Entwurf. Auch über die Message-ID: die eigene Kopfzeile kennt
  // Thunderbird bei einer schon offenen IMAP-Verbindung erst nach dem nächsten Start
  jobFor(hdr) {
    const id = hdr.getStringProperty(SCHEDULED).split(" ")[1];
    return this.jobs?.get(id) || [...(this.jobs?.values() || [])].find(j => j.messageId && j.messageId == hdr.messageId) || null;
  },
  // Nummer, wenn sie vom Server stammt, sonst 0 (fehlt oder Kunstnummer; gilt auch für schon gespeicherte Aufträge)
  realKey(key) {
    return key > 0 && key < SEND_PSEUDO_KEY ? key : 0;
  },
  // Nummer eines Entwurfs im Ordner für den Auftrag; 0: Platzhalter (IMAP legt nach dem Ablegen teils einen Kopf mit
  // vorläufiger Nummer an, ohne Netz einen mit Kunstnummer ohne Merkmal), der Auftrag wird dann in einer späteren
  // frischen Runde gebunden
  draftKey(hdr) {
    let pseudo = 0;
    try {
      pseudo = hdr.getUint32Property?.("pseudoHdr") || 0;
    } catch {} // gewollt: Eigenschaft fehlt, kein Platzhalter
    return pseudo ? 0 : this.realKey(hdr.messageKey);
  },
  // ist dieser Entwurf genau der, zu dem geplant wurde? Message-ID gleich; bei IMAP auch Ordner und Nummer (ein am
  // Server ersetzter Entwurf kann dieselbe Message-ID tragen, bekommt aber immer eine neue Nummer). Lokale Ordner
  // ändert nur dieses Thunderbird, und es gibt jedem Speichern eine neue Message-ID. Ohne Message-ID oder Nummer im
  // Auftrag (wird gerade geplant, Platzhalter, ältere Fassung) nicht zu unterscheiden: gilt als derselbe
  sameDraft(job, hdr) {
    if (!job.messageId) {
      return true;
    }
    if (hdr.messageId != job.messageId) {
      return false;
    }
    // maßgeblich ist der Ordner des Auftrags, nicht der des gefundenen Entwurfs: eine Kopie in lokalen Entwürfen ist
    // nicht der geplante IMAP-Entwurf (sonst wirkte ein Löschen am Handy nicht)
    if (!job.folder || !this.imapFolder(job.folder)) {
      return true;
    }
    if (hdr.folder?.URI != job.folder) {
      return false;
    }
    return !this.realKey(job.key) || hdr.messageKey == job.key;
  },
  // liegt der Ordner (Adresse) in einem IMAP-Konto? Auch, wenn Thunderbird ihn gerade nicht kennt
  imapFolder(uri) {
    try {
      const folder = MailServices.folderLookup.getFolderForURL(uri);
      if (folder) {
        return folder.server?.type == "imap";
      }
    } catch {} // gewollt: unbekannt, dann nach der Adresse
    return uri.startsWith("imap:");
  },
  // liegt der Entwurf des Auftrags noch in seinem Ordner (nicht als gelöscht markiert)?
  draftPresent(job) {
    try {
      const folder = job.folder && MailServices.folderLookup.getFolderForURL(job.folder);
      const gone = Ci.nsMsgMessageFlags.Expunged | Ci.nsMsgMessageFlags.IMAPDeleted;
      return !!folder && [...folder.msgDatabase.enumerateMessages()].some(h => !(h.flags & gone) && this.sameDraft(job, h));
    } catch {
      return false;
    }
  },
  // Aufträge ohne Nummer (geplant über einen Platzhalter, ältere Fassung) nach einem frisch gelesenen IMAP-Ordner an
  // den einen passenden Entwurf binden; bei mehreren bleibt es offen
  async bindKeys(folder, jobs) {
    if (folder.server?.type != "imap") {
      return;
    }
    let hdrs;
    try {
      hdrs = [...folder.msgDatabase.enumerateMessages()];
    } catch {
      return;
    }
    for (const job of jobs.values()) {
      if (this.realKey(job.key) || !job.messageId || job.folder != folder.URI) {
        continue;
      }
      const found = hdrs.filter(h => h.messageId == job.messageId && this.draftKey(h));
      if (found.length == 1) {
        job.key = this.draftKey(found[0]);
        await this.saveJob(job);
      }
    }
  },
  // ---- Ablage der fertigen Mails: je geplante Mail <Kennung>.eml und <Kennung>.json
  path(id, ext) {
    return PathUtils.join(PathUtils.profileDir, "halo-spaces", "send-later", `${id}.${ext}`);
  },
  async loadJobs() {
    if (this.jobs) {
      return this.jobs;
    }
    const jobs = new Map();
    const dir = PathUtils.parent(this.path("x", "eml"));
    if (await IOUtils.exists(dir)) {
      for (const file of await IOUtils.getChildren(dir)) {
        if (file.endsWith(".json")) {
          try {
            const job = await IOUtils.readJSON(file);
            jobs.set(job.id, job);
          } catch (e) {
            log("send later job error", e);
          }
        }
      }
    }
    // (zwei gleichzeitige erste Aufrufe: der frühere Stand gilt)
    this.jobs ??= jobs;
    return this.jobs;
  },
  async saveJob(job, raw = null) {
    await this.loadJobs();
    await IOUtils.makeDirectory(PathUtils.parent(this.path(job.id, "eml")), { createAncestors: true, ignoreExisting: true });
    if (raw !== null) {
      const eml = this.path(job.id, "eml");
      await IOUtils.write(eml, Uint8Array.from(raw, c => c.charCodeAt(0)), { tmpPath: `${eml}.tmp`, flush: true });
    }
    const json = this.path(job.id, "json");
    await IOUtils.writeJSON(json, job, { tmpPath: `${json}.tmp`, flush: true });
    this.jobs.set(job.id, job);
    this.dirty = true; // Planen, Bearbeiten, Absagen ändern nur Eigenschaften, ohne Meldung eines Ordners
  },
  async dropJob(job) {
    this.dirty = true;
    this.jobs?.delete(job.id);
    for (const ext of ["eml", "json"]) {
      await IOUtils.remove(this.path(job.id, ext), { ignoreAbsent: true });
    }
  },
  // fertige Mail als Byte-String, null: Datei fehlt
  async readJob(job) {
    const eml = this.path(job.id, "eml");
    if (!(await IOUtils.exists(eml))) {
      return null;
    }
    const bytes = await IOUtils.read(eml);
    const parts = [];
    for (let i = 0; i < bytes.length; i += 0x8000) {
      parts.push(String.fromCharCode(...bytes.subarray(i, i + 0x8000)));
    }
    return parts.join("");
  },
  // Hinweis als Karte im Fenster (eigene Funktion: der Test ersetzt sie, Marionette schlösse den Dialog selbst).
  // false: kein Hauptfenster, nichts gezeigt; sonst ein Promise, das mit dem Schließen des Dialogs endet
  notify(text, win = Services.wm.getMostRecentWindow("mail:3pane")) {
    if (!win || win.closed) {
      return false;
    }
    const P = Services.prompt;
    return P.asyncAlert(win.browsingContext.top, P.MODAL_TYPE_WINDOW, tr("Send Later"), text).catch(e => log("send later notice error", e)).then(() => true);
  },
  // offene Hinweise im Profil ([{ id, text }]): sie überstehen Beenden und Neustart
  notices() {
    try {
      const list = JSON.parse(Services.prefs.getStringPref(SEND_NOTICES, "[]"));
      return Array.isArray(list) ? list.filter(n => n && typeof n.text == "string") : [];
    } catch {
      return []; // gewollt: kaputt, wie leer
    }
  },
  // Hinweis zu einer geplanten Mail (id: Kennung des Auftrags bzw. Message-ID, je id nur einmal): zuerst im Profil
  // festhalten, dann zeigen, sobald ein Hauptfenster offen ist. Vor dem Zurücknehmen der Planung aufrufen
  tell(text, id) {
    const list = this.notices();
    if (!list.some(n => n.id == id)) {
      list.push({ id, text });
      Services.prefs.setStringPref(SEND_NOTICES, JSON.stringify(list.slice(-50)));
    }
    this.flush();
  },
  // offene Hinweise in einem Dialog zeigen (gleiche Texte einmal) und erst nach dem Schließen streichen; ohne
  // Hauptfenster oder bei schon offenem Dialog bleibt alles für eine spätere Runde liegen
  flush() {
    const list = this.notices();
    if (this.showing || !list.length) {
      return;
    }
    const shown = this.notify([...new Set(list.map(n => n.text))].join("\n\n"));
    if (!shown) {
      return;
    }
    this.showing = true;
    Promise.resolve(shown).catch(e => log("send later notice error", e)).then(() => {
      this.showing = false;
      const ids = new Set(list.map(n => n.id));
      Services.prefs.setStringPref(SEND_NOTICES, JSON.stringify(this.notices().filter(n => !ids.has(n.id))));
    });
  },
  showing: false,
  // Entwürfe, die gerade in einem Verfassen-Fenster offen sind: ihre Adressen und die Kennungen geplanter Mails
  // (beim Speichern wechselt die Adresse, beim Planen fehlt sie kurz)
  openDrafts() {
    const out = new Set();
    for (const win of Services.wm.getEnumerator("msgcompose")) {
      for (const id of [win.gMsgCompose?.compFields?.draftId, win.__mcScheduling, win.__mcPlanning, win.__mcPlan?.job?.id]) {
        if (id) {
          out.add(id);
        }
      }
    }
    return out;
  },
  ensureHeaderIndexed() {
    const have = Services.prefs.getCharPref("mailnews.customDBHeaders", "").toLowerCase().split(/\s+/).filter(Boolean);
    const missing = [SEND_AT, SCHEDULED].filter(h => !have.includes(h));
    if (missing.length) {
      Services.prefs.setCharPref("mailnews.customDBHeaders", [...have, ...missing].join(" "));
    }
    return have.includes(SEND_AT); // true: halo.spaces lief in diesem Profil schon
  },
  // Nachweis (nur für Entwürfe aus früheren Fassungen: X-Halo-Send-At, kein Auftrag): gesendet wird ein solcher
  // Entwurf nur, wenn seine Message-ID in ids steht. Erfasst wird beim ersten Start nach dem Update je Entwurfsordner
  // einmal (altPending, "all" bis zur ersten Runde), nur mit eigenem Absender; was später mit der Kopfzeile
  // auftaucht, geht nie hinaus. told: schon gemeldet oder gesendet, kein (weiterer) Hinweis
  proof() {
    try {
      const p = JSON.parse(Services.prefs.getStringPref(SEND_PROOF, ""));
      if (p && Array.isArray(p.ids)) {
        return { ids: p.ids, told: Array.isArray(p.told) ? p.told : [], altPending: p.altPending == "all" || Array.isArray(p.altPending) ? p.altPending : [] };
      }
    } catch {} // gewollt: fehlt oder kaputt, wie neu
    return null;
  },
  saveProof(p) {
    Services.prefs.setStringPref(SEND_PROOF, JSON.stringify({ ids: p.ids.slice(-500), told: p.told.slice(-500), altPending: p.altPending }));
  },
  // eigener Absender: Adresse im From eines Entwurfs gehört zu einer eigenen Identität
  ownSender(author, own) {
    const m = /<([^<>]+)>\s*$/.exec(author || "");
    const addr = (m ? m[1] : author || "").trim().toLowerCase();
    return !!addr && own.has(addr);
  },
  ownAddresses() {
    return new Set([...MailServices.accounts.allIdentities].map(i => (i.email || "").toLowerCase()).filter(Boolean));
  },
  // Hinweis für einen Entwurf mit Sendezeit, der ohne Nachweis liegen bleibt; false: nicht gezeigt
  tellNotSent(hdr) {
    return this.notify(tr("“{s}” was not sent. It is in Drafts: open it and send it again.", { s: hdr.mime2DecodedSubject || tr("(no subject)") }));
  },
  // Entwurf aus einer früheren Fassung: nur X-Halo-Send-At, keine Kennung, kein Auftrag. Sendezeit, sonst 0
  altAt(hdr) {
    return !hdr.getStringProperty(SCHEDULED) && Number(hdr.getStringProperty(SEND_AT)) > 0 && !this.jobFor(hdr) ? this.scheduledAt(hdr) : 0;
  },
  // Message-IDs mit Nachweis und noch nicht erfasste Ordner; je Stand der Einstellung nur einmal zerlegt
  proofIndex() {
    const text = Services.prefs.getStringPref(SEND_PROOF, "");
    if (this.proofText !== text) {
      const p = this.proof();
      this.proofText = text;
      this.proofSeen = { ids: new Set(p?.ids), pending: p ? p.altPending : "all" };
    }
    return this.proofSeen;
  },
  // Sendezeit für die Anzeige: nur wenn die Mail von hier (Auftrag, Nachweis) oder von einem anderen Rechner
  // (Kennung) wirklich hinausgeht. Entwurf aus einer früheren Fassung ohne Nachweis: 0, außer sein Ordner ist
  // noch nicht erfasst (dann bekommt er den Nachweis vielleicht noch)
  plannedAt(hdr) {
    const at = this.scheduledAt(hdr);
    if (!at || !this.altAt(hdr)) {
      return at;
    }
    const { ids, pending } = this.proofIndex();
    return ids.has(hdr.messageId) || pending == "all" || pending.includes(hdr.folder?.URI) ? at : 0;
  },
  // einmal je Entwurfsordner nach dem Update: Entwürfe aus früheren Fassungen mit eigenem Absender bekommen den
  // Nachweis. false: Ordner nicht lesbar, bleibt vorgemerkt
  capture(folder, ids, told) {
    let db;
    try {
      db = folder.msgDatabase;
    } catch {
      return false;
    }
    const own = this.ownAddresses();
    for (const hdr of db.enumerateMessages()) {
      if (this.altAt(hdr) && hdr.messageId && !told.has(hdr.messageId) && this.ownSender(hdr.author, own)) {
        ids.add(hdr.messageId);
      }
    }
    return true;
  },
  // im Verfassen-Fenster: Pfeil mit Menü neben „Senden“
  hook(win, cleanups) {
    const doc = win.document;
    const send = doc.getElementById("button-send");
    if (!send || doc.getElementById("mcSendLater")) {
      return;
    }
    const btn = doc.createXULElement("toolbarbutton");
    btn.id = "mcSendLater";
    btn.className = "toolbarbutton-1";
    btn.setAttribute("type", "menu");
    btn.setAttribute("tooltiptext", tr("Send Later"));
    const popup = doc.createXULElement("menupopup");
    popup.id = "mcSendLaterPopup";
    btn.append(popup);
    send.after(btn);
    const item = (label, fn) => {
      const it = doc.createXULElement("menuitem");
      it.setAttribute("label", label);
      it.addEventListener("command", fn);
      return it;
    };
    const fmt = { format: d => systemTime(d) };
    popup.addEventListener("popupshowing", event => {
      if (event.target != popup) {
        return;
      }
      const now = new Date();
      const tonight = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 21, 0);
      const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 8, 0);
      const items = [item(tr("Send Now"), () => win.goDoCommand("cmd_sendButton"))];
      if (now < tonight - 5 * 60 * 1000) {
        items.push(item(tr("Send {time} Tonight", { time: fmt.format(tonight) }), () => this.schedule(win, tonight)));
      }
      items.push(item(tr("Send {time} Tomorrow", { time: fmt.format(tomorrow) }), () => this.schedule(win, tomorrow)));
      items.push(doc.createXULElement("menuseparator"));
      items.push(item(tr("Send Later …"), () => this.askTime(win, btn)));
      popup.replaceChildren(...items);
    });
    cleanups?.add(() => btn.remove());
    this.edit(win, cleanups).catch(e => log("send later edit error", e));
  },
  // Verfassen-Fenster mit einer geplanten Mail: sie bleibt geplant, mit derselben Zeit. win.__mcPlan = { at, job }
  // (job null: Entwurf aus einer früheren Fassung mit Nachweis oder auf einem anderen Rechner geplant, dieser übernimmt
  // sie mit der ersten Änderung; ein Entwurf aus einer früheren Fassung ohne Nachweis gilt als gewöhnlicher Entwurf). Jedes Speichern behält die Sendezeit und merkt die abgelegte Mail als veraltet vor
  async edit(win, cleanups) {
    while (!win.closed && !(win.gMsgCompose && win.gLoadingComplete)) {
      await new Promise(r => setTimeout(r, 100));
    }
    const draftId = !win.closed && win.gMsgCompose.type == Ci.nsIMsgCompType.Draft && win.gMsgCompose.compFields.draftId;
    if (!draftId || win.__mcPlan) {
      return;
    }
    await this.loadJobs();
    const hdr = this.draftHdr(draftId);
    const job = hdr && this.jobFor(hdr);
    const at = job?.at || (hdr ? this.plannedAt(hdr) : 0);
    if (!at || win.closed) {
      return;
    }
    win.__mcPlan = { at, job };
    const { GenericSendMessage, ComposeCanClose } = win;
    win.GenericSendMessage = msgType => this.onSaveOrSend(win, msgType, GenericSendMessage);
    win.ComposeCanClose = () => this.canClose(win, ComposeCanClose);
    const onSent = () => {
      const plan = win.__mcPlan;
      if (plan && !win.__mcScheduling) {
        win.__mcPlan = null;
        if (plan.job) {
          this.dropJob(plan.job).catch(e => log("send later cleanup error", e));
        }
      }
    };
    // Änderungen gespeichert, aber nicht neu geplant („Nicht speichern“ nach dem automatischen Speichern): gleich
    // Bescheid geben statt erst zur Sendezeit
    const onUnload = () => {
      if (win.__mcPlan?.job?.stale) {
        setTimeout(() => this.check(), 1000);
      }
    };
    win.addEventListener("aftersend", onSent);
    win.addEventListener("unload", onUnload);
    cleanups?.add(() => {
      win.removeEventListener("aftersend", onSent);
      win.removeEventListener("unload", onUnload);
      if (!win.closed) {
        Object.assign(win, { GenericSendMessage, ComposeCanClose, __mcPlan: null });
      }
    });
    const bar = win.gComposeNotification;
    await bar?.appendNotification("mcSendLater", {
      label: `${tr("Send Later")}: ${appleListDate(at, new Date(), true)}`,
      priority: bar.PRIORITY_INFO_LOW,
    }, []);
  },
  // jedes Speichern und Senden im Fenster einer geplanten Mail (an Stelle von Thunderbirds GenericSendMessage)
  async onSaveOrSend(win, msgType, original) {
    const plan = win.__mcPlan;
    if (!plan || win.__mcScheduling) {
      return original(msgType);
    }
    const { SaveAsDraft, AutoSaveAsDraft } = Ci.nsIMsgCompDeliverMode;
    const fields = win.gMsgCompose.compFields;
    if (msgType != SaveAsDraft && msgType != AutoSaveAsDraft) {
      fields.deleteHeader("X-Halo-Scheduled"); // geht nicht an die Empfänger und in keine Vorlage
      return original(msgType);
    }
    if (win.gCloseWindowAfterSave) {
      // „Speichern“ in der Rückfrage beim Schließen: mit derselben Zeit neu planen, das speichert den Entwurf mit
      win.gCloseWindowAfterSave = false;
      return this.replan(win);
    }
    // zuerst vormerken, dann speichern: der alte Text geht auch nach einem Absturz nicht mehr hinaus
    plan.job = { ...(plan.job || { id: Services.uuid.generateUUID().toString().slice(1, -1), at: plan.at, messageId: "", folder: "" }), stale: true };
    await this.saveJob(plan.job);
    fields.setHeader("X-Halo-Scheduled", `${plan.at} ${plan.job.id}`);
    const result = await original(msgType);
    const draft = await this.findById(MailServices.folderLookup.getFolderForURL(win.gMsgCompose?.savedFolderURI || ""), fields.messageId, 4);
    // (inzwischen gesendet oder neu geplant: nichts mehr festzuhalten)
    if (draft && win.__mcPlan == plan && this.jobs.has(plan.job.id)) {
      draft.setStringProperty(SCHEDULED, `${plan.at} ${plan.job.id}`);
      Object.assign(plan.job, { messageId: draft.messageId, folder: draft.folder.URI, key: this.draftKey(draft) });
      await this.saveJob(plan.job);
    }
    return result;
  },
  // Schließen und Beenden (an Stelle von Thunderbirds ComposeCanClose). Ist alles gespeichert, aber noch nicht neu
  // geplant, jetzt neu planen; das Fenster schließt danach selbst
  canClose(win, original) {
    const plan = win.__mcPlan;
    if (win.__mcScheduling) {
      return false;
    }
    // (sonst fragt Thunderbird; „Nicht speichern“ verwirft, was im Fenster steht)
    const unsaved = win.gContentChanged || win.gMsgCompose?.bodyModified || win.gAutoSaveKickedIn || win.gReceiptOptionChanged || win.gDSNOptionChanged;
    if (!original()) {
      return false;
    }
    if (plan?.job?.stale && !unsaved) {
      // (bis zum Ende der laufenden Beenden-Anfrage festgehalten: sie fragt nach dem Neuplanen selbst noch einmal)
      const replan = this.replan(win).catch(e => {
        log("send later replan error", e);
        return false;
      });
      this.replanning.add(replan);
      Services.tm.dispatchToMainThread(() => this.replanning.delete(replan));
      return false;
    }
    return true;
  },
  // Neuplanen aus canClose, begonnen in diesem Durchgang der Ereignisschleife (Promise mit true: geglückt)
  replanning: new Set(),
  quitObserver: null,
  quitAsking: false,
  // Beenden mit einer gespeicherten, noch nicht neu geplanten Mail: canClose sagt das Beenden ab und plant neu. Ist die
  // Anfrage vorbei (alle Beobachter gefragt), auf das Neuplanen warten und, wenn alles geglückt ist, mit denselben
  // Angaben neu anfragen. Scheitert ein Neuplanen oder ist die Zeit vorbei (Rückfrage), bleibt Thunderbird offen
  observeQuit() {
    if (this.quitObserver) {
      return;
    }
    this.quitObserver = {
      // die Verfassen-Fenster fragen vor oder nach diesem Beobachter: Neuplanen von davor jetzt, von danach nach der
      // Anfrage einsammeln (beides vor dem Austragen aus replanning, das erst nach der Anfrage drankommt)
      observe: (subject, topic, data) => {
        if (this.quitAsking) {
          return;
        }
        const started = new Set(this.replanning);
        Services.tm.dispatchToMainThread(() => {
          this.replanning.forEach(r => started.add(r));
          this.quitAfterReplan(subject, data, [...started]).catch(e => log("send later quit error", e));
        });
      },
    };
    Services.obs.addObserver(this.quitObserver, "quit-application-requested");
  },
  unobserveQuit() {
    if (this.quitObserver) {
      Services.obs.removeObserver(this.quitObserver, "quit-application-requested");
      this.quitObserver = null;
    }
  },
  async quitAfterReplan(subject, data, replans) {
    let cancelled = false;
    try {
      cancelled = subject.QueryInterface(Ci.nsISupportsPRBool).data;
    } catch {} // gewollt: keine Antwort lesbar, nichts tun
    if (!cancelled || !replans.length || !(await Promise.all(replans)).every(Boolean)) {
      return false;
    }
    return quitAgain(data, this);
  },
  // geänderte Mail mit derselben Zeit neu planen; ist die Zeit vorbei, zuerst fragen
  async replan(win) {
    const plan = win.__mcPlan;
    if (plan.at > Date.now()) {
      return this.schedule(win, new Date(plan.at));
    }
    if (win.__mcAsking) {
      return false;
    }
    win.__mcAsking = true;
    const answer = await this.askPassed(win).finally(() => {
      win.__mcAsking = false;
    });
    if (answer == "send") {
      win.goDoCommand("cmd_sendButton");
    } else if (answer == "save") {
      // gewöhnlicher Entwurf ohne Sendezeit
      win.__mcPlan = null;
      win.gMsgCompose.compFields.deleteHeader("X-Halo-Scheduled");
      if (plan.job) {
        await this.dropJob(plan.job);
      }
      win.gCloseWindowAfterSave = true;
      await win.GenericSendMessage(Ci.nsIMsgCompDeliverMode.AutoSaveAsDraft);
    }
    return false;
  },
  // „Jetzt senden“, „Speichern“ (als Entwurf) oder Abbrechen (eigene Funktion: der Test ersetzt sie, Marionette
  // schlösse den Dialog selbst)
  async askPassed(win) {
    const P = Services.prompt;
    const flags = P.BUTTON_POS_0 * P.BUTTON_TITLE_IS_STRING + P.BUTTON_POS_1 * P.BUTTON_TITLE_CANCEL + P.BUTTON_POS_2 * P.BUTTON_TITLE_SAVE;
    const result = await P.asyncConfirmEx(win.browsingContext.top, P.MODAL_TYPE_WINDOW, tr("Send Later"),
      tr("The scheduled time has passed. Send this message now?"), flags, tr("Send Now"), null, null, null, false);
    return ["send", "", "save"][result.getProperty("buttonNumClicked")] || "";
  },
  // eigene Zeit: kleines Popover mit Datum und Uhrzeit
  askTime(win, anchor) {
    const doc = win.document;
    const X = "http://www.w3.org/1999/xhtml";
    let panel = doc.getElementById("mcSendLaterPanel");
    if (!panel) {
      panel = doc.createXULElement("panel");
      panel.id = "mcSendLaterPanel";
      panel.setAttribute("type", "arrow");
      const box = doc.createElementNS(X, "div");
      box.className = "mc-sl-box";
      const title = doc.createElementNS(X, "div");
      title.className = "mc-sl-title";
      title.textContent = tr("Send Later");
      const input = doc.createElementNS(X, "input");
      input.type = "datetime-local";
      input.className = "mc-sl-when";
      const ok = doc.createElementNS(X, "button");
      ok.className = "mc-sl-ok";
      ok.textContent = tr("Schedule");
      box.append(title, input, ok);
      panel.append(box);
      doc.documentElement.append(panel);
      ok.addEventListener("click", () => {
        const when = input.value ? new Date(input.value) : null;
        if (when && when > new Date()) {
          panel.hidePopup();
          this.schedule(win, when);
        }
      });
    }
    const input = panel.querySelector(".mc-sl-when");
    const pad = n => String(n).padStart(2, "0");
    const t = new Date(Date.now() + 60 * 60 * 1000);
    input.value = `${t.getFullYear()}-${pad(t.getMonth() + 1)}-${pad(t.getDate())}T${pad(t.getHours())}:00`;
    panel.openPopup(anchor, "after_end", 0, 4);
  },
  // ein Schritt auf Thunderbirds eigenem Weg (Senden bzw. Speichern). Thunderbird fängt Fehler selbst ab und
  // kehrt normal zurück; ob es geklappt hat, zeigt erst die Mail im Zielordner. Bewusst ohne Zeitgrenze
  // (langsamer Server): das Fenster bleibt währenddessen offen
  async step(win, msgType) {
    const idle = async () => {
      while (!win.closed && (win.gSaveOperationInProgress || win.gSendOperationInProgress)) {
        await new Promise(r => setTimeout(r, 50));
      }
    };
    await idle(); // läuft gerade das automatische Speichern, zuerst dessen Ende
    await win.GenericSendMessage(msgType);
    await idle();
  },
  // Mail mit dieser Message-ID in einem Ordner; IMAP zeigt eine eben abgelegte teils erst nach dem nächsten Abgleich
  async findById(folder, messageId, tries = 1) {
    const id = String(messageId || "").trim().replace(/^<|>$/g, "");
    for (let i = 0; id && folder && i < tries; i++) {
      if (i) {
        await this.refresh(folder);
      }
      const hdr = folder.msgDatabase?.getMsgHdrForMessageID(id);
      if (hdr) {
        return hdr;
      }
    }
    return null;
  },
  // Ordner vom Server auffrischen und das Ende abwarten; false: kein frischer Stand (Server nicht erreichbar, Fehler).
  // Es zählt nur das Ergebnis des Abrufs: „FolderLoaded“ meldet Thunderbird auch, wenn der Abruf gerade scheitert
  refresh(folder) {
    if (folder.server.type != "imap" || folder.getFlag(Ci.nsMsgFolderFlags.ImapNoselect)) {
      return Promise.resolve(true);
    }
    return new Promise(resolve => {
      let finished = false, again = null;
      const done = fresh => {
        if (!finished) {
          finished = true;
          clearTimeout(again);
          clearTimeout(limit);
          resolve(fresh);
        }
      };
      const limit = setTimeout(() => done(false), 60000);
      const listener = {
        OnStartRunningUrl() {},
        OnStopRunningUrl: (url, exitCode) => done(Components.isSuccessCode(exitCode)),
      };
      // läuft für den Ordner schon ein Abruf, übergeht Thunderbird die Bitte ohne jede Meldung: wiederholen
      const ask = () => {
        if (finished) {
          return;
        }
        again = setTimeout(ask, 2000);
        try {
          folder.QueryInterface(Ci.nsIMsgImapMailFolder).updateFolderWithListener(null, listener);
        } catch (e) {
          log("send later refresh error", e);
        }
      };
      ask();
    });
  },
  // Postausgang, in den Thunderbirds „Später senden“ schreibt
  laterFolder() {
    try {
      const uri = Services.prefs.getCharPref("mail.default_sendlater_uri", "");
      const folder = uri && MailServices.folderLookup.getFolderForURL(uri);
      if (folder) {
        return folder;
      }
    } catch {} // gewollt: Einstellung unbrauchbar, der Postausgang der Lokalen Ordner
    return this.outbox();
  },
  // genau diese Kopie einer fertigen Mail aus dem Postausgang nehmen und nachsehen, ob sie weg ist (der Ordner kann
  // gerade beschäftigt sein). Nachgesehen wird über ihren Schlüssel, nicht über die Message-ID: eine andere Mail mit
  // derselben Message-ID (vom Nutzer selbst abgelegt) bleibt. Endgültig: im Papierkorb läge sonst die fertige Mail
  // samt Blindkopie-Empfängern
  async dropHdr(hdr) {
    const there = () => {
      const db = hdr.folder?.msgDatabase;
      return !db || db.containsKey(hdr.messageKey);
    };
    for (let i = 0; i < 20 && there(); i++) {
      if (i) {
        await new Promise(r => setTimeout(r, 250));
      }
      try {
        hdr.folder.deleteMessages([hdr], null, true, false, null, false);
      } catch (e) {
        log("send later copy error", e);
      }
    }
    return !there();
  },
  // Kopien aus dem Postausgang nehmen: nach dem Start (endete Thunderbird mitten im Planen, kann die Kopie noch dort
  // liegen) und in jeder Runde, solange ein Merker eines gescheiterten Planens liegt (job.copy). Weg darf nur, was
  // zurückgehalten ist und Byte für Byte einer abgelegten Mail gleicht, und nur genau diese Mail; alles andere hat der
  // Nutzer selbst dorthin gelegt
  copiesCleared: false,
  // Zielordner + Message-ID → "wait" (Abschluss des Kopierens steht aus) | Kennung des Auftrags bzw. true (verspätet
  // geglückt) | false (verspätet gescheitert)
  hung: new Map(),
  // Kopieren in den Postausgang: danach gilt der Abschluss als offen
  copyLimit: SEND_COPY_LIMIT_MS,
  async clearCopies() {
    const db = !this.copiesCleared && this.laterFolder()?.msgDatabase;
    if (!db) {
      return;
    }
    const held = [...db.enumerateMessages()].filter(h => h.flags & Ci.nsMsgMessageFlags.Queued);
    const open = this.openDrafts();
    let cleared = true;
    for (const job of [...(await this.loadJobs()).values()]) {
      if (open.has(job.id) || !held.length && !job.copy) {
        cleared &&= !job.copy;
        continue;
      }
      const raw = await this.readJob(job);
      const id = raw && /^message-id:\s*<([^>]*)>/im.exec(this.head(raw))?.[1];
      let gone = true;
      for (const h of id ? held.filter(h => h.messageId == id) : []) {
        if (this.stripHeader(await this.readRaw(h)) == raw) {
          gone = await this.dropHdr(h) && gone;
        }
      }
      cleared &&= gone;
      if (gone && job.copy && this.jobs?.get(job.id) == job) {
        await this.dropJob(job); // Kopie weg (oder vom Nutzer selbst gelöscht bzw. gesendet): Merker weg
      }
    }
    // (entstand während dieses Durchgangs ein Merker, den er nicht mehr gesehen hat: nächste Runde wieder)
    this.copiesCleared = cleared && ![...(this.jobs?.values() || [])].some(j => j.copy);
  },
  // abgelegte Mail als gewöhnlichen Entwurf in die Lokalen Ordner, mit Hinweis
  async rescue(job) {
    const raw = await this.readJob(job);
    const drafts = raw !== null && this.localFolder(Ci.nsMsgFolderFlags.Drafts, "Drafts");
    if (drafts && await this.queueRaw(raw, drafts)) {
      this.tell(tr("A scheduled message was not sent. It is in Drafts: open it and send it again."), job.id);
      await this.dropJob(job);
    }
  },
  // Planen; true nur, wenn fertige Mail und Entwurf nachweislich abgelegt sind. Sonst bleibt das Fenster mit
  // allem Geschriebenen offen
  async schedule(win, when) {
    if (win.__mcScheduling) {
      return false;
    }
    win.__mcScheduling = win.gMsgCompose.compFields.draftId || true; // (Adresse des bisherigen Entwurfs für openDrafts)
    const { Later, SaveAsDraft } = Ci.nsIMsgCompDeliverMode;
    const autosave = win.gAutoSaveTimeout;
    win.clearTimeout(autosave);
    // nach dem Senden schließt Thunderbird das Fenster selbst, gebraucht wird es noch für den Entwurf; auch der
    // Schließknopf des Systems („close“) wirkt bis zum Ende des Planens nicht
    const keepOpen = event => {
      if (event.target == win || event.target == win.document) {
        event.preventDefault();
      }
    };
    // Rückfragen vor dem Senden (Adresse, Betreff, Anhang) hat Thunderbird schon selbst gezeigt
    let asked = false;
    const onPrepared = event => {
      asked ||= !!event.detail?.exception;
    };
    win.addEventListener("DOMWindowClose", keepOpen);
    win.addEventListener("close", keepOpen);
    win.addEventListener("compose-prepare-message-completed", onPrepared);
    // Fenster bis zum Ende des Planens gesperrt (Senden, Tippen): Thunderbird entsperrt nach jedem seiner Schritte selbst
    const lock = on => {
      try {
        if (!win.closed) {
          win.ToggleWindowLock?.(on);
        }
      } catch (e) {
        log("send later lock error", e);
      }
    };
    const previous = win.__mcPlan?.job; // bisherige Fassung derselben Mail
    const wasValid = previous && !previous.stale;
    let job = null, queued = null, done = false, left = false, kept = false; // left: Kopie liegt noch im Postausgang, kept: dazu liegt ein Merker
    try {
      this.ensureHeaderIndexed();
      // scheitert das neue Planen, geht die bisherige Fassung nicht mit altem Text oder zur alten Zeit hinaus
      if (wasValid) {
        previous.stale = true;
        await this.saveJob(previous);
      }
      await win.pillifyRecipients(); // getippte Adressen übernehmen wie vor jedem Senden
      win.updateSendLock();
      if (win.gWindowLocked || win.gSendLocked || win.gNumUploadingAttachments) {
        throw new Error("sending not possible now");
      }
      const fields = win.gMsgCompose.compFields;
      const { forcePlainText, useMultipartAlternative, draftId } = fields;
      const before = draftId ? this.draftHdr(draftId) : null;
      // liegt zu dieser Mail noch der Merker eines gescheiterten Planens (Thunderbird behält die Message-ID je Fenster),
      // erst dessen Kopie weg; sonst gingen alte und neue Fassung mit „Senden“ im Postausgang hinaus
      const mid = String(fields.messageId || "").trim().replace(/^<|>$/g, "");
      const marked = async () => !!mid && [...(await this.loadJobs()).values()].some(j => j.copy == mid);
      if (await marked()) {
        this.copiesCleared = false;
        await this.clearCopies();
        if (await marked()) {
          left = kept = true;
          throw new Error("earlier copy still in outbox");
        }
      }
      fields.deleteHeader("X-Halo-Send-At");
      fields.deleteHeader("X-Halo-Scheduled");
      // 1. fertige Mail. Der bisherige Entwurf bleibt, bis der neue liegt (Thunderbird löschte ihn hier schon)
      // (Postausgang vor dem Bau nicht lesbar: wie bisher weiter, Thunderbird öffnet ihn beim Bau selbst)
      let known = new Set();
      try {
        known = new Set([...(this.laterFolder()?.msgDatabase?.enumerateMessages() || [])].map(h => h.messageKey));
      } catch (e) {
        log("send later outbox not readable before build", e);
      }
      fields.draftId = "";
      try {
        await this.step(win, Later);
      } finally {
        fields.draftId = draftId;
        lock(true);
      }
      queued = await this.findById(this.laterFolder(), fields.messageId);
      if (queued && known.has(queued.messageKey)) {
        // lag schon vorher dort (gleiche Message-ID, etwa vom Nutzer selbst abgelegt): die eben gebaute nehmen
        const id = queued.messageId;
        queued = [...this.laterFolder().msgDatabase.enumerateMessages()].find(h => h.messageId == id && !known.has(h.messageKey)) || null;
      }
      if (!queued) {
        throw new Error("message not built");
      }
      const raw = this.stripHeader(await this.readRaw(queued));
      if (!/\n\r?\n/.test(raw)) {
        throw new Error("message not readable");
      }
      job = {
        id: Services.uuid.generateUUID().toString().slice(1, -1),
        at: when.getTime(),
        messageId: "",
        folder: "",
        // Antwort oder Weiterleitung: Thunderbird kennzeichnet damit nach dem Senden das Original
        origURIs: queued.getStringProperty("origURIs"),
        disposition: queued.getStringProperty("queuedDisposition") || before?.getStringProperty("queuedDisposition") || "",
      };
      win.__mcPlanning = job.id;
      await this.saveJob(job, raw);
      // Kopie im Postausgang gleich wieder weg, nicht erst nach dem Entwurf (langsamer Server): endete Thunderbird
      // dazwischen, böte es beim nächsten Start an, sie zu senden, und zur geplanten Zeit ginge die Mail erneut hinaus
      if (!(await this.dropHdr(queued))) {
        throw new Error("copy still in outbox");
      }
      queued = null;
      // 2. Entwurf zum Ansehen und Bearbeiten, so wie vor dem Senden (dort angehängter eigener Schlüssel und
      // festgelegtes Format wieder weg)
      win.Enigmail?.msg?.removeAttachedKey?.();
      Object.assign(fields, { forcePlainText, useMultipartAlternative });
      fields.setHeader("X-Halo-Scheduled", `${job.at} ${job.id}`);
      await this.step(win, SaveAsDraft);
      lock(true);
      const draft = await this.findById(MailServices.folderLookup.getFolderForURL(win.gMsgCompose.savedFolderURI), fields.messageId, 4);
      if (!draft) {
        throw new Error("draft not saved");
      }
      draft.setStringProperty(SCHEDULED, `${job.at} ${job.id}`);
      job.messageId = draft.messageId;
      job.subject = draft.mime2DecodedSubject || "";
      job.folder = draft.folder.URI;
      job.key = this.draftKey(draft);
      await this.saveJob(job);
      done = true;
    } catch (e) {
      log("send later error", e);
    }
    try {
      if (queued) {
        left = !(await this.dropHdr(queued).catch(() => false));
      }
      if (wasValid && !done && asked) {
        delete previous.stale; // vom Nutzer abgebrochen: es bleibt bei der bisherigen Planung
        await this.saveJob(previous);
      }
      const drop = done ? previous : job;
      if (left && job && this.jobs?.get(job.id) == job) {
        // Kopie nicht wegzubekommen: Auftrag samt Datei als Merker behalten (geht nie hinaus); clearCopies nimmt die
        // Kopie in den nächsten Runden und beim Start heraus und löscht ihn dann
        job.stale = true;
        this.copiesCleared = false;
        try {
          job.copy = queued.messageId || true;
        } catch {
          job.copy = true; // (dann sperrt neu planen nicht, geräumt wird trotzdem)
        }
        await this.saveJob(job);
        kept = true;
      } else if (!done && job && win.closed && this.jobs?.get(job.id) == job) {
        // Fenster trotz Sperre weg, bevor der Entwurf lag: die fertige Mail als Entwurf retten (mit Hinweis), statt sie
        // zu verwerfen; Getipptes ginge sonst mit dem Fenster verloren
        // (eine bisherige Fassung bleibt veraltet: ihr Entwurf bekommt in der nächsten Runde den Hinweis „nicht gesendet“)
        await this.rescue(job);
      } else if (drop) {
        await this.dropJob(drop);
      }
    } catch (e) {
      log("send later cleanup error", e);
    }
    win.removeEventListener("DOMWindowClose", keepOpen);
    win.removeEventListener("close", keepOpen);
    win.removeEventListener("compose-prepare-message-completed", onPrepared);
    win.__mcScheduling = win.__mcPlanning = null;
    if (done) {
      win.__mcPlan = null;
      win.close();
      this.check(true);
      return true;
    }
    if (!win.closed) {
      lock(false);
      // (sonst ginge die Kopfzeile bei „Senden“ mit an die Empfänger)
      win.gMsgCompose.compFields.deleteHeader("X-Halo-Scheduled");
      win.gContentChanged = true; // beim Schließen wieder nach dem Speichern fragen
      if (autosave) {
        win.gAutoSaveTimeout = win.setTimeout(win.AutoSave, win.gAutoSaveInterval);
      }
      if (left && kept) {
        this.notify(tr("This message could not be scheduled and is still open. A copy remains in the Outbox and will be removed automatically. Until then, do not send anything from the Outbox."), win);
      } else if (left) {
        this.notify(tr("This message could not be scheduled and is still open. A copy remains in the Outbox. Please delete it there before sending anything from the Outbox."), win);
      } else if (!asked) {
        this.notify(tr("This message could not be scheduled. It is still open and has not been sent."), win);
      }
    }
    return false;
  },
  // Kopf eines Entwurfs aus seiner Adresse (compFields.draftId), null: gibt es nicht mehr
  draftHdr(uri) {
    try {
      return MailServices.messageServiceFromURI(uri).messageURIToMsgHdr(uri);
    } catch {
      return null;
    }
  },
  // Zeitgeber dieser Fassung: retry (Warten auf das Hauptfenster), first (erste Runde), timer (alle 30 s). Alle drei
  // werden beim Abbau gestoppt; sonst liefe nach einem Update ohne Neustart ein zweiter Prüfer mit eigener
  // Auftragsliste weiter und könnte dieselbe Mail ein zweites Mal ablegen
  retry: null,
  first: null,
  hooked: false,
  // Abbau: gen zählt hoch, eine gerade laufende Runde legt danach nichts mehr ab (die neue Fassung liest Aufträge und
  // Nachweis selbst); ended: diese Fassung ist abgebaut, bis start() sie wieder aufnimmt
  gen: 0,
  ended: false,
  start(again = false) {
    if (!again) {
      const before = this.ensureHeaderIndexed();
      if (!this.proof()) {
        // erster Start mit Nachweis: nach einem Update die vorhandenen Entwürfe erfassen, nach einer Neuinstallation keine
        this.saveProof({ ids: [], told: [], altPending: before ? "all" : [] });
      }
    }
    if (this.timer || this.retry && !again) {
      return;
    }
    this.retry = null;
    if (!enhancer) {
      return; // inzwischen abgebaut: kein Prüfer einer beendeten Fassung
    }
    this.ended = false;
    if (!this.hooked) {
      this.hooked = true;
      this.observeQuit();
      // Änderungen in Entwurfsordnern und Ordnern geplanter Mails, unabhängig von Fenstern (eine Runde liest erst dann)
      this.watch = {
        onMessageAdded: folder => this.touch(folder),
        onMessageRemoved: folder => this.touch(folder),
        onFolderPropertyFlagChanged: (hdr, property, oldFlag, newFlag) => {
          if ((oldFlag ^ newFlag) & Ci.nsMsgMessageFlags.IMAPDeleted) {
            this.touch(hdr?.folder);
          }
        },
      };
      const LF = Ci.nsIFolderListener;
      MailServices.mailSession.AddFolderListener(this.watch, LF.added | LF.removed | LF.propertyFlagChanged);
      // in diesem Thunderbird gelöscht oder verschoben: die Absage bleibt still. Sicher von hier sind nur Verschieben
      // und Löschen in einem lokalen Ordner; IMAP meldet „gelöscht“ auch, wenn die Mail am Server verschwunden ist
      this.mfnWatch = {
        msgsDeleted: hdrs => this.goneHere(hdrs, false),
        msgsMoveCopyCompleted: (move, hdrs) => move && this.goneHere(hdrs, true),
      };
      const mfn = MailServices.mfn;
      mfn.addListener(this.mfnWatch, mfn.msgsDeleted | mfn.msgsMoveCopyCompleted);
      enhancer.restorers.push(() => {
        this.unobserveQuit();
        // (sonst bliebe diese Fassung nach einem Update ohne Neustart über den Lauscher erreichbar)
        MailServices.mailSession.RemoveFolderListener(this.watch);
        MailServices.mfn.removeListener(this.mfnWatch);
        this.watch = this.mfnWatch = null;
        this.gen++;
        this.ended = true;
        clearTimeout(this.retry);
        clearTimeout(this.first);
        clearInterval(this.timer);
        this.timer = this.retry = this.first = null;
        this.hooked = false;
        this.dirty = true; // beginnt neu: die erste Runde liest wieder alles
        this.nextDue = 0;
      });
    }
    if (!Services.wm.getMostRecentWindow("mail:3pane")) {
      this.retry = setTimeout(() => this.start(true), 3000); // Hauptfenster noch nicht offen
      return;
    }
    // Modul-Zeitgeber: ein Fenster-Zeitgeber endete mit diesem Hauptfenster,
    // auch wenn ein anderes offen bleibt – und start() setzte ihn nie wieder auf
    this.timer = setInterval(() => this.tick(), 30 * 1000);
    this.first = setTimeout(() => this.check(true), 5000);
  },
  // Runde des Zeitgebers: nur nachsehen, wenn sich etwas geändert hat (dirty), eine Mail fällig ist (nextDue), eine
  // Kopie im Postausgang noch weg muss, ein Kopieren aussteht, oder zur Sicherheit alle 10 Minuten. check() selbst
  // bleibt „jetzt nachsehen“. Math.abs: nach einer zurückgestellten Systemuhr sofort. true: Runde angestoßen
  dirty: true,
  nextDue: 0,
  lastScan: 0,
  watch: null,
  // Runde hat die Anzeige geändert (für countScheduled am Ende; null: unbekannt, dann zählen)
  touched: null,
  // letzte Runde konnte einen Hinweis „nicht gesendet“ nicht zeigen (kein Hauptfenster)
  unshown: false,
  tick(now = Date.now()) {
    if (this.busy || this.ended) {
      return false;
    }
    // festgehaltene Hinweise auch in Ruhe: spätestens 30 s, nachdem ein Hauptfenster offen ist
    this.flush();
    // ein nicht gezeigter Hinweis „nicht gesendet“ (Entwurf ohne Nachweis) kommt nur mit einer Runde: sobald ein
    // Hauptfenster offen ist, gleich eine; ohne Fenster keine Dauerrunde
    const win = this.unshown && Services.wm.getMostRecentWindow("mail:3pane");
    const show = !!win && !win.closed;
    if (!show && !this.dirty && this.copiesCleared && !this.hung.size && now < this.nextDue && Math.abs(now - this.lastScan) < SEND_SCAN_MAX) {
      return false;
    }
    this.check(); // (fängt seine Fehler selbst)
    return true;
  },
  mfnWatch: null,
  // Entwürfe geplanter Mails, die dieses Thunderbird löscht (lokal) oder verschiebt: here merken
  goneHere(hdrs, moved) {
    for (const hdr of hdrs || []) {
      try {
        if (!moved && hdr.folder?.server?.type == "imap") {
          continue;
        }
        const job = this.jobFor(hdr);
        if (job && !job.here && this.sameDraft(job, hdr)) {
          job.here = true;
          this.saveJob(job).catch(e => log("send later job error", e));
        }
      } catch (e) {
        log("send later job error", e); // Kopf schon ungültig: dann gilt es als anderswo
      }
    }
  },
  // Meldung eines Ordners: zählt, wenn es ein Entwurfsordner ist oder einer, in dem ein Auftrag seinen Entwurf hat
  touch(folder) {
    try {
      if (folder && (folder.isSpecialFolder?.(Ci.nsMsgFolderFlags.Drafts, true) ||
          [...(this.jobs?.values() || [])].some(j => j.folder && j.folder == folder.URI))) {
        this.dirty = true;
      }
    } catch {
      this.dirty = true; // gewollt: Ordner nicht zu prüfen, dann lieber einmal mehr lesen
    }
  },
  async draftFolders() {
    const out = new Set();
    for (const id of MailServices.accounts.allIdentities) {
      try {
        // neuere Versionen: getOrCreateDraftsFolderAsync; ESR 153: draftsFolderURI
        const uri = id.draftsFolderURI || id.draftFolder;
        const f = typeof id.getOrCreateDraftsFolderAsync == "function" ? await id.getOrCreateDraftsFolderAsync()
          : uri && (MailServices.folderLookup.getFolderForURL(uri) || MailServices.folderLookup.getOrCreateFolderForURL?.(uri));
        if (f) {
          out.add(f);
        }
      } catch {} // gewollt: Ordner unbekannt, wird übersprungen
    }
    try {
      const local = MailServices.accounts.localFoldersServer.rootFolder.getFolderWithFlags(Ci.nsMsgFolderFlags.Drafts);
      if (local) {
        out.add(local);
      }
    } catch {} // gewollt: ohne „Lokale Ordner“
    return [...out];
  },
  // fällige Mails in den Postausgang, dann senden; update: Ordner in jedem Fall vom Server auffrischen
  async check(update = false) {
    if (update) {
      this.dirty = true; // (vor der Sperre: eine Bitte während einer laufenden Runde geht sonst verloren)
    }
    if (this.busy || this.ended) {
      return;
    }
    this.busy = true;
    // nach jedem Warten: inzwischen abgebaut (Update ohne Neustart), dann nichts mehr ablegen
    const gen = this.gen;
    const stopped = () => this.gen != gen;
    let proof = null, before = "", ids = null, told = null, altSent = false;
    try {
      await this.clearCopies().catch(e => log("send later copy error", e));
      if (Services.io.offline || stopped()) {
        return;
      }
      const jobs = await this.loadJobs();
      const drafts = await this.draftFolders();
      if (stopped()) {
        return;
      }
      // ab hier liest die Runde: Änderungen danach gelten für die nächste. again: gleich die nächste Runde des
      // Zeitgebers; info.next: früheste Zeit, zu der in einem Ordner etwas zu tun ist; touched: Anzeige ändert sich
      this.dirty = false;
      this.unshown = false;
      let again = false, touched = update;
      const info = { next: Infinity, held: false, touched: false };
      const folders = new Set(drafts);
      const missing = new Set(); // Ordner von Aufträgen, die es nicht mehr gibt (gelöscht, umbenannt; Adressen)
      const loaded = new Set(); // Konten, deren Ordner in dieser Runde eingelesen wurden
      const lookup = uri => MailServices.folderLookup.getFolderForURL(uri);
      for (const job of jobs.values()) {
        let folder = job.folder && lookup(job.folder);
        if (!folder && job.folder) {
          // Thunderbird kennt nur schon eingelesene Ordner (kurz nach dem Start, viele Konten): die Ordner des Kontos
          // einlesen und erneut nachsehen
          for (const server of MailServices.accounts.allServers) {
            const uri = server.serverURI;
            if ((job.folder == uri || job.folder.startsWith(`${uri}/`)) && !loaded.has(uri)) {
              loaded.add(uri);
              try {
                server.rootFolder.descendants; // (der Abruf liest die Ordner ein)
              } catch {} // gewollt: Konto nicht lesbar, dann bleibt er fehlend
              folder = lookup(job.folder);
            }
          }
        }
        if (folder) {
          folders.add(folder);
          this.absent.delete(job.folder);
        } else if (job.folder) {
          // fehlend erst, wenn er in einer späteren Runde einige Minuten danach noch fehlt (ein Server, der ihn einmal
          // nicht auflistet, nimmt ihn sonst vorübergehend aus dem Ordnerbaum); bis dahin wird gewartet
          const since = this.absent.get(job.folder);
          if (since === undefined) {
            this.absent.set(job.folder, Date.now());
          } else if (Date.now() - since >= SEND_MISSING_WAIT) {
            missing.add(job.folder);
          }
        }
      }
      // Nachweis: nur für Entwürfe aus früheren Fassungen (X-Halo-Send-At ohne Auftrag). Aufträge fragen ihn nie
      proof = this.proof() || { ids: [], told: [], altPending: [] };
      before = JSON.stringify(proof);
      if (proof.altPending == "all" && drafts.length) {
        proof.altPending = drafts.map(f => f.URI);
      }
      if (!Array.isArray(proof.altPending)) {
        proof = null; // Entwurfsordner noch nicht bekannt: in dieser Runde nur Aufträge, die nächste Runde wieder
        again = true;
      }
      ids = new Set(proof?.ids);
      told = new Set(proof?.told);
      const seen = new Set(); // geplante Mails, deren Entwurf noch liegt
      const strangers = new Map(); // Kennungen ohne Auftrag hier → ihr Entwurf (Kopfzeile)
      let complete = update; // alle Ordner frisch gelesen
      const fresh = new Set(); // in dieser Runde frisch gelesene Ordner (Adressen)
      const unread = new Set(); // Ordner, deren Verzeichnis in dieser Runde nicht lesbar war (Adressen)
      let reached = true; // kein Abruf gescheitert
      let moved = 0;
      for (const folder of folders) {
        if (stopped()) {
          break;
        }
        // Maßgeblich ist der Stand auf dem Server: am Handy gelöscht heißt nicht senden. Ohne frischen Stand
        // (keine Verbindung) in dieser Runde nichts senden, die nächste versucht es wieder
        const imap = folder.server?.type == "imap";
        // noch nicht erfasster Ordner: auffrischen, bis er erfasst ist (auch nach einem Start ohne Netz), außer in der
        // Startrunde höchstens alle 10 Minuten
        const pending = !!proof && proof.altPending.includes(folder.URI);
        // (auch, wenn ein Entwurf zu einem Auftrag passt, aber nicht der geplante ist: entschieden wird nur frisch)
        // Auftrag hier noch ohne Nummer: bald nach dem Planen binden, nicht erst zur Sendezeit (bis dahin könnte der
        // Entwurf am Server mit gleicher Message-ID ersetzt sein, gebunden würde dann an den neuen)
        // Vorab gelesen nur bei IMAP und nur einmal: ohne Abruf in dieser Runde gilt dieses Ergebnis auch unten (ein
        // Durchlauf je Ordner); nach einem Abruf wird neu gelesen
        let pre = null;
        const unbound = [...jobs.values()].some(j => j.folder == folder.URI && j.messageId && !this.realKey(j.key));
        if (imap) {
          pre = { seen: new Set(), unproven: [], strangers: new Map(), changed: [], info: { next: Infinity, grace: Infinity, held: false, touched: false } };
          pre.due = this.dueIn(folder, pre.seen, ids, pre.unproven, pre.strangers, pre.changed, pre.info);
        }
        // (auch, wenn ein Auftrag dieses Ordners seinen Entwurf verloren hat: Hinweis nur nach frischem Stand)
        const lost = [...jobs.values()].some(j => j.folder == folder.URI && j.lost && !j.here && !j.told);
        const needed = imap && (update || unbound || lost || pre.due.length > 0 || pre.changed.some(c => !c.copy));
        const retry = imap && pending && Date.now() - (this.altAsked.get(folder.URI) || 0) >= SEND_ALT_RETRY;
        const ask = needed || retry;
        if (ask && pending) {
          this.altAsked.set(folder.URI, Date.now());
        }
        if (ask && !(await this.refresh(folder))) {
          complete = false;
          // nur zum Erfassen gefragt und kein Auftrag in diesem Ordner: hält „Konto samt Entwurf entfernt“ nicht auf
          if (needed || [...jobs.values()].some(j => j.folder == folder.URI)) {
            reached = false;
          }
          // (fällig: gleich wieder versuchen; bloßes Erfassen wartet auf seine 10 Minuten)
          again ||= needed;
          continue;
        }
        if (stopped()) {
          break;
        }
        if (!imap || ask) {
          fresh.add(folder.URI);
        }
        // (lokaler Ordner sofort; IMAP nur nach geglücktem Abruf in dieser Runde)
        const captured = !pending || ((!imap || ask) && this.capture(folder, ids, told));
        if (pending && captured) {
          proof.altPending = proof.altPending.filter(u => u != folder.URI);
        }
        let unproven = [];
        // (noch nicht erfasst: kein Hinweis „nicht gesendet“, die Entwürfe bekommen vielleicht noch den Nachweis)
        if (ask) {
          await this.bindKeys(folder, jobs); // (nur frisch gelesen)
        }
        let changed = [], due, read;
        const collect = proof && captured;
        if (pre && !ask) {
          due = pre.due;
          read = pre.info;
          changed = pre.changed;
          pre.seen.forEach(id => seen.add(id));
          pre.strangers.forEach((hdr, id) => strangers.set(id, hdr));
          if (collect) {
            unproven = pre.unproven;
          }
          // (Wartezeit für Entwürfe ohne Nachweis zählt nur, wenn sie hier gesammelt werden)
          info.next = Math.min(info.next, pre.info.next, collect ? pre.info.grace : Infinity);
          info.held ||= pre.info.held;
          info.touched ||= pre.info.touched;
        } else {
          const mine = { next: Infinity, grace: Infinity, held: false, touched: false };
          due = this.dueIn(folder, seen, ids, collect ? unproven : null, strangers, changed, mine);
          read = mine;
          info.next = Math.min(info.next, mine.next, mine.grace);
          info.held ||= mine.held;
          info.touched ||= mine.touched;
        }
        // Verzeichnis nicht lesbar: kein frischer Stand. Nichts gilt als verschwunden, kein Hinweis, nichts abgesagt;
        // liegt hier ein fälliger Auftrag, gleich die nächste Runde, sonst wie gewohnt (Meldung des Ordners, 10 Minuten)
        // (ein Ordner, den es nicht mehr gibt, ist nie lesbar: ESR 153 liefert für einen noch als Entwurfsordner
        // eingetragenen gelöschten Ordner ein leeres Objekt; er gilt als fehlend, nicht als unlesbar)
        if (read.unreadable && !missing.has(folder.URI)) {
          unread.add(folder.URI);
          fresh.delete(folder.URI);
          complete = false;
          // (abgesagt zählt nicht, außer sein Verbleib ist noch ungeklärt: lost)
          const waiting = [...jobs.values()].filter(j => j.folder == folder.URI && j.at <= Date.now() && j.messageId && !j.stale && (!j.gone || j.lost));
          again ||= waiting.length > 0;
          // lokal baut Thunderbird das Verzeichnis erst neu auf, wenn jemand den Ordner öffnet; bloßes Lesen genügt
          // nicht. Also selbst anstoßen (IMAP legt ein ungültiges Verzeichnis selbst neu an)
          if (waiting.length && !imap && Date.now() - (this.rebuilt.get(folder.URI) || 0) >= SEND_REBUILD_RETRY) {
            this.rebuilt.set(folder.URI, Date.now());
            try {
              folder.updateFolder(null);
            } catch (e) {
              log("send later rebuild error", e);
            }
          }
          // bleibt er ab dem ersten unlesbaren Stand so lange unlesbar, einmal Bescheid geben: die Mail ist nicht
          // abgesagt und geht hinaus, sobald er lesbar ist (gleich nach dem Start erst den Neuaufbau abwarten)
          if (waiting.length && !this.unreadSince.has(folder.URI)) {
            this.unreadSince.set(folder.URI, Date.now());
          }
          const since = this.unreadSince.get(folder.URI) ?? Date.now();
          for (const job of waiting) {
            if (!job.unreadTold && job.at + SEND_UNREAD_NOTICE <= Date.now() && Date.now() - since >= SEND_UNREAD_NOTICE) {
              job.unreadTold = true;
              await this.saveJob(job);
              this.tell(tr("“{s}” has not been sent yet because its drafts folder cannot be read. Open the folder so Thunderbird can repair it; the message will then be sent.", { s: job.subject || tr("(no subject)") }), `${job.id} unread`);
            }
          }
          continue;
        }
        this.unreadSince.delete(folder.URI); // lesbar (oder fehlend): ein späteres Unlesbarwerden zählt neu
        for (const { hdr, job, copy } of changed) {
          // nur mit frischem Stand (lokal immer; IMAP nur nach geglücktem Abruf in dieser Runde)
          if (imap && !ask || stopped() || jobs.get(job.id) != job) {
            continue;
          }
          touched = true;
          const own = [job.id, undefined].includes(hdr.getStringProperty(SCHEDULED).split(" ")[1]);
          if (copy) {
            if (own) {
              this.unmark(hdr); // Kopie des geplanten Entwurfs: nur das eigene Merkmal weg
            }
            continue;
          }
          // der geplante Entwurf wurde anderswo ersetzt (gleiche Message-ID oder Kennung, neue Nummer): die abgelegte
          // Mail hätte den alten Text. Nichts senden, der Entwurf bleibt, einmal Bescheid geben
          this.tell(tr("A scheduled message was not sent. It is in Drafts: open it and send it again."), job.id);
          if (own) {
            this.unmark(hdr);
          }
          await this.dropJob(job);
        }
        for (const hdr of unproven) {
          // ohne Nachweis: geht nie hinaus; einmal Hinweis, eigenes Merkmal weg, Entwurf bleibt. Ohne Hauptfenster
          // gilt er als noch nicht gemeldet und kommt in einer späteren Runde wieder dran
          if (told.has(hdr.messageId)) {
            hdr.setStringProperty(SEND_AT, ""); // Kopie einer schon gemeldeten oder gesendeten Mail: nur das Merkmal weg
            touched = true;
          } else if (this.tellNotSent(hdr)) {
            told.add(hdr.messageId);
            hdr.setStringProperty(SEND_AT, "");
            touched = true;
          } else {
            this.unshown = true; // tick holt die Runde nach, sobald ein Hauptfenster offen ist
          }
        }
        // (erst eben fällig geworden, noch nicht aufgefrischt: die nächste Runde)
        if (!due.length || imap && !ask) {
          again ||= due.length > 0;
          continue;
        }
        const outbox = this.outbox();
        if (!outbox) {
          again = true;
          break;
        }
        const done = [];
        for (const hdr of due) {
          if (stopped()) {
            break; // schon Abgelegtes wird unten noch gelöscht
          }
          try {
            const job = this.jobFor(hdr);
            if (!job) {
              if (hdr.getStringProperty(SCHEDULED)) {
                // zweiter Entwurf zu einem Auftrag, der in dieser Runde schon hinausging: bleibt als gewöhnlicher Entwurf
                this.unmark(hdr);
                touched = true;
                continue;
              }
              // Entwurf aus einer früheren Fassung: nur mit Nachweis, und je Nachweis eine Mail (eine Kopie mit
              // gleicher Message-ID geht nicht zusätzlich hinaus)
              if (!ids.has(hdr.messageId)) {
                continue;
              }
            }
            const alive = () => !stopped();
            const result = job ? await this.queueJob(job, outbox, alive) : await this.queueWithoutHeader(hdr, outbox, alive);
            if (result === null) {
              // nicht so zu senden, wie sie gedacht war: Entwurf bleibt, einmal Bescheid geben (festgehalten, bevor die
              // Planung zurückgenommen wird; ohne Hauptfenster kommt er, sobald eines offen ist)
              this.tell(tr("A scheduled message was not sent. It is in Drafts: open it and send it again."), job ? job.id : hdr.messageId);
            }
            if (result !== null && !result) {
              again = true; // nicht abgelegt oder Abschluss offen: gleich wieder versuchen
            }
            if (result === null || result) {
              // gleich als erledigt vermerken: scheitert das Löschen unten, ginge die Mail sonst in der nächsten Runde erneut
              touched = true;
              this.unmark(hdr);
              if (job) {
                await this.dropJob(job);
              } else {
                ids.delete(hdr.messageId);
                told.add(hdr.messageId);
                altSent = true;
              }
            }
            if (result) {
              done.push(hdr);
            }
          } catch (e) {
            again = true;
            log("send later queue error", e);
          }
        }
        if (done.length) {
          try {
            folder.deleteMessages(done, null, true, false, null, false);
          } catch (e) {
            log("send later delete error", e); // Entwurf bleibt liegen, ist aber nicht mehr fällig
          }
        }
        moved += done.length;
      }
      if (reached && !stopped()) {
        // Konto samt Entwurf entfernt: nicht abgesagt, zur Sendezeit Bescheid geben. War der Entwurf schon vorher
        // gelöscht, ist sie abgesagt; das wird festgehalten, solange es das Konto noch gibt
        const servers = [...MailServices.accounts.allServers].map(s => s.serverURI);
        const open = this.openDrafts();
        for (const job of [...jobs.values()]) {
          if (stopped()) {
            break;
          }
          // (Ordner nicht lesbar: ob der Entwurf noch liegt, ist unbekannt)
          if (jobs.get(job.id) != job || !job.messageId || job.stale || open.has(job.id) || unread.has(job.folder)) {
            continue;
          }
          const gone = !seen.has(job.id);
          if (servers.some(uri => job.folder == uri || job.folder.startsWith(`${uri}/`))) {
            let save = false;
            if (gone != !!job.gone) {
              job.gone = gone;
              if (!gone) {
                delete job.here; // wieder da (Löschen widerrufen): geplant wie vorher, ein gegebener Hinweis bleibt gegeben
                delete job.lost;
              } else if (!job.here) {
                job.lost = true;
              }
              save = true;
            }
            // verschwunden, ohne dass es hier geschah (anderes Gerät, Webmail, am Server ersetzt): einmal Bescheid geben,
            // aber nur mit frischem Stand und nicht, wenn ein zweiter Rechner mit halo den Entwurf übernommen hat
            // (Ordner gelöscht oder umbenannt, Konto noch da und kein Abruf gescheitert: gilt wie frisch gelesen,
            // sonst wartete jede Runde auf einen Ordner, den es nicht mehr gibt)
            if (gone && job.lost && !job.here && !job.told) {
              if (fresh.has(job.folder) || missing.has(job.folder)) {
                delete job.lost;
                const subject = job.subject ?? "";
                const taken = [...strangers.values()].some(h => h.folder?.URI == job.folder && (h.mime2DecodedSubject || "") == subject);
                if (!taken) {
                  job.told = true;
                  await this.saveJob(job);
                  this.tell(tr("“{s}” is no longer scheduled and will not be sent. Its draft was changed, moved or deleted, possibly on another device. If it is still in Drafts, open it and schedule it again.", { s: subject || tr("(no subject)") }), job.id);
                }
                save = true;
              } else {
                again = true; // die nächste Runde frischt den Ordner auf
              }
            }
            if (save) {
              await this.saveJob(job);
            }
          } else if (gone && !job.gone && job.at <= Date.now()) {
            await this.rescue(job);
          }
        }
      }
      if (complete && !stopped()) {
        // Thunderbird endete zwischen Ablage und Entwurf: es gibt nur noch die Datei
        const open = this.openDrafts();
        for (const job of [...jobs.values()]) {
          if (stopped()) {
            break;
          }
          if (!job.messageId && !job.stale && !seen.has(job.id) && !open.has(job.id)) {
            await this.rescue(job);
          }
        }
        // Entwurf gelöscht: abgesagt. Die Datei noch einige Tage aufheben. Nicht, solange sein Ordner nur vorgemerkt
        // ist (weder gefunden noch als fehlend bestätigt) und sein Hinweis noch aussteht: sonst ginge die Mail ohne
        // Hinweis verloren. Ist er gegeben, wird aufgeräumt: nach jedem Neustart ist der Ordner wieder nur vorgemerkt,
        // der Auftrag bliebe sonst ewig liegen und ginge hinaus, wenn der Ordner Wochen später wieder auftaucht
        for (const job of [...jobs.values()]) {
          if (stopped()) {
            break;
          }
          const pendingAbsent = !!job.folder && this.absent.has(job.folder) && !missing.has(job.folder)
            && !job.told && (!job.gone || job.lost);
          if (!seen.has(job.id) && !job.copy && !pendingAbsent && job.at + SEND_LATER_KEEP_MS < Date.now()) {
            await this.dropJob(job);
          }
        }
      }
      // Kennung ohne Auftrag: einmal je Kennung die Auftragsdatei nachlesen. Beim Update ohne Neustart hat die alte
      // Fassung sie geschrieben, nachdem diese Fassung ihre Liste schon gelesen hatte; die nächste Runde sendet dann.
      // Bewusst nach den beiden Blöcken oben („Konto samt Entwurf entfernt“ und „es gibt nur noch die Datei“): stünde
      // der Auftrag früher in jobs, hielte der Block „es gibt nur noch die Datei“ ihn für einen Auftrag ohne Entwurf
      // und legte die Mail als gewöhnlichen Entwurf ab
      for (const [id, hdr] of strangers) {
        if (stopped()) {
          break;
        }
        // Prüfung der Kennung ist Pflicht: sie stammt aus einer Kopfzeile und wird Teil eines Dateipfads
        if (this.reread.has(id) || jobs.has(id) || !/^[0-9a-f-]{36}$/i.test(id)) {
          continue;
        }
        this.reread.add(id);
        try {
          const file = this.path(id, "json");
          if (await IOUtils.exists(file)) {
            const job = await IOUtils.readJSON(file);
            if (job?.id === id && !jobs.has(id)) {
              // erste Form der alten Fassung ohne Message-ID: den Entwurf eintragen, sonst hielte eine spätere Absage
              // (Entwurf gelöscht) ihn für einen Auftrag ohne Entwurf
              if (!job.messageId) {
                Object.assign(job, { messageId: hdr.messageId, folder: hdr.folder?.URI || "" });
              }
              jobs.set(id, job);
              again = touched = true; // nachgelesen: die nächste Runde sendet, nicht erst in 10 Minuten
            }
          }
        } catch (e) {
          log("send later job error", e);
        }
      }
      if (moved) {
        touched = true;
        sendOutboxInBackground();
      }
      // nächste Runde des Zeitgebers: sofort, sonst zur frühesten Sendezeit (Entwürfe und Aufträge, die noch nicht
      // abgesagt sind; abgesagte liegen bis zu 7 Tage und hielten sie sonst auf „jetzt“)
      again ||= info.held || !reached;
      const ahead = [...jobs.values()].filter(j => !j.gone && j.at > Date.now()).map(j => j.at);
      this.nextDue = again || stopped() ? 0 : Math.min(info.next, ...ahead);
      this.lastScan = Date.now();
      this.touched = touched || info.touched;
    } catch (e) {
      log("send later check error", e);
      this.nextDue = 0;
      this.dirty = true;
      this.touched = true;
    } finally {
      // abgebaut: Nachweis nur noch für hier schon Abgelegtes schreiben, sonst gilt der Stand der neuen Fassung
      if (proof && (!stopped() || altSent)) {
        const after = { ...proof, ids: [...ids], told: [...told] };
        if (JSON.stringify(after) != before) {
          this.saveProof(after);
          this.touched = true; // (Nachweis ändert die angezeigte Sendezeit)
        }
      }
      this.busy = false;
      this.flush(); // offene Hinweise, sobald ein Hauptfenster offen ist (auch nach einem Neustart)
      // Zeile „Send Later“ in den Favoriten nur nach Änderungen (Änderungen an den Ordnern selbst zählt der Lauscher
      // der Mailliste); frühe Ausstiege (offline, abgebaut) zählen wie bisher
      if (this.touched !== false) {
        enhancer?.countScheduled();
      }
      this.touched = null;
    }
  },
  // fällige Entwürfe eines Ordners; seen sammelt die Kennungen aller noch vorhandenen geplanten Mails. ids: Nachweis
  // für Entwürfe aus früheren Fassungen (ohne ihn ist keiner fällig); unproven sammelt die ohne Nachweis, die
  // 15 Minuten über der Sendezeit liegen; strangers sammelt Kennung → Entwurf für Kennungen ohne Auftrag hier;
  // changed sammelt { hdr, job, copy } für Entwürfe, die über Kennung oder Message-ID zu einem Auftrag passen, aber
  // nicht der geplante sind (copy: der geplante liegt noch, sonst wurde er anderswo ersetzt). Sie sind nie fällig.
  // info: next = früheste künftige Sendezeit, grace = Ende der Wartezeit eines Entwurfs ohne Nachweis (nur mit
  // unproven), held = fällig, aber im Verfassen-Fenster offen, touched = Kopfzeile nachgetragen
  dueIn(folder, seen = null, ids = null, unproven = null, strangers = null, changed = null, info = null) {
    let db;
    try {
      db = folder.msgDatabase;
    } catch {
      // gewollt: Verzeichnis gerade nicht lesbar (nach Absturz, „Reparieren“). Kein Stand, nicht „leer“
      if (info) {
        info.unreadable = true;
      }
      return [];
    }
    const now = Date.now();
    const open = this.openDrafts();
    const due = [];
    const deleted = Ci.nsMsgMessageFlags.Expunged | Ci.nsMsgMessageFlags.IMAPDeleted;
    for (const hdr of db.enumerateMessages()) {
      const job = this.jobFor(hdr);
      if (job && !this.sameDraft(job, hdr)) {
        if (!(hdr.flags & deleted) && !(open.size && (open.has(job.id) || open.has(folder.getUriForMsg(hdr))))) {
          changed?.push({ hdr, job, copy: this.draftPresent(job) });
        }
        continue;
      }
      if (job && !this.scheduledAt(hdr) && !hdr.getStringProperty(SCHEDULED)) {
        hdr.setStringProperty(SCHEDULED, `${job.at} ${job.id}`); // Kopfzeile noch nicht in der Datenbank
        if (info) {
          info.touched = true;
        }
      }
      const at = this.scheduledAt(hdr);
      if (!at) {
        continue;
      }
      const isOpen = open.size && (open.has(job?.id) || open.has(folder.getUriForMsg(hdr)));
      if (job) {
        seen?.add(job.id);
        job.subject ??= hdr.mime2DecodedSubject || ""; // (Auftrag aus einer früheren Fassung; gespeichert mit der nächsten Änderung)
      } else if (hdr.getStringProperty(SCHEDULED)) {
        strangers?.set(hdr.getStringProperty(SCHEDULED).split(" ")[1] || "", hdr);
        continue; // auf einem anderen Rechner geplant, nur der hat die fertige Mail
      } else if (!ids?.has(hdr.messageId)) {
        // Entwurf aus einer früheren Fassung ohne Nachweis auf diesem Rechner: geht nie hinaus
        if (unproven && !isOpen && now - at >= SEND_ALT_GRACE) {
          unproven.push(hdr);
        } else if (unproven && info) {
          // vor Ablauf der Wartezeit: dann nachsehen; offen und schon drüber: nach dem Schließen
          if (now - at < SEND_ALT_GRACE) {
            info.grace = Math.min(info.grace ?? Infinity, at + SEND_ALT_GRACE);
          } else {
            info.held = true;
          }
        }
        continue;
      }
      // gerade zum Bearbeiten geöffnet: nicht unter der Hand senden, sonst ginge sie mit „Senden“ dort
      // ein zweites Mal hinaus; nach dem Schließen nimmt die nächste Runde sie. Veraltete sofort, für den Hinweis
      if ((at <= now || job?.stale) && !isOpen) {
        due.push(hdr);
      } else if (info) {
        if (at <= now || job?.stale) {
          info.held = true;
        } else {
          info.next = Math.min(info.next, at);
        }
      }
    }
    return due;
  },
  // Werte nach dem Empfänger: bis Thunderbird 161 mit Platz für das Nachrichtenfenster, ab 162 ohne
  // (Nachrichtenfenster, Rückmelder, umwandeln, Zusatz zur Adresse, nur lokal)
  streamTail() {
    return "nsIMsgWindow" in Ci ? [null, null, false, "", false] : [null, false, "", false];
  },
  // Rohtext einer Mail als Byte-String (auch IMAP-Entwürfe, Thunderbird holt sie)
  readRaw(hdr) {
    const uri = hdr.folder.getUriForMsg(hdr);
    return new Promise((resolve, reject) => {
      let raw = "";
      MailServices.messageServiceFromURI(uri).streamMessage(uri, {
        QueryInterface: ChromeUtils.generateQI(["nsIStreamListener", "nsIRequestObserver"]),
        onStartRequest() {},
        onDataAvailable(request, stream, offset, count) {
          const input = Cc["@mozilla.org/binaryinputstream;1"].createInstance(Ci.nsIBinaryInputStream);
          input.setInputStream(stream);
          raw += input.readBytes(count);
        },
        onStopRequest(request, status) {
          if (Components.isSuccessCode(status)) {
            resolve(raw);
          } else {
            reject(new Error(`stream 0x${(status >>> 0).toString(16)}`));
          }
        },
      }, ...this.streamTail());
    });
  },
  // Kopfteil ohne die eigenen Kopfzeilen (samt Folgezeilen) und ohne Thunderbirds
  // Ablagezeilen (Umschlag „From “, X-Mozilla-Status), die neu gesetzt werden
  stripHeader(raw) {
    // Kopfteil samt Zeilenende der letzten Kopfzeile, Rumpf ab der Leerzeile
    const gap = /\r?\n\r?\n/.exec(raw);
    const end = gap ? gap.index + gap[0].indexOf("\n") + 1 : raw.length;
    const head = raw.slice(0, end);
    const body = raw.slice(end);
    const out = [];
    let drop = false;
    for (const line of head.split(/(?<=\n)/)) {
      if (/^[ \t]/.test(line)) {
        if (!drop) {
          out.push(line);
        }
        continue;
      }
      drop = !out.length && line.startsWith("From ") || /^(x-halo-send-at|x-halo-scheduled|x-enigmail-draft-status|x-mozilla-status2?)\s*:/i.test(line);
      if (!drop) {
        out.push(line);
      }
    }
    return out.join("") + body;
  },
  head(raw) {
    const gap = /\r?\n\r?\n/.exec(raw);
    return gap ? raw.slice(0, gap.index) : raw;
  },
  // signiert oder verschlüsselt (S/MIME, PGP/MIME, PGP im Text)
  sealed(raw) {
    return /^content-type:\s*(multipart\/(signed|encrypted)|application\/(x-)?pkcs7-mime)/im.test(this.head(raw)) ||
      /^-----BEGIN PGP /m.test(raw);
  },
  // Empfänger sehen die geplante Uhrzeit, nicht die des Planens. Signierte und verschlüsselte Mails bleiben
  // unverändert: weicht das Datum von der Signatur ab, gilt sie als ungültig
  withDate(raw, at) {
    if (this.sealed(raw)) {
      return raw;
    }
    const t = new Date(at);
    const pad = n => String(n).padStart(2, "0");
    let date = t.toUTCString().replace("GMT", "+0000");
    if (!Services.prefs.getBoolPref("mail.sanitize_date_header", false)) {
      // Ortszeit mit Abstand zur Weltzeit wie Thunderbird
      const off = -t.getTimezoneOffset();
      const zone = `${off < 0 ? "-" : "+"}${pad(Math.floor(Math.abs(off) / 60))}${pad(Math.abs(off) % 60)}`;
      date = new Date(at + off * 60000).toUTCString().replace("GMT", zone);
    }
    const head = this.head(raw);
    return head.replace(/^date:.*(\r?\n[ \t].*)*/im, `Date: ${date}`) + raw.slice(head.length);
  },
  // geplante Mail dieses Rechners in den Postausgang; null: die fertige Mail fehlt oder ist älter als der Entwurf
  // alive: false, sobald diese Fassung abgebaut ist; dann nichts ablegen (false: Entwurf bleibt)
  async queueJob(job, outbox, alive = () => true) {
    const raw = job.stale ? null : await this.readJob(job);
    if (!alive()) {
      return false;
    }
    return raw === null ? null : this.queueRaw(this.withDate(raw, job.at), outbox, job);
  },
  // Entwurf aus einer früheren Fassung: er selbst geht hinaus, ohne die eigenen Kopfzeilen. null: aus dem Entwurf
  // allein nicht so zu senden, wie die Mail gedacht war
  async queueWithoutHeader(hdr, outbox, alive = () => true) {
    const raw = await this.readRaw(hdr);
    if (!alive()) {
      return false;
    }
    const head = this.head(raw);
    if (/^content-type:\s*multipart\/encrypted/im.test(head) || /^x-enigmail-draft-status:\s*N(2|.2)/im.test(head)) {
      return null;
    }
    return this.queueRaw(this.stripHeader(raw), outbox);
  },
  // Rohtext in den Postausgang (wie Thunderbirds Senden im Hintergrund:
  // Umschlag, ohne Flag „Queued“ – das tragen nur mit „Später senden“
  // zurückgehaltene Mails, die liegen bleiben).
  // true: liegt im Ziel; false: nicht abgelegt; undefined: Abschluss des Kopierens offen (nichts anfassen, nicht
  // neu ablegen, die nächste Runde fragt wieder)
  async queueRaw(raw, outbox, job = null) {
    if (!/\n\r?\n/.test(raw)) {
      return false; // kein vollständiger Kopfteil gelesen, Entwurf bleibt
    }
    const mid = /^message-id:\s*(<[^>]*>)/im.exec(this.head(raw))?.[1] || "";
    const key = `${outbox.URI} ${mid || raw}`;
    const tag = async () => {
      if (job?.origURIs) {
        const hdr = await this.findById(outbox, mid);
        hdr?.setStringProperty("origURIs", job.origURIs);
        hdr?.setStringProperty("queuedDisposition", job.disposition);
      }
      return true;
    };
    // früherer Versuch ohne Abschluss: warten; verspätet geglückt: erledigt; verspätet gescheitert: neu.
    // „Verspätet geglückt“ gilt nur für denselben Auftrag (Kennung): ist die Mail inzwischen geändert oder neu geplant
    // (neuer Auftrag, gleiche Message-ID), ist die angekommene Kopie die alte Fassung; die neue wird dann abgelegt
    const earlier = this.hung.get(key);
    if (earlier == "wait") {
      return undefined;
    }
    this.hung.delete(key);
    const other = !!earlier && earlier !== true && earlier !== job?.id;
    if (earlier && !other) {
      return tag();
    }
    // liegt schon im Postausgang (nach Neustart oder Update mitten im Kopieren): nicht noch einmal. Nur dort: in den
    // Entwürfen der Lokalen Ordner (rescue) kann unter derselben Message-ID ein älterer Text liegen, die fertige
    // Fassung darf dann nicht verloren gehen
    const id = mid.replace(/^<|>$/g, "");
    if (!other && id && outbox.getFlag(Ci.nsMsgFolderFlags.Queue) &&
        [...(outbox.msgDatabase?.enumerateMessages() || [])].some(h => h.messageId == id && !(h.flags & Ci.nsMsgMessageFlags.Queued))) {
      log("send later already in target", id);
      return tag();
    }
    // hängt gerade ein anderes Kopieren in diesen Ordner: nichts dazulegen
    if ([...this.hung].some(([k, v]) => v == "wait" && k.startsWith(`${outbox.URI} `))) {
      return undefined;
    }
    const date = new Date().toUTCString();
    const data = `From - ${date}\r\nX-Mozilla-Status: 0000\r\nX-Mozilla-Status2: 00000000\r\n` + raw;
    const file = Services.dirsvc.get("TmpD", Ci.nsIFile);
    file.append("halo-sendlater.eml");
    file.createUnique(Ci.nsIFile.NORMAL_FILE_TYPE, 0o600);
    const remove = () => {
      try {
        file.remove(false);
      } catch {} // gewollt: Datei schon entfernt
    };
    let late = false;
    try {
      const os = Cc["@mozilla.org/network/file-output-stream;1"].createInstance(Ci.nsIFileOutputStream);
      os.init(file, -1, 0o600, 0);
      os.write(data, data.length);
      os.close();
      const ok = await new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
          late = true;
          this.hung.set(key, "wait");
          log("send later copy timeout", outbox.URI);
          resolve(undefined);
        }, this.copyLimit);
        try {
          MailServices.copy.copyFileMessage(file, outbox, null, false, 0, "", {
            QueryInterface: ChromeUtils.generateQI(["nsIMsgCopyServiceListener"]),
            onStartCopy() {},
            onProgress() {},
            setMessageKey() {},
            getMessageId() {
              return null;
            },
            onStopCopy: status => {
              clearTimeout(timer);
              const good = Components.isSuccessCode(status);
              if (!late) {
                resolve(good);
                return;
              }
              // verspäteter Abschluss: Ergebnis merken, Datei jetzt weg, gleich die nächste Runde
              this.hung.set(key, good && (job?.id || true));
              this.dirty = true;
              remove();
              log("send later copy late", good);
              this.check().catch(e => log("send later late check", e));
            },
          }, null);
        } catch (e) {
          clearTimeout(timer); // gar nicht begonnen: kein Merker, Fehler wie bisher weiterreichen
          reject(e);
        }
      });
      return ok ? tag() : ok;
    } finally {
      if (!late) {
        remove(); // nach dem Zeitlimit bleibt die Datei, bis das Kopieren endet
      }
    }
  },
  outbox() {
    return this.localFolder(Ci.nsMsgFolderFlags.Queue, "Unsent Messages");
  },
  // Ordner der Lokalen Ordner mit diesem Merkmal, fehlt er, wird er angelegt
  localFolder(flag, name) {
    let root;
    try {
      root = MailServices.accounts.localFoldersServer.rootFolder;
    } catch {
      return null; // gewollt: noch kein Konto eingerichtet
    }
    let box = root.getFolderWithFlags(flag);
    if (!box) {
      try {
        box = root.containsChildNamed(name) ? root.getChildNamed(name)
          : root.QueryInterface(Ci.nsIMsgLocalMailFolder).createLocalSubfolder(name);
        box.setFlag(flag);
      } catch {} // Kandidat fürs Protokoll: Ordner lässt sich nicht anlegen
    }
    return box;
  },
};

// ---------- Anzeigefarben der Schlagwörter ----------
// Die fünf Grundfarben von Thunderbird passen nicht zur Palette von halo.spaces
// (Maintainer 25.12.2026, Fassung 3 mit „ja“ bestätigt): angezeigt werden sie in
// den Systemfarben hell bzw. dunkel; die gespeicherte Farbe bleibt unverändert,
// jede selbst gewählte Farbe bleibt, wie sie ist. Einzige Stelle der Zuordnung:
// Mailliste, Schlagwort-Ordner (tagColorRules), Menüs (TagMenus.icon); die
// Schlagwortliste der Einstellungen wiederholt sie in spaces.css,
// tests/logik/schlagwort-farben.test.mjs hält beide gleich. Hoher Kontrast:
// Thunderbirds Farben bleiben.
const TAG_DISPLAY_COLORS = {
  "#ff0000": ["#FF3B30", "#FF453A"],
  "#ff9900": ["#E07F00", "#FF9F0A"],
  "#009900": ["#28A046", "#30D158"],
  "#3333ff": ["#5856D6", "#7D7AFF"],
  "#993399": ["#AF52DE", "#BF5AF2"],
};

function tagDisplayColor(color, dark) {
  const pair = TAG_DISPLAY_COLORS[String(color || "").trim().toLowerCase()];
  return pair ? pair[dark ? 1 : 0] : color;
}

// Schlagwort-Schild im Mailkopf (Soll des designers 25.12.2026, tag-schild-mailkopf.md): zarte Fläche in der
// Anzeigefarbe (hell 14 % auf #FFFFFF, dunkel 24 % auf #1E1E1E), Schrift im selben Ton (Anzeigefarbe in Schritten
// von 1 % mit Schwarz bzw. Weiß gemischt, bis der Kontrast zur Fläche mindestens 5 ist; bei „Kontrast erhöhen“
// mindestens 7, dann auch Rand in der Schriftfarbe). Grautöne, die im Grund verschwinden (Kanalspanne höchstens 24,
// Kontrast zum Grund unter 1,3): Fläche --mt-control, Schrift --mt-text.
// color: Farbe des Schlagworts (#rrggbb); Ergebnis { hell, dunkel } mit { fl, tx, hc } als CSS-Werte, oder null
function tagShield(color) {
  const parse = s => {
    let t = String(s || "").trim().replace(/^#/, "");
    if (t.length == 3) {
      t = [...t].map(c => c + c).join("");
    }
    return /^[0-9a-f]{6}$/i.test(t) ? [0, 2, 4].map(i => parseInt(t.slice(i, i + 2), 16)) : null;
  };
  const hex = c => "#" + c.map(v => v.toString(16).padStart(2, "0")).join("").toUpperCase();
  const lum = c => {
    const [r, g, b] = c.map(v => {
      v /= 255;
      return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const contrast = (a, b) => {
    const x = lum(a), y = lum(b);
    return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
  };
  const mix = (a, b, p) => a.map((v, i) => Math.round(v * (1 - p) + b[i] * p));
  if (!parse(color)) {
    return null;
  }
  const make = dark => {
    const c = parse(tagDisplayColor(String(color).trim(), dark));
    const ground = dark ? [30, 30, 30] : [255, 255, 255];
    if (Math.max(...c) - Math.min(...c) <= 24 && contrast(c, ground) < 1.3) {
      return { fl: "var(--mt-control)", tx: "var(--mt-text)", hc: "var(--mt-text)" };
    }
    const fl = mix(ground, c, dark ? 0.24 : 0.14);
    const text = target => {
      const end = dark ? [255, 255, 255] : [0, 0, 0];
      for (let p = 0; p <= 100; p++) {
        const m = mix(c, end, p / 100);
        if (contrast(m, fl) >= target || p == 100) {
          return hex(m);
        }
      }
    };
    return { fl: hex(fl), tx: text(5), hc: text(7) };
  };
  return { hell: make(false), dunkel: make(true) };
}

// Mailkopf (about:message): Thunderbird setzt Farbe und Fläche als style am li.tag (buildTags in header-fields.js);
// das Schild bekommt seine Werte als Eigenschaften am Eintrag, die Regeln dazu stehen in spaces.css
// (hell/dunkel und „Kontrast erhöhen“ wechseln dort per Medienbedingung, auch bei offener Mail)
function tagShieldApply(row) {
  for (const li of row.querySelectorAll("li.tag")) {
    const bg = /rgba?\((\d+),\s*(\d+),\s*(\d+)/.exec(li.style.backgroundColor || "");
    const shield = bg && tagShield("#" + [bg[1], bg[2], bg[3]].map(v => (+v).toString(16).padStart(2, "0")).join(""));
    if (!shield) {
      continue;
    }
    for (const [mode, key] of [["l", "hell"], ["d", "dunkel"]]) {
      li.style.setProperty(`--mc-tag-fl-${mode}`, shield[key].fl);
      li.style.setProperty(`--mc-tag-tx-${mode}`, shield[key].tx);
      li.style.setProperty(`--mc-tag-hc-${mode}`, shield[key].hc);
    }
    li.setAttribute("data-mc-tag-schild", "");
  }
}

// Stilregeln für about:3pane: Thunderbird setzt --tag-<key>-backcolor am body
// (Symbole der Mailliste) und --icon-color an den Schlagwort-Ordnern, beides
// inline – die Regeln gewinnen mit !important. tags: [{ key, color }],
// esc: CSS.escape. Leer, wenn kein Schlagwort eine Grundfarbe hat
function tagColorRules(tags, esc) {
  const block = dark => {
    const out = [];
    for (const { key, color } of tags) {
      const shown = tagDisplayColor(color, dark);
      if (!color || shown == color) {
        continue;
      }
      const k = esc(key);
      out.push(`body { --tag-${k}-backcolor: ${shown} !important; }`);
      out.push(`#folderTree li[data-tag-key="${k}"] > .container .icon { --icon-color: ${shown} !important; }`);
    }
    return out.join("\n");
  };
  const light = block(false);
  if (!light) {
    return "";
  }
  return `@media not (forced-colors: active) {\n${light}\n}\n` +
    `@media (not (forced-colors: active)) and (prefers-color-scheme: dark) {\n${block(true)}\n}\n`;
}

// Schlagwort-Symbole der Mailliste: Klasse mc-tag-over an jedem Symbol, auf das ein sichtbares Symbol folgt (es wird
// überlappt und bekommt in tagsymbole.css die Maske mit dem Spalt). Ersetzt :has(+ .tag-icon:not([hidden])): Gecko ab
// 162 erneuert diesen Selektor im Schattenbaum nicht, wenn Thunderbird nur `hidden` am Nachbarn umschaltet (die drei
// Symbole stehen fest im Baum, thread-card-tags.mjs blendet sie nur ein und aus); mit ESR griff er
function tagGapMarks(root) {
  for (const img of root.querySelectorAll("img.tag-icon")) {
    const next = img.nextElementSibling;
    img.classList.toggle("mc-tag-over", !!next && next.classList.contains("tag-icon") && !next.hidden);
  }
}

const TagColors = {
  // Form der Symbole in der Mailliste (Schattenbaum von thread-card-tags)
  sheet: () => `resource://mailcards/tagsymbole.css?v=${extensionVersion}`,
  // Überlappte Symbole markieren und bei jedem Ein- und Ausblenden neu (MutationObserver läuft vor dem Zeichnen)
  watchGaps(el) {
    const root = el.shadowRoot;
    if (!root || el.__mcTagGaps) {
      return;
    }
    tagGapMarks(root);
    const observer = new el.ownerDocument.defaultView.MutationObserver(() => {
      try {
        tagGapMarks(root);
      } catch (e) {
        log("tag gaps", e);
      }
    });
    observer.observe(root, { attributes: true, attributeFilter: ["hidden"], childList: true, subtree: true });
    el.__mcTagGaps = observer;
  },
  unwatchGaps(el) {
    el.__mcTagGaps?.disconnect();
    delete el.__mcTagGaps;
    for (const img of el.shadowRoot?.querySelectorAll("img.mc-tag-over") || []) {
      img.classList.remove("mc-tag-over");
    }
  },
  apply(doc) {
    let style = doc.getElementById("mc-tag-colors");
    if (!style) {
      style = doc.createElement("style");
      style.id = "mc-tag-colors";
      doc.head.appendChild(style);
    }
    style.textContent = tagColorRules(MailServices.tags.getAllTags(), doc.defaultView.CSS.escape);
  },
  addSheet(el) {
    const root = el.shadowRoot;
    if (root && !root.querySelector("link.mc-tag-sheet")) {
      const link = el.ownerDocument.createElement("link");
      link.rel = "stylesheet";
      link.className = "mc-tag-sheet";
      link.href = this.sheet();
      root.append(link);
    }
    this.watchGaps(el);
  },
  // about:message: das Schild der Schlagwörter im Mailkopf (tagShieldApply) nach jedem buildTags von Thunderbird
  attachHeader(win, push) {
    const hook = Row => {
      if (!Row || Row.prototype.__mcBuildTags) {
        return;
      }
      const original = Row.prototype.buildTags;
      Row.prototype.__mcBuildTags = original;
      Row.prototype.buildTags = function (...args) {
        const result = original.apply(this, args);
        try {
          tagShieldApply(this);
        } catch (e) {
          log("tag shield", e);
        }
        return result;
      };
      for (const row of win.document.querySelectorAll("[is='header-tags-row']")) {
        tagShieldApply(row);
      }
      push(() => {
        Row.prototype.buildTags = original;
        delete Row.prototype.__mcBuildTags;
      });
    };
    const Row = win.customElements.get("header-tags-row");
    if (Row) {
      hook(Row);
    } else {
      win.customElements.whenDefined("header-tags-row").then(hook, () => {});
    }
  },
  // about:3pane: Farben einsetzen und bei jeder Änderung der Schlagwörter
  // (Thunderbirds setUpTagStyles) erneuern; jedes Symbolfeld bekommt beim
  // Einhängen das eigene Stilblatt in seinen Schattenbaum
  attach(win, push) {
    const doc = win.document;
    this.apply(doc);
    const pane = win.threadPane;
    if (pane && typeof pane.setUpTagStyles == "function" && !pane.__mcTagStyles) {
      const original = pane.setUpTagStyles;
      pane.__mcTagStyles = original;
      pane.setUpTagStyles = function (...args) {
        const result = original.apply(this, args);
        try {
          TagColors.apply(doc);
        } catch (e) {
          log("tag colors", e);
        }
        return result;
      };
      push(() => {
        pane.setUpTagStyles = original;
        delete pane.__mcTagStyles;
      });
    }
    // Neue Symbolfelder beobachten statt connectedCallback am Prototyp zu ersetzen: der Browser liest die
    // Lebenszyklus-Rückrufe eines Custom Elements nur einmal bei customElements.define, ein späterer
    // Austausch am Prototyp wird nie aufgerufen. Den Schattenbaum legt Thunderbird beim Einhängen synchron
    // an, der Beobachter läuft danach und findet ihn also schon vor.
    if (!win.__mcTagObserver) {
      const scan = node => {
        if (node.nodeType != 1) {
          return;
        }
        if (node.localName == "thread-card-tags") {
          this.addSheet(node);
        }
        for (const el of node.getElementsByTagName("thread-card-tags")) {
          this.addSheet(el);
        }
      };
      const observer = new win.MutationObserver(records => {
        try {
          for (const r of records) {
            for (const n of r.addedNodes) {
              scan(n);
            }
          }
        } catch (e) {
          log("tag sheet", e);
        }
      });
      // (die Karten liegen in der Mailliste; nur ohne sie das ganze Dokument)
      const scope = doc.getElementById("threadTree") || doc.documentElement;
      observer.observe(scope, { childList: true, subtree: true });
      win.__mcTagObserver = observer;
      scan(scope);
      push(() => {
        observer.disconnect();
        delete win.__mcTagObserver;
        for (const el of doc.querySelectorAll("thread-card-tags")) {
          el.shadowRoot?.querySelector("link.mc-tag-sheet")?.remove();
          this.unwatchGaps(el);
        }
      });
    }
    push(() => doc.getElementById("mc-tag-colors")?.remove());
  },
};

// ---------- Schlagwörter in Menüs (wie die Schlagwort-Ordner) ----------
// Thunderbird füllt jedes Schlagwort-Menü mit InitMessageTags: „Markieren“
// in der Toolbar, Mail → Schlagwort in der Menüleiste, Weitere Aktionen →
// Schlagwort im Mailkopf (auch im eigenen Nachrichtenfenster). Danach sehen
// die Einträge aus wie die Schlagwort-Ordner der Ordnerliste: Name ohne
// vorangestellte Ziffer (der Kurzbefehl steht rechts), Ordnersymbol in der
// Schlagwortfarbe – gefüllt, wenn das Schlagwort gesetzt ist – statt Haken
// und farbiger Schrift. Das Symbol beginnt bündig mit dem Text der Einträge
// darüber (nicht in der Spalte der Häkchen, userChrome.css). Es ist ein Bild
// (image), damit es auch in der nativen Menüleiste von macOS gilt; ohne
// type="checkbox" gibt es dort keinen zusätzlichen Haken, den Zustand für
// cmd_toggleTag hält der Popup-Listener. Nach PR #51 von btirmarche
const TAG_FOLDER_PATH = "M3 7.8A2.3 2.3 0 0 1 5.3 5.5h3.9l2.1 2.1h7.4A2.3 2.3 0 0 1 21 9.9v7.8a2.3 2.3 0 0 1-2.3 2.3H5.3A2.3 2.3 0 0 1 3 17.7z";
const TagMenus = {
  // (gleicher Ordner wie --mi-folder in userChrome.css)
  // win: Fenster des Menüs – dort entscheidet sich hell oder dunkel
  // (Anzeigefarben oben; bei hohem Kontrast Thunderbirds Farbe)
  icon(color, filled, win) {
    const dark = !!win?.matchMedia?.("(prefers-color-scheme: dark)").matches;
    const forced = !!win?.matchMedia?.("(forced-colors: active)").matches;
    const c = (forced ? color : tagDisplayColor(color, dark)) || "#8E8E93";
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="${filled ? c : "none"}" stroke="${c}" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="${TAG_FOLDER_PATH}"/>${filled ? "" : '<path d="M3 10.3h18"/>'}</svg>`;
    return "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
  },
  placeIcons(popup) {
    for (const item of popup.querySelectorAll(":scope > menuitem.mc-tag-item")) {
      const box = item.querySelector(".menu-icon");
      let img = item.querySelector(".mc-tag-icon");
      if (!img && box) {
        img = item.ownerDocument.createElementNS("http://www.w3.org/1999/xhtml", "img");
        img.className = "mc-tag-icon";
        img.setAttribute("alt", "");
        box.after(img);
      }
      img?.setAttribute("src", item.getAttribute("image"));
    }
  },
  decorate(popup) {
    const tags = new Map(MailServices.tags.getAllTags().map(t => [t.key, t]));
    for (const item of popup.children) {
      const tag = item.localName == "menuitem" && tags.get(item.getAttribute("value"));
      if (!tag) {
        continue;
      }
      item.removeAttribute("data-l10n-id");
      item.removeAttribute("data-l10n-args");
      item.removeAttribute("style");
      item.removeAttribute("type");
      item.setAttribute("label", tag.tag);
      item.classList.add("menuitem-iconic", "mc-tag-item");
      const image = this.icon(tag.color, item.hasAttribute("checked"), popup.ownerDocument.defaultView);
      // image für die native Menüleiste von macOS; in unseren Menüs steht
      // dasselbe Bild als eigenes Element bündig mit dem Text (userChrome.css)
      item.setAttribute("image", image);
    }
    this.placeIcons(popup);
    // Einträge, die Thunderbird erst beim Öffnen des Untermenüs aufbaut
    // (Kontextmenü), bekommen ihr Bild dann
    if (!popup.__mcTagIcons) {
      popup.__mcTagIcons = event => event.target == popup && this.placeIcons(popup);
      popup.addEventListener("popupshowing", popup.__mcTagIcons);
    }
    // ohne type="checkbox" schaltet niemand „checked“ um – das tut dieser
    // Listener vor Thunderbirds eigenem (Erfassungsphase am Popup), denn
    // cmd_toggleTag liest daraus, ob das Schlagwort gesetzt werden soll
    if (!popup.__mcTagToggle) {
      popup.__mcTagToggle = event => {
        if (event.target.classList?.contains("mc-tag-item")) {
          event.target.toggleAttribute("checked");
        }
      };
      popup.addEventListener("command", popup.__mcTagToggle, true);
    }
  },
  attach(w) {
    // InitMessageTags (Fenster, Mailkopf); im Kontextmenü der Mailansicht
    // baut mailContextMenu._initMessageTags das Untermenü „Schlagwort“
    if (typeof w.InitMessageTags == "function" && !w.__mcInitMessageTags) {
      const original = w.InitMessageTags;
      w.__mcInitMessageTags = original;
      w.InitMessageTags = function (parent, ...rest) {
        original.call(this, parent, ...rest);
        try {
          TagMenus.decorate(parent);
        } catch (e) {
          log("tag menus", e);
        }
      };
    }
    const ctx = w.mailContextMenu;
    if (typeof ctx?._initMessageTags == "function" && !ctx.__mcInitMessageTags) {
      const original = ctx._initMessageTags;
      ctx.__mcInitMessageTags = original;
      ctx._initMessageTags = function (...args) {
        original.apply(this, args);
        try {
          TagMenus.decorate(w.document.getElementById("mailContext-tagpopup"));
        } catch (e) {
          log("tag menus", e);
        }
      };
    }
  },
  attached(w) {
    return !!(w.__mcInitMessageTags || w.mailContextMenu?.__mcInitMessageTags);
  },
  detach(w) {
    if (w.__mcInitMessageTags) {
      w.InitMessageTags = w.__mcInitMessageTags;
      delete w.__mcInitMessageTags;
    }
    const ctx = w.mailContextMenu;
    if (ctx?.__mcInitMessageTags) {
      ctx._initMessageTags = ctx.__mcInitMessageTags;
      delete ctx.__mcInitMessageTags;
    }
  },
};

// ---------- Erinnern (wie „Remind Me“ in Apple Mail) ----------
// Kontextmenü der Mailliste → Erinnern: in 1 Stunde, heute Abend, morgen,
// nächste Woche. Die Mail wandert in den Ordner „Erinnern“ ihres Kontos (auf
// dem Server – so gilt es auch für andere Geräte) und kommt zur Zeit
// ungelesen in ihren Ordner zurück, mit einer Mitteilung. Gemerkt wird je
// Message-ID (überlebt das Verschieben): Zeit, Herkunfts- und Zielordner.
const REMIND_PREF = "extensions.mailcards.reminders";
const Remind = {
  timer: null,
  list() {
    try {
      const v = JSON.parse(Services.prefs.getStringPref(REMIND_PREF, "[]"));
      return Array.isArray(v) ? v : [];
    } catch {
      return [];
    }
  },
  save(list) {
    Services.prefs.setStringPref(REMIND_PREF, JSON.stringify(list.slice(-500)));
  },
  choices() {
    const now = new Date();
    const at = (d, h) => new Date(now.getFullYear(), now.getMonth(), now.getDate() + d, h, 0);
    const out = [["Remind Me in 1 Hour", new Date(now.getTime() + 60 * 60 * 1000)]];
    if (now.getHours() < 20) {
      out.push(["Remind Me Tonight", at(0, 21)]);
    }
    out.push(["Remind Me Tomorrow", at(1, 8)]);
    const toMonday = ((8 - now.getDay()) % 7) || 7;
    out.push(["Remind Me Next Week", at(toMonday, 8)]);
    return out;
  },
  // Ordner „Erinnern“ des Kontos, bei Bedarf angelegt (IMAP legt ihn
  // asynchron auf dem Server an – kurz darauf warten)
  async folderFor(hdr) {
    const root = hdr.folder.server.rootFolder;
    const name = tr("Remind Me");
    const get = () => (root.containsChildNamed(name) ? root.getChildNamed(name) : null);
    if (!get()) {
      try {
        root.createSubfolder(name, null);
      } catch (e) {
        // zweite Erinnerung, während der Ordner gerade angelegt wird
        log("remind folder", e);
      }
      for (let i = 0; i < 50 && !get(); i++) {
        await new Promise(r => setTimeout(r, 100));
      }
    }
    return get();
  },
  // Mails, deren Verschieben das Zeitlimit überschritten hat und noch keinen Rückruf hatte:
  // „Message-ID\nQuellordner“ → Zeitpunkt. Zehn Minuten lang stellt halo für sie keinen weiteren Auftrag
  // (der Kopierdienst reiht Aufträge in denselben Zielordner hintereinander; alle liefen los, sobald der erste endet).
  // Der späte Rückruf gibt die Mail sofort frei; ganz ohne Rückruf gibt es nach zehn Minuten einen neuen Versuch
  hung: new Map(),
  waiting(id, srcURI, now = Date.now()) {
    const at = this.hung.get(`${id}\n${srcURI}`);
    return at !== undefined && now - at < 10 * 60 * 1000;
  },
  // true: verschoben, false: vom Dienst abgelehnt oder Wurf, null: kein Rückruf innerhalb des Zeitlimits
  move(src, hdrs, dest, limit = 60 * 1000) {
    return new Promise(resolve => {
      let over = false;
      let keys = [];
      const end = ok => {
        // (jeder Rückruf, auch der späte nach dem Zeitlimit, gibt die Mails wieder frei)
        if (ok !== null) {
          keys.forEach(k => this.hung.delete(k));
        }
        if (!over) {
          over = true;
          clearTimeout(timer);
          resolve(ok);
        }
      };
      // ohne Rückruf des Kopierdiensts gilt das Verschieben als nicht entschieden (sonst bliebe busy für immer gesetzt)
      const timer = setTimeout(() => {
        log("remind move timeout", dest?.URI);
        keys.forEach(k => this.hung.set(k, Date.now()));
        end(null);
      }, limit);
      try {
        // (Message-IDs vorher lesen: nach dem Verschieben sind die Köpfe ungültig)
        keys = hdrs.map(h => `${h.messageId}\n${src.URI}`);
        MailServices.copy.copyMessages(src, hdrs, dest, true, {
          QueryInterface: ChromeUtils.generateQI(["nsIMsgCopyServiceListener"]),
          onStartCopy() {},
          onProgress() {},
          setMessageKey() {},
          getMessageId() {
            return null;
          },
          // Erfolg melden: ein abgelehntes Verschieben darf die Erinnerung nicht löschen
          onStopCopy: status => end(Components.isSuccessCode(status)),
        }, null, false);
      } catch (err) {
        log("remind move error", err);
        end(false);
      }
    });
  },
  // ein Eintrag gehört zu einer Kopie: Message-ID und Ordner „Erinnern“ ihres Kontos
  same(e, id, folderURI) {
    return e.id == id && e.folder == folderURI;
  },
  async remind(hdrs, when) {
    const dests = [];
    for (const hdr of hdrs) {
      dests.push(await this.folderFor(hdr));
    }
    // Liste erst nach dem Warten lesen und ohne Pause speichern: eine zweite Erinnerung dazwischen ginge sonst verloren
    const before = this.list();
    const list = before.filter(e => !hdrs.some((h, i) => dests[i] && this.same(e, h.messageId, dests[i].URI)));
    const bySrc = new Map();
    const failed = []; // Betreffs der Mails, die sich nicht zurücklegen ließen
    for (const [i, hdr] of hdrs.entries()) {
      const dest = dests[i];
      if (!dest) {
        failed.push({ id: hdr.messageId, subject: hdr.mime2DecodedSubject || "" });
        continue;
      }
      if (dest == hdr.folder) {
        // liegt schon im Ordner „Erinnern“: nur die Zeit neu, Herkunft bleibt
        // (sonst fiel die Erinnerung weg und die Mail kam nie zurück)
        const prev = before.find(e => this.same(e, hdr.messageId, dest.URI));
        if (prev) {
          list.push({ ...prev, at: when.getTime(), tried: undefined, told: undefined });
        }
        continue;
      }
      list.push({ id: hdr.messageId, at: when.getTime(), back: hdr.folder.URI, folder: dest.URI, subject: hdr.mime2DecodedSubject || "" });
      // voriges Wegschieben dieser Mail noch ohne Rückruf: nur die neue Zeit merken, kein zweiter Auftrag
      if (this.waiting(hdr.messageId, hdr.folder.URI)) {
        continue;
      }
      const key = hdr.folder.URI + " " + dest.URI;
      if (!bySrc.has(key)) {
        bySrc.set(key, { src: hdr.folder, dest, hdrs: [] });
      }
      bySrc.get(key).hdrs.push(hdr);
    }
    this.save(list);
    const moved = new Set(); // schon in diesem Zug nach „Erinnern“ gelegt (Ziel und Message-ID)
    for (const { src, dest, hdrs: group } of bySrc.values()) {
      // Message-ID und Betreff vorher lesen: nach dem Verschieben sind die Köpfe ungültig
      const mails = group.map(h => ({ id: h.messageId, subject: h.mime2DecodedSubject || "" }));
      // nur bei echter Ablehnung streichen: bei null (Zeitlimit) kann das Verschieben noch gelingen,
      // dann läge die Mail ohne Eintrag in „Erinnern“
      const ok = await this.move(src, group, dest);
      if (ok === false) {
        // abgelehnt heißt nicht „nichts verschoben“ (Lokale Ordner: schon kopierte Mails bleiben im Ziel). Gestrichen
        // und gemeldet wird nur, was nicht in „Erinnern“ liegt. Gab es vorher schon einen Eintrag derselben
        // Message-ID in diesem Ordner (erste Kopie liegt dort), gilt die neue Kopie als nicht verschoben
        const hadOld = id => before.some(e => this.same(e, id, dest.URI));
        // nur lokale Ordner: dort bleiben schon kopierte Mails im Ziel. Bei IMAP ist nach einer Ablehnung nichts
        // verschoben; eine dort schon liegende Mail gleicher Message-ID darf die Meldung nicht verschlucken
        const local = ["none", "pop3", "rss"].includes(dest.server?.type);
        const there = id => {
          if (!local) {
            return false;
          }
          try {
            return !!dest.msgDatabase.getMsgHdrForMessageID(id);
          } catch {
            return false; // gewollt: Übersicht nicht lesbar, dann gilt „nicht da“
          }
        };
        // (eine Kopie derselben Mail aus einem anderen Ordner, eben erst verschoben, zählt nicht als diese)
        const gone = mails.filter(m => hadOld(m.id) || moved.has(`${dest.URI}\n${m.id}`) || !there(m.id));
        const ids = new Set(gone.map(m => m.id));
        // Liste frisch lesen, wie in check
        // nur die Einträge dieser Gruppe (Herkunftsordner): zwei Kopien derselben Mail aus zwei Ordnern haben
        // gleiche Message-ID, Ziel und Zeit, die andere Kopie liegt vielleicht schon in „Erinnern“
        const fresh = this.list().filter(e => !(ids.has(e.id) && e.folder == dest.URI && e.at == when.getTime() && e.back == src.URI));
        // der ältere Eintrag derselben Mail kommt zurück (sonst läge die erste Kopie ohne Eintrag in „Erinnern“)
        const old = before.filter(e => ids.has(e.id) && e.folder == dest.URI && !fresh.some(f => this.same(f, e.id, e.folder)));
        this.save(fresh.concat(old));
        failed.push(...gone);
      } else {
        mails.forEach(m => moved.add(`${dest.URI}\n${m.id}`));
      }
    }
    for (const m of failed) {
      this.notify(m, tr("Reminder Not Set"));
    }
  },
  // Zeitgeber wie bei SendLater.start: alle drei werden beim Abbau gestoppt
  retry: null,
  first: null,
  hooked: false,
  start(again = false) {
    if (this.timer || this.retry && !again) {
      return;
    }
    this.retry = null;
    if (!enhancer) {
      return; // inzwischen abgebaut
    }
    if (!this.hooked) {
      this.hooked = true;
      enhancer.restorers.push(() => {
        clearTimeout(this.retry);
        clearTimeout(this.first);
        clearInterval(this.timer);
        this.timer = this.retry = this.first = null;
        this.hooked = false;
      });
    }
    if (!Services.wm.getMostRecentWindow("mail:3pane")) {
      this.retry = setTimeout(() => this.start(true), 3000);
      return;
    }
    // Modul-Zeitgeber (wie bei SendLater.start)
    this.timer = setInterval(() => this.check(), 30 * 1000);
    this.first = setTimeout(() => this.check(), 6000);
  },
  async check() {
    // auch während eines laufenden Durchlaufs zählen: eine Lücke über fünf Minuten ist ein Ruhezustand
    const beat = Date.now();
    if (beat - (this.beat ?? beat) > 5 * 60 * 1000) {
      this.slept = true;
    }
    this.beat = beat;
    if (this.busy) {
      return;
    }
    this.busy = true;
    try {
      const now = Date.now();
      // nach einem Ruhezustand: wie nach einem Start erst wieder zehn Minuten Zeit
      if (this.slept) {
        this.slept = false;
        this.failing?.clear();
      }
      const list = this.list();
      const due = list.filter(e => e.at <= now);
      if (!due.length) {
        return;
      }
      // erledigte bzw. aufgegebene Einträge; gespeichert wird am Ende auf den
      // dann aktuellen Stand – Erinnerungen, die während des Zurückholens
      // dazukommen, bleiben so erhalten
      const key = e => `${e.id}\n${e.at}\n${e.folder}`;
      const done = new Set();
      const tried = new Map(); // erster vergeblicher Versuch, wird mitgespeichert
      const told = new Set(); // Mitteilung schon gezeigt, obwohl die Mail nicht zurückkam
      this.failing ??= new Map(); // erster vergeblicher Versuch seit dem Start
      for (const e of due) {
        let folder, back;
        try {
          folder = MailServices.folderLookup.getFolderForURL(e.folder);
          back = MailServices.folderLookup.getFolderForURL(e.back);
        } catch {} // gewollt: Ordner gibt es nicht mehr: Ersatzziel bzw. Mitteilung unten
        // höchstens einen Tag lang weiter versuchen (Mail noch nicht da bzw.
        // Zurückschieben vom Server abgelehnt), danach aufgeben. Der Tag zählt
        // ab dem ersten Versuch, nicht ab der Fälligkeit (Thunderbird war
        // vielleicht tagelang zu), und nach einem Start gibt es erst einmal
        // zehn Minuten (Netz, Abruf des Ordners)
        const since = this.failing.get(key(e)) ?? now;
        const giveUp = now - (e.tried ?? now) >= 24 * 60 * 60 * 1000 && now - since >= 10 * 60 * 1000;
        const failed = () => {
          if (giveUp) {
            done.add(key(e));
            return;
          }
          this.failing.set(key(e), since);
          tried.set(key(e), e.tried ?? now);
        };
        try {
          const hdr = folder?.msgDatabase?.getMsgHdrForMessageID(e.id);
          // das Fehlen hält seit zehn Minuten an (nicht nur kurz nach dem Start, Netz, Abruf)
          const waited = now - since >= 10 * 60 * 1000;
          // Herkunftsordner umbenannt, verschoben oder gelöscht: Posteingang des Kontos
          let dest = back;
          if (!dest && hdr && waited) {
            try {
              dest = folder.server.rootFolder.getFolderWithFlags(Ci.nsMsgFolderFlags.Inbox);
            } catch {} // gewollt: Konto ohne Posteingang
            if (dest == folder) {
              dest = null;
            }
          }
          if (!hdr || !dest) {
            // noch nicht da: bei IMAP ohne Offline-Synchronisierung kennt die
            // Datenbank des Ordners die Mail erst nach einem Abruf – den Ordner
            // darum abrufen, je Ordner höchstens alle 5 Minuten
            if (folder && !hdr && !giveUp) {
              const last = (this.fetched ??= new Map()).get(e.folder) || 0;
              if (now - last >= 5 * 60 * 1000) {
                this.fetched.set(e.folder, now);
                try {
                  folder.updateFolder(null);
                } catch (err) {
                  log("remind fetch error", err);
                }
              }
            }
            // Ordner „Erinnern“, Mail oder Ziel nicht zu finden: wenigstens die Mitteilung, einmal
            if (waited && !e.told) {
              this.notify(e);
              told.add(key(e));
            }
            failed();
            continue;
          }
          // voriges Zurücklegen dieser Mail noch ohne Rückruf: keinen zweiten Auftrag dahinterstellen
          if (this.waiting(hdr.messageId, folder.URI, now)) {
            failed();
            continue;
          }
          // zurück: ungelesen wie eine neue Mail (vorher markieren – der Server
          // übernimmt die Markierung beim Kopieren)
          folder.markMessagesRead([hdr], false);
          await new Promise(r => setTimeout(r, 500));
          if (!(await this.move(folder, [hdr], dest))) {
            // vom Server abgelehnt: Eintrag bleibt, die nächste Prüfung versucht
            // es wieder (höchstens einen Tag lang, siehe oben)
            log("remind move failed", dest.URI);
            failed();
            continue;
          }
          done.add(key(e));
          if (!e.told) {
            this.notify(e);
          }
        } catch (err) {
          // ein kaputter Eintrag (Ordner ohne lesbare Übersicht) darf die späteren nicht aufhalten
          log("remind entry error", err);
          failed();
        }
      }
      this.save(this.list().filter(e => !done.has(key(e))).map(e => ({
        ...e,
        ...(tried.has(key(e)) ? { tried: tried.get(key(e)) } : {}),
        ...(told.has(key(e)) ? { told: true } : {}),
      })));
    } catch (err) {
      log("remind check error", err);
    } finally {
      this.busy = false;
    }
  },
  notify(entry, title = tr("Reminder")) {
    try {
      const alerts = Cc["@mozilla.org/alerts-service;1"].getService(Ci.nsIAlertsService);
      const alert = Cc["@mozilla.org/alert-notification;1"].createInstance(Ci.nsIAlertNotification);
      alert.init("halo-remind-" + entry.id, "", title, entry.subject || tr("(no subject)"), false, "", null, null, null, null, false, false);
      alerts.showAlert(alert, null);
    } catch (e) {
      debugLog("remind alert", String(e).slice(0, 120));
    }
  },
  // nur bei Mails, die man verschieben kann (nicht in Entwürfen, Vorlagen,
  // Postausgang oder Newsgruppen) – Kontextmenü und Menüleiste gleich
  canRemind(hdrs) {
    const F = Ci.nsMsgFolderFlags;
    const list = [...(hdrs || [])];
    // === false, nicht „!…“: Ordner ohne dieses Feld gelten als erlaubt
    return list.length > 0 && !list.some(h => !h.folder || h.folder.canDeleteMessages === false ||
      h.folder.isSpecialFolder(F.Drafts | F.Queue | F.Templates, true) || h.folder.server?.type == "nntp");
  },
  // Kontextmenü der Mailliste: Untermenü „Erinnern“ nach „Markieren“
  hookMenu(doc) {
    const popup = doc.getElementById("mailContext");
    const mark = doc.getElementById("mailContext-mark");
    if (!popup || !mark || doc.getElementById("mcRemindMenu")) {
      return;
    }
    const win = doc.defaultView;
    const menu = doc.createXULElement("menu");
    menu.id = "mcRemindMenu";
    menu.setAttribute("label", tr("Remind Me"));
    const inner = doc.createXULElement("menupopup");
    menu.append(inner);
    mark.after(menu);
    const wd = new Intl.DateTimeFormat(regionLocale(), { weekday: "short" });
    const fmt = { format: d => `${wd.format(d)}, ${systemTime(d)}` };
    inner.addEventListener("popupshowing", event => {
      if (event.target != inner) {
        return;
      }
      inner.replaceChildren(...this.choices().map(([label, when]) => {
        const it = doc.createXULElement("menuitem");
        it.setAttribute("label", `${tr(label)} (${fmt.format(when)})`);
        it.addEventListener("command", () => {
          const hdrs = win.gDBView?.getSelectedMsgHdrs?.() || [];
          this.remind([...hdrs], when).catch(e => log("remind error", e));
        });
        return it;
      }));
    });
    const onShow = event => {
      if (event.target != popup) {
        return;
      }
      menu.hidden = !this.canRemind(win.gDBView?.getSelectedMsgHdrs?.() || []);
    };
    popup.addEventListener("popupshowing", onShow);
    this.start();
    enhancer?.addWinRestorer(win, () => {
      popup.removeEventListener("popupshowing", onShow);
      menu.remove();
    });
  },
};

// Ziel beim Wischen nach links („Move discarded messages into“); die Zeile in den
// Einstellungen kommt mit dem Wischen. Ein unbekannter Wert gilt wie der Standard
// „archive“: nie versehentlich löschen. Entf-Taste und Löschknopf betrifft das nicht.
const DISCARD_PREF = "extensions.mailcards.discardTo";
const DISCARD_CHOICES = ["archive", "trash"];
function discardTo() {
  const value = Services.prefs.getStringPref(DISCARD_PREF, "archive");
  return DISCARD_CHOICES.includes(value) ? value : "archive";
}

// ---------- Nachfassen (wie „Follow Up“ in Apple Mail) ----------
// Eigene Mails, auf die nach 3 Tagen (bis 14) noch keine Antwort kam, zeigt
// halo.spaces als Hinweis über dem Posteingang: „Keine Antwort: „Betreff“ an
// Anna“ – „Nachfassen“ öffnet die Antwort an dieselben Empfänger, ✕ blendet
// ihn für diese Mail aus. Geantwortet = eine fremde Mail in irgendeinem Ordner
// (auch Archiv, per Filter verschoben, Papierkorb; nicht Spam) verweist auf sie
// (References/In-Reply-To).
// Die Suche läuft im Hintergrund in Häppchen von höchstens 10 ms, damit
// große Postfächer die Oberfläche nicht anhalten; fremde Ordner liest sie nur,
// solange es offene eigene Mails gibt, und hört auf, sobald alle beantwortet
// sind. (Thunderbird schließt selten benutzte Ordner-Datenbanken selbst wieder.)
const FOLLOWUP_PREF = "extensions.mailcards.followUp"; // Schalter „Follow-Up Suggestions“
const FOLLOWUP_DISMISSED_PREF = "extensions.mailcards.followUpDismissed";
const FollowUp = {
  cache: null, // { time, hdr } – Ergebnis der letzten Suche
  running: null, // laufende Suche (Promise)
  gen: 0, // zählt Suchen; ein veraltetes Ergebnis wird verworfen
  windows: new Set(), // Mailansichten mit Hinweis
  listener: null,
  dismissed() {
    try {
      return new Set(JSON.parse(Services.prefs.getStringPref(FOLLOWUP_DISMISSED_PREF, "[]")));
    } catch {
      return new Set();
    }
  },
  dismiss(id) {
    const set = [...this.dismissed(), id].slice(-300);
    Services.prefs.setStringPref(FOLLOWUP_DISMISSED_PREF, JSON.stringify(set));
    this.invalidate(false);
  },
  // Mail noch vorhanden (nicht gelöscht, verschoben oder inzwischen beantwortet)?
  alive(hdr) {
    try {
      const db = hdr.folder?.msgDatabase;
      return !!db && db.containsKey(hdr.messageKey) && db.getMsgHdrForKey(hdr.messageKey).messageId == hdr.messageId &&
        !(hdr.flags & Ci.nsMsgMessageFlags.Replied);
    } catch {
      return false;
    }
  },
  // Ergebnis verwerfen; mit render=true alle Hinweise neu (Suche startet dabei)
  invalidate(render = true) {
    this.cache = null;
    this.gen++;
    if (render) {
      this.renderAll();
    }
  },
  renderAll() {
    for (const a3 of this.windows) {
      if (a3.closed) {
        this.windows.delete(a3);
      } else {
        a3.setTimeout(() => this.render(a3), 0);
      }
    }
  },
  // die neueste unbeantwortete eigene Mail (oder null) aus dem Puffer; ist er
  // älter als 10 Minuten oder leer, startet im Hintergrund eine neue Suche
  current() {
    const c = this.cache;
    if (!c || Date.now() - c.time >= 10 * 60 * 1000) {
      this.refresh();
    }
    return c?.hdr && this.alive(c.hdr) ? c.hdr : null;
  },
  refresh() {
    if (this.running) {
      return;
    }
    const gen = this.gen;
    const done = hdr => {
      if (gen == this.gen) {
        this.cache = { time: Date.now(), hdr };
      }
    };
    this.running = this.scan().then(done, e => {
      log("follow up error", e);
      done(null);
    }).finally(() => {
      this.running = null;
      this.renderAll();
    });
  },
  async scan() {
    const F = Ci.nsMsgFolderFlags;
    const now = Date.now() * 1000; // PRTime
    const DAY = 24 * 60 * 60 * 1000 * 1000;
    const mine = new Set([...MailServices.accounts.allIdentities].map(i => (i.email || "").toLowerCase()).filter(Boolean));
    const addr = s => (String(s || "").toLowerCase().match(/[^<\s",]+@[^>\s",]+/) || [""])[0];
    let slice = Date.now();
    const breathe = async () => {
      if (Date.now() - slice > 10) {
        await new Promise(resolve => Services.tm.idleDispatchToMainThread(resolve, 100));
        slice = Date.now();
      }
    };
    const folders = [];
    for (const server of MailServices.accounts.allServers) {
      try {
        folders.push(...server.rootFolder.descendants);
      } catch {} // gewollt: Konto ohne lesbare Ordner überspringen
    }
    const db = folder => {
      try {
        return folder.msgDatabase;
      } catch {
        return null;
      }
    };
    // 1. eigene Mails von vor 3 bis 14 Tagen aus „Gesendet“
    const dismissed = this.dismissed();
    const others = h => (h.recipients + "," + h.ccList).split(",").some(a => {
      const m = addr(a);
      return m && !mine.has(m);
    });
    const open = new Map(); // Message-ID → Kopf
    let oldest = Infinity;
    for (const folder of folders.filter(f => f.getFlag(F.SentMail))) {
      for (const hdr of db(folder)?.enumerateMessages() || []) {
        const age = now - hdr.date;
        if (age >= 3 * DAY && age <= 14 * DAY && hdr.messageId && !dismissed.has(hdr.messageId) &&
            !(hdr.flags & Ci.nsMsgMessageFlags.Replied) && others(hdr)) {
          open.set(hdr.messageId, hdr);
          oldest = Math.min(oldest, hdr.date);
        }
        await breathe();
      }
    }
    // 2. Antworten in allen übrigen Ordnern, Posteingänge zuerst; nur Mails ab
    // einem Tag vor der ältesten offenen (Antworten sind jünger) und nicht von mir
    const skip = F.SentMail | F.Drafts | F.Templates | F.Queue | F.Junk | F.Virtual | F.ImapNoselect;
    const rest = folders.filter(f => !f.isServer && !(f.flags & skip))
      .sort((a, b) => Number(b.getFlag(F.Inbox)) - Number(a.getFlag(F.Inbox)));
    for (const folder of rest) {
      if (!open.size) {
        break;
      }
      if (folder.getTotalMessages(false) <= 0) {
        continue;
      }
      for (const hdr of db(folder)?.enumerateMessages() || []) {
        if (hdr.date >= oldest - DAY && hdr.numReferences && !mine.has(addr(hdr.author))) {
          for (let i = 0; i < hdr.numReferences; i++) {
            open.delete(hdr.getStringReference(i));
          }
          if (!open.size) {
            break;
          }
        }
        await breathe();
      }
    }
    return [...open.values()].filter(h => this.alive(h)).sort((a, b) => b.date - a.date)[0] || null;
  },
  // Gelöscht, verschoben oder eine Antwort kam: Hinweis gleich neu, nicht erst nach 10 Minuten
  watch() {
    if (this.listener) {
      return;
    }
    const shown = hdrs => {
      const id = this.cache?.hdr?.messageId;
      return !!id && [...(hdrs || [])].some(h => {
        try {
          return h.messageId == id;
        } catch {
          return true; // gewollt: Kopf schon ungültig – lieber neu suchen
        }
      });
    };
    this.listener = {
      msgsDeleted: hdrs => shown(hdrs) && this.invalidate(),
      msgsMoveCopyCompleted: (move, hdrs) => move && shown(hdrs) && this.invalidate(),
      msgAdded: hdr => {
        const id = this.cache?.hdr?.messageId;
        if (!id) {
          return;
        }
        for (let i = 0; i < hdr.numReferences; i++) {
          if (hdr.getStringReference(i) == id) {
            this.invalidate();
            return;
          }
        }
      },
    };
    const mfn = MailServices.mfn;
    mfn.addListener(this.listener, mfn.msgsDeleted | mfn.msgsMoveCopyCompleted | mfn.msgAdded);
  },
  unwatch() {
    if (this.listener && ![...this.windows].some(w => !w.closed)) {
      MailServices.mfn.removeListener(this.listener);
      this.listener = null;
    }
  },
  // Nachfrage auf die eigene gesendete Mail: Absender ist die Identität, mit
  // der sie ging, nicht das Standardkonto. Zuerst die Identität mit genau der
  // Absender-Adresse der Mail unter allen Konten (Alias eines Kontos; Gesendet
  // in Lokalen Ordnern oder im Ordner eines anderen Kontos), sonst wie
  // Thunderbirds „Allen antworten“
  reply(hdr, msgWindow) {
    const uri = hdr.folder.getUriForMsg(hdr);
    let identity = null;
    try {
      const { MailUtils } = ChromeUtils.importESModule("resource:///modules/MailUtils.sys.mjs");
      const author = hdr.mime2DecodedAuthor || hdr.author;
      const [kopf] = MailUtils.getIdentityForHeader(hdr, Ci.nsIMsgCompType.ReplyAll);
      // dieselbe Adresse in zwei Konten: das Konto des Ordners, in dem die Mail liegt, geht vor
      let from = "";
      try {
        from = String(MailServices.headerParser.parseDecodedHeader(author)[0]?.email || "").toLowerCase();
      } catch {} // gewollt: ohne lesbare Adresse weiter wie bisher
      if (kopf && from && String(kopf.email || "").toLowerCase() == from) {
        identity = kopf;
      } else {
        const [eigene, treffer] = MailUtils.getBestIdentity(MailServices.accounts.allIdentities, author);
        identity = treffer && eigene ? eigene : kopf;
      }
    } catch (e) {
      log("follow up identity", e);
    }
    MailServices.compose.OpenComposeWindow(null, hdr, uri, Ci.nsIMsgCompType.ReplyAll, Ci.nsIMsgCompFormat.Default, identity || null, null, msgWindow);
  },
  // Hinweis über der Mailliste, nur im Posteingang bzw. allen Posteingängen
  render(a3) {
    const doc = a3?.document;
    const pane = doc?.getElementById("threadPane");
    const tree = doc?.getElementById("threadTree");
    if (!pane || !tree) {
      return;
    }
    let bar = doc.getElementById("mcFollowUp");
    const folder = a3.gFolder;
    const inbox = !!folder && (folder.getFlag(Ci.nsMsgFolderFlags.Inbox) ||
      (folder.getFlag(Ci.nsMsgFolderFlags.Virtual) && /inbox/i.test(folder.URI)));
    let hdr = null;
    try {
      hdr = inbox && Services.prefs.getBoolPref(FOLLOWUP_PREF, true) ? this.current() : null;
    } catch (e) {
      log("follow up error", e);
    }
    if (!hdr) {
      bar?.remove();
      return;
    }
    const X = "http://www.w3.org/1999/xhtml";
    if (!bar) {
      bar = doc.createElementNS(X, "div");
      bar.id = "mcFollowUp";
      bar.setAttribute("role", "status");
      const text = doc.createElementNS(X, "span");
      text.className = "mc-fu-text";
      const go = doc.createElementNS(X, "button");
      go.className = "mc-fu-go";
      go.textContent = tr("Follow Up");
      const close = doc.createElementNS(X, "button");
      close.className = "mc-fu-close";
      close.title = tr("Dismiss");
      close.setAttribute("aria-label", tr("Dismiss"));
      bar.append(text, go, close);
      tree.before(bar);
    }
    let to = "";
    try {
      const p = MailServices.headerParser.parseDecodedHeader(hdr.mime2DecodedRecipients || hdr.recipients)[0];
      to = p?.name || p?.email || "";
    } catch {} // gewollt: Empfänger nicht lesbar, leer
    const days = Math.floor((Date.now() * 1000 - hdr.date) / (24 * 60 * 60 * 1e6));
    bar.querySelector(".mc-fu-text").textContent = tr("No reply for {d} days: “{s}” to {to}", { d: days, s: hdr.mime2DecodedSubject || "", to });
    bar.querySelector(".mc-fu-go").onclick = () => {
      // Mail inzwischen gelöscht oder beantwortet: keine Antwort auf eine
      // verschwundene Mail öffnen, sondern den Hinweis neu bestimmen
      if (!this.alive(hdr)) {
        this.invalidate();
        return;
      }
      try {
        this.reply(hdr, userAction(null));
      } catch (e) {
        log("follow up error", e);
        this.invalidate();
        return;
      }
      this.dismiss(hdr.messageId);
      this.render(a3);
    };
    bar.querySelector(".mc-fu-close").onclick = () => {
      this.dismiss(hdr.messageId);
      this.render(a3);
    };
  },
  hook(a3) {
    if (a3.__mcFollowUp) {
      return;
    }
    a3.__mcFollowUp = true;
    this.windows.add(a3);
    this.watch();
    // (Fenster schon zu: kein Zeitgeber mehr – sonst NS_ERROR_NOT_INITIALIZED)
    const update = () => !a3.closed && a3.setTimeout(() => this.render(a3), 0);
    a3.addEventListener("folderURIChanged", update);
    // Schalter in den Einstellungen wirkt sofort, nicht erst beim Ordnerwechsel
    const prefObs = { observe: update };
    Services.prefs.addObserver(FOLLOWUP_PREF, prefObs);
    // Tab geschlossen: Beobachter abmelden – er hielt sonst die geschlossene Mailansicht im Speicher
    a3.addEventListener("unload", () => {
      Services.prefs.removeObserver(FOLLOWUP_PREF, prefObs);
      this.windows.delete(a3);
      this.unwatch();
    }, { once: true });
    update();
    enhancer?.addWinRestorer(a3, () => {
      Services.prefs.removeObserver(FOLLOWUP_PREF, prefObs);
      a3.removeEventListener("folderURIChanged", update);
      a3.document.getElementById("mcFollowUp")?.remove();
      delete a3.__mcFollowUp;
      this.windows.delete(a3);
      this.unwatch();
    });
  },
};

// ---------- Codes in E-Mails (wie Apple Mail, GitHub #54) ----------
// Bestätigungs- und Anmeldecodes erkennen und über der Mail zum Kopieren
// anbieten. findCode ist eine reine Funktion (Logik-Tests in
// tests/logik/codes.test.mjs): Ein Code ist eine Folge von 4–8 Ziffern (auch
// „123 456“, „1234-5678“, „G-123456“) oder 5–8 Großbuchstaben und Ziffern
// gemischt, die in derselben Zeile wie ein Wort wie Code/OTP/TAN steht oder
// in einer der zwei nächsten kurzen Zeilen danach; der Betreff zählt für sich
// und geht vor. Verworfen werden Teile größerer Zahlen (Telefonnummern,
// Datum, Uhrzeit), Jahreszahlen, Beträge und Einheiten, Nummern nach Wörtern
// wie Bestellnummer/Telefon, Gutschein-, Post- und Quelltext-Codes, Links und
// Adressen. Datenschutz: Codes werden nie protokolliert oder gesendet.
const CODE_WORD = /(\p{L}*)([ -]?)(code|código|codice|otp|passcode|pin|tan|one-time password|einmalpasswort|einmalkennwort)(?!\p{L})/giu;
// Codes, die keine Anmelde- oder Bestätigungscodes sind
const CODE_NOT = new Set(["bar", "qr", "source", "quell", "quelltext", "post", "postal", "zip", "area", "country", "länder",
  "promo", "promotional", "discount", "rabatt", "gutschein", "aktions", "voucher", "coupon", "gift", "geschenk", "referral",
  "dress", "error", "fehler", "status", "swift", "bank", "sort", "tracking", "sendungs", "de", "en", "uni", "color", "colour",
  "farb", "html", "morse", "zahlen", "programm", "program"]);
// direkt angehängt erlaubt: pushTAN, smsTAN, mTAN, chipTAN, photoTAN, appTAN
const CODE_TAN_PREFIX = new Set(["push", "sms", "m", "chip", "photo", "app", "i"]);
const CODE_LINE_NOT = /checkout|discount|rabatt|gutschein|coupon|voucher|% off|\bsale\b|angebot/i;
const CODE_CAND = /(?<![\p{L}\p{N}_])(?:G-)?(\d{3,4}[ -]\d{3,4}|\d{4,8}|(?=[A-Z0-9]*\d)(?=[A-Z0-9]*[A-Z][A-Z0-9]*[A-Z])[A-Z0-9]{5,8})(?![\p{L}\p{N}_])/gu;
const CODE_BEFORE_NOT = /(?<!\p{L})(?:tel|telefon|phone|fax|mobil|mobile|call|nr|no|iban|bic|blz|plz|konto|account|ref|referenz|reference|order|invoice|ticket|id|number|nummer|kundennummer|bestellnummer|rechnungsnummer|version|room|raum|zimmer)\.?:?\s*#?$/iu;
const CODE_AFTER_NOT = /^(?:\s?[-./:,]\d|\s{1,2}\(?\d|\s?(?:€|eur\b|usd\b|chf\b|gbp\b|\$|%|uhr\b|h\b|min\b|km\b|kg\b|mb\b|gb\b|px\b|cm\b|mm\b))/iu;

// Wörter wie Code/OTP/TAN in einer Zeile: [{ start, end }]
function codeWords(line) {
  const found = [];
  for (const m of line.matchAll(CODE_WORD)) {
    const prefix = m[1].toLowerCase(), joined = !m[2] && prefix, word = m[3].toLowerCase();
    if (word == "code" || word == "código" || word == "codice") {
      if (CODE_NOT.has(prefix) || /^\s*of conduct/i.test(line.slice(m.index + m[0].length))) {
        continue;
      }
    } else if (joined && !(word == "tan" && CODE_TAN_PREFIX.has(prefix))) {
      continue; // „Sultan“, „Spinning“ …
    }
    found.push({ start: m.index + m[1].length + m[2].length, end: m.index + m[0].length });
  }
  return found;
}

// mögliche Codes in einer Zeile: [{ code, start }]
function codeCandidates(line) {
  const found = [];
  for (const m of line.matchAll(CODE_CAND)) {
    const raw = m[1], start = m.index, end = m.index + m[0].length;
    const groups = raw.split(/[ -]/);
    if (groups.length == 2 && groups[0].length != groups[1].length) {
      continue; // „555-0199“, „123 4567“: eher eine Telefonnummer
    }
    if (/^(?:19|20)\d\d$/.test(raw)) {
      continue; // Jahreszahl
    }
    const before = line.slice(0, start), after = line.slice(end);
    if (/[+#€$£¥]\s?$/.test(before) || /\d[\s\-./:,()]{1,2}$/.test(before) || CODE_BEFORE_NOT.test(before) || CODE_AFTER_NOT.test(after)) {
      continue;
    }
    found.push({ code: groups.join(""), start });
  }
  return found;
}

// Code in einem Block (Betreff bzw. Mailtext); "" wenn keiner
function codeInLines(lines) {
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (!line || CODE_LINE_NOT.test(line)) {
      continue;
    }
    for (const word of codeWords(line)) {
      const cands = codeCandidates(line);
      const pick = cands.find(c => c.start >= word.end) || cands.filter(c => c.start < word.start).at(-1);
      if (pick) {
        return pick.code;
      }
      // „Dein Code:“ und der Code allein in einer der nächsten zwei Zeilen
      const next = lines.slice(i + 1).filter(Boolean).slice(0, 2);
      for (const l of next) {
        if (l.length <= 40 && !CODE_LINE_NOT.test(l)) {
          const c = codeCandidates(l)[0];
          if (c) {
            return c.code;
          }
        }
      }
    }
  }
  return "";
}

function findCode(subject, body) {
  const clean = s => String(s || "")
    .replace(/(?:https?:\/\/|www\.)\S+/gi, " ")
    .replace(/\S+@\S+\.\S+/g, " ");
  const lines = s => clean(s).split(/\r?\n/).map(l => l.replace(/\s+/g, " ").trim());
  return codeInLines(lines(subject)) || codeInLines(lines(body));
}

// Hinweis über der geöffneten Mail mit dem gefundenen Code und „Kopieren“
// (#mcCodeBanner): Baustein und Gestaltung wie der Verteiler-Hinweis
// (#mcListBanner), ohne Symbol. In der Einzelansicht und im Fenster einer
// Mail, nicht in den Karten der Konversation und nicht im Spam-Ordner. In die
// Zwischenablage als vertraulich markiert (Verlaufsprogramme speichern ihn
// nicht); der Code wird nie protokolliert
function decorateCode(target) {
  try {
    const doc = target?.document || target?.contentDocument || target?.ownerDocument || target;
    const win = doc?.defaultView;
    if (!win || !doc.getElementById || win.frameElement?.classList?.contains("mc-conv-browser")) {
      return;
    }
    doc.getElementById("mcCodeBanner")?.remove();
    const hdr = win.gMessage;
    const body = doc.getElementById("messagepane")?.contentDocument?.body;
    const view = doc.getElementById("msgHeaderView");
    if (!hdr || !body || !view || !Services.prefs.getBoolPref("extensions.mailcards.bundledTheme", true)) {
      return;
    }
    try {
      if (hdr.folder?.getFlag(Ci.nsMsgFolderFlags.Junk)) {
        return;
      }
    } catch {}
    const code = findCode(hdr.mime2DecodedSubject || hdr.subject, String(body.innerText || body.textContent || "").slice(0, 8000));
    if (!code) {
      return;
    }
    const X = "http://www.w3.org/1999/xhtml";
    const banner = doc.createElementNS(X, "div");
    banner.id = "mcCodeBanner";
    banner.setAttribute("role", "status");
    banner.dataset.mcFor = hdr.messageId;
    const text = doc.createElementNS(X, "span");
    text.className = "mc-lb-text";
    text.textContent = tr("Verification code: {code}", { code });
    const copy = doc.createElementNS(X, "button");
    copy.className = "mc-lb-unsub mc-cb-copy";
    copy.type = "button";
    copy.textContent = tr("Copy");
    copy.addEventListener("click", () => {
      const helper = Cc["@mozilla.org/widget/clipboardhelper;1"].getService(Ci.nsIClipboardHelper);
      try {
        helper.copyString(code, null, Ci.nsIClipboardHelper.Sensitive ?? 1);
      } catch {
        helper.copyString(code);
      }
      copy.textContent = tr("Copied");
    });
    const close = doc.createElementNS(X, "button");
    close.className = "mc-lb-close";
    close.type = "button";
    close.title = tr("Close");
    close.setAttribute("aria-label", tr("Close"));
    close.addEventListener("click", () => banner.remove());
    banner.append(text, copy, close);
    view.before(banner);
  } catch (e) {
    log("code banner error", String(e?.name || "Fehler"));
  }
}
