/* Drape background — vanilla port of the Kokonut UI "drape-background" component. */
(function () {
  'use strict';

  function mount(selector, opts) {
    opts = opts || {};
    const root = typeof selector === 'string' ? document.querySelector(selector) : selector;
    if (!root) return;
    const wind = opts.wind != null ? opts.wind : 0.6;
    const interactive = opts.interactive !== false;

    root.classList.add('drape-root');
    const canvas = document.createElement('canvas');
    canvas.className = 'drape-canvas';
    canvas.setAttribute('aria-hidden', 'true');
    root.appendChild(canvas);
    const ctx = canvas.getContext('2d');

    let w = 0, h = 0, dpr = Math.min(window.devicePixelRatio || 1, 2);
    const mouse = { x: 0, y: 0, active: false };
    const folds = [];
    const COLS = 46;

    function resize() {
      const r = root.getBoundingClientRect();
      w = Math.max(1, r.width);
      h = Math.max(1, r.height);
      canvas.width = w * dpr;
      canvas.height = h * dpr;
      canvas.style.width = w + 'px';
      canvas.style.height = h + 'px';
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      buildFolds();
    }

    function buildFolds() {
      folds.length = 0;
      for (let i = 0; i <= COLS; i++) {
        const t = i / COLS;
        const x = (w * 1.16) * t - (w * 0.08);
        let phase = 0;
        for (let c = 0; c < i; c++) phase += (Math.PI * 2 / 4) * (1 + 0.3 * Math.sin(c * 0.9));
        folds.push({ baseX: x, phase: phase, off: 0, vel: 0 });
      }
    }

    let t0 = performance.now();
    function step(now) {
      const dt = Math.min(0.05, (now - t0) / 1000);
      t0 = now;
      for (let i = 0; i < folds.length; i++) {
        const f = folds[i];
        const breeze = Math.sin(now * 0.0008 + f.phase) * 12 * wind
                    + Math.sin(now * 0.0013 + f.phase * 1.7) * 6 * wind;
        let target = breeze;
        if (mouse.active) {
          const dx = f.baseX + f.off - mouse.x;
          const dist = Math.abs(dx);
          if (dist < 140) target += (dx > 0 ? 1 : -1) * (140 - dist) * 0.6;
        }
        const acc = (target - f.off) * 8;
        f.vel = (f.vel + acc * dt) * 0.92;
        f.off += f.vel * dt * 60;
      }

      ctx.clearRect(0, 0, w, h);
      const g = ctx.createLinearGradient(0, 0, 0, h);
      g.addColorStop(0, '#fafafa');
      g.addColorStop(1, '#f4f4f5');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);

      for (let i = 0; i < folds.length - 1; i++) {
        const a = folds[i], b = folds[i + 1];
        const ax = a.baseX + a.off, bx = b.baseX + b.off;
        const depth = Math.abs(a.off - b.off);
        const shade = Math.max(0, Math.min(1, depth / 40));
        ctx.beginPath();
        ctx.moveTo(ax, -20);
        ctx.lineTo(bx, -20);
        ctx.lineTo(bx, h + 20);
        ctx.lineTo(ax, h + 20);
        ctx.closePath();
        const lightness = 235 - shade * 40;
        ctx.fillStyle = 'rgb(' + lightness + ',' + lightness + ',' + (lightness + 5) + ')';
        ctx.fill();
        ctx.strokeStyle = 'rgba(255,255,255,0.6)';
        ctx.lineWidth = 0.5;
        ctx.beginPath();
        ctx.moveTo(ax, -20);
        ctx.lineTo(ax, h + 20);
        ctx.stroke();
      }
      ctx.fillStyle = '#d4d4d8';
      ctx.fillRect(0, -6, w, 6);

      requestAnimationFrame(step);
    }

    function onMove(e) {
      const r = root.getBoundingClientRect();
      mouse.x = e.clientX - r.left;
      mouse.y = e.clientY - r.top;
      mouse.active = true;
    }
    function onLeave() { mouse.active = false; }

    if (interactive) {
      root.addEventListener('pointermove', onMove);
      root.addEventListener('pointerleave', onLeave);
    }
    window.addEventListener('resize', resize);
    resize();
    root.classList.add('is-ready');
    requestAnimationFrame(() => { resize(); requestAnimationFrame(step); });
  }

  window.Drape = { mount: mount };
})();
