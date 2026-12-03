/* letter.js: owned by the letter agent.
   1. Deckled paper edges for the newsletter letter and the Subscribe popup card
      (a static SVG mask made once per size).
   2. The section letter arrives folded like old mail and unfolds WITH the reader's scroll:
      the wax seal lifts and cracks, the paper flaps fold open in 3D, the letter materializes,
      and the seal settles at the top. Scrolling back up refolds it until it has fully opened once.
   3. A sparkle burst from the Subscribe button on 'ja:subscribed'. */
(() => {
  'use strict';

  const root = document.documentElement;
  const JA = (window.JA = window.JA || {});
  const reduced = () => root.classList.contains('reduce-motion');
  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
  const SVGNS = 'http://www.w3.org/2000/svg';
  const COLORS = ['var(--rosewood)', 'var(--rose)', 'var(--mauve)', 'var(--rosewood-2)', 'var(--lilac)', 'var(--peach)', '#EBB7C2', '#E6C79E'];
  const rand = (a, b) => a + Math.random() * (b - a);

  /* ---------- Sparkle burst: 4-point stars in theme colors ---------- */
  function sparkle(size, color) {
    const svg = document.createElementNS(SVGNS, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    const use = document.createElementNS(SVGNS, 'use');
    use.setAttribute('href', '#i-sparkle');
    svg.append(use);
    Object.assign(svg.style, { width: size + 'px', height: size + 'px', marginLeft: -size / 2 + 'px', marginTop: -size / 2 + 'px', color });
    return svg;
  }

  function burst(x, y, { count = 16, spread = 110, min = 8, max = 18, chips = 0, ring = true, host = document.body } = {}) {
    if (reduced()) return;
    const layer = document.createElement('div');
    layer.className = 'lf-burst';
    layer.setAttribute('aria-hidden', 'true');
    layer.style.left = x + 'px';
    layer.style.top = y + 'px';
    host.append(layer);
    let end = 0;

    if (ring) {
      const r = document.createElement('i');
      r.className = 'lf-ring';
      const d = spread * 1.3;
      Object.assign(r.style, { width: d + 'px', height: d + 'px', marginLeft: -d / 2 + 'px', marginTop: -d / 2 + 'px' });
      layer.append(r);
      r.animate([{ transform: 'scale(.15)', opacity: .9 }, { transform: 'scale(1)', opacity: 0 }],
        { duration: 760, easing: 'cubic-bezier(.2, .8, .3, 1)', fill: 'both' });
      end = 760;
    }

    for (let i = 0; i < count; i++) {
      const star = sparkle(rand(min, max), COLORS[i % COLORS.length]);
      layer.append(star);
      const a = (i / count) * Math.PI * 2 + rand(-.3, .3);
      const d = spread * rand(.45, 1);
      const dx = Math.cos(a) * d;
      const dy = Math.sin(a) * d;
      const spin = rand(-200, 200);
      const dur = rand(900, 1300);
      const delay = rand(0, 90);
      end = Math.max(end, dur + delay);
      star.animate([
        { transform: 'translate(0, 0) scale(0) rotate(0deg)', opacity: 0, easing: 'cubic-bezier(.15, .8, .3, 1)' },
        { transform: `translate(${dx * .78}px, ${dy * .78}px) scale(1) rotate(${spin * .6}deg)`, opacity: 1, offset: .4, easing: 'cubic-bezier(.45, 0, .75, .5)' },
        { transform: `translate(${dx}px, ${dy + 22}px) scale(.2) rotate(${spin}deg)`, opacity: 0 }
      ], { duration: dur, delay, fill: 'both' });
    }

    for (let i = 0; i < chips; i++) { // little flecks of wax
      const c = document.createElement('i');
      c.className = 'lf-chip';
      const s = rand(4, 7);
      Object.assign(c.style, { width: s + 'px', height: s * .8 + 'px', marginLeft: -s / 2 + 'px', marginTop: -s / 2 + 'px' });
      layer.append(c);
      const dx = rand(-46, 46);
      const dur = rand(700, 950);
      end = Math.max(end, dur);
      c.animate([
        { transform: 'translate(0, 0) rotate(0deg)', opacity: 1 },
        { transform: `translate(${dx * .7}px, ${rand(-30, -16)}px) rotate(${rand(-160, 160)}deg)`, opacity: 1, offset: .35 },
        { transform: `translate(${dx}px, ${rand(30, 56)}px) rotate(${rand(-320, 320)}deg)`, opacity: 0 }
      ], { duration: dur, easing: 'cubic-bezier(.3, .6, .5, 1)', fill: 'both' });
    }

    setTimeout(() => layer.remove(), end + 150);
  }

  addEventListener('ja:subscribed', (e) => {
    const btn = e.detail && e.detail.button;
    if (!btn || reduced()) return;
    const r = btn.getBoundingClientRect();
    const host = btn.closest('dialog[open]') || document.body; // a modal lives in the top layer
    burst(r.left + r.width / 2, r.top + r.height / 2, { count: 18, min: 10, max: 22, spread: Math.max(120, Math.min(180, r.width * .9)), host });
  });

  /* ---------- Deckled paper edges ---------- */
  function rng(seed) {
    let s = seed >>> 0;
    return () => {
      s = (s + 0x6D2B79F5) >>> 0;
      let t = s;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  /* A torn outline: slow swells plus fibrous jitter, with a translucent fringe outside it */
  function deckle(w, h, seed) {
    const R = rng(seed);
    const edge = (len) => {
      const n = Math.max(6, Math.round(len / 6));
      const a = R() * 6.283;
      const b = R() * 6.283;
      const out = [];
      for (let i = 0; i <= n; i++) {
        const s = (i / n) * len;
        out.push([s, Math.max(0, 1.7 + 1.2 * Math.sin(s / 61 + a) + .7 * Math.sin(s / 23 + b) + R() * 1.6)]);
      }
      return out;
    };
    const top = edge(w), right = edge(h), bottom = edge(w), left = edge(h);
    const f = (v) => Math.round(v * 10) / 10;
    const outline = (shrink) => {
      const d = (v) => Math.max(0, v - shrink);
      const pts = [];
      top.forEach(([s, v]) => pts.push([s, d(v)]));
      right.forEach(([s, v]) => pts.push([w - d(v), s]));
      bottom.forEach(([s, v]) => pts.push([w - s, h - d(v)]));
      left.forEach(([s, v]) => pts.push([d(v), h - s]));
      return 'M' + pts.map(([x, y]) => f(x) + ' ' + f(y)).join('L') + 'Z';
    };
    const svg = `<svg xmlns='http://www.w3.org/2000/svg' width='${w}' height='${h}' viewBox='0 0 ${w} ${h}'>` +
      `<path d='${outline(2)}' fill-opacity='.42'/><path d='${outline(0)}'/></svg>`;
    return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
  }
  function paperEdges(el, seed) {
    if (!el || !('ResizeObserver' in window)) return;
    let lw = 0, lh = 0;
    const update = () => {
      const w = el.offsetWidth, h = el.offsetHeight;
      if (!w || !h || (w === lw && h === lh)) return;
      lw = w; lh = h;
      el.style.setProperty('--lf-deckle', deckle(w, h, seed));
    };
    new ResizeObserver(update).observe(el);
    update();
  }
  paperEdges(document.querySelector('.sub-card'), 29);

  /* ---------- The section letter ---------- */
  const letter = document.querySelector('[data-letter]');
  if (!letter) return;
  paperEdges(letter, 7);
  const seal = letter.querySelector('.letter-seal');
  const kids = Array.from(letter.children).filter((el) => el !== seal);
  kids.forEach((el) => el.classList.add('lf-c'));
  letter.classList.add('lf');

  const make = (html) => {
    const t = document.createElement('template');
    t.innerHTML = html.trim();
    return t.content.firstElementChild;
  };

  /* a glint on the gilt inlay, lives on after opening */
  letter.append(make('<div class="lf-shimmer" aria-hidden="true"><i></i></div>'));

  /* only run the idle animations while the letter is on screen */
  if ('IntersectionObserver' in window) {
    new IntersectionObserver(([e]) => letter.classList.toggle('lf-live', e.isIntersecting)).observe(letter);
  } else {
    letter.classList.add('lf-live');
  }

  let state = 'folded';
  const settleOpen = () => { state = 'open'; letter.classList.add('lf-open'); };
  JA.letter = { sync() {} };

  if (reduced() || !seal || !('IntersectionObserver' in window)) { settleOpen(); return; }

  /* ---------- Build the folded envelope ---------- */
  const flapTop = make(`
    <div class="lf-flap lf-flap--top" aria-hidden="true">
      <div class="lf-face lf-face--front">
        <svg class="lf-vee" viewBox="0 0 100 100" preserveAspectRatio="none"><path class="lf-vee-fill" d="M0 0 L50 100 L100 0Z"/><path class="lf-vee-lo" d="M0 .4 L50 100.4 L100 .4"/><path class="lf-vee-hi" d="M0 0 L50 100 L100 0"/></svg>
        <svg class="lf-postmark" viewBox="0 0 130 62"><circle cx="96" cy="31" r="23"/><circle cx="96" cy="31" r="17"/><text x="96" y="34.5" text-anchor="middle">1934</text><path d="M4 19c5-4 10 4 15 0s10-4 15 0 10 4 15 0 10-4 15 0"/><path d="M4 31c5-4 10 4 15 0s10-4 15 0 10 4 15 0 10-4 15 0"/><path d="M4 43c5-4 10 4 15 0s10-4 15 0 10 4 15 0 10-4 15 0"/></svg>
        <span class="lf-stamp"><svg viewBox="0 0 24 24"><use href="#i-moon"/></svg></span>
        <p class="lf-to"><span>To:</span> you<svg class="lf-swash" viewBox="0 0 150 16"><path d="M4 11c22-7 52-9 80-6s40 5 62-1"/></svg></p>
        <i class="lf-shade"></i>
      </div>
      <div class="lf-face lf-face--back"><i class="lf-shade"></i></div>
    </div>`);
  const flapBottom = make(`
    <div class="lf-flap lf-flap--bottom" aria-hidden="true">
      <div class="lf-face lf-face--front">
        <p class="lf-from"><span>From:</span> Vince, Wisconsin</p>
        <p class="lf-orn"><svg viewBox="0 0 170 12"><path d="M6 6H72M98 6H164"/><path class="lf-orn-dot" d="M85 1 90 6 85 11 80 6Z"/><circle class="lf-orn-dot" cx="76" cy="6" r="1.3"/><circle class="lf-orn-dot" cx="94" cy="6" r="1.3"/></svg></p>
        <i class="lf-shade"></i>
      </div>
      <div class="lf-face lf-face--back"><i class="lf-shade"></i></div>
    </div>`);
  const crack = make('<svg class="lf-crack" viewBox="0 0 78 78" aria-hidden="true"><path d="M3 40 9 37.5 15 41 21 36.5 27 40.5 33 37 39 41.5 45 36.5 51 40.5 57 37 63 41 69 38 75 40"/></svg>');
  const sealShade = make('<i class="lf-seal-shade" aria-hidden="true"></i>');

  letter.append(flapBottom, flapTop, sealShade);
  seal.append(crack);
  letter.classList.add('lf-folded');

  const faces = (flap) => {
    const [front, back] = flap.querySelectorAll('.lf-face');
    return { flap, front, back, shadeF: front.querySelector('.lf-shade'), shadeB: back.querySelector('.lf-shade') };
  };
  const T = faces(flapTop);
  const B = faces(flapBottom);

  let fold = 0;
  function measure() {
    const h = letter.offsetHeight;
    fold = h / 2;
    /* deeper perspective on narrow or short screens keeps the swinging flaps inside the viewport */
    const tight = innerWidth < 900 || innerHeight < 560;
    letter.style.setProperty('--lf-persp', Math.round(Math.max(1400, h * (tight ? 5 : 2.4))) + 'px');
  }
  measure();

  /* ---------- Scroll → progress ----------
     p = 0 when the letter's top is at 92% of the screen, p = 1 when it reaches 30%. */
  const START = .92;
  const END = .3;
  const seg = (v, a, b) => clamp((v - a) / (b - a));
  const easeOut = (t) => 1 - Math.pow(1 - t, 3);
  const easeInOut = (t) => (t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

  let p = 0;
  let shown = -1;
  let forced = false;
  let burstDone = false;
  let raf = 0;
  let lastT = 0;
  let near = false;

  function readTarget() {
    if (forced) return 1;
    const vh = window.innerHeight || 1;
    const top = letter.getBoundingClientRect().top;
    return clamp((START * vh - top) / ((START - END) * vh));
  }

  function setFlap(F, f, sign) {
    F.flap.style.transform = `rotateX(${(sign * 178 * f).toFixed(2)}deg)`;
    const o = (1 - seg(f, .55, 1)).toFixed(3);
    F.front.style.opacity = o;
    F.back.style.opacity = o;
    F.flap.style.pointerEvents = f > .55 ? 'none' : '';
    F.shadeF.style.opacity = (.22 * seg(f, 0, .45)).toFixed(3);
    F.shadeB.style.opacity = (.24 * (1 - seg(f, .45, 1))).toFixed(3);
  }

  function render(v) {
    if (Math.abs(v - shown) < .0004) return;
    const prev = shown;
    shown = v;

    /* seal: lift (0 to .2), crack (.12 to .24), rise to the top (.2 to .9), settle (.86 to 1) */
    const lift = easeOut(seg(v, 0, .2));
    const rise = easeInOut(seg(v, .2, .9));
    const settle = seg(v, .86, 1);
    const held = 1 - easeOut(settle);
    const y = fold * (1 - rise) - 14 * lift * held;
    const s = 1 + .14 * lift * held - .05 * Math.sin(Math.PI * settle);
    const rot = (-8 * lift + 12 * Math.sin(Math.PI * seg(v, .12, .24))) * (1 - rise) - 4 * Math.sin(Math.PI * rise);
    seal.style.transform = `translateY(${y.toFixed(1)}px) scale(${s.toFixed(4)}) rotate(${rot.toFixed(2)}deg)`;
    sealShade.style.transform = `translateY(${(y + 12 * lift).toFixed(1)}px) scale(${(1 + .28 * lift * held).toFixed(3)})`;
    sealShade.style.opacity = (.85 * lift * held).toFixed(3);
    const c = seg(v, .12, .2);
    crack.style.transform = `scaleX(${c.toFixed(3)})`;
    crack.style.opacity = (c * (1 - seg(v, .45, .7))).toFixed(3);

    /* flaps: top folds open over .15 to .8, the bottom a beat later */
    setFlap(T, easeInOut(seg(v, .15, .8)), 1);
    setFlap(B, easeInOut(seg(v, .2, .85)), -1);

    /* the letter inside materializes, one line after another */
    kids.forEach((k, i) => {
      const a = .6 + i * .06;
      const t = easeOut(seg(v, a, Math.min(1, a + .24)));
      k.style.opacity = t.toFixed(3);
      k.style.transform = t >= 1 ? '' : `translateY(${(18 * (1 - t)).toFixed(1)}px)`;
    });

    /* the seal breaks: a few sparkles and flecks of wax, once */
    if (!burstDone && prev >= 0 && prev < .2 && v >= .2 && !forced) {
      burstDone = true;
      const r = seal.getBoundingClientRect();
      if (r.bottom > 0 && r.top < innerHeight) {
        const lr = letter.getBoundingClientRect();
        burst(r.left - lr.left + r.width / 2, r.top - lr.top + r.height / 2, { count: 10, spread: 74, min: 6, max: 13, chips: 4, ring: false, host: letter });
      }
    }
  }

  function tick(now) {
    raf = 0;
    if (state !== 'folded') return;
    const target = readTarget();
    const dt = lastT ? Math.min(64, now - lastT) : 16.7;
    lastT = now;
    const k = 1 - Math.pow(1 - (forced ? .2 : .16), dt / 16.7); // light smoothing on top of Lenis
    p += (target - p) * k;
    if (Math.abs(target - p) < .0015) p = target;
    render(p);
    if (p >= .999) { finish(); return; }
    if (p !== target) raf = requestAnimationFrame(tick);
    else lastT = 0;
  }
  const kick = () => { if (!raf && state === 'folded') raf = requestAnimationFrame(tick); };

  /* Only listen while the letter is near the screen */
  const onScroll = () => { if (near || forced) kick(); };
  const nearIO = new IntersectionObserver(([e]) => { near = e.isIntersecting; if (near) kick(); }, { rootMargin: '25% 0px 25% 0px' });
  nearIO.observe(letter);
  addEventListener('scroll', onScroll, { passive: true });
  const onResize = () => { measure(); shown = -1; kick(); };
  addEventListener('resize', onResize);
  const ro = 'ResizeObserver' in window ? new ResizeObserver(onResize) : null;
  if (ro) ro.observe(letter);

  /* Open right away: keyboard focus, a tap on the envelope, or motion switched off */
  const openNow = () => { if (state !== 'folded') return; forced = true; kick(); };
  letter.addEventListener('focusin', openNow);
  flapTop.addEventListener('pointerdown', openNow);
  flapBottom.addEventListener('pointerdown', openNow);
  const onDesign = () => { if (reduced()) finish(); };
  addEventListener('ja:design', onDesign);

  /* For tests and other scripts: apply the current scroll position right now (no smoothing) */
  JA.letter = {
    sync() {
      if (state !== 'folded') return;
      measure();
      p = readTarget();
      shown = -1;
      render(p);
      if (p >= .999) finish();
    },
    get progress() { return state === 'open' ? 1 : p; }
  };

  /* Tear down the envelope for good: nothing left over the form or the links */
  function finish() {
    if (state === 'open') return;
    state = 'open';
    cancelAnimationFrame(raf);
    raf = 0;
    nearIO.disconnect();
    if (ro) ro.disconnect();
    removeEventListener('scroll', onScroll);
    removeEventListener('resize', onResize);
    removeEventListener('ja:design', onDesign);
    letter.removeEventListener('focusin', openNow);
    flapTop.remove();
    flapBottom.remove();
    sealShade.remove();
    crack.remove();
    seal.style.transform = '';
    kids.forEach((k) => { k.style.opacity = ''; k.style.transform = ''; });
    letter.classList.remove('lf-folded');
    letter.style.removeProperty('--lf-persp');
    settleOpen();
    letter.dispatchEvent(new CustomEvent('ja:letter-open', { bubbles: true }));
  }

  /* Start: already scrolled past it (a deep link, a restored scroll)? Open. Otherwise show the current fold. */
  p = readTarget();
  if (p >= 1) finish();
  else render(p);
})();
