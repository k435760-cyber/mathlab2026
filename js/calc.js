/* 계산 작업 공간: math.js 기반 콘솔(기호 미분, 단순화, 행렬, 단위, 복소수, 수치 적분·방정식) */
'use strict';
(() => {
  const { $, esc, store } = ML;
  const scope = ML.scope; // core의 toFn과 공유
  const log = $('#cLog'), inp = $('#cIn'), prev = $('#cPrev');
  let deg = store.get('calc.deg', false), prec = store.get('calc.prec', 14);
  let history = store.get('calc.history', []); // 입력 기록 (변수 복원을 위해 재실행)
  let hIdx = history.length;
  const D = Math.PI / 180;
  const DEG_FNS = {
    sin: x => Math.sin(x * D), cos: x => Math.cos(x * D), tan: x => Math.tan(x * D),
    asin: x => Math.asin(x) / D, acos: x => Math.acos(x) / D, atan: x => Math.atan(x) / D,
    atan2: (y, x) => Math.atan2(y, x) / D, sec: x => 1 / Math.cos(x * D), csc: x => 1 / Math.sin(x * D), cot: x => 1 / Math.tan(x * D)
  };

  const EXAMPLES = ['2^10 / 3', 'sqrt(2) * pi', 'derivative("x^3 sin(x)", "x")', 'integrate("exp(-x^2)", -Infinity, Infinity)', 'nsolve("cos(x) - x", 1)',
    'sigma("1/k^2", "k", 1, 1000)', 'f(x) = x^2 + 3x', 'f(4)', 'det([1,2;3,4])', 'expand("(x+1)^2 - x^2")', '12 km/h to m/s', '(1+2i)*(3-i)'];

  const REF = [
    ['기본', [['sqrt(x)', '제곱근'], ['nthRoot(x, n)', 'n제곱근'], ['abs(x)', '절댓값'], ['exp(x)', 'e^x'], ['log(x)', '자연로그 ln'], ['log(x, b)', '밑이 b인 로그'], ['log10(x)', '상용로그'], ['n!', '팩토리얼'], ['round(x, n)', '반올림'], ['mod(a, b)', '나머지'], ['gcd(a, b)', '최대공약수'], ['lcm(a, b)', '최소공배수']]],
    ['삼각·쌍곡', [['sin(x)', '사인'], ['cos(x)', '코사인'], ['tan(x)', '탄젠트'], ['asin(x)', '아크사인'], ['atan2(y, x)', '편각'], ['sinh(x)', '쌍곡사인']]],
    ['미적분', [['derivative("x^2", "x")', '기호 미분'], ['integrate("x^2", 0, 1)', '정적분(수치)'], ['nsolve("x^3-2", 1)', '방정식 근(시작값)'], ['nsolve("x^2-2", 0, 5)', '방정식 근(구간)'], ['limit("sin(x)/x", 0)', '극한(수치)'], ['sigma("k^2", "k", 1, 10)', '합 Σ'], ['prodseq("k", "k", 1, 5)', '곱 Π'], ['nderivative("x^3", 2)', '점에서의 미분계수']]],
    ['대수', [['simplify("2x + 3x")', '식 단순화'], ['rationalize("1/x + 1/(x+1)")', '유리식 정리'], ['expand("(x+1)^3")', '다항식 전개'], ['polynomialRoot(-2, 0, 1)', '다항식 근: c0 + c1 x + …'], ['fraction(0.75)', '분수']]],
    ['행렬·벡터', [['[1, 2; 3, 4]', '행렬'], ['det(A)', '행렬식'], ['inv(A)', '역행렬'], ['transpose(A)', '전치'], ['lusolve(A, b)', '연립방정식 Ax=b'], ['eigs(A).values', '고윳값'], ['cross(u, v)', '외적'], ['dot(u, v)', '내적']]],
    ['통계·확률', [['mean(1, 2, 3)', '평균'], ['median(…)', '중앙값'], ['std(…)', '표준편차'], ['variance(…)', '분산'], ['combinations(n, k)', '조합 nCk'], ['permutations(n, k)', '순열 nPk'], ['random()', '난수']]],
    ['단위·복소수', [['5 cm to inch', '단위 변환'], ['sqrt(-4)', '복소수'], ['abs(3 + 4i)', '복소수 크기'], ['arg(1 + i)', '편각']]]
  ];
  // expand 보조 함수
  math.import({ expand: e => math.rationalize(typeof e === 'string' ? e : e.toString()) }, { override: true });

  /* ---------- 평가 ---------- */
  function evaluate(src) {
    const node = math.parse(src);
    if (deg) Object.assign(scope, DEG_FNS);
    try {
      const res = node.compile().evaluate(scope);
      if (node.isFunctionAssignmentNode && typeof res === 'function') res.expr = node.expr.toString();
      return { node, res };
    }
    finally { if (deg) for (const k in DEG_FNS) delete scope[k]; }
  }
  const texOpt = { implicit: 'hide', parenthesis: 'auto' };
  // 따옴표 안의 식("x^2 sin(x)")도 수식으로 보여 준다
  function inputTex(node) {
    try {
      const n = node.transform(c => {
        if (c.isConstantNode && typeof c.value === 'string') { try { return new math.ParenthesisNode(math.parse(c.value)); } catch (e) { return new math.SymbolNode(c.value.replace(/[^A-Za-z0-9]/g, '') || 'x'); } }
        return c;
      });
      return ML.nodeTex(n);
    } catch (e) { return ''; }
  }
  function resultView(res, node) {
    if (res && res.entries && Array.isArray(res.entries)) res = res.entries[res.entries.length - 1]; // ResultSet
    if (res === undefined) return { text: '완료', tex: null };
    if (typeof res === 'function') {
      const sig = res.syntax || (node && node.name ? node.name + '(…)' : '함수');
      return { text: `함수 ${sig} 정의됨`, tex: node && node.isFunctionAssignmentNode ? inputTex(node) : null, plain: true };
    }
    if (math.isNode(res)) return { text: res.toString(), tex: ML.nodeTex(res), node: res };
    if (typeof res === 'string') return { text: res, tex: null, plain: true };
    if (typeof res === 'boolean') return { text: res ? '참 (true)' : '거짓 (false)', tex: null, plain: true };
    if (math.isUnit(res) || math.isComplex(res) || math.isFraction(res) || math.isBigNumber(res) || typeof res === 'number' || math.isMatrix(res) || Array.isArray(res)) {
      const text = typeof res === 'number' ? ML.fmt(res, prec) : math.format(res, { precision: prec });
      let tex = null;
      try {
        if (math.isFraction(res)) tex = (res.s < 0 ? '-' : '') + `\\frac{${res.n}}{${res.d}}`;
        else if (typeof res === 'number' && !isFinite(res)) tex = res > 0 ? '\\infty' : (res < 0 ? '-\\infty' : '\\text{NaN}');
        else tex = ML.numTex(math.parse(text.replace(/−/g, '-')).toTex(texOpt));
      } catch (e) { tex = null; }
      return { text, tex };
    }
    if (typeof res === 'object') { try { return { text: math.format(res, { precision: prec }), tex: null, plain: true }; } catch (e) { } }
    return { text: String(res), tex: null, plain: true };
  }
  function humanErr(e) {
    const m = String(e && e.message || e);
    const map = [[/Undefined symbol (\S+)/, '정의되지 않은 기호: $1'], [/Undefined function (\S+)/, '정의되지 않은 함수: $1'], [/Unexpected end of expression/, '식이 끝나지 않았습니다'],
      [/Parenthesis \) expected/, '닫는 괄호 ")"가 필요합니다'], [/Dimension mismatch/, '행렬/벡터 크기가 맞지 않습니다'], [/Units do not match/, '단위가 호환되지 않습니다'], [/Unexpected type of argument/, '인수의 형식이 맞지 않습니다'], [/Too many arguments/, '인수가 너무 많습니다'], [/Too few arguments/, '인수가 부족합니다']];
    for (const [r, t] of map) if (r.test(m)) return m.replace(r, t).replace(/\(char.*$/, '').trim();
    return m;
  }

  /* ---------- 기록 렌더 ---------- */
  function addEntry(src, quiet) {
    let view, node, err;
    try { const r = evaluate(src); node = r.node; view = resultView(r.res, node); }
    catch (e) { err = humanErr(e); try { node = math.parse(src); } catch (_) { } }
    if (quiet) return !err;
    log.querySelector('.empty-state')?.remove();
    const el = document.createElement('div'); el.className = 'entry';
    const itex = node ? inputTex(node) : '';
    el.innerHTML = `<div class="in">${esc(src)}</div><div class="in-tex"></div><div class="out${err ? ' err' : ''}"></div>
      <div class="acts">
        <button class="btn sm ghost" data-a="reuse" type="button" title="입력란으로">↩ 다시</button>
        ${err ? '' : `<button class="btn sm ghost" data-a="copy" type="button">결과 복사</button>
        <button class="btn sm ghost" data-a="tex" type="button">LaTeX</button>
        <button class="btn sm ghost" data-a="save" type="button">수식 저장</button>
        ${graphable(node, view) ? '<button class="btn sm ghost" data-a="graph" type="button">그래프로</button>' : ''}`}
      </div>`;
    if (itex) ML.tex(itex, el.querySelector('.in-tex')); else el.querySelector('.in-tex').remove();
    const out = el.querySelector('.out');
    if (err) out.textContent = '오류: ' + err;
    else if (view.tex && !view.plain) { ML.tex('=\\ ' + view.tex, out); out.title = view.text; }
    else { out.innerHTML = `<span class="plain">${view.tex ? '' : '= '}${esc(view.text)}</span>`; if (view.tex) { const t = document.createElement('div'); ML.tex(view.tex, t); out.appendChild(t); } }
    el._data = { src, view, itex };
    log.appendChild(el); log.scrollTop = log.scrollHeight;
    renderVars();
    return !err;
  }
  function graphable(node, view) {
    if (view && view.node) { try { const s = new Set(); view.node.traverse(n => n.isSymbolNode && s.add(n.name)); if (s.has('x')) return true; } catch (e) { } }
    return !!(node && node.isFunctionAssignmentNode && node.params.length === 1);
  }
  log.addEventListener('click', e => {
    const b = e.target.closest('[data-a]'); if (b) {
      const d = b.closest('.entry')._data;
      if (b.dataset.a === 'reuse') { inp.value = d.src; inp.focus(); livePreview(); }
      if (b.dataset.a === 'copy') ML.copy(d.view.text, '결과를 복사했습니다');
      if (b.dataset.a === 'tex') ML.copy(d.view.tex ? (d.itex ? d.itex + ' = ' + d.view.tex : d.view.tex) : d.itex, 'LaTeX를 복사했습니다');
      if (b.dataset.a === 'save') ML.editor.newFrom({ tex: d.view.tex && !d.view.plain ? `${d.itex} = ${d.view.tex}` : d.itex, title: d.src.slice(0, 40), memo: `계산기 입력: ${d.src}\n결과: ${d.view.text}` });
      if (b.dataset.a === 'graph') {
        const n = math.parse(d.src);
        ML.graph.addExpr(n.isFunctionAssignmentNode ? d.src : 'y = ' + d.view.text);
        ML.app.go('graph'); ML.toast('그래프에 추가했습니다');
      }
      return;
    }
    const ex = e.target.closest('[data-ex]'); if (ex) { inp.value = ex.dataset.ex; submit(); }
  });
  function emptyState() {
    log.innerHTML = `<div class="empty-state"><h3>계산 콘솔</h3>
      <p>식을 입력하고 Enter를 누르면 결과가 수식으로 표시됩니다. 변수(<code>a = 3</code>)와 함수(<code>f(x) = x^2</code>)를 정의할 수 있고, ↑ ↓ 키로 이전 입력을 불러옵니다.</p>
      <div class="ex">${EXAMPLES.map(x => `<button type="button" data-ex="${esc(x)}">${esc(x)}</button>`).join('')}</div></div>`;
  }

  /* ---------- 변수 패널 ---------- */
  function renderVars() {
    const keys = Object.keys(scope).filter(k => !(k in DEG_FNS && deg));
    const box = $('#cVars');
    if (!keys.length) { box.className = 'vars muted'; box.textContent = '정의된 변수가 없습니다.'; return; }
    box.className = 'vars';
    box.innerHTML = `<table><tbody>${keys.map(k => {
      const v = scope[k]; let s;
      if (typeof v === 'function') s = v.syntax ? v.syntax + ' = ' + (v.expr || '') : '함수';
      else { try { s = math.format(v, { precision: 8 }); } catch (e) { s = String(v); } }
      return `<tr><td><button class="btn ghost sm" data-ins="${esc(k)}" type="button" style="height:auto;padding:0">${esc(k)}</button></td><td>${esc(s.length > 80 ? s.slice(0, 80) + '…' : s)}</td></tr>`;
    }).join('')}</tbody></table>`;
  }
  $('#cVars').addEventListener('click', e => { const b = e.target.closest('[data-ins]'); if (b) insert(b.dataset.ins); });
  $('#cVarClear').onclick = () => ML.confirm('변수 초기화', '정의한 변수와 함수를 모두 지웁니다.', '초기화', () => {
    for (const k in scope) delete scope[k]; history = []; store.set('calc.history', history); renderVars(); ML.toast('변수를 초기화했습니다');
  });

  /* ---------- 입력 ---------- */
  function insert(t) {
    const s = inp.selectionStart ?? inp.value.length, e = inp.selectionEnd ?? s;
    let text = t, caret = null;
    const m = t.match(/\((.*)\)$/); // 함수 템플릿은 괄호 안 선택
    inp.value = inp.value.slice(0, s) + text + inp.value.slice(e);
    if (t.endsWith('(')) caret = s + t.length;
    else if (m && /^[a-zA-Z]/.test(t)) caret = null;
    inp.focus();
    if (caret !== null) inp.setSelectionRange(caret, caret);
    else if (m && /^[a-zA-Z]/.test(t)) { const a = s + t.indexOf('(') + 1; inp.setSelectionRange(a, s + t.length - 1); }
    else inp.setSelectionRange(s + text.length, s + text.length);
    livePreview();
  }
  function livePreview() {
    const v = inp.value.trim();
    if (!v) { prev.innerHTML = ''; return; }
    try { ML.tex(inputTex(math.parse(v)), prev); } catch (e) { prev.innerHTML = '<span class="small">…</span>'; }
  }
  inp.addEventListener('input', livePreview);
  inp.addEventListener('keydown', e => {
    if (e.key === 'ArrowUp' && history.length) { e.preventDefault(); hIdx = Math.max(0, hIdx - 1); inp.value = history[hIdx] || ''; livePreview(); }
    if (e.key === 'ArrowDown' && history.length) { e.preventDefault(); hIdx = Math.min(history.length, hIdx + 1); inp.value = history[hIdx] || ''; livePreview(); }
  });
  function submit() {
    const src = inp.value.trim(); if (!src) return;
    const ok = addEntry(src);
    if (ok) { history.push(src); if (history.length > 200) history = history.slice(-200); store.set('calc.history', history); }
    hIdx = history.length; inp.value = ''; prev.innerHTML = '';
    ML.status(ok ? '계산 완료' : '오류가 있습니다');
  }
  $('#cForm').addEventListener('submit', e => { e.preventDefault(); submit(); });

  const KEYS = ['(', ')', '^', '*', '/', 'sqrt(', 'pi', 'e', 'x', '=', ',', '[', ']', ';', '!', 'i', 'sin(', 'cos(', 'tan(', 'log(', 'abs(', 'deg', ' to '];
  $('#cKeys').innerHTML = KEYS.map(k => `<button type="button" data-k="${esc(k)}">${esc(k.trim().replace('*', '×').replace('/', '÷').replace('sqrt(', '√(').replace('pi', 'π'))}</button>`).join('');
  $('#cKeys').addEventListener('click', e => { const b = e.target.closest('[data-k]'); if (b) insert(b.dataset.k); });
  $('#cKeys').addEventListener('mousedown', e => e.preventDefault()); // 입력란 포커스 유지

  $('#cRef').innerHTML = REF.map(([g, list]) => `<div class="grp">${esc(g)}</div>` + list.map(([c, d]) => `<button type="button" data-ins="${esc(c)}"><code>${esc(c)}</code><span>${esc(d)}</span></button>`).join('')).join('');
  $('#cRef').addEventListener('click', e => { const b = e.target.closest('[data-ins]'); if (b) insert(b.dataset.ins.replace('…', '')); });

  /* 각도·정밀도 */
  const angBtns = document.querySelectorAll('[data-ang]');
  const setAng = d => { deg = d; angBtns.forEach(b => b.setAttribute('aria-pressed', String((b.dataset.ang === 'deg') === d))); store.set('calc.deg', d); ML.status(d ? '각도 단위: 도(DEG)' : '각도 단위: 라디안(RAD)'); };
  angBtns.forEach(b => b.onclick = () => setAng(b.dataset.ang === 'deg'));
  setAng(deg);
  $('#cPrec').value = String(prec);
  $('#cPrec').onchange = e => { prec = +e.target.value; store.set('calc.prec', prec); };
  $('#cClear').onclick = () => { emptyState(); ML.status('기록을 지웠습니다 (변수는 유지)'); };

  // 이전 세션 변수 복원
  history.forEach(h => { try { if (/=/.test(h) && !/==/.test(h)) addEntry(h, true); } catch (e) { } });
  emptyState(); renderVars();

  ML.calc = { send(expr) { inp.value = expr; livePreview(); ML.app.go('calc'); setTimeout(() => inp.focus(), 50); } };
})();
