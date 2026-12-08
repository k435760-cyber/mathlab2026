/* 그래프 작업 공간: 식 목록, 매개변수 슬라이더, 분석(영점·극값·교점), 추적 */
'use strict';
(() => {
  const { $, esc, store, debounce } = ML;
  const RESERVED = new Set(['x', 'y', 't', 'theta', 'r']);
  const DEFAULT = [
    { src: 'f(x) = sin(x)' },
    { src: 'a = 0.5' },
    { src: 'y = a x^2 - 2' },
    { src: 'x^2 + y^2 = 9' }
  ];
  let items = [], selId = null, colorIdx = 0, scope = {}, marks = [];
  const listEl = $('#gList');

  const plot = new ML.Plot($('#gCanvas'), {
    onView: v => { syncViewInputs(v); saveLater(); updateAnalysis(); },
    onHover: hover, onClick: clickPick
  });
  plot.layers = drawAll;
  ML.graph = { plot, addExpr: (src) => { const it = mk(src); items.push(it); renderList(); selId = it.id; refresh(); } };

  function mk(src, extra = {}) {
    return Object.assign({ id: ML.uid(), src, color: ML.colors[colorIdx++ % ML.colors.length], visible: true, min: -10, max: 10, step: 0.1, t0: 0, t1: 2 * Math.PI }, extra);
  }

  /* ---------- 식 해석 ---------- */
  const norm = s => s.replace(/θ/g, 'theta').replace(/π/g, 'pi').replace(/·|×/g, '*').replace(/÷/g, '/').replace(/−/g, '-').replace(/√/g, 'sqrt').trim();
  function symbols(node) {
    const out = new Set();
    node.traverse((n, path, parent) => { if (n.isSymbolNode && !(parent && parent.isFunctionNode && path === 'fn')) out.add(n.name); });
    return out;
  }
  function splitTop(s, ch) { // 괄호 밖의 구분자로 나누기
    const parts = []; let d = 0, last = 0;
    for (let i = 0; i < s.length; i++) {
      const c = s[i]; if ('([{'.includes(c)) d++; else if (')]}'.includes(c)) d--;
      else if (c === ch && d === 0) { parts.push(s.slice(last, i)); last = i + 1; }
    }
    parts.push(s.slice(last)); return parts;
  }
  function analyze(it) {
    const s = norm(it.src); it.err = ''; it.info = ''; it.kind = 'empty'; it.tex = '';
    if (!s) return;
    try {
      let m;
      if (/[<>≤≥]/.test(s)) throw new Error('부등식 영역은 아직 지원하지 않습니다');
      if ((m = s.match(/^([a-zA-Z_]\w*)\s*\(\s*([a-zA-Z_]\w*)\s*\)\s*=([^=].*)$/)) && typeof math[m[1]] !== 'function') {
        it.kind = 'def'; it.name = m[1]; it.param = m[2]; it.node = math.parse(m[3]);
        it.tex = `${m[1]}(${m[2]})=` + ML.nodeTex(it.node);
        it.deps = symbols(it.node); it.deps.delete(m[2]);
      } else if ((m = s.match(/^([a-zA-Z_]\w*)\s*=\s*(-?\d*\.?\d+(?:e-?\d+)?)$/)) && !RESERVED.has(m[1])) {
        it.kind = 'slider'; it.name = m[1]; it.value = parseFloat(m[2]);
        if (it.value < it.min) it.min = Math.floor(it.value); if (it.value > it.max) it.max = Math.ceil(it.value);
        it.tex = `${m[1]}=${m[2]}`; it.deps = new Set();
      } else if ((m = s.match(/^([a-zA-Z_]\w*)\s*=([^=].*)$/)) && !RESERVED.has(m[1])) {
        it.kind = 'const'; it.name = m[1]; it.node = math.parse(m[2]); it.deps = symbols(it.node);
        if (['x', 'y'].some(v => it.deps.has(v))) throw new Error('상수 정의에 x, y를 쓸 수 없습니다');
        it.tex = `${m[1]}=` + ML.nodeTex(it.node);
      } else if ((m = s.match(/^y\s*=([^=].*)$/)) && !symbols(math.parse(m[1])).has('y')) {
        it.kind = 'fx'; it.node = math.parse(m[1]); it.deps = symbols(it.node); it.tex = 'y=' + ML.nodeTex(it.node);
      } else if ((m = s.match(/^x\s*=([^=].*)$/)) && !symbols(math.parse(m[1])).has('x')) {
        it.kind = 'fy'; it.node = math.parse(m[1]); it.deps = symbols(it.node); it.tex = 'x=' + ML.nodeTex(it.node);
      } else if ((m = s.match(/^r\s*=([^=].*)$/))) {
        it.kind = 'polar'; it.node = math.parse(m[1]); it.deps = symbols(it.node); it.tex = 'r=' + ML.nodeTex(it.node);
      } else if (/^\(.*\)$/.test(s) && splitTop(s.slice(1, -1), ',').length === 2) {
        const [a, b] = splitTop(s.slice(1, -1), ',').map(p => math.parse(p));
        it.nx = a; it.ny = b; it.deps = new Set([...symbols(a), ...symbols(b)]);
        it.kind = it.deps.has('t') ? 'param' : 'point';
        it.tex = `\\left(${ML.nodeTex(a)},\\ ${ML.nodeTex(b)}\\right)`;
      } else if (splitTop(s, '=').length === 2) {
        const [l, r] = splitTop(s, '=').map(p => math.parse(p));
        it.kind = 'implicit'; it.node = new math.OperatorNode('-', 'subtract', [l, new math.ParenthesisNode(r)]);
        it.deps = symbols(it.node); it.tex = ML.nodeTex(l) + '=' + ML.nodeTex(r);
      } else {
        const n = math.parse(s);
        it.deps = symbols(n);
        if (it.deps.has('y') && it.deps.has('x')) { it.kind = 'implicit'; it.node = n; it.tex = ML.nodeTex(n) + '=0'; }
        else { it.kind = 'fx'; it.node = n; it.tex = 'y=' + ML.nodeTex(n); }
      }
      if (it.node) it.code = it.node.compile();
      if (it.nx) { it.cx = it.nx.compile(); it.cy = it.ny.compile(); }
    } catch (e) {
      it.kind = 'error'; it.err = humanErr(e);
    }
  }
  function humanErr(e) {
    const m = String(e.message || e);
    if (/Unexpected end/.test(m)) return '식이 끝나지 않았습니다';
    if (/Parenthesis \) expected/.test(m)) return '닫는 괄호 ")"가 필요합니다';
    if (/Unexpected operator/.test(m)) return '연산자 위치가 올바르지 않습니다: ' + m.replace(/.*operator /, '');
    if (/Undefined symbol/.test(m)) return '정의되지 않은 기호: ' + m.replace(/.*symbol /, '');
    if (/Undefined function/.test(m)) return '정의되지 않은 함수: ' + m.replace(/.*function /, '');
    return m;
  }

  /* 매개변수·함수 정의를 모아 scope 구성 */
  function buildScope() {
    scope = {};
    items.forEach(it => { if (it.kind === 'slider') scope[it.name] = it.value; });
    items.forEach(it => {
      if (it.kind === 'def') {
        const c = it.code, p = it.param;
        scope[it.name] = (v) => { const sc = Object.assign({}, scope); sc[p] = v; return c.evaluate(sc); };
      }
    });
    for (let pass = 0; pass < 3; pass++) items.forEach(it => {
      if (it.kind === 'const') { try { scope[it.name] = it.code.evaluate(Object.assign({}, scope)); } catch (e) { } }
    });
    // 미정의 기호 표시
    const known = n => RESERVED.has(n) || n in scope || (math[n] !== undefined && !math.Unit.isValuelessUnit(n));
    items.forEach(it => {
      it.missing = it.deps ? [...it.deps].filter(n => !known(n) && n !== it.name) : [];
      if (it.kind === 'polar') it.missing = it.missing.filter(n => n !== 'theta');
    });
  }
  const safeNum = v => { const n = ML.toNum(v); return n; };
  function evaluator(it) {
    const sc = Object.assign({}, scope);
    switch (it.kind) {
      case 'fx': return x => { sc.x = x; try { return safeNum(it.code.evaluate(sc)); } catch (e) { return NaN; } };
      case 'def': { const f = scope[it.name]; return x => { try { return safeNum(f(x)); } catch (e) { return NaN; } }; }
      case 'fy': return y => { sc.y = y; try { return safeNum(it.code.evaluate(sc)); } catch (e) { return NaN; } };
      case 'polar': return th => { sc.theta = th; sc.t = th; try { return safeNum(it.code.evaluate(sc)); } catch (e) { return NaN; } };
      case 'implicit': return (x, y) => { sc.x = x; sc.y = y; try { return safeNum(it.code.evaluate(sc)); } catch (e) { return NaN; } };
      case 'param': return [t => { sc.t = t; try { return safeNum(it.cx.evaluate(sc)); } catch (e) { return NaN; } }, t => { sc.t = t; try { return safeNum(it.cy.evaluate(sc)); } catch (e) { return NaN; } }];
      case 'point': return () => { try { return [safeNum(it.cx.evaluate(sc)), safeNum(it.cy.evaluate(sc))]; } catch (e) { return [NaN, NaN]; } };
    }
    return null;
  }
  const isCurveX = it => (it.kind === 'fx' || it.kind === 'def') && it.visible && !it.missing.length;

  /* ---------- 그리기 ---------- */
  function drawAll(p) {
    for (const it of items) {
      if (!it.visible || it.missing && it.missing.length) continue;
      const f = evaluator(it); if (!f) continue;
      const o = { color: it.color, width: it.id === selId ? 3 : 2 };
      try {
        if (it.kind === 'fx' || it.kind === 'def') p.fn(f, o);
        else if (it.kind === 'fy') p.fnY(f, o);
        else if (it.kind === 'polar') p.param(t => f(t) * Math.cos(t), t => f(t) * Math.sin(t), it.t0, it.t1, o);
        else if (it.kind === 'param') p.param(f[0], f[1], it.t0, it.t1, o);
        else if (it.kind === 'implicit') p.implicit(f, o);
        else if (it.kind === 'point') { const [x, y] = f(); p.dot(x, y, { color: it.color, r: 5, label: `(${ML.fmt(x, 4)}, ${ML.fmt(y, 4)})` }); }
      } catch (e) { console.warn(e); }
    }
    marks.forEach(m => p.dot(m.x, m.y, { color: '#5d6878', r: 3.5, hollow: true }));
    if (trace) p.dot(trace.x, trace.y, { color: trace.color, r: 5, hollow: true });
  }

  /* ---------- 목록 UI ---------- */
  function renderList() {
    listEl.innerHTML = items.map(it => `
      <div class="expr${it.id === selId ? ' sel' : ''}" data-id="${it.id}">
        <button class="sw${it.visible ? '' : ' off'}" style="color:${it.color}" title="보이기/숨기기" type="button" aria-label="보이기 전환"></button>
        <div class="body">
          <input class="src" value="${esc(it.src)}" spellcheck="false" autocapitalize="off" aria-label="식" placeholder="식 입력">
          <div class="tex"></div><div class="msg"></div><div class="extra"></div>
        </div>
        <button class="del" title="삭제" type="button" aria-label="삭제">×</button>
      </div>`).join('');
    items.forEach(updateRow);
  }
  function row(it) { return listEl.querySelector(`[data-id="${it.id}"]`); }
  function updateRow(it) {
    const r = row(it); if (!r) return;
    const tex = r.querySelector('.tex'), msg = r.querySelector('.msg'), ex = r.querySelector('.extra');
    tex.innerHTML = it.tex && it.kind !== 'slider' ? ML.texStr(it.tex) : '';
    msg.className = 'msg'; msg.innerHTML = '';
    if (it.err) msg.textContent = it.err;
    else if (it.missing && it.missing.length) {
      msg.innerHTML = `정의되지 않은 변수: ${it.missing.map(esc).join(', ')} <button class="btn sm" data-addsl="${esc(it.missing.join(','))}" type="button">슬라이더 추가</button>`;
    }
    if (it.kind === 'slider') {
      ex.innerHTML = `<div class="slider"><input class="lim" data-lim="min" value="${it.min}" aria-label="최솟값">
        <input type="range" min="${it.min}" max="${it.max}" step="${it.step}" value="${it.value}" aria-label="${esc(it.name)} 값">
        <input class="lim" data-lim="max" value="${it.max}" aria-label="최댓값"></div>
        <div class="slider"><button type="button" data-play title="재생">${it.playing ? '❚❚' : '▶'}</button><span>간격 <input class="lim" data-lim="step" value="${it.step}" aria-label="간격"></span><span></span></div>`;
    } else if (it.kind === 'param' || it.kind === 'polar') {
      const v = it.kind === 'polar' ? 'θ' : 't';
      ex.innerHTML = `<div class="slider"><input class="lim" data-lim="t0" value="${+it.t0.toFixed(4)}" aria-label="시작"><span style="text-align:center">≤ ${v} ≤</span><input class="lim" data-lim="t1" value="${+it.t1.toFixed(4)}" aria-label="끝"></div>`;
    } else ex.innerHTML = '';
  }
  function refresh() {
    items.forEach(analyze); buildScope();
    items.forEach(updateRow);
    listEl.querySelectorAll('.expr').forEach(r => r.classList.toggle('sel', r.dataset.id === selId));
    plot.draw(); updateAnalysis(); saveLater();
  }
  const refreshSoft = () => { buildScope(); plot.draw(); updateAnalysis(); saveLater(); };

  listEl.addEventListener('input', e => {
    const r = e.target.closest('.expr'); if (!r) return;
    const it = items.find(i => i.id === r.dataset.id);
    if (e.target.classList.contains('src')) {
      it.src = e.target.value; analyze(it); buildScope(); items.forEach(updateRow); plot.draw(); updateAnalysis(); saveLater();
    } else if (e.target.type === 'range') {
      it.value = parseFloat(e.target.value);
      it.src = `${it.name} = ${+it.value.toFixed(6)}`;
      r.querySelector('.src').value = it.src; refreshSoft();
    }
  });
  listEl.addEventListener('change', e => {
    const lim = e.target.dataset.lim; if (!lim) return;
    const it = items.find(i => i.id === e.target.closest('.expr').dataset.id);
    let v; try { v = ML.toNum(math.evaluate(e.target.value)); } catch (_) { v = NaN; }
    if (!isFinite(v)) { e.target.value = it[lim]; return; }
    if (lim === 'step' && v <= 0) { e.target.value = it.step; return; }
    it[lim] = v; updateRow(it); plot.draw(); saveLater();
  });
  listEl.addEventListener('focusin', e => {
    const r = e.target.closest('.expr'); if (r && selId !== r.dataset.id) { selId = r.dataset.id; listEl.querySelectorAll('.expr').forEach(x => x.classList.toggle('sel', x === r)); plot.draw(); updateAnalysis(); }
  });
  listEl.addEventListener('click', e => {
    const r = e.target.closest('.expr'); if (!r) return;
    const idx = items.findIndex(i => i.id === r.dataset.id), it = items[idx];
    if (e.target.closest('.sw')) { it.visible = !it.visible; e.target.classList.toggle('off', !it.visible); plot.draw(); updateAnalysis(); saveLater(); }
    else if (e.target.closest('.del')) { stopPlay(it); items.splice(idx, 1); if (selId === it.id) selId = null; renderList(); refresh(); }
    else if (e.target.dataset.addsl) {
      e.target.dataset.addsl.split(',').forEach(n => items.splice(items.indexOf(it), 0, mk(`${n} = 1`)));
      renderList(); refresh();
    } else if (e.target.closest('[data-play]')) togglePlay(it);
  });
  listEl.addEventListener('keydown', e => {
    if (!e.target.classList.contains('src')) return;
    const r = e.target.closest('.expr'), idx = items.findIndex(i => i.id === r.dataset.id);
    if (e.key === 'Enter') {
      e.preventDefault(); const it = mk(''); items.splice(idx + 1, 0, it); renderList(); refresh(); focusRow(idx + 1);
    } else if (e.key === 'Backspace' && !e.target.value && items.length > 1) {
      e.preventDefault(); items.splice(idx, 1); renderList(); refresh(); focusRow(Math.max(0, idx - 1));
    } else if (e.key === 'ArrowDown' && idx < items.length - 1) { e.preventDefault(); focusRow(idx + 1); }
    else if (e.key === 'ArrowUp' && idx > 0) { e.preventDefault(); focusRow(idx - 1); }
  });
  function focusRow(i) { const inp = listEl.querySelectorAll('input.src')[i]; if (inp) { inp.focus(); inp.setSelectionRange(inp.value.length, inp.value.length); } }

  /* 슬라이더 애니메이션 */
  function togglePlay(it) {
    if (it.playing) return stopPlay(it);
    it.playing = true; it.dir = 1; let last = performance.now();
    const tick = now => {
      if (!it.playing) return;
      const dt = Math.min(0.1, (now - last) / 1000); last = now;
      it.value += it.dir * (it.max - it.min) / 4 * dt;
      if (it.value > it.max) { it.value = it.max; it.dir = -1; } if (it.value < it.min) { it.value = it.min; it.dir = 1; }
      it.value = Math.round(it.value / it.step) * it.step || it.value;
      it.src = `${it.name} = ${+it.value.toFixed(4)}`;
      const r = row(it); if (r) { r.querySelector('.src').value = it.src; r.querySelector('input[type=range]').value = it.value; }
      refreshSoft(); it.raf = requestAnimationFrame(tick);
    };
    it.raf = requestAnimationFrame(tick); updateRow(it);
  }
  function stopPlay(it) { it.playing = false; cancelAnimationFrame(it.raf); updateRow(it); }

  /* ---------- 분석 ---------- */
  function rootsOf(f, a, b, n = 600) {
    const out = []; let px = a, py = f(a);
    for (let i = 1; i <= n; i++) {
      const x = a + (b - a) * i / n, y = f(x);
      if (isFinite(py) && isFinite(y)) {
        if (y === 0) out.push(x);
        else if (py * y < 0) {
          let lo = px, hi = x, flo = py;
          for (let k = 0; k < 80; k++) { const m = (lo + hi) / 2, fm = f(m); if (Math.sign(fm) === Math.sign(flo)) { lo = m; flo = fm; } else hi = m; }
          const r = (lo + hi) / 2;
          const span = (b - a) / n;
          if (Math.abs(f(r)) < 1e-6 * Math.max(1, Math.abs(f(r - span)) + Math.abs(f(r + span)))) out.push(r); // 점근선 제외
        }
      }
      px = x; py = y;
    }
    return out;
  }
  function updateAnalysis() {
    const box = $('#gAnalysis'), nameEl = $('#gSelName'); marks = [];
    const it = items.find(i => i.id === selId);
    if (!it || !isCurveX(it)) {
      nameEl.textContent = '';
      box.className = 'analysis muted';
      box.textContent = it && it.kind && !['fx', 'def'].includes(it.kind) ? 'y = f(x) 형태의 식만 분석합니다.' : '식을 선택하면 영점·극값·교점이 표시됩니다.';
      plot.draw(); return;
    }
    nameEl.textContent = '· 보이는 구간';
    const f = evaluator(it), v = plot.view, rows = [];
    const h = (v.xmax - v.xmin) * 1e-6;
    const df = x => (f(x + h) - f(x - h)) / (2 * h);
    rootsOf(f, v.xmin, v.xmax).slice(0, 12).forEach(x => rows.push(['영점', x, 0]));
    rootsOf(df, v.xmin, v.xmax, 500).slice(0, 12).forEach(x => {
      const y = f(x), l = f(x - h * 50), r = f(x + h * 50);
      if (!isFinite(y)) return;
      if (y > l && y > r) rows.push(['극대', x, y]); else if (y < l && y < r) rows.push(['극소', x, y]);
    });
    if (0 >= v.xmin && 0 <= v.xmax && isFinite(f(0))) rows.push(['y절편', 0, f(0)]);
    items.filter(o => o !== it && isCurveX(o)).forEach(o => {
      const g = evaluator(o);
      rootsOf(x => f(x) - g(x), v.xmin, v.xmax).slice(0, 8).forEach(x => rows.push([`교점(${o.src.length > 10 ? o.src.slice(0, 10) + '…' : o.src})`, x, f(x)]));
    });
    rows.sort((a, b) => a[1] - b[1]);
    marks = rows.map(r => ({ x: r[1], y: r[2] }));
    box.className = 'analysis';
    box.innerHTML = rows.length ? `<table><tbody>${rows.map(r => `<tr data-x="${r[1]}" data-y="${r[2]}"><td>${esc(r[0])}</td><td>${ML.fmt(r[1], 6)}</td><td>${ML.fmt(r[2], 6)}</td></tr>`).join('')}</tbody></table>`
      : '<span class="muted">보이는 구간에 특이점이 없습니다.</span>';
    plot.draw();
  }
  $('#gAnalysis').addEventListener('click', e => {
    const tr = e.target.closest('tr'); if (!tr) return;
    const x = +tr.dataset.x, y = +tr.dataset.y, v = plot.view, hw = (v.xmax - v.xmin) / 2, hh = (v.ymax - v.ymin) / 2;
    plot.setView({ xmin: x - hw, xmax: x + hw, ymin: y - hh, ymax: y + hh });
    ML.copy(`(${x}, ${y})`, '좌표를 복사했습니다');
  });

  /* ---------- 추적·선택 ---------- */
  let trace = null;
  const tip = $('#gTip');
  function nearest(x, py) {
    let best = null;
    items.filter(isCurveX).forEach(it => {
      const y = evaluator(it)(x); if (!isFinite(y)) return;
      const d = Math.abs(plot.sy(y) - py);
      if (d < 14 && (!best || d < best.d)) best = { it, y, d };
    });
    return best;
  }
  function hover(x, y, px, py) {
    if (x === null) { tip.hidden = true; trace = null; plot.draw(); $('#sPos').textContent = ''; return; }
    $('#sPos').textContent = `x = ${ML.fmt(x, 5)}   y = ${ML.fmt(y, 5)}`;
    if (plot.ptrs.size) { tip.hidden = true; return; }
    // 마커 근처
    const mk = marks.find(m => Math.hypot(plot.sx(m.x) - px, plot.sy(m.y) - py) < 9);
    const n = mk ? null : nearest(x, py);
    if (mk) { trace = null; showTip(`(${ML.fmt(mk.x, 6)}, ${ML.fmt(mk.y, 6)})`, plot.sx(mk.x), plot.sy(mk.y)); }
    else if (n) { trace = { x, y: n.y, color: n.it.color }; showTip(`(${ML.fmt(x, 5)}, ${ML.fmt(n.y, 5)})`, px, plot.sy(n.y)); }
    else { trace = null; tip.hidden = true; }
    plot.draw();
  }
  function showTip(t, px, py) {
    tip.textContent = t; tip.hidden = false;
    const w = tip.offsetWidth;
    tip.style.left = Math.min(plot.W - w - 4, px + 10) + 'px';
    tip.style.top = Math.max(4, py - 30) + 'px';
  }
  function clickPick(x, y, px, py) {
    const n = nearest(x, py);
    if (n) { selId = n.it.id; listEl.querySelectorAll('.expr').forEach(r => r.classList.toggle('sel', r.dataset.id === selId)); plot.draw(); updateAnalysis(); ML.status('선택: ' + n.it.src); }
  }

  /* ---------- 보기 설정 ---------- */
  const vIn = { xmin: $('#gXmin'), xmax: $('#gXmax'), ymin: $('#gYmin'), ymax: $('#gYmax') };
  function syncViewInputs(v) { for (const k in vIn) if (document.activeElement !== vIn[k]) vIn[k].value = +v[k].toPrecision(4); }
  Object.values(vIn).forEach(inp => inp.addEventListener('change', () => {
    const v = {}; for (const k in vIn) v[k] = parseFloat(vIn[k].value);
    if (v.xmax > v.xmin && v.ymax > v.ymin) plot.setView(v); else { syncViewInputs(plot.view); ML.toast('범위가 올바르지 않습니다'); }
  }));
  $('#gZoomIn').onclick = () => plot.zoom(1 / 1.5);
  $('#gZoomOut').onclick = () => plot.zoom(1.5);
  $('#gHome').onclick = () => { plot.view = { xmin: -10, xmax: 10, ymin: -6, ymax: 6 }; plot.equalize(); };
  $('#gEqual').onclick = () => plot.equalize();
  $('#gAdd').onclick = () => { const it = mk(''); items.push(it); renderList(); refresh(); focusRow(items.length - 1); };
  $('#gClear').onclick = () => ML.confirm('식 모두 지우기', '목록의 모든 식을 지웁니다.', '모두 지우기', () => {
    items.forEach(stopPlay); items = [mk('')]; selId = null; renderList(); refresh(); focusRow(0);
  });
  $('#gPng').onclick = () => {
    const a = document.createElement('a');
    try { a.href = plot.cv.toDataURL('image/png'); a.download = 'mathlab-graph.png'; document.body.appendChild(a); a.click(); a.remove(); ML.toast('PNG 이미지를 저장했습니다'); }
    catch (e) { ML.toast('이 환경에서는 이미지 저장이 막혀 있습니다'); }
  };

  /* ---------- 저장 ---------- */
  const saveLater = debounce(() => store.set('graph', {
    items: items.map(({ src, color, visible, min, max, step, t0, t1 }) => ({ src, color, visible, min, max, step, t0, t1 })), view: plot.view
  }), 400);
  const saved = store.get('graph', null);
  items = (saved && saved.items && saved.items.length ? saved.items : DEFAULT).map(s => mk(s.src, s.color ? s : {}));
  colorIdx = items.length;
  if (saved && saved.view) { plot.view = saved.view; plot.opt.equal = false; }
  selId = items[0] && items[0].id;
  renderList(); refresh();
})();
