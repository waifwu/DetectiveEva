# Fight 8: the scorer's desk at the bowling alley, and things that break in stages (202 to 212)

Owner: builder "fight14". Read in the C and in the disassembly, then compared with the running original (section 6). **[I]** = inferred, **[?]** = unknown.
Units: cm, radians, steps of 1/60 s, `dt` = 1 per step. R = the program's dice 0x27f610, L = the shared numbers 0x48a07c.
Neighbours: minds.md 3 and 4, combat.md, body.md 4 (states), fight14.md (the piano stands there too).

## 0. What happens

The player has guessed wrong and beats up a scorer's desk that has done nothing. Eva 02 helps. It breaks in five stages, and doesn't defend itself. Then comes a bad ending, whichever way the fight ends.

## 1. Set-up: btl/008/start.txt, map 4

| what | number | side | mind | position | turn | |
|---|---|---|---|---|---|---|
| Eva 01 | 101, anm 1 | friend | 1 | 1363, 73, -77 | 270 | player; 100 points |
| Eva 02 | 102, anm 1 | friend | 120 | 1150, 50, 292 | 180 | 100 points, `chrnodamage on` |
| desks | 208, id 0 to 3 | friend | none | -595, -45, 455, 1005; 50, 355 | 180 | |
| the one | 208, id 4 | enemy | none | 1555, 50, 355 | 180 | 6 points |

fade, bgm 18 vol 80, map 4, `camrail n=101 comp=0 zshift`, window Talk, events, `fog r=30 g=40 b=60 near=0 far=6000`, `battlebegin`, fade in. No Gauge, no pausehelp, no hint.
- **Win:** `DieCharacter chr=208 id=4`. The condition looks the character up once, so it goes on with the same one while its number changes. **Lose:** `DiePlayer` or `DieCharacter chr=102`; the script itself asks whether that is needed.
- end.txt: `<fade><adv 06/04>` for both: f[998] = 1, some lines, plain gameover. It comes from adv 06/03 (`<battle 8>` after the last choice, "destroy the scorer").

## 2. Mind 120, Eva 02 (constructor 0x328970, vtable 0x486c40; gets up by herself)

| field | what |
|---|---|
| +0x104 | pause until her next blow |
| +0x108 | blows of the player so far |
| +0x10c | steps since the last of them |

```
start 0x328ac0:   base; target = nearest living enemy of type 6 (0x2fbd50, 0x2fbea0, 0x2fc000, 0x2fcb20);  pause = 180 + 120 * L;  FIGHT
targetLost 0x328ce0: target = 0, nothing else.    toIdle 0x328fd0: FIGHT
hit taken 0x328c40: from 101 only:  the third one: voice 152 + r, line 154 + r with r = R(2), kind 3, speaker 4;  count = 0
                                    else count += 1.   In both cases: since = 0
FIGHT 0x328cf0 (no enter, no exit):
   count != 0:  since += dt;  since > 300: count = 0
   no target:   look for one;  still none: return
   r = R(2);  far = record(60 + r).far = 150            // drawn anew in each step
   distance > far:  follow the target, radius far + 10, run            // only a wish for this step
   pause - dt < 0:  attack(r);  pause = 180 + 120 * L                  // refused or not
   else pause -= dt
```
She doesn't care who stands between her and the desk.

## 3. What breaks in stages (class 0x313b70, vtable 0x4859f0; size 0x320, type 6)

| | piano 202 to 207 | scorer's desk 208 to 212 |
|---|---|---|
| class | 0x314eb0, vtable 0x4858b0 | 0x3151c0, vtable 0x485770 |
| last number (vt +0x110) | 207 | 212 |
| points of each stage | 1, 6, 6, 10, 10, 1 | 6, 6, 6, 6, 1 |
| weight | 300 | -1, nothing moves it |
| pieces at a blow of 1 point / 2 / 3 and more | one / two of effect 404 / one of 405 | one / two of 420 / one of 421 |
| clip of the piece | number - 201; for 405 number - 202, from 1 to 4 | 1 |
| most pieces | cmn 0xa4 = 10 | cmn 0xe4 = 5 |

Clips: 1 stands, 40 is hit, 45 breaks (not by itself: the last picture stays). No sequence file, no attacks, no mind. 207 and 212 have no clip 40.

| field | what |
|---|---|
| +0x2c4, +0x2c8, +0x2cc | model, shapes and sequence of the next number, loaded ahead (0x314280) |
| +0x2d0, +0x2d5 | rest of the change, 60 steps; whether it changes now |
| +0x2d4, +0x2d8 | still loading, and how far |
| +0x2e8, +0x2ec, +0x2f0 | the pieces, how many, the most |
| +0x300, +0x310 | colours of the two oldest pieces |

```
takeHit 0x314fa0, 0x3152b0:  base;  only if the result is 1: 0x3149b0(how many, effect, clip), by the points of the attack itself (+2)
0x3149b0:   lying + n >= most: the n oldest go (0x314c60).    Then lying + n < most: n new ones (0x314a80), where the thing stands,
            turned by L * 360 degrees. So one less than the most lie around: 9 or 4
die 0x314220:   number < last: only dying() 0x2e0a10: state 17, clip 45, and NO death. So no condition sees it.   Else the base's die 0x2dfc80
update 0x313d90:
   changes: rest = max(rest - dt, 0);  share = rest / 60;  the old model gets the alpha `share`, and from below 0.8 on it is see-through
            rest == 0 and no request waits (+0x270): the next number: its model, its record with ALL points (0x2f3f40), its shapes; next
            state 1, slot 1; it begins to load the number after it
   more than most - 2 pieces: the oldest of them lose 0.01 alpha a step
   base update 0x2ddd70
   no clip runs any more, it does not change, and the next number is loaded (0x3146b0): the next model is put in the same place and
            plays clip 1 there;  changes = 1, rest = 60
```
- While it breaks and changes it has 0 points, state 17 and the old shapes. It can be hit and gives pieces, but nothing else happens.
- **All with one number share their points** (numbers below 300, 0x2fb270): a blow at any of the 208 takes from all five. Only the one that is struck when they reach 0 breaks. Until it has changed, the others have 0 points too, so the next blow breaks one of them at once. When one turns into a 209 the 209 are full again, also those that were there before.
- The new model draws from the moment the change begins, over it the old one fades. So nothing jumps.

## 4. How long it takes

25 points for the player: blows cost 1 to 2, kicks 2 to 3 and more with a high sync rate. Four changes take 60 steps each and the clips 45 in front of them 75 to 85.
**Eva 02 does it alone**: 6 + 6 + 6 + 6 + 1 blows of 1 point with a pause of 180 to 300 steps. If the player puts the pad down, the fight is won after 6223 to 6893 steps (about 1 min 50 s). Measured in the original with seed 5: 6955 steps to the end of the fade.

## 5. Can it be lost?

- The desks don't strike, and Eva 02 loses no points. Nobody pulls the player down from anywhere.
- **Only Eva 02 can hurt him:** her blows have no "ignores friends" bit, and she strikes whoever stands in front of her. 1 point each, and with the player between her and the desk it is one point in about 250 steps: 9 after 2400 steps, measured in both. But the same blows also hit the desk, so the fight is won when he has lost about 25 of his 100 points.
- So he can't die by himself. It would take 100 of her blows with the desk out of their reach, about seven minutes.
- If he stands in her way far from the desk, she runs against him and never strikes: she doesn't walk around anybody.

## 6. What was compared

Same state, dice, input in both. As particles draw from L in another order here, L was set anew in each step on both sides. State, slot, technique, points of everybody and the voices were equal in every step:

| what | steps | places |
|---|---|---|
| Eva 02 alone, all five stages to the end | 6953 | equal to step 5803, then she stands 1.4 to 3.6 cm off beside the desk that falls over. The story goes on 2 steps later in the original |
| the player alone, square combinations, all stages | 1319 | equal |
| kicks and blows at two desks in turn | 1500 | equal to step 1287, then 1.5 cm at a leap forward |
| the player between her and the desk | 2400 | equal, 9 points lost |
| the player beats her | 1200 | equal, six complaints |
| he reaches for her from behind; he bars her way | 2400 | equal |
| the piano of fight 14, blow by blow through all six stages | 3000 | equal, the moments of all changes and all pieces too |

Different and left so: how the pieces are turned (L), and the clip 1 of a new stage, which goes on at frame 59 in the original and begins at 0 here. Nothing moves in it.
