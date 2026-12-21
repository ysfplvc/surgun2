import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';

const SHEETS_DIR = path.resolve('scripts/sheets');
const OUT_DIR = path.resolve('public/icons/game');
const OUT_SIZE = 96;

const SHEETS = [
  {
    file: 'sheet1.jpg',
    cols: 4,
    rows: 4,
    names: [
      'logs', 'firewood', 'stone', 'iron_ore',
      'coal', 'iron', 'clay', 'bricks',
      'lumber', 'hide', 'leather', 'wool',
      'cloth', 'tools', 'clothes', 'silver',
    ],
  },
  {
    file: 'sheet2.jpg',
    cols: 4,
    rows: 4,
    names: [
      'wheat', 'barley', 'flour', 'bread',
      'vegetable', 'fruit', 'meat', 'smoked',
      'fish', 'milk', 'eggs', 'cheese',
      'beer', 'herbs', 'food', 'lock',
    ],
  },
  {
    file: 'sheet3.jpg',
    cols: 3,
    rows: 3,
    names: [
      'sheep', 'cow', 'chicken',
      'pig', 'pop', 'mood',
      'trade', 'scroll', 'crown',
    ],
  },
  {
    file: 'sheet4.jpg',
    cols: 4,
    rows: 4,
    names: [
      'build', 'jobs', 'home', 'economy',
      'alerts', 'menu', 'book', 'health',
      'mood_sad', 'mood_neutral', 'mood_happy', 'axe',
      'crafts', 'storage', 'service', 'road',
    ],
  },
  {
    file: 'sheet5.jpg',
    cols: 3,
    rows: 3,
    names: [
      'road_tile', 'road_remove', 'order_gather',
      'order_clear', 'order_remove', 'tree',
      'arrowUp', 'warn', 'danger',
    ],
  },
  {
    file: 'village.jpeg',
    cols: 1,
    rows: 1,
    names: ['village'],
  },
  {
    file: 'jobs.jpeg',
    cols: 1,
    rows: 1,
    names: ['jobs'],
    clearHoles: true,
  },
  {
    file: 'season.jpeg',
    cols: 2,
    rows: 1,
    size: 160,
    names: ['season_wheel', 'season_needle'],
    clearHoles: [false, true],
  },
];

function isBg(r, g, b) {
  return r >= 234 && g >= 234 && b >= 234 && Math.max(r, g, b) - Math.min(r, g, b) <= 20;
}

function isHoleBg(r, g, b) {
  return r >= 242 && g >= 242 && b >= 242 && Math.max(r, g, b) - Math.min(r, g, b) <= 14;
}

/** Dış kenardan içeri flood-fill ile beyaz arka planı siler; clearHoles açıksa kapalı iç boşlukları da temizler. */
function cleanCell(buf, w, h, clearHoles = false) {
  const visited = new Uint8Array(w * h);
  const queue = new Int32Array(w * h);
  let head = 0;
  let tail = 0;

  const push = (x, y) => {
    const idx = y * w + x;
    if (visited[idx]) return;
    const o = idx * 4;
    if (!isBg(buf[o], buf[o + 1], buf[o + 2])) return;
    visited[idx] = 1;
    queue[tail++] = idx;
  };

  for (let x = 0; x < w; x++) {
    push(x, 0);
    push(x, h - 1);
  }
  for (let y = 0; y < h; y++) {
    push(0, y);
    push(w - 1, y);
  }

  while (head < tail) {
    const idx = queue[head++];
    buf[idx * 4 + 3] = 0;
    const x = idx % w;
    const y = (idx - x) / w;
    if (x > 0) push(x - 1, y);
    if (x + 1 < w) push(x + 1, y);
    if (y > 0) push(x, y - 1);
    if (y + 1 < h) push(x, y + 1);
  }

  if (clearHoles) {
    for (let i = 0; i < w * h; i++) {
      const o = i * 4;
      if (buf[o + 3] !== 0 && isHoleBg(buf[o], buf[o + 1], buf[o + 2])) {
        buf[o + 3] = 0;
      }
    }
  }

  // JPEG kaynaklı 1-2 px açık kenar halesini yumuşat
  const alphaCopy = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) alphaCopy[i] = buf[i * 4 + 3];
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const idx = y * w + x;
      if (alphaCopy[idx] === 0) continue;
      const touchesBg =
        alphaCopy[idx - 1] === 0 ||
        alphaCopy[idx + 1] === 0 ||
        alphaCopy[idx - w] === 0 ||
        alphaCopy[idx + w] === 0;
      if (!touchesBg) continue;
      const o = idx * 4;
      const lum = (buf[o] + buf[o + 1] + buf[o + 2]) / 3;
      if (lum > 195) {
        buf[o + 3] = Math.max(0, Math.min(255, Math.round(((242 - lum) / 52) * 255)));
      }
    }
  }
}

async function processSheet(sheet) {
  let inputPath = path.join(SHEETS_DIR, sheet.file);
  if (!fs.existsSync(inputPath)) {
    const base = sheet.file.replace(/\.[^.]+$/, '');
    const alt = ['.jpeg', '.jpg', '.png', '.webp']
      .map((ext) => path.join(SHEETS_DIR, base + ext))
      .find((p) => fs.existsSync(p));
    if (alt) {
      inputPath = alt;
    } else {
      console.warn(`! Atlandı (bulunamadı): ${sheet.file}`);
      return;
    }
  }

  const { data, info } = await sharp(inputPath).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const cellW = info.width / sheet.cols;
  const cellH = info.height / sheet.rows;
  const outSize = sheet.size ?? OUT_SIZE;

  for (let i = 0; i < sheet.names.length; i++) {
    const name = sheet.names[i];
    const col = i % sheet.cols;
    const row = Math.floor(i / sheet.cols);
    const x0 = Math.round(col * cellW);
    const y0 = Math.round(row * cellH);
    const w = Math.round((col + 1) * cellW) - x0;
    const h = Math.round((row + 1) * cellH) - y0;

    const cell = Buffer.allocUnsafe(w * h * 4);
    for (let y = 0; y < h; y++) {
      const srcStart = ((y0 + y) * info.width + x0) * 4;
      data.copy(cell, y * w * 4, srcStart, srcStart + w * 4);
    }

    const holes = Array.isArray(sheet.clearHoles) ? !!sheet.clearHoles[i] : !!sheet.clearHoles;
    cleanCell(cell, w, h, holes);

    let minX = w;
    let minY = h;
    let maxX = -1;
    let maxY = -1;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        if (cell[(y * w + x) * 4 + 3] > 18) {
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
    }

    const cropX = Math.max(0, minX - 2);
    const cropY = Math.max(0, minY - 2);
    const cropW = Math.max(1, Math.min(w - cropX, maxX - minX + 5));
    const cropH = Math.max(1, Math.min(h - cropY, maxY - minY + 5));

    const outPath = path.join(OUT_DIR, `${name}.webp`);
    await sharp(cell, { raw: { width: w, height: h, channels: 4 } })
      .extract({ left: cropX, top: cropY, width: cropW, height: cropH })
      .resize(outSize, outSize, {
        fit: 'contain',
        background: { r: 0, g: 0, b: 0, alpha: 0 },
      })
      .webp({ quality: 92, alphaQuality: 100 })
      .toFile(outPath);
  }
  console.log(`✓ ${path.basename(inputPath)} -> ${sheet.names.length} ikon üretildi.`);
}

fs.mkdirSync(OUT_DIR, { recursive: true });
for (const s of SHEETS) await processSheet(s);
console.log(`Tamamlandı! Çıktı klasörü: ${OUT_DIR}`);