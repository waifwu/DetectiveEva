# Names for the fighting core

Owner: reader "body". Second version, checked against the code; details in body.md. Use these names in all specs. Addresses are functions unless marked data. Slots in section 5 are HEX here and decimal in body.md (decimal = file number).

## 1. Globals

| address | name | what |
|---|---|---|
| 0x48a100 | world | the character manager: lists at +0x20 fighters (types 4 to 6), +0x38 objects (type 3), +0x50 effects (type 2), +0x68 simple (type 1); +0x98 physics; +0xa4 loader; +0xa8 the player's character (set by the start of a player mind, read by 0x30c4d0); +0xac/+0xb0/+0xb4 list of this frame, its length, how many of it are fighters and objects |
| 0x48a104 | place | current map: +0xc8 collision, +0xdc lowest ground, +0xe0/+0xe4 air |
| 0x48a00c, then +0x2c | cmn | values of cmnparam.hpd. `cmn[0x3c]` = float or int at BYTE offset 0x3c (file offset 0x34 + 0x3c) |
| 0x48a010, +0x28 / +0x2c | chrparam / atkparam | the two tables |
| 0x489c60 | dt | steps of 1/60 s in this frame, normally 1 |
| 0x489c64 | seconds | the same in seconds, 0.0166667 |
| 0x48a0f8 | listeners | who is told when a character disappears |
| 0x48a118 | musicGame | manager of the music game (ctor 0x3408b0), made by `<make>` BEFORE `<chrmake>`; the factory looks whether it exists |
| 0x48a11c | bowling | manager of the bowling game (ctor 0x33d670), same |
| 0x48a128 | makeFlags | bits of the words of `<chrmake>`: fork 1, vspiano 2, tutorial 4, bacillus 8, sword 0x10, katsuragi 0x20, otsufinal 0x40, penpen 0x80, deadbody 0x100, weightmax 0x200, CCharacter 0x400, soundevent 0x800 |
| 0x48a0f0 | battleScene | (added) +0x10c the event list of the fight, its +0x18 = done (won or lost) |
| 0x48a0fc, 0x48a048 | query, random | (added) helper for tests against characters and the map; random numbers |
| 0x48a12c | tutorial | the player mind of the tutorial itself (mind 7, 0x33a620; corrected). What chr 101 did: +0x50 last gait, +0x51 last technique, +0x52 walk through others |
| 0x48a124 | lastEffect | the effect made by the last event 16 |

## 2. Character object (offsets in bytes)

| offset | type | name | what |
|---|---|---|---|
| 0x28 | int | number | chr number |
| 0x2c | u8 | type | 1 simple, 2 effect, 3 object, 4 person, 5 Eva, 6 angel |
| 0x2d | s8 | set | animation set (`anm=`) |
| 0x2e | u8 | side | 0 none, 1 `friend`, 2 `enemy` of `<chrmake>`; `player` does nothing (0). Same number and not 0 = friends |
| 0x30 | ptr | player | clip player: +0x20 slot table (0 = no clip), +0x38 u16 motion ids by slot, +0x70 time in seconds. `0x288ef0(player)` = running entry, its +4 is the speed in 1/60. Bones: +0x80 root (900), +0xc4 to +0xd0 feet (800 to 803), +0xd4 and +0xd8 hands (700, 701) |
| 0x34, 0x38 | ptr | events, hits | .asd player, .hat shapes |
| 0x3c | ptr | stats | +8 the chrparam record (`rec`), +0x14 holdDistance (float, = rec 0x74), +0x18 attack table, +0x1c motion record, +0x20 technique record (`tec`), +0x24 motion id |
| 0x4c | ptr | node | frame of the model: position in the matrix at (*node)+0x40, rotation quaternion +0x20, scale +0x30 |
| 0xa0, 0xa4 | f32 | eventFrame, signal | frame of the event block that is being fired; value of event 1 |
| 0xa8, 0xac | u32 | attackBits, bodyBits | which hit shapes attack (event 5), which shapes can be hit (0x10 after setup) |
| 0xb3, 0xb4 | u8 | remove, ready | deleted at the next update; loaded and set up |
| 0xb6 | u8 | hidden | (added) 1: gone for lock and minds: 214 between its clips 63 and 62 (0x31c850), a hit pin 303 (0x30f5e0) |
| 0xd4 to 0x1c4 | list | hitMemory | up to 20 entries of 12 bytes {attacker, attackBits, frames left}, +0x1c4 = count |
| 0x1c8 | ptr | body | mass point, see 3 |
| 0x1cc | ptr | shadow | |
| 0x1d0 | ptr | death | object that runs the disappearing, 0 = alive |
| 0x1d4 | vec3 | want | where the character wants to stand after this frame |
| 0x1e0 | vec3 | throwForce | impulse it gets when it is let go (event 13) |
| 0x204 | ptr | standsOn | object or character under the feet |
| 0x20c | f32 | ground | height of the ground + 2 |
| 0x210 to 0x214 | u8 | | 0x210 may stand on everything of type < 4 and on nothing else (corrected: 0x2fa324), 0x211 no characters and no walls (corrected: 0x2f9be4), 0x212 no walls, 0x213 no ground, 0x214 never stands on characters |
| 0x218 | ptr | holder | who holds me |
| 0x21c | u8 | grabbing | the grab shape is tested instead of the attack shapes |
| 0x21d | u8 | air | 0 on the ground, 1 falling or jumping, 2 hovering |
| 0x21e | u8 | fallPhase | even = going up, odd = coming down, counts on with every bounce |
| 0x21f | u8 | bounces | bounces still to come |
| 0x220 | u8 | phaseFresh | (added) fallPhase was set in this step, 0x30b4f0 skips its test once |
| 0x221 | u8 | invincible | event 14 |
| 0x222 | u8 | noDamageFlag | `<chrnodamage>` |
| 0x224 | f32 | dust | way walked, 1 = one puff of dust |
| 0x234, 0x235 | s8, u8 | flyerDown, flyer | event 25; rec 0x13 bit 1 |
| 0x228 | f32 | quietLandings | 60 at the start, counts down, no landing effect before 0 |
| 0x22c, 0x230 | f32 | hoverHeight, hoverStep | FLT_MAX = none; 10 |
| 0x236 | u8 | inWater | set by the place (0x302f70), changes the sound of steps |
| 0x238, 0x23c | f32 | height, radius | measured from the .hat shapes at setup |
| 0x240 | ptr | groundTest | replaces the step over the ground (0x2f96b0 at 0x2f974c calls its vt 0xc). (corrected: BowlingManager, start 0x33d790, sets itself on every 302 and 303, see fight10.md 2; nobody else does) |
| 0x244, 0x248 | int | comboCount, comboTimer | hits in a row, steps until they are forgotten |
| 0x24c | ptr | neck | only chr 2 |
| 0x250 | ptr | mind | the `<chrmani>` object (player control or computer) |
| 0x254 | u8 | mindOff | 1: it does not think |
| 0x258 | quat | faceTo | wanted rotation |
| 0x268 | f32 | turnSpeed | radians per step |
| 0x26c | u8 | turning | 0 no, 1 once, 2 until there |
| 0x26d | u8 | turnFirst | too far to turn: the feet stand still in this frame |
| 0x26e, 0x26f | u8 | state, slot | what is running |
| 0x270, 0x271 | u8 | nextState, nextSlot | asked for, 0 = nothing |
| 0x272, 0x273 | u8 | thenState, thenSlot | follows when the clip is over |
| 0x274 | u8 | stance | 0 normal, 1 and 2 hurt, 3: idle slot = stance + 1 |
| 0x275 | u8 | scriptHold | the state machine rests |
| 0x276 | u8 | superArmor | event 23 |
| 0x277 | u8 | ridden | under somebody (slot 0x6c): damage does not move it |
| 0x278 | u16 | technique | number of the running attack, 0xffff none; +100 in the air, +200 while riding |
| 0x27c | ptr | held | whom I hold |
| 0x280 | u8 | holdType | 1 lifted, 2 wrestling, 3 pulled |
| 0x281 | u8 | rideAction | |
| 0x284 | f32 | distNow | distance to the holder now, goes to stats.holdDistance (body.md 4.10) |
| 0x288 | f32 | clipSpeed | speed of every clip started by the state machine, 1 |
| 0x28c | f32 | lastTime | (added) clip frame of the last step, finds the start of a loop (0x2e00a0); -1 after a new clip |
| 0x290 | f32 | fallSpeed | clip speed while falling |
| 0x294 | f32[6] | fallKeys | event 11; a longer flight reads on in +0x2ac and after (body.md 4.9) |
| 0x2ac | vec3 | push | force kept for event 11 (jump, being thrown) |
| 0x2b8, 0x2bc | f32 | chainWait, chainWindow | event 7: steps until the attack is cut off, steps in which the button counts; -1 = none |
| 0x2c0 | f32 | noGrab | 30 after getting up, counts down |

From 0x2c4 on the fields belong to the class. Chr 101: 0x2c4 sync shown, 0x2c8 sync target, 0x2cc and 0x2d0 its wobble, 0x2d4 heal timer, 0x2d8 HP fraction of the last frame, 0x2dc clip speed follows sync, 0x2dd sync runs.
A character looks along its own -z, +x is its right. Directions: 0 forward, 1 left, 2 right, 3 back.

## 3. Mass point (`body`, 0x70 bytes)

+0x10 vec3 moved (cm, taken out every frame), +0x20 vec3 velocity (m/s), +0x30 weight (N), +0x40 force (N), +0x50 mass (kg), +0x5c air radius (m), +0x60 drag, +0x64 contact (0 = in the air), +0x6c fixed.
Functions: `push(body, force)` 0x278ff0 (force * 60 is added: an impulse in N s), `setWeight(body, mass, g)` 0x278f70, `bounce(body)` 0x279050, `stepBody(body)` 0x279230.

## 4. Functions of the vtable at character +0xc

Offsets go on through all three tables: second table = +0x60 and up, third = +0x78 and up. `vt(0xa4)` = third table + 0x2c.

| slot | person, Eva, angel | name |
|---|---|---|
| 0x08 / 0x0c | | destroy / remove |
| 0x10 | 0x30af40 | create |
| 0x14 | 0x2ddd70 | update (order 5100) |
| 0x18 / 0x1c / 0x20 | 0x2f4050 / 0x2b80a0 / 0x2dda30 | load / loading / setup |
| 0x24 / 0x28 | 0x2dfe80 / 0x2de530 | setPosition / setRotation |
| 0x2c / 0x30 | 0x2dffb0 / 0x2de570 | motionRecord / techniqueRecord |
| 0x34 | 0x2de580 | onHitGiven(hit) |
| 0x38, 0x3c, 0x40 | | change hit mark / hit mark of the victim / hit sound |
| 0x44 | 0x2dfe70 | clip count 0x78 |
| 0x48 | 0x2dfff0 | clip number for a slot |
| 0x50 | 0x2defc0 | onEvent |
| 0x54 | 0x2df5e0 | changeSound |
| 0x84, 0x88, 0x8c, 0x90 | | contact: normal (0 1 0), static friction, sliding friction, bounce 0.5 |
| 0x94 | 0x2de0c0 | afterPhysics (order 6100) |
| 0x98 | 0x2de220 | onRemoved(other) |
| 0xa4 | 0x2de2d0 | takeHit(attacker, bits) |
| 0xa8, 0xac | 0x2dfed0, 0x2dfee0 | touchesCharacter, touchesWall (true = no push) |
| 0xb8 | 0x2dff10 | centre |
| 0xbc | 0x2dfe20 | applyNode |
| 0xc0 | 0x2dff40 | followHolder: objects sit in the holder's hand (0x2f8750) |
| 0xc4 / 0xc8 | 0x2de940 / 0x2dea80 | getGrabbed(by) / letGo |
| 0xcc | 0x2de210 | limitHolder(delta): only 301 |
| 0xd0 | 0x2dff50 | bits of this attacker that have hit already |
| 0xd4 | 0x2df620 | ignoresHit(attacker, tec, bits) |
| 0xd8 | 0x2dfe00 | noDamage (+0x222 or ridden) |
| 0xdc / 0xe0 | 0x2dff60 / 0x2df5d0 | sync for damage 0 / sync for chains and grabbing 1.0 |
| 0xe4 | 0x2dff70 | sync rate for speed 0.5 |
| 0xe8, 0xec | | setSync(v, now), addSync(d, max); do nothing except for 101 |
| 0xf0 | 0x30b1d0 | measure (height, radius) |
| 0xf4 | 0x2dfc80 | die |
| 0xf8 | 0x2dedf0 | timeFall |
| 0xfc | 0x30be30 | loseHp(points, attacker, wall) |
| 0x100 | 0x2e04c0 | walk(direction, gait); objects: push(force, point) |
| 0x104 | 0x2e06a0 | attack(technique) |
| 0x108 / 0x10c | 0x2e1690 / 0x2df6a0 | clearThen / leaveState(old, new) |
| 0x110 / 0x114 | 0x2f0860 / 0x2f0730 | Evas only: speedFollowsSync(on) / syncRuns(on), empty except for 101 |

Mind (`mind` +0xc = vtable): +0xc destroy, +0x10 onRemoved(other), +0x14 start, +0x18 stop, +0x1c onHitGiven(hit), +0x20 onHitTaken(hit), +0x24 onWrestle, +0x28 think.

## 5. States (`state` 0x26e) and slots

| state | name | slots (hex, = number of the clip) |
|---|---|---|
| 1 | idle | 1 2 3 4 by stance |
| 2 | hold | 52, 66 (wrestling); letting go 51, 65 |
| 3 | walk | gait 0 walk 0a, 1 run 0f, 2 weakWalk 1e, 3 weakRun 23, + direction |
| 4 | holdWalk | 5a, 5f + direction |
| 5 | step | 14, long step 19, + direction |
| 6 | cower | 5 (only chr 1) |
| 7 | jump | 32 33 34 |
| 8 | holdJump | 56 57 |
| 9 | guard | 6 |
| a | holdGuard | 55 |
| b | rideAttack, throw | 69, 73 + n; throw 58 |
| c | grab | 50, 64 |
| d | attack | 3c + n on the ground, 37 + n in the air |
| e | down | 2b |
| f | getUp | 2c, 6e |
| 10 | hurt | 28 small, 29 middle, 2a large (then 2b), 2f + n, 6a shaken off, 6b partner of a hit, 6c ridden (then 6d) |
| 11 | dying | 2d, or none if it lies already |
| 12 | script | clips of `<chranm>` |

Who may interrupt what: matrix data 0x4501c0, `allowed = byte[request * 19 + state]`, and a request must be stronger (a higher number) than one already waiting (0x2e1600).

Requests: idle 0x2e0450 / forceIdle 0x2e04a0, walk 0x2e04c0, step 0x2e05c0, attack 0x2e06a0, hurt 0x2e07b0(size 1 2 3 4), hurtPart 0x2e08d0, getUp 0x2e0960, dying 0x2e0a10, jump 0x2e0b40, guard 0x2e0c20, grab 0x2e0c90(type), hold 0x2e0d30, endHold 0x2e0db0, holdWalk 0x2e0ea0, holdJump 0x2e1050, holdGuard 0x2e1140, rideAttack 0x2e11c0, throw 0x2e0fc0, cower 0x2e0ad0, ridden 0x2e1290, shakenOff 0x2e1460, script 0x2e1550. The step from request to running clip: 0x2e00a0.
