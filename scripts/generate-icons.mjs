// Generates simple placeholder extension icons (indigo rounded square with a
// white "M" glyph block) as PNGs, with no image library dependency.
import { deflateSync } from 'node:zlib';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const outDir = join(root, 'public', 'icons');
mkdirSync(outDir, { recursive: true });

const CRC_TABLE = new Int32Array(256).map((_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c;
});

function crc32(buf) {
  let c = 0xffffffff;
  for (const b of buf) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}

function makePng(size) {
  const bg = [79, 70, 229, 255]; // indigo-600
  const fg = [255, 255, 255, 255];
  const raw = Buffer.alloc(size * (1 + size * 4));
  const radius = Math.max(2, Math.round(size / 6));

  const inRoundedSquare = (x, y) => {
    const cx = Math.min(Math.max(x, radius), size - 1 - radius);
    const cy = Math.min(Math.max(y, radius), size - 1 - radius);
    return (x - cx) ** 2 + (y - cy) ** 2 <= radius ** 2;
  };

  // A crude "M": two vertical strokes plus a V between them.
  const stroke = Math.max(1, Math.round(size / 8));
  const left = Math.round(size * 0.22);
  const right = size - left - stroke;
  const top = Math.round(size * 0.28);
  const bottom = size - top;
  const inGlyph = (x, y) => {
    if (y < top || y >= bottom) return false;
    if (x >= left && x < left + stroke) return true;
    if (x >= right && x < right + stroke) return true;
    const t = (y - top) / Math.max(1, bottom - top);
    const midL = left + stroke + t * (size / 2 - left - stroke);
    const midR = right - stroke - t * (right - stroke - size / 2);
    return x >= midL - stroke / 2 && x <= midL + stroke / 2
      ? true
      : x >= midR - stroke / 2 && x <= midR + stroke / 2;
  };

  for (let y = 0; y < size; y++) {
    raw[y * (1 + size * 4)] = 0; // filter: none
    for (let x = 0; x < size; x++) {
      const i = y * (1 + size * 4) + 1 + x * 4;
      const px = !inRoundedSquare(x, y) ? [0, 0, 0, 0] : inGlyph(x, y) ? fg : bg;
      raw[i] = px[0];
      raw[i + 1] = px[1];
      raw[i + 2] = px[2];
      raw[i + 3] = px[3];
    }
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

for (const size of [16, 32, 48, 128]) {
  writeFileSync(join(outDir, `icon${size}.png`), makePng(size));
  console.log(`wrote public/icons/icon${size}.png`);
}
