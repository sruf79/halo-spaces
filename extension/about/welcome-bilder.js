// halo.spaces – Begrüßung: kleine Bilder auf Seite 3 und 4 in der Form der
// Glasröhre (Zeichnung des designers, Fassung 9 vom 24.12.2026). Als
// Zeichnung im Fenster, keine Bilddateien. Was die Bilder zeigen, folgt der
// Auswahl über Merkmale der Seiten (welcome.css: data-fifth, data-glow);
// das Symbol eines Add-ons setzt halofenster.js (--mt-addon-icon).
"use strict";

// ==== Einstellungen der Bilder: Änderungswünsche nur hier ====================
// Farben und Symbole je Bereich wie in der gebauten Röhre: hell als Umriss,
// dunkel gefüllt; schein/innen in Prozent (Lichtformel der Röhre), nah/weit
// der Schein um den Kreis. Die Texte der Seiten 3 und 4 stehen in
// halofenster.js oben (WELCOME_TEXTS), die Übersetzungen in texte.js
const WELCOME_BILDER = {
  bereiche: {
    mail: {
      hell: { symbol: "#0A6FE8", licht: "#3DA5FF", ring: "#2F96FF", schein: 60, innen: 60 },
      dunkel: { symbol: "#4DA3FF", licht: "#0A7CFF", ring: "#67AEFF", schein: 64, innen: 43 },
      farbe: "#0A7CFF", nah: 50, weit: 46,
      umriss: "<rect x=\"3\" y=\"5.500\" width=\"18\" height=\"13\" rx=\"2.600\"/><path d=\"M3.900 7.400 12 13.200l8.100-5.800\"/>",
      gefuellt: "<rect x=\"3\" y=\"5.500\" width=\"18\" height=\"13\" rx=\"2.600\" fill=\"currentColor\"/><path d=\"M4.200 7.600 12 13.200l7.800-5.600\" stroke=\"color-mix(in srgb,#0A7CFF 26%,#444447)\"/>",
    },
    contacts: {
      hell: { symbol: "#12963F", licht: "#3BE36F", ring: "#24BF52", schein: 62, innen: 62 },
      dunkel: { symbol: "#4CCB6E", licht: "#23B84B", ring: "#77D38F", schein: 60, innen: 41 },
      farbe: "#23B84B", nah: 52, weit: 46,
      umriss: "<circle cx=\"12\" cy=\"12\" r=\"8.800\"/><circle cx=\"12\" cy=\"9.600\" r=\"2.700\"/><path d=\"M6.300 18.400c.9-2.500 3-3.800 5.700-3.800s4.800 1.300 5.700 3.800\"/>",
      gefuellt: "<circle cx=\"12\" cy=\"12\" r=\"8.800\" fill=\"currentColor\"/><g fill=\"color-mix(in srgb,#23B84B 26%,#444447)\" stroke=\"none\"><circle cx=\"12\" cy=\"9.700\" r=\"3\"/><path d=\"M6 17.600c.9-2.800 3.100-3.800 6-3.800s5.100 1 6 3.800a8.300 8.300 0 0 1-12 0z\"/></g>",
    },
    calendar: {
      hell: { symbol: "#DB7200", licht: "#FFA84A", ring: "#FF8D16", schein: 66, innen: 66 },
      dunkel: { symbol: "#FFA03A", licht: "#FF8A0A", ring: "#FFB667", schein: 58, innen: 39 },
      farbe: "#FF8A0A", nah: 52, weit: 48,
      umriss: "<rect x=\"3.500\" y=\"5\" width=\"17\" height=\"15.500\" rx=\"2.600\"/><path d=\"M3.500 9.600h17M8 3.200v3.400M16 3.200v3.400\"/><g fill=\"currentColor\" stroke=\"none\"><circle cx=\"8\" cy=\"13.200\" r=\".9\"/><circle cx=\"12\" cy=\"13.200\" r=\".9\"/><circle cx=\"16\" cy=\"13.200\" r=\".9\"/><circle cx=\"8\" cy=\"16.800\" r=\".9\"/><circle cx=\"12\" cy=\"16.800\" r=\".9\"/></g>",
      gefuellt: "<rect x=\"3.500\" y=\"5\" width=\"17\" height=\"15.500\" rx=\"2.600\" fill=\"currentColor\"/><path d=\"M8 3.200v3.400M16 3.200v3.400\"/><path d=\"M5.800 9.600h12.400\" stroke=\"color-mix(in srgb,#FF8A0A 26%,#444447)\"/><g fill=\"color-mix(in srgb,#FF8A0A 26%,#444447)\" stroke=\"none\"><circle cx=\"8\" cy=\"13.200\" r=\"1\"/><circle cx=\"12\" cy=\"13.200\" r=\"1\"/><circle cx=\"16\" cy=\"13.200\" r=\"1\"/><circle cx=\"8\" cy=\"16.800\" r=\"1\"/><circle cx=\"12\" cy=\"16.800\" r=\"1\"/></g>",
    },
    tasks: {
      hell: { symbol: "#E0186F", licht: "#FF7AB3", ring: "#FF509A", schein: 63, innen: 63 },
      dunkel: { symbol: "#FF5C9F", licht: "#FF2D87", ring: "#FF7DB5", schein: 61, innen: 41 },
      farbe: "#FF2D87", nah: 44, weit: 44,
      umriss: "<circle cx=\"12\" cy=\"12\" r=\"8.500\"/><path d=\"m8.200 12.200 2.600 2.600 5-5.400\"/>",
      gefuellt: "<circle cx=\"12\" cy=\"12\" r=\"8.500\" fill=\"currentColor\"/><path d=\"m8.200 12.200 2.600 2.600 5-5.400\" stroke=\"color-mix(in srgb,#FF2D87 26%,#444447)\"/>",
    },
    chat: {
      hell: { symbol: "#9442C8", licht: "#C684FA", ring: "#BC6DF2", schein: 62, innen: 62 },
      dunkel: { symbol: "#C77BF2", licht: "#B050E8", ring: "#CE92F1", schein: 62, innen: 42 },
      farbe: "#B050E8", nah: 44, weit: 44,
      umriss: "<path d=\"M12 4.5c4.7 0 8.5 3 8.5 6.800s-3.800 6.800-8.500 6.800c-.9 0-1.800-.1-2.600-.3L5.300 19.600l1-3.400C4.600 14.900 3.500 13.200 3.500 11.300c0-3.800 3.800-6.800 8.500-6.800z\"/>",
      gefuellt: "<path d=\"M12 4.5c4.7 0 8.5 3 8.5 6.800s-3.800 6.800-8.500 6.800c-.9 0-1.800-.1-2.600-.3L5.300 19.600l1-3.400C4.600 14.900 3.500 13.200 3.500 11.300c0-3.800 3.800-6.800 8.500-6.800z\" fill=\"currentColor\"/>",
    },
    settings: {
      hell: { symbol: "#6E6E73", licht: "#B4C1D6", ring: "#9197A3", schein: 74, innen: 74 },
      dunkel: { symbol: "#A5A5AA", licht: "#8E8E93", ring: "#B9B9BC", schein: 63, innen: 43 },
      farbe: "#8E8E93", nah: 42, weit: 50,
      umriss: "<path d=\"M18.86 10.61 L21.13 10.90 L21.13 13.10 L18.86 13.39 L17.83 15.87 L19.24 17.68 L17.68 19.24 L15.87 17.83 L13.39 18.86 L13.10 21.13 L10.90 21.13 L10.61 18.86 L8.13 17.83 L6.32 19.24 L4.76 17.68 L6.17 15.87 L5.14 13.39 L2.87 13.10 L2.87 10.90 L5.14 10.61 L6.17 8.13 L4.76 6.32 L6.32 4.76 L8.13 6.17 L10.61 5.14 L10.90 2.87 L13.10 2.87 L13.39 5.14 L15.87 6.17 L17.68 4.76 L19.24 6.32 L17.83 8.13Z\"/><circle cx=\"12\" cy=\"12\" r=\"3\"/>",
      gefuellt: "<path d=\"M18.86 10.61 L21.13 10.90 L21.13 13.10 L18.86 13.39 L17.83 15.87 L19.24 17.68 L17.68 19.24 L15.87 17.83 L13.39 18.86 L13.10 21.13 L10.90 21.13 L10.61 18.86 L8.13 17.83 L6.32 19.24 L4.76 17.68 L6.17 15.87 L5.14 13.39 L2.87 13.10 L2.87 10.90 L5.14 10.61 L6.17 8.13 L4.76 6.32 L6.32 4.76 L8.13 6.17 L10.61 5.14 L10.90 2.87 L13.10 2.87 L13.39 5.14 L15.87 6.17 L17.68 4.76 L19.24 6.32 L17.83 8.13Z\" fill=\"currentColor\"/><circle cx=\"12\" cy=\"12\" r=\"3\" fill=\"color-mix(in srgb,#8E8E93 26%,#444447)\" stroke=\"color-mix(in srgb,#8E8E93 26%,#444447)\"/>",
    },
  },
  // Symbole am fünften Platz außer Chat (eine Fassung für hell und dunkel);
  // „ersatz“: Add-on ohne eigenes Symbol
  fuenfter: {
    web: '<circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17M12 3.5c-2.4 2.4-3.6 5.2-3.6 8.5s1.2 6.1 3.6 8.5M12 3.5c2.4 2.4 3.6 5.2 3.6 8.5s-1.2 6.1-3.6 8.5"/>',
    ersatz: '<path d="M9.5 4.5h5v2.2a1.8 1.8 0 1 0 3.6 0V4.5h1.4v5h-2.2a1.8 1.8 0 1 0 0 3.6h2.2v6.4h-5v-2.2a1.8 1.8 0 1 0-3.6 0v2.2H4.5v-5h2.2a1.8 1.8 0 1 0 0-3.6H4.5v-5z"/>',
  },
  // Seite 3: Röhre liegend, sechs Plätze zu 48 px, der fünfte mit Kreis
  seite3: ["mail", "contacts", "calendar", "tasks", "fifth", "settings"],
  // Seite 4: Ausschnitt der Seitenleiste, Röhre stehend (Mail aktiv), rechts
  // Balken als Ordnerliste (eine Zeile ausgewählt) und Nachrichtenbereich
  seite4: {
    bereiche: ["mail", "contacts", "calendar"],
    ordner: [{ top: 14, width: 52, opacity: 0.7 }, { top: 29, selected: true }, { top: 38, width: 84 }, { top: 64, width: 62 }, { top: 90, width: 74 }],
    nachrichten: [{ top: 18, width: 70 }, { top: 32, width: 52 }, { top: 58, width: 64 }, { top: 72, width: 76 }, { top: 98, width: 58 }],
  },
};
// ============================================================================

(() => {
  const SVG = "http://www.w3.org/2000/svg";
  const make = (tag, cls) => {
    const e = document.createElement(tag);
    if (cls) {
      e.className = cls;
    }
    return e;
  };
  // Symbol aus der Tabelle (kein innerHTML: als SVG-Dokument gelesen)
  const symbol = (markup, cls) => {
    const doc = new DOMParser().parseFromString(`<svg xmlns="${SVG}" viewBox="0 0 24 24">${markup}</svg>`, "image/svg+xml");
    const svg = document.importNode(doc.documentElement, true);
    svg.setAttribute("class", cls);
    svg.setAttribute("aria-hidden", "true");
    return svg;
  };
  const place = (name, active) => {
    const b = WELCOME_BILDER.bereiche[name == "fifth" ? "chat" : name];
    const pl = make("div", name == "fifth" ? "pl p5" : "pl");
    const vars = {
      "--c": b.farbe, "--na": `${b.nah}%`, "--we": `${b.weit}%`,
      "--s-hell": b.hell.symbol, "--l-hell": b.hell.licht, "--rg-hell": b.hell.ring, "--st-hell": `${b.hell.schein}%`, "--in-hell": `${b.hell.innen}%`,
      "--s-dunkel": b.dunkel.symbol, "--l-dunkel": b.dunkel.licht, "--rg-dunkel": b.dunkel.ring, "--st-dunkel": `${b.dunkel.schein}%`, "--in-dunkel": `${b.dunkel.innen}%`,
    };
    for (const [k, v] of Object.entries(vars)) {
      pl.style.setProperty(k, v);
    }
    if (active) {
      pl.append(make("span", "lt"), make("span", "kr"));
    }
    const extra = name == "fifth" ? " s-chat" : "";
    pl.append(symbol(b.umriss, "hell" + extra), symbol(b.gefuellt, "dunkel" + extra));
    if (name == "fifth") {
      pl.append(symbol(WELCOME_BILDER.fuenfter.web, "s-web"), make("span", "s-addon"), symbol(WELCOME_BILDER.fuenfter.ersatz, "s-ersatz"));
    }
    return pl;
  };

  // Seite 3
  const p3 = document.getElementById("picture-fifth");
  if (p3) {
    const k3 = make("div", "k3");
    const rq = make("div", "rq");
    WELCOME_BILDER.seite3.forEach((name, i) => {
      const pl = place(name, name == "fifth");
      pl.style.left = `${i * 48}px`;
      rq.append(pl);
    });
    k3.append(rq, make("i", "rq-rand"));
    p3.append(k3);
  }

  // Seite 4
  const p4 = document.getElementById("picture-glow");
  if (p4) {
    const s4 = WELCOME_BILDER.seite4;
    const k4 = make("div", "k4");
    const rt = make("div", "rt");
    s4.bereiche.forEach((name, i) => {
      const pl = place(name, i == 0);
      pl.style.top = `${1 + i * 50}px`;
      rt.append(pl);
    });
    const bars = (cls, list) => {
      const box = make("div", cls);
      for (const r of list) {
        const u = make("u", r.selected ? "w" : "");
        u.style.top = `${r.top}px`;
        if (r.width) {
          u.style.width = `${r.width}px`;
        }
        if (r.opacity) {
          u.style.opacity = String(r.opacity);
        }
        box.append(u);
      }
      return box;
    };
    k4.append(rt, make("b", "rt-kante"), make("div", "rs4"), bars("ls", s4.ordner), bars("in", s4.nachrichten));
    p4.append(k4);
  }
})();
