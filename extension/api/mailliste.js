/* halo.spaces – Mailliste (Teil der Experiment-API mailCards).
 *
 * Methoden von CardEnhancer, ausgelagert aus implementation.js: Konversation in
 * Leseansicht und eigenem Fenster (hookConversation, hookWindowConversation …),
 * Ansicht und Sortierung, Filter „Ungelesen“, Postausgang und Sendefehler, neue
 * Mails, Thunderbirds Liste (patch) und Ordnerliste (hookFolderEvents,
 * decorateFolders …). Sie stehen hier in der Klasse EnhancerMailliste;
 * implementation.js lädt diese Datei mit loadPart() direkt nach CardEnhancer
 * und hängt die Methoden unverändert an CardEnhancer.prototype an (this ist
 * also weiter der CardEnhancer). Zur Ladezeit nur Namen nutzen, die vorher
 * schon da sind; alles andere erst zur Laufzeit. Reihe „Code: implementation.js
 * in Module zerlegen“ 8/8.
 */

"use strict";

// Leertaste in der Mailliste wie Apple Mail (reine Funktionen, tests/logik/leertaste.test.mjs). Thunderbirds cmd_space
// blättert nur in einer sichtbaren Leseansicht (ist sie mit F8 ausgeblendet, blättert es unsichtbar weiter), springt am
// Ende zur nächsten ungelesenen (sind alle gelesen, geschieht nichts) und blättert eine Seite abzüglich Überlappung.
// Was die Taste tun soll: "show" Leseansicht einblenden (zeigt die markierte Mail), "scroll" eine sichtbare Höhe weiter,
// "next" zur nächsten Zeile der Liste, null Thunderbird überlassen (keine oder mehrere Mails markiert). Steht eine
// Konversation als Karten da, gelten Scrollstand und Höhe der Karten (spaceTarget), nicht die der verdeckten Einzelmail.
// Umschalt+Leertaste (back): "back" eine sichtbare Höhe zurück, am Anfang "native" Thunderbirds cmd_space mit dem
// Tastenereignis (die ESR 153 ruft cmd_space aus der Mailliste ohne das Ereignis auf, verliert so die Umschalttaste und
// blättert vorwärts statt zurück); bei ausgeblendeter Leseansicht bleibt sie bei Thunderbird
function spaceAction({ single, paneVisible, scrollY, scrollMaxY, back = false }) {
  if (!single) {
    return null;
  }
  if (back) {
    return !paneVisible ? null : scrollY > 0 ? "back" : "native";
  }
  if (!paneVisible) {
    return "show";
  }
  return Math.ceil(scrollY) < scrollMaxY ? "scroll" : "next";
}

// Nächste Zeile mit einer Mail in der Reihenfolge, in der die Liste gerade steht: isMail(k) ist false für Zeilen ohne
// Mail (Gruppenköpfe), cur die angezeigte Zeile; -1, wenn darunter keine mehr kommt
function nextMailRow(rows, cur, isMail) {
  for (let k = cur + 1; k < rows; k++) {
    if (isMail(k)) {
      return k;
    }
  }
  return -1;
}

// Nach dem Sortieren abgleichen (sortAbgleich): Thunderbird stellt die Auswahl beim Umdrehen der Sortierung direkt am
// Auswahl-Objekt wieder her und meldet es der Leseansicht nicht; in Listen über mehrere Ordner trifft es dabei eine andere
// Mail mit derselben Nummer (messageKey). Eingang: shown = Schlüssel der rechts gezeigten Mail (null: keine), picked =
// Schlüssel der gewählten Zeilen, row = Zeile der gezeigten Mail in der Liste (-1: nicht in der Liste). Ausgang:
// "keine" (stimmt), "waehlen" (gezeigte Mail wieder wählen) oder "ereignis" (Leseansicht der Auswahl nachführen)
function sortAbgleich(shown, picked, row) {
  if (shown == null) {
    return "keine";
  }
  if (picked.length == 1 && picked[0] == shown) {
    return "keine";
  }
  return row >= 0 && picked.length <= 1 ? "waehlen" : "ereignis";
}

// Zeilen der vor dem Sortieren gemerkten Mails: mails = [{ key, ordner }], keyAt(i) = Nummer der Zeile i (null bei
// Gruppenköpfen), ordnerAt(i) = Ordner der Zeile i (nur bei passender Nummer gefragt). Die Nummer allein genügt nicht, sie
// gilt nur je Ordner. Ausgang: je Mail ihre Zeile, -1 wenn sie nicht in der Liste steht (nie die einer anderen Mail)
function sortZeilen(mails, rows, keyAt, ordnerAt) {
  const out = mails.map(() => -1);
  if (!mails.length) {
    return out;
  }
  const byKey = new Map();
  mails.forEach((m, n) => {
    const same = byKey.get(m.key);
    if (same) {
      same.push(n);
    } else {
      byKey.set(m.key, [n]);
    }
  });
  for (let i = 0; i < rows; i++) {
    const same = byKey.get(keyAt(i));
    if (!same) {
      continue;
    }
    const ordner = ordnerAt(i);
    for (const n of same) {
      if (out[n] < 0 && mails[n].ordner === ordner) {
        out[n] = i;
      }
    }
  }
  return out;
}

// Gewählte Mails über das Umsortieren behalten: Thunderbird merkt sich dabei nur die Nummern der gewählten Mails, nicht ihre
// Ordner, und wählt in Listen über mehrere Ordner danach andere Mails mit denselben Nummern (Entf, Archivieren, Verschieben
// träfen diese). Darum vorher Ordner und Nummer jeder gewählten Mail merken (merken) und danach genau diese wählen
// (waehlen); was sich nicht wiederfindet, bleibt abgewählt, im Zweifel ist nichts gewählt. In einem einzelnen Ordner ist die
// Nummer eindeutig. sichtbar(view, i) und still(run): siehe Aufruf in patch()
function sortAuswahl(win, { sichtbar, still }) {
  const GROUP_HEAD = 0x20000000;
  const idOf = hdr => (hdr ? `${hdr.folder?.URI}#${hdr.messageKey}` : null);
  const isHead = (view, i) => !!(view.getFlagsAt(i) & GROUP_HEAD);
  // zugeklappte Unterhaltung: ein Befehl auf ihre Zeile gilt allen ihren Mails
  const isClosed = (view, i) => view.isContainer(i) && !view.isContainerOpen(i);
  let merk = null;
  const merken = () => {
    const tree = win.threadTree, view = win.gDBView;
    if (merk || !tree || !view || win.gViewWrapper?.isSingleFolder) {
      return false;
    }
    const mailAt = i => {
      if (i < 0 || i >= view.rowCount || isHead(view, i)) {
        return null;
      }
      const hdr = view.getMsgHdrAt(i);
      return { hdr, key: hdr.messageKey, ordner: hdr.folder.URI, zu: isClosed(view, i) };
    };
    merk = { view, mails: [], platz: null };
    try {
      merk.mails = tree.selectedIndices.map(mailAt).filter(Boolean);
      merk.platz = mailAt(tree.currentIndex);
    } catch (e) {
      merk.mails = []; // nicht lesbar: danach lieber nichts gewählt
      log("sort remember error", e);
    }
    return true;
  };
  const setzen = (tree, rows, platz, leise) => {
    still(() => {
      tree.setSelectedIndices(rows, true);
      tree.currentIndex = platz;
    });
    tree.onSelectionChanged(false, leise);
  };
  // aufklappen: nach einem Neuaufbau der Liste sind Unterhaltungen zugeklappt
  const wiederfinden = (alt, tree, view, aufklappen) => {
    const alle = alt.platz ? [...alt.mails, alt.platz] : alt.mails;
    const suchen = () => sortZeilen(alle, view.rowCount,
      i => (isHead(view, i) ? null : view.getKeyAt(i)), i => view.getMsgHdrAt(i).folder?.URI);
    let rows = suchen();
    if (aufklappen && !win.gViewWrapper.showUnthreaded) {
      // die Unterhaltung einer gewählten Antwort öffnen (höchstens 200, sonst bleibt sie abgewählt), ebenso jede, von der
      // nur die erste Mail gewählt war (Unterhaltung offen oder flache Liste), sonst gälte ein Befehl der
      // ganzen Unterhaltung
      let opened = 0;
      alt.mails.forEach((m, n) => {
        if (rows[n] < 0 && opened < 200) {
          opened++;
          try {
            view.findIndexOfMsgHdr(m.hdr, true);
          } catch {} // gewollt: Mail inzwischen gelöscht, sie bleibt abgewählt
        }
      });
      if (opened) {
        rows = suchen();
      }
      const closed = alt.mails.map((m, n) => (m.zu ? -1 : rows[n]))
        .filter(i => i >= 0 && isClosed(view, i)).sort((a, b) => b - a);
      for (const i of closed) {
        view.toggleOpenState(i);
      }
      if (closed.length) {
        rows = suchen();
      }
    }
    const karte = i => (i >= 0 ? sichtbar(view, i) : -1);
    // ließ sich eine Unterhaltung nicht öffnen, bleibt sie abgewählt
    const next = [...new Set(alt.mails.map((m, n) => [karte(rows[n]), m.zu])
      .filter(([i, zu]) => i >= 0 && (zu || !isClosed(view, i))).map(([i]) => i))];
    const platz = alt.platz ? karte(rows[rows.length - 1]) : -1;
    // Leseansicht nur neu laden, wenn rechts nicht schon die gewählten Mails stehen
    const before = new Set(alt.mails.map(m => `${m.ordner}#${m.key}`));
    const leise = next.length == 1 ? idOf(win.messageBrowser?.contentWindow?.gMessage) == idOf(view.getMsgHdrAt(next[0]))
      : next.length == before.size && next.every(i => before.has(idOf(view.getMsgHdrAt(i))));
    setzen(tree, next, platz >= 0 ? platz : next[0] ?? -1, leise);
  };
  // false: nichts gemerkt oder neue Ansicht (dort stellt Thunderbird die Auswahl selbst mit Ordner und Nummer wieder her)
  const waehlen = (aufklappen = true) => {
    const alt = merk, tree = win.threadTree, view = win.gDBView;
    merk = null;
    if (!alt || !tree || !view || alt.view != view) {
      return false;
    }
    try {
      wiederfinden(alt, tree, view, aufklappen);
    } catch (e) {
      log("sort select error", e);
      setzen(tree, [], -1, false); // lieber nichts gewählt als eine andere Mail
    }
    return true;
  };
  // sort() und der Wechsel zwischen flach, Unterhaltungen und Gruppen (_viewFlags) bauen die Liste um
  const umbau = run => {
    merken();
    try {
      return run();
    } finally {
      waehlen(); // ohne onSortChanged (gesammelte Änderungen) hier nachholen
    }
  };
  const huellen = () => {
    const wrapper = win.gViewWrapper;
    if (!wrapper || wrapper.sort.__mcSortMerk) {
      return;
    }
    const own = Object.prototype.hasOwnProperty.call(wrapper, "sort") ? wrapper.sort : null;
    wrapper.sort = function (...args) {
      return umbau(() => (own || Object.getPrototypeOf(this).sort).apply(this, args));
    };
    wrapper.sort.__mcSortMerk = { own };
    const flags = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(wrapper), "_viewFlags");
    if (flags?.set) {
      Object.defineProperty(wrapper, "_viewFlags", {
        configurable: true,
        enumerable: false,
        get() {
          return flags.get.call(this);
        },
        set(value) {
          if (this._viewUpdateDepth || !this.dbView) {
            flags.set.call(this, value);
          } else {
            umbau(() => flags.set.call(this, value));
          }
        },
      });
    }
  };
  const created = win.dbViewWrapperListener && wrapFn(win.dbViewWrapperListener, "onCreatedView", orig => function (...args) {
    const result = orig.apply(this, args);
    try {
      huellen();
    } catch (e) {
      log("sort wrap error", e);
    }
    return result;
  });
  huellen();
  // nach Umsortieren und Ansichtswechsel klappt Thunderbird evtl. noch alle Unterhaltungen zu
  const zustand = typeof win.threadPane?.restoreThreadState == "function" && wrapFn(win.threadPane, "restoreThreadState", orig => function (...args) {
    const run = () => orig.apply(this, args);
    const klapptZu = win.gViewWrapper && !win.gViewWrapper._threadExpandAll && win.gDBView?.viewFlags & Ci.nsMsgViewFlagsType.kExpandAll;
    return klapptZu ? umbau(run) : run();
  });
  win.__mcSortUmbau = umbau;
  return {
    merken,
    waehlen,
    vergessen() {
      merk = null;
    },
    loesen() {
      created?.restore();
      zustand && zustand.restore();
      delete win.__mcSortUmbau;
      const wrapper = win.gViewWrapper, hull = wrapper?.sort?.__mcSortMerk;
      if (hull) {
        delete wrapper._viewFlags;
        delete wrapper.sort;
        if (hull.own) {
          wrapper.sort = hull.own;
        }
      }
    },
  };
}

// Kommt in einer Unterhaltung eine neue Mail an, rückt Thunderbird die Unterhaltung nach oben und stellt die Auswahl ebenso
// nur nach Nummern wieder her, ohne sort(): Es unterdrückt die Auswahl-Ereignisse, leert die Auswahl und füllt sie neu.
// Diese Folge am Auswahl-Objekt der Liste abfangen und die gemerkten Mails wählen (wache: sortAuswahl). Befehle wie
// „Markierte Nachrichten auswählen“ (cmd_selectFlagged) unterdrücken, leeren und füllen ebenso, wollen aber eine neue
// Auswahl: Nur das Wiederherstellen (nsMsgDBView::RestoreSelection) setzt vor dem Freigeben auch den Tastatur-Platz über
// threadPane._jsTree, den sonst niemand setzt; ohne dieses Zeichen gilt die neue Auswahl. Was die Liste selbst setzt
// (setSelectedIndices), bleibt unberührt. Gibt eine Funktion zurück, die alles wieder löst
function umzugAuswahl(win, wache) {
  const tree = win.threadTree, jsTree = win.threadPane?._jsTree;
  const platz = jsTree && Object.getOwnPropertyDescriptor(jsTree, "currentIndex");
  if (!tree || !platz?.set) {
    return () => {};
  }
  let listeSetzt = false, umzug = false, zurueck = false;
  Object.defineProperty(jsTree, "currentIndex", {
    ...platz,
    set(index) {
      zurueck = umzug;
      platz.set.call(this, index);
    },
  });
  const setzen = wrapFn(tree, "setSelectedIndices", orig => function (...args) {
    const before = listeSetzt;
    listeSetzt = true;
    try {
      return orig.apply(this, args);
    } finally {
      listeSetzt = before;
    }
  });
  const huelle = () => {
    const sel = tree._selection;
    const proto = sel && Object.getPrototypeOf(sel);
    const desc = proto && Object.getOwnPropertyDescriptor(proto, "selectEventsSuppressed");
    if (!desc?.set || Object.prototype.hasOwnProperty.call(sel, "selectEventsSuppressed")) {
      return;
    }
    sel.clearSelection = function () {
      if (this.selectEventsSuppressed && !listeSetzt) {
        umzug = wache.merken() || umzug; // false, solange sort() schon gemerkt hat
      }
      return proto.clearSelection.call(this);
    };
    Object.defineProperty(sel, "selectEventsSuppressed", {
      configurable: true,
      enumerable: true,
      get() {
        return desc.get.call(this);
      },
      set(value) {
        if (!value && umzug) {
          const gleiche = zurueck;
          umzug = zurueck = false;
          if (gleiche) {
            wache.waehlen(false);
          } else {
            wache.vergessen();
          }
        }
        desc.set.call(this, value);
      },
    });
  };
  tree.addEventListener("viewchange", huelle);
  huelle();
  return () => {
    setzen.restore();
    Object.defineProperty(jsTree, "currentIndex", platz);
    tree.removeEventListener("viewchange", huelle);
    if (tree._selection) {
      delete tree._selection.selectEventsSuppressed;
      delete tree._selection.clearSelection;
    }
  };
}

// Ziel, wenn die Auswahl nur auf ausgeblendeten Kopien derselben Mail steht (dupSelect): ab cur in Laufrichtung step
// (+1 oder -1) die nächste Zeile, für die isDup(k) false ist; am Rand ohne Treffer zurück zur nächsten sichtbaren Zeile
// gegen die Laufrichtung; -1, wenn es keine gibt (nur Kopien)
function dupStep(rows, cur, step, isDup) {
  for (let k = cur; k >= 0 && k < rows; k += step) {
    if (!isDup(k)) {
      return k;
    }
  }
  for (let k = cur; k >= 0 && k < rows; k -= step) {
    if (!isDup(k)) {
      return k;
    }
  }
  return -1;
}

// Sichtbare Karte zur ausgeblendeten Kopie in Zeile i (nach Sortieren und Wiederherstellen der Auswahl): die nächste
// Zeile davor mit derselben Mail (id(k): Message-ID, null bei Gruppenköpfen), die selbst keine Kopie ist; -1: keine
function twinRow(i, id, isDup) {
  for (let k = i - 1; k >= 0 && i - k <= 500; k--) {
    if (id(k) === id(i) && !isDup(k)) {
      return k;
    }
  }
  return -1;
}

// Befehl auf zugeklappte Unterhaltungen: neue Auswahl. picked = gewählte Zeilen (aufsteigend); open(i) klappt
// Zeile i auf, wenn nötig, und gibt die Zahl der neuen Zeilen zurück (0: nichts getan); dup(k): Zeile k ist eine
// ausgeblendete Kopie. Von unten nach oben, damit die Zeilennummern darüber gültig bleiben
function collapsedSelection(picked, open, dup) {
  let out = [];
  for (let n = picked.length - 1; n >= 0; n--) {
    const i = picked[n];
    const added = open(i);
    if (!added) {
      out.push(i);
      continue;
    }
    out = out.map(k => k + added);
    for (let k = i; k <= i + added; k++) {
      if (!dup(k)) {
        out.push(k);
      }
    }
  }
  return out.sort((a, b) => a - b);
}

// Thunderbirds Warnung „Unterhaltung ist zugeklappt“ käme nach dem Aufklappen nicht mehr. Vorher selbst fragen,
// außer Thunderbird zeigt danach ohnehin eine Löschwarnung (Papierkorb bzw. endgültig löschen), sonst käme sie doppelt
function collapsedDeleteAsk({ shift, trash, warnTrash, warnShift, warnCollapsed }) {
  return !!warnCollapsed && !(trash && warnTrash) && !(shift && !trash && warnShift);
}

// Gmail-Ordner direkt unter dem Konto oder unter „[Gmail]“, die die Ordnerliste wie Apple Mail ausblendet: Gmails eigenes
// „Markiert“ (liegt immer unter „[Gmail]“; ein gleichnamiges eigenes Label direkt unter dem Konto bleibt sichtbar) und
// die Notizen-Ablage „Notes“/„Notizen“, aber nur, solange sie leer ist und keine Unterordner hat – ein eigenes Label
// dieses Namens mit Mails oder Unterlabels bleibt sichtbar (tests/logik/ordnerliste.test.mjs)
function gmailFolderHidden({ name, inGmailBox, messages, hasSubFolders }) {
  if (inGmailBox && /^(Markiert|Mit Stern|Starred)$/i.test(name)) {
    return true;
  }
  return /^(Notes|Notizen)$/i.test(name) && !hasSubFolders && !(messages > 0);
}

// setzt das Merkmal „ausgeblendet“ einer Gmail-Zeile in beide Richtungen (sonst bliebe ein einmal ausgeblendeter Ordner
// bis zum Neustart weg, auch wenn später Mails oder Unterordner dazukommen); liefert, ob die Zeile ausgeblendet ist
function gmailRowHide(li, params, setAttr) {
  const hidden = gmailFolderHidden(params);
  setAttr(li, "data-mc-hide", hidden);
  return hidden;
}

// Ein nie geöffneter Ordner meldet 0 Mails, weil lokal noch nichts über ihn bekannt ist: bevor „Notes“/„Notizen“ als
// leer ausgeblendet bleibt, seinen Inhalt einmal je Sitzung beim Server holen (done baut die Liste neu auf). Offline oder
// ohne gespeichertes Kennwort nicht (keine Nachfrage nur dafür), dann beim nächsten Aufbau; liefert, ob geholt wird
function gmailNotesFetch(folder, fetched, { offline, done }) {
  if (offline || fetched.has(folder.URI) || !/^(Notes|Notizen)$/i.test(folder.name)) {
    return false;
  }
  try {
    if (folder.server.authMethod != Ci.nsMsgAuthMethod.OAuth2 && folder.server.passwordPromptRequired) {
      return false;
    }
    fetched.add(folder.URI);
    folder.QueryInterface(Ci.nsIMsgImapMailFolder).updateFolderWithListener(null, {
      OnStartRunningUrl() {},
      OnStopRunningUrl: () => done(),
    });
    return true;
  } catch (e) {
    fetched.delete(folder.URI);
    log("gmail notes fetch error", e);
    return false;
  }
}

// Zeilen der Ordnerliste, die die Pfeiltasten erreichen: Zeilen in eingeklappten Abschnitten und ausgeblendete Zeilen
// (data-mc-hide an der Zeile oder darüber, auch Unterordner eines ausgeblendeten Ordners) zählen für die Tastatur nicht;
// die gewählte Zeile bleibt erreichbar (sonst fände selectedIndex sie nicht und die Taste spränge an den Anfang).
// Gewählt heißt auch selected = Thunderbirds selectedRow ohne die Klasse: eine neu eingefügte Zeile, die im selben
// Durchlauf gewählt wurde (Suchordner bei der ersten Suche), verliert die Klasse im Beobachter der Liste vor dessen
// Prüfung; fehlte sie dann in rows (ausgeblendet), wählte der Beobachter die erste Zeile („Inbox“ der Sammelordner)
// und die Suche lief dort weiter
function folderKeyRows(rows, selected = null) {
  // (der aufgelöste Gmail-Zwischenordner „[Gmail]“ ist selbst unsichtbar, seine Unterordner bleiben)
  // (data-mc-idle: der freie Platz der „Outbox“)
  return rows.filter(r => r === selected || r.classList.contains("selected") ||
    (!r.hasAttribute("data-mc-flatten") && !r.hasAttribute("data-mc-idle") && !r.closest("li[mc-collapsed], li[data-mc-hide]")));
}

// Zeilen, die in der Ordnerliste als Geschwister gezeichnet werden: der aufgelöste Zwischenordner „[Gmail]“
// (data-mc-flatten, display: contents) zählt nicht selbst, seine Unterordner stehen zwischen den Labels des Kontos
function folderSiblings(list) {
  return [...list.children].filter(c => c.localName == "li").flatMap(li => {
    const sub = li.hasAttribute?.("data-mc-flatten") && li.querySelector(":scope > ul, :scope > ol");
    return sub ? folderSiblings(sub) : [li];
  });
}

// Platz eines Ordners unter seinem Konto (style.order): base = Platz ohne eigenes Umsortieren, user = Thunderbirds
// userSortOrder (none = keiner), sorted = das Konto wurde in halo.spaces umsortiert. Ohne sorted zählt nur base (frühere,
// bis dahin wirkungslose Versuche ändern nichts); ein Ordner ohne eigenen Platz steht in einem sortierten Konto am Ende
function folderPlace({ base, user, none, sorted }) {
  return !sorted ? base : user === none ? 1e6 + base : user;
}

// Neue Folge der Ordner eines Kontos, wenn moved vor bzw. nach target abgelegt wird (target null: ganz oben). null, wenn
// das Ablegen nichts Sichtbares ändert (hidden = ausgeblendete Zeilen); alle übrigen behalten ihre Folge
function folderMoved(rows, moved, target, after, hidden = () => false) {
  const rest = rows.filter(r => r !== moved);
  const at = target ? rest.indexOf(target) : 0;
  if (at < 0 || rest.length == rows.length) {
    return null;
  }
  const next = rest.toSpliced(target && after ? at + 1 : at, 0, moved);
  const seen = list => list.filter(r => !hidden(r));
  const before = seen(rows);
  return seen(next).every((r, i) => r === before[i]) ? null : next;
}

// Konten, deren Ordner in halo.spaces umsortiert wurden (Server-Schlüssel, durch Komma getrennt)
const FOLDERS_ORDERED_PREF = "extensions.mailcards.foldersOrdered";
const orderedServers = () => Services.prefs.getStringPref(FOLDERS_ORDERED_PREF, "").split(",").filter(Boolean);

// Ordner eines Kontos per Ziehen umsortieren. Thunderbird sortiert nach seiner eigenen Folge und nur unter demselben
// Elternordner, zwischen verschiedenen verschiebt es (auch auf dem Server). Hier zählt die gezeichnete Folge, gespeichert
// wird nur userSortOrder; wo das Ablegen am Zeilenrand nichts ändert oder verschieben müsste, gibt es keine Einfügelinie.
// Die Linie ist die Marke mc-drop an der Zeile (auch dort, wo Thunderbird selbst umsortiert); nach dem Loslassen bleibt
// sie FOLDER_DROP_MS stehen, dann steht der Ordner am neuen Platz und ist gewählt
// Zeilenmitte (in einen Ordner ablegen), Kopieren, mehrere Ordner und Unterordner untereinander macht Thunderbird
const FOLDER_DROP_MS = 150;
function folderReorder(win, tree, refresh) {
  const pane = win.folderPane;
  const NONE = Ci.nsIMsgFolder.NO_SORT_VALUE;
  const lookup = row => MailServices.folderLookup.getFolderForURL(row.uri);
  const starred = row => row.hasAttribute("data-mc-starred-account");
  let marked = null, waiting = 0;
  const unmark = () => {
    marked?.removeAttribute("mc-drop");
    marked = null;
  };
  const mark = (row, after) => {
    if (marked != row) {
      unmark();
    }
    marked = row;
    marked.setAttribute("mc-drop", after ? "after" : "before");
  };
  // undefined = Thunderbird; null = hier nicht ablegbar; sonst { rows: neue Folge, after: Linie unter der Zeile }
  const plan = ev => {
    const dt = ev.dataTransfer;
    const row = ev.target.closest?.("li");
    if (dt?.mozItemCount != 1 || dt.dropEffect != "move" || row?.modeName != "all" ||
        ![...dt.mozTypesAt(0)].includes("text/x-moz-folder")) {
      return undefined;
    }
    const source = dt.mozGetDataAt("text/x-moz-folder", 0).QueryInterface(Ci.nsIMsgFolder);
    const target = lookup(row);
    if (!target || target.isServer || target == source || target.server != source.server || source.isAncestorOf(target)) {
      return undefined;
    }
    const pos = pane._calculateElementPosition(row);
    const before = ev.clientY < pos.targetCenter - pos.quarterOfHeight;
    const after = ev.clientY > pos.targetCenter + pos.quarterOfHeight &&
      (!row.classList.contains("children") || row.classList.contains("collapsed"));
    if (!before && !after) {
      return undefined;
    }
    const list = row.closest("li[data-server-type]")?.querySelector(":scope > ul");
    const all = list ? folderSiblings(list) : [];
    if (!all.includes(row)) {
      return target.parent == source.parent ? undefined : null; // Unterordner
    }
    if (starred(row) && before) {
      return null; // „Starred“ bleibt ganz oben
    }
    // (nur Zeilen mit eigenem Platz, also ohne die Suchordner)
    const rows = all.filter(r => r.style.order && !starred(r))
      .map((r, i) => ({ r, i, o: parseInt(r.style.order, 10) }))
      .sort((a, b) => a.o - b.o || a.i - b.i).map(x => x.r);
    const next = folderMoved(rows, rows.find(r => r.uri == source.URI), starred(row) ? null : row, after,
      r => r.hasAttribute("data-mc-hide"));
    return next && { rows: next, after: !before };
  };
  const take = ev => {
    ev.preventDefault();
    ev.stopPropagation();
  };
  const onStart = ev => {
    const row = ev.target.closest?.("li");
    if (row && (tree.selection.has(row) ? [...tree.selection.values()] : [row]).some(starred)) {
      take(ev); // „Starred“ ist nicht ziehbar
    }
  };
  const onOver = ev => {
    const p = plan(ev);
    if (p === undefined) {
      return;
    }
    take(ev);
    pane._timedExpand(ev.target.closest("li"));
    pane._clearCollapseTimer();
    pane._clearDropTarget();
    ev.dataTransfer.dropEffect = p ? "move" : "none";
    if (p) {
      mark(ev.target.closest("li"), p.after);
    } else {
      unmark();
    }
  };
  const onDrop = ev => {
    const p = plan(ev);
    if (p === undefined) {
      return;
    }
    take(ev);
    pane._timedExpand();
    pane._clearDropTarget();
    pane._clearDragTarget();
    pane._autoExpandedRows.length = 0;
    if (!p) {
      unmark();
      return;
    }
    mark(ev.target.closest("li"), p.after);
    const uri = ev.dataTransfer.mozGetDataAt("text/x-moz-folder", 0).QueryInterface(Ci.nsIMsgFolder).URI;
    win.clearTimeout(waiting);
    waiting = win.setTimeout(() => {
      waiting = 0;
      unmark();
      apply(p, uri);
    }, FOLDER_DROP_MS);
  };
  const apply = (p, uri) => {
    // Abstand 100: Thunderbird reiht später angelegte Ordner in die Lücken ein, ohne die übrigen neu zu nummerieren
    // (ein Ordner kann seit dem Loslassen verschwunden sein, auch der oberste: das Konto nennt irgendeiner der übrigen)
    let key = null;
    p.rows.forEach((row, i) => {
      const folder = lookup(row);
      if (folder) {
        key ??= folder.server.key;
        folder.userSortOrder = (i + 1) * 100;
        pane.setOrderToRowInAllModes(folder, folder.userSortOrder);
      }
    });
    if (!key) {
      return;
    }
    Services.prefs.setStringPref(FOLDERS_ORDERED_PREF, [...new Set([...orderedServers(), key])].join(","));
    refresh();
    const moved = tree.rows.indexOf(tree.rows.find(r => r.uri == uri && r.modeName == "all"));
    if (moved >= 0) {
      tree.selectedIndex = moved;
      // (die Liste nimmt einer umgehängten Zeile danach die Markierung, auch wenn sie schon gewählt war)
      Promise.resolve().then(() => {
        if (tree.selectedRow && !tree.selectedRow.classList.contains("selected")) {
          tree.updateRowClasses?.();
        }
      });
    }
  };
  // Nach Thunderbirds eigener Behandlung: seine Linie (unsichtbar) sagt, wo es selbst umsortiert
  const onOverShown = ev => {
    const row = ev.target.closest?.("li");
    if (!row || pane._dropIndicator.hidden) {
      unmark();
      return;
    }
    mark(row, ev.clientY > pane._calculateElementPosition(row).targetCenter);
  };
  // das gezogene Abbild: die Zeile allein in der Akzentfarbe (aufgenommen gleich nach diesem Ereignis)
  const onStartShown = ev => {
    const row = ev.target.closest?.("li"), dt = ev.dataTransfer;
    if (ev.defaultPrevented || !row || dt?.mozItemCount != 1 || ![...dt.mozTypesAt(0)].includes("text/x-moz-folder")) {
      return;
    }
    const box = row.querySelector(":scope > .container"), r = box.getBoundingClientRect();
    row.setAttribute("mc-drag-image", "");
    dt.setDragImage(box, ev.clientX - r.left, ev.clientY - r.top);
    win.setTimeout(() => row.removeAttribute("mc-drag-image"), 0);
  };
  // (nach dem Ablegen bleibt die Marke bis zum Umsortieren stehen)
  const onEnd = () => {
    if (!waiting) {
      unmark();
    }
  };
  const onLeave = ev => {
    if (!waiting && !tree.contains(ev.relatedTarget)) {
      unmark();
    }
  };
  // Thunderbirds Befehl zum Zurücksetzen (Kontextmenü des Kontos) hat die Plätze gelöscht: wieder die übliche Folge
  const onReset = () => {
    const kept = orderedServers().filter(key => {
      let server = null;
      try {
        server = MailServices.accounts.getIncomingServer(key);
      } catch {} // gewollt: Konto inzwischen gelöscht, sein Schlüssel fällt aus der Liste
      return server?.rootFolder?.descendants.some(f => f.userSortOrder != NONE &&
        (f.parent.isServer || (f.parent.parent?.isServer && /^\[(Gmail|Google Mail)\]$/.test(f.parent.name))));
    });
    // Thunderbird reiht die zurückgesetzten Zeilen nach der Beschriftung ein. Ordner derselben Aufgabe heißen hier gleich
    // (zwei Mal „Sent“) und blieben so in zufälliger Folge: wieder wie beim Aufbau nach dem Ordnernamen ordnen
    for (const key of orderedServers().filter(k => !kept.includes(k))) {
      sortRows(tree.querySelector(`:scope > li[data-mode="all"] > ul > li[data-server-key="${key}"]`));
    }
    Services.prefs.setStringPref(FOLDERS_ORDERED_PREF, kept.join(","));
    refresh();
  };
  const sortRows = account => {
    const { FolderUtils } = ChromeUtils.importESModule("resource:///modules/FolderUtils.sys.mjs");
    const name = row => lookup(row)?.abbreviatedName ?? "";
    for (const list of account?.querySelectorAll("ul") ?? []) {
      const rows = [...list.children];
      const sorted = rows.toSorted((a, b) => a.folderSortOrder - b.folderSortOrder ||
        FolderUtils.folderNameCollator.compare(name(a), name(b)));
      if (sorted.some((row, i) => row !== rows[i])) {
        list.append(...sorted);
      }
    }
  };
  const handlers = { dragstart: onStart, dragover: onOver, drop: onDrop };
  const shown = { dragstart: onStartShown, dragover: onOverShown, dragend: onEnd, dragleave: onLeave };
  for (const [type, fn] of Object.entries(handlers)) {
    tree.addEventListener(type, fn, true);
  }
  for (const [type, fn] of Object.entries(shown)) {
    tree.addEventListener(type, fn);
  }
  win.addEventListener("folder-sort-order-restored", onReset);
  return () => {
    for (const [type, fn] of Object.entries(handlers)) {
      tree.removeEventListener(type, fn, true);
    }
    for (const [type, fn] of Object.entries(shown)) {
      tree.removeEventListener(type, fn);
    }
    win.clearTimeout(waiting);
    unmark();
    win.removeEventListener("folder-sort-order-restored", onReset);
  };
}

// Zeilen der Ordnerliste in der gezeichneten Reihenfolge: Geschwister (folderSiblings) nach style.order (Ordner unter einem Konto werden
// nur per CSS umsortiert; bei den Konten steht nur „On My Mac“ per Stilregel hinter den anderen), bei Gleichstand wie im
// Dokument, Unterordner gleich unter ihrer Zeile. Thunderbirds rows
// folgt sonst der Reihenfolge im Dokument, die Pfeiltasten sprängen dann gegen das Bild
function folderDrawnOrder(root, rows) {
  const keep = new Set(rows);
  const out = [];
  // „On My Mac“ steht per Stilregel immer unter den Konten (implementation.js: order: 1)
  const rank = li => parseInt(li.style.order, 10) ||
    (li.dataset?.serverType == "none" && li.parentElement?.parentElement?.dataset?.mode == "all" ? 1 : 0);
  const walk = list => {
    // (gewählt bleibt auch der aufgelöste Zwischenordner erreichbar)
    out.push(...[...list.children].filter(li => li.hasAttribute?.("data-mc-flatten") && keep.delete(li)));
    folderSiblings(list)
      .map((li, i) => ({ li, i, o: rank(li) }))
      .sort((a, b) => a.o - b.o || a.i - b.i)
      .forEach(({ li }) => {
        if (keep.delete(li)) {
          out.push(li);
        }
        const sub = li.querySelector(":scope > ul, :scope > ol");
        if (sub) {
          walk(sub);
        }
      });
  };
  walk(root);
  return out.concat([...keep]); // was der Gang nicht fand, hinten an (nichts geht verloren)
}

// Pfeil rechts/links in der Ordnerliste gehen in Thunderbird nicht über rows: „zum Kind“ wählt das erste Kind im
// Dokument, „zur Zeile darüber“ die Elternzeile, auch wenn halo sie ausgeblendet hat (leerer Papierkorb unter
// „On My Mac“, aufgelöstes „[Gmail]“). rows = erreichbare Zeilen in gezeichneter Folge (tree.rows).
// Ergebnis: undefined = Thunderbird machen lassen; Zeile = diese wählen; null = nichts wählen (kein sichtbares Ziel)
function folderSideTarget(rows, selected, toChild) {
  const open = selected.classList.contains("children") && !selected.classList.contains("collapsed");
  if (toChild) {
    const first = open ? selected.querySelector("li") : null;
    if (!first) {
      return undefined;
    }
    // erste gezeichnete Unterzeile: rows folgt dem Bild, Unterzeilen stehen gleich unter ihrer Zeile
    const drawn = rows.find(r => r != selected && selected.contains(r)) || null;
    return drawn == first ? undefined : drawn;
  }
  const above = r => r.parentNode?.closest?.(".children:not(.unselectable)") || null;
  let parent = above(selected);
  if (open || !parent || rows.includes(parent)) {
    return undefined;
  }
  while (parent && !rows.includes(parent)) {
    parent = above(parent);
  }
  return parent;
}

// UxXrM: wo stehen „Send Later“ und „Starred“? Im Abschnitt „Favourites“ von Thunderbird, sind „Gruppierte Ordner“
// aus im eigenen Abschnitt oben, gibt es keine der beiden gar nicht (designer 25.12.2026)
function favouritePlace(hasSmart, anyScheduled, anyStarred) {
  return hasSmart ? "smart" : anyScheduled || anyStarred ? "own" : "none";
}

// „Outbox“ unter den Favoriten: sichtbar erst, wenn eine Mail länger als OUTBOX_STUCK_MS im Postausgang liegt, der Versand
// scheitert oder beim Start eine liegt, dann bis der Postausgang leer ist. state = Ergebnis des vorigen Blicks (null beim
// ersten nach dem Start), keys = Mails im Postausgang; wait = ms bis zum nächsten nötigen Blick (0 = keiner)
const OUTBOX_STUCK_MS = 10000;
function outboxStep(state, keys, now, failed = false) {
  const seen = new Map(keys.map(k => [k, state?.seen.get(k) ?? now]));
  const age = now - Math.min(now, ...seen.values());
  const shown = seen.size > 0 && (!state || failed || state.shown || age >= OUTBOX_STUCK_MS);
  return { seen, shown, wait: shown || !seen.size ? 0 : OUTBOX_STUCK_MS - age };
}

// Zahl der Ungelesenen für ein zugeklapptes Konto (root = oberster Ordner): alle Ordner samt Unterordnern, ohne
// Papierkorb und Junk (mit allem darunter) und ohne Suchordner, deren Mails schon in den echten Ordnern zählen.
// Thunderbirds eigene Summe (getNumUnread(true)) zählt Papierkorb und Junk mit.
// Bei Gmail liegt jede Mail eines Labels zusätzlich in „[Gmail]/All Mail“: dort gilt nicht die Summe, sondern die größte
// Zahl eines einzelnen Ordners. Das ist „All Mail“, außer es ist noch nicht abgeglichen (dann z. B. der Posteingang);
// ohne diesen Ordner (in Gmail für IMAP ausgeblendet) bleibt es bei der Summe
function accountUnread(root) {
  const { Trash, Junk, Virtual, Archive } = Ci.nsMsgFolderFlags;
  const counts = [];
  let allMail = false;
  const walk = parent => {
    for (const f of parent.subFolders) {
      if (f.getFlag(Trash) || f.getFlag(Junk) || f.getFlag(Virtual)) {
        continue;
      }
      counts.push(Math.max(0, f.getNumUnread(false)));
      allMail ||= f.getFlag(Archive) && /^\[(Gmail|Google Mail)\]$/.test(parent.name || "") &&
        /^imap:\/\/[^/]*@?imap\.(gmail|googlemail)\.com\//i.test(f.URI);
      walk(f);
    }
  };
  walk(root);
  return allMail ? Math.max(0, ...counts) : counts.reduce((sum, n) => sum + n, 0);
}

// Liste der eingeklappten Abschnitte nach dem Umschalten von `mode`: war er eingeklappt, fällt er heraus, sonst kommt er dazu
function collapsedModesToggled(collapsed, mode, wasCollapsed) {
  const zu = collapsed.filter(m => m != mode);
  if (!wasCollapsed) {
    zu.push(mode);
  }
  return zu;
}

// Popover des Warndreiecks (Zustand aus KontoStatus, kontostatus.js), gemeinsam für die Ordnerliste (about:3pane) und
// den Listenkopf bei ausgeblendeter Seitenleiste (Hauptfenster): je Dokument ein Popover, der Knopf trägt den
// Schlüssel des Kontos (data-server-key)
function kontoWarnName(key) {
  try {
    return MailServices.accounts.getIncomingServer(key)?.prettyName || "";
  } catch {
    return "";
  }
}

function kontoWarnAktion(win, what, key) {
  const top = win.browsingContext?.topChromeWindow || win;
  let server = null;
  try {
    server = key ? MailServices.accounts.getIncomingServer(key) : null;
  } catch {} // gewollt: Konto inzwischen gelöscht, dann nur die Knöpfe ohne Konto
  if (what == "online") {
    top?.MailOfflineMgr?.toggleOfflineStatus(); // Thunderbirds Weg: sendet dabei wartende Mails
  } else if (what == "nochmal" && KontoStatus.offline) {
    Services.io.offline = false;
    KontoStatus.offlineLesen();
  } else if (what == "nochmal" && server) {
    top?.GetMessagesForInboxOnServer?.(server);
  } else if (what == "einstellungen" && server) {
    top?.MsgAccountManager?.("am-server.xhtml", server); // wie Thunderbirds Klick bei Zertifikatsfehlern
  } else if (what == "details" && server) {
    const inbox = server.rootFolder?.getFolderWithFlags(Ci.nsMsgFolderFlags.Inbox);
    if (inbox) {
      ChromeUtils.importESModule("chrome://messenger/content/FolderCommands.mjs").FolderCommands.editFolder(inbox, "QuotaTab");
    }
  }
}

function kontoWarnFuellen(panel, btn) {
  const doc = panel.ownerDocument, win = doc.defaultView;
  const key = btn.dataset.serverKey;
  const inhalt = kontoWarnInhalt(KontoStatus.zustand(key), kontoWarnName(key));
  if (!inhalt) {
    panel.hidePopup();
    return;
  }
  const box = panel.querySelector(".mc-warn-box");
  const line = box.querySelector(".mc-warn-line"), detail = box.querySelector(".mc-warn-detail"), row = box.querySelector(".mc-warn-buttons");
  line.textContent = inhalt.zeile;
  detail.removeAttribute("data-l10n-id");
  detail.removeAttribute("data-l10n-args");
  detail.textContent = inhalt.text || "";
  if (inhalt.l10n) {
    win.MozXULElement?.insertFTLIfNeeded?.("messenger/certError.ftl");
    doc.l10n?.setAttributes(detail, inhalt.l10n.id, inhalt.l10n.args);
  }
  detail.hidden = !inhalt.text && !inhalt.l10n;
  const want = inhalt.knoepfe.join(",");
  if (row.dataset.knoepfe != want) {
    row.replaceChildren(...inhalt.knoepfe.map(what => {
      const b = doc.createElement("button");
      b.className = "mc-warn-button";
      b.type = "button";
      b.dataset.what = what;
      b.textContent = tr(KONTO_WARN_KNOEPFE[what]);
      return b;
    }));
    row.dataset.knoepfe = want;
  }
}

function kontoWarnPanel(doc) {
  let panel = doc.getElementById("mcWarnPanel");
  if (panel) {
    return panel;
  }
  panel = doc.createXULElement("panel");
  panel.id = "mcWarnPanel";
  panel.setAttribute("type", "arrow");
  panel.setAttribute("role", "dialog");
  const box = doc.createElement("div");
  box.className = "mc-warn-box";
  const line = doc.createElement("div");
  line.className = "mc-warn-line";
  line.id = "mcWarnLine";
  const detail = doc.createElement("div");
  detail.className = "mc-warn-detail";
  const row = doc.createElement("div");
  row.className = "mc-warn-buttons";
  box.append(line, detail, row);
  panel.append(box);
  panel.setAttribute("aria-labelledby", "mcWarnLine");
  (doc.querySelector("popupset") || doc.documentElement).append(panel);
  row.addEventListener("click", event => {
    const what = event.target.closest?.(".mc-warn-button")?.dataset.what;
    if (what) {
      const key = panel.__mcBtn?.dataset.serverKey;
      panel.hidePopup();
      try {
        kontoWarnAktion(doc.defaultView, what, key);
      } catch (e) {
        log("warn action error", what, e);
      }
    }
  });
  panel.addEventListener("keydown", event => {
    if (event.key == "Escape") {
      event.preventDefault();
      panel.hidePopup();
    }
  });
  // danach wieder die Stelle, von der es kam (Ordnerliste), wenn der Fokus im Popover stand oder per Taste geöffnet war
  panel.addEventListener("popuphidden", () => {
    if (panel.__mcByKey || panel.contains(doc.activeElement)) {
      panel.__mcZurueck?.();
    }
    panel.__mcByKey = false;
  });
  return panel;
}

// zurueck: Fokus danach (Ordnerliste) oder null (der Knopf behält ihn)
function kontoWarnOeffnen(btn, byKey, zurueck = null) {
  const panel = kontoWarnPanel(btn.ownerDocument);
  panel.__mcBtn = btn;
  panel.__mcByKey = byKey;
  panel.__mcZurueck = zurueck;
  kontoWarnFuellen(panel, btn);
  if (panel.state == "closed") {
    if (byKey) {
      // per Taste: Fokus auf den ersten Knopf, Tab geht durch die Knöpfe
      panel.addEventListener("popupshown", () => panel.querySelector(".mc-warn-button")?.focus(), { once: true });
    }
    panel.openPopup(btn, "after_end", 0, 0);
  }
  return panel;
}

class EnhancerMailliste {
  // Leertaste in der Mailliste wie Apple Mail (spaceAction, nextMailRow): ausgeblendete Leseansicht einblenden, je
  // Druck genau eine sichtbare Höhe blättern, am Ende die nächste Mail der Liste. In der Einfangphase vor Thunderbirds
  // Liste (die am Mac sonst die Auswahl umschaltet) und vor cmd_space; Umschalt+Leertaste, Eingabefelder und alles
  // außerhalb der Liste bleiben bei Thunderbird
  hookSpaceKey(win) {
    const soft = { pane: null, mail: null, target: 0, at: 0 };
    const smoothTo = (pane, mail, top) => {
      soft.pane = pane;
      soft.mail = mail;
      soft.target = top;
      soft.at = Date.now();
      pane.scrollTo({ top, behavior: "smooth" }); // flüssig wie Apple Mail (folgt der Systemeinstellung für sanftes Blättern)
    };
    const onKey = event => {
      if (event.key != " " || event.altKey || event.ctrlKey || event.metaKey || event.isComposing ||
          event.defaultPrevented || !event.target?.closest?.("#threadTree") || event.target.closest("thead, input, textarea")) {
        return;
      }
      const tree = win.threadTree, view = win.gDBView, i = tree?.selectedIndex ?? -1;
      const visible = !!win.paneLayout?.messagePaneVisible;
      const cards = visible ? this.spaceCards(win) : null;
      let single = false;
      let mail = null; // Zeile und Mail: das Fenster der Leseansicht bleibt beim Wechsel der Mail dasselbe
      try {
        mail = `${i} ${view?.getMsgHdrAt(i)?.messageId}`;
        // ein zugeklappter Faden zählt als eine Zeile mit mehreren Mails – mit Karten ist er eine Konversation
        single = !!view && i >= 0 && !!view.getMsgHdrAt(i) && (view.numSelected == 1 || (!!cards && view.selection.count == 1));
      } catch {
        // gewollt: markiert ist ein Gruppenkopf ohne Mail
      }
      const pane = cards ? cards.scroller : win.messageBrowser?.contentWindow?.getMessagePaneBrowser?.()?.contentWindow;
      // Karten noch im Aufbau: ihre Höhe steht noch nicht fest – nichts tun statt zu früh weiterzuspringen
      if (single && cards?.loading) {
        event.preventDefault();
        event.stopPropagation();
        return;
      }
      // läuft noch ein weiches Blättern (Druck innerhalb einer Sekunde), zählt dessen Ziel als Ausgangspunkt,
      // damit zwei schnelle Drücke genau zwei Höhen ergeben
      const now = Date.now();
      const pend = pane && soft.pane === pane && soft.mail === mail && now - soft.at < 1000 ? soft.target : null;
      const baseY = pend ?? (cards ? pane.scrollTop : pane?.scrollY) ?? 0;
      const height = (cards ? pane?.clientHeight : pane?.innerHeight) ?? 0;
      const maxY = (cards ? pane.scrollHeight - height : pane?.scrollMaxY) ?? 0;
      const action = spaceAction({ single, paneVisible: visible, scrollY: baseY, scrollMaxY: maxY, back: event.shiftKey });
      if (!action || (visible && !pane && action != "native")) {
        return; // Leseansicht in eigenem Prozess: Thunderbirds cmd_space
      }
      event.preventDefault();
      event.stopPropagation();
      if (action == "native") {
        win.top.goDoCommand("cmd_space", event); // mit dem Ereignis, damit Thunderbird die Umschalttaste sieht
      } else if (action == "back") {
        smoothTo(pane, mail, Math.max(0, baseY - height));
      } else if (action == "show") {
        win.top.goDoCommand("cmd_toggleMessagePane"); // wie F8, die markierte Mail erscheint
      } else if (action == "scroll") {
        smoothTo(pane, mail, Math.min(maxY, baseY + height));
      } else {
        // ausgeblendete Kopien derselben Mail (data-mc-dup) wie Gruppenköpfe überspringen
        const next = nextMailRow(view.rowCount, i, k => !(view.getFlagsAt(k) & 0x20000000) && !this.isDuplicateIndex(view, k));
        if (next >= 0) {
          tree.selectedIndex = next;
          tree.scrollToIndex?.(next);
        }
      }
    };
    win.addEventListener("keydown", onKey, true);
    this.addWinRestorer(win, () => win.removeEventListener("keydown", onKey, true));
  }

  // Karten der Konversation über der Leseansicht (ConversationCards): sie scrollen selbst, die Einzelmail darunter ist
  // verdeckt. loading: die Karten im Blickfeld sind noch nicht geladen und vermessen
  spaceCards(win) {
    const box = win.document.getElementById("messagePane")?.__mcConversation?.box;
    if (!box?.isConnected || box.classList.contains("mc-stack")) {
      return null;
    }
    const bottom = box.getBoundingClientRect().bottom;
    const loading = box.classList.contains("mc-conv-loading") ||
      [...box.querySelectorAll(".mc-conv-card")].some(c => !c.__mcFitted && c.getBoundingClientRect().top < bottom);
    return { scroller: box, loading };
  }

  // Leseansicht ohne gewählte Mail: mittig grau „No Message Selected“ (Text in
  // der Sprache der Oberfläche, gezeichnet vom Stilblatt) statt Thunderbirds
  // Startseite aus dem Netz. Die Startseite ist nur als Vorgabe aus (siehe
  // START_PAGE in startup); wer sie in den Einstellungen einschaltet oder über
  // Gehe zu > Startseite öffnet, sieht sie weiter. Hat Thunderbird sie vor dem
  // Start der Erweiterung schon geöffnet (erstes Fenster), hier wieder leeren.
  hookEmptyPane(win) {
    const pane = win.document.getElementById("messagePane");
    if (!pane) {
      return;
    }
    pane.setAttribute("data-mc-empty", tr("No Message Selected"));
    const web = pane.webBrowser;
    if (!web || web.hidden || Services.prefs.getBoolPref("mailnews.start_page.enabled", false)) {
      return;
    }
    let startHost = "", host = "";
    try {
      startHost = new URL(Services.urlFormatter.formatURLPref("mailnews.start_page.url")).host;
    } catch {
      // gewollt: keine gültige Adresse eingestellt
    }
    const spec = web.currentURI?.spec || "about:blank";
    try {
      host = new URL(spec).host;
    } catch {
      // gewollt: about:-Seite ohne Rechner
    }
    if ((spec == "about:blank" || (startHost && host == startHost)) && !win.gDBView?.numSelected) {
      pane.clearAll?.({ alwaysClearWebBrowser: true });
      log("start page cleared", { blank: spec == "about:blank" }); // ohne Adresse: sie kann eine eigene sein
    }
  }

  // Konversation (Leseansicht: about:3pane, eigenes Fenster: dessen about:message): Befehle der Tasten,
  // der Symbol- und Menüleiste und des Rechtsklick-Menüs wirken auf die umrandete Karte bzw. die unter
  // dem Zeiger. listHdrs: die Mails, auf die Thunderbird selbst wirken würde. Ergebnis: menuCard() und
  // hookController(commandController, answerCard(Befehl), restore) für Antworten und Weiterleiten.
  // opened (nur eigenes Fenster): die geöffnete Mail; ihr gelten die Befehle, solange keine Karte umrandet ist
  hookCardCommands(win, conv, { owner, listHdrs: ownHdrs, opened = null }) {
    const self = this;
    const CONV_CMDS = new Set([...ANSWER_CMDS, "cmd_editAsNew"]);
    // Löschen, Umschalt+Entf, Archivieren, Verschieben, Kopieren, Gelesen, Stern,
    // Schlagwörter, Spam, Speichern, Drucken, Öffnen und Regel anlegen wirken auf die umrandete Karte bzw. die Karte unter dem Rechtsklick, nicht
    // auf die Auswahl der Liste (die Karte kann aus „Gesendet“ stammen, der Faden
    // zugeklappt sein); Befehle ohne sicheren Weg für eine einzelne Karte sind dann
    // grau bzw. im Kontextmenü ausgeblendet – nie fällt ein Befehl auf die Liste
    // zurück. Ohne Kartenziel bleibt alles bei Thunderbird.
    const ctxPopup = win.document.getElementById("mailContext");
    const mailUtils = () => ChromeUtils.importESModule("resource:///modules/MailUtils.sys.mjs").MailUtils;
    const archiverClass = () => ChromeUtils.importESModule("resource:///modules/MessageArchiver.sys.mjs").MessageArchiver;
    conv.menuCard = null;
    conv.menuOpen = false;
    function menuCard() {
      return conv.cardsSelectable !== false && conv.menuOpen && conv.menuCard?.isConnected && !conv.menuCard.closest(".mc-stack") ? conv.menuCard : null;
    }
    // Stern-Knopf der Symbolleiste folgt der Wahl einer Karte (sonst zeigte er bis zur nächsten Änderung die Listen-Mail)
    conv.onRefresh = () => self.updateStarButton(win.browsingContext?.topChromeWindow);
    const TAG_KEYS = Array.from({ length: 9 }, (_, n) => `cmd_tag${n + 1}`);
    const CARD_DO = new Set(["cmd_deleteMessage", "cmd_shiftDeleteMessage", "cmd_archive", "cmd_moveMessage", "cmd_copyMessage",
      "cmd_moveToFolderAgain", "cmd_markAsRead", "cmd_markAsUnread", "cmd_toggleRead", "cmd_markAsFlagged",
      "cmd_tag", ...TAG_KEYS, "cmd_addTag", "cmd_removeTags", "cmd_toggleTag", "cmd_markAsJunk", "cmd_markAsNotJunk",
      "cmd_saveAsFile", "cmd_print", "cmd_openMessage", "cmd_createFilterFromMenu", "cmd_editDraftMsg"]);
    // Befehle zum ganzen Faden bzw. Ordner: für eine einzelne Karte gibt es sie nicht
    const CARD_OFF = new Set(["cmd_recalculateJunkScore", "cmd_killThread", "cmd_killSubthread", "cmd_watchThread",
      "cmd_openConversation", "cmd_applyFiltersToSelection", "cmd_copyDecryptedTo", "cmd_cancel", "cmd_newMsgFromTemplate",
      "cmd_editTemplateMsg", "cmd_markThreadAsRead", "cmd_downloadSelected"]);
    // nach dem Löschen usw. der umrandeten Karte tun diese nichts bis zur nächsten Wahl
    const CARD_GONE = new Set(["cmd_deleteMessage", "cmd_shiftDeleteMessage", "cmd_archive", "cmd_moveMessage", "cmd_moveToFolderAgain",
      "cmd_markAsJunk", "cmd_markAsNotJunk"]);
    // Rechtsklick-Menü galt einer Karte, die bei offenem Menü verschwunden ist oder deren Mail gelöscht wurde
    // (cardsGone lässt die Karte stehen und merkt es nur)
    const menuGoneNow = () => !!(conv.menuOpen && conv.menuCard && (!conv.menuCard.isConnected || conv.menuCard.__mcGone));
    // Lesebefehle, die ohne Kartenziel an Thunderbird gehen (Liste, Faden, Ordner)
    const READ_CMDS = new Set(["cmd_markAsRead", "cmd_toggleRead", "cmd_markThreadAsRead", "cmd_markReadByDate", "cmd_markAllRead"]);
    // Eigenes Fenster ohne Rahmen (nach Esc): nur die geöffnete Mail. Liegt der Fokus noch in einer anderen Karte,
    // führt das Fenster den Befehl aus; ist die geöffnete Mail weg oder zeigt das Fenster eine andere, tut er nichts.
    // Leseansicht ohne Rahmen: die Auswahl der Liste, auch wenn der Fokus noch in einer anderen Karte liegt (Löschen und
    // Archivieren reicht Thunderbirds Karte selbst an die Liste weiter, Spam, Stern und Schlagwort nicht)
    const openedTarget = (command, view) => {
      if (conv.menuOpen || win.mailContextMenu?.selectionIsOverridden) {
        return null;
      }
      if (!opened) {
        if (!view || conv.box.classList.contains("mc-stack")) {
          return null;
        }
        let hdrs = [];
        try {
          hdrs = ownHdrs();
        } catch {} // gewollt: ohne Ansicht keine gewählten Mails
        return hdrs.length == 1 && sameMail(view.gMessage, hdrs[0]) ? null : "liste";
      }
      const hdr = opened();
      if (!hdr?.folder) {
        return null;
      }
      const shown = sameMail(win.gMessage, hdr);
      if (!view) {
        return shown || !CARD_GONE.has(command) ? null : "gesperrt";
      }
      if (sameMail(view.gMessage, hdr)) {
        return null;
      }
      const card = [...conv.box.querySelectorAll(".mc-conv-card")].find(c => sameMail(c.__mcHdr, hdr));
      return shown && card && !card.__mcGone ? "liste" : "gesperrt";
    };
    // view: Mailansicht, deren Verteiler den Befehl bekam (Fokus in einer Karte). Ergebnis wie cardCommandTarget, dazu
    // „liste“: Ziel ist die Mail der Liste bzw. des Fensters, view zeigt aber eine andere
    const cardTarget = (command, view = null) => {
      if (!CARD_DO.has(command) && !CARD_OFF.has(command)) {
        return null;
      }
      const box = conv.box;
      // Rechtsklick-Menü galt einer Karte, die bei offenem Menü verschwunden ist: kein Befehl tut etwas
      // (auch wenn die ganze Konversation weg ist), sonst träfe er die Auswahl der Liste
      const menuGone = menuGoneNow();
      if (!box?.isConnected && !menuGone) {
        return null;
      }
      const selectedCard = box?.isConnected ? box.querySelector(".mc-conv-card.mc-selected") : null, onCard = menuCard();
      // (häufigster Fall ohne Rahmen: die Auswahl der Liste gar nicht erst abfragen)
      if (!selectedCard && !onCard && !conv.gesperrt && !menuGone) {
        return openedTarget(command, view);
      }
      let listHdrs = [];
      try {
        listHdrs = ownHdrs();
      } catch {} // gewollt: ohne Ansicht keine gewählten Mails
      const pick = hdrs => cardCommandTarget({
        stack: !!box?.classList.contains("mc-stack"),
        menuOpen: conv.menuOpen,
        menuCard: onCard,
        menuGone,
        overridden: !!win.mailContextMenu?.selectionIsOverridden,
        selectedCard,
        gesperrt: !!conv.gesperrt,
        listHdrs: hdrs,
      });
      const t = pick(listHdrs);
      // (ohne die Mails der Liste nennt pick die Karte selbst)
      if (!t && view && listHdrs.length == 1 && !sameMail(view.gMessage, listHdrs[0]) && pick([])) {
        return "liste";
      }
      return t == "gesperrt" && !CARD_GONE.has(command) && !menuGone ? openedTarget(command, view) : t;
    };
    const lastTarget = () => {
      try {
        const uri = Services.prefs.getStringPref("mail.last_msg_movecopy_target_uri", "");
        return uri ? mailUtils().getExistingFolder(uri) : null;
      } catch {
        return null; // gewollt: kein letzter Zielordner
      }
    };
    const isJunk = hdr => hdr.getStringProperty("junkscore") == String(Ci.nsIJunkMailPlugin.IS_SPAM_SCORE);
    const cardWindow = card => card.querySelector(".mc-conv-browser")?.contentWindow || null;
    const keywords = hdr => hdr.getStringProperty("keywords").split(" ").filter(Boolean);
    const setTag = (hdr, key, on) => {
      hdr.folder[on ? "addKeywordsToMessages" : "removeKeywordsFromMessages"]([hdr], key);
    };
    // Spam bzw. kein Spam wie Thunderbird: Einstufung setzen, den Filter lernen lassen und die Mail nach den
    // Einstellungen des Kontos verschieben bzw. löschen. Ergebnis: ob sie ihren Ordner verlässt
    const setJunk = (hdr, junk, msgWindow) => {
      const f = hdr.folder, plugin = Ci.nsIJunkMailPlugin;
      const old = hdr.getStringProperty("junkscore");
      const db = f.msgDatabase;
      db.setStringProperty(hdr.messageKey, "junkscore", String(junk ? plugin.IS_SPAM_SCORE : plugin.IS_HAM_SCORE));
      db.setStringProperty(hdr.messageKey, "junkscoreorigin", "user");
      try {
        const filter = Cc["@mozilla.org/messenger/filter-plugin;1?name=bayesianfilter"].getService(plugin);
        const was = old === "" ? plugin.UNCLASSIFIED : old == String(plugin.IS_SPAM_SCORE) ? plugin.JUNK : plugin.GOOD;
        filter.setMessageClassification(f.getUriForMsg(hdr), was, junk ? plugin.JUNK : plugin.GOOD, msgWindow, null);
      } catch (e) {
        log("card junk training error", e);
      }
      const inJunk = f.isSpecialFolder(Ci.nsMsgFolderFlags.Junk, true);
      const settings = f.server.spamSettings;
      let dest = null;
      if (junk && !inJunk && settings?.manualMark && f.canDeleteMessages) {
        if (settings.manualMarkMode == Ci.nsISpamSettings.MANUAL_MARK_MODE_DELETE) {
          // im Papierkorb wäre das endgültig: dort nur einstufen, wie Thunderbird (DetermineActionsForJunkChange)
          if (f.isSpecialFolder(Ci.nsMsgFolderFlags.Trash, true)) {
            return false;
          }
          f.deleteMessages([hdr], userAction(null), false, false, null, true);
          return true;
        }
        dest = settings.spamFolderURI ? mailUtils().getExistingFolder(settings.spamFolderURI) : null;
      } else if (!junk && inJunk) {
        dest = f.server.rootFolder.getFolderWithFlags(Ci.nsMsgFolderFlags.Inbox);
      }
      if (!dest || dest == f) {
        return false;
      }
      try {
        MailServices.copy.copyMessages(f, [hdr], dest, true, null, true, true);
      } catch {
        MailServices.copy.copyMessages(f, [hdr], dest, true, null, msgWindow, true);
      }
      return true;
    };
    const cardEnabled = (command, t) => {
      if (t == "gesperrt" || CARD_OFF.has(command)) {
        return false;
      }
      const hdr = t.__mcHdr, f = hdr.folder;
      if (CARD_GONE.has(command) && conv.archiving.has(mailKey(hdr))) {
        return false;
      }
      switch (command) {
        case "cmd_deleteMessage":
        case "cmd_shiftDeleteMessage":
        case "cmd_moveMessage":
          return !!f.canDeleteMessages;
        case "cmd_archive":
          try {
            return archiverClass().canArchive([hdr], true);
          } catch {
            return false;
          }
        case "cmd_moveToFolderAgain": {
          const dest = lastTarget();
          return !!dest && dest != f && (!Services.prefs.getBoolPref("mail.last_msg_movecopy_was_move", true) || !!f.canDeleteMessages);
        }
        case "cmd_markAsRead":
          return !hdr.isRead;
        case "cmd_markAsUnread":
          return hdr.isRead;
        case "cmd_markAsJunk":
          return !isJunk(hdr);
        case "cmd_markAsNotJunk":
          return isJunk(hdr);
        case "cmd_createFilterFromMenu":
          return !!f.server.canHaveFilters;
        case "cmd_editDraftMsg":
          return isDraft(hdr);
        case "cmd_print":
          return !!cardWindow(t);
      }
      return true;
    };
    const mailKey = hdr => `${hdr.folder.URI}#${hdr.messageKey}`;
    const refreshCommands = () => {
      conv.refreshToolbar();
      win.top?.goUpdateCommand?.("cmd_delete");
    };
    // Karte weg: Rahmen weg, kein Sprung auf die Nachbarkarte; bis zur nächsten Wahl wirken Löschen, Archivieren,
    // Verschieben und Spam auf nichts (Vorgabe designer)
    const dropCard = t => {
      if (t.isConnected && t.classList.contains("mc-selected")) {
        conv.gesperrt = true;
      }
      const box = t.parentNode;
      t.remove();
      if (box) {
        updateConversationCount(box);
      }
    };
    // Meldung wie Thunderbird; bis 162 fehlen dort die Fluent-Texte, dann eigene mit gleichem Wortlaut
    const archiveError = async (error, fluent) => {
      const id = archiveErrorId(error?.result, Cr.NS_MSG_ERROR_FOLDER_MISSING);
      let title, text;
      if (fluent) {
        try {
          [title, text] = await win.document.l10n.formatValues(["archive-message-error-title", id]);
        } catch {} // gewollt: ohne die Texte gelten die eigenen
      }
      // (nicht blockierend: ein Dialog mitten in diesem Ablauf hielte ihn samt allem, was darauf wartet, an)
      const owner = win.closed ? Services.wm.getMostRecentWindow("mail:3pane") : win;
      Services.prompt.asyncAlert(owner.browsingContext.top, Services.prompt.MODAL_TYPE_WINDOW, title || tr("Archive message error"),
        text || tr(id == "archive-folder-missing"
          ? "The archives folder for this identity could not be found. Select a different folder and try again."
          : "The selected messages could not be archived."));
    };
    // die Konversation kann inzwischen neu gebaut sein: dann gilt die neue Karte derselben Mail
    const cardOf = (t, key) => t.isConnected ? t : [...(conv.box?.isConnected ? conv.box.querySelectorAll(".mc-conv-card") : [])]
      .find(c => c.__mcHdr?.folder && mailKey(c.__mcHdr) == key);
    const OPEN = Symbol("offen"); // Verschieben ohne Rückruf des Kopierdiensts: weder gelungen noch gescheitert
    // Die Karte geht erst, wenn das Archivieren oder Verschieben gelungen ist. Solange sie steht, tun Löschen usw. auf
    // ihr nichts; die Sperre fängt ein Entf ab, falls die Konversation inzwischen neu gebaut wurde (nie die Auswahl der
    // Liste). Scheitert das Verschieben, meldet es Thunderbird selbst
    const awaitArchive = async (t, hdr, result, fluent, command = "cmd_archive") => {
      const key = mailKey(hdr);
      const locked = !conv.gesperrt && t.classList.contains("mc-selected");
      conv.archiving.add(key);
      if (locked) {
        conv.gesperrt = true;
      }
      refreshCommands();
      let error = null, open = false;
      try {
        open = await result === OPEN;
      } catch (e) {
        error = e || new Error("Archive failed");
        log("card command error", command, e);
      }
      conv.archiving.delete(key);
      const card = cardOf(t, key);
      if (!error && !open) {
        dropCard(card || t);
      } else if (locked && card?.classList.contains("mc-selected")) {
        conv.gesperrt = false;
      }
      // (Tab oder Fenster inzwischen zu: die Meldung kommt trotzdem)
      if (!win.closed) {
        refreshCommands();
      }
      if (error && command == "cmd_archive") {
        await archiveError(error, fluent);
      }
    };
    const cardRun = (command, t, args) => {
      if (!cardEnabled(command, t)) {
        return;
      }
      const hdr = t.__mcHdr, f = hdr.folder;
      const msgWindow = win.top?.msgWindow || null;
      // Ergebnis beim Verschieben: Promise, das der Rückruf des Kopierdiensts entscheidet (der Server kann noch
      // ablehnen). Bleibt er eine Minute aus, ist die Karte wieder bedienbar; ein später Erfolg nimmt sie noch weg
      const copy = (dest, isMove) => {
        if (!(dest instanceof Ci.nsIMsgFolder) || dest == f) {
          return null;
        }
        let listener = null, result = null;
        if (isMove) {
          const key = mailKey(hdr);
          result = new Promise((resolve, reject) => {
            let late = false;
            const timer = setTimeout(() => {
              late = true;
              log("card move timeout", dest.URI);
              resolve(OPEN);
            }, 60 * 1000);
            listener = {
              QueryInterface: ChromeUtils.generateQI(["nsIMsgCopyServiceListener"]),
              onStartCopy() {},
              onProgress() {},
              setMessageKey() {},
              getMessageId() {
                return null;
              },
              onStopCopy(status) {
                clearTimeout(timer);
                if (!Components.isSuccessCode(status)) {
                  reject(new Error(`Move failed: ${status}`));
                  return;
                }
                resolve();
                const card = late && cardOf(t, key);
                if (card) {
                  dropCard(card);
                  refreshCommands();
                }
              },
            };
          });
        }
        try {
          MailServices.copy.copyMessages(f, [hdr], dest, isMove, listener, true, true);
        } catch {
          // ältere Fassung: msgWindow statt „interactive“
          MailServices.copy.copyMessages(f, [hdr], dest, isMove, listener, msgWindow, true);
        }
        Services.prefs.setStringPref("mail.last_msg_movecopy_target_uri", dest.URI);
        Services.prefs.setBoolPref("mail.last_msg_movecopy_was_move", isMove);
        return result;
      };
      let gone = false, moving = null;
      try {
        switch (command) {
          case "cmd_deleteMessage":
          case "cmd_shiftDeleteMessage": {
            const shift = command == "cmd_shiftDeleteMessage";
            // Rückfrage wie Thunderbird, aber für genau diese eine Mail
            if (!mailUtils().confirmDelete(shift, { numSelected: 1, selection: { count: 1 }, hdrForFirstSelectedMessage: hdr }, f)) {
              return;
            }
            f.deleteMessages([hdr], userAction(msgWindow), shift, false, null, !shift);
            gone = true;
            break;
          }
          case "cmd_archive": {
            const Archiver = archiverClass();
            const archiver = new Archiver();
            // ältere Fassung (ESR): msgWindow, sonst gäbe es dort kein Rückgängig
            archiver.interactive = true;
            archiver.msgWindow = msgWindow;
            const fluent = !("oncomplete" in archiver);
            const result = archiveResult(archiver, [hdr]);
            if (!result) {
              gone = true;
              break;
            }
            awaitArchive(t, hdr, result, fluent).catch(e => log("card command error", command, e));
            return;
          }
          case "cmd_moveMessage":
          case "cmd_copyMessage":
            moving = copy(args[0], command == "cmd_moveMessage");
            break;
          case "cmd_moveToFolderAgain":
            moving = copy(lastTarget(), Services.prefs.getBoolPref("mail.last_msg_movecopy_was_move", true));
            break;
          case "cmd_markAsRead":
          case "cmd_markAsUnread":
          case "cmd_toggleRead":
            // sonst setzte der Lesezeitgeber der Karte die Mail gleich wieder auf gelesen
            win.commandController?._clearReadTimer?.();
            cardWindow(t)?.commandController?._clearReadTimer?.();
            {
              const read = command == "cmd_toggleRead" ? !hdr.isRead : command == "cmd_markAsRead";
              // von Hand auf ungelesen: das Blättern liest die Karte danach nie wieder (unterhaltung.js, markSeen)
              if (!read) {
                t.__mcSeen = true;
              }
              // von Hand gesetzt gilt: das Sicherheitsnetz beim Laden (unterhaltung.js, MsgLoaded) nimmt es nicht zurück
              t.__mcWasUnread = false;
              f.markMessagesRead([hdr], read);
            }
            break;
          case "cmd_markAsFlagged":
            f.markMessagesFlagged([hdr], !hdr.isFlagged);
            break;
          case "cmd_tag":
            return;
          case "cmd_addTag":
            win.top.openDialog("chrome://messenger/content/newTagDialog.xhtml", "", "chrome,titlebar,modal,centerscreen", {
              result: "",
              okCallback: (name, color) => {
                MailServices.tags.addTag(name, color, "");
                const key = MailServices.tags.getKeyForTag(name);
                ChromeUtils.importESModule("resource:///modules/TagUtils.sys.mjs").TagUtils.addTagToAllDocumentSheets(key, color);
                setTag(hdr, key, true);
                return true;
              },
            });
            break;
          case "cmd_removeTags": {
            const known = new Set(MailServices.tags.getAllTags().map(x => x.key));
            const keys = keywords(hdr).filter(k => known.has(k));
            if (keys.length) {
              setTag(hdr, keys.join(" "), false);
            }
            break;
          }
          case "cmd_toggleTag": {
            // nach dem Stand der Karte, nicht nach dem Häkchen (das Menü der Menüleiste zeigt die Listenmail)
            const key = args[0]?.target?.value || args[0]?.target?.getAttribute?.("value");
            if (key) {
              setTag(hdr, key, !keywords(hdr).includes(key));
            }
            break;
          }
          case "cmd_markAsJunk":
          case "cmd_markAsNotJunk": {
            const junk = command == "cmd_markAsJunk";
            if (junk && Services.prefs.getBoolPref("mailnews.ui.junk.manualMarkAsJunkMarksRead", true)) {
              cardWindow(t)?.commandController?._clearReadTimer?.();
              f.markMessagesRead([hdr], true);
            }
            gone = setJunk(hdr, junk, msgWindow);
            break;
          }
          case "cmd_saveAsFile":
            win.top.SaveAsFile([f.getUriForMsg(hdr)]);
            break;
          case "cmd_print":
            win.top.PrintUtils.startPrintWindow(cardWindow(t).getMessagePaneBrowser().browsingContext, {});
            break;
          case "cmd_openMessage":
            mailUtils().displayMessages([hdr], null, win.top.document.getElementById("tabmail"));
            break;
          case "cmd_createFilterFromMenu":
            win.top.MsgFilters(MailServices.headerParser.parseDecodedHeader(hdr.mime2DecodedAuthor || hdr.author)[0]?.email || "", f);
            break;
          case "cmd_editDraftMsg":
            win.top.ComposeMessage(Ci.nsIMsgCompType.Draft, Ci.nsIMsgCompFormat.Default, f, [f.getUriForMsg(hdr)]);
            break;
          default: {
            const key = TAG_KEYS.includes(command) && MailServices.tags.getAllTags()[TAG_KEYS.indexOf(command)]?.key;
            if (key) {
              setTag(hdr, key, !keywords(hdr).includes(key));
            }
          }
        }
      } catch (e) {
        log("card command error", command, e);
        return;
      }
      if (moving) {
        awaitArchive(t, hdr, moving, false, command).catch(e => log("card command error", command, e));
        return;
      }
      if (gone) {
        dropCard(t);
      }
      refreshCommands();
    };
    if (ctxPopup && !ctxPopup.__mcCardMenu) {
      ctxPopup.__mcCardMenu = true;
      const openMenu = win.openContextMenu;
      // Rechtsklick in eine Karte: Thunderbird öffnet das Menü der Liste – die
      // Karte unter dem Zeiger merken (nicht im Stapel)
      if (typeof openMenu == "function") {
        win.openContextMenu = function (message, browser, ...rest) {
          let card = null;
          try {
            card = [...(conv.box?.isConnected ? conv.box.querySelectorAll(".mc-conv-card") : [])]
              .find(c => browser && c.querySelector(".mc-conv-browser")?.contentDocument?.getElementById("messagepane") == browser) || null;
          } catch {} // gewollt: keine Karte
          conv.menuCard = card && !card.closest(".mc-stack") ? card : null;
          const opened = openMenu.call(this, message, browser, ...rest);
          if (!opened) {
            conv.menuCard = null;
          }
          return opened;
        };
      }
      // vor Thunderbirds Aufbau des Menüs (Fangphase), nur das Menü selbst
      const onShowing = e => {
        if (e.target == ctxPopup) {
          conv.menuOpen = true;
        }
      };
      // Schlagwort-Menüs (Kontextmenü, Menüleiste, Symbolleiste) zeigen die Häkchen der Listenmail:
      // gilt eine Karte, deren Stand setzen
      const syncTags = popup => {
        const t = cardTarget("cmd_toggleTag");
        if (!t || t == "gesperrt") {
          return;
        }
        const keys = keywords(t.__mcHdr);
        const colors = new Map(MailServices.tags.getAllTags().map(x => [x.key, x.color]));
        for (const item of popup.querySelectorAll(":scope > menuitem[value]")) {
          const key = item.getAttribute("value");
          if (colors.has(key)) {
            item.toggleAttribute("checked", keys.includes(key));
            if (item.classList.contains("mc-tag-item")) {
              item.setAttribute("image", TagMenus.icon(colors.get(key), keys.includes(key), popup.ownerDocument.defaultView));
            }
          }
        }
        TagMenus.placeIcons(popup);
      };
      // (das Menü der Menüleiste hört jede Mailansicht im Hauptfenster: nur die des vorderen Tabs richtet es)
      const onTagMenu = e => {
        if (frontMailView(win) && e.target.querySelector?.(":scope > menuitem.mc-tag-item")) {
          syncTags(e.target);
        }
      };
      win.addEventListener("popupshowing", onTagMenu);
      // (das Hauptfenster überlebt den Tab: ohne Abmelden hielte es ihn nach dem Schließen im Speicher)
      const top = win.top;
      const offTop = () => top?.removeEventListener("popupshowing", onTagMenu);
      if (top && top != win) {
        top.addEventListener("popupshowing", onTagMenu);
        win.addEventListener("unload", offTop, { once: true });
      }
      // nach Thunderbirds Aufbau: Punkte ohne Befehl, die an der Liste hängen, für eine Kartenmail ausblenden
      const onShown = e => {
        const t = e.target == ctxPopup && cardTarget("cmd_deleteMessage");
        if (!t || t == "gesperrt") {
          return;
        }
        const d = win.document;
        for (const id of ["mailContext-openNewTab", "mailContext-openNewWindow", "mailContext-openContainingFolder",
          "mailContext-calendar-convert-menu", "mailContext-copyMessageLink", "mailContext-copyNewsLink",
          "mailContext-decryptToFolder", "mcRemindMenu"]) {
          const el = d.getElementById(id);
          if (el) {
            el.hidden = true;
          }
        }
        // Häkchen und Punkte nach dem Stand der Karte, nicht der Listenmail
        const hdr = t.__mcHdr;
        const show = (id, on) => {
          const el = d.getElementById(id);
          if (el) {
            el.hidden = !on;
          }
        };
        // (Gelesen/Ungelesen, Spam und den Text „Star“ setzt danach oberflaeche.js, siehe __mcCardHdr)
        show("navContext-markAsJunk", !isJunk(hdr));
        show("navContext-markAsNotJunk", isJunk(hdr));
        d.getElementById("mailContext-markFlagged")?.toggleAttribute("checked", hdr.isFlagged);
        show("mailContext-tags", true);
        const tags = d.getElementById("mailContext-tagpopup");
        if (tags) {
          syncTags(tags);
        }
        const del = d.getElementById("navContext-delete");
        if (del?.dataset.imapDeleted != "true") {
          d.l10n?.setAttributes(del, "mail-context-messages-delete", { count: 1 });
        }
        const move = d.getElementById("mailContext-moveMenu"), copyMenu = d.getElementById("mailContext-copyMenu");
        if (move) {
          move.hidden = !t.__mcHdr.folder.canDeleteMessages;
        }
        if (copyMenu) {
          copyMenu.hidden = false;
        }
      };
      // der Befehl kommt vor dem Schließen (darauf verlässt sich Thunderbird selbst)
      const onHidden = e => {
        if (e.target == ctxPopup) {
          conv.menuOpen = false;
          conv.menuCard = null;
        }
      };
      ctxPopup.__mcCardHdr = () => {
        const t = cardTarget("cmd_deleteMessage");
        return t && t != "gesperrt" ? t.__mcHdr : null;
      };
      win.addEventListener("popupshowing", onShowing, true);
      ctxPopup.addEventListener("popupshowing", onShown);
      ctxPopup.addEventListener("popuphidden", onHidden);
      this.addWinRestorer(owner, () => {
        if (typeof openMenu == "function") {
          win.openContextMenu = openMenu;
        }
        win.removeEventListener("popupshowing", onShowing, true);
        win.removeEventListener("popupshowing", onTagMenu);
        win.removeEventListener("unload", offTop);
        offTop();
        ctxPopup.removeEventListener("popupshowing", onShown);
        ctxPopup.removeEventListener("popuphidden", onHidden);
        delete ctxPopup.__mcCardMenu;
        delete ctxPopup.__mcCardHdr;
      });
    }
    // Ergebnis: steht die Umleitung an diesem Verteiler? (ohne sie keine Kartenwahl). Kennzeichen je Aufruf von
    // hookCardCommands: ein fremdes (stehen geblieben nach fehlgeschlagenem Abschalten vor einem Update) gehört
    // zu toten Karten und gilt nicht als Umleitung
    const mark = {};
    // view: bei einer Mailansicht unter bzw. in den Karten deren Fenster
    const hookController = (cc, answerCard, restore = true, view = null) => {
      if (!commandRedirectReady(cc)) {
        return false;
      }
      if (cc.__mcConv === mark) {
        return true;
      }
      if (cc.__mcConv) {
        log("conversation: foreign command redirect, cards not selectable");
        return false;
      }
      const isOn = cc.isCommandEnabled, doIt = cc.doCommand;
      // läuft gerade ein Befehl einer Zeile der Liste (Thunderbird fragt dabei selbst isCommandEnabled)
      let listRow = false;
      cc.__mcConv = mark;
      cc.isCommandEnabled = function (command, ...rest) {
        if (listRow) {
          return isOn.call(this, command, ...rest);
        }
        const t = cardTarget(command, view);
        if (t == "liste") {
          return win.commandController.isCommandEnabled(command, ...rest);
        }
        if (t) {
          return cardEnabled(command, t);
        }
        // Antworten und Weiterleiten: Karte des Menüs ist weg, also grau (sonst gälte die neueste Karte)
        if (CONV_CMDS.has(command) && menuGoneNow()) {
          return false;
        }
        // Antworten und Weiterleiten nie auf einen Entwurf
        const card = CONV_CMDS.has(command) && answerCard(command);
        if (!card) {
          return isOn.call(this, command, ...rest);
        }
        if (ANSWER_CMDS.has(command) && isDraft(card.__mcHdr)) {
          return false;
        }
        const fits = answerFits(command, card);
        return fits ?? command != "cmd_replyGroup";
      };
      cc.doCommand = function (command, ...rest) {
        // Doppelklick und Eingabetaste in der Liste öffnen bzw. bearbeiten die Zeile (auch einen Entwurf), nie
        // die umrandete Karte: sonst würde ein anderer Entwurf bearbeitet und gesendet
        if (listRowCommand(command, rest[0]?.target)) {
          listRow = true;
          try {
            return doIt.call(this, command, ...rest);
          } finally {
            listRow = false;
          }
        }
        const t = cardTarget(command, view);
        // umrandet ist die Mail der Liste bzw. des Fensters, der Fokus liegt in einer anderen Karte: deren eigener
        // Befehl löschte bzw. archivierte die falsche Mail
        if (t == "liste") {
          return win.commandController.doCommand(command, ...rest);
        }
        if (t) {
          return cardRun(command, t, rest);
        }
        if (CONV_CMDS.has(command) && menuGoneNow()) {
          return undefined; // Karte des Menüs ist weg: nichts tun
        }
        const card = CONV_CMDS.has(command) && answerCard(command);
        if (card) {
          return answerFits(command, card) === false ? undefined : self.cardAction({}, card, command, rest[0]);
        }
        return READ_CMDS.has(command) && conv.userReads ? conv.userReads(() => doIt.call(this, command, ...rest)) : doIt.call(this, command, ...rest);
      };
      if (restore) {
        this.addWinRestorer(owner, () => {
          cc.isCommandEnabled = isOn;
          cc.doCommand = doIt;
          delete cc.__mcConv;
        });
      }
      return true;
    };
    return { menuCard, hookController };
  }

  // Leseansicht: ganze Konversation als Karten (ConversationCards) über
  // Thunderbirds Anzeige von Einzelmail bzw. Faden-Zusammenfassung
  hookConversation(win) {
    const self = this;
    const pane = win.document.getElementById("messagePane");
    if (!pane || pane.__mcConv === HOOK_OWNER || typeof pane.displayMessage != "function") {
      return;
    }
    // (Reste einer älteren Fassung entfernen)
    win.document.getElementById("mcConversation")?.remove();
    pane.__mcConversation?.hide();
    delete pane.displayMessage;
    delete pane.displayMessages;
    delete pane.clearAll;
    delete pane.displayWebPage;
    pane.__mcConv = HOOK_OWNER;
    const conv = new ConversationCards(win, pane);
    pane.__mcConversation = conv;
    const unhookArrivals = this.hookConversationArrivals(win, conv);
    // zugeklappter Faden: Thunderbird graut Antworten und Weiterleiten aus
    // bzw. blendet sie im Kontextmenü aus (mehrere Mails gewählt) – wie Apple
    // Mail wirken sie auf die neueste bzw. gewählte Mail der Konversation; ebenso
    // bei einer einzelnen gewählten Mail, deren Konversation als Karten steht
    // (keine Karte gewählt: die neueste, nicht die ältere Mail aus der Liste)
    const cc = win.commandController;
    let menuCard = () => null;
    const target = () => {
      const view = win.gDBView;
      let hdrs = [];
      try {
        hdrs = [...(view?.getSelectedMsgHdrs() || [])];
      } catch {} // gewollt: ohne Ansicht keine gewählten Mails
      return threadCommandTarget({
        count: view?.selection?.count ?? 0,
        numSelected: view?.numSelected ?? 0,
        overridden: !!win.mailContextMenu?.selectionIsOverridden,
        card: menuCard() || conv.threadTarget(),
        hdrs,
      });
    };
    // „Antwort an Liste“: die umrandete Karte; ohne Rahmen nur beim zugeklappten Faden die neueste. Ein Kontextmenü
    // der Liste auf einer nicht gewählten Zeile bleibt bei Thunderbird
    const listTarget = () => menuCard() || (win.mailContextMenu?.selectionIsOverridden ? null
      : conv.thread || conv.copies || conv.box?.querySelector(".mc-conv-card.mc-selected") ? conv.threadTarget() : null);
    // Befehle und Rechtsklick-Menü auf die Karten lenken; Antworten und Weiterleiten auf die
    // angeklickte bzw. neueste Karte
    const cards = this.hookCardCommands(win, conv, {
      owner: win,
      listHdrs: () => [...(win.gDBView?.getSelectedMsgHdrs() || [])],
    });
    menuCard = cards.menuCard;
    // ohne Umleitung keine Kartenwahl (Rahmen, Kontextmenü-Ziel): sonst träfe ein Befehl still die
    // Auswahl der Liste statt der umrandeten Karte. Maßgeblich ist der Verteiler der Mailansicht (Tasten,
    // Symbol- und Menüleiste), nicht die der Karten bzw. der Ansicht darunter
    conv.cardsSelectable = cards.hookController(cc, command => command == "cmd_replylist" ? listTarget() : target());
    if (!conv.cardsSelectable) {
      log("conversation: no command redirect, cards not selectable");
    }
    // Liegt der Fokus in einer Mailansicht (Thunderbirds Ansicht unter den Karten
    // oder eine Karte, nach Klick hinein), nimmt die Toolbar deren eigene
    // Befehle: sie antworteten auf die in der Liste gewählte Mail. Auch dort
    // auf die angeklickte bzw. neueste Karte lenken (Board Qywmk)
    // (Karten verschwinden samt Mailansicht: nur Thunderbirds eigene Ansicht bekommt einen Restorer)
    const hookMessageWindow = (cw, restore = true) => cards.hookController(cw?.commandController,
      command => command == "cmd_replylist" ? listTarget() : menuCard() || conv.threadTarget(), restore, cw);
    conv.onCardWindow = cw => hookMessageWindow(cw, false);
    const one = pane.displayMessage, many = pane.displayMessages;
    // Thunderbird leert die Leseansicht auch ohne displayMessage (Ordnerwechsel:
    // clearAll; Webseite: displayWebPage) – dann auch die Karten weg, sonst
    // blieb die Konversation des alten Ordners stehen bzw. erschien noch
    // nachträglich, wenn ihre Abfrage erst danach fertig wurde
    const clear = pane.clearAll, web = pane.displayWebPage;
    if (typeof clear == "function") {
      pane.clearAll = function (...args) {
        conv.hide();
        return clear.apply(this, args);
      };
    }
    if (typeof web == "function") {
      pane.displayWebPage = function (...args) {
        conv.hide();
        return web.apply(this, args);
      };
    }
    pane.displayMessage = function (uri) {
      conv.hide();
      if (uri && conv.enabled()) {
        pane.classList.add("mc-conv-pending");
      }
      const result = one.call(this, uri);
      hookMessageWindow(win.messageBrowser?.contentWindow);
      if (uri) {
        conv.show(conv.hdrFromURI(uri));
      }
      return result;
    };
    // gewählte Zeile ist ein Gruppenkopf („Heute“, „Gestern“ … bei „In Abschnitten“)
    const groupHeadSelected = () => {
      try {
        const index = win.threadTree?.selectedIndex ?? -1;
        return index >= 0 && !!(win.gDBView.getFlagsAt(index) & 0x20000000);
      } catch {
        return false;
      }
    };
    // zugeklappte Zeile aus lauter Kopien derselben Mail (gleiche Message-ID, etwa
    // Gmail-Labels in der Suche über alle Postfächer bzw. im Sammelordner):
    // Thunderbird zeigte seine Zusammenfassung „2 messages“ mit zwei gleichen
    // Einträgen, die Konversation fasst die Kopien zu einer Mail zusammen und
    // blieb deshalb aus – die Mail war nur per Doppelklick lesbar. Wie Apple Mail
    // dann die Mail selbst (eine Kopie außerhalb von Papierkorb und Spam)
    const copyOf = messages => {
      if (messages.length < 2 || win.gDBView?.selection?.count != 1 || groupHeadSelected()) {
        return null;
      }
      const id = messages[0]?.messageId;
      if (!id || messages.some(m => m?.messageId != id)) {
        return null;
      }
      const F = Ci.nsMsgFolderFlags;
      return messages.find(m => m.folder && !m.folder.getFlag(F.Trash) && !m.folder.getFlag(F.Junk)) || messages[0];
    };
    pane.displayMessages = function (messages = []) {
      const copy = copyOf(messages);
      // dieselbe Zeile aus Kopien erneut gemeldet (die Suche erneuert ihre
      // Treffer: zweite Stufe mit dem Text, weitere Kopien gefunden): die Mail
      // steht schon da – nicht neu laden, sonst blitzte Thunderbirds
      // ungestalteter Mailkopf auf (Absenderbild und Betreff an anderer Stelle)
      const mb = win.document.getElementById("messageBrowser");
      const kept = conv.copies;
      if (copy?.messageId && kept?.messageId == copy.messageId && mb && !mb.hidden &&
          messages.some(m => m?.folder == kept.folder && m.messageKey == kept.messageKey) &&
          mb.contentWindow?.gMessage?.messageId == copy.messageId &&
          win.document.getElementById("multiMessageBrowser")?.hidden !== false) {
        conv.refreshToolbar();
        return undefined;
      }
      conv.hide();
      if (copy?.folder) {
        if (conv.enabled()) {
          pane.classList.add("mc-conv-pending");
        }
        const result = one.call(this, copy.folder.getUriForMsg(copy));
        conv.show(copy, { thread: true, copies: true });
        conv.refreshToolbar();
        return result;
      }
      // Thunderbirds eigene Konversationsansicht (mail.thread.conversation.enabled, ab
      // 15x im Konfigurationseditor) baut sich bei einer gewählten Zeile sonst
      // zusätzlich unter den Karten auf – solange halo die Konversation zeigt, für
      // diesen Aufruf abschalten (danach gilt wieder Thunderbirds Einstellung)
      const ownConv = messages.length && win.gDBView?.selection?.count == 1 && conv.enabled() && !groupHeadSelected();
      if (ownConv) {
        pane.classList.add("mc-conv-pending");
      }
      // mehrere Zeilen markiert: Stapel statt Zusammenfassung (ohne Aufblitzen)
      const stack = messages.length >= 2 && win.gDBView?.selection?.count >= 2;
      if (stack) {
        pane.classList.add("mc-conv-pending");
      }
      let result;
      const own = ownConv && "isConversationView" in this && Object.getOwnPropertyDescriptor(this, "isConversationView");
      if (ownConv && "isConversationView" in this && (!own || own.configurable)) {
        Object.defineProperty(this, "isConversationView", { value: false, configurable: true, writable: true });
        try {
          result = many.call(this, messages);
        } finally {
          delete this.isConversationView;
          if (own) {
            Object.defineProperty(this, "isConversationView", own);
          }
        }
      } else {
        result = many.call(this, messages);
      }
      if (stack) {
        try {
          // Blätter je markierter Zeile (eine zugeklappte Konversation zählt einmal)
          conv.renderStack(messages[0], win.gDBView.selection.count);
        } catch (e) {
          log("stack error", String(e).slice(0, 160));
        }
        conv.reveal();
      }
      // ein zugeklappter Faden (eine Zeile ausgewählt): Konversation statt Zusammenfassung.
      // Nicht beim Gruppenkopf („In Abschnitten“): er ist auch eine Zeile mit
      // mehreren Mails, zeigt aber Thunderbirds Übersicht der Gruppe – sonst
      // erschien die Konversation der neuesten Mail, wenn sie in einem Faden steckt
      if (messages.length && win.gDBView?.selection?.count == 1 && !groupHeadSelected()) {
        const newest = [...messages].sort((a, b) => b.date - a.date)[0];
        conv.show(newest, { thread: true });
      }
      return result;
    };
    // Klick auf eine Mail der Liste ist wieder eine Wahl (Vorgabe designer 23.12.2026), auch auf die schon gewählte
    // Zeile: Thunderbird zeigt sie dann nicht neu an (kein displayMessage), darum die Sperre nach dem Löschen der
    // umrandeten Karte hier lösen; danach wirken die Befehle wieder auf die Auswahl der Liste
    const tree = win.threadTree;
    const unlock = e => {
      // (nur Mailzeilen wie Thunderbird selbst, nicht der Spaltenkopf der Tabellenansicht)
      if (conv.gesperrt && e.button == 0 && e.target?.closest?.('tr[is^="thread-"]')) {
        conv.gesperrt = false;
        conv.refreshToolbar();
        win.top?.goUpdateCommand?.("cmd_delete");
      }
    };
    tree?.addEventListener("click", unlock);
    // Alt+↓/↑ wählt die nächste bzw. vorige Karte, Esc nimmt den Rahmen weg (Fokus in Liste oder Konversation)
    const onCardKey = conv.keyHandler();
    win.addEventListener("keydown", onCardKey, true);
    this.addWinRestorer(win, () => {
      tree?.removeEventListener("click", unlock);
      win.removeEventListener("keydown", onCardKey, true);
      unhookArrivals();
      conv.hide();
      delete pane.displayMessage;
      delete pane.displayMessages;
      delete pane.clearAll;
      delete pane.displayWebPage;
      delete pane.__mcConv;
      delete pane.__mcConversation;
    });
  }

  // neu eingegangene Mails (auch die Kopie einer eigenen Antwort in Gesendet)
  // an die angezeigte Konversation weitergeben (ConversationCards.arrived);
  // liefert die Abmeldung
  hookConversationArrivals(win, conv) {
    // gelöschte bzw. verschobene Mails, die die Konversation noch nicht zeigt
    const gone = (hdrs, moved) => {
      try {
        conv.restGone(hdrs, moved);
      } catch (e) {
        log("conversation rest error", e);
      }
    };
    const listener = {
      msgAdded: hdr => {
        // erst nach Thunderbirds eigener Verarbeitung (Liste, Faden)
        win.setTimeout(() => {
          try {
            conv.arrived(hdr);
          } catch (e) {
            log("conversation arrival error", e);
          }
        }, 0);
      },
      // Mail aus dem Postausgang gesendet (Thunderbird löscht sie dort vor der
      // Kopie in Gesendet): nur merken, Abgleich bei onStopSending (syncSent)
      msgsDeleted: hdrs => {
        gone([...hdrs]);
        try {
          conv.draftsGone([...hdrs]);
        } catch (e) {
          log("conversation draft error", e);
        }
        try {
          conv.cardsGone([...hdrs]);
        } catch (e) {
          log("conversation replaced error", e);
        }
        const queued = [...hdrs].filter(h => h?.folder?.getFlag(Ci.nsMsgFolderFlags.Queue));
        if (!queued.length) {
          return;
        }
        try {
          conv.leftOutbox(queued);
        } catch (e) {
          log("conversation outbox error", e);
        }
      },
      msgsMoveCopyCompleted: (isMove, from, dest, to) => {
        if (isMove) {
          gone([...from], [...(to || [])]);
        }
      },
    };
    MailServices.mfn.addListener(listener, MailServices.mfn.msgAdded | MailServices.mfn.msgsDeleted | MailServices.mfn.msgsMoveCopyCompleted);
    // Senden samt Kopie beendet: jetzt Gesendet abgleichen
    let sendLater = null;
    const stopListener = {
      QueryInterface: ChromeUtils.generateQI(["nsIMsgSendLaterListener"]),
      onStartSending() {},
      onMessageStartSending() {},
      onMessageSendProgress() {},
      onMessageSendError() {},
      onStopSending: () => {
        win.setTimeout(() => {
          try {
            conv.syncSent();
          } catch (e) {
            log("conversation sent sync error", e);
          }
        }, 0);
      },
    };
    try {
      sendLater = Cc["@mozilla.org/messengercompose/sendlater;1"].getService(Ci.nsIMsgSendLater);
      sendLater.addListener(stopListener);
    } catch (e) {
      sendLater = null;
      log("conversation send later error", e);
    }
    let on = true;
    const off = () => {
      if (on) {
        on = false;
        MailServices.mfn.removeListener(listener);
        try {
          sendLater?.removeListener(stopListener);
        } catch (e) {
          log("conversation send later remove error", e);
        }
      }
    };
    win.addEventListener("unload", off, { once: true });
    return off;
  }

  // Nachricht im eigenen Fenster (Doppelklick, auch auf eine zugeklappte
  // Konversation): wie in der Leseansicht die ganze Konversation als Karten,
  // über Thunderbirds Einzelansicht; deren Knopfzeile oben bleibt frei und
  // wirkt auf die gewählte Karte (ConversationCards.select). Nur die
  // Mailansicht des Fensters selbst, nicht die der Karten
  hookWindowConversation(mwin) {
    const browser = mwin.frameElement;
    const stack = browser?.parentNode;
    if (browser?.id != "messageBrowser" || !stack || typeof mwin.displayMessage != "function" || mwin.displayMessage.__mcConv) {
      return;
    }
    const top = mwin.top;
    let conv = stack.__mcConversation;
    if (!conv) {
      conv = new ConversationCards(top, stack, { browser });
      stack.__mcConversation = conv;
      stack.classList.add("mc-conv-window");
      // die Knopfzeile hat erst nach dem Laden der Mail ihren Platz
      const fit = () => conv.fitWindowTop();
      browser.addEventListener("MsgLoaded", fit, true);
      top.addEventListener("resize", fit);
      const unhookArrivals = this.hookConversationArrivals(top, conv);
      // Alt+↓/↑ und Esc wie in der Leseansicht (onCardKey): im Fenster und in seiner Mailansicht
      const onCardKey = conv.keyHandler(), onViewKey = conv.keyHandler(true);
      top.addEventListener("keydown", onCardKey, true);
      mwin.addEventListener("keydown", onViewKey, true);
      this.addWinRestorer(top, () => {
        unhookArrivals();
        top.removeEventListener("keydown", onCardKey, true);
        mwin.removeEventListener("keydown", onViewKey, true);
        browser.removeEventListener("MsgLoaded", fit, true);
        top.removeEventListener("resize", fit);
        conv.hide();
        stack.classList.remove("mc-conv-window");
        stack.style.removeProperty("--mc-conv-top");
        delete stack.__mcConversation;
      });
    }
    // Befehle und Rechtsklick-Menü wie in der Leseansicht auf die Karten; Thunderbird selbst wirkt auf die
    // Mail der Ansicht darunter (nach Klick auf eine Karte deren Mail)
    const cards = this.hookCardCommands(mwin, conv, {
      owner: top,
      listHdrs: () => {
        const shown = mwin.gMessage;
        const card = [...(conv.box?.querySelectorAll(".mc-conv-card") || [])].find(c => sameMail(c.__mcHdr, shown));
        return shown ? [card ? card.__mcHdr : shown] : [];
      },
      opened: () => conv.selectedHdr,
    });
    // Antworten: die Karte unter dem Rechtsklick; ein gewählter Entwurf wird nicht beantwortet
    const answerCard = command => {
      const selected = conv.box?.isConnected ? conv.box.querySelector(".mc-conv-card.mc-selected") : null;
      return command != "cmd_replylist" && (cards.menuCard() || (isDraft(selected?.__mcHdr) ? selected : null));
    };
    // (wie in der Leseansicht: ohne Umleitung keine Kartenwahl, die Knöpfe oben wirken dann auf die geöffnete Mail)
    conv.cardsSelectable = cards.hookController(mwin.commandController, answerCard);
    if (!conv.cardsSelectable) {
      log("conversation window: no command redirect, cards not selectable");
    }
    // Fokus in einer Karte (nach Klick hinein): Kürzel und Menü nehmen deren Befehle. Auch dort gilt die umrandete
    // Karte, ohne Rahmen die geöffnete Mail, wie bei den Knöpfen oben; Alt+↓/↑ und Esc bewegen den Fokus nicht
    // (ist es die Karte selbst, bleibt es bei Thunderbird)
    const focusTarget = cw => {
      const list = conv.box?.isConnected ? [...conv.box.querySelectorAll(".mc-conv-card")] : [];
      const opened = conv.selectedHdr;
      const card = cards.menuCard() || list.find(c => c.classList.contains("mc-selected")) ||
        (opened?.folder ? list.find(c => sameMail(c.__mcHdr, opened)) || { __mcHdr: opened } : null);
      return card && !isDraft(card.__mcHdr) && card.querySelector?.(".mc-conv-browser")?.contentWindow == cw ? null : card;
    };
    conv.onCardWindow = cw => cards.hookController(cw.commandController, () => focusTarget(cw), false, cw);
    // über wrapFn: das Abschalten ohne Neustart bringt Thunderbirds displayMessage in jeder Reihenfolge zurück, auch
    // unter oder über der Hülle der Einladungsleiste (hookImipReset); eine fremde Hülle obenauf bleibt
    const { outer: wrapped, restore } = wrapFn(mwin, "displayMessage", orig => function (uri, ...rest) {
      // Klick auf eine Karte: die Mailansicht darunter folgt, die Karten bleiben
      if (conv.syncing) {
        return orig.call(this, uri, ...rest);
      }
      conv.hide();
      if (uri && conv.enabled()) {
        stack.classList.add("mc-conv-pending");
      }
      const result = orig.call(this, uri, ...rest);
      if (uri) {
        conv.show(conv.hdrFromURI(uri));
      }
      return result;
    });
    wrapped.__mcConv = true;
    this.addWinRestorer(top, restore);
    // Mail schon angezeigt (Fenster war schneller): gleich nachholen
    if (mwin.gMessage) {
      conv.show(mwin.gMessage);
    }
  }

  // Fenster einer geöffneten Mail wie Apple Mail: rechts am Fensterrand
  // Drucken, Stern mit Auswahlpfeil (Markieren-Menü) und Ordner mit
  // Auswahlpfeil (Verschieben); Stern im Mailkopf bleibt Thunderbirds eigener
  // Knopf, die übrigen sind neu (mc-hdr-…), Lage und Kapseln in userChrome.css
  hookWindowHeaderTools(mwin) {
    const doc = mwin.document;
    const bar = doc.getElementById("header-view-toolbar");
    if (!bar || doc.getElementById("mcHdrPrintButton")) {
      return;
    }
    const button = (id, tip) => {
      const b = doc.createXULElement("toolbarbutton");
      b.id = id;
      b.className = "toolbarbutton-1 message-header-view-button mc-hdr-tool";
      b.setAttribute("tooltiptext", tip);
      return b;
    };
    const print = button("mcHdrPrintButton", tr("Print"));
    print.addEventListener("command", () => mwin.commandController?.doCommand("cmd_print"));

    // Pfeil neben dem Stern: Thunderbirds Befehle zum Markieren (gelesen,
    // ungelesen, Stern, Werbung) – Beschriftung von Thunderbird, sonst eigene
    const flag = button("mcHdrFlagMenuButton", tr("More"));
    flag.setAttribute("type", "menu");
    const flagPopup = doc.createXULElement("menupopup");
    flagPopup.id = "mcHdrFlagPopup";
    const items = [
      ["cmd_markAsRead", "mailContext-markRead", "Mark as Read"],
      ["cmd_markAsUnread", "mailContext-markUnread", "Mark as Unread"],
      null,
      ["cmd_markAsFlagged", "mailContext-markFlagged", "Star"],
      null,
      ["cmd_markAsJunk", "mailContext-markAsJunk", "Mark as Spam"],
      ["cmd_markAsNotJunk", "mailContext-markAsNotJunk", "Mark as Not Spam"],
    ];
    for (const entry of items) {
      if (!entry) {
        flagPopup.append(doc.createXULElement("menuseparator"));
        continue;
      }
      const [cmd, from, fallback] = entry;
      const item = doc.createXULElement("menuitem");
      item.dataset.mcCommand = cmd;
      const orig = doc.getElementById(from);
      if (orig?.getAttribute("data-l10n-id")) {
        item.setAttribute("data-l10n-id", orig.getAttribute("data-l10n-id"));
      } else {
        item.setAttribute("label", orig?.getAttribute("label") || tr(fallback));
      }
      if (cmd == "cmd_markAsFlagged") {
        item.setAttribute("type", "checkbox");
      }
      flagPopup.append(item);
    }
    flagPopup.addEventListener("popupshowing", event => {
      if (event.target != flagPopup) {
        return;
      }
      const ctrl = mwin.commandController;
      for (const item of flagPopup.querySelectorAll("menuitem")) {
        const cmd = item.dataset.mcCommand;
        let enabled = true;
        try {
          enabled = ctrl ? ctrl.isCommandEnabled(cmd) : true;
        } catch {} // gewollt: Befehl unbekannt, Eintrag bleibt aktiv
        item.disabled = !enabled;
        if (cmd == "cmd_markAsFlagged") {
          item.toggleAttribute("checked", !!mwin.gMessage?.isFlagged);
        }
      }
    });
    flagPopup.addEventListener("command", event => {
      const cmd = event.target.dataset?.mcCommand;
      if (cmd) {
        mwin.commandController?.doCommand(cmd);
      }
    });
    flag.append(flagPopup);

    // Ordner mit Pfeil: Thunderbirds Ordnermenü zum Ablegen (zuletzt benutzt,
    // Favoriten, alle Konten) – Auswahl verschiebt die Mail dorthin
    const move = button("mcHdrMoveButton", tr("Move to Folder"));
    move.setAttribute("type", "menu");
    const movePopup = doc.createXULElement("menupopup", { is: "folder-menupopup" });
    movePopup.id = "mcHdrMovePopup";
    movePopup.setAttribute("mode", "filing");
    movePopup.setAttribute("showFileHereLabel", "true");
    movePopup.setAttribute("showRecent", "true");
    movePopup.setAttribute("showFavorites", "true");
    movePopup.addEventListener("command", event => {
      const folder = event.target._folder;
      if (folder) {
        mwin.commandController?.doCommand("cmd_moveMessage", folder);
      }
    });
    move.append(movePopup);
    const sync = () => {
      let canMove = !!mwin.gMessage;
      try {
        canMove &&= mwin.commandController?.isCommandEnabled("cmd_moveMessage") ?? true;
      } catch {} // gewollt: Befehle noch nicht bereit, dann zählt nur die angezeigte Mail
      move.disabled = !canMove;
      print.disabled = !mwin.gMessage;
    };
    const browser = mwin.frameElement;
    browser?.addEventListener("MsgLoaded", sync, true);
    bar.append(print, flag, move);
    sync();
    this.addWinRestorer(mwin.top, () => {
      browser?.removeEventListener("MsgLoaded", sync, true);
      print.remove();
      flag.remove();
      move.remove();
    });
    this.hookHeaderOverflow(mwin, bar);
  }

  // Knopfzeile im Fenster einer geöffneten Mail bei Platzmangel wie die
  // Mail-Toolbar (G10, Board Nwzeo): ganze Gruppen weichen (Reihenfolge
  // headerPills), „»“ am rechten Ende zeigt ihre Befehle; keine Kapsel wird
  // abgeschnitten. Nur die Mailansicht des Fensters, nicht die Karten einer
  // Konversation darin
  hookHeaderOverflow(mwin, bar) {
    const doc = mwin.document;
    if (mwin.frameElement?.id != "messageBrowser" || doc.getElementById("mcHdrOverflowButton")) {
      return;
    }
    const ov = doc.createXULElement("toolbarbutton");
    ov.id = "mcHdrOverflowButton";
    ov.className = "toolbarbutton-1 message-header-view-button";
    ov.setAttribute("tooltiptext", tr("More"));
    ov.setAttribute("aria-haspopup", "menu");
    ov.setAttribute("mc-squeezed", "");
    bar.append(ov);
    // die erste sichtbare Kapsel rechts rückt an den rechten Rand (userChrome.css, mc-lead)
    const RIGHT = ["mcHdrPrintButton", "starMessageButton", "mcHdrMoveButton", "mcHdrOverflowButton"];
    const shown = el => !el.hidden && !el.hasAttribute("mc-squeezed") && mwin.getComputedStyle(el).display != "none";
    const lead = () => {
      const first = RIGHT.map(id => doc.getElementById(id)).find(el => el?.parentNode == bar && shown(el));
      for (const el of bar.querySelectorAll(":scope > [mc-lead]")) {
        if (el != first) {
          el.removeAttribute("mc-lead");
        }
      }
      first?.setAttribute("mc-lead", "");
    };
    const fits = () => bar.scrollWidth <= bar.clientWidth + 1;
    const squeeze = () => {
      if (!bar.isConnected) {
        return;
      }
      for (const el of bar.querySelectorAll(":scope > [mc-squeezed]")) {
        el.removeAttribute("mc-squeezed");
      }
      ov.setAttribute("mc-squeezed", "");
      lead();
      if (!bar.clientWidth || fits()) {
        return;
      }
      // in der Reihenfolge der Zeile (CSS order), Knöpfe ohne id bekommen einen Schlüssel
      const items = [...bar.children].filter(el => el != ov && shown(el)).sort((a, b) => a.getBoundingClientRect().left - b.getBoundingClientRect().left);
      const byKey = new Map(items.map((el, i) => [el.id || `mc-hdr-${i}`, el]));
      ov.removeAttribute("mc-squeezed");
      for (const pill of headerPills([...byKey.keys()])) {
        for (const key of pill) {
          byKey.get(key)?.setAttribute("mc-squeezed", "");
        }
        lead();
        if (fits()) {
          break;
        }
      }
    };
    let frame = 0;
    const later = () => {
      if (!frame) {
        frame = mwin.requestAnimationFrame(() => {
          frame = 0;
          squeeze();
        });
      }
    };
    // (die Zeile ist so breit wie das Fenster erlaubt, ihr Inhalt ändert ihre Breite nicht: kein Kreislauf)
    const resize = new mwin.ResizeObserver(later);
    resize.observe(bar);
    // Thunderbird blendet Knöpfe je Mail ein und aus, Erweiterungen fügen eigene an
    const mutation = new mwin.MutationObserver(later);
    mutation.observe(bar, { childList: true, subtree: true, attributes: true, attributeFilter: ["hidden"] });
    const browser = mwin.frameElement;
    browser?.addEventListener("MsgLoaded", later, true);

    // Menü: Befehle der ausgeblendeten Gruppen in der Reihenfolge der Zeile; Knöpfe
    // mit eigenem Menü (Stern-Pfeil, Ordner) öffnen es an „»“
    const buttonsOf = el => (el.localName == "toolbaritem"
      ? [...el.querySelectorAll("toolbarbutton")].filter(b => !b.hidden && mwin.getComputedStyle(b).display != "none")
      : [el]);
    const openMenu = () => {
      doc.getElementById("mcToolbarOverflowMenu")?.remove();
      const menu = doc.createXULElement("menupopup");
      menu.id = "mcToolbarOverflowMenu";
      const order = el => parseInt(mwin.getComputedStyle(el).order) || 0;
      const gone = [...bar.children].filter(el => el != ov && !el.hidden && el.hasAttribute("mc-squeezed")).sort((a, b) => order(a) - order(b));
      for (const b of gone.flatMap(buttonsOf)) {
        const label = (b.getAttribute("label") || b.getAttribute("tooltiptext") || b.getAttribute("aria-label") || b.title || b.textContent || "").trim();
        const item = doc.createXULElement("menuitem");
        item.className = "menuitem-iconic";
        item.setAttribute("label", label || b.id);
        item.setAttribute("mc-item", b.id || "");
        if (b.disabled || b.hasAttribute("disabled")) {
          item.setAttribute("disabled", "true");
        }
        const icon = b.querySelector(":scope > .toolbarbutton-icon, :scope > img");
        const mask = icon ? mwin.getComputedStyle(icon).maskImage : "none";
        if (mask && mask != "none") {
          item.style.setProperty("--mc-ov-icon", mask);
        }
        const popup = b.getAttribute("type") == "menu" ? b.querySelector(":scope > menupopup") : null;
        item.addEventListener("command", () => {
          if (popup) {
            // erst nach dem Schließen dieses Menüs (sonst schließt es das neue mit)
            mwin.setTimeout(() => popup.openPopup(ov, "after_end", 0, 2, false, false), 0);
          } else if (b.localName == "toolbarbutton" && typeof b.doCommand == "function") {
            b.doCommand();
          } else {
            b.click();
          }
        });
        menu.append(item);
      }
      (doc.querySelector("popupset") || doc.documentElement).append(menu);
      ov.setAttribute("open", "true");
      menu.addEventListener("popuphiding", event => event.target == menu && ov.removeAttribute("open"));
      menu.addEventListener("popuphidden", event => event.target == menu && menu.remove());
      menu.openPopup(ov, "after_end", 0, 2, false, false);
    };
    ov.addEventListener("command", openMenu);
    squeeze();
    this.addWinRestorer(mwin.top, () => {
      resize.disconnect();
      mutation.disconnect();
      browser?.removeEventListener("MsgLoaded", later, true);
      if (frame) {
        mwin.cancelAnimationFrame(frame);
      }
      ov.remove();
      doc.getElementById("mcToolbarOverflowMenu")?.remove();
      for (const el of bar.querySelectorAll(":scope > :is([mc-squeezed], [mc-lead])")) {
        el.removeAttribute("mc-squeezed");
        el.removeAttribute("mc-lead");
      }
    });
  }

  // Fenster einer geöffneten Mail: Anhänge, Zoom, Einladung und Codes wie im
  // Hauptfenster
  hookWindowAttachments(mwin) {
    const browser = mwin.frameElement;
    if (!browser || browser.__mcWinAttachments) {
      return;
    }
    browser.__mcWinAttachments = true;
    // Kacheln wie im Hauptfenster (Download-Knopf je Kachel, Name fett bis
    // zwei Zeilen, Größe darunter): dessen Aufruf bei „MsgLoaded“ erreicht
    // dieses Fenster nicht, ohne ihn blieb Thunderbirds Zeile (Name einzeilig
    // in eigener Schrift, Größe rechts, kein Knopf)
    // (ebenso der Zoom der Mailansicht ohne Neuumbruch, Stufe wie im Hauptfenster)
    const decorate = () => {
      applyMailZoom(mwin.document);
      decorateAttachments(mwin.document);
      decorateInvitation(mwin.document);
      decorateCode(mwin.document);
    };
    browser.addEventListener("MsgLoaded", decorate, true);
    decorate();
    this.addWinRestorer(mwin.top, () => {
      browser.removeEventListener("MsgLoaded", decorate, true);
      delete browser.__mcWinAttachments;
    });
  }

  // Drei-Punkte-Menü über der Mailliste: die Mailliste gibt es nur als Karten
  // (Tabellenansicht gestrichen, Maintainer 25.11.2026), Thunderbirds Wahl
  // Tabelle/Karten ist ausgeblendet. Kontaktbilder stellt man in den
  // Einstellungen ein (Schalter „Show contact photos in the message list“),
  // nicht mehr hier. „Hide Message List Header“ ohne Wirkung (eigener Listenkopf) – ausgeblendet
  hookViewChoice(doc) {
    const popup = doc.getElementById("threadPaneDisplayContext");
    // (ownedElement räumt „Show Contact Photo“ einer älteren Fassung weg, falls sie es nicht selbst tat)
    ownedElement(doc, "mcContactPhoto");
    if (!popup || popup.__mcViewChoice === HOOK_OWNER) {
      return;
    }
    const restorers = { push: fn => this.addWinRestorer(doc.defaultView, fn) };
    const tb = [doc.getElementById("threadPaneTableView"), doc.getElementById("threadPaneCardsView")].filter(Boolean);
    if (!tb.length) {
      return;
    }
    popup.__mcViewChoice = HOOK_OWNER;
    const hideItem = popup.querySelector('menuitem[data-l10n-id="thread-pane-header-context-hide"]');
    // Trennlinien weg: das Menü beginnt mit „Sort by“
    const seps = ["separatorBeforeHideThreadHeaderOption", "separatorAfterSortOptions"].map(id => doc.getElementById(id));
    for (const el of [...tb, hideItem, ...seps]) {
      if (el) {
        el.hidden = true;
      }
    }
    restorers.push(() => {
      delete popup.__mcViewChoice;
      for (const el of [...tb, hideItem, ...seps]) {
        if (el) {
          el.hidden = false;
        }
      }
    });
  }

  // „Sort by“ im Drei-Punkte-Menü wie Apple Mail: nur die üblichen
  // Sortierungen in Apples Reihenfolge (Thunderbirds übrige ausgeblendet, eine
  // gerade aktive bleibt sichtbar), die Richtung je Sortierung benannt statt
  // Ascending/Descending, Gruppierung mit Apples Begriffen. Befehle bleiben
  // Thunderbirds (cmd_sort mit dem Wert des Eintrags)
  hookSortMenu(doc) {
    const popup = doc.getElementById("menu_threadPaneSortPopup");
    if (!popup || popup.__mcSortMenu) {
      return;
    }
    popup.__mcSortMenu = true;
    const original = [...popup.children];
    const byKey = key => doc.getElementById(`threadPaneSortBy${key}Menuitem`);
    const shown = SORT_CHOICES.map(([key]) => byKey(key)).filter(Boolean);
    const hidden = [...popup.querySelectorAll('menuitem[name="sortby"]')].filter(el => !shown.includes(el));
    const asc = doc.getElementById("threadPaneSortAscending");
    const desc = doc.getElementById("threadPaneSortDescending");
    const grouping = [
      [doc.getElementById("threadPaneSortThreaded"), "Organize by Conversation"],
      [doc.getElementById("threadPaneSortUnthreaded"), "Individual Messages"],
      [doc.getElementById("threadPaneGroupBySort"), "In Sections"],
    ].filter(([el]) => el);
    const labels = new Map([asc, desc, ...grouping.map(([el]) => el)].filter(Boolean).map(el => [el, el.getAttribute("label")]));
    // Eigene Gruppe „Newest on Top/Bottom“ (ersetzt „Default sort order“ und „Apply these
    // view settings to“ aus den Einstellungen): setzt die Standardrichtung neuer Ordner
    // (mailnews.default_sort_order) und wendet sie sofort auf alle Ordner und die offene
    // Liste an. Thunderbirds cmd_sort bleibt außen vor (stopPropagation)
    const ORDER_PREF = "mailnews.default_sort_order";
    const orderItems = [];
    let orderSep = null;
    const anchor = doc.getElementById("threadPaneSortAfterDescendingSeparator");
    if (anchor) {
      const O = Ci.nsMsgViewSortOrder;
      orderSep = doc.createXULElement("menuseparator");
      orderSep.id = "mcSortDefaultOrderSeparator";
      for (const [id, label, value] of [["mcSortNewestOnTop", "Newest on Top", O.descending],
                                        ["mcSortNewestOnBottom", "Newest on Bottom", O.ascending]]) {
        const item = doc.createXULElement("menuitem");
        item.id = id;
        item.setAttribute("type", "radio");
        item.setAttribute("name", "mcdefaultorder");
        item.setAttribute("label", tr(label));
        item.__mcOrder = value;
        item.addEventListener("command", event => {
          event.stopPropagation();
          this.applySortOrderToAll(doc.defaultView, value);
        });
        orderItems.push(item);
      }
      anchor.after(...orderItems, orderSep);
    }
    // Apples Reihenfolge, ausgeblendete dahinter (nur sichtbar, wenn aktiv)
    popup.prepend(...shown, ...hidden);
    for (const [el, label] of grouping) {
      el.setAttribute("label", tr(label));
    }
    const onShowing = event => {
      if (event.target != popup) {
        return;
      }
      // Thunderbirds eigener Handler hat die Haken schon gesetzt
      for (const el of hidden) {
        el.hidden = !el.hasAttribute("checked");
      }
      const order = Services.prefs.getIntPref(ORDER_PREF, Ci.nsMsgViewSortOrder.descending);
      for (const el of orderItems) {
        el.setAttribute("label", tr(el.id == "mcSortNewestOnTop" ? "Newest on Top" : "Newest on Bottom"));
        if (el.__mcOrder == order) {
          el.setAttribute("checked", "true");
        } else {
          el.removeAttribute("checked");
        }
      }
      const current = popup.querySelector('menuitem[name="sortby"][checked]');
      const names = SORT_CHOICES.find(([key]) => byKey(key) == current)?.[1];
      if (asc && desc) {
        asc.setAttribute("label", names ? tr(names[0]) : labels.get(asc));
        desc.setAttribute("label", names ? tr(names[1]) : labels.get(desc));
      }
    };
    popup.addEventListener("popupshowing", onShowing);
    this.addWinRestorer(doc.defaultView, () => {
      popup.removeEventListener("popupshowing", onShowing);
      // gerade direkt geöffnet (openSortMenu): zurück ins Untermenü
      const home = doc.getElementById("threadPaneSortMenu");
      if (home && popup.parentNode != home) {
        popup.hidePopup();
        home.append(popup);
      }
      popup.append(...original);
      for (const el of [...orderItems, orderSep]) {
        el?.remove();
      }
      for (const el of hidden) {
        el.hidden = false;
      }
      for (const [el, label] of labels) {
        el.setAttribute("label", label);
      }
      delete popup.__mcSortMenu;
    });
  }

  // Knopf im Listenkopf: die Sortierliste direkt statt als Untermenü. Ein Untermenü
  // lässt sich bei geschlossenem Elternmenü nicht öffnen, darum wandert das Popup für die
  // Dauer des Öffnens neben das Kopfmenü (Thunderbirds Handler für Haken und cmd_sort
  // hängen am Popup selbst und gehen mit) und beim Schließen zurück
  openSortMenu(doc, x, y) {
    const popup = doc?.getElementById("menu_threadPaneSortPopup");
    const home = doc?.getElementById("threadPaneSortMenu");
    const outer = doc?.getElementById("threadPaneDisplayContext");
    if (!popup || !home || !outer) {
      return;
    }
    if (popup.parentNode == home) {
      outer.after(popup);
      const back = event => {
        if (event.target == popup) {
          popup.removeEventListener("popuphidden", back);
          home.append(popup);
        }
      };
      popup.addEventListener("popuphidden", back);
    }
    popup.openPopupAtScreen(x, y, false);
  }

  // „Newest on Top/Bottom“: Standardrichtung setzen, in allen Ordnern speichern
  // (wie Thunderbirds „Apply to all folders“, aber nur die Richtung) und die
  // offene Liste gleich umdrehen. Thunderbird geht die Ordner mit Pausen durch (bei vielen Ordnern
  // mehrere Sekunden); ein schneller zweiter Wechsel beendet den vorigen Durchgang, sonst liefen beide
  // nebeneinander und ließen Ordner gemischt auf beiden Richtungen. Das Ende des Durchgangs steht in
  // a3.__mcSortOrderDone (Promise)
  applySortOrderToAll(a3, order) {
    Services.prefs.setIntPref("mailnews.default_sort_order", order);
    const run = (this.sortOrderRun = (this.sortOrderRun || 0) + 1);
    try {
      const { MailServices } = ChromeUtils.importESModule("resource:///modules/MailServices.sys.mjs");
      const { MailUtils } = ChromeUtils.importESModule("resource:///modules/MailUtils.sys.mjs");
      const commit = folder => {
        // („Send Later“ hat eine feste Reihenfolge: die nächste Sendung oben)
        if (folder.isServer || run != this.sortOrderRun || this.isScheduledFolder(folder)) {
          return;
        }
        try {
          folder.msgDatabase.dBFolderInfo.sortOrder = order;
        } catch (e) {
          log("sort order folder error", folder.URI, e);
        }
        folder.msgDatabase = null;
      };
      a3.__mcSortOrderDone = (async () => {
        for (const server of MailServices.accounts.allServers) {
          if (run != this.sortOrderRun) {
            return;
          }
          await MailUtils.takeActionOnFolderAndDescendents(server.rootFolder, commit);
        }
      })().catch(e => log("sort order all error", e));
    } catch (e) {
      log("sort order error", e);
    }
    const view = a3.gDBView;
    if (view && view.sortOrder != order && !this.isScheduledFolder(a3.gFolder)) {
      if (order == Ci.nsMsgViewSortOrder.ascending) {
        a3.sortController.sortAscending();
      } else {
        a3.sortController.sortDescending();
      }
    }
  }

  // Filter wie in Apple Mail: nur ungelesene Mails bzw. wieder alle – über
  // Thunderbirds Schnellfilter „Ungelesen“, aber ohne dessen Leiste. Der
  // Filter bleibt beim Ordnerwechsel aktiv (wie „Filter beibehalten“), bis
  // man erneut klickt; nach einem Neustart ist er aus
  unreadFilterOn(a3) {
    const values = a3?.quickFilterBar?._filterer?.filterValues;
    return !!values && FILTER_CHOICES.some(([key]) => values[key]);
  }

  // gewählte Bedingungen des Filters (FILTER_PREF), mindestens „Ungelesen“
  filterCriteria() {
    const keys = FILTER_CHOICES.map(([key]) => key);
    const chosen = Services.prefs.getStringPref(FILTER_PREF, "unread").split(",").filter(k => keys.includes(k));
    return chosen.length ? chosen : ["unread"];
  }

  // Thunderbirds Symbolleisten-Knopf „Schnellfilter“ schaltet den
  // Ungelesen-Filter um – er soll ihn auch gedrückt zeigen. Thunderbird leitet
  // das aus der nie sichtbaren Leiste ab und setzt es bei Ordnerwechsel,
  // Auswahl und Tabwechsel selbst, daher jeweils kurz danach noch einmal
  syncQuickFilterToggle(w) {
    const d = w?.document;
    const set = () => {
      const ab = d?.getElementById("tabmail")?.currentAbout3Pane;
      const on = String(!!ab?.document && this.unreadFilterOn(ab));
      for (const b of d?.querySelectorAll('#unifiedToolbarContent button[is="quick-filter-bar-toggle"]') || []) {
        if (b.getAttribute("aria-pressed") != on) {
          b.setAttribute("aria-pressed", on);
        }
      }
    };
    try {
      set();
      w.setTimeout(set, 0);
    } catch {} // gewollt: Fenster schon geschlossen, nichts mehr anzuzeigen
  }

  // Senden im Hintergrund: Thunderbird legt die Mail in den Postausgang und
  // sendet sie selbst – aber nur, wenn es beim Start schon einen Postausgang
  // gab (sonst blieb sie liegen). Darum nach jedem Senden kurz nachsehen und
  // den Postausgang auf Thunderbirds automatischem Weg senden, falls es nicht
  // schon dabei ist; mit „Später senden“ zurückgehaltene Mails bleiben liegen
  // (sendOutboxInBackground in mail.js).
  flushOutbox() {
    const observer = {
      observe: () => setTimeout(() => {
        try {
          const sl = Cc["@mozilla.org/messengercompose/sendlater;1"].getService(Ci.nsIMsgSendLater);
          const outbox = MailServices.accounts.localFoldersServer?.rootFolder?.getFolderWithFlags(Ci.nsMsgFolderFlags.Queue);
          if (Services.prefs.getBoolPref("mailnews.sendInBackground", false) && !Services.io.offline &&
              outbox?.getTotalMessages(false) && !sl.sendingMessages) {
            sendOutboxInBackground();
          }
        } catch (e) {
          log("flush outbox error", e);
        }
      }, 2000),
    };
    Services.obs.addObserver(observer, "mail:composeSendProgressStop");
    this.restorers.push(() => Services.obs.removeObserver(observer, "mail:composeSendProgressStop"));
    this.restorers.push(() => clearTimeout(this.outboxTimer));
    // ebenso das erneute Zählen für „Send Later“ (countScheduled), auch wenn gerade noch gezählt wird
    this.restorers.push(() => {
      this.scheduledEnded = true;
      clearTimeout(this.scheduledRetry);
    });
  }

  // Zustand der „Outbox“ unter den Favoriten neu bestimmen (outboxStep) und bei Wechsel die Ordnerlisten nachziehen
  outboxCheck(failed = false) {
    let keys = [], outbox = null;
    try {
      outbox = MailServices.accounts.localFoldersServer.rootFolder.getFolderWithFlags(Ci.nsMsgFolderFlags.Queue);
    } catch {
      // gewollt: noch kein Konto eingerichtet, also auch kein Postausgang. Als leer merken: sonst gälte die erste Mail nach
      // dem Einrichten als „lag schon beim Start“ und die Zeile erschiene bei jedem normalen Senden kurz
      this.outboxState ??= outboxStep(null, [], Date.now());
      return;
    }
    try {
      keys = [...(outbox?.msgDatabase?.enumerateMessages() || [])].map(h => h.messageKey);
    } catch (e) {
      // (beim Start ggf. noch nicht lesbar: nicht als leer werten, sonst zeigte eine liegende Mail erst später)
      log("outbox check error", e);
      clearTimeout(this.outboxTimer);
      this.outboxTimer = setTimeout(() => this.outboxCheck(failed), 2000);
      return;
    }
    const was = !!this.outboxState?.shown;
    this.outboxState = outboxStep(this.outboxState, keys, Date.now(), failed);
    clearTimeout(this.outboxTimer);
    if (this.outboxState.wait) {
      this.outboxTimer = setTimeout(() => this.outboxCheck(), this.outboxState.wait);
    }
    if (was != this.outboxState.shown) {
      this.scheduledWatchers?.forEach(fn => fn());
    }
  }

  // Senden im Hintergrund: scheitert eine Mail aus dem Postausgang, wie Apple
  // Mail einen Dialog zeigen (Thunderbird nennt den Fehler sonst nur in der
  // Aktivitätsanzeige); „Postausgang zeigen“ öffnet den Ordner im Hauptfenster.
  // true, sobald der Dialog angemeldet ist (erst dann Senden im Hintergrund)
  sendErrors() {
    let sendLater;
    try {
      sendLater = Cc["@mozilla.org/messengercompose/sendlater;1"].getService(Ci.nsIMsgSendLater);
    } catch (e) {
      log("send errors error", e);
      return false;
    }
    const listener = {
      QueryInterface: ChromeUtils.generateQI(["nsIMsgSendLaterListener"]),
      onStartSending() {},
      onMessageStartSending() {},
      onMessageSendProgress() {},
      onStopSending() {},
      onMessageSendError: (current, hdr, status, message) => {
        this.outboxCheck(true);
        this.showSendError(hdr, message).catch(e => log("send error dialog error", e));
      },
    };
    sendLater.addListener(listener);
    this.sendErrorListener = listener;
    this.restorers.push(() => sendLater.removeListener(listener));
    return true;
  }

  async showSendError(hdr, message) {
    const win = Services.wm.getMostRecentWindow("mail:3pane");
    if (!win) {
      return;
    }
    const subject = hdr?.mime2DecodedSubject || "";
    const detail = [subject && tr("“{s}”", { s: subject }), message, tr("The message was kept in the Outbox.")].filter(Boolean).join("\n\n");
    const P = Services.prompt;
    const flags = P.BUTTON_POS_0 * P.BUTTON_TITLE_OK + P.BUTTON_POS_1 * P.BUTTON_TITLE_IS_STRING;
    const result = await P.asyncConfirmEx(win.browsingContext.top, P.MODAL_TYPE_WINDOW,
      tr("The message could not be sent"), detail, flags, null, tr("Show Outbox"), null, null, false);
    if (result.getProperty("buttonNumClicked") != 1) {
      return;
    }
    const outbox = hdr?.folder || MailServices.accounts.localFoldersServer?.rootFolder?.getFolderWithFlags(Ci.nsMsgFolderFlags.Queue);
    if (outbox) {
      win.focus();
      win.document.getElementById("tabmail")?.switchToTab(0);
      win.gTabmail?.currentAbout3Pane?.displayFolder(outbox.URI);
    }
  }

  setUnreadFilter(a3, on) {
    const qfb = a3?.quickFilterBar;
    if (!qfb) {
      return;
    }
    const state = qfb.filterer;
    state.clear();
    if (on) {
      state.setFilterValue("sticky", true, true);
      for (const key of this.filterCriteria()) {
        state.setFilterValue(key, true);
      }
    }
    qfb.updateSearch();
    const top = a3.browsingContext?.topChromeWindow;
    if (top) {
      this.updateListHeader(top);
    }
  }

  // Neue Mails gleiten oben in die Kartenliste ein, eine geänderte
  // Ungelesen-Zahl in der Ordnerliste „hüpft“ kurz (wie Apple Mail). Beides nur
  // für sichtbare Elemente und nicht bei „Bewegung reduzieren“
  hookArrivals(win) {
    const doc = win.document;
    const tree = doc.getElementById("folderTree");
    if (!tree || tree.__mcArrivals) {
      return;
    }
    tree.__mcArrivals = true;
    const pop = el => el.animate([{ transform: "scale(1.25)" }, { transform: "none" }], { duration: 220, easing: "ease-out" });
    const mo = new win.MutationObserver(records => {
      if (motionMs(220) <= 1) {
        return;
      }
      const seen = new Set();
      for (const rec of records) {
        const badge = rec.target.nodeType == 1 ? rec.target.closest?.(".unread-count") : rec.target.parentElement?.closest(".unread-count");
        if (badge && !seen.has(badge) && badge.getClientRects().length && /\d/.test(badge.textContent)) {
          seen.add(badge);
          pop(badge);
        }
      }
    });
    mo.observe(tree, { subtree: true, characterData: true, childList: true });
    // Antwort in eine ältere Konversation bei einer Sortierung, die nicht nach
    // Datum geht (z. B. nach Stern, „Markiert zuerst“): Thunderbird hängt die
    // Mail an den Faden, lässt ihn aber an seinem alten Platz weit unten – erst
    // ein Neuaufbau (Ordnerwechsel) rückt ihn nach oben. Betrifft jeden Ordner,
    // spürbar vor allem in „All Inboxes“. Hier gleich neu sortieren
    // viele Mails auf einmal (Abgleich): einmal für alle sortieren
    let resort = 0, arrived = [];
    const threadArrival = hdr => {
      const view = win.gDBView, wrapper = win.gViewWrapper;
      if (!view || !wrapper?.showThreaded || view.sortType == Ci.nsMsgViewSortType.byDate) {
        return;
      }
      if (hdr.folder != win.gFolder && !(wrapper._underlyingFolders || []).includes(hdr.folder)) {
        return;
      }
      arrived.push(hdr);
      resort ||= win.setTimeout(() => {
        const hdrs = arrived;
        resort = 0;
        arrived = [];
        try {
          // nur, wenn eine Mail zu einem Faden mit älteren Mails gehört
          if (hdrs.some(h => (win.gDBView?.getThreadContainingMsgHdr(h)?.numChildren ?? 0) > 1)) {
            this.resortView(win);
          }
        } catch (e) {
          log("resort arrival", e);
        }
      }, 200);
    };
    const listener = {
      msgAdded: hdr => {
        threadArrival(hdr);
        if (hdr.folder != win.gFolder || motionMs(250) <= 1) {
          return;
        }
        win.setTimeout(() => {
          try {
            const i = win.gDBView?.findIndexOfMsgHdr(hdr, false);
            const row = i >= 0 ? win.threadTree?.getRowAtIndex?.(i) : null;
            row?.querySelector(".card-container")?.animate(
              [{ opacity: 0, transform: "translateY(-12px)" }, { opacity: 1, transform: "none" }],
              { duration: 250, easing: "ease-out" });
          } catch {} // gewollt: Einblenden ist nur Zierde, Zeile schon weg
        }, 60);
      },
    };
    MailServices.mfn.addListener(listener, MailServices.mfn.msgAdded);
    // Tab geschlossen: Listener abmelden – er hielt sonst die geschlossene Mailansicht im Speicher
    win.addEventListener("unload", () => MailServices.mfn.removeListener(listener), { once: true });
    this.addWinRestorer(win, () => {
      mo.disconnect();
      MailServices.mfn.removeListener(listener);
      delete tree.__mcArrivals;
    });
  }

  // Liste in gleicher Sortierung neu einordnen (Auswahl und gewählte Mail
  // bleiben). Dieselbe Sortierung noch einmal ist in Thunderbird wirkungslos –
  // daher kurz nach der Nebensortierung, dann wieder nach der Hauptsortierung;
  // so bleibt auch die Nebensortierung samt Richtung erhalten. In
  // Sammel- und Suchordnern klappt Thunderbirds Sortieren alle Fäden auf –
  // zugeklappte Fäden danach wieder zuklappen
  resortView(a3) {
    const view = a3?.gDBView, wrapper = a3?.gViewWrapper;
    if (!view || !wrapper) {
      return;
    }
    const T = Ci.nsMsgViewSortType;
    const order = view.sortOrder, column = wrapper.primarySortColumnId;
    let [type2, order2] = [view.secondarySortType, view.secondarySortOrder];
    if (type2 == view.sortType || type2 == T.byNone || type2 == T.byCustom) {
      [type2, order2] = [view.sortType == T.byDate ? T.byId : T.byDate, Ci.nsMsgViewSortOrder.descending];
    }
    const closed = [];
    for (let i = 0; i < view.rowCount; i++) {
      if (view.isContainer(i) && !view.isContainerOpen(i)) {
        closed.push(view.getMsgHdrAt(i));
      }
    }
    // schon das erste Sortieren verstellt die Auswahl: beide zusammen behalten die gewählten Mails (sortAuswahl)
    (a3.__mcSortUmbau ?? (run => run()))(() => {
      view.sort(type2, order2);
      wrapper.sort(column, order);
    });
    for (const hdr of closed) {
      const i = view.findIndexOfMsgHdr(hdr, false);
      if (i >= 0 && view.isContainer(i) && view.isContainerOpen(i)) {
        view.toggleOpenState(i);
      }
    }
  }

  // Schnellfilter-Leiste nie zeigen: Thunderbirds Befehle dafür (Knopf in
  // der Symbolleiste, Menü, ⇧⌘K) schalten stattdessen den Filter um bzw.
  // setzen den Cursor ins Suchfeld; „Zurücksetzen“ (z. B. beim Springen zu
  // einer ausgefilterten Mail) hebt den Filter auf
  hookUnreadFilter(win) {
    const qfb = win.quickFilterBar;
    const cc = win.commandController;
    if (!qfb || !cc || qfb.__mcUnread) {
      return;
    }
    qfb.__mcUnread = true;
    const origShow = qfb._showFilterBar;
    qfb._showFilterBar = function (show, init) {
      if (show && !init) {
        return undefined;
      }
      return origShow.call(this, false, init);
    };
    // war die Leiste schon offen (gemerkt vom letzten Start): schließen
    if (qfb._filterer?.visible) {
      origShow.call(qfb, false, true);
    }
    const ours = {
      cmd_toggleQuickFilterBar: () => this.setUnreadFilter(win, !this.unreadFilterOn(win)),
      cmd_showQuickFilterBar: () => win.browsingContext?.topChromeWindow?.QuickSearchFocus?.(),
      cmd_resetQuickFilterBar: () => this.setUnreadFilter(win, false),
    };
    // Thunderbird meldet die Befehle erst nach dem Laden der Leiste an –
    // auch dann gelten unsere
    const saved = {};
    const origRegister = cc.registerCallback;
    cc.registerCallback = function (name, callback, isEnabled) {
      if (name in ours) {
        saved[name] = [callback, isEnabled];
        return origRegister.call(this, name, ours[name]);
      }
      return origRegister.call(this, name, callback, isEnabled);
    };
    for (const name of Object.keys(ours)) {
      if (name in cc._callbackCommands) {
        saved[name] = [cc._callbackCommands[name], cc._isCallbackEnabled[name]];
      }
      origRegister.call(cc, name, ours[name]);
    }
    for (const name of ["cmd_showQuickFilterBar", "cmd_toggleQuickFilterBar"]) {
      win.top?.goUpdateCommand?.(name);
    }
    const TOGGLE_EVENTS = ["folderURIChanged", "select", "qfbtoggle"];
    const syncToggle = () => this.syncQuickFilterToggle(win.browsingContext?.topChromeWindow);
    for (const type of TOGGLE_EVENTS) {
      win.addEventListener(type, syncToggle);
    }
    this.addWinRestorer(win, () => {
      for (const type of TOGGLE_EVENTS) {
        win.removeEventListener(type, syncToggle);
      }
      if (this.unreadFilterOn(win)) {
        this.setUnreadFilter(win, false);
      }
      cc.registerCallback = origRegister;
      for (const name of Object.keys(ours)) {
        if (saved[name]) {
          origRegister.call(cc, name, ...saved[name]);
        } else {
          delete cc._callbackCommands[name];
          delete cc._isCallbackEnabled[name];
        }
      }
      qfb._showFilterBar = origShow;
      delete qfb.__mcUnread;
    });
  }

  // Gewählte Mails ohne die ausgeblendeten Kopien (dieselbe Mail aus einem anderen Ordner) in zugeklappten
  // Unterhaltungen, für „Remind Me“. Welche Kopie halo ausblendet, zeigt erst die aufgeklappte Ansicht: kurz aufklappen,
  // nachsehen, zuklappen. Was sie aus anderem Grund nicht zeigt (gelesene Mails in „Themen: Ungelesene“), bleibt dabei
  selectedWithoutCopies(win) {
    const view = win.gDBView, tree = win.threadTree;
    const all = [...(view?.getSelectedMsgHdrs?.() || [])];
    if (!tree || !view?.selection || !(view.numSelected > view.selection.count)) {
      return all;
    }
    const keyOf = hdr => `${hdr.folder?.URI}#${hdr.messageKey}`;
    const hidden = new Set();
    const picked = [...tree.selectedIndices], current = tree.currentIndex;
    let touched = false;
    try {
      for (const i of picked) {
        // (0x20000000: Gruppenkopf bei „Grouped by Sort“, wie in hookCollapsedCommands)
        if (!view.isContainer(i) || view.isContainerOpen(i) || view.getFlagsAt(i) & 0x20000000) {
          continue;
        }
        const thread = view.getThreadContainingIndex(i);
        const mails = Array.from({ length: thread.numChildren }, (_, n) => thread.getChildHdrAt(n)).filter(Boolean);
        const ids = mails.map(h => h.messageId).filter(Boolean);
        if (new Set(ids).size == ids.length) {
          continue; // keine Kopie dabei
        }
        const before = view.rowCount, shown = [];
        touched = true;
        view.toggleOpenState(i);
        try {
          for (let k = i; k <= i + view.rowCount - before; k++) {
            if (k == i || !this.isDuplicateIndex(view, k)) {
              shown.push(view.getMsgHdrAt(k));
            }
          }
        } finally {
          view.toggleOpenState(i);
        }
        const keys = new Set(shown.map(keyOf)), seen = new Set(shown.map(h => h.messageId).filter(Boolean));
        for (const h of mails) {
          if (!keys.has(keyOf(h)) && seen.has(h.messageId)) {
            hidden.add(keyOf(h));
          }
        }
      }
    } catch (e) {
      log("selected without copies error", String(e).slice(0, 160));
    } finally {
      if (touched) {
        tree.setSelectedIndices(picked, true);
        if (tree.currentIndex != current) {
          // (der Setter der Liste rollte zur Zeile)
          tree._selection.currentIndex = current;
          tree._updateCurrentIndexClasses();
        }
      }
    }
    return all.filter(h => !hidden.has(keyOf(h)));
  }

  // Doppelklick (bzw. Enter, „Öffnen“) auf eine zugeklappte Konversation:
  // wie Apple Mail ein Fenster mit der neuesten Mail. Thunderbird zählt zur
  // Auswahl einer zugeklappten Konversation alle ihre Mails und öffnete für
  // jede ein eigenes Fenster
  hookOpenThread(win) {
    const cc = win.commandController;
    const orig = cc?._callbackCommands?.cmd_openMessage;
    if (typeof orig != "function" || orig.__mcThread) {
      return;
    }
    const self = this;
    const wrapped = function (event, ...rest) {
      // „Send Later“: geplante Mail zum Bearbeiten öffnen wie im Ordner „Entwürfe“ (hookScheduledView)
      if (self.isScheduledFolder(win.gFolder)) {
        return cc.doCommand("cmd_editDraftMsg", event);
      }
      try {
        const view = win.gDBView, tree = win.threadTree;
        const idx = tree?.selectedIndex ?? -1;
        const single = view?.selection?.count == 1 && idx >= 0;
        if (single && view.isContainer(idx) && !view.isContainerOpen(idx)) {
          const hdrs = [...(view.getSelectedMsgHdrs() || [])];
          if (hdrs.length > 1) {
            const newest = hdrs.reduce((a, b) => (b.dateInSeconds > a.dateInSeconds ? b : a));
            const { MailUtils } = ChromeUtils.importESModule("resource:///modules/MailUtils.sys.mjs");
            MailUtils.displayMessages([newest], win.gViewWrapper, win.top.document.getElementById("tabmail"),
              event?.button == 1, event?.shiftKey);
            return undefined;
          }
        }
      } catch (e) {
        log("open thread error", String(e).slice(0, 160));
      }
      return orig.call(this, event, ...rest);
    };
    wrapped.__mcThread = true;
    cc._callbackCommands.cmd_openMessage = wrapped;
    this.addWinRestorer(win, () => {
      if (cc._callbackCommands.cmd_openMessage === wrapped) {
        cc._callbackCommands.cmd_openMessage = orig;
      }
    });
  }

  // Befehl auf eine zugeklappte Unterhaltung (director 25.12.2026): er gilt allen ihren Mails, aber nicht den
  // ausgeblendeten Kopien derselben Mail aus anderen Ordnern. Thunderbird nimmt alle Mails der Unterhaltung
  // (MailUtils.confirmDelete: selection.count != numSelected) und lässt sich dabei nicht filtern. Deshalb für die
  // Dauer des Befehls aufklappen, nur die sichtbaren Zeilen wählen, danach wieder zuklappen. Umhüllt werden die
  // Einträge der Befehlstabelle (wie hookOpenThread), nicht cc.doCommand (das umhüllt schon die Karten-Hülle).
  // Ziehen und der Stern auf der Karte laufen nicht über die Tabelle: collapsedDrag und onFlag unten;
  // mit dem Finger: __mcShownSelection
  hookCollapsedCommands(win) {
    const table = win.commandController?._callbackCommands;
    if (!table || table.__mcCollapsed) {
      return;
    }
    const self = this;
    const NONE = 0xffffffff;
    const DUMMY = 0x20000000; // Gruppenkopf („Grouped by Sort“), wie ROW_DUMMY in mailkarten.js
    const names = ["cmd_deleteMessage", "cmd_shiftDeleteMessage", "cmd_archive", "cmd_moveMessage", "cmd_copyMessage",
      "cmd_moveToFolderAgain", "cmd_markAsRead", "cmd_markAsUnread", "cmd_toggleRead", "cmd_markAsFlagged", "cmd_markAsJunk",
      "cmd_markAsNotJunk", "cmd_applyFiltersToSelection", "cmd_copyDecryptedTo",
      ...Array.from({ length: 9 }, (_, n) => `cmd_tag${n + 1}`), "cmd_addTag", "cmd_removeTags", "cmd_toggleTag"];
    // dieselbe Message-ID mehrfach in der Unterhaltung an Zeile i?
    const copies = (view, i) => {
      const thread = view.getThreadContainingIndex(i);
      const ids = new Set();
      for (let n = 0; n < thread.numChildren; n++) {
        const id = thread.getChildHdrAt(n)?.messageId;
        if (id && ids.has(id)) {
          return true;
        }
        id && ids.add(id);
      }
      return false;
    };
    // zugeklappte Unterhaltung (kein Gruppenkopf) mit Kopie an Zeile i
    const collapsedWithCopies = (view, i) =>
      view.isContainer(i) && !view.isContainerOpen(i) && !(view.getFlagsAt(i) & DUMMY) && copies(view, i);
    const rowOf = (view, hdr) => {
      const i = hdr ? view.findIndexOfMsgHdr(hdr, false) : NONE;
      return i != NONE && i >= 0 && i < view.rowCount ? i : -1;
    };
    // aufklappen und Auswahl setzen; Rückgabe: erste Mails der aufgeklappten Unterhaltungen (leer: nichts getan)
    const spread = (view, tree) => {
      const roots = [];
      const picked = tree.selectedIndices;
      const out = collapsedSelection(picked, i => {
        if (!collapsedWithCopies(view, i)) {
          return 0;
        }
        const hdr = view.getMsgHdrAt(i), before = view.rowCount;
        view.toggleOpenState(i);
        const added = view.rowCount - before;
        // (auch ohne neue Zeile: in „Themen: Ungelesene“ kann alles Übrige gelesen sein, offen ist die Unterhaltung trotzdem)
        if (added > 0 || view.isContainerOpen(i)) {
          roots.push(hdr);
        }
        return Math.max(added, 0);
      }, k => self.isDuplicateIndex(view, k));
      if (roots.length) {
        tree.setSelectedIndices(out, true);
      }
      return roots;
    };
    // Tastatur-Platz zurückstellen, ohne zu rollen (wie dupSelect): der Setter der Liste rollt immer zur Zeile
    const putCurrent = (tree, i) => {
      tree._selection.currentIndex = i;
      tree._updateCurrentIndexClasses();
    };
    const fold = (view, tree, roots, current) => {
      for (const hdr of roots) {
        const i = rowOf(view, hdr);
        if (i >= 0 && view.isContainer(i) && view.isContainerOpen(i)) {
          view.toggleOpenState(i);
          tree.toggleSelectionAtIndex(i, true, true);
        }
      }
      const c = rowOf(view, current);
      if (c >= 0) {
        putCurrent(tree, c);
      }
    };
    // ist eine zugeklappte Unterhaltung mit Kopie gewählt?
    const pickedCopies = (view, tree) => !!view?.selection && !!tree && view.numSelected > view.selection.count &&
      tree.selectedIndices.some(i => collapsedWithCopies(view, i));
    const currentHdr = (view, tree) => {
      try {
        return tree.currentIndex >= 0 ? view.getMsgHdrAt(tree.currentIndex) : null;
      } catch {
        return null; // gewollt: Gruppenkopf hat keine Mail
      }
    };
    // Befehle (commandWithRest), Ziehen und Stern: von allen Mails (all) nur auslassen, was aufgeklappt nicht sichtbar ist (shown) und dessen Message-ID
    // eine sichtbare Mail trägt. Was die Ansicht aus anderem Grund nicht zeigt (gelesene Mails in „Themen: Ungelesene“,
    // ignorierte Teilbäume), geht mit wie bei Thunderbird
    const withoutCopies = (all, shown) => {
      const keyOf = hdr => `${hdr.folder?.URI}#${hdr.messageKey}`;
      const keys = new Set(shown.map(keyOf));
      const ids = new Set(shown.map(hdr => hdr.messageId).filter(Boolean));
      return all.filter(hdr => keys.has(keyOf(hdr)) || !ids.has(hdr.messageId));
    };
    // Löschen und Spam treffen nur die gezeigten Zeilen: Thunderbird führt sie in der Ansicht selbst aus, und was sie
    // auch aufgeklappt nicht zeigt, bleibt liegen. Nicht nachholen: Löschen in zwei Schritten ginge auch los, wenn Thunderbird
    // gerade nicht löscht, und bräuchte zweimal Rückgängig
    const SHOWN_ONLY = new Set(["cmd_deleteMessage", "cmd_shiftDeleteMessage", "cmd_markAsJunk", "cmd_markAsNotJunk"]);
    // die übrigen Befehle fragen gDBView.getSelectedMsgHdrs() und bekommen dort genau die Mails kept. gDBView liest
    // gViewWrapper.dbView, dort steht so lange ein Stellvertreter. Sein Ziel ist ein leeres Objekt: die Eigenschaften der
    // echten Ansicht sind fest, ein Proxy darauf dürfte nichts anderes liefern. Was ein Befehl anders erledigt (Thunderbird
    // vor 162: doCommand), läuft an der echten Ansicht, also nur mit den gezeigten Zeilen
    const commandWithRest = (view, kept, run) => {
      const wrapper = win.gViewWrapper;
      const standIn = new Proxy({}, {
        get: (_, key) => (key == "getSelectedMsgHdrs" ? () => [...kept] : typeof view[key] == "function" ? view[key].bind(view) : view[key]),
        has: (_, key) => key in view,
        set: (_, key, value) => {
          view[key] = value;
          return true;
        },
      });
      wrapper.dbView = standIn;
      try {
        return run();
      } finally {
        if (wrapper.dbView === standIn) {
          wrapper.dbView = view;
        }
      }
    };
    // Mails der Auswahl, alle und ohne die ausgeblendeten Kopien; nur kurz nachsehen, danach ist alles wieder zugeklappt
    const peekSelection = (view, tree) => {
      const all = [...view.getSelectedMsgHdrs()];
      const current = currentHdr(view, tree);
      const roots = spread(view, tree);
      try {
        return { all, kept: withoutCopies(all, [...view.getSelectedMsgHdrs()]) };
      } finally {
        fold(view, tree, roots, current);
      }
    };
    let busy = false;
    const restore = [];
    // Ziehen mit dem Finger (hookTouchMailDrag) verschiebt selbst: Mails der Auswahl ohne die ausgeblendeten Kopien, nach
    // derselben Regel wie mit der Maus (peekSelection); null, wenn keine Unterhaltung mit Kopie gewählt ist
    win.__mcShownSelection = () => {
      const view = win.gDBView, tree = win.threadTree;
      if (!pickedCopies(view, tree)) {
        return null;
      }
      return peekSelection(view, tree).kept;
    };
    restore.push(() => delete win.__mcShownSelection);
    // „Kein Spam“ führt Thunderbird in einer eigenen Tabelle, die doCommand zuerst fragt: als Eintrag dieser Tabelle umhüllen
    const viewCommands = win.commandController._viewCommands, NOT_JUNK = "cmd_markAsNotJunk";
    if (viewCommands && NOT_JUNK in viewCommands && !(NOT_JUNK in table)) {
      const type = viewCommands[NOT_JUNK];
      const notJunk = () => win.gDBView.doCommand(type);
      table[NOT_JUNK] = notJunk;
      delete viewCommands[NOT_JUNK];
      restore.push(() => {
        viewCommands[NOT_JUNK] = type;
        if (table[NOT_JUNK] === notJunk) {
          delete table[NOT_JUNK];
        }
      });
    }
    for (const name of names) {
      const orig = table[name];
      if (typeof orig != "function") {
        continue;
      }
      const wrapped = function (...args) {
        const view = win.gDBView, tree = win.threadTree;
        let roots = [], current = null, all = null, kept = null;
        try {
          // (numSelected > count: mindestens eine zugeklappte Unterhaltung ist gewählt; erst ohne Aufklappen prüfen,
          // ob eine davon eine Kopie enthält, sonst fragte beim Löschen danach Thunderbird noch einmal, Ä11)
          if (!busy && pickedCopies(view, tree)) {
            if (name == "cmd_deleteMessage" || name == "cmd_shiftDeleteMessage") {
              const { MailUtils } = ChromeUtils.importESModule("resource:///modules/MailUtils.sys.mjs");
              const folder = win.gFolder || view.hdrForFirstSelectedMessage?.folder;
              const shift = name == "cmd_shiftDeleteMessage";
              const ask = collapsedDeleteAsk({
                shift,
                trash: !!folder?.isSpecialFolder(Ci.nsMsgFolderFlags.Trash, true),
                warnTrash: Services.prefs.getBoolPref("mail.warn_on_delete_from_trash", true),
                warnShift: Services.prefs.getBoolPref("mail.warn_on_shift_delete", true),
                warnCollapsed: Services.prefs.getBoolPref("mail.warn_on_collapsed_thread_operation", true),
              });
              if (ask && !MailUtils.confirmDelete(shift, view, win.gFolder)) {
                return undefined;
              }
            }
            all = SHOWN_ONLY.has(name) ? null : [...view.getSelectedMsgHdrs()];
            current = currentHdr(view, tree);
            roots = spread(view, tree);
          }
        } catch (e) {
          log("collapsed command error", String(e).slice(0, 160));
        }
        if (!roots.length) {
          return orig.apply(this, args);
        }
        try {
          // (nur wenn außer den gezeigten Zeilen noch Mails dazugehören)
          const shown = all && win.gViewWrapper?.dbView === view ? [...view.getSelectedMsgHdrs()] : null;
          const rest = shown && withoutCopies(all, shown);
          kept = rest?.length > shown?.length ? rest : null;
        } catch (e) {
          log("collapsed command rest error", String(e).slice(0, 160));
        }
        busy = true;
        try {
          const run = () => orig.apply(this, args);
          return kept ? commandWithRest(view, kept, run) : run();
        } finally {
          busy = false;
          try {
            fold(view, tree, roots, current);
          } catch (e) {
            log("collapsed command fold error", String(e).slice(0, 160));
          }
        }
      };
      table[name] = wrapped;
      restore.push(() => {
        if (table[name] === wrapped) {
          table[name] = orig;
        }
      });
    }
    // Ziehen: Thunderbird legt jede Mail der Auswahl in event.dataTransfer. Aufgeklappt bleiben darf die Unterhaltung dabei
    // nicht (die gezogene Zeile stünde woanders), deshalb nur kurz nachsehen (peekSelection) und die ausgeblendeten
    // Kopien beim Füllen auslassen; Thunderbird zählt die Mails in der Reihenfolge von getSelectedMsgHdrs. Rückgabe: Ereignis für Thunderbird; null, wenn es nichts auszulassen gibt
    const collapsedDrag = event => {
      const view = win.gDBView, tree = win.threadTree;
      const row = event.target?.closest?.('tr[is^="thread-"]');
      if (!view || !tree || !row || win.gViewWrapper?.isExpandedGroupedByHeaderAtIndex(row.index)) {
        return null;
      }
      if (!tree.selectedIndices.includes(row.index)) {
        if (event.ctrlKey || event.shiftKey) {
          return null;
        }
        tree.selectedIndex = row.index; // wie Thunderbird: eine nicht gewählte Zeile zuerst wählen
      }
      if (!pickedCopies(view, tree)) {
        return null;
      }
      const { all, kept } = peekSelection(view, tree);
      const keep = new Set(kept);
      let count = 0;
      const place = all.map(hdr => (keep.has(hdr) ? count++ : -1));
      if (!count || count == all.length) {
        return null;
      }
      const through = (obj, own) => new Proxy(obj, {
        get: (t, key) => (key in own ? own[key] : typeof t[key] == "function" ? t[key].bind(t) : t[key]),
        set: (t, key, value) => {
          t[key] = value;
          return true;
        },
      });
      const dataTransfer = through(event.dataTransfer, {
        mozSetDataAt(type, data, index) {
          if (place[index] >= 0) {
            event.dataTransfer.mozSetDataAt(type, data, place[index]);
          }
        },
      });
      // das Bild am Zeiger nennt sonst die Zahl mit den Kopien
      const image = () => {
        if (count == 1) {
          const box = row.getBoundingClientRect();
          event.dataTransfer.setDragImage(row, event.clientX - box.x, event.clientY - box.y);
        } else {
          ChromeUtils.importESModule("moz-src:///comm/mail/modules/DragUtils.sys.mjs").DragUtils.setMultiDragImage(event, count);
        }
      };
      return { event: through(event, { dataTransfer }), image };
    };
    if (typeof win.threadPane?._onDragStart == "function") {
      restore.push(wrapFn(win.threadPane, "_onDragStart", orig => function (event) {
        let drag = null;
        try {
          drag = collapsedDrag(event);
        } catch (e) {
          log("collapsed drag error", String(e).slice(0, 160));
        }
        const result = orig.call(this, drag ? drag.event : event);
        try {
          drag?.image();
        } catch (e) {
          log("collapsed drag image error", String(e).slice(0, 160));
        }
        return result;
      }).restore);
    }
    // Mails, die Thunderbird bei der zugeklappten Zeile i nimmt (bei Schnellfilter oder „Ungelesene“ nicht die ganze
    // Unterhaltung). Ohne getCollapsedMsgHdrsAt (bis Thunderbird 161, auch ESR 153) die Zeile dafür allein wählen;
    // die Auswahl stellt der Aufrufer zurück
    const hdrsAtRow = (view, tree, i) => {
      if (typeof view.getCollapsedMsgHdrsAt == "function") {
        return [...view.getCollapsedMsgHdrsAt(i)];
      }
      tree.setSelectedIndices([i], true);
      return [...view.getSelectedMsgHdrs()];
    };
    // Stern auf der Karte: Thunderbird nimmt alle Mails der Unterhaltung in dieser Zeile (hdrsAtRow), gewählt oder nicht. Vor
    // seinem Empfänger (Capture) die ausgeblendeten Kopien bestimmen und nur die übrigen umstellen; gibt es nichts
    // auszulassen, macht es Thunderbird selbst
    const onFlag = event => {
      const view = win.gDBView, tree = win.threadTree, i = event.detail?.index;
      try {
        if (!view || !(i >= 0) || !collapsedWithCopies(view, i)) {
          return;
        }
        const picked = tree.selectedIndices, current = tree.currentIndex, before = view.rowCount;
        const flagged = view.getMsgHdrAt(i).isFlagged, shown = [];
        let all = [];
        try {
          all = hdrsAtRow(view, tree, i);
          view.toggleOpenState(i);
          try {
            for (let k = i; k <= i + view.rowCount - before; k++) {
              if (k == i || !self.isDuplicateIndex(view, k)) {
                shown.push(view.getMsgHdrAt(k));
              }
            }
          } finally {
            view.toggleOpenState(i);
          }
        } finally {
          tree.setSelectedIndices(picked, true);
          if (tree.currentIndex != current) {
            putCurrent(tree, current);
          }
        }
        const kept = withoutCopies(all, shown);
        if (kept.length == all.length) {
          return;
        }
        // (selbst nach Ordnern trennen: MailUtils.batchByFolder fehlt in Thunderbird 159)
        const byFolder = new Map();
        for (const hdr of kept) {
          byFolder.set(hdr.folder, [...(byFolder.get(hdr.folder) || []), hdr]);
        }
        event.stopImmediatePropagation();
        byFolder.forEach((hdrs, folder) => folder.markMessagesFlagged(hdrs, !flagged));
      } catch (e) {
        log("collapsed star error", String(e).slice(0, 160));
      }
    };
    const flagTree = win.threadTree;
    flagTree?.addEventListener?.("toggle-flag", onFlag, true);
    restore.push(() => flagTree?.removeEventListener?.("toggle-flag", onFlag, true));
    table.__mcCollapsed = true;
    this.addWinRestorer(win, () => {
      // (rückwärts: „Kein Spam“ erst aus der Hülle nehmen, dann an seinen Platz zurück)
      restore.reverse().forEach(fn => fn());
      delete table.__mcCollapsed;
    });
  }

  // Ansicht „Send Later“: nach Sendezeit sortiert, die nächste oben; Öffnen bearbeitet
  // den Entwurf wie im Ordner „Entwürfe“ (Thunderbird erkennt Entwürfe am gezeigten Ordner)
  hookScheduledView(win) {
    const listener = win.dbViewWrapperListener, cc = win.commandController;
    if (!listener || !cc || listener.__mcScheduled) {
      return;
    }
    const T = Ci.nsMsgViewSortType, COLUMN = "mcSendAt";
    const shown = () => this.isScheduledFolder(win.gFolder);
    const handler = {
      QueryInterface: ChromeUtils.generateQI(["nsIMsgCustomColumnHandler"]),
      getCellText: hdr => String(SendLater.scheduledAt(hdr)),
      getSortStringForRow: hdr => String(SendLater.scheduledAt(hdr)),
      getSortLongForRow: hdr => Math.floor(SendLater.scheduledAt(hdr) / 1000),
      isString: () => false,
    };
    const arrange = () => {
      const wrapper = win.gViewWrapper, view = wrapper?.dbView;
      if (!view || !shown()) {
        return;
      }
      view.addColumnHandler(COLUMN, handler);
      const bySendTime = order => {
        view.curCustomColumn = COLUMN;
        view.sort(T.byCustom, order);
        // nach außen und gespeichert „nach Datum“: das Sortiermenü hakt „Date“ an, und ohne halo.spaces kennt
        // Thunderbird die eigene Sortierung nicht
        wrapper._sort = [[T.byDate, order]];
        win.gFolder.msgDatabase.dBFolderInfo.sortType = T.byDate;
      };
      // „Date“ im Sortiermenü meint hier die Sendezeit
      wrapper.sort = function (column, order) {
        if (column != "dateCol" || this.dbView != view) {
          return Object.getPrototypeOf(this).sort.call(this, column, order);
        }
        (win.__mcSortUmbau ?? (run => run()))(() => {
          bySendTime(order);
          this.listener.onSortChanged();
        });
        return undefined;
      };
      bySendTime(Ci.nsMsgViewSortOrder.ascending);
    };
    const origCreated = listener.onCreatedView;
    const created = function (...args) {
      const result = origCreated.apply(this, args);
      try {
        arrange();
      } catch (e) {
        log("scheduled view error", e);
      }
      return result;
    };
    listener.onCreatedView = created;
    listener.__mcScheduled = true;
    const origEnabled = cc.isCommandEnabled;
    const enabled = function (command, ...rest) {
      return command == "cmd_editDraftMsg" && shown() ? win.gDBView?.numSelected >= 1 : origEnabled.call(this, command, ...rest);
    };
    cc.isCommandEnabled = enabled;
    // jeden Entwurf mit seinem eigenen Ordner öffnen: mit dem Suchordner nähme Thunderbird die Identität des ersten
    // Kontos und legte den Entwurf beim Sichern dort ab
    const origDo = cc.doCommand;
    const run = function (command, event, ...rest) {
      if (command != "cmd_editDraftMsg" || !shown()) {
        return origDo.call(this, command, event, ...rest);
      }
      const F = Ci.nsIMsgCompFormat;
      for (const hdr of win.gDBView?.getSelectedMsgHdrs() || []) {
        win.top.ComposeMessage(Ci.nsIMsgCompType.Draft, event?.shiftKey ? F.OppositeOfDefault : F.Default, hdr.folder, [hdr.folder.getUriForMsg(hdr)]);
      }
      return undefined;
    };
    cc.doCommand = run;
    this.addWinRestorer(win, () => {
      if (listener.onCreatedView === created) {
        listener.onCreatedView = origCreated;
      }
      if (cc.isCommandEnabled === enabled) {
        cc.isCommandEnabled = origEnabled;
      }
      if (cc.doCommand === run) {
        cc.doCommand = origDo;
      }
      delete listener.__mcScheduled;
    });
    // beim Start schon gezeigt: vor dem Anmelden des Suchbegriffs blieb die Liste leer
    this.scheduledTerm();
    this.attachmentTerm();
    if (shown()) {
      win.gViewWrapper?.refresh();
    }
  }

  // Thunderbird zeigt „No message found“, sobald die Liste keine Zeile hat –
  // auch solange es den Ordner noch gar nicht geöffnet hat (beim Start) oder
  // noch lädt bzw. durchsucht. data-mc-loaded an der Liste sagt „fertig
  // geladen“; ohne das Merkmal hält userChrome.css den Hinweis zurück (höchstens
  // 10 s, falls das Signal ausbleibt). Thunderbird meldet „showplaceholder“ bei
  // jedem Neuzeichnen der leeren Liste, auch nach dem Laden
  hookListPlaceholder(win) {
    const tree = win.threadTree;
    const mark = () => {
      // (Xray-Hülle: Getter wie „searching“ nur am Objekt der Seite sichtbar)
      const page = win.wrappedJSObject || win;
      const view = page.gViewWrapper;
      tree.toggleAttribute("data-mc-loaded",
        !!view && !view.searching && !!page.dbViewWrapperListener?.allMessagesLoaded);
    };
    mark();
    tree.addEventListener("showplaceholder", mark);
    this.addWinRestorer(win, () => {
      tree.removeEventListener("showplaceholder", mark);
      tree.removeAttribute("data-mc-loaded");
    });
  }

  patch(win, attempt) {
    // Merkmal an der Seite selbst: lädt Thunderbird die Mailansicht neu, bleibt
    // das Fensterobjekt dasselbe, die Seite (und ihre Karten) aber ist neu
    if (win.closed || (this.windows.has(win) && win.document?.__mcPatched)) {
      return;
    }
    const Card = win.customElements?.get("thread-card");
    if (!Card || !win.threadPane || !win.threadTree) {
      if (attempt < 100) {
        win.setTimeout(() => this.patch(win, attempt + 1), 200);
      } else {
        log("patch gave up", { card: !!Card, threadPane: !!win.threadPane, threadTree: !!win.threadTree });
      }
      return;
    }
    this.windows.add(win);
    const doc = win.document;
    doc.__mcPatched = true;
    // Nebenschritte einzeln absichern: ein Fehler darin darf das Einrichten
    // der Karten nicht abbrechen (sonst fehlen Bilder, Vorschau und Knöpfe)
    const safely = (name, fn) => {
      try {
        fn();
      } catch (e) {
        log("patch step error", name, e);
      }
    };
    safely("mail context", () => this.hookMailContext(doc));
    safely("folder context", () => hookFolderContextExtras(doc.defaultView, { push: fn => this.addWinRestorer(doc.defaultView, fn) }));
    safely("touch menu", () => {
      const restorers = { push: fn => this.addWinRestorer(doc.defaultView, fn) };
      hookTouchMenu(win.threadTree, restorers);
      hookTouchMenu(win.folderTree, restorers);
    });
    if (Services.prefs.getBoolPref(TOUCH_DRAG_PREF, false)) {
      safely("touch mail drag", () => hookTouchMailDrag(doc.defaultView, { push: fn => this.addWinRestorer(doc.defaultView, fn) }));
    }
    safely("archive account", () => hookArchiveAccount(doc.defaultView, { push: fn => this.addWinRestorer(doc.defaultView, fn) }));
    safely("dialog box", () => shareDialogBox(win, { push: fn => this.addWinRestorer(win, fn) }));
    safely("view choice", () => this.hookViewChoice(doc));
    safely("sort menu", () => this.hookSortMenu(doc));
    safely("unread filter", () => this.hookUnreadFilter(win));
    safely("open thread", () => this.hookOpenThread(win));
    safely("collapsed commands", () => this.hookCollapsedCommands(win));
    safely("scheduled view", () => this.hookScheduledView(win));
    safely("tag colors", () => TagColors.attach(win, fn => this.addWinRestorer(win, fn)));
    safely("remind menu", () => Remind.hookMenu(win.document));
    safely("follow up", () => FollowUp.hook(win));
    safely("arrivals", () => this.hookArrivals(win));
    safely("star button", () => {
      // Stern-Knopf der Symbolleiste folgt der Auswahl („select“ der
      // Mailliste steigt nicht auf – darum in der Capture-Phase)
      const onSelect = () => this.updateStarButton(win.browsingContext?.topChromeWindow);
      for (const type of ["select", "folderURIChanged"]) {
        win.addEventListener(type, onSelect, true);
      }
      this.addWinRestorer(win, () => {
        for (const type of ["select", "folderURIChanged"]) {
          win.removeEventListener(type, onSelect, true);
        }
      });
    });
    safely("conversation", () => this.hookConversation(win));
    safely("empty pane", () => this.hookEmptyPane(win));
    safely("list placeholder", () => this.hookListPlaceholder(win));
    safely("space key", () => this.hookSpaceKey(win));
    safely("stray delete", () => this.hookStrayDelete(win));
    safely("scroll watch", () => {
      const onScroll = () => (this.lastListScroll = Date.now());
      win.threadTree.addEventListener("scroll", onScroll, { passive: true, capture: true });
      this.addWinRestorer(win, () => win.threadTree?.removeEventListener("scroll", onScroll, { capture: true }));
    });
    safely("grip yields", () => {
      // Die Greifzone der Trennlinien ragt 4 px in die Fläche davor (Fingerbedienung)
      // und läge dort über dem Rand der Scrollleiste: solange eine Liste gerade
      // gescrollt wurde bzw. der Zeiger danach auf ihrer Leiste steht, gewinnt die
      // Leiste (Klasse mc-bar-wins, die Zone greift dann nur nach hinten), sonst
      // die Trennlinie (wie macOS)
      const root = doc.documentElement;
      let timer = null, last = null, px = -1, py = -1;
      const check = () => {
        timer = null;
        const r = last?.isConnected ? last.getBoundingClientRect() : null;
        if (r && px >= r.right - 10 && px <= r.right && py >= r.top && py <= r.bottom) {
          timer = win.setTimeout(check, 300);
          return;
        }
        root.classList.remove("mc-bar-wins");
      };
      const onScroll = e => {
        if (!(e.target instanceof win.Element)) return;
        last = e.target;
        root.classList.add("mc-bar-wins");
        if (timer) win.clearTimeout(timer);
        timer = win.setTimeout(check, 1200);
      };
      const onMove = e => ((px = e.clientX), (py = e.clientY));
      const onOut = e => !e.relatedTarget && ((px = -1), (py = -1));
      doc.addEventListener("scroll", onScroll, { passive: true, capture: true });
      doc.addEventListener("mousemove", onMove, { passive: true, capture: true });
      doc.addEventListener("mouseout", onOut, { passive: true, capture: true });
      this.addWinRestorer(win, () => {
        doc.removeEventListener("scroll", onScroll, { capture: true });
        doc.removeEventListener("mousemove", onMove, { capture: true });
        doc.removeEventListener("mouseout", onOut, { capture: true });
        if (timer) win.clearTimeout(timer);
        root.classList.remove("mc-bar-wins");
      });
    });
    safely("account rows", () => colorAccountRows(doc, { push: fn => this.addWinRestorer(win, fn) }));
    safely("status piece", () => {
      // Balken und Text unten in der Seitenleiste (statusbaustein.js); Zustand am Hauptfenster
      const top = win.browsingContext?.topChromeWindow;
      const off = statusStueck(win, top && statusAnmelden(top, fn => this.addWinRestorer(top, fn)));
      this.addWinRestorer(win, off);
    });
    safely("search pause", () => this.hookSearchPause(win));
    safely("search stages", () => this.hookSearchStages(win));
    const mb = win.messageBrowser?.contentDocument;
    if (mb?.readyState == "complete") {
      safely("message context", () => this.hookMailContext(mb));
      safely("message header", () => this.hookHeaderAvatar(mb));
      safely("message tag shield", () => TagColors.attachHeader(mb.defaultView, fn => this.addWinRestorer(mb.defaultView, fn)));
      safely("address search", () => this.hookAddressSearch(mb));
      safely("find bar", () => hookFindbarDone(mb));
      safely("message edge", () => hookMessageScrollEdge(mb, { push: fn => this.addWinRestorer(mb.defaultView, fn) }));
      safely("dark switch", () => hookDarkSwitch(mb.defaultView, { push: fn => this.addWinRestorer(mb.defaultView, fn) }));
      safely("message search pause", () => this.hookMessageSearchPause(mb));
    }
    safely("scroll edge", () => hookScrollEdge(doc, "#threadTree, #mcConversation", { push: fn => this.addWinRestorer(win, fn) }));
    const threadPane = win.threadPane;

    // Die echten Thunderbird-Funktionen am Fenster merken. So überschreibt
    // eine neue Version beim Aktualisieren nie die Hülle der alten, und die
    // alte stellt beim Beenden nichts zurück, was ihr nicht mehr gehört.
    const reg = (win.__mailCards ??= {
      fill: Card.prototype.fillRow,
      density: threadPane.densityChange,
      owner: null,
    });
    const TableRow = win.customElements.get("thread-row");
    reg.rowFill ??= TableRow?.prototype.fillRow;
    const token = (this.token ??= Symbol("mail-cards"));
    reg.owner = token;

    doc.getElementById(STYLE_ID)?.remove();
    const style = doc.createElement("style");
    style.id = STYLE_ID;
    style.textContent = this.cardStyle();
    doc.head.appendChild(style);

    const enhancer = this;
    let decorateErrors = 0;
    const fill = function () {
      if (rowGone(this)) {
        return;
      }
      reg.fill.call(this);
      try {
        enhancer.decorate(win, this);
      } catch (e) {
        if (decorateErrors++ < 5) {
          log("decorate error", e);
        }
      }
    };
    Card.prototype.fillRow = fill;

    const density = async function (...args) {
      // unter Linux vorweg: fontScale() berichtigt dort die Standardgröße, mit der Thunderbird gleich rechnet. Danach
      // gerufen, galten für Thunderbirds Höhe und den Ausgleich unten zwei Größen (Karte 66 statt 72 px)
      const linuxPx = Services.appinfo.OS == "Linux" ? linuxListFont() : 0;
      await reg.density.apply(this, args);
      // bei jedem Aufruf neu: die Zeilenzahl lässt sich im Betrieb ändern
      const extra = enhancer.previewLines ? enhancer.previewLines * 16 + 10 : 0;
      // größere Schrift (≡ → Schriftgröße): Thunderbird rechnet mit seiner
      // eigenen Schriftgröße, das Design mit festen Größen mal fontScale() –
      // die ganze Karte wächst deshalb mit diesem Faktor
      const scale = fontScale();
      let base = Card.ROW_HEIGHT;
      if (linuxPx) {
        const fit = linuxRowHeights({ card: base, row: TableRow?.ROW_HEIGHT || 0, rowCount: this.rowCount || 2, size: linuxPx, scale });
        base = fit.card;
        if (TableRow) {
          TableRow.ROW_HEIGHT = fit.row;
        }
      } else if (scale != 1) {
        try {
          const { UIFontSize } = ChromeUtils.importESModule("resource:///modules/UIFontSize.sys.mjs");
          base -= Math.round(1.5 * (this.rowCount || 2) * (UIFontSize.size - UIFontSize.osValue));
        } catch {} // gewollt: ohne Schriftgrößen-Modul bleibt die Grundhöhe
      }
      Card.ROW_HEIGHT = Math.max(Math.round((base + extra) * scale), 52);
      this.mcCardHeight = Card.ROW_HEIGHT; // Kontaktkarten im Adressbuch gleich hoch
    };
    threadPane.densityChange = density;

    // Unterhaltung: Tönung der Antworten folgt der Auswahl (markConversation)
    const convSelect = () => {
      try {
        enhancer.updateConversationSelection(win);
      } catch (e) {
        log("conversation select error", e);
      }
    };
    win.threadTree?.addEventListener("select", convSelect);

    // Ausgeblendete Kopien derselben Mail (data-mc-dup) zählen für Auswahl und Tastatur nicht (director 24.12.2026):
    // aus der Auswahl nehmen; steht die Auswahl nur auf Kopien (Pfeiltaste, Auswahl nach dem Löschen), zur nächsten
    // sichtbaren Zeile in Laufrichtung (dupStep). Gibt zurück, ob die Auswahl geändert wurde
    let dupBusy = false;
    let dupLast = -1;
    const twinOf = (view, i) => twinRow(i,
      k => (view.getFlagsAt(k) & 0x20000000 ? null : view.getMsgHdrAt(k)?.messageId),
      k => enhancer.isDuplicateIndex(view, k));
    // Sortieren und Wiederherstellen der Auswahl lassen die gewählte Fassung zur ausgeblendeten Kopie werden (beide haben
    // dasselbe Datum und tauschen die Plätze): dann die sichtbare Karte derselben Mail wählen, nie eine andere Mail.
    // Findet sich keine, wird die Zeile abgewählt (lieber nichts löschen als das Falsche)
    const dupToTwin = (tree, view) => {
      const picked = tree.selectedIndices;
      if (!picked.some(i => enhancer.isDuplicateIndex(view, i))) {
        return false;
      }
      const visible = i => (enhancer.isDuplicateIndex(view, i) ? twinOf(view, i) : i);
      const cur = tree.currentIndex;
      const next = new Set(picked.map(visible).filter(i => i >= 0));
      const busy = dupBusy;
      dupBusy = true;
      try {
        tree.setSelectedIndices([...next], true);
        if (cur >= 0 && visible(cur) >= 0) {
          tree.currentIndex = visible(cur);
        }
      } finally {
        dupBusy = busy;
      }
      return true;
    };
    const dupSelect = () => {
      const tree = win.threadTree;
      const view = tree?.view;
      if (dupBusy || !view) {
        return false;
      }
      let changed = false;
      try {
        if (win.threadPane?._selectionIsBeingRestored) {
          changed = dupToTwin(tree, view);
        }
        dupBusy = true;
        const isDup = k => enhancer.isDuplicateIndex(view, k);
        const picked = tree.selectedIndices;
        const dups = picked.filter(isDup);
        if (dups.length) {
          const cur = tree.currentIndex;
          if (dups.length < picked.length) {
            dups.forEach(i => tree.toggleSelectionAtIndex(i, false, true));
            changed = true;
            // toggleSelect verstellt den Tastatur-Platz auf die abgewählte Zeile (TB TreeSelection.mjs 209); zurückstellen
            // wie Thunderbird selbst (about3Pane.js 4879–4883). Stand er auf einer Kopie (Umschalt+Pfeil), weiter zur
            // nächsten sichtbaren Zeile in Laufrichtung und sie mitwählen, sonst bleibt Umschalt+Pfeil vor der Kopie hängen
            let to = cur;
            if (dups.includes(cur)) {
              to = dupStep(view.rowCount, cur, cur < dupLast ? -1 : 1, isDup);
              if (to >= 0 && !tree.selectedIndices.includes(to)) {
                tree.toggleSelectionAtIndex(to, true, true);
              }
            }
            if (to >= 0 && to == cur) {
              // nur zurückstellen, ohne zu rollen: der Setter der Liste rollt immer zur Zeile, nach ⌘A weit weggerollt
              // spränge die Liste sonst zur gewählten Karte
              tree._selection.currentIndex = to;
              tree._updateCurrentIndexClasses();
            } else if (to >= 0) {
              tree.currentIndex = to;
            }
          } else {
            const k = dupStep(view.rowCount, cur, cur < dupLast ? -1 : 1, isDup);
            if (k >= 0) {
              tree.selectedIndex = k;
              tree.scrollToIndex?.(k);
              changed = true;
            }
          }
        }
        dupLast = tree.currentIndex;
      } catch (e) {
        log("dup select error", e);
      } finally {
        dupBusy = false;
      }
      return changed;
    };
    // vor Thunderbirds eigenem „select“-Lauscher (lädt die Mail rechts) bereinigen: darum onSelectionChanged der Liste
    // umhüllen, alle Auswahlwege laufen dort durch
    const dupTree = win.threadTree;
    const dupOwn = dupTree && Object.prototype.hasOwnProperty.call(dupTree, "onSelectionChanged");
    const origChanged = dupTree?.onSelectionChanged;
    if (typeof origChanged == "function") {
      dupTree.onSelectionChanged = function (delaySelect = false, suppressEvent = false) {
        if (dupBusy) {
          return; // Änderungen der Bereinigung selbst: das äußere Ereignis folgt einmal, mit dem fertigen Stand
        }
        const changed = dupSelect();
        // hat die Bereinigung die Auswahl geändert, muss Thunderbird es erfahren, auch wenn der Aufrufer kein Ereignis
        // wollte (Wiederherstellen nach Sortieren, Ansichtswechsel, Rechtsklick), sonst träfe Entf die falsche Mail
        return origChanged.call(this, delaySelect, changed ? false : suppressEvent);
      };
    }
    // gewählte Mails über jedes Umsortieren behalten (sortAuswahl)
    const sortWache = sortAuswahl(win, {
      // sichtbare Zeile zur Zeile i (bei einer ausgeblendeten Kopie die Karte derselben Mail), -1: keine
      sichtbar: (view, i) => (enhancer.isDuplicateIndex(view, i) ? twinOf(view, i) : i),
      // Auswahl setzen, ohne dass die Bereinigung der Kopien (dupSelect) dazwischenkommt
      still: run => {
        const busy = dupBusy;
        dupBusy = true;
        try {
          run();
        } finally {
          dupBusy = busy;
        }
      },
    });
    const umzugLoesen = umzugAuswahl(win, sortWache);
    // nach jedem Sortieren gezeigte und gewählte Mail abgleichen (sortAbgleich); Thunderbird ruft onSortChanged danach
    const sortListener = win.dbViewWrapperListener;
    const sortOwn = !!sortListener && Object.prototype.hasOwnProperty.call(sortListener, "onSortChanged");
    const origSorted = sortListener?.onSortChanged;
    if (typeof origSorted == "function") {
      sortListener.onSortChanged = function (...args) {
        const result = origSorted.apply(this, args);
        try {
          const tree = win.threadTree;
          const view = win.gDBView;
          const shown = win.messageBrowser?.contentWindow?.gMessage;
          if (!sortWache.waehlen() && tree && view) {
            const keyOf = hdr => (hdr ? `${hdr.folder?.URI}#${hdr.messageKey}` : null);
            const picked = tree.selectedIndices.map(i => keyOf(view.getMsgHdrAt(i)));
            let row = shown ? view.findIndexOfMsgHdr(shown, false) : -1;
            if (row >= 0 && enhancer.isDuplicateIndex(view, row)) {
              row = twinOf(view, row);
            }
            const action = shown ? sortAbgleich(keyOf(shown), picked, row) : "keine";
            if (action == "waehlen") {
              tree.selectedIndex = row;
              tree.scrollToIndex?.(row);
            } else if (dupToTwin(tree, view) || action == "ereignis") {
              tree.onSelectionChanged();
            }
          }
        } catch (e) {
          log("sort sync error", e);
        }
        return result;
      };
    }
    this.addWinRestorer(win, () => {
      umzugLoesen();
      sortWache.loesen();
      if (typeof origSorted == "function") {
        if (sortOwn) {
          sortListener.onSortChanged = origSorted;
        } else {
          delete sortListener.onSortChanged;
        }
      }
      if (typeof origChanged == "function") {
        if (dupOwn) {
          dupTree.onSelectionChanged = origChanged;
        } else {
          delete dupTree.onSelectionChanged;
        }
      }
      win.threadTree?.removeEventListener("select", convSelect);
      delete win.__mcConvSel;
      for (const el of doc.querySelectorAll("#threadTree [data-mc-conv-sel], #threadTree [data-mc-count]")) {
        el.removeAttribute("data-mc-conv-sel");
        el.removeAttribute("data-mc-count");
      }
    });

    // Tageswechsel (Mitternacht, Aufwachen nach Mitternacht): „Heute“/„Gestern“ der sichtbaren Karten neu schreiben.
    // Thunderbird zeichnet die Liste dann nur bei gruppierter Sortierung neu (refreshGroupedBySortView)
    let metronome = null;
    const dayTurn = () => {
      try {
        win.threadTree?.invalidate();
      } catch (e) {
        log("day change redraw error", e);
      }
    };
    try {
      metronome = ChromeUtils.importESModule("resource:///modules/CalMetronome.sys.mjs").CalMetronome;
      metronome.on("day", dayTurn);
    } catch {} // gewollt: Thunderbird ohne dieses Modul, dann wie bisher
    const dayOff = () => metronome?.off("day", dayTurn);
    win.addEventListener("unload", dayOff, { once: true });
    this.addWinRestorer(win, () => {
      dayOff();
      win.removeEventListener("unload", dayOff);
    });

    // Die Tabellenansicht ist gestrichen (Maintainer 25.11.2026): Thunderbirds
    // Tabellenzeile bleibt unverändert (eine frühere Version hatte sie getönt)
    if (TableRow && reg.rowFill) {
      TableRow.prototype.fillRow = reg.rowFill;
    }

    this.addWinRestorer(win, () => {
      if (reg.owner !== token) {
        return; // eine neuere Version hat übernommen
      }
      Card.prototype.fillRow = reg.fill;
      if (TableRow && reg.rowFill) {
        TableRow.prototype.fillRow = reg.rowFill;
      }
      threadPane.densityChange = reg.density;
      delete win.__mailCards;
      style.remove();
      for (const el of doc.querySelectorAll(".mc-avatar, .mc-preview")) {
        el.remove();
      }
      threadPane.updateThreadItemSize();
    });

    this.trackToolbarOffset(win);
    this.hookToolbarReset(win.browsingContext?.topChromeWindow);
    this.hookTodayBtnCheck(win.browsingContext?.topChromeWindow);
    this.hookToolbarMenu(win.browsingContext?.topChromeWindow);
    this.decorateFolders(win);
    this.hookFolderEvents(win);

    win.addEventListener("unload", () => this.windows.delete(win), {
      once: true,
    });
    threadPane.updateThreadItemSize();
    log("patched about:3pane", { attempt, rows: win.threadTree?.view?.rowCount ?? null, folder: win.gFolder?.URI || null });
  }

  // Kopfzeile über der Mailliste aktuell halten: bei Ordnerwechsel und wenn
  // sich die Anzahl ändert (auch wenn Thunderbirds eigene Kopfzeile aus ist)
  hookFolderEvents(win) {
    const top = win.browsingContext?.topChromeWindow;
    const tph = win.threadPaneHeader;
    if (!top || !tph || tph.__mcHooked) {
      return;
    }
    const self = this;
    const update = () => win.setTimeout(() => self.updateListHeader(top), 0);
    const origSelected = tph.onFolderSelected;
    const origCount = tph.updateMessageCount;
    tph.onFolderSelected = function (...args) {
      update();
      return origSelected.apply(this, args);
    };
    tph.updateMessageCount = function (...args) {
      update();
      return origCount.apply(this, args);
    };
    tph.__mcHooked = true;
    win.addEventListener("folderURIChanged", update);
    // laufende Suche: Thunderbird meldet die Anzahl des Suchordners erst am
    // Ende der Suche – über viele (IMAP-)Postfächer stand bis dahin „0 results“
    // über einer Liste voller Treffer. Darum bei jeder Änderung der Zeilen
    // nachziehen (gesammelt, höchstens alle 150 ms)
    const jsTree = win.threadPane?._jsTree;
    let rowsTimer = null;
    const rowsChanged = () => {
      if (!rowsTimer && self.isSearchFolder(win.gFolder)) {
        rowsTimer = win.setTimeout(() => {
          rowsTimer = null;
          self.updateListHeader(top);
        }, 150);
      }
    };
    const origRows = jsTree?.rowCountChanged;
    const origInvalidate = jsTree?.invalidate;
    if (origRows && origInvalidate) {
      jsTree.rowCountChanged = function (...args) {
        rowsChanged();
        return origRows.apply(this, args);
      };
      jsTree.invalidate = function (...args) {
        rowsChanged();
        return origInvalidate.apply(this, args);
      };
    }
    // anderen Ordner gewählt, während gesucht wurde: wie Apple Mail dort
    // weitersuchen (Sammelordner: wieder in allen Postfächern)
    const leave = () => {
      // Befehl aus dem Ordnermenü läuft noch: erst danach weitersuchen
      if (top.__mcHoldSearch) {
        top.__mcSearchLeave = leave;
        return;
      }
      // Suchordner geöffnet: Klammern der Bedingungen wiederherstellen
      if (self.isSearchFolder(win.gFolder)) {
        self.searchGroupView(win);
      }
      // (nur in der Mail-Ansicht der Suche, nicht in einem anderen Tab oder Fenster)
      if ((self.mailSearchTerm || self.mailSearchFilters?.length) && win.gFolder && !self.isSearchFolder(win.gFolder) && self.ownsSearch(win)) {
        self.searchAllMailboxes = false; // Suche aus dem Kontakt: jetzt im gewählten Ordner
        self.searchScopeKey = "folder"; // (Bereich „Search“: das neu gewählte Postfach)
        self.searchPrevURI = win.gFolder.URI;
        self.mailSearch(top, self.mailSearchTerm, win);
      }
      top.__mcSearchPlaceholder?.();
    };
    win.addEventListener("folderURIChanged", leave);
    this.addWinRestorer(win, () => win.removeEventListener("folderURIChanged", leave));
    // Platzhalter der Suche auch bei der Auswahl in der Ordnerliste:
    // scheitert das Öffnen der Ansicht (z. B. „Alle Eingänge“), meldet
    // Thunderbird folderURIChanged nicht
    const selected = () => win.setTimeout(() => top.__mcSearchPlaceholder?.(), 0);
    win.folderTree?.addEventListener("select", selected);
    this.addWinRestorer(win, () => win.folderTree?.removeEventListener("select", selected));
    this.addWinRestorer(win, () => {
      tph.onFolderSelected = origSelected;
      tph.updateMessageCount = origCount;
      if (origRows && origInvalidate) {
        jsTree.rowCountChanged = origRows;
        jsTree.invalidate = origInvalidate;
      }
      win.clearTimeout(rowsTimer);
      delete tph.__mcHooked;
      win.removeEventListener("folderURIChanged", update);
    });
    update();
  }

  // Ordnerliste wie Apple Mail: oben „Favourites“ mit All Inboxes und All
  // Sent, darunter „On My Mac“ und je Konto alle Ordner – mit einheitlichen
  // Namen, Apple-Reihenfolge und ohne Gmails Zwischenebene „[Gmail]“.
  // Einmalig wie Apple Mail: „Sammelordner“ (Alle Eingänge, Alle
  // gesendeten …) oben in der Ordnerliste einschalten. Wer sie danach wieder
  // abschaltet, behält das so.
  enableUnifiedOnce(win, tries = 0, waits = 0) {
    const PREF = "extensions.mailcards.unifiedApplied";
    if (Services.prefs.getBoolPref(PREF, false)) {
      return;
    }
    const pane = win.folderPane;
    if (!pane?.isInitialized) {
      if (tries < 40 && !win.closed) {
        win.setTimeout(() => this.enableUnifiedOnce(win, tries + 1), 500);
      }
      return;
    }
    // Ohne Posteingang (leeres Profil, nur „Lokale Ordner“) wählt Thunderbird beim Start den leeren Sammelordner
    // und sein Öffnen scheitert (NS_ERROR_ILLEGAL_VALUE in nsIMsgDBView.open): dann erst später einschalten
    try {
      const hatPosteingang = MailServices.accounts.allFolders.some(f => f.flags & Ci.nsMsgFolderFlags.Inbox);
      if (!hatPosteingang) {
        // erneut prüfen, bis ein Konto mit Posteingang besteht (neues Konto, Posteingang angelegt); der Abstand wächst,
        // ein neu angelegter Ordner löst die Prüfung aber sofort aus (sonst stünde ein eben angelegter Posteingang bis zu
        // 60 s ohne Sammelordner da)
        if (!win.closed) {
          this.watchNewInbox(win);
          win.clearTimeout(win.__mcUnifiedTimer);
          win.__mcUnifiedTimer = win.setTimeout(() => this.enableUnifiedOnce(win, tries + 1, waits + 1), unifiedWait(waits));
        }
        return;
      }
    } catch (e) {
      log("unified folders inbox check error", e);
    }
    this.unwatchNewInbox(win);
    try {
      const modes = pane.activeModes;
      if (!modes.includes("smart")) {
        pane.activeModes = ["smart", ...modes];
      }
      Services.prefs.setBoolPref(PREF, true);
    } catch (e) {
      log("unified folders error", e);
    }
  }

  // Neuer Ordner (z. B. Posteingang eines neuen Kontos): Prüfung von enableUnifiedOnce gleich neu beginnen, Abstand
  // wieder ab 2 s; ein einziger Listener und ein einziger Zeitgeber je Fenster
  watchNewInbox(win) {
    if (win.__mcUnifiedListener) {
      return;
    }
    const listener = {
      folderAdded: () => {
        if (win.closed) {
          return;
        }
        win.clearTimeout(win.__mcUnifiedTimer);
        // kurz warten: das Merkmal „Posteingang“ steht erst nach dem Anlegen fest
        win.__mcUnifiedTimer = win.setTimeout(() => this.enableUnifiedOnce(win), 300);
      },
    };
    win.__mcUnifiedListener = listener;
    MailServices.mfn.addListener(listener, MailServices.mfn.folderAdded);
    win.addEventListener("unload", () => this.unwatchNewInbox(win), { once: true });
    this.addWinRestorer(win, () => {
      this.unwatchNewInbox(win);
      win.clearTimeout(win.__mcUnifiedTimer);
    });
  }

  unwatchNewInbox(win) {
    if (win.__mcUnifiedListener) {
      MailServices.mfn.removeListener(win.__mcUnifiedListener);
      delete win.__mcUnifiedListener;
    }
  }

  decorateFolders(win) {
    const doc = win.document;
    const tree = doc.getElementById("folderTree");
    if (!tree) {
      return;
    }
    this.enableUnifiedOnce(win);
    const L = appleLabels();
    const ORDER = FOLDER_ORDER;
    const roleOf = folderRole;
    const setText = (el, text) => {
      if (el && text && !L.native && el.textContent != text) {
        el.textContent = text;
      }
    };
    const setAttr = (el, name, on) => {
      if (on && !el.hasAttribute(name)) {
        el.setAttribute(name, "");
      } else if (!on && el.hasAttribute(name)) {
        el.removeAttribute(name);
      }
    };

    const localIsEmpty = () => {
      try {
        return this.localIsEmpty(MailServices.accounts.localFoldersServer?.rootFolder);
      } catch {
        return false;
      }
    };
    // „All Starred“: eigene Zeile, erste der Favoriten, immer sichtbar (starredRow)
    // Tab geht gerade zu (sein Inhalt hängt nicht mehr im Fenster): nichts anlegen
    const gone = () => {
      try {
        return win.closed || !win.browsingContext?.embedderElement?.isConnected;
      } catch {
        return true;
      }
    };
    const retried = new Set();
    // Abschnitt für „Send Later“ und „Starred“: Thunderbirds „Favourites“, sind „Gruppierte Ordner“ aus ein eigener
    // Abschnitt oben (Aufbau wie der Abschnitt „Search“ in mailkarten.js), ohne beide keiner (UxXrM, designer 25.12.2026)
    const favHost = () => {
      const smart = tree.querySelector(':scope > li[data-mode="smart"]');
      let own = tree.querySelector(':scope > li[data-mode="mc-fav"]');
      // (steht die Auswahl noch darin, bleibt der Abschnitt, bis ein anderer Ordner gewählt ist: Thunderbird spränge sonst)
      // („All Starred“ steht immer da, auch ohne markierte Mail: designer 29.12.2026, WHXO8; nur ohne „Lokale Ordner“
      // nicht, dort kann sein Suchordner nicht liegen, starredFolder)
      let starrable = false;
      try {
        starrable = !!MailServices.accounts.localFoldersServer;
      } catch {} // gewollt: ohne „Lokale Ordner“ kein „All Starred“
      const held = !smart && !!own?.querySelector("li.selected");
      if (!held && favouritePlace(!!smart, !!this.scheduledCount, starrable) != "own") {
        own?.remove();
        return smart;
      }
      if (!own) {
        own = doc.createElement("li");
        own.className = "unselectable";
        own.dataset.mode = "mc-fav";
        const head = doc.createElement("div");
        head.className = "mode-container";
        const title = doc.createElement("div");
        title.className = "mode-name";
        if (L.native) {
          doc.l10n?.setAttributes(title, "folder-pane-mode-header-smart");
        } else {
          title.textContent = L.favourites;
        }
        head.append(title);
        own.append(head, doc.createElement("ul"));
        const first = tree.querySelector(':scope > li[data-mode]:not([data-mode="mc-search"])');
        first ? first.before(own) : tree.append(own);
      }
      return own;
    };
    // eigene Zeile unter den Favoriten: attr = Merkmal der Zeile, any = zeigen?, folderFor(anlegen),
    // after = Zeile, hinter der sie steht
    const favouriteRow = (attr, any, folderFor, label, after) => {
      if (gone()) {
        return;
      }
      const smart = favHost();
      // Abschnitt gewechselt („Gruppierte Ordner“ umgeschaltet): Zeile im anderen Abschnitt entfernen
      for (const old of tree.querySelectorAll(`:scope > li[data-mode] > ul > li[${attr}]`)) {
        if (old.parentNode.parentNode != smart) {
          old.remove();
        }
      }
      const folder = folderFor(any);
      let row = smart?.querySelector(`:scope > ul > li[${attr}]`);
      if (!smart || !folder || !win.folderPane?._createFolderRow) {
        return;
      }
      // neuer Mail-Tab: Thunderbird lädt die Ordnerzeilen-Klasse erst nach –
      // vorher entstünde eine leere Zeile ohne ihre Methoden
      if (!row && !win.customElements.get("folder-tree-row")) {
        win.customElements.whenDefined("folder-tree-row").then(() => apply());
        return;
      }
      if (!row) {
        try {
          row = win.folderPane._createFolderRow("smart", folder);
        } catch (e) {
          // (ein Tab, der gerade entsteht oder geht: Thunderbirds Zeile ist noch
          // nicht fertig – einmal kurz später, erst dann melden)
          if (gone()) {
            return;
          }
          if (!retried.has(attr)) {
            retried.add(attr);
            win.setTimeout(() => {
              try {
                favouriteRow(attr, any, folderFor, label, after);
              } catch (err) {
                if (!gone()) {
                  log("favourite row error", attr, err);
                }
              } finally {
                retried.delete(attr);
              }
            }, 500);
            return;
          }
          throw e;
        }
        row.setAttribute(attr, "");
        const list = smart.querySelector(":scope > ul");
        const place = after(list);
        if (place) {
          place.after(row);
        } else if (attr == "data-mc-starred") {
          list?.prepend(row); // „All Starred“ immer als erste Zeile der Favoriten (WHXO8)
        } else {
          list?.append(row);
        }
      }
      // „All Starred“ bleibt die erste Zeile, auch wenn Thunderbird seine Zeilen später davor einfügt (Abschnitt neu
      // aufgebaut); verschoben wird nur, wenn sie nicht vorn steht, sonst änderte jeder Durchlauf die Liste
      if (attr == "data-mc-starred" && row.parentNode?.firstElementChild != row) {
        row.parentNode.prepend(row);
      }
      setAttr(row, "data-mc-hide", !any);
      // (auch in Sprachen mit Thunderbirds eigenen Namen: der Suchordner hat keinen, sonst stünde sein interner Name da)
      const name = row.querySelector(":scope > .container .name");
      if (name && name.textContent != tr(label)) {
        name.textContent = tr(label);
      }
    };
    const sentRow = list => list?.querySelector(':scope > li[data-folder-type="sent"]');
    // geplante Mails: gleich nach „Alle gesendeten“, nur solange etwas geplant ist
    const scheduledRow = () => favouriteRow("data-mc-scheduled", !!this.scheduledCount, any => this.scheduledFolder(any), "Send Later", sentRow);
    // „All Starred“ immer sichtbar als erste Zeile der Favoriten, auch ohne markierte Mail (sonst schöben sich die Zeilen
    // darunter beim ersten Stern nach unten; designer 29.12.2026 mit Entscheid des Maintainers, WHXO8)
    const starredRow = () => favouriteRow("data-mc-starred", true, any => this.starredFolder(any), "All Starred", () => null);
    // „Outbox“: immer letzte Zeile der Favoriten, meist unsichtbar (data-mc-idle) – ihr Platz bleibt frei, so bewegt
    // sich beim Erscheinen und Verschwinden nichts (outboxStep)
    const outboxRow = () => {
      favouriteRow("data-mc-outbox", true, () => SendLater.outbox(), "Outbox", () => null);
      const row = tree.querySelector(':scope > li[data-mode] > ul > li[data-mc-outbox]');
      if (!row) {
        return;
      }
      if (row.parentNode.lastElementChild != row) {
        row.parentNode.append(row);
      }
      setAttr(row, "data-mc-idle", !this.outboxState?.shown);
    };
    // Abschnittstitel („Favourites“, „Tags“, „Unread Folders“ …) lassen sich
    // einklappen wie die Konten (Maintainer 17.11.2026: „Bezüglich 1 und 2
    // folge ich deiner Empfehlung“): derselbe Pfeil rechts in der Titelzeile, nur
    // beim Überfahren und mit Tastaturfokus sichtbar; der Zustand bleibt über Neustarts. Eigenes Merkmal
    // statt Thunderbirds Klasse „collapsed“ – die sucht an jedem eingeklappten
    // Vorfahren Ordner-Methoden (updateNewMessages), die der Abschnitt nicht hat
    const COLLAPSED_PREF = "extensions.mailcards.collapsedFolderModes";
    const collapsedModes = () => Services.prefs.getStringPref(COLLAPSED_PREF, "").split(",").filter(Boolean);
    const modeTwisties = () => {
      const zu = collapsedModes();
      for (const head of tree.querySelectorAll(':scope > li[data-mode]:not([data-mode="all"]) > .mode-container')) {
        if (!head.querySelector(":scope > .mc-mode-twisty")) {
          const tw = doc.createElement("div");
          tw.className = "twisty mc-mode-twisty";
          const img = doc.createElement("img");
          img.className = "twisty-icon";
          img.src = "chrome://messenger/skin/icons/new/nav-down-sm.svg";
          img.alt = "";
          tw.append(img);
          head.prepend(tw);
        }
        const closed = zu.includes(head.parentElement.dataset.mode);
        setAttr(head.parentElement, "mc-collapsed", closed);
        // Tab-Station mit Namen und Zustand: Eingabe- oder Leertaste klappt den Abschnitt auf und zu
        const tw = head.querySelector(":scope > .mc-mode-twisty");
        const titel = head.querySelector(":scope > .mode-name")?.textContent?.trim();
        const aktion = tr(closed ? "Expand Section" : "Collapse Section");
        keyStation(tw, true, titel ? `${titel}: ${aktion}` : aktion);
        tw.setAttribute("aria-expanded", closed ? "false" : "true");
      }
    };
    const toggleMode = li => {
      Services.prefs.setStringPref(COLLAPSED_PREF,
        collapsedModesToggled(collapsedModes(), li.dataset.mode, li.hasAttribute("mc-collapsed")).join(","));
      modeTwisties();
    };
    const onModeClick = event => {
      const head = event.target.closest?.(".mode-container");
      const li = head?.parentElement;
      if (!li || li.parentElement !== tree || event.button != 0 || event.target.closest(".mode-button")) {
        return;
      }
      toggleMode(li);
      // (Klick auf den Pfeil: Fokus wie bisher auf der Ordnerliste, nicht auf dem Pfeil)
      if (doc.activeElement?.closest?.(".mc-mode-twisty")) {
        tree.focus();
      }
    };
    tree.addEventListener("click", onModeClick);
    // „On My Mac“ ist kein Ordner: ein Klick auf Titel oder Pfeil klappt auf und zu statt zu wählen. In der
    // Einfangphase, sonst wählt Thunderbird die Zeile (bzw. klappt beim Doppelklick noch einmal)
    const onLocalClick = event => {
      const li = event.target.closest?.(".container")?.parentElement;
      if (event.button != 0 || li?.dataset.serverType != "none" || !li.classList.contains("children") ||
          li.parentElement?.parentElement?.dataset.mode != "all") {
        return;
      }
      event.preventDefault();
      event.stopPropagation();
      if (li.classList.contains("collapsed")) {
        tree.expandRow(li);
      } else {
        tree.collapseRow(li);
      }
      if (doc.activeElement != tree) {
        tree.focus();
      }
    };
    tree.addEventListener("click", onLocalClick, true);
    // Zahl am zugeklappten Konto (accountUnread); Thunderbird ruft updateUnreadMessageCount bei jeder geänderten Zahl
    // und beim Auf- und Zuklappen. Beim Anlegen der Zeile setzt es seine eigene Summe, darum auch gleich hier
    const accountCount = li => {
      if (!Object.hasOwn(li, "updateUnreadMessageCount")) {
        li.updateUnreadMessageCount = function () {
          const root = this.classList.contains("collapsed") && MailServices.folderLookup.getFolderForURL(this.uri);
          this.unreadCount = root ? accountUnread(root) : 0;
        };
      }
      li.updateUnreadMessageCount();
    };
    // Taste auf dem Pfeil selbst (vor Thunderbirds Listentasten, in der Einfangphase).
    // Entf und Rücktaste bricht hookStrayDelete ab (implementation.js, STRAY_DELETE_ZONES)
    const onModeKey = event => {
      const tw = event.target.closest?.(".mc-mode-twisty");
      const li = tw?.closest("li[data-mode]");
      if (!li || li.parentElement !== tree) {
        return;
      }
      keyStationPress(event, tw, () => toggleMode(li));
    };
    tree.addEventListener("keydown", onModeKey, true);
    // Pfeil rechts/links: Thunderbirds Ziel kann eine ausgeblendete Zeile sein (folderSideTarget). Am Fenster in der
    // Einfangphase: Thunderbirds eigener Hörer hängt an der Liste und wäre sonst vor uns dran. Auch bei Fokus auf einer
    // Zeile des Suchabschnitts oder dem Pfeil eines Abschnitts (Thunderbird fragt nicht, wo in der Liste der Fokus steht)
    const onSideKey = event => {
      // Alt+Pfeil runter (Mac: Wahltaste+Pfeil runter) auf der gewählten Zeile öffnet das Popover ihres Warndreiecks
      // (die Eingabetaste ist in der Liste belegt; Thunderbirds Liste übergeht Tasten mit Alt, tree-listbox-mixin.mjs)
      if (event.altKey && event.key == "ArrowDown" && !event.ctrlKey && !event.metaKey && !event.shiftKey && tree.contains(event.target)) {
        const btn = tree.selectedRow?.querySelector(":scope > .container > .mc-warn");
        if (btn?.getClientRects().length) {
          event.preventDefault();
          event.stopPropagation();
          warnOpen(btn, true);
        }
        return;
      }
      const sel = tree.contains(event.target) && !event.altKey && (event.key == "ArrowRight" || event.key == "ArrowLeft") &&
        tree.selectedRow;
      if (!sel) {
        return;
      }
      const target = folderSideTarget(tree.rows, sel, (event.key == "ArrowRight") != tree.matches(":dir(rtl)"));
      if (target === undefined) {
        return;
      }
      event.preventDefault();
      event.stopPropagation();
      if (target) {
        tree.updateSelection(target);
      }
    };
    // „All Inboxes“/„All Sent“ (data-mc-noexpand): Pfeil rechts/links klappt dort nichts auf
    const onNoExpandKey = event => {
      if (tree.contains(event.target) && (event.key == "ArrowRight" || event.key == "ArrowLeft") && !event.altKey &&
          tree.selectedRow?.hasAttribute("data-mc-noexpand")) {
        event.preventDefault();
        event.stopPropagation();
      }
    };
    win.addEventListener("keydown", onNoExpandKey, true);
    win.addEventListener("keydown", onSideKey, true);
    // Pfeiltasten überspringen die Zeilen eingeklappter Abschnitte wie bei
    // eingeklappten Konten und ausgeblendete Zeilen (die gewählte Zeile bleibt erreichbar)
    let rowsGetter = null;
    for (let p = Object.getPrototypeOf(tree); p && !rowsGetter; p = Object.getPrototypeOf(p)) {
      rowsGetter = Object.getOwnPropertyDescriptor(p, "rows")?.get || null;
    }
    if (rowsGetter) {
      Object.defineProperty(tree, "rows", {
        configurable: true,
        get() {
          return folderDrawnOrder(this, folderKeyRows(rowsGetter.call(this), this.selectedRow));
        },
      });
    }
    // Abschnitt „Search“ der Suche (renderSearchSection) ist ein Kind der Ordnerliste, aber kein Modus von
    // Thunderbird: activeModes liest die Modi aus den Kindern der Liste, getRowForFolder u. a. griffen sonst auf
    // _modes["mc-search"] zu (TypeError „containerList“). Darum zählen nur angemeldete Modi
    const pane = win.folderPane;
    const modesDesc = pane && Object.getOwnPropertyDescriptor(pane, "activeModes");
    const modesGet = function () {
      return modesDesc.get.call(this).filter(name => name in this._modes);
    };
    if (modesDesc?.get && modesDesc.configurable) {
      Object.defineProperty(pane, "activeModes", { configurable: true, enumerable: modesDesc.enumerable, set: modesDesc.set, get: modesGet });
    }
    // Zeilen im eigenen Abschnitt „Favourites“ (UxXrM): Thunderbird sucht nur in seinen aktiven Abschnitten, die
    // Auswahl nach dem Klick fände die Zeile sonst nicht
    if (pane && !pane.__mcRowFor && typeof pane.getRowForFolder == "function") {
      const orig = pane.__mcRowFor = pane.getRowForFolder;
      pane.getRowForFolder = function (folderOrURI, modeName) {
        const uri = typeof folderOrURI == "string" ? folderOrURI : folderOrURI?.URI;
        // (ebenso die „Outbox“ der Favoriten: die Zeile unter „On My Mac“ ist ausgeblendet)
        const own = modeName ? null : [...tree.querySelectorAll(
          ':scope > li[data-mode="mc-fav"] > ul > li:not([data-mc-idle]), :scope > li[data-mode="smart"] > ul > li[data-mc-outbox]:not([data-mc-idle])')]
          .find(r => r.uri == uri && !r.hasAttribute("data-mc-hide"));
        const found = own || orig.call(this, folderOrURI, modeName);
        // nicht in eine verborgene Unterzeile von „All Inboxes“/„All Sent“ führen: die Zeile des Kontos zeigen
        if (!modeName && found?.parentElement?.closest("li[data-mc-noexpand]")) {
          return orig.call(this, folderOrURI, "all") || found;
        }
        return found;
      };
    }
    // Warndreieck statt der Statusleiste (Zustand aus KontoStatus, kontostatus.js): an jeder Zeile, die für ein Konto
    // steht – Kontoüberschriften, die Konten unter den Sammelzeilen der Favoriten (All Inboxes, All Sent, Archive …) –,
    // nicht an den Sammelzeilen selbst, nicht an Ordnern in einem Konto, nie an den lokalen Ordnern. Eigener Knopf statt
    // Thunderbirds statusIcon (das setzt Thunderbird selbst, hidden und onclick); kein eigener Tab-Halt, die Taste
    // Alt+Pfeil runter auf der gewählten Zeile öffnet das Popover (onSideKey)
    const warnKey = li => {
      const modeLi = li.closest("li[data-mode]");
      if (!modeLi || li.hasAttribute("data-mc-starred") || li.hasAttribute("data-mc-scheduled") || li.classList.contains("mc-search-row")) {
        return null;
      }
      if (li.hasAttribute("data-server-type")) {
        return li.parentElement?.parentElement === modeLi ? li.dataset.serverKey || null : null;
      }
      const mode = modeLi.dataset.mode;
      const parentRow = li.parentElement?.closest("li");
      if ((mode != "smart" && mode != "mc-fav") || !parentRow || parentRow.parentElement?.parentElement !== modeLi ||
          parentRow.hasAttribute("data-server-type")) {
        return null;
      }
      try {
        return MailServices.folderLookup.getFolderForURL(li.uri)?.server?.key || null;
      } catch {
        return null; // gewollt: Zeile ohne gültigen Ordner, dann ohne Dreieck
      }
    };
    const warnRows = () => {
      for (const li of tree.querySelectorAll('li[is="folder-tree-row"]')) {
        const box = li.querySelector(":scope > .container");
        if (!box) {
          continue;
        }
        const key = warnKey(li);
        const istKopf = li.hasAttribute("data-server-type");
        const zustand = key && KontoStatus.zustand(key);
        const inhalt = key && kontoWarnInhalt(zustand, kontoWarnName(key), tr, istKopf);
        // 75 bis 95 % voll: nur der Tooltip der Kontoüberschrift, kein Dreieck
        const hinweis = istKopf && key && !inhalt ? kontoHinweisTitel(zustand) : null;
        if (hinweis) {
          if (box.title != hinweis) {
            box.title = hinweis;
          }
          li.setAttribute("mc-quota-hint", "");
        } else if (li.hasAttribute("mc-quota-hint")) {
          box.removeAttribute("title");
          li.removeAttribute("mc-quota-hint");
        }
        let btn = box.querySelector(":scope > .mc-warn");
        if (!inhalt) {
          if (btn || li.hasAttribute("mc-warn")) {
            btn?.remove();
            li.removeAttribute("mc-warn");
            li.removeAttribute("aria-description");
          }
          continue;
        }
        if (!btn) {
          btn = doc.createElement("button");
          btn.className = "mc-warn";
          btn.type = "button";
          btn.tabIndex = -1;
          box.append(btn);
        }
        if (btn.title != inhalt.zeile) {
          btn.title = inhalt.zeile;
          btn.setAttribute("aria-label", inhalt.zeile);
          li.setAttribute("aria-description", inhalt.zeile); // Vorleseprogramme lesen die erste Zeile mit der Zeile
        }
        btn.dataset.serverKey = key;
        setAttr(li, "mc-warn", true);
      }
      // ein offenes Popover folgt dem Zustand (Konto wieder verbunden: zu)
      const panel = doc.getElementById("mcWarnPanel");
      if (panel?.state == "open" && !panel.__mcBtn?.isConnected) {
        panel.hidePopup();
      } else if (panel?.state == "open") {
        kontoWarnFuellen(panel, panel.__mcBtn);
      }
    };
    // Popover (kontoWarnOeffnen, oben): danach wieder die Ordnerliste
    const warnOpen = (btn, byKey) => kontoWarnOeffnen(btn, byKey, () => tree.focus());
    // Klick aufs Dreieck: nur das Popover, die Zeile wird dabei weder gewählt noch geöffnet (Einfangphase vor
    // Thunderbirds Liste)
    const onWarnPointer = event => {
      const btn = event.target.closest?.(".mc-warn");
      if (!btn || !tree.contains(btn)) {
        return;
      }
      event.stopPropagation();
      if (event.type == "mousedown") {
        event.preventDefault();
      } else if (event.type == "click" && event.button == 0) {
        warnOpen(btn, false);
      }
    };
    tree.addEventListener("mousedown", onWarnPointer, true);
    tree.addEventListener("click", onWarnPointer, true);
    const unwatchWarn = KontoStatus.beobachten(() => !win.closed && win.setTimeout(() => !stopped && !gone() && warnRows(), 0));
    win.addEventListener("unload", unwatchWarn, { once: true });
    // Kontingent unabhängig von der Statusleiste: beim Öffnen eines Ordners (Thunderbird kennt es erst danach)
    let quotaTimer = 0;
    const onQuotaFolder = () => {
      win.clearTimeout(quotaTimer);
      quotaTimer = win.setTimeout(() => KontoStatus.kontingentLesen(win.gFolder), 1500);
    };
    win.addEventListener("folderURIChanged", onQuotaFolder);
    // Steht die Auswahl in einer verborgenen Unterzeile (beim Beenden dort gewählt, Aktualisierung mit offenen
    // Zeilen), ist der Sammelordner gewählt. Thunderbird merkt sich nur die Adresse und stellt ein im Konto
    // gewähltes Postfach in derselben Unterzeile wieder her: das merken wir uns und wählen dann die Kontozeile
    const ACCOUNT_ROW_PREF = "extensions.mailcards.folderInAccount";
    const noteAccountRow = () => {
      const row = tree.selectedRow;
      if (row && !row.parentElement?.closest("li[data-mc-noexpand]")) {
        Services.prefs.setStringPref(ACCOUNT_ROW_PREF, row.closest('li[data-mode="all"]') ? row.uri : "");
      }
    };
    const leaveHiddenRow = () => {
      const row = tree.selectedRow;
      const parent = row?.parentElement?.closest("li[data-mc-noexpand]");
      if (!parent) {
        return;
      }
      const own = row.uri == Services.prefs.getStringPref(ACCOUNT_ROW_PREF, "") && pane?.__mcRowFor?.call(pane, row.uri, "all");
      if (own) {
        win.ensureFolderTreeRowIsVisible?.(own);
      }
      tree.updateSelection(own || parent);
    };
    // (erst nach Thunderbirds eigenem Hörer umwählen)
    const onRowSelect = () => {
      noteAccountRow();
      if (tree.selectedRow?.parentElement?.closest("li[data-mc-noexpand]")) {
        win.setTimeout(() => !stopped && leaveHiddenRow(), 0);
      }
    };
    tree.addEventListener("select", onRowSelect);
    const apply = () => {
      try {
        scheduledRow();
      } catch (e) {
        log("scheduled row error", e);
      }
      try {
        starredRow();
      } catch (e) {
        log("starred row error", e);
      }
      try {
        outboxRow();
      } catch (e) {
        log("outbox row error", e);
      }
      // „Starred“ je Konto: Suchordner anlegen bzw. abgleichen, die Zeile baut Thunderbird (unten benannt und nach oben)
      if (!gone()) {
        this.accountStarredFolders(true);
      }
      // Favoriten nur straffen, wenn darunter auch „Alle Ordner“ angezeigt
      // wird – sonst wären die übrigen Ordner gar nicht erreichbar
      const allShown = !!tree.querySelector(':scope > li[data-mode="all"]');
      if (!L.native) {
        for (const header of tree.querySelectorAll(':scope > li[data-mode="smart"] > .mode-container .mode-name')) {
          header.removeAttribute("data-l10n-id");
          setText(header, L.favourites);
        }
      }
      modeTwisties();
      // wie Apple Mail: nur ausgeblendet, solange nichts darin liegt
      const hideLocal = localIsEmpty();
      const ordered = new Set(orderedServers());
      const place = (li, folder, base) => {
        li.style.order = String(folderPlace({ base, user: folder.userSortOrder, none: Ci.nsIMsgFolder.NO_SORT_VALUE,
          sorted: ordered.has(folder.server.key) }));
      };
      for (const li of tree.querySelectorAll('li[is="folder-tree-row"]')) {
        const modeLi = li.closest("li[data-mode]");
        const mode = modeLi?.dataset.mode;
        let folder = null;
        try {
          folder = MailServices.folderLookup.getFolderForURL(li.uri);
        } catch {} // gewollt: Zeile ohne gültigen Ordner, dann ohne Ordnerdaten
        if (li.hasAttribute("data-server-type")) {
          accountCount(li);
        }
        const label = li.querySelector(":scope > .container .name");
        const topLevel = li.parentElement?.parentElement === modeLi;
        // der Suchordner ist nur Mittel zum Zweck – nie in der Ordnerliste;
        // die für „Markiert“ und „Send Later“ nur als eigene Zeilen unter den Favoriten
        if (li.hasAttribute("data-mc-starred") || li.hasAttribute("data-mc-scheduled") || li.hasAttribute("data-mc-outbox")) {
          continue;
        }
        if (this.isSearchFolder(folder) || this.isStarredFolder(folder) || this.isScheduledFolder(folder)) {
          setAttr(li, "data-mc-hide", true);
          continue;
        }
        // „Starred“ eines Kontos: oberste Zeile im Konto, vor Inbox (WHXO8); in anderen Abschnitten („Unread Folders“
        // u. a.) nie, dort zählt „All Starred“
        if (this.isAccountStarredFolder(folder)) {
          const show = mode == "all";
          setAttr(li, "data-mc-hide", !show);
          setAttr(li, "data-mc-starred-account", show);
          if (show) {
            if (label && label.textContent != tr("Starred")) {
              label.textContent = tr("Starred");
            }
            li.style.order = "-1";
          }
          continue;
        }

        if (mode == "smart") {
          if (li.hasAttribute("data-server-type")) {
            setAttr(li, "data-mc-hide", allShown); // Konto-Abschnitte gibt es unten schon
            continue;
          }
          if (topLevel) {
            // Sammelordner der Favoriten nicht aufklappbar (designer 29.12.2026): Inbox und Sent jedes Kontos
            // stehen im Konto. Ohne „Alle Ordner“ sind die Unterzeilen der einzige Weg dorthin, dann bleiben sie
            setAttr(li, "data-mc-noexpand", allShown);
            const type = li.dataset.folderType;
            setAttr(li, "data-mc-hide", allShown && type != "inbox" && type != "sent");
            if (type == "inbox") setText(label, L.allInboxes);
            if (type == "sent") setText(label, L.allSent);
          } else {
            setAttr(li, "data-mc-hide", !!li.parentElement?.closest("li[data-mc-noexpand]"));
            // nur das Postfach je Konto direkt unter „Alle Eingänge“/„Alle
            // gesendeten“ heißt wie das Konto – tiefere Zeilen (Unterordner)
            // und Ordner unter den Kontozeilen behalten ihren eigenen Namen
            const parentRow = li.parentElement?.closest("li");
            if (folder?.server && parentRow?.parentElement?.parentElement === modeLi &&
                !parentRow.hasAttribute("data-server-type")) {
              setText(label, folder.server.prettyName); // „Google“, „iCloud“
            }
          }
          continue;
        }

        if (mode != "all") {
          continue;
        }
        if (li.hasAttribute("data-server-type")) {
          if (li.dataset.serverType == "none") {
            setText(label, L.onMyMac);
            // wie Apple Mail: Papierkorb nur, solange darin etwas liegt; der Postausgang steht nur unter den Favoriten
            const emptySpecial = c => {
              try {
                const f = MailServices.folderLookup.getFolderForURL(c.uri);
                return !!f && f.getFlag(Ci.nsMsgFolderFlags.Trash | Ci.nsMsgFolderFlags.Queue) &&
                  !f.hasSubFolders && (f.getFlag(Ci.nsMsgFolderFlags.Queue) || f.getTotalMessages(false) == 0);
              } catch {
                return false;
              }
            };
            li.querySelectorAll(':scope > ul > li').forEach(c => setAttr(c, "data-mc-hide", hideLocal || emptySpecial(c)));
            // wie Apple Mail: „On My Mac“ ganz weg, solange dort nichts liegt –
            // aber nur, wenn es andere Konten gibt (sonst wäre die Liste leer)
            const others = MailServices.accounts.accounts.some(a => a.incomingServer && a.incomingServer.type != "none");
            setAttr(li, "data-mc-hide", hideLocal && others);
          } else if (li.getAttribute("draggable") != "true") {
            // Kontozeilen zum Umsortieren ziehbar (Thunderbird macht nur
            // Ordnerzeilen ziehbar – mit der Maus begann das Ziehen sonst nie)
            li.setAttribute("draggable", "true");
          }
          continue;
        }
        // Gmails Zwischenordner „[Gmail]“ auflösen
        const isGmailContainer = folder && !roleOf(folder) && folder.parent?.isServer &&
          /^\[(Gmail|Google Mail)\]$/.test(folder.name);
        setAttr(li, "data-mc-flatten", isGmailContainer);
        if (isGmailContainer) {
          li.querySelector(":scope > ul")?.style.setProperty("--depth", "1");
          continue;
        }
        // Gmail wie Apple Mail: „Markiert“ (Starred) und „Notes“ ausblenden,
        // „Wichtig“ (Important) gleich unter den Posteingang
        // Gmail an der Ordneradresse erkennen (server.hostName ist hier leer)
        const gmail = /^imap:\/\/[^/]*@?imap\.(gmail|googlemail)\.com\//i.test(li.uri || "");
        const directChild = folder?.parent && (folder.parent.isServer || /^\[(Gmail|Google Mail)\]$/.test(folder.parent.name));
        if (gmail && directChild && !roleOf(folder)) {
          // („Notes“ nur leer und ohne Unterordner, gmailFolderHidden)
          const inGmailBox = /^\[(Gmail|Google Mail)\]$/.test(folder.parent.name || "");
          let messages = 0;
          try {
            messages = folder.getTotalMessages(false);
          } catch {} // gewollt: ohne Zählung gilt der Ordner zunächst als leer (gmailNotesFetch holt sie)
          if (gmailRowHide(li, { name: folder.name, inGmailBox, messages, hasSubFolders: !!folder.hasSubFolders }, setAttr)) {
            gmailNotesFetch(folder, (this.gmailNotesFetched ||= new Set()),
              { offline: Services.io.offline, done: () => win.setTimeout(() => run("notizen"), 0) });
            continue;
          }
          if (/^(Wichtig|Important)$/i.test(folder.name)) {
            place(li, folder, 1);
            continue;
          }
        }
        const role = roleOf(folder);
        if (role && folder.parent && (folder.parent.isServer || /^\[(Gmail|Google Mail)\]$/.test(folder.parent.name))) {
          setText(label, L[role]);
          place(li, folder, ORDER[role]);
        } else if (topLevel === false && (folder?.parent?.isServer || /^\[(Gmail|Google Mail)\]$/.test(folder?.parent?.name || ""))) {
          place(li, folder, 10); // eigene Ordner nach den Standardordnern
        }
      }
      try {
        warnRows();
      } catch (e) {
        log("warn rows error", e);
      }
      leaveHiddenRow();
    };

    // stopped: aufgeräumt – ein danach noch fälliger Bildwechsel (Änderung kurz vor dem Ausschalten) darf den
    // Beobachter nicht wieder anmelden; sonst bauten nach Aus- und Einschalten zwei Beobachter bei jeder
    // geänderten Zahl je einmal neu auf (in der CI belegt)
    let pending = false, countTimer = 0, cause = "", stopped = false;
    // eigener Abschnitt „Favourites“, der nur wegen der Auswahl stehen blieb (favHost): nach dem Verlassen wegnehmen
    const onFavLeave = () => {
      if (tree.querySelector(':scope > li[data-mode="mc-fav"]')) {
        win.setTimeout(() => !stopped && apply(), 0);
      }
    };
    tree.addEventListener("select", onFavLeave);
    // für die Prüfung „Ordnerliste: Zahlen …“: welcher Beobachter (je Einrichtung eine Nummer) auf welchem Weg
    // (gesammelte Zahl bzw. sonstige Änderung mit ihrem Auslöser) neu aufgebaut hat – die letzten 20
    const inst = tree.__mcApplyInst = (tree.__mcApplyInst || 0) + 1;
    const run = how => {
      if (stopped) {
        return;
      }
      pending = false;
      win.clearTimeout(countTimer);
      countTimer = 0;
      observer.disconnect();
      try {
        tree.__mcApplyCount = (tree.__mcApplyCount || 0) + 1; // für die Prüfung „Ordnerliste: Zahlen …“
        (tree.__mcApplyLog ||= []).push(`${inst} ${how}${how == "bild" ? " " + cause : ""}`);
        tree.__mcApplyLog.splice(0, tree.__mcApplyLog.length - 20);
        apply();
      } catch (e) {
        log("decorateFolders error", e);
      }
      observer.observe(tree, { childList: true, subtree: true, characterData: true });
    };
    // Nur eine Zahl geändert (ungelesen, gesamt, Größe – beim Abruf vieler
    // Ordner hunderte Male): Thunderbird zeigt die Zahl selbst; der Durchlauf
    // über alle Zeilen und Ordner (leere „Lokale Ordner“, „Markiert“) reicht
    // dann gesammelt höchstens einmal je Sekunde statt in jedem Bild
    const COUNTS = ".unread-count, .total-count, .folder-size";
    const onlyCounts = records => records.every(rec => {
      const el = rec.target.nodeType == 1 ? rec.target : rec.target.parentElement;
      return !!el?.closest?.(COUNTS);
    });
    const observer = new win.MutationObserver(records => {
      if (pending) {
        return;
      }
      if (onlyCounts(records)) {
        countTimer ||= win.setTimeout(() => run("zahl"), 1000);
        return;
      }
      pending = true;
      // Auslöser für die Prüfung: erste Änderung außerhalb der Zahlen (Element, Art, erstes neues bzw. entferntes Kind)
      const rec = records.find(r => !(r.target.nodeType == 1 ? r.target : r.target.parentElement)?.closest?.(COUNTS));
      const el = rec && (rec.target.nodeType == 1 ? rec.target : rec.target.parentElement);
      const nd = n => n && (n.id || n.nodeName);
      cause = rec ? `${el?.localName}${el?.id ? "#" + el.id : el?.classList?.length ? "." + el.classList[0] : ""} ${rec.type}` +
        `${rec.addedNodes?.length ? " +" + nd(rec.addedNodes[0]) : ""}${rec.removedNodes?.length ? " -" + nd(rec.removedNodes[0]) : ""}` : "";
      win.requestAnimationFrame(() => run("bild"));
    });
    try {
      apply();
    } catch (e) {
      log("decorateFolders error", e);
    }
    observer.observe(tree, { childList: true, subtree: true, characterData: true });
    // Konten per Ziehen an ihrer Überschrift umsortieren (Thunderbird erlaubt
    // das in der Ordnerliste nicht); Ziel ist der ganze Abschnitt eines Kontos
    const sectionOf = (el, start) => {
      const row = el?.closest?.('li[is="folder-tree-row"]');
      const li = start ? row : el?.closest?.("li[data-server-type]");
      return li?.hasAttribute("data-server-type") && li.parentElement?.parentElement?.dataset.mode == "all" ? li : null;
    };
    const accountKey = li => {
      try {
        return MailServices.accounts.findAccountForServer(MailServices.accounts.getIncomingServer(li.dataset.serverKey))?.key || null;
      } catch {
        return null;
      }
    };
    // („On My Mac“ ist weder ziehbar noch Ziel, es steht immer unten)
    const undrag = accountReorder(tree, sectionOf, li => li.dataset.serverType == "none" ? null : accountKey(li));
    // Ordner umsortieren: danach die Ordnerlisten aller Fenster und Tabs neu ordnen (scheduledWatchers)
    const unorder = folderReorder(win, tree, () => this.scheduledWatchers.forEach(fn => fn()));
    const orderedObs = { observe: () => setAttr(tree, "mc-accounts-ordered", Services.prefs.getBoolPref(ACCOUNTS_ORDERED_PREF, false)) };
    orderedObs.observe();
    Services.prefs.addObserver(ACCOUNTS_ORDERED_PREF, orderedObs);
    win.addEventListener("unload", () => Services.prefs.removeObserver(ACCOUNTS_ORDERED_PREF, orderedObs), { once: true });
    // Fenster im Hintergrund (Symbole grau wie bei Apple): eigenes Merkmal statt
    // :-moz-window-inactive – das blieb im inneren Dokument des Mail-Tabs
    // gelegentlich hängen (Symbole schwarz, bis man den Bereich wechselte)
    const top = win.browsingContext?.topChromeWindow;
    const syncActive = () => {
      try {
        setAttr(doc.documentElement, "mc-inactive", Services.focus.activeWindow != top);
      } catch {} // gewollt: Fenster schon geschlossen
    };
    if (top) {
      top.addEventListener("activate", syncActive);
      top.addEventListener("deactivate", syncActive);
      win.addEventListener("unload", () => {
        top.removeEventListener("activate", syncActive);
        top.removeEventListener("deactivate", syncActive);
      }, { once: true });
      syncActive();
    }
    // Stern gesetzt oder entfernt: Zeile „Markiert“ ein-/ausblenden
    const starListener = {
      onFolderPropertyFlagChanged: (hdr, property, oldFlag, newFlag) => {
        if (property != "Flagged") {
          return;
        }
        // nicht mitten in Thunderbirds Benachrichtigung Ordner anlegen oder suchen
        if (win.closed) {
          return;
        }
        win.setTimeout(() => {
          if (newFlag & Ci.nsMsgMessageFlags.Marked) {
            this.starredAny = true;
            apply();
          } else {
            this.countStarred(() => apply());
          }
        }, 0);
      },
    };
    MailServices.mailSession.AddFolderListener(starListener, Ci.nsIFolderListener.propertyFlagChanged);
    win.addEventListener("unload", () => MailServices.mailSession.RemoveFolderListener(starListener), { once: true });
    this.countStarred(() => apply());
    // Mail geplant, gesendet, gelöscht oder verschoben: Zeile „Send Later“ nachziehen
    let scheduledTimer = 0;
    const recount = folder => {
      if (!win.closed && folder?.getFlag?.(Ci.nsMsgFolderFlags.Queue)) {
        win.setTimeout(() => this.outboxCheck(), 0);
      }
      if (!win.closed && !scheduledTimer && folder?.isSpecialFolder?.(Ci.nsMsgFolderFlags.Drafts, true)) {
        // nicht mitten in Thunderbirds Benachrichtigung; viele Mails auf einmal nur einmal zählen
        scheduledTimer = win.setTimeout(() => {
          scheduledTimer = 0;
          this.countScheduled();
        }, 100);
      }
    };
    const draftListener = {
      onMessageAdded: folder => recount(folder),
      onMessageRemoved: folder => recount(folder),
      onFolderPropertyFlagChanged: (hdr, property, oldFlag, newFlag) => {
        if ((oldFlag ^ newFlag) & Ci.nsMsgMessageFlags.IMAPDeleted) {
          recount(hdr?.folder);
        }
      },
    };
    const LF = Ci.nsIFolderListener;
    MailServices.mailSession.AddFolderListener(draftListener, LF.added | LF.removed | LF.propertyFlagChanged);
    (this.scheduledWatchers ??= new Set()).add(apply);
    const unwatchDrafts = () => {
      this.scheduledWatchers.delete(apply);
      MailServices.mailSession.RemoveFolderListener(draftListener);
    };
    win.addEventListener("unload", unwatchDrafts, { once: true });
    this.countScheduled();
    this.outboxCheck();
    this.addWinRestorer(win, () => {
      win.removeEventListener("unload", unwatchDrafts);
      unwatchDrafts();
      win.clearTimeout(scheduledTimer);
      stopped = true;
      top?.removeEventListener("activate", syncActive);
      top?.removeEventListener("deactivate", syncActive);
      doc.documentElement.removeAttribute("mc-inactive");
      observer.disconnect();
      win.clearTimeout(countTimer);
      delete tree.__mcApplyCount;
      delete tree.__mcApplyLog;
      undrag();
      unorder();
      Services.prefs.removeObserver(ACCOUNTS_ORDERED_PREF, orderedObs);
      tree.removeAttribute("mc-accounts-ordered");
      MailServices.mailSession.RemoveFolderListener(starListener);
      tree.querySelectorAll("li[data-mc-starred], li[data-mc-scheduled], li[data-mc-outbox]").forEach(li => li.remove());
      // Beim Abschalten sind die versteckten Suchordner schon gelöscht. Thunderbird hat dabei je Abschnitt nur eine
      // Zeile entfernt; standen dort zwei (die eigene und Thunderbirds), bliebe seine als Zeile ohne Ordner stehen
      for (const li of tree.querySelectorAll('li[is="folder-tree-row"]')) {
        if ([SEARCH_FOLDER_NAME, STARRED_FOLDER_NAME, SCHEDULED_FOLDER_NAME].some(n => li.uri?.endsWith("/" + encodeURIComponent(n))) &&
            !MailServices.folderLookup.getFolderForURL(li.uri)) {
          const server = li.parentElement.closest("li[data-server-type]");
          li.remove();
          if (server && server.closest("li[data-mode]")?.dataset.mode == "smart" && !server.querySelector("li")) {
            server.remove(); // (wie Thunderbird: Konto ohne eigene Zeilen)
          }
        }
      }
      tree.removeEventListener("click", onModeClick);
      tree.removeEventListener("click", onLocalClick, true);
      for (const li of tree.querySelectorAll("li[data-server-type]")) {
        if (Object.hasOwn(li, "updateUnreadMessageCount")) {
          delete li.updateUnreadMessageCount;
          li.updateUnreadMessageCount(); // wieder Thunderbirds eigene Summe
        }
      }
      tree.removeEventListener("select", onFavLeave);
      tree.removeEventListener("keydown", onModeKey, true);
      win.removeEventListener("keydown", onSideKey, true);
      tree.removeEventListener("mousedown", onWarnPointer, true);
      tree.removeEventListener("click", onWarnPointer, true);
      win.removeEventListener("folderURIChanged", onQuotaFolder);
      win.clearTimeout(quotaTimer);
      unwatchWarn();
      doc.getElementById("mcWarnPanel")?.remove();
      for (const li of tree.querySelectorAll("li[mc-warn]")) {
        li.removeAttribute("mc-warn");
        li.removeAttribute("aria-description");
      }
      tree.querySelectorAll(".mc-warn").forEach(btn => btn.remove());
      for (const li of tree.querySelectorAll("li[mc-quota-hint]")) {
        li.removeAttribute("mc-quota-hint");
        li.querySelector(":scope > .container")?.removeAttribute("title");
      }
      win.removeEventListener("keydown", onNoExpandKey, true);
      tree.removeEventListener("select", onRowSelect);
      delete tree.rows;
      tree.querySelectorAll(':scope > li[data-mode="mc-search"]').forEach(li => li.remove());
      tree.querySelector(':scope > li[data-mode="mc-fav"]')?.remove();
      if (pane?.__mcRowFor) {
        pane.getRowForFolder = pane.__mcRowFor;
        delete pane.__mcRowFor;
      }
      // (nur den eigenen Getter zurücknehmen – hat eine neuere Version schon übernommen, bleibt deren)
      if (Object.getOwnPropertyDescriptor(pane || {}, "activeModes")?.get === modesGet) {
        Object.defineProperty(pane, "activeModes", modesDesc);
      }
      tree.querySelectorAll(".mc-mode-twisty").forEach(tw => tw.remove());
      tree.querySelectorAll(":scope > li[mc-collapsed]").forEach(li => li.removeAttribute("mc-collapsed"));
      for (const li of tree.querySelectorAll("[data-mc-hide], [data-mc-flatten], [data-mc-starred-account], [data-mc-noexpand]")) {
        li.removeAttribute("data-mc-noexpand");
        li.removeAttribute("data-mc-hide");
        li.removeAttribute("data-mc-flatten");
        li.removeAttribute("data-mc-starred-account");
      }
      // Namen, Reihenfolge und Einrückung direkt zurücksetzen (activeModes neu
      // zuweisen baut nichts neu auf, solange die Modi gleich bleiben)
      for (const li of tree.querySelectorAll('li[is="folder-tree-row"]')) {
        li.style.removeProperty("order");
        if (li.childList && li.depth) {
          li.childList.style.setProperty("--depth", li.depth);
        }
        try {
          li._setName?.();
        } catch {} // gewollt: Thunderbird setzt den Namen beim nächsten Aufbau selbst
      }
      for (const header of tree.querySelectorAll(":scope > li[data-mode] > .mode-container .mode-name")) {
        doc.l10n?.setAttributes(header, `folder-pane-mode-header-${header.closest("li[data-mode]").dataset.mode}`);
      }
    });
  }
}
