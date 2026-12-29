# Fights 10, 21 and 11: the bowling

One long fight in three parts, played in the order 10 (battle 309), 21 (308), 11 (307). Everything here was read in the
C and checked in the disassembly, unless it says so. What was compared with the running original stands in section 9.
Already written down elsewhere: mind 5 control.md 8.3, cameras fight-camera.md 7, windows 006 and 053 hud.md 6.1 and 6.2,
what is carried over rules.md (`<btlstate>`), the manager's fields hud.md 6.3.

## 1. The three parts

| | 010 | 021 | 011 |
|---|---|---|---|
| Eva 01 starts at (x, z) | -2150, -750 | -220, -1890 | -418, -3845 |
| extra | 317 Eva 02 in the ground at (-552.8, -3757), effect 443 there, 316 at (-280, 100, -2077) | 317 and 443 | hammer 302 at (-611, 42, -3800) |
| won | CatchCharacter 101 316 | CatchCharacteDistanceNear 101 317 500 | DownAllBowlingPin |
| lost, all three | DiePlayer or DownNotAllBowlingPin | | |

- `<btlstate capture>` at the end of 10 and 21, `restore` at the start of 21 and 11: points, sync rate and the way of the
  pins. So 22000 steps (366.7 s) for all three, less what the pins stand still while they attack.
- 316 and 317 have `chrcol map=off`: walls and the ground don't stop them.
- Lost: music out in 120, wait 120, a voice (snj020010064, in 11 ask2001067), jingle 26, `gameover continue=10`.

## 2. Pins and hammer have a step of their own over the ground

`BowlingManager` start 0x33d790 writes itself to +0x240 of each 303 and of the 302. Then 0x2f96b0 (at 0x2f974c) calls the
manager's 0x33dee0 for them in place of the ordinary step 0x2f9b10. Everybody else still uses 0x2f9b10, also against them.

```
0x33dee0(one):
to = want ; from = [frame.x, want.y, frame.z] ; way = to - from ; moves = |way| > 0.1
if one takes part in bumping (solids):
  frame = to
  for other in entries (pins 0 to 9, then the hammer), other != one, ready, +0x211 == 0:
    still = |v of other| <= 0.1 m/s ; if (!moves && !still) continue
    try all pairs of the shapes 0x100 | 0x200. None touches: continue
      A = the pair of balls with the smallest distance between middles ; B = the last pair of balls that touches
    if moves:
      back = -unit(way) ; but +unit(way) if dot(way, theirs - mine of A) <= 0 and other is not still     // it is run into from behind
      from `to` in steps of 3 along back, at most my radius of A, until free ; want = frame = that place    // 0x33f430
      if the two have not met yet in this step: 0x33f660(one, other, the middles of B now) ; both remember it
    else if other stands on the ground:
      aside -= unit(other.frame - from, flat)      // two random numbers (R) if they stand in the same place
  if !moves and |aside| > 0.1: along unit(aside) in steps of 3 until free or 10 or more ; then halves the step back (0x33f0f0)
frame = want                     // but want.y stays as it was when only the ground holds it: it goes on wanting to be lower (corrected)
if air state != 2 (hovering):
  ray from y + 25 down, only the shapes 0x200 of the place, the highest hit (0x3406c0) ; ground = max(hit, 0) + 3
  303 with a hit: y of bone 101 at least radius + ground
  y <= ground: on the ground, y = ground ; else it falls                    // nobody stands on others here
if solids and the place has walls (0x100):
  the ball around all shapes of one's hit file (0x295790) against the ball of each node of the place's tree: a branch
  that it doesn't touch isn't looked into (0x295aa0). So the ends of a long wall can be missed (corrected)
  d = 5
  while one touches a wall:
    !moves: rings around `to`, radius 5, 10, ..., 27 places on each (0.2268928 apart), then halves the way back ; leave
    302 and flat speed > 1: sound 1003 (0x3eb)
    for (; ; d += 5): place = to - unit(way) * d ; that pair free: want = place, leave ; |way| <= d: want = to, moves = false, leave
    the pair was a ball in a box: remember the box, bounced = true
  if moves and bounced: v += -2 (v . w) w     // w = the side of the box, 0x33fc20
```

- 0x33fc20: from the middle of the ball a ray to the middle of the box; of its four upright sides those that v runs against;
  the one whose plane is nearest to where the ray comes in. w is that side as the box's matrix gives it and not made to
  length 1, so a wall that is drawn larger throws back harder (corrected, measured in throw f).
- Corrected after the comparisons: stepping back (0x33f430) starts from where one stands now, after earlier others have
  moved it, and not from `to` ; the step aside (0x33f0f0) also counts pins that are hidden ; a hidden pin and the hammer in
  her hands go through the step like all others.
- (names.md said that nobody sets +0x240. Corrected there.)

## 3. Two that bump (0x33f660)

```
n = unit(p2 - p1) ; A = n (v1 . n) ; B = n (v2 . n) ; rest1 = v1 - A ; rest2 = v2 - B
out2 = (m1 A + m2 B + 0.1 m1 (A - B)) / (m1 + m2) ; out1 = out2 - 0.1 (A - B)
one is the hammer:
  not thrown and other not hit: hammer goes back by out2 at once (cm!), out2 = 0, other.power = 0, sound 1003 (at full volume: 0x2b2480 is given 0.5 and never keeps it, corrected)
  else: other.power < 1 and not hit: sound 1013, other.power = 4
        else: other.power = 0, and sound 1003 if flat |out1| > 1
        topple(other, out2)
  out1 = [-out1.x, 0, -out1.z]                         // so it seems to roll on, or back
other is the hammer: if it is thrown topple(one, out1)
two pins: other.power < 1: other.power = max(one.power - 1, 0) ; topple(one, out1) ; topple(other, out2)
v1 = out1 + rest1 ; v2 = out2 + rest2
topple(pin, v) 0x30f4a0: nothing if hit or power == 0 ; |v| >= 0.1: hit = 1, fall = 2 unit(v flat) ; else power = 0
```

The first pin has power 4, the one it runs into 3, then 2, 1. With 0 nobody falls any more: a chain of at most four.
Masses 7.2 (hammer) and 1.6 (pins) from chrparam.

## 4. Pin 303 (class 0x30ea00, vtable 0x4845a0, type 6)

- Number +0x2e8 = 0 to 9 in the order of making, face `pinNN.png` with that number + 1 (0x30f5a0).
- takeHit 0x30f430: as a person's, but the blow does not push it.
- update 0x30ef10: a person's, then while it is hit, bone 101 rolls along `fall`:
  `q = euler(fall.z, 0, -fall.x, each / 19.05 radians)`, turn of the bone = q * turn, and the same for a second turn that
  starts at euler(-90 degrees, 0, 0). Its z axis tells how far it has fallen: `angle = acos(z.y)`.
  90 degrees (1.569051 to 1.5725416, or 270) stops it: fall = 0. Past 90: `fall *= -0.5` once, and again on the way back.
- The clip sets place and turn of bone 101 anew in each step, before anybody takes his step. Turn and height come back only in
  the ground part of the pin's own step (0x33e744). So whoever runs into a lying pin that comes after it in the order meets
  one that stands upright (corrected, it decides falls).
- +0x2f5, that it has swung past 90 degrees, isn't set back when it stands again (corrected).
- +0x2f6 set by the manager and fall == 0: all as at the start, shown again.
- 0x30f5e0(pin, on): not drawn, not in the way, away for minds.

## 5. Hammer 302 (class 0x30e210, vtable 0x4846b0, type 3)

- Friction on the ground 0.2 instead of the table's (0x30fad0 and three more).
- update 0x30e390: bone 101 rolls: axis square to v, angle = 1.6666666 |v| / radius a step (|v| flat, >= 0.1 m/s). Sound 1069
  goes on meanwhile, softer as it slows down. It never sinks below its ground.
- shove 0x30e720: only from Eva 01: 0.3 of the force, flat, at most 120 N s ; thrown = 0. So she can kick it about, and pins
  that it meets then are not hit. A throw of force 400 leaves her hands with the full 120 N s: 16.7 m/s.
- letGo 0x30e860: a thing's, then: upright again with bone 101 where it was, manager.throws += 1, thrown = 1, and it does
  not strike like other thrown things.

## 6. The manager (0x33dcb0)

- Two throws make a set, like in real bowling. After each, once hammer and pins are still (vx^2 + vz^2 <= 1) and the camera
  is back: the pins that were hit disappear. After the second one all ten stand there again, and throws = 0.
  So the fight is won with a strike, or with a spare: all ten hit within two throws.
- `way` goes on at 0.5 a step. Too far (> 11000) counts for more than all down.
- Each step it asks whether a wall stands between node 104 of `PinRoute` and Eva 01 (0x33d960): then no pin begins to attack.

## 7. Mind 108 of the pins (0x329700, vtable 0x486d90)

All pins share {attacker, busy, struck} (0x48a138).

- idle 0x329ac0: stands on node 100 + number of `PinRoute`. Rest over (180 steps after each attack), the first Eva 01 that is
  not lying or getting up between near and far of attack 1 (atkparam 303), no wall: the first one becomes the attacker, and
  the route stands still (0x33dbb0).
- attack 0x329d80, for all ten: 0 the attacker turns to her, the others look the same way; 1 the attacker makes effect 407,
  owned by itself with attack 1, at its place. If the effect touches a wall nearer than she is: given up, and rest. Else
  clip 1 of the effect; 2 at its event value 1: turns again; 3 the effect follows, 100 ahead; 4 when its clip is over: gone,
  the route goes on (0x33dc10), rest 180. If the attacker falls, all is over at once.
- That question for a wall goes wrong (corrected, measured in the scenes `back` and `stands`). The effect's shapes are asked
  before they have followed it to the pin, so they still lie in the middle of the place, where wall 13 always touches them.
  And the point that is measured is +0x60 of the ray tool 0x48a024, which only a ray writes (0x297380): where the last ray
  that anybody sent came out of a wall. That is the manager's from Eva 01 towards node 104 (0x33d960), which goes on behind
  the pins. So a pin strikes only if the first wall on the line through Eva 01 and the pins ends farther from it than
  she is. In the street behind the station (way 0 to 600) this wall is near, and she can stand in the open before the pins:
  they turn to her every now and then, and give it up two steps later.
- down 0x32a320: waits until it stands again. Nothing else is done to a pin that was hit, so it no longer follows the route.

## 8. Eva 01 (class 0x310030, vtable 0x4848e0, whenever the manager exists)

Slots 67 to 70 are clips 503 to 506. Her windows and the stance: hud.md 6.2, control.md 8.3.

- Aiming can be given up by letting go of the button for grabbing: then she puts the hammer down (slots 81, 82), and `isAiming`
  stays on until it has left her hands. The arrow 410 on the ground goes at the end of its clip, and not at once.
- With the hammer in her hands she keeps her turn and walks to all sides (slots 90 to 93, 1.3 m/s, 2.2 cm a step). At corners
  of houses she can hang while the stick pushes past them: comparison `stuck`.
- After a throw the camera follows the hammer. Once it is slow the mind makes the picture dark, and comes back with Eva 01 only
  if it was all dark in the step before and the hammer is still slow (0x310490 and the states of control.md 8.3).
- Different here, on purpose: if the throw is refused she goes on aiming. The original ends the aiming all the same (0x33b9cc), and the
  player can do nothing until the hammer has left her hands. It has not been seen in play, only made by hand.

## 9. Compared with the running original

Both step by step with the same places, dice, input and shared numbers. The rewrite runs free; only the hammer (and the pins,
for the last digits) are set to the original's bits once, when it leaves her hands (it was less than 0.005 cm off). Fields: state,
slot, technique, points, sync, place, speed, clip and frame of everybody, bone 101 of all pins and the hammer (place and
turn), power, hit, hidden, effects, sounds 1003 and 1013, lines, dice, way, speed, throws and result of the manager, camera.
`pin@step`, pins by number 0 to 9.

| scene | way, seed | falls, the same in both |
|---|---|---|
| a | 800, 1 | 0@273 1@277 2@278 5@283 4@285 7@290 3@293 |
| c, from behind | 2200, 3 | 7@285 6@286 3@288 8@288 9@290 4@291 5@295 2@298 |
| cR, turned 3 degrees | 2200, 43 | 7@306 9@306 6@307 3@309 4@310 8@310 5@312 1@321 |
| f | 5500, 6 | 6@281 7@282 8@283 9@284 5@287 4@291 |
| g, 1800 cm | 6500, 7 | 6@295 7@296 3@297 4@298 8@298 9@299 5@306 |
| two throws of 640 steps | 800, 5 | 0@273 1@277 2@278 5@283 4@284 7@287 8@287 3@290, 9@917 |
| two throws, won | 5500, 8 | 6@281 7@282 8@283 9@284 5@287 4@289 3@292, 1@952 0@953 2@955, result 0 at 956 |

- 23 single throws in all, seven ways, straight, a little to the left and to the right: every fall is of the same pin in the
  same step, and where nobody falls (e, j, dL) nobody falls in both. The hammer lies in the end 0.00 to 0.5 cm apart, mostly 0.01.
  Without the setting of the bits the falls are the same too, and the hammer up to 0.2 cm off (test/fight-11.test.mjs).
- Pins that roll or lie after their fall are now and then 2 to 16 cm apart for some steps: the halving of the step
  aside decides on the 6th digit. None of them changed a fall.
- Without a throw: aims and thinks better of it, carries the hammer into the pins, kicks it about, stands among the pins, is
  struck (9 points, 230 to 455 in `back`), walks along walls, hangs at the corner (`stuck`, 500 steps within 0.001 cm), catches
  316 (fight 10, held at step 32), comes to 317 (fight 21, won at step 43): the same, but for 1 to 2 cm in single steps at the
  edges of walls.
- Left: the camera of the stance is up to 0.5 cm off.
- (corrected: effect 436 was up to 46 cm too high as the hammer comes down. 0x33dee0 has already put the frame where
  the thing has come to, even under the ground, when it calls 0x30b860, and 0x30c190 makes the dust there. The port took
  the place of the step before.)
- Not compared: a whole fight of 11000 `way` in the original. That 22000 steps are the limit comes from its numbers. In the
  rewrite nobody touching anything loses fight 10 after 21842 steps.
