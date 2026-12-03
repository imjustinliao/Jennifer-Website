/* shelf.js: the enchanted 3D bookshelf (owner: shelf agent).
   - Hover (fine pointer) or keyboard focus pulls a book off the shelf; it turns to face you and
     follows the cursor, its ribbon bookmark unfurls with the status, and the other books drift
     out of focus. Everything runs on small springs, so it's interruptible.
   - Scroll arrival: the camera tilts down onto the shelf and the books stand up one by one,
     scrubbed by scroll position.
   - Phones: a swipe shelf; the centered book turns to face you. Tapping a side book centers it.
   - Dialog: renders a 3D copy of the book (turns in, floats, opens its cover a little on hover).
   - Lite (html.perf-lite): no cursor follow or foil/sheen updates; CSS drops blur, candles, float.
   One rAF loop, transforms only, reads before writes. It sleeps when nothing moves.
   (The gentle levitation, candles and motes are pure CSS animations on the compositor.) */
(() => {
  'use strict';
  const JA = window.JA;
  if (!JA) return;
  const shelf = JA.$('[data-shelf]');
  if (!shelf || !JA.$('.scene-book', shelf)) return;

  const clamp = JA.clamp;
  const mix = (a, b, t) => a + (b - a) * t;
  const easeOut = (t) => 1 - Math.pow(1 - t, 3);
  const carouselMQ = matchMedia('(max-width: 599px)');
  const dots = JA.$$('[data-shelf-dots] span');

  /* poses (degrees; distances are fractions of the book width) */
  const REST_RY = 28;          // display angle: spine and cover both show
  const TILT_FROM = 18;        // camera tilt as the shelf arrives
  const TILT_REST = 4;
  const PULL = 0.5;            // how far a book slides toward you
  const LIFT = 0.08;
  const FOLLOW_Y = 15;         // cursor follow range
  const FOLLOW_X = 9;

  /* ---------- springs ---------- */
  const spring = (k, c) => ({ x: 0, v: 0, t: 0, k, c });
  const settled = (s) => Math.abs(s.x - s.t) < 5e-4 && Math.abs(s.v) < 5e-4;
  function stepSpring(s, h) {
    s.v += (-s.k * (s.x - s.t) - s.c * s.v) * h;
    s.x += s.v * h;
  }
  const snap = (s) => { s.x = s.t; s.v = 0; };

  const books = JA.$$('.book', shelf).map((li, i) => ({
    li, i,
    id: li.dataset.bookId,
    scene: JA.$('.scene-book', li),
    stage: JA.$('.scene-book .book-stage', li),
    lstage: JA.$('.scene-ledge .book-stage', li),
    ledge: JA.$('.ledge', li),
    book: JA.$('.book-3d', li),
    cover: JA.$('.book-3d > .cover', li),
    shadow: JA.$('.book-shadow', li),
    glow: JA.$('.book-glow', li),
    meta: JA.$('.book-meta', li),
    btn: JA.$('.book-open', li),
    a: spring(190, 19),        // active (pulled out)
    n: spring(150, 21),        // neighbor lean
    cx: spring(230, 27),       // cursor x / y, -1..1
    cy: spring(230, 27),
    side: 0, row: 0, col: i, bias: 0,
    W: 200, H: 300,
    e: 1, tilt: TILT_REST, d: 0, center: 0, width: 1,
    px: null, py: null,
    out: {}                    // last written values
  }));
  const springsOf = (b) => [b.a, b.n, b.cx, b.cy];

  let carousel = carouselMQ.matches;
  let reduced = JA.reduceMotion();
  let lite = JA.perf === 'lite';
  let hovered = null;
  let focused = null;
  let centered = null;
  let raf = 0;
  let last = 0;
  let scrollDirty = true;
  let carouselDirty = true;

  const kick = () => { if (!raf) { last = performance.now() - 16; raf = requestAnimationFrame(frame); } };

  /* ---------- measuring (on resize only) ---------- */
  function measure() {
    carousel = carouselMQ.matches;
    shelf.classList.toggle('is-carousel', carousel);
    const mid = shelf.clientWidth / 2;
    const tops = [];
    books.forEach((b) => {
      b.W = b.book.offsetWidth || b.W;
      b.H = b.book.offsetHeight || b.H;
      b.center = b.li.offsetLeft + b.li.offsetWidth / 2;
      b.width = b.li.offsetWidth || 1;
      const top = b.li.offsetTop;
      let row = tops.indexOf(top);
      if (row < 0) { tops.push(top); row = tops.length - 1; }
      b.row = carousel ? b.i : row;
      if (carousel) {
        b.li.style.removeProperty('--px');
        b.li.style.removeProperty('--seg-x');
        b.bias = 0;
      } else {
        /* one camera per row: every scene looks from the shelf's center. Books off to the side
           turn a little toward the camera so each one still shows its spine. */
        b.li.style.setProperty('--px', `${(mid - b.li.offsetLeft).toFixed(1)}px`);
        /* the filigree tiles from the shelf's left edge, so the plank reads as one piece */
        b.li.style.setProperty('--seg-x', `${(-(b.li.offsetLeft + (b.ledge ? b.ledge.offsetLeft : 0))).toFixed(1)}px`);
        b.bias = -0.6 * Math.atan((b.center - mid) / (b.W * 6.5)) * 180 / Math.PI;
      }
    });
    books.forEach((b) => { b.col = carousel ? b.i : books.filter((o) => o.row === b.row && o.i < b.i).length; });
    scrollDirty = carouselDirty = true;
    updateTargets();
  }

  /* ---------- who is pulled out ---------- */
  function updateTargets() {
    const act = hovered || focused;
    const follow = act === hovered && !reduced && !lite;
    books.forEach((b) => {
      const on = b === act;
      b.a.t = on ? 1 : 0;
      b.n.t = act && !on && !carousel && b.row === act.row ? 1 : 0;
      if (act && !on) b.side = Math.sign(b.i - act.i);
      if (!on || !follow) { b.cx.t = 0; b.cy.t = 0; }
      b.li.classList.toggle('is-active', on);
      if (on) b.li.classList.add('is-raised');
      if (on) setLight(b, follow ? b.cx.t : null, true);
      else if (b !== centered || !carousel) setLight(b, null, false);
      if (reduced) springsOf(b).forEach(snap);
    });
    shelf.classList.toggle('has-focus', !!act && !carousel);
    kick();
  }

  /* foil + sheen: follow the cursor while a book is out; a single sweep for focus / centering */
  function setLight(b, cx, on) {
    if (!b.cover) return;
    let sheen = '130%';
    let foil = '0';
    if (on && !reduced && !lite) {
      if (cx == null) { sheen = '-20%'; foil = '1'; }
      else { sheen = `${Math.round(50 - cx * 70)}%`; foil = (0.5 + cx * 0.5).toFixed(2); }
    }
    if (b.out.sheen !== sheen) { b.out.sheen = sheen; b.cover.style.setProperty('--sheen', sheen); }
    if (b.out.foil !== foil) { b.out.foil = foil; b.cover.style.setProperty('--foil', foil); }
  }

  /* ---------- the loop ---------- */
  const H_STEP = 1 / 120;

  function frame(now) {
    raf = 0;
    const dt = clamp((now - last) / 1000, 0, 0.25);
    last = now;
    let busy = false;

    /* READS */
    const vh = window.innerHeight || 1;
    if (scrollDirty) {
      books.forEach((b) => {
        const r = b.scene.getBoundingClientRect();
        b.top = r.top;
        b.sh = r.height;
      });
    }
    const act = hovered;
    if (act && act.px != null && !reduced && !lite) {
      const r = act.scene.getBoundingClientRect();
      act.cx.t = clamp((act.px - (r.left + r.width / 2)) / (r.width / 2), -1, 1);
      act.cy.t = clamp((act.py - (r.top + r.height * 0.5)) / (r.height * 0.5), -1, 1);
      setLight(act, act.cx.t, true);
    }
    if (carousel && carouselDirty) {
      const sl = shelf.scrollLeft;
      const mid = shelf.clientWidth / 2;
      books.forEach((b) => { b.d = (b.center - sl - mid) / b.width; });
    }

    /* SCROLL ARRIVAL: progress 0 when a scene enters the viewport, 1 a bit before it's centered */
    if (scrollDirty) {
      books.forEach((b) => {
        const p = reduced ? 1 : clamp((vh - b.top) / (vh * 0.4 + b.sh * 0.5), 0, 1);
        b.tilt = mix(TILT_FROM, TILT_REST, easeOut(p));
        const delay = Math.min(b.col, 3) * 0.1;
        b.e = reduced ? 1 : easeOut(clamp((p - delay) / 0.7, 0, 1));
      });
      scrollDirty = false;
    }

    /* SPRINGS (fixed sub-steps so slow frames still settle in real time) */
    if (!reduced) {
      let steps = Math.min(40, Math.ceil(dt / H_STEP));
      const h = steps ? dt / steps : 0;
      while (steps-- > 0) books.forEach((b) => springsOf(b).forEach((s) => stepSpring(s, h)));
    }

    /* carousel: which book is centered */
    if (carousel && carouselDirty) {
      let best = books[0];
      books.forEach((b) => { if (Math.abs(b.d) < Math.abs(best.d)) best = b; });
      if (best !== centered) {
        const prev = centered;
        centered = best;
        if (prev) { prev.li.classList.remove('is-center'); if (prev !== hovered && prev !== focused) setLight(prev, null, false); }
        centered.li.classList.add('is-center');
        setLight(centered, null, true);
        dots.forEach((dot, i) => dot.classList.toggle('is-on', i === centered.i));
      }
      carouselDirty = false;
    } else if (!carousel && centered) {
      centered.li.classList.remove('is-center');
      if (centered !== hovered && centered !== focused) setLight(centered, null, false);
      centered = null;
    }

    /* WRITES */
    books.forEach((b) => {
      const W = b.W;
      const a = b.a.x, n = b.n.x, u = 1 - b.e;
      let rest = REST_RY + b.bias;
      let tz = 0;
      if (carousel) {
        const d = reduced ? 0 : clamp(b.d, -1.6, 1.6);
        rest = reduced ? 14 : 6 - d * 34;
        tz = -Math.abs(d) * 0.3 * W;
      }
      const ry = mix(rest, b.cx.x * FOLLOW_Y, a) + n * b.side * 5 - u * 24;
      const lean = n * 5 + u * 68;
      const tilt = -b.cy.x * FOLLOW_X * a;
      tz += a * PULL * W - n * 0.06 * W - u * 0.12 * W;
      const ty = -a * LIFT * W;
      const tx = n * b.side * 0.05 * W;
      const hh = b.H / 2;

      const tf = `translate3d(${tx.toFixed(2)}px,${ty.toFixed(2)}px,${tz.toFixed(2)}px) rotateY(${ry.toFixed(3)}deg) rotateX(${lean.toFixed(3)}deg) translateY(${-hh}px) rotateX(${tilt.toFixed(3)}deg) translateY(${hh}px)`;
      if (tf !== b.out.tf) { b.book.style.transform = tf; b.out.tf = tf; }

      const st = `rotateX(${(-b.tilt).toFixed(3)}deg)`;
      if (st !== b.out.st) {
        b.stage.style.transform = st;
        if (b.lstage) b.lstage.style.transform = st;
        b.out.st = st;
      }

      /* contact shadow: turns with the book, spreads and fades as it lifts */
      const sh = `translate3d(${tx.toFixed(2)}px,-1px,${(Math.min(tz, 0.1 * W) * 0.35).toFixed(2)}px) rotateY(${(ry + u * 24).toFixed(3)}deg) translateZ(${(-0.05 * W).toFixed(2)}px) rotateX(90deg) scale(${(1 + a * 0.35).toFixed(3)})`;
      const so = clamp((1 - a * 0.6) * (0.35 + 0.65 * b.e), 0, 1).toFixed(3);
      if (sh !== b.out.sh) { b.shadow.style.transform = sh; b.out.sh = sh; }
      if (so !== b.out.so) { b.shadow.style.opacity = so; b.out.so = so; }

      const go = clamp(a, 0, 1).toFixed(3);
      if (b.glow && go !== b.out.go) { b.glow.style.opacity = go; b.out.go = go; }

      const mo = b.e > 0.999 ? '' : clamp(b.e * 1.4 - 0.1, 0, 1).toFixed(3);
      if (mo !== b.out.mo) { b.meta.style.opacity = mo; b.out.mo = mo; }

      if (b.a.t === 0 && a < 0.02 && b.li.classList.contains('is-raised')) b.li.classList.remove('is-raised');
      if (!reduced && !springsOf(b).every(settled)) busy = true;
    });

    if (busy) raf = requestAnimationFrame(frame);
  }

  /* ---------- pointer + focus ---------- */
  books.forEach((b) => {
    b.li.addEventListener('pointerenter', (e) => {
      if (e.pointerType === 'touch' || !JA.finePointer.matches) return;
      hovered = b;
      b.px = e.clientX; b.py = e.clientY;
      updateTargets();
    });
    b.li.addEventListener('pointermove', (e) => {
      if (hovered !== b) return;
      b.px = e.clientX; b.py = e.clientY;
      if (!lite) kick();
    });
    b.li.addEventListener('pointerleave', () => {
      if (hovered !== b) return;
      hovered = null;
      b.px = b.py = null;
      updateTargets();
    });
    b.btn.addEventListener('focus', () => {
      let visible = true;
      try { visible = b.btn.matches(':focus-visible'); } catch (err) { /* old browsers */ }
      if (!visible) return;
      focused = b;
      b.li.classList.add('is-focus');
      updateTargets();
    });
    b.btn.addEventListener('blur', () => {
      b.li.classList.remove('is-focus');
      if (focused === b) { focused = null; updateTargets(); }
    });
  });

  /* phones: tapping a side book centers it instead of opening it */
  shelf.addEventListener('click', (e) => {
    if (!carousel || e.detail === 0) return;
    const li = e.target.closest('.book');
    const b = li && books.find((o) => o.li === li);
    if (!b || b === centered || Math.abs(b.d) < 0.35) return;
    e.stopPropagation();
    e.preventDefault();
    shelf.scrollTo({ left: b.center - shelf.clientWidth / 2, behavior: reduced ? 'auto' : 'smooth' });
  });

  /* only track page scroll while the shelf is near the viewport (one last update as it leaves,
     by which point every book's progress is clamped to 0 or 1) */
  let near = true;
  if ('IntersectionObserver' in window) {
    new IntersectionObserver(([entry]) => {
      near = entry.isIntersecting;
      scrollDirty = true;
      kick();
    }, { rootMargin: '30% 0px' }).observe(shelf);
  }
  addEventListener('scroll', () => { if (near) { scrollDirty = true; kick(); } }, { passive: true });
  shelf.addEventListener('scroll', () => { carouselDirty = true; kick(); }, { passive: true });
  carouselMQ.addEventListener('change', measure);
  if ('ResizeObserver' in window) new ResizeObserver(() => { measure(); kick(); }).observe(shelf);
  addEventListener('resize', () => { scrollDirty = true; kick(); });
  const restyle = () => {
    const r = JA.reduceMotion();
    const l = JA.perf === 'lite';
    if (r === reduced && l === lite) return;
    reduced = r;
    lite = l;
    books.forEach((b) => { b.out = {}; });
    centered = null;
    scrollDirty = carouselDirty = true;
    updateTargets();
  };
  addEventListener('ja:design', restyle);
  addEventListener('ja:perf', restyle);

  measure();
  kick();

  /* ---------- the book in the details dialog ---------- */
  const el = (tag, cls) => Object.assign(document.createElement(tag), { className: cls });

  function buildDialogBook(id) {
    const src = books.find((b) => b.id === id);
    if (!src) return null;
    const wrap = el('div', 'dlg-book');
    wrap.setAttribute('aria-hidden', 'true');
    wrap.style.setProperty('--k', src.li.style.getPropertyValue('--k') || '.15');

    const scene = el('div', 'book-scene book-scene--dlg');
    const float = el('div', 'dlg-float');
    const turn = el('div', 'dlg-turn');
    const book = src.book.cloneNode(true);
    book.removeAttribute('style');
    JA.$$('[style]', book).forEach((n) => n.removeAttribute('style'));

    /* hinge the front cover so it can open a little */
    const cover = JA.$('.cover', book);
    const hinge = el('div', 'cover-hinge');
    cover.replaceWith(hinge);
    hinge.append(cover, el('div', 'cover-inside'));

    const leaf = el('div', 'face face--leaf');
    leaf.innerHTML = '<svg class="leaf-star"><use href="#i-sparkle"/></svg><span class="leaf-title"></span><span class="leaf-by">Jeniffer Arvayo</span>';
    JA.$('.leaf-title', leaf).textContent = (JA.BOOKS[id] && JA.BOOKS[id].title) || '';
    book.insertBefore(leaf, hinge);

    turn.append(book);
    float.append(turn);
    scene.append(float, el('div', 'dlg-shadow'));
    wrap.append(scene);

    /* touch: tap the book to peek inside */
    wrap.addEventListener('click', () => wrap.classList.toggle('is-peek'));
    return wrap;
  }

  addEventListener('ja:book-open', (e) => {
    const d = e.detail;
    if (!d || !d.mount || d.handled) return;
    const node = buildDialogBook(d.id);
    if (!node) return;
    d.mount.append(node);
    d.handled = true;
  });

  /* dialog book follows the cursor a little; the foil follows too */
  const dlgMount = JA.$('[data-dlg-cover]');
  if (dlgMount) {
    let pending = null;
    let dRaf = 0;
    const apply = () => {
      dRaf = 0;
      const turn = JA.$('.dlg-turn', dlgMount);
      const cover = JA.$('.cover', dlgMount);
      if (!turn) return;
      if (!pending) {
        turn.style.transform = '';
        if (cover) cover.style.removeProperty('--foil');
        return;
      }
      const r = dlgMount.getBoundingClientRect();
      const nx = clamp((pending.x - (r.left + r.width / 2)) / (r.width / 2), -1, 1);
      const ny = clamp((pending.y - (r.top + r.height / 2)) / (r.height / 2), -1, 1);
      /* turn toward the page edge so you can peek past the opening cover */
      turn.style.transform = `rotateY(${(nx * 12 - 30).toFixed(2)}deg) rotateX(${(-ny * 7).toFixed(2)}deg)`;
      if (cover) cover.style.setProperty('--foil', (0.5 + nx * 0.5).toFixed(2));
    };
    dlgMount.addEventListener('pointermove', (e) => {
      if (e.pointerType === 'touch' || !JA.finePointer.matches || JA.reduceMotion() || JA.perf === 'lite') return;
      pending = { x: e.clientX, y: e.clientY };
      if (!dRaf) dRaf = requestAnimationFrame(apply);
    });
    dlgMount.addEventListener('pointerleave', () => {
      pending = null;
      if (!dRaf) dRaf = requestAnimationFrame(apply);
    });
  }
})();
