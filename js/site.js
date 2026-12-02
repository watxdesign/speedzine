/* SpeedZine — scroll-revealed statement (words light up as you scroll). Works on one element or on its <p> children. */
{
  const el = document.getElementById('reveal');
  if (el) {
    const KEY = { minds: 'red', rebel: 'pink', rules: 'lime', sheet: 'red', fold: 'blue', world: 'mint', creative: 'lime' };
    const paras = el.querySelectorAll('p').length ? [...el.querySelectorAll('p')] : [el];
    const esc = (s) => s.replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
    const word = (w) => {
      const k = Object.keys(KEY).find(key => w.toLowerCase().replace(/[^a-z]/g, '').startsWith(key));
      return `<span class="w${k ? ' k' : ''}"${k ? ` style="--c:var(--${KEY[k]})"` : ''}>${esc(w)}</span>`;
    };
    // plain text is lit word by word; a <span class="kp"> phrase is lit and underlined as one piece
    paras.forEach(p => {
      const out = [];
      p.childNodes.forEach(n => {
        if (n.nodeType === 3) {
          const ws = n.textContent.split(/\s+/).filter(Boolean);
          if (ws.length && out.length && !/^\s/.test(n.textContent)) out[out.length - 1] += word(ws.shift());
          ws.forEach(w => out.push(word(w)));
        } else if (n.classList && n.classList.contains('kp')) {
          const html = `<span class="w k kp" style="--c:var(--${n.dataset.c || 'lime'})">${esc(n.textContent.trim().replace(/\s+/g, ' '))}</span>`;
          const prev = n.previousSibling;
          if (out.length && prev && prev.nodeType === 3 && !/\s$/.test(prev.textContent)) out[out.length - 1] += html; else out.push(html);
        }
      });
      p.innerHTML = out.join(' ');
    });
    const spans = [...el.querySelectorAll('.w')];
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const upd = () => {
      const r = el.getBoundingClientRect(), vh = innerHeight;
      const p = reduce ? 1 : Math.min(1, Math.max(0, (vh * 0.85 - r.top) / (r.height + vh * 0.3)));
      const n = Math.round(p * spans.length);
      spans.forEach((s, i) => s.classList.toggle('on', i < n));
    };
    addEventListener('scroll', upd, { passive: true }); addEventListener('resize', upd); upd();
  }
}

/* light / dark switch — stored on data-sz so the host page can't override it */
{
  const btn = document.getElementById('themeBtn'), root = document.documentElement;
  const sys = matchMedia('(prefers-color-scheme: dark)');
  const isDark = () => {
    if (root.dataset.sz) return root.dataset.sz === 'dark';
    if (root.dataset.theme === 'dark' || root.dataset.theme === 'light') return root.dataset.theme === 'dark';
    return sys.matches;
  };
  const sync = () => { const d = isDark(); btn.setAttribute('aria-checked', String(d)); btn.title = d ? 'Switch to light mode' : 'Switch to dark mode'; };
  btn.addEventListener('click', () => {
    const next = isDark() ? 'light' : 'dark';
    root.dataset.sz = next; root.style.colorScheme = next;
    try { localStorage.setItem('sz-theme', next); } catch (e) { /* storage blocked */ }
    sync();
  });
  sys.addEventListener?.('change', sync);
  new MutationObserver(sync).observe(root, { attributes: true, attributeFilter: ['data-theme', 'data-sz'] });
  sync();
}

/* hero stickers: drag them anywhere inside the hero */
{
  const box = document.getElementById('stickers');
  if (box) {
    let z = 5;
    box.querySelectorAll('.stk').forEach(el => {
      el.addEventListener('pointerdown', e => {
        if (e.button > 0) return;
        e.preventDefault(); e.stopPropagation();
        const b = box.getBoundingClientRect();
        const ox = e.clientX - b.left - el.offsetLeft, oy = e.clientY - b.top - el.offsetTop;
        const w = el.offsetWidth, h = el.offsetHeight;
        el.style.zIndex = ++z; el.classList.add('drag');
        try { el.setPointerCapture(e.pointerId); } catch (er) { /* capture unsupported */ }
        el.style.right = 'auto'; el.style.bottom = 'auto';
        const move = (ev) => {
          const x = Math.min(Math.max(ev.clientX - b.left - ox, -w * 0.3), b.width - w * 0.7);
          const y = Math.min(Math.max(ev.clientY - b.top - oy, -h * 0.3), b.height - h * 0.7);
          el.style.left = (x / b.width * 100) + '%'; el.style.top = (y / b.height * 100) + '%';
        };
        move(e);
        const up = () => {
          el.classList.remove('drag');
          el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', up); el.removeEventListener('pointercancel', up);
        };
        el.addEventListener('pointermove', move); el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
      });
    });
  }
}
