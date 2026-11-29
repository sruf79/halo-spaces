/* halo.spaces – Quelltext einer Mail: die Namen der Kopfzeilen („From:“,
   „Subject:“ …) bis zur ersten Leerzeile in ein <span class="mc-src-name">,
   damit viewsource.css sie grau zeigen kann. Läuft im Inhaltsprozess als
   JSWindowActor (oberflaeche.js), ändert nur die Darstellung, nicht den Text. */
export class McViewSourceChild extends JSWindowActorChild {
  handleEvent(event) {
    const doc = this.document;
    if (event.type != "DOMContentLoaded" || !doc?.documentURI?.startsWith("view-source:")) {
      return;
    }
    try {
      this.markHeaders(doc);
    } catch (e) {
      console.warn("halo.spaces viewsource", e);
    }
  }

  markHeaders(doc) {
    const root = doc.body;
    if (!root || root.querySelector(".mc-src-name")) {
      return;
    }
    const walker = doc.createTreeWalker(root, 4 /* NodeFilter.SHOW_TEXT */);
    const nodes = [];
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      nodes.push(n);
    }
    // Text am Stück lesen: Zeilenanfänge und Leerzeile (Ende des Kopfes) finden
    let atLineStart = true;
    let seen = 0;
    for (const node of nodes) {
      const text = node.data;
      const parts = [];
      let pos = 0;
      let done = false;
      while (pos <= text.length) {
        const nl = text.indexOf("\n", pos);
        const end = nl == -1 ? text.length : nl;
        const line = text.slice(pos, end);
        if (atLineStart) {
          if (nl != -1 && line.trim() == "" && seen > 0) {
            done = true;
            parts.push([text.slice(pos), false]);
            break;
          }
          const m = /^([A-Za-z0-9-]+:)/.exec(line);
          if (m) {
            parts.push([m[1], true]);
            parts.push([text.slice(pos + m[1].length, nl == -1 ? end : nl + 1), false]);
            seen++;
          } else {
            parts.push([text.slice(pos, nl == -1 ? end : nl + 1), false]);
          }
        } else {
          parts.push([text.slice(pos, nl == -1 ? end : nl + 1), false]);
        }
        if (nl == -1) {
          atLineStart = false;
          break;
        }
        atLineStart = true;
        pos = nl + 1;
        if (pos == text.length) {
          break;
        }
      }
      if (parts.some(([, name]) => name)) {
        const frag = doc.createDocumentFragment();
        for (const [str, name] of parts) {
          if (!str) {
            continue;
          }
          if (name) {
            const span = doc.createElement("span");
            span.className = "mc-src-name";
            span.textContent = str;
            frag.append(span);
          } else {
            frag.append(doc.createTextNode(str));
          }
        }
        node.replaceWith(frag);
      }
      if (done || seen > 200) {
        return;
      }
    }
  }
}
