// Mail: Archivieren einer Karte der Konversation – Ergebnis abwarten (je Thunderbird-Fassung) und Fehlermeldung
import { test } from "node:test";
import assert from "node:assert/strict";
import { lade } from "./lader.mjs";

const { archiveResult, archiveErrorId } = lade();
const ok = status => status === 0;

// bis Thunderbird 162: das Promise meldet nur den Aufbau, das Kopieren endet in onStopCopy und oncomplete
const alt = status => ({
  oncomplete: null,
  onStopCopy() {
    this.oncomplete();
  },
  async archiveMessages() {
    setTimeout(() => this.onStopCopy(status), 5);
  },
});

test("Konversation: ab 163 gilt das Promise selbst", async () => {
  await archiveResult({ archiveMessages: async () => {} }, [1], ok);
  await assert.rejects(archiveResult({ archiveMessages: async () => { throw new Error("nein"); } }, [1], ok), /nein/);
});

test("Konversation: bis 162 zählt erst das Ende des Kopierens", async () => {
  await archiveResult(alt(0), [1], ok);
  await assert.rejects(archiveResult(alt(7), [1], ok), { result: 7 });
});

test("Konversation: Fehler beim Aufbau und beim Ordner anlegen lehnt ab statt zu hängen", async () => {
  await assert.rejects(archiveResult({ oncomplete: null, async archiveMessages() { throw new Error("Aufbau"); } }, [1], ok), /Aufbau/);
  const ordner = {
    oncomplete: null,
    async continueBatch() {
      throw new Error("Ordner");
    },
    async archiveMessages() {
      setTimeout(() => this.continueBatch(), 5);
    },
  };
  await assert.rejects(archiveResult(ordner, [1], ok), /Ordner/);
});

test("Konversation: ohne Promise (ESR) bleibt es beim alten Verhalten, „läuft schon“ lehnt ab", async () => {
  assert.equal(archiveResult({ oncomplete: null, archiveMessages() {} }, [1], ok), null);
  await assert.rejects(archiveResult({ archiveMessages() { throw new Error("running"); } }, [1], ok), /running/);
});

test("Konversation: Fluent-Schlüssel der Meldung wie Thunderbird", () => {
  assert.equal(archiveErrorId(5, 5), "archive-folder-missing");
  assert.equal(archiveErrorId(4, 5), "archive-message-error");
  assert.equal(archiveErrorId(undefined, undefined), "archive-message-error");
});
