/* 도형: 점·선분·직선·원·다각형을 좌표 평면에 그리고 길이·넓이·각도를 재는 작업 공간 */
'use strict';
(() => {
  const { $, esc, store } = ML;
  const B = '#2c4f8f', SEL = '#c0392b', FILL = 'rgba(44,79,143,.10)', FILL_SEL = 'rgba(192,57,43,.10)', GR = '#686c74';
  const TOOLS = [
    ['move', '선택·이동', '점을 끌어 옮기고, 도형을 눌러 측정값을 봅니다'],
    ['point', '점', '빈 곳을 누르면 점이 생깁니다'],
    ['seg', '선분', '두 점을 차례로 누르세요'],
    ['line', '직선', '직선이 지날 두 점을 누르세요'],
    ['circle', '원', '중심, 원 위의 한 점 순서로 누르세요'],
    ['poly', '다각형', '꼭짓점을 차례로 누르고, 첫 점을 다시 누르면 닫힙니다']
  ];
  const KIND = { seg: '선분', line: '직선', circle: '원', poly: '다각형', pt: '점' };

  const plot = new ML.Plot($('#oCanvas'), { onClick: click, onGrab: grab, onHover: hover });
  plot.setView({ xmin: -8, xmax: 8, ymin: -5, ymax: 5 }, true);
  const tip = $('#oTip');

  let S = load();             // { objs: [...], seq }
  let tool = store.get('geo.tool', 'move');
  let opts = Object.assign({ len: true, ang: true, snap: true }, store.get('geo.opts', {}));
  let pend = [];              // 작도 중인 점 id
  let sel = null;             // 선택한 물체 id
  let hoverPt = null;
  const undo = [];

  function load() {
    const d = store.get('geo', null);
    if (d && Array.isArray(d.objs)) return { objs: d.objs.filter(o => o && o.id && KIND[o.t]), seq: d.seq | 0 };
    return { objs: [], seq: 0 };
  }
  const save = () => store.set('geo', S);
  const snapshot = () => { undo.push(JSON.stringify(S)); if (undo.length > 60) undo.shift(); };
  const byId = id => S.objs.find(o => o.id === id);
  const pts = () => S.objs.filter(o => o.t === 'pt');
  const P = id => { const o = byId(id); return o && o.t === 'pt' ? o : null; };

  // 점 이름: A, B, … Z, A₁, B₁ …
  const SUB = '₀₁₂₃₄₅₆₇₈₉';
  function nextName() {
    const used = new Set(pts().map(p => p.name));
    for (let i = 0; ; i++) {
      const n = String.fromCharCode(65 + i % 26) + (i >= 26 ? String(Math.floor(i / 26)).replace(/\d/g, d => SUB[d]) : '');
      if (!used.has(n)) return n;
    }
  }
  // 격자 맞춤: 화면 축척에 맞춰 0.5·1·5 … 단위로
  function snapStep() { const s = ML.Plot.step(plot.view.xmax - plot.view.xmin, plot.W, 90).minor; return Math.max(s, 1e-6); }
  const snap = v => { if (!opts.snap) return +v.toFixed(10); const s = snapStep(); return +(Math.round(v / s) * s).toFixed(10); };
  function addPoint(x, y) {
    const sx = snap(x), sy = snap(y);
    const same = pts().find(q => Math.abs(q.x - sx) < 1e-9 && Math.abs(q.y - sy) < 1e-9);
    if (same) return same; // 격자에 맞추다 같은 자리가 되면 겹친 점을 새로 만들지 않고 있던 점을 쓴다
    const p = { id: 'g' + (++S.seq), t: 'pt', x: sx, y: sy, name: nextName() };
    S.objs.push(p); return p;
  }
  const TOUCH = matchMedia('(pointer: coarse)').matches;
  function hitPoint(px, py, r = TOUCH ? 20 : 12) {
    let best = null;
    for (const p of pts()) { const d = Math.hypot(plot.sx(p.x) - px, plot.sy(p.y) - py); if (d < r && (!best || d < best.d)) best = { p, d }; }
    return best && best.p;
  }

  /* ---------- 계산 ---------- */
  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const polyPts = o => o.ps.map(P).filter(Boolean);
  const signedArea = ps => ps.reduce((s, p, i) => { const q = ps[(i + 1) % ps.length]; return s + p.x * q.y - q.x * p.y; }, 0) / 2;
  function angles(ps) { // 내각(도)과 그리기용 시작·끝 각(라디안)
    const ccw = signedArea(ps) > 0, n = ps.length;
    return ps.map((v, i) => {
      const prev = ps[(i - 1 + n) % n], next = ps[(i + 1) % n];
      const aw = Math.atan2(next.y - v.y, next.x - v.x), au = Math.atan2(prev.y - v.y, prev.x - v.x);
      const [a0, a1] = ccw ? [aw, au] : [au, aw];
      let sweep = a1 - a0; while (sweep < 0) sweep += 2 * Math.PI; while (sweep >= 2 * Math.PI) sweep -= 2 * Math.PI;
      return { v, a0, sweep, deg: sweep * 180 / Math.PI };
    });
  }
  function selfCross(ps) {
    const n = ps.length, cr = (a, b, c) => (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
      if (Math.abs(i - j) <= 1 || (i === 0 && j === n - 1)) continue;
      const a = ps[i], b = ps[(i + 1) % n], c = ps[j], d = ps[(j + 1) % n];
      if (cr(a, b, c) * cr(a, b, d) < 0 && cr(c, d, a) * cr(c, d, b) < 0) return true;
    }
    return false;
  }
  const f = (v, p = 6) => ML.fmt(Math.abs(v) < 1e-10 ? 0 : v, p);
  const pt = p => `(${f(p.x)}, ${f(p.y)})`;
  function lineEq(a, b) {
    const dx = b.x - a.x, dy = b.y - a.y;
    if (Math.abs(dx) < 1e-12) return `x = ${f(a.x)}`;
    const m = dy / dx, c = a.y - m * a.x;
    const mt = Math.abs(m) < 1e-12 ? '' : `${Math.abs(m - 1) < 1e-12 ? '' : Math.abs(m + 1) < 1e-12 ? '−' : f(m)}x`;
    const ct = Math.abs(c) < 1e-12 ? '' : `${mt ? (c > 0 ? ' + ' : ' − ') : (c < 0 ? '−' : '')}${f(Math.abs(c))}`;
    return `y = ${mt || ct ? mt + ct : '0'}`;
  }

  function measure(o) {
    if (o.t === 'pt') return [['좌표', pt(o)], ['원점까지 거리', f(Math.hypot(o.x, o.y))]];
    if (o.t === 'seg' || o.t === 'line') {
      const a = P(o.a), b = P(o.b), dx = b.x - a.x, dy = b.y - a.y;
      const rows = [['두 점', `${a.name}${pt(a)}, ${b.name}${pt(b)}`], ['방정식', lineEq(a, b)],
        ['기울기', Math.abs(dx) < 1e-12 ? '없음 (세로선)' : f(dy / dx)], ['x축과 이루는 각', f(((Math.atan2(dy, dx) * 180 / Math.PI) + 180) % 180, 5) + '°']];
      if (o.t === 'seg') rows.splice(1, 0, ['길이', f(dist(a, b))], ['중점', pt({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 })]);
      return rows;
    }
    if (o.t === 'circle') {
      const c = P(o.c), r = dist(c, P(o.p));
      const sq = (v, n) => Math.abs(v) < 1e-12 ? n + '²' : `(${n} ${v > 0 ? '−' : '+'} ${f(Math.abs(v))})²`;
      return [['중심', `${c.name}${pt(c)}`], ['반지름', f(r)], ['지름', f(2 * r)], ['둘레', f(2 * Math.PI * r)], ['넓이', f(Math.PI * r * r)],
        ['방정식', `${sq(c.x, 'x')} + ${sq(c.y, 'y')} = ${f(r * r)}`]];
    }
    const ps = polyPts(o), n = ps.length;
    const sides = ps.map((p, i) => [p, ps[(i + 1) % n]]);
    const lens = sides.map(([a, b]) => dist(a, b)), per = lens.reduce((s, v) => s + v, 0);
    const rows = [['꼭짓점', ps.map(p => p.name).join('')], ['둘레', f(per)]];
    if (selfCross(ps)) rows.push(['넓이', '변이 서로 엇갈려 계산하지 않습니다']);
    else {
      rows.push(['넓이', f(Math.abs(signedArea(ps)))]);
      const ang = angles(ps);
      rows.push(['내각', ang.map(a => `∠${a.v.name} ${f(a.deg, 5)}°`).join(', ')], ['내각의 합', f(ang.reduce((s, a) => s + a.deg, 0), 6) + '°']);
      if (n === 3) {
        const [a, b, c] = ps, [ab, bc, ca] = lens, area = Math.abs(signedArea(ps)), mx = Math.max(...ang.map(x => x.deg));
        const eq = (x, y) => Math.abs(x - y) < 1e-9 * Math.max(1, x, y);
        const kind = (Math.abs(mx - 90) < 1e-7 ? '직각' : mx > 90 ? '둔각' : '예각') + '삼각형' +
          (eq(ab, bc) && eq(bc, ca) ? ' · 정삼각형' : eq(ab, bc) || eq(bc, ca) || eq(ca, ab) ? ' · 이등변삼각형' : '');
        const G = { x: (a.x + b.x + c.x) / 3, y: (a.y + b.y + c.y) / 3 };
        rows.push(['종류', kind], ['무게중심', pt(G)], ['외접원 반지름', f(ab * bc * ca / (4 * area))], ['내접원 반지름', f(2 * area / per)]);
      }
    }
    rows.push(['변의 길이', sides.map(([p, q], i) => `${p.name}${q.name} ${f(lens[i])}`).join(', ')]);
    return rows;
  }
  const label = o => o.t === 'pt' ? `점 ${o.name}` : o.t === 'poly' ? `${polyPts(o).length === 3 ? '삼각형' : polyPts(o).length === 4 ? '사각형' : polyPts(o).length + '각형'} ${polyPts(o).map(p => p.name).join('')}`
    : o.t === 'circle' ? `원 ${P(o.c).name}` : `${KIND[o.t]} ${P(o.a).name}${P(o.b).name}`;

  /* ---------- 그리기 ---------- */
  plot.layers = p => {
    const c = p.ctx;
    const shapes = S.objs.filter(o => o.t !== 'pt');
    // 다각형 → 원 → 선 순서로 (점은 맨 위)
    for (const o of shapes.filter(o => o.t === 'poly')) {
      const ps = polyPts(o); if (ps.length < 2) continue;
      p.line(ps.map(q => [q.x, q.y]), { color: o.id === sel ? SEL : B, width: 2, fill: o.id === sel ? FILL_SEL : FILL, close: true });
    }
    for (const o of shapes.filter(o => o.t === 'circle')) {
      const ce = P(o.c), r = dist(ce, P(o.p));
      p.stroke({ color: o.id === sel ? SEL : B, width: 2 });
      c.beginPath(); c.ellipse(p.sx(ce.x), p.sy(ce.y), Math.abs(p.sx(ce.x + r) - p.sx(ce.x)), Math.abs(p.sy(ce.y + r) - p.sy(ce.y)), 0, 0, 2 * Math.PI);
      c.fillStyle = o.id === sel ? FILL_SEL : FILL; c.fill(); c.stroke();
    }
    for (const o of shapes.filter(o => o.t === 'seg' || o.t === 'line')) {
      const a = P(o.a), b = P(o.b);
      if (o.t === 'line') { // 화면 끝까지 늘인다
        const v = p.view, L = (v.xmax - v.xmin + v.ymax - v.ymin) * 2, dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 1;
        p.line([[a.x - dx / d * L, a.y - dy / d * L], [a.x + dx / d * L, a.y + dy / d * L]], { color: o.id === sel ? SEL : B, width: 2 });
      } else p.line([[a.x, a.y], [b.x, b.y]], { color: o.id === sel ? SEL : B, width: 2.2 });
    }
    // 길이·각도 표시: 화면에서 너무 작으면 빼고, 다른 글자·점 이름과 겹치는 글자는 그리지 않는다
    const taken = pts().map(q => { const x = p.sx(q.x), y = p.sy(q.y); return [x - 7, y - 7, x + 7 + q.name.length * 8, y + 7 - 22 + 22]; })
      .concat(pts().map(q => { const x = p.sx(q.x), y = p.sy(q.y); return [x + 5, y - 22, x + 9 + q.name.length * 8, y - 4]; }));
    const put = (text, x, y, color) => {
      c.font = '11px ui-monospace, Menlo, Consolas, monospace'; c.textAlign = 'center'; c.textBaseline = 'middle';
      const w = c.measureText(text).width / 2 + 2, box = [x - w, y - 8, x + w, y + 8];
      if (taken.some(t => box[0] < t[2] && box[2] > t[0] && box[1] < t[3] && box[3] > t[1])) return false;
      taken.push(box); c.fillStyle = color; p.halo(text, x, y); return true;
    };
    const lenLabel = (a, b, flip) => {
      const mx = (p.sx(a.x) + p.sx(b.x)) / 2, my = (p.sy(a.y) + p.sy(b.y)) / 2, dx = p.sx(b.x) - p.sx(a.x), dy = p.sy(b.y) - p.sy(a.y), d = Math.hypot(dx, dy) || 1;
      if (d < 46) return;
      const s = flip ? -1 : 1; put(f(dist(a, b), 4), mx + dy / d * 12 * s, my - dx / d * 12 * s, GR);
    };
    if (opts.len) {
      for (const o of shapes) {
        if (o.t === 'seg') lenLabel(P(o.a), P(o.b));
        if (o.t === 'poly') { const ps = polyPts(o), ccw = signedArea(ps) > 0; ps.forEach((q, i) => lenLabel(q, ps[(i + 1) % ps.length], ccw)); }
        if (o.t === 'circle') { const ce = P(o.c), q = P(o.p); p.line([[ce.x, ce.y], [q.x, q.y]], { color: GR, width: 1, dash: [4, 3] }); c.font = '12px ui-monospace, Menlo, Consolas, monospace'; c.textAlign = 'center'; c.textBaseline = 'middle'; lenLabel(ce, q); }
      }
    }
    if (opts.ang) {
      for (const o of shapes.filter(o => o.t === 'poly')) {
        const ps = polyPts(o); if (ps.length < 3 || selfCross(ps)) continue;
        const n = ps.length, side = (i, j) => Math.hypot(p.sx(ps[i].x) - p.sx(ps[j].x), p.sy(ps[i].y) - p.sy(ps[j].y));
        for (const [i, a] of angles(ps).entries()) {
          const near = Math.min(side(i, (i + 1) % n), side(i, (i - 1 + n) % n));
          if (near < 34) continue; // 변이 너무 짧으면 각 표시가 뭉친다
          const x = p.sx(a.v.x), y = p.sy(a.v.y), r = Math.min(18, near * 0.3);
          c.strokeStyle = o.id === sel ? SEL : '#2e7d4a'; c.lineWidth = 1.2; c.setLineDash([]); c.beginPath();
          if (Math.abs(a.deg - 90) < 1e-7) { // 직각 표시
            const u = [Math.cos(a.a0), Math.sin(a.a0)], w = [Math.cos(a.a0 + a.sweep), Math.sin(a.a0 + a.sweep)], k = 11;
            c.moveTo(x + u[0] * k, y - u[1] * k); c.lineTo(x + (u[0] + w[0]) * k, y - (u[1] + w[1]) * k); c.lineTo(x + w[0] * k, y - w[1] * k);
          } else c.arc(x, y, r, -a.a0, -(a.a0 + a.sweep), true);
          c.stroke();
          const mid = a.a0 + a.sweep / 2;
          put(f(a.deg, 4) + '°', x + Math.cos(mid) * (r + 16), y - Math.sin(mid) * (r + 16), '#2e7d4a');
        }
      }
    }
    // 작도 중인 다각형 미리 보기
    if (tool === 'poly' && pend.length > 1) p.line(pend.map(P).filter(Boolean).map(q => [q.x, q.y]), { color: SEL, width: 1.5, dash: [5, 4] });
    for (const q of pts()) {
      const on = q.id === sel || pend.includes(q.id) || q.id === hoverPt;
      p.dot(q.x, q.y, { color: on ? SEL : '#23262d', r: on ? 5.5 : 4.5, label: q.name });
    }
  };

  /* ---------- 입력 ---------- */
  function pointAt(x, y, px, py) { return hitPoint(px, py) || addPoint(x, y); }
  function click(x, y, px, py) {
    if (tool === 'move') { selectAt(x, y, px, py); return; }
    snapshot();
    usePoint(pointAt(x, y, px, py));
  }
  function usePoint(q) { // 작도 도구로 점 하나를 골랐을 때
    if (tool === 'point') { sel = q.id; return done(`점 ${q.name} ${pt(q)}`); }
    if (tool === 'poly') {
      if (pend.length >= 3 && q.id === pend[0]) return finishPoly();
      if (pend.includes(q.id)) { undo.pop(); return ML.toast('이미 고른 꼭짓점입니다'); }
      pend.push(q.id); ML.status(`꼭짓점 ${pend.length}개 · ${pend.length >= 3 ? '첫 점을 다시 누르거나 [완성]' : '계속 누르세요'}`);
      return refresh();
    }
    // 두 점으로 만드는 도형
    if (!pend.length) { pend = [q.id]; ML.status(`${TOOLS.find(t => t[0] === tool)[1]}: 두 번째 점을 누르세요`); return refresh(); }
    if (q.id === pend[0]) { undo.pop(); return ML.toast('다른 점을 누르세요'); }
    const o = tool === 'circle' ? { t: 'circle', c: pend[0], p: q.id } : { t: tool, a: pend[0], b: q.id };
    o.id = 'g' + (++S.seq); S.objs.push(o); pend = []; sel = o.id;
    done(label(o) + ' 만들었습니다');
  }
  function finishPoly() {
    if (pend.length < 3) return ML.toast('꼭짓점이 3개 이상 필요합니다');
    const o = { id: 'g' + (++S.seq), t: 'poly', ps: pend.slice() }; S.objs.push(o); pend = []; sel = o.id;
    done(label(o) + ' 만들었습니다');
    if (selfCross(polyPts(o))) ML.toast('변이 서로 엇갈린 다각형이에요. 되돌리기로 다시 그릴 수 있어요');
  }
  function done(msg) { save(); refresh(); if (msg) ML.status(msg); }

  function selectAt(x, y, px, py) {
    const q = hitPoint(px, py); if (q) { sel = q.id; return refresh(); }
    const near = [];
    for (const o of S.objs) {
      if (o.t === 'seg' || o.t === 'line') {
        const a = P(o.a), b = P(o.b), ax = plot.sx(a.x), ay = plot.sy(a.y), bx = plot.sx(b.x), by = plot.sy(b.y);
        const L = (bx - ax) ** 2 + (by - ay) ** 2 || 1; let t = ((px - ax) * (bx - ax) + (py - ay) * (by - ay)) / L;
        if (o.t === 'seg') t = Math.max(0, Math.min(1, t));
        near.push([o, Math.hypot(px - ax - t * (bx - ax), py - ay - t * (by - ay))]);
      } else if (o.t === 'circle') {
        const c = P(o.c), r = Math.abs(plot.sx(c.x + dist(c, P(o.p))) - plot.sx(c.x)), d = Math.hypot(px - plot.sx(c.x), py - plot.sy(c.y));
        near.push([o, d <= r ? Math.min(Math.abs(d - r), 8) : d - r]);
      } else if (o.t === 'poly') {
        const ps = polyPts(o); let inside = false;
        for (let i = 0, j = ps.length - 1; i < ps.length; j = i++) if ((ps[i].y > y) !== (ps[j].y > y) && x < (ps[j].x - ps[i].x) * (y - ps[i].y) / (ps[j].y - ps[i].y) + ps[i].x) inside = !inside;
        if (inside) near.push([o, 9]);
      }
    }
    near.sort((a, b) => a[1] - b[1]);
    sel = near.length && near[0][1] < 10 ? near[0][0].id : null;
    refresh();
  }
  function grab(x, y, px, py) {
    if (tool !== 'move' && tool !== 'point') return null;
    const q = hitPoint(px, py); if (!q) return null;
    let moved = false;
    return {
      move(nx, ny) { if (!moved) { snapshot(); moved = true; } q.x = snap(nx); q.y = snap(ny); sel = q.id; plot.draw(); hover(nx, ny); },
      end(m) { if (m && moved) done(`${q.name} ${pt(q)}`); }
    };
  }
  function hover(x, y, px, py) {
    if (x === null) { tip.hidden = true; $('#sPos').textContent = ''; if (hoverPt) { hoverPt = null; plot.draw(); } return; }
    $('#sPos').textContent = `x = ${ML.fmt(x, 5)}   y = ${ML.fmt(y, 5)}`;
    if (px === undefined) return;
    const q = hitPoint(px, py), id = q ? q.id : null;
    if (id !== hoverPt) { hoverPt = id; plot.draw(); }
    if (!q) { tip.hidden = true; return; }
    tip.textContent = `${q.name} ${pt(q)}`; tip.hidden = false;
    tip.style.left = Math.min(plot.W - tip.offsetWidth - 4, plot.sx(q.x) + 10) + 'px'; tip.style.top = Math.max(4, plot.sy(q.y) - 32) + 'px';
  }

  /* ---------- 지우기 ---------- */
  function removeObj(id) {
    const o = byId(id); if (!o) return;
    let gone = new Set([id]);
    if (o.t === 'pt') S.objs.forEach(x => { if ([x.a, x.b, x.c, x.p].includes(id) || (x.ps && x.ps.includes(id))) gone.add(x.id); });
    S.objs = S.objs.filter(x => !gone.has(x.id));
    if (gone.has(sel)) sel = null;
    pend = pend.filter(p => !gone.has(p));
  }

  /* ---------- 화면 ---------- */
  const toolBox = $('#oTools'), listBox = $('#oList'), info = $('#oInfo');
  toolBox.innerHTML = TOOLS.map(([k, n, d]) => `<button type="button" data-tool="${k}" title="${esc(d)}">${esc(n)}</button>`).join('');
  toolBox.addEventListener('click', e => { const b = e.target.closest('[data-tool]'); if (b) setTool(b.dataset.tool); });
  function setTool(t) {
    if (!TOOLS.some(x => x[0] === t)) t = 'move';
    if (tool === 'poly' && pend.length >= 3 && t !== 'poly') finishPoly();
    tool = t; pend = []; store.set('geo.tool', t);
    toolBox.querySelectorAll('[data-tool]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.tool === t)));
    $('#oHint').textContent = TOOLS.find(x => x[0] === t)[2];
    $('#oDone').hidden = t !== 'poly';
    refresh();
  }
  ['len', 'ang', 'snap'].forEach(k => {
    const el = $('#oOpt-' + k); el.checked = !!opts[k];
    el.addEventListener('change', () => { opts[k] = el.checked; store.set('geo.opts', opts); plot.draw(); });
  });

  function refresh() {
    const shapes = S.objs.filter(o => o.t !== 'pt'), list = [...shapes, ...pts()];
    $('#oCount').textContent = list.length ? `${list.length}` : '';
    listBox.innerHTML = list.length ? list.map(o => `<div class="geo-row${o.id === sel ? ' sel' : ''}" data-id="${o.id}">
        <button type="button" class="geo-name" data-act="sel">${esc(label(o))}</button>
        <span class="geo-val">${esc(o.t === 'pt' ? pt(o) : o.t === 'seg' ? f(dist(P(o.a), P(o.b)), 4) : o.t === 'circle' ? 'r ' + f(dist(P(o.c), P(o.p)), 4) : o.t === 'poly' && !selfCross(polyPts(o)) ? 'S ' + f(Math.abs(signedArea(polyPts(o))), 4) : '')}</span>
        <button type="button" class="del" data-act="del" title="지우기" aria-label="${esc(label(o))} 지우기">×</button></div>`).join('')
      : '<p class="muted geo-empty">도구를 고르고 좌표 평면을 눌러 그려 보세요.</p>';
    const o = sel && byId(sel);
    if (!o) info.innerHTML = '<p class="muted">도형이나 점을 누르면 길이·넓이·각도가 여기에 나옵니다.</p>';
    else {
      info.innerHTML = `<div class="geo-title"><strong>${esc(label(o))}</strong>${o.t === 'pt' ? `<span class="geo-xy"><input id="oPx" inputmode="decimal" value="${esc(f(o.x, 10))}" aria-label="x 좌표"><input id="oPy" inputmode="decimal" value="${esc(f(o.y, 10))}" aria-label="y 좌표"></span>` : ''}</div>` +
        `<div class="kv geo-kv">${measure(o).map(([k, v]) => `<div><span>${esc(k)}</span><b>${esc(v)}</b></div>`).join('')}</div>` +
        `<div class="geo-acts"><button type="button" class="btn sm" id="oCopy">측정값 복사</button><button type="button" class="btn sm danger" id="oDel">지우기</button></div>`;
      $('#oCopy').onclick = () => ML.copy(label(o) + '\n' + measure(o).map(([k, v]) => `${k}: ${v}`).join('\n'), '측정값을 복사했습니다');
      $('#oDel').onclick = () => { snapshot(); removeObj(o.id); done('지웠습니다'); };
      if (o.t === 'pt') ['x', 'y'].forEach(k => $('#oP' + k).addEventListener('change', e => {
        let v; try { v = ML.toNum(math.evaluate(e.target.value)); } catch (_) { v = NaN; }
        if (!isFinite(v)) { ML.toast('숫자를 입력하세요'); e.target.value = f(o[k], 10); return; }
        snapshot(); o[k] = v; done(`${o.name} ${pt(o)}`);
      }));
    }
    plot.draw();
  }
  listBox.addEventListener('click', e => {
    const row = e.target.closest('[data-id]'), act = e.target.closest('[data-act]'); if (!row || !act) return;
    if (act.dataset.act === 'del') { snapshot(); removeObj(row.dataset.id); done('지웠습니다'); }
    else { sel = row.dataset.id; refresh(); }
  });

  $('#oDone').onclick = finishPoly;
  $('#oUndo').onclick = () => {
    if (!undo.length) return ML.toast('되돌릴 것이 없습니다');
    S = JSON.parse(undo.pop()); pend = []; if (sel && !byId(sel)) sel = null; done('되돌렸습니다');
  };
  $('#oClear').onclick = () => {
    if (!S.objs.length) return;
    ML.confirm('모두 지우기', '그린 점과 도형을 모두 지울까요? (되돌리기로 살릴 수 있어요)', '모두 지우기', () => { snapshot(); S.objs = []; sel = null; pend = []; done('모두 지웠습니다'); });
  };
  $('#oHome').onclick = () => {
    const ps = pts(); if (!ps.length) return plot.setView({ xmin: -8, xmax: 8, ymin: -5, ymax: 5 });
    const xs = ps.map(p => p.x), ys = ps.map(p => p.y);
    S.objs.filter(o => o.t === 'circle').forEach(o => { const c = P(o.c), r = dist(c, P(o.p)); xs.push(c.x - r, c.x + r); ys.push(c.y - r, c.y + r); });
    let [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    const pad = Math.max(x1 - x0, y1 - y0, 2) * 0.2; x0 -= pad; x1 += pad; y0 -= pad; y1 += pad;
    const k = plot.H / plot.W, cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, hw = Math.max((x1 - x0) / 2, (y1 - y0) / 2 / k);
    plot.setView({ xmin: cx - hw, xmax: cx + hw, ymin: cy - hw * k, ymax: cy + hw * k });
  };
  $('#oZoomIn').onclick = () => plot.zoom(0.8);
  $('#oZoomOut').onclick = () => plot.zoom(1.25);
  $('#oPng').onclick = () => { try { const a = document.createElement('a'); a.href = plot.cv.toDataURL('image/png'); a.download = 'mathlab-도형.png'; a.click(); } catch (e) { ML.toast('이미지를 저장하지 못했습니다'); } };

  // 좌표로 점 넣기: (2, 3) 또는 2, 3
  function splitXY(t) { // 바깥 괄호를 벗기고 괄호 밖의 쉼표 하나로 나눈다: (sqrt(2), pi/2)
    t = t.trim(); if (/^\(.*\)$/.test(t)) { let d = 0, whole = true; for (let i = 0; i < t.length - 1; i++) { d += t[i] === '(' ? 1 : t[i] === ')' ? -1 : 0; if (d === 0) { whole = false; break; } } if (whole) t = t.slice(1, -1); }
    let d = 0, at = -1;
    for (let i = 0; i < t.length; i++) { const ch = t[i]; if (ch === '(' || ch === '[') d++; else if (ch === ')' || ch === ']') d--; else if (ch === ',' && d === 0) { if (at >= 0) return null; at = i; } }
    return at > 0 ? [t, t.slice(0, at).trim(), t.slice(at + 1).trim()] : null;
  }
  $('#oAddForm').addEventListener('submit', e => {
    e.preventDefault();
    const m = splitXY($('#oAddIn').value);
    let x, y; try { x = m && ML.toNum(math.evaluate(m[1])); y = m && ML.toNum(math.evaluate(m[2])); } catch (_) { x = NaN; }
    if (!m || !isFinite(x) || !isFinite(y)) return ML.toast('좌표는 (2, 3) 꼴로 입력하세요');
    snapshot();
    const q = pts().find(p => Math.abs(p.x - x) < 1e-12 && Math.abs(p.y - y) < 1e-12) || { id: 'g' + (++S.seq), t: 'pt', x, y, name: nextName() };
    if (!byId(q.id)) S.objs.push(q);
    if (tool === 'move' || tool === 'point') { sel = q.id; done(`점 ${q.name} ${pt(q)}`); }
    else usePoint(q); // 작도 중이면 그 점을 고른 것으로
    $('#oAddIn').value = '';
  });

  // 정다각형 넣기
  $('#oRegBtn').onclick = () => {
    const n = Math.round(+$('#oRegN').value);
    if (!(n >= 3 && n <= 20)) return ML.toast('3~20 사이의 수를 넣으세요');
    snapshot();
    const v = plot.view, cx = snap((v.xmin + v.xmax) / 2), cy = snap((v.ymin + v.ymax) / 2), r = Math.min(v.xmax - v.xmin, v.ymax - v.ymin) / 4;
    const ids = [];
    for (let i = 0; i < n; i++) {
      const t = Math.PI / 2 + Math.PI / n * (n % 2 ? 0 : 1) + 2 * Math.PI * i / n;
      const q = { id: 'g' + (++S.seq), t: 'pt', x: +(cx + r * Math.cos(t)).toFixed(10), y: +(cy + r * Math.sin(t)).toFixed(10), name: nextName() };
      S.objs.push(q); ids.push(q.id);
    }
    const o = { id: 'g' + (++S.seq), t: 'poly', ps: ids }; S.objs.push(o); sel = o.id; pend = [];
    done(`정${n}각형을 넣었습니다`);
  };

  document.addEventListener('keydown', e => {
    if (ML.app && ML.app.current !== 'geo') return;
    if (/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName)) return;
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); $('#oUndo').click(); }
    else if ((e.key === 'Delete' || e.key === 'Backspace') && sel) { e.preventDefault(); snapshot(); removeObj(sel); done('지웠습니다'); }
    else if (e.key === 'Enter' && tool === 'poly' && pend.length >= 3) finishPoly();
    else if (e.key === 'Escape' && pend.length) { pend = []; refresh(); }
  });

  ML.geo = { start() { plot.resize(); } };
  setTool(tool);
})();
