# Hitting, damage, being hit, dying, catching and throwing

Owner: reader "combat". Written from the original program so that nobody has to open it again for this part. Numbers in brackets like 0x30bb90 are the function they come from.
Marks: nothing = read in the code or data (float formulas checked in the disassembly unless marked **[C]**, which means only the decompiled text was read); **[I]** = inferred; **[?]** = unknown.
Conventions as in body.md: slots and clip numbers decimal, `cmn[0x40]` = value at BYTE offset 0x40 of cmnparam.hpd, `rec` = chrparam record, angles in degrees unless said, forces are impulses in N s, one step = 1/60 s, `dt` normally 1, cm and m/s, a character looks along its local -z. `look(v)` turns +z onto v.

Neighbours: states, requests, clips, falling, wrestling pose = **body.md** (4, 4.9 to 4.11, 6, 9). Buttons, chain window seen from the player, vibration table = **control.md** (2.4, 4.5, 4.7). Win and lose conditions, voices = **rules.md** (4, 5). Decoded tables = **attacks.json** (atkparam) and **params.json** (chrparam, cmnparam).

## 0. Short version

1. An animation event switches hit shapes of a character on. While they are on, every frame each attacker is tested against everybody else's body shapes. The first touching pair counts.
2. The victim remembers (attacker, shape group) for `invincibleFrames` (mostly 30). So one blow hits each victim once, but it can hit several victims. Friends are hit too.
3. Damage = power of the attack, for Eva-01 plus 1, 2 or 3 times `extraPower` by sync rate. No weight, no percent of HP, no chance. Guarded: exactly 1 point.
4. Reaction small, medium, large. Large throws the victim backwards in an arc and leaves it lying (if it has clip 42). Everything else pushes it along the ground by force / weight.
5. **There is no hit stop and no camera shake on hits.** A mark, a sound, and vibration when the player is hit.
6. A thrown object hurts by touching, not by hit shapes, once, with the thrower's attack record (Eva-01: 6 points).
7. Dead fighters stay. Objects vanish, break or burn.

## 1. atkparam.hpd

### 1.1 Layout (loader 0x351c00; all little endian)

Header as chrparam (body.md 8.1): `"0dph"`, u32 version 2, u32 kind, u32 nStructs, u32 nKeys, 16, 12, u32 structTable, u32 keyTable. Struct table entries {id, size, count, offset}; key entries (12 bytes) {key, structId, index}.

| struct | size | count | fields |
|---|---|---|---|
| ChrParam | 16 | 18 | u16 chr number, u16 0, u32 struct id, u32 count, u32 first index into TecParam |
| TecParam | 28 | 90 | +0 u16 motion id, +2 u16 0, +4 u16 near, +6 u16 far (cm), +8 f32 direction (rad), +0xc f32 effective angle (rad), +0x10 u32 struct id, +0x14 u32 count, +0x18 u32 first index into OneParam |
| OneParam | 28 | 141 | below |

| OneParam | type | name in attacks.json | meaning, where used |
|---|---|---|---|
| +0x00 | u16 | id | number that event 8 `attackID` selects |
| +0x02 | u16 | power | points (0x30bb90) |
| +0x04 | f32 | force | impulse N s (0x2f5870) |
| +0x08 | f32 | dirXDeg (file: rad) | upward angle of the impulse |
| +0x0c | f32 | dirYDeg (file: rad) | sideways angle; 0 in every record |
| +0x10 | u16 | invincibleFrames | how long this victim ignores this blow afterwards |
| +0x12 | u8 | blow | 0 none, 1 small, 2 medium, 3 large |
| +0x13 | u8 | calc | 1 normal, 0 no damage |
| +0x15 | bits | ignoreInvincible (1), ignoreFriends (2) | 0x30c0a0 |
| +0x16 | u16 | mark | chr number of the hit effect, 0 none, 432 = by damage |
| +0x18 | u16 | sound | effect sound, 0 none |
| +0x1a | u16 | extraPower | per sync level (0x30bb90) |

`near`, `far`, `direction`, `angle` of TecParam are **not** used for hitting. Only the computer's minds read them to choose an attack (opponents' spec).

A character or motion without a record gets the default record (0x351c00): motion 60, near 0, far 50, angle 45; one attack: id 0, power 1, force 150, invincible 30, blow 0, calc 1, no bits, mark 432, sound 0. Lookups: chr 0x351a60, motion id 0x352050, attack id 0x3520d0. All values: section 10 and attacks.json.

### 1.2 Which record is active (stats, 0x2fb400)

```
stats (chr+0x3c): rec +8, fraction of HP +0x10, holdDistance +0x14, attack chr +0x18, motion record +0x1c, attack record +0x20, motion id +0x24

select(motionId, id) 0x2fb400:  if (stats has no attack chr) return
                                motion = find(motionId); attack = motion ? motion.find(id) : 0
new clip (commit, 0x2dfb00; only set < 10):   select(motion id of the new slot, 0)
event 8 attackID(n) (0x2defc0):               select(motion id of the running slot, n)
event 22 damagetocatchtarget(n), n >= 0:      select(motion id of the running slot, n)
motionRecord() / techniqueRecord():           what is selected, else the default record (0x2fb480, 0x2fb4c0)
```

Records go by **motion id** (after the slot map of body.md 1.3), not by slot: the piano variant's slot 69 plays 507 and uses record 507.

HP: numbers below 300 use the table's record itself (unless vt 0x4c says 1: only 214 in the music game), so **characters with the same number share their HP**; numbers from 300 on get a copy (0x2fb270). That matters in fight 8 with its five 208: a hit on one takes points from all, only the one that is hit dies, and every newly made one fills the points up again (0x2fb270, read). HP starts at hpMax. changeHP(int) 0x2fb310 clamps to 0..hpMax. changeHP(float) 0x2fb350 collects the fraction, passes whole points on, HP < 1 becomes 0.

### 1.3 Hit shapes and the events that switch them (event 5 `collision on, bits`, 0x2f4e10)

A node of the .hat file has a mask (u16):

| bits | name in the files | on whom |
|---|---|---|
| 1 2 4 8 | attack1 to 4 | attacker |
| 0x10 to 0x80 | damage1 to 4 | body that can be hit |
| 0x100 to 0x800 | move1 to 4 | walking against each other and the map |
| 0x1000 to 0x8000 | other1 to 4 | more attack shapes, grab shapes |

```
event 5 (on, bits):
  if (bits & 0xf00f) attackBits +0xa8:  on ? |= bits & 0xf00f : &= ~(bits & 0xf00f)
  if (bits & 0x00f0) bodyBits   +0xac:  on ? |= bits          : &= ~bits            // the whole value
  move bits alone: nothing
```

attackBits starts at 0, bodyBits at 0x10. No clip of any character in the game switches body bits (all animseq.asd files searched); nobody becomes unhittable that way, only by event 14.

Shapes that the files contain (node number of the model: bits = radius in cm, or box size):

| chr | attack and grab shapes | body (damage1 + move1) |
|---|---|---|
| 1 | 701: a1 r7, a3 r50 (grab); 700: a3 r50 (grab); 801: a2 r8 | 900: 2 spheres r45 |
| 2 4 5 7 8 9 | 701: a1 r7; 801: a2 r8 | the same |
| 101 | 701: a1 r12, o2 r50 (grab); 700: a2 r12, o2 r50 (grab); 801: a3 r15; 800: a4 r15; 1056: o1 r12 | 900: 2 spheres r60 |
| 102 103 104 | 701: a1 r9; 700: a2 r9; 801: a3 r10; 800: a4 r10; 1001: o1 r5 | r60, r60 |
| 105 | 701: a1 box 55 x 245 x 10 (sword); else as 102 | r60, r60 |
| 106 | 701 a1 r9, 700 a2 r9, 801 a3 r10, 800 a4 r10, 1001 o1 r5; second file: 801 o1 r20, 1074 a1+o2 r12 | r60, r60 |
| 107 | 701 a1 r9, 700 a2 r9, 801 a3 r10, 800 a4 r10, 800 o1 r20, 1074 a1+o2 r12 | r60, r60 |
| 201 | 701 a1 r10, 700 a2 r10, 104 a3 r23 | r48, r50 |
| 216 | 104 a3 r23 | box 150 x 235 x 140 |
| 217 ball | none (touch) | r15 |
| 218 | 701 a1 r11, a3 r15; 801 a2 r11 | r50, r50 |
| 219 | 700, 701, 1001: a2 r5 | r27 |
| 213, 215 / 214 | feelers (section 8) / effects (2.4) | r45, r45 / r80 |
| 302 | 900 a1 r60, move2 r68 | r57 |
| 402 fork | 900 o4 r40 (touches the map only) | none |

700 and 701 hang on the hands, 800 and 801 on the feet **[I from the clips]**. (Left or right: rec flag 4 says which hand carries a thing, 6.3.)

Windows (frames of the clip, bits in event numbers) with the attack id that event 8 sets at the same frame. Eva-01's punch, kick, special and air attacks: control.md 4.5. The others:

| chr, clip | windows [from to: bits, id] |
|---|---|
| 1/60 31-50: 1. 1/61 28-36: 2. 4/60 41-60: 1. 5/60 31-50: 1. 5/61 33-52: 2 | id 0 |
| 101/507 (piano) | 58-66: 4 |
| 101/510, 511 (sword, wrestling) | 48-56: 1; 32-40: 0x1000 |
| 101/522 (bacillus finisher) | 12-30: 4 |
| 102, 104 /60 | 13-20: 1, 0; 40-48: 2, 1; 69-79: 1, 2; 118-130: 2, 3; 169-180: 1, 4; 217-225: 2, 5 |
| 102, 104 /61 | as 101/61 |
| 102, 104 /62, 63 | 40-75: 2; 53-66: 8 |
| 102, 104 /55, 56 | 8-20: 4; 17-24: 4 |
| 105/60 | 50-73: 1 (id 0 at 51); 162-180: 1, 1; 244-285: 1, 2 |
| 105/61 | 78-90: 1, 0; 127-175: 1, 1; 262-273: 1, 2 |
| 105/115 | 40-54: 1 |
| 106/60 | 18-30: 2, 0; 59-66: 4, 1; 97-115: 1, 2 |
| 106/61, 62 | 18-26: 0x1000; 20-45: 0x2000 |
| 106/63 | 25-34: 8, 0; 78-90: 4, 1; 116-130: 8, 2 |
| 106/115 | 14-25: 0x1000 |
| 107/60, 63, 64 | 20-40: 0x2000; 19-30: 4; 17-57: 1 |
| 107/61 | 16-30: 4, 0; 62-70: 8, 1; 97-111: 4, 2 |
| 107/115 | 43-57: 0x1000 |
| 201/60, 63 | 50-104: 4; 50-75: 4 |
| 201/64, 115 | 43-65: 1 and 2; 30-50: 4 |
| 213/60 61 62 63 | 60-70, 65-85, 60-70, 65-85: 1 (shapes of the feelers) |
| 216/60 to 63 | 70-100: 4 |
| 218/60, 61, 115 | 43-61: 1; 30-56: 2; 50-66: 4 |

Every such clip also has the "off" event with frame 2^31, and those run when the clip ends **or is dropped** (0x2a7810, animation.md): an interrupted attack leaves no shapes on. Nothing else resets attackBits.

105 has attack ids 0 to 3 in the table, but its clip 60 only uses 0 to 2.

## 2. The hit pass

### 2.1 Where it runs

0x2f94f0 (order 5100) makes this frame's list: fighters, then objects, then effects (world+0xac, count +0xb0, fighters and objects +0xb4). After the updates and the physics, 0x2f96b0 (order 6300) does:

1. refresh the world positions of all hit shapes (0x295730);
2. ground step for every fighter and object in list order (body.md 5.1). Thrown objects hit here, see 6.5;
3. shadows;
4. fighters and objects as attackers (2.2);
5. effects as attackers (2.4).

So hits use this frame's final positions. The reaction a hit asks for (`nextState`) starts in the next update of the victim. 0x2f8c90 is only a destructor; 0x2f9150 sets the manager up and creates the tasks 0x483640 (order 6100, afterPhysics) and 0x483660 (order 6300, this pass).

### 2.2 Fighters and objects

```
for A in bodies (list order), if A has shapes and A.attackBits != 0
  for B in bodies (list order), if B has shapes and B != A
    if (!A.grabbing)
      bits = A.attackBits & ~B.alreadyHitBits(A)          // vt 0xd0, 0x2dff50: OR of the masks in B.hitMemory from A
      if (bits && B.bodyBits && overlap(A.shapes with bits, B.shapes with B.bodyBits))
        B.takeHit(A, mask of the attack node that touched) // vt 0xa4
    else if (A.held == 0 && A.holdType == B.rec.grabType)
      if (overlap(A.shapes with A.attackBits, B.shapes with 0x10)) catch(A, B)      // section 6, 0x2de6d0
```

- `grabbing` (+0x21c) is 1 in state 12 (body.md). The grab type is the one the player's or computer's grab chose before.
- Nobody is left out by side: **friends hit friends**. Only an attack with `ignoreFriends` does not (214 clips 60 and 61, 303).
- Several victims per blow: yes, all in the loop. Several catches: no, `held` is set after the first.
- The order only matters when two hit each other in the same frame: both hits count (the state changes only later) **[I]**.
- overlap 0x2959b0: walks A's shape files (own, then linked ones such as a carried object), for each B's; the first touching pair wins and stays readable for the contact point. (corrected: box against box, 0x296040, adds 0.001 = 0x3a83126f to the size of each of the nine cosines between the sides, at 0x296110 to 0x296130, before the 15 tests. So boxes meet a little before they touch, by 0.001 of the other's half sizes added up: 1 to 2 cm at a wall 2000 long. Balls have no such margin, 0x296600, and a ball that just touches a box counts. Checked with 12000 pairs run in the program.)
  (corrected: a ball against a box, 0x296600, does not make up for the length of the box's axes. With s = the length of an axis, a = the way along it, h = its half size: the part outside is |a| - s * min(s * |a|, h), a being taken with the axis divided by s. That is 0 inside only if s is 1. The big walls of map 2 have axes of 0.99991 to 1.000004, bone 504 for one: a fighter's ball meets such a wall 0.1 cm later than a true box, and stands or slides otherwise. Measured by bisection in both programs, fight 16.)
- (added) What is up to date in 0x295aa0: the shapes are taken with the frames as they are now, but the balls of the **groups** around them are those that 0x295790 has worked out last, and it does so only for the character whose turn it is. Who has moved himself in his update (107 in its dive, 50 cm a step) is therefore looked for in his groups of a step before until it is his turn; what lies outside of them is not found. Measured in fight 20 (fight20.md 4).
- Shape pairs: sphere and box, all combinations.

### 2.3 hitMemory: one blow, one hit

`hitMemory` (+0xd4): up to 20 entries {attacker, mask, time}. A 21st is dropped, then that blow would hit again every frame.

```
alreadyHitBits(A) 0x2dff50 = OR of mask over the entries of A
remember 0x30c320(A, mask, t): same attacker and same mask: time = max(time, t); else append
every update 0x30c250 (from 0x30b4f0): time -= dt; <= 0: entry removed
t = attack.invincibleFrames / clipSpeed of A's running clip      // 30 at 1.058 = 28.4 frames
```

- Per attacker and per shape group. A second attacker, or the same attacker's other hand, hits during that time.
- A window longer than the time can hit the same victim again if it is still touched: 105/61 blow 2 (48 frames), 105/60 blow 3 (41), 201/60 (54), 102/62 (35), each with 30; 107/62 (its beam 439: 40 frames with 15, so up to three times 8 points).
- attacks with invincible 0 (grabs, throws in a wrestling clip) leave no lasting entry.

### 2.4 Effects as attackers

Event 16 `effect(id, on)` makes an effect character; if it has hit shapes it belongs to the maker (0x2fde80): owner +0xd0, his stats +0xd4 (counted), his motion record **of that moment** +0xd8, attack id +0xdc = 0, side copied. Its techniqueRecord (0x2fe650) is the attack with that id in that motion record; onHitGiven goes to the owner (0x2fdf10). When the owner disappears the link is dropped (0x2fe670).

```
for E in effects with shapes and attackBits != 0
  for B in fighters and objects, B has shapes, B != E.owner, B.set < 10
    same test as above -> B.takeHit(E, mask)
  if (E.+0xe5 && map has shapes && overlap(E.shapes 0xf00f, map 0x100)) E.touchesMap()      // vt 0x7c; base: nothing
```

(corrected: the shapes of an effect that its own clip carries along are where it was **one step before**. The clip writes the new place into the root's frame, but its world matrix is only made anew at the end of the step, 0x29cb10 -> 0x29d050; before the overlap 0x295790 brings just the frames of the shapes themselves up to date. Measured with 440 in fight 16, which goes 19 cm a step: ball = place of the step before + turned offset. Its blow then lands one step later. Corrected again: the same is true for its **turn**. The beam 439 of 107 is turned by its owner in every update and strikes where it pointed a step before, measured in fight 20.)

Set 10 and higher (cutscene bodies) cannot be hit by effects.

| effect | clip: attack window | shape | made by |
|---|---|---|---|
| 403 | 1: 30-280; 2: 45-260 | r18 (corrected: grows with the clip to 6250 and 850, 0x2aba30, 0x2abc90; the ball of its node, 3531.9, stays: fight05.md 2) | 101 fork (0x310ee0, event 1), 0x30eb50 |
| 407 | 190-220 | box 20 x 25 x 1064 | a mind (0x329d80), not a clip |
| 411 | 180-225 | box 100 x 100 x 600 | 214 clip 61 |
| 413 | 30-75 | r152 (grows, but the ball of its node keeps it at 152.4: fight05.md 3) | 214 clip 60 at frame 25 |
| 439 | 110-150 | box 140 x 140 x 1200 | 107 clip 62 |
| 440 | 50-100 | box 100 x 100 x 100 | 218 clip 62 |
| 441 | 172-195 | box 140 x 140 x 1400 | 218 clip 63 |

For an effect the "attacker's rotation" in the impulse is the effect's own.

### 2.5 ignoresHit(attacker, attack, mask), vt 0xd4

```
base 0x30c0a0:
  if (attacker && hitMemory has exactly (attacker, mask)) return true
  if (!(attack.ignoreInvincible) && invincible +0x221) return true          // event 14
  if (attack.ignoreFriends && (attacker == me || both sides != 0 && sides equal)) return true
  return false
fighters 0x2df620:  base || (!attack.ignoreInvincible && state == 15)       // getting up
```

`ignoreInvincible`: 101 motions 115, 501, 502, 536; 214 motion 61; 218 motion 116.

Class versions: 2 (Rei, 0x30c870) ignores everybody who is not on her side. 214 (0x31c820) ignores all while +0x2c4 = 1 (gone). 213 0x316380: already-hit bits = AND over the body and both feelers.

## 3. Damage

### 3.1 0x30bb90(victim, attacker, mask, guarded, hit)

```
hit = { attacker, victim, u8 result +8, u8 blow +9, real +0xc, raw +0x10 }
attack = attacker.techniqueRecord()
if (mask != 0)                                                   // 0 only from event 22
  if (victim.ignoresHit(attacker, attack, mask)) return 4        // nothing at all happens
  victim.remember(attacker, mask, t)
if (attack.calc != 1) return 2                                   // no points, but the reaction still comes (fighters)
switch victim.rec.damageRule:
  0: raw = attack.power
     if (attacker.type >= 3)
       s = attacker.sync()                                       // vt 0xdc: Eva-01 its shown rate, everybody else 0
       raw += extraPower * (s >= cmn[0x6c] 1.0 ? 3 : s >= cmn[0x68] 0.6 ? 2 : s >= cmn[0x64] 0.4 ? 1 : 0)
     real = guarded ? 1 : raw
  1: raw = real = 0
  2: raw = 1; real = guarded ? 0 : 1
hit.real = real; hit.raw = raw
victim.loseHp(real, attacker, guarded)
victim.addSync(guarded ? cmn[0x34] = +0.002 : cmn[0x38] = -0.01, cap 1.0)       // only Eva-01 has a rate
return guarded ? 3 : 1
```

Results: **1 hit, 2 no damage, 3 guarded, 4 ignored**.

No other term exists: weight only slows the push, there is no percent-of-HP damage, no random part.

Eva-01's blows by sync rate (computed from the table; she starts a fight at 0.431):

| blow | below 0.4 | from 0.4 | from 0.6 | from 1.0 |
|---|---|---|---|---|
| punches and kicks 1 to 5 | 1 | 2 | 3 | 4 |
| sixth punch, sixth kick | 2 | 3 | 4 | 5 |
| special (62), air 56 | 3 | 5 | 7 | 9 |
| air 55 | 2 | 4 | 6 | 8 |
| throw in wrestling (115, 536) | 8 | 10 | 12 | 14 |
| thrown object | 6 | 6 | 6 | 6 |

(The object is the attacker of a throw, its own sync is 0, so extraPower 1 of motion 88 never counts.)

### 3.2 loseHp 0x30be30

```
if (death != 0 || noDamage() || points == 0) return
changeHP(-points); if (HP < 1) die()                             // vt 0xf4
noDamage() 0x2dfe00 = +0x222 (<chrnodamage on>) || ridden +0x277
```

- `<chrnodamage on>`: hits land, push, sound and count for the attacker's sync; only the points stay (used in fights 8, 16, 19, 20).
- A hit on somebody already dying still gives result 1 (mark, push, sync for the attacker).
- While `ridden` nobody else can hurt or move the victim; event 22 lifts that for its own blow.

### 3.3 Classes with their own damage

| chr | what | where |
|---|---|---|
| 105 (fight 12) | not held: normal, and the points are summed (+0x2c8) while it is not grabbable and has no super armour. Sum >= 15 (cmn[0x178]): sum = 0, +0x2d3 = 1. **The same hit**, if its result is 1 and 105 is not held (corrected: not the next one; 0x3112b0 runs takeHit first and tests +0x2d3 afterwards; after a guarded blow the next hit with result 1): stance 3, slot 47 then idle, +0x2c4 = 1 (now it can be grabbed), its mind waits 300 frames (mind+0x140). Another hit of any result except death while grabbable and without super armour: sum = 0, +0x2c4 = 0 again. Held: a hit by an attacker with rideAction 2 (the throw 115) takes HP normally; every other hit takes the same number from `catchesLeft` +0x2cc (start 3, cmn[0x174]); <= 0: dies by the sword (vt 0x118, 0x311710); else slot 48 after technique 201, slot 49 after 202 | 0x3112b0, 0x311410, 0x3116c0 |
| 217 ball | normal hit first. HP only falls through motion 522 (state is set to 14 before). A hit by motion 522: +0x2cd = 1, setAir(1), sound 1043 (cmn[0x1f8]); HP < 1: body fixed, no walking collision, state 17; else push (0, 30, 0), turns to the force, forceIdle | 0x30dd20, 0x30dec0, 0x30df40 |
| 2 Rei | loses cmn[0xd4] = 0.01 HP every update (not times dt): dead in update 9901 = 165.0 s (corrected: not 10000; 0x2fb350 makes the whole number 0 as soon as less than 1 is left) | 0x30c4d0 |
| 4 (fight 15) | HP < 2 while its talk still runs: hit ignored with result 2. Else each result 1 hit counts +0x2c4 0, 1, 2, 3, 4 and sets a goal +0x2cc = 2, 4, 6, 8, 11 (rules, talk) | 0x3131b0 |
| 106 | after any hit with HP <= 30 percent (cmn[0x1b8]), once: chr 337 appears at its node 100 ("RootBox"), pushed 200 N s along 106's local +z with hit point 11 cm lower, the node is hidden, 106 walks through it for 50 frames (+0x2c8) | 0x311db0, 0x311e90 |
| 201 | hit in slot 60 or 61 while in its own shape: asks for slot 47 first (hurtPart 0) | 0x31ea50 |
| 202 to 212 | after result 1: pieces fly off: power 1: 1 piece, 2: 2, 3 and more: 1 of another kind (effects 404/405, 420/421) **[C, looks only]** | 0x314fa0, 0x3152b0, 0x3149b0 |
| 213 | feelers: section 8. Body: 5th and 10th hit give a line of speech | 0x316400 |
| 214 | an ignored hit (result 4) is told to its mind, once until reset. `soundevent` (fight 5): every ignored hit by effect 403 clip 1 that it is told of is counted (corrected: only those, at most one per wave and answer; 0x31c6c0), (+0x2e8), the 5th starts the talk 0x9f to 0xa1. That is all `soundevent` does | 0x31c6c0, 0x31c850 |
| 303 pin | normal, but its body's force stays as it was | 0x30f430 |
| 1, 5 | speech only | 0x31ace0, 0x31be40 |

## 4. Being hit

### 4.1 Fighters: takeHit 0x2de2d0

```
takeHit(attacker, mask):
  guarded = state == 9 || state == 10                             // no look at the direction: a guard covers all sides
  r = damage(me, attacker, mask, guarded, hit); if (r == 4) return 4
  attack = attacker.techniqueRecord()
  v = attacker rotation * rotY(attack.dirY) * rotX(attack.dirX) * (0, 0, -force)     // 0x2f5870; dirX > 0 = upwards
  k = 0
  if (superArmor)            ;                                    // no reaction and no push at all
  else
    if (r != 3 && death == 0)
      k = attack.blow
      if (ridden) { v = 0; k = 0 }
      else if (state == 2 && attacker == my wrestling partner) k = 4      // also if blow is 0
      else if (air == 1) k = 3                                    // also if blow is 0
      if (k != 0) k = hurt(k)                                     // below; the size that really plays, or 255
    if (k == 3)
      push = v                                                    // kept for event 11 of the clip
      v.y = 0; my rotation = look(v)                              // at once: faces where the blow came from
    else
      v.y = 0; body.push(v)                                       // at once: speed += v / mass
  hit.blow = k
  mark and sound 0x30bec0(me, hit, v)                             // section 5
  attacker.onHitGiven(hit)                                        // 4.6
  mind.onHitTaken(hit)
  return r
```

So: guarding, dying and refused reactions still get pushed along the ground. Super armour takes the points and nothing else. The impulse has the direction in which the **attacker looks**, not from attacker to victim. Result 2 (`calc` 0) with a blow still knocks over: 219's motion 60 does (blow 3, 300 N s, no points).

hurt(k) 0x2e07b0, needs canRequest(16) (body.md 4.1: everything but dying 17 and script 18; also down 14):

| k | slots tried in this order (table 0x478350) | then |
|---|---|---|
| 1 small | 40, 41, 42 | idle |
| 2 medium | 41, 42, 40 | idle |
| 3 large | 42, 41, 40 | 42: state 14 with slot 43 (lies, loops). Others: idle |
| 4 by the wrestling partner | 107, not checked | idle |

Returned size = slot - 39, so a large blow on somebody without clip 42 (105, 107, 201: slot 41; 213, 214: slot 40) counts as medium or small: no flight. The other way round, 4, 5 and 218 have no clip 41, so a **medium** blow plays 42 and throws them down like a large one. None of the three: 255, pushed only.

While down (state 14) hits land as always: medium and small ones play 40 or 41 from the ground **[I: nothing in the code forbids it]**. Getting up (15) is safe, except from `ignoreInvincible` attacks; afterwards noGrab = 30 frames without being grabbed (body.md 4.4).

### 4.2 The push (all numbers computed: v = N s / kg)

Friction on the ground 2.8 * 9.80665 = 27.5 m/s^2 (body.md 5.3), so the way is v^2 / 55 m.

| blow on | kg | 150 N s | 200 | 700 | 3000 |
|---|---|---|---|---|---|
| Eva 101 to 105 | 180 | 0.83 m/s, 1.3 cm | 1.1, 2.2 cm | 3.9, 28 cm | 16.7, 5.1 m |
| 106, 107 | 220 | 0.68, 0.8 cm | 0.9 | 3.2, 18 cm | |
| 201 | 100 | 1.5, 4.1 cm | 2.0, 7.3 cm | 7, 89 cm | |
| Shinji 1, 218 | 80 | 1.9, 6.4 cm | 2.5, 11 cm | | |

rec weight -1 (2, 208 to 213, 316, 317, 327 to 334, 336, and 103 with `weightmax`): the body is fixed, no push moves it.

### 4.3 Large blow: flight, landing, lying, getting up

1. Slot 42 starts (blend 6). Its event 11 `fallparam` at frame -999 fires at once: push is applied (v / mass, with its upward part), setAir(1), bounces = 1 or 2. Clip speed follows the flight (timeFall). All of that, the key frames and the bounce are in **body.md 4.9** and 6.
2. A bounce keeps `restitution` (0.5) of the vertical speed and friction takes from the rest: `bounce(body)` 0x279050.
3. Landing: dust effect 436 (0x30c190, scale radius / 60, not while `quietLandings` > 0).
4. state 14, slot 43 until somebody asks for getUp: player by button (control.md 4.6), others by their mind. Slot 44, state 15.

| attack | on an Eva of 180 kg: speed up, along | height, time to the first landing |
|---|---|---|
| 4th punch, 300 N s at 60 | 1.4, 0.8 m/s | 11 cm, 0.29 s |
| 101 air 56, 1000 at 45 | 3.9, 3.9 | 79 cm, 0.80 s |
| 106/61, 1000 at 50 | 4.3, 3.6 | 92 cm, 0.87 s |
| 106/62, 3000 at 10 | 2.9, 16.4 | 43 cm, 0.59 s |
| 107/64, 5000 at 10 | 4.8, 27.4 | 1.2 m, 0.98 s |
| 303 pin, 3000 at 20 | 5.7, 15.7 | 1.7 m, 1.16 s |

(Computed without air drag.)

`dragRadius` ("resist radius") only sets the radius for air drag. The rec flags 8 (wall-hit damage) and 0x10 (ground-hit damage) are read **only for objects** (0x2ff460, 0x308f00): a fighter thrown against a wall or the ground loses nothing.

### 4.4 Guard

- state 9 (slot 6) and 10 (slot 85 while lifting): all directions.
- Left: 1 point (0 for damageRule 1 and 2), no reaction, full push without the upward part, mark 438, sound 1025 if the victim is an Eva, else 1060. The defender's sync +0.002. The attacker gets no chain count and no sync.
- Grabs are not stopped by a guard: getGrabbed has no test for states 9 and 10.
- 105's own chain stops when it was guarded (0x311600, body.md 6).

### 4.5 Super armour, invincible

| | who sets it | effect |
|---|---|---|
| superArmor +0x276 | event 23 (clips in body.md 6) | full damage, mark, sound; no reaction, no push; cannot be grabbed |
| invincible +0x221 | event 14 (steps, starts of attacks) | result 4: nothing happens |
| state 15 | getting up | result 4 |
| noDamage +0x222 | `<chrnodamage>` | all but the points |
| ridden +0x277 | slot 108 | no points, no push, no reaction, mark and sound yes |

### 4.6 The attacker's side: onHitGiven 0x2de580

```
if (hit.result == 1)
  count +0x244 += 1; timer +0x248 = cmn[0x74] = 60                 // 0x2dfd70
  if (victim.type >= 4 && not a friend and not me)
    addSync(count * cmn[0x3c] 0.005 + cmn[0x30] 0.005, cap cmn[4] = 5.0)     // the count includes this hit
mind.onHitGiven(hit)
each update 0x2dfda0: if (count) { timer -= dt; if (timer <= 0) count = 0 }
```

Objects as attackers do nothing here (0x2de520 is empty): a throw gives no count and no sync.

### 4.7 Objects: takeHit 0x2fefd0

```
r = damage(me, attacker, mask, 0, hit); if (r == 4 || r == 2) return r
v = impulse as above
if (not held) push(v, position of the attacker's hit shape)         // vt 0x100, 6.4
mark and sound; attacker.onHitGiven(hit); return r
```

All objects have 1 HP. damageRule 0 (304 to 310, 314, 318, 319): any blow of power 1 destroys them. damageRule 1 (302, 303, 311 to 313, 315 to 317, 320 to 337): never. An object that is hit twice keeps the push of both.

## 5. Mark, sound, vibration (0x30bec0, 0x2fe120)

```
mark = attack.mark
if (mark)
  attacker.changeMark(&mark); victim.ownMark(&mark)                  // vt 0x38, 0x3c
  if (result == 3) mark = 438
  else if (mark == 432) real >= cmn[0x184] 10 ? 434 : real >= cmn[0x180] 5 ? 433 : 432
se = attack.sound
if (se)
  attacker.changeSound(&se)                                          // vt 0x40; objects: rec.boundSe if not 0 (0x2f87c0)
  if (result == 3) se = victim is an Eva ? cmn[0x168] 1025 : cmn[0x16c] 1060
make effect `mark` at the contact point, turned to look(-v), clip 1 once, removes itself (+0xe4 = 1); sound there
```

- With mark 0 there is no guard mark either; with sound 0 no guard sound.
- Only 105 has an own mark (0x311a20): with super armour 432; else 434 if its next blow makes it stagger (+0x2d3); else 435 for a stroke while it is held (+0x2d4, cleared by it); else 432 (corrected, was "while it can be grabbed"; fight12.md 2).
- Contact point (0x297380): sphere against sphere: on the line between the centres at the victim's radius. Box as the attacker against a sphere: the same, from the box's centre. Victim a box: where the line from the attacker's centre to the box's centre comes into the box (0x297b10) (corrected: not the nearest point; read in 0x297380 and checked with the oracle, 101's kick against car 305 and sign 315). Without any force (every thrown thing: motion 88 has 0) the mark is turned by -90 degrees about x (added). Override: when data 0x4bece0 is not FLT_MAX that point is used (ground hits of soft bodies).
- A catch shows mark and sound of the catcher's attack record the same way (0x30c040, result 0, real 0): the grabs have mark 0 and sound 1023.
- **Hit stop: none.** No function of this path touches dt or a clip speed.
- **Camera shake: none** from hits. The shake 0x2e2490 has only the script command `camquake` behind it (fight-camera.md).
- Vibration: control.md 2.4. It uses `raw`, so a guarded blow of 10 points shakes like an open one. Only the player's own mind does it.
- Screen flash, slow motion: nothing found.

`weightmax` (103 only, 0x311bb0): weight -1, body fixed, collisions off (+0x211, +0x212): an enemy that cannot be pushed. `deadbody` (Evas, vtable 0x4831a0): the body becomes a soft box with half sizes 1400, 200, 1400 (0x2f8640), cut to 800, 200, 800 by 6.6; **no script of the game uses the word**. `soundevent`: 3.3, chr 214.

## 6. Catching and throwing

### 6.1 Search and grab

Buttons, clips and slots: control.md 4.7. In short: L2 or R2 pressed in state 0, 1, 3, 6, 9, chain sync >= 0.3 (cmn[0x54]; people always 1.0).

```
type = 0x2fae60(me):  put me 50 cm forward for the test; my walking shapes (0x100) against body shapes (0x10)
                      of everybody else who is ready and has rec.grabType != 0: all fighters first, then all objects;
                      the first that touches gives its grabType; nobody: 1
grab(type) 0x2e0c90:  state 12, slot 80 / 100 / 80 for type 1 / 2 / 3; holdType = type; grabbing = 1
```

- The search only chooses the clip. **Whom** you get is decided by the grab shape in the clip's window (2.2), and only among those with the same grabType.
- There is no distance limit, no angle test and no aiming besides that. `best grab distance` (rec +0x74, stats.holdDistance) is the distance at which wrestlers stand, not a range.
- Windows: 101/80 frames 20-30 bits 0x2000 (both hands r50); 101/100 37-47; 523 46-53; 533 35-42; 508 30-60 (0x2000 all); 1/80 25-40, 1/502 35-50, 1/504 30-40 (bit 4, both hands r50); 5/80 30-40 bit 1; 218/100 44-55 bit 1.

grabType of rec +0x10:

| type | who | how |
|---|---|---|
| 0 | all others (people, 102 to 104, 202 to 212, 214, 216, 217, 303, 317, 320 to 324, 326 to 336) | cannot be caught |
| 1 lift | objects 302, 304 to 316, 318, 319, 325, 337 | carried in the hand, can be thrown |
| 2 wrestle | 101, 105, 106, 107, 201, 218, 219 | both stand face to face, body.md 4.10 |
| 3 pull | 213, 215, 301 | the feelers, section 8 |

(Exact list: params.json `caught`.)

### 6.2 catch(A, B), 0x2de6d0

```
B.holder = A; A.held = B
if (!B.getGrabbed(A)) { both = 0; return }
if (A.holdType == 2) A.mind.onWrestle()
A.rideAction = 0
```

getGrabbed of fighters 0x2de940 refuses in states 14, 15, 16, with noGrab > 0, super armour, or dying. (Attacking, stepping and guarding ones can be grabbed; `invincible` does not protect.) Else: catch mark and sound, holdType = A's, rideAction 0, distNow = horizontal distance, hold(forced) = state 2, and for type 2 its mind.onWrestle.

| chr | extra rule |
|---|---|
| 105 | only while +0x2c4 = 1 (3.3) and no super armour (0x3116c0) |
| 201 | never in shape 2 or in one state of its mind; in shape 1 or while walking only if the grabber is within 50 degrees of its view (0x31eaf0, 0x323f90) |
| 219 | through its mind (0x3139d0, 0x32f250) |
| 213 | a feeler: section 8 |
| 302 | also stops the ball |
| otsufinal, katsuragi | holdDistance 200 instead of 160 |

When `held` is set, the player's mind goes on with holding at once and the state becomes 2: the rest of the grab clip is not played. A grab that catches nothing plays to its end.

### 6.3 Carrying an object

getGrabbed 0x2ff160: mark and sound; its hit shapes are appended to the holder's list (only if +0x211 and +0x212 were 0); +0x211 to +0x213 are saved in +0x259 and set (no collisions); throwForce = 0. Consequences of the shared shapes: whoever hits the carried thing hits the holder as well, and the thing itself (it burns or breaks in the hands).

Whenever the holder's node is brought up to date (applyNode 0x2dfe20 -> the object's vt 0xc0, 0x2f8750) and once more each frame at order 6400, after the hit pass (0x2fff60), the carry link does 0x2ffc80:

```
hand = holder.player hand node 0 (+0xd4), or node 1 (+0xd8) if rec flag 4
grip = the object's node with tag 200
if (grip)   rotation = normalize(hand.rot * inverse(grip.rot) * object.rot)       // so that grip and hand coincide
            position += hand.pos - grip.pos                            // grip.pos after the rotation
else        position = hand.pos; rotation = identity
```

(added, measured) The pass at order 6400 takes the hand node as it was last brought up to date, so with the holder's turn from before the hit pass. When a blow turns the holder round (a knock-down), what he holds stays where it was in that step and follows in the next one. Fight 19, seed of `lift1`, step 465: the mask 337 stays; with the new turn it would jump by 103 cm.

### 6.4 Letting go and throwing

- Hold button up: endHold, slot 81 / 101 / 81; its event 13 (0, 0, 0) lets go: 101/81 frame 30, 101/101 26, 1/81 frame 0. No clip: at once.
- Throw: 101 slot 88, event 13 at frame 15: **force 400, yaw 0, pitch 10**. (505 and 509 the same at frame 90.) The direction is where the thrower looks. **The locked target plays no part**; it only helps because the player faces it while walking (control.md 6.5, 7).
- Shinji has no slot 88: he can only put things down.

```
event 13 (force, yaw, pitch) (0x2defc0): body.md 6
object.letGo 0x2ff320:
  carry link deleted; +0x211 to +0x213 as saved; shapes out of the holder's list; flyer = 0
  if (|throwForce| > 0.1)
    push(throwForce, no hit point)
    thrower = holder, throwerStats = his stats (counted), motion and attack record = his selected ones now
    hitsLeft +0x258 = 1
```

So the thrown thing carries motion 88's record: power 6, blow 1, force 0, invincible 30, mark 432, sound 1013.

push (vt 0x100) by class:

| class | what one gets |
|---|---|
| plain object, fighter 0x2ff610 | impulse on the one mass point |
| soft body (304 to 310, 314, 325, 337 ...) 0x309ce0 | without hit point: every corner force * 0.01875. With one: every corner force * 0.0125 + unit(corner - point) * abs(force) * 0.2 * (maxd - d) / (8 * maxd - sum of all d), d = distance of that corner. A corner's change of speed is at most 15 m/s |
| signs 311 312 313 315: 0x31c170 | force * 0.2, setAir(1), then turns by 90 degrees about x in 20 updates (t += 0.05, at most 1; slerp) |
| 302 ball 0x30e720 | force * 0.3 without y, at most 120, only if the last who touched it was 101 |

Speeds of Eva's throw (computed): 304 (10 kg) 6 m/s, 310 and 314 (8 kg) 7.5, cars 305 to 309 (5 kg) 12, signs (8 kg) 10, 315 (10 kg) 8; all 10 degrees upwards.

### 6.5 What a flying thing does

It has no attack shapes. In the ground step its walking shapes (0x100) touch another character's walking shapes, and that is the hit:

```
touchesCharacter(other) 0x2ff680 (soft bodies after their bounce, signs before it; the plain class has none):
  if (other != thrower && hitsLeft != 0)
    other.takeHit(me, 0x100)                       // with the thrower's record; friends too
    hitsLeft -= 1; if 0: thrower forgotten (thrower = 0, stats released)
    if (motion record) me.takeHit(me, 0x100)       // hits itself: a box breaks, a car burns

touchesWall 0x2ff460:
  if (thrower)
    hitsLeft -= 1, at 0 thrower forgotten
    rec flag 8 and motion record: me.takeHit(me, 0x100); else sound rec.boundSe at the centre
```

- It also counts when the thing falls on somebody and stands on him (0x308f00 with standsOn).
- After the first contact with a character or a wall it is harmless.
- The ground does not use the hit up, unless flag 0x10 (6.6).
- An object that was only knocked over by a blow (no thrower) never hurts anybody.
- (added) Reference run, fight 12: 101 throws 325 (8 kg) at 105 from 300 cm: let go 23 steps after the button at sync 0.5 and 29 at 0.3; first step (0, 1.90, 12.31) cm = 7.47 m/s, second 7.43. 105 loses 6 points in the step of the touch at both sync values, 1 when it guards. The thrower gets neither sync nor a count. The box flies on and stays.
- Eva's throw has force 0, and fighters have no part in the collision (their bounceOff 0x2dfef0 is empty): the victim plays the small reaction and stands where it was.

Flags of rec +0x13: 305 to 310 and 314 have 8 and 0x10; 302, 303, 325, 337 have 8 (without effect: damageRule 1); 304 has none of the two: a thrown 304 breaks only on a character, not on walls or the ground.

Signs (311, 312, 313, 315): letting go sets all three collision switches to 0, whatever was saved, and without a throw force they still get push(0, 0, 0), which makes them fall (0x31c0e0). On a character: hit first, then v = mirror(v) * restitution * 0.7 if they approach (0x31c240, 0x31c2a0).

### 6.6 Soft bodies

Eight mass points and 28 springs instead of one point (set up 0x30a230, update 0x308f00).

```
half = half sizes of the first box shape; each at most 4 * min(half.x, half.y, half.z)          // checked: min, not sum
corners (local): 0 (-x,0,-z) 1 (-x,0,z) 2 (x,0,-z) 3 (x,0,z), 4 to 7 the same with y = 2 * half.y
each: mass = rec weight / 8, air radius = 0.5 * diagonal in m, drag 0.2
springs between all pairs, rest = distance at setup:
   k = springK, c = springDamp for the space diagonals 0-7, 1-6, 2-5, 3-4; k = shearK, c = shearDamp for the rest
force (0x279650, vector unit code): F = k * (length - rest) - c * dot(unit A to B, vA - vB);  +F on A towards B, -F on B; metres
```

Ground, per corner below `ground` (0x308f00, checked): y = ground, one bounce(body) if it was not in contact, contact = 1; contact stays while y < ground + 1. From the speed s of that corner **after** the bounce:

- s >= 1.4 (cmn[0x1b0]): landing dust and boundSe, then not again for 30 steps (cmn[0x1b4]).
- s >= 1.5 (cmn[0x1ac]) and flag 0x10 and thrower != 0: me.takeHit(me, 0x100) with the mark at its own centre, then the hit is used up.
- The last corner slower than 0.4 but not 0: thrower forgotten.

Wall 0x309730: every corner v = mirror(v) * restitution * 0.7, then touchesWall. Character 0x3095c0 (only when the touched shape is its own, not a carried one):

```
n = contact normal (0x2ff740: box: the face that was touched; sphere: from its centre)
a = dot(my speed, n); b = dot(other's speed, n)                       // fighters give speed 0 (0x2dff00)
f = (1 + restA * restB) * (a - b) / (mA + mB)                         // raw rec weights, also -1
a' = a - mB * f; b' = b + mA * f
only if they approach: the normal part of every corner's speed = a' (0x309870); the other likewise if it is an object
then touchesCharacter 0x2ff680
```

Pose from the corners each frame: position = middle of corners 0 to 3, axes from sums of corners (0x30a640, body.md 9).

### 6.7 Wrestling blows

rideAttack(a, n) 0x2e11c0: slot 105 for a = 3, else 115 + n; rideAction = a; technique 200 + n. The partner's answer is in body.md 4.10 (a = 2: slot 108 in step with the attacker; a = 3: slot 106, shaken off).

| | damage | how |
|---|---|---|
| 101/115 (536 otsufinal) | 8 + 2 per sync level | event 22 at frame 47 (120), then event 13 lets go |
| 101/510, 511 (sword) | 1 | normal hit shapes; on 105 they cost catchesLeft |
| 101/105, 525 | none | shakes the other off |
| 218/116 | 5 | event 22 at 99, event 13 at 100 |
| 105/115, 106/115, 107/115, 218/115 | 5, force 800, medium | 106, 107, 218 let go at frame 0 and then hit with shapes; 105 hits while holding |
| 201/115 | 5, force 1000, large | hits at 30-50, lets go at the end |

Event 22: `held.takeHit(me, 0)`, nothing if nobody is held. Mask 0 means no ignoresHit and no hitMemory; `ridden` is taken off for the call and put back, so points and reaction come through. (Clip 528, slot 108 of the sword variant, has event 22 too, at frame 47.)

**Being held by somebody**: the player's mind reads nothing while `holder` is set (0x3393d0). He gets free when the other lets go (clip event, end of his hold), when either of them is hurt or dies (leaveState, body.md 4.4), never by pressing buttons.

A held fighter cannot be thrown like a thing: letGo 0x2dea80 ignores throwForce (upright, end of hold). A held thing cannot be used as a weapon: no clip switches shapes on while carrying, its shapes only make the holder a bigger target.

## 7. Sync rate, as far as hits change it

The rate itself (fields, start value 0.431, wobble, shown value following the target, clip speed, healing at 1.0) is in **body.md 7**; the chain window in body.md 6 and control.md 4.5. Only Eva-01 (101, all variants) has one. What fights do to the target value:

| event | change | cap | where |
|---|---|---|---|
| my hit, result 1, on a fighter who is no friend | +0.005 + 0.005 * count: 0.010, 0.015, 0.020 ... | 5.0 | 0x2de580 |
| I am hit, result 1 | -0.01 | not below 0 | 0x30bb90 |
| I guard, result 3 | +0.002 | 1.0 | 0x30bb90 |
| idle / walking / wrestling a fighter, per step | +3.333e-6 / 5e-6 / 1.6667e-4 | 1.0 | 0x2fe920 |

- `count` = hits in a row, each within 60 frames of the last (4.6). It counts hits with result 1 on **anything** that is not 2, 3 or 4, also on objects and friends, but only fighters of another side add to the rate. One blow that hits two enemies counts twice.
- Six blows in a row: +0.010 + 0.015 + 0.020 + 0.025 + 0.030 + 0.035 = 0.135 (computed).
- The cap moves with the wobble count: cap + count of the wobble * 0.001. A target already above the cap is not lowered.
- The shown value, which counts for damage, chains and speed, follows at only 8.333e-5 per step: 0.5 points a second. A long fight is needed to feel it.
- Damage steps 0.4, 0.6, 1.0 (3.1); grab from 0.3; jumps, steps, air attack: control.md.

`<chrsynchrorate rate=N>` (type 5 only): vt 0xe8 (N * 0.01, at once): target and shown set, wobble count 0. 120 in fights 19 and 20: from the start 1.2, so damage level 3 and healing. `<chrsynchroratestop on>` (0x2f8890 with 0): nothing goes through addSync any more; the wobble of 0.001 goes on (0x2fe920 does not ask +0x2dd). on in fights 2, 5, 6; off again in 002/004.

## 8. The feelers of 213 (fight 1)

213 has two parts, chr 301, at +0x2c8 (n = 1) and +0x2cc (n = 2). They are not in the world's lists: 213 updates them, its shape list includes theirs, and everything that touches one of them arrives at 213 and is passed on by comparing the touched shape file (0x316400, 0x316580). The victim is chr 2.

### 8.1 State machine of one feeler (+0xb8; states are objects at +0xf0 ...)

| state | enter | each update | next |
|---|---|---|---|
| 0 start | clip 2 at speed 1000: stuck at once | as growing | 3 |
| 1 hidden (0x317ba0, 0x317be0) | model hidden | timer +0x388 -= dt; at <= 0, if chr 2 is there and has no death object | 2 |
| 2 growing (0x317cb0, 0x317e80) | HP and max HP new: first time 100, then 75, 50, 50 ... (cmn 0xc8, 0xcc, 0xd0 of 100; growth count +0x38c + 1); clip 2 at speed 0.9 + 0.2 * random | stretched so that its tip reaches the bone of chr 2 | clip over: 3 |
| 3 stuck (0x3181b0, 0x3183c0, leave 0x318dd0) | attached: bit number n (value 2 or 4) of 213+0x2e8 set, chr 2 reacts (0x30c8e0: stance n, slot 48 or 49), a line of speech; pull timer +0x380 = 60; rest timer +0x384 = 0; clip 1 endless | 8.2 | pulled out: 4 |
| 4 drawn in (0x318e10, 0x318f90) | tip loose, sound 1022 | link by link: rest length of the first loose link -50 cm, of the others -5 cm per update, not below 0.1; next node nearer than 10 cm: fixed | all in: hidden timer +0x388 = 1500 (cmn[0xb4], 25 s), 1 |
| 5, 6, 7 attack (0x3193d0, 0x319840, 0x319980) | clips 3 * (a + 1), 3 * a + 4, 3 * a + 5 for 213's technique a = 0 to 3: swing out of the chain, blow, back | | growing-like return |

Leaving state 3: the catcher's hold ends (0x2de770), 0x316290: bit n cleared, chr 2 lets go (0x30c970: stance of the other feeler or 3, slot 64 or 65), 213 asks for slot 47, which it does not have: nothing.

### 8.2 Stuck and pulled (0x3183c0)

```
if (caught by C)
  held node = middle of C's two hands (0x2de850)
  HP -= cmn[0xb0] 0.35 * dt;  rest timer = 0
  if (HP == 0) { pull timer -= dt; if (pull timer <= 0) -> state 4 }
else pull timer = cmn[0xb8] 60
if (rest timer >= cmn[0xbc] 120) HP += cmn[0xc0] 0.166667 * dt
else rest timer += dt
every 300 + 150 * random steps (cmn 0x23c, 0x240): sound 0x42c at the root
```

- Full feeler: 0 HP in step 283, out in step 342, 5.7 s of holding L2/R2. Regrown to 75: 212 and 271; to 50: out in step 200 (corrected: the whole number becomes 0 below 1, 0x2fb350, and the pull timer already runs in that same update, 0x3183c0; the oracle agrees).
- Letting go keeps the HP for 120 steps, then they come back at 10 a second. The last 60 steps start again.
- Chain as mass points **[I: only for looks and for the catcher's limit]**: mass 1, air radius 0.1, drag 0.4, both ends fixed, link spring k 2000, c 10, rest length = 10 percent of an equal share of the distance (root to hands and hands to tip separately), in metres; bending 20, 25. Drawn in: mass 0.5, drag 0.35, k 320, c 5, bending 15.

### 8.3 Catching one

`213.getGrabbed`: only if the touched shape is a feeler's, and only in state 3 (0x31a3a0): the inner node nearest to the middle of the hands is taken (0x319f60, never the two ends), effect 406 clip 2 endless there, the sound of the catch, catcher noted (+0x34c). The holder's holdType is 3: slots 80, 82, 81; he can walk (slots 90 + dir) but not throw. letGo clears the catcher of both feelers (0x3165e0, 0x31a560).

The holder's way is limited each frame (vt 0xcc: 0x316630, 0x31a5b0, checked):

```
for (link end p, node beside the held one q) in ((root, node before), (tip, node after))
  u = horizontal unit vector from p to the held node;  w = dot(u, way)
  if (w > 0)  way -= u * w * min(1, |held node - q| in cm / cmn[0xc4] 100)
```

(Links stretched to 100 cm or more stop him completely in that direction.)

### 8.4 Hitting one (0x31a150)

- Own hitMemory per feeler (+0x250), time = invincibleFrames (not divided by the clip speed); already hit: result 4.
- HP -25 (cmn[0xac]) whatever the attack is; rest timer = 0; at 0 HP it goes back to **1**: blows alone never take one out, but four blows make the pulling short.
- Push 0.15 * impulse on the hit node, 0.3 of that on its neighbours. Mark 406 (if the attack has a mark), its sound. Result 1. 213's mind gets onHitTaken with the feeler as victim, for **every** touch, also one with result 4; result, blow and points in that hit are all 0 (corrected: 0x316400). The attacker's onHitGiven is **not** called: no sync, no count.

213's own body: normal takeHit with damageRule 1: never loses points, so KillAllEnemy cannot happen by blows **[I]**; it plays slot 40 when hit (weight -1: does not move).

### 8.5 What counts as pulled out

0x316320: number of feelers with HP == 0 and bit number n clear. `PullTwoFeeler` (rules.md) wants 2 after having seen 0. HP becomes new when it grows again, so **both must be out at the same time**: the second within 25 s plus the drawing in of the first. Chr 2 dies after 165 s (3.3).

213 attacks with a feeler only if that one is not held and has HP (0x3166d0): techniques 0 and 2 use feeler 1, 1 and 3 feeler 2.

## 9. Death

### 9.1 Fighters

die 0x2dfc80, the kinds 0, 1, 2 and when `done` comes: body.md 4.11. In short: slot 45 once, last picture kept; thrown or lying ones just stay in 42/43; `done` when the clip is over, or 600 frames after death at the latest. They are **never removed** and stay in the hit pass: they can still be hit and pushed (no reaction), and nothing switches their collisions off, so they still block the way **[I]**.

Counts as dead for events: `death != 0 && death.done` (0x30bb60). Who asks: KillAllEnemy = all of type 6 (0x305fd0; also true when there is none), DiePlayer = world+0xa8 (0x306170), DieCharacter = the given one, and also when it does not exist (0x3063f0). Table in rules.md 4.

The player: nothing special. From the moment of death his mind does not think (0x2ddd70), a hold ends (leaveState), and the fight script's `<event lose>` takes over after `done`.

Classes: 105 held: 0x311710 = die. 202 to 206 and 208 to 211 turn into the next number instead (body.md 1.3, 0x314220). 2: also cuts the link to 213 (0x30c840). 217: 3.3.

### 9.2 Objects (0x2ff4f0, by rec `vanish`, stepped from 0x30b4f0)

| vanish | who | what |
|---|---|---|
| 0 None | the rest | removed at the next step (vt 0x483a30) |
| 1 Break | 304, 314 | effect rec.breakEffect (412, 408) clip 1 once at the centre, only the yaw of the object; the object is removed at once (0x2fd2b0). (corrected: the effect stays for good, +0xe4 is not set, and it flies on: a copy of the object's mass point with half its speed along the ground, 0 upwards, drag 0.2, until it is down on the map's ground, 0x2fd490, 0x2fd670; the oracle agrees) |
| 2 CarBurn | 305 to 310 | effect 414: clip 1, then clip 2 endless, follows the centre and yaw every step (0x2fd780, 0x2fd910); the model's colour goes from 1 to 0.2 by 0.01 per step (80 steps). Stays, still solid, still can be caught, never `done`; hits do nothing more to its points |

`done` and `remove` are set together for 0 and 1. An object in somebody's hands that breaks is removed; the holder's onRemoved (0x2de220) ends his hold first.

## 10. All attack records

Same numbers as attacks.json. Columns: motion (near to far cm, angle if not 90), then per attack `id: power+extra, force N s @upward angle, invincible frames, blow, mark, sound`. Marks: II ignoreInvincible, IF ignoreFriends, C0 calc 0. Mark is 432 unless given.

| chr | motion | attacks |
|---|---|---|
| 1 | 60 (0 to 150) | 0: 1, 150, 30, small, 1064 |
| 1 | 61 (0 to 130) | 0: 1, 150, 30, small, 1064 |
| 1 | 80 (0 to 150) | 0: 0, 0, 0, none, mark 0, 1023 C0 |
| 1 | 502 (0 to 150) | 0: 0, 0, 0, none, mark 0, 1023 C0 |
| 1 | 504 (0 to 150) | 0: 0, 0, 0, none, mark 0, 1023 C0 |
| 4 | 60 (0 to 150) | 0: 1, 150, 30, small, 1015 |
| 5 | 60 (0 to 150) | 0: 1, 150, 30, small, 1015 |
| 5 | 61 (0 to 130) | 0: 1, 150, 30, small, 1015 |
| 101 | 60 (0 to 150) | 0: 1+1, 150, 30, small, 1015; 1: 1+1, 150, 30, small, 1015; 2: 1+1, 150, 30, small, 1015; 3: 1+1, 300 @60, 30, LARGE, 1020; 4: 1+1, 150, 30, small, 1015; 5: 2+1, 150, 30, medium, 1011 |
| 101 | 61 (0 to 150) | 0: 1+1, 200, 30, small, 1016; 1: 1+1, 200, 30, small, 1015; 2: 1+1, 200, 30, small, 1015; 3: 1+1, 200, 30, small, 1019; 4: 1+1, 200, 30, small, 1015; 5: 2+1, 200, 30, medium, 1015 |
| 101 | 62 (0 to 150) | 0: 3+2, 700, 30, small, 1019 |
| 101 | 55 (0 to 130) | 0: 2+2, 150, 30, small, 1019 |
| 101 | 56 (0 to 160) | 0: 3+2, 1000 @45, 30, LARGE, 1019 |
| 101 | 80 (0 to 150) | 0: 0, 0, 0, none, mark 0, 1023 |
| 101 | 88 (0 to 0) | 0: 6+1, 0, 30, small, 1013 |
| 101 | 100 (0 to 150) | 0: 0, 0, 0, none, mark 0, 1023 |
| 101 | 115 (0 to 0) | 0: 8+2, 0, 0, none, mark 0, 0 II |
| 101 | 501 (0 to 6000, 360 deg) | 0: 0, 0, 300, none, mark 0, 0 II C0 |
| 101 | 502 (0 to 1200, 360 deg) | 0: 0, 0, 300, none, mark 0, 0 II C0 |
| 101 | 505 (0 to 0) | 0: 1, 0, 30, none, mark 0, 0 C0 |
| 101 | 507 (0 to 0) | 0: 6, 0, 30, small, 1015 |
| 101 | 510 (0 to 0) | 0: 1, 200, 30, small, 1015 |
| 101 | 511 (0 to 0) | 0: 1, 200, 30, small, 1016 |
| 101 | 522 (0 to 0) | 0: 4, 20 @60, 180, small, 1015 |
| 101 | 523 (0 to 150) | 0: 0, 0, 0, none, mark 0, 1023 |
| 101 | 533 (0 to 200) | 0: 0, 0, 0, none, mark 0, 1023 |
| 101 | 536 (0 to 0) | 0: 8+2, 0, 0, none, mark 0, 0 II |
| 102 | 60 (0 to 150) | 0: 1, 150, 30, small, 1015; 1: 1, 150, 30, small, 1015; 2: 1, 150, 30, small, 1015; 3: 1, 300 @60, 30, LARGE, 1020; 4: 1, 150, 30, small, 1015; 5: 1, 150, 30, small, 1011 |
| 102 | 61 (0 to 150) | 0: 1, 200, 30, small, 1016; 1: 1, 200, 30, small, 1015; 2: 1, 200, 30, small, 1015; 3: 1, 200, 30, small, 1019; 4: 1, 200, 30, small, 1015; 5: 1, 200, 30, small, 1015 |
| 102 | 62 (0 to 150) | 0: 1, 300 @45, 30, LARGE, 1019 |
| 102 | 63 (0 to 120) | 0: 0, 0, 0, none, 1011 |
| 102 | 55 (0 to 130) | 0: 1, 150, 30, small, 1019 |
| 102 | 56 (0 to 160) | 0: 1, 500 @45, 30, LARGE, 1019 |
| 103 | 60 (0 to 150) | 0: 1, 150, 30, small, 1015; 1: 1, 150, 30, small, 1015; 2: 1, 150, 30, small, 1015; 3: 1, 300 @60, 30, LARGE, 1020; 4: 1, 150, 30, small, 1015; 5: 1, 150, 30, small, 1011 |
| 103 | 61 (0 to 150) | 0: 1, 200, 30, small, 1016; 1: 1, 200, 30, small, 1015; 2: 1, 200, 30, small, 1015; 3: 1, 200, 30, small, 1019; 4: 1, 200, 30, small, 1015; 5: 1, 200, 30, small, 1015 |
| 103 | 62 (0 to 150) | 0: 1, 300 @45, 30, LARGE, 1019 |
| 103 | 55 (0 to 130) | 0: 1, 150, 30, small, 1019 |
| 103 | 56 (0 to 160) | 0: 1, 500 @45, 30, LARGE, 1019 |
| 104 | 60 (0 to 150) | 0: 1, 150, 30, small, 1015; 1: 1, 150, 30, small, 1015; 2: 1, 150, 30, small, 1015; 3: 1, 300 @60, 30, LARGE, 1020; 4: 1, 150, 30, small, 1015; 5: 1, 150, 30, small, 1011 |
| 104 | 61 (0 to 150) | 0: 1, 200, 30, small, 1016; 1: 1, 200, 30, small, 1015; 2: 1, 200, 30, small, 1015; 3: 1, 200, 30, small, 1019; 4: 1, 200, 30, small, 1015; 5: 1, 200, 30, small, 1015 |
| 104 | 62 (0 to 150) | 0: 1, 300 @45, 30, LARGE, 1019 |
| 104 | 63 (0 to 120) | 0: 0, 0, 0, none, 1011 |
| 104 | 55 (0 to 130) | 0: 1, 150, 30, small, 1019 |
| 104 | 56 (0 to 160) | 0: 1, 500 @45, 30, LARGE, 1019 |
| 105 | 60 (0 to 200) | 0: 2, 300 @30, 30, small, 1036; 1: 1, 300 @30, 30, medium, 1036; 2: 1, 300 @30, 30, medium, 1036; 3: 3, 500 @30, 30, small, 1036 |
| 105 | 61 (0 to 300) | 0: 2, 300 @60, 30, medium, 1036; 1: 2, 300 @30, 30, medium, 1037; 2: 3, 600 @40, 30, LARGE, 1037 |
| 105 | 115 (0 to 0) | 0: 5, 800, 30, medium, 1037 |
| 106 | 60 (0 to 150) | 0: 3, 300 @30, 30, small, 1015; 1: 3, 300 @30, 30, small, 1016; 2: 5, 2000 @30, 30, medium, 1020 |
| 106 | 61 (0 to 150) | 0: 8, 1000 @50, 60, LARGE, 1001 |
| 106 | 62 (0 to 250) | 0: 12, 3000 @10, 60, LARGE, 1004 |
| 106 | 63 (0 to 150) | 0: 3, 300 @30, 30, small, 1016; 1: 3, 300 @30, 30, small, 1015; 2: 5, 2000 @30, 30, medium, 1023 |
| 106 | 115 (0 to 0) | 0: 5, 800, 30, medium, 1015 |
| 107 | 60 (0 to 250) | 0: 3, 2000 @30, 30, LARGE, 1001 |
| 107 | 61 (0 to 200) | 0: 3, 300 @30, 30, medium, 1023; 1: 3, 300 @30, 30, medium, 1015; 2: 5, 2000 @30, 30, medium, 1020 |
| 107 | 62 (0 to 1000) | 0: 8, 1500 @10, 15, LARGE, 1005 |
| 107 | 63 (0 to 300) | 0: 8, 1400 @50, 60, LARGE, 1001 |
| 107 | 64 (0 to 300) | 0: 12, 5000 @10, 60, LARGE, 1004 |
| 107 | 65 (0 to 0) | 0: 0, 0, 0, none, mark 0, 1015 C0 |
| 107 | 68 (0 to 0) | 0: 0, 0, 30, none, mark 0, 1015 C0 |
| 107 | 69 (0 to 0) | 0: 0, 0, 30, none, mark 0, 1015 C0 |
| 107 | 115 (0 to 0) | 0: 5, 800, 30, medium, 1015 |
| 201 | 60 (0 to 280) | 0: 0, 150, 30, small, 1066 |
| 201 | 61 (0 to 280) | 0: 0, 150, 30, small, 1066 |
| 201 | 62 (0 to 280) | 0: 0, 300 @20, 30, LARGE, 1015 |
| 201 | 63 (0 to 200) | 0: 2, 150, 30, small, 1066 |
| 201 | 64 (0 to 200) | 0: 2, 1600 @20, 30, medium, 1015 |
| 201 | 115 (0 to 0) | 0: 5, 1000 @20, 30, LARGE, 1015 |
| 213 | 60 (0 to 200) | 0: 2, 200, 30, small, 1065 |
| 213 | 61 (0 to 200) | 0: 2, 200, 30, small, 1065 |
| 213 | 62 (0 to 200) | 0: 3, 350 @45, 30, LARGE, 1065 |
| 213 | 63 (0 to 200) | 0: 3, 350 @45, 30, LARGE, 1065 |
| 213 | 1000 (230 to 270) | 1000: 0, 0, 0, none, 1015 |
| 214 | 60 (0 to 1000) | 0: 10, 200, 120, LARGE, 1015 IF |
| 214 | 61 (0 to 1000) | 0: 0, 3400, 30, medium, 1015 II IF |
| 214 | 62 (0 to 0) | 0: 0, 0, 0, none, mark 0, 1015 C0 |
| 214 | 63 (0 to 0) | 0: 0, 0, 0, none, mark 0, 1015 C0 |
| 216 | 60 (0 to 200) | 0: 5, 800 @30, 30, medium, 1066 |
| 216 | 61 (0 to 200) | 0: 5, 800 @30, 30, medium, 1066 |
| 216 | 62 (0 to 200) | 0: 5, 800 @30, 30, medium, 1066 |
| 216 | 63 (0 to 200) | 0: 5, 800 @30, 30, medium, 1066 |
| 218 | 60 (0 to 150) | 0: 1, 1200 @30, 30, small, 1015 |
| 218 | 61 (0 to 150) | 0: 2, 1600 @30, 30, medium, 1015 |
| 218 | 62 (0 to 500) | 0: 2, 300 @30, 30, medium, 1018 |
| 218 | 63 (0 to 500) | 0: 15, 4800, 30, medium, 1005 |
| 218 | 100 (0 to 210) | 0: 0, 0, 0, none, mark 0, 1015 C0 |
| 218 | 115 (0 to 0) | 0: 5, 800, 30, medium, 1015 |
| 218 | 116 (0 to 0) | 0: 5, 0, 0, none, mark 0, 0 II |
| 219 | 60 (0 to 150) | 0: 0, 300 @50, 30, LARGE, 1015 C0 |
| 217 | 1 (0 to 0) | 0: 0, 0, 30, none, 1015 |
| 303 | 1 (0 to 1000) | 0: 9, 3000 @20, 30, LARGE, 1005 IF |

## 11. Names

Additions to names.md (all used above): `hit` (record of one blow, 0x14 bytes: attacker, victim, result u8 +8, blow u8 +9, real +0xc, raw +0x10); results 1 hit, 2 noPoints, 3 guarded, 4 ignored; `attack` = OneParam, `motionRecord` = TecParam; chr+0x244 `hitCount`, +0x248 `hitCountTimer` (fighters); objects: +0x244 `carryLink`, +0x248 `thrower`, +0x24c `throwerStats`, +0x250 `motionRecord`, +0x254 `attack`, +0x258 `hitsLeft`, +0x259 `savedSwitches`; effects: +0xd0 `owner`, +0xd4 `ownerStats`, +0xd8 `ownerMotion`, +0xdc `attackId`, +0xe4 `removeAtEnd`, +0xe5 `hitsMap`; 105: +0x2c4 `grabbable`, +0x2c8 `damageSum`, +0x2cc `catchesLeft`, +0x2d3 `staggerNext`; 213: +0x2e8 `stuckBits`, 301: +0x34c `catcher`, +0x37c `heldNode`, +0x380 `pullTimer`, +0x384 `restTimer`, +0x388 `hiddenTimer`, +0x38c `growths`.
vt 0x38 changeMark, 0x3c ownMark, 0x40 changeSound, 0x7c touchesMap (effects), 0xb0 bounceOff, 0xb4 velocity, 0xcc limitHolderWay, 0xd0 alreadyHitBits, 0xd4 ignoresHit.

## 12. Notes against other files, and what is not known

- vt 0xa8 in the ground step (body.md 5.1 is corrected now): the code (0x2f9b10) calls mine first and the other's only if mine returned 0. It matters for a thrown thing that walks into a character: its own function is asked first and returns 0, so the fighter's is asked as well; if mine returns something else than 0 (217 after its collision, 0x30d6f0) the other's is not called.
- control.md 2.4: hit +0x10, which vibration uses, is the damage **before** the guard.

Reference (added; oracle, fight 12, 101's first punch at a standing 105): sync shown 0.35, 0.41, 0.61, 1.01 gives 1, 2, 3, 4 points; guarded always 1. First hit: sync target +0.01, a guarded one gives the attacker nothing. hitMemory runs 30 / clip speed steps (34.2 at 0.877). 105's own first punch takes 2 points from 101 and 0.01 sync, guarded 1 point and sync +0.002.

Unknown:
- which numbers 700 / 701 are left and right (only that rec flag 4 chooses the second hand node of the player);
- effect 407's maker (0x329d80, a mind) and 442 (0x331900): opponents;
- the looks of the pieces of 202 to 212 (0x314a80, 0x314c60) and of the after-images;
- the exact look of the feelers' bending springs (0x319c80, 0x319d80, 0x319e70 only skimmed);
- whether lying characters are meant to be hit: the code allows it, no data says otherwise;
- the case of a fighter on the holdType 2 side being hit by an effect of its partner (attacker is the effect, so k = 4 does not apply) **[I]**.
