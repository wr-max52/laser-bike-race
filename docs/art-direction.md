# Art direction

**A semi-realistic cartoon: Forza, a hundred years on.** Real light, simple bold shapes. Paint has lacquer on it, chrome mirrors the sky, the deck looks just rained on, and the air has depth. Shapes stay chunky and readable, colors stay saturated. The neon is still there, but as light, not as line art.

The test for anything new: would it look right as a toy photographed outdoors at dusk? If it needs an outline to read, its shape or its light is wrong.

## Color

- Each circuit owns one or two hues (`THEMES` in `src/render/themes.js`): orbital violet and blue, nebula teal, coast sunset orange on purple, city amber on navy, forge red on black. Scenery stays inside them. Bikes, pickups and laser walls are the only things allowed any hue, so they stand out.
- A rider's color is who they are. It goes on the painted panels, the neon and the pool of light under the bike. Don't let a circuit's light change it: keep the lamp that follows the camera near white.
- Three values in every view: dark ground, mid-tone objects, bright light sources. Pure black and pure white are for tiny areas.
- Paint textures as flat color with soft, large changes. Light and reflection do the shading, so never paint highlights, shadows or bevels into a texture.

## Light (`src/render/lighting.js`)

Each circuit has a `light` row: a sun, a glow from sky and ground, and a lamp on the camera. Sun and sky stay put in the world, so light sweeps over a bike as the road turns over; the lamp keeps it from going black at the top of a loop. A power of 1 lights a white wall facing it to exactly white. There are no real-time shadows. One draw puts a soft shadow and a pool of neon under every bike (`src/render/ground.js`).

Reflections are a picture of the circuit's own sky, plus a hot sun, a band of light at the horizon and two soft lights overhead. **After rebuilding or redrawing a sky, call `rig.reflect(skyGroup, theme)`** (`applyTheme` in `main.js` already does, through `rig.setTheme`). It costs a few milliseconds: fine on a change of circuit, not every frame. Put the sun in the sky where `light.sun` says it is.

The last pass (`src/render/finish.js`) adds the glow, sets the circuit's `exposure`, folds light past white back into range and grades a little. Colors up to three quarters of white come out as painted, so what you pick is what you see.

## Materials (`src/render/materials.js`)

All numbers are in `LOOK` in `src/config.js`. Ask for the same thing twice and you get the same material, so don't change one after you get it.

| Use | For | Cost |
|---|---|---|
| `deck(map)` | the riding surface | +2 to 8% of a frame over no light at all |
| `litMaterial({ map, gloss, metal, glowMap })` | hull, gates, roadblocks, buildings, rocks: anything big or repeated | next to nothing with no `gloss`; one texture read with it |
| `weldedMaterial(detail)` | bikes and riders (`makeMats` does it) | about 5 to 10% of a frame for five bikes near the camera |
| `carPaint` `metal` `chrome` `rubber` `cloth` `leather` `glass` | a few small hero objects: pickups, a gate's machinery | full physical shading per pixel; carPaint is the dearest |
| `neon({ color, gain })`, `bright(color, gain)` | anything that gives off light | the cheapest there is |

Measured with the deck filling most of a 1280x720 picture: no light 176 ms, `litMaterial` 177, `deck` 180 to 192, three's Standard 217, Physical 237. (Milliseconds of a software renderer: only the ratios mean anything.) **Never put a physical material on something that can fill the screen.**

- `glossyTexture(key, w, h, drawColor, drawGloss)` packs "how wet" into a color texture's alpha. Pass `glossMap: true`. This is how to get puddles and dull patches for free.
- `reliefMaps(key, w, h, drawHeight)` turns one grey height picture into `{ normalMap, roughnessMap }` for the physical materials. Each map is another texture read.
- Bare metal shows only what it mirrors. Under a night sky a big flat metal panel goes black: give it curves, or `metal` of about half.
- A bike's paint picks a surface by name: `paint(color, 'lit', 'chrome')`. Adding surfaces costs no draws. `setSurface(mats, name, { pattern, tile, rough, metal, coat, grain })` retunes one.
- Clear a group with `disposeMaterial(m)`, not `m.dispose()`. It leaves shared materials alone.

## Neon

Neon is a color brighter than white: `neon()` or `bright()`, with a gain from `LOOK.NEON`. Things start to glow a little under 1 and glow fully at about 1.35. Keep gain under 4 or edges go jagged. Lit parts should stay under 1 except where the sun glints.

Use it for lamps, tubes, screens, blades and rims, in thin shapes set into a solid body. If more than about a tenth of an object glows, take some away. Don't outline objects with glowing lines.

## Shapes

- Smooth normals by default. Hard edges only where a real thing has a crease or a panel gap, and give big ones a small bevel, which is what catches the light.
- Rounded, slightly swollen forms with a clear silhouette from behind, since that is where the player looks from. Exaggerate the one thing each machine is known for.
- Segments: 24 to 32 round a wheel, 12 to 16 round a body part, 6 to 8 round a pipe or bar, 5 for anything thinner than a wrist. Scenery by size on screen: under 300 triangles for repeated things.
- Budget: 9,000 triangles a bike with its rider, 180,000 in a whole frame.
- Every mesh needs normals. Bend or scale something by hand and you must recompute them.

## Speed

Speed comes before looks. `npm run bench` must not get worse than the saved baseline.

- Draws are the scarce thing on phones: about 160 a frame now, and that is the ceiling. Merge what stands still, instance what repeats, and make one draw do many colors with vertex colors.
- See-through layers cost their whole area each. Keep glows small on screen, and don't stack more than two or three.
- Textures 512 at most (1024 for a sky or the deck), with mipmaps, and drawn once.
- New kinds of shader make phones stutter the first time they appear. Use the kit; vary its numbers.
- Don't add or remove lights, and don't use `transmission`, shadow maps or extra passes.
- Make nothing in a frame loop: reuse vectors, move instances, change uniforms.
- When frames run slow the deck's reflections go first, then resolution (`QUALITY` in config). A dear new effect should add itself to `QUALITY.STEPS`.

## Do and don't

- Do look at your work on all five circuits, upside down, from behind at race distance, and with Glow at zero. It must still read without the glow.
- Do keep anything `src/render/bike.js` imports free of `document` at import and build time: the tests build bikes without a browser.
- Don't add pixel-art textures, nearest filtering, scan lines, wireframes or flat shading.
- Don't use pictures or fonts from outside. Everything is made in code.

## Checking

```
npm run bench                                   # against tools/bench-baseline.json, ~2.5 min
npm run bench -- --theme coast --port 5320      # one circuit, your own port
npm run shots -- --out /tmp/mine --port 5321    # every circuit, bike and effect
npm run shots -- --out /tmp/mine --only bike-ronin,garage
```

Each checkout starts its own server, so run these from your own worktree with your own port. Don't bench while something else is busy on the machine. Pictures: `docs/shots/look/before` (the old look) and `docs/shots/look/foundation` (old art under the new light).
