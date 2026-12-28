# The player's control in fights

Owner: reader "control". Names as in names.md. Addresses are functions unless marked data. Everything here was read in code or data; the few things that are not are marked *inferred* or *unknown*. Numbers in frames mean steps of 1/60 s (`dt` = 1 per step). `cmn[..]` offsets are byte offsets.

Touches: body (state machine, clips, `want`, matrix), hits/damage (technique numbers, hit shapes), camera (`place`+0xd0), rules (script conditions, tutorial, music, bowling manager), hud (windows 52, 53, 55, 58, AnalogStick), enemies (mind 112 and 110).

## 1. Short version for the impatient

- One class, the *player mind*, reads the pad every step and calls requests of the character. Eight small variants change a few handlers.
- Left stick (or d-pad) walks, seen from the camera; from 0.9 of the way out it runs.
- Square punch, cross kick, triangle jump (stronger press = higher), circle held = guard, circle + stick fully out = step (dodge) in that direction, circle + stick fully out towards where the character looks + L2/R2 = special blow.
- L2/R2 pressed = grab; the thing stays in the hands only while L2 or R2 is held. While lifting: square throws, triangle jumps, circle guards.
- L1/R1 **held** = lock on to a target; right stick picks another one. With a lock the character always faces the target and walks sideways and backwards.
- Any of the four face buttons held gets the character up from the ground.
- START pauses.
- There is **no automatic aim** and **no button configuration** in the game.

## 2. Reading the controller

### 2.1 Poll (0x271570, 0x271b20), once per frame

| channel | id | raw value |
|---|---|---|
| right stick x, y; left stick x, y | 0x1039, 0x103a, 0x103b, 0x103c | `trunc((byte - 128) * 78)`: -9984 to 9906. Right and down are positive |
| d-pad left, right, up, down | 0x103d to 0x1040 | 0 or 10000; with a pad that reports pressure `pressure * 10000 / 255` (whole numbers) |
| triangle, circle, cross, square | 0x1041 to 0x1044 | same |
| L1, R1, L2, R2 | 0x1045 to 0x1048 | same |
| L3, R3, START, SELECT | 0x1049 to 0x104c | same |

After a disconnect two polls are skipped (pad +0x54a).

### 2.2 Actions (0x268860 fills the table through 0x272380)

| action | pad 1 | source threshold |
|---|---|---|
| 0x10 move x | left stick x, d-pad left (negative) and right | stick 0, button 3000 |
| 0x11 move y | left stick y, d-pad up (negative) and down | stick 0, button 3000 |
| 0x12, 0x13 | right stick x, y | 0 |
| 0x14 lock | L1, R1 | 3000 |
| 0x15 grab | L2, R2 | 3000 |
| 0x16 | square | 3000 |
| 0x17 | cross | 3000 |
| 0x18 | circle | 3000 |
| 0x19 | triangle | 3000 |
| 0x1a to 0x23 | the same ten for pad 2 | |

The story's actions work in fights too: 2 L1, 3 L2, 7 square, 8 triangle, 9 circle, 10 cross, 0xb R1, 0xc R2, 0xe START, 0xf SELECT.

An action (0x272c20, 0x272eb0):

```
source: v = raw; if |v| < sourceThreshold: v = 0; if inverted: v = -v
action.value (+0x2c)   = the source value with the largest |v|
action.held (+0x30)    = |value| > 8000 ? sign(value) : 0        // strict; pressure 205 of 255 or more
action.pressed (+0x31) = held if its sign differs from the last frame, else 0
action.repeat (+0x32)  = pressed, or held once 60 frames have passed
```

So "pressed" and "held" need a firm press (80 %), while the *value* of a button is there from pressure 77 of 255 on. Only the jump uses the value.

**No button options**: 0x272380 has 0x268860 as its only caller, and the options (phase 4) hold volumes, vibration and text only.

### 2.3 Dead zone and direction (player mind, start of 0x3393d0; disassembly checked)

```
sx = move.x / 10000; sy = move.y / 10000
if sx*sx + sy*sy > 0.09:                     // dead zone 0.3 of the way, NO rescaling afterwards
    F     = position of the camera's target node (*(cam+0x80)) - position of the camera; F.y = 0; normalise
    back  = matrix with +z = F, +y = up, applied to (sx, 0, sy)
    local = inverse(rotation of the character) * back
else sx = sy = 0; back = local = 0
if |local.z| < |local.x|:  dir = local.x < 0 ? 2 : 1       // 2 right, 1 left
else                       dir = local.z < 0 ? 3 : 0       // 3 back, 0 forward
```

(cam = *(0x48a020 + 0x74).) `back` is **minus** the wanted way times the stick's length: characters look along their own -z, and every "look" helper takes the vector from the target to oneself. In plain words: the wanted way is stick up = away from the camera, stick right = right on the screen. `dir` is the wanted way as seen by the character. With the stick at rest `dir` is 0.

The length is not limited: the d-pad gives 1 per axis, so a diagonal is 1.41 long.

### 2.4 Vibration (0x339f00, called by onHitTaken of the player minds; disassembly checked)

Only when hit +8 is 1 or 3 and the damage (hit +0x10) is above 0. Always pad 1. Switch: options (manager +0xe4).

| damage | large motor (corrected) | small motor (corrected) | frames |
|---|---|---|---|
| < cmn[0x180] = 5 | 0.8 | 0 | 5 |
| < cmn[0x184] = 10 | 0.8 | 1.0 | 6 |
| else | 1.0 | 1.0 | 7 |

(cmn 0x188 to 0x1a8. Corrected: the first number is the **large** motor with 8 bits of strength, the second the **small** one, which is only on or off, on from 128 of 255: 0x272f90, 0x272fa0, 0x270dc0, 0x271d90, 0x271b60. Agrees with fight-camera.md 11. Oracle: a hit of 2 points gives 8000 of 10000 on the large motor for 5 steps, from the step after the hit.)

## 3. Minds

### 3.1 Base class (constructor 0x300000, vtable 0x483b60)

| offset | what |
|---|---|
| +0 | owner (character) |
| +4 | next: the older mind under this one |
| +8 | delete when taken off |
| +9 | bits of the idle slots that exist (filled by start) |
| +0xa | stance may change (1) |
| +0xc | vtable |

| vtable | function | what |
|---|---|---|
| +0xc | 0x300080 | destroy |
| +0x10 | | onRemoved(other): a character disappears, forget it |
| +0x14 | 0x300100 | start |
| +0x18 | 0x300160 | stop |
| +0x1c | | onHitGiven(hit) |
| +0x20 | | onHitTaken(hit) |
| +0x24 | | onWrestle: called when somebody caught with holdType 2 is the owner (0x2de940) |
| +0x28 | 0x300170 | think |

Base think, which every mind calls first: `r = hp / hpMax; if r < cmn[0x114] (0.1) and idle slot for stance 2 exists: stance 2; else if r >= cmn[0x110] (0.3) or no slot for stance 1: stance 0; else stance 1` (setStance 0x2e0340).

### 3.2 Attaching

- `<chrmake>` gives every fighter (type 4 and up) a default mind, id 200 (movement queue only, no control): `0x2ddb50(char, mind, 0)` pushes on top.
- `<chrmani id>` makes the mind in the factory 0x300640 and calls `0x2dda90(char, mind, 1)`: the current mind is stopped (destroyed if its +8 is set), the new one takes its place, and start() runs if the character is ready (else when it becomes ready). It also sets **mindOff (char+0x254) = 1**: it does not think.
- `<battlebegin>` (in 0x2ead70) clears char+0x254 for all fighters that are not hidden (corrected: 0x2fb760 leaves out those with +0xb6; so does the end of a fight, 0x2fe6d0). Until then nobody thinks. The end of **any** battle script (0x2eaa70, when its runner goes) clears it too, which is how fight 3 starts without `<battlebegin>`; the tutorial sets and clears it once more (8.5).
- 0x2ddc70 takes the top mind off.

Factory 0x300640:

| id | class constructor | bytes | who |
|---|---|---|---|
| 1, 2 | 0x3391c0, vtable 0x4874e0 (id - 1 at +0x36 = pad number) | 0x38 | player; id 2 = pad 2, no script uses it |
| 3 | 0x3391c0, then vtable 0x4875e0 | 0x38 | piano |
| 4 | 0x33aff0 | 0x3c | music game |
| 5 | 0x33b250 | 0xd8 | bowling hammer |
| 6 | 0x3391c0, then vtable 0x487920 | 0x3c | Shinji (chr 5) in the LCL (corrected: chr 005 is Shinji without clothes, the player of 015; Kaworu is chr 4 with mind 109, see fight15.md) |
| 7 | 0x33a620 | | tutorial |
| 8 | 0x33bdb0 | 0x134 | bacillus |
| 9 | 0x33cf60 | 0x44 | Pen Pen |
| 10 | 0x33bbd0 | 0x78 | sword |
| 200 | 0x3389d0, vtable 0x482d10 | 0x24 | default, scripts move the character |
| 101 to 121 | | | computer (enemies' spec) |

An id that is not in the table gives no mind.

### 3.3 When a mind thinks (0x2ddd70, the update of a character)

`if char+0x254 == 0 and scriptHold == 0 and death == 0`. Order in one step: common update 0x30b4f0; **idle request** 0x2e0450 (every step, so releasing the stick stops the walk); wrestling 0x2deb10; **mind.think**; turning; state machine 0x2e00a0; head look-at 0x304b70; chain timers; the rest. Requests with a higher number win over the ones already made in the same step.

### 3.4 Movement queue (constructor 0x3389d0, vtable 0x4874b0; id 200 and the base of the computer's minds)

Fields: +0x10 first, +0x14 last waypoint, +0x18 keep (0: a new waypoint throws the old ones away), +0x19 face mode (0 none, 1 character, 2 angle), +0x1c character, +0x20 angle.
Waypoint: x, y, z, radius (FLT_MAX = never reached), run, type (1 relative to a character, 2 absolute), character, next.

```
think 0x338a90:
  base think
  if waypoint:
     d = own position - target (xz)
     if |d| > 0: turnTo(default speed, look(d), once)
     waypoint.run ? run(0) : walk(0)
     if radius != FLT_MAX and |d| <= radius: next waypoint
  else if canTurn and face mode:
     turn towards the character (its direction + the angle at +0x20) or to the angle itself, until 0.017453292 rad (1 degree) is left, then stopFacing
```

Calls: addFollow 0x338f80, addPoint 0x339030, clear 0x3390d0, faceCharacter 0x339120, faceAngle 0x339170, stopFacing 0x3391b0. `<chrmove x y z (radius, 16 if left out) run nowait>` = addPoint, `<chrdir rot | x y z nowait>` = faceAngle.

### 3.5 Helpers of all minds (0x300170 to 0x300640)

```
walk(mind, dir)  0x3004c0: type = sync(0xe4) < cmn[0x48] (0.4) ? 2 : 0
run(mind, dir)   0x300560: type = sync(0xe4) < 0.4 ? 3 : 1
                 held == 0 ? char.walk(dir, type) [vt 0x100] : holdWalk 0x2e0ea0(dir, type)
turnTo           0x2ddd10(speed, char, quat, once): speed <= 0 -> the character's own (rec turnSpeed 0.17453292 rad per step = 10 degrees for all players); turning = once ? 1 : 2
canTurn          0x2e15e0: state in {0, 1, 3, 4, 9, 0xa, 0x12} (data 0x478390)
attack(n)        0x300420 / vt 0x104
step(dir)        0x300440: type = sync(0xe4) >= cmn[0x44] (0.6) ? 1 : 0, then 0x2e05c0
airAttack        0x3003b0: attack(sync(0xe4) >= cmn[0x40] (0.6) ? 1 : 0)
guard            0x300600: held == 0 ? guard 0x2e0c20 : holdGuard 0x2e1140
jump             0x300240, see 4.4
```

`sync` = vt 0xe0 (chains, grab) and vt 0xe4 (speed). Only for chr 101 both return char+0x2c4 (0 to 1 and more: 0x2f8850, 0x2f8860). For everybody else, **the other Evas too** (corrected: vtables 0x4833e0, 0x484fa0, 0x485200, 0x485320, 0x4850c0 at +0xe0, +0xe4), 0xe0 is 1.0 (0x2df5d0) and 0xe4 is 0.5 (0x2dff70): they use normal walk and run, the short step, jump type 0, air attack 0.

## 4. Player mind (ids 1 and 2; constructor 0x3391c0, vtable 0x4874e0)

| offset | what |
|---|---|
| +0x10 vec3 | back (world), see 2.3 |
| +0x1c vec3 | local |
| +0x28 u8 | dir |
| +0x2c ptr | lock object (section 6) |
| +0x30 f32 | angle of the right stick at the last target search |
| +0x34 u8 | right stick is out |
| +0x35 u8 | noStrafe: 0 if the walk slots 11 and 12 exist, or the run slots 16 and 17; else 1 |
| +0x36 u8 | pad 2: adds 10 to action numbers |

start 0x3392c0: base start; if pad 1: world+0xa8 = owner; lock.self = owner; noStrafe. stop 0x339380: world+0xa8 = 0.

### 4.1 Handlers (vtable), so that variants can replace them

| vtable | function | what it does |
|---|---|---|
| +0x10 | 0x3393c0 | onRemoved(other): if that one is the lock's target, target = 0 and active = 0 (0x3058c0). (corrected: this line was missing, the vtable 0x4874e0 has its own function here) |
| +0x20 | 0x339f00 | onHitTaken: vibration |
| +0x2c | 0x339bb0 | lock(held) |
| +0x30 | 0x339de0 | faceLock |
| +0x34 | 0x33a220 | punch |
| +0x38 | 0x33a280 | kick |
| +0x3c | 0x33a2e0 | cower: 0x2e0ad0 (slot 5, state 6, loops) |
| +0x40 | 0x33a2f0 | jump(value) |
| +0x44 | 0x33a400 | grab |
| +0x48 | 0x33a470 | throw: 0x2e0fc0 |
| +0x4c, +0x50 | 0x33a480, 0x33a490 | wrestling: square, cross |
| +0x54 | 0x339b80 | wrestling: triangle; does nothing here |
| +0x58 | 0x33a4a0 | move |
| +0x5c | 0x33a5f0 | getUp: only if `air` == 0, 0x2e0960 |
| +0x60 | 0x339b90 | guard |
| +0x64 | 0x339b70 | special: attack(2) |
| +0x68 | 0x339b60 | step(dir) |
| +0x6c | 0x339ba0 | airAttack |

### 4.2 think 0x3393d0 (disassembly checked), in this order

```
 1  base think
 2  stick -> back, local, dir (2.3)
 3  vt.lock(lockButton.held > 0); camera(place+0xd0)+0x118 = lock.target
 4  state e (down):   square, cross, circle or triangle HELD -> vt.getUp;  goto END
 5  state 7 or 8 (jump):
        if air == 1: want += back * -3.0        // 3 units per step at full stick, not multiplied by dt
        cross PRESSED -> vt.airAttack;          goto END
 6  held != 0:
        if grabButton HELD:
            hold(0) 0x2e0d30; vt.move
            holdType 1 (lifting):
                circle HELD                        -> vt.guard
                triangle PRESSED and its value > 0 -> vt.jump(value)
                square PRESSED                     -> vt.throw
            holdType 2 (wrestling):
                square / cross / triangle PRESSED  -> vt +0x4c / +0x50 / +0x54
            holdType 3 (pulling): nothing more
        else endHold 0x2e0db0
        goto END
 7  holder != 0 (somebody holds me):            goto END       // no button helps
 8  circle HELD:
        if hypot(sx, sy) >= 0.9:
            if grabButton HELD and dir == 0 -> vt.special
            if nextState != d               -> vt.step
        else vt.guard
 9  square PRESSED -> vt.punch
10  cross PRESSED  -> vt.kick
11  grabButton PRESSED -> vt.grab
12  if slot 5 exists: triangle HELD -> vt.cower
    else              triangle value > 0 -> vt.jump(value)     // not "pressed": holding it jumps again after landing
13  nextState < 2 -> vt.move
END START PRESSED -> pause window 58 (0x346ae0; closes itself on START, 0x3470b0)
```

Steps 8 to 12 do not exclude each other; which one wins is decided by the request number (5 step, 6 cower, 7 jump, 9 guard, c grab, d attack: the highest wins) and by the matrix. (Added, oracle, all pressed in one step at sync 0.5: square + cross = 60; square + L2, + triangle, + circle, + stick = 60; L2 + triangle = grab 80; circle + triangle = guard; circle + L2 = grab. Circle + stick + L2 with the stick within 45 degrees of the view = special 62, also at sync 0.2; further off = grab, and below sync 0.3 the step.) In steps 6 and 8 two reads use pad 1 even for the mind of pad 2 (triangle's press, the grab button for the special): a slip without effect.

What the player can start from which state (data 0x4501c0, `allowed[request * 19 + state]`; full matrix in body):

| request | allowed in states |
|---|---|
| 1 idle | 0 3 4 6 9 |
| 2 hold | 0 1 2 3 4 a c |
| 3 walk | 0 1 3 6 9 |
| 4 holdWalk | 0 2 3 4 6 9 a |
| 5 step | 0 1 3 6 9 |
| 6 cower | 0 1 3 6 |
| 7 jump | 0 1 3 |
| 8 holdJump, b throw and wrestling blow | 0 2 4 |
| 9 guard | 0 1 3 6 9 |
| a holdGuard | 0 2 a |
| c grab | 0 1 3 6 9 |
| d attack | 0 1 3 6 7 9 |
| f getUp | 0 e |

So an attack, a step, a grab and a throw run to their end; nothing is remembered in between. **There is no input buffer** apart from the chain window (4.5).

### 4.3 move 0x33a4a0 and faceLock 0x339de0 (disassembly checked)

```
f = hypot(local.x, local.z); if f <= 0: return
if lock.target and !noStrafe:
    if canTurn: vt.faceLock                       // dir stays: 0 forward, 1 left, 2 right, 3 back
else if held == 0:
    if canTurn: turnTo(own speed, look(back), once)
    dir = 0
// held and no lock: dir stays, the character does not turn at all
f < 0.9 ? walk(dir) : run(dir)
```

faceLock: way to the target in xz; nearer than 20: nothing; else the rotation is **set at once** (written into the node, no turning speed).

Notes: with a lock the character only turns while the stick is out (or in handlers that call move). Movement itself comes from the clip (body). Somebody without side slots (noStrafe) would turn and walk as without a lock; none of the players is such a case. Shinji 005 (corrected, not Kaworu) has the side slots for running only (16, 17, not 11, 12): with a lock and the stick less than 0.9 out to the side he does not move, because walk has no slot to fall back to.

| | clip slots |
|---|---|
| walk | 10 + dir (0a to 0d), below sync 0.4: 30 + dir |
| run | 15 + dir, below sync 0.4: 35 + dir |
| missing | 35 -> 15 -> 10; 30 -> 10; 15 -> 10 (corrected: gait 3 falls back to gait 1, 0x2e0580; 0x2e04c0, data 0x478338) |
| while holding (holdType 1 or 3) | walk and run 90 + dir; below sync 0.4: 95 + dir, else 90 + dir. Missing: no movement (0x2e0ea0) |

### 4.4 Jump 0x33a2f0, 0x300240 (disassembly checked)

```
strength = value / 10000 * 0.5 + 0.5                      // 0.65 (lightest press that counts) to 1; digital: 1
m = min(1, hypot(back.x, back.z)); up = 1 - 0.3 * m
way = (-back / |back|) * (0.3 * m) + (0, up, 0)            // stick at rest: straight up. Full stick: 23.2 degrees from the vertical
sync = vt 0xe4
type = sync < cmn[0x4c] (0.4) ? 2 : sync < cmn[0x50] (0.7) ? 0 : 1
if !(held == 0 ? jump 0x2e0b40(type) : holdJump 0x2e1050(type)): return
push = normalise(way) * strength * force[type]
```

| type | when | force | slots |
|---|---|---|---|
| 2 | sync < 0.4 | cmn[0x148] = 800 | 52, else 50 |
| 0 | < 0.7 and people | cmn[0x14c] = 900 | 50, else 51 |
| 1 | from 0.7 | cmn[0x150] = 1000 | 51, else 50 |
| holding, 0 and 1 | | 900 / 1000 | 86, then 82 |
| holding, 2 | | 800 | 87, else 86, then 82 |

The take-off happens at event 11 of the clip (Eva: frame 23, 32, 23 of slots 50, 51, 52; 23, 24 of 86, 87), which uses `push` (body). holdJump works only with holdType 1. Not possible while `air` == 1. Shinji 001 and Shinji 005 (corrected, not Kaworu): Shinji 001 has slot 5 and no jump slot; Shinji 005 has slot 50.

In the air: 3 units per step towards the stick, cross pressed = airAttack: slot 55 (technique 100), or 56 (technique 101) from sync 0.6. Only when `air` == 1 (0x2e06f0). Square does nothing in the air.

### 4.5 Punch and kick, chains (0x33a220, 0x33a280)

```
punch: if chainWindow <= 0: attack(0)               // request d, slot 60, technique 0
       else if technique == 0: chainWait = chainWindow = -1       // go on
kick:  the same with 1: slot 61, technique 1
special: attack(2): slot 62, technique 2
```

One clip holds the whole series. Event 7 `chaindivide need backFrame` (0x2defc0, disassembly checked) asks for the next press:

```
on event 7:
   wait = window = 0
   if chainWindow <= 0 and need <= sync(vt 0xe0):
       w      = sync * cmn[0x70] (0.2) * 100          // 20 frames at sync 1
       wait   = backFrame < 0 ? w : backFrame - current frame (char+0xa0)
       window = min(w, wait)
   chainWait = wait; chainWindow = window
each step while chainWait > 0 (0x2ddd70): both -= dt * 60 * speed of the RUNNING clip entry (dt if none runs); not below 0
   // corrected: 0x2ddffc to 0x2de06c, not char.clipSpeed. The step of the event already takes its share
state machine (0x2e00a0): if chainWait == 0 and state == d and nextState < 2: idle at once, both = -1
```

In words: press the same button within the window after the blow and the clip runs on into the next blow. No press: the clip runs to backFrame and then goes to idle. Too little sync: idle right at the event. The other button, or a press after the window, does nothing. A press **before** the event is lost.

Eva-01 (set 101/a01, animseq.asd; frames of the clip; "hit" = hit shape bits on):

| blow | punch, slot 60 (330 frames): hit | next asked at, needs sync, back at | kick, slot 61 (377 frames): hit | next asked at, needs sync, back at |
|---|---|---|---|---|
| 1 | 27 to 35, bit 1 | 35, 0.4, 42 | 13 to 35, bit 4 | 35, 0.4, 45 |
| 2 | 57 to 63, bit 2 | 63, 0.5, 72 | 67 to 81, bit 8 | 81, 0.5, 89 |
| 3 | 87 to 107, bit 1 | 107, 0.6, 119 | 106 to 120, bit 4 | 120, 0.6, 134 |
| 4 | 134 to 150, bit 2 | 150, 0.8, 163 | 170 to 187, bit 8 | 187, 0.8, 194 |
| 5 | 184 to 188, bit 1 | 188, 1.0, 218 | 220 to 235, bit 4 | 235, 1.0, 246 |
| 6 | 229 to 238, bit 2 | end | 307 to 318, bit 8 | end |

Event 8 gives each blow its attack number 0 to 5 (damage: combat.md).

| other attack | slot (frames) | hit |
|---|---|---|
| special | 62 (155) | 41 to 67, bit 2 |
| air | 55 (89) | 8 to 20, bit 4 |
| air, sync from 0.6 | 56 (145) | 17 to 24, bit 4 |
| Shinji (001/a01) punch | 60 (62) | 31 to 50, bit 1; no chain |
| Shinji kick | 61 (65) | 28 to 36, bit 2; no chain |
| Shinji in the LCL (005/a01, corrected) punch | 60 (75) | 31 to 50, bit 1; no chain |
| Shinji in the LCL kick | 61 (73) | 33 to 52, bit 2; no chain |

### 4.6 Guard, step, cower, getting up

| | slot | state | notes |
|---|---|---|---|
| guard | 6 | 9 | loops while circle is held. The character can be turned by nothing here: guard makes no move call |
| guard while lifting | 85 | a | holdType 1 only |
| step | 20 + dir (sync < 0.6), 25 + dir (from 0.6; missing: 20 + dir) | 5, then idle | Eva: invincible (event 14) in frames 0 to 20 of 20 to 23 and 0 to 40 of 25 to 28. Shinji's steps have no such event |
| cower (Shinji) | 5 | 6 | loops while triangle is held, invincible all the time |
| getUp | 44; 110 if the running slot is 109 | f, then idle | only from state e and with `air` 0. If the clip is missing: idle |

The step goes forward, left, right or back **of the character**, not exactly where the stick points; it does not turn first.

### 4.7 Grab, hold, throw

```
grab 0x33a400: if sync(vt 0xe0) < cmn[0x54] (0.3): nothing
               kind = 0x2fae60(world, char); grab 0x2e0c90(kind)
0x2fae60: put the character 50 units forward (local 0, 0, -50), test its shapes (masks +0x126 = 0x100, +0x128 = 0x10)
          against every other ready character whose rec.caught is not 0: fighters first, then objects.
          The first touch gives rec.caught (1 lift, 2 wrestle, 3 pull); none: 1. Then put it back.
```

Slots by kind 1, 2, 3 (data 0x47836f, 0x478377, 0x47837f, index = kind):

| | 1 lift | 2 wrestle | 3 pull |
|---|---|---|---|
| grab, state c, then idle | 80 | 100 | 80 |
| hold, state 2, loops | 82 | 102 | 82 |
| let go, state 2, then idle | 81 | 101 | 81 |

The grab shape of Eva-01 is on in frames 20 to 30 of slot 80 (bit 0x2000), Shinji's in 25 to 40 (bit 4). What the touch does: 0x2de940 and combat.md. When something was caught, `held` is set and step 6 of think takes over at once (request 2 is allowed in state c). Letting go of L2/R2 in any step ends the hold; a missing let-go clip means idle at once.
Throw 0x2e0fc0: holdType 1, request b, slot 88, state b; the release is event 13 [400, 0, 10] at frame 15. Shinji has no slot 88, 85 and 90: he can only hold, walk sideways and backwards with it (slots 91 to 93) and let go.
Wrestling: 0x33a480 = rideAttack(char, 2, 0): slot 115, rideAction 2, technique 200 (event 13 at frame 47). 0x33a490 = rideAttack(char, 3, 0): slot 105, rideAction 3, technique 200. Both only with holdType 2, request b (0x2e11c0).

### 4.8 Clips that exist

| set | slots |
|---|---|
| 101/a01 (Eva-01) | 1 2 3 6 10-17 20-23 25-28 30 33 34 35 40-45 50 51 52 55 56 60 61 62 80-83 85-88 90-95 98-102 105-107 115 501-536 |
| 001/a01 (Shinji) | 1 2 5 6 10-13 15-17 20-23 40-45 60 61 80 81 82 91 92 93 501-510 |
| 005/a01 (Shinji in the LCL, corrected) | 1 2 3 6 10 13 15 16 17 40 42 43 50 60 61 |
| 006/a01 (Shinji playing music, fight 004) | 1 10-13 20-23 40 45 66-69 |

## 5. Lengths of the player's clips (frames, 0x288ef0 speed 1)

Eva-01: 1:100 2:164 3:220 6:110 10:66 11-13:60 14:62 15-17:40 20-23:45 25:110 26:90 27:90 28:110 30:100 33:100 34:110 35:70 40:67 41:70 42:72 43:50 44:120 45:150 50:105 51:122 52:134 55:89 56:145 60:330 61:377 62:155 80:80 81:63 82:90 83:80 85:110 86:105 87:134 88:77 90:66 91-93:60 94:62 95:110 98:100 99:110 100:90 101:58 102:60 105:70 106:82 107:65 115:115; 501:75 502:90 503:40 504:120 505:140 506:90 507:120 508:130 509:150 510:111 511:85 512:170 513:100 514:106 515:135 516:40 517:115 518:100 519:164 520:35 521:40 522:135 523:105 524:60 525:40 526:82 527:66 528:115 529:199 530:40 531:185 532:70 533:96 534:60 535:58 536:194.
Shinji: 1:60 2:160 5:120 6:135 10-13:60 15:34 16:40 17:40 20:34 21:34 22:33 23:33 40:50 41:70 42:80 43:60 44:150 45:152 60:62 61:65 80:60 81:45 82:40 91-93:60 501:60 502:186 503:100 504:60 505:90 506:70 507:60 508:70 509:70 510:60.
Shinji 005 (corrected, not Kaworu): 1:220 2:240 3:180 6:260 10:113 13:95 15-17:112 40:65 42:240 43:140 50:65 60:75 61:73. Shinji 006: 1:145 10:64 11:65 12:65 13:70 20:65 21-23:60 40:83 45:206 66-69:70.

### 5.1 Eva-01 variants: words of `<chrmake>` change which clip a slot plays

Flags 0x48a128 are set while the character is made (0x2ead70), the factory 0x2f6ed0 picks the class, whose vt 0x48 maps slot to clip.

| word (flag), fight | vtable | slot -> clip |
|---|---|---|
| none | 0x4838f0 | same |
| fork (1), 005, 006 | 0x484e80 | 60 -> 501, 61 -> 502; 55, 56, 62 and every slot from 80 on: none (0x310e70). So no jump attack, no special, no grab, no hold |
| vspiano (2), 003 | 0x4832c0 | 69 -> 507 |
| tutorial (4), 002 | 0x484d60 | same; writes the last walk type to mind +0x50 (0x310a90) and the last attack to +0x51 (0x310ad0) |
| bacillus (8), 013 | 0x4847c0 | 43 -> 515, 47 -> 516, 48 -> 517, 90 -> 518, 91 -> 519, 102 -> 520, 103 -> 521, 104 -> 522 (0x30fda0) |
| sword (0x10), 012 | 0x484c40 | 100 -> 523, 102 -> 524, 116 -> 510, 117 -> 511, 105 -> 525, 106 -> 526, 107 -> 527, 108 -> 528 (0x3109e0) |
| katsuragi (0x20), 016 | 0x484b20 | 105 -> 532, 108 -> 529, 109 -> 530, 110 -> 531 (0x310850); holdDistance 200 (0x310810) |
| otsufinal (0x40), 020 | 0x484a00 | 100 -> 533, 102 -> 534, 101 -> 535, 115 -> 536 (0x3105b0); holdDistance 200 (0x310570) |
| `<make BowlingManager>` exists, 010, 011, 021 | 0x4848e0 | 67 -> 503, 68 -> 504, 69 -> 505, 70 -> 506 (0x310440) |
| penpen (0x80), 014, chr 1 | 0x485ef0 | 1 -> 501, 100 -> 502, 102 -> 503, 80 -> 504, 82 -> 505, 81 -> 506, 90 to 93 -> 507 to 510 (0x31bd70) |

Fork (0x310ee0): clip events with signal 1 (501, frame 40) and signal 2 (502, frame 35). Signal 1: the shape of the fork (prop 402) is tested against the map's collision (mask 0x8000); a touch makes effect 403 at the fork. Signal 2: effect 403, clip 2, at the fork, always. What the effect does to the angel of 005/006 belongs to that enemy.

## 6. Lock-on

### 6.1 The lock object (0x305400, vtable 0x483d20, 0x14 bytes)

+0 target, +4 self, +8 marker window, +0xc active. The target is lock.target; the camera gets it every step as `(place+0xd0)+0x118`.

### 6.2 lock(on) 0x339bb0 (disassembly checked)

```
if L1/R1 held:
    if PRESSED this step: begin 0x305430:
        if no target, self exists and state not in {11, e, f}:
            active = 1; search(wrap(yaw of the character - pi), 45, 15)      // the way the character looks
    rx, ry = right stick / 10000
    if |rx| > 0.8 or |ry| > 0.8:
        a = atan2(rx, ry)
        if |a - lastAngle| > 0.5 or !out:
            lastAngle = a; search(wrap(yaw of the camera + a - pi), 60, 30)  // where the stick points on the screen
        out = 1
    else out = 0
else:
    target = 0; active = 0                                                  // released
update 0x305900 (6.4)
```

Yaw = `atan2(x, z)` of the turned +z axis. A character looks along its -z, the camera along its +z, so both angles come out as the yaw of the wanted direction: straight ahead for the press, and for the stick the same direction the left stick would walk in (up: a = pi, away from the camera; right: a = pi / 2). lastAngle is not wrapped: going past straight up (pi to -pi) counts as a change.

A search does nothing unless the lock is active: a press with nothing in front of the character still sets active = 1, so the right stick can find a target afterwards.

### 6.3 search 0x305540(angle, spread, step; disassembly checked)

```
list = fighters (world+0x20) and objects (world+0x38)                   0x2fb860
keep   type >= 3 and death == 0                                        0x2fc000
remove self, and what self holds                                       0x2fba60
remove friends: (type >= 4 and side != 0 and same side); if self.type < 4 the list is emptied   0x2fbea0
if there is a target: remove it; reference = its position, else reference = own position
s = spread; found = none
while s > 0:
    list = those with |wrap(atan2(t.x - ref.x, t.z - ref.z) - angle)| < s degrees     0x2fc3f0, 0x2fcf60 (strict)
    if list is empty: break
    found = list; s -= step
if found: target = the one nearest (3D) to the reference; restart the marker's animation
```

(The code adds pi to the angle and takes the vector from t to ref: the same.) So the narrowest cone that still holds somebody decides (45, 30, 15 or 60, 30 degrees to each side), then the distance. **Switching looks from the old target, not from the player.** No range limit. Objects of type 3 (cars, trees, the piano, the bowling hammer) and fighters without a side can be locked as long as they are alive. If nothing is found the old target stays.

Things without a side: "friend" needs both sides nonzero and equal, so a fighter without a side word (Pen Pen in 014, char 4 in 015) is a valid target.

### 6.4 update 0x305900: losing the target, the marker

- Does nothing while there is a battle scene (0x48a0f0) without an event list (+0x10c is 0) or whose list is done ((+0x10c)+0x18 is not 0): once the fight is won or lost, lock and marker stand still (corrected: no HUD object, talk or pause; rules.md 1.3).
- Lost (target = 0, active = 0) when target.death != 0, target+0xb6 != 0 (invisible, see 14), or target.holder == self. No new target is chosen: the player must press L1/R1 again.
- Not lost by distance, walls, or being hurt.
- Marker = window 55 (0x34d380; made when a target appears, closed when it is gone). On a new target its animations restart: `0x34bd30(w, 1)`, `0x34bbd0(w, 1, 0, 0)`, `0x34bbd0(w, 2, 0, 1)`.
- Place: `p = target position; p.y += target.height * (type < 4 ? 0.5 : 0.7)`; multiplied with the camera's view matrix (camera object +0x20), `(X, Y, Z)` out of it: `x = (X/Z - 0.5) * -640, y = (Y/Z - 0.5) * -480`, given to the window as its offset (0x34add0). Z < 0 (behind the camera): hidden (window vt 0x44). In a rewrite: project p and put the marker there.

### 6.5 What the lock changes

Movement: 4.3 (facing at once, walking in four directions). The step uses `dir`, so with a lock it goes sideways around the target. Attacks and grabs do **not** turn to the target; the character faces it only because move does while the stick is out. Camera: `cam+0x118` (camera's spec).

### 6.6 Not lock-on

- 0x304b70 is the head look-at (character +0x24c), nothing to do with the target of the player.
- 0x305d60 to 0x3072e0 with the vtables 0x483d60 to 0x483f40 are the **conditions of `<event>`, `<win>`, `<lose>`** (for example 0x306170 player dead, 0x305fd0 all angels dead, 0x306ce0 Tutorial): rules. Only 0x306ce0 reads the control (8.5).
- `<cammode chrlock>` and `<cammode chrunlock>` (0x2ea770) make the camera follow a character chosen by the script; no script below 100 uses them. `<cammode LCL>` (0x2e2830) is used by 015.

## 7. Automatic aim

None. The handlers punch, kick, airAttack, special, grab, throw and step contain no search and no turning (4.1; read in full). The attack goes where the character looks. Only a caught or wrestled character is turned towards its partner (0x2deb10, both face each other at 0.5236 rad per step).

## 8. Variants for single fights

What is not listed is the player mind of section 4.

### 8.1 Mind 3, piano (003; vtable 0x4875e0)

jump 0x33af20(value; disassembly checked; value is the pressure of triangle): `if value > 3000 and standsOn is a character with number 202 to 206: attack(9)` (only 203, 205 and 206 ever carry anybody, fight03.md 4) = slot 69, clip 507 (120 frames), technique 9, hit in frames 58 to 66 with bit 4 (stamping a note); else the normal jump. The attack request needs state 0, 1, 3, 6 or 9.
(start.txt of 003 has two `<chrmani 3>`; they are the two branches of one choice, not two players.)

### 8.2 Mind 4, music (004, Shinji 6 at his instrument; constructor 0x33aff0, vtable 0x487650, +0x38 counter)

- think 0x33b090 (disassembly checked): `char+0x2d0 = (1 - rightStickX / 10000) / 2`, then the player think. The y of the right stick is read and not used. char+0x2d0 is the position of the bow or arm (0 = right, 1 = left).
- (added) How it is used, 0x31b0c0 (after the normal update 0x2ddd70, not in states 5, 14, 16, 17): time = char+0x2d0 * length of the clip in slot 69 (1.1667 s; +0x2c8). In clip 69 (standing) or 69 - dir (walking, slots 10 to 13) all 17 bones 1095 1003 1039 1020 1021 1004 1006 1005 1011 1057 1093 1074 1075 1058 1060 1059 1065 are read at that time (0x4794b0) and written over the pose of the running clip: rotation slerp, position and scale linear between two keys. There is no smoothing: the arm follows the stick in the same step (oracle: stick 0, 1, -1, 0.5 gives 0.5, 0, 1, 0.25).
- punch, kick, grab are empty. Slot 6 is missing, so no guard; slots 20 to 23 exist, so the step works.
- onHitTaken 0x33b160: vibration; the first three times a talk line, then never again: voices mst2000025, rei2000008, mst2000027 with the texts (string table 0x450df0, 0x9c to 0x9e) シンジくん！ / 碇くん！ / シンジくん！！！, portraits 1, 3, 1. The counter goes up even if the line cannot be shown.
- Notes are judged by the music manager 0x341bb0 (rules, hud), which reads action 0x12 itself. The direction of the stick is a zone 1 to 4 (0x342a70): 1 at -0.9 and less, 2 between -0.9 and 0, 3 between 0 and 0.9, 4 above 0.9 (0 at exactly 0 or 0.9). Same zone as the note: 1 (best); same side: 2 (right); other side: 0 (wrong); already judged: 3. Green arrows are 2 and 3 (tilt a little), orange 1 and 4 (all the way): pausehelp of 004.

### 8.3 Mind 5, bowling (010, 011, 021; constructor 0x33b250, vtable 0x4876c0)

Fields: +0x38 state machine (vtable 0x487730; a change takes effect at the next think, 0x33b590), +0xc8 thrown, +0xcc guide effect, +0xd0 ball, +0xd4 released. start 0x33b550: state A.

**State A** (0x33b5a0):

```
if !thrown: player think
else (no control at all):
   cam = place+0xd0; mgr = BowlingManager 0x48a11c
   if cam.subject (+0x114) == 0: thrown = 0
   else if !mgr+0x250:
       if held == 0: cam 0x2e26f0; cam.subject = ball; blend 60 frames (0x2e23e0); mgr+0x250 = 1     // follow the ball
   else if ball velocity x*x + z*z < 1.0:
       fade out over 10 frames; when black: cam 0x2e2190 (or 0x2e2090 if refused), cam.subject = owner, fade in over 60, thrown = 0, mgr+0x250 = 0
```

**throw** (square while lifting) 0x33ba50: if held.number != 302 (the hammer) -> normal throw. Else, if the state is not b: 0x3101b0 (state 2 slot 67, clip 503, then slot 68, clip 504; window 53 with the texts "で投球" and "左右で方向調整"), camera 0x2e27a0, blend 60, state B.

**State B** (0x33b740, disassembly checked):

```
if grabButton held and held != 0:
    0x310260: request state 2 slot 68 (loops), not while slot 67 runs; released = 0
else if !released:
    0x3103a0: state 2 slot 70 (clip 506), then idle; released = 1
if released:
    if held == 0: camera 0x2e2190, blend 60, state A
    remove the guide effect
    return
guide effect 410: made if missing, kept at the owner's place and rotation, clip 1 once idle
turnTo(own speed, own rotation * (0, -(moveX / 10000) * 0.017453292, 0, 1), until there)     // about 2 degrees per step at full stick; stick right turns right
square PRESSED: 0x3102d0: state b slot 69 (clip 505, 140 frames, release event 13 [400, 0, 10] at frame 90), then idle;
                one of five shouts (voices snj0060235 to 239, texts 0x83 to 0x87), guide removed, thrown = 1, ball = held, camera 0x2e2190, blend 60, state A
```

The dead zone does not apply to the turning in B. The shouts: うおぉぉぉぉぉぉッ！！ / 行っけぇぇぇぇぇッ！！ / 食らえぇぇぇぇぇッ！！ / 当たれぇぇぇぇぇッ！！ / 必殺！　ポジトロンハンマー！！
The character (0x310490) shows window 53 with "で投球フォーム" while it holds chr 302, closed otherwise.

### 8.4 Mind 6, Shinji against Kaworu in the LCL (015; vtable 0x487920, +0x38 remembered target)

- lock 0x33d270 (disassembly checked):

```
inAir = state 7 or 8
if inAir: if target: remembered = target.  target = 0, active = 0           // whatever the button does
else if L1/R1 held:
    if remembered: target = remembered (0x305530), remembered = 0      // active stays 0: see below
    else if pressed: begin
    right stick as in 6.2 (60, 30)
else: remembered = 0; target = 0; active = 0
update
```

  A target taken back after a jump leaves `active` = 0, and the search asks for it (6.3): until L1/R1 is pressed anew the right stick cannot switch. Looks like a slip; a rewrite may set active = 1.

- faceLock 0x33d520 (disassembly checked): the normal one, then in state 3: `P = position of the camera's target node; pitch = atan2(P.y - own.y, hypot(P.x - own.x, P.z - own.z))`, turnTo(own speed, (pitch, own yaw, 0), until there). So he tilts up or down while swimming with a lock. Everything else as mind 1. The floating itself belongs to his character class (0x486000) and the camera mode LCL.

### 8.5 Mind 7, tutorial (002; constructor 0x33a620, vtable 0x487550; data 0x48a12c = this mind)

Fields: +0x3c -> bits, +0x4c step (-1 at the start), +0x50 last walk type, +0x51 last attack (both 9 = none), +0x52 being sent back, +0x53 which point, +0x54 to +0x5c -> three ImpossibleMovePoint, +0x60 to +0x68 -> three ReturnPoint.

| bit | opens | text in the middle of the screen |
|---|---|---|
| 0 | move, getUp | left stick moves |
| 1 | jump, grab | triangle jumps, L2/R2 grab |
| 2 | punch, kick, airAttack, throw, guard, special, step | square, cross, circle, stick while guarding dodges |
| 3 | lock, cower | (defeat the angel) |

Each handler is a wrapper (0x33a8d0 to 0x33abc0): bit set -> the normal function, else nothing.

Next step: when the centre text of the tutorial window goes away (0x344a80): `step += 1; set bit(step)` (0x33a7b0; bits above 3 ignored). The text goes away after cmn[0x230] = 60 **seconds** or as soon as circle (action 9) is held; until then the fight stands still (rules, centre text).

think 0x33a840:

```
if bit 3 is not set:
    if sentBack: walk back (below); return
    if nearer than 200 (xz) to ImpossibleMovePoint[i] (0x33aca0): sentBack = 1, which = i; return
    lastWalk = lastAttack = 9
else sentBack = 0
player think
walk back 0x33ad30: turn to ReturnPoint[which] (own speed, once), run(0) every step; at 20 or nearer: sentBack = 0
```

| i | ImpossibleMovePoint | ReturnPoint | (start.txt) |
|---|---|---|---|
| 0 | 907, 2, 292 | 435, 2, 93 | |
| 1 | 3383, 2, -3815 | 2967, 2, -3811 | |
| 2 | 1681, 2, 1341 | 1454, 2, 1845 | |

What ends a step (condition `<Tutorial>`, 0x306ce0; it takes the highest open bit, looks at chr 101):

| step | done when |
|---|---|
| 0 | state 3 for more than 1.0 s without a break |
| 1 | one jump (state 7 or 8) that has ended, and one step in state c (grab), judged when state is not c |
| 2 | lastAttack was 0 once, was 1 once, and one step (state 5) has ended; judged when state is not d |
| 3 | never (the fight) |

onHitTaken 0x33abf0 (disassembly checked): vibration; if the attacker's type is 4 or more and attacker+0x30c != 0 (the angel's tentacle): attacker+0x30d = attacker+0x30e = 1, attacker+0x318 = distance in xz, **owner.mindOff = 1**, hurt(1) 0x2e07b0. The angel (mind 110: 0x324640, 0x324680) sets mindOff back to 0.
`<chrsynchroratestop on>` holds until the end of the last tutorial talk.

### 8.6 Mind 8, bacillus (013; constructor 0x33bdb0, vtable 0x487800)

punch, kick, grab, jump and getUp are empty (0x33ce30 to 0x33ce70). Left: move, step, guard, lock, special, and two little games. State machine +0x38 (vtable 0x487870): A think 0x33c200, B enter 0x33c680 and think 0x33c6f0, C think 0x33cdb0.

Fields: +0xf4 enemy (first living type 6), +0xfc count, +0x100 to +0x10c last values of LX, LY, RX, RY (-1000 at the start), +0x110, +0x114 phase, +0x118 timer, +0x120 stillTimer, +0x124 noControl, +0x128 hurtTimer, +0x12c button, +0x12e still, +0x12f passThrough, +0x130 off.
Handshake: char+0x2e0 (player says), char+0x2e4 (enemy says "I sit on you"); mind 112 +0x2a1 (stamp game on), +0x2a8 (stamp now), +0x32d (stamp landed).

start 0x33c120: data 0x489cbc = cmn[0x1d4] = 80 (shakes needed), 0x489cc0 = cmn[0x1f0] = 0.

**Being jumped on.** onHitTaken 0x33c190: own hp > 0 and attacker.number == 217 -> 0x30fb20: request e, slot 43 then state e slot 47, char+0x2e0 = 1. The angel (0x32dcc0) sets char+0x2e4 = 1 when it has arrived; then A calls 0x30fb90 (state f slot 48, then state 1 slot 91), count = 0, state B.

**State B, shake it off** (enter: stillTimer 0, hurtTimer = cmn[0x234] = 180, the animation of the stick windows starts at frame 24 for AnalogStick and 0 for AnalogStick2, and goes on by 3 frames per step; corrected, was the other way round: 0x33c680 writes 24 to +0x70 of *0x48a114, and that is the window with the vtable 0x487c20, AnalogStick, 0x3430f0):

```
only in state 1, with hp > 0 and both windows there
lock(off)
for each stick with x*x + y*y > 0.09, for each axis v:
    if (v > 0 and last <= 0) or (v < 0 and last >= 0): count += 1
last = v for all four axes, always (also at rest: last = 0)
stillTimer -= dt
if count changed: still = 0; stillTimer = 24; request state 1 slot 91
else if stillTimer < 0 and !still: still = 1; request state 1 slot 90
if !still: clip time = clamp((1.05 - (x + y) / 2) / 2 * L, 0, L) / 60      // x, y of the stick that is further out; L = length of slot 91 (164)
if count > 80: noControl = 60; passThrough = 1 for 120 frames; idle; char+0x2e0 = 0; state A; windows hidden
else: hurtTimer -= dt; at 0: hp -= cmn[0x238] = 8 (0x30fed0, can kill), hurtTimer = 180
```

A full circle of one stick is 4 changes, so 81 are about 10 circles of both sticks. Because rest is stored as 0, letting go and pushing the same way again counts too: every single press of a direction is one. passThrough: when the 120 frames are over char+0x211 = 0 (collision with characters on again).

**State A**: off (+0x130) -> nothing. No enemy or mind112+0x2a1 == 0 -> player think, but only while noControl <= 0 (phase = 0). Else the stamp game, lock off, no other control:

| phase | |
|---|---|
| 0 | mind112+0x2a8: timer = 60, 0x30fcb0 (state d slot 102 then slot 103: the foot goes up), phase 1 |
| 1 | a random button of 8 is shown in window 52; phase 2 |
| 2 | timer -= dt; timer <= 0 (too late): char+0x2e0 = 3, phase 5, timer = cmn[0x218] = 200, state C. The right button pressed: char+0x2e0 = 2, phase 3, sound 1073. One of the other seven: char+0x2e0 = 3, phase 5, timer = 180, sound 1074, state C. Window hidden each time |
| 3 | mind112+0x32d: char+0x2e0 = 4, 0x30fd20 (state d slot 104, then idle, char+0x2e0 = 0), phase 4 |

Buttons (data 0x450dc0, pictures = nodes of window 052, data 0x450dd0, 0x346a30): L1 105, L2 106, square 103, triangle 102, circle 101, cross 104, R1 107, R2 108. The right button is tested first, so pressing two at once counts as right.
**State C**: timer -= dt; below 0: 0x30fd20, window hidden, state A.

Stamp hits (0x30fe30, onHitGiven of the character): slot 104 is clip 522 (135 frames), hit in frames 12 to 30 with bit 4. If the victim is an Eva: the normal onHitGiven only. Else char+0x2e0 = 0, normal onHitGiven, then: victim's hp < 1: state 1 slot 104, nothing after it, mind off (+0x130 = 1); victim still alive: idle at once.

### 8.7 Mind 9, Pen Pen (014, Shinji; constructor 0x33cf60, vtable 0x4878b0)

punch, kick, cower are empty; jump has no clips. So: walk, run, step, guard, grab, lock.
grab 0x33d130 (disassembly checked):

```
if state == 3 (walking or running): grab(2): slot 100 -> clip 502, the leap (186 frames, catches in frames 35 to 50, bit 4)
      particle 4 (0x352bf0, d/ptd/004.ptd) for 60 frames where he stands; voice snj0030044 (string 0x77) if nobody talks
else: watching = 1; phase = 0; grab(1): slot 80 -> clip 504
```

think 0x33d030 after the player think: watching and phase 0 and state c -> phase 1; phase 1: something in the hands -> voice snj0060122 (string 0x78) if nobody talks, done; or back in state 1 -> done. No sync test here (0x2fae60 is not asked either). The penpen class writes the last gait (0 walk, 1 run) to char+0x2c4 (0x31bcb0); Pen Pen's mind 113 reads it and sets it back to 0 (0x32f330, 0x32f5c0): running is heard, walking is not (meaning *inferred*; enemies).

### 8.8 Mind 10, sword (012; constructor 0x33bbd0, vtable 0x487770, +0x70 time, +0x74 told)

think 0x33bcd0: player think; time += dt; once above 600: talk text まず弐号機の動きを何とかしないと・・・ (string 0x38, no voice, portrait 0).
While wrestling (holdType 2): square = rideAttack(1, 1): slot 116 (clip 510, hit 48 to 56, bit 1), technique 201; cross = rideAttack(1, 2): slot 117 (clip 511, hit 32 to 40, bit 0x1000), technique 202; triangle = rideAttack(2, 0): slot 115, technique 200, throws off (0x33bd60, 0x33bd70, 0x33bd80). Then idle, or hold again if L2/R2 is still held.

## 9. Who plays with what

| fight | character | mind | words, remarks |
|---|---|---|---|
| 1 | Shinji 1 | 1 | |
| 2 | Eva 101 | 7 | tutorial; sync held still until the fight proper |
| 3 | Eva 101 | 3 | vspiano; optional |
| 4 | Shinji 6 | 4 | music |
| 5, 6 | Eva 101 | 1 | fork; sync held still |
| 8, 19, (9, 7 cut) | Eva 101 | 1 | 19, 20: `<chrsynchrorate rate=120>` |
| 10, 11, 21 | Eva 101 | 5 | bowling |
| 12 | Eva 101 | 10 | sword |
| 13 | Eva 101 | 8 | bacillus |
| 14 | Shinji 1 | 9 | penpen |
| 15 | Shinji 5 | 6 | LCL (corrected; the opponent is Kaworu, chr 4, mind 109) |
| 16 | Eva 101 | 1 | katsuragi |
| 20 | Eva 101 | 1 | otsufinal |

(17, 18 cut; mind 1.) **Helpers of the player never use this class.** They have their own minds: 1: chr 2 mind 102; 4: Eva 104 mind 104; 5, 6: 104 mind 105; 8: 102 mind 120; 13: 102 and 104 mind 115; 16: 102 and 104 mind 118; 19, 20: 102 and 104 mind 119.

## 10. Help texts against the code

Tutorial 002/001 to 004: left stick walks, further out runs; triangle jumps, L2/R2 grab; square punches, cross kicks, chains grow with the sync rate; circle guards, stick while guarding dodges in that direction; L1/R1 lock. pausehelp of 002: grab, then square throws. **All true in the code.**

Never explained by the game: the special (circle, stick fully forward, L2/R2 held); cross in the air; stronger triangle = higher; jumping while lifting; right stick changes the target; stick at 0.9 is the border to running and stepping.

pausehelp of the others: 001 L2/R2 grab, pull the tentacle out. 005, 006 square: fork against buildings, cross: fork at close range. 010 look for the hammer with L2/R2. 011 take the hammer, giant bowling. 012 after grabbing square or cross. 014 walk up from behind while he walks slowly, leap with L2/R2 while walking. 004 tilt the right stick to the arrows, green a little, orange far. 020 L1/R1 helps not to lose sight of the enemy. 013 (stamp on it), 019 (do not forget to guard) and 021 (go to Unit 02 at the station) name no buttons. 003, 008, 015 and 016 have no pausehelp.

**Window 054 lists the buttons of the story only** (string table 0x4c to 0x56: confirm, cancel, log, menu, voice, hide windows, auto text, skip, sub menu, button help). Nothing about fights. A rewrite needs its own list.

## 11. Details for the builder

- Order inside one step matters: the idle request comes before think, so a walking character stops in the step in which no walk is asked for, and any stronger request overrides walk.

- `want += back * -3` in the air is per step, not times dt: at a fixed 60 steps it is the same.
- The jump reads the button's **value** in the first step in which it is not 0, so on the original pad a slow press gives a weaker jump. A key gives 10000 = full strength.
- Lock is held, not switched. Losing the target needs a new press.
- d-pad and keys give length 1.41 on diagonals; walking does not care (>= 0.9 is a run), air control and the jump do (jump limits to 1, air control does not).

## 12. Proposal: keys and gamepad

The original needs: move with two speeds; guard, step, punch, kick, jump, grab (held), throw, lock (held), choose target, special, get up, cower, pause; the right stick's x with two depths (4); two sticks shaken (13); eight single buttons (13).

### 12.1 Keyboard (by `event.code`, so that the place counts, not the letter)

| key | original | does |
|---|---|---|
| W A S D | left stick, fully out | run; two keys = diagonal, shortened to length 1 |
| left Shift + W A S D | left stick at 0.6 | walk (creep up on Pen Pen, 14) |
| J | square | punch, throw, bowl |
| K | cross | kick, air attack |
| L | circle | guard; + direction = step |
| I | triangle | jump; Shinji covers himself |
| Space (thumb) or E, held | L2 (E), R2 (U) | grab and hold |
| Q | L1 | lock: **press once = on, again = off** (choice "hold" in the options) |
| arrow keys, or `,` and `.` for left and right | right stick | choose another target |
| J K L I | | get up (any of them, held) |
| P or Escape | START | pause, as in the story |
| Enter | circle for texts only | closes the tutorial text |

- Left hand: W A S D, Shift, Q, Space. Right hand: J K L I and the neighbours. Special = W + L + Space, a combination almost every keyboard can report.
- Do not use Ctrl (Ctrl+W closes the tab), Alt or Tab. Key repeat must be ignored. All keys are released on blur.
- Fight 4: A far left, S a little left, K a little right, L far right (values -1, -0.6, 0.6, 1), while W and D are not needed: he stands. If walking must stay possible there, use the arrow keys for left and right, with Shift = a little.
- Fight 13, shaking: W A S D is one stick, I J K L the other; with the rule of 8.6 every press of any of the eight keys counts once. 81 presses are needed and every 3 seconds cost 8 hp; consider fewer for keys.
- Fight 13, eight buttons: Q = L1, E = L2, U = R2, O = R1, J square, K cross, L circle, I triangle. The window should show the key's letter.
- Fight 10, 11, 21: hold Space, A and D aim, J throws.

### 12.2 Gamepad (Gamepad API, mapping "standard")

| index | original |
|---|---|
| axes 0, 1 | left stick, right and down positive; value = axis (dead zone 0.3 as in 2.3) |
| axes 2, 3 | right stick |
| 0 bottom | cross: kick |
| 1 right | circle: guard, step |
| 2 left | square: punch, throw |
| 3 top | triangle: jump |
| 4, 5 | L1, R1: lock, held as in the original |
| 6, 7 | L2, R2: grab; held from value 0.5 (the original wanted 0.8 of its own range) |
| 9 | START: pause |
| 12 to 15 | d-pad up, down, left, right: move |

Face buttons report 0 or 1: jump strength 1. Vibration: `gamepad.vibrationActuator.playEffect('dual-rumble', ...)` where it exists, with the table in 2.4 (weakMagnitude = small, strongMagnitude = large, duration = frames / 60).
Confirm in menus: the original uses circle; western pads expect the bottom button. Keep what the story part already does.

## 13. Names (additions to names.md)

| name | what |
|---|---|
| mindOff, char+0x254 (names.md; rules.md calls it locked) | 1 = the mind does not think; set by `<chrmani>` and at the end of a fight, cleared by `<battlebegin>` and by the end of any battle script |
| gait (name from body.md) | 0 walk, 1 run, 2 weak walk, 3 weak run: "type" of walk and run in this file |
| world+0xa8 | the player's character, set by the player mind's start |
| camera(place+0xd0) +0x114 / +0x118 | subject / the player's locked target |
| state 6 | **cower** (slot 5; same name in body.md): Shinji covers himself, triangle held, invincible |
| state 9, a | **guard** (slot 6) and **holdGuard** (slot 85): confirmed |
| slots 0a, 0f, 1e, 23 + dir | walk, **run** (0f is the run, not a slow walk), tired walk and tired run (below sync 0.4) |
| direction | 0 forward, 1 left, 2 right, 3 back |
| state b | also the throw (slot 88) and bowling (slot 69), not only rideAttack |
| bacillus char+0x2e0 | 1 jumped on, 2 right button, 3 wrong or late, 4 stamp |

## 14. Unknown

(Settled and taken out: 6.4 the list's "done", 2.4 the motors, 8.2 Shinji's arm.)

- Which enemies become unlockable when (target+0xb6): the angel 214 of fights 5 and 6 is made with it (setup 0x31c660) and sets and clears it with its clips 63 and 62 (0x31c850): **the invisible angel cannot be locked**, a lock on it falls off in the same step. The other writer, 0x30f5e0, is the hit bowling pin 303 (corrected: known now). Details: enemies.
