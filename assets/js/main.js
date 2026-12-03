/* Jeniffer Arvayo · core behavior (loads first).
   Feature scripts (sky, camera, shelf, letter, magic, intro) plug in through window.JA and events:
     ja:scroll-lock   detail { locked: boolean }        menu or dialog opened / closed
     ja:book-open     detail { id, mount, handled }     dialog opening; a listener may render into mount and set handled = true
     ja:book-close                                      dialog closed
     ja:design                                          design controls changed a setting
     ja:intro-done                                      first-visit intro finished (or skipped)
*/
(() => {
  'use strict';

  const root = document.documentElement;
  const $ = (sel, el = document) => el.querySelector(sel);
  const $$ = (sel, el = document) => Array.from(el.querySelectorAll(sel));

  const JA = (window.JA = window.JA || {});
  JA.$ = $;
  JA.$$ = $$;
  JA.reduceMotion = () => root.classList.contains('reduce-motion');
  JA.finePointer = matchMedia('(hover: hover) and (pointer: fine)');
  JA.clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
  JA.NEWSLETTER_URL = 'https://jeniffers-newsletter-948157.beehiiv.com/subscribe';

  /* ---------- Performance tier ----------
     'full' by default. Switches to 'lite' (html.perf-lite + window 'ja:perf') when:
       - the visitor asked to save data, or ?lite is in the URL, or
       - real frames run slow (median > 24ms over ~2s of activity).
     Throttled/background frames (> 250ms) are ignored, so a hidden tab never trips it.
     Every feature should check html.perf-lite (or JA.perf) and drop its heaviest effects. */
  JA.perf = 'full';
  JA.setPerf = (tier) => {
    if (tier === JA.perf) return;
    JA.perf = tier;
    root.classList.toggle('perf-lite', tier === 'lite');
    dispatchEvent(new CustomEvent('ja:perf', { detail: { tier } }));
  };
  const params = new URLSearchParams(location.search);
  if (params.has('lite') || navigator.connection?.saveData) JA.setPerf('lite');
  else if (!params.has('full')) {
    const samples = [];
    let last = 0;
    const probe = (t) => {
      if (last) {
        const dt = t - last;
        if (dt > 0 && dt < 250) samples.push(dt);
      }
      last = t;
      if (samples.length < 120) return requestAnimationFrame(probe);
      samples.sort((a, b) => a - b);
      if (samples[samples.length >> 1] > 24) JA.setPerf('lite');
    };
    const startProbe = () => setTimeout(() => requestAnimationFrame(probe), 1200);
    if (root.classList.contains('intro-on')) addEventListener('ja:intro-done', startProbe, { once: true });
    else startProbe();
  }

  /* ---------- Book details (shown in the dialog) ---------- */
  JA.BOOKS = {
    serene: {
      title: 'Serene',
      status: 'A mini novella · January 2027',
      tagline: 'Where the spell begins.',
      text: [
        'June 15, 1934. Serene Elizabeth Holloway, her mother Irene, and the apothecary shop that holds the whole family together, until Mr. Thompson says they have to close it.',
        'There is a pet rooster named Frankie, a plate of Miss Patterson’s choco balls, and the first thread of a bloodline that will matter sixty years later in Vince.'
      ],
      facts: [['Set in', 'Vince, 1934'], ['Length', 'Five chapters'], ['Arrives', 'January 2027']],
      actions: [
        { label: 'Free Chapter', href: 'https://jeniffers-newsletter-948157.beehiiv.com/p/serene-chapter-1-serpent', primary: true, external: true },
        { label: 'Get Notified', href: '#letters' }
      ]
    },
    fate: {
      title: 'Framed by Fate',
      status: 'A novel · In progress, Draft 2',
      tagline: 'A spell. A bloodline. A forgotten past.',
      text: [
        'Vince, Wisconsin, 1994. Cozy on the surface, something old and a little bit magical underneath.',
        'A romance about small towns, second chances, and found family, with a mystery somebody tried very hard to forget.'
      ],
      facts: [['Set in', 'Vince, 1994'], ['Genre', 'Romance\u00A0· Magic\u00A0· Mystery'], ['Status', 'Draft 2']],
      actions: [{ label: 'Get Notified', href: '#letters', primary: true }]
    },
    vince: {
      title: 'Vince',
      status: 'Coming soon',
      tagline: '',
      text: ['Details are still under wraps. Letters from Vince subscribers hear first.'],
      facts: [],
      actions: [{ label: 'Get Notified', href: '#letters', primary: true }]
    },
    moon: {
      title: 'City of the Moon',
      status: 'Coming soon',
      tagline: '',
      text: ['Details are still under wraps. Letters from Vince subscribers hear first.'],
      facts: [],
      actions: [{ label: 'Get Notified', href: '#letters', primary: true }]
    }
  };

  /* ---------- Scroll lock shared by menu + dialog ---------- */
  let locks = 0;
  JA.lockScroll = (on) => {
    locks = Math.max(0, locks + (on ? 1 : -1));
    const locked = locks > 0;
    root.classList.toggle('is-locked', locked);
    dispatchEvent(new CustomEvent('ja:scroll-lock', { detail: { locked } }));
  };

  /* Smooth-scroll to an in-page target (uses Lenis when camera.js set it up) */
  /* Calm, eased glide: longer jumps take a little longer (1.1s to 2.4s) instead of racing. */
  const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(2 - 2 * t, 3) / 2);
  JA.scrollTo = (target) => {
    const el = typeof target === 'string' ? $(target) : target;
    if (!el) return;
    if (JA.lenis) {
      const dist = Math.abs(el.getBoundingClientRect().top);
      const duration = JA.clamp(0.9 + dist / 3200, 1.1, 2.4);
      JA.lenis.scrollTo(el, { offset: -8, duration, easing: easeInOut });
    } else {
      el.scrollIntoView({ behavior: JA.reduceMotion() ? 'auto' : 'smooth' });
    }
  };

  /* ---------- Header state ---------- */
  const header = $('[data-header]');
  let queued = false;
  const updateHeader = () => { queued = false; header.classList.toggle('is-scrolled', window.scrollY > 30); };
  addEventListener('scroll', () => { if (!queued) { queued = true; requestAnimationFrame(updateHeader); } }, { passive: true });
  updateHeader();

  /* ---------- Menu (phones + tablets) ---------- */
  const menu = $('[data-menu]');
  const menuToggle = $('[data-menu-toggle]');
  const menuLabel = $('.menu-toggle-label', menuToggle);
  const inertTargets = [$('main'), $('.site-footer'), $('.announce')];
  let menuTimer;
  let menuOpen = false;

  function setMenu(open, { returnFocus = true } = {}) {
    if (open === menuOpen) return;
    menuOpen = open;
    clearTimeout(menuTimer);
    menuToggle.setAttribute('aria-expanded', String(open));
    menuLabel.textContent = open ? 'Close' : 'Menu';
    root.classList.toggle('menu-open', open);
    JA.lockScroll(open);
    inertTargets.forEach((el) => { if (el) el.inert = open; });
    if (open) {
      menu.hidden = false;
      requestAnimationFrame(() => requestAnimationFrame(() => menu.classList.add('is-open')));
      $('a', menu).focus({ preventScroll: true });
    } else {
      menu.classList.remove('is-open');
      menuTimer = setTimeout(() => { menu.hidden = true; }, 500);
      if (returnFocus) menuToggle.focus({ preventScroll: true });
    }
  }
  menuToggle.addEventListener('click', () => setMenu(!menuOpen));
  $$('a', menu).forEach((a) => a.addEventListener('click', (e) => {
    const href = a.getAttribute('href');
    setMenu(false, { returnFocus: false });
    if (href.startsWith('#')) { e.preventDefault(); requestAnimationFrame(() => JA.scrollTo(href)); }
  }));
  addEventListener('keydown', (e) => { if (e.key === 'Escape' && menuOpen) setMenu(false); });
  matchMedia('(min-width: 900px)').addEventListener('change', (e) => { if (e.matches) setMenu(false, { returnFocus: false }); });

  /* In-page links go through JA.scrollTo so Lenis and the camera stay in sync */
  document.addEventListener('click', (e) => {
    const a = e.target.closest('a[href^="#"]');
    if (!a || a.closest('[data-menu]') || a.hasAttribute('data-subscribe-open') || a.classList.contains('skip-link') || e.defaultPrevented) return;
    const href = a.getAttribute('href');
    if (href.length < 2 || !$(href)) return;
    e.preventDefault();
    if (menuOpen) setMenu(false, { returnFocus: false });
    requestAnimationFrame(() => JA.scrollTo(href));
  });

  /* Close a dialog from its backdrop only for a clean single click that both started and ended there
     (a double-click on the opener, or a text drag released outside the card, must not close it). */
  const closeOnBackdrop = (d, close) => {
    let downOnBackdrop = false;
    d.addEventListener('pointerdown', (e) => { downOnBackdrop = e.target === d; });
    d.addEventListener('click', (e) => { if (e.target === d && downOnBackdrop && e.detail < 2) close(); });
  };

  /* ---------- Book dialog ---------- */
  const dialog = $('[data-book-dialog]');
  let bookClosing = false;
  const dlg = {
    box: $('.dlg', dialog),
    cover: $('[data-dlg-cover]', dialog),
    status: $('[data-dlg-status]', dialog),
    title: $('[data-dlg-title]', dialog),
    tagline: $('[data-dlg-tagline]', dialog),
    text: $('[data-dlg-text]', dialog),
    facts: $('[data-dlg-facts]', dialog),
    actions: $('[data-dlg-actions]', dialog)
  };
  let closeTimer;

  const el = (tag, props = {}, children = []) => {
    const node = Object.assign(document.createElement(tag), props);
    children.forEach((c) => node.append(c));
    return node;
  };

  JA.openBook = function openBook(id) {
    const book = JA.BOOKS[id];
    if (!book) return;
    clearTimeout(closeTimer);

    dlg.cover.replaceChildren();
    const detail = { id, mount: dlg.cover, handled: false };
    dispatchEvent(new CustomEvent('ja:book-open', { detail }));
    if (!detail.handled) {
      const source = $(`.book[data-book-id="${id}"] .cover`);
      if (source) dlg.cover.append(source.cloneNode(true));
    }

    dlg.status.textContent = book.status;
    dlg.title.textContent = book.title;
    dlg.tagline.textContent = book.tagline ? `“${book.tagline}”` : '';
    dlg.text.replaceChildren(...book.text.map((t) => el('p', { textContent: t })));
    dlg.facts.replaceChildren(...book.facts.map(([k, v]) =>
      el('div', {}, [el('dt', { textContent: k }), el('dd', { textContent: v })])));
    dlg.actions.replaceChildren(...book.actions.map((a) => {
      const link = el('a', { className: `btn ${a.primary ? 'btn-ink' : 'btn-ghost'}`, href: a.href },
        [el('span', { textContent: a.label })]);
      if (a.external) { link.target = '_blank'; link.rel = 'noopener'; }
      else if (a.href.startsWith('#')) {
        link.addEventListener('click', (e) => {
          e.preventDefault();
          e.stopPropagation();
          JA.closeBook(() => (a.href === '#letters' ? JA.openSubscribe() : JA.scrollTo(a.href)));
        });
      }
      return link;
    }));

    bookClosing = false;
    if (!dialog.open) {
      dialog.showModal();
      JA.lockScroll(true);
    }
    dlg.box.scrollTop = 0;
    requestAnimationFrame(() => requestAnimationFrame(() => {
      if (dialog.open && !bookClosing) dialog.classList.add('is-open');
    }));
  };

  JA.closeBook = function closeBook(after) {
    if (!dialog.open || bookClosing) return;
    bookClosing = true;
    dialog.classList.remove('is-open');
    const finish = () => {
      bookClosing = false;
      dialog.close();
      JA.lockScroll(false);
      dispatchEvent(new Event('ja:book-close'));
      if (typeof after === 'function') after();
    };
    if (JA.reduceMotion()) finish();
    else closeTimer = setTimeout(finish, 420);
  };

  document.addEventListener('click', (e) => {
    const trigger = e.target.closest('[data-book]');
    if (trigger) JA.openBook(trigger.dataset.book);
  });
  $('[data-dialog-close]', dialog).addEventListener('click', () => JA.closeBook());
  dialog.addEventListener('cancel', (e) => { e.preventDefault(); JA.closeBook(); });
  closeOnBackdrop(dialog, () => JA.closeBook());

  /* ---------- Newsletter ----------
     Mock: validates, then hands off to beehiiv's sign-up page to confirm.
     Going live: swap in beehiiv's official embed form (see README). */
  $$('[data-subscribe]').forEach((form) => {
    const input = $('input[type="email"]', form);
    const note = $('[data-form-note]', form);
    const defaultNote = note.textContent;
    const emailOK = (v) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v);

    input.addEventListener('input', () => {
      if (form.classList.contains('is-error') && emailOK(input.value.trim())) {
        form.classList.remove('is-error');
        note.textContent = defaultNote;
      }
    });

    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const email = input.value.trim();
      if (!emailOK(email)) {
        form.classList.add('is-error');
        note.textContent = 'That email doesn’t look quite right. Mind checking it?';
        input.focus();
        return;
      }
      form.classList.remove('is-error');
      form.classList.add('is-sent');
      note.textContent = 'Almost there. Finish on the page that just opened, then check your inbox.';
      dispatchEvent(new CustomEvent('ja:subscribed', { detail: { button: $('button', form) } }));
      window.open(JA.NEWSLETTER_URL, '_blank', 'noopener');
    });
  });

  /* ---------- Subscribe popup (the letter, centered over a textured veil) ---------- */
  const subDialog = $('[data-sub-dialog]');
  let subTimer;
  let subClosing = false;
  JA.openSubscribe = function openSubscribe() {
    if (!subDialog) return JA.scrollTo('#letters');
    if (menuOpen) setMenu(false, { returnFocus: false });
    clearTimeout(subTimer);
    subClosing = false;
    if (!subDialog.open) {
      subDialog.showModal();
      JA.lockScroll(true);
    }
    requestAnimationFrame(() => requestAnimationFrame(() => {
      if (!subDialog.open || subClosing) return;
      subDialog.classList.add('is-open');
      if (JA.finePointer.matches) $('input[type="email"]', subDialog)?.focus({ preventScroll: true });
    }));
  };
  JA.closeSubscribe = function closeSubscribe() {
    if (!subDialog || !subDialog.open || subClosing) return;
    subClosing = true;
    subDialog.classList.remove('is-open');
    const finish = () => { subClosing = false; subDialog.close(); JA.lockScroll(false); };
    if (JA.reduceMotion()) finish();
    else subTimer = setTimeout(finish, 420);
  };
  if (subDialog) {
    $('[data-sub-close]', subDialog).addEventListener('click', () => JA.closeSubscribe());
    subDialog.addEventListener('cancel', (e) => { e.preventDefault(); JA.closeSubscribe(); });
    closeOnBackdrop(subDialog, () => JA.closeSubscribe());
  }
  document.addEventListener('click', (e) => {
    const trigger = e.target.closest('[data-subscribe-open]');
    if (!trigger) return;
    e.preventDefault();
    JA.openSubscribe();
  });

  /* footer year */
  $$('[data-year]').forEach((n) => { n.textContent = new Date().getFullYear(); });

  /* design controls: only while previewing locally (or with ?design in the URL) */
  if (/^(localhost|127\.0\.0\.1)$/.test(location.hostname) || new URLSearchParams(location.search).has('design')) {
    const s = document.createElement('script');
    s.src = 'assets/js/controls.js';
    s.defer = true;
    document.body.append(s);
  }
})();
