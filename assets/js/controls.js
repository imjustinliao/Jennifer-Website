/* Design controls: a small panel for judging the look live.
   Loads only on localhost (or with ?design in the URL). Never shown on the live site. */
(() => {
  'use strict';
  const root = document.documentElement;
  const KEY = 'ja-design-v1';

  const ACCENTS = {
    rosewood: ['#8A3B47', '#B4606C'],
    mauve: ['#7E5A86', '#9C78A3'],
    brick: ['#9B3A2B', '#B5574A'],
    ink: ['#2E2226', '#5C4950']
  };
  const DEFAULTS = { display: 'hand', sky: 1, sparkles: 1, grain: 0.35, tint: 0.55, accent: 'rosewood', motion: 'on', trail: 'on' };

  let state = { ...DEFAULTS };
  try { state = { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) || '{}') }; } catch (e) { /* private mode */ }
  const systemReduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

  function apply() {
    root.dataset.display = state.display === 'serif' ? 'serif' : 'hand';
    root.style.setProperty('--sky-intensity', state.sky);
    root.style.setProperty('--sparkle-density', state.sparkles);
    root.style.setProperty('--grain', state.grain);
    root.style.setProperty('--photo-tint', state.tint);
    const [a1, a2] = ACCENTS[state.accent] || ACCENTS.rosewood;
    root.style.setProperty('--rosewood', a1);
    root.style.setProperty('--rosewood-2', a2);
    root.classList.toggle('reduce-motion', state.motion === 'off' || systemReduced);
    root.dataset.trail = state.trail;
    try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) { /* ignore */ }
    dispatchEvent(new Event('ja:design'));
  }

  const css = `
  .dc-toggle{position:fixed;left:16px;bottom:calc(16px + env(safe-area-inset-bottom));z-index:200;display:flex;align-items:center;gap:8px;
    height:40px;padding:0 14px;border-radius:999px;background:#2E2226;color:#FBF6F3;font:500 12px/1 ui-sans-serif,system-ui,-apple-system,sans-serif;
    letter-spacing:.02em;box-shadow:0 8px 24px -8px rgba(46,34,38,.5);cursor:pointer;border:0}
  .dc-toggle svg{width:12px;height:12px}
  .dc-panel{position:fixed;left:16px;bottom:calc(66px + env(safe-area-inset-bottom));z-index:200;width:min(300px,calc(100vw - 32px));max-height:calc(100dvh - 100px);overflow:auto;
    background:rgba(255,251,248,.94);-webkit-backdrop-filter:blur(20px) saturate(1.4);backdrop-filter:blur(20px) saturate(1.4);
    border:1px solid rgba(46,34,38,.1);border-radius:16px;padding:16px;box-shadow:0 24px 60px -20px rgba(46,34,38,.45);
    font:13px/1.4 ui-sans-serif,system-ui,-apple-system,sans-serif;color:#2E2226;transform-origin:0 100%;
    transition:opacity .25s, transform .35s cubic-bezier(.22,1,.36,1)}
  .dc-panel[hidden]{display:block;opacity:0;transform:scale(.96) translateY(8px);pointer-events:none;visibility:hidden}
  .dc-panel h2{font-size:13px;font-weight:600;margin:0 0 2px}
  .dc-panel p.dc-hint{margin:0 0 14px;color:#87727A;font-size:12px}
  .dc-row{margin:0 0 14px}
  .dc-row label,.dc-row .dc-label{display:flex;justify-content:space-between;font-weight:500;margin-bottom:6px;font-size:12px}
  .dc-row output{color:#87727A;font-variant-numeric:tabular-nums}
  .dc-row input[type=range]{width:100%;accent-color:#9A4652;margin:0}
  .dc-seg{display:flex;background:rgba(46,34,38,.07);border-radius:9px;padding:2px;gap:2px}
  .dc-seg button{flex:1;border:0;background:none;border-radius:7px;padding:6px 4px;font:inherit;font-size:12px;color:#5C4950;cursor:pointer}
  .dc-seg button[aria-pressed=true]{background:#fff;color:#2E2226;box-shadow:0 1px 3px rgba(46,34,38,.18)}
  .dc-swatches{display:flex;gap:8px}
  .dc-swatches button{width:28px;height:28px;border-radius:50%;border:2px solid transparent;cursor:pointer;box-shadow:inset 0 0 0 2px #fff}
  .dc-swatches button[aria-pressed=true]{border-color:#2E2226}
  .dc-foot{display:flex;gap:8px;margin-top:4px}
  .dc-foot button{flex:1;height:34px;border-radius:9px;border:1px solid rgba(46,34,38,.15);background:#fff;font:inherit;font-size:12px;cursor:pointer;color:#2E2226}
  .dc-foot button:hover{background:#F6ECE8}
  `;
  document.head.append(Object.assign(document.createElement('style'), { textContent: css }));

  const range = (key, label, min, max, step) => `
    <div class="dc-row"><label for="dc-${key}">${label}<output id="dc-${key}-out"></output></label>
    <input id="dc-${key}" type="range" min="${min}" max="${max}" step="${step}" data-key="${key}"></div>`;
  const seg = (key, label, options) => `
    <div class="dc-row"><span class="dc-label">${label}</span><div class="dc-seg" role="group" aria-label="${label}">
    ${options.map(([v, t]) => `<button type="button" data-seg="${key}" data-value="${v}">${t}</button>`).join('')}</div></div>`;

  const panel = document.createElement('div');
  panel.className = 'dc-panel';
  panel.hidden = true;
  panel.setAttribute('role', 'dialog');
  panel.setAttribute('aria-label', 'Design controls');
  panel.innerHTML = `
    <h2>Design controls</h2>
    <p class="dc-hint">Only you see this, on localhost. Your picks are saved.</p>
    ${seg('display', 'Headline font', [['hand', 'Handwritten'], ['serif', 'Serif italic']])}
    <div class="dc-row"><span class="dc-label">Accent color</span><div class="dc-swatches">
      ${Object.entries(ACCENTS).map(([k, [c]]) => `<button type="button" data-accent="${k}" style="background:${c}" aria-label="${k}"></button>`).join('')}
    </div></div>
    ${range('sky', 'Sky color strength', 0.4, 1, 0.05)}
    ${range('sparkles', 'Sparkles', 0, 2, 0.1)}
    ${range('grain', 'Paper grain', 0, 1, 0.05)}
    ${range('tint', 'Blush tint on photo', 0, 1, 0.05)}
    ${seg('motion', 'Motion', [['on', 'On'], ['off', 'Off']])}
    ${seg('trail', 'Cursor sparkles', [['on', 'On'], ['off', 'Off']])}
    <div class="dc-foot"><button type="button" data-reset>Reset</button><button type="button" data-copy>Copy my picks</button></div>`;

  const toggle = document.createElement('button');
  toggle.type = 'button';
  toggle.className = 'dc-toggle';
  toggle.setAttribute('aria-expanded', 'false');
  toggle.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><use href="#i-sparkle"/></svg> Design';
  document.body.append(panel, toggle);

  function syncUI() {
    panel.querySelectorAll('input[type=range]').forEach((inp) => {
      inp.value = state[inp.dataset.key];
      panel.querySelector(`#dc-${inp.dataset.key}-out`).textContent = Math.round(state[inp.dataset.key] * 100) + '%';
    });
    panel.querySelectorAll('[data-seg]').forEach((b) => b.setAttribute('aria-pressed', String(state[b.dataset.seg] === b.dataset.value)));
    panel.querySelectorAll('[data-accent]').forEach((b) => b.setAttribute('aria-pressed', String(state.accent === b.dataset.accent)));
  }

  panel.addEventListener('input', (e) => {
    const key = e.target.dataset.key;
    if (!key) return;
    state[key] = parseFloat(e.target.value);
    apply(); syncUI();
  });
  panel.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.seg) state[b.dataset.seg] = b.dataset.value;
    else if (b.dataset.accent) state.accent = b.dataset.accent;
    else if (b.hasAttribute('data-reset')) state = { ...DEFAULTS };
    else if (b.hasAttribute('data-copy')) {
      navigator.clipboard?.writeText(JSON.stringify(state)).then(() => {
        b.textContent = 'Copied'; setTimeout(() => { b.textContent = 'Copy my picks'; }, 1400);
      });
      return;
    }
    apply(); syncUI();
  });
  toggle.addEventListener('click', () => {
    panel.hidden = !panel.hidden;
    toggle.setAttribute('aria-expanded', String(!panel.hidden));
  });

  apply();
  syncUI();
})();
