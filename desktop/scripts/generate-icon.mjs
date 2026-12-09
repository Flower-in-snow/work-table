import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const assetsDir = path.resolve(__dirname, '../assets');
const iconPath = path.join(assetsDir, 'tray-icon.png');

fs.mkdirSync(assetsDir, { recursive: true });

const width = 32;
const height = 32;
const raw = Buffer.alloc((width * 4 + 1) * height, 0);

function setPixel(x, y, r, g, b, a) {
  if (x < 0 || x >= width || y < 0 || y >= height) return;
  const rowOffset = y * (width * 4 + 1) + 1;
  const idx = rowOffset + x * 4;
  raw[idx] = r;
  raw[idx + 1] = g;
  raw[idx + 2] = b;
  raw[idx + 3] = a;
}

// Draw rounded indigo square with clean white Bento grid / checkmark motif
for (let y = 0; y < height; y++) {
  raw[y * (width * 4 + 1)] = 0; // PNG filter type 0
  for (let x = 0; x < width; x++) {
    const cx = Math.max(0, Math.abs(x - 15.5) - 9.5);
    const cy = Math.max(0, Math.abs(y - 15.5) - 9.5);
    const dist = Math.hypot(cx, cy);
    if (dist <= 4.2) {
      // Subtle gradient indigo (#4F46E5 -> #3730A3)
      const t = (x + y) / 62;
      const r = Math.round(79 - t * 24);
      const g = Math.round(70 - t * 22);
      const b = Math.round(229 - t * 66);
      setPixel(x, y, r, g, b, 255);
    }
  }
}

// Draw clean white 2x2 Bento cells
function fillRect(x0, y0, w, h, r, g, b, a) {
  for (let y = y0; y < y0 + h; y++) {
    for (let x = x0; x < x0 + w; x++) {
      setPixel(x, y, r, g, b, a);
    }
  }
}

fillRect(8, 8, 7, 7, 255, 255, 255, 245);
fillRect(17, 8, 7, 7, 255, 255, 255, 190);
fillRect(8, 17, 7, 7, 255, 255, 255, 190);
fillRect(17, 17, 7, 7, 52, 211, 153, 255); // Accent emerald cell

const crcTable = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) {
    c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  crcTable[n] = c >>> 0;
}

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function makeChunk(type, data) {
  const typeBuf = Buffer.from(type, 'ascii');
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcInput = Buffer.concat([typeBuf, data]);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(crcInput), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
const ihdr = Buffer.alloc(13);
ihdr.writeUInt32BE(width, 0);
ihdr.writeUInt32BE(height, 4);
ihdr[8] = 8; // bit depth
ihdr[9] = 6; // RGBA
ihdr[10] = 0;
ihdr[11] = 0;
ihdr[12] = 0;

const idat = zlib.deflateSync(raw);
const png = Buffer.concat([
  signature,
  makeChunk('IHDR', ihdr),
  makeChunk('IDAT', idat),
  makeChunk('IEND', Buffer.alloc(0)),
]);

fs.writeFileSync(iconPath, png);
console.log(`Generated tray icon at ${iconPath}`);
