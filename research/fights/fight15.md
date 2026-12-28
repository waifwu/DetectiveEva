# Fight 15: Shinji and Kaworu in the LCL

Owner: builder "fight15". Read in the C and in the disassembly, then compared with the running original (section 7). **[I]** = inferred, **[?]** = unknown.
Units: cm, radians, steps of 1/60 s, `dt` = 1 per step. R = the program's dice 0x27f610.
Neighbours: minds.md 4 (base of the computer's minds), control.md 4 and 8.4 (the player's mind 6), rules.md 5.3 (voices), fight-camera.md (camera of the LCL), combat.md.

## 0. What happens

Two boys of 80 kg without a floor. Shinji (5) has 8 points, Kaworu (4) has 7, and every blow of either costs one. Kaworu strikes, slips aside, and swims away; when he is more than 8 m away he vanishes and comes out of a light next to Shinji. Each blow that he takes makes the two say more of their talk, eleven parts in all, and he can't fall before all of it was heard. Won or lost, battle 505 follows.

## 1. Set-up: btl/015/start.txt, map 7

| what | number | side | mind | position | turn | |
|---|---|---|---|---|---|---|
| Shinji | 5, anm 1, id 0 | none | 6 | 0, 0, 0 | 0 | `camchr`; 8 points |
| Kaworu | 4, anm 1, id 1 | none | 109 | 0, 0, -600 | 180 | 7 points |

Fade out at once, bgm 19 vol 80, `focus xshift=6.5 yshift=6.5 multiple=1 add a=0.5`, `cammode LCL`, window Talk (without it nobody would speak), then the events, `battlebegin`, fade in. No Gauge, no pausehelp, no fog, view 45. Nobody has a side, so the two are enemies.
- **Win:** `DieCharacter chr=4 id=1`. **Lose:** `DiePlayer`.
- end.txt: fade, `<battle 505>`, for both. n[11] = 15, n[10] = 1 or 2 until the next battle clears it.
- It comes from battle 504 (scene, map 6). 505 is a scene in map 7.

## 2. The two bodies

| | Shinji 5 | Kaworu 4 |
|---|---|---|
| points, weight | 8, 80 kg | 7, 80 kg |
| both | fly (air 2 for the whole fight), dragRadius 200, no shadow, damageRule 0 | |
| ahead 15 / 10, per step | 5.36 / 2.65 | 4.42 / 2.65 |
| aside 16, 17 / back 13 | 3.57 / 2.65 | 2.65 back |
| steps 21 to 23 | none | 4.55 |
| square, clip 60 | 0 to 150 cm, steps 31 to 50 of 75 | 0 to 150 cm, 90 degrees, 41 to 60 of 95 |
| cross, clip 61 | 0 to 130 cm, steps 33 to 52 of 73 | none |
| jump, clip 50 | 60 up, 65 steps | 200 up, 90 steps, never used |

- Every blow: 1 point, 150 N s, small. **A guarded blow costs its point all the same.** Shinji's blow is faster by 10 steps: who strikes when Kaworu strikes hits first.
- The clips of the jump have no event for falling, so `air` stays 2, and large blows, slots 42 and 43 and lying down never occur here.
- There is no clip 45: who dies takes the idle clip (state 17, slot 2), and the death is over at once.
- Controls that do nothing here: grab, the special blow, and the dodge (circle with a direction only swims).
- Map 7 moves everything back by the player's position after each step (0x302d60, body.md), so Shinji is always at 0, 0, 0 and the others come and go. The bubbles stay.

## 3. Kaworu's class (vtable 0x485550)

| field | what | start |
|---|---|---|
| +0x2c4 | effective blows so far | 0 |
| +0x2c8 | parts said | 0 |
| +0x2cc | parts to say | 0 |
| +0x2d0 | rest, one step | 0 |

```
isTalking 0x313290: said == toSay ? busy(what 3, speaker 0) != 0 : true
takeHit 0x3131b0:  hp < 2 and isTalking(): return 2                    // felt, without points or anything else
                   r = base takeHit;  r == 1: toSay = {2, 4, 6, 8, 11}[blows] (from the 6th on as it is), blows += 1
update 0x3132d0:   base;  said < toSay: rest ? rest = 0 : request(voice 62 + said, kind 2) taken: said += 1, rest = 1
```
Voices 62 to 72: snj0150092, kwr0150025, snj93, kwr26, snj94, kwr27, snj95, kwr28, snj96, kwr29, snj97. All of them, Kaworu's too, are of speaker 0, so none begins before the one before is over. Together they last about 19 s.
When the last part that is to be said was just asked for, isTalking is 0 for one step: said == toSay, and a request that waits doesn't count as busy (0x2f3910). A blow in just that step kills him before the last part is heard. Copied.

Shinji (5), takeHit 0x31be40: base, then, if busy(3, 0) == 0, voice 73 (snj02001029) if it was guarded (result 3), else 74 (snj02001030), kind 2, for **every** result. During the talk he makes no sound.

## 4. The mind of Kaworu, 109 (constructor 0x330aa0, vtable 0x4870a0)

| field | what |
|---|---|
| +0x1b4 | the effect 442 |
| +0x1b8 | stage of the vanishing |
| +0x1bc, +0x1c0 | action, timer |
| +0x1c4 | fresh: the state has just begun |
| +0x1c5 | was thrown (set in 0x331000 by hit.blow == 3); nobody reads it **[?]** |
| +0x1c6 | seen: he looked at the player's blow in the step before |

States: ROAM +0xd8 (0x331060), NEAR +0x104 (0x3313a0), DODGE +0x130 (0x331660), CHASE +0x15c (0x331730), VANISH +0x188 (0x331900). All of them enter with 0x331020; exits are empty. A new state begins in the next think, unless "goes on" is said: then the rest of this one still runs.

```
start 0x330f80:   base start 0x31eee0; target = the first character with number 5; ROAM.     toIdle 0x331e20: ROAM
enter 0x331020:   clear the way (0x3390d0); action = -1; timer = 0; fresh = 1; stage = 0
near, far         of his motion record 60 (+4, +6): 0 and 150
face 0x331c70:    turnTo(own speed, euler(atan2(T.y - me.y, flat distance), atan2(me.x - T.x, me.z - T.z), 0), until there)
watch:            target.state != 13 or seen: seen = 0
                  else: seen = 1; near < flat distance < far of the target's blow and |angle from the target| < its angle / 2
                        and R.below(2) == 0: DODGE                               // so in every second step of the blow one throw

ROAM    d = distance in space;  near < d < far: NEAR (goes on);  d > 800: VANISH, return;  |my y| > my height (+0x238) and flat distance < 300: VANISH, return
        watch;  own state != 13: face
        timer -= dt;  < 0: action = R.below(4), timer = 60, clear the way, fresh = 0
        action 0, 1: run ahead;  2: walk back;  3, -1: nothing
NEAR    flat distance > far: ROAM (goes on)
        timer -= dt;  < 0: fresh ? (action -1, timer 30) : (action = R.below(2), timer 60);  fresh = 0;  watch
        target.hp < 2 and isTalking() and action == 0: action = 1            // he lets nobody fall who still has to listen
        face;  action 1: step back (3);  0: attack(0), in every step
DODGE   action = R.below(2);  face;  1: step(1);  0: step(2);  CHASE
CHASE   target.hp < 2 and isTalking(): NEAR;  face
        flat distance < far: attack(0), NEAR;  else followTarget(radius far, run)
        fresh: timer = 240;  timer -= dt;  < 0: ROAM;  fresh = 0
VANISH  face;  d - 800 > 0: setPosition(my position + my turn * (0, 0, d - 800))        // backwards, away from him
        stage 0: a = R.next() * 2^-32 * pi, R.below(2) == 1: -a;  want to be at (far sin a, 0, far cos a) from the target;  stage 1
              1: he is there: effect 442, clip 1 once, 100 under him;  stage 2       2: until the clip is over (84 steps)       3: effect away, ROAM
```
**A quirk of VANISH.** `setPosition` 0x331900 makes for 8 m from the player, but on the wrong side: with every step the distance too much is doubled. As a rule stage 0 ends it in the same step, because he faces the player. If he must still turn a lot, the place that he wants is thrown away and he races off, to 1.8e20 cm and more (measured), until the clip is over about 84 steps later; then he is more than 8 m away, vanishes again, and this time lands 150 cm from Shinji. Seen by the player: he is gone for one and a half seconds longer. Our numbers can't bear that (the collision loses its shapes past 1e25), so he stops at 1e6 cm (`FARTHEST` in minds/kaworu.mjs); what is seen is the same.

## 5. The mind of Shinji, 6

As in control.md 8.4: the usual player, but the lock comes back after a jump (0x33d270), and while he swims with a lock he tilts to it (0x33d520). The camera of the LCL: fight-camera.md 6.

## 6. How to win

- Kaworu needs 7 effective blows, and the eleven parts have to be over before the last one counts.
- He throws the dice in every second step of a blow, so he slips aside from nearly all of them. While he strikes himself he can't: a player who strikes in the first 8 steps of Kaworu's blow hits first (test/lcl-player.mjs: 27 to 57 s, with 1 to 8 points left, seeds 1 to 6).
- Shinji idle: he falls after 84 to 149 s (seeds 1 to 8), and Kaworu keeps his 7 points.

## 7. Compared with the original (tools of $Q/work/fight15)

Same places, dice and input in both, step for step. The rewrite was not corrected on the way unless "led" is said.

| what | steps | result |
|---|---|---|
| idle, far, above, punches, kicks, guard, "alone", "answered" | 260 to 900 each | state, slot, points, technique, effects and voices equal in every step; Kaworu at most 0.015 cm off |
| "hit": Shinji kicks into Kaworu's blow, then jumps and locks | 700 | equal; 0.002 cm |
| "last": Kaworu's last point | 560 | equal; 0.001 cm; both report the win |
| "first": Shinji's last point | 602 to the end | equal; 0.003 cm; both report the loss |
| "gone": he vanishes past 8 m and comes back | 260 | equal; 0.63 cm; the effect at the same place for 84 steps |
| free swimming with pushes | 700 | states equal but for 2 steps; at most 6 cm |
| led by the original: wins, losses, random input, whole duels of LclPlayer | about 35000 | no mismatch, but where the stick is at exactly 0.9, the border between walk and run; positions within 0.0002 cm |

Not copied: the slow drift of the original's camera (fight-camera.md 6), up to 1 cm in the eye. In long free duels it turns Shinji by 0.02 more or less and after some hundred steps the two fights part ways. With an exact arc tangent put into the original it is smaller, but not gone.

First changes in the scene "alone" (`a` 0 0 0, `b` 0 0 -600 yaw 3.1, dice 5, no input), as `[step, state, slot]`:
Kaworu 1 1 1, 62 3 13, 123 1 1, 184 3 15, 245 3 13, 366 1 1, 452 3 15, 456 1 1, 487 13 60, 590 1 1, 605 3 13, 666 1 1. Shinji 538 16 40, 611 1 1. Effect 442 from 368 to 451. Shinji loses a point at 537. Kaworu at 366: 0, -0.7, -803.6; at 368: -37.9, 0.1, -145.1.
