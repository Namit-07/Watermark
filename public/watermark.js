/*
 * watermark.js — Pure PDF watermark engine.
 *
 * Works in two environments:
 *  - Browser: expects the pdf-lib UMD global `window.PDFLib`, exposes `window.WatermarkEngine`.
 *  - Node:    requires('pdf-lib'), exported via module.exports (used by the test suite).
 *
 * API:
 *   applyWatermark(pdfBytes, settings) -> Promise<{ bytes: Uint8Array, pageCount: number }>
 *   createSamplePdf()                  -> Promise<Uint8Array>
 *   detectImageType(bytes)             -> 'png' | 'jpg' | 'jpeg' | 'unknown'
 */
(function (root, factory) {
  'use strict';
  if (typeof module === 'object' && typeof module.exports === 'object') {
    module.exports = factory(require('pdf-lib'));
  } else if (root && root.PDFLib) {
    root.WatermarkEngine = factory(root.PDFLib);
  } else {
    throw new Error('WatermarkEngine: pdf-lib is not available. Load pdf-lib first.');
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function (PDFLib) {
  'use strict';

  var PDFDocument = PDFLib.PDFDocument;
  var StandardFonts = PDFLib.StandardFonts;
  var degrees = PDFLib.degrees;
  var rgb = PDFLib.rgb;

  var FONTS = {
    'Helvetica': StandardFonts.Helvetica,
    'Helvetica Bold': StandardFonts.HelveticaBold,
    'Times Roman': StandardFonts.TimesRoman,
    'Times Roman Bold': StandardFonts.TimesRomanBold,
    'Courier': StandardFonts.Courier,
    'Courier Bold': StandardFonts.CourierBold
  };

  function clamp(value, lo, hi) {
    return Math.max(lo, Math.min(hi, value));
  }

  function toNumber(value, fallback) {
    var n = parseFloat(value);
    return isNaN(n) ? fallback : n;
  }

  /*
   * pdf-lib exposes standard-font metrics (per 1000 units) on
   * font.embedder.font.{Ascender,Descender}. Used to center text precisely.
   */
  function ascentAtSize(font, size) {
    var fd = font && font.embedder && font.embedder.font;
    if (fd && typeof fd.Ascender === 'number') return (fd.Ascender * size) / 1000;
    return size * 0.8; // rough fallback
  }

  function descentAtSize(font, size) {
    var fd = font && font.embedder && font.embedder.font;
    if (fd && typeof fd.Descender === 'number') return (fd.Descender * size) / 1000;
    return -size * 0.2; // rough fallback
  }

  /* '#rrggbb' (or '#rgb') -> { r, g, b } in the 0..1 range pdf-lib expects. */
  function hexToRgb01(hex) {
    var raw = String(hex || '').trim().replace(/^#/, '');
    if (raw.length === 3) raw = raw.split('').map(function (c) { return c + c; }).join('');
    var m = /^([0-9a-f]{6})$/i.exec(raw);
    if (!m) return { r: 0, g: 0, b: 0 };
    var n = parseInt(m[1], 16);
    return { r: ((n >> 16) & 255) / 255, g: ((n >> 8) & 255) / 255, b: (n & 255) / 255 };
  }

  /*
   * Generate a grid of tile origins in the page's coordinate frame.
   * The page rectangle is rotated into the (unrotated) watermark frame,
   * tiled there, then rotated back — so the tiling stays uniform at any
   * angle. Rows are staggered like bricks.
   */
  function tilePositions(W, H, stepU, stepV, theta, pad) {
    var cosX = Math.cos(theta);
    var sinX = Math.sin(theta);

    var corners = [[0, 0], [W, 0], [W, H], [0, H]];
    var uMin = Infinity, uMax = -Infinity, vMin = Infinity, vMax = -Infinity;
    for (var i = 0; i < 4; i++) {
      var u = corners[i][0] * cosX + corners[i][1] * sinX;  // rotate by -theta
      var v = -corners[i][0] * sinX + corners[i][1] * cosX;
      uMin = Math.min(uMin, u); uMax = Math.max(uMax, u);
      vMin = Math.min(vMin, v); vMax = Math.max(vMax, v);
    }

    var padU = stepU * (pad || 0);
    var padV = stepV * (pad || 0);
    var out = [];
    var row = 0;
    for (var v = vMin - padV; v <= vMax + padV; v += stepV) {
      var stagger = (row % 2 === 1) ? stepU / 2 : 0;
      for (var u = uMin - padU; u <= uMax + padU; u += stepU) {
        var tx = u + stagger;
        out.push([tx * cosX - v * sinX, tx * sinX + v * cosX]); // rotate by +theta
      }
      row++;
    }
    return out;
  }

  function drawTextWatermarks(page, font, text, size, color, opacity, angle, placement, gapX, gapY) {
    var W = page.getWidth();
    var H = page.getHeight();
    var theta = angle * Math.PI / 180;

    if (placement === 'center') {
      var cxt = font.widthOfTextAtSize(text, size) / 2;
      var cyt = (ascentAtSize(font, size) + descentAtSize(font, size)) / 2;
      var x = W / 2 - (cxt * Math.cos(theta) - cyt * Math.sin(theta));
      var y = H / 2 - (cxt * Math.sin(theta) + cyt * Math.cos(theta));
      page.drawText(text, { x: x, y: y, size: size, font: font, color: color, opacity: opacity, rotate: degrees(angle) });
      return;
    }

    var textHeight = ascentAtSize(font, size) - descentAtSize(font, size);
    var positions = tilePositions(W, H, font.widthOfTextAtSize(text, size) + gapX, textHeight + gapY, theta, 1);
    for (var i = 0; i < positions.length; i++) {
      page.drawText(text, {
        x: positions[i][0], y: positions[i][1],
        size: size, font: font, color: color, opacity: opacity, rotate: degrees(angle)
      });
    }
  }
function drawImageWatermarks(page, image, opacity, angle, placement, gapX, gapY, scalePct) {
    var W = page.getWidth();
    var H = page.getHeight();
    var theta = angle * Math.PI / 180;

    var ratio = image.width / image.height;
    var h = H * (scalePct / 100);
    var w = h * ratio;
    if (w > W * 0.95) { w = W * 0.95; h = w / ratio; }

    if (placement === 'center') {
      var cx = w / 2;
      var cy = h / 2;
      var x = W / 2 - (cx * Math.cos(theta) - cy * Math.sin(theta));
      var y = H / 2 - (cx * Math.sin(theta) + cy * Math.cos(theta));
      page.drawImage(image, { x: x, y: y, width: w, height: h, opacity: opacity, rotate: degrees(angle) });
      return;
    }

    var positions = tilePositions(W, H, w + gapX, h + gapY, theta, 1);
    for (var i = 0; i < positions.length; i++) {
      page.drawImage(image, {
        x: positions[i][0], y: positions[i][1],
        width: w, height: h, opacity: opacity, rotate: degrees(angle)
      });
    }
  }

  /*
   * Draw the watermark on a single page. When `layer === 'behind'`, the
   * watermark stream is moved to the FRONT of the page's Contents array so the
   * original document renders on top of the watermark.
   */
  function stampPage(page, type, font, image, opts) {
    if (type === 'text') {
      drawTextWatermarks(page, font, opts.text, opts.fontSize, opts.color, opts.opacity, opts.angle, opts.placement, opts.gapX, opts.gapY);
    } else {
      drawImageWatermarks(page, image, opts.opacity, opts.angle, opts.placement, opts.gapX, opts.gapY, opts.imageScale);
    }

    if (opts.layer === 'behind') {
      var Contents = page.node.Contents();
      if (Contents && typeof Contents.asArray === 'function' && typeof Contents.remove === 'function' && typeof Contents.insert === 'function') {
        var n = Contents.size();
        if (n >= 2) {
          var last = Contents.asArray()[n - 1];
          Contents.remove(n - 1);
          Contents.insert(0, last);
        }
      }
    }
  }

  function detectImageType(bytes) {
    if (bytes && bytes.length >= 8 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return 'png';
    if (bytes && bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'jpg';
    return 'unknown';
  }
async function embedImage(doc, settings) {
    var bytes = settings.imageBytes;
    if (!bytes || !bytes.length) throw new Error('No watermark image was provided.');
    var type = settings.imageType || detectImageType(bytes);
    if (type === 'png') return doc.embedPng(bytes);
    if (type === 'jpg' || type === 'jpeg') return doc.embedJpg(bytes);
    throw new Error('Unsupported watermark image type "' + type + '". Please use a PNG or JPEG file.');
  }

  /**
   * Apply a watermark to every page of a PDF.
   *
   * @param {Uint8Array|ArrayBuffer} pdfBytes - source document bytes
   * @param {Object} settings
   *   type:       'text' (default) | 'image'
   *   text:       watermark string (text type)
   *   font:       'Helvetica' | 'Helvetica Bold' | 'Times Roman' | 'Times Roman Bold' | 'Courier' | 'Courier Bold'
   *   color:      '#rrggbb' (text type)
   *   fontSize:   points (text type)
   *   imageBytes: Uint8Array (image type)
   *   imageType:  'png' | 'jpg' (optional, auto-detected)
   *   imageScale: % of page height (image type)
   *   angle:      degrees in [-90, 90] (default 45)
   *   opacity:    0.05 .. 1
   *   placement:  'tile' (default) | 'center'
   *   gapX/gapY:  points between tiles (tile only)
   *   layer:      'front' (default) | 'behind'
   * @returns {Promise<{ bytes: Uint8Array, pageCount: number }>}
   */
  async function applyWatermark(pdfBytes, settings) {
    if (!pdfBytes || !pdfBytes.byteLength) throw new Error('No PDF data supplied.');
    var opts = settings || {};

    var doc = await PDFDocument.load(pdfBytes, { ignoreEncryption: true, updateMetadata: false });
    var pages = doc.getPages();
    if (pages.length === 0) throw new Error('The PDF contains no pages.');

    var type = opts.type === 'image' ? 'image' : 'text';
    var c = hexToRgb01(opts.color);
    var color = rgb(c.r, c.g, c.b);

    var common = {
      angle: clamp(toNumber(opts.angle, 45), -90, 90),
      opacity: clamp(toNumber(opts.opacity, 0.25), 0.05, 1),
      placement: opts.placement === 'center' ? 'center' : 'tile',
      layer: opts.layer === 'behind' ? 'behind' : 'front',
      gapX: Math.max(0, toNumber(opts.gapX, 60)),
      gapY: Math.max(0, toNumber(opts.gapY, 60)),
      text: String(opts.text == null ? '' : opts.text).trim(),
      fontSize: Math.max(4, toNumber(opts.fontSize, 48)),
      color: color,
      imageScale: clamp(toNumber(opts.imageScale, 15), 1, 100)
    };

    var font = null;
    var image = null;

    if (type === 'text') {
      if (!common.text) throw new Error('Watermark text is empty.');
      font = await doc.embedFont(FONTS[opts.font] || StandardFonts.Helvetica);
    } else {
      image = await embedImage(doc, opts);
    }

    for (var i = 0; i < pages.length; i++) {
      stampPage(pages[i], type, font, image, common);
    }

    var bytes = await doc.save({ useObjectStreams: true });
    return { bytes: bytes, pageCount: pages.length };
  }
/** Builds a small 3-page PDF so users can try the tool without a file at hand. */
  async function createSamplePdf() {
    var doc = await PDFDocument.create();
    var bold = await doc.embedFont(StandardFonts.HelveticaBold);
    var regular = await doc.embedFont(StandardFonts.Helvetica);
    var blue = rgb(0.13, 0.26, 0.62);
    var slate = rgb(0.35, 0.38, 0.45);

    for (var i = 1; i <= 3; i++) {
      var W = 595.28; // A4
      var H = 841.89;
      var page = doc.addPage([W, H]);

      page.drawText('Acme Corporation', { x: 60, y: 770, size: 24, font: bold, color: blue });
      page.drawText('Quarterly Report - Page ' + i + ' of 3', { x: 60, y: 738, size: 12, font: regular, color: slate });
      page.drawLine({ start: { x: 60, y: 726 }, end: { x: W - 60, y: 726 }, thickness: 1, color: blue });

      page.drawText(
        'This is a sample document generated by Watermark Studio.\n' +
        'Upload one of your own PDF files and watermark it right in your browser - \n' +
        'your documents never leave your device.',
        { x: 60, y: 660, size: 13, font: regular, color: slate, lineHeight: 20 }
      );

      page.drawRectangle({ x: 60, y: 480, width: W - 120, height: 120, color: rgb(0.94, 0.96, 1), borderColor: blue, borderWidth: 1.5 });
      page.drawText('Chart placeholder', { x: W / 2 - 60, y: 530, size: 13, font: regular, color: slate });

      page.drawRectangle({ x: 60, y: 380, width: 200, height: 90, color: rgb(0.91, 0.94, 0.98) });
      page.drawText('Signature block', { x: 90, y: 430, size: 12, font: bold, color: slate });
    }

    return doc.save();
  }

  return {
    applyWatermark: applyWatermark,
    createSamplePdf: createSamplePdf,
    detectImageType: detectImageType,
    FONTS: FONTS
  };
});
