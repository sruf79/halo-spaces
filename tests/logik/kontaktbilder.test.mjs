// Kontaktbilder mit einem Schalter (extensions.mailcards.contactPhotos): einmalige Übernahme der alten Werte
// („Show Contact Photo“, „Logos from sender websites“, „Photos from the Contacts app“) für alle Kombinationen,
// danach keine alten Werte im Profil; Abfrage der Kontakte-App nur bei eingeschaltetem Schalter
import { test } from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { lade } from "./lader.mjs";

const NEU = "extensions.mailcards.contactPhotos";
const LOGOS = "extensions.mailcards.senderLogos";
const MAC = "extensions.mailcards.macContactPhotos";
const KONTAKTE_APP = "extensions.mailcards.contactsAppQuery";

// je alter Einstellung: nicht gesetzt (undefined), ein, aus
const WERTE = [undefined, true, false];

test("Kontaktbilder: Übernahme beim Update – aus, wenn „Show Contact Photo“ oder die Logos aus waren, sonst ein (27 Fälle)", () => {
  let faelle = 0;
  for (const foto of WERTE) {
    for (const logos of WERTE) {
      for (const mac of WERTE) {
        const prefs = {};
        for (const [k, v] of [[NEU, foto], [LOGOS, logos], [MAC, mac]]) {
          if (v !== undefined) {
            prefs[k] = v;
          }
        }
        const x = lade({ prefs });
        x.migrateContactPhotos();
        const name = `Foto ${foto}, Logos ${logos}, Kontakte-App ${mac}`;
        const soll = !(foto === false || logos === false);
        assert.equal(x.prefs.has(NEU) ? x.prefs.get(NEU) : true, soll, name);
        assert.equal(x.prefs.has(LOGOS), false, `${name}: alter Wert Logos gelöscht`);
        assert.equal(x.prefs.has(MAC), false, `${name}: alter Wert Kontakte-App gelöscht`);
        // ein zweiter Start ändert nichts mehr
        const danach = new Map(x.prefs);
        x.migrateContactPhotos();
        assert.deepEqual(new Map(x.prefs), danach, `${name}: zweiter Start`);
        faelle++;
      }
    }
  }
  assert.equal(faelle, 27);
});

test("Kontaktbilder: ein Schalter in SETTINGS statt der zwei alten, alte Werte in der Liste entfernter Einstellungen", () => {
  const x = lade();
  assert.deepEqual([...x.SETTINGS.contactPhotos], [NEU, "bool", true]);
  assert.equal(x.SETTINGS.senderLogos, undefined);
  assert.equal(x.SETTINGS.macContactPhotos, undefined);
  for (const p of [LOGOS, MAC]) {
    assert.ok(x.OLD_CONTACT_PREFS.includes(p), p);
    assert.ok(x.REMOVED_OPTION_PREFS.includes(p), p);
  }
});

test("Kontaktbilder: Kontakte-App nur bei eingeschaltetem Schalter (und nie im Testprofil)", async () => {
  for (const [prefs, soll] of [[{}, true], [{ [NEU]: false }, false], [{ [KONTAKTE_APP]: false }, false], [{ [NEU]: true }, true]]) {
    const x = lade({ prefs });
    assert.equal(await x.MacPhotos.enabled(), soll, JSON.stringify(prefs));
  }
});

// Am Mac aus- und wieder einschalten: die Fotoliste kommt erst nach dem sofortigen Neuzeichnen; das dabei gemerkte
// „kein Foto“ darf nicht bleiben, wenn der Abgleich mit der Kontakte-App danach „unverändert“ meldet
test("Kontaktbilder: aus, ein, Abgleich „unverändert“ – das Foto im Mailkopf ist da", async () => {
  const MAIL = "anna@example.com";
  const FOTO = "/profil/mail-cards-photos/anna.img";
  const x = lade({ prefs: { [NEU]: true } });
  const { MacPhotos } = x;
  const CardEnhancer = vm.runInContext("CardEnhancer", x.context);
  // Fotoliste lesen dauert: erst nach einem Umlauf da
  let geladen = null;
  MacPhotos.load = () => (geladen = new Promise(r => setTimeout(r, 5)).then(() => {
    MacPhotos.byEmail.set(MAIL, FOTO);
    MacPhotos.version++;
  }));
  let abgleiche = 0;
  MacPhotos.sync = async () => {
    abgleiche++; // „unverändert“: nichts neu laden, keine Meldung an die Zuhörer
  };
  const box = { src: null };
  const doc = { defaultView: { closed: false, gMessage: { author: MAIL } }, querySelector: s => (s == ".mc-hdr-avatar" ? box : null) };
  const avatars = {
    byEmail: new Map(),
    forget() {
      this.byEmail.clear();
    },
  };
  const ich = Object.assign(Object.create(CardEnhancer.prototype), {
    contactPhotos: true,
    avatars,
    windows: new Set(),
    headerDocs: new Set([doc]),
    cardStyle: () => "",
    // wie der Mailkopf: Gemerktes nehmen, sonst nachsehen und merken (auch „kein Foto“)
    fillAvatar(b, hdr) {
      if (!avatars.byEmail.has(hdr.author)) {
        const pfad = MacPhotos.lookup([hdr.author]);
        avatars.byEmail.set(hdr.author, pfad ? { src: pfad } : null);
      }
      b.src = avatars.byEmail.get(hdr.author)?.src ?? null;
    },
  });
  const umschalten = an => {
    x.prefs.set(NEU, an);
    CardEnhancer.prototype.applyContactPhotos.call(ich);
  };
  umschalten(false);
  assert.equal(box.src, null, "aus: kein Foto");
  umschalten(true);
  await geladen;
  await new Promise(r => setTimeout(r, 0));
  assert.equal(abgleiche, 1, "Abgleich nach dem Laden");
  assert.equal(box.src, FOTO, "Foto im Mailkopf nach aus/ein");
  assert.deepEqual(avatars.byEmail.get(MAIL), { src: FOTO }, "kein gemerktes „kein Foto“");
});
