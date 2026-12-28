# Fight 20: Eva 01 against the complete Otsugouki (107), the last fight

Owner: builder "fight20". Read in the C and in the disassembly, then compared with the running original (section 7). **[I]** = inferred, **[?]** = unknown.
Units: cm, radians, steps of 1/60 s, `dt` = 0x489c60 = 1 per step. R = the program's dice 0x27f610, L = the shared numbers 0x48a07c. cmn[0x..] = byte offset in cmnparam.
Neighbours: fight19.md 4 (base class 0x4873b0 of the mind) and 6 (mind 119 of the two helpers), minds.md 2, combat.md 2 to 6, body.md 4 to 6, fight-camera.md (camera `final`), rules.md 5 and 8.

## 1. Set-up: btl/020/start.txt, map 12

| what | number | side | mind | position | turn | |
|---|---|---|---|---|---|---|
| Eva 01 | 101, anm 1, id 0, word `otsufinal` | friend, player | 1 | -1, 44, -30 | 0 | HP 100, `chrsynchrorate rate=120`, holdDistance 200, wrestling clips 533 to 536 |
| Otsugouki | 107, anm 1 | enemy | 121 | 13, 20, -884 | 180 | HP 160; ghosts slavenum 2, cap 6, add, zshift 30, colours 1 0.2 0 0.7 and 1 0.1 0 0.5, scale 1 and 0.9 |
| Eva 00 | 104, anm 1 | friend | 119 | -145, 44, 149 | 0 | `chrnodamage on` |
| Eva 02 | 102, anm 1 | friend | 119 | 145, 44, 194 | 0 | `chrnodamage on` |

`camchr n=101 comp=0 final`, bgm 20 vol 80, windows Gauge and Talk, fog 100 50 20 from 4000 to 30000. Pause help: Ｌ１ボタン・Ｒ１ボタンのターゲットで乙号機を見失わないように戦え！ ("Lock on with L1 or R1, so that you don't lose sight of Otsugouki").
- **Win:** `DieCharacter chr=107`. **Lose:** `DiePlayer`.
- end.txt, lost (n[10] == 2): bgm 0 in 120, wait 120, voice kwr2000002, wait 300, jingle 26, gameover continue=20. Won: fade, adv 17/05 (which begins with scene 511).
- It comes from battle 510, after fight 19.
- The minds run from `<battlebegin>` on, 63 steps before the controller counts (fade in). 107 waits 50 steps, so it is already on its way then (measured: acts in step 53 after it).

## 2. Class of 107 (constructor 0x312230, vtable 0x485320, 0x330 bytes)

Record: 220 kg, flags 2 (floats), caught 2, dragRadius 300, holdDistance 200, turnSpeed 0.1745 (10 degrees), turnStop 0.785.

| field | what | start |
|---|---|---|
| +0x2c4 | the script's colours have been copied | 0 |
| +0x2c5 | hides: the model is not drawn | 0 |
| +0x2c6 | dives: flies straight on | 0 |
| +0x2d0, +0x2e0 | colours of the two ghosts as `<chrslave>` wants them, copied once from the ghost object +0x50, +0x60 | |
| +0x2f0, +0x300 | dark colours 0 0 0 0.7 and 0.1 0.1 0.1 0.5 | |
| +0x310, +0x314 | its beam 439 and the node that it is turned like | 0 |
| +0x318 | way of the dive, 1 long | |

```
load 0x3123d0:      base; loads effect 439 set 1 beforehand
update 0x312420:    base 0x2ddd70
                    |velocity|^2 > 0.1: body drag +0x60 = 220, for good
                    first time with ghosts: copy the script's colours
                    dives: wallAhead(position, way, far of attack 60 = 250) 0x301e40 or y <= 2:
                               land(); if it took the clip: dive(0)
                           else position += way * 50 * dt, y at least 2
                    beam there: it is turned like its node of 107 is in the world; gone: forgotten
dive 0x312910(on):  on: +0x318 = mind +0x150, once. off: +0x2c6 = 0, way = 0, mind +0x138 (its stage) = 4
land 0x312970:      hoverHeight 50, hoverStep 3, setRotation(mind +0x15c), forceAttack(5)       // technique 5 = slot 65
hide 0x3128b0(on):  no change: nothing. +0x2c5 = on; 0x2a50b0 the model, 0x3127b0 the ghosts: making = on; on: dark colours, mode blend
                    off does not bring the script's colours back; the pictures that are there fade out as they are
```

onEvent 0x312a10, what differs from the fighter's (0x2defc0):

| event | what |
|---|---|
| 1 value | 1 hide, 0 show, 2 dive, 3 end of the dive |
| 24 ghosts on | with super armour: the script's colours and its own mode (+0x8c of the ghost object as the script made it: add). Without: only in state 5 or technique 8, 9, in dark, mode blend; else the event is swallowed |
| 23 superarmor on | swallowed while hp / hpMax > cmn[0x1ec] (0.3) |
| 16 prop, 18 propRotation | keep the beam and its node |

So with more than 48 points it feels every blow and leaves dark pictures behind when it steps or climbs; from 48 on its attacks can't be broken off and leave glowing red pictures.

### Clips (a01: 1 to 3, 20 to 23, 40, 41, 45, 60 to 65, 68, 69, 102, 105, 106, 108 to 110, 115)

It has no 42 to 44: a large blow plays 41 and doesn't throw it. It lies only after it has been thrown in wrestling: 108, one step 109 (state 14), 110 (15) (measured). 20 to 23: invincible 0 to 20, hides from 10 to 30.

| technique, slot | what | far | power, force | |
|---|---|---|---|---|
| 0, 60 | dive | 250 | 3, 2000 large | armour and pictures, event 25 (floats); frame 20: shapes 0x2000, dive on; frames 20 to 39 over and over until the landing |
| 1, 61 | three blows | 200 | 3, 3, 5 medium | shapes 4 (16 to 30), 8 (62 to 70), 4 (97 to 111); chain at 30 and 70 |
| 2, 62 | beam 439 | 1000 | 8, 1500 large, memory 15 | armour 0 to 110. Up to three hits |
| 3, 63 | punch | 300 | 8, 1400 large | shapes 4, 19 to 30 |
| 4, 64 | charge | 300 | 12, 5000 large | shapes 1, 17 to 57 |
| 5, 65 | landing | | 0 | |
| 8, 68; 9, 69 | down; up | | 0 | armour, pictures |
| 115 | counter in wrestling | | 5, 800 | |

## 3. Mind 121 (constructor 0x336ef0, vtable 0x487420, base 0x4873b0)

| field | what |
|---|---|
| +0xc1 | chains (base): goes on with a combination |
| +0xd0 | delay |
| +0xd8 | gotUp (fight19.md 4), only after it was thrown in wrestling |
| +0x134 | technique |
| +0x138 | stage of what it does |
| +0x13c | what it does, 1 to 8, 0 nothing |
| +0x140 | blowsLeft of a combination |
| +0x144 | high: hovers at 500 |
| +0x148 | timer |
| +0x14c | patience 180, or cmn[0x1e8] if that is > 0 |
| +0x150, +0x15c | way of the dive, and the turn after it |

States, each `{ enter, update, exit }` from the table at 0x450d30, only updates: SEARCH +0xdc (0x337210), ACT +0x108 (0x337350).

```
start 0x3370e0:       base; hoverHeight 50, hoverStep 60; patience; timer = 50; SEARCH
toIdle 0x338800:      SEARCH
onHitGiven 0x337160:  chains: blowsLeft -= 1, < 1: chains off. does 8 in stage 3: owner.land(), if it took the clip owner.dive(0)
onHitTaken 0x3371e0:  does 8: owner.dive(0)            // stage 4; the clip 60 goes on where it is, in the air

SEARCH: no target: the first living Eva (type 5) in the list, else nothing
        timer > 0: timer -= dt; still >= 0: nothing
        wallBehindTarget(300, 1500)?  no: ACT, hide(0).  yes, and not in state 5: stop facing, wander()
wander 0x337700: free: faceTarget. R <= 0.6: 0 ahead, <= 0.8: 3 back, <= 0.9: 1 left, else 2 right
                 y at most 500; step that way      // so in the air it goes on at once

ACT:    (no target or wallBehindTarget(300, 1500)) and state != 13: SEARCH, hide(0); what it did and its stage stay
        does nothing: choose with one L (table); delay = patience
        gotUp: high: hover 50, high = 0;  blowsLeft = 0, does = 2, stage = 1, stop facing, gotUp = 0
        do it
```

| L | HP above 0.3 | HP 0.3 and less |
|---|---|---|
| 1 approach | < 0.2 | < 0.1 |
| 2 retreat | < 0.3 | < 0.2 |
| 3 aside | < 0.4 | < 0.3 |
| 4 punch | < 0.7 | < 0.5 |
| 5 charge | < 0.9 | < 0.7 |
| 6 shoot | never | < 0.9 |
| 7 climb or come down | else | else |

"near" = flat distance to the target < 300; `blocked(d)` = isBlocked(d, 300) of fight19.md 4. "Turn" = wait until free, faceTarget, stage + 1; then wait until it no longer turns.

```
1 0x337850: turn; not near: step 0;  else blocked(3): does 4 from stage 0;  else step 3.   Then wait until state != 5: done
2 0x337960: turn; !blocked(3): step 3;  else not near: step 0;  else does 5
3 0x337a90: turn; blocked(2): step 2;  else blocked(1): step 1;  else does 4       // towards the wall: looks like a mistake of theirs
4 0x337ba0, 5 0x337e10:
   0  high: does 8.  else technique = near ? 1 : 3 (for 5: 4); stage 1
   1  turn          2  not turning: farther than `far` of the technique: step 0, stage 1; else stage 3        3  turn
   4  not turning: target in state 14 or 15 and delay > 0: delay -= dt.  else attack(technique), granted: stage 5; technique 1: blowsLeft = 3, chains on
   5  state != 13: done
6 0x338080: 0 not high: does 7.  else aim(limits), technique 2, stage 1;  1, 2 as above;  3 as 4 above;  4 aim(limits) every step, state != 13: done
7 0x338290: 0 free: near: step 3; stage 1       1 state != 5: attack(high ? 8 : 9), granted: hover high ? 50 : 500, step 60, high = !high; stage 2
            2 state != 13: done
8 0x3383f0: 0 technique 0, stage 1    1 free: aim(), stage 2    2 as 4 above; granted: way +0x150 = unit way it looks (3D, down at the target),
            turn +0x15c = the same way without y; stage 3
            3 waits for the class (landing, wall) or its own hit    4 state != 13: hover 50, high = 0, done
aim 0x3386a0(limits): turned at once so that it looks at the target in 3D; limits: x of the way within cmn[0x1e0] = 1, y within cmn[0x1e4] = 1, so no limit with these numbers
```

## 4. How the dive meets others (measured, order of steps)

107 moves itself by setPosition in its update, 50 cm a step, before the overlap pass. In the pass "others against each other" (0x2f9b10, one character after the other):
- its leaves (the balls and boxes) are where it is **now** (0x295aa0 takes the frames as they are),
- the balls of its **groups** are where it was **a step ago**, because 0x295790 brings them up to date only in the turn of their owner. Who has his turn before 107 and is not in the old group ball does not find the leaves in it.

A step late or early in the push decides where both stand afterwards; with this rule all runs with dives are equal.

## 5. The beam 439

Event 16 hangs it on node 900, event 18 turns it like that node; then the class turns it anew in every update, and the mind turns 107 towards the target in every step. Its box (140 x 140 x 1200, frames 110 to 150) strikes where it **stood and pointed a step before** (as for 440 in combat.md 2.4, but the turn, too). First hit about 118 steps after the clip has begun, then every 15 (measured: 847, 862, 877 for a clip begun in 729).

## 6. What the player meets [measured with the rewrite, seeds 1 to 6]

Who only gets up again is beaten after 72 to 98 s. Who runs to it and kicks wins about every second fight in 113 s; who guards while it strikes wins all six in 134 to 283 s. While he stands with his back near a wall it does not strike but steps about. While it hovers at 500 no blow reaches it; it comes down by diving or by 7. Somebody who runs in the smallest circle right under it turns as fast as it does, and it waits all that time (stage 2 of 1 to 5).

## 7. Compared with the original

Same random numbers (L and R compared in every step) and same input in both programs. Left out on both sides: the emitters' own L draw and the clouds of map 12 (0x303680, effect 422 every 1000 to 1200 steps, counted from the making of the place, which takes another time in the rewrite).
- 44 runs of 1500 steps with other seeds: from the fight's own beginning, with 45, 40, 20 points left (beam, dives, armour), beside the walls and the cross, with a player who strikes, kicks, guards, grabs, locks on, stands still or dies: state, slot, technique, HP equal in every step, also the camera. One of them won in step 657. Ghosts (making, mode, colours, hidden) equal in every step of two runs.
- Places differ by up to 1.5 cm for single steps while two press against each other: rounding at the edge of the touch (fight19.md 8). In two of twelve arranged situations (kick2, kick4) such a push came out differently for good; from there the fights part.
- Start: 107 rises 23, 25.7, 28.1 ... 50 in both, 101 stands at -1, 44.78, -30.
- In the page: from the story through 509, 19 and 510; won with keys, lost, asked and begun anew, skipped; adv 17/05 and scene 511 follow.
