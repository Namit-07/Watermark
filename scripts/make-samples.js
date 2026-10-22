/*
 * Generates example watermarked PDFs into samples/ so you can open them in any
 * PDF viewer to eyeball the output. Run: node scripts/make-samples.js
 */
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const engine = require('../watermark.js');

const OUT = path.join(__dirname, '..', 'samples');
fs.mkdirSync(OUT, { recursive: true });

/* A tiny transparent PNG generated with Node's built-in zlib (no image libs). */
const zlib = require('node:zlib');

function makePng(w, h) {
  const raw = Buffer.alloc(h * (1 + w * 4));
  for (let y = 0; y < h; y++) {
    raw[y * (1 + w * 4)] = 0;
    for (let x = 0; x < w; x++) {
      const off = y * (1 + w * 4) + 1 + x * 4;
      const cx = w / 2, cy = h / 2, r = Math.min(w, h) * 0.42;
      const dx = x - cx + 0.5, dy = y - cy + 0.5;
      const inside = dx * dx + dy * dy <= r * r;
      raw[off] = 37;
      raw[off + 1] = 99;
      raw[off + 2] = 235;
      raw[off + 3] = inside ? 230 : 0;
    }
  }
  const idat = zlib.deflateSync(raw);
  function crc32(buf) {
    let c = 0xffffffff;
    for (let i = 0; i < buf.length; i++) {
      c ^= buf[i];
      for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    }
    return (c ^ 0xffffffff) >>> 0;
  }
  function chunk(type, data) {
    const len = Buffer.alloc(4); len.writeUInt32BE(data.length, 0);
    const typeBuf = Buffer.from(type, 'ascii');
    const crcBuf = Buffer.alloc(4);
    crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
    return Buffer.concat([len, typeBuf, data, crcBuf]);
  }
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  return Buffer.concat([sig, chunk('IHDR', ihdr), chunk('IDAT', idat), chunk('IEND', Buffer.alloc(0))]);
}

const LOGO_PNG = makePng(96, 96);

async function writeSample(name, settings) {
  const sample = await engine.createSamplePdf();
  const file = path.join(OUT, name);
  const result = await engine.applyWatermark(sample, settings);
  fs.writeFileSync(file, Buffer.from(result.bytes));
  console.log('wrote', file, '(' + result.bytes.length + ' bytes)');
}

(async () => {
  await writeSample('01-text-tile-front.pdf', {
    type: 'text', text: 'CONFIDENTIAL', font: 'Helvetica Bold',
    fontSize: 42, color: '#dc2626', angle: 45, opacity: 0.25,
    placement: 'tile', layer: 'front', gapX: 60, gapY: 60
  });

  await writeSample('02-text-center-behind.pdf', {
    type: 'text', text: 'DRAFT', font: 'Times Roman Bold',
    fontSize: 96, color: '#64748b', angle: 30, opacity: 0.18,
    placement: 'center', layer: 'behind'
  });

  await writeSample('03-text-center-front.pdf', {
    type: 'text', text: 'Acme Internal Use Only', font: 'Helvetica',
    fontSize: 28, color: '#000000', angle: -30, opacity: 0.4,
    placement: 'center', layer: 'front'
  });

  await writeSample('04-logo-tile.pdf', {
    type: 'image', imageBytes: LOGO_PNG, imageType: 'png',
    imageScale: 12, angle: 45, opacity: 0.35,
    placement: 'tile', layer: 'front', gapX: 120, gapY: 120
  });

  await writeSample('05-logo-center.pdf', {
    type: 'image', imageBytes: LOGO_PNG, imageType: 'png',
    imageScale: 20, angle: 0, opacity: 0.5,
    placement: 'center', layer: 'front'
  });

  console.log('Done. Open the files in samples/ to inspect the watermark quality.');
  console.log('Then open index.html in a browser (or run: npx serve) to try the app yourself.');
})().catch((err) => {
  console.error('Failed:', err.message || err);
  process.exit(1);
});