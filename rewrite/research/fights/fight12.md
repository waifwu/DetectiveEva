# Fight 12: Eva 02 in the hands of the angel

Owner: builder "fight12". Read in the C and in the disassembly, then compared with the running original (section 7). **[I]** = inferred, **[?]** = unknown.
Units: cm, radians, steps of 1/60 s, `dt` = 1 per step. R = the program's dice 0x27f610, L = the shared numbers 0x48a07c. cmn[0x..] = byte offset in cmnparam.
Neighbours: minds.md 4 (base of the computer's minds), combat.md 2 to 6, body.md 1.3, 4 and 5, control.md 4 (the player's buttons), rules.md 5 and 8, fight-camera.md 3 (rails of map 6).

## 0. What happens

Eva 01 (101) must stop Eva 02 (105) without breaking it. Blows wear it down: with every 15 points it staggers. Only then, for 5 s, can it be grabbed, and while it is held square and cross strike the sword in its hand, which is the angel (script: "剣型の死徒を破壊する"). Each catch gives one stroke; after three it loses the sword (clip 45) and is free. If its 350 points are gone before that it is broken, and the fight is lost.

## 1. Set-up: btl/012/start.txt, map 6

| what | number | side | mind | position | turn | |
|---|---|---|---|---|---|---|
| Eva 01 | 101, anm 1, id 0 | friend | 10 | 350, 0, 0 | 0 | words player, sword; HP 100 |
| Eva 02 | 105, anm 1, id 1 | enemy | 114 | 14, 0, -519 | 0 | HP 350, damageRule 0, caught 2, holdDistance 130; ghosts (slavenum 2, cap 5, add, zshift 30), trail id 0 of its sword (tags 199, 198, 30 points, trans sub, color 1 0.1 0.1 0.3) |
| Eva 00 | 104, anm 2, id 1 | friend | none (200) | 71, 0, 139 | 0 | sits there, out of the fight (script: 死体); she can be hit and pushed |
| Eva 03 | 103, anm 2, id 1 | friend | none (200) | -180, 0, -1400 | 270 | word weightmax |
| 336 | anm 1, id 1 | none | | -190, 0, -1400 | 270 | what 103 hangs on; the hall moves it to -184, -1393.6 at once (the original too, measured), 323 likewise to -54.1, -897.2 |
| 320 to 325 | anm 1 | none | | about the hall | | the dead of the fight before; only 325, a head (8 kg), can be taken |

`camrail n=101 comp=0`, bgm 15 vol 80, windows Gauge and Talk. Pause help: 弐号機が体勢を崩しよろめいたときが / 死徒に攻撃できる唯一のチャンス！ / つかんだら□ボタンか×ボタンで攻撃！
- **Win:** `DieEva02WithSword type=0`: 105 lies (death over) and catchesLeft < 1.
- **Lose:** `DiePlayer` or `DieEva02WithSword type=1`: 105 lies and hp < 1.
- end.txt, lost (n[10] == 2): bgm 0 in 120, wait 120, voice snj02001059, wait 210, jingle 26, gameover continue=12. Won: fade, battle 409.

## 2. Eva 02's class (0x3110c0, vtable 0x484fa0)

| field | what | start |
|---|---|---|
| +0x2c4 | grabbable: it staggers | 0 |
| +0x2c8 | damageSum | 0 |
| +0x2cc | catchesLeft | cmn[0x174] = 3 (0x311200) |
| +0x2d0 | guardedStop: its last blow was guarded | 0 |
| +0x2d1 | goesOn: its combination may go on | 0 |
| +0x2d2 | heals | 0 |
| +0x2d3 | staggerNext | 0 |
| +0x2d4 | struckHeld | 0 |
| +0x2d8 | quiet, steps without a loss | 0 |

```
load 0x311200:    base; effects 430, 432, 434, 435 are loaded; limit (data 0x489ca4) = cmn[0x178] = 15
update 0x3118b0:  if !grabbable:
                    quiet += dt
                    if quiet > 300 and !heals: heals = 1
                    else if heals and quiet > 360: damageSum = max(damageSum - 1, 0); hp + 1; quiet = 300
                  base update                              // it goes on healing while it dies, see 5
loseHp 0x311410:  dead or no points to lose: return
                  quiet = 0; heals = 0
                  not held: base (hp - points, die at 0)
                            if !superArmour and !grabbable: damageSum += points
                            if damageSum >= 15 and !staggerNext: staggerNext = 1; damageSum = 0
                  held:     damageSum = 0
                            holder's rideAction 2 (thrown down): hp - points, die at 0
                            else: catchesLeft -= points; struckHeld = 1
                                  catchesLeft < 1: die (vt 0x118 = 0x311710)
                                  else line 54 (kind 4); technique 201: state 16 slot 48, 202: slot 49, then idle
takeHit 0x3112b0: r = base takeHit; dead: return
                  held: damageSum = 0
                  !grabbable, staggerNext, r == 1: written directly, whatever it does: stance 3, state 16 slot 47, then state 1 slot 4;
                       grabbable = 1; staggerNext = 0; mind +0x140 = 300; the voice of the scripts ends (0x2b1450 on sound+0x140, not those of the fighters);
                       voice 57 (kind 2: nothing if it still cries), line 55 (kind 4)
                  grabbable and !superArmour: damageSum = 0; grabbable = 0     // so one blow too many closes it
getGrabbed 0x3116c0: only grabbable and !superArmour, then base (not in state 16, so only once clip 47 is over)
letGo 0x311700:   grabbable = 0, base
```

- The stroke at the sword costs 1 point (records 510, 511), so three catches are needed. loseHp runs before the reel, so the state is 16 already when the reel asks for size 4: that is refused, slot 48 or 49 plays, and the change to 16 breaks the hold (0x2df6a0). Hence one stroke for each catch. Throwing it down (triangle, record 115: 8 points and 2 for each level of the sync rate) costs HP only.
- Stance 3 lasts one step: the mind sets it back by HP in the next one, but slot 4 is not one of the idle slots 1 to 3 and stays as the clip that follows.
- ownMark 0x311a20: superArmour 432; else staggerNext 434; else struckHeld 435 (and cleared); else 432, which the points may turn into 433 or 434. The mark is made before takeHit goes on, so the blow that makes it stagger has 434.

What is seen (events of its clips, measured in the rewrite): the after-images are made only in clip 47, so they show the moment to grab. The trail of the sword is on in clips 60 and 61; mode sub ignores the colour, so it is a dark veil of 30% (look.md 12).

Its combinations: clip 60 has 4 blows (2, 1, 1, 3 points), 61 has 3 (2, 2, 3; the last throws her down).
```
attack 0x3118a0:   goesOn = 0, base
onHitGiven 0x311600: base; victim's hp < 1: mind.target = 0
                   r == 3 (guarded): guardedStop = 1;  victim is 101: goesOn = 1
                   if !goesOn or guardedStop: R.below(2) != 0: goesOn = 1, guardedStop = 0
event 7 0x311720:  if chainWindow <= 0 and !guardedStop and goesOn and need <= 0.4:
                      w = 0.4 * (100 * cmn[0x70]) = 8;  wait = idle < 0 ? w : idle - eventFrame;  window = min(w, wait)
                   else wait = window = 0 (cut off)
                   goesOn = guardedStop = 0
events 4, 16 to 19: nothing while state 17 and catchesLeft >= 1            // a broken one keeps its sword and its parts
```
The mind lets every open window run on at once (chains, minds.md 4), so an attack that hits is played to its end.

## 3. Eva 02's mind, 114 (0x32a4b0, vtable 0x486e20)

Built on the duel (0x31fc70) but the duel never runs: start 0x32a6a0 and toIdle 0x32afb0 choose the state FIGHT (+0x114). It gets up by itself, and its combinations go on.

| field | what |
|---|---|
| +0x140 | openTimer, 300 from the stagger on |
| +0x144 | cooldown |
| +0x148, +0x14c | downTimer, targetWasDown |
| +0x150 | pause of the combinations, never used: nobody clears +0xc1 of this mind (all writers looked at) |
| +0x154 | wrestle timer |

```
FIGHT 0x32a730:
  !target: target = first other fighter with number 101; none: return
  own state 14 or 5: return
  own state != 13 and cooldown > 0: cooldown -= dt
  target.state 14 or 15 and !targetWasDown: targetWasDown = 1; downTimer = 180
  if targetWasDown: downTimer > 0 ? downTimer -= dt : targetWasDown = 0
  d = flat distance
  if !grabbable and own state != 13:
     d > 450:        follow, radius 450, running
     300 < d <= 450: follow, radius 300, walking
     250 < d < 300:  faceTarget(0); if L % 5 == 1: follow, radius 175, walking
     own state 1 and 50 < d < 250:
        no waypoints; a = angleTo(target)
        if |a| < 45 deg and cooldown <= 0 and !targetWasDown:
           if chainWindow <= 0: stopFacing; ok = attack(L % 3 == 1 ? 0 : 1);
                                cry 59 + L % 3 (table 0x4796d8: 0, 1, 2); if ok: cooldown = 60
        else faceTarget(0)
  else if grabbable and own state 1: openTimer -= dt; openTimer <= 0: grabbable = 0; cry 58
  if !grabbable and target.state 13 and d < 200: stopFacing; no waypoints; evade
evade 0x32ad30: a = angleTo(target)
  |a| < 20 deg: long step back;  20 to 90 deg: L & 3 == 1 ? forward : away from her side;  else nothing
cry 0x311970: voice, kind 2, only if 0x2f3910(3, 0) says that nobody speaks
WRESTLE: enter 0x32af10 timer = 0; update 0x32af20: nobody held or holding: toIdle;
         timer += dt; from 180 on: rideAttack(1, 0) in every step          // slot 115, 5 points, she lets go
```
At exactly 250 and 300 cm it does nothing.

## 4. The player's mind, 10 (0x33bbd0, vtable 0x487770)

As the common one, but:
- think 0x33bcd0: after 600 steps (data 0x479a48) line 56 once, kind 4. The clock runs from `<battlebegin>` on.
- While she wrestles: square 0x33bd60 rideAttack(1, 1): slot 116 = file 510, technique 201. Cross 0x33bd70 rideAttack(1, 2): slot 117 = file 511, technique 202. Triangle 0x33bd80 rideAttack(2, 0): slot 115, technique 200, throws it down.

Her class with the word sword (0x3108c0, vtable 0x484c40) differs from the plain Eva 01 only in the map of the clips (0x3109e0): 100, 102, 105 to 108 play 523 to 528, 116 and 117 play 510 and 511.

## 5. The end

- Freed: clip 45 (130 steps); 140 steps from the stroke to the end of the fight, square or cross.
- Broken by blows: the same. Broken by a throw: it lies already, 68 steps.
- A slip of the original: a dead 105 heals on, one point 360 steps after the last blow. The condition asks for hp < 1 when the death is over, and that is always earlier.

## 6. 103 with the word weightmax (0x311a90, vtable 0x4850c0)

create 0x311bb0: base; record's weight -1, mass 1, body fixed, +0x211 = +0x212 = 1 (bumps into nobody and no wall). touchesCharacter 0x311c60: 1 only for 336. touchesWall 0x311c70: 1. The last two matter only after `<chrcol move=on>`, which no script sends to it.

## 7. Compared with the original

`p5/work/fight12/`: `sh duet.sh MODULE NAME ...` starts both programs at the same places with the same dice, plays the same input and compares each step (scenes.mjs, holds.mjs, ends.mjs, soak.mjs). The emulator leaves out all drawing and with it the L numbers of the particles, so mine.mjs takes them out of the rewrite's row as well.
- State, slot, clip time, next and following state, technique, hp, holder, catchesLeft, sync rate, places, turns, camera, L, marks and everything that is said are the same in every step (places within 0.5) for: left alone (900 steps), near her, guarding, catching and holding until it strikes, square, cross, triangle, letting go, freed, broken by blows and by a throw, Eva 01 beaten.
- With random input over 1500 steps (6 runs) and with two who stand exactly in touch, single contacts come out one step of 1.25 cm apart (rounding at the edge of a shape). States stay the same until such a difference decides a blow or a threshold: in soak5 the two are 250.0004 cm apart in the original and 249.9688 here at step 241, so only there the mind takes one more number of L.
