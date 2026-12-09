/* 좌표 평면 캔버스: 격자, 축, 이동/확대(마우스·터치), 곡선 그리기 도우미 */
'use strict';
ML.Plot = class Plot {
  constructor(canvas, opt = {}) {
    this.cv = canvas; this.ctx = canvas.getContext('2d');
    this.opt = opt;
    this.view = { xmin: -10, xmax: 10, ymin: -6, ymax: 6 };
    this.W = 1; this.H = 1; this.layers = null; this._raf = 0;
    this.ptrs = new Map();
    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(canvas.parentElement);
    this.bind();
  }
  resize() {
    const r = this.cv.parentElement.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) return;
    const W = Math.round(r.width), H = Math.round(r.height);
    if (this.W > 1 && (W !== this.W || H !== this.H) && !this.opt.stretch) {
      // 화면 크기가 바뀌어도 축척과 중심 유지
      const v = this.view, cx = (v.xmin + v.xmax) / 2, cy = (v.ymin + v.ymax) / 2;
      const sx = (v.xmax - v.xmin) / this.W * W / 2, sy = (v.ymax - v.ymin) / this.H * H / 2;
      this.view = { xmin: cx - sx, xmax: cx + sx, ymin: cy - sy, ymax: cy + sy };
    } else if (this.W <= 1 && this.opt.equal !== false) {
      this.W = W; this.H = H; this.equalize();
    }
    this.W = W; this.H = H;
    const dpr = window.devicePixelRatio || 1; this.dpr = dpr;
    this.cv.width = Math.round(W * dpr); this.cv.height = Math.round(H * dpr);
    this.draw();
    this.opt.onView && this.opt.onView(this.view);
  }
  // 좌표 변환
  sx(x) { const v = this.view; return (x - v.xmin) / (v.xmax - v.xmin) * this.W; }
  sy(y) { const v = this.view; return this.H - (y - v.ymin) / (v.ymax - v.ymin) * this.H; }
  ix(px) { const v = this.view; return v.xmin + px / this.W * (v.xmax - v.xmin); }
  iy(py) { const v = this.view; return v.ymin + (this.H - py) / this.H * (v.ymax - v.ymin); }

  setView(v, silent) {
    if (!(v.xmax > v.xmin) || !(v.ymax > v.ymin)) return;
    this.view = { ...v }; this.draw();
    if (!silent && this.opt.onView) this.opt.onView(this.view);
  }
  equalize() { // x축 범위를 기준으로 1:1
    const v = this.view, cy = (v.ymin + v.ymax) / 2;
    const hy = (v.xmax - v.xmin) / this.W * this.H / 2;
    this.setView({ xmin: v.xmin, xmax: v.xmax, ymin: cy - hy, ymax: cy + hy });
  }
  zoom(f, px = this.W / 2, py = this.H / 2) {
    const v = this.view, x = this.ix(px), y = this.iy(py);
    const span = (v.xmax - v.xmin) * f;
    if (span < 1e-9 || span > 1e9) return;
    this.setView({ xmin: x - (x - v.xmin) * f, xmax: x + (v.xmax - x) * f, ymin: y - (y - v.ymin) * f, ymax: y + (v.ymax - y) * f });
  }
  pan(dx, dy) {
    const v = this.view, ux = (v.xmax - v.xmin) / this.W, uy = (v.ymax - v.ymin) / this.H;
    this.setView({ xmin: v.xmin - dx * ux, xmax: v.xmax - dx * ux, ymin: v.ymin + dy * uy, ymax: v.ymax + dy * uy });
  }

  bind() {
    const cv = this.cv, pos = e => { const r = cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
    let start = null, moved = 0, pinch = null, grab = null;
    cv.addEventListener('pointerdown', e => {
      cv.setPointerCapture(e.pointerId);
      this.ptrs.set(e.pointerId, pos(e));
      if (this.ptrs.size === 1) {
        start = pos(e); moved = 0;
        // onGrab 이 끌기 처리기를 돌려주면 화면 이동 대신 그 물체를 끈다 (도형의 점 등)
        grab = this.opt.onGrab ? this.opt.onGrab(this.ix(start[0]), this.iy(start[1]), start[0], start[1]) || null : null;
      } else if (grab) { const g = grab; grab = null; g.end && g.end(true); } // 두 손가락: 끌기를 끝내고 확대로
      if (this.ptrs.size === 2) {
        const [a, b] = [...this.ptrs.values()];
        pinch = { d: Math.hypot(a[0] - b[0], a[1] - b[1]), c: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] };
      }
    });
    cv.addEventListener('pointermove', e => {
      const p = pos(e);
      if (this.ptrs.has(e.pointerId)) {
        const prev = this.ptrs.get(e.pointerId); this.ptrs.set(e.pointerId, p);
        if (this.ptrs.size === 2 && pinch) {
          const [a, b] = [...this.ptrs.values()];
          const d = Math.hypot(a[0] - b[0], a[1] - b[1]), c = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
          this.pan(c[0] - pinch.c[0], c[1] - pinch.c[1]);
          if (d > 10) this.zoom(pinch.d / d, c[0], c[1]);
          pinch = { d, c }; moved = 99;
        } else if (this.ptrs.size === 1) {
          moved += Math.abs(p[0] - prev[0]) + Math.abs(p[1] - prev[1]);
          if (moved > 3) {
            cv.classList.add('dragging');
            if (grab) grab.move(this.ix(p[0]), this.iy(p[1]));
            else this.pan(p[0] - prev[0], p[1] - prev[1]);
          }
        }
      }
      this.opt.onHover && this.opt.onHover(this.ix(p[0]), this.iy(p[1]), p[0], p[1], e.pointerType);
    });
    const up = e => {
      if (!this.ptrs.has(e.pointerId)) return;
      this.ptrs.delete(e.pointerId);
      if (this.ptrs.size < 2) pinch = null;
      if (this.ptrs.size === 0) {
        cv.classList.remove('dragging');
        if (grab) { const g = grab; grab = null; g.end && g.end(moved > 3); }
        if (moved <= 3 && start && this.opt.onClick) this.opt.onClick(this.ix(start[0]), this.iy(start[1]), start[0], start[1]);
        start = null;
      }
    };
    cv.addEventListener('pointerup', up);
    cv.addEventListener('pointercancel', up);
    cv.addEventListener('pointerleave', e => { if (!this.ptrs.size && this.opt.onHover) this.opt.onHover(null); });
    cv.addEventListener('wheel', e => {
      e.preventDefault();
      const [px, py] = pos(e);
      const dy = e.deltaMode === 1 ? e.deltaY * 30 : e.deltaY;
      this.zoom(Math.pow(1.0015, Math.max(-300, Math.min(300, dy))), px, py);
    }, { passive: false });
    cv.addEventListener('dblclick', e => { const [px, py] = pos(e); this.zoom(e.shiftKey ? 2 : 0.5, px, py); });
  }

  draw() {
    if (this._raf) return;
    this._raf = requestAnimationFrame(() => { this._raf = 0; this.render(); });
  }
  render() {
    const c = this.ctx, W = this.W, H = this.H;
    c.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    c.clearRect(0, 0, W, H); c.fillStyle = '#fff'; c.fillRect(0, 0, W, H);
    this.grid();
    if (this.layers) { c.save(); try { this.layers(this); } catch (e) { console.error(e); } c.restore(); }
  }
  static step(span, px, target) {
    const raw = span / Math.max(1, px / target), p = Math.pow(10, Math.floor(Math.log10(raw))), m = raw / p;
    const k = m < 1.5 ? 1 : m < 3.5 ? 2 : m < 7.5 ? 5 : 10;
    return { step: k * p, minor: k * p / (k === 2 ? 4 : 5) };
  }
  static label(v, step) {
    if (Math.abs(v) < step * 1e-6) return '0';
    const a = Math.abs(v);
    if (a >= 1e6 || a < 1e-4) return v.toExponential(Math.max(0, Math.min(6, -Math.floor(Math.log10(step)) + Math.floor(Math.log10(a))))).replace('e+', 'e');
    const d = Math.max(0, -Math.floor(Math.log10(step) + 1e-9));
    return (+v.toFixed(d)).toString().replace('-', '−');
  }
  grid() {
    const c = this.ctx, W = this.W, H = this.H, v = this.view;
    const narrow = W < 520;
    const gx = Plot.step(v.xmax - v.xmin, W, narrow ? 70 : 90), gy = Plot.step(v.ymax - v.ymin, H, narrow ? 60 : 80);
    const lines = (st, col) => {
      c.beginPath(); c.strokeStyle = col; c.lineWidth = 1;
      for (let x = Math.ceil(v.xmin / st.x) * st.x; x <= v.xmax; x += st.x) { const p = Math.round(this.sx(x)) + .5; c.moveTo(p, 0); c.lineTo(p, H); }
      for (let y = Math.ceil(v.ymin / st.y) * st.y; y <= v.ymax; y += st.y) { const p = Math.round(this.sy(y)) + .5; c.moveTo(0, p); c.lineTo(W, p); }
      c.stroke();
    };
    lines({ x: gx.minor, y: gy.minor }, '#efece4');
    lines({ x: gx.step, y: gy.step }, '#dcd7cb');
    // 축
    const ax = Math.round(this.sy(0)) + .5, ay = Math.round(this.sx(0)) + .5;
    c.strokeStyle = '#3a3d44'; c.lineWidth = 1; c.beginPath();
    if (ax > 0 && ax < H) { c.moveTo(0, ax); c.lineTo(W, ax); }
    if (ay > 0 && ay < W) { c.moveTo(ay, 0); c.lineTo(ay, H); }
    c.stroke();
    // 눈금 숫자 (축이 화면 밖이면 가장자리에 고정)
    c.font = '11px ui-monospace, Menlo, Consolas, monospace'; c.fillStyle = '#686c74';
    const ly = Math.min(H - 16, Math.max(4, ax + 4));
    c.textAlign = 'center'; c.textBaseline = 'top';
    for (let x = Math.ceil(v.xmin / gx.step) * gx.step; x <= v.xmax; x += gx.step) {
      if (Math.abs(x) < gx.step / 2) continue;
      const p = this.sx(x); if (p < 12 || p > W - 12) continue;
      this.halo(Plot.label(x, gx.step), p, ly);
    }
    c.textAlign = 'right'; c.textBaseline = 'middle';
    let lx = Math.min(W - 4, Math.max(30, ay - 5));
    if (ay < 30) { c.textAlign = 'left'; lx = Math.max(4, ay + 5); }
    for (let y = Math.ceil(v.ymin / gy.step) * gy.step; y <= v.ymax; y += gy.step) {
      if (Math.abs(y) < gy.step / 2) continue;
      const p = this.sy(y); if (p < 10 || p > H - 10) continue;
      this.halo(Plot.label(y, gy.step), lx, p);
    }
    if (ax > 0 && ax < H && ay > 0 && ay < W) { c.textAlign = 'right'; c.textBaseline = 'top'; this.halo('0', ay - 4, ax + 4); }
  }
  halo(t, x, y) { const c = this.ctx; c.save(); c.strokeStyle = '#fff'; c.lineWidth = 3; c.strokeText(t, x, y); c.restore(); c.fillText(t, x, y); }

  /* ---- 그리기 도우미 ---- */
  stroke(o = {}) { const c = this.ctx; c.strokeStyle = o.color || '#2c4f8f'; c.lineWidth = o.width || 2; c.setLineDash(o.dash || []); c.lineJoin = 'round'; c.lineCap = 'round'; }
  fn(f, o = {}) { // y = f(x)
    const c = this.ctx, H = this.H, x0 = o.from ?? this.view.xmin, x1 = o.to ?? this.view.xmax;
    const p0 = Math.max(0, this.sx(x0)), p1 = Math.min(this.W, this.sx(x1));
    if (p1 <= p0) return;
    this.stroke(o); c.beginPath();
    let pen = false, prev = null;
    const n = Math.ceil((p1 - p0) * 2);
    for (let i = 0; i <= n; i++) {
      const px = p0 + (p1 - p0) * i / n, y = f(this.ix(px));
      if (!isFinite(y)) { pen = false; prev = null; continue; }
      const py = Math.max(-1e4, Math.min(1e4, this.sy(y)));
      if (pen && prev !== null && Math.abs(py - prev) > H * 1.2 && ((py < 0 || py > H) || (prev < 0 || prev > H))) pen = false;
      pen ? c.lineTo(px, py) : c.moveTo(px, py);
      pen = true; prev = py;
    }
    c.stroke();
  }
  fnY(g, o = {}) { // x = g(y)
    const c = this.ctx, W = this.W; this.stroke(o); c.beginPath(); let pen = false, prev = null;
    const n = this.H * 2;
    for (let i = 0; i <= n; i++) {
      const py = this.H * i / n, x = g(this.iy(py));
      if (!isFinite(x)) { pen = false; continue; }
      const px = Math.max(-1e4, Math.min(1e4, this.sx(x)));
      if (pen && Math.abs(px - prev) > W * 1.2) pen = false;
      pen ? c.lineTo(px, py) : c.moveTo(px, py); pen = true; prev = px;
    }
    c.stroke();
  }
  param(fx, fy, t0, t1, o = {}) {
    const c = this.ctx, n = o.n || 1500; this.stroke(o); c.beginPath(); let pen = false, prev = null;
    for (let i = 0; i <= n; i++) {
      const t = t0 + (t1 - t0) * i / n, x = fx(t), y = fy(t);
      if (!isFinite(x) || !isFinite(y)) { pen = false; continue; }
      const px = Math.max(-1e4, Math.min(1e4, this.sx(x))), py = Math.max(-1e4, Math.min(1e4, this.sy(y)));
      if (pen && prev && Math.hypot(px - prev[0], py - prev[1]) > Math.max(this.W, this.H)) pen = false;
      pen ? c.lineTo(px, py) : c.moveTo(px, py); pen = true; prev = [px, py];
    }
    c.stroke();
  }
  implicit(F, o = {}) { // F(x,y) = 0, 마칭 스퀘어
    const c = this.ctx, s = o.cell || 5, nx = Math.ceil(this.W / s) + 1, ny = Math.ceil(this.H / s) + 1;
    const g = new Float64Array(nx * ny);
    for (let j = 0; j < ny; j++) { const y = this.iy(j * s); for (let i = 0; i < nx; i++) g[j * nx + i] = F(this.ix(i * s), y); }
    this.stroke(o); c.beginPath();
    const lerp = (a, b) => a / (a - b);
    for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
      const a = g[j * nx + i], b = g[j * nx + i + 1], d = g[(j + 1) * nx + i], e = g[(j + 1) * nx + i + 1];
      if (!isFinite(a) || !isFinite(b) || !isFinite(d) || !isFinite(e)) continue;
      const pts = [], X = i * s, Y = j * s;
      if ((a > 0) !== (b > 0)) pts.push([X + s * lerp(a, b), Y]);
      if ((b > 0) !== (e > 0)) pts.push([X + s, Y + s * lerp(b, e)]);
      if ((d > 0) !== (e > 0)) pts.push([X + s * lerp(d, e), Y + s]);
      if ((a > 0) !== (d > 0)) pts.push([X, Y + s * lerp(a, d)]);
      if (pts.length >= 2) {
        // 점근선에서 생기는 가짜 선 제거: 값의 크기가 너무 크면 건너뜀
        const m = Math.max(Math.abs(a), Math.abs(b), Math.abs(d), Math.abs(e));
        const sc = (this.view.xmax - this.view.xmin) + (this.view.ymax - this.view.ymin);
        if (o.guard !== false && m > 1e3 * Math.max(1, sc * sc)) continue;
        c.moveTo(pts[0][0], pts[0][1]); c.lineTo(pts[1][0], pts[1][1]);
        if (pts.length === 4) { c.moveTo(pts[2][0], pts[2][1]); c.lineTo(pts[3][0], pts[3][1]); }
      }
    }
    c.stroke();
  }
  line(pts, o = {}) { const c = this.ctx; this.stroke(o); c.beginPath(); pts.forEach(([x, y], i) => i ? c.lineTo(this.sx(x), this.sy(y)) : c.moveTo(this.sx(x), this.sy(y))); if (o.close) c.closePath(); if (o.fill) { c.fillStyle = o.fill; c.fill(); } if (o.width !== 0) c.stroke(); }
  dot(x, y, o = {}) {
    const c = this.ctx, px = this.sx(x), py = this.sy(y); if (!isFinite(px) || !isFinite(py)) return;
    c.beginPath(); c.arc(px, py, o.r || 4, 0, Math.PI * 2);
    c.fillStyle = o.hollow ? '#fff' : (o.color || '#2c4f8f'); c.fill();
    c.lineWidth = 1.5; c.strokeStyle = o.color || '#2c4f8f'; c.setLineDash([]); c.stroke();
    if (o.label) { c.font = '12px ui-monospace, Menlo, Consolas, monospace'; c.fillStyle = '#23262d'; c.textAlign = 'left'; c.textBaseline = 'bottom'; this.halo(o.label, px + 7, py - 5); }
  }
  /* 화면 안 y 범위 자동 맞춤 */
  fitY(fs, pad = 0.12) {
    let lo = Infinity, hi = -Infinity; const v = this.view;
    for (const f of fs) for (let i = 0; i <= 400; i++) {
      const y = f(v.xmin + (v.xmax - v.xmin) * i / 400); if (isFinite(y) && Math.abs(y) < 1e8) { lo = Math.min(lo, y); hi = Math.max(hi, y); }
    }
    if (!isFinite(lo)) return;
    if (hi - lo < 1e-9) { lo -= 1; hi += 1; }
    const p = (hi - lo) * pad; this.setView({ xmin: v.xmin, xmax: v.xmax, ymin: lo - p, ymax: hi + p });
  }
};
