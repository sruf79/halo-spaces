/* halo.spaces – Import und Archiv (Teil der Experiment-API mailCards).
 *
 * Lädt implementation.js an der alten Stelle in dieselbe Umgebung (gemeinsamer
 * globaler Bereich der Experiment-API): PstFs und PstImport (Outlook-Datendatei
 * lesen) sowie ArchiveAccount und hookArchiveAccount (Konto lokal archivieren)
 * stehen danach dort direkt zur Verfügung. Zur Ladezeit nur Namen nutzen, die
 * vorher schon da sind; Namen aus implementation.js (tr, log …) erst zur
 * Laufzeit. Reihe „Code: implementation.js in Module zerlegen“ 4/8.
 */
// Outlook-Datendatei (PST) lesen und als Kopie importieren (Mails nach Lokale
// Ordner/<Name der Datei>, Ordnerbaum wie in der Datei). Bibliothek pst-extractor (MIT), gebündelt in
// vendor/pst (Herkunft und Lizenzen dort in SOURCE.md). Die Datei wird
// stückweise über Thunderbird gelesen, nicht ganz in den Speicher geladen.
const PstFs = {
  files: new Map(),
  next: 3,
  openSync(path) {
    const file = Cc["@mozilla.org/file/local;1"].createInstance(Ci.nsIFile);
    file.initWithPath(path);
    const fis = Cc["@mozilla.org/network/file-input-stream;1"].createInstance(Ci.nsIFileInputStream);
    fis.init(file, 0x01, 0, 0);
    const bin = Cc["@mozilla.org/binaryinputstream;1"].createInstance(Ci.nsIBinaryInputStream);
    bin.setInputStream(fis);
    const fd = this.next++;
    this.files.set(fd, { fis, bin, seek: fis.QueryInterface(Ci.nsISeekableStream), size: file.fileSize });
    return fd;
  },
  readSync(fd, buffer, offset, length, position) {
    const f = this.files.get(fd);
    const len = Math.max(0, Math.min(length, f.size - position));
    if (!len) {
      return 0;
    }
    f.seek.seek(Ci.nsISeekableStream.NS_SEEK_SET, position);
    const ab = new ArrayBuffer(len);
    const got = f.bin.readArrayBuffer(len, ab);
    buffer.set(new Uint8Array(ab, 0, got), offset);
    return got;
  },
  closeSync(fd) {
    this.files.get(fd)?.fis.close();
    this.files.delete(fd);
  },
};
const PstImport = {
  lib: null,
  load() {
    if (!this.lib) {
      globalThis.__haloPstFs = PstFs;
      const scope = {};
      Services.scriptloader.loadSubScript("resource://mailcards/vendor/pst/pst-extractor.js", scope);
      this.lib = scope.HaloPST;
    }
    return this.lib;
  },
  // Kopf einer Outlook-Datendatei („!BDN“): unterscheidet „keine PST“ von
  // „PST, die die Bibliothek nicht lesen kann“
  isPst(path) {
    try {
      const fd = PstFs.openSync(path);
      try {
        const head = new Uint8Array(4);
        PstFs.readSync(fd, head, 0, 4, 0);
        return String.fromCharCode(...head) == "!BDN";
      } finally {
        PstFs.closeSync(fd);
      }
    } catch {
      return false;
    }
  },
  // Datei öffnen: { pst, close }. Scheitert die Bibliothek schon beim Öffnen,
  // schließt sie die Datei nicht (unter Windows blieb sie dann gesperrt) –
  // close() schließt sicher alles, was die Bibliothek beim Öffnen dieser Datei
  // geöffnet hat, aber nichts einer später geöffneten zweiten Datei (sonst
  // las die zweite Datei nach „Zurück“ und neuer Wahl nichts mehr)
  openFile(path) {
    const lib = this.load();
    const firstFd = PstFs.next;
    let endFd = Infinity;
    const closeAll = () => {
      for (const fd of [...PstFs.files.keys()].filter(fd => fd >= firstFd && fd < endFd)) {
        try {
          PstFs.closeSync(fd);
        } catch {} // gewollt: Datei schon geschlossen, übrige laufen weiter
      }
    };
    let pst;
    try {
      pst = new lib.PSTFile(path);
    } catch (e) {
      closeAll();
      throw e;
    } finally {
      endFd = PstFs.next;
    }
    return {
      pst,
      close() {
        try {
          pst.close();
        } catch {} // gewollt: Datei schon geschlossen, closeAll räumt den Rest auf
        closeAll();
      },
    };
  },
  // Ordnerbaum { name, count, cls, children, ref }. Grenzen für Tiefe und
  // Ordnerzahl; ein Ordner, dessen Unterordner nicht lesbar sind, fehlt nur
  // selbst (die Bibliothek scheitert an manchen neueren PSTs aus Office 365 –
  // vorher hing sie dabei endlos, siehe tools/pst-bundle/fix.py). broken an der
  // Wurzel: so viele Unterordner fehlen (mindestens einer je nicht lesbarer Liste),
  // auch die jenseits der Grenzen
  scan(pst) {
    let n = 0, broken = 0;
    const MAX_DEPTH = 30, MAX_FOLDERS = 10000;
    const walk = (folder, depth) => {
      let subs = [];
      try {
        subs = folder.hasSubfolders ? folder.getSubFolders() : [];
      } catch (e) {
        broken += Math.max(1, Number(folder?.subfoldersTable?.rowCount) || 0);
        log("pst folder error", String(e).slice(0, 160));
      }
      if (depth > MAX_DEPTH) {
        broken += subs.length;
        return [];
      }
      const out = [];
      for (const [i, sub] of subs.entries()) {
        let search = false;
        try {
          search = sub.getNodeType?.() == 3;
        } catch {} // gewollt: Knotenart unlesbar, gilt als gewöhnlicher Ordner
        if (search) {
          continue; // Suchordner: seine Mails liegen in den anderen Ordnern, die Bibliothek liefert hier nie welche
        }
        if (n >= MAX_FOLDERS) {
          broken += subs.length - i;
          break;
        }
        n++;
        let cls = "";
        try {
          cls = sub.containerClass || "";
        } catch {} // gewollt: Art des Ordners unlesbar, gilt als Mailordner
        out.push({ name: sub.displayName || "?", count: sub.contentCount || 0, cls, ref: sub,
          children: walk(sub, depth + 1) });
      }
      return out;
    };
    const root = { name: "", count: 0, cls: "", children: walk(pst.getRootFolder(), 0) };
    if (!n && broken) {
      throw new Error("pst: folder tree unreadable");
    }
    root.broken = broken;
    return root;
  },
  // Ordnerbaum als Liste: [{ name, count, depth }], Gesamtzahl der Mails
  read(path) {
    const file = this.openFile(path);
    try {
      const folders = [];
      let total = 0;
      const flat = (list, depth) => {
        for (const f of list) {
          total += f.count;
          folders.push({ name: f.name, count: f.count, depth });
          flat(f.children, depth + 1);
        }
      };
      flat(this.scan(file.pst).children, 0);
      return { name: file.pst.getMessageStore?.()?.displayName || "", folders, total };
    } finally {
      file.close();
    }
  },

  // ---- Bausteine für den Import (reine Funktionen, Logik-Tests in tests/logik/pst.test.mjs)

  // Art eines Ordners nach seiner Klasse; ohne Klasse wie ein Mailordner
  kind(cls) {
    cls = String(cls || "");
    if (!cls || /^IPF\.(Note|Imap)(\.|$)/.test(cls)) {
      return "mail";
    }
    if (/^IPF\.Contact(\.|$)/.test(cls)) {
      return "contacts";
    }
    if (/^IPF\.Appointment(\.|$)/.test(cls)) {
      return "calendar";
    }
    if (/^IPF\.Task(\.|$)/.test(cls)) {
      return "tasks";
    }
    return "other";
  },
  // was importiert wird: Mailordner ohne leere Zweige, ohne Such- und
  // Systemordner; eine einzelne leere Hülle ohne Klasse oben („Top of Personal
  // Folders“, „Root - Mailbox“/„IPM_SUBTREE“) fällt weg. Kontakte, Kalender, Aufgaben:
  // alle Ordner dieser Art mit Inhalt. Liegt ein Mailordner unter einem davon, entsteht
  // der Ordner darüber leer (ref fehlt: seine Einträge sind keine Mails)
  plan(root) {
    const prune = node => {
      const children = mails(node.children);
      const own = this.kind(node.cls) == "mail" ? node : { ...node, count: 0, ref: null };
      return own.count > 0 || children.length ? { ...own, children } : null;
    };
    const mails = list => (list || []).filter(c => this.kind(c.cls) != "other").map(prune).filter(Boolean);
    let top = mails(root.children);
    while (top.length == 1 && !top[0].count && !top[0].cls && top[0].children.length) {
      top = top[0].children;
    }
    const mail = [];
    const flat = (list, depth, path) => {
      for (const n of list) {
        const p = [...path, n.name];
        mail.push({ name: n.name, count: n.count, depth, path: p, node: n });
        flat(n.children, depth + 1, p);
      }
    };
    flat(top, 0, []);
    const out = { mail, contacts: [], calendar: [], tasks: [] };
    const other = list => {
      for (const n of list || []) {
        const k = this.kind(n.cls);
        if (out[k] && k != "mail" && n.count > 0) {
          out[k].push({ name: n.name, count: n.count, node: n });
        }
        other(n.children);
      }
    };
    other(root.children);
    return out;
  },
  // Ordnername in Lokale Ordner (ohne Schrägstriche und Zeilenumbrüche)
  folderName(name) {
    return String(name || "").replace(/[\/\\\r\n\t]+/g, "-").replace(/^\.+/, "").trim().slice(0, 120) || "Outlook";
  },
  // Zielordner in Lokale Ordner: derselbe Name wie beim ersten Import, aber nie
  // ein Sonderordner (Papierkorb, Posteingang, Postausgang …), sonst landete eine
  // Datei „Trash.pst“ im Papierkorb. folders: [{ names (Name, Anzeigename,
  // Dateiname), special }] der Ordner auf oberster Ebene
  targetName(name, folders) {
    const base = this.folderName(name);
    const low = s => String(s || "").toLowerCase();
    const taken = n => (folders || []).some(f => f.special && f.names.some(x => low(x) == low(n)));
    let out = base;
    for (let i = 1; taken(out) && i < 100; i++) {
      out = i == 1 ? `${base} (Outlook)` : `${base} (Outlook ${i})`;
    }
    return out;
  },
  // Ordner auf oberster Ebene der Lokalen Ordner für targetName()
  get SPECIAL() {
    const F = Ci.nsMsgFolderFlags;
    return F.Inbox | F.Drafts | F.Trash | F.SentMail | F.Templates | F.Junk | F.Archive | F.Queue | F.Virtual;
  },
  topFolders(root) {
    const out = [];
    try {
      for (const f of root?.subFolders || []) {
        let leaf = "";
        try {
          leaf = f.filePath?.leafName || "";
        } catch {} // gewollt: Ordner ohne Datei, Name reicht
        out.push({ names: [f.name, folderPlainName(f), leaf], special: !!f.getFlag(this.SPECIAL) });
      }
    } catch {} // gewollt: Ordner nicht lesbar, mit den bisher gefundenen weiter
    return out;
  },
  // kurzer, fester Fingerabdruck eines Textes (für erzeugte Message-IDs und UIDs)
  hash(s, rounds = 2) {
    s = String(s);
    let out = "";
    for (let r = 0; r < rounds; r++) {
      let h = (0x811c9dc5 ^ (r * 0x9e3779b9)) >>> 0;
      for (let i = 0; i < s.length; i++) {
        h = Math.imul(h ^ s.charCodeAt(i), 0x01000193) >>> 0;
      }
      out += h.toString(16).padStart(8, "0");
    }
    return out;
  },
  uuid(s) {
    const h = this.hash(s, 4);
    return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20, 32)}`;
  },
  bare(id) {
    return String(id || "").trim().replace(/^</, "").split(/[\s>]/)[0];
  },
  email(...candidates) {
    for (const c of candidates) {
      const e = String(c || "").trim().replace(/^<|>$/g, "");
      if (/^[^\s@<>"]+@[^\s@<>"]+$/.test(e)) {
        return e;
      }
    }
    return "";
  },
  // Text als Bytefolge (je Zeichen ein Byte 0–255), UTF-8
  utf8(s) {
    s = String(s ?? "");
    return unescape(encodeURIComponent(s.toWellFormed ? s.toWellFormed() : s));
  },
  bin(data) {
    if (typeof data == "string") {
      return data;
    }
    const parts = [];
    for (let i = 0; i < (data?.length || 0); i += 0x8000) {
      parts.push(String.fromCharCode.apply(null, data.subarray ? data.subarray(i, i + 0x8000) : data.slice(i, i + 0x8000)));
    }
    return parts.join("");
  },
  b64(bin) {
    const A = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    const out = [];
    for (let i = 0; i < bin.length; i += 3) {
      const n = (bin.charCodeAt(i) << 16) | ((bin.charCodeAt(i + 1) || 0) << 8) | (bin.charCodeAt(i + 2) || 0);
      out.push(A[(n >> 18) & 63] + A[(n >> 12) & 63] + (i + 1 < bin.length ? A[(n >> 6) & 63] : "=") + (i + 2 < bin.length ? A[n & 63] : "="));
    }
    return out.join("");
  },
  // Base64 in Zeilen zu 76 Zeichen
  b64lines(bin) {
    const s = this.b64(bin), lines = [];
    for (let i = 0; i < s.length; i += 76) {
      lines.push(s.slice(i, i + 76));
    }
    return lines.join("\r\n");
  },
  // Kopfzeilen-Wert nach RFC 2047 (nur wenn nötig)
  word(s) {
    s = String(s ?? "").replace(/[\r\n]+/g, " ");
    if (/^[\x20-\x7e]*$/.test(s)) {
      return s;
    }
    const words = [];
    let cur = "";
    for (const ch of s) {
      const b = this.utf8(ch);
      if (cur.length + b.length > 45) {
        words.push(cur);
        cur = "";
      }
      cur += b;
    }
    if (cur) {
      words.push(cur);
    }
    return words.map(w => `=?UTF-8?B?${this.b64(w)}?=`).join("\r\n ");
  },
  addr(a) {
    const email = this.email(a?.email);
    const name = String(a?.name ?? "").replace(/[\r\n]+/g, " ").trim();
    if (!name || name.toLowerCase() == email.toLowerCase()) {
      return email;
    }
    const n = /^[\x20-\x7e]*$/.test(name)
      ? (/[()<>@,;:\\".[\]]/.test(name) ? `"${name.replace(/[\\"]/g, "\\$&")}"` : name)
      : this.word(name);
    return `${n} <${email}>`;
  },
  rfcDate(d) {
    if (!d || typeof d.getTime != "function" || isNaN(d.getTime())) {
      return "";
    }
    const p = n => String(n).padStart(2, "0");
    return `${["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][d.getUTCDay()]}, ${d.getUTCDate()} ` +
      `${["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][d.getUTCMonth()]} ${d.getUTCFullYear()} ` +
      `${p(d.getUTCHours())}:${p(d.getUTCMinutes())}:${p(d.getUTCSeconds())} +0000`;
  },
  // Kopfzeilen aus dem Original (transportMessageHeaders): [[Name, Wert]],
  // Fortsetzungszeilen bleiben am Wert
  headers(raw) {
    const out = [];
    for (const line of String(raw || "").split(/\r?\n/)) {
      if (!line) {
        if (out.length) {
          break;
        }
        continue;
      }
      if (/^[ \t]/.test(line) && out.length) {
        out[out.length - 1][1] += `\r\n${line}`;
      } else {
        const m = /^([!-9;-~]+):[ \t]?(.*)$/.exec(line);
        if (m) {
          out.push([m[1], m[2]]);
        }
      }
    }
    return out;
  },
  KEEP: ["from", "sender", "reply-to", "to", "cc", "bcc", "subject", "date", "in-reply-to", "references"],
  // Mail als RFC-822-Text. d: { headers (Original-Kopf, optional), from: { name,
  // email }, to, cc, bcc: [{ name, email }], subject, date, messageId, inReplyTo,
  // text, html, attachments: [{ name, type, data (Bytes), cid, message (d) }] }.
  // Kopfzeilen aus dem Original gehen vor; Inhalte als Base64, Zeilenende CRLF
  mime(d, depth = 0) {
    const keep = new Map();
    for (const [n, v] of this.headers(d.headers)) {
      if (this.KEEP.includes(n.toLowerCase()) && !keep.has(n.toLowerCase())) {
        keep.set(n.toLowerCase(), `${n}: ${v}`);
      }
    }
    const head = [];
    const put = (k, line) => {
      if (keep.has(k)) {
        head.push(keep.get(k));
      } else if (line) {
        head.push(line);
      }
    };
    const list = l => (l || []).map(a => this.addr(a)).filter(Boolean).join(",\r\n ");
    put("from", d.from && (this.addr(d.from) || null) && `From: ${this.addr(d.from)}`);
    put("sender");
    put("reply-to");
    put("to", list(d.to) && `To: ${list(d.to)}`);
    put("cc", list(d.cc) && `Cc: ${list(d.cc)}`);
    put("bcc", list(d.bcc) && `Bcc: ${list(d.bcc)}`);
    put("subject", `Subject: ${this.word(d.subject || "")}`);
    put("date", this.rfcDate(d.date) && `Date: ${this.rfcDate(d.date)}`);
    if (this.bare(d.messageId)) {
      head.push(`Message-ID: <${this.bare(d.messageId)}>`);
    }
    put("in-reply-to", this.bare(d.inReplyTo) && `In-Reply-To: <${this.bare(d.inReplyTo)}>`);
    put("references");
    head.push("MIME-Version: 1.0");
    const body = this.body(d, depth);
    return `${[...head, ...body.head].join("\r\n")}\r\n\r\n${body.text}\r\n`;
  },
  body(d, depth) {
    let count = 0;
    const part = (type, bin, extra = []) => ({ head: [`Content-Type: ${type}`, "Content-Transfer-Encoding: base64", ...extra], text: this.b64lines(bin) });
    const multi = (sub, parts) => {
      const b = `----=_halo_${depth}_${sub}_${count++}`;
      return { head: [`Content-Type: multipart/${sub}; boundary="${b}"`],
        text: `${parts.map(p => `--${b}\r\n${p.head.join("\r\n")}\r\n\r\n${p.text}\r\n`).join("")}--${b}--` };
    };
    const text = d.text ? part("text/plain; charset=UTF-8", this.utf8(d.text)) : null;
    // (eine Angabe im HTML wie charset=Windows-1252 passte nach dem Umschreiben nicht mehr)
    const html = d.html ? part("text/html; charset=UTF-8", this.utf8(String(d.html).replace(/(<meta\b[^>]*?charset=)(["']?)[\w.:-]+/gi, "$1$2utf-8"))) : null;
    const main = text && html ? multi("alternative", [text, html]) : html || text || part("text/plain; charset=UTF-8", "");
    const atts = (d.attachments || []).map(a => {
      // (ein halbes Emoji im Namen ließe encodeURIComponent werfen, und die ganze Mail fehlte)
      const raw = String(a.name || "attachment");
      const name = (raw.toWellFormed ? raw.toWellFormed() : raw).replace(/[\r\n\t"\\]+/g, "_");
      const ascii = /^[\x20-\x7e]*$/.test(name);
      const fn = ascii ? `filename="${name}"` : `filename*=UTF-8''${encodeURIComponent(name).replace(/['()*]/g, c => `%${c.charCodeAt(0).toString(16).toUpperCase()}`)}`;
      if (a.message && depth < 3) {
        return { head: ["Content-Type: message/rfc822", `Content-Disposition: attachment; ${fn}`], text: this.mime(a.message, depth + 1).replace(/\r\n$/, "") };
      }
      const type = /^[\w.+-]+\/[\w.+-]+$/.test(a.type || "") ? a.type.toLowerCase() : "application/octet-stream";
      const cid = this.bare(a.cid);
      return part(`${type}; name="${ascii ? name : this.word(name)}"`, this.bin(a.data || ""),
        [`Content-Disposition: ${cid && a.inline ? "inline" : "attachment"}; ${fn}`, ...(cid ? [`Content-ID: <${cid}>`] : [])]);
    });
    return atts.length ? multi("mixed", [main, ...atts]) : main;
  },
  valid(d) {
    return !!d && typeof d.getTime == "function" && !isNaN(d.getTime());
  },
  // Kalendertag eines Zeitpunkts: Outlook speichert Geburtstage, ganztägige
  // Termine und Aufgaben als Mitternacht der Ortszeit (in UTC) oder als
  // Mitternacht UTC. Ist der Zeitpunkt Mitternacht in der Zeitzone des Rechners,
  // gilt dieser Tag (auch ab UTC+13 und bei UTC−12); sonst ergibt der Zuschlag
  // von 12 Stunden für beide Arten denselben Tag
  day(d) {
    const p = n => String(n).padStart(2, "0");
    if (d.getHours() == 0 && d.getMinutes() == 0 && d.getSeconds() == 0) {
      return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}`;
    }
    const x = new Date(d.getTime() + 12 * 3600e3);
    return `${x.getUTCFullYear()}${String(x.getUTCMonth() + 1).padStart(2, "0")}${String(x.getUTCDate()).padStart(2, "0")}`;
  },
  nextDay(day) {
    const x = new Date(Date.UTC(+day.slice(0, 4), +day.slice(4, 6) - 1, +day.slice(6, 8) + 1));
    return `${x.getUTCFullYear()}${String(x.getUTCMonth() + 1).padStart(2, "0")}${String(x.getUTCDate()).padStart(2, "0")}`;
  },
  utc(d) {
    return d.toISOString().replace(/[-:]/g, "").replace(/\.\d+/, "");
  },
  // Text in vCard und iCalendar (Rückstrich, Komma, Semikolon, Zeilenumbruch)
  esc(v) {
    return String(v ?? "").replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
  },
  // reiner Text aus RTF (Outlook speichert manchen Text nur so). Ohne Formatierung; Tabellen der Schriften, Farben
  // und Vorlagen, Bilder und alle „\*“-Gruppen fallen weg. Wirft nie: Unlesbares ergibt ""
  rtfText(rtf) {
    rtf = String(rtf || "");
    if (!rtf.startsWith("{\\rtf") || rtf.length > 5e6) {
      return "";
    }
    const SKIP = new Set(["fonttbl", "colortbl", "stylesheet", "info", "pict", "object", "header", "footer", "headerl",
      "headerr", "headerf", "footerl", "footerr", "footerf", "generator", "listtable", "listoverridetable", "rsidtbl",
      "themedata", "colorschememapping", "datastore", "latentstyles", "xmlnstbl", "fldinst"]);
    const SIGN = { emspace: " ", enspace: " ", qmspace: " ", par: "\n", line: "\n", sect: "\n", row: "\n", tab: "\t", cell: "\t", emdash: "—", endash: "–",
      lquote: "‘", rquote: "’", ldblquote: "“", rdblquote: "”", bullet: "•" };
    // Windows-1252 für 0x80–0x9F (Anführungszeichen, Gedankenstriche, Euro), sonst Latin-1
    const W = "€\u0081‚ƒ„…†‡ˆ‰Š‹Œ\u008dŽ\u008f\u0090‘’“”•–—˜™š›œ\u009džŸ";
    // Zeichensätze, die der TextDecoder unter anderem Namen kennt
    const NAMES = { 932: "shift_jis", 936: "gbk", 949: "euc-kr", 950: "big5", 10000: "macintosh", 65001: "utf-8" };
    const out = [], stack = [];
    let skip = false, off = false, uc = 1, wide = 0, drop = 0, cp = "windows-1252", bytes = [];
    // Fehlt dem letzten Zeichen in bytes (932, 936, 949, 950: ein oder zwei Bytes) noch das zweite? Es steht oft als
    // gewöhnliches Zeichen da: „\'83A“
    const half = () => {
      let i = 0;
      while (wide && i < bytes.length) {
        i += bytes[i] > 0x80 && !(wide == 932 && bytes[i] >= 0xa0 && bytes[i] <= 0xdf) ? 2 : 1;
      }
      return i > bytes.length;
    };
    // gesammelte \'xx-Bytes im Zeichensatz der Datei (auch Mehrbyte-Zeichensätze)
    const flush = () => {
      if (!bytes.length) {
        return;
      }
      let t;
      try {
        t = new TextDecoder(cp).decode(new Uint8Array(bytes));
      } catch {
        // gewollt: kein TextDecoder oder unbekannter Zeichensatz → Windows-1252 von Hand (0x80–0x9F), sonst Latin-1
        t = bytes.map(b => (b >= 0x80 && b <= 0x9f ? W[b - 0x80] : String.fromCharCode(b))).join("");
      }
      out.push(t);
      bytes = [];
    };
    const re = /\\([a-zA-Z]+)(-?\d+)? ?|\\'([0-9a-fA-F]{2})|\\([^a-zA-Z'])|([{}])|[\r\n]+|([^\\{}\r\n]+)/g;
    for (let m; (m = re.exec(rtf));) {
      const [, word, num, hex, sym, brace, text] = m;
      if (brace == "{") {
        flush();
        stack.push([skip, off, uc]);
      } else if (brace == "}") {
        flush();
        [skip, off, uc] = stack.pop() || [false, false, 1];
      } else if (word) {
        if (word == "bin") {
          break; // Rohdaten: Klammern zählen danach nicht mehr – aufhören, das Bisherige gilt
        }
        if (SKIP.has(word)) {
          skip = true;
        } else if (word == "htmlrtf") {
          off = num !== "0"; // in RTF verpacktes HTML: Teile nur für die RTF-Anzeige auslassen
        } else if (word == "ansicpg" && num) {
          cp = NAMES[num] || `windows-${num}`;
          wide = [932, 936, 949, 950].includes(+num) ? +num : 0;
        } else if (word == "uc" && num) {
          uc = Math.max(0, +num);
        } else if (word == "u" && num) {
          flush();
          if (!skip && !off) {
            out.push(String.fromCharCode(+num < 0 ? +num + 65536 : +num));
          }
          drop = uc; // so viele Ersatzzeichen folgen
        } else if (SIGN[word] && !skip && !off) {
          flush();
          out.push(SIGN[word]);
        }
      } else if (hex) {
        if (drop) {
          drop--;
        } else if (!skip && !off) {
          bytes.push(parseInt(hex, 16));
        }
      } else if (sym && !skip && !off && "\\{}".includes(sym) && half()) {
        bytes.push(sym.charCodeAt(0));
      } else if (sym == "_") {
        // geschützter Bindestrich
        if (!skip && !off) {
          flush();
          out.push("-");
        }
      } else if (sym) {
        if (sym == "*") {
          skip = true;
        } else if (!skip && !off) {
          flush();
          out.push(sym == "~" ? " " : sym == "\n" || sym == "\r" ? "\n" : "\\{}".includes(sym) ? sym : "");
        }
      } else if (text && !skip && !off) {
        let cut = Math.min(drop, text.length);
        if (!drop && half()) {
          bytes.push(text.charCodeAt(0));
          cut = 1;
          drop = 1;
        }
        flush();
        drop -= cut;
        out.push(text.slice(cut));
      }
    }
    flush();
    return out.join("").replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
  },
  // Text eines Elements: der reine Text, sonst aus dem RTF
  plain(msg) {
    const text = msg.body == null ? "" : String(msg.body);
    if (text.trim()) {
      return text;
    }
    try {
      const fromRtf = this.rtfText(msg.bodyRTF);
      if (fromRtf) {
        // nur zählen und selten schreiben (log: höchstens 2000 Zeilen je Sitzung)
        const n = (this.rtfOnly = (this.rtfOnly || 0) + 1);
        if ([1, 10, 100, 1000, 10000, 100000].includes(n)) {
          log("pst items with text from rtf so far", n);
        }
        return fromRtf;
      }
    } catch (e) {
      log("pst rtf error", String(e).slice(0, 160));
    }
    return text;
  },
  // Kontakt als vCard 4.0 (wie Thunderbird sie speichert). c: { uid, display,
  // first, last, middle, prefix, suffix, nick, emails, org, dept, title,
  // phones: [[Art, Nummer]], adr: { work, home: { pobox, street, city, region,
  // zip, country } }, birthday, anniversary, url, note }
  vcard(c) {
    const e = v => this.esc(v);
    const L = ["BEGIN:VCARD", "VERSION:4.0"];
    if (c.uid) {
      L.push(`UID:${c.uid}`);
    }
    const emails = [...new Set((c.emails || []).map(x => this.email(x)).filter(Boolean))];
    const fn = c.display || [c.prefix, c.first, c.middle, c.last, c.suffix].filter(Boolean).join(" ") || c.org || emails[0] || "";
    L.push(`FN:${e(fn)}`);
    if (c.first || c.last || c.middle || c.prefix || c.suffix) {
      L.push(`N:${[c.last, c.first, c.middle, c.prefix, c.suffix].map(e).join(";")}`);
    }
    if (c.nick) {
      L.push(`NICKNAME:${e(c.nick)}`);
    }
    emails.forEach((x, i) => L.push(`EMAIL${i ? "" : ";PREF=1"}:${x}`));
    for (const [type, num] of c.phones || []) {
      if (String(num || "").trim()) {
        L.push(`TEL;TYPE=${type};VALUE=TEXT:${e(String(num).trim())}`);
      }
    }
    for (const type of ["work", "home"]) {
      const a = c.adr?.[type];
      if (a && [a.pobox, a.street, a.city, a.region, a.zip, a.country].some(Boolean)) {
        L.push(`ADR;TYPE=${type}:${[a.pobox, "", a.street, a.city, a.region, a.zip, a.country].map(e).join(";")}`);
      }
    }
    if (c.org || c.dept) {
      L.push(`ORG:${[c.org, c.dept].filter((x, i) => x || !i).map(e).join(";")}`);
    }
    if (c.title) {
      L.push(`TITLE:${e(c.title)}`);
    }
    if (this.valid(c.birthday)) {
      L.push(`BDAY;VALUE=DATE:${this.day(c.birthday)}`);
    }
    if (this.valid(c.anniversary)) {
      L.push(`ANNIVERSARY;VALUE=DATE:${this.day(c.anniversary)}`);
    }
    if (c.url) {
      L.push(`URL:${e(c.url)}`);
    }
    if (c.note) {
      L.push(`NOTE:${e(c.note)}`);
    }
    L.push("END:VCARD");
    return `${L.join("\r\n")}\r\n`;
  },
  // Wiederholung eines Serientermins aus der Outlook-Struktur
  // (PidLidAppointmentRecur, [MS-OXOCAL] 2.2.1.44): { rule (RRULE ohne Ende),
  // count, until (letzter Tag), day (erster Tag), startMin, endMin (Minuten ab
  // Mitternacht des ersten Tages, Ortszeit), exdays (gelöschte Tage) } oder null,
  // wenn sich die Regel nicht abbilden lässt (dann bleibt es ein einzelner Termin).
  // Geänderte Einzeltermine bleiben an ihrem ursprünglichen Platz in der Serie
  recur(bytes) {
    const b = bytes && bytes.length != null ? bytes : null;
    if (!b || b.length < 50) {
      return null;
    }
    let pos = 0;
    const u16 = () => {
      if (pos + 2 > b.length) {
        throw new Error("recur: zu kurz");
      }
      pos += 2;
      return b[pos - 2] | (b[pos - 1] << 8);
    };
    const u32 = () => (u16() + u16() * 0x10000) >>> 0;
    const minDay = min => {
      const d = new Date(min * 60000 - 11644473600000);
      return `${d.getUTCFullYear()}${String(d.getUTCMonth() + 1).padStart(2, "0")}${String(d.getUTCDate()).padStart(2, "0")}`;
    };
    const DAYS = ["SU", "MO", "TU", "WE", "TH", "FR", "SA"];
    const mask = m => DAYS.filter((_, i) => m & (1 << i)).join(",");
    try {
      u16(); u16();
      const freq = u16(), type = u16(), calType = u16();
      u32();
      const period = u32();
      u32();
      let spec = 0, nth = 0;
      if ([1, 2, 4].includes(type)) {
        spec = u32();
      } else if (type == 3) {
        spec = u32();
        nth = u32();
      } else if (type != 0) {
        return null; // (Hidschri-Kalender)
      }
      const endType = u32(), count = u32(), firstDow = u32();
      const deleted = Array.from({ length: Math.min(u32(), 5000) }, () => u32());
      const modified = Array.from({ length: Math.min(u32(), 5000) }, () => u32());
      const startDate = u32(), endDate = u32();
      u32(); u32();
      const startMin = u32(), endMin = u32();
      // ursprüngliche Tage der geänderten Einzeltermine (ExceptionInfo)
      const moved = new Set();
      try {
        const n = u16();
        for (let i = 0; i < n; i++) {
          u32(); u32();
          moved.add(minDay(u32()));
          const flags = u16();
          for (const [bit, kind] of [[1, "s"], [2, 4], [4, 4], [8, 4], [16, "s"], [32, 4], [64, 4], [128, 4], [256, 4]]) {
            if (flags & bit) {
              if (kind == "s") {
                // erst lesen, dann vorschieben: „pos += u16()“ verlöre den
                // Vorschub des Lesens (pos wird vor dem Aufruf gemerkt)
                u16();
                const len = u16();
                pos += len;
              } else {
                pos += kind;
              }
            }
          }
        }
      } catch {
        modified.forEach(m => moved.add(minDay(m)));
      }
      if (calType || !period || startMin > 1440 || endMin < startMin) {
        return null;
      }
      const day = minDay(startDate);
      const wkst = firstDow < 7 ? `;WKST=${DAYS[firstDow]}` : "";
      let rule;
      if (freq == 0x200a && type == 0) {
        if (period % 1440) {
          return null;
        }
        rule = `FREQ=DAILY;INTERVAL=${period / 1440}`;
      } else if ((freq == 0x200b || freq == 0x200a) && type == 1 && mask(spec)) {
        rule = `FREQ=WEEKLY;INTERVAL=${period};BYDAY=${mask(spec)}${wkst}`;
      } else if ((freq == 0x200c || freq == 0x200d) && [2, 3, 4].includes(type)) {
        const yearly = freq == 0x200d || period % 12 == 0;
        const month = yearly ? `;BYMONTH=${+day.slice(4, 6)}` : "";
        const which = type == 2 ? (spec >= 1 && spec <= 31 ? `;BYMONTHDAY=${spec}` : null)
          : type == 4 ? ";BYMONTHDAY=-1"
          : mask(spec) && nth >= 1 && nth <= 5 ? `;BYDAY=${mask(spec)};BYSETPOS=${nth == 5 ? -1 : nth}` : null;
        if (!which) {
          return null;
        }
        rule = yearly ? `FREQ=YEARLY;INTERVAL=${Math.max(1, period / 12)}${month}${which}` : `FREQ=MONTHLY;INTERVAL=${period}${which}`;
      } else {
        return null;
      }
      return { rule, day, startMin, endMin,
        count: endType == 0x2022 && count > 0 ? count : 0,
        until: endType == 0x2021 ? minDay(endDate) : "",
        exdays: [...new Set(deleted.map(minDay))].filter(d => !moved.has(d)).sort() };
    } catch {
      return null;
    }
  },
  // Ortszeit „YYYYMMDD“ + Minuten als iCalendar-Zeit (ohne Zone)
  wall(day, min) {
    const x = new Date(Date.UTC(+day.slice(0, 4), +day.slice(4, 6) - 1, +day.slice(6, 8), 0, min));
    return x.toISOString().replace(/[-:]/g, "").replace(/\.\d+Z$/, "");
  },
  // dieselbe Ortszeit in der Zone tz als UTC-Zeitpunkt
  wallUtc(day, min, tz) {
    return new Date(zoneInstant(tz, wallDateAt(+day.slice(0, 4), +day.slice(4, 6) - 1, +day.slice(6, 8), 0, min)));
  },
  // Termin als VEVENT. e: { uid, summary, start, end, allDay, location,
  // description, free, recur (siehe recur()), tzid (Zone für Serien) }; ohne
  // gültigen Beginn leer
  vevent(e) {
    if (!this.valid(e.start) && !e.recur) {
      return "";
    }
    const L = ["BEGIN:VEVENT", `UID:${e.uid}`, `DTSTAMP:${this.utc(this.valid(e.start) ? e.start : new Date(0))}`, `SUMMARY:${this.esc(e.summary)}`];
    const r = e.recur;
    if (r) {
      const end = r.count ? `;COUNT=${r.count}` : "";
      if (e.allDay) {
        const days = Math.max(1, Math.round((r.endMin - r.startMin) / 1440));
        L.push(`DTSTART;VALUE=DATE:${r.day}`, `DTEND;VALUE=DATE:${this.wall(r.day, days * 1440).slice(0, 8)}`,
          `RRULE:${r.rule}${end}${r.until ? `;UNTIL=${r.until}` : ""}`);
        if (r.exdays.length) {
          L.push(`EXDATE;VALUE=DATE:${r.exdays.join(",")}`);
        }
      } else {
        const tz = e.tzid ? `;TZID=${e.tzid}` : "";
        const until = !r.until ? "" : e.tzid ? this.utc(this.wallUtc(r.until, r.startMin, e.tzid)) : this.wall(r.until, r.startMin);
        L.push(`DTSTART${tz}:${this.wall(r.day, r.startMin)}`, `DTEND${tz}:${this.wall(r.day, r.endMin)}`,
          `RRULE:${r.rule}${end}${until ? `;UNTIL=${until}` : ""}`);
        if (r.exdays.length) {
          L.push(`EXDATE${tz}:${r.exdays.map(d => this.wall(d, r.startMin)).join(",")}`);
        }
      }
    } else if (e.allDay) {
      const start = this.day(e.start);
      let end = this.valid(e.end) ? this.day(e.end) : "";
      if (!end || end <= start) {
        end = this.nextDay(start);
      }
      L.push(`DTSTART;VALUE=DATE:${start}`, `DTEND;VALUE=DATE:${end}`);
    } else {
      L.push(`DTSTART:${this.utc(e.start)}`, `DTEND:${this.utc(this.valid(e.end) && e.end >= e.start ? e.end : e.start)}`);
    }
    if (e.location) {
      L.push(`LOCATION:${this.esc(e.location)}`);
    }
    if (e.description) {
      L.push(`DESCRIPTION:${this.esc(e.description)}`);
    }
    L.push(`TRANSP:${e.free ? "TRANSPARENT" : "OPAQUE"}`, "END:VEVENT");
    return `${L.join("\r\n")}\r\n`;
  },
  // Aufgabe als VTODO. t: { uid, summary, start, due, done, completed,
  // percent (0–1), description }
  vtodo(t) {
    const L = ["BEGIN:VTODO", `UID:${t.uid}`, `SUMMARY:${this.esc(t.summary)}`];
    const start = this.valid(t.start) ? this.day(t.start) : "";
    const due = this.valid(t.due) ? this.day(t.due) : "";
    if (start) {
      L.push(`DTSTART;VALUE=DATE:${start}`);
    }
    if (due && (!start || due >= start)) {
      L.push(`DUE;VALUE=DATE:${due}`);
    }
    if (t.done) {
      L.push("STATUS:COMPLETED", "PERCENT-COMPLETE:100");
      if (this.valid(t.completed)) {
        L.push(`COMPLETED:${this.utc(t.completed)}`);
      }
    } else if (t.percent > 0 && t.percent < 1) {
      L.push(`PERCENT-COMPLETE:${Math.round(t.percent * 100)}`);
    }
    if (t.description) {
      L.push(`DESCRIPTION:${this.esc(t.description)}`);
    }
    L.push("END:VTODO");
    return `${L.join("\r\n")}\r\n`;
  },

  // ---- Lesen aus der PST (Bibliothek) in die einfachen Daten oben

  // Elemente eines Ordners nacheinander (Fehler: { error }, fehlen mehrere Elemente, mit ihrer Zahl n). Die Bibliothek
  // überspringt Nichtlesbares still; gezählt wird deshalb, wie viele Elemente der Ordner meldet und wie viele kamen
  *items(folder, convert) {
    try {
      folder.moveChildCursorTo(0);
    } catch {} // gewollt: leerer Ordner hat keinen Anfang, unten endet das Lesen
    const total = folder.contentCount || 0;
    const max = total + 100;
    for (let i = 0; i < max; i++) {
      let item;
      try {
        item = folder.getNextChild();
      } catch (e) {
        // der Rest des Ordners ist nicht lesbar: als Fehler melden, damit der
        // Ordner nicht als vollständig gilt („Not copied“)
        log("pst item error", String(e).slice(0, 160));
        yield { error: true };
        return;
      }
      if (!item) {
        if (i < total) {
          log("pst items missing", total - i);
          yield { error: true, n: total - i };
        }
        return;
      }
      try {
        const out = convert(item);
        // Verteilerlisten kommen nicht mit: melden statt still weglassen
        yield out || !/^IPM\.DistList/i.test(item.messageClass || "") ? out : { error: true };
      } catch (e) {
        log("pst item error", String(e).slice(0, 160));
        yield { error: true };
      }
    }
  },
  // Kontakt, Termin oder Aufgabe, die an einer Mail hängen, als Datei (vCard bzw. iCalendar);
  // alles andere und alles nicht Lesbare: null (dann wie bisher als Mail)
  itemFile(inner, store, base) {
    try {
      const cls = String(inner.messageClass || "");
      if (/^IPM\.Contact/i.test(cls)) {
        const c = this.contactOf(inner, store);
        return c ? { name: `${base}.vcf`, type: "text/vcard", data: this.utf8(this.vcard(c)) } : null;
      }
      const x = /^IPM\.Appointment/i.test(cls) ? this.eventOf(inner, store) : /^IPM\.Task/i.test(cls) ? this.taskOf(inner, store) : null;
      const part = x && (x.task ? this.vtodo(x) : this.vevent(x));
      return part ? { name: `${base}.ics`, type: "text/calendar",
        data: this.utf8(`BEGIN:VCALENDAR\r\nVERSION:2.0\r\nPRODID:-//halo.spaces//PST//EN\r\n${part}END:VCALENDAR\r\n`) } : null;
    } catch (e) {
      log("pst embedded item error", String(e).slice(0, 160));
      return null;
    }
  },
  // Mail aus der PST. lost: so viele Anhänge und eingebettete Mails (auch in
  // eingebetteten Mails) waren nicht lesbar und fehlen in der Kopie
  mailOf(msg, store, depth = 0) {
    const s = v => (v == null ? "" : String(v));
    const date = msg.clientSubmitTime || msg.messageDeliveryTime || null;
    const to = [], cc = [], bcc = [];
    for (let i = 0; i < (msg.numberOfRecipients || 0); i++) {
      try {
        const r = msg.getRecipient(i);
        if (r) {
          ({ 1: to, 2: cc, 3: bcc }[r.recipientType] || []).push({ name: s(r.displayName), email: this.email(r.smtpAddress, r.emailAddress) });
        }
      } catch {} // Kandidat fürs Protokoll: ein Empfänger fehlt in der importierten Mail
    }
    const attachments = [];
    let lost = 0;
    const count = msg.numberOfAttachments || 0;
    if (!count) {
      // die Bibliothek meldet auch bei nicht lesbarer Anhangsliste 0: nachfragen (wie viele fehlen, ist dann
      // unbekannt, mindestens einer)
      try {
        msg.processAttachments?.();
      } catch (e) {
        lost++;
        log("pst attachment error", String(e).slice(0, 160));
      }
    }
    for (let i = 0; i < count; i++) {
      try {
        const a = msg.getAttachment(i);
        const name = s(a.longFilename || a.filename || a.displayName) || "attachment";
        // 5: eingebettete Nachricht (weitergeleitete Mail als Anhang; auch Kontakt, Termin, Aufgabe). Nur
        // einmal abrufen: der Abruf stellt die Unterknoten des Anhangs um, ein zweiter liefert nichts
        if (a.attachMethod == 5) {
          const inner = depth < 3 && a.embeddedPSTMessage;
          if (!inner) {
            throw new Error(depth < 3 ? "embedded message unreadable" : "embedded message too deep");
          }
          const base = name.replace(/\.(msg|eml)$/i, "") || "attachment";
          // Kontakt als vCard, Termin und Aufgabe als iCalendar (als Mail gingen Telefon, Zeiten usw. verloren)
          const file = this.itemFile(inner, store, base);
          if (file) {
            attachments.push(file);
            continue;
          }
          const message = this.mailOf(inner, store, depth + 1);
          attachments.push({ name: `${base}.eml`, message });
          lost += message.lost;
          continue;
        }
        const stream = a.fileInputStream;
        const len = stream ? Number(stream.length) : 0;
        // ohne Daten: nur ein wirklich leerer Anhang bleibt (filesize wirft, wenn die Daten fehlen); ein Verweis
        // oder Objekt (attachMethod über 1) ohne Daten ist keine leere Datei
        if (!len && (a.filesize > 0 || (!stream && a.attachMethod > 1))) {
          throw new Error("attachment without data");
        }
        const data = new Uint8Array(len);
        if (len) {
          stream.read(data);
        }
        attachments.push({ name, type: s(a.mimeTag), data, cid: s(a.contentId), inline: !!a.contentId && !!msg.bodyHTML });
      } catch (e) {
        lost++;
        log("pst attachment error", String(e).slice(0, 160));
      }
    }
    let flagged = false;
    try {
      flagged = msg.getIntItem(0x1090) == 2; // PidTagFlagStatus: 2 = markiert
    } catch {} // gewollt: Markierung fehlt in der Mail, gilt als nicht markiert
    const html = s(msg.bodyHTML);
    const subject = s(msg.subject);
    return {
      headers: s(msg.transportMessageHeaders), subject, date,
      from: { name: s(msg.senderName || msg.sentRepresentingName), email: this.email(msg.senderEmailAddress, msg.sentRepresentingEmailAddress) },
      to, cc, bcc, text: html.trim() ? s(msg.body) : this.plain(msg), html, attachments, lost,
      messageId: this.bare(msg.internetMessageId) || `pst.${this.hash(`${store}|${s(msg.descriptorNodeId)}|${subject}|${date?.getTime?.()}`)}@halo.spaces`,
      inReplyTo: s(msg.inReplyToId), read: !!msg.isRead, flagged,
    };
  },
  contactOf(c, store) {
    if (!/^IPM\.Contact/i.test(c.messageClass || "")) {
      return null; // (Verteilerlisten u. Ä.)
    }
    const s = v => (v == null ? "" : String(v).trim());
    return {
      uid: this.uuid(`${store}|contact|${s(c.descriptorNodeId)}|${s(c.displayName)}`),
      display: s(c.displayName), first: s(c.givenName), last: s(c.surname), middle: s(c.middleName),
      prefix: s(c.displayNamePrefix), suffix: s(c.generation), nick: s(c.nickname),
      emails: [c.email1EmailAddress, c.email2EmailAddress, c.email3EmailAddress].map(x => this.email(x)).filter(Boolean),
      org: s(c.companyName), dept: s(c.departmentName), title: s(c.title),
      phones: [["work", c.businessTelephoneNumber], ["home", c.homeTelephoneNumber], ["cell", c.mobileTelephoneNumber],
        ["fax", c.businessFaxNumber || c.homeFaxNumber || c.primaryFaxNumber], ["pager", c.pagerTelephoneNumber],
        ["voice", c.primaryTelephoneNumber || c.otherTelephoneNumber]].filter(([, n]) => s(n)).map(([t, n]) => [t, s(n)]),
      adr: {
        work: { pobox: s(c.workAddressPostOfficeBox || c.businessPoBox), street: s(c.workAddressStreet || c.businessAddressStreet),
          city: s(c.workAddressCity || c.businessAddressCity), region: s(c.workAddressState || c.businessAddressStateOrProvince),
          zip: s(c.workAddressPostalCode || c.businessPostalCode), country: s(c.workAddressCountry || c.businessAddressCountry) },
        home: { pobox: s(c.homeAddressPostOfficeBox), street: s(c.homeAddressStreet), city: s(c.homeAddressCity),
          region: s(c.homeAddressStateOrProvince), zip: s(c.homeAddressPostalCode), country: s(c.homeAddressCountry) },
      },
      birthday: c.birthday, anniversary: c.anniversary, url: s(c.businessHomePage || c.personalHomePage), note: this.plain(c).trim(),
    };
  },
  eventOf(a, store) {
    if (!/^IPM\.Appointment/i.test(a.messageClass || "")) {
      return null; // (Antworten auf Einladungen u. Ä.)
    }
    const s = v => (v == null ? "" : String(v));
    return {
      uid: this.uuid(`${store}|event|${s(a.descriptorNodeId)}|${s(a.subject)}|${a.startTime?.getTime?.()}`),
      summary: s(a.subject), start: a.startTime, end: a.endTime, allDay: !!a.subType, location: s(a.location),
      description: this.plain(a), free: a.busyStatus == 0, recur: this.recurOf(a),
    };
  },
  recurOf(a) {
    try {
      return a.isRecurring ? this.recur(a.recurrenceStructure) : null;
    } catch (e) {
      log("pst recurrence error", String(e).slice(0, 160));
      return null;
    }
  },
  taskOf(t, store) {
    if (!/^IPM\.Task/i.test(t.messageClass || "")) {
      return null;
    }
    const s = v => (v == null ? "" : String(v));
    return {
      uid: this.uuid(`${store}|task|${s(t.descriptorNodeId)}|${s(t.subject)}`), task: true,
      summary: s(t.subject), start: t.taskStartDate, due: t.taskDueDate, done: !!t.isTaskComplete,
      completed: t.taskDateCompleted, percent: Number(t.percentComplete) || 0, description: this.plain(t),
    };
  },
  // was der Assistent und der Import brauchen: { name, mail: [{ name, count,
  // depth, path, items() }], contacts: [{ name, count, items() }], calendar:
  // [{ name, count, items() }] (Termine und Aufgaben) } – items() liefert die
  // Einträge nacheinander; broken: so viele Ordner waren nicht lesbar
  source(pst, name) {
    const root = this.scan(pst);
    const plan = this.plan(root);
    const wrap = (list, conv) => list.map(f => ({ name: f.name, count: f.count, depth: f.depth, path: f.path,
      items: () => (f.node.ref ? this.items(f.node.ref, x => conv(x, name)) : []) }));
    return { name, broken: root.broken, mail: wrap(plan.mail, (m, n) => this.mailOf(m, n)), contacts: wrap(plan.contacts, (c, n) => this.contactOf(c, n)),
      calendar: [...wrap(plan.calendar, (a, n) => this.eventOf(a, n)), ...wrap(plan.tasks, (t, n) => this.taskOf(t, n))] };
  },
  // Anzahl je Teil (für Übersicht und Auswahl)
  counts(source) {
    const sum = list => (list || []).reduce((a, f) => a + (f.count || 0), 0);
    return { mail: sum(source.mail), contacts: sum(source.contacts), calendar: sum(source.calendar) };
  },

  // ---- Import in Lokale Ordner/<Name der Datei>

  running: null,
  copyFile(path, dest, flags) {
    return new Promise(resolve => {
      const file = Cc["@mozilla.org/file/local;1"].createInstance(Ci.nsIFile);
      file.initWithPath(path);
      // meldet Thunderbird das Ende nie, wirkt „Anhalten“ trotzdem (wie ArchiveAccount.copy)
      const { setTimeout, clearTimeout } = ArchiveAccount.timers();
      let t = null;
      const end = ok => {
        clearTimeout(t);
        resolve(ok);
      };
      const tick = () => {
        if (this.running?.stop) {
          end(false);
        } else {
          t = setTimeout(tick, 500);
        }
      };
      t = setTimeout(tick, 500);
      MailServices.copy.copyFileMessage(file, dest, null, false, flags, "", {
        QueryInterface: ChromeUtils.generateQI(["nsIMsgCopyServiceListener"]),
        onStartCopy() {}, onProgress() {}, setMessageKey() {}, getMessageId() {},
        onStopCopy: status => end(Components.isSuccessCode(status)),
        OnStartCopy() {}, OnProgress() {}, SetMessageKey() {}, GetMessageId() {},
        OnStopCopy: status => end(Components.isSuccessCode(status)),
      }, null);
    });
  },
  async addMessage(d, dest) {
    let path = null;
    try {
      path = await IOUtils.createUniqueFile(PathUtils.tempDir, "halo-pst.eml", 0o600);
      await IOUtils.writeUTF8(path, this.mime(d));
      const flags = (d.read ? Ci.nsMsgMessageFlags.Read : 0) | (d.flagged ? Ci.nsMsgMessageFlags.Marked : 0);
      return await this.copyFile(path, dest, flags);
    } catch (e) {
      log("pst import error", String(e).slice(0, 160));
      return false;
    } finally {
      if (path) {
        await IOUtils.remove(path).catch(() => {}); // gewollt: Datei im Temp-Ordner bleibt höchstens liegen
      }
    }
  },
  // Elemente eines Ordners aus source (Funktion oder Liste)
  list(f) {
    return typeof f.items == "function" ? f.items() : f.items || [];
  },
  // source (siehe source()) als Kopie importieren: Mails nach Lokale Ordner,
  // Kontakte in ein eigenes Adressbuch, Termine und Aufgaben in einen eigenen
  // Kalender (je mit dem Namen der Datei). Ein zweiter Lauf überspringt, was
  // schon da ist (Mails nach Message-ID, Kontakte und Termine nach UID)
  async run(source, win, status = () => {}, progress = () => {}, parts = { mail: true, contacts: true, calendar: true }) {
    if (this.running) {
      return null;
    }
    const job = { stop: false, folders: 0, copied: 0, skipped: 0, failedMessages: 0, failed: [], done: [],
      lostAttachments: 0, lostFolders: Number(source.broken) || 0,
      contacts: { added: 0, skipped: 0, failed: 0 }, events: { added: 0, skipped: 0, failed: 0 } };
    this.running = job;
    // jeder Text auch in den Baustein unten in der Seitenleiste (statusbaustein.js), mit klarem Ende
    const dialog = status;
    status = text => {
      dialog(text);
      StatusBaustein.melden("import", { text });
    };
    StatusBaustein.melden("import", { start: true });
    try {
      if (parts.mail && source.mail?.length) {
        await this.runMail(job, source, win, status, progress, parts.folders);
      }
      if (parts.contacts && !job.stop && this.counts(source).contacts) {
        status(tr("Importing {folder}…", { folder: tr("Contacts") }));
        await this.runContacts(job, source, win);
      }
      if (parts.calendar && !job.stop && this.counts(source).calendar) {
        status(tr("Importing {folder}…", { folder: tr("Calendar") }));
        await this.runCalendar(job, source, win);
      }
      return job;
    } finally {
      this.running = null;
      StatusBaustein.melden("import", { text: tr(job.stop ? "Import stopped." : "Import finished."), stopp: true });
      this.flushStatus();
    }
  },
  // Statusleiste der Hauptfenster leeren: Thunderbird zeigt jede Meldung mindestens 750 ms und stellt bis zu zehn
  // weitere in eine Schlange; der Import ist schneller, die Leiste nannte sonst noch Sekunden lang den vorigen Ordner,
  // auch nach dem Ende
  flushStatus() {
    for (const w of Services.wm.getEnumerator("mail:3pane")) {
      try {
        const fb = w.MsgStatusFeedback;
        if (Array.isArray(fb?._statusQueue)) {
          fb._statusQueue.length = 0;
          fb.showStatusString("");
        }
      } catch (e) {
        log("pst status error", String(e).slice(0, 160));
      }
    }
  },
  // Kurz an die Oberfläche abgeben (der Assistent bleibt bedienbar). Über einen Zeitgeber, der an keinem Fenster
  // hängt, statt über den des Assistenten: wird dessen Tab bzw. Fenster geschlossen, feuert sein Zeitgeber nie, der Import hinge und bliebe für
  // die Sitzung gesperrt
  pause() {
    const { setTimeout: later } = ChromeUtils.importESModule("resource://gre/modules/Timer.sys.mjs");
    return new Promise(r => later(r, 0));
  },
  // Lokale Ordner (ohne sie – neues Profil, nur Konten – legt Thunderbird sie erst bei Bedarf an)
  localRoot() {
    let server = null;
    try {
      server = MailServices.accounts.localFoldersServer;
    } catch {} // gewollt: Lokale Ordner fehlen noch, werden unten angelegt
    if (!server) {
      MailServices.accounts.createLocalMailAccount();
      server = MailServices.accounts.localFoldersServer;
    }
    return server.rootFolder;
  },
  // folders: Pfade der gewählten Ordner (path.join("\u0000")); ohne Angabe alle.
  // Nicht gewählte Ordner über einem gewählten entstehen leer, damit der Baum stimmt
  async runMail(job, source, win, status, progress, folders = null) {
    const chosen = folders && new Set(folders);
    const key = f => f.path.join("\u0000");
    const needed = f => !chosen || chosen.has(key(f)) || [...chosen].some(k => k.startsWith(`${key(f)}\u0000`));
    const local = this.localRoot();
    const target = await ArchiveAccount.child(local, this.targetName(source.name, this.topFolders(local)));
    if (!target) {
      job.failed.push(source.name);
      return;
    }
    job.target = target;
    const dests = new Map();
    for (const f of source.mail) {
      if (job.stop) {
        break;
      }
      if (!needed(f)) {
        continue;
      }
      const parent = f.path.length > 1 ? dests.get(f.path.slice(0, -1).join("\u0000")) : target;
      const dest = parent && await ArchiveAccount.child(parent, this.folderName(f.name));
      if (!dest) {
        job.failed.push(f.name);
        progress(f, { state: "failed", copied: 0, total: f.count });
        continue;
      }
      dests.set(f.path.join("\u0000"), dest);
      if (chosen && !chosen.has(key(f))) {
        continue;
      }
      job.folders++;
      const there = ArchiveAccount.messages(dest);
      if (!there) {
        // Zielordner nicht lesbar: nichts kopieren, sonst käme alles ein zweites Mal hinein (wie beim Archiv)
        log("pst target unreadable", f.name);
        job.failed.push(f.name);
        progress(f, { state: "failed", copied: 0, total: f.count });
        continue;
      }
      const have = new Set(there.map(h => h.messageId));
      let mine = 0, failed = 0;
      this.flushStatus();
      status(tr("Importing {folder}…", { folder: f.name }));
      progress(f, { state: "busy", copied: 0, total: f.count });
      for (const d of this.list(f)) {
        if (job.stop) {
          break;
        }
        const id = this.bare(d?.messageId);
        if (!d) {
          continue;
        } else if (d.error) {
          failed += d.n || 1;
        } else if (id && have.has(id)) {
          job.skipped++;
        } else if (await this.addMessage(d, dest)) {
          id && have.add(id);
          job.copied++;
          job.lostAttachments += Number(d.lost) || 0;
          mine++;
        } else if (!job.stop) {
          failed++; // (angehalten, ohne dass Thunderbird das Ende meldete: nicht gescheitert)
        }
        progress(f, { state: "busy", copied: mine, total: f.count });
        // (der Assistent bleibt bedienbar, auch wenn ein Ordner lang ist)
        await PstImport.pause();
      }
      job.failedMessages += failed;
      if (failed) {
        job.failed.push(f.name);
      }
      job.done.push({ name: f.name, path: f.path, dest, source: f.count });
      progress(f, { state: failed ? "failed" : job.stop ? "stopped" : "done", copied: mine, total: f.count, imported: dest.getTotalMessages(false) });
    }
  },
  // Kontakte in das Adressbuch <Name der Datei> (neu, oder das vom letzten Import)
  async runContacts(job, source, win) {
    const { VCardUtils } = ChromeUtils.importESModule("resource:///modules/VCardUtils.sys.mjs");
    const name = source.name;
    let book = MailServices.ab.directories.find(d => d.dirName == name && d.dirType == Ci.nsIAbManager.JS_DIRECTORY_TYPE);
    if (!book) {
      book = MailServices.ab.getDirectoryFromId(MailServices.ab.newAddressBook(name, "", Ci.nsIAbManager.JS_DIRECTORY_TYPE));
    }
    job.book = book;
    const have = new Set(book.childCards.map(c => c.UID));
    for (const f of source.contacts || []) {
      for (const c of this.list(f)) {
        if (job.stop) {
          return;
        }
        if (!c) {
          continue;
        }
        if (c.error) {
          job.contacts.failed += c.n || 1;
        } else if (have.has(c.uid)) {
          job.contacts.skipped++;
        } else {
          try {
            book.addCard(VCardUtils.vCardToAbCard(this.vcard(c)));
            have.add(c.uid);
            job.contacts.added++;
          } catch (e) {
            log("pst contact error", String(e).slice(0, 160));
            job.contacts.failed++;
          }
        }
        await PstImport.pause();
      }
    }
  },
  // Termine und Aufgaben in den Kalender <Name der Datei> (neu, lokal)
  async runCalendar(job, source, win) {
    const { cal } = ChromeUtils.importESModule("resource:///modules/calendar/calUtils.sys.mjs");
    const { CalEvent } = ChromeUtils.importESModule("resource:///modules/CalEvent.sys.mjs");
    const { CalTodo } = ChromeUtils.importESModule("resource:///modules/CalTodo.sys.mjs");
    const name = source.name;
    let calendar = cal.manager.getCalendars().find(c => c.name == name && c.type == "storage");
    if (!calendar) {
      const c = cal.manager.createCalendar("storage", Services.io.newURI("moz-storage-calendar://"));
      c.name = name;
      cal.manager.registerCalendar(c);
      calendar = cal.manager.getCalendarById(c.id) || c;
    }
    job.calendar = calendar;
    // Serientermine in der eingestellten Zeitzone (Outlook speichert ihre Uhrzeit als Ortszeit)
    // (nur Zonen, die Thunderbird kennt; sonst Ortszeit ohne Zone)
    let tzid = "";
    for (const get of [() => cal.dtz.defaultTimezone?.tzid, () => Intl.DateTimeFormat().resolvedOptions().timeZone]) {
      try {
        const id = get() || "";
        if (/^[A-Za-z_]+\/[\w/+-]+$/.test(id) && !/^Etc\//.test(id) && cal.timezoneService.getTimezone(id)) {
          tzid = id;
          break;
        }
      } catch {} // gewollt: Zone nicht bestimmbar, nächste Quelle bzw. Ortszeit
    }
    for (const f of source.calendar || []) {
      for (const x of this.list(f)) {
        if (job.stop) {
          return;
        }
        if (!x) {
          continue;
        }
        try {
          const ical = x.error ? "" : x.task ? this.vtodo(x) : this.vevent(tzid ? { ...x, tzid } : x);
          if (!ical) {
            job.events.failed += x.n || 1;
          } else if (await calendar.getItem(x.uid)) {
            job.events.skipped++;
          } else {
            const item = x.task ? new CalTodo() : new CalEvent();
            item.icalString = ical;
            await calendar.addItem(item);
            job.events.added++;
          }
        } catch (e) {
          log("pst event error", String(e).slice(0, 160));
          job.events.failed++;
        }
        await PstImport.pause();
      }
    }
  },

  // Datei wählen und lesen: { file, source } oder { error } (Text für die Meldung im Assistenten)
  async pick(win) {
    const fp = Cc["@mozilla.org/filepicker;1"].createInstance(Ci.nsIFilePicker);
    fp.init(win.browsingContext, tr("Open Outlook Data File"), Ci.nsIFilePicker.modeOpen);
    fp.appendFilter(tr("Outlook Data File (PST)"), "*.pst");
    fp.appendFilters(Ci.nsIFilePicker.filterAll);
    const result = await new Promise(resolve => fp.open(resolve));
    if (result != Ci.nsIFilePicker.returnOK || !fp.file) {
      return null;
    }
    let file;
    try {
      file = this.openFile(fp.file.path);
      return { file, path: fp.file.path, source: this.source(file.pst, fp.file.leafName.replace(/\.(pst|ost)$/i, "")) };
    } catch (e) {
      file?.close();
      log("pst read error", e);
      // gültige Outlook-Datei, nur nicht lesbar: ehrlich sagen statt „beschädigt“
      return { error: this.isPst(fp.file.path)
        ? tr("{file} is an Outlook data file that halo.spaces can’t read yet (some newer files from Outlook cannot be opened).", { file: fp.file.leafName })
        : tr("{file} could not be read. It may be damaged or not an Outlook data file.", { file: fp.file.leafName }) };
    }
  },
};

// Import-Assistent im halo-Stil, alle Bereiche (Thunderbird-Profil, Adressbuch,
// Kalender, Outlook-Datendatei): Beschriftungen der Übersicht (dl > dt, z. B.
// „Profile name:“) stehen ohne Doppelpunkt (E28). Fluent setzt die Texte erst
// nach und nach (nachgeladene Bereiche, Sprachwechsel), daher der Beobachter.
// Der Hauptknopf eines Abschnitts („Start Import“, „Finish“) kommt in die
// Knopfzeile seines Bereichs rechts neben „Back“; die Steuerung des Assistenten
// sucht ihre Knöpfe im ganzen Bereich (this._el) bzw. per id und findet sie dort
PstImport.tidyWizard = function (cw) {
  const doc = cw.document;
  const main = doc.getElementById("main");
  if (!main || cw.__mcImportTidy) {
    return;
  }
  cw.__mcImportTidy = true;
  const colon = /\s*[:\uFF1A]\s*$/;
  const tidy = () => {
    for (const dt of main.querySelectorAll("dl dt")) {
      if (colon.test(dt.textContent)) {
        dt.textContent = dt.textContent.replace(colon, "");
      }
    }
    for (const footer of main.querySelectorAll(":scope > .tabPane > footer.buttons-container")) {
      for (const b of footer.parentElement.querySelectorAll(":scope > section > button.primary.center-button")) {
        footer.append(b);
      }
    }
  };
  tidy();
  new cw.MutationObserver(tidy).observe(main, { childList: true, subtree: true, characterData: true });
};

// Outlook-Datendatei im Import-Assistenten von Thunderbird (about:import, wie
// „Import from Apple Mail“): Schritt 1 eigene Auswahl unter den Quellen,
// Schritt 2 Datei wählen, Ordnerbaum mit Anzahl und Häkchen je Ordner (dazu
// Kontakte und Kalender, wenn die Datei welche hat), Schritt 3 Ziel und
// „Start Import“ mit Fortschritt, Anhalten und Abschluss – Aufbau und Klassen
// wie Thunderbirds eigene Importe, damit das Design der übrigen Schritte gilt.
// Der Assistent kennt seine Steuerung nur als let/const im Fensterskript:
// import-bruecke.js holt sie per loadSubScript in dasselbe Fenster
// Schritt-Knöpfe oben (1, 2 …) sperren, solange ein Import läuft und danach bis zum Neustart des
// Assistenten: ein Wechsel ließe den Import unsichtbar weiterlaufen und die Datei verwaisen
PstImport.lockSteps = function (doc) {
  for (const b of doc.getElementById("stepNav")?.querySelectorAll("button") || []) {
    b.disabled = true;
  }
};
PstImport.hookWizard = function (cw) {
  const doc = cw.document;
  const sources = doc.getElementById("start-sources");
  if (cw.__mcPstFlow || !sources || !doc.getElementById("main")) {
    return cw.__mcPstFlow;
  }
  try {
    Services.scriptloader.loadSubScript("resource://mailcards/about/import-bruecke.js", cw);
  } catch (e) {
    log("pst wizard bridge error", e);
    return null;
  }
  const B = cw.__haloImportBridge;
  const el = (tag, cls, text) => {
    const e = doc.createElement(tag);
    if (cls) {
      e.className = cls;
    }
    if (text != null) {
      e.textContent = text;
    }
    return e;
  };
  const l10n = (e, id) => (e.setAttribute("data-l10n-id", id), e);
  // Schritt 1: Auswahl nach „Import from Apple Mail“, vor „Import from a file“
  const choice = el("label", "toggle-container-with-text");
  choice.id = "mcPstSource";
  const radio = el("input");
  radio.type = "radio";
  radio.name = "appSource";
  radio.value = "halo-pst";
  choice.append(radio, el("p", null, tr("Import from an Outlook data file (PST)")),
    el("p", "tip-caption", tr("Import messages, contacts, and calendars from an Outlook data file (PST).")));
  const list = sources.querySelector(".source-list");
  const fileChoice = list?.querySelector("input[value=file]")?.closest("label");
  fileChoice ? list.insertBefore(choice, fileChoice) : list?.append(choice);

  // eigener Bereich wie tabPane-app: Ordner (Schritt 2), Bestätigung (Schritt 3)
  const pane = el("div", "tabPane");
  pane.id = "tabPane-halopst";
  pane.hidden = true;
  const h1 = () => el("h1", null, tr("Import Outlook Data File"));
  const fileRow = () => {
    const dl = el("dl");
    const dd = el("dd", "mc-pst-file");
    const row = el("div");
    row.append(l10n(el("dt"), "addr-book-directories-pane-source"), dd);
    dl.append(row);
    return [dl, dd];
  };
  const items = el("section");
  items.id = "halopst-items";
  const [itemsDl, itemsFile] = fileRow();
  const folderBox = el("div", "option-list indent mc-pst-folders");
  const partBox = el("div", "option-list indent mc-pst-parts");
  const invalid = el("p", "center");
  invalid.append(el("span", null, tr("Choose at least one folder or item to import.")));
  items.append(h1(), itemsDl, l10n(el("h2", "light-heading"), "items-pane-title2"), folderBox, partBox, invalid);
  const summary = el("section");
  summary.id = "halopst-summary";
  const [sumDl, sumFile] = fileRow();
  const dest = el("dd", "mc-pst-dest");
  // je Paar eine Zeile wie Thunderbirds „Profile name“ (div als Teilraster),
  // sonst liegen „Source file“ und „Destination“ übereinander (dt/dd mit
  // grid-area)
  const destRow = el("div");
  destRow.append(el("dt", null, tr("Destination")), dest);
  sumDl.append(destRow);
  const sumList = el("ul", "summary-items indent");
  const note = el("p", "description");
  const startBtn = l10n(el("button", "primary before-progress center-button"), "summary-pane-start");
  const progressPane = el("div", "progressPane");
  const progressSec = el("section", "progressPane-progress");
  const bar = el("progress", "progressPaneProgressBar");
  const desc = el("p", "progressPaneDesc tip-caption");
  progressSec.append(bar, desc);
  const stopBtn = el("button", "center-button btn-link mc-pst-stop", tr("Stop"));
  progressPane.append(progressSec, stopBtn);
  const report = el("p", "progressFinish center mc-pst-report");
  const finishBtn = l10n(el("button", "progressFinish primary center-button"), "button-finish");
  const againBtn = l10n(el("button", "progressFinish no-restart center-button btn-link"), "summary-pane-start-over");
  summary.append(h1(), sumDl, l10n(el("h2", "light-heading"), "summary-pane-title"), sumList, note, startBtn, progressPane,
    report, finishBtn, againBtn);
  const footer = el("footer", "buttons-container");
  const backBtn = l10n(el("button", "back"), "button-back");
  const nextBtn = l10n(el("button", "primary next-button continue"), "button-continue");
  footer.append(backBtn, nextBtn);
  pane.append(items, summary, footer);
  doc.getElementById("main").insertBefore(pane, doc.getElementById("importFooter"));

  const state = { file: null, source: null, fileName: "", running: false };
  const close = () => {
    try {
      state.file?.close?.();
    } catch {} // gewollt: Datei schon geschlossen
    state.file = null;
  };
  cw.addEventListener("unload", () => {
    PstImport.running && state.running && (PstImport.running.stop = true);
    close();
  });
  const notify = async text => {
    const box = B.notifications();
    box.removeAllNotifications();
    const n = await box.appendNotification("error", { label: text, priority: box.PRIORITY_CRITICAL_HIGH }, null);
    n.dismissable = false;
  };
  const show = id => {
    for (const s of pane.querySelectorAll(":scope > section")) {
      s.hidden = s.id != `halopst-${id}`;
    }
    pane.dataset.step = id;
  };
  const counts = () => PstImport.counts(state.source);
  const want = () => {
    const folders = [...folderBox.querySelectorAll("input:checked")].map(b => b.dataset.path);
    const part = k => !!partBox.querySelector(`input[data-part=${k}]`)?.checked;
    return { mail: folders.length > 0, folders, contacts: part("contacts"), calendar: part("calendar") };
  };
  const update = () => {
    const w = want();
    const any = w.mail || w.contacts || w.calendar;
    nextBtn.disabled = !any;
    invalid.hidden = any;
  };
  folderBox.addEventListener("change", update);
  partBox.addEventListener("change", update);
  const box = (label, n, data) => {
    const l = el("label", "toggle-container-with-text");
    const b = el("input");
    b.type = "checkbox";
    b.checked = true;
    Object.assign(b.dataset, data);
    const name = el("span", "mc-pst-name", label);
    l.append(b, name, el("span", "mc-pst-count", String(n)));
    return l;
  };
  const stepItems = () => ({ returnTo: () => showItems() });
  // Schritt 2: Ordnerbaum mit Anzahl, alle vorgewählt
  const showItems = (fresh = false) => {
    B.showTab("halopst");
    pane.classList.remove("progress", "complete", "final-step");
    backBtn.disabled = false;
    if (fresh) {
      itemsFile.textContent = sumFile.textContent = state.fileName;
      folderBox.replaceChildren(...state.source.mail.map(f => {
        const l = box(f.name, f.count, { path: f.path.join("\u0000") });
        l.style.marginInlineStart = `${f.depth * 20}px`;
        return l;
      }));
      folderBox.hidden = !state.source.mail.length;
      const c = counts();
      partBox.replaceChildren(...[["contacts", "Contacts"], ["calendar", "Calendar"]].filter(([k]) => c[k])
        .map(([k, label]) => box(tr(label), c[k], { part: k })));
      partBox.hidden = !partBox.children.length;
    }
    B.steps().updateSteps(stepItems(), 1);
    show("items");
    update();
  };
  // Schritt 3: Ziel, Übersicht, Start
  const showSummary = () => {
    const w = want();
    let target = PstImport.folderName(state.source.name);
    let local = "Local Folders";
    try {
      const server = MailServices.accounts.localFoldersServer;
      local = localFoldersName();
      target = PstImport.targetName(state.source.name, PstImport.topFolders(server?.rootFolder));
    } catch {} // gewollt: Lokale Ordner fehlen noch, Vorgabename bleibt
    dest.textContent = `${local}/${target}`;
    const picked = state.source.mail.filter(f => w.folders.includes(f.path.join("\u0000")));
    const c = counts();
    sumList.replaceChildren(...[
      w.mail ? trn("{n} message in {folders}", "{n} messages in {folders}", picked.reduce((a, f) => a + (f.count || 0), 0), { folders: foldersText(picked.length) }) : null,
      w.contacts ? trn("{n} contact", "{n} contacts", c.contacts) : null,
      w.calendar ? trn("{n} event or task", "{n} events and tasks", c.calendar) : null].filter(Boolean).map(t => el("li", null, t)));
    note.textContent = [w.mail ? tr("The messages are copied to {local} under {target}. The Outlook data file stays unchanged.", { local, target }) : null,
      w.contacts || w.calendar ? tr("Contacts go to a new address book, events and tasks to a new calendar, both named {name}.", { name: state.source.name }) : null]
      .filter(Boolean).join(" ");
    report.textContent = "";
    pane.classList.remove("progress", "complete");
    pane.classList.add("final-step");
    startBtn.disabled = false;
    backBtn.disabled = false;
    B.steps().updateSteps({}, 0);
    show("summary");
  };
  const start = async () => {
    if (state.running || !state.source) {
      return;
    }
    const w = want();
    state.running = true;
    pane.classList.add("progress");
    backBtn.disabled = true;
    PstImport.lockSteps(doc);
    stopBtn.hidden = false;
    // Fortschritt über alle gewählten Teile (Mails je Nachricht, Kontakte und Kalender je Teil)
    const picked = state.source.mail.filter(f => w.folders.includes(f.path.join("\u0000")));
    const c = counts();
    const total = (w.mail ? picked.reduce((a, f) => a + (f.count || 0), 0) : 0) + (w.contacts ? c.contacts : 0) + (w.calendar ? c.calendar : 0);
    const done = new Map();
    const setBar = () => {
      const sum = [...done.values()].reduce((a, b) => a + b, 0);
      bar.value = total ? Math.min(1, sum / total) : 0;
    };
    bar.value = 0;
    desc.textContent = "";
    desc.hidden = false;
    const status = text => {
      desc.textContent = text;
      if (text == tr("Importing {folder}…", { folder: tr("Contacts") })) {
        picked.forEach(f => done.set(f, f.count || 0));
      } else if (text == tr("Importing {folder}…", { folder: tr("Calendar") })) {
        picked.forEach(f => done.set(f, f.count || 0));
        w.contacts && done.set("contacts", c.contacts);
      }
      setBar();
    };
    const progress = (f, st) => {
      done.set(f, st.state == "busy" ? st.copied : f.count || 0);
      setBar();
    };
    let job = null;
    try {
      job = await PstImport.run(state.source, cw, status, progress, w);
    } catch (e) {
      log("pst import error", e);
    }
    state.running = false;
    if (cw.closed) {
      return;
    }
    bar.value = 1;
    stopBtn.hidden = true;
    const lines = [tr(job?.stop ? "Import stopped." : "Import finished.")];
    if (job && w.mail) {
      lines.push(trn("{n} message imported in {folders}.", "{n} messages imported in {folders}.", job.copied, { folders: foldersText(job.folders, "into") }));
      job.skipped && lines.push(trn("{n} message was already there.", "{n} messages were already there.", job.skipped));
    }
    if (job && w.contacts && job.book) {
      lines.push(trn("{n} contact added to the address book {name}.", "{n} contacts added to the address book {name}.", job.contacts.added, { name: state.source.name }));
      job.contacts.skipped && lines.push(trn("{n} contact was already there.", "{n} contacts were already there.", job.contacts.skipped));
      job.contacts.failed && job.failed.push(tr("Contacts"));
    }
    if (job && w.calendar && job.calendar) {
      lines.push(trn("{n} event or task added to the calendar {name}.", "{n} events and tasks added to the calendar {name}.", job.events.added, { name: state.source.name }));
      job.events.skipped && lines.push(trn("{n} event or task was already there.", "{n} events and tasks were already there.", job.events.skipped));
      job.events.failed && job.failed.push(tr("Calendar"));
    }
    // was in der Kopie fehlt, weil es in der Datei nicht lesbar war
    const lostAtts = job?.lostAttachments || 0, lostFolders = job?.lostFolders || 0;
    if (lostAtts) {
      lines.push(lostAtts == 1 ? tr("1 attachment could not be read.") : tr("{n} attachments could not be read.", { n: lostAtts }));
    }
    if (lostFolders) {
      lines.push(lostFolders == 1 ? tr("1 folder could not be read.") : tr("{n} folders could not be read.", { n: lostFolders }));
    }
    if (lostAtts || lostFolders) {
      lines.push(tr("The originals are still in the Outlook data file."));
    }
    if (!job || job.failed.length) {
      lines.push(tr("Not copied: {list}", { list: [...new Set(job?.failed || [state.source.name])].join(", ") }));
    }
    report.textContent = lines.join(" ");
    // (der Bericht beginnt selbst mit „Import finished.“ bzw. „Import stopped.“)
    desc.textContent = "";
    desc.hidden = true;
    pane.dataset.result = job?.stop ? "stopped" : job && !job.failed.length && !lostAtts && !lostFolders ? "done" : "failed";
    pane.classList.add("complete");
    close();
  };
  // Datei übernehmen (aus der Dateiauswahl oder, im Test, erfundene Daten)
  const use = (source, fileName, file = null) => {
    close();
    state.source = source;
    state.file = file;
    state.fileName = fileName;
    delete pane.dataset.result;
    B.notifications().removeAllNotifications();
    showItems(true);
  };
  // „Continue“ in Schritt 1: bei der PST-Auswahl Thunderbirds eigenen Weg abfangen
  doc.getElementById("tabPane-start").addEventListener("click", async event => {
    const btn = event.target.closest?.("button.continue");
    if (!btn || !radio.checked || sources.hidden) {
      return;
    }
    event.stopPropagation();
    event.preventDefault();
    B.notifications().removeAllNotifications();
    const got = await PstImport.pick(cw);
    if (!got) {
      return;
    }
    if (got.error) {
      notify(got.error);
      return;
    }
    use(got.source, PathUtils.filename(got.path), got.file);
  }, true);
  backBtn.addEventListener("click", () => {
    B.notifications().removeAllNotifications();
    B.steps().backTo();
  });
  nextBtn.addEventListener("click", () => pane.dataset.step == "items" && !nextBtn.disabled && showSummary());
  startBtn.addEventListener("click", () => start());
  stopBtn.addEventListener("click", () => PstImport.running && (PstImport.running.stop = true));
  finishBtn.addEventListener("click", () => cw.close());
  againBtn.addEventListener("click", () => B.restart());
  cw.__mcPstFlow = { use, pane, radio };
  return cw.__mcPstFlow;
};

// für den Test: Import-Assistenten öffnen und mit source gleich bei Schritt 2 beginnen
PstImport.openWizard = async function (mailWin, source) {
  mailWin.openTab("contentTab", { url: "about:import#start" });
  const tabmail = mailWin.document.getElementById("tabmail");
  for (let i = 0; i < 200; i++) {
    const cw = tabmail.tabInfo.map(t => t.browser?.contentWindow).find(c => c?.document?.documentURI?.startsWith("about:import")
      && c.document.readyState == "complete");
    const flow = cw && (cw.__mcPstFlow || PstImport.hookWizard(cw));
    if (flow) {
      if (source) {
        flow.use(source, `${source.name}.pst`);
      }
      return cw;
    }
    await new Promise(r => mailWin.setTimeout(r, 50));
  }
  return null;
};

// Konto lokal archivieren (z. B. vor Ablauf eines befristeten Kontos): alle
// Ordner samt Unterordnern als Kopie nach Lokale Ordner/<Konto> (Archive).
// Papierkorb, Spam, Entwürfe, Postausgang und virtuelle Ordner bleiben weg.
// Ein erneuter Lauf vergleicht je Ordner über die Message-ID und kopiert nur
// Neues (keine Duplikate). Kontakte (CardDAV) und Kalender des Kontos kommen
// in ein lokales Adressbuch bzw. einen lokalen Kalender „<Konto> (Archiv)“,
// ebenfalls nur Neues (Vergleich über die UID).
const ArchiveAccount = {
  running: null,
  SKIP: Ci.nsMsgFolderFlags.Trash | Ci.nsMsgFolderFlags.Junk | Ci.nsMsgFolderFlags.Drafts |
    Ci.nsMsgFolderFlags.Queue | Ci.nsMsgFolderFlags.Virtual | Ci.nsMsgFolderFlags.Templates,
  canArchive(folder) {
    const server = folder?.isServer ? folder.server : null;
    return !!server && server.type != "none" && server.type != "nntp" && server.type != "rss";
  },
  targetName(server) {
    return tr("{name} (Archive)", { name: server.prettyName });
  },
  // Zeitgeber, die an keinem Fenster hängen: wird das Hauptfenster geschlossen, feuern seine nie mehr, das
  // Archivieren hinge und bliebe für die Sitzung gesperrt (wie PstImport.pause)
  timers() {
    return ChromeUtils.importESModule("resource://gre/modules/Timer.sys.mjs");
  },
  // Ordner sicher anlegen (Lokale Ordner legen sofort an; kurz warten, bis er da ist)
  async child(parent, name) {
    let f = parent.getChildNamed?.(name) || null;
    if (!f) {
      try {
        parent.createSubfolder(name, null);
      } catch (e) {
        log("archive folder", e); // ohne Namen: er ist privat
      }
      const { setTimeout } = this.timers();
      for (let i = 0; i < 50 && !f; i++) {
        f = parent.getChildNamed?.(name) || null;
        if (!f) {
          await new Promise(r => setTimeout(r, 100));
        }
      }
    }
    return f;
  },
  // Kopfzeilen des Ordners auf den Stand des Servers bringen (IMAP, Exchange und alle übrigen außer POP3,
  // das run() einmal je Konto abruft). Ergebnis: { refreshed, server }
  // refreshed: "yes" – Abruf bestätigt; "no" – 60 s lang nichts vorangegangen oder Abruf gescheitert;
  // "unsupported" – der Ordner lässt sich nicht abrufen; "unconfirmed" – abgerufen, aber die Kontoart bestätigt den Stand
  // nicht (loadConfirms). Nur "yes" erlaubt ein „✓“ (verdict)
  // server: Zahl der Mails, die der Server zuletzt gemeldet hat (nur IMAP), sonst null
  // Bestätigt „FolderLoaded“ den Stand vom Server? Nur bei IMAP (dort zusätzlich die Zahl am Server). Exchange (ews, graph,
  // Owl) und Unbekanntes: nicht am echten Konto gemessen, ob die Meldung erst nach dem Abgleich kommt; bis dahin wird
  // kopiert, der Ordner bekommt aber kein „✓“
  loadConfirms(type) {
    return type == "imap";
  },
  update(folder) {
    const { setTimeout, clearTimeout } = this.timers();
    const imap = folder.server.type == "imap";
    const confirms = this.loadConfirms(folder.server.type);
    return new Promise(resolve => {
      // (Ordner ohne eigene Mails wie „[Gmail]“ lassen sich nicht abrufen und sind leer vollständig)
      if (imap && folder.getFlag(Ci.nsMsgFolderFlags.ImapNoselect)) {
        resolve({ refreshed: "yes", server: null });
        return;
      }
      const listener = {
        onFolderEvent(f, event) {
          if (f == folder && event == "FolderLoaded") {
            onLoaded();
          }
        },
      };
      let finished = false, t = null, again = null;
      // IMAP: „FolderLoaded“ allein genügt nicht; erst das Ende des Abrufs sagt, ob er gelang (kam die Meldung vor einem
      // Fehler, galt der Ordner als vollständig). seen: Meldung gekommen, stopWaiting: Ende des Abrufs steht noch aus
      let seen = false, stopWaiting = false;
      // Zahl am Server: Eigenschaft der IMAP-Ordner, gesetzt beim Abruf (nicht lesbar: null, dann entscheidet die lokale Liste)
      const serverTotal = () => {
        if (!imap) {
          return null;
        }
        try {
          const n = folder.QueryInterface(Ci.nsIMsgImapMailFolder).serverTotal;
          return Number.isFinite(n) && n >= 0 ? n : null;
        } catch {
          return null;
        }
      };
      const done = (complete, state) => {
        if (finished) {
          return;
        }
        finished = true;
        clearTimeout(t);
        clearTimeout(again);
        MailServices.mailSession.RemoveFolderListener(listener);
        resolve({ refreshed: state || (complete ? "yes" : "no"), server: complete ? serverTotal() : null });
      };
      const loaded = () => confirms ? done(true) : done(false, "unconfirmed");
      const onLoaded = () => {
        seen = true;
        if (!stopWaiting) {
          loaded();
        }
      };
      // Zahl der Kopfzeilen beobachten: bei großen Ordnern kommen sie noch lange nach dem Ende des Abrufs.
      // Ohne „FolderLoaded“ ist der Ordner erst fertig, wenn danach 3 s nichts mehr dazukam
      const count = () => {
        try {
          return folder.getTotalMessages(false);
        } catch {
          return 0;
        }
      };
      let known = count(), changed = Date.now(), ended = 0;
      const tick = () => {
        const now = count();
        if (now != known) {
          known = now;
          changed = Date.now();
        }
        if (ended && Date.now() - Math.max(ended, changed) >= 3000) {
          loaded();
        } else if (Date.now() - changed >= 60000 || this.running?.stop) {
          done(false);
        } else {
          t = setTimeout(tick, 250);
        }
      };
      t = setTimeout(tick, 250);
      MailServices.mailSession.AddFolderListener(listener, Ci.nsIFolderListener.event);
      // Exchange (ews, graph, Owl) und alles Unbekannte: Abruf wie beim Öffnen des Ordners, fertig mit „FolderLoaded“,
      // ohne „✓“ (loadConfirms). Vorher wurde hier gar nicht abgerufen und die lokal bekannte Liste (auch leer) bekam ein „✓“
      if (!imap) {
        try {
          folder.updateFolder(null);
        } catch {
          done(false, "unsupported");
        }
        return;
      }
      // zusätzlich das Ende des Abrufs selbst: „FolderLoaded“ kam manchmal nicht
      // (etwa wenn Thunderbird den Ordner gerade selbst abrief), dann wartete das
      // Archivieren 60 s an einem Ordner und der Assistent stand so lange auf „…“
      // Ruft Thunderbird den Ordner gerade selbst ab, übergeht es die Bitte ohne jede Meldung (nur „FolderLoaded“ des
      // eigenen Abrufs kommt, nie unser Ende; nach 60 s galt der Ordner als „nicht kopiert“): alle 2 s wiederholen, bis
      // das Ende des eigenen Abrufs kommt (wie SendLater.refresh in mail.js)
      const urlListener = {
        OnStartRunningUrl() {},
        OnStopRunningUrl(url, exitCode) {
          clearTimeout(again);
          if (!Components.isSuccessCode(exitCode)) {
            done(false);
            return;
          }
          // Das Ende des Abrufs kommt vor den Kopfzeilen im Ordner (gemessen in der ESR 153: 50 bis 600 ms davor, die
          // erste Runde sah dann einen leeren Posteingang und kopierte nichts): tick wartet auf Ruhe
          stopWaiting = false;
          ended = Date.now();
          if (seen) {
            loaded();
          }
        },
      };
      const ask = () => {
        if (finished || !stopWaiting) {
          return;
        }
        again = setTimeout(ask, 2000);
        try {
          folder.QueryInterface(Ci.nsIMsgImapMailFolder).updateFolderWithListener(null, urlListener);
        } catch (e) {
          log("archive refresh error", e);
        }
      };
      try {
        stopWaiting = true;
        folder.QueryInterface(Ci.nsIMsgImapMailFolder).updateFolderWithListener(null, urlListener);
        if (!finished && stopWaiting) {
          again = setTimeout(ask, 2000);
        }
      } catch {
        stopWaiting = false;
        try {
          folder.updateFolder(null);
        } catch {
          done(false);
        }
      }
    });
  },
  // Adresse eines IMAP-Befehls für einen Ordner, gebaut wie in nsImapService::Search (Name wie am Server, byteweise
  // maskiert, davor das Trennzeichen der Hierarchie). null: Name nicht sicher abbildbar („>“ trennt in diesen Adressen
  // die Teile)
  imapSpec({ user, host, port, name, delimiter }, command, criteria = "") {
    if (!name || name.includes(">") || !delimiter || delimiter == ">") {
      return null;
    }
    const esc = x => x.replace(/[^A-Za-z0-9_.-]/g, c => `%${c.charCodeAt(0).toString(16).toUpperCase().padStart(2, "0")}`);
    // (bei anderem Trennzeichen als „/“ schreibt Thunderbird „/“ im Namen als „^“, siehe nsImapUrl::EscapeSlashes)
    const path = delimiter == "/" ? name : name.replace(/[%^]/g, c => (c == "%" ? "%25" : "%5E")).replace(/\//g, "^");
    return `imap://${esc(user)}@${host}:${port}/${command}>${esc(delimiter)}${esc(path)}${criteria && `>${esc(criteria)}`}`;
  },
  // UIDs aus einer Antwortzeile „* SEARCH 2 5 9“ (ein Zusatz in Klammern wie „(MODSEQ 917)“ zählt nicht)
  searchUids(line) {
    const m = /\bSEARCH\b([^(]*)/i.exec(line || "");
    return m ? (m[1].match(/\d+/g) || []).map(Number) : [];
  },
  // IMAP-Befehl über Thunderbirds eigene Verbindung ausführen; hits bekommt die Treffer einer Suche. Ergebnis: gelungen?
  // Die Treffer reicht der Ordner nur für lokal bekannte Mails weiter: Bei einer Suche steht deshalb ein Empfänger davor,
  // der die Antwortzeile selbst liest und alles andere unverändert an den Ordner gibt
  runImap(folder, command, criteria, hits) {
    return new Promise(resolve => {
      const server = folder.server;
      const imap = folder.QueryInterface(Ci.nsIMsgImapMailFolder);
      const spec = this.imapSpec({ user: server.username, host: server.hostname, port: server.port > 0 ? server.port : 143,
        name: imap.onlineName, delimiter: imap.hierarchyDelimiter }, command, criteria);
      if (!spec) {
        resolve(false);
        return;
      }
      const real = folder.QueryInterface(Ci.nsIImapMailFolderSink);
      const own = {
        QueryInterface: ChromeUtils.generateQI(["nsIImapMailFolderSink", "nsISupportsWeakReference"]),
        NotifySearchHit: (u, line) => this.searchUids(line).forEach(uid => hits.add(uid)),
      };
      const sink = !hits ? real : new Proxy(own, {
        get: (o, k) => (k in o ? o[k] : typeof real[k] == "function" ? real[k].bind(real) : real[k]),
        set: (o, k, v) => {
          k in real ? (real[k] = v) : (o[k] = v);
          return true;
        },
      });
      const uri = Services.io.newURI(spec);
      const url = uri.QueryInterface(Ci.nsIImapUrl);
      url.imapServerSink = server.QueryInterface(Ci.nsIImapServerSink);
      url.imapMessageSink = folder.QueryInterface(Ci.nsIImapMessageSink);
      url.imapMailFolderSink = sink;
      const mailUrl = uri.QueryInterface(Ci.nsIMsgMailNewsUrl);
      mailUrl.folder = folder;
      mailUrl.suppressErrorMsgs = true;
      // (eine Adresse, die Thunderbird keinem Konto zuordnet, ließe seine Verbindung hängen: gar nicht erst abschicken)
      if (mailUrl.server?.key != server.key) {
        resolve(false);
        return;
      }
      mailUrl.RegisterListener({
        QueryInterface: ChromeUtils.generateQI(["nsIUrlListener"]),
        OnStartRunningUrl() {},
        // (sink: die Adresse hält den Empfänger nur schwach, er muss bis zum Ende leben)
        OnStopRunningUrl: (u, status) => resolve(!!sink && Components.isSuccessCode(status)),
      });
      server.QueryInterface(Ci.nsIImapIncomingServer).GetImapConnectionAndLoadUrl(url, null);
    });
  },
  // UIDs der Mails eines IMAP-Ordners am Server: { live: nicht gelöscht, deleted: als gelöscht markiert }; null, wenn die
  // Abfrage scheitert oder ms lang dauert. Nur lesend: zwei Suchen, am Ordner ändert sich nichts.
  // Davor „liteselect“, und erst wenn es gelang, sofort die Suchen: Müsste eine Suche den Ordner auf einer neuen Verbindung
  // selbst öffnen, gliche Thunderbird ihn ab und räumte ab 20 gelöschten Mails am Server auf (EXPUNGE,
  // ProcessMailboxUpdate); „liteselect“ ist davon ausgenommen, die Suchen nehmen dann dessen Verbindung
  async serverUids(folder, ms = 60000) {
    const { setTimeout, clearTimeout } = this.timers();
    const live = new Set(), deleted = new Set();
    let t = null;
    try {
      const all = this.runImap(folder, "liteselect").then(ok => ok && !this.running?.stop &&
        Promise.all([this.runImap(folder, "search>UID", "SEARCH UNDELETED", live), this.runImap(folder, "search>UID", "SEARCH DELETED", deleted)]));
      const end = Date.now() + ms;
      const late = new Promise(resolve => {
        const tick = () => (this.running?.stop || Date.now() >= end ? resolve(null) : (t = setTimeout(tick, 250)));
        tick();
      });
      const done = await Promise.race([all, late]);
      return done && done.every(Boolean) ? { live, deleted } : null;
    } catch (e) {
      log("archive server uids", e);
      return null;
    } finally {
      clearTimeout(t);
    }
  },
  // UID einer lokalen Mail, 0 = unbekannt. Die ESR 153 füllt uidOnServer noch nicht (immer 0), dort ist der Schlüssel die
  // UID. In späteren Versionen gilt nur uidOnServer: Thunderbird trennt beide Nummern, der Schlüssel träfe dann eine
  // fremde Mail
  serverUid(h, version = Services.appinfo.version) {
    return h.uidOnServer || (parseInt(version, 10) <= 153 ? h.messageKey : 0);
  },
  // Wie viele am Server nicht gelöschte Mails fehlen lokal? Je Mail über die UID, nicht über Summen. null (unbekannt):
  // keine Antwort oder weniger Mails genannt, als der Server zählt (total) – dann bleibt es beim Vergleich der Zahlen
  absentCount(state, uids, total) {
    if (!state || !(new Set([...state.live, ...state.deleted]).size >= total)) {
      return null;
    }
    const have = new Set(uids);
    return [...state.live].filter(uid => !have.has(uid)).length;
  },
  // Schlüssel einer Mail für den Vergleich Quelle/Archiv: Message-ID, ohne
  // sie Datum, Absender und Betreff
  msgKey(h) {
    const id = String(h?.messageId || "").trim().replace(/^<|>$/g, "");
    return id || `~${h?.date || ""}|${h?.author || ""}|${h?.subject || ""}`;
  },
  // nur, was im Archiv noch fehlt (auch doppelte in der Quelle nur einmal)
  newOnly(source, existing, key = x => x) {
    const seen = new Set([...existing].map(key));
    const fresh = [];
    for (const x of source) {
      const k = key(x);
      if (!seen.has(k)) {
        seen.add(k);
        fresh.push(x);
      }
    }
    return { fresh, known: source.length - fresh.length };
  },
  // Mails: was im Archiv noch fehlt, nach Anzahl je Schlüssel – zwei Mails mit derselben Message-ID (direkt
  // und über einen Verteiler) sind zwei Fassungen, beide kommen ins Archiv
  missing(source, existing, key) {
    const left = new Map();
    for (const x of existing) {
      const k = key(x);
      left.set(k, (left.get(k) || 0) + 1);
    }
    const fresh = [];
    for (const x of source) {
      const k = key(x);
      if (left.get(k) > 0) {
        left.set(k, left.get(k) - 1);
      } else {
        fresh.push(x);
      }
    }
    return { fresh, known: source.length - fresh.length };
  },
  // Vergleich Quelle/Archiv mit Merkmal flag (Partial). Ganze Mails der Quelle gegen ganze Kopien im Archiv; eine
  // unvollständige Kopie zählt für sie nicht, damit die später ganz geladene Mail nachkopiert wird. Unvollständig geladene
  // Mails der Quelle zählen immer als partial, nie als archiviert, egal welches Merkmal ihre Kopie im Archiv trägt (ob eine
  // Kopie das Merkmal behält, ist nicht gemessen). Für das Kopieren werden sie gegen jede übrige Kopie gleicher ID
  // abgeglichen (mit oder ohne Merkmal) und, wenn keine da ist, einmal mitkopiert (liegt die Mail am Server nicht mehr, ist
  // der Stummel alles, was es gibt).
  // archived: ganze Mails der Quelle mit ganzer Kopie im Archiv
  compare(source, dest, key, flag) {
    const whole = x => !(Number(x?.flags) & flag);
    const complete = source.filter(whole), stubs = source.filter(x => !whole(x));
    const left = new Map();
    for (const x of dest.filter(whole)) {
      const k = key(x);
      left.set(k, (left.get(k) || 0) + 1);
    }
    const wholeFresh = [], open = [];
    for (const x of complete) {
      const k = key(x);
      left.get(k) > 0 ? left.set(k, left.get(k) - 1) : wholeFresh.push(x);
    }
    for (const x of dest.filter(x => !whole(x))) {
      const k = key(x);
      left.set(k, (left.get(k) || 0) + 1);
    }
    for (const x of stubs) {
      const k = key(x);
      left.get(k) > 0 ? left.set(k, left.get(k) - 1) : open.push(x);
    }
    const copy = new Set([...wholeFresh, ...open]);
    const fresh = source.filter(x => copy.has(x));
    return { fresh, known: source.length - fresh.length, partial: stubs.length,
      archived: complete.length - wholeFresh.length };
  },
  // Kopie gilt als zu klein, wenn sie unter diesem Anteil der Quelle liegt. 0 = aus: die Schwelle wird erst nach einer
  // Messung am echten Konto (Größe Quelle/Kopie) gesetzt, bis dahin zählt keine Kopie als zu klein
  SHORT_RATIO: 0,
  // Zahl der Mails mit Merkmal flag (Partial: POP3 hat nur den Anfang geladen, der Rest liegt am Server)
  partialCount(hdrs, flag) {
    let n = 0;
    for (const h of hdrs) {
      (Number(h?.flags) & flag) && n++;
    }
    return n;
  },
  // Zahl der Kopien im Archiv, die deutlich kleiner sind als ihre Quelle (abgeschnitten); Zuordnung über den Schlüssel
  shortCopies(source, dest, key, ratio = this.SHORT_RATIO) {
    if (!(ratio > 0)) {
      return 0;
    }
    const sizes = new Map();
    for (const x of dest) {
      const k = key(x);
      sizes.set(k, Math.max(sizes.get(k) || 0, Number(x?.messageSize) || 0));
    }
    let n = 0;
    for (const x of source) {
      const want = Number(x?.messageSize) || 0, have = sizes.get(key(x));
      if (want > 0 && have != null && have < want * ratio) {
        n++;
      }
    }
    return n;
  },
  // Urteil je Ordner: „✓“ (ok) nur, wenn alles bestätigt ist; sonst genau ein Grund, der erste in dieser Reihenfolge.
  // f: readable (Liste lesbar), refreshed ("yes" | "no" | "offline" | "unsupported" | "unconfirmed"), server (Zahl am Server oder null),
  // source (lokale Liste), archived (davon im Archiv), partial, short, copyFailed, stopped; changed (Kontakte) und
  // changedEvents (Termine): im Archiv mit anderem Inhalt; lists: Verteilerlisten, die nicht kopiert werden; absent: meldet der Server mehr
  // Mails als lokal, die Zahl der dort nicht gelöschten, die lokal fehlen (absentCount). 0: alle übrigen sind am Server nur
  // als gelöscht markiert; ohne sichere Zahl (null oder nicht angegeben) bleibt es bei „count-mismatch“
  verdict(f) {
    const reason = !f.readable ? "unreadable"
      : f.refreshed != "yes" ? "not-refreshed"
      : f.server != null && f.source < f.server && f.absent !== 0 ? (f.absent > 0 ? "missing" : "count-mismatch")
      : f.copyFailed ? "copy-failed"
      : f.partial > 0 ? "partial"
      : f.archived < f.source ? "missing"
      : f.short > 0 ? "short"
      : f.changed > 0 ? "changed"
      : f.changedEvents > 0 ? "changed-events"
      : f.lists > 0 ? "lists"
      : f.stopped ? "stopped"
      : null;
    return { ok: !reason, reason };
  },
  // kurzer Grund für Zeile und Abschluss. more: wie viele Mails der Server mehr meldet als lokal (bei „count-mismatch“);
  // ob sie fehlen oder dort nur als gelöscht markiert sind, ist dann nicht bekannt, der Text behauptet keins davon
  reasonText(reason, more) {
    if (reason == "count-mismatch" && Number.isInteger(more) && more > 0) {
      return more == 1 ? tr("1 more on server, maybe marked deleted") : tr("{n} more on server, maybe marked deleted", { n: more });
    }
    return tr({
      "unreadable": "not readable",
      "not-refreshed": "server state not confirmed",
      "count-mismatch": "more on server, maybe marked deleted",
      "copy-failed": "copy failed",
      "missing": "not all in the archive",
      "partial": "incomplete messages",
      "short": "truncated copies",
      "changed": "contacts differ from the archive",
      "changed-events": "calendar entries differ from the archive",
      "lists": "mailing lists not copied",
      "stopped": "stopped",
    }[reason] || "not copied");
  },
  // Abschluss des Assistenten: vollständig, unvollständig, gestoppt oder offline. Der Satz, dass das Archiv das Entfernen
  // des Kontos übersteht, steht nur, wenn jeder geplante Ordner (planned: { name, URI }) und jede Kontakt-/Kalenderzeile
  // ein „✓“ hat, kein Stopp und kein Fehler. Ergebnis: { ok, lines, note }
  summary(job, planned = [], time = "") {
    const target = job.name || "";
    if (job.offline) {
      return { ok: false, lines: [tr("Thunderbird is offline. Go online and start again.")], note: null };
    }
    const results = job.results || [];
    const seen = new Set(results.map(r => r.URI));
    const bad = [...results.filter(r => !r.ok),
      ...planned.filter(p => !seen.has(p.URI)).map(p => ({ name: p.name, reason: "not-copied" })),
      // (job.failed nennt auch die Ordner aus results; hier nur, was dort nicht steht, z. B. das Archiv selbst)
      ...(job.failed || []).filter(name => !results.some(r => r.name == name)).map(name => ({ name, reason: "not-copied" }))];
    const ok = !job.stop && !job.error && !bad.length;
    const lines = [ok ? tr("Archived completely.") : job.stop ? tr("Archiving stopped. The archive is incomplete.") :
      tr("Archived incompletely. Don't remove the account yet.")];
    // nächster Schritt, solange ein aufgegebenes Kopieren aussteht
    if (!ok && this.stuck(target)) {
      lines.push(tr("Restart Thunderbird, then archive again."));
    }
    lines.push(trn("{n} message copied in {folders}.", "{n} messages copied in {folders}.", job.copied || 0, { folders: foldersText(job.folders || 0) }));
    if (job.contacts || job.events) {
      lines.push(tr("{a} and {b} copied.", { a: trn("{n} contact", "{n} contacts", job.contacts || 0), b: trn("{n} event", "{n} events", job.events || 0) }));
    }
    if (job.skipped) {
      lines.push(trn("{n} message was already archived.", "{n} messages were already archived.", job.skipped));
    }
    if (job.uncopyable) {
      lines.push(trn("{n} message could not be copied.", "{n} messages could not be copied.", job.uncopyable));
    }
    if (bad.length) {
      const list = [...new Set(bad.map(b => `${b.name} (${this.reasonText(b.reason, b.more)})`))];
      lines.push(tr(list.length == 1 ? "Incomplete: {list}" : "{n} incomplete: {list}", { n: list.length, list: list.join(", ") }));
    }
    if (job.error) {
      lines.push(tr("Error: {message}", { message: job.error }));
    }
    const note = ok ? tr("The archive is in {local} under {target}. As of {time}. It does not contain unsubscribed folders, Trash, Junk, Drafts, Templates, Outbox or mail that arrived after {time}. Folders without a check mark are incomplete. A check mark only confirms the messages Thunderbird had already downloaded on this device. Before you remove the account, open every important folder in the archive and compare.", { local: localFoldersName(), target, time }) :
      tr("The copy is in {local} under {target}, as of {time}. Not included: Trash, Junk, Drafts, Templates, Outbox and unsubscribed folders. Don't remove the account yet.", { local: localFoldersName(), target, time });
    return { ok, lines, note };
  },
  // POP3-Konto, das Mails anderer Konten sammelt oder seine eigenen in ein anderes Konto ablegt? Beim Sammelkonto ruft
  // Thunderbird alle Konten nacheinander ab, verwirft jedes einzelne Ergebnis und meldet am Ende immer Erfolg
  // (Pop3IncomingServer.downloadMailFromServers); Konten ohne „beim Abrufen mitnehmen“ lässt es ganz aus. Beim umgeleiteten
  // Konto liegen die abgeholten Mails nicht in dessen Ordnern. Beides belegt den Stand nicht: kopieren ja, „✓“ nein.
  // Im Zweifel (nicht lesbar) gilt das Konto als geteilt
  popShared(server) {
    try {
      const target = sv => sv.QueryInterface(Ci.nsIPop3IncomingServer).deferredToAccount;
      const key = MailServices.accounts.findAccountForServer(server).key;
      return !!target(server) || [...MailServices.accounts.allServers].some(sv => sv.type == "pop3" && target(sv) == key);
    } catch (e) {
      log("archive pop3 deferred", e);
      return true;
    }
  },
  // POP3: vor dem Lauf „Nachrichten abrufen“ für das Konto und auf das Ende warten (noch nicht abgeholte Mails lagen sonst
  // nur am Server). Ergebnis "yes", "no" (Fehler, keine Antwort in 10 Minuten) oder "unconfirmed" (popShared)
  fetchPop(server, win) {
    const { setTimeout, clearTimeout } = this.timers();
    return new Promise(resolve => {
      let t = null, finished = false;
      const done = state => {
        if (!finished) {
          finished = true;
          clearTimeout(t);
          resolve(state);
        }
      };
      // („Stopp“ wirkt auch hier; ohne Antwort gilt der Abruf nach 10 Minuten als gescheitert)
      const until = Date.now() + 600000;
      const tick = () => {
        if (this.running?.stop || Date.now() > until) {
          done("no");
        } else {
          t = setTimeout(tick, 500);
        }
      };
      t = setTimeout(tick, 500);
      try {
        const inbox = server.rootFolder.getFolderWithFlags(Ci.nsMsgFolderFlags.Inbox);
        if (!inbox) {
          done("no");
          return;
        }
        server.getNewMessages(inbox, win?.msgWindow || null, {
          QueryInterface: ChromeUtils.generateQI(["nsIUrlListener"]),
          OnStartRunningUrl() {},
          OnStopRunningUrl: (url, exitCode) => done(!Components.isSuccessCode(exitCode) ? "no"
            : this.popShared(server) ? "unconfirmed" : "yes"),
        });
      } catch (e) {
        log("archive pop3", e);
        done("no");
      }
    });
  },
  // Wer ist das Konto: E-Mail-Adressen (klein), Benutzername, Identitäten
  who(server) {
    const emails = new Set(), identities = new Set();
    try {
      const account = MailServices.accounts.findAccountForServer(server);
      for (const id of account?.identities || []) {
        identities.add(id.key);
        id.email && emails.add(id.email.toLowerCase());
      }
    } catch {} // gewollt: Konto nicht lesbar, der Benutzername reicht
    server.username && emails.add(String(server.username).toLowerCase());
    return { emails, identities };
  },
  // gehört ein Adressbuch zum Konto? (CardDAV mit dessen Adresse als Benutzername)
  isLinkedBook(book, who) {
    return !!book.carddav && !!book.username && who.emails.has(String(book.username).toLowerCase());
  },
  // gehört ein Kalender zum Konto? (Identität für Einladungen oder Benutzername)
  isLinkedCalendar(c, who) {
    return (!!c.identity && who.identities.has(c.identity)) || (!!c.username && who.emails.has(String(c.username).toLowerCase()));
  },
  books(server) {
    const who = this.who(server);
    try {
      return MailServices.ab.directories.filter(d => this.isLinkedBook({
        carddav: d.dirType == Ci.nsIAbManager.CARDDAV_DIRECTORY_TYPE, username: d.getStringValue("carddav.username", ""),
      }, who));
    } catch {
      return [];
    }
  },
  calendars(server) {
    const who = this.who(server);
    try {
      const { cal } = ChromeUtils.importESModule("resource:///modules/calendar/calUtils.sys.mjs");
      return cal.manager.getCalendars().filter(c => this.isLinkedCalendar({
        identity: c.getProperty("imip.identity.key"), username: c.getProperty("username"),
      }, who));
    } catch {
      return [];
    }
  },
  // Kontakte und Kalender des Kontos (für Übersicht und Lauf)
  extras(server) {
    return [
      ...this.books(server).map(d => ({ kind: "contacts", source: d, URI: `ab:${d.UID}`,
        name: tr("{name} (Contacts)", { name: d.dirName }), count: (this.cards(d) || []).length })),
      ...this.calendars(server).map(c => ({ kind: "calendar", source: c, URI: `cal:${c.id}`,
        name: tr("{name} (Calendar)", { name: c.name }), count: null })),
    ];
  },
  // Karten des Adressbuchs; null, wenn es sich nicht lesen lässt (wie messages: ein Fehler, keine leere Quelle, sonst „0 ✓“)
  cards(dir) {
    try {
      return dir.childCards.filter(c => !c.isMailList);
    } catch {
      return null;
    }
  },
  // Inhalt einer Karte zum Vergleich von Quelle und Archiv: Zeilen der vCard ohne UID, REV und PRODID, nach Feldnamen
  // geordnet (beim Speichern rückt die UID ans Ende; gleichnamige Felder behalten ihre Reihenfolge, die erste E-Mail ist
  // die bevorzugte). null, wenn die Karte keine vCard hat
  cardText(card) {
    const name = line => /^[^:;]*/.exec(line)[0].toUpperCase();
    const lines = card.toVCard?.().replace(/\r?\n[ \t]/g, "").split(/\r?\n/).filter(l => l && !/^(UID|REV|PRODID)$/.test(name(l)));
    return lines ? lines.sort((a, b) => name(a) < name(b) ? -1 : name(a) > name(b) ? 1 : 0).join("\n") : null;
  },
  // Haben zwei Karten denselben Inhalt? Nicht vergleichbare gelten als verschieden
  sameCard(a, b) {
    try {
      return this.cardText(a) === this.cardText(b);
    } catch (e) {
      log("archive compare card", e);
      return false;
    }
  },
  // Zahl der Karten, die das Archiv mit anderem Inhalt hat (seit dem letzten Lauf hier oder dort bearbeitet). Nicht
  // vergleichbare zählen mit; überschrieben wird nichts. key: UID der Karte im Archiv (clashes)
  changedCards(source, dest, key = c => c.UID) {
    const byUid = new Map(dest.map(c => [c.UID, c]));
    return source.filter(c => byUid.has(key(c)) && !this.sameCard(c, byUid.get(key(c)))).length;
  },
  // UIDs sind nur innerhalb eines Adressbuchs eindeutig: Steht dieselbe in einem früheren Buch des Laufs (seen: UID →
  // Karte) mit anderem Inhalt, bekommt die Karte im Archiv eine eigene, aus dem Buch abgeleitete UID. So fehlt sie nicht,
  // und der nächste Lauf erkennt sie wieder. Ergebnis: Karte → UID im Archiv, nur für diese Karten
  clashes(source, dir, seen) {
    const own = new Map();
    for (const c of source) {
      const first = seen.get(c.UID);
      if (!first) {
        seen.set(c.UID, c);
      } else if (!this.sameCard(first, c)) {
        own.set(c, `${c.UID}-${dir.UID}`);
      }
    }
    return own;
  },
  // Kopie der Karte mit anderer UID (auch mit dem, was nicht in der vCard steht, z. B. PhotoName; „_…“ gehört zum Server).
  // Was aus der vCard kommt (DisplayName, PrimaryEmail …), steht auch in properties, setProperty() lehnt es aber ab
  cardAs(card, uid) {
    const { VCardUtils, BANISHED_PROPERTIES } = ChromeUtils.importESModule("resource:///modules/VCardUtils.sys.mjs");
    const copy = VCardUtils.vCardToAbCard(card.toVCard(), uid);
    for (const { name, value } of card.properties) {
      name.startsWith("_") || BANISHED_PROPERTIES.includes(name) || copy.setProperty(name, value);
    }
    return copy;
  },
  // strict: ein nicht lesbarer Kalender (z. B. CalDAV-Server nicht erreichbar)
  // ist ein Fehler, keine leere Quelle – sonst zeigte er „0 ✓“
  async events(calendar, strict = false) {
    try {
      return await calendar.getItemsAsArray(Ci.calICalendar.ITEM_FILTER_ALL_ITEMS, 0, null, null);
    } catch (e) {
      if (strict) {
        throw e;
      }
      return [];
    }
  },
  // Ist copy im Archiv noch dieselbe Fassung wie item? Verglichen wird der Inhalt, bei Serien auch jeder geänderte
  // Einzeltermin; quittierte und verschobene Erinnerungen zählen nicht (jeder Kalender merkt sie sich selbst)
  sameEvent(item, copy) {
    const { cal } = ChromeUtils.importESModule("resource:///modules/calendar/calUtils.sys.mjs");
    const plain = i => {
      const c = i.clone();
      for (const [name] of [...c.properties]) {
        if (/^X-MOZ-(LASTACK|SNOOZE-TIME)/.test(name)) {
          c.deleteProperty(name);
        }
      }
      c.alarmLastAck = null; // (X-MOZ-LASTACK steht in Thunderbird hier, nicht in properties)
      return c;
    };
    const same = (a, b) => cal.item.compareContent(plain(a), plain(b));
    const exceptions = i => new Map((i.recurrenceInfo?.getExceptionIds() || [])
      .map(id => [id.nativeTime, i.recurrenceInfo.getExceptionFor(id)]));
    const mine = exceptions(item), theirs = exceptions(copy);
    return same(item, copy) && mine.size == theirs.size && [...mine].every(([id, x]) => theirs.has(id) && same(x, theirs.get(id)));
  },
  // Zahl der Termine und Aufgaben, die das Archiv in anderer Fassung hat; sonst wie changedCards
  changedEvents(source, dest) {
    const byId = new Map(dest.map(i => [i.id, i]));
    return source.filter(i => {
      const other = byId.get(i.id);
      try {
        return !!other && !this.sameEvent(i, other);
      } catch (e) {
        log("archive compare event", e);
        return true;
      }
    }).length;
  },
  // lokales Adressbuch „<Konto> (Archiv)“ (vorhandenes wiederverwenden)
  targetBook(server) {
    const name = this.targetName(server);
    const local = d => d.dirType == Ci.nsIAbManager.JS_DIRECTORY_TYPE && d.dirName == name;
    let book = MailServices.ab.directories.find(local);
    if (!book) {
      const id = MailServices.ab.newAddressBook(name, "", Ci.nsIAbManager.JS_DIRECTORY_TYPE);
      book = MailServices.ab.getDirectoryFromId(id) || MailServices.ab.directories.find(local);
    }
    return book || null;
  },
  // lokaler Kalender „<Konto> (Archiv)“ (vorhandenen wiederverwenden)
  targetCalendar(server) {
    const { cal } = ChromeUtils.importESModule("resource:///modules/calendar/calUtils.sys.mjs");
    const name = this.targetName(server);
    let c = cal.manager.getCalendars().find(x => x.type == "storage" && x.name == name);
    if (!c) {
      c = cal.manager.createCalendar("storage", Services.io.newURI("moz-storage-calendar://"));
      c.name = name;
      cal.manager.registerCalendar(c);
    }
    return c;
  },
  // Kontakte und Termine kopieren, nur Neues (Vergleich über die UID)
  async runExtras(server, job, progress) {
    const extras = this.extras(server);
    const seen = new Map(); // (Kontakte der bisherigen Bücher dieses Laufs, siehe clashes)
    let book = null, calendar = null;
    for (const x of extras) {
      if (job.stop) {
        return;
      }
      progress(x, { state: "busy", copied: 0 });
      let total = 0, copied = 0, failed = false, archived = 0, read = false, changed = 0, changedEvents = 0, lists = 0;
      try {
        if (x.kind == "contacts") {
          book ||= this.targetBook(server);
          const src = this.cards(x.source);
          const have = src && this.cards(book);
          if (src && have) {
            total = src.length;
            read = true;
            const own = this.clashes(src, x.source, seen);
            const key = c => own.get(c) || c.UID;
            const { fresh } = this.newOnly(src, have, key);
            // schon Vorhandenes bleibt, wie es ist; weicht es ab oder fehlen Verteilerlisten, gibt es kein „✓“
            changed = this.changedCards(src, have, key);
            lists = x.source.childCards.filter(c => c.isMailList).length;
            for (const card of fresh) {
              // ein abgelehnter Kontakt hält die folgenden nicht auf; ein „✓“ gibt es dann nicht
              try {
                book.addCard(own.has(card) ? this.cardAs(card, own.get(card)) : card);
                copied++;
              } catch (e) {
                log("archive contact", e);
                failed = true;
              }
            }
            job.contacts += copied;
            const now = this.cards(book) || [];
            archived = total - this.newOnly(src, now, key).fresh.length;
            // Thunderbird führt einen Kontakt schon im Speicher, wenn das Schreiben in die Datenbank scheitert; nach dem
            // nächsten Start fehlt er. childCardCount zählt die Datenbank: weicht sie ab, kein „✓“, auch im nächsten Lauf
            if (total && now.length != book.childCardCount) {
              log("archive contacts not stored", now.length, book.childCardCount);
              failed = true;
            }
          }
        } else {
          calendar ||= this.targetCalendar(server);
          const src = await this.events(x.source, true);
          total = src.length;
          read = true;
          const have = await this.events(calendar);
          const { fresh } = this.newOnly(src, have, i => i.id);
          // wie bei Kontakten: Vorhandenes bleibt, wie es ist; weicht es ab, gibt es kein „✓“
          changedEvents = this.changedEvents(src, have);
          for (const item of fresh) {
            if (job.stop) {
              break;
            }
            // wie bei Kontakten: ein abgelehnter Termin hält die folgenden nicht auf
            try {
              await calendar.addItem(item.clone());
              copied++;
            } catch (e) {
              log("archive event", e);
              failed = true;
            }
          }
          job.events += copied;
          archived = total - this.newOnly(src, await this.events(calendar), i => i.id).fresh.length;
        }
      } catch (e) {
        log("archive extras", e);
        failed = true;
      }
      // (Kontakte und Termine kommen aus Thunderbirds lokalem Stand; ein Abruf vom Server gehört nicht zu diesem Lauf)
      const v = this.verdict({ readable: read, refreshed: "yes", server: null, source: total, archived, partial: 0, short: 0,
        changed, changedEvents, lists, copyFailed: failed, stopped: job.stop });
      job.results.push({ name: x.name, URI: x.URI, ok: v.ok, reason: v.reason });
      v.ok || job.failed.push(x.name);
      progress(x, { state: v.ok ? "done" : job.stop ? "stopped" : "failed", copied, total, archived, ok: v.ok, reason: v.reason });
    }
  },
  // Mails des Ordners; null, wenn die Ordner-Datenbank nicht lesbar ist (fehlender oder beschädigter Index) –
  // das ist ein Fehler, kein leerer Ordner (sonst „0 ✓“)
  messages(folder) {
    try {
      return [...folder.msgDatabase.enumerateMessages()];
    } catch {
      try {
        return [...folder.messages];
      } catch {
        return null;
      }
    }
  },
  // Frist ohne Fortschritt beim Kopieren: so lange darf nach der letzten Meldung (Start, Fortschritt, neue Mail im
  // Ziel) nichts kommen, dann gilt der Server als ausgefallen. Gemessen am Fortschritt, nicht an der Gesamtdauer
  // (5 Minuten: eine große Mail über eine langsame Leitung meldet zwischendurch nichts; „Anhalten“ wirkt sofort)
  COPY_IDLE_MS: 300000,
  // Kopiervorgänge, deren Ende noch aussteht, auch aufgegebene (Stopp, Frist): { dest (URI), keys }. Thunderbird kopiert sie
  // womöglich später doch noch; ein neuer Lauf kopiert diese Mails nicht ein zweites Mal (inFlightKeys). Dazu account
  // (Name des Archivordners) und lost: nach der Frist aufgegeben (Server ausgefallen), siehe stuck()
  inFlight: new Set(),
  // Steht für das Konto noch ein nach der Frist aufgegebenes Kopieren aus? Dann hilft nur ein Neustart von Thunderbird:
  // weitere Kopien in denselben Ordner stellt Thunderbird dahinter an. Meldet es doch noch sein Ende, ist das vorbei
  stuck(account) {
    return [...this.inFlight].some(f => f.lost && f.account == account);
  },
  // Schlüssel der Mails, die gerade noch unterwegs in den Archivordner dest sind
  inFlightKeys(dest) {
    const out = new Set();
    for (const f of this.inFlight) {
      if (f.dest == dest?.URI) {
        f.keys.forEach(k => out.add(k));
      }
    }
    return out;
  },
  // Mails kopieren (nie verschieben: am Server wird nichts gelöscht). Ergebnis true/false nach Thunderbirds Ende des
  // Kopierens; null, wenn das Warten aufgegeben wurde: stop() wahr oder idleMs lang kein Fortschritt (Server ausgefallen).
  // Ein später doch noch gemeldetes Ende ändert dann nichts mehr am Ergebnis; was ankommt, liegt im Archiv und wird beim
  // nächsten Lauf als vorhanden erkannt
  copy(src, hdrs, dest, win, { stop = () => false, idleMs = this.COPY_IDLE_MS, account = "" } = {}) {
    const { setTimeout, clearTimeout } = this.timers();
    return new Promise(resolve => {
      const flight = { dest: dest?.URI, keys: hdrs.map(h => this.msgKey(h)), account, lost: false };
      this.inFlight.add(flight);
      let settled = false, t = null, last = Date.now();
      const settle = v => {
        if (!settled) {
          settled = true;
          clearTimeout(t);
          resolve(v);
        }
      };
      const end = status => {
        this.inFlight.delete(flight);
        settle(Components.isSuccessCode(status));
      };
      const alive = () => {
        last = Date.now();
      };
      const count = () => {
        try {
          return dest.getTotalMessages(false);
        } catch {
          return -1;
        }
      };
      let seen = count();
      const tick = () => {
        const n = count();
        if (n != seen) {
          seen = n;
          alive();
        }
        if (stop() || Date.now() - last >= idleMs) {
          flight.lost = !stop();
          settle(null);
        } else {
          t = setTimeout(tick, 500);
        }
      };
      t = setTimeout(tick, 500);
      try {
        MailServices.copy.copyMessages(src, hdrs, dest, false, {
          QueryInterface: ChromeUtils.generateQI(["nsIMsgCopyServiceListener"]),
          onStartCopy: alive, onProgress: alive, setMessageKey: alive, getMessageId() {},
          onStopCopy: end,
          // ältere Schreibweise
          OnStartCopy: alive, OnProgress: alive, SetMessageKey: alive, GetMessageId() {},
          OnStopCopy: end,
        }, null, false);
      } catch (e) {
        log("archive copy", e);
        this.inFlight.delete(flight);
        settle(false);
      }
    });
  },
  // Mails in Päckchen kopieren; scheitert ein Päckchen, jede seiner noch fehlenden Mails einzeln versuchen, die nicht
  // kopierbaren überspringen und weiterkopieren (sonst bräche der Ordner bei jedem Lauf an derselben Mail ab).
  // copy(part) → true/false; stop() bricht vor dem nächsten Päckchen ab; done(n) nach jedem Päckchen mit der Zahl
  // bisher kopierter Mails. pending(part) → die Mails des Päckchens, die im Ziel noch fehlen (Ziel neu gelesen; null:
  // Ziel nicht lesbar); was vor dem Abbruch schon angekommen ist, zählt als kopiert und wird nicht ein zweites Mal kopiert.
  // Abbruch des Ordners (aborted, Rest nicht versucht und nicht als nicht kopierbar gezählt): nach maxFails gescheiterten
  // Einzelversuchen in Folge, wenn offline() wahr ist, wenn pending null liefert, oder mit probe schon nach dem ersten
  // gescheiterten Päckchen (nach einem abgebrochenen Ordner beginnen die folgenden nur mit einem Päckchen).
  // Liefert copy null (Warten aufgegeben: Stopp oder Frist ohne Fortschritt), endet der Ordner sofort ohne Einzelversuche;
  // als kopiert zählt nur, was pending zufolge schon im Ziel liegt; hung (und aborted): aufgegeben ohne Stopp (Server
  // ausgefallen).
  // Ergebnis: { copied, failed: [nicht kopierbare Mails], aborted, hung }
  async copyBatched(items, copy, { size = 100, stop = () => false, done = () => {}, pending = null,
    offline = () => false, maxFails = 10, probe = false } = {}) {
    let copied = 0, streak = 0, aborted = false, hung = false;
    const failed = [];
    // Warten aufgegeben: nur Bestätigtes zählen, keine Einzelversuche
    const giveUp = async part => {
      const left = pending ? await pending(part) : part;
      if (left) {
        copied += part.length - left.length;
      }
      // (bei Stopp kein Abbruch wegen Fehler: der Ordner heißt „angehalten“, nicht „Kopieren gescheitert“)
      hung = aborted = !stop();
      done(copied);
    };
    for (let i = 0; i < items.length && !stop() && !aborted; i += size) {
      const part = items.slice(i, i + size);
      const ok = await copy(part);
      if (ok) {
        copied += part.length;
        streak = 0;
        probe = false;
        done(copied);
        continue;
      }
      if (ok == null) {
        await giveUp(part);
        break;
      }
      // vor den Einzelversuchen nachsehen, was vom Päckchen schon im Ziel liegt
      const left = pending ? await pending(part) : part;
      if (!left) {
        aborted = true;
        break;
      }
      copied += part.length - left.length;
      if (probe || offline()) {
        aborted = true;
      } else if (part.length == 1 && left.length) {
        failed.push(part[0]);
        ++streak >= maxFails && (aborted = true);
      } else {
        for (const one of left) {
          if (stop()) {
            break;
          }
          const einzeln = await copy([one]);
          if (einzeln == null) {
            await giveUp([one]);
            break;
          }
          if (einzeln) {
            copied++;
            streak = 0;
          } else {
            failed.push(one);
            if (++streak >= maxFails || offline()) {
              aborted = true;
              break;
            }
          }
        }
      }
      done(copied);
    }
    return { copied, failed, aborted, hung };
  },
  // alle zu archivierenden Unterordner unter folder (ohne Papierkorb, Spam …), z. B. eines Ordners, dessen
  // Zielordner sich nicht anlegen ließ: jeder wird als „nicht kopiert“ gemeldet statt still ausgelassen
  below(folder) {
    const out = [];
    const walk = f => {
      for (const sub of f.subFolders || []) {
        if (sub.getFlag(this.SKIP) || sub.flags & this.SKIP) {
          continue;
        }
        out.push(sub);
        walk(sub);
      }
    };
    walk(folder);
    return out;
  },
  // zu archivierende Ordner (ohne Papierkorb, Spam, Entwürfe …) mit Pfad und Tiefe
  plan(server) {
    const out = [];
    const walk = (folder, depth, path) => {
      for (const sub of folder.subFolders) {
        if (sub.getFlag(this.SKIP) || sub.flags & this.SKIP) {
          continue;
        }
        const p = [...path, sub.name];
        out.push({ folder: sub, depth, path: p.join("/"), name: folderPlainName(sub),
          count: sub.getTotalMessages(false), size: Number(sub.sizeOnDisk) || 0 });
        walk(sub, depth + 1, p);
      }
    };
    walk(server.rootFolder, 0, []);
    return out;
  },
  // geschätzter Platzbedarf: gemeldete Größe; nur bei IMAP und nur, wenn die Größe fehlt (0 oder unter 2 KB je
  // Mail, der Ordner meldet ohne lokal gespeicherte Mails zu wenig), mindestens 100 KB je Mail
  needBytes(count, size, type) {
    const n = Number(count) || 0;
    const b = Number(size) || 0;
    return type == "imap" && (b <= 0 || b < n * 2000) ? Math.max(b, n * 100000) : b;
  },
  // Bedarf für das, was im Archiv noch fehlt: der kleinere Wert aus (a) Bedarf minus Größe des vorhandenen Archivs und
  // (b) Bedarf mal Anteil der fehlenden Mails (alle minus archivierte); nie unter 0. (b) gilt nur bei geschätzter Größe
  // (IMAP ohne lokale Mails), denn dort passt die echte Archivgröße nicht zur Schätzung je Mail; sonst und ohne Zahlen gilt (a)
  missingBytes(bedarf, archiv, alle, archiviert, geschaetzt = false) {
    const b = Number(bedarf) || 0;
    const a = Math.max(0, b - (Number(archiv) || 0));
    const n = Number(alle) || 0;
    if (!geschaetzt || !n || archiviert == null) {
      return a;
    }
    return Math.min(a, b * Math.max(0, n - (Number(archiviert) || 0)) / n);
  },
  // Zahl der Mails im vorhandenen Archiv des Kontos (0, wenn es keines gibt)
  archiveCount(server) {
    try {
      const f = MailServices.accounts.localFoldersServer.rootFolder.getChildNamed(this.targetName(server));
      let sum = 0;
      const walk = x => {
        sum += Number(x.getTotalMessages(false)) || 0;
        for (const sub of x.subFolders || []) {
          walk(sub);
        }
      };
      if (f) {
        walk(f);
      }
      return sum;
    } catch {
      return 0;
    }
  },
  // Größe des vorhandenen Archivs des Kontos unter Lokale Ordner (0, wenn es keines gibt)
  archiveBytes(server) {
    try {
      const f = MailServices.accounts.localFoldersServer.rootFolder.getChildNamed(this.targetName(server));
      let sum = 0;
      const walk = x => {
        sum += Number(x.sizeOnDisk) || 0;
        for (const sub of x.subFolders || []) {
          walk(sub);
        }
      };
      if (f) {
        walk(f);
      }
      return sum;
    } catch {
      return 0;
    }
  },
  // reicht der freie Platz (null: unbekannt, dann nicht sperren) für Bedarf plus Reserve (500 MB)?
  enoughSpace(bedarf, frei, reserve = 500e6) {
    return frei == null || !Number.isFinite(Number(frei)) || Number(frei) >= (Number(bedarf) || 0) + reserve;
  },
  // freier Platz dort, wo Lokale Ordner liegen (null: unbekannt)
  freeSpace() {
    try {
      return MailServices.accounts.localFoldersServer.localPath.diskSpaceAvailable;
    } catch {
      return null;
    }
  },
  async run(server, win, status = () => {}, progress = () => {}) {
    if (this.running) {
      return null;
    }
    const job = { stop: false, hung: false, folders: 0, copied: 0, skipped: 0, uncopyable: 0, contacts: 0, events: 0, failed: [], done: [], results: [] };
    this.running = job;
    // jeder Text auch in den Baustein unten in der Seitenleiste (statusbaustein.js), mit klarem Ende
    const dialog = status;
    status = text => {
      dialog(text);
      StatusBaustein.melden("archiv", { text });
    };
    StatusBaustein.melden("archiv", { start: true });
    try {
      job.name = this.targetName(server);
      // Hängt noch ein aufgegebenes Kopieren, sagt jede Statuszeile ab dem Start, was zu tun ist
      const say = text => status([text, this.stuck(job.name) ? tr("Restart Thunderbird, then archive again.") : null]
        .filter(Boolean).join(" "));
      // Offline fragt Thunderbird den Server nicht; ein „✓“ hieße dann nichts – gar nicht erst beginnen
      if (Services.io.offline) {
        job.offline = true;
        return job;
      }
      this.stuck(job.name) && say("");
      // Lokale Ordner wie beim PST-Import (in einem Profil nur mit Konten legt Thunderbird sie erst bei Bedarf an)
      const local = PstImport.localRoot();
      const target = await this.child(local, job.name);
      if (!target) {
        job.failed.push(job.name);
        return job;
      }
      // POP3: einmal je Konto neue Mails abholen; der Stand gilt für alle Ordner des Kontos
      let pop = null;
      if (server.type == "pop3") {
        say(tr("Getting new messages…"));
        pop = await this.fetchPop(server, win);
      }
      const key = h => this.msgKey(h);
      const walk = async (src, destParent) => {
        for (const sub of src.subFolders) {
          // (Server ausgefallen: die übrigen Ordner nicht mehr versuchen, der Abschluss nennt sie „nicht kopiert“)
          if (job.stop || job.hung) {
            return;
          }
          if (sub.getFlag(this.SKIP) || sub.flags & this.SKIP) {
            continue;
          }
          const dest = await this.child(destParent, sub.name);
          if (!dest) {
            // Ordner und alle seine Unterordner (die ohne Ziel nicht besucht werden) als „nicht kopiert“ melden
            for (const f of [sub, ...this.below(sub)]) {
              job.results.push({ name: folderPlainName(f), URI: f.URI, ok: false, reason: "not-copied" });
              job.failed.push(folderPlainName(f));
              progress(f, { state: "failed", copied: 0, total: 0, archived: 0, ok: false, reason: "not-copied" });
            }
            continue;
          }
          job.folders++;
          say(tr("Archiving {folder}…", { folder: folderPlainName(sub) }));
          progress(sub, { state: "busy", copied: 0 });
          const st = pop ? { refreshed: pop, server: null } : await this.update(sub);
          let hdrs = this.messages(sub);
          // Archivordner nicht lesbar: nichts kopieren (sonst käme alles ein zweites Mal hinein), Urteil „nicht lesbar“
          let readable = hdrs != null && this.messages(dest) != null;
          hdrs ||= [];
          let mine = 0, skipped = 0, copyFailed = false;
          // Kamen während des Kopierens noch Kopfzeilen dazu, auch sie kopieren (höchstens drei Runden)
          for (let round = 0; round < 3 && readable; round++) {
            // nur Mails, die im Archivordner noch fehlen
            const have = this.messages(dest);
            if (!have) {
              readable = false;
              break;
            }
            const { fresh, known } = this.compare(hdrs, have, key, Ci.nsMsgMessageFlags.Partial);
            if (!round) {
              job.skipped += skipped = known;
            }
            // Mails, die ein aufgegebener Kopiervorgang (früherer Lauf, Server ausgefallen) noch bringen kann, nicht ein
            // zweites Mal kopieren: sie fehlen im Archiv, der Ordner bekommt kein „✓“, ein späterer Lauf holt sie nach
            const busy = this.inFlightKeys(dest);
            // In einen Ordner mit aufgegebenem Kopieren gar nichts: es hinge dahinter und wartete noch einmal die Frist ab
            const blocked = [...this.inFlight].some(f => f.lost && f.dest == dest.URI);
            const todo = blocked ? [] : busy.size ? fresh.filter(h => !busy.has(key(h))) : fresh;
            const base = mine;
            const r = await this.copyBatched(todo, part => this.copy(sub, part, dest, win, { stop: () => job.stop, account: job.name }), {
              stop: () => job.stop,
              // nach einem gescheiterten Päckchen: Ziel neu lesen, nur das noch Fehlende einzeln versuchen
              pending: part => {
                const now = this.messages(dest);
                if (!now) {
                  return null;
                }
                const want = new Set(this.compare(hdrs, now, key, Ci.nsMsgMessageFlags.Partial).fresh);
                return part.filter(x => want.has(x));
              },
              offline: () => Services.io.offline,
              probe: job.copyBroken,
              done: n => {
                mine = base + n;
                say(trn("Archiving {folder}… {n} message", "Archiving {folder}… {n} messages", job.copied + n, { folder: folderPlainName(sub) }));
                progress(sub, { state: "busy", copied: skipped + mine, total: hdrs.length });
              },
            });
            job.copied += r.copied;
            mine = base + r.copied;
            // nicht kopierbare Mails: gezählt und gemeldet, der Rest des Ordners ist trotzdem kopiert
            if (r.failed.length) {
              job.uncopyable += r.failed.length;
              copyFailed = true;
            }
            // Ordner abgebrochen (Netz weg, Platte voll …): Grund „Kopieren gescheitert“, die folgenden Ordner beginnen
            // nur mit einem Päckchen; klappt eines wieder, wird normal weiterkopiert
            if (r.aborted) {
              copyFailed = job.copyBroken = true;
              job.hung ||= r.hung;
            } else if (r.copied) {
              job.copyBroken = false;
            }
            const now = this.messages(sub) || hdrs;
            if (copyFailed || job.stop || now.length <= hdrs.length) {
              break;
            }
            hdrs = now;
          }
          // Abschluss: wie viele Mails der Quelle jetzt im Archiv liegen, und ob der Stand bestätigt ist
          const destNow = this.messages(dest);
          readable &&= destNow != null;
          const inDest = destNow || [];
          const { archived, partial } = this.compare(hdrs, inDest, key, Ci.nsMsgMessageFlags.Partial);
          // Meldet der Server mehr Mails als lokal: nachsehen, ob die übrigen dort nur als gelöscht markiert sind. Ist das
          // je Mail geklärt, zählt als Zahl am Server nur noch, was dort nicht gelöscht ist
          let onServer = st.server, absent = null;
          if (readable && st.refreshed == "yes" && st.server != null && st.server > hdrs.length && !job.stop) {
            absent = this.absentCount(await this.serverUids(sub), hdrs.map(h => this.serverUid(h)), st.server);
            absent != null && (onServer = hdrs.length + absent);
          }
          const v = this.verdict({ readable, refreshed: st.refreshed, server: onServer, absent, source: hdrs.length, archived,
            partial, short: this.shortCopies(hdrs, inDest, key),
            copyFailed, stopped: job.stop });
          job.results.push({ name: folderPlainName(sub), URI: sub.URI, ok: v.ok, reason: v.reason,
            more: onServer != null ? onServer - hdrs.length : null });
          v.ok || job.failed.push(folderPlainName(sub));
          job.done.push({ folder: sub, dest, source: hdrs.length });
          progress(sub, { state: v.ok ? "done" : job.stop ? "stopped" : "failed", copied: mine, total: hdrs.length, archived,
            server: onServer, ok: v.ok, reason: v.reason });
          await walk(sub, dest);
        }
      };
      await walk(server.rootFolder, target);
      if (!job.stop && !job.hung) {
        await this.runExtras(server, job, progress);
      }
      job.target = target;
      return job;
    } catch (e) {
      // Unerwarteter Fehler: als „Nicht kopiert“ melden, statt den Assistenten im Zustand „läuft“ hängen zu lassen
      // (Start gesperrt, „Stop“ ohne Wirkung)
      let name = "";
      try {
        name = this.targetName(server);
      } catch {} // gewollt: Ziel nicht bestimmbar, unten steht der Ersatzname
      job.failed.push(name || tr("Archive"));
      job.error = String(e?.message || e);
      return job;
    } finally {
      this.running = null;
      StatusBaustein.melden("archiv", { stopp: true });
    }
  },
};

// Assistent „Konto lokal archivieren“ (eigenes kleines Fenster wie „Postfach
// exportieren“ bei Apple Mail): Konto wählen, Übersicht (Ordner, Anzahl,
// geschätzte Größe, freier Platz), Start, Fortschritt je Ordner, Abbruch,
// Abschluss mit Vergleich Quelle/Archiv
ArchiveAccount.openWizard = function (mailWin, server) {
  const existing = Services.wm.getEnumerator(null);
  for (const x of existing) {
    if (x.location?.href.startsWith("resource://mailcards/about/archive.html")) {
      x.focus();
      return x;
    }
  }
  const hw = mailWin.openDialog("resource://mailcards/about/archive.html", "halo-archive",
    "chrome,dialog=yes,centerscreen,resizable=yes,width=460,height=480");
  // (wie beim Hilfe-Fenster: auf das geladene Dokument warten – ein „load“
  // am zurückgegebenen Fenster kommt nicht immer an)
  let tries = 0;
  const wait = () => {
    if (Cu.isDeadWrapper(hw) || hw.closed || tries++ > 100) {
      return;
    }
    const doc = hw.document;
    if (doc?.documentURI?.startsWith("resource://mailcards/about/archive.html") && doc.readyState == "complete" && doc.body) {
      build(doc);
    } else {
      mailWin.setTimeout(wait, 30);
    }
  };
  mailWin.setTimeout(wait, 30);
  const build = doc => {
    doc.title = tr("Archive Account Locally");
    const el = (tag, cls, text) => {
      const e = doc.createElement(tag);
      if (cls) {
        e.className = cls;
      }
      if (text != null) {
        e.textContent = text;
      }
      return e;
    };
    const servers = MailServices.accounts.accounts.map(a => a.incomingServer).filter(sv => sv && ArchiveAccount.canArchive(sv.rootFolder));
    let current = servers.includes(server) ? server : servers[0];
    const h1 = el("h1", null, tr("Archive Account Locally"));
    const pickAccount = el("select");
    for (const sv of servers) {
      const o = el("option", null, sv.prettyName);
      o.value = sv.key;
      pickAccount.append(o);
    }
    const summary = el("p", "summary");
    const list = el("div", "folders");
    const table = el("table");
    list.append(table);
    const note = el("p", "note", tr("The copy goes to {local}. Only subscribed folders are copied; Trash, Spam, Drafts, Templates and Outbox are left out.", { local: localFoldersName() }));
    const cancel = el("button", "capsule");
    const start = el("button", "capsule primary");
    cancel.append(el("span", "label", tr("Cancel")));
    start.append(el("span", "label", tr("Start")));
    const buttons = el("div", "buttons");
    buttons.append(cancel, start);
    doc.body.replaceChildren(h1, pickAccount, summary, list, note, buttons);
    const mb = n => (n >= 1e9 ? `${(n / 1e9).toFixed(1)} GB` : `${Math.max(1, Math.round(n / 1e6))} MB`);
    const rows = new Map();
    let phase = "overview";
    const show = () => {
      pickAccount.value = current?.key || "";
      rows.clear();
      const plan = current ? ArchiveAccount.plan(current) : [];
      table.replaceChildren(...plan.map(p => {
        const tr0 = el("tr");
        const name = el("td", "name", p.name);
        name.style.paddingInlineStart = `${12 + p.depth * 14}px`;
        const num = el("td", "num", String(p.count));
        tr0.append(name, num);
        rows.set(p.folder.URI, { tr: tr0, num, count: p.count, name: p.name });
        return tr0;
      }));
      // Kontakte und Kalender des Kontos als eigene Zeilen (Termine zählt der Kalender später)
      const extras = current ? ArchiveAccount.extras(current) : [];
      for (const x of extras) {
        const tr0 = el("tr");
        tr0.dataset.kind = x.kind;
        const num = el("td", "num", x.count == null ? "…" : String(x.count));
        tr0.append(el("td", "name", x.name), num);
        table.append(tr0);
        rows.set(x.URI, { tr: tr0, num, count: x.count, name: x.name });
        if (x.count == null) {
          ArchiveAccount.events(x.source).then(list => {
            if (!gone() && num.textContent == "…") {
              num.textContent = String(list.length);
            }
          });
        }
      }
      note.textContent = tr("The copy goes to {local}. Only subscribed folders are copied; Trash, Spam, Drafts, Templates and Outbox are left out.", { local: localFoldersName() }) +
        (extras.length ? ` ${tr("Contacts and calendars of the account go to a local address book and calendar.")}` : "");
      const total = plan.reduce((a, p) => a + p.count, 0);
      const need = plan.reduce((a, p) => a + ArchiveAccount.needBytes(p.count, p.size, current.type), 0);
      const known = plan.reduce((a, p) => a + (Number(p.size) || 0), 0);
      // geschätzt: needBytes hat mindestens einen Ordner hochgerechnet (Summe größer als die gemeldete)
      const size = ArchiveAccount.missingBytes(need, ArchiveAccount.archiveBytes(current), total,
        ArchiveAccount.archiveCount(current), need > known);
      const free = ArchiveAccount.freeSpace();
      const roomy = ArchiveAccount.enoughSpace(size, free);
      summary.textContent = [trn("{n} message in {folders}", "{n} messages in {folders}", total, { folders: foldersText(plan.length) }),
        size ? tr("about {size}", { size: mb(size) }) : null,
        free != null ? tr("{size} free", { size: mb(free) }) : null,
        roomy ? null : tr("Not enough free space for the copy.")].filter(Boolean).join(" · ");
      start.disabled = (!plan.length && !extras.length) || !roomy;
    };
    pickAccount.addEventListener("change", () => {
      current = servers.find(sv => sv.key == pickAccount.value) || current;
      show();
    });
    // Fenster zu (Schließknopf, Update ohne Neustart): das Archivieren hält erst nach dem
    // laufenden Ordner an – seine Meldungen nicht mehr in die Zeilen des toten Fensters schreiben.
    // Zuerst prüfen, ob das Fenster selbst schon tot ist: unter Linux wirft sonst schon hw.closed
    // „can't access dead object“
    const gone = () => Cu.isDeadWrapper(hw) || hw.closed || Cu.isDeadWrapper(doc);
    const progress = (folder, st) => {
      const r = rows.get(folder.URI);
      if (!r || gone()) {
        return;
      }
      r.tr.dataset.state = st.state;
      if (st.state == "busy") {
        r.num.textContent = st.total ? `${st.copied} / ${st.total}` : "…";
        r.tr.scrollIntoView({ block: "nearest" });
      } else if (st.archived != null) {
        // Abschluss: „✓“ nur mit bestätigtem Urteil (ArchiveAccount.verdict); sonst Archiv / Quelle (bzw. Zahl am Server,
        // wenn sie größer ist) und der Grund
        const of = Math.max(st.total || 0, st.server || 0);
        const why = ArchiveAccount.reasonText(st.reason, st.server != null ? st.server - (st.total || 0) : null);
        r.num.textContent = st.ok ? `${st.total} ✓` : `${st.archived} / ${of} · ${why}`;
        r.tr.title = st.ok ? "" : why;
        if (!st.ok && st.state == "done") {
          r.tr.dataset.state = "failed";
        }
      }
    };
    cancel.addEventListener("click", () => {
      if (phase == "running") {
        ArchiveAccount.running && (ArchiveAccount.running.stop = true);
      } else {
        hw.close();
      }
    });
    start.addEventListener("click", async () => {
      if (phase == "finished") {
        hw.close();
        return;
      }
      if (phase != "overview" || !current) {
        return;
      }
      phase = "running";
      const startTime = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
      pickAccount.disabled = true;
      start.disabled = true;
      cancel.querySelector(".label").textContent = tr("Stop");
      const planned = [...rows].map(([URI, r]) => ({ URI, name: r.name }));
      const job = await ArchiveAccount.run(current, mailWin, text => !gone() && (summary.textContent = text), progress);
      if (!job && !gone()) {
        // ein anderer Lauf endet gerade erst (Fenster mittendrin geschlossen und neu geöffnet): „Start“ bleibt benutzbar
        phase = "overview";
        pickAccount.disabled = false;
        start.disabled = false;
        cancel.querySelector(".label").textContent = tr("Cancel");
        return;
      }
      phase = "finished";
      if (gone()) {
        return;
      }
      const end = ArchiveAccount.summary(job, planned, startTime);
      summary.textContent = end.lines.join(" ");
      // Kommt das alte Kopieren doch noch zu Ende, verschwindet der Hinweis auf den Neustart auch aus diesem Abschluss
      if (!end.ok && ArchiveAccount.stuck(job.name)) {
        const recheck = () => {
          if (gone()) {
            return;
          }
          if (ArchiveAccount.stuck(job.name)) {
            mailWin.setTimeout(recheck, 1000);
          } else {
            summary.textContent = ArchiveAccount.summary(job, planned, startTime).lines.join(" ");
          }
        };
        mailWin.setTimeout(recheck, 1000);
      }
      if (job.offline) {
        // nichts begonnen: nach dem Wechsel auf „online“ erneut starten
        phase = "overview";
        pickAccount.disabled = false;
        start.disabled = false;
        cancel.querySelector(".label").textContent = tr("Cancel");
        return;
      }
      // Zeilen ohne Ergebnis (gestoppt, Fehler, Zielordner nicht anlegbar) nicht mit ihrer Zahl stehen lassen
      for (const r of rows.values()) {
        if (!["done", "failed", "stopped"].includes(r.tr.dataset.state)) {
          r.tr.dataset.state = "failed";
          r.num.textContent = ArchiveAccount.reasonText("not-copied");
        }
      }
      note.textContent = end.note;
      cancel.hidden = true;
      start.disabled = false;
      start.querySelector(".label").textContent = tr("Done");
    });
    hw.addEventListener("unload", () => {
      if (phase == "running" && ArchiveAccount.running) {
        ArchiveAccount.running.stop = true;
      }
    });
    show();
  };
  return hw;
};

// Kontextmenü eines Kontos in der Ordnerliste: „Archive Account Locally…“
function hookArchiveAccount(a3, restorers) {
  const doc = a3.document;
  const popup = doc.getElementById("folderPaneContext");
  const mailWin = a3.browsingContext?.topChromeWindow;
  if (!popup || !mailWin || doc.getElementById("mcArchiveAccount")) {
    return;
  }
  // für den automatischen Test: Kopieren ohne Assistent anstoßen bzw. ihn öffnen
  mailWin.__mcArchiveAccount = server => ArchiveAccount.run(server, mailWin);
  mailWin.__mcArchiveWizard = server => ArchiveAccount.openWizard(mailWin, server);
  mailWin.__mcArchiveRunning = () => !!ArchiveAccount.running;
  const item = doc.createXULElement("menuitem");
  item.id = "mcArchiveAccount";
  const anchor = doc.getElementById("folderPaneContext-properties") || popup.lastElementChild;
  anchor.before(item);
  item.addEventListener("command", () => {
    if (ArchiveAccount.running) {
      ArchiveAccount.running.stop = true;
      return;
    }
    // (beim Öffnen des Menüs gemerkt – nach dem Schließen ist es nicht mehr gesetzt)
    const folder = item.__mcFolder || a3.folderPaneContextMenu?.activeFolder;
    if (!ArchiveAccount.canArchive(folder)) {
      return;
    }
    ArchiveAccount.openWizard(mailWin, folder.server);
  });
  const onShow = event => {
    if (event.target != popup) {
      return;
    }
    const folder = a3.folderPaneContextMenu?.activeFolder;
    item.__mcFolder = folder;
    item.hidden = !ArchiveAccount.canArchive(folder);
    item.setAttribute("label", ArchiveAccount.running ? tr("Stop Archiving") : tr("Archive Account Locally…"));
  };
  popup.addEventListener("popupshowing", onShow);
  restorers.push(() => {
    popup.removeEventListener("popupshowing", onShow);
    item.remove();
    delete mailWin.__mcArchiveAccount;
    delete mailWin.__mcArchiveWizard;
    delete mailWin.__mcArchiveRunning;
  });
}
