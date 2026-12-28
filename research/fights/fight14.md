# Fight 14: Shinji has to catch Penpen in the music room

Owner: builder "fight14". Read in the C and in the disassembly, then compared with the running original (section 7). **[I]** = inferred, **[?]** = unknown.
Units: cm, radians, steps of 1/60 s, `dt` = 1 per step. R = the program's dice 0x27f610, L = the shared numbers 0x48a07c.
Neighbours: minds.md 3 and 4 (base of the computer's minds), control.md 4 (player's mind), body.md 4 (states), rules.md 5 (voices), fight08.md 3 (what breaks in stages, also the piano).

## 0. What happens

Penpen strolls through a room full of desks. He runs when Shinji comes near, turns round where a desk stops him, and charges if Shinji then goes on. Shinji has him once he leaps at him **from behind**, out of walking. That is the win. **Nothing here can take a point from Shinji**, so in practice the fight can't be lost (section 5).

## 1. Set-up: btl/014/start.txt, map 3

| what | number | side | mind | position | turn | |
|---|---|---|---|---|---|---|
| Shinji | 1, anm 1, id 0, words `player penpen` | none | 9 | 283, 0, -119 | 80 | 100 points |
| Penpen | 219, anm 1, id 1 | none | 113 | 89, 0, -114 | 270 | 100 points, never lost |
| piano | 202, id 2 | none | none | -360, 0, -330 | 220 | 1 point, 300 kg |
| 18 desks | 304 | none | none | in rows | | |

fade, map 3, bgm 18 vol 80, `camrail n=101 comp=0 zshift`, Shinji, `camrail n=001 comp=40 zshift`, Penpen, piano, desks, `pausehelp`, the events, `battlebegin`, fade in, and only then the window Talk and two lines (`talk chr=-1`). The events are not looked at before the script has ended.
- **Win:** `CatchCharacter chr1=001 chr2=219`. **Lose:** `DiePlayer`. Event `s=014/001` with `RestTime 5400`: three lines that tell to come up from behind and leap.
- end.txt: `<fade><adv 14/01/03>` for both. It comes from adv 14/01/02 (`<battle 14>` at its EXIT).

## 2. Shinji with the word `penpen` (class 0x31bb60, vtable 0x485ef0)

He is a plain fighter with other clips (0x31bd70: slot to file):

| slot | 1 idle | 100 leap | 102 has him | 80 reach | 82 | 81 | 90 to 93 going with something |
|---|---|---|---|---|---|---|---|
| file, frames | 501, 60 | 502, 186 | 503, 100 | 504, 60 | 505, 90 | 506, 70 | 507 to 510: 60, 70, 70, 60 |

- The hands are out (grab flag) in frames 35 to 50 of the leap and 30 to 40 of the reach. The leap has sound 1011 at 40.
- walk 0x31bcb0 also keeps the gait. isRunning 0x31bcf0: state 3 and gait run. isLeaping 0x31bd30: state 12 and slot 100.
- catch 0x31bc80, called by Penpen: next state 2, next slot 102 + stance, mindOff = 1.

Mind 9 (0x33cf60, vtable 0x4878b0) is the player's mind without blows: punch, kick and cower do nothing.
```
grab 0x33d130:   if my OWN state is 3 (walk):                       // mind +0x38 is the owner. Not Penpen's state
                    grab(2) (the leap); particle 4 at my feet for 60 steps; if nobody speaks: voice 119, kind 2
                 else: hopes = 1; grab(1) (the reach)
think 0x33d030:  base;  hopes 1 and state 12: hopes = 2;  hopes 2: if I hold something: voice 120 if nobody speaks;  held or state 1: hopes = 0
```
- The leap turns and carries him to what he aims at from up to 220 cm. Penpen is caught 47 steps after the button at the latest.
- Reaching while he stands lifts desks. **It never catches Penpen**, also from right behind him (measured in the original at 30, 40, 50, 60, 70 and 80 cm).

## 3. Penpen (class 0x313760, vtable 0x485660)

| | |
|---|---|
| files | slots 2 and 102 play file 69 (0x313ac0). Frames: 1 100, 10 60, 15 26, 60 107, 61 54, 69 100 |
| clip 60, the charge | value 1 at 5, sound 1075 at 10, value 0 at 80 and at the end. **No flags event: it has no shapes that strike** |
| standsOnNobody | 0x313890 |
| particle 33 | while the value is > 0, in each step for 30 steps, at his feet (0x3138d0) |

- getGrabbed 0x3139d0: refused unless his mind says so (0x32f250). Then stance 1, `catch` of who grabbed him, mindOff, and from then on he lies in the middle between the hands on the ground (0x3138d0), and Talk is hidden.
- touchesCharacter 0x313a30: not charging: anybody but the target sets `bumped` (+0x2c4), he does not go through. Charging: through the target, and everybody else takes a hit with mask 0x100 of his attack, which has power 0. Desks are pushed by it, the piano shows clip 40. (corrected: the mark, the sound and the push are where the two bodies touch now, because the test of the movement fills the same checker 0x48a024 as the blows do. Measured, seed 201 of `work/check5/led.mjs 14 table`: the mark 432 stands at -289.0, 39.1, -233.0, on the piano. The class had the place of an older contact, 3.5 m from it.)
- touchesWall 0x313a90: `bumped` = 1.

## 4. Mind 113 (constructor 0x32ed30, vtable 0x487010, base of all; gets up by itself)

start 0x32f1a0: target = the oldest living character 1; state TURN. States: STROLL +0xd8, FLEE +0x104, TURN +0x130, CHARGE +0x15c.

```
canBeCaught 0x32f250:  not charging, 60 steps over since the end of a charge, |angle to Shinji| > 115 deg
notices(wary) 0x330810:   wary: distance < 400;  |angle| <= 135 deg: < 250;  else < 160 and he does not leap
wayOut 0x32fd20:   angle to Shinji + 140 + R(80) degrees. After a charge first: if less than 400 cm are free that way, the way with the
                   most room of 36 directions (0x32fe40), also free 3.2 cm to both sides (0x330120)
obstacle 0x330410: a ray to 45 deg right, 45 deg left and ahead, through each desk: nearer than 40 -> true, and which side.
                   The walls (ray 100 cm up) only set the side
stopped:           the time after a charge runs down;  obstacle or bumped

STROLL  enter 0x32f2c0: forget all ways;  go wayOut, 5000 cm, walking;  timer = 0
        0x32f330: if stopped: turn by {ahead 80 + R(200), left 200 + R(80), right 80 + R(80)} degrees and go on;  bumped = 0
                  if notices(Shinji.isRunning): FLEE
                  timer reaches 60, once: voice 121 or 122 (R & 1), if he is silent
FLEE    enter 0x32f500: if he has no way: go wayOut, running;  bumped = 0;  voice 123
        0x32f5c0: if stopped: TURN because of a desk;  bumped = 0.   if !notices(wary): TURN because nobody follows
TURN    enter 0x32f6a0: timer = 0;  look at Shinji;  voice 124;  forget the way.    exit 0x32f8a0: stop looking
        0x32f730: because of a desk:  distance < 140 and Shinji's state is 3, 12 or 4: CHARGE;  > 400: attack(1) and STROLL
                  because nobody follows:  distance < 400: FLEE;  after 60 steps STROLL
                  he doesn't turn and |angle| > 15 deg: look at him again
CHARGE  enter 0x32f8d0: forget the way;  look at Shinji.      exit 0x32fa40: forget the way;  60 steps in which nobody catches him
        0x32f910: 0: looks at him: attack(0)   1: state 13: charging = 1, voice 125   2: state 1: charging = 0, next way with a look
                  3: state 1: FLEE
```
All voices are kind 2, speaker 11, and only if he is silent.

(corrected: the side of the last desk, +0x198 of the mind, is not set by 0x32ed30. In the fight's own mind, seeds 1 and 2, there is the rest of a pointer, 0xf261ac. That is neither 0 nor 1, so the first turn before he has met any desk or wall is 80 + below(80) degrees, as with 2. Penpen's type, +0x2c, is 4, a person, not 6: 0x313760. Nothing in this fight asks for it.)

### 4.1 Desks that are not there

The rays of `obstacle` start at his feet, y = 2, which is exactly the bottom of the boxes of the desks. The test has two halves, separating axes (0x296c10) and then the distance (0x297b10, both called by 0x297380). They disagree by rounding: when only the first lets the ray through, the distance is the 0 that was left on the stack, so **he turns aside before a desk that stands in line with him at any distance**. In the original, strolling for 3000 steps with seeds 1 to 6, obstacles stopped him for 43, 98, 426, 50, 273, 89 steps, and 39, 75, 365, 48, 183, 86 of them were such desks. That is a good part of how he walks, so the rewrite keeps the two halves apart too (`pierceEdges` in formats/hits.mjs), with its own rounding: 48, 8, 118, 100, 75, 189 steps. Where exactly he turns can't be the same. For the comparisons both sides looked from 1 cm higher up.

## 5. Can it be lost?

- Clip 60 has no shapes that strike, and while he charges he goes through Shinji (0x313a30). Measured: the charge passes 2.7 cm from Shinji's middle, 100 of 100 points stay, in the original and here.
- His other attack, clip 61, is the shake after which he strolls on. It strikes nothing either.
- Desks and the piano don't hurt, and there is nothing to fall from.

So `DiePlayer` never comes true by play. The only other end is to give up in the pause menu. Both lead to adv 14/01/03.

## 6. After the catch

CatchCharacter is true in the step in which Shinji has him. The fight is decided at once, and the story goes on about 60 steps later, after the fade.

## 7. What was compared

Same state, dice, input in both; state, slot, technique, points and voices were equal in every step of all of these:

| what | steps | places |
|---|---|---|
| nobody does anything | 400 | equal |
| Penpen strolls, Shinji runs at him | 1500 | equal but for 1 step of 0.8 cm |
| a chase along the desks and the walls | 2400 | Penpen equal. Shinji from step 361 on 1 cm off, where he slides along the outer wall, later more |
| three charges in a corner | 1200 | up to 1.1 cm in 6 steps |
| a charge through Shinji into the desks | 420 | equal |
| two charges into the piano | 900 | equal, it is pushed 1.4 cm each time |
| a leap from behind | 136 | equal; the story goes on 2 steps later in the original |
| a leap from the front, refused | 900 | up to 2 cm |
| reaching for a desk and for Penpen, buttons that do nothing | 900, 800 | equal |
| whole hunts by a player script | 1100, 1900 | equal for about 420 steps, then apart, as contacts with desks had been 1 to 1.5 cm off since step 87 |
