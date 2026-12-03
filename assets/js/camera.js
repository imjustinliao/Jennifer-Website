/* The scroll camera (owner: camera agent).
   - Smooth scrolling with Lenis, exposed as window.JA.lenis and driven by the one rAF loop below.
   - The hero dive: the camera flies through the hero, three words, and a cloud bank.
     Writes window.JA.dive (0..1) and --dive on <html> every frame for the sky.
   - The era scene in #vince: a pinned 1934 → 1994 time-travel moment.
   - Depth: each section's .container gets a gentle scrubbed push as it passes the lens.
   Everything is scrubbed by scroll position, so it is reversible and never runs ahead of the reader.
   Reduced motion (html.reduce-motion, also toggled live by the design controls): no Lenis,
   no pinning, no scrubbed transforms. camera.css holds that calm static layout.
   Lite performance (html.perf-lite / JA.perf === 'lite' / 'ja:perf'): transform + opacity only,
   no filter blurs, no cloud tufts, no depth push on sections, a still moon surface.
   Other scripts can call JA.camera.refresh() after they change the page's layout. */
(() => {
  'use strict';

  const JA = (window.JA = window.JA || {});
  const root = document.documentElement;
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => Array.from(el.querySelectorAll(s));

  JA.dive = 0;
  let lite = JA.perf === 'lite' || root.classList.contains('perf-lite');

  /* ---------- math ---------- */
  const clamp = (v, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
  const ramp = (a, b, x) => clamp((x - a) / (b - a));
  const smooth = (a, b, x) => { const t = ramp(a, b, x); return t * t * (3 - 2 * t); };
  const easeOut = (t) => 1 - (1 - t) ** 3;
  const r2 = (n) => Math.round(n * 100) / 100;
  const r4 = (n) => Math.round(n * 10000) / 10000;
  const tf = (x, y, s) => (x === 0 && y === 0 && s === 1 ? '' : `translate3d(${r2(x)}px, ${r2(y)}px, 0) scale(${r4(s)})`);
  /* perspective: an object at depth z (0 = at rest, + toward the lens) appears scaled by 1 / (1 - z) */
  const persp = (z) => 1 / (1 - z);

  /* ---------- style writer: only touches the DOM when a value changes ----------
     Decorative layers get visibility: hidden when fully faded (nothing to paint).
     Real content ({ readable: true }) only fades, so screen readers still find it. */
  const layer = (el, extra) => (el ? Object.assign({ el, tf: null, op: null, fl: null, pe: null, readable: false }, extra) : null);
  function paint(L, transform, opacity, blur) {
    if (!L) return;
    const op = opacity <= 0.003 ? 0 : opacity >= 0.997 ? 1 : Math.round(opacity * 1000) / 1000;
    const fl = !lite && blur > 0.2 ? `blur(${r2(blur)}px)` : '';
    if (L.tf !== transform) { L.tf = transform; L.el.style.transform = transform; }
    if (L.op !== op) {
      L.op = op;
      L.el.style.opacity = String(op);
      if (!L.readable) L.el.style.visibility = op === 0 ? 'hidden' : 'visible';
    }
    if (L.fl !== fl) { L.fl = fl; L.el.style.filter = fl; }
  }
  function move(L, transform) {
    if (L && L.tf !== transform) { L.tf = transform; L.el.style.transform = transform; }
  }
  function clear(L) {
    if (!L) return;
    L.tf = L.op = L.fl = L.pe = null;
    const s = L.el.style;
    s.transform = s.opacity = s.visibility = s.filter = s.pointerEvents = s.transformOrigin = '';
  }

  /* ---------- the hero dive ---------- */
  const dive = $('[data-dive]');
  const hero = dive && $('[data-hero]', dive);
  const heroL = hero && layer($('[data-hero-content]', hero), { readable: true });
  const words = hero ? $$('[data-range]', hero).map((el) => {
    const [a, b] = el.dataset.range.split(',').map(Number);
    const [dx, dy] = (el.dataset.drift || '0,0').split(',').map(Number);
    return layer(el, { a, b, dx, dy });
  }) : [];
  const fog = hero && layer($('.dive-fog', hero));
  const halo = hero && layer($('.dive-halo', hero));
  const puffs = hero ? $$('.dive-puff', hero).map((el) => layer(el, {
    ang: (Number(el.dataset.ang) || 0) * Math.PI / 180,
    d0: Number(el.dataset.d) || 0,
    delay: Number(el.dataset.delay) || 0
  })) : [];

  /* ---------- the era scene ---------- */
  const era = $('[data-era]');
  const stage = era && $('[data-era-stage]', era);
  const clock = era && $('.era-clock', era);
  const count = era && $('[data-era-count]', era);
  const shadow = era && $('[data-era-shadow]', era);
  const surface = era && $('[data-era-surface]', era);
  const cardsBox = era && $('.era-cards', era);
  const cardA = era && layer($('[data-era-item="1934"]', era), { readable: true });
  const cardB = era && layer($('[data-era-item="1994"]', era), { readable: true });
  const track = era && $('[data-era-track]', era);
  const fillL = era && layer($('[data-era-fill]', era));
  const markerL = era && layer($('[data-era-marker]', era));
  const ends = era ? $$('.era-rail-end', era) : [];
  const eraMQ = matchMedia('(min-height: 520px)');

  /* ---------- depth push on regular sections ---------- */
  const conts = $$('main .section .container, .site-footer > .container')
    .filter((el) => !el.closest('[data-dive], [data-era]'))
    .map((el) => layer(el, { top: 0, h: 0, y0: 0, y1: 0, y2: 0, y3: 0 }));

  /* ---------- measuring (layout only: transforms never feed back in) ---------- */
  const docTop = (el) => { let t = 0; while (el) { t += el.offsetTop; el = el.offsetParent; } return t; };
  const M = { vw: 1, vh: 1, max: 1, diveTop: 0, diveLen: 1, fit: 1, eraTop: 0, eraLen: 1, eraOn: false, railW: 0 };
  let active = false;
  let needMeasure = true;
  let lastY = -1;
  let lastDive = -1;
  let lastEra = -1;
  let lastYear = 0;
  let diving = null;

  function measure() {
    needMeasure = false;
    M.vw = innerWidth;
    M.vh = innerHeight;
    M.max = Math.max(1, root.scrollHeight - M.vh);

    if (hero) {
      M.diveTop = docTop(dive);
      M.diveLen = Math.max(1, dive.offsetHeight - hero.offsetHeight);
      /* safety net for short screens: shrink the hero to fit the pinned frame */
      const cs = getComputedStyle(hero);
      const avail = hero.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom);
      const h = heroL.el.offsetHeight;
      M.fit = h > avail && avail > 0 ? Math.max(0.7, avail / h) : 1;
    }

    const eraOn = Boolean(era && stage) && eraMQ.matches;
    if (eraOn !== M.eraOn) {
      M.eraOn = eraOn;
      if (!eraOn) resetEra();
    }
    if (M.eraOn) {
      M.eraTop = docTop(era);
      M.eraLen = Math.max(1, era.offsetHeight - stage.offsetHeight);
      M.railW = track ? track.offsetWidth : 0;
      /* cards scale about a vanishing point low on the moon: 1934 flies past below the lens,
         1994 rises from behind the moon's lower edge (never over the year) */
      const vp = clock.offsetTop + clock.offsetHeight * 0.8;
      [cardA, cardB].forEach((c) => {
        if (c) c.el.style.transformOrigin = `50% ${Math.round(vp - cardsBox.offsetTop - c.el.offsetTop)}px`;
      });
    }

    conts.forEach((c) => {
      c.top = docTop(c.el);
      c.h = c.el.offsetHeight;
      /* enter: from its top touching the bottom edge until it is 42% up (or the page ends) */
      c.y0 = c.top - M.vh;
      c.y1 = Math.min(c.top - M.vh * 0.42, M.max);
      /* exit: as its bottom travels the last 38% of the screen */
      c.y2 = c.top + c.h - M.vh * 0.38;
      c.y3 = c.top + c.h;
      c.el.style.transformOrigin = `50% ${Math.round(Math.min(c.h, M.vh) / 2)}px`;
    });

    lastY = -1;
    lastDive = -1;
    lastEra = -1;
  }

  /* ---------- the dive ---------- */
  function updateDive(y) {
    const p = clamp((y - M.diveTop) / M.diveLen);
    if (p !== JA.dive) {
      JA.dive = p;
      root.style.setProperty('--dive', p.toFixed(4));
    }
    const pinned = y < M.diveTop + M.diveLen + 1;
    if (pinned !== diving) { diving = pinned; root.classList.toggle('cam-dive', pinned); }
    if (p === lastDive) return;
    lastDive = p;

    /* 1. the hero flies toward the lens and past it */
    const t = ramp(0, 0.3, p);
    const op = 1 - smooth(0.18, 0.92, t);
    paint(heroL, tf(0, -0.07 * M.vh * t ** 1.4, M.fit * (1 + 0.4 * t ** 1.5)), op, 5 * smooth(0.35, 1, t));
    const pe = op < 0.6 ? 'none' : '';
    if (heroL.pe !== pe) { heroL.pe = pe; heroL.el.style.pointerEvents = pe; }

    /* 2. the words: far and soft → sharp and centered → past the lens */
    for (const w of words) {
      const u = 2 * ramp(w.a, w.b, p) - 1;
      if (u <= -1 || u >= 1) { paint(w, w.tf || '', 0, 0); continue; }
      const z = u < 0 ? -2.4 * (-u) ** 2.2 : 0.62 * u ** 1.6;
      const s = persp(z);
      const op2 = Math.min(smooth(-0.78, -0.25, u), 1 - smooth(0.22, 0.74, u));
      const blur = z < 0 ? 7 * (-z / 2.4) ** 0.75 : 9 * (z / 0.62) ** 1.5;
      paint(w, tf(w.dx * M.vw * (s - 1), w.dy * M.vh * (s - 1), s), op2, blur);
    }

    /* 3. the cloud bank: fog blooms from the center, a ring of it opens outward, tufts stream past */
    const w = ramp(0.72, 1, p);
    paint(fog, tf(0, 0, 0.35 + 4.4 * easeOut(ramp(0, 0.62, w))), smooth(0, 0.42, w) * (1 - smooth(0.52, 0.9, w)), 0);
    const hw = ramp(0.4, 1, w);
    paint(halo, tf(0, 0, 2.6 + 6 * hw * hw), lite ? 0 : smooth(0.28, 0.5, w) * (1 - smooth(0.72, 1, w)), 0);
    if (lite) return; /* lite: the fog alone carries the cloud bank */
    const reach = Math.max(M.vw, M.vh) * 0.5;
    for (const f of puffs) {
      const k = ramp(f.delay, f.delay + 0.72, w);
      const d = (f.d0 + 1.2 * k ** 1.6) * reach;
      const vis = k <= 0 || k >= 1 ? 0 : Math.sin(Math.PI * k) ** 0.8 * 0.92;
      paint(f, vis ? tf(Math.cos(f.ang) * d, Math.sin(f.ang) * d, 0.35 + 3.2 * k ** 1.5) : (f.tf || ''), vis, 0);
    }
  }

  function resetDive() {
    [heroL, ...words, fog, halo, ...puffs].forEach(clear);
    JA.dive = 0;
    root.style.setProperty('--dive', '0');
    root.classList.remove('cam-dive');
    diving = null;
    lastDive = -1;
  }

  /* ---------- the era ---------- */
  /* The moon's dark side at this phase (0 new, .25 first quarter, .5 full, .75 last quarter).
     The terminator is a half-ellipse; the shape then runs well past the limb on the dark side,
     and the SVG clips it to the disc, so a soft (blurred) terminator never smudges the limb. */
  const MOON_START = 0.36; /* a waxing gibbous: mostly lit, so the surface reads */
  const MOON_CYCLES = 4;
  function shadowPath(phase, r) {
    const c = Math.cos(phase * 2 * Math.PI); /* 1 new → -1 full */
    const side = phase < 0.5 ? 1 : -1; /* waxing: lit on the right, dark on the left */
    const rx = r2(Math.abs(c) * r);
    const sweep = side * c > 0 ? 1 : 0; /* bulge toward +x or -x */
    const far = r2(-side * (r + 8));
    return `M0 ${-r}A${rx} ${r} 0 0 ${sweep} 0 ${r}L${far} ${r + 8}L${far} ${-r - 8}Z`;
  }
  function setMoon(t) {
    if (shadow) shadow.setAttribute('d', shadowPath((MOON_START + MOON_CYCLES * t) % 1, 30));
    /* the surface turns slowly as the decades pass (held still in lite) */
    if (surface) surface.setAttribute('transform', `rotate(${lite ? 0 : r2(-12 + 24 * t)})`);
  }

  function updateEra(y) {
    const q = clamp((y - M.eraTop) / M.eraLen);
    if (q === lastEra) return;
    lastEra = q;

    /* time: the year, the moon and the rail share one eased clock */
    const t = smooth(0.14, 0.8, q);
    const year = Math.round(1934 + 60 * t);
    if (year !== lastYear) { lastYear = year; count.textContent = year; }
    setMoon(t);
    move(fillL, `scaleX(${r4(t)})`);
    move(markerL, `translate3d(${r2(t * M.railW)}px, 0, 0)`);
    if (ends[0]) ends[0].classList.toggle('is-here', t < 0.02);
    if (ends[1]) ends[1].classList.toggle('is-here', t > 0.98);

    /* 1934 flies past the lens */
    const o = ramp(0.12, 0.44, q);
    paint(cardA, tf(0, 0, persp(0.56 * o ** 1.5)), 1 - smooth(0.1, 0.78, o), 5 * smooth(0.25, 1, o));
    /* 1994 rises from behind the moon: a short soft start, sharp well before it settles */
    const i = ramp(0.5, 0.84, q);
    paint(cardB, tf(0, 0, persp(-1 * (1 - i) ** 1.6)), smooth(0.1, 0.6, i), 3 * (1 - smooth(0.08, 0.42, i)));
  }

  function resetEra() {
    [cardA, cardB, fillL, markerL].forEach(clear);
    ends.forEach((e) => e.classList.remove('is-here'));
    if (count) count.textContent = '1934';
    setMoon(0);
    lastEra = -1;
    lastYear = 0;
  }

  /* ---------- depth ---------- */
  function updateDepth(y) {
    for (const c of conts) {
      const e = c.y1 > c.y0 ? easeOut(ramp(c.y0, c.y1, y)) : 1;
      const x = c.y3 > c.y2 ? ramp(c.y2, c.y3, y) : 0;
      move(c, e >= 1 && x <= 0 ? '' : tf(0, (1 - e) * 30 - x * x * 26, 0.97 + 0.03 * e));
    }
  }

  /* ---------- Lenis ---------- */
  let lenis = null;
  function startLenis() {
    if (lenis || typeof window.Lenis !== 'function') return;
    try {
      lenis = new window.Lenis({
        lerp: 0.09,
        smoothWheel: true,
        syncTouch: false,
        prevent: (node) => Boolean(node.classList && node.classList.contains('dc-panel'))
      });
    } catch (err) {
      lenis = null;
      return;
    }
    JA.lenis = lenis;
    if (root.classList.contains('is-locked')) lenis.stop();
  }
  function stopLenis() {
    if (!lenis) return;
    lenis.destroy();
    lenis = null;
    JA.lenis = null;
  }

  /* ---------- the one loop ---------- */
  let raf = 0;
  function frame(time) {
    raf = requestAnimationFrame(frame);
    if (lenis) lenis.raf(time);
    step();
  }
  function step() {
    if (needMeasure) measure();
    const y = Math.max(0, window.scrollY);
    if (y === lastY) return;
    lastY = y;
    if (hero) updateDive(y);
    if (M.eraOn) updateEra(y);
    if (conts.length && !lite) updateDepth(y);
  }

  function setMode() {
    const on = !root.classList.contains('reduce-motion');
    if (on === active) { needMeasure = true; return; }
    active = on;
    if (on) {
      startLenis();
      needMeasure = true;
      if (!raf) raf = requestAnimationFrame(frame);
    } else {
      stopLenis();
      cancelAnimationFrame(raf);
      raf = 0;
      resetDive();
      resetEra();
      M.eraOn = false;
      conts.forEach(clear);
    }
  }

  const remeasure = () => { needMeasure = true; };
  addEventListener('resize', remeasure);
  addEventListener('load', remeasure);
  addEventListener('ja:design', setMode);
  eraMQ.addEventListener('change', remeasure);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(remeasure);
  if ('ResizeObserver' in window) new ResizeObserver(remeasure).observe(document.body);

  /* keyboard focus landing in a faded hero (Tab, or back-tab from the books) brings the hero back */
  if (heroL) heroL.el.addEventListener('focusin', () => {
    if (!active || JA.dive < 0.02) return;
    if (lenis) lenis.scrollTo(M.diveTop, { immediate: true, force: true });
    else window.scrollTo(0, M.diveTop);
  });

  /* performance tier: lite drops blurs, tufts and the section push; re-apply everything once */
  function syncPerf() {
    const next = JA.perf === 'lite' || root.classList.contains('perf-lite');
    if (next === lite) return;
    lite = next;
    if (lite) [...conts, ...puffs].forEach(clear);
    setMoon(M.eraOn ? smooth(0.14, 0.8, Math.max(0, lastEra)) : 0);
    needMeasure = true;
  }
  addEventListener('ja:perf', syncPerf);

  addEventListener('ja:scroll-lock', (e) => {
    if (!lenis) return;
    if (e.detail && e.detail.locked) lenis.stop();
    else lenis.start();
  });

  /* refresh(): re-measure on the next frame (call after changing layout). sync(): re-measure and apply now. */
  JA.camera = { refresh: remeasure, sync: () => { if (active) { needMeasure = true; step(); } } };
  setMoon(0);
  setMode();
})();
