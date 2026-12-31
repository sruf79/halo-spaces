// Mail: Bedingungen der Suche und Ordnerauswahl für „Markiert“ (extension/api/mailkarten.js), Schild im Mailkopf (mail.js)
import { test } from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { lade } from "./lader.mjs";

const klasse = () => {
  const l = lade();
  return { l, Klasse: vm.runInContext("EnhancerMailkarten", l.context) };
};
// Ci-Werte als Namen, damit die Bedingungen lesbar sind
const namen = l => {
  const self = new Proxy({}, { get: (_t, k) => String(k) });
  l.context.Ci.nsMsgSearchAttrib = self;
  l.context.Ci.nsMsgSearchOp = self;
};
const session = () => ({ createTerm: () => ({ value: {} }) });
const kurz = terms => Array.from(terms, t => [t.attrib, t.value.str ?? (t.value.date ? "Datum" : ""), t.booleanAnd]);

test("Suche: freier Text in Betreff, Absender, Empfänger und Text als ODER-Gruppe", () => {
  const { l, Klasse } = klasse();
  namen(l);
  const terms = Klasse.prototype.searchTerms.call({}, session(), "halo", true, []);
  assert.deepEqual(kurz(terms), [["Subject", "halo", true], ["Sender", "halo", false], ["ToOrCC", "halo", false], ["Body", "halo", false]]);
  assert.equal(terms[0].beginsGrouping, true);
  assert.equal(terms[3].endsGrouping, true);
});

test("Suche: ohne Text nur Kopfzeilen; ein Datum kommt als weitere Möglichkeit dazu", () => {
  const { l, Klasse } = klasse();
  namen(l);
  const terms = Klasse.prototype.searchTerms.call({}, session(), "12.10.2026", false, []);
  assert.deepEqual(kurz(terms).map(t => t[0]), ["Subject", "Sender", "ToOrCC", "Date"]);
  assert.equal(terms[3].value.date, new Date(2026, 9, 12).getTime() * 1000);
  assert.equal(Klasse.prototype.searchTerms.call({}, session(), "", true, []).length, 0);
});

test("Suche: Person mit zwei Adressen ist eine eigene Gruppe nach dem Text, der Anhangname steht zuletzt", () => {
  const { l, Klasse } = klasse();
  namen(l);
  const filter = [
    { kind: "attachment", value: "plan.pdf" },
    { kind: "person", field: "from", value: "a@x.at", addresses: ["b@x.at"] },
  ];
  const anhang = { attrib: "Custom", value: {}, booleanAnd: true };
  const terms = Klasse.prototype.searchTerms.call({ attachmentTerm: () => anhang }, session(), "x", false, filter);
  assert.equal(terms.at(-1), anhang);
  assert.deepEqual(kurz(terms).slice(3, 5), [["Sender", "a@x.at", true], ["Sender", "b@x.at", false]]);
  assert.equal(terms[3].beginsGrouping, true);
  assert.equal(terms[4].endsGrouping, true);
});

test("„Markiert“: ohne Entwürfe, Vorlagen und Postausgang; bei Gmail nur „Alle Nachrichten“", () => {
  const { l, Klasse } = klasse();
  const F = { Drafts: 1, Templates: 2, Queue: 4, Archive: 8 };
  l.context.Ci.nsMsgFolderFlags = F;
  const gmail = {}, anderes = {};
  const mk = (name, server, flags = 0, URI = `imap://u@imap.example/${name}`, eltern = "") => ({ name, server, flags, URI, parent: { name: eltern } });
  const g = "imap://u@imap.gmail.com/";
  const scope = [
    mk("INBOX", gmail, 0, g + "INBOX"),
    mk("Alle", gmail, F.Archive, g + "%5BGmail%5D/Alle", "[Gmail]"),
    mk("Wichtig", gmail, 0, g + "%5BGmail%5D/Wichtig", "[Gmail]"),
    mk("Eingang", anderes),
    mk("Archiv", anderes, F.Archive),
    mk("Entwurf", anderes, F.Drafts),
    mk("Vorlagen", anderes, F.Templates),
    mk("Ausgang", anderes, F.Queue),
  ];
  const out = Klasse.prototype.starredScope.call({ searchScope: () => scope });
  assert.deepEqual(Array.from(out, f => f.name), ["Alle", "Eingang", "Archiv"]);
});

test("Schild im Mailkopf: Farbe aus Thunderbirds style wird zu Fläche und Schrift, ohne Farbe bleibt der Eintrag", () => {
  const l = lade();
  const apply = vm.runInContext("tagShieldApply", l.context);
  const li = bg => {
    const props = {}, attrs = [];
    return { props, attrs, style: { backgroundColor: bg, setProperty: (k, v) => (props[k] = v) }, setAttribute: k => attrs.push(k) };
  };
  const rot = li("rgb(255, 0, 0)"), ohne = li("");
  apply({ querySelectorAll: () => [rot, ohne] });
  assert.equal(Object.keys(rot.props).length, 6);
  assert.match(rot.props["--mc-tag-fl-l"], /^#[0-9A-F]{6}$/);
  assert.deepEqual(rot.attrs, ["data-mc-tag-schild"]);
  assert.deepEqual(ohne.props, {});
  assert.deepEqual(ohne.attrs, []);
});

test("Suche: ohne Angabe auch der Text, ein Anhang-Begriff nur bei Anhang-Eingrenzung, ein Tag, den es nicht gibt, ist kein Datum", () => {
  const { l, Klasse } = klasse();
  namen(l);
  let anhang = 0;
  const terms = Klasse.prototype.searchTerms.call({ attachmentTerm: () => anhang++ }, session(), "31.4.2026", undefined, [{ kind: "subject", value: "a" }]);
  assert.deepEqual(kurz(terms).map(t => t[0]), ["Subject", "Sender", "ToOrCC", "Body", "Subject"]);
  assert.equal(anhang, 0);
});
