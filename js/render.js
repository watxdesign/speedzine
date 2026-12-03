/* SpeedZine — document model helpers, canvas renderer, imposition, PDF writer. */
(function (root) {
  // Sheet sizes in mm, landscape.
  const PAPERS = {
    letter: { label: 'Letter', w: 279.4, h: 215.9, unit: '8.5 × 11 in' },
    a4: { label: 'A4', w: 297, h: 210, unit: '210 × 297 mm' },
    a3: { label: 'A3', w: 420, h: 297, unit: '297 × 420 mm' }
  };
  const MM_PT = 72 / 25.4;
  const REF_H_PT = 105 * MM_PT; // font sizes are stored as "pt on an A4 zine page"
  const panel = (paper) => ({ w: PAPERS[paper].w / 4, h: PAPERS[paper].h / 2 });
  // Classic one-cut 8-page zine. Bottom row: back, front, 2, 3. Top row (upside down): 7, 6, 5, 4.
  const SHEET = [
    { p: 6, col: 0, row: 0, rot: 180 }, { p: 5, col: 1, row: 0, rot: 180 }, { p: 4, col: 2, row: 0, rot: 180 }, { p: 3, col: 3, row: 0, rot: 180 },
    { p: 7, col: 0, row: 1, rot: 0 }, { p: 0, col: 1, row: 1, rot: 0 }, { p: 1, col: 2, row: 1, rot: 0 }, { p: 2, col: 3, row: 1, rot: 0 }
  ];
  const PAGE_NAMES = ['Front cover', 'Page 2', 'Page 3', 'Page 4', 'Page 5', 'Page 6', 'Page 7', 'Back cover'];
  const SPREAD_LEFT = [1, 3, 5];
  const spreadOf = (i) => (SPREAD_LEFT.includes(i) ? i : SPREAD_LEFT.includes(i - 1) ? i - 1 : null);

  // Layout presets: frames in % [x,y,w,h,rot]
  const LAYOUTS = {
    '0': { n: 0, none: true, f: [] }, // no photo: text-only page
    '1': { n: 1, f: [[0, 0, 100, 100]] },
    '1m': { n: 1, f: [[9, 7, 82, 62]] },
    '2v': { n: 2, f: [[0, 0, 100, 50], [0, 50, 100, 50]] },
    '2h': { n: 2, f: [[0, 0, 50, 100], [50, 0, 50, 100]] },
    '3t': { n: 3, f: [[0, 0, 100, 56], [0, 56, 50, 44], [50, 56, 50, 44]] },
    '3l': { n: 3, f: [[0, 0, 56, 100], [56, 0, 44, 50], [56, 50, 44, 50]] },
    '3s': { n: 3, f: [[0, 0, 100, 33.34], [0, 33.33, 100, 33.34], [0, 66.66, 100, 33.34]] },
    '4g': { n: 4, f: [[0, 0, 50, 50], [50, 0, 50, 50], [0, 50, 50, 50], [50, 50, 50, 50]] },
    '4s': { n: 4, f: [[0, 0, 100, 25], [0, 25, 100, 25], [0, 50, 100, 25], [0, 75, 100, 25]] },
    '2d': { n: 2, fixed: true, f: [[0, 0, 68, 58], [32, 42, 68, 58]] },
    '3b': { n: 3, f: [[0, 0, 50, 44], [50, 0, 50, 44], [0, 44, 100, 56]] },
    '3r': { n: 3, f: [[0, 0, 44, 50], [0, 50, 44, 50], [44, 0, 56, 100]] },
    '4c': { n: 4, max: 10, f: [[6, 5, 56, 36, -4], [40, 22, 52, 34, 5], [8, 52, 50, 32, 3], [44, 62, 48, 30, -6], [58, 3, 36, 22, 8], [3, 30, 34, 24, -7], [30, 38, 40, 26, 2], [60, 42, 34, 24, -3], [8, 79, 38, 18, 6], [50, 83, 42, 14, -5]] }
  };
  function layoutFrames(key, gap) {
    const L = LAYOUTS[key] || LAYOUTS['1'], g = gap || 0;
    return L.f.map(([x, y, w, h, r]) => {
      if (key === '4c' || key === '1m' || L.fixed) return { x, y, w, h, rot: r || 0 };
      return { x: x + g / 2, y: y + g / 2, w: w - g, h: h - g, rot: 0 };
    });
  }

  // ---------- canvas helpers ----------
  const testCtx = document.createElement('canvas').getContext('2d');
  const CANVAS_FILTER = typeof testCtx.filter === 'string' && (() => { testCtx.filter = 'brightness(50%)'; return testCtx.filter === 'brightness(50%)'; })();
  const CANVAS_LS = 'letterSpacing' in testCtx;
  const filterStr = (it) => `brightness(${it.bri}%) contrast(${it.con}%)${it.bw ? ' grayscale(1)' : ''}`;

  function filtered(el, it, sw, sh) {
    // returns a source drawable with brightness/contrast/BW applied (fallback for Safari)
    const c = document.createElement('canvas'); c.width = sw; c.height = sh;
    const x = c.getContext('2d'); x.drawImage(el, 0, 0, sw, sh);
    const img = x.getImageData(0, 0, sw, sh), d = img.data, b = it.bri / 100, k = it.con / 100;
    for (let i = 0; i < d.length; i += 4) {
      let r = d[i] * b, g = d[i + 1] * b, bl = d[i + 2] * b;
      r = (r - 127.5) * k + 127.5; g = (g - 127.5) * k + 127.5; bl = (bl - 127.5) * k + 127.5;
      if (it.bw) { const l = 0.2126 * r + 0.7152 * g + 0.0722 * bl; r = g = bl = l; }
      d[i] = r; d[i + 1] = g; d[i + 2] = bl;
    }
    x.putImageData(img, 0, 0); return c;
  }

  function drawImageItem(ctx, it, imgs, ox, oy, W, H) {
    const rec = imgs.get(it.img); if (!rec || !rec.el) return;
    const bx = ox + it.x / 100 * W, by = oy + it.y / 100 * H, bw = it.w / 100 * W, bh = it.h / 100 * H;
    const iw = rec.w, ih = rec.h;
    const base = it.fit === 'fit' ? Math.min(bw / iw, bh / ih) : Math.max(bw / iw, bh / ih);
    const s = base * (it.zoom || 1), dw = iw * s, dh = ih * s;
    const px = (it.px ?? 50) / 100, py = (it.py ?? 50) / 100;
    const dx = bx + bw * px - dw * px, dy = by + bh * py - dh * py;
    ctx.save();
    const cx = bx + bw / 2, cy = by + bh / 2;
    ctx.translate(cx, cy); ctx.rotate((it.rot || 0) * Math.PI / 180); ctx.translate(-cx, -cy);
    ctx.beginPath(); ctx.rect(bx, by, bw, bh); ctx.clip();
    const needsFilter = it.bri !== 100 || it.con !== 100 || it.bw;
    if (needsFilter && CANVAS_FILTER) { ctx.filter = filterStr(it); ctx.drawImage(rec.el, dx, dy, dw, dh); ctx.filter = 'none'; }
    else if (needsFilter) {
      const sw = Math.max(1, Math.min(iw, Math.round(dw))), sh = Math.max(1, Math.min(ih, Math.round(dh)));
      ctx.drawImage(filtered(rec.el, it, sw, sh), dx, dy, dw, dh);
    } else ctx.drawImage(rec.el, dx, dy, dw, dh);
    if (it.veilOn && (it.veil ?? 40) > 0) { ctx.globalAlpha = (it.veil ?? 40) / 100; ctx.fillStyle = it.veilc === 'black' ? '#000' : '#fff'; ctx.fillRect(bx, by, bw, bh); ctx.globalAlpha = 1; }
    ctx.restore();
  }

  function fontStr(it, px) { return `${it.italic ? 'italic ' : ''}${it.bold ? 700 : 400} ${px}px "${it.font}", sans-serif`; }
  function wrapLines(ctx, text, maxW, lsPx) {
    const measure = (s) => ctx.measureText(s).width + (CANVAS_LS ? 0 : lsPx * s.length);
    const out = [];
    text.split('\n').forEach(par => {
      const words = par.split(' ');
      let line = '';
      words.forEach((w, i) => {
        const test = i === 0 ? w : line + ' ' + w;
        if (i > 0 && measure(test) > maxW + 0.5) { out.push(line); line = w; } else line = test;
      });
      out.push(line);
    });
    return { lines: out, measure };
  }
  // font px for a page of height H (pixels)
  const fontPx = (size, H) => size * H / REF_H_PT;

  function drawTextItem(ctx, it, ox, oy, W, H) {
    const px = fontPx(it.size, H), lsPx = (it.ls || 0) * px;
    const pad = it.bg ? px * 0.18 : 0;
    const bx = ox + it.x / 100 * W, by = oy + it.y / 100 * H, bw = it.w / 100 * W;
    ctx.save();
    ctx.font = fontStr(it, px);
    if (CANVAS_LS) ctx.letterSpacing = lsPx + 'px';
    const txt = it.upper ? it.text.toUpperCase() : it.text;
    const { lines, measure } = wrapLines(ctx, txt, bw - pad * 2, lsPx);
    const lh = px * (it.lh || 1.05);
    const bh = lines.length * lh + pad * 2;
    const cx = bx + bw / 2, cy = by + bh / 2;
    ctx.translate(cx, cy); ctx.rotate((it.rot || 0) * Math.PI / 180); ctx.translate(-cx, -cy);
    if (it.bg) { ctx.fillStyle = it.bg; ctx.fillRect(bx, by, bw, bh); }
    ctx.fillStyle = it.color; ctx.textBaseline = 'alphabetic';
    const m = ctx.measureText('Hg');
    const asc = m.fontBoundingBoxAscent ?? px * 0.8, desc = m.fontBoundingBoxDescent ?? px * 0.2;
    lines.forEach((ln, i) => {
      const lw = measure(ln);
      let x = bx + pad;
      if (it.align === 'center') x = bx + bw / 2 - lw / 2;
      else if (it.align === 'right') x = bx + bw - pad - lw;
      const y = by + pad + i * lh + (lh - (asc + desc)) / 2 + asc;
      if (!CANVAS_LS && lsPx) { let cx2 = x; for (const ch of ln) { ctx.fillText(ch, cx2, y); cx2 += ctx.measureText(ch).width + lsPx; } }
      else ctx.fillText(ln, x, y);
    });
    ctx.restore();
  }

  function drawQrItem(ctx, it, ox, oy, W, H) {
    const s = it.w / 100 * W, x = ox + it.x / 100 * W, y = oy + it.y / 100 * H;
    try { root.QR.draw(ctx, it.url || 'https://', x, y, s, it.fg || '#000', it.bgc || '#fff'); } catch (e) { /* too long */ }
  }
  function drawItem(ctx, it, imgs, ox, oy, W, H) {
    if (it.hidden) return;
    if (it.type === 'image') drawImageItem(ctx, it, imgs, ox, oy, W, H);
    else if (it.type === 'text') drawTextItem(ctx, it, ox, oy, W, H);
    else if (it.type === 'qr') drawQrItem(ctx, it, ox, oy, W, H);
  }

  // Render one page (index 0-7) into rect at x,y,w,h (no rotation)
  function renderPage(ctx, doc, imgs, i, x, y, w, h) {
    ctx.save(); ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip();
    ctx.fillStyle = doc.bg; ctx.fillRect(x, y, w, h);
    const sp = spreadOf(i);
    if (sp !== null && doc.spreads[sp].on) {
      const isRight = i !== sp;
      doc.spreads[sp].items.forEach(it => drawItem(ctx, it, imgs, x - (isRight ? w : 0), y, w * 2, h));
    }
    doc.pages[i].items.forEach(it => drawItem(ctx, it, imgs, x, y, w, h));
    ctx.restore();
  }
  function pageCanvas(doc, imgs, i, hPx) {
    const p = panel(doc.paper), wPx = Math.round(hPx * p.w / p.h);
    const c = document.createElement('canvas'); c.width = wPx; c.height = hPx;
    renderPage(c.getContext('2d'), doc, imgs, i, 0, 0, wPx, hPx); return c;
  }
  // Full imposed sheet
  function sheetCanvas(doc, imgs, pxPerMm, guides) {
    const P = PAPERS[doc.paper];
    const W = Math.round(P.w * pxPerMm), H = Math.round(P.h * pxPerMm);
    const c = document.createElement('canvas'); c.width = W; c.height = H;
    const ctx = c.getContext('2d');
    ctx.fillStyle = doc.bg; ctx.fillRect(0, 0, W, H);
    const pw = W / 4, ph = H / 2;
    SHEET.forEach(s => {
      const x = s.col * pw, y = s.row * ph;
      ctx.save();
      if (s.rot) { ctx.translate(x + pw / 2, y + ph / 2); ctx.rotate(Math.PI); ctx.translate(-(x + pw / 2), -(y + ph / 2)); }
      renderPage(ctx, doc, imgs, s.p, x, y, pw, ph);
      ctx.restore();
    });
    if (guides) {
      const lw = Math.max(1.2, pxPerMm * 0.2);
      ctx.save(); ctx.lineWidth = lw;
      ctx.setLineDash([lw * 4, lw * 4]); ctx.strokeStyle = 'rgba(120,120,120,.55)';
      [1, 2, 3].forEach(k => { ctx.beginPath(); ctx.moveTo(k * pw, 0); ctx.lineTo(k * pw, H); ctx.stroke(); });
      ctx.beginPath(); ctx.moveTo(0, ph); ctx.lineTo(pw, ph); ctx.moveTo(3 * pw, ph); ctx.lineTo(W, ph); ctx.stroke();
      ctx.setLineDash([]); ctx.strokeStyle = '#d63c28'; ctx.lineWidth = Math.max(2, lw * 2.2);
      ctx.beginPath(); ctx.moveTo(pw, ph); ctx.lineTo(3 * pw, ph); ctx.stroke();
      ctx.restore();
    }
    return c;
  }

  // ---------- minimal PDF: one page, one JPEG ----------
  function pdfFromCanvas(canvas, wMm, hMm, quality = 0.92) {
    const b64 = canvas.toDataURL('image/jpeg', quality).split(',')[1];
    const bin = atob(b64), jpg = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) jpg[i] = bin.charCodeAt(i);
    const W = (wMm * MM_PT).toFixed(2), H = (hMm * MM_PT).toFixed(2);
    const enc = new TextEncoder(), parts = [], offs = [];
    let len = 0;
    const add = (x) => { const u = typeof x === 'string' ? enc.encode(x) : x; parts.push(u); len += u.length; };
    const obj = (n, body) => { offs[n] = len; add(`${n} 0 obj\n${body}\nendobj\n`); };
    add('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n');
    obj(1, '<< /Type /Catalog /Pages 2 0 R >>');
    obj(2, '<< /Type /Pages /Kids [3 0 R] /Count 1 >>');
    obj(3, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] /Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>`);
    offs[4] = len;
    add(`4 0 obj\n<< /Type /XObject /Subtype /Image /Width ${canvas.width} /Height ${canvas.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpg.length} >>\nstream\n`);
    add(jpg); add('\nendstream\nendobj\n');
    const cs = `q ${W} 0 0 ${H} 0 0 cm /Im0 Do Q`;
    obj(5, `<< /Length ${cs.length} >>\nstream\n${cs}\nendstream`);
    const xref = len;
    let x = 'xref\n0 6\n0000000000 65535 f \n';
    for (let i = 1; i <= 5; i++) x += String(offs[i]).padStart(10, '0') + ' 00000 n \n';
    add(x + `trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`);
    return new Blob(parts, { type: 'application/pdf' });
  }

  root.ZR = { PAPERS, MM_PT, REF_H_PT, panel, SHEET, PAGE_NAMES, SPREAD_LEFT, spreadOf, LAYOUTS, layoutFrames,
    fontPx, renderPage, pageCanvas, sheetCanvas, pdfFromCanvas, filterStr, wrapLines, CANVAS_FILTER };
})(window);
