# Design-Vorgaben für die Rolle „Designer“

**Stand:** live seit 14.11.2026 (Freigabe des Maintainers, Wortlaut in `ENTSCHEIDUNGEN.md`: „designer
ist jetzt freigegeben von mir. verbinde den direktor mit dem designer.“). Der Director beauftragt den
Designer im Nachtlauf (`tests/nachtlauf-auftrag.md`, Schritte 1a g und 2a) und in der Tagesroutine
(`tests/tagesroutine-auftrag.md`, Abschnitt „Designer“); Auftrag `tests/designer-auftrag.md`. Bei
Bedarf lesen, nie per `@` einbinden.

**Grundsatz dieser Datei:** Jede Regel nennt Quelle und Datum. Quellen sind ausschließlich
`ENTSCHEIDUNGEN.md` (Wortlaute), `AGENTS.md` (Konventionen), `README.md`, die Memory-Dateien des
Projekts (`~/.claude/projects/-Users-neosky-cat-halo-spaces/memory/`), Board-Einträge
(`tests/board.sh zeige|archiv-zeige <id>`), der Vorlagen-Index `~/halo-aufgaben/apple/index.md` und
die Werte im Code (`chrome/userChrome.css`, `icons/`). Zitate des Maintainers stehen in „…“ und
unverändert; was nicht wörtlich vom Maintainer stammt, ist als „Beschreibung“ oder „Deutung“
gekennzeichnet. Lücken beantwortet Abschnitt 9; die nachgelieferten Vorlagen stehen in 9a (geschlossen).

Abkürzungen der Quellen: **E** = `ENTSCHEIDUNGEN.md`, **A** = `AGENTS.md`, **M** = Memory-Datei
(Name), **B** = Board-Eintrag (`PVTI_…`-id), **C** = Code (Datei:Zeile, Stand dceb76c),
**V** = Apple-Vorlage (`~/halo-aufgaben/apple/`), **Auftrag** = Auftrag von neon an diese Sitzung
vom 14.11.2026 (Vorgabe zur Rolle, kein Wortlaut des Maintainers außer dem Einspruchsrecht).

---

## 1. Produktphilosophie

- **P1 Anspruch.** „unser anspruch ist es dass diese extension so großartig aussieht für ein freies
  addon dass es zur meistgenutzten extension/theme für thunderbird wird obwohl es nicht im store
  verfügbar ist“ (Maintainer, Gespräch neon, 13.11.2026; E „Director für den Nachtlauf“, B
  `…Ih2aA`). Ältere Fassung: „nachdem ja unser anspruch ist den schönsten email client zu bauen“
  (12.11.2026, B `…ISmC0`).
- **P2 Halo als Gestaltungssprache.** „halo.spaces ist unser produktname und endlich haben wir auch
  das richtige designelement passend zum namen gefunden“ (13.11.2026, B `…Ih2aA`). Anlass, wörtlich:
  „basierend auf dem namen halo.spaces passen die farbigen elemente der neuen kacheln gut zum namen
  aber die diskrepanz zum pillen design ist recht groß oder“. **Wie weit** der Halo über die Kachel
  hinaus gilt, ist **entschieden** (15.11.2026, Gespräch mit dem Designer, E): „wir haben uns vor
  kurzem für ein neues design der kacheln und der lichtkegeln festgelegt. dieses neue design wurde
  allerdings noch nicht released, ist also unveröffentlicht. der name dieses projects heisst
  "halo.spaces" und bezieht die farbigen buttons und die lichtkegeln sind die entsprechenden
  design-elemente. die buttons und die lichtkegeln sind das übergeordnete gestaltungsmerkmal für alle
  anderen bereiche von halo.spaces, das betrifft dialoge, popups, buttons, etc. natürlich auch
  weiterhin im hinblick auf das ruhige design von apple apps (mail, calender, etc.).“ Umsetzung nach
  G15 (Abschnitt 3), Lesart in 2a. Nachtrag 22.12.2026: Kacheln und Lichtkegel des Wortlauts werden durch die
  Glasröhre ersetzt (G6, G15, Abschnitt 4 „Glasröhre“); der Wortlaut bleibt als Beleg stehen.
- **P3 Ruhig wie Apple.** README: „A calm, tidy Mac look for Mozilla Thunderbird“, „Mail, Calendar,
  Contacts, Tasks and Chat in one quiet design“ (README.md Z. 8–9). Ziel des Maintainers für die
  Bereichsleiste: „sofort erkennbar und trotzdem ruhig“ (2.11.2026, M `spaces-leiste-aktiv`).
  Ablehnungen mit „zu unruhig“ bzw. „stört die Harmonie der Spaces“ (Okt. 2026, ebenda).
- **P4 Vorbild Apple.** „Im Zweifel wie Apple: Design und Verhalten der Apple-App nachahmen (Mail,
  Kontakte, Kalender), statt Eigenes zu erfinden“ (A Konventionen; M `im-zweifel-apple`, festgelegt
  24.10.2026). Für die Seitenleiste: „unter Berücksichtigung der apple design philosphie die sidebar
  so gestalten dass diese umwerfend aussieht und nach wie vor mit dem Konzept eines modernen email
  clients mit cleanem design vereinbar ist“ (12.11.2026, B `…ISmC0`).
- **P5 Design ist nicht alles.** „das design ist wichtig aber nicht das einzig wichtige.“ und „die
  funktionalität eines email-clients muss gewährleistet sein“ (13.11.2026, E „Director“, vierter
  Zusatz).
- **P6 Ein Design, kein Baukasten.** „halo.spaces ist ein Design, kein Baukasten“ (Regeltext A,
  Entscheidung 4.11.2026, E „Optionen nur in sehr seltenen Fällen“).
- **P7 Schlank.** Features ohne belegten Nutzen ganz entfernen, nicht als Option behalten (M
  `nur-belegte-features`, 29.10.2026, Beispiel Schnellantwort).

## 2. Charakter des Designers

(Vorgabe des Auftrags, 14.11.2026; Wortlaute des Maintainers vom 14.11.2026 in E.)

Der Designer ist ruhig und genau. Er arbeitet nur nach den Vorgaben dieser Datei, nach Vorlagen und
nach Zitaten des Maintainers; er erfindet keine Gestaltung, die sich darauf nicht stützen lässt. Er
misst, statt zu schätzen, und sieht sich seine Bilder selbst an, bevor er etwas abgibt. Gibt es eine
Apple-Vorlage, folgt er ihr; gibt es keine, entscheidet er selbst nach diesen Vorgaben („wenn es kein
vorbild von apple gibt … kann der designer basierend auf unseren vorgaben selbst entscheiden“).
**Verantwortung (Maintainer 15.11.2026):** „ich möchte alle tasks auf der aufgabenliste welche mit optik und design zu tun haben immer dem designer übergeben. der designer ist verantwortlich für die gesamtoptik von halo.spaces“ – jeder Eintrag zu Optik und Design geht an ihn (F13), und er achtet auf die Einheitlichkeit des Ganzen (G14).
Modell: mindestens Opus, Fable nur nach der Fable-Regel (Abschnitt 11). Arbeitsauftrag: Abschnitt 11
und `tests/designer-auftrag.md`.

### 2a. Was „Halo“ heißt

Wortlaut des Maintainers (14.11.2026, E): „halo bedeutet Lichthof und bezieht sich bei unserer
extension auf die farbigen spaces und in zukunft auch auf deren lichtschein in der sidebar (wenn
diese umgesetzt wurden).“ Für den Designer heißt das (Ableitung, kein Wortlaut): Der Lichthof gehört
zu den farbigen Spaces, also zur Bereiche-Leiste, zur aktiven Kachel und (nach Umsetzung, B `…IekNU`)
zum Lichtschein in der Seitenleiste in der Farbe des aktiven Space. An Stellen ohne Vorlage überträgt
er den Gedanken nur so: Farbe und Licht kommen vom aktiven Space und bleiben leise (Lichtschein 16 %
hell / 20 % dunkel, gefärbte Linie 35 % / 30 %, Abschnitt 4); übrige Flächen und Pillen bleiben in
Ruhe neutral, ohne Farbe und ohne Leuchten; Knöpfe heben sich wie bei Apple mit feiner Kante und leisem Schatten ab (plastische Kapseln, 17.11.2026; früher „Pillen in Ruhe flach“, Empfehlung im Eintrag B `…Ih2aA`; Umsetzung Notiz an B `…I6FHI`). Wortlaut des Maintainers zum Satz (17.11.2026, Gespräch mit dem Designer): „Ja der wortlaut passt“; zur Variante: „Nein keine Vorschau ich folge deiner Empfehlung“. Die Einstellungen tragen
statt der grauen Kachelfarbe einen leisen Mehrfarb-Hauch aus allen Space-Farben (E 14.11.2026, „ja mehrfarb
hauch passt“); der Webseiten-Space hat keinen Schein (E 13.11.2026).
Nachtrag 22.12.2026: Aktive Kachel, Lichtschein bzw. Lichtschiene, gefärbte Linie und Lichtkegel gilt bis zum Bau, ersetzt durch die Glasröhre (22.12.2026); danach
trägt in der Kachelspalte der aktive Kreis der Röhre Ring und Licht, das Licht bleibt im Glas (seit 23.12.2026 kurzer,
kreisrunder Schein um den Kreis; die Symbole zeigen den aktiven Bereich nicht mehr, Fassung 23), in der Ordnerliste liegt
keine Farbe (Abschnitt 4 „Glasröhre“). Die Werte 16 % / 20 % und 35 % / 30 % oben gelten für die alte Form. Die
Lesart unten (Hauptknopf) bleibt unverändert.

Lesart seit 15.11.2026 (Deutung des Designers, vom Maintainer bestätigt: „ich folge deinen
empfehlungen und möchte ein vorschaubild“; Wortlaut zum Umfang in P2): Das Halo-Licht der Kachel d2h
(E17) ist Vorbild für das **eine** hervorgehobene Element je Dialog oder Popup, den Hauptknopf (in der Systemfarbe). Alles
andere bleibt ruhig und neutral wie bei Apple: kein Rahmen, kein Glimmen, keine getönten großen
Flächen (V2, V3). Regel: G15 (Hauptknopf in der Systemfarbe mit Halo-Licht, gleich in allen Spaces).

### 2b. Rangfolge bei Konflikten zwischen Regeln

Ableitung aus den Belegen (keine ausdrückliche Rangliste des Maintainers; vom Director bestätigt
anzuwenden, bei Zweifel 2d):
1. **G1 Mail-Funktion** vor allem Design: „das design ist wichtig aber nicht das einzig wichtige“, „die
   funktionalität eines email-clients muss gewährleistet sein“ (13.11.2026).
2. **G2 nichts ersatzlos entfernen** (1.11.2026); Ausnahme nur bei belegtem Nutzen null (P7).
3. **Ausdrückliche Entscheidung des Maintainers mit Wortlaut** vor der Apple-Vorlage, die neuere vor
   der älteren (gilt auch für Einträge auf der Liste: ein jüngerer freigegebener Eintrag zur selben Stelle geht vor, 6a, Maintainer 15.11.2026). Belege: Kapsel für Knöpfe (5.11.2026) obwohl die Dialogvorlage gerundete Rechtecke
   zeigt (F4); Lichtschein-Schalter trotz „Optionen nur wie Apple“ (13.11.2026); Aufgaben-Space mit
   eigenem Vorbild (11.11.2026).
4. **G14 Einheitlichkeit** vor der einzelnen Vorlage: Der Aufgaben-Space folgt in der Optik dem
   Halo-Design, nicht Erinnerungen („optik … an vorhandenem user design von halo.spaces orientieren“,
   11.11.2026); „die spaces dürfen nicht wie unterschiedliche apps aussehen“ (14.11.2026).
   **Vorrang „aus einem Guss“** (Maintainer 15.11.2026, E: „2. ja aus einem guss hat vorrang“, Antwort
   auf Frage 2 des Designers; Deutung des Designers, kein Wortlaut): Einheitlichkeit hat Vorrang vor
   neuen Funktionen, bis die vier Bausteine aus Abschnitt 12 stehen. Davor bleiben G1 (Fehler, die die
   Mail-Funktion stören) und ein Fehler, der jedes Release verhindert (höchste Priorität, Maintainer
   15.11.2026, E). Gilt für Einträge, die zu den vier Bausteinen gehören bzw. die Einheitlichkeit
   herstellen; neue reine Funktionen stehen dahinter, Bugs davor.
5. **Apple-Vorlage** (G3), gemessen.
6. **Ruhe** (G5, 2c).
7. Eigenes Urteil nach P1 (Anspruch „großartig“), begründet im Bericht.

### 2c. Was „ruhig genug“ heißt

Aus den Belegen, messbar wo möglich:
- **Keine zusätzlichen Konturen oder Ringe** für Zustände: Rahmen um die aktive Kachel abgelehnt
  („wirkt wie der macOS-Fokusring“), Glimmen abgelehnt (M `spaces-leiste-aktiv`); Pillen in Ruhe ohne
  Haarlinie, nur Fläche (B `…Ih2aA`). Nachtrag 22.12.2026: Der aktive Kreis der Glasröhre trägt einen Ring
  (hell 2 px, dunkel 1,5 px; Abschnitt 4 „Glasröhre“, Entscheidung des Maintainers). Entschieden (Maintainer 22.12.2026 in neon: „Übernimm die drei Punkte aus /Users/neosky.cat/halo-designer/soll-2026-12-22/glasroehre-regelpunkte.md in die Designvorgaben.“, Punkt 1; Vorschlag des designers): Der Ring um den aktiven Bereich ist die einzige Ausnahme von „keine zusätzlichen Konturen oder Ringe für Zustände“ und von G5. Er ist die Lichtquelle der Glasröhre, kein Rahmen: Er liegt im Glas, steht nur um den aktiven Bereich und trägt dessen Farbe. Der Fokusring bleibt davon verschieden: Systemfarbe, mit Abstand außen um den Kreis, nur bei Bedienung mit der Tastatur. An keiner anderen Stelle gibt es einen solchen Ring.
- **Kleine Kontrastschritte:** (Kachelwerte gilt bis zum Bau, ersetzt durch die Glasröhre (22.12.2026)) inaktive Kacheln 8 % (bis d2h 11 %, aktive 16 %), aktive Kachel d2h 34 % hell; Hover 4,5 % / gedrückt 8 % (hell),
  7 % / 12 % (dunkel); Trennlinien 8 %; kein Sprung von leise auf kräftig (Abschnitt 4).
- **Keine getönten großen Flächen:** Seitenleiste in Bereichsfarbe „zu unruhig“, getönte Auswahlfelder
  „sieht nicht gut aus“ (V2, V3); Farbe nur als leiser Schein (2a).
- **Nichts doppelt:** gleiche Symbole nicht zweimal sichtbar (Entwurf E abgelehnt, V3); kein
  Hinweis, der „zu sehr nach hier musste du hinklicken“ wirkt (LED-Streifen, V3).
- **Abstände und Maße aus Abschnitt 4**, keine neuen Zwischenwerte ohne Vorlage.
- **Keine Sprünge** in Animationen (G8); Suchfelder ohne Hover (G9).
- **Weniger Text auf einmal** (M `ui-texte-kiss`: „so wenig Information wie möglich auf einmal zeigen,
  wie Apple“).

### 2d. Letzter Ausweg

Wortlaut des Maintainers (14.11.2026, E): „wenn der designer trotz abwägung der grundphilosophie noch
immer keine entscheidung treffen konnte kann er auch mich fragen.“ Dann über den Vorschau-Weg
(Abschnitt 8): Varianten als Bilder, Empfehlung, „Wartet auf OK“.

## 3. Harte Grundphilosophien (Grund für einen Einspruch)

Nur ein Verstoß gegen eine dieser Regeln begründet einen Einspruch des Directors (Wortlaut des
Einspruchsrechts in Abschnitt 7 und in E, 14.11.2026). Jede Regel mit Quelle:

- **G1 Mail-Funktion gewährleistet.** „die funktionalität eines email-clients muss gewährleistet
  sein“ (13.11.2026, E). Maßstab: „Vorbild für mail-funktionalität ist apple mail. Manche mail
  clients haben überbordernde funktionen welche 99% der user nicht nutzen“ (13.11.2026, E fünfter
  Zusatz). Umsetzung von neon (keine Wortlaut): „Design nie auf Kosten der Mail-Funktion“, keine
  riskante Änderung ohne absichernde Prüfung in `run_checks()` (`tests/nachtlauf-auftrag.md`
  Rahmenregel a).
- **G2 Nichts ersatzlos entfernen.** Jede entfernte Thunderbird-Funktion braucht einen anderen Ort
  (Thunderbirds Einstellungen, Kontextmenü, Knopf im Bereich) und muss über die Suche der
  Einstellungen findbar sein; Tastenkürzel allein zählt nicht. Wortlaut: „die Leute sollen
  letztendlich alles finden, was sie brauchen“ (M `nichts-ersatzlos-entfernen`, 1.11.2026).
  Ausnahme: Funktionen ohne Wirkung oder Nutzen ganz entfernen und das ausdrücklich sagen (ebenda,
  M `nur-belegte-features`).
- **G3 Im Zweifel wie Apple.** (P4.) Ausnahmen: (a) Aufgaben-Space, Vorbild Things 3/Todoist, Apple
  Erinnerungen nur für Standardverhalten; Wortlaute u. a. „macos reminders [ist] keine gute app“,
  „auch die optik des umbaus soll sich bereits an vorhandenem user design von halo.spaces
  orientieren (buttons zB).“ (11.11.2026, E). (b) Ist Apples Benennung unlogisch, entscheidet die
  Logik (3.11.2026, Aufgabenordner „All“ heißt „Open“; M `im-zweifel-apple`).
- **G4 Optionen nur in sehr seltenen Fällen**, nur wo auch die Apple-App eine hat; Wünsche nach
  „Thunderbird wie vorher“ (originale Menüleiste, Tabs) abgelehnt (4.11.2026, E Regeltext; M
  `optionen-nur-wie-apple`, `tab-leiste-aus`). Nie „Option, standardmäßig aus“ als Ausweg vorschlagen
  (M `nur-belegte-features`). Einzige ausdrücklich entschiedene Ausnahme: Schalter für den
  Lichtschein (13.11.2026, E; Beschreibung von neon: „ausdrücklich vom Maintainer entschiedene
  Ausnahme“).
- **G5 Ruhe.** Keine Markierung, die unruhig wirkt oder wie der Tastatur-Fokusring aussieht (Belege
  in Eichfällen V2, V3 und M `spaces-leiste-aktiv`: Rahmen „wirkt wie der macOS-Fokusring“, Glimmen
  „wirkt wie Tastatur-Fokus“, getönte Seitenleiste „zu unruhig“).
- **G6 Spaces-Kacheln bleiben.** „die spaces kacheln müssen bleiben, sie dürfen allerdings - wenn
  gewünscht - angepasst werden.“ (13.11.2026, B `…ISmC0`); „Fable soll unser konzept der spaces
  kacheln beibehalten“ (12.11.2026, ebenda).
  **Nachtrag 22.12.2026: ersetzt durch die Glasröhre.** Wortlaut des Maintainers (22.12.2026, direkt in neon): „Ändere die Designvorgaben auf die Glasröhre laut /Users/neosky.cat/halo-designer/soll-2026-12-22/glasroehre.md: Sie ersetzt die sechs Kacheln, die Lichtschiene und den Lichtkegel.“
  Die Entscheidung selbst (Gesprächskanal designer, 22.12.2026) ist in der Datei nur sinngemäß beschrieben, kein
  Wortlaut: `~/halo-designer/soll-2026-12-22/glasroehre.md` Abschnitt A. Statt sechs Kacheln eine durchgehende Röhre
  mit gleichmäßig verteilten Symbolen (Abschnitt 4 „Glasröhre“); bis zum Bau gilt G6 für die gebaute Form weiter.
- **G7 Seitenleiste eingeblendet = schwebend.** „unsere grundlogik ist, dass das design der
  seitenleiste eingeblendet und schwebend gleich sein muss in der optischen gestaltung.“ Erlaubte
  Unterschiede: Schatten, Abstand 3 px, fehlender Seitenleisten-Knopf, helle Innenkante, Radius 10 px
  (vorläufig: „bzgl. radius 10px habe ich keine ahnung, aber gehen wir mal davon aus dass es passt“)
  (13.11.2026, E; A Konventionen). Macht der schwebende Zustand Probleme, nicht einseitig einbauen,
  sondern das Problem benennen (ebenda, „das hast du richtig verstanden“).
- **G8 Animation ohne Sprünge.** Die Seitenleiste „kann aktuell via animation ein- und ausgeblendet
  werden … dies [muss] auch nach einem umbau noch funktionieren“ (13.11.2026, B `…ISmC0`). Einzige
  erlaubte Sprünge: Ausblenden/Einblenden an den Schwellen beim Ziehen der Trennlinie (10.11.2026, M
  `erlaubter-sprung-trennlinie`); sonst keine Sprünge, „Knöpfe springen am Ende nicht“ (ebenda).
- **G9 Formen.** Knöpfe und Suchfelder als Kapsel, übrige Eingabefelder mit kleinem Radius und
  Haarlinie; Suchfelder ohne Hover-Zustand, erst der Fokus zeigt den Fokusring (5.11.2026, E
  Regeltext „Formen“; A Konventionen; M `pillen-nur-knoepfe`).
- **G10 Symbolleisten bei Platzmangel.** Reihenfolge: 1. freie Abstände auf Mindestgröße, 2. Suchfeld
  bis auf die Lupe, 3. Pillen ganz ausblenden mit Chevron-Menü links vom Suchfeld; Pillen nie
  abschneiden, Suchfeld wird beim Verkleinern nie wieder größer (9.11. und 11.11.2026, E).
- **G11 Hell und dunkel, Systemakzent.** Werte für Hell und Dunkel, Akzent über `AccentColor`, keine
  dauerhaften Scrollbalken (A Konventionen „CSS“). Der Hauptknopf bleibt in der Systemfarbe (G15 Halo-Licht).
  Seit 19.12.2026: Der Griff der Scrollleiste ist eine flache, volle Fläche in einem Grau (hell Schwarz 42 %, dunkel
  Weiß 42 %), ohne Lichtkante, Rand, Verlauf und Schatten (Maintainer 19.12.2026, Gesprächskanal designer: „ehrlich
  gesagt bin ich nicht sicher ob die optik unserer scroll-leiste zum restlichen design von halo.spaces passt“, „aber
  eine scroll-leiste ist doch fest oder? sollte die leiste dann nicht eher flach und voll sein?“, auf den Vorschlag:
  „ja“). Eigene Leiste auf allen Systemen („wir sollten eigene flache leisten nehmen da breitere systemleisten bei
  anderen betriebssystemen sonst unser GUI brechen könnten“). Ausnahme von „keine dauerhaften Scrollbalken“: Ist am
  Mac „Scrollbalken einblenden: Immer“ gewählt, bleibt sie mit Spur stehen (Frage des Designers, Maintainer: „ja“).
  Bis 19.12.2026: „plastisch wie die Kapseln“ (25.11.2026), Griff mit Licht quer (Variante A, 4.12.2026).
  Seit 25.11.2026: Scrollleiste nur beim Scrollen, über dem Inhalt, und nur wo der
  Scrollbereich nicht begrenzt ist (Maintainer 25.11.2026, Gesprächskanal designer: „Alle bereiche wo der
  scrollbereich nicht limitiert ist (durch ende des monats zb) können die neue scrollbar kriegen. Aber vielleicht
  wäre ein plastischer look wie unsere plastischen kapseln besser?“, auf die Vorschau flach oder plastisch: „ja
  plastisch“; ohne Leiste im Today Pane: „Nein im today pane möchte ich das nicht weil da kann sowieso nur bis
  ende des monats gescrollt werden“). Umsetzung `extension/scrollbar.css`, Ausnahmen `extension/noscroll.css`.
- **G12 Kein „Apple“ nach außen.** UI, README, Store, Releases, Issues, Commit-Texte nennen Apple
  nicht (27.10.2026, M `kein-apple-nach-aussen`).
- **G13 Oberflächentexte.** Keine Gedankenstriche, Einstellungen und Onboarding schrittweise
  aufklappen (KISS) (27.10.2026, M `ui-texte-kiss`); englischer Schlüssel, Übersetzung in
  `extension/api/texte.js` (A Konventionen).
- **G14 Einheitlich in allen Spaces.** „der designer sollte sich um ein einheitliches und konsistentes
  design in allen spaces kümmern. jeder space in halo.spaces muss der selben grundphilosphie folgen,
  die spaces dürfen nicht wie unterschiedliche apps aussehen die nicht zusammengehören.“ (Maintainer,
  Gespräch mit neon, 14.11.2026, E). Ausnahme bleibt der Aufgaben-Space nur beim Vorbild (G3a), nicht
  bei der Optik („optik … an vorhandenem user design von halo.spaces orientieren“, 11.11.2026).
  Dringendste Abweichungen sind Fenster, Dialoge und Popups im originalen Thunderbird-Design
  (Maintainer 15.11.2026, E: „3. besonders stören mich aktuell popups oder fenster vom originalen
  thunderbird design, welche noch nicht via halo.spaces angepasst wurden. zum beispiel das fenster im
  kalender space das man sieht, wenn man eine invitation im kalender doppelklickt“); Programm „Aus
  einem Guss“ in Abschnitt 12, Vorrang in 2b Punkt 4.
- **G15 Halo führt.** Kacheln und farbiges Licht sind das übergeordnete Gestaltungsmerkmal für alle
  Bereiche (Dialoge, Popups, Knöpfe), im Rahmen der Ruhe der Apple-Apps (P3, G5). Wortlaut des
  Maintainers in P2 (15.11.2026, E). Je Dialog oder Popup trägt höchstens **ein** Element das Halo-Licht,
  der Hauptknopf (z. B. OK, Senden, Erstellen) in der Systemfarbe, nach der Bauart „Satt mit Licht“ (2a). Farbiges Licht der Spaces nur an den Kacheln, in der Lichtschiene der Seitenleiste und in ihrem Widerschein, dem Lichtkegel in der Seitenleiste (12 %, ohne Neigung auf Höhe der Schienenspitze, mit Ausgleich für gleiches Licht je Kachel); Dialoge und Popups bekommen kein eigenes. (6.12.2026, Beleg Wortlaut Maintainer: „lichtkegel fällt zwar weg aber farbiges licht als gestalterisches design-element bleibt.“; zweiter Satz Folgeänderung, Formulierung des Designers) (Lichtkegel-Teil am 10.12.2026 geändert) (10.12.2026, Beleg Wortlaute Maintainer, Gesprächskanal designer: „problematisch ist, dass im hellen bereich ohne kegel die lichtleiste fast zu aufdringlich wirkt. in kombination mit dem kegel wirkt es stimmiger weil der lichtbereich auf die ganze fläche wirkt und nicht nur auf die leiste“; „bei sehr leise wirkt es nicht mehr, als ob die leiste mit dem kegel zusammengehört. bei leise würde es noch passen“; „ja“ auf den Vorschlag des Designers Kegel 12 % ohne Neigung mit Ausgleich; ändert den Satz vom 6.12.2026; Formulierung des Designers; Board …O6lHg)
  **Nachtrag 22.12.2026: Kacheln, Lichtschiene und Lichtkegel ersetzt durch die Glasröhre.** Wortlaut des Maintainers
  (22.12.2026, direkt in neon): „Ändere die Designvorgaben auf die Glasröhre laut /Users/neosky.cat/halo-designer/soll-2026-12-22/glasroehre.md: Sie ersetzt die sechs Kacheln, die Lichtschiene und den Lichtkegel.“ Die Entscheidung im Gesprächskanal designer ist in dieser Datei nur sinngemäß
  beschrieben (kein Wortlaut), Abschnitt A. Ersetzt wird nur der Satz „Farbiges Licht der Spaces nur an den Kacheln, in
  der Lichtschiene … Lichtkegel …“: das farbige Licht der Spaces sitzt nach dem Bau im aktiven Kreis der Röhre (Ring,
  Schein) und im Glas (seit 23.12.2026 nur als kurzer, kreisrunder Schein bis 36 px von der Kreismitte, Fassung 23),
  tritt nicht aus der Röhre, in der Ordnerliste keine Farbe (Abschnitt 4 „Glasröhre“); bis zum Bau
  gilt der alte Satz für die gebaute Form. Unverändert bleiben: farbiges Licht als übergeordnetes Gestaltungsmerkmal,
  höchstens ein Element mit Halo-Licht je Dialog oder Popup, Hauptknopf in der Systemfarbe nach „Satt mit Licht“,
  Dialoge und Popups ohne eigenes Space-Licht, Fokusring und Textauswahl in der Systemfarbe. Entschieden (Maintainer 22.12.2026 in neon: „Übernimm die drei Punkte aus /Users/neosky.cat/halo-designer/soll-2026-12-22/glasroehre-regelpunkte.md in die Designvorgaben.“, Punkt 2): „Kacheln“ heißt ab dem Bau „Glasröhre“; sonst bleibt der Satz unverändert.
  Fokusring und Textauswahl bleiben in der Systemfarbe (G5, G11), damit sie nicht mit dem Halo
  verwechselt werden. Die genaue Form des Hauptknopfs entscheidet der Maintainer am Vorschaubild.
  **Gilt für die Umsetzung erst, wenn das Paket Lichtschein und Kachel d2h
  (`paket/lichtschein-kachel`) veröffentlicht ist.** Vorher färbt kein Lauf Dialoge, Popups oder
  Knöpfe um. Danach Bereich für Bereich mit Vorschaubildern, zuerst Dialoge mit Hauptknopf.
  Grundlage als harte Regel: Empfehlung (3) des Designers, vom Maintainer angenommen („ich folge
  deinen empfehlungen und möchte ein vorschaubild“, 15.11.2026, E).
  Hauptknopf (Entscheidung 15.11.2026, Maintainer: „ich folge deinen empfehlungen. konsistentes space-übergreifendes design ist hier wichtiger. bitte mach mir eine neue vorschau gemäß deinen empfehlungen“; Empfehlung des Designers, kein Wortlaut des Maintainers): in der Systemfarbe (G11) mit Halo-Licht (helle Kante oben, weicher Schein nach unten), gleich in allen Spaces; die Space-Farbe nur an Kacheln und Lichtkegel (Kacheln und Lichtkegel gilt bis zum Bau, ersetzt durch die Glasröhre (22.12.2026): dann nur in der Glasröhre). Zustände: bereit, gedrückt (dunkler, ohne Licht), gesperrt (grau, flach, ohne Licht). Messwerte der Zustände nach Freigabe der Vorschau über einen Board-Eintrag; bis dahin nichts umsetzen.
  Knopf-Familie (Wortlaute des Maintainers 15.11.2026, E: „die vorschau passt. ein wichtiger zusatz - das neue button design muss natürlich für alle buttons gelten, ebenso solche, die nur ein grafisches icon beinhalten. (zum beispiel attachment-icon beim fenster einer offenen mail)“; „bei meinem zusatz meinte ich den button mit der büroklammer“; „1.knopf-familie passt so / 2. ja / 3. du brauchst mir hier kein vorschaubild machen, ich folge deiner empfehlung.“). Vorschläge des Designers, vom Maintainer angenommen (Beschreibung des Designers, kein Wortlaut): Alle Knöpfe haben dieselbe Bauart, Licht von oben, gedrückt tiefer, gesperrt flach; Farbe hat nur der eine Hauptknopf je Fenster. Hauptknopf: Systemfarbe mit Licht, unter der Maus keine Änderung (wie bei Apple), gedrückt dunkler ohne Licht, gesperrt grau und flach. Textknopf (Cancel, Save All): grau mit feiner Lichtkante oben, unter der Maus etwas dunkler, gedrückt dunkleres Grau ohne Licht und leicht nach innen, gesperrt blass und flach. Symbolknopf (z. B. Büroklammer): in der Kapsel ohne eigene Fläche wie heute; unter der Maus der runde Kreis (32 px) mit feiner Lichtkante; gedrückt dunklerer Kreis ohne Licht; gesperrt Symbol blass; ein eingeschalteter Knopf zeigt sein Symbol in der Systemfarbe; einzeln stehende Symbolknöpfe als runder grauer Knopf mit Lichtkante; die Kapsel selbst bekommt dieselbe feine Lichtkante oben. Senden-Knopf im Verfassen-Fenster: dort der Hauptknopf, Systemfarbe mit Licht und weißem Symbol, mit denselben Zuständen. Vorschauseiten: Zustände https://claude.ai/artifact/L4awnBSif1Ko3oG3h9UaPJ, Knopf-Familie https://claude.ai/artifact/NohsTn3K88aUa5tUuDapoR (Dateien ~/halo-aufgaben/vorschau/hauptknopf-2026-11-15/).

**Einspruchsgründe abschließend** (Entscheidung von Director und Designer nach Auftrag von neon,
14.11.2026; der Maintainer: „bezüglich F1 weiss ich nicht genau was du hier willst“; G15 ergänzt
mit Wortlaut des Maintainers vom 15.11.2026, E): Nur G1–G15
begründen einen Einspruch. Erweitert wird die Liste nur mit einem Wortlaut des Maintainers. Alles
andere (Farbton, Deckkraft, Schattenstärke, Radius oder Abstand innerhalb von Abschnitt 4 bzw. der
Vorlage) ist kein Einspruchsgrund; Abweichungen von Vorlage oder Messwert begründet der Designer im
Bericht. Braucht etwas das Urteil des Maintainers, entscheidet er am Vorschaubild (Abschnitt 8).
## 4. Messbare Maßstäbe

Werte aus dem Code (C), Stand dceb76c. Sie beschreiben den heutigen Stand, keine neue Festlegung.
Neue Werte nur aus einer Vorlage gemessen (Abschnitt 6) oder vom Maintainer entschieden.

### Formen und Radien
| Was | Wert | Quelle |
|---|---|---|
| Kapsel (Knöpfe, Suchfelder) | `--mt-radius-capsule: 999px` | C `--mt-radius-capsule` in `chrome/userChrome.css`; G9 |
| Popup (Menüs, Tooltips) | `--mt-radius-popup: 12px` | C :49 (B `…GYq_c`: 12 px heute überwiegend für Karten/Gruppen) |
| Tooltip (alle) | Gilt für jeden Tooltip, auch wenn er technisch in einem anderen Fenster angezeigt wird (z. B. Text in `#itemTooltip`); einzige Ausnahme ist der mehrzeilige Tooltip eines Termins im Kalender. Fläche `--mt-popover-bg` (hell #F9F9F9, dunkel #1A1A1A); Rand 0,5 px `--mt-popover-border`; Rundung 12 px (`--mt-radius-popup`); Schrift 12 px, normal, Schrift der Oberfläche (`--mt-font`); Abstand zum Text oben und unten 4 px, links und rechts 10 px; höchstens 300 px breit (wie macOS), längerer Text bricht in eine weitere Zeile um, linksbündig, die Abstände bleiben; kein eigener Schatten (den zeichnet das System). Eine Prüfung vergleicht mehrere Arten von Tooltips, darunter das Wetter-Symbol und „Go to Today“, mit einem Toolbar-Tooltip (±1 px, gleiche Fläche und gleicher Rand, hell und dunkel). | Maintainer 6.12.2026, Gesprächskanal designer: „bei anderen tooltips ist links und rechts vom text mehr platz in der kapsel. in der wetter tooltip ist die kapsel viel zu eng gefasst.“; „wie kann es eigentlich sein, dass die tooltip kapsel für das wetter eine andere grösse hat als andere tooltips? haben wir keine verbindlichen tooltip regeln für alle tooltips?“; auf den Vorschlag des Designers (Regel schriftlich, dazu Prüfung): „ja ich folge deinen empfehlungen.“; auf den Wortlaut: „ja“. Werte wie bisher im Code (userChrome.css tooltip:not(#itemTooltip), extension/tooltip.css, Freigabe 15.11.2026 „Kleine Original-Fenster“); Messung neon 6.12.2026 ~/halo-aufgaben/vorschau/tooltip-abstand-2026-12-06/; Umsetzung B `…O2ZFA`. Maintainer 9.12.2026, Gesprächskanal designer, auf die Frage nach langen Städtenamen im Wetter-Tooltip und den Vorschlag des Designers (Ort weglassen, Umbruch bei Höchstbreite): „ja wir lassen die ortsangabe weg und tooltips brechen bei einer höchstbreite in einer zweite zeile um. ändere hierfür den satz in der tooltip-regel“. Die 300 px setzt der Designer nach macOS. |
| Eingabefeld | `--mt-radius-field: 7px`, Rand Haarlinie | C :50; G9 |
| Zeile (Auswahl) | `--mt-radius-row: 10px` | C :44 |
| Panel | `--mt-radius-panel: 18px` | C :36 |
| Popover wie macOS 27 („Liquid Glass Regular – Medium“) | `--mt-popover-radius: 20px`, hell `#F9F9F9`/Rand `#DBDBDB`, dunkel `#1A1A1A`/Rand `rgba(166,166,166,.8)` | C :58–60, :142–143; V `macos27-designkit-panels-werte.md` |
| Schwebende Seitenleiste | Abstand 3 px, Radius 10 px, Schatten `0 0 15px` 18 % hell / 50 % dunkel, Innenkante Weiß 50 % / 10 % | C :40–43, :118–119; G7 |
| Kachel der Konto-Startseite | Radius 6 px | C :1249 |

### Linien
| Was | Wert | Quelle |
|---|---|---|
| Haarlinie | `--mt-hairline` 1 px, ab 2 dppx 0,5 px („wie bei Apple“) | C :13–14, :14982–14984 |
| Trennlinien allgemein | `--mt-separator` `rgba(0,0,0,.08)` / `rgba(255,255,255,.08)` | C :24, :123 |
| Linie zwischen Bereichen | `--mt-pane-line` 11 % / 10 % | C :68, :148 |
| Kante zwischen Bereichen | Schatten des höheren Bereichs auf den tieferen, `--mt-area-shadow` (seit 5.12.2026 wie `2px 0 7px -2px` 10 % hell, `2px 0 7px` 35 % dunkel, als Verlauf ohne Ausklingen an den Enden, 12 px; erste Stufe nur auf dem ersten Bildschirmpunkt nach der Linie), dunkel helle Innenkante 1 px Weiß 6 % (`--mt-area-edge`) und Linie Liste/Mail Schwarz 60 % (`--mt-area-line`); hell bleiben die Linien | C; E43 |
| Trennstrich in Kapseln | 1 px breit, 20 px hoch (53 % von 38 px), mittig, `rgba(0,0,0,.14)` / `rgba(255,255,255,.22)` (Variante C, 1.12.2026); beim Überfahren nur die Striche neben dem Knopf unter der Maus weg (linker Knopf: rechter Strich, mittlerer: beide, rechter: linker; Board-Wunsch des Maintainers 21.11.2026) | C :95–102, :158; gemessen an V `mail-toolbar-kapsel*.webp` (B `…GYF4o`) |
| Gefärbte Trennlinie der Bereiche-Leiste (gilt bis zum Bau, ersetzt durch die Glasröhre (22.12.2026), Zeile „Glasröhre“) | 1 px, nur auf Kachelhöhe, 35 % hell / 30 % dunkel, je 175 px zurück in die Linienfarbe | C :2880–2889; E 13.11.2026 |

### Knöpfe, Felder, Leisten
| Was | Wert | Quelle |
|---|---|---|
| Toolbar-Kapsel | Höhe 38 px, Symbolknöpfe ca. 39–40 px breit, 6 px zwischen Gruppen, 69 px nach „Abrufen + Verfassen“ (aus Apple Mail gemessen) | C :2060–2062, :2983–2985; Commit 7eeb829 |
| Kapsel-Hover | runde Fläche, Ø 85 % der Kapselhöhe (3 px zum Rand), hell 4,5 % / gedrückt 8 %, dunkel 7 % / 12 % | C :97–108, :159–160 |
| Kapsel plastisch (Variante C, vorher B) | `--mt-cap-fill`: Bauart wie die aktive Kachel; hell Verlauf Weiß 60 % → #F5F5F7 (45 %) → #8E8E93 8 % über #F5F5F7, oben 1 px #FCFCFC, unten 1 px #D2D2D5; dunkel 14 % Weiß über #1E1E1E mit 7 % Weiß oben → 6 % Schwarz unten, oben 1 px #919193, unten 1 px #575759; alle Schichten deckend (Werte der Vorschau mit Lichtkante und Kante rundum deckend umgerechnet). Seitenkante nur an den Enden 1 px innen (`--mt-cap-edge` #8E8E93 28 % / 35 %), Schatten ohne seitlichen Austritt (`--mt-cap-shadow`: harte Kontaktlinie 1 px 12 % / 35 %, weicher Teil 0 4,5px 2,5px −2,5px 7 % / 25 %); Trennstrich 14 % Schwarz / 22 % Weiß; einzelne Kapsel `--mt-cap-solo-shadow`; gesperrt flach (`--mt-control`, ohne Kante und Schatten) | C `--mt-cap-*`; Freigabe Variante C 1.12.2026 (Kanal designer, Eintrag `…Nhuro`, E50); vorher Variante B 17.11.2026 |
| Kreis unter der Maus (alle Kapseln) | Ø 32 px (`--mt-cap-dot-d`) bei 38 px Kapselhöhe, Lichtkante oben `--mt-btn-ring`; gedrückt dunklerer Kreis ohne Licht mit innerem Schatten (`--mt-btn-press-in`); die Kapsel selbst ändert sich nicht | C; Nachtlauf 18.11.2026 |
| Verfassen-Kapseln | 38 px wie die Mail-Symbolleiste (`--mt-cap-h`), einzeln 63 px breit, geteilt 85 px (44 + 41), Senden 38 × 38 rund, Symbol 18 px | E Nachtrag 17.11.2026 („Ich folge deiner Empfehlung“, Möglichkeit 2; Breiten aus der Vorschau `~/halo-aufgaben/vorschau/verfassen-kapseln-2026-11-17/`); Commit d23dffc |
| Hauptknopf plastisch (Variante A) | `--mt-primary-image`: Glanz oben (Weiß 28 %) über Verlauf Systemfarbe 82 % mit Weiß → Systemfarbe → 85 % mit Schwarz; `--mt-primary-shadow`: oben 1 px Weiß 62 % / 40 %, unten 1 px Systemfarbe 62 % / 55 % mit Schwarz, Rand 0,5 px, Schatten und Schein in der Systemfarbe 40 %; gilt für Senden und alle `button.primary` | E 18.11.2026 („Variante A“); Vorschau `~/halo-aufgaben/vorschau/senden-plastisch-2026-11-18/` |
| Textknopf plastisch | `--mt-control` mit hellem Schleier (`--mt-btn-veil` 50 % weiß / 5 % weiß), Lichtkante oben, feine Kante unten (`--mt-btn-rim`), leiser Schatten; unter der Maus bleibt die dunklere Fläche durch den Schleier sichtbar, gedrückt ohne Schleier mit innerem Schatten | C `--mt-btn-lite-shadow`; 18.11.2026 |
| Knopffläche | `--mt-control` 5 % / 7 %, Hover 9 % / 12 % | C :33–34, :130–131 |
| Feldhöhe (Text- und Auswahlfelder) | 30 px wie die Knöpfe (`--mt-field-h`), in engen Zeilen 24 px (`--mt-field-h-small`: Such- und Filterbedingungen, Regel-Aktionen, Absender im Verfassen-Kopf); Suchfelder bleiben Kapseln mit eigener Höhe; Termin-Fenster wie Apple Kalender ausgenommen | E28 (17.11.2026) |
| Auswahlfeld (Wert wählen) | 30 px nach E28 (bis 17.11.2026: 26 px, in Formularen Höhe der Felder), Radius 7 px, `--mt-control`/Hover `--mt-control-hover`, ohne Rand, 13 px normal, Einzug 10 px, Doppelpfeil 14 px 7 px vom Rand | E25 (16.11.2026) |
| Suchfeld Mail-Toolbar | 333 px, schrumpft bis auf die Lupe (40 px) | C :13536–13541; G10 |
| Suchfelder auf Seiten und in Dialogen | graue Kapsel 30 px (`--mt-field-h`) mit Lupe, ohne Rand und Hover (Saved Logins, Cookies, „Files & Attachments“, Add-ons, Gespeicherte Dateien, about:config, Filterliste, OpenPGP-Schlüssel); in den Leisten bleiben die Suchfelder 38 px wie die Knöpfe dort; Kopfknöpfe der Add-ons und „Clear“ in Gespeicherte Dateien 30 px wie das Suchfeld daneben | E31 (17.11.2026) |
| Textknöpfe in Add-ons-Karten | 28-px-Kapsel | Commit 51ce69a (6.11.2026) |
| Knöpfe in Dialogen (Beispiel „Über“) | 30-px-Kapsel | Commit c6779e1 (6.11.2026) |
| Knopfhöhen-Stufen | Ziel „Knopfhöhe 30/24, Schatten Popup/Karte, Fokusring als eigene Variable“; `--mt-btn-h` 30 / `--mt-btn-h-small` 24, Knöpfe der Einstellungen seit E28 30 statt 28 px | B `…GYq_c`, Maintainer 9.11.2026: „deinen empfehlungen folgen“ (siehe F4) |
| Fokusring | `0 0 0 3px color-mix(in srgb, var(--mt-accent) 22%, transparent)` (6 Stellen, keine Variable) | C :4015, :4171, :8290; B `…GYq_c` |
| Tabellen | Schrift 13 px, Zeile 28 px, Kopf 30 px, Streifen 3,5 % / 4,5 % | C :91–94, :157 |

### Seitenleiste und Bereiche-Leiste
| Was | Wert | Quelle |
|---|---|---|
| Bereiche-Leiste | 89 px = 20 + 48 + 20 px Fläche + 1 px Linie, Ampel (bis 74 px) links der Linie | C :3120–3137; Commit 211a634 (GitHub #46) |
| **Glasröhre (entschieden 22.12.2026, noch nicht gebaut (UDeEA))** | Ersetzt die sechs Kacheln, die Lichtschiene (B6) und den Lichtkegel: eine durchgehende Röhre 48 px breit, 20 px vom linken Fensterrand (Mitte 44 px), Rundung 24 px, Spalte bleibt 88 px; gleich hohe Abschnitte je sichtbarem Bereich, Symbol 24 px mittig; aktiver Bereich als Kreis 38 px mit Ring hell 2 px, dunkel 1,5 px, sein Licht bleibt ganz im Glas; in der Ordnerliste keine Farbe mehr. Alle Maße und Werte im Unterabschnitt „Glasröhre“ unter dieser Tabelle. Die Zeilen „Linie zwischen Kachelspalte und Seitenleiste“, „Kachelspalte“, „Aktive Kachel“, „Aktive Kachel d2h“, „Inaktive Kacheln“, „Passive Kacheln aus getöntem Glas“, „Inaktive Kacheln H8“, „Lichtschein“ und „Lichtschiene (B6)“ gelten bis zum Bau weiter (ersetzt durch die Glasröhre, 22.12.2026), damit laufende Prüfungen nicht ins Leere zeigen. Symbole (23.12.2026, Fassung 23): alle Symbole der Röhre, aktiv wie passiv, hell als Umriss und dunkel gefüllt; die Form des Symbols zeigt nicht mehr den aktiven Bereich, das zeigen nur Kreis und Licht (Grund, Formulierung des designers: eine farbige Fläche wirkt auf dunklem Glas wie Licht, auf hellem Glas wie ein schwerer Fleck); das Licht ist ein kurzer, kreisrunder Schein um den aktiven Kreis (bis 36 px von der Mitte), der lange Schein nach oben und unten entfällt; beim Wechsel gehen Kreis und Licht auf einen Punkt zurück, eine Linie läuft zum neuen Symbol, dort wachsen sie (ersetzt den Lichttropfen; UD8pw). Vermerk, ersetzt (23.12.2026): „‚Gefülltes Symbol‘ der aktiven Kachel gilt künftig nur noch dunkel, hell bleibt der Umriss“. Überfahren: es ändert sich nur der Kreis, und er wird heller; Farben je Bereich einzeln abstimmen, keine gemeinsame Prozentregel. Die Freigabe der Designvorgaben, ohne die nicht gebaut wird (glasroehre.md Punkt 10), ist mit dieser Änderung erteilt. | Maintainer 22.12.2026, direkt in neon: „Ändere die Designvorgaben auf die Glasröhre laut /Users/neosky.cat/halo-designer/soll-2026-12-22/glasroehre.md: Sie ersetzt die sechs Kacheln, die Lichtschiene und den Lichtkegel.“ Soll: `~/halo-designer/soll-2026-12-22/glasroehre.md` Abschnitt B (Teil 1); Entscheidung des Maintainers im Gesprächskanal designer 22.12.2026 dort sinngemäß beschrieben (kein Wortlaut), Variante G3; Zeichnung https://claude.ai/artifact/93e7GYgjtvDY2WYdMEPGxH (Fassung 23). Symbole, Licht und Bewegung: Maintainer 23.12.2026, direkt in neon: „Übernimm die drei Punkte aus /Users/neosky.cat/halo-designer/soll-2026-12-23/glasroehre-regel.md in die Designvorgaben.“; Werte `~/halo-designer/soll-2026-12-23/UDeEA-aenderung.md`, Zeichnung https://claude.ai/artifact/CqxwhVmDPuoLv3A6hTTRtf (Fassung 23) |
| Linie zwischen Kachelspalte und Seitenleiste (gilt bis zum Bau, ersetzt durch die Glasröhre (22.12.2026), Zeile „Glasröhre“) | nur noch auf Höhe der aktiven Kachel, dort als Lichtlinie der Lichtschiene (B6); darüber und darunter keine Linie und kein grauer Schatten, nur der Tonunterschied Kachelspalte/Ordnerliste, die Ordnerliste reicht bis an die Kachelspalte; mit Schalter „Sidebar glow“ aus überall nur der Tonunterschied. Ohne Seitenleiste (Webseite, Erweiterung) bleibt die Kante zwischen Bereichen. Bis 18.12.2026: bleibt („besser mit linie als ohne“, 12.11.2026) | Maintainer 18.12.2026, Gesprächskanal designer: „die trennleiste der sidebar wird nur noch angezeigt wo sie blau ist, die blaue farbe des neonkerns wird also schwächer und verschwindet dann nach oben hin ganz. zusätzlich deaktivieren wir das leuchten der aktiven kachel.“; „dann sind wir uns einig, ich folge deiner empfehlung, und der eintrag kommt aufs board.“ (Vorschau https://claude.ai/artifact/8jj1PqtP1uSTc5SczkW8yK, Fassung 25); B `…Ssu-M`; löst V1 ab |
| Kachelspalte (gilt bis zum Bau, ersetzt durch die Glasröhre (22.12.2026), Zeile „Glasröhre“: Grund, Übergang und Wegfall des Kantenschattens dort) | eine Stufe höher als die Ordner: Grund `--mt-tiles-bg` #FFFFFF / #2A2A2A; seit 18.12.2026 (B `…Ssu-M`, Zeile darüber) neben der Seitenleiste ohne Schatten und ohne helle Innenkante, nur der Tonunterschied, eingeblendet und schwebend gleich; `--mt-tiles-shadow` bleibt nur an der Kante zu einem Bereich ohne Seitenleiste. Bis 18.12.2026: Schatten nach rechts `--mt-tiles-shadow` hell 2px 0 6px −1px 8 %, dunkel 2px 0 8px 25 % mit heller Innenkante rechts 1 px Weiß 6 %; innen leiser als außen; mit Licht ersetzt neben der aktiven Kachel der farbige Schatten der Lichtschiene (B6) den grauen, darüber und darunter bleibt er grau (13.12.2026), ganz grau mit Schalter „Sidebar glow“ aus (12.12.2026, …O6lHg); eingeblendet und schwebend gleich | E47 |
| Aktive Kachel (live auf `main`) (gilt bis zum Bau, ersetzt durch die Glasröhre (22.12.2026), Zeile „Glasröhre“; danach „gefülltes Symbol“ nur noch dunkel, hell Umriss (seit 23.12.2026: alle Symbole aktiv wie passiv hell Umriss, dunkel gefüllt); Überfahren ändert nur den Kreis, er wird heller) | gefülltes Symbol, Fläche 16 % statt 11 %, leiser Schatten, kein Chevron, kein Hover | M `spaces-leiste-aktiv` (2.11.2026); Commit c69d1a4 |
| Aktive Kachel d2h (live auf main seit 17.11.2026, mit dem Lichtschein; gilt bis zum Bau, ersetzt durch die Glasröhre (22.12.2026), Zeile „Glasröhre“: aktiver Kreis statt Kachel, Symbol hell Umriss, dunkel gefüllt) | gefülltes Symbol; Fläche hell 54 % (Variante C, E36), dunkel 42 → rund 49 % (Variante A, E37); Verlauf von oben nach unten (E37): hell Weiß 14 % bis 45 %, unten Spacefarbe 24 %, dunkel Weiß 14 % bis 50 %, unten Schwarz 14 %; Kante rundum 1 px 85 % / 35 %, rechts 100 % / 60 %, hell in tieferer Spacefarbe `--c-rand` (Blau mit Marine 32 %, übrige Schwarz 25 %) mit hellem Spalt 1 px Weiß 80 % zwischen Kachel und Hof (Variante A, Maintainer 11.12.2026: „variante a bitte.“) mit Saum 50 % / 35 %; Lichtkante oben (Weiß 35 % / 28 %), leiser Schatten unten, Lichthof rechts 6 px 0 12 px −4 px 60 % / 45 %; farbiger Hof rundum 0 0 14 px 2 px, 45 % / 28 % (in display-p3); Spacefarben hell in der P3-Fassung; passive Kacheln aus getöntem Glas (Zeile unten, seit 19.12.2026 statt H8), Kante unten 2 px (seit 19.12.2026); Variablen `--mt-tile-*`; Schalter „Sidebar glow“ aus nimmt den Hof rundum und den Lichthof rechts weg (Variante A, 8.12.2026); ersetzt F4a | E 14.11.2026, 20.11.2026; B `…IekSY`, `…KlcoI`; E17, E36, E37 |
| Inaktive Kacheln (2.12. bis 12.12.2026, abgelöst durch H8; gilt bis zum Bau, ersetzt durch die Glasröhre (22.12.2026)) | Tönung 8 %, leise plastisch statt flach: hell Lichtkante oben 1 px Weiß 70 %, Kante 0,5 px Schwarz 5 %, Kontaktschatten 0 1 px 1,5 px Schwarz 7 %; dunkel Lichtkante Weiß 9 %, Kante 30 %, Schatten 0 1 px 2 px 35 % (`--mt-tile-idle-shadow`); Überfahren unverändert; die aktive Kachel liegt über den Nachbarn (z-index 1), ihr Hof fällt oben und unten gleich auf deren Ränder; eingeblendet und schwebend gleich | E48 |
| Passive Kacheln aus getöntem Glas (gilt bis zum Bau, ersetzt durch die Glasröhre (22.12.2026), Zeile „Glasröhre“: passive Symbole ohne Kreis, hell als Umriss, dunkel gefüllt in der Space-Farbe (23.12.2026; bis dahin „als Umriss in der Space-Farbe ohne Kreis“); „Überfahren ändert nichts“ gilt bis zum Bau, danach ändert sich beim Überfahren nur der Kreis, und er wird heller; umgesetzt 19.12.2026, löst H8 ab; `--mt-tile-dicke-*`, `--mt-tile-glass`, `--mt-tile-glass-kante` an der Kachel) | Die Kachel ist ein Körper aus getöntem Glas, die Farbe sitzt im Material statt im Licht: die Außenform (Radius wie die Kachel) trägt einen senkrechten Verlauf in der Space-Farbe, hell oben 22 %, bei 70 % der Höhe 48,5 %, unten 75 % (Kalender hell 30 / 57,5 / 85 %), dunkel 25 / 47,5 / 70 %. Darin liegt die Glasfläche, links und rechts 1,25 px, oben 1 px und unten 2 px eingerückt (Inhaltsfeld der Kachel; das Symbol bleibt mittig): der Farbrand ist oben dünn und blass, unten dicker und satter. Die Glasfläche wie bei H8 (Grund der Kachelspalte, hell Weiß bis 30 %, unten Schwarz 4,5 %; dunkel Weiß 6 % oben, klar ab 55 %, unten Schwarz 10 %) mit Lichtkante innen oben (hell Weiß, dunkel Weiß 12 %). Kontaktschatten wie die Kapseln. Keine Farbe in der Fläche (V5), keine Röhre und kein Leuchten nach außen, Umriss-Symbol in der Space-Farbe, Überfahren ändert nichts. Aktive Kachel unten 2 px Rand statt 1 px in der unteren Randfarbe, der Rundung folgend (gemessen Mail hell rgb(17,111,211), dunkel rgb(21,94,170)). Eingeblendet und schwebend gleich, hell und dunkel. | Maintainer 18.12.2026 (Board-Eintrag, wörtlich): „wichtig ist mir, dass die passive kacheln nicht einfach komplett flache tonlose elemente sind. einerseits würde das zwar die passivität unterstreichen, andererseits wär das ein zu starker kontrast zu den aktiven kacheln“; zu Fassung 31 (Artifact „Kachel als Karteireiter“): „ja perfekt“; B `…Sx_iA` |
| Inaktive Kacheln H8 (gilt bis zum Bau, ersetzt durch die Glasröhre (22.12.2026); umgesetzt 12.12.2026, abgelöst 19.12.2026 durch „Passive Kacheln aus getöntem Glas“; hell 40 / 15 %, Kalender hell 60 / 22,5 %, dunkel 46 / 16 %, `--mt-roehre-a/-b`, `--mt-tile-idle-shadow` und `--mt-tile-glass` an der Kachel; Glas und Kontaktschatten wie die Kapseln seit 13.12.2026) | Fläche wie der Grund der Kachelspalte, ohne Tönung in der Space-Farbe und ohne graue Kante, darüber neutrales Glas: hell Verlauf Weiß bis 30 %, unten Schwarz 4,5 %; dunkel Weiß 6 % oben, klar ab 55 %, unten Schwarz 10 %, Lichtkante dunkel Weiß 12 %. Kontaktschatten hell wie die Kapseln (0 0,5 px 0 0,5 px Schwarz 10 %, 0 1 px 1 px Schwarz 7 %, dazu 0 1 px 1,5 px Schwarz 9 %), neutral grau. Die Röhre liegt in der Schattenliste zuerst, über Lichtkante und Glas, damit der Rand oben so farbig ist wie seitlich. In der Space-Farbe eine weiche Neonröhre am Rand, die nur nach innen glimmt und die Fläche leer lässt; nach außen kein farbiges Licht. Leise plastisch wie bisher (Lichtkante oben, Kontaktschatten). Symbole wie bisher gemischt (hell 70 % Farbe mit #3a3a3c, dunkel 75 % mit #f5f5f7), Kontrast mindestens 3 : 1. Aktiv strahlt nach außen und ist gefüllt, inaktiv glimmt nach innen und ist leer: klarer Gegensatz. Hell und dunkel fürs Auge gleich stark. (im Hellen ist der Rand dafür leiser als im Dunkeln). Eingeblendet und schwebend gleich. Werte im Board-Eintrag. | E51; Maintainer 6.12.2026, Gesprächskanal designer; Maintainer 12.12.2026 über director (Kontaktschatten wie Kapseln, Röhre Kalender ×1,5); Maintainer 13.12.2026, Gesprächskanal designer: „die variante "B · Wie A, dazu Glas (Empfehlung)" ist gut“; B `…O6yfU` |
| Lichtschein (bis 12.12.2026, abgelöst durch Lichtschiene B6; Lichtkegel: gilt bis zum Bau, ersetzt durch die Glasröhre (22.12.2026), danach in der Ordnerliste keine Farbe mehr) | Variante D: Kern 120 × 113 px, Hauptlicht 230 × 219 px, Mitte 80 px vom Rand, je Kachel 30 px geneigt, 18 % hell / 18 % dunkel (Grund Variante C, E47; vorher 22 % / 20 %, E36); Linie 38 % / 29 % (vorher 40 % / 30 %), volle Stärke ±55 px um die Kachelmitte, Auslauf 164 px ∓ Neigung (bei Neigung 0 wie früher ±219 px), mit Schalter aus neutral; Einstellungen als Mehrfarb-Hauch aller Space-Farben, 11 % hell / 10 % dunkel, gleiche Maße; nicht im Webseiten-Space; abschaltbar | C :2881–3016, spaces.css `#pref-category-box[mc-glow="hauch"]`; E 13.11.2026, 14.11.2026 (Variante D, Mehrfarb-Hauch); B `…IekNU`, `…IuiKQ` |
| Lichtschiene (B6) (gilt bis zum Bau, ersetzt durch die Glasröhre (22.12.2026), samt Lichtkegel, Zeile „Glasröhre“; umgesetzt 12.12.2026, Linie und Hof neu 18.12.2026; Werte in userChrome.css „Lichtschiene B6“, `--mt-b6-*`; Schalter „Sidebar glow“ / „Leuchten der Seitenleiste“ schaltet Schiene und Kegel ab) | Stand 18.12.2026 (B `…Ssu-M`, ersetzt Linie, Längsprofil und Hof der aktiven Kachel aus dem Folgenden): Linie nur auf Höhe der aktiven Kachel. Kern in der Space-Farbe, hell 1,5 px mit dem Kontrastanteil (wie unten, ohne weiße Mitte), dunkel 1 px; dazu ein weiches Leuchten 24 px breit beidseitig der Linie (seit 19.12.2026: dunkel Mitte 33 %, nach 6 px 13 %; hell 24 % / 8 %; bis 19.12.2026 dunkel 55 % / 22 %, hell 40 % / 14 %). Kern und Leuchten voll auf der ganzen Kachelhöhe, oben und unten je 24 px weich bis ganz weg (am Fensterrand verschoben, nie abgeschnitten). Zwischen Linie und Kachel ein Schein, der von der Linie ausgeht und zur Kachel hin auf 0 ausklingt (seit 19.12.2026: dunkel 36 % / 19 % nach 4 px / 6 % nach 10 px / 0 an der Kachelkante; hell 27 / 13 / 4 / 0 %; bis 19.12.2026 dunkel 60 / 32 / 10 / 0 %, hell 45 / 22 / 7 / 0 %), nur auf Kachelhöhe, Enden 22 px weich; dunkel ein feiner heller Saum 3 px an der rechten Kante der aktiven Kachel. Aktive Kachel ohne eigenen Hof (kein Leuchten rundum und nach rechts), Fläche, Kante und gefülltes Symbol bleiben. Lichtkegel unverändert. Schalter aus: keine Linie, kein Kegel, kein Saum, nur der Tonunterschied. Gleiches Licht je Farbe am Bild abgeglichen (Kern, Leuchten, Schein je Farbe, ±5 %; hell decken die Kerne der kräftigen Farben etwas weniger als voll). Eingeblendet und schwebend gleich. Bis 18.12.2026: Der Lichtkegel in der Ordnerliste bleibt als Widerschein der Schiene, leiser: 12 % statt 18 %, ohne Neigung auf Höhe der Schienenspitze, mit Ausgleich, damit jede Kachel gleich viel Licht bekommt (G15, 10.12.2026; Werte in der Notiz vom 10.12.2026 an `…O6lHg`). An der Kante der Kachelspalte eine Lichtlinie in der Space-Farbe nur neben der aktiven Kachel (13.12.2026, ersetzt „über die ganze Höhe“): am hellsten 44 px mit Neonkern, Auslauf bis 4 px hinter die Kante der aktiven Kachel (in der Lücke zur Nachbarkachel, mindestens 12 px); alle farbigen Ebenen (Linie, Grundlinie, Schein, farbiger Schatten außen, Schein in der Spalte, Spiegel innen, Glanz, Neonkern) tragen dasselbe Längsprofil, die Farbe ist also immer genau eine Kachel lang. Darüber und darunter ist die Kante neutral wie mit ausgeschaltetem Leuchten (Linie `--mt-sidebar-border`, grauer Schatten wie `--mt-tiles-shadow`), mit dem umgekehrten Profil weich überblendet, ohne graues Bett unter der Farbe (V6); neben der Mitte jeder passiven Kachel ist an der Kante keine Space-Farbe messbar. Ohne Neigung: Jede Kachel bekommt an jeder Stelle insgesamt gleich viel Licht, und jede Space-Farbe wirkt gleich stark. Bei den Einstellungen alle Space-Farben in der Reihenfolge der Kacheln, in der Schiene nur entlang der Einstellungs-Kachel. Hell und dunkel wirken fürs Auge gleich stark. Löst bei Umsetzung die Zeile „Kachelspalte“ (Schatten grau) ab; in der Zeile „Lichtschein“ (Variante D) ändern sich dann Stärke (12 % statt 18 %) und Neigung (keine, mit Ausgleich), die übrigen Werte stehen im Board-Eintrag. Im Hellen leuchtet die Schiene über einen tiefen Schein (gleiche Space-Farbe, etwas dunkler bei gleicher Sättigung), der Kern im Hellen in der Space-Farbe mit einem Anteil ihrer dunkleren Kontrastfassung (höchstens 40 %; Mail und Chat 15 %, Kontakte und Kalender 40 %, Aufgaben 0), ohne weiße oder hellere Mitte und ohne graues Bett (Entscheid designer 15.12.2026, umgesetzt d9a111c6, abgenommen 16.12.2026, …O6lHg; Zustimmung Maintainer 17.12.2026); Stärke Element für Element auf Dunkel abgeglichen (±10 %). Bei den Einstellungen liegen alle Space-Farben in Kachelreihenfolge dicht um die Einstellungs-Kachel, auch im Kern, und wandern mit ihr. Eingeblendet und schwebend gleich. Farbfaktoren je Space (`--mt-b6-k`, Kegel `--mt-kegel-k`) am Bild so abgeglichen, dass jede Farbe gleich viel Licht gibt (13.12.2026 hell neu, weil Grundlinie und Schatten nicht mehr über die ganze Höhe laufen). | Leuchten und Schein auf 60 % (19.12.2026, B `…S9x4Y`): Maintainer 19.12.2026, Gesprächskanal designer: „die neue version mit der neuen lichtleist ist draussen, ist das so beabsichtigt? gefühlt ist die lichtleiste stärker als was wir festgelegt haben“; auf die Vorschau https://claude.ai/artifact/DgmiMG9cFDXhh64gTmPgW4 (Fassung 2, Stufe AB): „die mischung bitte“. 6.12.2026, Formulierung des Designers, Freigabe des Maintainers im Gesprächskanal designer („ja“). Wortlaute Maintainer 6.12.2026: „ok variante b6 machen wir, solange dann die lichtintensität der seitenleiste bei jeder kachel insgesamt gleich bleibt“; „ja gleich viel licht soll auch zwischen den farben gelten.“; „ich möchte dass der hellste bereich der trennlinie nur noch maximal so groß sind wie eine kachel hoch ist.“; B `…O6lHg`; „die farbe der lichtschiene bei den einstellungen ist doch exakt die selbe wie bei der chat kachel oder täusch ich mich?“; „nein bei fassung 2 ist der farbwechsel bei den verschiedenen farben zu schnell.“; „nein im hellen sieht der neonkern in der helleren mitte variante einfach nur verwaschen aus“; „im dunklen sehen die neon farben viel besser aus. wie können wir diesen effekt in den hellen modus transportieren“; „ja die fassung 5 passt! bitte auch nicht auf die schwebende sidebar vergessen“; Vorschau https://claude.ai/artifact/GMkEtTs9hafzdzYCEexSdD (Fassung 5); Farbe nur neben der aktiven Kachel: Maintainer 13.12.2026, Gesprächskanal designer: „variante 1 passt“ (Vorschau https://claude.ai/artifact/KJy1fkCtanoPnF8Bobn88i, Fassung 1; ändert den Entscheid vom 6.12.2026 „über die ganze Höhe“, G15 bleibt; Formulierung des Designers, Board …O6lHg); Kegel-Teil am 10.12.2026 an G15 angeglichen (vorher „Kein Kegel in der Ordnerliste.“; Folgeänderung, Formulierung des Designers, Wortlaute des Maintainers bei G15) |
| Seitenleiste größte Breite | 360 px in allen Bereichen | C :86 |
| Seitenleistenbreite beim Start | 206 px (Variante A mit 240 px zurückgenommen; bleibt auch mit bündigen Favoriten, E20) | Commit 32f9d08; siehe F2; E 15.11.2026 |
| Schrift der Seitenleisten | Zeilen 13 px (`--mt-sidebar-font`), gewählte Zeile halbfett 600 (`--mt-sidebar-selected-weight`, seit 6.12.2026 auch in den Einstellungen), Abschnittstitel 11 px halbfett grau, Zeilen 32 px (Adressbuch 34 px abgelöst 6.12.2026, siehe nächste Zeile); gilt für Mail, Kalender, Aufgaben, Adressbuch und Chat | E29 |
| Bausteine der Seitenleisten (Gesamtentwurf 4/5, Variante B) | Zeile 32 px ohne Lücken (`--mt-side-row`, folgt in allen Spaces der Dichte: Compact 24, Normal 32, Touch 38, Compact mit gefüllten Symbolen 18 px im 22er-Feld; erste Zeile bleibt mit der Mitte 23 px unter der Kante, Titel „Address Books“ bis erste Zeile 22/27/32 px; Adressbuch vorher 34 px mit 10 px Lücke, Einstellungen 38 px; Gruppenabstand der Einstellungen bleibt 16 px), gewählte Fläche 8 px vom Rand (`--mt-side-inset`) mit `--mt-radius-row` 10 px (auch Mail, vorher 6 px), Symbole und Kacheln 22 px (`--mt-side-icon`; Aufgaben und Einstellungen vorher 24 px), Kontrollkästchen 16 px mittig im 22-px-Feld, Text 11 px nach dem Symbolfeld (`--mt-side-gap`); mit Pfeilspalte (Mail, Adressbuch, Chat) Symbol x = 44, Text x = 77, Titel x = 16 (alle Bereiche, seit 6.12.2026, neuer Eichfall E52); ohne (Kalender, Aufgaben samt eigenen Listen und „New List“, Einstellungen) Symbol x = 16, Text x = 49 (Aufgaben-Zielbild vorher Text 44); Startbreite Einstellungen 206 px wie Mail, Adressbuch, Chat (vorher 240 px), Kalender und Aufgaben 228 px; Einstellungen ohne Unterpunkte in der Seitenleiste (auch Accounts und Add-ons and Themes): tiefere Ebenen stehen rechts – Zeile mit „›“ öffnet die Seite rechts, oben „‹ <übergeordnete Seite>“ in der Systemfarbe führt zurück; wenige gleichrangige Ansichten als Umschalter oben auf der Seite in der Bauart von „Details | Options | Permissions“ (Text, Wahl als graue Kapsel, 30 px) (19.12.2026, umgesetzt mit S3sFg) | „ich richte mich nach deinen empfehlungen!“ (Maintainer 17.11.2026, Antwort auf die Vorschau „Seitenleisten aller Spaces“, Empfehlung B); B `…IaEAU`, umgesetzt 6.12.2026; Einstellungen ohne Unterpunkte: Maintainer 19.12.2026, Gesprächskanal designer, Wortlaute: „aber wozu haben wir dann noch in der liste unterhalb der kategorie "accounts" die einzelnen accounts dann aufgelistet wenn sie auch rechts im bild sind?“; „passt das zum rest des designs der anderen kategorien in den settings und würde das apple so machen?“ (auf die Empfehlung, Add-ons mitzunehmen: „ja“); „ja und gib dann die korrigierte fassung 4 ans board“; Zeichnung https://claude.ai/artifact/R7c9ZNRQhKfCZDtmmDBxBd (Fassung 2 Accounts, Fassung 4 Add-ons), B `…S3sFg`; Formulierung des Designers |
| Favoriten der Ordnerliste | Symbole x = 44, Text x = 77 wie die Kontoordner; alle Abschnittstitel („Favourites“, „Tags“, übrige Ordner-Modi, Kontotitel, „On My Mac“) an einer Kante x = 37 (Kontopunkt bei 37, Name bei 52; „Kompakt“ 33) [abgelöst 6.12.2026 durch Eichfall E52: Kante x = 16, Pfeil rechts]; Konten unter All Inboxes/All Sent ohne Ordnersymbol, Punkt bei x = 77, Name bei 92 (auch ohne Punkt); Aufklapp-Pfeil links davon (x = 29–41); Luft über jedem Titel außer dem ersten: Mitte zu Mitte 38 px über / 27 px unter dem Titel (Normal, Titelzeile 22 px + 11 px), Kompakt 30 / 22 (20 px + 8 px), Touch 44 / 32 (26 px + 12 px); Kontotitel so hoch wie die Ordnerzeilen (GitHub #44) mit 6 px darüber; Abschnittstitel einklappbar mit dem Pfeil der Kontotitel (x = 8) [abgelöst 6.12.2026 durch Eichfall E52: Kante x = 16, Pfeil rechts] | E20, E35 |

#### Glasröhre (entschieden 22.12.2026, noch nicht gebaut (UDeEA))

Werte Stand 22.12.2026 abends (Fassung 25 der Vorschau, Board-Eintrag UDeEA Abschnitte 3, 4, 6): Übergang bis 240 px mit Kosinus-Stufen, Ring hell 2 px, Ringfarben und Scheine hell wie unten; übernommen auf das Wort des Maintainers in neon („Ja, UDeEA übernehmen“, 22.12.2026, Antwort auf die Frage, ob die neueren Werte aus UDeEA zusätzlich zu glasroehre.md gelten sollen).

Stand 23.12.2026 (Fassung 23, Entscheidung des Maintainers im Gespräch mit dem designer, in neon bestätigt): Punkte 4 (Stärke), 5 (Licht im Glas) und 6 (Symbole) neu, Punkt 10 (Bewegung beim Wechsel) neu, Abnahme in Punkt 9 ergänzt. Wortlaut des Maintainers (23.12.2026, direkt in neon): „Übernimm die drei Punkte aus /Users/neosky.cat/halo-designer/soll-2026-12-23/glasroehre-regel.md in die Designvorgaben.“ Werte: `~/halo-designer/soll-2026-12-23/UDeEA-aenderung.md` Abschnitte 4, 5, 6 (Zahlen vom designer aus der Zeichnung https://claude.ai/artifact/CqxwhVmDPuoLv3A6hTTRtf, Fassung 23; im Browser gezeichnet, nichts am Gerät geprüft). Entscheidung des Maintainers im Gesprächskanal designer (23.12.2026), laut dieser Datei: „der lichtkegel sollte oben und unten nicht so weit gehen, das sieht unnatürlich aus bei einer beleuchtung die von einem kreis kommt“; „es soll doch weiterhin innerhalb der glasröhre bleiben“; „mir gefällt k1 besser“; zur Weitergabe von Fassung 23 „ja“. Die bisherigen Werte stehen unten als Vermerk „ersetzt (23.12.2026)“.

Quelle: `~/halo-designer/soll-2026-12-22/glasroehre.md` Abschnitt B (Teil 1), Werte unverändert übernommen; Wortlaut des Maintainers in der Zeile „Glasröhre“ oben und in G6/G15. Bis zum Bau gelten die alten Zeilen der Tabelle weiter. Das wandernde Licht beim Wechsel gehört nicht dazu (eigener Eintrag nach der Vorschau); bis dahin wechselt der Kreis ohne Bewegung. (Vermerk 23.12.2026: Die Bewegung beim Wechsel ist entschieden, Punkt 10; sie ersetzt den Lichttropfen. Bis zum Bau des Eintrags UD8pw wechselt der Kreis weiter ohne Bewegung.)

Nachtrag 25.12.2026 (T6, helle Röhre, nur Spalte „hell“ in Punkt 3, dunkel unverändert): Wortlaut des Maintainers (25.12.2026, direkt in neon): „Ändere die Designvorgaben zur hellen Glasröhre laut /Users/neosky.cat/halo-designer/soll-2026-12-25/roehre-hell-regel.md.“ Beleg für die Doppellinie: Maintainer 25.12.2026, Gesprächskanal designer, „das klare glas hat doppellinien am rand, sieht nicht gut aus. auch bei t2 sieht es nach doppellinien aus“. Werte vom designer aus der Zeichnung https://claude.ai/artifact/QDp8vwwsKtsNN1sjJnHdaq (Fassung 3, T6; nichts am Gerät geprüft); Quelle `~/halo-designer/soll-2026-12-25/roehre-hell-t6.md`. Gebaut wird erst nach dieser Änderung.

Nachtrag 26.12.2026 (T7.2, helle Röhre leiser, Kante wie bei den Knöpfen; nur Spalte „hell“ in Punkt 3, dunkel unverändert): Wortlaut des Maintainers (26.12.2026, direkt in neon): „Ändere die Designvorgaben zur Glasröhre laut /Users/neosky.cat/halo-designer/soll-2026-12-26/klick-regel.md und /Users/neosky.cat/halo-designer/soll-2026-12-26/roehre-hell-t72-regel.md.“ Entscheidung des Maintainers im Gesprächskanal designer (26.12.2026), Zeichnung https://claude.ai/artifact/QDp8vwwsKtsNN1sjJnHdaq (Fassung 6, T7.2; nichts am Gerät geprüft); Werte `~/halo-designer/soll-2026-12-26/roehre-hell-t72.md`. Gebaut wird erst nach dieser Änderung. Die T6-Werte stehen unten als Vermerk „ersetzt (26.12.2026)“.

Nachtrag 26.12.2026 (Fassung 48, Wechsel ohne Linie; Punkte 4, 5, 6, 7 und 10): gleicher Wortlaut des Maintainers wie oben (klick-regel.md). Entscheidung des Maintainers im Gesprächskanal designer (26.12.2026): „ja perfekt fassung 48“, Zeichnung https://claude.ai/artifact/CqxwhVmDPuoLv3A6hTTRtf, Fassung 48, linkes Fenster; Werte `~/halo-designer/soll-2026-12-26/klick-u-dx4.md` (Board-Eintrag U-Dx4; Zahlen vom designer aus der Zeichnung, nichts am Gerät geprüft). Bis zum Bau von U-Dx4 gilt das Gebaute; bisherige Texte sind als „ersetzt (26.12.2026)“ vermerkt.

1. **Entfällt:** Fläche, Rand, Glas und Schatten der einzelnen Kacheln, Lichtschiene, Lichtkegel, Kantenschatten der Spalte. In der Ordnerliste liegt keine Farbe mehr.
2. **Röhre:** 48 px breit, 20 px vom linken Fensterrand (Mitte 44 px), oben 55 px unter dem Fensterrand, unten 11 px Abstand, Rundung 24 px. Breite der Spalte bleibt 88 px. So viele gleich hohe Abschnitte wie sichtbare Bereiche, Symbol (24 px) je in der Mitte des Abschnitts. Auf großen Monitoren wachsen nur die Abstände.
3. **Grund und Glas** (fertige Farben im Bild):

| | hell | dunkel |
|---|---|---|
| Grund der Spalte | reines Grau #E3E3E3 am Fensterrand, weich in den Ton der Ordnerliste, zu Ende bei 240 px vom Fensterrand | #202020, gleicher Übergang in den Ton der Ordnerliste |
| Glas waagrecht | 0 % #DCDCDE · 5 % #E2E2E4 · 12 % #E8E8EA · 23 % #EDEDEF · 36 % #F1F1F2 · 50 % #F3F3F4 · 64 % #F1F1F2 · 77 % #EDEDEF · 88 % #E8E8EA · 95 % #E2E2E4 · 100 % #DCDCDE (T7.2, 26.12.2026; ersetzt T6: #C6C8CF … #EEEFF2 … #C6C8CF) | #272729 → #2D2D2F → Mitte #303032 → #2D2D2F → #272729 |
| Haarlinie (hell 1 px innen, dunkel 0,5 px außen) | 1 px innen am Rand (Außenmaß bleibt 48 px), rgba(142,142,147,.28), rundum gleich, bei jeder Auflösung (T7.2, 26.12.2026; ersetzt T6: 0,5 px außen, rgba(52,56,70,.15), oben am Ende 80 %, unten am Ende 90 % davon, nach 40 px voll; bei einfacher Auflösung (unter 1,5) rgba(52,56,70,.08)) | 0,5 px außen #111112, unverändert |
| Lichteinfall oben (Weiß, 54 px weich auf null) | 70 % (T6, unverändert in T7.2) | 10,5 % |
| Lichteinfall unten (Weiß, 54 px weich auf null) | 24 % (T6) | 3,2 % |
| Lichtkante innen an beiden Enden, nach 26 px weg | entfällt (T6, 25.12.2026) | 0,75 px Weiß 46 %, unten 30 % |

   Grundübergang (Ü3, 22.12. abends): Anteil des Spaltentons = 50 % + 50 % × cos(180° × x / 240), x = Abstand vom Fensterrand in px, alle 10 px eine Stufe (0 px 100 %, 60 px 85,4 %, 120 px 50 %, 180 px 14,6 %, 240 px 0). Liegt unter Röhre, Ordnernamen und Markierung. Stufen des Lichteinfalls (Anteil der Stärke, Abstand vom Ende): 0 px 1 · 8 px 0,85 · 18 px 0,57 · 30 px 0,27 · 42 px 0,09 · 54 px 0. Dunkel kein Schatten an der Röhre. Hell ein leiser Schatten: 0 1px 0 rgba(0,0,0,.10), 0 7px 3px -5px rgba(0,0,0,.10) (T7.2, 26.12.2026; ersetzt T6: 0 1px 1.5px rgba(30,34,48,.07), 0 5px 12px rgba(30,34,48,.07)). Hell hat die Röhre dieselbe Kantendicke wie die Knöpfe der Symbolleiste. Ihre Deckung ist geringer, weil sie auf dunklerem Grund liegt; verglichen wird die sichtbare Helligkeit, nicht der Wert (Formulierung des designers, 26.12.2026). Hell liegt nie eine helle Linie direkt neben der dunklen Außenlinie der Röhre, das wirkt als Doppellinie. Die Rundung entsteht allein durch den Verlauf. Lichtrichtung wie bei den Kapseln der Symbolleiste: oben hell, unten leiser.
4. **Farben je Bereich einzeln abstimmen, keine gemeinsame Prozentregel** (glasroehre.md: „Jeder Bereich ist einzeln abgestimmt. Bitte keine gemeinsame Rechenregel daraus machen.“):

| Bereich | Ring hell | Licht hell | Stärke hell (26.12.2026) | Stärke dunkel (26.12.2026) |
|---|---|---|---|---|
| Mail | #2F96FF | #3DA5FF | 71 % | 77 % |
| Contacts | #24BF52 | #3BE36F | 73 % | 72 % |
| Calendar | #FF8D16 | #FFA84A | 78 % | 70 % |
| Tasks | #FF509A | #FF7AB3 | 74 % | 73 % |
| Chat | #BC6DF2 | #C684FA | 73 % | 74 % |
| Settings | #9197A3 | #B4C1D6 | 87 % | 76 % |

   Vermerk, ersetzt (26.12.2026), Stärke hell / dunkel (Fassung 23, 23.12.2026): Mail 60 / 64 %, Contacts 62 / 60, Calendar 66 / 58, Tasks 63 / 61, Chat 62 / 62, Settings 74 / 63. Ring- und Lichtfarben unverändert.

   Vermerk: Stärke hell / dunkel bis 23.12.2026 (Fassung 25 vom 22.12.2026, zum langen Schein mit R = 168 px gehörig; ersetzt durch Fassung 23 (23.12.2026)): Mail 16,5 / 25 %, Contacts 17,8 / 21 %, Calendar 21,8 / 19 %, Tasks 18,5 / 22 %, Chat 17,8 / 23 %, Settings 30 / 24 %. Ringfarben und Lichtfarben unverändert.

   Dunkel ist die Lichtfarbe die heutige Space-Farbe. Settings bekommt keinen Regenbogen mehr. Im fünften Platz (Website oder Add-on) gelten die Werte von Chat.
5. **Licht im Glas** (Fassung 23, 23.12.2026): ein kurzer, kreisrunder Schein um den aktiven Kreis. r = Abstand zur Mitte des Kreises, nach allen Seiten gleich.
   - Von r = 19 px bis r = 29,8 px (Fassung 48, 26.12.2026): Deckung = Stärke × (1 − x² × (3 − 2x))^1,05, x = (r − 19) / 10,8. Vermerk, ersetzt (26.12.2026), Fassung 23: von r = 19 px bis r = 36 px, Deckung = Stärke × (1 − x² × (3 − 2x))^1,7, x = (r − 19) / 17 (Anteil der Stärke: 19 px 100 %, 21 px 94 %, 23 px 77 %, 26 px 46 %, 28 px 26 %, 30 px 12 %, 33 px 1 %, 36 px 0).
   - Neu (26.12.2026): ein Hauch der Space-Farbe an der Glaswand links und rechts neben dem Kreis, 5 px breit, 17 px nach oben und unten auslaufend, hell 45 %, dunkel 50 %.
   - Innerhalb von r = 18 px, gleichmäßig unter der Fläche des Kreises: dunkel Space-Farbe Mail 43, Contacts 41, Calendar 39, Tasks 41, Chat 42, Settings 43 %. Hell verdeckt die weiße Fläche es.
   - Der Schein liegt über dem Glas und unter Kreis und Symbol. Links und rechts endet er an der Glaswand, nichts tritt aus der Röhre. Kein zusätzliches Abblenden zur Glaswand hin, sonst wirkt er nicht rund.
   - Entfällt: der lange Schein nach oben und unten (R = 168 px), die Ebene mit 86 % und die Form, die den Abschnitt erkennen lässt (20 %).

   Vermerk, ersetzt durch Fassung 23 (23.12.2026), bisheriger Wortlaut (Fassung 25 vom 22.12.2026): „Deckung = Stärke × (1 − s(d / R))², s = 6x⁵ − 15x⁴ + 10x³, d = senkrechter Abstand zur Mitte des aktiven Kreises, R = 168 px, bei kleinen Fenstern höchstens 1,15 × Abschnittshöhe. Diese Ebene liegt mit 86 % auf dem Glas. Darüber dasselbe Licht nochmals mit 20 % in einer Form, die den Abschnitt gerade noch erkennen lässt: 42 px breit, 3 px Abstand zum Glas und zu den Abschnittsgrenzen, Rundung 21 px, 2,6 px weichgezeichnet. Nichts davon tritt aus der Röhre.“
6. **Aktiver Kreis:** 38 px, mittig, Ring außen: hell 2 px (R3, 22.12. abends), dunkel 1,5 px. Symbole siehe unter der Tabelle (23.12.2026). Vermerk, ersetzt (23.12.2026): „Das ‚gefüllte Symbol‘ gilt nur noch dunkel, hell bleibt der Umriss.“

| | hell | dunkel |
|---|---|---|
| Fläche | Weiß | Weiß 8 % |
| Ring | Farbe aus der Tabelle | Space-Farbe 62 % mit Weiß |
| Schein außen, nah | 0 0 4px 2,5px, Space-Farbe: Mail 50 %, Contacts 52 %, Calendar 52 %, Tasks 44 %, Chat 44 %, Settings 42 % | 0 0 5px 2px, Space-Farbe, voll |
| Schein außen, weit | entfällt (26.12.2026, Fassung 48; bisher hell 0 0 14px 5px, Lichtfarbe: Mail 46 %, Contacts 46 %, Calendar 48 %, Tasks 44 %, Chat 44 %, Settings 50 %; dunkel 0 0 15px 4px, Space-Farbe 55 %) | entfällt |
| Schein innen | 0 0 6px, Lichtfarbe 32 % | 0 0 7px, Space-Farbe 60 % |
| Symbol | Umriss | gefüllt |

   **Symbole, alle sechs, aktiv wie passiv** (23.12.2026): hell immer als Umriss, dunkel immer gefüllt, jeweils in den Farben von heute. Die Form des Symbols zeigt nicht mehr, welcher Bereich aktiv ist, das zeigen nur Kreis und Licht. Passive Symbole haben keinen Kreis. Webseite oder Add-on im fünften Platz behalten ihr eigenes Bild. Grund (Formulierung des designers): Eine farbige Fläche wirkt auf dunklem Glas wie Licht, auf hellem Glas wie ein schwerer Fleck.

   Vermerk, ersetzt (23.12.2026), bisher: Zeile „Symbol“ hell „Umriss, dieselbe Form und Farbe wie die passiven“, dunkel „gefüllt, wie heute“; „Passive Symbole: Umriss in ihrer Space-Farbe wie heute, ohne Kreis.“
7. **Überfahren und Drücken:** Es ändert sich nur etwas im Kreis, und Aktivität wird immer heller (ersetzt „Überfahren ändert nichts“ der passiven Kacheln).

| | hell | dunkel |
|---|---|---|
| Überfahren | Kreis weiß, innen Rand 0,75 px Space-Farbe 20 % und Licht 8 px 26 %; Symbol in der hellen Space-Farbe | Weiß 10 % über Space-Farbe 20 %; Symbol mit 14 % Weiß |
| Gedrückt (26.12.2026, Fassung 48) | Fläche weiß, innen Rand 1 px Space-Farbe 46 % und Licht 6 px 12 %, außen 0 0 7px 1px Lichtfarbe 55 %; Symbol 84 % mit Weiß | Weiß 24 % über Space-Farbe 46 %, außen 0 0 7px 1px Space-Farbe 60 %; Symbol mit 34 % Weiß |

   Vermerk, ersetzt (26.12.2026), Zeile „Gedrückt“ bisher: hell „innen Rand 1 px Space-Farbe 46 % und Licht 11 px 52 %“, dunkel „Weiß 17 % über Space-Farbe 46 %, innen Licht 7 px 45 %“. Der Kreis wird beim Drücken nicht kleiner. „Aktivität wird immer heller“ bleibt.

   Klickfläche ist unsichtbar der ganze Abschnitt über die volle Spaltenbreite (Festlegung des designers).
8. **Festlegungen des designers, noch nicht gezeichnet:** „Sidebar glow“ aus: Ring bleibt, sein Schein und das Licht im Glas entfallen. Tastaturfokus: Fokusring um den Kreis, nicht um den Abschnitt. Roter Punkt für Updates: rechts oben am Kreis von Settings. Verschieben per Ziehen: Das Symbol wandert mit seinem Kreis, die Röhre bleibt stehen. Erzwungene Farben und „Kontrast erhöhen“: Ring 2 px in der Systemfarbe, kein Licht. Schwebende Seitenleiste: Spalte und Röhre unverändert, der Übergang nach rechts liegt unter der schwebenden Leiste (harte Kante dort: Bild an designer). Sehr niedriges Fenster: Kreis höchstens Abschnittshöhe − 4 px.
9. **Prüfungen:** Die Prüfungen der alten Kacheln, der Lichtschiene und des Kegels gelten der alten Form; sie werden durch Prüfungen der neuen Form ersetzt, nicht gelockert. Abnahme durch den designer an echten Bildern: glasroehre.md Abschnitt B. Zusätzlich (23.12.2026, UDeEA-aenderung.md): Schein des aktiven Kreises in allen sechs Bereichen 8× vergrößert, hell und dunkel: rundum gleich, kein gerader Rand oben oder unten, keine Farbe außerhalb des Glases. Dunkel alle sechs Symbole gefüllt, hell alle als Umriss.
10. **Bewegung beim Wechsel** (26.12.2026, Fassung 48): keine Linie. Alter und neuer Kreis laufen gleichzeitig und enden gemeinsam nach 0,5 s, unabhängig von Weg und Fensterhöhe. Der neue Kreis wächst hinter dem Symbol, federt einmal leicht über (38 auf 41 px) und leuchtet dabei samt Ring und Licht kurz stärker. Das Licht hängt immer am Ring und wächst und schrumpft mit ihm. Der alte Kreis schrumpft mit seinem Licht von außen nach innen in sein Symbol. Werte im Board-Eintrag U-Dx4. Bis zu dessen Bau gilt die Bewegung aus UD8pw.
    Vermerk, ersetzt (26.12.2026), bisheriger Wortlaut (Fassung 23, 23.12.2026): „**Bewegung beim Wechsel** (23.12.2026, Fassung 23; ersetzt den Lichttropfen): Kreis und Licht gehen gemeinsam zurück bis auf einen Punkt, eine Linie läuft zum neuen Symbol, dort wachsen Kreis und Licht gemeinsam. 0,685 s zum Nachbarn, je weiterem Bereich 0,025 s mehr. Werte im Board-Eintrag UD8pw. Bis zu dessen Bau wechselt der Kreis ohne Bewegung.“

### Farben (Auswahl, hell / dunkel)
| Was | Wert | Quelle |
|---|---|---|
| Fenster | `#FFFFFF` / `#1E1E1E` (macOS-Fensterhintergrund) | C :16, :113; V `mail-seitenleiste-*-neutral-dunkel.webp` |
| Seitenleiste | `#F9F9FA` / `#232323` (Variante C, E47; vorher `#F2F2F4` / `#282828`); gilt für alle Seitenleisten, Today-Pane und Flächen derselben Rolle, nur über `--mt-sidebar` | C `--mt-sidebar`; E47 |
| Text, zweit, dritt | `#1D1D1F`, `#6E6E73`, `#8E8E93` / `#F5F5F7`, `#A1A1A6`, `#7C7C80` | C :21–23, :120–122 |
| Warnrot, Stern | `#FF3B30` / `#FF6961`; `#FF9500` / `#FF9F0A` (systemRed/systemOrange) | C :74, :79, :152, :155 |
| Akzent | immer `AccentColor` des Systems, keine feste Farbe; auch der Hauptknopf (G15: Systemfarbe mit Halo-Licht) | C :12; G11, G15 |
| Auswahl mit Fokus | `--mt-selection`: unter macOS `SelectedItem` (Auswahlfarbe des Systems, folgt der Akzentfarbe; bei Blau `#0064E1` / `#0059D1`), sonst `AccentColor`; Mailliste, Kontakte, Aufgaben-Rahmen; ohne Fokus `--mt-selected-unfocused`. Die linken Seitenleisten aller Spaces (samt Listen und Unterpunkten, eingeblendet und schwebend) sind immer grau `--mt-selected-unfocused`, mit und ohne Fokus, bei Maus und Tastatur (Maintainer 22.12.2026: „aber die graue umrandung zeigt ja in welchem bereich man gerade ist? wofür benötigt man dann noch eine blaue umrandung?“; ersetzt die Tönung 22 %) | C :12–20; E33; Gesprächskanal designer 22.12.2026 |

### Symbole
| Was | Wert | Quelle |
|---|---|---|
| Strichstärke | 1.7 bei 16 px; gestaffelt nach Eigengröße `{8: 2.8, 12: 2.1, 16: 1.7, 20: 1.6, 24: 1.5}` (viewBox 24), Enden rund | `STROKE` in `icons/make_icons.py`, `WIDTHS` in `icons/make_iconvars.py`; Befund B `…GYrXA` (8.11.2026): Staffelung gewollt; siehe F5 |
| Gefüllte Symbole | „müssen fein gezeichnet werden (ausdrücklich verlangt)“ | M `spaces-leiste-aktiv` (2.11.2026) |
| Eigene Symbole | „Its own icons throughout: toolbar, folders, menus“ | README.md Z. 68 |
| Form und Farbe | Apples Bildidee und Ruhe in eigener halo-Geometrie (keine Nachzeichnung), Farbe nach Ort (Leiste Textfarbe, Seitenleiste Akzent, Zeilen grau, Zustände farbig) | Eichfall E27 (Maintainer 16.11.2026) |

### Pixelgenau verlangt
- Schnell-Dialog „New Event“ und Erinnerungsfenster pixelgenau wie Apple Kalender, keine Doppelpunkte
  hinter Beschriftungen, kein Springen nach dem Öffnen (M `termin-dialog-pixelgenau`, mehrfach
  verlangt, Nov. 2026).
- Mail-Toolbar „Höhe, Breite und Icon-Positionen exakt wie Apple Mail“ (B `…Iqjl4`, 14.11.2026,
  Vorlage V `mail-toolbar-hoehe-position.webp`).

## 5. Mail-Client-Funktionalität bleibt

- Umfang wie Apple Mail (G1); seltene Thunderbird-Funktionen niedrig bewerten, aber nicht streichen
  oder verstecken: „Nichts ersatzlos entfernen“ bleibt (Beschreibung von neon zum 13.11.2026, E).
- Bei jedem Vorschlag, der Einträge streicht, eine Liste „entfernt → neuer Ort“ mitliefern und Lücken
  offen benennen (M `nichts-ersatzlos-entfernen`).
- Was im Kontextmenü steht, kommt nur im Notfall oder bei Dauergebrauch auch in die Menüleiste;
  fehlende Befehle ans Objekt gebunden ins Kontextmenü (4.11.2026, GitHub #34, M
  `kontextmenue-vor-menueleiste`).
- Beim Ausblenden von Pillen bleiben alle Aktionen über das Chevron-Menü erreichbar (G10).
- Jede sichtbare Änderung an einer Mail-Funktion braucht eine Prüfung in `run_checks()` (A „Bauen
  und testen“; Rahmenregel a im Nachtlauf-Auftrag).

## 6. Ablauf je Eintrag

(Vorgabe des Auftrags, 14.11.2026; Einzelschritte mit Quelle.)

### 6a. Beauftragung und Vorab-Prüfung durch den Director

Wortlaut des Maintainers (14.11.2026, über neon; auch in E): „wenn ein status eines tasks auf todo
ist und der direktor diesen tasks im verlauf des nachtlaufs oder tageslaufs als nächsten zu
bearbeitenden schritt wählt kann der direktor selbstständig den designer beauftragen sich um das
problem zu kümmern. nachfragen sollte im besten fall keine entstehen sondern bereits alle im vorfeld
überprüft worden sein.“

Umsetzung (Beschreibung von neon, Deutung nicht des Maintainers):

1. **Selbstständige Beauftragung.** Wählt der Director in Nachtlauf oder Tagesroutine einen Eintrag
   mit Status Todo und Designthema (Größen, Abstände, Knöpfe, Symbole, Platzierung, Farben) als
   nächsten Schritt, beauftragt er den Designer ohne Rückfrage an den Maintainer.
2. **Vorab-Prüfung vor der Beauftragung**, Checkliste:
   - Soll-Zustand im Eintrag eindeutig (Wo, Erwartet, Ist);
   - Apple-Vorlage vorhanden (`~/halo-aufgaben/apple/index.md`) bzw. Ausnahme nach G3;
   - nötige Maße in Abschnitt 4 belegt oder aus der Vorlage messbar;
   - kein Widerspruch zu G1–G15 oder zu `ENTSCHEIDUNGEN.md`;
   - keine offene Entscheidungsfrage (Eintrag nicht „Wartet auf OK“);
   - **kein jüngerer freigegebener Eintrag zur selben Stelle** (Maintainer 15.11.2026: „Die Regel gilt
     auch in Zukunft“, `ENTSCHEIDUNGEN.md`): gibt es einen, gilt der jüngere; der ältere wird nicht
     umgesetzt, sondern mit Verweis geschlossen oder an den jüngeren angepasst.
   Ergebnis im Plan je Eintrag: „Vorab geprüft: ja“ (bzw. welcher Punkt fehlt).
3. **Lücke in der Vorab-Prüfung:** zuerst „Im Zweifel wie Apple“ (Vorlage messen) statt fragen. Nur
   bei echtem Widerspruch oder fehlender Vorlage Rückfrage über den Weg „Wartet auf OK“ (Abschnitt
   8), möglichst vor dem Lauf (Planung), nicht mittendrin; der Designer wird dann nicht beauftragt.
5. **Gruppen (Maintainer 15.11.2026):** Der Designer bildet die Gruppen aller Design-Einträge nach den vier Bausteinen (Abschnitt 12) und legt Zusammengehöriges zusammen; Priorität und Reihenfolge bleiben beim Director. Höchstens eine Gruppierung je Lauf, nur bei neuen oder geänderten Design-Einträgen; Gruppen merkt er sich in Abschnitt 10.
4. Abschnitt 9 beantwortet die bekannten Lücken; die fehlenden Vorlagen sind seit 14.11.2026 da (9a).

### 6b. Arbeit des Designers

1. **Eintrag und Zitate lesen** (`tests/board.sh zeige <id>`, verwandte Einträge nach
   `tests/haeufung.py`); Maintainer-Wortlaute aus E. Ist der Wunsch unklar: Abschnitt 8.
2. **Vorlage lesen.** Zuerst `~/halo-aufgaben/apple/index.md`; fehlt eine Vorlage, im Bericht nennen,
   welche helfen würde (`docs/board.md` „Bilder und Vorlagen“, 7.11.2026). Vergleichsbilder der
   echten Apps mit Testdaten auf neon erlaubt, nur Fensterausschnitt, kein System-Events-osascript
   (M `apple-apps-vergleich`, 26.10.2026). Farben als Rohwerte messen, nicht doppelt nach sRGB
   umrechnen (M `pixel-messen`, 6.11.2026).
3. **Ändern** nur über `--mt-`-Variablen mit Hell- und Dunkelwert (A „CSS“); Bereiche in
   `chrome/spaces.css`, nicht im erzeugten Block (A „Erzeugte Dateien“).
4. **Prüfen:**
   - alle Knöpfe und Funktionen noch da (G1, G2), Überlauf und Chevron-Menü bei schmalem Fenster (G10);
   - Größen und Abstände gemessen gegen Vorlage bzw. Abschnitt 4;
   - hell; dunkel bei Farben (`--only`, A „Testrechner“; Regel „Dunkelmodus nur bei Farben“,
     4.11.2026, `docs/testrechner.md`);
   - Seitenleiste auch schwebend (`mc-float-pane`, `__mcSideFloatState`; G7);
   - Animationen ohne Sprung (G8);
   - Prüfung in `run_checks()` ergänzen, auch unter Linux und mit der Beta grün (A „Bauen und
     testen“).
5. **Bericht** mit Vorher/Nachher (Bilder aus dem Testprofil, nie echte Mails; A „Datenschutz“) und
   Messwerten; Abweichungen von der Vorlage begründen.
6. **Commit** ein Satz, Bereich vorneweg, sichtbares Verhalten (A „Konventionen“); kein „Apple“ im
   Commit (G12).
8. **Dazulernen:** Wird bei der Arbeit eine Regel oder ein Maßstab sichtbar (Messwert, Wahrnehmung,
   Entscheidung des Maintainers), trägt der Designer sie am Ende des Laufs ein: Eichfall oder Zeile unter
   „Wahrnehmungsregeln“ in Abschnitt 10, mit Datum und, wo vorhanden, Wortlaut; abgelöste Eichfälle mit
   Verweis auf den neuen markieren. Nichts ohne Beleg, keine Deutung als Entscheidung des Maintainers
   ausgeben.
7. **Größere Umgestaltung:** zuerst Vorschaubild, Umsetzung erst nach OK (Muster: Seitenleiste 1/5,
   B `…ISmC0`: „fable müsste aber zuerst ein vorschaubild bauen bevor wir irgendeinem design
   zustimmen“); große Features als Reihe n/m, ein Schritt je Lauf, danach „Wartet auf OK“ (M
   `schrittweise-reihen`).

## 7. Einspruchsverfahren

Wortlaut des Maintainers (Gespräch mit neon, 14.11.2026; auch in E): „wie in einer echten firma hat
der direktor ein einspruchsrecht wenn die lösungen des designers den fundamentalen grundphilosophien
von halo.spaces widersprechen“.

Verfahren (Vorgabe des Auftrags, 14.11.2026, keine Entscheidung des Maintainers):

1. Der Director prüft das Ergebnis des Designers (Bericht, Vorher/Nachher, Prüfungen) gegen die
   Grundphilosophien G1–G15 (Abschnitt 3).
2. Einspruch nur mit Zitat der verletzten Regel (Kennung und Wortlaut samt Quelle) und der Stelle im
   Ergebnis. Geschmacksfragen sind kein Einspruchsgrund (Abgrenzung in Abschnitt 3).
3. Der Designer überarbeitet **einmal**.
4. Bleibt es strittig: Eintrag auf „Wartet auf OK“ (`tests/board.sh status <id> ok`), Notiz mit
   Rückfrage an den Maintainer (beide Standpunkte, je mit Zitat der Regel, Vorschaubilder beider
   Lösungen nach Abschnitt 8), Frage im Bericht unter
   „Rückfragen an den Maintainer“ wie bei unklaren Einträgen (`tests/nachtlauf-auftrag.md` Weg f,
   Maintainer 13.11.2026: „unklare einträge sollte er lieber auf warte auf ok setzen und fragen
   hierfür in seinen morgenbericht stellen“). Nichts Strittiges wird gepusht oder veröffentlicht.

## 8. Rückfragen bei Lücken

- **Rückfragen sollen nicht entstehen** (Maintainer 14.11.2026, Abschnitt 6a): Lücken klärt der
  Director vor der Beauftragung, zuerst an der Apple-Vorlage. Ohne Apple-Vorbild entscheidet der
  Designer selbst nach diesen Vorgaben (Maintainer 14.11.2026, Abschnitt 2).
- **So bald wie möglich melden.** Wortlaut (14.11.2026, E): „wenn der direktor und/oder designer einen
  task nicht erldigen konnte weil unklarheiten entstehen müssen diese unklarheiten so bald wie möglich
  erwähnt werden. beim nachtlauf reicht der morgenbericht, untertags kann mich die session neon direkt
  kontaktieren und nachfragen“. Also beim Auftreten, nicht erst am Ende des Laufs.
- **Letzter Ausweg** (Abschnitt 2d): keine Entscheidung trotz Abwägung → Maintainer fragen, über
  Vorschaubilder wie folgt.
- **Entscheidung des Maintainers nötig → Vorschaubilder.** Wortlaut (14.11.2026, E): „wenn es
  wirklich offene fragen vom designer gibt die meine entscheidungen in bezug auf design oder grafik
  benötigen möchte ich immer anhand von vorschaubildern entscheiden, die mir der designer vorlegt.“
  Der Designer legt Varianten A/B (höchstens drei) als Bilder aus dem Testprofil an, nie mit echten
  Mails (A „Datenschutz“), hell und dunkel, bei Seitenleisten-Elementen auch schwebend; eine Zeile je
  Variante, was sich unterscheidet, und seine Empfehlung. Eintrag sofort auf „Wartet auf OK“ mit Notiz
  „Rückfrage Designer <Datum>: <Frage>, Bilder: <Pfad bzw. Link>“.
- **Weg zum Maintainer** (Beschreibung von neon, Deutung nicht des Maintainers):
  - Nachtlauf: Bilder als Dateien unter `~/halo-aufgaben/bilder/` (Name
    `<bereich>-<oberflaeche>-variante-a.png` usw., Index wie in `docs/board.md`); für das iPhone als
    private `Artifact`-Seite mit den Bildern als eigene Dateien (Bilder-Regel A „Bilder“, nie
    data:-URI). Frage im Bericht unter „Rückfragen an den Maintainer“, der Morgenbrief zeigt sie
    (höchstens 5 je Nacht). Wortlaut: „beim nachtlauf reicht der morgenbericht“ (14.11.2026, E).
  - Tagesroutine: sofort eine Meldung aufs iPhone mit Frage und Link bzw. Pfad zu den Bildern.
    Wortlaut: „bezüglich tagesroutine - wenn unklarheiten bezüglich design auftreten die ich sofort
    entscheiden muss möchte ich die nachricht aufs iphone geschickt haben“ (14.11.2026, E). Die
    Tagesroutine arbeitet inzwischen mit dem nächsten Eintrag weiter. (Ersetzt den früheren Entwurf
    „SendMessage an neon“ desselben Tages; der Wortlaut „untertags kann mich die session neon direkt
    kontaktieren“ bleibt als Weg für Sitzungen außerhalb der Tagesroutine.)
  - Heute noch nicht so gebaut: `tests/tagesroutine.sh` sammelt das Ergebnis „entscheidung“ und
    schickt erst am Tagesende eine einzige Meldung `push … tagesroutine handeln` (Zeile 754;
    `push()` in `tests/lauf-hilfen.zsh` stellt über eine kurze Haiku-Sitzung per SendMessage an
    `github.comm.routine` zu, die als „[handeln]“ aufs iPhone pusht). Umbau (nicht umgesetzt): neue
    Ergebniszeile `vorschau <id> <Pfad/Link> <Frage>` im Auftrag; das Skript ruft direkt nach dieser
    Runde `push "Designfrage: <Frage> – <Link>" tagesroutine handeln` auf und setzt den Eintrag auf
    „Wartet auf OK“, falls die Runde es nicht tat; die Tagesendmeldung zählt sie nur noch.
- Offene Design-Diskussionen erst nach Entscheidung ins Board (M `fragen-nicht-eintragen`,
  30.10.2026); Zitate des Maintainers erst nach seiner Zustimmung weitergeben (E 6.11.2026).
- Eigene Deutungen als solche kennzeichnen (A „Entscheidungen des Maintainers wörtlich“).

## 9. Entschiedene Fragen

Auftrag des Maintainers (14.11.2026, E): „deine 16 offenen fragen können sicherlich automatisch
beantwortet werden wenn man sich ansieht wie das design bei apple mail aussieht. fehlende screenshots
kann ich gerne nachliefern.“ Antworten je Frage mit Beleg; „Entscheidung“ heißt, soweit nicht als
Wortlaut des Maintainers gekennzeichnet: nach Vorlage bzw. Vorgaben entschieden (Beschreibung von
neon). Die dafür fehlenden Vorlagen hat der Maintainer am 14.11.2026 nachgeliefert (Abschnitt 9a).

- **F1 Einspruchsgründe.** Entschieden: G1–G15 sind abschließend, Erweiterung nur mit Wortlaut des
  Maintainers (Abschnitt 3, Absatz „Einspruchsgründe abschließend“).
- **F2 Favoriten.** Entschieden: Ausrichtung nach Variante A gilt (Wortlaut 11.11.2026 „bezüglich
  favoriten - option a“; Vorbild Apple Mail, V `mail-seitenleiste-ausgeklappt-dunkel.webp`). Die
  Breite folgt nicht der Zahl 240 px, sondern der Vorlage und der Bedingung, dass die Aufgabenliste
  unter Linux ESR nicht zu schmal wird (Grund der Rücknahme 32f9d08, 13.11.2026); Prüfung in
  `run_checks()`. Seit 14.11.2026 auch hell als Vorlage (`mail-hell.png`, 9a Nr. 3).
- **F3 Halo-Umfang.** Entschieden: kein Apple-Vorbild, also entscheidet der Designer nach den
  Vorgaben (Maintainer 14.11.2026: „wenn es kein vorbild von apple gibt (wie bei f3) kann der designer
  basierend auf unseren vorgaben selbst entscheiden“). Rahmen: P2, G5 (nicht wie Fokusring, ruhig),
  G9 (Suchfeld ohne Hover), G14; die Kachel F4a bleibt die Vorlage (B `…Ih2aA`). Nachtrag
  15.11.2026: Umfang vom Maintainer entschieden (Wortlaut in P2), Regel G15; Vorbild ist jetzt die
  Kachel d2h (E17, 2a).
- **F4 Knopfhöhen.** Entschieden: Stufen aus den Vorlagen messen, nicht schätzen. Toolbar nach V
  `mail-toolbar-kapsel*.webp`, `mail-toolbar-spacer.webp`, `mail-toolbar-hoehe-position.webp` (Eintrag
  B `…Iqjl4`; heute 38 px, die Messung vom 5.11. ergab ≈ 33–34 pt bei vermutlich 2×, B `…GYF4o`,
  also nachmessen); Dialoge nach V `mail-dialog-knopfleiste-*.png` (B `…GYq_c`, freigegeben 9.11.2026:
  „deinen empfehlungen folgen“, Ausgangswert 30/24). Die Form bleibt Kapsel (G9), auch wenn die
  Dialogvorlage `mail-dialog-knopfleiste-regel.png` gerundete Rechtecke zeigt (Entscheidung
  5.11.2026 geht vor).
- **F5 Strichstärke.** Entschieden aus G14 (Maintainer 14.11.2026: „der designer sollte sich um ein
  einheitliches und konsistentes design in allen spaces kümmern“): ein Symbolsatz mit derselben
  Strichstärke je Größe in allen Spaces; die Staffelung nach Größe (`WIDTHS` in `icons/make_iconvars.py`)
  bleibt, weil sie gleich große Symbole überall gleich zeichnet und kleine nicht zu dünn werden
  (Befund B `…GYrXA`, 8.11.2026, wie SF Symbols). Verbliebene Original-Symbole werden ersetzt, weil
  sie das Bild uneinheitlich machen (B `…GYrXA`).
- **Symbole, Form und Farbe:** siehe Eichfall E27 (16.11.2026): Apples Bildidee und Ruhe in eigener halo-Geometrie, nicht abpausen; gilt zusammen mit F5 (Strichstärke) und F6 (Apple zuerst).
- **F6 Apple zuerst, sonst eigene Entscheidung.** Entschieden durch den Maintainer (14.11.2026, F3
  oben): Vorlage vorhanden → wie Apple; keine Vorlage → Designer entscheidet nach den Vorgaben;
  „nichts ändern“ nur, wenn die Vorgaben selbst widersprechen (dann Vorschaubild, Abschnitt 8).
- **F7 Größe in der Anhang-Kachel.** Der Maintainer überlässt die Entscheidung dem Designer
  (14.11.2026, E): „fraglich ist nur, ob outlook als besonders schöner und moderner email client gilt.
  andere email clients welche als schöner und moderner mit besserem design gelten haben vielleicht
  keine dateigrösse. der designer soll hier entscheiden.“ Belege:
  - Apple Mail zeigt keine Größe: V `mail-anhang-kachel-download-knopf.png` (Symbol, Name fett
    zweizeilig, runder Download-Knopf) und V `mail-anhaenge-kacheln-hover.webp` (zwei Kacheln, beim
    Überfahren nur Tooltip mit vollem Dateinamen).
  - Outlook für macOS zeigt die Größe unter dem Namen („77,9 KB“) in umrandeten Kacheln mit Chevron
    (Bildschirmfoto des Maintainers, 14.11.2026, Sitzungsbild `images/8.png`, nicht im Repo).
  - Thunderbird zeigt Größe je Anhang und die Summe (Bugzilla 623346, behoben 2011,
    https://bugzilla.mozilla.org/show_bug.cgi?id=623346; gHacks, https://www.ghacks.net/?p=22968).
  - Gmail: Die Hilfe beschreibt Anhänge unten in der Nachricht, Überfahren und Download-Symbol, nennt
    keine Größe (https://support.google.com/mail/answer/30719); nicht belegt, ob sie angezeigt wird.
  - Spark und weitere: keine belegte Aussage gefunden (Websuche 14.11.2026).
  **Entscheidung des Designers** (Entwurf, Eichfall E16): keine Größe in der Kachel, wie Apple Mail;
  die Größe steht im Tooltip hinter dem vollen Dateinamen. Begründung: Apple-Vorbild (G3) und Ruhe
  (G5: eine Zeile weniger je Kachel, Name bis zwei Zeilen lesbar, was B `…IqvDo` bemängelte); die
  Angabe fällt nicht ersatzlos weg (G2). Outlook und Thunderbird zeigen sie, gelten aber nicht als
  Vorbild (G3, Maintainer zu Outlook oben).
- **F8 Radius schwebend.** Entschieden: 10 px, gemessen an der Vorlage „Dia 3/4“ (C `--mt-float-radius` in `chrome/userChrome.css`,
  Eintrag „Seitenleiste: wie Dia 3/4“, archiviert 11.11.2026, e20fb91) und vom Maintainer angenommen
  (13.11.2026).
- **F9 Seitenleiste Reihe n/5.** Entschieden für die Arbeit des Designers: Inhalt von 2/5 (Grundgerüst)
  und 3/5 (Mail) ist durch 2/3 (Lichtschein) und 3/3 (Kachel F4a) abgedeckt; 4/5 (übrige Spaces
  vereinheitlichen) bleibt als Auftrag aus G14, 5/5 als Feinschliff. Das Zusammenlegen im Board macht
  neon-board; die Einträge bleiben bis dahin auf „Wartet auf OK“.
- **F10 Popup-Radius.** Entschieden: Popover 20 px nach dem macOS-27-Kit (V
  `macos27-designkit-panels-werte.md`, C `--mt-popover-radius`); Menüs und Tooltips nach Messung an V
  `mail-kontextmenue-mailliste*.png` und `mail-toolbar-tooltip*.png`; Karten und Gruppen behalten
  12 px (`--mt-radius-popup` wird dafür passend benannt oder aufgeteilt, B `…GYq_c`).
- **F11 Modell.** Entschieden: mindestens Opus; Fable nur nach der Fable-Regel (A „Rot bleibt rot“:
  höchstens ein Fable-Agent, nur unter 50 % im 5-Stunden-Fenster; im Volldampf die Werte aus E
  13.11.2026). Gilt in Nachtlauf und Tagesroutine.
- **F12 Fehlende Vorlagen.** Kontakte und Erinnerungen-Details liegen seit 14.11.2026 vor
  (`contacts-window-*.png`, `erinnerungen-task-*.png`; B `…IZM9w` damit messbar); die übrigen
  (Toolbar-Zustände, Mail hell, Einstellungen) ebenfalls seit 14.11.2026 (9a).
- **F13 Designthema erkennen.** Entschieden: Designthema, wenn der Eintrag Aussehen oder Platzierung
  ändert (Größe, Abstand, Knopf, Symbol, Platzierung, Farbe, Schrift, Ausrichtung; Aufzählung aus dem
  Auftrag des Maintainers zur Rolle). Seit 15.11.2026 gehen **alle** Einträge zu Optik und Design an den Designer (Wortlaut in Abschnitt 2).
  Gemischte Einträge (Aussehen plus Logik): der Designer übernimmt den sichtbaren Teil, die Logik läuft
  im normalen Ablauf mit Pflichtprüfungen aus Abschnitt 11; ist das sichtbare Ergebnis der Kern, übernimmt er den ganzen Eintrag. Ebenfalls Designthema (Deutung von neon, 15.11.2026): Schritte des Programms „Aus einem
  Guss“ (Abschnitt 12), auch die Bestandsaufnahme, die nur Bilder und eine Liste erzeugt; sie ändert
  nichts am Programm und erfüllt 6a, wenn der Eintrag Ort, Ablage und Port nennt.
- **F14 Vorschaubild.** Entschieden durch den Maintainer (14.11.2026, Abschnitt 8): Vorschaubilder nur,
  wenn wirklich eine Entscheidung des Maintainers nötig ist. Ein Todo-Eintrag mit eindeutigem
  Soll-Zustand und Vorlage wird direkt umgesetzt; große Umgestaltungen bleiben Reihen n/m mit „Wartet
  auf OK“ nach jedem Schritt (M `schrittweise-reihen`).
- **F15 Vorlage selbst fotografieren.** Entschieden: ja, mit Testdaten und nur Fensterausschnitt (M
  `apple-apps-vergleich`, 26.10.2026); gilt als Vorlage, Bild mit Index nach `~/halo-aufgaben/apple/`.
  Grenze: Apple Mail ohne Konto zeigt nur den Dialog „Add Account“ (B `…GYF4o`), also Mail-Ansichten
  vom Maintainer nachliefern lassen (wie in 9a).
- **F16 Offene Einträge mit Lücken.** Entschieden: `…Iqjl4` (Toolbar) mit den Hauptfenster-Vorlagen
  aus F4 und den Zuständen `mail-toolbar-pille-hover/-active.png` (9a Nr. 1) messen; `…Ic9wY` (Sidebar-Schrift) an V `mail-seitenleiste-ausgeklappt-dunkel.webp` und
  `kalender-sidebar-minikalender-trennlinie.webp` und `contacts-window-hell/-dunkel.png` messen; `…GYrXA` nach F5;
  `…GYq_c` nach F4; `…HmgTE` nach F2.

### 9a. Nachgelieferte Apple-Screenshots (geschlossen am 14.11.2026)

Der Maintainer hat am 14.11.2026 die fehlenden Vorlagen geliefert (Wortlaut in `ENTSCHEIDUNGEN.md`:
„screenshots für 1 hab ich dir übermittelt. bei punkt 2 - bei apple mail kann man nicht mit tabulator
einen toolbar knopf auswählen, daher keine screenshots. bei punkt 3 und 4 hab ich screenshots
geschickt.“). Ablage `~/halo-aufgaben/apple/` (Index `index.md`); die Bilder zeigen echte Mails und
bleiben dort, nie im Repo. Beschreibung der Bilder von neon (Deutung nicht des Maintainers):

1. **Mail: Toolbar-Kapsel beim Überfahren und gedrückt, dunkel:** `mail-toolbar-pille-hover.png`
   (Ausschnitt: in der Gruppen-Kapsel liegt hinter dem überfahrenen Symbol ein runder, etwas hellerer
   Kreis innerhalb der Kapsel, dazu der Tooltip) und `mail-toolbar-pille-active.png` (ganzes Fenster,
   dunkel, Knopf „Antworten“ gedrückt). Maßstab für Hover und gedrückt in der Mail-Toolbar (F4, F16).
2. **Mail: Tastaturfokus auf Toolbar-Knöpfen:** keine Vorlage, weil Apple Mail ihn nicht hat (Wortlaut
   oben). **Regel** (Beschreibung von neon nach diesem Wortlaut und G2): Fokusring nur dort, wo Apple
   einen zeigt (z. B. Suchfeld beim Fokus, sichtbar in `mail-hell.png`; E4); Toolbar-Knöpfe bekommen
   keinen eigenen, auffälligen Fokusring nach Apple-Vorbild. Die Tastaturbedienung von Thunderbird
   bleibt erhalten (G2, nichts ersatzlos entfernen): was heute per Tastatur erreichbar ist, bleibt es;
   ein Einspruch nach G2 gilt, wenn eine Änderung sie bricht.
3. **Mail: Hauptfenster hell mit ausgeklappter Seitenleiste:** `mail-hell.png` (Favoriten, Konten
   Google und iCloud, „On My Mac“, Mailliste, Lesebereich, Toolbar mit Gruppen-Kapseln, Suchfeld mit
   Fokusring). Maßstab für F2 hell und die Sidebar-Schrift (F16).
4. **Mail: Einstellungen, Reiter General, hell und dunkel:** `mail-settings-allgemein.png` und
   `mail-settings-allgemein-dunkel.png` (Reiterleiste mit Symbol und Beschriftung, gewählter Reiter auf
   heller Fläche mit Akzentfarbe; Beschriftungen rechtsbündig vor Auswahlfeldern mit kleinem Radius;
   Kontrollkästchen in Akzentfarbe). Maßstab für den Einstellungen-Space (G14).

Neue Lücken meldet der Designer über den Weg in Abschnitt 8 (Vorschaubilder), nicht als Liste hier.

## 10. Eichfälle

Zehn bis fünfzehn erledigte Entscheidungen als Maßstab für künftige Urteile, dazu verworfene
Gegenbeispiele.

### Erledigt
| # | Vorher → Nachher | Begründung des Maintainers | Quelle |
|---|---|---|---|
| E1 (abgelöst durch E17, sobald d2h live ist; im Paket umgesetzt 15.11.2026) | Aktive Kachel mit Chevron (bzw. Linie 31.10.) → gefülltes Symbol, Fläche 16 %, leiser Schatten, kein Hover | „sofort erkennbar und trotzdem ruhig“; gefüllte Symbole fein gezeichnet | M `spaces-leiste-aktiv` (2.11.2026); c69d1a4, 45da339 |
| E2 | Schnellantwort unter der Mail (Vorschlag „standardmäßig aus“) → ganz entfernt samt Einstellung | Nutzen nicht belegt, schlankes Produkt | M `nur-belegte-features` (29.10.2026); 9c3e252 |
| E3 | Antwortfeld als Kapsel → Eingabefeld mit kleinem Radius und Haarlinie | Kapsel „unpassend zum übrigen Mail-Design“ (28.10.); Regel Formen | M `pillen-nur-knoepfe`; be19867; E 5.11.2026 |
| E4 | Suchfelder eckig mit Rahmen bzw. mit Hover → Kapsel ohne Rand, ohne Hover, Fokusring erst beim Klick | wie Apple | E Regeltext „Formen“ 5.11.2026; 6303d32, 81767e6 |
| E5 | Hover bis an den Kapselrand → eingerückter Kreis um den einzelnen Knopf, Trennstrich 1 × 20 px | gemessen an Vorlagen `mail-toolbar-kapsel*.webp` | B `…GYF4o`; 5c2bcf8 |
| E6 | Pillen abgeschnitten → Spacer, dann Suchfeld bis zur Lupe, dann ganze Pillen mit Chevron-Menü | „bei apple mail werden pillen bei platzmangel niemals abgeschnitten“; „zuerst sollen die freien abstände (spacer) … minimiert werden“ | E 9.11. und 11.11.2026; 2a561cf |
| E7 | Bereiche-Leiste ohne feste Breite → 89 px, Ampel links der Linie | GitHub #46; Kachelbreite enger abgelehnt: „den schönsten email client zu bauen würde diese designänderung dem widersprechen“ | 211a634 (6.11.2026); B `…ISmC0` (12.11.2026) |
| E8 | Wunsch Tab-Leiste als Option → abgelehnt, Mails im eigenen Fenster | Apple Mail hat keine Tabs | M `tab-leiste-aus` (3.11.2026, GitHub #30) |
| E9 | Ausgeblendete Menüs → Befehle ins Ordner-Kontextmenü, Menüleiste schlank, Saved Files entfällt | Kontextmenü vor Menüleiste, ans Objekt gebunden | M `kontextmenue-vor-menueleiste` (4.11.2026, GitHub #34) |
| E10 | Aufgaben: Knöpfe über der Aufgabe → oben in der Toolbar-Zeile | „die anordnung aus bild b ist die korrekte“ | E 10.11.2026; 70e6f3a |
| E11 | Anhänge als graue Leiste → ruhige Kacheln, „Save All“ bündig mit der rechten Spalte, runder Download-Knopf (Größe in der Kachel entfällt nach F7/E16, 14.11.2026) | „Variante A, so an neon“; „ich möchte den save all button bündig mit der rechten spalte …“ | E 11.11.2026; 7cb3522 (14.11.2026) |
| E12 | Hilfe-Menü → bleibt wie heute (360 pt wie Apple Mail) | „bezüglich hilfe-menü - option a“ | E 11.11.2026 |
| E13 | Seitenleiste ohne Licht → Lichtschein C geneigt, gefärbte Trennlinie, per Schalter abschaltbar | „bezüglich lichtschein würde ich der empfehlung des agenten folgen“; „mit dem schalter möchte ich die farbänderung in der sidebar an- und wieder ausschalten können“ | E 13.11.2026; 4dae841, 77d3e04 |
| E14 | Today-Pane: Symbol plus Text überlappt den Titel → Knöpfe dort immer nur als Symbol | „ja a.“ | E 14.11.2026 (GitHub #62) |
| E15 | Aufgabenordner „All“ → „Open“ | Logik vor unlogischer Apple-Benennung | M `im-zweifel-apple` (3.11.2026) |
| E16 | Anhang-Kachel mit Größe unter dem Namen → ohne Größe, Größe im Tooltip (Entscheidung des Designers, Entwurf) | Maintainer: „der designer soll hier entscheiden“; Apple Mail ohne, Outlook/Thunderbird mit Größe | F7; E 14.11.2026; umgesetzt 16.11.2026 (Tooltip „Name (Größe)“, Name 8 px neben dem Symbol) |
| E17 | Aktive Kachel F4a (Ring 40 %, Hof 9 px) → Zielbild d2h (umgesetzt 15.11.2026, live auf main seit 17.11.2026 mit dem Lichtschein; Bild-Prüfung „aktive Kachel d2h am Bild“): Fläche hell 34 % (seit E36: 54 %), dunkel 36 % links bis 44 % rechts; feine Kante rundum 1 px (hell 28 %, seit E36 50 %; dunkel 35 %), rechts 55 % (seit E36 80 %) / 60 % mit weichem Saum; hell Werte abgelöst durch E36, dunkel gilt weiter; Lichtkante oben, leiser Schatten unten; inaktive Kacheln 8 % statt 11 %; Linie geneigt in heutiger Stärke | „d2h ist jetzt zielbild.“; „bezüglich punkt 2 folge ich der empfehlung mit 8%.“ | E 14.11.2026 (`ENTSCHEIDUNGEN.md`) |
| E18 | Lichtwinkel je Kachelposition ((2,5 − Index) × 30 px) statt starrer Lichtposition; Hell und Dunkel gleiche Bauart, nur Werte getrennt abgestimmt | Designer: Licht fällt in die Seitenleiste hinein statt am Fensterrand abgeschnitten zu werden; zwei Bauarten je Modus widersprechen dem Geist von G14 | Designer 14.11.2026, vom Maintainer mit d2h übernommen |
| E19 | Halo nur an Kachel und Seitenleiste → übergeordnetes Gestaltungsmerkmal für alle Bereiche; je Dialog oder Popup nur der Hauptknopf in Systemfarbe mit Halo-Licht, gleich in allen Spaces; Space-Farbe nur an Kachel und Lichtkegel; gilt für alle Knöpfe, auch Symbolknöpfe (G15, nach Veröffentlichung des Pakets) | „die buttons und die lichtkegeln sind das übergeordnete gestaltungsmerkmal für alle anderen bereiche von halo.spaces, das betrifft dialoge, popups, buttons, etc. natürlich auch weiterhin im hinblick auf das ruhige design von apple apps (mail, calender, etc.).“; „ich folge deinen empfehlungen und möchte ein vorschaubild“ | E 15.11.2026 (Gespräch mit dem Designer) |
| E20 | (Titel- und Unterzeilen-Lage abgelöst durch E35, Rest gilt) Favoriten links eingerückt (Symbole 16 px, „Favourites“ 22 px links der Konten) → bündig in den Spalten der Konten bei unveränderter Breite 206 px; Kontonamen unter All Inboxes/All Sent dürfen mit „…“ gekürzt erscheinen (Variante A mit 240 px zurückgenommen, 32f9d08) | „anstelle dass wir die ganze logik der sidebar umbauen sollten wir den einfacheren weg gehen und den namen "local folder" optisch abkürzen falls das notwendig ist. jene user, denen der vollständige name von local folders wichtig ist, können frei die sidebar via verschiebbare trennleiste vergrössern bei bedarf.“ | E 15.11.2026 (`ENTSCHEIDUNGEN.md`) |
| E21 | Begrüßungsfenster (einmalig, nach der Installation) mit Knopfzeile wie die Dialoge (Variante A des Designers: Hauptknopf rechts) → darf von der Knopfzeile der Dialoge abweichen: breiter Hauptknopf über die ganze Breite, Nebenaktion als grauer Text darunter, wie bei Apple-Begrüßungen (Variante B); Vorschau `~/halo-aufgaben/vorschau/erststart-2026-11-16/` (b-2-hell, b-2-dunkel); Board-Eintrag JFWEI | „1. Variante B gefällt mir besser.“ (Gespräch mit dem Designer; Bestätigung als Gedächtnis-Eintrag: „ja du kannst den vorschlag ins gedächtnis eintragen“) | M 16.11.2026 (Gespräch mit dem Designer, im Protokoll des Designers gegengeprüft); Beschreibung des Designers, kein Wortlaut des Maintainers |
| E21 (Nachtrag 22.12.2026, ersetzt Variante B und B2) | Begrüßung „zu chaotisch“ → Variante D: ein Fenster 400 × 536 px (am Mac mit 32 px Titelzeile, unter Windows und Linux Inhalt 504 px), vier Seiten mit je einer Entscheidung und kleinem Bild, unten Punkte, „Continue“/„Done“ als einziger Hauptknopf, „Skip“ nur auf Seite 1, „Open Settings“ grau auf Seite 4; Auswahl als graue Gruppe mit Häkchen; Blättern 0,36 s / 28 px; eigene Seite `extension/about/welcome.html`; Zeichnung `~/halo-aufgaben/vorschau/begruessung-2026-12-22/`; Board-Eintrag JFWEI (Teile UOwdM, UOxio) | „ich möchte bitte den welcome-screen optisch anpassen. der ist mir momentan zu chaotisch“; auf die Vorschau C/D: „ja variante d gefällt mir“; „und bitte statt "plain" das wort "clean" nutzen“; zum Spruch: „ja der spruch passt“; zur Zeile Add-on: „ja“ | M 22.12.2026 (Gesprächskanal designer) |
| E22 | Gelbe Hinweisleiste „blocked remote content“ über die ganze Breite (dunkel grell #FFE900, Schließen am Rand abgeschnitten) → graue Karte wie der Hinweis über der Mailliste (10 px Rand, Radius 10, Fläche 4,5 % / 6,5 %, Text in Textfarbe, Symbol grau, „Preferences“ als graue Kapsel 24 px, Schließen rund 24 px); Menüs mit Text bei 19 oder 40 px → eine Textspalte in allen Menüs, Häkchen links davor im Rand, kein leerer Platz für Symbole (Variante A der Sammelvorschau 16.11.) | „Ja beides A“ (Antwort auf „Soll ich für die Leiste und die Menüs jeweils A an neon-board geben?“) | E 16.11.2026 (Gespräch mit dem Designer), B `…hJE-EY`; Vorschau `~/halo-aufgaben/vorschau/sammel-2026-11-16/` |
| E23 | Gewählter Chat in der Liste „Conversations“ voll blau (#007AFF) mit weißer Schrift und blauem Strich links → Auswahl wie in der Ordnerliste der Mail: grau `--mt-selected-unfocused` (#DFDFE0 / #3D3D3D auf der Seitenleiste), Schrift in Textfarbe, Symbol unverändert grau, Radius `--mt-radius-row`, mit Fokus in der Liste in der Akzentfarbe 22 % getönt wie Ordnerliste und Adressbuch [Fokus-Tönung abgelöst 22.12.2026: immer grau, Zeile „Auswahl mit Fokus“]; Thunderbirds Strich und Ränder an der Auswahl entfallen (Sammelvorschau 16.11., chat-a) | „Ja“ (Antwort auf „Soll der gewählte Chat grau werden wie in der Mail-Seitenleiste, statt voll blau?“) | E 16.11.2026 (Gespräch mit dem Designer), B `…hJE-hA`; Vorschau `~/halo-aufgaben/vorschau/sammel-2026-11-16/`; Fokus-Tönung und Wegfall des Strichs: Entscheidung des Designers nach G14 |
| E24 („…“ im Verfassen-Kopf abgelöst durch E44, weitere Kopfzeilen über das Menü View; Rest gilt) | Verfassen-Kopf mit » für weitere Kopfzeilen und × links vor der Beschriftung; Suchleiste mit × links, Pfeilen einzeln, Trefferzahl hinter den Optionen, rosa Feld bei „nicht gefunden“ → „…“ (halo-Symbol) als runder Symbolknopf 24 px (in Ruhe ohne Fläche, unter der Maus `--mt-control`); Entfernen als grauer Kreis 16 px (`--mt-text-tertiary`) mit ausgespartem halo-× rechts am Zeilenende, weiter nur unter der Maus; Suchleiste (Verfassen und Leseansicht gleich): graue Kapsel 24 px mit Lupe, Trefferzahl bzw. „nicht gefunden“ grau rechts im Feld, Pfeile als Paar in einer Kapsel mit Trennstrich, „Done“ und „Replace…“ als graue Textkapseln, „Done“ rechts außen, alle Optionen sichtbar; kein rosa Feld und kein gelbes Blinken beim ersten Gebrauch (Entscheidung des Designers nach V3); Lichtkante der Knopffamilie erst mit dem Paket (G15) | „variante a“ (Antwort auf „Welche Variante soll es werden, A oder B?“); „Beides ja“ (Antwort auf Frage 2 „Soll die Suchleiste in der Leseansicht einer Mail genauso aussehen wie die freigegebene im Verfassen-Fenster?“) | E 15.11.2026 (Gespräch mit dem Designer), B `…I-iRg`; Vorschau `~/halo-aufgaben/vorschau/symbole-verfassen-2026-11-15/`, umgesetzt 16.11.2026 (Bilder `~/halo-aufgaben/vorschau/verfassen-symbole-2026-11-16/`) |
| E25 (Höhe 26 px abgelöst durch E28) | Auswahlfelder in zwei Bauarten (Kapsel 28 px in den Einstellungen, Kapsel 26 px in den Kontoeinstellungen, HTML-Feld 29 bzw. 37 px mit Rand, „Density“ halbfett) mit Thunderbirds Pfeil nach unten; Aufklapp-Pfeile und Häkchen im Kästchen als Thunderbird-Originale (`nav-down-sm.svg`, `overrides/check.svg`) → eine Bauart für menulist und select: graues Feld `--mt-control` (Hover `--mt-control-hover`) ohne Rand, Radius 7 px (`--mt-radius-field`), 26 px (in Formularen mit höheren Feldern deren Höhe: Dialoge 28, Kontakt 34 px), Schrift 13 px normal in Textfarbe, Einzug 10 px, rechts der neue halo-Doppelpfeil `chevron-updown-14.svg` (14 px, Strich 2.3, 7 px vom Rand, 8 px nach dem Text); Knöpfe mit Menü behalten den einfachen Pfeil; Aufklapp-Pfeile als halo-Pfeil `nav-down-12.svg` (12 px, Strich 2.1, zu nach rechts gedreht); Häkchen `check-box-12.svg` (12 px, Strich 3.4, so kräftig wie bisher) weiß auf der Systemfarbe; Termin-Fenster wie Apple Kalender, Datum/Uhrzeit, Schnellfenster und Absender im Verfassen-Kopf (nur Doppelpfeil, kein Feld) ausgenommen; Lichtkante der Knopffamilie erst mit dem Paket (G15) | „a“ (Antwort auf „Welche Variante soll es für die Auswahlfelder werden, A oder B?“) | B `…I-fDI` (15.11.2026, Gespräch mit dem Designer); Vorschau `~/halo-aufgaben/vorschau/symbole-2026-11-15/`, umgesetzt 16.11.2026 (Bilder `~/halo-aufgaben/vorschau/symbole-pfeil-2026-11-16/`); Strich des Doppelpfeils und des Häkchens nach der freigegebenen Vorschau statt nach der Staffel (Befund des Designers) |
| E26 | Seltene Thunderbird-Symbole: „Anhänge anordnen“ mit kräftigen schwarzen Flächen-Pfeilen, Teilnehmer-Dialog mit Kopf-gefüllten Figuren, Reißzwecke für Raum und Kreis-Zoom, Einladung in der Mail mit gelben Figuren, grünem Plus, schwarzem Dreieck, Tabelle mit Rahmen und Doppelpunkten → halo-Pfeile grau (`--mt-text-secondary`), neu `move-first`, `move-last`, `move-together` (16 px, Strich 1.7); Teilnehmer: Person ganz gefüllt (`user-fill.svg`) = Pflicht, Linie = optional und alle Arten, blass = nimmt nicht teil, Stern = Vorsitz, Ortsnadel = Raum, Zoom − und + als runde graue Symbolknöpfe 24 px (`--mt-control`); Einladung in der Mail wie das Einladungsfenster: graue Karte Radius 12 ohne Rand, Zeilen mit Haarlinie, Beschriftungen grau rechtsbündig ohne Doppelpunkt, halo-Pfeil, Initialen im grauen Kreis 24 px, Adresse grau daneben (eigene als „You“), rechts Zusage-Stand nur bei Teilnehmern (zugesagt grüner Haken, offen graues Fragezeichen; vielleicht orange, abgesagt rot nach Apple Kalender, Entscheidung des Designers), Organisator ohne Zeichen (ORGANIZER trägt meist keinen Stand); Lichtkante der Zoom-Knöpfe erst mit dem Paket (G15) | „Ja Variante a is in Ordnung.“ (Antwort auf „Sind ‚Anhänge anordnen‘ und der Teilnehmer-Dialog so in Ordnung, und welche Variante soll es für die Einladung in der Mail werden, A oder B?“) | B `…I-pbI` (15.11.2026, Gespräch mit dem Designer); Vorschau `~/halo-aufgaben/vorschau/symbole-selten-2026-11-15/`, umgesetzt 16.11.2026 (Bilder `~/halo-aufgaben/vorschau/symbole-selten-2026-11-16/`); Zoom 24 statt 26 px der Vorschau nach der Stufe 30/24 und E22/E24 (Befund des Designers) |
| E27 | Symbole: Jedes Symbol mit einer Apple-Entsprechung bekommt Apples Bildidee und Ruhe, in eigener halo-Geometrie; keine Nachzeichnung eins zu eins (Strichstärke nach F5, runde Enden, keine Apple-Dateien). Apple ist Maßstab für Ruhe und Bedienung, nicht Vorlage zum Abpausen. Eigenständig zeigt sich halo.spaces im Licht, in der Geometrie und in den Details. Ohne Apple-Entsprechung entscheidet der Designer nach denselben Linien. Die Farbe richtet sich nach dem Ort, wie bei Apple: Symbolleisten und runde Symbolknöpfe in Textfarbe (`--mt-text`); Seitenleiste in Akzentfarbe; Symbole in Zeilen, Feldern und Hinweisen grau (`--mt-text-tertiary` bzw. `-secondary`); Zustände farbig (Stern orange, Warnung rot, Zusage grün). Gesperrt bleibt blass. Erläuterung (Deutung des Designers, kein Wortlaut des Maintainers): Von Apple übernommen werden die Bildidee (ein Antwortpfeil bleibt ein Antwortpfeil), die Ruhe (wenige Farben, Grau für Nebensächliches) und die Bedienung (wo Dinge stehen, wie sie reagieren). Eigenständig bleiben Geometrie (Rundungen passend zu Kapseln und Kacheln, eigene Strichstaffel F5, runde Enden, eigene Proportionen; verwandt, aber nicht als Kopie erkennbar), Licht (Kacheln, Lichtkegel, Logo, Hauptknopf, Leuchtring) und Details (Zustände mit halo-Licht, leere Ansichten, Begrüßung). Unverändert gelten die Aufbau-Vorgaben „exakt wie Apple Mail“ für Höhe und Position der Mail-Leiste (14.11.) und „pixelgenau“ für den Termin-Schnelldialog; sie betreffen den Aufbau, nicht das Erscheinungsbild. Maintainer 16.11.2026, 16:47 Wiener Zeit, Sitzung designer, Wortlaut: „wir müssen hier nur vorsichtig sein - wir wollen nicht apple produkte 1:1 kopieren ansonsten verlieren wir unsere selbstständigkeit als schönster und bester email-client. wir müssen unseren eigenständigen weg finden der sowohl apples ruhige designsprache nutzt aber gleichzeitig auch seinen eigenen weg findet.“ Freigabe des Vorschlags: „ja“ (16:47). Auslöser: Vergleich der Hauptsymbole 16.11.2026, gemessen Apples Symbole schwarz (0,0,0), unsere #444445, Apples Lupe grau, unsere schwarz (Board JNIy0). Maintainer 16.11.2026, Gespräch mit dem Designer: „Dann setzen wir Variante A um“ (16:26) und „ja“ (16:45) auf die Frage, ob der Grundsatz ins Gedächtnis und die Durchsicht aller Symbole als Erweiterung von GYrXA an neon und neon-board gehen soll; seine Frage davor: „wir können hier 2 wege gehen - entweder wir kopieren apple wie es auch unser grundphilosophie entspricht. oder - was ebenfalls unserer grundphilosophie entspricht - wir versuchen eine eigenständige icon-sprache für halo.spaces zu finden, welches zum schönsten und besten email-client passt und optisch umwerfend aussieht. zu welcher grundidee tendierst du?“ (Formulierung des Grundsatzes: Designer) |
| E28 | Sieben Feldhöhen (24, 26, 28, 29, 32, 34, 37 px; Einstellungen 26/29, Dialoge 28, Kontakt 34 mit 8 px Ecken), Knöpfe der Einstellungen 28 px, Doppelpunkte uneinheitlich („Location:“ mit, „Density“ ohne) → Text- und Auswahlfelder 30 px wie die Knöpfe (`--mt-field-h`), Knöpfe der Einstellungen 30 px, enge Zeilen 24 px (`--mt-field-h-small`: Bedingungen und Aktionen in Suchen, Regeln und Adressen suchen, Absender im Verfassen-Kopf), alle Felder 7 px Ecken, Suchfelder bleiben Kapseln; Beschriftungen von Feldern ohne Doppelpunkt in Fenstern, Dialogen und Einstellungen, Ausnahme Verfassen-Kopf („To:“, „Subject:“); einleitende Sätze vor einer Liste (Legenden, Beschreibungen, Kästchen oder Optionen ohne Feld dahinter) und lange Sätze (Komma oder mehr als acht Wörter) behalten ihn (Deutung des Designers) | „Beide Varianten A. Alle Empfehlungen umsetzen“ (Antwort auf „Welche Varianten sollen es werden: A und A, oder eine andere Kombination?“) | B `…I_AFI` (15.11.2026, Gespräch mit dem Designer); Vorschau `~/halo-aufgaben/vorschau/felder-2026-11-15/`, umgesetzt 17.11.2026 (Bilder `~/halo-aufgaben/bilder/felder-2026-11-17/`) |
| E29 (Pfeil nur beim Überfahren für die Ordnerpfeile in Mail und Adressbuch abgelöst durch den Nachtrag vom 29.11.2026, Rest gilt) | Gewählter Eintrag der Seitenleisten mal halbfett (Kalender, Aufgaben), mal normal (Mail, Adressbuch); Chat-Liste mit etwa 11 px und 52 px hohen Zeilen, Pfeil vor „Conversations“ immer sichtbar → in allen Seitenleisten Zeilen 13 px, die gewählte halbfett (600) auf der grauen Fläche, Abschnittstitel 11 px halbfett grau; Chat-Zeilen 32 px, Name 13 px, Pfeil nur beim Überfahren wie in der Mail (für die Ordnerpfeile in Mail und Adressbuch abgelöst, Nachtrag 29.11.2026: Hat ein Ordner Unterordner, ist der Pfeil immer leise sichtbar, für alle gleich, ohne Erkennung von Maus oder Finger; das Aussehen wechselt nicht mit der Eingabeart (G8); Grund: Fingerbedienung; Werte für Grau und Stärke folgen aus den Vorschaubildern des Designers hell/dunkel, umgesetzt in der Gruppe `…Mx6XU`; entschieden 30.11.2026 Variante A, Kanal designer: „Ich folge deinen Empfehlungen“ (Antwort auf die Vorschau mit Empfehlung A): Pfeil immer im Grau der Ungelesen-Zahlen `--mt-folder-count`, beim Überfahren keine Änderung, Form und Größe bleiben; umgesetzt 1.12.2026, auch für den Pfeil der Kalenderliste (Anwendung auf den Kalender: Deutung des Designer-Laufs); nach der Wahrnehmungsregel „Überfahren ist nie der einzige Weg“ in diesem Abschnitt. Der Chat-Pfeil vor „Conversations“ ist nicht Teil dieser Entscheidung und bleibt wie hier beschrieben; Pfeil rechts in der Titelzeile seit 6.12.2026 (Deutung des Designers: ‚überall‘ schließt den Chat ein)); ungelesene Ordner ohne Auswahl bleiben normal, gewählt auch ungelesen halbfett; Zahlen, Schlösser, „Enable“ und Pfeile bleiben; Chat-Auswahl grau nach E23 unverändert | „Variante A“ (Antwort auf die Vorschau „Schrift der Seitenleisten“, Empfehlung A: gewählter Eintrag überall halbfett) | B `…Ic9wY` (16.11.2026, Gespräch mit dem Designer); Vorschau `~/halo-aufgaben/vorschau/seitenleisten-schrift-2026-11-16/`, umgesetzt 17.11.2026 (Bilder `~/halo-aufgaben/vorschau/seitenleisten-schrift-2026-11-17/`); Anwendung auf Verteilerlisten und den gewählten ungelesenen Ordner: Deutung des Designers; Nachtrag Ordnerpfeile: B `…Mx6kY` (29.11.2026, Kanal designer): „einverstanden mit allen vorschlägen“ (Antwort auf die fünf Empfehlungen, Punkt 1: „Ordnerpfeile für alle leise immer sichtbar, nicht nur nach einer Fingerberührung; das ändert E29“) |
| E30 | Hauptsymbole: Antworten, Allen antworten, Weiterleiten als dünner Linienpfeil, Symbole der Leisten 82 % Textfarbe (#444445), Papierkorb mit zwei Strichen, Lupe schwarz mit getönter Fläche → hohle Pfeilform in halo-Geometrie (Grundriss Dreieck plus Schaft, rundum um 2,2 aufgeweitet, Kontur nach F5, Spitze, Kopfecken und Schweifende rund; Allen antworten mit zweitem Kopf nur als Kontur mit Luft; Umleiten und Antworten an Liste in derselben Bauart; Zeichnung `icons/hohlpfeil.py`), Symbole der Leisten und Symbolknöpfe in `--mt-text` (gesperrt Deckkraft 0,4), Papierkorb mit drei Strichen und höherem Korb überall (Leiste, Ordnerliste, Menüs), Lupe aller Suchfelder in `--mt-text-tertiary` ohne Fläche; Größe in der Leiste unverändert 22 px (gemessen: Pfeil 29 px hoch in 2x wie bei der Vorlage) | „Dann setzen wir Variante A um“ (16.11.2026, 16:26); „ja variante ist gut“ (16.11.2026, 17:01, auf die Probe der drei Antwortpfeile) | B `…JNIy0`; Vorschau `~/halo-aufgaben/vorschau/hauptsymbole-2026-11-17/`, umgesetzt 17.11.2026 (Bilder `~/halo-aufgaben/vorschau/hauptsymbole-umsetzung-2026-11-17/`); Größe und Deckkraft: Befund des Designers |
| E31 | Suchfelder auf Seiten 28 px (Add-ons, Gespeicherte Dateien, about:config, Filterliste, OpenPGP) bzw. 32 px („Files & Attachments“), in den Dialogen Saved Logins und Cookies weißes Feld 28 px mit Rahmen und 7 px Ecken → alle als graue Kapsel 30 px wie die Felder (E28), Lupe bleibt, kein Hover, Fokusring erst beim Fokus; die Suchfelder in den Leisten bleiben 38 px | „bezüglich sieben kleine fragen: hier folge ich alle deinen empfehlungen.“ (Antwort auf Frage 1 „Suchfelder: welche Höhe?“, Empfehlung des Designers: „In den Leisten bleibt es bei 38 px wie die Knöpfe daneben. Auf Seiten und in Dialogen werden Suchfelder graue Kapseln mit 30 px“) | B `…Jgnjk` (17.11.2026, Gespräch mit dem Designer); Vorschau `~/halo-aufgaben/vorschau/kleine-fragen-2026-11-17/`, umgesetzt 18.11.2026 (Bilder `~/halo-aufgaben/bilder/suchfelder-dialoge-2026-11-18/`); Kopfknöpfe der Add-ons und „Clear“ 30 px nach Frage 2 derselben Seite („keine eigene 28-px-Stufe“), mitgezogen, weil sie neben dem Suchfeld stehen (Befund des Designers) |
| E32 | „Save All“ der Anhänge als graue Kapsel mit Lichtkante (Textknopf der Knopf-Familie) → in Ruhe nur grauer Text „Save All ⌄“ (12 px, 400, wie die Anzahl), ohne Fläche; unter der Maus die Kapsel der Knopf-Familie mit Trennstrich, gedrückt dunkler; Lage, Höhe und Menü unverändert (Soll und Ausnahme von „alle Knöpfe plastisch“ sind Deutung des Designers) | „bezüglich save all - ich würde hier gern einen dezenten hinweis und keinen grossen button haben und folge deinen empfehlungen“ | E 18.11.2026 (Gespräch mit dem Designer), B `…Jwnm8`; umgesetzt 19.11.2026 (Bilder `~/halo-aufgaben/bilder/saveall-2026-11-19/`) |
| E33 | Gewählte Mail, Kontakt und Aufgaben-Rahmen mit Fokus in der Knopffarbe `AccentColor` (#007AFF, dunkel grell) → Auswahlfarbe des Systems `--mt-selection` (macOS `SelectedItem`, hell #0064E1, dunkel #0059D1, folgt der Akzentfarbe; Windows/Linux weiter Knopffarbe); Hauptknöpfe und Schalter behalten die Knopffarbe, ohne Fokus grau | „das sieht optisch nicht ansprechend aus. bei apple mail sieht eine ausgewählte email so aus (screenshot 2). ich würde gern halo.spaces hier anpassen.“; „die selbe farbe wird auch bei der auswahl im addressbuch und bei den rahmen eines ausgewählten tasks im tasks space benutzt. sollten wir auch angleich oder?“ | E 18.11.2026 (Gesprächskanal designer); B `…J8osE`; umgesetzt 19.11.2026 |
| E34 (Cc, Bcc und „…“ rechts in der To-Zeile sowie Lage der Symbolleiste abgelöst durch E44, Rest gilt) | Verfassen-Fenster mit Titeltext „Write: … – Thunderbird“, Kopfzeilen From oben und 26 bzw. 40 px hoch, Beschriftungen bis 8 px außer der Mitte, Haarlinie nur teils → kein Titeltext (Fenstertitel bleibt für Fensterliste und Menü „Window“), Reihenfolge To, Cc, Bcc (weitere über „…“), Subject, From als graues Auswahlfeld mit Doppelpfeil; jede Zeile 37 px mit Haarlinie ab 20 px vom Rand bis rechts, Beschriftung grau mit Doppelpunkt, Wert 6 px dahinter, beide mittig in der Zeile; Cc, Bcc und „…“ rechts in der To-Zeile; ohne Formatleiste keine zweite Linie unter From | „Empfehlung A passt.“ (auf „Kopfzeilen: A oder B?“); „beim verfassen fenster kein name des fensters mehr anzeigen“; „die formularfelder und der darin enthaltene text sind von der höhe her nicht mittig“ | E 15.11.2026 (Gespräch mit dem Designer, Vorschau „kopfzeilen“) und 19.11.2026 (Gesprächskanal designer); B `…Ia-H0`; umgesetzt 19.11.2026, am 20.11.2026 wegen roter Linux-CI auf Nebenzweig `pruef/rot-PVTI_lAHODEPpks4BoBQwzhIa-H0` |
| E35 | Favoriten ausgeklappt unruhig: sechs linke Kanten, doppeltes Ordnersymbol bei den Konten unter All Inboxes/All Sent, Titel ohne Luft darüber → Variante A ohne Linien: alle Abschnittstitel an einer Kante (x = 37) [abgelöst 6.12.2026 durch Eichfall E52: Kante x = 16, Pfeil rechts], Konten darunter nur mit Kontopunkt (x = 77) und Name (x = 92), über jedem Titel mehr Luft als darunter (Normal 38/27 px Mitte zu Mitte, Kompakt Titelzeile 20 px + 8 px), „Tags“ und übrige Ordner-Modi an derselben Kante, Abschnittstitel einklappbar wie die Konten [abgelöst 6.12.2026 durch Eichfall E52: Kante x = 16, Pfeil rechts] (Rest von E35 gilt) | „mir gefällt noch immer nicht das spacing der ordnerliste im mail space wenn die favoriten ausgeklappt sind … das sieht sehr unsymmetrisch und optisch einfach nicht gut aus gemäß unseren design richtlinien“; „ok dann setzen wir A um“; „Bezüglich 1 und 2 folge ich deiner Empfehlung“ (Tags und Ordner-Modi an der Kante, Favourites einklappbar) | E 17.11.2026 (Gespräch mit dem Designer); B `…Jd9ZM` (mit `…J8EFA` zusammengelegt, „den empfehlungen des fable agenten folgen“, 18.11.2026); GitHub #68; umgesetzt 19.11.2026 (Bilder `~/halo-aufgaben/bilder/favoriten-abstaende-2026-11-19/`) |
| E36 | Hell pastellig → Hell leuchtend (Variante C; Kachel hell seit E37 mit Verlauf, dunkel mit Hof rundum): Kachel Fläche 54 %, Kante 50 %, rechts 80 %, Saum 50 %, Hof rechts 60 %, kein weißer Glanz, Lichtkante 35 %, farbiger Hof rundum 0 0 14 px 2 px 45 %; Schein 22 %, Hauch Einstellungen 11 %, Linie 40 %; Spacefarben hell in P3; dunkel unverändert (Bild-Prüfung „aktive Kachel d2h am Bild“, „hell farbiger Hof rundum“) | „im endeffekt geht es ja nicht darum dass dunkel und hell eine 1:1 kopie voneinander im kontrast sind sondern wie die optik und die effekte fürs auge wirken“; „ja c ist gut“ | E 17.11.2026 (Gespräch mit dem Designer); B `…Ji1aI` |
| E37 | Aktive Kachel hell leuchtend, aber flach (Fläche gleichmäßig), dunkel mit Körper, aber kaum leuchtend → hell und dunkel gleich plastisch und leuchtend (Variante A): hell zusätzlich Verlauf (oben Weiß 14 % bis 45 %, unten Spacefarbe 24 %), dunkel Fläche 42 % (rechts rund 49 %), Verlauf Weiß 14 % / Schwarz 14 %, Lichtkante 28 %, farbiger Hof rundum 0 0 14 px 2 px 28 %; übrige Werte unverändert (Bild-Prüfung „aktive Kachel d2h am Bild“: Verlauf oben/unten, Hof rundum in beiden Modi) | „im dunkel modus ist der button viel weniger plastisch oder?“; „auf jeden fall wirken die buttons nicht wirklich gleich“; „Variante A bitte auf die liste“ | E 20.11.2026 (Gespräch mit dem Designer); B `…KlcoI`; Vorschau `~/halo-aufgaben/vorschau/kachel-plastisch-2026-11-20/` |
| E38 | Ungelesen-Zahl der Ordnerliste: nach Augenmaß kleiner und blasser als das Vorbild, gemessen gleich groß, aber dünner und dunkler → wie das Vorbild (Variante A): 11 px, halbfett (600), Grau hell rgba(60,60,67,0.6), dunkel rgba(235,235,245,0.4); mehr Sichtbarkeit nur über „Kontrast erhöhen“ (dann Grau der Sekundärtexte), keine Einstellung (Prüfung „Ordnerliste: Ungelesen-Zahl 11 px halbfett …“) | „folge ich Designer Empfehlungen“; „Ich folge all deinen Empfehlungen. Kommuniziere selbstständig mit anderen sessions wenn du infos benötigst“ | E 20.11.2026 (Sitzung neon; Gesprächskanal designer); B `…81_k`; GitHub #65 |
| E39 (Bilder Card/Table view entfallen mit der Tabellenansicht in Mail und Adressbuch, Maintainer 25.11.2026: „fassung 2 und auch addressbuch. ich folge hierbei deinen empfehlungen.“; Rest gilt) | Bilder der Darstellung (Card/Table view, Unthreaded/Threaded/Grouped) als Thunderbird-„pictograph“ in Kästen mit blauem Rahmen um die Wahl → kleine halo-Fenster 118×76 (Fensterknöpfe, Seitenleiste mit Ordnerzeilen, Mailliste als Karten bzw. Zeilen), Wahl als Ring in der Systemfarbe mit 2,5 px Abstand, Name darunter ohne Kasten, gewählt halbfett; dieselbe Bauart für Hell/Dunkel/Auto (gleiche Größe) und die Theme-Vorschau unter Add-ons; Einzelsymbole in Dialogen grau als halo-Symbole (Variante A; Prüfungen „Einstellungen: Bilder der Darstellung …“, „Symbole: Farbe zurücksetzen …“) | „Ja A passt“ (Antwort auf „Welche Variante soll es werden, A oder B? Und sind die einzelnen Symbole in Dialogen so in Ordnung?“; Deutung des Designers: „Ja“ für die Einzelsymbole, „A passt“ für die Variante) | E 15.11.2026 (Gespräch mit dem Designer); B `…I-wcY`; Vorschau `~/halo-aufgaben/vorschau/symbole-selten2-2026-11-15/`, umgesetzt 22.11.2026 |
| E40 | Absenderbild der Mailkarte 36 px, 5 px unter dem Kartenrand (näher am Namen, wie Apple Mail) → 44 px, genau senkrecht mittig (oben und unten gleich viel Abstand; die Verschiebung um 1 px nach oben wie beim Text war eine Deutung beim Umsetzen und wirkte auf der Auswahl zu hoch, berichtigt 1.12.2026), so hoch wie der Textblock daneben; Text 8 px weiter rechts, Punkt und Pfeile links auf der Bildmitte; Adressbuch (zwei Zeilen) bleibt 36 px; wächst mit der Schriftgröße | „ich frage mich ob es nicht besser aussehen würde wenn das kontaktbild bei der cardview ansicht bei jeder mail von der höhe her mittig positioniert werden würde … für mich hat symmetrie immer etwas schöneres“; auf die Vorschau 36 / 44 / 52 px: „ja 44 px is gut.“; zur Lage (30.11.2026): „für mein auge wirkt der kreis zu hoch, deswegen frage ich ja“, Freigabe „ja“ | B `…LvIQw` (Maintainer 25.11.2026, Gesprächskanal designer); umgesetzt 28.11.2026; B `…NAPhQ` (Maintainer 30.11.2026, Gesprächskanal designer), berichtigt 1.12.2026 |
| E41 | Toolbar-Kapseln zu nah am oberen Fensterrand (Mitte ca. 23 px, Ampel 26 px) → Toolbar-Zeile immer 52 px, Kapseln, Suchfeld, Seitenleisten-Knopf, Listenkopf und Today-Pane-Kopf senkrecht mittig auf der Linie der Ampel (26 px), in allen Spaces; Animationen unverändert. Ursache (Befund des Designers 29.11.2026): Thunderbirds Dichte „Compact“ machte die Zeile 46 px hoch, „Touch“ bzw. größere Schrift höher | „bei unseren toolbar buttons ist der abstand zum rahmen oben recht knapp (screenshot 1) - im vergleich dazu die toolbar buttons bei apple mail (screenshot 2). wäre es schwierig den abstand vom rahmen zu unseren toolbar buttons zu erhöhen wie bei apple mail? oder würde das also unsere animationen zerschiessen?“; auf den Vorschlag des Designers: „ja“ | B `…Iqjl4` (Maintainer 21.11.2026, Gesprächskanal designer); umgesetzt 29.11.2026 |
| E42 (bis 1.12.2026 doppelt als E41 vergeben, Nachtlauf hat umnummeriert) | Oberfläche unter Windows in Segoe UI, unter Linux in der Schrift des Desktops, anders als am Mac → am Mac weiter die Systemschrift, unter Windows und Linux die mitgelieferte Inter (Variable-Font, normal und kursiv) überall, wo am Mac die Systemschrift steht (Fenster, Einstellungen, Dialoge, Menüs, eigene Seiten); nicht im Mailtext beim Verfassen und nicht in der Leseansicht fremder Mails; keine Option | „ich möchte eine schriftart welche bereits in allen systemen vorinstalliert ist“; auf die Antwort, dass es keine passende vorinstallierte gibt und Inter im Add-on wie vorinstalliert wirkt: „ja ich folge deiner empfehlung“ (= Variante A: Mac Systemschrift, Windows/Linux Inter) | B `…KGRCk` (Maintainer 19.11.2026, Gesprächskanal designer); umgesetzt 30.11.2026 (Bilder `~/halo-nacht/2026-11-30-designer-PVTI_lAHODEPpks4BoBQwzhKGRCk-bilder/`) |
| E43 | Kante zwischen Mailliste und Mail im Hellen kaum sichtbar (nur Haarlinie, beide Flächen weiß) → Kanten zwischen Bereichen mit leisem Schatten des höheren Bereichs auf den tieferen: Seitenleiste auf Liste bzw. Inhalt von ganz oben bis unten (alle Spaces), Mailliste auf Mail und Kontaktliste auf Kontakt unter der Toolbar-Zeile, Today-Pane auf den Inhalt nach links; dunkel helle Innenkante statt heller Linie; Kachelspalte und Ordner (innen) ohne diesen Schatten; schwebend unverändert; Aufgabenliste neben den Details erst nach deren Umbau | „im weissen modus ist die trennlinie zwischen cardview ansicht und mail inhalt kaum sichtbar - was hälst du davon? sollten wir das nicht anpassen im hinblick auf unseren ebenen-effekt?“; „deine empfehlung b gefällt mir aber sollte diese form der trennlinien-logik dann nicht auch bei der trennlinie zur today pane kommen?“; „fassung 2 und auch addressbuch. ich folge hierbei deinen empfehlungen.“ | B `…Lt5w4` (Maintainer 25.11.2026, Gesprächskanal designer; Vorschau https://claude.ai/artifact/J74eLJ6SXTTiqpKaCwg6Pd Fassung 2); umgesetzt 1.12.2026 (Bilder `~/halo-nacht/bilder-2026-12-01-kanten/`). Nachtrag 4.12.2026: Mailliste auf Mail, Kontaktliste auf Kontakt und Today-Pane laufen bis ganz oben durch die Toolbar-Zeile, gleiche Werte wie darunter (Notiz des Designers 3.12.2026 auf derselben Karte, ersetzt Fassung 2 Punkt 4 und die Korrektur vom 2.12.; Maintainer dazu: „ja, du kannst das als notiz weitergeben“); Bilder `~/halo-nacht/bilder-2026-12-04-kanten-oben/`. Nachtrag 5.12.2026: leiser (Variante B), hell wie `2px 0 7px -2px rgba(0,0,0,.10)` (Stufen alle 2 px .050/.028/.013/.004), dunkel wie `2px 0 7px rgba(0,0,0,.35)` (.251/.175/.099/.044/.015/.004), Streifen 12 px; gemessen hell 13, dunkel 8 Stufen unter dem Grund, Reichweite etwa 8 px, Kachelspalte unverändert und leiser; Maintainer: „Gefühlt wirken die neuen schattierten trennleisten etwas schwer“, „ich glaube im hellen wirken diese schwerer“, nach der Vorschau https://claude.ai/artifact/BpFyb25LnbPRysvzfiFyVy: „Ich folge deiner Empfehlung“ (Empfehlung B; Gesprächskanal designer, Notiz auf `…Lt5w4`); umgesetzt 7.12.2026 (Bilder `~/halo-nacht/bilder-2026-12-07-kante83/`) |
| E44 | Verfassen-Fenster: Ampel ca. 11 px von oben und 13 px von links, Symbolleiste und Senden darunter in eigener Zeile (Mitte ca. 45 px), Senden-Gruppe 12 px vor dem Rand; Cc, Bcc und „…“ als Knöpfe rechts in der To-Zeile → Mac: Mitte der Ampel 26 px von oben und von links, Kapseln und Senden-Knopf mit der Mitte auf derselben Linie (26 px), Senden-Gruppe (Knopf und Pfeil „Später senden“) endet 8 px vor dem rechten Rand, Kopfzeilen rücken mit nach oben (erste Haarlinie bei 91 px, Vorlage 89,5); Windows/Linux Titelleiste vom System, Leiste unverändert. Cc immer als eigene Zeile unter To (auch leer, ohne ×), keine Knöpfe in den Kopfzeilen; Bcc, Reply-To, Newsgroup und Followup-To als Häkchen-Punkte im Menü View („Bcc Address Field“ …), eingeschaltet gemerkt für die nächsten Mails, Zeilen mit Empfängern erscheinen von selbst; Reihenfolge To, Cc, Bcc, Reply-To, Subject, From (Prüfungen „Verfassen: Ampel (Mac), Kapseln und Senden auf einer Linie …“, „Verfassen: keine Knöpfe in den Kopfzeilen …“) | „im neuen verfassen fenster ist die position der toolbar buttons und des sender buttons (screenshot 1) mit zuviel abstand zum oberen rahmen positioniert. auch die position der ampel buttons ist zu eng am rahmen platziert. bitte hier pixelgenau hier die positionierung von apple mail (screenshot 2) übernehmen.“; „zusätzlich ist bei uns cc und bcc ganz rechs auf der selben höhe wie der empfänger. hier bitte ebenfalls die formulare von apple mail übernehmen“; „bei apple mail ist das bcc feld per default ausgeblendet und kann via menü view ->  BCC Address Field eingeblendet werden. kannst du mir vorschaubild zu deinem vorschlag machen?“; auf die Vorschau A/B: „variante B“ | B `…Ia-H0` (Maintainer 21.11.2026, Gesprächskanal designer); Vorschau `~/halo-aufgaben/vorschau/verfassen-cc-2026-11-21/`; umgesetzt 2.12.2026 (Bilder `~/halo-nacht/2026-12-02-designer-PVTI_lAHODEPpks4BoBQwzhIa-H0-bilder/`); Lage der Ampel am Testfenster gemessen, Senden-Gruppe mit ⌄ ist Deutung des Designers (Berichtigung 21.11.) |
| E45 | Today-Pane-Kopf mit Titel „Today Pane“ mittig und „+“ rechts oben (unter Windows neben den Fensterknöpfen vollgeräumt), Monat über dem Mini-Kalender 13 px und damit kleiner als die Überschrift → oben nur der runde Today-Knopf links (Windows rechts die Fensterknöpfe), „Today“ (mit Sonne bzw. Wetter) mittig zwischen Mini-Kalender und Terminliste, Klick springt zu heute; „+“ fest mittig unten in eigenem Streifen, die Liste rollt darüber; Mac und Windows gleich. Monat und Jahr über jedem Mini-Kalender (Today-Pane, Kalender-Space, Termin-Dialog) so groß wie „Today“ aus einem gemeinsamen Wert (`--mt-cal-heading-size`, 15 px), grau und halbfett, Schrift wie der übrige Text; bei größerer Schrift eine Zeile (Prüfungen „Today-Pane: Kopf aufgeräumt …“, „Mini-Kalender: Monat und Jahr so groß wie „Today“ …“) | „Ich denke wir müssen hier eine Lösung finden um die kopfzeile sowohl unter macOS als auch unter windows aufzuräumen damit diese vor allem unter Windows nicht komplett vollgeräumt ist. … Auf jeden Fall sollte die today pane auf beiden os ausgewogen und symmetrisch sein, mit Ausnahme der windows buttons.“; „Variante a gefällt mir“; zum festen Platz des Plus „Ja das gefällt mir sehr gut“; zur Monatszeile „nein ich bin mit deinem vorschlag einverstanden“ | B `…JUGBo` Teil 2 (Maintainer 16.11.2026 und 1.12.2026, Gespräch mit dem Designer); Zielbild `~/halo-aufgaben/vorschau/today-pane-jugbo-2026-11-26/`, Monatszeile `~/halo-aufgaben/vorschau/today-pane-monat-2026-12-01/`; umgesetzt 2.12.2026 (Bilder `~/halo-nacht/2026-12-02-designer-PVTI_lAHODEPpks4BoBQwzhJUGBo-bilder/`) |
| E46 | Terminliste der Today-Pane oben hart an der Kartenkante abgeschnitten (Buchstaben halb), unten nur ein Verlauf zur Kartenfarbe → Glasrand oben und unten: wo die Liste weiterläuft, verschwimmt der Inhalt auf 26 px (`--mt-glass-edge`, Weichzeichner `--mt-glass-blur` 5 px) und blendet zum Grund der Karte (`--mt-window`) aus; oben nur gescrollt, unten nur, solange Termine verborgen sind; ganz oben bzw. unten nichts; keine Schattenkante, weil über der Liste nichts liegt (Wahrnehmungsregel „Tiefenordnung“, Entscheidung des Designers am Bild); kein Sprung der Zeilen (Prüfung „Today-Pane: Glasrand der Terminliste …“) | „ich möchte variante A. das soll dann aber auch für die today pane am oberen und enteren ende der liste von events genutzt werden“ | B `…LLPuE` Today-Pane-Teil (Maintainer 23.11.2026, Gespräch mit dem Designer); Vorschau `~/halo-aufgaben/vorschau/mail-leiste-uebergang-2026-11-23/`; umgesetzt 2.12.2026 (Bilder `~/halo-nacht/2026-12-02-designer-PVTI_lAHODEPpks4BoBQwzhLLPuE-bilder/`); übriger Teil (Mail, Karten, Kalender) offen. Nachtrag 22.12.2026: die Karte liegt links und rechts bündig am Rahmen (kein Außenabstand, seitlich keine Rundung und keine Haarlinie; oben und unten 8 px, Text an derselben Stelle), weil Bereichskante und Kartenrand 8 px nebeneinander wie ein Doppelstrich wirkten; Maintainer: „ja am rahmen passt“ (Vorschau https://claude.ai/artifact/J8Xz28rMe1oCRcL3EThVvN, Variante „Am Rahmen“) |
| E47 | Seitenleiste grau (#F2F2F4 / #282828), Lichtkegel im Hellen trüb (Blau auf Grau dunkler als der Grund, wirkt wie farbiger Schatten); Kachelspalte im selben Grau wie die Ordner → Grund fast weiß #F9F9FA / #232323 (Variante C), Lichtkegel 18 % / 18 %, Linie 38 % / 29 %; Kachelspalte eine Stufe höher (Variante B): eigener Grund #FFFFFF / #2A2A2A und leiser Schatten nach rechts auf die Ordner, dunkel mit heller Innenkante; Linie und Kegel unverändert über die Kante; eingeblendet und schwebend gleich. Dunkler Schatten mit 25 % statt der gezeichneten 45 %, damit innen leiser als außen bleibt (Deutung des Designer-Laufs 2.12.2026 nach der Wahrnehmungsregel vom 25.11.2026) | „ich bin mir jetzt aber nicht mehr sicher ob die graue hintergrundfarbe bei den postfächern wirklich so gut mit den farben zusammenpasst. im dunklen modus ist das kein problem, aber im hellen modus sind die lichtkegeln auf grauem hintergrund sub-optimal.“; „ja c ist am besten“; zur Kachelspalte: „könnte man eigentlich den bereich/die eben links mit den kacheln optisch "höher" zeichnen als den bereich rechts davon mit den foldern?“, auf die Empfehlung B: „ja“ | B `…LKT5s` (Maintainer 23.11.2026, Gespräch mit dem Designer); Vorschau `~/halo-aufgaben/vorschau/seitenleiste-grund-2026-11-23/`, `~/halo-aufgaben/vorschau/kachelspalte-hoeher-2026-11-23/`; umgesetzt 2.12.2026 |
| E48 | Aktive Kachel sehr plastisch, inaktive ganz flach (flach heißt in der Knopfsprache „gesperrt“, die Kacheln sind aber anklickbar); der Hof der aktiven Kachel wurde unten von der Kachel darunter überdeckt → inaktive Kacheln leise plastisch (Lichtkante, feine Kante, Kontaktschatten; Tönung 8 % unverändert), aktive Kachel unverändert und über den Nachbarn, Hof oben und unten gleich (Variante A); eingeblendet und schwebend gleich (Prüfungen „Bereichsleiste: aktiver Bereich …“, „Seitenleiste: aktive Kachel d2h am Bild …“) | „aktuell ist die aktive kachel sehr plastisch und die inaktiven total flach. sieht das nicht inkonsistent aus?“; „aber der lichtschein von der aktiven kachel reicht doch bei leicht plastischen inaktiven kacheln in deren element hinein oder nicht? mach ein vorschaubild“; „ja variante a passt“ | B `…LK9Sc` (Maintainer 23.11.2026, Gespräch mit dem Designer); Vorschau `~/halo-aufgaben/vorschau/kacheln-inaktiv-2026-11-23/`; umgesetzt 2.12.2026 (Bilder `~/halo-nacht/2026-12-02-designer-PVTI_lAHODEPpks4BoBQwzhLK9Sc-bilder/`) |
| E49 | Aufgeklappte Unterhaltung in der Mailliste: Thread-Knopf als graue Kapsel vor dem Betreff (Betreff nicht bündig), Antworten als volle Karten mit Betreff und 44-px-Bild, 16 px eingerückt, mit Thunderbirds gepunkteter lila Linie → Variante A2: erste Karte mit Betreff bündig, rechts unter dem Datum Zahl der Mails und Pfeil im Kreis (zu nach rechts, offen nach unten; Akzentfarbe, auf der Auswahl weiß); Antworten in Kartenhöhe ohne Betreff, bis zu zwei Zeilen Vorschau, Bild 36 px auf der Mitte des 44-px-Bilds, ohne Einzug und Linie, älteste oben wie Thunderbird, erste Mail nicht doppelt; gemeinsame Fläche 6 % / 14 % Akzent bei gewählter Unterhaltung, sonst grau (--mt-control), unten 10 px gerundet, Haarlinie nur zwischen den Antworten; Pfeiltasten klappen wie bisher (Prüfung „Mailliste: aufgeklappte Unterhaltung …“). Schmale Zeilen (48 px) und neueste oben bleiben einem späteren Umbau der Mailliste vorbehalten | „ist das ein korrektes design für emails in einer konversation?“; „deine empfehlung passt“ (Variante A); nach der Rückfrage zu A2: „ich folge deiner empfehlung nachdem neon geantwortet hat“ (Wortlaut laut designer) | B `…ND5bI` (Maintainer 30.11. und 1.12.2026, Gesprächskanal designer; Entscheidung director 1.12.2026 abends); Vorschau `~/halo-aufgaben/vorschau/unterhaltung-machbar-2026-12-01/`; umgesetzt 2.12.2026 (Bilder `~/halo-nacht/2026-12-02-designer-PVTI_lAHODEPpks4BoBQwzhND5bI-bilder/`) |
| E50 | Kapseln dunkel fast flach und dunkler als die Umgebung, Kontaktbilder gewölbt (Licht oben, dunkle Unterkante, weicher Schatten); Kapseln und Bilder zwei Sprachen von „plastisch“, hell und dunkel unterschiedlich plastisch, Schatten der Bilder dunkel viel kräftiger (auch auf der blauen Auswahl) → Variante C: Kapseln und Kontaktbilder in der Bauart der aktiven Kachel (Verlauf hell oben → satter unten, Lichtkante oben, feine Kante rundum in der eigenen Farbe, leiser Schatten, kein Leuchthof); Bildkörper in beiden Modi gleich (#A4B4DB), keine dunkle Unterkante; Schatten nach dem Untergrund, nicht nach dem Modus (weiß, dunkelgrau, blaue Auswahl in beiden Modi gleich, `--mt-av-shadow-sel`); dunkle Kapseln mit Tiefe aus Licht statt aus Schwarz | Orientierung an halos eigenen farbigen Kacheln statt Apple nachzubauen (Vorschlag des Maintainers im Gespräch, Wortlaut laut designer nicht überliefert); „ja deine variante c ist gut“ | B `…Nhuro` (Maintainer 1.12.2026, Kanal designer); Vorschau `~/halo-aufgaben/vorschau/profilbilder-a-2026-12-01/` (c2-hell.png, c2-dunkel.png); umgesetzt 2.12.2026 (Bilder `~/halo-nacht/2026-12-02-designer-PVTI_lAHODEPpks4BoBQwzhNhuro-bilder/`) |
| E51 | Inaktive Kacheln hell pastellig mit grauem Rahmen, wirken nicht wie aus derselben Familie wie die plastische, leuchtende aktive Kachel → neutral, Farbe nur im Symbol (G), hell und dunkel gemessen gleich.; danach revidiert: G verliert die Farbe in der Kachelspalte → H8, weiche Neonröhre nur nach innen, Fläche leer (6.12.2026) | „mir fällt übrigens auf dass die aktive kachel im vergleich zu einer inaktiven kachel optisch nicht das selbe design trägt. die inaktive kachel mit der pastellfarbe und einem sehr flachen aber dennoch leicht plastischem design passt nicht zur plastischen aktiven kachel im neon-look.“; „es ist vor allem der graue rahmen der passiven kacheln im hellen bereich der negativ und die pastellfarbe, die negativ auffällt“; „ich möchte natürlich dass dunkel/hell ähnliches design haben“; „ok dann variante g. bitte stell sicher, dass die optik in dunkel und hell ähnlich fürs auge ist, unabhängig von den werten“; „ja k5 ist gut“; „ich glaube ich muss meine entscheidung revidieren. bei variante g mit der grauen fläche bei kacheln verlieren wir durch die grauen flächen das element farbe im bereich der kacheln variante h behält die hellere fläche und sieht dadurch farbenfroher aus.“; „aktive kachel strahlt nach aussen, inaktive leicht nach innen“; „aktiv und inaktiv müssen kontraste bilden“; „je weicher die röhre, desto farbiger wird die innenfläche der inaktiven kacheln. das ist dann problematisch weil der kontrast zur aktiven kachel sinkt.“; „ja deine empfehlung ist gut“ | Maintainer 6.12.2026, Gesprächskanal designer; Vorschau https://claude.ai/artifact/7zoMwk7fBDn9syNFR8xFKT (K5); B `…O6yfU`; Vorschau https://claude.ai/artifact/93zzta4QDGDNa5sT8d91Rh (Fassung 5 und 6) |
| E52 | Abschnittstitel je Bereich woanders (Mail „Favourites“ ~35 px mit Pfeil links, Adressbuch ~38,5 px ohne Pfeil, Kalender 16 px mit Pfeil rechts; gemessen am Bild des Maintainers) → alle Abschnittstitel in allen Seitenleisten an einer Kante x = 16 in jeder Dichte; Kontotitel Punkt 16, Name 31; Pfeil zum Einklappen eines Abschnitts überall rechts in der Titelzeile (16 px vom rechten Rand), immer leise sichtbar im Zählergrau; Ordnerpfeile der Mail bleiben links (29–41); hell/dunkel, eingeblendet/schwebend gleich. | „variante a find ich gut.“ (Antwort auf die Vorschau „Seitenleisten: Überschriften vereinheitlichen“, Fassung 1, Variante A Empfehlung, C nur Adressbuch berichtigt) | E 6.12.2026 (Gesprächskanal designer); B `…IaEAU` (Notiz) |
| E53 | Kapseln aus Einzelstücken gebaut, Werte von C dafür umgerechnet: Schatten je Stück mit Lücken an jedem Stoß, feine Kante nur an den Enden, hell oben unsichtbar (Lichtlinie über der Kante) → Kapseln C „Neu 2“ als ein Stück: Fläche, Kante und Schatten einmal über die ganze Kapsel, Werte der Zeichnung ohne Umrechnung, hell die feine Kante zuoberst (oben sichtbar), dunkel C unverändert; Schatten läuft unter den Stößen durch; gilt für alle Knöpfe derselben Bauart (Mail-Symbolleiste und Verfassen gebaut 9.12.2026, übrige Kapseln folgen) | „variante neu 2 bitte inklusive dem durchgehendem schatten bei allen kapseln. das neue design gilt nicht nur für die toolbar buttons sondern für alle buttons in dem selben design.“; zur Verfassen-Leiste auf „Soll ich die Verfassen-Leiste als Nachtrag an I6FHI hängen?“: „ja“ | E 8.12.2026 (Gesprächskanal designer); B `…I6FHI` (Notiz 2, Nachtrag 3) |
| E54 | Eingeschaltete Knöpfe im Verfassen-Fenster getönt („Aa“ graue Platte, Verschlüsseln/Signieren Akzent-Tönung), Vorschlag eingedrückt (B2) → wie Apple ohne Ein-Zustand: „Aa“ und Signieren sehen ein und aus gleich aus, nur das Schloss wechselt die Form (offen/zu) in der normalen Symbolfarbe, ohne Blau, Schein oder Eindrücken; B2 entfällt ganz | „bei apple mail haben die buttons im verfassen fenster tatsächlich optisch keinen inaktiven zustand. man kann die buttons klicken und sie blenden etwas ein bzw. wieder aus - aber optisch ändert sich rein gar nichts.“; „ich möchte tatsächlich nur beim schloss ein aktiv/inaktiv icon. ein offenes schloss und ein geschlossenes schloss. beides soll die selbe farbe haben und das aktive nicht blau leuchten wie in deinem vorschlag.“; zu B2: „ja“ | E 8.12.2026 (Gesprächskanal designer); B `…I6FHI` (Notiz 4, 5) |
| E55 | Hauptfenster unter Windows: ≡ rechts vor den Fensterknöpfen öffnet Thunderbirds App-Menü (Inhalt teils doppelt zu Menüleiste und Einstellungen), Kacheln ganz oben → ≡ links oben an der Stelle der Ampel, 40 px rund in der Bauart des Seitenleisten-Knopfs, Mitte 44 px vom linken Rand (mittig über den Kacheln) und auf der Linie des Seitenleisten-Knopfs; die Kacheln lassen oben denselben Streifen frei wie am Mac; ein Klick blendet nur die Menüleiste ein und aus wie Alt bzw. „Menu Bar“ (gemerkt), eingeschaltet Symbol in der Systemfarbe; steht fest beim Aus- und Einblenden der Seitenleiste und über der schwebenden Leiste; macOS unverändert; neu File › Open (gespeicherte Mail, Kalenderdatei) auf allen Systemen, damit nichts aus dem App-Menü entfällt (Prüfung „Windows/Linux: ≡ links oben …“) | „wäre es nicht sinnvoller, wenn dieser button stattdessen die selbe funktion wie die alt-taste hast und das menü am oberen rand ein- und ausblenden würde? … voraussetzung ist, dass alle in diesem menü enthaltenen punkt entweder über die menüs am oberend rand oder in der settings-kachel aufrufbar sind“; „wäre es denn nicht optisch viel besser wenn der burger button ganz link wäre? die toolbar icons sehen von der anordnung einfach besser aus“; „auf deinem vorschaubild wirkt der burger button nicht exakt mittig über der darunter liegenden mail kachel“; „gut fassung 5 passt“ | B `…RxQVM` (Maintainer 17.12.2026, Gesprächskanal designer; Zeichnung `~/halo-designer/entwurf-verfassen-windows/`, Fassung 5); umgesetzt 18.12.2026 auf `paket/windows-fassung5` (Bilder `~/halo-nacht/2026-12-18-designer-PVTI_lAHODEPpks4BoBQwzhRxQVM-bilder/`); „Open“ als Untermenü ohne Auslassungspunkte statt „Open…“ ist Deutung des Designers |
| E56 | Sechs Kacheln, Lichtschiene, Lichtkegel → durchgehende Glasröhre (entschieden 22.12.2026, noch nicht gebaut (UDeEA)): Röhre 48 px, aktiver Kreis 38 px mit Ring hell 2 px, dunkel 1,5 px, Licht bleibt im Glas, Ordnerliste ohne Farbe, Farben je Bereich einzeln abgestimmt. Nachtrag 23.12.2026 (Fassung 23): Licht nur noch kurzer, kreisrunder Schein bis 36 px von der Kreismitte (langer Schein, 86 %-Ebene und 20 %-Form entfallen, neue Stärken); alle Symbole aktiv wie passiv hell Umriss, dunkel gefüllt, aktiv zeigen nur Kreis und Licht; Bewegung beim Wechsel (zurück auf einen Punkt, Linie, Wachsen; 0,685 s zum Nachbarn, je weiterem Bereich 0,025 s mehr; UD8pw) ersetzt den Lichttropfen | Entscheidung im Gesprächskanal designer, sinngemäß (kein Wortlaut, glasroehre.md Abschnitt A); Auftrag des Maintainers 22.12.2026, direkt in neon: „Ändere die Designvorgaben auf die Glasröhre laut /Users/neosky.cat/halo-designer/soll-2026-12-22/glasroehre.md: Sie ersetzt die sechs Kacheln, die Lichtschiene und den Lichtkegel.“ Nachtrag: Maintainer 23.12.2026, direkt in neon: „Übernimm die drei Punkte aus /Users/neosky.cat/halo-designer/soll-2026-12-23/glasroehre-regel.md in die Designvorgaben.“ (Entscheidung im Gespräch mit dem designer, in neon bestätigt) | `~/halo-designer/soll-2026-12-22/glasroehre.md`; `~/halo-designer/soll-2026-12-23/glasroehre-regel.md`, `UDeEA-aenderung.md`; Abschnitt 4 „Glasröhre“ |

### Wahrnehmungsregeln aus Entscheidungen (vom Designer fortzuschreiben, Abschnitt 6b Schritt 8)
- Eine je Bereich wechselnde Knopffarbe lässt Bereiche wie getrennte Apps wirken (G14); Bereichsfarbe nur dort, wo der Bereich eindeutig ist (Kachel, Lichtkegel; Beispiele gelten für die alte Form, ersetzt 22.12.2026 durch die Glasröhre). (15.11.2026, Hauptknopf; Antwort des Maintainers auf Frage 2: „ja“)
- Ein gedrückter farbiger Hauptknopf wird tiefer und dunkler, nie heller oder blasser; blass liest sich als aus oder gesperrt. (15.11.2026, Hauptknopf; Antwort des Maintainers auf Frage 2: „ja“; am 22.12.2026 auf farbige Hauptknöpfe eingegrenzt, neutrale Kapseln siehe unten)
- Eine einseitig helle Kante liest das Auge als Lichtkante einer Fase: das Objekt wirkt gekippt oder angehoben. Ein Helligkeitsgefälle quer über eine Fläche ist ein starkes Signal für eine geneigte Fläche (14.11.2026, Kachel d2b; Lösung d2h: gleichmäßige Fläche, rundum feine Kante, rechts nur weich betont).
- Gleich starke, kräftige farbige Kontur rundum wirkt wie ein Rahmen oder Fokusring und ist verworfen (V2); die Lichtrichtung geht verloren.
- Hell und Dunkel nutzen dieselbe Bauart; nur Werte dürfen sich unterscheiden (Querverlauf, Kantenstärke), damit die Wirkung gleich ist (G11, G14). Wenn die Neigung hell stärker wirkt als dunkel, liegt es an der Umgebung der blassen Fläche, nicht an stärkerem Verlauf. Seit 17.11.2026 erweitert durch die folgende Regel: Außer Werten dürfen sich auch Farben und Schein unterscheiden (Deutung des Designers).
- Hell und Dunkel sollen für das Auge gleich wirken; die Mittel dürfen sich dafür unterscheiden (Werte, Farben, Schein). (17.11.2026, Kachel und Lichtschein im Hellen, Variante C, Ji1aI. Wortlaut des Maintainers: „naja im endeffekt geht es ja nicht darum dass dunkel und hell eine 1:1 kopie voneinander im kontrast sind sondern wie die optik und die effekte fürs auge wirken“. Den Satz hat der Designer formuliert, der Maintainer hat ihn am 17.11.2026 bestätigt: „Nur ersten Satz“. Ein zweiter Satz „Die Form (erhaben oder eingelassen) bleibt in beiden Modi gleich“ wurde nicht aufgenommen; ob die Kachel im Hellen eingedrückt sein darf, bleibt offen.)
- (gilt für die alte Form, ersetzt 22.12.2026) Schalter „Lichtschein“ aus heißt: auch die Farbwirkung der Trennlinie aus (Maintainer 14.11.2026); geprüft in allen Spaces, eingeblendet und schwebend (15.11.2026).
- Bündige Spalten gehen vor ungekürzten Namen: Lieber ein Name mit „…“ als eine Spalte, die aus der Flucht springt, oder eine breitere Standardbreite, die allen Bereichen Platz nimmt; wer den ganzen Namen braucht, zieht die Seitenleiste breiter (Deutung des Designers aus E20, 15.11.2026).
- Popup-Rundung je nach Art: Menüs, Auswahllisten und Tooltips 12 px (`--mt-radius-popup`); Popover mit eigenem Inhalt, z. B. Termin-Schnellfenster und „Anhänge anordnen“, 20 px (`--mt-popover-radius`, macOS 27); Datumswahl (Mini-Kalender am Feld) 6 px wie Apple (Vorlage apple/kalender-termin-datum-minikalender.png). Anlass: Die Bestandsaufnahme vom 15.11. meldete 6 px und 20 px als Abweichung von 12 px; beide stimmen mit Vorlage bzw. Maß überein (Fehlalarm des Rundgangs). Abweichungen vom häufigsten Wert sind nicht automatisch Fehler: erst die Art des Elements bestimmen, dann gegen den passenden Wert prüfen. Die Rundgang-Messung (Ausreißer „Popup-Radius“) muss künftig nach Art unterscheiden. (15.11.2026; Frage des Designers: „Soll ich als Lehre ins Gedächtnis des Designers eintragen lassen, dass der Rundgang Popups je nach Art misst und nicht alles an 12 px? Meine Empfehlung: ja.“, nachgefragt mit der ausformulierten Regel; Antwort des Maintainers: „ja“; Befund des Designers)
- Ein Hinweis ist keine Warnung: Hinweise (z. B. entfernte Inhalte blockiert) als leise graue Karte; Warnfarbe nur, wo der Nutzer handeln muss oder Gefahr droht (Junk, Betrug), damit Gelb seine Bedeutung behält (Deutung des Designers aus E22, 16.11.2026; Junk- und Betrugsleiste darum weiter gelb).
- Vor einer Regel „die meisten Menüs …“ alle Menüs messen: Die Bestandsaufnahme vom 15.11. nannte 19 px als häufigsten Texteinzug; gemessen am 16.11. (Rundgang, 31 Menüs) hielten 27 eine leere Symbolspalte (Text bei 37 px statt 15 px, gemessen ab Popup-Rand; frei waren nur Menüs mit Klasse `no-icon-menupopup`) – die Freigabe „eine Textspalte“ betraf darum fast alle Menüs (Befund des Designers, 16.11.2026).
- Gleiche Elemente, gleiche Zustände: Wird eine Auswahl „wie in der Mail-Seitenleiste“ übernommen, dann mit allen Zuständen (mit und ohne Fokus grau, seit 22.12.2026) und ohne Thunderbirds zusätzliche Marken (Strich links, Ränder), sonst bleibt der Bereich doch anders. Beim Chat liegt der Fokus nach dem Klick im Eingabefeld, sichtbar ist also meist das Grau (Deutung und Befund des Designers aus E23, 16.11.2026).
- Ein Zeichen, eine Bedeutung: Ein Symbol, das in halo schon etwas anderes bedeutet (» = ausgeblendete Knöpfe der Werkzeugleiste, G10), wird nicht für eine zweite Sache benutzt; für „mehr“ steht überall „…“ (Deutung des Designers aus E24, 16.11.2026).
- Blinken ist Auffordern: Ein Feld, das von selbst gelb blinkt (Thunderbirds Hinweis beim ersten Gebrauch der Suchleiste), wirkt wie der verworfene Leuchtstreifen (V3, „zu sehr nach hier musste du hinklicken“) und bleibt aus; Zustände zeigt ein leiser grauer Text im Feld (Deutung des Designers aus E24, 16.11.2026).
- Zwei Pfeile, zwei Bedeutungen: Doppelpfeil (oben und unten) heißt „Wert wählen“, einfacher Pfeil nach unten „Menü mit Befehlen“; ein Auswahlfeld bekommt darum nie den einfachen Pfeil, ein Knopf mit Menü nie den Doppelpfeil (Beschreibung des Designers im Eintrag `…I-fDI`, mit Variante A freigegeben 15.11.2026).
- Ein Häkchen im Kästchen ist eine Marke, kein Liniensymbol: Es darf kräftiger sein als die Staffel für 12 px (Strich 3.4 statt 2.1), damit es auf der Systemfarbe so deutlich bleibt wie bisher; der Doppelpfeil folgt der freigegebenen Vorschau (2.3 bei 14 px). Grundsatz: Ist ein Strich in einer freigegebenen Vorschau gezeigt, gilt dieser Wert vor der Staffel (Befund des Designers, 16.11.2026).
- Ein Zeichen nur, wo es etwas weiß: Der Zusage-Stand erscheint nur bei Personen, deren Stand die Einladung trägt (Teilnehmer); der Organisator bekommt kein Zeichen, weil Thunderbird ihn ohne Angabe als „offen“ führt und ein Fragezeichen dort falsch wäre. Rolle und Stand bleiben im Tooltip der Zeile (G2) (Befund des Designers aus E26, 16.11.2026).
- Original-Symbole, die Thunderbird als `<img src>` setzt (Aufklapp-Pfeile, Anhänge im Verfassen, Aufgabenfilter, Sortierpfeile), lassen sich mit `content: url(resource://mailcards/…)` ersetzen; `resource:`-Grafiken laden auch in Dialogen, deren CSP nur `chrome:` erlaubt (Standardprogramm, Editor-Dialoge), `data:` dort nicht. Der Rundgang (`tests/tour-messung.js`) liest bei `<img>` darum zuerst `content` (Befund des Designers, 16.11.2026).
- Eine Vorschau aus einem temporären Stilblatt lässt sich 1:1 übernehmen, wenn die Werte als `--mt-`-Variablen mit Hell- und Dunkelwert eingesetzt werden; Abgleich am Pixel gegen die Vorschau-Rohbilder (Abweichung ≤ 5 Stufen nur durch Rundung 1x/2x) belegt die Übernahme (15.11.2026, d2h).
- Eine Auswahlliste unter einem Feld ist mindestens so breit wie das Feld in voller Breite, nicht wie das gerade geschrumpfte Feld: Die Chat-Suche (Feld bei wenig Platz 119 px) zeigte ihre Vorschläge 119 px breit, der Eintrag „Messages mentioning: …“ war abgeschnitten. Jetzt 333 px wie das Suchfeld in voller Breite, bündig mit dem Feldende am Rand der Leiste, aber nie über den Fensterrand hinaus (höchstens bis 8 px davor): Unter Windows ist das Feld auch bei breitem Fenster nur 113 px, die Liste reicht dort links über das Feld hinaus, bleibt aber im Fenster (erster Versuch 8229c2f zurückgenommen, 18.11.2026). Thunderbird setzt die Breite der Liste über `--panel-width` (inline) auf die Feldbreite; nur `width` am Panel reicht nicht, die Liste darin bleibt schmal (Befund des Designers, 17.11.2026, Eintrag `…JHMdQ`).
- Ein Doppelpunkt kündigt etwas an, das folgt: vor einer Liste (Kästchen, Optionen) bleibt er, vor einem einzelnen Feld ist der Text eine Beschriftung und steht ohne. Ob Text und Feld zusammengehören, zeigt der Aufbau (control/for, aria-labelledby, Feld direkt dahinter), nicht der Wortlaut (Befund des Designers aus E28, 17.11.2026).
- Zwei Pfeile, die sich waagrecht zur Mitte zeigen (> <), liest das Auge bei 16 px als Kreuz, also wie Junk oder Schließen; „zusammenrücken“ in einem kleinen Symbol darum senkrecht, flach und mit sichtbarer Luft zwischen den Spitzen (Komprimieren in „Symbolleiste anpassen“: Ordner mit ⌄ über ⌃). Ein Symbol in „Symbolleiste anpassen“ zeigt dasselbe Bild wie der Knopf in der Leiste, sonst sucht man den Knopf vergeblich (Abrufen Briefumschlag, Verschieben Ordner, Markieren Stern) (Befund des Designers am Bildvergleich, 17.11.2026, Eintrag `…GYrXA`, Teil „Symbolleiste anpassen“).
- Halbtransparente Flächen misst man als Deckkraft über dem Grund (Projektion von Pixel minus Grund auf Farbe minus Grund), nicht als Farbabstand: so sind Werte wie 34 % oder 8 % direkt prüfbar, auch unter Linux und dunkel (15.11.2026).
- Blass heißt nicht falsch gefärbt: Vor einer Farbänderung prüfen, ob das Fenster beim Bild aktiv war (`:-moz-window-inactive`, Symbole auf 50 %) und ob die Knöpfe gesperrt sind (Deckkraft 0,4 bis 0,5). Ein Testprofil ohne Identität sperrt Antworten, Weiterleiten und Archivieren überall; Bilder von Mail-Knöpfen darum mit Identität und im aktiven Fenster aufnehmen. Was im inaktiven Fenster abblasst, blasst einheitlich ab, auch ein Knopf, den Thunderbird nicht selbst abblasst (Stern im eigenen Fenster). (17.11.2026, Prüfauftrag „Mail im eigenen Fenster: Knöpfe im Mailkopf sehr blass“, Befund des Designers)
- Der Zustand eines Kapselknopfs zeigt sich am Kreis: unter der Maus ein heller Kreis mit Lichtkante. Ausnahme Drücken: Die ganze neutrale Kapsel wird heller (im Hellen weiß), wächst je Seite 1 px und blendet nach dem Loslassen weich zurück. Sonst bleibt die Kapsel plastisch und ruhig, gesperrt wird sie flach, damit „aus“ nicht plastisch-bereit wirkt. (Designer, 18.11.2026; vom Maintainer bestätigt 18.11.2026: „Ich folge deiner Empfehlung“; Drücken geändert 22.12.2026 nach zwei Bildschirmvideos des Maintainers von Apple Mail, Maintainer: „ja passt“; Vorschau klick-kapseln-2026-12-22, Fassung 1)
- Was halo zeichnet, sieht auf Mac und Windows gleich aus: gleiche Maße, gleiche Bewegungen. Wo ein System an einer Stelle etwas Eigenes hat (zum Beispiel die Fensterknöpfe rechts oben unter Windows), weicht halo nur aus und baut nichts anders. Fensterrahmen, Menüleiste und Dateiauswahl zeigt jedes System so, wie man es von ihm kennt. (17.11.2026. Anlass: Windows-Titelleiste, JUGBo; der halo-Ring an der Ampel-Stelle weicht nur aus. Den Wortlaut hat der Designer formuliert. Zustimmung des Maintainers zu den Fragen „gleiche Maße auf Mac und Windows“ und „was halo zeichnet, überall gleich; Systemteile wie das System“: „1. ja gleiche maße auf mac und windows 2. ja einverstanden“. Zum Wortlaut: „du hast mein ok zum wortlauf der regel.“ Linux ist nicht genannt und gilt damit nicht als entschieden.)
- Zahlen und Nebenangaben in Listen (zum Beispiel die Zahl für Ungelesenes) übernehmen Gewicht und Grau der Vorlage, auch wenn die Vorlage blasser ist als unser Sekundärgrau; mehr Sichtbarkeit gibt es nur über „Kontrast erhöhen“, nicht über ein kräftigeres Grau. Anlass: Ordnerliste, Ungelesen-Zahl (GitHub #65, PVTI_lAHODEPpks4BoBQwzhI81_k, Variante A, 20.11.2026); Herkunft: „Vorschlag Abschnitt 10“ im Nachtbericht 2026-11-20; freigegeben: Maintainer 20.11.2026, Gesprächskanal designer, Wortlaut: „Ich folge all deinen Empfehlungen. Kommuniziere selbstständig mit anderen sessions wenn du infos benötigst“, Antwort auf die Vorschläge des Designers (Punkt 2 und 3).
- Im Dunkeln entsteht Tiefe über Licht und einen sichtbaren Verlauf, nicht über mehr Schwarz: Ein schwarzer Schatten auf dunkler Fläche ist unsichtbar, die Fläche wirkt dann wie eine flache, ausgestanzte Platte. Eine eingedrückte Fläche bleibt darum im Dunkeln unten nahe am Grund, oben liegt ein breiter weicher Schatten, unten innen eine helle Kante (dazu ein feiner Lichtrand darunter); so sieht man denselben Verlauf wie im Hellen. Wendet die Regel vom 17.11.2026 („Hell und Dunkel sollen für das Auge gleich wirken …“) auf eingedrückte Flächen an. (23.11.2026, eingeschaltete Knöpfe Variante B2, Notiz an B `…I6FHI`; Vorschau `~/halo-aufgaben/vorschau/schalter-ein-2026-11-23/`, B2 dunkel „Neu 1, Mulde mit Verlauf“. Anlass, Wortlaut des Maintainers: „b2 gefällt mir besser aber gefühlt ist die schwarze version zu flach.“; zur neu gezeichneten Fassung: „deine empfehlung b2 dunkel neu 1 ist perfekt“. Den Satz hat der Designer formuliert; Zustimmung des Maintainers 23.11.2026, Gesprächskanal designer, Wortlaut: „ja die lehre ergänzen“.)
- Tiefenordnung des Fensters (Beispiel Kachelspalte gilt für die alte Form, ersetzt 22.12.2026; Glasröhre, entschieden (Maintainer 22.12.2026 in neon: „Übernimm die drei Punkte aus /Users/neosky.cat/halo-designer/soll-2026-12-22/glasroehre-regelpunkte.md in die Designvorgaben.“, Punkt 3): Der Grund neben der Röhre (hell #E3E3E3, dunkel #202020) ist eine ruhige Fläche hinter dem Glas und liegt nicht höher als die Ordnerliste; beide gehen ohne Kante ineinander über. Höher liegt nur die Röhre selbst, zu erkennen am helleren Glas und am Licht von oben, ohne Schatten): Die Kachelspalte liegt über den Ordnern, Symbolleiste und feste Köpfe (zum Beispiel die Kopfzeile der Wochenansicht) liegen über dem Inhalt. Was höher liegt, wirft einen leisen Schatten auf die tiefere Ebene und bekommt etwas mehr Licht (hellerer Grund, im Dunkeln eine helle Kante, siehe „Tiefe im Dunkeln über Licht“). Ein Schatten erscheint nur, wo wirklich etwas darunter liegt bzw. darunter scrollt: beim Scrollen, nicht ganz oben, nicht in der Monatsansicht. Ohne Inhalt darunter wäre er nur Schmuck. (23.11.2026, Anlass: PVTI_lAHODEPpks4BoBQwzhLLPuE zweite und dritte Notiz, PVTI_lAHODEPpks4BoBQwzhLKT5s vierte Notiz. Formulierung des Designers, vom Maintainer bestätigt 24.11.2026, Gesprächskanal designer: „Ja“, Antwort auf die Frage, ob die Regel „was höher liegt, wirft leisen Schatten und bekommt mehr Licht; Schatten nur, wo etwas darunter liegt“ eingetragen werden soll. Herkunft der Freigabe zum selbstständigen Lernen: Sammelfrage S2, 24.11.2026.)
- Innen leiser als außen (Beispiel Kachelspalte und Ordnerliste gilt für die alte Form, ersetzt 22.12.2026; die Glasröhre hat dort keinen Kantenschatten, nur den weichen Übergang): Teile eines Bereichs trennt nur eine leise Stufe, etwas mehr Licht und ein kurzer weicher Schatten, keine Linie. Beispiel sind Kachelspalte und Ordnerliste, die zusammen die Seitenleiste bilden und auch als Ganzes schweben. Zwischen Bereichen trennen eine Kante und ein deutlicherer Schatten, zum Beispiel Seitenleiste neben Mailliste, Mailliste neben Mail und Today Pane neben Mail. Die Stufe zwischen Bereichen ist immer stärker als die Stufe innen. So liest sich ein Bereich als ein Stück und nicht als getrennte Streifen. Gilt nicht für die Lichtschiene. Sie kennzeichnet den aktiven Space und ist keine Kante zwischen Bereichen. (6.12.2026, Formulierung des Designers, Freigabe des Maintainers im Gesprächskanal designer: „ja“) (25.11.2026, Anlass: Frage des Maintainers zur Kante zwischen Mailliste und Mail und zur Today Pane, Vorschau https://claude.ai/artifact/J74eLJ6SXTTiqpKaCwg6Pd Fassung 2. Formulierung des Designers. Anstoß Maintainer 25.11.2026, Gesprächskanal designer: „aber die ordnerliste und die space kacheln sind ein gemeinsamer bereich oder? sollte dann nicht logik etwas anders sein als zwischen getrennten bereichen?“; Freigabe: „die innen leiser aus aussen logik kannst du als warhnehmungsregel eintragen.“)
- Knöpfe beim Überfahren nur an einer Stelle: Knöpfe, die beim Überfahren erscheinen, gibt es nur an einer Stelle, nämlich in der schwebenden Leiste über der geöffneten Mail (Löschen | Antworten, Allen antworten, Weiterleiten). Diese Leiste ist eine Auswahl für den Weg nach dem Lesen und keine Kopie der Leiste oben. Sie bleibt, obwohl sie Knöpfe der Leiste oben wiederholt, weil sie auch im Vorbild (Apple Mail) bei einer einzelnen Mail erscheint (G3 steht vor G5, Rangfolge 2b). Bei uns hat sie keine Büroklammer; die Anhänge stehen nur bei „Save All ⌄“ über den Kacheln (E11, E32). Weitere Knöpfe beim Überfahren, zum Beispiel in den Zeilen der Mailliste, kommen nicht auf Zuruf dazu. Für Aktionen ohne Öffnen der Leiste bietet der Rechtsklick in der Liste Löschen, Archivieren, Als gelesen und Stern. (Anlass: GitHub #77. Formulierung des Designers, letzter Satz vom Designer am 26.11.2026 geändert; Wortlaut des Maintainers 26.11.2026, Gesprächskanal designer, laut designer (von neon nicht selbst gehört, übernommen aus Board `…MN5fk`): „wir haben ja bereits automatische popup icons über jede mail wie forward, delete, etc. vorbild ist hier apple mail. wenn wir auf zuruf weitere hover icons hinzufügen wirds bald unübersichtlich“; „bei uns gibt es bei den hover icons keinen button für die attachments aber mich stört das ehrlich gesagt nicht“; Freigabe: „ja ich bin mit beidem einverstanden“. Worauf sich „beidem“ bezieht, steht im Eintrag nicht; dass es Regel und fehlende Büroklammer meint, ist Deutung des Designer-Laufs. Befund des Designer-Laufs 28.11.2026: Die vier Befehle stehen im Kontextmenü der Mailliste (`extension/api/oberflaeche.js`, Reihenfolge des Menüs); nicht belegt ist, ob der Rechtsklick die Zeile dabei auswählt und anzeigt.)
- Überfahren ist nie der einzige Weg: Was nur beim Überfahren mit der Maus erscheint, ist eine Abkürzung oder ein Hinweis, nie der einzige Weg. Ohne Maus, mit Finger oder Stift, muss alles erreichbar und erkennbar bleiben. Das Aussehen wechselt nicht mit der Eingabeart; größere Tippflächen sind unsichtbar und gelten für alle. Beispiel: Die schwebende Leiste über der geöffneten Mail darf nur beim Überfahren erscheinen, weil alle ihre Knöpfe auch oben in der Leiste stehen (Regel „Knöpfe beim Überfahren nur an einer Stelle“ direkt darüber bleibt unverändert). Die Ordnerpfeile waren nur beim Überfahren sichtbar und werden darum immer leise sichtbar; E29 („Pfeil nur beim Überfahren wie in der Mail“) ist dafür für die Ordnerpfeile in Mail und Adressbuch geändert (Nachtrag bei E29, Board `…Mx6kY`, 29.11.2026). (29.11.2026. Anlass: Beobachtung des Maintainers auf dem Surface Pro 11, halo.spaces sei durch große Knöpfe und Kacheln schon fast fingerfreundlich; Formulierung des Designers, übernommen aus Board `…Mx7CI`. Wortlaut des Maintainers 29.11.2026, Kanal designer, laut Eintrag: „einverstanden mit allen vorschlägen“ (zu den fünf Empfehlungen) und „ja in die design vorgaben“ (Antwort auf die Frage, ob die Regel in die Designvorgaben soll). Bezug auf G8: Der Eintrag nennt G8 beim Satz „Das Aussehen wechselt nicht mit der Eingabeart“; G8 verbietet Sprünge, ein Umschalten des Aussehens beim Wechsel zwischen Maus und Finger wäre ein solcher Sprung (Deutung des Designer-Laufs). Verwandt: Gruppe `…Mx6XU` (Fingerfreundlich).)
- Ein Urteil am Bild gilt nur für den Programmstand, aus dem das Bild stammt. Abnahmebilder liegen deshalb unter `~/halo-aufgaben/bilder/<thema>-<datum>-<commit7>/`; ein vorhandener Ordner wird nie überschrieben, sondern bekommt -2, -3 angehängt. (5.12.2026, Ablagepfade Lauf B D2; Wortlaut des Maintainers in der Sitzung designer auf den Vorschlag des Designers: „ich folge all deinen empfehlungen.“)
- (gilt für die alte Form, ersetzt 22.12.2026) Kontrast aktiv/inaktiv an der Fläche messen, nicht an der Gesamthelligkeit: gleiche Summe heißt nicht gleicher Kontrast, wenn die Farbe in die Fläche zieht. (6.12.2026, Maintainer: „je weicher die röhre, desto farbiger wird die innenfläche …“, Gesprächskanal designer; Formulierung des Designers)
- Markieren heißt wählen unter mehreren: Eine Mail wird nur innerhalb einer Konversation mit mindestens zwei Mails umrandet, und erst nach einem Klick auf sie; beim Öffnen ist keine Karte umrandet, eine einzelne Mail bekommt nie einen Rahmen, auch nicht nach Klick in den Inhalt. (12. und 13.12.2026, Board Qywmk; Formulierung des Designers; Wortlaute des Maintainers: „macht es überhaupt sinn beim anzeigen einer konversation eine enthaltene email zu markieren?“, „ja“ zur Empfehlung ohne Markierung beim Öffnen; „bei apple mail können sowieso nur emails innerhalb einer konversation gewählt werden. bei einzelnen emails ist es gar nicht möglich, da erscheint nach einem klick auf den mail-content kein blauer rahmen“)

### Verworfen (Gegenbeispiele)
| # | Vorschlag | Begründung des Maintainers | Quelle |
|---|---|---|---|
| V1 (abgelöst 18.12.2026; gilt für die alte Form, ersetzt 22.12.2026) | Senkrechte Linie zwischen Kachelspalte und Seitenleiste entfernen (auch kompakt, Tonunterschied, Lasche, farbiger Abschnitt) | „nein gefällt mir nicht“; „besser mit linie als ohne“; zurückgenommen 4b895aa | B `…H59Vo` (12.11.2026); abgelöst durch den Entscheid des Maintainers vom 18.12.2026, Gesprächskanal designer: „die trennleiste der sidebar wird nur noch angezeigt wo sie blau ist, die blaue farbe des neonkerns wird also schwächer und verschwindet dann nach oben hin ganz. zusätzlich deaktivieren wir das leuchten der aktiven kachel.“; „dann sind wir uns einig, ich folge deiner empfehlung, und der eintrag kommt aufs board.“ (B `…Ssu-M`): die Linie steht nur noch, wo die Lichtschiene leuchtet, sonst trennt nur der Tonunterschied, nach der Regel „Innen leiser als außen“ (6.12.2026; Kachelspalte und Ordnerliste sind ein Bereich) |
| V2 (Kachel-Teil gilt für die alte Form, ersetzt 22.12.2026; Ring des aktiven Kreises der Glasröhre (hell 2 px, dunkel 1,5 px) ist entschieden, Abschnitt 4) | Aktive Kachel kräftiger färben, Seitenleiste tönen, Kachel versetzen, Rahmen 2 px (GitHub #18), Glimmen | „zu unruhig“; „stört die Harmonie der Spaces“; Rahmen „wirkt wie der macOS-Fokusring“ | M `spaces-leiste-aktiv` (Okt. bis 2.11.2026) |
| V3 | Seitenleisten-Entwürfe E „Marke“, D „Tinte“, LED-Streifen | „e gefällt mir überhaupt nicht, wir hätten dann die symbole eines jeden spaces zweimal“; getönte Auswahl „sieht nicht gut aus“; LED „zu sehr nach hier musste du hinklicken“ | B `…ISmC0` (13.11.2026) |
| V4 | Themen-Schmuck in der ganzen Oberfläche: Neon/Laser (leuchtende Röhren-Kacheln, Laserlinien, Laserboden), Antike (Marmor, Goldadern, Mäander, Sternbilder), Edelsteine (geschliffene Kacheln, Brokat, Seide, Faden); übernommen werden nur einzelne Mittel, die Form und Tiefe zeigen (gewünscht: die plastischen Knopf-Kapseln aus Neon) | „Sie sehen alle cool aus aber auch sehr kindlich und eben unruhig. Ich glaube auf Dauer zu unruhig. Mir gefällt aber wie plastisch die Buttons bei Neon sind“ | Gespräch mit dem Designer, Fantasie-Studie der Mail-Ansicht (Artifact YQThGtRLHevFZyf8YhjCw9, Ordner fantasie-mail-2026-11-17) (17.11.2026) |
| V5 (gilt für die alte Form, ersetzt 22.12.2026) | Inaktive Kacheln G (neutral grau, Farbe nur im Symbol); ebenso weiche Röhre mit weitem Schein nach innen (H6, H7) | G nimmt der Kachelspalte die Farbe und damit das Markenzeichen; H6 und H7 färben die Fläche, und der Kontrast zur gefüllten aktiven Kachel sinkt. Wortlaut: „je weicher die röhre, desto farbiger wird die innenfläche der inaktiven kacheln. das ist dann problematisch weil der kontrast zur aktiven kachel sinkt.“ | Maintainer 6.12.2026, Gesprächskanal designer; ersetzt durch H8 (E51) |
| V6 (gilt für die alte Form, ersetzt 22.12.2026) | Lichtschiene hell: Kern mit hellerer oder weißer Mitte (wirkt verwaschen) und dunkles Bett unter dem Licht (zusätzliche Graustufen, Trennleiste wirkt schmutzig) | „nein im hellen sieht der neonkern in der helleren mitte variante einfach nur verwaschen aus“; „bei variante hell, dunkles bett, sieht die trennleiste schmutzig aus weil mehr graue abstufungen vorhanden beim schatten.“ | Maintainer 6.12.2026, Gesprächskanal designer; ersetzt durch den tiefen Schein in der Lichtschiene (B6) |

## 11. Arbeitsauftrag des Designers

Vollständig: `tests/designer-auftrag.md` (seit 14.11.2026 eingehängt in `tests/nachtlauf-auftrag.md`
und `tests/tagesroutine-auftrag.md`). Kurzfassung (Beschreibung von neon, Grundlagen mit
Quelle in den Abschnitten oben):

- **Rolle:** hauptverantwortlich für das Gesamtdesign aller Spaces (G14); setzt Todo-Einträge mit
  Designthema um, die der Director nach Vorab-Prüfung übergibt (Abschnitt 6a, Maintainer 14.11.2026).
- **Modell:** mindestens Opus; Fable nur nach der Fable-Regel (F11).
- **Eingaben:** Board-Eintrag mit Zitaten, Vorab-Prüfung des Directors, Apple-Vorlagen
  (`~/halo-aufgaben/apple/index.md`), diese Datei, `ENTSCHEIDUNGEN.md`.
- **Vor neuen Board-Einträgen:** Bevor der Designer (Gesprächskanal, Nachtlauf oder Tagesroutine) einen neuen
  Board-Eintrag vorschlägt oder anlegen lässt, durchsucht er das Board nach einem bestehenden Eintrag zum selben
  Thema (`tests/board.sh suche`). Gibt es einen, kommt eine Notiz an diesen Eintrag statt eines neuen. Gilt für alle
  Designer-Sitzungen. Maintainer 18.11.2026, Gesprächskanal designer, Wortlaut: „ja merke dir das jetzt und für alle
  zukünftigen sitzungen“, Antwort auf den Satz des Designers „Bevor ich einen neuen Eintrag vorschlage, suche ich auf
  dem Board nach einem bestehenden.“ Anlass: Eintrag PVTI_lAHODEPpks4BoBQwzhJ8EFA (Trennung Favoriten/Konten aus
  einer Reddit-Meldung) überschnitt sich mit PVTI_lAHODEPpks4BoBQwzhJd9ZM Punkt 3 („Luft über Titeln“, entschieden
  17.11.2026); neon-board hat es bemerkt und abgeglichen. Beschreibung des Designers, kein Wortlaut des Maintainers.
- **Lehren aus eigenen Fehlern (Gesprächskanal):** Die Anlässe sind Beschreibung des Designers, kein Wortlaut des Maintainers; freigegeben: Maintainer 20.11.2026, Gesprächskanal designer, Wortlaut: „Ich folge all deinen Empfehlungen. Kommuniziere selbstständig mit anderen sessions wenn du infos benötigst“, Antwort auf die Vorschläge des Designers (Punkt 2 und 3).
  - Zahlen „wie Apple“ prüft der Designer an der Vorlage, bevor er sie vorschlägt. Anlass 18.11.2026: Die Monatsansicht sollte 5 Wochen zeigen, die Vorlage zeigt 6 (JfE5s).
  - Antwortet der Maintainer auf eine Entweder-oder-Frage nur mit „ja“, fragt der Designer nach, statt zu raten; Ja/Nein-Fragen stellt er so, dass „ja“ eindeutig ist. Anlass 18.11.2026: J8osE, „ja“ auf „Vorschau oder Eintrag?“.
  - Board-Karten liest der Designer bis zum Ende und gleicht den Stand mit dem Git-Verlauf ab, bevor er ihn weitergibt. Anlass 19.11.2026: Jlehs, „rot zurückgenommen“ war veraltet, 63fa6f5 war schon in 3.32.0.
  - Andere Sitzungen schreibt der Designer nur über ihren Namen an, nie über ihre Kennung. Anlass 18.11.2026: Freigabe-Karte beim Senden an eine Cloud-Sitzung.
- **Ablauf:** Abschnitt 6b.
- **Abnahme-Markierung** (Maintainer 18.11.2026: „wir folgen den empfehlungen des opus agenten“): Der Designer schreibt beim Commit „zur Abnahme“ (mit Datum) in die Notiz des Eintrags. `tests/board-nach-release.zsh` behandelt den Eintrag dann als Zweifel statt ihn nach dem Release zu schließen, mit Frist von 7 Tagen; geschlossen wird er erst, wenn eine Notiz „abgenommen“ (Designer oder Maintainer, Groß-/Kleinschreibung egal) dasteht, dann gilt der Treffer wie sonst. Nach Ablauf der Frist nennt der Morgenbrief „Abnahme überfällig: <Titel>, seit <Datum>“. Das ist nur eine Markierung, keine neue Regel „Abnahme vor Done“.
- **Automatische Abnahme nach jedem Release** (Maintainer 20.11.2026, neon-Sitzung: „Nein wir brauchen hier eine automatische abnahme nach jedem release. Kümmer dich darum und beauftrage alle tasks auf der liste zu prüfen und abzunehmen was offen ist“) (ersetzt 20.12.2026 durch die Abnahme je Lauf, `tests/abnahme-je-lauf.zsh`; `tests/abnahme-nach-release.zsh` gelöscht): bis dahin startete `publish.sh` nach jedem Release im Hintergrund die Abnahme. Ein Opus-Lauf (Auftrag `tests/abnahme-auftrag.md`) prüft jeden offenen Eintrag „zur Abnahme“, dessen Commit im Release oder früher steckt, nach dem Maßstab dieser Datei und der Schritte 4a–g, 6 und 7 aus `tests/designer-auftrag.md` am Release-Stand (hell, dunkel bei Farben, schwebend; Prüfungen aus `halo_test.py` gelten bei grüner Release-CI als grün). Ergebnis je Eintrag: Notiz „abgenommen <Datum> (automatische Abnahme v<Version>): <Begründung mit Messwerten>“ (der Eintrag schließt gleich danach), „Abnahme: Mangel – …“ mit Status Todo (der Designer bessert nach und schreibt erneut „zur Abnahme“) oder bei einer Geschmacksfrage ohne Regelgrundlage weder noch, sondern eine Frage im Morgenbrief. Ab Bau Teil 5 ersetzt die Abnahme je Runde (Design-Einträge „Wartet auf Prüfung“, Commit grün auf main; Maintainer 20.12.2026) diesen Ablauf. Von Hand abnehmen (Designer oder Maintainer) bleibt möglich; „Abnahme überfällig“ ist nur noch der Rückfall, wenn die automatische Abnahme nicht lief.
- **Pflichtprüfungen:** alle Knöpfe und Funktionen vollständig (G1, G2, G10); Maße gemessen gegen
  Vorlage bzw. Abschnitt 4; hell, dunkel bei Farben; Seitenleiste auch schwebend (G7); Animation ohne
  Sprung (G8); einheitlich über alle Spaces (G14: dieselbe Stelle in den übrigen Spaces mit prüfen);
  Prüfung in `run_checks()`.
- **Ausgabe:** Commit je Eintrag, Berichtsabschnitt mit Vorher/Nachher und Messwerten, Ergebniszeile
  für das aufrufende Skript.
- **Grenzen:** kein Push, kein Release, keine neuen Optionen (G4), nichts ersatzlos entfernen (G2),
  keine echten Mails in Bildern, kein „Apple“ nach außen (G12), Prüfungen nie abschwächen.
- **Einspruch:** Abschnitt 7. **Rückfragen:** Abschnitt 8 (Vorschaubilder; nachts Morgenbericht,
  tagsüber iPhone).
- **Gesprächskanal:** Die Remote-Control-Sitzung `designer` (Maintainer 15.11.2026, Wortlaut in
  `docs/neon-sitzung.md`) ist der Designer im direkten Gespräch mit dem Maintainer: beantwortet
  Fragen zum Design nach dieser Datei, macht auf Wunsch Vorschaubilder, liest Abschnitt 10 als
  Gedächtnis und schlägt Ergänzungen nur vor (eingetragen erst nach Bestätigung, über neon); sie
  ändert keinen Code, Umsetzungen laufen über das Board.

## 12. Programm „Aus einem Guss“ (15.11.2026)

Anlass (Maintainer 15.11.2026, Wortlaut in E): halo.spaces „wirkt … noch wie ein fleckenteppich“,
„nicht wie aus einem guss“. Vorschlag des Designers (Beschreibung des Designers, kein Wortlaut), vom
Maintainer angenommen („1. ja …“, „2. ja aus einem guss hat vorrang“, E):

1. **Bestandsaufnahme** aller Fenster, Dialoge und Popups in allen Spaces im Testprofil, hell und
   dunkel, ohne Änderung am Programm (Grundlage `tests/ui_tour.py`); je Bild Fenster, Space, Zustand
   (halo.spaces-Design / teilweise / originales Thunderbird-Design) und Auffälligkeiten je Baustein.
   Fenster im originalen Thunderbird-Design zuerst (G14).
2. **Vier Grundbausteine**, je mit Vorschau zur Freigabe durch den Maintainer: Knöpfe (Knopf-Familie
   aus G15), Symbole (auch fehlende), Fenster und Dialoge, Felder und Formulare.
3. **Umsetzung** Baustein für Baustein über alle Fenster zugleich, dazu eine Prüfung je Lauf, die
   Abweichungen vom Baustein meldet.

Reihenfolge nach Sichtbarkeit: Verfassen-Fenster, Mail-Fenster, Dialoge. Vorrang: 2b Punkt 4. Die
Umfärbung nach G15 bleibt an die Veröffentlichung des Pakets Lichtschein und Kachel d2h gebunden.

### 12a. Bestandsaufnahme vom 15.11.2026 (Befund des Designers, kein Wortlaut des Maintainers)

Ablage `~/halo-aufgaben/vorschau/bestandsaufnahme-2026-11-15/` (dauerhaft, Verweis
`~/halo-tour/2026-11-15-bestandsaufnahme`), Liste `LIES-MICH.md`, Werte `<hell|dunkel>-ergebnis.json`
mit den Feldern `zustand` und `auffaelligkeiten` je Baustein, Vergleich mit 2026-11-05 in `vergleich.md`.
Paket 3.27.0, Testprofil, 312 Oberflächen je Modus, 274 aufgenommen, 38 nicht erreicht (native
Menüleiste und Dateiauswahl, commonDialog-Rückfragen, Erinnerungsfenster, Schnellfilter-Leiste u. a.).
Zustand je Modus: 12 original, 56 teilweise, 206 halo.

- **Original zuerst:** Einladung per Doppelklick (`kal-einladung-fenster`: Werkzeugleiste mit
  Textknöpfen, Gruppenüberschriften mit Linie, Original-Teilnehmersymbole, blauer Fokusrahmen am
  Organisator), Account Hub (Adressbuch, Konto einrichten), Über, Aktivitäten, about:support,
  about:config, Toolbar anpassen, Tooltip (Radius 0, `#DDD`), Rückfrage „Ordner komprimieren“,
  Chat-Konto-Assistent, Quelltextfenster.
- **Knöpfe:** in Dialogen und Fenstern 30 px (110×), daneben 24, 26, 22 und 16 px; 17 Knöpfe mit
  Radius 0. Einladung ohne Hauptknopf; Aufgaben-Dialog mit blassem Speichern-Kreis; „Say Thanks“ mit
  farbigem Rand (V2).
- **Symbole:** Original-Symbole auf 124 von 274 Oberflächen, am häufigsten `nav-down-sm.svg` (77),
  `check.svg` (24), im Verfassen-Fenster `arrow-up/down`, `close`, `overflow` (je 9–10), dazu
  `img-align-*.gif`, `move-*.svg`, `calendar-itip-icons.svg`, `deleteMailIcon.svg`, `help.svg`.
- **Fenster und Dialoge:** Dialoge im Tab klein (11 px) mit sichtbarem Größengriff, eigene Fenster
  (Filter- und Junk-Protokoll) mit 13 px; Popups überwiegend Radius 12 px (65×), Ausnahmen
  Datumswähler 6 px, „Anhänge neu anordnen“ 20 px, Tooltip 0; Texteinzug in Menüs 19 oder 40 px;
  gelbe TB-Leiste „blocked remote content“, im Dunkelmodus grell; Chat-Auswahl voll blau statt grau.
- **Felder und Formulare:** Feldradius 7 px (120×), daneben 6 px und Kapsel; Feldhöhen 28, 24, 26,
  32 px. Verfassen mit allen Kopfzeilen: Wertespalte nicht bündig (Von x = 82, An x = 61, Betreff
  x = 91), Betreff-Beschriftung rund 3 px höher als der Wert, Text ab x = 8. Aufgaben-Dialog anders
  aufgebaut als der Termindialog (G14); Beschriftungen mal mit, mal ohne Doppelpunkt.

Vorschlag für Schritt 2 (Deutung des Designers): Reihenfolge der Bausteine nach Häufigkeit der
Abweichung, zuerst Symbole (`nav-down-sm`, `check`) und Knopfhöhen in Dialogen, dann Fenster und
Dialoge, zuletzt Felder; Einladungsfenster und Verfassen-Kopfzeilen als erste Vorschauen.
