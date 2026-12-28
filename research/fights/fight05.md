# Fights 5 and 6: the angel that listens (214)

Read in the C and in the disassembly, numbers from the data files; what was measured in the original's own code (oracle.md) says so. **[I]** = inferred, **[?]** = unknown.
Units: cm, degrees or radians as written, steps of 1/60 s, `dt` = 1 per step. rand(n) = 0x27f610 (`arena.dice.below(n)`). "Granted" = the character took the request, "attack(n)" = technique n, clip 60 + n on the ground.
Neighbours: minds.md (base of the minds), body.md, combat.md, control.md 5.1 (the fork), rules.md 3 to 5, hud.md 7.6 (radar).

## 0. What happens

The angel can't be seen and can't be hit. It runs between eight points of the town. Eva 01 carries a tuning fork. Struck against a building (square, clip 501) it rings, and the wave (effect 403, clip 1) runs over the whole town; struck on the knee (cross, clip 502) the wave is small. Whoever stands in the **small** wave becomes solid: the angel comes out of the ground, waits 2 to 4 seconds, and then goes for whoever is nearest. From the **large** wave it only gives an answer (effect 415, a mark on the radar) and comes nearer to strike by itself. After each of its attacks it is gone again. Fight 5 ends with the first blow that counts (HP 3, one is lost per blow, 2/3 is under 80 %). Fight 6 is the same angel with 3 more blows to take. Eva 00 (104) fights beside her.

## 1. The scripts

| | fight 5 (battle 205) | fight 6 (battle 202) |
|---|---|---|
| map | 2 | 2 |
| points | `SoundRoute`: (887, 2, 3171) (-3164, 2, 1513) (-1264, 2, -3770) (3897, 2, -3791) (1901, 2, 727) (-2124, 2, -938) (2513, 2, -748) (-481, 2, -2031) | the same |
| 101 | anm 1, `player friend fork`, mind 1, (300, 0, 0), `camrail n=101 comp=0`, `chrsynchroratestop on` | the same, then `btlstate restore` |
| 104 | anm 1, friend, **mind 105**, (300, 0, 0) | the same |
| 214 | anm 1, enemy, `soundevent`, **mind 107**, (600, 0, 0) | the same without `soundevent` |
| props | 314 (id 11, 13), 315 (15, 16, 19, 20), 305, 310 (31), 309 (32), 308 (33), 307 (34) | the same |
| windows | Radar, Gauge, and Talk only after `battlebegin` and the fade | Radar, Gauge, Talk before `battlebegin` |
| won | HPforUnder 214 80 | DieCharacter 214 |
| lost | DiePlayer, DieCharacter 104 | the same |
| before it | long talk (Misato, Rei, Shinji), then a centre text about the two buttons that waits for circle | the picture fades in, nothing else |
| end, won | fade, `btlstate capture`, battle 202 | fade, `btlstate delete`, adv 05/15, n[10] = 1 |
| end, lost | bgm out 120, voice snj020010064, 180, jingle 26, gameover continue=5 | fade, `btlstate delete`, adv 05/15, n[10] = 2: **no gameover, the story goes on** |

`btlstate mode_sound` stands in adv/05/13 before battle 205. Capture and restore: HP, sync and place of 101 and 104 (0x30a890 to 0x30aab0). So whoever ends fight 5 with 30 points has 30 in fight 6.

## 2. Eva 01 with the fork: class 0x310c10, vtable 0x484e80

All other slots of the vtable are those of Eva 01. Clips: control.md 5.1 (60 -> 501, 61 -> 502, no 55, 56, 62, none from 80 on: no kick, no jump attacks, no grab).

- load 0x310d50: also makes character 402 (the fork, +0x2e0) and preloads effect 403. setUp 0x310dc0: 402's own frame hangs under her hand, node 701.
- onEvent 0x310ee0: event 1 (value) is used here and **not** passed on; every other goes to 0x2defc0.
  - value 1 (501, frame 40): do shapes of the fork with bit 0x8000 (node 900, ball r 40 at (7, 17, 0)) touch the map's with 0x8000 (buildings, 0x2959b0)? Then effect 403, once, clip 1 (0x2fe000), owner = her (0x2fde80), at the world place of 402's node.
  - value 2 (502, frame 35): effect 403, once, clip 2 (0x2fdf40), always.
- 403: ball r 18.3 (id 227) at node 900, which the clip makes large: channel 6 (hitSize) of the .han file (0x2a7b10 -> 0x2aba30, 0x2abc90) sets the radius of the first ball with that id. Clip 1: frames 0, 20, 280 -> 18.3, 53.6, 6250; clip 2: frames 0, 10, 140 -> 10, 20, 850. Only the ball itself grows. The ball around its node in the .hat tree stays (403: r 3531.9) and is tested first (0x295aa0), so the large wave reaches no further than that. Clip 1: 280 steps, bit 1 on from 30 to 280. Clip 2: 140 steps, on from 45, off at 260 (never reached). atkparam 101/501 and 502: calc 0 (no points), blow 0, ignoreInvincible, invincible 300.
- 402 has .ink and .pnt although it is of type 2: it is drawn like a figure.

## 3. The angel, 214 (class 0x31c4e0, vtable 0x486330)

Its middle class (vtable 0x486440) is shared with that of the music game, 0x31cb10 (vtable 0x486220): **gone** (+0x2c4) = 1 from the start, and load 0x31c460 = base load + preload of the effects 415, 416, 411, 413.

chrparam: HP 3, 180 kg, damageRule 2 (each blow costs 1), caught 0. Clips 1 2 10-13 40 45 60-63. The model is a ball of r 80 (bits 0x110) at node 900.

| technique | clip | what |
|---|---|---|
| 0 | 60, 100 frames | effect 413 at frame 25 (ball id 641, r 152.4, grows at frames 0, 35, 60, 91 -> 152.4, 312.4, 406.4, 419.1, but the ball of its node stays 152.4 and is tested first: that is its real reach; strikes 30 to 75): 10 points, 200 N s, **large**, near 0, far 1000, ignoreFriends |
| 1 | 61, 250 frames | effect 411 at frame 0 (box 100 x 100 x 600 ahead, strikes 180 to 225): 0 points, 3400 N s, medium, ignoreInvincible, near 0, far 1000. Cannot be hurt in this clip (event 14) |
| 2 | 62, 150 frames | it appears; effect 416 |
| 3 | 63, 150 frames | it dissolves; effect 415 at 150 above it (that is the stand-in the radar shows) |

Own fields: +0x2e0 wantsGone = 1, +0x2e1 changing = 0, +0x2e2 told = 0, +0x2e3 soundevent (word of `<chrmake>`), +0x2e4 hint = -1, +0x2e8 count = 0, +0x2ec pause = 0.

- setUp 0x31c660: base; colour of the model (1, 1, 1) with alpha 0; hidden (+0xb6) = 1; passes (+0x211) = 1: it goes through characters, characters through it, and it is stopped by no wall. The .han files of 62 and 63 take alpha up and down.
- ignoresHit 0x31c820: base says so, or `gone`.
- takeHit 0x31c6c0:
```
r = base takeHit(attacker, mask)
if !changing && !told && r == 4 (ignored):
    mind.onHitTaken({ attacker, victim: me, result 0, blow: blow of the attacker's attack record, real 0, raw 0 })
    if soundevent && attacker is 403 && slot of its running clip == 1: count += 1
        if count > 4 && hint == -1 && speaking(both, 0) == 0: hint = 0
    told = 1
return r
```
- update 0x31c850, after the base's and only when ready:
```
if soundevent:
    if pause == 0:
        hint 0, 1, 2: say(line 159 + hint, no voice, kind text, speaker -1, autohide = (hint == 2)); granted: hint += 1, pause = 1
    else pause = max(pause - 1, 0)
slot = that of the running clip, none = no clip
if !changing:
    63: passes = 1, wantsGone = 1, gone = 1, hidden = 1, changing = 1      // gone as soon as it begins to dissolve
    62: passes = 0, wantsGone = 0, hidden = 0, changing = 1                // there for minds and walls at once, can be hit only at its end
if changing:
    wantsGone:  none or not 63 -> changing = 0
    else:       none or not 62 -> gone = 0, hidden = 0, changing = 0
if mind.hears (+0x19c) && state != 0xd && no character 415 exists: told = 0
```
"No 415" (0x2fb8f0, the list of the effects) covers both its own answer and the one of clip 63, so it hears again when that is over (165 steps).
(corrected here, combat.md and rules.md 5.4 said that every large wave which it ignores is counted: only those that it is told of, so at most one per wave and answer.)

## 4. Its mind, 107 (0x326cc0, vtable 0x486bb0)

On the base of the computer's minds. +0xc0 getsUp = 1.

| field | |
|---|---|
| +0xd8 WANDER | enter 0x3273e0, update 0x3274c0 |
| +0x104 WAIT | update 0x327570 |
| +0x130 CHASE | update 0x3276b0 |
| +0x15c DISSOLVE | update 0x327910 |
| +0x188 timer | 0 |
| +0x18c last, +0x190 next | 0, -1: which points |
| +0x194 fresh | 1 |
| +0x19c hears | 0: only while it wanders |
| +0x19e wasClose | 1: what it heard last was the small wave |
| +0x1a0 step | of DISSOLVE |
| +0x1a4 | the points `SoundRoute` |

```
start 0x326f50:  base start; the last record of its table (63) never counts as a usable attack; setState(WANDER)
toIdle 0x327180: setState(hidden ? WANDER : CHASE)

pick(first) 0x3271d0:
   first: next = last = rand(8)
   else by last:  0: rand(2) ? 4 : 1     1: rand(2) ? 0 : 5     2: rand(2) ? 3 : 5     3: rand(2) ? 2 : 6
                  4: rand(2) ? 5 : 0     5: rand(3): 1 4 2      6: rand(3): 7 3 4      7: 6, no dice
          next = that, but only if next == last or next == -1 (the dice are drawn anyway)
   next = min(next, number of points - 1); give points[next]

WANDER enter:  if wasClose: setPosition(pick(first))           // the small wave throws it somewhere else for its next round
               addPoint(pick(not first), radius 50, run); hears = 1
       update: not hidden: clear(), hears = 0, setState(WAIT)
               no point left: last = next; addPoint(pick(not first), 50, run)
WAIT   update: unless wasClose && it still ignores hits:
                  target = nearest other that is no friend (dead or not)
                  timer -= dt;  timer <= 0: if wasClose: timer = 180
                                            setState(CHASE);  faceTarget(0);  fresh = 1      // (corrected: these two only then, not in every step; 0x327570)
CHASE  update: timer -= dt
               timer < 0 && nobody of it has died && attack(3) granted: step = 2, setState(DISSOLVE), return
               no target: return
               not turning:
                  fresh: fresh = 0
                  else:  no usable attack: run(0)
                         else: a wall of the place nearer than the target, on the way to it (0x301e40): return
                               attack(1); fresh = 0
               faceTarget(0)
DISSOLVE update: 0: ignores hits: setState(WANDER), step = 0;  attack(0) granted: step = 1
                 1: ignores hits: the same;                    attack(3) granted: step = 2
                 2: ignores hits && no clip or not 63: step = 0, setState(WANDER)

onHitTaken 0x326fb0(hit):
   hit.blow == 0:
      if it ignores hits && hears && attacker is 403:
         wasClose = (slot of the running clip of 403 == 2)
         large wave: no 415 there: effect 415 (once, clip 1) at (its x, +0x238, its z);  timer = 30      // (corrected: +0x238 is the height of its body as its shapes give it, no ground height; measured y 197 while it wanders, 152 after clip 63)
         small wave: attack(2);  timer = rand(120) + 120
   else hit.result == 1: setState(DISSOLVE)        // a blow landed: it strikes back with 413 and is gone
```
What follows from this:
- WANDER lasts until clip 62 runs. A **large** wave never makes it solid: only the answer and timer = 30 [I: the timer is overwritten or unused then, WAIT is only reached through clip 62].
- After a small wave: 150 frames of clip 62, in which it can't be hit, and rand(120) + 120 steps of WAIT count from the end of the clip. Then 180 steps of CHASE, in which it strikes with 411 whenever no building is between, and then it dissolves.
- Every blow that lands starts DISSOLVE: strike 413 all around, then clip 63.

## 5. The mind of Eva 00, 105 (0x327ab0, vtable 0x486b20)

+0xc0 getsUp = 1; +0xd8 FIGHT (update 0x328190), +0x104 SEARCH (update 0x327fc0); +0x130 mode 0 (1 guards), +0x134 saidFar 0, +0x135 hasHit, +0x138 eva (the player's), +0x13c thrown 0.

```
start 0x327d10:       base start; eva = first other fighter 101; setState(SEARCH)
toIdle 0x328690:      setState(SEARCH)
targetLost 0x327df0:  toIdle; setState(SEARCH); clear()
onHitGiven 0x327da0:  victim is 214: hasHit = 1
onHitTaken 0x327dd0:  raw != 0: hasHit = 0
think 0x327e40:       no eva: look for her
                      else !thrown && eva.state == 0x10 && eva.air == 1:  thrown = 1
                           draw (0x48a07c) % 3 == 1: say voice 144, line 150, kind both, speaker 3 (Rei), autohide
                      else eva.air == 0: thrown = 0
                      base think

complain 0x3285e0, at the start of both updates:
   player is there: flat distance > 1500: !saidFar: say line 111 + rand(3), no voice, kind text, speaker -1, autohide; granted: saidFar = 1
                    else saidFar = 0
   // the dice are drawn in every step until somebody listens

SEARCH: hasHit = 0; complain; if target: setState(FIGHT)
        player is there: target = the first other of type 6, alive, not the player, no friend     // (corrected: 0x327fc0 asks 0x2fbd50(6), 0x2fc000 and then 0x2fbea0 with the flag +0x14 set, which leaves out friends. 0x2fcb20, which sorts by distance, isn't called: it is the first in the order of making. With one angel it is all the same.) 214 is in no list while it is hidden (0x2fba10)
           found: faceTarget(0)
           none:  no point left: faceCharacter(player);  d > 300: addFollow(player, radius 150, run);  else d > 150: walk(0)
FIGHT:  complain; only if it isn't turning, has a target and its state is not dying, getUp or down:
        d = flat distance to the target
        mode 1: !guard(d): mode = 0
        mode 0: guard(d): mode = 1, return
                !strike(d): approach(d)
        faceTarget(0)

guard(d) 0x3282b0:    target.state == 0xd && its running technique is not 60 && near < d < near + far of that && |angleFromTarget| < 50 degrees && owner.guard() granted
strike(d) 0x328410:   !hasHit && near < d < far of her technique 0:  attack(0), true
approach(d) 0x328500: air == 1: nothing
                      no point left: faceTarget(0);  d > 300: followTarget(radius 200, run);  else d > 150: run(0)
```
So she strikes once, waits (hasHit) until something has cost her points or the angel was lost, and follows the player as long as it is hidden.

`0x2fba10`, which fills every list of characters: only those that are ready (+0xb4) and **not hidden (+0xb6)**. So does 0x2fb760, the same with a list of types. Two things follow that are easy to miss:
- `<battlebegin>` (0x2ead70) and the end of the fight (0x2fe6d0) go over that list: they do not reach 214 while it is away. It starts to think only when a battle script ends (0x2eaa70 goes over all): in fight 6 101 and 104 think from step 247 on, 214 from step 309 (measured). After a lost fight an angel that is away goes on wandering.
- The radar, the lock and both computer minds do not find it.

## 6. A slip of the original that the rewrite does not copy

`hitMemory` (+0xd4) knows an attacker by its address, and an effect that is gone is not taken out of it. 403 is remembered by Eva 00 for 300 steps (its attack: invincible 300). The next effect that is made often gets the same piece of memory: measured, 403 of step 60 and 413 of step 373 both at 0x5da2b0. So a blow 413 within 300 steps after the small wave has touched Eva 00 lands on her only when these are over: in the measured case at step 406 instead of 404 (wave felt in step 106). The player is not concerned, because 403 is her own. The rewrite compares the effects themselves.

## 7. Measured against the original

Same seed, same input, same places, every step: state, slot, HP, technique, clip frame, place, effects, camera and what is said. Equal: large waves, small wave, 411, 413, the three hints (fight 5, steps 1878, 1880, 2196), a win of each fight, the death of Eva 01 and of Eva 00. Small differences remain when a fighter pushes against a wall for a long time: at rest the original loses 0.00012 cm in each step by single floats, and the wall makes more of it (up to 16 cm after 3000 steps with random input).
