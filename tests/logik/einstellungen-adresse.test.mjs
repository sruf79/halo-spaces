// Einstellungsseite: Adressfeld speichert auch beim Verlassen und Schließen, nicht nur nach der Tipp-Pause
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const src = readFileSync(new URL("../../extension/options/options.js", import.meta.url), "utf8");
const teil = src.match(/^function urlField[\s\S]*?^}\n/m)[0];

function aufbau() {
  const fenster = {};
  const input = { value: "", handlers: {}, addEventListener(n, f) { this.handlers[n] = f; } };
  const status = { textContent: "" };
  const el = (tag) => (tag === "input" ? input : status);
  const window = { addEventListener(n, f) { fenster[n] = f; } };
  const gespeichert = [];
  const urlField = new Function("el", "settings", "t", "window", `${teil}\nreturn urlField;`)(el, {}, (x) => x, window);
  urlField({ key: "x" }, "id", async (v) => { gespeichert.push(v); });
  return { input, fenster, gespeichert };
}

test("Adresse: pagehide direkt nach dem Tippen speichert die Eingabe", async () => {
  const { input, fenster, gespeichert } = aufbau();
  input.value = " https://example.org ";
  input.handlers.input();
  assert.deepEqual(gespeichert, []);
  await fenster.pagehide();
  assert.deepEqual(gespeichert, ["https://example.org"]);
});

test("Adresse: change speichert sofort, danach nicht doppelt", async () => {
  const { input, fenster, gespeichert } = aufbau();
  input.value = "https://a.example";
  input.handlers.input();
  await input.handlers.change();
  await fenster.pagehide();
  assert.deepEqual(gespeichert, ["https://a.example"]);
});

test("Adresse: ohne Eingabe wird beim Schließen nichts gespeichert", async () => {
  const { fenster, gespeichert } = aufbau();
  await fenster.pagehide();
  assert.deepEqual(gespeichert, []);
});
