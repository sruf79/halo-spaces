/* halo.spaces – Aufgaben: Ansicht und Listen (Teil der Experiment-API mailCards).
 *
 * Lädt implementation.js an der alten Stelle in dieselbe Umgebung (gemeinsamer
 * globaler Bereich der Experiment-API): Ansicht Liste/Tabelle (taskView,
 * applyTaskView), Listen und Archiv (TASK_LISTS, taskListFilter, hookTaskLists)
 * stehen danach dort direkt zur Verfügung. Zur Ladezeit nur Namen nutzen, die
 * vorher schon da sind; Namen aus implementation.js (tr, log …) erst zur Laufzeit.
 * Eintrag „implementation.js in kleinere Teile zerlegen“, Schritt 2.
 */

"use strict";

// Aufgaben-Ansicht wie die Mailliste wählbar: „Liste“ (Standard) mit den
// Details rechts neben der Liste und nur Erledigt/Titel/Fälligkeit, „Tabelle“
// wie bisher mit allen Spalten und den Details darunter. In schmalen Fenstern
// rutschen die Details auch in der Liste wieder unter die Liste.
const TASK_VIEW_PREF = "extensions.mailcards.taskView";
const TASK_COLUMNS_PREF = "extensions.mailcards.taskTableColumns";
const TASK_DETAILS_WIDTH_PREF = "extensions.mailcards.taskDetailsWidth";
const TASK_LIST_COLUMNS = ["completed", "title", "dueDate"];
const TASK_SIDE_MIN = 760; // höchstens: Liste 360 + Details 360 + Teiler/Luft
// Kartenliste der Aufgaben wie die Mailliste: nie schmaler als ihre Karten, nie breiter als nötig
const TASK_LIST_MIN = 360;
const TASK_LIST_MAX = 640;

// „board“: Kanban-Ansicht – Karten in Spalten nach Fortschritt (0 %, 1–99 %,
// 100 %), ohne Detailspalte (Details über das eigene Fenster); Entscheidung des
// Maintainers vom 9.11.2026
// Die Tabellenansicht ist gestrichen: ein gespeichertes „table“ gilt als
// Kartenansicht und wird dabei einmal gelöscht (intern bleibt applyTaskView mit
// „table“ für den Weg beim Abschalten, der Thunderbirds eigene Ansicht zurückholt)
function taskView() {
  const v = Services.prefs.getCharPref(TASK_VIEW_PREF, "list");
  if (v == "table") {
    Services.prefs.clearUserPref(TASK_VIEW_PREF);
  }
  return v == "board" ? v : "list";
}

function applyTaskView(win, mode = taskView()) {
  const doc = win.document;
  const tree = doc.getElementById("calendar-task-tree");
  const splitter = doc.getElementById("calendar-task-view-splitter");
  const details = doc.getElementById("calendar-task-details-container");
  const box = tree?.parentElement;
  if (!tree || !splitter || !details || !box) {
    return;
  }
  const root = doc.documentElement;
  // (die Kanban-Ansicht zeigt dieselben Karten wie die Kartenansicht)
  const board = mode == "board";
  const list = mode == "list" || board;
  // Spalten: in der Liste nur Erledigt, Titel, Fälligkeit; die Auswahl der
  // Tabelle wird gemerkt und beim Zurückschalten wiederhergestellt
  const cols = [...tree.querySelectorAll("treecol[itemproperty]")];
  const key = c => c.getAttribute("itemproperty");
  if (cols.length) {
    const state = tree.dataset.mcCols || "table";
    if (list && state != "list") {
      const shown = cols.filter(c => !c.hidden).map(key);
      // nach einem Neustart zeigt die Liste schon die Listenspalten (Thunderbird
      // merkt sich die sichtbaren Spalten) – dann die gemerkte Tabelle behalten
      if (!shown.every(k => TASK_LIST_COLUMNS.includes(k)) || !Services.prefs.prefHasUserValue(TASK_COLUMNS_PREF)) {
        Services.prefs.setCharPref(TASK_COLUMNS_PREF, JSON.stringify(shown));
      }
      for (const c of cols) {
        c.hidden = !TASK_LIST_COLUMNS.includes(key(c));
      }
    } else if (!list && state == "list") {
      let shown = null;
      try {
        shown = JSON.parse(Services.prefs.getCharPref(TASK_COLUMNS_PREF, "null"));
      } catch {} // gewollt: gespeicherte Spalten unlesbar, Standardspalten
      if (Array.isArray(shown) && shown.length) {
        for (const c of cols) {
          c.hidden = !shown.includes(key(c));
        }
      }
    }
    tree.dataset.mcCols = list ? "list" : "table";
  }
  root.toggleAttribute("mc-task-list", list);
  root.toggleAttribute("mc-task-board", board);
  // ausgeblendeter Bereich (z. B. gerade in der Mail) hat keine Breite: dann
  // nichts umstellen – sonst stand nach dem Wechsel zuerst nur die Liste da und
  // die Details kamen erst mit dem nächsten Nachmessen
  const boxWidth = box.getBoundingClientRect().width;
  if (!boxWidth) {
    return;
  }
  // (Details neben der Liste, solange Liste und ihre Knopfzeile hineinpassen –
  // sonst hält die Mindestbreite des Fensters das ohnehin fest)
  const detailsMin = parseFloat(root.style.getPropertyValue("--mc-task-details-min")) || 360;
  const side = list && !board && boxWidth >= Math.min(TASK_SIDE_MIN, 280 + detailsMin + 10);
  if (side == root.hasAttribute("mc-task-side")) {
    return;
  }
  root.toggleAttribute("mc-task-side", side);
  if (side) {
    details.dataset.mcHeight = details.style.height || "";
    details.style.removeProperty("height");
    details.style.width = Services.prefs.getIntPref(TASK_DETAILS_WIDTH_PREF, 380) + "px";
    splitter.setAttribute("orient", "horizontal");
  } else {
    details.style.removeProperty("width");
    if (details.dataset.mcHeight != null) {
      details.style.height = details.dataset.mcHeight || "50%";
      delete details.dataset.mcHeight;
    }
    splitter.setAttribute("orient", "vertical");
  }
}

function setTaskView(win, key) {
  Services.prefs.setCharPref(TASK_VIEW_PREF, key);
  applyTaskView(win);
}

// eigene Liste gewählt: in der Kanban-Ansicht mit, sonst ohne Erledigte
function syncTaskListFilter(win) {
  const tree = win.document.getElementById("calendar-task-tree");
  const value = String(tree?.getAttribute("filterValue") || "");
  const name = taskListFilter(taskListKey(), taskView() == "board");
  if (value.startsWith("mcTasks-") && value != name && typeof win.taskViewUpdate == "function") {
    win.taskViewUpdate(name);
  }
}

// Aufgaben: Ansichten oben in der Seitenleiste wie in der Erinnerungen-App
// (Heute, Geplant, Alle, Wichtig, In Arbeit, Erledigt, je mit Anzahl) statt
// Filterknopf; darunter „Task Lists“ nur mit Kalendern, die Aufgaben können,
// kein Minimonat. Jede Ansicht ist ein eigener Filter in Thunderbirds
// calFilter (taskViewUpdate) – Liste, Suche und Auswahl bleiben Thunderbirds.
const TASK_LIST_PREF = "extensions.mailcards.taskList";
const TASK_LISTS = [
  // [Schlüssel, Text, Status, Fälligkeit, Zusatzbedingung]
  // Reihenfolge: offen → angefangen → erledigt, „Wichtig“ als Merkmal zuletzt;
  // „Open“ (Schlüssel all aus Kompatibilität) zeigt alle offenen Aufgaben
  ["today", "Today", "open", "upToToday"],
  ["scheduled", "Scheduled", "open", "dated"],
  ["all", "Open|tasks", "open", "any"],
  // (In Arbeit nach Zustand: auch IN-PROCESS ohne Prozentwert – Thunderbirds
  // eigener Filter kennt nur „mehr als 0 %“)
  ["progress", "In Progress", "open", "any", item => taskStage(item) == 1],
  // (Erledigte samt Abgesagten: Thunderbirds Filter kennt dafür keine Stufe)
  ["completed", "Completed", "closed", "any", item => taskShownStage(item) == 2],
  ["important", "Important", "open", "any", item => item.priority >= 1 && item.priority <= 4],
  // archivierte Aufgaben (offen wie erledigt) – nur hier, in keiner anderen Ansicht
  ["archived", "Archived", "any", "any"],
];

// Aufgaben archivieren wie Mails: ein Merkmal im Eintrag selbst (eigene
// X-Eigenschaft im iCalendar) – kein Löschen, keine Kategorie; so reist es über
// CalDAV mit, andere Programme lassen es stehen und zeigen die Aufgabe weiter
const TASK_ARCHIVED_PROP = "X-HALO-ARCHIVED";
function isTaskArchived(item) {
  try {
    return !!item?.isTodo?.() && String(item.getProperty(TASK_ARCHIVED_PROP) ?? "") == "1";
  } catch {
    return false;
  }
}
// zeigt die Ansicht key eine (nicht) archivierte Aufgabe?
const taskInList = (key, archived) => (key == "archived") == !!archived;
// Aktion für die Auswahl: alle archiviert → zurückholen, sonst archivieren
function archiveAction(flags) {
  if (!flags?.length) {
    return null;
  }
  return flags.every(Boolean) ? "unarchive" : "archive";
}
// Kanban-Ansicht: dieselbe Liste samt Erledigten (sonst bliebe die Spalte
// „Completed“ leer), als eigener Filter „mcTasks-<key>-board“
const taskListFilter = (key, board = false) => `mcTasks-${key}${board ? "-board" : ""}`;
const isTaskListFilter = (value, key) => value == taskListFilter(key) || value == taskListFilter(key, true);

// Rückfrage „Delete“ einer Liste im Bereich Aufgaben: eine Liste ist ein
// Kalender, darum nennt sie dessen Termine mit. modes = Thunderbirds
// capabilities.removeModes; kind wie dort: "delete" (nur Löschen), "both"
// (Abmelden oder Löschen), "unsubscribe" (nur Abmelden), null = nicht möglich
function listDeleteText(modes, name, events = 0) { // events: -1 = ließen sich nicht zählen
  const has = new Set(modes?.length ? modes : ["unsubscribe"]);
  const kind = has.has("delete") ? (has.has("unsubscribe") ? "both" : "delete") : (has.has("unsubscribe") ? "unsubscribe" : null);
  if (!kind) {
    return { kind, text: "" };
  }
  const main = {
    delete: "Do you want to permanently delete the list “{name}” and all its tasks?",
    both: "Do you want to remove the list “{name}”? Unsubscribing removes it from Thunderbird only, deleting also permanently deletes its tasks.",
    unsubscribe: "Do you want to unsubscribe from the list “{name}”?",
  }[kind];
  const lines = [tr(main, { name })];
  if (events > 0) {
    const gone = kind == "unsubscribe";
    lines.push(events == 1
      ? tr(gone ? "The calendar also has one event. It will disappear from the calendar too." : "The calendar also has one event. Deleting the list deletes it too.")
      : tr(gone ? "The calendar also has {count} events. They will disappear from the calendar too." : "The calendar also has {count} events. Deleting the list deletes them too.",
        { count: events.toLocaleString(Services.locale.appLocaleAsBCP47) }));
  }
  if (events < 0) {
    lines.push(tr(kind == "unsubscribe" ? "The calendar may also have events. They will disappear from the calendar too."
      : "The calendar may also have events. Deleting the list deletes them too."));
  }
  return { kind, text: lines.join("\n\n") };
}

// Zahl der Termine (Serien einmal) in einem lokalen Kalender, direkt aus Thunderbirds Datenbank. Dessen getItems()
// (CalStorageItemModel) schluckt Lesefehler, die Zahl wäre dann zu klein; hier scheitert sie. Liest nur und zählt
// auch in ausgeschalteten Kalendern
function localEventCount(calendar) {
  return new Promise((resolve, reject) => {
    const statement = (calendar.wrappedJSObject || calendar).db.createAsyncStatement(
      "SELECT COUNT(*) FROM cal_events WHERE cal_id = ?1 AND recurrence_id IS NULL");
    try {
      let count = null;
      statement.bindByIndex(0, calendar.id);
      statement.executeAsync({
        handleResult: result => {
          count = result.getNextRow().getResultByIndex(0);
        },
        handleError: e => log("delete list count", e.message),
        handleCompletion: reason => {
          if (reason == Ci.mozIStorageStatementCallback.REASON_FINISHED && count !== null) {
            resolve(count);
          } else {
            reject(new Error("calendar database not readable"));
          }
        },
      });
    } finally {
      statement.finalize();
    }
  });
}

function taskListKey() {
  const key = Services.prefs.getCharPref(TASK_LIST_PREF, "all");
  return TASK_LISTS.some(([k]) => k == key) ? key : "all";
}

function defineTaskLists(win) {
  if (typeof win.calFilter != "function" || typeof win.calFilterProperties != "function") {
    return false;
  }
  const filter = new win.calFilter();
  for (const [key, , status, due, extra] of TASK_LISTS) {
   for (const board of [false, true]) {
    const props = new win.calFilterProperties();
    props.start = props.FILTER_DATE_ALL;
    props.end = props.FILTER_DATE_ALL;
    props.occurrences = props.FILTER_OCCURRENCES_PAST_AND_NEXT;
    props.status = {
      open: props.FILTER_STATUS_INCOMPLETE | props.FILTER_STATUS_IN_PROGRESS,
      progress: props.FILTER_STATUS_IN_PROGRESS,
      done: props.FILTER_STATUS_COMPLETED_TODAY | props.FILTER_STATUS_COMPLETED_BEFORE,
      // (alle Stufen samt Abgesagten; die Zusatzbedingung wählt aus)
      closed: props.FILTER_STATUS_INCOMPLETE | props.FILTER_STATUS_IN_PROGRESS | props.FILTER_STATUS_COMPLETED_TODAY |
        props.FILTER_STATUS_COMPLETED_BEFORE | props.FILTER_STATUS_CANCELLED,
    }[status] ?? null;
    // (Kanban: Erledigte und Abgesagte für die Spalte „Completed“; nicht in „In Progress“)
    if (board && status == "open" && key != "progress") {
      props.status |= props.FILTER_STATUS_COMPLETED_TODAY | props.FILTER_STATUS_COMPLETED_BEFORE | props.FILTER_STATUS_CANCELLED;
    }
    props.due = {
      upToToday: props.FILTER_DUE_PAST | props.FILTER_DUE_TODAY,
      dated: props.FILTER_DUE_PAST | props.FILTER_DUE_TODAY | props.FILTER_DUE_FUTURE,
      any: props.FILTER_DUE_ALL,
    }[due];
    const accept = (item, result) => result && taskInList(key, isTaskArchived(item)) && (!extra || extra(item));
    // (Kennung für den Riegel in hideArchivedTasks: nur diese Ansicht zeigt Archiviertes)
    accept.mcArchived = key == "archived";
    props.onfilter = accept;
    // die definierten Filter teilen sich alle calFilter (am Prototyp)
    filter.defineFilter(taskListFilter(key, board), props);
   }
  }
  return true;
}

function hookTaskLists(win, restorers) {
  const doc = win.document;
  const panel = doc.getElementById("calendar-panel");
  const tree = doc.getElementById("calendar-task-tree");
  if (!panel || !tree || doc.getElementById("mcTaskLists") || !defineTaskLists(win)) {
    return;
  }
  const { cal } = ChromeUtils.importESModule("resource:///modules/calendar/calUtils.sys.mjs");
  const X = "http://www.w3.org/1999/xhtml";
  const el = (tag, cls, text) => {
    const e = doc.createElementNS(X, tag);
    if (cls) {
      e.className = cls;
    }
    if (text != null) {
      e.textContent = text;
    }
    return e;
  };
  const box = el("div");
  box.id = "mcTaskLists";
  const list = el("ul", "mc-tl-list");
  list.setAttribute("role", "listbox");
  list.setAttribute("aria-label", tr("Tasks"));
  const rows = new Map();
  for (const [key, label] of TASK_LISTS) {
    const row = el("li", "mc-tl-row");
    row.dataset.list = key;
    row.setAttribute("role", "option");
    row.tabIndex = -1;
    const icon = el("span", `mc-tl-icon mc-tl-${key}`);
    row.append(icon, el("span", "mc-tl-name", tr(label)), el("span", "mc-tl-count", ""));
    row.addEventListener("click", () => select(key));
    rows.set(key, row);
    list.append(row);
  }
  list.addEventListener("keydown", event => {
    const keys = TASK_LISTS.map(([k]) => k);
    const i = keys.indexOf(taskListKey());
    const next = event.key == "ArrowDown" ? keys[Math.min(keys.length - 1, i + 1)] : event.key == "ArrowUp" ? keys[Math.max(0, i - 1)] : null;
    if (next) {
      event.preventDefault();
      select(next);
      rows.get(next).focus();
    }
  });
  list.tabIndex = 0;
  box.append(list);
  panel.prepend(box);

  const mark = () => {
    const key = taskListKey();
    for (const [k, row] of rows) {
      row.classList.toggle("selected", k == key);
      row.setAttribute("aria-selected", String(k == key));
    }
  };
  const apply = () => {
    const name = taskListFilter(taskListKey(), taskView() == "board");
    if (tree.getAttribute("filterValue") != name && typeof win.taskViewUpdate == "function") {
      win.taskViewUpdate(name);
    }
  };
  const select = key => {
    Services.prefs.setCharPref(TASK_LIST_PREF, key);
    mark();
    apply();
    win.setTimeout(() => enhancer?.updateListHeader(win), 0);
  };

  // Anzahlen: je Ansicht dieselben Filter über alle eingeblendeten Kalender
  let counting = 0, again = false;
  const count = async () => {
    if (counting) {
      again = true;
      return;
    }
    counting = 1;
    try {
      const composite = cal.view.getCompositeCalendar(win);
      for (const [key] of TASK_LISTS) {
        const f = new win.calFilter();
        f.itemType = Ci.calICalendar.ITEM_FILTER_TYPE_TODO;
        f.applyFilter(taskListFilter(key));
        let n = 0;
        for await (const chunk of cal.iterate.streamValues(f.getItems(composite))) {
          n += chunk.length;
        }
        rows.get(key).querySelector(".mc-tl-count").textContent = n ? n.toLocaleString(Services.locale.appLocaleAsBCP47) : "";
      }
    } catch (e) {
      log("task lists count", e);
    } finally {
      counting = 0;
    }
    if (again) {
      again = false;
      later();
    }
  };
  let timer = 0;
  const later = () => {
    if (win.closed) {
      return;
    }
    win.clearTimeout(timer);
    timer = win.setTimeout(count, 250);
  };
  const observer = {
    QueryInterface: ChromeUtils.generateQI(["calIObserver"]),
    onStartBatch() {},
    onEndBatch: later,
    onLoad: later,
    onAddItem: later,
    onModifyItem: later,
    onDeleteItem: later,
    onError() {},
    onPropertyChanged: later,
    onPropertyDeleting() {},
  };
  const composite = cal.view.getCompositeCalendar(win);
  composite.addObserver(observer);
  // Fenster zu: sofort abmelden (der Sammelkalender bleibt an den Kalendern angemeldet, siehe Kalendersuche)
  win.addEventListener("unload", () => {
    try {
      composite.removeObserver(observer);
    } catch {} // gewollt: Kalender-Dienst beim Beenden schon fort
  }, { once: true });

  // Kalender ohne Aufgaben in „Task Lists“ ausblenden
  const calList = doc.getElementById("calendar-list");
  const tagLists = () => {
    for (const li of calList?.querySelectorAll(":scope > li[calendar-id]") || []) {
      const c = cal.manager.getCalendarById(li.getAttribute("calendar-id"));
      li.toggleAttribute("mc-no-tasks", c?.getProperty("capabilities.tasks.supported") === false);
    }
  };
  const mo = calList ? new win.MutationObserver(tagLists) : null;
  mo?.observe(calList, { childList: true });
  tagLists();
  const header = doc.getElementById("calendar-list-header-label");
  const tasksMode = () => doc.getElementById("tabmail")?.currentTabInfo?.mode?.name == "tasks";

  // Neue Liste wie in Apple Erinnerungen (Aufgaben 4/5): unter den Listen
  // immer eine graue Zeile „⊕ New List“ (nur im Bereich Aufgaben, CSS; mit dem
  // Abschnitt eingeklappt). Klick → Farbpunkt und markierter Name, gleich
  // tippen; Enter (oder Klick daneben) legt eine lokale Liste an, Esc verwirft
  const inner = doc.getElementById("calendar-list-inner-pane");
  const newRow = el("div", "mc-nl-row");
  newRow.id = "mcNewList";
  newRow.setAttribute("role", "button");
  newRow.tabIndex = 0;
  const newIdle = [el("span", "mc-nl-plus"), el("span", "mc-nl-name", tr("New List|tasks"))];
  newRow.append(...newIdle);
  const startNewList = () => {
    if (newRow.hasAttribute("data-editing")) {
      return;
    }
    // Abschnitt eingeklappt: erst aufklappen
    if (inner && !inner.getBoundingClientRect().height) {
      doc.getElementById("calendarListHeader")?.click();
    }
    const color = nextCalendarColor(cal.manager.getCalendars());
    const dot = el("span", "mc-nl-dot");
    dot.style.background = color;
    const input = el("input", "mc-nl-input");
    input.value = tr("New List|tasks");
    input.setAttribute("aria-label", tr("New List|tasks"));
    newRow.replaceChildren(dot, input);
    newRow.setAttribute("data-editing", "");
    let done = false;
    const finish = keep => {
      if (done) {
        return;
      }
      done = true;
      const name = input.value.trim();
      // Fokus nur zurückgeben, wenn er im Feld stand (nicht nach Klick woandershin)
      const hadFocus = doc.activeElement == input;
      newRow.replaceChildren(...newIdle);
      newRow.removeAttribute("data-editing");
      if (hadFocus) {
        list.focus();
      }
      if (!keep || !name) {
        return;
      }
      try {
        const c = cal.manager.createCalendar("storage", Services.io.newURI("moz-storage-calendar://"));
        c.name = name;
        c.setProperty("color", color);
        cal.manager.registerCalendar(c);
        // die neue Liste gleich wählen (neue Aufgaben landen dort)
        win.setTimeout(() => {
          const rows = calList?.rows || [...(calList?.children || [])];
          const i = rows.findIndex(li => li.getAttribute("calendar-id") == c.id);
          if (i >= 0) {
            calList.selectedIndex = i;
          }
        }, 0);
      } catch (e) {
        log("new list error", e);
      }
    };
    input.addEventListener("keydown", event => {
      if (event.key == "Enter") {
        event.preventDefault();
        finish(true);
      } else if (event.key == "Escape") {
        event.preventDefault();
        finish(false);
      }
      event.stopPropagation();
    });
    input.addEventListener("blur", () => win.setTimeout(() => finish(true), 0));
    input.focus();
    input.select();
  };
  newRow.addEventListener("click", startNewList);
  newRow.addEventListener("keydown", event => {
    if (event.target == newRow && (event.key == "Enter" || event.key == " ")) {
      event.preventDefault();
      startNewList();
    }
  });
  calList?.after(newRow);
  // für die Menüleiste (File → New List…) und den automatischen Test
  win.__mcStartNewList = startNewList;

  // Kontextmenü der Listenspalte im Bereich Aufgaben: „Show All Lists“,
  // „New List“, „Add Online List…“ (Thunderbirds Assistent „New Calendar…“);
  // im Bereich Kalender unverändert. Wie die Erinnerungen-App ohne Export und
  // Veröffentlichen; „Properties“ heißt „Show List Info“ (Dialog „List Info“,
  // siehe listInfoDialog), „Delete Calendar…“ wird „Delete“ mit eigener
  // Rückfrage, die mitgelöschte Termine des Kalenders nennt
  const ctx = doc.getElementById("list-calendars-context-menu");
  const ctxNew = doc.createXULElement("menuitem");
  ctxNew.id = "mcListContextNew";
  ctxNew.setAttribute("label", tr("New List|tasks"));
  ctxNew.addEventListener("command", () => win.setTimeout(startNewList, 0));
  doc.getElementById("list-calendars-context-new")?.before(ctxNew);
  const deleteList = async calendar => {
    if (!calendar || cal.manager.getCalendars().length <= 1) {
      return; // wie Thunderbird: den letzten Kalender nicht löschen
    }
    // ausgeschaltete Kalender liefern in Thunderbird ohne Fehler keine Termine: Zahl unbekannt (-1), nicht 0
    let events = calendar.getProperty("disabled") ? -1 : 0;
    try {
      if (calendar.type == "storage") {
        events = await localEventCount(calendar);
      } else {
        for await (const chunk of cal.iterate.streamValues(calendar.getItems(Ci.calICalendar.ITEM_FILTER_TYPE_EVENT, 0, null, null))) {
          if (events >= 0) {
            events += chunk.length;
          }
        }
      }
    } catch (e) {
      events = -1; // (auch eine angefangene Zählung stimmt nicht)
      log("delete list count", e);
    }
    const { kind, text } = listDeleteText(calendar.getProperty("capabilities.removeModes"), calendar.name, events);
    if (!kind) {
      return;
    }
    const res = await confirmDeleteList(win, kind, text);
    if (res == 1) {
      return;
    }
    const keepData = kind == "unsubscribe" || (kind == "both" && res == 0);
    cal.manager.removeCalendar(calendar, keepData ? Ci.calICalendarManager.REMOVE_NO_DELETE : 0);
  };
  const ctxDelete = doc.createXULElement("menuitem");
  ctxDelete.id = "mcListContextDelete";
  ctxDelete.setAttribute("label", tr("Delete"));
  ctxDelete.addEventListener("command", () => {
    const calendar = ctx.contextCalendar;
    win.setTimeout(() => deleteList(calendar).catch(e => log("delete list", e)), 0);
  });
  doc.getElementById("list-calendars-context-delete")?.after(ctxDelete);
  // „Rename“ wie in Apple Erinnerungen: der Name wird direkt in der Zeile zum
  // Feld (wie bei „New List“); Enter oder Klick daneben übernimmt, Esc verwirft
  const renameList = calendar => {
    const li = [...(calList?.children || [])].find(x => x.getAttribute("calendar-id") == calendar?.id);
    const label = li?.querySelector(".calendar-name");
    if (!label || li.querySelector(".mc-rename-input")) {
      return;
    }
    const input = el("input", "mc-nl-input mc-rename-input");
    input.value = calendar.name;
    input.setAttribute("aria-label", tr("Rename"));
    label.hidden = true;
    label.after(input);
    let done = false;
    const finish = keep => {
      if (done) {
        return;
      }
      done = true;
      const name = input.value.trim();
      const hadFocus = doc.activeElement == input;
      input.remove();
      label.hidden = false;
      if (hadFocus) {
        list.focus();
      }
      if (keep && name && name != calendar.name) {
        try {
          calendar.name = name;
        } catch (e) {
          log("rename list error", e);
        }
      }
    };
    input.addEventListener("keydown", event => {
      if (event.key == "Enter") {
        event.preventDefault();
        finish(true);
      } else if (event.key == "Escape") {
        event.preventDefault();
        finish(false);
      }
      event.stopPropagation();
    });
    // Klicks ins Feld nicht an die Liste (die nähme sonst den Fokus)
    for (const type of ["mousedown", "click", "dblclick"]) {
      input.addEventListener(type, event => event.stopPropagation());
    }
    input.addEventListener("blur", () => win.setTimeout(() => finish(true), 0));
    input.focus();
    input.select();
  };
  const ctxRename = doc.createXULElement("menuitem");
  ctxRename.id = "mcListContextRename";
  ctxRename.setAttribute("label", tr("Rename"));
  ctxRename.addEventListener("command", () => {
    const calendar = ctx.contextCalendar;
    win.setTimeout(() => renameList(calendar), 0);
  });
  doc.getElementById("list-calendars-context-edit")?.after(ctxRename);
  const relabel = [["list-calendars-context-showall", "Show All Lists"], ["list-calendars-context-new", "Add Online List…"],
    ["list-calendars-context-edit", "Show List Info"]];
  // im Bereich Aufgaben ausgeblendet (alle nur mit gewähltem Kalender sichtbar)
  const ctxHide = ["list-calendars-context-delete", "list-calendars-context-itemops-menuseparator",
    "list-calendars-context-export", "list-calendars-context-publish"];
  const ctxSaved = new Map();
  const onCtx = event => {
    if (event.target != ctx) {
      return;
    }
    const tasks = tasksMode();
    ctxNew.hidden = !tasks;
    ctxDelete.hidden = !tasks || !ctx.contextCalendar;
    ctxRename.hidden = !tasks || !ctx.contextCalendar;
    for (const id of ctxHide) {
      const item = doc.getElementById(id);
      if (item) {
        item.hidden = tasks || !ctx.contextCalendar;
      }
    }
    for (const [id, label] of relabel) {
      const item = doc.getElementById(id);
      if (!item) {
        continue;
      }
      if (tasks) {
        if (!ctxSaved.has(id)) {
          ctxSaved.set(id, item.getAttribute("data-l10n-id"));
        }
        item.removeAttribute("data-l10n-id");
        item.setAttribute("label", tr(label));
      } else if (ctxSaved.has(id)) {
        item.setAttribute("data-l10n-id", ctxSaved.get(id));
        doc.l10n?.translateElements([item]);
        ctxSaved.delete(id);
      }
    }
  };
  ctx?.addEventListener("popupshowing", onCtx);
  let oldHeader = null;
  const onTab = () => {
    if (!header) {
      return;
    }
    if (tasksMode()) {
      oldHeader ??= { l10n: header.getAttribute("data-l10n-id"), text: header.textContent };
      header.removeAttribute("data-l10n-id");
      header.textContent = tr("Task Lists");
      mark();
      apply();
      later();
    } else if (oldHeader) {
      if (oldHeader.l10n) {
        header.setAttribute("data-l10n-id", oldHeader.l10n);
        doc.l10n?.translateElements([header]);
      } else {
        header.textContent = oldHeader.text;
      }
      oldHeader = null;
    }
  };
  const tabs = doc.getElementById("tabmail")?.tabContainer;
  tabs?.addEventListener("TabSelect", onTab);
  onTab();
  mark();
  later();
  restorers.push(() => {
    composite.removeObserver(observer);
    mo?.disconnect();
    newRow.remove();
    ctxNew.remove();
    ctxDelete.remove();
    ctxRename.remove(); // (blieb stehen: nach einem Update ohne Neustart stand „Rename“ doppelt im Menü)
    ctx?.removeEventListener("popupshowing", onCtx);
    for (const [id, l10n] of ctxSaved) {
      const item = doc.getElementById(id);
      if (item && l10n) {
        item.setAttribute("data-l10n-id", l10n);
      }
    }
    delete win.__mcStartNewList;
    tabs?.removeEventListener("TabSelect", onTab);
    win.clearTimeout(timer);
    if (oldHeader) {
      header.textContent = oldHeader.text;
      if (oldHeader.l10n) {
        header.setAttribute("data-l10n-id", oldHeader.l10n);
      }
    }
    for (const li of calList?.querySelectorAll("[mc-no-tasks]") || []) {
      li.removeAttribute("mc-no-tasks");
    }
    box.remove();
    if (String(tree.getAttribute("filterValue")).startsWith("mcTasks-") && typeof win.taskViewUpdate == "function") {
      win.taskViewUpdate("throughcurrent");
    }
  });
}
