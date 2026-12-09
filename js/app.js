/* 앱 셸: 작업 공간 전환(#graph, #geo, #calc, #editor, #lab), 도움말, 단축키 */
'use strict';
(() => {
  const { $, $$ } = ML;
  const WS = ['graph', 'geo', 'calc', 'editor', 'lab'];
  const NAMES = { graph: '그래프', geo: '도형', calc: '계산', editor: '수식 편집', lab: '실험실' };
  const app = ML.app = { current: null };

  app.go = (ws, fromHash) => {
    if (!WS.includes(ws)) ws = 'graph';
    app.current = ws;
    $$('.tabs [data-ws]').forEach(b => b.setAttribute('aria-selected', String(b.dataset.ws === ws)));
    $$('.ws').forEach(s => s.toggleAttribute('data-active', s.id === 'ws-' + ws));
    if (ws === 'lab') ML.lab.start();
    if (ws === 'geo') ML.geo.start();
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
    if (e.altKey && /^[1-5]$/.test(e.key)) { e.preventDefault(); app.go(WS[+e.key - 1]); }
  });

  $('#helpBtn').onclick = () => ML.modal('MathLab 도움말', `
    <h4>그래프</h4>
    <ul><li>식을 입력하면 바로 그려집니다. Enter: 새 식, ↑↓: 이동, 빈 칸에서 Backspace: 삭제</li>
    <li><code>y = x^2</code>, <code>f(x) = …</code>, <code>x^2 + y^2 = 4</code>(음함수), <code>r = 2 sin(3 theta)</code>(극좌표), <code>(cos(t), sin(t))</code>(매개변수), <code>(1, 2)</code>(점)</li>
    <li>정의되지 않은 문자(a, b…)는 슬라이더로 추가할 수 있고 ▶ 로 움직여 볼 수 있습니다.</li>
    <li>드래그: 이동 · 휠/두 손가락: 확대·축소 · 더블클릭: 확대 · 곡선 클릭: 선택 → 영점·극값·교점 분석</li></ul>
    <h4>도형</h4>
    <ul><li>도구를 고르고 좌표 평면을 누르세요. 점 · 선분(두 점) · 직선(두 점) · 원(중심 → 원 위의 점) · 다각형(꼭짓점을 차례로, 첫 점을 다시 누르거나 [완성])</li>
    <li>있는 점을 누르면 그 점을 그대로 씁니다. 선택·이동 도구로 점을 끌면 연결된 도형이 함께 움직입니다.</li>
    <li>도형을 누르면 길이·넓이·둘레·내각·방정식이 나오고, 삼각형은 종류·무게중심·외접원·내접원 반지름도 보여 줍니다.</li>
    <li>좌표로 점 넣기 <code>(2, 3)</code>, <code>(sqrt(2), pi/2)</code> · 정다각형 넣기 · 격자에 맞춤 · Ctrl+Z 되돌리기 · Delete 지우기</li></ul>
    <h4>계산</h4>
    <ul><li>사칙연산, 함수, 행렬 <code>[1,2;3,4]</code>, 단위 <code>5 km to mile</code>, 복소수 <code>2+3i</code></li>
    <li>기호 미분 <code>derivative("x^2 sin(x)", "x")</code>, 단순화 <code>simplify("…")</code></li>
    <li>수치 계산 <code>integrate("f", a, b)</code>, <code>nsolve("f", x0)</code>, <code>limit("f", a)</code>, <code>sigma("k^2", "k", 1, n)</code></li>
    <li>결과의 버튼으로 복사, LaTeX 복사, 수식 저장, 그래프 보내기</li></ul>
    <h4>수식 편집</h4>
    <ul><li>LaTeX를 입력하면 실시간으로 렌더링됩니다. 팔레트에서 분수·근호·시그마·적분·위/아래첨자 등을 넣을 수 있습니다.</li>
    <li>글자를 선택한 뒤 팔레트를 누르면 선택한 내용이 첫 빈칸에 들어갑니다. Tab: 다음 빈칸, Ctrl+/: 분수, Ctrl+S: 저장</li>
    <li>수식마다 제목·태그·설명·메모를 저장하고 라이브러리에서 검색해 불러올 수 있습니다. 내보내기/가져오기로 백업하세요.</li></ul>
    <h4>저장 위치</h4>
    <p>모든 데이터는 이 브라우저(localStorage)에만 저장됩니다. 다른 기기로 옮기려면 라이브러리 내보내기를 사용하세요.</p>
    <h4>단축키</h4>
    <p>Alt+1~5: 작업 공간 전환 · Esc: 창 닫기</p>`);

  const start = location.hash.slice(1);
  app.go(WS.includes(start) ? start : ML.store.get('ws', 'graph'), true);
})();
