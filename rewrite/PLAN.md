# Meitantei Evangelion in JavaScript: build plan

Goal: play the game in a browser from the extracted files, story first, then 3D scenes, then battles.

## What the research settled

| Question | Answer | How it was checked |
|---|---|---|
| Is the story script-driven? | Yes. 186 scripts, 42 commands, if/else, three variable types | Counted across every script |
| Do the scripts hang together? | Yes. All 860 jumps lead to a real label or file | Resolved each one |
| Can exact command behaviour be recovered? | Yes. One function handles all story commands and decompiles readably, defaults included (`fade` = 60 frames) | `research/decompiled/story_commands.c` |
| Can the 3D models be read? | Yes. 1,217 of 1,217 PS2-only meshes decode; the other 124 use the standard layout | Every point falls inside the model's stored bounds |
| Can the 3D textures be read? | Yes. 494 of 565 are 8-bit. Of the 71 32-bit ones 70 are placeholders for pictures in `win/tex` | All decoded; seen in the scenes |
| Can the animations be read? | Yes. 1,665 use the standard layout, 227 a second one that also has sizes | Every key of all 1,892 clips fits; the program's own reader was read |
| Are battles hidden in the program? | Partly. Setup, events and win conditions are in scripts. Movement, attacks and AI are in the program: about 28 character types, roughly 130 KB of machine code | `research/decompiled/battle_commands.c`, `character_factory.c` |

`<battle N>` means two things: below 100 is a fight, 100 and up plays a 3D cutscene. (The first version of this plan had them the wrong way round.)

## Technical choices

- **Plain JavaScript modules, no framework or build step.** Needs a small local web server.
- **Fixed 60 steps per second.** Scripts count time in frames, so timing matches the original.
- **2D canvas at 640x480 for the story**, the size of the event art. three.js draws the 3D onto a canvas of its own, which goes between the layers of the 2D one.
- **Two languages.** The game is in English, and in Japanese once the player says so in the options or with `?ja` in the address. It changes at once, in the middle of the story or of a fight, and the choice is kept (`web/language.mjs`). Only signs in a 3D scene that is on the screen stay as they are until the next one. The scripts, what they compare and what a save holds stay Japanese in both, so a save goes from one to the other. The English comes in only where something is shown: lines, subtitles and radio lines by their place in the script, all else (names, places, choices, menus) by its Japanese words (`engine/translation.mjs`).
- **The English is kept in text files** in `rewrite/text/en`, one for each script, with the Japanese above every line: change an `en:` line, load the page again, and it is there. `words.txt` has names, places, choices and menus, `roll.txt` the staff roll, `adv/item01.txt` the evidence, and `pictures` the pictures with English words. The top of `rewrite/text/english.mjs` explains the form.
- **Loading ahead.** While the player reads, a silent copy of the story runs on from the same place, over every choice, and lists what it will ask for (`engine/lookahead.mjs`). `web/prefetch.mjs` keeps the nearest of it loading: 12 pictures, 8 voices, 6 effects, the next tune, and all files of the next cutscene or fight. In fights and while a scene gets ready nothing large is loaded. A tune is loaded by the player that will play it: if the page fetched the file, Chrome would keep the music waiting for the end of it.
- **Start.** The server writes all program files and the first data into the head of the page (`preloads.mjs`), so that the browser asks for them at once. Until the logos and the title menu have all they need, "Now loading" stands with a bar where the original has its loading sign (`web/preloader.mjs`).
- **Engine and game files stay separate.** The engine loads a folder of extracted files and contains none of them. Only `rewrite/text/en` has the game's text and art in it.

## Where it stands

All five phases are built. Start the game with `node rewrite/server.mjs` and open http://localhost:8130.

The menus and the message window are the game's own animated windows (`web/windows/`). Other ways to open the page:

- http://localhost:8130/?all opens every picture in EXTRA and the whole list of chapters, as if the story had been finished. It doesn't touch the saved record of what you've seen.
- http://localhost:8130/?ja is in Japanese, whatever was chosen in the options. It goes together with the others: `?ja&all`.
- http://localhost:8130/?plain has simple menus of HTML instead of the game's windows. The page also turns to them by itself if the browser can't draw the windows. Volumes for fights, the log, the help and the pause menu are only in the windows, and so are the fights: with the plain menus each counts as won, and a notice says so.

The models are converted with `node rewrite/tools/convert.mjs`. `--help` shows what it can do: everything, or one kind (`chr`, `map`, `win`), or one model (`chr/001`), to .glb files that Blender opens.

The voices and the music play from files with Opus sound: 267 MB instead of the 1.4 GB of the FLACs they were made from, with the same length. The FLACs of `audio/voice` and `audio/music` are no longer in the project. With them back in their folders, `node rewrite/tools/opus.mjs` makes the files again (it needs ffmpeg). The music is in WebM files, because Safari only guesses the length of an `.opus` file that streams, and tunes that go round would turn at the wrong place. The effects stay FLAC: they are 42 MB, and some of those that go round and round would click where the ends meet.

| Check | How to run it |
|---|---|
| All 186 scripts parse and use the 42 known commands; title, previews, ending, staff roll, gallery tables, Auto and Skip, damaged saves | `node --test rewrite/test/engine.test.mjs rewrite/test/extras.test.mjs rewrite/test/saves.test.mjs` |
| Every choice in a chapter gets tried | `node rewrite/test/play.mjs explore --chapter 2` |
| A chapter from start to end in game time, reloading a save at every line and menu | `node rewrite/test/play.mjs replay --chapter 2` |
| The same as a second playthrough, which has the previews | add `--cleared 1` |
| The same with pictures that take 8 frames to arrive | add `--slow 8` |
| The same route in the real page, clicking in the game's windows, or in the plain menus with `?plain` | See the top of `rewrite/test/browser-play.mjs` |
| All 49 cutscenes run to their end, watched and skipped, and lead on to the right place | `node --test rewrite/test/cutscenes.test.mjs` |
| The English: nothing missing, everything at its place, no Japanese left, no word too wide, the same story in both languages | `node --test rewrite/test/english.test.mjs`, and `replay` as above with `--english 1` |
| The hints lead through chapters 1 to 5, and the flowchart has every step of them | `node --test rewrite/test/guide.test.mjs rewrite/test/flowchart.test.mjs` |
| A gamepad in the story, the menus and the fights, with other buttons, too; what fingers do | `node --test rewrite/test/pad.test.mjs rewrite/test/gestures.test.mjs` |
| What is loaded ahead: nearly all that a chapter asks for, the nearest first, and the list in the head of the page | `node --test rewrite/test/prefetch.test.mjs` |
| The files of the windows: clips, letters, numbers, places | `node --test rewrite/test/windows.test.mjs` |
| Every screen of the windows with keys and clicks, without a page | `node --test` with `desk`, `own-menus`, `message`, `evidence`, `title`, `options`, `pause` and `extra`, each `rewrite/test/NAME.test.mjs` |
| What was cut: each scene and fight alone, to its own end and no further, and its page in EXTRA | `node --test rewrite/test/cut-content.test.mjs` |
| The readers of the 3D files, the figures and places | `node --test rewrite/test/` runs these and all the others |
| Every fight: won and lost by a player script, with places and numbers compared with the original | `node --test rewrite/test/fight-01.test.mjs`, and the same for every other fight |
| What the fights share: bodies, blows, camera, controls, rules, the page | `node --test` with `fight-body`, `fight-combat`, `fight-camera`, `fight-control`, `fight-rules` and `fight-page` |
| How a cutscene looks | Open http://localhost:8130/?all and type `game.start(); game.story.cutscene(102)` in the page's console |
| A figure in any pose, or a cutscene at any step, without the game around it | Open http://localhost:8130/test/look-figures.html or http://localhost:8130/test/look-scene.html. The top of each file says what can be added to the address |
| How the windows look, at any step of their clips | Open http://localhost:8130/test/look-windows.html. The top of the file says what can be added to the address |

Not compared with the original running, only with its code and its files:

- How high portraits sit. The code didn't settle it; they now end on the picture's lower edge.
- The movement of the screen shake.
- The filters and the cartoon shading.
- The windows: their places, clips and times are read from the files and the program.

Tried in Chromium, with touch and gamepads as an emulation, and in Safari of the iPhone simulator. No real phone, gamepad, Firefox or screen reader so far, and not how an Android phone goes over the whole screen.

Different from the original on purpose:

- **English.** The original has only Japanese. In English a line is typed by the width of its letters, so that a row takes as long as in Japanese, and breaks between words. Its rows are further apart, because its letters reach below their line. The English pictures include the title cards, logos, previews, the diagram of NERV and SEELE, newspaper headlines, signs and other scene lettering. The [picture notes](text/en/PICTURES.md) cover the 3D signs and how to check them.
- **Help.** The help window shows the keys of the keyboard, and has a cursor. It has five pages more: the keys in fights, the keys, mouse and touch for what is ours, and three for a gamepad, on which its buttons can be changed (`web/windows/help-pages.mjs`).
- **Mouse and touch.** Everything in a window can be clicked. Screens that had no way back but a button of the controller got a plate 戻る (Back). Arrows that turn pages can be clicked and light up; the first one of the file list is moved, because it lay over a button. Scrolling up opens the log, and it scrolls by wheel, finger and its knob. A finger that strokes down opens the pause menu. Held, it skips as long as it stays, and in a menu it goes back (`web/gestures.mjs`).
- **Phones.** With the first tap a phone goes over the whole screen and lies down. Where the browser allows neither, as on an iPhone, the page itself is turned a quarter while the phone is upright (`web/phone.mjs`). Tablets and `?plain` stay as they are.
- **Words of the menus.** The original has them painted into its pictures, at 640x480. Here the plain ones (options, tabs, buttons, commands, yes and no, the lines of the title) are text in both languages, painted for the pixels of the screen with the shadow and the glow of the original (`engine/window-labels.mjs`, `web/windows/label-art.mjs`). In English the words of an option fill their row with equal gaps. Lettering that is a drawing of its own stays a picture: the logo, PAUSE, GAME OVER, NEW!, the signs for auto and skip, the ratings in the fights.
- **Sounds of the menus.** The cursor and the clicks are softer than in the original (`CURSOR_VOLUME` and `CLICK_VOLUME` in `web/windows/choice.mjs`), because a mouse makes many more of them.
- **Title.** A press skips the logos and ends any opening early. CONTINUE is ours, and goes back to the automatic save made at every menu. NEW GAME has a list of the chapters that the player has reached, and the flowchart. In the original the list comes only after the end of the story.
- **Opening.** The original's shows the title picture for 90 seconds, with the song, between the dream and chapter 1. It is left out; the song is in the music of EXTRA. `playsOpening` in `web/game.mjs` brings it back.
- **Saves.** 40 files as in the original, in the browser's storage, with our own screenshot. An empty file is written without a question. The messages about the memory card are gone. The cursor starts on the file written last. Export and import (E and I) put all of them into one file on the disk, with the record and the flowchart, and take them from one. What is there already is asked about (`web/save-file.mjs`).
- **Quick save.** Q saves without a question, R asks and goes back to it. It is a save of its own beside the 40 files.
- **Hints.** T says what to do next, where there is something to choose, to look at or to find out. A silent copy of the story tries what leads on (`engine/guide.mjs`), so nothing is written down for it. A way that only ends in a GAME OVER is named as such.
- **Flowchart.** C shows the steps of each chapter that the player has come to: searches, testimonies, choices with all their answers, and fights. Each has a small save of the moment before it, and leads back there (`web/chart.mjs`). It is kept for all playthroughs together.
- **Record.** Pictures seen and lines read are saved without asking.
- **Options.** The first row is for the full screen, in the place of the controller's vibration, and the one below it for the language. Alt+Enter does the same everywhere, also in fights. It isn't kept, because a browser allows it only at a click or a key press. In Chrome, Escape goes on opening the pause menu there, and leaves the full screen when it is held down; in other browsers it leaves at once. Where the browser has no full screen, the row is left out. A note in each row plays the sample. Skip starts as "every line"; the original starts with it off.
- **Pause menu.** The original's has three lines: back, skip to the next choice, title. Ours has the log, automatic text, saves, options and keys besides, in one of the game's own lists under its word PAUSE, and at the lower edge small plates for the quick save, the hints and the flowchart. It is smaller than the other lists, so that it ends above the commands of the story. Escape opens it wherever there is nothing to go back from, P and the right button of the mouse do, too, and a finger gets a small button. What is picked in it leads back to it. It also opens in cutscenes, where START of the original asks whether to skip, and in the pause of a fight there is a row with four of its lines, and with a gamepad one more for its buttons. Lines that can't be picked are grey, and the English line says why. `web/pause-ways.mjs` has the list.
- **Skip.** While Ctrl is held down the text runs, over new lines, too, and after a choice it runs on. In a cutscene Ctrl asks whether to skip, like S.
- **Auto.** A press goes on at once. A text that is set to come at once stops for the pause of the option before it moves up, and lines heard in Auto count as read. In the original the button does nothing during Auto, such a text runs past its first rows unread, and Skip doesn't know those lines.
- **Log.** It always keeps 256 lines. The original has room for 148 to 231, depending on their length.
- **Fights: controls.** Keyboard, touch and gamepad. Run with WASD (Shift walks), J punches, K kicks, L guards, I jumps, Space grabs, Q locks on, the arrows change the target, Escape or P pauses. The pause lists them all, over the fight's own help text. While the player has the control they also stand in one line at the lower edge of the picture, drawn on it like the other windows, and the line changes with what they do: with the hammer, the cello, the ball of fight 13, or a big text (`web/windows/hud/controls-line.mjs`). The buttons for fingers have their names on them, so with touch there is no line.
- **Fights: names of the buttons.** The original's texts and pictures name the buttons of a PlayStation pad. Here they name what the player has to press: keys, the buttons on the screen, or the letters of an Xbox pad (any pad that isn't a PlayStation's counts as one). With a PlayStation pad everything is as in the original, as long as its buttons do the same. The scripts stay as they are; `web/windows/hud/wordings.mjs` has the other wordings by their Japanese, `web/windows/hud/names.mjs` the names. A plate with the key takes the place of the painted buttons and sticks (windows 047, 052 and 053), and the music room says Enter and Esc, or the buttons of the gamepad.
- **Fights: hammer.** With the bowling hammer, a key turns Unit 01 slowly at first. The original has a stick for that, and a tap would turn her too far.
- **Fights: music.** If no sound can be heard, the arrows of the music fight go by the steps.
- **Game over.** After about 2 seconds a list offers the last choice, the saves and the title. In the original any button leads to the title, after 6 seconds.
- **Evidence.** The list opens on the page of the item used last. The original looks for that item, too, but nothing in it notes which it was, and so it always opens on the first page.
- **Cutscenes.** A button on the screen, S, Ctrl or the pause menu asks whether to skip; the original uses START. The staff roll can be skipped, too.
- **EXTRA.** It is on the title from the start. In the original it comes only after the end of the story. Pictures that the story hasn't shown yet stay shut. Another tune can be picked while one plays. The tall picture also follows the mouse, and a press jumps to its other end.
- **Cut content.** A third tab of EXTRA that the original doesn't have (`web/cut-content.mjs`, `web/windows/cut.mjs`), in eight pages. Everything in it is as it was left on the disc, nothing is finished or made up, and each note says what is missing. Nothing of it is saved or recorded, and each piece leads back to the tab. The plain menus can't show the fights and the evidence.
  - *Deleted dialogue* that is only in the notes of the scripts, but was recorded. `cut-scripts.mjs` puts it together from the disc's scripts by their lines, as `adv/cut/...`; the English is in `text/en/adv/cut`. The tooth (`adv/07/08`) and the cockpit (`adv/05/14`) are early versions of the cutscenes 413 and 202 to 203, with a few lines that only they have.
  - *Scenes that no way leads to*: two talks in chapter 5 (`adv/15/01`), the last throw that misses (`adv/06/07`), the end of the trade show demo (`adv/00/gameshow`), and the camera rehearsal `btl/100`, whose curtain nothing ever raises. Here it is raised.
  - *Six places* that no "Move" leads to. What they say depends on `n[12]`, so each comes again for every step it knows.
  - *Pictures* that nothing shows, *evidence* 150 and 151 that nobody gets, and as prototypes the *fights* 7, 9, 17 and 18.
  - *Recordings*: 1303 whose names are neither in a script nor in the program (`unheard` in `extras.mjs`). There is no text for them.
  - Left out: the early finale (`adv/17/03`, `17/04`, `17/06`), which has the words of the cutscenes 507 to 511 without their pictures; the cutscenes 107 and 204, copies of what 106 and 203 show after a lost fight; a deleted choice in `adv/15/01/02` that sexualises the pupils. The fistfight in the notes of `adv/15/03` isn't cut: the fight with Kaworu speaks those lines.
- **Less motion.** If the system asks for it, windows and pictures come at once, arrows don't pulse, and nothing shakes.
- **No WebGL.** The cutscenes play with sound and subtitles only, and the menus are the plain ones.
- **Controller.** The whole game can be played with a gamepad, but not the plain menus. At first every button does what it did in the original: ○ (B on an Xbox pad) confirms, × (A) goes back, △ is the log, □ the files, L1 the voice again, L2 hides the windows, R1 is automatic text, R2 skip, START the pause, SELECT the help. L3 and R3 are ours, for the quick save and back to it. In the help a line is picked and the next button that is pressed belongs to it; what that did before gets the old one. The buttons in the story and in the fights are changed apart from each other and kept in the browser (`web/pad-bindings.mjs`), and every text and picture that names a button goes by them. It shakes in fights where the browser can do that.

Known and left: where a script hides the message window and opens it again in the same step (`adv/15/01/06`, `adv/16/02`) it stays open here, while the original lets it grow again.

## Phases

### 1. Script engine (no graphics): done
- Parser, variables, conditions, labels, and `move` / `jump` / `call` / `ret` / `include` / `file`.
- Take argument rules and defaults from the decompiled handler, including the negative variable indexes (`n[-1]`).
- A test runner that plays scripts without a screen and tries every choice.
- **Done when:** all 186 scripts parse, all 42 commands are recognised, and the runner gets from the start of chapter 1 to its end.

### 2. Chapter 1, playable: done
- Backgrounds, event art, portraits, message window, voices, music, sound effects, fades, shake, place names.
- Choices, moving between places, examining scenes, evidence, testimony and questioning.
- Save and load, skip, auto-advance.
- Menus are simple stand-ins, because the originals are 3D files (phase 4). They are still there as the plain ones.
- Fights count as a win.
- **Size:** 47 scripts, 2,308 messages, 63 choices.
- **Done when:** the chapter can be played start to finish in a browser, with screenshots checked along the way.

### 3. The whole story: done
- All six chapters, title screen with its logos, chapter list, chapter previews in both versions, ending, staff roll, game over, picture gallery (99 entries) and music room (22 tunes).
- What outlives a playthrough: pictures seen, lines read and how often the story was finished.
- The story's missing files are tracked down (see Risks).
- **Done when:** the test runner reaches every chapter's end and each chapter has been spot-checked in the browser.

### 4. 3D models, menus and cutscenes: done
- Converter from the game's 3D files to glTF, which also opens in Blender (`node rewrite/tools/convert.mjs --help`).
- Skinned characters, both animation types, cartoon outlines and shading, fog, camera moves.
- The 49 3D cutscenes (scripts numbered 100 and up) and the orange sea behind the staff roll.
- The real animated windows in place of the stand-in menus: 41 of the 60. Of the others 15 are for fights (phase 5). The scripts never use the lists 029 and 042, nothing was found that opens 014, and in place of "now loading" (057) there is a small sign of our own.
- **Done when:** every model converts, all the cutscenes run to the end, and the story can be played through in the game's windows.

### 5. Battles: done
- Shared core first: movement, camera, attacks, hit shapes, health, radar and gauges.
- Then one opponent at a time, starting with fight 1, the first in chapter 1. Most opponent types have 1 to 6 KB of their own code.
- Special fights last: bowling, the music game, the piano fight, bacillus, the tutorial.
- The windows that only fights use: 001 to 007, 009, 047, 048, 052, 053, 055, 058 and 059. They run on `engine/windows.mjs` and `web/windows/screen.mjs` like all the others.
- The second set of volumes, which is already in the options.
- **Done when:** each fight can be won and lost under its scripted conditions. Until a fight is ready it stays an automatic win, so the story is never blocked.
- All 17 fights of the story are built: 1 to 6, 8, 10 to 16 and 19 to 21. Fights 7, 9, 17 and 18 are on the disc, but the story never leads to them. They are in EXTRA as prototypes. Fight 7 can't be won: Shinji stands in for Unit 01 and has no motion for the throw. In 17 and 18 the enemies are copies of Unit 01 that don't move, and share the player's health.
- The program's code for the fights was run step by step beside this version with the same input. Fighters that touch each other or a wall can end up some centimetres apart, up to 38 in one case, so a long fight drifts away from the original.
- The last check of the special fights (2, 3, 4, 10, 11, 13, 21) was ended early. What it had found by then is corrected.
- Not tried: a real gamepad or phone, and nobody has listened to the sounds.
- Notes on how the original's fights work are in `research/fights/`. Comments in the code call that folder `specs/`.

## Risks

| Risk | Plan |
|---|---|
| Final chapters use event art that isn't in the art folder (260-265, 304-308 and others) | Settled: only scripts that nothing leads to ask for them (`07/08`, `17/03`, `17/04`, `17/06`), early versions of the final chapter |
| The story does ask for 14 files the disc doesn't have: nine portraits, background 30, and art 108, 109, 110 and 636 | Settled: the program treats a missing picture as an empty one, and so does this version. The lines and voices still play |
| Chapter 1 also refers to art 15 and 16 and voice `rei0010001`, which weren't found | Settled: they're in the rest of script `01/01`, after it hands over to 3D cutscene 101. That cutscene goes on to `01/02` and never comes back |
| 227 animations use an unidentified type | Settled: they are the standard ones with sizes added |
| Look and feel can't be proven from code alone | Compare with emulator screenshots or gameplay footage |
| Battle feel depends on many small numbers | Port the numbers from the program and data files instead of guessing |

## Needed from you

- **Optional:** screenshots or footage of the real game running, for comparison.

If the engine is ever shared, leave out the game's art, audio, scripts, the decompiled code in `research/` and the translated text and pictures in `rewrite/text/en`; they are copyrighted.
