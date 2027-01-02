/* halo.spaces – Aufgaben: Details und Fenster (Teil der Experiment-API mailCards).
 *
 * Lädt implementation.js an der alten Stelle in dieselbe Umgebung (gemeinsamer
 * globaler Bereich der Experiment-API): Detailspalte (hookTaskView,
 * hookTaskInfo), Rückfragen (confirmReopen, confirmDeleteList, confirmDeleteContacts – absichtlich
 * var, der Test ersetzt sie), Archivieren und das eigene Aufgabenfenster (openTaskWindow)
 * stehen danach dort direkt zur Verfügung. Zur Ladezeit nur Namen nutzen, die
 * vorher schon da sind; Namen aus implementation.js (tr, log …) erst zur Laufzeit.
 * Eintrag „implementation.js in kleinere Teile zerlegen“, Schritt 2.
 */

"use strict";

function hookTaskView(win, restorers) {
  const doc = win.document;
  const details = doc.getElementById("calendar-task-details-container");
  const splitter = doc.getElementById("calendar-task-view-splitter");
  if (!details || !splitter || splitter.__mcTaskView) {
    return;
  }
  splitter.__mcTaskView = true;
  const apply = () => {
    try {
      applyTaskView(win);
    } catch (e) {
      log("task view error", e);
    }
  };
  // Kartenansicht (Details rechts): Ziehen am Teiler selbst – Thunderbirds
  // Teiler rechnet weiter mit Liste und Details untereinander und zog
  // verkehrt herum. Die Liste bleibt wie die Mailliste zwischen Mindest- und
  // Höchstbreite, Doppelklick stellt die Standardbreite her
  const listOf = () => doc.getElementById(doc.documentElement.hasAttribute("mc-task-list") ? "mcTaskCards" : "calendar-task-tree");
  const setListWidth = want => {
    const list = listOf()?.getBoundingClientRect();
    const box = details.parentElement.getBoundingClientRect();
    if (!list?.width || !box.width) {
      return;
    }
    const lw = Math.max(TASK_LIST_MIN, Math.min(TASK_LIST_MAX, want));
    // Details nehmen den Rest (Teiler 1 px), aber nie unter 300 px
    const dw = Math.max(300, Math.round(box.right - list.left - lw - 1));
    details.style.width = `${dw}px`;
    return dw;
  };
  const onSideDown = event => {
    if (event.button != 0 || !doc.documentElement.hasAttribute("mc-task-side")) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    const list = listOf()?.getBoundingClientRect();
    if (!list?.width) {
      return;
    }
    const rtl = win.getComputedStyle(details).direction == "rtl" ? -1 : 1;
    const x0 = event.screenX, w0 = list.width;
    details.__mcDragging = true;
    // „+“ und die Aktionsknöpfe rechts davon stehen über den Details – sie
    // folgen dem Teiler (die Ausrichtung beobachtet die Liste nicht)
    const move = e => {
      setListWidth(w0 + (e.screenX - x0) * rtl);
      enhancer?.sideEdgeUpdaters?.forEach(fn => fn());
    };
    const up = () => {
      win.removeEventListener("mousemove", move, true);
      win.removeEventListener("mouseup", up, true);
    };
    win.addEventListener("mousemove", move, true);
    win.addEventListener("mouseup", up, true);
  };
  const onSideDbl = event => {
    if (!doc.documentElement.hasAttribute("mc-task-side")) {
      return;
    }
    event.preventDefault();
    const wd = setListWidth(Services.prefs.getIntPref(LIST_WIDTH_PREF, LIST_WIDTH_DEFAULT));
    if (wd) {
      Services.prefs.setIntPref(TASK_DETAILS_WIDTH_PREF, wd);
      details.__mcDragged = true;
      enhancer?.offsetUpdaters?.forEach(fn => fn());
    }
  };
  splitter.addEventListener("mousedown", onSideDown, true);
  splitter.addEventListener("dblclick", onSideDbl, true);
  // Greifzone in der Toolbar-Zeile (#mcTopGrip): derselbe Weg; preventDefault am „pointerdown“ unterdrückte dort
  // die Mausereignisse, denen das Ziehen folgt
  win.__mcTaskSideDown = event => onSideDown({ button: event.button, screenX: event.screenX, preventDefault() {}, stopPropagation() {} });
  // Breite der Details merken, wenn der Teiler in der Kartenansicht gezogen
  // wurde; die neue Listenbreite gilt dann wie im Adressbuch auch für die Mail
  // (__mcDragged liest die Ausrichtung der Toolbar)
  const onDown = () => (details.__mcDragging = true);
  const onUp = () => win.setTimeout(() => {
    if (!details.__mcDragging) {
      return;
    }
    delete details.__mcDragging;
    if (doc.documentElement.hasAttribute("mc-task-side")) {
      const wd = Math.round(details.getBoundingClientRect().width);
      if (wd >= 300) {
        Services.prefs.setIntPref(TASK_DETAILS_WIDTH_PREF, wd);
        details.__mcDragged = true;
      }
    }
  }, 0);
  splitter.addEventListener("mousedown", onDown);
  splitter.addEventListener("mouseup", onUp);
  win.addEventListener("mouseup", onUp, true);
  const ro = new win.ResizeObserver(() => apply());
  ro.observe(details.parentElement);
  const prefObs = () => {
    apply();
    syncTaskListFilter(win);
  };
  Services.prefs.addObserver(TASK_VIEW_PREF, prefObs);
  // geschlossenes Hauptfenster: gleich austragen, nicht erst beim Deaktivieren
  win.addEventListener("unload", () => Services.prefs.removeObserver(TASK_VIEW_PREF, prefObs), { once: true });
  apply();
  restorers?.push(() => {
    ro.disconnect();
    splitter.removeEventListener("mousedown", onSideDown, true);
    splitter.removeEventListener("dblclick", onSideDbl, true);
    splitter.removeEventListener("mousedown", onDown);
    splitter.removeEventListener("mouseup", onUp);
    win.removeEventListener("mouseup", onUp, true);
    Services.prefs.removeObserver(TASK_VIEW_PREF, prefObs);
    delete splitter.__mcTaskView;
    delete win.__mcTaskSideDown;
    // Tabelle wiederherstellen (Spalten, Details unten), die Wahl bleibt gemerkt
    applyTaskView(win, "table");
  });
}

// Fenstertitel einer Rückfrage leeren, wenn er die sichtbare Überschrift
// (#infoTitle) wiederholt; gibt true zurück, wenn er geleert wurde
function dropRepeatedTitle(w) {
  const doc = w.document;
  const head = doc.getElementById("infoTitle");
  const same = (a, b) => a.replace(/\s+/g, " ").trim() == b.replace(/\s+/g, " ").trim();
  if (!head || head.hidden || !doc.title || !same(head.textContent, doc.title)) {
    return false;
  }
  doc.title = "";
  return true;
}

// Erledigte Aufgaben wieder öffnen: erst kurz nachfragen (Karte wie die
// übrigen Rückfragen), dann wie neu – nicht erledigt, 0 %, ohne Erledigt-Datum.
// Über Thunderbirds Transaktion, damit Rückgängig geht
// (eigene Funktion: der Test ersetzt sie, Marionette schlösse den Dialog selbst)
var confirmReopen = async (win, n) => {
  const flags = Services.prompt.BUTTON_POS_0 * Services.prompt.BUTTON_TITLE_IS_STRING +
    Services.prompt.BUTTON_POS_1 * Services.prompt.BUTTON_TITLE_CANCEL;
  const result = await Services.prompt.asyncConfirmEx(win.browsingContext.top, Services.prompt.MODAL_TYPE_WINDOW,
    n == 1 ? tr("Reopen task?") : tr("Reopen {n} tasks?", { n }),
    tr("The task will be open again, as if it were new."), flags, tr("Reopen"), null, null, null, false);
  return result.getProperty("buttonNumClicked") == 0;
};
// Rückfrage „Delete“ einer Liste (Karte wie die übrigen Rückfragen); Ergebnis
// wie Thunderbirds confirmEx: 0 = erster Knopf, 1 = Abbrechen, 2 = „Delete“
// bei „both“ (eigene Funktion: der Test ersetzt sie, Marionette schlösse den
// Dialog selbst)
var confirmDeleteList = async (win, kind, text) => {
  const P = Services.prompt;
  let flags = P.BUTTON_POS_0 * P.BUTTON_TITLE_IS_STRING + P.BUTTON_POS_1 * P.BUTTON_TITLE_CANCEL;
  if (kind == "delete") {
    flags += P.BUTTON_DELAY_ENABLE;
  } else if (kind == "both") {
    flags += P.BUTTON_POS_2 * P.BUTTON_TITLE_IS_STRING;
  }
  const result = await P.asyncConfirmEx(win.browsingContext.top, P.MODAL_TYPE_WINDOW, tr("Delete List"), text, flags,
    tr(kind == "delete" ? "Delete" : "Unsubscribe"), null, kind == "both" ? tr("Delete") : null, null, false);
  return result.getProperty("buttonNumClicked");
};
// Rückfrage „Kontakt löschen“ mit mitgelöschten Dubletten (eigene Funktion:
// der Test ersetzt sie, Marionette schlösse den Dialog selbst); true = löschen
var confirmDeleteContacts = async (win, title, text) =>
  Services.prompt.confirmEx(win, title, text, Ci.nsIPromptService.STD_YES_NO_BUTTONS, null, null, null, null, {}) === 0;
// Zustand einer Aufgabe über den Standard-Status (RFC 5545): 0 offen, 1 in
// Arbeit, 2 erledigt. Prozentwerte anderer Programme zählen beim Lesen mit
// (auch NEEDS-ACTION mit 30 % ist „in Arbeit“)
function taskStage(task) {
  if (task.isCompleted || task.status == "COMPLETED" || task.percentComplete >= 100) {
    return 2;
  }
  return task.status == "IN-PROCESS" || task.percentComplete > 0 ? 1 : 0;
}

// Die drei Zustände in der Oberfläche statt Prozent (Maintainer 11.11.2026,
// Fortschrittsbalken „Durch drei Zustände ersetzen“): [Kennung, Text] je
// Stufe von taskStage – Karte, Kanban-Spalten, Detailzeile und Menü „Status“
const TASK_STAGES = [["open", "Open|tasks"], ["progress", "In Progress"], ["done", "Completed"]];
// abgesagt (und nicht erledigt): steht grau unter Completed (designer
// 22.12.2026, D5), die gespeicherten Werte bleiben unverändert
const isTaskCancelled = task => task?.status == "CANCELLED" && !task.isCompleted;
// Stufe für die Anzeige: Abgesagte zählen zu Completed (taskStage gäbe 0 oder 1)
const taskShownStage = task => (isTaskCancelled(task) ? 2 : taskStage(task));

// Zustand setzen (auf einer Kopie): geschrieben werden nur erlaubte Werte.
// „In Arbeit“ behält einen Prozentwert unter 100, sonst 50 % – Thunderbirds
// Filter erkennt „in Arbeit“ nur an einem Wert über 0
function setTaskStage(item, k) {
  if (k == 2) {
    item.isCompleted = true;
    return;
  }
  const pct = item.isCompleted ? 0 : item.percentComplete || 0;
  item.isCompleted = false; // (entfernt STATUS, PERCENT-COMPLETE und COMPLETED)
  item.status = k == 1 ? "IN-PROCESS" : "NEEDS-ACTION";
  if (k == 1) {
    item.percentComplete = pct > 0 && pct < 100 ? pct : 50;
  }
}

// Absagen behält einen Prozentwert unter 100 (auch zuvor erledigt: erst
// „nicht erledigt“, sonst bliebe die Aufgabe über Datum und 100 % erledigt)
function setTaskCancelled(item) {
  const pct = item.percentComplete;
  item.isCompleted = false;
  item.status = "CANCELLED";
  if (pct > 0 && pct < 100) {
    item.percentComplete = pct;
  }
}

// Aufgaben, deren Änderung die Liste abgelehnt hat: Hinweis unten im Hauptfenster, einer je Liste
function showTasksNotSaved(win, tasks) {
  const lists = new Map();
  for (const t of tasks) {
    lists.set(t.calendar, [...(lists.get(t.calendar) || []), t]);
  }
  for (const [calendar, group] of lists) {
    try {
      const w = win.specialTabs ? win : Services.wm.getMostRecentWindow("mail:3pane");
      if (w) {
        // Anführungszeichen stehen nur um einen Titel, nie um eine Anzahl
        group.length == 1 ? showSaveFailed(w, group[0].title || "", calendar)
          : showSaveFailed(w, "", calendar, null, tr("{n} tasks couldn’t be saved to “{calendar}”.", { n: group.length, calendar: calendar.name }));
      }
    } catch (e) {
      log("task save notice error", String(e).slice(0, 160));
    }
  }
}

async function reopenTasks(win, tasks) {
  const done = tasks.filter(t => t?.isCompleted);
  if (!done.length) {
    return false;
  }
  if (!await confirmReopen(win, done.length)) {
    return true;
  }
  const failed = [];
  if (typeof win.doTransaction != "function") {
    // (Fenster ohne Thunderbirds Transaktion: wie bisher direkt)
    for (const task of done) {
      try {
        const copy = task.clone();
        copy.isCompleted = false;
        copy.percentComplete = 0;
        copy.completedDate = null;
        await task.calendar.modifyItem(copy, task);
      } catch (e) {
        log("reopen task error", e);
        failed.push(task);
      }
    }
    showTasksNotSaved(win, failed);
    return true;
  }
  // (über die Speicher-Reihe, auf frischem Stand: eine Änderung davor geht nicht verloren)
  await Promise.all(done.map(task => saveTaskChange(win, task, cur => {
    if (!cur?.isCompleted) {
      return null; // inzwischen gelöscht oder schon offen
    }
    const copy = cur.clone();
    copy.isCompleted = false;
    copy.percentComplete = 0;
    copy.completedDate = null;
    return { item: copy, old: cur, calendar: copy.calendar };
  }).catch(e => {
    log("reopen task error", e);
    failed.push(task);
  })));
  showTasksNotSaved(win, failed);
  return true;
}

// Aufgaben archivieren bzw. zurückholen (on = true/false): Merkmal setzen oder
// entfernen, als eine rückgängig machbare Änderung; bei Serien die ganze Serie.
// Schreibgeschützte Listen bleiben unverändert. Ergebnis: Anzahl geänderter Aufgaben
async function archiveTasks(win, tasks, on) {
  const seen = new Set();
  const jobs = [], items = [], failed = [];
  let n = 0;
  // (den Stapel nicht offen halten, bis der Server geantwortet hat: sonst landete alles Weitere darin)
  const commit = sharedUndoStep(win);
  for (const task of tasks || []) {
    const item = task?.parentItem || task;
    if (!item?.isTodo?.() || seen.has(item.hashId) || isTaskArchived(item) == on || item.calendar?.readOnly) {
      continue;
    }
    seen.add(item.hashId);
    items.push(item);
    const change = cur => {
      if (!cur || isTaskArchived(cur) == on || cur.calendar?.readOnly) {
        return null;
      }
      const copy = cur.clone();
      if (on) {
        copy.setProperty(TASK_ARCHIVED_PROP, "1");
      } else {
        copy.deleteProperty(TASK_ARCHIVED_PROP);
        // (U13bA) Verpasstes nicht nachholen: alles bis jetzt gilt als bestätigt, Künftiges meldet sich wieder
        // (ohne Zone als zweiten Wert: sonst nähme Thunderbird die örtliche Uhrzeit wörtlich als UTC)
        const { cal } = ChromeUtils.importESModule("resource:///modules/calendar/calUtils.sys.mjs");
        copy.alarmLastAck = cal.dtz.jsDateToDateTime(new Date());
      }
      return { item: copy, old: cur, calendar: copy.calendar };
    };
    // (über die Speicher-Reihe: eine Änderung davor, z. B. Complete, geht nicht verloren, ein Fehler wird gezählt)
    jobs.push(typeof win.doTransaction == "function"
      ? saveTaskChange(win, item, change, commit)
      : Promise.resolve().then(() => item.calendar.modifyItem(change(item).item, item)));
  }
  for (const [i, r] of (await Promise.allSettled(jobs)).entries()) {
    if (r.status == "fulfilled") {
      n++;
    } else {
      failed.push(items[i]);
      log("archive task error", r.reason);
    }
  }
  showTasksNotSaved(win, failed);
  return n;
}

// Archivieren im Bereich Aufgaben wie im Mail-Bereich: Eintrag „Archive“ im
// Kontextmenü der Aufgaben (bei lauter archivierten „Unarchive“), Taste A in
// der Liste. Archivierte Aufgaben zeigt nur die Ansicht „Archived“ – auch die
// Today-Pane und alle übrigen Aufgabenlisten (Thunderbirds calFilter) lassen
// sie weg, so stehen sie auch im Kanban-Board nicht mehr unter „Completed“
function hookTaskArchive(win, restorers) {
  const doc = win.document;
  const proto = win.calFilter?.prototype;
  const menu = doc.getElementById("taskitem-context-menu");
  if (!proto?.propertyFilter || proto.__mcArchive || !menu) {
    return;
  }
  const origFilter = proto.propertyFilter;
  proto.propertyFilter = function (item) {
    const result = origFilter.call(this, item);
    return result && (!isTaskArchived(item) || !!this.mFilterProperties?.onfilter?.mcArchived);
  };
  proto.__mcArchive = true;
  const selected = () => {
    try {
      return win.getSelectedTasks?.() || [];
    } catch {
      return [];
    }
  };
  const run = tasks => {
    const action = archiveAction(tasks.map(t => isTaskArchived(t?.parentItem || t)));
    if (action) {
      archiveTasks(win, tasks, action == "archive").catch(e => log("archive tasks", e));
    }
  };
  const item = doc.createXULElement("menuitem");
  item.id = "mcTaskContextArchive";
  item.addEventListener("command", () => run(selected()));
  const anchor = doc.getElementById("calendar-context-markcompleted");
  if (anchor?.parentNode == menu) {
    anchor.after(item);
  } else {
    menu.append(item);
  }
  const onShowing = event => {
    if (event.target != menu) {
      return;
    }
    const tasks = selected();
    const action = archiveAction(tasks.map(t => isTaskArchived(t?.parentItem || t)));
    item.hidden = !action;
    item.setAttribute("label", tr(action == "unarchive" ? "Unarchive" : "Archive"));
    item.disabled = tasks.every(t => (t?.parentItem || t)?.calendar?.readOnly);
  };
  menu.addEventListener("popupshowing", onShowing);
  // Taste A wie im Mail-Bereich (ohne Umschalt- und Befehlstasten)
  const tree = doc.getElementById("calendar-task-tree");
  const onKey = event => {
    if (!isArchiveKey(event)) {
      return;
    }
    const tasks = tree.selectedTasks || [];
    if (tasks.length) {
      event.preventDefault();
      event.stopPropagation();
      run(tasks);
    }
  };
  tree?.addEventListener("keydown", onKey);
  // für den automatischen Test
  win.__mcArchiveTasks = (tasks, on) => archiveTasks(win, tasks, on);
  restorers?.push(() => {
    proto.propertyFilter = origFilter;
    delete proto.__mcArchive;
    menu.removeEventListener("popupshowing", onShowing);
    tree?.removeEventListener("keydown", onKey);
    item.remove();
    delete win.__mcArchiveTasks;
  });
}

// Kartenansicht der Aufgaben wie die Mail-Karten: Thunderbirds Liste (XUL-Baum)
// kann keine zweizeiligen, runden Zeilen – darüber liegt deshalb eine eigene
// Liste aus Karten (Kreis + Titel, darunter Fälligkeit, Kalender, Kategorien).
// Auswahl, Tastatur, Kontextmenü und Befehle bleiben bei Thunderbirds Liste
// (sie behält den Fokus und liegt unsichtbar darunter); die Karten zeigen nur
// deren Inhalt und Auswahl und geben Klicks an sie weiter.
// Aufgaben: Detailspalte wie das Info-Fenster von Apple Erinnerungen – Titel
// und Notiz (Thunderbirds Elemente) als hellgraue Kopfkarte, darunter
// Abschnitte „Date & Time“, „Organisation“, Priorität/Fortschritt und „Place“
// als graue Gruppen: feines Symbol, Bezeichnung links, Wert rechts, leer grau
// „None“. Nur Anzeige (Bearbeiten weiter per Doppelklick bzw. Menüs);
// Thunderbirds Zeilen bleiben im Dokument, das CSS blendet sie aus
// Die Ansicht einer Aufgabe (Kopfkarte, Abschnitte, Bearbeiten in Ort und Stelle)
// läuft in der Detailspalte des Hauptfensters und – mit `solo` (tree: Objekt mit
// currentTask, close: schließt das Fenster) – im eigenen Aufgabenfenster
// (openTaskWindow), das dieselben Elemente nachbaut. Rückgabe bei solo: refresh()
// Antwort der Rückfrage bei Vorkommen (Thunderbirds calendar-occurrence-prompt):
// 1 nur dieses Vorkommen, 3 alle (die Serie), 0 Abbrechen; 2 („dieses und alle
// folgenden“) blendet Thunderbird aus und führt es nicht aus – gilt als Abbrechen
function occurrenceScope(answer) {
  return answer == 1 ? "occurrence" : answer == 3 ? "series" : null;
}

// Umfang einer Änderung in den Aufgaben-Details: "series", "occurrence" oder "ask" (Rückfrage).
// closing: das Fenster schließt gerade – dann nie fragen, nur dieses Vorkommen speichern
function saveScope(series, occurrence, closing, isOccurrence) {
  if (series) {
    return "series";
  }
  return occurrence || closing || !isOccurrence ? "occurrence" : "ask";
}

// Datum der Serie, wenn bei „Alle Vorkommen“ das Datum eines Vorkommens geändert
// wurde (Wanduhrzeiten in ms): wie Apple um dieselbe Spanne verschoben statt auf
// den Tag des Vorkommens gesetzt; entfernt bleibt entfernt, fehlte es (bei der
// Serie oder dem Vorkommen), gilt der neue Wert
function shiftSeriesTime(series, occOld, occNew) {
  if (occNew == null) {
    return null;
  }
  if (series == null || occOld == null) {
    return occNew;
  }
  return series + (occNew - occOld);
}

// Thunderbird-Datum als Date mit denselben Feldern in Thunderbirds Zeitzone (Anzeige und
// Eingabefelder der Aufgaben; nicht derselbe Zeitpunkt, siehe wallDate). cal wird übergeben,
// es gibt es nur innerhalb der Funktionen
function zoneDate(cal, dt) {
  return wallDate(dt.isDate ? dt : dt.getInTimezone(cal.dtz.defaultTimezone));
}
// jetzt, nach der Uhr in Thunderbirds Zeitzone
function zoneNow(cal) {
  return wallDate(cal.dtz.now());
}
// zurück: die Felder eines solchen Date als Thunderbird-Datum in Thunderbirds Zeitzone
function fromZoneDate(cal, js, isDate) {
  const dt = cal.createDateTime();
  dt.resetTo(js.getFullYear(), js.getMonth(), js.getDate(), isDate ? 0 : js.getHours(), isDate ? 0 : js.getMinutes(), 0,
    isDate ? cal.dtz.floating : cal.dtz.defaultTimezone);
  dt.isDate = isDate;
  return dt;
}

// Wiederholung ohne Start und Fälligkeit bricht Thunderbirds Berechnung des nächsten
// Vorkommens ab (und damit das Einlesen der Aufgaben des Kalenders). Nach dem Ändern
// einer Aufgabe: "ok" (nichts zu tun), "drop" (Serie: Wiederholung entfernen, es bleibt
// eine einzelne Aufgabe ohne Datum) oder "refuse" (ein einzelnes Vorkommen darf nicht
// ohne beide Daten bleiben)
function datelessFix(recurring, isOccurrence, hasStart, hasDue) {
  if (!recurring || hasStart || hasDue) {
    return "ok";
  }
  return isOccurrence ? "refuse" : "drop";
}

// Wiederholung einer Aufgabe nur mit Fälligkeit: Thunderbird gibt jedem Vorkommen das Datum
// als Start und eine eigene Fälligkeit nur bei Start und Fälligkeit; ohne Start bliebe die
// erste Fälligkeit an allen Vorkommen (alle überfällig). "copyDue": Start auf die Fälligkeit
// setzen (wie Thunderbirds Fenster), sonst "ok"
function repeatStartFix(hasStart, hasDue) {
  return !hasStart && hasDue ? "copyDue" : "ok";
}

// Umschalter „Event | Task“ im großen Dialog, Aufgabe › Termin: Beginn ist der Start der Aufgabe, sonst ihre
// Fälligkeit; die Fälligkeit wird nur dann das Ende, wenn sie nach dem Start liegt (sonst Thunderbirds Vorgabe)
function eventSpanOfTask(entry, due) {
  return { start: entry || due || null, end: entry && due && due.compare(entry) > 0 ? due : null };
}

// Die eine schlichte Regel einer Wiederholung (kein Zusatztermin daneben, je Angabe höchstens ein Wochentag,
// Monatstag usw.), sonst null: nur sie zeigt „Repeat“ als „Every week“ usw., alles andere als „Custom“.
// rules: Einträge der Wiederholung ohne die gestrichenen Vorkommen
function repeatPlain(rules) {
  const r = rules.length == 1 ? rules[0] : null;
  if (!r || typeof r.interval != "number") {
    return null; // (ein Zusatztermin hat keinen Abstand)
  }
  const many = ["BYDAY", "BYMONTHDAY", "BYMONTH", "BYYEARDAY", "BYWEEKNO", "BYSETPOS"].some(part => {
    try {
      return (r.getComponent?.(part) || []).length > 1;
    } catch {
      return false; // gewollt: Angabe passt nicht zur Art der Regel
    }
  });
  return many ? null : r;
}

// Neue schlichte Regel in die vorhandene Wiederholung der Serie it: nur die Regel(n) werden getauscht; geänderte
// (z. B. erledigte) und gestrichene Vorkommen sowie Zusatztermine bleiben (wie Thunderbirds Dialog). Das Ende der
// bisherigen Regel (bis Datum bzw. Anzahl) geht mit. make(text): Regel aus iCalendar-Text; Info: Klasse CalRecurrenceInfo
function swapRepeatRule(it, type, make, Info) {
  const info = it.recurrenceInfo ? it.recurrenceInfo.clone() : new Info(it);
  const rule = make(`RRULE:FREQ=${type}`);
  // (getRecurrenceItems gibt Thunderbirds eigene Liste heraus: von hinten löschen)
  const items = info.getRecurrenceItems();
  let old = null;
  for (let i = items.length - 1; i >= 0; i--) {
    if (!items[i].isNegative && typeof items[i].interval == "number") {
      old = items[i];
      info.deleteRecurrenceItemAt(i);
    }
  }
  if (old?.isFinite) {
    if (old.isByCount) {
      rule.count = old.count;
    } else if (old.untilDate) {
      rule.untilDate = old.untilDate.clone();
    }
  }
  info.insertRecurrenceItemAt(rule, 0);
  info.item = it;
  it.recurrenceInfo = info;
}

// Aufgabe mit Wiederholung, aber ohne Start und Fälligkeit (recurrenceStartDate fehlt):
// Thunderbirds getNextOccurrence bricht dann ab, also gar nicht erst aufrufen
function datelessSeries(item) {
  return !!(item && item.recurrenceInfo && !item.recurrenceStartDate);
}

// Änderungen an derselben Aufgabe nacheinander speichern: Bis ein langsamer Server
// geantwortet hat, zeigt die Liste noch den alten Stand; eine zweite Änderung auf dieser
// Grundlage nähme die erste zurück (oder löste eine falsche Konfliktfrage aus). Je Aufgabe
// (Kalender und id, für alle Fenster gemeinsam) eine Kette; dieselbe id in einer anderen Liste
// ist eine andere Aufgabe. moves: Kalender-id → Kalender, in den die Aufgabe seither gezogen ist;
// „Move to List“ kann noch laufen, dann gehört auch der Schlüssel der neuen Liste zur Kette
const TASK_SAVES = new Map();
const taskSaveKey = (id, calendar) => `${calendar?.id}:${id}`;
// so lange wartet die nächste Änderung höchstens auf eine Antwort des Servers
const TASK_SAVE_WAIT_MS = 30000;

// job(calendar, waited, moving) läuft, sobald die vorige Änderung fertig, gescheitert oder
// waitMs ohne Antwort ist; gibt er einen Kalender zurück, liegt die Aufgabe ab dann dort.
// moving(ziel) meldet einen Umzug vor dem Speichern: Änderungen in der neuen Liste warten dann auch.
// Rückgabe: Versprechen dieses Auftrags (auch sein Fehler)
function queueTaskSave(id, calendar, job, waitMs = TASK_SAVE_WAIT_MS) {
  const key = taskSaveKey(id, calendar);
  const chain = TASK_SAVES.get(key) || { moves: new Map(), keys: new Set([key]), tail: null };
  const waited = !!chain.tail;
  let timer = null;
  const moving = target => {
    const to = taskSaveKey(id, target);
    // (nicht, wenn dort schon eine gleichnamige Aufgabe speichert oder diese Kette nach Ablauf der Frist zu Ende ist)
    if (!TASK_SAVES.has(to) && TASK_SAVES.get(key) == chain) {
      chain.keys.add(to);
      TASK_SAVES.set(to, chain);
    }
  };
  const run = async () => {
    const from = chain.moves.get(calendar?.id) || calendar;
    const moved = await job(from, waited, moving);
    if (moved && moved != from) {
      for (const [old, at] of chain.moves) {
        if (at.id == from?.id) {
          chain.moves.set(old, moved);
        }
      }
      chain.moves.set(from?.id, moved);
    }
  };
  // (die Frist zählt ab dem Beginn des Auftrags, nicht ab dem Einreihen)
  let giveUp;
  const expired = new Promise(resolve => (giveUp = resolve));
  const start = () => {
    timer = setTimeout(giveUp, waitMs);
    return run();
  };
  const done = waited ? chain.tail.then(start) : start();
  const tail = Promise.race([done.catch(() => {}), expired]).then(() => { // gewollt: den Fehler bekommt der Aufrufer über done
    clearTimeout(timer);
    if (chain.tail == tail) {
      chain.keys.forEach(k => TASK_SAVES.delete(k));
    }
  });
  chain.tail = tail;
  TASK_SAVES.set(key, chain);
  return done;
}

// Frischer Stand einer Aufgabe aus ihrem Kalender; null, wenn sie inzwischen gelöscht ist.
// Vorkommen einer Serie: dasselbe Vorkommen der frischen Serie (wurde die Serie seither
// verschoben, um dieselbe Spanne wie Thunderbirds Ausnahmen); ist aus der Serie eine
// einzelne Aufgabe geworden, diese
async function currentTaskState(task, calendar) {
  const fresh = await calendar.getItem(task.id);
  if (!fresh || !task.recurrenceId || !fresh.recurrenceInfo) {
    return fresh || null;
  }
  const info = fresh.recurrenceInfo;
  let rid = task.recurrenceId;
  const from = task.parentItem?.recurrenceStartDate, to = fresh.recurrenceStartDate;
  if (from && to && from.isDate != to.isDate) {
    // (ganztägig ein- oder ausgeschaltet: ganze Tage zählen, Uhrzeit der Serie)
    const day = dt => {
      const x = dt.clone();
      x.isDate = true;
      return x;
    };
    rid = day(rid.isDate ? rid : rid.getInTimezone(from.timezone));
    rid.addDuration(day(to).subtractDate(day(from)));
    if (!to.isDate) {
      rid.isDate = false;
      rid.timezone = to.timezone;
      rid.hour = to.hour;
      rid.minute = to.minute;
      rid.second = to.second;
    }
  } else if (from && to && from.compare(to) != 0) {
    // (gerechnet wie Thunderbirds onStartDateChange, damit vorhandene Ausnahmen passen)
    const { cal } = ChromeUtils.importESModule("resource:///modules/calendar/calUtils.sys.mjs");
    const diff = to.getInTimezone(cal.dtz.UTC).subtractDate(from.getInTimezone(cal.dtz.UTC));
    rid = (rid.isDate ? rid : rid.getInTimezone(to.timezone)).clone();
    rid.addDuration(diff);
  }
  if (info.getRecurrenceItems().some(x => x.isNegative && x.date?.compare(rid) == 0)) {
    return null;
  }
  return info.getOccurrenceFor(rid) || null;
}

// Eine Änderung an einer Aufgabe speichern: der Reihe nach und immer auf dem frischen Stand.
// change(stand) gibt { item, old, calendar } für Thunderbirds Transaktion oder null (nichts
// zu speichern); stand ist null, wenn die Aufgabe inzwischen gelöscht ist. commit: statt win.doTransaction
// (sharedUndoStep); gleich gemerkt, das Aufgabenfenster kann schon zu sein, wenn der Auftrag an die Reihe kommt
function saveTaskChange(win, task, change, commit = win.doTransaction) {
  return queueTaskSave(task.id, task.calendar, async (calendar, waited, moving) => {
    let state;
    try {
      state = await currentTaskState(task, calendar);
    } catch (e) {
      // (nicht lesbar: der gezeigte Stand – nur, wenn keine eigene Änderung davor lag, die er nicht kennt)
      if (waited) {
        throw e;
      }
      log("task fresh state error", e);
      state = task;
    }
    const next = change(state);
    if (!next) {
      return null;
    }
    if (next.calendar != calendar) {
      moving(next.calendar);
    }
    await commit("modify", next.item, next.calendar, next.old, null);
    if (next.calendar != calendar) {
      await moveNoteDrafts(task.id, calendar, next.calendar);
    }
    return next.calendar;
  });
}

// Getippte Notizen, die noch nicht gespeichert sind, je Aufgabe (hashId) und für alle Fenster, bis Thunderbird endet:
// { item, hashId, inner, text, formatted, image, shown, base, stored, sent, failed }. shown: Markup, mit dem sie in der
// Notiz steht; base: der gespeicherte Inhalt dazu; stored: gespeicherte Notiz (noteOf), auf der das Getippte beruht;
// sent: die Notiz, wie sie gespeichert werden sollte; failed: Speichern gescheitert, die Notiz zeigt dann das Getippte
// statt des Gespeicherten
const NOTE_DRAFTS = new Map();
// offene Ansichten: bekommen die hashId, sobald das Speichern ihrer Notiz gescheitert ist
const NOTE_VIEWS = new Set();
const noteOf = item => JSON.stringify([item.descriptionText || "", item.descriptionHTML || ""]);

// Markup einer Notiz als Elemente, mit Thunderbirds Filter bereinigt (kein Skript, keine Ereignisse, keine Formulare), aber
// anders als in seiner Anzeige samt Bildern und Stilen. Das Dokument dazu ruht: darin lädt auch kein Bild
function parseNote(html, ndoc) {
  const utils = Cc["@mozilla.org/parserutils;1"].getService(Ci.nsIParserUtils);
  const box = ndoc.implementation.createHTMLDocument("").createElement("div");
  box.append(utils.parseFragment(html, utils.SanitizerDropForms | utils.SanitizerAllowStyle, false, Services.io.newURI(ndoc.baseURI), box));
  return box;
}

// Thunderbirds Anzeige wirft Bilder aus der Notiz (textToHtmlDocumentFragment, SanitizerDropMedia); wer dann ein Wort
// ändert, speicherte sie ohne ihre Bilder. Deshalb hier dieselbe bereinigte Notiz samt Bildern: eingebettete (data:) sind
// zu sehen, die Adresse aller anderen wartet in data-mc-src (nichts lädt aus dem Netz), setNote() schreibt sie zurück.
// Übernommen werden nur die Merkmale unten, nie das fremde Element selbst (das Dokument hat Rechte der Erweiterung).
// null: die Notiz hat kein Bild, Thunderbirds Anzeige stimmt
function noteWithImages(cal, item, ndoc) {
  const html = item.descriptionHTML || "";
  if (!/<img\b/i.test(html)) {
    return null;
  }
  const source = parseNote(html, ndoc);
  const imgs = [...source.querySelectorAll("img")];
  // (Platzhalter aus privaten Zeichen: sie überstehen das Bereinigen als Text)
  imgs.forEach((img, i) => {
    img.before(`\uE000${i}\uE001`);
    img.remove();
  });
  const image = from => {
    const src = from.getAttribute("src") || "";
    const img = ndoc.createElement("img");
    img.setAttribute(/^data:image\//i.test(src) ? "src" : "data-mc-src", src);
    for (const name of ["alt", "title", "width", "height"]) {
      from.hasAttribute(name) && img.setAttribute(name, from.getAttribute(name));
    }
    return img;
  };
  const place = node => {
    for (const child of [...node.childNodes]) {
      if (child.nodeType != 3) {
        place(child);
      } else if (child.data.includes("\uE000")) {
        const parts = child.data.split(/\uE000(\d+)\uE001/).map((part, i) => (i % 2 && imgs[part] ? image(imgs[part]) : part));
        child.before(...parts.filter(part => part !== ""));
        child.remove();
      }
    }
  };
  const shown = cal.view.textToHtmlDocumentFragment("", ndoc, source.innerHTML);
  place(shown);
  return shown;
}

// Links einer gezeigten Notiz öffnen im Browser, beim Bearbeiten nicht
function hookNoteLinks(root, ndoc) {
  for (const a of root.querySelectorAll("a")) {
    a.addEventListener("click", event => {
      event.preventDefault();
      if (event.isTrusted && ndoc.designMode != "on") {
        try {
          openTaskLink(a.getAttribute("href"));
        } catch {} // Kandidat fürs Protokoll: Klick ohne Wirkung, der Nutzer merkt es
      }
    });
  }
}

// Getippte Notiz in die Aufgabe schreiben
function setNote(item, { inner, text, formatted, image }) {
  if (!formatted || !(text.trim() || image)) { // (ein Bild ohne Text ist keine leere Notiz)
    item.descriptionText = text;
    return;
  }
  const html = inner.replace(/<img\b(?:"[^"]*"|[^">])*>/gi, tag => tag.replace(' data-mc-src="', ' src="'));
  item.descriptionHTML = html;
  if (!image) {
    return;
  }
  // Thunderbird hängt das Markup an den Text, den es daraus gewinnt. Ein Bild allein ergibt keinen, dann wäre die Notiz leer
  if (!item.descriptionText) {
    item.setProperty("DESCRIPTION", tr("Image"));
    item.setPropertyParameter("DESCRIPTION", "ALTREP", `data:text/html,${encodeURIComponent(html)}`);
  }
  if (!/<img\b/i.test(item.descriptionHTML || "")) {
    throw new Error("note image lost"); // (lieber nicht speichern: das Getippte bleibt stehen, die alte Notiz auch)
  }
}

// „Move to List“: die hashId enthält den Kalender, ungespeicherte Notizen ziehen deshalb mit um (bei einer Serie die
// aller Vorkommen), sonst fände die Aufgabe in der neuen Liste ihr Getipptes nicht
async function moveNoteDrafts(id, from, to) {
  for (const draft of [...NOTE_DRAFTS.values()].filter(x => x.item.id == id && x.item.calendar.id == from.id)) {
    try {
      const moved = await currentTaskState(draft.item, to);
      if (!moved || NOTE_DRAFTS.get(draft.hashId) != draft) {
        continue;
      }
      NOTE_DRAFTS.delete(draft.hashId);
      Object.assign(draft, { item: moved, hashId: moved.hashId });
      NOTE_DRAFTS.set(draft.hashId, draft);
      if (draft.failed) {
        NOTE_VIEWS.forEach(show => show(draft.hashId));
      }
    } catch (e) {
      log("task note move error", e);
    }
  }
}

// Löschen über dieselbe Reihe und auf frischem Stand: eine Änderung, die noch gespeichert wird, brächte die Aufgabe
// sonst zurück oder ginge mit dem alten Stand der Serie verloren. tasks: eine Aufgabe oder Vorkommen derselben Serie;
// whole: ganz löschen, sonst nur diese Vorkommen; commit: statt win.doTransaction (sharedUndoStep).
// Ergebnis false: inzwischen eine einzelne Aufgabe, sie bleibt
async function deleteTaskQueued(win, tasks, whole, extResponse = null, commit = win.doTransaction) {
  const [task] = tasks;
  let kept = false;
  await queueTaskSave(task.id, task.calendar, async (calendar, waited) => {
    let parent, states = tasks;
    try {
      parent = await calendar.getItem(task.id);
      if (!whole) {
        states = await Promise.all(tasks.map(t => currentTaskState(t, calendar)));
      }
    } catch (e) {
      // (nicht lesbar: wie in saveTaskChange)
      if (waited) {
        throw e;
      }
      log("task fresh state error", e);
      parent = task.parentItem || task;
    }
    if (!parent) {
      return; // schon gelöscht
    }
    if (whole) {
      await commit("delete", parent, parent.calendar, null, null, extResponse);
      return;
    }
    const found = states.filter(Boolean), occurrences = found.filter(t => t.parentItem && t.parentItem != t);
    kept = found.length > occurrences.length;
    if (occurrences.length) {
      const next = parent.clone();
      occurrences.forEach(t => next.recurrenceInfo.removeOccurrenceAt(t.recurrenceId));
      await commit("modify", next, next.calendar, parent, null, extResponse);
    }
  });
  return !kept;
}

// Mehrere Änderungen als ein Schritt zum Rückgängigmachen, auch wenn sie erst nach und nach an die Reihe kommen:
// Thunderbirds Stapel wird mit der ersten angelegt und sofort beendet (sonst landete bei einem hängenden Server alles
// Weitere darin), jede Änderung kommt einzeln hinein. Ist der Schritt schon rückgängig gemacht, zählt sie für sich
function sharedUndoStep(win) {
  let batch;
  return (...args) => {
    if (batch === undefined && typeof win.startBatchTransaction == "function") {
      win.startBatchTransaction();
      batch = win.gCalBatchTransaction || null;
      win.endBatchTransaction();
    }
    if (!batch || win.gCalTransactionMgr?.undoStack?.includes(batch) === false) {
      return win.doTransaction(...args);
    }
    // (doTransaction wählt den Stapel gleich beim Aufruf, vor dem ersten Warten)
    const before = win.gCalBatchTransaction;
    win.gCalBatchTransaction = batch;
    try {
      return win.doTransaction(...args);
    } finally {
      win.gCalBatchTransaction = before;
    }
  };
}

// Aufgaben im Hauptfenster löschen (Entf, Kontextmenü, „…“, Ausschneiden): Rückfragen und Umfang wie Thunderbirds
// deleteOccurrences (calendar-views-utils.js), gelöscht wird über die Speicher-Reihe. Abbrechen löscht nichts
async function deleteTasks(win, items, useParent, noConfirm, extResponse = null) {
  const { cal } = ChromeUtils.importESModule("resource:///modules/calendar/calUtils.sys.mjs");
  if (!cal.window.promptDeleteItems(items)) {
    return;
  }
  const jobs = new Map();
  let answer = noConfirm ? 1 : 0; // 1 nur diese, 3 alle; gilt für die ganze Auswahl
  for (const item of items.filter(t => cal.acl.isCalendarWritable(t.calendar))) {
    const key = `${item.calendar.id}:${item.id}`;
    const job = jobs.get(key) || { tasks: [], whole: useParent || item.parentItem == item || win.countOccurrences?.(item) == 1 };
    if (!job.whole && !answer) {
      answer = win.promptOccurrenceModification(item, false, "delete")[2];
      if (!answer) {
        return;
      }
    }
    job.whole ||= answer == 3;
    job.tasks.push(item);
    jobs.set(key, job);
  }
  const commit = jobs.size > 1 ? sharedUndoStep(win) : win.doTransaction;
  const ext = extResponse || { responseMode: Ci.calIItipItem.USER };
  await Promise.all([...jobs.values()].map(j =>
    deleteTaskQueued(win, j.tasks, j.whole, ext, commit).catch(e => log("task delete error", e))));
}

// Erinnerung am Inhalt wiedererkennen (Aktion, Bezug, Abstand bzw. fester Zeitpunkt)
const alarmKey = a => [a.action, a.related, a.offset ? a.offset.inSeconds : a.alarmDate?.icalString].join("|");

// Nur die sichtbare Erinnerung ersetzen (next null: entfernen), die übrigen bleiben. shown ist die beim Öffnen
// des Menüs sichtbare, chosen die seither aus diesem Stand gewählten (null: entfernt) – so ergibt eine zweite
// Wahl auf demselben alten Stand keine doppelte. Die neue steht an der Stelle der alten, bleibt also sichtbar
function swapAlarm(alarms, shown, chosen, next) {
  let at = -1;
  for (const want of [shown, ...[...chosen].reverse()]) {
    if (want == null) {
      break;
    }
    at = alarms.findIndex(a => alarmKey(a) == want);
    if (at >= 0) {
      break;
    }
  }
  const rest = alarms.filter((a, i) => i != at && !(next && alarmKey(a) == alarmKey(next)));
  if (next) {
    rest.splice(Math.max(at, 0), 0, next);
  }
  return rest;
}

// Nach dem Entfernen von Start oder Fälligkeit: Erinnerungen, die sich auf das fehlende Datum beziehen, meldeten
// sich nie und gehen mit; die übrigen (auch mit festem Zeitpunkt) bleiben
function dropLostAlarms(it) {
  const { ALARM_RELATED_START, ALARM_RELATED_END } = Ci.calIAlarm;
  const all = it.getAlarms();
  const keep = all.filter(a => !(a.related == ALARM_RELATED_START && !it.entryDate?.isValid) &&
    !(a.related == ALARM_RELATED_END && !it.dueDate?.isValid));
  if (keep.length < all.length) {
    it.clearAlarms();
    keep.forEach(a => it.addAlarm(a));
  }
}

// Zustand (setTaskStage) als Änderung für saveTaskChange
const stageChange = k => old => {
  if (!old) {
    return null;
  }
  const item = old.clone();
  setTaskStage(item, k);
  return { item, old, calendar: item.calendar };
};

// Schon beschädigte Serien (Wiederholung ohne Datum) vertragen: bricht Thunderbirds
// Ausdehnung der Vorkommen ab, zeigt die Liste die Aufgabe unausgedehnt als einzelne,
// statt dass alle Aufgaben des Kalenders fehlen
function hookTaskSeriesGuard(win, restorers) {
  const proto = win.calFilter?.prototype;
  if (!proto?.getOccurrences || proto.__mcSeriesGuard) {
    return;
  }
  const orig = proto.getOccurrences;
  proto.getOccurrences = function (item) {
    if (datelessSeries(item)) {
      // Abbruch vorab vermeiden (kein Fehler in Protokoll und Konsole), Ergebnis wie beim Auffangen
      return this.mFilterProperties ? this.filterItems([item]) : null;
    }
    try {
      return orig.call(this, item);
    } catch (e) {
      log("task series without date", e);
      return this.mFilterProperties ? this.filterItems([item]) : null;
    }
  };
  proto.__mcSeriesGuard = true;
  restorers?.push(() => {
    proto.getOccurrences = orig;
    delete proto.__mcSeriesGuard;
  });
}

// Bedienung ohne Maus in den Aufgaben-Details: Eingabe- oder Leertaste ohne
// Zusatztaste wirkt wie der Klick (wie ein Knopf)
function keyActivates(event) {
  return (event.key == "Enter" || event.key == " ") && !event.altKey && !event.ctrlKey && !event.metaKey &&
    !event.shiftKey && !event.isComposing;
}
// Taste A (auch mit Feststelltaste, dann liefert die Taste „A“) archiviert; mit Umschalt-,
// Befehls-, Wahl- oder Steuerungstaste und bei Wiederholung nicht
function isArchiveKey(event) {
  return String(event.key).toLowerCase() == "a" && !event.metaKey && !event.ctrlKey && !event.altKey &&
    !event.shiftKey && !event.repeat;
}
// Befehlstaste im Aufgabenfenster: "close" (⌘W, bleibt auch beim Tippen), "duplicate" (⌘D, nicht
// beim Tippen in Titel oder Notiz: inField), "open" (⌘O, nicht im eigenen Fenster) oder null
function taskWindowKey(event, { solo, mac, inField }) {
  if (event.altKey || event.shiftKey ||
    !(mac ? event.metaKey && !event.ctrlKey : event.ctrlKey && !event.metaKey)) {
    return null;
  }
  const key = String(event.key).toLowerCase();
  if (solo && key == "w") {
    return "close";
  }
  if (key == "d") {
    return inField ? null : "duplicate";
  }
  return key == "o" && !solo ? "open" : null;
}
// Element als Tab-Station mit Namen; on=false nimmt die Station wieder weg (nur lesbare Aufgabe)
function keyStation(node, on, name = "") {
  if (!node) {
    return;
  }
  if (!on) {
    for (const a of ["tabindex", "role", "aria-label"]) {
      node.removeAttribute(a);
    }
    return;
  }
  node.setAttribute("tabindex", "0");
  node.setAttribute("role", "button");
  if (name) {
    node.setAttribute("aria-label", name);
  } else {
    node.removeAttribute("aria-label");
  }
}
// Taste an einer Station: nur auf ihr selbst (nicht aus einem Feld darin) und nur,
// solange sie Station ist; dann wie der Klick, ohne dass die Aufgabenliste die Taste bekommt
function keyStationPress(event, node, fn) {
  if (event.target != node || !node.hasAttribute("tabindex") || !keyActivates(event)) {
    return false;
  }
  event.preventDefault();
  event.stopPropagation();
  fn();
  return true;
}
// Entf und Rücktaste auf einem eigenen Bedienelement, das selbst keine Mail, kein Termin und keine Aufgabe ist:
// Thunderbirds Löschtasten fragen nicht, wo der Fokus steht (cmd_delete nur „genau auf der Ordnerliste?“,
// about3Pane.js; Termin und Aufgabe gar nicht, messenger.xhtml „calendar-delete-item-key“) und löschten die
// zuletzt gewählte Mail, den gewählten Termin oder die gewählte Aufgabe, Termin und Aufgabe ohne Rückfrage.
// Neue Stelle: hier eintragen. Nicht eintragen, wo die Taste das Gezeigte löschen soll (Karten, Suchtreffer)
const STRAY_DELETE_ZONES = [
  "li.mc-search-row", // Zeilen des Suchabschnitts in der Ordnerliste
  ".mc-mode-twisty", // Pfeil der Abschnitte der Ordnerliste
  "#mcQuickPanel", // Schnellfenster „Neuer Termin / Neue Aufgabe“
  "#mcTaskLists", // Aufgabenlisten (Today, Scheduled …)
  "#mcNewList", // „New List“
  ".mc-time-seg", // Zeit- und Datumsfelder (löschen sonst selbst; gesperrt oder leer nicht)
].join(", ");
// UxPoQ: ab 100 ungelesenen zeigt der Zähler am Chat-Symbol „99+“ (designer 25.12.2026)
function chatBadgeMany(count) {
  return Number(count) >= 100;
}

// VgoXU: Spielraum der Mail beim Verkleinern des Fensters: die Leseansicht bis zu ihrer Mindestbreite und die Mailliste
// (sie schrumpft mit, sobald die Leseansicht auf ihrer Mindestbreite steht) bis zu ihrer eigenen. Ohne die Liste
// wuchs die Mindestbreite des Fensters mit der breiteren Liste (1500 px: 1500, nach 1920 px: 1518)
function mailSlack(msgWidth, msgMin, listWidth, listMin) {
  const ab = (a, b) => Math.max(0, (Number(a) || 0) - (Number(b) || 0));
  return ab(msgWidth, msgMin) + (listWidth > 0 ? ab(listWidth, listMin) : 0);
}

// wahr: Taste abbrechen (preventDefault auf keydown, dann kommt kein keypress bei Thunderbirds Tasten an).
// In Textfeldern tippt die Taste; mit Befehls-, Steuerungs- oder Wahltaste bleibt sie bei Thunderbird
function strayDeleteKey(event) {
  if ((event.key != "Delete" && event.key != "Backspace") || event.metaKey || event.ctrlKey || event.altKey ||
    event.isComposing) {
    return false;
  }
  const t = event.target;
  if (!t?.closest?.(STRAY_DELETE_ZONES)) {
    return false;
  }
  const text = t.isContentEditable || t.localName == "textarea" || (t.localName == "input" &&
    !["checkbox", "radio", "button", "submit", "reset", "range", "color", "file", "image"].includes(t.type));
  return !text;
}
// Fokus verloren: nach dem Entfernen eines Felds steht er auf dem Dokument selbst
function focusLost(doc) {
  const a = doc.activeElement;
  return !a || a == doc.body || a == doc.documentElement || !a.isConnected;
}

function hookTaskInfo(win, restorers, solo = null) {
  const doc = win.document;
  const tree = solo ? solo.tree : doc.getElementById("calendar-task-tree");
  const wrapper = doc.getElementById("calendar-task-details-description-wrapper");
  const frame = doc.getElementById("calendar-task-details-description");
  const view = solo ? {} : win.taskDetailsView;
  if (!tree || !wrapper || !frame || (!solo && typeof view?.onSelect != "function") || doc.getElementById("mcTaskInfo")) {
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
  box.id = "mcTaskInfo";
  wrapper.after(box);
  doc.documentElement.setAttribute("mc-task-info", "");
  // Notiz nicht mehr über den ganzen Rest (flex="1" lässt sich per CSS nicht überstimmen)
  const wrapperFlex = wrapper.getAttribute("flex");
  wrapper.removeAttribute("flex");
  const locale = regionLocale();
  const fmtDay = new Intl.DateTimeFormat(locale, { day: "numeric", month: "short" });
  const fmtDayYear = new Intl.DateTimeFormat(locale, { day: "numeric", month: "short", year: "numeric" });
  const fmtTime = { format: d => systemTime(d) };
  const rel = new Intl.RelativeTimeFormat(locale, { numeric: "auto" });
  const dayStart = d => new Date(d.getFullYear(), d.getMonth(), d.getDate());
  // „Today, 16:00“, „Tomorrow“, „3 Nov“ – wie die Karten der Liste
  const when = dt => {
    if (!dt?.isValid) {
      return null;
    }
    const js = zoneDate(cal, dt);
    const now = zoneNow(cal);
    const days = Math.round((dayStart(js) - dayStart(now)) / 86400000);
    let text = Math.abs(days) <= 1 ? rel.format(days, "day") : (js.getFullYear() == now.getFullYear() ? fmtDay : fmtDayYear).format(js);
    text = text.charAt(0).toLocaleUpperCase(locale) + text.slice(1);
    if (!dt.isDate) {
      text += ", " + fmtTime.format(js);
    }
    // „überfällig“ bleibt am wirklichen Zeitpunkt
    return { text, past: dt.isDate ? days < 0 : cal.dtz.dateTimeToJsDate(dt.getInTimezone(cal.dtz.defaultTimezone)) < new Date() };
  };
  // Wiederholung kurz wie Apple („Every week“) statt Thunderbirds ganzem Satz
  const repeatText = item => {
    const info = (item.parentItem || item).recurrenceInfo;
    if (!info) {
      return null;
    }
    const rules = info.getRecurrenceItems().filter(r => !r.isNegative);
    const rule = repeatPlain(rules);
    const unit = { DAILY: "day", WEEKLY: "week", MONTHLY: "month", YEARLY: "year" }[rule?.type];
    if (!unit) {
      return tr("Custom");
    }
    return rule.interval > 1 ? tr(`Every {n} ${unit}s`, { n: rule.interval }) : tr(`Every ${unit}`);
  };
  // erste Erinnerung als „1 hour before“, „At time“
  const reminderText = item => {
    const alarm = item.getAlarms()[0];
    if (!alarm) {
      return null;
    }
    const offset = alarm.offset;
    if (!offset) {
      const date = when(alarm.alarmDate);
      return date ? date.text : tr("Custom");
    }
    return reminderOffsetText(offset.inSeconds);
  };
  const group = (title, rows) => {
    const shown = rows.filter(Boolean);
    if (!shown.length) {
      return [];
    }
    const g = el("div", "mc-ti-group");
    g.append(...shown);
    return title ? [el("div", "mc-ti-head", tr(title)), g] : [g];
  };
  // Zeile: Symbol, Bezeichnung, Wert (leer: graues „None“, je nach Zeile mit eigenem Schlüssel fürs Geschlecht)
  const row = (icon, label, value, extra = null, none = "None") => {
    const r = el("div", "mc-ti-row");
    r.dataset.icon = icon;
    const v = el("span", "mc-ti-value");
    if (value == null || value === "") {
      v.textContent = tr(none);
      v.setAttribute("data-none", "");
    } else {
      v.append(...(Array.isArray(value) ? value : [value]));
    }
    extra?.(r, v);
    r.append(el("span", "mc-ti-icon"), el("span", "mc-ti-label", tr(label)), v);
    return r;
  };
  // Zeile nur mit Symbol und Text (Anhänge, „Add Link…“), Text unübersetzt
  const plainRow = (icon, text, extra = null) => {
    const r = el("div", "mc-ti-row");
    r.dataset.icon = icon;
    r.append(el("span", "mc-ti-icon"), el("span", "mc-ti-label", text), el("span", "mc-ti-value"));
    extra?.(r);
    return r;
  };
  // Anhang kurz: Dateiname bzw. Rechner und Pfad einer Webseite
  const attachName = spec => {
    try {
      const uri = Services.io.newURI(spec);
      if (uri.schemeIs("file")) {
        return decodeURIComponent(uri.spec.split("/").pop() || spec);
      }
      return decodeURIComponent((uri.host || "") + (uri.filePath && uri.filePath != "/" ? uri.filePath : "")) || spec;
    } catch {
      return spec;
    }
  };
  const isAllDay = item => !!(item.entryDate?.isValid && item.entryDate.isDate) || !!(item.dueDate?.isValid && item.dueDate.isDate);
  // Zeile „Status“: Open / In Progress / Completed, dazu „Canceled“
  const statusOf = item => (isTaskCancelled(item) ? 3 : taskStage(item));
  const STATUS_LABELS = [...TASK_STAGES.map(([, label]) => label), "Canceled"];
  // Kopfkarte wie eine vergrößerte Karte (K2, Entscheidung des Maintainers
  // vom 6.11.2026): links der Streifen in Listenfarbe. Titel und Notiz bleiben
  // Thunderbirds Elemente – der Streifen liegt darüber und folgt der Höhe der
  // Karte (place). Kein Fortschrittsstrich und keine Zahl mehr, der Zustand
  // steht in der Zeile „Status“ (Maintainer 11.11.2026: Fortschrittsbalken
  // „Durch drei Zustände ersetzen“)
  const detailsEl = doc.getElementById("calendar-task-details");
  const cardBox = doc.getElementById("calendar-task-details-box");
  const stripe = el("div");
  stripe.id = "mcTaskStripe";
  detailsEl?.append(stripe);
  const head = (item, color) => {
    stripe.style.backgroundColor = color;
  };
  // Streifen an die Karte (Titel samt Notiz) legen
  const place = () => {
    if (!detailsEl || !cardBox) {
      return;
    }
    const base = detailsEl.getBoundingClientRect();
    const top = cardBox.getBoundingClientRect();
    const note = doc.documentElement.hasAttribute("mc-task-note") ? frame.getBoundingClientRect() : null;
    const shown = !!tree.currentTask && top.height > 0;
    stripe.hidden = !shown;
    if (!shown) {
      return;
    }
    const y0 = top.top - base.top + detailsEl.scrollTop + 16;
    const y1 = Math.max(top.bottom, note?.height ? note.bottom : 0) - base.top + detailsEl.scrollTop - 16;
    const h = Math.max(20, y1 - y0);
    const left = top.left - base.left + 14;
    Object.assign(stripe.style, { top: `${y0}px`, height: `${h}px`, insetInlineStart: `${left}px` });
  };
  const headRO = new win.ResizeObserver(() => place());
  for (const e of [detailsEl, cardBox, frame]) {
    e && headRO.observe(e);
  }
  restorers.push(() => {
    headRO.disconnect();
    stripe.remove();
  });
  const render = () => {
    const item = tree.currentTask;
    if (!item) {
      box.replaceChildren();
      keyStation(titleCell, false);
      place();
      return;
    }
    const start = when(item.entryDate), due = when(item.dueDate);
    const calColor = calendarColor(item.calendar);
    const listDot = el("span", "mc-ti-dot");
    listDot.style.backgroundColor = calColor;
    const prio = item.priority;
    head(item, calColor);
    const privacy = { PRIVATE: "Private", CONFIDENTIAL: "Confidential" }[item.privacy] || "Public";
    const url = item.getProperty("URL");
    // Ganztägig als Schalter wie in Apple Erinnerungen (5d/5d)
    const allDay = el("input", "mc-ti-switch");
    allDay.type = "checkbox";
    allDay.checked = isAllDay(item);
    allDay.disabled = !writable(item);
    allDay.setAttribute("aria-label", tr("All Day"));
    const done = item.isCompleted ? when(item.completedDate) : null;
    box.replaceChildren(
      ...group(null, [url ? row("link", "URL", url) : null]),
      ...group("Date & Time", [
        row("calendar", "Start", start?.text),
        // (abgesagt: nie überfällig rot wie auf der Karte, D5)
        row("clock", "Due", due?.text, (r, v) => v.toggleAttribute("data-overdue", !!due?.past && !item.isCompleted && !isTaskCancelled(item))),
        row("sun", "All Day", allDay),
      ]),
      ...group(null, [
        row("repeat", "Repeat", repeatText(item)),
        row("bell", "Alert", reminderText(item)),
      ]),
      ...group("Organization", [
        row("list", "List", [listDot, item.calendar?.name || ""]),
        row("tag", "Category", item.getCategories().join(", ")),
        row("lock", "Privacy", tr(privacy)),
      ]),
      ...group(null, [
        row("star", "Priority", prio >= 1 && prio <= 4 ? tr("High") : prio == 5 ? tr("Medium") : prio >= 6 && prio <= 9 ? tr("Low") : null, null, "None|priority"),
        // Status wie im alten Dialog, erledigt mit Datum („Completed On …“, änderbar)
        row("status", "Status", tr(STATUS_LABELS[statusOf(item)])),
        item.isCompleted ? row("done", "Completed On", done?.text) : null,
      ]),
      ...group("Place", [row("location", "Location", item.getProperty("LOCATION"))]),
      ...group("Attachments", [
        ...item.getAttachments().map(a => plainRow("attach", attachName(a.uri?.spec || ""), r => {
          r.dataset.uri = a.uri?.spec || "";
          r.title = r.dataset.uri;
        })),
        writable(item) ? plainRow("attach-add", tr("Add Link…")) : null,
      ]),
    );
    wire(item);
    keyStation(titleCell, writable(item));
    // (die Zeilen sind neu gebaut: Fokus zurück auf die zuletzt bediente)
    refocus();
    sizeNote();
    place();
  };
  // Bearbeiten direkt in der Spalte wie im Info-Fenster von Apple Erinnerungen:
  // Klick auf einen Wert öffnet ein Menü bzw. ein Feld, gespeichert wird
  // sofort über Thunderbirds Transaktion (mit Rückgängig)
  const writable = item => {
    try {
      return cal.acl.isCalendarWritable(item.calendar) && cal.acl.userCanModifyItem(item);
    } catch {
      return false;
    }
  };
  // Rückfrage bei einem Vorkommen einer Serie wie Apple Kalender: Thunderbirds
  // eigene Rückfrage („Nur dieses Vorkommen“ / „Alle Vorkommen“, dieselbe wie
  // beim Löschen und im Termin-Dialog); Rückgabe "occurrence", "series" oder null
  const askOccurrence = (item, action) => {
    // (als Kachel im Fenster wie die übrigen Rückfragen: openOccurrencePrompt)
    const rv = { value: 0, items: [item], action };
    openOccurrencePrompt(win, rv);
    return occurrenceScope(rv.value);
  };
  // Offene Eingabe (Titel, Ort, URL, Notiz, Datum): { hashId, alive(), flush() }. Solange sie
  // offen ist, zeichnet ein Abgleich derselben Aufgabe nichts neu (pending), sonst wäre
  // das Getippte weg; nachgeholt wird nach dem Ende der Eingabe. idle(): nur noch offen, weil das Speichern
  // gescheitert ist, und ohne Fokus; dann wird neu gezeichnet und das Getippte danach wieder eingesetzt
  // (suspend() nimmt es heraus und gibt zurück, was es wieder einsetzt)
  let editing = null;
  let closing = false; // (das eigene Fenster schließt oder halo.spaces wird abgeschaltet: keine Rückfrage mehr, nur dieses Vorkommen)
  let pending = false;
  const editOpen = () => {
    if (editing && !editing.alive()) {
      editing = null;
    }
    return editing;
  };
  const focused = node => doc.activeElement == node && doc.hasFocus();
  const editBusy = () => {
    const open = editOpen();
    return open && !open.idle?.() ? open : null;
  };
  let resume = null;
  const suspendIdle = () => {
    const open = editOpen();
    if (open?.idle?.()) {
      resume = open.suspend();
      editing = null;
    }
  };
  // Eine nach einem Fehler offen gebliebene Notiz hat keinen Fokus, ihr fehlt also das Verlassen: vor der nächsten Eingabe
  // speichern, sonst bliebe sie offen und nähme später den Text einer anderen Aufgabe auf
  const leaveNote = () => editing?.ndoc && editOpen()?.flush();
  // nach dem Ende einer Eingabe: aufgeschobenen Stand zeigen (hat das eigene Speichern
  // schon neu gezeichnet, ist pending wieder aus)
  const settle = async job => {
    try {
      await job;
    } catch {} // gewollt: Fehler beim Speichern meldet save selbst
    if (pending && !editBusy()) {
      pending = false;
      reshow();
    }
  };
  // abgebrochen: Feld bzw. Titel und Notiz wieder mit dem gespeicherten Stand
  const reshow = () => {
    try {
      if (solo) {
        suspendIdle();
        solo.reshow?.();
      } else {
        view.onSelect();
      }
    } catch (e) {
      log("task info reshow error", e);
    }
  };
  // Datum als Wanduhrzeit (ms, in der Zeitzone des Kalenders) und zurück – so
  // verschiebt eine Änderung über die Sommerzeit hinweg die Serie um ganze Tage
  const wall = dt => {
    if (!dt?.isValid) {
      return null;
    }
    const d = dt.isDate ? dt : dt.getInTimezone(cal.dtz.defaultTimezone);
    return Date.UTC(d.year, d.month, d.day, d.isDate ? 0 : d.hour, d.isDate ? 0 : d.minute, d.isDate ? 0 : d.second);
  };
  const fromWall = (ms, isDate) => {
    const j = new Date(ms);
    const dt = cal.createDateTime();
    dt.resetTo(j.getUTCFullYear(), j.getUTCMonth(), j.getUTCDate(), j.getUTCHours(), j.getUTCMinutes(), j.getUTCSeconds(),
      isDate ? cal.dtz.floating : cal.dtz.defaultTimezone);
    dt.isDate = isDate;
    return dt;
  };
  // series: immer die ganze Serie (Wiederholung, Liste); occurrence: immer nur
  // dieses Vorkommen ohne Rückfrage (Erledigen, Status – wie Apple Erinnerungen);
  // sonst fragt ein Vorkommen nach. shift: Datumsfeld, das bei „Alle“ die Serie
  // um dieselbe Spanne verschiebt wie das Vorkommen (statt sie auf dessen Tag zu setzen).
  // target: die Aufgabe, deren Feld bearbeitet wurde – gespeichert wird beim
  // Verlassen erst nach dem Klick, der schon eine andere Aufgabe gewählt haben kann.
  // Ergebnis: true gespeichert, false nicht (schreibgeschützt, gelöscht), null in der Rückfrage abgebrochen
  const save = async (mutate, calendar = null, { series = false, occurrence = false, shift = null, target = null } = {}) => {
    const shown = target || tree.currentTask;
    let scope = saveScope(series, occurrence, closing,
      !!(shown && shown.parentItem && shown.parentItem != shown && writable(shown)));
    if (scope == "ask") {
      scope = askOccurrence(shown, "edit");
      if (!scope) {
        reshow();
        return null;
      }
    }
    if (!shown || !writable(shown)) {
      return false;
    }
    // (der gezeigte Stand bestimmt nur, welche Aufgabe gemeint ist; geändert wird der frische,
    // sonst nähme die Änderung eine fremde oder die eigene vorige zurück)
    let refused = false;
    if (calendar) {
      leaveNote(); // (noch in der alten Liste speichern, in der neuen fände das Getippte seine Aufgabe nicht mehr)
      tree.__mcMovingTo = calendar; // das Aufgabenfenster zieht mit um statt zu schließen
    }
    try {
      await saveTaskChange(win, shown, cur => {
        const old = scope == "series" ? cur?.parentItem : cur;
        if (!old || !writable(old)) {
          refused = true;
          return null;
        }
        const item = old.clone();
        mutate(item);
        if (shift && scope == "series" && old != cur) {
          const ms = shiftSeriesTime(wall(old[shift]), wall(cur[shift]), wall(item[shift]));
          item[shift] = ms == null ? null : fromWall(ms, !!(old[shift]?.isValid ? old[shift] : item[shift]).isDate);
        }
        // nie vor dem Start fällig: das andere Datum rückt auf das gerade geänderte (wie im Termin-Dialog)
        const other = { entryDate: "dueDate", dueDate: "entryDate" }[shift];
        if (other && item.entryDate?.isValid && item.dueDate?.isValid && item.entryDate.compare(item.dueDate) > 0) {
          item[other] = item[shift].clone();
        }
        // eine Wiederholung braucht ein Datum: fällt das letzte weg, bleibt die Serie als einzelne Aufgabe
        const fix = datelessFix(!!(item.recurrenceInfo || item.parentItem?.recurrenceInfo), !!item.parentItem && item.parentItem != item,
          !!item.entryDate?.isValid, !!item.dueDate?.isValid);
        if (fix == "refuse") {
          refused = true;
          return null;
        }
        if (fix == "drop") {
          item.recurrenceInfo = null;
        }
        return { item, old, calendar: calendar || item.calendar };
      });
    } catch (e) {
      log("task info save error", e);
      tree.__mcMovingTo = null;
      throw e;
    }
    if (refused) {
      tree.__mcMovingTo = null;
      reshow();
    }
    return !refused;
  };
  let menu = null;
  const openMenu = (anchor, entries) => {
    menu?.remove();
    menu = doc.createXULElement("menupopup");
    menu.id = "mcTaskInfoMenu";
    for (const e of entries) {
      if (!e) {
        menu.append(doc.createXULElement("menuseparator"));
        continue;
      }
      const mi = doc.createXULElement("menuitem");
      mi.setAttribute("label", e.label);
      if (e.type) {
        mi.setAttribute("type", e.type);
      }
      if (e.checked) {
        mi.setAttribute("checked", "true");
      }
      if (e.disabled) {
        mi.setAttribute("disabled", "true");
      }
      if (e.cls) {
        mi.className = e.cls;
      }
      mi.addEventListener("command", () => e.run());
      menu.append(mi);
    }
    doc.getElementById("mainPopupSet")?.append(menu) ?? doc.documentElement.append(menu);
    menu.addEventListener("popuphidden", event => {
      if (event.target == menu) {
        menu.remove();
        // (Esc schließt nur das Menü; danach steht der Fokus wieder auf der Zeile)
        win.setTimeout(refocus, 0);
      }
    }, { once: true });
    menu.openPopup(anchor, "after_end", 0, 2, false, false);
  };
  // Textfeld an Stelle eines Werts (Enter oder Verlassen speichert, Esc bricht ab)
  const editText = (host, value, apply, { type = "text", remove = null, track = true } = {}) => {
    const input = el("input", "mc-ti-input");
    input.type = type;
    input.value = value || "";
    let old = [...host.childNodes];
    let done = false, failed = false;
    const finish = keep => {
      if (done) {
        return;
      }
      done = true;
      // (vor dem Speichern lösen, sonst bliebe die eigene Änderung aufgeschoben)
      if (editing?.input == input) {
        editing = null;
      }
      const job = keep && input.value != (value || "") ? apply(input.value) : null;
      if (job) {
        // (nicht gespeichert: das Feld bleibt mit dem Getippten offen, Enter oder Verlassen versucht es noch einmal)
        job.catch(() => {
          done = false;
          failed = true;
          if (track && input.isConnected && !editOpen()) {
            editing = entry;
          }
        });
      } else {
        host.replaceChildren(...old); // unverändert, abgebrochen oder (Titel) leer
      }
      settle(job);
      // (erst nach dem Speichern: done ist gesetzt, ein weiteres blur speichert nicht noch einmal)
      refocus();
    };
    const entry = { input, hashId: tree.currentTask?.hashId, alive: () => !done && input.isConnected, flush: () => finish(true),
      idle: () => failed && !focused(input),
      suspend: () => {
        const icon = host.closest(".mc-ti-row")?.dataset.icon;
        return () => {
          // (die Zeilen sind neu gebaut, der Titel ist derselbe Platz mit neuem Inhalt)
          host = icon ? box.querySelector(`.mc-ti-row[data-icon="${icon}"] .mc-ti-value`) : host;
          if (host) {
            old = [...host.childNodes];
            host.replaceChildren(...parts);
            editing = entry;
          }
        };
      } };
    if (track) {
      leaveNote();
      editing = entry;
    }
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
    const parts = [input];
    if (remove) {
      const b = el("button", "mc-ti-remove", tr("Remove"));
      b.type = "button";
      b.addEventListener("mousedown", event => event.preventDefault());
      b.addEventListener("click", () => {
        done = true;
        remove();
      });
      parts.push(b);
    }
    host.replaceChildren(...parts);
    input.focus();
    input.select?.();
  };
  const RULES = { DAILY: "Every day", WEEKLY: "Every week", MONTHLY: "Every month", YEARLY: "Every year" };
  const ALARMS = [[0, "At time"], [5, "5 minutes before"], [15, "15 minutes before"], [30, "30 minutes before"],
    [60, "1 hour before"], [1440, "1 day before"]];
  // je gezeigtem Stand: die daraus gewählten Erinnerungen (swapAlarm)
  const alarmChoices = new WeakMap();
  const wire = item => {
    if (!writable(item)) {
      box.removeAttribute("data-editable");
      return;
    }
    box.setAttribute("data-editable", "");
    const rowOf = icon => box.querySelector(`.mc-ti-row[data-icon="${icon}"]`);
    const valueOf = r => r?.querySelector(".mc-ti-value");
    // Name der Station aus Bezeichnung und Wert („Due: Tomorrow“)
    const rowName = r => [".mc-ti-label", ".mc-ti-value"].map(s => r.querySelector(s)?.textContent.trim()).filter(Boolean).join(": ");
    const on = (icon, fn) => {
      const r = rowOf(icon);
      if (r) {
        r.setAttribute("data-edit", "");
        r.addEventListener("click", event => {
          if (!event.target.closest?.("input, button")) {
            fn(r, valueOf(r));
          }
        });
        // ohne Maus: Tab-Station, Eingabe- oder Leertaste wie der Klick
        keyStation(r, true, rowName(r));
        r.addEventListener("keydown", event => keyStationPress(event, r, () => {
          focusAfter = icon;
          fn(r, valueOf(r));
        }));
      }
    };
    // Start/Fällig: Datum (und Uhrzeit) zum Eintippen wie im Termin-Dialog, der
    // Monatskalender ist sofort offen; Enter oder Klick daneben speichert, Esc
    // bricht ab. Ohne Wert beginnt es bei der nächsten vollen Stunde heute
    const dateRow = (icon, prop, { removable = true } = {}) => on(icon, (r, v) => {
      if (v.querySelector(".mc-ti-dates")) {
        return;
      }
      const cur = item[prop];
      const isDate = cur?.isValid ? cur.isDate : false;
      let value;
      if (cur?.isValid) {
        value = zoneDate(cal, cur);
      } else {
        value = zoneNow(cal);
        value.setHours(value.getHours() + 1, 0, 0, 0);
      }
      const before = cur?.isValid ? value.getTime() : null;
      const dateIo = {
        get: () => value,
        set: t => {
          const n = new Date(value);
          n.setFullYear(t.getFullYear(), t.getMonth(), t.getDate());
          value = n;
        },
        off: () => false,
      };
      const edit = inlineDateEdit(win, dateIo);
      const mini = miniMonthPopover(win, edit, dateIo, null, true);
      const wrap = el("span", "mc-ti-dates");
      wrap.append(edit.box);
      if (!isDate) {
        wrap.append(timeSegEdit(win, {
          get: () => [value.getHours(), value.getMinutes()],
          set: ([h, m]) => {
            const n = new Date(value);
            n.setHours(h, m, 0, 0);
            value = n;
          },
          off: () => false,
        }).box);
      }
      const old = [...v.childNodes];
      // (nicht gespeichert: wieder das alte Datum, sonst bliebe ein totes Feld stehen)
      const restore = () => wrap.isConnected && v.replaceChildren(...old);
      let done = false;
      const finish = keep => {
        if (done) {
          return;
        }
        done = true;
        if (editing?.input == wrap) {
          editing = null;
        }
        edit.commit();
        mini.panel.hidePopup();
        mini.panel.remove();
        let job = null;
        if (keep && value.getTime() !== before) {
          const dt = fromZoneDate(cal, value, isDate);
          job = save(it => (it[prop] = dt), null, { shift: prop, occurrence: prop == "completedDate", target: item });
          job.catch(restore);
        } else {
          v.replaceChildren(...old);
        }
        settle(job);
        refocus();
      };
      // (auch das offene Datum bleibt stehen, wenn inzwischen eine vorige Änderung gespeichert ist)
      leaveNote();
      editing = { input: wrap, hashId: item.hashId, alive: () => !done && wrap.isConnected, flush: () => finish(true) };
      wrap.addEventListener("keydown", event => {
        if (event.key == "Enter") {
          event.preventDefault();
          finish(true);
        } else if (event.key == "Escape") {
          event.preventDefault();
          finish(false);
        }
        event.stopPropagation();
      });
      // (der Monatskalender nimmt nie den Fokus – Klick auf einen Tag bleibt drin)
      wrap.addEventListener("focusout", () => win.setTimeout(() => !wrap.contains(doc.activeElement) && finish(true), 0));
      const parts = [wrap];
      if (cur?.isValid && removable) {
        const b = el("button", "mc-ti-remove", tr("Remove"));
        b.type = "button";
        b.addEventListener("mousedown", event => event.preventDefault());
        b.addEventListener("click", () => {
          done = true;
          if (editing?.input == wrap) {
            editing = null;
          }
          mini.panel.hidePopup();
          mini.panel.remove();
          const job = save(it => {
            it[prop] = null;
            dropLostAlarms(it);
          }, null, { shift: prop, target: item });
          job.catch(restore);
          settle(job);
        });
        parts.push(b);
      }
      v.replaceChildren(...parts);
      edit.pick(edit.segs[0]);
      mini.show();
    });
    dateRow("calendar", "entryDate");
    dateRow("clock", "dueDate");
    // Datum der Erledigung (nur bei erledigten Aufgaben, ohne „Remove“)
    dateRow("done", "completedDate", { removable: false });
    // Ganztägig: Start und Fälligkeit werden zu reinen Tagen bzw. bekommen eine
    // Uhrzeit (die nächste volle Stunde); ohne Datum wird es heute fällig
    rowOf("sun")?.querySelector("input")?.addEventListener("change", event => {
      const wantAll = event.target.checked;
      save(it => {
        const hour = Math.min(23, cal.dtz.now().hour + 1);
        const tz = cal.dtz.defaultTimezone;
        const dates = ["entryDate", "dueDate"].filter(p => it[p]?.isValid);
        if (!dates.length) {
          if (wantAll) {
            const today = cal.dtz.now();
            today.isDate = true;
            it.dueDate = today;
          }
          return;
        }
        let prev = null;
        for (const p of dates) {
          const cur = it[p];
          if (wantAll) {
            const d = cur.isDate ? cur.clone() : cur.getInTimezone(cal.dtz.defaultTimezone).clone();
            d.isDate = true;
            it[p] = d;
          } else if (cur.isDate) {
            // (nach den Uhren der Zone des Kalenders: eine Uhrzeit, die am Rechner ausfällt, kann es dort geben)
            let at = zoneShift(tz.tzid, wallDateAt(cur.year, cur.month, cur.day, hour, 0));
            // (Fälligkeit am selben Tag eine Stunde nach dem Start)
            if (prev && zoneInstant(tz.tzid, at) <= zoneInstant(tz.tzid, prev)) {
              at = zoneShift(tz.tzid, prev, 60);
            }
            prev = at;
            const dt = cal.createDateTime();
            dt.resetTo(at.getFullYear(), at.getMonth(), at.getDate(), ...wallHM(at), 0, tz);
            dt.isDate = false;
            it[p] = dt;
          }
        }
      }).catch(() => {}); // gewollt: Fehler beim Speichern meldet save selbst
    });
    on("status", r => {
      const cur = statusOf(item);
      // (grauer Ring je Zustand wie im Menü „Status“ der Liste, designer 22.12.2026, D1)
      openMenu(r, STATUS_LABELS.map((label, k) => ({ label: tr(label), type: "radio", checked: cur == k, cls: `mc-stage-${k}`,
        run: () => k != cur && save(it => (k == 3 ? setTaskCancelled(it) : setTaskStage(it, k)), null, { occurrence: true }) })));
    });
    // Anhänge: Klick öffnet (Webseite im Browser, Datei mit ihrem Programm),
    // Rechtsklick bietet „Remove“; „Add Link…“ hängt eine Webseite an wie der Dialog
    for (const r of box.querySelectorAll('.mc-ti-row[data-icon="attach"]')) {
      r.setAttribute("data-edit", "");
      const openAttach = () => {
        try {
          openTaskLink(r.dataset.uri);
        } catch (e) {
          log("task attachment open error", e);
        }
      };
      r.addEventListener("click", openAttach);
      // (Kontextmenü-Taste öffnet „Remove“ über dasselbe contextmenu-Ereignis)
      keyStation(r, true, r.querySelector(".mc-ti-label")?.textContent.trim() || r.dataset.uri);
      r.addEventListener("keydown", event => keyStationPress(event, r, openAttach));
      r.addEventListener("contextmenu", event => {
        event.preventDefault();
        openMenu(r, [{ label: tr("Remove"), run: () => save(it => {
          for (const a of it.getAttachments()) {
            if (a.uri?.spec == r.dataset.uri) {
              it.removeAttachment(a);
            }
          }
        }) }]);
      });
    }
    on("attach-add", () => {
      const input = { value: "https://" };
      if (!Services.prompt.prompt(win, tr("Add Link…").replace(/\s*…$/, ""), tr("Address of the webpage:"), input, null, {})) {
        return;
      }
      let spec = input.value.trim();
      if (!spec || spec == "https://") {
        return;
      }
      if (!/^[a-z][a-z0-9+.-]*:/i.test(spec)) {
        spec = "https://" + spec;
      }
      let uri;
      try {
        uri = Services.io.newURI(spec);
      } catch {
        return;
      }
      save(it => {
        const { CalAttachment } = ChromeUtils.importESModule("resource:///modules/CalAttachment.sys.mjs");
        const a = new CalAttachment();
        a.uri = uri;
        it.addAttachment(a);
      }).catch(() => {}); // gewollt: Fehler beim Speichern meldet save selbst
    });
    const base = item.entryDate?.isValid || item.dueDate?.isValid;
    on("repeat", r => {
      const info = (item.parentItem || item).recurrenceInfo;
      const rules = info ? info.getRecurrenceItems().filter(x => !x.isNegative) : [];
      const plain = repeatPlain(rules);
      const curType = plain && plain.interval == 1 ? plain.type : info ? "custom" : "";
      openMenu(r, [
        { label: tr("Never"), type: "radio", checked: !curType, run: () => curType && save(it => (it.recurrenceInfo = null), null, { series: true }) },
        ...Object.entries(RULES).map(([type, label]) => ({ label: tr(label), type: "radio", checked: curType == type, disabled: !base,
          // der angehakte Eintrag ändert nichts (sonst würde die Serie ohne Anlass neu gespeichert)
          run: () => curType != type && save(it => {
            if (repeatStartFix(!!it.entryDate?.isValid, !!it.dueDate?.isValid) == "copyDue") {
              it.entryDate = it.dueDate.clone();
            }
            const { CalRecurrenceInfo } = ChromeUtils.importESModule("resource:///modules/CalRecurrenceInfo.sys.mjs");
            swapRepeatRule(it, type, text => cal.createRecurrenceRule(text), CalRecurrenceInfo);
          }, null, { series: true }) })),
      ]);
    });
    on("bell", r => {
      const alarm = item.getAlarms()[0];
      const mins = alarm?.offset ? Math.round((0 - alarm.offset.inSeconds) / 60) : alarm ? -1 : null;
      // (nur die sichtbare ändern; weitere, etwa aus anderen Programmen, bleiben)
      const shown = alarm ? alarmKey(alarm) : null;
      const chosen = alarmChoices.get(item) || alarmChoices.set(item, []).get(item);
      const swap = (it, next) => {
        const list = swapAlarm(it.getAlarms(), shown, chosen, next);
        chosen.push(next ? alarmKey(next) : null);
        it.clearAlarms();
        list.forEach(a => it.addAlarm(a));
      };
      openMenu(r, [
        { label: tr("None"), type: "radio", checked: mins == null, run: () => save(it => swap(it, null)) },
        ...ALARMS.map(([n, label]) => ({ label: tr(label), type: "radio", checked: mins == n, disabled: !base,
          run: () => save(it => {
            const { CalAlarm } = ChromeUtils.importESModule("resource:///modules/CalAlarm.sys.mjs");
            const a = new CalAlarm();
            a.action = "DISPLAY";
            a.related = it.dueDate?.isValid ? Ci.calIAlarm.ALARM_RELATED_END : Ci.calIAlarm.ALARM_RELATED_START;
            const d = cal.createDuration();
            d.inSeconds = -n * 60;
            a.offset = d;
            swap(it, a);
          }) })),
      ]);
    });
    on("list", r => {
      const cals = cal.manager.getCalendars().filter(c => !c.getProperty("disabled") && cal.acl.isCalendarWritable(c) &&
        c.getProperty("capabilities.tasks.supported") !== false);
      openMenu(r, cals.map(c => ({ label: c.name, type: "radio", checked: c.id == item.calendar?.id,
        run: () => c.id != item.calendar?.id && save(it => (it.calendar = c), c, { series: true }) })));
    });
    on("tag", r => {
      const cats = [...new Set([...cal.category.fromPrefs(), ...item.getCategories()])].sort((a, b) => a.localeCompare(b));
      const has = new Set(item.getCategories());
      openMenu(r, cats.map(c => ({ label: c, type: "checkbox", checked: has.has(c),
        run: () => save(it => {
          const next = new Set(it.getCategories());
          // (nach dem gezeigten Häkchen: der frische Stand kann die vorige Änderung schon enthalten)
          has.has(c) ? next.delete(c) : next.add(c);
          it.setCategories([...next]);
        }) })));
    });
    on("lock", r => openMenu(r, [["PUBLIC", "Public"], ["PRIVATE", "Private"], ["CONFIDENTIAL", "Confidential"]].map(([v, label]) =>
      ({ label: tr(label), type: "radio", checked: (item.privacy || "PUBLIC") == v, run: () => save(it => (it.privacy = v)) }))));
    on("star", r => openMenu(r, [[0, "None|priority"], [1, "High"], [5, "Medium"], [9, "Low"]].map(([v, label]) => {
      const cur = item.priority >= 1 && item.priority <= 4 ? 1 : item.priority == 5 ? 5 : item.priority >= 6 ? 9 : 0;
      return { label: tr(label), type: "radio", checked: cur == v, run: () => save(it => (it.priority = v)) };
    })));
    on("location", (r, v) => editText(v, item.getProperty("LOCATION") || "",
      text => save(it => (text ? it.setProperty("LOCATION", text) : it.deleteProperty("LOCATION")), null, { target: item })));
    on("link", (r, v) => editText(v, item.getProperty("URL") || "",
      text => save(it => (text ? it.setProperty("URL", text) : it.deleteProperty("URL")), null, { target: item })));
  };
  // Titel in der Kopfkarte: Klick bearbeitet ihn
  const titleCell = doc.getElementById("calendar-task-details-title");
  const onTitle = () => {
    const item = tree.currentTask;
    if (!item || !writable(item) || titleCell.querySelector("input")) {
      return;
    }
    editText(titleCell, item.title || "", text =>
      (text.trim() ? save(it => (it.title = text.trim()), null, { target: item }) : null));
  };
  titleCell?.addEventListener("click", onTitle);
  // ohne Maus: Station nur bei beschreibbarer Aufgabe (render), Taste wie der Klick
  const onTitleKey = event => keyStationPress(event, titleCell, () => {
    focusAfter = "title";
    onTitle();
  });
  titleCell?.addEventListener("keydown", onTitleKey);
  // Fokus zurück auf die zuletzt per Tastatur bediente Station (Zeile, Titel, Zahl): nach
  // Enter oder Esc im Feld, nach dem Menü und nach dem Neuzeichnen, nur wenn er sonst verloren
  // wäre; steht er inzwischen woanders, ist die Bedienung vorbei
  let focusAfter = null;
  const stationOf = key => (key == "title" ? titleCell :
    box.querySelector(`.mc-ti-row[data-edit][data-icon="${key}"]`));
  function refocus() {
    if (!focusAfter) {
      return;
    }
    const node = stationOf(focusAfter);
    if (focusLost(doc)) {
      if (node?.hasAttribute("tabindex") && node.isConnected) {
        node.focus();
      }
      focusAfter = null;
    } else if (!node?.contains(doc.activeElement)) {
      focusAfter = null;
    }
  }
  // (neue Aufgabe ohne Dialog: Titel gleich zum Eintippen, siehe createTaskDirect)
  win.__mcEditTaskTitle = onTitle;
  // Notiz: Klick macht den Text bearbeitbar, Verlassen speichert ihn. Mit
  // Formatierung wie im alten Dialog (5d/5d): Leiste unter der Notiz mit Fett,
  // Kursiv, Unterstrichen, Listen und Link, dazu ⌘B, ⌘I, ⌘U; formatierter Text
  // wird als HTML gespeichert (Thunderbird zeigt ihn so auch an)
  const noteBar = el("div");
  noteBar.id = "mcTaskNoteBar";
  noteBar.setAttribute("role", "toolbar");
  noteBar.hidden = true;
  let noteBusy = false;
  const FORMATS = [["bold", "Bold"], ["italic", "Italic"], ["underline", "Underline"],
    ["insertUnorderedList", "Bulleted List"], ["insertOrderedList", "Numbered List"], ["createLink", "Link"]];
  for (const [cmd, label] of FORMATS) {
    const b = el("button");
    b.type = "button";
    b.dataset.cmd = cmd;
    // (Symbole aus dem Stilblatt; Fett, Kursiv, Unterstrichen und Listen zeigen ihren Zustand)
    if (cmd != "createLink") {
      b.setAttribute("aria-pressed", "false");
    }
    b.title = tr(label);
    b.setAttribute("aria-label", tr(label));
    b.addEventListener("mousedown", event => event.preventDefault());
    b.addEventListener("click", () => {
      const ndoc = frame.contentDocument;
      if (!ndoc || ndoc.designMode != "on") {
        return;
      }
      if (cmd == "createLink") {
        const input = { value: "https://" };
        noteBusy = true;
        const ok = Services.prompt.prompt(win, tr("Link"), tr("Address of the webpage:"), input, null, {});
        noteBusy = false;
        frame.contentWindow.focus();
        if (ok && input.value.trim() && input.value.trim() != "https://") {
          ndoc.execCommand("createLink", false, input.value.trim());
        }
        return;
      }
      frame.contentWindow.focus();
      ndoc.execCommand(cmd, false, null);
      noteState();
    });
    noteBar.append(b);
  }
  // eingeschaltete Formate an der Schreibmarke: Symbol in Systemfarbe
  function noteState() {
    const ndoc = frame.contentDocument;
    for (const b of noteBar.querySelectorAll("button[aria-pressed]")) {
      let on = false;
      try {
        on = ndoc?.designMode == "on" && ndoc.queryCommandState(b.dataset.cmd);
      } catch {} // gewollt: Zustand unbekannt, Knopf bleibt aus
      b.setAttribute("aria-pressed", on ? "true" : "false");
    }
  }
  box.before(noteBar);
  const FORMATTED = "b, i, u, strong, em, a, ul, ol, h1, h2, h3, h4, blockquote, pre, font, span[style], p[style], div[style], " +
    "h5, h6, table, img, hr, s, strike, del, ins, sub, sup, code, tt, kbd, samp, var, mark, small, big, center, dl, q, cite";
  const onNoteKey = event => {
    const ndoc = frame.contentDocument;
    // ohne Maus: die Notiz ist über ihr Dokument eine Tab-Station, die Eingabetaste
    // macht sie bearbeitbar wie der Klick (Links behalten ihre eigene Taste)
    if (ndoc?.designMode != "on" && event.key == "Enter" && keyActivates(event) && !event.target?.closest?.("a")) {
      const item = tree.currentTask;
      if (item && writable(item)) {
        event.preventDefault();
        event.stopPropagation();
        onNoteClick(null);
        return;
      }
    }
    const accel = IS_MAC ? event.metaKey && !event.ctrlKey : event.ctrlKey && !event.metaKey;
    const cmd = { b: "bold", i: "italic", u: "underline" }[event.key.toLowerCase()];
    if (ndoc?.designMode == "on" && accel && !event.altKey && !event.shiftKey && cmd) {
      event.preventDefault();
      ndoc.execCommand(cmd, false, null);
      noteState();
    }
  };
  // (draftShown: von showDraft geöffnet, also ohne Zutun des Nutzers)
  const onNoteClick = (event, draftShown = false) => {
    const item = tree.currentTask, ndoc = frame.contentDocument;
    if (!item || !ndoc?.body || ndoc.designMode == "on") {
      return;
    }
    // (Links öffnen Thunderbirds Handler im Browser; beim Bearbeiten bleibt der Klick im Text)
    if (event?.target?.closest?.("a") || !writable(item)) {
      return;
    }
    const before = ndoc.body.innerHTML;
    ndoc.designMode = "on";
    try {
      ndoc.execCommand("styleWithCSS", false, false);
    } catch {} // gewollt: nur eine Vorgabe des Editors
    noteBar.hidden = false;
    ndoc.addEventListener("selectionchange", noteState);
    noteState();
    doc.documentElement.setAttribute("mc-task-note-edit", "");
    place();
    let finished = false;
    // Text schon beim Verlassen festhalten: ein Klick auf eine andere Aufgabe
    // lädt deren Notiz in dasselbe Dokument, bevor hier gespeichert wird
    const snapNow = () => ndoc.body ? { inner: ndoc.body.innerHTML, text: ndoc.body.innerText.replace(/\n+$/, ""),
      formatted: !!ndoc.body.querySelector(FORMATTED), image: !!ndoc.body.querySelector("img") } : null;
    const close = () => {
      finished = true;
      // (vor dem Speichern lösen, sonst bliebe die eigene Änderung aufgeschoben)
      if (editing?.ndoc == ndoc) {
        editing = null;
      }
      frame.contentWindow.removeEventListener("blur", onBlur);
      ndoc.removeEventListener("selectionchange", noteState);
      ndoc.designMode = "off";
      noteBar.hidden = true;
      doc.documentElement.removeAttribute("mc-task-note-edit");
    };
    const end = snap => {
      if (finished || frame.contentDocument != ndoc || !snap) {
        return;
      }
      close();
      // Steht hier das Getippte eines gescheiterten Speicherns, misst sich eine Änderung am Gespeicherten, sonst gälte
      // es beim nächsten Verlassen als unverändert
      const prev = NOTE_DRAFTS.get(item.hashId);
      const retry = !!prev?.failed && before == prev.shown;
      const untouched = retry && snap.inner == before;
      if (snap.inner == (retry ? prev.base : before)) {
        if (retry) {
          NOTE_DRAFTS.delete(item.hashId); // von Hand zurück auf den gespeicherten Stand
        } else if (prev?.failed) {
          pending = true; // (unberührt, aber ein gescheitertes Getipptes ist noch zu zeigen)
        }
        place();
        settle(null);
        return;
      }
      // Seit dem gescheiterten Speichern kam eine andere Notiz (anderes Gerät): ohne neues Tippen nie überschreiben, das
      // Getippte bleibt gemerkt
      if (untouched && noteOf(item) != prev.stored) {
        place();
        settle(null);
        return;
      }
      const { inner, text, formatted, image } = untouched ? prev : snap;
      const draft = { item, hashId: item.hashId, inner, text, formatted, image, shown: snap.inner, base: prev ? prev.base : before,
        stored: noteOf(item), sent: null, failed: false };
      NOTE_DRAFTS.set(draft.hashId, draft);
      const job = save(it => {
        if (untouched && noteOf(it) != draft.stored) {
          throw new Error("note changed elsewhere"); // (wie oben, hier auf dem frischen Stand)
        }
        setNote(it, draft);
        draft.sent = noteOf(it);
      }, null, { target: item });
      // (wie beim Titel bleibt das Getippte offen, und Verlassen oder Wechsel der Aufgabe versucht es noch einmal; ist
      // die Aufgabe nicht mehr zu sehen oder ihr Fenster zu, steht es wieder da, sobald sie gezeigt wird)
      const failed = () => {
        draft.failed = true;
        if (NOTE_DRAFTS.get(draft.hashId) == draft) {
          NOTE_VIEWS.forEach(show => show(draft.hashId));
        }
      };
      job.then(saved => {
        const last = NOTE_DRAFTS.get(draft.hashId);
        if (saved === false) {
          failed(); // (ohne Fehler, aber auch nicht gespeichert)
        } else if (last == draft) {
          NOTE_DRAFTS.delete(draft.hashId); // gespeichert oder in der Rückfrage verworfen
        } else if (last && saved) {
          // inzwischen weitergetippt: dies ist jetzt das Gespeicherte
          last.base = draft.inner;
          last.stored = draft.sent ?? last.stored;
        }
      }, failed);
      settle(job);
    };
    const onBlur = () => {
      const snap = snapNow();
      win.setTimeout(() => !noteBusy && end(snap), 0);
    };
    // offen, solange der Text bearbeitbar ist; ein Wechsel der Aufgabe speichert sofort
    editing = { ndoc, hashId: item.hashId, alive: () => !finished && frame.contentDocument == ndoc && ndoc.designMode == "on",
      flush: () => end(snapNow()),
      idle: () => !noteBusy && (draftShown === true || !!NOTE_DRAFTS.get(item.hashId)?.failed) && !focused(frame),
      suspend: () => {
        // (hier unberührt: es gilt der gemerkte Stand, ein anderes Fenster kann ihn schon gespeichert oder geändert haben)
        const snap = snapNow(), draft = NOTE_DRAFTS.get(item.hashId);
        if (snap && snap.inner != before && draft?.failed) {
          Object.assign(draft, snap, { shown: snap.inner });
        }
        close();
        return null; // (wieder eingesetzt von showDraft)
      } };
    frame.contentWindow.addEventListener("blur", onBlur);
  };
  // nach dem Neuzeichnen: Bilder der Notiz, die Thunderbirds Anzeige weglässt
  const showImages = () => {
    const item = tree.currentTask, ndoc = frame.contentDocument;
    try {
      const shown = item && ndoc?.body && ndoc.designMode != "on" ? noteWithImages(cal, item, ndoc) : null;
      if (shown) {
        hookNoteLinks(shown, ndoc);
        ndoc.body.replaceChildren(shown);
      }
    } catch (e) {
      log("task note images error", e);
    }
  };
  // nach dem Neuzeichnen: eine gescheiterte Notiz wieder mit dem Getippten zeigen und offen halten (in einer
  // schreibgeschützten Liste nur zeigen)
  const showDraft = () => {
    const item = tree.currentTask, ndoc = frame.contentDocument;
    const draft = item && NOTE_DRAFTS.get(item.hashId);
    if (!draft?.failed || !ndoc?.body || ndoc.designMode == "on") {
      return;
    }
    draft.base = ndoc.body.innerHTML;
    if (draft.base == draft.inner || noteOf(item) == draft.sent) {
      NOTE_DRAFTS.delete(item.hashId); // doch angekommen
      return;
    }
    // (nicht über Thunderbirds textToHtmlDocumentFragment: das wirft Bilder und Stile hinaus)
    ndoc.body.replaceChildren(...[...parseNote(draft.inner, ndoc).childNodes].map(n => ndoc.importNode(n, true)));
    draft.shown = ndoc.body.innerHTML;
    if (!editOpen()) {
      onNoteClick(null, true);
    }
    sizeNote();
    place();
  };
  const onDraftFailed = hashId => {
    if (tree.currentTask?.hashId != hashId) {
      return;
    }
    if (editBusy()) {
      pending = true;
    } else {
      reshow();
    }
  };
  NOTE_VIEWS.add(onDraftFailed);
  const noteDoc = () => frame.contentDocument;
  // (ein Bild hat seine Höhe erst, wenn es geladen ist)
  const onNoteImage = () => {
    sizeNote();
    place();
  };
  const hookNote = () => {
    noteDoc()?.addEventListener("load", onNoteImage, true);
    noteDoc()?.addEventListener("click", onNoteClick);
    noteDoc()?.addEventListener("keydown", onNoteKey, true);
  };
  // Notiz nur so hoch wie ihr Text (Thunderbird lässt sie den Rest füllen),
  // leer ganz weg – die Kopfkarte endet dann mit dem Titel (ein Bild ohne Text ist nicht leer)
  const sizeNote = () => {
    const body = frame.contentDocument?.body;
    const filled = !!(body?.textContent.trim() || body?.querySelector("img"));
    doc.documentElement.toggleAttribute("mc-task-note", filled);
    if (filled) {
      // (Höhe samt Innenabstand der Karte unten)
      const st = win.getComputedStyle(frame);
      const pad = st.boxSizing == "border-box" ? parseFloat(st.paddingTop) + parseFloat(st.paddingBottom) : 0;
      // Höhe des Textes selbst (scrollHeight zählt Mindesthöhen der Notiz-Stile mit)
      const range = frame.contentDocument.createRange();
      range.selectNodeContents(body);
      frame.style.height = `${Math.ceil(range.getBoundingClientRect().height + pad) + 2}px`;
    }
  };
  // Knöpfe über der Aufgabe wie Apple Erinnerungen und Kanban-Karten: links
  // „Complete“, rechts „In eigenem Fenster öffnen“ und „…“ (Duplicate, Move to
  // List, Open in New Window, Delete Task). Kategorie, Priorität und Löschen
  // als eigene Knöpfe entfallen (Werte in den Zeilen darunter, Löschen über
  // „…“, Kontextmenü und Entf-Taste) – das CSS blendet sie aus.
  // Bis zur eigenen Ansicht im Fenster öffnet „In eigenem Fenster“ Thunderbirds
  // Bearbeiten-Fenster
  const actions = doc.getElementById("task-actions-toolbar");
  const btn = (id, title) => {
    const b = doc.createXULElement("toolbarbutton");
    b.id = id;
    b.className = "mc-ta-extra";
    b.setAttribute("tooltiptext", tr(title));
    b.setAttribute("aria-label", tr(title));
    b.setAttribute("tabindex", "0");
    actions?.append(b);
    return b;
  };
  // Der Pfeilteil von „Complete“ bekommt Mausereignisse selbst (CSS: pointer-events), damit nur er beim Überfahren
  // hervorgehoben wird; Thunderbird öffnet das Menü dann nicht mehr von allein, also hier
  const completeBtn = doc.getElementById("task-actions-markcompleted");
  const completeArrow = completeBtn?.querySelector(".toolbarbutton-menubutton-dropmarker");
  const onCompleteArrow = event => {
    const popup = completeBtn.querySelector("menupopup");
    if (event.button != 0 || completeBtn.disabled || !popup) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    if (popup.state == "open" || popup.state == "showing") {
      popup.hidePopup();
    } else {
      popup.openPopup(completeBtn, "after_start");
    }
  };
  completeArrow?.addEventListener("mousedown", onCompleteArrow);
  const openBtn = solo ? null : btn("mcTaskOpenWindow", "Open in New Window");
  const moreBtn = btn("mcTaskMore", "More");
  moreBtn.setAttribute("aria-haspopup", "menu");
  const openTask = () => {
    const item = tree.currentTask;
    if (item && !solo) {
      openTaskWindow(win, item);
    }
  };
  const duplicateTask = async () => {
    const old = tree.currentTask?.parentItem || tree.currentTask;
    if (!old || !cal.acl.isCalendarWritable(old.calendar)) {
      return;
    }
    const copy = old.clone();
    copy.id = cal.getUUID();
    try {
      await win.doTransaction("add", copy, copy.calendar, null, null);
    } catch (e) {
      log("task duplicate error", e);
    }
  };
  const deleteTask = async () => {
    if (!solo) {
      win.goDoCommand?.("calendar_delete_todo_command");
      return;
    }
    // (im eigenen Fenster: wie Thunderbird mit Rückfrage, dann schließt das Fenster)
    const item = tree.currentTask;
    if (item && cal.acl.isCalendarWritable(item.calendar) && (!Services.prefs.getBoolPref("calendar.item.promptDelete", true) ||
      Services.prompt.confirm(win, tr("Delete Task"), tr("Delete this task?")))) {
      try {
        // Vorkommen einer Serie: wie in der Liste nachfragen, „nur dieses“
        // nimmt das Vorkommen aus der Serie, „alle“ löscht die Serie
        const parent = item.parentItem;
        if (parent && parent != item) {
          const scope = askOccurrence(item, "delete");
          if (scope == "occurrence") {
            await deleteTaskQueued(win, [item], false) ? solo.close() : reshow();
          } else if (scope == "series") {
            await deleteTaskQueued(win, [item], true);
          }
          return;
        }
        await deleteTaskQueued(win, [item], true);
      } catch (e) {
        log("task delete error", e);
      }
    }
  };
  const accel = key => `${IS_MAC ? "⌘" : "Ctrl+"}${key}`;
  let moreMenu = null;
  const openMore = () => {
    const item = tree.currentTask;
    if (!item) {
      return;
    }
    moreMenu?.remove();
    moreMenu = doc.createXULElement("menupopup");
    moreMenu.id = "mcTaskMoreMenu";
    const mi = (label, run, { key = null, disabled = false, cls = null } = {}) => {
      const m = doc.createXULElement("menuitem");
      m.setAttribute("label", tr(label));
      if (key) {
        m.setAttribute("acceltext", key);
      }
      if (disabled) {
        m.setAttribute("disabled", "true");
      }
      if (cls) {
        m.className = cls;
      }
      m.addEventListener("command", run);
      return m;
    };
    const canEdit = writable(item);
    const move = doc.createXULElement("menu");
    move.setAttribute("label", tr("Move to List"));
    const movePop = doc.createXULElement("menupopup");
    const cals = cal.manager.getCalendars().filter(c => !c.getProperty("disabled") && cal.acl.isCalendarWritable(c) &&
      c.getProperty("capabilities.tasks.supported") !== false);
    for (const c of cals) {
      const m = mi(c.name, () => c.id != item.calendar?.id && save(it => (it.calendar = c), c, { series: true }));
      m.setAttribute("type", "radio");
      if (c.id == item.calendar?.id) {
        m.setAttribute("checked", "true");
      }
      movePop.append(m);
    }
    move.append(movePop);
    if (!canEdit || cals.length < 2) {
      move.setAttribute("disabled", "true");
    }
    moreMenu.append(
      mi("Duplicate", duplicateTask, { key: accel("D"), disabled: !cal.acl.isCalendarWritable(item.calendar) }),
      move,
      doc.createXULElement("menuseparator"),
      ...(solo ? [] : [mi("Open in New Window", openTask, { key: accel("O") }), doc.createXULElement("menuseparator")]),
      mi("Delete Task", deleteTask, { key: IS_MAC ? "⌫" : "Del", disabled: !canEdit, cls: "mc-ta-danger" }),
    );
    doc.getElementById("mainPopupSet")?.append(moreMenu) ?? doc.documentElement.append(moreMenu);
    moreMenu.addEventListener("popuphidden", event => event.target == moreMenu && moreMenu.remove());
    moreBtn.setAttribute("open", "true");
    moreMenu.addEventListener("popuphiding", event => event.target == moreMenu && moreBtn.removeAttribute("open"));
    moreMenu.openPopup(moreBtn, "after_end", 0, 2, false, false);
  };
  openBtn?.addEventListener("command", openTask);
  moreBtn.addEventListener("command", openMore);
  // ⌘D und ⌘O in der Aufgabenliste (wie im „…“-Menü angezeigt)
  const onKey = event => {
    if (doc.documentElement.getAttribute("mc-tab") != "tasks" ||
      (!solo && !(event.target == tree || event.target.closest?.("#calendar-task-tree, #mcTaskCards"))) || !tree.currentTask) {
      return;
    }
    // Tippen in Titel oder Notiz (die Notiz ist ein Rahmen mit designMode)
    const t = event.target;
    const inField = !!(t && (/^(input|textarea)$/i.test(t.localName || "") || t.isContentEditable ||
      t.ownerDocument?.designMode == "on"));
    const aktion = taskWindowKey(event, { solo, mac: IS_MAC, inField });
    if (aktion == "close") {
      event.preventDefault();
      win.close();
    } else if (aktion == "duplicate" || aktion == "open") {
      event.preventDefault();
      event.stopPropagation();
      (aktion == "duplicate" ? duplicateTask : openTask)();
    }
  };
  win.addEventListener("keydown", onKey, true);
  restorers.push(() => {
    win.removeEventListener("keydown", onKey, true);
    // (sonst hängt nach einem Update ohne Neustart ein zweiter Listener am Pfeil, das Menü geht auf und gleich wieder zu)
    completeArrow?.removeEventListener("mousedown", onCompleteArrow);
    moreMenu?.remove();
    openBtn?.remove();
    moreBtn.remove();
  });
  const orig = view.onSelect;
  const refresh = () => {
    try {
      render();
      const again = resume;
      resume = null;
      again?.();
      showImages();
      showDraft();
      win.requestAnimationFrame(() => {
        sizeNote();
        place();
      });
    } catch (e) {
      log("task info error", e);
    }
  };
  if (!solo) {
    view.onSelect = function (...args) {
      // Thunderbird wählt nach jeder geänderten Aufgabe neu aus (auch Abgleich, andere
      // Geräte): bei offener Eingabe in derselben Aufgabe nichts neu zeichnen, später
      // nachholen; bei einer anderen Aufgabe zuerst die Eingabe für die alte speichern
      const open = editOpen();
      if (open && open.hashId && tree.currentTask?.hashId == open.hashId) {
        if (editBusy()) {
          pending = true;
          return undefined;
        }
        suspendIdle();
      } else if (open) {
        try {
          open.flush();
        } catch (e) {
          log("task info flush error", e);
        }
        editing = null;
      }
      pending = false;
      const result = orig.apply(this, args);
      refresh();
      return result;
    };
  }
  frame.addEventListener("load", sizeNote, true);
  frame.addEventListener("load", hookNote, true);
  hookNote();
  showImages();
  render();
  // eigenes Fenster: Abgleich bei offener Eingabe aufschieben (true), nachgeholt über reshow
  if (solo) {
    solo.defer = () => {
      if (editBusy()) {
        pending = true;
        return true;
      }
      suspendIdle(); // (der Aufrufer zeichnet gleich neu)
      pending = false;
      return false;
    };
    // Tippen und gleich schließen (⌘W, roter Knopf): offene Eingabe noch speichern – der
    // Zeitgeber nach dem Verlassen des Felds liefe im geschlossenen Fenster nicht mehr
    win.addEventListener("unload", () => {
      closing = true;
      try {
        editOpen()?.flush();
      } catch (e) {
        log("task window flush error", e);
      }
    }, { once: true });
  }
  restorers.push(() => {
    if (!solo) {
      view.onSelect = orig;
    }
    // Abschalten oder Update ohne Neustart mitten im Tippen: offene Eingabe noch speichern, solange ihr Feld
    // steht (ohne Rückfrage wie beim Schließen des Aufgabenfensters), danach kein hängender Zustand
    closing = true;
    try {
      editOpen()?.flush();
    } catch (e) {
      log("task info flush error", e);
    }
    editing = null;
    pending = false;
    titleCell?.removeEventListener("click", onTitle);
    titleCell?.removeEventListener("keydown", onTitleKey);
    keyStation(titleCell, false);
    focusAfter = null;
    if (win.__mcEditTaskTitle === onTitle) {
      delete win.__mcEditTaskTitle;
    }
    frame.removeEventListener("load", hookNote, true);
    NOTE_VIEWS.delete(onDraftFailed);
    noteDoc()?.removeEventListener("load", onNoteImage, true);
    noteDoc()?.removeEventListener("click", onNoteClick);
    noteDoc()?.removeEventListener("keydown", onNoteKey, true);
    noteBar.remove();
    doc.documentElement.removeAttribute("mc-task-note-edit");
    menu?.remove();
    frame.removeEventListener("load", sizeNote, true);
    frame.style.removeProperty("height");
    if (wrapperFlex != null) {
      wrapper.setAttribute("flex", wrapperFlex);
    }
    box.remove();
    doc.documentElement.removeAttribute("mc-task-info");
    doc.documentElement.removeAttribute("mc-task-note");
  });
  return solo ? refresh : undefined;
}

// Aufgabe in eigenem Fenster (neue Detailansicht 5c/5d): dieselbe Ansicht wie die
// Detailspalte, oben „Complete“ und „…“. Doppelklick, Enter, ⌘O, „Edit Task“ und
// der Knopf „In eigenem Fenster öffnen“ kommen hierher. Das Fenster ist ein leeres
// Chrome-Fenster (leeres Chrome-Dokument), das die Elemente der Detailspalte unter denselben
// Kennungen nachbaut – so gelten Stil und Logik (hookTaskInfo) unverändert.
const TASK_WINDOWS = new Map();

// Thunderbirds „Aufgabe bearbeiten“ (Doppelklick in der Tabelle, Enter, Kontextmenü
// „Edit Task“, Erinnerungen …) öffnet das Aufgabenfenster statt des Bearbeiten-Dialogs
function hookTaskOpen(win, restorers) {
  const orig = win.modifyEventWithDialog;
  if (typeof orig != "function" || orig.__mcTaskWindow) {
    return;
  }
  const { outer: wrapped, restore } = wrapFn(win, "modifyEventWithDialog", () => function (item, ...rest) {
    let task = false;
    try {
      task = !!item && item instanceof Ci.calITodo && !rest[2];
    } catch {} // gewollt: kein Kalenderobjekt, wie Termin behandeln
    if (task) {
      openTaskWindow(win, item).catch(e => log("task window error", e));
      return undefined;
    }
    return orig.call(this, item, ...rest);
  });
  wrapped.__mcTaskWindow = true;
  restorers.push(restore);
  // Neue Aufgabe (5d/5d): ohne Bearbeiten-Dialog – sie entsteht sofort und steht
  // gewählt in der Detailspalte mit dem Titel zum Eintippen bzw. außerhalb des
  // Aufgaben-Space im eigenen Aufgabenfenster. (__mcOrig: alter Dialog, nur noch
  // für den Umschalter „Event | Task“ im großen Termin-Dialog)
  const origNew = win.createTodoWithDialog;
  if (typeof origNew == "function" && !origNew.__mcOrig) {
    const wrappedNew = function (...args) {
      createTaskDirect(win, ...args).then(done => {
        if (!done) {
          origNew.apply(win, args);
        }
      }, e => {
        log("task create error", e);
        origNew.apply(win, args);
      });
    };
    wrappedNew.__mcOrig = origNew;
    win.createTodoWithDialog = wrappedNew;
    restorers.push(() => {
      if (win.createTodoWithDialog === wrappedNew) {
        win.createTodoWithDialog = origNew;
      }
    });
  }
}

async function createTaskDirect(win, calendar, dueDate, summary, todo, initialDate) {
  const { cal } = ChromeUtils.importESModule("resource:///modules/calendar/calUtils.sys.mjs");
  const { CalTodo } = ChromeUtils.importESModule("resource:///modules/CalTodo.sys.mjs");
  const usable = c => {
    try {
      return !!c && !c.getProperty("disabled") && cal.acl.isCalendarWritable(c) && cal.acl.userCanAddItemsToCalendar(c) &&
        c.getProperty("capabilities.tasks.supported") !== false;
    } catch {
      return false;
    }
  };
  let item;
  if (todo) {
    item = todo.clone();
  } else {
    item = new CalTodo();
    win.setDefaultItemValues?.(item, calendar, null, dueDate, initialDate);
    if (summary) {
      item.title = summary;
    }
  }
  let target = [calendar, todo?.calendar, item.calendar, win.getSelectedCalendar?.()].find(usable) ||
    cal.manager.getCalendars().find(usable);
  if (!target) {
    return false;
  }
  const named = !!item.title;
  if (!named) {
    item.title = tr("New Task");
  }
  item.id = cal.getUUID();
  item.calendar = target;
  await win.doTransaction("add", item, target, null, null);
  let added = item;
  try {
    added = (await target.getItem(item.id)) || item;
  } catch {} // Kandidat fürs Protokoll: es geht mit dem eigenen Stand weiter
  // Titel erst zum Eintippen öffnen, wenn die Ansicht die Aufgabe zeigt
  const editTitle = async (w, ready) => {
    for (let i = 0; i < 40 && !ready(); i++) {
      await new Promise(r => win.setTimeout(r, 25));
    }
    w.__mcEditTaskTitle?.();
  };
  const doc = win.document;
  const tree = doc.getElementById("calendar-task-tree");
  // im Aufgaben-Space: neue Aufgabe in der Liste wählen, Titel zum Eintippen
  if (doc.documentElement.getAttribute("mc-tab") == "tasks" && tree?.view) {
    let index = -1;
    for (let i = 0; i < 40 && index < 0; i++) {
      index = (tree.mTaskArray || []).findIndex(t => t.id == item.id);
      if (index < 0) {
        await new Promise(r => win.setTimeout(r, 50));
      }
    }
    if (index >= 0) {
      tree.view.selection.select(index);
      tree.ensureRowIsVisible?.(index);
      if (!named) {
        const cell = doc.getElementById("calendar-task-details-title");
        await editTitle(win, () => tree.currentTask?.id == item.id && cell?.textContent == item.title);
      }
      return true;
    }
  }
  const nw = await openTaskWindow(win, added);
  if (nw && !named) {
    await editTitle(nw, () => nw.document?.getElementById("calendar-task-details-title")?.textContent == item.title);
  }
  return true;
}

// Schrift Inter in Dokumenten, die sie nicht selbst laden dürfen: im Aufgabenfenster verbietet es die Sicherheitsregel
// der Seite (das @font-face in theme.css lässt sie deshalb aus), die Beschreibung im Termin-Fenster ist ein
// Inhaltsdokument ohne Zugriff auf chrome://mailcards. Schriften aus übergebenen Daten gehen – die Dateien einmal lesen
// und als FontFace übergeben. Auch am Mac (dort ungenutzt, die Prüfungen „Schrift: …“ blenden Inter ein)
let fontData = null;
async function addDocumentFont(main, nw) {
  try {
    fontData ??= Promise.all(["InterVariable.woff2", "InterVariable-Italic.woff2"].map(async name =>
      (await main.fetch(`chrome://mailcards/content/${name}`)).arrayBuffer()));
    const [normal, italic] = await fontData;
    for (const [data, style] of [[normal, "normal"], [italic, "italic"]]) {
      const face = new nw.FontFace("Inter", Cu.cloneInto(data, nw), { style, weight: "100 900", display: "block" });
      nw.document.fonts.add(face);
    }
  } catch (e) {
    fontData = null;
    log("document font error", String(e).slice(0, 120));
  }
}

// Adresse aus einer Aufgabe öffnen: Webseiten im Standardbrowser (loadURI tut ohne Herkunft seit Thunderbird 140
// nichts, GitHub #56). Alles andere bleibt ohne Herkunft: die Aufgabe kann aus einem fremden Kalender stammen
function openTaskLink(url) {
  const main = Services.wm.getMostRecentWindow("mail:3pane");
  if (/^https?:/i.test(url) && typeof main?.openLinkExternally == "function") {
    main.openLinkExternally(url);
    return;
  }
  Cc["@mozilla.org/uriloader/external-protocol-service;1"].getService(Ci.nsIExternalProtocolService)
    .loadURI(Services.io.newURI(url));
}

async function openTaskWindow(main, item) {
  let key = `${item.calendar?.id}:${item.hashId}`;
  const open = TASK_WINDOWS.get(key);
  if (open && !open.closed) {
    open.focus();
    return open;
  }
  const { cal } = ChromeUtils.importESModule("resource:///modules/calendar/calUtils.sys.mjs");
  // Leeres Chrome-Dokument mit XUL-Wurzel statt about:blank: nur dort wirken customtitlebar/chromemargin
  // nachträglich (about:blank hat eine HTML-Wurzel – das Fenster behielt seine Titelleiste, Complete und „…“
  // standen darunter statt in der Zeile der Fensterknöpfe)
  const BLANK = "chrome://extensions/content/dummy.xhtml";
  const nw = main.openDialog(BLANK, "_blank", "chrome,dialog=no,resizable,minimizable,width=500,height=640");
  TASK_WINDOWS.set(key, nw);
  for (let tries = 0; tries < 200 && !(nw.location?.href == BLANK && nw.document?.readyState == "complete"); tries++) {
    await new Promise(r => main.setTimeout(r, 25));
  }
  const doc = nw.document;
  if (nw.closed || nw.location?.href != BLANK || !doc.documentElement) {
    TASK_WINDOWS.delete(key);
    return null;
  }
  try {
    Services.scriptloader.loadSubScript("chrome://global/content/customElements.js", nw);
    // (Stilblätter über windowUtils: die Seite erlaubt per CSP nur chrome:, das Design kommt als Nutzer-Stilblatt)
    for (const href of ["chrome://global/skin/global.css", "chrome://messenger/skin/messenger.css"]) {
      nw.windowUtils.loadSheetUsingURIString(href, nw.windowUtils.AUTHOR_SHEET);
    }
    if (ThemeSheet.active && nw.__mcTheme != ThemeSheet.uri) {
      nw.windowUtils.loadSheetUsingURIString(ThemeSheet.uri, nw.windowUtils.USER_SHEET);
      nw.__mcTheme = ThemeSheet.uri;
      await addDocumentFont(main, nw);
    }
    // Körper wie bisher (Stilregeln „:root[mc-task-window] > body“)
    const body = doc.createElementNS("http://www.w3.org/1999/xhtml", "body");
    doc.documentElement.append(body);
    cardWindow(nw);
    const root = doc.documentElement;
    root.setAttribute("mc-tab", "tasks");
    root.setAttribute("mc-task-window", "");
    const X = "http://www.w3.org/1999/xhtml";
    const xul = (tag, id, cls) => {
      const e = doc.createXULElement(tag);
      if (id) {
        e.id = id;
      }
      if (cls) {
        e.className = cls;
      }
      return e;
    };
    const html = (tag, id) => {
      const e = doc.createElementNS(X, tag);
      if (id) {
        e.id = id;
      }
      return e;
    };
    // Aufbau wie die Detailspalte der Aufgaben in Thunderbird (nur, was die Ansicht braucht)
    const container = xul("vbox", "calendar-task-details-container");
    const details = xul("hbox", "calendar-task-details");
    const actionsBox = xul("hbox", "other-actions-box");
    const toolbox = xul("vbox", "task-actions-toolbox");
    const toolbar = xul("hbox", "task-actions-toolbar");
    toolbar.setAttribute("role", "toolbar");
    const complete = xul("toolbarbutton", "task-actions-markcompleted", "toolbarbutton-1 message-header-view-button");
    complete.append(xul("image", null, "toolbarbutton-icon"), xul("label", null, "toolbarbutton-text"));
    complete.setAttribute("tabindex", "0");
    toolbar.append(complete);
    toolbox.append(toolbar);
    actionsBox.append(toolbox);
    const detailsBox = xul("hbox", "calendar-task-details-box");
    const grid = html("table", "calendar-task-details-grid");
    const titleRow = html("tr", "calendar-task-details-title-row");
    const titleCell = html("td", "calendar-task-details-title");
    titleCell.className = "task-details-value";
    titleRow.append(html("th"), titleCell);
    grid.append(titleRow);
    detailsBox.append(grid);
    details.append(actionsBox, detailsBox);
    const wrapper = xul("hbox", "calendar-task-details-description-wrapper");
    const frame = html("iframe", "calendar-task-details-description");
    // Inhaltsrahmen wie in Thunderbird (fremder Beschreibungstext, keine Programmrechte); vor dem Einhängen setzen
    frame.setAttribute("type", "content");
    wrapper.append(frame);
    container.append(details, wrapper);
    body.append(container);
    // (Thunderbirds Transaktionen, Rückgängig inklusive, liegen im Hauptfenster)
    nw.doTransaction = (...args) => main.doTransaction(...args);
    const solo = { tree: { currentTask: item }, close: () => nw.close() };
    const restorers = [];
    const refresh = hookTaskInfo(nw, restorers, solo);
    const taskCss = `resource://mailcards/taskdesc.css?v=${extensionVersion}`;
    const fill = () => {
      const task = solo.tree.currentTask;
      // (XUL-Wurzel: document.title lässt sich nicht setzen, es liest aber ein HTML-<title> – das legen wir an)
      let titleEl = doc.querySelector("title");
      if (!titleEl) {
        titleEl = doc.createElementNS("http://www.w3.org/1999/xhtml", "title");
        doc.documentElement.prepend(titleEl);
      }
      titleEl.textContent = task.title || tr("Task");
      titleCell.textContent = task.title || "";
      const body = frame.contentDocument?.body;
      if (body && frame.contentDocument.designMode != "on") {
        // (mit Formatierung wie in Thunderbirds Detailspalte; Links öffnen im Browser)
        const frag = cal.view.textToHtmlDocumentFragment(task.descriptionText || "", frame.contentDocument, task.descriptionHTML);
        hookNoteLinks(frag, frame.contentDocument);
        body.replaceChildren(frag);
        const cw = frame.contentWindow;
        if (cw && cw.__mcDesc != taskCss) {
          try {
            cw.windowUtils.loadSheetUsingURIString(taskCss, cw.windowUtils.USER_SHEET);
            cw.__mcDesc = taskCss;
          } catch {} // gewollt: Rahmen schon entladen, beim nächsten Laden erneut
        }
      }
      complete.setAttribute("tooltiptext", tr(task.isCompleted ? "Mark Not Completed" : "Complete"));
      complete.setAttribute("aria-label", tr(task.isCompleted ? "Mark Not Completed" : "Complete"));
      complete.toggleAttribute("data-done", !!task.isCompleted);
      complete.toggleAttribute("disabled", !cal.acl.isCalendarWritable(task.calendar));
    };
    const show = () => {
      fill();
      refresh?.();
    };
    // (abgebrochene Rückfrage bei einem Vorkommen: gespeicherten Stand wieder zeigen)
    solo.reshow = show;
    // Der Rahmen lädt about:blank erst nach dem Einhängen – dann erst füllen
    frame.addEventListener("load", show, { once: true });
    complete.addEventListener("command", () => {
      const task = solo.tree.currentTask;
      const done = !task.isCompleted;
      saveTaskChange(nw, task, stageChange(done ? 2 : 0)).catch(e => log("task complete error", e));
    });
    // (kein eigener Klick-Lauscher: der Klick löst „command“ schon selbst aus, mit doCommand()
    // dazu lief jede Änderung zweimal – die zweite schrieb noch, als das Fenster schon fertig aussah)
    // Änderungen von außen (auch die eigenen) zeigen: neuer Stand bzw. Fenster zu bei gelöschter Aufgabe
    const observer = {
      QueryInterface: ChromeUtils.generateQI(["calIObserver"]),
      onStartBatch() {},
      onEndBatch() {},
      onLoad() {},
      onAddItem() {},
      onError() {},
      onPropertyChanged() {},
      onPropertyDeleting() {},
      onModifyItem(newItem) {
        const cur = solo.tree.currentTask;
        if (newItem.id == cur.id && newItem.calendar?.id == cur.calendar?.id) {
          // (Vorkommen einer Serie: Thunderbird meldet die ganze Serie – das Fenster
          // bleibt beim Vorkommen, sonst zeigte es nach dem Ändern die Serie)
          const info = cur.recurrenceId ? newItem.recurrenceInfo : null;
          // Nur dieses Vorkommen gelöscht: Thunderbird ändert die Serie (removeOccurrenceAt → negatives
          // Datum) statt onDeleteItem zu melden, getOccurrenceFor liefert trotzdem ein Vorkommen – Fenster zu
          if (info?.getRecurrenceItems().some(r => r.isNegative && r.date?.compare(cur.recurrenceId) == 0)) {
            nw.close();
            return;
          }
          const occ = info ? info.getOccurrenceFor(cur.recurrenceId) : null;
          solo.tree.currentTask = occ || newItem;
          // (offene Eingabe: Getipptes bleibt, der neue Stand kommt nach ihrem Ende)
          if (!solo.defer?.()) {
            show();
          }
        }
      },
      onDeleteItem(gone) {
        const cur = solo.tree.currentTask;
        if (gone.id != cur.id) {
          return;
        }
        const target = solo.tree.__mcMovingTo;
        solo.tree.__mcMovingTo = null;
        if (!target || target.id == calendar.id) {
          nw.close();
          return;
        }
        // eigenes „Move to List“: Beobachter und Fensterschlüssel ziehen in die neue Liste um
        currentTaskState(cur, target).then(moved => {
          if (!moved || nw.closed) {
            nw.close();
            return;
          }
          calendar.removeObserver(observer);
          calendar = target;
          calendar.addObserver(observer);
          TASK_WINDOWS.delete(key);
          key = `${target.id}:${moved.hashId}`;
          TASK_WINDOWS.set(key, nw);
          solo.tree.currentTask = moved;
          if (!solo.defer?.()) {
            show();
          }
        }).catch(e => {
          log("task window move error", e);
          nw.close();
        });
      },
    };
    let calendar = item.calendar;
    calendar.addObserver(observer);
    const onKey = event => {
      if (event.key == "Escape" && !event.defaultPrevented && !doc.querySelector("input:focus, .mc-ti-input")) {
        nw.close();
      }
    };
    nw.addEventListener("keydown", onKey);
    const closeWith = () => nw.close();
    main.addEventListener("unload", closeWith, { once: true });
    nw.addEventListener("unload", () => {
      TASK_WINDOWS.delete(key);
      try {
        calendar.removeObserver(observer);
      } catch {} // gewollt: Beobachter schon entfernt
      main.removeEventListener("unload", closeWith);
      for (const r of restorers.reverse()) {
        try {
          r();
        } catch {} // gewollt: Fenster schon weg, übrige Aufräumer laufen weiter
      }
    }, { once: true });
    if (frame.contentDocument?.readyState == "complete") {
      show();
    }
    nw.focus();
  } catch (e) {
    log("task window error", e);
  }
  return nw;
}
