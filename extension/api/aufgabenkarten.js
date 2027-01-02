/* halo.spaces – Aufgaben: Karten (Teil der Experiment-API mailCards).
 *
 * Lädt implementation.js an der alten Stelle in dieselbe Umgebung (gemeinsamer
 * globaler Bereich der Experiment-API): Aufgaben als Karten und Tafel
 * (hookTaskCards) und das Neuverbinden der Aufgabenliste (relinkTaskTree)
 * stehen danach dort direkt zur Verfügung. Zur Ladezeit nur Namen nutzen, die
 * vorher schon da sind; Namen aus implementation.js (tr, log …) erst zur Laufzeit.
 * Eintrag „implementation.js in kleinere Teile zerlegen“, Schritt 2.
 */

"use strict";

function hookTaskCards(win, restorers) {
  const doc = win.document;
  const tree = doc.getElementById("calendar-task-tree");
  const box = tree?.parentElement;
  if (!tree || !box || doc.getElementById("mcTaskCards")) {
    return;
  }
  // leiser Schatten der Kanban-Spalten: gescrollt markieren (Aufgaben liegen im Hauptfenster)
  hookScrollEdge(doc, ".mc-tb-cards, #mcTaskCards", restorers);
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
  const list = el("div");
  list.id = "mcTaskCards";
  list.setAttribute("role", "presentation");
  tree.before(list);
  const locale = regionLocale();
  const fmtDay = new Intl.DateTimeFormat(locale, { day: "numeric", month: "short" });
  const fmtDayYear = new Intl.DateTimeFormat(locale, { day: "numeric", month: "short", year: "numeric" });
  const fmtTime = { format: d => systemTime(d) };
  const rel = new Intl.RelativeTimeFormat(locale, { numeric: "auto" });
  const dayStart = d => new Date(d.getFullYear(), d.getMonth(), d.getDate());
  // Fälligkeit wie in Apple Erinnerungen: „Heute, 14:00“, „Morgen“, „3. Nov.“
  const dateText = date => {
    if (!date?.isValid) {
      return null;
    }
    const js = zoneDate(cal, date);
    const now = zoneNow(cal);
    const days = Math.round((dayStart(js) - dayStart(now)) / 86400000);
    let text = Math.abs(days) <= 1 ? rel.format(days, "day") : (js.getFullYear() == now.getFullYear() ? fmtDay : fmtDayYear).format(js);
    text = text.charAt(0).toLocaleUpperCase(locale) + text.slice(1);
    if (!date.isDate) {
      text += ", " + fmtTime.format(js);
    }
    return text;
  };
  const dueText = task => {
    const due = task.dueDate;
    const text = dateText(due);
    if (!text) {
      return null;
    }
    const days = Math.round((dayStart(zoneDate(cal, due)) - dayStart(zoneNow(cal))) / 86400000);
    // (abgesagt: nie überfällig rot, D5)
    return { text, overdue: !task.isCompleted && !isTaskCancelled(task) && (due.isDate ? days < 0 : cal.dtz.dateTimeToJsDate(due.getInTimezone(cal.dtz.defaultTimezone)) < new Date()) };
  };
  const color = calendar => calendarColor(calendar);
  let pending = false;
  // Karten wiederverwenden: Thunderbird ersetzt nur geänderte Aufgaben durch neue
  // Objekte, unveränderte bleiben dieselben. full: alles neu (Zeitgeber wegen
  // „Today“/überfällig, Ansichtswechsel); sonst nur neue und geänderte Karten bauen
  let full = true;
  let lastTerm = null;
  const cardKey = task => `${color(task.calendar)}|${task.calendar?.name || ""}|${cal.dtz.defaultTimezone?.tzid || ""}`;
  // eine Karte für eine Aufgabe (ohne Index, Auswahl und „wird gezogen“, die setzt render je Aufbau)
  const buildCard = (task, term) => {
    const card = el("div", "mc-tc");
    card.__mcTask = task;
    card.toggleAttribute("data-completed", !!task.isCompleted);
    const cancelled = isTaskCancelled(task);
    card.toggleAttribute("data-cancelled", cancelled);
    // Aufbau nach Entwurf I (Entscheidung des Maintainers vom 6.11.2026):
    // links der Farbstreifen der Liste (so hoch wie der Inhalt, mindestens
    // 48 px), oben der Titel mit Priorität; darunter nur, was es gibt: Datum,
    // Ort, Beschreibung, Kategorien. Statt Fortschrittsstrich und „n %“ steht
    // unten rechts der Zustand mit grauem Ring wie im Menü „Status“, eine
    // offene Aufgabe zeigt nichts (Maintainer 11.11.2026: Fortschrittsbalken
    // „Durch drei Zustände ersetzen“; designer 22.12.2026, D1); Abgesagte grau
    // mit „Cancelled“ (D5). Kein Abhak-Kreis mehr (zu oft versehentlich erledigt)
    card.style.setProperty("--mc-tc-color", color(task.calendar));
    const stage = taskShownStage(task);
    card.dataset.stage = cancelled ? "cancelled" : TASK_STAGES[stage][0];
    const title = el("div", "mc-tc-title");
    // Priorität wie Apple: „!!!“ hoch, „!!“ mittel, „!“ niedrig vor dem Titel
    const prio = task.priority;
    if (prio >= 1 && prio <= 9) {
      title.append(el("span", "mc-tc-prio", prio <= 4 ? "!!!" : prio == 5 ? "!!" : "!"));
    }
    title.append(task.title || "");
    card.append(el("span", "mc-tc-stripe"), title);
    if (stage) {
      card.append(el("span", "mc-tc-state", tr(cancelled ? "Canceled" : TASK_STAGES[stage][1])));
    }
    const due = dueText(task);
    const start = dateText(task.entryDate);
    if (due || start) {
      const row = el("div", "mc-tc-row mc-tc-due");
      // (eigenes Element, damit der Text in der Kanban-Ansicht mit „…“ enden kann)
      row.append(el("span", null, start && due ? `${start} – ${due.text}` : due ? due.text : start));
      row.dataset.icon = "calendar";
      row.toggleAttribute("data-overdue", !!due?.overdue);
      card.append(row);
    }
    const where = task.getProperty?.("LOCATION");
    if (where) {
      const row = el("div", "mc-tc-row mc-tc-where", where);
      row.dataset.icon = "location";
      card.append(row);
    }
    const note = (task.descriptionText || task.getProperty?.("DESCRIPTION") || "").trim();
    if (note) {
      card.append(el("div", "mc-tc-note", note));
    }
    // Kategorien als Kapseln; eine Liste mit ⚠️ im Namen (iCloud: nicht mehr
    // abgeglichen) ebenso – die Liste selbst zeigt der Streifen
    const chips = task.getCategories?.() || [];
    if (/⚠/.test(task.calendar?.name || "")) {
      chips.unshift(task.calendar.name);
    }
    if (chips.length) {
      const cats = el("div", "mc-tc-cats");
      cats.append(...chips.map(c => el("span", "mc-tc-chip", c)));
      card.append(cats);
    }
    // Suchtreffer gelb hinterlegt wie in der Mail (Suchfeld oben filtert die Liste)
    if (term) {
      for (const part of card.querySelectorAll(".mc-tc-title, .mc-tc-where, .mc-tc-note, .mc-tc-chip")) {
        markHits(part, term);
      }
    }
    // (Streifen und Zustand reichen über alle Zeilen der Karte)
    card.style.setProperty("--mc-tc-rows", card.children.length - (stage ? 2 : 1));
    card.__mcKey = cardKey(task);
    return card;
  };
  let shownTask = null; // hashId der Aufgabe, zu der die Liste zuletzt gerollt ist (onSelect)
  const render = () => {
    pending = false;
    if (!list.isConnected || !doc.documentElement.hasAttribute("mc-task-list")) {
      return;
    }
    const tasks = tree.mTaskArray || [];
    const sel = tree.view?.selection;
    const term = (doc.getElementById("task-text-filter-field")?.value || "").trim();
    // vorhandene Karten nach ihrer Aufgabe (nicht bei vollem Aufbau oder geändertem Suchbegriff)
    const old = !full && term === lastTerm
      ? new Map([...list.querySelectorAll(".mc-tc[data-index]")].filter(c => c != drag && c.__mcTask).map(c => [c.__mcTask, c]))
      : null;
    full = false;
    lastTerm = term;
    // (in „Completed“ ohne Zeile „New Task“: eine neue Aufgabe wäre dort sofort verschwunden)
    const withRow = Services.prefs.getCharPref("extensions.mailcards.taskList", "all") != "completed";
    let built = 0;
    const cards = tasks.map((task, i) => {
      let card = old?.get(task);
      if (!card || card.__mcKey != cardKey(task)) {
        card = buildCard(task, term);
        built++;
      }
      card.dataset.index = i;
      card.toggleAttribute("data-dragging", !!drag && drag.__mcHash == task.hashId);
      if (sel?.isSelected(i)) {
        card.setAttribute("aria-selected", "true");
      } else {
        card.removeAttribute("aria-selected");
      }
      return card;
    });
    shownTask = tree.currentTask?.hashId ?? shownTask; // (was beim Zeichnen schon gewählt ist, holt onSelect nicht mehr her)
    list.__mcBuilt = built; // (Zahl neu gebauter Karten des letzten Aufbaus, für die Prüfung)
    // (eine Zeile in Bearbeitung nicht umhängen – sie verlöre den Fokus)
    if (doc.documentElement.hasAttribute("mc-task-board")) {
      renderBoard(tasks, cards, withRow);
    } else if (editing?.parentNode == list) {
      for (const child of [...list.children]) {
        if (child != editing) {
          child.remove();
        }
      }
      editing.before(...cards);
    } else {
      // (stimmt die Reihenfolge schon, nichts umhängen; eine Zeile „New Task“ nach
      // beendeter Eingabe noch mit data-editing wird dagegen durch eine frische ersetzt)
      const now = [...list.children];
      const last = now[cards.length];
      const same = now.length == cards.length + (withRow ? 1 : 0) && cards.every((c, i) => now[i] == c) &&
        (!withRow || (last.classList.contains("mc-tc-new") && !last.hasAttribute("data-editing")));
      if (!same) {
        // (nur tauschen, was sich geändert hat: ein voller Austausch aller Karten setzte eine gescrollte Liste nach oben)
        const want = [...cards, ...(withRow ? [newTaskRow()] : [])], keep = new Set(want);
        for (const child of now) {
          if (!keep.has(child)) {
            child.remove();
          }
        }
        want.forEach((child, i) => list.children[i] != child && list.insertBefore(child, list.children[i] || null));
      }
    }
    list.toggleAttribute("data-focused", doc.activeElement == tree);
    // Wechsel von gescrollten Karten zu Kanban (und zurück): die Liste steht
    // danach ohne Scroll-Ereignis wieder ganz oben, der Schatten blieb stehen
    // (Attribut und Stärke zurück)
    if (list.hasAttribute("data-mc-scrolled") && !list.scrollTop) {
      setVar(list, "--mc-edge-k", "0");
      list.removeAttribute("data-mc-scrolled");
    }
    enhancer?.updateListHeader?.(win); // Anzahl im Listenkopf
  };
  // Kanban-Ansicht: drei Spalten nach Zustand – „Open“, „In Progress“ (auch
  // Status in Arbeit ohne Prozentwert), „Completed“ (samt Abgesagten, D5), je
  // mit Anzahl im Kopf; „New Task“ unter der ersten Spalte. Die Karten sind
  // dieselben wie in der Kartenansicht (Auswahl, Kontextmenü, Doppelklick gleich)
  const BOARD_COLUMNS = TASK_STAGES;
  const stageOf = taskShownStage;
  const renderBoard = (tasks, cards, withRow) => {
    const groups = BOARD_COLUMNS.map(() => []);
    cards.forEach((card, i) => groups[stageOf(tasks[i])].push(card));
    let cols = [...list.children].filter(c => c.classList.contains("mc-tb-col"));
    if (cols.length != BOARD_COLUMNS.length || list.children.length != cols.length + (drag ? 1 : 0)) {
      cols = BOARD_COLUMNS.map(([key, label]) => {
        const col = el("div", "mc-tb-col");
        col.dataset.stage = key;
        const head = el("div", "mc-tb-head");
        head.append(el("span", "mc-tb-title", tr(label)), el("span", "mc-tb-count"));
        col.append(head, el("div", "mc-tb-cards"));
        return col;
      });
      // (eine gezogene Karte bleibt sichtbar)
      list.replaceChildren(...cols, ...(drag ? [drag] : []));
    }
    cols.forEach((col, k) => {
      col.querySelector(".mc-tb-count").textContent = String(groups[k].length);
      const body = col.querySelector(".mc-tb-cards");
      if (k == 0 && editing?.parentNode == body) {
        for (const child of [...body.children]) {
          if (child != editing) {
            child.remove();
          }
        }
        editing.before(...groups[k]);
      } else {
        body.replaceChildren(...groups[k], ...(k == 0 && withRow ? [newTaskRow()] : []));
      }
    });
  };
  // Karte in eine andere Spalte ziehen setzt den Zustand (setTaskStage; eine
  // abgesagte nach Open oder In Progress gilt wieder als offen bzw. in Arbeit,
  // D5; Entscheidung des Maintainers vom 9.11.2026), über Thunderbirds Transaktion (mit Rückgängig). Beim Ziehen
  // folgt eine Kopie der Karte der Maus, die Zielspalte ist umrandet
  const setStage = async (task, k) => {
    if (!task || stageOf(task) == k) {
      return;
    }
    try {
      if (!cal.acl.isCalendarWritable(task.calendar) || !cal.acl.userCanModifyItem(task)) {
        return;
      }
    } catch {
      return;
    }
    try {
      await saveTaskChange(win, task, stageChange(k));
    } catch (e) {
      log("task board move error", e);
    }
  };
  let drag = null, endDrag = null;
  const startDrag = (down, i) => {
    endDrag?.(false); // (ein Ziehen ohne mouseup nicht weiterführen)
    // (die Aufgabe der Karte selbst, nicht über die Zeilennummer – die Liste
    // ordnet sich nach einer Änderung neu, bevor die Karten nachziehen)
    const card = down.target.closest(".mc-tc");
    const task = card?.__mcTask || tree.mTaskArray?.[i];
    if (!card || !task) {
      return;
    }
    let over = null;
    const move = e => {
      if (!drag) {
        if (Math.hypot(e.clientX - down.clientX, e.clientY - down.clientY) < 5) {
          return;
        }
        const r = card.getBoundingClientRect();
        drag = card.cloneNode(true);
        drag.removeAttribute("data-index");
        drag.removeAttribute("aria-selected");
        drag.classList.add("mc-tb-ghost");
        drag.style.width = `${r.width}px`;
        drag.__dx = down.clientX - r.left;
        drag.__dy = down.clientY - r.top;
        drag.__mcHash = task.hashId;
        list.append(drag);
        for (const k of list.querySelectorAll(".mc-tc[data-index]")) {
          k.toggleAttribute("data-dragging", k.__mcTask?.hashId == task.hashId);
        }
      }
      drag.style.left = `${e.clientX - drag.__dx}px`;
      drag.style.top = `${e.clientY - drag.__dy}px`;
      const col = doc.elementFromPoint(e.clientX, e.clientY)?.closest?.(".mc-tb-col") || null;
      if (col != over) {
        over?.removeAttribute("data-drop");
        over = col;
        over?.setAttribute("data-drop", "");
      }
    };
    const up = (drop = true) => {
      endDrag = null;
      win.removeEventListener("mousemove", move, true);
      win.removeEventListener("mouseup", up, true);
      const moved = !!drag && drop !== false;
      drag?.remove();
      drag = null;
      for (const k of list.querySelectorAll("[data-dragging]")) {
        k.removeAttribute("data-dragging");
      }
      over?.removeAttribute("data-drop");
      if (moved && over) {
        setStage(task, [...list.querySelectorAll(".mc-tb-col")].indexOf(over));
      }
    };
    endDrag = up;
    win.addEventListener("mousemove", move, true);
    win.addEventListener("mouseup", up, true);
  };
  // Neue Aufgabe wie in Apple Erinnerungen (Aufgaben 4/5): unter der letzten
  // Karte eine leere Zeile mit grauem Kreis und „New Task“ – Klick und gleich
  // tippen, Enter legt die Aufgabe in der gewählten Liste an (und öffnet die
  // nächste Zeile), Esc bzw. leer verwirft; „+“ oben bleibt. Beim Neuaufbau der
  // Karten bleibt eine Zeile in Bearbeitung stehen
  let editing = null;
  const newTaskRow = () => {
    if (editing) {
      return editing;
    }
    const row = el("div", "mc-tc mc-tc-new");
    row.append(el("div", "mc-tc-body mc-tc-new-text", tr("New Task")));
    return row;
  };
  // vom Kalender abgelehnte neue Aufgabe: Hinweis, und der Titel steht wieder in
  // der Zeile, wenn sie noch leer offen ist; sonst holt ihn „Edit“ dorthin zurück
  // (ohne Zeile, z. B. in der Tabelle oder in Mail: ins Schnellfenster)
  const newTaskRejected = (row, task, calendar) => {
    const input = editing == row ? row.querySelector("input") : null;
    if (input && !input.value) {
      input.value = task.title;
      row.__mcRetry = { title: task.title, id: task.id };
      row.__mcFailed = showSaveFailed(win, task.title, calendar);
      return;
    }
    showSaveFailed(win, task.title, calendar, () => {
      const next = list.checkVisibility() ? list.querySelector(".mc-tc-new:not([data-editing])") : null;
      if (next && startNewTask(next, { title: task.title, id: task.id })) {
        return true;
      }
      if (!enhancer) {
        return false;
      }
      // (Titel wörtlich, Merkmale der Liste mitgeben: das Schnellfenster hat dafür keine Felder)
      const keep = {
        due: task.dueDate?.isValid ? new Date(task.dueDate.year, task.dueDate.month, task.dueDate.day) : null,
        priority: task.priority || 0,
        archived: isTaskArchived(task),
        inProgress: task.status == "IN-PROCESS",
      };
      enhancer.openQuickCreate(win, "task", null, null,
        { values: { title: task.title, calendar: calendar.id }, uid: task.id, literal: true, keep });
      return true;
    });
  };
  const startNewTask = (row, again = null) => {
    let calendar = win.getSelectedCalendar?.();
    // (gewählt ist noch ein Kalender ohne Aufgaben, in der Seitenleiste hier ausgeblendet: wie „+“ in die erste
    // Liste, die Aufgaben aufnimmt, statt dass der Server jede Eingabe ablehnt)
    if (calendar?.getProperty?.("capabilities.tasks.supported") === false) {
      calendar = cal.manager.getCalendars().find(c => !c.getProperty("disabled") &&
        c.getProperty("capabilities.tasks.supported") !== false &&
        cal.acl.isCalendarWritable(c) && cal.acl.userCanAddItemsToCalendar(c));
    }
    if (!calendar || calendar.readOnly || editing) {
      return false;
    }
    const input = el("input", "mc-tc-new-input");
    input.value = again?.title || "";
    row.__mcRetry = again;
    input.setAttribute("aria-label", tr("New Task"));
    row.querySelector(".mc-tc-body").replaceChildren(input);
    row.setAttribute("data-editing", "");
    editing = row;
    const settled = () => {
      row.__mcFailed?.();
      row.__mcFailed = null;
      row.__mcRetry = null;
    };
    const stop = () => {
      settled();
      editing = null;
      // Fokus zurück auf die Liste, die die Pfeiltasten annimmt, nur wenn er im Feld stand
      if (doc.activeElement == input) {
        tree.focus();
      }
      schedule();
    };
    input.addEventListener("keydown", event => {
      event.stopPropagation();
      if (event.key == "Escape") {
        event.preventDefault();
        stop();
        return;
      }
      if (event.key != "Enter") {
        return;
      }
      event.preventDefault();
      const title = input.value.trim();
      if (!title) {
        stop();
        return;
      }
      try {
        const { CalTodo } = ChromeUtils.importESModule("resource:///modules/CalTodo.sys.mjs");
        const task = new CalTodo();
        task.title = title;
        task.calendar = calendar;
        // (derselbe Titel noch einmal: dieselbe Kennung, siehe Schnellfenster)
        task.id = row.__mcRetry?.title == title ? row.__mcRetry.id : cal.getUUID();
        // in „Today“ bzw. „Scheduled“ fällig heute, in „In Progress“ in Arbeit – sonst verschwände sie gleich aus der Ansicht
        const key = Services.prefs.getCharPref("extensions.mailcards.taskList", "all");
        if (key == "today" || key == "scheduled") {
          const due = cal.dtz.now();
          due.isDate = true;
          task.dueDate = due;
        } else if (key == "important") {
          task.priority = 1;
        } else if (key == "archived") {
          task.setProperty(TASK_ARCHIVED_PROP, "1");
        } else if (key == "progress") {
          setTaskStage(task, 1); // „in Arbeit“ mit 50 % (Thunderbirds Filter braucht den Prozentwert)
        }
        win.doTransaction("add", task, calendar, null, null).catch(e => {
          log("new task error", String(e).slice(0, 160));
          if (!win.closed && list.isConnected && !Services.startup.shuttingDown) {
            newTaskRejected(row, task, calendar);
          }
        });
      } catch (e) {
        log("new task error", e);
      }
      settled();
      input.value = "";
    });
    input.addEventListener("blur", () => win.setTimeout(() => {
      if (editing == row && doc.activeElement != input) {
        const title = input.value.trim();
        if (title) {
          input.dispatchEvent(new win.KeyboardEvent("keydown", { key: "Enter" }));
        }
        stop();
      }
    }, 0));
    input.focus();
    return true;
  };
  const schedule = () => {
    if (!pending) {
      pending = true;
      win.requestAnimationFrame(render);
    }
  };
  // Thunderbird meldet Änderungen der Liste über diese Methoden des Baums
  const wrapped = [];
  for (const name of ["invalidate", "invalidateRow", "invalidateRange", "rowCountChanged"]) {
    const orig = tree[name];
    if (typeof orig != "function") {
      continue;
    }
    tree[name] = function (...args) {
      schedule();
      return orig.apply(this, args);
    };
    wrapped.push([name, orig]);
  }
  const onSelect = () => {
    const sel = tree.view?.selection;
    for (const card of list.querySelectorAll(".mc-tc[data-index]")) {
      card.toggleAttribute("aria-selected", !!sel?.isSelected(+card.dataset.index));
    }
    // (nur zu einer neu gewählten Karte rollen: Thunderbird meldet die Auswahl auch nach jeder Änderung einer
    // beliebigen Aufgabe, die gescrollte Liste spränge sonst zur gewählten zurück)
    const current = tree.currentTask?.hashId ?? null;
    if (current && current != shownTask) { // (beim Neuaufbau ist kurz nichts gewählt)
      shownTask = current;
      list.querySelector(`.mc-tc[data-index="${tree.currentIndex}"]`)?.scrollIntoView({ block: "nearest" });
    }
  };
  const onFocus = () => list.toggleAttribute("data-focused", doc.activeElement == tree);
  tree.addEventListener("select", onSelect);
  tree.addEventListener("focus", onFocus);
  tree.addEventListener("blur", onFocus);
  const indexOf = event => {
    const card = event.target.closest?.(".mc-tc");
    return card ? +card.dataset.index : -1;
  };
  list.addEventListener("mousedown", event => {
    const newRow = event.target.closest?.(".mc-tc-new");
    if (newRow) {
      if (!newRow.hasAttribute("data-editing")) {
        event.preventDefault();
        startNewTask(newRow);
      }
      return;
    }
    const i = indexOf(event);
    const sel = tree.view?.selection;
    if (!sel) {
      return;
    }
    event.preventDefault();
    tree.focus();
    if (i < 0) {
      sel.clearSelection();
      return;
    }
    // (kein Abhak-Kreis: Erledigen über Kontextmenü, Detailansicht oder 100 %)
    if (event.button == 2 && sel.isSelected(i)) {
      return;
    }
    if (event.shiftKey) {
      sel.rangedSelect(tree.currentIndex >= 0 ? tree.currentIndex : i, i, event.metaKey || event.ctrlKey);
    } else if (event.metaKey || event.ctrlKey) {
      sel.toggleSelect(i);
    } else {
      sel.select(i);
    }
    tree.currentIndex = i;
    if (event.button == 0 && !event.shiftKey && doc.documentElement.hasAttribute("mc-task-board")) {
      startDrag(event, i);
    }
  });
  list.addEventListener("dblclick", event => {
    const i = indexOf(event);
    if (event.button != 0 || event.target.closest(".mc-tc-new")) {
      return;
    }
    const initialDate = cal.dtz.getDefaultStartDate(tree.getInitialDate?.());
    if (i >= 0) {
      win.modifyEventWithDialog?.(tree.mTaskArray[i], true, initialDate);
    } else {
      win.createTodoWithDialog?.(null, null, null, null, initialDate);
    }
  });
  list.addEventListener("contextmenu", event => {
    event.preventDefault();
    // SWI3w: langes Drücken schickt kein mousedown – die gedrückte Karte erst hier wählen (beim
    // Rechtsklick ist sie es schon)
    const at = indexOf(event);
    const touchSel = tree.view?.selection;
    if (touchSel && at >= 0 && !touchSel.isSelected(at)) {
      touchSel.select(at);
      tree.currentIndex = at;
    }
    const menu = doc.getElementById(tree.getAttribute("context") || "taskitem-context-menu");
    // wie für Thunderbirds Aufgabenliste: die Varianten der Today-Pane aus
    // (seine Menülogik findet in den Karten keine Aufgabenliste und ließ
    // „Open Task…“ und „New Task…“ doppelt stehen)
    for (const [id, hide] of [["task-context-menu-new", false], ["task-context-menu-modify", false],
      ["task-context-menu-new-todaypane", true], ["task-context-menu-modify-todaypane", true],
      ["task-context-menu-filter-todaypane", true], ["task-context-menu-separator-filter", true]]) {
      const item = doc.getElementById(id);
      if (item) {
        item.hidden = hide;
      }
    }
    // Auslöser des Menüs ist Thunderbirds Aufgabenliste (sein Menücode sucht
    // dort nach .calendar-task-tree – von der Karte aus brach er mit Fehler ab)
    const trigger = new win.MouseEvent("mc-task-context", { screenX: event.screenX, screenY: event.screenY, clientX: event.clientX, clientY: event.clientY });
    tree.dispatchEvent(trigger);
    menu?.openPopupAtScreen(event.screenX, event.screenY, true, trigger);
  });
  const prefObs = () => {
    full = true;
    schedule();
  };
  Services.prefs.addObserver(TASK_VIEW_PREF, prefObs);
  win.addEventListener("unload", () => Services.prefs.removeObserver(TASK_VIEW_PREF, prefObs), { once: true });
  // Suchbegriff geändert: Markierungen neu (auch wenn die Treffer gleich bleiben)
  const filterField = doc.getElementById("task-text-filter-field");
  filterField?.addEventListener("input", schedule);
  // Hinweis „schreibgeschützt“ wechselt mit dem Standardkalender → Listenkopf neu
  const field = doc.getElementById("view-task-edit-field");
  const fieldMo = field ? new win.MutationObserver(() => enhancer?.updateListHeader?.(win)) : null;
  fieldMo?.observe(field, { attributes: true, attributeFilter: ["readonly", "aria-disabled", "value", "placeholder"] });
  // (Mitternacht: „Heute“/„Morgen“ und überfällig neu)
  const timer = win.setInterval(() => {
    full = true;
    schedule();
  }, 10 * 60 * 1000);
  const toggleCmd = doc.getElementById("calendar_toggle_completed_command");
  const onToggle = event => {
    const sel = tree.selectedTasks || [];
    if (doc.documentElement.getAttribute("mc-tab") == "tasks" && sel.length && sel.every(t => t.isCompleted)) {
      event.stopImmediatePropagation();
      event.preventDefault();
      reopenTasks(win, sel);
    }
  };
  toggleCmd?.addEventListener("command", onToggle, true);
  // Priorität/Fortschritt: Thunderbird will beim Öffnen alle Häkchen löschen
  // (command.checked = false wirkt bei <command> nicht) und setzt dann das
  // richtige – alte blieben stehen, mehrere Prioritäten bzw. 25 % und 50 %
  // zugleich angehakt. Vorher (Fenster, Einfangphase) alle entfernen
  const onMenuShowing = event => {
    const popup = event.target;
    if (!/^calendar-task-(priority|progress)-menupopup$/.test(popup?.getAttribute?.("is") || "")) {
      return;
    }
    for (const item of popup.children) {
      const id = item.getAttribute("command");
      (id && doc.getElementById(id))?.removeAttribute("checked");
      item.removeAttribute("checked");
    }
  };
  win.addEventListener("popupshowing", onMenuShowing, true);
  // „Sort by category“/„Change priority“ (Thunderbirds Texte) passen nicht:
  // es wird nichts sortiert – kurz „Category“ und „Priority“
  const renamed = [];
  for (const [id, text] of [["task-actions-category", "Category"], ["task-actions-priority", "Priority"]]) {
    const b = doc.getElementById(id);
    if (b) {
      renamed.push([b, b.getAttribute("data-l10n-id")]);
      b.removeAttribute("data-l10n-id");
      b.setAttribute("label", tr(text));
      b.setAttribute("tooltiptext", tr(text));
      b.setAttribute("aria-label", tr(text));
    }
  }
  // Kontextmenü: „Edit Task…“ ganz oben statt Thunderbirds „Open Task…“
  // (Entscheidung des Maintainers: so heißt der Eintrag, solange es den Dialog gibt)
  const editItem = doc.getElementById("task-context-menu-modify");
  const editPlace = editItem && [editItem.parentNode, editItem.nextSibling, editItem.getAttribute("data-l10n-id")];
  if (editItem) {
    editItem.removeAttribute("data-l10n-id");
    editItem.setAttribute("label", tr("Edit Task…"));
    editItem.parentNode.prepend(editItem);
  }
  schedule();
  restorers?.push(() => {
    toggleCmd?.removeEventListener("command", onToggle, true);
    saveFailedNotes.forEach(remove => remove());
    win.removeEventListener("popupshowing", onMenuShowing, true);
    if (editPlace) {
      const [parent, next, l10n] = editPlace;
      parent.insertBefore(editItem, next?.parentNode == parent ? next : null);
      if (l10n) {
        editItem.setAttribute("data-l10n-id", l10n);
        doc.l10n?.translateElements([editItem]);
      }
    }
    for (const [b, l10n] of renamed) {
      b.removeAttribute("aria-label");
      if (l10n) {
        b.setAttribute("data-l10n-id", l10n);
        doc.l10n?.translateElements([b]);
      }
    }
    for (const [name, orig] of wrapped) {
      tree[name] = orig;
    }
    tree.removeEventListener("select", onSelect);
    tree.removeEventListener("focus", onFocus);
    tree.removeEventListener("blur", onFocus);
    Services.prefs.removeObserver(TASK_VIEW_PREF, prefObs);
    filterField?.removeEventListener("input", schedule);
    fieldMo?.disconnect();
    win.clearInterval(timer);
    list.remove();
  });
}

// Aufgabenliste: Thunderbird löst die Liste von den Kalendern, sobald sie kurz
// nicht angezeigt wird (z. B. beim Ein-/Ausblenden der Today-Pane), verbindet
// sie beim erneuten Anzeigen aber nur beim allerersten Mal wieder – danach
// erschienen neue Aufgaben erst nach einem Bereichswechsel. Beim Wiederanzeigen
// daher neu verbinden (refresh() fügt den Beobachter hinzu und lädt die Liste).
function relinkTaskTree(win, restorers) {
  const tree = win.document.getElementById("calendar-task-tree");
  const proto = tree?.mTreeView && Object.getPrototypeOf(tree.mTreeView);
  if (!proto?.setTree || proto.__mcRelink) {
    return;
  }
  const orig = proto.setTree;
  proto.__mcRelink = true;
  proto.setTree = function (newTree) {
    const relink = !this.tree && newTree?.isInitialized;
    const result = orig.call(this, newTree);
    if (relink) {
      win.setTimeout(() => {
        try {
          if (this.tree == newTree) {
            newTree.refresh();
          }
        } catch (e) {
          log("task tree relink error", e);
        }
      }, 0);
    }
    return result;
  };
  restorers?.push(() => {
    proto.setTree = orig;
    delete proto.__mcRelink;
  });
}
