#!/usr/bin/env python3
"""Mail-Suche auf die Lupe festgehalten (mc-search-lupe): misst nach „Search for <Name>“ im Adressmenü des Mailkopfs
ohne Fokus im Suchfeld, welches Element die graue Fläche breiter als 40 px macht (Board PcBik, Abnahme designer
13.12.2026: bei 1237 px Fenster Feld 82 px statt 40, Fläche unter dem Kalender-Knopf der Today-Pane).

Je Fensterbreite und Zustand („suche“ = nach Search for <Name>, „leer“ = Suche beendet) eine JSON-Zeile mit
Rechtecken (links, rechts, Breite) von li, .live-content, global-search-bar, form, input, Lupe, #mc-caps, #mc-caps-clear,
den berechneten Stilen (box-sizing, padding, inline-size, Variablen --mc-search-lock/-fit/-extra), den Attributen
(mc-search-lupe, mc-search-open, mc-caps), dem Kreuz des Felds (::-moz-search-clear-button) und den Elementen,
die rechts vom li in Höhe der Feldmitte zuoberst liegen (wer überdeckt wen).

  python3 tests/pcbik_messung.py --port 2871 --breiten 1237,1180,1300 [--dark] [--json ~/halo-berichte/pcbik]
"""
import argparse
import glob
import json
import os
import shutil
import subprocess
import sys
import time
import zipfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "tests"))
import halo_test as H  # noqa: E402

MESS = r"""
  const R = el => { if (!el) return null; const r = el.getBoundingClientRect(); const z = v => Math.round(v * 10) / 10; return [z(r.left), z(r.right), z(r.width)]; };
  const S = (el, pseudo, ...p) => { if (!el) return null; try { const s = el.ownerDocument.defaultView.getComputedStyle(el, pseudo || null);
    return Object.fromEntries(p.map(k => [k, s.getPropertyValue(k).trim()])); } catch (e) { return String(e); } };
  const mess = () => {
    const content = d.getElementById("unifiedToolbarContent");
    const li = content?.querySelector(':scope > li[item-id="search-bar"]');
    const live = li?.querySelector(".live-content"), bar = li?.querySelector("global-search-bar"), sr = bar?.shadowRoot;
    const input = sr?.querySelector("input"), form = sr?.querySelector("form"), lupe = sr?.querySelector("#search-button");
    const out = { fenster: w.outerWidth, innen: w.innerWidth,
      attr: { lupeGesperrt: !!content?.hasAttribute("mc-search-lupe"), offen: !!li?.hasAttribute("mc-search-open"), caps: !!bar?.hasAttribute("mc-caps"),
              fokus: !!(sr && input && sr.activeElement == input), wert: input?.value || "" },
      vars: S(li, null, "--mc-search-lock", "--mc-search-fit", "--mc-search-extra", "min-width", "max-width", "flex-basis", "flex-shrink", "overflow"),
      inlineVars: li ? { lock: li.style.getPropertyValue("--mc-search-lock"), fit: li.style.getPropertyValue("--mc-search-fit"), extra: li.style.getPropertyValue("--mc-search-extra") } : null,
      li: R(li), live: R(live), bar: R(bar), form: R(form), input: R(input), lupe: R(lupe),
      caps: R(sr?.getElementById("mc-caps")), capsClear: R(sr?.getElementById("mc-caps-clear")),
      barStil: S(bar, null, "display", "min-inline-size", "inline-size", "overflow", "--mc-caps-w"),
      inputStil: S(input, null, "box-sizing", "inline-size", "padding-inline-start", "padding-inline-end", "border-inline-start-width", "border-inline-end-width", "background-color", "position"),
      kreuz: S(input, "::-moz-search-clear-button", "display", "inline-size", "visibility"),
      lupeStil: S(lupe, null, "inset-inline-start", "inset-inline-end", "inline-size", "padding-inline-start"),
      nachbarn: [], zuoberst: [] };
    // sichtbare Geschwister rechts und links (», Kalender-Knopf der Today-Pane …)
    for (const el of [li?.previousElementSibling, li?.nextElementSibling, li?.nextElementSibling?.nextElementSibling]) {
      if (el) out.nachbarn.push({ el: (el.id || el.getAttribute("item-id") || el.localName), r: R(el), squeezed: el.hasAttribute("mc-squeezed") });
    }
    // wer liegt zuoberst, von der linken Kante des li bis 60 px rechts davon, in Höhe der Feldmitte
    if (li) {
      const r = li.getBoundingClientRect(), y = r.top + r.height / 2;
      for (let x = Math.floor(r.left) + 2; x < r.right + 60; x += 6) {
        const el = d.elementFromPoint(x, y);
        out.zuoberst.push([x, el ? (el.id || el.getAttribute("item-id") || el.className || el.localName) : null]);
      }
    }
    return out; };
"""

SUCHE = H.READING_JS + r"""
  // Today-Pane an (Kalender-Knopf rechts neben dem Suchfeld wie in der Abnahme)
  if (!w.TodayPane?.isVisible) { d.getElementById("calendar_toggle_todaypane_command").doCommand(); await ruhig(1500); }
  const doc = await showMail("Halo Kontakt");
  const menu = doc.getElementById("emailAddressPopup"), from = doc.querySelector("#fromRecipient0");
  (from.querySelector(".recipient-single-line, .recipient-multi-line-name") || from).click();
  await bis(() => menu.state == "open", "Adressmenü offen", 3000);
  const item = doc.getElementById("mcSearchAddressItem");
  menu.activateItem(item); await bis(() => menu.state == "closed", "Adressmenü zu", 3000);
  await bis(() => (d.querySelector("#unifiedToolbarContent global-search-bar")?.value || "") == "paula@example.invalid", "Suche gestartet", 6000);
  await bis(() => !a3.document.documentElement.hasAttribute("mc-search-stage"), "Suche fertig", 10000);
  // Fokus aus dem Suchfeld (Zustand der Abnahme: ohne Fokus)
  a3.threadTree.focus(); await ruhig(2000);
  return 1;"""

LEEREN = r"""
  const bar = d.querySelector("#unifiedToolbarContent global-search-bar");
  bar.dispatchEvent(new w.CustomEvent("search", { detail: "", bubbles: true, composed: true })); bar.reset?.();
  tm.currentAbout3Pane?.threadTree?.focus(); await ruhig(1500); return 1;"""


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--port", type=int, default=2871)
    ap.add_argument("--tb", default=H.DEFAULT_TB)
    ap.add_argument("--xpi")
    ap.add_argument("--breiten", default="1237,1180,1300")
    ap.add_argument("--json")
    ap.add_argument("--dark", action="store_true")
    ap.add_argument("--keep", action="store_true")
    args = ap.parse_args()
    if not args.xpi:
        b = subprocess.run([os.path.join(ROOT, "build.sh")], capture_output=True, text=True, cwd=ROOT)
        if b.returncode:
            sys.exit("build.sh fehlgeschlagen:\n" + b.stderr)
    xpi = args.xpi or max((x for x in glob.glob(os.path.join(ROOT, "dist", "halo-spaces-*.xpi")) if not x.endswith("-atn.xpi")), key=os.path.getmtime)
    with zipfile.ZipFile(xpi) as zf:
        version = json.loads(zf.read("manifest.json"))["version"]
    H.faktisch_setzen(version)
    profile = H.create_profile(xpi, args.port, args.dark, prefix="halo-pcbik-")
    print(f"halo.spaces {version} · Profil {profile}", flush=True)
    proc = H.start_thunderbird(args.tb, profile, None)
    alle = {}
    try:
        if not H.wait_port(args.port):
            sys.exit("Thunderbird hat Marionette nicht geöffnet")
        time.sleep(8)  # wie toolbar_messung.py: Start der Erweiterung abwarten
        m = H.Marionette(args.port)
        m.cmd("WebDriver:SetTimeouts", {"script": 300000})
        m.js("const s = w.screen; w.moveTo(s.availLeft, s.availTop); w.resizeTo(1500, 900); await wait(1200); return 1;")
        for breite in [int(x) for x in args.breiten.split(",")]:
            m.js(f"w.resizeTo({breite}, 900); await until(() => w.outerWidth == {breite}, 3000); await ruhig(1200); await toMail(); return 1;")
            m.js(SUCHE)
            for zustand, vorher in (("suche", None), ("leer", LEEREN)):
                if vorher:
                    m.js(vorher)
                daten = m.js(MESS + " return mess();")
                alle[f"{breite} {zustand}"] = daten
                print(f"{breite} {zustand}: {json.dumps(daten, ensure_ascii=False)}", flush=True)
    finally:
        if args.json:
            os.makedirs(args.json, exist_ok=True)
            with open(os.path.join(args.json, "pcbik.json"), "w") as f:
                json.dump(alle, f, indent=1, ensure_ascii=False)
        H.stop_thunderbird(args.port, proc)
        if not args.keep:
            shutil.rmtree(profile, ignore_errors=True)


if __name__ == "__main__":
    main()
