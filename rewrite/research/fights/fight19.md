# Fight 19: Eva 01 against the first Otsugouki (106)

Owner: builder "fight19". Read in the C and in the disassembly, then compared with the running original (section 8). **[I]** = inferred, **[?]** = unknown.
Units: cm, radians, steps of 1/60 s, `dt` = 0x489c60 = 1 per step, `sec` = 0x489c64 = 1/60 s. R = the program's dice 0x27f610 (`next()` 32 bits, `below(n)`), L = the shared numbers 0x48a07c. cmn[0x..] = byte offset in cmnparam.
Neighbours: minds.md 2 (states of a computer's mind) and 7 (the helper), combat.md 2 to 6, body.md 4 to 6, control.md 3, rules.md 5 and 8. The base class 0x4873b0 (section 4) and mind 119 (section 6) serve fight 20, too.

## 1. Set-up: btl/019/start.txt, map 10

| what | number | side | mind | position | turn | |
|---|---|---|---|---|---|---|
| Eva 01 | 101, anm 1, id 0 | friend, player | 1 | -8, 44, 31 | 350 | HP 100, `chrsynchrorate rate=120` |
| Otsugouki | 106, anm 1 | enemy | 117 | -227, 0, -930 | 0 | HP 140; ghosts slavenum 2, cap 7, add, zshift 10; `chrvis vis=0 skin=3` |
| Eva 00 | 104, anm 1 | friend | 119 | -113, 44, 245 | 0 | `chrnodamage on` |
| Eva 02 | 102, anm 1 | friend | 119 | 120, 44, 274 | 340 | `chrnodamage on` |

`camchr n=101 comp=0`, bgm 20 vol 80, windows Gauge and Talk, fog 10 10 20 from -500 to 4500. Pause help: 防御を忘れずに！ ("Don't forget to guard!").
- **Win:** `DieCharacter chr=106`. **Lose:** `DiePlayer`.
- end.txt, lost (n[10] == 2): bgm 0 in 120, wait 120, voice kwr2000002, wait 300, jingle 26, gameover continue=19. Won: fade, battle 510.
- It comes from battle 509 (btl/508 leads there; chapter 6, after adv/17/02).

## 2. Class of 106 (vtable 0x485200, second 0x485260, third 0x485278)

| field | what | start |
|---|---|---|
| +0x2c4 | its mask, the object 337, once it is off, else 0 | 0 |
| +0x2c8 | through: how long it still walks through 337 | |

```
load 0x311d60:      base; loads 337 set 1 beforehand (0x2f83e0)
destroy 0x311ca0:   337, if there is one, goes, too (+0xb3 = 1)
takeHit 0x311db0:   r = base (0x2de2d0); if +0x2c4 == 0 and hp / hpMax <= cmn[0x1b8] (0.3): loseIt(); return r
                    // the size of the blow, or whether it was guarded, doesn't count: a guarded blow that takes the last point does it
loseIt 0x311e90:    337 is made (set 1), put at node 100 of 106; its +0x210 (stands on persons) = 0
                    push 200 N s along its (106's) own +z, that is backwards, at the point 11 cm below that node (vt 0x100, body push with a turn)
                    node 100 of 106 is hidden (0x2a4e70(100): flag 4 off); through = 50
touches 0x311e40:   (vt "does it pass through") other is 337: through >= 0 ? (through -= dt; true) : false; everybody else: false
ghosts 0x3121c0:    its own ghost object (0x4851e0). Its update 0x3120b0: base 0x2924e0; if skin 3 of 106 itself is hidden, it is hidden in all copies.
```
- 337 is the mask of its face (node 100): without it a skull shows, also in the scene after the fight, btl/510. 8 kg, bounce 0.9, caught 1 (it can be lifted and thrown like any thing), damageRule 1. The Otsugouki walks through it for 50 steps.
- Nothing else depends on the 30 percent in the class. The mind has its own test (section 5, CHOOSE).

## 3. Techniques of 106 used here

0 and 1 = slots 60 and 61, 2 = 62, 3 = 63 (attacks.json, 106). MOVE and STRIKE ask `far` of the record of a technique (vt 0x2c).

## 4. Base class of 117 and 121 (vtable 0x4873b0)

| function | what |
|---|---|
| think 0x334910 | base think 0x31f450; if owner.state == 15 (gets up): gotUp +0xd8 = 1 |
| 0x334950 wallBehindTarget(length, most) | d = distance to the target; d > most: false; way = target - me, flat, 1 long; `wallAhead(target.position, way, min(length, d))` 0x301e40. Called with 300, 1000 by mind 117 (corrected: by 121 with 300, 1500, 0x3372d0) |
| 0x334a50 isBlocked(direction, length) | direction 0: d < length (the target itself is in the way). Else wallAhead(me, way, length) with way by direction: 1 left (z, y, -x), 2 right (-z, y, x), 3 back -way; (x, y, z) = unit way to the target in 3D |

`getsUp` (+0xc0) = 1 in both.

## 5. Mind 117 (constructor 0x334d30, vtable 0x487320, second 0x48734c)

| field | what |
|---|---|
| +0xc1 | chains: base mind, "goes on with a combination" |
| +0xc4 | stage of the state |
| +0xcc | technique |
| +0xd0 | delay |
| +0xd8 | gotUp (section 4) |
| +0x1b8 | timer, seconds |
| +0x1bc | way, 1 to 6, 0 none |
| +0x1c0 | blow, 1 to 3, 0 none |
| +0x1c4 | blowsLeft of a combination |
| +0x1c8 | strikeStage |
| +0x1cc | second: the second of the two blows of `blow` 3 is on |
| +0x1cd | walks: it strolls to the target |
| +0x1ce | combos (only written) |
| +0x1cf | stepped |
| +0x1d0 | checks: the distance counts |
| +0x1d1 | justGotUp |
| +0x1d2 | direction of a step |

States, each `{ enter, update, exit }` from the table at 0x450c50: SEARCH +0xdc (0x3356e0, 0x335710, 0x335850), CHOOSE +0x108 (0x335880, 0x335890, none), MOVE +0x134 (0x335bc0, 0x335c10, 0x336020), STRIKE +0x160 (0x336050, 0x336090, 0x336440), LEAP +0x18c (0x336470, 0x3364a0, 0x336660). All but SEARCH begin with: no target or it is dying: target = 0, SEARCH.

```
start 0x335340: base start; SEARCH            toIdle 0x336dd0: CHOOSE
onHitGiven 0x3353c0: blowsLeft -= 1; if blowsLeft < 1 { setState(MOVE); combos = 0; chains = 0 }     // all three inside the if
onHitTaken 0x335380: if walks: setState(LEAP); walks = 0

SEARCH   enter: stand; timer = 0.   exit: stand
 0x335710: no target: the first living fighter of type 5, in the order of creation (no test for sides); none: return
           !wallBehindTarget(300, 1000): CHOOSE, return
           walking (+0x60 queue not empty): timer -= sec; timer > 0: return; clear()
           wander()
 wander 0x335410: target dying: return. v = unit way to the target turned by (R.below(180) - 80) degrees: x' = x c + z s, z' = z c - x s
           length = (R.next() + 0.5) * 2^-32 * 500; wallAhead(me, v, length): return (again in the next step)
           addPoint(me + v * length, radius 100, run); timer = 2.5 + R.next() * 2^-32

CHOOSE   enter: way = blow = 0
 0x335890: wallBehindTarget(300, 1000): SEARCH, return
           owner not free: faceTarget (sic)
           r = L * 2^-32; f = hp / hpMax
           gotUp:    way = 2, gotUp = 0, justGotUp = 1        (r is drawn all the same)
           f > 0.3:  r < .3 way 1; < .5 way 2; < .8 blow 1; else blow 2
           else:     r < .2 way 3; < .3 way 4; < .4 way 5; < .5 way 6; < .7 blow 1; < .8 blow 2; else blow 3
           way >= 1: MOVE; else blow >= 1: STRIKE, blowsLeft = 0, strikeStage = 0

MOVE     enter: stand; direction = 0; stepped = 0; timer = 0; justGotUp: stage = 2 (steps forward at once), justGotUp = 0.   exit: walks = 0; stand
 0x335c10: gotUp: CHOOSE, return
   stage 0: owner free: faceTarget, stage 1
   stage 1: turned to it:
      way 1: ahead free (300): walks, timer = 1 s; else back free: direction 3; else STRIKE with blow 1
      way 2: back free: 3; else ahead free: walks, 1 s; else STRIKE blow 2
      way 3: ahead free: 0; else back: 3; else blow 1        way 4: back: 3; else ahead: 0; else blow 2
      way 5: right free: 2; else left: 1; else blow 3        way 6: left: 1; else right: 2; else blow 3
      stage 2
   stage 2: walks: walk(direction) (a slow walk), timer -= sec; timer < 0 or d <= far of technique 0: CHOOSE
            else !stepped: step(direction), stepped = 1; else owner.state != 5: CHOOSE

STRIKE   enter: stand; second = 0; checks = 1; delay = 180.   exit: stand
 0x336090: gotUp: CHOOSE, return.  owner free and wallBehindTarget(300, 1000): SEARCH, return
   stages 0, 2, 5: owner free: faceTarget, next stage
   stage 1 (turned): d < 300: blowsLeft = 3, checks = 0, chains = 1, technique = blow == 1 ? 0 : 3
                     else blow 1: technique 1; blow 2: 2; blow 3: 2 and checks = 0;   stage 2
   stage 3, 4 (turned): checks and d > far of the technique: step(0), stage 2; else stage 5
   stage 6 (turned): target.state 14 or 15 (lies, gets up): waits as long as delay > 0 (delay -= dt); attack(technique): stage 7
   stage 7: owner.state != 13: blow == 3 and !second: attack(1), second = 1; else CHOOSE, stage 8

LEAP     enter, exit: stand
 0x3364a0: stage 0: owner free: leap(way (dx, flat distance, dz), 2.5 times the strength) 0x300240: over the head of the target; stage 1
           stage 1: owner free: faceTarget, stage 2.   stage 2 (turned): CHOOSE, stage 3
```
So it leaps only when it is hit in the second in which it walks up to him, and it never blocks.

## 6. Mind 119 (constructor 0x336690, vtable 0x487280, second 0x4872ac), on the helper 0x320dc0

Own functions: start 0x3366e0, findTarget 0x336730, toIdle 0x336950, near enter 0x336800, near update 0x336830. Everything else is the helper's (minds.md 7): think 0x321350, onHitTaken 0x3218a0, roam 0x3215f0, act 0x321720, near exit 0x321b40. `getsUp` = 1.

```
start 0x3366e0:       helper start; target = 0; findTarget()
findTarget 0x336730:  target there: 1. Else the first fighter that is not dying, not the player (world +0xa8) and no friend, however far away
toIdle 0x336950:      ROAM
near enter 0x336800:  stand
near update 0x336830: d = distance to the target; d > nearDistance (600): toIdle
                      stage 1 (it dodges): dodge fails: stage 0
                      else dodge works: stage 1
                      else timer > 0: timer -= dt, <= 0: clear();  else goAway()
dodge 0x336970:       target.state == 13 and near < d < near + far of its running clip and |angle from the target| < 60 degrees, else 0
                      L & 1: guard, else step(L & 3: 0 -> 0, 1 -> 2, 2 -> 1, 3 -> 3, short)
goAway 0x336ba0:      owner free: faceTarget; one R for nothing; addPoint(me + flat unit(me - target) * 500, radius 200, run); timer = period
```

Lines (index of the program's strings, 0x450df0; kind 3 = voice and text, through 0x2f36f0):

| when | who | voice, text |
|---|---|---|
| third blow of the player at 102 within 300 steps after each other | Asuka (4) | L even: 143 ask2002000, 149 ちょっとシンジ！; odd: 142 ask2001062, 148 シンジ・・・ |
| the same at 104 | Rei (3) | L even: 141 rei1000002, 147 遊んでいる場合じゃないわ; odd: 140 rei2001033, 146 やめて |
| 101 is thrown through the air (state 16, air 2): each helper asks R.below(3) == 1, then L & 1 | even: Asuka, odd: Rei | 145 ask0170004, 151 シンジ！; 144 rei2000008, 150 碇くん！ |

Both helpers may speak in the same step; the second is refused then (measured, seeds 24 and 25 of the harness).

## 7. What the player meets [measured with the rewrite, seeds 1 to 6]

Who only gets up again is beaten after 55 to 116 s. Who guards while it strikes and kicks in between wins about every second fight in 80 to 100 s. Blows cost 2 to 11 points.

## 8. Compared with the original

Same random numbers and same input in both programs; the emitters' own L draw is left out on both sides (their numbers come at another moment in the rewrite). Each step was compared from the original's own places (so rounding doesn't add up).
- 27 runs of 1300 to 5000 steps (with other seeds, with random input, with a player who strikes, guards, grabs, who hits the helpers), 2 whole fights, one won in step 4645, one lost in step 3792: state, slot, technique, HP, L and R equal in every step; places up to 1.5 cm off for single steps (one push of two who touch), 337 up to 7 cm and 0.12 rad after it has bounced.
- LEAP: `onHitTaken` was called in both programs while it walked up (3 times in 1500 steps, seed 61): all equal.
- 0x301e40 against `Place.wallAhead`: 3000 random rays in map 10, all equal.
- situations of work/checkcore for scene 19 with dying (dieHeld, dieRidden, dieHolding, dieTwo, dieEachOther, dieGetUp): all equal now; before, 337 was missing in dieHeld.
- The first difference of fights in contact: in the original the place of somebody who stands and is touched creeps by one bit of a single float per step towards 0, until the shapes meet again and he is pushed 1.5 cm. The rewrite counts exactly and does it in other steps.
- Found and put right in the core: a combination without its button was cut off one step late at a sync rate of exactly 1 (body.md 6, chain window).
- In the page: won with keys in 113 s, lost by its blows (Eva 01 with 9 points), asked again, begun anew; the mask comes off and shows the skull, the ghosts have the same meshes hidden.
