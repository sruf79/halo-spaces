#!/usr/bin/env python3
"""Bildvergleich der Sparmodus-Arbeit (Termin „Sparmodus-Arbeit in den Lücken“, ERGÄNZUNG director 8.12.2026, Inhalt 2):
die Bilder eines Rundgangs D1 (tests/rundgang-d1.zsh) gegen die Vergleichsbilder des letzten Release (Rundgang D1 am
Release-Commit, ~/halo-nacht/vergleich-<Version>/), ohne KI und ohne Thunderbird.

    python3 tests/bildvergleich.py <Vergleichsordner> <neuer Ordner>

Je Bildname (*.png in beiden Ordnern): gleich (Pixel gleich), Abweichung (Pixel geändert: Symbole, Anordnung, Abstände;
umschließendes Rechteck der Änderung und Anteil geänderter Bytes), seit Release geändert (wie Abweichung, aber der Name
passt auf eine Zeile in <Vergleichsordner>/seit-release-geaendert.txt oder in der Datei des designers
(/Users/neosky.cat/halo-designer/seit-release-geaendert.txt, Ort mit HALO_SEIT_RELEASE_DESIGNER überschreibbar): gewollte Änderung, bis der designer die
Vergleichsbilder nach dem Release erneuert; Zeile „<Name oder Muster mit *> [Satz]“, „#“ Kommentar), fehlt (nur im
Vergleich) oder neu (nur im neuen Ordner). Je Abweichung und je „seit Release geändert“ ein markiertes Bild
<neuer Ordner>/vergleich/<Name> (das neue Bild mit rotem Rahmen um die Änderung); vorher = Vergleichsordner, nachher =
neuer Ordner. Ergebnis: <neuer Ordner>/VERGLEICH.md und vergleich.json; Ausgabe eine Zeile
„<gleich> <Abweichungen> <seit Release geändert> <fehlt> <neu>“. Pixel liest sips (macOS, über BMP); ohne sips oder mit
HALO_BV_OHNE_SIPS=1 ein einfacher PNG-Leser (8 Bit, RGB/RGBA/Grau).
"""

import fnmatch
import json
import os
import shutil
import struct
import subprocess
import sys
import tempfile
import zlib

ROT = (255, 40, 40, 255)


def png_lesen(pfad):
    """(Breite, Höhe, Zeilen als RGBA-bytes) aus einer PNG-Datei (8 Bit, ohne Interlace)."""
    data = open(pfad, "rb").read()
    if data[:8] != b"\x89PNG\r\n\x1a\n":
        raise ValueError("kein PNG")
    pos, idat, w, h, ct, bd, il = 8, b"", 0, 0, 0, 0, 0
    while pos < len(data):
        ln, typ = struct.unpack(">I4s", data[pos:pos + 8])
        body = data[pos + 8:pos + 8 + ln]
        if typ == b"IHDR":
            w, h, bd, ct, _c, _f, il = struct.unpack(">IIBBBBB", body[:13])
        elif typ == b"IDAT":
            idat += body
        pos += 12 + ln
    if bd != 8 or il or ct not in (0, 2, 4, 6):
        raise ValueError("PNG-Format nicht unterstützt (Bittiefe %d, Farbtyp %d)" % (bd, ct))
    ch = {0: 1, 2: 3, 4: 2, 6: 4}[ct]
    raw, stride = zlib.decompress(idat), w * ch
    zeilen, prev, p = [], bytearray(stride), 0
    for _ in range(h):
        ft = raw[p]; cur = bytearray(raw[p + 1:p + 1 + stride]); p += 1 + stride
        for i in range(stride):
            a = cur[i - ch] if i >= ch else 0
            b = prev[i]
            c = prev[i - ch] if i >= ch else 0
            if ft == 1: cur[i] = (cur[i] + a) & 255
            elif ft == 2: cur[i] = (cur[i] + b) & 255
            elif ft == 3: cur[i] = (cur[i] + ((a + b) >> 1)) & 255
            elif ft == 4:
                pa, pb, pc = abs(b - c), abs(a - c), abs(a + b - 2 * c)
                cur[i] = (cur[i] + (a if pa <= pb and pa <= pc else (b if pb <= pc else c))) & 255
        prev = cur
        o = bytearray(w * 4)
        if ch == 4: o[:] = cur
        elif ch == 3: o[0::4], o[1::4], o[2::4], o[3::4] = cur[0::3], cur[1::3], cur[2::3], b"\xff" * w
        elif ch == 2: o[0::4], o[1::4], o[2::4], o[3::4] = cur[0::2], cur[0::2], cur[0::2], cur[1::2]
        else: o[0::4], o[1::4], o[2::4], o[3::4] = cur, cur, cur, b"\xff" * w
        zeilen.append(bytes(o))
    return w, h, zeilen


def bmp_lesen(pfad):
    """(Breite, Höhe, Zeilen als RGBA-bytes) aus einer BMP-Datei von sips (24 oder 32 Bit, BGR(A))."""
    d = open(pfad, "rb").read()
    off = struct.unpack("<I", d[10:14])[0]
    w, h = struct.unpack("<ii", d[18:26])
    bpp = struct.unpack("<H", d[28:30])[0]
    if bpp not in (24, 32):
        raise ValueError("BMP mit %d Bit" % bpp)
    oben = h < 0; h = abs(h); n = bpp // 8
    stride = (w * n + 3) & ~3
    zeilen = []
    for y in range(h):
        r = d[off + y * stride:off + y * stride + w * n]
        o = bytearray(w * 4)
        o[0::4], o[1::4], o[2::4] = r[2::n], r[1::n], r[0::n]
        o[3::4] = r[3::4] if n == 4 else b"\xff" * w
        zeilen.append(bytes(o))
    if not oben: zeilen.reverse()
    return w, h, zeilen


def bild_lesen(pfad, tmp):
    if not os.environ.get("HALO_BV_OHNE_SIPS") and shutil.which("sips"):
        ziel = os.path.join(tmp, "b.bmp")
        r = subprocess.run(["sips", "-s", "format", "bmp", pfad, "--out", ziel], capture_output=True)
        if r.returncode == 0 and os.path.exists(ziel):
            try: return bmp_lesen(ziel)
            finally: os.remove(ziel)
    return png_lesen(pfad)


def png_schreiben(pfad, w, h, zeilen):
    roh = b"".join(b"\x00" + z for z in zeilen)
    def chunk(t, b): return struct.pack(">I", len(b)) + t + b + struct.pack(">I", zlib.crc32(t + b) & 0xffffffff)
    with open(pfad, "wb") as f:
        f.write(b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", w, h, 8, 6, 0, 0, 0))
                + chunk(b"IDAT", zlib.compress(roh, 6)) + chunk(b"IEND", b""))


def vergleichen(a, b):
    """(geänderte Bytes, Rechteck x0 y0 x1 y1 in Pixeln) zweier gleich großer RGBA-Bilder; (0, None) wenn gleich."""
    n, x0, y0, x1, y1 = 0, None, None, None, None
    for y, (ra, rb) in enumerate(zip(a, b)):
        if ra == rb: continue
        d = int.from_bytes(ra, "big") ^ int.from_bytes(rb, "big")
        x = d.to_bytes(len(ra), "big")
        n += len(x) - x.count(0)
        erst = (len(ra) * 8 - d.bit_length()) // 8
        letzt = len(ra) - 1 - ((d & -d).bit_length() - 1) // 8
        px0, px1 = erst // 4, letzt // 4
        x0 = px0 if x0 is None else min(x0, px0); x1 = px1 if x1 is None else max(x1, px1)
        y0 = y if y0 is None else y0; y1 = y
    return n, (None if n == 0 else (x0, y0, x1, y1))


def markieren(w, h, zeilen, r, dicke=3):
    x0, y0, x1, y1 = r
    x0, y0, x1, y1 = max(0, x0 - dicke - 2), max(0, y0 - dicke - 2), min(w - 1, x1 + dicke + 2), min(h - 1, y1 + dicke + 2)
    rot = bytes(ROT)
    out = [bytearray(z) for z in zeilen]
    for y in range(y0, y1 + 1):
        rand_y = y - y0 < dicke or y1 - y < dicke
        for x in (range(x0, x1 + 1) if rand_y else list(range(x0, min(x1 + 1, x0 + dicke))) + list(range(max(x0, x1 - dicke + 1), x1 + 1))):
            out[y][x * 4:x * 4 + 4] = rot
    return [bytes(z) for z in out]


DESIGNER_LISTE = "/Users/neosky.cat/halo-designer/seit-release-geaendert.txt"


def gewollt_lesen(ref):
    """Quellen zusammengeführt: <Vergleichsordner>/seit-release-geaendert.txt und die Datei des designers
    (HALO_SEIT_RELEASE_DESIGNER überschreibt den Ort); fehlt eine, ist das kein Fehler."""
    aus = []
    for pfad in (os.path.join(ref, "seit-release-geaendert.txt"),
                 os.environ.get("HALO_SEIT_RELEASE_DESIGNER", DESIGNER_LISTE)):
        try:
            for z in open(pfad, encoding="utf-8", errors="replace"):
                z = z.strip()
                if z and not z.startswith("#"):
                    t = z.split(None, 1); aus.append((t[0], t[1] if len(t) > 1 else ""))
        except OSError:
            pass
    return aus


def main(argv):
    if len(argv) != 3 or not os.path.isdir(argv[1]) or not os.path.isdir(argv[2]):
        print("Aufruf: bildvergleich.py <Vergleichsordner> <neuer Ordner>", file=sys.stderr); return 2
    ref, neu = argv[1], argv[2]
    mark = os.path.join(neu, "vergleich")
    gewollt = gewollt_lesen(ref)
    namen_r = {f for f in os.listdir(ref) if f.endswith(".png")}
    namen_n = {f for f in os.listdir(neu) if f.endswith(".png")}
    zeilen = []
    tmp = tempfile.mkdtemp(prefix="halo-bv")
    try:
        for name in sorted(namen_r | namen_n):
            z = {"name": name, "vorher": os.path.join(ref, name), "nachher": os.path.join(neu, name)}
            if name not in namen_n: z.update(status="fehlt"); zeilen.append(z); continue
            if name not in namen_r: z.update(status="neu"); zeilen.append(z); continue
            if open(z["vorher"], "rb").read() == open(z["nachher"], "rb").read():
                z.update(status="gleich"); zeilen.append(z); continue
            try:
                wa, ha, a = bild_lesen(z["vorher"], tmp)
                wb, hb, b = bild_lesen(z["nachher"], tmp)
            except (OSError, ValueError, struct.error, zlib.error) as e:
                z.update(status="abweichung", text="nicht lesbar (%s)" % str(e)[:80]); zeilen.append(z); continue
            if (wa, ha) != (wb, hb):
                n, r, text = wb * hb * 4, (0, 0, wb - 1, hb - 1), "Größe %d × %d statt %d × %d" % (wb, hb, wa, ha)
            else:
                n, r = vergleichen(a, b)
                text = "" if n == 0 else "geändert im Bereich x %d–%d, y %d–%d (%.2f %% der Bytes)" % (r[0], r[2], r[1], r[3], 100.0 * n / (wb * hb * 4))
            if n == 0:
                z.update(status="gleich"); zeilen.append(z); continue
            g = next((s for m, s in gewollt if fnmatch.fnmatch(name, m)), None)
            z.update(status="seit Release geändert" if g is not None else "abweichung", text=text + (" – " + g if g else ""),
                     rechteck=list(r))
            os.makedirs(mark, exist_ok=True)
            z["markiert"] = os.path.join(mark, name)
            png_schreiben(z["markiert"], wb, hb, markieren(wb, hb, b, r))
            zeilen.append(z)
    finally:
        shutil.rmtree(tmp, ignore_errors=True)
    zahl = {s: sum(1 for z in zeilen if z["status"] == s) for s in ("gleich", "abweichung", "seit Release geändert", "fehlt", "neu")}
    quelle = ""
    try:
        quelle = next((l.strip() for l in open(os.path.join(ref, "LIES-MICH.md"), encoding="utf-8") if l.startswith("Version:")), "")
    except OSError:
        pass
    L = ["# Bildvergleich %s" % os.path.basename(os.path.normpath(neu)), "",
         "Vergleichsbilder: %s (%s)" % (ref, quelle or "Version unbekannt"),
         "Ergebnis: %d gleich, %d Abweichungen, %d seit Release geändert, %d fehlen, %d neu" % tuple(zahl.values()), "",
         "Markiert: das neue Bild mit rotem Rahmen um die Änderung (Ordner vergleich/). Gewollte Änderungen trägt der designer",
         "in seit-release-geaendert.txt im Vergleichsordner ein, bis er die Vergleichsbilder nach dem Release erneuert.", ""]
    for titel, st in (("Abweichungen", "abweichung"), ("Seit Release geändert", "seit Release geändert"), ("Fehlt", "fehlt"), ("Neu", "neu")):
        L += ["## " + titel, ""]
        gr = [z for z in zeilen if z["status"] == st]
        L += ["- %s: %s%s" % (z["name"], z.get("text", "") or st,
                              ("; vorher %s, nachher %s, markiert %s" % (z["vorher"], z["nachher"], z["markiert"])) if z.get("markiert") else "")
              for z in gr] or ["- keine"]
        L.append("")
    open(os.path.join(neu, "VERGLEICH.md"), "w", encoding="utf-8").write("\n".join(L))
    json.dump({"vergleich": ref, "quelle": quelle, "bilder": zeilen}, open(os.path.join(neu, "vergleich.json"), "w", encoding="utf-8"),
              ensure_ascii=False, indent=1)
    print(" ".join(str(v) for v in zahl.values()))
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
