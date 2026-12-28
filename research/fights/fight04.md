# Fight 4: the cello (Shinji 6, Eva 00 104, the sound angel 214)

Read in the C and in the disassembly, numbers from the data files; what was measured in the original's own code (oracle.md) says so. **[I]** = inferred, **[?]** = unknown.
Units: cm, radians, steps of 1/60 s, dt = 1 per step. L = 0x48a07c (`arena.draw()`). Neighbours: hud.md 7 (notes, arrows, words, points of the angel), control.md 8.2 (the player), minds.md (base of the minds), body.md, combat.md, fight05.md 3 (the angel's middle class), fight-camera.md (rail 4).

## 0. What happens

Shinji plays with the right stick. Each note that is played right makes the angel more solid, each wrong one less; by itself it fades (1/6000 a step). Below the middle Eva 00 can't find it, above it she fights it, 20 points, and 11 of them have to go (`HPforUnder 214 50`). The angel strikes only while it is solid, and only at the player: every 5 s, and as an answer to each blow (4). Its first blow comes 2 s after it has become solid.

## 1. The script (btl/004/start, end)

| | |
|---|---|
| map 3, fov 70, fog (80, 90, 100) 0 to 6000 | camera: `camrail n=6`, then all ways off but number 4: it stands |
| 6 | anm 1, player friend, mind 4, (500, 0, -500) yaw 90 degrees |
| 104 | anm 1, friend, mind 104, (598, 0, -518) |
| 214 | anm 1, enemy, mind 106, (-150, 0, 0) |
| things | 202 piano id 2 (-360, 0, -330) yaw 220; 304 ids 3 4 7 8 13 to 17 |
| windows | Talk, MusicGameManager |
| won | HPforUnder 214 50 and VoiceWait and NotDiePlayer: fade, adv 05/13 |
| lost | DiePlayer and VoiceWait: bgm out 120, wait 120, voice rei2001059, wait 120, jingle 26, gameover continue=4 |

45 notes, 72 beats: two rests of 4 beats, 42 notes, one rest of 4. They end at step 2888, tune 13 lasts 3026.
Notes in steps: length = trunc(before + beats * 40.449438202247194 - before), start = sum of the lengths before (0x2ead70, 0x3412e0). Not int(total): 0 161 322 402 442 482 562 ...

## 2. Shinji with the cello: class 0x31aeb0, vtable 0x485de0, type 4

A plain fighter (vtable 0x483520) but for update 0x31b060: base, then the arm unless state is 5, 14, 16 or 17 (0x31b0c0, control.md 8.2).
The four sets of keys are slots 69, 68, 67, 66 (built at the first update, 0x31b450). Which one: state 3: slot - 10; else 69. Time = stick (+0x2d0) * length of slot 69.
17 bones: 1095 1003 1039 1020 1021 1004 1006 1005 1011 1057 1093 1074 1075 1058 1060 1059 1065. HP 3.
Mind 4: control.md 8.2. onHitTaken says voice 51 + n, line 156 + n, kind 3, speaker 1, 3, 1 (0x450d50), not second, autohide; n = 0, 1, 2, and n goes up whatever came of it.

## 3. The angel in this fight: class 0x31cb10, vtable 0x486220

Chosen by the factory if the music manager exists (0x48a118). Load as the other one (vt 0x18: effects 415, 416, 411, 413). Against a plain fighter only vt 0x14 (update) and vt 0x4c (= 1: a record of its own) differ; **takeHit and ignoresHit are the plain ones: it can be hit while it is see-through**. The other 214 (0x31c4e0) has setUp, takeHit and ignoresHit of its own.

update 0x31cbf0: hud.md 7.6, once base update is done. Not in state 13 (it strikes): then points, look and all stand still. The points per step: 0xb92ec33e = -1/6000.
In 0x31cf00: `changing` up is over when see-through <= 0.25 and the second value <= 0: solid. Said then: n < 2: voice 45 + n, line 39 + n, kind 3, speaker 1; n goes up only if it was granted. Down, over at >= 0.75 and >= 0.5: L & 1 is drawn (also if it can't be said), voice 49 + i, line 43 + i, kind 3, speaker 3.
If the points turn round in the middle of a change the other branch goes on from there, and the end finds it solid or gone already: nothing is said and L isn't drawn.
Order in the step: see 5.

## 4. Its mind, 106 (0x325330, vtable 0x486a90), on the base of the computer's minds

getsUp = 1. +0x130 walkTimer 0, +0x134 strikeTimer 0, +0x138 isStriking 0, +0x139 owesAnswer 0.
```
start 0x325520: base start; setState(UNSEEN)
place 0x325560(p): x = p.x + trunc((L % 200000 - 100000) / 100), then z the same with the next L    // up to 10 m each way
                   x to -341 .. 400, z to -575 .. 427; y stays

UNSEEN enter 0x325700:  addPoint(place(own), radius 50, walk); walkTimer = (L & 3) + 2                // steps, a slip: not times 60
       update 0x325800: not dissolved: strikeTimer = 120; setState(SOLID); return
                        target: faceTarget(0)
                        no point left: no target: target = the player
                            target && alive: walkTimer -= dt; < 0: addPoint(place(own), 50, walk); walkTimer = ((L & 3) + 2) * 60
SOLID  enter 0x3259d0:  clear(); stopFacing()
       update 0x325a00: dissolved: strikeTimer = 0; setState(UNSEEN); return
                        state != 13: isStriking = 0
                        isStriking: return
                        owesAnswer: strike(0) granted: owesAnswer = 0;  return
                        target: faceTarget(0)
                        strikeTimer -= dt; < 0: clear(); faceTarget(0); strike(1) granted:
                            i = L & 1; say(voice 47 + i, line 41 + i, kind 3, speaker 3); return
                        walkTimer -= dt; roam()
strike(n) 0x325c30:     in the air: no; owner.attack(n) refused: no; strikeTimer = 300, isStriking = 1: yes
roam 0x325ca0:          in the air or a point left: nothing; faceTarget(0); walkTimer > 0: nothing
                        addPoint(place(own), 50, walk); walkTimer = ((L & 3) + 2) * 60
onHitTaken 0x325bc0:    clear(); stopFacing(); faceCharacter(attacker, 0); !strike(0): owesAnswer = 1     // whatever came of the blow
```
So once solid it strikes at the player with technique 1 (clip 61, effect 411, a box ahead: fight05.md 3) after 2 s and then every 5 s, and answers every blow with technique 0 (all around). Its target is never Eva 00.

## 5. Eva 00, mind 104 (0x325e20, vtable 0x4869f0)

getsUp = 1, chains = 0. +0x130 timer 0, +0x134 back; the base's stage +0xc4 = 1 while she guards.
```
start 0x325fc0: base start; setState(SEARCH)
SEARCH 0x326000: target that is not dissolved: clear(); setState(FIGHT); return
                 d = 0; target (dissolved): faceCharacter(player, 0), d = distance to the player
                 player alive && leapOver(player): return
                 no point left: no target: target = first other 214, alive, in order of making
                     timer -= dt; < 0: d > 400: addPoint(the player's place, radius 300, walk); timer = (L % 5 + 4) * 60
FIGHT 0x326260:  no target: setState(SEARCH); return
                 target dissolved && state != 7: clear(); setState(SEARCH); return
                 state 14 or 15: return
                 faceTarget(0); d = distance to the target
                 stage 1: !guard(d): stage = 0
                 stage 0: leapOver(target): return;  guard(d): stage = 1, return
                          player alive && !strike(d): approach(d)
guard 0x326410:  target.state != 13: no;  near < d < near + far of the target's running motion, else no
                 |angleFromTarget| >= 80 degrees (1.3962634) and the target's technique 0: no
                 owner.guard() granted: clear(): yes
strike 0x3267e0: near <= d <= near + far of her motion 60, else no;  in the air: yes;  owner.attack(0), granted or not: yes
approach 0x3268e0: in the air or a point left: no;  faceTarget(0); d > 90: followTarget(radius 70, run); yes
leapOver(one) 0x326560: state 7: in the air: want += back * -3;  yes
                 a **thing** (type 3, list +0x38, not away) within 120 cm (x, y and z, 0x2fd030) that stands less than 30 degrees
                 beside where she looks (0x2fcf60): back = unit(me - one, flat); leap 0x300240([0, 1, 0], 1);  yes, granted or not
                 else no
```
targetLost (0x31efd0) and toIdle (+0x64 = 0x31efe0) are the base's, so after the death of the angel she stands idle.
In FIGHT stage 1 and stage 0 are two branches of one step: the step in which the guard ends does nothing else (oracle: she strikes one step later).
The unit vector `back` is made with rsqrt.s; the C shows 1 / length squared, which is wrong.

## 6. The manager 0x3408b0

hud.md 7. Order of one step (0x340db0): removal of arrows (0x341400) before everything, also before the music runs; then, only if the music's position >= 0: move, start, words, judge, make. Arrows are made until 12 are on their way; rests are skipped on the way to the next one (0x3417c0) and use no turn (oracle: 12 arrows after the first step, index 14). An arrow stands at -320.856 for one step more (its window starts) and moves from the step after that on.
- An arrow at x >= 392 gets its time 0 in its own update, after the manager's, and goes at the beginning of the manager's next step.
- A word starts in the step after it was made at the earliest (0x342230 comes before the judging), later ones after their delay.
- If the music jumps back while notes are left, index stays: the arrows of the rest are far off to the right again. Here it never happens: all notes are used 138 steps before the end.
- `cooldown`: 2.5, and it goes down before the judging: two judgements less than 3 steps apart give one word and one change of the points.
- The cello note: from the step on in which `soundLeft` < 0 the manager asks in EVERY step for a fade to 0 in one second (0x2b14c0 with 1.0, 0x2acfd0, 0x2ad000: rate = -volume / 60 per step). So each step takes 1/60 of what is left: volume *= 59/60 per step, a decay with a time constant of about one second over the note's 193 steps. A new note stops the old one at once (0x2b1450). When 003 closes the fade is asked for once: straight to 0 in one second.
- Order of a step with the words: 0x342230 (delays, starts), 0x3423d0 (drops those whose time is below 0), then the judging. A word is shown for 71 steps: its time of 70 goes down in its own update, after the manager's.
- If the first word is over before the next one is made, the next one is at z 1000 again.
- The word and the points come from 0x341fe0, which judging calls in the same step. The points of 214 are changed at once, before the characters' turn in the step.

## 7. Compared with the original (oracle)

Tools: work/fight04/led4.mjs (side by side, places put equal after each step), fixed4.mjs (the original alone, for the
fixed numbers of test/fight-04.test.mjs). Seeds 1 to 13: a player who hits every note, one who plays a mix of great, good
and bad, one who walks about and presses buttons, one who plays nothing, Shinji put beside the angel, 1 hp, Eva 00 with 10 hp.

- Equal in every step of a whole fight (2403 steps) and of the mixes (3400 steps each): state, slot, technique, hp, dice,
  what is said, sounds of the cello, points, shown, through, solid or not, arrows (lever, place, glow, time left), words.
- Bow: 22 matrices of Shinji's bones equal to 4 decimals while he sits, walks and steps aside.
- Places: single steps of up to 1.5 cm for the angel where a thing stands in its way, up to 0.7 cm for Shinji, turns up to
  1 degree. In a free run of 1000 steps this adds up to some cm for the two who fight each other (one of two runs: up to
  17 cm, and a blow comes 1 to 3 steps sooner or later), in the other all steps stay the same to the end.
- The rewrite leaves the fight 2 steps earlier than the original after the last blow (2402 against 2404).
- Playing only the cello (rewrite, 12 seeds, every arrow great): solid after 1377 steps, won after 2441 to 3030 steps in
  10 of 12, lost in 2 because the angel strikes him three times where he sits. So walking out of its way is worth something.
- The original goes on with a bad pointer (0x344d88) if somebody speaks while the big text 139 begins. Not reachable in the
  game: nobody speaks before that. The rewrite has no such trouble.
