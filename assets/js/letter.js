/* letter.js: owned by the letter agent.
   The newsletter card arrives folded like real mail and unfolds when it scrolls into view:
   the wax seal lifts and cracks along the fold, the two paper flaps swing open in 3D,
   the letter inside materializes, and the seal settles back at the top.
   Also: a sparkle burst from the Subscribe button on 'ja:subscribed'. */
(() => {
  'use strict';

  const root = document.documentElement;
  const reduced = () => root.classList.contains('reduce-motion');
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

  function burst(x, y, { count = 16, spread = 110, min = 8, max = 18, chips = 0, ring = true } = {}) {
    if (reduced()) return;
    const layer = document.createElement('div');
    layer.className = 'lf-burst';
    layer.setAttribute('aria-hidden', 'true');
    layer.style.left = x + 'px';
    layer.style.top = y + 'px';
    document.body.append(layer);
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
    burst(r.left + r.width / 2, r.top + r.height / 2, { count: 18, min: 10, max: 22, spread: Math.max(120, Math.min(180, r.width * .9)) });
  });

  /* ---------- The letter ---------- */
  const letter = document.querySelector('[data-letter]');
  if (!letter) return;
  const seal = letter.querySelector('.letter-seal');
  const content = Array.from(letter.children).filter((el) => el !== seal);
  content.forEach((el, i) => { el.classList.add('lf-c'); el.style.setProperty('--lf-i', i); });
  letter.classList.add('lf');

  const make = (html) => {
    const t = document.createElement('template');
    t.innerHTML = html.trim();
    return t.content.firstElementChild;
  };

  /* airmail glint, lives on after opening */
  const shimmer = make('<div class="lf-shimmer" aria-hidden="true"><i></i></div>');
  letter.append(shimmer);

  /* only run the idle animations while the letter is on screen */
  if ('IntersectionObserver' in window) {
    new IntersectionObserver(([e]) => letter.classList.toggle('lf-live', e.isIntersecting)).observe(letter);
  } else {
    letter.classList.add('lf-live');
  }

  let state = 'folded';
  const settleOpen = () => { state = 'open'; letter.classList.add('lf-open'); };

  if (reduced() || !('IntersectionObserver' in window) || !seal) { settleOpen(); return; }

  /* ---------- Build the folded envelope ---------- */
  const flapTop = make(`
    <div class="lf-flap lf-flap--top" aria-hidden="true">
      <div class="lf-face lf-face--front">
        <svg class="lf-vee" viewBox="0 0 100 100" preserveAspectRatio="none"><path d="M0 0 L50 100 L100 0"/></svg>
        <svg class="lf-postmark" viewBox="0 0 120 60"><circle cx="90" cy="30" r="21"/><circle cx="90" cy="30" r="15.5"/><path d="M4 19c5-4 10 4 15 0s10-4 15 0 10 4 15 0 10-4 15 0"/><path d="M4 30c5-4 10 4 15 0s10-4 15 0 10 4 15 0 10-4 15 0"/><path d="M4 41c5-4 10 4 15 0s10-4 15 0 10 4 15 0 10-4 15 0"/></svg>
        <span class="lf-stamp"><svg viewBox="0 0 24 24"><use href="#i-moon"/></svg></span>
        <p class="lf-to"><span>To:</span> you<svg class="lf-swash" viewBox="0 0 150 16"><path d="M4 11c22-7 52-9 80-6s40 5 62-1"/></svg></p>
      </div>
      <div class="lf-face lf-face--back"></div>
    </div>`);
  const flapBottom = make(`
    <div class="lf-flap lf-flap--bottom" aria-hidden="true">
      <div class="lf-face lf-face--front">
        <p class="lf-from"><span>From:</span> Vince, Wisconsin</p>
        <p class="lf-via"><span>Par avion</span></p>
      </div>
      <div class="lf-face lf-face--back"></div>
    </div>`);
  const sentinel = make('<i class="lf-sentinel" aria-hidden="true" style="position:absolute;left:0;top:50%;width:1px;height:1px;pointer-events:none"></i>');
  const crack = make(`<svg class="lf-crack" viewBox="0 0 78 78" aria-hidden="true"><path pathLength="100" d="M3 40 9 37.5 15 41 21 36.5 27 40.5 33 37 39 41.5 45 36.5 51 40.5 57 37 63 41 69 38 75 40"/></svg>`);

  letter.append(sentinel, flapBottom, flapTop);
  seal.append(crack);

  function measure() {
    const h = letter.offsetHeight;
    letter.style.setProperty('--lf-fold', Math.round(h / 2) + 'px');
    letter.style.setProperty('--lf-persp', Math.round(Math.max(1400, h * 2.4)) + 'px');
  }
  measure();
  letter.classList.add('lf-folded');
  const ro = 'ResizeObserver' in window ? new ResizeObserver(measure) : null;
  if (ro) ro.observe(letter);

  /* ---------- When to open ---------- */
  // Scroll speed (px/ms): a fast scroller gets the quick version so the form is never late.
  let vel = 0, lastY = window.scrollY, lastT = performance.now();
  const trackVel = () => {
    const now = performance.now();
    const dt = now - lastT;
    if (dt > 0) vel = vel * 0.6 + (Math.abs(window.scrollY - lastY) / dt) * 0.4;
    lastY = window.scrollY;
    lastT = now;
  };
  addEventListener('scroll', trackVel, { passive: true });
  const fast = () => vel > 0.9;

  // 1. the seal shows on screen, or the letter's top passes the middle of the screen, or it's already above us
  const foldIO = new IntersectionObserver((entries) => {
    entries.forEach((e) => {
      const passed = e.rootBounds && e.boundingClientRect.top < e.rootBounds.top;
      if (e.isIntersecting || passed) open(passed || fast());
    });
  }, { rootMargin: '0px 0px -8% 0px' });
  foldIO.observe(sentinel);
  const topIO = new IntersectionObserver(([e]) => {
    const passed = e.rootBounds && e.boundingClientRect.top < e.rootBounds.top;
    if (e.isIntersecting || passed) open(passed || fast());
  }, { rootMargin: '0px 0px -50% 0px' });
  topIO.observe(letter);

  // 2. at least 35% of the letter is showing and the reader has stopped scrolling (arriving via a link)
  let enough = false;
  let idle = 0;
  const arm = () => {
    clearTimeout(idle);
    if (enough && state === 'folded') idle = setTimeout(() => open(false), 450);
  };
  const ratioIO = new IntersectionObserver(([e]) => { enough = e.intersectionRatio >= .35; arm(); }, { threshold: [0, .35] });
  ratioIO.observe(letter);
  addEventListener('scroll', arm, { passive: true });

  // 3. keyboard focus enters, or someone taps the envelope
  letter.addEventListener('focusin', onFocus);
  flapTop.addEventListener('pointerdown', onTap);
  flapBottom.addEventListener('pointerdown', onTap);
  function onFocus() { open(true); }
  function onTap() { open(false); }

  // 4. motion switched off from the design controls
  addEventListener('ja:design', onDesign);
  function onDesign() { if (reduced() && state !== 'open') finish(); }

  let doneTimer = 0;
  let burstTimer = 0;

  function stopListening() {
    foldIO.disconnect();
    topIO.disconnect();
    ratioIO.disconnect();
    clearTimeout(idle);
    removeEventListener('scroll', arm);
    removeEventListener('scroll', trackVel);
    letter.removeEventListener('focusin', onFocus);
  }

  function open(quick) {
    if (state !== 'folded') return;
    stopListening();
    if (reduced()) { finish(); return; }
    state = 'opening';
    const t = quick ? .35 : .62; /* ~1.3s normally, ~0.7s when scrolling fast */
    measure();
    letter.style.setProperty('--lf-t', t);
    letter.classList.add('lf-opening');
    letter.classList.remove('lf-folded');
    if (!quick) {
      burstTimer = setTimeout(() => {
        const r = seal.getBoundingClientRect();
        burst(r.left + r.width / 2, r.top + r.height / 2, { count: 10, spread: 74, min: 6, max: 13, chips: 4, ring: false });
      }, 300);
    }
    doneTimer = setTimeout(finish, 2050 * t);
  }

  /* Tear down the envelope: nothing left over the form or the links */
  function finish() {
    if (state === 'open') return;
    stopListening();
    clearTimeout(doneTimer);
    clearTimeout(burstTimer);
    removeEventListener('ja:design', onDesign);
    if (ro) ro.disconnect();
    flapTop.remove();
    flapBottom.remove();
    sentinel.remove();
    crack.remove();
    letter.classList.remove('lf-folded', 'lf-opening');
    ['--lf-fold', '--lf-persp', '--lf-t'].forEach((p) => letter.style.removeProperty(p));
    settleOpen();
    letter.dispatchEvent(new CustomEvent('ja:letter-open', { bubbles: true }));
  }
})();
