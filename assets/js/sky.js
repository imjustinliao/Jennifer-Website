/* The sky (owner: sky agent). One fixed, living sky behind the whole page.

   How it works
   - Each element with data-sky="<zone>" marks a stretch of the page. As the reader scrolls,
     the sky cross-fades between neighbouring zones (dawn, golden, rose, dusk, twilight, night).
     Only opacity changes on pre-built gradient layers, so the GPU just composites.
   - Clouds are painted once into small canvases (lazily, per zone) and only moved with
     transforms. Their slow drift is a CSS animation; scroll, pointer and dive offsets come
     from this loop.
   - One canvas draws the stars, the moon, shooting stars and floating bokeh motes. How many stars
     show, how bright they are and how often stars shoot all follow a "night factor"
     (0 golden hour .. 1 night). Motes are warm dust at golden hour, pink/lilac at dusk and twilight.
   - Lite tier (html.perf-lite / JA.perf === 'lite'): half the stars, canvas at DPR 1 and 30fps,
     no motes, and cloud/aurora drift frozen (sky.css).
   - Night rises from behind the footer: .sky-night is placed at the footer and scrolls with it,
     so footer text always sits on dark sky (footer colours flip in sky.css under html.sky-on).

   Shared contract
     reads   JA.dive   0..1, written by camera.js every frame while the hero dives
     writes  JA.sky = { zone, night, p, progress, weights, refresh() }
     event   'ja:sky-zone' { zone } when the dominant zone changes (also html[data-sky-zone])
*/
(() => {
  'use strict';

  const JA = (window.JA = window.JA || {});
  const root = document.documentElement;
  const sky = document.querySelector('[data-sky-root]');
  const canvas = document.querySelector('[data-sparkles]');
  if (!sky || !canvas) return;
  const ctx = canvas.getContext('2d');
  const nightEl = document.querySelector('[data-sky-night]');
  const sunEl = sky.querySelector('[data-sky-sun]');
  const auroraEl = sky.querySelector('[data-sky-aurora]');
  const cloudBox = sky.querySelector('[data-sky-clouds]');

  /* ---------- helpers ---------- */
  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
  const rand = (a, b) => a + Math.random() * (b - a);
  const reduce = () => root.classList.contains('reduce-motion');
  const finePointer = matchMedia('(hover: hover) and (pointer: fine)');
  const cssNum = (name, fallback) => {
    const v = parseFloat(getComputedStyle(root).getPropertyValue(name));
    return Number.isFinite(v) ? v : fallback;
  };
  const seeded = (seed) => () => { // mulberry32: same cloud shapes on every visit
    seed = (seed + 0x6D2B79F5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const idle = window.requestIdleCallback || ((fn) => setTimeout(fn, 250));

  /* ---------- the journey ---------- */
  const ZONES = ['dawn', 'golden', 'rose', 'dusk', 'twilight', 'night'];
  const NIGHT = { dawn: 0.14, golden: 0.04, rose: 0.18, dusk: 0.42, twilight: 0.74, night: 1 };
  const zoneEl = {};
  ZONES.forEach((z) => { zoneEl[z] = sky.querySelector(`[data-zone="${z}"]`); });

  /* Cloud shading per zone: [lit top, underside] */
  const TINT = {
    dawn: ['rgba(255,251,248,.5)', 'rgba(214,186,224,.72)'],
    golden: ['rgba(255,236,204,.62)', 'rgba(240,170,162,.6)'],
    rose: ['rgba(255,248,246,.5)', 'rgba(230,172,190,.62)'],
    dusk: ['rgba(253,244,252,.5)', 'rgba(184,162,212,.66)'],
    twilight: ['rgba(255,228,240,.6)', 'rgba(166,142,200,.62)'],
    night: ['rgba(214,198,236,.5)', 'rgba(104,88,150,.7)']
  };
  /* [kind, left %, top %, width vw, depth 0..1, opacity, drift vw, drift seconds, seed] */
  const CLOUDS = {
    dawn: [
      ['puff', -6, 10, 36, 0.35, 0.8, 3, 84, 11],
      ['puff', 64, 34, 30, 0.55, 0.72, 4, 96, 12],
      ['puff', -14, 62, 50, 0.9, 0.92, 4, 100, 13],
      ['puff', 58, 68, 48, 1, 0.92, 5, 88, 14]
    ],
    golden: [
      ['streak', -12, 14, 62, 0.4, 0.62, 4, 110, 21],
      ['streak', 46, 32, 58, 0.6, 0.6, 5, 120, 22],
      ['streak', -6, 58, 72, 0.85, 0.56, 4, 104, 23],
      ['puff', 54, 76, 52, 1, 0.78, 4, 92, 24]
    ],
    rose: [
      ['puff', -8, 18, 38, 0.4, 0.74, 3, 90, 31],
      ['puff', 66, 42, 34, 0.6, 0.7, 4, 100, 32],
      ['puff', 6, 72, 54, 1, 0.86, 5, 96, 33]
    ],
    dusk: [
      ['streak', 54, 12, 56, 0.45, 0.56, 4, 120, 41],
      ['streak', -14, 38, 62, 0.65, 0.5, 5, 112, 42],
      ['puff', 44, 70, 56, 1, 0.72, 4, 96, 43]
    ],
    twilight: [
      ['wisp', -8, 16, 64, 0.5, 0.55, 4, 130, 51],
      ['wisp', 42, 50, 60, 0.7, 0.45, 5, 120, 52],
      ['puff', -10, 76, 50, 1, 0.5, 4, 100, 53]
    ],
    night: [
      ['wisp', 30, 10, 70, 0.5, 0.4, 4, 140, 61],
      ['wisp', -20, 30, 60, 0.7, 0.32, 5, 130, 62]
    ]
  };

  /* ---------- state ---------- */
  let W = 0, H = 0, DPR = 1, vh = innerHeight, docH = 0;
  let sections = [], bounds = [], secBy = {};
  let moteT = 0, moteY = -1;
  let stars = [], motes = [], sprites = null, moon = null, shooting = null, lastShot = 0, shotWait = 1;
  // performance tier (main.js): 'lite' = half the stars, canvas at DPR 1 and 30fps, no motes, frozen aurora
  const lite = () => JA.perf === 'lite' || root.classList.contains('perf-lite');
  let diveTop = 0, diveH = 0, diveSeen = false, lastDive = 0, lastY = -1, frameNo = 0;
  let running = false, raf = 0, pending = false, lastT = 0;
  const ptr = { x: 0, y: 0, tx: 0, ty: 0 };
  const weights = {};
  ZONES.forEach((z) => { weights[z] = z === 'dawn' ? 1 : 0; });
  const state = (JA.sky = {
    zone: 'dawn', night: NIGHT.dawn, p: 0, progress: 0, weights,
    refresh() { measure(); requestRender(); }
  });

  /* ---------- measuring the page ---------- */
  const docTop = (el) => { let y = 0; for (let n = el; n; n = n.offsetParent) y += n.offsetTop; return y; };
  const diveEl = () => document.querySelector('[data-dive]');

  function measure() {
    vh = innerHeight;
    sections = Array.from(document.querySelectorAll('[data-sky]'))
      .filter((el) => ZONES.includes(el.dataset.sky))
      .map((el) => {
        const box = el.closest('[data-dive]') || el; // the hero's stretch is its whole dive track
        const top = docTop(box);
        const pad = parseFloat(getComputedStyle(box).paddingTop) || 0;
        return { name: el.dataset.sky, top, bottom: top + box.offsetHeight, pad };
      })
      .sort((a, b) => a.top - b.top);
    secBy = {};
    sections.forEach((s, i) => {
      // scroll position where this stretch's middle crosses the viewport centre (the first: the top)
      s.ref = i === 0 ? 0 : (s.top + s.bottom) / 2 - vh / 2;
      secBy[s.name] = s;
    });
    bounds = [];
    for (let i = 0; i < sections.length - 1; i++) {
      const a = sections[i], b = sections[i + 1];
      if (b.name === 'night' && i === sections.length - 2) {
        // the footer is too short to reach the viewport centre: night follows how much of it is revealed
        bounds.push({ reveal: true, top: b.top, span: Math.max(160, Math.min(b.bottom - b.top, vh * 0.6)) });
      } else {
        const w = Math.max(80, Math.min(vh * 0.55, (a.bottom - a.top) / 2, (b.bottom - b.top) / 2));
        bounds.push({ at: (a.bottom + b.top) / 2, w });
      }
    }
    docH = Math.max(root.scrollHeight, document.body.scrollHeight);
    const d = diveEl();
    if (d) { diveTop = docTop(d); diveH = d.offsetHeight; }
    placeNight();
    measureClouds();
  }

  function placeNight() {
    const foot = secBy.night;
    if (!nightEl || !foot) { root.classList.remove('sky-on'); return; }
    const feather = Math.round(vh * 0.6);
    const top = Math.round(foot.top - feather);
    const height = Math.floor(foot.bottom - top);
    const css = `top:${top}px;height:${height}px;--feather:${feather}px`;
    if (nightEl.style.cssText !== css) nightEl.style.cssText = css;
    root.classList.add('sky-on');
  }

  /* ---------- where we are in the journey ---------- */
  function computeState(y) {
    for (const z of ZONES) weights[z] = 0;
    const n = sections.length;
    if (!n) { weights.dawn = 1; return { a: 'dawn', b: 'dawn', f: 0 }; }
    const probe = y + vh * 0.5;
    let p = 0;
    for (const b of bounds) {
      p += b.reveal ? smooth(0, 1, (y + vh - b.top) / b.span) : smooth(b.at - b.w, b.at + b.w, probe);
    }
    const i = Math.min(n - 1, Math.floor(p));
    const f = i >= n - 1 ? 0 : p - i;
    const a = sections[i].name, b = sections[Math.min(n - 1, i + 1)].name;
    weights[a] += 1 - f;
    weights[b] += f;
    let night = 0;
    for (const z of ZONES) night += weights[z] * NIGHT[z];
    state.p = p;
    state.night = night;
    state.progress = clamp(y / Math.max(1, docH - vh));
    const zone = f < 0.5 ? a : b;
    if (zone !== state.zone) {
      state.zone = zone;
      root.dataset.skyZone = zone;
      dispatchEvent(new CustomEvent('ja:sky-zone', { detail: { zone } }));
    }
    return { a, b, f };
  }

  /* camera.js writes JA.dive while the hero is pinned. If it drops back to 0 once the pin lets go,
     hold the "flown through" state so the clouds don't snap back. */
  function readDive(y) {
    const d = typeof JA.dive === 'number' && Number.isFinite(JA.dive) ? clamp(JA.dive) : 0;
    if (d > 0) { diveSeen = true; return d; }
    if (diveSeen && diveH > vh * 1.3 && y > diveTop + diveH - vh - 2) return 1;
    return 0;
  }

  /* ---------- gradients, sun, aurora ---------- */
  const zoneMem = {};
  function setLayer(el, mem, opacity, transform) {
    const show = opacity > 0.002;
    if (show !== mem.show) {
      mem.show = show;
      el.style.display = show ? 'block' : 'none';
      el.style.willChange = show ? 'opacity, transform' : '';
    }
    if (!show) return;
    const o = opacity > 0.998 ? 1 : Math.round(opacity * 1000) / 1000;
    if (o !== mem.o) { mem.o = o; el.style.opacity = o; }
    if (transform !== mem.t) { mem.t = transform; el.style.transform = transform; }
  }

  function paintZones(a, b, f, dive) {
    const aBelow = ZONES.indexOf(a) <= ZONES.indexOf(b);
    for (const z of ZONES) {
      const el = zoneEl[z];
      if (!el) continue;
      let o = 0;
      if (z === a && z === b) o = 1;
      else if (z === a) o = aBelow ? 1 : 1 - f;
      else if (z === b) o = aBelow ? f : 1;
      const t = z === 'dawn' && dive > 0 ? `scale(${(1 + 0.08 * dive).toFixed(4)})` : 'none';
      setLayer(el, zoneMem[z] || (zoneMem[z] = {}), o, t);
    }
  }

  const sunMem = {}, auroraMem = {};
  function paintGlows(y, still) {
    if (sunEl) {
      const g = secBy.golden;
      const sink = still || !g ? 0 : (0.5 + 0.5 * Math.tanh((y - g.ref) / (vh * 1.4))) * vh * 0.16 - vh * 0.04;
      setLayer(sunEl, sunMem, clamp(weights.golden + 0.35 * weights.rose), `translate3d(0,${sink.toFixed(1)}px,0)`);
    }
    if (auroraEl) setLayer(auroraEl, auroraMem, clamp(0.75 * weights.dusk + weights.twilight + 0.5 * weights.night), 'none');
  }

  /* ---------- clouds ---------- */
  const sets = {};
  function buildCloudSets() {
    if (!cloudBox) return;
    for (const z of ZONES) {
      const el = document.createElement('div');
      el.className = 'sky-cloudset';
      el.style.display = 'none';
      cloudBox.append(el);
      sets[z] = { el, items: [], painted: false, shown: false };
    }
  }

  function paintCloud(kind, tint, seed, width) {
    const aspect = kind === 'puff' ? 2.1 : kind === 'streak' ? 4.6 : 6.5;
    const cw = Math.round(width);
    const ch = Math.max(24, Math.round(cw / aspect));
    const c = document.createElement('canvas');
    c.width = cw;
    c.height = ch;
    const g = c.getContext('2d');
    const R = seeded(seed * 9973);
    const blob = (x, y, r, a, sx = 1) => {
      g.save();
      g.translate(x, y);
      g.scale(sx, 1);
      const grd = g.createRadialGradient(0, 0, 0, 0, 0, r);
      grd.addColorStop(0, `rgba(255,255,255,${a})`);
      grd.addColorStop(0.5, `rgba(255,255,255,${a * 0.6})`);
      grd.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = grd;
      g.beginPath();
      g.arc(0, 0, r, 0, Math.PI * 2);
      g.fill();
      g.restore();
    };
    if (kind === 'puff') { // cumulus: overlapping soft blobs on a flat base, tallest in the middle
      const n = 18;
      for (let i = 0; i < n; i++) {
        const u = (i + 0.5 + (R() - 0.5) * 0.8) / n;
        const hump = Math.sin(Math.PI * u);
        const r = ch * (0.14 + 0.26 * hump * (0.6 + 0.4 * R()));
        blob(cw * (0.1 + 0.8 * u), ch * 0.74 - r * (0.3 + 0.55 * R()) * hump, r, 0.5 + 0.4 * R());
      }
      for (let i = 0; i < 4; i++) blob(cw * (0.25 + 0.5 * R()), ch * 0.76, ch * 0.2, 0.35, 2.6);
    } else { // streak (cirrus at golden hour, stratus at dusk) or wisp (thin, high, at night)
      const wisp = kind === 'wisp';
      const n = wisp ? 9 : 12;
      for (let i = 0; i < n; i++) {
        const u = i / (n - 1);
        const x = cw * (0.12 + 0.76 * u + (R() - 0.5) * 0.05);
        const y = ch * (0.5 + Math.sin(u * Math.PI * 1.4 + seed) * 0.12 + (R() - 0.5) * 0.14);
        const r = ch * (wisp ? 0.16 + 0.12 * R() : 0.2 + 0.16 * R());
        blob(x, y, r, (wisp ? 0.3 : 0.38) + 0.32 * R(), wisp ? 4 + 3 * R() : 2.2 + 1.8 * R());
      }
    }
    // light from above, tinted underside
    g.globalCompositeOperation = 'source-atop';
    const sh = g.createLinearGradient(0, 0, 0, ch);
    sh.addColorStop(0, tint[0]);
    sh.addColorStop(0.42, 'rgba(255,255,255,0)');
    sh.addColorStop(1, tint[1]);
    g.fillStyle = sh;
    g.fillRect(0, 0, cw, ch);
    // feather every edge so a sprite never shows a hard border
    g.globalCompositeOperation = 'destination-in';
    const fx = g.createLinearGradient(0, 0, cw, 0);
    fx.addColorStop(0, 'rgba(0,0,0,0)'); fx.addColorStop(0.14, '#000'); fx.addColorStop(0.86, '#000'); fx.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = fx;
    g.fillRect(0, 0, cw, ch);
    const fy = g.createLinearGradient(0, 0, 0, ch);
    fy.addColorStop(0, 'rgba(0,0,0,0)'); fy.addColorStop(0.1, '#000'); fy.addColorStop(0.8, '#000'); fy.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = fy;
    g.fillRect(0, 0, cw, ch);
    return c;
  }

  function paintSet(z) {
    const set = sets[z];
    if (!set || set.painted) return;
    set.painted = true;
    const scale = Math.min(2, window.devicePixelRatio || 1) * 0.5; // clouds are soft: half resolution is plenty
    const mobile = innerWidth < 768;
    (CLOUDS[z] || []).forEach(([kind, x, y, w, depth, o, drift, dur, seed]) => {
      const el = document.createElement('div');
      el.className = 'sky-cloud';
      el.style.cssText = `--x:${x}%;--y:${y}%;--w:${w}vw;--drift:${drift}vw;--dur:${dur}s;--delay:${-((seed * 7.3) % dur).toFixed(1)}s;opacity:0`;
      const art = paintCloud(kind, TINT[z], seed, clamp((w / 100) * innerWidth * (mobile ? 1.6 : 1) * scale, 140, 760));
      el.append(art);
      set.el.append(el);
      set.items.push({ el, x, y, w, depth, o, aspect: art.width / art.height, cx: 0, cy: 0, t: '', op: -1 });
    });
    measureClouds(z);
  }

  function measureClouds(only) {
    const k = innerWidth < 768 ? 1.6 : 1;
    for (const z of only ? [only] : ZONES) {
      const set = sets[z];
      if (!set) continue;
      for (const c of set.items) {
        const wpx = (c.w / 100) * innerWidth * k;
        c.cx = (c.x / 100) * W + wpx / 2;
        c.cy = (c.y / 100) * H + wpx / c.aspect / 2;
      }
    }
  }

  function paintClouds(y, dive, still) {
    const W2 = W / 2, H2 = H / 2;
    for (const z of ZONES) {
      const set = sets[z];
      if (!set) continue;
      const w = weights[z];
      const show = w > 0.002;
      if (show && !set.painted) paintSet(z);
      if (show !== set.shown) { set.shown = show; set.el.style.display = show ? '' : 'none'; }
      if (!show) continue;
      const sec = secBy[z];
      // bounded parallax: a zone's clouds rise slowly past you while you read it
      const rise = still || !sec ? 0 : -Math.tanh((y - sec.ref) / (vh * 1.6)) * vh * 0.14;
      for (const c of set.items) {
        let tx = 0, ty = rise * c.depth, s = 1, fade = 1;
        if (!still) { tx -= ptr.x * c.depth * 26; ty -= ptr.y * c.depth * 16; }
        if (z === 'dawn' && dive > 0) { // fly forward: near clouds swell fastest and slide out past the edges
          s = 1 + Math.pow(dive, 1.35) * c.depth * 2.4;
          tx += (c.cx - W2) * (s - 1);
          ty += (c.cy - H2) * (s - 1);
          fade = 1 - smooth(0.45, 0.95, dive * (0.55 + c.depth * 0.6));
        }
        const t = `translate3d(${tx.toFixed(1)}px,${ty.toFixed(1)}px,0)${s !== 1 ? ` scale(${s.toFixed(4)})` : ''}`;
        if (t !== c.t) { c.t = t; c.el.style.transform = t; }
        const op = Math.round(c.o * w * fade * 1000) / 1000;
        if (op !== c.op) { c.op = op; c.el.style.opacity = op; }
      }
    }
  }

  /* ---------- canvas: sprites, stars, moon ---------- */
  const TINTS = ['255,252,248', '255,226,236', '255,238,214', '236,226,255'];
  const STROKES = TINTS.map((t) => `rgb(${t})`);

  function makeSprites() {
    const dot = (t) => {
      const s = 48, r = s / 2;
      const c = document.createElement('canvas');
      c.width = c.height = s;
      const g = c.getContext('2d');
      const gr = g.createRadialGradient(r, r, 0, r, r, r);
      gr.addColorStop(0, `rgba(${t},1)`);
      gr.addColorStop(0.16, `rgba(${t},.9)`);
      gr.addColorStop(0.3, `rgba(${t},.26)`);
      gr.addColorStop(1, `rgba(${t},0)`);
      g.fillStyle = gr;
      g.fillRect(0, 0, s, s);
      return c;
    };
    const sparkle = (t) => { // the four-point sparkle from her highlight covers
      const s = 128, r = s / 2, arm = r * 0.78, k = arm * 0.15;
      const c = document.createElement('canvas');
      c.width = c.height = s;
      const g = c.getContext('2d');
      const gr = g.createRadialGradient(r, r, 0, r, r, r);
      gr.addColorStop(0, `rgba(${t},.5)`);
      gr.addColorStop(0.32, `rgba(${t},.13)`);
      gr.addColorStop(1, `rgba(${t},0)`);
      g.fillStyle = gr;
      g.fillRect(0, 0, s, s);
      g.translate(r, r);
      g.beginPath();
      g.moveTo(0, -arm);
      g.quadraticCurveTo(k, -k, arm, 0);
      g.quadraticCurveTo(k, k, 0, arm);
      g.quadraticCurveTo(-k, k, -arm, 0);
      g.quadraticCurveTo(-k, -k, 0, -arm);
      g.closePath();
      g.fillStyle = `rgb(${t})`;
      g.fill();
      return c;
    };
    const bokeh = (t) => { // an out-of-focus disc: soft body, slightly brighter rim
      const s = 64, r = s / 2;
      const c = document.createElement('canvas');
      c.width = c.height = s;
      const g = c.getContext('2d');
      const gr = g.createRadialGradient(r, r, 0, r, r, r);
      gr.addColorStop(0, `rgba(${t},.5)`);
      gr.addColorStop(0.62, `rgba(${t},.4)`);
      gr.addColorStop(0.84, `rgba(${t},.58)`);
      gr.addColorStop(1, `rgba(${t},0)`);
      g.fillStyle = gr;
      g.fillRect(0, 0, s, s);
      return c;
    };
    sprites = { dot: TINTS.map(dot), sparkle: TINTS.map(sparkle), bokeh: MOTE_TINTS.map(bokeh) };
  }

  /* Floating motes: warm dust in the golden light, pink and lilac bokeh at dusk and twilight */
  const MOTE_TINTS = ['255,240,214', '255,233,243', '241,233,255'];
  const MOTE_ZONE = { // how visible each tint is per zone
    dawn: [0.15, 0.25, 0.2], golden: [0.55, 0.2, 0], rose: [0.15, 0.35, 0.15],
    dusk: [0.1, 0.8, 0.75], twilight: [0, 0.95, 1], night: [0, 0.4, 0.5]
  };
  function seedMotes() {
    motes = [];
    if (lite()) return;
    const density = clamp(cssNum('--sparkle-density', 1), 0, 3);
    const count = Math.round(clamp((W * H) / 38000, 12, 34) * Math.min(1.5, density));
    for (let i = 0; i < count; i++) {
      const depth = rand(0.3, 1);
      motes.push({
        x: Math.random() * W, y: Math.random() * H,
        r: lerp(5, 20, depth) * rand(0.8, 1.2), // nearer motes are bigger
        depth, tint: i % 3, a: rand(0.35, 1),
        vx: rand(-5, 5), vy: -rand(3, 11) * depth, // rising, slowly
        sway: rand(8, 26), period: rand(9, 17), phase: Math.random() * Math.PI * 2
      });
    }
  }

  function buildMoon() {
    const R = clamp(Math.min(W, H) * 0.03, 14, 28);
    const G = R * 5;
    const glow = document.createElement('canvas');
    glow.width = glow.height = Math.ceil(G * 2 * DPR);
    let g = glow.getContext('2d');
    g.scale(DPR, DPR);
    const rg = g.createRadialGradient(G, G, 0, G, G, G);
    rg.addColorStop(0, 'rgba(255,250,246,.7)');
    rg.addColorStop(0.2, 'rgba(255,240,240,.42)');
    rg.addColorStop(0.45, 'rgba(255,228,236,.14)');
    rg.addColorStop(1, 'rgba(255,228,236,0)');
    g.fillStyle = rg;
    g.fillRect(0, 0, G * 2, G * 2);

    const D = R * 2 + 4, c = D / 2;
    const disc = document.createElement('canvas');
    disc.width = disc.height = Math.ceil(D * DPR);
    g = disc.getContext('2d');
    g.scale(DPR, DPR);
    g.fillStyle = 'rgba(255,246,244,.14)'; // earthshine: the rest of the moon, barely there
    g.beginPath();
    g.arc(c, c, R, 0, Math.PI * 2);
    g.fill();
    const lit = document.createElement('canvas');
    lit.width = lit.height = disc.width;
    const h = lit.getContext('2d');
    h.scale(DPR, DPR);
    const lg = h.createLinearGradient(c - R, c + R, c + R * 0.4, c - R * 0.4);
    lg.addColorStop(0, '#FFFFFF');
    lg.addColorStop(1, '#FCEDEA');
    h.fillStyle = lg;
    h.beginPath();
    h.arc(c, c, R, 0, Math.PI * 2);
    h.fill();
    h.globalCompositeOperation = 'destination-out'; // bite out the top right: a crescent like her 🌙
    h.beginPath();
    h.arc(c + R * 0.36, c - R * 0.3, R * 0.96, 0, Math.PI * 2);
    h.fill();
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.drawImage(lit, 0, 0);
    moon = { R, G, D, glow, disc };
  }

  function seed() {
    const density = clamp(cssNum('--sparkle-density', 1), 0, 3);
    const count = Math.round(Math.min(190, (W * H) / 7600) * density * (lite() ? 0.5 : 1));
    stars = [];
    for (let i = 0; i < count; i++) {
      const big = Math.random() < 0.11;
      stars.push({
        x: Math.random() * W,
        y: Math.pow(Math.random(), 1.2) * H,
        r: big ? rand(4.5, 8.5) : rand(0.7, 1.7),
        big,
        tau: Math.random(), // shows once the night factor passes this
        phase: Math.random() * Math.PI * 2,
        speed: rand(0.35, 1.05),
        depth: rand(0.15, 1),
        // warp: whole loops per dive, starting from where the star rests, so dive 1 looks exactly like dive 0
        loops: Math.random() < 0.55 ? 1 : 2,
        rest: rand(0.15, 0.85),
        tint: Math.random() < 0.6 ? 0 : Math.random() < 0.55 ? 1 : 3,
        px: 0, py: 0, pc: -1
      });
    }
    seedMotes();
  }

  /* The moon's path: a soft arc from the upper right (pale, by day) over the top to the upper left (bright, at night) */
  function moonPos(still) {
    const mobile = W < 768;
    const A = mobile ? [0.86, 0.19] : [0.83, 0.22];
    const B = mobile ? [0.2, 0.3] : [0.18, 0.26];
    const C = [0.52, 0];
    if (still) return { x: A[0] * W, y: A[1] * H };
    const P = state.progress, e = 0.5 - 0.5 * Math.cos(Math.PI * P), u = 1 - e;
    return {
      x: (u * u * A[0] + 2 * u * e * C[0] + e * e * B[0]) * W,
      y: (u * u * A[1] + 2 * u * e * C[1] + e * e * B[1]) * H
    };
  }

  function drawCanvas(t, y, dive, still) {
    ctx.clearRect(0, 0, W, H);
    const time = t / 1000;
    const night = state.night;
    const boost = still ? 0 : 0.55 * Math.sin(Math.PI * clamp(dive)); // stars light up mid-dive
    const vis = clamp(0.32 + 0.68 * night + boost);
    const bright = 0.5 + 0.5 * night + boost * 0.6;
    const cx = W / 2, cy = H / 2;
    const dDive = dive - lastDive;
    lastDive = dive;
    const warping = dive > 0.0005 && dive < 0.9995;
    const streaking = warping && Math.abs(dDive) > 0.0004;

    for (const s of stars) {
      const a0 = clamp((vis - s.tau) * 7);
      if (a0 <= 0) { s.pc = -1; continue; }
      const tw = still ? 0.75 : 0.5 + 0.5 * Math.sin(time * s.speed * 1.7 + s.phase);
      let alpha = a0 * bright * (0.28 + 0.72 * tw * tw);
      let x = s.x - ptr.x * s.depth * 12;
      let yy = s.y - ptr.y * s.depth * 8;
      let size = s.big ? s.r * (0.78 + 0.22 * tw) : s.r;
      if (warping) { // stream outward from the centre, fade, respawn near the centre, return to rest
        const u = s.rest + dive * s.loops, cyc = Math.floor(u), f = u - cyc;
        const z = (1 - 0.7 * s.rest) / (1 - 0.7 * f);
        const nx = cx + (x - cx) * z, ny = cy + (yy - cy) * z;
        alpha *= smooth(0, 0.15, f) * (1 - smooth(0.85, 1, f));
        size *= Math.max(0.6, 1 + (z - 1) * 0.3);
        if (streaking && s.pc === cyc) {
          let sx = s.px, sy = s.py;
          const len = Math.hypot(nx - sx, ny - sy);
          if (len > 90) { sx = nx - ((nx - sx) / len) * 90; sy = ny - ((ny - sy) / len) * 90; }
          ctx.globalAlpha = clamp(alpha * 0.5);
          ctx.strokeStyle = STROKES[s.tint];
          ctx.lineWidth = s.big ? 1.3 : Math.max(0.6, size * 0.9);
          ctx.beginPath();
          ctx.moveTo(sx, sy);
          ctx.lineTo(nx, ny);
          ctx.stroke();
        }
        s.px = nx; s.py = ny; s.pc = cyc;
        x = nx; yy = ny;
      } else {
        s.pc = -1;
      }
      if (alpha < 0.01 || x < -24 || x > W + 24 || yy < -24 || yy > H + 24) continue;
      ctx.globalAlpha = Math.min(1, alpha);
      const d = s.big ? size * 2.6 : size * 10;
      ctx.drawImage(s.big ? sprites.sparkle[s.tint] : sprites.dot[s.tint], x - d / 2, yy - d / 2, d, d);
    }

    // moon: pale by day, brightest at night; never behind the footer text
    if (moon) {
      let { x, y: my } = moonPos(still);
      x -= ptr.x * 7; my -= ptr.y * 5;
      let ms = 1;
      const md = dive * weights.dawn; // the dive belongs to the hero; let it go as dawn fades
      if (md > 0) { const k = 1 + md * 0.35; x = cx + (x - cx) * k; my = cy + (my - cy) * k; ms = 1 + md * 0.25; }
      const footVp = secBy.night ? secBy.night.top - y : Infinity;
      let keep = clamp((footVp - (my + moon.R * 2.4)) / (moon.R * 3));
      if (!still && W < 1000 && secBy.night && weights.night > 0) {
        // narrow screens: the letter card fills the width, so the moon settles into the
        // footer's empty top padding (left of the centred text) as night takes over
        const k = smooth(0, 1, weights.night);
        x = lerp(x, W * 0.16, k);
        my = lerp(my, footVp + secBy.night.pad * 0.5, k);
        keep = lerp(keep, 1, k);
      }
      if (keep > 0) {
        const gs = ms * (0.9 + 0.3 * night) * (still ? 1 : 1 + 0.025 * Math.sin(time * 0.7));
        const G = moon.G * gs;
        ctx.globalAlpha = (0.4 + 0.6 * night) * keep;
        ctx.drawImage(moon.glow, x - G, my - G, G * 2, G * 2);
        const D = moon.D * ms;
        ctx.globalAlpha = (0.62 + 0.38 * night) * keep;
        ctx.drawImage(moon.disc, x - D / 2, my - D / 2, D, D);
      }
    }

    // floating motes (near the camera, so they drift with the scroll and swell away in the dive)
    if (motes.length) {
      const dt = Math.min(0.1, Math.max(0, (t - moteT) / 1000));
      const dy = moteY < 0 ? 0 : y - moteY;
      moteT = t; moteY = y;
      const vis = MOTE_TINTS.map((_, k) => { let v = 0; for (const z of ZONES) v += weights[z] * MOTE_ZONE[z][k]; return v; });
      // dive: motes rush outward and fade mid-dive, and are back at rest (faded in) by its end
      const md = Math.sin(Math.PI * clamp(dive)) * weights.dawn;
      const footVp = secBy.night ? secBy.night.top - y : Infinity;
      for (const m of motes) {
        if (!still) {
          m.x += m.vx * dt;
          m.y += m.vy * dt - dy * m.depth * 0.18;
          const pad = m.r * 2;
          if (m.y < -pad) m.y += H + pad * 2; else if (m.y > H + pad) m.y -= H + pad * 2;
          if (m.x < -pad) m.x += W + pad * 2; else if (m.x > W + pad) m.x -= W + pad * 2;
        }
        let alpha = vis[m.tint] * m.a;
        if (alpha < 0.01) continue;
        let x = m.x + (still ? 0 : Math.sin(time * (6.283 / m.period) + m.phase) * m.sway - ptr.x * m.depth * 34);
        let my = m.y - (still ? 0 : ptr.y * m.depth * 22);
        let r = m.r;
        if (md > 0) {
          const k = 1 + md * 1.6 * m.depth;
          x = cx + (x - cx) * k; my = cy + (my - cy) * k; r *= k;
          alpha *= 1 - smooth(0.05, 0.4, md * m.depth);
        }
        alpha *= clamp((footVp - my - r) / 90); // never behind the footer's light text
        if (alpha < 0.01) continue;
        ctx.globalAlpha = Math.min(0.85, alpha);
        ctx.drawImage(sprites.bokeh[m.tint], x - r, my - r, r * 2, r * 2);
      }
    }

    // shooting stars: rare by day, every few seconds at night
    if (!still) {
      if (!shooting && t - lastShot > lerp(22000, 3800, Math.pow(night, 0.85)) * shotWait) {
        const fromLeft = Math.random() < 0.5, ang = rand(0.3, 0.55), speed = rand(760, 1050);
        shooting = {
          x: fromLeft ? rand(W * 0.05, W * 0.45) : rand(W * 0.55, W * 0.95),
          y: rand(H * 0.04, H * 0.34),
          vx: (fromLeft ? 1 : -1) * Math.cos(ang) * speed,
          vy: Math.sin(ang) * speed,
          born: t, life: rand(850, 1250), len: rand(110, 190)
        };
      }
      if (shooting) {
        const age = (t - shooting.born) / shooting.life;
        if (age >= 1 || age < 0) {
          shooting = null;
          lastShot = t;
          shotWait = rand(0.65, 1.35);
        } else {
          const sec = (t - shooting.born) / 1000;
          const hx = shooting.x + shooting.vx * sec, hy = shooting.y + shooting.vy * sec;
          const mag = Math.hypot(shooting.vx, shooting.vy);
          const tx = hx - (shooting.vx / mag) * shooting.len, ty = hy - (shooting.vy / mag) * shooting.len;
          const fade = Math.sin(age * Math.PI);
          const gr = ctx.createLinearGradient(hx, hy, tx, ty);
          gr.addColorStop(0, 'rgba(255,252,250,.95)');
          gr.addColorStop(0.35, 'rgba(255,226,236,.45)');
          gr.addColorStop(1, 'rgba(255,214,228,0)');
          ctx.globalAlpha = fade * (0.7 + 0.3 * night);
          ctx.strokeStyle = gr;
          ctx.lineWidth = 1.5;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(hx, hy);
          ctx.lineTo(tx, ty);
          ctx.stroke();
          ctx.drawImage(sprites.dot[0], hx - 7, hy - 7, 14, 14);
        }
      }
    }
    ctx.globalAlpha = 1;
  }

  /* ---------- one frame ---------- */
  function render(t, still) {
    const dt = Math.min(0.1, Math.max(0, (t - lastT) / 1000));
    lastT = t;
    const y = window.scrollY;
    const dive = still ? 0 : readDive(y);
    if (!still && finePointer.matches) {
      const k = 1 - Math.exp(-dt * 3.2);
      ptr.x += (ptr.tx - ptr.x) * k;
      ptr.y += (ptr.ty - ptr.y) * k;
    } else {
      ptr.x = ptr.y = 0;
    }
    const { a, b, f } = computeState(y);
    paintZones(a, b, f, dive);
    paintGlows(y, still);
    paintClouds(y, dive, still);
    const busy = still || dive !== lastDive || y !== lastY || shooting ||
      Math.abs(ptr.tx - ptr.x) > 0.0005 || Math.abs(ptr.ty - ptr.y) > 0.0005;
    // when nothing moves but the twinkle, 30fps is plenty for the canvas (and always in lite mode, outside the dive)
    const draw = still || (busy && (!lite() || (dive > 0 && dive < 1))) || (frameNo++ & 1) === 0;
    if (draw) drawCanvas(t, y, dive, still);
    lastY = y;
  }

  function tick(t) {
    raf = 0;
    render(t, false);
    if (running) raf = requestAnimationFrame(tick);
  }

  function requestRender() {
    if (running || pending) return;
    pending = true;
    requestAnimationFrame((t) => { pending = false; if (!running) render(t, reduce()); });
  }

  function sync() {
    const paused = document.hidden || root.classList.contains('menu-open'); // the menu covers the sky
    const animate = !paused && !reduce();
    if (animate && !running) {
      running = true;
      lastT = performance.now();
      raf = requestAnimationFrame(tick);
    } else if (!animate && running) {
      running = false;
      cancelAnimationFrame(raf);
      raf = 0;
    }
    if (!running && !document.hidden) requestRender();
  }

  /* ---------- sizing ---------- */
  function resizeCanvas() {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return;
    const dpr = lite() ? 1 : Math.min(2, window.devicePixelRatio || 1);
    const widthChanged = Math.abs(w - W) > 1 || dpr !== DPR;
    const oldH = H;
    W = w; H = h; DPR = dpr;
    canvas.width = Math.round(W * DPR);
    canvas.height = Math.round(H * DPR);
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    if (widthChanged || !stars.length) {
      if (!sprites) makeSprites();
      buildMoon();
      seed();
    } else if (oldH) {
      for (const s of stars) s.y *= H / oldH; // height-only change: keep the same stars
      for (const m of motes) m.y *= H / oldH;
    }
    measure();
    lastY = -1;
    requestRender();
  }

  let resizeQueued = false;
  addEventListener('resize', () => {
    if (resizeQueued) return;
    resizeQueued = true;
    requestAnimationFrame(() => { resizeQueued = false; measure(); requestRender(); });
  });
  new ResizeObserver(resizeCanvas).observe(canvas);
  new ResizeObserver(() => { measure(); requestRender(); }).observe(document.body);
  addEventListener('scroll', requestRender, { passive: true });
  addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'mouse') return;
    ptr.tx = e.clientX / innerWidth - 0.5;
    ptr.ty = e.clientY / innerHeight - 0.5;
  }, { passive: true });
  document.addEventListener('visibilitychange', sync);
  addEventListener('ja:scroll-lock', sync);
  addEventListener('ja:design', () => { seed(); sync(); requestRender(); });
  addEventListener('ja:perf', () => { W = 0; resizeCanvas(); }); // new tier: new DPR, star count, motes
  addEventListener('load', () => {
    measure();
    requestRender();
    // paint the other zones' clouds while the browser is idle, one zone at a time
    const queue = ZONES.slice();
    const next = () => { const z = queue.shift(); if (!z) return; paintSet(z); idle(next); };
    idle(next);
  });
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { measure(); requestRender(); });

  /* ---------- go ---------- */
  buildCloudSets();
  resizeCanvas();
  if (!sprites) { makeSprites(); buildMoon(); seed(); }
  measure();
  root.dataset.skyZone = state.zone;
  sync();
})();
