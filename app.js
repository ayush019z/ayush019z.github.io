(() => {
  const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const isTouch = window.matchMedia('(pointer: coarse)').matches;
  const SVG_NS = 'http://www.w3.org/2000/svg';

  function svgEl(tag, attrs, parent) {
    const el = document.createElementNS(SVG_NS, tag);
    for (const [k, v] of Object.entries(attrs)) {
      el.setAttribute(k, String(v));
    }
    if (parent) parent.appendChild(el);
    return el;
  }

  // --- 1. Scroll Progress, Vernier Ruler & Corner HUDs ---
  const progressBar = document.createElement('div');
  progressBar.id = 'scroll-progress';
  progressBar.setAttribute('aria-hidden', 'true');
  document.body.prepend(progressBar);

  const vernier = document.createElement('div');
  vernier.className = 'vernier-ruler';
  vernier.setAttribute('aria-hidden', 'true');
  const vernierTrack = document.createElement('div');
  vernierTrack.className = 'vernier-track';
  for (let i = 0; i < 64; i++) {
    const tick = document.createElement('span');
    tick.className = i % 5 === 0 ? 'vernier-tick major' : 'vernier-tick';
    vernierTrack.appendChild(tick);
  }
  vernier.appendChild(vernierTrack);
  document.body.appendChild(vernier);

  const hudBL = document.createElement('div');
  hudBL.className = 'corner-hud corner-bl';
  hudBL.setAttribute('aria-hidden', 'true');
  hudBL.innerHTML = `<span>+</span> <span id="hud-uptime">T+00:00</span>`;
  document.body.appendChild(hudBL);

  const hudTR = document.createElement('div');
  hudTR.className = 'corner-hud corner-tr';
  hudTR.setAttribute('aria-hidden', 'true');
  hudTR.innerHTML = `<span id="telemetry-coords">X:0000  Y:0000</span><span id="telemetry-angle">θ:000.0°</span>`;
  document.body.appendChild(hudTR);

  const hudBR = document.createElement('button');
  hudBR.type = 'button';
  hudBR.className = 'corner-hud corner-br';
  hudBR.title = 'Open command palette (Ctrl+K or /)';
  hudBR.innerHTML = `<span>${isTouch ? 'MENU' : 'CTRL + K'}</span>`;
  document.body.appendChild(hudBR);

  const startTime = Date.now();
  setInterval(() => {
    const secs = Math.floor((Date.now() - startTime) / 1000);
    const mm = String(Math.floor(secs / 60)).padStart(2, '0');
    const ss = String(secs % 60).padStart(2, '0');
    const el = document.getElementById('hud-uptime');
    if (el) el.textContent = `T+${mm}:${ss}`;
  }, 1000);

  function updateScrollUI() {
    const docH = document.documentElement.scrollHeight - window.innerHeight;
    const pct = docH > 0 ? (window.scrollY / docH) * 100 : 0;
    progressBar.style.width = pct.toFixed(2) + '%';
    vernierTrack.style.transform = `translateY(${(-window.scrollY * 0.25) % 120}px)`;
  }
  window.addEventListener('scroll', updateScrollUI, { passive: true });
  updateScrollUI();

  // --- 2. Magnetic Dot-Matrix & Crosshair Canvas ---
  const canvas = document.getElementById('drafting-bg');
  const ctx = canvas ? canvas.getContext('2d') : null;
  let width = 0;
  let height = 0;
  let mouseX = -1000;
  let mouseY = -1000;
  let rafId = null;

  function resize() {
    if (!canvas || !ctx) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    width = window.innerWidth;
    height = window.innerHeight;
    canvas.width = width * dpr;
    canvas.height = height * dpr;
    canvas.style.width = width + 'px';
    canvas.style.height = height + 'px';
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function drawCanvas() {
    if (!ctx) return;
    ctx.clearRect(0, 0, width, height);
    const isLight = document.documentElement.getAttribute('data-theme') === 'light';
    const dotRgb = isLight ? '15,15,15' : '225,225,225';
    const baseAlpha = isLight ? 0.08 : 0.065;
    const spacing = 44;
    const radius = 150;

    for (let x = spacing / 2; x < width; x += spacing) {
      for (let y = spacing / 2; y < height; y += spacing) {
        const dx = mouseX - x;
        const dy = mouseY - y;
        const dist = Math.hypot(dx, dy);
        let alpha = baseAlpha;
        let r = 1;
        if (dist < radius) {
          const factor = 1 - dist / radius;
          alpha += factor * 0.28;
          r += factor * 1.1;
        }
        ctx.fillStyle = `rgba(${dotRgb}, ${alpha.toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    if (mouseX > 0 && mouseY > 0) {
      ctx.strokeStyle = isLight ? 'rgba(10,10,10,0.12)' : 'rgba(255,255,255,0.12)';
      ctx.lineWidth = 0.75;
      ctx.beginPath();
      ctx.moveTo(mouseX - 14, mouseY);
      ctx.lineTo(mouseX + 14, mouseY);
      ctx.moveTo(mouseX, mouseY - 14);
      ctx.lineTo(mouseX, mouseY + 14);
      ctx.stroke();
    }
    rafId = null;
  }

  if (canvas && !prefersReducedMotion) {
    resize();
    drawCanvas();
    window.addEventListener('resize', () => { resize(); drawCanvas(); });
    window.addEventListener('mousemove', (e) => {
      mouseX = e.clientX;
      mouseY = e.clientY;
      const coords = document.getElementById('telemetry-coords');
      const angle = document.getElementById('telemetry-angle');
      if (coords) coords.textContent = `X:${String(Math.round(mouseX)).padStart(4, '0')}  Y:${String(Math.round(mouseY)).padStart(4, '0')}`;
      if (angle) {
        const deg = ((Math.atan2(mouseY - height / 2, mouseX - width / 2) * 180) / Math.PI + 360) % 360;
        angle.textContent = `θ:${deg.toFixed(1).padStart(5, '0')}°`;
      }
      if (!rafId) rafId = requestAnimationFrame(drawCanvas);
    }, { passive: true });
  }

  // --- 3. Build 4 Mathematical & Mechanical Plates ---
  const CX = 320;
  const CY = 300;

  // Plate 0: Golden Spiral
  const spiralG = document.getElementById('spiral-zoom-group');
  if (spiralG) {
    let d = '';
    for (let i = 0; i <= 220; i++) {
      const t = (i / 220) * 5 * Math.PI;
      const r = 6 * Math.exp(0.18 * t);
      if (r > 235) break;
      const x = CX + r * Math.cos(t);
      const y = CY + r * Math.sin(t);
      d += (i === 0 ? 'M' : 'L') + x.toFixed(2) + ' ' + y.toFixed(2) + ' ';
    }
    svgEl('path', { d, stroke: 'currentColor', 'stroke-width': '1.2', fill: 'none' }, spiralG);
    [55, 89, 144, 210].forEach((r) => {
      svgEl('circle', { cx: CX, cy: CY, r, stroke: 'currentColor', 'stroke-width': '0.55', 'stroke-dasharray': '3 5', opacity: '0.35' }, spiralG);
    });
  }

  // Plate 1: Epicycloid Gear
  const gearG = document.getElementById('gear-group');
  if (gearG) {
    const teeth = 24;
    let d = '';
    for (let i = 0; i < teeth; i++) {
      const a0 = (i / teeth) * Math.PI * 2;
      const a1 = ((i + 0.25) / teeth) * Math.PI * 2;
      const a2 = ((i + 0.5) / teeth) * Math.PI * 2;
      const a3 = ((i + 0.75) / teeth) * Math.PI * 2;
      const pts = [
        [172 * Math.cos(a0), 172 * Math.sin(a0)],
        [198 * Math.cos(a1), 198 * Math.sin(a1)],
        [198 * Math.cos(a2), 198 * Math.sin(a2)],
        [172 * Math.cos(a3), 172 * Math.sin(a3)]
      ];
      pts.forEach(([px, py], idx) => {
        d += `${i === 0 && idx === 0 ? 'M' : 'L'}${(CX + px).toFixed(2)} ${(CY + py).toFixed(2)} `;
      });
    }
    svgEl('path', { d: d + 'Z', stroke: 'currentColor', 'stroke-width': '1.1', fill: 'none' }, gearG);
    svgEl('circle', { cx: CX, cy: CY, r: 112, stroke: 'currentColor', 'stroke-width': '0.8', opacity: '0.55' }, gearG);
    svgEl('circle', { cx: CX, cy: CY, r: 42, stroke: 'currentColor', 'stroke-width': '0.9', opacity: '0.75' }, gearG);
  }

  // Plate 2: Galois Field GF(2^4) Constellation
  const galoisG = document.getElementById('galois-group');
  if (galoisG) {
    const pts = [];
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      const r = i % 2 === 0 ? 185 : 120;
      const x = CX + r * Math.cos(a);
      const y = CY + r * Math.sin(a);
      pts.push([x, y]);
      svgEl('circle', { cx: x.toFixed(1), cy: y.toFixed(1), r: '2.6', fill: 'currentColor', opacity: '0.8' }, galoisG);
    }
    for (let i = 0; i < pts.length; i++) {
      const [x1, y1] = pts[i];
      const [x2, y2] = pts[(i + 5) % pts.length];
      svgEl('line', { x1: x1.toFixed(1), y1: y1.toFixed(1), x2: x2.toFixed(1), y2: y2.toFixed(1), stroke: 'currentColor', 'stroke-width': '0.65', opacity: '0.45' }, galoisG);
    }
  }

  // Plate 3: Harmonic Lissajous Orbital
  const orbitalG = document.getElementById('orbital-group');
  if (orbitalG) {
    let d = '';
    for (let i = 0; i <= 360; i++) {
      const t = (i / 360) * Math.PI * 2;
      const x = CX + 190 * Math.sin(3 * t + Math.PI / 4);
      const y = CY + 190 * Math.sin(4 * t);
      d += (i === 0 ? 'M' : 'L') + x.toFixed(2) + ' ' + y.toFixed(2) + ' ';
    }
    svgEl('path', { d, stroke: 'currentColor', 'stroke-width': '1.05', fill: 'none' }, orbitalG);
  }

  // Plate cycling
  const plateNames = [
    'PLATE 01 · GOLDEN SPIRAL (CLICK TO CYCLE)',
    'PLATE 02 · EPICYCLOID GEAR (CLICK TO CYCLE)',
    'PLATE 03 · GALOIS FIELD GF(2⁴) (CLICK TO CYCLE)',
    'PLATE 04 · HARMONIC LISSAJOUS (CLICK TO CYCLE)'
  ];
  let mode = 0;
  const plateWrap = document.querySelector('.hero-plate-wrap');
  const plateLayers = document.querySelectorAll('.plate-layer');
  const plateCaption = document.getElementById('plate-caption');

  function setPlateMode(next) {
    mode = next % plateNames.length;
    plateLayers.forEach((l, idx) => l.classList.toggle('is-active', idx === mode));
    if (plateCaption) plateCaption.textContent = plateNames[mode];
  }

  if (plateWrap) {
    plateWrap.addEventListener('click', () => setPlateMode(mode + 1));
  }

  // --- 4. Liquid-Glass Nav Pill ---
  const nav = document.querySelector('nav');
  const navPill = document.querySelector('.nav-pill');
  const navLinks = document.querySelectorAll('nav a');
  function movePill(target) {
    if (!nav || !navPill || !target) return;
    const nr = nav.getBoundingClientRect();
    const tr = target.getBoundingClientRect();
    navPill.style.width = `${tr.width}px`;
    navPill.style.height = `${tr.height}px`;
    navPill.style.transform = `translate(${tr.left - nr.left}px, ${tr.top - nr.top}px)`;
    navPill.style.opacity = '1';
  }
  const activeLink = document.querySelector('nav a.active');
  if (activeLink) setTimeout(() => movePill(activeLink), 50);
  navLinks.forEach((a) => {
    a.addEventListener('mouseenter', () => movePill(a));
    a.addEventListener('click', () => {
      navLinks.forEach((l) => l.classList.remove('active'));
      a.classList.add('active');
      movePill(a);
    });
  });
  if (nav) {
    nav.addEventListener('mouseleave', () => {
      const cur = document.querySelector('nav a.active');
      if (cur) movePill(cur);
    });
  }

  // --- 5. Theme Toggle (Dark <-> Light) ---
  const themeBtn = document.getElementById('theme-toggle-btn');
  const themeIcon = document.getElementById('theme-icon');
  function toggleTheme() {
    const root = document.documentElement;
    const isLight = root.getAttribute('data-theme') === 'light';
    root.setAttribute('data-theme', isLight ? 'dark' : 'light');
    if (themeIcon) themeIcon.textContent = isLight ? '☾' : '☀';
    drawCanvas();
  }
  if (themeBtn) themeBtn.addEventListener('click', toggleTheme);

  // --- 6. Copy Email Button & Text Scramble ---
  const copyBtn = document.getElementById('copy-email-btn');
  function copyEmail() {
    const email = 'ayushrajjj24@gmail.com';
    const done = () => {
      if (!copyBtn) return;
      copyBtn.textContent = 'copied ✓';
      copyBtn.classList.add('is-copied');
      setTimeout(() => {
        copyBtn.textContent = 'copy';
        copyBtn.classList.remove('is-copied');
      }, 2000);
    };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(email).then(done).catch(done);
    } else {
      done();
    }
  }
  if (copyBtn) copyBtn.addEventListener('click', copyEmail);

  const scrambleEl = document.querySelector('.scramble-target');
  if (scrambleEl && !prefersReducedMotion) {
    const finalText = scrambleEl.textContent;
    const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789_/#*';
    let frameId = null;
    function runScramble() {
      if (frameId) cancelAnimationFrame(frameId);
      let iter = 0;
      const step = () => {
        scrambleEl.textContent = finalText
          .split('')
          .map((ch, idx) => (ch === ' ' || idx < iter ? finalText[idx] : chars[Math.floor(Math.random() * chars.length)]))
          .join('');
        iter += 0.45;
        if (iter <= finalText.length) {
          frameId = requestAnimationFrame(step);
        } else {
          scrambleEl.textContent = finalText;
          frameId = null;
        }
      };
      frameId = requestAnimationFrame(step);
    }
    runScramble();
    scrambleEl.addEventListener('mouseenter', runScramble);
  }

  // --- 7. Command Palette (Ctrl+K / /) ---
  const palette = document.createElement('div');
  palette.id = 'cmd-palette';
  palette.className = 'cmd-palette';
  palette.setAttribute('hidden', '');
  palette.innerHTML = `
    <div class="cmd-backdrop"></div>
    <div class="cmd-dialog" role="dialog" aria-label="Command Palette">
      <div class="cmd-input-wrap">
        <span class="cmd-prompt">&gt;</span>
        <input type="text" id="cmd-input" class="cmd-input" placeholder="jump to section or run command..." autocomplete="off" />
        <span class="cmd-esc">ESC</span>
      </div>
      <div id="cmd-list" class="cmd-list"></div>
    </div>
  `;
  document.body.appendChild(palette);

  const COMMANDS = [
    { label: 'cd ~/home', hint: 'index.html', action: () => (location.href = 'index.html') },
    { label: 'ls ./services', hint: 'index.html#work', action: () => (location.href = 'index.html#work') },
    { label: 'ls ./projects', hint: 'projects.html', action: () => (location.href = 'projects.html') },
    { label: 'ping contact', hint: 'ayushrajjj24@gmail.com', action: () => (location.hash = '#contact') },
    { label: 'copy --email', hint: 'ayushrajjj24@gmail.com', action: copyEmail },
    { label: 'telegram --open', hint: '@adbcac', action: () => window.open('https://t.me/adbcac', '_blank', 'noopener') },
    { label: 'discord --open', hint: '@ayush.rajj', action: () => window.open('https://discord.com/users/773574818121383958', '_blank', 'noopener') },
    { label: 'theme --toggle', hint: 'dark / light', action: toggleTheme },
    { label: 'plate --spiral', hint: 'Plate 01', action: () => setPlateMode(0) },
    { label: 'plate --epicycloid', hint: 'Plate 02', action: () => setPlateMode(1) },
    { label: 'plate --galois', hint: 'Plate 03', action: () => setPlateMode(2) },
    { label: 'plate --harmonic', hint: 'Plate 04', action: () => setPlateMode(3) }
  ];

  const cmdInput = document.getElementById('cmd-input');
  const cmdList = document.getElementById('cmd-list');
  let sel = 0;

  function renderCmds(q = '') {
    const filtered = COMMANDS.filter((c) => c.label.includes(q.toLowerCase()) || c.hint.includes(q.toLowerCase()));
    sel = Math.min(sel, Math.max(0, filtered.length - 1));
    cmdList.innerHTML = '';
    filtered.forEach((cmd, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'cmd-item' + (idx === sel ? ' is-selected' : '');
      btn.innerHTML = `<span>${cmd.label}</span><span class="cmd-hint">${cmd.hint}</span>`;
      btn.addEventListener('click', () => { closePalette(); cmd.action(); });
      cmdList.appendChild(btn);
    });
    return filtered;
  }

  function openPalette() {
    palette.removeAttribute('hidden');
    cmdInput.value = '';
    sel = 0;
    renderCmds();
    if (!isTouch) setTimeout(() => cmdInput.focus(), 10);
  }
  function closePalette() { palette.setAttribute('hidden', ''); }

  hudBR.addEventListener('click', openPalette);
  palette.querySelector('.cmd-backdrop').addEventListener('click', closePalette);
  cmdInput.addEventListener('input', () => { sel = 0; renderCmds(cmdInput.value); });
  cmdInput.addEventListener('keydown', (e) => {
    const items = renderCmds(cmdInput.value);
    if (e.key === 'ArrowDown') { e.preventDefault(); sel = (sel + 1) % Math.max(1, items.length); renderCmds(cmdInput.value); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); sel = (sel - 1 + Math.max(1, items.length)) % Math.max(1, items.length); renderCmds(cmdInput.value); }
    else if (e.key === 'Enter' && items[sel]) { e.preventDefault(); closePalette(); items[sel].action(); }
    else if (e.key === 'Escape') closePalette();
  });
  document.addEventListener('keydown', (e) => {
    const tag = (document.activeElement && document.activeElement.tagName) || '';
    const typing = tag === 'INPUT' || tag === 'TEXTAREA';
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      palette.hasAttribute('hidden') ? openPalette() : closePalette();
    } else if (e.key === '/' && !typing && palette.hasAttribute('hidden')) {
      e.preventDefault();
      openPalette();
    } else if (e.key === 'Escape' && !palette.hasAttribute('hidden')) {
      closePalette();
    }
  });
})();
