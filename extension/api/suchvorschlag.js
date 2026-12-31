/* Teil von implementation.js (Experiment-API mailCards), geladen mit
 * loadPart("suchvorschlag.js"); läuft in derselben Umgebung, alle Namen von dort
 * (Services, MailServices, tr, log …) gelten hier wie eigene.
 *
 * Mail-Suche: Vorschlagsmenü unter dem Suchfeld oben zum Eingrenzen der Suche
 * (Personen, „Subject contains“, „Message contains“, „Attachment name
 * contains“, frühere Suchen) und die gewählten Eingrenzungen als graue Kapseln im Feld. Reine Hilfen stehen oben
 * (searchSuggestRows, searchSuggestRetarget, searchMatchSplit, searchRecentAdd, searchFilterSpecs, searchGroupTerms,
 * searchContactFilter, searchCapText, searchCapKey, searchAttachMatch,
 * searchAttachLike), die
 * Oberfläche in der Klasse EnhancerSuchvorschlag; implementation.js übernimmt
 * deren Methoden auf CardEnhancer.prototype.
 */

"use strict";

// frühere Suchen (nur lokal, die letzten zehn)
const SEARCH_RECENT_PREF = "extensions.mailcards.searchRecent";
const SEARCH_RECENT_MAX = 10;
// Zeilen im Vorschlagsmenü
const SEARCH_SUGGEST_MAX = 8;
const SEARCH_SUGGEST_PERSONS = 3;
const SEARCH_ATTACH_ATTRIB = "AttachmentName";
// Eingrenzungen: Bezeichnung in der Kapsel und Suchfeld von Thunderbird
// (nsMsgSearchAttrib); Personen je nach Wahl From / To / Any
const SEARCH_FILTER_KINDS = {
  subject: { label: "Subject", attrib: "Subject" },
  body: { label: "Message", attrib: "Body" },
  // kein Suchfeld von Thunderbird: eigener Suchbegriff (attachmentTerm in
  // mailkarten.js), die Namen kennt nur der Suchindex
  attachment: { label: "Attachment", attrib: SEARCH_ATTACH_ATTRIB },
};
const SEARCH_PERSON_FIELDS = {
  from: { label: "From", attrib: "Sender" },
  to: { label: "To", attrib: "ToOrCC" },
  any: { label: "Any", attrib: "AllAddresses" },
};

// Zeilen des Vorschlagsmenüs zum getippten Text: zuerst Personen (jede
// Adresse nur einmal, eine Zeile je Kontakt – alle Adressen desselben
// Kontakts und dieselbe Adresse aus mehreren Adressbüchern oder gesammelten
// Adressen in einer Zeile; zwei Kontakte mit gleichem Namen bleiben zwei
// Zeilen –, höchstens drei, nur der Name), dann „Subject contains“
// und „Message contains“, mit Suchindex (attachment) „Attachment name
// contains“, zuletzt frühere Suchen, die den Text enthalten
function searchSuggestRows(text, persons = [], recent = [], max = SEARCH_SUGGEST_MAX, attachment = false) {
  const term = (text || "").trim();
  if (!term) {
    return [];
  }
  const rows = [];
  const seen = new Map(); // Adresse → Zeile
  const byCard = new Map(); // Kontakt → Zeile
  for (const p of persons || []) {
    const address = (p?.address || "").trim();
    const key = address.toLowerCase();
    if (!address.includes("@")) {
      continue;
    }
    const card = p.card || "";
    const known = seen.get(key);
    if (known !== undefined) {
      // dieselbe Adresse in einem weiteren Kontakt (anderes Adressbuch):
      // dessen übrige Adressen gehören zur selben Person
      if (card && !byCard.has(card)) {
        byCard.set(card, known);
      }
      continue;
    }
    const same = card && byCard.get(card);
    if (same) {
      same.addresses.push(address);
      seen.set(key, same);
      continue;
    }
    if (rows.length >= SEARCH_SUGGEST_PERSONS) {
      continue; // (weitere Adressen schon gezeigter Personen zählen noch)
    }
    const name = (p.name || "").trim();
    const row = { kind: "person", value: address, name: name || address, addresses: [address] };
    rows.push(row);
    seen.set(key, row);
    if (card) {
      byCard.set(card, row);
    }
  }
  rows.push({ kind: "subject", value: term });
  rows.push({ kind: "body", value: term });
  if (attachment) {
    rows.push({ kind: "attachment", value: term });
  }
  const lower = term.toLowerCase();
  for (const old of recent || []) {
    if (rows.length >= max) {
      break;
    }
    const o = (old || "").trim();
    if (o && o.toLowerCase() != lower && o.toLowerCase().includes(lower) && !rows.some(r => r.kind == "recent" && r.value == o)) {
      rows.push({ kind: "recent", value: o });
    }
  }
  return rows.slice(0, max);
}

// Zeilen „… enthält:“ tragen den getippten Text selbst: beim Weitertippen sofort mitziehen (Personen und frühere
// Suchen bleiben, bis die Adressbuchsuche geantwortet hat)
function searchSuggestRetarget(rows, text) {
  const term = (text || "").trim();
  return (rows || []).map(r => (SEARCH_FILTER_KINDS[r.kind] ? { ...r, value: term } : r));
}

// Getippter Teil in Personen- und Lupenzeilen: die erste Fundstelle am Anfang
// eines Worts, ohne Groß-/Kleinschreibung; gibt es dort keine, die erste
// überhaupt. Ergebnis [davor, Fundstelle, danach], null ohne Fundstelle
function searchMatchSplit(text, term) {
  const full = text || "", wanted = (term || "").trim();
  if (!wanted) {
    return null;
  }
  // (Suchmuster statt toLowerCase: das kann die Länge ändern, z. B. „İ“)
  const re = new RegExp(wanted.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "giu");
  let first = null;
  for (let m; (m = re.exec(full)); re.lastIndex = m.index + 1) {
    first = first || m;
    if (!/[\p{L}\p{M}\p{N}]$/u.test(full.slice(0, m.index))) {
      first = m;
      break;
    }
  }
  return first && [full.slice(0, first.index), first[0], full.slice(first.index + first[0].length)];
}

// frühere Suchen: neueste zuerst, jede nur einmal (ohne Groß-/Kleinschreibung)
function searchRecentAdd(list, text, max = SEARCH_RECENT_MAX) {
  const term = (text || "").trim();
  const rest = (Array.isArray(list) ? list : []).filter(t => typeof t == "string" && t.trim());
  if (term.length < 2) {
    return rest.slice(0, max);
  }
  return [term, ...rest.filter(t => t.toLowerCase() != term.toLowerCase())].slice(0, max);
}

// Eingrenzungen als Suchbedingungen: Name des Suchfelds (nsMsgSearchAttrib)
// und Wert; Unbekanntes und Leeres fällt weg. Eine Person mit mehreren
// Adressen sucht nach allen ihren Adressen (values, eine ODER-Gruppe), nie
// nach dem Namen: der träfe Mails ohne oder mit anderem Anzeigenamen nicht
// und dafür Namensvettern
function searchFilterSpecs(filters) {
  const specs = [];
  for (const f of filters || []) {
    const attrib = f?.kind == "person" ? (SEARCH_PERSON_FIELDS[f.field] || SEARCH_PERSON_FIELDS.from).attrib
      : SEARCH_FILTER_KINDS[f?.kind]?.attrib;
    const values = [];
    for (const v of f?.kind == "person" && Array.isArray(f.addresses) ? [f.value, ...f.addresses] : [f?.value]) {
      const value = (typeof v == "string" ? v : "").trim();
      if (value && !values.some(x => x.toLowerCase() == value.toLowerCase())) {
        values.push(value);
      }
    }
    if (values.length && attrib) {
      specs.push(values.length > 1 ? { attrib, value: values[0], values } : { attrib, value: values[0] });
    }
  }
  return specs;
}

// Klammern für die Suchbedingungen: Thunderbird wertet eine Liste ohne
// Klammern der Reihe nach aus, (((a ODER b) UND c) ODER d) – eine zweite
// ODER-Gruppe (Adressen einer Person nach dem freien Text) gälte dann für
// alles davor. Gruppe = eine Bedingung und die direkt folgenden mit ODER;
// die Gruppen werden mit UND verbunden. Setzt beginsGrouping/endsGrouping
// und liefert true, wenn eine ODER-Gruppe nicht am Anfang steht (nur dann
// rechnet die Liste ohne Klammern falsch). Suchordner speichern die Klammern
// nicht, die Ansicht braucht dann diese Bedingungen (searchViewTerms)
function searchGroupTerms(terms) {
  let needed = false;
  const list = Array.from(terms || []);
  for (let i = 0; i < list.length;) {
    let end = i;
    while (end + 1 < list.length && !list[end + 1].booleanAnd) {
      end++;
    }
    list[i].booleanAnd = true;
    for (let k = i; k <= end; k++) {
      list[k].beginsGrouping = k == i && end > i;
      list[k].endsGrouping = k == end && end > i;
    }
    if (end > i && i > 0) {
      needed = true;
    }
    i = end + 1;
  }
  return needed;
}

// Kontakt aus „Search“, „Show All“, „Recent Mail“ und „Search for <Name>“ als Eingrenzung: alle Mails von und an alle
// seine Adressen (contact: die Kapsel zeigt dann nur den Namen); null ohne Adresse
function searchContactFilter(name, addresses) {
  const list = [...new Set((addresses || []).map(a => String(a || "").trim()).filter(Boolean))];
  return list.length ? { kind: "person", field: "any", contact: true, value: list[0], name: String(name || "").trim() || list[0], addresses: list } : null;
}

// Wörter eines gesuchten Anhangnamens; NFC, weil Dateinamen vom Mac Umlaute
// oft zerlegt enthalten
function searchAttachWords(value) {
  return (value || "").normalize("NFC").toLowerCase().split(/\s+/).filter(Boolean);
}

// Trifft jeder gesuchte Anhangname (values, je Kapsel einer) auf die Anhänge
// einer Mail zu? names: Namen je Zeile, wie der Suchindex sie speichert. Die
// Wörter eines Begriffs müssen alle im selben Namen vorkommen
function searchAttachMatch(names, values) {
  const list = (names || "").normalize("NFC").toLowerCase().split("\n");
  const wanted = (values || []).map(searchAttachWords).filter(words => words.length);
  return wanted.length > 0 && wanted.every(words => list.some(name => words.every(word => name.includes(word))));
}

// Vorauswahl für die Datenbank: LIKE-Muster (ESCAPE '/') der Wörter ohne
// Umlaute; die übrigen (Groß-/Kleinschreibung, zerlegte Zeichen) prüft allein
// searchAttachMatch
function searchAttachLike(values) {
  const words = (values || []).flatMap(searchAttachWords).filter(word => /^[\x21-\x7e]+$/.test(word));
  return [...new Set(words)].map(word => `%${word.replace(/[/%_]/g, "/$&")}%`);
}

// Kapsel im Feld: Bezeichnung (grau) und Begriff, z. B. „Subject“ + „rechnung“,
// bei einer Person „From“ + Name, bei einem Kontakt (searchContactFilter) nur der
// Name, bis über das Menü der Kapsel From oder To gewählt ist
function searchCapText(filter) {
  if (filter?.contact && filter.field == "any") {
    return { label: "", value: filter.name || filter.value || "" };
  }
  if (filter?.kind == "person") {
    return { label: (SEARCH_PERSON_FIELDS[filter.field] || SEARCH_PERSON_FIELDS.from).label, value: filter.name || filter.value || "" };
  }
  return { label: SEARCH_FILTER_KINDS[filter?.kind]?.label || "", value: filter?.value || "" };
}

// Kapseln ohne Maus: der Fokus bleibt im Feld, eine Kapsel ist „gewählt“
// (Index, −1 = keine). s: { cap, count (Kapseln), caret0 (Schreibmarke am
// Anfang ohne Auswahl), rtl, mod (Strg/⌘/Alt gedrückt) }, key wie
// KeyboardEvent.key. Ergebnis { cap, action: null | "menu" | "remove", stop
// (Taste nicht weitergeben) }. Pfeil zum Feldanfang wählt die Kapsel davor (erst
// die letzte), Pfeil zurück die nächste bzw. wieder das Feld; Eingabe-,
// Leertaste und Pfeil runter öffnen ihr Menü, Rück- und Entfernen-Taste löschen
// genau sie, Esc hebt die Wahl auf, jede andere Taste ebenso (und geht ans Feld)
const SEARCH_CAP_MODIFIERS = new Set(["Shift", "Control", "Alt", "Meta", "CapsLock", "OS", "AltGraph"]);
// Pfeiltaste in der Vorschlagsliste: "down", "up" oder null. Mit Umschalttaste bleibt der Pfeil beim Feld (Text
// markieren), die Liste nimmt ihn nicht. Reine Funktion, siehe tests/logik/suche.test.mjs
function suggestArrowKey(e, open) {
  if (!open || e.shiftKey) {
    return null;
  }
  return e.key == "ArrowDown" ? "down" : e.key == "ArrowUp" ? "up" : null;
}
function searchCapKey(s, key) {
  const count = Math.max(0, Number(s?.count) || 0);
  let cap = Number.isInteger(s?.cap) && s.cap >= 0 && s.cap < count ? s.cap : -1;
  const none = { cap, action: null, stop: false };
  if (!count || SEARCH_CAP_MODIFIERS.has(key)) {
    return { ...none, cap: count ? cap : -1 };
  }
  if (s.mod) {
    return none.cap < 0 ? none : { cap: -1, action: null, stop: false };
  }
  const back = s.rtl ? "ArrowRight" : "ArrowLeft";
  const fwd = s.rtl ? "ArrowLeft" : "ArrowRight";
  if (key == back) {
    if (cap >= 0) {
      return { cap: Math.max(0, cap - 1), action: null, stop: true };
    }
    return s.caret0 ? { cap: count - 1, action: null, stop: true } : none;
  }
  if (cap < 0) {
    return none;
  }
  if (key == fwd) {
    return { cap: cap + 1 < count ? cap + 1 : -1, action: null, stop: true };
  }
  if (key == "Enter" || key == " " || key == "ArrowDown") {
    return { cap, action: "menu", stop: true };
  }
  if (key == "Backspace" || key == "Delete") {
    return { cap, action: "remove", stop: true };
  }
  if (key == "Escape") {
    return { cap: -1, action: null, stop: true };
  }
  return { cap: -1, action: null, stop: false };
}

class EnhancerSuchvorschlag {
  searchRecentList() {
    try {
      const list = JSON.parse(Services.prefs.getStringPref(SEARCH_RECENT_PREF, "[]"));
      return Array.isArray(list) ? list.filter(t => typeof t == "string") : [];
    } catch {
      return []; // gewollt: unlesbare Einstellung zählt als leer
    }
  }

  rememberSearch(text) {
    const before = this.searchRecentList();
    const list = searchRecentAdd(before, text);
    if (JSON.stringify(list) != JSON.stringify(before)) {
      Services.prefs.setStringPref(SEARCH_RECENT_PREF, JSON.stringify(list));
    }
  }

  // Personen aus Adressbüchern und gesammelten Adressen (dieselbe Suche wie
  // die Empfänger-Vorschläge beim Verfassen); antwortet spätestens nach 400 ms
  searchPersons(text) {
    return new Promise(resolve => {
      const found = [];
      let done = false;
      const finish = () => {
        if (!done) {
          done = true;
          clearTimeout(timer);
          resolve(found);
        }
      };
      const timer = setTimeout(finish, 400);
      try {
        const search = Cc["@mozilla.org/autocomplete/search;1?name=addrbook"].createInstance(Ci.nsIAutoCompleteSearch);
        search.startSearch(text, "{}", null, {
          onSearchResult(s, result) {
            for (let i = 0; i < result.matchCount; i++) {
              // Kontakt dazu: seine Adressen gehören in eine Zeile
              let card = "";
              try {
                const c = result instanceof Ci.nsIAbAutoCompleteResult ? result.getCardAt(i) : null;
                card = c ? `${c.directoryUID || ""}/${c.UID || ""}` : "";
              } catch {} // gewollt: Ergebnis ohne Kontakt (andere Suche), jede Adresse für sich
              for (const a of MailServices.headerParser.makeFromDisplayAddress(result.getValueAt(i))) {
                if (a.email?.includes("@")) {
                  found.push({ name: a.name || "", address: a.email, card });
                }
              }
            }
            if (result.searchResult != Ci.nsIAutoCompleteResult.RESULT_NOMATCH_ONGOING &&
                result.searchResult != Ci.nsIAutoCompleteResult.RESULT_SUCCESS_ONGOING) {
              finish();
            }
          },
        });
      } catch (e) {
        log("search persons error", e);
        finish();
      }
    });
  }

  // Eingrenzungen der Mail-Suche setzen: Kapseln neu zeichnen und mit dem
  // Text im Feld neu suchen
  setSearchFilters(w, filters, text) {
    const a3 = w.document.getElementById("tabmail")?.currentAbout3Pane;
    if (filters.length && a3) {
      this.takeSearch(a3);
    }
    if (this.ownsSearch(a3)) {
      this.mailSearchFilters = filters;
    }
    // (Kapseln ändern die Breite des Felds: dieselbe Bewegung wie beim Öffnen)
    if (w.__mcSearchGlide) {
      w.__mcSearchGlide(() => this.renderSearchCaps(w));
    } else {
      this.renderSearchCaps(w);
    }
    w.clearTimeout(w.__mcMailSearchTimer);
    w.__mcMailSearchPending = null; // eigene Wahl im Menü: nichts Getipptes mehr nachholen
    this.mailSearch(w, text ?? this.searchFieldInput(w)?.value ?? "");
    w.__mcSearchPlaceholder?.();
    // leer und ohne Fokus: zurück zur Lupe
    w.__mcSearchSettle?.();
  }

  searchFieldBar(w) {
    return w.document.querySelector("#unifiedToolbarContent global-search-bar");
  }

  searchFieldInput(w) {
    return this.searchFieldBar(w)?.shadowRoot?.querySelector("input") || null;
  }

  // Kapseln der Eingrenzungen vor dem Text im Suchfeld (Shadow-DOM des
  // Felds); nur im Mail-Space sichtbar, in anderen Bereichen ruht die Suche
  renderSearchCaps(w) {
    const bar = this.searchFieldBar(w);
    const root = bar?.shadowRoot;
    if (!root) {
      return;
    }
    const X = "http://www.w3.org/1999/xhtml";
    const d = w.document;
    const filters = w.__mcSearchMode == "mail3PaneTab" ? this.searchFiltersIn(w) : [];
    // unverändert: nichts anfassen (läuft auch im Sekundentakt von markTab)
    const sig = JSON.stringify(filters);
    let box = root.getElementById("mc-caps");
    if (box && bar.__mcCapsSig == sig) {
      return;
    }
    bar.__mcCapsSig = sig;
    if (!box) {
      if (!filters.length) {
        return;
      }
      const style = d.createElementNS(X, "style");
      style.id = "mc-caps-style";
      style.textContent = `
        #mc-caps { position: absolute; inset-block: 0; inset-inline-start: 28px; max-inline-size: calc(100% - 28px - 70px);
          display: flex; align-items: center; gap: 4px; overflow: hidden; z-index: 1; }
        #mc-caps:empty { display: none; }
        .mc-cap { display: inline-flex; align-items: center; gap: 4px; flex: 0 1 auto; min-inline-size: 0; box-sizing: border-box;
          block-size: 20px; padding-inline: 8px; border-radius: 10px; background-color: var(--mt-cap-press);
          font-size: calc(12px * var(--mt-font-scale, 1)); line-height: 20px; white-space: nowrap; cursor: default; }
        .mc-cap-k { color: var(--mt-text-secondary); flex: none; }
        .mc-cap-v { color: var(--mt-text); overflow: hidden; text-overflow: ellipsis; max-inline-size: 150px; }
        /* ohne Maus gewählte Kapsel (searchCapKey): in der Akzentfarbe */
        .mc-cap[data-sel] { background-color: AccentColor; }
        .mc-cap[data-sel] :is(.mc-cap-k, .mc-cap-v) { color: AccentColorText; }
        #mc-caps-clear { position: absolute; inset-block: 0; inset-inline-end: 4px; inline-size: 22px; block-size: 22px; margin-block: auto;
          display: none; z-index: 1; background: url("resource://mailcards/icons/clear-field.svg") center / 16px no-repeat; -moz-context-properties: fill, stroke;
          fill: color-mix(in srgb, currentColor 50%, Field); stroke: Field; }
        :host([mc-caps]) #mc-caps-clear { display: block; }
        /* Suchfeld auf die Lupe festgehalten (--mc-search-lock: 40px, von der Erweiterung am li gesetzt): das Kreuz
           stünde sonst rechts außerhalb der Kapsel; ohne Sperre ist die Breite 22 px */
        #mc-caps-clear { inline-size: clamp(0px, calc((var(--mc-search-lock, 999px) - 40px) * 999), 22px);
          /* beim Wachsen aus der Lupe erst mit dem Platz, nie über der Lupe (--mc-search-x siehe glideSearch) */
          opacity: var(--mc-search-x, 1); }
        /* (beide Abstände nie breiter als das Feld: als Lupe bliebe es sonst breiter als 40 px, siehe styleSearch) */
        :host([mc-caps]) input { padding-inline-start: min(calc(32px + var(--mc-caps-w, 0px)), calc(100% - 2px - clamp(0px, calc(100% - 40px), 28px))) !important;
          padding-inline-end: clamp(0px, calc(100% - 40px), 28px) !important; }
        :host([mc-caps]) input::-moz-search-clear-button { display: none; }
        :host([mc-caps]) div { display: none !important; }
      `;
      box = d.createElementNS(X, "span");
      box.id = "mc-caps";
      const clear = d.createElementNS(X, "span");
      clear.id = "mc-caps-clear";
      clear.setAttribute("role", "button");
      clear.setAttribute("aria-label", tr("Clear Search"));
      // × des Felds: Text und Eingrenzungen weg
      clear.addEventListener("click", () => {
        const input = this.searchFieldInput(w);
        if (input) {
          input.value = "";
        }
        this.closeSearchSuggest(w);
        this.setSearchFilters(w, [], "");
        input?.focus();
      });
      // Klick auf eine Kapsel: kleines Menü zum Wechseln des Bereichs
      box.addEventListener("mousedown", e => e.preventDefault());
      box.addEventListener("click", e => {
        const cap = e.target.closest?.(".mc-cap");
        if (cap) {
          this.openSearchCapMenu(w, cap, Number(cap.dataset.i));
        }
      });
      const form = root.querySelector("form") || root;
      form.append(box, clear);
      root.append(style);
      this.restorers.push(() => {
        box.remove();
        clear.remove();
        style.remove();
        bar.removeAttribute("mc-caps");
        this.searchFieldInput(w)?.removeAttribute("aria-activedescendant");
        bar.style.removeProperty("--mc-caps-w");
        delete bar.__mcCapsWidth;
        delete bar.__mcCapsFollow;
        delete bar.__mcCapsSig;
        bar.__mcFit?.();
      });
    }
    box.replaceChildren(...filters.map((f, i) => {
      const { label, value } = searchCapText(f);
      const cap = d.createElementNS(X, "span");
      cap.className = "mc-cap";
      cap.dataset.i = i;
      cap.dataset.kind = f.kind;
      cap.id = `mc-cap-${i}`;
      cap.setAttribute("role", "button");
      // Vorleser: Art und Wert
      cap.setAttribute("aria-label", label ? `${tr(label)} ${value}` : value);
      if (label) {
        const k = d.createElementNS(X, "span");
        k.className = "mc-cap-k";
        k.textContent = tr(label);
        cap.append(k);
      }
      const v = d.createElementNS(X, "span");
      v.className = "mc-cap-v";
      v.textContent = value;
      cap.append(v);
      return cap;
    }));
    bar.toggleAttribute("mc-caps", filters.length > 0);
    this.markSearchCap(w);
    // natürliche Breite messen, sonst misst man die im schmalen Feld gestauchten Kapseln
    box.style.maxInlineSize = "none";
    box.style.inlineSize = "max-content";
    const natural = Math.ceil(box.getBoundingClientRect().width);
    box.style.removeProperty("max-inline-size");
    box.style.removeProperty("inline-size");
    bar.__mcCapsWidth = filters.length ? natural : 0;
    // der Text beginnt hinter den Kapseln, wie sie gerade zu sehen sind (styleSearch ruft das bei jeder Breite auf)
    bar.__mcCapsFollow = () => {
      const width = bar.__mcCapsWidth ? Math.ceil(box.getBoundingClientRect().width) : 0;
      setVar(bar, "--mc-caps-w", `${width}px`);
    };
    bar.__mcFit?.();
    bar.__mcCapsFollow();
  }

  // gewählte Kapsel (Tastatur, searchCapKey) zeigen und Vorlesern nennen; eine
  // Wahl hinter der letzten Kapsel verfällt. Ohne gewählte Kapsel nennt das Feld
  // die gewählte Vorschlagszeile: sie liegt außerhalb seines Shadow-DOM, eine id
  // reichte dort nicht, darum als Element (ariaActiveDescendantElement)
  markSearchCap(w) {
    const st = w.__mcSearchSuggest;
    const root = this.searchFieldBar(w)?.shadowRoot;
    const caps = root ? [...root.querySelectorAll("#mc-caps > .mc-cap")] : [];
    if (st && !(st.cap < caps.length)) {
      st.cap = -1;
    }
    const sel = st?.cap ?? -1;
    caps.forEach((cap, i) => cap.toggleAttribute("data-sel", i == sel));
    const input = this.searchFieldInput(w);
    if (sel >= 0 && caps[sel]) {
      input?.setAttribute("aria-activedescendant", caps[sel].id);
    } else if (input) {
      input.removeAttribute("aria-activedescendant");
      const row = st?.index >= 0 ? st.panel.querySelectorAll(".mc-sg-row")[st.index] : null;
      if (row) {
        input.ariaActiveDescendantElement = row;
      }
    }
  }

  // event: Tastendruck, der das Menü öffnet (das Feld bekommt danach den Fokus
  // zurück; Pfeil runter wählt wie in jedem Menü zuerst den ersten Punkt)
  openSearchCapMenu(w, cap, index, event = null) {
    const d = w.document;
    const filter = this.searchFiltersIn(w)[index];
    if (!filter) {
      return;
    }
    let popup = d.getElementById("mcSearchCapMenu");
    if (!popup) {
      popup = d.createXULElement("menupopup");
      popup.id = "mcSearchCapMenu";
      (d.getElementById("mainPopupSet") || d.documentElement).append(popup);
      this.restorers.push(() => popup.remove());
    }
    const choices = filter.kind == "person"
      ? Object.entries(SEARCH_PERSON_FIELDS).map(([key, v]) => ({ key, label: v.label, on: (filter.field || "from") == key, set: { field: key } }))
      : Object.entries(SEARCH_FILTER_KINDS).filter(([key]) => key != "attachment" || this.glodaEnabled()).map(([key, v]) => ({ key, label: v.label, on: filter.kind == key, set: { kind: key } }));
    popup.replaceChildren(...choices.map(c => {
      const item = d.createXULElement("menuitem");
      item.setAttribute("label", tr(c.label));
      item.setAttribute("type", "radio");
      item.setAttribute("name", "mcSearchCap");
      item.setAttribute("value", c.key);
      if (c.on) {
        item.setAttribute("checked", "true");
      }
      item.addEventListener("command", () => {
        const filters = [...this.searchFiltersIn(w)];
        if (filters[index] === filter) {
          filters[index] = { ...filter, ...c.set };
          this.setSearchFilters(w, filters);
        }
      });
      return item;
    }));
    if (event) {
      popup.addEventListener("popuphidden", e => {
        if (e.target == popup) {
          this.searchFieldInput(w)?.focus();
        }
      }, { once: true });
    }
    popup.openPopup(cap, "after_start", 0, 4, false, false, event);
  }

  closeSearchSuggest(w) {
    const st = w.__mcSearchSuggest;
    if (st) {
      st.rows = [];
      st.index = -1;
      this.markSearchCap(w);
      st.token++;
      st.reopen = false;
      if (st.panel.state != "closed") {
        st.closing = true;
        st.panel.hidePopup();
      }
    }
  }

  // Vorschlagsmenü unter dem Suchfeld (nur im Mail-Space): gebaut wie die
  // übrigen Menüs, der Fokus bleibt im Feld, ↓ ↑ wählen, ↩ übernimmt, ⎋ schließt
  hookSearchSuggest(w) {
    const d = w.document;
    const bar = this.searchFieldBar(w);
    if (!bar?.shadowRoot || w.__mcSearchSuggest) {
      return;
    }
    const X = "http://www.w3.org/1999/xhtml";
    const panel = d.createXULElement("panel");
    panel.id = "mcSearchSuggest";
    panel.setAttribute("noautofocus", "true");
    panel.setAttribute("consumeoutsideclicks", "false");
    panel.setAttribute("role", "listbox");
    const list = d.createElementNS(X, "div");
    list.className = "mc-sg-list";
    panel.append(list);
    (d.getElementById("mainPopupSet") || d.documentElement).append(panel);
    const st = (w.__mcSearchSuggest = { panel, rows: [], index: -1, token: 0, cap: -1 });
    const inMail = () => w.__mcSearchMode == "mail3PaneTab";
    const input = () => bar.shadowRoot.querySelector("input");
    const ICONS = { person: "user", subject: "mail", body: "file", attachment: "attachment", recent: "search" };
    const LABELS = { subject: "Subject contains:", body: "Message contains:", attachment: "Attachment name contains:" };

    const select = index => {
      st.index = index;
      [...list.children].forEach((row, i) => {
        row.toggleAttribute("selected", i == index);
        row.setAttribute("aria-selected", i == index ? "true" : "false");
      });
      this.markSearchCap(w);
    };
    const draw = () => {
      list.replaceChildren(...st.rows.map((r, i) => {
        const row = d.createElementNS(X, "div");
        row.className = "mc-sg-row";
        row.dataset.kind = r.kind;
        row.dataset.i = i;
        row.setAttribute("role", "option");
        row.setAttribute("aria-selected", i == st.index ? "true" : "false");
        const icon = d.createElementNS(X, "img");
        icon.className = "mc-sg-icon";
        icon.src = `resource://mailcards/icons/${ICONS[r.kind]}.svg`;
        icon.alt = "";
        row.append(icon);
        const label = d.createElementNS(X, "span");
        label.className = "mc-sg-label";
        if (LABELS[r.kind]) {
          label.textContent = tr(LABELS[r.kind]);
          const term = d.createElementNS(X, "span");
          term.className = "mc-sg-term";
          term.textContent = r.value;
          row.append(label, term);
        } else {
          const text = r.kind == "person" ? r.name : r.value;
          const parts = searchMatchSplit(text, st.term);
          if (parts) {
            const hit = d.createElementNS(X, "span");
            hit.className = "mc-sg-hit";
            hit.textContent = parts[1];
            label.append(parts[0], hit, parts[2]);
          } else {
            label.textContent = text;
          }
          row.append(label);
        }
        return row;
      }));
      select(-1);
    };
    const place = () => {
      // mindestens so breit wie das Suchfeld in voller Breite (333 px),
      // höchstens bis 8 px vor den Fensterrand, bündig mit dem Feldende
      const f = bar.getBoundingClientRect();
      const rtl = w.getComputedStyle(bar).direction == "rtl";
      const room = (rtl ? w.innerWidth - f.left : f.right) - 8;
      panel.style.setProperty("--mc-suggest-width", `${Math.floor(Math.max(f.width, Math.min(333, room)))}px`);
    };
    const show = rows => {
      st.rows = rows;
      // nur nach eigenem Schließen wieder öffnen, nicht nach einem Klick daneben
      st.reopen = rows.length > 0 && panel.state == "hiding" && st.closing;
      draw();
      if (!rows.length) {
        if (panel.state != "closed") {
          st.closing = true;
          panel.hidePopup();
        }
        return;
      }
      place();
      // (schließt es gerade noch, öffnet onHidden es wieder)
      if (panel.state == "closed") {
        panel.openPopup(bar, "after_end", 0, 4);
      }
    };
    const update = () => {
      const token = ++st.token;
      const text = input()?.value || "";
      st.term = text.trim();
      if (!inMail() || !text.trim()) {
        show([]);
        return;
      }
      const recent = this.searchRecentList();
      const attachment = this.glodaEnabled(); // nur der Suchindex kennt Anhangnamen
      // sofort: ohne Zeilen die ohne Personen, sonst die vorhandenen mit dem neuen Text; die Adressbuchsuche ergänzt gleich
      if (!st.rows.length) {
        show(searchSuggestRows(text, [], recent, SEARCH_SUGGEST_MAX, attachment));
      } else {
        // vorhandene Zeilen sofort mit dem neuen Text; draw setzt die Auswahl zurück, darum danach select
        const keep = st.index;
        st.rows = searchSuggestRetarget(st.rows, text);
        draw();
        select(keep);
      }
      this.searchPersons(text.trim()).then(persons => {
        if (token == st.token) {
          const index = st.index;
          const before = st.rows[index];
          show(searchSuggestRows(text, persons, recent, SEARCH_SUGGEST_MAX, attachment));
          // gewählte Zeile behalten, wenn es sie noch gibt
          const again = before ? st.rows.findIndex(r => r.kind == before.kind && r.value == before.value) : -1;
          select(again);
        }
      });
    };
    const apply = row => {
      const field = input();
      this.closeSearchSuggest(w);
      if (!row || !field) {
        return;
      }
      if (row.kind == "recent") {
        field.value = row.value;
        this.rememberSearch(row.value);
        this.setSearchFilters(w, this.searchFiltersIn(w), row.value);
        return;
      }
      const filter = row.kind == "person" ? { kind: "person", field: "from", value: row.value, name: row.name, addresses: row.addresses } : { kind: row.kind, value: row.value };
      field.value = "";
      this.setSearchFilters(w, [...this.searchFiltersIn(w), filter], "");
    };
    st.apply = apply;

    // Wahl einer Kapsel ändern (Tastatur); die Vorschläge schließen dabei
    const pickCap = cap => {
      if (cap != st.cap) {
        st.cap = cap;
        if (cap >= 0) {
          this.closeSearchSuggest(w);
        }
        this.markSearchCap(w);
      }
    };
    const onInput = () => {
      pickCap(-1);
      update();
    };
    const onKey = e => {
      if (!inMail()) {
        return;
      }
      const stop = () => {
        e.preventDefault();
        e.stopPropagation();
      };
      // Kapseln ohne Maus (searchCapKey)
      const field = input();
      const caps = searchCapKey({
        cap: st.cap,
        count: this.mailSearchFilters?.length || 0,
        caret0: !!field && field.selectionStart == 0 && field.selectionEnd == 0,
        rtl: w.getComputedStyle(bar).direction == "rtl",
        mod: e.ctrlKey || e.metaKey || e.altKey,
      }, e.key);
      if (caps.action == "remove") {
        pickCap(-1);
        this.setSearchFilters(w, this.mailSearchFilters.filter((f, i) => i != caps.cap));
      } else {
        pickCap(caps.cap);
        if (caps.action == "menu") {
          const cap = bar.shadowRoot.getElementById(`mc-cap-${caps.cap}`);
          if (cap) {
            this.openSearchCapMenu(w, cap, caps.cap, e);
          }
        }
      }
      if (caps.stop) {
        stop();
        return;
      }
      if (e.ctrlKey || e.metaKey || e.altKey) {
        return;
      }
      const open = st.rows.length > 0;
      const arrow = suggestArrowKey(e, open);
      if (arrow) {
        const n = st.rows.length;
        // (nach der letzten Zeile wieder keine Wahl: ↩ sucht dann normal)
        const next = arrow == "down" ? (st.index + 2) % (n + 1) - 1 : (st.index + n + 1) % (n + 1) - 1;
        select(next);
        stop();
      } else if (e.key == "Enter") {
        if (open && st.index >= 0) {
          apply(st.rows[st.index]);
          stop();
        } else {
          this.closeSearchSuggest(w);
        }
      } else if (e.key == "Escape") {
        if (open) {
          this.closeSearchSuggest(w);
          stop();
        } else if (!input()?.value && this.searchFiltersIn(w).length) {
          this.setSearchFilters(w, [], "");
          stop();
        }
      } else if (e.key == "Backspace" && this.searchFiltersIn(w).length) {
        const field = input();
        if (field && field.selectionStart == 0 && field.selectionEnd == 0) {
          this.setSearchFilters(w, this.searchFiltersIn(w).slice(0, -1));
          stop();
        }
      }
    };
    const onBlur = () => {
      pickCap(-1);
      this.closeSearchSuggest(w);
    };
    const onDown = e => e.preventDefault(); // Fokus bleibt im Feld
    const onClick = e => {
      const row = e.target.closest?.(".mc-sg-row");
      if (row) {
        apply(st.rows[Number(row.dataset.i)]);
      }
    };
    // „popuphidden“ kommt verzögert: inzwischen kann schon wieder getippt
    // sein (neue Zeilen) – dann gilt das Menü weiter bzw. öffnet wieder
    const onHidden = e => {
      if (e.target != panel || panel.state == "showing" || panel.state == "open") {
        return;
      }
      if (st.rows.length && st.reopen) {
        st.reopen = false;
        place();
        panel.openPopup(bar, "after_end", 0, 4);
        return;
      }
      st.rows = [];
      st.index = -1;
      this.markSearchCap(w);
    };
    const onShown = e => {
      if (e.target == panel) {
        st.closing = false;
      }
    };
    bar.addEventListener("input", onInput);
    bar.addEventListener("keydown", onKey, true);
    bar.addEventListener("blur", onBlur);
    list.addEventListener("mousedown", onDown);
    list.addEventListener("click", onClick);
    panel.addEventListener("popuphidden", onHidden);
    panel.addEventListener("popupshown", onShown);
    this.restorers.push(() => {
      bar.removeEventListener("input", onInput);
      bar.removeEventListener("keydown", onKey, true);
      bar.removeEventListener("blur", onBlur);
      input()?.removeAttribute("aria-activedescendant");
      panel.remove();
      delete w.__mcSearchSuggest;
    });
  }
}
