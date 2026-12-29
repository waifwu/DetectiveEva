# Detective Evangelion in the browser

A rewrite of the PlayStation 2 game 名探偵エヴァンゲリオン (*Meitantei Evangelion*) that runs in a browser. It is plain JavaScript, with no build step and nothing to install besides Node.js. The 3D is drawn with [three.js](https://threejs.org), which is included.

**Play it at [detective.ayanami.date](https://detective.ayanami.date).** To run it on your own computer, see below.

- The whole story: six chapters, the 3D cutscenes, the ending, the picture gallery and the music room
- All 17 fights of the story
- English, Spanish and Japanese, which can be switched at any moment. It opens in the language of your browser, or in English
- Keyboard, mouse, touch and gamepad
- 40 save files, a quick save, hints and a flowchart that leads back to earlier points
- A page in EXTRA with what was cut from the game: deleted dialogue, unused places, pictures, recordings and prototype fights

## What you need

- **Node.js.** Tested with version 26.
- **The files of the game**, about 550 MB. They are copyrighted and not in this repository. It also can't make them from the disc by itself.

Put the folder with the game's files next to the folder of this repository:

```
some folder/
├── DetectiveEva/             this repository
└── Meitantei Evangelion/
    ├── audio/                voice (.opus), music (.webm), sfx and battle_sfx (.flac)
    ├── data/DATA01/          pictures, 3D models and tables
    ├── disc/SLPM_665.74      the original program file
    └── text_utf8/            the scripts, as UTF-8
```

Without `SLPM_665.74` the game starts, but the tune names, the chapter titles, what fighters say and the list of unused recordings are missing.

If the folder is somewhere else, name it in `GAME_DIR`:

```bash
GAME_DIR="/path/to/Meitantei Evangelion" node server.mjs
```

## Start

```bash
node server.mjs
```

Then open http://localhost:8130. That is the front page, with Play, About, Controls, Downloads for the apps and links to other Evangelion games. The game itself is at http://localhost:8130/play. `PORT` sets another port. The server only answers the computer it runs on.

| Address | What it does |
|---|---|
| http://localhost:8130/play?en | Starts in English, whatever your browser is set to |
| http://localhost:8130/play?es | Starts in Spanish |
| http://localhost:8130/play?ja | Starts in Japanese |
| http://localhost:8130/play?all | Opens every chapter and all of EXTRA, without changing your own record |
| http://localhost:8130/play?plain | Simple menus instead of the game's animated windows. Fights are skipped and count as won |

## Apps

`desktop` makes an app for the Mac (Apple silicon, macOS 13 or later) and one for Windows (10 or later), `android` one for Android (8 or later). The [latest release](https://github.com/waifwu/DetectiveEva/releases/latest) has them ready to install. They hold the whole game, open it at once in the language of the system, and play without a connection.

```bash
cd desktop
npm install
npm run build:mac
npm run build:win
cd ../android
./gradlew assembleRelease
```

They end up in `desktop/release` and `android/app/build/outputs/apk/release`. The Android app needs the Android SDK, and a key of your own: `android/keystore.properties` names it, with `storeFile`, `storePassword`, `keyAlias` and `keyPassword`.

**Updates.** Each app looks for a newer version when it starts, asks, downloads it while the game goes on, and installs it. The desktop apps also have a line for it in the Help menu. For a new version, change `version` in `desktop/package.json`, run `npm install` there, build all three, and put these files into a release on GitHub whose tag is `v` and the version:

- `DetectiveEvangelion.dmg` and `latest-mac.yml`
- `DetectiveEvangelion-Setup.exe`, `DetectiveEvangelion-Setup.exe.blockmap` and `latest.yml`
- `DetectiveEvangelion.apk`, signed with the same key as before, or Android refuses it

The desktop apps have no certificate of Apple's or Microsoft's, so both systems warn when they are opened for the first time.

## Keys

Controls on the front page lists all of them. So does the help in the game (H), also for a gamepad, whose buttons can be changed there.

| In the story | |
|---|---|
| Enter, Space | Confirm, next line |
| Esc | Back, or the pause menu |
| L | Log of past lines |
| F | Files and options |
| V | Hear the line again |
| W | Hide the windows |
| A | Automatic text |
| S, or hold Ctrl | Skip |
| Q, R | Quick save, and back to it |
| T | Hint |
| C | Flowchart |
| Alt+Enter | Full screen |

| In fights | |
|---|---|
| W A S D | Run (with Shift: walk) |
| J, K | Punch, kick |
| L | Guard, and with a direction dodge |
| I | Jump |
| Space | Grab |
| Q, ← → | Lock on, change the target |
| Esc, P | Pause |

## Changing the translations

The English is in `text/en` and the Spanish in `text/es`, one file for each script, with the Japanese above every line. Change an `en:` or `es:` line, reload the page, and it is there. `words.txt` has the names, places, choices and menus. [`text/en/PICTURES.md`](text/en/PICTURES.md) explains the pictures with English words.

The Spanish translation uses neutral Latin American Spanish. The game looks in `text/es/pictures` for each picture and falls back to English. On macOS, `swift tools/cards.swift` redraws the chapter, place, date and time cards.

The [Spanish ImageGen prompts](text/es/picture-prompts.json) cover the NERV and SEELE diagram, welcome banner, desk, laptop documents and preview. Only the lettering was transferred to the English images. Pictures 313–316 share the same handwriting. The tiny newspaper columns remain indistinct in the source art. To update the gallery, resize pictures 046, 128, 313 and 316 from `tex/cg` to 147 × 110 pixels and save them under the same names in `tex/tcg`.

## Put it on Cloudflare

The game at detective.ayanami.date is a [Cloudflare Pages](https://developers.cloudflare.com/pages/) project. The site is only files, so nothing runs on Cloudflare. It holds the game's files, though: whoever has the address can fetch them, and the copy must stay out of this repository.

1. Make the copy, `dist`. It has about 11,300 files with 430 MB. The free plan takes 20,000 files of 25 MB each.

   ```bash
   node tools/cloudflare.mjs
   ```

2. Upload it. `wrangler.toml` names the project. The first time, Cloudflare's tool asks for the login and makes the project, with `main` as its production branch.

   ```bash
   npx wrangler pages deploy --branch main
   ```

3. The first time, add your domain in the Cloudflare dashboard: the project, Custom domains, Set up a custom domain. Set the Browser Cache TTL of the domain to Respect Existing Headers, or players keep an old program for hours.

4. Compare every file of the site with yours:

   ```bash
   node tools/cloudflare.mjs --check https://your.domain
   ```

Music streams from your own domain. The project's address, `*.pages.dev`, gives only whole files, and there the page loads each tune before it plays.

## Tools

- `node tools/convert.mjs --help` turns the 3D models into `.glb` files for Blender and other 3D programs.
- `node tools/opus.mjs` makes the small voice and music files out of FLACs. It needs ffmpeg.
- `node tools/cloudflare.mjs` makes the copy of the site for Cloudflare, and checks it once it is online.

## Tests

```bash
node --test "test/*.test.mjs"
```

They need the game's files, too, and `data/packs` besides.

## Folders

| Folder | What is in it |
|---|---|
| `engine` | The story, the windows and the fights, without a screen |
| `web` | The front page, and the game's page: drawing, sound, input, menus |
| `formats` | Readers for the game's file formats |
| `text` | The English and Spanish text and pictures |
| `desktop`, `android` | The apps |
| `test` | Tests, and pages that show single figures, scenes and windows |
| `tools` | The tools above |
| `research` | Notes on how the original's fights work. Comments in the code call `research/fights` "specs" |

## Known limits

- The Windows app was built on a Mac and not yet tried on Windows. The Android app was tried on an emulated phone.
- Tried in Chrome, and in Safari on a simulated iPhone (without the front page). Not tried in Firefox, on a real phone or with a real gamepad.
- In long fights, fighters can end up some centimetres away from where the original has them.
- Some of the deleted scenes have no picture, because the disc doesn't have it either.

## Rights

The game, its story, art, sound and characters belong to their owners. The text and pictures in `text/en` and `text/es` are based on them, and so are the icons in `web/icon`, `desktop/icon` and `android`, which are drawn from the game's own save icon. three.js is under the MIT licence, see [`web/vendor/three/LICENSE`](web/vendor/three/LICENSE).
