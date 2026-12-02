/* SpeedZine — tiny QR encoder (byte mode, EC level M, versions 1–10). No dependencies. */
(function (root) {
  // [ecPerBlock, g1Blocks, g1Data, g2Blocks, g2Data]
  const EC = [null, [10,1,16,0,0],[16,1,28,0,0],[26,1,44,0,0],[18,2,32,0,0],[24,2,43,0,0],
    [16,4,27,0,0],[18,4,31,0,0],[22,2,38,2,39],[22,3,36,2,37],[26,4,43,1,44]];
  const ALIGN = [null, [], [6,18],[6,22],[6,26],[6,30],[6,34],[6,22,38],[6,24,42],[6,26,46],[6,28,50]];
  const EXP = new Uint8Array(512), LOG = new Uint8Array(256);
  let x = 1;
  for (let i = 0; i < 255; i++) { EXP[i] = x; LOG[x] = i; x <<= 1; if (x & 256) x ^= 0x11d; }
  for (let i = 255; i < 512; i++) EXP[i] = EXP[i - 255];
  const mul = (a, b) => (a && b ? EXP[LOG[a] + LOG[b]] : 0);
  function gen(deg) {
    let g = [1];
    for (let i = 0; i < deg; i++) {
      const n = new Array(g.length + 1).fill(0);
      for (let j = 0; j < g.length; j++) { n[j] ^= g[j]; n[j + 1] ^= mul(g[j], EXP[i]); }
      g = n;
    }
    return g;
  }
  function rem(data, deg) {
    const g = gen(deg), r = new Array(deg).fill(0);
    for (const d of data) {
      const f = d ^ r.shift(); r.push(0);
      for (let i = 0; i < deg; i++) r[i] ^= mul(g[i + 1], f);
    }
    return r;
  }
  const MASKS = [
    (x, y) => (x + y) % 2 === 0, (x, y) => y % 2 === 0, (x, y) => x % 3 === 0, (x, y) => (x + y) % 3 === 0,
    (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0, (x, y) => (x * y) % 2 + (x * y) % 3 === 0,
    (x, y) => ((x * y) % 2 + (x * y) % 3) % 2 === 0, (x, y) => ((x + y) % 2 + (x * y) % 3) % 2 === 0];

  function encode(text) {
    const bytes = Array.from(new TextEncoder().encode(text || ' '));
    let v = 1, e;
    for (; v <= 10; v++) {
      e = EC[v];
      const cap = (e[1] * e[2] + e[3] * e[4]) * 8;
      if (4 + (v < 10 ? 8 : 16) + bytes.length * 8 <= cap) break;
    }
    if (v > 10) throw new Error('URL too long for QR (max ~210 characters)');
    const dataCW = e[1] * e[2] + e[3] * e[4];
    const bits = [];
    const push = (val, len) => { for (let i = len - 1; i >= 0; i--) bits.push((val >>> i) & 1); };
    push(4, 4); push(bytes.length, v < 10 ? 8 : 16); bytes.forEach(b => push(b, 8));
    push(0, Math.min(4, dataCW * 8 - bits.length));
    while (bits.length % 8) bits.push(0);
    const data = [];
    for (let i = 0; i < bits.length; i += 8) data.push(parseInt(bits.slice(i, i + 8).join(''), 2));
    for (let p = 0; data.length < dataCW; p ^= 1) data.push(p ? 0x11 : 0xec);
    // blocks
    const blocks = [], ecs = []; let k = 0;
    for (let b = 0; b < e[1] + e[3]; b++) {
      const len = b < e[1] ? e[2] : e[4];
      const blk = data.slice(k, k + len); k += len;
      blocks.push(blk); ecs.push(rem(blk, e[0]));
    }
    const out = [];
    const maxLen = Math.max(...blocks.map(b => b.length));
    for (let i = 0; i < maxLen; i++) blocks.forEach(b => { if (i < b.length) out.push(b[i]); });
    for (let i = 0; i < e[0]; i++) ecs.forEach(c => out.push(c[i]));

    const N = 17 + 4 * v;
    const M = Array.from({ length: N }, () => new Array(N).fill(false));
    const F = Array.from({ length: N }, () => new Array(N).fill(false));
    const set = (x, y, d) => { M[y][x] = d; F[y][x] = true; };
    for (let i = 0; i < N; i++) { set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0); }
    const finder = (cx, cy) => {
      for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) {
        const xx = cx + dx, yy = cy + dy;
        if (xx < 0 || yy < 0 || xx >= N || yy >= N) continue;
        const d = Math.max(Math.abs(dx), Math.abs(dy));
        set(xx, yy, d !== 2 && d !== 4);
      }
    };
    finder(3, 3); finder(N - 4, 3); finder(3, N - 4);
    const al = ALIGN[v];
    al.forEach((ay, i) => al.forEach((ax, j) => {
      if ((i === 0 && j === 0) || (i === 0 && j === al.length - 1) || (i === al.length - 1 && j === 0)) return;
      for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++)
        set(ax + dx, ay + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
    }));
    const drawFormat = (mask) => {
      const d = (0 << 3) | mask; let r = d;
      for (let i = 0; i < 10; i++) r = (r << 1) ^ ((r >>> 9) * 0x537);
      const b = ((d << 10) | r) ^ 0x5412;
      const g = i => ((b >>> i) & 1) === 1;
      for (let i = 0; i <= 5; i++) set(8, i, g(i));
      set(8, 7, g(6)); set(8, 8, g(7)); set(7, 8, g(8));
      for (let i = 9; i < 15; i++) set(14 - i, 8, g(i));
      for (let i = 0; i < 8; i++) set(N - 1 - i, 8, g(i));
      for (let i = 8; i < 15; i++) set(8, N - 15 + i, g(i));
      set(8, N - 8, true);
    };
    drawFormat(0);
    if (v >= 7) {
      let r = v;
      for (let i = 0; i < 12; i++) r = (r << 1) ^ ((r >>> 11) * 0x1f25);
      const b = (v << 12) | r;
      for (let i = 0; i < 18; i++) {
        const bit = ((b >>> i) & 1) === 1, a = N - 11 + (i % 3), c = Math.floor(i / 3);
        set(a, c, bit); set(c, a, bit);
      }
    }
    let i = 0;
    for (let right = N - 1; right >= 1; right -= 2) {
      if (right === 6) right = 5;
      for (let vert = 0; vert < N; vert++) for (let j = 0; j < 2; j++) {
        const xx = right - j, up = ((right + 1) & 2) === 0, yy = up ? N - 1 - vert : vert;
        if (!F[yy][xx] && i < out.length * 8) { M[yy][xx] = ((out[i >>> 3] >>> (7 - (i & 7))) & 1) === 1; i++; }
      }
    }
    const apply = (m) => { for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) if (!F[y][x] && MASKS[m](x, y)) M[y][x] = !M[y][x]; };
    const penalty = () => {
      let p = 0, dark = 0;
      for (let y = 0; y < N; y++) for (let pass = 0; pass < 2; pass++) {
        let run = 1;
        for (let x = 1; x < N; x++) {
          const a = pass ? M[x][y] : M[y][x], b = pass ? M[x - 1][y] : M[y][x - 1];
          if (a === b) { run++; if (run === 5) p += 3; else if (run > 5) p++; } else run = 1;
        }
      }
      for (let y = 0; y < N - 1; y++) for (let x = 0; x < N - 1; x++) {
        const c = M[y][x];
        if (c === M[y][x + 1] && c === M[y + 1][x] && c === M[y + 1][x + 1]) p += 3;
      }
      const pat = [1,0,1,1,1,0,1,0,0,0,0], pat2 = [0,0,0,0,1,0,1,1,1,0,1];
      for (let y = 0; y < N; y++) for (let x = 0; x <= N - 11; x++) for (const pt of [pat, pat2]) {
        let h = true, vv = true;
        for (let q = 0; q < 11; q++) { if (+M[y][x + q] !== pt[q]) h = false; if (+M[x + q][y] !== pt[q]) vv = false; }
        if (h) p += 40; if (vv) p += 40;
      }
      for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) if (M[y][x]) dark++;
      p += Math.floor(Math.abs(dark * 20 - N * N * 10) / (N * N)) * 10;
      return p;
    };
    let best = 0, bestP = Infinity;
    for (let m = 0; m < 8; m++) {
      apply(m); drawFormat(m);
      const pp = penalty();
      if (pp < bestP) { bestP = pp; best = m; }
      apply(m);
    }
    apply(best); drawFormat(best);
    return M;
  }
  function svg(text, fg = '#000', bg = '#fff', quiet = 2) {
    const m = encode(text), n = m.length + quiet * 2;
    let d = '';
    m.forEach((row, y) => row.forEach((on, x) => { if (on) d += `M${x + quiet} ${y + quiet}h1v1h-1z`; }));
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${n} ${n}" shape-rendering="crispEdges" width="100%" height="100%"><rect width="${n}" height="${n}" fill="${bg}"/><path d="${d}" fill="${fg}"/></svg>`;
  }
  function draw(ctx, text, x, y, size, fg = '#000', bg = '#fff', quiet = 2) {
    const m = encode(text), n = m.length + quiet * 2, s = size / n;
    ctx.fillStyle = bg; ctx.fillRect(x, y, size, size);
    ctx.fillStyle = fg;
    m.forEach((row, yy) => row.forEach((on, xx) => {
      if (on) ctx.fillRect(x + (xx + quiet) * s, y + (yy + quiet) * s, Math.ceil(s + 0.5), Math.ceil(s + 0.5));
    }));
  }
  root.QR = { encode, svg, draw };
  if (typeof module !== 'undefined') module.exports = root.QR;
})(typeof window !== 'undefined' ? window : globalThis);
