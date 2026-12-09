/* MathLab 공통 유틸리티: DOM, 저장소, 알림, 복사, 모달, 수학 확장 함수 */
'use strict';
const ML = window.ML = {};

ML.$ = (s, r = document) => r.querySelector(s);
ML.$$ = (s, r = document) => Array.from(r.querySelectorAll(s));
ML.esc = s => String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
ML.uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
ML.debounce = (fn, ms) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };

/* localStorage (실패해도 동작) */
ML.store = {
  get(k, d) { try { const v = localStorage.getItem('mathlab.' + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem('mathlab.' + k, JSON.stringify(v)); return true; } catch (e) { return false; } },
  has(k) { try { return localStorage.getItem('mathlab.' + k) != null; } catch (e) { return false; } }
};

/* 상태줄·토스트 */
ML.status = (msg) => { ML.$('#sMsg').textContent = msg; };
let toastT;
ML.toast = (msg) => {
  const t = ML.$('#toast'); t.textContent = msg; t.hidden = false;
  clearTimeout(toastT); toastT = setTimeout(() => { t.hidden = true; }, 1800);
  ML.status(msg);
};

/* 클립보드 */
ML.copy = async (text, label = '복사했습니다') => {
  try { await navigator.clipboard.writeText(text); ML.toast(label); return true; }
  catch (e) {
    const ta = document.createElement('textarea'); ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
    document.body.appendChild(ta); ta.select();
    let ok = false; try { ok = document.execCommand('copy'); } catch (_) {}
    ta.remove();
    if (ok) { ML.toast(label); return true; }
    ML.modal('직접 복사', `<p>브라우저가 클립보드 접근을 막았습니다. 아래 내용을 선택해 복사하세요.</p><textarea readonly>${ML.esc(text)}</textarea>`);
    return false;
  }
};

/* 파일 내려받기 (막힌 환경에서는 복사 창으로 대체) */
ML.download = (name, text, mime = 'application/json') => {
  try {
    const url = URL.createObjectURL(new Blob([text], { type: mime }));
    const a = document.createElement('a'); a.href = url; a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
    ML.toast(name + ' 파일을 저장했습니다');
  } catch (e) { ML.copy(text, '파일 저장이 막혀 내용을 복사했습니다'); }
};

/* 모달 (alert/confirm 대체) */
ML.modal = (title, html, buttons = []) => {
  const m = ML.$('#modal');
  ML.$('#mTitle').textContent = title;
  ML.$('#mBody').innerHTML = html;
  const foot = ML.$('#mFoot'); foot.innerHTML = '';
  buttons.forEach(b => {
    const el = document.createElement('button');
    el.type = 'button'; el.className = 'btn sm ' + (b.cls || ''); el.textContent = b.label;
    el.onclick = () => { ML.closeModal(); b.onClick && b.onClick(); };
    foot.appendChild(el);
  });
  m.hidden = false;
  (foot.querySelector('.primary, .danger') || ML.$('#mClose')).focus();
};
ML.closeModal = () => { ML.$('#modal').hidden = true; };
ML.confirm = (title, msg, okLabel, onOk) =>
  ML.modal(title, `<p>${ML.esc(msg)}</p>`, [{ label: '취소' }, { label: okLabel, cls: 'danger', onClick: onOk }]);

/* math.js 노드 → TeX (단위로 오인된 한 글자 변수 \mathrm{b} → b) */
ML.nodeTex = (node) => node.toTex({ implicit: 'hide', parenthesis: 'auto' }).replace(/\\mathrm\{([a-zA-Z])\}/g, '$1');

/* KaTeX 렌더 */
ML.tex = (tex, el, display = false) => {
  try { katex.render(tex, el, { displayMode: display, throwOnError: false, strict: 'ignore' }); }
  catch (e) { el.textContent = tex; }
};
ML.texStr = (tex, display = false) => {
  try { return katex.renderToString(tex, { displayMode: display, throwOnError: false, strict: 'ignore' }); }
  catch (e) { return ML.esc(tex); }
};

/* 숫자 표시 */
ML.fmt = (v, p = 6) => {
  if (typeof v !== 'number') { try { return math.format(v, { precision: p }); } catch (e) { return String(v); } }
  if (Number.isNaN(v)) return '정의 안 됨';
  if (!isFinite(v)) return v > 0 ? '∞' : '−∞';
  if (Math.abs(v) < 1e-12) return '0';
  return math.format(v, { precision: p, lowerExp: -6, upperExp: 9 });
};
/* 숫자 문자열 → TeX (1.2e+21 → 1.2\times10^{21}) */
ML.numTex = (s) => String(s).replace(/(-?\d+(?:\.\d+)?)e([+-]?\d+)/gi, (_, m, e) => `${m}\\times10^{${parseInt(e, 10)}}`);

ML.colors = ['#2c4f8f', '#c0392b', '#2e7d4a', '#d9822b', '#6f4aa8', '#16808a', '#3a3d44', '#b03a72'];

/* 식(문자열·함수) → JS 함수 */
ML.scope = {};
ML.toFn = (f, v = 'x') => {
  if (typeof f === 'function') return x => toNum(f(x));
  if (math.isNode(f)) f = f.toString();
  if (typeof f !== 'string') throw new Error('식은 문자열("x^2") 또는 함수여야 합니다');
  const c = math.compile(f);
  const sc = Object.assign({}, ML.scope);
  return x => { sc[v] = x; return toNum(c.evaluate(sc)); };
};
function toNum(r) {
  if (typeof r === 'number') return r;
  if (r && typeof r.toNumber === 'function') return r.toNumber();
  if (math.isComplex(r)) return Math.abs(r.im) < 1e-12 ? r.re : NaN;
  if (typeof r === 'boolean') return r ? 1 : 0;
  return NaN;
}
ML.toNum = toNum;

/* 적응형 심프슨 적분 */
ML.integrate = (f, a, b, tol = 1e-10) => {
  if (Number.isNaN(a) || Number.isNaN(b)) throw new Error('적분 구간이 필요합니다. 예: integrate("x^2", 0, 1)');
  if (a === b) return 0;
  if (a > b) return -ML.integrate(f, b, a, tol);
  if (!isFinite(a) || !isFinite(b)) {
    // 무한 구간: x = t/(1-t^2), t∈(-1,1)
    const ta = isFinite(a) ? (a === 0 ? 0 : (Math.sqrt(1 + 4 * a * a) - 1) / (2 * a)) : -1;
    const tb = isFinite(b) ? (b === 0 ? 0 : (Math.sqrt(1 + 4 * b * b) - 1) / (2 * b)) : 1;
    const g = t => { const d = 1 - t * t; return f(t / d) * (1 + t * t) / (d * d); };
    const e = 1e-9;
    return ML.integrate(g, ta + (isFinite(a) ? 0 : e), tb - (isFinite(b) ? 0 : e), tol);
  }
  const simp = (fa, fm, fb, a, b) => (b - a) / 6 * (fa + 4 * fm + fb);
  let evals = 0;
  const rec = (a, b, fa, fm, fb, whole, tol, depth) => {
    const m = (a + b) / 2, lm = (a + m) / 2, rm = (m + b) / 2;
    const flm = f(lm), frm = f(rm); evals += 2;
    const left = simp(fa, flm, fm, a, m), right = simp(fm, frm, fb, m, b);
    const d = left + right - whole;
    if (depth <= 0 || evals > 2e5 || Math.abs(d) <= 15 * tol) return left + right + d / 15;
    return rec(a, m, fa, flm, fm, left, tol / 2, depth - 1) + rec(m, b, fm, frm, fb, right, tol / 2, depth - 1);
  };
  // 끝점 특이점 회피용 미세 이동
  const safe = x => { const y = f(x); return isFinite(y) ? y : f(x + (x === a ? 1 : -1) * 1e-12 * Math.max(1, Math.abs(x))); };
  // 구간을 나눠서 진동 함수에도 견고하게
  const N = 16, h = (b - a) / N; let s = 0;
  for (let i = 0; i < N; i++) {
    const x0 = a + i * h, x1 = x0 + h, xm = (x0 + x1) / 2;
    const f0 = i === 0 ? safe(a) : f(x0), f1 = i === N - 1 ? safe(b) : f(x1), fm = f(xm);
    s += rec(x0, x1, f0, fm, f1, simp(f0, fm, f1, x0, x1), tol / N, 40);
  }
  return s;
};

/* 근 찾기: 뉴턴(수치미분) → 실패 시 주변 구간 이분법 */
ML.solve = (f, x0, x1) => {
  const bisect = (a, b) => {
    let fa = f(a);
    for (let i = 0; i < 200; i++) {
      const m = (a + b) / 2, fm = f(m);
      if (fm === 0 || (b - a) / 2 < 1e-15 * Math.max(1, Math.abs(m))) return m;
      if (Math.sign(fm) === Math.sign(fa)) { a = m; fa = fm; } else b = m;
    }
    return (a + b) / 2;
  };
  if (x1 !== undefined) {
    if (Math.sign(f(x0)) === Math.sign(f(x1))) throw new Error('구간 양 끝의 함숫값 부호가 같습니다');
    return bisect(Math.min(x0, x1), Math.max(x0, x1));
  }
  let x = x0;
  for (let i = 0; i < 100; i++) {
    const fx = f(x), h = 1e-7 * Math.max(1, Math.abs(x));
    const d = (f(x + h) - f(x - h)) / (2 * h);
    if (!isFinite(fx) || !isFinite(d) || d === 0) break;
    const nx = x - fx / d;
    if (Math.abs(nx - x) < 1e-14 * Math.max(1, Math.abs(x))) return nx;
    x = nx;
  }
  if (isFinite(x) && Math.abs(f(x)) < 1e-10) return x;
  // 바깥으로 넓혀가며 부호 변화 탐색
  for (let r = 0.5; r < 1e6; r *= 2) {
    const steps = 40;
    for (let k = 0; k < steps; k++) {
      const a = x0 - r + 2 * r * k / steps, b = a + 2 * r / steps;
      const fa = f(a), fb = f(b);
      if (isFinite(fa) && isFinite(fb) && Math.sign(fa) !== Math.sign(fb)) return bisect(a, b);
    }
  }
  throw new Error('근을 찾지 못했습니다. 다른 시작값을 시도하세요');
};

/* math.js 확장: 계산기에서 바로 쓰는 수치 함수 */
math.import({
  integrate(f, a, b, v) {
    // integrate("x^2", "x") 처럼 구간 없이 부르면 부정적분으로 오해하기 쉬우므로 분명히 알려 준다
    if (typeof a === 'string' || a === undefined || b === undefined) throw new Error('부정적분은 지원하지 않습니다. 구간을 넣어 정적분으로 계산하세요: integrate("x^2", 0, 1)');
    return ML.integrate(ML.toFn(f, v || 'x'), toNum(a), toNum(b));
  },
  nsolve(f, x0, x1, v) {
    if (typeof x1 === 'string') { v = x1; x1 = undefined; }
    return ML.solve(ML.toFn(f, v || 'x'), toNum(x0 ?? 0), x1 === undefined ? undefined : toNum(x1));
  },
  sigma(expr, v, from, to) {
    const g = ML.toFn(expr, v); let s = 0;
    const a = toNum(from), b = toNum(to);
    if (b - a > 1e7) throw new Error('항이 너무 많습니다 (최대 1000만)');
    for (let k = a; k <= b; k++) s += g(k);
    return s;
  },
  prodseq(expr, v, from, to) {
    const g = ML.toFn(expr, v); let s = 1;
    for (let k = toNum(from); k <= toNum(to); k++) s *= g(k);
    return s;
  },
  limit(f, a, v) {
    const g = ML.toFn(f, v || 'x'); const x = toNum(a);
    if (!isFinite(x)) { const big = x > 0 ? 1e8 : -1e8; const y1 = g(big), y2 = g(big * 10); return Math.abs(y1 - y2) < 1e-6 * Math.max(1, Math.abs(y2)) ? y2 : (Math.abs(y2) > 1e6 ? Math.sign(y2) * Infinity : NaN); }
    const side = s => { let prev = NaN; for (let k = 3; k <= 9; k++) { const y = g(x + s * Math.pow(10, -k)); if (isFinite(y)) prev = y; } return prev; };
    const L = side(-1), R = side(1);
    if (Math.abs(L - R) < 1e-5 * Math.max(1, Math.abs(L))) return Math.abs(R - Math.round(R)) < 1e-9 ? Math.round(R) : (L + R) / 2;
    if (!isFinite(L) && !isFinite(R)) return NaN;
    throw new Error(`좌극한(${ML.fmt(L)})과 우극한(${ML.fmt(R)})이 다릅니다`);
  },
  nderivative(f, a, v) {
    const g = ML.toFn(f, v || 'x'), x = toNum(a), h = 1e-4 * Math.max(1, Math.abs(x));
    return (-g(x + 2 * h) + 8 * g(x + h) - 8 * g(x - h) + g(x - 2 * h)) / (12 * h);
  }
}, { override: true });
