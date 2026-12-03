/* magic.js: owned by the magic agent.
   The magic layer:
     · reveals    .reveal elements "materialize" on scroll; [data-split] text arrives word by word
     · living     [data-wobble] letters bob forever; section titles get a sparkle glint and a foil sheen
     · boil       hand-drawn line art redraws every few frames (SVG filters injected here, stepped in CSS)
     · trail      tiny sparkles shed behind the native cursor (fine pointers; the cursor itself is untouched)
     · portrait   arch window opening + parallax
     · contents   smooth open/close fallback for browsers without ::details-content
     · textures   a light leak that catches as you scroll (grain flicker + watercolor paper are CSS)
   Lite mode (html.perf-lite, 'ja:perf'): no boil, foil, trail or leak, and fewer blurs.
   Every hidden state in magic.css hangs off a class added here, and any failure reveals everything. */
(() => {
  'use strict';

  const JA = window.JA || {};
  const root = document.documentElement;
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => Array.from(el.querySelectorAll(s));
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const rand = (a, b) => a + Math.random() * (b - a);
  const reduce = () => root.classList.contains('reduce-motion');
  const finePointer = JA.finePointer || matchMedia('(hover: hover) and (pointer: fine)');
  const introOn = () => root.classList.contains('intro-on');
  /* perf contract (main.js): html.perf-lite / JA.perf === 'lite' / window 'ja:perf' */
  const lite = () => JA.perf === 'lite' || root.classList.contains('perf-lite');
  const SVGNS = 'http://www.w3.org/2000/svg';

  const safe = (name, fn) => {
    try { return fn(); } catch (err) { console.error(`[magic] ${name}:`, err); return null; }
  };
  const revealAll = () => $$('.reveal').forEach((el) => el.classList.add('is-in'));

  /* ---------- one rAF loop shared by cursor, trail, magnets, scroll effects ---------- */
  const tasks = new Set();
  let raf = 0;
  let lastFrame = 0;
  function tick(t) {
    const dt = Math.min(64, t - lastFrame || 16.7);
    lastFrame = t;
    let again = false;
    tasks.forEach((fn) => { if (fn(dt, t)) again = true; });
    raf = again ? requestAnimationFrame(tick) : 0;
  }
  const wake = () => { if (!raf) { lastFrame = performance.now(); raf = requestAnimationFrame(tick); } };
  /* frame-rate independent smoothing factor */
  const ease = (k, dt) => 1 - Math.pow(1 - k, dt / 16.67);


  /* ======================================================================
     Text: split into words ([data-split]) or living letters ([data-wobble])
     A visually hidden copy keeps the real text for screen readers.
     ====================================================================== */
  const GAP = /([ \t\n\r\f]+)/;
  const isGap = (s) => /^[ \t\n\r\f]+$/.test(s);
  const STEP = { title: 0.075, text: 0.032, letter: 0.03 };

  function wrapForSplit(el, cls) {
    const sr = document.createElement('span');
    sr.className = 'sr-only';
    const visual = document.createElement('span');
    visual.className = cls;
    visual.setAttribute('aria-hidden', 'true');
    Array.from(el.childNodes).forEach((n) => { sr.append(n.cloneNode(true)); visual.append(n); });
    el.append(sr, visual);
    return visual;
  }
  function textNodes(node) {
    const walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT);
    const out = [];
    while (walker.nextNode()) out.push(walker.currentNode);
    return out;
  }
  /* split every text node (inline markup like <em> stays intact around the pieces) */
  function splitText(visual, makePiece) {
    textNodes(visual).forEach((t) => {
      const frag = document.createDocumentFragment();
      t.nodeValue.split(GAP).forEach((part) => {
        if (!part) return;
        frag.append(isGap(part) ? document.createTextNode(' ') : makePiece(part));
      });
      t.replaceWith(frag);
    });
  }

  function addGlint(host, offset) {
    if (!host) return;
    const svg = document.createElementNS(SVGNS, 'svg');
    svg.setAttribute('class', 'title-glint');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('focusable', 'false');
    const use = document.createElementNS(SVGNS, 'use');
    use.setAttribute('href', '#i-sparkle');
    svg.append(use);
    svg.style.setProperty('--gi', `${offset.toFixed(2)}s`);
    host.append(svg);
  }

  function prepareText() {
    $$('[data-split]').forEach((el) => {
      if (el.dataset.magic || el.querySelector('a, button, input, select, textarea')) return;
      el.dataset.magic = 'split';
      const title = el.matches('.section-title, h1, h2, h3');
      const step = title ? STEP.title : STEP.text;
      const words = [];
      splitText(wrapForSplit(el, 'split'), (part) => {
        const w = document.createElement('span');
        w.className = 'w';
        w.textContent = part;
        w.style.setProperty('--wi', words.length);
        words.push(w);
        return w;
      });
      el.style.setProperty('--ws', `${Math.round(step * 1000)}ms`);
      el._span = Math.min(words.length * step, 1);
      if (title) addGlint(words[words.length - 1], words.length * step + 0.3);
      if (!el.closest('.reveal')) el.classList.add('reveal');
    });

    $$('[data-wobble]').forEach((el) => {
      if (el.dataset.magic || el.querySelector('a, button, input, select, textarea')) return;
      el.dataset.magic = 'wobble';
      let i = 0;
      let lastWord = null;
      splitText(wrapForSplit(el, 'wob'), (part) => {
        const word = document.createElement('span');
        word.className = 'wob-w';
        Array.from(part).forEach((ch) => {
          const l = document.createElement('span');
          l.className = 'wob-l';
          /* the glyph sits in its own span: the outer one wobbles (compositor), the inner one
             can carry the line-boil filter without being re-filtered on every wobble frame */
          const g = document.createElement('span');
          g.className = 'wob-g';
          g.textContent = ch;
          g.style.setProperty('--bo', `${(-(i % 3) * 0.12).toFixed(2)}s`);
          l.append(g);
          /* each letter gets its own tempo and phase, so the line breathes like handwriting */
          l.style.setProperty('--li', i);
          l.style.setProperty('--wd', `${(4.6 + ((i * 7) % 11) * 0.17).toFixed(2)}s`);
          l.style.setProperty('--wo', `${(-(i * 0.37 + ((i * 3) % 5) * 0.21)).toFixed(2)}s`);
          word.append(l);
          i += 1;
        });
        lastWord = word;
        return word;
      });
      el.classList.add('wob-root');
      el.style.setProperty('--ls', `${Math.round(STEP.letter * 1000)}ms`);
      el._span = Math.min(i * STEP.letter, 1.1);
      if (el.matches('.section-title')) addGlint(lastWord, 0.6);
    });
  }

  /* a "text unit" animates its own words/letters (the ink-write signature has its own write-in) */
  const isUnit = (el) => el.dataset.magic === 'split' || (el.dataset.magic === 'wobble' && !el.closest('.ink-write'));

  /* ======================================================================
     Reveals
     ====================================================================== */
  const STAGGER = '.toc, .facts';

  function staggerKids(list, start) {
    let acc = start;
    Array.from(list.children).forEach((c) => {
      c.classList.add('rv-item');
      c.style.setProperty('--beat', `${acc.toFixed(3)}s`);
      acc += 0.07;
    });
    return acc + 0.05;
  }

  /* decide how each .reveal animates: as a block, as text, or as a group of children */
  function prepRoot(r) {
    if (r.matches('[data-portrait]')) { r.classList.add('rv-portrait'); r._span = 0.4; return; }
    if (isUnit(r)) { r.classList.add('rv-unit'); return; }
    if (r.matches(STAGGER)) { r.classList.add('rv-group'); r._span = staggerKids(r, 0); return; }

    const hasUnits = $$('[data-magic]', r).some(isUnit);
    if (!hasUnits && !$(STAGGER, r)) { r._span = 0.12; return; }

    r.classList.add('rv-group');
    let acc = 0;
    Array.from(r.children).forEach((k) => {
      k.style.setProperty('--beat', `${acc.toFixed(3)}s`);
      const units = [k, ...$$('[data-magic]', k)].filter(isUnit);
      if (units.length) {
        units.forEach((u) => u.classList.add('rv-unit'));
        acc += 0.1 + units.reduce((s, u) => s + (u._span || 0), 0) * 0.55;
      } else if (k.matches(STAGGER)) {
        acc = staggerKids(k, acc);
      } else {
        k.classList.add('rv-item');
        acc += 0.1;
      }
    });
    r._span = acc;
  }

  function initReveals() {
    const roots = $$('.reveal');
    roots.forEach((r) => safe('prep', () => prepRoot(r)));

    if (!('IntersectionObserver' in window)) { revealAll(); return; }

    const byDocOrder = (a, b) => (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1);
    let held = [];
    function show(list) {
      if (introOn()) { held.push(...list); return; }
      list.sort(byDocOrder);
      let acc = 0;
      list.forEach((el) => {
        el.style.setProperty('--rd', `${acc.toFixed(3)}s`);
        el.classList.add('is-in');
        acc = Math.min(acc + 0.09 + (el._span || 0) * 0.45, 1.4);
      });
    }

    const io = new IntersectionObserver((entries) => {
      const batch = [];
      entries.forEach((e) => {
        if (e.isIntersecting) { io.unobserve(e.target); batch.push(e.target); }
        else if (e.boundingClientRect.bottom <= 0) {
          /* already scrolled past (restored scroll, anchor jump): just show it */
          io.unobserve(e.target);
          e.target.classList.add('is-in');
        }
      });
      if (batch.length) show(batch);
    }, { rootMargin: '0px 0px -8% 0px', threshold: 0 });
    roots.forEach((r) => io.observe(r));

    /* safety net: anything on or above screen that's still hidden gets shown */
    const sweep = () => {
      if (introOn()) return;
      const late = [];
      $$('.reveal:not(.is-in)').forEach((el) => {
        const r = el.getBoundingClientRect();
        if (r.top >= innerHeight) return;
        io.unobserve(el);
        if (r.bottom <= 0) el.classList.add('is-in'); /* above the fold: no stagger needed */
        else late.push(el);
      });
      if (late.length) show(late);
    };
    let sweepTimer = 0;
    addEventListener('scroll', () => { clearTimeout(sweepTimer); sweepTimer = setTimeout(sweep, 280); }, { passive: true });
    addEventListener('ja:intro-done', () => {
      if (held.length) { const list = held; held = []; show(list); }
      setTimeout(sweep, 1200);
    });
    addEventListener('load', () => setTimeout(sweep, 800));
    setTimeout(sweep, 3500);
  }

  /* ======================================================================
     Living text: run the wobble only while it's on screen; glint titles once seen
     ====================================================================== */
  const live = { portrait: false };
  let liveIO = null;
  function initLive() {
    if (!('IntersectionObserver' in window)) {
      $$('.wob-root').forEach((el) => el.classList.add('is-live', 'is-seen'));
      return;
    }
    liveIO = new IntersectionObserver((entries) => {
      entries.forEach((e) => {
        if (e.target.matches('[data-portrait]')) { live.portrait = e.isIntersecting; scrollFx.dirty = true; wake(); return; }
        e.target.classList.toggle('is-live', e.isIntersecting);
      });
    }, { rootMargin: '12% 0px 12% 0px' });
    $$('.wob-root').forEach((el) => liveIO.observe(el));
    const portrait = $('[data-portrait]');
    if (portrait) liveIO.observe(portrait);

    const seenIO = new IntersectionObserver((entries) => {
      entries.forEach((e) => {
        if (!e.isIntersecting) return;
        e.target.classList.add('is-seen');
        seenIO.unobserve(e.target);
      });
    }, { rootMargin: '0px 0px -12% 0px' });
    $$('.wob-root').forEach((el) => seenIO.observe(el));
  }

  /* ======================================================================
     Scroll effects: portrait parallax + a light leak that catches as you scroll
     ====================================================================== */
  const scrollFx = { dirty: true };
  function initScrollFx() {
    const portrait = $('[data-portrait]');
    const outline = portrait && $('.arch-outline', portrait);
    const pic = portrait && $('.arch picture', portrait);

    const leak = document.createElement('div');
    leak.className = 'magic-leak';
    leak.setAttribute('aria-hidden', 'true');
    leak.innerHTML = '<i class="lk-a"></i><i class="lk-b"></i>';
    document.body.append(leak);
    const [leakA, leakB] = leak.children;

    let lastY = scrollY;
    let lastT = performance.now();
    let target = 0;
    let energy = 0;

    addEventListener('scroll', () => {
      const now = performance.now();
      const v = Math.abs(scrollY - lastY) / Math.max(8, now - lastT); /* px per ms */
      lastY = scrollY;
      lastT = now;
      target = Math.min(1, Math.max(target, v / 2.6));
      scrollFx.dirty = true;
      wake();
    }, { passive: true });
    addEventListener('resize', () => { scrollFx.dirty = true; wake(); }, { passive: true });

    function resetFx() {
      energy = 0; target = 0;
      leakA.style.opacity = leakB.style.opacity = '';
      if (outline) outline.style.transform = '';
      if (pic) pic.style.transform = '';
    }

    tasks.add((dt) => {
      if (reduce()) { if (scrollFx.dirty) { scrollFx.dirty = false; resetFx(); } return false; }

      /* light leak: swells with scroll speed, fades at rest (off in lite mode) */
      if (lite()) target = 0;
      target *= Math.pow(0.9, dt / 16.67);
      energy += (target - energy) * ease(0.07, dt);
      const glowing = energy > 0.003 || target > 0.003;
      if (!glowing) energy = 0;
      leakA.style.opacity = (energy * 0.6).toFixed(3);
      leakB.style.opacity = (energy * 0.5).toFixed(3);

      if (scrollFx.dirty) {
        scrollFx.dirty = false;
        const max = Math.max(1, root.scrollHeight - innerHeight);
        const p = clamp(scrollY / max, 0, 1);
        leakA.style.transform = `translate3d(0, ${(p * innerHeight * 0.55).toFixed(1)}px, 0)`;
        leakB.style.transform = `translate3d(0, ${(-p * innerHeight * 0.4).toFixed(1)}px, 0)`;

        if (live.portrait && outline && pic) {
          const r = portrait.getBoundingClientRect();
          const q = clamp((innerHeight - r.top) / (innerHeight + r.height), 0, 1) - 0.5;
          outline.style.transform = `translate3d(0, ${(q * -34).toFixed(2)}px, 0)`;
          pic.style.transform = `translate3d(0, ${(q * 16).toFixed(2)}px, 0)`;
        }
      }
      return glowing;
    });
    wake();
    addEventListener('ja:design', () => { scrollFx.dirty = true; wake(); });
    addEventListener('ja:perf', () => { scrollFx.dirty = true; wake(); });
  }

  /* ======================================================================
     Sparkle trail: a few tiny 4-point stars shed exactly where the native cursor moves.
     No ring, no lag, no hidden cursor. Fine pointers only; off in lite and reduced motion.
     ====================================================================== */
  function initTrail() {
    const TEXT = 'input:not([type="checkbox"]):not([type="radio"]):not([type="range"]):not([type="submit"]):not([type="button"]):not([type="reset"]):not([type="color"]):not([type="file"]), textarea, [contenteditable=""], [contenteditable="true"]';
    const SPACING = 26;
    const MAX_PARTS = 36;
    let canvas = null;
    let ctx = null;
    let DPR = 1;
    let enabled = false;
    let dialogOpen = false;
    let overText = false;
    let dirty = false;
    let last = null;
    let palette = [];
    const parts = [];

    const should = () => finePointer.matches && !reduce() && !lite() && root.dataset.trail !== 'off' && !dialogOpen;

    function readPalette() {
      const cs = getComputedStyle(root);
      const v = (name, fb) => cs.getPropertyValue(name).trim() || fb;
      palette = [v('--rosewood-2', '#B4606C'), v('--mauve', '#A894B6'), v('--rose', '#D8ADAA'), '#FFF6F2'];
    }
    function resize() {
      if (!canvas) return;
      DPR = Math.min(2, window.devicePixelRatio || 1);
      canvas.width = Math.round(innerWidth * DPR);
      canvas.height = Math.round(innerHeight * DPR);
      dirty = true;
    }
    function build() {
      canvas = document.createElement('canvas');
      canvas.className = 'magic-trail';
      canvas.setAttribute('aria-hidden', 'true');
      document.body.append(canvas);
      ctx = canvas.getContext('2d');
      readPalette();
      resize();
    }
    function clear() {
      if (!ctx) return;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
    }

    function sparkle(x, y, r, rot) {
      const k = r * 0.2;
      const c = Math.cos(rot) * DPR;
      const s = Math.sin(rot) * DPR;
      ctx.setTransform(c, s, -s, c, x * DPR, y * DPR);
      ctx.beginPath();
      ctx.moveTo(0, -r);
      ctx.quadraticCurveTo(k, -k, r, 0);
      ctx.quadraticCurveTo(k, k, 0, r);
      ctx.quadraticCurveTo(-k, k, -r, 0);
      ctx.quadraticCurveTo(-k, -k, 0, -r);
      ctx.fill();
    }

    function step(dt) {
      if (!parts.length) {
        if (dirty) { clear(); dirty = false; }
        return false;
      }
      clear();
      const sec = dt / 1000;
      for (let i = parts.length - 1; i >= 0; i -= 1) {
        const p = parts[i];
        p.age += dt;
        if (p.age >= p.life) { parts.splice(i, 1); continue; }
        p.vy += 26 * sec; /* glitter settles downward */
        p.x += p.vx * sec;
        p.y += p.vy * sec;
        p.rot += p.vr * sec;
        const t = p.age / p.life;
        const fade = t < 0.12 ? t / 0.12 : 1 - (t - 0.12) / 0.88;
        ctx.globalAlpha = Math.max(0, fade) * 0.7;
        ctx.fillStyle = p.c;
        sparkle(p.x, p.y, p.r * (1 - t * 0.5), p.rot);
      }
      ctx.globalAlpha = 1;
      dirty = true;
      return true;
    }

    function sync() {
      const want = should();
      if (want === enabled) return;
      enabled = want;
      if (want) {
        if (!canvas) build();
        root.classList.add('trail-on');
        tasks.add(step);
      } else {
        root.classList.remove('trail-on');
        tasks.delete(step);
        parts.length = 0;
        last = null;
        clear();
      }
    }

    addEventListener('pointermove', (e) => {
      if (!enabled || e.pointerType !== 'mouse' || overText) return;
      /* sparkles only land on the path the pointer has already covered: never ahead, never chasing it */
      const x = e.clientX;
      const y = e.clientY;
      if (!last) { last = { x, y }; return; }
      const dx = x - last.x;
      const dy = y - last.y;
      const d = Math.hypot(dx, dy);
      if (d < SPACING) return;
      const n = Math.min(3, Math.floor(d / SPACING));
      for (let i = 1; i <= n; i += 1) {
        if (Math.random() > 0.7) continue;
        if (parts.length >= MAX_PARTS) parts.shift();
        parts.push({
          x: last.x + (dx * i) / n + rand(-3, 3),
          y: last.y + (dy * i) / n + rand(-3, 3),
          vx: rand(-10, 10),
          vy: rand(-6, 12),
          age: 0,
          life: rand(420, 720),
          r: rand(1.6, 3.8),
          rot: rand(-0.3, 0.3),
          vr: rand(-1.2, 1.2),
          c: palette[(Math.random() * palette.length) | 0]
        });
      }
      last.x = x;
      last.y = y;
      wake();
    }, { passive: true });

    document.addEventListener('pointerover', (e) => {
      if (e.pointerType !== 'mouse') return;
      overText = e.target instanceof Element && !!e.target.closest(TEXT);
    });
    root.addEventListener('mouseleave', () => { last = null; });
    addEventListener('resize', resize, { passive: true });
    /* the book dialog lives in the top layer, above the trail canvas */
    addEventListener('ja:book-open', () => { dialogOpen = true; sync(); });
    addEventListener('ja:book-close', () => { dialogOpen = false; sync(); });
    addEventListener('ja:design', () => { if (canvas) readPalette(); sync(); });
    addEventListener('ja:perf', sync);
    if (finePointer.addEventListener) finePointer.addEventListener('change', sync);
    sync();
  }

  /* ======================================================================
     Line boil: hand-drawn lines redraw every few frames, like 2D animation.
     Three displacement filters with different seeds; magic.css steps through them at ~8fps.
     ====================================================================== */
  function initBoil() {
    const svg = document.createElementNS(SVGNS, 'svg');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('focusable', 'false');
    svg.setAttribute('width', '0');
    svg.setAttribute('height', '0');
    svg.style.cssText = 'position:absolute;width:0;height:0;overflow:hidden;pointer-events:none';
    svg.innerHTML = [3, 17, 41].map((seed, i) => `
      <filter id="boil-${'abc'[i]}" x="-40%" y="-40%" width="180%" height="180%" color-interpolation-filters="sRGB">
        <feTurbulence type="fractalNoise" baseFrequency="0.035" numOctaves="2" seed="${seed}" result="n"/>
        <feDisplacementMap in="SourceGraphic" in2="n" scale="2.6" xChannelSelector="R" yChannelSelector="G"/>
      </filter>`).join('');
    document.body.prepend(svg);
    /* CSS only references the filters once they exist (html.boil-on), and never in lite mode */
    const sync = () => root.classList.toggle('boil-on', !lite());
    sync();
    addEventListener('ja:perf', sync);
  }

  /* ======================================================================
     Foil: a slow pearlescent highlight that sweeps across the handwritten section titles.
     Each word/letter clips its own background to its text, so they share one band by
     knowing where they sit inside the title (--fx) and how wide the title's text is (--fw).
     ====================================================================== */
  function initFoil() {
    const heads = $$('.section-title').filter((h) => h.querySelector('.w, .wob-g'));
    if (!heads.length) return;
    const absX = (el) => { let x = 0; while (el) { x += el.offsetLeft; el = el.offsetParent; } return x; };
    function measure(h) {
      const leaves = $$('.w, .wob-g', h);
      const xs = leaves.map(absX);
      let min = Infinity;
      let max = -Infinity;
      leaves.forEach((l, i) => { min = Math.min(min, xs[i]); max = Math.max(max, xs[i] + l.offsetWidth); });
      if (!Number.isFinite(min)) return;
      h.style.setProperty('--fw', `${Math.round(max - min)}px`);
      leaves.forEach((l, i) => l.style.setProperty('--fx', `${Math.round(xs[i] - min)}px`));
    }
    const all = () => heads.forEach((h) => safe('foil', () => measure(h)));
    heads.forEach((h, i) => {
      h.classList.add('foil');
      h.style.setProperty('--foil-delay', `${(1.4 + i * 2.9).toFixed(1)}s`);
      if (liveIO) liveIO.observe(h); else h.classList.add('is-live');
    });
    all();
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(all);
    addEventListener('load', all);
    let timer = 0;
    addEventListener('resize', () => { clearTimeout(timer); timer = setTimeout(all, 180); }, { passive: true });
    addEventListener('ja:design', () => { clearTimeout(timer); timer = setTimeout(all, 80); });
  }

  /* ======================================================================
     Contents list: JS height animation where ::details-content can't animate
     ====================================================================== */
  function tocFallback(force) {
    const native = window.CSS && CSS.supports('selector(::details-content)') && CSS.supports('interpolate-size: allow-keywords');
    if (native && !force) return;
    const EASE = 'cubic-bezier(.22, 1, .36, 1)';
    $$('.toc details').forEach((d) => {
      const summary = $('summary', d);
      if (!summary || d.dataset.magicToc) return;
      d.dataset.magicToc = '1';
      let anim = null;
      let closing = false;
      const run = (from, to, done) => {
        if (anim) anim.cancel();
        d.style.overflow = 'hidden';
        anim = d.animate({ height: [`${from}px`, `${to}px`] }, { duration: 560, easing: EASE });
        anim.onfinish = () => { anim = null; d.style.overflow = ''; if (done) done(); };
        anim.oncancel = () => { d.style.overflow = ''; };
      };
      summary.addEventListener('click', (e) => {
        if (reduce() || !d.animate) return;
        e.preventDefault();
        const from = d.offsetHeight;
        if (d.open && !closing) {
          closing = true;
          run(from, summary.offsetHeight, () => { closing = false; d.open = false; });
        } else {
          closing = false;
          d.open = true;
          if (anim) anim.cancel();
          const to = d.offsetHeight;
          run(from, to);
        }
      });
    });
  }

  /* ======================================================================
     Boot
     ====================================================================== */
  try {
    /* If we arrive late, the CSS failsafe may already be showing content: keep it shown. */
    if (performance.now() > 2900) revealAll();
    safe('text', prepareText);
    initReveals();
  } catch (err) {
    console.error('[magic] boot:', err);
    revealAll();
  }
  root.classList.add('magic-on');

  safe('live', initLive);
  safe('scroll', initScrollFx);
  safe('boil', initBoil);
  safe('foil', initFoil);
  safe('trail', initTrail);
  safe('contents', () => tocFallback(false));

  JA.magic = { revealAll, tocFallback };
})();
