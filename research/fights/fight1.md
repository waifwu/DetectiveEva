# Fight 1: pull the feelers out of Ayanami

Owner: reader "fight1". Read in the C and, for every float formula and every call with floats, in the disassembly; numbers from the data files. **[I]** = inferred, **[?]** = unknown.
Units: cm, degrees or radians as written, steps of 1/60 s ("f"), `dt` = 1 per step. cmn[0x..] = byte offset in cmnparam. Characters look along their own -z, +x is their right.
Neighbours: minds.md (base of the minds, ATTACK state), combat.md 2 to 6 and 8 (blows, catching; 8 = the same feelers seen from the hit side), body.md (states, falling, mass points), control.md 4 and 5 (Shinji's buttons and clips), rules.md 3 to 5 (script, end, voices), hud.md.

## 0. What happens

Shinji (chr 1, the player) must take two feelers (chr 301) out of Rei (chr 2). They grow from the back of a schoolgirl (chr 213) who stands 226 to 270 cm from Rei and looks at her. He takes one with L2/R2 and holds on until its points are gone and one more second has passed; blows shorten that. Both must be out **at the same time**: the first is back about 28 s after it came out. The girl strikes at him with a feeler when he comes nearer than 2 m to her. Rei loses points by herself and dies after 165 s: that is the usual defeat. The girl cannot be hurt.

## 1. Set-up: btl/001/start.txt

| what | number | side | mind | position | turn | params (chrparam) |
|---|---|---|---|---|---|---|
| Shinji | 1, anm 1, id 1 | friend | 1 (player) | 2901, 2, 559 | y -144 | HP 100, 80 kg, damageRule 0 |
| schoolgirl | 213, anm 1, id 2 | enemy | 103 | 3152, 19, 1083 | 0 | HP 5, weight -1 (is never moved by blows), damageRule 1 (no points lost), caught 3 |
| Rei | 2, anm 1 | friend | 102 | 2938, 11, 744 | 0 | HP 100, weight -1, damageRule 1 |
| feelers | 301 twice, anm 1, made by 213 (0x315ab0) | none | none | on 213 | | HP 100, 1 kg, damageRule 0, caught 3 |

Order in the script: black, map 1, window Talk, Shinji (with `camrail n=1 comp=0 zshift`: fight-camera.md), 213, Rei, bgm 15 vol 80, window Gauge, pause help "Ｌ２ボタン・Ｒ２ボタンで「つかむ」/触手を引き抜いて助けろ！", win event, fog 80 100 100 from 0 to 25000, lose event, `<battlebegin>`, `<fade in>`. There is no talk before the fight. The minds start at `<battlebegin>`, before the picture is there. Flat distances at the start: Rei to 213 401, Shinji to Rei 189, Shinji to 213 581.

- **Win:** `PullTwoFeeler` or `KillAllEnemy`. The second cannot happen by blows: 213 loses no points (damageRule 1) **[I]**.
- **Lose:** `DiePlayer` or `DieCharacter chr=2`.
- end.txt, lost (n[10] == 2): if f[997]: adv 00/gameshow and end; else bgm 0 in 120, wait 120, voice snj020010064, wait 180, jingle 26, gameover continue=1. Won: fade, n[12] = 01001000 if it was 0, adv 01/02.

## 2. The schoolgirl's mind, 103

Constructor 0x321ee0, vtable 0x4868d0 / 0x4868fc, on the base mind (minds.md). +0xc0 (gets up by itself) = 1.

| field | what |
|---|---|
| +0xd8 | state SEARCH: update 0x322240 |
| +0x104 | state FIGHT: update 0x3222e0, exit 0x3225a0 (stopFacing) |
| +0x130 | state WALK: enter 0x3225b0, update 0x3225f0, exit 0x322620 (clear waypoints) |
| +0x15c, +0x160 | 230, 270 = near and far of her motion record 1000 (0x322140) |
| +0x164 | cooldown of the attack; 0 at the start |

```
start 0x322140:  base start; near, far = record 1000; setState(SEARCH)
think 0x3221f0:  base think; if cooldown > 0: cooldown -= dt

SEARCH: target = first living fighter with number 2; found:
           attach(213, target + 0x2c4)  0x316100        // gives both feelers their goal: they are stuck in the next step (section 6)
           setState(FIGHT)

FIGHT:  if !target: attach(213, 0); setState(SEARCH); return
        faceTarget(0)                                     // she looks at Rei, never at Shinji; facing ends with this state, so she does not turn during a strike
        if 213.state == 1 (idle):
           if cooldown <= 0:
              c = nearest (flat) fighter that is not her friend and whose state is not 0xe or 0xf
              if c:
                 a = angleTo(c);  bits = 213.+0x2e8 (2 = feeler 1 sticks in Rei, 4 = feeler 2)
                 a > 0 (c on her left):  technique = bits & 2 ? 0 : 3
                 else (right):           technique = bits & 4 ? 1 : 2
                 if flat distance(213, c) < far of record 60 + technique (200 for all four):
                    startAttack(next FIGHT, technique, approach 0, face 0, delay 0)
           if flat distance(213, Rei) >= 270: setState(WALK)      // also in the step of a strike: then WALK wins, the later setState counts
WALK:   enter: follow Rei, radius 230, walking (clip 10: 1.4 cm per f)
        update: no waypoint left: setState(FIGHT)                 // no strikes while she walks

ATTACK: the base state (minds.md 5.1); its exit 0x322b30 also sets cooldown = 120
onHitTaken 0x322630(hit): if hit.victim is not 213 herself (= a feeler was hit) and cooldown <= 0:
              a = angleTo(attacker);  a > 0 and bits & 2: startAttack(FIGHT, 0, 0, 0, 0);  a <= 0 and bits & 4: startAttack(FIGHT, 1, 0, 0, 0)
```
Consequences:
- c is the NEAREST one, and Rei counts too. If Rei is nearer to her than Shinji, c = Rei, who stands farther than 200: no strike. In practice he must be within 200 cm and nearer than Rei.
- The distance is not looked at in onHitTaken: hitting a feeler near Rei's end makes her strike as well (she hits nothing then, but the feeler leaves Rei for 2 s).
- The strike uses a feeler that is IN Rei if possible (0, 1), and pulls it out of her for the blow. 2 and 3 use the feeler of the other side when the near one is out.
- 0x3166d0 refuses the strike when that feeler is held or has HP 0, and the base ignores the answer: the turn is lost and the cooldown of 120 still runs. **Whoever holds the feeler of the side he stands on is not struck.** With both feelers held or out she is harmless.
- One strike every **266 steps** at best = 4.4 s. (corrected: was 135 + 120; a clip of L frames holds its state for L + 8 steps, section 8; so 143 steps of clip, 120 of cooldown and 3 steps of changing states; measured in the emulator 4 times, work/checkb/a1.mjs.)
- When Rei is dead: base think calls targetLost, whose toIdle is the empty IDLE state (vtable 0x4868d0 does not change slots +40 and +64). She stands still from then on.

## 3. Rei's mind, 102

Constructor 0x322700, vtable 0x486860 / 0x48688c. No states: everything is in think. +0x0a = 0 (the base must not change her stance by HP), +0xd8 f32 timer, +0xdc u8 = 3 struggles right at the beginning. start 0x322a60: base start, timer = 1800 + rand(1800).

```
think 0x322750:
  base think
  g = chr.+0x2c4 (213, set by attach)
  if g: rotation = look(me - g, horizontal), set AT ONCE (vt 0x28): she always looks at the girl
        if flat distance(me, g) < 200: timer = 0
  if any feeler sticks in her (bits of chr.+0x2cc):
        if +0xdc != 0 and attack(0) is accepted: +0xdc -= 1
        timer -= dt
        if timer <= 0 and attack(0) is accepted: timer = 1800 + rand(1800)
onHitTaken 0x3229c0: attacker is herself or a friend (Shinji): timer = 0;  always: voice 36 (kind 2)
```
attack(0) plays **slot 60 + stance**: 60 (no feeler yet), 61 (feeler 1), 62 (feeler 2): 110 f = 118 steps, she moves 80 cm BACKWARDS. This is no blow (no record, no hit bits) but "she pulls away". (corrected: 0x30c80c loads the byte +0x274 = stance into the argument register on the way to the base attack, so technique 0 to 2 is replaced by the stance; the C does not show it. In the emulator her struggles are slot 62 with stance 2.)

## 4. Rei's class, chr 2 (vtable 0x4842e0, 0x2d8 bytes)

| field | what |
|---|---|
| +0x24c | neck object 0x2dfb90 from bone 1001 (setup 0x30c470) |
| +0x2c4 | ptr to 213; at the same time the first word of the "victim interface" {213, vtable 0x4843f0}: +0xc attach(n) 0x30cc10, +0x10 detach(n) 0x30cc00, +0x14 the character |
| +0x2cc | u8 bits of the feelers in her: 1 << n (2, 4) |
| +0x2cd | u8 = 2: this many attaches play no clip (the two at the start) |
| +0x2ce | u8 = rand(2) + 1, counts down, no effect (0x30c8e0: both ways are the same) |
| +0x2d0, +0x2d4 | f32 seconds, int number of cries |

```
update 0x30c4d0:
  player p = world.+0xa8
  if state == 1 (idle) and p and flat distance <= cmn[0xe8] (800) and |yaw to p seen from her front| <= cmn[0xec] (60 degrees):
       neck looks at p's node + (0, 120, 0); neck.+0xb8 = 0
  else neck.+0xb8 = 1 (goes back)
  base update 0x2ddd70                                  // mind.think runs in here
  if death == 0:
     HP += -cmn[0xd4] (-0.01), by 0x2fb350              // per update, not times dt
     if HP (whole number) < 1: die(); voice 38 (kind 2)
     else seconds += 1/60;  count 0, 1, 2, 3 and seconds > 30, 60, 120, 150: voice 37 (kind 2); count++      // also if the manager refuses
```
0x2fb350 keeps the whole number and a fraction 0..1 apart (float32); below 1 the whole number is set to 0. Computed with float32: **9901 updates = 165.0 s**, counted from her creation, so the few steps before `<battlebegin>` count too.

```
attack 0x30c7f0(technique): technique < 3: stance == 3 (no feeler in her): refused, else base attack(stance), slot 60 + stance   // (corrected: 0x30c80c)
                            technique >= 3: base attack(technique)
ignoresHit 0x30c870(attacker): anybody who is not her friend (side 0 too) is ignored; friends: base rule
attach(n) 0x30c8e0: setStance(n) 0x2e0340 (idle slot n + 1: 2 or 3; if she is idle the clip changes at once)
                    bits |= 1 << n
                    +0x2cd == 0 ? hurtPart(n) 0x2e08d0 (slot 47 + n: 48 or 49) : +0x2cd--
detach(n) 0x30c970: bits &= ~(1 << n)
                    if stance == n: setStance(pick 0x30ca20)     // the other feeler if it is in, 3 if none
                    if slot 63 + n exists and hurtPart(n) is accepted: nextSlot = 63 + n       // 64, 65 instead of 48, 49
die 0x30c840: base die (slot 45), then 213.+0x2e4 = 0            // starts the withdrawal of the feelers
```
- Blows of the girl never hurt Rei, and she loses no points by Shinji's either (damageRule 1). His blow on her: mark, sound, voice 36, no clip (she has no 40 to 42), no push, and she struggles at once (timer 0).
- stance 0 with slot 1 is what she has before the first attach.

## 5. The schoolgirl's class, chr 213 (constructor 0x315900, vtable 0x485b10)

| field | what |
|---|---|
| +0x2c8, +0x2cc | feeler 1, feeler 2 (n = 1, 2). Not in the lists of the world |
| +0x2d4, +0x2d8 | their root bones: tags 101, 102 (setup 0x315ca0). In idle frame 0: 101 at (-15.4, 107.9, -8.9) = her left, 102 at (10.5, 105.2, -7.8) = her right |
| +0x2dc | invisible wall, see below |
| +0x2e0 | the victim interface (Rei + 0x2c4) or 0 |
| +0x2e4 | f32 withdrawal timer, -1 = off |
| +0x2e8 | u8 bits: 1 << n = feeler n sticks in Rei |
| +0x2e9 | u8 voice 137 was accepted |
| +0x2ec | int effective hits on her body |

load 0x315b90: also effect 406.

```
update 0x315d80:
  base update                                                  // mind.think in here
  if ready: if !+0x2e9 and request(voice 137, kind 2): +0x2e9 = 1
  for n = 1, 2, if ready: feeler n: position = root bone n;  feeler.update()
  if withdrawal timer >= 0:
      timer += dt
      for i = 1, 2: if bit i and cmn[0xd8 + 4 i] <= timer (30 for 1, 60 for 2) and feeler i is STUCK: feeler i -> DRAWN IN
  wall: victim ? on : off
      on: d = flat distance to Rei;  box in 213's frame: centre (0, 100, -d/2), half (5, 60, d/2); sphere around it: sqrt(3609 + (d/2)^2)
```
- **The wall** (0x2f5960(213, 1, 1, mask 0x100)) is a hit shape with the bit "pushes characters": a thin box from the girl to Rei, 40 to 160 cm high, 10 cm wide. Shinji cannot walk through between them. Rei is not pushed by 213 (touchesCharacter 0x316690: true for the victim).
- Order of her shapes: body (.hat), feeler 1, feeler 2, wall (0x3170d0, 0x315ca0). Tests take the first touching pair, so hands that also touch her body spheres (r 45) catch nothing, and a blow that touches both counts for the body.

```
attach(iface or 0) 0x316100:  feeler n's goal = bone 100 + n of the victim, offset 0;  iface[0] = 213;  +0x2e0 = iface
      Rei's bones in idle frame 0: 101 (-1.5, 115, -2.6), 102 (6.1, 102.7, -7.6)
feelerStuck 0x3161c0(n):  iface.attach(n); bit n on; if +0x2e9: voice 136 (kind 2)
feelerLeft  0x316290(n):  iface.detach(n); bit n off; hurtPart(0) on herself = slot 47, which she lacks: nothing
pulledCount 0x316320:     feelers with HP == 0 and bit n off           // PullTwoFeeler wants 2
attack 0x3166d0(t):       feeler f = t 0 or 2 ? 1 : 2;  held (f.+0x34c) or HP == 0: refused
                          base request (slot 60 + t); accepted and f is STUCK: f -> WINDUP, f.technique = t
                          accepted but f not STUCK (hidden, growing, being drawn in): she plays the clip without a feeler
takeHit 0x316400:         touched shape belongs to a feeler: feelerHit (6.4), then mind.onHitTaken({attacker, feeler, 0 ...})   // whatever the result was
                          else base takeHit; result 1: +0x2ec++;  == 5: text 31 (kind 1; corrected: with second = 1 and autohide = 1, 0x3164fc and 0x316504, without which 138 never comes) and voice manager +0x6c = 1 (centre text 138 follows);  == 10: text 32 (kind 4)
getGrabbed 0x316580:      only the touched feeler (6.5), else refused
letGo 0x3165e0:           both feelers release
limitHolder 0x316630:     6.5
alreadyHitBits 0x316380:  AND over her body and both feelers
onRemoved(victim) 0x316040, die 0x3167f0: STUCK feelers -> DRAWN IN (onRemoved also: goals 0, victim 0)
```
Hit on the body: she flinches (slot 40, 45 f = 53 steps, sound 1042), loses nothing, does not move. While she flinches her state is 0x10, so FIGHT neither strikes nor walks. Hitting her body again and again (corrected: measured, work/checkb/a7.mjs, one punch every 72 steps): she still BEGINS a strike in the pause after a flinch (every 144 steps), but the next punch comes about 17 steps later, before frame 60, and drops her clip: **her strikes never reach him**. The feeler of that strike leaves Rei all the same, goes through its three clips and is stuck again 129 (arm 1) or 134 (arm 2) steps later, so it cannot be taken in that time.

## 6. The feeler, chr 301 (constructor 0x3168a0, vtable 0x485c30)

One arm of 11 nodes (tags 100 to 110), 10 links of 30 cm (cmn[0xa8]) = 300 cm natural length, along its own -z.

| field | what | | field | what |
|---|---|---|---|---|
| +0xb8 | state machine (0x269c10) | | +0x380 | pull timer |
| +0x250 | own hitMemory | | +0x384 | rest timer |
| +0x344 | the girl | | +0x388 | hidden timer |
| +0x348 | spring system | | +0x38c | how often it has grown |
| +0x34c | who holds it | | +0x390 | first max HP (100) |
| +0x350 | effect 406 at the hand | | +0x394 | technique, -1 none |
| +0x354, +0x358 | goal bone, offset | | +0x398 | stretch factor |
| +0x364, +0x368 | 11, nodes {bone, parent, middle frame, mass point, link spring, bend spring} | | +0x39c | sound timer |
| +0x36c | node positions in its own frame | | +0x3a0 | u8 shown |
| +0x370, +0x37c | held point, held node (-1 none) | | | |

### 6.1 States

| state (offset) | enter / update / exit | clip |
|---|---|---|
| START (+0xf0) | 0x317af0 / 0x317b70 / - | 2 at speed 1000 |
| HIDDEN (+0x11c) | 0x317ba0 / 0x317be0 / 0x317c70 | - |
| GROW (+0x148) | 0x317cb0 / 0x317e80 / - | 2, 70 f |
| STUCK (+0x174) | 0x3181b0 / 0x3183c0 / 0x318dd0 | 1, endless |
| DRAWN IN (+0x1a0) | 0x318e10 / 0x318f90 / - | - |
| WINDUP (+0x1cc) | 0x3193d0 / 0x319500 / - | 3(t+1), 40 f |
| STRIKE (+0x1f8) | - / 0x319840 / - | 3t+4 |
| RETURN (+0x224) | - / 0x319980 / 0x319a50 (technique = -1) | 3t+5 |

```
START:  like GROW's enter, clip speed 1000; no sounds in this state (0x31aa70). Waits for a goal bone, then GROW.update: at once STUCK.
HIDDEN: not drawn. timer -= dt; timer <= 0 and goal and victim alive: GROW. exit: drawn again
GROW:   enter: max = trunc(100 * [1, cmn[0xc8] 0.75, cmn[0xcc] 0.5, cmn[0xd0] 0.5][min(times grown, 3)]) = 100, 75, 50, 50, ...
               HP = max; times grown++; clip 2 at speed 0.9 + 0.2 random01 (64 to 78 f); stretch factor 1
        update: turn so that its -z points from the root to the goal
                k = factor * (dist(root, goal) / (10 * 30) - 1)
                each node of the clip: z *= 1 + k;  x, y *= 1 + 0.25 k
                clip over: STUCK
STUCK:  6.2     DRAWN IN: 6.3     strike: 6.6
```
START counts as growing number 0, so the feelers begin with 100, come back with 75, then always 50.

### 6.2 STUCK

```
enter 0x3181b0: nodes in a straight line root to goal (0x319a60), standing still; every node: mass 1, no weight, air radius 0.1, drag 0.4; first and last fixed
                links: k 2000, c 10;  bending: 20 + 25 per metre
                clip 1 endless;  213.feelerStuck(n);  pull timer = cmn[0xb8] 60;  rest timer = 0;  sound timer = cmn[0x23c] 300 + cmn[0x240] 150 * random01
update 0x3183c0:
  if held:
     held point = middle of the holder's hands (0x2de850), the held node sits there
     HP -= cmn[0xb0] (0.35) * dt;  rest timer = 0
     if HP == 0: pull timer -= dt;  if pull timer <= 0: DRAWN IN
  else pull timer = 60
  if rest timer >= cmn[0xbc] (120): HP += cmn[0xc0] (0.166667) * dt  else rest timer += dt
  rest length of link i (in metres, 0.1 of the equal share):
     free:           0.1 * 0.01 * dist(root, goal) / 10
     held at node h: links 0 to h-2: 0.1 * 0.01 * dist(root, held) / (h - 1);  links h-1 to 9: 0.1 * 0.01 * dist(held, goal) / (12 - h)      // one link off, that is how it is
  swaying (picture only): node position + (clip position - (0, 0, -30 i)) * (1 + 0.25 (length / 330 - 1));  held: times min(1, 0.12 max(0, |h - i| - 1))
  sound timer -= dt; <= 0: sound 1068 (3D) at the root, new timer       // held or not
exit 0x318dd0: the holder's grab ends (0x2de770);  213.feelerLeft(n)
```
**How long he must hold** (whole-number HP, computed in float32; the pull timer already runs in the step in which HP reads 0):

| HP when he takes it | steps until HP reads 0 | until it comes out |
|---|---|---|
| 100 | 283 to 286 | 342 to 345 = 5.7 s |
| 75 (second time) | 212 | 271 = 4.5 s |
| 50 (later) | 141 | 200 = 3.3 s |
| 25 (three blows on 100) | 69 | 128 = 2.1 s |
| 1 (four blows on 100) | 1 | 60 = 1.0 s |

(corrected: 100 is not one number. When the feeler has rested longer than 120 f, the regeneration goes on at the maximum: 0x2fb350 returns early as long as the FRACTION has no carry, so the hidden fraction runs 0 to 1 and round again, and up to 0.99 points are there above 100. Measured 286 and 346, with 75 points 212 and 272; the state machine changes state one step after the request, so the feeler is free one step later than this column says.)

Letting go keeps the HP for 120 f, then 10 points a second come back up to the max. The last 60 f always begin anew.

### 6.3 DRAWN IN

```
enter 0x318e10: last node loose; positions as drawn, speeds 0; mass 0.5, g -2.94198 (0.3 g), drag 0.35; link rest = present length, k 320, c 5; bending 15; sound 1022 (3D) at the tip
update 0x318f90: turned like 213; fixed nodes at (0, 0, -0.1 i) of the root
   rest length in cm = max(old - (first loose link ? 50 : 5), 0.1) per step
   first loose node nearer than 10 cm to the fixed one: fixed
   last one fixed: hidden timer = cmn[0xb4] 1500; HIDDEN
   loose nodes below 213.ground are put on it and get 213's contact (friction);  nodes lower than the root - 10 and within 150 cm of 213: push away from her, 1000 / distance^2
```
HP stays 0 while it is drawn in and hidden, so it counts as pulled from the exit of STUCK until GROW begins: the second one must be out within **the time of drawing in + 1500 f** after the first. The time of drawing in comes out of the springs. Measured in the emulator (work/checkb/a2.mjs): **111 and 117 steps** at 220 cm between Rei and the girl, 209 at 304 cm (corrected: was 140 to 210 at 230 to 250 cm from a small simulation). HIDDEN is 1500 steps exactly, GROW 67 and 77. So the window is about 1610 to 1620 steps = 27 s. PullTwoFeeler has to have seen 0 before (rules.md).

### 6.4 A blow on a feeler, 0x31a150

```
own hitMemory still holds this attacker's bits: result 4 (nothing)
remember for invincibleFrames f (30; not divided by the clip speed)
HP -= cmn[0xac] (25), whatever the attack was;  rest timer = 0;  HP == 0: HP = 1       // blows alone never take one out
push 0.15 * impulse of the attack on the touched node, 0.3 of that on both neighbours
mark 406 if the attack has a mark, with its sound, turned like the attacker;  result 1
```
A blow on a feeler that has been pulled down to 0 also lifts it to 1. Boxes of the links: half (10, 20, link length / 2), mask 0x11 (attack1 + damage1), in all states in which it is shown (0x317630). (corrected: only the first nine links have one that counts. 0x3170d0 gives a frame to count - 2 = 9 of the ten shapes, the tenth stays in the middle of the place; in the emulator the tip goes through Shinji for a step before the ninth link touches him, work/combat2/f1-oracle.mjs strike2.)
Colour of the arm: r = g = 0.6 + 0.4 * HP / 100, b = a = 1: **it turns blue as its HP falls**, the only display of them.

### 6.5 Taking one: 0x31a3a0, 0x31a560, 0x31a5b0

- Only in STUCK. Held node h = trunc(clamp(dot(unit(goal - root), hands - root) / dist(root, goal), 0, 1) * 11 + 0.5), kept within 1 to 9 (0x319f60); it becomes fixed. Effect 406 clip 2, endless, at that node; sound of the catch 1023; holder noted.
- Release 0x31a560: node loose, effect gone, holder 0. A strike with that feeler is impossible while it is held.
- The holder's way each step: for (root, node h-1), (goal, node h+1): u = horizontal unit from that end to the held node, w = dot(u, way); w > 0: way -= u * w * min(1, |held node - neighbour| / cmn[0xc4] 100). He is braked when he walks away from an end. Moving does not help the pulling: only time counts.

### 6.6 The strikes

| technique | she plays | feeler | WINDUP, STRIKE, RETURN clips (f) | hit bits on at | record |
|---|---|---|---|---|---|
| 0 | 60 (135 f) | 1, left | 3 (40), 4 (62), 5 (20) | 60 to 70 | near 0, far 200, angle 90, power 2, 200 N s flat, small |
| 1 | 61 (135 f) | 2, right | 6 (40), 7 (62), 8 (25) | 65 to 85 | same as 60 |
| 2 | 62 (140 f) | 1 | 9 (40), 10 (60), 11 (36) | 60 to 70 | power 3, 350 N s at 45 degrees up, LARGE (he falls) |
| 3 | 63 (135 f) | 2 | 12 (40), 13 (60), 14 (32) | 65 to 85 | same as 62 |

In steps after the girl's attack was accepted (step 1 = detach): STRIKE begins at 50; bits on at 69 to 78 (technique 0, 2) or 74 to 93 (1, 3); RETURN at 111 (0, 1) or 109 (2, 3); stuck again at 130, 135, 144, 140 for technique 0, 1, 2, 3 (measured, work/checkb/a3.mjs).

All: invincible 30 f, mark 432, sound 1065. The bits are event 5 of her body clip and go for the whole shape list, so the link boxes of the arms are what hits: her own .hat has only two body spheres (r 45 at 45 and 115 cm height, damage1 + move1). If she is hit herself during a strike, her clip is dropped and the bits go off (combat.md 1.3), while the feeler finishes its three clips.

```
WINDUP 0x319500: u = time / length of the first clip (1 when it is over)
    rotation = slerp(towards the goal, 213's rotation, u);  node positions = chain * (1 - u) + clip * u;   u >= 1: STRIKE
STRIKE 0x319840: the clip alone, in 213's rotation, until clip 3t+4 is over
RETURN 0x319980: stretch factor = time / length of clip 3t+5, placed as in GROW; over: STUCK
```
So the feeler leaves Rei at the first frame of the strike (detach: she plays 64 or 65) and is back in her **129, 134, 143 or 139** steps later (attach: 48 or 49, voice 136), with its HP kept and not counted as grown (corrected: was 122, 127, 136, 132, the plain sum of the clips; the blend before the first clip and the changes of state cost 7 steps more). The link boxes reach, in the frames that hit (measured from the clips, root bone added): technique 0 about 110 cm to her left at 40 to 180 cm height, 1 about 120 cm right low (24 to 70 cm), 2 about 140 cm left and front, 3 about 120 cm front. 

Where a strike really touches Shinji (corrected: measured in the emulator, work/checkb/a4.mjs; Shinji standing still, both minds off; angle from the girl's front, 0 = towards Rei, on the side of the feeler; distance between the two characters):

| technique | 15 deg | 45 | 75 | 105 | 135 | 165 |
|---|---|---|---|---|---|---|
| 0 (left) | to 195 cm | to 160 | to 160 | to 100 | never | never |
| 1 (right) | never | to 100 | to 130 | to 130 | to 130 | to 100 |
| 2 (left) | to 195 | to 130 | to 100 | never | never | never |
| 3 (right) | to 195 | never | never | never | never | never |

Tested at 80, 100, 130, 160, 190 cm, so "to 160" means 160 yes and 190 no. The blow falls in step 69 to 73 (0), 74 to 92 (1), 69 (2), 81 (3) after the attack was accepted. She starts strikes at everything within 200 cm, so many pass by. 0 and 1 cost him 2 points, 2 and 3 cost 3.

Points lost by Shinji: 2 or 3 of 100 per strike (combat.md 3.1). At one strike in 4.4 s he cannot lose all of them before Rei does **[I]**: `DiePlayer` is theoretical.

## 7. Shinji, chr 1 (constructor 0x31ab90, vtable 0x485cd0)

Everything as the base (control.md 4 and 5, combat.md 6) except voices; +0x2c4 = count of cries.
- attack 0x31ac10: accepted: voice 116 + L % 3 (kind 2).
- takeHit 0x31ace0: base, then: count < 3: voice 34 + count, count++ if the manager took it; else voice 114 + (L & 1). (L: minds.md 4.3.) Asked for after every takeHit, whatever its result.
- (34 to 36 are files of Rei's voice. That is what the program does.)

What he does to pull one out: **hold L2 or R2** (control.md 4.7). The type is chosen first (0x2fae60, combat.md 6.1): put 50 cm forward, do his body spheres (r 45) touch a body shape of the girl, a feeler's boxes included? 213 has caught = 3, so type 3. If they touch nothing the type is 1, the clip is the same, **but then he cannot catch a feeler**: he must stand close before he presses.
1. slot 80 "grab", 60 f, hands r 50 at bones 700 and 701 open in frames 25 to 40. A feeler box touched: held, sound 1023.
2. slot 82 "hold", 40 f endless; he may walk sideways and backwards with 91, 92, 93 (1.67, 1.67, 2.5 cm per f); forwards (90) does not exist. Sound 1059 at the start of 82, 91, 92, 93.
3. Buttons kept down until the time of 6.2 is over: the feeler leaves STUCK, that ends the hold: slot 81, 45 f.
4. Letting go of the buttons, being hit, or the strike with that feeler end it earlier. No hammering of buttons, no stick needed.
Punch (60, 62 f, hits 31 to 50) and kick (61, 65 f, hits 28 to 36): range 150 and 130, power 1, 150 N s, mark 432, sound 1064.
The variant "penpen" (constructor 0x31bb60, vtable 0x485ef0) is for fight 14 only.

## 8. All clips of this fight (length in f at speed 1; events)

**Steps, not frames** (added; measured in the emulator, work/checkb/a3.mjs and a6.mjs, same for Shinji, Rei and the girl): a clip that starts by a request blends in from frame -6. Step 1 is the step in which the request is taken: state and slot are new, the pose is still the old one. Step 2 shows frame -6, step 8 frame 0. So **frame f of the clip is there in step f + 8, and the state lasts L + 8 steps** (punch 62 f: 70 steps, kick 65: 73, grab 60: 68, flinch 45: 53, struggle 110: 118, strike 135: 143), then idle blends in the same way. A button in the last steps starts the next clip without a pause.

| set | clip: length, use |
|---|---|
| 001/a01 | 1: 60, 2: 160 idle, idle hurt; 5: 120 cower (invincible 1); 6: 135 guard; 10 to 13: 60 walk (150, 100, 100, 150 cm); 15: 34 (240 cm), 16, 17: 40 (200 cm) run; 20 to 23: 34, 34, 33, 33 step; 40: 50 small, 41: 70 middle, 42: 80 large (event fall 1 14 30 39 44; frame 30 sound 1023); 43: 60 down; 44: 150 get up; 45: 152 dying (sound 1011 at 60, 110); 60: 62 punch (bit 1 at 31 to 50); 61: 65 kick (bit 2 at 28 to 36); 80: 60 grab (bit 4 at 25 to 40); 81: 45 let go (event 13 at 0); 82: 40 hold; 91, 92, 93: 60 (sound 1059 at 0) |
| 002/a01 | 1, 2, 3: 110, 4: 160 idle by stance 0 to 3; 45: 180 dying, 40 cm forward (sound 1011 at 60, 110); 47, 48, 49: 65 hurt part 0, 1, 2; 60, 61, 62: 110, 80 cm backwards, one for each stance 0, 1, 2 (corrected: all used, section 4); 64: 90, 65: 81 feeler 1, 2 comes out |
| 213/a01 | 1: 80 idle; 10: 100 walk, 140 cm; 40: 45 flinch (sound 1042 at frame 1, bone 1001); 45: 106 dying, never seen; 60, 61, 63: 135, 62: 140 strikes (sound 1010 at frame 1, bone 900) |
| 301/a01 | 1: 60 stuck; 2: 70 grow (frame 30 sound 1025); 3, 6, 9, 12: 40 (frame 0 sound 1022); 4, 7: 62; 10, 13: 60; 5: 20, 8: 25, 11: 36, 14: 32 (sound 1025 at frame 30, so only in 11 and 14) |

Event sounds have volume 0.4 and sit at the bone named (900 if none is named).

## 9. Sounds, voices, texts

| when | what |
|---|---|
| 213 is ready and the manager is free (first steps) | voice 137 sta0010003 |
| a feeler sticks in Rei (again), after 137 was said | voice 136 sta0010001 |
| Rei, 30, 60, 120, 150 s | voice 37 rei0010006 |
| Rei is hit (by Shinji) | voice 36 rei2001021 |
| Rei dies | voice 38 rei2001024 |
| Shinji strikes | voice 116 snj0050457, 117 snj0150097a, 118 snj0050484, one of three |
| Shinji is hit | 34, 35, 36 rei2000002, rei2000003, rei2001021, then 114 snj0150097b or 115 snj0050479 |
| 5th effective blow on the girl's body | Talk window, no picture: ダメだ効いてない！ then centre text 138 Ｌ２ボタン・Ｒ２ボタンで「触手をつかむ」ことができます (the fight stands still) |
| 10th | Talk window: 殴ってもダメだ、別の方法でなんとかしないと！ (kind 4: may interrupt) |
| a feeler sticks | sound 1068 at its root every 300 to 450 f |
| a feeler grows / swings out / is drawn in | 1025 / 1022 / 1022 |
| caught / blow of Shinji / strike of the girl | 1023 / 1064 / 1065 |
| lost | voice snj020010064, jingle 26 |

All voices of kind 2 have no text. Rules of the queue: rules.md 5.3.

## 10. How it goes

1. `<battlebegin>`: the feelers are in Rei within a few steps (no clip, no voice: the first two attaches are silent). Rei struggles three times in a row (slot 62): 3 times 118 steps with one idle step between them = 356, 240 cm away from the girl. The girl follows as soon as she is 270 away or more, until 230. In the emulator (seed 1, no input): she walks from step 245 after the picture is there, and stops at 226 to 228 cm; then the arms hang between them. (corrected: slot and steps.)
2. Every 30 to 60 s Rei struggles once more (80 cm), at once if Shinji hits her or if the girl is nearer than 200. The girl walks after her.
3. The player goes to one feeler, from the side of the line between the two (the wall stops him in the middle), punches it up to four times (each blow makes the girl strike with the feeler of his side if her cooldown is over) and holds L2/R2.
4. First one out: Rei plays 64 or 65, her stance follows the other one. About 28 s until it begins to grow again (drawing in + 1500 f).
5. Second one out in this time: won. Too late: the first is back with 75, later 50 points.
6. Rei's points: 165 s for everything. At 150 s she cries for the last time.
7. Rei dies: slot 45, voice 38, feelers still stuck are drawn in after 30 and 60 f; the lose event ends the fight.

Fastest possible with two free hands: four blows (about 250 f) + grab (25) + 60 f, twice.

## 11. Differences to the other notes, and open points

- **rules.md 4.2 and 5.4:** the bits of 213.+0x2e8 and voice 136 mean "sticks in Rei", not "held".
- **rules.md 5.5:** sound 1068 comes while a feeler is stuck, held or not.
- **combat.md 8.2, 3.3 and 8.5:** 342 to 346 steps, both are right (corrected: section 6.2, the hidden fraction above the maximum), 272 and 201 for 75 and 50; Rei's 9901 steps = 165.0 s, not 167 s (rules.md has it right).
- **combat.md 8.4:** onHitTaken goes to the girl's mind for every touch of a feeler, also with result 4.
- The invisible wall (+0x2dc) and the blue colour of the feelers are in no other note.
- (corrected, was [?]) The wall does not stop the camera: camera walls are only shapes with mask 0x2000 (0x2e2950), and this one has 0x100 (0x2f5960). The rail camera of this fight does not look at the lock anyway.
- **[?]** What the voice manager does with voice 137 when the window is still opening: it is asked again every step until accepted, so it is heard at some moment of the first seconds.

## 12. Names

mind 103: `cooldown` +0x164, `keepNear` +0x15c, `keepFar` +0x160, states SEARCH, FIGHT, WALK. mind 102: `struggleTimer` +0xd8, `firstStruggles` +0xdc.
chr 2: `girl` +0x2c4, `feelersInMe` +0x2cc, `silentAttaches` +0x2cd, `cryTime` +0x2d0, `cries` +0x2d4.
chr 213: `feelers` +0x2c8, `wall` +0x2dc, `victim` +0x2e0, `withdraw` +0x2e4, `stuckBits` +0x2e8, `bodyHits` +0x2ec.
chr 301: `catcher` +0x34c, `goal` +0x354, `heldNode` +0x37c, `pullTimer` +0x380, `restTimer` +0x384, `hiddenTimer` +0x388, `grown` +0x38c, `stretch` +0x398; states START, HIDDEN, GROW, STUCK, DRAWN_IN, WINDUP, STRIKE, RETURN.
