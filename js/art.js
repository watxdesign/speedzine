/* SpeedZine — procedural art for the hero animation and sample zines.
   Invented, flat-colour landscapes: rolling hills, big suns, lollipop trees, wavy water, riso dots. */
(function (root) {
  const rng = (seed) => () => { seed |= 0; seed = seed + 0x6d2b79f5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  const DISPLAY = '"Anton", "Impact", sans-serif';
  const COND = '"Barlow Condensed", "Arial Narrow", sans-serif';
  const SANS = '"Inter", system-ui, sans-serif';
  const INK = '#202020';

  function grain(ctx, w, h, amt = 16, seed = 1) {
    const r = rng(seed), img = ctx.getImageData(0, 0, w, h), d = img.data;
    for (let i = 0; i < d.length; i += 4) { const n = (r() - 0.5) * amt; d[i] += n; d[i + 1] += n; d[i + 2] += n; }
    ctx.putImageData(img, 0, 0);
  }
  function dots(ctx, x, y, w, h, col, step, rad) {
    ctx.fillStyle = col;
    for (let yy = y; yy < y + h; yy += step) for (let xx = x + ((yy / step) % 2 ? step / 2 : 0); xx < x + w; xx += step) { ctx.beginPath(); ctx.arc(xx, yy, rad, 0, 7); ctx.fill(); }
  }
  // a soft, hand-cut pebble (was a pointed starburst); same signature so every badge keeps working
  function star(ctx, cx, cy, R, rIn, n, rot = 0) {
    const k = 7, pts = [];
    for (let i = 0; i < k; i++) { const a = rot + i * 2 * Math.PI / k, rr = R * (0.86 + 0.14 * Math.sin(i * 2.7 + rot * 3 + n)); pts.push([cx + Math.cos(a) * rr, cy + Math.sin(a) * rr * 0.94]); }
    ctx.beginPath();
    const mid = (p, q) => [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
    let m = mid(pts[k - 1], pts[0]); ctx.moveTo(m[0], m[1]);
    for (let i = 0; i < k; i++) { const p = pts[i], q = mid(p, pts[(i + 1) % k]); ctx.quadraticCurveTo(p[0], p[1], q[0], q[1]); }
    ctx.closePath();
  }
  // An invented landscape inside a rect: flat bands, a sun, smooth hills, optional water and trees.
  function landscape(ctx, x, y, w, h, seed, pal) {
    const r = rng(seed);
    ctx.save(); ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip();
    ctx.fillStyle = pal.sky; ctx.fillRect(x, y, w, h);
    if (pal.bands) for (let i = 0; i < 4; i++) { ctx.fillStyle = i % 2 ? pal.sky : pal.bands; ctx.fillRect(x, y + h * (0.08 + i * 0.07), w, h * 0.035); }
    // sun with rings
    const sx = x + w * (0.25 + r() * 0.5), sy = y + h * (0.22 + r() * 0.1), sr = Math.min(w, h) * (0.14 + r() * 0.05);
    ctx.fillStyle = pal.sun; ctx.beginPath(); ctx.arc(sx, sy, sr, 0, 7); ctx.fill();
    ctx.strokeStyle = pal.sun; ctx.lineWidth = sr * 0.08;
    for (let k = 1; k <= 2; k++) { ctx.beginPath(); ctx.arc(sx, sy, sr * (1 + k * 0.28), 0, 7); ctx.stroke(); }
    // pill clouds
    ctx.fillStyle = pal.cloud || '#ffffff';
    for (let i = 0; i < 2; i++) { const cw = w * (0.22 + r() * 0.12), ch = h * 0.045; ctx.beginPath(); ctx.roundRect(x + r() * (w - cw), y + h * (0.1 + r() * 0.2), cw, ch, ch / 2); ctx.fill(); }
    // hills: smooth sine layers
    pal.hills.forEach((col, i) => {
      const base = y + h * (0.48 + i * 0.13), amp = h * (0.09 - i * 0.012), f = 1.2 + r() * 1.8, ph = r() * 6;
      ctx.beginPath(); ctx.moveTo(x, y + h);
      for (let k = 0; k <= 40; k++) { const t = k / 40; ctx.lineTo(x + t * w, base - Math.sin(t * Math.PI * f + ph) * amp - Math.sin(t * 9 + ph) * amp * 0.15); }
      ctx.lineTo(x + w, y + h); ctx.closePath(); ctx.fillStyle = col; ctx.fill();
      if (i === 1 && pal.dots) { ctx.save(); ctx.clip(); dots(ctx, x, base - amp * 2, w, h, pal.dots, Math.max(5, w / 34), Math.max(1.1, w / 200)); ctx.restore(); }
    });
    // wavy water
    if (pal.water) {
      const wy = y + h * 0.84;
      ctx.fillStyle = pal.water; ctx.fillRect(x, wy, w, h);
      ctx.strokeStyle = '#ffffff'; ctx.lineWidth = Math.max(1.5, w / 140);
      for (let row = 0; row < 3; row++) { ctx.beginPath(); for (let k = 0; k <= 24; k++) { const t = k / 24; ctx.lineTo(x + t * w, wy + h * 0.035 * (row + 1) + Math.sin(t * 22 + row) * h * 0.008); } ctx.stroke(); }
    }
    // lollipop trees
    if (pal.trees) {
      const n = 4 + Math.floor(r() * 4);
      for (let i = 0; i < n; i++) {
        const tx = x + w * (0.06 + r() * 0.88), ty = y + h * (0.66 + r() * 0.12), th = h * (0.07 + r() * 0.06), tr = th * 0.42;
        ctx.strokeStyle = INK; ctx.lineWidth = Math.max(1.5, w / 160);
        ctx.beginPath(); ctx.moveTo(tx, ty); ctx.lineTo(tx, ty - th); ctx.stroke();
        ctx.fillStyle = pal.trees[i % pal.trees.length]; ctx.beginPath(); ctx.arc(tx, ty - th, tr, 0, 7); ctx.fill(); ctx.stroke();
      }
    }
    ctx.restore();
  }
  function fitText(ctx, text, x, y, w, font, max, weight = '') {
    let s = max; ctx.font = `${weight}${s}px ${font}`;
    while (ctx.measureText(text).width > w && s > 6) { s -= 1; ctx.font = `${weight}${s}px ${font}`; }
    ctx.fillText(text, x, y); return s;
  }
  function arch(ctx, x, y, w, h) { const r = w / 2; ctx.beginPath(); ctx.moveTo(x, y + h); ctx.lineTo(x, y + r); ctx.arc(x + r, y + r, r, Math.PI, 0); ctx.lineTo(x + w, y + h); ctx.closePath(); }

  const THEMES = {
    z01: { name: 'ZINE #01', word: 'ZINE', author: 'Ada Ruiz', paper: '#f6f2ea', accent: '#2350ff',
      land: { sky: '#f2b8ea', bands: '#f7d3f2', sun: '#2350ff', hills: ['#7fa8f5', '#8ed8b4', '#dbe85a'], dots: '#202020', trees: ['#2350ff', '#7fa8f5'], water: null } },
    loose: { name: 'LOOSE PAGES', word: 'LOOSE', author: 'M. Okafor', paper: '#202020', accent: '#dbe85a',
      land: { sky: '#dbe85a', sun: '#ffffff', hills: ['#2350ff', '#f2b8ea', '#7fa8f5'], dots: '#202020', trees: ['#8ed8b4', '#ffffff'], water: '#7fa8f5' } },
    trails: { name: 'PAPER TRAILS', word: 'TRAILS', author: 'Kit Moreno', paper: '#eef3ff', accent: '#7fa8f5',
      land: { sky: '#7fa8f5', bands: '#9dbcf8', sun: '#dbe85a', hills: ['#8ed8b4', '#2350ff', '#f2b8ea'], dots: '#ffffff', trees: ['#dbe85a', '#2350ff'], water: null } }
  };
  const PLACES = ['Pink Hill', 'Lake Nowhere', 'Sunday Road', 'Lime Valley', 'Big Bend', 'Little Coast', 'Paper Bay', 'Echo Field'];

  function page(kind, t, w, h, seed) {
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const ctx = c.getContext('2d'), r = rng(seed), u = w / 100;
    const ink = t.paper === '#202020' ? '#f6f2ea' : INK;
    ctx.fillStyle = t.paper; ctx.fillRect(0, 0, w, h);
    ctx.textBaseline = 'alphabetic';
    if (kind === 'cover-arch') {
      arch(ctx, u * 10, u * 8, w - u * 20, h * 0.62); ctx.save(); ctx.clip(); landscape(ctx, u * 10, u * 8, w - u * 20, h * 0.62, seed, t.land); ctx.restore();
      ctx.lineWidth = u * 1.2; ctx.strokeStyle = ink; arch(ctx, u * 10, u * 8, w - u * 20, h * 0.62); ctx.stroke();
      ctx.fillStyle = ink; ctx.textAlign = 'center'; fitText(ctx, t.word, w / 2, h * 0.88, w - u * 14, DISPLAY, u * 40);
      ctx.fillStyle = t.accent; star(ctx, w - u * 16, h * 0.62, u * 11, u * 5, 12, r()); ctx.fill();
      ctx.fillStyle = ink; ctx.font = `700 ${u * 4.2}px ${COND}`; ctx.fillText('#01', w - u * 16, h * 0.62 + u * 1.5);
      ctx.textAlign = 'left'; ctx.font = `700 ${u * 4.2}px ${COND}`; ctx.fillText('BY ' + t.author.toUpperCase(), u * 10, h - u * 4);
    } else if (kind === 'cover-circle') {
      const R = w * 0.38;
      ctx.save(); ctx.beginPath(); ctx.arc(w / 2, h * 0.44, R, 0, 7); ctx.clip(); landscape(ctx, w / 2 - R, h * 0.44 - R, R * 2, R * 2, seed, t.land); ctx.restore();
      ctx.fillStyle = t.accent; ctx.textAlign = 'center';
      ctx.fillStyle = ink; fitText(ctx, t.word, w / 2, h * 0.17, w - u * 14, DISPLAY, u * 26);
      ctx.fillStyle = t.accent; fitText(ctx, 'PAGES', w / 2, h * 0.88, w - u * 30, DISPLAY, u * 18);
      ctx.fillStyle = ink; ctx.font = `700 ${u * 4.2}px ${COND}`; ctx.fillText('A ZINE BY ' + t.author.toUpperCase(), w / 2, h - u * 4);
    } else if (kind === 'cover-stack') {
      ctx.fillStyle = ink; ctx.textAlign = 'left';
      ['PAPER', 'TRAILS'].forEach((wd, i) => fitText(ctx, wd, u * 8, h * 0.16 + i * u * 20, w - u * 16, DISPLAY, u * 24));
      landscape(ctx, u * 8, h * 0.4, w - u * 16, h * 0.46, seed, t.land);
      ctx.lineWidth = u * 0.9; ctx.strokeStyle = ink; ctx.strokeRect(u * 8, h * 0.4, w - u * 16, h * 0.46);
      ctx.font = `700 ${u * 4.2}px ${COND}`; ctx.fillText('BY ' + t.author.toUpperCase(), u * 8, h - u * 4);
      ctx.fillStyle = t.land.sun; star(ctx, w - u * 18, h * 0.4, u * 10, u * 4.5, 10, 0.3); ctx.fill();
    } else if (kind === 'photo') {
      landscape(ctx, u * 7, u * 7, w - u * 14, h * 0.66, seed, t.land);
      ctx.fillStyle = ink; ctx.textAlign = 'left'; fitText(ctx, PLACES[Math.floor(r() * PLACES.length)].toUpperCase(), u * 7, h * 0.66 + u * 19, w - u * 14, DISPLAY, u * 14);
      ctx.font = `500 ${u * 3.8}px ${SANS}`; ctx.fillText('Made up on a Sunday. Printed on Monday.', u * 7, h - u * 7);
    } else if (kind === 'full') {
      landscape(ctx, 0, 0, w, h, seed, t.land);
      ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.roundRect(u * 6, h - u * 16, w * 0.56, u * 9, u * 2); ctx.fill();
      ctx.fillStyle = INK; ctx.textAlign = 'left'; ctx.font = `700 ${u * 4.4}px ${COND}`; ctx.fillText('WISH YOU WERE HERE', u * 9, h - u * 10);
    } else if (kind === 'grid') {
      const g = u * 3, cw = (w - u * 14 - g) / 2, ch = (h * 0.72 - g) / 2;
      for (let i = 0; i < 4; i++) {
        const xx = u * 7 + (i % 2) * (cw + g), yy = u * 7 + Math.floor(i / 2) * (ch + g);
        landscape(ctx, xx, yy, cw, ch, seed + i * 13, { ...t.land, trees: i % 2 ? t.land.trees : null, water: i === 3 ? '#7fa8f5' : t.land.water });
      }
      ctx.fillStyle = ink; ctx.textAlign = 'left'; ctx.font = `700 ${u * 6}px ${COND}`; ctx.fillText('FOUR PLACES I MADE UP', u * 7, h * 0.72 + u * 17);
      ctx.font = `500 ${u * 3.6}px ${SANS}`; ctx.fillText('None of them are on a map. All of them are on paper.', u * 7, h * 0.72 + u * 24);
    } else if (kind === 'quote') {
      ctx.textAlign = 'left';
      const lines = [['Make', null], ['things.', t.land.hills[0]], ['Fold', null], ['them.', t.land.sun === '#ffffff' ? '#f2b8ea' : t.land.sun], ['Give them', null], ['away.', t.land.hills[1]]];
      let yy = h * 0.16;
      lines.forEach(([txt, hl]) => {
        ctx.font = `600 ${u * 11}px ${SANS}`;
        const tw = ctx.measureText(txt).width;
        if (hl) { ctx.fillStyle = hl; ctx.fillRect(u * 8 - u, yy - u * 9, tw + u * 2, u * 11.5); }
        ctx.fillStyle = hl ? INK : ink; ctx.fillText(txt, u * 8, yy); yy += u * 13.5;
      });
      ctx.fillStyle = t.accent; star(ctx, w - u * 20, h - u * 22, u * 13, u * 6, 14, r()); ctx.fill();
    } else if (kind === 'route') {
      landscape(ctx, 0, h * 0.5, w, h * 0.5, seed, { ...t.land, sun: t.land.sky });
      ctx.strokeStyle = ink; ctx.lineWidth = u * 1.1; ctx.setLineDash([u * 2, u * 2.4]); ctx.lineCap = 'round';
      const pts = [[u * 14, h * 0.12], [w * 0.7, h * 0.2], [w * 0.3, h * 0.33], [w * 0.8, h * 0.44], [w * 0.45, h * 0.62]];
      ctx.beginPath(); pts.forEach((p, i) => i ? ctx.quadraticCurveTo((pts[i - 1][0] + p[0]) / 2 + u * 10, (pts[i - 1][1] + p[1]) / 2, p[0], p[1]) : ctx.moveTo(p[0], p[1])); ctx.stroke(); ctx.setLineDash([]);
      const picks = PLACES.slice().sort(() => r() - 0.5);
      pts.forEach((p, i) => {
        ctx.fillStyle = [t.accent, '#7fa8f5', '#f2b8ea', '#8ed8b4', '#dbe85a'][i % 5]; ctx.beginPath(); ctx.arc(p[0], p[1], u * 3, 0, 7); ctx.fill();
        ctx.strokeStyle = INK; ctx.lineWidth = u * 0.6; ctx.stroke();
        if (i < 4) { ctx.fillStyle = ink; ctx.font = `700 ${u * 4.4}px ${COND}`; ctx.textAlign = p[0] > w / 2 ? 'right' : 'left'; ctx.fillText(picks[i].toUpperCase(), p[0] + (p[0] > w / 2 ? -u * 5 : u * 5), p[1] + u * 1.5); }
      });
    } else if (kind === 'polaroids') {
      const pw = w * 0.5, ph = pw * 1.15;
      [[u * 8, u * 10, -6], [w * 0.42, h * 0.3, 5], [u * 12, h * 0.55, -3]].forEach(([px, py, rot], i) => {
        ctx.save(); ctx.translate(px + pw / 2, py + ph / 2); ctx.rotate(rot * Math.PI / 180); ctx.translate(-pw / 2, -ph / 2);
        ctx.fillStyle = 'rgba(0,0,0,.18)'; ctx.fillRect(u, u * 1.4, pw, ph);
        ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, pw, ph);
        landscape(ctx, pw * 0.07, pw * 0.07, pw * 0.86, pw * 0.86, seed + i * 7, t.land);
        ctx.fillStyle = INK; ctx.font = `600 ${u * 3.6}px ${SANS}`; ctx.textAlign = 'left'; ctx.fillText(PLACES[(i + seed) % PLACES.length], pw * 0.08, ph - pw * 0.08);
        ctx.fillStyle = 'rgba(219,232,90,.85)'; ctx.fillRect(pw * 0.35, -u * 2, pw * 0.3, u * 5);
        ctx.restore();
      });
    } else if (kind === 'back') {
      ctx.fillStyle = t.accent; star(ctx, w / 2, h * 0.42, w * 0.2, w * 0.085, 14); ctx.fill();
      ctx.fillStyle = ink; ctx.textAlign = 'center'; ctx.font = `600 ${u * 6}px ${SANS}`; ctx.fillText('speedZine', w / 2, h * 0.7);
      ctx.font = `700 ${u * 4}px ${COND}`; ctx.fillText('ONE SHEET · ONE CUT · NO STAPLES', w / 2, h * 0.76);
    }
    grain(ctx, w, h, 12, seed + 77);
    return c;
  }
  const PLANS = {
    z01: ['cover-arch', 'quote', 'photo', 'grid', 'full', 'route', 'polaroids', 'back'],
    loose: ['cover-circle', 'polaroids', 'full', 'quote', 'grid', 'photo', 'route', 'back'],
    trails: ['cover-stack', 'route', 'grid', 'photo', 'polaroids', 'full', 'quote', 'back']
  };
  function demoZine(key, w = 420, h = 594) {
    const t = THEMES[key] || THEMES.z01;
    return { title: t.name, author: t.author, pages: PLANS[key in PLANS ? key : 'z01'].map((k, i) => page(k, t, w, h, (key.length * 97 + i * 31) | 0)) };
  }
  root.Art = { rng, grain, landscape, star, demoZine, THEMES };
})(window);
