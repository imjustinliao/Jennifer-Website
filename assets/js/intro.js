/* intro.js: owned by the intro agent.
   First-visit intro. The <head> script decides whether it runs (html.intro-on) and keeps a 6s safety net.
   This file plays it, lets any input skip it, and always cleans up the same way:
   exactly one scroll lock and one unlock, the overlay removed from the page, 'ja:intro-done' sent once. */
(() => {
  'use strict';

  const root = document.documentElement;
  const intro = document.querySelector('[data-intro]');
  if (!intro) return;

  /* Not running (seen this session, ?nointro, reduced motion, or the safety net already fired) */
  if (!root.classList.contains('intro-on')) { intro.remove(); return; }

  const JA = window.JA || {};
  const reduced = () => root.classList.contains('reduce-motion');

  const HOLD = 1850;        // play start → exit begins
  const EXIT = 850;         // the fly-through
  const EXIT_FAST = 560;    // when skipped
  const FONT_WAIT = 600;    // max wait for Caveat before writing her name
  const DEADLINE = 6000 - 250; // stay inside the head script's safety net
  const SKIP_EVENTS = ['pointerdown', 'keydown', 'wheel', 'touchstart'];

  let state = 'waiting'; // waiting → playing → leaving → done
  let locked = false;
  let externalDone = false;
  let timers = [];
  const later = (fn, ms) => { timers.push(setTimeout(fn, Math.max(0, ms))); };
  const clearTimers = () => { timers.forEach(clearTimeout); timers = []; };

  function lock() {
    if (locked || typeof JA.lockScroll !== 'function') return;
    locked = true;
    JA.lockScroll(true);
  }
  function unlock() {
    if (!locked) return;
    locked = false;
    JA.lockScroll(false);
  }

  /* Shared teardown for both endings (ours, or the safety net's) */
  function cleanup() {
    state = 'done';
    clearTimers();
    mo.disconnect();
    SKIP_EVENTS.forEach((t) => removeEventListener(t, skip, true));
    removeEventListener('ja:intro-done', onExternalDone);
    removeEventListener('ja:design', onDesign);
    try { sessionStorage.setItem('ja-intro-seen', '1'); } catch (e) { /* private mode */ }
    unlock();
    intro.remove();
  }

  function finish() {
    if (state === 'done') return;
    mo.disconnect(); // our own class change is not the safety net
    root.classList.remove('intro-on', 'intro-leaving');
    root.classList.add('intro-done');
    cleanup();
    dispatchEvent(new Event('ja:intro-done'));
  }

  /* The head script's safety net (or anything else) removed .intro-on first: match it */
  function onExternalDone() { externalDone = true; }
  const mo = new MutationObserver(() => {
    if (state === 'done' || root.classList.contains('intro-on')) return;
    root.classList.remove('intro-leaving');
    root.classList.add('intro-done');
    const announce = !externalDone;
    cleanup();
    if (announce) dispatchEvent(new Event('ja:intro-done'));
  });

  function leave(fast) {
    if (state === 'leaving' || state === 'done') return;
    state = 'leaving';
    clearTimers();
    const ms = reduced() ? 400 : fast ? EXIT_FAST : EXIT;
    intro.style.setProperty('--exit', ms + 'ms');
    intro.classList.add('is-leaving');
    root.classList.add('intro-leaving'); // lets the hero entrance start under the clearing cloud
    later(finish, ms + 40);
  }

  function skip() { leave(true); }

  function onDesign() { if (reduced() && state !== 'leaving') leave(true); }

  function play() {
    if (state !== 'waiting') return;
    state = 'playing';

    if (!reduced()) {
      /* the sparkle ignites where her name will be written, then rises to crown it */
      const spark = intro.querySelector('.intro-spark');
      const name = intro.querySelector('.intro-name');
      if (spark && name) {
        const s = spark.getBoundingClientRect();
        const n = name.getBoundingClientRect();
        spark.style.setProperty('--rise', Math.round(n.top + n.height / 2 - (s.top + s.height / 2)) + 'px');
      }
    }
    intro.classList.add('is-playing');

    const hold = reduced() ? 1200 : Math.min(HOLD, DEADLINE - performance.now() - EXIT - 60);
    if (hold < 500) later(skip, 250);
    else later(() => leave(false), hold);
  }

  /* Wait (briefly) for the handwriting font so the name never writes in a fallback face */
  function whenFontsReady(cb) {
    let called = false;
    const go = () => { if (!called) { called = true; cb(); } };
    try {
      if (!document.fonts || document.fonts.check('700 40px Caveat')) { go(); return; }
      Promise.all([document.fonts.load('700 40px Caveat'), document.fonts.load('16px "Special Elite"')]).then(go, go);
    } catch (e) { go(); return; }
    later(go, Math.min(FONT_WAIT, DEADLINE - performance.now() - HOLD - EXIT));
  }

  /* Loaded too late to animate inside the safety net: end cleanly right now */
  if (DEADLINE - performance.now() < EXIT_FAST + 150) {
    finish();
    return;
  }

  mo.observe(root, { attributes: true, attributeFilter: ['class'] });
  addEventListener('ja:intro-done', onExternalDone);
  addEventListener('ja:design', onDesign);
  SKIP_EVENTS.forEach((t) => addEventListener(t, skip, { capture: true, passive: true }));
  lock();
  whenFontsReady(play);
})();
