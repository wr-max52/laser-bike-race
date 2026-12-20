# Plan for a laser-bike racing multiplayer game mobile supported
The race track is a long halfpipe that winds around and defies gravity (bikes always move down toward the bottom of the track) and each bike has a trail of laser wall behind it that other bikes could crash into a wreck and lose the race. Each race is about 1 minute long, and all living players split the defeated players ante, minus the house takes a bit from each ante. There are power ups and boosts and things along the track like 5 racers and immediately 3 boosts available but if they are used they disapear.

# Gameplay
There are 3 controls: left, right and jump, all bikes start the same speed, but boosts and power ups are picked up only after the race starts. bikes can jump from the edge of the halfpipe and will land back on the pipe. hitting a laser wall or a barrier or roadblock destroys your bike and it explods and you lose and can spectate. 

# Scenery and style
It's neon cyber punk pixel art. 3rd person chase camera. They are neon sci fy motocycles with cyborgs riding them. Each bike is a different color. The only thing you can select is the color before the race starts.

# Race entry and betting
1. Select your bike color.
2. Press Start. Pressing Start places a bet of 1000 to enter the race. That 1000 is your ante.
3. When the race ends, every player still alive splits the antes of the defeated players, after the house takes its cut from each ante. 


# Decisions made in the first build
These fill gaps in the plan above. All numbers live in `src/config.js` and are easy to change.
- **Currency:** in-game credits only (no real money). New players start with 10,000. If you can't cover the 1,000 ante, a "refill" button tops you up for free.
- **House cut:** 5% of every ante. With 5 racers: 5,000 in antes, 250 to the house, 4,750 split between survivors.
- **Nobody survives:** every racer gets their ante back minus the house cut.
- **Pickups:** 2 kinds. A boost is a speed burst for 2.5s. A shield absorbs one crash. With 5 racers there are 3 pickups on the track at a time. A used one disappears and a new one appears ahead of the leader.
- **Laser walls:** they last 5 seconds behind each bike, then fade. They switch on 3s after GO so the starting grid can spread out, and the first pickups sit at least a second of riding past that point. A bike in the air above a wall clears it.
- **Jumps:** ride off the lip with sideways speed and you fly straight up, then land back on the same wall.
- **Moving roadblocks:** past 900 m about 3 in 10 roadblocks slide side to side across the pipe, 2.5 to 5 m each way, one full sweep every 2.4 to 3.8 s. Each runs on a lit rail that marks its whole path and carries a lamp that flashes brightest mid-slide. Where one is depends only on the seed and race time. Bots read where it will be, not where it is. Numbers are in `OBSTACLES` in `src/config.js`.
- **Touch control schemes (being tested):** in settings a phone player picks Hold a side (default) or One finger. Hold a side: hold the left or right half; pressing the second side while holding the first jumps (a toggle, on by default). One finger: slide left or right of where the finger landed, 45 to 110 px for full steering depending on sensitivity; a double tap within 0.32 s jumps. The jump bar is a toggle per scheme: on with Hold a side, off with One finger. The bar is 88 px tall. Tilt stays its own toggle. The rules are `createTouch` in `src/input.js`.
- **Shop:** a SHOP button in the garage sells looks only: laser wall styles (Pulse, Ember, Prism), paint finishes (Midnight, Chrome, Gold) and wreck effects (Supernova, Glitch, Fireworks), 2,000 to 6,000 credits each. One of each kind is worn at a time. Owned and worn items are saved in the browser. Tapping an item tries it on the turntable without buying it: the bike stands side on trailing its laser wall in that style, a finish repaints it and a wreck effect plays and replays. Only the price button on a row spends credits, and closing the shop puts the turntable back to what is worn. Nothing in the shop changes how a bike rides. Bots wear random items. The catalog is `SHOP` in `src/config.js`, the buying rules are in `src/shop.js` and the looks in `src/render/looks.js`.
- **Shot:** a third pickup, a red dart, in about 1 of 5 deck pickup slots. Taking it fires a bolt at the nearest living rider ahead within 450 m. The bolt travels up the track at 110 m/s and bends toward them. A hit takes 20 m/s off their speed for 1.8 seconds and never wrecks them. A shield soaks it up and is lost. With nobody ahead the shot is wasted. Bots want it more the further back they are. Numbers are in `PICKUPS` in `src/config.js`.
- **Floating pickups:** two extra pickups at a time hang 1.8 m above a lip, each on a beam of light rising from the lip. Only a bike in the air off that lip can take one; a hop from the deck does not reach. The lips are painted with launch chevrons, and until a player's first lip jump a line says riding off the side is a jump, not a crash. Bots ride off the lip for one when it is just ahead. Numbers are in `PICKUPS` in `src/config.js`.
- **Hop:** the jump control (Space, or the bar along the bottom of a phone screen) hops the bike off the deck. The top of a hop, about 2.2 m, clears a laser wall (1.6 m) but not a roadblock (2.4 m). There is no steering in the air. It recharges for 4 seconds, shown on the bar. Pressed within 0.15 s of riding off the lip it still fires and adds to that jump (coyote time). Bots hop when every way around a wall is blocked.
- **Wrecks:** a wrecked bike and its rider come out of the blast as two pieces, are thrown up the track with part of the speed they had, tumble, bounce and slide to a stop in the pipe. The rider's arms, legs and head swing in the air and go limp on the deck. Your own wreck plays as a short film: slow motion and three camera shots (low and ahead, an orbit, a pull back), then the WRECKED banner, then spectating. Rivals wreck the same way at full speed. Wreckage is looks only and cannot be hit. The thrown-piece rules are in `src/render/tumble.js`, the drawing in `src/render/wreckage.js`, the shots in `src/render/camera.js` and the numbers in `WRECKS` in `src/config.js`.
- **Slipstream:** riding beside a rival's laser wall gives speed. The gain starts 4.5 m out and rises smoothly to +14 m/s just outside the wreck distance, so near gives some and close gives more. Your own wall gives nothing and touching a wall still wrecks. Sparks arc between the bike and the wall, speed lines rush past and a hiss rises with the gain. Bots use it from a safe distance.
- **Finish line:** a gate 4,450 m from the start grid. The first rider across ends the race and gets a flat 2,500 bonus on top of the normal split. It is meant to be rare: in 300 bot races the leader's distance at 60 s had a median of 4,147 m and a best of 4,376 m. The HUD shows the distance to it under the timer.
- **Track:** generated from a seed. Each race gets a new track with loops, corkscrews and hairpins. Gravity always pulls toward the bottom of the pipe, so the track can go upside down.

# Build status
Built. To play:
- Online: https://wr-max52.github.io/laser-bike-race/ (rebuilt automatically on every push to main). It's HTTPS, so tilt steering works on phones there too.
- Desktop: `npm install`, then `npm run dev`, then open http://localhost:5173.
- Phone (needed for tilt): `npm run phone`, then open `https://<this computer's Wi-Fi IP>:5443` on a phone on the same Wi-Fi. The certificate is self-signed, so the phone warns once; tap through the warning.
- Full loop: pick a color, Start bets 1,000, 3-2-1 countdown, 60s race, results with the pot math, payout added to your credits (saved in the browser).
- You against 4 bots. Bots look ahead and dodge walls and roadblocks, chase pickups, and vary in skill.
- Chase camera that follows the pipe through loops, pixel-art rendering at about 400px tall, neon trails, explosions, spectating after you wreck (tap to switch bikes).
- Each color is its own machine with a rider dressed to match. They all ride the same. Spectre: two see-through hubless hoops under one bone-shaped shell, rider flat along it. Viper: dragster with a tiny front wheel, a huge turbine-faced rear wheel, a jet engine on top and a wheelie bar, steered with a centre stick by a hooded rider. Hornet: sport bike with a banded tail that climbs to a stinger and glass wings, rider in a tuck with compound eyes. Mantis: open tube frame around a bare reactor, thin wheels, folded claws past the front wheel. Juggernaut: plow, fat tyres (twin at the back), cargo block, two exhaust stacks, rider upright in blast armour. Ronin: bare cafe racer with a crescent crest, a sword, a scabbard pipe and a banner, rider in a crested war helmet. Phantom: no wheels, a manta on two ring pods with a V tail, pilot lying back feet first. Seraph: long pearl and gold cruiser with deep mudguards, trumpet pipes, feathered wings and a halo, rider sat back and proud. The garage shows the picked bike on a turntable; ◀ ▶ also switch bikes there.
- A bike model is two groups, `machine` and `rider`, so a crash can throw them apart; `makeBike(hex, { rider: false })` builds the machine alone and it looks finished that way (seat, bars and pegs belong to the bike). Each group is welded into one lit mesh, one glowing mesh and one set of lines with colours stored per vertex, so a bike with its rider is 11 to 14 draws. Paint finishes repaint those vertex colours by paint name (`applyFinish` in `src/render/looks.js`); the rider's suit stays apart from the bodywork. Rider poses are the `POSES` table in `src/render/bike.js`.
- The track is an orbital station circuit: plated decking, a ribbed hull with lip beacons, docking-ring gates, holo-signs overhead, and a sky with a nebula, a ringed planet and a habitat wheel.
- Five circuits that ride exactly the same and differ only in looks (colors, deck, sky, roadside scenery, roadblock shape): Nova-9 Orbital (station, armored barriers), Veil Nebula (hex crystal deck, floating shards, crystal spikes), Chrome Coast (brushed steel over a sunset shoreline, giant palms, chrome post cages), Neon District (asphalt through a night city, concrete crash barriers) and Magma Forge (cracked basalt, rock spires, basalt columns). Towers, palms and spires are only ever placed where the track never passes. Themes live in `src/render/themes.js`, scenery and roadblock shapes in `src/render/scenery.js`.
- The garage's main button is RANDOM TRACK; the smaller SELECT TRACK button opens a picker with a small rendered shot of each circuit. Either one places the bet and starts. "Race again" repeats the same choice.
- Keyboard (arrows or A/D) and touch (hold the left or right half of the screen; there are no on-screen pads, and a hint during the countdown of your first few races says how to steer). Synth sound effects.
- **Settings** (button in the garage): tilt steer on/off, a steering sensitivity slider, music on/off and sound FX on/off. All remembered. A bar under the slider follows your steering, and on phones it is also a pad to press, so the slider can be felt before racing.
- **Steering sensitivity** covers everything. For touch and keys: at the highest setting a held side is full steering at once; lower settings start at half and climb to full (0.3s at the lowest), so a quick tap is a small correction. For tilt: it moves full lock between about 6° and 19° (about 10° by default).
- Optional **tilt steer** on phones: tilt the phone like a steering wheel. "Straight" is however you're holding the phone at GO, and a RE-CENTER button at the top of the race screen resets it. Touch still works while tilt is on. Every tap on the switch asks the phone for motion access again; if the phone refuses, the menu says how to allow it.
- Tests: `npm test` runs the rules that don't need a browser (in `test/`).
- Phone layouts for both upright and sideways screens.
- Tracks never pass through themselves: loops exit off to the side of their entry, the generator steers away from earlier parts of the track, and any layout that still overlaps is regenerated.

Code layout:
- `src/sim/`: race rules with no rendering (track, race, bots, payouts). It's written so a server can run the same code.
- `src/render/`: Three.js scenery, bikes, trails, camera, the garage turntable. All textures are drawn in code (`textures.js`).
- `src/main.js`: menu, betting, HUD, results.

# Next steps
1. **Real multiplayer:** a Node WebSocket server runs `src/sim` as the authority; players send only left/right; bots fill empty seats.
2. **Accounts and a server-side wallet,** so credits can't be edited in the browser.
3. **Balance pass** from play-testing: gravity, wall life, obstacle density, bot skill.
