// アイコン3種(192/512/apple-touch-icon 180)をコードだけで生成してPNGに書き出す(Node、zlibのみ。外部素材・外部URLなし)。
// 使い方: app/ で `node tools/make-icons.mjs` → icons/icon-192.png, icons/icon-512.png, icons/apple-touch-icon.png
// 図柄: 青地にテニスボール(黄緑+白いシーム)とダンベル。tools/make-icons.html のCanvas版と同じ座標。
import { deflateSync } from 'node:zlib';
import { writeFileSync, mkdirSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const BG = [0x1f, 0x6f, 0xeb];
const BALL = [0xd9, 0xf2, 0x4a];
const WHITE = [0xff, 0xff, 0xff];
const SS = 4; // 4x4 スーパーサンプリング

const inRRect = (x, y, x0, y0, x1, y1, r) => {
  if (x < x0 || x > x1 || y < y0 || y > y1) return false;
  const cx = Math.min(Math.max(x, x0 + r), x1 - r), cy = Math.min(Math.max(y, y0 + r), y1 - r);
  return (x - cx) ** 2 + (y - cy) ** 2 <= r * r;
};

// 単位座標(0..1)の1点の色
export function colorAt(x, y) {
  // ダンベル(白)
  if (inRRect(x, y, 0.27, 0.715, 0.73, 0.765, 0.01)) return WHITE;                 // バー
  if (inRRect(x, y, 0.19, 0.64, 0.28, 0.84, 0.025)) return WHITE;                  // 左プレート外
  if (inRRect(x, y, 0.72, 0.64, 0.81, 0.84, 0.025)) return WHITE;                  // 右プレート外
  if (inRRect(x, y, 0.28, 0.68, 0.34, 0.80, 0.015)) return WHITE;                  // 左プレート内
  if (inRRect(x, y, 0.66, 0.68, 0.72, 0.80, 0.015)) return WHITE;                  // 右プレート内
  // テニスボール
  const bx = 0.5, by = 0.36, br = 0.2;
  if ((x - bx) ** 2 + (y - by) ** 2 <= br * br) {
    const d1 = Math.abs(Math.hypot(x - (bx - 0.3), y - by) - br);
    const d2 = Math.abs(Math.hypot(x - (bx + 0.3), y - by) - br);
    if (d1 < 0.011 || d2 < 0.011) return WHITE;
    return BALL;
  }
  return BG;
}

export function render(size) {
  const rows = [];
  for (let py = 0; py < size; py++) {
    const row = Buffer.alloc(1 + size * 3); // 先頭はフィルタ種別0
    for (let px = 0; px < size; px++) {
      let r = 0, g = 0, b = 0;
      for (let sy = 0; sy < SS; sy++) for (let sx = 0; sx < SS; sx++) {
        const c = colorAt((px + (sx + 0.5) / SS) / size, (py + (sy + 0.5) / SS) / size);
        r += c[0]; g += c[1]; b += c[2];
      }
      const n = SS * SS;
      row[1 + px * 3] = Math.round(r / n); row[2 + px * 3] = Math.round(g / n); row[3 + px * 3] = Math.round(b / n);
    }
    rows.push(row);
  }
  return Buffer.concat(rows);
}

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; }
  return t;
})();
const crc32 = (buf) => { let c = 0xffffffff; for (const b of buf) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
const chunk = (type, data) => {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
};

export function encodePng(size) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; ihdr[9] = 2; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0; // 8bit RGB
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr), chunk('IDAT', deflateSync(render(size), { level: 9 })), chunk('IEND', Buffer.alloc(0)),
  ]);
}

const isMain = Boolean(process.argv[1]) && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) {
  const outDir = new URL('../icons/', import.meta.url);
  mkdirSync(outDir, { recursive: true });
  for (const [name, size] of [['icon-192.png', 192], ['icon-512.png', 512], ['apple-touch-icon.png', 180]]) {
    const png = encodePng(size);
    writeFileSync(new URL(name, outDir), png);
    console.log(`${name} ${size}x${size} ${png.length} bytes`);
  }
}
