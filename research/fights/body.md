# The body of a character in a fight

Owner: reader "body". Source: machine code of the PS2 program (addresses in brackets) and the data files. Names as in names.md. Everything here is read in the code or measured in the files unless it says "inferred" or "unknown".

Conventions

- Slots are DECIMAL here and equal the file number MMM of `chr/NNN/aSS/NNN_MMM.rp2`. `cmn[0x40]` is the value at BYTE offset 0x40 of cmnparam.hpd (section 8). `rec` is the chrparam record, `rec[0x34]` its byte offset.
- Units: cm for places, m/s for speeds of the mass point, kg, N, steps of 1/60 s. `dt` = 0x489c60 = steps in this frame (1 normally), `seconds` = 0x489c64 = dt / 60.
- A character looks along its own **-z**, +x is its right. `look(v)` (0x27fb80, then 0x27e6e0 order 3) is the rotation with euler x = -atan2(v.y, length(v.x, v.z)), y = atan2(v.x, v.z): it turns **+z** onto v. So "face T" is always written `look(me - T)`.
- "Upright": read the euler angles (order 3) of the rotation, set x and z to 0, set it back (0x27e3f0, 0x27e6e0, vt+0x28).
- `sync` in formulas = `vt(0xe4)`: 0.5 for everybody (0x2dff70) except chr 101, where it is the shown sync rate (section 7).

Not here: who asks for what (control.md, opponents), damage and hit tests in detail (combat.md), camera, HUD. Clip playing, blending and root motion: P/specs/animation.md.

## 1. Which class for which number

### 1.1 `<chrmake>` (end of 0x2ead70)

- Words that set a bit in 0x48a128, read by the factory and then set to 0: fork 1, vspiano 2, tutorial 4, bacillus 8, sword 0x10, katsuragi 0x20, otsufinal 0x40, penpen 0x80, deadbody 0x100, weightmax 0x200, CCharacter 0x400, soundevent 0x800.
- `friend` side 1, `enemy` side 2, written to +0x2e, only for types 4 and up. `player` has no effect: side stays 0. Two characters are friends only if both sides are not 0 and equal.
- `anm=S`: S > 0 selects set S (0x2f45b0(chr, set, offset), offset 200 if S >= 10). S >= 10 and type 5: vt+0x110(chr, 0), the clips no longer follow the sync rate.
- `slavenum`, `slavecap` (default 10), `slavetrans` (not 0, blend 1, add 2, sub 3, mul 4, invert 5): ghosts, 0x2f5730.
- The first `<chrmake>` of a type 4 or more puts a script mind on it (0x24 bytes, ctor 0x3389d0, vt 0x482d10). The same n and id again reuses the character.
- `load` sets bit 0x10 at +0x420 of the script object.
- 0x48a118 is the music game manager (ctor 0x3408b0), 0x48a11c the bowling manager (ctor 0x33d670). Both come from `<make ...>` words that stand BEFORE the `<chrmake>` in the script; the factory only asks whether they exist.

Other script words that act on the body: `<chrcol map=on|off>` +0x212 (off = 1), `move=` +0x211, `height=` +0x213 (type 3 and up); `<chrlink>` type 4 and up 0x2e03c0(chr, on): +0x275 = on, on empties the queue, off plays the current slot endless, speed 1, blend 0; `<chrmani id>` 0x300640; `<chrsynchroratestop on|off>` type 5 vt+0x114(chr, on ? 0 : 1); `<chrsynchrorate rate=N>` type 5 vt+0xe8(N * 0.01, chr, 1); `<chrnodamage on|off>` type 3 and up +0x222; `<chrsdw>` 0x30bac0; `<chrfog on>` 0x2f5650.

### 1.2 Factory 0x2f6ed0

First match wins. Size = bytes of the object. `P` person (type 4), `E` Eva (5), `A` angel (6), `O` object (3).

| number | condition | type, vt | ctor, size | what it is |
|---|---|---|---|---|
| any | CCharacter | 1, 0x483030 | 0x2f3a70, 0xb8 | simple: no body, only clips |
| 1 | penpen | P 0x485ef0 | 0x31bb60, 0x2c8 | other clips |
| 1 | else | P 0x485cd0 | 0x31ab90, 0x2c8 | messages |
| 101 | fork | E 0x484e80 | 0x310c10, 0x2e4 | carries the fork chr 402 |
| 101 | vspiano | E 0x4832c0 | 0x2fe7a0, 0x2e0 | slot 69 plays clip 507 |
| 101 | tutorial | E 0x484d60 | 0x2e0 | writes down what the player does |
| 101 | bacillus | E 0x4847c0 | 0x2e8 | other wrestling clips |
| 101 | sword | E 0x484c40 | 0x3108c0, 0x2e0 | other wrestling clips |
| 101 | katsuragi | E 0x484b20 | 0x3106f0, 0x2e0 | other wrestling clips |
| 101 | otsufinal | E 0x484a00 | 0x2e0 | other wrestling clips |
| 101 | 0x48a11c exists | E 0x4848e0 | 0x310030, 0x2e4 | bowling |
| 101 | else | E 0x4838f0 | 0x2fe7a0, 0x2e0 | Eva 01, sync rate |
| 214 | 0x48a118 does not exist | A 0x486330 | 0x31c4e0, 0x2f0 | |
| 214 | 0x48a118 exists | A 0x486220 | 0x31cb10, 0x310 | music game |
| 311 312 313 315 | | O 0x486110 | 0x31bfc0, 0x280 | signs that fall over |
| 208 to 212 | | A 0x485770 | 0x3151c0, 0x320 | becomes the next number |
| 202 to 207 | | A 0x4858b0 | 0x314eb0, 0x320 | becomes the next number |
| 107 | | E 0x485320 | 0x312230, 0x330 | flies |
| 5 | | P 0x486000 | 0x2c4 | messages |
| 106 | | E 0x485200 | 0x2cc | |
| 218 | | A 0x485440 | 0x312e20, 0x2cc | |
| 4 | | P 0x485550 | 0x2d4 | |
| 201 | | A 0x486550 | 0x31d460, 0x320 | |
| 105 | | E 0x484fa0 | 0x3110c0, 0x2dc | |
| 219 | | **P** 0x485660 | 0x313760, 0x2cc | |
| 217 | | A 0x484420 | 0x30cc30, 0x2d0 | the ball that bounces |
| 6 | | P 0x485de0 | 0x31aeb0, 0x2dc | |
| 303 | | A 0x4845a0 | 0x30ea00, 0x318 | bowling pin |
| 302 | | O 0x4846b0 | 0x30e210, 0x28c | bowling ball |
| 301 | | A 0x485c30 | 0x3168a0, 0x3a4 | arm of 213, own table after +0x80 |
| 213 | | A 0x485b10 | 0x315900, 0x2f0 | has two 301 |
| 2 | | P 0x4842e0 | 0x2d8 | second interface at +0x2c8, vt 0x4843f0 |
| 3 7 8 9 | | P 0x483520 | 0x2c4 | plain person |
| 10 to 112 | deadbody | O 0x4831a0 | 0x308b00, 0x288 | soft body (section 9) |
| 103 | weightmax | E 0x4850c0 | 0x311a90, 0x2c4 | cannot be moved |
| 10 to 112 | else | E 0x4833e0 | 0x2c4 | plain Eva |
| up to 219 | else | A 0x483090 | 0x2c4 | plain angel |
| 220 to 337 | rec springK > 0 | O 0x483f50 | 0x308b00, 0x288 | soft object |
| 220 to 337 | else | O 0x483a50 | 0x2fed70, 0x25c | plain object |
| 338 to 498 | | 2 | 0x2fdbf0, 0xe8 | effect |
| 499 and more | | 1, 0x483030 | 0x2f3a70, 0xb8 | simple |

Then +0x28 = number and vt(0x10) create. If create fails the object is deleted and the factory gives 0. `deadbody` therefore has no effect on 101, 105, 106 and 107, which are matched earlier.

### 1.3 What each class changes

Only differences to the plain person, Eva, angel (all three have the same functions, the base table 0x483520; Evas have two more entries, +0x110 and +0x114, empty in the plain one: 0x2f0860, 0x2f0730). `map` = vt(0x48), slot to clip number, applied when a set is loaded; "a->b" means slot a plays file b.

- **101** all variants: section 7. create 0x2fe840, update 0x2fe920, vt+0xdc/0xe0/0xe4 give the shown sync, +0xe8 0x2fecb0, +0xec 0x2fecd0, +0x110 0x2f8870, +0x114 0x2f8890.
  - vspiano map 0x2f8820: 69->507.
  - tutorial: vt+0xa8 0x310b10 gives [0x48a12c]+0x52 (1 = walk through others); vt+0x100 0x310a90 also writes the gait to [0x48a12c]+0x50; vt+0x104 0x310ad0 the technique to +0x51.
  - bacillus map 0x30fda0: 43->515, 47->516, 48->517, 90->518, 91->519, 102->520, 103->521, 104->522. vt+0x34 0x30fe30: after a hit on somebody who is not an Eva: +0x2e0 = 0; victim HP < 1: request state 1 with slot 104, nothing after it, and mind+0x130 = 1; else forceIdle.
  - otsufinal: setup 0x310570 stats.holdDistance = 200 (counts only while 101 itself is held, 4.10); map 0x3105b0: 100->533, 102->534, 101->535, 115->536.
  - sword map 0x3109e0: 100->523, 102->524, 116->510, 117->511, 105->525, 106->526, 107->527, 108->528.
  - katsuragi: setup 0x310810 stats.holdDistance = 200; map 0x310850: 105->532, 108->529, 109->530, 110->531.
  - fork: load 0x310d50 makes chr 402 at +0x2e0 and preloads 403; setup 0x310dc0 hangs it on bone 701 (player+0xd8); map 0x310e70: 60->501, 61->502, 55, 56 and 62 have none, slots 80 and above have none; onEvent 0x310ee0, event 1: value 1: if the fork's shapes with bit 0x8000 touch the map, effect 403 there; value 2: effect 403 with clip 2 at the fork.
  - bowling: load 0x310150 (chr 410), map 0x310440: 67->503, 68->504, 69->505, 70->506; update 0x310490 shows window object 0x346500 (+0x2e0) while it holds chr 302.
- **103 weightmax** (0x311a90, create 0x311bb0): weight -1, body fixed, +0x211 = +0x212 = 1; vt+0xa8 0x311c60: only chr 336 passes; vt+0xac gives 1.
- **105** (damage in combat.md, only the body here): vt+0xfc 0x311410: while held only rideAction 2 of the holder takes HP, every other damage goes from `catchesLeft` +0x2cc (start cmn[0x174] = 3, <= 0: vt+0x118), slots 48/49 for techniques 201/202. Not held: normal loss, and sum +0x2c8 grows; sum >= cmn[0x178] (15): +0x2d3 = 1, sum = 0, and **that same blow** opens it if its result is 1: stance 3 (idle slot 4), slot 47, +0x2c4 = 1 (corrected: not "the next hit". loseHp 0x311410 runs inside takeHit, and 0x3112b0 looks at +0x2d3 afterwards. Only if the blow was guarded a later one opens it. Seen with the oracle). The sum grows only while +0x2c4 = 0, not held and without super armour. The next hit after that closes it again: combat.md 3.3. getGrabbed 0x3116c0 works only with +0x2c4 = 1 and without super armour. Update 0x3118b0: after 300 steps without damage every 60 steps HP + 1 and sum - 1. Event 7 has its own version 0x311720 (section 6). Events 4 and 16 to 19 do nothing while dying with catches left.
- **106**: takeHit 0x311db0: HP fraction <= cmn[0x1b8] (0.3): 0x311e90 once (+0x2c4). vt+0xa8 0x311e40: walks through chr 337 while +0x2c8 >= 0.
- **107**: update 0x312420: |velocity|^2 > 0.1: body drag +0x60 = 220. +0x2c6 = flying straight: 50 per step along +0x318 until the map is hit (0x301e40) or y <= 2. onEvent 0x312a10: event 1 value 2 starts, 3 ends that flight, 1 and 0 switch the ghosts (0x2a50b0, 0x3127b0). Event 23 is ignored while HP fraction > cmn[0x1ec] (0.3).
- **218**: update 0x312f40, onEvent 0x312ff0 (event 1 to +0x2c8), leaveState 0x3130a0 plays clip 2 of its effect chr 440 (+0x2c4).
- **219**: setup 0x313890 +0x214 = 1 (never stands on characters). map 0x313ac0: 2 and 102 -> 69. getGrabbed 0x3139d0 goes through its mind (0x32f250): stance 1, mind off, +0x2c6 = 1; from then on it takes the place of the holder's hands (0x2de850). touchesCharacter, touchesWall 0x313a30, 0x313a90 tell the mind. Event 1 to +0x2c7: particle 33 every step.
- **1** takeHit 0x31ace0, attack 0x31ac10: messages only. penpen: vt+0x100 0x31bcb0 keeps the gait in +0x2c4; map 0x31bd70: 1->501, 100->502, 102->503, 80->504, 82->505, 81->506, 90->507, 91->508, 92->509, 93->510.
- **4** takeHit 0x3131b0, update 0x3132d0; **5** takeHit 0x31be40: messages (rules.md).
- **6** update 0x31b060: turns its model by hand (0x31b0c0, uses the walk or step direction = slot - 10 or slot - 20) unless state 5, 14, 16, 17.
- **2**: neck object (section 4.12), +0x2cd = 2, +0x2ce = rand(2) + 1, update 0x30c4d0 loses cmn[0xd4] = 0.01 HP per step, looks at world+0xa8 when it is idle, nearer than cmn[0xe8] = 800 and within cmn[0xec] = 60 degrees. vt+0xd4 0x30c870: the other side never hits it. vt+0x104 0x30c7f0: techniques 0 to 2 refused with stance 3.
- **202 to 212**: die 0x314220: if number < last (vt+0x110: 207 or 212) only the dying clip, then the body turns into the next number (0x313d90, 0x3146b0, 0x314280): over 60 steps it fades, +0x28 + 1, new stats, clip 1. Else real death.
- **213**: its two arms chr 301 (+0x2c8, +0x2cc) are put on the nodes 101 and 102 every frame and updated by 213 itself (0x315d80). Techniques 1 and 3 need arm 2, 0 and 2 arm 1 (0x3166d0: there, not held, HP not 0).
- **214** plain: 0x31c820 hit only while +0x2c4 = 0. While clip 63 plays, it is gone (+0x211 = +0x2c4 = +0xb6 = 1), clip 62 brings it back.
- **201**: clip 1 endless as soon as it is set up; two more clip players at +0x2dc and +0x2f4 with own stats, numbers table 0x450530 = {201, 101, 216}: the shapes it takes. grabbed: getGrabbed 0x31eaf0. takeHit 0x31ea50: in slots 60 and 61 without a changed shape it first asks for slot 47. Update 0x31e730: shape 1 while held: both sides leave the hold (0x2e1460), waits cmn[0x248] = 50. (opponents)
- **217** the ball: (corrected: it has the ground step of all others, falls and stands) its three touch functions mirror its velocity: on a wall v' = mirror(v) * bounce(rec 0x1c = 0.5) * 0.7 (0x30d020); standing it turns round (180 degrees about y). With another character: impulse of a collision with both bounces (0x30d6f0), and takeHit(other, this, 0x100) on Evas while +0x2c9 = 1.
- **303 pin**: update 0x30ef10 tips the model bone 101 about the edge; takeHit 0x30f430 keeps the old force. **302 ball**: update 0x30e390 rolls the model bone 101: angle per step = speed * 1.6666666 / radius; stands at max(y, ground); sound 0x42d while speed >= 0.1; push 0x30e720 = force * 0.3 without y, at most 120, only from chr 101.
- **311 312 313 315**: push 0x31c170: 0.2 of the force, falls (setAir 1) and turns by 90 degrees about x in 20 steps (0x31c020: t += 0.05, slerp).

## 2. The object and its tables

Fields: names.md, section 2, is the list. Here only what needs more words.

- `+0xa0` = frame of the event block that is being fired. Copied from the event player (+0x28) by 0x2f6e40 before vt(0x50). Event 7 needs it.
- `+0xb3` set: removed (vt+0xc) by the update pass, before anything else.
- `+0x1e0` vec3 throwForce: set by event 13 on the held one, used by its vt(0xc8).
- `+0x1ec` vec3 foot offset (model space, from the shapes), `+0x1f8` ground point, `+0x208` what kind of ground (0 = map or nothing).
- `+0x228` = 60, counted down: no landing effect in the first second (0x30b4f0, 0x30c190). FLT_MAX is not counted.
- `+0x22c` hoverHeight: FLT_MAX = none. `+0x230` = 10, most it rises in one step.
- `+0x240` an own ground handler instead of 0x2f9b10 (0x2f96b0 at 0x2f974c): no class sets it, but the start of the BowlingManager does (0x33d790) for each 303 and the 302 (corrected; fight10.md 2).
- `+0x28c` time of the clip at the last commit, in frames (-1 none).
- constructor values that are not 0: technique 0xffff, clipSpeed 1, +0x28c -1, chainWait -1, chainWindow -1 (0x2dd850); bodyBits 0x10 after create (0x30af40).
- create 0x30af40: body mass = rec weight if > 0, else mass 1 and `fixed` (+0x6c) = 1; air radius = rec dragRadius / 100 m; air density and viscosity from the place (+0xe0, +0xe4). Root motion of the clips goes to `want` (+0x1d4).
- setup 0x30b100, 0x2dda30: shadow if rec shadow != 0 (0x308060); measure (vt 0xf0); `flyer` = rec flag bit 1, then setAir(2); idle request; mind start.
- measure 0x30b1d0: over all shapes with bit 0x100, sphere: height = max(centre.y + r - pos.y), radius = max(r + horizontal distance from pos); box: the same with its 8 corners.

The three tables: names.md, section 4. Full list of what is worth knowing (base = person, object = 0x483a50):

| vt | base | object | meaning |
|---|---|---|---|
| 0x0c | 0x2dd9f0 | 0x2f3e50 | remove from the world, tell everybody (vt 0x98) |
| 0x10 | 0x30af40 | same | create |
| 0x14 | 0x2ddd70 | 0x30b4f0 | update, order 5100 |
| 0x18 0x1c 0x20 | 0x2f4050 0x2b80a0 0x2dda30 | 0x2feee0 - 0x2fef40 | load, isLoading, setup. Objects play slot 1 endless from setup on |
| 0x24 | 0x2dfe80 | same | setPosition, also `want` |
| 0x28 | 0x2de530 | 0x2f07a0 | setRotation; the base also clears `turning` |
| 0x2c 0x30 | 0x2dffb0 0x2de570 | 0x2f87a0 0x2f87b0 | motion and technique record of the running attack; objects: those of the thrower |
| 0x34 | 0x2de580 | 0x2de520 | onHitGiven |
| 0x40 | | 0x2f87c0 | attacker changes the hit sound: objects take rec boundSe |
| 0x44 | 120 | 2 | clip count |
| 0x48 | same number | | clip for a slot |
| 0x4c | 0 | | 1 = wants its own copy of the record |
| 0x50 | 0x2defc0 | 0x30ba00 | onEvent |
| 0x54 | 0x2df5e0 | 0x2f5640 | changeSound: 1001 and 1002 (feet) become 0x42b if +0x236 (in water, set by the place, fight-camera.md), are left out if air != 0 |
| 0x84 | (0,1,0) | | contact normal |
| 0x88 0x8c 0x90 | rec 0x20, rec 0x24, 0.5 | same | static friction, sliding friction, bounce on the floor: always 0.5 (0x2791b0). rec 0x1c is used only against walls and characters by 217 and soft bodies |
| 0x94 | 0x2de0c0 | 0x30b7b0 | afterPhysics, order 6100 |
| 0x98 | 0x2de220 | 0x2feea0 | onRemoved(other): lets go of it, forgets it |
| 0xa4 | 0x2de2d0 | 0x2fefd0 | takeHit |
| 0xa8 0xac | 0 | 0, 0x2ff460 | touchesCharacter: not 0 = do not push; touchesWall: not 0 = stop the wall step |
| 0xb4 | (0,0,0) | | velocity for collisions (only 217 and soft bodies) |
| 0xb8 | 0x2dff10 | | centre |
| 0xbc | 0x2dfe20 | 0x2f87f0 | applyNode, then the held one's 0xc0 |
| 0xc0 | nothing | 0x2f8750 | followHolder: objects sit on the hand node |
| 0xc4 0xc8 | 0x2de940 0x2dea80 | 0x2ff160 0x2ff320 | getGrabbed, letGo |
| 0xcc | nothing | | limitHolder(delta): the held one may shorten the way (only 301/213: 0x316630) |
| 0xd0 | 0x2dff50 | | attack bits of this attacker that already hit me (hitMemory) |
| 0xd4 | 0x2df620 | 0x30c0a0 | ignoresHit |
| 0xd8 | +0x222 or +0x277 | 0x2f8800 | noDamage |
| 0xdc 0xe0 0xe4 | 0, 1.0, 0.5 | | sync for damage, for chains, for speed |
| 0xe8 0xec | nothing | | setSync(v, now), addSync(d, max) |
| 0xf0 0xf4 0xf8 0xfc | 0x30b1d0 0x2dfc80 0x2dedf0 0x30be30 | -, 0x2ff4f0, nothing, same | measure, die, timeFall, loseHp |
| 0x100 | 0x2e04c0 walk(dir, gait) | 0x2ff610 **push**(force, point) | same place, other meaning |
| 0x104 0x108 0x10c | 0x2e06a0 0x2e1690 0x2df6a0 | none | attack(n), clearThen, leaveState(old, new) |
| 0x110 0x114 | Evas only | | speedFollowsSync(on), syncRuns(on) |

## 3. One frame

| order | who | what |
|---|---|---|
| 4000 | script | may request clips, positions, minds |
| 5000 | clip players 0x288110 | time, blend, pose, root motion added to `want`, events -> vt(0x50) |
| 5100 | 0x2f94f0 | list = fighters, objects, effects (removed ones deleted, not ready ones left out); vt(0x14) of each; then the simple ones |
| 6000 | 0x279af0 | mass points of everybody (section 5.3) |
| 6100 | 0x2fb0a0 | vt(0x94) afterPhysics of fighters and objects |
| 6300 | 0x2f96b0 | a) shapes of all follow the bones; b) ground step 0x2f9b10 for each fighter and object, in list order; c) shadows 0x30b800; d) attacks: every A against every B (combat.md); e) effects as attackers |

Lists are in order of creation: new ones go to the end (0x2f92b0). 0x2f8c90 is not a pass but a destructor.

Update of a fighter, 0x2ddd70, in this order:

```
bodyUpdate()                      // 0x30b4f0, below
requestIdle()                     // 0x2e0450: every frame, the weakest request
wrestle()                         // 0x2deb10, only with holdType 2, section 4.10
if (mind && !mindOff && !scriptHold && !death) mind.think()     // vt 0x28
if (turning) turn()               // section 4.7
commit()                          // 0x2e00a0, section 4.3
if (neck) neck.update()           // 0x304b70
chain timers                      // section 4.9
if (noGrab > 0) noGrab -= dt
combo.update()                    // 0x2dfda0: if count != 0: timer -= dt; if <= 0 count = 0          (corrected: no trunc, sub.s and swc1 at 0x2dfdbc to 0x2dfdc8; the decompiler's casts are only its way to write a float into an int field)
```

Chr 101 does 0x2ddd70 first and then its sync rate (section 7).

bodyUpdate 0x30b4f0 (all types 3 and up):

```
sounds at bones (0x2f4af0); hitMemory: every entry's frames -= dt, gone at <= 0 (0x30c250)
if (fallPhase != 0)
  if (phaseFresh +0x220) phaseFresh = 0
  else if (fallPhase odd && velocity.y < 0) timeFall()          // vt 0xf8: the highest point is passed
if (flyer && !holder)
  if (air == 0 && flyerDown == 0) setAir(2)
  if (air == 2 && flyerDown == 0 && hoverHeight != FLT_MAX)
    want.y += min(0.1 * (hoverHeight - y), hoverStep)           // hoverStep +0x230 = 10; no lower limit
  if (flyerDown < 0) flyerDown += 1
while (dust >= 1) particle 4 at each of the 4 feet (x, z of the foot, y = ground, life 30), dust -= 1
if (+0x228 > 0 and not FLT_MAX) +0x228 -= dt
if (death) { if (!death.done) death.run(); if (death.remove) remove me }
```

afterPhysics 0x2de0c0:

```
if (turnFirst) { want = position; turnFirst = 0 }                 // the clip's step is lost
else if (held) { d = want - position; held.vt(0xcc)(d); want = position + d; dust += |way lost| / 30 }
want += body.moved; body.moved = 0                                // 0x30b7b0
```

So the way of one frame is: root motion of the clip (5000), plus holder rules (5100), plus the mass point (6100), then the ground step puts the character there (6300).

## 4. States

### 4.1 Who may interrupt whom

`canRequest(r)` 0x2e1600: `nextState < r && allowed[r * 19 + state]`, table 0x4501c0. A request that is granted only fills nextState, nextSlot, thenState, thenSlot; the change happens in `commit` of the same or the next frame. A later, stronger request of the same frame replaces it.

| r | request | from states |
|---|---|---|
| 1 | idle | 0 3 4 6 9 |
| 2 | hold, end of hold | 0 1 2 3 4 10 12 |
| 3 | walk | 0 1 3 6 9 |
| 4 | hold walk | 0 2 3 4 6 9 10 |
| 5 | step | 0 1 3 6 9 |
| 6 | cower | 0 1 3 6 |
| 7 | jump | 0 1 3 |
| 8 | hold jump | 0 2 4 |
| 9 | guard | 0 1 3 6 9 |
| 10 | hold guard | 0 2 10 |
| 11 | ride attack, shaking off | 0 2 4 |
| 12 | grab | 0 1 3 6 9 |
| 13 | attack | 0 1 3 6 7 9 |
| 14 | down | all but 15 17 18 |
| 15 | get up | 0 14 |
| 16 | hurt | all but 17 18 |
| 17 | dying | all but 17 18 |
| 18 | script | all |

Free states (0x2e15e0, table 0x478390): 0 1 3 4 9 10 18. Only then does the player's stick turn the body.

Consequences: hits interrupt everything except dying and script clips; a step, a jump and getting up cannot be cancelled by the player; an attack can only be started from idle, walk, cowering, guard, and from a jump (air attack).

### 4.2 Requests

`idleSlot = stance + 1`. "then idle" = thenState 1, thenSlot idleSlot: the clip runs once. "loop" = thenState 0, thenSlot 0. A missing clip (player+0x20[slot] == 0) makes the request fail, unless a fallback is given.

| state | function | condition | slot | after |
|---|---|---|---|---|
| 1 idle | 0x2e0450, forced 0x2e04a0 (no canRequest) | | idleSlot | loop |
| 2 hold | 0x2e0d30(force): force uses canRequest(16) | | 82, 102, 82 for holdType 1, 2, 3 (no check of the clip) | loop |
| 2 end of hold | 0x2e0db0: canRequest(2) or (nextState 2 and nextSlot 102); then 0x2e0e20 | | 81, 101, 81; missing: idle | then idle |
| 3 walk | 0x2e04c0(dir, gait) | | {10, 15, 30, 35}[gait] + dir; missing: gait 3 tries 1, 2 tries 0, 1 tries 0 | loop |
| 4 hold walk | 0x2e0ea0(dir, gait) | holdType 1 or 3 | gait 0, 1: 90 + dir; gait 2, 3: 95 + dir, missing 90 + dir | loop |
| 5 step | 0x2e05c0(dir, long) | | long 25 + dir, missing or not long 20 + dir | then idle |
| 6 cower | 0x2e0ad0, copy 0x33a2e0 | | 5 (only chr 1 has it) | loop |
| 7 jump | 0x2e0b40(p) | air != 1 | p 0: 50, 51. p 1: 51, 50. p 2: 52, 50 | then idle |
| 8 hold jump | 0x2e1050(p) | holdType 1, air != 1 | 86; p 2: 87, missing 86 | then state 2 slot 82 |
| 9 guard | 0x2e0c20 | | 6 | loop |
| 10 hold guard | 0x2e1140 | holdType 1 | 85 | loop |
| 11 ride attack | 0x2e11c0(a, n) | holdType 2 | a == 3: 105, else 115 + n | then idle; rideAction = a, technique = n + 200 |
| 11 throw | 0x2e0fc0, copy 0x33a470 | holdType 1, canRequest(11) | 88 | then idle. The clip's event 13 lets go with force |
| 12 grab | 0x2e0c90(type) | | 80, 100, 80 for type 1, 2, 3 | then idle; holdType = type |
| 13 attack | 0x2e06a0(n), 0x2e06f0(n) | | on the ground 60 + n, technique n; in state 7 or 8 only with air == 1: 55 + n, technique n + 100 | then idle |
| 14 down | from slot 42 or 108 | | 43 or 109 | loop, until getUp is asked |
| 15 get up | 0x2e0960 | | slot is 109: 110, else 44; missing: idle | then idle |
| 16 hurt | 0x2e07b0(size) gives the size used or 255 | | 1: 40, 41, 42. 2: 41, 42, 40. 3: 42, 41, 40 (first that exists). 4: 107 (no check) | 42: then state 14 slot 43. Others: then idle |
| 16 hurt at a part | 0x2e08d0(n) | | 47 + n | then idle |
| 16 ridden | 0x2e1290 | holdType 2, partner plays something | 108, see 4.10 | then state 14 slot 109 |
| 16 shaken off | 0x2e1460 | holdType 2, canRequest(11) | 106; missing: end of hold | then idle |
| 17 dying | 0x2e0a10 | | see 4.11 | |
| 18 script | 0x2e1550, no canRequest, at once | | clip of `<chranm>`, slot field = 0 | then idle |

The player's wrestling buttons are copies of 0x2e11c0: 0x33a480 (a 2, slot 115, technique 200), 0x33a490 (a 3, slot 105), for the sword 0x33bd60 (a 1, slot 116, technique 201), 0x33bd70 (a 1, slot 117, technique 202), 0x33bd80 (a 2, slot 115, technique 200). Requests that only one class makes (each with canRequest and a check of the clip unless noted):

| class | function | state, slot | after |
|---|---|---|---|
| bacillus | 0x30fb20 | 14, 43; +0x2e0 = 1 | 14, slot 47 |
| | 0x30fb90 | 15, 48 | 1, slot 91 |
| | 0x30fc30, 0x30fc70 (no canRequest) | 1, 91 or 90 | loop |
| | 0x30fcb0 (canRequest 16) | 13, 102 | 1, slot 103 |
| | 0x30fd20 | 13, 104; +0x2e0 = 0 | then idle |
| bowling | 0x3101b0 (no checks) | 2, 67 | 2, slot 68 |
| | 0x310260 (not while 67 runs) | 2, 68 | loop |
| | 0x3102d0 (canRequest 11) | 11, 69 | then idle |
| | 0x3103a0 (no clip: forceIdle) | 2, 70 | then idle |
| 2 | 0x30c970(part) | 16, 63 + part instead of 47 + part | then idle |
| 105 | 0x3112b0, 0x311410 | slots 47, 48, 49 (1.3) | |
| holder of 219 | 0x31bc80 (no checks), also mindOff = 1 | 2, 102 + stance | loop |

Directions: **0 forward (-z), 1 left (-x), 2 right (+x), 3 back (+z)** (measured in the root motion of the clips). Clips 14 (101 to 104), 34, 94, 99 (only 101), steps on the spot as a direction 4, exist but no code asks for them.

Gaits: 0 walk, 1 run, 2 weak walk, 3 weak run.

Techniques (section 5 of combat.md): motion id of the running slot + technique number find the attack record: 0x2fb400(stats, motionId, technique).

### 4.3 commit, 0x2e00a0

```
if (chainWait == 0 && state == 13 && nextState < 2)            // exactly 0, not -1
  forceIdle(); chainWait = chainWindow = -1
if (scriptHold) return                                         // (corrected: everything below is skipped, 0x2e0104 to 0x2e0324)
if (clip is over && queue empty && thenSlot != 0)
  nextState = thenState; nextSlot = thenSlot; clearThen()      // vt 0x108: thenState = thenSlot = 0
if (nextState != 0)
  if (nextState != state) { leaveState(state, nextState); state = nextState }   // vt 0x10c
  if (nextSlot != slot)
    loops = (thenSlot == 0) ? endless : 0
    if (thenSlot == 121) thenSlot = 0                          // play once and keep the last pose
    empty the queue
    add { slot nextSlot, speed clipSpeed, blend (slot 42 -> 43 ? 0 : 6), loops, start 0, end 0 }
    if (set < 10) use the attack record of the new slot, technique 0     // 0x2dfb00
    if (slot == 108) ridden = 0;  if (nextSlot == 108) ridden = 1        // +0x277, also only if set < 10
    lastTime = -1; slot = nextSlot
  nextState = nextSlot = 0
// speed of the running clip
f = clip time in frames
if (fallPhase != 0) { running.speed = fallSpeed / 60; lastTime = FLT_MAX }
else { if (lastTime >= 0 && f < lastTime) running.speed = clipSpeed / 60; lastTime = f }
```

- The same slot again changes nothing: a walk goes on, an attack cannot restart itself.
- A change of state without a change of slot does happen (idle clip as "nothing found").
- The last branch gives a looping clip its new speed only when it starts again: chr 101's sync rate changes the walk at the next loop, not in the middle.
- thenState and thenSlot belong to the request, they are written when it is made.
- (added) **When things happen after a button**, measured with the oracle: the request and the change of `state` fall in the step of the press (step 0). The clip appears in step 1 at frame -6 (the blend) and goes on by `speed` frames per step, in the blend too. Frame F, with its events, comes in step `1 + (F + 6) / speed`. So the first punch hits in step 34 at speed 1, a jump leaves the ground (frame 23) in step 30, and the invincibility of a dodge, frame 0 to 20, is there only from step 7 to 27. Events at frame -999 come in step 1.
- (added) The victim's points are gone in the step of the touch (order 6300). Its `state` changes in the next step, its clip one step later.
- (added) A clip that runs once keeps the speed with which it began, whatever sync does in the meantime.

### 4.4 leaveState(old, new), 0x2df6a0

Called before `state` changes, also by script clips and 0x2e1290.

```
if (old == 15) noGrab = 30
if (old == 12) { grabbing = 0; if (new != 2) holdType = 0 }
if (new == 12) grabbing = 1
P = holdType == 2 ? holder or held : none                       // wrestling partner
if (new is 16 or 17 and P)
  if (P.slot == 108)
    if (P.y - P.ground < 50) P.forceIdle()
    else if (P.hurt(3) == 3) P.push = (400 sin a, 500, 400 cos a), a = atan2(P.x - me.x, P.z - me.z)
  else if (my thenSlot != 108)
    if (P holds me) { P upright; P.endHold() 0x2e0db0; me.letGo(); links cut }
    else release()                                              // the block at the end, in any case
if (new == 11 && P)
  P.want = my position + direction to P * holdDistance (stats of the one who is held), at my height; P velocity 0
if (old in {2,4,8,10,11,12} && new not in that set) release()

release(): if (held) { me upright; held.letGo(); held.holder = 0; held = 0 };  holdType = 0
```

### 4.5 Idle and stance

- Idle clip: slot 1 normal, 2 hurt, 3 badly hurt, 4 special (stance 3: chr 2, 99, 105). There is no random idle or "bored" clip.
- setStance 0x2e0340(s): if changed: stance = s; if idle runs and nothing stronger waits, forceIdle; a waiting thenSlot 1 to 3 becomes s + 1.
- Who sets it: 0x300170, called by the minds: only if mind+0xa. mind+9 has bit 2 or 4 where the idle clip of stance 1 or 2 exists (control.md). f = HP / HP max. f < cmn[0x114] (0.1) and mind+9 & 4: 2. Else f < cmn[0x110] (0.3) and mind+9 & 2: 1. Else 0.

### 4.6 Walking and running

There is no speed or acceleration number: **the speed is the root motion of the clip** times clipSpeed, with a blend of 6 steps at each change (the glide while blending: animation.md). Way of each clip as cm / steps, direction 0, 1, 2, 3 (measured in set a01):

| chr | walk 10 to 13 | run 15 to 18 | weak walk 30 to 33 | weak run 35 to 38 | step 20 to 23 | long step 25 to 28 | hold walk 90 to 93 | hold, weak 95 to 98 |
|---|---|---|---|---|---|---|---|---|
| 1 | 150/60, 100/60, 100/60, 150/60 | 240/34, 200/40, 200/40, - |  |  | 100/34, 89/34, 89/33, 83/33 |  | -, 100/60, 100/60, 150/60 |  |
| 99 | 203/60, 152/60, 152/60, 203/60 | 254/40, 254/40, 254/40, - |  |  | 102/40, 102/40, 102/40, 127/46 |  |  |  |
| 101 | 200/66, 160/60, 160/60, 200/60 | 350/40, 300/40, 300/40, - | 150/100, -, -, 150/100 | 300/70, -, -, - | 280/45, 280/45, 280/45, 280/45 | 283/110, 330/90, 330/90, 300/110 | 190/66, 160/60, 160/60, 190/60 | 150/110, -, -, 150/100 |
| 102 | 200/60, 160/60, 160/60, 200/60 | 350/40, 300/41, 300/41, - |  |  | 280/45, all four |  |  |  |
| 103 | 200/66, 160/60, 160/60, 200/60 | 350/40, 300/41, 300/41, - |  |  | 280/45, all four |  |  |  |
| 104 | 200/60, 160/60, 160/60, 200/60 | 350/40, 300/41, 300/41, - |  |  | 280/45, all four |  |  |  |
| 105 | 150/90, 140/90, 140/90, 200/68 | 350/40, 300/40, 240/40, - |  |  | 300/52, 300/60, 300/60, - | -, -, -, 300/130 |  |  |
| 106 | 200/66, -, -, - | 350/40, -, -, - |  |  | 400/45, all four |  |  |  |
| 107 |  |  |  |  | 800/50, all four |  |  |  |
| 4 | 300/113, -, -, 300/113 | 500/113, 300/113, 300/113, - |  |  | -, 250/55, 250/55, 250/55 |  |  |  |
| 5 | 300/113, -, -, 300/95 | 600/112, 400/112, 400/112, - |  |  |  |  |  |  |
| 6 | 220/64, 150/65, 150/65, 280/70 |  |  |  | 300/65, 250/60, 250/60, 300/60 |  |  |  |
| 201 | 245/100, -, -, - | 800/71, -, -, - |  |  |  |  |  |  |
| 213 | 140/100, -, -, - |  |  |  |  |  |  |  |
| 214 | 400/160, 350/160, 350/160, 400/160 |  |  |  |  |  |  |  |
| 217 | 100/11, -, -, - |  |  |  |  |  |  |  |
| 218 | 180/70, -, -, 160/70 | 350/40, -, -, - |  |  |  |  |  |  |
| 219 | 35/60, -, -, - | 230/26, -, -, - |  |  |  |  |  |  |

Nobody has a clip for running backwards (18): the run falls back to walk 13. A missing sideways walk makes the request fail (the idle request of the same frame then wins).

Helpers used by the player and by all computer minds:

```
walk(dir)  0x3004c0: gait = sync < cmn[0x48] (0.4) ? 2 : 0
run(dir)   0x300560: gait = sync < cmn[0x48] (0.4) ? 3 : 1
           both: held ? holdWalk(dir, gait) : vt(0x100)(dir, gait)
step(dir)  0x300440: step(dir, long = sync >= cmn[0x44] (0.6))
guard()    0x300600: held ? holdGuard() : guard()
bigAttack  0x3003b0: attack(sync >= cmn[0x40] (0.6) ? 1 : 0)
```

Player, 0x33a4a0 (details in control.md): stick length L = 0: nothing. L < 0.9 walk, else run. No lock-on (or its flag +0x35 is set) and holding nobody: in a free state turnTo(look(stick direction in the world)), once, speed rec[0x34], and dir = 0. With lock-on: dir = the direction 0 to 3 of the stick to the opponent, and in a free state the mind turns to the opponent (its vt 0x30).

### 4.7 Turning

```
turnTo(speed, q, once)  0x2ddd10: faceTo = q; turning = once ? 1 : 2; turnSpeed = speed > 0 ? speed : rec[0x34]
turn()  in 0x2ddd70:
  a = 2 acos(w of conj(faceTo) * rotation); if (a > pi) a = 2 pi - a
  t = a > 0 ? min(turnSpeed * dt / a, 1) : 1
  rotation = slerp(rotation, faceTo, t)
  rest = the angle again, now between the new rotation and faceTo
  if (rest >= rec[0x38] * dt) turnFirst = 1
  if (turning == 1 || t >= 1) turning = 0
```

rec[0x34] = 10 degrees per step and rec[0x38] = 45 degrees for all 77 records. So half a turn takes 18 steps, and while more than 45 degrees are missing the feet stand still (root motion thrown away, afterPhysics). vt(0x28) setRotation ends any turning.

The same test runs every frame, so the feet are free again as soon as less than 45 degrees are left.

### 4.8 Steps and jumps

- Step (dash, dodge): state 5. The way is in the clip. Invincible from frame 0 to 20 (long step 0 to 40) by event 14 in the clips of 101 to 107; people (1, 99) have none.
- Clip 5 of chr 1 (cowering, state 6) is invincible all the time.
- jump, 0x300240(factor, v): `s = sync`

```
p, force = s < cmn[0x4c] (0.4) ? (2, cmn[0x148] = 800)
         : s < cmn[0x50] (0.7) ? (0, cmn[0x14c] = 900)
         :                       (1, cmn[0x150] = 1000)
if (!(held ? holdJump(p) : jump(p))) return 0
push = unit(v) * force * factor        // look(v) * (0, 0, force * factor)
```

  `push` is an impulse in N s, applied by event 11 when the clip leaves the ground: speed = push / mass, so 900 / 180 kg = 5 m/s for an Eva.

### 4.9 Falling and landing

Event 11 `fallparam(n, k0 .. k5)` stands in the clip where the body leaves the ground: k = frames of the clip: top of the flight, landing, top of the first bounce, second landing, ... n = bounces. Files: jump clips `0, 38, 56`: at frame 38 the body is at the top, at 56 it lands. Clip 42 (thrown): `2, 17, 31, 36, 43, 49, 56`, fired at frame -999 (at once).

```
event 11: fallKeys = k; body.force += push / seconds; push = 0; setAir(1); bounces = n; timeFall()
timeFall 0x2dedf0:                      // called at the start and at every top and bounce
  p = copy of the body (position, velocity), step dt = 1/60 s, with air drag and weight
  steps = 0
  if (fallPhase even) loop { step p; if (p.velocity.y < 0) break; steps++ }
  else                loop { if (p.y <= ground) break; step p; steps++ }   // looks first, then steps
  fallSpeed = fallKeys[fallPhase] - clipTime * 60          // frames of the clip still to go
                                        // (added: there are six keys and no test. Who is struck again in the air keeps his clip and bounces on: from the
                                        // seventh time on this reads what lies behind the keys: +0x2ac push x, y, z (the push of that blow, event 11 has not
                                        // used it), +0x2b8 chainWait, +0x2bc chainWindow, both -1. Measured in fight 20: the clip then runs forwards again
                                        // to its end instead of backwards, and with -1 its speed is (-1 - time) / steps)
  if (steps != 0) fallSpeed /= steps                       // = clip speed, set by commit
  if (fallPhase == 0) phaseFresh = 1
  fallPhase++
```

  So the clip is stretched to fit the flight, up and down separately.

setAir(s), 0x30b860, only if it changes:

- s = 1: no ground contact, weight on. s = 2: no contact, no weight, fallPhase = 0.
- s = 0: contact, weight on. If it was 1 (landing): |velocity.y| > cmn[0x244] (3 m/s): landing effect chr 436 at the centre, my rotation, scale radius / 60, only if +0x228 <= 0 (0x30c190). bounces == 0: velocity.y = 0, fallPhase = 0. Else bounces--, bounce(body) (the whole velocity mirrored at the floor, then all three axes * 0.5, 0x279050, vt 0x90); velocity.y > 0.1: contact off again, air stays 1, timeFall(); else bounces = 0, fallPhase = 0.
- Who calls it: the ground step (5.1), events 11, 12, setup of flyers.
- Walking over an edge also gives air = 1, but without event 11: fallPhase stays 0, the idle or walk clip simply goes on. **There is no falling state and no falling clip.**
- A landing does not end the jump clip: the clip ends by itself, then idle.

Gravity: weight = mass * -9.80665 N (0x278f70). Event 6 switches it.

### 4.10 Holding and wrestling

Grab hit and its rules: combat.md (0x2de6d0, 0x2de940, 0x30c040). Body side:

- Links: `A.held = B`, `B.holder = A`, holdType on A (and 2 on both for wrestling). Lifted things (type 1, 3) sit on the hand node (vt 0xc0).
- Which grab the player tries: 0x2fae60 puts him 50 cm forward for a moment and looks which character's shapes with bit 0x10 his shapes with bit 0x100 touch; the answer is that one's rec `caught`, 1 if there is nobody.
- getGrabbed 0x2de940 refuses: states 14, 15, 16, noGrab > 0, superArmor, death running, or 0x30c040 says no. Else holdType = the grabber's, rideAction = 0, distNow = horizontal distance of the two, hold requested by force (canRequest(16)), wrestling: mind.onWrestle (vt 0x24).
- letGo 0x2dea80 (fighters): upright, endHold.
- wrestle(), 0x2deb10, runs in both, every frame, holdType 2:

```
P = holder or held
if (P.rideAction == 3 && state != 16) shakenOff()        // 0x2e1460
else if (P.rideAction == 2 && state != 16) ridden()      // 0x2e1290
if (I have a holder H)
  request hold (not forced)
  faceTo = look(me - H), H.faceTo = that turned by 180 degrees about y; both: turning = 2, turnSpeed = 30 degrees per step
  distNow (+0x284) moves to MY stats.holdDistance (corrected: that of the one who is HELD, 0x2deb10; from rec[0x74]: 105 130, 107 200, 101, 106, 201, 218 160) by 10 * dt
  want = H position + horizontal direction (H to me) * distNow, y = H.y
```

- ridden, 0x2e1290: at once, no request: leaveState(state, 16), state 16, slot 108, clip started in time with the partner: start = partner.time * 60 + speed, speed = partner's speed, blend 0, loops 0 (start < 0: start 0, blend = -start); player time set to -1/60; thenState 14, thenSlot 109. `ridden` (+0x277) = 1: damage does not move it.
- Event 13 (caughtbreak) ends a hold from the clip, section 6.
- (added) Reference run, fight 19, 101 against 106, both upright, sync 1.195 (clip speed 1.155), button = step 0: L2 held: `held` set at step 39, both in slot 102 at 40, distance 130 then and 160 later. Square: 101 state 11 slot 115 in step 0, 106 state 16 slot 108 in step 1 with the same clip frame, let go and 14 HP in step 47, 106 state 14 slot 109 in step 103, 101 idle in step 106. Cross: 101 slot 105 and 106 slot 106 in step 0, free at once, no HP. Letting L2 go: slot 101, 106 free 29 steps later.

### 4.11 Hurt, down, get up, dying

- The size of the reaction comes from the attack record (tec+0x12), combat.md. 3 in the air. Size 3 (slot 42) keeps the impulse in `push` and turns the body at once so that it flies backwards; the clip's event 11 at frame -999 starts the flight. Others: impulse at once, without y.
- 42 -> 43 without blend, 43 loops. The minds ask for getUp (player: control.md). 108 -> 109 -> 110 likewise.
- die (vt 0xf4) 0x2dfc80: r = dying(), then a death object {owner, done, remove, r, timer}, run by 0x2fd1b0:

```
dying 0x2e0a10: not possible or slot is 42, 43, 108, 109: r = 0, nothing changes (it stays down)
                clip 45 exists: state 17, slot 45, thenSlot 121 (keep the last pose): r = 1
                else: state 17, idle clip, loops: r = 2
run: timer += dt; done = timer >= 600
     || r == 0 && state == 14
     || r == 1 && state == 17 && clip over && queue empty
     || r == 2 && state == 17
```

  `done` tells rules.md that the fall is finished. The object never removes a fighter. While death != 0 the mind does not think.

### 4.12 Neck

0xbc bytes at +0x24c, made by 0x2dfb90, only chr 2 has one. From bone 1001 upwards as many parents as neckShare (rec[0x50]) has values above 0 (3), shares 0.8, 0.1, 0.1. Each frame (0x304b70), two rounds: direction from the head bone to the target in the body's frame, yaw limited to neckLeft / neckRight (90, 90 degrees), pitch to neckUp / neckDown (60, 60), change against the last frame limited to neckSpeed (5 degrees per step), each bone turned by its share. Without a target the bones go back at neckSpeed / count.

## 5. Ground, walls, others

`R/engine/world.mjs`, class `Step`, already does 0x2f9b10; I compared it with the code and it agrees. Fields for fights that cutscenes do not need are marked (F).

### 5.1 Ground step 0x2f9b10, for one character

```
from = (position.x, want.y, position.z); way = want - from; moves = |way| > 0.1
repeat at most 20 times:
  others (only if I have shapes and !+0x211): place me at `want`; for each other fighter or object with shapes, ready, !+0x211
     skip if I do not move and the other moved more than 0.1
     my shapes 0x100 against its shapes 0x100; touching:
       (F) if (my vt(0xa8)(other) || other.vt(0xa8)(me)) skip        // (corrected: mine first, the other's only if mine gave 0: 0x2f9d9c to 0x2f9dc0)
       I move: a = -(a + sign(a) * 5 degrees) while touching: 5, -10, 15 ... kept from round to round
               try way turned by a about y, length * (1 - |a| / 90 degrees); |a| >= 90: want = from
       I stand: skip if the other is in the air and I am not; if my body is not fixed: add the unit vector away from it
     sum of those vectors > 0.1: go that way 3, 6, 9, 12 until free, then halve back until the step is < 0.1 (0x2fab40)
  ground (unless +0x213): ray down from the foot point (node matrix * +0x1ec):
     characters one may stand on: none if I have +0x214; if my +0x210 is set only those of type < 4, whatever their flags; else those with rec flag bit 0 (corrected: 0x2fa324 to 0x2fa35c); not my holder, held, or standing on me
     then the map (mask 0x200) from 50 above the foot; ground height = max(found, place+0xdc)
     ground = height + 2
     (F) air == 2: y = max(y, ground)
         else y > ground + 1: setAir(1)
         else setAir(0), y = ground
  walls (unless +0x212, or +0x211, which takes all shapes out of this function; corrected: 0x2f9be4, 0x2fa4ec): my shapes against the map; touching: (F) vt(0xac)() != 0: stop (corrected: asked once only, at the first touch, 0x2fa54c to 0x2fa56c)
     moving: slide like above; standing: search rings of radius 5, 10, ... in 13 degree steps (27 tries a ring), then halve
  nothing touched: end
want = position
```

A floor lower than y - 1 therefore makes the character fall at once, a higher floor (up to 50 above the foot) lifts it at once.

### 5.2 Pushing

- Two fighters cannot stand in each other: the one that moves slides along the other, the one that stands is pushed only by things that did not move. Fixed bodies (weight <= 0: chr 2, 208 to 213) are never pushed.
- vt(0xa8) not 0 = walk through: 103 weightmax (only 336; corrected: 0x311c60 gives 1 for number 0x150), 106 (337), tutorial, 213/301, 219.

### 5.3 Mass point, 0x279230 (all numbers in SI)

```
weight = (0, mass * g, 0), g = -9.80665 or 0            // 0x278f70
push(v): force += v / seconds                            // 0x278ff0, v in N s
step (t = seconds):
  if (airDrag) force -= t * (pi/4 r^2 * density * |v| + 6 pi * viscosity * r / density) * v
  force -= v * drag(+0x60)
  if (contact) N = force . n; if (N < 0): force -= N n;
     if (|v| < 0.01) { if (|force| < static friction * |N|) force = v = 0 }          // else no friction in this step
     else force -= unit(vt) * min(sliding friction * |N|, |vt| mass / t)              // vt = v without its part along n
  v += force t / mass;  moved += v t * 100;  force = weight
```

density 1.2 (+0x58), viscosity 1.8e-5 (+0x54) unless the place has others; r = rec dragRadius / 100. Static 3, sliding 2.8 for all records: an Eva pushed at 5 m/s stops in 5 / (2.8 * 9.8) = 0.18 s. fixed: nothing moves.

## 6. Animation events that act on the body

Fired by the clip player in order 5000 through vt(0x50). Fighters 0x2defc0, then 0x30ba00 (types 3 and up), then 0x2f4e10 (all characters), then 0x2a78a0 (everything that has clips); each handles its numbers and passes the rest on. Numbers and layout: animation.md. Values as they stand in the files: `work/body/clipinfo.mjs CHR R NNN events` prints them.

| no | name, values | what happens | where |
|---|---|---|---|
| 1 | value(f) | +0xa4 = f. Classes with an own meaning: fork (1, 2), 107 (0 to 3), 218, 219 | 0x2f4e10, 1.3 |
| 2 3 4 | jump, show, hide (visible) | clip time, bones shown or hidden; for all characters and windows. No field of the body is touched | 0x2a78a0 |
| 5 | flags(on, bits) | bits & 0xf00f: attackBits +0xa8 set or cleared. bits & 0xf0: bodyBits +0xac set or cleared with the WHOLE value | 0x2f4e10 |
| 6 | gravity(on) | setWeight(body, mass, on ? -9.80665 : 0). Only 99/61 | 0x30ba00 |
| 7 | chaindivide(need, idleFrame) | below | 0x2defc0; 105: 0x311720 |
| 8 | attackID(n) | attack record of the running motion, technique n (0x2fb400) | 0x2defc0 |
| 9 10 | particles | | 0x2f4e10 |
| 11 | fallparam(n, k0..k5) | fallKeys = k; push applied and set to 0; setAir(1); bounces = n; timeFall() (4.9) | 0x2defc0 |
| 12 | hover(on) | on: velocity.y = 0, setAir(2). off: setAir(0), which counts as a landing only if air was 1. The ground step of the same frame then finds the real state: high up it becomes 1 | 0x2defc0 |
| 13 | caughtbreak(force, yaw, pitch) | below | 0x2defc0 |
| 14 | invincible(on) | +0x221: ignoresHit is true (combat.md) | 0x30ba00 |
| 15 | linkchange(node, parent) | bone gets another parent | 0x2f4e10 |
| 16 | effect(id, on) (slavemake of effects) | 0x2fdf40: makes the effect character, kept in 0x48a124; with shapes it gets me as owner (+0xd0) and attacks | 0x2f4e10 |
| 17 18 19 | place, rotation, clip of that last effect | | 0x2f4e10 |
| 20 21 | sound, its place | the number goes through vt(0x54) first | 0x2f4e10 |
| 22 | damagetocatchtarget(n) | n >= 0: attack record technique n first. Then held.takeHit(me, 0) with held +0x277 set to 0 for the call (type 4 and up), so it does move | 0x2defc0 |
| 23 | superarmor(on) | +0x276 = on != 0. 107 ignores it above 30 percent HP | 0x2defc0 |
| 24 | slavemakeflag(on) | ghosts +0x44: +0x8d = on, new afterimages are made only while on | 0x2f4e10 |
| 25 | flyeronground(on) | on: flyerDown +0x234 = 1: the flyer is not lifted to hoverHeight, and once it stands (air 0, after a fall) it is not set to hover. The event itself does not make it fall. off: -2, counted up by 1 a frame: two frames later all that works again | 0x30ba00 |
| 26 | moving texture | | 0x2f4e10 |
| 27 | trailmakeflag(index, on) | trail +0x90[index]: +0x60 = on | 0x2f4e10 |

```
event 7 chaindivide(need, idleFrame):                 // eventFrame = +0xa0
  rate = vt(0xe0)                                     // 1.0; chr 101: shown sync
  if (chainWindow > 0 || need > rate)                 // the button was not pressed since the last one, or not good enough
    chainWait = chainWindow = 0                       // commit then ends the attack: idle
  else
    window = rate * cmn[0x70] (0.2) * 100             // steps in which the button counts
    wait   = idleFrame < 0 ? window : idleFrame - eventFrame
    chainWindow = min(window, wait); chainWait = wait

every frame (end of 0x2ddd70):
  if (chainWait > 0)
    d = running clip ? dt * 60 * running.speed : dt   // running.speed is in 1/60: d = frames of the clip that go by
    chainWait = max(chainWait - d, 0); chainWindow = max(chainWindow - d, 0)

button for technique n (0 or 1), 0x33a220, 0x33a280:
  if (chainWindow <= 0) attack(n)                     // a normal request, refused while the attack runs
  else if (technique == n) chainWait = chainWindow = -1   // goes on: the clip simply is not stopped
```

(added, fight 19) All of it is counted in single floats, cut off: window = rate * (cmn[0x70] * 100), d = dt * (speed * 60) (0x2df08c, end of 0x2ddd70). It matters at a sync rate of exactly 1: 20 frames at 1.1111 are over after 18 steps, with exact numbers after 19 (measured, fight19.md 8).
So one clip (60, 61) holds the whole combo; each part ends with a chaindivide, and unless the same button comes within the window the attack is cut off at idleFrame. When chainWindow has run out but chainWait has not, the button only makes a refused request. Chr 101 at 0.431 sync passes need 0.4 with a window of 8.6 frames and fails at 0.5.
Chr 105 (0x311720): goes on by itself only with +0x2d1 (it hit chr 101, or a random number) and need <= 0.4, with rate 0.4; +0x2d0 (its hit was guarded) stops it (corrected: 0x311790 leaves when it is set; fight12.md 2).

```
event 13 caughtbreak(force, yaw, pitch):
  if (held)
    if (force >= 0.01) held.throwForce = my rotation * rotY(yaw) * rotX(pitch) * (0, 0, -force)     // degrees
    me upright; held.letGo(); held.holder = 0; held = 0
  else if (holder)
    H upright; H.endHold(); me.letGo(); H.held = 0; holder = 0
```

letGo of an object (0x2ff320) turns throwForce into a throw (section 9). letGo of a fighter 0x2dea80 (combat.md).

Which clips use the body events (set a01, frame in the clip):

- fallparam: 42 of 102, 103, 104, 101: (2, 17, 31, 36, 43, 49, 56); 42 of 1, 4, 5: (1, 14, 30, 39, 44); 42 of 106: (1, 44, 57, 78, 100); 42 of 218: (2, 16, 30, 36, 42, 48, 56), all at -999. 50 at 23: (0, 38, 56). 51 and 101/87: (0, 49, 68). 52: (0, 49, 58). Air attack 55 at 26: (0, 26, 43), 56 at 26: (0, 26, 39). 86 at 23: (0, 38, 56).
- hover: air attacks 55 (frame 3 to 26) and 56 (10 to 26).
- invincible: steps 20 to 23 frame 0 to 20 (101 to 107), 25 to 28 0 to 40 (101, 105/28), 1/5 always, 105/60 11 to 41, 105/61 13 to 68, 106/51 0 to 30, 106/60 0 to 18, 106/63 0 to 20, 201/63 10 to 50, 201/64 13 to 38, 214/61 always, 218/60 10 to 43, 218/61 10 to 35.
- superarmor: 105/47, 106/20 to 23, 107/60 61 63 64 68 69, 107/62 0 to 110, 218/63 0 to 194.
- flyeronground (107): 45, 60, 65, 102, 109 whole clip, 105 until 53, 108 from 108, 110 until 148.
- caughtbreak: 81, 88 (400, 0, 10), 101, 115 and their variants above 500.

## 7. Chr 101: sync rate

Fields: +0x2c4 shown, +0x2c8 target, +0x2cc wobble timer (0), +0x2d0 wobble count s8 (0), +0x2d4 heal timer (-1), +0x2d8 HP fraction of the last frame, +0x2dc clip speed follows (1), +0x2dd sync runs (1). Shown is what vt(0xdc), vt(0xe0), vt(0xe4) give.

```
create 0x2fe840: shown = target = cmn[8] + cmn[0xc] * random(0..1)          // 0.431 + 0

update 0x2fe920, after 0x2ddd70:
  state 1 (idle):            addSync(dt * cmn[0x24], cmn[0])
  state 3 (walk):            addSync(dt * cmn[0x28], cmn[0])
  state 2, held is a fighter: addSync(dt * cmn[0x2c], cmn[0])
  s = shown                                                                  // kept for the rest of this frame
  wobble timer -= dt
  if (timer <= 0)
    timer += cmn[0x10]                                                       // 30
    r = rand(3) - 1                                                          // -1, 0, 1
    if (r == -1 && count <= cmn[0x14]) r = 1                                 // -5
    else if (r == 1 && count >= cmn[0x18]) r = -1                            // 5
    count += r; target += r * cmn[0x1c]                                      // 0.001
  if (s < target) shown = min(s + dt * cmn[0x20], target)                    // 8.33333e-5: 0.5 percent points a second
  else if (s > target) shown = max(s - dt * cmn[0x20], target)
  if (+0x2dc) clipSpeed = s < 0.5 ? 0.1 + s / 0.45 : 1 + (s - 0.5) / (cmn[4] - 0.5)
  f = HP / HP max
  if (f == f of the last frame && s >= cmn[0x58])                            // 1.0
    if (healTimer < 0) healTimer = cmn[0x5c]                                 // 300
    healTimer -= dt; if (healTimer <= 0) { HP += cmn[0x60] (3); healTimer = -1 }
  else healTimer = -1

addSync(d, max) 0x2fecd0:  only if +0x2dd
  limit = max + count * cmn[0x1c]
  d > 0: n = target + d; if (n > limit) n = target < limit ? limit : target;  target = n
  else:  target = max(target + d, 0)
setSync(v, now) 0x2fecb0: target = v; count = 0; if (now) shown = v
```

The clip speed is 1.058 at 0.431 and jumps from 1.211 to 1 at 0.5; that is what the code says (constants 0x3dcccccd and 0x3ee66666). cmn[4] = 5.0 makes it 1.11 at 1.0. Hits change the target: attacker 0x2de580, victim and guard 0x30bb90 (combat.md: cmn[0x30], 0x34, 0x38, 0x3c). Other Evas have no sync rate: constant 0.5.

## 8. Parameter files

`params.json` holds every value of both files, only as a reference for tests: the game reads its own files.

### 8.1 Layout (both files, little endian)

| offset | type | what |
|---|---|---|
| 0x00 | char[4] | "0dph" |
| 0x04 | u32 | version 2 |
| 0x08 | u32 | kind: 0 chrparam, 2 cmnparam |
| 0x0c | u32 | number of groups (1) |
| 0x10 | u32 | number of entries (77; cmnparam 0) |
| 0x14 | u32 | size of a group (0x10) |
| 0x18 | u32 | size of an entry (0xc; cmnparam 0) |
| 0x1c | u32 | offset of the groups (0x24) |
| 0x20 | u32 | offset of the entries (0x34; cmnparam -1) |

Group = {i32 number, u32 record size, u32 count, u32 offset of the data}. Entry = {i32 number, i32 group number, u32 index}. Record at `data + index * size`. chrparam: 77 records of 0x78 bytes at 0x3d0. cmnparam: 147 values of 4 bytes at 0x34, no entries. Lookup by number: 0x351a60 (chrparam), 0x351fc0 (atkparam).

Record in use: all characters of one number below 300 share the record in the file's memory, HP included, unless vt(0x4c) says otherwise (214 in the music game). 300 and more get a copy each (stats+0xc = 1, 0x2fb270). HP lives in rec 0x08, so a second chr 101 would have the same HP (follows from the code, not seen in a fight).

stats object (chr+0x3c, 0x28 bytes): +8 rec, +0xc owns a copy, +0x10 rest of HP below 1 (float damage, 0x2fb350), +0x14 holdDistance, +0x18 attack table, +0x1c motion record, +0x20 technique record, +0x24 motion id. addHP(int) 0x2fb310, addHP(float) 0x2fb350.

### 8.2 chrparam record

| offset | type | name | used for | where |
|---|---|---|---|---|
| 0x00 | u16 | number | | |
| 0x04 | i32 | hpMax | fractions, bars | 0x300170, 0x2fe920 |
| 0x08 | i32 | hp | current HP | 0x2fb310, 0x2fb350 |
| 0x0c | f32 | weight | mass in kg; <= 0: mass 1 and never moved | 0x30af40 |
| 0x10 | u8 | caught | how it can be grabbed: 0 not, 1 lifted, 2 wrestling, 3 pulled | attack loop 0x2f96b0, 0x30c040 |
| 0x11 | u8 | shadow | 0 none, 1 round shadow | 0x30b100 |
| 0x12 | u8 | damageRule | 0 normal, 1 never loses HP, 2 always 1 | 0x30bb90 |
| 0x13 | u8 | flags | 1 can be stood on, 2 flies, 4 taken by hand 701 instead of 700, 8 hurt by walls, 0x10 hurt by the ground | 0x2f9b10, 0x30b100, 0x2ff460, 0x308f00 |
| 0x14 | u16 | dragRadius | cm, air drag | 0x30af40 |
| 0x16 | u16 | boundSe | sound of a bump, 0 none | 0x2ffc20, 0x2f87c0 |
| 0x18 | u16 | breakEffect | effect chr when it breaks | 0x2fd2b0 |
| 0x1a | u8 | vanish | objects: 0 gone at once, 1 breaks, 2 burns like a car | 0x2ff4f0 |
| 0x1c | f32 | bounce | only 217 and soft bodies against walls and characters | 0x30d020, 0x30d6f0, 0x309730, 0x3095c0 |
| 0x20 | f32 | staticFriction | 3 | 0x2e0090 |
| 0x24 | f32 | slidingFriction | 2.8 | 0x2e0080 |
| 0x28 | f32[3] | shadowOffset | 0 | shadow |
| 0x34 | f32 | turnSpeed | rad per step, 10 degrees | 0x2ddd10 |
| 0x38 | f32 | turnStop | rad, 45 degrees | 0x2ddd70 |
| 0x3c | f32 | neckSpeed | rad per step, 5 degrees | 0x2dfb90 |
| 0x40 | f32[4] | neckLeft, Right, Up, Down | 90, 90, 60, 60 degrees | 0x2dfb90 |
| 0x50 | f32[5] | neckShare | 0.8, 0.1, 0.1, 0, 0 | 0x2dfb90 |
| 0x64 | f32 | springK | soft body, body diagonals. > 0 makes numbers 220 to 337 soft | 0x30a230, 0x2f6ed0 |
| 0x68 | f32 | springDamp | their damper | 0x30a230 |
| 0x6c | f32 | shearK | all other pairs of corners | 0x30a230 |
| 0x70 | f32 | shearDamp | their damper | 0x30a230 |
| 0x74 | f32 | holdDistance | cm, distance when wrestling, copied to stats+0x14 | 0x2deb10, 0x2df6a0 |

Names after 0x64 and 0x6c in the developers' format file: structure spring, shear spring; the code uses them as written here.
The same in all 77 records: hp = hpMax, static friction 3, sliding friction 2.8, turnSpeed, turnStop, all neck values, shadowOffset 0.

### 8.3 Values that differ

flags as sum. spring = springK, springDamp, shearK, shearDamp. Empty = 0.

| chr | HP | kg | caught | shadow | rule | flags | drag cm | boundSe | break | vanish | bounce | hold cm | spring |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 1, 3, 7, 8, 9 | 100 | 80 |  | 1 |  |  | 100 |  |  |  | 0.5 |  |  |
| 2 | 100 | -1 |  | 1 | 1 |  | 100 |  |  |  | 0.5 |  |  |
| 4 | 7 | 80 |  |  |  | 2 | 200 |  |  |  | 0.5 |  |  |
| 5 | 8 | 80 |  |  |  | 2 | 200 |  |  |  | 0.5 |  |  |
| 6 | 3 | 80 |  | 1 | 2 |  | 100 |  |  |  | 0.5 |  |  |
| 101 | 100 | 180 | 2 | 1 |  |  | 100 |  |  |  | 0.5 | 160 |  |
| 102 | 100 | 180 |  | 1 |  |  | 100 |  |  |  | 0.5 |  |  |
| 103 | 100 | 180 |  | 1 | 1 |  | 100 |  |  |  | 0.5 |  |  |
| 104 | 100 | 180 |  | 1 |  |  | 100 |  |  |  | 0.5 |  | 8000, 10, 4000, 8 |
| 105 | 350 | 180 | 2 | 1 |  |  | 100 |  |  |  | 0.5 | 130 |  |
| 106 | 140 | 220 | 2 | 1 |  |  | 100 |  |  |  | 0.5 | 160 |  |
| 107 | 160 | 220 | 2 | 1 |  | 2 | 300 |  |  |  | 0.5 | 200 |  |
| 108, 109, 110, 111, 112 | 1 | 1 |  | 1 | 1 |  | 100 |  |  |  | 0.5 |  |  |
| 201 | 60 | 100 | 2 | 1 |  |  | 100 |  |  |  | 0.5 | 160 |  |
| 202, 207 | 1 | 300 |  |  |  |  | 100 |  |  |  | 0.5 |  |  |
| 203 | 6 | 300 |  |  |  | 1 | 100 |  |  |  | 0.5 |  |  |
| 204 | 6 | 300 |  |  |  |  | 100 |  |  |  | 0.5 |  |  |
| 205, 206 | 10 | 300 |  |  |  | 1 | 100 |  |  |  | 0.5 |  |  |
| 208, 209, 210, 211 | 6 | -1 |  |  |  | 1 | 100 |  |  |  | 0.5 |  |  |
| 212 | 1 | -1 |  |  |  | 1 | 100 |  |  |  | 0.5 |  |  |
| 213 | 5 | -1 | 3 | 1 | 1 |  | 100 |  |  |  | 0.5 |  |  |
| 214 | 3 | 180 |  |  | 2 |  | 100 |  |  |  | 0.5 |  |  |
| 215 | 5 | 80 | 3 | 1 | 1 |  | 100 |  |  |  | 0.5 |  |  |
| 216 | 20 | 200 |  | 1 |  |  | 100 |  |  |  | 0.5 |  |  |
| 217 | 20 | 5 |  |  |  |  | 100 |  |  |  | 0.5 |  |  |
| 218 | 90 | 80 | 2 | 1 |  |  | 100 |  |  |  | 0.5 | 160 |  |
| 219 | 100 | 30 | 2 | 1 |  |  | 100 |  |  |  | 0.5 |  |  |
| 301 | 100 | 1 | 3 |  |  |  | 100 |  |  |  | 0.5 |  |  |
| 302 | 1 | 7.2 | 1 |  | 1 | 12 | 100 |  |  |  | 0.5 |  |  |
| 303 | 1 | 1.6 |  |  | 1 | 12 | 100 |  |  |  | 0.5 |  |  |
| 304 | 1 | 10 | 1 |  |  | 1 | 100 | 1072 | 412 | 1 | 0.9 |  | 2000, 2.5, 1200, 2 |
| 305, 306, 307, 308, 309 | 1 | 5 | 1 |  |  | 28 | 20 | 1012 | 414 | 2 | 0.9 |  | 800, 1, 600, 0.6 |
| 310 | 1 | 8 | 1 |  |  | 28 | 40 | 1012 | 414 | 2 | 0.9 |  | 1000, 1.1, 600, 0.6 |
| 311, 312, 313 | 1 | 8 | 1 |  | 1 | 2 | 40 | 1012 |  |  | 0.9 |  |  |
| 314 | 1 | 8 | 1 |  |  | 28 | 60 | 1012 | 408 | 1 | 0.9 |  | 1200, 1.3, 800, 1 |
| 315 | 1 | 10 | 1 |  | 1 | 4 | 300 | 1012 |  |  | 0.1 |  | 1400, 1.4, 1000, 1.1 |
| 316 | 1 | -1 | 1 |  | 1 | 2 | 100 |  |  |  | 0.9 |  |  |
| 317 | 1 | -1 |  |  | 1 | 2 | 100 |  |  |  | 0.5 |  |  |
| 318, 319 | 1 | 10 | 1 |  |  |  | 100 |  |  |  | 0.9 |  |  |
| 320, 321, 322, 323, 324 | 1 | 50 |  |  | 1 |  | 100 |  |  |  | 0.5 |  | 8000, 10, 4000, 8 |
| 325 | 1 | 8 | 1 |  | 1 | 12 | 30 |  |  |  | 0.5 |  | 1400, 1.4, 1000, 1.1 |
| 326, 335 | 1 | 1 |  |  | 1 |  | 100 |  |  |  | 0.5 |  |  |
| 327, 328, 329, 330, 331, 332, 333, 334, 336 | 1 | -1 |  |  | 1 |  | 100 |  |  |  | 0.5 |  |  |
| 337 | 1 | 8 | 1 |  | 1 | 12 | 30 |  |  |  | 0.9 |  | 1400, 1.4, 1000, 1.1 |

### 8.4 cmnparam

No names exist in the developers' format file; these come from the use. Integers are marked i. Values of cameras, minds and HUD belong to the specs of those parts.

| offset | value | use | read by |
|---|---|---|---|
| 0x0 | 1 | sync: ceiling for gains while idle, walking, holding, guarding | 2fe920 30bb90 |
| 0x4 | 5 | sync at which clips run at double speed; ceiling for gains by hits | 2fe920 2de580 |
| 0x8 | 0.431 | sync at the start | 2fe840 |
| 0xc | 0 | random part of it | 2fe840 |
| 0x10 | 30 | sync wobble: steps between changes | 2fe920 |
| 0x14 | -5i | lowest wobble count | 2fe920 |
| 0x18 | 5i | highest wobble count | 2fe920 |
| 0x1c | 0.001 | size of one count | 2fe920 2fecd0 |
| 0x20 | 8.33333e-05 | most the shown sync moves in a step | 2fe920 |
| 0x24 | 3.33333e-06 | gain per step, idle | 2fe920 |
| 0x28 | 5e-06 | gain per step, walking | 2fe920 |
| 0x2c | 0.000166667 | gain per step, holding a fighter | 2fe920 |
| 0x30 | 0.005 | gain for a hit | 2de580 |
| 0x34 | 0.002 | gain for a guarded hit | 30bb90 |
| 0x38 | -0.01 | change for a hit taken | 30bb90 |
| 0x3c | 0.005 | gain per combo count | 2de580 |
| 0x40 | 0.6 | sync from which the big attack is technique 1 | 3003b0 320080 344a80 |
| 0x44 | 0.6 | sync from which steps are long | 300440 |
| 0x48 | 0.4 | sync below which walking is weak | 3004c0 300560 320650 |
| 0x4c | 0.4 | sync below which jumps are weak | 300240 |
| 0x50 | 0.7 | sync from which jumps are high | 300240 344a80 |
| 0x54 | 0.3 | sync (vt 0xe0) from which the player can grab at all | 33a400 |
| 0x58 | 1 | sync from which HP come back | 2fe920 |
| 0x5c | 300 | steps without a change of HP until then | 2fe920 |
| 0x60 | 3i | HP that come back | 2fe920 |
| 0x64 | 0.4 | damage factor from which a reaction is one size bigger (1), combat.md | 30bb90 |
| 0x68 | 0.6 | (2) | 30bb90 |
| 0x6c | 1 | (3) | 30bb90 |
| 0x70 | 0.2 | chain window: seconds * 100 at rate 1 | 2defc0 311720 |
| 0x74 | 60i | steps until the combo count is lost | 2dfd70 |
| 0x78 | 0 | rotation of a light, x degrees (scene of 0x301550, inferred) | 301b10 |
| 0x7c | -45 | y degrees | 301b10 |
| 0x80 | 0 | z degrees | 301b10 |
| 0x84 to 0x90 | 200, 150, 300, 30 | camera | 2e61f0 |
| 0x94 to 0xa0 | 1000, 500, 1000, 30i | camera object | 3025e0 |
| 0xa4 | 10i | 202 to 207: wound effects kept | 314eb0 |
| 0xa8 | 30 | 301 | 317630 317e80 3183c0 |
| 0xac | 25 | 301: hit rule | 31a150 |
| 0xb0 | 0.35 | 301: HP it loses per step in one state | 3183c0 |
| 0xb4 | 1500 | 301 | 318f90 |
| 0xb8 | 60 | 301: steps | 3181b0 3183c0 |
| 0xbc | 120 | 301: steps after that until it recovers | 3183c0 |
| 0xc0 | 0.166667 | 301: HP it wins back per step | 3183c0 |
| 0xc4 | 100 | 301 | 31a5b0 |
| 0xc8 to 0xd0 | 0.75, 0.5, 0.5 | 301: factor | 317cb0 |
| 0xd4 | 0.01 | 2: HP lost per step | 30c4d0 |
| 0xd8 | 0 | 213: least wait, by a number 0 to 2 (0) | 315d80 |
| 0xdc | 30 | (1) | 315d80 |
| 0xe0 | 60 | (2) | 315d80 |
| 0xe4 | 5i | 208 to 212: wound effects kept | 3151c0 |
| 0xe8 | 800 | 2: looks at what is nearer, cm | 30c4d0 |
| 0xec | 60 | 2: and within this angle, degrees | 30c4d0 |
| 0xf0 | 5 | `<chrtalk>` object (0x2ead70) | 344570 |
| 0xf4 to 0xfc | 0.1, 0.5, 0.05 | HUD | 344a80 |
| 0x100 | 90 | HUD | 345a90 |
| 0x104 to 0x108 | 5.5, 220 | HUD | 344a80 |
| 0x10c | 20 | HUD | 345c30 |
| 0x110 | 0.3 | HP fraction below which stance is 1 | 300170 |
| 0x114 | 0.1 | below which it is 2 | 300170 |
| 0x118 to 0x144 | 1000, 200, 1i, 1i, 30, 2500, 5000, 4400, 4200, 400, 1, 1 | camera scene | 303680 |
| 0x148 | 800 | jump impulse, weak, N s | 300240 |
| 0x14c | 900 | normal | 300240 |
| 0x150 | 1000 | high | 300240 |
| 0x154 to 0x160 | 0.73, 0.93, 0.32, 1 | picture filter | 2cd340 |
| 0x164 | 5 | picture gallery | 359800 |
| 0x168 | 1025i | sound of a guarded hit on an Eva | 30bec0 |
| 0x16c | 1060i | on others | 30bec0 |
| 0x170 | 5 | picture gallery | 359320 359800 |
| 0x174 | 3i | 105: catches until it dies | 311200 |
| 0x178 | 15i | 105: damage until it can be grabbed (kept in 0x489ca4) | 311200 |
| 0x17c | 300 | mind of 219 and others | 32b880 |
| 0x180 | 5i | damage from which the hit mark is 433 | 30bec0 339f00 |
| 0x184 | 10i | from which it is 434 | 30bec0 339f00 |
| 0x188 to 0x1a8 | 0.8, 0, 5, 0.8, 1, 6, 1, 1, 7 | pad shake | 339f00 |
| 0x1ac | 1.5 | soft body: speed at the ground that hurts it, m/s | 308f00 |
| 0x1b0 | 1.4 | that gives landing effect and sound | 308f00 |
| 0x1b4 | 30 | steps between two of those | 308f00 |
| 0x1b8 | 0.3 | 106: HP fraction for its change | 311db0 |
| 0x1bc to 0x1c4 | 400, 600, 200 | camera | 2e2b20 2e31c0 |
| 0x1c8 to 0x1d0 | 400, 650, 200 | camera | 2e31c0 |
| 0x1d4 | 80i | mind (0x489cbc) | 33c120 |
| 0x1d8 | 11000 | bowling | 33d790 |
| 0x1dc | 0.5 | bowling | 33d790 33dc10 |
| 0x1e0 | 1 | mind | 3386a0 |
| 0x1e4 | 1 | mind 121: how steeply it aims (corrected: it has a reader, 0x33877c) | 3386a0 |
| 0x1e8 | 180 | mind | 3370e0 |
| 0x1ec | 0.3 | 107: super armour only below this HP fraction | 312a10 |
| 0x1f0 | 0 | mind (0x489cc0) | 33c120 |
| 0x1f4 | 120 | mind | 32b880 |
| 0x1f8 | 1043i | 217: sound of the stamp, motion 522 (corrected: not a bat) | 30dd20 |
| 0x1fc to 0x200 | 60, 120 | camera | 2e66c0 |
| 0x204 | 200 | mind (0x489cb4) | 32b880 |
| 0x208 | 1500 | mind (0x489cb0) | 32b880 |
| 0x20c | 90 | mind (0x489ca8) | 32b880 |
| 0x210 | 20.5 | mind | 32c3c0 |
| 0x214 | 200 | mind | 32d6c0 |
| 0x218 | 200 | mind | 33c200 |
| 0x21c | 120 | mind | 32c160 |
| 0x220 | 700 | mind | 32be70 |
| 0x224 | 3i | mind | 32c0f0 |
| 0x228 | 180 | mind | 32cf80 |
| 0x22c | 180 | mind | 32cfa0 |
| 0x230 | 60 | HUD | 345c30 |
| 0x234 | 180 | mind | 33c680 33c6f0 |
| 0x238 | 8i | bacillus: HP lost | 30fed0 |
| 0x23c | 300 | 301: random time, from | 3181b0 3183c0 |
| 0x240 | 150 | 301: plus up to | 3181b0 3183c0 |
| 0x244 | 3 | landing speed that makes dust, m/s | 30b860 |
| 0x248 | 50 | 201: steps | 31e730 |

## 9. Objects (type 3)

- Plain 0x483a50: update 0x30b4f0, clip 1 endless, no states. +0x244 carry object, +0x248 thrower, +0x24c stats of the thrower (counted reference), +0x250 his motion record, +0x254 his technique record, +0x258 hits left, +0x259 kept collision switches.
- takeHit 0x2fefd0: result of 0x30bb90; 4 or 2: nothing more. Else vector as for fighters (0x2f5870); not held: push(vector, hit point); mark and sound 0x30bec0, attacker.onHitGiven. No reaction states, no turning. push 0x2ff610: force += vector / seconds.
- getGrabbed 0x2ff160: only if 0x30c040 allows it. Keeps +0x211, +0x212, +0x213 and sets all three (no collisions while held), this pair is taken out of the hit tests (0x2981f0), throwForce = 0. Each frame 0x2f8750 puts it on the holder's hand (0x2ffc80):

```
hand = bone 701 of the holder if the object's rec flag 4, else bone 700        // player +0xd8, +0xd4, looked up in 0x287a50 (feet 800 to 803, root 900)
grip = bone 200 of the object
no grip: position = hand's position, rotation = none (0, 0, 0, 1)
else:    rotation = unit(hand.rotation * conj(grip.rotation)) * rotation (made unit);  then position += hand's position - grip's position     // all in the world
```

- letGo 0x2ff320: switches back, pair back, flyer = 0. |throwForce| > 0.1: push(throwForce), thrower = holder with his stats and attack records, hits left = 1.
- While hits left != 0: touching another character than the thrower (0x2ff680, classes 311 to 315 and soft bodies): other.takeHit(this, 0x100), hits left - 1, and if there is a motion record this.takeHit(this, 0x100). Touching a wall (0x2ff460): hits left - 1; flag 8: this.takeHit(this, 0x100), else the sound boundSe at its centre (0x2ffc20).
- die 0x2ff4f0 by rec vanish: 0 removed at once (0x483a30). 1 (0x2fd2b0): effect breakEffect clip 1 at the centre with my y rotation, removed at once. 2 (0x2fd780, 0x2fd910): the effect plays 1, then 2 endless and follows it; its colour goes from 1 to 0.2 by 0.01 a step; it stays.
- Soft body (class 0x308b00; update 0x308f00, set up 0x30a230): eight mass points, each rec weight / 8 kg, drag 0.2, at (+-hx, 0 or 2 hy, +-hz). Half sizes h from the first shape (0x30a610) or, `deadbody`, 1400, 200, 1400 (0x2f8640); each is cut to 4 * the smallest of the three (min.s at 0x30a27c, 0x30a284; the decompiler shows a sum), so `deadbody` becomes 800, 200, 800; springs between all 28 pairs: rest length = distance, springK and springDamp for the four body diagonals, shearK and shearDamp for all others. Point order: 0 (-x, 0, -z), 1 (-x, 0, +z), 2 (+x, 0, -z), 3 (+x, 0, +z), 4 to 7 the same at the top.

```
update 0x308f00:
  if (!holder) every point += model position - lastPosition (+0x278)       // what pushed the model moves the points
  bodyUpdate(); if (holder) stop                                           // held: the points rest, 0x30a090, 0x30a0e0
  each point: if (y < ground) { y = ground; if (it was in the air) { bounce(point); v = speed after it
                                  v >= cmn[0x1b0]: loud = 1;  v >= cmn[0x1ac]: hard = 1 } }
              contact = y < ground + 1
  if (timer +0x284 != 0) timer -= dt                                       // tested for exactly 0: whole steps only
  else if (loud) { landing effect 0x30c190; sound boundSe 0x2ffc20; timer = cmn[0x1b4] }
  if (hard && rec flag 0x10 && thrower) { if (motion record) takeHit(this, 0x100); hits left - 1 }
  position = middle of points 0 to 3;  -z axis = middle of the even points - middle of the odd ones;  up = top four - bottom four   // 0x30a640
             (added, 0x309230) turn: side = ahead x up, up' = ahead x side, made into a rotation by 0x27dde0, then half rounds about x, y, y. While the box is bent, ahead and up are not square, and only this order gives the original's turn (up to 9 degrees between it and side = up x ahead)
  lift = how deep the lowest corner of the box lies under ground (0 if none); on the map (standsOn == 0) lift -= 10
  if (lift > 0) { position.y += lift; if (standsOn) hitOther(standsOn) }   // 0x2ff680: a thrown thing hits what it lands on
  want = lastPosition = position
  if (hits left && speed of point 7 is not 0 and < 0.4) hits left - 1      // the throw is over; really only point 7
```

- push(J, hit) of a soft body, 0x309ce0. J = impulse in N s. Without a hit point every point gets J * 0.01875. With one:

```
d[i] = distance of point i from hit;  M = max d;  S = sum d
share[i] = (M - d[i]) / (8 M - S)                               // the shares add up to 1, the farthest point gets 0
push of point i = look(point i - hit) * (0, 0, 0.2 * |J| * share[i]) + J * 0.0125      // away from the hit, plus along J
both ways: |push| / mass of the point is cut to 15 (m/s)
```

## 10. Which clips exist (set a01)

Slot = file number for all classes without a `map` (1.3). A slot without a file is simply not there; section 4.2 says what happens then.

| chr | clips |
|---|---|
| 1 | 1 2 5 6, 10 to 13, 15 to 17, 20 to 23, 40 to 45, 60 61, 80 to 82, 91 to 93, 501 to 510 (penpen) |
| 2 | 1 to 4, 45, 47 to 49, 60 to 62, 64 65 |
| 3, 7, 8, 9, 108 to 112 | 1 (3: 1 2) |
| 4 | 1 to 3, 10 13, 15 to 17, 21 to 23, 40 42 43, 50 60 |
| 5 | 1 to 3, 6, 10 13, 15 to 17, 40 42 43, 50, 60 61 |
| 6 | 1, 10 to 13, 20 to 23, 40 45, 66 to 69 |
| 99 | 1 to 4, 10 to 13, 15 to 17, 20 to 23, 40 to 45, 60 61 |
| 101 | 1 to 3, 6, 10 to 17, 20 to 23, 25 to 28, 30, 33 to 35, 40 to 45, 50 to 52, 55 56, 60 to 62, 80 to 83, 85 to 88, 90 to 95, 98 to 102, 105 to 107, 115, 501 to 536 (variants) |
| 102, 104 | 1 to 3, 6, 10 to 17, 20 to 23, 40 to 45, 50, 55 56, 60 to 63 |
| 103 | the same without 63 |
| 105 | 1 2 4 6, 10 to 13, 15 to 17, 20 to 22, 28, 40 41, 45, 47 to 49, 60 61, 102 105, 108 to 110, 115 |
| 106 | 1 to 3, 6, 10, 15, 20 to 23, 40 to 45, 51, 60 to 63, 102, 105 106, 108 to 110, 115 |
| 107 | 1 to 3, 20 to 23, 40 41, 45, 60 to 65, 68 69, 102, 105 106, 108 to 110, 115 |
| 201 | 1 2, 10 15, 41, 45, 47, 60 to 64, 102, 105 106, 108 to 110, 115 |
| 202 to 206, 208 to 211 | 1 40 45 |
| 207, 212 | 1 45 |
| 213 | 1 10 40 45, 60 to 63 |
| 214 | 1 2, 10 to 13, 40 45, 60 to 63 |
| 216 | 1, 60 to 63 |
| 217 | 1 10 40 41 |
| 218 | 1 2, 10 13 15, 40, 42 to 44, 60 to 63, 100 to 102, 105 106, 108 to 110, 115 116 |
| 219 | 1 10 15, 60 61 69 |
| 301 | 1 to 14 |
| 303, 304, 314 | 1 40 |
| 318, 319 | 1 to 3, 1 to 6 |
| 305 to 337 else | 1 |

Reading it against the state table: only 101 and 1 can lift and carry (80 to 98; chr 1 has no 85 to 88: no guard, jump or throw with something in the hands, and no 90); wrestling clips (100 and up) exist for 101, 105, 106, 107, 201, 218, but only 101 and 218 have the grab clip 100. Only 101, 106/51 and 102 to 104 (50) have jumps for Evas; 4 and 5 have 50. Only 101 to 104 have air attacks. 101 has no 108 to 110: the plain Eva 01 cannot be ridden (0x2e1290 would find no clip); only its sword and katsuragi variants map 108 to a file (528, 529).
Clips no request ever names: 14, 34, 83, 94, 99 (`<chranm>` can still play them); 107 only by reaction size 4. 86 and 87 = jumps while carrying, 88 = throw.

## 11. Names

Better or additional names, now also in names.md: gaits 0 walk, 1 run, 2 weakWalk, 3 weakRun; state 6 `cower` (slot 5, 0x2e0ad0); state 9 `guard`, 10 `holdGuard`; +0x0a0 `eventFrame`; +0x222 `noDamageFlag`; +0x277 `ridden`; +0x228 `quietLandings`; +0x236 `inWater`; +0x254 `mindOff`; +0x1e0 `throwForce`; directions 0 forward -z, 1 left, 2 right, 3 back; "sync" = vt(0xe4), "chain sync" = vt(0xe0).

## 12. Not known

- 201 (0x31d460 group), 301 (0x3168a0 group, states at 0x450478 and after) and 217, 303, 302 are only outlined here: their own logic belongs to the opponents' specs. The table of 301 after +0x80 has other meanings than section 2.
- Who changes hoverHeight (+0x22c) of 4, 5 and 107: only the minds (0x33c680, 0x33c6f0, 0x322d50 area), not read here. (added: 107: its mind, 0x3370e0 and 0x338290, and the class itself when it lands, 0x312970; fight20.md.)
- +0xb6 (set by 214 while it is gone): the lock-on drops such a target (control.md). Whether the drawing reads it too was not followed.
- The start value of the slide angle in 0x2f9b10 is its argument f12, and the only caller passes 0 (corrected: 0x2f9764; it is no leftover register).
- (corrected: cmn[0x1e4] is read by mind 121, 0x33877c in 0x3386a0; fight20.md 3.)

## 13. Reference numbers for tests (added)

Measured with the oracle, chr 101, fight 12, step 0 = the step in which the button goes down. dt = 1.

| what | sync | result |
|---|---|---|
| jump, press 1.0 / 0.65 / 0.35 / 0.31 | 0.5 | after one step 4.837 / 3.962 / 3.212 / 3.112 m/s; top 123.3 / 83.3 / 55.3 / 52.0 cm; on the ground in step 90 / 79 / 70 / 68 |
| jump, press 1.0 | 0.3, 0.9 | top 97.0, 152.7 cm |
| jump with the stick fully out | 0.5 | 3.28 cm per step sideways from the take-off, air control 3.00 per step on top |
| step (dodge), slot 20 | 0.3, 0.5 | invincible in steps 9 to 34, 7 to 26; idle from step 68, 52 |
| long step, slot 25 | 0.8, 1.0 | invincible in steps 7 to 44, 7 to 42; idle from step 110, 106 |
| punch, first blow | 0.5, 1.0 | attack bits in steps 34 to 41, 31 to 37 |
| three punches in a row | 0.55 | over in step 119 |
| hit by 1000 N s at 45 degrees upwards | | 3.93 m/s in step 1, in the air until 78, slot 43 at 96, getUp one step later if a button is held |
| dying while standing | | state 17, slot 45, done after 150 steps |
| lifting 325 (8 kg) | 0.5 | `held` in step 28 to 30, state 2 slot 82 one step later |
| turning without lock | | 10 degrees per step |

(added) Three remarks from the comparison with the rewrite, all measured with the oracle:

- The two long times hang on the clip speed at the start of the clip, so on where the sync rate is at that moment. With the sync rate settled at 0.55 for 100 steps the three punches are over in step 113, and dying at 0.5 is done after 157 steps.
- The speed of the very first clip of a new character is random in a way: the clip player leaves its time (+0x70) as it finds it in memory (still 0x94644fba in fight 12 between 0x2fe840 and the first 0x2e00a0). If that leftover is above 0, the check of 0x2e00a0 takes the first clip for a new round and gives it the speed of the sync rate (fight 3: 1.0578), else it goes with 1 until its first round is over (fight 12). It only shows in the standing clip.
- A character of a script takes no part in the steps before the script has gone on. So it never stands at (0, 0, 0) and pushes nobody there. Two that get the same place, as 101 and 104 in fight 5, go apart in a direction from two numbers of the Mersenne twister (0x2f9b10, *(0x48a048) + 0x24), the same as the minds use.
