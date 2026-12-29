# Fight 2: the tutorial, against the striped angel

Owner: builder "fight02". Read in the C and in the disassembly, then compared with the running original (section 6). **[I]** = inferred, **[?]** = unknown.
Units: cm, radians, steps of 1/60 s, `dt` = 1 per step. R = the program's dice 0x27f610(n) and 0x48a048 (next). cmn[0x..] = byte offset in cmnparam.
Neighbours: rules.md 7 (the lessons), control.md 4 and 8.5 (the player's minds), minds.md (base of the computer's minds), hud.md 11 (centre texts), combat.md 2 to 6.

## 1. Set-up: btl/002/start.txt, map 2, from battle 108

| what | number | side | mind | position | turn | |
|---|---|---|---|---|---|---|
| Eva 01 | 101, anm 1 | friend | 7 | -2102, 2, -947 | -120 | words player, tutorial; HP 100; sync rate stopped |
| the angel | 201, anm 1 | enemy | 110 | 1955, 2, 727 | 60 | HP 60 |
| lamps, trees, cars | 314 (id 11, 13), 315 (15, 16, 19, 20), 305, 306, 310 (31), 309 (32), 308 (33), 307 (34) | none | | about the map | | as in fight 16. The angel does nothing with them: they are only in its way, or are thrown at it |

Windows Gauge, and Talk from 002/001 on. Bgm 16 vol 80, fog 80 100 100 from 0 to 25000, camrail n=101 comp=0.
Points: StripeRoute0, StripeRoute1 (6 each), StripeSuckPoint (7), BuildingPoint (7), ImpossibleMovePoint (3), ReturnPoint (3).
Events: 002/001 at once; 002/002, 003, 004 each on `<Tutorial>` (rules.md 7); 004 switches the sync rate on and only now registers `KillAllEnemy` (002/005: a talk of about 3 s, then `win Always`) and `lose DiePlayer`.
So nobody can win or lose before the last lesson. She can still die during the talk of 005. end.txt leads to adv 01/10 in both cases; cutscene 106 asks n[10].

## 2. Eva 01 in the tutorial: class 0x484d60, mind 7 (0x33a620, vtable 0x487550, pointer 0x48a12c)

The class is Eva 01's but for three functions: walk 0x310a90 writes the gait into the mind (+0x50, nobody reads it), attack 0x310ad0 the technique (+0x51; also that of an air attack), and vt+0xa8 0x310b10: while the mind sends her back she goes through everybody.

| field | what |
|---|---|
| +0x3c bits | what is allowed: 0 move, get up; 1 jump, grab; 2 punch, kick, air attack, throw, guard, special, step; 3 lock, cower, and the angel wakes. Wrestling always |
| +0x4c | the lesson, -1 at first. Each centre text that has been read adds one and its bit (0x344a80, 0x33a7b0) |
| +0x51 | the last technique, 9 none |
| +0x52, +0x53 | she is sent back, to which point |
| +0x54, +0x60 | ImpossibleMovePoint, ReturnPoint, three of each |

```
think 0x33a840:  bit 3 open: sent back = 0;  the normal think
                 else if sent back: 0x33ad30 and nothing else (no base think, no stance)
                 else if she is nearer than 200 (flat) to an ImpossibleMovePoint i (0x33aca0): sent back = 1, point i; no think in this step
                 else +0x50 = +0x51 = 9;  the normal think
0x33ad30:        turn (own speed, once) to ReturnPoint i, run(0);  flat distance <= 20: sent back = 0
onHitTaken 0x33abf0(hit):  the vibration;  attacker of type 4 and up with +0x30c (the feeler is out):
                 its +0x30d = +0x30e = 1, +0x318 = flat distance;  her mind off (+0x254 = 1);  hurt(1) (it counts if she guarded)
```

## 3. The angel's class, 201 (ctor 0x31d460, vtable 0x486550, type 6, size 0x320)

One character with three shapes: 0 itself (201), 1 a copy of Eva 01 (101), 2 a building with four arms (216). Table 0x450530 = {201, 101, 216}.

| field | what |
|---|---|
| +0x2c4 + 0x18 k | of shape k: player, hits, events, stats, whether it has events and hits, ready, number of the set |
| +0x30c | the feeler is out (0x31e7d0 sets it, and +0x310 = 0) |
| +0x30d | it has struck her |
| +0x30e, +0x310 | it sucks, and for how long |
| +0x314 | shape |
| +0x318 | how far it holds her away |

- create 0x31d8e0: the stats of shapes 1 and 2 use the same record as 201 (so one row of 60 points, weight, turn speed ...), but the attack tables of 101 and 216. Effect 442 is loaded.
- load 0x31dd90, 0x31ddf0, 0x31e050, isLoading 0x31dc90: model, ink, pnt, hat, clips and asd of all three.
- setUp 0x31e2a0: shapes 1 and 2 are set up, hidden, clip 1 endless.
- update 0x31e730: sucks: +0x310 += dt, above cmn[0x248] (50) it ends. Shape 1 and somebody holds it: wrestling 0x2deb10(me), shakenOff(holder), shakenOff(me): it can't be held. Then the base update.
- changeShape(k) 0x31e820: the old player drops its clips and its model is hidden; number, player, model, hits, events, stats of k; the new model takes place and turn; measured again (0x30b1d0, height and radius only grow); next state 1, slot 1 written directly, stance 0; clip 1 endless; noDamageFlag = (k != 0); shown.
- takeHit 0x31ea50: in shape 0, state 13, slot 60 or 61: hurtPart(0) (slot 47) first, so no other clip can follow. Then the base.
- getGrabbed 0x31eaf0: feeler in (+0x30c = 0). Never in shape 2 and never while its mind flees. In shape 1, or in state 3, only if the grabber is within 0.87266463 (50 degrees) of its view (0x323f90). Else the base 0x2de940.

| shape | technique | clip | reach | power | |
|---|---|---|---|---|---|
| 0 | 0 | 60 | 0 to 280 | 0 | the feeler; 100 frames |
| 0 | 1 | 61 | 0 to 280 | 0 | it sucks |
| 0 | 2 | 62 | 0 to 280 | 0, large | it lets go |
| 0 | 3, 4 | 63, 64 | 0 to 200 | 2, 2 | blows |
| 1 | 0, 1 | 60, 61 of 101 | as hers | | |
| 2 | 0, 1, 2, 3 | 60 to 63 of 216 | | | to the front, right, left, back |

## 4. Its mind 110 (ctor 0x322d50, vtable 0x486960, on the base of minds.md; getsUp = 1)

| field | what | start |
|---|---|---|
| +0x264, +0x268 | the two routes | |
| +0x26c, +0x270 | route it is on, or none; index in it | none, 0 |
| +0x274 | the shape it wants | |
| +0x278 | it has stepped back | 0 |
| +0x27c, +0x280 | steps to the next blow, steps to guard | |
| +0x284 | she has been thrown | |
| +0x288, +0x2a4 | StripeSuckPoint, BuildingPoint, 7 each | |
| +0x2c0, +0x2c1.. | which building, and which of the 7 it may use | all 1 |
| +0x2c8 | effect 442 | |
| +0x2cc | how often it has fled | 0 |

- start 0x3232d0: WAIT. toIdle is the base's IDLE.
- think 0x3234b0: base think. If it is in IDLE: no more waypoints, and in state 1 FIGHT; done. Else limit = {0.7, 0.3, -1}[fled] (0x4795f0): limit > 0, shape 0, hp / hpMax < limit: fled++, FLEE. The limits are the floats 3f333333 and 3e99999a and the division cuts off: 42 of 60 is not less than 0.7, 18 of 60 is less than 0.3 (measured).
- onHitTaken 0x323410: not while it guards (state 9). Another shape than 0: wants 0, CHANGE. Shape 0 and not in WAIT, attacker of type 4 and up: that one is the target, FIGHT. Always: feeler in.

```
WAIT       0x3235a0   no tutorial, or its bit 3 is open: ROAM
ROAM       0x3235f0   guard = 0.  Shape 2: stand.  Else choose a route: none yet: route R(2), index 0;  else the nearer of the two (0x323cd0),
                      index = its result.  index--
           0x3236e0   shape 0: the first i of 7 that it may use with a flat distance < 100 to StripeSuckPoint[i]:
                          all flags 1, flag i = 0, building = i, no target, no waypoints, DECIDE; done
                      shape 0 or 1, no waypoint: index++;  behind the last: route = none, ROAM, done;  else walk to that point, radius 20
                      all: who is present, no friend, alive, nearer than 300 (3D), within 2.0943951 (120 degrees) to either side of its view:
                          the nearest is the target, FIGHT
FIGHT      0x323970   no target or > 600: ROAM.   State 16: wait
                      shape 0:  R(5) = 0: DECIDE.  Else attack 3 + (R & 1), walks up, turns, delay 180, then FIGHT
                      shape 1:  stepped back: in state 1 that is over; done
                                guard > 0: guard -= dt, guard(); done
                                defend() 0x323ea0: done
                                next blow -= dt;  <= 0: 90, attack R & 1 (walks up, turns, delay 180);  else face the target
                      shape 2:  a = angle to the target: ahead (45 degrees to both sides) 0, its left 2, behind 3, right 1; neither walks nor turns, delay 180
ATTACK     0x323c60   the base's, then: target > 600: the state after it
defend     0x323ea0   she strikes (state 13), itself does not: R(3) = 1 and canGuard: guard() for 60;  0 and canStep: step back, long;  else nothing
                      canStep 0x323ff0:  no chain window, state not 9 or 10, she is within 1.3962634 of its view, near < d < near + far of her running clip
                      canGuard 0x324150: no chain window, not stepped back, within 1.2217305, the same distances
DECIDE     0x3242a0   tutorial without bit 3: ROAM.   Target: FEELER.   None: BUILDING, +0x310 = 0
FEELER     0x324340   stand
           0x324370   no target or > 600: stand, ROAM
                      0: farther than far of clip 60: follow to far; nearer than near: to near;  until there.  Face her, 1
                      1, 2: once it faces her attack(0); granted: the feeler is out, 3
                      3: it has struck her: SUCK.   Else at the end of the clip FIGHT
           0x324640   exit: feeler in;  target and not struck: her mind on again
SUCK       0x324680   while it sucks: turn to her with 0.5235988 a step;  +0x318 goes to far of clip 61 by 10 a step;  she wants to be there, on the line
                      between them;  attack(1);  her hurt(2)
                      0: attack(2): granted 1, refused: her hurt(2)
                      1: not thrown yet and she is in state 1: her push = the blow (0x2f5870), she is turned along it, hurt(3); granted: mind on, thrown.
                         State not 13: wants 1, CHANGE, struck = 0, next blow 90, stepped back = 0
BUILDING   0x324a30   turn to BuildingPoint[building]
           0x324a70   0: faces it: attack(0), 1.   1: clip over: attack(1), it sucks, 2.   2: while it sucks attack(1), then attack(2): 4, refused: 3
                      3: attack(2) until it is granted, 4.   4: clip over: wants 2, CHANGE.   From 1 on it is told again to face the building
CHANGE     0x324cd0   shape 0 and state 16: IDLE, but what an enter chooses is forgotten;  else changeShape(wanted), effect 442 at its place and turn, once;
                      wanted 0: hurt(2);   the stance may change, but not in shape 2
           0x324dd0   the clip of 442 is over: next blow = 0, IDLE
FLEE       0x324e70   stand, route as in ROAM
           0x324f40   no target: ROAM.  > 1600: no waypoints, ROAM.  No waypoint: index++; behind the last: route = none, FLEE; else run to that point, radius 50
```

0x323cd0(route): for each point i and the next one (the last goes on to the first) the place on the line between them that is nearest; before the start: point i, index i; else index i + 1. Distances in 3D. Gives the index of the nearest.

**What the player sees:** in its own shape it walks along the stripes. Beside certain houses it sucks one of them out and becomes a building; near her it strikes, or sucks at her and becomes a copy of Eva 01. In both shapes no blow costs it a point, but any blow makes it turn back. At 70 and at 30 percent it runs away once.

## 5. Props, scripts, sounds

- 305 to 310 are cars, 314 two bus stops, 315 four trees that fall over (body.md 1.3). All are ordinary objects: she can lift a car and throw it, and it costs the angel 6 points (measured). The angel does nothing with them. It walks along its route and is stopped by them as by everything else.
- The house at which it sucks is part of the map and stays there. Nothing in 0x324a70 or 0x31e820 touches it.
- SUCK has no exit (+0x1d4 of the mind is empty). A thing that she threw before the feeler struck her can hit the angel while it sucks. If that takes it below 70 or 30 percent it flees, and her mind stays off (+0x254) for good: nobody else switches it on, she can't pause, and the angel comes to a house far away and stays there. Ours gives it back to her, a difference on purpose. Seen with a car thrown 42 steps after the feeler began, from 130 cm.
- As a house it keeps the two blobs under the feet that it had in its own shape. The shadow (0x308410) counts the feet of the first model, and leaves the blob of a foot that the model of now doesn't have where it is.
- 201, 101 and 216 have their sounds in their own clips' event lists. Effects: 432 at blows, 442 at each change of shape.
- Who does nothing at all is never beaten: the angel finds a house within the first round, becomes one, and in this shape it neither walks (ROAM) nor strikes at somebody farther than 300. Who stands right beside the house and never guards loses 5 points about every 170 steps, that is all 100 in a minute.
- Lost and won both leave the event list for 002/end: adv 01/10 with n[10] = 2 or 1. No question whether to try again.

## 6. Compared with the running original

`$Q/work/fight02/led.mjs` (the led comparison of check5 with this fight's minds and fields): both programs step by step with the same dice, places and pad; compared are number, state, slot, next, then, technique, stance, HP, hold, mind off, effects, sync, camera, the angel's mind state, shape, +0x30d, +0x30e, +0x222, +0x318 and the tutorial's +0x4c, +0x51, +0x52.

All runs below were made with the final code (lists list7, list8 and the outputs `out/g*.txt`, `out/h*.txt` in that folder). "Equal" means every field named above, in every step.

| what | steps | result |
|---|---|---|
| 24 runs: random input, blows, guards, grabs, running, standing, going to a corner; seeds 2 to 9, 21 to 29, 41 to 47; the angel with 60, 44, 20 and 4 points, she with 100, 20 and 4 | 600 to 2500 | equal but for places: single steps of up to 1.5 cm where two press against each other or at a wall (fight19.md 8), the camera up to 2.4 cm |
| of these, run b1 | 2500 | the set-up put the angel behind a wall: it walks against it all the time in both, and stands 1.25 cm aside in ours |
| of these, run c6 | 1500 | from step 684 on a slide along a wall goes another way for 21 steps, up to 38 cm; the led places then agree again. Cause not found |
| the house (seed 5): struck by her, itself again, sucks at her, becomes Eva 01 | 1700 | equal |
| the house strikes to its four sides (techniques 60 to 63), four runs | 1700 | equal; she is up to 0.5 cm aside for 8 steps |
| sent back from an ImpossibleMovePoint again and again | 1500 | equal, 300 steps on the way back |
| a car lifted, carried, thrown past it and at it (60 to 54 points) | 500, 900 | equal, the car within 0.1 cm |
| the whole tutorial from the first line on with its texts, same pad | 9000 | the lessons end within 1 to 2 steps of each other: each script file is there one or two steps later in the original, `make Talk` 13 steps later (its window is loaded then). Because of that the angel wakes one step apart, and from then on the two fights are different ones |

All twelve states of the mind occur in these runs, and all three shapes.

Three faults were found this way: the limit of 0.3 above; the clips of the hidden shapes, which stood still; and the order in which shapes are tried against each other. 0x295aa0 takes one node of the other after the other (from 0x295d38 on), but within a pair of nodes the own shapes come first and each is tried with all of that node's (from 0x295c40 on). Eva 01, 201, 102 and 104 have two balls in one node, walls have one box in each. With the balls the wrong way round she stood up to 3 cm aside in 328 of 1500 steps (run a1), with the order of the program in 3.

The clips of the two hidden shapes run on all the time (clip 1, endless), and after a change the clip begins anew with the usual blend from where the shape's own player stood. So the first frames after a change show the pose of that player and not the bind pose.

Open: the wall slide in run c6. Not measured: the picture itself (the emulator draws none), so colours and the look of the cloud were only judged by eye.
