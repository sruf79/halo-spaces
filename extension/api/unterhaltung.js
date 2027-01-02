/* halo.spaces – Unterhaltungsansicht (Teil der Experiment-API mailCards).
 *
 * Lädt implementation.js an der alten Stelle in dieselbe Umgebung (gemeinsamer
 * globaler Bereich der Experiment-API): die ganze Konversation als Karten in
 * der Leseansicht (ConversationCards) samt ihren Einstellungen
 * (CONVERSATION_PREF, CONVERSATION_NEWEST_PREF, CONVERSATION_MAX,
 * QUICK_REPLY_PREF) und das Einklappen des zitierten Verlaufs
 * (foldQuotedHistory) stehen danach dort direkt zur Verfügung. Zur Ladezeit
 * nur Namen nutzen, die vorher schon da sind; Namen aus implementation.js
 * (tr, log, motionMs …) erst zur Laufzeit.
 * Reihe „Code: implementation.js in Module zerlegen“ 7/8.
 */

"use strict";

// Leseansicht wie Apple Mail: die ganze Konversation – empfangene und eigene
// Mails aus allen Ordnern (globaler Suchindex), neueste oben – als Karten
// untereinander, jede mit Thunderbirds vollständiger Mailansicht (about:message).
// Thunderbird zeigt sonst nur die gewählte Mail bzw. bei einem zugeklappten
// Faden eine Textzusammenfassung. Ohne Suchindex: die Mails des Fadens im
// Ordner mit Hinweis. Einstellung „Show whole conversation“ (Standard an)
const CONVERSATION_PREF = "extensions.mailcards.fullConversation";
// Reihenfolge wie Apple Mail „Neueste Nachricht oben anzeigen“ (Standard an)
const CONVERSATION_NEWEST_PREF = "extensions.mailcards.conversationNewestFirst";
// so viele Mails zeigt eine Konversation beim Öffnen (dazu immer die gewählte); je Klick auf „ältere anzeigen“ kommen
// noch einmal so viele
const CONVERSATION_MAX = 30;
// frühere Schnellantwort unter der Mail (entfernt): alte Einstellung beim Start löschen
const QUICK_REPLY_PREF = "extensions.mailcards.quickReply";
// so lange wartet die Konversation höchstens auf ihre sichtbaren Karten, bevor sie erscheint
const CONVERSATION_READY_MS = 500;
// so lange gelten die Karten unter einer noch ladenden Karte im Bild höchstens als nicht gesehen (markSeen)
const CONVERSATION_GROW_MS = 5000;
// so viele Karten laden zugleich, bis die Konversation erscheint bzw. danach: jede ist eine ganze Mailansicht, alle auf
// einmal wurden erst gemeinsam fertig
const CONVERSATION_PARALLEL = 2;
const CONVERSATION_PARALLEL_SHOWN = 4;

// Entwurf: liegt in einem Entwürfe-Ordner (oder darunter). Er steht in der
// Konversation, gekennzeichnet, ist aber nie Ziel einer Antwort
function isDraft(hdr) {
  try {
    return !!hdr?.folder?.isSpecialFolder(Ci.nsMsgFolderFlags.Drafts, true);
  } catch {
    return false; // gewollt: Ordner ohne diese Auskunft
  }
}

// Befehle, die eine Mail beantworten oder an andere weitergeben – auf einen Entwurf gehen sie nie
const ANSWER_CMDS = new Set(["cmd_reply", "cmd_replySender", "cmd_replyall", "cmd_replyGroup", "cmd_replylist", "cmd_forward",
  "cmd_forwardInline", "cmd_forwardAttachment", "cmd_redirect"]);

// Passt „Antwort an Newsgroup“ bzw. „Antwort an Liste“ zur Mail der Karte (wie Thunderbirds isCommandEnabled: Ordner
// einer Newsgroup oder Kopf Newsgroups; Kopf List-Post)? undefined: Köpfe der Karte noch nicht geladen; andere
// Befehle passen immer
function answerFits(command, card) {
  if (command != "cmd_replyGroup" && command != "cmd_replylist") {
    return true;
  }
  if (command == "cmd_replyGroup" && card.__mcHdr?.folder?.flags & Ci.nsMsgFolderFlags.Newsgroup) {
    return true;
  }
  const headers = card.querySelector?.(".mc-conv-browser")?.contentWindow?.currentHeaderData;
  return headers && Object.keys(headers).length ? !!headers[command == "cmd_replyGroup" ? "newsgroups" : "list-post"] : undefined;
}

// Ziel von Antworten und Weiterleiten in der Konversation: die angeklickte
// Karte, sonst die neueste Mail, die kein Entwurf ist (beim Öffnen ist keine
// Karte gewählt, Board Qywmk); nur Karten mit Ordner. Ein angeklickter Entwurf
// (und eine Konversation nur aus Entwürfen) bleibt das Ziel – die Antwort-
// Befehle sind dann gesperrt
function conversationTarget(cards, isSelected = c => c.classList.contains("mc-selected"), draft = isDraft) {
  const list = (cards || []).filter(c => c?.__mcHdr?.folder);
  const newest = some => some.reduce((a, b) => (!a || b.__mcHdr.date > a.__mcHdr.date ? b : a), null);
  return list.find(isSelected) || newest(list.filter(c => !draft(c.__mcHdr))) || newest(list);
}

// Karte ohne Maus wählen (Vorgabe designer 25.12.2026): Alt+↓ bzw. Alt+↑ (Mac ⌥) wählen die nächste Mail nach unten
// bzw. oben, Esc nimmt den Rahmen weg. Nur mit Fokus in der Mailliste oder in der Konversation, nie in Eingabefeldern,
// offenen Menüs, der Ordnerliste (dort öffnet Alt+↓ das Warndreieck) und im Stapel der Mehrfachauswahl; ohne weitere
// Zusatztaste und ohne AltGr. Eine offene Suche und ein Dialog haben bei Esc Vorrang.
// ev: key, alt, ctrl, meta, shift, altGraph, composing, handled (schon von einem anderen Hörer genommen);
// ctx: zone („list“, „conv“, „folders“, „field“, „other“), menu, dialog, search, stack, cards (Zahl der Karten),
// selected (eine Karte ist umrandet). Ergebnis „next“, „prev“, „clear“ oder null (Taste bleibt, wie sie ist)
function convCardKey(ev, ctx) {
  if (!ev || !ctx || ev.handled || ev.composing || ctx.stack || ctx.menu || (ctx.zone != "list" && ctx.zone != "conv")) {
    return null;
  }
  if (ev.ctrl || ev.meta || ev.shift || ev.altGraph) {
    return null;
  }
  if (ev.key == "Escape") {
    return !ev.alt && ctx.selected && !ctx.dialog && !ctx.search ? "clear" : null;
  }
  if (!ev.alt || (ev.key != "ArrowDown" && ev.key != "ArrowUp") || !(ctx.cards >= 2)) {
    return null;
  }
  return ev.key == "ArrowDown" ? "next" : "prev";
}

// Karte, die Alt+↓ (dir 1) bzw. Alt+↑ (dir -1) wählt. cards in der Reihenfolge der Ansicht: top, head (Unterkante des
// Mailkopfs), selected; view: top, bottom des Bildes. Ohne gewählte Karte die oberste, deren Kopf ganz im Bild ist (ohne
// solche die, in der das Bild beginnt); am Anfang und am Ende bleibt die Wahl stehen. -1 = keine Karte
function convCardStep(cards, dir, view) {
  if (!cards?.length) {
    return -1;
  }
  const i = cards.findIndex(c => c.selected);
  if (i >= 0) {
    return Math.max(0, Math.min(cards.length - 1, i + dir));
  }
  const seen = cards.findIndex(c => c.top >= view.top && c.head <= view.bottom);
  if (seen >= 0) {
    return seen;
  }
  let at = 0;
  cards.forEach((c, n) => {
    if (c.top <= view.top) {
      at = n;
    }
  });
  return at;
}

// Scrollstand, auf den die gewählte Karte rollt: nur, wenn ihr Kopf nicht ganz im Bild ist (force: ein weiches Rollen
// zu einer früher gewählten Karte läuft noch, dann immer zur zuletzt gewählten); sie beginnt dann gap px unter dem
// oberen Rand. null = nicht rollen
function convCardScroll(card, view, scrollTop, force = false, gap = 12) {
  if (!card || (!force && card.top >= view.top && card.head <= view.bottom)) {
    return null;
  }
  return Math.max(0, Math.round(scrollTop + card.top - view.top - gap));
}

// Konversation fertig zum Zeigen: jede Karte, die im Blickfeld beginnt (oberer
// Rand über dessen Unterkante), hat ihre Mail geladen und einmal vermessen –
// sonst stünden leere Rahmen im Bild bzw. die Karten sprängen beim Wachsen
function conversationReady(cards, bottom) {
  const visible = (cards || []).filter(c => c.top < bottom);
  return visible.length > 0 && visible.every(c => c.fitted);
}

// Karte gilt als gesehen (erst dann gelesen, wie Apple Mail): von ihr steht die
// Hälfte bzw. mindestens 120 px im Bild der Konversation (bei einem niedrigen
// Bild dessen halbe Höhe); eine Karte ohne Höhe (noch nicht vermessen) nie
function cardSeen(top, bottom, viewTop, viewBottom) {
  const height = bottom - top;
  const overlap = Math.min(bottom, viewBottom) - Math.max(top, viewTop);
  return height > 0 && overlap > 0 && overlap >= Math.min(120, height / 2, (viewBottom - viewTop) / 2);
}

// Zielhöhe einer Konversationskarte: rest = Kopf, Anhänge … (alles außer dem Mailtext), scrollH/clientH = scrollHeight
// und clientHeight des Mailtexts, content = Höhe seines Inhalts, ueberstand = gemerkter Rest, der unten über den Kasten
// ragt (Nachprüfen in fit()), breite/breiteVorher = Breite des Mailtexts jetzt und bei der letzten Messung.
// Nur bei echtem Überlauf zählt scrollHeight (es ist nie kleiner als die sichtbare Fläche); darin steckt der Überstand
// schon, er kommt dann nicht noch einmal dazu, sondern wird aus dem Überlauf neu gemerkt (sonst war die Karte nach einem
// nachladenden Bild um ihn zu hoch). Bei anderer Breite gilt der alte Überstand nicht mehr (Zeilen brechen anders um;
// sonst behielt die Karte nach einem breiteren Fenster Leerraum)
function cardFitHeight({ rest, scrollH, clientH, content, zoom = 1, ueberstand = 0, breite, breiteVorher }) {
  const ausScroll = scrollH > clientH + 1 && scrollH > content;
  const ue = ausScroll ? Math.max(0, Math.ceil((scrollH - content) * zoom)) : breite == breiteVorher ? ueberstand || 0 : 0;
  return { height: Math.ceil(rest + (ausScroll ? scrollH : content) * zoom) + 2 + (ausScroll ? 0 : ue), ueberstand: ue };
}

// Höhe nach dem Nachprüfen: bleibt im Mailtext rest2 (Pixel der Karte) zu scrollen, wächst die Karte auf dieselbe Höhe
// wie bei einem Überlauf in cardFitHeight, also samt 2 px Luft unter dem Inhalt (height = jetzt gesetzte Höhe, übrige
// Werte frisch gemessen wie dort). Nur um rest2 gewachsen fehlten die 2 px: nach einem breiteren Fenster (gemerkter
// Überstand bei anderer Breite verworfen, die Zielhöhe zu klein) stieß der Text unten an die Kante der Karte, schmaler
// wieder 2 px darunter. ueberstand so, dass die nächste Messung ohne Überlauf bei gleicher Breite dieselbe Höhe ergibt
function cardRestHeight({ height, rest2, rest, scrollH, content, zoom = 1, ueberstand = 0 }) {
  const ziel = Math.max(height + rest2, Math.ceil(rest + scrollH * zoom) + 2);
  return { height: ziel, ueberstand: Math.max((ueberstand || 0) + rest2, ziel - Math.ceil(rest + content * zoom) - 2) };
}

// Nachprüfen einer Karte (Rest, der im Mailtext noch zu scrollen bleibt) nur bei aktuellem Maß: eine eben gesetzte
// Höhe der Karte kommt erst mit dem Umbruch der äußeren Dokumente bei about:message und beim Mailtext an. Vorher ist
// dessen Ansicht noch so niedrig wie zuvor, scrollMaxY meldete den Unterschied als Überstand, die Karte wuchs um ihn und
// behielt ihn bei gleicher Breite als Leerraum (erst eine andere Zoomstufe oder Breite gab ihn frei, die Karte wurde
// dann beim Vergrößern kleiner). browserH: Höhe des Browsers der Karte, cardViewH: innerHeight von about:message darin,
// paneH: Höhe des Mailtext-Browsers, textViewH: innerHeight des Mailtexts (in dessen Pixeln, Stufe zoom)
function cardViewCurrent({ browserH, cardViewH, paneH, textViewH, zoom = 1 }) {
  return Math.abs(cardViewH - browserH) <= 1 && Math.abs(textViewH * zoom - paneH) <= zoom + 1;
}

// Karten, die jetzt laden dürfen (cards in der Reihenfolge der Ansicht: top, bottom, wanted = in der Nähe und noch
// nicht geladen; free = freie Plätze): zuerst die im Blickfeld (view), die übrigen nur, wenn die Konversation schon
// zu sehen ist (shown)
function conversationNext(cards, view, free, shown) {
  const wanted = cards.filter(c => c.wanted);
  const visible = wanted.filter(c => c.top < view.bottom && c.bottom > view.top);
  return [...visible, ...(shown ? wanted.filter(c => !visible.includes(c)) : [])].slice(0, Math.max(0, free));
}

// dieselbe Mail: gleicher Ordner und Schlüssel (Suchindex und Ordner liefern für
// eine Mail nicht immer dasselbe Objekt)
function sameMail(a, b) {
  return a == b || (!!a && !!b && a.messageKey == b.messageKey && !!a.folder && a.folder.URI == b.folder?.URI);
}

// lange Konversation (sorted: neueste zuerst): shown sind die neuesten max Mails
// und immer die gewählte (als letzte, wenn sie älter ist), rest die übrigen.
// Entwürfe stehen immer dabei und belegen keinen der max Plätze
function conversationPick(sorted, hdr, max, same = sameMail, draft = isDraft) {
  const extra = sorted.filter(m => draft(m) && !same(m, hdr));
  const mails = sorted.filter(m => !extra.includes(m));
  const shown = mails.slice(0, max), rest = mails.slice(max);
  const i = rest.findIndex(m => same(m, hdr));
  if (i >= 0) {
    shown.push(...rest.splice(i, 1));
  }
  return { shown: extra.length ? [...shown, ...extra].sort((a, b) => b.date - a.date) : shown, rest };
}

// Platz in den Karten (dates in der Reihenfolge der Ansicht) für eine Mail bzw. für den Knopf vor den älteren Mails,
// deren neueste date trägt: Stelle der Karte, vor die er gehört, -1 = ans Ende
function conversationSlot(dates, date, newestFirst) {
  return dates.findIndex(d => (newestFirst ? d < date : d >= date));
}

// Zahl der Mails einer angezeigten Konversation: Karten und die noch nicht
// gezeigten älteren Mails (box.__mcRest)
function conversationTotal(box) {
  return box.querySelectorAll(".mc-conv-card").length + (box.__mcRest?.length || 0);
}

function updateConversationCount(box) {
  const count = box?.querySelector(".mc-conv-count");
  if (count) {
    count.textContent = tr("{n} messages", { n: conversationTotal(box) });
  }
}

class ConversationCards {
  // browser: im eigenen Nachrichtenfenster dessen Mailansicht (about:message),
  // über der die Karten liegen – sonst die Leseansicht im Hauptfenster
  constructor(win, pane, { browser = null } = {}) {
    this.win = win;
    this.pane = pane;
    this.browser = browser;
    this.seq = 0;
    this.box = null;
    // Mails, deren Archivieren noch läuft („Ordner#Schlüssel“): Löschen usw. warten so lange
    this.archiving = new Set();
  }

  enabled() {
    return Services.prefs.getBoolPref(CONVERSATION_PREF, true);
  }

  hdrFromURI(uri) {
    try {
      return MailServices.messageServiceFromURI(uri).messageURIToMsgHdr(uri);
    } catch {
      return null;
    }
  }

  // eigene Adressen (alle Identitäten) – eigene Mails werden abgesetzt
  ownAddresses() {
    const set = new Set();
    for (const id of MailServices.accounts.allIdentities) {
      if (id.email) {
        set.add(id.email.toLowerCase());
      }
    }
    return set;
  }

  // alle Mails der Konversation: Suchindex (alle Ordner), sonst Faden im Ordner;
  // messages in der Reihenfolge der Ansicht, rest die nicht gezeigten älteren (neueste zuerst)
  async collect(hdr) {
    let list = [];
    // Hinweis „nur dieser Ordner“ nur bei ausgeschaltetem Suchindex: eine gerade
    // eingegangene Mail kennt der Index oft noch nicht (oder legt sie kurz in eine
    // eigene Konversation) – das ist kein Grund für den Hinweis
    const indexed = Services.prefs.getBoolPref("mailnews.database.global.indexer.enabled", false);
    if (indexed) {
      try {
        list = await this.fromGloda(hdr);
      } catch (e) {
        log("conversation gloda error", e);
      }
    }
    // der Faden im Ordner gehört immer dazu (auch die gewählte Mail selbst, deren
    // Indexeintrag noch auf eine verschobene Kopie zeigen kann): sonst fehlte
    // einer frisch eingegangenen Mail, die der Index noch nicht kennt, ihre
    // Konversation, und Thunderbirds Zusammenfassung blieb stehen
    list.push(hdr, ...this.fromThread(hdr));
    // gleiche Mail in mehreren Ordnern (Gmail „Alle Nachrichten“, Gesendet) nur
    // einmal – lieber nicht aus Papierkorb/Spam, die gewählte Mail behält ihren Ordner
    const F = Ci.nsMsgFolderFlags;
    const rank = m => (sameMail(m, hdr) ? -1 : m.folder?.getFlag(F.Trash) || m.folder?.getFlag(F.Junk) ? 2 : isDraft(m) ? 1.5 :
      m.folder?.getFlag(F.Archive) || /all mail|alle nachrichten/i.test(m.folder?.name || "") ? 1 : 0);
    const byId = new Map();
    for (const m of list) {
      if (!m) {
        continue;
      }
      const key = m.messageId || m.folder?.getUriForMsg(m);
      const prev = byId.get(key);
      if (!prev || rank(m) < rank(prev)) {
        byId.set(key, m);
      }
    }
    const out = [...byId.values()].filter(m => sameMail(m, hdr) || !(m.folder?.getFlag(F.Trash) || m.folder?.getFlag(F.Junk)));
    // die neuesten 30 behalten, auch wenn die älteste oben stehen soll, und immer
    // die gewählte Mail; die übrigen holt der Knopf in der Lücke (placeMore)
    out.sort((a, b) => b.date - a.date);
    const { shown: messages, rest } = conversationPick(out, hdr, CONVERSATION_MAX);
    if (!Services.prefs.getBoolPref(CONVERSATION_NEWEST_PREF, true)) {
      messages.reverse();
    }
    return { messages, rest, indexed };
  }

  fromGloda(hdr) {
    const { Gloda } = ChromeUtils.importESModule("resource:///modules/gloda/GlodaPublic.sys.mjs");
    return new Promise(resolve => {
      const timer = setTimeout(() => resolve([]), 3000);
      const done = items => {
        clearTimeout(timer);
        resolve(items);
      };
      const noop = { onItemsAdded() {}, onItemsModified() {}, onItemsRemoved() {} };
      Gloda.getMessageCollectionForHeader(hdr, {
        ...noop,
        onQueryCompleted: collection => {
          // Der Index sucht nach Ordner und Schlüssel. Ist er nicht auf dem
          // neuesten Stand (Ordner komprimiert, Mail verschoben, Konto neu
          // abgeglichen), kann unter diesem Schlüssel eine andere Mail stehen –
          // dann käme die Konversation dieser fremden Mail (GitHub #60).
          // Nur nehmen, wenn die Message-ID stimmt, sonst Faden im Ordner.
          const item = collection.items.find(i => i.headerMessageID == hdr.messageId);
          const conversation = item?.conversation;
          if (!conversation) {
            done([]);
            return;
          }
          conversation.getMessagesCollection({
            ...noop,
            onQueryCompleted: msgs => done(msgs.items.map(m => m.folderMessage).filter(Boolean)),
          });
        },
      });
    });
  }

  fromThread(hdr) {
    try {
      // „In Abschnitten“ (nach Sortierung gruppiert): der Faden der Ansicht ist
      // der Abschnitt (alle Mails von „Today“ usw.) – sonst standen fremde Mails
      // desselben Tages als Konversation da, gerade bei frisch eingegangenen
      // Mails, die der Suchindex noch nicht kennt. Dann der Faden im Ordner
      const view = this.win.gDBView;
      const grouped = !!(view && view.viewFlags & Ci.nsMsgViewFlagsType.kGroupBySort);
      const thread = (!grouped && view?.getThreadContainingMsgHdr(hdr)) || hdr.folder?.msgDatabase?.getThreadContainingMsgHdr(hdr);
      if (!thread) {
        return [hdr];
      }
      const list = [];
      for (let i = 0; i < thread.numChildren; i++) {
        list.push(thread.getChildHdrAt(i));
      }
      return list;
    } catch {
      return [hdr];
    }
  }

  hide() {
    this.seq++;
    this.gesperrt = false;
    this.shown = null;
    this.copies = null;
    this.selectedHdr = null;
    this.seenAbort?.abort();
    clearTimeout(this.readyTimer);
    // war eine Karte umrandet, zeigte der Stern-Knopf ihren Stern (er wird bei Wahl in der Liste schon vor dem
    // Entfernen der Karten aufgefrischt): danach neu, sonst bliebe er bei zugeklapptem Faden, Mehrfachauswahl
    // und leerer Auswahl beim Stand der alten Karte
    const hadSelected = !!this.box?.querySelector(".mc-conv-card.mc-selected");
    if (this.box) {
      this.observer?.disconnect();
      this.retire(this.box);
      this.box = null;
    }
    this.reveal();
    if (hadSelected) {
      this.onRefresh?.();
    }
  }

  // Karten entfernen. Eine Mailansicht (about:message), die noch lädt, darf
  // nicht mitten im Laden entfernt werden: Thunderbirds Aufräumen beim
  // Entladen meldet sonst Fehler (es meldet Beobachter ab, die erst am Ende
  // des Ladens angemeldet werden) – beim schnellen Durchklicken von
  // Konversationen. Solche Karten unsichtbar fertig laden lassen, dann weg.
  retire(box) {
    if (!box) {
      return;
    }
    const loading = [...box.querySelectorAll("browser.mc-conv-browser")].filter(b => {
      const d = b.contentDocument;
      return !(d?.documentURI?.startsWith("about:message") && d.readyState == "complete");
    });
    if (!loading.length) {
      box.remove();
      return;
    }
    // aus Ansicht, Stil und Abfragen nehmen; geladene Karten zeigen keine Mail mehr an
    box.removeAttribute("id");
    box.style.cssText = "position: fixed; left: -10000px; top: 0; width: 1px; height: 1px; overflow: hidden; visibility: hidden; pointer-events: none;";
    for (const card of box.querySelectorAll(".mc-conv-card")) {
      card.__mcLoaded = true;
      card.classList.remove("mc-conv-card", "mc-selected");
    }
    const win = this.win;
    let timer = null;
    const done = () => {
      win.clearTimeout(timer);
      box.remove();
    };
    const check = () => {
      if (loading.every(b => b.contentDocument?.readyState == "complete" &&
          b.contentDocument.documentURI?.startsWith("about:message"))) {
        // erst nach Thunderbirds eigenem Load-Handler entfernen
        win.setTimeout(done, 0);
      }
    };
    for (const b of loading) {
      b.addEventListener("load", check, true);
    }
    // Sicherheitsnetz: nie länger als ein paar Sekunden
    timer = win.setTimeout(done, 5000);
  }

  // nach Thunderbirds Anzeige: Konversation zeigen, wenn sie mehr als eine Mail hat.
  // Bis die Antwort da ist, bleibt Thunderbirds Ansicht verdeckt (mc-conv-pending) –
  // sonst blitzte kurz die Einzelmail bzw. die Zusammenfassung auf
  async show(hdr, { thread = false, copies = false } = {}) {
    const token = ++this.seq;
    this.shown = null;
    if (!hdr) {
      this.reveal();
      return;
    }
    // zugeklappte Zeile aus Kopien derselben Mail (displayMessages in
    // mailliste.js): Antworten und Weiterleiten wirken auf diese Mail, auch
    // wenn die Konversation aus ist oder nur aus ihr besteht
    this.copies = copies ? hdr : null;
    if (!this.enabled()) {
      this.reveal();
      return;
    }
    // angezeigte Mail merken: kommt eine Antwort darauf an, wird aus der
    // Einzelmail eine Konversation (arrived)
    this.shown = { hdr, thread };
    this.pane.classList.add("mc-conv-pending");
    clearTimeout(this.pendingTimer);
    // Sicherheitsnetz: nie länger als 400 ms leer
    this.pendingTimer = setTimeout(() => this.reveal(), 400);
    try {
      const { messages, rest, indexed } = await this.collect(hdr);
      if (token != this.seq) {
        return;
      }
      if (messages.length >= 2) {
        this.render(messages, hdr, { rest, indexed, thread });
      }
    } finally {
      if (token == this.seq) {
        this.reveal();
      }
    }
  }

  // Thunderbirds Ansicht wieder zeigen – nicht, solange die Konversation noch
  // unsichtbar aufgebaut wird (dann gibt ready() frei, sonst blitzte die
  // Einzelmail unter den noch unsichtbaren Karten auf)
  reveal() {
    clearTimeout(this.pendingTimer);
    if (this.box?.isConnected && this.box.classList.contains("mc-conv-loading")) {
      return;
    }
    this.pane.classList.remove("mc-conv-pending");
  }

  // Konversation zeigen, sobald die Karten im Blickfeld fertig sind (loadCard
  // meldet jede erste Vermessung), spätestens nach CONVERSATION_READY_MS
  checkReady() {
    const box = this.box;
    if (!box?.isConnected || !box.classList.contains("mc-conv-loading")) {
      return;
    }
    const bottom = box.getBoundingClientRect().bottom;
    const cards = [...box.querySelectorAll(".mc-conv-card")].map(c => ({ top: c.getBoundingClientRect().top, fitted: !!c.__mcFitted }));
    if (conversationReady(cards, bottom)) {
      this.ready(box);
    }
  }

  // wie: „fertig“ (Karten im Blickfeld geladen) oder „zeit“ (Höchstzeit) – steht
  // für die Prüfungen am Element (data-mc-ready)
  ready(box, wie = "fertig") {
    if (box != this.box || !box.classList.contains("mc-conv-loading")) {
      return;
    }
    box.dataset.mcReady = wie;
    clearTimeout(this.readyTimer);
    box.classList.remove("mc-conv-loading");
    this.reveal();
    this.loadNext();
    this.scheduleSeen();
  }

  // wartende Karten laden, höchstens CONVERSATION_PARALLEL(_SHOWN) zugleich: erst die im Blickfeld, und solange die
  // Konversation noch unsichtbar ist, nur diese. Vorher luden alle leeren (noch kleinen) Karten der Umgebung auf
  // einmal, bis zu 14 Mailansichten; keine war nach der Höchstzeit fertig. Den Platz gibt eine Karte frei, sobald sie
  // vermessen ist, spätestens nach CONVERSATION_READY_MS (Mail kommt langsam vom Server)
  loadNext() {
    const box = this.box, wanted = this.wanted;
    if (!box?.isConnected || !wanted?.size) {
      return;
    }
    const all = [...box.querySelectorAll(".mc-conv-card")];
    const shown = !box.classList.contains("mc-conv-loading");
    const free = (shown ? CONVERSATION_PARALLEL_SHOWN : CONVERSATION_PARALLEL) - all.filter(c => c.__mcBusy).length;
    if (free <= 0) {
      return;
    }
    const cards = all.map(card => {
      const { top, bottom } = card.getBoundingClientRect();
      return { card, top, bottom, wanted: wanted.has(card) };
    });
    for (const { card } of conversationNext(cards, box.getBoundingClientRect(), free, shown)) {
      wanted.delete(card);
      card.__mcBusy = true;
      card.__mcLoadStart = Date.now();
      this.win.setTimeout(() => this.loaded(card), CONVERSATION_READY_MS);
      this.win.setTimeout(() => this.scheduleSeen(), CONVERSATION_GROW_MS + 50);
      this.loadCard(card);
    }
  }

  // Karte vermessen (oder zu langsam): ihr Platz ist frei für die nächste
  loaded(card) {
    if (card.__mcBusy) {
      card.__mcBusy = false;
      this.loadNext();
    }
  }

  // die in der Liste gewählte Mail: Thunderbirds Ansicht unter den Karten
  // markiert sie wie bisher, ihre Karte darf es darum auch selbst
  isSelectedHdr(hdr) {
    return !!this.selectedHdr && sameMail(hdr, this.selectedHdr);
  }

  // Fenster aktiv und Konversation nicht in einem Tab im Hintergrund. Thunderbird schaltet beim Tabwechsel die
  // Mailansicht mit Liste nicht unsichtbar (document.hidden bleibt falsch); es prüft selbst den Tab
  // (tabOrWindow.selected, aboutMessage.js). Das eigene Fenster hat keinen Tab und bleibt wie bisher
  windowActive() {
    if (this.win.tabOrWindow?.selected === false) {
      return false;
    }
    return !this.win.document.hidden && Services.focus.activeWindow == this.win.top;
  }

  // Lesen wie Apple Mail: eine Karte wird erst gelesen, wenn sie bei aktivem
  // Fenster im Bild war (cardSeen) oder angeklickt wurde; Thunderbird markierte
  // jede geladene Karte (auch die rund 800 px außerhalb des Bildes und eine neu
  // eingetroffene Antwort) sofort. Ohne „automatisch als gelesen markieren“ nie
  markCardRead(card) {
    if (!card || card.__mcSeen || !Services.prefs.getBoolPref("mailnews.mark_message_read.auto", true)) {
      return;
    }
    card.__mcSeen = true;
    const hdr = card.__mcHdr;
    if (hdr?.folder && !hdr.isRead) {
      try {
        hdr.folder.markMessagesRead([hdr], true);
      } catch (e) {
        log("conversation mark read error", e);
      }
    }
  }

  markSeen() {
    const box = this.box;
    if (!box?.isConnected || box.classList.contains("mc-conv-loading") || !this.windowActive()) {
      return;
    }
    const view = box.getBoundingClientRect();
    // Eine Karte im Bild, deren Mail noch lädt, ist ein niedriger leerer Rahmen: was darunter steht, schiebt sie beim
    // Wachsen gleich wieder hinaus. Erschien die Konversation nach der Höchstzeit, bevor die neueste lange Mail fertig
    // war, galt die nächste sonst als gelesen, ohne dass man sie gesehen hat. fit() prüft nach dem Vermessen erneut;
    // lädt die Mail gar nicht (Server weg), zählen die Karten darunter nach CONVERSATION_GROW_MS doch
    let grows = false;
    for (const card of box.querySelectorAll(".mc-conv-card")) {
      const r = card.getBoundingClientRect();
      const below = grows;
      grows ||= !card.__mcFitted && r.bottom > view.top && r.top < view.bottom &&
        Date.now() - (card.__mcLoadStart ?? Date.now()) < CONVERSATION_GROW_MS;
      if (below || !card.__mcShown || card.__mcSeen) {
        continue;
      }
      if (cardSeen(r.top, r.bottom, view.top, view.bottom)) {
        this.markCardRead(card);
      }
    }
  }

  // Lesebefehl der Liste (kein Kartenziel): was er gelesen macht, bleibt gelesen, auch wenn die Karte noch lädt
  userReads(run) {
    const box = this.box;
    const open = box?.isConnected ? [...box.querySelectorAll(".mc-conv-card")].filter(c => c.__mcWasUnread && c.__mcHdr && !c.__mcHdr.isRead) : [];
    try {
      return run();
    } finally {
      for (const card of open) {
        try {
          if (card.__mcHdr.isRead) {
            card.__mcWasUnread = false;
          }
        } catch {} // gewollt: Kopf nicht mehr lesbar
      }
    }
  }

  // höchstens einmal je Bildaufbau prüfen (Scrollen, Vermessen, Laden)
  scheduleSeen() {
    if (this.seenFrame) {
      return;
    }
    this.seenFrame = this.win.requestAnimationFrame(() => {
      this.seenFrame = 0;
      this.markSeen();
    });
  }

  // Anlässe, bei denen Karten ins Bild kommen, ohne dass gescrollt wird:
  // Fenster wird aktiv, Tab kommt nach vorn; je Konversation neu angemeldet
  watchSeen(box) {
    this.seenAbort?.abort();
    const ctl = new this.win.AbortController();
    this.seenAbort = ctl;
    const again = () => this.scheduleSeen();
    box.addEventListener("scroll", again, { passive: true, signal: ctl.signal });
    this.win.top?.addEventListener("activate", again, { signal: ctl.signal });
    this.win.document.addEventListener("visibilitychange", again, { signal: ctl.signal });
    // Tab kommt nach vorn (Thunderbird meldet es nur so, siehe windowActive)
    if (this.win.top && this.win.top != this.win) {
      this.win.top.document?.addEventListener("TabSelect", again, { signal: ctl.signal });
    }
  }

  // Karte, auf die Antworten und Weiterleiten der Toolbar und des
  // Kontextmenüs wirken: die angeklickte, sonst die neueste Mail der
  // Konversation (beim Öffnen ist keine gewählt, Board Qywmk) – auch bei einer
  // einzelnen gewählten Mail, deren Konversation neuere Mails hat
  threadTarget() {
    if (!this.box?.isConnected && this.copies?.folder) {
      return { __mcHdr: this.copies };
    }
    if (!this.box?.isConnected || this.box.classList.contains("mc-stack")) {
      return null;
    }
    return conversationTarget([...this.box.querySelectorAll(".mc-conv-card")]);
  }

  render(messages, selected, { rest = [], indexed, thread }) {
    const win = this.win, doc = win.document;
    this.thread = !!thread;
    this.selectedHdr = selected;
    const X = "http://www.w3.org/1999/xhtml";
    this.observer?.disconnect();
    this.retire(this.box);
    const box = doc.createElementNS(X, "div");
    box.id = "mcConversation";
    // erst unsichtbar aufbauen (mc-conv-loading): sichtbar, wenn die Karten im
    // Blickfeld geladen und vermessen sind (checkReady), höchstens nach 500 ms –
    // vorher erschienen leere Rahmen, die einfachere ältere Mail lud zuerst, und
    // die neueste schob sie beim Wachsen aus dem Bild (Board Qywmk)
    box.className = "mc-conv-loading";
    box.__mcOwner = HOOK_OWNER;
    box.__mcNewest = Services.prefs.getBoolPref(CONVERSATION_NEWEST_PREF, true);
    // Kennung und Datum einmal lesen: sie werden bei jeder ankommenden Mail verglichen
    box.__mcRest = rest.map(hdr => ({ hdr, id: hdr.messageId, date: hdr.date }));
    const head = doc.createElementNS(X, "div");
    head.className = "mc-conv-head";
    const title = doc.createElementNS(X, "div");
    title.className = "mc-conv-title";
    title.textContent = selected.mime2DecodedSubject || messages[0].mime2DecodedSubject || "";
    const count = doc.createElementNS(X, "div");
    count.className = "mc-conv-count";
    head.append(title, count);
    box.append(head);
    if (!indexed) {
      const note = doc.createElementNS(X, "div");
      note.className = "mc-conv-note";
      note.textContent = tr("Only messages from this folder. Turn on Global Search to include your replies from Sent.");
      box.append(note);
    }
    const own = this.ownAddresses();
    // beim Öffnen ist keine Karte umrandet (wie Apple Mail; Maintainer
    // 12.12.2026: „macht es überhaupt sinn beim anzeigen einer konversation eine
    // enthaltene email zu markieren?“) – Antworten wirkt dann auf die neueste
    // (threadTarget), erst ein Klick wählt eine Karte (select)
    const cards = messages.map(m => {
      const card = this.makeCard(m, own);
      // wie Apple Mail: jede Mail der Konversation ganz (geladen wird beim
      // Hineinscrollen, siehe unten)
      box.append(card);
      return card;
    });
    updateConversationCount(box);
    this.placeMore(box);
    this.pane.append(box);
    this.box = box;
    this.watchSeen(box);
    clearTimeout(this.readyTimer);
    this.readyTimer = setTimeout(() => this.ready(box, "zeit"), CONVERSATION_READY_MS);
    this.fitWindowTop();
    // Klick auf eine Karte (Rand, Kopf, Text) wählt sie wie in Apple Mail –
    // die Klicks im Mailinhalt meldet loadCard
    box.addEventListener("click", event => {
      const card = event.target.closest?.(".mc-conv-card");
      if (card) {
        this.select(card);
      }
    });
    this.refreshToolbar();
    hookZoomWheel(box, () => MAIL_ZOOM, (z, event) => this.zoomCards(box, z, event));
    // Karten erst laden, wenn sie in die Nähe kommen (lange Konversationen), der Reihe nach (loadNext); die
    // ersten gleich, ohne die Meldung des Beobachters abzuwarten
    const wanted = this.wanted = new Set(cards.slice(0, CONVERSATION_PARALLEL));
    this.observer = new win.IntersectionObserver(entries => {
      for (const entry of entries) {
        if (entry.isIntersecting) {
          this.observer.unobserve(entry.target);
          wanted.add(entry.target);
        }
      }
      this.loadNext();
    }, { root: box, rootMargin: "800px 0px" });
    cards.filter(card => !wanted.has(card)).forEach(card => this.observer.observe(card));
    this.loadNext();
    // beim Öffnen steht die Ansicht oben bei der obersten Mail, auch wenn die
    // in der Liste gewählte Mail weiter unten liegt (z. B. Posteingang, die
    // neueren Antworten in Gesendet) – Maintainer 10.12.2026. Vorher richtete
    // keepInView die gewählte Karte oben aus (GitHub #60); #60 war die falsche
    // Konversation, das sichert fromGloda über die Message-ID
  }

  // Pinch und ⌘ + Rad über den Karten: alle auf dieselbe Stufe; die Stelle der Karte unter dem Zeiger bleibt stehen
  zoomCards(box, z, event) {
    const rect = box.getBoundingClientRect();
    const at = Math.max(0, Math.min(rect.height, event.screenY - (this.win.mozInnerScreenY + rect.top)));
    const cards = [...box.querySelectorAll(".mc-conv-card")];
    const anchor = cards.find(c => c.getBoundingClientRect().bottom > rect.top + at);
    const share = () => (rect.top + at - anchor.getBoundingClientRect().top) / anchor.getBoundingClientRect().height;
    const part = anchor ? share() : 0;
    MAIL_ZOOM = z;
    // auch die verdeckte Einzelansicht: ihre nächste Messung setzte die Stufe sonst zurück
    const single = this.win.messageBrowser?.contentDocument?.getElementById("messagepane");
    const docs = [single, ...cards.map(c => c.querySelector("browser.mc-conv-browser")?.contentDocument?.getElementById("messagepane"))];
    for (const mp of docs) {
      if (mp?.browsingContext) {
        mp.browsingContext.fullZoom = z;
        applyMailZoom(mp.ownerDocument);
        mp.contentDocument?.__mcZoomApply?.();
      }
    }
    cards.forEach(c => c.__mcFit?.());
    if (anchor) {
      const r = anchor.getBoundingClientRect();
      box.scrollTop += r.top + part * r.height - (rect.top + at);
    }
    showMailZoom(box, z);
  }

  // Karte einer Mail (noch leer, loadCard füllt sie); eigene Mail: in einem
  // Gesendet-Ordner oder von einer eigenen Adresse
  makeCard(m, own = this.ownAddresses()) {
    const card = this.win.document.createElementNS("http://www.w3.org/1999/xhtml", "div");
    card.className = "mc-conv-card";
    let mine = false;
    try {
      mine = !!m.folder?.getFlag(Ci.nsMsgFolderFlags.SentMail) ||
        own.has((MailServices.headerParser.parseDecodedHeader(m.mime2DecodedAuthor || m.author)[0]?.email || "").toLowerCase());
    } catch {} // gewollt: Absender nicht lesbar – als fremde Mail zeigen
    card.classList.toggle("mc-own", mine);
    card.classList.toggle("mc-draft", isDraft(m));
    card.dataset.messageId = m.messageId;
    card.__mcHdr = m;
    return card;
  }

  // Knopf „ältere anzeigen“ in der Lücke zwischen den gezeigten und den noch
  // nicht gezeigten Mails: neueste oben unter der letzten jüngeren Karte, älteste
  // oben über ihr; die gewählte ältere Mail steht jenseits davon. Ohne Rest kein Knopf
  placeMore(box) {
    const rest = box.__mcRest || [];
    let row = box.querySelector(":scope > .mc-conv-more");
    if (!rest.length) {
      row?.remove();
      return;
    }
    if (!row) {
      const doc = this.win.document, X = "http://www.w3.org/1999/xhtml";
      row = doc.createElementNS(X, "div");
      row.className = "mc-conv-more";
      const button = doc.createElementNS(X, "button");
      button.type = "button";
      button.className = "mc-conv-more-button";
      button.addEventListener("click", () => this.showEarlier(box));
      row.append(button);
    }
    const n = Math.min(rest.length, CONVERSATION_MAX);
    row.firstChild.textContent = n == 1 ? tr("Show 1 Earlier Message") : tr("Show {n} Earlier Messages", { n });
    const cards = [...box.querySelectorAll(":scope > .mc-conv-card")];
    const next = cards[conversationSlot(cards.map(c => c.__mcHdr.date), rest[0].date, box.__mcNewest)] || null;
    if (!row.parentNode || row.nextElementSibling != next) {
      box.insertBefore(row, next);
    }
  }

  // die nächsten älteren Mails an ihren Platz stellen; was beim Klick neben dem
  // Knopf auf der Seite der jüngeren Mails stand, bleibt an seiner Stelle im Bild
  // (geladen werden die Karten wie immer erst beim Hineinscrollen)
  showEarlier(box) {
    if (box != this.box || !box.__mcRest?.length) {
      return;
    }
    const row = box.querySelector(":scope > .mc-conv-more");
    const fix = box.__mcNewest ? row?.previousElementSibling : row?.nextElementSibling;
    const edge = () => fix.getBoundingClientRect()[box.__mcNewest ? "bottom" : "top"];
    const before = fix ? edge() : 0;
    const own = this.ownAddresses();
    const shown = [...box.querySelectorAll(":scope > .mc-conv-card")].map(card => ({ card, date: card.__mcHdr.date }));
    const added = [];
    for (const { hdr, date } of box.__mcRest.splice(0, CONVERSATION_MAX)) {
      const card = this.makeCard(hdr, own);
      const i = conversationSlot(shown.map(s => s.date), date, box.__mcNewest);
      box.insertBefore(card, shown[i]?.card || null);
      shown.splice(i < 0 ? shown.length : i, 0, { card, date });
      added.push(card);
    }
    this.placeMore(box);
    updateConversationCount(box);
    if (fix) {
      box.scrollTop += edge() - before;
      // älteste oben: die neuen Karten darüber wachsen erst beim Laden (keepBelow)
      box.__mcHold = box.__mcNewest ? null : { el: fix, y: edge() };
    }
    added.forEach(card => this.observer?.observe(card));
  }

  // vor einer neuen Höhe der Karte (Laden, Vermessen): liegt sie über dem Gelesenen, liefert dies
  // eine Funktion, die es danach wieder an seine Stelle im Bild rückt. Das
  // Gelesene ist nach dem Nachladen bei „älteste oben“ die Karte unter dem Knopf
  // (__mcHold, bis jemand blättert), sonst alles unter einer Karte, die ganz über
  // dem Blickfeld liegt
  keepBelow(card) {
    const box = this.box;
    if (!box?.scrollTop || card.parentNode != box) {
      return null;
    }
    const top = el => el.getBoundingClientRect().top;
    let hold = box.__mcHold;
    if (hold && (!hold.el.isConnected || Math.abs(top(hold.el) - hold.y) > 1)) {
      hold = box.__mcHold = null;
    }
    const el = hold && card.compareDocumentPosition(hold.el) & 4 /* folgt */ ? hold.el :
      card.getBoundingClientRect().bottom <= top(box) + 1 ? card.nextElementSibling : null;
    if (!el) {
      return null;
    }
    const y = top(el);
    return () => {
      const d = top(el) - y;
      if (Math.abs(d) >= 1) {
        box.scrollTop += d;
      }
      if (hold) {
        hold.y = top(hold.el);
      }
    };
  }

  // noch nicht gezeigte Mails gelöscht oder verschoben (moved: ihre neuen Köpfe,
  // gleiche Reihenfolge): aus dem Rest nehmen bzw. auf den neuen Ort umstellen,
  // damit der Knopf keine leeren Karten bringt
  restGone(hdrs, moved = []) {
    const box = this.box, rest = box?.__mcRest;
    if (!box?.isConnected || !rest?.length) {
      return;
    }
    const F = Ci.nsMsgFolderFlags;
    const before = rest.length;
    hdrs.forEach((hdr, k) => {
      const i = rest.findIndex(r => sameMail(r.hdr, hdr));
      if (i < 0) {
        return;
      }
      const to = moved[k];
      if (to?.folder && !to.folder.getFlag(F.Trash) && !to.folder.getFlag(F.Junk)) {
        rest[i].hdr = to;
      } else {
        rest.splice(i, 1);
      }
    });
    if (rest.length != before) {
      this.placeMore(box);
      updateConversationCount(box);
    }
  }

  // gelöschte oder weggelegte Entwürfe: ihre Karte verschwindet (Thunderbird
  // ersetzt einen Entwurf beim erneuten Speichern und löscht ihn nach dem Senden)
  draftsGone(hdrs) {
    const box = this.box;
    if (!box?.isConnected || box.classList.contains("mc-stack")) {
      return;
    }
    const cards = [...box.querySelectorAll(":scope > .mc-conv-card.mc-draft")].filter(c => hdrs.some(h => sameMail(c.__mcHdr, h)));
    if (!cards.length) {
      return;
    }
    for (const card of cards) {
      this.observer?.unobserve(card);
      card.remove();
    }
    updateConversationCount(box);
    this.refreshToolbar();
  }

  // gezeigte Mails gelöscht (keine Entwürfe, die nimmt draftsGone): liegt die neue Fassung derselben Mail schon im
  // selben Ordner (arrived hat sie gemerkt), die Karte auf sie umstellen; sonst merken, dass die Mail der Karte weg ist
  cardsGone(hdrs) {
    const box = this.box;
    if (!box?.isConnected || box.classList.contains("mc-stack")) {
      return;
    }
    for (const card of [...box.querySelectorAll(".mc-conv-card")]) {
      // die gemerkte Fassung ist selbst gelöscht worden
      if (card.__mcTwin && hdrs.some(h => sameMail(card.__mcTwin, h))) {
        card.__mcTwin = null;
      }
      if (card.classList.contains("mc-draft") || !hdrs.some(h => sameMail(card.__mcHdr, h))) {
        continue;
      }
      if (card.__mcTwin) {
        this.swapCard(card, card.__mcTwin);
      } else {
        card.__mcGone = true;
      }
    }
  }

  // gehört die Mail zu dieser Konversation: sie verweist auf eine ihrer Mails
  // (References, In-Reply-To) oder steht im selben Faden desselben Ordners
  // rest: noch nicht gezeigte Mails (box.__mcRest), nur ihre Message-IDs zählen
  related(hdr, known, rest = []) {
    const ids = new Set([...known.map(m => m?.messageId), ...rest.map(r => r.id)].filter(Boolean));
    if (!hdr?.messageId || ids.has(hdr.messageId)) {
      return false;
    }
    try {
      for (let i = 0; i < hdr.numReferences; i++) {
        if (ids.has(hdr.getStringReference(i))) {
          return true;
        }
      }
    } catch {} // gewollt: Verweise nicht lesbar – nur der Faden zählt
    return known.some(m => m?.folder && m.folder == hdr.folder && m.threadId == hdr.threadId);
  }

  // Karte auf eine andere Fassung derselben Mail umstellen; ein Rahmen bleibt
  swapCard(old, hdr) {
    const card = this.makeCard(hdr);
    card.classList.toggle("mc-selected", old.classList.contains("mc-selected"));
    this.observer?.unobserve(old);
    old.replaceWith(card);
    this.observer?.observe(card);
    this.refreshToolbar();
    return card;
  }

  // Thunderbird zeigt eine neu eingegangene Mail einer gewählten Konversation
  // nicht von selbst an (die Auswahl bleibt, die Leseansicht wird nicht neu
  // aufgebaut). Wie Apple Mail: ihre Karte erscheint an ihrem Platz, Auswahl
  // und Scrollstand bleiben; war nur die Einzelmail zu sehen, wird daraus die
  // Konversation. Mails in Papierkorb und Spam bleiben draußen
  arrived(hdr) {
    const F = Ci.nsMsgFolderFlags;
    if (!hdr || !this.enabled() || hdr.folder?.getFlag(F.Trash) || hdr.folder?.getFlag(F.Junk)) {
      return;
    }
    const box = this.box;
    if (box?.isConnected && !box.classList.contains("mc-stack")) {
      const cards = [...box.querySelectorAll(".mc-conv-card")];
      // gesendete Mail: ihre Kopie in Gesendet ersetzt die Karte der Kopie im
      // Postausgang (die Thunderbird nach dem Senden löscht; ein gelöschter Kopf
      // liest sich ohne Message-ID, darum die beim Anlegen gemerkte). Ebenso
      // ersetzt die neue Fassung bzw. die gesendete Mail die Karte ihres Entwurfs
      const queued = !hdr.folder?.getFlag(F.Queue) &&
        cards.find(c => c.dataset.messageId == hdr.messageId && !sameMail(c.__mcHdr, hdr) &&
          (c.__mcHdr?.folder?.getFlag(F.Queue) || c.classList.contains("mc-draft")));
      if (queued) {
        this.swapCard(queued, hdr);
        return;
      }
      // Thunderbird ersetzt eine Mail im selben Ordner durch eine neue Fassung (Anhang gelöscht oder abgetrennt:
      // neue Mail mit derselben Message-ID, die alte wird gelöscht). Ist die alte schon gelöscht (cardsGone),
      // die Karte jetzt umstellen; sonst die neue Fassung merken, bis die alte gelöscht wird
      const twin = !hdr.folder?.getFlag(F.Queue) && cards.find(c => c.dataset.messageId && c.dataset.messageId == hdr.messageId &&
        !sameMail(c.__mcHdr, hdr) && !c.classList.contains("mc-draft") && c.__mcHdr?.folder?.URI == hdr.folder?.URI);
      if (twin) {
        if (twin.__mcGone) {
          this.swapCard(twin, hdr);
        } else {
          twin.__mcTwin = hdr;
        }
        return;
      }
      if (!this.related(hdr, cards.map(c => c.__mcHdr), box.__mcRest)) {
        return;
      }
      const card = this.makeCard(hdr);
      const after = cards.find(c => (box.__mcNewest ? c.__mcHdr.date < hdr.date : c.__mcHdr.date > hdr.date));
      if (after) {
        after.before(card);
      } else {
        box.append(card);
      }
      this.placeMore(box);
      updateConversationCount(box);
      this.observer?.observe(card);
      this.refreshToolbar();
      return;
    }
    // Einzelmail zu sehen, jetzt mit Antwort: Konversation nachholen (ohne
    // Thunderbirds Ansicht zu verdecken – sie bleibt, bis die Karten da sind)
    const shown = this.shown;
    if (!shown || !this.related(hdr, [shown.hdr])) {
      return;
    }
    const token = this.seq;
    this.collect(shown.hdr).then(({ messages, rest, indexed }) => {
      if (token == this.seq && this.shown == shown && !this.box && messages.length >= 2) {
        this.render(messages, shown.hdr, { rest, indexed, thread: shown.thread });
      }
    }).catch(e => log("conversation arrived error", e));
  }

  // Eine Mail der angezeigten Konversation hat den Postausgang verlassen. Thunderbird
  // löscht sie dort, sobald der Versand klappt, und legt die Kopie in Gesendet erst
  // danach ab (nsMsgSendLater: gesendet, dann gelöscht; MessageSend: dann Kopie).
  // Darum nur merken; abgeglichen wird erst, wenn das Senden samt Kopie beendet ist
  // (syncSent, aus onStopSending). Ein IMAP-Ordner Gesendet meldet die Kopie sonst
  // erst beim nächsten Abgleich (kein msgAdded): die Karte bliebe auf der gelöschten
  // Postausgangs-Kopie stehen. Die Kopie ersetzt die Karte dann in arrived()
  leftOutbox(hdrs) {
    const box = this.box;
    if (!box?.isConnected) {
      return;
    }
    const ids = new Set(hdrs.map(h => h.messageId).filter(Boolean));
    if (![...box.querySelectorAll(".mc-conv-card")].some(c => ids.has(c.dataset.messageId))) {
      return;
    }
    this.sentPending = true;
  }

  // Senden samt Kopie beendet: IMAP-Gesendet abgleichen, wenn eine Mail der
  // Konversation den Postausgang verlassen hat (leftOutbox)
  syncSent() {
    if (!this.sentPending) {
      return;
    }
    this.sentPending = false;
    for (const server of MailServices.accounts.allServers) {
      if (server.type != "imap") {
        continue;
      }
      for (const sent of server.rootFolder.getFoldersWithFlags(Ci.nsMsgFolderFlags.SentMail)) {
        try {
          sent.updateFolder(this.win.msgWindow || null);
        } catch (e) {
          log("conversation sent update error", e);
        }
      }
    }
  }

  // Mehrere Mails markiert: wie Apple Mail die oberste (erste in der Liste)
  // als Karte, dahinter je nach Anzahl ein bis drei leere Blätter als Stapel –
  // statt Thunderbirds Zusammenfassung („4 conversations“ mit Liste). Keine
  // Zahl (Apple zeigt keine); Toolbar-Befehle wirken weiter auf alle markierten
  renderStack(top, count) {
    const doc = this.win.document;
    const X = "http://www.w3.org/1999/xhtml";
    this.thread = false;
    this.observer?.disconnect();
    this.retire(this.box);
    const box = doc.createElementNS(X, "div");
    box.id = "mcConversation";
    box.className = "mc-stack";
    box.__mcOwner = HOOK_OWNER;
    const pile = doc.createElementNS(X, "div");
    pile.className = "mc-stack-pile";
    for (let n = Math.min(count - 1, 3); n >= 1; n--) {
      const sheet = doc.createElementNS(X, "div");
      sheet.className = "mc-stack-sheet";
      sheet.dataset.n = n;
      pile.append(sheet);
    }
    const card = doc.createElementNS(X, "div");
    card.className = "mc-conv-card";
    card.dataset.messageId = top.messageId;
    card.__mcHdr = top;
    pile.append(card);
    box.append(pile);
    this.pane.append(box);
    this.box = box;
    // mehrere markiert: Thunderbird zeigt keine davon, die oberste wird gelesen, sobald sie im Bild ist
    this.selectedHdr = null;
    this.watchSeen(box);
    this.loadCard(card);
  }

  // Toolbar (Antworten, Weiterleiten) neu bewerten – sie fragt Thunderbird
  // nur bei Auswahl und Laden einer Mail
  refreshToolbar() {
    for (const b of this.win.top?.document.querySelectorAll("#unifiedToolbarContent button[is='mail-tab-button']") || []) {
      b.onCommandContextChange?.();
    }
    // (Stern-Knopf, hookCardCommands)
    this.onRefresh?.();
  }

  // angeklickte Karte wird die gewählte: Rahmen und Ziel der Toolbar-Befehle
  select(card) {
    if (!card?.isConnected) {
      return;
    }
    // angeklickt heißt gelesen, auch wenn die Karte kaum im Bild ist (auch ohne Rahmen)
    this.markCardRead(card);
    // ohne Umleitung der Mailbefehle (hookCardCommands, hookController) kein Rahmen
    if (this.cardsSelectable === false) {
      return;
    }
    if (card.classList.contains("mc-selected")) {
      return;
    }
    // eine einzelne Mail wird nie umrandet, der Rand nach Klick gilt nur in
    // einer Konversation mit mindestens zwei Mails (Maintainer 13.12.2026: „bei
    // einzelnen emails ist es gar nicht möglich, da erscheint nach einem klick
    // auf den mail-content kein blauer rahmen“, Board Qywmk); der Stapel der
    // Mehrfachauswahl hat seine eigene Regel (ohne Auswahl-Kante)
    if (!card.parentNode.classList.contains("mc-stack-pile")
        && conversationTotal(card.parentNode) < 2) {
      return;
    }
    for (const c of card.parentNode.querySelectorAll(".mc-conv-card.mc-selected")) {
      c.classList.remove("mc-selected");
    }
    card.classList.add("mc-selected");
    this.gesperrt = false;
    this.refreshToolbar();
    // eigenes Fenster: die Knöpfe oben gehören zur Mailansicht unter den
    // Karten – sie zeigt die gewählte Mail, damit Antworten, Löschen …
    // auf sie wirken (die Karten bleiben stehen, siehe hookWindowConversation)
    const hdr = card.__mcHdr, cw = this.browser?.contentWindow;
    if (cw?.displayMessage && hdr?.folder && cw.gMessage != hdr) {
      this.syncing = true;
      try {
        cw.displayMessage(hdr.folder.getUriForMsg(hdr));
      } catch (e) {
        log("conversation window select error", e);
      } finally {
        this.syncing = false;
      }
    }
  }

  // Esc: Rahmen weg, danach wirken die Befehle wieder wie beim Öffnen (Leseansicht: neueste Mail; eigenes Fenster:
  // die Mailansicht darunter zeigt wieder die geöffnete Mail)
  unselect() {
    const sel = this.box?.isConnected ? [...this.box.querySelectorAll(".mc-conv-card.mc-selected")] : [];
    if (!sel.length) {
      return;
    }
    for (const c of sel) {
      c.classList.remove("mc-selected");
    }
    this.refreshToolbar();
    const hdr = this.selectedHdr, cw = this.browser?.contentWindow;
    if (cw?.displayMessage && hdr?.folder && cw.gMessage != hdr) {
      this.syncing = true;
      try {
        cw.displayMessage(hdr.folder.getUriForMsg(hdr));
      } catch (e) {
        log("conversation window unselect error", e);
      } finally {
        this.syncing = false;
      }
    }
  }

  // Hörer für die Tasten der Konversation (convCardKey) an einem Fenster bzw. Dokument, in der Einfangphase;
  // inside: alles darin gehört zur Konversation (Mailansicht einer Karte, Mailansicht des eigenen Fensters)
  keyHandler(inside = false) {
    return event => {
      try {
        this.onCardKey(event, inside);
      } catch (e) {
        log("conversation key error", e);
      }
    };
  }

  // wo der Fokus steht (ctx.zone von convCardKey)
  keyZone(target, inside) {
    const el = target?.nodeType == 9 ? target.documentElement : target?.nodeType == 1 ? target : target?.parentElement;
    if (!el?.closest) {
      return inside ? "conv" : "other";
    }
    if (el.isContentEditable || el.ownerDocument?.designMode == "on" ||
        el.closest("input, textarea, select, menulist, search-textbox, [contenteditable]:not([contenteditable='false'])")) {
      return "field";
    }
    if (el.closest("#folderTree, #folderPane")) {
      return "folders";
    }
    if (inside || this.pane?.contains(el)) {
      return "conv";
    }
    return el.closest("#threadTree") ? "list" : "other";
  }

  // Dokumente, in denen ein offenes Menü oder ein Dialog vorgehen kann
  keyDocs(target) {
    return [...new Set([this.win.document, this.win.top?.document, target?.ownerDocument || target].filter(d => d?.querySelectorAll))];
  }

  // (nicht „menuOpen“: so heißt das Merkzeichen, das hookCardCommands für das offene Rechtsklick-Menü setzt; es
  // überdeckte die Methode, jede Taste brach ab)
  popupOpen(target) {
    if (target?.closest?.("menupopup, panel, menu")) {
      return true;
    }
    return this.keyDocs(target).some(d => [...d.querySelectorAll("menupopup, panel")].some(p => p.state == "open" || p.state == "showing"));
  }

  dialogOpen(target) {
    return this.keyDocs(target).some(d => !!d.querySelector("dialog[open]"));
  }

  // Schnellfilter der Liste sichtbar: sein Esc (Text leeren, Leiste schließen) geht vor
  searchOpen() {
    const bar = this.win.document.getElementById("quickFilterBar");
    return !!bar && !bar.hidden && bar.getClientRects().length > 0;
  }

  // Lage einer Karte für convCardStep und convCardScroll: Oberkante und Unterkante ihres Mailkopfs (noch nicht geladen:
  // 80 px)
  cardBounds(card, selected) {
    const r = card.getBoundingClientRect();
    let head = r.top + 80;
    try {
      const b = card.querySelector("browser.mc-conv-browser");
      const h = b?.contentDocument?.getElementById("messageHeader")?.getBoundingClientRect();
      if (h?.height) {
        head = b.getBoundingClientRect().top + h.bottom;
      }
    } catch {} // gewollt: Mailansicht noch nicht geladen
    return { top: r.top, head: Math.min(head, r.bottom), selected };
  }

  onCardKey(event, inside) {
    const key = event.key;
    if (key != "Escape" && !(event.altKey && (key == "ArrowDown" || key == "ArrowUp"))) {
      return;
    }
    const box = this.box;
    if (!box?.isConnected) {
      return;
    }
    const target = event.target;
    const cards = [...box.querySelectorAll(".mc-conv-card")];
    const selected = cards.find(c => c.classList.contains("mc-selected"));
    const action = convCardKey({
      key, alt: event.altKey, ctrl: event.ctrlKey, meta: event.metaKey, shift: event.shiftKey,
      altGraph: !!event.getModifierState?.("AltGraph"), composing: event.isComposing, handled: event.defaultPrevented,
    }, {
      zone: this.keyZone(target, inside), menu: this.popupOpen(target), dialog: key == "Escape" && this.dialogOpen(target),
      search: key == "Escape" && this.searchOpen(), stack: box.classList.contains("mc-stack"), cards: cards.length,
      selected: !!selected,
    });
    // ohne Umleitung der Mailbefehle keine Kartenwahl (select): Taste bleibt bei Thunderbird
    if (!action || (action != "clear" && this.cardsSelectable === false)) {
      return;
    }
    event.preventDefault();
    if (action == "clear") {
      this.unselect();
      return;
    }
    event.stopPropagation();
    const view = box.getBoundingClientRect();
    const rows = cards.map(c => this.cardBounds(c, c == selected));
    const i = convCardStep(rows, action == "next" ? 1 : -1, view);
    const card = cards[i];
    if (!card) {
      return;
    }
    if (card != selected) {
      this.select(card);
      this.announce(card);
    }
    // läuft noch ein weiches Rollen (Druck innerhalb einer Sekunde): immer zur zuletzt gewählten Karte
    const now = Date.now();
    const soft = this.keySoft && now - this.keySoft < 1000;
    const top = convCardScroll(rows[i], view, box.scrollTop, soft);
    if (top != null) {
      const reduce = !!this.win.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
      this.keySoft = reduce ? 0 : now;
      box.scrollTo({ top, behavior: reduce ? "instant" : "smooth" });
    }
  }

  // Vorleseprogramme: Absender und Datum der gewählten Mail einmal melden (höflich, ohne den Fokus zu bewegen)
  announce(card) {
    const hdr = card.__mcHdr, box = this.box;
    if (!hdr || !box) {
      return;
    }
    let say = box.querySelector(":scope > .mc-conv-say");
    if (!say) {
      say = this.win.document.createElementNS("http://www.w3.org/1999/xhtml", "div");
      say.className = "mc-conv-say";
      say.setAttribute("role", "status");
      say.setAttribute("aria-live", "polite");
      // nur für Vorleseprogramme, nicht im Bild
      say.style.cssText = "position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap;";
      box.append(say);
    }
    let date = "";
    try {
      date = new Date(hdr.date / 1000).toLocaleString(Services.locale.appLocaleAsBCP47, { dateStyle: "medium", timeStyle: "short" });
    } catch {} // gewollt: ohne Datum nur der Absender
    say.textContent = [hdr.mime2DecodedAuthor || hdr.author, date].filter(Boolean).join(", ");
  }

  // eigenes Fenster: Karten unter der Knopfzeile der Mailansicht beginnen
  // lassen (sie liegt oben in deren Mailkopf, mc-standalone)
  fitWindowTop() {
    if (!this.browser) {
      return;
    }
    let top = 0;
    try {
      const bar = this.browser.contentDocument?.getElementById("header-view-toolbox");
      const r = bar?.getBoundingClientRect();
      // an der Unterkante der Kapseln (am Mac ist die Zeile so hoch wie die
      // Ampel-Zeile, die Kapseln stehen mittig darin)
      const caps = [...(bar?.querySelectorAll("#header-view-toolbar > *") || [])].map(el => el.getBoundingClientRect()).filter(q => q.height);
      const bottom = caps.length ? Math.max(...caps.map(q => q.bottom)) : r?.bottom;
      if (r?.height && bottom) {
        top = Math.ceil(bottom + 8);
      }
    } catch {} // gewollt: Mailansicht noch nicht geladen – ohne Abstand
    this.pane.style.setProperty("--mc-conv-top", `${top}px`);
  }

  loadCard(card) {
    const doc = this.win.document;
    const hdr = card.__mcHdr;
    const browserEl = doc.createXULElement("browser");
    browserEl.setAttribute("src", "about:message");
    browserEl.className = "mc-conv-browser";
    // Bis die Mailansicht ihren Klick-Hörer hat (unten beim „load“), geht der Zeiger durch sie auf die Karte: ihr
    // noch leeres Dokument verschluckte den Klick, die Karte blieb ohne Rahmen und Entf traf die Mail der Liste
    browserEl.style.pointerEvents = "none";
    const keep = this.keepBelow(card);
    card.append(browserEl);
    keep?.();
    const fit = () => {
      try {
        const cdoc = browserEl.contentDocument;
        const mp = cdoc?.getElementById("messagepane");
        const inner = mp?.contentDocument?.documentElement;
        if (!inner) {
          return;
        }
        // Kopf, Anhänge … (alles außer dem Mailtext) plus die volle Höhe des Mailtexts.
        // scrollHeight ist nie kleiner als die sichtbare Fläche: war die Karte einmal
        // zu hoch (frühe Messung), blieb sie es (Leerraum unter der Mail, Board
        // Qywmk) – nur bei echtem Überlauf nehmen, sonst die Höhe des Inhalts
        const rest = cdoc.documentElement.scrollHeight - mp.getBoundingClientRect().height;
        // Inhalt: Unterkante des Mailtexts samt Rand (offsetHeight allein ließ den
        // unteren Rand weg, die Karte pendelte dann zwischen zwei Höhen)
        const mb = inner.ownerDocument.body, mw = inner.ownerDocument.defaultView;
        const content = Math.max(inner.offsetHeight, mb ? mb.getBoundingClientRect().bottom + (mw?.scrollY || 0) +
          (parseFloat(mw?.getComputedStyle(mb).marginBottom) || 0) : 0);
        // Zoomstufe der Mailansicht auch in der Karte; die Höhe des Texts ist in dessen Pixeln gemessen
        if (MAIL_ZOOM != 1) {
          applyMailZoom(cdoc);
        }
        const zoom = mp.browsingContext?.fullZoom || 1;
        // gemerkter Überstand (Nachprüfen unten) gleich in die Zielhöhe: sonst setzte jeder weitere Lauf erst die Höhe
        // ohne ihn und dann wieder mit ihm, und ganz unten in der Konversation rutschte die Ansicht dabei hoch
        // (doppelt gezählt wird er nicht, bei anderer Breite neu gemessen: cardFitHeight)
        const breite = inner.clientWidth;
        const plan = cardFitHeight({ rest, scrollH: inner.scrollHeight, clientH: inner.clientHeight, content, zoom,
          ueberstand: card.__mcUeberstand, breite, breiteVorher: card.__mcUeberstandBreite });
        card.__mcUeberstand = plan.ueberstand;
        card.__mcUeberstandBreite = breite;
        const height = plan.height;
        if (Math.abs(parseFloat(browserEl.style.height || 0) - height) > 1) {
          const keep = this.keepBelow(card);
          browserEl.style.height = `${height}px`;
          keep?.();
        }
        // Nachprüfen: bleibt im Mailtext etwas zu scrollen (Inhalt ragt über den gemessenen
        // Kasten hinaus, z. B. Outlook-Signatur), die Höhe um den Rest erhöhen – sonst gäbe es
        // eine zweite Scrollleiste in der Karte. Der Mailtext scrollt senkrecht nie selbst
        // (nur zusammen mit dem Nachprüfen: sonst wäre der Rest unerreichbar)
        if (mw) {
          inner.style.setProperty("overflow-y", "hidden", "important");
          if (!mw.__mcNoScroll) {
            mw.__mcNoScroll = true;
            mw.addEventListener("scroll", () => {
              if (mw.scrollY) {
                mw.scrollTo(0, 0);
                fit();
              }
            });
          }
          // (Maß noch nicht beim Mailtext angekommen: im nächsten Bild erneut, höchstens fünfmal, danach wie gemessen)
          const current = cardViewCurrent({ browserH: browserEl.getBoundingClientRect().height, cardViewH: cdoc.defaultView?.innerHeight || 0,
            paneH: mp.getBoundingClientRect().height, textViewH: mw.innerHeight, zoom });
          const tries = card.__mcRefit || 0;
          if (current) {
            card.__mcRefit = 0;
          } else if (tries < 5 && !card.__mcRefitPending) {
            card.__mcRefit = tries + 1;
            card.__mcRefitPending = true;
            this.win.requestAnimationFrame(() => {
              card.__mcRefitPending = false;
              fit();
            });
          }
          const rest2 = current || tries >= 5 ? Math.ceil((mw.scrollMaxY || 0) * zoom) : 0;
          if (rest2 > 0) {
            const nach = cardRestHeight({ height: parseFloat(browserEl.style.height) || height, rest2, rest, scrollH: inner.scrollHeight,
              content, zoom, ueberstand: card.__mcUeberstand });
            card.__mcUeberstand = nach.ueberstand;
            const keep = this.keepBelow(card);
            browserEl.style.height = `${nach.height}px`;
            keep?.();
          }
          if (mw.scrollY) {
            mw.scrollTo(0, 0);
          }
        }
        // erste Vermessung nach dem Laden der Mail: Konversation darf erscheinen,
        // wenn alle Karten im Blickfeld so weit sind
        // (der Mailtext lädt nach „MsgLoaded“ noch in sein eigenes Dokument: erst
        // dessen fertiges Dokument zählt, sonst stünde die Karte leer im Bild)
        const loaded = inner.ownerDocument.readyState == "complete" && inner.ownerDocument.documentURI != "about:blank";
        if (card.__mcShown && loaded && !card.__mcFitted) {
          card.__mcFitted = true;
          this.checkReady();
          this.loaded(card);
        }
        // Höhe geändert: die Karte kann dadurch ins Bild gekommen sein
        this.scheduleSeen();
      } catch {} // gewollt: Seite schon geschlossen, nächste Messung folgt
    };
    card.__mcFit = fit;
    browserEl.addEventListener("load", () => {
      const cw = browserEl.contentWindow;
      if (!cw?.displayMessage || card.__mcLoaded) {
        return;
      }
      card.__mcLoaded = true;
      // Knöpfe anderer Erweiterungen wirken in der Karte nicht – Zeile ausblenden
      const root = browserEl.contentDocument.documentElement;
      root.setAttribute("mc-conv-card", "");
      // ohne Knopfzeile auch kein Platz dafür über dem Kopf (mc-standalone
      // reserviert ihn, wenn die Toolbar keine Antworten-Knöpfe hat)
      root.removeAttribute("mc-standalone");
      // Klick in Kopf oder Anhänge wählt die Karte
      browserEl.contentDocument.addEventListener("click", () => this.select(card));
      // Alt+↓/↑ und Esc auch mit Fokus in der Karte (onCardKey)
      browserEl.contentDocument.addEventListener("keydown", this.keyHandler(true), true);
      browserEl.style.pointerEvents = "";
      // Toolbar-Befehle bei Fokus in der Karte: auf die gewählte Karte (mailliste.js)
      this.onCardWindow?.(cw);
      // eigenes Fenster: ohne Tab bzw. Fenster bliebe die Karte inaktiv
      // (Thunderbird zeichnet und markiert sie dann nicht)
      if (this.browser && !cw.tabOrWindow) {
        cw.tabOrWindow = this.win;
      }
      // Thunderbird markiert jede geladene Mail gelesen (autoMarkAsRead nach dem
      // Mailtext und beim Sichtbarwerden des Fensters); in den Karten
      // entscheidet stattdessen markSeen, die in der Liste gewählte Mail wie bisher
      if (!this.isSelectedHdr(hdr)) {
        card.__mcWasUnread = !hdr.isRead;
        cw.autoMarkAsRead = () => this.scheduleSeen();
      }
      try {
        cw.displayMessage(hdr.folder.getUriForMsg(hdr), this.win.gViewWrapper);
      } catch (e) {
        log("conversation display error", e);
      }
    }, true);
    // Karten sind keine eigene Anzeige: ihr „MsgLoaded“/„MsgsLoaded“ stiege sonst bis zum Fenster auf, und
    // Thunderbird meldete anderen Erweiterungen je Karte eine angezeigte Mail (messageDisplay.onMessageDisplayed,
    // onMessagesDisplayed; Hörer am Fenster in der Aufstiegsphase). Eigene Hörer (hier an der Karte und mit
    // capture weiter oben) laufen trotzdem; die gewählte Mail meldet Thunderbirds Anzeige unter den Karten
    for (const type of ["MsgLoaded", "MsgsLoaded"]) {
      browserEl.addEventListener(type, event => event.stopPropagation());
    }
    browserEl.addEventListener("MsgLoaded", () => {
      card.__mcShown = true;
      // Sicherheitsnetz: hat das Laden selbst die Mail gelesen gemacht (IMAP holt
      // eine nicht offline gespeicherte Mail ohne PEEK, der Server setzt \Seen),
      // bevor die Karte im Bild war: zurücknehmen; nur beim ersten Laden
      if (card.__mcWasUnread) {
        card.__mcWasUnread = false;
        if (!card.__mcSeen && hdr.isRead && hdr.folder) {
          try {
            hdr.folder.markMessagesRead([hdr], false);
          } catch (e) {
            log("conversation keep unread error", e);
          }
        }
      }
      this.scheduleSeen();
      decorateAttachments(browserEl.contentDocument);
      decorateInvitation(browserEl.contentDocument);
      const mp0 = browserEl.contentDocument?.getElementById("messagepane");
      // Klick in den Mailtext wählt die Karte ebenfalls
      const body = mp0?.contentDocument;
      if (body && !body.__mcSelect) {
        body.__mcSelect = true;
        body.addEventListener("click", () => this.select(card));
        // im Mailtext wechselt Alt+↓/↑ die Karte (sonst am Mac seitenweise blättern), die Leertaste blättert weiter
        body.addEventListener("keydown", this.keyHandler(true), true);
      }
      const fold = () => foldQuotedHistory(mp0?.contentDocument);
      fold();
      mp0?.addEventListener("load", fold, true);
      fit();
      const mp = browserEl.contentDocument?.getElementById("messagepane");
      const iw = mp?.contentWindow;
      // Bilder laden nach, Zitate klappen auf: Höhe mitführen. Lädt die Mail neu (z. B. „Externe Inhalte laden“),
      // hat sie ein neues Dokument: dann dieses beobachten, sonst wüchse die Karte nicht mehr mit
      const watchText = () => {
        const w = mp?.contentWindow, root = w?.document?.documentElement;
        if (root && mp.__mcFitRoot != root) {
          mp.__mcFitRoot = root;
          try {
            mp.__mcFitWatch?.disconnect();
          } catch {
            // das alte Dokument ist schon abgebaut („dead object“), sein Beobachter mit ihm
          }
          mp.__mcFitWatch = new w.ResizeObserver(fit);
          mp.__mcFitWatch.observe(root);
        }
      };
      watchText();
      if (iw && !mp.__mcFit) {
        mp.__mcFit = true;
        // ebenso, wenn die Anhangsliste erst nach dem Laden ihre Höhe bekommt (sonst
        // war bei einem Anhang die Dateizeile abgeschnitten) und Kopf
        const cdoc = browserEl.contentDocument;
        const ro = new browserEl.contentWindow.ResizeObserver(fit);
        for (const id of ["attachmentView", "attachmentList", "messageHeader"]) {
          const el = cdoc.getElementById(id);
          if (el) {
            ro.observe(el);
          }
        }
        new browserEl.contentWindow.MutationObserver(fit).observe(cdoc.getElementById("messagepanebox") || cdoc.documentElement, { childList: true });
        mp.addEventListener("load", () => {
          watchText();
          this.win.setTimeout(fit, 50);
        }, true);
      }
      this.win.setTimeout(fit, 300);
    }, true);
  }
}

// Zeile „On … wrote:“ über einem Zitat erkennen (de, en, fr, es, it). null: keine
// solche Zeile – dann bleibt sie stehen (nichts Eigenes verschlucken, darum nur
// mit Datum oder Uhrzeit). name: Verfasser des Zitats, nur wenn sicher, sonst null
const QUOTE_WHEN = /\d{1,2}:\d{2}(?::\d{2})?|\d{4}-\d{2}-\d{2}|\d{1,2}[./-]\d{1,2}[./-](?:\d{4}|\d{2})|\d{1,2}\.?\s(?:de\s)?\p{L}{3,}\.?\s(?:de\s)?\d{4}|\p{L}{3,}\.?\s\d{1,2},?\s\d{4}/gu;

function quoteAuthor(text) {
  const name = (text || "").replace(/<[^<>]*>|\[mailto:[^\]]*\]/g, " ").replace(/\(\s*\)/g, " ").replace(/\s+/g, " ").trim()
    .replace(/^["'“„«]+\s*|\s*["'”“»]+$/g, "");
  const sure = name.length <= 60 && /^\p{L}/u.test(name) && !/[\d@:;<>]|,$|,.*,|\b(GMT|UTC|CET|CEST|MEZ|MESZ)\b/.test(name);
  return sure ? name : null;
}

function quoteAttribution(line) {
  const text = (line || "").replace(/\s+/g, " ").trim();
  if (text.length > 200) {
    return null;
  }
  const dated = part => !!part.match(QUOTE_WHEN);
  let m = /^Am (.+?) schrieb (.+?) ?:$/.exec(text);
  if (m) {
    return dated(m[1]) ? { name: quoteAuthor(m[2]) } : null;
  }
  m = /^(.+?) (?:wrote on|schrieb am) (.+?) ?:$/.exec(text);
  if (m) {
    return dated(m[2]) ? { name: quoteAuthor(m[1]) } : null;
  }
  m = /^(?:On (.+) wrote|Le (.+) a écrit|El (.+) escribió|Il (.+) ha scritto) ?:$/.exec(text);
  const head = m?.slice(1).find(Boolean);
  const last = head && [...head.matchAll(QUOTE_WHEN)].at(-1);
  if (!last) {
    return null;
  }
  // hinter Datum bzw. Uhrzeit steht der Name
  const rest = head.slice(last.index + last[0].length).replace(/^\s*(?:[AaPp]\.? ?[Mm]\.?|Uhr|h)(?!\p{L})/u, "").replace(/^[\s,]+/, "");
  return { name: quoteAuthor(rest) };
}

// Text von root bis vor stop, Zeilenumbrüche bei <br>, Blöcken und in <pre>;
// parts: wo welcher Knoten beginnt (Zeichen für Zeichen wie im Knoten). Statt der Elemente in skip steht \0
function quoteText(root, stop = null, skip = []) {
  const block = /^(address|article|blockquote|body|center|dd|div|dl|dt|figure|footer|h[1-6]|header|hr|li|ol|p|pre|section|table|tbody|td|th|tr|ul)$/;
  const parts = [];
  let text = "";
  const add = (node, s) => {
    parts.push({ node, start: text.length });
    text += s;
  };
  const walk = (el, pre) => {
    for (let c = el.firstChild; c; c = c.nextSibling) {
      if (c == stop) {
        return true;
      }
      if (skip.includes(c)) {
        add(c, "\n\0\n");
      } else if (c.nodeType == 3) {
        add(c, pre ? c.data : c.data.replace(/[\r\n]/g, " "));
      } else if (c.nodeType == 1 && c.localName == "br") {
        add(c, "\n");
      } else if (c.nodeType == 1 && c.localName == "img") {
        add(c, "\ufffc");
      } else if (c.nodeType == 1 && !/^(style|script|title)$/.test(c.localName)) {
        const isBlock = block.test(c.localName);
        text += isBlock ? "\n" : "";
        if (walk(c, pre || c.localName == "pre")) {
          return true;
        }
        text += isBlock ? "\n" : "";
      }
    }
    return false;
  };
  walk(root, !!root.closest("pre"));
  return { text, parts };
}

// Gehören zwei Zeilen zu einer umbrochenen Zeile „On … wrote:“? Steht in der zweiten nur „wrote:“, immer; sonst nur mit
// Uhrzeit und wenn die erste kein ganzer Satz ist („On 5 January 2027 I am away.“ über „Ben wrote:“ ist eigener Text)
function quoteWrapped(first, second) {
  if (/^\s*(?:wrote|a écrit|escribió|ha scritto) ?:\s*$/.test(second)) {
    return true;
  }
  const line = first.trim();
  const sentence = /[.!?…]["'”“»)]*$/.test(line) && !/\b[ap]\. ?m\.$/i.test(line);
  return !sentence && /\d{1,2}:\d{2}/.test(`${first} ${second}`);
}

// Zeile „On … wrote:“ direkt vor dem Zitat: wo sie samt Leerzeilen davor beginnt
// (Knoten und Stelle darin) und wer zitiert wird; null: keine erkannt
function quoteLeadIn(body, quote) {
  const { text, parts } = quoteText(body, quote);
  const end = text.trimEnd().length;
  if (!/[:：]/.test(text.charAt(end - 1))) {
    return null;
  }
  let start = text.lastIndexOf("\n", end - 1) + 1;
  let found = quoteAttribution(text.slice(start, end));
  if (!found) {
    // umbrochen: „On …, Name <…>“ und „wrote:“ in der nächsten Zeile (keine Leerzeile, kein neuer Absatz dazwischen)
    const before = text.slice(0, start).trimEnd();
    const prev = before.lastIndexOf("\n") + 1;
    if (before && !/\n[^\n]*\n/.test(text.slice(before.length, start)) &&
        /^\s*(On|Am|Le|El|Il) /.test(before.slice(prev)) && quoteWrapped(before.slice(prev), text.slice(start, end))) {
      start = prev;
      found = quoteAttribution(text.slice(start, end));
    }
  }
  if (!found) {
    return null;
  }
  const cut = text.slice(0, start).trimEnd().length;
  const at = parts.findIndex((p, i) => (parts[i + 1]?.start ?? text.length) > cut);
  if (at < 0) {
    return null;
  }
  return { node: parts[at].node, offset: Math.max(0, cut - parts[at].start), name: found.name };
}

const QUOTE_BLOCK = 'blockquote[type="cite"], blockquote.gmail_quote';
// Zeile zwischen Strichen über einer weitergeleiteten Mail, in jeder Sprache („---------- Forwarded message ---------“)
const FORWARD_LINE = /^-{8,}\s*[^\s-].*-{8,}$/;

function quoteLines(text) {
  return text.split("\n").map(l => l.trim()).filter(Boolean);
}

// Was vom Kasten .gmail_quote einklappen darf: der ganze Kasten nur, wenn außerhalb der Zitate darin (auch in Kästen im
// Kasten) nichts steht als die Zeilen „On … wrote:“ direkt über einem Zitat. Jeder andere Text, auch ein Bild, kann eine
// Antwort sein und bleibt offen: dann höchstens das letzte Zitat. null: nichts (kein Zitat oder eine Weiterleitung)
function quoteInBox(box) {
  if (box.localName == "blockquote") {
    return box;
  }
  const quotes = [...box.querySelectorAll(QUOTE_BLOCK)].filter(q => {
    const outer = q.parentElement.closest(QUOTE_BLOCK);
    return !outer || !box.contains(outer);
  });
  const parts = quoteText(box, null, quotes).text.split("\0").map(quoteLines);
  if (!quotes.length || parts.flat().some(l => FORWARD_LINE.test(l))) {
    return null;
  }
  // Gmails eigene Zeile gilt in jeder Sprache, solange sie allein steht, eine Zahl (Datum) hat und mit Doppelpunkt endet
  const heads = [...box.querySelectorAll(".gmail_attr")].map(a => quoteLines(quoteText(a).text))
    .filter(l => l.length == 1 && /\d.*[:：]$/.test(l[0])).map(l => l[0]);
  const isHead = l => heads.includes(l) || !!quoteAttribution(l);
  // ältere Form: „-----Original Message-----“ als erste Zeile
  if (/^-{5}[^-]+-{5}$/.test(parts[0][0] || "")) {
    parts[0].shift();
  }
  return !parts.pop().length && parts.every(lines => lines.every(isHead)) ? box : quotes.at(-1);
}

// Weitergeleitete Mail aus Apple Mail: steht im selben blockquote wie ein Zitat. In jeder Sprache erkennbar an einer Zeile
// mit Doppelpunkt ohne Datum („Begin forwarded message:“, am iPhone über dem Zitat) und dem Mailkopf („From: …“) direkt
// darunter. Nur bis zum ersten Zitat darin gelesen: eine Weiterleitung im Zitat gehört zum Verlauf einer Antwort
function quoteIsForward(body, quote) {
  // „> “ vor den Zeilen einer Textmail zählt nicht
  const lines = quoteLines(quoteText(quote, quote.querySelector("blockquote")).text.replace(/^[> \t]+/gm, ""));
  const title = l => /^[^:：\d]+[:：]$/.test(l || "");
  const field = l => /^[^:：]{1,40}[:：]\s*\S/.test(l || "");
  return title(lines[0]) && field(lines[1]) || field(lines[0]) && title(quoteLines(quoteText(body, quote).text).at(-1));
}

// Konversationskarten wie Apple Mail: der zitierte Verlauf am Ende einer
// Antwort (Thunderbird: blockquote type=cite samt „Am … schrieb …“-Zeile,
// Gmail .gmail_quote, Outlook #divRplyFwdMsg/#appendonsend mit allem danach)
// ist eingeklappt, darunter „See More from <Verfasser>“. Eingeschobene Antworten zwischen
// Zitaten bleiben offen (nur Zitate, nach denen kein eigener Text mehr
// kommt), ebenso eine weitergeleitete Mail. Nur die Anzeige – Antworten und Drucken nehmen die ganze Mail.
function foldQuotedHistory(doc) {
  const body = doc?.body;
  if (!body || doc.__mcFolded || doc.documentURI == "about:blank") {
    return;
  }
  // nach el (bis zum Textende) nur noch Leerraum?
  const restEmpty = el => {
    for (let n = el; n && n != body; n = n.parentNode) {
      for (let s = n.nextSibling; s; s = s.nextSibling) {
        if ((s.textContent || "").trim() || s.querySelector?.("img")) {
          return false;
        }
      }
    }
    return true;
  };
  let start = null, hide = [], name = null;
  const outlook = doc.getElementById("divRplyFwdMsg") || doc.getElementById("appendonsend");
  if (outlook) {
    // Outlook: Trennlinie davor mitnehmen, dann alles bis zum Ende
    const prev = outlook.previousElementSibling;
    start = prev?.localName == "hr" || prev?.querySelector?.(":scope > hr:only-child") ? prev : outlook;
    for (let s = start; s; s = s.nextSibling) {
      hide.push(s);
    }
    // „From:“ im Kopf des Verlaufs
    const head = doc.getElementById("divRplyFwdMsg");
    name = head ? quoteAuthor(/(?:^|\n)\s*(?:From|Von|De|Da) ?:([^\n]*)/.exec(quoteText(head).text)?.[1]) : null;
  } else {
    const quotes = [...doc.querySelectorAll('blockquote[type="cite"], .gmail_quote')]
      .filter(q => !q.parentElement.closest('blockquote[type="cite"], .gmail_quote'));
    const box = quotes.at(-1);
    // eine Weiterleitung bleibt immer offen, auch unter „… wrote …:“
    const last = box && quoteInBox(box);
    if (last && restEmpty(last) && !quoteIsForward(body, last)) {
      // „Am … schrieb …“ direkt davor gehört dazu: Thunderbirds eigenes Element …
      const prefix = last.previousElementSibling?.classList.contains("moz-cite-prefix") ? last.previousElementSibling : null;
      // … oder eine Textzeile (reine Textmail, andere Programme)
      const lead = prefix ? null : quoteLeadIn(body, last);
      if (lead) {
        start = lead.offset && lead.node.nodeType == 3 ? lead.node.splitText(lead.offset) : lead.node;
        // ganze Elemente mitnehmen, vor deren Anfang nichts mehr steht
        const first = n => {
          for (let s = n.previousSibling; s; s = s.previousSibling) {
            if (s.nodeType != 8 && (s.nodeType != 3 || s.data.trim())) {
              return false;
            }
          }
          return true;
        };
        while (start.parentNode != body && !start.parentNode.contains(last) && first(start)) {
          start = start.parentNode;
        }
        for (let n = start; n && n != last;) {
          hide.push(n);
          while (!n.nextSibling && n.parentNode != body) {
            n = n.parentNode;
          }
          n = n.nextSibling;
          while (n && n != last && n.contains(last)) {
            n = n.firstChild;
          }
        }
        hide.push(last);
        name = lead.name;
      } else {
        start = prefix || last;
        hide = prefix ? [prefix, last] : [last];
        // Name aus der Zeile davor, sonst aus der ersten Zeile im Zitat (Gmail, manche Programme) – nicht, wenn
        // direkt darauf ein weiteres Zitat folgt: dann nennt sie dessen Verfasser
        const own = prefix || (last == box ? box.querySelector(".gmail_attr") : [...box.querySelectorAll(".gmail_attr")].filter(a => !a.closest("blockquote")).at(-1));
        const nested = own ? null : last.querySelector('blockquote[type="cite"], .gmail_quote');
        const lines = quoteText(own || last, nested).text.trim().split("\n");
        name = own || !nested || lines.length > 1 ? quoteAttribution(lines[0])?.name || null : null;
      }
    }
  }
  if (!start || !hide.length) {
    return;
  }
  // nur, wenn davor eigener Text steht (sonst wäre die Mail leer); <style> und Bilder (\ufffc) zählen nicht
  if (!quoteText(body, start).text.replaceAll("\ufffc", "").trim()) {
    return;
  }
  doc.__mcFolded = true;
  const elements = hide.filter(n => n.nodeType == 1);
  for (const el of elements) {
    el.style.setProperty("display", "none", "important");
  }
  const texts = hide.filter(n => n.nodeType == 3);
  const parked = texts.map(n => [n, n.data]);
  for (const n of texts) {
    n.data = "";
  }
  const button = doc.createElement("button");
  button.className = "mc-show-more";
  button.type = "button";
  // „See More“ halbfett, dahinter der Verfasser des Zitats (Name nur als Text)
  const more = doc.createElement("span");
  more.textContent = tr("See More");
  more.setAttribute("style", "font-weight: 600;");
  button.append(more);
  if (name) {
    button.append(" " + tr("from {name}", { name }));
  }
  // eigene Stile direkt am Knopf (das Mail-Dokument hat unsere Stilblätter nicht)
  button.setAttribute("style", "all: initial; display: block; width: fit-content; margin: 14px 0 4px; " +
    `font: ${10 * fontScale()}px -apple-system, BlinkMacSystemFont, system-ui, sans-serif; color: AccentColor; cursor: pointer;`);
  const expand = () => {
    for (const el of elements) {
      el.style.removeProperty("display");
    }
    for (const [n, data] of parked) {
      n.data = data;
    }
  };
  const refold = () => {
    for (const el of elements) {
      el.style.setProperty("display", "none", "important");
    }
    for (const n of texts) {
      n.data = "";
    }
  };
  let opened = false;
  button.addEventListener("click", () => {
    opened = true;
    expand();
    button.remove();
  });
  // Drucken nimmt die ganze Mail ohne Knopf: vor dem Druck aufklappen, danach wieder einklappen
  const win = doc.defaultView;
  win?.addEventListener("beforeprint", () => {
    if (!opened) {
      expand();
      button.style.setProperty("display", "none", "important");
    }
  });
  win?.addEventListener("afterprint", () => {
    if (!opened) {
      refold();
      button.style.removeProperty("display");
    }
  });
  start.parentNode.insertBefore(button, start);
}
