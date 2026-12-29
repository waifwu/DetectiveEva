# English pictures

The server lists the PNGs under `pictures/` each time the page loads. The [English game](http://localhost:8130/play) uses those files. [Japanese mode](http://localhost:8130/play?ja) reads the extracted game files directly. The [Spanish game](http://localhost:8130/play?es) has its own plain cards in `text/es/pictures`, drawn by `tools/cards.swift`, and takes all other pictures from here. All of them use the same saves.

The scene lettering adds 20 event pictures, 26 backgrounds, two portraits, one menu sheet and 23 model textures. The gallery also has four matching thumbnails for pictures 128, 142, 313 and 316.

## Replacing a picture

Keep the pixel dimensions of each 2D original. The sheets in `pictures/win/` supply the plates and icons of the menus. Their plain words are drawn as text: change those in `words.txt`, and their size and place in `engine/window-labels.mjs`. Event pictures, backgrounds, portraits and thumbnails follow the paths in `tex/`. Only the first picture of a gallery entry has a displayed thumbnail.

For a model, put a PNG in `pictures/3d/` using the exact texture name, including case. Keep the aspect ratio, transparency and placement of every part of the sheet. The signs use four times the original width and height to keep small lettering sharp. The renderer reads them during scene loading and falls back to the model’s pixels if an English file fails to load.

| Shared texture | Maps |
| --- | --- |
| `F01_MAR_plate01` | 001, 004 |
| `F02_BAE_road06` | 002, 005 |
| `F03_NAK_cabinet01` | 003, 004 |
| `F06_NAK_rock02` | 005, 006 |

In the [model viewer](http://localhost:8130/test/look-figures.html?en&chr=311,312,313&yaw=25), remove `en` to check the original. The [school board](http://localhost:8130/test/look-figures.html?en&map=003&eye=45,206,-550&target=45,206,-990) uses separate strips of lettering, one mirrored. The [academy](http://localhost:8130/test/look-figures.html?en&map=002&eye=-1819,113,-3800&target=-1819,95,-4044) splits its name across two window sections.

## Readings and artwork

The uncertain readings follow the supplied list. The cut-off shop names in backgrounds 008, 069 and 109 read “…TERATO”, “THE …” and “NEW KICHI”. The car plate uses Latin “I” for い and keeps 10-19. The tiny newspaper columns remain indistinct as in the originals.

ImageGen supplied English artwork for all 72 pictures. The title in `pictures/tex/cg/997.png` keeps the repaired logo and the original lower half. The [prompts for the other 71 pictures](picture-prompts.json) use paths relative to `pictures/`.

For the preview frames, welcome banner and company logo, only the lettering from the generated images was transferred to the originals. For smaller signs and documents, ImageGen produced a separate lettering layer for each picture. Canvas applied the original colors, angles and perspective and placed the lettering on the source art. The four gallery thumbnails are reductions of the finished pictures.

<details>
<summary>Title artwork prompts</summary>

Use case: text-localization. Edit target: this 4:3 title screen from the user's game. Replace the entire bilingual title logo in the top half with a single beautiful English-only logo reading exactly “DETECTIVE” (smaller first line, in bright cyan edged with gold), “EVANGELION” (large second line in a heavy tall condensed sharp serif with exaggerated angular spikes like the original Japanese logo, sky blue fading to deep indigo, gilded orange-gold edge and soft luminous white glow). Make EVANGELION bold, monumental and legible, spanning nearly the whole width. Match the original 2000s painted title typography and effects very closely. No other lettering anywhere, no Japanese characters, no duplicate English title. Keep the exact background, light rays and silhouettes and framing of the original, no cropping. Logo stays entirely within the TOP 52% of the screen. Bottom half reserved for game menu, preserve it exactly as is, no buttons, no new elements.

The built-in image generator also repaired the area around the V. Only that part of the second image was used.

Use case: precise-object-edit. Repair a single error in this English title logo. In EVANGELION the second letter is a V. There is an unwanted, floating, thin blue triangular spike with two gold edges jutting upward LEFT from INSIDE the V to the left of the D in DETECTIVE, with a hazy blue drip at its base. REMOVE THIS SPIKE COMPLETELY. Fill that entire small area with matching continuous smoky blue-gray clouds from its surroundings. The opening between the two arms of the V must be pure light and sky, a clean, empty, single triangular negative space open at the top, narrowing to a point at its base. Preserve both actual arms of the V exactly and make their gold inside edges continuous, hard, crisp and luminous. Retain the E, the rest of the letters including the high detail on the O, all text, word sizes and positions, the silhouettes, aspect ratio, framing, colors, shadows, glow, background and every other pixel exactly. No additional text or graphics. Only remove the stray spike above and inside the V.

</details>
