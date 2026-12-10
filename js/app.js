/* 앱 셸: 작업 공간 전환(#graph, #geo, #stats, #calc, #editor, #lab), 도움말, 단축키 */
'use strict';
(() => {
  const { $, $$ } = ML;
  const WS = ['graph', 'geo', 'stats', 'calc', 'editor', 'lab'];
  const NAMES = { graph: '그래프', geo: '도형', stats: '통계', calc: '계산', editor: '수식 편집', lab: '실험실' };
  const app = ML.app = { current: null };

  app.go = (ws, fromHash) => {
    if (!WS.includes(ws)) ws = 'graph';
    app.current = ws;
    $$('.tabs [data-ws]').forEach(b => b.setAttribute('aria-selected', String(b.dataset.ws === ws)));
    $$('.ws').forEach(s => s.toggleAttribute('data-active', s.id === 'ws-' + ws));
    if (ws === 'lab') ML.lab.start();
    if (ws === 'geo') ML.geo.start();
    if (ws === 'stats') ML.stats.start();
    if (!fromHash && location.hash !== '#' + ws) { try { history.replaceState(null, '', '#' + ws); } catch (e) { } }
    ML.store.set('ws', ws);
    ML.status(NAMES[ws]);
  };
  $$('.tabs [data-ws]').forEach(b => b.addEventListener('click', () => app.go(b.dataset.ws)));
  $('.tabs').addEventListener('keydown', e => {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
    const i = WS.indexOf(app.current), n = WS[(i + (e.key === 'ArrowRight' ? 1 : WS.length - 1)) % WS.length];
    app.go(n); $(`.tabs [data-ws="${n}"]`).focus();
  });
  window.addEventListener('hashchange', () => app.go(location.hash.slice(1), true));

  /* 모달 닫기 */
  $('#mClose').onclick = ML.closeModal;
  $('#modal').addEventListener('click', e => { if (e.target.id === 'modal') ML.closeModal(); });
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape') { ML.closeModal(); $('#eLib').classList.remove('open'); }
    if (e.altKey && /^[1-6]$/.test(e.key)) { e.preventDefault(); app.go(WS[+e.key - 1]); }
  });

  $('#helpBtn').onclick = () => ML.modal('도움말', `
    <h4>그래프</h4>
    <ul><li>왼쪽 칸에 식을 쓰면 바로 그려집니다. Enter로 새 줄, ↑↓로 줄 이동, 빈 줄에서 Backspace로 지웁니다.</li>
    <li>쓸 수 있는 꼴: <code>y = x^2</code>, <code>f(x) = …</code>, <code>x^2 + y^2 = 4</code>, <code>r = 2 sin(3 theta)</code>, <code>(cos(t), sin(t))</code>, <code>(1, 2)</code></li>
    <li>식에 a, b 같은 문자를 쓰면 슬라이더가 생깁니다. ▶를 누르면 값이 움직입니다.</li>
    <li>끌어서 이동, 휠이나 두 손가락으로 확대/축소. 곡선을 누르면 영점, 극값, 교점을 계산합니다.</li></ul>
    <h4>도형</h4>
    <ul><li>도구를 고른 뒤 평면을 누릅니다. 선분과 직선은 두 점, 원은 중심 다음 원 위의 점, 다각형은 꼭짓점을 차례로 누르고 첫 점을 다시 누르면 닫힙니다.</li>
    <li>이미 있는 점을 누르면 그 점을 그대로 씁니다. 점을 끌면 이어진 도형도 따라 움직입니다.</li>
    <li>도형을 누르면 길이, 넓이, 둘레, 내각, 방정식이 나옵니다. 삼각형은 무게중심과 외접원/내접원 반지름도 나옵니다.</li>
    <li>Ctrl+Z 되돌리기, Delete 지우기.</li></ul>
    <h4>통계</h4>
    <ul><li>변량을 쉼표나 띄어쓰기로 넣으면 도수분포표, 히스토그램, 도수분포다각형이 바로 만들어집니다. 이미 정리된 표가 있으면 '도수 입력'에서 계급별 도수를 넣으세요.</li>
    <li>첫 계급의 시작값과 계급의 크기를 바꿀 수 있고, '계급 자동으로'는 계급이 5~10개쯤 되게 정합니다. 계급은 'a 이상 b 미만'입니다.</li>
    <li>도수분포다각형은 히스토그램 막대 윗변의 가운데를 잇고, 양 끝에 도수가 0인 계급을 하나씩 더해 가로축까지 닿게 그립니다.</li>
    <li>왼쪽 위 '확률'로 바꾸면 경우의 수(순열·조합·중복순열·중복조합·계승), 이항분포, 정규분포, 모의실험을 계산합니다. 확률은 0.3, 30%, 1/6 어느 꼴로 넣어도 되고, 분수로 딱 떨어지면 분수로도 보여 줍니다.</li>
    <li>정규분포는 Z = (X − m)/σ 로 표준화한 식과 표준정규분포표 값을 함께 보여 주고, 확률로 값을 거꾸로 찾을 수도 있습니다(예: 위에서 10%).</li>
    <li>세로축을 상대도수로 바꿀 수 있습니다. '표 복사'로 붙인 표는 엑셀·한글에서 칸이 나뉩니다.</li></ul>
    <h4>계산</h4>
    <ul><li>math.js 문법을 씁니다. 행렬 <code>[1,2;3,4]</code>, 단위 <code>5 km to mile</code>, 복소수 <code>2+3i</code></li>
    <li><code>derivative("x^2 sin(x)", "x")</code>, <code>simplify("…")</code>, <code>integrate("f", a, b)</code>, <code>nsolve("f", x0)</code>, <code>limit("f", a)</code>, <code>sigma("k^2", "k", 1, n)</code></li>
    <li>결과 옆 버튼으로 복사하거나 그래프에 보낼 수 있습니다.</li></ul>
    <h4>수식 편집</h4>
    <ul><li>LaTeX를 쓰면 아래에 바로 보입니다. 왼쪽 팔레트로 분수, 근호, 적분 같은 틀을 넣을 수 있고 Tab으로 다음 빈칸에 갑니다.</li>
    <li>Ctrl+/ 분수, Ctrl+S 저장. 저장한 수식은 라이브러리에서 찾을 수 있습니다.</li></ul>
    <h4>저장</h4>
    <p>모든 내용은 이 브라우저에만 저장됩니다. 다른 기기로 옮길 때는 라이브러리에서 내보내기를 쓰세요.</p>
    <h4>단축키</h4>
    <p>Alt+1~6 작업 공간 전환, Esc 창 닫기</p>`);

  const start = location.hash.slice(1);
  app.go(WS.includes(start) ? start : ML.store.get('ws', 'graph'), true);
})();
