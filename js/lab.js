/* 실험실: 테일러 근사, 수치 적분, 급수 수렴, 뉴턴 방법, 통계 분포 */
'use strict';
(() => {
  const { $, esc, store, debounce } = ML;
  const plot = new ML.Plot($('#xCanvas'), { onHover: hover, equal: false, stretch: true });
  const out = $('#xOut'), ctrl = $('#xCtrl'), tip = $('#xTip');
  let cur = null, vals = {}, hoverFns = [];

  const fn1 = (src, v = 'x') => { const c = math.compile(src); return x => { try { return ML.toNum(c.evaluate({ [v]: x })); } catch (e) { return NaN; } }; };
  const kv = rows => `<div class="kv">${rows.map(([k, v]) => `<div><span>${esc(k)}</span><b>${esc(v)}</b></div>`).join('')}</div>`;
  const legend = l => `<div class="legend">${l.map(([c, t, dash]) => `<span><i style="background:${c}${dash ? ';background:repeating-linear-gradient(90deg,' + c + ' 0 4px,transparent 4px 7px)' : ''}"></i>${esc(t)}</span>`).join('')}</div>`;
  const texLine = t => `<div class="tex-line">${ML.texStr(t, true)}</div>`;
  const B = '#1a56db', R = '#d32f2f', G = '#1b8a4b', GR = '#5d6878';
  function coefTex(c) { // 유리수면 분수로
    if (Math.abs(c) < 1e-14) return '0';
    try { const fr = math.fraction(c); if (fr.d <= 100000 && Math.abs(fr.valueOf() - c) < 1e-12) return fr.d === 1 ? `${fr.s * fr.n}` : `${fr.s < 0 ? '-' : ''}\\frac{${fr.n}}{${fr.d}}`; } catch (e) { }
    return ML.numTex(ML.fmt(c, 6));
  }

  const EXPS = [
    { id: 'taylor', name: '테일러 근사', desc: '다항식으로 함수 근사',
      ctl: [['f', 'text', '함수 f(x)', 'sin(x)'], ['a', 'number', '전개 중심 a', 0], ['n', 'range', '차수 n', 5, 0, 12, 1]],
      view: { xmin: -8, xmax: 8, ymin: -3, ymax: 3 },
      run(v) {
        let node = math.parse(v.f); const f = fn1(v.f), a = +v.a, n = +v.n, coefs = [];
        let fact = 1;
        for (let k = 0; k <= n; k++) {
          if (k) fact *= k;
          coefs.push(ML.toNum(node.evaluate({ x: a })) / fact);
          if (k < n) node = math.derivative(node, 'x');
        }
        if (coefs.some(c => !isFinite(c))) throw new Error('a 에서 미분 불가능하거나 정의되지 않습니다');
        const P = x => coefs.reduce((s, c, k) => s + c * Math.pow(x - a, k), 0);
        const xa = a === 0 ? 'x' : `(x ${a > 0 ? '-' : '+'} ${Math.abs(a)})`;
        const terms = coefs.map((c, k) => {
          if (Math.abs(c) < 1e-14) return null;
          const ct = coefTex(Math.abs(c)), body = k === 0 ? ct : `${ct === '1' ? '' : ct}${k === 1 ? xa : xa + '^{' + k + '}'}`;
          return { s: c < 0 ? '-' : '+', body };
        }).filter(Boolean);
        const poly = terms.length ? terms.map((t, i) => (i === 0 ? (t.s === '-' ? '-' : '') : ` ${t.s} `) + t.body).join('') : '0';
        let maxErr = 0; for (let i = 0; i <= 200; i++) { const x = a - 1 + 2 * i / 200, e = Math.abs(f(x) - P(x)); if (isFinite(e)) maxErr = Math.max(maxErr, e); }
        plot.layers = p => { p.fn(f, { color: B, width: 2.5 }); p.fn(P, { color: R, width: 2, dash: [6, 4] }); p.dot(a, f(a), { color: GR, r: 4 }); };
        hoverFns = [['f', f, B], ['P', P, R]];
        out.innerHTML = legend([[B, `f(x) = ${v.f}`], [R, `P${n}(x)  ${n}차 테일러 다항식`, 1]]) + texLine(`P_{${n}}(x) = ${poly}`) +
          kv([['f(a)', ML.fmt(f(a))], ['P(a+1)', ML.fmt(P(a + 1))], ['f(a+1)', ML.fmt(f(a + 1))], ['[a−1, a+1] 최대 오차', ML.fmt(maxErr, 4)]]);
      } },
    { id: 'integral', name: '수치 적분', desc: '리만 합·사다리꼴·심프슨',
      ctl: [['f', 'text', '함수 f(x)', 'sin(x) + 1.5'], ['a', 'number', '아래 끝 a', 0], ['b', 'number', '위 끝 b', 4],
        ['m', 'select', '방법', 'mid', [['left', '왼쪽 리만 합'], ['right', '오른쪽 리만 합'], ['mid', '중점 규칙'], ['trap', '사다리꼴 공식'], ['simp', '심프슨 공식']]], ['n', 'range', '분할 수 n', 8, 1, 100, 1]],
      view: { xmin: -1, xmax: 5, ymin: -1, ymax: 3 },
      run(v) {
        const f = fn1(v.f), a = +v.a, b = +v.b; let n = +v.n;
        if (!(b > a)) throw new Error('b 는 a 보다 커야 합니다');
        if (v.m === 'simp' && n % 2) n++;
        const approx = (m, n) => {
          const h = (b - a) / n; let s = 0;
          if (m === 'simp') { if (n % 2) n++; const h2 = (b - a) / n; for (let i = 0; i <= n; i++) s += f(a + i * h2) * (i === 0 || i === n ? 1 : i % 2 ? 4 : 2); return s * h2 / 3; }
          for (let i = 0; i < n; i++) { const x0 = a + i * h; s += m === 'left' ? f(x0) : m === 'right' ? f(x0 + h) : m === 'mid' ? f(x0 + h / 2) : (f(x0) + f(x0 + h)) / 2; }
          return s * h;
        };
        const exact = ML.integrate(f, a, b), val = approx(v.m, n), h = (b - a) / n;
        plot.layers = p => {
          for (let i = 0; i < n; i++) {
            const x0 = a + i * h, x1 = x0 + h;
            if (v.m === 'trap') p.line([[x0, 0], [x0, f(x0)], [x1, f(x1)], [x1, 0]], { color: B, width: 1, fill: 'rgba(26,86,219,.14)', close: true });
            else if (v.m === 'simp') {
              if (i % 2) continue;
              const x2 = x0 + 2 * h, y0 = f(x0), y1 = f(x1), y2 = f(x2), pts = [[x0, 0]];
              for (let k = 0; k <= 20; k++) { const x = x0 + 2 * h * k / 20, L = ((x - x1) * (x - x2)) / ((x0 - x1) * (x0 - x2)) * y0 + ((x - x0) * (x - x2)) / ((x1 - x0) * (x1 - x2)) * y1 + ((x - x0) * (x - x1)) / ((x2 - x0) * (x2 - x1)) * y2; pts.push([x, L]); }
              pts.push([x2, 0]); p.line(pts, { color: B, width: 1, fill: 'rgba(26,86,219,.14)', close: true });
            } else { const y = v.m === 'left' ? f(x0) : v.m === 'right' ? f(x1) : f(x0 + h / 2); p.line([[x0, 0], [x0, y], [x1, y], [x1, 0]], { color: B, width: 1, fill: 'rgba(26,86,219,.14)', close: true }); }
          }
          p.fn(f, { color: R, width: 2.5 });
        };
        hoverFns = [['f', f, R]];
        const methods = [['left', '왼쪽 리만'], ['right', '오른쪽 리만'], ['mid', '중점'], ['trap', '사다리꼴'], ['simp', '심프슨']];
        out.innerHTML = texLine(`\\int_{${a}}^{${b}} f(x)\\,dx \\approx ${ML.numTex(ML.fmt(val, 10))}`) +
          kv([['근삿값', ML.fmt(val, 10)], ['정밀값(적응형)', ML.fmt(exact, 12)], ['절대 오차', ML.fmt(Math.abs(val - exact), 4)], ['상대 오차', ML.fmt(Math.abs((val - exact) / exact) * 100, 4) + ' %'], ['n', String(n)], ['Δx', ML.fmt(h, 6)]]) +
          `<table class="tbl"><thead><tr><th>방법</th><th>n = ${n}</th><th>오차</th><th>n = ${2 * n}</th><th>오차</th></tr></thead><tbody>${methods.map(([k, t]) => { const v1 = approx(k, n), v2 = approx(k, 2 * n); return `<tr><th>${t}</th><td>${ML.fmt(v1, 8)}</td><td>${ML.fmt(Math.abs(v1 - exact), 3)}</td><td>${ML.fmt(v2, 8)}</td><td>${ML.fmt(Math.abs(v2 - exact), 3)}</td></tr>`; }).join('')}</tbody></table>
          <p class="muted small">n을 두 배로 늘리면 리만 합의 오차는 약 1/2, 중점·사다리꼴은 1/4, 심프슨은 1/16로 줄어듭니다.</p>`;
      } },
    { id: 'series', name: '급수 수렴', desc: '부분합 Sₙ의 변화',
      ctl: [['a', 'text', '일반항 aₙ', '1/n^2'], ['s', 'number', '시작 n', 1], ['N', 'range', '항의 개수 N', 40, 1, 400, 1]],
      fit: true,
      run(v) {
        const a = fn1(v.a, 'n'), s0 = Math.round(+v.s), N = +v.N, S = [], A = [];
        let sum = 0;
        for (let k = s0; k < s0 + N; k++) { const t = a(k); sum += t; A.push([k, t]); S.push([k, sum]); }
        if (!isFinite(sum)) throw new Error('항의 값이 정의되지 않는 n 이 있습니다');
        const last = A[A.length - 1][1], ratio = Math.abs(a(s0 + N) / last);
        plot.layers = p => {
          p.line(S, { color: B, width: 1.5 });
          const small = N > 120;
          S.forEach(([x, y]) => p.dot(x, y, { color: B, r: small ? 1.5 : 3 }));
          A.forEach(([x, y]) => p.dot(x, y, { color: R, r: small ? 1.5 : 2.5, hollow: true }));
        };
        this.fitFn = () => { const ys = [...S, ...A].map(q => q[1]).filter(isFinite); let lo = Math.min(0, ...ys), hi = Math.max(...ys); const pd = (hi - lo) * .1 || 1; return { xmin: s0 - 1, xmax: s0 + N + 1, ymin: lo - pd, ymax: hi + pd }; };
        hoverFns = [['Sₙ', x => { const i = Math.round(x) - s0; return S[i] ? S[i][1] : NaN; }, B], ['aₙ', x => { const i = Math.round(x) - s0; return A[i] ? A[i][1] : NaN; }, R]];
        const verdict = ratio < 0.999 ? '비율 |aₙ₊₁/aₙ| < 1 → 수렴 경향' : Math.abs(last) > 1e-3 && Math.abs(last) > Math.abs(A[0][1]) * 0.5 ? '항이 0에 가까워지지 않음 → 발산 가능성' : '비율 ≈ 1 → 비율판정 불확정 (느린 수렴 또는 발산)';
        out.innerHTML = legend([[B, '부분합 Sₙ'], [R, '일반항 aₙ']]) + texLine(`S_{${s0 + N - 1}} = \\sum_{n=${s0}}^{${s0 + N - 1}} a_n = ${ML.numTex(ML.fmt(sum, 12))}`) +
          kv([['마지막 항 aₙ', ML.fmt(last, 6)], ['|aₙ₊₁ / aₙ|', ML.fmt(ratio, 6)], ['Sₙ − Sₙ₋₁', ML.fmt(last, 6)], ['판단', verdict]]) +
          `<p class="muted small">예시: 1/n^2 (π²/6), (-1)^(n+1)/n (ln 2), 1/n (조화급수, 발산), 1/factorial(n) 시작 0 (e)</p>`;
      } },
    { id: 'newton', name: '뉴턴 방법', desc: '접선으로 근 찾기',
      ctl: [['f', 'text', '함수 f(x)', 'x^3 - 2x - 5'], ['x0', 'number', '시작값 x₀', 3.5], ['k', 'range', '반복 횟수', 5, 1, 15, 1]],
      view: { xmin: -1, xmax: 5, ymin: -12, ymax: 40 },
      run(v) {
        const f = fn1(v.f); let dnode, df;
        try { dnode = math.derivative(v.f, 'x'); const c = dnode.compile(); df = x => ML.toNum(c.evaluate({ x })); }
        catch (e) { df = x => (f(x + 1e-6) - f(x - 1e-6)) / 2e-6; }
        const xs = [+v.x0], rows = [];
        for (let i = 0; i < +v.k; i++) {
          const x = xs[i], y = f(x), d = df(x);
          rows.push([i, x, y, d]);
          if (!isFinite(y) || !isFinite(d) || d === 0) break;
          xs.push(x - y / d);
        }
        plot.layers = p => {
          p.fn(f, { color: B, width: 2.5 });
          for (let i = 0; i < xs.length - 1; i++) {
            const x = xs[i], y = f(x);
            p.line([[x, 0], [x, y]], { color: GR, width: 1, dash: [3, 3] });
            p.line([[x, y], [xs[i + 1], 0]], { color: R, width: 1.5 });
            p.dot(x, y, { color: R, r: 3 });
          }
          xs.forEach((x, i) => p.dot(x, 0, { color: i === xs.length - 1 ? G : R, r: 3.5, hollow: i !== xs.length - 1, label: i === xs.length - 1 || i < 3 ? `x${i}` : '' }));
        };
        hoverFns = [['f', f, B]];
        const xn = xs[xs.length - 1];
        out.innerHTML = legend([[B, 'f(x)'], [R, '접선']]) + texLine(`x_{k+1} = x_k - \\frac{f(x_k)}{f'(x_k)}, \\quad f'(x) = ${dnode ? dnode.toTex({ implicit: 'hide' }) : '\\text{수치 미분}'}`) +
          kv([['최종 근사', ML.fmt(xn, 14)], ['f(xₙ)', ML.fmt(f(xn), 4)]]) +
          `<table class="tbl"><thead><tr><th>k</th><th>xₖ</th><th>f(xₖ)</th><th>f′(xₖ)</th><th>|xₖ − xₖ₋₁|</th></tr></thead><tbody>${rows.map((r, i) => `<tr><td>${r[0]}</td><td>${ML.fmt(r[1], 14)}</td><td>${ML.fmt(r[2], 6)}</td><td>${ML.fmt(r[3], 6)}</td><td>${i ? ML.fmt(Math.abs(r[1] - rows[i - 1][1]), 3) : '—'}</td></tr>`).join('')}</tbody></table>`;
      } },
    { id: 'stats', name: '통계 분포', desc: '기술통계와 히스토그램',
      ctl: [['d', 'textarea', '데이터 (쉼표·공백·줄바꿈 구분)', '172 165 180 158 171 169 175 162 177 168 174 160 181 166 170 173 159 176 164 171 167 178 163 170 172 169 185 161 174 168'], ['b', 'range', '계급 수', 7, 2, 30, 1]],
      fit: true,
      run(v) {
        const xs = String(v.d).split(/[\s,;]+/).filter(Boolean).map(Number);
        const bad = xs.filter(x => !isFinite(x)).length; const d = xs.filter(isFinite);
        if (d.length < 2) throw new Error('숫자를 2개 이상 입력하세요');
        const n = d.length, mean = math.mean(d), med = math.median(d), sd = math.std(d, 'uncorrected'), ss = math.std(d), mn = math.min(d), mx = math.max(d);
        const q1 = math.quantileSeq(d, 0.25), q3 = math.quantileSeq(d, 0.75), mode = math.mode(d);
        const bins = +v.b, w = (mx - mn) / bins || 1, cnt = Array(bins).fill(0);
        d.forEach(x => cnt[Math.min(bins - 1, Math.floor((x - mn) / w))]++);
        const pdf = x => n * w / (sd * Math.sqrt(2 * Math.PI)) * Math.exp(-((x - mean) ** 2) / (2 * sd * sd));
        plot.layers = p => {
          cnt.forEach((c, i) => p.line([[mn + i * w, 0], [mn + i * w, c], [mn + (i + 1) * w, c], [mn + (i + 1) * w, 0]], { color: B, width: 1, fill: 'rgba(26,86,219,.18)', close: true }));
          if (sd > 0) p.fn(pdf, { color: R, width: 2, dash: [6, 4] });
          p.line([[mean, 0], [mean, Math.max(...cnt) * 1.05]], { color: G, width: 2 });
        };
        this.fitFn = () => ({ xmin: mn - w, xmax: mx + w, ymin: -Math.max(...cnt) * .08, ymax: Math.max(...cnt) * 1.2 });
        hoverFns = [['정규곡선', pdf, R]];
        out.innerHTML = legend([[B, '도수'], [R, '정규분포 근사', 1], [G, '평균']]) +
          kv([['자료 수', String(n)], ['합', ML.fmt(math.sum(d), 10)], ['평균', ML.fmt(mean, 8)], ['중앙값', ML.fmt(med, 8)], ['최빈값', mode.slice(0, 4).map(m => ML.fmt(m, 6)).join(', ') + (mode.length > 4 ? '…' : '')],
            ['분산(모)', ML.fmt(sd * sd, 8)], ['표준편차(모)', ML.fmt(sd, 8)], ['표준편차(표본)', ML.fmt(ss, 8)], ['최솟값', ML.fmt(mn)], ['Q1', ML.fmt(q1)], ['Q3', ML.fmt(q3)], ['최댓값', ML.fmt(mx)], ['범위', ML.fmt(mx - mn)], ['IQR', ML.fmt(q3 - q1)]]) +
          `<table class="tbl"><thead><tr><th>계급</th>${cnt.map((_, i) => `<th>${ML.fmt(mn + i * w, 4)}~</th>`).join('')}</tr></thead><tbody><tr><th>도수</th>${cnt.map(c => `<td>${c}</td>`).join('')}</tr></tbody></table>` +
          (bad ? `<p class="err small">숫자가 아닌 값 ${bad}개를 제외했습니다.</p>` : '');
      } }
  ];

  /* ---------- UI ---------- */
  $('#xList').innerHTML = EXPS.map(x => `<button type="button" role="tab" data-id="${x.id}"><strong>${esc(x.name)}</strong><span>${esc(x.desc)}</span></button>`).join('');
  $('#xList').addEventListener('click', e => { const b = e.target.closest('[data-id]'); if (b) select(b.dataset.id); });

  function select(id) {
    cur = EXPS.find(x => x.id === id) || EXPS[0];
    store.set('lab.cur', cur.id);
    document.querySelectorAll('#xList [data-id]').forEach(b => b.setAttribute('aria-selected', String(b.dataset.id === cur.id)));
    $('#xTitle').textContent = cur.name;
    vals = Object.assign(Object.fromEntries(cur.ctl.map(c => [c[0], c[3]])), store.get('lab.' + cur.id, {}));
    ctrl.innerHTML = cur.ctl.map(([k, type, label, , min, max, step]) => {
      const val = esc(vals[k]);
      if (type === 'range') return `<label class="ctl"><span>${esc(label)} <b data-show="${k}">${val}</b></span><input type="range" data-k="${k}" min="${min}" max="${max}" step="${step}" value="${val}"></label>`;
      if (type === 'select') return `<label class="ctl"><span>${esc(label)}</span><select data-k="${k}">${cur.ctl.find(c => c[0] === k)[4].map(([o, t]) => `<option value="${o}"${o === vals[k] ? ' selected' : ''}>${esc(t)}</option>`).join('')}</select></label>`;
      if (type === 'textarea') return `<label class="ctl"><span>${esc(label)}</span><textarea data-k="${k}" rows="6" spellcheck="false">${val}</textarea></label>`;
      return `<label class="ctl"><span>${esc(label)}</span><input type="${type === 'number' ? 'text' : 'text'}" inputmode="${type === 'number' ? 'decimal' : 'text'}" data-k="${k}" value="${val}" spellcheck="false" autocapitalize="off"></label>`;
    }).join('') + `<button class="btn sm ghost" id="xReset" type="button">기본값으로</button>`;
    $('#xReset').onclick = () => { store.set('lab.' + cur.id, {}); select(cur.id); };
    if (cur.view) plot.setView(cur.view, true);
    run(true);
  }
  ctrl.addEventListener('input', e => {
    const k = e.target.dataset.k; if (!k) return;
    vals[k] = e.target.value;
    const show = ctrl.querySelector(`[data-show="${k}"]`); if (show) show.textContent = e.target.value;
    e.target.type === 'range' || e.target.tagName === 'SELECT' ? run() : runLater();
  });
  const runLater = debounce(() => run(), 250);
  function run(refit) {
    store.set('lab.' + cur.id, vals);
    try {
      const v = { ...vals };
      for (const c of cur.ctl) if (c[1] === 'number') { const n = ML.toNum(math.evaluate(String(v[c[0]]))); if (!isFinite(n)) throw new Error(`${c[2]} 값이 숫자가 아닙니다`); v[c[0]] = n; }
      cur.run(v);
      if (refit && cur.fit && cur.fitFn) plot.setView(cur.fitFn(), true);
      ML.status(cur.name + ' 계산 완료');
    } catch (e) {
      plot.layers = null; hoverFns = [];
      out.innerHTML = `<p class="err">오류: ${esc(e.message || e)}</p>`;
    }
    plot.draw();
  }
  $('#xFit').onclick = () => {
    if (cur.fitFn) return plot.setView(cur.fitFn());
    const fs = hoverFns.map(h => h[1]); if (fs.length) plot.fitY(fs);
  };

  function hover(x, y, px, py) {
    if (x === null || plot.ptrs.size) { tip.hidden = true; $('#sPos').textContent = ''; return; }
    $('#sPos').textContent = `x = ${ML.fmt(x, 5)}   y = ${ML.fmt(y, 5)}`;
    let best = null;
    hoverFns.forEach(([n, f, c]) => { const fy = f(x); if (!isFinite(fy)) return; const d = Math.abs(plot.sy(fy) - py); if (d < 14 && (!best || d < best.d)) best = { n, fy, d }; });
    if (!best) { tip.hidden = true; return; }
    tip.textContent = `${best.n}(${ML.fmt(x, 4)}) = ${ML.fmt(best.fy, 6)}`; tip.hidden = false;
    tip.style.left = Math.min(plot.W - tip.offsetWidth - 4, px + 10) + 'px'; tip.style.top = Math.max(4, plot.sy(best.fy) - 30) + 'px';
  }

  ML.lab = { start() { if (!cur) select(store.get('lab.cur', 'taylor')); } };
})();
