// Lädt extension/api/implementation.js ohne Thunderbird (schnelle Logik-Tests,
// Reihe „schnelle Logik-Tests“ 1/3). Thunderbirds Grundobjekte (ChromeUtils,
// Services, Cc, Ci, Cu …) sind Attrappen: jeder Zugriff liefert wieder eine
// Attrappe, Aufrufe tun nichts. Einstellungen (Services.prefs) liegen in einer
// Map, die die Tests setzen können. Die unveränderte Datei bekommt nur eine
// angehängte Zeile, die die Namen aus OFFEN herausreicht – wird einer
// umbenannt, scheitert der Lader-Test (lader.test.mjs) mit seinem Namen.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

const SRC = fileURLToPath(new URL("../../extension/api/implementation.js", import.meta.url));
// Teile, die implementation.js mit loadPart() nachlädt (api/texte.js …)
const teil = name => fileURLToPath(new URL(`../../extension/api/${name}`, import.meta.url));

// ausgewählte innere Namen von implementation.js
export const OFFEN = ["StatusBaustein", "statusKopfKonten", "accountColors", "ACCOUNT_PALETTE", "enableCalendarOffline", "SEARCH_ATTACH_ATTRIB", "GLODA_MIN_CHARS", "cubicBezier", "appleFolderName", "appleFolderTitle", "starredOfAccount", "STARRED_FOLDER_NAME", "SCHEDULED_FOLDER_NAME", "BDAY_PREF", "userAction", "undoSendShortcutApplies", "Thanks", "TRANSLATIONS", "DE", "FR", "ES", "IT", "tr", "parseNatural", "quickTitle", "quickSerieEnde", "TASK_LISTS", "taskListFilter", "TASK_ARCHIVED_PROP", "isTaskArchived", "taskInList", "archiveAction", "trn", "foldersText",
  "shortcutsURL", "accountReorder", "downloadStarredForOffline", "ruleLists", "colonLabelText", "isFieldLabel", "isShortLabel", "fixPromptColon", "orderAddonMenu", "ownedElement",
  "DONATE_URL", "THANKS_UPDATE_DAY_PREF", "UpdateNote", "MULTIWEEK_BUFFER_WEEKS", "listDeleteText", "msgStillInFolder", "rowGone",
  "timeTypeDigit", "timeStep", "segAria", "durationText", "endFromTime", "dateTypeDigit", "dateFinish", "systemDateFormat", "dateStep", "monthWeeks", "daysInMonth", "mapsUrl", "openMaps", "mapsService", "mapsServices", "mapsAppExists", "MAPS_NAMES", "occurrenceBefore",
  "initialsFor", "decodeEntities", "stripHtml", "cleanPreview", "searchDate", "hitRanges", "markRanges", "searchSuggestRows", "searchSuggestRetarget", "searchMatchSplit", "searchRecentAdd", "searchFilterSpecs", "searchGroupTerms", "searchContactFilter", "searchCapText", "searchAttachMatch", "searchAttachLike", "emojiFor", "resetEmojiRules", "isTextSymbol", "senderLabel", "orgDomain", "anbieterName", "appleListDate", "headerDateText",
  "UndoSend", "SendLater", "sendLaterBuiltId", "sendLaterCopyMarker", "sendLaterCopyHits", "sendLaterLocked", "TagMenus", "Remind", "FollowUp", "Weather", "SpacesOrder", "FifthSpace", "AddonWeb", "escapeBelongsToPage",
  "PstFs", "PstImport", "ArchiveAccount", "hookArchiveAccount", "overflowPills", "headerPills", "searchLack", "searchOpenWidth", "glideAt", "hookTouchMenu", "hookMultiweekScroll", "hookMultiweekBuffer", "monthDayOnTop", "monthMoreCut", "appleEventLayout", "hookDateTimePickers", "EMOJI_RULES", "calDayKey", "calSearchMatch", "calSearchGroups", "occurrenceScope", "shiftSeriesTime", "datelessFix", "findCode", "log", "LogoCache", "MacPhotos", "AvatarResolver", "EarlyTheme", "ToolbarStart", "ThemeSheet", "cropSvg", "paneShortcut", "paneShortcutBlocked", "accessCuesHidden", "keyboardCuesFromMask", "accessCuesStep", "bildAnteil", "bildFarbe", "recentMailPick", "recentMailFolders", "kachelMessen", "kachelAnteil", "manifestIcons", "LOGO_MISS_V", "BILD_MAX_MS", "animiere", "syncListView", "conversationRoot", "threadCommandTarget", "cardCommandTarget", "conversationTarget", "conversationReady", "spaceAction", "nextMailRow", "mailZoomStep", "sideGrowWatch", "contactPickerGroups", "contactPickerEntry", "phoneKey", "sameContact", "contactClusters", "leistenImmer", "SETTINGS", "discardTo", "taskStage", "taskView", "setTaskStage", "setTaskCancelled", "quickFieldState", "saveScope", "conversationPick", "conversationSlot", "isDraft", "conversationNext", "queueTaskSave", "TASK_SAVES", "currentTaskState", "saveTaskChange", "archiveTasks", "reopenTasks", "swapAlarm", "alarmKey", "wallDate", "zoneDate", "zoneNow", "fromZoneDate", "AlarmAlerts", "seriesBatchAvailable", "seriesBatchStarted", "hookFollowingOccurrences", "isPublicHttps", "isPrivateAddress", "gegenstelleUrteil", "fetchWithTimeout", "logLine", "commandRedirectReady", "CardEnhancer", "ConversationCards", "cardHdrOf", "cardStateHdrs", "cardSeen", "cardFitHeight", "listRowCommand", "frontMailView", "importFirst", "lazyModule", "runSteps", "wrapFn", "calSearchStep", "calSearchKeyApplies", "calSearchSort", "calSearchTodayIndex", "calSearchWindow", "calSearchGrow", "calSearchEdge", "quickBounds", "repeatStartFix", "repeatPlain", "eventSpanOfTask", "swapRepeatRule", "reminderOffsetText", "keyActivates", "keyStation", "keyStationPress", "focusLost", "isArchiveKey", "taskWindowKey", "appleForwardHeader", "bestContact", "importBusy", "mapBegrenzen", "LOGO_MAX_ANZAHL", "LOGO_MAX_BYTES", "RequestMemo", "previewKey", "coalesceFrame", "isDuplicateAt", "latestInThread", "systemTime", "gmailFolderHidden", "gmailRowHide", "gmailNotesFetch", "searchCapKey", "suggestArrowKey", "syncTitlebar", "syncCalendarDefaults", "restoreUserPrefs", "holdUserPrefs", "uninstallWatcher", "ruleEditable", "accountPageReload", "embeddedAccountPage", "accountManagerVia", "accountPageFreshen", "prefMailWin", "prefMailItem", "prefMailRun", "prefMailLater", "calendarNote", "ladeCtypes", "captionWidth", "captionLead", "topLeftReserve", "todayBtnRoom", "customizeButtons", "toolbarFreiflaeche", "toolbarNeed", "syncSkipFocus", "clearSkipFocus", "toolbarGewaehlt", "toolbarMerker", "toolbarHakenAb", "hasSidePane", "kanteNachLaden", "registerActorFresh", "ghostBefore", "dupStep", "sortAbgleich", "collapsedSelection", "collapsedDeleteAsk", "hiddenCopyCount", "folderKeyRows", "folderDrawnOrder", "collapsedModesToggled", "sendOutboxNow", "agendaNowIndex", "timezoneSupport", "quickTaskLine", "quickPriority", "quickWallTime", "wallDateAt", "wallHM", "zoneInstant", "zoneShift", "quickCatLimit", "quickCatPick", "DarkSwitch", "hookDarkSwitch", "strayDeleteKey", "folderSideTarget", "chatBadgeMany", "favouritePlace", "datelessSeries", "watchTabStop", "unwatchTabStop", "migrateContactPhotos", "applySendDefaults", "SEND_PREFS", "OLD_CONTACT_PREFS", "REMOVED_OPTION_PREFS", "roehreNeu", "roehreAlt", "roehreAltLicht", "roehreNeuAb", "roehreAltAb", "ROEHRE_D", "ROEHRE_RAND_ALT", "roehreZustand", "roehreNeuZuAlt", "roehreAltZuNeu", "ROEHRE_LAGEN", "roehreLichtAn", "cardViewCurrent", "cardRestHeight", "archiveResult", "archiveErrorId", "verfassenSchrift", "isComposeSystemFont", "birthdayKey", "ContactDups", "wheelNotch", "wheelSpring", "dayIntoView", "TAG_DISPLAY_COLORS", "tagDisplayColor", "tagShield", "tagColorRules", "composeEntryChecked", "mailFitWidths", "mailStripColor", "mailStripReach", "mailZoomBase", "stripReach", "stripReachReset", "touchHoldDecide", "TOUCH_HOLD_MS", "TOUCH_HOLD_SLOP", "TOUCH_HOLD_LATE", "hookTouchHoldDrag", "hookTouchMailDrag", "mailSlack", "quickSideY", "quickGrowY", "quickRoomY", "ghostScrollBy", "QUICK_TITLE_MID", "TASK_STAGES", "isTaskCancelled", "taskShownStage", "zoomPercentText", "zoomTargets", "mailZoomCommand", "unifiedWait", "edgeStrength", "agendaDayRests", "zoomCommandBase", "convCardKey", "convCardStep", "convCardScroll", "quickInvitees", "quickPersonName", "quickInviteStep", "quickInviteQuestion", "quickInviteAnswer", "quickInviteTimes", "QUICK_FIELDS", "localFoldersName", "quickServerInvites", "quickHoldServerInvites", "quickScheduleAgentFn", "quickOrganizerFor", "quickSwapOrganizer", "quickInviteBack", "quickSaveItem", "tagGapMarks", "monthArrowWeeks", "folderSiblings", "folderPlace", "folderMoved", "outboxStep", "quickEndInvalid", "twinRow", "attachmentColumns", "quoteAttribution", "quoteLeadIn", "foldQuotedHistory", "CalSearch", "quickRestoreText",
  "StatusBaustein", "statusKopfKonten", "accountColors", "ACCOUNT_PALETTE", "enableCalendarOffline", "SEARCH_ATTACH_ATTRIB", "GLODA_MIN_CHARS", "cubicBezier", "appleFolderName", "appleFolderTitle", "starredOfAccount", "STARRED_FOLDER_NAME", "SCHEDULED_FOLDER_NAME", "BDAY_PREF", "shortcutsURL", "accountReorder", "downloadStarredForOffline", "ruleLists", "colonLabelText", "isFieldLabel", "isShortLabel", "fixPromptColon", "orderAddonMenu", "ownedElement", "renamePersonalBookOnce", "restorePersonalBookName", "personalBookState", "markCollectedRows", "cleanupAfterUninstall", "hookCardCount", "hookAllContactsLabel", "hookLastContact", "hookPhotoDialog", "watchPersonalBook", "applyTaskView", "setTaskView", "syncTaskListFilter", "taskListKey", "defineTaskLists", "relinkTaskTree", "Rollbalken", "accountUnread", "accountSummary", "openAccountPage", "linuxRowHeights", "linuxFontSize", "hookAddonList", "restoreAddonList", "themeColors", "enableThemeTile", "THEME_TILE_EVENTS"];

// Attrappe: Funktion (aufrufbar, konstruierbar) hinter einem Proxy
function attrappe(name = "attrappe") {
  const f = function () {
    return attrappe(`${name}()`);
  };
  return new Proxy(f, {
    get(target, key) {
      if (key === Symbol.toPrimitive) {
        return () => "";
      }
      if (key === "then") {
        return undefined; // kein Promise
      }
      if (key === Symbol.iterator) {
        return function* () {};
      }
      if (!(key in target)) {
        target[key] = attrappe(`${name}.${String(key)}`);
      }
      return target[key];
    },
    apply: () => attrappe(`${name}()`),
    construct: () => attrappe(`new ${name}`),
  });
}

export function lade({ prefs = {}, os = "Darwin", locale = "en-US" } = {}) {
  const store = new Map(Object.entries(prefs));
  const lies = fallback => (key, def) => (store.has(key) ? store.get(key) : def ?? fallback);
  const Services = attrappe("Services");
  Services.appinfo.OS = os;
  Object.assign(Services.prefs, {
    getBoolPref: lies(false), getIntPref: lies(0), getCharPref: lies(""), getStringPref: lies(""),
    setBoolPref: (k, v) => store.set(k, v), setIntPref: (k, v) => store.set(k, v), setCharPref: (k, v) => store.set(k, v),
    setStringPref: (k, v) => store.set(k, v), clearUserPref: k => store.delete(k), prefHasUserValue: k => store.has(k),
    addObserver() {}, removeObserver() {},
  });
  Services.locale.appLocaleAsBCP47 = locale;
  Services.locale.regionalPrefsLocales = [locale];
  Services.wm.getEnumerator = () => [];
  // ohne Thunderbirds Liste der Domain-Endungen: orgDomain() nimmt seine eigene
  Services.eTLD.getBaseDomainFromHost = () => {
    throw new Error("NS_ERROR_NOT_AVAILABLE");
  };
  const ChromeUtils = attrappe("ChromeUtils");
  ChromeUtils.importESModule = name => attrappe(name);
  ChromeUtils.defineESModuleGetters = () => {};
  // loadPart(): Teil aus extension/api in denselben Kontext (gemeinsamer globaler Bereich wie in Thunderbird)
  Services.scriptloader.loadSubScriptWithOptions = url => {
    const datei = teil(String(url).split("/").pop());
    vm.runInContext(readFileSync(datei, "utf8"), context, { filename: datei });
  };
  const context = vm.createContext({
    ChromeUtils, Services, Cc: attrappe("Cc"), Ci: attrappe("Ci"), Cu: attrappe("Cu"), Cr: attrappe("Cr"),
    ObjC: attrappe("ObjC"), IOUtils: attrappe("IOUtils"), PathUtils: attrappe("PathUtils"),
    console, URL, TextEncoder, TextDecoder, Intl, structuredClone, setTimeout, clearTimeout,
  });
  context.globalThis = context;
  const src = readFileSync(SRC, "utf8") +
    `\n;globalThis.__offen = {${OFFEN.map(n => `${n}: typeof ${n} == "undefined" ? undefined : ${n}`).join(", ")}};\n`;
  vm.runInContext(src, context, { filename: SRC });
  return { ...context.__offen, prefs: store, context };
}
