(() => {
  'use strict';

  /* ================================================================
     Edit these to make it yours.
     {name}, {from} and {count} are filled in automatically.
     ================================================================ */
  const CONFIG = {
    name: 'pretty eyes',                 // her name or nickname
    from: 'Addi',                        // you
    intro: 'psst…\ni made something for you, nehal.',
    caption: 'it started with those eyes.',
    lines: [
      'hey {name},',
      'i tried to draw you with code.',
      'it took {count} characters,',
      'and none of them were enough.',
      'i fell,',
      'and i love you so much.',
    ],
    signoff: '— yours, {from}',
    loveText: 'pretty eyes ♥ ',          // used by the "words" glyph set
    eye: { x: 0.595, y: 0.2 },           // where her eye sits in the photo (0–1)
    frame: { cx: 0.65, cy: 0.35, z: 0.7 }, // the close-up the camera settles on
  };

  /* ---------------- setup ---------------- */

  const $ = (s) => document.querySelector(s);
  const canvas = $('#stage');
  const ctx = canvas.getContext('2d');
  const off = document.createElement('canvas');
  const octx = off.getContext('2d', { willReadFrequently: true });

  const els = {
    copy: $('#copy'),
    lines: $('#lines'),
    caption: $('#caption'),
    controls: $('#controls'),
    hint: $('#hint'),
    eyeLabel: $('#eyeLabel'),
    intro: $('#intro'),
    introText: $('#introText'),
    open: $('#open'),
    toast: $('#toast'),
  };

  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const narrowQuery = matchMedia('(max-width: 760px), (orientation: portrait)');

  const NOISE = '!<>-_\\/[]{}=+*^?#%01';
  const GLYPH_SETS = [
    { id: 'classic', ramp: ' .,:;i1tfLCG08@' },
    { id: 'blocks', ramp: ' ·░▒▓█' },
    { id: 'words', ramp: null },
  ];
  const PALETTES = [
    { id: 'true color', stops: null },
    { id: 'peacock', stops: [[0, '#2a1456'], [0.28, '#3f2b8f'], [0.48, '#0f7d86'], [0.66, '#2fd3c4'], [0.84, '#e8c25a'], [1, '#fff7e6']] },
    { id: 'rose', stops: [[0, '#3f0c26'], [0.45, '#b0245a'], [0.75, '#ff6b9a'], [1, '#ffe6ee']] },
    { id: 'mono', stops: [[0, '#34313f'], [1, '#ffffff']] },
  ];

  // timeline, in seconds after she presses "open"
  const T = {
    zoomFrom: 0.18,
    revealEnd: 2.4,
    zoomStart: 2.5,
    zoomEnd: 6.0,
    captionIn: 0.9,
    captionOut: 5.2,
    copyIn: 6.0,
    linesIn: 6.8,
  };

  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const lerp = (a, b, t) => a + (b - a) * t;
  const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const pick = (s) => s[(Math.random() * s.length) | 0];

  function hexToRgb(h) {
    const n = parseInt(h.slice(1), 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  function buildLut(stops) {
    if (!stops) return null;
    const out = [];
    for (let i = 0; i < 256; i++) {
      const t = i / 255;
      let k = 0;
      while (k < stops.length - 2 && t > stops[k + 1][0]) k++;
      const [t0, c0] = stops[k];
      const [t1, c1] = stops[k + 1];
      const p = clamp((t - t0) / (t1 - t0), 0, 1);
      const a = hexToRgb(c0), b = hexToRgb(c1);
      out.push(`rgb(${Math.round(lerp(a[0], b[0], p))},${Math.round(lerp(a[1], b[1], p))},${Math.round(lerp(a[2], b[2], p))})`);
    }
    return out;
  }
  const PEACOCK_LUT = buildLut(PALETTES.find((p) => p.id === 'peacock').stops);

  /* ---------------- state ---------------- */

  let img = null, aspect = 1;
  let W = 0, H = 0, dpr = 1;
  let rect = { x: 0, y: 0, w: 0, h: 0 };
  let fs = 8, cw = 5, ch = 8, cols = 0, rows = 0, N = 0, font = '';
  let LUM, ALP, CR, CG, CB, REV, COL, GLY, FADE;
  let levels = { lo: 0, hi: 1 };
  let paletteIdx = 0, glyphIdx = 0, lut = null;
  let startT = 0, started = false, lastKey = '', dirty = true;
  let totalChars = 0;
  let token = { dead: false };
  const mouse = { x: -1e4, y: -1e4, r: 0, target: 0, last: 0 };
  const waves = [];
  const particles = [];
  // the resting view: a close-up of her face, hand and the feather
  const FULL = CONFIG.frame;

  /* ---------------- image → characters ---------------- */

  function computeLevels() {
    const c = document.createElement('canvas');
    c.width = 160;
    c.height = Math.round(160 / aspect);
    const x = c.getContext('2d');
    x.drawImage(img, 0, 0, c.width, c.height);
    const d = x.getImageData(0, 0, c.width, c.height).data;
    const vals = [];
    for (let i = 0; i < d.length; i += 4) {
      if (d[i + 3] > 200) vals.push((0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2]) / 255);
    }
    vals.sort((a, b) => a - b);
    levels = { lo: vals[Math.floor(vals.length * 0.02)], hi: vals[Math.floor(vals.length * 0.985)] };
  }

  function viewRect(v) {
    const sw = v.z * img.width, sh = v.z * img.height;
    const sx = clamp(v.cx * img.width - sw / 2, 0, img.width - sw);
    const sy = clamp(v.cy * img.height - sh / 2, 0, img.height - sh);
    return { sx, sy, sw, sh };
  }

  function viewAt(t) {
    if (reduceMotion || t >= T.zoomEnd) return FULL;
    const p = easeInOut(clamp((t - T.zoomStart) / (T.zoomEnd - T.zoomStart), 0, 1));
    const z = T.zoomFrom * Math.pow(FULL.z / T.zoomFrom, p); // exponential zoom feels like a camera
    return { cx: lerp(CONFIG.eye.x, FULL.cx, p), cy: lerp(CONFIG.eye.y, FULL.cy, p), z };
  }

  // Samples the image into the character grid. Returns how many characters are drawn.
  function sample(v) {
    const { sx, sy, sw, sh } = viewRect(v);
    octx.clearRect(0, 0, cols, rows);
    octx.drawImage(img, sx, sy, sw, sh, 0, 0, cols, rows);
    const d = octx.getImageData(0, 0, cols, rows).data;
    const ramp = GLYPH_SETS[glyphIdx].ramp;
    const rl = ramp ? ramp.length - 1 : 0;
    const words = Array.from(CONFIG.loveText.replace(/\s+/g, ''));
    const span = levels.hi - levels.lo || 1;
    let n = 0;
    for (let i = 0; i < N; i++) {
      const o = i * 4;
      const a = (d[o + 3] / 255) * FADE[i];
      ALP[i] = a;
      if (a < 0.12) { GLY[i] = ''; continue; }
      const r = d[o], g = d[o + 1], b = d[o + 2];
      let L = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
      L = Math.pow(clamp((L - levels.lo) / span, 0, 1), 0.75);
      L = 0.1 + L * 0.9; // keep her dark hair visible
      LUM[i] = L; CR[i] = r; CG[i] = g; CB[i] = b;
      if (ramp) {
        const gch = ramp[Math.round(L * rl)];
        GLY[i] = gch === ' ' ? '.' : gch;
      } else {
        GLY[i] = words[i % words.length];
      }
      COL[i] = lut
        ? lut[(L * 255) | 0]
        : `rgb(${Math.min(255, r * 1.15 + 14) | 0},${Math.min(255, g * 1.15 + 14) | 0},${Math.min(255, b * 1.15 + 14) | 0})`;
      n++;
    }
    return n;
  }

  function hoverColor(i, f) {
    if (!lut) return PEACOCK_LUT[(LUM[i] * 255) | 0];
    const k = 1.2 + f * 0.25;
    return `rgb(${Math.min(255, CR[i] * k + 18) | 0},${Math.min(255, CG[i] * k + 18) | 0},${Math.min(255, CB[i] * k + 18) | 0})`;
  }

  function computeReveal() {
    // characters decode outward from her eye
    const { sx, sy, sw, sh } = viewRect(viewAt(0));
    const ec = ((CONFIG.eye.x * img.width - sx) / sw) * cols;
    const er = ((CONFIG.eye.y * img.height - sy) / sh) * rows;
    let maxD = 1;
    const D = new Float32Array(N);
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const d = Math.hypot((c - ec) * cw, (r - er) * ch);
        D[r * cols + c] = d;
        if (d > maxD) maxD = d;
      }
    }
    for (let i = 0; i < N; i++) REV[i] = 0.15 + (D[i] / maxD) * 1.8 + Math.random() * 0.45;
  }

  /* ---------------- layout ---------------- */

  function layout() {
    if (!img) return;
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = window.innerWidth;
    H = window.innerHeight;
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);

    const narrow = narrowQuery.matches;
    let w, h, x, y;
    if (!narrow) {
      h = H * 0.97;
      w = h * aspect;
      const maxW = W * 0.56;
      if (w > maxW) { w = maxW; h = w / aspect; }
      x = Math.max(W * 0.03, W * 0.34 - w / 2);
      y = H - h;
    } else {
      const room = Math.max(300, H * 0.4); // space for the words underneath
      h = Math.min(H - room, W / aspect);
      w = h * aspect;
      x = (W - w) / 2;
      y = Math.max(8, (H - room - h) * 0.6);
    }
    rect = { x, y, w, h };

    fs = clamp(h / 150, narrow ? 4.5 : 5.5, 11);
    font = `600 ${fs}px ui-monospace, "SF Mono", SFMono-Regular, Menlo, Consolas, monospace`;
    ctx.font = font;
    cw = ctx.measureText('M').width;
    ch = fs * 1.04;
    cols = Math.max(1, Math.floor(w / cw));
    rows = Math.max(1, Math.floor(h / ch));
    off.width = cols;
    off.height = rows;
    octx.imageSmoothingEnabled = true;
    octx.imageSmoothingQuality = 'high';

    N = cols * rows;
    LUM = new Float32Array(N); ALP = new Float32Array(N); REV = new Float32Array(N);
    CR = new Uint8Array(N); CG = new Uint8Array(N); CB = new Uint8Array(N);
    COL = new Array(N); GLY = new Array(N);
    // soften the edges where the close-up crops her hair (left) and body (bottom)
    FADE = new Float32Array(N);
    const smooth = (e0, e1, v) => { const k = clamp((v - e0) / (e1 - e0), 0, 1); return k * k * (3 - 2 * k); };
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        FADE[r * cols + c] = smooth(0, 0.16, c / cols) * smooth(1, 0.8, r / rows);
      }
    }

    if (!narrow) {
      const left = x + w + Math.max(24, W * 0.025);
      els.copy.style.left = left + 'px';
      els.copy.style.maxWidth = Math.max(240, W - left - 40) + 'px';
    } else {
      els.copy.style.left = '';
      els.copy.style.maxWidth = '';
    }
    els.caption.style.left = x + 'px';
    els.caption.style.width = w + 'px';
    els.caption.style.bottom = narrow ? (H - (y + h) + 24) + 'px' : '';

    totalChars = sample(FULL);
    computeReveal();
    lastKey = '';
    dirty = true;
  }

  /* ---------------- drawing ---------------- */

  let lastFrame = 0;
  function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.min(0.05, (now - (lastFrame || now)) / 1000);
    lastFrame = now;
    if (!img || !started) return;

    const t = (now - startT) / 1000;
    const v = viewAt(t);
    const key = v.cx.toFixed(5) + v.cy.toFixed(5) + v.z.toFixed(5);
    if (key !== lastKey || dirty) { sample(v); lastKey = key; dirty = false; }

    if (now - mouse.last > 2600) mouse.target = 0;
    mouse.r += (mouse.target - mouse.r) * 0.12;
    const R = mouse.r, R2 = R * R, mx = mouse.x, my = mouse.y;
    const hoverOn = R > 2 && t > T.zoomEnd * 0.6;

    for (let k = waves.length - 1; k >= 0; k--) {
      const wv = waves[k];
      wv.ring = (now - wv.t) * 0.6;
      if (wv.ring > Math.hypot(W, H)) waves.splice(k, 1);
    }

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    ctx.font = font;
    ctx.textBaseline = 'top';

    const revealing = !reduceMotion && t < T.revealEnd + 0.6;
    const shimmer = !reduceMotion;
    let lastA = -1, lastF = '';

    for (let r = 0; r < rows; r++) {
      const y0 = rect.y + r * ch;
      for (let c = 0; c < cols; c++) {
        const i = r * cols + c;
        let g = GLY[i];
        if (!g) continue;
        let x = rect.x + c * cw, y = y0, col = COL[i], a = ALP[i];

        if (revealing) {
          const rt = REV[i];
          if (t < rt - 0.55) continue;
          if (t < rt) { g = pick(NOISE); col = '#2fd3c4'; }
        } else if (shimmer && Math.random() < 0.0012) {
          g = pick(NOISE);
        }

        for (let k = 0; k < waves.length; k++) {
          const wv = waves[k];
          const dx = x - wv.x, dy = y - wv.y;
          if (Math.abs(Math.sqrt(dx * dx + dy * dy) - wv.ring) < 20) { g = pick(NOISE); col = wv.col; a = 1; }
        }

        if (hoverOn) {
          const dx = x - mx, dy = y - my, d2 = dx * dx + dy * dy;
          if (d2 < R2) {
            const d = Math.sqrt(d2) || 1;
            const f = 1 - d / R;
            const push = f * f * R * 0.26;
            x += (dx / d) * push;
            y += (dy / d) * push;
            col = hoverColor(i, f);
            a = Math.min(1, a + f * 0.3);
          }
        }

        const aa = a > 0.97 ? 1 : Math.round(a * 10) / 10;
        if (aa !== lastA) { ctx.globalAlpha = aa; lastA = aa; }
        if (col !== lastF) { ctx.fillStyle = col; lastF = col; }
        ctx.fillText(g, x, y);
      }
    }

    // floating hearts
    if (particles.length) {
      ctx.font = `${Math.round(Math.max(14, fs * 3))}px ui-monospace, "SF Mono", Menlo, monospace`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      for (let k = particles.length - 1; k >= 0; k--) {
        const p = particles[k];
        p.life -= dt / p.max;
        if (p.life <= 0) { particles.splice(k, 1); continue; }
        p.vx *= 0.985;
        p.vy = p.vy * 0.985 - 40 * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        ctx.globalAlpha = Math.min(1, p.life * 1.6);
        ctx.fillStyle = p.col;
        ctx.fillText(p.g, p.x, p.y);
      }
      ctx.textAlign = 'left';
    }
    ctx.globalAlpha = 1;

    // "← these" when she hovers near her eye
    if (t > T.zoomEnd) {
      const vr = viewRect(FULL);
      const ex = rect.x + ((CONFIG.eye.x * img.width - vr.sx) / vr.sw) * rect.w;
      const ey = rect.y + ((CONFIG.eye.y * img.height - vr.sy) / vr.sh) * rect.h;
      const near = R > 20 && Math.hypot(mx - ex, my - ey) < 70;
      els.eyeLabel.classList.toggle('show', near);
      if (near) els.eyeLabel.style.transform = `translate(${ex + 46}px, ${ey - 10}px)`;
    }
  }

  /* ---------------- interaction ---------------- */

  function onMove(e) {
    mouse.x = e.clientX;
    mouse.y = e.clientY;
    mouse.target = narrowQuery.matches ? 80 : 110;
    mouse.last = performance.now();
  }

  canvas.addEventListener('pointermove', onMove);
  canvas.addEventListener('pointerleave', () => { mouse.target = 0; });
  canvas.addEventListener('pointerdown', (e) => {
    if (!started) return;
    onMove(e);
    const cols2 = ['#fff7e6', '#e8c25a', '#ff6b9a', '#2fd3c4'];
    waves.push({ x: e.clientX, y: e.clientY, t: performance.now(), ring: 0, col: pick(cols2) });
    if (waves.length > 6) waves.shift();
    burst(e.clientX, e.clientY);
  });

  function burst(x, y) {
    const glyphs = ['♥', '♡', '<3', '♥', '*'];
    const colors = ['#ff6b9a', '#ff9ab8', '#e8c25a', '#2fd3c4', '#fff7e6'];
    const n = reduceMotion ? 5 : 16;
    for (let k = 0; k < n; k++) {
      const ang = Math.random() * Math.PI * 2;
      const sp = 60 + Math.random() * 220;
      particles.push({
        x, y,
        vx: Math.cos(ang) * sp,
        vy: Math.sin(ang) * sp - 90,
        g: pick(glyphs),
        col: pick(colors),
        life: 1,
        max: 1.4 + Math.random() * 1.2,
      });
    }
  }

  els.controls.addEventListener('click', (e) => {
    const btn = e.target.closest('button');
    if (!btn) return;
    const action = btn.dataset.action;
    if (action === 'palette') {
      paletteIdx = (paletteIdx + 1) % PALETTES.length;
      lut = buildLut(PALETTES[paletteIdx].stops);
      btn.querySelector('b').textContent = PALETTES[paletteIdx].id;
      dirty = true;
    } else if (action === 'glyphs') {
      glyphIdx = (glyphIdx + 1) % GLYPH_SETS.length;
      btn.querySelector('b').textContent = GLYPH_SETS[glyphIdx].id;
      dirty = true;
    } else if (action === 'copy') {
      copyAscii();
    } else if (action === 'replay') {
      start();
    }
  });

  function copyAscii() {
    sample(FULL);
    dirty = true;
    const out = [];
    for (let r = 0; r < rows; r++) {
      let s = '';
      for (let c = 0; c < cols; c++) s += GLY[r * cols + c] || ' ';
      out.push(s.replace(/\s+$/, ''));
    }
    const text = out.join('\n').replace(/^\n+/, '') + '\n';
    const done = () => toast('copied her in ' + totalChars.toLocaleString() + ' characters');
    if (navigator.clipboard && window.isSecureContext) {
      navigator.clipboard.writeText(text).then(done, () => fallbackCopy(text, done));
    } else {
      fallbackCopy(text, done);
    }
  }
  function fallbackCopy(text, done) {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand('copy'); done(); } catch (_) { toast('could not copy'); }
    ta.remove();
  }

  let toastTimer = 0;
  function toast(msg) {
    els.toast.textContent = msg;
    els.toast.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => els.toast.classList.remove('show'), 2200);
  }

  /* ---------------- story ---------------- */

  const fill = (s) => s
    .replace(/\{name\}/g, CONFIG.name)
    .replace(/\{from\}/g, CONFIG.from)
    .replace(/\{count\}/g, totalChars.toLocaleString());

  async function typeInto(el, text, tk, speed = 38) {
    const tn = document.createTextNode('');
    const caret = document.createElement('span');
    caret.className = 'caret';
    el.append(tn, caret);
    for (const c of text) {
      if (tk.dead) return false;
      tn.data += c;
      await sleep(reduceMotion ? 0 : (/[,.…]/.test(c) ? 220 : speed + Math.random() * 30));
    }
    return caret;
  }

  async function typeLines(tk) {
    els.lines.textContent = '';
    const all = CONFIG.lines.map((s) => ({ s, cls: '' })).concat([{ s: CONFIG.signoff, cls: 'sign' }]);
    for (let k = 0; k < all.length; k++) {
      const p = document.createElement('p');
      if (all[k].cls) p.className = all[k].cls;
      els.lines.appendChild(p);
      const caret = await typeInto(p, fill(all[k].s), tk);
      if (!caret) return;
      if (k < all.length - 1) { await sleep(reduceMotion ? 0 : 450); caret.remove(); }
    }
  }

  function start() {
    token.dead = true;
    const tk = (token = { dead: false });
    const at = (s, fn) => setTimeout(() => { if (!tk.dead) fn(); }, reduceMotion ? 0 : s * 1000);

    started = true;
    startT = performance.now();
    lastKey = '';
    dirty = true;
    waves.length = 0;
    computeReveal();

    els.copy.classList.remove('show');
    els.caption.classList.remove('show');
    els.lines.textContent = '';
    els.caption.textContent = CONFIG.caption;

    if (!reduceMotion) {
      at(T.captionIn, () => els.caption.classList.add('show'));
      at(T.captionOut, () => els.caption.classList.remove('show'));
    }
    at(T.copyIn, () => {
      els.copy.classList.add('show');
      els.controls.classList.add('show');
      els.hint.classList.add('show');
    });
    at(T.linesIn, () => typeLines(tk));
  }

  async function intro() {
    const tk = { dead: false };
    await sleep(reduceMotion ? 0 : 500);
    await typeInto(els.introText, CONFIG.intro, tk, 55);
    els.introText.querySelector('.caret')?.remove();
    els.open.classList.add('show');
    els.open.focus({ preventScroll: true });
  }

  els.open.addEventListener('click', () => {
    els.intro.classList.add('gone');
    start();
  });

  /* ---------------- go ---------------- */

  let resizeTimer = 0;
  window.addEventListener('resize', () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(layout, 120);
  });
  narrowQuery.addEventListener?.('change', layout);

  img = new Image();
  img.onload = () => {
    aspect = img.width / img.height;
    computeLevels();
    layout();
    requestAnimationFrame(frame);
  };
  img.onerror = () => { els.introText.textContent = 'could not load her photo :('; };
  img.src = window.PORTRAIT_SRC || 'assets/portrait.webp';

  intro();
})();
