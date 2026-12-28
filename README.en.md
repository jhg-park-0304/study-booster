<img src="assets/icon.svg" width="64" height="64" alt="">

# study-booster

[한국어](README.md)

A study app for making a technical book yours without reading it cover to cover. It uses the Claude Code installed on this computer as the tutor and shows a study screen (stages, figures, questions, review) instead of a chat.

[![Intro film (57 s): why it exists, how it works, what it has](docs/media/poster-en.jpg)](docs/media/study-booster-en.mp4)

Intro film (57 seconds, with sound). Click the picture to open the player. It shows why the app was made, how it answers that problem, and what features it has. The interface in the film is a redrawing of the app's dark appearance made for the film, and the lesson content is an example.

The method rests on three things. Why it is designed this way is in [docs/learning-method.md](docs/learning-method.md) (Korean).

1. **Selection**: you do not read the whole book at the same depth. Each concept is set to deep, light or skip.
2. **Question-led lessons in 8 stages**: you predict before the explanation, answer at every stage, and when you are wrong you fix it from the point where the reasoning went off.
3. **Spaced repetition**: what you learned is tested again after 1, 3, 7, 14… days.

It was made with working engineers who read technical books in mind first. If your profile says you are a student or preparing for a job change, the examples and the questions take a different shape.

The app speaks Korean or English; you choose on first run. The documents under `docs/` are in Korean for now.

## What you need

- macOS, Chrome
- Node 24 or later, pnpm
- [Claude Code](https://code.claude.com/docs) installed and signed in with your own account (the `claude` command)

The app does not handle sign-in and holds no credentials. It only runs the `claude` command without a window whenever the tutor is needed. If Claude Code is missing or signed out, the app tells you what to do and still opens without the tutor (you grade written answers and reviews yourself).

## Install

There are two ways and the result is the same. When it is done, the server runs at `http://localhost:4300` and starts again each time you log in.

### Let Claude do it

Run `claude` in a terminal and paste this.

```
Clone https://github.com/jhg-park-0304/study-booster into ~/study-booster/app and install it.
After cloning, read docs/setup.md in it and follow the steps in order.
```

Claude follows [docs/setup.md](docs/setup.md): it checks what is needed, installs the packages, builds the screen, registers the server as a login item and opens the app in Chrome. It does not ask for an administrator password. If Node or pnpm is missing it asks before installing.

Two things are left for you.

1. Press the install button at the end of Chrome's address bar (or menu → Cast, save, and share → Install page as app). You get a window and an icon of its own.
2. Answer the profile questions the app asks first.

### Do it yourself

```
git clone https://github.com/jhg-park-0304/study-booster ~/study-booster/app
cd ~/study-booster/app
node scripts/setup.mjs
```

`setup.mjs` checks what is needed (Node, pnpm, Claude Code, Chrome) and, if something is missing, changes nothing and says what to do. If everything is there it installs the packages, builds, and registers the login item. It is safe to run more than once.

The repository goes into `study-booster/app` because your records are kept in the `personal/` folder beside it. Cloned this way, `~/study-booster/` holds the app (`app/`) and the records (`personal/`) side by side. If you clone straight into a folder that has other files, `setup.mjs` stops and tells you.

| Command | What it does |
|---|---|
| `node scripts/setup.mjs` | Check, install packages, build, register the login item. Run it again after `git pull` to update |
| `node scripts/setup.mjs --check` | Only checks what is needed. Changes nothing |
| `node scripts/setup.mjs --no-service` | Install and build without the login item. Start it with `pnpm start` each time |
| `node scripts/setup.mjs --home <path>` | Keep the records in a folder other than `../personal` |
| `pnpm app:status` | Shows whether the server is registered and running |
| `pnpm app:uninstall` | Unregisters and stops the server |
| `pnpm dev` | For development. `http://localhost:4310` |

### How the server starts at login

It uses macOS launchd. Installing creates one file, `~/Library/LaunchAgents/dev.study-booster.server.plist`, which macOS reads at login to run the server. Nothing is installed system-wide and the server runs under your own account.

- **What runs**: `node src/server/main.ts`. The port (4300) and the path of the study folder are written in the file.
- **When it restarts**: at login, and after it stops with an error. If you stop it yourself it is not restarted.
- **Log**: `~/Library/Logs/study-booster.log`. Look here first if the app does not open.
- **Turning it off**: `pnpm app:uninstall`. You can also turn it off in System Settings → General → Login Items & Extensions.
- **If you moved the repository**: the file holds the old path, so run `node scripts/setup.mjs` again from the new location.

The server answers only requests from this computer. Other devices cannot reach it.

## To your first concept

1. **Language and profile**: on first run you choose a language (한국어, English) and write what you do, your goal, your background and the time you have. The language applies to the screen and to what the tutor says. In Korean, explanations are in Korean and technical terms stay in English. The tutor reads the profile when it chooses examples and depth. Both can be changed in settings at any time.
2. **Add a book**: enter the name of a book and the tutor says how well it knows that book and proposes a table of contents. Check it against your copy and correct it. If the tutor does not know the book, enter the table of contents yourself. Lecture slides or lecture notes can be uploaded as "PDF material"; the tutor reads that material and makes the map and the lessons from it (only PDFs with selectable text).
3. **Concept map**: the tutor drafts a depth for each concept and a study order. Change depth and order on the map screen. For a concept you already know, it can check with two or three questions and then lower the depth.
4. **Lessons are written for you**: the tutor writes and checks each lesson. Once a book is added, it writes them one after another in the background, starting from the front of the study order, until the whole book is done. So the rest gets ready while you do the first lesson. One lesson takes 10 to 20 minutes and uses a fair amount of Claude usage. When it reaches your subscription's usage limit it pauses and continues a few hours later. To make fewer, change "Lessons ahead" in settings (none, the next 1, 3 or 5, the whole book). Lessons are written with the latest Opus in Claude Code (change it with `STUDY_LESSON_MODEL`). "Create lesson" on the map screen makes the concept you want right away.
5. **The lesson**: you move one step per screen, answering as you go. The tutor reads written answers and, when you are wrong, asks about the point where it went off instead of giving the answer. Close and reopen, and it continues where you stopped.
6. **Review**: finishing a lesson creates review cards, and cards that are due appear on the first line of the home screen. Application cards put the same principle in a different situation each time.

Lessons are written from the tutor's knowledge, not from the book's text. This is a tool to use with the book beside you, and details the tutor is not sure of are to be marked "uncertain". Every screen has "This explanation seems off" to leave a flag.

## Where your records are kept

Profile, book maps, lessons, study records and review cards are kept as files in the study folder beside this repository (`../personal/`), not in the repository. To keep them elsewhere, set the environment variable `STUDY_HOME` to a path. What goes where is in [docs/data.md](docs/data.md) (Korean).

## Using it directly in Claude Code

Without the app, you can open this repository in Claude Code and study by conversation.

| Command | Role |
|---|---|
| `/map <book>` | Splits a book into a concept map and sets a depth for each concept |
| `/study [concept]` | Teaches one concept by conversation and leaves a record and review cards |
| `/review` | Retests the cards that are due |
| `/lesson <book> <concept>` | Makes the on-screen lesson for one concept (what the app's "Create lesson" does) |

## More to read

- [CONTRIBUTING.md](CONTRIBUTING.md): repository layout, checks, how to add a block type, how to change the tutor's instructions
- [docs/lesson-spec.md](docs/lesson-spec.md), [docs/map-spec.md](docs/map-spec.md): the formats of a lesson file and a book map
- [docs/roadmap.md](docs/roadmap.md): what has been done and what is planned
- [CLAUDE.md](CLAUDE.md): the tutor's principles

## Credits for the intro film

- Music: 'Origami' by Scott Buckley, released under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). [www.scottbuckley.com.au](https://www.scottbuckley.com.au/library/origami/). Cut and rejoined to the length of the film and mixed with sound effects.
- Sound effects: two public-domain recordings from Wikimedia Commons ([Computer keyboard](https://commons.wikimedia.org/wiki/File:Computer_keyboard.ogg), [Turning a page](https://commons.wikimedia.org/wiki/File:Turning_a_page.ogg)).
- If you use the films in `docs/media/` elsewhere, keep the music credit above with them.

This project is not made or endorsed by Anthropic. Claude Code is a product of Anthropic.

## License

[MIT](LICENSE)
