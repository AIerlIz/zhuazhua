// 生成 PWA 图标（纯 Node，无外部依赖）：圆角方形青绿渐变背景 + 杏色爪印
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const outDir = path.resolve(process.argv[2] || path.join(import.meta.dirname, '..', 'public', 'icons'));
fs.mkdirSync(outDir, { recursive: true });

// ---- PNG 编码 ----
function crcTable() {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
}
const CRC_T = crcTable();
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_T[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const td = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td), 0);
  return Buffer.concat([len, td, crc]);
}
function encodePng(width, height, rgba) {
  const sig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;
  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (stride + 1)] = 0;
    rgba.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }
  const idat = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([sig, chunk('IHDR', ihdr), chunk('IDAT', idat), chunk('IEND', Buffer.alloc(0))]);
}

// ---- 形状（归一化坐标 0..1） ----
function inRoundedRect(u, v, r) {
  const dx = Math.abs(u - 0.5);
  const dy = Math.abs(v - 0.5);
  if (dx > 0.5 || dy > 0.5) return false;
  const rr = r;
  const qx = dx - (0.5 - rr);
  const qy = dy - (0.5 - rr);
  if (qx <= 0 || qy <= 0) return true;
  return qx * qx + qy * qy <= rr * rr;
}
function inEllipse(u, v, cx, cy, rx, ry, deg = 0) {
  let x = u - cx;
  let y = v - cy;
  if (deg) {
    const a = (-deg * Math.PI) / 180;
    const nx = x * Math.cos(a) - y * Math.sin(a);
    const ny = x * Math.sin(a) + y * Math.cos(a);
    x = nx;
    y = ny;
  }
  return (x * x) / (rx * rx) + (y * y) / (ry * ry) <= 1;
}
const PAW_PARTS = [
  [0.5, 0.62, 0.185, 0.15, 0],
  [0.275, 0.42, 0.072, 0.092, -18],
  [0.42, 0.305, 0.072, 0.098, -6],
  [0.58, 0.305, 0.072, 0.098, 6],
  [0.725, 0.42, 0.072, 0.092, 18],
];
function inPaw(u, v, scale, ox = 0.5, oy = 0.5) {
  const x = (u - ox) / scale + 0.5;
  const y = (v - oy) / scale + 0.5;
  if (x < 0 || x > 1 || y < 0 || y > 1) return false;
  for (const [cx, cy, rx, ry, deg] of PAW_PARTS) if (inEllipse(x, y, cx, cy, rx, ry, deg)) return true;
  return false;
}
function lerp(a, b, t) {
  return a + (b - a) * t;
}

function render(size, { rounded = true, pawScale = 1, fullBleed = false } = {}) {
  const rgba = Buffer.alloc(size * size * 4);
  const ss = 3;
  const bgA = [18, 66, 61];
  const bgB = [36, 104, 93];
  const paw = [245, 160, 74];
  const radius = rounded ? 0.225 : 0;
  for (let py = 0; py < size; py++) {
    for (let px = 0; px < size; px++) {
      let bgCov = 0;
      let pawCov = 0;
      for (let sy = 0; sy < ss; sy++) {
        for (let sx = 0; sx < ss; sx++) {
          const u = (px + (sx + 0.5) / ss) / size;
          const v = (py + (sy + 0.5) / ss) / size;
          const inBg = fullBleed || inRoundedRect(u, v, radius);
          if (inBg) {
            bgCov += 1;
            if (inPaw(u, v, 0.62 * pawScale)) pawCov += 1;
          }
        }
      }
      const n = ss * ss;
      const i = (py * size + px) * 4;
      if (bgCov === 0) {
        rgba[i] = 0; rgba[i + 1] = 0; rgba[i + 2] = 0; rgba[i + 3] = 0;
        continue;
      }
      const u = (px + 0.5) / size;
      const v = (py + 0.5) / size;
      const t = Math.min(1, Math.max(0, (u * 0.55 + v * 0.45)));
      // 中心略亮，制造柔和光感
      const glow = Math.max(0, 1 - Math.hypot(u - 0.32, v - 0.26) * 1.5) * 0.24;
      let r = lerp(bgA[0], bgB[0], t) + 255 * glow * 0.35;
      let g = lerp(bgA[1], bgB[1], t) + 255 * glow * 0.55;
      let b = lerp(bgA[2], bgB[2], t) + 255 * glow * 0.5;
      const pFrac = pawCov / n;
      r = lerp(r, paw[0], pFrac);
      g = lerp(g, paw[1], pFrac);
      b = lerp(b, paw[2], pFrac);
      rgba[i] = Math.round(Math.min(255, r));
      rgba[i + 1] = Math.round(Math.min(255, g));
      rgba[i + 2] = Math.round(Math.min(255, b));
      rgba[i + 3] = Math.round((bgCov / n) * 255);
    }
  }
  return encodePng(size, size, rgba);
}

fs.writeFileSync(path.join(outDir, 'icon-192.png'), render(192, { rounded: true }));
fs.writeFileSync(path.join(outDir, 'icon-512.png'), render(512, { rounded: true }));
fs.writeFileSync(path.join(outDir, 'apple-touch-icon.png'), render(180, { rounded: false, fullBleed: true }));
fs.writeFileSync(path.join(outDir, 'maskable-512.png'), render(512, { rounded: false, fullBleed: true, pawScale: 0.82 }));
console.log('icons generated at', outDir);
