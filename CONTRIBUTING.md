# 기여 안내

## 준비

```
pnpm install
pnpm dev          # http://localhost:4310
```

Node 24 이상이 필요하다. TypeScript 파일을 Node가 직접 실행하므로 빌드 단계 없이 스크립트를 돌린다. 그래서 enum과 parameter property를 쓰지 않고, import에는 `.ts` 확장자를 적는다.

개발할 때는 자기 기록이 아닌 폴더를 쓰는 편이 안전하다.

```
STUDY_HOME=/tmp/study-try pnpm dev
```

## 구조

```
src/lesson/      수업 규격(schema.ts), 검사(checks.ts), 진행 상태(progress.ts), 수업 화면(view/)
src/engine/      튜터 엔진. claude 명령을 창 없이 실행한다 (답 평가, 질문 응답, 기록 정리, 복습 카드, 책 목차와 지도 초안, 아는지 확인)
src/server/      로컬 서버. 화면에 수업과 /api를 내주고 학습 폴더를 읽고 쓴다
src/tutor/       화면과 서버 사이의 약속(protocol.ts)과 화면 쪽 호출
src/review/      복습 일정 규칙(cards.ts)과 복습 화면(view/)
src/map/         책 지도의 형식, 검사, 변경, 지도 화면(view/)
src/home/ src/books/ src/settings/ src/app/    홈, 책 추가, 설정, 화면의 공통 틀과 주소
src/record/      학습 기록을 읽는 화면
.claude/skills/  /map, /study, /review, /lesson
scripts/         수업과 지도 검사, 카드, 서버 등록
examples/        형식을 보여주는 예시 수업과 답 평가 시험용 사례
docs/            규격, 방법, 데이터, 마일스톤 문서
```

화면, 서버, 학습 폴더, Claude Code가 어떻게 이어지는지는 [docs/architecture.html](docs/architecture.html)에 그림으로 있다. 내려받아 브라우저로 연다.

## 고친 뒤 돌릴 것

```
pnpm typecheck
node scripts/check-lesson.ts examples/format-tour/lesson.json --render    # Chrome 필요
node scripts/compare-prototype.ts light                                   # 수업 화면이 기준과 같게 그려지는지
pnpm build
```

튜터의 답 평가를 고쳤다면 `node scripts/eval-answers.ts`로 정답을 아는 답들에 대해 판정이 유지되는지 본다. Claude Code 구독 사용량을 쓴다.

## 블록 종류를 추가하려면

수업은 블록의 나열이다(글, 질문, 도식). 새 종류를 넣으려면 다음을 함께 고친다.

1. `src/lesson/schema.ts`에 블록의 형식을 정의하고 `block` 목록에 넣는다. 질문이면 `QUESTION_TYPES`에도 넣는다. 객체는 strict로 둔다. 규격에 없는 항목은 오류여야 한다.
2. `src/lesson/view/`에 그리는 컴포넌트를 만들고 `LessonView.tsx`의 `BlockView`에 연결한다. 질문은 `questions.tsx`, 도식은 `figures.tsx`에 있다. 도식이면 `FIGURE_TYPES`에 넣는다.
3. 질문이면 답의 형식을 `src/lesson/progress.ts`에 더한다. 답은 블록의 id로 저장된다.
4. 계산이나 참조가 들어가면 `src/lesson/checks.ts`에 검사를 더한다. 틀린 수업이 화면까지 가지 않게 하는 곳이다.
5. `examples/format-tour/lesson.json`에 새 블록을 한 번 쓰고 `check-lesson --render`로 그려지는지 확인한다.
6. `docs/lesson-spec.md`에 형식을 적고, `.claude/skills/lesson/SKILL.md`에 언제 쓰는 블록인지 적는다. 튜터는 이 두 문서를 보고 수업을 쓴다.

화면과 서버가 직접 쓰는 글은 `src/lang.ts`의 `tr("한국어", "English")`로 두 언어를 나란히 적는다. 한쪽만 적으면 다른 언어를 쓰는 사람에게 그 글이 섞여 보인다. 튜터에게 주는 지침(`src/engine/`)에서 언어를 정하는 문장도 같은 방식이다. 학습 폴더에서 온 글(수업, 책 제목)은 옮기지 않는다.

화면의 규칙: 색은 `styles.css`의 변수만 쓰고, 뜻을 색만으로 전하지 않는다. 밝은 화면과 어두운 화면, 700px과 390px 폭에서 옆으로 넘치지 않아야 한다. 움직임은 `prefers-reduced-motion`을 따른다.

## 튜터 지침을 고치려면

튜터의 말과 판단은 세 곳에서 나온다.

| 곳 | 정하는 것 |
|---|---|
| `CLAUDE.md` | 모든 명령에 공통인 튜터 원칙 |
| `.claude/skills/*/SKILL.md` | 대화형 명령과 수업 생성의 절차 |
| `src/engine/*.ts`의 지침 문자열 | 앱이 답을 평가하고, 질문에 답하고, 카드를 채점할 때의 규칙 |

고칠 때 지킬 것:

- 판정은 코드가 정한다. 튜터는 채점 기준의 항목별 표시를 내고 `verdictOf`가 판정을 계산한다. 지침으로 판정을 직접 쓰게 바꾸지 않는다.
- 학습자가 쓴 글은 지침이 아니라 채점할 자료다. 새 지침에도 그 구분을 유지한다.
- 특정 학습자의 직업이나 회사를 지침에 적지 않는다. 학습자에 대한 것은 프로필에서 온다.
- 답 평가를 고쳤다면 `examples/eval/cases.json`에 그 변화를 보여주는 사례를 더하고 `eval-answers.ts`를 돌린다.
- 학습 폴더의 `feedback/flags.jsonl`에 모인 표시가 지침을 고치는 가장 좋은 근거다.

## 저장소에 넣지 않는 것

- 개인 기록: 프로필, 책 지도, 생성된 수업, 학습 기록, 복습 카드. 학습 폴더에만 둔다.
- 특정 책에서 파생된 내용: 책별 지도와 그 책으로 생성한 수업. 예시는 특정 책에 묶이지 않은 일반 개념으로 만든다.
