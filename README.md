<img src="assets/icon.svg" width="64" height="64" alt="">

# study-booster

전공서적을 처음부터 끝까지 읽지 않고도 내 것으로 만들기 위한 튜터 에이전트. Claude Code에서 이 저장소를 열고 아래 명령으로 사용한다.

| 명령 | 역할 |
|---|---|
| `/map <책>` | 책을 개념 지도로 쪼개고 개념별 깊이를 정한다 |
| `/study [개념]` | 개념 하나를 단계적으로 배우고 기록과 복습 카드를 남긴다. 비우면 다음 차례 |
| `/review` | 복습 날짜가 된 카드를 재시험한다 |

방법의 뼈대는 세 가지다.

1. **선별**: 책 전체를 같은 깊이로 읽지 않는다. 개념마다 deep, skim, skip을 정한다.
2. **질문 중심의 단계적 설명**: 설명 전에 예측하고, 단계마다 답하고, 틀리면 논리가 어긋난 지점부터 고친다.
3. **간격 반복**: 배운 개념을 1일, 3일, 7일, 14일… 간격으로 다시 시험한다.

## 수업 화면

수업 파일(JSON)을 받아 그리는 화면이 있다. 만드는 중이며, 지금은 예시 수업 하나를 볼 수 있다.

```
pnpm install
pnpm dev        # http://localhost:4310
```

수업 파일의 형식과 검사는 [docs/lesson-spec.md](docs/lesson-spec.md)에 있다. 수업 파일 하나를 검사하려면 `node scripts/check-lesson.ts <lesson.json> --render`를 쓴다(Chrome 필요). Node 23.6 이상이 필요하다.

## 개인 기록

프로필, 책 지도, 학습 기록, 복습 카드 같은 개인 기록은 이 저장소에 두지 않고 옆의 개인 폴더(`../personal/`)에 둔다. 구조와 튜터 원칙은 [CLAUDE.md](CLAUDE.md), 앞으로의 계획은 [docs/roadmap.md](docs/roadmap.md)에 있다.
