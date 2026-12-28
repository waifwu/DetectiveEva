# The fight as a program part: script, rules, winning, losing, pause

Reader "rules". Addresses are functions of the program unless marked data. [M] measured (read in code or data), [I] inferred, [U] unknown. Without a mark: [M].
Names of character fields come from `names.md`; what is new is under "Names" at the end. Frames are steps of 1/60 s; "f" = frames.
Everything shared with cutscenes is in `p4/specs/cutscene-commands.md` (called CC here) and is not repeated.

## 0. Short version

- `<battle N>`, N < 100: old scene is destroyed, battle scene N is built, common files load behind window 057, `btl/NNN/start` runs, and **only when start.txt has completely ended** the event list is tested, once per frame.
- Win: n[10]=1, lose: n[10]=2. In the same step all windows close and all characters freeze. `btl/NNN/end` starts at once. There is no slow motion, no pose and no jingle by the program: everything seen after the end is in end.txt.
- Several scripts run at the same time: each `<event s=NAME>` starts its own runner with its own current character, timer and waits.
- Pause: START opens 058 (and 059 with the `<pausehelp>` text), START again closes it. No menu, no way out, no SELECT help.
- Losing where end.txt has `<gameover continue=N>`: window 056, then "コンティニューしますか？"; yes = `<battle N>` again from the beginning with all variables kept, no = title.
- Fights 2, 3, 6, 8, 14, 15 have no game over of their own: losing leads on in the story just like winning.

## 1. From `<battle N>` to the first frame and back

### 1.1 `<battle N>` (0x2bda40 at 'battle')

```
battle(N):
  skipMode off                                  // 0x2c40c0(runner, 0)
  if N < 100: wipe the story bookmark and save block   // 0x2c9830: game state from +0x10c4 to about +0x17d4
  else: storyReturn = position in this script          // game state +0xc98 (a cutscene comes back there)
  next scene = battle scene N; the script stops for this step
```
- Because the bookmark is wiped, a fight never "returns" to the script that started it. It leaves only by `<adv X>` or `<battle M>` in end.txt. A fight whose end.txt simply ends would have nowhere to go [I]; no reachable one does.
- The change happens at the end of the frame (order 10000, 0x26b290): the old scene is destroyed first, then 0x2e9ed0 builds the new one (0x158 bytes, 0x2e9630).

### 1.2 The battle scene (0x2e9630, base 0x2e80c0; object at data 0x48a0f0)

State pointer at scene+0x18. The scene update 0x2e89f0 has order 3000, so it runs before all scripts (4000).

| state | enter | every step | goes on when |
|---|---|---|---|
| start 0x2e9890 | screen black at once; character manager 0x2f8b70, voice manager 0x2f2d70, filter animator 0x284da0, event list 0x305d20; **n[11]=N, n[10]=0** | | at once |
| +0x6c | 0x2e8b00: loading window 057 | 0x2e8c40 | window loaded |
| +0x98 | 0x2e9a10 (first 0x2e8e50): `d/pack/effect.dat`, `d/tex/battle3d.png`, effects 432, 433, 434, 438, 436 (0x2f7dc0), windows 055, 058, 059, all `d/ptd/%03d.ptd` from 001 and `d/tex/particle%d.png` from 0 until one is missing (0x3528a0), `battlese.dat`, `d/win/tex/009.png`, `012.png`; N==4 also window texture groups 3 and 4 | 0x2e8fe0 (0x2e90f0) | all loaded; exit 0x2e9030 |
| +0x120 | 0x2e9b00: new runner (0x2ea900), opens `NNN/start` | 0x2e9b70 | runner over: it is deleted, state +0xc4 |
| +0xc4 "fight" | | 0x2e9be0: event list 0x305df0 | never |

After the state machine the same update closes window 057 as soon as the fader is no longer black (fader +0x315 == 0) and steps the `<syncrate>` curve.
In JS everything but "start", "+0x120" and "+0xc4" is just waiting for files.

Base constructor 0x2e80c0 also makes the capture object of `<btlstate>` (3.11) if none exists and mode is 1 or 2.

Scene end 0x2e97a0, 0x2e84d0: all characters, windows, runners, events go; **clock speed back to 1**; capture object deleted only if the mode is 0.

### 1.3 The fight itself: event list (0x305df0, checked in the disassembly)

```
testEvents():                                  // scene state "fight", once per step, before the scripts of this step
  if list.done: return
  for e in list, oldest first:
    if e.runner == null:
      if e.test():
        if e.kind == WIN:  n[10] = 1; fightOver(); list.done = true
        if e.kind == LOSE: n[10] = 2; fightOver(); list.done = true
        e.runner = new Runner()
        if not e.runner.open(e.name || NNN + '/end'): delete e         // NNN from n[11], "%03d/end"
    else if e.runner.over(): delete e

fightOver():                                   // 0x2fe6d0 with the object at scene+0x110
  every window: close (vt+0x3c, its closing animation runs)
  every character that is not hidden (+0xb6): mindOff (+0x254) = 1      // (corrected: the list comes from 0x2fb760, which leaves out hidden ones: the angel of fights 5 and 6 goes on thinking while it is away)
```
- **Win against lose in the same step:** there is no break after `done`. If both are true in the same update both fire, the later one in the list decides n[10], and two runners start end.txt. In every fight but 2 `<event win>` stands before `<event lose>`, so a draw is a loss. In 2 the win is registered last, by 002/005; while that script talks (about 3 s after the angel is dead) the player can still die and lose. For JS: let the later one win and start one end script only (the second runner has no visible use [I]).
- After `done` no event is tested and none is deleted. Runners of events that were already going run on (the tutorial and talk scripts), but their windows are gone.
- Events are never tested while start.txt still runs. Fights 5, 10 and 14 talk after `<battlebegin>`: until that talk is over the player can move, fight and even die, but nothing is won or lost, and events registered in between wait.
- An event registered by an event script is tested from the next step on.
- `RestTime` counts only from the moment events are tested (its clock is in its test).

### 1.4 After the end

- Characters with mindOff keep their running clip, fall, get pushed and animate, they only stop thinking (0x2ddd70). A dying one finishes its fall.
- Time between the last hit and the result: DiePlayer, DieCharacter and KillAllEnemy ask for `death != 0 && death+4 != 0` (0x30bb60). For fighters (types 4 to 6) `die` 0x2dfc80 makes the death object, data vt 0x483840, update 0x2fd1b0:

```
death = { age: 0, mode: dying(chr) }           // 0x2e0a10: 0 it lies or falls already (slot 2a, 2b, 6c, 6d) or the state is refused,
                                               // 1 clip 2d is played, 2 the set has no clip 2d (idle clip of the stance instead)
each step: age += dt
  if age >= 600: over = true
  mode 0: over when state == 0x0e (down)
  mode 1: over when state == 0x11 and its clip has ended (no clip running, and 0x27ab60(player+0x54, 0) is 0 or 0x20)
  mode 2: over when state == 0x11
```
  So the result comes when the body has gone down: the length of clip 2d, or at the latest 10 s after. Fighters are never removed by this (death+5 stays 0). Objects (type 3, 0x2ff4f0) die by `vanish` (chrparam 0x1a): 0 at once (vt 0x483a30: over and removed), 1 vt 0x483820, 2 vt 0x4837e0.
- Then end.txt. Win: `<fade>` (60 f to black) and `<adv X>` or `<battle M>`. Loss with game over: `<bgm n=0 time=120> <wait 120> <v ...> <wait W> <jingle n=26 nowait> <gameover continue=N>`; the picture stays, nothing fades.
- `<adv X>` from a fight: X opens as a story script with everything cleared, as from a cutscene (CC). n[10], n[11] stay set.

### 1.5 n[10] afterwards

| value | when |
|---|---|
| 0 | at every start of a battle scene, cutscenes included (0x2e9890) |
| 1 / 2 | `<event win>` / `<event lose>` has fired |

n[11] = number of the scene, only used for the end script's name. Cutscenes 106 and 203 come after fights 2 and 6 and contain a lost version: adv/01/10 and adv/05/15 save n[10] in n[13] around the `<battle>` and those scenes copy it back (`n[10]=n[13]`). JS must therefore really set 2 after a lost fight 2 or 6.
n[12] is a free story number: 001/end sets it to 01001000 if it is 0. f[997] ("game show version") is only read in 001/end and adv/00/01, never set. f[998] marks a dead end of the story (no saving).

### 1.6 `<gameover continue=N>` (0x2bda40 at 0x477d18, window class 0x34f370)

```
gameover:                                       // plain, as in the story: CC / windows-story
gameover continue=N:
  if no battle scene: drop the command
  scene.continueWith = N                        // scene+0x150
  open window 056; the script stops for this step and for good
```
Window 056 (frames 360, 200, 60; look: hud reader):
```
show 0x34f860:  position (320, 240, 0); effects = current effects volume (sound+0x254); factor = 1
update 0x34fb20, every step:
  if question is open and answered:
    yes (0): <battle continueWith>               // 0x482c80 scene object, same as 1.1
    no:      close
  factor = max(factor - 0.01, 0)                 // max.s checked; no dt
  effects volume = effects * factor              // all effects fade out in 100 f, music and voice not
key 0x34f9a0 (circle or cross, not while closing, not while the question is up):
  if no continueWith: close                      // plain <gameover>
  else question 060: "コンティニューしますか？" (string 162), cursor on "はい", at (320, 240, -100)
deleted 0x34f3d0: effects volume restored; if not continuing: scene = title (with the logos first, vt 0x4810b0)
```
- No key counts before the opening (360 f) has ended (windows-menus 9).
- **Kept when continuing:** every flag, number and string, the capture object with its content and mode. **Not kept:** hit points, sync rate, positions: characters are made anew from the parameter files, and `<btlstate restore>` finds nothing (its hp is -1 after the first restore, 3.11).
- Losing 21 or 11 continues with **fight 10** (continue=10), which has no restore: fresh points, whole bowling sequence again.
- 'no' goes to the title, nothing is saved. Because the bookmark was wiped there is no other way back than a save made before.

## 2. How scripts run in fights

- A runner (0x2ea900, 0x480 bytes) is one script with: folder `btl`, position, call stack, waits, timer (+0x424), current character (+0x40c), character being loaded (+0x410), window being made (+0x414), open event (+0x448), points (+0x460), notes (+0x44c), 'skipping' (+0x46c).
- **Shared by all runners:** f, n, s, the fader and stage, camera, characters, windows, the one Talk window (a new runner finds it, 0x2ea900), `<pausehelp>`, sounds. **Own:** everything in the line above. That is why 002/004 says `<chrsel n=101>` before `<chrsynchroratestop off>`.
- Opening any script (0x2bbcb0) sets n[6], n[3], n[4], n[30..38] to 0 and flags 800 to 805 off.
- All runners have order 4000; among themselves in the order they were made [I].
- **When a battle runner is deleted (0x2eaa70), for every character of type >= 4: scriptHold off (0x2e03c0(chr, 0): the clip of its slot starts again) and mindOff = 0.** Then 0x2bb450: picture `none` over 60 f, pan 0, quake off, bars out, script sounds released.
  This unlocks fight 3, whose start.txt ends with `<end>` without `<battlebegin>`. It also happens when any event script ends (tutorial steps, 014/001). After fightOver no runner is deleted any more except by the end of the scene, so nothing wakes up again.
- Update of a runner, 0x2f1de0, in this order: skip question (only inside `<3devent start>`, never in fights), timer += dt, `<timerwait>`, character loading, waits of characters (`chranm wait`: until the clip ends, for type >= 4 only while its state is 0x12 script; `chrdir`; `chrmove`), map loading, window loading, camera, `mapanm`, `talk wait`, then the shared waits (0x2c2160: `wait`, sound, jingle, pause of pictures).
- Default `pause bits` of every object is 8 (data 0x489c68), so in a pause (4) scripts, scene, characters, camera and effects all rest. Sound (0x2b03e0) and the windows of the pause itself have 0.
- Labels `[X]` are only targets. `[BTLSTART]` in 001/start is never jumped to. `<call X>` ... `<ret>` stores a bookmark in the same runner (0x2b5f00), used in 003 for `[INIT01]`.
- `if f[-1] { <jump EVSKIP> }` (003, 005, 010): 0x2b2ef0 reads bit 31 of the word before the flag array, which is the header of its heap block (0x2b2c30), 0 in practice [I]. A left-over of a debug skip: treat f[-1] as 0.

## 3. Commands in fights (0x2ead70)

`Dropped` = command has no effect, script goes on. Options are matched in any order unless said otherwise. While an `<event>` is open (+0x448) every command is read as a condition (section 4).
Commands of cutscenes that fights use unchanged (CC): `mapmake chrpos chrrot chrsel chrdel chranm chrcol chrvis chrslave chrtrail campos camprm fog focus fade bgm se v wait mapanm jingle`. Those not used by any reachable fight: `chrsynchrorate` outside 19, 20; `chrcolor`, `chrfog`, `cammode chrlock/chrunlock`, `chrmove`.

### 3.1 `<event [win|lose] [s=NAME]>` ... `</event>`
Object of kind 0 (plain), 1 win, 2 lose (+0x5c) with script name (+0x1c, `btl/NAME`). Conditions follow as tokens, `</event>` parses them (4.1) and appends the event to the list. A plain event without s would open `NNN/end` when true, without a result; not used.

### 3.2 `<chrmake n= id= anm= ...>`
Loading and defaults: CC. An existing character with the same n (and id, if given) is taken instead of a new one.

| word | effect |
|---|---|
| `friend` | side 1 (types >= 4) |
| `enemy` | side 2; the last of both words counts; none: side 0 |
| `player` | **none at all** (the word is read and ignored) |
| `fork` 1, `vspiano` 2, `tutorial` 4, `bacillus` 8, `sword` 0x10, `katsuragi` 0x20, `otsufinal` 0x40 | class of character 101 |
| `penpen` 0x80 | class of character 1 |
| `deadbody` 0x100, `weightmax` 0x200 | class of the other Evas; weightmax only for 103 |
| `CCharacter` 0x400 | simple character |
| `soundevent` 0x800 | 214 gives the three sound-wave hints (5.4) |
| `slavenum=0 slavecap=10 slavetrans=add` | ghosts: codes not 0, blend 1, add 2, sub 3, mul 4, invert 5 |

The bits lie in data 0x48a128 while the factory 0x2f6ed0 runs and are cleared afterwards. Order of the test for 101: fork, vspiano, tutorial, bacillus, sword, katsuragi, otsufinal, then "a bowling manager exists" (0x48a11c), else plain. 214 has another class if a music game manager exists (0x48a118). **So `<make BowlingManager>` and `<make MusicGameManager>` must come before the `<chrmake>`**, as they do in the scripts.
The player is whoever has a player's mind (ids 1 to 10): the mind's start (0x3392c0) puts its character into world+0xa8, its stop (0x339380) clears it.
anm: set = anm; below 10 with clip base 0, from 10 on base 200 (0x2f45b0); for Evas from 10 on also vt+0x110(chr, 0).

Classes made (type by number: 1 to 9 person 4, 101 to 112 Eva 5, 201 to 219 angel 6 except where the class says other, 301 to 337 object 3, 4xx effect 2):

| n | constructor or vtable |
|---|---|
| 1 | 0x31ab90 (vt 485cd0), penpen 0x31bb60 (485ef0) |
| 2 | vt 4842e0 (update 0x30c4d0) |
| 4 / 5 / 6 | vt 485550 / 486000 / 0x31aeb0 (485de0); 3, 7 to 9: vt 483520 |
| 101 | fork 0x310c10 (484e80), vspiano vt 4832c0, tutorial vt 484d60, bacillus vt 4847c0, sword 0x3108c0 (484c40), katsuragi 0x3106f0 (484b20), otsufinal vt 484a00, bowling 0x310030 (4848e0), else 0x2fe7a0 (4838f0) |
| 102, 103, 104 | vt 4833e0; deadbody vt 4831a0; 103 weightmax 0x311a90 |
| 105 / 106 / 107 | 0x3110c0 (484fa0) / vt 485200 / 0x312230 |
| 201 | 0x31d460 |
| 202 to 207 / 208 to 212 | 0x314eb0 / 0x3151c0 |
| 213 / 214 | 0x315900 (485b10) / 0x31c4e0 (486330), in the music game 0x31cb10 (486220) |
| 217 / 218 / 219 | 0x30cc30 (484420) / 0x312e20 (485440) / 0x313760 (485660) |
| 301 / 302 / 303 | 0x3168a0 / 0x30e210 / 0x30ea00 (4845a0) |
| 311, 312, 313, 315 | 0x31bfc0 (486110) |
| other 3xx | 0x2fed70, or vt 483f50 if its chrparam record (0x351a60) has a value > 0 at +0x64 |

### 3.3 `<chrmani id=>`
Current character, type >= 4 (else dropped). New mind by 0x300640, put in by 0x2dda90(chr, mind, 1), then **mindOff (+0x254) = 1**. The character therefore stands still until `<battlebegin>` or the end of the script.

| id | mind | id | mind |
|---|---|---|---|
| 1, 2 | 0x3391c0 (vt 4874e0) player | 107 | 0x326cc0 (486bb0) sound angel |
| 3 | vt 4875e0 player at the piano | 108 | 0x329700 (486d90) bowling pin |
| 4 | 0x33aff0 (487650) music game | 109 | 0x330aa0 (4870a0) Kaworu |
| 5 | 0x33b250 (4876c0) bowling | 110 | 0x322d50 (486960) striped angel |
| 6 | vt 487920 in the LCL | 111 | 0x329160 (486cd0) |
| 7 | 0x33a620 (487550) tutorial | 112 | 0x32b0a0 (486f80) bacillus |
| 8 | 0x33bdb0 (487800) bacillus | 113 | 0x32ed30 (487010) Penpen |
| 9 | 0x33cf60 (4878b0) catch Penpen | 114 | 0x32a4b0 (486e20) Eva 02 |
| 10 | 0x33bbd0 (487770) sword | 115 | 0x32e3d0 (486ec0) helper in 13 |
| 101 | 0x31fc70 (486730) | 116 | 0x331f10 (4871f0) chr 218 |
| 102 | 0x322700 (486860) Rei in 1 | 117 | 0x334d30 (487320) chr 106 |
| 103 | 0x321ee0 (4868d0) tentacle angel | 118 | 0x333420 (487130) helper in 16 |
| 104 | 0x325e20 (4869f0) helper in 4 | 119 | 0x336690 (487280) helper in 19, 20 |
| 105 | 0x327ab0 (486b20) helper in 5, 6 | 120 | 0x328970 (486c40) helper in 8 |
| 106 | 0x325330 (486a90) sound angel, music game | 121 | 0x336ef0 (487420) chr 107 |

### 3.4 Small ones for characters

| command | options, defaults | effect |
|---|---|---|
| `<battlebegin>` | | mindOff = 0 on all characters that are not hidden (corrected: 0x2fb760 leaves out those with +0xb6; the angel of fights 5 and 6 thinks from the end of the script on, 0x2eaa70). Nothing else, no wait |
| `<chrnodamage on/off>` | type >= 3 | noDamageFlag (+0x222): hits land and push, no points lost |
| `<chrsynchroratestop on/off>` | type 5 | vt+0x114(chr, on ? 0 : 1): the rate stands still |
| `<chrsynchrorate rate=D>` | type 5; without rate or negative: dropped | vt+0xe8(chr, 1, rate * 0.01): rate set, 120 = 1.2 |
| `<chrmove x= y= z= r=16 run nowait>` | integers, missing = present position | walks there (0x339030), waits without `nowait`; r = distance that counts as there |
| `<chrcolor r= g= b= a=>` | decimals, 1 | colour of the model (0x2a4930, 0x29bde0) |
| `<chrfog on/off>` | | whether fog touches it (0x2f5650) |

### 3.5 Camera (the camera itself: camera reader)

| command | effect |
|---|---|
| `<camrail n= comp=60 zshift>` | 0x2e2190: the rail camera of the place follows the first character n; comp >= 1 blends over that many f (0x2e23e0), 0 cuts; `zshift` sets the flag at rail+0x30 |
| `<camrail_inactive [n=K] [on/off]>` | default on; without n all rails (0x2f0610), n=K only rail K-1. 4/start: all inactive, then number 4 active |
| `<cammode LCL>` | 0x2e2830: camera of fight 15 |
| `<cammode chrlock>` / `chrunlock` | 0x2ea770: lock on to the current character / undo. No reachable fight |
| `<camchr n= comp=60 final>` | 0x2e2090, with `final` 0x2e2110 (fight 20) |

`<camrail n=101 ...>` in 14/start comes before any character and names one that never exists there: the rail camera is set, but has nobody to follow until the later `<camrail n=001 comp=40 zshift>` (0x2ead70: the character is only stored if it is found).

### 3.6 `<point x= y= z=>`, `<point set=NAME>`
Three decimals, all needed, in this order. Points gather in the runner; `set` stores them under NAME in the scene (+0x54) and starts a new list; empty list or no scene: dropped. Read by 0x2e9170(scene, NAME). Fight 2: StripeRoute0, StripeRoute1 (6 points each), StripeSuckPoint, BuildingPoint (7 each), ImpossibleMovePoint, ReturnPoint (3 each).

### 3.7 `<make X>`

| X | object | needs |
|---|---|---|
| Talk | 0x344570 window 008; an existing one is kept; also given to the voice manager | |
| Gauge / GaugeBasillus | 0x3436c0(w, 0) / (w, 1) window 009 | |
| Radar | 0x347550 | |
| Continuation | 0x346870 | |
| AnalogStick / AnalogStick2 | 0x342d00 with 0x2f0410 / 0x2f03e0 | |
| BowlingWindow | 0x346260 | |
| BowlingManager | 0x33d670, data 0x48a11c, no window | after the pins 303 and the ball 302 are made, before 101 is made |
| MusicGameManager | 0x3408b0, data 0x48a118 | before 214 is made |

Windows: the script waits until the files are there, then the window opens. All others: dropped.

### 3.8 `<note LEVER SOUND LENGTH>`, `<note end>`
Only with a music game manager. Appends {lever, frames, sound}:
```
before = total; total = before + LENGTH * 40.449438202247194  // double, data constant 0x4044398730e61cc4 = 3600/89: a beat at 89 per minute
frames = trunc(total - before)                                // 1, 2, 3, 4 beats = 40, 80, 121, 161
```
`end` hands the list over (0x3412e0): 16 bytes each {lever, sound, float frames, float start}, start = sum of the frames before. The rest belongs to the music game reader.

### 3.9 `<pausehelp TEXT>`
Stores the text at scene+0x114, `/` = new line. The last one counts, it stays for the whole fight.

### 3.10 `<talk ...>` (window: hud reader; here what scripts and rules see)
Only the first option counts, words are case-sensitive (`<talk Delete>` in 002/005 is typed as a text).

| option | effect |
|---|---|
| `x= y=` | position |
| `show`, `show2`, `hide`, `hide2` | 0x345950(w, on, second, 0): band and picture come or go |
| `chr N` | picture 0x345530(w, N, 1): 1 and up = that picture, 0 and -1 = the band without a picture (layout 0x346070(w, 1)); -1 also counts as `second` when shown and closes and opens a band that is up. In the scripts 0 is Shinji, 1 Misato, 5 the bridge (voice sgr2000003). Sets w+0xdd = 1: the script holds the window (5.3) until its closing animation is over |
| `voicewait=D` | the next `talk wait` stays D f after the text is complete (w+0x88), instead of cmn[0x100] = 90 |
| `wait` | holds the script until 0x345a90(w) |
| `clear` | takes the centre text away |
| `delete` | window closes |
| `TEXT` | types the text, one letter every 6 f (corrected: the counter is set to cmn[0xf0] = 5, counted down in the same step and the next letter comes when it is below 0; a full-width blank takes 1 f: 0x344a80, 0x345320), each fades in by cmn[0xf4] = 0.1 per f |
| `TEXT text` | centre text (big, over a darkened picture), `/` = new line |

`talk wait` (0x345a90), by w+0x64:
```
0 rest, 3 parked:        done
1 typing:                all letters out and fully visible, then the delay (voicewait or 90), counted down in dt by this test itself; done once
2 centre text:           done when it is gone
4 opening, 5 closing:    not done
```
Centre text (0x345c30, 0x344a80), in f:
```
state 5 first, always: the closing time of the band (w+0x7c) runs out, then one step more       // 0x345c30
  (added, oracle: w+0x78, opening = 85 exactly, w+0x7c, closing = 69.99999237: clip lengths in seconds, frames * float(1/60), added as single floats cut toward 0, times 60 (0x3448f0).
  So closing takes 69 steps, not 70. A script that an event opens begins 2 steps later in the emulator than without loading time)
state 2:  THE FIGHT FREEZES: pause mask = 8 (0x346210); the text window itself runs on
  dark goes 0 -> cmn[0xf8] 0.5 by cmn[0xfc] 0.05 per f (10 f), then the text 0 -> 1 by 0.1 per f (10 f)
  meanwhile a clock of cmn[0x230] = 60 SECONDS runs; circle held (button 9) ends it at once
  then text -0.1 and dark -0.05 per f; when the text is gone it is deleted and the freeze ends (0x3457e0)
while a tutorial mind exists whose bit 2 is not set (texts 1 to 3) it is parked instead: only the dark fades; when it is gone the freeze ends (0x345870),
  the text stays at full strength and its y grows by cmn[0x104] = 5.5 per f to cmn[0x108] = 220, state 3; `talk clear` (0x346040) fades it out later
```
So a player normally reads the centre text and presses circle; without that the fight stands still for a minute. In the freeze scripts, characters, camera and events rest (section 2); music and voices go on.

### 3.11 `<btlstate ...>` (0x2bda40 at 0x477cc0)
Carries points over from one fight to the next. Mode in data 0x48a130, object in data 0x48a018.

| word | where | effect |
|---|---|---|
| `mode_sound` | only outside a battle scene (adv/05/13:385) | mode 2 |
| `mode_bowling` | only outside a battle scene (adv/06/06:218) | mode 1 |
| `capture`, `restore` | only in a battle scene that has the object | see below |
| `delete` | only in a battle scene | mode 0; the object goes with the scene |

Every battle scene (cutscenes too) makes the object if a mode is set and none exists (0x2e80c0); its hp are -1 = empty.

| | mode 1, bowling (vt 4841a0) | mode 2, sound angel (vt 484180) |
|---|---|---|
| capture | 0x30a890: 101: hp, sync rate (vt+0xe0), +0x2c8; bowling manager +0x244 | 0x30a9d0: 101: hp, sync rate, +0x2c8, position; 104: hp, position |
| restore, only if hp >= 0 | 0x30a910: hp, fraction of hp (stats+0x10) = 0, rate (+0x2c4), +0x2c8, manager by 0x33d8d0; then hp = -1 | 0x30aab0: the same and setPosition for both; then hp = -1 |

Used: 5 captures, 6 restores, 6 deletes. 10 captures, 21 restores and captures, 11 restores and deletes. The cutscenes between (202, 308, 307) keep the object. `restore` in 6 stands before 214 is made, which starts with full points (3).

### 3.12 Names in the task's list that are not commands of their own
`chrlock`, `chrunlock`: words of `<cammode>`. `voicewait`: word of `<talk>`; `<VoiceWait>`: a condition. `timerreset`, `timerwait`, `syncrate`, `advwin`, `3devent`: as in cutscenes (CC), not used by any reachable fight script.

## 4. Conditions (0x2f0920 parses, tests are vt+0xc)

### 4.1 Parsing
Tokens: `<L>` open bracket, `<R>` close, `<and>`, `<or>`, conditions. Binding (data 0x478d78, 0x478d80): `and` stronger than `or`. A bad expression deletes the event. Unknown words inside an event are dropped and the event stays open. The word `<cond>` is a constant true. Evaluation 0x2f2a80: the side written first is tested first, `and` stops at the first false, `or` at the first true. This matters only for tests with a memory (`RestTime`, `Tutorial`, `DamageCharacter`, `PullTwoFeeler`); in the scripts they stand alone or first.

### 4.2 Table

| condition | test | true when |
|---|---|---|
| `Always` | vt 482ca0 | always |
| `KillAllEnemy` | 0x305fd0 | every character of **type 6** (0x2fd150 compares chr+0x2c with 6, `enemy` does not matter) has finished dying (1.4). None left: true |
| `DieCharacter chr= id=` | 0x3063f0 | looked up once when parsed. Not there or deleted: true. Type <= 2: true. Else finished dying |
| `HPforUnder chr= id= percent=` | 0x306560 | hp / hpMax < percent * 0.01, strictly less; gone: false |
| `DamageCharacter chr= id=` | 0x3066b0 | type >= 4 was in state 0x10 (hurt) and has left it |
| `RestTime time=` | 0x306140 | time -= dt at every test; true at <= 0 |
| `DiePlayer` | 0x306170 | a player exists and has finished dying |
| `NotDiePlayer` | 0x3070e0 | a player exists and has no death object: false from the first moment of dying |
| `VoiceWait` | 0x3070a0 | voice manager exists and nobody speaks or types (busy(3) == 0, 5.3) |
| `CatchCharacter chr1= id1= chr2= id2=` | 0x306940 | chr2.holder == chr1 and chr1.state == 2 (hold). When true it calls 0x2e0d30(chr1, 0): holds on |
| `CatchCharacteDistanceNear chr1= chr2= distance=` | 0x306aa0 | distance of the two positions in 3D <= distance. No catching needed |
| `DownAllBowlingPin` | 0x306b30 | bowling manager +0x240 == 0 |
| `DownNotAllBowlingPin` | 0x306b60 | bowling manager +0x240 == 1: **the pins have come too far, a time limit** (section 8, managers) |
| `PullTwoFeeler` | 0x306b90, 0x316320 | count = arms of 213 (its two chr 301 at +0x2c8, +0x2cc) with hp 0 that no longer stick in Rei (corrected: bit 1 or 2 of 213+0x2e8 means "arm n sticks in Rei", held by the player or not: 0x3161c0 sets it, 0x316290 clears it). True at 2, once it has been seen at 0. An arm reaches 0 only by pulling: blows leave at least 1 (0x31a150), pulling takes cmn[0xb0] = 0.35 per step (0x3183c0) |
| `Tutorial` | 0x306ce0 | section 7 |
| `DieEva02WithSword type=` | 0x306fa0 | 105 finished dying and: type 0: +0x2cc < 1 (it starts at cmn[0x174] = 3 and is counted down by blows while held, 0x311410), type 1: hp < 1 (Eva 02 itself is broken) |

The words are spelled as here, `CatchCharacteDistanceNear` without its second r.

## 5. Sound in fights

### 5.1 Volumes (0x2b2920)
```
story set: voice n[15], music n[16], effects n[17];   fight set: voice n[18], music n[19], effects n[20];   each / 9 (0.11111111), defaults 9, 5, 5
fight set if a battle scene exists and sound+0x14c == 0
```
sound+0x14c is set by `<3devent start>` and `<advwin>`, so cutscenes (which are battle scenes, too) use the story set. Final volume = volume of the call * master (1) * volume of its kind (0x2b1700).

### 5.2 Sounds in space
`seplay` events with the 3D flag, and voices given a position (none seen), go through 0x2b22a0 / 0x2b2390 to 0x2b0d40 with near 1000 and far 5000 (constants 0x447a0000 and 0x459c4000 in the disassembly). Falloff (0x2607c8, sound library of RenderWare; roll-off factor listener+0x7c = 0 from 0x2aefa0):
```
gain(d) = d < 1000 ? 1 : d > 5000 ? 0 : (5000 - d) / 4000
```
Listener: position of the camera's node, with its look and up directions (0x2b2ab0, every frame). Pitch and roll do matter, it is the full axis. Left/right comes from the angle between the listener's right side and the direction to the sound: 0.5 - dot * 0.5 (0x2607c8); how that is spread over two speakers [U], a plain stereo panner is close. The library also has a Doppler shift (listener +0x80 = 1, +0x84 = 0.01, set in 0x2aefa0; 0x2607c8: factor 1 - v / 340 with v in m/s, cut at 150), but no caller seen gives a velocity; leave it out [I].

### 5.3 Speech of fighters: the voice manager (data 0x48a108; 0x2f2d70, update 0x2f2fe0)
One queue for all: a request is one voice and/or one line in the Talk window. **Without a Talk window nobody ever speaks** (0x2f36f0 refuses), so fights 3 and 21 are silent, 5 until its `<make Talk>`, 14 as well.

```
request(voice, text, kind, speaker, second, autohide) -> bool        // 0x2f36f0; kind 1 text, 2 voice, 3 both; 4, 5, 6 = the same but may interrupt
  no window, or the script holds the window (w+0xdd, set by `talk chr`, cleared when the window has closed): false
  kind != 2 and the band is up with a line that closes by itself (w+0x8c and +0x20): false
  a text (voice) is already waiting for kinds 1, 3 (2, 3): false
  kinds 1 to 3 and busy(kind, speaker): false
  store it; step = 0; true

busy(what, speaker):                                                   // 0x2f3910
  no window: 0
  what != text and a voice of the manager exists: another speaker -> 0; playing -> 1; else release it
  what == voice: 0
  the last thing said had no text, or w+0x64 == 0: 0
  the line closes by itself and is not closed yet (+0x20): 1
  typing (w+0x64 == 1) and read (3.10): 0, else 1
```
Update 0x2f2fe0, one stage per step: load the voice; picture (0x345530(w, speaker, 0)) and text are set, the band opens; the voice starts when the band is open (w+0x64 == 1); with autohide the band closes when the text is read. A voice alone starts as soon as it is loaded. If +0x6c is set, centre text 138 follows the closed band (once); +0x6d: centre text 139 at once. Both freeze the fight like every centre text.
Voices play flat (0x2b2390 without a position), with the voice volume. No new voice starts once the event list is done (0x2f2fe0). The line of a request ends after its letters plus 90 f (cmn[0x100]).

### 5.4 Who speaks when
Numbers = string table 0x352e90 (data 0x450df0); names are files of `audio/voice`. K = kind, S = speaker (picture), all with delay 0. (corrected: `second` and `autohide` were missing. Read from t1 and t2 at all calls of 0x2f36f0: every text has autohide = 1, but the first two of 0x31c850, 159 and 160, which have 0 at 0x31c8f4 and 0x31c940. `second` = 1 for the texts of S0, 0 for the others.) rnd = the shared random numbers (seed*0x19660d+0x3c6ef35f).

| who, function | when | voice | text | K S |
|---|---|---|---|---|
| Rei 2, 0x30c4d0 (fight 1) | 30, 60, 120, 150 s after the start, each once | 37 rei0010006 | | 2 |
| | she dies | 38 rei2001024 | | 2 |
| mind 102, 0x3229c0 | Rei is hit | 36 rei2001021 | | 2 |
| Shinji 1, 0x31ace0 takeHit | the first three that are accepted by the manager | 34, 35, 36 rei2000002, rei2000003, rei2001021: see note | | 2 |
| | later hits | 114 or 115 (rnd & 1): snj0150097b, snj0050479 | | 2 |
| Shinji 1, 0x31ac10 attack | every attack begun | 116 + rnd % 3: snj0050457, snj0150097a, snj0050484 | | 2 |
| angel 213, 0x315d80 | when it is ready | 137 sta0010003 | | 2 |
| 0x3161c0 | an arm sticks in Rei (again), after 137 was said (corrected: nothing to do with catching; it comes when the arm goes into its state STUCK, fight1.md 6.2) | 136 sta0010001 | | 2 |
| 0x316400 takeHit | 5th effective hit (result 1) on the body, not on an arm | | 31 ダメだ効いてない！, then centre text 138 | 1 S0 |
| | 10th hit on the body | | 32 殴ってもダメだ、別の方法でなんとかしないと！ | 4 S0 |
| sound angel 214 (music class), 0x31cf00 | it becomes solid (+0x2c4 1 -> 0), first two times | 45, 46 mst2000023, 24 | 39, 40 | 3 S1 |
| | it dissolves (+0x2c4 0 -> 1), every time | 49 or 50 rei2000004, 7 (rnd & 1) | 43 or 44 あっ・・・ えっ・・・ | 3 S3 |
| mind 106, 0x325a00 | begins its attack | 47 or 48 rei0010005, rei0050177 (rnd & 1) | 41 or 42 逃げて, 危ないっ | 3 S3 |
| mind 4, 0x33b160 | Shinji 6 is hit, hits 1, 2, 3 | 51 mst2000025, 52 rei2000008, 53 mst2000027 | 156 to 158 | 3 S1, S3, S1 |
| angel 214 with `soundevent`, 0x31c6c0, 0x31c850 (fight 5) | from the 5th hit of effect 403 (clip 1) on that is ignored (result 4) and that it is told of (corrected: at most one per wave and answer), as soon as nobody speaks | | 159, 160, 161 one after the other | 1 S-1 |
| mind 105, 0x327e40 (Rei in 5, 6) | 101 is thrown through the air (state 0x10, air 1), once per flight, chance 1 in 3 | 144 rei2000008 | 150 碇くん！ | 3 S3 |
| 0x3285e0 | further than 1500 from 101, once until back | | 111 + rnd(3) | 1 S-1 |
| helpers 118, 119, 0x321350 | the same as 105, chance 1 in 3 | even 145 ask0170004, odd 144 | even 151 シンジ！, odd 150 | 3 S4, S3 |
| 0x3218a0 | hit by 101 for the third time, the counter forgets after 300 f without a hit | 102: 143 ask2002000 or 142 ask2001062; 104: 141 rei1000002 or 140 rei2001033 | 149 or 148; 147 or 146 | 3 S4; S3 |
| mind 120, 0x328c40 (Asuka in 8) | hit by 101 for the third time | 152 + rnd(2) | 154 + same | 3 S4 |
| bowling throw, 0x3102d0 | Eva 01 throws the ball, i = rnd(5) | 126 + i snj0060235 to 239 | 131 + i | 3 S-1 |
| Eva 02 (105), 0x3112b0 | the blow that opens it (20 points or more collected, 0x311410, data 0x489ca4) | 57 ask0070038 | 55 今だ！　弐号機をつかまえて動きを封じないと！ | 2, 4 S0 |
| 0x311410 | a blow while held that is not rideAction 2 and leaves +0x2cc above 0 | | 54 よし、効いてる！ | 4 S0 |
| mind 114, 0x32a730 | attacks, only if nobody speaks | 59, 60 or 61 ask0070039, 42, 41 | | 2 |
| | the open time is over | 58 ask0070043 | | 2 |
| mind 10, 0x33bcd0 | 600 f after the player may move, once | | 56 まず弐号機の動きを何とかしないと・・・ | 4 S0 |
| Kaworu 4, 0x3132d0 | dialogue of 11 parts (below) | 62 to 72 | | 2 |
| Shinji 5, 0x31be40 | is hit and nobody speaks: guarded hit (result 3) / other | 73 snj02001029 / 74 snj02001030 | | 2 |
| Penpen, mind 113, 0x32f330 | after 60 f of strolling, if it is silent | 121 penext04 or 122 pen0140001 | | 2 S11 |
| 0x32f500 / 0x32f6a0 / 0x32f910 | beginning of three other states of the mind (enemies reader): sets a new goal / stops / its attack (state 0xd) begins | 123 / 124 / 125 penext01, 02, 03 | | 2 S11 |
| mind 9 (Shinji in 14), 0x33d130 | grabs while he **himself** walks (corrected: mind +0x38 is the owner, so it is Shinji's state that has to be 3; measured), only if nobody speaks | 119 snj0030044 | | 2 |
| 0x33d030 | a grab made while he was not walking (corrected, as above) has got hold of something | 120 snj0060122 | | 2 |

Note on Shinji 1: the code adds 0x22 to the count +0x2c4, so it is Rei's voice that answers the first three hits on Shinji. The count goes up only when the manager took the request.

Kaworu's dialogue (0x3132d0): counters +0x2c8 spoken, +0x2cc wanted. While spoken < wanted: a request for voice 62 + spoken in every step until it is taken, then spoken += 1 and one step of rest (+0x2d0). takeHit 0x3131b0 raises wanted: effective hits (result 1) 1 to 5 to 2, 4, 6, 8, 11. While something is open or still sounding (0x313290) and his hp < 2 a hit does nothing (returns 2), so the talk is always heard to its end before he can fall. His mind 109 uses the same test when the player's hp < 2 and steps instead of attacking (0x3313a0, 0x331730; enemies reader).
Voices: snj0150092, kwr0150025, snj93, kwr26, snj94, kwr27, snj95, kwr28, snj96, kwr29, snj0150097.

### 5.5 Numbers of effects
`n` of `<se>` and seplay (0x2b2760): below 1000 `aNNN`, 1000 to 1999 `bNNN` (battle_sfx), from 2000 `cNNN` (the five cello notes 2001 to 2005, in audio/sfx). Most come from the animations (.asd) and the parameter tables (boundSe). Fixed in the program: 1069 rolling ball, looped, 0.5 (0x30e390); in 3D (0x2f5d30(number, node position)): 1068 at the root of an arm of 213 every 300 to 450 f as long as the arm sticks in Rei, held or not (corrected: 0x3183c0), 1022 when it comes off (0x318e10), 1073 and 1074 in mind 8 (0x33c200), 1003 and 1013 in the bowling (0x33dee0, 0x33f660); 2000 + note (0x341bb0). `<se n=077 nowait vol=50>` = radio click before Misato speaks. Files 1002, 1021, 1024, 1049, 1051, 1052, 1057, 1058 do not exist.

### 5.6 Music
Only by the scripts: `bgm n vol=80`, no fade in (only 3 has time=60). The music game (4) has none until the Talk window is up and its waiting time is over: then bgm 13 at 0.5 (0x340db0), and that track's position is the clock of the game.

## 6. Pause

Opened at the end of the player's think 0x3393d0 (all player minds call it or have it as their think: 1, 2, 3, 4, 5, 6, 7, 8, 9, 10):
```
if START pressed this frame (button 0xe, +0x31): window 058 opens (0x346ae0), shown at once
```
So there is no pause before `<battlebegin>`, while the player has mindOff, is held by a script (0x12), dying or dead, after the end, nor in a centre text (the player does not think then).

```
show 0x346cf0:   if there is a pausehelp: window 059 under it, lines split at '/', 18 characters wide, wider for longer lines, at (320, 240, -10)
                 pause mask |= 8: characters, scripts, events, camera, effects, gauges, talk window stop
                 ALL sounds pause, music too (0x2afac0(all, all, pause))
                 filter over the picture, fades in over 30 f (0x3472a0)
                 a helper of order 9000 (0x3471e0) keeps 058 and 059 alive
update 0x3470b0: START, once the opening (25 f) is over -> 0x347130: mask &= ~8 at once, sounds go on, closing 20 f, filter back over 30 f (0x3474e0; 0x41f00000)
```
No other button does anything. There is no menu 012, no help 054, no log, no options, no title: those are opened by the story's controller 0x2ba520 only.
Pausehelp by fight: 1, 2, 4, 5 and 6 (same), 10, 21, 11, 12, 13, 14, 19, 20 have one; 3, 8, 15, 16 have none: only 058 "pause" appears.

## 7. The tutorial in fight 2

Eva 01 class `tutorial` and mind 7 (0x33a620) with four permission bits (+0x3c). Centre text number k (from 0) sets bit k at the moment it is parked or gone (0x344a80, 0x33a7b0).

| bit | allows (mind 7, vt 487550) |
|---|---|
| 0 | walk (+0x58, 0x33ab10), get up (+0x5c, 0x33abc0) |
| 1 | jump (+0x40, 0x33aa10), grab (+0x44, 0x33aa50) |
| 2 | punch (+0x34, 0x33a910), kick (+0x38, 0x33a950), blow with something in the hands (+0x48, 0x33aa90), guard (+0x60, 0x33aad0), technique 2 (+0x64, 0x33ab40), step (+0x68, 0x33ab80), kick in the air (+0x6c, 0x33a990) |
| always | wrestling (+0x4c, +0x50, +0x54: the normal functions) |
| 3 | lock-on (+0x2c, 0x33a8d0), cower (+0x3c, 0x33a9d0: state 6, slot 5; chr 101 has no such clip); the angel (mind 110: 0x3235a0, 0x3242a0) begins to act; the forbidden places are lifted |

Until bit 3: within 200 (xz) of an ImpossibleMovePoint i the player loses control and walks to ReturnPoint i until within 20 (0x33a840, 0x33aca0, 0x33ad30). Points and the control side: control.md 8.5.

| step | script | said (chr 1 = Misato) | centre text | done when (`Tutorial`, 0x306ce0) |
|---|---|---|---|---|
| 0 | 002/001, by `Always` right after the start | hello, "walk", "push further to run" | 左スティックで『移動』ができます | 101 is in state 3 (walk or run) for more than 1.0 s without a break |
| 1 | 002/002 | jump; grab is L2 and R2 | △ジャンプ / L2 R2 つかむ | at least one jump finished (state 7 or 8 entered and left) AND at least one grab seen (state 0xc), and the grab is over |
| 2 | 002/003 | punch, kick, sync rate, guard | □パンチ ×キック ○防御 / 回避 | at least one punch (last technique 0) AND one kick (1) AND one step finished (state 5 entered and left), and no attack running (state != 0xd) |
| 3 | 002/004 | lock-on, "good luck" | 死徒を倒せ！ (not parked, fades) | not by `Tutorial` (never true) |

Every later script begins with `talk clear`, `talk wait`: the parked text leaves first. 002/004 then does `<chrsel n=101><chrsynchroratestop off>` and registers the real events: `event s=002/005` on KillAllEnemy, `event lose` on DiePlayer. **Before that the player cannot lose**, and nothing hits him. 002/005 reports (chr 5, voice sgr2000003, "目標は完全に沈黙しました！"), then registers `event win` with `Always`: true in the next step.
The counters of a step start at 0 when its event is made; a step skipped by a set of higher bits does not occur, because each text sets one bit.

## 8. The 17 reachable fights

hp from chrparam.hpd (hpMax = hp). dr = damageRule: 0 points of the attack, 1 none, 2 every hit costs 1. "Player" is 101 with 100 points unless given. `id` only where scripts use it.

| fight | place, bgm | player: class, mind, camera | others: hp, dr; mind; side | made |
|---|---|---|---|---|
| 1 | 1, 15 | **1** Shinji hp 100 dr 0, mind 1, friend, camrail zshift | 213 tentacle angel hp 5 dr 1, mind 103, enemy (its two arms are chr 301, hp 100 each); 2 Rei hp 100 dr 1, mind 102, friend, loses 0.01 per frame (cmn[0xd4]) | Talk, Gauge |
| 2 | 2, 16 | tutorial, mind 7, camrail, rate stopped until step 3 | 201 hp 60 dr 0, mind 110, enemy; 314 x2, 315 x4, 305 to 310 | Gauge, Talk (001) |
| 3 | 3, 18 | intro with set 22, then vspiano, mind 3, camrail comp 40 zshift | 202 piano hp 1 dr 0, no mind, side 0; 304 desks x18 hp 1 | |
| 4 | 3, 13 later | **6** Shinji hp 3 dr 2, mind 4, camrail, only rail 4, fov 70 | 104 hp 100 dr 0, mind 104, friend; 214 **hp 20** dr 2, mind 106, enemy (corrected: chrparam says 3, but the class of the music game sets hp = hpMax = 20 in its first update, 0x31cbf0; seen in the emulator); 202; 304 x9 | MusicGameManager, Talk |
| 5 | 2, 16 | fork, mind 1, camrail, rate stopped | 104 hp 100 dr 0, mind 105, friend; 214 hp 3 dr 2, mind 107, enemy soundevent; props | Radar, Gauge, Talk late |
| 6 | 2, 16 | as 5, restored | 104 as 5, restored; 214 hp 3, mind 107, enemy; props | Radar, Gauge, Talk |
| 8 | 4, 18 | plain, mind 1, camrail zshift | 102 hp 100 dr 0, mind 120, friend, no damage; 208 id 0 to 3 friend, id 4 enemy, hp 6 dr 0, no minds | Talk |
| 10 | 2, 16 | bowling, mind 5, camrail | 303 id 1 to 10 hp 1 dr 1, mind 108, enemy; 317 (Eva 02 stuck in the ground) and 316 (the thing to find), both without map collision; 443 effect; props | BowlingManager, BowlingWindow, Gauge, Talk |
| 21 | 2, 16 | as 10, restored | 303 x10; 317; 443; props | BowlingManager, BowlingWindow, Gauge |
| 11 | 2, 16 | as 10, restored | 302 ball hp 1 dr 1; 303 x10; props | BowlingManager, BowlingWindow, Gauge, Talk |
| 12 | 6, 15 | sword, mind 10, camrail | 105 hp 350 dr 0, mind 114, enemy, slave 2 cap 5 add, trail; 104 anm 2 friend; 103 anm 2 weightmax friend; 336; 320 to 325 | Gauge, Talk |
| 13 | 6, 18 | bacillus, mind 8, camrail, fov 70 | 217 hp 20 dr 0, mind 112, enemy; 102, 104 hp 100, mind 115, friend; 103 anm 45 weightmax; 336, 327 to 334 | GaugeBasillus, AnalogStick, AnalogStick2, Continuation, Talk |
| 14 | 3, 18 | **1** hp 100, penpen, mind 9, side 0, camrail comp 40 zshift | 219 Penpen hp 100 dr 0, mind 113, side 0; 202; 304 x18 | Talk late |
| 15 | 7, 19 | **5** Shinji hp 8 dr 0, mind 6, side 0, camchr, cammode LCL, focus a 0.5 | 4 Kaworu id 1 hp 7 dr 0, mind 109, side 0 | Talk |
| 16 | 2, 15 | katsuragi, mind 1, camchr then camrail | 104, 102 hp 100, mind 118, friend, no damage; 218 hp 90 dr 0, mind 116, enemy, slave 2 cap 10 not; props | Gauge, Talk |
| 19 | 10, 20 | plain, mind 1, camchr, rate 120 | 106 hp 140 dr 0, mind 117, enemy, slave 2 cap 7 add, skin 3 hidden; 104, 102 mind 119, friend, no damage | Gauge, Talk |
| 20 | 12, 20 | otsufinal, mind 1, camchr final, rate 120 | 107 hp 160 dr 0, mind 121, enemy, slave 2 cap 6 add; 104, 102 as 19 | Gauge, Talk |

Rules and ways:

| fight | comes from | win | lose | won | lost |
|---|---|---|---|---|---|
| 1 | battle 101 | PullTwoFeeler or KillAllEnemy | DiePlayer or DieCharacter 2 (Rei's points run out after about 9901 f = 165.0 s: 0x2fb350 keeps the whole number and the fraction apart, she dies when less than 1 point is left. It counts from her creation, `<battlebegin>` does not matter) | n[12]=01001000 if 0, adv 01/02 | continue 1 (v snj020010064, 180) |
| 2 | battle 108 | KillAllEnemy, after the tutorial | DiePlayer, after the tutorial | adv 01/10 | **the same**, with n[10]=2 for cutscene 106 |
| 3 | battle 206 | KillAllEnemy (the piano is type 6) | DiePlayer | adv 05/10end: bad ending, plain gameover | the same |
| 4 | adv 05/12 | HPforUnder 214 50 and VoiceWait and NotDiePlayer: hp 20 must fall to 9, because 10 of 20 is not below 50 % (0x306560), so **11 hits** (corrected: was 2 hits with hp 3; 0x31cbf0) | DiePlayer and VoiceWait | adv 05/13 | continue 4 (rei2001059, 120) |
| 5 | battle 205 | HPforUnder 214 80: hp 3 -> 2, **1 hit** | DiePlayer or DieCharacter 104 | capture, battle 202 | continue 5 (snj020010064, 180) |
| 6 | battle 202 | DieCharacter 214 (3 hits) | DiePlayer or DieCharacter 104 | delete, adv 05/15 | **the same**, with n[10]=2 for cutscene 203 |
| 8 | adv 06/03 | DieCharacter 208 id 4 (the same character after it has become 209 to 212) | DiePlayer (only the blows of 102 can hurt him, 1 point each: fight08.md 5) or DieCharacter 102 (cannot lose points: never) | adv 06/04: bad ending, plain gameover | the same |
| 10 | battle 309 | CatchCharacter 101, 316 | DiePlayer or DownNotAllBowlingPin | capture, battle 308 | continue 10 (snj020010064, 120) |
| 21 | battle 308 | within 500 of 317 | as 10 | capture, battle 307 | continue **10** (snj020010064, 120) |
| 11 | battle 307 | DownAllBowlingPin | as 10 | delete, adv 06/07 | continue **10** (ask2001067, 180) |
| 12 | battle 408 | DieEva02WithSword 0 | DiePlayer or DieEva02WithSword 1 | battle 409 | continue 12 (snj02001059, 210) |
| 13 | battle 413 | KillAllEnemy (corrected: there is only the one ball. Mind 112 and the class of 217 make no others: 0x2f6ed0 is called by scripts, effects and the fork only) | DiePlayer | adv 07/09 | continue 13 (snj02001066, 180) |
| 14 | adv 14/01/02 | CatchCharacter 1, 219 | DiePlayer (corrected: never comes true by play. Penpen's charge 0x32f910 has no shapes that strike and goes through him: fight14.md 5) | adv 14/01/03 | the same |
| 15 | battle 504 | DieCharacter 4 | DiePlayer | battle 505 | the same |
| 16 | adv 16/04 | KillAllEnemy | DiePlayer | adv 16/05 | continue 16 (snj02001069, 180) |
| 19 | battle 509 | DieCharacter 106 | DiePlayer | battle 510 | continue 19 (kwr2000002, 300) |
| 20 | battle 510 | DieCharacter 107 | DiePlayer | adv 17/05 | continue 20 (kwr2000002, 300) |

In brackets: voice and wait after it. Fight 14 has one more event: after 5400 f (90 s) `014/001` gives a hint in three lines, once.
Dead or commented lines, not reachable: `<battle 13>` in adv/07/08 (no script leads there; 07/07 goes to battle 413, which goes to 13), `<battle 5>` in adv/05/13 (behind `<battle 205>`), `<battle 6>` in 05/14 and `<battle 15>` in 15/02 (inside `/* */`), 18 in 17/03, 19 in 17/04, 20 in 17/06 (scripts replaced by cutscenes). In 05/13 the order is `btlstate mode_sound`, `battle 205`, and 205 itself ends with `<battle 5>`.

### Managers in the rules only
- **BowlingManager** (0x33d670; start 0x33d790, update 0x33dcb0): its start collects the 303 (pins, in order) and the 302 (ball) made so far, so it must be made after them. +0x240 = result: -2 before the start, -1 open, 0 all pins down, 1 failed. Per step, only while -1:
```
if every pin has 'down' (pin +0x2f4): result = 0
if way > limit: result = 1                       // way +0x244, limit +0x24c = cmn[0x1d8] = 11000; stands after the first, so it wins a draw
always: way += speed * dt                        // +0x248 = cmn[0x1dc] = 0.5
```
  `way` is how far the pins have moved along the map's route "PinRoute" (0x33d8d0, 0x33d960). So **the bowling fights have a time limit: 11000 / 0.5 = 22000 f = 366.7 s**, and since `<btlstate>` carries `way` over, it is one limit for 10, 21 and 11 together. Once the result is 0 it stays.
- **MusicGameManager** (0x3408b0, update 0x340db0): decides when 214 is solid and can lose points (music game reader). It waits for the scene state "fight", its sounds and the Talk window, shows its window at (320, -160, 1000), has centre text 139 typed once (voice manager +0x6d), waits the length of its window's animation (in seconds) and until no music plays, then starts bgm 13 at 0.5. When fightOver closes its window it stops the music and its sound itself.

## 9. Names

New or worth repeating against names.md (its newer version has the first two and world +0xa8 already):

| what | name | |
|---|---|---|
| chr +0x254 u8 | mindOff | does not think. 1 by `<chrmani>` and by the end of the fight, 0 by `<battlebegin>` and by the end of any battle script |
| chr +0x222 u8 | noDamageFlag | `<chrnodamage>` |
| chr +0x2e side | | set only by `friend` and `enemy`; `player` does nothing |
| death +4, +5 | over, remove | |
| world +0xa8 | player | set by a player mind's start, not by scripts |
| data 0x48a118 / 0x48a11c | musicGame / bowling | the managers, not words of chrmake; the words are bits of 0x48a128 |
| data 0x48a130 / 0x48a018 | carryMode / carry | `<btlstate>` |
| data 0x48a0f4 | particles | the .ptd loader (0x352650) |
| data 0x48a12c | tutorial | mind 7 itself, not mind + 0x38 (corrected: 0x33a620, 0x344a80): +0x3c pointer to the four permission bits (section 7), +0x4c number of the centre text (starts at -1, +1 with each one: 0x344a80), +0x50 gait, +0x51 last technique, +0x52 walking back |
| data 0x48a044 +0x1c | pauseMask | object rests if ((mask OR 6) AND object.pauseBits) != 0 (+0x16, default 8; 0x26b5d0) |

## 10. What has to change in the JS

`story.mjs`
1. Split the script state (script, pos, stack, waits, yielded, blocks, timer, current character, open event, points, notes) out of Story into a runner class; Story keeps one runner for the adventure and a list for battle scenes. Commands get (story, runner).
2. `fight(id)`: replace the automatic win: `inCutscene`/scene = id, n[11]=id, n[10]=0, clear the scene, run `NNN/start` in a runner; then the event list each step before the runners. Keep the automatic win behind a list of fights that are not built yet.
3. No return position for ids below 100; end of file in end.txt without a way out: title.
4. Order of a step: scene (loading, events, syncrate), runners oldest first, voice manager and Talk, world, windows.
5. fightOver, unlocking at the end of each battle runner, reset of n[3], n[4], n[6], n[30..38], f[800..805] at each open (exists in part).
6. pauseMask: `pause()` for START and `freeze` for the centre text; both stop runners, events and world, the first also all audio. `Silence` and the page's audio need `pauseAll()` / `resumeAll()`.
7. `gameover`: `{type: 'gameover', continueWith}` as a request with yes and no; yes calls `fight(N)` with all variables kept; title otherwise. Effects fade by 0.01 per step.
8. carry object for `<btlstate>` surviving scenes, in saves not needed (no saving in fights).
9. Two volume sets: fight set (n[18] to n[20]) while a fight runs. Effects with a position get the gain of 5.2.
10. The texts and voice names of 5.4 come from the program file, which the rewrite does not read yet: section 11.

`commands.mjs`: `btlstate` (now empty), `gameover continue=`, `battle` below 100.

`cutscene-commands.mjs`: new: event (with conditions as own small module), battlebegin, point, note, pausehelp, camrail, camrail_inactive, cammode, chrnodamage, chrsynchrorate, chrsynchroratestop, chrmove, chrcolor, chrfog. Changed: chrmake (side and class words go to the world, manager check), chrmani (real minds in fights; cutscene 413's stays empty), make (all of 3.7), talk (`voicewait`, `TEXT text`, typing time so that `wait` waits for the letters, chr -1), camrail with zshift. An open event sends every command to the condition reader.

New modules (proposal): `engine/fight.mjs` (scene, event list, result, carry), `engine/conditions.mjs`, `engine/speech.mjs` (5.3).

## 11. The string table of the program (0x352e90)

`string(id)`: id < 164 ? pointer at 0x450df0 + 4 * id : the string at 0x47ad68. The program file is `disc/SLPM_665.74` (ELF, one loaded segment: file offset = address - 0x100000 + 0x80, so the table is at 0x350e70). Strings end with a zero byte, encoding cp932 [M, read this way].
No game data belongs in the code (R/PLAN.md), so read them from the user's own file. `$Q/work/rules/table.py FILE` prints ids 30 to 161 and shows the reading.

| ids | what |
|---|---|
| 31, 32, 39 to 44, 54 to 56 | lines of fighters (5.4) |
| 33 to 38, 45 to 53, 57 to 74, 114 to 130, 136, 137, 140 to 145, 152, 153 | names of voices (5.4) |
| 111 to 113, 131 to 135, 146 to 151, 154 to 161 | lines of fighters (5.4) |
| 138, 139 | centre texts: how to grab the arms of 213; how to play the cello |
| 162, 163 | the questions "continue?" and "back to the title?" |

## 12. Unknown

- What `vanish` 1 and 2 of props do in detail (death objects vt 0x483820, 0x4837e0): not read.
- How the sound library spreads left/right over two speakers.
- That f[-1] reads as 0 (heap header) and the order among runners of the same priority: inferred, not measured. All return 4000 (0x269810).
- Why the program starts a second end runner on a draw: no effect found.
- `<chrmove>`: it queues a goal {x, y, z, r, run} (0x339030, r = 16 if not given); how the walker follows it belongs to control/enemies.
