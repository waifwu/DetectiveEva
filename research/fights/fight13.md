# Fight 13: the ball that wants to be trampled on

Owner: builder "fight13". Read in the C and in the disassembly, then compared with the running original step by step (section 8). **[I]** = inferred, **[?]** = unknown.
Units: cm, radians, steps of 1/60 s, `dt` = 1 per step. L = the shared numbers 0x48a07c, R = the program's dice. cmn[0x..] = byte offset in cmnparam. "Behind" of a turn is its +z axis (characters look along -z).
Neighbours: control.md 8.6 (mind 8, complete), body.md 1.3 (the class of 101 with the word bacillus, clip map 0x30fda0), hud.md 8 (windows 047 and 052, the gauge with the eye), fight-camera.md 8 (the camera of the scene), minds.md 4 and 5 (bases of the minds 112 and 115).

## 0. What happens

A ball with 20 points hops about the hall. Only one thing hurts it: Eva 01's stamp, 4 points, so five of them. If she comes within 100 cm of it while it is on the ground, a scene begins: both are put to a place of their own, she lifts her foot, one button out of eight is shown for 60 steps, and she stamps on it or beside it. The ball leaps at her too. If it hits her she falls, it sits down on her, and both sticks have to be shaken (81 changes of direction); every 180 steps it costs her 8 points. 102 and 104 are friends who run after the ball or after her, and mostly get in the way.

## 1. Set-up: btl/013/start.txt, map 6

| what | number | side | mind | position | |
|---|---|---|---|---|---|
| Eva 01 | 101, anm 1 | friend | 8 | 142, 2, -127 | words player, bacillus; HP 100; `camrail n=101 comp=0`, fov 70 |
| the ball | 217, anm 1 | enemy | 112 | 80, 0, -620 | HP 20, weight 5, bounce 0.5, damageRule 0; one hit ball, bone 900, radius 15, mask 0x110 |
| Eva 02, Eva 00 | 102, 104, anm 1 | friend | 115 | 300, 0, -300 and 150, 0, -400 | |
| Eva 03 | 103, anm 45 | none | none | -190.23, 30, -1344.25, turned -90 | word weightmax; `chrcol move=off height=off` |
| what it hangs on | 336 | none | | the same | the same |
| 327, 328 | anm 1 | none | | 248, 0, -594 and 87, 0, -550 | halves of a dead one |
| 329 to 334 | anm 1 | none | | about 280, 0, -1470 | its parts |

bgm 18 vol 80. Windows GaugeBasillus, AnalogStick, AnalogStick2, Continuation, Talk. Pause help: 死徒を踏み潰せ！
- **Win:** `KillAllEnemy`. There is only this one: nothing in its code makes another (the callers of the factory 0x2f6ed0 are scripts, effects and the fork).
- **Lose:** `DiePlayer`. Only the ball on her can do it: 13 times 8 points, 2340 steps without shaking.
- end.txt, lost (n[10] == 2): bgm off in 120, wait 120, voice snj02001066, wait 180, jingle 26, gameover continue=13. Won: fade, adv/07/09.
- Before it: adv/07/07 plays battle 413, a cutscene, which ends with `<battle 13>`.

## 2. The ball's class (constructor 0x30cc30, vtable 0x484420, create 0x30cd70)

| field | what | |
|---|---|---|
| +0x2c8 | it has touched a wall (0x30d020), no reader found | [?] |
| +0x2c9 | leaps: whoever it touches is struck | |
| +0x2ca | will stick to the next wall | |
| +0x2cb | sticks | |
| +0x2cc | has struck 101 | |
| +0x2cd | loose: 0 while it lies under her foot. Mind 115 waits for it | start 1 |
| +0x2cf | hidden | |

Ribbon (create): 32 pairs between (2, 2, 0) and (2, -2, 0) of bone 1001, colour 1 0 0 1, on from the start. It is thrown away when the scene begins and made anew after it.

```
touchesWall 0x30d020 (true: the wall does not hold it):
  on the ground:  turn by 180 degrees; false
  willStick:      sticks = 1; velocity 0; air 1; willStick = 0; false
  leaps:          the picture and the sound of its blow, on itself (0x30bec0); leaps = 0
  n = side of the solid that was touched last (0x30d220: seen from the ball's PLACE, not from its bone);
  back = -v / |v|; along = n . back;   |v| = 0: true;   along < 0: false
  v = (2 * along * n - back) * |v| * bounce * 0.7;  true
```
The sides are not exact: top (0, 1, 3e-7), left (-1, 0, 3e-7), right (1, 0, 6e-8), the others exact (measured). It matters: a ball falls straight down along a wall, `along` is 0, and it is slowed to 0.35 in every step in which it touches it. If it has gone over the top edge before, its z velocity is a few 1e-7, `along` is just below 0, and it is pushed away instead.
```
touchesCharacter 0x30d6f0 (true: nobody is pushed aside):
  on the ground: false
  other type 5 and leaps: other.takeHit(ball, 0x100); leaps = 0; other is 101: hasHit = 1
  n from the ball that was touched last (its own one, if the other has come to it)
  mine = n . v, theirs = n . v(other); k = (bounce * bounce(other) + 1) * (mine - theirs) / (weight + weight(other))
  mine' = mine - weight(other) * k;  theirs' = theirs + weight * k;  theirs' - mine' > 0: false
  both get vt 0x30d8b0: |v| > 0: v += (new - n . v) * n; turned so that +z is along v
takeHit 0x30dd20: base. Only for the motion 522, her stamp: loose = 1; air 1; sound cmn[0x1f8] = 1043;
  points left: push (0, 30, 0), turned along the force, forceIdle.  None left: hidden, off the map, velocity 0, state 17
loseHp 0x30dec0: only for the motion 522
```

## 3. Mind 112 (constructor 0x32b0a0, vtable 0x486f80, size 0x330)

Constants, by the start 0x32b880: cmn[0x17c] 300, [0x1f4] 120, [0x204] 200, [0x208] 1500, [0x20c] 90, [0x210] 20.5, [0x214] 200, [0x21c] 120, [0x220] 700, [0x224] 3, [0x228] 180, [0x22c] 180. Target: the first 101. It starts in `hop`.

```
think 0x32be00: only with points and a target
  sees = |angle to her| < 40 degrees; distance over the ground
  +0x280 caught, +0x294 still, +0x298 caughtAgain, +0x288 circles: -= dt
  not in the scene, not in jumpOn or sit: +0x29c ghost -= dt; <= 0: others touch it again (+0x211 = 0)
  hasHit and not in struck: -> struck
  on the ground, distance < 100, not in sit, underFoot, struck, jumpOn, she in state 1 or 3, caught < 0 and caughtAgain < 0:
      ribbon away; -> underFoot; +0x2a1 = 1
  y > 420: push (0, -60, 0)
```

| state | object | |
|---|---|---|
| circle | +0xd8, 0x32be70 | still > 0: nothing. Distance > 700: stop, -> hop. sees and distance < 500: chase = 180. If it doesn't walk: on the ground +0x31c = 0, turn by `step`, walk(0, 1). Only while +0x31c is 0: +0x268 -= dt, at 0 a new circle. chase -= dt |
| hop | +0x104, 0x32c5b0 | still > 0: nothing. On the ground leaps = 0, and if sticks: -> stuck. decision -= dt; at 0: L & 1, decision = 90, and if it is odd and the distance <= 1500: willStick = 0, -> leap. Distance < 200 and circles <= 0: willStick = sticks = 0, -> circle. On the ground: hop, see below |
| leap | +0x130, 0x32c0b0, 0x32c0f0 | enter: +0x31c = 2, hops = 0. Hops (9, 13) up to four times; then turned with its back to her, push (120 along +z, 18 up), air 1, leaps = 1, -> hop (0x32c160) |
| stuck | +0x15c | rests 180 steps on the ground where it has come down; then circles = 180, sticks = 0, -> hop |
| underFoot | +0x188, 0x32d010, 0x32d540 | the scene, section 4 |
| struck | +0x1b4 | hasHit = 0; 120 steps, -> jumpOn |
| jumpOn | +0x1e0, 0x32d8e0, 0x32da60 | push (way to her bone 1001: x and z of its unit vector times its length / 15, 30 up); she +0x2e4 = 0; +0x211 = 1. Within 15 cm over the ground, or after 120 steps: velocity 0, push way / 20, -> sit |
| sit | +0x20c, 0x32dcc0 | within 5 cm vx = vz = 0. On the ground, or within 25 cm, or time over: air 2, hidden, at her bone in every step, she +0x2e4 = 1. Once her +0x2e0 is 0: +0x211 = 0, off she looks (0x30dac0: 10 cm behind, push 10 ahead and 25 up), shown, -> hop |

```
step of a circle 0x32c2a0:  step = rate (degrees, +0x270)
  chase <= 0: turned += step (always); cos(turned) < 0: -step, else step
  else a = angle to her: |a| < 160 degrees: step = -a * 0.1; turned = -(turned + step).  Else chase = 0, step stays the rate
new circle 0x32c3c0: 120 steps; turned = 0; rate = 20.5 * (u2 - u1), two L draws
hop: things = objects within 250 cm in space (corrected: 0x2fc290 with 0x2fd030, up and down count too), not away, the nearest over the ground first (0x2fcb20 with 0x2fce80) (one L draw before that decides nothing that can be seen);
     each: way = unit(L * 10 - 5, 0, L * 20 - 7, and - 12 instead of - 7 from z = 1000 on); the ray 0x2966b0 along it does not meet the thing:
         willStick = 1; hop (50, 30) along the way; done
     The ray has the mask that was left there last: 0x2000 (camera walls) in all rays seen
     no thing: hop (17, 30) along its +z
hop 0x32ccd0 (along, up): only on the ground; less than 60 cm from the place of the last hop: along, else -along; vertical force 0;
     push; L % 10 < 6: turn by -24 degrees, else 24; air 1; hops + 1
```

## 4. The scene (+0x2a4 is its step)

Enter 0x32d010: ball at 133.6, 2, -730 with +z along (-0.8, 0, 0.6), she at 198, 0, -716 with turn 0; speeds 0; both +0x211 = 1; clip 40, then 41 for ever; loose = 0. All other fighters and objects are hidden with +0x211 = 1, and so is she. The camera: fight-camera.md 8. She is put to her place in every step.

| step | until | then |
|---|---|---|
| 0 | 120 (cmn[0x1f4]) | |
| 1 | 30 | she is shown, +0x2a8 = 1 (mind 8 lifts the foot and asks for the button, control.md 8.6) |
| 2 | her +0x2e0 is 2 or 3 | |
| 3 | 78, the camera goes back | 3 (wrong or late): clip 10 three times, loose = 1 (0x30dc90), caught = 180, step 5. 2 (right): ghost = 108, +0x32d = 1, step 4: she stamps |
| 4 | her blow hits it (onHitTaken 0x32df70, for any blow of 101) | end |
| 5 | 200 (cmn[0x214]) | end. Her foot has come down long before, by mind 8 |

End 0x32dfa0: the others are shown and touch again, but not 103 and 336. With points left: forceIdle, new ribbon, camera on the rail at once. She touches again; caught = 60, caughtAgain = 300, circles = rest = chase = still = 0, sticks = 0; turned = (turned + 0.1) * (u1 > 0.5 ? 50 : -50) * u2, two L draws; -> hop.

From the first step of the scene to the stamp's hit: 120 + 30 + 2 + clip 102 and her answer + 78 + 14 or so; right after 3 steps of the button 250 steps, too late 491 with the end.

## 5. Mind 115 (constructor 0x32e3d0, vtable 0x486ec0), built on 120 (minds/helper)

Period 120, near 200, runs up to 400 and walks up to 400, five actions, gets up by itself.
```
think 0x32e730: target there and not dead:
     target mind +0x2a1: the first time its place is kept, setPosition(-100001, 0, 0.6), -> away; never thinks on in the scene
     else back to that place, once.   Then the base
away:  -> roam as soon as the target is loose (+0x2cd)
near 0x32e810: target y < 100: attack(3), else face it; -> roam
others 0x32e990: 3 follows 101 to 200 cm, running; 4 the same, walking
onHitTaken 0x32e8f0: by 217: hurt(3), then the base
```

## 6. 101 with the word bacillus

control.md 8.6 has the mind, body.md 1.3 the clip map. Her side of the handshake, +0x2e0: 0 nothing, 1 the ball has her, 2 right, 3 wrong or late, 4 stamps.

| | |
|---|---|
| 0x30fb20 | state 14 slot 43, then 47; +0x2e0 = 1 |
| 0x30fb90 | state 15 slot 48, then state 1 slot 91 |
| 0x30fc30, 0x30fc70 | slot 91, slot 90 |
| 0x30fc00 | forceIdle; +0x2e0 = 0 |
| 0x30fcb0 | state 13 slot 102, then state 1 slot 103 |
| 0x30fd20 | state 13 slot 104, then idle; +0x2e0 = 0 |
| 0x30fe30 | she has hit somebody who is not of type 5: +0x2e0 = 0; no points left: state 1 slot 104, mind off (+0x130); else forceIdle |
| 0x30fed0 | hp - cmn[0x238] = 8; below 1 she dies |

Clip 522 (slot 104): power 4, force 20, mark 432, sound 1015, its hit bits from frame 12 to 30.

## 7. Differences of the rewrite, on purpose

- The windows, the keys and the English lines name our keys. In the shaking the four keys of the right hand are the right stick. control.md 12 has why every press counts.
- `Continuation` has `isComing` from the beginning of the scene until a button is shown. It is ours: the line on the page can say that a button is coming, and the touch controls already show all eight. The original shows nothing then, and a press does nothing in either.
- The step in which 102 and 104 come back pushes her aside one step earlier than in the original, if they stood where she stands. **[I]** the original moves their shapes only at the end of that step.
- She stamps as soon as her foot is up. The original asks for the stamp once, 78 steps after the right button, and doesn't look whether it is granted (0x33c5cc to 0x33c5ec). Below a sync rate of about 0.18 clip 102 still runs then, the stamp is refused, and both wait for ever. It takes about 40 minutes of blows and wrong buttons to get there.
- If the ball has struck her and could be caught in the same step, the blow counts, and the scene doesn't begin. The original asks for both (0x32b980): the scene begins, the blow ends it in the next step, and she stays hidden, without shapes, for ever. That needs a leap that meets her at the end of a step aside and comes down at once. It has not been seen in play, only made by hand.

## 8. Checked against the running original

Both programs in one process, the same dice and L before each thought, the same pad, the rewrite's bodies put to the original's after each step ($Q/work/fight13/led13.mjs). Compared in every step: state, slot, next, technique, hp, air, clip frame and pace, places, turns, speeds, camera, effects, speech, dice, and of this fight the ball's state, +0x2a1, 2a8, 32d, 2c9 to 2cd, 2cf, 211, and her 2e0, 2e4, 211.

| what | seeds, steps | result |
|---|---|---|
| played with the right button | 1, 2, 3, 1500 each | same; single steps of rounding (a clip whose last frame hits 35.0 exactly, a wall touched exactly) |
| another button; none and too late; both with mashing; pressed after 50 steps | 1, 2, 3, 4, 900 to 1500 | same |
| the ball sits down on her, 84 changes, she shakes it off | 1 to 3, 1100 to 1500 (from 600, 700, 800 cm; to and fro, round, with pauses, slowly) | same |
| no shaking, hp 15 and 20 at the start, until she lies dead | 1264 | same |
| the leap off walls, corners, 102, 104 | 1 to 6, 700 to 1200 | same, after the order of the shapes was put right (formats/hits.mjs, 0x295d38) |
| not led, only the same start | 5, 1500 | same for 528 steps, then rounding grows |
| the end after the fifth stamp | 1 | phase end 2 steps after the original's flag, as in all fights |
| three set-ups with both programs on their own (test/fight-13.test.mjs) | 1, 400 to 1000 | states and hp same, steps within 1, places within 0.6 cm |

How a fight goes by: a player who presses after 15 steps wins in 43 s (five scenes, about 520 steps each), one who stands still and never shakes has lost after 129 s, one who sits still under the ball after 39 s (13 times 8 points, 180 steps apart).
