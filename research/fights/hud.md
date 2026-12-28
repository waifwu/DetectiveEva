# Everything drawn over a fight

Owner: reader "hud". Covers windows 001 to 007, 009, 047, 048, 052, 053, 055, 058, 059, window 008 as far as fights use it, and the two managers behind them (music game, bowling).
Marks: no mark = read in the code or the data files; **[P]** = seen in a picture I rendered with the files; **[I]** = inferred; **[U]** = unknown. Every number was checked in the disassembly where floats are involved.
Names of characters' fields: names.md. `dt` = 1 per step of 1/60 s, `seconds` = 1/60 (data 0x489c60, 0x489c64). `cmn[..]` = value of cmnparam.hpd at that byte offset.

## 0. Short version

- **There is no gauge for the enemy, no name, no damage or combo number, no "win" or "lose" picture, no clock, no blinking at low HP.** Only the player's side is shown. (windows-story.md part 4 guessed otherwise; see 14.)
- HP is one green bar in window 001. A hit cuts it off at once and leaves a red piece over the lost part, which fades in 100 steps. Healing fills the bar in 10 steps.
- Eva 01 also gets window 009: the sync rate as a number, and the upper half of a blade that turns only above 100 %.
- All windows appear by `<make X>` in start.txt, as soon as their files are there. They all close together when the fight is decided (0x305df0).
- Radar: fights 5 and 6 only. Progress of the pins: 10, 21, 11. Rail with arrows: 4. Two sticks and one button: 13.
- The lock-on marker is a window (055) that is moved over the target every step.

| window | class, constructor | what it is | made by | place (wx, wy, wz) | shift in pixels |
|---|---|---|---|---|---|
| 001 | Gauge 0x3436c0, vt 0x487d30 | HP and face | `<make Gauge>` or `<make GaugeBasillus>` | 310, -110, 500 | 10, 350 |
| 009 | vt 0x487d90 | sync rate | 001, only for character 101 | 310, -110, 500 | 10, 350 |
| 048 | 0x34d380, vt 0x488480, made in 0x3432b0 | red eye on 009 | 001 with GaugeBasillus, at the first hit | child of node 102 of 009 | about 413, 352 (middle) |
| 002 | Radar 0x347550, vt 0x488140 | radar | `<make Radar>` | 300, 220, 500 | 20, 20 |
| 007 | 0x34d380, vt 0x4880e0 | rings on the radar | 002, while effect 403 runs | child of 002 at (-40, 0, 0) | |
| 006 | 0x346260 | how far the pins have come | `<make BowlingWindow>` | 315, 235, 500 | 5, 5 |
| 053 | 0x346500, vt 0x487e90 | help "square button" while bowling | character 101 (bowling class) 0x310490, 0x3101b0 | 320, 240, 500 | 0, 0 |
| 003 | made by 0x340b50 | rail of the music game | `<make MusicGameManager>` | 320, -160, 1000 | 0, 400 |
| 005 | 0x3427f0, vt 0x487a50 | one arrow | music manager 0x3417c0 | moves, z 999 | |
| 004 | 0x342bd0, vt 0x4879f0, made in 0x341fe0 | Great!, Good, Bad, Miss | music manager | 200, -170, 1000 and nearer | 120, 410 |
| 047 | 0x342d00, vt 0x487c20 (AnalogStick, data 0x48a114) | right stick | `<make AnalogStick>` | 30, -40, 400 | 290, 280 |
| 047 | 0x342d00, vt 0x487bb0 (AnalogStick2, data 0x48a110) | left stick | `<make AnalogStick2>` | 140, -40, 400 | 180, 280 |
| 052 | Continuation 0x346870, data 0x48a14c | press this button | `<make Continuation>` | 300, 220, 500 | 20, 20 |
| 055 | 0x34d380, vt 0x488480, made and moved in 0x305900 | lock-on marker | lock object of the player's mind | follows the target, z 0 | |
| 058 | 0x346ae0, vt 0x488080 | PAUSE | START, 0x3393d0 | 320, 240, 0 | 0, 0 |
| 059 | 0x34e010, vt 0x487ff0 | help text of `<pausehelp>` | 058 | 320, 240, -10 | 0, 0 |
| 008 | Talk 0x344570, data 0x48a120 | portrait, one line of text, big text | `<make Talk>` | 320, 240, 300 | 0, 0 |

Which fight has what: Gauge in 1, 2, 5, 6, 10, 11, 12, 16, 19, 20, 21. GaugeBasillus, AnalogStick, AnalogStick2, Continuation in 13. Radar in 5, 6. BowlingWindow and BowlingManager in 10, 11, 21. MusicGameManager in 4. Talk in 1, 2, 4, 5, 6, 8, 10 to 16, 19, 20. **No gauge in 3 (the line is commented out), 4, 8, 14, 15.** `<pausehelp>` in 1, 2, 4, 5, 6, 10 to 14, 19, 20, 21.

## 1. Rules for all of them

**Coordinates.** World of the window layer: x to the left, y up, 640 x 480, smaller z in front. A window at (wx, wy, wz) moves its picture by (320 - wx, 240 - wy) pixels. All "picture" coordinates below are final pixels, x right, y down.

**Order from back to front** (z): 003 and 004 (1000, each new word 1.5 nearer), 005 (999), 001 002 006 009 052 053 (500; 048 just in front of the blade of 009), 047 (400), 008 (300), 057 loading (200), 055 and 058 (0), 059 (-10), then the big text of 008: black plate -100, shadow -190, letters -200.

**Clips.** `play(slot, replace, loop)` = 0x34bbd0. `replace` breaks off everything; a looped clip waits behind the others and gives way to any new one. The common start 0x34b340 plays 1 once, then 2 looped, unless said otherwise. Closing (0x34bd40) = clip 3 with replace; the window is destroyed when it is over (base update 0x34bd80), or in the next step if it has no clip 3 (table in 13). A clip that is over keeps its last frame.
Hiding (vt+0x44, 0x34bf20) makes all meshes invisible and the clips go on.

**`<make X>`** (0x2ead70): the script waits only until the files are loaded, then the window starts (start = vt+0x20). So the HUD opens while start.txt still runs, before `<battlebegin>`.

**Pause and big text.** While they halt the game, window objects with the normal pause bits rest, clips included. Exempt: 058, 059, and 008 while it shows the big text (their bit 8 is cleared, 0x346cf0, 0x346210).

**The end of the fight** (0x305df0, state function 0x2e9be0; rules.md 1.3): when a condition is met, `0x2fe6d0(scene+0x110)` closes **every** window of the window manager (data 0x48a014, vt+0x3c of each) in that step. The switch is a byte that the constructor 0x2fe6b0 sets to 1; I found nobody who clears it. Afterwards the end script runs without a HUD. 001 closes 009 (0x343850). The music manager sees that 003 closes and stops everything (7.6).

**Cutscene parts inside a fight.** No command that hides the HUD for a while was found. The scene in fight 13 with character 217 is drawn with the HUD still there unless its mind hides something [U].

## 2. Window 001, HP

Files: `win/001`, texture 001. Clip lengths: 1 opening 140, 2 idle 10, 3 closing 30, 4 hit 80. Functions: constructor 0x3436c0, load 0x3438a0 (also loads 009, and 048 with GaugeBasillus), start 0x343900, update 0x343e70, close 0x343850.

| node | what it is [P] | picture, idle clip | driven by |
|---|---|---|---|
| 100 | blue frame with cables | x 25 to 194, y 265 to 470 | clip |
| 101 | glass, black, alpha 0.7, no texture | behind the frame | clip; dark red in clip 4: (0.42, 0, 0) at frame 10, stronger at 25 |
| 104 | face, 125 x 128 | middle (115.3, 354.5) | UV animation `001_face` |
| 110 | green bar | see below | HP |
| 111 to 114 | four red bars | the same place, each 0.5 nearer | HP lost |

Clip 1: the parts fly in and grow from the lower left. Clip 4: the whole gauge jumps by up to about (16 left, 10 down) and comes back, the glass turns red.

**Faces.** UV shift of node 104 at time 0, 10, 20 (shifts (0, 0), (0.25, 0), (-0.5, -0.5)): 0 = Shinji in the plug suit, 10 = head of Eva 01, 20 = Shinji in the school shirt.
Character 101: 10. Character 1 (Shinji on foot): 20. Any other number keeps 0 (0x343900, 0x343e70). While window 008 speaks with `chr` 0 or -1 (the pilot himself), a face at 10 shows 0, and 10 again afterwards (0x346070).

**The bar.** A slanted picture inside the texture; its rectangle is x -54 to 54 in the node, picture x 61.8 to 169.8, y 384.5 to 438.5, z -1.5 (110), -2, -2.5, -3, -3.5. UV: green u 0.01563 to 0.23438, red u 0.26563 to 0.48438, both v 0.82031 to 0.92969.
`setBar(bar, r, side)` = 0x3442a0. The left edge is xL, uL and the right edge xR, uR of the untouched mesh (kept at the first use):

```
side 0: right edge = L + r * (R - L)          // the bar grows from the left
side 1: left edge  = R - r * (R - L)
both x and u are set, so the picture is cut and not squeezed
```

**Fields:** last ratio +0x7c, t +0x80, delta +0x84, alphas +0x88 to +0x94, next red bar +0x9c, settled +0xa1 (starts 1), face set +0xa3, faceTime +0x98, bacillus +0xa0.

**start:** place; make UV animation and bars; red bars get colour (1, 1, 1, 0) and are not drawn. If the player's character (`world`+0xa8) exists already: last = hp / hpMax. (`rec` = stats+8: hp +8, hpMax +4, both int.)

**update, each step (0x343e70):**

```
base update
p = world.player; if none: return
if p.number == 101 and no 009 yet and not closing: face 10 (if no face yet); make 009 at the same place, loading at once
if p.number == 1 and no face yet: face 20
r = p.hp / p.hpMax
if r < last: hit(r) else: rise(r)
for i in 0..3:                                   // the red pieces
  a = alpha[i] - 0.01
  if a > 0: alpha[i] = a; show red[i]; its colour = (1, 1, 1, a)
  else: hide red[i]
if 009 exists: showSync(p.vt(0xdc)(), 009.currentClip != 1)

hit(r):                                          // 0x343b90
  if the clip of 001 and of 009 is 2 or none: play 4 once (replace), then 2 looped, on both
  setBar(110, r, 0)                              // at once
  if next >= 4: next = 0
  alpha[next] = 1; red[next] colour white, alpha 1
  setBar(red[next], 1 - r, 1); setBar(red[next], last, 0)     // covers r .. last
  next += 1
  if 009 and bacillus: redEye()                  // 4
  last = r

rise(r):                                         // 0x343d70
  if r != last: settled = 0; t = 1; delta = r - last
  t = max(t - 0.1, 0)
  if !settled: setBar(110, r - delta * t, 0); if delta * t == 0: settled = 1
  last = r
```

A second hit while clip 4 runs does not start it again. If the ratio at the start is below 1 (fights 6, 11, 21 after `restore`), the bar is still drawn full until HP change for the first time, because nothing calls setBar before; a slip of the original [I from the code, not seen running]. Better in the rewrite: setBar(110, r, 0) at the start.

## 3. Window 009, sync rate

Same place as 001. Clips: 1 opening 155, 2 idle 120 (both blade halves float a little), 3 closing 30, 4 hit 80 (glass red as in 001). Start 0x343240 and 0x3434d0. Close: common.

| node | what it is [P] | picture |
|---|---|---|
| 100 | blue holder | middle (506.4, 406) |
| 101 | black glass, alpha 0.7 | (537, 389) |
| 102 | upper half of a dark blue shape like the head of the Eva, alpha 0.8, scale 0.77. **It turns** | node at (439.9, 342.9) |
| 103 | its lower half, does not turn, alpha 0.8 | node at (440.3, 365.5) |
| 120, 121, 122 | big digits | x 492.9, 510.9, 528.9, y 389 |
| 123, 124 | small digits, scale 0.65 | x 551.4, 563.4, y 394 |
| 125, 126 | point, percent sign | fixed |

```
showSync(value, free):                           // 0x343560
  n = int(value * 10000)                         // 43.1 % = 4310
  text = n padded with blanks on the left to 5 digits; a blank shows the cell of 0 -> 043.10
  digit d: u of all four corners = u of the mesh + d * 0.063           // 0x350e90, 0x350f80, 0x3510d0
  if value > 1 and free:
    goal = min(value - 1, 1)
    if goal - now > 0.01: now += 0.01            // up by 1 % per step
    else: now = goal                             // down at once
    rotation of node 102 = euler(pi/2, 0, now * pi/2 + pi, order 3), scale 0.76
```

[P]: at 100 % the halves fit together, at 150 % the upper one has turned by 45 degrees, at 200 % by 90 degrees, clockwise on the screen around its node. At or below 100 % the clip alone decides its rotation, so the blade is back in its rest place in the same step; `now` keeps its last value.

What the value is: character +0x2c4 for the Eva classes of 101 (body.md; steps in 0x2fe920). It starts at cmn[8] = 0.431. For all others vt(0xdc) returns 0. `<chrsynchrorate rate=120>` (19, 20) sets it to 1.2 at once, so there the blade turns to 18 degrees in 20 steps after the opening.

## 4. Window 048, the red eye (fight 13)

`redEye()` = 0x3432b0, at every loss of HP: make 048 if missing (child of node 102 of 009, at (485, -5, -10)), then queue clips 1 (30 steps, fades in), 2 (180, swells between scale 1 and 1.44), 3 (30, fades out), each once. Node 100: a red glow of 32 px from texture 001, additive look, middle at about picture (413, 352), where the eye of the blade is [P].

## 5. Window 002, radar (fights 5, 6), and 007

Start 0x347720, update 0x347860. Clips: 1 opening 200 (invisible to frame 60, then flies in and grows), 2 idle 80 (the arrow swells), 3 closing 30, 4 enemy found 120, 5 enemy lost 60.

| node | what it is [P] | picture |
|---|---|---|
| 100 | metal frame, green screen with a grid | x 59.7 to 194.3, y 21.1 to 155.9, middle (127.7, 87.9), scale 0.394 |
| 103 | white arrow, the player, never moves | (122.8, 88) |
| 500, child of 100 | the enemy: yellow ring with four ticks, additive. Alpha 0 in clips 2, 3, 5; 1 from the end of the flash in clip 4 | moves |
| 101, 102, children of 500 | long lines across, only at the beginning of clip 4 | |
| 501, child of 100 | a friend: yellow dot, additive, always drawn. Without a friend it stays in the upper left corner at (72, 32) | moves |

```
update:                                          // nothing but the base update if there is no player character
arrow: rotation of 103 = euler(-pi/2, camYaw - playerYaw, -pi, order 1)       // points where the player looks, seen with the camera's direction upward
rings: for every character 403 whose clip in slot n (1 or 2) runs and rings[n-1] is empty:
    make 007 as a child of the radar's root at (-40, 0, 0), play clip 6 - n once; rings[n-1] = it
    // 007 closes itself at the end; a closing one empties its place. Not while 002 closes
enemy = first fighter other than the player with type 6 that is not his friend (0x2fbea0); else the first character number 415 in the world
if clip 1 is over and 002 is open:
    enemy and flag: play 4 once (replace); flag = 0         // flag +0x90 starts 1; clip 4 stays at its last frame
    no enemy and !flag: play 5 (replace), then 2 looped; flag = 1
friend = first type 5 fighter that is a friend of the player and not himself, kept until it disappears (listener 0x3480c0)

place(node, P):                                  // both markers, 0x347dd0 to 0x347fd0
  x = (P.x - player.x) / 17.391304; z = (P.z - player.z) / 17.391304
  a = pi - camYaw; s = sin a; c = cos a
  X = x * c + z * s;  Z = z * c - x * s
  L = 172.5 - 60
  if |X| >= |Z|: if X > L: Z *= L / X; X = L        // same with -L on the other side
  else:          if Z > L: X *= L / Z; Z = L
  local position of the node in node 100 = (X, 1, Z)
```

On the screen: marker = (127.7 + 0.394 * X, 87.9 + 0.394 * Z), the camera's direction is up. The marker's zero point is 5 px right of the arrow; that is so in the original. The edge (44 px) is 1956 units away; things farther away stick to the border square on their direction. Walls and `<point>` are not shown.

A dead enemy: it stays while it is in the list of fighters. (corrected: the invisible angel 214 of these fights is **not** shown. The list comes from 0x2fba10, which leaves out characters with +0xb6, and 214 sets that while it is away, 0x31c850.) Number 415 is a stand-in whose place the radar takes when no angel is in the list: mind 107 makes it as its answer to a large wave (0x326fb0), and clip 63 of the angel when it dissolves.

**007:** clip 4 = 73 steps, small rings (radius up to about 35 px), for slot 2; clip 5 = 80 steps, rings wider than the radar (about 80 px), for slot 1. White rings, nodes 100, 101, 102, one after the other from the arrow outward. 403 is the sound wave of the fork: slot 1 the far one, slot 2 the near one [I from the help text].

## 6. Bowling: window 006, window 053, the manager

### 6.1 Window 006 (start 0x346330, update 0x346410)

The start plays clip 2 looped with `replace`, so **the opening clip 1 is never seen**: it stands there at once. Clips: 1 (100, unused), 2 idle 10, 3 closing 20, 4 blinks red 90. The update does not call the base update, so after closing the object stays, invisible, until the scene ends.

| node | what it is [P] | picture |
|---|---|---|
| 100 | city skyline over a scale that goes from red (left) to green (right) | middle (153, 67) |
| 101 | dark glow behind it | |
| 500, child of 100 | a pin as a marker | see below |

```
r = min(manager.way / manager.limit, 1)
local position of node 500 = (-232 * (r - 0.5), 10, 0)      -> picture x = 269 - 232 * r
if r > 0.9 and not yet: play 4 looped (replace)             // red blinking for the last tenth
```

The pin walks from the green end (r = 0, x 269) to the red end over the city (r = 1, x 37). No score, no number of pins.

### 6.2 Window 053 (start 0x3465f0; made by the player's character, vt 0x4848e0)

| when | function | clips | text |
|---|---|---|---|
| 101 holds the hammer 302 (0x310490, each step) | 0x3466c0 | 1 (25), then 2 (10) looped | area 0 (node 300, 25 px, left, at (432, 13)): で投球フォーム |
| the throwing stance begins (0x3101b0, called by 0x33ba50) | the old one closes, a new one: 0x346770 | 4 (25), then 5 (10) looped | area 0 at (527, 13): で投球; area 1 (node 301, 25 px, right aligned, at (469, 13)): 左右で方向調整 |
| nothing held any more (corrected: the end of the stance alone does not close it. Only 0x310490 closes the window for good, when +0x27c is empty or not 302; 0x3102d0 and 0x3103a0 leave +0x2e0 alone, so the second window also stays after a cancelled throw) | 0x346650 | 3 (20) or 6 (20) | |

Node 100 = picture of the square button, at (403, 28) in clips 1 to 3 and (498, 28) in 4 to 6. Node 101 = dark shade in the upper right corner, texture 002. The files are loaded by the character (0x310150), not by the script.

### 6.3 BowlingManager (0x33d670, vt 0x4879b0, 0x250 bytes, data 0x48a11c)

It draws nothing, but it decides the fight and lies in this part of the program.

| offset | name | what |
|---|---|---|
| 0x20 | count | up to 11 entries |
| 0x24 + 48 i | entry | character, then 11 pointers: who has already bumped into it in this step (cleared each step) |
| 0x234, 0x238 | hero, walk node | character 101; node 104 of the route |
| 0x23c | throws | +1 at each release of the hammer (0x30e860) |
| 0x240 | result | starts -1 |
| 0x244 | way | time on the route, starts 0 or the value from `<btlstate>` (0x30a910) |
| 0x248 | speed | cmn[0x1dc] = 0.5 |
| 0x24c | limit | cmn[0x1d8] = 11000 |
| 0x250 | ball in flight | set and cleared by mind 5 (0x33b5a0) |
| 0x251 | wall between | a wall lies between node 104 of the route and character 101 (0x33d960) |

**Start (0x33d790):** all characters 303 in order of the list become entries and get their number i (+0x2e8; the texture shows it, 0x30f5a0); the hammer 302, if it exists, is the last entry. Start the part `PinRoute` of the map at `way` with `speed` (0x33d8d0). Pin i stands on node 100 + i of the route (0x329ac0).

**Update (0x33dcb0):**

```
if result == -1:
  pins = entries without the last one                       // in fights without a hammer (10, 21) this leaves out the last pin; there result 0 is not asked for
  if all pins are hit (+0x2f4): result = 0                  // DownAllBowlingPin, 0x306b30
  if way > limit: result = 1                                // DownNotAllBowlingPin, 0x306b60. Comes second, so it wins a draw
  moving = some entry with vx*vx + vz*vz > 1
  if !moving and ball not in flight:
     if throws < 2: every pin that is hit disappears: model hidden, +0x211 = 1, +0xb6 = 1; the others are shown (0x30f5e0)
     else: every pin that is hit gets +0x2f6 = 1 once; throws = 0
clear all bump lists
way += speed * dt
wall test (0x33d960)
```

**So the pins need 11000 / 0.5 = 22000 steps = 366.7 s to reach the city; that is the time limit, and it goes on over 10, 21 and 11** (capture 0x30a890 keeps `way`). While a pin attacks, the route stands still: speed 0 (0x33dbb0), afterwards 0.5 again (0x33dc10). Window 006 turns red after 19800 steps.

**Bumping (0x33dee0 for the hammer and each pin after moving; pairs once per step; velocities 0x33f660).** Checked against the running original, the whole step in fight10.md 2 and 3:

```
n = unit(contact point on B - contact point on A); vA, vB velocities (m/s), mA, mB masses (chrparam: hammer 7.2, pin 1.6)
pA = n * (vA . n); pB = n * (vB . n)                        // the parts along n
B1 = (mA pA + mB pB + 0.1 mA (pA - pB)) / (mA + mB)         // two bodies with a bounce of 0.1
A1 = B1 - 0.1 (pA - pB)
vA = vA - pA + A1;  vB = vB - pB + B1
```

Who falls (`power` = +0x2f0 of a pin, `hit` = +0x2f4, 0x30f4a0: `topple(pin, by, v)`: only if not hit yet and power != 0; |v| >= 0.1: hit = 1, falling direction = 2 * unit(v without y), else power = 0):

```
A is the hammer:
  hammer not thrown (+0x284 == 0) and pin not hit: hammer is pushed back by B1 in place, B1 = 0, power = 0, sound 1003 (at full volume, corrected: 0x2b2480 is given 0.5 and never keeps it); the pin stays
  else: if pin.power < 1 and pin not hit: sound 1013, pin.power = 4
        else: if horizontal |A1| > 1: sound 1003;  pin.power = 0
        topple(pin, hammer, B1)
  then A1 = (-A1.x, 0, -A1.z)                               // the hammer bounces back
A is a pin, B the thrown hammer: topple(A, B, A1)
both pins: if B.power < 1: B.power = max(A.power - 1, 0);  topple(A, B, A1);  topple(B, A, B1)
```

So the hammer gives 4, and each pin hands on one less: **a chain ends after the fourth pin.** The walls (mask 0x100) are handled in the same function with the usual search for a free place; a fast hammer is reflected: v += 2 * (-(v . w)) * w, w = the wall's normal (0x33fc20). (Read at first only in the C. Since then it was read in the disassembly and compared with the running original: fight10.md 2 and 9. The normal is as long as the matrix of the wall makes it.)

The pins' own behaviour (mind 108, 0x329700: attack when the player is in range, 180 steps rest, effect 407) belongs to the opponents' spec; the camera and the throw to fight-camera.md 7 and control.md 8.3; how a pin tips over to body.md.

## 7. The music game (fight 4)

Manager 0x3408b0 (data 0x48a118), load 0x340b50, update 0x340db0. The player (Shinji, character 6) can only move the **right stick sideways** (axis 0x12; if the options swap the sticks, 0x1c).

### 7.1 Notes

`<note LEVER SOUND LENGTH>` (0x3412e0): lever 0 = rest, 1 to 4 = see 7.4; length in beats of 40.449438 steps (3600 / 89, so 89 beats per minute).

```
before = total;  total += length * 40.449438202247194;  length in steps = trunc(total - before);  start = the sum of the lengths before
```
(corrected: this said start = int(total). 0x2ead70 and 0x3412e0 add up the lengths that were cut off, so the starts are 0 161 322 402 442 482 562 ... and the 45 notes end at step 2888, not at 2912. rules.md 3.8 was right.)

At the end of the list it starts again when the music has jumped back to its beginning (its position is smaller than the last one, 7.3).

### 7.2 Before it begins

```
wait until the scene is in the state "fight" (scene+0x18 == scene+0xc4), both loaders are done, 003 has its files
start 003 at (320, -160, 1000); intro = length of its clip 1 in seconds = 400 / 60 = 6.667
wait until window 008 is loaded and there are notes; then each step:
  intro -= seconds
  first step: big help text 0x8b (speech manager +0x6d = 1). It halts the game, so intro stands still behind it
  intro <= 0 and no music: play bgm 13 at volume 0.5
  intro < 0 and position of bgm 13 >= 0: running = 1
```

Text 0x8b: メロディにのって流れてくる矢印に従い / 「右スティック」でチェロを演奏します / (empty) / 演奏は方向さえあっていれば成功となり / グリーンの矢印は浅くオレンジの矢印は / 深く倒すことで、より高評価となります

### 7.3 Each step while running

```
if a cello note sounds: soundLeft -= dt; < 0: ask for a fade to 0 in one second (0x2b14c0), in every step again: volume *= 59/60 per step (corrected, was [I]: fight04.md 6)
t = position of the music in seconds; if t < 0: nothing more
if t < lastT and all notes are used: index = 0
cooldown -= dt
move all arrows to t; lastT = t
start arrows whose files are there; start words whose delay is over; drop words that are over
if character 6 has HP > 0:
  judgement = 0;  judge(stick)                              // 7.4
  while index < count and arrows < 12: make the next arrow, rests are skipped     // 0x3417c0 (oracle: 12 arrows after the first step)
```

### 7.4 Arrow, window 005

One mesh, node 901, 72 x 64 px. UV animation `01 - Default` [P]: time 0 orange to the right (lever 4), 20 green to the right (3), 40 orange to the left (1), 60 green to the left (2); +2 = the same glowing white. Clip 2 plays once from the start (0x342870).

| lever | arrow | stick that fits exactly |
|---|---|---|
| 1 | orange left | s < -0.9 |
| 2 | green left | -0.9 < s < 0 |
| 3 | green right | 0 < s < 0.9 |
| 4 | orange right | s > 0.9 |

```
move(t): wx = K.x + 2.24 * (60 * t - start); place = (wx, K.y, K.z); wx >= 392: remove        // 0x3428d0
```

The arrows come from the right and go to the left with 2.24 px per step; middle of the picture x = 364.5 - wx, y about 405. **K (data 0x479ad8) = (277.2235, -160, 999)** (corrected: was 280.639 as a guess; the file has zeros there, the start-up code 0x47d780 to 0x47d7a0 fills it in, and the emulator shows these numbers). So at its own time the arrow stands at picture x 87.3, the middle of the ring (7.7). An arrow is made at (-320.856, -160, 999), out of sight on the right.

**Judging (0x341bb0, 0x3429a0, 0x342a70):** take the first arrow in the list that is open, has its files, is not judged yet and is in the zone. (A closing one met on the way gets its removal time set to 0.)

```
in the zone (0x3429a0)?   d = (K.x - 47.9145) - ((wx - 36) - 8.499)
   d * d > 2295.7993: not yet or no more -> nothing
   wx > 280.639: no
   wx - 80.499 >= 184.81, so wx >= 265.309: yes                 // the middle of the arrow between picture x 99.2 and 83.9: 15.33 px, 6 or 7 steps
   // (corrected K) the first test is true for wx 225.9 to 321.7, so it never decides; the zone is 265.309 <= wx <= 280.639,
   // that is from 5.3 steps before the note to 1.5 steps after it
in the zone:
   s = axis / 10000
   |s| <= 0.3: judgement 4 "Miss", at once, on the first step in the zone; the arrow is judged and flies on
   // (added) 0x342a70 gives 1 exact, 2 same side, 0 wrong, 3 already judged; 0x341bb0 makes 2, 1, 3 out of the first three. The numbers of control.md 8.2 are those of 0x342a70, the ones here those of the words
   else: lever of the stick == arrow's lever: judgement 2 "Great!"
         same side (1 and 2, 3 and 4): judgement 1 "Good"
         else: judgement 3 "Bad"
         the arrow is judged and goes after 10 steps
         1 and 2: UV + 2 (glows); stop the old note; play effect sound 2000 + arrow.sound at 1; soundLeft = lever
```

`soundLeft` gets the number of the lever (1 to 4 steps) and not the length of the note: 0x341bb0 reads +0x70 where +0x74 would be the length. It looks like a slip of the original. The stop is a decay with a time constant of a second (7.3), so the note is heard all the same.
So every arrow is judged on **the first step with wx >= 265.309, 5.3 steps (0.09 s) before its note** (corrected with the true K: (277.2235 - 265.309) / 2.24; the step itself comes 4.3 to 5.3 steps before), with whatever the stick does at that moment. There is no better or worse timing: the stick has to be held over before that, and holding it all the time is allowed.

### 7.5 Words, window 004 (0x341fe0, 0x342230, 0x342c90)

UV animation `003_ward`: judgement 2 -> time 0 green "Great!", 1 -> 40 orange "Good", 3 -> 80 grey "Bad", 4 -> 120 pale "Miss" [P]. Events of its animseq: at frame 13 value 1: time + 20 (glowing version), at 50 value 0: - 20 (0x342780).

```
if cooldown > 0: no word and no points                  // after a word 2.5 steps
place: the first word (200, -170, 1000), middle about picture (108, 330); later ones at the place of the last one, z - 1.5
delay = 0 without another word; 20 if the last one has not started; else max(what is left of the last one - 50, 0)
clip 1, 70 steps: grows from 1 to 2.8 until about 30, rises by 63 px, fades until 60. Then it goes. At most 12, the oldest goes first
points to character 214 (0x31ccb0): 2: +0.05, 1: +0.03, 4: -0.05, 3: -0.10
```

### 7.6 The gauge without a gauge: the angel itself

Class 0x31cb10 (vt 0x486220) of character 214, only in this fight. `points` (+0x2e8, 0 to 1) are shown by how solid the angel is.

```
first update: hp = hpMax = 20                           // 0x31cbf0, whatever chrparam (3) or the script says
each step unless dying:
  points -= 1/6000 (1.66667e-4), not below 0            // 0x31cd80
  if !changing: shown (+0x2e4) goes toward points by 0.001 per step, 0 to 1        // 0x31cdd0
     changing = 1 when shown is in 0.5 .. 0.502 and points > 0.5, or in 0.498 .. 0.5 and points <= 0.5
  see-through (+0x2f4), 0x31cf00:
     !changing: shown > 0.5: (1 - shown) / 2;  else: (0.5 - shown) / 2 + 0.75
     changing up:   -0.1 per step until <= 0.25, then changing = 0 and solid: +0x2c4 = 0; the first two times speech 45, 46
     changing down: +0.1 per step until >= 0.75, then changing = 0 and +0x2c4 = 1; speech 49 or 50
  colour of the whole model = (1, 1, 1, 1 - see-through)
```

`+0x2c4` is what the minds of 104 and 214 look at (combat, opponents). A second value (+0x2f8) runs alongside, 1 - shown below the middle and 0 above. (corrected, was [U]) Only 0x31cf00 itself reads it: a change upward also needs it at 0 and a change downward at 0.5 or more before it counts as over; with 0.1 per step that is the same 5 steps, so it can be left out. The colour uses +0x2f4 alone (0x31cc74).

### 7.7 The end

When 003 closes (end of the fight): the music stops, the cello note stops the same way, arrows and words disappear at once (they are windows too and have no clip 3). Window 003 itself [P]: node 100 long metal rail (texture 003, y about 380 to 437, whole width), 102 its right part (texture 004), 101 glowing ring with cross marks, middle (87.3, 404.3), 96 px. Clip 1 (400 steps): alpha 0 until about 75, 0.44 at 150, 1 from 200 on. No closing clip: it is gone at once.

## 8. Fight 13: sticks and button

### 8.1 Window 047, twice (update 0x342e50)

Clip 2 (47 steps) looped, hidden at the start (+0x74 = 1). Node 101 = star-shaped flash behind, yellow, red at frame 24, scale 1.5 to 2.1. Node 100 = picture of the stick, UV animation `005_lever` [P]: 0 to 10 tilted to the left, 12 to 22 upright, 24 to 34 tilted to the right, 36 to 46 upright, 48 as 0.
Places [P]: AnalogStick x 312 to 428, y 208 to 324; AnalogStick2 x 203 to 318, same height.

```
base update; UV time of node 100 = time (+0x70); if time > 48: time = 0
```

Driven by mind 8 (state tables 0x450d98 and 0x450da8, functions 0x33c680, 0x33c6f0; control.md 8.6): on entering the wrestling state time = 24 for AnalogStick and 0 for AnalogStick2; while the character's state is 1 and HP > 0 both are shown and time += 3 * dt, so one way there and back takes 16 steps and the two sticks always lean to opposite sides. Hidden when the player has shaken often enough or HP run out.

### 8.2 Window 052 (start 0x3469b0)

Clip 2 (34 steps) once at the start, then hidden; it keeps its last frame [I: the flash behind does not move when it appears]. Node 100 = the same flash, yellow. `showButton(node)` = 0x346a30: show the window, but of the nodes 101 to 108 only this one. All sit at picture (519, 128) [P].

| node | button | pad number |
|---|---|---|
| 101 | circle | 9 |
| 102 | triangle | 8 |
| 103 | square | 7 |
| 104 | cross | 10 |
| 105 | L1 | 2 |
| 106 | L2 | 3 |
| 107 | R1 | 11 |
| 108 | R2 | 12 |

The tables are data 0x450dc0 (pad) and 0x450dd0 (node). When which button is asked for (0x33c200): control.md 8.6.

## 9. Lock-on marker, window 055

The lock object (control.md 6; at mind+0x2c, made in 0x3391c0) holds {target, owner, window, searching}. The update 0x305900 makes the window when there is a target and none yet; the search 0x305540 restarts its clips.

White, additive, rings with ticks and small writing [P]: node 100 the marker, node 101 its echo. Clip 1 (51 steps): rings shrink onto the target and one spreads. Clip 2 (80 steps): alpha 1 to 0.45 and back, ring about 60 px across. New target, also with a marker already there: stop all, 1 once, 2 looped.

```
update 0x305900, each step:
  nothing at all while the fight's conditions are missing or one is met (scene+0x10c)
  drop the target and close the marker (it is gone at once, there is no clip 3) if the target is dying (+0x1d0), hidden (+0xb6 set) or held by the owner
  P = target position; P.y += height(+0x238) * (type >= 4 ? 0.7 : 0.5)      // 0x305cb0
  (sx, sy, w) = P through the camera, 0 to 1 in the picture (0x27d490)
  behind the camera: hide, else show
  window at ((sx - 0.5) * -640, (sy - 0.5) * -480, 0)                       // picture (640 sx, 480 sy)
```

It is not scaled with the distance and not clamped to the picture.

## 10. Pause: windows 058 and 059

Opening and closing by START: 0x3393d0 (rules.md 6, control.md 4.2). No menu, no choice: START again closes it.

**058** (start 0x346cf0): clips 1 (25), 2 (10), 3 (20); node 100 the word PAUSE, picture x 245 to 396, y 203 to 241 [P]. The mask data 0x48a044+0x1c gets bit 8 (the game rests), all sound is paused (sound system vt+0x4c(0, 0, 1)). On node 100 hangs the picture filter "focus" (0x3472a0): shifts 2.75 and 2.25, colour 1, strength 0 to 0.8 within 30 steps, back to 0 within 30 at the close (0x3474e0). (corrected) It does not lie on the word: the draw function 0x3474a0 first draws the filter (0x284450, over the whole picture as it is at that moment) and then node 100 (0x299670). So **the resting game with its HUD goes soft and the word stands sharp on top**. (added) The scene's own `<focus>` stays on under it: the walk that draws the filters, 0x283f60, knows no pause. So fight 15 keeps its glow in the pause. 059 has z -10 and comes after 058 (section 1), so it is sharp as well [I].

**059** only if the script gave `<pausehelp TEXT>`; `/` divides lines. White letters of 25 px in the middle (x 320), dark box with light blue corner pieces, grown from its middle by 0x34e480 and 0x34ecc0:

```
columns = bytes of the longest line / 2;  wider = 25 * max(0, columns - 18)
higher = 32.61 * (lines - 1)                       // 32.61 = distance of the text nodes 300 and 301
nine pieces, nodes 201 to 209, three rows of three:
  left and middle column move left by wider / 2, right column right by wider / 2; middle column scaleX = (160 + wider) / 160
  upper and middle row move up by higher / 2, lower row down by higher / 2; middle row scaleY = (8 + higher) / 8
first line at picture y 341.25 - higher / 2, then 32.61 further each
```

One line: box about y 285 to 382 [P]. The ornaments 100 to 103 at the corners move with their corner. All help texts of the game have at most 20 columns, so the box grows by 50 px at most. In the engine: an entry for 59 in LISTS of `engine/windows.mjs` with `fromMiddle: true`, 18 columns, and nodes from 201 instead of 100.

## 11. Window 008 in fights

What says what, when and which request wins: rules.md 3.10 and 5.3. Here the picture. Constructor 0x344570, start 0x3448f0, update 0x344a80.

| node | what [P] |
|---|---|
| 100 | portrait with its orange frame and "FROM MC-01", middle about (523, 105), UV `001_face`, 10 per person: Misato, Gendo, Rei, Asuka, Kaji |
| 101 | dark glass behind the portrait, no texture, alpha 0.7 |
| 500 | black band over the whole width, y 135 to 177, alpha 0.7 |
| 300 | one line of text, 25 px, from (36.2, 143.7) |

Clips: 1 band in 50, 2 idle 20, 3 band out 50, 4 portrait in 35 (it fades in, the glass unfolds), 5 portrait out 20. Portrait and band overlap; the band lies in front [P].

`state` (+0x64): 0 rest, 1 typing or standing, 2 big text, 3 big text stays, 4 opening, 5 closing.

```
show (0x345950): 1 (replace) unless noBand; after it 4 unless noPortrait or chr is -1; timer 85 = 50 + 35 in any case; state 4 -> when it is over: 1
hide:            5 (replace) unless there is no portrait; after it 3 unless noBand; timer 70 = 20 + 50; state 5 -> hidden, 0 (or 2 if a big text waits)
person (0x345530): 1 to 5: portrait at UV (n - 1) * 10. 0 or -1: no portrait; face of 001 turns to Shinji
typing (0x345320): one letter every cmn[0xf0] + 1 = 6 steps, a full-width blank takes 1 step (corrected: 0x345320 sets the counter only for a letter that shows); 25 px each; each letter fades in by 0.1 per step
busy (0x345a90): until all letters are typed and solid, then until the delay is over: `voicewait=D` (+0x88) or else cmn[0x100] = 90 steps, counted down by the test itself, one per call (corrected: it never looks at a voice). States 2, 4, 5 are busy too
```

**Big text** (`<talk text>`, tutorial, the two help texts; 0x345c30, 0x345660):

```
1  the game rests (mask 8; the window goes on, 0x346210)
2  black plate over the whole picture, z -100: alpha + cmn[0xfc] = 0.05 per step to cmn[0xf8] = 0.5
3  the block of lines centred, the lines in it all begin at the same left edge (corrected, was "lines centred": 0x345c30 sets one text at x = 320 - widest line / 2 and y = lines * 20 / 2, and 0x282980 begins every line at the text's own x, one letter size = 20 px below the last): size cmn[0x10c] = 20, y = 240 for the middle of the block, white at z -200, a black copy 2 px to the side and below at z -190; alpha + cmn[0xf4] = 0.1 per step
4  until circle (pad 9) is held or cmn[0x230] = 60 s are over
5  letters - 0.1, plate - 0.05 per step; the game goes on
   tutorial (0x33a800 says "not yet done"): the letters stay, only the plate goes. They rise by cmn[0x104] = 5.5 per step to y cmn[0x108] = 220 above the middle and stay until the task is done (state 3, 0x345870)
```

The two texts that are not in a script: 0x8a "Ｌ２ボタン・Ｒ２ボタンで「触手をつかむ」ことができます" (fight 1, 0x316400) and 0x8b (7.2).

## 12. Window 057 while loading

vt 0x482b80, at (320, 240, 200), "now loading"; opened in 0x2e8b00, closed when the fade from black is over (rules.md 1.2). Window 056 "game over": the rewrite has it already (`web/windows/game-over.mjs`).

## 13. Lengths of the clips in steps

| window | 1 | 2 | 3 | 4 | 5 | 6 |
|---|---|---|---|---|---|---|
| 001 | 140 opening | 10 idle | 30 closing | 80 hit | - | - |
| 009 | 155 | 120 | 30 | 80 hit | - | - |
| 048 | 30 in | 180 | 30 out | - | - | - |
| 002 | 200 | 80 | 30 | 120 enemy found | 60 enemy lost | - |
| 007 | - | - | - | 73 small | 80 big | - |
| 006 | 100 (never seen) | 10 | 20 | 90 red | - | - |
| 053 | 25 carrying | 10 | 20 | 25 stance | 10 | 20 |
| 003 | 400 | 200 | - | - | - | - |
| 004 | 70 | - | - | - | - | - |
| 005 | - | 202 | - | - | - | - |
| 047 | - | 47 | - | - | - | - |
| 052 | 20 (not used) | 34 | - | - | - | - |
| 055 | 51 | 80 | - | - | - | - |
| 058 | 25 | 10 | 20 | - | - | - |
| 059 | 20 | 10 | 20 | - | - | - |
| 008 | 50 band in | 20 | 50 band out | 35 portrait in | 20 portrait out | - |

`-` = no such clip. 003, 047, 052 and 055 have no clip 3: closing makes them disappear in the next step (0x34bbd0, 0x34bd80).

## 14. Corrections to older notes

- windows-story.md part 4: 003 is the rail of the music game (not a gauge), 004 its words, 005 its arrows, 006 the progress of the pins, 007 rings on the radar, 048 the red eye, 053 help while bowling, 055 the lock-on marker, 058 PAUSE, 059 the help text under it.
- Fight 4 is not decided by 3 HP of the angel: the class of the music game sets hp = hpMax = 20 in its first update (0x31cbf0).
- `<syncrate>` (used in 101 only) is slow motion of the game's time (0x2e9200) and has nothing to do with the sync rate of window 009.

## 15. What the engine needs

1. A free UV time per node (faces, arrows, words, sticks): `Window.textureShift` knows only `lit` (frame 10) and the portrait of 008 today. Suggestion: `window.uvTime = new Map([[node, frame]])`, read before the others.
2. Changed corners of a mesh: `setBar` for 001 (x and u of two corners), digits of 009 (u + 0.063 d). Suggestion: `window.cut(node, { from, to })` and `window.cell(node, du)`, applied by `web/three/window-view.mjs` when it copies the geometry; keep the shared geometry of the assets untouched.
3. A free rotation for one node (102 of 009, 103 of 002) that replaces the one of the clip, and `moveNode` with places counted in the parent's space (500, 501 of 002; 500 of 006). In pixels these are the formulas given above.
4. A colour per node on top of the clip's (red bars).
5. A window hanging on a node of another one: 048 on node 102 of 009, 007 on the root of 002. Both can also be placed by hand: 048 has to follow the blade.
6. `LISTS` entry for 059.
7. One object per window class with `update(fight)`; the list of open HUD windows belongs to the fight, so that `fightOver` can close all of them and the pause can stop them.
8. The filter "focus" on one node of a window: without it the word PAUSE is only a little sharper.

## 16. Where it touches other specs

- body.md: sync rate (0x2fe840, 0x2fe920), +0xb6, HP record. combat: HP changes; the gauge only compares ratios, so it needs no message.
- control.md: choice of the lock-on target, mind 8 (13), mind 5 (bowling), START.
- rules.md: conditions, order of the scene, speech manager, carry of `way`.
- fight-camera.md: camera yaw for the radar, projection for 055.

## Names

| where | name | what |
|---|---|---|
| data 0x48a014 | windows | list of all window objects |
| data 0x48a114 / 0x48a110 | stickRight / stickLeft | the two windows 047 |
| data 0x48a120 | talk | window 008 |
| data 0x48a14c | buttonPrompt | window 052 |
| scene +0x110 | hudSwitch | byte: close all windows at the end of the fight, always 1 |
| vt(0xdc) | syncShown | what window 009 shows. The same value goes into damage (0x30bb90) and is read by 0x320080 and 0x320650 |
| 214 +0x2e4, +0x2e8, +0x2c4 (music class) | shown, points, ghost | 7.6 |
| bowling +0x240, +0x244, +0x24c, +0x250 | result, way, limit, inFlight | 6.3 |
| pin 303 +0x2e8, +0x2ec, +0x2f0, +0x2f4 | index, number on it, power, hit | 6.3 |

## Unknown

1. (settled: K is filled by the start-up code, 7.4.)
2. (settled: +0x2f8 of the angel, 7.6.)
3. Whether anything hides the HUD during the scene inside fight 13. The functions of the scene (0x32b980, 0x32d010, 0x32d540, 0x32d6c0, 0x32dfa0) call nothing of the window manager 0x48a014 and nothing of the speech manager 0x48a108, so most likely it stays [I].
4. Meaning of the slots 1 and 2 of effect 403 as far and near is inferred.
5. In 6.3 the search for a free place at walls was read in the C only.
