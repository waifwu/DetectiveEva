# Fight 3: Eva 01 breaks the grand piano in the music room

Owner: builder "fight03". Read in the C and in the disassembly, then compared with the running original (section 7). **[I]** = inferred, **[?]** = unknown.
Units: cm, radians, steps of 1/60 s. Neighbours: fight08.md 3 (**the class of the piano, its stages and its pieces**), control.md 4 and 8.1 (minds of the player), body.md 4 (states), fight14.md (the same room and the same piano), rules.md 8 (the story).

## 0. What happens

Shinji believes that the piano is the Angel (choice ピアノを破壊する in adv/05/10). It is not: it only stands there and falls to pieces in six stages. **Nobody strikes back, nobody says a word, and there is no help text**; the only line about it is a comment in the script, 「ピアノを破壊せよ！」. Both results lead to the bad ending adv/05/10end.

## 1. Set-up: btl/003/start.txt, map 3

| what | number | side | mind | position | turn | |
|---|---|---|---|---|---|---|
| Eva 01 of the intro | 101, anm 22 (clips 1 and 2, no sequence file), `player vspiano` | none | - | 1164, 2, -680 | 90 | deleted before the fight |
| Eva 01 | 101, anm 1, `friend player vspiano` | friend | 3 | the same | 90 | 100 points |
| piano | 202, id 2 | none | none | -360, 0, -330 | 220 | 1 point |
| 18 desks | 304, id 3 to 20 | none | none | in rows | | |

- The first line `if f[-1]` jumps to EVSKIP: never true. That part has the second `<chrmani 3>` and the only `<battlebegin>`. The part that runs has none: the end of the runner 0x2eaa70 lets her go.
- fade, map 3, `INIT01` (piano, desks, `<event win KillAllEnemy>`, fog 80 90 100 from 0 to 6000, `<event lose DiePlayer>`). Then the door opens (se 95, mapanm door-R01), she steps in, the door closes (se 94), fade, the Eva of the intro is replaced by the other one, `camrail n=101 comp=40 zshift`, `chranm 1 wait`, `chrmani 3`. bgm 18 vol 80. No `Gauge` (commented out), no `Talk`, no `pausehelp`.
- Both Evas are made behind the door and the walls push them into the room in one step, to 736, 2, -702 (measured).
- end.txt: `<fade><adv 05/10end>`, whatever the result.

## 2. Mind 3 (vtable 0x4875e0)

The player's mind (0x4874e0) but for the destructor and one handler:

```
jump 0x33af20 (vt +0x40), pressure = that of triangle, 0 to 10000:
  pressure > 3000 and owner.standsOn (+0x204) and 202 <= its number < 207:  attack(9) (vt 0x104)
  else the jump of everybody, 0x33a2f0
```
- **It is the pressure of the button, not the stick.** At exactly 3000 she still jumps (compared). Below 3000 a press counts as none anyway (control.md 2), so in practice every press on the piano is a stamp, and she can only walk off it.
- The request is refused where every attack is (states 0, 1, 3, 6, 9 only), and then she doesn't jump either.

## 3. The word vspiano (class 0x2fe7a0, vtable 0x4832c0)

Eva 01 (0x4838f0) but for the destructors and the table of the clips, 0x2f8820: slot 69 plays clip 507. Nothing else. **It has no table of notes and starts no sound.**

Clip 507, 120 steps, the stamp (technique 9 = slot 60 + 9):

| step | what |
|---|---|
| 58 to 66 | shapes that strike: bit 4, the foot |
| 60 | sound 1004 at the foot, in space, loudness 0.4 |

Its attack (record 101/507): **6 points**, near 0, far 0, force 0, no blow, mark 432, sound 1015, 30 steps out of reach. The points do not depend on the sync rate, its speed does: like all her clips 1.06 at 0.43, 1.21 just below 0.5 and 1 from there on (body.md 7).

## 4. The stages (class 0x314eb0, fight08.md 3)

| number | points | height | carries her (flags bit 1) | fist | kick, thrown desk | stamps to break it |
|---|---|---|---|---|---|---|
| 202 the whole piano | 1 | 200 | no | hits | hits | - |
| 203 without its lid | 6 | 120 | **yes** | hits | hits | 1 |
| 204 legs broken | 6 | 100 | no | hits | hits | - |
| 205 flat | 10 | 60 | **yes** | **goes over it** | hits | 2 |
| 206 rubble | 10 | 50 | **yes** | **goes over it** | hits | 2 |
| 207 what is left | 1 | 50 | no | **goes over it** | hits | - |

- All boxes are 160 x 240 cm wide, of one shape each. Fists and kicks take 2 points at a sync rate of 0.43, kicks 3 at 0.95.
- So the mind allows a stamp on 202 to 206, but only 203, 205 and 206 ever carry anybody.
- Getting onto it from the floor: 205 and 206 with every jump. 203 only from a sync rate of about 0.9 on (a leap of 127 cm) **[measured at 0.43, 0.6: no; 0.9, 0.95: yes]**, or from a desk **[I]**.
- When 203 or 206 changes while she stands on it, the next stage does not carry her, and its box pushes her out to a side while she falls. When 205 changes she sinks 10 cm with it.
- What she leaves standing on 204 or 207 has to be kicked.

## 5. Who makes which sound

There is no melody and no note that differs from another. Each stamp is the same three sounds:

| when | sound | who | loudness |
|---|---|---|---|
| step 60 of the clip | 1004, a step | the sequence of clip 507 | 0.4 |
| when the foot meets the box, the same step at the usual speeds | 1015, a blow | the record of the attack (0x30bec0, 0x2fe120) | 1 |
| one step later | **1026, the piano** | the piece that breaks off: effect 405, frame 0 of its sequence | 1 |

- **1026 (b026) is the only sound of the strings**: it rings for 1.5 s, and in its tail stand at once C, D, E, F#, G, G#, A, A#, B, each within some hundredths of a semitone of a tuned piano (measured by its spectrum; 1004 and 1015 are noise).
- A fist or a kick (1 or 2 points in its record) makes pieces of effect 404 instead, which sound 1026 too, but at frame 1 and at 0.4. So a stamp is the loud chord, a blow the soft one.
- The class of the piano itself has no call to any sound. When a stage breaks and turns into the next there is silence.
- The number of pieces is limited to 9 (fight08.md 3): with 9 lying around a new one still comes and sounds, because the oldest goes first.
- Fists 1006 and 1015, kicks 1008 and 1016 or 1015, desk lifted 1023, thrown 1008, on the floor or against the piano 1072, broken 1027 at 0.4 (all measured).

## 6. Can it be lost?

**No.** `DiePlayer` is there, but nothing in the room can take a point from her:
- the piano and the desks have no attacks and no mind, the pieces (404, 405, 412) have no shapes that strike;
- a desk that she throws never hits herself (0x2ff680 leaves out who has thrown it), and at a wall the throw is over (0x2ff460). Against the piano it is a blow like others (it took the 1 point of 202), and breaks;
- falling costs nothing.

Her points were 100 in every step of every comparison. If they are taken by force she falls, the result is 2 and the story goes on with the same bad ending (compared, section 7). The only other way out is the page's button for giving up, which counts as won, as in all fights.

**Win:** `KillAllEnemy` sees the piano (type 6) only when 207 dies. With kicks, two leaps and four stamps that takes about 1800 steps, 30 s.

## 7. What was compared

`work/fight03/led2.mjs`, both programs side by side in one process: the same places, dice, clips, sync rate and controller. After each step the rewrite's bodies are put where the original's stand (`free`: not). Compared before that, in every step: number, points, state, slot, next, stance, technique, held, holder, who carries her, both sync rates, clip time and speed, velocity, place to 0.02 cm, turn, camera, all sounds with their loudness, the numbers of all effects, and how often the dice were asked.

| run | steps | result |
|---|---|---|
| the whole fight with kicks, leaps and stamps, sync rate 0.43 (seed 1) | 1911, to the end | equal |
| the same, sync rate 0.95 (seed 2) | 1849, to the end | equal |
| the same as the first, not led at all | 1911, to the end | every stage and point in the same step; never more than 1.5 cm apart |
| fists beside 202 and 203; anything at random, 3 seeds | 1500, 1500, 700, 700, 900 | equal but for one step (1.2 cm, sliding along a wall) and a desk pushed aside (0.1 cm) |
| stamps on 203, 205, 206; a press of 0.3 and one of 0.301 on 205; walking off 203; a leap onto 203 | 400 to 500 each | equal |
| fists and kicks at 204, 205, 207 | 420, 500, 338 | equal: the fists miss 205 and 207 in both |
| a desk thrown at a wall and at the piano | 420, 560 | equal; the desk tumbles up to 1.7 cm apart |
| her points taken by force in step 20 | 232, to the end | equal |
| the start script | 700 | the same but for the time it takes to load |

Known and left alone:
- The second Eva of the script stands 3.6 cm from where the original puts her (735.8, -702.4 against 736.3, -706.0). Both find the way out of the wall in the same direction; the original comes out 1.4 cm shorter in the first step and is pushed once more in the second **[I: her shapes are not yet in the pose of the clip then]**.
- The clip time of a stage that stands still (clip 1) runs 6 steps behind in the original, which blends into it. It has no movement, so nothing is seen.
- The turn of a piece is pure chance (L * 360 degrees). The numbers are asked in another order within the step, so the same seed gives other turns.
