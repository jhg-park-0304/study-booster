<img src="assets/icon.svg" width="64" height="64" alt="">

# study-booster

[English](README.en.md)

전공서적을 처음부터 끝까지 읽지 않고도 내 것으로 만들기 위한 학습 앱이다. 이 컴퓨터에 설치해 둔 Claude Code를 튜터로 쓰고, 채팅 대신 학습 화면(단계, 도식, 질문, 복습)을 보여준다.

[![소개 영상 (57초): 왜 만들었고, 어떻게 풀고, 어떤 기능이 있는지](docs/media/poster-ko.jpg)](docs/media/study-booster-ko.mp4)

소개 영상(57초, 소리 있음). 그림을 누르면 재생 화면이 열린다. 왜 만들었는지, 그 문제를 어떻게 푸는지, 어떤 기능이 있는지를 차례로 보여준다. 영상 속 화면은 앱의 어두운 화면을 영상용으로 다시 그린 것이고 수업 내용은 예시다.

방법의 뼈대는 세 가지다. 왜 이렇게 설계했는지는 [docs/learning-method.md](docs/learning-method.md)에 있다.

1. **선별**: 책 전체를 같은 깊이로 읽지 않는다. 개념마다 깊게, 가볍게, 건너뜀을 정한다.
2. **질문 중심의 8단계 수업**: 설명 전에 예측하고, 단계마다 답하고, 틀리면 논리가 어긋난 지점부터 고친다.
3. **간격 반복**: 배운 개념을 1일, 3일, 7일, 14일… 간격으로 다시 시험한다.

기술 서적을 읽는 현업 엔지니어를 먼저 염두에 두고 만들었다. 프로필에 학생이나 이직 준비라고 적으면 예시와 질문의 형태가 달라진다.

## 필요한 것

- macOS, Chrome
- Node 24 이상, pnpm
- [Claude Code](https://code.claude.com/docs)가 설치되어 있고 본인 계정으로 로그인되어 있을 것 (`claude` 명령)

앱은 로그인을 다루지 않고 자격 증명을 갖지 않는다. 튜터가 필요할 때마다 `claude` 명령을 창 없이 실행할 뿐이다. Claude Code가 없거나 로그아웃 상태면 앱이 무엇을 해야 하는지 알려주고, 튜터 없이도 열린다(서술형 답과 복습은 스스로 채점한다).

## 설치

두 가지 길이 있고 결과는 같다. 설치가 끝나면 서버가 `http://localhost:4300`에서 돌고, 로그인할 때마다 다시 켜진다.

### Claude에게 맡기기

터미널에서 `claude`를 실행하고 아래를 붙여 넣는다.

```
https://github.com/jhg-park-0304/study-booster 를 ~/study-booster/app 에 받아서 설치해 줘.
받은 다음 그 안의 docs/setup.md 를 읽고 순서대로 따라 줘.
```

Claude는 [docs/setup.md](docs/setup.md)의 순서대로 필요한 것을 확인하고, 패키지를 설치하고, 화면을 빌드하고, 서버를 로그인 항목으로 등록한 뒤 Chrome으로 앱을 연다. 관리자 암호는 묻지 않는다. Node나 pnpm이 없으면 설치하기 전에 먼저 묻는다.

끝나면 직접 할 일이 두 가지 남는다.

1. Chrome 주소창 끝의 설치 버튼을 누른다(또는 메뉴 → 전송, 저장, 공유 → 페이지를 앱으로 설치). 독립된 창과 아이콘이 생긴다.
2. 앱이 처음 묻는 프로필 질문에 답한다.

### 직접 하기

```
git clone https://github.com/jhg-park-0304/study-booster ~/study-booster/app
cd ~/study-booster/app
node scripts/setup.mjs
```

`setup.mjs`는 필요한 것(Node, pnpm, Claude Code, Chrome)을 확인하고, 빠진 것이 있으면 아무것도 바꾸지 않고 무엇을 해야 하는지 말한다. 다 있으면 패키지 설치, 빌드, 로그인 항목 등록까지 한다. 여러 번 실행해도 된다.

저장소를 `study-booster/app`에 받는 이유는 기록이 저장소 옆의 `personal/` 폴더에 쌓이기 때문이다. 이렇게 받으면 `~/study-booster/` 안에 앱(`app/`)과 기록(`personal/`)이 나란히 놓인다. 다른 파일이 있는 폴더에 바로 받으면 `setup.mjs`가 멈추고 알려준다.

| 명령 | 하는 일 |
|---|---|
| `node scripts/setup.mjs` | 확인, 패키지 설치, 빌드, 로그인 항목 등록. 업데이트할 때도 `git pull` 뒤에 다시 실행한다 |
| `node scripts/setup.mjs --check` | 필요한 것이 있는지만 본다. 아무것도 바꾸지 않는다 |
| `node scripts/setup.mjs --no-service` | 로그인 항목 없이 설치와 빌드만 한다. 쓸 때마다 `pnpm start`로 켠다 |
| `node scripts/setup.mjs --home <경로>` | 기록을 `../personal` 말고 다른 폴더에 둔다 |
| `pnpm app:status` | 서버가 등록되어 있고 켜져 있는지 본다 |
| `pnpm app:uninstall` | 등록을 풀고 서버를 끈다 |
| `pnpm dev` | 개발용. `http://localhost:4310` |

### 로그인하면 서버가 켜지는 방식

macOS의 launchd를 쓴다. 설치할 때 `~/Library/LaunchAgents/dev.study-booster.server.plist` 파일 하나를 만들고, macOS가 로그인할 때 이 파일을 읽어 서버를 실행한다. 시스템 전체에 설치하는 것은 없고 서버는 본인 계정으로 돈다.

- **실행하는 것**: `node src/server/main.ts`. 포트(4300)와 학습 폴더의 경로가 파일에 적혀 있다.
- **다시 켜지는 때**: 로그인할 때, 그리고 오류로 꺼졌을 때. 직접 끈 경우에는 다시 켜지 않는다.
- **로그**: `~/Library/Logs/study-booster.log`. 앱이 열리지 않으면 여기를 먼저 본다.
- **끄기**: `pnpm app:uninstall`. 시스템 설정 → 일반 → 로그인 항목 및 확장 프로그램에서도 끌 수 있다.
- **저장소를 옮겼다면**: 파일에 옛 경로가 적혀 있으므로 새 위치에서 `node scripts/setup.mjs`를 다시 실행한다.

서버는 이 컴퓨터에서 온 요청에만 답한다. 다른 기기에서는 접속할 수 없다.

## 첫 개념까지

1. **언어와 프로필**: 처음 열면 언어(한국어, English)를 고르고 하는 일, 목표, 배경, 쓸 수 있는 시간을 적는다. 언어는 화면과 튜터의 말에 함께 적용된다. 한국어에서는 설명은 한국어로, 기술 용어는 영어 그대로 쓴다. 프로필은 튜터가 예시와 깊이를 정할 때 읽는다. 둘 다 설정에서 언제든 고친다.
2. **책 추가**: 책 이름을 넣으면 튜터가 그 책을 얼마나 아는지 말하고 목차를 제시한다. 가진 책과 대조해 고친다. 튜터가 모르는 책이면 목차를 직접 넣는다. 강의 슬라이드나 강의 노트는 "PDF 자료"로 올리면 튜터가 그 자료를 읽고 지도와 수업을 만든다(글자를 선택할 수 있는 PDF만).
3. **개념 지도**: 튜터가 개념마다 깊이와 공부 순서의 초안을 만든다. 지도 화면에서 깊이와 순서를 바꾼다. 이미 아는 개념이면 질문 두세 개로 확인한 뒤 깊이를 낮출 수 있다.
4. **수업**: 수업은 튜터가 쓰고 검사한다. 책을 추가하면 공부 순서의 앞쪽 개념부터 뒤에서 하나씩 이어서 써서 책 전체를 만든다. 그래서 첫 수업을 하는 동안 나머지가 준비된다. 수업 하나에 10~20분이 걸리고 Claude 사용량을 꽤 쓴다. 구독의 사용량 한도에 닿으면 멈췄다가 몇 시간 뒤 이어서 쓴다. 덜 만들고 싶으면 설정의 "수업 미리 만들기"에서 바꾼다(만들지 않음, 다음 1·3·5개, 책 전체). 수업은 Claude Code의 최신 Opus로 쓴다(`STUDY_LESSON_MODEL`로 바꾼다). 지도 화면의 "수업 만들기"로 원하는 개념을 바로 만들 수도 있다.
5. **수업**: 한 화면에 한 걸음씩 답하며 나아간다. 서술형 답은 튜터가 읽고, 틀리면 정답 대신 어긋난 지점을 묻는다. 닫았다 열면 멈춘 곳에서 이어진다.
6. **복습**: 수업을 마치면 복습 카드가 생기고, 날짜가 된 카드는 홈의 첫 줄에 나온다. 응용 카드는 같은 원리를 매번 다른 상황으로 낸다.

수업은 책의 원문이 아니라 튜터의 지식으로 쓴다. 책을 옆에 두고 쓰는 도구이고, 확신이 없는 세부는 "불확실"로 표시하게 되어 있다. 화면마다 "이 설명이 이상합니다"로 표시를 남길 수 있다.

## 기록이 남는 곳

프로필, 책 지도, 수업, 학습 기록, 복습 카드는 이 저장소가 아니라 옆의 학습 폴더(`../personal/`)에 파일로 남는다. 다른 곳에 두려면 환경 변수 `STUDY_HOME`에 경로를 지정한다. 무엇이 어디로 가는지는 [docs/data.md](docs/data.md)에 있다.

## Claude Code에서 직접 쓰기

앱 없이 이 저장소를 Claude Code로 열어 대화로도 공부할 수 있다.

| 명령 | 역할 |
|---|---|
| `/map <책>` | 책을 개념 지도로 쪼개고 개념별 깊이를 정한다 |
| `/study [개념]` | 개념 하나를 대화로 배우고 기록과 복습 카드를 남긴다 |
| `/review` | 복습 날짜가 된 카드를 재시험한다 |
| `/lesson <책> <개념>` | 개념 하나의 화면용 수업을 만든다 (앱의 "수업 만들기"가 하는 일) |

## 더 읽을 것

- [CONTRIBUTING.md](CONTRIBUTING.md): 저장소 구조, 검사, 블록 종류를 추가하는 방법, 튜터 지침을 고치는 방법
- [docs/lesson-spec.md](docs/lesson-spec.md), [docs/map-spec.md](docs/map-spec.md): 수업 파일과 책 지도의 형식
- [docs/roadmap.md](docs/roadmap.md): 지금까지와 앞으로의 계획
- [CLAUDE.md](CLAUDE.md): 튜터 원칙

## 소개 영상의 출처

- 음악: 'Origami' by Scott Buckley, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)로 공개된 곡이다. [www.scottbuckley.com.au](https://www.scottbuckley.com.au/library/origami/). 영상 길이에 맞게 잘라 이어 붙였고 효과음과 섞었다.
- 효과음: Wikimedia Commons의 public domain 녹음 두 개([Computer keyboard](https://commons.wikimedia.org/wiki/File:Computer_keyboard.ogg), [Turning a page](https://commons.wikimedia.org/wiki/File:Turning_a_page.ogg)).
- `docs/media/`의 영상을 다른 곳에 쓸 때는 위 음악 표기를 함께 남긴다.

이 프로젝트는 Anthropic이 만들거나 보증한 것이 아니다. Claude Code는 Anthropic의 제품이다.

## 라이선스

[MIT](LICENSE)
