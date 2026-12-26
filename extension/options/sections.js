// Optionen von halo.spaces – gemeinsam für die Einstellungsseite (options.js)
// und die Suche in Thunderbirds Einstellungen (implementation.js lädt diese
// Datei über resource://mailcards/options/sections.js). t: Übersetzung
"use strict";

// Nur was sich nicht direkt in der Oberfläche einstellen lässt (wie Apple Mail):
// Breite der Mailliste (Trennlinie ziehen, Doppelklick), doppelte Kontakte
// (Adressbuch → Ansicht), Vorschauzeilen (Mail → Ansicht) und Geburtstage
// (Häkchen am Kalender „Geburtstage“ in der Kalenderliste) und das Adressbuch
// „Gesammelte Adressen“ („…“-Menü der Kontaktliste) stehen hier bewusst nicht;
// ihre Prefs bleiben. type: "action" ist ein Knopf (button) statt Schalter.
// Wenig auf einmal (wie Apple): je Zeile ein kurzer Satz, Einzelheiten im ⓘ
// (info); Zeilen mit showIf: [Schlüssel, Werte …] erscheinen erst, wenn die
// Option davor passt; collapsed: Abschnitt eingeklappt. Keine Gedankenstriche
// in den Texten
// Reihenfolge (Maintainer 17.11.2026: „in den settings under halo.spaces sollte der punkt "spaces" an
// oberster stelle gesetzt werden“; 20.11.2026: „appearance und spaces in den einstellungen bitte
// zusammenfassen und ganz oben in den halo.spaces settings zeigen“): zuerst die gemeinsame Gruppe
// „Appearance & Spaces“ (Name mit „&“ wie „Desktop & Dock“ der Systemeinstellungen), dann je Space eine
// Gruppe in der Reihenfolge der Bereichsleiste (nur Spaces mit eigener Einstellung, keine leeren
// Gruppen), Fehlerbehebung zuletzt
var SECTIONS = (t, mac = false) => [
  [t("Appearance & Spaces"), [
    // (Name ohne Erklärzeile, Maintainer 10.12.2026 über den Designer, Variante A)
    { key: "sidebarGlow", label: t("Color glow") },
    { key: "earlyTheme", label: t("Design without flicker at start"),
      hint: t("From the next start."), info: t("Writes a userChrome.css into your profile.") },
  ]],
  [t("Mail"), [
    { key: "fullConversation", label: t("Show whole conversation"),
      hint: t("Received and sent messages together."), info: t("From all folders. Older read messages are collapsed.") },
    { key: "conversationNewestFirst", showIf: ["fullConversation", true], label: t("Show most recent message at the top") },
    { key: "unreadTint", label: t("Tint unread messages"),
      hint: t("Light accent colour behind unread messages.") },
    { key: "undoSend", type: "select", options: [0, 10, 20, 30], labels: { 0: t("Off") }, unit: t("seconds"),
      label: t("Undo Send"), hint: t("Time to take a sent message back.") },
    { key: "followUp", label: t("Follow-Up Suggestions"), hint: t("Above the inbox: your messages that got no reply.") },
    { key: "discardTo", type: "select", options: ["archive", "trash"], labels: { archive: t("Archive|folder"), trash: t("Trash") },
      label: t("Move discarded messages into"), hint: t("When you swipe left on a message.") },
    // ein Schalter für alle Kontaktbilder (Fotos, Kontakte-App, Logos); keywords: weitere Suchbegriffe für die Suche
    // der Einstellungen (sie sieht nur Bereich, Name und Erklärzeile), damit auch die alten Namen treffen
    { key: "contactPhotos", label: t("Show contact photos in the message list"),
      hint: t("Sender websites are asked for their logos."),
      info: t("Photos from the address book and, on the Mac, from the Contacts app (macOS asks for access once), plus the logo of the sender’s website (BIMI or icon). Off: no outside requests."),
      keywords: ["logo", "logos", "BIMI", "favicon", "avatar", "photo", "picture", "contact"] },
    { key: "darkMessages", needs: "darkReader", label: t("Dark backgrounds for messages"),
      hint: t("In dark mode."), info: t("Thunderbird recolours HTML messages carefully. Images stay as they are.") },
    { key: "plainTextSystemFont", label: t("Messages in system font"),
      hint: t("Calm and easy to read."), info: t("Messages with their own font keep it. Off: Thunderbird’s fonts.") },
  ]],
  [t("Calendar"), [
    { key: "calendarEmoji", label: t("Emojis before event titles"),
      hint: t("🎂 birthday, 🏋️ training, 🦷 dentist …") },
    { key: "emojiCustom", type: "textarea", showIf: ["calendarEmoji", true], label: t("Own keywords"),
      hint: t("One per line: keyword = emoji or symbol. They take precedence."),
      placeholder: t("Book club = 📖\nChoir = 🎶") },
    { key: "weather", label: t("Weather in the Today Pane"),
      hint: t("The symbol next to the title shows the weather."),
      info: t("Asks open-meteo.com about every 30 minutes. Off: no symbol next to the title, no outside requests.") + " " + t("Weather data: Open-Meteo.com, CC BY 4.0") },
    { key: "weatherPlace", type: "place", showIf: ["weather", true], label: t("Place"),
      info: t("The system asks for permission once."), placeholder: t("City") },
    { key: "timezoneSupport", label: t("Time zone support"), hint: t("Choose a time zone for each event.") },
  ]],
  // fünfter Platz der Bereichsleiste (Chat, Bereich einer Erweiterung, Webseite, nichts) in der Reihenfolge der
  // Spaces nach Kalender (Aufgaben und Adressbuch haben keine Einstellung; Maintainer 17.11.2026: „der punkt "Chat -
  // Fifth space" in die halo.spaces einstellungen verschoben werden und dort bei den settings in der reihenfolge der
  // spaces platziert werden“); unter „Chat & More“ bleibt nur der Hinweis, solange dort nicht Chat steht
  [t("Fifth space"), [
    { key: "fifthSpace", type: "select", options: ["chat", "addon", "web", "none"],
      labels: { chat: t("Chat"), addon: t("Space of an add-on"), web: t("Website"), none: t("Nothing") },
      label: t("In the place of Chat") },
    { key: "fifthSpaceAddon", type: "select", choices: "fifthSpaceAddons", showIf: ["fifthSpace", "addon"],
      label: t("Add-on"), hint: t("Opens unchanged in its own tab.") },
    { key: "fifthSpaceUrl", type: "url", showIf: ["fifthSpace", "web"], label: t("Address"),
      hint: t("Opens like an app."), placeholder: "https://…" },
  ]],
  // Fehlerbehebung: nur, wenn etwas nicht stimmt (eingeklappt). Design und
  // eigene Symbole lassen sich nur noch über about:config abschalten
  // (extensions.mailcards.bundledTheme, .appleIcons), als Notausgang für Support;
  // Updates nach Thunderbirds Einstellung im Add-ons-Manager
  [t("Troubleshooting"), [
    { key: "calendarOffline", label: t("Offline copy for online calendars"),
      hint: t("Faster loading."), info: t("Re-creates the calendars once.") },
    // Knopf statt Schalter: die Reihenfolge ändert sich per Ziehen oder Alt+Pfeil in der Leiste
    { key: "spacesOrderReset", type: "action", label: t("Order of spaces"),
      hint: `${t("Drag a space up or down in the bar.")} ${mac ? t("With the keyboard: Alt+↑ or Alt+↓.").replaceAll("Alt+", "⌥") : t("With the keyboard: Alt+↑ or Alt+↓.")}`, button: t("Reset") },
    { key: "debug", label: t("Detailed log"),
      hint: t("mail-cards-debug.log in the profile."), info: t("Includes sender addresses.") },
  ], { collapsed: true }],
];
