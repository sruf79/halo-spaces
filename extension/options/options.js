// Einstellungen von halo.spaces – liest und schreibt über die Erweiterung
// (browser.mailCards.getSettings/setSetting), Änderungen gelten sofort
"use strict";

const api = browser.mailCards;

// Texte aus der zentralen Tabelle der Erweiterung (getTranslations)
let TABLE = {};
const t = english => TABLE[english] ?? english.split("|")[0]; // „Text|Zusammenhang“ wie tr()

function el(tag, props = {}, ...kids) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k == "class") node.className = v;
    else if (k in node) node[k] = v;
    else node.setAttribute(k, v);
  }
  node.append(...kids);
  return node;
}

function savedBadge() {
  return el("span", { class: "saved", textContent: t("saved") });
}

function flash(badge) {
  badge.classList.add("show");
  setTimeout(() => badge.classList.remove("show"), 1200);
}

const reduceMotion = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

// Zeile bzw. Abschnitt sanft auf- oder zuklappen (Höhe und Deckkraft)
function slide(node, show) {
  if (show == !node.hidden) return;
  if (reduceMotion()) {
    node.hidden = !show;
    return;
  }
  node.getAnimations().forEach(a => a.cancel());
  node.hidden = false;
  const h = node.getBoundingClientRect().height;
  const frames = [{ height: "0px", opacity: 0, paddingBlock: "0px" }, { height: `${h}px`, opacity: 1 }];
  const anim = node.animate(show ? frames : frames.reverse(), { duration: 220, easing: "ease-out" });
  node.style.overflow = "hidden";
  anim.onfinish = () => {
    node.style.overflow = "";
    if (!show) node.hidden = true;
  };
}

let settings = {};
// Wert speichern und den Stand zurückgeben, den die Erweiterung wirklich hat:
// setSetting liefert den gelesenen Wert (eine gesperrte Vorgabe bleibt, wie sie war);
// bei einem Fehler bleibt der bisherige Wert stehen. ok = genau der gewünschte Wert gilt
async function applySetting(store, call, key, value) {
  let result;
  try {
    result = await call(key, value);
  } catch (error) {
    return { ok: false, value: store[key], error };
  }
  const shown = result === undefined ? value : result;
  store[key] = shown;
  return { ok: shown === value, value: shown };
}

// Bedienteile je Schlüssel, damit eine offene Seite beim Zurückkehren neu liest
const controls = {};
function showValue(control, value) {
  if (control.type == "checkbox") control.checked = !!value;
  else if (control.tagName == "SELECT") {
    control.value = String(value);
    if (control.selectedIndex < 0) control.selectedIndex = 0;
  } else if (control.tagName == "INPUT") control.value = value ?? "";
  // (nur bei einer Änderung setzen, sonst spränge die Schreibmarke ans Ende)
  else if (control.tagName == "TEXTAREA" && control.value !== (value ?? "")) control.value = value ?? "";
}
// Speichern einer Zeile: Schalter und Auswahlen zeigen danach den gespeicherten Stand (gesperrte
// Vorgabe, Fehler). Textfelder (Adresse) fasst das Speichern nie an: die Erweiterung liefert den
// bereinigten Wert, der nie gleich dem Getippten ist, und man tippt womöglich gerade weiter;
// ohne Fehler gilt das als gespeichert, settings bekommt den gelieferten Wert
let saveStarts = 0; // begonnene Speichervorgänge (syncFromStore)
function saveRow(row, badge, getControl) {
  const textField = row.type == "url";
  return async value => {
    saveStarts++;
    const res = await applySetting(settings, (k, v) => api.setSetting(k, v), row.key, value);
    const control = getControl();
    if (control && !res.ok && !textField) showValue(control, res.value);
    if (res.error) throw res.error;
    if (res.ok || textField) flash(badge);
    updateDependent();
  };
}

// Adressfeld (fünfter Bereich): speichert nach einer Tipp-Pause von 0,8 s, ohne das Feld zu ändern
function urlField(row, id, save) {
  const input = el("input", { id, type: "url", value: settings[row.key] || "", placeholder: row.placeholder || "", spellcheck: false, class: "place" });
  const status = el("span", { class: "hint status" });
  let timer = null;
  let offen = false; // getippt, noch nicht gespeichert
  const speichern = async () => {
    clearTimeout(timer);
    if (!offen) return;
    offen = false;
    try {
      await save(input.value.trim());
      status.textContent = "";
    } catch {
      status.textContent = t("Not a valid web address");
    }
  };
  input.addEventListener("input", () => {
    offen = true;
    clearTimeout(timer);
    timer = setTimeout(speichern, 800);
  });
  // Verlassen des Felds und Schließen der Seite (⌘W, Fenster zu, Beenden) speichern sofort,
  // sonst ginge eine Adresse verloren, die kürzer als die Tipp-Pause vorher getippt wurde
  input.addEventListener("change", speichern);
  window.addEventListener("pagehide", speichern);
  return { input, status };
}

// Fokus kehrt zurück (z. B. von einer zweiten offenen Seite): Schalter und Auswahlen neu lesen.
// Beginnt währenddessen ein Speichern (Klick auf einen Schalter der Seite im Hintergrund), ist
// der gelesene Stand veraltet und wird verworfen
async function syncFromStore() {
  const seen = saveStarts;
  let fresh;
  try {
    fresh = await api.getSettings();
  } catch {
    return;
  }
  if (seen != saveStarts) return;
  for (const [key, control] of Object.entries(controls)) {
    if (!(key in fresh) || !control.isConnected) continue;
    // Textfeld („Own keywords“): auch mit Fokus neu lesen, sonst überschriebe die nächste Eingabe, was eine zweite
    // Seite inzwischen ergänzt hat; nur nicht, solange Getipptes noch nicht gespeichert ist
    if (control.tagName == "TEXTAREA" ? control.value !== (settings[key] ?? "") : document.activeElement == control) continue;
    settings[key] = fresh[key];
    control.disabled = !!fresh.locked?.[key];
    showValue(control, fresh[key]);
  }
  settings.locked = fresh.locked;
  updateDependent(false);
}
window.addEventListener("focus", syncFromStore);

// Zeilen mit showIf: sichtbar nur, wenn die Option davor passt
const dependent = [];
function updateDependent(animate = true) {
  for (const { row, node } of dependent) {
    const [key, ...values] = row.showIf;
    const show = values.includes(settings[key]);
    if (animate) slide(node, show);
    else node.hidden = !show;
  }
}

// Auswahl in der Vorschlagsliste per Pfeiltasten: -1 = keine; ohne Umlauf, am Rand bleibt sie stehen
function nextSuggestion(current, delta, count) {
  if (!count) return -1;
  if (current < 0) return delta > 0 ? 0 : count - 1;
  return Math.max(0, Math.min(count - 1, current + delta));
}

// Vorschläge beim Tippen des Orts (wie in der Begrüßung)
function placeSuggestions(input, onPick) {
  const list = el("div", { class: "suggest", role: "listbox", hidden: true });
  let timer = null, seq = 0, active = -1;
  const mark = index => {
    active = index;
    [...list.children].forEach((b, i) => {
      b.setAttribute("aria-selected", String(i == index));
      if (i == index) b.scrollIntoView({ block: "nearest" });
    });
    if (index >= 0) input.setAttribute("aria-activedescendant", list.children[index].id);
    else input.removeAttribute("aria-activedescendant");
  };
  input.addEventListener("input", () => {
    clearTimeout(timer);
    seq++; // Treffer einer laufenden Suche gelten nicht mehr
    const text = input.value.trim();
    if (text.length < 2) {
      list.hidden = true;
      return;
    }
    timer = setTimeout(async () => {
      const mine = ++seq;
      let hits = [];
      try {
        hits = await api.searchPlaces(text);
      } catch {}
      if (mine != seq) return;
      list.replaceChildren(...hits.map((p, i) => {
        const b = el("button", { type: "button", role: "option", id: `place-hit-${i}`, tabIndex: -1, textContent: p.label });
        b.addEventListener("mousedown", e => e.preventDefault());
        b.addEventListener("click", () => {
          seq++;
          list.hidden = true;
          input.value = p.label;
          onPick(p);
        });
        return b;
      }));
      list.hidden = !hits.length;
      mark(-1);
    }, 250);
  });
  input.addEventListener("blur", () => setTimeout(() => (list.hidden = true), 150));
  input.addEventListener("keydown", e => {
    if (list.hidden || !list.children.length) return;
    if (e.key == "ArrowDown" || e.key == "ArrowUp") {
      e.preventDefault();
      mark(nextSuggestion(active, e.key == "ArrowDown" ? 1 : -1, list.children.length));
    } else if (e.key == "Enter") {
      // gewählter Vorschlag, sonst der erste
      e.preventDefault();
      e.stopImmediatePropagation();
      list.children[Math.max(active, 0)].click();
    } else if (e.key == "Escape") {
      // schließt nur die Liste, das Feld bleibt
      e.stopImmediatePropagation();
      list.hidden = true;
      mark(-1);
    }
  });
  return list;
}

function updateRow(pending) {
  const button = el("button", { type: "button", class: "accent", textContent: t("Install Now") });
  button.addEventListener("click", async () => {
    button.disabled = true;
    await api.installUpdateNow();
  });
  const text = el("span", { class: "text" },
    el("span", { class: "label", textContent: t("halo.spaces {version} is available").replace("{version}", pending.version) }),
    el("span", { class: "hint", textContent: pending.auto
      ? t("Or it installs on the next start. Thunderbird briefly shows its own look while updating.")
      : t("Automatic updates are off.") }));
  return el("section", { class: "update", id: "s-update" }, el("div", { class: "row" }, text, button));
}

// Update erst gefunden, nachdem die Seite schon offen war (der rote Punkt
// erscheint sofort): die Zeile nachträglich ganz oben einsetzen
async function watchUpdate() {
  if (document.getElementById("s-update")) {
    return;
  }
  const pending = await api.getPendingUpdate().catch(() => null);
  const main = document.getElementById("settings");
  if (pending && main?.firstChild && !document.getElementById("s-update")) {
    main.prepend(updateRow(pending));
  }
}

async function render() {
  settings = await api.getSettings();
  const { lang, table } = await api.getTranslations();
  TABLE = table;
  document.documentElement.lang = lang;
  document.title = t("halo.spaces Settings");
  const main = document.getElementById("settings");
  main.replaceChildren();
  dependent.length = 0;
  for (const k of Object.keys(controls)) delete controls[k];
  // eingebettet als Kategorie in Thunderbirds Einstellungen: wie die übrigen
  // Kategorien – jeder Abschnitt mit großer Überschrift über seiner Karte
  // (wie „General“, „Language & Fonts“ …), links mit festem Abstand
  const inPrefs = new URLSearchParams(location.search).get("in") == "prefs";
  document.documentElement.classList.toggle("in-prefs", inPrefs);
  // Update liegt bereit: ganz oben eine Zeile mit „Install Now“
  const pending = await api.getPendingUpdate();
  if (pending) {
    main.append(updateRow(pending));
  }
  for (const [title, rows, opts = {}] of SECTIONS(t, settings.mac)) {
    const section = el("section");
    for (const row of rows) {
      if ((row.mac && !settings.mac) || (row.notMac && settings.mac) || (row.needs && !settings[row.needs])) continue;
      const id = `s-${row.key}`;
      const badge = savedBadge();
      const label = el("span", { class: "label", textContent: row.label });
      const text = el("label", { class: "text", htmlFor: id }, label, badge, el("span", { class: "hint", textContent: row.hint || "" }));
      // Einzelheiten erst auf Nachfrage: ⓘ als Knopf mit Tooltip; bei Tastaturfokus steht der Text als zweite graue Zeile da
      if (row.info) {
        label.after(el("button", { type: "button", class: "info", title: row.info, "aria-label": row.info, textContent: "ⓘ" }));
        text.append(el("span", { class: "hint info-text", textContent: row.info }));
      }
      let control;
      const save = saveRow(row, badge, () => control);
      if (row.type == "select") {
        // feste Auswahl (options) oder Liste von der Erweiterung (choices: [{ value, label }])
        const list = row.choices ? settings[row.choices] || [] : row.options.map(o => ({ value: o,
          label: row.labels?.[o] ?? (row.unit ? `${o} ${row.unit}` : String(o)) }));
        control = el("select", { id }, ...list.map(o => el("option", { value: String(o.value), textContent: o.label })));
        if (row.choices && !list.length) {
          control.append(el("option", { value: "", textContent: t("No add-on with its own space installed"), disabled: true }));
        }
        control.value = String(settings[row.key]);
        if (control.selectedIndex < 0) control.selectedIndex = 0;
        // fünfter Platz: Bereich einer Erweiterung nur wählbar, wenn eine installiert ist
        if (row.key == "fifthSpace" && !(settings.fifthSpaceAddons || []).length) {
          const opt = control.querySelector('option[value="addon"]');
          if (opt) {
            opt.disabled = true;
            opt.textContent += ` (${t("none installed")})`;
          }
        }
        const numeric = typeof (row.options || [])[0] == "number";
        control.addEventListener("change", () => save(numeric ? Number(control.value) : control.value).catch(() => {}));
      } else if (row.type == "place") {
        // Ort fürs Wetter wie in den Systemeinstellungen: Auswahlmenü mit
        // „➤ Current Location“, den zuletzt gewählten Orten und „Choose City…“
        // (öffnet die Suche mit Vorschlägen; Esc kehrt zum vorigen Ort zurück);
        // darunter immer der Zustand mit Punkt (grün: Wetter, orange: Hinweis)
        const menu = el("select", { id, class: "place-menu" });
        const input = el("input", { type: "text", placeholder: row.placeholder || "", spellcheck: false, class: "place", hidden: true });
        const dot = el("span", { class: "dot" });
        const statusText = el("span");
        const link = el("button", { type: "button", class: "link", textContent: t("Open System Settings…"), hidden: true });
        link.addEventListener("click", () => api.openLocationSettings());
        // Standort nicht zu bekommen (nicht abgelehnt): gleich zur Stadtwahl
        const chooseLink = el("button", { type: "button", class: "link", textContent: t("Choose City…"), hidden: true });
        chooseLink.addEventListener("click", () => {
          menu.value = "choose";
          menu.dispatchEvent(new Event("change"));
        });
        const status = el("span", { class: "hint status" }, dot, statusText, link, chooseLink);
        const paint = s => {
          statusText.textContent = s.weatherStatus || "";
          status.dataset.tone = s.weatherTone || "";
          status.hidden = !s.weatherStatus;
          const current = !s.weatherPlace;
          chooseLink.hidden = !(current && s.weatherCode == "unavailable");
          link.hidden = !s.weatherLink || !chooseLink.hidden;
        };
        const fill = s => {
          const place = s.weatherPlace || "";
          const recent = (s.weatherRecent || []).slice();
          if (place && !recent.some(p => p.label == place)) recent.unshift({ label: place });
          menu.replaceChildren(el("option", { value: "current", textContent: `➤ ${t("Current Location")}` }),
            ...recent.map((p, i) => el("option", { value: `r${i}`, textContent: p.label })),
            el("option", { value: "", textContent: "──────────", disabled: true }),
            el("option", { value: "choose", textContent: t("Choose City…") }));
          menu.__recent = recent;
          menu.value = place ? `r${recent.findIndex(p => p.label == place)}` : "current";
          menu.__last = menu.value;
        };
        const refresh = async () => {
          const s = await api.getSettings();
          Object.assign(settings, { weatherPlace: s.weatherPlace, weatherRecent: s.weatherRecent });
          fill(s);
          paint(s);
          return s;
        };
        fill(settings);
        paint(settings);
        const closeSearch = () => {
          input.hidden = true;
          input.value = "";
          menu.hidden = false;
        };
        const list = placeSuggestions(input, async p => {
          closeSearch();
          await api.choosePlace(p);
          flash(badge);
          refresh();
        });
        menu.addEventListener("change", async () => {
          const value = menu.value;
          if (value == "choose") {
            menu.hidden = true;
            input.hidden = false;
            input.focus();
            return;
          }
          menu.__last = value;
          if (value == "current") {
            await save("");
          } else {
            const p = menu.__recent[Number(value.slice(1))];
            if (p?.lat != null) {
              await api.choosePlace(p);
              flash(badge);
            }
          }
          refresh();
        });
        input.addEventListener("keydown", e => {
          if (e.key == "Escape") {
            closeSearch();
            menu.value = menu.__last;
          }
        });
        input.addEventListener("blur", () => setTimeout(() => {
          if (!input.hidden && document.activeElement != input) {
            closeSearch();
            menu.value = menu.__last;
          }
        }, 200));
        // „Locating…“: Ergebnis nachholen, sobald es da ist
        setInterval(() => {
          if (!status.hidden && !status.dataset.tone && settings.weather) refresh();
        }, 2000);
        text.append(status);
        control = el("span", { class: "place-box" }, menu, input, list);
      } else if (row.type == "url") {
        const { input, status } = urlField(row, id, save);
        text.append(status);
        control = input;
      } else if (row.type == "textarea") {
        const area = el("textarea", { id, value: settings[row.key], placeholder: row.placeholder, spellcheck: false });
        // jede Eingabe sofort an die Erweiterung: werden die Einstellungen gleich nach dem Tippen geschlossen,
        // kommt beim Schließen der Seite kein Aufruf mehr an, die letzte Eingabe ginge verloren. Nur der Hinweis
        // „saved“ wartet auf eine Tipp-Pause (der Kalender zeichnet seinerseits erst nach einer Pause neu)
        let timer = null;
        area.addEventListener("input", () => {
          const value = area.value;
          let ok = null; // noch nicht entschieden
          const saved = api.setSetting(row.key, value).then(() => {
            settings[row.key] = value;
            ok = true;
          }, () => (ok = false));
          clearTimeout(timer);
          timer = setTimeout(() => {
            const show = () => ok && flash(badge);
            if (ok === null) {
              saved.then(show);
            } else {
              show();
            }
            updateDependent();
          }, 500);
        });
        const node = el("div", { class: "row block", id: `row-${row.key}` }, text, area);
        area.addEventListener("input", () => saveStarts++); // (syncFromStore: ein vorher gelesener Stand ist veraltet)
        area.disabled = !!settings.locked?.[row.key]; // (Richtlinie)
        controls[row.key] = area;
        section.append(node);
        if (row.showIf) dependent.push({ row, node });
        continue;
      } else if (row.type == "action") {
        // einmalige Handlung (z. B. Reihenfolge zurücksetzen): Knopf, kein gespeicherter Wert
        control = el("button", { id, type: "button", textContent: row.button });
        control.addEventListener("click", async () => {
          await api.setSetting(row.key, true);
          flash(badge);
        });
      } else {
        control = el("input", { id, type: "checkbox", class: "switch", checked: !!settings[row.key], role: "switch" });
        control.addEventListener("change", () => save(control.checked).catch(() => {}));
      }
      // gesperrte Einstellung (Richtlinie): ausgegraut
      if (settings.locked?.[row.key] && control.tagName != "SPAN") control.disabled = true;
      if (row.type != "place" && row.type != "action") controls[row.key] = control;
      const node = el("div", { class: "row", id: `row-${row.key}` }, text, control);
      section.append(node);
      if (row.showIf) dependent.push({ row, node });
    }
    // Abschnitt ohne sichtbare Zeile nicht als leere Überschrift zeigen (GitHub #58)
    if (!section.children.length) continue;
    if (opts.collapsed) {
      // eingeklappt: Überschrift als Knopf mit Pfeil
      const head = el("button", { type: "button", class: "disclosure", "aria-expanded": "false" }, title);
      section.hidden = true;
      head.addEventListener("click", () => {
        const open = head.getAttribute("aria-expanded") != "true";
        head.setAttribute("aria-expanded", String(open));
        slide(section, open);
      });
      main.append(el("h2", {}, head), section);
    } else {
      main.append(el("h2", { textContent: title }), section);
    }
  }
  // ganz unten: „Danke sagen“, grauer Knopf mit Tasse und Dampf (coffee-button.js);
  // Erinnerung fällig: Dampf läuft (Thanks in implementation.js)
  const thanks = coffeeButton(el("button", { type: "button", id: "s-thanks", class: settings.thanksDue ? "thanks due" : "thanks" }),
    t("Say Thanks"), "../about/coffee.svg");
  // Klick öffnet unter dem Knopf eine Sprechblase mit PayPal und Buy Me a
  // Coffee (Entscheidung des Maintainers 24.11.2026, Variante A), die Spitze
  // zeigt auf den Knopf; zu mit Klick daneben, Escape oder erneutem Klick.
  // Erst der Klick auf einen Anbieter erledigt die Erinnerung
  const pop = el("div", { class: "thanks-pop", id: "thanks-pop", role: "dialog", "aria-label": t("Say Thanks") }, thanksPayButtons("../about/"));
  pop.inert = true;
  thanks.setAttribute("aria-expanded", "false");
  thanks.setAttribute("aria-controls", "thanks-pop");
  const setPop = show => {
    if (show) {
      // Spitze über die Mitte des Knopfs, Blase knapp darunter
      const box = wrap.getBoundingClientRect(), b = thanks.getBoundingClientRect();
      pop.style.top = `${Math.round(b.bottom - box.top + 11)}px`;
      pop.style.setProperty("--mt-arrow-x", `${Math.round(b.left + b.width / 2 - (box.right - 6 - pop.offsetWidth))}px`);
    }
    wrap.classList.toggle("open", show);
    pop.inert = !show;
    thanks.setAttribute("aria-expanded", String(show));
  };
  thanks.addEventListener("click", () => setPop(!wrap.classList.contains("open")));
  for (const pay of pop.querySelectorAll(".pay-btn")) {
    pay.addEventListener("click", () => {
      thanks.classList.remove("due");
      api.sayThanks(pay.dataset.provider);
      setPop(false);
    });
  }
  document.addEventListener("pointerdown", event => {
    if (wrap.classList.contains("open") && !pop.contains(event.target) && !thanks.contains(event.target)) {
      setPop(false);
    }
  });
  document.addEventListener("keydown", event => {
    if (event.key == "Escape" && wrap.classList.contains("open")) {
      event.preventDefault();
      setPop(false);
      thanks.focus();
    }
  });
  const thanksText = el("div", { class: "text" },
    el("span", { class: "label", textContent: t("Do you like halo.spaces?") }),
    // je Satz eine Zeile: sonst bricht der Text je nach Fensterbreite irgendwo
    // um (Deutsch schon bei 640 px, „Weitermachen.“ allein in Zeile zwei)
    el("span", { class: "hint sentences" }, ...t("halo.spaces is free and made in spare time. A coffee helps keep it going.")
      .split(/(?<=[.!?])\s+/).map(text => el("span", { textContent: text }))));
  const wrap = el("div", { class: "support-wrap" },
    el("section", { class: "support" }, el("div", { class: "row", id: "row-thanks" }, thanksText, thanks)), pop);
  main.append(el("h2", { textContent: t("Support halo.spaces") }), wrap);
  updateDependent(false);
}

// Treffer aus der Suche der Einstellungen (#s-<key>, beim wiederholten „Show“ derselben
// Option #s-<key>~): Option zeigen und kurz hervorheben
function showFound() {
  const row = document.getElementById(`row-${location.hash.slice(3).replace(/~$/, "")}`);
  if (!location.hash.startsWith("#s-") || !row) return;
  // eingeklappter Abschnitt bzw. ausgeblendete Zeile: aufklappen
  const section = row.closest("section");
  if (section?.hidden) {
    section.hidden = false;
    section.previousElementSibling?.querySelector(".disclosure")?.setAttribute("aria-expanded", "true");
  }
  row.hidden = false;
  row.scrollIntoView({ block: "center" });
  row.classList.remove("found");
  row.offsetWidth; // Hervorhebung neu starten
  row.classList.add("found");
  keepCentered(row);
}

// Beim ersten „Show“ legt halo.spaces die Seite gerade erst an; ihre Höhe kann
// nach dem Sprung ankommen (Linux) – die Zeile stand dann halb über dem oberen
// Rand. Ändert sich die Höhe kurz danach, die Zeile erneut mittig zeigen, bis
// der Nutzer selbst scrollt oder klickt
let stopCentering = null;
function keepCentered(row) {
  stopCentering?.();
  const recenter = () => {
    const box = row.getBoundingClientRect();
    if (box.top < 0 || box.bottom > window.innerHeight) {
      row.scrollIntoView({ block: "center" });
    }
  };
  const user = ["wheel", "keydown", "pointerdown", "touchstart"];
  const timer = setTimeout(() => stopCentering?.(), 2000);
  stopCentering = () => {
    clearTimeout(timer);
    window.removeEventListener("resize", recenter);
    user.forEach(type => window.removeEventListener(type, stopCentering, true));
    stopCentering = null;
  };
  window.addEventListener("resize", recenter);
  user.forEach(type => window.addEventListener(type, stopCentering, true));
}
window.addEventListener("hashchange", showFound);

render().then(showFound).then(() => setInterval(watchUpdate, 2000));
