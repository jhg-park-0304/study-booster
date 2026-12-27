# 책 지도 규격 v0

책 한 권을 무엇으로 쪼갰고, 개념마다 얼마나 깊이 공부하며, 어떤 순서로 가고, 어디까지 왔는지를 담는 파일이다. `/map`이 쓰고, `/study`와 `/lesson`과 앱이 읽는다.

- 원본은 `books/<책>/map.json`이다. 항목의 정확한 이름과 제약은 `src/map/schema.ts`가 기준이다.
- `books/<책>/map.md`는 `map.json`에서 만든, 사람이 읽는 문서다. 직접 고치지 않는다.
- 검사와 상태 변경은 `scripts/map.ts`로 한다.

처음에는 지도가 마크다운 표였다. 앱이 개념 목록과 진행 상태를 읽어야 하는데 표는 사람이 조금만 다르게 써도 읽기가 깨지므로, M2를 시작하며 데이터로 옮겼다(2026-12-23). 옮긴 데이터에서 다시 만든 문서가 원래의 `map.md`와 글자 하나까지 같은 것을 확인했다.

## 형식

```json
{
  "version": 0,
  "book": {
    "slug": "ddia",
    "title": "Designing Data-Intensive Applications",
    "author": "Martin Kleppmann",
    "edition": "1판(2017, 12개 챕터). 2판을 갖고 있다면 이 지도를 다시 맞춰야 한다.",
    "basis": "원문 파일 없이 튜터의 지식으로 작성했다."
  },
  "notes": ["깊이와 순서는 초안이다. 세션을 진행하며 고친다."],
  "plan": {
    "note": "세션 하나는 약 2시간을 기준으로 했다.",
    "sessions": [
      { "concepts": ["reliability-faults"] },
      { "concepts": ["load-and-percentiles"], "also": "책 전체 정리" }
    ]
  },
  "parts": [
    {
      "title": "Part I. Foundations of Data Systems",
      "chapters": [
        {
          "number": 1,
          "title": "Reliable, Scalable, and Maintainable Applications",
          "concepts": [
            { "slug": "reliability-faults", "title": "fault와 failure의 구분", "depth": "skim", "why": "책 전체에서 쓰는 용어의 기초", "status": { "state": "done", "date": "2026-12-17" } },
            { "slug": "load-and-percentiles", "title": "부하를 기술하는 방법, p50/p99", "depth": "deep", "why": "지연을 분포로 말하는 기준", "status": { "state": "doing", "stage": 3 } }
          ]
        }
      ]
    }
  ]
}
```

| 항목 | 뜻 |
|---|---|
| `book.slug` | `books/` 아래의 폴더 이름과 같아야 한다 |
| `book.edition` | 지도가 따르는 판본. 수업 생성과 검토가 이것을 기준으로 삼는다 |
| `book.basis` | 지도를 무엇으로 썼는지(튜터의 지식, 학습자가 불러 준 목차, 원문) |
| `book.sources` | PDF 자료로 만든 지도에만 있다. `books/<책>/source/`에 있는 파일의 이름(`file`)과 쪽수(`pages`) |
| `plan.sessions` | 공부하는 순서. 한 번 앉아서 하는 분량씩 묶는다. `also`는 개념이 아닌 할 일 |
| `parts[].title` | 책에 부가 없으면 제목 없는 부 하나를 둔다 |
| `concepts[].depth` | `deep`, `skim`, `skip`, `read`(원문으로 읽는 편이 나은 부분) |
| `concepts[].why` | 이 깊이로 정한 이유. 학습자의 업무와 닿는 지점 한 줄 |
| `concepts[].source` | `book.sources`가 있는 지도에서, 이 개념이 있는 파일과 쪽(`file`, `from`, `to`. 쪽은 1부터). 수업을 이 쪽에서 쓴다 |
| `concepts[].status` | `todo`, `doing`(도달한 단계 `stage` 0~8), `done`(마친 날짜 `date`) |

글은 모두 한 줄이다. 표의 칸에 들어가기 때문이다.

## 규칙

형식 외에 `scripts/map.ts`가 검사하는 것:

- slug는 책 안에서 하나뿐이다.
- 챕터 번호는 오름차순이다.
- `deep`과 `skim`에는 상태가 있고, `skip`과 `read`에는 없다. 건너뛰기로 한 개념을 공부하게 되면 깊이부터 바꾼다.
- 세션 계획은 지도에 있는 `deep`·`skim` 개념만 가리키고, 한 개념은 한 세션에만 들어간다.
- 세션 계획에 없는 `deep`·`skim` 개념은 경고다. 공부하다 추가한 개념은 아직 세션이 없을 수 있다.

## 명령

```
node scripts/map.ts check <책>                       검사하고, map.md가 뒤처졌으면 알린다
node scripts/map.ts render <책>                      검사한 뒤 map.md를 쓴다
node scripts/map.ts next <책>                        세션 계획에서 다음에 공부할 개념
node scripts/map.ts status <책> <slug> todo
node scripts/map.ts status <책> <slug> doing <단계>
node scripts/map.ts status <책> <slug> done [날짜]   날짜를 생략하면 오늘
```

`status`는 바꾼 뒤의 지도 전체를 다시 검사하고, 통과했을 때만 두 파일을 함께 쓴다. `next`는 하던 것(`doing`)이 있으면 그것을 먼저 준다.
