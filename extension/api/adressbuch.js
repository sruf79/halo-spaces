/* halo.spaces – Adressbuch (Teil der Experiment-API mailCards).
 *
 * Lädt implementation.js an der alten Stelle in dieselbe Umgebung (gemeinsamer
 * globaler Bereich der Experiment-API): Name des persönlichen Adressbuchs,
 * gesammelte Adressen, „All Contacts“, letzter Kontakt und Foto-Dialog
 * stehen danach dort direkt zur Verfügung. Zur Ladezeit nur Namen nutzen, die
 * vorher schon da sind; Namen aus implementation.js (tr, log …) erst zur Laufzeit.
 * Eintrag „implementation.js in kleinere Teile zerlegen“, Schritt 3.
 */

"use strict";

// Adressbuch: Thunderbirds „Personal Address Book“ heißt wie in Apple Kontakte
// „Contacts“ („Kontakte“) – einmalig und nur, solange der Name noch
// Thunderbirds Vorgabe ist (ein selbst gewählter Name bleibt)
const PAB_URI = "jsaddrbook://abook.sqlite";
const PAB_NAME_PREF = "ldap_2.servers.pab.description";
const PAB_RENAMED_PREF = "extensions.mailcards.pabRenamed";
// gesetzter Name, damit Deaktivieren/Deinstallieren ihn wieder zurücknehmen kann
const PAB_RENAMED_TO_PREF = "extensions.mailcards.pabRenamedTo";

function renamePersonalBookOnce() {
  if (Services.prefs.getBoolPref(PAB_RENAMED_PREF, false)) {
    return;
  }
  try {
    const book = MailServices.ab.getDirectory(PAB_URI);
    if (!book) {
      return;
    }
    let tbDefault = "";
    try {
      tbDefault = Services.strings
        .createBundle("chrome://messenger/locale/addressbook/addressBook.properties")
        .GetStringFromName(PAB_NAME_PREF);
    } catch {} // gewollt: ohne Thunderbirds Namen nur der eigene Vergleich
    if (!Services.prefs.prefHasUserValue(PAB_NAME_PREF) || (tbDefault && book.dirName == tbDefault)) {
      book.dirName = tr("Contacts");
      Services.prefs.setStringPref(PAB_RENAMED_TO_PREF, book.dirName);
      log("adressbuch: persönliches Adressbuch umbenannt", book.dirName);
    }
    Services.prefs.setBoolPref(PAB_RENAMED_PREF, true);
  } catch (e) {
    log("pab rename error", e);
  }
}

// Deaktivieren/Deinstallieren: trägt das Buch noch den von halo.spaces
// gesetzten Namen, wieder Thunderbirds (lokalisierten) Standardnamen nehmen –
// Thunderbird sperrt den Namen dieses Buchs im Dialog „Eigenschaften“
function restorePersonalBookName() {
  try {
    const ours = Services.prefs.getStringPref(PAB_RENAMED_TO_PREF, "");
    if (ours && Services.prefs.getStringPref(PAB_NAME_PREF, "") == ours) {
      Services.prefs.clearUserPref(PAB_NAME_PREF);
      log("adressbuch: Name des persönlichen Adressbuchs zurückgesetzt");
    }
    Services.prefs.clearUserPref(PAB_RENAMED_TO_PREF);
    Services.prefs.clearUserPref(PAB_RENAMED_PREF);
  } catch (e) {
    log("pab rename restore error", e);
  }
}

// Deinstallieren (nicht Deaktivieren oder Update): eigene Einstellungen
// (extensions.mailcards.*) löschen und die einmalig gesetzten Thunderbird-
// Einstellungen zurück auf Thunderbirds Standard, solange sie noch auf dem
// Wert von halo.spaces stehen – eine spätere Neuinstallation verhält sich
// dann wie die erste (vorher übersprangen alte Merker die Ersteinrichtung).
// Liefert die Bereiche, deren Toolbar zurückgesetzt wurde (für den Test)
function cleanupAfterUninstall() {
  const reverted = [];
  const applied = name => Services.prefs.getBoolPref(`extensions.mailcards.${name}`, false);
  const reset = (pref, ours, before = null) => {
    try {
      const type = Services.prefs.getPrefType(pref);
      const now = type == Services.prefs.PREF_INT ? Services.prefs.getIntPref(pref)
        : type == Services.prefs.PREF_BOOL ? Services.prefs.getBoolPref(pref) : undefined;
      if (Services.prefs.prefHasUserValue(pref) && now === ours) {
        Services.prefs.clearUserPref(pref);
        // (eigener Wert aus der Zeit vor halo.spaces)
        if (before && Services.prefs.prefHasUserValue(before)) {
          Services.prefs.setIntPref(pref, Services.prefs.getIntPref(before));
        }
      }
    } catch (e) {
      log("uninstall reset error", pref, e);
    }
  };
  if (applied("rowcountApplied")) {
    reset("mail.threadpane.cardsview.rowcount", 2, ROWS_BEFORE);
  }
  if (applied("searchApplied")) {
    reset("gloda.show_as_list_by_default", true);
    // (vor halo.spaces abgeschaltete Suchindizierung wieder aus)
    if (applied("indexerWasOff")) {
      Services.prefs.setBoolPref(INDEXER_PREF, false);
    }
  }
  if (applied("toolbarApplied")) {
    reset("toolbar.unifiedtoolbar.buttonstyle", 2, BUTTONSTYLE_BEFORE);
    // Bereiche mit der unveränderten halo.spaces-Anordnung wieder auf
    // Thunderbirds Standard; selbst angepasste bleiben
    try {
      const { getState, storeState } = ChromeUtils.importESModule("resource:///modules/CustomizationState.mjs");
      const { EXTENSION_PREFIX } = ChromeUtils.importESModule("resource:///modules/CustomizableItems.sys.mjs");
      const state = { ...getState() };
      for (const [space, items] of [["mail", OLD_MAIL_TOOLBAR], ...Object.entries({ mail: APPLE_TOOLBAR, ...SPACE_TOOLBARS })]) {
        if (state[space] && items.every((id, i) => state[space][i] == id)
            && state[space].slice(items.length).every(id => id.startsWith(EXTENSION_PREFIX))) {
          delete state[space];
          reverted.push(space);
        }
      }
      if (reverted.length) {
        storeState(state);
      }
    } catch (e) {
      log("uninstall toolbar error", e);
    }
  }
  restoreUserPrefs(); // (schon beim Entfernen geschehen; hier für den Fall ohne diese Meldung)
  // Protokollzeile vor dem Löschen; danach schreibt nichts mehr ins Protokoll
  log("deinstalliert: Einstellungen aufgeräumt");
  logOff = true;
  Services.prefs.getBranch("extensions.mailcards.").deleteBranch("");
  // (ein noch ausstehender Zeitgeber eines Fensters schrieb danach die
  // gemerkte Breite der Seitenleiste neu – kurz darauf noch einmal aufräumen,
  // aber nur, wenn halo.spaces dann nicht schon wieder installiert ist)
  try {
    const { setTimeout: later } = ChromeUtils.importESModule("resource://gre/modules/Timer.sys.mjs");
    const { AddonManager } = ChromeUtils.importESModule("resource://gre/modules/AddonManager.sys.mjs");
    later(async () => {
      if (!(await AddonManager.getAddonByID("mail-cards@sebastian.local"))) {
        Services.prefs.clearUserPref("extensions.mailcards.sidebarWidth");
        // Dateien von halo.spaces im Profil entfernen: Logo-Speicher, Protokoll, Kopien der Kontaktfotos
        for (const c of [...LogoCache.open]) {
          c.close();
        }
        await logChain.catch(() => {}); // gewollt: Protokoll wird ohnehin gelöscht
        for (const path of [LOG_PATH, PathUtils.join(PathUtils.profileDir, CACHE_FILE), PathUtils.join(PathUtils.profileDir, CACHE_FILE + ".tmp")]) {
          await IOUtils.remove(path, { ignoreAbsent: true }).catch(() => {}); // gewollt: Aufräumen beim Entfernen, übrige Dateien laufen weiter
        }
        await IOUtils.remove(MacPhotos.folder(), { recursive: true, ignoreAbsent: true }).catch(() => {}); // gewollt: Aufräumen beim Entfernen, Ordner bleibt höchstens liegen
      } else {
        logOff = false; // wieder installiert: Protokoll läuft weiter
      }
    }, 2000);
  } catch {} // gewollt: beim Entfernen nur Aufräumen, Fehler ändern nichts
  return reverted;
}

// Beobachter für das Entfernen: bleibt nach dem Abschalten angemeldet (sonst bliebe nach „erst abschalten, dann
// entfernen“ alles von halo.spaces zurück), räumt nach der Deinstallation auf und meldet sich dann selbst ab;
// bricht der Nutzer ab oder schaltet wieder ein, wird er zurückgenommen
function uninstallWatcher(AddonManager, id, cleanup) {
  let listener = null;
  const disarm = () => {
    if (listener) AddonManager.removeAddonListener(listener);
    listener = null;
  };
  return {
    get armed() {
      return !!listener;
    },
    arm(addon) {
      if (addon.id != id || listener) return;
      listener = {
        onUninstalled: a => {
          if (a.id == id) {
            disarm();
            cleanup();
          }
        },
        onEnabled: a => {
          if (a.id == id) disarm();
        },
        onOperationCancelled: a => {
          // nur wenn das Add-on wieder aktiv ist; im abgeschalteten Zustand bleibt der Beobachter scharf
          if (a.id == id && a.isActive && !(a.pendingOperations & AddonManager.PENDING_UNINSTALL)) disarm();
        },
      };
      AddonManager.addAddonListener(listener);
    },
  };
}

// Adressbuch: alle Kontakte aller Adressbücher nach Namen, dazu welche davon
// derselbe Mensch sind (contactClusters). Immer über alle Bücher, auch wenn die
// Liste nur ein Buch, eine Verteilerliste oder Suchtreffer zeigt: ob ein Kontakt
// eindeutig zu einer Person gehört, hängt auch von denen ab, die gerade nicht in
// der Liste stehen – sonst würde dort zusammengeführt und mitgelöscht, was nach
// der Regel getrennt bleibt. Lebt, solange ein Adressbuch offen ist (use), und
// führt einzelne Änderungen nach, statt alles neu zu lesen (Abgleich vieler Kontakte).
const DEDUPE_PREF = "extensions.mailcards.hideDuplicateContacts";
const NAME_FORMAT_PREF = "mail.addr_book.lastnamefirst";
const ContactDups = {
  _names: null, // Name → { list: Einträge, groups, byKey }; null: neu einlesen
  _keys: null, // Buch und UID → Eintrag
  _users: new Set(),
  _timer: null,
  TOPICS: ["addrbook-contact-created", "addrbook-contact-updated", "addrbook-contact-deleted", "addrbook-contacts-created",
    "addrbook-directory-created", "addrbook-directory-deleted", "addrbook-reloaded"],

  norm: t => String(t || "").normalize("NFC").replace(/\s+/g, " ").trim().toLowerCase(),
  keyOf: card => `${card?.directoryUID}\n${card?.UID}`,

  // Angaben einer Karte für die Regel; gelesen wird erst, wenn ein Name mehrfach vorkommt
  entry(card) {
    const norm = this.norm;
    const lazy = {};
    const once = (key, none, read) => {
      if (!(key in lazy)) {
        try {
          lazy[key] = read();
        } catch {
          lazy[key] = none; // gewollt: Feld nicht lesbar
        }
      }
      return lazy[key];
    };
    const prop = k => {
      try {
        return card.getProperty(k, "");
      } catch {
        return ""; // gewollt: Feld fehlt
      }
    };
    const all = name => card.vCardProperties?.getAllValues?.(name) || [];
    const flat = v => norm(Array.isArray(v) ? v.join(" ") : v);
    // der Name, den die Liste anzeigt (auch Firma, wenn kein Name gesetzt ist)
    let name = "";
    try {
      name = norm(card.generateName(Services.prefs.getIntPref(NAME_FORMAT_PREF, 0)));
    } catch {} // gewollt: Name dann aus den Feldern
    return {
      key: this.keyOf(card),
      name: name || norm(card.displayName) || norm(`${card.firstName || ""} ${card.lastName || ""}`),
      get emails() {
        return once("emails", [], () => [...new Set([...(card.emailAddresses || []), card.primaryEmail].map(norm).filter(Boolean))]);
      },
      get phones() {
        return once("phones", [], () => {
          let list = all("tel").map(v => String(v).replace(/^tel:/i, ""));
          if (!list.length) {
            list = ["HomePhone", "WorkPhone", "CellularNumber", "FaxNumber", "PagerNumber"].map(prop);
          }
          // zu kurz für den Vergleich nach Ziffern: der Text, damit der Kontakt nicht als „ohne Nummer“ gilt
          return [...new Set(list.map(v => phoneKey(v) || norm(v)).filter(Boolean))];
        });
      },
      get org() {
        return once("org", "", () => {
          const v = all("org")[0];
          return norm(Array.isArray(v) ? v[0] : v) || norm(prop("Company"));
        });
      },
      get bday() {
        return once("bday", "", () => {
          const e = card.vCardProperties?.getFirstEntry?.("bday");
          if (e?.value) {
            return birthdayKey(e.value, e.params?.["x-apple-omit-year"]);
          }
          const [y, m, d] = ["BirthYear", "BirthMonth", "BirthDay"].map(prop);
          return m && d ? birthdayKey(`${y ? String(y).padStart(4, "0") : "-"}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`) : "";
        });
      },
      get addresses() {
        return once("addresses", [], () => {
          let list = all("adr").map(v => (Array.isArray(v) ? v : [v]).map(flat));
          if (!list.length) {
            list = ["Home", "Work"].map(p => ["Address", "Address2", "City", "State", "ZipCode", "Country"].map(f => norm(prop(p + f))));
          }
          return list.filter(a => a.some(Boolean));
        });
      },
    };
  },
  _add(e) {
    this._keys.set(e.key, e);
    const rec = this._names.get(e.name);
    if (rec) {
      rec.list.push(e);
      rec.groups = null;
    } else {
      this._names.set(e.name, { list: [e], groups: null });
    }
  },
  _remove(key) {
    const e = this._keys.get(key);
    if (!e) {
      return;
    }
    this._keys.delete(key);
    const rec = this._names.get(e.name);
    rec.list = rec.list.filter(x => x != e);
    rec.groups = null;
    if (!rec.list.length) {
      this._names.delete(e.name);
    }
  },
  _ensure() {
    if (this._names) {
      return;
    }
    this._names = new Map();
    this._keys = new Map();
    for (const dir of MailServices.ab.directories) {
      let cards = [];
      try {
        cards = dir.childCards;
      } catch {} // gewollt: Buch nicht lesbar (LDAP ohne Kopie), steht auch nicht in der Liste
      for (const card of cards) {
        if (!card.isMailList) {
          this._add(this.entry(card));
        }
      }
    }
  },
  _groups(rec) {
    if (!rec.groups) {
      rec.groups = contactClusters(rec.list).map(g => g.map(i => rec.list[i]));
      rec.byKey = new Map(rec.groups.flatMap(g => g.map(e => [e.key, g])));
    }
    return rec.groups;
  },
  // Zu jeder Karte ihre Gruppe: gleiches Objekt = derselbe Mensch, null = Verteilerliste
  groupsOf(cards) {
    this._ensure();
    // Karten, die in keinem Buch stehen (Suchtreffer aus LDAP), mit den gleichnamigen zusammen einteilen
    const foreign = new Map();
    const entries = cards.map(card => {
      if (!card || card.isMailList) {
        return null;
      }
      const known = this._keys.get(this.keyOf(card));
      const e = known || this.entry(card);
      if (!known) {
        foreign.has(e.name) ? foreign.get(e.name).push(e) : foreign.set(e.name, [e]);
      }
      return e;
    });
    const mixed = new Map();
    for (const [name, list] of foreign) {
      const all = [...(this._names.get(name)?.list || []), ...list];
      for (const g of contactClusters(all)) {
        const group = g.map(i => all[i]);
        group.forEach(e => mixed.set(e, group));
      }
    }
    return entries.map(e => {
      if (!e || mixed.has(e)) {
        return e && mixed.get(e);
      }
      const rec = this._names.get(e.name);
      this._groups(rec);
      return rec.byKey.get(e.key);
    });
  },
  // Kontakte mit dem Namen dieser Karte in allen Büchern
  namesakes(card) {
    this._ensure();
    return this._names.get(this.entry(card).name)?.list.length || 0;
  },
  // Kontakte aller Adressbücher zusammen, Doppelte einmal (Verteilerlisten zählen nicht)
  count() {
    this._ensure();
    if (!Services.prefs.getBoolPref(DEDUPE_PREF, true)) {
      return this._keys.size;
    }
    let n = 0;
    for (const rec of this._names.values()) {
      n += rec.list.length == 1 ? 1 : this._groups(rec).length;
    }
    return n;
  },
  // Änderung nachführen; mehrfach für dasselbe Ereignis erlaubt (die Liste meldet es selbst, damit ihr Stand nicht
  // von der Reihenfolge der Beobachter abhängt)
  note(subject, topic) {
    if (!this._names) {
      return;
    }
    if (!/^addrbook-contact-(created|updated|deleted)$/.test(topic)) {
      this._names = this._keys = null;
      return;
    }
    try {
      const card = subject.QueryInterface(Ci.nsIAbCard);
      if (card.isMailList) {
        return;
      }
      this._remove(this.keyOf(card));
      if (topic != "addrbook-contact-deleted" && MailServices.ab.getDirectoryFromUID(card.directoryUID)?.hasCard(card)) {
        this._add(this.entry(card));
      }
    } catch (e) {
      log("contact duplicates error", e);
      this._names = this._keys = null;
    }
  },
  observe(subject, topic, data) {
    if (topic != "nsPref:changed") {
      this.note(subject, topic);
    } else if (data == NAME_FORMAT_PREF) {
      this._names = this._keys = null;
    }
    // gesammelt melden: beim Abgleich hunderter Kontakte höchstens viermal je Sekunde
    this._timer ??= setTimeout(() => {
      this._timer = null;
      for (const fn of [...this._users]) {
        try {
          fn();
        } catch (e) {
          log("contact duplicates update error", e);
        }
      }
    }, 250);
  },
  // Mitbenutzen, solange cw offen ist; onChange läuft kurz nach Änderungen. Gibt die Abmeldung zurück
  use(cw, onChange) {
    if (!this._users.size) {
      this.TOPICS.forEach(t => Services.obs.addObserver(this, t));
      [DEDUPE_PREF, NAME_FORMAT_PREF].forEach(p => Services.prefs.addObserver(p, this));
    }
    this._users.add(onChange);
    const release = () => {
      cw.removeEventListener("unload", release);
      if (this._users.delete(onChange) && !this._users.size) {
        this.TOPICS.forEach(t => Services.obs.removeObserver(this, t));
        [DEDUPE_PREF, NAME_FORMAT_PREF].forEach(p => Services.prefs.removeObserver(p, this));
        clearTimeout(this._timer);
        this._timer = this._names = this._keys = null;
      }
    };
    cw.addEventListener("unload", release, { once: true });
    return release;
  },
};

// Adressbuch: Zeile unten in der Seitenleiste – Kontakte aller Adressbücher
// zusammen, gleich welches Buch gewählt ist oder ob gesucht wird. Thunderbird
// schreibt dort die Zahl der gerade gezeigten Liste hinein, und zwar bevor
// Doppelte zusammengeführt sind. Kurzform „<Anzahl> contacts“ (Zahl vorn, damit
// sie auch in der schmalsten Seitenleiste sichtbar bleibt). Bis alle Bücher
// gelesen sind, steht die zuletzt gezeigte Zahl da.
const CARD_COUNT_PREF = "extensions.mailcards.cardCount";
// (früher der Text von Thunderbird, mit Doppelten gezählt)
const OLD_CARD_COUNT_PREF = "extensions.mailcards.cardCountText";

// schon beim Aufbau der Seite, damit Thunderbirds Satz nie gezeichnet wird
function cardCountEarly(cw) {
  const doc = cw.document;
  if (doc.getElementById("cardCount")) {
    hookCardCount(cw);
  } else if (doc.documentElement && !doc.__mcCountWait) {
    doc.__mcCountWait = true;
    const wait = new cw.MutationObserver(() => {
      if (doc.getElementById("cardCount")) {
        wait.disconnect();
        hookCardCount(cw);
      }
    });
    wait.observe(doc, { childList: true, subtree: true });
    cw.addEventListener("DOMContentLoaded", () => wait.disconnect(), { once: true });
  }
}

// restorers: erst der Durchgang nach dem Laden zählt (und gibt sie mit), vorher nur die gemerkte Zahl
function hookCardCount(cw, restorers = null) {
  const el = cw.document.getElementById("cardCount");
  if (!el) {
    return;
  }
  if (!el.__mcCount) {
    let text = "";
    const write = () => {
      if (el.textContent != text) {
        el.textContent = text;
      }
    };
    const show = n => {
      text = tr(n == 1 ? "{n} contact" : "{n} contacts", { n: n.toLocaleString(Services.locale.appLocaleAsBCP47) });
      el.title = tr("All address books");
      write();
    };
    // Thunderbird setzt seinen Satz bei jeder Auswahl neu: vor dem nächsten Bild wieder unserer
    const mo = new cw.MutationObserver(write);
    mo.observe(el, { childList: true, characterData: true, subtree: true });
    el.__mcCount = { show, stop: () => mo.disconnect() };
    Services.prefs.clearUserPref(OLD_CARD_COUNT_PREF);
    const last = Services.prefs.getIntPref(CARD_COUNT_PREF, -1);
    last >= 0 ? show(last) : write();
  }
  if (!restorers || el.__mcCount.live) {
    return;
  }
  el.__mcCount.live = true;
  const update = () => {
    const n = ContactDups.count();
    el.__mcCount.show(n);
    if (Services.prefs.getIntPref(CARD_COUNT_PREF, -1) != n) {
      Services.prefs.setIntPref(CARD_COUNT_PREF, n);
    }
  };
  const release = ContactDups.use(cw, update);
  update();
  restorers.push(() => {
    release();
    el.__mcCount?.stop();
    delete el.__mcCount;
    el.removeAttribute("title");
    el.textContent = "";
    cw.updateAddressBookCount?.();
  });
}

// Adressbuch: „Collected Addresses“ (automatisch gesammelte Empfänger) nicht
// in der Seitenleiste – Apple Kontakte kennt so etwas nicht (Apple Mail führt
// sie getrennt als „Frühere Empfänger“). Das Adressbuch selbst bleibt, die
// Ergänzung beim Schreiben funktioniert weiter. Einblenden über das „…“-Menü
// der Kontaktliste (wie das persönliche Adressbuch), Standard: ausgeblendet.
const HIDE_COLLECTED_PREF = "extensions.mailcards.hideCollectedAddresses";

function collectedBook() {
  try {
    const { MailServices } = ChromeUtils.importESModule("resource:///modules/MailServices.sys.mjs");
    return MailServices.ab.directories.find(d => d.dirPrefId == "ldap_2.servers.history") || null;
  } catch {
    return null; // gewollt: Adressbücher nicht lesbar, gesammelte nicht markiert
  }
}

// Zeile des gesammelten Buchs markieren (mc-hide-collected/data-mc-collected, spaces.css blendet sie aus)
function markCollectedRows(doc, books) {
  const hide = Services.prefs.getBoolPref(HIDE_COLLECTED_PREF, true);
  doc.documentElement.toggleAttribute("mc-hide-collected", hide);
  const uid = collectedBook()?.UID || null;
  for (const row of books.querySelectorAll(":scope > li")) {
    row.toggleAttribute("data-mc-collected", !!uid && row.dataset.uid == uid);
  }
  return hide;
}

// Schon beim Aufbau der Seite markieren, sobald die Liste der Adressbücher steht, nicht erst mit
// hookCollectedAddresses beim Nachlauf nach dem Laden – sonst stand die Zeile beim ersten Öffnen im ersten Bild mit
// Thunderbirds Adressbuch-Symbol da und verschwand nach rund 80 ms (gemessen). Neue Zeilen bis dahin ebenso; danach
// übernimmt der Beobachter von hookCollectedAddresses. Aufgerufen beim Einfügen des Dokuments (noch ohne Liste):
// Thunderbird legt die Zeilen schon beim Einlesen an (ab-tree-listbox), DOMContentLoaded kommt erst nach den
// Modul-Skripten der Seite – dazwischen kann ein Bild gezeichnet werden (CI Mac 9.12.2026 Lauf 48222439256: Zeile
// „Collected Addresses“ 533 ms sichtbar)
function markCollectedEarly(cw) {
  const doc = cw.document;
  const books = doc.getElementById("books");
  if (!books) {
    // Liste noch nicht eingelesen: warten, bis sie da ist (Beobachter-Rückruf vor dem nächsten Bild)
    if (!doc.documentElement || doc.__mcCollectedWait) {
      return;
    }
    doc.__mcCollectedWait = true;
    const wait = new cw.MutationObserver(() => {
      if (doc.getElementById("books")) {
        wait.disconnect();
        markCollectedEarly(cw);
      }
    });
    wait.observe(doc, { childList: true, subtree: true });
    cw.addEventListener("DOMContentLoaded", () => wait.disconnect(), { once: true });
    return;
  }
  if (books.__mcCollected || books.__mcCollectedEarly) {
    return;
  }
  books.__mcCollectedEarly = true;
  // ebenso das ausgeblendete persönliche Adressbuch (hookPersonalBook markiert sonst erst im Nachlauf, die Zeile stand
  // beim ersten Öffnen bis zu 700 ms mit Thunderbirds Symbol da, gemessen); Auswahl und Menü bleiben dort
  const markEarly = () => {
    markCollectedRows(doc, books);
    if (!books.__mcPersonal) {
      const { uid, hidden } = personalBookState();
      for (const row of books.querySelectorAll(":scope > li")) {
        row.toggleAttribute("data-mc-pab-hidden", hidden && !!uid && row.dataset.uid == uid);
      }
    }
  };
  markEarly();
  const mo = new cw.MutationObserver(() => {
    if (books.__mcCollected) {
      mo.disconnect();
      return;
    }
    markEarly();
  });
  mo.observe(books, { childList: true });
  cw.addEventListener("unload", () => mo.disconnect(), { once: true });
}

function hookCollectedAddresses(cw, restorers) {
  const doc = cw.document;
  const books = cw.booksList;
  if (!books || books.__mcCollected) {
    return;
  }
  books.__mcCollected = true;
  const collected = collectedBook;
  // abhakbarer Eintrag im „…“-Menü der Kontaktliste, gleich unter dem für
  // das persönliche Adressbuch (hookPersonalBook)
  const menu = doc.getElementById("sortContext");
  let item = null;
  const updateItem = () => {
    const dir = collected();
    item.hidden = !dir;
    item.setAttribute("label", tr("Show Address Book “{name}”", { name: dir?.dirName || "" }));
    item.toggleAttribute("checked", !Services.prefs.getBoolPref(HIDE_COLLECTED_PREF, true));
    const pab = doc.getElementById("mcShowPersonalBook");
    if (pab && pab.nextElementSibling != item) {
      pab.after(item);
    }
  };
  if (menu && !doc.getElementById("mcShowCollected")) {
    item = doc.createXULElement("menuitem");
    item.id = "mcShowCollected";
    item.setAttribute("type", "checkbox");
    item.addEventListener("command", () => {
      // Standard (ausgeblendet) nicht im Profil speichern
      if (item.hasAttribute("checked")) {
        Services.prefs.setBoolPref(HIDE_COLLECTED_PREF, false);
      } else {
        Services.prefs.clearUserPref(HIDE_COLLECTED_PREF);
      }
    });
    menu.append(item);
    menu.addEventListener("popupshowing", updateItem);
    updateItem();
  }
  const mark = () => {
    const hide = markCollectedRows(doc, books);
    // war das gesammelte Buch (oder eine seiner Listen) gewählt: auf „Alle Adressbücher“ wechseln
    if (hide && books.selectedRow?.closest("li[data-mc-collected]")) {
      books.selectedIndex = 0;
    }
  };
  const mo = new cw.MutationObserver(mark);
  mo.observe(books, { childList: true });
  const prefObs = () => mark();
  Services.prefs.addObserver(HIDE_COLLECTED_PREF, prefObs);
  mark();
  // Tab geschlossen: Beobachter sofort abmelden (Fenster-Restorer werden
  // dann nur verworfen, nicht ausgeführt)
  const detach = () => {
    mo.disconnect();
    Services.prefs.removeObserver(HIDE_COLLECTED_PREF, prefObs);
  };
  cw.addEventListener("unload", detach, { once: true });
  restorers?.push(() => {
    detach();
    cw.removeEventListener("unload", detach);
    menu?.removeEventListener("popupshowing", updateItem);
    item?.remove();
    doc.documentElement.removeAttribute("mc-hide-collected");
    delete books.__mcCollected;
  });
}

// Adressbuch: das persönliche Adressbuch (ldap_2.servers.pab, lässt sich in
// Thunderbird nicht löschen) in der Seitenleiste ausblenden, solange es leer
// ist – wer Konten (CardDAV) nutzt, braucht es nicht. Ein- und Ausblenden über
// das „…“-Menü der Kontaktliste (Pref, ohne eigene Wahl gilt „leer = aus“).
// Nie ausgeblendet, wenn es das einzige sichtbare Adressbuch ist. Kommt ein
// Kontakt hinein (z. B. über den Stern im Mailkopf), wird es eingeblendet –
// sonst entstünden Kontakte in einem unsichtbaren Buch.
const SHOW_PAB_PREF = "extensions.mailcards.showPersonalAddressBook";

function personalBookState() {
  let pab = null;
  let others = [];
  try {
    const hideCollected = Services.prefs.getBoolPref(HIDE_COLLECTED_PREF, true);
    const dirs = MailServices.ab.directories;
    pab = dirs.find(d => d.URI == PAB_URI) || null;
    others = dirs.filter(d => d.URI != PAB_URI && !(hideCollected && d.dirPrefId == "ldap_2.servers.history"));
  } catch (e) {
    log("address books not readable", e);
  }
  if (!pab) {
    return { pab: null, uid: null, canHide: false, hidden: false };
  }
  const canHide = others.length > 0;
  let shown;
  if (Services.prefs.prefHasUserValue(SHOW_PAB_PREF)) {
    shown = Services.prefs.getBoolPref(SHOW_PAB_PREF, false);
  } else {
    try {
      shown = pab.childCardCount > 0 || pab.childNodes.length > 0;
    } catch {
      shown = true;
    }
  }
  return { pab, uid: pab.UID, canHide, hidden: canHide && !shown };
}

// global: neuer Kontakt oder neue Liste im persönlichen Adressbuch → einblenden
// (als eigene Wahl gemerkt, damit es nicht wieder verschwindet, wenn es leer wird)
function watchPersonalBook(restorers) {
  const obs = {
    observe(_subject, _topic, dirUID) {
      try {
        if (dirUID && dirUID == MailServices.ab.getDirectory(PAB_URI)?.UID && !Services.prefs.getBoolPref(SHOW_PAB_PREF, false)) {
          Services.prefs.setBoolPref(SHOW_PAB_PREF, true);
        }
      } catch (e) {
        log("pab watch error", e);
      }
    },
  };
  const TOPICS = ["addrbook-contact-created", "addrbook-list-created"];
  for (const t of TOPICS) {
    Services.obs.addObserver(obs, t);
  }
  restorers.push(() => {
    for (const t of TOPICS) {
      Services.obs.removeObserver(obs, t);
    }
  });
}

function hookPersonalBook(cw, restorers) {
  const doc = cw.document;
  const books = cw.booksList;
  if (!books || books.__mcPersonal) {
    return;
  }
  books.__mcPersonal = true;
  const mark = () => {
    const { uid, hidden } = personalBookState();
    for (const row of books.querySelectorAll(":scope > li")) {
      row.toggleAttribute("data-mc-pab-hidden", hidden && !!uid && row.dataset.uid == uid);
    }
    // war es (oder eine seiner Listen) gewählt: auf „Alle Adressbücher“ wechseln
    if (hidden && books.selectedRow?.closest("li[data-mc-pab-hidden]")) {
      books.selectedIndex = 0;
    }
    if (item) {
      updateItem();
    }
  };
  // abhakbarer Eintrag im „…“-Menü, Abschnitt „View“
  const menu = doc.getElementById("sortContext");
  let item = null;
  const updateItem = () => {
    const { pab, canHide, hidden } = personalBookState();
    item.hidden = !pab;
    item.setAttribute("label", tr("Show Address Book “{name}”", { name: pab?.dirName || "" }));
    item.toggleAttribute("checked", !hidden);
    item.toggleAttribute("disabled", !canHide);
  };
  if (menu && !doc.getElementById("mcShowPersonalBook")) {
    item = doc.createXULElement("menuitem");
    item.id = "mcShowPersonalBook";
    item.setAttribute("type", "checkbox");
    item.addEventListener("command", () => {
      Services.prefs.setBoolPref(SHOW_PAB_PREF, item.hasAttribute("checked"));
    });
    const after = doc.getElementById("mcHideDuplicates");
    if (after) {
      after.after(item);
    } else {
      menu.append(item);
    }
    menu.addEventListener("popupshowing", updateItem);
    updateItem();
  }
  const mo = new cw.MutationObserver(mark);
  mo.observe(books, { childList: true });
  const prefObs = () => mark();
  Services.prefs.addObserver(SHOW_PAB_PREF, prefObs);
  Services.prefs.addObserver(HIDE_COLLECTED_PREF, prefObs);
  mark();
  // Tab geschlossen: Beobachter sofort abmelden (siehe hookCollectedAddresses)
  const detach = () => {
    mo.disconnect();
    Services.prefs.removeObserver(SHOW_PAB_PREF, prefObs);
    Services.prefs.removeObserver(HIDE_COLLECTED_PREF, prefObs);
  };
  cw.addEventListener("unload", detach, { once: true });
  restorers?.push(() => {
    detach();
    cw.removeEventListener("unload", detach);
    menu?.removeEventListener("popupshowing", updateItem);
    item?.remove();
    for (const row of books.querySelectorAll("li[data-mc-pab-hidden]")) {
      row.removeAttribute("data-mc-pab-hidden");
    }
    delete books.__mcPersonal;
  });
}

// Adressbuch: „All Address Books“ heißt wie in Apple Kontakte „All Contacts“ („Alle Kontakte“);
// Thunderbird setzt den Text über Fluent, deshalb wird er bei jeder Änderung neu gesetzt
function hookAllContactsLabel(cw, restorers) {
  const doc = cw.document;
  const nameEl = doc.querySelector("#allAddressBooks .bookRow-name");
  if (!nameEl || nameEl.__mcAllContacts) {
    return;
  }
  nameEl.__mcAllContacts = { l10n: nameEl.getAttribute("data-l10n-id") };
  const apply = () => {
    nameEl.removeAttribute("data-l10n-id");
    const text = tr("All Contacts");
    if (nameEl.textContent != text) {
      nameEl.textContent = text;
    }
  };
  const mo = new cw.MutationObserver(apply);
  mo.observe(nameEl, { childList: true, characterData: true, subtree: true, attributes: true, attributeFilter: ["data-l10n-id"] });
  apply();
  restorers?.push(() => {
    mo.disconnect();
    const { l10n } = nameEl.__mcAllContacts;
    delete nameEl.__mcAllContacts;
    if (l10n) {
      nameEl.setAttribute("data-l10n-id", l10n);
      doc.l10n?.translateElements([nameEl]);
    }
  });
}

// Langes Drücken am Touchscreen (SWI3w): Gecko schickt dafür „contextmenu“ mit der linken Taste (unter Windows beim
// Loslassen, unter Linux beim Halten). Thunderbird hält alles außer Taste 2 für die Tastatur und öffnet das Menü für
// die ausgewählte Zeile statt für die gedrückte – „Löschen“ träfe die falsche Mail. Darum an der Liste abfangen und
// an derselben Stelle als Rechtsklick weiterschicken; Maus, Trackpad und Tastatur bleiben unberührt. Gehört wird
// an der Liste, nicht am Fenster (dort hört ggf. das Ziehen mit dem Finger zuerst)
const TOUCH_SOURCE = 5; // MouseEvent.MOZ_SOURCE_TOUCH
function hookTouchMenu(el, restorers) {
  if (!el || el.__mcTouchMenu) {
    return;
  }
  el.__mcTouchMenu = true;
  const win = el.ownerDocument.defaultView;
  const onMenu = event => {
    if (event.button == 2 || (event.inputSource ?? event.mozInputSource) != TOUCH_SOURCE) {
      return;
    }
    event.preventDefault();
    event.stopImmediatePropagation();
    event.target.dispatchEvent(new win.MouseEvent("contextmenu", {
      bubbles: true,
      cancelable: true,
      composed: true,
      view: win,
      button: 2,
      buttons: 2,
      clientX: event.clientX,
      clientY: event.clientY,
      screenX: event.screenX,
      screenY: event.screenY,
    }));
  };
  el.addEventListener("contextmenu", onMenu, true);
  restorers.push(() => {
    el.removeEventListener("contextmenu", onMenu, true);
    delete el.__mcTouchMenu;
  });
}

// ---------- Ziehen mit dem Finger nach kurzem Halten (Touchscreen) ----------
// Gemeinsame Grundlage für Mail auf Ordner und Termin verschieben bzw. verlängern: mit dem Finger beginnt das Ziehen
// erst, wenn er TOUCH_HOLD_MS lang fast still liegt (Vorbild iPad). Bewegt er sich vorher weiter als TOUCH_HOLD_SLOP,
// ist es Scrollen und bleibt es bis zum Loslassen; so wird Scrollen nie zum Ziehen. 500 ms: die Haltezeit des iPad und
// Geckos Wert für langes Drücken (ui.click_hold_context_menus.delay). 10 px: Fingerspitzen zittern beim Halten um
// einige Pixel (die Mehrwochen-Ansicht nimmt 6 px als Tippen), deutlich weniger, als ein Wischer zum Scrollen braucht.
// Maus, Trackpad und Stift laufen hier nicht durch (nur pointerType touch) und ziehen wie bisher.
const TOUCH_HOLD_MS = 500;
const TOUCH_HOLD_SLOP = 10;
// Angehoben wird beim langen Drücken des Systems (contextmenu während des Haltens, Linux): erst danach fragt Gecko bei
// der nächsten Touch-Bewegung neu, ob das Programm sie verhindert (NeedsContentResponseAfterLongTap). Der eigene
// Zeitgeber hebt nur als Rückfall an, TOUCH_HOLD_LATE nach der Haltezeit (Windows meldet langes Drücken erst beim
// Loslassen; ob Gecko dort neu fragt, zeigt nur die Messung am Gerät)
const TOUCH_HOLD_LATE = 50;
// Protokoll für die Messung am Touchgerät: je Ereignis Art, ms seit dem Aufsetzen, Lage, angehoben, verhindert
const TOUCH_LOG_PREF = "extensions.mailcards.touchLog";
// Was ein Finger gerade tut: dx, dy Weg seit dem Aufsetzen, ms Zeit seit dem Aufsetzen. "scroll": weiter als die
// Schwelle bewegt (Scrollen, nie mehr Ziehen), "lift": lange genug still (Ziehen beginnt), "wait": noch offen
function touchHoldDecide(dx, dy, ms, hold = TOUCH_HOLD_MS, slop = TOUCH_HOLD_SLOP) {
  if (dx * dx + dy * dy > slop * slop) {
    return "scroll";
  }
  return ms >= hold ? "lift" : "wait";
}

// Halten und Ziehen mit dem Finger im Fenster win, auf den Flächen areas (Elemente, auf denen gezogen werden kann, z. B.
// die Mailliste; ein Vorfahr des Elements, an dem hookTouchMenu hört, damit das lange Drücken zuerst hier ankommt).
// h.pick(event) liefert zum Aufsetzen den Gegenstand (oder null: nichts zu ziehen), h.lift(ctx, s) beginnt das Ziehen
// (false: doch nicht), h.move(ctx, event) folgt dem Finger, h.drop(ctx, event) legt ab, h.cancel(ctx) bricht ab (System
// bricht die Geste ab, Finger ohne Weg losgelassen), h.menuOk(ctx) (wahlweise) sagt, ob das Kontextmenü nach dem
// Halten ohne Weg noch an derselben Stelle nachgeholt werden darf. Nach dem Anheben verhindert ein nicht passiver touchmove-Hörer an
// den Flächen das Scrollen des Systems (sonst schickt Gecko pointercancel und das Ziehen bricht ab); vor dem Anheben
// tut er nichts, Wischen bleibt Scrollen. Nur an den Flächen, nie am Fenster: dort müsste jedes Scrollen mit dem Finger
// auf das Programm warten. Am Fenster hängen nur passive Zeiger-Hörer. Während des Ziehens zeigt der Finger kein
// Kontextmenü; hebt er nach dem Halten ohne Weg ab, kommt das unterdrückte Kontextmenü an derselben Stelle nach.
// Liefert die Funktion zum Aushängen.
function hookTouchHoldDrag(win, h, areas) {
  const places = [...(areas || [])].filter(Boolean);
  const holdMs = TOUCH_HOLD_MS + TOUCH_HOLD_LATE;
  let s = null;
  let replay = false;
  // (nach einem Ziehen mit Weg: ein langes Drücken, das Windows erst beim Loslassen meldet, öffnet kein Menü mehr)
  let quietUntil = 0;
  const now = () => win.performance.now();
  // Protokoll (Schalter TOUCH_LOG_PREF): Zeit seit dem letzten Aufsetzen eines Fingers, auch wenn kein Ziehen läuft
  // (Wischen vor dem Halten, Abbruch durch das System danach); pointermove höchstens alle 30 ms und bei jedem
  // Wechsel von „angehoben“, damit eine Messung nicht die Höchstzahl an Protokollzeilen aufbraucht
  let logT0 = null;
  let moveLogged = { t: -Infinity, lifted: null };
  const record = event => {
    if (!Services.prefs.getBoolPref(TOUCH_LOG_PREF, false)) {
      return;
    }
    const lifted = !!s?.lifted;
    if (event.type == "pointermove") {
      if (now() - moveLogged.t < 30 && moveLogged.lifted === lifted) {
        return;
      }
      moveLogged = { t: now(), lifted };
    }
    const p = event.changedTouches?.[0] || event;
    log("touch", event.type, logT0 == null ? "-" : Math.round(now() - logT0), Math.round(p.clientX), Math.round(p.clientY),
      lifted ? "angehoben" : "-", event.defaultPrevented ? "verhindert" : "-");
  };
  const stop = () => {
    if (s) {
      win.clearTimeout(s.timer);
    }
    s = null;
  };
  const lift = () => {
    if (!s || s.lifted) {
      return;
    }
    let ok = false;
    try {
      ok = h.lift(s.ctx, s);
    } catch (e) {
      log("touch lift error", String(e).slice(0, 160));
    }
    if (!ok) {
      stop();
      return;
    }
    s.lifted = true;
  };
  const onDown = event => {
    if (event.pointerType != "touch") {
      return;
    }
    // (ein zweiter Finger oder ein verlorenes Loslassen: alles Laufende abbrechen, nichts ablegen; der erste Finger
    // zieht danach nicht weiter, und ein zweiter Finger beginnt selbst kein Ziehen)
    if (s) {
      const old = s;
      stop();
      if (old.lifted) {
        h.cancel(old.ctx);
      }
    }
    if (!event.isPrimary) {
      record(event);
      return;
    }
    logT0 = now();
    moveLogged = { t: -Infinity, lifted: null };
    const ctx = h.pick(event);
    if (ctx) {
      s = { id: event.pointerId, x0: event.clientX, y0: event.clientY, t0: now(), ctx, lifted: false, moved: false, menu: null };
      s.timer = win.setTimeout(lift, holdMs);
    }
    record(event);
  };
  const onMove = event => {
    if (event.pointerType == "touch") {
      record(event);
    }
    if (!s || event.pointerId != s.id) {
      return;
    }
    const step = touchHoldDecide(event.clientX - s.x0, event.clientY - s.y0, now() - s.t0, holdMs);
    if (!s.lifted) {
      // (vor dem Halten bewegt: Scrollen; der Zeitgeber kann knapp hinter dem letzten Ereignis liegen)
      if (step == "scroll") {
        stop();
      } else if (step == "lift") {
        lift();
      }
      return;
    }
    // (passiver Hörer: kein preventDefault, nur andere Hörer fernhalten)
    event.stopPropagation();
    // (Zittern beim Halten zählt nicht als Weg: sonst würde ein Termin um eine Viertelstunde verschoben)
    s.moved ||= step == "scroll";
    if (s.moved) {
      h.move(s.ctx, event);
    }
  };
  const onUp = event => {
    if (event.pointerType == "touch") {
      record(event);
    }
    if (!s || event.pointerId != s.id) {
      return;
    }
    const old = s;
    stop();
    if (!old.lifted) {
      return;
    }
    event.stopPropagation();
    if (old.moved) {
      quietUntil = now() + 400;
    }
    if (event.type == "pointerup" && old.moved) {
      h.drop(old.ctx, event);
      return;
    }
    h.cancel(old.ctx);
    // gehalten und ohne Weg losgelassen: das unterdrückte Kontextmenü des Systems als Rechtsklick an derselben Stelle
    // nachholen, wie hookTouchMenu es tut (ein eigenes Ereignis mit Taste 2 geht in jeder Fassung; windowUtils.
    // sendMouseEvent gibt es seit Thunderbird 162 nicht mehr); h.menuOk(ctx) kann es verweigern (die Zeile zeigt
    // inzwischen etwas anderes)
    const menu = old.menu;
    let menuOk = true;
    try {
      menuOk = h.menuOk?.(old.ctx) ?? true;
    } catch (e) {
      menuOk = false;
      log("touch menu check error", String(e).slice(0, 160));
    }
    if (!old.moved && menu && menuOk && event.type == "pointerup" && menu.target?.isConnected) {
      replay = true;
      try {
        menu.target.dispatchEvent(new win.MouseEvent("contextmenu", {
          bubbles: true,
          cancelable: true,
          composed: true,
          view: win,
          button: 2,
          buttons: 2,
          clientX: menu.x,
          clientY: menu.y,
          screenX: menu.screenX,
          screenY: menu.screenY,
        }));
      } catch (e) {
        log("touch menu replay error", String(e).slice(0, 160));
      } finally {
        replay = false;
      }
    }
  };
  const onMenu = event => {
    if (replay) {
      return;
    }
    if (!s) {
      if (now() < quietUntil && (event.inputSource ?? event.mozInputSource) == TOUCH_SOURCE) {
        event.preventDefault();
        event.stopPropagation();
      }
      return;
    }
    // (das lange Drücken des Systems: Ziehen beginnt jetzt, der eigene Zeitgeber ist nur der Rückfall)
    if (!s.lifted && touchHoldDecide(event.clientX - s.x0, event.clientY - s.y0, 0) != "scroll") {
      lift();
    }
    if (s?.lifted) {
      event.preventDefault();
      event.stopPropagation();
      s.menu = { x: event.clientX, y: event.clientY, screenX: event.screenX, screenY: event.screenY, target: event.target };
    }
    record(event);
  };
  const onTouch = event => {
    if (event.type == "touchmove" && s?.lifted) {
      event.preventDefault();
    }
    record(event);
  };
  // Fenster: nur passive Zeiger-Hörer (bremsen kein Scrollen); Flächen: touchmove nicht passiv, touchstart nur fürs Protokoll
  const atWin = [["pointerdown", onDown], ["pointermove", onMove], ["pointerup", onUp], ["pointercancel", onUp]];
  const atArea = [["touchstart", onTouch, true], ["touchmove", onTouch, false], ["contextmenu", onMenu, false]];
  for (const [type, fn] of atWin) {
    win.addEventListener(type, fn, { capture: true, passive: true });
  }
  for (const el of places) {
    for (const [type, fn, passive] of atArea) {
      el.addEventListener(type, fn, { capture: true, passive });
    }
  }
  return () => {
    for (const [type, fn] of atWin) {
      win.removeEventListener(type, fn, { capture: true });
    }
    for (const el of places) {
      for (const [type, fn] of atArea) {
        el.removeEventListener(type, fn, { capture: true });
      }
    }
    if (s?.lifted) {
      h.cancel(s.ctx);
    }
    stop();
  };
}

// Adressbuch wie Apple Kontakte: nie eine Kontaktliste ohne gewählten Kontakt.
// Beim Öffnen und nach jedem Neuaufbau der Liste (Buchwechsel, Suche, Löschen)
// den zuletzt gewählten Kontakt wieder wählen, sonst den ersten Kontakt aus
// einem sichtbaren Adressbuch. Gemerkt wird nur, was der Nutzer selbst wählt.
const LAST_CONTACT_PREF = "extensions.mailcards.lastContact";

function hookLastContact(cw, restorers) {
  const pane = cw.detailsPane;
  const books = cw.booksList;
  const list = cw.cardsPane?.cardsList;
  if (!pane || !books || !list || typeof pane.displayCards != "function" || pane.__mcLastContact) {
    return;
  }
  pane.__mcLastContact = true;
  let own = false;
  let initial = true;
  let timer = null;
  const bookVisible = uid => {
    const row = uid && books.querySelector(`:scope > li[data-uid="${uid}"]`);
    return !row || cw.getComputedStyle(row).display != "none";
  };
  const remember = () => {
    if (own) {
      return;
    }
    try {
      const idx = list.selectedIndices;
      const card = idx.length == 1 ? list.view?.getCardFromRow(idx[0]) : null;
      if (card?.UID) {
        Services.prefs.setStringPref(LAST_CONTACT_PREF, `${card.directoryUID || ""} ${card.UID}`);
      }
    } catch (e) {
      log("last contact save error", e);
    }
  };
  const ensure = () => {
    timer = null;
    try {
      const view = list.view;
      if (pane.isEditing || !view || list.selectedIndices.length) {
        initial = false;
        return;
      }
      const n = view.rowCount || 0;
      const [dirUID, cardUID] = Services.prefs.getStringPref(LAST_CONTACT_PREF, "").split(" ");
      let index = -1;
      for (let i = 0; cardUID && i < n; i++) {
        if (view.getCardFromRow(i)?.UID == cardUID) {
          index = i;
          break;
        }
      }
      // beim Öffnen: steht der Kontakt nicht im gewählten Buch, in sein Buch wechseln
      if (index < 0 && initial && dirUID && books.selectedIndex != 0) {
        initial = false;
        const bi = books.getIndexForUID?.(dirUID) ?? -1;
        if (bi > 0 && bi != books.selectedIndex && bookVisible(dirUID)) {
          books.selectedIndex = bi;
          return;
        }
      }
      initial = false;
      if (index < 0) {
        // Rückfall: erster Kontakt aus einem sichtbaren Adressbuch
        for (let i = 0; i < n; i++) {
          if (bookVisible(view.getCardFromRow(i)?.directoryUID)) {
            index = i;
            break;
          }
        }
      }
      if (index < 0 && n) {
        index = 0;
      }
      if (index >= 0) {
        own = true;
        try {
          list.selectedIndex = index;
        } finally {
          own = false;
        }
      }
    } catch (e) {
      log("last contact error", e);
    }
  };
  const schedule = () => {
    if (!timer) {
      timer = cw.setTimeout(ensure, 0);
    }
  };
  const origDisplay = pane.displayCards;
  pane.displayCards = function (cards = [], ...rest) {
    const result = origDisplay.call(this, cards, ...rest);
    if (!cards?.length) {
      schedule();
    }
    return result;
  };
  list.addEventListener("select", remember);
  schedule();
  restorers?.push(() => {
    pane.displayCards = origDisplay;
    list.removeEventListener("select", remember);
    if (timer) {
      cw.clearTimeout(timer);
    }
    delete pane.__mcLastContact;
  });
}

// Kontaktfoto wie Apple Kontakte: im Fotodialog jederzeit ein anderes Bild wählen
// („Choose…“, öffnet Thunderbirds Dateifeld), Ausschnitt rund mit Zoom-Regler
// darunter (vergrößert/verkleinert um die Mitte; verschieben per Ziehen wie bisher)
function hookPhotoDialog(cw, restorers = null) {
  const pd = cw.photoDialog;
  const doc = cw.document;
  const dialog = doc.getElementById("photoDialog");
  if (!pd || !dialog || ownedElement(doc, "mcPhotoChoose")) {
    return;
  }
  pd.init?.();
  const X = "http://www.w3.org/1999/xhtml";
  const choose = doc.createElementNS(X, "button");
  choose.id = "mcPhotoChoose";
  choose.__mcOwner = HOOK_OWNER;
  choose.className = "button";
  choose.type = "button";
  choose.textContent = tr("Choose…");
  // (ESR 153 hat noch keine Datei-Eingabe, dort öffnet _showFilePicker die Auswahl)
  choose.addEventListener("click", () => (pd._inputTarget ? pd._inputTarget.click() : pd._showFilePicker?.()));
  const menu = dialog.querySelector(".dialog-menu-container");
  menu?.prepend(choose);
  const zoom = doc.createElementNS(X, "input");
  zoom.id = "mcPhotoZoom";
  zoom.type = "range";
  zoom.min = "0";
  zoom.max = "100";
  zoom.value = "0";
  zoom.setAttribute("aria-label", tr("Zoom"));
  const svg = dialog.querySelector("svg");
  svg?.after(zoom);
  const smallSide = () => Math.min(pd._previewRect?.width || 0, pd._previewRect?.height || 0);
  // Regler 0 = größter Ausschnitt (ganzes Bild), 100 = 4-fach vergrößert
  const sizeFor = v => smallSide() / (1 + 3 * (v / 100));
  const valueFor = size => Math.round(Math.max(0, Math.min(100, ((smallSide() / size) - 1) / 3 * 100)));
  zoom.addEventListener("input", () => {
    const r = pd._cropRect;
    if (!r || !pd._previewRect) {
      return;
    }
    const size = sizeFor(Number(zoom.value));
    const cx = r.x + r.width / 2, cy = r.y + r.height / 2;
    r.width = r.height = size;
    r.x = Math.max(0, Math.min(pd._previewRect.width - size, cx - size / 2));
    r.y = Math.max(0, Math.min(pd._previewRect.height - size, cy - size / 2));
    pd._redrawCropRect();
  });
  // runder Ausschnitt statt Quadrat, Regler folgt der Größe
  const origRedraw = pd._redrawCropRect;
  pd._redrawCropRect = function (...args) {
    const result = origRedraw.apply(this, args);
    try {
      const { x, y, width } = this._cropRect;
      const rad = width / 2, cx = x + rad, cy = y + rad;
      this._cropMask.setAttribute("fill-rule", "evenodd");
      this._cropMask.setAttribute("d",
        `M0 0H${this._previewRect.width}V${this._previewRect.height}H0Z M${cx - rad} ${cy}a${rad} ${rad} 0 1 0 ${2 * rad} 0a${rad} ${rad} 0 1 0 ${-2 * rad} 0Z`);
      this._dragRect.setAttribute("rx", rad);
      this._dragRect.setAttribute("ry", rad);
      if (doc.activeElement != zoom) {
        zoom.value = String(valueFor(width));
      }
    } catch {} // gewollt: Zuschnitt-Dialog anders aufgebaut, Thunderbirds Darstellung bleibt
    return result;
  };
  // Regler nur, wenn ein Bild zum Zuschneiden da ist
  const sync = () => (zoom.hidden = !!svg?.hasAttribute("hidden"));
  const mo = new cw.MutationObserver(sync);
  if (svg) {
    mo.observe(svg, { attributes: true, attributeFilter: ["hidden"] });
  }
  sync();
  restorers?.push(() => {
    mo.disconnect();
    choose.remove();
    zoom.remove();
    pd._redrawCropRect = origRedraw;
  });
}
