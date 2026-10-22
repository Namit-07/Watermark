/*
 * Test suite for the watermark engine (test/watermark.test.js).
 * Run with: npm test  (i.e. node --test test/)
 */
'use strict';

const { test } = require('node:test');
const assert = require('node:assert');
const zlib = require('node:zlib');
const { PDFDocument } = require('pdf-lib');

const engine = require('../watermark.js');

/* A tiny 1x1 red PNG (base64). */
const PNG_1x1 = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
  'base64'
);

/* Decode the text of a content stream object (handles flate-compressed streams).
   NOTE: PDFRawStream.getContentsString returns COMPRESSED bytes, so decode via
   asUint8Array()/decode() first and only fall back to getContentsString otherwise. */
function streamText(stream) {
  if (!stream) return '';
  try {
    const bytes = typeof stream.asUint8Array === 'function'
      ? stream.asUint8Array()
      : (typeof stream.decode === 'function' ? stream.decode() : null);
    if (bytes && bytes.length) {
      // pdf-lib saves content streams with FlateDecode (zlib). Inflate when present.
      if (bytes.length > 2 && bytes[0] === 0x78) {
        try { return zlib.inflateSync(Buffer.from(bytes)).toString('latin1'); }
        catch (e) { /* not actually zlib — fall through */ }
      }
      return Buffer.from(bytes).toString('latin1');
    }
    if (typeof stream.getContentsString === 'function') return stream.getContentsString();
    return '';
  } catch (e) {
    return '';
  }
}

/* Read every page's content streams as a flat string list (per page). */
async function pageContentTexts(doc) {
  const pages = doc.getPages();
  const result = [];
  for (const page of pages) {
    const Contents = page.node.Contents();
    if (!Contents) { result.push(['']); continue; }
    if (typeof Contents.asArray === 'function') {
      const parts = [];
      for (let i = 0; i < Contents.size(); i++) {
        parts.push(streamText(Contents.lookup(i)));
      }
      result.push(parts);
    } else {
      result.push([streamText(Contents)]);
    }
  }
  return result;
}

function countInTexts(texts, needle) {
  return texts.map((parts) => parts.join('\n')).join('\n').split(needle).length - 1;
}

/*
 * pdf-lib writes standard-font text to content streams as a PDFHexString,
 * e.g. the word "CONFIDENTIAL" becomes `<434F4E464944454E5449414C>`.
 * This returns the exact token the engine produces for the given word.
 */
function hexToken(word) {
  return '<' + Buffer.from(word, 'latin1').toString('hex').toUpperCase() + '>';
}

function occurrencesIn(parts, token) {
  return parts.join('\n').split(token).length - 1;
}

test('createSamplePdf produces a valid 3-page PDF', async () => {
  const sample = await engine.createSamplePdf();
  const doc = await PDFDocument.load(sample);
  assert.equal(doc.getPageCount(), 3);
});

test('text watermark - tiled, applied to every page, in front', async () => {
  const sample = await engine.createSamplePdf();
  const res = await engine.applyWatermark(sample, {
    type: 'text', text: 'CONFIDENTIAL', angle: 45, opacity: 0.25,
    placement: 'tile', layer: 'front', gapX: 60, gapY: 60, fontSize: 36
  });
  assert.equal(res.pageCount, 3);

  const doc = await PDFDocument.load(res.bytes);
  assert.equal(doc.getPageCount(), 3, 'page count must be preserved');

  const texts = await pageContentTexts(doc);
  assert.equal(texts.length, 3, 'all pages must have content streams');
  const wmToken = hexToken('CONFIDENTIAL');
  for (const pageParts of texts) {
    const occurrences = occurrencesIn(pageParts, wmToken);
    assert.ok(occurrences >= 2, 'tiled mode must draw the watermark multiple times per page, got ' + occurrences);
  }

  // Original document content must still be intact.
  assert.ok(countInTexts(texts, hexToken('Acme Corporation')) >= 3, 'original text must survive');
});

test('text watermark - centered, exactly once per page', async () => {
  const sample = await engine.createSamplePdf();
  const res = await engine.applyWatermark(sample, {
    type: 'text', text: 'DRAFT ONLY', placement: 'center', layer: 'front', angle: 30
  });
  const doc = await PDFDocument.load(res.bytes);
  const texts = await pageContentTexts(doc);
  assert.equal(texts.length, 3);
  const wmToken = hexToken('DRAFT ONLY');
  for (const pageParts of texts) {
    const occurrences = occurrencesIn(pageParts, wmToken);
    assert.equal(occurrences, 1, 'centered mode must draw exactly once per page, got ' + occurrences);
  }
});
test('text watermark - behind layer places watermark stream first in Contents', async () => {
  const sample = await engine.createSamplePdf();
  const res = await engine.applyWatermark(sample, {
    type: 'text', text: 'BEHINDSTAMP', placement: 'center', layer: 'behind', angle: 45
  });
  const doc = await PDFDocument.load(res.bytes);

  for (const page of doc.getPages()) {
    const Contents = page.node.Contents();
    assert.ok(Contents && typeof Contents.asArray === 'function', 'Contents must be an array');
    const refs = Contents.asArray();
    assert.ok(refs.length >= 2, 'page must contain original + watermark streams');

    const first = streamText(Contents.lookup(0));
    assert.ok(first.includes(hexToken('BEHINDSTAMP')), 'watermark must be the FIRST (behind) content stream');

    // Everything else (original content + its gs wrappers) must come AFTER the watermark.
    const rest = [];
    for (let i = 1; i < refs.length; i++) rest.push(streamText(Contents.lookup(i)));
    assert.ok(rest.join('\n').includes(hexToken('Acme Corporation')), 'original content must come AFTER the watermark');
  }
});

test('image watermark - tiled PNG applied to every page', async () => {
  const sample = await engine.createSamplePdf();
  const res = await engine.applyWatermark(sample, {
    type: 'image', imageBytes: PNG_1x1, imageType: 'png',
    placement: 'tile', layer: 'front', angle: 45, imageScale: 15
  });
  assert.equal(res.pageCount, 3);

  const doc = await PDFDocument.load(res.bytes);
  assert.equal(doc.getPageCount(), 3);
  const texts = await pageContentTexts(doc);
  for (const pageParts of texts) {
    const occurrences = pageParts.join('\n').split('Do').length - 1;
    assert.ok(occurrences >= 1, 'image watermark must emit a Do (draw image) operator, got ' + occurrences);
  }
});

test('image watermark - centered PNG applied once per page', async () => {
  const sample = await engine.createSamplePdf();
  const res = await engine.applyWatermark(sample, {
    type: 'image', imageBytes: PNG_1x1, imageType: 'png', placement: 'center', layer: 'front', angle: 0
  });
  const doc = await PDFDocument.load(res.bytes);
  const texts = await pageContentTexts(doc);
  for (const pageParts of texts) {
    const occurrences = pageParts.join('\n').split('Do').length - 1;
    assert.equal(occurrences, 1, 'centered image watermark must draw exactly once per page, got ' + occurrences);
  }
});

test('detectImageType', () => {
  assert.equal(engine.detectImageType(PNG_1x1), 'png');
  assert.equal(engine.detectImageType(new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10])), 'jpg');
  assert.equal(engine.detectImageType(new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8])), 'unknown');
});

test('empty watermark text throws', async () => {
  const sample = await engine.createSamplePdf();
  await assert.rejects(
    engine.applyWatermark(sample, { type: 'text', text: '   ' }),
    /Watermark text is empty/
  );
});

test('unsupported image type throws', async () => {
  const sample = await engine.createSamplePdf();
  await assert.rejects(
    engine.applyWatermark(sample, { type: 'image', imageBytes: new Uint8Array([1, 2, 3]) }),
    /Unsupported watermark image type/
  );
});

test('no PDF data throws', async () => {
  await assert.rejects(engine.applyWatermark(null, {}), /No PDF data/);
});

test('rotated page sizing does not crash and keeps output valid', async () => {
  // Build a PDF with a landscape page, then watermark it.
  const src = await PDFDocument.create();
  const page = src.addPage([800, 500]);
  const font = await src.embedFont('Helvetica');
  page.drawText('Landscape page', { x: 50, y: 250, size: 20, font });
  const bytes = await src.save();

  const res = await engine.applyWatermark(bytes, {
    type: 'text', text: 'WIDE STAMP', placement: 'tile', angle: -30
  });
  const doc = await PDFDocument.load(res.bytes);
  assert.equal(doc.getPageCount(), 1);
  const texts = await pageContentTexts(doc);
  assert.ok(countInTexts(texts, hexToken('WIDE STAMP')) >= 1, 'landscape page should be watermarked');
});

test('every supported standard font produces a valid document', async () => {
  const sample = await engine.createSamplePdf();
  for (const fontName of Object.keys(engine.FONTS)) {
    const res = await engine.applyWatermark(sample, {
      type: 'text', text: 'FONT TEST', font: fontName, placement: 'center'
    });
    const doc = await PDFDocument.load(res.bytes);
    assert.equal(doc.getPageCount(), 3, 'font ' + fontName);
  }
});

