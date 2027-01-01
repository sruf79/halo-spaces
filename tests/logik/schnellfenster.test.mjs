// Schnellfenster: Ausgangsstand gegen Eingaben – jede Änderung in jedem Feld
// muss auffallen, sonst würde sie beim Schließen verworfen
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { lade } from "./lader.mjs";

const { quickFieldState, quickTitle, parseNatural, wallDate } = lade();
const TEXT = ["title", "location", "notes", "startDate", "startTime", "endDate", "endTime", "dueDate", "dueTime",
  "repeat", "alert", "showAs", "privacy", "priority", "category", "timezone", "calendar"];
const felder = () => Object.fromEntries([...TEXT.map(k => [k, { type: "text", value: "" }]),
  ...["allDay", "hasDue", "notify", "undisclose", "noCounter"].map(k => [k, { type: "checkbox", checked: false }])]);

test("Schnellfenster: jedes Feld zählt als Eingabe", () => {
  const start = quickFieldState(felder());
  assert.equal(quickFieldState(felder()), start);
  for (const k of TEXT) {
    const f = felder();
    f[k].value = "x";
    assert.notEqual(quickFieldState(f), start, k);
  }
  for (const k of ["allDay", "hasDue", "notify", "undisclose", "noCounter"]) {
    const f = felder();
    f[k].checked = true;
    assert.notEqual(quickFieldState(f), start, k);
  }
});

// Zeile „Time Zone“ (N19): eigene Einstellung vor Thunderbirds gemerktem Häkchen „Show Time Zones“
test("Schnellfenster: „Time zone support“ – eigene Einstellung vor Thunderbirds Häkchen", () => {
  const PREF = "extensions.mailcards.timezoneSupport";
  // speicher: null = nie angefasst, "" = Häkchen gesetzt (Attribut ohne Wert), "-moz-missing\n" = wieder entfernt
  const mit = (prefs, speicher) => {
    const x = lade({ prefs });
    x.context.Services.xulStore.hasValue = () => speicher !== null;
    x.context.Services.xulStore.getValue = () => speicher || "";
    return x.timezoneSupport();
  };
  assert.equal(mit({}, null), false);
  assert.equal(mit({}, ""), true);
  assert.equal(mit({}, "true"), true);
  assert.equal(mit({}, "-moz-missing\n"), false);
  assert.equal(mit({ [PREF]: true }, null), true);
  assert.equal(mit({ [PREF]: false }, ""), false);
});

// Zeile „Priority“ im Reiter Task (N17)
test("Schnellfenster: übernommene Priorität steht als None, High, Medium oder Low im Feld", () => {
  const { quickPriority } = lade();
  assert.deepEqual([0, undefined, null, 1, 4, 5, 6, 9, 12].map(quickPriority), ["0", "0", "0", "1", "1", "5", "9", "9", "0"]);
});

test("Schnellfenster: Unterzeile der Aufgabe nennt die Priorität nur, wenn eine gewählt ist", () => {
  const { quickTaskLine } = lade();
  assert.equal(quickTaskLine("", "0"), "Add Due Date or Alert");
  assert.equal(quickTaskLine("", "1"), "High priority");
  assert.equal(quickTaskLine("Alert: At time", "9"), "Alert: At time · Low priority");
  assert.equal(lade({ locale: "de-DE" }).quickTaskLine("", "5"), "Mittlere Priorität");
});

// fremde Zone (N19, Zeitumstellung): Uhrzeit wörtlich aus dem Feld
test("Schnellfenster: fremde Zone – Uhrzeit wörtlich aus dem Feld, sonst unverändert", () => {
  const { quickWallTime } = lade();
  assert.deepEqual(quickWallTime({ hour: 3, minute: 30 }, "02:30", true), { hour: 2, minute: 30 });
  assert.deepEqual(quickWallTime({ hour: 3, minute: 30 }, "02:30", false), { hour: 3, minute: 30 });
  assert.deepEqual(quickWallTime({ hour: 3, minute: 30 }, "", true), { hour: 3, minute: 30 });
});

// Karte „Category“ (N18)
test("Schnellfenster: Kategorien – Grenze des Kalenders und Klick im Menü", () => {
  const { quickCatLimit, quickCatPick } = lade();
  assert.equal(quickCatLimit(null), Infinity);
  assert.equal(quickCatLimit(undefined), Infinity);
  assert.equal(quickCatLimit(0), 0);
  assert.equal(quickCatLimit("1"), 1);
  assert.equal(quickCatLimit(-3), 0);
  assert.deepEqual([...quickCatPick(["A"], "B", Infinity)], ["A", "B"]);
  assert.deepEqual([...quickCatPick(["A", "B"], "A", Infinity)], ["B"]);
  assert.deepEqual([...quickCatPick(["A"], "B", 1)], ["B"]);
  assert.deepEqual([...quickCatPick(["A"], "A", 1)], []);
  assert.deepEqual([...quickCatPick(["A", "B"], "", 1)], []);
  assert.equal(quickCatPick(["A", "B"], "C", 2), null);
});

test("Schnellfenster: nur Leerzeichen ist keine Eingabe", () => {
  const f = felder();
  f.title.value = "  ";
  f.notes.value = "\n";
  assert.equal(quickFieldState(f), quickFieldState(felder()));
});

test("Schnellfenster: nach einer Zeitänderung von Hand geht nichts vom Titel verloren", () => {
  const NOW = new Date(2026, 10, 5, 10, 0);
  const parse = t => parseNatural(t, NOW);
  const nach = (vorher, jetzt) => quickTitle(jetzt, { text: vorher, parsed: parse(vorher) }, parse);
  assert.equal(nach("Zahnarzt 10 Uhr", "Zahnarzt 10 Uhr"), "Zahnarzt");
  assert.equal(nach("Zahnarzt 10 Uhr", "Zahnarzt 10 Uhr Dr. Huber"), "Zahnarzt Dr. Huber");
  assert.equal(nach("Zahnarzt 10 Uhr ", "Zahnarzt 10 Uhr Dr. Huber"), "Zahnarzt Dr. Huber");
  assert.equal(nach("Zahnarzt 10 Uhr", "Zahnarzt 10 Uhr, Dr. Huber"), "Zahnarzt, Dr. Huber");
  // Angehängtes bleibt, auch wenn es wie eine Zeit aussieht (sie gilt nicht mehr)
  assert.equal(nach("Zahnarzt 10 Uhr", "Zahnarzt 10 Uhr morgen"), "Zahnarzt morgen");
  // mitten im Text ergänzt: die schon erkannte Zeit bleibt draußen
  assert.equal(nach("Zahnarzt 10 Uhr", "Zahnarzt Huber 10 Uhr"), "Zahnarzt Huber");
  // eine andere Zeit gilt nicht mehr, der Text bleibt ganz stehen
  assert.equal(nach("Zahnarzt 10 Uhr", "Zahnarzt 11 Uhr Huber"), "Zahnarzt 11 Uhr Huber");
  assert.equal(nach("Zahnarzt 10 Uhr", "Abendessen"), "Abendessen");
  // vorher nichts erkannt: wie getippt
  assert.equal(nach("", "Lunch morgen 12 Uhr"), "Lunch morgen 12 Uhr");
  assert.equal(nach("Lunch", "Lunch morgen"), "Lunch morgen");
  assert.equal(nach("Zahnarzt 10 Uhr", " "), "");
});

test("Schnellfenster: Uhrzeit aus den Feldern der Zone in Thunderbird, nicht vom Zeitpunkt", () => {
  // Felder wie bei einem Thunderbird-Datum (Monat ab 0), Zeitpunkt in der Zone gelesen
  const inZone = (instant, timeZone) => {
    const p = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone, hourCycle: "h23", year: "numeric",
      month: "numeric", day: "numeric", hour: "numeric", minute: "numeric" }).formatToParts(instant)
      .map(x => [x.type, Number(x.value)]));
    return { year: p.year, month: p.month - 1, day: p.day, hour: p.hour, minute: p.minute };
  };
  const felder = d => [d.getFullYear(), d.getMonth() + 1, d.getDate(), d.getHours(), d.getMinutes()];
  // hinter UTC: noch der Vortag; vor UTC: schon der Folgetag (auch über den Jahreswechsel)
  const abend = new Date(Date.UTC(2027, 0, 1, 3, 30));
  assert.deepEqual(felder(wallDate(inZone(abend, "America/New_York"))), [2026, 12, 31, 22, 30]);
  const frueh = new Date(Date.UTC(2026, 11, 31, 20, 15));
  assert.deepEqual(felder(wallDate(inZone(frueh, "Asia/Tokyo"))), [2027, 1, 1, 5, 15]);
  // ganzer Tag ohne Uhrzeit bleibt derselbe Tag
  assert.deepEqual(felder(wallDate({ year: 2027, month: 2, day: 14 })), [2027, 3, 14, 0, 0]);
});

test("Schnellfenster: nur unter Wayland am Fenster begrenzen, unter X11 und sonst am Bildschirm", () => {
  const { quickBounds } = lade();
  // Wayland, zweiter Bildschirm: Fensterlage ab 0, Bildschirm beginnt bei 1920
  const w = { mozInnerScreenX: 100, mozInnerScreenY: 50, innerWidth: 1200, innerHeight: 800,
    screen: { availLeft: 1920, availTop: 0, availWidth: 1920, availHeight: 1080 } };
  assert.deepEqual({ ...quickBounds(w, "Linux", "wayland") }, { left: 100, top: 50, width: 1200, height: 800 });
  // X11 und XWayland: Bildschirm, sonst bliebe das Schnellfenster bei einem über den Rand ragenden Fenster halb draußen
  assert.deepEqual({ ...quickBounds(w, "Linux", "x11") }, { left: 1920, top: 0, width: 1920, height: 1080 });
  assert.deepEqual({ ...quickBounds(w, "Linux", "xwayland") }, { left: 1920, top: 0, width: 1920, height: 1080 });
  assert.deepEqual({ ...quickBounds(w, "Linux") }, { left: 1920, top: 0, width: 1920, height: 1080 });
  assert.deepEqual({ ...quickBounds(w, "Darwin") }, { left: 1920, top: 0, width: 1920, height: 1080 });
  assert.deepEqual({ ...quickBounds(w, "WINNT") }, { left: 1920, top: 0, width: 1920, height: 1080 });
});

test("Schnellfenster: vorläufiger Termin steht vor dem ersten Termin mit Uhrzeit, nicht vor einer mehrtägigen Leiste", () => {
  const { ghostBefore } = lade();
  const eintrag = (isDate, lane) => ({
    hasAttribute: a => a == "data-mc-lane" && !!lane,
    firstElementChild: { occurrence: { startDate: { isDate } } },
  });
  const leiste = eintrag(false, true);
  const ganztag = eintrag(true, false);
  const termin = eintrag(false, false);
  assert.equal(ghostBefore([leiste, ganztag, termin]), termin);
  assert.equal(ghostBefore([leiste, ganztag]), null);
  assert.equal(ghostBefore(null), null);
});

// Umstellungstage: Dauer und volle Stunde nach den Uhren der Zone in Thunderbird, nicht nach denen des Rechners.
// Der Testprozess stellt dafür seine eigene Zone (TZ) um
function mitRechnerZone(tz, fn) {
  const vorher = process.env.TZ;
  process.env.TZ = tz;
  try {
    return fn(lade());
  } finally {
    if (vorher === undefined) {
      delete process.env.TZ;
    } else {
      process.env.TZ = vorher;
    }
  }
}

test("Schnellfenster: Dauer und volle Stunde an den Umstellungstagen gelten in Thunderbirds Zeitzone", () => {
  const NY = "America/New_York", WIEN = "Europe/Vienna";
  const RECHNER = [WIEN, NY, "UTC", "Asia/Tokyo"];
  // [Zone in Thunderbird, Monat ab 0, Tag, Beginn, Minuten, Beginn danach, Ende]
  const faelle = [
    // März: Europa stellt am 28.3.2027 um, die USA am 14.3.
    [NY, 2, 28, [1, 30], 60, "01:30", "02:30"],
    [NY, 2, 28, [2, 0], 60, "02:00", "03:00"],
    [NY, 2, 14, [1, 30], 60, "01:30", "03:30"],
    [NY, 2, 14, [2, 0], 60, "03:00", "04:00"],
    [WIEN, 2, 28, [1, 30], 60, "01:30", "03:30"],
    [WIEN, 2, 28, [2, 0], 60, "03:00", "04:00"],
    [WIEN, 2, 14, [1, 30], 60, "01:30", "02:30"],
    // Oktober/November: Europa am 31.10.2027, die USA am 7.11.
    [NY, 9, 31, [1, 30], 120, "01:30", "03:30"],
    [NY, 10, 7, [0, 30], 120, "00:30", "01:30"],
    [NY, 10, 7, [1, 30], 120, "01:30", "03:30"],
    [WIEN, 9, 31, [2, 0], 60, "02:00", "03:00"],
    [WIEN, 9, 31, [1, 30], 120, "01:30", "02:30"],
    [WIEN, 10, 7, [1, 30], 120, "01:30", "03:30"],
    // gewöhnlicher Tag
    [NY, 4, 12, [23, 30], 60, "23:30", "00:30"],
    [WIEN, 4, 12, [10, 0], 90, "10:00", "11:30"],
  ];
  for (const rechner of RECHNER) {
    mitRechnerZone(rechner, ({ wallDateAt, wallHM, zoneShift }) => {
      const uhr = d => [...wallHM(d)].map(n => String(n).padStart(2, "0")).join(":");
      for (const [zone, monat, tag, [h, min], dauer, beginn, ende] of faelle) {
        const s = zoneShift(zone, wallDateAt(2027, monat, tag, h, min));
        assert.equal(`${uhr(s)}-${uhr(zoneShift(zone, s, dauer))}`, `${beginn}-${ende}`,
          `Rechner ${rechner}, Thunderbird ${zone}, ${tag}.${monat + 1}. ${h}:${min} + ${dauer}`);
      }
    });
  }
});

test("Schnellfenster: doppelte Stunde zählt als zweite, ein gerechnetes Ende behält seinen Zeitpunkt", () => {
  for (const rechner of ["Europe/Vienna", "America/New_York"]) {
    mitRechnerZone(rechner, ({ wallDateAt, zoneInstant, zoneShift }) => {
      const wien = "Europe/Vienna";
      assert.equal(zoneInstant(wien, wallDateAt(2027, 9, 31, 2, 0)), Date.UTC(2027, 9, 31, 1, 0));
      const ende = zoneShift(wien, wallDateAt(2027, 9, 31, 1, 30), 60);
      assert.equal(zoneInstant(wien, ende), Date.UTC(2027, 9, 31, 0, 30));
    });
  }
});

test("Schnellfenster: ein Ende nach der Uhr bleibt, auch wenn es den Beginn in der Zone nicht gibt (02:30–03:30)", () => {
  for (const rechner of ["Europe/Vienna", "UTC", "America/New_York"]) {
    mitRechnerZone(rechner, ({ wallDateAt, quickEndInvalid }) => {
      const ny = "America/New_York", am = (h, min) => wallDateAt(2027, 2, 14, h, min);
      assert.equal(quickEndInvalid(ny, am(2, 30), am(3, 30)), false, `Rechner ${rechner}`);
      // Ende nicht nach dem Beginn bzw. ohne Ende: wie bisher eine Stunde Dauer
      assert.equal(quickEndInvalid(ny, am(3, 30), am(2, 30)), true);
      assert.equal(quickEndInvalid(ny, am(4, 0), am(4, 0)), true);
      assert.equal(quickEndInvalid(ny, am(4, 0), am(3, 45)), true);
      assert.equal(quickEndInvalid(ny, am(4, 0), null), true);
      assert.equal(quickEndInvalid(ny, am(1, 0), am(2, 0)), false);
    });
  }
});

test("Schnellfenster: unbekannte Zone rechnet mit der Uhr des Rechners", () => {
  mitRechnerZone("Europe/Vienna", ({ wallDateAt, wallHM, zoneShift }) => {
    assert.deepEqual([...wallHM(zoneShift("floating", wallDateAt(2027, 2, 28, 1, 30), 60))], [3, 30]);
  });
});

// Neuer Termin neben dem vorläufigen Termin: Spitze auf Titelhöhe, Aufklappen, voller Tag
test("Schnellfenster: Spitze auf der Mitte der Titelzeile, Aufklappen rückt nur um das Fehlende nach oben", () => {
  const { quickSideY, quickGrowY, ghostScrollBy, QUICK_TITLE_MID } = lade();
  // Termin bei 500, Rand 8, Titelmitte 73: Karte beginnt bei 500 − 73, das Fenster 8 darüber
  assert.equal(quickSideY(500, 420, 8, 73), 419);
  assert.equal(500 - (quickSideY(500, 420, 8, 73) + 8), 73);
  // ohne Titelmitte (Fenster ohne vorläufigen Termin): mittig wie bisher
  assert.equal(quickSideY(500, 420, 8, 0), 290);
  assert.ok(QUICK_TITLE_MID > 32 && QUICK_TITLE_MID < 120);
  // Aufklappen: passt es unten, bleibt die Lage; sonst nach oben um das Fehlende, höchstens bis oben
  assert.equal(quickGrowY(100, 500, 20, 900), 100);
  assert.equal(quickGrowY(600, 500, 20, 900), 400);
  assert.equal(quickGrowY(600, 1000, 20, 900), 20);
  // voller Tag: so weit rollen, dass der vorläufige Termin ganz sichtbar ist
  assert.equal(ghostScrollBy({ top: 100, bottom: 118 }, { top: 50, bottom: 150 }), 0);
  assert.equal(ghostScrollBy({ top: 160, bottom: 178 }, { top: 50, bottom: 150 }), 28);
  assert.equal(ghostScrollBy({ top: 60, bottom: 260 }, { top: 50, bottom: 150 }), 10);
});

// Linux hält beim Öffnen Platz für das aufgeklappte Fenster frei; in der untersten Woche darf das die Spitze
// nicht vom Termin wegheben (zugeklappt stand sie 163 px darüber, an ihrer unteren Grenze)
test("Schnellfenster: freigehaltener Platz unten hebt die Spitze nicht vom Termin", () => {
  const { quickRoomY } = lade();
  const fit = (v, size, lo, hi) => (hi - lo >= size ? Math.max(lo, Math.min(v, hi - size)) : lo);
  const spanY = () => [8, 892];
  const RIM = 8, EDGE = 32, H = 438, OFFEN = 679, MITTE = 774;
  const tip = y => Math.max(EDGE, Math.min(H - 2 * RIM - EDGE, MITTE - y - RIM));
  // unterste Woche: Termin bei 774, die Titelmitte will das Fenster bei 774 − 8 − 73
  const y = quickRoomY(MITTE - RIM - 73, H, OFFEN, spanY, MITTE, RIM, EDGE);
  assert.equal(y, 376);
  assert.equal(y + RIM + tip(y), MITTE);
  assert.ok(y + H <= 892);
  // weiter oben passt das aufgeklappte Fenster: freihalten ändert nichts
  assert.equal(quickRoomY(300, H, OFFEN, spanY, 381, RIM, EDGE), 213);
  assert.equal(quickRoomY(100, H, OFFEN, spanY, 181, RIM, EDGE), 100);
  // ohne Freihalten (macOS, Windows, ohne vorläufigen Termin) wie bisher fit()
  for (const v of [0, 100, 453, 600, 900]) {
    assert.equal(quickRoomY(v, H, H, spanY, MITTE, RIM, EDGE), fit(v, H, ...spanY()));
  }
});

// abgelehnte Aufgabe aus der Zeile „New Task“, wieder geöffnet über „Edit“ (U2ppU)
test("Schnellfenster: __mcRestore ruft die Zeiterkennung nicht für wörtlich übernommene Titel", () => {
  const src = readFileSync(new URL("../../extension/api/kalenderfenster.js", import.meta.url), "utf8");
  assert.match(src, /\} else if \(quickRestoreText\(panel, f, root, from, dateValue\)\) \{\s+updateSummary\(\);\s+\} else \{\s+panel\.__mcApplyNatural\(\);/);
});

test("Schnellfenster: Wiederherstellen mit nur Titel lässt den Titel unverändert und übernimmt Fälligkeit und Priorität", () => {
  const { quickRestoreText } = lade();
  const dateValue = d => `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
  const fenster = () => {
    const f = felder(), attr = new Set();
    f.title.value = "Bericht Freitag";
    const panel = { __mcParsed: {}, erkannt: 0,
      // (wie die Zeiterkennung: „Freitag“ würde zur Fälligkeit und fiele aus dem Titel)
      __mcApplyNatural() { this.erkannt++; f.title.value = "Bericht"; } };
    return { f, attr, panel, root: { toggleAttribute: (a, on) => (on ? attr.add(a) : attr.delete(a)) } };
  };
  const x = fenster();
  const keep = { due: new Date(2027, 0, 4), priority: 1, archived: true, inProgress: false };
  assert.equal(quickRestoreText(x.panel, x.f, x.root, { literal: true, keep }, dateValue), true);
  assert.equal(x.f.title.value, "Bericht Freitag");
  assert.equal(x.panel.erkannt, 0);
  assert.equal(x.panel.__mcParsed, null);
  assert.equal(x.panel.__mcManualTime, true);
  assert.equal(x.panel.__mcKeep, keep);
  assert.equal(x.f.priority.value, "1");
  assert.equal(x.f.hasDue.checked, true);
  assert.equal(x.attr.has("data-due"), true);
  assert.equal(x.f.dueDate.value, "2027-1-4");
  assert.equal(x.f.dueTime.value, "");
  // ohne Fälligkeit und Merkmale: keine Fälligkeit dazu
  const y = fenster();
  quickRestoreText(y.panel, y.f, y.root, { literal: true }, dateValue);
  assert.equal(y.f.title.value, "Bericht Freitag");
  assert.equal(y.f.hasDue.checked, false);
  assert.equal(y.panel.__mcKeep, null);
  assert.equal(y.f.priority.value, "0");
  // nicht wörtlich: nichts anfassen, der Aufrufer wertet den Titel aus
  const z = fenster();
  assert.equal(quickRestoreText(z.panel, z.f, z.root, { keep }, dateValue), false);
  assert.equal(z.f.hasDue.checked, false);
});
