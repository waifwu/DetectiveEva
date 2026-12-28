# Fight 16: Doctor Katsuragi

Owner: builder "fight16". Read in the C and in the disassembly, then compared with the running original (section 7). **[I]** = inferred, **[?]** = unknown.
Units: cm, radians, steps of 1/60 s, `dt` = 1 per step. R = the program's dice (Mersenne twister, object 0x48a048), L = the shared numbers 0x48a07c, unsigned 32 bit.
Neighbours: minds.md (base of the computer's minds, helper), combat.md 2 to 6, body.md 1.3, 4, 5, control.md 4, rules.md 5 and 8, fight-camera.md.

## 1. Set-up: btl/016/start.txt, map 2

| what | number | side | mind | position | |
|---|---|---|---|---|---|
| Eva 01 | 101, anm 1 | friend | 1 | -2050, 0, -1050 | words player, katsuragi (clips 529 to 532, hold distance 200) |
| Eva 00 | 104, anm 1 | friend | 118 | -2200, 0, -950 | `chrnodamage on` |
| Eva 02 | 102, anm 1 | friend | 118 | -2050, 0, -850 | `chrnodamage on` |
| Katsuragi | 218, anm 1 | enemy | 116 | -1470, 0, -2570 | HP 90, ghosts: slavenum 2, cap 10, trans not, zshift 10, two colours, scale 1 and 0.9 |
| bus stops, trees, cars | 314 (id 11, 13), 315 (15, 16, 19, 20), 305, 306, 310 (31), 309 (32), 308 (33), 307 (34) | none | | about the map | |

Bgm 15 vol 80, windows Gauge and Talk, no pause help, fog 80 100 100 from 0 to 25000. Camera: `camchr n=101 comp=0` while the characters are made, then `camrail n=101 comp=0`.
- **Win:** `KillAllEnemy`. end.txt: fade, adv 16/05.
- **Lose:** `DiePlayer`. end.txt with n[10] == 2: bgm 0 in 120, wait 120, voice snj02001069, wait 180, jingle 26, gameover continue=16.

## 2. His class (ctor 0x312e20, vtable 0x485440, type 6)

As the plain angel 0x483090, but for:

| slot | function | what |
|---|---|---|
| load | 0x312f90 | asks for the files of effect 440 and 441, set 1, too (0x2f83e0) |
| update | 0x312f40 | base; if effect (+0x2c4) is about to be removed (+0xb3): effect = 0, open (+0x2c8) = 0 |
| onEvent | 0x312ff0 | event 16 (makes an effect): base, then if the one made last (0x48a124) is 440: effect = it. Event 1 (value): open = value == 1.0, then base |
| leaveState | 0x3130a0 | base; if open: the clips of the effect are dropped (0x287fe0), clip 2 starts (speed 1, loops 0, blend 0), open = 0 |

So 440 fades when he is stopped in the first 50 frames of clip 62. Afterwards it goes on alone.

## 3. His clips and blows

| clip | technique | near, far, power, force | what its events do |
|---|---|---|---|
| 60 | 0 | 0, 150, 1, 1200 up 30 degrees, small | cannot be hit in 10 to 43, strikes in 43 to 61 |
| 61 | 1 | 0, 150, 2, 1600, medium | cannot be hit in 10 to 35, strikes in 30 to 56 |
| 62 | 2 | 0, 500, 2, 300, medium | frame 0: 440 at node 900, value 1; frame 50: value 0 |
| 63 | 3 | 0, 500, 15, 4800, medium | 0 to 194: feels no blow (event 23), ghosts; frame 0: 441 at node 900 |
| 100 | 0 of the grabs | 0, 210, 0 | takes hold in 44 to 55 |
| 116 (slot; technique 201) | | power 5, force 0, not to be avoided | the one in his hands is lifted; event 22 (-1) at 99, lets go at 100 |

- 440, clip 1 (once): strikes in 50 to 100, particle 32 from 10 to 105. From frame 50 on its clip carries it along, about 19 cm a step. Clip 2: particle 32 for 25 more frames, strikes no more.
- 441, clip 1 (once): particles 41, 27, 28, 24, strikes in 172 to 195.
- Neither has a motion record of its own: they strike with his at the moment they were made (combat.md 2.4).
- 105, 106 and 115 of set 1 exist, his mind never asks for them.

## 4. His mind 116 (ctor 0x331f10, vtable 0x4871f0, on the base; getsUp = 1)

Fields: +0x1b4 timer (0), +0x1b8 blow, +0x1ba walk, +0x1c0 backwards. Table of states at +0x5c + 0x2c n.
Own slots: start 0x332290 = base start, then SEARCH. toIdle 0x332d40 = CHOOSE. Wrestling, enter 0x332d60 and update 0x332d70.

| state | at | enter | update | exit |
|---|---|---|---|---|
| SEARCH | +0xd8 | | 0x3322d0 | |
| CHOOSE | +0x104 | 0x3323b0 | 0x3323c0 | |
| WALK | +0x130 | 0x3326c0 | 0x332700 | 0x3328f0 |
| STRIKE | +0x15c | 0x332920 | 0x332950 | |
| GRAB | +0x188 | 0x332ae0 | 0x332af0 | |

```
d = distance along the ground, T = the target's place, unit3D(v) = v / |v|
blocked()  0x332fc0: no target, or wallAhead(me, unit3D(T - me), d)      (0x301e40)
free(dir)  0x332e90: dir 0: d > 150.  dir 3: wallAhead(me, unit3D(T - me), 150)
           (a slip twice over: for "backwards" it looks towards the target, and a wall means yes)

SEARCH   no target: the player, if he lives
         target: wander(); 0 < d < 1000 and !blocked(): forget the way; isFree: faceTarget; CHOOSE

wander   0x333080
         timer -= dt; timer <= 0: forget the way, timer = 0.   Still on a way: return
         w = unit3D(T - me), a = (L % 80 - 40) degrees
         w = (w.x, w.y cos a - w.z sin a, w.y sin a + w.z cos a)     (about x instead of y: a slip)
         r = L % 200
         a wall of the place along w, and the SQUARE of the way to its near or far point < r: return     (a slip)
         timer = 30, run to me + w r (radius 100)

CHOOSE   enter: walk = blow = 0
         no target: SEARCH.  NOT isFree: faceTarget.  d > 1000 or blocked(): SEARCH
         p = L * 2^-32
         hp / hpMax > 0.3: p < 0.3 walk 1, < 0.5 walk 2, < 0.8 blow 1, else blow 2
         else:             p < 0.2 walk 1, < 0.3 walk 2, < 0.5 blow 1, < 0.7 blow 2, else blow 3
         walk: timer = 1.0 (seconds), WALK.  blow: STRIKE

WALK     enter: stands, backwards = 0, stage 0
         stage 0: walk 1: !free(0): backwards = 1, and if free(3): blow = 1, STRIKE, return
                  walk 2: free(3): backwards = 1; else if !free(0): blow = 2, STRIKE, return
         then: isFree: faceTarget; walk(backwards ? 3 : 0); timer -= 1/60
               timer < 0, or !backwards and d < 150: CHOOSE

STRIKE   enter: stands.  no target: SEARCH.  blocked(): CHOOSE
         blow 1: d > 150 ? technique 2 : 0.   2: d > 150 ? GRAB : technique 1.   3: d > 150 ? technique 3 : GRAB
         startAttack(then CHOOSE, technique, no running up, faces, waits 180 steps for one who lies)

GRAB     no target: SEARCH.  blocked(): CHOOSE
         stage 0: runs up to `far` (210) of the grab's record;  0 and 1: still on his way or !isFree: return; faceTarget
         stage 2: faces him: owner.grab(2).  stage 3: CHOOSE

WRESTLE  he holds nobody: as the base (0x31fb30).  no target: SEARCH
         stage 0: hold(): 1.  stage 1: 20 steps, then rideAttack(2, 1): 2, refused: CHOOSE.  stage 2: no longer in state 11: CHOOSE
```

In practice: he mostly comes nearer, walks backwards only from less than 150 cm or with a wall near, and strikes with 62 from afar. Below 30 % (27 points) every third blow is 63 for 15 points, and nothing stops it.

## 5. The helpers' mind 118 (ctor 0x333420, vtable 0x487130, on the helper; getsUp = 1; +0x130 = 300)

start 0x3336a0: base start 0x31eee0 (not the helper's), then FOLLOW, no target yet. toIdle 0x333ad0 = FOLLOW. onHitGiven 0x3344c0 = REST, whatever became of the blow. think 0x321350 and onHitTaken 0x3218a0 are the helper's.

```
findEnemy: the oldest fighter that is not the player, no friend of mine, and alive (0x2fc000). It is kept until it is gone

FOLLOW (+0x150) 0x333710  no player, or nobody found: return.  d < 300: FIGHT
        timer > 0: timer -= dt, <= 0: forget the way
        no way and isFree: faces the player; further than 500 from him: runs after him to 300; further than 300: walks; timer = 300
FIGHT  (+0x17c) 0x333940  no target or d > 400: FOLLOW
        stage 1: !avoid(): stage 0.  stage 0: avoid(): stage 1; else timer as above; no way: L & 1 ? strike() : runBehind()
strike    0x334090  R * 2^-32 < 0.5 ? technique 0 : 1, runs up and faces
avoid     0x334160  the target attacks (state 13), near < d < near + far of its motion, and I am less than 60 degrees beside its front:
                    L & 1: guard().  else step(L & 3: 0 -> 0, 1 -> 2, 2 -> 1, 3 -> 3)
runBehind 0x334390  NOT isFree: faceTarget.  runs to player + unit3D(player - target) * 300 (radius 200), timer = 300
REST   (+0x1a8) 0x333b20  no target: findEnemy, nobody: FOLLOW
        faces the target, step(3) back; when that is over 180 steps:
        no way: x = L * 2^-32 - 0.5, z likewise, made 1 long; walks L % 200 that way (radius 50)
        not moved by more than 3 cm in x, y or z for 20 steps: another way.  Over: FOLLOW
```

## 6. What it means for the player

Katsuragi has 90 points. 101 alone wins with blows; the helpers strike with him, their blows count. The player loses 1 point by 60, 2 by 61 and 62, 5 by the grab, 15 by 63.

## 7. Measured

Tools: p5/work/fight16 (`both.mjs`, `follow.sh`, `sum.sh`): both programs, the same set-up, the same L before each think of a mind.
- Free: 900 steps with seed 1, state, slot, technique and points of all four fighters the same in every step, a grab, the lift (player 100 to 95 at step 342) and 440 among them. Later two bodies in contact turn hair's breadths (0.0005 cm) into another way, in both directions.
- Led (after each step the rewrite's bodies are put where the original's are): 23 runs, 38700 steps, random input, his points above and below 30 %, both deaths, his grab, the player's grab, 440 stopped early, 441 sixteen times: **no difference in state, slot, technique or points.**
  In four of them (12000 steps) also compared: frame and speed of the clips, sync rate and its goal, next state, who is held, the number of effects, the camera's place, target, angle and lock: the same, but for the single steps below.
- Orders without minds: 62 from 300, 400, 460, 500 cm hits after 73, 78, 81, 83 steps, 63 after 181 (the player flies 988 cm along z); 62 stopped after 30 steps: 440 is gone after 84, stopped after 62: it hits all the same.
- What is left in the led runs: about 450 times (of 4 x 38700) a body stands aside by 0.2 to 12 cm for a step. The four that were followed (three walls, one body) were all the same: after a collision a body stands exactly at the edge of a wall or of another body, and there 0.0001 to 0.002 cm decide. The rewrite is put on the original's edge, not on its own, finds that it touches, and moves aside. In a free run it stands on its own edge, so this does not happen there.
