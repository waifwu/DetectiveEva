# The computer's minds: base class and helpers

Owner: reader "fight1". Everything here was read in the C and in the disassembly of the functions named (float formulas always in the disassembly), unless marked **[I]** = inferred or **[?]** = unknown.
Units: cm, radians, steps of 1/60 s. `dt` = 0x489c60 (1). Names as in names.md; additions in section 10.
Checked by a second reader: the table of section 1 compared by machine with the program (`p5/work/checkb/vtab.py`: every slot right, none missing); 0x269c10, 0x31f010, 0x31f450, 0x31f7b0, 0x31fb30, 0x320080, 0x320440, 0x320650, 0x320980, 0x320b00, 0x321260, 0x321350, 0x3215f0, 0x321720 and 0x3218a0 read again. No error found; additions are marked (added).
Neighbours: control.md 3 owns the base of ALL minds (0x300000), the movement queue (0x3389d0) and the player's mind; body.md 4 owns requests and states; combat.md owns blows. fight1.md holds minds 102 and 103.

## 0. Short version

A computer mind is a movement queue (control.md 3.4) plus a small state machine plus a target. Each fight's mind adds its own state objects and jumps between them with `setState`. Two states come with the base: ATTACK ("walk there, turn, wait, strike, go on with state X") and WRESTLE. The base makes no decisions of its own: which target, which attack and when are always written in the class of the fight. There is no difficulty setting in this code.

## 1. Which mind is built on what (factory 0x300640)

"Own slots" = functions that differ from the base table 0x4867d0 (measured by comparing the vtables; destroy and the thunks to it left out; +0x3c is always the thunk of think).

| id | constructor | vtable | built on | own slots |
|---|---|---|---|---|
| 101 | 0x31fc70 | 0x486730 | duel (section 6) | the duel itself; no reachable fight uses it |
| 102 | 0x322700 | 0x486860 | base | +14 0x322a60, +20 0x3229c0, +28 0x322750 (fight1.md) |
| 103 | 0x321ee0 | 0x4868d0 | base | +14 0x322140, +20 0x322630, +28 0x3221f0, +54 0x322b30 (fight1.md) |
| 104 | 0x325e20 | 0x4869f0 | base | +14 0x325fc0, +68 0x326000, +6c 0x326260, +70 0x326410, +74 0x3267e0, +78 0x3268e0 |
| 105 | 0x327ab0 | 0x486b20 | base | +14 0x327d10, +1c 0x327da0, +20 0x327dd0, +28 0x327e40, +40 0x327df0, +64 0x328690 |
| 106 | 0x325330 | 0x486a90 | base | +14 0x325520, +20 0x325bc0 |
| 107 | 0x326cc0 | 0x486bb0 | base | +14 0x326f50, +20 0x326fb0, +64 0x327180 |
| 108 | 0x329700 | 0x486d90 | base | +14 0x329a20, +64 0x32a3c0 |
| 109 | 0x330aa0 | 0x4870a0 | base | +14 0x330f80, +20 0x331000, +64 0x331e20 |
| 110 | 0x322d50 | 0x486960 | base | +14 0x3232d0, +20 0x323410, +28 0x3234b0, +50 0x323c60, +68 0x323ff0, +6c 0x324150 |
| 111 | 0x329160 | 0x486cd0 | duel | +14 0x329340, +40 0x329420, +64 0x329610 |
| 112 | 0x32b0a0 | 0x486f80 | base | +14 0x32b880, +20 0x32df70, +28 0x32be00 |
| 113 | 0x32ed30 | 0x487010 | base | +14 0x32f1a0 |
| 114 | 0x32a4b0 | 0x486e20 | duel | +14 0x32a6a0, +58 0x32af10, +5c 0x32af20, +64 0x32afb0 |
| 115 | 0x32e3d0 | 0x486ec0 | helper (section 7) | +20 0x32e8f0, +28 0x32e730, +6c 0x32e990, +74 0x32eb20, +78 0x32eb30, +8c 0x32eb40, +90 0x32e810 |
| 116 | 0x331f10 | 0x4871f0 | base | +14 0x332290, +58 0x332d60, +5c 0x332d70, +64 0x332d40 |
| 117 | 0x334d30 | 0x487320 | base through 0x4873b0 | +14 0x335340, +1c 0x3353c0, +20 0x335380, +28 0x334910, +64 0x336dd0 |
| 118 | 0x333420 | 0x487130 | helper | +14 0x3336a0, +1c 0x3344c0, +64 0x333ad0 |
| 119 | 0x336690 | 0x487280 | helper | +14 0x3366e0, +64 0x336950, +7c 0x336730, +8c 0x336800, +90 0x336830 |
| 120 | 0x328970 | 0x486c40 | base | +14 0x328ac0, +20 0x328c40, +40 0x328ce0, +64 0x328fd0 |
| 121 | 0x336ef0 | 0x487420 | base through 0x4873b0 (that class only adds: owner.state == 0xf (getting up): +0xd8 u8 = 1, 0x334910) | +14 0x3370e0, +1c 0x337160, +20 0x3371e0, +28 0x334910, +64 0x338800 |
| 200 | 0x3389d0 | 0x482d10 | movement queue only, +0x18 keep = 1 | for `<chrmove>` in cutscenes |

## 2. Fields of the base (constructor 0x31ebb0)

| offset | type | what |
|---|---|---|
| +0x00 | ptr | owner, the character |
| +0x04, +0x08, +0x09, +0x0a | | next, destroy with owner, -, u8 "stance may change" (base think 0x300170) |
| +0x0c | ptr | vtable |
| +0x10, +0x14 | ptr | first, last waypoint |
| +0x18 | u8 | keep |
| +0x19, +0x1c, +0x20 | | face mode, face character, face angle |
| +0x24 | ptr | current state object |
| +0x28 | ptr | next state object, 0 = none |
| +0x2c | state | IDLE: enter, update and exit do nothing (0x269c00, 0x269bf0, 0x269be0) |
| +0x58 | ptr | second vtable, belongs to the state machine part (this pointer = mind + 0x24) |
| +0x5c | state | ATTACK |
| +0x88 | state | WRESTLE |
| +0xb4, +0xb8 | u32*, int | list filled by usableAttacks; number of motion records of this chr in atkparam |
| +0xbc | ptr | target |
| +0xc0 | u8 | gets up by itself (0 in the constructor; 1 in duel minds and 103) |
| +0xc1 | u8 | lets chains run on by itself |
| +0xc4 | int | step, 0 at every setState |
| +0xc8 | ptr | state after the attack |
| +0xcc | u8 | technique; 200 = grab of type 2 (wrestling) |
| +0xcd, +0xce | u8 | walk to the right distance first; turn first |
| +0xd0 | f32 | delay while the target lies |
| +0xd4 | f32 | wrestle timer |

State object: 0x2c bytes `{vtable, mind, enter +8, update +0x14, exit +0x20}`. Each function is a member pointer of three words `{this delta, vtable offset or -1, function}`; the triples are data 0x44fe50.., 0x450420.., 0x450540... Calling an empty one does nothing (0x2b1be0, 0x2b1ba0). The "helper objects" with vtables 0x486848, 0x4867b8, 0x486718, 0x486948 are only these state objects typed per class.

## 3. Vtable of the base (0x4867d0; second part from +0x2c = 0x4867fc)

| slot | base | name |
|---|---|---|
| +08 | 0x31edc0 | destructor (frees the list) |
| +0c | 0x300080 | destroy |
| +10 | 0x31ef70 | onRemoved(other): if it is the target: targetLost(), target = 0; then 0x338a20 (drops waypoints and facing that point to it) |
| +14 | 0x31eee0 | start: base start 0x300100, looks up the chr number in atkparam (0x351fc0), allocates the list, +0xb8 = count |
| +18 | 0x2f2c60 | stop |
| +1c | 0x2de6b0 | onHitGiven(hit): nothing |
| +20 | 0x2de510 | onHitTaken(hit): nothing |
| +24 | 0x321b60 | onWrestle: setState(WRESTLE) |
| +28 | 0x31f010 | think |
| +34, +38, +3c | 0x321e80, 0x321ec0, 0x321e90 | the same destructor, setState and think, called with this = mind + 0x24 |
| +40 | 0x31efd0 | targetLost: calls toIdle |
| +44 | 0x31f000 | setState(s): step = 0; next = s |
| +48 | 0x31f450 | usableAttacks(who = 0) |
| +4c, +50, +54 | 0x31f780, 0x31f7b0, 0x31faf0 | ATTACK enter, update, exit |
| +58, +5c, +60 | 0x31fb20, 0x31fb30, 0x31fc60 | WRESTLE enter, update, exit |
| +64 | 0x31efe0 | toIdle: setState(IDLE). Most classes put their "what now" state here |

### 3.1 The state machine, 0x269c10, once per think

```
if next:
   current.exit()
   current = next            // read AFTER exit: exit may choose another one
   current.enter()
   next = 0                  // after enter: a setState inside enter is lost
current.update()             // in the same step as enter
```
A setState inside update takes effect in the next step.

### 3.2 think 0x31f010

```
queue think 0x338a90         // control.md 3.4: stance by HP (0x300170), waypoints, else facing
if target and (target.death != 0 or target.+0xb6 != 0): targetLost(); target = 0
state machine
if +0xc0 and owner.state == 0xe (down): getUp 0x2e0960      // the request is refused until the body allows it
if +0xc1 and owner.chainWindow > 0: chainWait = chainWindow = -1    // = "button pressed in time"
```
When it runs: control.md 3.3 (not with mindOff, scriptHold or death). So requests of a mind have been made before the body's commit of the same step.

`+0xb6` of a character = "hidden": set by angel 214 while it is dissolved and by the hit pins 303 (body.md 1.3, hud.md). So minds forget a hidden target exactly as the player's lock-on does.

## 4. Helpers

| function | what |
|---|---|
| 0x31f0e0 followTarget(wp) | 0x338f80(mind, target, wp); wp = {x, y, z (offset from the character), radius, run u8} |
| 0x31f0f0 faceTarget(angle) | 0x339120: keeps turning to the target, plus the angle, until 1 degree is left |
| 0x31f100 distTo(chr, flat) | flat != 0: xz only; 0: with height |
| 0x31f190 distToTarget(flat) | same |
| 0x31f230 angleTo(chr) | wrap(atan2(me.x - c.x, me.z - c.z) - my yaw). 0 = I look at it, positive = it stands on my LEFT |
| 0x31f360 angleToTarget | same for the target |
| 0x31f370 angleFromTarget | wrap(atan2(T.x - me.x, T.z - me.z) - T's yaw). 0 = the target looks at me |
| 0x31f750 startAttack(next, technique, approach, face, delay) | fills +0xc8, +0xcc, +0xcd, +0xce, +0xd0 and does setState(ATTACK) |

Distances are measured between the nodes (the feet), never from the surfaces.

### 4.1 Which attacks reach: usableAttacks 0x31f450

```
d = flat distance to who (0 = target);  a = angleTo(who)
for each motion record i of this chr, in file order:
   in the air (owner.air == 1): only motions 55 to 59, else only motions >= 60
   if !(near < d && d < far): next                               // both strict
   half = validAngle / 2                                          // record +0xc, radians, whole width
   if      dir + half >  pi && a < 0: a += 2 pi                   // a STAYS changed for the records after this one
   else if dir - half < -pi && a > 0: a -= 2 pi
   if |dir - a| < half: put into the list
return how many
```
What the list holds: on the ground the record's index i minus the number of air records met so far, which is 0 there, so plainly **i, the index in the table**; in the air the running count of air records, starting with 1. The caller turns that into a technique number; whoever uses it must look at the order of the records of that chr (attacks.json keeps it).
`dir` = attack direction of the record (+8, radians). near and far are u16 cm (+4, +6).
Not used by 102 and 103.

### 4.2 Looking for characters: the query object (data 0x48a0fc)

`{+4 array, +8 capacity, +0xc count, +0x10 reference, +0x14 invert}`. A search fills it, filters throw out, one may sort, the first one is taken; afterwards count = -1. `invert` = 1 turns a filter round for one call.

| function | keeps |
|---|---|
| 0x2fb760 | fills in: all fighters (types 4 to 6) in order of creation; needs ready and not hidden (corrected: +0xb6 == 0, like 0x2fba10) |
| 0x2fb860 | fills in: fighters and objects |
| 0x2fba60 (c) | everybody except c |
| 0x2fbc00 (n) | chr number == n |
| 0x2fbd50 (t) | type == t |
| 0x2fbea0 (c) | friends of c: c itself, or both sides not 0 and equal. c of type < 4: empties the list |
| 0x2fc000 | type >= 3 and death == 0 |
| 0x2fc140 (s) | type >= 4 and state == s |
| 0x2fcb20 | sorts by flat distance to the reference, nearest first (0x2fce80) |

"First enemy" is therefore: all, not me, alive, NOT friend, sort. Two characters of side 0 are enemies of everybody, also of each other.

### 4.3 Random numbers

Two generators, seeded with the clock at the start of the program (0x27f4d0, 0x27f5c0):

- **R**, the engine's: Mersenne Twister MT19937 (0x27f8a0, seeding 0x27f700; object at *(0x48a048 + 0x24)). `rand(n)` 0x27f610 = a masked number, drawn again until < n (even spread, n = 0 gives 0). `random01` = number * 2^-32.
- **L**: `s = s * 0x19660d + 0x3c6ef35f` at 0x48a07c, used as `s % n` or `s & 1`, mostly for choosing between voices.

Any even generator does; nothing depends on a sequence.

### 4.4 Waiting, distances, ways

- There is no common "wait" state. Classes count their own floats down by dt.
- Distance bands are either the near and far of a motion record (`record(60 + technique)` 0x2fb510, also records whose number is no clip, such as 1000 of chr 213) or constants in the code.
- Points of the script: `<point set=NAME>` (rules.md 3.6) are read by 0x2e9170(scene 0x48a0f0, NAME): name compare, entry +0x2c = array of vec3 (12 bytes each). Only three minds ask: 110 (0x3232d0: StripeRoute0, StripeRoute1, StripeSuckPoint, BuildingPoint), 107 (0x326f50: SoundRoute), and the tutorial mind of the player 7 (0x33a730).
- `PinRoute` is not for minds: it is a moving part of the bowling map (0x33d8d0, 0x33d960; fight-camera.md, hud.md).
- No path finding: a waypoint is walked to in a straight line, walls and characters push aside.

## 5. The two ready states

### 5.1 ATTACK (0x31f780, 0x31f7b0, 0x31faf0)

Enter and exit: clear waypoints 0x3390d0, stopFacing 0x3391b0.

```
update:
  if !target: setState(after); step = 100                  // the next state starts with step = 100
  if step == 3:
     technique == 200 ? return while owner.state == 0xc : return while owner.state == 0xd
     setState(after); step++; return                       // setState made it 0, so the next state starts with step = 1
  if step is not 0, 1 or 2: return
  if step < 2:
     if step == 0 and approach:
        r = record(60 + technique) 0x2fb510;  d = flat distance to the target
        d > r.far:  follow target, radius far, walk
        d < r.near: follow target, radius near, walk      // walks TOWARDS it; already inside the radius, so the queue drops the waypoint at its next think
     if a waypoint is left: return                         // step stays, so while approaching the test above is made anew each step
     if face: faceTarget(0)
     step++                                                // 0 -> 1, 1 -> 2
  if face mode is on: return                               // still turning
  if delay > 0 and (target.state is 0xe or 0xf, or target.slot == 42):       // it lies or gets up
     delay -= dt;  if delay < 0: step = 0
     return
  technique == 200 ? grab(2) 0x2e0c90 : owner.attack(technique) vt 0x104
  step++                                                   // the answer is IGNORED
```
What follows from it:
- **Without approach and face the strike is asked for in the very first step** (step 0 -> 1 -> 2). In the next step step == 2 asks a second time: the body refuses, because state 0xd does not allow request 13 (body.md 4.1); if the first one was refused for a passing reason, the second may succeed. Then step == 3 waits for the end of the clip.
- With face: faceTarget in step 0 and again in step 1, then the strike once the turn is finished.
- A refused strike (stance, held feeler, hurt) ends the state after three steps, and exit runs: cooldowns that classes set there are paid.
- **The state after an attack does not start with step 0** but with 1 (or 100 when the target was gone), unless its enter sets it. 103 does not use step; the readers of the other minds should look.
- A strike that is interrupted (hurt) also ends it, since only state 0xd is waited for.
- (added) How long it takes: a clip of L frames keeps the owner in state 0xd for L + 8 steps (fight1.md 8, measured), so step 3 waits that long; the state `after` is entered one think later (3.1).

### 5.2 WRESTLE (0x31fb20, 0x31fb30)

```
enter: timer (+0xd4) = 0, step = 0
update: partner = holdType == 2 ? (holder or held) : none
        if no partner and owner.state != 0xb: toIdle(); return
        if step == 0: timer += dt
           if timer >= 120: r = R & 1;  rideAttack 0x2e11c0(owner, [1, 3][r], 0) (table 0x479590)
                            refused: the other one;   step++          // once per hold
```
rideAction 1 and 3: body.md 4.10, combat.md 6.7.

## 6. The duel (constructor 0x31fc70, id 101; base of 111 and 114)

Fields: +0xd8 state DUEL (update = slot +0x68), +0x104 int jump countdown, +0x108 u8 decided, +0x109 u8 step (not run), +0x10a u8 direction, +0x10c int phase, +0x110 int last motion; +0xc0 = 1. start 0x31ffe0: base start, setState(DUEL).

```
duel 0x320b00 (+68):
  owner.state 0x11, 0xf or 0xe: return
  if target: faceTarget(0); d = flat distance
  if !target or target.death: phase = 0
  0: target = nearest living fighter that is neither me nor a friend; found: phase = 1; return
  1: decided = 0;  r = rand(3)
     r == 2:  guard(d) -> phase 3, return
     r 0, 1:  dodge(d) -> phase 2, return
     if !attack(d): approach(d)
  2: if !dodge(d): phase = 1
  3: if !guard(d): phase = 1

attack(d) 0x320080 (+6c):
  s = sync for damage, vt 0xdc                       // 0 for everybody except 101
  chainWindow > 0: motion = last motion, technique = 0
  else random01 < 0.5 ? (motion 61, technique 1) : (motion 60, technique 0)
  last motion = motion
  d > near + far or d < near: return 0
  jump countdown > 0: count down; return 1             // the air attack behind it can never be reached
  if target.state is NOT 9 or 0xa (guarding): dodge(d); return 1
  if random01 < 0.1 and s > cmn[0x40] and chainWindow <= 0:
      jump 0x300240(unit(T.x - me.x, d, T.z - me.z)) ? countdown = 10 : attack(technique);  return 1
  air == 1: airAttack 0x3003b0
  chainWindow > 0: chainWait = chainWindow = -1        // lets the chain run
  else owner.attack(technique)
  return 1
```
**It strikes only at a target that guards** (0x320224 to 0x320248, 0x320400; checked twice). Whoever builds 111 and 114 should see whether their own functions strike in another way.

```
dodge(d) 0x320650 (+70):
  0 if chainWindow > 0, or own state 9 or 0xa, or |angleFromTarget| > 1.3962634 (80 deg)
  near = far = 0
  if the target has a running clip: state 0xd: near, far of its running motion 0x2fb480;  state 0xc: near 0, far 120
  if !decided: decided = 1;  r = rand(4): 3 -> direction 3 (back), 2 -> 2 (right), 0 and 1 -> 1 (left)
               step = target.state == 0xc  or  s < cmn[0x48]  or  direction == 3
  if d >= near + far or d <= near: return 0
  return step ? step 0x300440(direction) : run 0x300560(direction)

guard(d) 0x320440 (+74):
  0 if chainWindow > 0 or decided
  if target.state == 0xd and near < d < near + far (of its motion) and |angleFromTarget| < 0.87266463 (50 deg)
     and guard request 0x2e0c20 is granted: return 1
  decided = 0; return 0

approach(d) 0x320980 (+78):
  air == 1: 0
  500 < d < 1000 and random01 < 0.1: jump towards the target (same direction as above); return 1
  run(0); return 1
```

(added) **What this comes to for 111 and 114.** (corrected: only for 111. The duel state of 114 never runs, its start 0x32a6a0 and its toIdle 0x32afb0 choose its own state +0x114, 0x32a730; fight12.md 3.) Their owners are not chr 101, so vt 0xdc gives 0 and vt 0xe4 gives 0.5 (combat.md 3.1, control.md 3.5). Therefore in the code above:
- dodge always steps and never runs (0 < cmn[0x48] = 0.4), and 0x300440 makes the short step (0.5 < cmn[0x44] = 0.6);
- attack never jumps (0 > cmn[0x40] is false), so the jump countdown stays 0. Only approach jumps, one step in ten between 500 and 1000 cm;
- run 0x300560 is gait 1 (0.5 >= 0.4), the air attack 0x3003b0 is technique 0.
Definitions of these moves: control.md 3.5, body.md 4.

## 7. The helper (constructor 0x320dc0; base of 115, 118, 119)

Helpers walk about near an enemy of type 6 (angel) and tell the player when he hits them.
Fields: +0xd8 state ROAM (+80, +84, +88), +0x104 state NEAR (+8c, +90, +94), +0x130 period 300, +0x134 timer 0, +0x138 near distance 600, +0x13c number of roam actions 5, +0x140 hits by 101, +0x144 forget timer, +0x148 u8 "101 flies", +0x14c the Eva-01.

| slot | function | what |
|---|---|---|
| +14 | 0x321170 | base start; target = first fighter of type 6 except me (order of creation; no test for distance, side or life); setState(ROAM) |
| +20 | 0x3218a0 | onHitTaken, see below |
| +28 | 0x321350 | think, see below |
| +68 | 0x321720 | roamAction(n): 0: findTarget: stopFacing, follow target, radius = slot 74, running; 1: same, radius = slot 78, walking; else otherAction(n). Always: timer = period |
| +6c | 0x321870 | otherAction(n): nothing |
| +70 | 0x321860 | timer = period |
| +74, +78 | 0x321890, 0x321880 | 200, 200 |
| +7c | 0x321260 | findTarget: has one: yes. Else target = the first type 6 as in +14, and +0x14c = the first number 101; yes if a target was found |
| +80, +84, +88 | 0x321af0, 0x3215f0, 0x321b00 | ROAM: enter timer = period; update: findTarget and flat distance < 600: setState(NEAR), else timer -= dt, at <= 0 roamAction(L % 5); exit nothing |
| +8c, +90, +94 | 0x321b10, 0x321b20, 0x321b40 | NEAR: enter nothing; update setState(ROAM); exit timer = period and setState(ROAM), so leaving NEAR always leads to ROAM |

```
think 0x321350:
  forget timer > 0: -= dt; at 0: hits = 0
  find the 101 if unknown
  if 101.state == 0x10 (hurt) and 101.air == 1 and flag not set: flag = 1; if rand(3) == 1: L & 1 ? voice 144, text 150, speaker 3 : voice 145, text 151, speaker 4 (kind 3)
  if 101.air == 0: flag = 0
  then as base think
onHitTaken(hit) 0x3218a0: attacker's number 101: forget timer = 300; hits++;
  hits == 3: chr 102: L & 1 ? voice 142, text 148 : voice 143, text 149 (speaker 4);  chr 104: L & 1 ? 140, 146 : 141, 147 (speaker 3)
```
Voices and texts: rules.md 5.4, 11.

## 8. Being hit

The base does nothing. A blow interrupts the body (request 16, body.md 4.1), so an ATTACK state sees `owner.state != 0xd` and goes on to its next state; waypoints stay and walking goes on when the body is free. `hit` = {+0 attacker, +4 victim, +8 u8 result, +9 u8 blow, +0xc real points, +0x10 raw points} (combat.md 3.1); for the feelers of 213 the victim is the feeler and the rest 0.

## 9. For the builder

- One class `ComputerMind extends MovementQueue` with `states = { name: { enter, update, exit } }`, `setState`, `next` handled exactly as in 3.1 (exit may redirect, enter may not).
- The order inside a step matters: waypoints first, then the state machine, then getting up and chains.
- `mindOff` = 1 from `<chrmani>` to `<battlebegin>`: start() has run by then, think has not. So searches in `start` see only the characters made before it, searches in states see all.

## 10. Names (additions)

computer mind fields: `target` +0xbc, `getsUp` +0xc0, `chains` +0xc1, `step` +0xc4, `afterAttack` +0xc8, `attackTechnique` +0xcc, `approach` +0xcd, `faceFirst` +0xce, `lyingDelay` +0xd0, `wrestleTimer` +0xd4, `state` +0x24, `nextState` +0x28.
Slots: +0x40 `targetLost`, +0x44 `setState`, +0x48 `usableAttacks`, +0x4c/50/54 `attack.enter/update/exit`, +0x58/5c/60 `wrestle.*`, +0x64 `toIdle`.
query = 0x48a0fc, rand = 0x27f610, points = 0x2e9170.

## 11. Not known

- Whether id 101 was ever used: no `<chrmani>` of a reachable fight has it.
