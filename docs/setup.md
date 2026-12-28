# 설치

이 문서는 설치를 맡은 Claude(또는 다른 에이전트)가 따르는 순서다. 사람이 직접 따라 해도 된다. 짧은 안내는 [README](../README.md#설치)에 있다.

## 끝났다는 기준

아래 네 가지가 모두 참이면 설치가 끝난 것이다.

1. 저장소가 자기만의 폴더 안에 있다. 권장 위치는 `~/study-booster/app`이다.
2. `pnpm app:status`가 `login item: registered and loaded`와 `server: answers at http://localhost:4300`을 출력한다.
3. Chrome에 `http://localhost:4300`이 열려 있다.
4. 사용자가 직접 할 일 두 가지(앱으로 설치, 프로필 작성)를 들었다.

## 순서

**1. 받는다.**

```
git clone https://github.com/jhg-park-0304/study-booster ~/study-booster/app
cd ~/study-booster/app
```

`~/study-booster/`를 새로 만들어 그 안에 `app`이라는 이름으로 받는다. 기록이 저장소 옆의 `personal/`에 쌓이기 때문이다. `~/study-booster/app`이 이미 있으면 덮어쓰지 말고 사용자에게 묻는다. 업데이트를 원한 것일 수 있다(아래 "업데이트").

**2. 필요한 것을 확인한다.**

```
node scripts/setup.mjs --check
```

아무것도 바꾸지 않고 무엇이 있고 없는지만 말한다. `node` 명령 자체가 없으면 3번으로 간다.

**3. `STOP`으로 나온 것을 해결한다.**

| 나온 것 | 할 일 |
|---|---|
| Node가 없거나 24보다 낮다 | 사용자에게 먼저 묻는다. 이 컴퓨터의 다른 프로젝트에 영향을 줄 수 있다. 동의하면 Homebrew가 있을 때 `brew install node`, 없으면 nodejs.org의 설치 파일을 안내한다 |
| pnpm이 없다 | `npm install -g pnpm`. 권한 오류가 나면 `sudo`를 쓰지 말고 사용자에게 알린다 |
| 학습 폴더가 다른 파일 사이에 생긴다 | 저장소를 `~/study-booster/app`으로 옮기고 거기서 다시 실행한다 |
| 학습 폴더 자리에 다른 것이 들어 있다 | 사용자에게 기록을 둘 곳을 묻고 `--home <경로>`로 지정한다 |

`note`로 나온 것은 설치를 막지 않는다. 끝에 사용자에게 전하면 된다.

- **Claude Code가 없거나 로그아웃 상태다**: 앱은 열리지만 튜터가 꺼져 있다. 로그인은 사용자가 직접 한다(`claude`를 실행해 로그인). 로그인하면 서버를 다시 켜지 않아도 튜터가 켜진다.
- **Chrome이 없다**: 다른 브라우저에서도 주소로 열린다. 독립된 창으로 설치하는 것은 Chrome에서만 해 보았다.

**4. 설치한다.**

```
node scripts/setup.mjs
```

패키지를 설치하고(`pnpm install --frozen-lockfile`), 화면을 빌드하고(`pnpm build`), 서버를 로그인 항목으로 등록해 지금 켠다(`node scripts/service.ts install`). 1~2분 걸린다. 중간에 실패하면 어느 명령에서 멈췄는지 출력하고, 고친 뒤 다시 실행하면 된다.

**5. 확인한다.**

```
pnpm app:status
```

위 "끝났다는 기준"의 2번대로 나오는지 본다. `tutor: on`이 아니면(`missing`, `signed-out`) 사용자에게 Claude Code 로그인이 필요하다고 전한다.

**6. 앱을 연다.**

```
open -a "Google Chrome" http://localhost:4300
```

**7. 사용자에게 알린다.** 다음을 짧게 전한다.

- 설치된 위치와 기록이 쌓일 폴더
- 직접 할 일: Chrome 주소창 끝의 설치 버튼(또는 메뉴 → 전송, 저장, 공유 → 페이지를 앱으로 설치), 그리고 앱이 묻는 프로필 작성
- macOS가 "node" 백그라운드 항목이 추가되었다고 알릴 수 있고, 그것이 이 서버라는 것
- `note`로 나온 것이 있었다면 그 내용

## 하지 않을 것

- `sudo`를 쓰지 않는다. 설치에는 관리자 권한이 필요 없다.
- 사용자 대신 Claude Code에 로그인하지 않는다. 자격 증명을 묻지도 않는다.
- 프로필을 대신 채우지 않는다. 앱이 사용자에게 직접 묻는다.
- 학습 폴더(`personal/`) 안의 파일을 만들거나 고치지 않는다. 이미 있는 폴더는 그대로 둔다.
- 설치하려고 코드를 고치지 않는다. 막히면 무엇이 막혔는지 사용자에게 알린다.
- 묻지 않고 Node를 설치하거나 버전을 바꾸지 않는다.

## 막혔을 때

| 증상 | 볼 곳과 할 일 |
|---|---|
| `Registered, but the server does not answer` | `~/Library/Logs/study-booster.log`의 마지막 줄을 본다 |
| 로그에 `Port 4300 is in use` | 다른 프로그램이 4300을 쓰고 있다. `lsof -nP -iTCP:4300 -sTCP:LISTEN`으로 무엇인지 보고 사용자에게 알린다. 다른 포트를 쓰려면 `STUDY_PORT=4301 node scripts/setup.mjs`. 포트가 바뀌면 Chrome은 다른 앱으로 본다 |
| `launchctl could not load` | 잠시 뒤 `node scripts/setup.mjs`를 한 번 더 실행한다 |
| 앱은 열리는데 튜터가 답하지 않는다 | `claude auth status`로 로그인 상태를 본다 |
| macOS가 아니다 | 로그인 항목은 macOS에서만 등록된다. `node scripts/setup.mjs --no-service` 뒤 쓸 때마다 `pnpm start`로 켠다. macOS 밖에서는 해 보지 않았다 |

## 업데이트

```
cd ~/study-booster/app
git pull
node scripts/setup.mjs
```

서버가 몇 초 꺼졌다 켜진다. 학습 폴더는 건드리지 않는다.

## 지우기

```
cd ~/study-booster/app
pnpm app:uninstall
```

로그인 항목을 지우고 서버를 끈다. Chrome에 설치한 앱은 `chrome://apps`에서 직접 지운다. 그 뒤 `~/study-booster/app`을 지우면 앱이 사라진다. `~/study-booster/personal`은 학습 기록이므로 사용자가 지우라고 한 경우에만 지운다.
