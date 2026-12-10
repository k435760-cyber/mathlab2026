/* 수식 편집 작업 공간: LaTeX 입력, 기호 팔레트, 실시간 렌더, 복사, 라이브러리(저장·불러오기·설명·메모) */
'use strict';
/* 예시 수식 (처음 실행 시 라이브러리에 채움) */
const SAMPLES = [
  { title: '이차방정식의 근의 공식', tex: 'x = \\frac{-b \\pm \\sqrt{b^{2} - 4ac}}{2a}', desc: 'ax² + bx + c = 0 (a ≠ 0)의 두 근', memo: '판별식 D = b² − 4ac 의 부호로 실근의 개수가 정해진다.\nD > 0: 서로 다른 두 실근, D = 0: 중근, D < 0: 허근', tags: ['대수', '방정식'] },
  { title: '오일러 등식', tex: 'e^{i\\pi} + 1 = 0', desc: '오일러 공식 e^{iθ} = cos θ + i sin θ 에 θ = π 를 대입', memo: '0, 1, e, i, π 다섯 상수가 한 식에 모인다.', tags: ['복소수'] },
  { title: '바젤 문제', tex: '\\sum_{n=1}^{\\infty} \\frac{1}{n^{2}} = \\frac{\\pi^{2}}{6}', desc: '자연수 제곱의 역수의 합', memo: '실험실 › 급수 수렴에서 a_n = 1/n^2 으로 부분합이 π²/6 ≈ 1.6449 에 다가가는 모습을 확인할 수 있다.', tags: ['급수', '해석'] },
  { title: '정규분포 확률밀도함수', tex: 'f(x) = \\frac{1}{\\sigma\\sqrt{2\\pi}} \\, e^{-\\frac{(x-\\mu)^{2}}{2\\sigma^{2}}}', desc: '평균 μ, 표준편차 σ 인 정규분포', memo: '그래프 탭에서 m, s 를 슬라이더로 두고\ny = 1/(s sqrt(2 pi)) exp(-(x-m)^2/(2 s^2))', tags: ['통계', '확률'] },
  { title: '테일러 급수', tex: 'f(x) = \\sum_{n=0}^{\\infty} \\frac{f^{(n)}(a)}{n!}(x-a)^{n}', desc: '점 a 근방에서 함수를 다항식으로 근사', memo: '실험실 › 테일러 근사에서 차수를 바꿔 가며 비교.', tags: ['미적분'] }
];

(() => {
  const { $, esc, store, debounce } = ML;
  const ta = $('#eTex'), prevEl = $('#ePrev'), errEl = $('#eErr');
  const f = { title: $('#eTitle'), tags: $('#eTags'), desc: $('#eDesc'), memo: $('#eMemo') };

  /* ---------- 팔레트 ($1, $2 … 는 빈칸, 선택한 글자가 있으면 $1 에 들어감) ---------- */
  const PAL = {
    '구조': [
      ['\\frac{$1}{$2}', '분수'], ['\\dfrac{$1}{$2}', '큰 분수'], ['\\sqrt{$1}', '제곱근'], ['\\sqrt[$1]{$2}', 'n제곱근'],
      ['^{$1}', '위첨자'], ['_{$1}', '아래첨자'], ['_{$1}^{$2}', '위·아래'], ['\\binom{$1}{$2}', '이항계수'],
      ['\\left( $1 \\right)', '괄호'], ['\\left[ $1 \\right]', '대괄호'], ['\\left\\{ $1 \\right\\}', '중괄호'], ['\\left| $1 \\right|', '절댓값'],
      ['\\begin{cases} $1 & $2 \\\\ $3 & $4 \\end{cases}', '경우 나눔'], ['\\text{$1}', '일반 글자'], ['$1 \\\\ $2', '줄바꿈'], ['\\quad', '공백']
    ],
    '미적분': [
      ['\\sum_{$1}^{$2} $3', '시그마'], ['\\sum_{k=1}^{n} $1', 'Σ k=1…n'], ['\\prod_{$1}^{$2} $3', '곱 Π'], ['\\int_{$1}^{$2} $3 \\, dx', '정적분'],
      ['\\int $1 \\, dx', '부정적분'], ['\\iint_{$1} $2 \\, dA', '이중적분'], ['\\oint_{$1} $2', '선적분'], ['\\lim_{$1 \\to $2} $3', '극한'],
      ['\\lim_{n \\to \\infty} $1', 'n→∞ 극한'], ['\\frac{d}{dx} $1', '미분'], ['\\frac{d^{2} $1}{dx^{2}}', '2계 미분'], ['\\frac{\\partial $1}{\\partial $2}', '편미분'],
      ["f'(x)", '도함수'], ['\\nabla', '나블라'], ['\\infty', '무한대'], ['\\Delta $1', '증분']
    ],
    '그리스': 'alpha beta gamma delta epsilon varepsilon zeta eta theta lambda mu nu xi pi rho sigma tau phi varphi chi psi omega Gamma Delta Theta Lambda Xi Pi Sigma Phi Psi Omega'
      .split(' ').map(g => ['\\' + g, g]),
    '연산·관계': [
      ['\\pm', '±'], ['\\mp', '∓'], ['\\times', '곱하기'], ['\\div', '나누기'], ['\\cdot', '점 곱'], ['\\le', '이하'], ['\\ge', '이상'], ['\\ne', '같지 않음'],
      ['\\approx', '근사'], ['\\equiv', '합동'], ['\\propto', '비례'], ['\\sim', '닮음'], ['\\to', '수렴'], ['\\Rightarrow', '이면'], ['\\Leftrightarrow', '동치'], ['\\in', '원소'],
      ['\\notin', '원소 아님'], ['\\subset', '부분집합'], ['\\subseteq', '부분집합⊆'], ['\\cup', '합집합'], ['\\cap', '교집합'], ['\\emptyset', '공집합'], ['\\forall', '모든'], ['\\exists', '존재'],
      ['\\angle', '각'], ['\\perp', '수직'], ['\\parallel', '평행'], ['^{\\circ}', '도(°)'], ['\\therefore', '그러므로'], ['\\because', '왜냐하면'], ['\\cdots', '가운데 점'], ['\\ldots', '아래 점']
    ],
    '장식·행렬': [
      ['\\vec{$1}', '벡터'], ['\\overline{$1}', '윗줄'], ['\\hat{$1}', '햇'], ['\\dot{$1}', '점'], ['\\bar{$1}', '바'], ['\\overrightarrow{$1}', '반직선'],
      ['\\underbrace{$1}_{$2}', '아래 묶음'], ['\\boxed{$1}', '상자'], ['\\begin{pmatrix} $1 & $2 \\\\ $3 & $4 \\end{pmatrix}', '2×2 행렬'],
      ['\\begin{pmatrix} $1 & $2 & $3 \\\\ $4 & $5 & $6 \\\\ $7 & $8 & $9 \\end{pmatrix}', '3×3 행렬'], ['\\begin{vmatrix} $1 & $2 \\\\ $3 & $4 \\end{vmatrix}', '행렬식'],
      ['\\begin{pmatrix} $1 \\\\ $2 \\end{pmatrix}', '열벡터'], ['\\mathbb{R}', '실수'], ['\\mathbb{N}', '자연수'], ['\\mathbb{Z}', '정수'], ['\\mathbb{C}', '복소수']
    ],
    '함수': [
      ['\\sin', 'sin'], ['\\cos', 'cos'], ['\\tan', 'tan'], ['\\ln', 'ln'], ['\\log_{$1}', '로그'], ['e^{$1}', '지수'], ['\\max', 'max'], ['\\min', 'min'],
      ['\\lfloor $1 \\rfloor', '내림'], ['\\lceil $1 \\rceil', '올림'], ['f(x)', 'f(x)'], ['f^{-1}(x)', '역함수'], ['(f \\circ g)(x)', '합성'], ['\\overline{AB}', '선분'], ['\\triangle ABC', '삼각형'], ['n!', '팩토리얼']
    ]
  };
  let palTab = store.get('editor.palTab', '구조');
  if (!PAL[palTab]) palTab = '구조';
  const sample = s => s.replace('\\text{$1}', '\\text{abc}').replace(/\$\d/g, '\\square');
  function renderPalette() {
    $('#pTabs').innerHTML = Object.keys(PAL).map(k => `<button type="button" role="tab" aria-selected="${k === palTab}" data-t="${esc(k)}">${esc(k)}</button>`).join('');
    $('#pGrid').innerHTML = PAL[palTab].map(([t, n], i) => `<button type="button" data-i="${i}" title="${esc(n)}  ${esc(t)}">${ML.texStr(sample(t))}<small>${esc(n)}</small></button>`).join('');
  }
  $('#pTabs').addEventListener('click', e => { const b = e.target.closest('[data-t]'); if (b) { palTab = b.dataset.t; store.set('editor.palTab', palTab); renderPalette(); } });
  $('#pGrid').addEventListener('mousedown', e => e.preventDefault()); // 선택 영역 유지
  $('#pGrid').addEventListener('click', e => { const b = e.target.closest('[data-i]'); if (b) insertSnippet(PAL[palTab][+b.dataset.i][0]); });

  function insertSnippet(snip) {
    const s = ta.selectionStart, e = ta.selectionEnd, sel = ta.value.slice(s, e);
    let out = '', slots = [], i = 0, filled = false;
    const re = /\$(\d)/g; let m, last = 0;
    while ((m = re.exec(snip))) {
      out += snip.slice(last, m.index); last = m.index + 2;
      if (sel && !filled) { out += sel; filled = true; } else slots.push(out.length);
    }
    out += snip.slice(last);
    // 앞에 공백이 필요한 명령어 (\alpha 다음 글자가 붙지 않도록)
    const after = ta.value.slice(e, e + 1);
    if (/^\\[a-zA-Z]+$/.test(snip) && /[a-zA-Z]/.test(after)) out += ' ';
    ta.setRangeText(out, s, e, 'end');
    const caret = slots.length ? s + slots[0] : s + out.length;
    ta.focus(); ta.setSelectionRange(caret, caret);
    onEdit();
  }
  /* Tab: 다음 빈칸({} 또는 [])으로 이동 */
  ta.addEventListener('keydown', e => {
    if (e.key === 'Tab') {
      const v = ta.value, p = ta.selectionEnd;
      let idx;
      if (e.shiftKey) { const a = v.lastIndexOf('{}', p - 2), b = v.lastIndexOf('[]', p - 2); idx = Math.max(a, b); }
      else { const cands = [v.indexOf('{}', p), v.indexOf('[]', p)].filter(x => x >= 0); idx = cands.length ? Math.min(...cands) : -1; }
      if (idx >= 0) { e.preventDefault(); ta.setSelectionRange(idx + 1, idx + 1); }
      else if (!e.shiftKey) { // 다음 닫는 괄호 뒤로
        const c = v.slice(p).search(/[}\]]/);
        if (c >= 0) { e.preventDefault(); ta.setSelectionRange(p + c + 1, p + c + 1); }
      }
    }
    if ((e.ctrlKey || e.metaKey) && e.key === '/') { e.preventDefault(); insertSnippet('\\frac{$1}{$2}'); }
  });

  /* ---------- 실시간 렌더 ---------- */
  let rq = 0;
  function render() {
    const tex = ta.value;
    if (!tex.trim()) { prevEl.innerHTML = '<span class="muted" style="font-size:14px">왼쪽 팔레트나 키보드로 LaTeX를 입력하면 여기에 바로 표시됩니다.</span>'; errEl.textContent = ''; return; }
    try { katex.render(tex, prevEl, { displayMode: true, throwOnError: true, strict: 'ignore' }); errEl.textContent = ''; }
    catch (e) {
      errEl.textContent = String(e.message || e).replace('KaTeX parse error: ', '오류: ');
      try { katex.render(tex, prevEl, { displayMode: true, throwOnError: false, strict: 'ignore' }); } catch (_) { }
    }
  }
  const onEdit = () => { cancelAnimationFrame(rq); rq = requestAnimationFrame(render); markDirty(); };
  ta.addEventListener('input', onEdit);
  Object.values(f).forEach(el => el.addEventListener('input', markDirty));

  /* ---------- 문서 상태 ---------- */
  let lib = loadLib(), cur = null, dirty = false;
  function loadLib() {
    if (!store.has('lib')) { const l = SAMPLES.map(s => ({ ...s, id: ML.uid(), created: Date.now(), updated: Date.now() })); store.set('lib', l); return l; }
    const l = store.get('lib', []); return Array.isArray(l) ? l : [];
  }
  const saveLib = () => { if (!store.set('lib', lib)) ML.toast('브라우저 저장소에 저장하지 못했습니다. 내보내기로 백업하세요'); };
  const saveDraft = debounce(() => store.set('editor.draft', { id: cur, ...read(), dirty }), 300);
  function read() { return { tex: ta.value, title: f.title.value.trim(), desc: f.desc.value, memo: f.memo.value, tags: f.tags.value.split(',').map(s => s.trim()).filter(Boolean) }; }
  function fill(d) { ta.value = d.tex || ''; f.title.value = d.title || ''; f.desc.value = d.desc || ''; f.memo.value = d.memo || ''; f.tags.value = (d.tags || []).join(', '); render(); }
  function markDirty() { dirty = true; stateLine(); saveDraft(); }
  function stateLine() {
    const d = lib.find(x => x.id === cur);
    $('#eState').textContent = !d ? (dirty ? '새 수식 · 저장 안 됨' : '저장되지 않은 새 수식') : `“${d.title}” · ${dirty ? '수정됨 · 저장 안 됨' : '저장됨 ' + when(d.updated)}`;
  }
  const when = t => { const d = new Date(t); const p = n => String(n).padStart(2, '0'); return `${d.getFullYear()}.${p(d.getMonth() + 1)}.${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`; };

  function save() {
    const d = read();
    if (!d.tex.trim()) { ML.toast('빈 수식은 저장할 수 없습니다'); ta.focus(); return; }
    if (!d.title) { d.title = '제목 없는 수식'; f.title.value = d.title; }
    const now = Date.now(), ex = lib.find(x => x.id === cur);
    if (ex) Object.assign(ex, d, { updated: now });
    else { const n = { id: ML.uid(), ...d, created: now, updated: now }; lib.unshift(n); cur = n.id; }
    saveLib(); dirty = false; stateLine(); renderLib(); saveDraft(); ML.toast('라이브러리에 저장했습니다');
  }
  function open(id) {
    const go = () => { const d = lib.find(x => x.id === id); if (!d) return; cur = id; fill(d); dirty = false; stateLine(); renderLib(); saveDraft(); $('#eLib').classList.remove('open'); ML.status('불러옴: ' + d.title); };
    if (dirty && ta.value.trim()) ML.modal('저장하지 않은 변경', '<p>현재 수식의 변경 내용이 저장되지 않았습니다.</p>', [{ label: '취소' }, { label: '버리고 열기', cls: 'danger', onClick: go }, { label: '저장 후 열기', cls: 'primary', onClick: () => { save(); go(); } }]);
    else go();
  }
  function newDoc(d = {}) { cur = null; fill(d); dirty = !!d.tex; stateLine(); renderLib(); saveDraft(); ta.focus(); }

  $('#eNew').onclick = () => {
    if (dirty && ta.value.trim()) ML.modal('새 수식', '<p>현재 수식의 변경 내용이 저장되지 않았습니다.</p>', [{ label: '취소' }, { label: '버리기', cls: 'danger', onClick: () => newDoc() }, { label: '저장', cls: 'primary', onClick: () => { save(); newDoc(); } }]);
    else newDoc();
  };
  $('#eSave').onclick = save;
  $('#eDup').onclick = () => { const d = read(); cur = null; f.title.value = (d.title || '수식') + ' (사본)'; dirty = true; save(); };
  $('#eCopyTex').onclick = () => ta.value.trim() ? ML.copy(ta.value, 'LaTeX를 복사했습니다') : ML.toast('복사할 수식이 없습니다');
  $('#eCopyDisp').onclick = () => ta.value.trim() ? ML.copy(`$$${ta.value}$$`, '$$…$$ 형식으로 복사했습니다') : ML.toast('복사할 수식이 없습니다');
  $('#eCopyMml').onclick = () => {
    if (!ta.value.trim()) return ML.toast('복사할 수식이 없습니다');
    try {
      const h = katex.renderToString(ta.value, { output: 'mathml', displayMode: true, throwOnError: true });
      const m = h.match(/<math[\s\S]*<\/math>/); ML.copy(m ? m[0] : h, 'MathML을 복사했습니다 (Word·한글 붙여넣기용)');
    } catch (e) { ML.toast('수식에 오류가 있어 복사하지 못했습니다'); }
  };
  $('#eToCalc').onclick = () => {
    try { ML.calc.send(ML.texToMath(ta.value)); } catch (e) { ML.toast('계산식으로 바꿀 수 없는 수식입니다: ' + e.message); }
  };
  $('#eLibBtn').onclick = () => $('#eLib').classList.toggle('open');
  $('#eLibClose').onclick = () => $('#eLib').classList.remove('open');
  document.addEventListener('keydown', e => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's' && ML.app && ML.app.current === 'editor') { e.preventDefault(); save(); }
  });

  /* ---------- 라이브러리 ---------- */
  const lList = $('#lList'), lSearch = $('#lSearch');
  function renderLib() {
    const q = lSearch.value.trim().toLowerCase();
    const list = lib.filter(d => !q || [d.title, d.desc, d.memo, d.tex, (d.tags || []).join(' ')].join(' ').toLowerCase().includes(q))
      .sort((a, b) => b.updated - a.updated);
    $('#lCount').textContent = `(${lib.length})`;
    lList.innerHTML = list.length ? list.map(d => `
      <div class="lib-item${d.id === cur ? ' cur' : ''}" data-id="${esc(d.id)}" tabindex="0" role="button" aria-label="${esc(d.title)} 열기">
        <div class="t"><span>${esc(d.title)}</span><time>${when(d.updated).slice(2, 10)}</time></div>
        <div class="f">${ML.texStr(d.tex)}</div>
        ${d.desc ? `<div class="d">${esc(d.desc)}</div>` : ''}
        ${d.tags && d.tags.length ? `<div class="tags">${d.tags.map(t => `<span>${esc(t)}</span>`).join('')}</div>` : ''}
        <button class="btn sm ghost danger x" data-del type="button" aria-label="삭제">삭제</button>
      </div>`).join('')
      : `<div class="empty-state small">${q ? '검색 결과가 없습니다.' : '저장된 수식이 없습니다. 수식을 입력하고 저장을 누르세요.'}</div>`;
  }
  lSearch.addEventListener('input', renderLib);
  lList.addEventListener('click', e => {
    const it = e.target.closest('.lib-item'); if (!it) return;
    const d = lib.find(x => x.id === it.dataset.id);
    if (e.target.closest('[data-del]')) {
      ML.confirm('수식 삭제', `“${d.title}”을(를) 라이브러리에서 삭제합니다.`, '삭제', () => {
        lib = lib.filter(x => x !== d); saveLib(); if (cur === d.id) { cur = null; dirty = true; stateLine(); } renderLib(); ML.toast('삭제했습니다');
      });
    } else open(d.id);
  });
  lList.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.classList.contains('lib-item')) open(e.target.dataset.id); });

  const exportJson = () => JSON.stringify({ app: 'MathLab', version: 1, exported: new Date().toISOString(), formulas: lib }, null, 2);
  $('#lExport').onclick = () => ML.download('mathlab-수식.json', exportJson());
  $('#lCopyJson').onclick = () => ML.copy(exportJson(), '라이브러리 JSON을 복사했습니다');
  $('#lImport').addEventListener('change', async e => {
    const file = e.target.files[0]; e.target.value = ''; if (!file) return;
    try {
      const data = JSON.parse(await file.text());
      const arr = Array.isArray(data) ? data : data.formulas;
      if (!Array.isArray(arr)) throw new Error('형식이 다릅니다');
      let n = 0;
      const cut = (v, n) => String(v ?? '').slice(0, n), time = v => { const t = +v; return t > 0 && t < 8.64e15 ? t : Date.now(); };
      arr.slice(0, 2000).forEach(d => {
        if (!d || typeof d.tex !== 'string') return;
        const clean = { id: cut(d.id, 64) || ML.uid(), tex: cut(d.tex, 5000), title: cut(d.title, 200) || '가져온 수식', desc: cut(d.desc, 2000), memo: cut(d.memo, 5000),
          tags: Array.isArray(d.tags) ? d.tags.slice(0, 20).map(t => cut(t, 40)) : [], created: time(d.created), updated: time(d.updated) };
        const ex = lib.find(x => x.id === clean.id);
        if (ex) { if (clean.updated > ex.updated) Object.assign(ex, clean); } else lib.push(clean);
        n++;
      });
      saveLib(); renderLib(); ML.toast(`${n}개 수식을 가져왔습니다`);
    } catch (err) { ML.modal('가져오기 실패', `<p>JSON 파일을 읽지 못했습니다: ${esc(err.message)}</p>`); }
  });

  /* ---------- 시작 ---------- */
  renderPalette();
  const draft = store.get('editor.draft', null);
  if (draft && (draft.tex || draft.title)) { cur = lib.some(x => x.id === draft.id) ? draft.id : null; fill(draft); dirty = !!draft.dirty; }
  else if (lib[0]) { cur = lib[0].id; fill(lib[0]); }
  else render();
  stateLine(); renderLib();

  ML.editor = {
    newFrom(d) { ML.app.go('editor'); const go = () => newDoc(d); if (dirty && ta.value.trim()) ML.modal('수식 편집기로 보내기', '<p>편집 중인 수식의 변경 내용이 저장되지 않았습니다.</p>', [{ label: '취소' }, { label: '버리기', cls: 'danger', onClick: go }, { label: '저장 후 열기', cls: 'primary', onClick: () => { save(); go(); } }]); else go(); }
  };
})();

/* LaTeX → math.js 식 (간단한 변환: 분수, 근호, 지수, 삼각/로그, 곱셈 기호) */
ML.texToMath = function (tex) {
  let s = tex.trim().replace(/\$\$/g, '').replace(/\\left|\\right|\\,|\\;|\\!|\\quad|\\displaystyle/g, ' ')
    .replace(/\\cdot|\\times/g, '*').replace(/\\div/g, '/').replace(/\\pi/g, 'pi').replace(/\\infty/g, 'Infinity')
    .replace(/\\ln/g, 'log').replace(/\\log_\{?([^}\s]+)\}?\s*\(?([^)\s]+)\)?/g, 'log($2, $1)').replace(/\\(sin|cos|tan|log|exp|sec|csc|cot|arcsin|arccos|arctan|sinh|cosh|tanh)/g, (m, f) => ' ' + f.replace(/^arc/, 'a'))
    .replace(/\\le/g, '<=').replace(/\\ge/g, '>=').replace(/\\theta/g, 'theta').replace(/\\alpha/g, 'alpha').replace(/\\beta/g, 'beta');
  if (/\\(sum|int|lim|prod|begin)/.test(s)) throw new Error('합·적분·극한·행렬은 계산기 함수(sigma, integrate, limit)로 입력하세요');
  // 중괄호 그룹 읽기
  const group = (str, i) => {
    while (str[i] === ' ') i++;
    if (str[i] !== '{') return [str[i] || '', i + 1];
    let d = 0, j = i;
    for (; j < str.length; j++) { if (str[j] === '{') d++; else if (str[j] === '}') { d--; if (!d) break; } }
    return [str.slice(i + 1, j), j + 1];
  };
  const conv = str => {
    let out = '', i = 0;
    while (i < str.length) {
      if (str.startsWith('\\frac', i) || str.startsWith('\\dfrac', i) || str.startsWith('\\tfrac', i)) {
        i = str.indexOf('frac', i) + 4;
        const [a, i1] = group(str, i), [b, i2] = group(str, i1); out += `((${conv(a)})/(${conv(b)}))`; i = i2;
      } else if (str.startsWith('\\sqrt', i)) {
        i += 5; let n = null;
        if (str[i] === '[') { const j = str.indexOf(']', i); n = str.slice(i + 1, j); i = j + 1; }
        const [a, i1] = group(str, i); out += n ? `nthRoot(${conv(a)}, ${conv(n)})` : `sqrt(${conv(a)})`; i = i1;
      } else if (str[i] === '^' || str[i] === '_') {
        const op = str[i]; const [a, i1] = group(str, i + 1);
        out += op === '^' ? `^(${conv(a)})` : ''; i = i1; // 아래첨자는 무시
      } else if (str[i] === '{') { const [a, i1] = group(str, i); out += `(${conv(a)})`; i = i1; }
      else if (str[i] === '\\') { const m = str.slice(i).match(/^\\([a-zA-Z]+)/); out += m ? ' ' + m[1] + ' ' : ''; i += m ? m[0].length : 1; }
      else { out += str[i]; i++; }
    }
    return out;
  };
  const r = conv(s).replace(/\s+/g, ' ').trim();
  math.parse(r); // 검증
  return r;
};

