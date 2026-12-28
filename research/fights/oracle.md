# The oracle: the original's own code, running

Owner: reader "oracle". `p5/tools/emu/` runs the machine code of SLPM_665.74 in Node, from the first instruction on, without drawing, sound and input hardware. It answers "what does the original do here?" with numbers for every step. Nothing is translated by hand: scripts, minds, physics, clips, hits and camera are the program's own code and the disc's own files.

Marks: nothing = measured, **[I]** = inferred, **[U]** = unknown. Names of fields: `names.md`.

## 1. State

| step | works | checked example |
|---|---|---|
| 1 single functions | yes | `check.mjs numbers`: 0x27f8a0 with seed 5489 gives the published MT19937 numbers; 0x27e6e0, 0x27e3f0, 0x27f240, 0x135310 agree with `engine/matrix.mjs` in 1000 random cases (1.5e-5; 0.09 degrees; 1.3e-7; 3e-5) |
| 2 real files | yes | the program opens data01 to 03.dat itself and builds maps, characters, windows. `check.mjs fight`: hands and feet (bones 700, 701, 800, 801) of chr 1 and feet of chr 2 in 574 places of the running fight 1, against `formats/animation.mjs`: at most 0.0018 cm apart |
| 3 fights | yes, all 21 | each one ran from the start of the program through start.txt and 2500 steps with random input without a fault. That was before the last change of the stubs (drawing queue, section 4); since then 4, 5, 12 ran 1500 steps and the other 18 ran 400. The random input had no `start` in it. `check.mjs specs`: chr 101 runs 350 cm in 40 steps and jumps with 800, 900, 1000 N s / 180 kg (body.md 4.6, 4.8) |
| 4 beyond | mostly | end of a fight: `example.mjs` wins fight 1 with L2 (the player is put beside each feeler by hand and the girl's mind is off, or she knocks him down); end.txt opens at once and adv/01/02 63 steps later. A lost fight 12: end.txt 151 steps after the last hit, window 056 after another 335. Cutscenes 101, 201, 505 ran for 1500 steps |

Speed on this computer (it was busy with other work): 80 to 175 million instructions per second in small functions, 130 to 350 million per second in whole runs. Start of the program to the first step of a fight 3 to 7 s (fight 5: 11 s, it has a long start.txt); then 3 to 10 ms per step. 600 steps of fight 1: 5 to 8 s. Memory 230 to 300 MB. One process at a time.

## 2. The command line tool

```
cd p5/tools/emu
node trace.mjs FIGHT FRAMES [INPUTFILE] [--script] [--effects] [--seed=N] [--watch=2e06a0,30be30] [--log] > trace.jsonl
node compare.mjs trace.jsonl mine.jsonl [--pos=0.5] [--yaw=0.02] [--frame=0.5] [--vel=0.05] [--camera=1] [--most=20]
node check.mjs [numbers|fight|specs]        # tests of the tool itself, 15 s
node example.mjs                            # a fight driven from a program
```

In zsh write `2>file >file`, not `2>&1 >file |`.

**t.** t = 0 is the first step at whose end the scene is in its state "fight" (start.txt has ended, rules.md 1.2), t = 0 has no input. With `--script`, t = 0 is the first step of start.txt; use this for talk before the fight and for cutscenes (FIGHT may be 100 and up, they never reach "fight"). `frame` counts from the start of the program.

**Input file.** One rule per line, `#` starts a comment, later lines win:

```
1-60 ly=-1            # left stick up. Sticks lx ly rx ry: -1 to 1, right and down positive
70 square             # one step, full press
80-85 cross=0.8 L1    # pressure 0 to 1; "pressed" and "held" need more than 0.8 (control.md 2.2)
90-95 2: triangle     # controller 2
```
Names: lx ly rx ry left right up down triangle circle cross square L1 R1 L2 R2 L3 R3 start select. The value times 10000 is written where the poll 0x271570 would put it (a real stick reaches -9984 to 9906), so the conversion of the raw bytes is not tested by this tool.

**One line of the trace** (state after everything has moved, before drawing):

| field | what |
|---|---|
| phase | null (no battle scene), loading, script, fight (scene +0x18) |
| player | number of the character at world +0xa8 |
| chars[] | first the fighters (world +0x20), then the objects (+0x38), oldest first; `--effects` adds +0x50 and +0x68. The two feelers of 213 follow it although they are in no list |
| at, number, type, set, side | address in memory; +0x28, +0x2c, +0x2d, +0x2e |
| pos | place of the node, cm |
| yaw | atan2 of the node's +z axis: `chrrot y` in radians; the character looks along -z |
| hp, vel, contact | rec 0x08; body +0x20 (m/s), +0x64 (0 = in the air, else an address) |
| air, state, slot, next, then, stance, technique | names.md 2; next and then are [state, slot]; technique -1 = none |
| clip | motion: file number of the slot (table player +0x38), frame: player +0x70 * 60, speed: of the running entry * 60 |
| holder, held | number of the other character. Who holds a feeler has held = 213, not 301 |
| dying, mindOff | only there when true |
| sync | only chr 101: [shown, target] |
| camera | eye, target, roll, fov (the number of `<camprm fov=>`, not an angle of view), goal (rest, point, curves, blend, rail, chase, final, lcl, aim, ball), follow, lock |
| sound | how many voices and effects run, the music file and its place in seconds |
| calls | with `--watch`: calls of these functions since the last line: a0 to a3, f12, f13, return address |

Three things to know when comparing:
- In the step that starts a clip, slot and motion are already the new ones while `frame` and the pose are still those of the old clip. In the next steps frame is below 0: the blend (-6 to 0).
- `clip.motion` means nothing for clips of `<chranm>` (state 18, slot 0).
- Times that are sums of 1/60 end just below or above a whole number. With rounding to nearest instead of toward zero (section 5) single events move by one step, and after some hundred steps a mind may decide otherwise. So a rewrite in doubles agrees at best to one step per event; compare after short, set-up situations rather than after a minute of fighting.

**compare.mjs** pairs characters by number and order, compares only fields that both files have, prints the first difference of each kind and a table. A rewrite that writes `{ t, chars: [{ number, pos, yaw, hp, state, slot, clip: { frame } }], camera: { eye, target } }` per step can be compared as it is.

## 3. From a program

```js
import { load, Game } from './game.mjs';
import { record, describe, character, player, camera, position } from './record.mjs';
import { setPosition, setYaw, setHp, setMindOff, setSync, setSeed, request } from './drive.mjs';

const cpu = load();                         // only processor and program, for functions without files: 10 ms
cpu.setFloats(0x1800000, [0.1, 0.2, 0.3]);
cpu.call(0x27e6e0, { args: [0x1800100, 0x1800000, 3] });      // { v0, v1, v0high, f0 }; floats: [...] go to f12 and up
cpu.floats(0x1800100, 4);

const game = new Game({ seed: 1 });         // the whole program
game.toFight(8);                            // or toScript(n), or boot() and startFight(n)
const me = player(game.cpu);                // addresses stay valid while the character lives
for (let i = 0; i < 5; i++) setMindOff(game, character(game.cpu, 208, i));
const start = game.save();                  // 9 ms, 33 MB each; restore gives exactly the same run again (tested)
setSync(game, me, 0.8);
game.pad = { triangle: 1 };
game.frame();
request(game, me, 'attack', 1);             // names.md 5; 0 = refused
game.restore(start);
```

- `cpu`: `u8 s8 u16 s16 u32 s32 f32 floats string` and `setU8 setU16 setU32 setF32 setFloats setString`; addresses as in the specs.
- `cpu.hook(address, fn)` replaces a function: `fn(cpu)`, arguments with `cpu.arg(n)`, `cpu.farg(n)`, the returned number goes to v0. `cpu.watch(address, fn)` only looks on before the function runs (also on hooked ones). `cpu.unhook(address)`. `cpu.onCall = fn` with `new Game({ traceCalls: true })` sees every call (slow). `cpu.stack()` lists return addresses found on the stack, for messages.
- Example, no luck in the fight: `cpu.hook(0x27f610, () => 0)` makes every `rand(n)` 0.
- `cpu.call` between two frames is safe for functions that do not wait for a file. It does not save the float registers, so do not call from inside a watch in the middle of float work.
- The functions of the vtables work the same way: `cpu.u32(cpu.u32(at + 0xc) + 0xa4)` is vt(0xa4).
- A `Fault` names the address; "bad address 0xf0 used at 0x344640" is a null pointer in the original's code.

## 4. What is replaced, and by what

| where | what happens instead |
|---|---|
| 0x27fc50 hardware set-up | only 0x27fda0 (heap), 0x12be90 (constructors), 0x279ec0 |
| 0x28d160 walk through the things to draw, once a frame from 0x26a5e0 | nothing is drawn, the step ends here; timer *(0x48a040) +0x24 = 1, +0x20 = 0, so dt = 1 always |
| 0x106508, 0x1066e8, 0x1058e8 calls to the second processor | the file server RTFS (0x525446; 1 start, 3 open, 4 close, 5 read, 6 seek) reads the disc's archives at once and calls 0x24a9c0 |
| kernel calls | threads by priority, semaphores, own clock (16667 us a frame) |
| 0x103818 DelayThread | waits on that clock, but not the pauses after each KB of a sound bank (0x26f6xx) |
| 0x10ffe0, 0x10fdc0, 0x10b9a0, 0x10ca08, 0x10cff8, 0x10d170, 0x10d3b0, 0x10cc40, 0x10c130, 0x105d60, 0x1058b8 | "fine" (disc ready, modules loaded, kernel patches) |
| 0x2714c0, 0x271570, 0x271b60 controller | two controllers that are always there; motors readable in `game.stubs.rumble` |
| 0x27f5c0 clock | the seed, 1 unless given |
| RenderWare Audio 0x20b2c0, 0x24c2b8 to 0x267510 (list in sound.mjs), 0x2b02d0 | a silent player: voices last as long as the .vag is long (its header has size and rate), music runs on, loops or ends by the .rws header |
| DMA, VIF, GIF registers | always finished; the drawing library's queue (0x222960 waits for it) is pushed on through its idle call at data 0x489958 |

Behind the constructors: `0x12be90` runs 134 functions listed at 0x47db40 to 0x47dd58. They fill in constants that are 0 in the file (0x479da0 = 2 is the version the .hpd files are checked against). Any tool that reads the file alone gets 0 there (fight-camera.md 0 has the list for the camera).

## 5. Limits

- **Floats.** Rounding toward zero, no infinity, no NaN, numbers below 1.2e-38 are 0, as the PS2 does [I: from general knowledge of the machine, no real console to compare with]. Known differences of the real one in the last bit of some multiplications and of division and roots are not copied. `new Game({ round: 'near' })` rounds to nearest: a quick test of how much a result hangs on it. In fight 8 with 1500 steps of random input the player was at most 0.05 cm off, but chr 102, a computer mind, struck one step apart and later chose another blow.
- **Time.** Every step is dt = 1. The real game drops to 30 pictures a second when it is slow (dt = 2) [I]; that never happens here. Loading takes no time except the loader's own pauses, so the length of "loading" says nothing about the console.
- **Voices** start in the step in which they are asked for; the console needs some moments for the disc.
- **Random numbers.** The console takes the seed from the clock: seconds * (minutes + hours), the digits read as they are in the chip, 1 if that is 0 (0x27f5c0). Here it is 1. The order of the numbers depends on everything drawn since the start.
- **Not run:** drawing (0x28d160 and behind), so nothing about colours, particles on screen, order of drawing; shadows and the like only as far as their update goes. Things that are worked out only while drawing keep old values; the world matrix of a bone must be asked for with 0x2146e0(frame) (see `check.mjs`). (Corrected, fight 16: this does change fights. On the console the start of drawing, 0x212e50, calls 0x218d70, which makes all world matrices anew that have been marked. Without it a moved effect sometimes struck one step early here: 440 in the step in which nobody had asked for its matrix. So call `cpu.call(0x218d70, { args: [] })` after every `game.frame()` when blows of moving effects are compared; `game.mjs` itself does not do it, to leave older numbers as they are.)
- **Not tested:** saving, options, the title menu, story scenes beyond the first 300 steps of adv/01/02. Tested: pause with `start` (nothing moves for 60 steps, then goes on).
- In fight 2 (tutorial) the player stands still at first: with the stick up and circle for 3 of every 40 steps he walks from step 1092, after the talk, when circle closes the centre text (control.md 8.5). With the stick alone he had not moved after 900 steps.

## 6. The parts

| file | what |
|---|---|
| compile.mjs, mmi.mjs | turn R5900 code into JavaScript functions, piece by piece when first reached: about 12,400 pieces in a fight. All about 190 kinds of instructions between 0x100000 and 0x35d000 are there; the program uses no VU0 programs |
| cpu.mjs | memory (32 MB, scratchpad, registers), running, calling, hooks |
| kernel.mjs, files.mjs, sound.mjs, stubs.mjs | section 4 |
| game.mjs, record.mjs, drive.mjs, input.mjs | section 3 |
| trace.mjs, compare.mjs, check.mjs, example.mjs | section 2 |

It needs `scratchpad/text.bin`, `scratchpad/funcs.json` and the folder `disc`; other places with ORACLE_ROOT and ORACLE_DISC. `check.mjs` also needs `next/rewrite`.

## 7. What it has already shown

Agreeing with the specs:
- body.md 4.6: run of 101 = 87.5 cm in 10 steps at clip speed 1, 105.9 at 1.21; 7: clip speed 1.21 just below sync 0.5 and 1 from 0.5 on; sync starts at 0.431, its target moves by 0.001 or not at all every 30 steps.
- body.md 4.8, 4.9: jump of 101 with sync 0.5: leaves the ground at 4.837 m/s, 123.3 cm high, 60 steps. With 0.3 and 0.8: 97.0 cm in 53 steps, 152.7 cm in 66.
- fight1.md 0: a feeler loses 100 points in 283 steps of pulling with two hands and comes out 60 steps after it reached 0. 213 then strikes the player who stands near her.
- rules.md 1.4, 1.6: order and times of a lost fight, no pause between the last condition and end.txt.
- fight-camera.md 1 (first 60 steps of every fight): rail goal in the fights 1 to 14, 16 and 21, LCL in 15, chase in 17 to 19, final in 20; fov 70 in 4 and 13.

Corrections:
- The random numbers are 0x27f700 (seed), 0x27f8a0 (next), 0x27f610 (below n), object *(0x48a048) +0x24. 0x2146e0, named in the task for the oracle, belongs to RenderWare: world matrix of a frame.
- 0x27e3f0(turn, angles, order) takes the turn first and the place for the result second; 0x27e6e0(turn, angles, order) has the result first.
- Close to 90 degrees around x, 0x27e3f0 makes errors of its own in y and z: up to 0.1 degrees at 89, 1.5 at worst in 1000 random cases.

## 8. Names

| what | name |
|---|---|
| 0x48a048 | random: +0x24 the Mersenne twister |
| 0x48a030 | soundManager: +0x80 the music stream, +0x84 its file |
| 0x48a038 | input: actions; pads fill +0x522 to +0x548 (rx ry lx ly, left right up down, triangle circle cross square, L1 R1 L2 R2, L3 R3 start select) |
| 0x48a040 | frameTimer: +0x24 vertical blanks since the last frame |
| 0x48a044 / 0x48a03c | updaters / drawers |
| 0x482c80 | scene change to a battle scene (0x1c bytes, number at +0x18, start vt +0xc) |
| sound object 0x16c bytes (0x2ad100) | +0x139 loops, +0x140 wave, +0x144 voice, +0x14c data, +0x150 size, 0 for both once handed over |
