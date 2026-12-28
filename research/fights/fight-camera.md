# Fight camera and places in fights

Reader "camera". Sources: machine code (address given), data files, fight scripts `scr/btl/NNN`.
Marks: nothing = measured (read in disassembly or data), **I** = inferred, **U** = unknown. Units: cm, updates (1/60 s), radians unless said.
Checked against the running original (second reader, emulator of oracle.md, `p5/work/checkb/`): all goals of sections 1 and 3 to 7 were computed beside it, step by step, with the player moving. Greatest error of eye and target: chase and lock 0.0003 (`cam.mjs 19 N [lock]`), final 0.0003 (`cam.mjs 20 N [lock]`; with a flyer set by hand, `FLY=200`, 650 is right too, and at height 199 it stays 600), LCL with and without target 0.005 (`cam.mjs 15 N [lock, toggle]`), blend over the chase 0.0003, also when a second blend is made while the first still runs: they simply nest (`blend.mjs`), aiming and ball 0.0005 (`aim.mjs`), rail at most 0.5 on maps 1, 2, 3, 6 when walking and up to 1.3 on map 4 and with the player put to random places (`rail.sh`; the same rail, zone and blend time as the original in every step; (corrected, the cause was **I**) the search looks for the smallest of distances that hardly differ: the original's point is up to 0.34 beside the true nearest one where the distance is at most 0.0006 larger, a few units in the last place of its 24-bit numbers; plain double numbers give the true one). (settled: steps at camera walls too, rail up to 1.1, chase 0.005, ball 0.0013, once the rays are those of section 5.) The scripts can serve as tests for the builder's own camera; the numbers in `R/test/fight-camera.test.mjs` are the original's.
Names of characters' fields: `names.md`. What the camera already does in cutscenes (campos, camanm, blend curve, shake, link, fov, direction one step late): `p4/specs/cutscene-commands.md` 4 to 7 and `R/engine/camera.mjs`; not repeated.

## 0. Three things to know first

1. **Values that are zero in the program file.** The start-up code 0x47c100 to 0x47dc00 (list of functions at 0x47db40) fills in constants that `peek.py` shows as 0. For the camera: 0x4783f8 (LCL camera) and 0x479700 to 0x479740 (scene of fight 13). `p5/work/camera/startup.py TEXTBIN [LO HI]` prints them all (TEXTBIN = scratchpad/text.bin), result in `p5/work/camera/startup.txt`. They reach 0x479ae0 and touch other parts too (minds 115, 113, music game).
2. **A goal reads and writes the camera itself.** Eye and target of the camera ARE the memory of the chase and LCL cameras: "old place" is whatever the camera shows, also in the middle of a blend and with the shaking in it. So a goal is a function `goal.update(camera, dt)`, not an object with its own eye.
3. **Vectors.** Characters look along their -z axis; +z of the character = behind it. `yaw(F)` = euler y of the rotation; behind = (sin yaw, 0, cos yaw). `atan2(a, b)` here is written as in the code: a = x part, b = z part.

## 1. Camera object and its goals

Object 0x140 bytes, made for each place (0x301a80; 0x304810 for map 0), constructor 0x2e16a0, start 0x2e1af0, update **0x2e1d20 at order 7000** (after characters and physics; the view matrix was made before, so the direction is one step late).

| field | name | what |
|---|---|---|
| +0x80 | targetFrame | point looked at; if taken away (0) the camera keeps its own rotation |
| +0x84 | roll | |
| +0x110 | target | the frame object behind targetFrame |
| +0x114 | **follow** | character followed (all fight cameras) |
| +0x118 | **lock** | locked target, or 0. Written every update by the player control, see 4 |
| +0x11c | resting goal | does nothing; "the camera is at rest" |
| +0x124 | rail goal | exists only if `map/NNN/railcam01.han` exists |
| +0x128, +0x12c | goal, owned | present goal; owned = delete it when it is replaced |
| +0x130, +0x134 | goalRoll, rollSpeed | |

Listener 0x2e26c0: a character that disappears and is `follow` or `lock` is set to 0 there. Then a chase or rail camera stands still.

Start (0x2e1af0): eye (0, 300, -600), target (0,0,0), fov 45, near 1, far 30000. A new place starts with the **rail** goal if it has rails (maps 1, 2, 3, 4, 6), else with the **chase** goal (0x2e2190, 0x2e2090 called from 0x301a80), both without a followed character until a command gives one.

```
update(dt):                                   // 0x2e1d20
  goal.update(camera, dt)
  if goal.done(): goal = goal.next() ?? resting; owned = as told by next
  shaking: eye and target += change of the shake offset
  roll: d = wrap(goalRoll - roll); |d| < rollSpeed ? (roll = goalRoll, goalRoll = none) : roll += sign(d) * rollSpeed
```

| vtable | goal | made by | update | done |
|---|---|---|---|---|
| 0x482970 | resting | in the camera | nothing | never |
| 0x482a40 | point (campos) | 0x2e2300 | 0x2e54f0 | at once |
| 0x482a60 | curves (camanm) | 0x2e2200 | 0x2e53e0 | end of the keys |
| 0x482a20 | **blend** to another goal | 0x2e23e0 | 0x2e5970 | time over; next = the inner goal |
| 0x482a90 | **rail** | 0x2e3380, 0x2e35b0; chosen by 0x2e2190 | 0x2e37c0 | never |
| 0x482ad0 | **chase** (also with lock) | 0x2e2090 | 0x2e2b80 | never |
| 0x482ab0 | **chase final** | 0x2e2110 | 0x2e32c0 | never |
| 0x4829c0 | **LCL** (fight 15) | 0x2e2830 | 0x2e6a70 | never |
| 0x4829e0 | **bowling, aiming** | 0x2e27a0 | 0x2e66c0 | never |
| 0x482a00 | **bowling, ball** | 0x2e26f0 | 0x2e61f0 | never |
| 0x482a80 | .han player of a rail | 0x2e36f0 | | |
| 0x482af0 | filter for camera walls | 0x2e2950 | 0x2e78f0 | |

None of the fight goals changes fov, limits an angle, or reads the pad. **There is no free camera and no camera control by the player in any fight**; the right stick only changes the locked target (4).

### Blend (0x2e23e0, 0x2e5670, 0x2e5970)
Made with the wrapped goal already chosen; keeps start = eye and target at that moment, `frames`, `left = frames`.
```
update: inner.update(camera, dt)              // every update; works on the blended eye and target of the update before (0.2)
        if left > 0:
          left -= dt; r = max(left,0)/frames; u = r*r*(3-2r)
          eye    = eye    + (startEye    - eye)    * u      // eye, target on the right = what inner has just written
          target = target + (startTarget - target) * u
done: left <= 0. next: inner, with its owned flag (0x2e7790)
```
The words of the scripts are comp 0, 40 or 60 (added). comp=1 would show eye (0, 0, 0) for one update (measured; 2 and 3 are fine); no script has it, and a rewrite need not copy it.
Exception: camanm stands still while it is blended to (its slot +0x10 does nothing). `R/engine/camera.mjs` freezes the goal during a blend: right for points and curves, wrong for all fight goals.

## 2. Commands (0x2ead70)

| command | defaults | effect |
|---|---|---|
| `<camrail n= comp= zshift>` | n 0, comp 60 | rail goal. No place or no rails: dropped. **n is the character to follow** (0x2ea240), not a rail; not there: follow stays as it was. comp >= 1: blend of comp updates. The word zshift sets rail+0x30, a command without it clears it |
| `<camrail_inactive n= on|off>` | n 0, on | rail n (from 1) may not be chosen / may be chosen; n 0 = all (0x2f0610) |
| `<camchr n= comp= final>` | n 0, comp 60 | chase goal, or final chase. n > 0 sets follow. comp >= 1: blend |
| `<cammode LCL>` | | LCL goal at once (0x2e2830), no blend. follow must be there already |
| `<cammode chrlock>`, `chrunlock` | | link of cutscenes (0x2ea770), not used in fights |
| `<camprm fov=>` | | fov only |
| `<camroll angle= speed=>` | 0, -1 degrees | speed > 0: turn there with speed per update, else at once (0x2e2630). Not used in fights |
| `<camquake>` | see p4 | **no fight script (001 to 021) uses it. The camera never shakes in fights** |

## 3. Rail camera (0x2e37c0)

Files `map/NNN/railcam01.han, 02 ...` read until one is missing (0x2e35b0). Each has two tracks, channel 4 = eye, 5 = target, spline; no fov, no roll (`formats/curves.mjs` reads them as cameraPosition, cameraTarget).

| map | rails | length, keys |
|---|---|---|
| 1 | 1 | 200, 3 keys at 0 86 200 |
| 2 | 11 | 200/6, 199/4, 200/3, 220/8, 300/7, 200/3, 40/2, 50/3, 90/3, 90/2, 90/2 |
| 3 | 4 | 100/2, 200/3, 100/2, 100/2 |
| 4 | 1 | 200/3 |
| 6 | 3 | 100/3, 100/4, 100/3 |
| 5, 7 to 13 | none | |

The place on the rail is where the **target track** passes nearest to the player (search on channel 5: 0x2e36f0 takes 0x50001 or 0x50002). The time is a pure function of the player's place: no damping, no look-ahead.

```
rail fields: rails[], inactive[], zoneRail = -1, current = -1, blendTime, left = -1, startEye, startTarget, lastP, zshift
update(camera, dt):
  F = camera.follow; if !F or !F.ready: return
  P = position of F (root); time = 30
  if place has hits and P != lastP:                                  // 0x296df0
    lastP = P
    node = a shape with mask 0x1000 that contains the point P
    if node and node.user != 0xffff:
      rec = hits.user[node.user]                                     // { int rail, float time, 0, 0 }
      if !inactive[rec.rail - 1]: zoneRail = rec.rail - 1; time = min(rec.time, 1200)
  previous = current
  for each rail (only zoneRail if zoneRail >= 0) that is not inactive and has keys:
    k = key of the target track nearest to P (3D, the first of equals)              // 0x2e4930
    if keys >= 2, repeat:
      a = key before k, or k if it is the first; b = key after k, or k if it is the last
      if |a - b| < 0.5: stop
      points: a, 8 points of the curve at a.t + i*(b.t - a.t)/9 (i = 1..8), b
      k = nearest of these ten; its neighbours are the next a and b
    keep the rail with the smallest distance: current = i, t = k.t
  if some rail was found:
    changed = current != previous and previous != -1 and time > 0
    if changed: startEye, startTarget = present eye, target
    eye, target = curves of the rail at t                                           // 0x2a9df0
    if changed: blendTime = left = time                               // starts again if one was running
    if left >= 0:
      left -= dt; r = max(left,0)/blendTime; u = r*r*(3-2r)
      eye, target = rail + (start - rail)*u; if left <= 0: left = -1
  if zshift: eye.z += P.z - target.z; target.z = P.z                  // x and y stay
  eye = outOfCameraWall(eye, target)                                  // 5
```
- zoneRail stays when the player leaves the zone, until he enters another one. Before the first zone all rails compete.
- Only maps 3 and 6 have zones. Boxes (centre / half size, not turned except by their frame; the engine reads them from the .hat):

| map | zone | rail, time |
|---|---|---|
| 3 | (250,202,1547) / (804,200,762), frame 180 | 2, 30 |
| 3 | (-497,202,-992) / (478,200,330), frame 165 | 3, 30 |
| 3 | (-1002,202,914) / (518,200,334), frame 153 | 1, 30 |
| 6 | (12,243,-392) / (500,250,700), frame 160 | 1, 30 |
| 6 | (2,241,412) / (500,250,800), frame 164 | 2, 30 |
| 6 | (205,243,81) / (571,250,236), frame 168 | 3, 30 |

  The numbers are in the space of the frame. Map 2 has 11 rails and no zones: the nearest rail wins at every update, change = 30 updates of blend.
- The rail camera ignores `lock`.
- Fight 4 (music): all rails off, rail 4 on: eye between (755.5, 161.9, -925.2) and (750.2, 311.9, -929.4), target (679.2, 84.3, -745.8) to (565.2, 189.3, -867.6), at the point nearest to character 6. She does not walk, so the picture stands.

## 4. Chase and lock-on camera (0x2e2b80)

near, far, above = cmn[0x1bc], [0x1c0], [0x1c4] = **400, 600, 200** (0x2e2b20). LOOK = 0.7 (of `height`), KEEP = 0.9, STEEP = 0.9.

```
look(c) = position of c, y + 0.7 * height if type >= 3
update(camera):
  F = camera.follow; if !F or !F.ready: return
  P = F.pos; T = look(F); R = (near + far)/2 = 500
  if first:                                                 // once after the command
    eye = (T.x + R*sin(yaw F), T.y + above, T.z + R*cos(yaw F)); target = T; return
  E = (eye.x, T.y + above, eye.z)
  L = camera.lock
  if L:
    Q = look(L); d = T - Q; n = T + d/|d| * R               // the player stands between camera and target
    E = (n.x, max(n.y + above, P.y), n.z)
    T.y += (P.y - n.y) * |d| / (R + |d|)                    // n.y without `above`
  h = hypot(E.x - T.x, E.z - T.z)
  if h < near or h > far: E.xz = T.xz + (E.xz - T.xz) * (near or far)/h
  if L and |P.y - L.pos.y| / |P - L.pos| > 0.9: E = eye      // too steep: the eye stays, all three
  target = 0.9*target + 0.1*T
  eye    = 0.9*eye    + 0.1*E                               // per update, not scaled by dt
  eye = outOfCameraWall(eye, target)
```
- The framing of the target comes only from the eye standing on the line target to player. T is the player's chest, moved up or down by the T.y line; there is no point between the two and no change of fov or distance.
- `lock` is written in every update by the player control 0x3393d0: `camera.lock = *(mind+0x2c)` (field 0 of the lock object). How a target is chosen (button 0x14 = 0x305430, right stick 0x12/0x13 beyond 0.8 = 0x339bb0, 0x305540, 0x305900) belongs to the control spec. In fight 15 (manipulator 6, 0x33d270) the lock is taken away in states 7 and 8 and put back afterwards by itself (0x305530). **Correction**: older notes give 0x33d270 to manipulator 9.
- Nothing else is done about things standing between player and camera.

### Final chase, fight 20 (0x2e31c0, 0x2e32c0)
The same with far = 600 or 650 (cmn[0x1c8..0x1d0] = 400, 650, 200). Before each update:
```
n = number of fighters (0x2fb760) with type >= 3, flyer (+0x235) != 0 and (hoverHeight +0x22c, or node y if that is FLT_MAX) >= 200     // 0x2fc6f0, 0x2fcef0
far = n > 0 ? 650 : 600
```
`FOLLOW_END` in camera.mjs is always 650: wrong for fights. The old description "650" is the second set only.

## 5. Camera walls (0x2e2950, filter 0x2e78f0)

Used by rail and chase only. Mask **0x2000**, shapes with flag 2 skipped.
```
outOfCameraWall(eye, target):
  ray from eye toward target; take a shape whose entry point is within 0.1 of the eye (dist^2 < 0.01), that is: the eye is inside it
  eye = the point where the ray leaves that shape            // one shape per update; target stays
```
**The ray 0x2966b0** (all readers of rays: camera walls, 0x301e40, 0x2e61f0, ground 0x2fd490, water) (added; compared with 17500 random rays on maps 1, 2, 3, 4, 6, 10, 12: always the same hit or none, near within 0.025, far within 0.035, both on map 2, elsewhere 0.0033):
- It gives the entry and the exit point of the **first shape in the order of the tree** that is hit and that the filter takes, **not the nearest** (on map 2 another one is nearer in 263 of 669 hits). So of two walls that the eye is in, the first in the file counts. Entry = the start itself if that is inside.
- Before a node's shapes and children, the ray is tested against the node's ball, **with a mistake** (0x296850, `vmaddz.y vf13,vf1,vf1z`): for d = start - centre and the way w with x = d.x*w.x, y = d.y*w.y, z = d.z*w.z it takes x + y + y*z for x + y + z. A ray that starts outside of a ball misses many things in it, and a level one along z all of them. Straight down nothing is changed.
- The balls of nodes without a frame are not those of the file: 0x295790, called once when the place is set up (0x301550), makes them anew from the children (smallest ball around two, one after the other, 0x295730), with the frames as they are before any clip has moved them. Never again for places; for characters in every update.
- Into the space of a frame it goes with a true inverse (0x27d4c0, 0x209960). The axes of the frames of map 2 have lengths of about 0.9999.

| map | shapes with 0x2000: centre / half size |
|---|---|
| 3 | (-1253,200,39)/(467,500,1093); (1263,200,39)/(467,500,1093); (0,202,-1218)/(831,500,219); (0,202,1310)/(828,500,335); (-617,88,947)/(245,137,55); (633,200,1020)/(265,200,119) |
| 4 | (529,319,2133)/(1958,371,760) |
| 6 | (-296,246,-2803)/(500,250,600); (486,243,-2999)/(500,250,600); (-16,248,449)/(1491,500,250); (-617,242,-1547)/(419,250,750); (1015,238,-1716)/(419,250,2163); (-700,236,196)/(500,250,600) |
| 10, 12 | 13 and 3 shapes with 0x2100: wall for characters and for the camera |
| 1, 2, 7, 9 | none (7 has no .hat) |

## 6. LCL camera, fight 15 (0x2e68f0 make, 0x2e6a70 update)

OFFSET = (0, **200**, **150**) (set at 0x47c5e8..0x47c604). HOLD = 400. The place is moved round the player, who stands at (0,0,0) (0x302d60, see 10), so P is always 0.
Fields: H (helper point), lastAngle, noTarget = true, first = true. `wrap` = into ±pi by one 2 pi.

```
make: needs follow. H = (0,0,-400); target = H; eye = P + rot(F) * OFFSET          // 150 behind, 200 up
update:
  L = camera.lock; if !L and first: L = the fighter with number 4 (0x2fb760, 0x2fbc00), or none
  if L: H = L.pos (root); noTarget = false
  else:
    if !noTarget: H = (target.x, 0, target.z); lastAngle = 0
    b = wrap(atan2(H.x-P.x, H.z-P.z)) - lastAngle; v = 400*(sin b, 0, cos b)
    if !noTarget: y = wrap(atan2(v.x-P.x, v.z-P.z)); eye = (P.xz - 150*(sin y, cos y), 200)
    w = wrap(atan2(eye.x-P.x, eye.z-P.z)) - yaw(F)                                // not wrapped
    k = 1 - | |w/(pi/2)| - 1 |; ang = (w < 0 ? k : -k) * 0.5235988 (30 degrees)
    H = v turned by ang: (v.z*sin + v.x*cos, 0, v.z*cos - v.x*sin); lastAngle = ang; noTarget = true
  // the target goes round the player and not through him
  yH = wrap(atan2(H-P)); yT = wrap(atan2(target-P)); altH = 2pi-|yH|; altT = 2pi-|yT|
  if |yH - yT| < pi/2: target = 0.9*target + 0.1*H
  else:
    d = (400 + |H|)/2
    if yH < 0 and yT > 0:
      s = wrap(yH + altT)
      if s < 0: if (altH-|yT|) < (|yH|-|yT|): yH = altH    else: if (|yH|-|yT|) < (altH-|yT|): yH = altH
    else if yT < 0 and yH > 0:
      s = wrap(altH + yT)
      if s > 0: if (|yH|-altT) < (|yH|-|yT|): yT = altT    else: if (|yH|-|yT|) < (|yH|-altT): yT = altT
    g = wrap(yT + wrap((yH-yT)/2))
    M = (P.x + d*sin g, (H.y+target.y)/2 + P.y, P.z + d*cos g); target = 0.9*target + 0.1*M
  if L:
    y = wrap(atan2(target-P)); pitch = atan2(target.y-P.y, hypot(target.xz-P.xz))
    eye = (P.x - 150*sin y, 200 + 100*sin(-pitch), P.z - 150*cos y)                 // y is absolute
  first = false
```
So with a target: the eye stands 150 behind the player on the line to the (damped) point looked at, 200 high, up to 100 lower when the target is above. Without a target the eye stays where it was and only the point looked at swings by up to 30 degrees against the player's turning. No walls, no fov, no damping of the eye itself. The s-branches are written as the code has them, but they can be left out: `g = wrap(yT + wrap(yH - yT) / 2)`, the middle of the shorter arc, is the same number in every case (corrected, was **I**: 112198 random pairs of 90 degrees and more without a difference, and 59 such steps in the original). Leaving out the branches and keeping the last line as it stands is wrong, though: then the point looked at jumps to the far side.
(added) The test |yH - yT| < pi/2 is not wrapped, so with a target near yaw pi the sign of a tiny x decides which branch is taken. Without a lock the original's sine and arc tangent (errors of about 3.4e-5) let H drift by about 0.014 per update, so a rewrite with exact ones ends up to 0.8 beside after 600 updates, and up to 17 (target) and 1.2 (eye) for some 75 updates if the lock then comes back near pi. With the original's state put in at every update the difference is 0.005. Not worth copying.

## 7. Bowling cameras, fights 10, 21, 11

cmn: [0x200] = 120, [0x1fc] = 60, [0x84] = 200, [0x88] = 150, [0x8c] = 300, [0x90] = 30.

**Aiming** (0x2e66c0), every update, no damping, no walls: `z = unit(z axis of the player, y = 0); eye = (P.x - 120*z.x, 60, P.z - 120*z.z); target = eye - 120*z` (y 60). It looks forward from 120 in front of the middle of the Eva, 60 above y = 0.

**Ball** (0x2e61f0):
```
B = camera.follow (the thrown thing); needs type >= 3 and ready
pins = fighters list without B, only number 303
if pins.length and horizontal distance(eye, pins[0]) < 3*200: return                 // stands still near the pins
if dir == 0: dir = unit(B.body.velocity) (3D, once); offset = (-200*dir.x, 150, -200*dir.z)
eye = B.pos + offset; target = (B.x + 300*dir.x, 30, B.z + 300*dir.z)
A = (B.x, 30 + (eye.y-30) * hdist(B,target)/hdist(eye,target), B.z)                 // the line of sight above the ball
ray from A toward eye, mask 0x100 (character walls): if near or far point of the hit is closer to A than eye:
  eye = near point if it is not farther than the far point, else the far point; then 1 more toward the old eye
```
**When** (manipulator 5 of the player, all blends 60):

| step | condition | camera |
|---|---|---|
| 0x33ba50 | may throw: 0x310420(chr), state != 0xb, 0x3101b0() | aiming goal + blend 60 |
| 0x33b740 | aim button 0x15 let go and nothing held any more | rail + blend 60 |
| 0x33b740 | button 0x16: thrown; mind+0xc8 = 1, +0xd0 = the thing | rail + blend 60 |
| 0x33b5a0 | thrown, manager+0x250 == 0 and `held` == 0 (left the hands) | follow = the thing; ball goal + blend 60; manager+0x250 = 1 |
| 0x33b5a0 | ball: vx^2 + vz^2 < 1.0 | fade out 10; when black: rail (chase if none), follow = player, no blend; fade in 60; +0xc8 = 0, +0x250 = 0 |
| 0x33b5a0 | the thing has disappeared (follow = 0) | +0xc8 = 0, the camera stays |

While aiming: stick x turns the player by -x degrees per update (0x2ddd10), effect 410 clip 1 stands at the player.

## 8. The scene inside fight 13 (mind 112, character 217)

Not a script: 0x32b980 starts it (Me on the ground, distance to O below 100, O in state idle or walk, Me has hp, two waiting times over: opponents' spec), 0x32d010 sets it up, 0x32d540 / 0x32d6c0 run it, 0x32dfa0 ends it. Me = 217, O = player 101 (mind+0xbc).

Begin: goal = chase **with follow = 0** (so nothing moves the camera); targetFrame kept in mind+0x2c8 and taken away; eye = **(214, 10, -818)**, rotation 0 (it looks level along +z). Me at **(133.6, 2, -730)**, z axis along (-0.8, 0, 0.6) (so it looks toward (0.8, 0, -0.6)); O at **(198, 0, -716)**, rotation 0 (looks along -z, toward the camera). Speeds, forces of both 0; both +0x211 = 1. All other fighters, objects (not effects, type 2) are hidden with +0x211 = 1 and remembered. Timer = 120 (corrected: 156 stands in 0x489cb8, but the start of the mind, 0x32b880, replaces it by cmn[0x1f4] = 120).

| step (mind+0x2a4) | what the camera part does |
|---|---|
| 0 | 120 updates (corrected) |
| 1 | 30 updates, then the hide flag of O's parts is cleared (0x29c0a0), timer 120 |
| 2 | until chr+0x2e0 of O is 2 or 3; timer 78 |
| 3 | while timer > 0 (77 updates): `eye += -2.4 * (unit z axis of the camera) + (0, 1.15, 0)`: back and up, from z -818 to about -1003, y 10 to about 99. Not scaled by dt. Then by +0x2e0: 3 goes to step 5 with timer cmn[0x214] = 200, 2 goes to step 4 |
| 4 | no camera work; ends when Me is hit by 101 (0x32df70, onHitTaken) |
| 5 | timer below 0: end |

(confirmed by a recording of 494 updates: the eye stands for 212 updates, which are 120 + 30 + 62 until the button was missed (corrected), 77 moves, ends at (214, 98.55, -1002.80), and the rail comes at once with follow = O.)

O is put on its place in every update (setPosition 0x479728). End: the others are shown, their +0x211 = 0 (not 103 and 336); if Me has hp: **rail goal at once, no blend**, follow = O, targetFrame back. What the steps mean for the fight: opponents' spec.

## 9. Which camera in which fight

n = follow. Rail unless said. All from `NNN/start.txt`; no other file of a fight has camera commands.

| fight | map | camera | fov | fog r g b near far |
|---|---|---|---|---|
| 1 | 1 | rail n=1 zshift | 45 | 80 100 100 0 25000 |
| 2 | 2 | rail n=101 | 45 | 80 100 100 0 25000 |
| 3 | 3 | campos shots of the script, then rail n=101 zshift, comp 40 (jump EVSKIP: 0) | 45 | 80 90 100 0 6000 |
| 4 | 3 | rail n=6, only rail 4 active | 70 | 80 90 100 0 6000 |
| 5 | 2 | rail n=101 | 45 | 80 100 100 0 25000 |
| 6 | 2 | rail n=101 | 45 | none |
| 8 | 4 | rail n=101 zshift | 45 | 30 40 60 0 6000 |
| 10, 21, 11 | 2 | rail n=101, plus section 7 | 45 | none |
| 12 | 6 | rail n=101 | 45 | none |
| 13 | 6 | rail n=101, plus section 8 | 70 | none |
| 14 | 3 | rail n=101 (nobody), then n=1 comp 40 zshift | 45 | none |
| 15 | 7 | camchr n=5 comp 0, then LCL | 45 | none (focus, see 13) |
| 16 | 2 | camchr n=101 for the talk before, then rail n=101 at once | 45 | 80 100 100 0 25000 |
| 19 | 10 | chase / lock, n=101 | 45 | 10 10 20 -500 4500 |
| 20 | 12 | chase final / lock, n=101 | 45 | 100 50 20 4000 30000 |

So lock-on moves the camera only in 15, 19 and 20. In rail fights the camera does not know it (what it does for the player: control spec). comp is 0 where not given in the table.

## 10. Places in fights

- **What moves**: the clips of the parts start with the place and loop, as in cutscenes (0x301550, 0x301ce0). No part of any map breaks, opens or blocks by itself. Things that break, fall or can be carried are characters: 304 (map 3: fights 3, 4, 14), 305 to 310 (cars), 314 to 317 (street things, map 2), 320 to 325, 327 to 334, 336 (map 6), 303 (pins); numbers from the scripts, what each one does: objects' spec.
- **`<mapanm c= s= e= loop= stop nowait>`** (0x2ead70, 0x3022a0): c = part; s 0, e -1, loop 0 (negative = for ever) in clip updates. Unknown part: dropped. `stop`: part stands still. `allhalt`: all clips of the place end. Else only if e is given: plays from s to e. Without nowait the script waits until the clip stands. Clip step (0x3022f0): `t += speed*dt; while t > end: if loops == 0: stop at end; else t -= end - start, loops -= 1 unless -1`. Used once: fight 3, `door-R01` (map 3, 100 long): 0 to 50 with waiting, then 50 to 100 with nowait.
- **Bowling** uses the part `PinRoute` of map 2: 0x33d8d0 starts it at a time and plays to the end once, speed manager+0x248; 0x33dbb0 speed 0; 0x33dc10 goes on with speed cmn[0x1dc] = **0.5** from manager+0x244. Pin n stands on the part's frame 100 + n (0x329ac0, 0x329d80). Bowling spec.
- **`<point x= y= z=>` ... `<point set=NAME>`**: points are collected in the script runner; `set` makes a named list of them in the battle scene ([0x48a0f0]+0x54, object 0x2e7ff0), found by name (0x2e9170). They do nothing by themselves. Readers:

| set | fight | points | reader |
|---|---|---|---|
| StripeRoute0, StripeRoute1 | 2 | 6, 6 | mind 110, 0x3232d0: +0x264, +0x268 |
| StripeSuckPoint, BuildingPoint | 2 | 7, 7 | mind 110: +0x288.., +0x2a4.. |
| ImpossibleMovePoint, ReturnPoint | 2 | 3, 3 | mind 7 (player), 0x33a730: +0x54.., +0x60.. |
| SoundRoute | 5, 6 | 8 | mind 107, 0x326f50: +0x1a4 |

  All have y = 2. Values: the scripts.
- **Limit of the field**: the shapes with mask 0x100 of the map's .hat, nothing else. Fight 2 has three more places (mind 7: 0x33a840, 0x33aca0, 0x33ad30): when the player comes within 200 (horizontal) of ImpossibleMovePoint i, control is taken away, he turns to ReturnPoint i (0x2ddd10 at full speed) and walks (0x300560) until he is within 20 of it. Not while bit 3 of `*(mind+0x3c)` is set. (corrected, was **U**) These are the four permission bits of the tutorial (rules.md 7): 0x344a80 counts the centre texts (mind+0x4c, from -1) and 0x33a7b0 sets the bit of that number when the text goes away. Bit 3 comes with the 4th and last one, so the three return places work only during the tutorial. Map 7 has no .hat and no limit.
- **Map 7** (0x302420): lowest ground -1000000, density 1000, viscosity 0.001 (else 0, 1.2, 1.8e-5; place +0xdc, +0xe0, +0xe4; handed to `body` in 0x30af40 and 0x31c450): the drag in fight 15 is that of water. 0x302d60, every update: the character world+0xa8, or else number 5, is put back to (0,0,0) and all other fighters, objects and effects are moved by the same way. So positions there are always relative to the player.
- **Water, maps 10 and 12** (0x302f70), fighters whose +0x213 is 0: ray down from 150 above the feet, mask 0x4000; `inWater` (chr+0x236) = root y <= water level; without water below, it stays as it was (added; 14000 recorded values agree). It is worked out at the start of the update, from where the character stood after the one before. Reader: 0x2df5e0 (vt slot 0x54): foot sounds 1001 and 1002 become **1067** in water; on land and in the air (`air` != 0) they are silent. Rings (effect 419) at each foot: as in cutscenes. Flat ground at y 42 (map 10, box top) and 43 (map 12), size 1236 x 1636; water level 26.
- **Wall in the way?** 0x301e40(dist, place, from, dir): is a 0x100 shape on the ray, near or far point closer than dist (-1: any distance). Used by the computer minds (0x312420, 0x3276b0, 0x332e90 with 150, 0x332fc0, 0x334950, 0x334990, 0x334a50, 0x335410) and bowling 0x33d960.

### Bits of the hit shapes (all readers in the program)

| bit | meaning | readers |
|---|---|---|
| 0x100 | wall for characters | 0x2f9b10, 0x2fb130 (effects), 0x301e40, 0x329d80, 0x330740, 0x333080, 0x33dee0, 0x33fc20, 0x2e61f0 |
| 0x200 | ground | 0x2f9b10, 0x2fd490, 0x33dee0 |
| 0x1000 | rail zone, map 3 and 6 | 0x2e37c0 |
| 0x2000 | wall for the camera | 0x2e2950 |
| 0x4000 | water, map 10 and 12 | 0x302f70 |
| 0x8000 | building, map 2 (20 boxes on frames 521 to 549) | 0x310ee0 |

A wall for the camera does not stop characters and the other way round, except where both bits are set (0x2100).
.hat header +0x18 = offset of the user table (records of 16 bytes: int rail, float time, 0, 0), node +0x0c (u16) = index into it, 0xffff = none.

**0x8000**: class of the player with the word `fork` (0x310c10, fights 5 and 6; carries character 402 at +0x2e0). On event 1 (signal) with value 1.0: if a shape of 402 touches a 0x8000 box, effect 403 is made at 402's place, tied to the player. With value 2.0: the effect 403 plays its clip 2 once at that place. Only show, the building does not change.

## 11. Shaking and vibration

- Camera shake: never in a fight (2). Being hit, landing and explosions do not move the camera.
- Pad, player hit (mind onHitTaken 0x339f00), only if hit+8 is 1 or 3 and points (hit+0x10) > 0:

| points | large motor | small motor | updates |
|---|---|---|---|
| < 5 (cmn[0x180]) | 0.8 | 0 | 5 |
| < 10 (cmn[0x184]) | 0.8 | 1.0 | 6 |
| else | 1.0 | 1.0 | 7 |

  (cmn[0x188..0x1a8]. (corrected, was **I**) Confirmed by 0x271b60 and 0x271d20: the first number is the large motor, 8 bits, value * 253.8, so 0.8 = 203; the second is the small one, which is only on or off, on from 128 of 255.) Refused while vibration is off (pad+0xe4). For a browser: `gamepad.vibrationActuator`.

## 12. The pause window 058 (0x346ae0, made by 0x3393d0 on button 0xe = START)
(corrected: it is the PAUSE window, there is no command menu.) While it is open: a soft focus over the whole picture as it is at that moment, HUD included, shifts 2.75 and 2.25, multiple 1, colour 1, strength 0 to 0.8 in 30 (0x3472a0); the word PAUSE is drawn after it and stays sharp (0x3474a0). The camera rests like the whole game. HUD spec 10.

## 13. Picture effects, shadows, trails

| what | fights | values |
|---|---|---|
| fog | table in 9 | as in cutscenes |
| `<focus>` | 15 | xshift 6.5 yshift 6.5 multiple 1 add a 0.5, for the whole fight |
| blur, filteranm, syncrate, light changes | none | clock speed stays 1 (only writers 0x2e9200, 0x2e89f0, 0x2f1de0, 0x2f2d30) |
| shadows | all | as `look.md` 11: a blob under each foot, only characters with chrparam byte 0x11: in fights 1 2 101 to 107, 201 213 215 216 218 219. Not 202, 208, 214, 217 and not objects |
| `<chrtrail>` on 105 | 12 | id 0, 30 points, nodes 199 198, sub, 1.0 0.1 0.1 0.3 |
| trail of 217 | 13 | see below |
| `<chrslave>` | 12, 16, 19, 20 | below; drawing as `look.md` 12 |

`<chrslave>` (color = newest rgba, oldest rgba; scale = newest xyz, oldest xyz):

| fight | zshift | color | scale |
|---|---|---|---|
| 12 | 30 | 0.2 1 0.4 0.8, 0.1 0.8 0.2 0.5 | 1.2, then 1.0 1.0 0.9 |
| 16 (on 218: slavenum 2, slavecap 10, slavetrans not) | 10 | 0.89 0.49 0.21 1, 1 0.7 0.5 1 | 1, then 0.9 |
| 19 | 10 | 0 0.57 1.0 0.7, 0.59 0.8 0.93 0.3 | 1, then 0.9 |
| 20 | 30 | 1 0.2 0 0.7, 1 0.1 0 0.5 | 1, then 0.9 |

The animation events slavemakeflag (24) and trailmakeflag (27) switch them (`animation.md`).

**Trail of 217** (class 0x30cc30, set up in 0x30cd70, again in 0x32dfa0): a ribbon between two points that hang on node 1001 at (2, 2, 0) and (2, -2, 0); 32 pairs, one per update, 1 point between; colour 1 0 0 1, normal blending, fading to 0 at the oldest. Kept at chr+0x2c4. It is on from the start; taken away when the scene of section 8 begins (0x32b980), made again when the scene of section 8 ends and 217 lives.

No flash or change of colour on being hit was found in this part; hit marks are effects (combat spec).

## 14. What to add

**camera.mjs**
1. Goals get the camera: `update(camera, dt)`; blend updates the inner goal first (section 1). Keep "stand still" for camanm.
2. `rail(body, { frames, zshift })`, `setRail(n, active)`, the Rail goal with rails and zones from the place (3).
3. `camera.lock` (a character or null), used by Chase and LCL; clear `follow` and `lock` when a character disappears.
4. Chase: lock part, steep rule, first update sets eye and target, camera walls; final: 600 or 650 by the flying fighters.
5. Goals `Lcl`, `BowlingAim`, `BowlingBall`; `hold({ eye, turn })` for the scene of fight 13 (a camera with its own rotation and no target).
6. Roll with a speed is not needed for fights.

**place.mjs**: `rails` (curves of railcamNN.han), `railZone(point)`, `outOfCameraWall(eye, target)`, `wallAhead(from, way, distance)` (0x301e40), `playPart(name, { from, to, loops })` with a promise or flag "stands", `haltPart`, speed and time of a part (PinRoute), `points` by name, `air` (density, viscosity) and `floor` per map, `inWater` on the character.
**hits.mjs**: HIT.railZone 0x1000, HIT.cameraWall 0x2000, HIT.building 0x8000; node `user` and the user table; a ray that gives entry AND exit; point in shape.

## Names

Used here beyond `names.md`: camera `follow`, `lock`, `targetFrame`; chr+0x236 `inWater`; mind+0x2c `lockObject` (field 0 = target). Mask bits as in the table of section 10. Bits of the `<chrmake>` words at 0x48a128 (0x2ead70 at 0x2eb61c): fork 1, vspiano 2, tutorial 4, bacillus 8, sword 0x10, katsuragi 0x20, otsufinal 0x40, penpen 0x80, deadbody 0x100, weightmax 0x200, CCharacter 0x400, soundevent 0x800.

## Unknown

- (settled: bit 3 of the player's mind in fight 2, section 10.)
- (settled: two camera walls at once, the first in the order of the tree, section 5.)
- (settled: large and small motor, section 11.)
