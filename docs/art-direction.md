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

Far things fade into the sky behind them, not into one flat fog color. The air's color in every direction is `haze` in the circuit's `sky` row, and `src/render/sky.js` puts it into every material in the game: leave `fog` on and it just works. A shader of your own needs the `HAZE` uniforms and three's fog chunks.

The last pass (`src/render/finish.js`) adds the glow, sets the circuit's `exposure`, folds light past white back into range and grades a little. Colors up to three quarters of white come out as painted, so what you pick is what you see.

## Materials (`src/render/materials.js`)

All numbers are in `LOOK` in `src/config.js`. Ask for the same thing twice and you get the same material, so don't change one after you get it.

| Use | For | Cost |
|---|---|---|
| `roadMaterial(name, colors)` (`decks.js`) | the riding surface: bumps, lit seams, the sky and the rails mirrored in it | the dearest thing in the picture, about a third of a frame, because it fills the screen |
| `litMaterial({ map, gloss, metal, glowMap })` | hull, gates, roadblocks, buildings, rocks: anything big or repeated | next to nothing with no `gloss`; one texture read with it, one more with a `glowMap` |
| `weldedMaterial(detail)` | bikes and riders (`makeMats` does it) | full light per pixel: up to 20% of a frame with a rival right next to the camera |
| `solid()` (`pickups/surfaces.js`) | pickups | the same light with no lacquer |
| `neon({ color, gain })`, `bright(color, gain)` | anything that gives off light | the cheapest there is |

**Never put one of three's own Standard or Physical materials on something that can fill the screen.** Bikes and pickups use one with its light swapped for a leaner one that looks the same (`leanLight` in `src/render/shade.js`).

- `glossyTexture(key, w, h, drawColor, drawGloss)` packs "how wet" into a color texture's alpha. Pass `glossMap: true`. This is how to get puddles and dull patches for free.
- The road is two textures: color and gloss in one, tilt (from a height picture) and glow in the other. `ROADS` in `decks.js` draws all four, in meters.
- Bare metal shows only what it mirrors. Under a night sky a big flat metal panel goes black: give it curves, or `metal` of about half.
- A bike's paint picks a surface by name: `paint(color, 'lit', 'chrome')`. Adding surfaces costs no draws. `setSurface(mats, name, { pattern, tile, rough, metal, coat, grain })` retunes one.
- Filtering a texture sideways (`anisotropy`) is paid on every pixel. Only what lies flat under the camera needs 8. Glow maps take 2, patterns on a bike 1.
- Clear a group with `disposeMaterial(m)`, not `m.dispose()`. It leaves shared materials alone.

## Neon

Neon is a color brighter than white: `neon()` or `bright()`, with a gain from `LOOK.NEON`. Things start to glow a little under 1 and glow fully at about 1.35. Keep gain under 4 or edges go jagged. Lit parts should stay under 1 except where the sun glints.

Use it for lamps, tubes, screens, blades and rims, in thin shapes set into a solid body. If more than about a tenth of an object glows, take some away. Don't outline objects with glowing lines.

## Effects

- A boost is a jet from each exhaust (`jet.js`: white-hot throat, a plume with shock diamonds) with rings leaving the tail and streaks of air past the camera. Each tier is longer, wider and a new color. The jet stops short of the chase camera (`FX.BOOST.REACH`), so it never hides the road.
- Fire, smoke, sparks and flying bits all come out of one pool in one draw (`particles.js`). Throw into it rather than making your own.
- Laser walls, pickups, shock rings and lightning are each one draw for all the bikes, and the jets one for each bike. Do the same with a new effect.

## Shapes

- Smooth normals by default. Hard edges only where a real thing has a crease or a panel gap, and give big ones a small bevel, which is what catches the light.
- Rounded, slightly swollen forms with a clear silhouette from behind, since that is where the player looks from. Exaggerate the one thing each machine is known for.
- Segments: 24 to 32 round a wheel, 12 to 16 round a body part, 6 to 8 round a pipe or bar, 5 for anything thinner than a wrist. Scenery by size on screen: under 300 triangles for repeated things.
- Budget: 20,000 triangles a bike with its rider up close (far off it is drawn with under 40% of them), 120,000 in a whole frame.
- Every mesh needs normals. Bend or scale something by hand and you must recompute them.

## Speed

Speed comes before looks. `npm run bench` must not get worse than the saved baseline, which is the game before it got this look.

Where a frame goes, in the bench (a 1280x720 picture on a processor, so only the shares mean anything): smoothing edges 30%, the road 30%, bikes 5 to 25% by how near they are, the glow 8%, gates, rails and hull 8%, sky and ground 5 to 8%, pickups 3%, walls 1 to 4%. On a phone's graphics chip count on the same order for anything that covers the screen, less for triangles, and more for draws.

- Draws are the scarce thing on phones: about 100 a frame now, against 157 in the old game. Merge what stands still, instance what repeats, and make one draw do many colors with vertex colors.
- See-through layers cost their whole area each. Keep glows small on screen, and don't stack more than two or three.
- Textures 512 at most (1024 for a sky or the road), with mipmaps, and drawn once. A circuit holds about 75 MB of them.
- New kinds of shader make phones stutter the first time they appear. Use the kit; vary its numbers.
- Don't add or remove lights, and don't use `transmission`, shadow maps or extra passes.
- Make nothing in a frame loop: reuse vectors, move instances, change uniforms.

**Far things are drawn with less** (`src/render/detail.js`, numbers in `LOOK.DETAIL`):

- A shape gets lighter only once what is left out is smaller than about a pixel on this screen, through this lens. Nothing should be seen to change. If you can see it switch, the version is wrong, not the distance.
- Nothing within 10 m of the camera is ever lightened, so the bike you ride is always whole.
- `addLevels(geometry, [{ cell, index }])` gives a shape lighter versions, which are only shorter lists of its own triangles; `lighter(geometry, cell)` makes one by joining points closer than `cell` meters. `lightenBike` does a whole bike.
- A rider at the lightest version is posed one frame in three.
- Scenery beside the track is one mesh, but only the pieces in view are drawn, nearest first (`weld` in `roadside.js`).
- The side of the pipe that is turned away is not drawn at all.
- Solid things are drawn bikes first, then the road, then the rest (`ORDER`), so what is hidden costs little.

**When frames run slow** the game gives things up a step at a time (`QUALITY.STEPS` in config, put into effect by `src/render/quality.js`):

| Step | Gives up | Saves in the bench |
|---|---|---|
| 1, where phones start | far detail, half the smoothing, half the smoke | 3% (more on a real graphics chip) |
| 2 | the sky mirrored in road, rails and towers | 10% in all |
| 3 | the road's bumps and glowing seams | 15% in all |
| then | the picture gets smaller | the most, and shows the most |

A step that doesn't help is undone. A dear new effect should add itself to these steps, and to `test/quality.test.js`.

## Do and don't

- Do look at your work on all five circuits, upside down, from behind at race distance, and with Glow at zero. It must still read without the glow.
- Do keep anything `src/render/bike.js` imports free of `document` at import and build time: the tests build bikes without a browser.
- Don't add pixel-art textures, nearest filtering, scan lines, wireframes or flat shading.
- Don't use pictures or fonts from outside. Everything is made in code.

## Checking

```
npm run bench                                   # against tools/bench-baseline.json, ~4 min
npm run bench -- --theme coast --port 5320      # one circuit, your own port
npm run shots -- --out /tmp/mine --port 5321    # every circuit, bike and effect
npm run shots -- --out /tmp/mine --only bike-ronin,garage
npm run shots -- --out /tmp/mine --phone        # on a phone screen
```

Each checkout starts its own server, so run these from your own worktree with your own port. Don't bench while something else is busy on the machine: its speed drifts by 5 to 10% even when idle, so run it twice, and if it fails by a little, bench the old game (the commit before this look, `6590a60`) straight after to see whether the machine or the game got slower. Pictures: `docs/shots/look/before` (the old look) and `docs/shots/look/after` (this one).
