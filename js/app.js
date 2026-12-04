/* SpeedZine — app */
{
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const uid = () => Math.random().toString(36).slice(2, 9);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const { PAPERS, LAYOUTS, PAGE_NAMES, spreadOf, SHEET } = ZR;
const API = '/api/zines';
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;

/* ---------------- metrics ----------------
   Vercel Hobby has no custom events, so milestones are logged as visits to pages that don't exist.
   They show up in Vercel → Analytics → Pages as /completed, /print, /pdf and /png. */
function metric(path) { try { window.va && window.va('pageview', { route: path, path }); } catch (e) { /* never break the app */ } }
let sentCompleted = false;
function allPhotosIn() {
  for (let p = 0; p < 8; p++) {
    const sp = spreadOf(p);
    if (sp !== null && doc.spreads[sp].on) { if (!doc.spreads[sp].items.some(i => i.type === 'image')) return false; continue; }
    const pg = doc.pages[p], L = LAYOUTS[pg.layout];
    const n = pg.items.filter(i => i.type === 'image').length;
    if (n < Math.min(L.max || 4, L.n)) return false;
  }
  return true;
}
function checkCompleted() { if (!sentCompleted && allPhotosIn()) { sentCompleted = true; metric('/completed'); } }
let printLogged = 0;
function logPrint() { if (Date.now() - printLogged > 5000) { printLogged = Date.now(); metric('/print'); } }
addEventListener('beforeprint', logPrint);

/* ---------------- fonts ---------------- */
const FONTS = ['Anton', 'Archivo', 'Archivo Black', 'Archivo Narrow', 'Barlow Condensed', 'Bebas Neue', 'Big Shoulders Display', 'Oswald', 'Antonio',
  'Saira Extra Condensed', 'League Gothic', 'Six Caps', 'Staatliches', 'Teko', 'Fjalla One', 'Alfa Slab One', 'Abril Fatface', 'Bowlby One', 'Bungee',
  'Bungee Shade', 'Rubik Mono One', 'Rubik', 'Rubik Glitch', 'Rubik Dirt', 'Black Ops One', 'Monoton', 'Rampart One', 'Climate Crisis', 'Unbounded', 'Syne',
  'Space Grotesk', 'Inter', 'Work Sans', 'DM Sans', 'IBM Plex Sans Condensed', 'Space Mono', 'IBM Plex Mono', 'Courier Prime', 'Special Elite', 'VT323',
  'Press Start 2P', 'Silkscreen', 'Major Mono Display', 'DM Serif Display', 'Playfair Display', 'Instrument Serif', 'Fraunces', 'EB Garamond',
  'Cormorant Garamond', 'Libre Baskerville', 'Shrikhand', 'Rye', 'Pirata One', 'UnifrakturMaguntia', 'Permanent Marker', 'Rock Salt',
  'Gloria Hallelujah', 'Caveat', 'Reenie Beanie', 'Nothing You Could Do', 'Sedgwick Ave Display', 'Londrina Solid', 'Gochi Hand'];
const PRELOADED = ['Anton', 'Archivo', 'Barlow Condensed'];
const fontJobs = new Map();
const fontReady = (name) => [...document.fonts].some(f => f.family.replace(/["']/g, '') === name && f.status === 'loaded');
function loadFont(name) {
  if (fontJobs.has(name)) return fontJobs.get(name);
  const job = new Promise(res => {
    const done = async () => {
      try { await Promise.race([document.fonts.load(`20px "${name}"`), new Promise(r => setTimeout(r, 5000))]); } catch (e) { /* ignore */ }
      res(fontReady(name) || PRELOADED.includes(name));
    };
    if (PRELOADED.includes(name)) return done();
    const l = document.createElement('link');
    l.rel = 'stylesheet';
    l.href = 'https://fonts.googleapis.com/css2?family=' + encodeURIComponent(name).replace(/%20/g, '+') + '&display=swap';
    l.onload = done; l.onerror = () => { l.remove(); res(false); };
    document.head.appendChild(l);
  });
  fontJobs.set(name, job);
  job.then(ok => { if (!ok) fontJobs.delete(name); });
  return job;
}

/* ---------------- state ---------------- */
const IMGS = new Map();
const T = (o) => Object.assign({ id: uid(), type: 'text', text: 'Your text', x: 10, y: 42, w: 80, size: 18, font: 'Archivo', color: '#121212', bg: null,
  align: 'left', bold: false, italic: false, upper: false, rot: 0, ls: 0, lh: 1.05 }, o);
function newDoc() {
  const d = { paper: 'a4', bg: '#f6f5f1', guides: true, pages: Array.from({ length: 8 }, () => ({ items: [], layout: '1', gap: 0 })),
    spreads: { 1: { on: false, items: [] }, 3: { on: false, items: [] }, 5: { on: false, items: [] } } };
  d.pages[0].items = [
    T({ role: 'title', text: 'My zine', x: 6, y: 6, w: 88, size: 62, font: 'Anton', upper: true, lh: 0.95 }),
    T({ role: 'desc', text: 'Your description here :)', x: 6, y: 74, w: 72, size: 13, font: 'Barlow Condensed', bold: true, lh: 1.1 }),
    T({ role: 'author', text: 'by you', x: 6, y: 89, w: 70, size: 11, font: 'Barlow Condensed', upper: true, bold: true })];
  d.pages[7].items = [T({ text: 'Made with SpeedZine', x: 10, y: 88, w: 80, size: 9, font: 'Barlow Condensed', bold: true, upper: true, align: 'center' })];
  d.pages.forEach((p, i) => { if (i > 0 && i < 7) p.layout = ['1', '2v', '1m', '4g', '3t', '1'][i - 1]; });
  return d;
}
let doc = newDoc();
let sel = { page: 0, id: null };
let view = 'edit';
let undoS = [], redoS = [], last = JSON.stringify(doc);
function commit() {
  const now = JSON.stringify(doc);
  if (now === last) return;
  undoS.push(last); if (undoS.length > 80) undoS.shift();
  redoS = []; last = now; updUndo();
  checkCompleted();
}
function restore(json) { doc = JSON.parse(json); last = json; if (!findItem(sel.id)) sel.id = null; renderAll(); }
function undo() { if (!undoS.length) return; redoS.push(last); restore(undoS.pop()); updUndo(); }
function redo() { if (!redoS.length) return; undoS.push(last); restore(redoS.pop()); updUndo(); }
function updUndo() { /* undo/redo live on Ctrl/Cmd+Z and Shift+Ctrl/Cmd+Z */ }

function allLists() {
  const l = doc.pages.map((p, i) => ({ scope: 'page', page: i, items: p.items }));
  ZR.SPREAD_LEFT.forEach(k => l.push({ scope: 'spread', sp: k, items: doc.spreads[k].items }));
  return l;
}
function findItem(id) {
  if (!id) return null;
  for (const L of allLists()) { const it = L.items.find(i => i.id === id); if (it) return { it, list: L.items, L }; }
  return null;
}
const selected = () => findItem(sel.id);

/* ---------------- images ---------------- */
async function loadImg(file) {
  const url = URL.createObjectURL(file);
  const im = new Image(); im.decoding = 'async';
  // onload works on every mobile browser; decode() can reject on big phone photos
  await new Promise((res, rej) => { im.onload = res; im.onerror = () => rej(new Error('decode')); im.src = url; });
  let w = im.naturalWidth, h = im.naturalHeight, el = im, src = url;
  const max = 3200, s = Math.min(1, max / Math.max(w, h));
  if (s < 1) {
    const c = document.createElement('canvas'); c.width = Math.round(w * s); c.height = Math.round(h * s);
    c.getContext('2d').drawImage(im, 0, 0, c.width, c.height);
    w = c.width; h = c.height; el = c;
    const blob = await new Promise(r => c.toBlob(r, 'image/jpeg', 0.92));
    URL.revokeObjectURL(url); src = URL.createObjectURL(blob);
  }
  const id = uid(); IMGS.set(id, { el, w, h, src }); return id;
}
const IMG = (o) => Object.assign({ id: uid(), type: 'image', x: 0, y: 0, w: 100, h: 100, rot: 0, fit: 'fill', zoom: 1, px: 50, py: 50, bri: 100, con: 100, bw: false, veilOn: false, veil: 40, veilc: 'white', auto: true }, o);
function insertImage(list, item) {
  // photos always go under text and QR codes, so a new photo never covers the words
  let idx = list.findIndex(it => it.type !== 'image');
  if (idx < 0) idx = list.length;
  list.splice(idx, 0, item);
}
const maxImgs = (pg) => LAYOUTS[pg.layout].max || 4;
function reflow(pg, force) {
  const fr = ZR.layoutFrames(pg.layout, pg.gap);
  pg.items.filter(i => i.type === 'image').forEach((im, i) => {
    if ((force || im.auto) && fr[i]) { Object.assign(im, fr[i]); im.auto = true; }
  });
}
const isImgFile = (f) => (f.type || '').startsWith('image/') || /\.(jpe?g|png|gif|webp|heic|heif|avif|bmp)$/i.test(f.name || '');
const isHeic = (f) => /heic|heif/i.test(f.type || '') || /\.(heic|heif)$/i.test(f.name || '');
const readFail = (f) => toast(f && isHeic(f) ? 'This photo is HEIC, which this browser can’t open. Pick a JPG, or set your camera to “Most compatible”.' : 'Could not read that image — try a JPG or PNG', 5000);
async function addImages(files, target) {
  files = [...files].filter(isImgFile);
  if (!files.length) { toast('That file isn’t a photo — try a JPG or PNG'); return; }
  toast('Loading photo…');
  try {
    if (target.scope === 'spread') {
      const id = await loadImg(files[0]);
      const sp = doc.spreads[target.sp];
      sp.items = sp.items.filter(i => i.type !== 'image');
      const it = IMG({ img: id, auto: false });
      sp.items.unshift(it); sel.id = it.id;
    } else {
      const pg = doc.pages[target.page];
      const room = maxImgs(pg) - pg.items.filter(i => i.type === 'image').length;
      if (room <= 0) { toast(maxImgs(pg) > 4 ? `Max ${maxImgs(pg)} photos in a collage — delete one first` : 'Max 4 photos per page — pick the collage layout for up to 10'); return; }
      if (files.length > room) toast(`Only ${room} more photo${room > 1 ? 's' : ''} fit on this page`);
      let lastId;
      for (const f of files.slice(0, room)) {
        const id = await loadImg(f); const it = IMG({ img: id }); insertImage(pg.items, it); lastId = it.id;
      }
      const n = pg.items.filter(i => i.type === 'image').length;
      if (!LAYOUTS[pg.layout].max && LAYOUTS[pg.layout].n < n) pg.layout = n === 1 ? '1' : n === 2 ? '2v' : n === 3 ? '3t' : '4g';
      reflow(pg); sel.id = lastId; sel.page = target.page;
    }
    hideToast();
  } catch (e) { readFail(files[0]); return; }
  commit(); renderAll();
}
let fileTarget = null;
function pickFiles(target, multiple = true) {
  fileTarget = target; const f = $('#fileIn'); f.multiple = multiple; f.value = ''; f.click();
}
$('#fileIn').addEventListener('change', async (e) => {
  const files = e.target.files; if (!files || !files.length || !fileTarget) return;
  if (fileTarget.replace) {
    const r = findItem(fileTarget.replace); if (!r) return;
    try { r.it.img = await loadImg(files[0]); } catch (er) { readFail(files[0]); return; }
    commit(); renderAll(); return;
  }
  addImages(files, fileTarget);
});

/* ---------------- stage ---------------- */
const stageWrap = $('#stageWrap');
let dims = { W: 300, H: 420 };
function stageInfo() {
  const sp = spreadOf(sel.page), on = sp !== null && doc.spreads[sp].on;
  return { sp, on, pages: on ? [sp, sp + 1] : [sel.page] };
}
const ICON_PH = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="5" width="18" height="14"/><path d="M3 16l5-5 4 4 3-3 6 6"/><circle cx="16" cy="9" r="1.6"/></svg>';
function handles(it) {
  if (it.type === 'text') return '<i class="h e" data-h="e"></i><i class="h rot" data-h="rot"></i>';
  if (it.type === 'qr') return '<i class="h se" data-h="se"></i>';
  return '<i class="h se" data-h="se"></i><i class="h rot" data-h="rot"></i>';
}
function itemHTML(it, H, CW) {
  if (it.hidden) return '';
  const s = it.id === sel.id, cls = s ? ' sel' : '', hd = s ? handles(it) : '';
  const rot = it.rot ? `transform:rotate(${it.rot}deg);` : '';
  const pos = `left:${it.x}%;top:${it.y}%;width:${it.w}%;`;
  if (it.type === 'image') {
    const r = IMGS.get(it.img); if (!r) return '';
    const px = it.px ?? 50, py = it.py ?? 50;
    return `<div class="it img${cls}" data-id="${it.id}" style="${pos}height:${it.h}%;${rot}"><div class="clip"><img alt="" draggable="false" src="${r.src}" style="object-fit:${it.fit === 'fit' ? 'contain' : 'cover'};object-position:${px}% ${py}%;transform:scale(${it.zoom});transform-origin:${px}% ${py}%;filter:${ZR.filterStr(it)}">${it.veilOn && (it.veil ?? 40) > 0 ? `<div class="veil" style="background:${it.veilc === 'black' ? '#000' : '#fff'};opacity:${(it.veil ?? 40) / 100}"></div>` : ''}</div>${hd}</div>`;
  }
  if (it.type === 'text') {
    const px = ZR.fontPx(it.size, H), pad = it.bg ? px * 0.18 : 0;
    return `<div class="it txt${cls}" data-id="${it.id}" style="${pos}font:${it.italic ? 'italic ' : ''}${it.bold ? 700 : 400} ${px}px/${it.lh} '${esc(it.font)}',sans-serif;letter-spacing:${it.ls}em;color:${it.color};background:${it.bg || 'transparent'};padding:${pad}px;text-align:${it.align};text-transform:${it.upper ? 'uppercase' : 'none'};${rot}">${esc(it.text || ' ')}${hd}</div>`;
  }
  if (it.type === 'qr') {
    const sz = it.w / 100 * CW; let svg;
    try { svg = QR.svg(it.url || 'https://', it.fg, it.bgc); } catch (e) { svg = '<div style="background:#c00;color:#fff;font:12px sans-serif;padding:4px;height:100%">URL too long</div>'; }
    return `<div class="it qr${cls}" data-id="${it.id}" style="${pos}height:${sz}px">${svg}${hd}</div>`;
  }
  return '';
}
function renderStage() {
  if (view !== 'edit') return renderView();
  const { sp, on, pages } = stageInfo();
  const P = ZR.panel(doc.paper), asp = P.w / P.h;
  const availW = Math.max(220, stageWrap.clientWidth - 64);
  const maxH = MOB.matches ? clamp(innerHeight * 0.38, 220, 480) : clamp(innerHeight * 0.68, 360, 760);
  const H = Math.floor(Math.min(maxH, availW / (pages.length * asp))), W = Math.floor(H * asp);
  dims = { W, H };
  let h = `<div class="surface" id="surface" style="width:${W * pages.length}px;height:${H}px;background:${doc.bg}">`;
  if (on) {
    const items = doc.spreads[sp].items;
    h += `<div class="layer" data-scope="spread" data-sp="${sp}">`;
    if (!items.some(i => i.type === 'image')) h += `<div class="ph" data-ph="spread" style="left:0;top:0;width:100%;height:100%"><div>${ICON_PH}Click or drop one horizontal photo<br>across pages ${sp + 1}–${sp + 2}</div></div>`;
    h += items.map(it => itemHTML(it, H, W * 2)).join('') + '</div>';
  }
  pages.forEach((p, k) => {
    const pg = doc.pages[p];
    h += `<div class="pgl" data-scope="page" data-page="${p}" style="left:${k * W}px;width:${W}px">`;
    if (!on) {
      const n = pg.items.filter(i => i.type === 'image').length;
      const mx = maxImgs(pg), base = LAYOUTS[pg.layout].n;
      if (n < Math.min(mx, base)) ZR.layoutFrames(pg.layout, pg.gap).slice(n, base).forEach((f, j) => {
        h += `<div class="ph" data-ph="page" data-slot="${n + j}" style="left:${f.x}%;top:${f.y}%;width:${f.w}%;height:${f.h}%;${f.rot ? `transform:rotate(${f.rot}deg)` : ''}"><div>${ICON_PH}Add photo</div></div>`;
      });
    }
    h += pg.items.map(it => itemHTML(it, H, W)).join('');
    h += `<div class="safe"></div><span class="plabel" style="left:0">${PAGE_NAMES[p]}</span></div>`;
  });
  if (on) h += '<div class="fold"></div>';
  stageWrap.innerHTML = h + '</div>';
  layoutCoach();
}
function scopeOf(el) {
  const s = el.closest('[data-scope]'); if (!s) return null;
  return s.dataset.scope === 'spread' ? { scope: 'spread', sp: +s.dataset.sp, el: s, items: doc.spreads[+s.dataset.sp].items }
    : { scope: 'page', page: +s.dataset.page, el: s, items: doc.pages[+s.dataset.page].items };
}
function decorate(id) {
  $$('.it.sel', stageWrap).forEach(e => { e.classList.remove('sel'); $$('.h', e).forEach(h => h.remove()); });
  const f = findItem(id); if (!f) return;
  const el = stageWrap.querySelector(`[data-id="${id}"]`); if (!el) return;
  el.classList.add('sel'); el.insertAdjacentHTML('beforeend', handles(f.it));
}
function select(id, page) {
  sel.id = id; if (page !== undefined) sel.page = page;
  decorate(id); renderInspector(); renderStripSel();
  if (MOB.matches) setSheet(!!id);
}
stageWrap.addEventListener('click', (e) => {
  if (view !== 'edit') return;
  const ph = e.target.closest('.ph'); if (!ph) return;
  const sc = scopeOf(ph);
  if (ph.dataset.ph === 'spread') pickFiles({ scope: 'spread', sp: sc.sp }, false);
  else pickFiles({ scope: 'page', page: sc.page });
});
let drag = null;
stageWrap.addEventListener('pointerdown', (e) => {
  if (e.button !== 0 || view !== 'edit') return;
  // placeholders open the photo picker on click (below): phones only allow it from a tap, not a touch-start
  if (e.target.closest('.ph')) return;
  const el = e.target.closest('.it');
  if (!el) { if (sel.id) select(null); return; }
  if (el.isContentEditable) return;
  const sc = scopeOf(el), it = sc.items.find(i => i.id === el.dataset.id); if (!it) return;
  if (sel.id !== it.id) select(it.id, sc.scope === 'page' ? sc.page : sel.page);
  const rect = sc.el.getBoundingClientRect();
  const hEl = e.target.closest('.h');
  const elH = el.offsetHeight / rect.height * 100;
  drag = { el, it, o: { ...it }, rect, sx: e.clientX, sy: e.clientY, mode: hEl ? hEl.dataset.h : (e.altKey && it.type === 'image' ? 'pan' : 'move'), elH, moved: false,
    cx: rect.left + (it.x + it.w / 2) / 100 * rect.width, cy: rect.top + (it.y + elH / 2) / 100 * rect.height, CW: rect.width };
  el.setPointerCapture(e.pointerId);
  e.preventDefault();
});
stageWrap.addEventListener('pointermove', (e) => {
  if (!drag) return;
  const { it, o, rect, el } = drag;
  const dx = (e.clientX - drag.sx) / rect.width * 100, dy = (e.clientY - drag.sy) / rect.height * 100;
  if (Math.abs(dx) + Math.abs(dy) > 0.2) drag.moved = true;
  const snap = (v, targets) => { for (const t of targets) if (Math.abs(v - t) < 1.2) return t; return v; };
  if (drag.mode === 'move') {
    let x = o.x + dx, y = o.y + dy;
    const sx = snap(x, [0, 50 - o.w / 2, 100 - o.w]); x = sx;
    const sy = snap(y, [0, 50 - drag.elH / 2, 100 - drag.elH]); y = sy;
    it.x = +x.toFixed(2); it.y = +y.toFixed(2);
    el.style.left = it.x + '%'; el.style.top = it.y + '%';
  } else if (drag.mode === 'pan') {
    it.px = clamp(o.px - dx * 1.5, 0, 100); it.py = clamp(o.py - dy * 1.5, 0, 100);
    const img = $('img', el); img.style.objectPosition = `${it.px}% ${it.py}%`; img.style.transformOrigin = `${it.px}% ${it.py}%`;
  } else if (drag.mode === 'se') {
    it.w = clamp(o.w + dx, 4, 220);
    if (it.type === 'image') {
      it.h = e.shiftKey ? o.h * it.w / o.w : clamp(o.h + dy, 4, 220);
      el.style.height = it.h + '%';
    } else el.style.height = (it.w / 100 * drag.CW) + 'px';
    el.style.width = it.w + '%';
  } else if (drag.mode === 'e') {
    it.w = clamp(o.w + dx, 6, 200); el.style.width = it.w + '%';
  } else if (drag.mode === 'rot') {
    let a = Math.atan2(e.clientY - drag.cy, e.clientX - drag.cx) * 180 / Math.PI + 90;
    if (a > 180) a -= 360;
    a = e.shiftKey ? Math.round(a / 15) * 15 : Math.round(a);
    if (Math.abs(a) < 3) a = 0;
    it.rot = a; el.style.transform = `rotate(${a}deg)`;
  }
  if (drag.moved && it.type === 'image') it.auto = false;
});
const endDrag = () => {
  if (!drag) return;
  const moved = drag.moved; drag = null;
  if (moved) { commit(); renderInspector(); scheduleThumbs(); }
  if (MOB.matches && sheetOpen) keepStageVisible();
};
stageWrap.addEventListener('pointerup', endDrag);
stageWrap.addEventListener('pointercancel', endDrag);
stageWrap.addEventListener('dblclick', (e) => {
  const el = e.target.closest('.it'); if (!el) return;
  const f = findItem(el.dataset.id); if (!f) return;
  if (f.it.type === 'image') { pickFiles({ replace: f.it.id }, false); return; }
  if (f.it.type !== 'text') return;
  $$('.h', el).forEach(h => h.remove());
  try { el.contentEditable = 'plaintext-only'; } catch (er) { el.contentEditable = 'true'; }
  if (el.contentEditable !== 'plaintext-only') el.contentEditable = 'true';
  el.focus();
  const r = document.createRange(); r.selectNodeContents(el); const s = getSelection(); s.removeAllRanges(); s.addRange(r);
  el.oninput = () => { f.it.text = el.innerText.replace(/\n$/, ''); const ta = $('#insp [data-k="text"]'); if (ta) ta.value = f.it.text; syncCover(); };
  el.onblur = () => { el.removeAttribute('contenteditable'); el.oninput = null; commit(); renderStage(); renderInspector(); scheduleThumbs(); };
  el.onkeydown = (ev) => { if (ev.key === 'Escape') el.blur(); };
});
stageWrap.addEventListener('dragover', (e) => { e.preventDefault(); $$('.ph.drag').forEach(p => p.classList.remove('drag')); e.target.closest?.('.ph')?.classList.add('drag'); });
stageWrap.addEventListener('dragleave', () => $$('.ph.drag').forEach(p => p.classList.remove('drag')));
stageWrap.addEventListener('drop', (e) => {
  e.preventDefault();
  const files = e.dataTransfer?.files; if (!files?.length) return;
  const { sp, on } = stageInfo();
  const t = e.target.closest?.('[data-scope]');
  const ph = e.target.closest?.('.ph');
  if (on && ph?.dataset.ph === 'spread') return addImages(files, { scope: 'spread', sp });
  if (on && t?.dataset.scope === 'spread') return addImages(files, { scope: 'page', page: e.clientX < t.getBoundingClientRect().left + t.offsetWidth / 2 ? sp : sp + 1 });
  addImages(files, { scope: 'page', page: t ? +t.dataset.page : sel.page });
});

/* ---------------- strip ---------------- */
const strip = $('#strip');
function renderStrip() {
  const grp = (pages, label, sp) => `<div class="sgrp"><div class="spair">${pages.map(p => `<button class="thumb" data-p="${p}" aria-label="${PAGE_NAMES[p]}"><canvas></canvas></button>`).join('')}</div><small>${label}${sp !== undefined && doc.spreads[sp].on ? ' · merged' : ''}</small></div>`;
  strip.innerHTML = grp([0], 'Cover') + grp([1, 2], '2–3', 1) + grp([3, 4], '4–5', 3) + grp([5, 6], '6–7', 5) + grp([7], 'Back');
  renderStripSel(); drawThumbs();
}
function renderStripSel() {
  const { pages } = stageInfo();
  $$('.thumb', strip).forEach(b => b.classList.toggle('on', pages.includes(+b.dataset.p)));
}
let thumbT;
function scheduleThumbs() { clearTimeout(thumbT); thumbT = setTimeout(drawThumbs, 220); }
function drawThumbs() {
  const P = ZR.panel(doc.paper), dpr = Math.min(2, devicePixelRatio || 1), h = Math.round(86 * dpr), w = Math.round(h * P.w / P.h);
  $$('.thumb', strip).forEach(b => {
    const c = $('canvas', b); c.width = w; c.height = h; c.style.width = w / dpr + 'px';
    ZR.renderPage(c.getContext('2d'), doc, IMGS, +b.dataset.p, 0, 0, w, h);
  });
}
strip.addEventListener('click', (e) => {
  const t = e.target.closest('.thumb'); if (!t) return;
  sel.page = +t.dataset.p; sel.id = null; if (view === 'edit') renderStage(); else setView('edit');
  renderInspector(); renderStripSel();
});

/* ---------------- split / merge ---------------- */
function placeOnPage(pi, it) {
  const pg = doc.pages[pi];
  if (pg.items.filter(i => i.type === 'image').length >= maxImgs(pg)) return false;
  Object.assign(it, { rot: 0, auto: true }); insertImage(pg.items, it);
  const n = pg.items.filter(i => i.type === 'image').length;
  if (!LAYOUTS[pg.layout].max && LAYOUTS[pg.layout].n < n) pg.layout = n === 1 ? '1' : n === 2 ? '2v' : n === 3 ? '3t' : '4g';
  reflow(pg); return true;
}
function mergePhoto(f) {
  const k = spreadOf(f.L.page), sp = doc.spreads[k];
  f.list.splice(f.list.indexOf(f.it), 1); reflow(doc.pages[f.L.page]);
  // a photo already merged here goes back onto a page
  sp.items.filter(i => i.type === 'image').forEach(old => {
    sp.items.splice(sp.items.indexOf(old), 1);
    if (!placeOnPage(k, old)) placeOnPage(k + 1, old);
  });
  Object.assign(f.it, { x: 0, y: 0, w: 100, h: 100, rot: 0, auto: false, fit: 'fill' });
  sp.items.unshift(f.it); sp.on = true; sel.page = k; sel.id = f.it.id;
  toast(`Photo merged across pages ${k + 1}–${k + 2}`);
}
function splitPhoto(f) {
  const k = f.L.sp, sp = doc.spreads[k];
  const first = (sel.page === k + 1) ? k + 1 : k, other = first === k ? k + 1 : k;
  sp.items.splice(sp.items.indexOf(f.it), 1);
  if (!placeOnPage(first, f.it) && !placeOnPage(other, f.it)) { sp.items.unshift(f.it); toast('Both pages already have 4 photos — delete one first'); return false; }
  sp.on = sp.items.some(i => i.type === 'image');
  sel.page = doc.pages[first].items.includes(f.it) ? first : other; sel.id = f.it.id;
  toast(`Photo split back onto page ${sel.page + 1}`);
  return true;
}

/* ---------------- inspector ---------------- */
const insp = $('#insp');
/* mobile: the inspector becomes a bottom sheet so the page stays in view while you edit it */
const MOB = matchMedia('(max-width:980px)');
let sheetOpen = false;
function keepStageVisible() {
  const s = $('#surface'); if (!s || !MOB.matches) return;
  const r = s.getBoundingClientRect(), topH = ($('.top')?.offsetHeight || 60) + 10;
  const sheetTop = innerHeight - (sheetOpen ? insp.offsetHeight : 64);
  if (r.top < topH || r.bottom > sheetTop) scrollBy({ top: r.top - topH, behavior: 'smooth' });
}
function setSheet(o, scroll) {
  sheetOpen = !!o; insp.classList.toggle('open', sheetOpen);
  insp.querySelector('.sgrab')?.setAttribute('aria-expanded', sheetOpen);
  if (!sheetOpen) insp.scrollTop = 0;
  if (scroll) setTimeout(keepStageVisible, 60);
}
/* mobile: the View switch (Edit / Folded zine / Print sheet) moves up into the bench header, where "How to use" was */
const viewGrp = $('#viewSeg').closest('.grp'), viewHome = viewGrp.parentNode, viewNext = viewGrp.nextSibling;
function placeView() { if (MOB.matches) $('.benchhead').append(viewGrp); else viewHome.insertBefore(viewGrp, viewNext); }
MOB.addEventListener?.('change', placeView); placeView();
new IntersectionObserver(([en]) => insp.classList.toggle('away', !en.isIntersecting), { rootMargin: '0px 0px -30% 0px' }).observe($('#bench'));
const range = (k, label, min, max, val, step = 1, unit = '') => `<div class="lbl"><span>${label}</span><output>${val}${unit}</output></div><input type="range" data-k="${k}" min="${min}" max="${max}" step="${step}" value="${val}" aria-label="${label}">`;
const SW_TEXT = ['#202020', '#ffffff', '#2350ff', '#7fa8f5', '#f2b8ea', '#dbe85a', '#8ed8b4'];
const layoutIcon = (key) => LAYOUTS[key].none ? `<svg viewBox="0 0 72 100" fill="none" stroke="currentColor" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"><mask id="lyNoPh"><rect width="72" height="100" fill="#fff" stroke="none"/><path d="M8 22 64 78" stroke="#000" stroke-width="13"/></mask><g mask="url(#lyNoPh)"><rect x="14" y="30" width="44" height="40" rx="5"/><circle cx="27" cy="43" r="4.5"/><path d="M58 60 46 49 18 70"/></g><path d="M8 22 64 78"/></svg>` : `<svg viewBox="0 0 72 100">${ZR.layoutFrames(key, 4).slice(0, LAYOUTS[key].n).map(f => `<rect x="${f.x * .72 + 2}" y="${f.y + 2}" width="${f.w * .72 - 4}" height="${f.h - 4}" fill="currentColor" stroke="var(--panel)" stroke-width="2.5" ${f.rot ? `transform="rotate(${f.rot} ${(f.x + f.w / 2) * .72} ${f.y + f.h / 2})"` : ''}/>`).join('')}</svg>`;
function fontBtn(target, font) { return `<button class="fpbtn" data-act="font" data-target="${target}" style="font-family:'${esc(font)}',sans-serif"><span>${esc(font)}</span><span>Google Fonts ▾</span></button>`; }
function roleItem(role) { return doc.pages[0].items.find(i => i.role === role); }
function renderInspector() {
  const { sp, on } = stageInfo();
  const pi = sel.page, pg = doc.pages[pi];
  const nImg = pg.items.filter(i => i.type === 'image').length;
  const fs = selected(), textOnly = !!(fs && fs.it.type === 'text');
  let h = '';
  if (!textOnly) {
  h += `<div class="sec"><h4 class="pgtitle">${on ? `Pages ${sp + 1}–${sp + 2}` : PAGE_NAMES[pi]}</h4>
    <div class="row"><button class="btn sm" data-act="addPhoto">+ Photos</button><button class="btn sm ghost" data-act="addText">+ Text</button><button class="btn sm ghost" data-act="addQR">+ QR</button></div>`;
  if (on) h += `<p class="note">One photo is merged across these two pages. Select it and choose Split to put it back on a single page.</p>`;
  else h += `<div class="lbl"><span>Layout</span></div><div class="layouts">${Object.keys(LAYOUTS).map(k => `<button data-act="layout" data-v="${k}" class="${pg.layout === k ? 'on' : ''}" aria-label="${LAYOUTS[k].none ? 'No photo' : 'Layout ' + k}" title="${LAYOUTS[k].none ? 'No photo · text only' : LAYOUTS[k].max ? `Free collage · up to ${LAYOUTS[k].max} photos` : `${LAYOUTS[k].n} photo${LAYOUTS[k].n > 1 ? 's' : ''}`}">${layoutIcon(k)}</button>`).join('')}</div>
    ${pg.layout === '4c' ? `<div class="collageAdd"><button class="btn sm" data-act="addPhoto" ${nImg >= maxImgs(pg) ? 'disabled' : ''}>+ Add photos to the collage</button><p class="note">Add as many as you like, up to ${maxImgs(pg)} on this page.</p></div>` : ''}
    ${range('gap', 'Gutter', 0, 12, pg.gap, 1, '%')}<p class="note">${pg.layout === '4c' ? 'Free collage: up to 10 photos, drag them anywhere.' : 'Picking a layout snaps this page\'s photos back into place. The last one is a free collage for up to 10 photos.'}</p>`;
  h += '</div>';
  if (pi === 0 && !on && !fs) {
    h += '<div class="sec"><h4>Cover</h4><p class="note" style="margin:0 0 10px">Each block can be hidden — it stays saved, it just won’t show or print.</p>';
    const EYE = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>';
    const EYE_OFF = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M3 3l18 18M10.6 5.1A10.8 10.8 0 0 1 12 5c6.4 0 10 7 10 7a17 17 0 0 1-3.2 4.1M6.6 6.6A17 17 0 0 0 2 12s3.6 7 10 7a9.7 9.7 0 0 0 5.4-1.6"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/></svg>';
    [['title', 'Title', 'input', 'red'], ['desc', 'Description', 'textarea', 'blue'], ['author', 'Author', 'input', 'lime']].forEach(([r, l, t, c]) => {
      const it = roleItem(r);
      const v = it ? it.text : '';
      const hid = !!it?.hidden;
      h += `<div class="cblock${hid ? ' off' : ''}" style="--c:var(--${c})"><div class="chead"><span><b class="dot"></b>${l}</span>
        <button class="eye" data-act="hideRole" data-role="${r}" aria-pressed="${hid}" ${it ? '' : 'disabled'} title="${hid ? 'Show' : 'Hide'} ${l.toLowerCase()}">${hid ? EYE_OFF : EYE}<span>${hid ? 'Hidden' : 'Visible'}</span></button></div>
        <div class="cbody">${t === 'input' ? `<input class="field" data-role="${r}" data-rk="text" value="${esc(v)}" aria-label="${l}">` : `<textarea class="field" data-role="${r}" data-rk="text" aria-label="${l}">${esc(v)}</textarea>`}`;
      if (it) h += `<div class="lbl"><span>Size</span><output>${it.size}pt</output></div><input type="range" data-role="${r}" data-rk="size" min="6" max="320" value="${it.size}" aria-label="${l} size">` + `<div style="margin-top:6px">${fontBtn('role:' + r, it.font)}</div>`;
      h += '</div></div>';
    });
    h += '</div>';
  }
  }
  const f = selected();
  if (f) {
    const it = f.it;
    if (textOnly) h += `<div class="backbar"><button class="backbtn" data-act="deselect"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m12 19-7-7 7-7"/><path d="M19 12H5"/></svg>Back to ${on ? `pages ${sp + 1}–${sp + 2}` : esc(PAGE_NAMES[pi])} &amp; layout</button></div>`;
    const kind = it.type === 'image' ? 'photo' : it.type === 'text' ? 'text' : 'QR code';
    h += `<div class="sec"><div class="ihead"><h4>${it.type === 'image' ? 'Photo' : it.type === 'text' ? 'Text' : 'QR code'}${it.role ? `<small>cover ${it.role}</small>` : ''}</h4>
      <button class="delbtn" data-act="del" aria-label="Delete this ${kind}" title="Delete"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"/><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/><path d="M10 11v6"/><path d="M14 11v6"/></svg></button></div>`;
    if (it.type === 'image') {
      h += `<div class="row"><div class="seg"><button data-act="set" data-k="fit" data-v="fill" class="${it.fit !== 'fit' ? 'on' : ''}">Fill</button><button data-act="set" data-k="fit" data-v="fit" class="${it.fit === 'fit' ? 'on' : ''}">Fit</button></div>
        <label class="tgl"><input type="checkbox" data-k="bw" ${it.bw ? 'checked' : ''}> B&amp;W copy</label></div>
        <div class="lbl"><span>Overlay</span></div>
        <label class="tgl"><input type="checkbox" data-k="veilOn" ${it.veilOn ? 'checked' : ''}> Add an overlay so text reads better</label>
        ${it.veilOn ? `<div class="row"><div class="seg" role="group" aria-label="Overlay colour"><button data-act="set" data-k="veilc" data-v="white" class="${it.veilc !== 'black' ? 'on' : ''}" aria-pressed="${it.veilc !== 'black'}">White</button><button data-act="set" data-k="veilc" data-v="black" class="${it.veilc === 'black' ? 'on' : ''}" aria-pressed="${it.veilc === 'black'}">Black</button></div></div>${range('veil', 'Overlay amount', 5, 90, it.veil ?? 40, 1, '%')}` : ''}
        ${(() => { const k = f.L.scope === 'spread' ? f.L.sp : spreadOf(f.L.page); if (k === null) return ''; const m = f.L.scope === 'spread';
          return `<div class="lbl"><span>Across pages ${k + 1}–${k + 2}</span></div><div class="seg" role="radiogroup" aria-label="Split or merge across pages ${k + 1}–${k + 2}"><button data-act="split" class="${m ? '' : 'on'}" aria-pressed="${!m}">Split</button><button data-act="merge" class="${m ? 'on' : ''}" aria-pressed="${m}">Merge</button></div><p class="note">${m ? 'This photo stretches across both pages.' : 'Merge to stretch this photo across both pages.'}</p>`; })()}
        ${range('bri', 'Brightness', 0, 200, it.bri, 1, '%')}${range('con', 'Contrast', 0, 200, it.con, 1, '%')}
        ${range('zoom', 'Zoom', 100, 300, Math.round(it.zoom * 100), 1, '%')}${range('px', 'Focus ←→', 0, 100, Math.round(it.px))}${range('py', 'Focus ↑↓', 0, 100, Math.round(it.py))}
        ${range('rot', 'Rotate', -180, 180, it.rot, 1, '°')}
        <p class="note">Drag to move · corner to resize (Shift keeps ratio) · Alt+drag pans inside the frame · double-click to swap photo.</p>
        <div class="row"><button class="btn sm ghost" data-act="replace">Replace</button><button class="btn sm ghost" data-act="relayout">Snap to layout</button></div>`;
    } else if (it.type === 'text') {
      h += `<textarea class="field" data-k="text" aria-label="Text">${esc(it.text)}</textarea>
        <div style="margin-top:8px">${fontBtn('sel', it.font)}</div>
        ${range('size', 'Size', 4, 400, it.size, 1, 'pt')}
        <div class="lbl"><span>Colour</span></div><div class="row">${SW_TEXT.map(c => `<button class="sw${it.color === c ? ' on' : ''}" style="background:${c}" data-act="set" data-k="color" data-v="${c}" aria-label="Colour ${c}"></button>`).join('')}<input type="color" data-k="color" value="${it.color}" aria-label="Custom text colour"></div>
        <div class="lbl"><span>Text background</span></div><div class="row"><button class="sw swnone${!it.bg ? ' on' : ''}" data-act="setbg" data-v="" aria-label="No background" title="No background"></button>${SW_TEXT.map(c => `<button class="sw${it.bg === c ? ' on' : ''}" style="background:${c}" data-act="setbg" data-v="${c}" aria-label="Background ${c}"></button>`).join('')}<input type="color" data-k="bg" value="${it.bg || '#dbe85a'}" aria-label="Custom text background colour"></div>
        <div class="row"><div class="seg">${['left', 'center', 'right'].map(a => `<button data-act="set" data-k="align" data-v="${a}" class="${it.align === a ? 'on' : ''}">${a === 'left' ? '⇤' : a === 'center' ? '↔' : '⇥'}</button>`).join('')}</div>
          <div class="seg"><button data-act="tog" data-k="bold" class="${it.bold ? 'on' : ''}" style="font-weight:900">B</button><button data-act="tog" data-k="italic" class="${it.italic ? 'on' : ''}" style="font-style:italic">I</button><button data-act="tog" data-k="upper" class="${it.upper ? 'on' : ''}">AA</button></div></div>
        ${range('ls', 'Letter spacing', -10, 60, Math.round(it.ls * 100))}${range('lh', 'Line height', 70, 200, Math.round(it.lh * 100), 1, '%')}${range('rot', 'Rotate', -180, 180, it.rot, 1, '°')}
        <p class="note">Double-click the text on the page to type straight into it.</p>`;
    } else {
      let ok = true; try { QR.encode(it.url || ''); } catch (e) { ok = false; }
      h += `<div class="lbl"><span>Link</span></div><input class="field" data-k="url" type="url" inputmode="url" placeholder="https://your-link.com" value="${esc(it.url)}">
        ${ok ? '' : '<p class="note" style="color:var(--cut-ink)">Too long for a QR — use a shorter link.</p>'}
        ${range('w', 'Size', 8, 70, Math.round(it.w), 1, '%')}
        <div class="row"><span class="lbl" style="margin:0">Ink</span><input type="color" data-k="fg" value="${it.fg}"><span class="lbl" style="margin:0">Paper</span><input type="color" data-k="bgc" value="${it.bgc}"></div>
        <p class="note">Test-scan it after printing. Keep it at least 2 cm wide.</p>`;
    }
    h += `<div class="row" style="margin-top:12px"><button class="btn sm ghost" data-act="front">Bring front</button><button class="btn sm ghost" data-act="back">Send back</button><button class="btn sm ghost" data-act="dup">Duplicate</button></div></div>`;
  } else {
    h += `<div class="empty"><b>Nothing selected</b>Click a photo, text or QR on the page to edit it. Drop photos straight onto the page from your desktop.</div>`;
  }
  const where = on ? `Pages ${sp + 1}–${sp + 2}` : PAGE_NAMES[pi];
  const what = fs ? (fs.it.type === 'image' ? 'Photo' : fs.it.type === 'text' ? 'Text' : 'QR code') : '';
  const head = `<div class="shead"><button class="sgrab" data-act="sheet" aria-expanded="${sheetOpen}"><i aria-hidden="true"></i><span><small>${what ? where : 'Editing'}</small><b>${what || where}</b></span><svg class="chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 15 6-6 6 6"/></svg></button>${fs ? '' : `<div class="squick"><button class="btn sm" data-act="addPhoto">+ Photo</button><button class="btn sm ghost" data-act="addText">+ Text</button></div>`}</div>`;
  insp.innerHTML = head + h;
}
function syncCover() {
  $$('#insp [data-role][data-rk="text"]').forEach(inp => { const it = roleItem(inp.dataset.role); if (it && document.activeElement !== inp) inp.value = it.text; });
}
insp.addEventListener('input', (e) => {
  const t = e.target;
  if (t.dataset.role) {
    let it = roleItem(t.dataset.role);
    if (!it) {
      const base = { title: { y: 6, size: 62, font: 'Anton', upper: true }, desc: { y: 74, size: 13, font: 'Barlow Condensed' }, author: { y: 89, size: 11, font: 'Barlow Condensed', upper: true } }[t.dataset.role];
      it = T({ role: t.dataset.role, x: 6, w: 88, ...base }); doc.pages[0].items.push(it);
    }
    if (t.dataset.rk === 'size') { it.size = +t.value; t.previousElementSibling.querySelector('output').textContent = it.size + 'pt'; }
    else it.text = t.value;
    renderStage(); return;
  }
  const k = t.dataset.k; if (!k) return;
  if (k === 'gap') { const pg = doc.pages[sel.page]; pg.gap = +t.value; reflow(pg); out(t); renderStage(); return; }
  const f = selected(); if (!f) return; const it = f.it;
  if (t.type === 'checkbox') {
    if (k === 'hasbg') { it.bg = t.checked ? '#121212' : null; if (t.checked && it.color === '#121212') it.color = '#ffffff'; renderInspector(); }
    else { it[k] = t.checked; if (k === 'veilOn') renderInspector(); }
  } else if (t.type === 'range') {
    let v = +t.value; if (k === 'zoom' || k === 'ls' || k === 'lh') v /= 100;
    it[k] = v; out(t);
  } else it[k] = t.value;
  if (k === 'text') syncCover();
  renderStage();
  if (k === 'url') { const n = t.nextElementSibling; let ok = true; try { QR.encode(it.url); } catch (er) { ok = false; } if ((n?.tagName === 'P') === ok) renderInspector(); }
});
const out = (t) => { const o = t.previousElementSibling?.querySelector('output'); if (o) { const u = o.textContent.replace(/[-\d.]/g, ''); o.textContent = t.value + u; } };
insp.addEventListener('change', () => { commit(); scheduleThumbs(); });
insp.addEventListener('click', (e) => {
  const b = e.target.closest('[data-act]'); if (!b) return;
  const act = b.dataset.act, { sp, on } = stageInfo(), pg = doc.pages[sel.page], f = selected();
  const P = ZR.panel(doc.paper);
  if (act === 'sheet') return setSheet(!sheetOpen, true);
  if (act === 'deselect') { sel.id = null; renderAll(); insp.querySelector('button')?.focus(); return; }
  if (act === 'addPhoto') return on ? pickFiles({ scope: 'page', page: sel.page }) : pickFiles({ scope: 'page', page: sel.page });
  if (act === 'addText') { const it = T({ text: 'Double-click to type', y: 40 + Math.random() * 10, size: 20, font: 'Barlow Condensed', bold: true }); pg.items.push(it); sel.id = it.id; }
  else if (act === 'addQR') { const w = 34; const it = { id: uid(), type: 'qr', url: 'https://', x: 60, y: 100 - 6 - w * P.w / P.h, w, fg: '#121212', bgc: '#ffffff', rot: 0 }; pg.items.push(it); sel.id = it.id; commit(); renderAll(); setTimeout(() => { const u = $('#insp [data-k="url"]'); u?.focus(); u?.select(); }, 30); return; }
  else if (act === 'layout' && LAYOUTS[b.dataset.v].none) { const n = pg.items.filter(i => i.type === 'image').length; pg.layout = b.dataset.v; pg.items = pg.items.filter(i => i.type !== 'image'); if (sel.id && !pg.items.some(i => i.id === sel.id)) sel.id = null; if (n) toast(`Removed ${n} photo${n > 1 ? 's' : ''} from this page — Undo brings ${n > 1 ? 'them' : 'it'} back`, 4000); }
  else if (act === 'layout') { pg.layout = b.dataset.v; reflow(pg, true); const n = pg.items.filter(i => i.type === 'image').length; if (n > maxImgs(pg)) toast(`This layout fits ${LAYOUTS[pg.layout].n} — the other ${n - LAYOUTS[pg.layout].n} photos stay where they are`, 4000); }
  else if (act === 'font') return openFontPop(b);
  else if (act === 'hideRole') { const it = roleItem(b.dataset.role); if (!it) return; it.hidden = !it.hidden; if (it.hidden && sel.id === it.id) sel.id = null; }
  else if (!f) return;
  else if (act === 'merge') { if (f.L.scope === 'spread') return; mergePhoto(f); }
  else if (act === 'split') { if (f.L.scope !== 'spread') return; if (!splitPhoto(f)) return; }
  else if (act === 'setbg') {
    const v = b.dataset.v || null; f.it.bg = v;
    if (v && f.it.color.toLowerCase() === v.toLowerCase()) f.it.color = v === '#202020' ? '#ffffff' : '#202020';
  }
  else if (act === 'set') { f.it[b.dataset.k] = b.dataset.v; }
  else if (act === 'tog') { f.it[b.dataset.k] = !f.it[b.dataset.k]; }
  else if (act === 'del') { f.list.splice(f.list.indexOf(f.it), 1); sel.id = null; }
  else if (act === 'dup') {
    if (f.it.type === 'image' && f.L.scope === 'page' && f.list.filter(i => i.type === 'image').length >= maxImgs(doc.pages[f.L.page])) return toast(`Max ${maxImgs(doc.pages[f.L.page])} photos on this page`);
    const c = { ...f.it, id: uid(), x: f.it.x + 3, y: f.it.y + 3, auto: false, role: undefined }; f.list.splice(f.list.indexOf(f.it) + 1, 0, c); sel.id = c.id;
  }
  else if (act === 'front') { f.list.splice(f.list.indexOf(f.it), 1); f.list.push(f.it); }
  else if (act === 'back') { f.list.splice(f.list.indexOf(f.it), 1); f.list.unshift(f.it); }
  else if (act === 'replace') return pickFiles({ replace: f.it.id }, false);
  else if (act === 'relayout') { if (f.L.scope === 'page') { f.it.auto = true; f.it.rot = 0; reflow(doc.pages[f.L.page]); } else Object.assign(f.it, { x: 0, y: 0, w: 100, h: 100, rot: 0 }); }
  commit(); renderAll();
  if (MOB.matches && sel.id) setSheet(true);
});

/* font popover */
const fpop = $('#fpop');
let fpTarget = null, fpObs = null;
function openFontPop(btn) {
  fpTarget = btn.dataset.target;
  const cur = fpTarget === 'sel' ? selected()?.it.font : roleItem(fpTarget.slice(5))?.font;
  fpop.innerHTML = `<div class="head"><input class="field" id="fpSearch" placeholder="Search fonts" aria-label="Search fonts"></div><div class="list" id="fpList"></div>`;
  const list = $('#fpList');
  const draw = (q = '') => {
    list.innerHTML = FONTS.filter(f => f.toLowerCase().includes(q.toLowerCase())).map(f => `<button data-f="${esc(f)}" class="${f === cur ? 'on' : ''}" style="font-family:'${esc(f)}',sans-serif">${esc(f)}</button>`).join('') || '<p class="note" style="padding:10px">No font matches that search.</p>';
    fpObs?.disconnect();
    fpObs = new IntersectionObserver(es => es.forEach(en => { if (en.isIntersecting) { loadFont(en.target.dataset.f); fpObs.unobserve(en.target); } }), { root: list });
    $$('button', list).forEach(b => fpObs.observe(b));
  };
  draw();
  const r = btn.getBoundingClientRect();
  fpop.hidden = false;
  const top = r.bottom + 6 + 420 > innerHeight ? Math.max(8, r.top - 426) : r.bottom + 6;
  fpop.style.top = top + 'px'; fpop.style.left = clamp(r.left, 8, innerWidth - 308) + 'px';
  $('#fpSearch').addEventListener('input', e => draw(e.target.value));
  $('#fpSearch').focus();
  list.addEventListener('click', e => { const b = e.target.closest('[data-f]'); if (b) applyFont(b.dataset.f); });
}
async function applyFont(name) {
  const it = fpTarget === 'sel' ? selected()?.it : roleItem(fpTarget.slice(5));
  closeFontPop(); if (!it) return;
  it.font = name; commit(); renderStage(); renderInspector();
  await loadFont(name); renderStage(); scheduleThumbs();
}
function closeFontPop() { fpop.hidden = true; fpObs?.disconnect(); }
document.addEventListener('pointerdown', e => { if (!fpop.hidden && !fpop.contains(e.target) && !e.target.closest('[data-act="font"]')) closeFontPop(); });
document.fonts.addEventListener?.('loadingdone', () => { scheduleThumbs(); });

/* ---------------- toolbar ---------------- */
const BG = ['#f6f5f1', '#ffffff', '#f4ead8', '#202020', '#2350ff', '#7fa8f5', '#f2b8ea', '#dbe85a', '#8ed8b4'];
function renderToolbar() {
  $('#paperSeg').innerHTML = Object.entries(PAPERS).map(([k, p]) => `<button data-paper="${k}" class="${doc.paper === k ? 'on' : ''}" title="${p.unit}">${p.label}</button>`).join('');
  $('#bgSw').innerHTML = BG.map(c => `<button class="sw${doc.bg === c ? ' on' : ''}" style="background:${c}" data-bg="${c}" aria-label="Zine background ${c}"></button>`).join('');
  $('#bgPick').value = doc.bg;
  $('#viewSeg').innerHTML = [['edit', 'Edit'], ['book', 'Folded zine'], ['sheet', 'Print sheet']].map(([k, l]) => `<button data-view="${k}" class="${view === k ? 'on' : ''}">${l}</button>`).join('');
  $('#guidesChk').checked = doc.guides;
}
$('#paperSeg').addEventListener('click', e => { const b = e.target.closest('[data-paper]'); if (!b) return; doc.paper = b.dataset.paper; commit(); renderAll(); });
$('#bgSw').addEventListener('click', e => { const b = e.target.closest('[data-bg]'); if (!b) return; doc.bg = b.dataset.bg; commit(); renderAll(); });
$('#bgPick').addEventListener('input', e => { doc.bg = e.target.value; renderStage(); scheduleThumbs(); });
$('#bgPick').addEventListener('change', () => { commit(); renderToolbar(); });
$('#viewSeg').addEventListener('click', e => { const b = e.target.closest('[data-view]'); if (b) setView(b.dataset.view); });
$('#guidesChk').addEventListener('change', e => { doc.guides = e.target.checked; commit(); if (view === 'sheet') renderView(); });
function setView(v) { view = v; renderToolbar(); renderStage(); }

/* ---------------- views ---------------- */
let viewToken = 0;
async function renderView() {
  const tok = ++viewToken;
  stageWrap.innerHTML = '<p class="cond" style="font-size:20px">Rendering…</p>';
  await ensureFonts(); if (tok !== viewToken) return;
  const dpr = Math.min(2, devicePixelRatio || 1);
  if (view === 'book') {
    const maxH = clamp(innerHeight * 0.6, 320, 640);
    const urls = doc.pages.map((_, i) => ZR.pageCanvas(doc, IMGS, i, Math.round(maxH * dpr)).toDataURL('image/jpeg', 0.9));
    const P = ZR.panel(doc.paper);
    bookViewer(stageWrap, urls, P.w / P.h, maxH);
  } else {
    const P = PAPERS[doc.paper], w = Math.max(280, stageWrap.clientWidth - 64);
    const c = ZR.sheetCanvas(doc, IMGS, w * dpr / P.w, doc.guides);
    c.style.width = w + 'px';
    stageWrap.innerHTML = `<div class="sheetview"><div class="sheetlabels" style="max-width:${w}px"><span>↻ Top row prints upside down — on purpose</span><span style="color:var(--rust-ink)">— cut only the red line</span></div></div>`;
    $('.sheetview', stageWrap).appendChild(c);
    $('.sheetview', stageWrap).insertAdjacentHTML('beforeend', `<div class="sheetlabels" style="max-width:${w}px"><span>${P.label} · ${P.unit} · landscape</span><span>Print at 100% / actual size</span></div>`);
  }
}
function bookViewer(host, urls, ratio, maxH) {
  host.innerHTML = `<div class="bookwrap" tabindex="0" aria-label="Folded zine preview. Use arrow keys to turn pages."><div class="book"></div><div class="bnav"><button class="btn sm ghost" data-b="-1" aria-label="Previous page">◀</button><span></span><button class="btn sm ghost" data-b="1" aria-label="Next page">▶</button></div></div>`;
  const wrap = $('.bookwrap', host), book = $('.book', host);
  const avail = Math.max(240, (host.clientWidth || 600) - 40);
  const ph = Math.min(maxH, avail / 2 / ratio), pw = ph * ratio;
  book.style.width = pw * 2 + 'px'; book.style.height = ph + 'px';
  const leaves = [0, 1, 2, 3].map(k => {
    const l = document.createElement('div'); l.className = 'leaf';
    l.style.cssText = `left:${pw}px;width:${pw}px`;
    l.innerHTML = `<div class="face"><img alt="" src="${urls[k * 2]}"></div><div class="face b"><img alt="" src="${urls[k * 2 + 1]}"></div>`;
    book.appendChild(l); return l;
  });
  const labels = ['Front cover', 'Pages 2–3', 'Pages 4–5', 'Pages 6–7', 'Back cover'];
  let t = 0;
  const upd = (moving) => {
    leaves.forEach((l, k) => { l.classList.toggle('turned', k < t); l.style.zIndex = k === moving ? 20 : (k < t ? k + 1 : 10 - k); });
    book.style.transform = `translateX(${t === 0 ? -pw / 2 : t === 4 ? pw / 2 : 0}px)`;
    $('span', wrap).textContent = labels[t];
    if (moving !== undefined) setTimeout(() => upd(), 720);
  };
  const go = (n) => { const nt = clamp(n, 0, 4); if (nt === t) return; const moving = nt > t ? t : nt; t = nt; upd(moving); };
  leaves.forEach((l, k) => l.addEventListener('click', () => go(l.classList.contains('turned') ? k : k + 1)));
  $$('[data-b]', wrap).forEach(b => b.addEventListener('click', () => go(t + +b.dataset.b)));
  wrap.addEventListener('keydown', e => { if (e.key === 'ArrowRight') go(t + 1); if (e.key === 'ArrowLeft') go(t - 1); });
  upd();
}

/* ---------------- export ---------------- */
async function ensureFonts() {
  const fams = new Set();
  allLists().forEach(L => L.items.forEach(i => { if (i.type === 'text') fams.add(i.font); }));
  await Promise.all([...fams].map(f => loadFont(f)));
  await Promise.all([...fams].flatMap(f => [`700 20px "${f}"`, `italic 400 20px "${f}"`].map(s => document.fonts.load(s).catch(() => 0))));
}
async function printSheet() {
  await ensureFonts();
  const P = PAPERS[doc.paper];
  let ppm = 300 / 25.4; const max = 16e6;
  if (P.w * P.h * ppm * ppm > max) ppm = Math.sqrt(max / (P.w * P.h));
  return ZR.sheetCanvas(doc, IMGS, ppm, doc.guides);
}
const slug = () => (roleItem('title')?.text || 'zine').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'zine';
function download(blob, name) {
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  if (window.top !== window.self) toast('If nothing downloaded, open SpeedZine on its own site — preview frames block downloads.');
}
$('#pdfBtn').addEventListener('click', async () => {
  toast('Rendering print-ready PDF…'); await nextFrame();
  const c = await printSheet(), P = PAPERS[doc.paper];
  download(ZR.pdfFromCanvas(c, P.w, P.h), `speedzine-${slug()}-${doc.paper}.pdf`);
  metric('/pdf');
  toast(`PDF ready — print on ${P.label}, landscape, actual size.`, 4000);
});
$('#pngBtn').addEventListener('click', async () => {
  toast('Rendering PNG…'); await nextFrame();
  const c = await printSheet();
  c.toBlob(b => { download(b, `speedzine-${slug()}-${doc.paper}.png`); hideToast(); metric('/png'); }, 'image/png');
});
$('#printBtn').addEventListener('click', async () => {
  toast('Preparing print…'); await nextFrame();
  const c = await printSheet(), P = PAPERS[doc.paper];
  const pa = $('#printArea');
  pa.innerHTML = `<style>@page{size:${P.w}mm ${P.h}mm;margin:0}</style><img alt="">`;
  const img = $('img', pa);
  img.onload = () => { hideToast(); logPrint(); try { window.print(); } catch (e) { toast('Printing is blocked here — download the PDF instead.'); } };
  img.src = c.toDataURL('image/jpeg', 0.95);
});
const nextFrame = () => new Promise(r => requestAnimationFrame(() => setTimeout(r, 20)));

/* ---------------- modal / toast ---------------- */
const modal = $('#modal'), mbox = $('#mbox');
let lastFocus = null;
function openModal(html, small) {
  lastFocus = document.activeElement;
  mbox.className = 'mbox' + (small ? ' sm' : '');
  mbox.innerHTML = `<button class="mclose" aria-label="Close">×</button>${html}`;
  modal.hidden = false; $('.mclose', mbox).focus();
}
function closeModal() { modal.hidden = true; mbox.innerHTML = ''; lastFocus?.focus?.(); }
modal.addEventListener('click', e => { if (e.target === modal || e.target.closest('.mclose')) closeModal(); });
function confirmBox(title, text, yes) {
  return new Promise(res => {
    openModal(`<h3 id="mTitle">${title}</h3><p>${text}</p><div class="row" style="margin-top:18px"><button class="btn rust" data-y>${yes}</button><button class="btn ghost" data-n>Cancel</button></div>`, true);
    $('[data-y]', mbox).onclick = () => { closeModal(); res(true); };
    $('[data-n]', mbox).onclick = () => { closeModal(); res(false); };
  });
}
let toastT;
function toast(msg, ms = 2600) { const t = $('#toast'); t.textContent = msg; t.hidden = false; clearTimeout(toastT); toastT = setTimeout(hideToast, ms); }
function hideToast() { $('#toast').hidden = true; }
$('#resetBtn').addEventListener('click', async () => {
  if (!(await confirmBox('Start over?', 'This clears every page, photo and word in this zine. It can’t be undone.', 'Clear everything'))) return;
  IMGS.forEach(r => URL.revokeObjectURL(r.src)); IMGS.clear();
  doc = newDoc(); sentCompleted = false; sel = { page: 0, id: null }; undoS = []; redoS = []; last = JSON.stringify(doc); updUndo(); renderAll();
});

/* ---------------- keyboard ---------------- */
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') { if (!modal.hidden) return closeModal(); if (!fpop.hidden) return closeFontPop(); }
  const tg = e.target;
  if (tg.isContentEditable || /INPUT|TEXTAREA|SELECT/.test(tg.tagName)) return;
  const mod = e.metaKey || e.ctrlKey;
  if (mod && e.key.toLowerCase() === 'z') { e.preventDefault(); e.shiftKey ? redo() : undo(); return; }
  if (mod && e.key.toLowerCase() === 'y') { e.preventDefault(); redo(); return; }
  if (view !== 'edit' || !modal.hidden) return;
  const f = selected(); if (!f) return;
  if (!$('#bench').contains(document.activeElement) && document.activeElement !== document.body) return;
  if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); f.list.splice(f.list.indexOf(f.it), 1); sel.id = null; commit(); renderAll(); }
  else if (e.key.startsWith('Arrow')) {
    e.preventDefault(); const s = e.shiftKey ? 5 : 0.5;
    if (e.key === 'ArrowLeft') f.it.x -= s; if (e.key === 'ArrowRight') f.it.x += s; if (e.key === 'ArrowUp') f.it.y -= s; if (e.key === 'ArrowDown') f.it.y += s;
    f.it.auto = false; renderStage(); commit(); scheduleThumbs();
  } else if (e.key === 'Escape') select(null);
});

/* ---------------- coach marks ---------------- */
const coach = $('#coach');
const TIPS = [
  ['#paperSeg', 'Pick Letter, A4 or A3', -40, 120],
  ['#bgSw', 'Paper colour for every page', 60, 150],
  ['#viewSeg', 'Preview the folded zine or the print sheet', -60, 250],
  ['#surface', 'Drag, resize, rotate. Double-click text to type', 120, 60],
  ['#strip', 'Pages in reading order. Select a photo and choose Merge to stretch it across two pages', 160, -150],
  ['#insp .layouts', 'Layouts, photos, text and QR live here', -330, 60],
  ['#publishBtn', 'Download the PDF — publishing to the gallery is coming soon', -260, -120]
];
function layoutCoach() {
  if (coach.hidden) return;
  const b = $('#bench').getBoundingClientRect();
  let svg = '<svg>', tips = '';
  TIPS.forEach(([s, txt, dx, dy], i) => {
    const el = $(s); if (!el) return;
    if (MOB.matches && s.startsWith('#insp')) return;
    const r = el.getBoundingClientRect(); if (!r.width) return;
    const tx = r.left - b.left + r.width / 2, ty = r.top - b.top + r.height / 2;
    const lx = clamp(tx + dx, 6, b.width - 220), ly = clamp(ty + dy, 6, b.height - 50);
    const sx = lx + 100, sy = ly + (dy < 0 ? 40 : 0);
    const mx = (sx + tx) / 2 + (dx > 0 ? -30 : 30), my = (sy + ty) / 2;
    svg += `<path d="M${sx} ${sy} Q${mx} ${my} ${tx} ${ty}" fill="none" stroke="#2350ff" stroke-width="2.5" stroke-dasharray="0 8" stroke-linecap="round" marker-end="url(#ahr)"/>`;
    tips += `<div class="tip" style="left:${lx}px;top:${ly}px"><b>${i + 1}</b>${txt}</div>`;
  });
  coach.innerHTML = svg + '</svg>' + tips;
}
$('#coachBtn').addEventListener('click', () => {
  coach.hidden = !coach.hidden; $('#coachBtn').setAttribute('aria-pressed', !coach.hidden);
  $('#coachBtn').textContent = coach.hidden ? 'How to use?' : 'Hide tips ×';
  if (view !== 'edit' && !coach.hidden) setView('edit');
  layoutCoach();
});

/* ---------------- render all ---------------- */
function renderAll() { renderToolbar(); renderStage(); renderStrip(); renderInspector(); updUndo(); }
let rsT; addEventListener('resize', () => { clearTimeout(rsT); rsT = setTimeout(() => { if (view === 'edit') renderStage(); else renderView(); }, 150); });
addEventListener('beforeunload', (e) => { if (IMGS.size) { e.preventDefault(); e.returnValue = ''; } });

/* ---------------- hero 3D zine ---------------- */
function initHero() {
  if (!$('#z3d')) return; // replaced by the fold animation (foldanim.js)
  const z = $('#z3d'), wrap = $('#z3dwrap'), stage = $('#stage3d');
  const sz = () => { z.style.setProperty('--w', wrap.clientWidth + 'px'); z.style.setProperty('--h', wrap.clientHeight + 'px'); z.style.setProperty('--t', Math.max(8, wrap.clientWidth * 0.04) + 'px'); };
  new ResizeObserver(sz).observe(wrap); sz();
  let ry = -32, rx = -10, vy = 0, dragging = false, lx = 0, ly = 0, moved = 0;
  stage.addEventListener('pointerdown', e => { dragging = true; moved = 0; lx = e.clientX; ly = e.clientY; stage.setPointerCapture(e.pointerId); });
  stage.addEventListener('pointermove', e => {
    if (!dragging) return;
    const dx = e.clientX - lx, dy = e.clientY - ly; lx = e.clientX; ly = e.clientY; moved += Math.abs(dx) + Math.abs(dy);
    ry += dx * 0.6; rx = clamp(rx - dy * 0.35, -40, 40); vy = dx * 0.25;
  });
  const up = () => { if (dragging && moved < 4) z.classList.toggle('open'); dragging = false; };
  stage.addEventListener('pointerup', up); stage.addEventListener('pointercancel', up);
  const tick = () => {
    if (!dragging) { ry += vy + (reduceMotion ? 0 : 0.16); vy *= 0.94; }
    z.style.transform = `rotateX(${rx}deg) rotateY(${ry}deg)`;
    requestAnimationFrame(tick);
  };
  tick();
}
function paintHero() {
  const d = Art.demoZine('z01', 420, 594);
  if (window.FoldAnim) window.FoldAnim.setPages(d.pages);
  if (!$('#zFront')) return;
  const put = (id, c) => { $(id).innerHTML = `<img alt="" src="${c.toDataURL('image/jpeg', 0.88)}">`; };
  put('#zFront', d.pages[0]); put('#zP2', d.pages[1]); put('#zIn', d.pages[2]); put('#zBack', d.pages[7]);
}

/* ---------------- gallery ---------------- */
let apiOK = false;
const gallery = { published: [], samples: [] };
function composeSheet(pageImgs, paper, maxW = 1800) {
  const P = PAPERS[paper], W = maxW, H = Math.round(W * P.h / P.w), c = document.createElement('canvas');
  c.width = W; c.height = H; const x = c.getContext('2d'), pw = W / 4, ph = H / 2;
  SHEET.forEach(s => {
    const px = s.col * pw, py = s.row * ph; x.save();
    if (s.rot) { x.translate(px + pw / 2, py + ph / 2); x.rotate(Math.PI); x.translate(-(px + pw / 2), -(py + ph / 2)); }
    x.drawImage(pageImgs[s.p], px, py, pw, ph); x.restore();
  });
  return c;
}
// Real zines made with speedZine (static files in /gallery/<slug>/: p1–p8.jpg + sheet.jpg)
const FEATURED = [
  { slug: 'usa-trip', title: 'USA Trip', author: '', desc: 'Our latest trip through North America' },
  { slug: 'protest', title: 'Protest', author: '', desc: 'Justice, dignity and protection for all.' },
  { slug: 'manolos-bar', title: 'Manolo\u2019s Bar', author: '', desc: 'Party hard at Manolo\u2019s' }
];
function buildSamples() {
  gallery.samples = FEATURED.map((f, i) => ({ id: 'featured-' + f.slug, title: f.title, author: f.author, desc: f.desc, paper: 'a4', createdAt: null,
    pages: Array.from({ length: 8 }, (_, k) => `gallery/${f.slug}/p${k + 1}.jpg`), sheet: `gallery/${f.slug}/sheet.jpg`, r: [-2.5, 1.8, -1.2][i % 3] }));
}
function renderGallery() {
  const list = [...gallery.published, ...gallery.samples];
  $('#ggrid').innerHTML = list.map((z, i) => `<button class="gcard" data-g="${i}" style="--r:${z.r ?? ((i * 37) % 7 - 3)}deg" aria-label="Open ${esc(z.title)}${z.author ? ' by ' + esc(z.author) : ''}">
    <div class="cv"><img alt="" loading="lazy" src="${esc(z.pages[0])}"></div></button>`).join('');
  const b = $('#gBanner');
  if (!apiOK) { b.hidden = false; b.textContent = 'Preview mode: the gallery server isn’t connected here, so anything you publish only lives in this tab until you close it. On the live site, published zines are stored for everyone.'; }
  else b.hidden = true;
}
$('#ggrid').addEventListener('click', e => {
  const c = e.target.closest('[data-g]'); if (!c) return;
  const z = [...gallery.published, ...gallery.samples][+c.dataset.g]; openZine(z);
});
function openZine(z) {
  const P = ZR.panel(z.paper || 'a4');
  openModal(`<h3 id="mTitle">${esc(z.title)}</h3><p class="cond" style="margin:0;color:var(--mute)">${[z.author, z.desc].filter(Boolean).map(esc).join(' — ')}</p>
    <div class="row" style="margin-top:14px"><div class="seg" id="zTabs"><button class="on" data-t="book">Folded zine</button><button data-t="sheet">Full sheet</button></div></div><div class="mview" id="mview"></div>`);
  const show = (t) => {
    $$('#zTabs button').forEach(b => b.classList.toggle('on', b.dataset.t === t));
    const mv = $('#mview');
    if (t === 'book') bookViewer(mv, z.pages, P.w / P.h, clamp(innerHeight * 0.58, 260, 620));
    else mv.innerHTML = `<img class="sheet" alt="The full printed sheet of ${esc(z.title)}" src="${esc(z.sheet)}">`;
  };
  $('#zTabs').addEventListener('click', e => { const b = e.target.closest('[data-t]'); if (b) show(b.dataset.t); });
  requestAnimationFrame(() => show('book'));
}
async function loadGallery() {
  try {
    const ctl = new AbortController(); setTimeout(() => ctl.abort(), 6000);
    const r = await fetch(API, { signal: ctl.signal, headers: { accept: 'application/json' } });
    if (!r.ok) throw new Error('no api');
    const data = await r.json();
    if (!Array.isArray(data.zines)) throw new Error('bad');
    apiOK = true;
    gallery.published = data.zines.filter(z => z && Array.isArray(z.pages) && z.pages.length === 8 && typeof z.sheet === 'string')
      .map(z => ({ id: String(z.id), title: String(z.title || 'Untitled'), author: String(z.author || 'Anonymous'), desc: String(z.desc || ''), paper: PAPERS[z.paper] ? z.paper : 'a4', createdAt: z.createdAt, pages: z.pages.map(String), sheet: String(z.sheet) }));
  } catch (e) { apiOK = false; }
  renderGallery();
}

/* publish */
$('#publishBtn').addEventListener('click', () => {
  const hasImg = allLists().some(L => L.items.some(i => i.type === 'image'));
  openModal(`<h3 id="mTitle">Publish to the gallery</h3>
    <p style="margin:0 0 6px;color:var(--mute)">Until now your photos only lived in this tab. Publishing uploads a flattened copy of the 8 pages and the print sheet so anyone can see it in the gallery.</p>
    <form id="pubForm">
      <div class="lbl"><span>Title</span></div><input class="field" name="title" maxlength="60" required value="${esc(roleItem('title')?.text || '')}">
      <div class="lbl"><span>Author</span></div><input class="field" name="author" maxlength="40" required value="${esc((roleItem('author')?.text || '').replace(/^by\s+/i, ''))}">
      <div class="lbl"><span>One line about it</span></div><input class="field" name="desc" maxlength="120" value="${esc(roleItem('desc')?.text || '')}">
      <label class="tgl" style="margin-top:12px"><input type="checkbox" name="ok" required> I made this or have the rights to every image, and it can be public.</label>
      ${hasImg ? '' : '<p class="note">Heads up: this zine has no photos yet.</p>'}
      <div class="prog" hidden><i></i></div>
      <div class="row" style="margin-top:16px"><button class="btn rust" type="submit">Publish ▶▷</button><button class="btn ghost" type="button" data-n>Cancel</button></div>
    </form>`, true);
  $('[data-n]', mbox).onclick = closeModal;
  $('#pubForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target), btn = $('button[type=submit]', e.target), prog = $('.prog', e.target), bar = $('i', prog);
    btn.disabled = true; btn.textContent = 'Publishing…'; prog.hidden = false;
    try {
      await ensureFonts(); bar.style.width = '20%'; await nextFrame();
      let q = 0.82, pages, sheet, payload;
      for (let tries = 0; tries < 4; tries++) {
        pages = doc.pages.map((_, i) => ZR.pageCanvas(doc, IMGS, i, 900).toDataURL('image/jpeg', q));
        const P = PAPERS[doc.paper];
        sheet = ZR.sheetCanvas(doc, IMGS, 2400 / P.w, false).toDataURL('image/jpeg', q);
        payload = JSON.stringify({ title: fd.get('title'), author: fd.get('author'), desc: fd.get('desc'), paper: doc.paper, pages, sheet });
        if (payload.length < 3.9e6) break; q -= 0.14;
      }
      bar.style.width = '60%';
      let z;
      if (apiOK) {
        const r = await fetch(API, { method: 'POST', headers: { 'content-type': 'application/json' }, body: payload });
        const j = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(j.error || 'Upload failed');
        z = j.zine;
      } else {
        z = { id: uid(), title: fd.get('title'), author: fd.get('author'), desc: fd.get('desc'), paper: doc.paper, createdAt: new Date().toISOString(), pages, sheet };
      }
      bar.style.width = '100%';
      gallery.published.unshift(z); renderGallery(); closeModal();
      toast(apiOK ? 'Published! It’s in the gallery now.' : 'Added to this tab’s gallery (preview mode).', 3500);
      $('#gallery').scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth' });
    } catch (err) {
      btn.disabled = false; btn.textContent = 'Publish ▶▷'; prog.hidden = true;
      toast('Couldn’t publish: ' + err.message, 4500);
    }
  });
});

/* ---------------- coffee ---------------- */
const CFG = window.SPEEDZINE_CONFIG || {};
const coffeeUrl = /^https:\/\//.test(CFG.coffeeUrl || '') ? CFG.coffeeUrl : '';
$$('[data-coffee]').forEach(a => { if (coffeeUrl) a.href = coffeeUrl; else a.hidden = true; });
if (!coffeeUrl) $$('[data-coffee-band]').forEach(b => b.hidden = true);
function coffeeNudge() {
  if (!coffeeUrl) return;
  setTimeout(() => {
    const t = $('#toast'); t.innerHTML = `Zine ready to print. <a href="${esc(coffeeUrl)}" target="_blank" rel="noopener" style="color:var(--rust)">Buy me a coffee ☕</a>`;
    t.hidden = false; clearTimeout(toastT); toastT = setTimeout(hideToast, 7000);
  }, 4200);
}
$('#pdfBtn').addEventListener('click', coffeeNudge);

/* ---------------- init ---------------- */
renderAll();
initHero();
const heroFonts = Promise.race([Promise.all([document.fonts.load('40px Anton'), document.fonts.load('800 40px "Barlow Condensed"'), document.fonts.load('40px Inter')]), new Promise(r => setTimeout(r, 2500))]).catch(() => 0);
heroFonts.then(() => {
  paintHero();
  setTimeout(() => { buildSamples(); loadGallery(); }, 50);
  renderStage(); scheduleThumbs();
  // if the display fonts arrived late, repaint the procedural art once they're in
  if (!fontReady('Barlow Condensed') || !fontReady('Anton')) {
    Promise.all([document.fonts.load('800 40px "Barlow Condensed"'), document.fonts.load('40px Anton')]).then(() => {
      if (fontReady('Barlow Condensed')) { paintHero(); }
    }).catch(() => 0);
  }
});
window.SpeedZine = { get doc() { return doc; }, IMGS, addImages, setView, select, renderAll };
}
