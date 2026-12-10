/* 통계 작업 공간: 도수분포표, 히스토그램, 도수분포다각형 */
'use strict';
(() => {
  const { $, $$, esc } = ML;
  const SAMPLE = '152 158 147 163 155 149 160 166 157 151 162 154 145 159 168 156 150 161 153 164 157 148 159 171 155';
  const st = Object.assign({
    mode: 'raw', data: SAMPLE, start: 145, width: 5, freqs: [3, 4, 6, 6, 4, 2],
    xname: '키(cm)', yname: '학생 수(명)', hist: true, poly: true, rel: false, auto: true
  }, ML.store.get('stats', {}));
  const save = ML.debounce(() => ML.store.set('stats', st), 300);

  const fmt = v => (Number.isInteger(v) ? String(v) : String(+v.toFixed(6)));
  const fmtR = v => String(+v.toFixed(3));
  const niceStep = raw => {
    const e = Math.pow(10, Math.floor(Math.log10(raw))), m = raw / e;
    return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 2.5 ? 2.5 : m <= 5 ? 5 : 10) * e;
  };

  /* 자료 읽기 */
  const parse = text => {
    const nums = [], bad = [];
    String(text).split(/[\s,;]+/).filter(Boolean).forEach(t => {
      const v = Number(t); if (Number.isFinite(v)) nums.push(v); else bad.push(t);
    });
    return { nums, bad };
  };

  /* 계급 자동: 1·2·5 단위의 깔끔한 크기 중 계급 수가 7개에 가장 가까운 것 (5~12개) */
  const autoClass = nums => {
    if (!nums.length) return null;
    const min = Math.min(...nums), max = Math.max(...nums);
    const count = w => Math.floor((max - Math.floor(min / w) * w) / w + 1e-9) + 1;
    let w = 1;
    if (max > min) {
      const e0 = Math.floor(Math.log10(max - min)) - 3, cand = [];
      for (let e = e0; e <= e0 + 5; e++) [1, 2, 5].forEach(m => cand.push(+(m * Math.pow(10, e)).toPrecision(12)));
      w = cand.filter(c => count(c) >= 5 && count(c) <= 12).sort((p, q) => Math.abs(count(p) - 7) - Math.abs(count(q) - 7) || p - q)[0] || cand.filter(c => count(c) <= 15).shift() || cand[cand.length - 1];
    }
    return { start: +(Math.floor(min / w) * w).toFixed(10), width: w };
  };
  const applyAuto = () => { const a = autoClass(parse(st.data).nums); if (a) { st.start = a.start; st.width = a.width; } return a; };

  /* 현재 상태 → 계급과 도수 */
  const compute = () => {
    const s = Number(st.start), w = Number(st.width), out = { s, w, err: '', note: '' };
    if (!Number.isFinite(s)) { out.err = '첫 계급의 시작값을 넣어 주세요.'; return out; }
    if (!(w > 0)) { out.err = '계급의 크기는 0보다 커야 합니다.'; return out; }
    if (st.mode === 'raw') {
      const { nums, bad } = parse(st.data);
      out.nums = nums;
      if (bad.length) out.note = `숫자가 아닌 값은 뺐습니다: ${bad.slice(0, 5).join(', ')}${bad.length > 5 ? ' …' : ''}`;
      if (!nums.length) { out.err = '변량을 넣어 주세요.'; return out; }
      const used = nums.filter(v => v >= s - 1e-9);
      if (used.length < nums.length) out.note = (out.note ? out.note + ' · ' : '') + `첫 계급보다 작은 자료 ${nums.length - used.length}개는 빠졌습니다.`;
      if (!used.length) { out.err = '모든 자료가 첫 계급보다 작습니다. 시작값을 줄이거나 “계급 자동으로”를 누르세요.'; return out; }
      const n = Math.floor((Math.max(...used) - s) / w + 1e-9) + 1;
      if (n > 60) { out.err = `계급이 ${n}개나 됩니다. 계급의 크기를 늘리거나 “계급 자동으로”를 누르세요.`; return out; }
      out.f = Array(n).fill(0);
      used.forEach(v => { out.f[Math.min(n - 1, Math.floor((v - s) / w + 1e-9))]++; });
      out.used = used;
    } else {
      out.f = st.freqs.map(v => Math.max(0, Math.floor(Number(v) || 0)));
      if (!out.f.length) { out.err = '계급을 추가해 주세요.'; return out; }
    }
    out.n = out.f.length;
    out.N = out.f.reduce((a, b) => a + b, 0);
    out.lo = i => +(s + i * w).toFixed(10);
    out.mid = i => +(s + (i + 0.5) * w).toFixed(10);
    if (!out.N) out.err = '도수의 총합이 0입니다.';
    return out;
  };

  /* ===== 입력 칸 ===== */
  const syncInputs = () => {
    $('#sData').value = st.data; $('#sStart').value = st.start; $('#sWidth').value = st.width;
    $('#sXName').value = st.xname; $('#sYName').value = st.yname;
    $('#sHist').checked = st.hist; $('#sPoly').checked = st.poly;
    $$('#ws-stats [data-mode]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.mode === st.mode)));
    $$('#ws-stats [data-y]').forEach(b => b.setAttribute('aria-pressed', String((b.dataset.y === 'rel') === st.rel)));
    $('#sRawBox').hidden = st.mode !== 'raw';
    $('#sFreqBox').hidden = st.mode !== 'freq';
  };

  const drawFreqRows = () => {
    const s = Number(st.start), w = Number(st.width), ok = Number.isFinite(s) && w > 0;
    $('#sFreqRows').innerHTML = st.freqs.map((v, i) => `
      <div class="st-frow"><span class="st-cls">${ok ? `${fmt(+(s + i * w).toFixed(10))} 이상 ~ ${fmt(+(s + (i + 1) * w).toFixed(10))} 미만` : `계급 ${i + 1}`}</span>
      <input type="number" min="0" step="1" inputmode="numeric" value="${esc(v)}" data-fi="${i}" aria-label="계급 ${i + 1}의 도수"></div>`).join('');
  };

  /* ===== 표와 요약 ===== */
  const drawTable = r => {
    const t = $('#sTable');
    if (r.err) { t.innerHTML = `<tbody><tr><td class="st-empty">${esc(r.err)}</td></tr></tbody>`; return; }
    let cum = 0;
    const rows = r.f.map((f, i) => {
      cum += f;
      return `<tr data-i="${i}"><td class="l">${fmt(r.lo(i))} 이상 ~ ${fmt(r.lo(i + 1))} 미만</td><td>${fmt(r.mid(i))}</td><td>${f}</td><td>${fmtR(f / r.N)}</td><td>${cum}</td></tr>`;
    }).join('');
    t.innerHTML = `<thead><tr><th class="l">${esc(st.xname || '계급')}</th><th>계급값</th><th>${esc(st.yname || '도수')}</th><th>상대도수</th><th>누적도수</th></tr></thead>
      <tbody>${rows}</tbody><tfoot><tr><td class="l">합계</td><td></td><td>${r.N}</td><td>1</td><td></td></tr></tfoot>`;
  };

  const drawSummary = r => {
    const box = $('#sSummary');
    if (r.err) { box.innerHTML = `<p class="err small">${esc(r.err)}</p>${r.note ? `<p class="muted small">${esc(r.note)}</p>` : ''}`; return; }
    const kv = [];
    kv.push(['도수의 총합', r.N]);
    if (r.used) {
      const mean = r.used.reduce((a, b) => a + b, 0) / r.used.length;
      kv.push(['최솟값 / 최댓값', `${fmt(Math.min(...r.used))} / ${fmt(Math.max(...r.used))}`]);
      kv.push(['평균', fmt(+mean.toFixed(4))]);
    }
    const gm = r.f.reduce((a, f, i) => a + f * r.mid(i), 0) / r.N;
    kv.push([r.used ? '평균 (계급값으로)' : '평균', fmt(+gm.toFixed(4))]);
    const mx = Math.max(...r.f), modes = r.f.map((f, i) => (f === mx ? i : -1)).filter(i => i >= 0);
    kv.push(['도수가 가장 큰 계급', modes.map(i => `${fmt(r.lo(i))}~${fmt(r.lo(i + 1))}`).join(', ')]);
    let c = 0, mi = 0; for (let i = 0; i < r.n; i++) { c += r.f[i]; if (c >= r.N / 2) { mi = i; break; } }
    kv.push(['중앙값이 있는 계급', `${fmt(r.lo(mi))}~${fmt(r.lo(mi + 1))}`]);
    kv.push(['히스토그램 넓이', `${fmt(r.w)} × ${r.N} = ${fmt(+(r.w * r.N).toFixed(6))}`]);
    box.innerHTML = `<table>${kv.map(([k, v]) => `<tr><td>${esc(k)}</td><td>${esc(v)}</td></tr>`).join('')}</table>
      <p class="muted small st-note">도수분포다각형과 가로축으로 둘러싸인 넓이도 히스토그램 넓이와 같습니다.</p>
      ${r.note ? `<p class="muted small">${esc(r.note)}</p>` : ''}`;
  };

  /* ===== 캔버스 ===== */
  const cv = $('#sCanvas'), ctx = cv.getContext('2d'), tip = $('#sTip');
  let W = 0, H = 0, R = null, hover = -1, geom = null;
  const SANS = '"Pretendard","Apple SD Gothic Neo","Malgun Gothic","Noto Sans KR",system-ui,sans-serif';
  const MONO = 'ui-monospace,"SF Mono",Consolas,Menlo,monospace';

  const resize = () => {
    const r = cv.parentElement.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) return;
    W = Math.round(r.width); H = Math.round(r.height);
    const d = window.devicePixelRatio || 1;
    cv.width = Math.round(W * d); cv.height = Math.round(H * d);
    ctx.setTransform(d, 0, 0, d, 0, 0);
    draw();
  };
  new ResizeObserver(resize).observe(cv.parentElement);

  const draw = () => {
    if (!W) return;
    const c = ctx;
    c.fillStyle = '#fffefb'; c.fillRect(0, 0, W, H);
    geom = null;
    const r = R;
    if (!r || r.err) {
      c.fillStyle = '#686c74'; c.font = `14px ${SANS}`; c.textAlign = 'center'; c.textBaseline = 'middle';
      c.fillText(r ? r.err : '', W / 2, H / 2); return;
    }
    const val = f => (st.rel ? f / r.N : f);
    const pl = 56, pr = 24, pt = 34, pb = 52;
    const x0 = r.s - r.w, x1 = r.s + (r.n + 1) * r.w;
    const X = x => pl + (x - x0) / (x1 - x0) * (W - pl - pr);
    const maxV = Math.max(...r.f.map(val));
    let step = niceStep((maxV || 1) / 5); if (!st.rel) step = Math.max(1, Math.round(step));
    const ymax = Math.max(step, Math.ceil(maxV * 1.08 / step) * step);
    const Y = y => H - pb - y / ymax * (H - pb - pt);
    geom = { X, Y, r, pl, pr };

    // 가로 눈금선과 세로축 눈금
    c.font = `12px ${MONO}`; c.textBaseline = 'middle'; c.textAlign = 'right';
    for (let y = 0; y <= ymax + 1e-9; y += step) {
      const py = Math.round(Y(y)) + 0.5;
      c.strokeStyle = y ? '#e9e6dd' : '#3a3d44'; c.lineWidth = 1;
      c.beginPath(); c.moveTo(pl, py); c.lineTo(W - pr, py); c.stroke();
      c.fillStyle = '#686c74'; c.fillText(st.rel ? fmtR(y) : fmt(+y.toFixed(6)), pl - 8, py);
    }
    // 세로축
    c.strokeStyle = '#3a3d44'; c.beginPath(); c.moveTo(pl + 0.5, pt - 10); c.lineTo(pl + 0.5, H - pb); c.stroke();
    // 원점과 첫 계급 사이를 줄였다는 표시 (≈)
    if (Math.abs(x0) > 1e-9) {
      const zx = pl + Math.min(16, (X(r.s) - pl) / 2), zy = H - pb + 0.5;
      c.fillStyle = '#fffefb'; c.fillRect(zx - 5, zy - 6, 10, 12);
      c.beginPath(); c.moveTo(zx - 6, zy + 4); c.lineTo(zx - 2, zy - 4); c.lineTo(zx + 2, zy + 4); c.lineTo(zx + 6, zy - 4); c.stroke();
    }
    // 히스토그램
    if (st.hist) r.f.forEach((f, i) => {
      if (!f) return;
      const a = X(r.lo(i)), b = X(r.lo(i + 1)), y = Y(val(f));
      c.fillStyle = i === hover ? 'rgba(44,79,143,.34)' : 'rgba(44,79,143,.16)';
      c.fillRect(a, y, b - a, H - pb - y);
      c.strokeStyle = '#2c4f8f'; c.lineWidth = 1.2; c.strokeRect(Math.round(a) + 0.5, Math.round(y) + 0.5, Math.round(b - a), Math.round(H - pb - y));
    });
    if (!st.hist && hover >= 0) {
      const a = X(r.lo(hover)), b = X(r.lo(hover + 1));
      c.fillStyle = 'rgba(44,79,143,.07)'; c.fillRect(a, pt, b - a, H - pb - pt);
    }
    // 도수분포다각형: 양 끝에 도수 0인 계급을 하나씩 더해 계급값을 잇는다
    if (st.poly) {
      const pts = [[r.s - r.w / 2, 0], ...r.f.map((f, i) => [r.mid(i), val(f)]), [r.s + (r.n + 0.5) * r.w, 0]];
      c.strokeStyle = '#c0392b'; c.lineWidth = 2; c.lineJoin = 'round';
      c.beginPath(); pts.forEach(([x, y], i) => (i ? c.lineTo(X(x), Y(y)) : c.moveTo(X(x), Y(y)))); c.stroke();
      pts.forEach(([x, y]) => { c.beginPath(); c.arc(X(x), Y(y), 3.5, 0, 7); c.fillStyle = '#fffefb'; c.fill(); c.lineWidth = 1.6; c.stroke(); });
    }
    // 도수 값 표시
    c.font = `11px ${MONO}`; c.textAlign = 'center'; c.textBaseline = 'bottom'; c.fillStyle = '#23262d';
    const colW = X(r.lo(1)) - X(r.lo(0));
    if (colW >= 22) r.f.forEach((f, i) => { if (f || st.poly) c.fillText(st.rel ? fmtR(f / r.N) : String(f), X(r.mid(i)), Y(val(f)) - (st.poly ? 7 : 4)); });
    // 가로축 계급 경계 눈금
    c.font = `12px ${MONO}`; c.textBaseline = 'top'; c.fillStyle = '#686c74'; c.strokeStyle = '#3a3d44'; c.lineWidth = 1;
    const lw = Math.max(...Array.from({ length: r.n + 1 }, (_, i) => c.measureText(fmt(r.lo(i))).width)) + 8;
    const every = Math.max(1, Math.ceil(lw / colW));
    for (let i = 0; i <= r.n; i++) {
      const px = Math.round(X(r.lo(i))) + 0.5;
      c.beginPath(); c.moveTo(px, H - pb); c.lineTo(px, H - pb + 4); c.stroke();
      if (i % every === 0 || i === r.n) c.fillText(fmt(r.lo(i)), px, H - pb + 7);
    }
    c.fillText('0', pl - 2, H - pb + 7);
    // 축 이름
    c.font = `600 12px ${SANS}`; c.fillStyle = '#23262d';
    c.textAlign = 'right'; c.textBaseline = 'bottom'; c.fillText(st.xname || '변량', W - pr, H - 6);
    c.textAlign = 'left'; c.textBaseline = 'top'; c.fillText(st.rel ? '상대도수' : (st.yname || '도수'), pl - 40 < 4 ? 4 : pl - 40, 8);
  };

  cv.addEventListener('pointermove', e => {
    if (!geom) return;
    const b = cv.getBoundingClientRect(), mx = e.clientX - b.left, my = e.clientY - b.top, { X, r } = geom;
    let i = -1; for (let k = 0; k < r.n; k++) if (mx >= X(r.lo(k)) && mx < X(r.lo(k + 1))) { i = k; break; }
    if (i !== hover) { hover = i; draw(); highlightRow(); }
    if (i < 0) { tip.hidden = true; return; }
    tip.hidden = false;
    tip.textContent = `${fmt(r.lo(i))} 이상 ~ ${fmt(r.lo(i + 1))} 미만 · 도수 ${r.f[i]} · 상대도수 ${fmtR(r.f[i] / r.N)}`;
    const tw = tip.offsetWidth;
    tip.style.left = Math.max(4, Math.min(W - tw - 4, mx + 12)) + 'px'; tip.style.top = Math.max(4, my - 30) + 'px';
  });
  cv.addEventListener('pointerleave', () => { tip.hidden = true; if (hover !== -1) { hover = -1; draw(); highlightRow(); } });
  const highlightRow = () => $$('#sTable tbody tr').forEach(tr => tr.classList.toggle('on', +tr.dataset.i === hover));
  $('#sTable').addEventListener('pointerover', e => { const tr = e.target.closest('tbody tr[data-i]'); const i = tr ? +tr.dataset.i : -1; if (i !== hover) { hover = i; draw(); highlightRow(); } });
  $('#sTable').addEventListener('pointerleave', () => { hover = -1; draw(); highlightRow(); });

  /* ===== 갱신 ===== */
  const update = () => {
    R = compute();
    if (st.mode === 'raw' && R.nums) $('#sDataInfo').textContent = `${R.nums.length}개`;
    $('#sClassInfo').textContent = (R.err ? '' : `계급 ${R.n}개`) + (st.mode === 'raw' && st.auto ? ' · 자료에 맞춰 자동' : '');
    drawTable(R); drawSummary(R); hover = -1; draw();
    ML.status(R.err ? R.err : `도수분포표 · 계급 ${R.n}개 · 도수의 총합 ${R.N}`);
    save();
  };

  $$('#ws-stats [data-mode]').forEach(b => b.addEventListener('click', () => {
    if (st.mode === b.dataset.mode) return;
    if (b.dataset.mode === 'freq' && R && !R.err && R.f) st.freqs = R.f.slice(); // 지금 표의 도수를 그대로 가져감
    st.mode = b.dataset.mode; syncInputs(); drawFreqRows(); update();
  }));
  $$('#ws-stats [data-y]').forEach(b => b.addEventListener('click', () => { st.rel = b.dataset.y === 'rel'; syncInputs(); update(); }));
  $('#sData').addEventListener('input', e => { st.data = e.target.value; if (st.auto && applyAuto()) { $('#sStart').value = st.start; $('#sWidth').value = st.width; } update(); });
  $('#sStart').addEventListener('input', e => { st.auto = false; st.start = e.target.value === '' ? '' : Number(e.target.value); drawFreqRows(); update(); });
  $('#sWidth').addEventListener('input', e => { st.auto = false; st.width = e.target.value === '' ? '' : Number(e.target.value); drawFreqRows(); update(); });
  $('#sXName').addEventListener('input', e => { st.xname = e.target.value.slice(0, 30); update(); });
  $('#sYName').addEventListener('input', e => { st.yname = e.target.value.slice(0, 30); update(); });
  $('#sHist').addEventListener('change', e => { st.hist = e.target.checked; update(); });
  $('#sPoly').addEventListener('change', e => { st.poly = e.target.checked; update(); });
  $('#sFreqRows').addEventListener('input', e => { const i = e.target.dataset.fi; if (i == null) return; st.freqs[+i] = e.target.value === '' ? 0 : Number(e.target.value); update(); });
  $('#sAddCls').onclick = () => { if (st.freqs.length >= 40) return ML.toast('계급은 40개까지 넣을 수 있습니다'); st.freqs.push(0); drawFreqRows(); update(); $(`#sFreqRows [data-fi="${st.freqs.length - 1}"]`).focus(); };
  $('#sDelCls').onclick = () => { if (st.freqs.length <= 1) return; st.freqs.pop(); drawFreqRows(); update(); };
  $('#sAuto').onclick = () => {
    if (st.mode !== 'raw') return ML.toast('자료 입력에서만 쓸 수 있습니다');
    const a = applyAuto(); if (!a) return ML.toast('먼저 변량을 넣어 주세요');
    st.auto = true; syncInputs(); drawFreqRows(); update();
    ML.toast(`시작 ${fmt(a.start)}, 크기 ${fmt(a.width)}로 정했습니다`);
  };
  $('#sSample').onclick = () => {
    Object.assign(st, { mode: 'raw', data: SAMPLE, start: 145, width: 5, auto: true, xname: '키(cm)', yname: '학생 수(명)' });
    syncInputs(); drawFreqRows(); update();
  };
  $('#sClear').onclick = () => {
    if (st.mode === 'raw') st.data = ''; else st.freqs = st.freqs.map(() => 0);
    syncInputs(); drawFreqRows(); update();
  };
  $('#sCopy').onclick = () => {
    const r = R; if (!r || r.err) return ML.toast('표가 비어 있습니다');
    let cum = 0;
    const lines = [[st.xname || '계급', '계급값', st.yname || '도수', '상대도수', '누적도수'].join('\t')];
    r.f.forEach((f, i) => { cum += f; lines.push([`${fmt(r.lo(i))} 이상 ~ ${fmt(r.lo(i + 1))} 미만`, fmt(r.mid(i)), f, fmtR(f / r.N), cum].join('\t')); });
    lines.push(['합계', '', r.N, 1, ''].join('\t'));
    ML.copy(lines.join('\n'), '표를 복사했습니다 (엑셀·한글에 붙여 넣기)');
  };
  $('#sPng').onclick = () => {
    try { const a = document.createElement('a'); a.href = cv.toDataURL('image/png'); a.download = 'mathlab-히스토그램.png'; document.body.appendChild(a); a.click(); a.remove(); ML.toast('PNG 이미지를 저장했습니다'); }
    catch (e) { ML.toast('이미지를 저장하지 못했습니다'); }
  };

  syncInputs(); drawFreqRows(); update();
  ML.stats = { start() { resize(); } };
})();
