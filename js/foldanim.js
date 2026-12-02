/* SpeedZine — hero animation: one printed sheet → fold → cut → push → flatten → zine.
   Real one-cut zine mechanics: bottom row F0..F3, top row B0..B3 (folded behind). */
(function () {
  const host = document.getElementById('fold3d');
  if (!host) return;
  const stage = document.getElementById('stage3d');
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  // [layer, column, page index]  bottom: back, front, 2, 3 · top (upside down): 7, 6, 5, 4
  const P = [['F', 0, 7], ['F', 1, 0], ['F', 2, 1], ['F', 3, 2], ['B', 0, 6], ['B', 1, 5], ['B', 2, 4], ['B', 3, 3]];
  host.innerHTML = `<div class="fscene">${P.map(([l, c, p]) => `<div class="fp ${l}"><div class="fa"></div><div class="fb"></div></div>`).join('')}<div class="fcut"></div></div><span class="fcap" aria-live="off"></span>`;
  const scene = host.querySelector('.fscene'), els = [...host.querySelectorAll('.fp')], cutEl = host.querySelector('.fcut'), cap = host.querySelector('.fcap');
  const PALETTE = ['#19a974', '#e9e4dc', '#8fb1e8', '#f2b8ea', '#dbe85a', '#8ed8b4', '#2350ff', '#202020'];
  els.forEach((e, i) => { e.querySelector('.fa').style.background = PALETTE[P[i][2]]; });

  let w = 80, h = 113;
  const size = () => { w = Math.max(40, host.clientWidth * 0.19); h = w * 1.414; host.style.setProperty('--w', w + 'px'); host.style.setProperty('--h', h + 'px'); };
  new ResizeObserver(size).observe(host); size();

  const D = Math.PI / 180, ease = t => t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
  // ping-pong: fold forward, rest on the finished zine, play it backwards, rest on the flat sheet — no cut, no fade
  const FWD = 7.6, REST_END = 1.4, REST_START = 0.7, CYCLE = REST_START + FWD + REST_END + FWD;
  const seg = (T, a, b) => ease(Math.min(1, Math.max(0, (T - a) / (b - a))));
  const CAPS = [[0, 'One sheet'], [1, 'Fold it'], [2.3, 'Cut once'], [3.3, 'Push the ends in'], [5, 'Flatten'], [6.5, 'Zine!']];

  function pose(T) {
    const fold = seg(T, 1, 2.2), cut = seg(T, 2.3, 3.1), plus = seg(T, 3.3, 4.9), flat = seg(T, 5, 6.4);
    const b = plus * 90 * D, P1x = -w * Math.cos(b);
    const out = [];
    if (flat <= 0) {
      const st = [[P1x - w, 0, 0], [P1x, 0, b], [P1x + w * Math.cos(b), w * Math.sin(b), -b], [w * Math.cos(b), 0, 0],
        [P1x - w, 0, 0], [P1x, 0, -b], [P1x + w * Math.cos(b), -w * Math.sin(b), b], [w * Math.cos(b), 0, 0]];
      st.forEach(s => out.push({ x: s[0], z: s[1], a: s[2] }));
    } else {
      const th = { A: (-180 + flat * 176) * D, C: (90 - flat * 86) * D, D: (flat * 1.5) * D, E: (-90 + flat * 88.5) * D };
      const outw = (t) => ({ x: 0, z: 0, a: t }), inw = (t) => ({ x: w * Math.cos(t), z: w * Math.sin(t), a: t + Math.PI });
      out.push(inw(th.A), outw(th.C), inw(th.C), outw(th.D), inw(th.A), outw(th.E), inw(th.E), outw(th.D));
    }
    return { out, fold, cut, plus, flat };
  }

  let camX = 0, camY = 0, dragX = 0, dragY = 0, vy = 0, dragging = false, lx = 0, ly = 0, t0 = performance.now();
  function frame(now) {
    const el = (now - t0) / 1000, t = el % CYCLE;
    let T, back = false;
    if (reduce) T = 7;
    else if (t < REST_START) T = 0;
    else if (t < REST_START + FWD) T = t - REST_START;
    else if (t < REST_START + FWD + REST_END) T = FWD;
    else { T = FWD - (t - REST_START - FWD - REST_END); back = true; }
    const { out, fold, cut, plus, flat } = pose(T);
    out.forEach((p, i) => {
      const B = P[i][0] === 'B', s = B ? -1 : 1, off = 0.7 + (B ? 0.3 : 0);
      const nx = -Math.sin(p.a) * off * s, nz = Math.cos(p.a) * off * s;
      const psi = B ? fold * 180 : 0;
      els[i].style.transform = `translate3d(${p.x + nx}px,0,${p.z + nz}px) rotateY(${-p.a / D}deg)${B ? ` rotateX(${psi}deg)` : ''} translateY(${B ? -h / 2 : h / 2}px)`;
    });
    // the cut: a red line along the folded top edge of the two middle panels
    cutEl.style.opacity = cut > 0 && plus < 0.15 ? 1 : 0;
    cutEl.style.transform = `translate3d(${-w}px,${-1.5}px,1.2px) scaleX(${cut})`;
    // keep the object centred and pick a camera per phase
    const tx = -flat * w / 2, ty = -fold * h / 2;
    const rx = -22 - plus * 26 + flat * 34, ryAuto = -24 + (T > 6.4 ? (T - 6.4) * 40 : 0) * (reduce ? 0 : 1);
    if (!dragging) { dragX += vy; vy *= 0.93; }
    camX = rx + dragY; camY = ryAuto + dragX;
    // once the sheet has become a zine, move it towards the viewer so it reads at a good size
    const zoom = 1 + seg(T, 5.4, 7.4) * 0.7;
    scene.style.transform = `scale3d(${zoom},${zoom},${zoom}) rotateX(${camX}deg) rotateY(${camY}deg) translate3d(${tx}px,${ty}px,0)`;
    host.style.opacity = reduce ? 1 : Math.min(1, el / 0.5);
    let c = CAPS[0][1]; for (const [s, txt] of CAPS) if (T >= s) c = txt;
    if (back && T > 0.4) c = 'Back to one sheet';
    if (cap.textContent !== c) cap.textContent = c;
    if (!reduce) requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);

  if (stage) {
    stage.addEventListener('pointerdown', e => { dragging = true; lx = e.clientX; ly = e.clientY; stage.setPointerCapture(e.pointerId); });
    stage.addEventListener('pointermove', e => {
      if (!dragging) return;
      const dx = e.clientX - lx, dy = e.clientY - ly; lx = e.clientX; ly = e.clientY;
      dragX += dx * 0.5; dragY = Math.max(-40, Math.min(40, dragY - dy * 0.3)); vy = dx * 0.2;
      if (reduce) requestAnimationFrame(frame);
    });
    const up = () => { dragging = false; };
    stage.addEventListener('pointerup', up); stage.addEventListener('pointercancel', up);
  }

  window.FoldAnim = {
    setPages(canvases) {
      els.forEach((e, i) => {
        const fa = e.querySelector('.fa');
        fa.style.background = `#f6f5f2 url(${canvases[P[i][2]].toDataURL('image/jpeg', 0.85)}) center/cover no-repeat`;
      });
    }
  };
})();
