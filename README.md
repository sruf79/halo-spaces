# halo.spaces

<p align="center">
  <img src="extension/about/icon.svg" alt="halo.spaces logo" width="128">
</p>

<p align="center">
  <b>A modern, colorful revamp of Thunderbird:</b><br>
  all your spaces in one glass tube, a neon ring around the active one, and clean design and powerful features for Mail, Calendar, Contacts, Tasks and Chat.
</p>

<p align="center">
  <a href="https://github.com/sruf79/halo-spaces/releases/latest"><img src="https://img.shields.io/github/v/release/sruf79/halo-spaces?label=version" alt="Latest version"></a>
  <a href="https://github.com/sruf79/halo-spaces/releases"><img src="https://img.shields.io/github/downloads/sruf79/halo-spaces/total?label=downloads" alt="Downloads"></a>
  <img src="https://img.shields.io/badge/Thunderbird-153%2B-0a84ff" alt="Thunderbird 153 or newer">
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MPL%202.0-green" alt="Mozilla Public License 2.0"></a>
</p>

<p align="center">
  <img src="screenshots/mail-inbox.png" alt="halo.spaces: inbox with message cards, sender pictures, the message and the Today pane" width="100%">
</p>

<p align="center">
  <a href="https://github.com/sruf79/halo-spaces/releases/latest"><b>Download the latest version</b></a>
  &nbsp;·&nbsp; <a href="#installation">Installation</a>
  &nbsp;·&nbsp; <a href="#whats-new-in-3690">What's new</a>
</p>

halo.spaces is **one package** for Thunderbird 153 or newer: the design, its own
clean icons and an extension for everything a theme alone can't do. Install it,
and Thunderbird looks and feels different right away, from the main window down
to settings, dialogs and printouts. No restart, no settings to hunt for, and you
don't need a `userChrome.css`. Updates arrive automatically.

All screenshots show made-up test data.

---------------------------------------------------------------

## Features

### A face for every sender

<img src="screenshots/sender-pictures.png" alt="Message list with contact photos, company logos and initials" width="40%" align="right">

Every message gets a round sender picture, **automatically**:

- the **photo from your address book**,
- or from the **Contacts app on your Mac** (macOS asks for access once),
- the company's official **BIMI logo**,
- the **icon of the sender's website**,
- otherwise **colored initials**.

One switch turns them all off: **Settings → halo.spaces → Mail → Show contact photos in the message list**.
Off means no pictures in the list and no requests to sender websites.

The list shows calm message cards with a two-line preview, time, star and
paperclip. Unread mail can get a light accent tint, replied and forwarded
mail a small arrow, a conversation shows its count.
Attachments sit below the message as tiles with their own save button;
verification and sign-in codes appear above the message with a Copy button.

<br clear="right">

### Calm design, light and dark

<p align="center">
  <img src="screenshots/mail-dark.png" alt="halo.spaces in dark mode" width="100%">
</p>

- **Light and dark** follow macOS, the **accent color** follows your system
- **Colored spaces** on the left: Mail, Contacts, Calendar, Tasks and Chat sit in one slim glass tube, all with the same toolbar and sidebar edges. A neon ring in the color of the space marks the active one; when you switch, the new ring grows with a small spring while the old one shrinks. "Color glow" in Settings turns off the light and the motion, the ring stays
- Its **own icons** throughout: toolbar, folders, menus
- **Scrollbars only while you scroll**, as a slim capsule that fades out
- Sidebars **slide** in and out: hide the sidebar with its button or ⌃⌘S; when hidden, rest the pointer at the left edge and it floats in; drag a divider all the way to close it, double-click it to reset
- When the window gets narrow, the search field shrinks to the magnifier and whole button groups move into a » menu
- Questions appear as a **sheet** at the top of the window; settings, account setup, import and other dialogs share the same calm cards
- Messages in the **system font**, **Interface Text Size** in the View menu, and **Increase contrast** in the accessibility settings is respected

### Today pane with weather

<img src="screenshots/today-pane.png" alt="Today pane with mini calendar, today's weather and the event list" width="32%" align="right">

The Today pane runs to the top of the window and stays the same in every space:

- a **mini calendar**
- **Today** with the **current weather** below it, for your city or your location (optional, data from Open-Meteo)
- an **event list** for the whole month and at least the next two weeks, with "now" and "in 2 hr" for upcoming events
- a **+** at the bottom opens the quick event window
- Control-Command-T shows and hides the Today pane

<br clear="right">

### Search that answers right away

<p align="center">
  <img src="screenshots/search.png" alt="Search results in the message list with highlighted matches" width="100%">
</p>

The search field sits top right:

- results from Thunderbird's index appear **instantly**, also matches **only in the message text**, highlighted word by word
- a background search then checks the folder and adds mail that isn't indexed yet, **without duplicates**
- it starts in **all mailboxes**; a Search section at the top of the folder list switches to **one account** or the **mailbox you came from**, and every result shows its folder and account
- a person with several addresses is found with all of them
- **Search for "Name"** at any sender or recipient finds all mail from and to that person

### Conversations

<p align="center">
  <img src="screenshots/conversation.png" alt="A conversation with received mail and your own replies" width="100%">
</p>

- **Whole conversations**: received mail and your own replies from Sent, from all folders; older read messages fold away
- Newest at the top or at the bottom, your choice
- Click a message and Reply, Reply All and Forward act on that one; right-click a collapsed conversation to reply to it directly
- Long quoted history folds behind **See More**
- The **space bar** reads on: it scrolls the message and then moves to the next one

### Mail that helps

- **Undo Send**: take a message back for a few seconds after sending (time adjustable)
- **Send Later**: tonight, tomorrow morning or a time of your choice, from the arrow on the send button
- **Remind Me**: the message comes back unread in an hour, tonight, tomorrow or next week
- **Follow Up**: a gentle note about your own messages that got no reply
- **Filter menu**: hold or right-click the filter button for Unread, Starred, Only from Contacts or Only Mail with Attachments
- **Quick Look** for attachments: press the space bar in the attachment list or choose Quick Look from its menu (macOS, Thunderbird 158 or newer)
- **Mailing lists** show a quiet note with Unsubscribe, which disappears once you're out
- **Unified inboxes**, Inbox always first; **Starred** at the top of every account and **All Starred** for all accounts in Favorites; **Outbox** shows up below them only while a message is stuck, and **On My Mac** sits below all accounts
- **Rules**: all rules of all accounts in one list in Settings, each with its own switch
- **Import Outlook data files (PST)** from File > Import…: mail, contacts, events and tasks, without duplicates; **Archive Account Locally** keeps a local copy of an account, later runs copy only new mail
- **Encryption** at a glance: a clear lock while writing, a quiet lock and seal on encrypted or signed mail
- Optional **dark backgrounds for messages** in dark mode

### Writing

<p align="center">
  <img src="screenshots/compose.png" alt="Writing window with the account dot next to the sender" width="100%">
</p>

- A calm **writing window**: symbols-only toolbar, round send button, format bar on demand, attachments as tiles
- The **⊕** at the end of the recipient line opens your contacts in a small window right below it
- The sender shows the **account color**, so you can tell the account at a glance
- Cc has its own row; Bcc and Reply-To are switched on in the View menu

### Calendar and tasks

<p align="center">
  <img src="screenshots/calendar-month.png" alt="Calendar month view with symbols before event titles" width="64%">
  <img src="screenshots/quick-event.png" alt="Quick event window" width="30%">
</p>

- **Day, Week and Month** in the title bar; Month scrolls smoothly through the weeks, the arrows jump by a month
- **Quick event window**: just type, "tomorrow 12:30 for 90 min" or "Fri 9 to 11"; repeat and alerts with custom rules; a double-click or right-click › New Event opens it right there
- Type date and time right in the fields; change one occurrence or all future events of a series; search shows matches in a panel next to the calendar
- A clear **event window** with cards for time, location, invitees and calendar; a click on the location opens it in Maps, Google Maps or OpenStreetMap
- A calm **invitation window** with Accept as the main button
- **Emojis** before event titles (birthday, dentist, training …), with your own keywords, also with a single symbol from a symbol font
- **Birthdays** from your address books as their own calendar
- Calm **reminders** as system notifications with a calendar icon showing month and day; a click opens the event

<p align="center">
  <img src="screenshots/tasks.png" alt="Tasks in the Kanban view" width="100%">
</p>

- **Tasks** laid out like Mail: **card** or **Kanban** view, details editable right in the column, archive done tasks

### One address book

<p align="center">
  <img src="screenshots/addressbook-contacts.png" alt="Unified address book" width="100%">
</p>

- All address books in **one list**, duplicates merged, account labels in the account colors; **Search** on a contact shows all mail from and to them
- Contact photos with a **round crop and zoom slider**
- Cards with name or company only, the details on the right

### Your spaces, your order

<img src="screenshots/welcome.png" alt="Welcome window: choosing what goes in the fifth space" width="38%" align="right">

- **Drag** a space up or down in the glass tube to reorder it, Settings included, the others move out of the way; ⌘1 to ⌘5 follow your order
- Don't use Chat? Replace it with **the space of another add-on**, for example your favorite chat or notes add-on, or with **a website** you keep open all day, or with nothing at all
- A short **welcome** after installing asks three questions, one per page: weather, the fifth space and colors. Everything else just works
- Options sit where they belong (preview lines in the View menu, birthdays in the calendar list); the rest is in **Settings → halo.spaces**, found by the settings search

<br clear="right">

### Also on Windows and Linux

It runs on macOS, Windows and Linux. On Windows and Linux you get the bundled Inter font,
the menu bar behind one button and access keys only while Alt is held.

---------------------------------------------------------------

## Installation

1. Download the latest `halo-spaces-<version>.xpi` from
   [Releases](https://github.com/sruf79/halo-spaces/releases).
2. In Thunderbird open **Add-ons and Themes** → gear icon →
   **Install Add-on From File…** and choose the file.
3. That's it. The design is active right away, no restart needed.

You only need the `.xpi`. The shell and Python scripts in this repository are
developer tools for building and testing, there's nothing to run.

On first install halo.spaces sets **Themes** to **System theme – auto**
(Thunderbird's default), so light and dark follow macOS. Thunderbird's Light or
Dark stay if you chose one; themes from the add-on store paint their own colors
over the design.

Updates arrive automatically (halo.spaces checks when Thunderbird starts, at most every 6 hours, and Thunderbird every 24 hours). To check
right away: **Help → halo.spaces → Check for Updates**.

No `userChrome.css` is needed. An older copy of this theme in your profile's
`chrome` folder takes precedence and would hide updates, so remove it.

### Options

Options that belong to a view are set right there: preview lines under
**View → Preview Lines**, the Collected Addresses book in
the contact list's **…** menu, and the Birthdays calendar with its checkbox in the calendar list. Everything else is
in **Settings → halo.spaces** (including the light and motion in the glass tube under "Color glow"; also via **Help → halo.spaces → Settings…**).
Changes take effect right away unless noted.

---------------------------------------------------------------

## What's new in 3.69.0

- **Account problems at a glance**: a gray warning triangle appears next to an account in the folder list when you are offline, the connection or sign-in fails, or the mailbox is almost full. Click it to see the reason and to try again or open the account settings. Calendars that cannot be read or saved show the same triangle
- **Progress in the sidebar**: checking for mail, sending from the Outbox, importing and archiving show a small progress bar at the bottom of the sidebar
- **Calendar**: "Add Invitees…" in the quick event window now opens only the "Invite Attendees" window, and your entries stay open. Before an invitation goes out, halo.spaces asks whether to send it; "Don't Send" saves the event without inviting anyone
- **Calendar**: the quick event window points to the title of the new event
- **Remote content**: when a message contains blocked remote content, a quiet line above the message offers "Load Remote Content", with more choices behind the arrow
- **Conversation**: the line "On … wrote:" now folds away together with the quoted text, and the button reads "See More from" followed by the name of the person quoted
- **Conversation**: ⌥↓ and ⌥↑ (Alt on Windows and Linux) select the next or previous message card; Esc clears the selection
- **Zoom**: zooming a message briefly shows the zoom level, and ⌘+, ⌘− and ⌘0 now also zoom the message cards of a conversation
- **Plain text messages**: quoted text and signatures are gray, each quote level has the same gray bar, and lines are no longer too long to read comfortably
- **Message view**: the scroll bar now has its own strip at the right edge instead of covering the text
- **Tags**: the five standard tags have clearer colors in light and dark mode, with new symbols in the message list and softer labels in the message header
- **Mailing lists**: after you click "Unsubscribe", the button disappears for that message
- **Folder list**: while you drag a folder, account or rule, a line shows where it will land, and the folder you moved stays selected
- **Tasks**: three states (open, In Progress and Completed) replace the progress percentage, on the cards and on the Kanban board; canceled tasks appear in gray under "Completed"
- **Tasks**: when you type a date in the details, Return saves it right away, and the list no longer jumps while you edit a task
- **Compose**: the status bar is gone; a small capsule above the text shows when a message is being saved or sent. In narrow windows, the » menu now includes priority and encryption with working choices
- **Archive Account Locally**: a folder that Thunderbird is still downloading is no longer reported as not copied, and accounts whose state cannot be confirmed with the server no longer get a check mark
- **Search**: a search is kept when you switch tabs right after typing
- **Toolbar**: the mail buttons no longer jump when Thunderbird starts, and the message list follows smoothly when you show or hide the sidebar
- **Window**: after you enlarge the main window, you can make it as narrow as before again
- **Scrolling**: lists, messages and the Today Pane show one soft shadow below the toolbar instead of a line; in the Today Pane the date stays in view while you scroll through a day
- **Windows and Linux**: "Activity" is now in the Window menu, as on the Mac
- **Language**: clearer and more consistent texts in German, French, Spanish and Italian

## What's new in 3.68.0

- **Attachments**: several attachments below a single message now stay in one row; "+N" opens the rest and scrolls the header, message and attachments together, and "Save All" sits in the same row
- **Folder list**: drag folders within an account to put them in the order you like, including the standard folders and, with Gmail, your labels; nothing is moved on the server
- **Folder list**: "Outbox" appears in the favorites only when a message is stuck there or could not be sent, and nothing else in the list moves; "On My Mac" is always below the accounts
- **Search**: the Up Arrow key in the folder list now reaches the search scopes instead of moving the search to another folder
- **Message list**: after sorting, the visible message stays selected instead of a hidden copy in another folder, so Delete removes the message you see
- **Message list**: no more empty gap next to the list after hiding and showing the sidebar while the Today Pane is open
- **Language**: English texts consistently use American spelling
- **Message list**: the preview line no longer repeats the subject or shows leftover link and image markup
- **Message list**: messages from today show only the time, older ones the short date; the message header spells out the date of older messages when there is room
- **Calendar**: with two to four weeks in view, the arrows move by exactly the weeks shown
- **Calendar**: a keyword without a symbol, such as "airport =", turns off the emoji for matching events
- **Calendar**: in the quick event window, an end time right after the switch to daylight saving time in another time zone is kept

## What's new in 3.67.0

- **Message header**: the sender picture, the line, the message text and the attachments now share one left edge; the picture is smaller and the name is bolder. Newsletters keep their own margins
- **Folder list**: every mail account has its own "Starred" row at the top, and "All Starred" is in the favorites
- **Conversation**: Reply on a message card in a newsgroup answers the group instead of only the sender
- **Conversation**: a single message prints with its full quoted text and without the "See More" button
- **Conversation**: message cards grow with content that used to be cut off or had its own scroll bar, for example some Outlook signatures
- **Follow Up**: when two accounts share the same address, the reply uses the account of the folder the message is in
- **Send Later**: a missing or outdated Outbox index is rebuilt before planning, and if the compose window closes unexpectedly the message is kept as a draft in Local Folders instead of being lost
- **Toolbar**: right-click an empty part of the toolbar to open "Customize Toolbar…"; the "Button style" choice that had no effect is gone from that window
- **Toolbar**: the add-on hint next to the search field glides along when the Today Pane opens or closes, and in the message window the outer buttons are no longer clipped at the corners
- **Sidebar**: the row height follows Thunderbird's density setting (Compact, Default, Touch) in every space
- **Activity window**: new, calmer look with running tasks above finished ones; the progress bars keep their values when another task starts
- **Tasks**: the table view is gone; tasks are shown as cards or on the Kanban board

## What's new in 3.66.0

- **Undo Send**: while the notice for a message waiting to be sent is showing, ⌘Z (Ctrl+Z on Windows and Linux) in the main window brings the message back, and **Edit → Undo Send** appears in the menu. It never acts inside text fields; otherwise Undo works as before
- **Import**: when importing from an Outlook PST file, text that Outlook saved only as RTF now arrives as plain text in messages, contact notes, events and tasks

## What's new in 3.65.0

- **Message list**: after you reverse the sort order in a list that spans several folders (such as All Mailboxes), the same message stays selected and shown on the right. Delete, Archive and Reply always act on the message you see
- **Message list**: the button next to the filter now shows a sort symbol and opens the sort options directly
- **Compose**: text without a chosen font appears in the system font, as in the reading pane. This changes only the display; the message is sent as before, and fonts you choose or set in Thunderbird keep priority
- **Send Later**: the window stays locked until the message is scheduled, quitting with a changed scheduled message continues once it is rescheduled, and a notice that could not be shown without a main window appears as soon as one is open
- **Conversation**: if archiving a message fails, it stays in place with the error message, and nothing else deletes or moves it in the meantime
- **Mail**: scrolling a light message in the dark window no longer puts a dark shadow or gray veil over it
- **Message header**: in dark mode the lock and seal of encrypted or signed messages line up with the star and the light/dark button
- **Contact photos**: round single-color logos with cut-outs no longer appear as an empty colored circle
- **Address book**: the same person in two address books appears only once if any email address or phone number matches, or if their other details do not conflict. Different people with the same name stay separate
- **Address book**: the number at the bottom of the sidebar always counts the contacts of all address books, duplicates once
- **Calendar**: in the month view the mouse wheel scrolls smoothly instead of jumping, and the mini calendar follows the visible weeks
- **Today Pane**: the first line of a day always keeps a small distance from the upper edge, and an event in progress is no longer hidden
- **Toolbar**: in dark mode the Today button turns pure white when pressed, like the other round buttons
- **Archive Account Locally**: a folder gets its check mark when every message that is not deleted is in the archive, even if the server still counts messages marked as deleted
- **Settings**: more dialogs without colons after their labels

## What's new in 3.64.1

- **Calendar**: calendars that still have Thunderbird's pale default color now appear in a clear blue everywhere (list, views, Today Pane, tasks, dialogs). Your own colors stay as they are, and new calendars start with the first free color
- **Calendar**: when a reminder arrives while you are editing the event, Thunderbird no longer asks about changes made elsewhere when you save
- **New Event**: length and next full hour are right on the days the clocks change, also when Thunderbird uses a different time zone than the computer
- **Message header**: in dark mode the star of a starred message is next to the light/dark button instead of on top of it
- **Attachments**: the strip below a message with one attachment and the "+" strip of the Today Pane have the same height and line up
- **Archive Account Locally**: if copying got stuck after a server failure, the summary tells you to restart Thunderbird, and a new run no longer waits five minutes for the blocked folder
- **Settings**: a switch on the halo.spaces page no longer jumps back when you click it while returning to the page
- **Screen readers**: the selected search suggestion and end time are announced, and the choices on the welcome page have names

## What's new in 3.64.0

- **Send Later**: a scheduled message goes out with your latest text, exactly as if you had pressed Send, and waits while the server cannot be reached; if it cannot be sent, you get a notice. A message you reopen shows its scheduled time and keeps it
- **Undo Send**: quitting Thunderbird during the waiting time no longer leaves the message unsent in Drafts, and if sending fails, the window comes back with the error message
- **Remind Me**: messages also come back when Thunderbird was closed for days, when the original folder was renamed or deleted, and when the same message is in two accounts; if a reminder cannot be set, you are told
- **Archive Account Locally**: a check mark appears only when every message is confirmed to be in the archive. One message that cannot be copied no longer stops the folder, Stop also works when the server fails, and the summary says what is missing and why
- **Message list**: Delete, Archive, Move and tags on a collapsed conversation no longer touch hidden copies of the same message, and the arrow keys skip those copies
- **Mail**: switching a message between light and dark no longer reloads it
- **Folder list**: the arrow keys follow the order you see and skip hidden folders, sections open and close with the keyboard, and Send Later and Starred also appear when Unified Folders is off
- **Search**: messages from subfolders of Trash and Junk no longer appear in All Mailboxes and Starred, and the number of results no longer counts hidden copies
- **New Event window**: choose a category, a time zone (new switch "Time zone support" in Settings › Calendar) and, for tasks, a priority; a due date can stay without a time ("Add Time")
- **Calendar**: "Delete All Future Events" no longer deletes the whole series when its first event was moved earlier; a date such as 31 December can be typed straight through; the date picker and the time list open with Alt + Down; old events of long series can be reached in the search results
- **Tasks**: Repeat in the details keeps completed and deleted occurrences, start and due times are right when Thunderbird uses a different time zone than the computer, archived tasks no longer remind you, and "Move to List" keeps the task window open
- **Toolbar**: a pressed button brightens its whole capsule; in Calendar and Chat the search field grows to the left like in Mail
- **Sidebar**: move a space with Alt (Option on the Mac) and the arrow keys; unread chat messages are counted in a red badge; the message list glides along when the sidebar opens or closes
- **Web page space**: the bar above the page always matches the sidebar
- **Touch**: a long press opens the context menu in the message list, folder list, address book and tasks
- **Scroll bars** fade out about twice as fast after scrolling
- **Import from Outlook**: messages, contacts, events and tasks attached to a message are kept as attachments
- **Contact photos**: senders at hosting providers such as github.io show initials instead of the provider's logo
- **Settings**: Back from "Find more add-ons" returns to the part of the Add-ons Manager you came from, and the "ⓘ" hints can be read with the keyboard

## What's new in 3.63.1

- **Conversation**: a click on a message counts while the message is still loading, so Delete no longer removes the message selected in the list instead
- **Message list**: at startup the list stays empty while it loads; "No message found" appears only when the folder is really empty
- **Zoom**: when you zoom a single message, the text under the pointer stays in place, also in wide newsletters
- **Toolbar**: buttons with a single symbol are now true circles, all the same size as their neighbors

## What's new in 3.63.0

- **Conversation**: a message is marked as read only after its card was on screen or you clicked it, so new replies stay unread until you see them. Delete, archive, tag, star and the right-click menu always act on the card you selected and never fall back to another message
- **Calendar**: in Month view the name of the month appears in the grid only while you scroll. Month with two to four weeks opens at the week of the selected day (#94). Search results can be reached with the arrow keys
- **Calendar**: second reminders also arrive for all-day series and read-only calendars; editing "this and all following" no longer risks duplicate events
- **Toolbar**: a new checkbox "Show Today Pane button" in Customize Toolbar hides or shows that button everywhere
- **Linux**: with the window buttons on the left, they no longer overlap the ≡ button, the toolbar or the search field (#92)
- **Windows and Linux**: Activity is now in the Window menu, and all menu entries start on the same edge
- **Windows**: a window stretched over two screens keeps its width, and scroll bars stay visible when the system is set to always show them
- **Settings › Rules**: change the order by dragging or with Alt and the arrow keys, and open the log with "Show Log"
- **Settings**: locked settings are grayed out, and switches always show the value that is really saved
- **Turning off or removing halo.spaces**: your own Thunderbird settings from before are restored more completely, and saved logos, contact photo copies and the log are deleted when you remove it
- **Privacy**: sender logos are fetched only from the sender's main domain, the event window no longer contacts websites for pictures of attendees, and the log now shortens most message and folder addresses unless "Detailed log" is on
- **Import from Outlook**: an import keeps running when you switch to another space; event series with several changed dates arrive complete
- **Compose**: replies, drafts and templates keep quoted text unchanged, and Follow Up uses the address the original message was sent from
- **Search**: a search no longer jumps to another mail tab, and the capsules in the search field can be used without a mouse
- **Tasks**: details can be edited without a mouse, and repeating tasks with only a due date get the right due date each time
- **Reliability**: an error in a single step at startup no longer turns off all of halo.spaces
- **Speed**: the message list and Month view do less work while scrolling

## What's new in 3.62.0

- **Sidebar**: in light mode the glass behind the space icons is calmer, and its edge is as fine as the edge of the toolbar buttons; the glow around the selected icon is shorter
- **Sidebar**: when you switch spaces, the circle around the new space grows and springs slightly while the old one shrinks together with its light; both finish after half a second. The line of light between them is gone
- **Sidebar**: pressing a space icon now looks like a pressed button with a soft glow outside the circle; the welcome pages show the same lighter glass

## What's new in 3.61.0

- **Contact photos**: one switch in Settings › Mail, "Show contact photos in the message list", replaces "Logos from sender websites", "Photos from the Contacts app" and "Show Contact Photo" in the message list menu. When it is off, no pictures are shown and no sender website is asked for a logo. Your earlier choice is kept when you update
- **Compose**: the compose window has a minimum width; when it gets narrow, whole buttons move into the » menu instead of being squeezed, like in the main window
- **Toolbar**: at startup the Filter and "…" buttons above the message list appear right in their final place instead of jumping across the toolbar
- **Menu bar** (Mac): Activity is now in the Window menu; on Windows and Linux it stays under Help › Troubleshooting and is also called "Activity"

## What's new in 3.60.2

- **Sidebar**: in the light appearance the glass tube now looks like real curved glass, with a soft shadow outside; the dark appearance is unchanged. The welcome pages show the same glass
- **Sidebar**: the line of light now also runs to the fifth space (a web page or add-on), also the first time you open it

## What's new in 3.60.0

- **Sidebar**: the space tiles are now one slim glass tube with all your spaces in it; a neon ring in the color of the space marks the active one, with a short soft light in the glass around it. The light line and the light cone next to the folder list are gone
- **Sidebar**: when you switch spaces, the ring closes to a point, a line of light runs through the tube to the new space, and the ring opens there. The new space itself opens right away. The motion is off when your system is set to reduce motion
- **Settings**: "Sidebar glow" is now called "Color glow" and turns off both the light and the motion; your choice is kept
- **Sidebar**: the button that shows and hides the sidebar has a new symbol
- **Sidebar**: Settings can now be moved by dragging like the other spaces; the Spaces menu and ⌘1 to ⌘5 follow the order
- **Welcome**: the window after installing now has four short pages instead of one long one

## What's new in 3.59.0

- **Conversations**: Delete, Shift + Delete, Archive, Move, Copy, Read and Star now act on the card you selected, and the right-click menu on the card under the pointer, instead of the message selected in the list; commands that cannot be applied safely to a single card are greyed out, and pressing Delete again after deleting a card does nothing until you select something
- **Address book**: two people with the same name are only treated as duplicates if they share an email address or, when one of them has none, a phone number; deleting one no longer deletes the other, and the confirmation tells you how many duplicates are deleted along. Contacts with the same name where one has only an email address and the other only a phone number now appear separately
- **Tasks**: what you type in the title, notes, location or URL stays in place when the task is synced or changed elsewhere in the meantime; closing the task window right after typing still saves
- **Tasks**: removing the last date of a repeating task leaves a single task without a date, and a series already damaged this way no longer hides the other tasks in the list
- **Tasks**: open tasks are saved with a valid status, and the percentage of tasks in progress or cancelled is kept
- **Calendar**: closing the quick event window without entering anything no longer creates an empty event or task; its time is shown in your system's format in both sizes
- **Calendar**: the quick event window has a closed border all around, and its tip points exactly at the button, also at the edge of the screen; the custom reminder popover now has a tip as well
- **Today Pane**: the event list sits flush with the edges, without a double line
- **Sidebar**: the selected row is grey in every space, and the first row sits at the same height everywhere
- **Scroll bars**: the handle is a flat, even grey; on the Mac, with "Show scroll bars: Always", the bar stays visible with its track
- **Search**: when the field grows out of the magnifier, the × appears only once there is room for it
- **Toolbar**: buttons are in the right place from the start when Thunderbird opens on the account overview
- **Composing**: in a narrow window with Thunderbird 153, subject, sender and recipients stay inside the window
- **Add-ons and account settings**: buttons and tabs have the same height as everywhere else

## What's new in 3.58.0

- **Search**: find messages by the name of an attachment, with the new row "Attachment name contains" in the suggestions and an "Attachment" capsule; the part you typed now stands out in the suggestions
- **Search**: when the window is narrow, the search field grows out of the magnifier in one smooth movement and stays open while a search is running; closed, it is a round button that no longer slides under its neighbour
- **Conversations**: the space bar now pages through a whole conversation before it moves on, always to the next message in the list; Shift + space pages back
- **Zoom**: pinching and ⌘ + mouse wheel (Ctrl on Windows and Linux) are handled in a new way and also apply to conversations
- **Contact photos on the Mac**: contacts without a thumbnail show their full photo instead of initials (GitHub #89)
- **Message window on the Mac**: a message in its own window can be moved by the empty area of its button row
- **Calendar**: in the month view a mouse wheel scrolls just as far as you turn it and stays there, instead of jumping a whole week
- **Calendar**: the event window shares the design of the invitation and quick event windows, with even rows and aligned text
- **Outlook import**: the summary tells you how many attachments and folders could not be read, Bcc recipients are kept, and the status bar is empty again afterwards
- **Settings**: opening a page from a menu right after switching to another page now works every time
- **Help menu**: the "halo.spaces" entry has no icon anymore, like the entries around it

## What's new in 3.57.0

- **Address Book**: the contact card is new, with a ring and a soft glow in the color of the photo or logo, a "Recent Mail" section with the three latest messages from and to the contact, and two columns in a wide window
- **Address Book**: "Search" and "Show All" on a contact, and "Search for …" in the message header, search Mail for all addresses of that person; the name appears as a grey capsule in the search field and can be narrowed to From or To
- **Send Later**: a "Send Later" row in the favorites lists the scheduled messages of all accounts, the next one on top, with the time they will be sent; a scheduled message you are editing is sent only after you close it (GitHub #70)
- **Toolbar**: the mail buttons appear in the right place at startup instead of jumping there
- **Search**: after switching the scope or the search term no message stays open from before, and the message buttons are disabled until you pick a result
- **Zoom**: photos in a message now grow along with the text
- **Sidebar**: on Windows and Linux the menu bar stays still while the sidebar is shown or hidden

## What's new in 3.56.0

- **Search**: a search now starts in all mailboxes; while it runs, a "Search" section at the top of the folder list lets you switch to one account or to the mailbox you came from, the search term stays; every result shows its folder and account
- **Search**: scrolling a message or conversation stays smooth while a search is still running
- **Zoom**: ⌘+ and ⌘− now enlarge text and pictures of a message together, wide messages scroll sideways; pinch on the trackpad zooms smoothly around your fingers; the zoom level stays until ⌘0
- **Reading**: the space bar scrolls the message smoothly by exactly one visible page, also backwards
- **Sidebar**: showing and hiding the sidebar in Mail runs more smoothly
- **Calendar**: in the month view each notch of the mouse wheel moves by exactly one week in one smooth motion
- **Message list**: the preview starts with the first word, separator lines are left out
- **New message**: picking a contact with the ⊕ button always adds exactly one recipient with the right address, also after a double-click
- **Contact photos on the Mac**: one contact without a thumbnail no longer stops the photo sync (GitHub #89)
- **Today pane**: the dividing line stays in place while the pane slides in and out
- **Tasks**: the glass edge no longer stays over the list after switching from Kanban back to the cards

## What's new in 3.55.0

- **Logo**: the halo.spaces logo follows the look of the app: a ring of five raised parts in the Space colors with Mail (blue) at the bottom, and a neon arc below it like the light line next to the active Space; it adapts to light and dark and appears in the Add-ons list, the Help menu, the About window, Settings and the welcome window

## What's new in 3.54.1

- **Calendar**: the Day/Week/Month capsule sits centered over the calendar area, also on Windows and Linux, and centered in the window when the sidebar is hidden or floating; it glides along without jumping when the sidebar is shown or hidden
- **Sidebar**: on Windows and Linux the menu bar button is a chevron (down when off, up when on) instead of ≡, without blue and without a pressed look

## What's new in 3.54.0

- **Mail**: the "Sort by" menu has a "Newest on Top / Newest on Bottom" group that applies to all folders; the » overflow button is a raised round capsule like the other buttons; a light message in a dark window gets a 16 px inner margin
- **Sidebar**: inactive space tiles are made of tinted glass; the light line is quieter; the first entry in Calendar, Tasks, Settings and the Chat conversation list sits 23 px below the edge like "Favourites" in Mail
- **Calendar**: right-click › "New Event" opens the quick event window at the clicked spot; the "+" in the Today pane opens it directly; "Custom..." for reminders opens a small popover; the month name in the multi-week view no longer covers events; the question for recurring events appears as a calm notice inside the window; "Month" opens without fading in; the quick event window no longer flickers on macOS
- **Settings**: the sections Events and Tasks, Default Search Engine and Window Layout are gone and use fixed defaults; the settings search lists each halo.spaces result only once
- **Compose**: the quote bar of a reply to a forwarded message has no gap on Linux and runs through when only a blank line separates header and text
- **Windows**: the Spaces bar sits on the full pixel in windowed mode without a menu bar

## What's new in 3.53.0

- **Mail**: every message has a 16 px margin on the left and right; conversations show their messages without cards on the same background as a single message, separated by hairlines
- **Mail on macOS**: in a message opened in its own window, the toolbar sits on the line of the window buttons, also for mailing-list messages; in a narrow window whole groups move into a » menu instead of being cut off
- **Sidebar**: between the space tiles and the folder list only the change of tone remains; the light line stands only next to the active tile, without a halo around the tile
- **Address Book**: the sidebar footer reads "1234 contacts" (singular "1 contact"), the full sentence is in the tooltip
- **Calendar**: clicking an event's location opens the map service chosen in Settings › Calendar › Maps; calendar list check boxes use a light outline in the calendar color; the quick event window offers reminders from 10 minutes to 2 days before
- **Settings**: Notifications and Beta Features (Thunderbird 163) get their own tile color and icon

## What's new in 3.52.0

- **Compose**: a grey ⊕ at the end of the recipient line opens your contacts in a floating window below the line (address books and lists on the left, search and names on the right); the Contacts button opens the same window
- **Compose**: attachment tiles show the file name on up to two lines without the size (the size is in the tooltip), and toolbar icons are as large as in the mail toolbar
- **Compose on Windows and Linux**: the menu bar starts hidden; ≡ at the left of the toolbar shows or hides it and is remembered for all compose windows, Alt shows it briefly. On Windows the window has no system title bar: the toolbar moves the window, Send and the window buttons sit on the right
- **Windows**: ≡ sits at the top left above the space tiles and only shows or hides the menu bar, remembered across restarts; File › Open opens saved messages and calendar files on every system
- **Sidebar**: showing and hiding it on Windows and Linux needs fewer layout passes per frame
- **Message header**: "Edit contact" opens as a popover with a hairline and rounded corners

## What's new in 3.51.0

- **Compose**: the message text starts on the same left edge as the To/Cc/Subject labels; recipient chips no longer show a stray grey dot
- **Tasks and Contacts**: card list, kanban columns and contact details get a soft glass edge with a shadow while scrolling
- **Calendar**: "Snooze for" with a custom time uses round grey buttons with halo.spaces icons; the invitation window no longer jumps by one line when it opens
- **Today Pane**: the search field and buttons stay in place at the end of showing or hiding the pane, also on slow machines
- **Chat**: links that a web page in a space opens in a new window go to your default browser instead of an extra tab

## What's new in 3.50.0

- **Sidebar**: the glow next to the active tile is now a calm light rail that follows the tile's color; above and below the tile the line stays neutral, and each color is balanced for light mode
- **Settings**: "Add-ons and Themes" opens the add-on manager in its own tab again, also when Settings is open with add-ons

## What's new in 3.49.0

- **Mail**: switching from an invitation to another message closes the invitation bar ("Accept") right away instead of showing it briefly above the new message
- **Mail**: round sender logos fill the circle without a white ring; logos are also found for websites that show a consent page first, and senders whose main domain redirects get their logo
- **Scroll bars**: the message list, conversation, contact list and message text no longer flicker when dragging all the way to the top; the vertical thumb has light across its width
- **Search fields**: the clear button (×) is a grey disc with a light ×
- **View menu**: Folder List, Today Pane and Status Bar switch between "Hide …" and "Show …" like Message Pane
- **Welcome**: a new question "Do you like colors?" turns Sidebar glow on or off right away
- **Calendar**: after a double click on a day with an all-day event, the new event appears below the all-day event from the start; the floating calendar sidebar no longer cuts off the mini calendar when the shared sidebar is narrow
- **Today Pane**: the arrow of the "+" popover no longer jumps from the middle to the right
- **Address Book**: the sidebar footer shows the short form "Total" with the count on one line, the full sentence as a tooltip

## What's new in 3.48.0

- **Conversations**: the conversation view appears once the cards in view are loaded and measured, without empty frames or a jump; a card's height follows the bottom of its message text and no longer flips between two heights, and a single message is never outlined. Reply and Forward in the toolbar act on the card you clicked, also when the focus is inside the message view below the cards
- **Calendar**: saving an event series from "this and all future" with a different calendar moves the earlier part along instead of leaving it in the old calendar
- **Calendar**: the weather unit follows the place (also for "My location") before the system region, so places outside the US no longer show Fahrenheit on an en-US system

## What's new in 3.47.0

- **Sidebar**: inactive tiles now look like glass, with a soft contact shadow in light mode and a light edge in dark mode; the coloured tube around them is equally strong in light and dark. Moving the pointer to the window edge shows a hidden sidebar after 100 ms instead of 400 ms
- **Calendar**: in Month, events spanning several days sit in their lane from the very first frame, so other events no longer slide down after opening, switching views or paging
- **View menu**: "Hide/Show Message Pane" (⌃⌘M, Ctrl+M on Windows and Linux) follows "Folder List" and its text changes instead of showing a check mark; Zoom and "Interface Text Size" are two clearly named submenus
- **Sender pictures**: when a sender's domain redirects to another website, the logo is looked up there
- **Mail search**: the clear button no longer sits outside the search field when the window is narrow
- **Chat**: the bar above web pages uses the page's own theme colour (matching light or dark mode) when it has one
- **Address book**: the "Total contacts" line at the bottom of the sidebar fits on one line
- **Tooltips**: long tooltips wrap at 300 px instead of running across the window

## What's new in 3.46.0

- **Calendar**: the view switcher now reads Day | Week | Month, and Month is the smooth multi-week view: it opens with the week of the 1st at the top, shows six weeks by default (your own number of weeks is kept), the arrows jump by a month, and today's date stays white on its red circle even while another month is shown
- **Sidebar**: a light rail in the space colour runs along the tile column with a bright tip next to the active tile, a softer light cone and a coloured shadow, with the same amount of light for every space; inactive tiles show a soft tube in their colour. The "Sidebar glow" switch turns all of this off, including the halo around the active tile
- **Mail**: right-clicking a collapsed conversation offers Reply, Reply All, Forward, Forward as Attachment, Edit As New Message and Redirect, applied to the selected or newest message of that conversation
- **Conversations**: a message you forward or reply to from an open conversation shows up at the top as the copy from Sent instead of a deleted copy from the Outbox (local and IMAP)

## What's new in 3.45.2

- **Mail**: with the sidebar hidden and a dragged list width, the message list, divider and message meet again without a 1 px gap or a double line, and the toolbar buttons no longer jump back when you show the sidebar again (GitHub #84)
- **Conversations**: opening a conversation always starts at the top message, even when the selected message sits further down (GitHub #60)
- **Sender pictures**: logos that are themselves a rounded tile fill the circle so their corners just touch the edge
- **Address book**: on the very first start the contact list has its final width from the first frame
- **Add-ons and account settings**: the edge of the toolbar row and status bar lines up with the sidebar even when it is still growing

## What's new in 3.45.1

- **Switching spaces and messages**: the halo.spaces look applies from the very first frame: the calendar list arrow no longer turns when you switch to Calendar or Tasks, "Move" and "Mark" no longer flash in a narrow window, the settings footer and "Collected Addresses" no longer show up briefly, and "Save All" no longer appears for a moment when you switch messages
- **Address book**: on first opening, the address book list and contact list have their final width right away, the search field no longer flickers, and the hidden personal address book no longer shows up briefly in the sidebar
- **Mail**: after switching folders, the first message you pick no longer shows the mailing list hint and folder of the previous message for a moment
- **Calendar**: the quick event popup appears right at its place instead of flashing at a guessed position first
- **Archive account**: on Thunderbird 153 the first run copies the messages instead of finding an empty inbox

## What's new in 3.45.0

- **Mail**: the space bar in the message list shows a hidden reading pane, scrolls the message one screen at a time and then moves on to the next newer message; Shift+Space scrolls back
- **Buttons**: the toolbar capsules in the main window, the compose window and the message header of a message opened in its own window are each one piece, with an edge all around and one continuous shadow; dark mode gets a soft inner edge
- **Buttons**: the circle under the mouse sits centred on the icon instead of slightly too low, also on Windows in the compose window
- **Sidebar**: section titles such as "Favourites", "Tags", account names and "Address Books" line up on one edge
- **Floating sidebar**: the light inner edge on the right runs straight from top to bottom without a step (GitHub #84, partly)
- **Today pane**: the weather tooltip shows only temperature and weather, with a real minus sign below zero
- **Mark menu**: "Add Star" is gone from the toolbar menu (the star button sets it), the menu bar keeps it

## What's new in 3.44.1

- **Today pane**: the tooltips over the weather icon and "Today" use the same capsule as all other tooltips, in light and dark
- **Tasks**: hiding the Today pane in narrow windows no longer makes "+", the actions and the search field jump at the end
- **Calendar**: the quick event popup next to a day opens right at its final place the first time, instead of moving after it appears (Windows and Linux)

## What's new in 3.44.0

- **Mail**: when you scroll the message list, a conversation, a message or the contact list, the content fades softly under the toolbar with a light edge; at the very top nothing changes
- **Mail**: the menu at a sender or recipient address has "Search for <Name>", which finds all messages from and to that person in all mailboxes (GitHub #66, first part)
- **Mail**: in short messages with attachments the attachment list stays right below the text at every zoom level
- **Mail search**: matches in message and task cards are highlighted with a solid soft yellow over the full line height, word by word
- **Menu bar**: View shows "Layout" (with Message Pane, F8) and "Preview Lines" again
- **Dividers**: the lines of the sidebar, message list, contact list, task list and Today pane can also be dragged in the toolbar row, with the resize pointer
- **Folder pane**: after turning the extension off and on, the folder list no longer rebuilds twice when the unread count changes
- **Spaces bar**: the icon of the active tile appears right away when switching spaces, also the first time
- **Calendar**: a custom keyword can use a single symbol (for example from a Nerd Font) instead of an emoji; it is shown in the font and color of the title (GitHub #82)
- **Search Messages dialog**: Search, Clear and the buttons below the results are 30 px high capsules like in the other dialogs
- **Thunderbird 163**: the find bar, the settings pages (new Notifications page), the Offline card in Advanced settings and the Feed, Newsgroup and Chat account wizards work and look as before

## What's new in 3.43.4

- **Mail and Address Book**: the line between the message list and the message (and between the contact list and the contact) looks the same from the toolbar down to the bottom, without a second faint line next to it on Retina displays; the shadows between areas are lighter (GitHub #83)

## What's new in 3.43.3

- **Today pane**: the event list always shows the next two weeks from the selected day, also past the end of the month, so on the last day of a month the events of tomorrow and the following days appear
- **Today pane**: sliding the pane in and out no longer makes the search field and toolbar buttons jump at the end, the shadow at the edge of the message slides along, and "No Message Selected" stays centered
- **Sidebar**: Calendar, Tasks, Address Book and Settings use the same rows as Mail, with 32 px rows, the same rounded selection and hover, and 22 px icons; the Settings sidebar has the same width as the others

## What's new in 3.43.2

- **Mail**: F8 or View > Layout > Message Pane hides the reading pane again, the message list then takes the full width instead of standing next to an empty area
- **Sidebar**: when the sidebar floats, the areas above and below it run into it without a dark line at the seam, like when it is shown, and the light glow runs through smoothly (Mail, Calendar, Address Book, light and dark)
- **Today pane**: hovering the weather symbol shows the weather, and hovering "Today" shows "Go to Today", instead of an empty tooltip or the event below
- **Calendar**: switching between "Event" and "Task" in the large dialog keeps attendees (with the organizer), reminders, categories and attachments instead of dropping them without asking

## What's new in 3.43.1

- **Today pane**: sliding the pane in and out next to an open message is smoother, the window only re-lays out the toolbar and the mail area in each frame
- **Window**: the soft shadow between message list and message, and between contact list and contact, runs all the way up through the toolbar row
- **Import**: on the confirmation page the summary line ("12 messages in 1 folders") starts at the same edge as the card above it

## What's new in 3.43.0

- **Menu bar**: View has a "Text Size" submenu with "Bigger", "Smaller" and "Default Size" to change the text size of the interface (on the Mac with ⌥⌘+ and ⌥⌘−)
- **Menu bar**: "Show Status Bar" only shows a check mark while the status bar is visible; the same for Bcc and Reply-To in the View menu of the compose window and for "Find Events" in the calendar
- **Message list**: in the Outbox the context menu of a message starts with "Send", so a message stuck after a network interruption can be sent from there
- **Today pane**: hovering the weather symbol shows the weather again instead of the details of an event
- **Today pane**: while the pane slides in, the grey circle in the mini calendar already sits on the first day of the event list instead of jumping there at the end

## What's new in 3.42.0

- **Compose**: on the Mac the window controls, the toolbar capsules and the Send button sit on one line; Cc always has its own row under To, and Bcc, Reply-To, Newsgroup and Followup-To are switched on in the View menu
- **Compose**: the sender and every address in the sender menu show the account dot like the folder list, so you can tell the account at a glance
- **Compose**: an empty status bar at the bottom is no longer shown; it appears with a message, send or save progress or the language button
- **Today pane**: only the Today button sits at the top; "Today" with the weather sits between the mini calendar and the event list and jumps to today, and "+" sits centred at the bottom
- **Today pane**: events fade softly at the top (when scrolled) and bottom (while more events follow) instead of being cut off at the card edge
- **Sidebar**: an almost white background in all sidebars and the Today pane, a lighter glow, and the space tiles sit one step higher with a soft shadow
- **Sidebar**: inactive space tiles are softly raised, and the active tile lies above its neighbours
- **Message list**: a conversation shows the number of messages with an arrow in a circle on the right; opened, its replies sit without subject and indent on a shared, rounded area
- **Window**: toolbar capsules and contact pictures get the same raised look as the active tile, in light and dark mode
- **Remind Me**: if the server refuses to move a reminded message back, the reminder is kept and retried for up to a day instead of being dropped silently; with IMAP folders that are not kept offline, the "Remind Me" folder is fetched at most every 5 minutes so the message comes back

## What's new in 3.41.0

- **Reading pane**: selecting a message in a list grouped by date (Today, Yesterday …) shows only that message or its conversation; neighbouring messages of the same day are no longer shown and no longer marked as read; a new reply appears in the selected conversation
- **Reading pane**: with no message selected, "No Message Selected" is centred again in the full width
- **Follow Up**: the search for unanswered messages runs in small steps in the background and no longer stalls Thunderbird with large mailboxes; replies in other folders (archive, moved by a filter, trash) count, and a deleted or moved message disappears from the hint at once
- **Folder list**: a changed unread count no longer rebuilds the list on every frame
- **Mail**: text typed while a forwarded message is still being prepared stays "modified", so closing the window asks before discarding it
- **Tasks**: a field in the details (title, location, URL, date, note) edited without Enter and then left by clicking another task is saved to the task you edited, not to the one you clicked
- **Calendar**: switching between "Event" and "Task" while creating an item keeps location and note
- **Archive account locally**: a folder that cannot be fetched from the server or times out, and a calendar that cannot be read, end with "Not copied" instead of a check mark
- **Message list**: the sender picture in the card view sits exactly in the vertical centre of the card
- **Touch friendly**: disclosure arrows in the folder, address book and calendar lists are always faintly visible; dividers, the attachment Save button and the star in the message list have larger invisible touch areas
- **Scrollbars**: right after scrolling, the message list scrollbar can be grabbed at the right edge again instead of the divider next to it
- **Window**: the higher area casts a soft shadow onto the lower one (sidebar, message list, Today pane, Address Book, Calendar, Tasks, Chat and Settings)
- **Today pane**: "+" and the Today button slide in and out with the pane, and the buttons next to Compose no longer jump at the end
- **Windows**: in questions, Cancel comes before OK and OK sits on the right, like on macOS and Linux
- **Windows and Linux**: Thunderbird no longer reports a blocked Inter font at start, and the task window uses Inter
- **Import**: the confirmation page lists its labels without colons, and the buttons sit in the button row
- **about:support and about:config**: row lines start at the text and end before the card edge like everywhere else

## What's new in 3.40.0

- **Mail**: Send Later sends a scheduled message only once, even with IMAP "only mark as deleted" or when deleting the draft fails
- **Mail search**: the person capsule of a contact with several addresses searches all of their addresses again and no longer finds namesakes; a message chosen from copies of the same message is not reloaded when the search refreshes its results
- **Message list**: a reply arriving in an older conversation moves it to its place at the top right away when the list is not sorted by date (for example by star)
- **Table view**: removed in Mail and Contacts; the message list and contacts use cards or the list only
- **Address Book**: Esc no longer closes the tab while a contact is being edited, so changes are not lost
- **Calendar**: "This and all future events" keeps a series with a fixed count at its count and ends the old series only when you save; for invitations from other organisers it is no longer offered, so the series stays intact
- **Calendar**: double-clicking your own event opens the Edit window directly; "Today" in the multi-week view jumps straight to the current week
- **Today pane**: clicking the selected day in the mini calendar scrolls the event list back to it
- **Import**: a second Outlook data file chosen after "Back" is imported completely instead of "0 messages imported"; an unexpected error while archiving an account locally ends with "Not copied" instead of hanging
- **Weather**: an unknown location stays "City not found" instead of showing the old weather again, and weather keeps updating after the main window it started in is closed
- **Windows and Linux**: the whole interface uses the bundled Inter font; the app menu has the calm look of the other menus
- **Scrollbars**: they appear only while scrolling, as a slim capsule, and fade out about a second later
- **Add-on updates**: after turning halo.spaces off, on or updating it without restarting, nothing old stays active and the theme loads completely again in Thunderbird 153 ESR; a closed second main window is released at once
- **Dialogs**: questions (Save, Compress folders and more) are small calm windows with text and buttons 20 px from the edge, and on Windows the third button sits on the left and Cancel before the main button like on macOS and Linux
- **Account setup**: the account and address book dialogs, the feed, newsgroup and chat account assistants and the activity list share the calm layout with grey cards
- **Customize toolbar**: a calm panel with a view switch and a preview bar with the real capsules
- **View Source**: code in the system monospace font with a grey header column
- **Compose**: the smiley menu rows are as tall as in the other menus
- **Toolbars**: the toolbar row is always 52 px high with capsules and the search field centred on the line of the window buttons

## What's new in 3.39.0

- **Message list**: sender pictures in the card view are larger (44 px) and centred vertically in the card; a collapsed conversation with a new unread reply shows the blue unread dot again even when its top message was replied to or forwarded
- **Mail search**: a person with several addresses appears only once in the suggestion menu and finds mail from all of their addresses; in the search across all mailboxes, selecting a message that exists in several folders (for example Gmail labels) shows the message instead of a "2 messages" summary, and Reply and Forward work on it
- **Message view**: a blocked image inside a link (such as a logo link) shows its alternative text as a link again instead of a grey placeholder
- **Settings**: the 20 sub-dialogs (Fonts, Notifications, Tags, Connection, Offline, Languages, Exceptions, Cookies, Saved Logins, Certificates and more) share one calm layout with grey cards, 13 px text and one main button each
- **Calendar invitations**: the invitation window (double-click an invitation) has a calm new layout with title, time and invitee cards and Accept as the main button
- **Import and Export**: the import assistant has no search field in its header anymore and shows its steps, sources and summary in grey cards
- **Expert pages**: about:config and about:support use grey cards, capsule buttons and the halo icons; the row for adding a new preference in about:config is fully visible again
- **Windows and Linux**: underlined access keys in menus, dialogs and settings appear only while Alt is held, unless Windows is set to always underline them
- **Say Thanks**: the button opens a small panel with PayPal and Buy Me a Coffee instead of going straight to one page
- **Calendar**: scrolling through many weeks in the multi-week view fills in events step by step and stays smoother

## What's new in 3.38.2

- **Keyboard shortcuts**: on macOS the folder pane item in the View menu now shows the sidebar shortcut, like the Today pane item below it

## What's new in 3.38.1

- **Memory**: closed folder tabs are released again instead of staying in memory (about 11 MB per closed tab)
- **Dialogs**: if a question dialog such as "Save Message" gets wider after it opens, its box now grows along instead of cutting off the text and the "Save" button on the right (GitHub #45, partly)

## What's new in 3.38.0

- **Message list**: the divider between the message list and the message can be dragged again in narrow windows with the Today pane open; the message gives way down to 300 px and buttons that no longer fit move into the "»" menu (GitHub #75)
- **Touch screens**: the multi-week calendar view scrolls with your finger, snaps to a week and glides on after a quick swipe; swiping in from the left window edge shows the hidden sidebar, swiping left hides it again
- **Calendar**: if a calendar server refuses to store a dismissed reminder, Thunderbird's "error writing to the calendar" window no longer pops up on its own; scrolling through many weeks in the multi-week view is smoother
- **Animations**: hiding the sidebar with its button ends with the message list at its remembered width; with the Today pane sliding in or out, the open message moves along smoothly
- **Conversations**: scrolling while a message card is still loading no longer jumps back to the selected message
- **Thunderbird 162**: buttons in notification bars are capsules again

## What's new in 3.37.0

- **Shortcuts**: on Windows and Linux Ctrl+B shows and hides the sidebar and Ctrl+T the Today pane, and the View and app menu items show the shortcuts; in the Compose window and in the task notes Ctrl+B stays bold
- **Updates**: after an update without a restart, "Rename" (calendar list) and "Create Rule from Message..." (message context menu) no longer appear twice, "Undo Send" also holds back sending in a Compose window that stayed open, and the About window shows its new style
- **Settings**: "halo.spaces design", "Own icons" and the offline copy for online calendars apply immediately instead of after a restart; "Appearance" and "Spaces" are one group "Appearance & Spaces" at the top of the halo.spaces settings; the layout previews (Card view, Table view, threading) are small halo windows with a ring around the choice; the settings icons use one gear and stronger Calendar, Export and Rules symbols
- **Mail search**: while typing, a suggestion menu narrows the search (people from your address books, "Subject contains", "Message contains", earlier searches); the choice appears as a token in the field. A match on the sender's address now highlights the sender's name in the card
- **Menu bar**: Edit shows "Search..." with Cmd+K and adds "Find Previous" (Shift+Cmd+G), Mail shows the shortcut for "Get New Mail", View has "Customize Toolbar...", and the Window menu no longer starts or ends with a separator; on Windows and Linux the menu bar spans the full window width at the top
- **Memory**: closed Compose windows, event and prompt dialogs are released again; before, memory grew with every window and Thunderbird paused longer and longer
- **Sidebar**: clicking another space in the floating sidebar switches the space and keeps the sidebar open; the active tile glows equally in light and dark mode; in the Add-ons tab the floating sidebar shows all entries again
- **Animations**: a single slow frame no longer swallows showing or hiding the sidebar or the Today pane
- **Mail**: with the Today pane open, the message area no longer slides under the pane; with a custom toolbar layout the buttons stay visible and move into the "»" menu when space runs out; if another add-on moves the time in the message header, it no longer covers the folder label; the follow-up notice above the inbox is a quiet gray card
- **Compose**: the gray recipient dot no longer makes the To line taller than the other header lines
- **Toolbar**: hovering a button in a capsule hides only the separators next to it; after an add-on install notice the collapsed buttons come back when there is room again
- **Folder list**: the unread count is semibold in a softer gray, stronger with "Increase contrast"
- **Calendar**: the selected day in the mini calendars is clearly visible in light and dark mode; calendar list checkmarks are consistent for every color; a swipe in the multiweek view no longer jumps back for a moment
- **Tasks**: the formatting bar of the description is a gray capsule with icon buttons, flush with the card above
- **Add-ons and Settings**: "Remove" sits last in the add-on "..." menu; the "managed by an organization" notice is a quiet gray card
- **Contacts**: the arrow keys work right away after cancelling a new contact, also on slower computers

## What's new in 3.36.0

- **Buttons**: raised capsules in every space like the Mail toolbar (Contacts, Calendar with Day/Week/Month and Today, Tasks, the Chat bar, single round buttons, the "..." menus in the Add-ons Manager), with a light edge on top, a fine edge at the ends and a soft shadow; under the pointer a round 32 px circle shows the state
- **Sender circles**: initials, contact photos and logos in the message list, the message header and Contacts share the same raised look
- **Compose**: buttons and Send are 38 px high like the Mail toolbar, the window shows no "Write: ..." title text, and the header lines run To, Cc, Bcc, Subject, From, centred also on Linux
- **Message window**: buttons of other add-ons behind "More" use the same raised capsule as Print
- **Reading pane**: a new mail in the selected conversation appears as its card in place and the selection stays; the hairline above attachments runs the full width again
- **Search**: the list header shows the number of hits while a search across many accounts is still running
- **Sending**: messages held back with "Send Later" stay in the Outbox until you choose "Send Unsent Messages"
- **Add-ons**: "Add Extension" on the add-ons page installs again
- **About**: "Recommend" opens a new message right after an update, without a restart
- **Today pane**: showing and hiding is lighter on slow computers; the indent of the toolbar buttons stays at its final size while the pane opens
- **Calendar**: closing the event dialog no longer logs an error in the console

## What's new in 3.35.0

- **Settings**: the "halo.spaces" category shows its ring again instead of an empty white square

## What's new in 3.34.0

- **Mail**: with no message selected the reading pane shows a centred grey "No Message Selected" instead of the start page from the web; the start page stays reachable under Go > Start Page and can be switched back on with the "Start Page" setting
- **Mail list**: the context menu has no empty icon column any more when a ticked entry such as Watch Thread is shown; all entries line up on one text edge
- **Compose**: recipient suggestions look like the other menus, with each line as "Name — address" and the address in grey, no contact cards, small group icons for mailing lists, and the same address on two cards shown only once; "Align Text to Image" in the image dialog uses halo.spaces icons
- **Contacts**: after cancelling a new contact, when opening and with an empty list, the focus is in the contact list so the arrow keys work without a click; the count in the list header counts contacts only, not mailing lists
- **About**: "Recommend" opens a new message with subject and a short text including the link, ready to send (the text is copied to the clipboard if no account is set up)
- **Add-ons Manager**: the "..." and gear menus have no empty icon column, all texts line up on one edge, and the icons are in the text colour
- **Settings**: in halo.spaces the groups read Spaces, Mail, Calendar, Fifth space, Appearance, Troubleshooting; the choice for the fifth space moved from "Chat & More" into its own "Fifth space" group

## What's new in 3.33.0

- **Selection**: on macOS the selected message, contact and task use the system selection colour while the list has focus (follows the accent colour, no longer glaring in dark mode); without focus the selection stays grey
- **Attachments**: "Save All" is a quiet grey label until you hover it; the capsule appears under the pointer
- **Menus**: on Linux and Windows menus are opaque again so the text is easy to read; on macOS they stay translucent (opaque with "Reduce transparency") (#73)
- **Mail**: the "External content blocked" notice sits centred between the message header and the text; in the message window, buttons from other add-ons sit in their own round capsule behind "More" (#69)
- **Settings**: typing in "Own keywords" after a second mail window was closed no longer causes errors in the background
- **Folder list**: all section titles ("Favourites", "Tags", accounts, "On My Mac") line up on one edge with more space above than below; accounts under All Inboxes and All Sent show only their colour dot instead of a repeated folder icon; "Favourites" and the other section titles can be collapsed (#68)
- **Contacts**: "Search" on an open contact switches to Mail with the folder list visible, puts the address into the search field and shows the messages from and to this contact across all mailboxes; clearing the search returns to the previous folder (#66)
- **Import**: Outlook data files (PST) are now imported from the Import wizard (File > Import…) as their own source, with a folder tree to choose from, progress and summary like the other imports; repeating events arrive as a series in the new calendar
- **Today Pane**: the month appears only once, above the mini calendar; event titles stay on one line with the full title in the tooltip; weekends and days of other months are greyed in the mini calendar
- **Sidebar**: in light mode the active space tile and its glow are brighter and more luminous
- **Logo**: new symbol, a ring of five parts in the space colours
- **Settings**: "Show" on a halo.spaces search result now keeps the option centred even when the page is still being sized

## What's new in 3.32.0

- **Import**: Outlook data files (PST) exported from Microsoft 365 that were rejected as "can't read yet" can now be read
- **Toolbar**: when space is short, clicking the magnifier opens the search field reliably and other buttons make room; the field grows back once there is space again
- **Conversations**: Thunderbird's own conversation view is no longer built a second time below the conversation cards
- **Address Book**: deleting a merged contact also deletes its hidden duplicates, so it does not come back; new or renamed duplicates appear correctly right away; "Fewer fields" keeps a rare field you just filled in
- **Calendar**: changing or deleting one occurrence of a repeating event offers "This and all future events"; the quick entry understands "next Thursday" as the Thursday of next week and "Feb 29" without a year as the next leap day
- **Today Pane**: weather shows Fahrenheit in regions that use it
- **Settings**: "Own keywords" is no longer lost when settings close right after typing; "Show" in the settings search works a second time and while the page is still loading; closing the settings tab releases account and add-on subpages
- **Updates**: after an update without restart, the old design no longer stays active alongside the new one and the sidebar button no longer overlaps the window buttons
- **Spaces bar**: if the add-on chosen for the fifth space is removed, the space shows the first available add-on instead of staying empty
- **Search fields** in Saved Logins, Cookies and other dialogs use the same grey capsule as elsewhere; search fields on pages and in windows match the height of other fields
- Smoother toolbar alignment while showing or hiding the mail sidebar

## What's new in 3.31.0

- **Import**: "Open Outlook data file (PST)…" imports mail as a copy into Local Folders with the folder tree of the file (subject, sender, text, HTML, attachments, read and flagged state), in its own window with progress and a summary; contacts become a new address book and events and tasks a new local calendar, you choose the parts; importing the same file again adds no duplicates
- **Account**: "Archive account locally" copies only new mail on each further run, and also keeps contacts and events of the account in a local address book and calendar
- **Mail**: verification and sign-in codes in messages are shown above the message with a "Copy" button that puts the code on the clipboard as confidential
- **Conversations**: selecting an older message of a long conversation shows its card at the top of the reading pane instead of jumping to the newest message
- **Tasks**: tasks can be archived and restored from the context menu ("Archive"/"Unarchive") or with the A key; archived tasks appear only in the new "Archived" view under "Important"
- **Tasks**: changing one occurrence of a repeating task in the details column asks "This occurrence / All occurrences" like Calendar
- **Address Book**: items in the "+" menu that do not work right now are greyed out; "Show Contact" and "Edit Contact" from the message header, the Contacts sidebar or address search open that contact, even if it was merged as a duplicate
- **Calendar**: showing and hiding the sidebar is smoother in the multi-week view
- **Settings**: the Density choice sets the density you pick and shows the active one; "Zoom Text Only", "Display Attachments Inline" and the calendar view show their real state and work; "Workweek days only", "Rotate View" and "Offline copy for online calendars" take effect right away
- **Settings**: removed options that no longer fit: "Show On My Mac" (appears by itself once it holds something), "Solid menus", "Dialogs inside the window" and "Install updates at start"; the fifth space tile always uses the single-colour symbol; "Reset" for the order of spaces moved to Troubleshooting; "Collected Addresses" is in the "…" menu of the contact list

## What's new in 3.30.0

- **Toolbar**: Reply, Reply All, Forward, Redirect and Reply to List use a hollow arrow with a round tip in the toolbar, message header, hover actions and menus; toolbar icons take the text colour instead of dark grey; the Trash icon has a taller bin; the magnifier in all search fields is fine and grey
- **Customize Toolbar**: Get Messages, Move, Tag and Compact use the same icons as the toolbar, so no stock Thunderbird icons remain in any space except the activity indicator
- **Buttons**: the main button of dialogs, wizards, Import/Export, Print preview, the contact editor, the event window and Quick Add is a blue capsule with a soft highlight; all other buttons are grey with a fine light edge; pressed buttons turn darker, disabled ones are flat grey; Send is the only glowing button in Compose; "Save All" for attachments is a grey capsule
- **Fields**: text and select fields in Settings, Account Settings, dialogs and contacts are 30 px high like the buttons; labels of fields in windows and settings no longer end in a colon; the repeat dialog and search and filter conditions line up
- **Sidebars**: the selected item is semi-bold in Mail, Address Book and Chat as it already was in Calendar and Tasks; rows are 13 px everywhere; Chat rows are more compact
- **Sidebar**: showing the sidebar with its button starts faster
- **Calendar**: dragging the sidebar divider in the multi-week view is smooth
- **Attachments**: tile names are smaller; the selected tile is tinted like on hover
- **Web page space**: the bar above the page takes the colour of the page's top edge, shows only the host name, and a fine line at the bottom replaces the spinner; the name no longer shifts while loading
- **Settings**: "View style" and similar labels no longer end in a colon
- **Remind Me**: reminding again about a message already in the Remind Me folder only moves the time; reminders set while due messages come back are no longer lost; Remind Me in the menu bar is only active for messages that can be moved; Remind Me and Send Later keep working when the first main window is closed
- **Conversations**: the message cards disappear when you switch folders without selecting a new message or open a web page in the reading pane, instead of staying or showing up over the new folder
- **Sidebar**: the multicolour glow of Settings appears reliably the first time Settings opens
- **Tasks**: "Cancelled" in the progress menu also cancels a completed task; "Repeat" on one occurrence of a repeating task changes the whole series ("Never" ends it); the window of one occurrence stays on that occurrence after a change
- **Calendar**: search checks every occurrence of a repeating event, so a renamed occurrence is found under its new title; Quick Add no longer reads an invalid date like "Feb 30" as a date in the next month; scrolling back months in the multi-week view no longer shows empty weeks while events load; "+n more" in Month view and opening a reminder update the view switcher at the top
- **Send Later**: the internal scheduling header is no longer sent to recipients
- **Conversations**: a stale search index no longer shows the conversation of a different message; message cards no longer report every card as a displayed message to other add-ons
- **Search**: the yellow highlight sits on the right characters even when a letter grows in lower case (for example "İ")
- **Windows**: the event window, event details, the task window and folder properties show the window buttons again on macOS
- **Calendar**: search also shows an event that is added while the calendar is still loading
- **Tasks**: the window of one occurrence closes when only that occurrence is deleted
- **Settings**: a search typed right after opening Settings is no longer cleared
- Tested with Thunderbird 160; requires Thunderbird 153 or newer

## What's new in 3.29.0

- **Sidebar**: the active space tile catches the light: a calm surface with a fine edge, a soft highlight on top and a gentle glow to the right; inactive tiles are quieter
- **Sidebar**: a soft glow in the colour of the active space falls from its tile into the sidebar, and the divider takes on the same colour at that height; in Settings it is a faint blend of all space colours; same look docked and floating; turn it off with "Light glow in the sidebar" in the halo.spaces settings
- **Spaces**: right-clicking a space tile no longer opens a menu; Settings, Account Settings and Add-ons stay in the menu bar
- **Mail**: blocked remote content shows as a quiet grey card instead of a bright yellow bar (junk and scam warnings stay yellow); menu text lines up in one column
- **Attachments**: tiles show the file name without the size; the size is in the tooltip
- **Compose and find bar**: more header fields open from a round "…" button, a field is removed with a small grey × at the end of its row; the find bar is a grey capsule with the match count inside
- **Menus and settings**: all drop-down fields share one calm style with a double arrow; rare icons (attachment order, invite attendees, invitation details in a message) follow the halo style
- **Chat**: the selected chat is grey like the selected folder in Mail
- **Calendar**: the question for repeating events is tall enough, "Cancel" is no longer cut off
- **Fix**: after an update without restart, the "halo.spaces" window opens the new version (the "Recommend" button was missing until a restart)
- Tested with Thunderbird 160; requires Thunderbird 153 or newer

## What's new in 3.28.0

- **Mail**: the toolbar buttons Reply, Archive, Move and Flag sit centred between New Message and the search field, and the space around them shrinks first when the window gets narrow; toolbar buttons always show only their icon, also with "Icons and Text" in Customize, and no longer cover the Today pane title (#62)
- **Folder list**: Favourites icons and names line up with the folders of the accounts; long account names are shortened with "…" and the unread count stays visible
- **Message window**: Print, a star with a menu (read, unread, star, junk) and a folder with a menu (move) sit at the right edge; every button shows the grey hover circle; attachments appear as tiles with their own save button, and hiding them with the chevron makes the window smaller; a conversation opened by double-click shows all its messages as cards
- **Compose**: split buttons (Spelling, Save, Attach) show their arrow on the right half again and highlight only the half under the pointer; the same for Accept, Maybe and Decline in invitations
- **Calendar**: in the month view, multi-day events stay in the same row on every day; dragging the sidebar divider follows the pointer down to the minimum width and collapses at half of it
- **Tasks**: the detail column and the task window can do everything the old edit dialog could (All Day, Status, Completed On and more); on macOS the task window has no separate title bar
- **Sidebar**: in the Address Book it hides without a 1 px jerk
- **Today pane**: the grey circle in the mini calendar follows the day at the top of the list while you scroll
- **Website as fifth space**: the page name in the toolbar is centred, without a frame
- **Fix**: after an update, a new design takes effect at once instead of only after restarting twice
- Tested with Thunderbird 160; requires Thunderbird 153 or newer

## What's new in 3.27.0

- **Settings**: a new "Rules" category lists all rules of all accounts in one place, with switches to turn each on or off, and buttons to add, edit, duplicate and remove
- **Mail**: attachments appear below the message as tiles with a file icon, name and size, each with its own save button; new installs sort the message list by date, newest first (a sort order you chose stays)
- **Message header**: button icons stay visible when the header is set to show text only, also for buttons of other add-ons (#61); the switch for dark message mode is back in the header in dark mode (#63)
- **Message window**: Reply All is as wide as the other buttons
- **Calendar**: search results appear in a panel to the right of the calendar, grouped by day; in the month view, multi-day events with a time show as one continuous bar; the multi-week view always scrolls smoothly, with momentum after a swipe
- **Spaces**: when a view needs more room after switching (for example Tasks as Kanban), the window grows and stays on screen
- **Sidebar**: when hidden, it floats in visibly over the Add-ons and Account Settings pages in Settings (#64); after collapsing it by dragging the divider, the sidebar button sits next to the window buttons instead of on top of them; dragging collapses it only at half its minimum width, like macOS
- **Today pane**: Control-Command-T shows and hides it on macOS; after clicking a day in the mini calendar, the list stays on that day even when entries above it grow while loading
- **Address Book**: "All Address Books" is now called "All Contacts"
- Tested with Thunderbird 160; requires Thunderbird 153 or newer

## What's new in 3.26.0

- **Mail**: double-clicking a collapsed conversation opens one window with its newest message instead of one window per message; the toolbar buttons slide along when you hide or show the sidebar, and the stack of several selected messages slides along with the Today pane instead of jumping at the end
- **Message window**: buttons in the order Archive, Delete, Junk | Reply, Reply All, Forward | More, Star; Reply All is always there, also for messages sent only to you; no second star below the time
- **Sidebar**: dragging the divider below its minimum hides the sidebar and the space tiles together (and brings both back in the same drag) instead of leaving the tiles behind
- **Today pane**: clicking the 1st of a month in the mini calendar moves the list to that day; the circles for today, hover and selection are round and centred on the number
- **Calendar**: the mini calendar sits close to the bottom of the sidebar with a fine line above it; today is marked in a softer red (black number in dark mode)
- **Tasks**: in a task's own window, Complete and More sit in the title bar row again instead of on top of the title; the Kanban view widens the window enough for all three columns, also with the Today pane open
- **Address Book**: the line right of the contact list continues straight into the toolbar row
- **Website as fifth space**: Back, Forward and the address now sit in the toolbar row, so the page starts right below it; the address is display only
- **About**: new "Recommend" button copies a short text with a link to the project page
- Tested with Thunderbird 160; requires Thunderbird 153 or newer

## What's new in 3.25.1

- **Sidebar**: when the sidebar is hidden, it floats in only after the pointer rests briefly at the left edge of the window, so brushing the edge no longer opens it; hiding and showing the sidebar keeps the window buttons in place and moves the buttons above the list along with the edge; in a narrow Address Book window the list of address books slides without jumping, and "All Contacts" keeps its full width
- **Toolbar**: when the window gets narrow, the search field shrinks to the magnifier and stays there until all buttons are back, instead of growing and shrinking as each group makes room
- **View menu**: "Show Status Bar" brings back a hidden status bar
- **Attachments**: the file icon is centred on the file name
- **Reading pane**: the stack of several selected messages is a little smaller and centred
- **Tasks**: in the Kanban view all three columns stay fully visible in a narrow window
- **Address Book**: the circle around "+" of "New" has the same size as in Calendar and Tasks
- **Settings**: a section without options no longer shows an empty heading (#58); "Get Starred Messages" tells you what happened, for example that all starred messages are already available offline
- Tested with Thunderbird 160; requires Thunderbird 153 or newer

## What's new in 3.25.0

- **Sidebar**: hiding and showing the sidebar in Mail, Calendar, Tasks, Chat, Address Book and Settings now moves buttons and spacing along smoothly instead of jumping at the end; dragging the divider no longer snaps back for a moment; with the sidebar hidden, pointing at the very left edge of the window lets it float in again, and it no longer floats in when the pointer leaves a message in the reading pane
- **Tasks**: the buttons of the selected task (Complete, open in its own window, "…") sit in the top toolbar row next to "+", like in Mail; search matches are highlighted in the cards; the Kanban view shows completed tasks in the "Completed" column
- **Calendar**: the multi-week view scrolls smoothly even with many recurring events and no longer shows empty days after a redraw; reminders appear in Thunderbird's own reminder window when the system has no notification service; the event window stays narrow and its menus stay open on Linux
- **Mail**: a selected group header in "By group" shows the group overview again (#57); a message opened in its own tab keeps all toolbar buttons visible at the smallest window width; the stack of several selected messages fills the reading pane; website icons with their own coloured disc fill the profile circle without a ring
- **Toolbar**: the spacing after "Compose" is wide again in a wide window; the faint line under the toolbar while hovering is gone (#55); the divider next to the folder list no longer shifts (#55)
- **Settings**: Appearance is now a choice of three tiles (Light, Dark, Auto); with a custom Thunderbird theme a short hint appears instead of a wrong "Auto" (#55); account settings and add-ons appear as categories at once (#32); "Get Starred Messages" also works in a folder view without a list
- **Dialogs**: confirmation windows such as "Unsubscribe" no longer repeat their heading as the window title on macOS
- **Add-ons**: the Back button shows a single arrow in the add-on's page and its settings (#55)
- Tested with Thunderbird 160; requires Thunderbird 153 or newer

## What's new in 3.24.0

- **Toolbar**: when the window gets narrow, whole button groups make room instead of single buttons, and a "»" button left of the search field offers the actions of every hidden group, in all spaces
- **Tasks**: new Kanban view (via "…" next to the card and table views) with columns Not Started, In Progress and Completed; dragging a card to another column sets its progress. The card view has a new layout with the list colour on the left, the title on top and a progress bar on the right. Double-click, Enter, ⌘O and "Edit Task" open a task in its own window with the same view as the detail column
- **Calendar**: event reminders appear as system notifications with title, time and location, and a click opens the event; clicking the location of an event opens the maps app directly
- **Reading pane**: several selected messages appear as a stack instead of a list
- **Sidebar**: ⌃⌘S hides and shows the sidebar on macOS, like the sidebar button (#56); when the sidebar is hidden, pointing at the left edge of the window lets it float in over the content
- **Settings**: redrawn icons in the sidebar; the category "Chat & More" holds the choice for the fifth place of the spaces bar; "Advanced settings" is the last entry under General and centred; "Get Starred Messages" under Offline works again (it downloads the starred messages of the folder selected in Mail); the link "Show all keyboard shortcuts of Thunderbird" opens again (#56)
- **Mail**: automatically fetched sender logos fill the profile circle without a white ring; more space between the follow-up hint and the first message; message cards no longer show a faint rounded outline, a straight hairline separates them, and grouped lists no longer show a double line; the line between folder list and message list continues in the toolbar row without an offset (#55)
- **Search**: the placeholder of the search field always names the selected folder
- **Add-ons**: the Back button in the page of an add-on shows a single arrow (#55)
- Requires Thunderbird 153 or newer

## What's new in 3.23.1

- **Calendar**: the search field at the top searches events instead of mail; matches by title, location and description appear in the event list below the calendar, and clearing the field closes it again (#53)
- **Calendar and Tasks**: date fields in the event dialog, the quick event window and Tasks follow the system's date format (for example 26.11.2026 instead of 26/11/2026 when the language is English and the region uses dots)
- **Tasks**: the "Open in New Window" button above a task shows its icon again
- Requires Thunderbird 153 or newer

## What's new in 3.23.0

- **Sidebar**: the sidebar button hides and shows the spaces bar and the left column of the space together in one animation (clicking again during the animation reverses it); the separate button at the bottom of the spaces bar is gone. Thunderbird's own ways (View menu, context menu, collapsing the folder pane, dragging) move both halves, and the message list stays still while they slide
- **Mail**: with Gmail, syncing the read status with copies in other labels runs in the background when Thunderbird is idle, so opening a message no longer waits for a search through all Gmail folders (#38)
- **Calendar**: events in Day, Week and Month no longer show a tooltip on hover; a click opens the details
- **Add-ons**: the gear in the page header uses the halo.spaces icon
- Requires Thunderbird 153 or newer

## What's new in 3.22.0

- **Tasks**: the buttons sit above the task in the details column ("Complete" on the left, "Open in New Window" and a "..." menu with Duplicate, Move to List, Open in New Window and Delete Task on the right); the header is an enlarged card with a coloured stripe and a progress bar you can drag, click, type into or change with the arrow keys; the arrow of "Complete" highlights only itself on hover; a list can be renamed in place from its context menu; start and due dates open a month calendar for typing
- **Calendar**: the multi-week view loads further ahead and shows the month name in a band above the week with the 1st while you scroll; clicking the location of an event opens the system's maps app
- **Mail**: the "Follow Up" notice above the inbox is an accent capsule with a small round close button; the Mark menu shows tags under a divider as coloured folders (#50)
- **Settings**: categories ordered by use
- **Toolbar**: the add-on notice sits as a round button next to the Today button (#43)
- **Dialogs**: questions in a small compose window stay inside the window and show all buttons (#45)
- **Today pane**: search field, "+" and title in Tasks glide to their place without jumping at the end
- **Menus**: the active space is ticked in the Window menu (Mac) or under View
- Requires Thunderbird 153 or newer

## What's new in 3.21.0

- **Event dialog**: type the date and time of start and end right in the fields. A click picks day, month, year, hour or minute (highlighted in the calendar's colour) with a small month calendar below the date; digits move on by themselves, Tab and the arrow keys switch fields. The end list below the end time offers the next six half-hour steps with the duration, and an end typed before the start on the same day moves to the next day
- **Quick event window**: date and time of start, end and due date are typed the same way. The window has the same 20 px rounding as other popovers.
- **Tooltips**: every tooltip is the system's own, as on the toolbar, readable in light and dark
- **Dark mode**: all window surfaces share one tone (mail, Calendar, Tasks, Contacts, Chat, Settings, dialogs)
- **Spaces bar**: 88 px wide with evenly spaced tiles; the divider runs from the very top to the bottom
- **Tasks**: "New List" sits right below the last list; the list context menu has no calendar-only commands, "Delete" asks first and names the tasks it removes
- **Add-ons**: Details, Preferences and Permissions are segmented capsules; text buttons, Back, the gear and the magnifier are capsules like the rest; the search fields of the filter list and the saved files are capsules without a border
- **Today pane**: the search field changes its width smoothly while the pane opens and closes; toolbar buttons hidden in a narrow intermediate state come back when there is room again
- **Window menu** (Mac): lists Mail, Address Book, Calendar, Tasks and Chat, which Help search finds as well
- **Settings**: drop-down lists and popovers (Quick event window, "+" in the Today pane, time popovers, "Arrange Attachments") share one surface with the same hairline
- **Fixes**: quick typing in the mail search and fast clicking through a conversation no longer fill the error console; the preview fetch skips messages that were deleted or moved meanwhile; archived, deleted and junk messages disappear at once instead of sliding left first; account rows in the folder list are as tall as the other rows (#44); "OK" in Invite Attendees uses the accent colour and "Busy" is readable in dark mode
- **Search fields**: the magnifier in the search bars no longer gets a grey highlight on hover; search fields in Calendar and Tasks keep their shadow
- **Dialogs and pages**: about:config, Troubleshooting Information, About Thunderbird, the Add-ons header and the OpenPGP key search follow the design (capsule buttons and search fields, accent links, hairlines); buttons in Spelling, Find and Replace, Junk Log, Address search, Recurrence prompt, the account wizards and event reminders are capsules
- **Menus**: "Add Account" and the sender menu when composing use 24 px rows like the other menus
- Requires Thunderbird 153 or newer

## What's new in 3.20.0

- **Rules**: mail filters are now called Rules: "Apply Rules" and "Create Rule from Message…" in the context menus, Mail → "Rules…", a "Rules" window, and a "Rules" card under General in Settings (also found by the settings search)
- **Tasks**: "New List" below the lists (type the name, Enter creates a local list); the list context menu offers "Show All Lists", "New List" and "Add Online List…", also File → New List…; "New Task" below the last card to type a task directly; the "…" menu has Sort By (due date, priority, title, creation date, direction). The title in the details card is centred, the buttons above the details follow the divider when you drag it
- **Toolbar buttons**: grouped buttons show fine separators that disappear on hover; the button under the pointer gets its own rounded highlight inside the group
- **Sidebar** (Mac): the window buttons sit at the top of the spaces bar, and the header above spaces bar and folder list is one surface
- **Say Thanks** in Settings and Help → halo.spaces is a capsule with a golden ring and a steaming cup; the reminder never shows while an update is waiting
- **Today pane**: all toolbar buttons glide to their new place when the pane opens or closes
- **Fixes**: multi-day events can be created again (changing the end no longer moves the start); all attachments of an expanded list are fully visible; an Outlook data file that cannot be read no longer freezes Thunderbird and is released right away; on Linux the main window no longer shrinks under Wayland; "Say Thanks" stays hidden in the welcome window
- Requires Thunderbird 153 or newer

## What's new in 3.19.0

- **Tasks**: edit the open task right in its details column: title, note, location and URL as fields, Start and Due with a date picker and "Remove", menus for Repeat, Reminder, List, Category, Privacy, Priority and Progress (with "Cancelled"); changes are saved at once and can be undone. The whole column scrolls together. "Edit Task…" is now the first entry of the task context menu
- **Archive Account Locally**: its own small window with the account, an overview (folders, messages, estimated size, free space), progress per folder, Stop, and a summary comparing source and archive
- **Conversations**: every message is shown in full, also older read ones, on a light grey background so the cards stand out; the blue frame follows the message you click, and Reply, Reply All and Forward in the toolbar act on that message
- **View → Show with Light Background**: in dark mode, shows the current message with its original light colours; the next message is dark again
- **Today pane**: going back to an earlier month with ‹ shows its latest events first; in Tasks the Today pane has its mini calendar like everywhere else; the search field and buttons glide along when the pane opens or closes
- **Weather**: "Place" is a menu with "Current Location", your recent places and "Choose City…", with the current state below it. If no location is available, "Choose City…" takes you straight to the city search; the weather icon shows the same text instead of "Go to Today"
- **On My Mac** shows Bin and Outbox only while they contain messages
- **Fixes**: calendars no longer stay disabled after starting Thunderbird (halo.spaces asked for them too early, which could leave calendars of other add-ons disabled); folder icons no longer stay black instead of blue; a chosen settings category no longer jumps back to General on slow starts; "Install version …" in Help → halo.spaces keeps its blue on hover; uninstalling also removes the remembered sidebar width
- Requires Thunderbird 153 or newer

## What's new in 3.18.0

- **Tasks**: the open task is shown like an info panel: title and note on a light card, then "Date & Time" (Start, Due, Repeat in short words such as "Every week", Reminder), "Organisation" (List with its color, Category, Privacy), Priority and Progress with the colored ring, and "Place" with a new location icon. Empty values show a grey "None"
- **Today pane**: the list shows the whole month; today stays at the top and earlier events of the month sit above it, slightly faded, when you scroll up. The month list now also works when the Today pane was not ready yet at startup
- **Today pane**: the icon next to the title appears only when the weather is turned on
- **Settings**: "Plugins" under Add-ons shows only when plugins are installed (it led to the recommendations before)
- **Fix**: after an update without restarting Thunderbird, the Today pane no longer shows two suns next to its title
- Requires Thunderbird 153 or newer

## What's new in 3.17.0

- **Reminders** look like a notification: date tile on the left, the calendar's name in small caps above the title, the time ("Today at 09:30") and the location, "Snooze for" and "Dismiss" side by side at the bottom right. The arrow at the top right opens the event in the calendar's month view
- **Calendar**: the week view's title shows just the month and year ("November 2026", across months "Nov – Dec 2026"), so it is never cut off in a narrow window; the full range shows on hover
- **Folder menu**: "Run Filters" for the whole folder and, on the Junk folder, "Erase Junk Mail"
- **Say Thanks**: at the bottom of Settings, with a gentle reminder now and then that goes away on its own
- **⌘1 to ⌘5** open the spaces in the order of the spaces bar, also when you have rearranged it
- **Conversations**: with a collapsed thread selected, Reply, Reply All and Forward in the toolbar work on the newest message instead of being greyed out
- **Compose**: Tab in the subject goes straight to the message text
- **Fixes**: Account Settings and Add-ons no longer go missing from Settings when Thunderbird is slow at startup; the mail toolbar gets its buttons even when an add-on with its own toolbar button is installed; "Install Now" shows in Settings as soon as an update is found; the Today pane in Chat shows the mini calendar and events again; the highlight on "Reply All" stays inside the button; on Windows and Linux the Today button and "+" no longer overlap
- Requires Thunderbird 153 or newer

## What's new in 3.16.1

- **Fix**: "Install version …" in Help → halo.spaces no longer stays on "Installing …": the update is installed right away and the window closes

## What's new in 3.16.0

- **Tasks, laid out like Mail**: the list is as wide as the message list, "+", Complete, Category, Priority and Delete sit above the open task, which takes the rest of the width (never narrower than its buttons). A continuous divider separates the two, and "No Task Selected" shows when nothing is picked
- **Task folders**: "All" is now "Open" (indigo), in the order Today, Scheduled, Open, In Progress, Completed, Important; In Progress is a ring in the progress colors, Completed is green, Important uses the star, Scheduled shows stacked calendar pages. A task at 0 % has a dashed ring, so it no longer looks done
- **Conversations**: the quoted history at the end of a reply is folded behind "Show More"
- **Search field**: only as wide as its text, in the same place in every space; when it gets narrow, the word "Search" is never cut off, otherwise only the magnifier shows
- **Spaces bar**: finer filled icons for Calendar and Settings, Contacts as a person in a circle, a clearer shadow on the current tile (with a light edge in dark mode)
- **Folder list** follows Thunderbird's density: "Compact" makes the rows lower, "Touch" taller
- **Today pane**: "Go to Today" on the title, the weather icon shows only the weather in words; the title no longer jumps at the end of the animation
- **Help → halo.spaces** without the three dots and with the halo.spaces icon
- **Fixes**: the "…" above the task list stays in place when the window gets narrower; buttons no longer overlap the Today pane header in Tasks; the contact list keeps its width when the address book list is hidden, so the window can get narrower; the Spaces button in Settings no longer lets content shine through; the drop line below the last account is as thick as the others; the halo.spaces icon in Settings has its soft edge back
- Requires Thunderbird 153 or newer

See [Releases](https://github.com/sruf79/halo-spaces/releases) for all versions.

---------------------------------------------------------------

## Known issues

- Made for **macOS**. Windows and Linux work, but they aren't the focus.
  Window buttons and some spacing differ there, and you'll see a short note
  on first start.
- Some rarely used dialogs and pages of other add-ons are only partly themed.
- Report issues via [GitHub Issues](https://github.com/sruf79/halo-spaces/issues). Please include your OS, Thunderbird version and a screenshot.

## Privacy

halo.spaces has no server, no account, no analytics and no telemetry, and it
never sends your messages, contacts or events anywhere. It only goes online
for what you see: sender logos (the sender's domain only, off with the contact photos switch),
contact photos stored as a web link in your address book, the weather if you
turn it on, a website you chose as a space, one-click unsubscribe when you
confirm it, and update checks on GitHub. Details in the [privacy policy](store/privacy-en.md).

Found a security problem? Please report it privately, see
[SECURITY.md](SECURITY.md).

## Development

| Folder/File | Content |
|---|---|
| `chrome/userChrome.css` | theme (mail, menus, dialogs) |
| `chrome/spaces.css` | calendar, tasks, contacts, chat, settings, merged in by `chrome/merge_spaces.py` |
| `extension/` | the extension (manifest, `api/implementation.js`, icons, options) |
| `tests/` | automated checks in a fresh, temporary profile with made-up data |

```bash
./build.sh                       # → dist/halo-spaces-<version>.xpi (includes theme.css)
python3 tests/halo_test.py       # automated checks in a fresh, temporary profile
./release.sh 3.1.0               # version, update URL, runs the tests, writes updates.json
./publish.sh 3.1.0 notes.md      # uploads exactly that package and verifies the hash
```

## Support

halo.spaces is free and made in spare time. If you enjoy it, you can say thanks via PayPal or with a coffee:
[paypal.me/neoskycat](https://paypal.me/neoskycat) · [buymeacoffee.com/diversion](https://buymeacoffee.com/diversion), or in Thunderbird via
**Help → halo.spaces → Say Thanks**.

## Credits

halo.spaces uses the coffee cup from [Noto Emoji](https://github.com/googlefonts/noto-emoji)
(© Google LLC, Apache License 2.0), see `extension/about/NOTICE.txt`. The optional weather
in the Today pane uses data from [Open-Meteo.com](https://open-meteo.com/) (CC BY 4.0).
The layout of this page started from [FluentBird](https://github.com/Deathbyteacup/fluentbird) by Danny King.
Thanks to [Thiago Pedro](https://github.com/ThiagoPedro) for the idea and first version of
accounts and add-ons as items in the settings sidebar (since 3.17.0).
The interface font on Windows and Linux is [Inter](https://github.com/rsms/inter) by Rasmus Andersson (SIL Open Font License 1.1), bundled unchanged in `extension/vendor/inter`.

Released under the Mozilla Public License 2.0.

---------------------------------------------------------------

Questions or feedback?
In Thunderbird: **Help → halo.spaces → Send Feedback**, or open an issue here. Enjoy!
