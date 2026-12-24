import "server-only";

export interface ImageInfo {
  mime: "image/webp" | "image/jpeg" | "image/png";
  width: number;
  height: number;
}

/**
 * What a picture really is, from its own bytes: never from its name or declared type. Null for
 * anything that isn't a complete WebP, JPEG or PNG (SVG included: it can carry scripts).
 */
export function imageInfo(b: Buffer): ImageInfo | null {
  const found = png(b) ?? jpeg(b) ?? webp(b);
  return found && found.width > 0 && found.height > 0 ? found : null;
}

const PNG_START = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

function png(b: Buffer): ImageInfo | null {
  if (b.length < 45 || !b.subarray(0, 8).equals(PNG_START) || b.toString("latin1", 12, 16) !== "IHDR") return null;
  if (b.toString("latin1", b.length - 8, b.length - 4) !== "IEND") return null;
  return { mime: "image/png", width: b.readUInt32BE(16), height: b.readUInt32BE(20) };
}

function jpeg(b: Buffer): ImageInfo | null {
  if (b.length < 20 || b.readUInt16BE(0) !== 0xffd8 || b.readUInt16BE(b.length - 2) !== 0xffd9) return null;
  let at = 2;
  while (at + 9 < b.length) {
    if (b[at] !== 0xff) return null;
    const marker = b[at + 1]!;
    if (marker === 0xff) {
      at += 1; // padding
      continue;
    }
    // Start of frame, except the three codes in that range that mean something else.
    if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
      return { mime: "image/jpeg", height: b.readUInt16BE(at + 5), width: b.readUInt16BE(at + 7) };
    }
    if (marker === 0xda || marker === 0xd9) return null; // the picture began without saying its size
    at += 2 + b.readUInt16BE(at + 2);
  }
  return null;
}

function webp(b: Buffer): ImageInfo | null {
  if (b.length < 30 || b.toString("latin1", 0, 4) !== "RIFF" || b.toString("latin1", 8, 12) !== "WEBP") return null;
  if (b.readUInt32LE(4) + 8 > b.length) return null; // cut short
  const mime = "image/webp" as const;
  switch (b.toString("latin1", 12, 16)) {
    case "VP8 ":
      if (b.readUIntBE(23, 3) !== 0x9d012a) return null;
      return { mime, width: b.readUInt16LE(26) & 0x3fff, height: b.readUInt16LE(28) & 0x3fff };
    case "VP8L": {
      if (b[20] !== 0x2f) return null;
      const bits = b.readUInt32LE(21);
      return { mime, width: (bits & 0x3fff) + 1, height: ((bits >>> 14) & 0x3fff) + 1 };
    }
    case "VP8X":
      return { mime, width: b.readUIntLE(24, 3) + 1, height: b.readUIntLE(27, 3) + 1 };
    default:
      return null;
  }
}
