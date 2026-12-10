/* 확률 계산: 경우의 수, 이항분포, 정규분포, 모의실험 (통계 작업 공간의 '확률' 보기) */
'use strict';
(() => {
  const { $, $$, esc } = ML;
  const wsEl = $('#ws-stats');
  const KINDS = [
    ['count', '경우의 수', '순열 · 조합'],
    ['binom', '이항분포', 'B(n, p)'],
    ['norm', '정규분포', 'N(m, σ²)'],
    ['sim', '모의실험', '큰 수의 법칙']
  ];
  const DEF = {
    kind: 'count',
    count: { op: 'comb', n: 5, r: 2 },
    binom: { n: 10, p: '1/2', type: 'le', k: 3, a: 3, b: 6, approx: false },
    norm: { m: 50, s: 10, type: 'between', a: 40, b: 65, p: 0.1 },
    sim: { exp: 'die', face: 6, sum: 7, N: 1000 }
  };
  const saved = ML.store.get('prob', {});
  const st = { kind: KINDS.some(k => k[0] === saved.kind) ? saved.kind : DEF.kind };
  ['count', 'binom', 'norm', 'sim'].forEach(k => { st[k] = Object.assign({}, DEF[k], saved[k] || {}); });
  const save = ML.debounce(() => ML.store.set('prob', st), 300);
  let runs = []; // 모의실험 결과 (저장하지 않음)

  /* ===== 수 다루기 ===== */
  const SANS = '"Pretendard","Apple SD Gothic Neo","Malgun Gothic","Noto Sans KR",system-ui,sans-serif';
  const MONO = 'ui-monospace,"SF Mono",Consolas,Menlo,monospace';
  const fmt = v => (Number.isInteger(v) ? String(v) : String(+v.toFixed(6)));
  const fmt4 = v => String(+v.toFixed(4));
  const texNum = x => {
    if (x === 0) return '0';
    if (Math.abs(x) >= 1e-4) return String(+x.toFixed(6));
    const e = Math.floor(Math.log10(Math.abs(x))), m = x / Math.pow(10, e);
    return `${+m.toFixed(3)} \\times 10^{${e}}`;
  };
  const big = b => {
    const s = b.toString();
    if (s.length > 60) return `${s.slice(0, 12)}… (${s.length}자리)`;
    return s.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  };
  const bigApprox = b => { const s = b.toString(); return s.length <= 15 ? '' : `${s[0]}.${s.slice(1, 5)} \\times 10^{${s.length - 1}}`; };
  const gcd = (a, b) => { while (b) [a, b] = [b, a % b]; return a; };
  const fact = n => { let r = 1n; for (let i = 2n; i <= BigInt(n); i++) r *= i; return r; };
  const C = (n, k) => { if (k < 0 || k > n) return 0n; k = Math.min(k, n - k); let r = 1n; for (let i = 1; i <= k; i++) r = r * BigInt(n - k + i) / BigInt(i); return r; };
  const P = (n, r) => { let x = 1n; for (let i = 0; i < r; i++) x *= BigInt(n - i); return x; };
  const int = (v, lo, hi) => { const n = Number(v); return Number.isInteger(n) && n >= lo && n <= hi ? n : null; };
  const num = v => (v === '' || v == null ? null : Number.isFinite(Number(v)) ? Number(v) : null);

  /* 확률 입력: 0.3, 30%, 1/6 → 값과 (되면) 분수 */
  const decFrac = (str, extra) => {
    const [i, f = ''] = str.split('.'); if (f.length > 8) return null;
    let a = BigInt((i || '0') + f), b = 10n ** BigInt(f.length + extra); const g = gcd(a, b) || 1n;
    return { a: a / g, b: b / g };
  };
  const parseP = raw => {
    const s = String(raw).replace(/\s+/g, ''); let m, fr = null;
    if ((m = s.match(/^(\d+)\/(\d+)$/))) { const a = BigInt(m[1]), b = BigInt(m[2]); if (!b || a > b) return null; const g = gcd(a, b) || 1n; fr = { a: a / g, b: b / g }; }
    else if ((m = s.match(/^(\d*\.?\d+)%$/))) fr = decFrac(m[1], 2);
    else if ((m = s.match(/^(\d*\.?\d+)$/))) fr = decFrac(m[1], 0);
    else return null;
    const v = fr ? Number(fr.a) / Number(fr.b) : NaN;
    return v >= 0 && v <= 1 ? { v, a: fr.a, b: fr.b } : null;
  };
  const fracTex = (a, b) => (b === 1n ? a.toString() : `\\frac{${a}}{${b}}`);

  /* 정규분포 */
  const erf = x => {
    if (window.math && typeof math.erf === 'function') return math.erf(x);
    const t = 1 / (1 + 0.3275911 * Math.abs(x)), y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x);
    return x >= 0 ? y : -y;
  };
  const Phi = z => (z === Infinity ? 1 : z === -Infinity ? 0 : 0.5 * (1 + erf(z / Math.SQRT2)));
  const invPhi = p => { let lo = -12, hi = 12; for (let i = 0; i < 200; i++) { const mid = (lo + hi) / 2; if (Phi(mid) < p) lo = mid; else hi = mid; } return (lo + hi) / 2; };
  const pdf = (x, m, s) => Math.exp(-((x - m) ** 2) / (2 * s * s)) / (s * Math.sqrt(2 * Math.PI));

  /* ===== 캔버스 ===== */
  const cv = $('#pCanvas'), ctx = cv.getContext('2d'), tip = $('#pTip');
  let W = 0, H = 0, drawFn = null, hoverFn = null;
  const resize = () => {
    const r = cv.parentElement.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) return;
    W = Math.round(r.width); H = Math.round(r.height);
    const d = window.devicePixelRatio || 1;
    cv.width = Math.round(W * d); cv.height = Math.round(H * d);
    ctx.setTransform(d, 0, 0, d, 0, 0);
    paint();
  };
  new ResizeObserver(resize).observe(cv.parentElement);
  const paint = () => {
    if (!W) return;
    ctx.fillStyle = '#fffefb'; ctx.fillRect(0, 0, W, H);
    if (drawFn) drawFn(ctx);
  };
  const note = (c, t) => { c.fillStyle = '#686c74'; c.font = `14px ${SANS}`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(t, W / 2, H / 2); };
  const niceStep = raw => { const e = Math.pow(10, Math.floor(Math.log10(raw))), m = raw / e; return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 5 ? 5 : 10) * e; };
  const yAxis = (c, Y, ymax, step, pl, pr, f) => {
    c.font = `12px ${MONO}`; c.textAlign = 'right'; c.textBaseline = 'middle'; c.lineWidth = 1;
    for (let y = 0; y <= ymax + 1e-12; y += step) {
      const py = Math.round(Y(y)) + 0.5;
      c.strokeStyle = y ? '#e9e6dd' : '#3a3d44'; c.beginPath(); c.moveTo(pl, py); c.lineTo(W - pr, py); c.stroke();
      c.fillStyle = '#686c74'; c.fillText(f(y), pl - 8, py);
    }
  };

  /* ===== 1. 경우의 수 ===== */
  const OPS = {
    perm: ['순열', 'nPr', '서로 다른 n개에서 r개를 골라 한 줄로 세우는 경우의 수'],
    comb: ['조합', 'nCr', '서로 다른 n개에서 순서 없이 r개를 고르는 경우의 수'],
    rperm: ['중복순열', 'nΠr', '서로 다른 n개에서 같은 것을 다시 골라도 되게 r개를 한 줄로 세우는 경우의 수'],
    rcomb: ['중복조합', 'nHr', '서로 다른 n개에서 같은 것을 다시 골라도 되게 순서 없이 r개를 고르는 경우의 수'],
    fact: ['계승', 'n!', 'n개를 모두 한 줄로 세우는 경우의 수']
  };
  const countCalc = () => {
    const o = st.count, n = int(o.n, 0, 1000), r = o.op === 'fact' ? 0 : int(o.r, 0, 1000);
    if (n == null) return { err: 'n은 0부터 1000까지의 정수로 넣어 주세요.' };
    if (r == null) return { err: 'r은 0부터 1000까지의 정수로 넣어 주세요.' };
    if ((o.op === 'perm' || o.op === 'comb') && r > n) return { err: `r은 n보다 클 수 없습니다 (n = ${n}).` };
    if ((o.op === 'rperm' || o.op === 'rcomb') && n < 1) return { err: 'n은 1 이상이어야 합니다.' };
    const seq = (from, cnt) => cnt <= 8 ? Array.from({ length: cnt }, (_, i) => from - i).join(' \\times ') : `${from} \\times ${from - 1} \\times \\cdots \\times ${from - cnt + 1}`;
    let v, tex;
    if (o.op === 'perm') { v = P(n, r); tex = `{}_{${n}}\\mathrm{P}_{${r}} = \\frac{${n}!}{${n - r}!}${r ? ' = ' + seq(n, r) : ''} = ${v}`; }
    else if (o.op === 'comb') { v = C(n, r); tex = `{}_{${n}}\\mathrm{C}_{${r}} = \\frac{{}_{${n}}\\mathrm{P}_{${r}}}{${r}!} = \\frac{${n}!}{${r}!\\,${n - r}!} = ${v}`; }
    else if (o.op === 'rperm') { v = BigInt(n) ** BigInt(r); tex = `{}_{${n}}\\Pi_{${r}} = ${n}^{${r}} = ${v}`; }
    else if (o.op === 'rcomb') { v = C(n + r - 1, r); tex = `{}_{${n}}\\mathrm{H}_{${r}} = {}_{${n + r - 1}}\\mathrm{C}_{${r}} = ${v}`; }
    else { v = fact(n); tex = n <= 1 ? `${n}! = 1` : `${n}! = ${seq(n, n)} = ${v}`; }
    if (v.toString().length > 40) tex = tex.replace(/ = \d+$/, '');
    return { v, n, r, tex };
  };
  const drawCount = R => c => {
    if (R.err) return note(c, R.err);
    const o = st.count;
    const row = o.op === 'comb' ? R.n : o.op === 'rcomb' ? R.n + R.r - 1 : -1;
    if (row >= 0) {
      // 파스칼 삼각형: 맞는 칸은 진하게, 그 칸을 만드는 위의 두 칸은 옅게
      const maxDig = C(row, row >> 1).toString().length;
      const cell = Math.min(54, (W - 24) / (row + 1), (H - 40) / (row + 1) * 1.15);
      if (row <= 20 && cell >= Math.max(20, maxDig * 7.2 + 6)) {
        const ch = cell * 0.86, top = Math.max(16, (H - ch * (row + 1)) / 2);
        c.textAlign = 'center'; c.textBaseline = 'middle';
        for (let i = 0; i <= row; i++) for (let j = 0; j <= i; j++) {
          const x = W / 2 + (j - i / 2) * cell, y = top + i * ch + ch / 2;
          const hit = i === row && j === R.r, par = i === row - 1 && (j === R.r || j === R.r - 1);
          c.fillStyle = hit ? '#2c4f8f' : par ? '#c5d0e3' : i === row ? '#efece4' : '#f6f4ee';
          c.beginPath(); c.roundRect ? c.roundRect(x - cell / 2 + 2, y - ch / 2 + 2, cell - 4, ch - 4, 5) : c.rect(x - cell / 2 + 2, y - ch / 2 + 2, cell - 4, ch - 4); c.fill();
          c.fillStyle = hit ? '#fff' : '#23262d'; c.font = `${hit ? 600 : 400} ${Math.min(14, cell * 0.3 + 2)}px ${MONO}`;
          c.fillText(C(i, j).toString(), x, y);
        }
        c.fillStyle = '#686c74'; c.font = `12px ${SANS}`; c.textAlign = 'left'; c.textBaseline = 'top';
        c.fillText(`파스칼 삼각형 ${row}번째 줄의 ${R.r}번째 수 (0부터 셈)`, 12, 10);
        return;
      }
    }
    // 자리 그림: 자리마다 고를 수 있는 가짓수
    let slots;
    if (o.op === 'perm' || o.op === 'comb') slots = Array.from({ length: R.r }, (_, i) => R.n - i);
    else if (o.op === 'rperm') slots = Array(R.r).fill(R.n);
    else if (o.op === 'fact') slots = Array.from({ length: R.n }, (_, i) => R.n - i);
    else return note(c, '수가 커서 그림은 생략했습니다');
    if (!slots.length) return note(c, '아무것도 고르지 않는 방법은 1가지입니다');
    const show = slots.length <= 10 ? slots : [...slots.slice(0, 5), null, ...slots.slice(-3)];
    const bw = Math.min(64, (W - 40) / (show.length * 1.45)), gap = bw * 0.45, total = show.length * bw + (show.length - 1) * gap;
    let x = (W - total) / 2; const y = H / 2 - bw / 2 - 10;
    c.textAlign = 'center'; c.textBaseline = 'middle';
    show.forEach((v, i) => {
      if (v == null) { c.fillStyle = '#686c74'; c.font = `${bw * 0.4}px ${MONO}`; c.fillText('…', x + bw / 2, y + bw / 2); }
      else {
        c.fillStyle = '#e8edf5'; c.strokeStyle = '#2c4f8f'; c.lineWidth = 1.5;
        c.beginPath(); c.roundRect ? c.roundRect(x, y, bw, bw, 6) : c.rect(x, y, bw, bw); c.fill(); c.stroke();
        c.fillStyle = '#1f3a6b'; c.font = `600 ${Math.min(22, bw * 0.38)}px ${MONO}`; c.fillText(String(v), x + bw / 2, y + bw / 2);
        const idx = i < 6 || show.length === slots.length ? i + 1 : slots.length - (show.length - 1 - i);
        c.fillStyle = '#686c74'; c.font = `11px ${SANS}`; c.fillText(`${idx}번째`, x + bw / 2, y + bw + 14);
      }
      if (i < show.length - 1) { c.fillStyle = '#23262d'; c.font = `${Math.min(18, bw * 0.3)}px ${MONO}`; c.fillText('×', x + bw + gap / 2, y + bw / 2); }
      x += bw + gap;
    });
    c.fillStyle = '#686c74'; c.font = `12px ${SANS}`; c.textAlign = 'center';
    c.fillText(o.op === 'comb' ? `순서대로 세우는 ${big(P(R.n, R.r))}가지를 같은 묶음끼리 ${R.r}!로 나눕니다` : '각 자리에 올 수 있는 가짓수를 곱합니다', W / 2, y + bw + 40);
  };
  const outCount = R => {
    if (R.err) return { html: `<p class="err">${esc(R.err)}</p>`, text: R.err };
    const o = st.count, ap = bigApprox(R.v);
    return {
      html: `<div class="pr-tex">${ML.texStr(R.tex, true)}</div>
        <div class="pr-big">${esc(big(R.v))}가지</div>${ap ? `<div class="muted small">${ML.texStr('\\approx ' + ap)}</div>` : ''}
        <p class="muted small pr-desc">${esc(OPS[o.op][2])}</p>`,
      text: `${OPS[o.op][1].replace('n', R.n).replace('r', R.r)} = ${R.v}`
    };
  };

  /* ===== 2. 이항분포 ===== */
  const BT = { eq: 'P(X = k)', le: 'P(X ≤ k)', ge: 'P(X ≥ k)', between: 'P(a ≤ X ≤ b)' };
  const binomCalc = () => {
    const o = st.binom, n = int(o.n, 1, 1000), p = parseP(o.p);
    if (n == null) return { err: '시행 횟수 n은 1부터 1000까지의 정수로 넣어 주세요.' };
    if (!p) return { err: '확률 p는 0.3, 30%, 1/6 처럼 0부터 1 사이로 넣어 주세요.' };
    let lo, hi;
    if (o.type === 'between') { lo = int(o.a, 0, n); hi = int(o.b, 0, n); if (lo == null || hi == null) return { err: `a, b는 0부터 ${n}까지의 정수로 넣어 주세요.` }; if (lo > hi) [lo, hi] = [hi, lo]; }
    else { const k = int(o.k, 0, n); if (k == null) return { err: `k는 0부터 ${n}까지의 정수로 넣어 주세요.` }; lo = o.type === 'le' ? 0 : k; hi = o.type === 'ge' ? n : k; }
    const lf = [0]; for (let i = 1; i <= n; i++) lf[i] = lf[i - 1] + Math.log(i);
    const q = 1 - p.v;
    const f = Array.from({ length: n + 1 }, (_, k) => p.v === 0 ? +(k === 0) : p.v === 1 ? +(k === n) : Math.exp(lf[n] - lf[k] - lf[n - k] + k * Math.log(p.v) + (n - k) * Math.log1p(-p.v)));
    let prob = 0; for (let k = lo; k <= hi; k++) prob += f[k];
    prob = Math.min(1, prob);
    // 분수로 딱 떨어지면 분수도
    let frac = null;
    if (p.b <= 1000n && n <= 80) {
      let s = 0n; for (let k = lo; k <= hi; k++) s += C(n, k) * p.a ** BigInt(k) * (p.b - p.a) ** BigInt(n - k);
      const d = p.b ** BigInt(n), g = gcd(s, d) || 1n;
      if ((d / g).toString().length <= 18) frac = [s / g, d / g];
    }
    return { n, p, q, f, lo, hi, prob, frac, E: n * p.v, V: n * p.v * q };
  };
  // n이 크면 확률이 보일 만한 k 범위만 그린다 (구하는 범위는 늘 포함)
  const binomRange = R => {
    if (R.n <= 30) return [0, R.n];
    const mx = Math.max(...R.f); let a = R.f.findIndex(v => v > mx * 1e-3), b = R.n - [...R.f].reverse().findIndex(v => v > mx * 1e-3);
    a = Math.max(0, Math.min(a, R.lo === 0 ? a : R.lo) - 2); b = Math.min(R.n, Math.max(b, R.hi === R.n ? b : R.hi) + 2);
    return [a, b];
  };
  const drawBinom = R => c => {
    if (R.err) return note(c, R.err);
    const pl = 56, pr = 20, pt = 30, pb = 46, n = R.n, [k0, k1] = binomRange(R), cnt = k1 - k0 + 1;
    const X = k => pl + (k - k0 + 0.5) / cnt * (W - pl - pr), colW = (W - pl - pr) / cnt;
    const approx = st.binom.approx && R.V > 0, sd = Math.sqrt(R.V);
    const maxV = Math.max(...R.f, approx ? pdf(R.E, R.E, sd) : 0);
    const step = niceStep(maxV / 5 || 0.1), ymax = Math.max(step, Math.ceil(maxV * 1.08 / step) * step);
    const Y = y => H - pb - y / ymax * (H - pb - pt);
    yAxis(c, Y, ymax, step, pl, pr, y => String(+y.toFixed(4)));
    const bw = Math.max(1, Math.min(44, colW * 0.78));
    R.f.forEach((v, k) => {
      if (k < k0 || k > k1) return;
      const inR = k >= R.lo && k <= R.hi, y = Y(v);
      c.fillStyle = inR ? 'rgba(44,79,143,.78)' : 'rgba(44,79,143,.16)';
      c.fillRect(X(k) - bw / 2, y, bw, H - pb - y);
    });
    if (approx) {
      c.strokeStyle = '#c0392b'; c.lineWidth = 2; c.beginPath();
      for (let i = 0; i <= 300; i++) { const x = k0 - 0.5 + i / 300 * cnt, px = X(x), py = Y(pdf(x, R.E, sd)); i ? c.lineTo(px, py) : c.moveTo(px, py); }
      c.stroke();
    }
    // 평균 E(X)
    c.strokeStyle = '#3a3d44'; c.setLineDash([4, 4]); c.lineWidth = 1; c.beginPath(); c.moveTo(X(R.E), pt - 6); c.lineTo(X(R.E), H - pb); c.stroke(); c.setLineDash([]);
    c.fillStyle = '#23262d'; c.font = `11px ${MONO}`; c.textAlign = 'center'; c.textBaseline = 'bottom'; c.fillText(`E(X) = ${fmt(+R.E.toFixed(4))}`, X(R.E), pt - 8);
    // 가로축
    c.font = `12px ${MONO}`; c.textBaseline = 'top'; c.fillStyle = '#686c74';
    const every = Math.max(1, Math.ceil((String(n).length * 8 + 8) / colW));
    for (let k = k0; k <= k1; k++) if (k % every === 0) c.fillText(String(k), X(k), H - pb + 6);
    c.font = `600 12px ${SANS}`; c.fillStyle = '#23262d'; c.textAlign = 'right'; c.textBaseline = 'bottom'; c.fillText('X', W - pr, H - 6);
    c.textAlign = 'left'; c.textBaseline = 'top'; c.fillText('P(X = k)', 12, 8);
  };
  const hoverBinom = R => (mx) => {
    if (R.err) return null;
    const pl = 56, pr = 20, [k0, k1] = binomRange(R), k = k0 + Math.floor((mx - pl) / ((W - pl - pr) / (k1 - k0 + 1)));
    return k >= k0 && k <= k1 ? `P(X = ${k}) = ${texPlain(R.f[k])}` : null;
  };
  const texPlain = x => (x !== 0 && x < 1e-4 ? x.toExponential(3) : String(+x.toFixed(6)));
  const outBinom = R => {
    if (R.err) return { html: `<p class="err">${esc(R.err)}</p>`, text: R.err };
    const o = st.binom, n = R.n, pT = R.p.b && R.p.b !== 1n && R.p.b <= 1000n ? fracTex(R.p.a, R.p.b) : fmt(R.p.v);
    const qT = R.p.b && R.p.b !== 1n && R.p.b <= 1000n ? fracTex(R.p.b - R.p.a, R.p.b) : fmt(+(1 - R.p.v).toFixed(10));
    const lhs = o.type === 'between' ? `P(${R.lo} \\le X \\le ${R.hi})` : o.type === 'le' ? `P(X \\le ${R.hi})` : o.type === 'ge' ? `P(X \\ge ${R.lo})` : `P(X = ${R.lo})`;
    const sumT = R.lo === R.hi ? `{}_{${n}}\\mathrm{C}_{${R.lo}} \\left(${pT}\\right)^{${R.lo}} \\left(${qT}\\right)^{${n - R.lo}}` : `\\sum_{k=${R.lo}}^{${R.hi}} {}_{${n}}\\mathrm{C}_{k} \\left(${pT}\\right)^{k} \\left(${qT}\\right)^{${n}-k}`;
    const val = (R.frac ? `${fracTex(R.frac[0], R.frac[1])} \\approx ` : '') + texNum(R.prob);
    let approxHtml = '';
    if (o.approx) {
      const sd = Math.sqrt(R.V);
      if (sd > 0) {
        const zl = R.lo === 0 ? -Infinity : (R.lo - R.E) / sd, zh = R.hi === n ? Infinity : (R.hi - R.E) / sd;
        const ap = Phi(zh) - Phi(zl), ok = R.E >= 5 && n * (1 - R.p.v) >= 5;
        approxHtml = `<p class="small pr-desc">정규분포 N(${fmt4(R.E)}, ${fmt4(sd)}²)로 근사하면 (연속성 보정 없이) ≈ <b>${fmt4(ap)}</b>${ok ? '' : ' <span class="err">(np, nq가 5보다 작아 근사가 잘 맞지 않습니다)</span>'}</p>`;
      }
    }
    return {
      html: `<div class="pr-tex">${ML.texStr(`X \\sim \\mathrm{B}\\left(${n},\\ ${pT}\\right)`, true)}</div>
        <div class="pr-tex">${ML.texStr(`${lhs} = ${sumT}`, true)}</div>
        <div class="pr-tex">${ML.texStr(`= ${val}`, true)}</div>
        <table class="analysis pr-kv"><tr><td>평균 E(X) = np</td><td>${fmt(+R.E.toFixed(6))}</td></tr>
        <tr><td>분산 V(X) = npq</td><td>${fmt(+R.V.toFixed(6))}</td></tr>
        <tr><td>표준편차 σ(X)</td><td>${fmt(+Math.sqrt(R.V).toFixed(6))}</td></tr></table>${approxHtml}`,
      text: `X ~ B(${n}, ${o.p}), ${BT[o.type].replace('k', R.lo).replace('a', R.lo).replace('b', R.hi)} = ${R.frac ? R.frac[0] + '/' + R.frac[1] + ' ≈ ' : ''}${texPlain(R.prob)}`
    };
  };

  /* ===== 3. 정규분포 ===== */
  const NT = { le: 'P(X ≤ b)', ge: 'P(X ≥ a)', between: 'P(a ≤ X ≤ b)', inv: 'P(X ≤ x) = p 인 x', invUp: 'P(X ≥ x) = p 인 x' };
  const normCalc = () => {
    const o = st.norm, m = num(o.m), s = num(o.s);
    if (m == null) return { err: '평균 m을 넣어 주세요.' };
    if (!(s > 0)) return { err: '표준편차 σ는 0보다 커야 합니다.' };
    const R = { m, s };
    if (o.type === 'inv' || o.type === 'invUp') {
      const p = num(o.p); if (!(p > 0 && p < 1)) return { err: '확률 p는 0과 1 사이로 넣어 주세요.' };
      const z = invPhi(o.type === 'inv' ? p : 1 - p);
      return Object.assign(R, { inv: true, p, z, x: m + z * s, lo: o.type === 'inv' ? -Infinity : m + z * s, hi: o.type === 'inv' ? m + z * s : Infinity });
    }
    const a = num(o.a), b = num(o.b);
    if (o.type !== 'le' && a == null) return { err: 'a를 넣어 주세요.' };
    if (o.type !== 'ge' && b == null) return { err: 'b를 넣어 주세요.' };
    let lo = o.type === 'le' ? -Infinity : a, hi = o.type === 'ge' ? Infinity : b;
    if (lo > hi) [lo, hi] = [hi, lo];
    const zl = (lo - m) / s, zh = (hi - m) / s;
    return Object.assign(R, { lo, hi, zl, zh, prob: Phi(zh) - Phi(zl) });
  };
  const drawNorm = R => c => {
    if (R.err) return note(c, R.err);
    const pl = 20, pr = 20, pt = 30, pb = 54, x0 = R.m - 4 * R.s, x1 = R.m + 4 * R.s;
    const X = x => pl + (x - x0) / (x1 - x0) * (W - pl - pr), top = pdf(R.m, R.m, R.s) * 1.12;
    const Y = y => H - pb - y / top * (H - pb - pt);
    const lo = Math.max(x0, R.lo), hi = Math.min(x1, R.hi);
    if (hi > lo) {
      c.fillStyle = 'rgba(44,79,143,.3)'; c.beginPath(); c.moveTo(X(lo), Y(0));
      for (let i = 0; i <= 200; i++) { const x = lo + (hi - lo) * i / 200; c.lineTo(X(x), Y(pdf(x, R.m, R.s))); }
      c.lineTo(X(hi), Y(0)); c.closePath(); c.fill();
    }
    c.strokeStyle = '#2c4f8f'; c.lineWidth = 2; c.beginPath();
    for (let i = 0; i <= 400; i++) { const x = x0 + (x1 - x0) * i / 400; i ? c.lineTo(X(x), Y(pdf(x, R.m, R.s))) : c.moveTo(X(x), Y(pdf(x, R.m, R.s))); }
    c.stroke();
    c.strokeStyle = '#3a3d44'; c.lineWidth = 1; c.beginPath(); c.moveTo(pl, Y(0) + 0.5); c.lineTo(W - pr, Y(0) + 0.5); c.stroke();
    c.textAlign = 'center'; c.textBaseline = 'top';
    for (let k = -3; k <= 3; k++) {
      const px = Math.round(X(R.m + k * R.s)) + 0.5;
      c.strokeStyle = k ? '#e9e6dd' : '#c5d0e3'; c.beginPath(); c.moveTo(px, pt); c.lineTo(px, Y(0)); c.stroke();
      c.fillStyle = '#686c74'; c.font = `12px ${MONO}`; c.fillText(fmt(+(R.m + k * R.s).toFixed(4)), px, Y(0) + 6);
      c.fillStyle = '#9a9ca2'; c.font = `11px ${MONO}`; c.fillText(`z=${k}`, px, Y(0) + 24);
    }
    [R.lo, R.hi].forEach(v => {
      if (!Number.isFinite(v) || v < x0 || v > x1) return;
      const px = Math.round(X(v)) + 0.5;
      c.strokeStyle = '#c0392b'; c.lineWidth = 1.5; c.beginPath(); c.moveTo(px, pt - 4); c.lineTo(px, Y(0)); c.stroke();
      c.fillStyle = '#c0392b'; c.font = `600 12px ${MONO}`; c.textBaseline = 'bottom'; c.fillText(fmt(+v.toFixed(4)), px, pt - 6); c.textBaseline = 'top';
    });
    const pr2 = R.inv ? R.p : R.prob;
    if (hi > lo) { c.fillStyle = '#1f3a6b'; c.font = `600 13px ${MONO}`; c.textBaseline = 'middle'; const mx = Math.min(Math.max((X(lo) + X(hi)) / 2, pl + 40), W - pr - 40); c.fillText(fmt4(pr2), mx, Y(pdf(R.m, R.m, R.s) * 0.35)); }
  };
  const zT = z => (z === Infinity ? '\\infty' : z === -Infinity ? '-\\infty' : String(+z.toFixed(4)));
  const outNorm = R => {
    if (R.err) return { html: `<p class="err">${esc(R.err)}</p>`, text: R.err };
    const o = st.norm, mT = fmt(R.m), sT = fmt(R.s);
    const head = ML.texStr(`X \\sim \\mathrm{N}\\left(${mT},\\ ${sT}^{2}\\right),\\quad Z = \\frac{X - ${mT}}{${sT}}`, true);
    if (R.inv) {
      const up = o.type === 'invUp';
      return {
        html: `<div class="pr-tex">${head}</div>
          <div class="pr-tex">${ML.texStr(`P(Z ${up ? '\\ge' : '\\le'} z) = ${fmt(R.p)} \\;\\Rightarrow\\; z \\approx ${fmt4(R.z)}`, true)}</div>
          <div class="pr-tex">${ML.texStr(`x = ${mT} + z \\times ${sT} \\approx ${fmt4(R.x)}`, true)}</div>
          <p class="muted small pr-desc">${up ? `위에서 ${fmt(+(R.p * 100).toFixed(4))}%가 되는 값` : `아래에서 ${fmt(+(R.p * 100).toFixed(4))}%가 되는 값`}입니다.</p>`,
        text: `X ~ N(${mT}, ${sT}²), ${up ? 'P(X ≥ x)' : 'P(X ≤ x)'} = ${R.p} → x ≈ ${fmt4(R.x)} (z ≈ ${fmt4(R.z)})`
      };
    }
    const xs = (v, z) => (Number.isFinite(v) ? z : null);
    const lhs = o.type === 'between' ? `P(${fmt(R.lo)} \\le X \\le ${fmt(R.hi)})` : o.type === 'le' ? `P(X \\le ${fmt(R.hi)})` : `P(X \\ge ${fmt(R.lo)})`;
    const zl = xs(R.lo, R.zl), zh = xs(R.hi, R.zh);
    const mid = o.type === 'between' ? `P\\left(${zT(R.zl)} \\le Z \\le ${zT(R.zh)}\\right)` : o.type === 'le' ? `P\\left(Z \\le ${zT(R.zh)}\\right)` : `P\\left(Z \\ge ${zT(R.zl)}\\right)`;
    const tbl = [zl, zh].filter(z => z != null).map(z => `<tr><td>${ML.texStr(`P(0 \\le Z \\le ${+Math.abs(z).toFixed(2)})`)}</td><td>${fmt4(Phi(Math.abs(+z.toFixed(2))) - 0.5)}</td></tr>`).join('');
    return {
      html: `<div class="pr-tex">${head}</div>
        <div class="pr-tex">${ML.texStr(`${lhs} = ${mid} \\approx ${fmt4(R.prob)}`, true)}</div>
        ${tbl ? `<table class="analysis pr-kv"><tr><td colspan="2" class="muted">표준정규분포표 값 (z는 소수 둘째 자리까지)</td></tr>${tbl}</table>` : ''}`,
      text: `X ~ N(${mT}, ${sT}²), ${lhs.replace(/\\le/g, '≤').replace(/\\ge/g, '≥')} ≈ ${fmt4(R.prob)}`
    };
  };

  /* ===== 4. 모의실험 ===== */
  const EXP = {
    coin: { name: '동전 던지기: 앞면', p: () => [1, 2], roll: () => Math.random() < 0.5 },
    die: { name: '주사위: 정한 눈', p: () => [1, 6], roll: () => 1 + Math.floor(Math.random() * 6) === Number(st.sim.face) },
    even: { name: '주사위: 짝수 눈', p: () => [1, 2], roll: () => (1 + Math.floor(Math.random() * 6)) % 2 === 0 },
    sum2: { name: '주사위 두 개: 눈의 합', p: () => { const s = Number(st.sim.sum); return [6 - Math.abs(s - 7), 36]; }, roll: () => 2 + Math.floor(Math.random() * 6) + Math.floor(Math.random() * 6) === Number(st.sim.sum) }
  };
  const COLORS = ['#2c4f8f', '#2e7d4a', '#d9822b', '#6f4aa8', '#16808a'];
  const runSim = () => {
    const e = EXP[st.sim.exp], N = Number(st.sim.N);
    let hit = 0, next = 1; const pts = [];
    for (let t = 1; t <= N; t++) {
      if (e.roll()) hit++;
      if (t >= next || t === N) { pts.push([t, hit / t]); next = t < 100 ? t + 1 : Math.ceil(t * 1.01); }
    }
    runs.push({ pts, hit, N }); if (runs.length > COLORS.length) runs.shift();
  };
  const simCalc = () => { const [a, b] = EXP[st.sim.exp].p(), g = gcd(a, b); return { a: a / g, b: b / g, p: a / b }; };
  const drawSim = R => c => {
    const pl = 56, pr = 20, pt = 26, pb = 46, N = Number(st.sim.N);
    const lx = t => Math.log10(t) / Math.log10(N), X = t => pl + lx(t) * (W - pl - pr), Y = y => H - pb - y * (H - pb - pt);
    yAxis(c, Y, 1, 0.25, pl, pr, y => String(y));
    c.fillStyle = '#686c74'; c.font = `12px ${MONO}`; c.textAlign = 'center'; c.textBaseline = 'top';
    for (let t = 1; t <= N; t *= 10) { const px = Math.round(X(t)) + 0.5; c.strokeStyle = '#e9e6dd'; c.beginPath(); c.moveTo(px, pt); c.lineTo(px, H - pb); c.stroke(); c.fillText(t.toLocaleString('en'), px, H - pb + 6); }
    c.strokeStyle = '#c0392b'; c.setLineDash([6, 4]); c.lineWidth = 1.5; c.beginPath(); c.moveTo(pl, Y(R.p)); c.lineTo(W - pr, Y(R.p)); c.stroke(); c.setLineDash([]);
    c.fillStyle = '#c0392b'; c.textAlign = 'right'; c.textBaseline = 'bottom'; c.font = `600 12px ${MONO}`; c.fillText(`수학적 확률 ${R.b === 1 ? R.a : R.a + '/' + R.b}`, W - pr, Y(R.p) - 4);
    runs.forEach((r, i) => {
      c.strokeStyle = COLORS[i]; c.lineWidth = 1.6; c.beginPath();
      r.pts.forEach(([t, y], j) => (j ? c.lineTo(X(t), Y(y)) : c.moveTo(X(t), Y(y)))); c.stroke();
    });
    c.font = `600 12px ${SANS}`; c.fillStyle = '#23262d'; c.textAlign = 'right'; c.textBaseline = 'bottom'; c.fillText('시행 횟수 (로그 눈금)', W - pr, H - 6);
    c.textAlign = 'left'; c.textBaseline = 'top'; c.fillText('상대도수', 12, 6);
    if (!runs.length) note(c, '‘실험하기’를 누르면 결과가 그려집니다');
  };
  const outSim = R => {
    const pT = R.b === 1 ? String(R.a) : `\\frac{${R.a}}{${R.b}}`;
    const rows = runs.map((r, i) => `<tr><td class="l"><span class="pr-sw" style="background:${COLORS[i]}"></span>${i + 1}회째</td><td>${r.hit} / ${r.N}</td><td>${(r.hit / r.N).toFixed(4)}</td><td>${(r.hit / r.N - R.p >= 0 ? '+' : '') + (r.hit / r.N - R.p).toFixed(4)}</td></tr>`).join('');
    return {
      html: `<div class="pr-tex">${ML.texStr(`\\text{수학적 확률} = ${pT} \\approx ${fmt4(R.p)}`, true)}</div>
        ${rows ? `<table class="st-table pr-runs"><thead><tr><th class="l">실험</th><th>일어난 횟수</th><th>상대도수</th><th>차이</th></tr></thead><tbody>${rows}</tbody></table>` : ''}
        <p class="muted small pr-desc">시행 횟수가 많아질수록 상대도수는 수학적 확률에 가까워집니다. 같은 조건으로 여러 번 해 보면 선이 겹쳐 그려집니다 (5번까지).</p>`,
      text: runs.map((r, i) => `${i + 1}회째: ${r.hit}/${r.N} = ${(r.hit / r.N).toFixed(4)}`).join('\n') + `\n수학적 확률 ${R.a}/${R.b}`
    };
  };

  /* ===== 입력 칸 ===== */
  const fld = (f, label, v, attrs = '') => `<label class="fld"><span>${label}</span><input data-f="${f}" value="${esc(v)}" ${attrs}></label>`;
  const sel = (f, label, opts, v) => `<label class="fld"><span>${label}</span><select data-f="${f}" data-re="1">${opts.map(([k, t]) => `<option value="${k}"${String(k) === String(v) ? ' selected' : ''}>${esc(t)}</option>`).join('')}</select></label>`;
  const N_ATTR = 'type="number" inputmode="numeric" step="1"', D_ATTR = 'type="number" step="any" inputmode="decimal"';
  const ctrlHtml = () => {
    const k = st.kind, o = st[k];
    if (k === 'count') return `${sel('op', '종류', Object.entries(OPS).map(([key, v]) => [key, `${v[0]}  ${v[1]}`]), o.op)}
      <div class="st-grid">${fld('n', 'n', o.n, N_ATTR + ' min="0" max="1000"')}${o.op === 'fact' ? '' : fld('r', 'r', o.r, N_ATTR + ' min="0" max="1000"')}</div>
      <p class="muted small pr-desc">${esc(OPS[o.op][2])}</p>`;
    if (k === 'binom') return `<div class="st-grid">${fld('n', '시행 횟수 n', o.n, N_ATTR + ' min="1" max="1000"')}${fld('p', '한 번의 확률 p', o.p, 'inputmode="decimal" spellcheck="false" placeholder="1/6, 0.3, 30%"')}</div>
      ${sel('type', '구할 확률', Object.entries(BT), o.type)}
      <div class="st-grid">${o.type === 'between' ? fld('a', 'a', o.a, N_ATTR + ' min="0"') + fld('b', 'b', o.b, N_ATTR + ' min="0"') : fld('k', 'k', o.k, N_ATTR + ' min="0"')}</div>
      <label class="tb-check"><input type="checkbox" data-f="approx"${o.approx ? ' checked' : ''}> 정규분포 근사도 보기</label>
      <p class="muted small pr-desc">한 번 할 때 확률이 p인 시행을 n번 독립으로 했을 때, 일어난 횟수 X의 분포입니다.</p>`;
    if (k === 'norm') return `<div class="st-grid">${fld('m', '평균 m', o.m, D_ATTR)}${fld('s', '표준편차 σ', o.s, D_ATTR + ' min="0"')}</div>
      ${sel('type', '구할 것', Object.entries(NT), o.type)}
      <div class="st-grid">${o.type === 'inv' || o.type === 'invUp' ? fld('p', '확률 p', o.p, D_ATTR + ' min="0" max="1"') : (o.type !== 'le' ? fld('a', 'a', o.a, D_ATTR) : '') + (o.type !== 'ge' ? fld('b', 'b', o.b, D_ATTR) : '')}</div>
      <p class="muted small pr-desc">Z = (X − m) / σ 로 표준화해 표준정규분포 N(0, 1)에서 계산합니다.</p>`;
    return `${sel('exp', '실험', Object.entries(EXP).map(([key, e]) => [key, e.name]), o.exp)}
      ${o.exp === 'die' ? sel('face', '눈', [1, 2, 3, 4, 5, 6].map(v => [v, v + '의 눈']), o.face) : ''}
      ${o.exp === 'sum2' ? sel('sum', '눈의 합', Array.from({ length: 11 }, (_, i) => [i + 2, String(i + 2)]), o.sum) : ''}
      ${sel('N', '시행 횟수', [100, 1000, 10000, 100000].map(v => [v, v.toLocaleString('en') + '번']), o.N)}
      <div class="st-auto"><button class="btn sm primary" type="button" id="pRun">실험하기</button><button class="btn sm ghost" type="button" id="pReset">지우기</button></div>`;
  };
  const drawKinds = () => {
    $('#pKinds').innerHTML = KINDS.map(([k, t, s]) => `<button type="button" data-kind="${k}" aria-pressed="${k === st.kind}">${t}<span>${s}</span></button>`).join('');
  };
  const drawCtrl = () => {
    $('#pCtrl').innerHTML = ctrlHtml();
    const run = $('#pRun'); if (run) run.onclick = () => { runSim(); render(); };
    const rs = $('#pReset'); if (rs) rs.onclick = () => { runs = []; render(); };
  };

  let lastText = '';
  const render = () => {
    const k = st.kind; let R, out;
    hoverFn = null;
    if (k === 'count') { R = countCalc(); drawFn = drawCount(R); out = outCount(R); }
    else if (k === 'binom') { R = binomCalc(); drawFn = drawBinom(R); hoverFn = hoverBinom(R); out = outBinom(R); }
    else if (k === 'norm') { R = normCalc(); drawFn = drawNorm(R); out = outNorm(R); }
    else { R = simCalc(); drawFn = drawSim(R); out = outSim(R); }
    $('#pOut').innerHTML = out.html; lastText = out.text;
    $('#pTitle').textContent = KINDS.find(x => x[0] === k)[1];
    tip.hidden = true; paint();
    ML.status(R.err ? R.err : `확률 · ${KINDS.find(x => x[0] === k)[1]}`);
    save();
  };

  $('#pKinds').addEventListener('click', e => {
    const b = e.target.closest('[data-kind]'); if (!b || b.dataset.kind === st.kind) return;
    st.kind = b.dataset.kind; drawKinds(); drawCtrl(); render();
  });
  const onField = e => {
    const t = e.target, f = t.dataset.f; if (!f) return;
    const o = st[st.kind];
    o[f] = t.type === 'checkbox' ? t.checked : t.value;
    if (st.kind === 'sim') runs = []; // 조건이 바뀌면 지난 실험은 지움
    if (t.dataset.re) { drawCtrl(); const again = $(`#pCtrl [data-f="${f}"]`); if (again) again.focus(); }
    render();
  };
  $('#pCtrl').addEventListener('input', e => { if (e.target.tagName === 'INPUT' && e.target.type !== 'checkbox') onField(e); });
  $('#pCtrl').addEventListener('change', e => { if (e.target.tagName === 'SELECT' || e.target.type === 'checkbox') onField(e); });

  cv.addEventListener('pointermove', e => {
    if (!hoverFn) return;
    const b = cv.getBoundingClientRect(), mx = e.clientX - b.left, my = e.clientY - b.top, t = hoverFn(mx);
    if (!t) { tip.hidden = true; return; }
    tip.hidden = false; tip.textContent = t;
    tip.style.left = Math.max(4, Math.min(W - tip.offsetWidth - 4, mx + 12)) + 'px'; tip.style.top = Math.max(4, my - 30) + 'px';
  });
  cv.addEventListener('pointerleave', () => { tip.hidden = true; });
  $('#pCopy').onclick = () => (lastText ? ML.copy(lastText, '결과를 복사했습니다') : ML.toast('복사할 결과가 없습니다'));
  $('#pPng').onclick = () => {
    try { const a = document.createElement('a'); a.href = cv.toDataURL('image/png'); a.download = 'mathlab-확률.png'; document.body.appendChild(a); a.click(); a.remove(); ML.toast('PNG 이미지를 저장했습니다'); }
    catch (e) { ML.toast('이미지를 저장하지 못했습니다'); }
  };

  /* ===== 도수분포 ↔ 확률 보기 ===== */
  const freqStart = ML.stats.start;
  const setView = v => {
    wsEl.dataset.view = v;
    $$('[data-view-btn]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.viewBtn === v)));
    ML.store.set('statsView', v);
    if (v === 'prob') { resize(); render(); } else { freqStart(); ML.status('통계 · 도수분포'); }
  };
  $$('[data-view-btn]').forEach(b => b.addEventListener('click', () => setView(b.dataset.viewBtn)));
  ML.stats.start = () => (wsEl.dataset.view === 'prob' ? resize() : freqStart());

  drawKinds(); drawCtrl();
  wsEl.dataset.view = ML.store.get('statsView', 'freq') === 'prob' ? 'prob' : 'freq';
  $$('[data-view-btn]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.viewBtn === wsEl.dataset.view)));
  render();
  ML.prob = { calc: { C, P, Phi, invPhi, parseP } };
})();
