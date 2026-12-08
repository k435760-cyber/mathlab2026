# MathLab — 수학 작업대

그래프 작성, 수식 계산, LaTeX 수식 편집, 수치 실험을 한 화면에서 하는 정적 웹사이트입니다.
빌드 과정 없이 `index.html`을 정적 호스팅(GitHub Pages 등)에 올리거나 로컬 서버로 열면 됩니다.

```bash
python3 -m http.server 8000   # http://localhost:8000
```

## 작업 공간

| 탭 | 기능 |
|---|---|
| **그래프** | `y = f(x)`, `f(x) = …` 함수 정의, `x = g(y)`, 음함수 `x^2 + y^2 = 9`, 극좌표 `r = …`, 매개변수 `(x(t), y(t))`, 점 `(a, b)` · 매개변수 슬라이더(재생 가능) · 드래그/휠/핀치 이동·확대 · 영점·극값·y절편·교점 자동 분석 · 곡선 추적 · PNG 저장 |
| **계산** | math.js 콘솔: 사칙연산, 변수·함수 정의, 행렬, 단위 변환, 복소수, 분수 · 기호 미분 `derivative`, 전개 `expand`, `simplify` · 수치 함수 `integrate`, `nsolve`, `limit`, `sigma`, `prodseq`, `nderivative` · RAD/DEG · 결과 복사, LaTeX 복사, 수식 저장, 그래프로 보내기 |
| **수식 편집** | LaTeX 입력과 실시간 렌더링(KaTeX) · 분수·근호·시그마·적분·극한·위첨자·아래첨자·행렬·그리스 문자 팔레트 · Tab으로 빈칸 이동 · LaTeX / `$$…$$` / MathML 복사 · 수식별 제목·태그·설명·메모 저장 · 라이브러리 검색·불러오기·삭제 · JSON 내보내기/가져오기 |
| **실험실** | 테일러 근사, 수치 적분(리만·중점·사다리꼴·심프슨 비교), 급수 수렴, 뉴턴 방법, 통계 분포(기술통계·히스토그램) |

## 구조

```
index.html        화면 골격
css/style.css     디자인 (흰색 + 단색 파랑, 데스크톱/모바일 레이아웃)
js/core.js        공통 유틸, 저장소, 수치 적분·근 찾기, math.js 확장
js/plot.js        좌표 평면 캔버스 (격자, 이동·확대, 곡선/음함수 그리기)
js/graph.js       그래프 작업 공간
js/calc.js        계산 작업 공간
js/editor.js      수식 편집기와 라이브러리
js/lab.js         실험실
js/app.js         탭 전환, 도움말, 단축키
```

외부 라이브러리: [KaTeX](https://katex.org) 0.16.11, [math.js](https://mathjs.org) 13.2.0 (jsDelivr CDN).
데이터(식 목록, 계산 기록, 수식 라이브러리)는 브라우저 localStorage에 저장됩니다.

## 단축키

- `Alt+1~4` 작업 공간 전환, `Esc` 창 닫기
- 그래프: `Enter` 새 식, `↑/↓` 이동, 빈 칸에서 `Backspace` 삭제
- 계산: `↑/↓` 입력 기록
- 수식 편집: `Tab` 다음 빈칸, `Ctrl+/` 분수, `Ctrl+S` 저장
