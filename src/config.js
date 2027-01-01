// Every tunable number in one place. The simulation (src/sim) only reads from here,
// so a future multiplayer server can import the same values.

export const ECONOMY = {
  ANTE: 1000,              // the bet a new player starts on; the choices are BETS below
  HOUSE_CUT: 0.05,         // house takes 5% of every ante
  STARTING_BALANCE: 10000, // new players start with this many credits
  REFILL_AMOUNT: 10000,    // free top-up when a player can't afford the ante
  // If every bike wrecks, each racer gets their ante back minus the house cut.
  NO_SURVIVORS: 'refund',
};

export const RACE = {
  RACERS: 5,               // riders in a race; a bet can set its own (`racers` in BETS)
  COUNTDOWN: 3,            // seconds before the race starts
  DURATION: 60,            // seconds of racing
  TICK: 1 / 60,            // fixed simulation step
  START_S: 30,             // where the start grid sits along the track
  GRID_SPREAD: 0.8,        // the grid runs this far each side of the bottom (radians); who gets which spot is random every race
};

export const TRACK = {
  RAMP_GAP: 16,            // meters between the launch chevrons painted along both lips
  LENGTH: 7500,            // meters; long enough for 60s at full boost
  STEP: 2,                 // meters between track samples
  RADIUS: 11,              // halfpipe radius
  TH_MAX: 1.5,             // angle of the lip from the bottom (radians, ~86°)
  STRAIGHT_START: 250,     // straight run-up before the track starts winding

  // The track is laid out the way a plane flies: to turn or dive it first rolls so the
  // deck faces into the bend, then bends upward into it. A bend like that lifts the
  // road ahead into view, where a flat turn hides it behind the inside wall and a
  // crest drops it out of sight. These set how hard each kind of bend may be, as
  // 1 / radius in meters, so the road ahead stays in view at boosted speeds.
  PULL: 1 / 110,           // bending up into the deck: the tightest any bend gets
  CREST: 1 / 1600,         // bending down away from the deck (a crest): kept very gentle
  FLAT: 1 / 350,           // bending sideways across the deck (a flat turn): kept gentle
  LEAN: 400,               // meters; a turn of this radius banks the pipe 45°, tighter ones more
  ROLL: 0.018,             // fastest the pipe rolls, radians per meter
  ROLL_EASE: 40,           // meters it takes to settle onto a new bank angle
  ROLL_LEAD: 50,           // meters ahead the bank looks, so the pipe leans before the turn arrives
  SLOPE_EASE: 60,          // meters it takes to settle onto a new climb or dive angle

  // The winding between set pieces: long sweeping turns and a gently rolling height.
  TURN: 0.0028,            // strongest turn each of the three turn waves adds, 1 / meters
  TURN_WAVE: [500, 1400],  // meters from one sweep to the next
  HILL: 0.1,               // steepest slope each of the two height waves asks for, radians
  HILL_WAVE: [900, 1800],

  // Set pieces, one every GAP meters. Each is long enough to take at full boost.
  FIRST: 700,              // where the first one starts
  GAP: [760, 1100],        // meters from the start of one to the start of the next
  MIX: { loop: 0.24, corkscrew: 0.24, hairpin: 0.2, climb: 0.16, dive: 0.16 }, // share of each
  LOOP: [440, 560],        // meters around a loop
  CORKSCREW: [380, 480],   // meters through a corkscrew: one full turn of a wide spiral
  CORKSCREW_PITCH: [0.5, 0.8], // how open the spiral is, radians: 0 would spin on the spot
  HAIRPIN: [440, 560],     // meters around a banked 180° turn
  CLIMB: [420, 520],       // meters up a wall and over its top
  CLIMB_ANGLE: [0.75, 0.95], // how steep the wall is, radians (43° to 54°)
  CLIMB_TOP: 0.5,          // share of a climb spent going up before it rolls over the top
  DIVE: [440, 560],        // meters down a steep drop
  DIVE_ANGLE: [0.75, 1.0], // how steep the drop is, radians (43° to 57°)
  DIVE_END: 0.72,          // share of a dive spent going down before it pulls out
  OVER: 1 / 95,            // how hard a climb's top and a dive's start push over, 1 / meters
  OVER_TURN: 0.8,          // how much they turn while pushing over, so the pipe rolls onto its side and not its back
};

// Splits: a few times a race the pipe parts into two half-width pipes that mirror
// each other, then joins up again. Pick a side; neither is quicker.
export const SPLIT = {
  COUNT: 3,                // how many a race, one in each part of it
  LENGTH: 300,             // meters from the first parting to fully joined again
  RAMP: 80,                // meters it takes to part, and to join
  GAP: 8,                  // meters each half moves out beyond touching, so there is air between them
  GAP_FROM: 0.25,          // the halves stay touching until the split is this far along (0..1)
  MARGIN: 0.75,            // meters a bike is kept back from the ridge between the halves
  MARGIN_BY: 0.3,          // the ridge has pushed bikes fully aside by this far along (0..1)
  FIRST: 650,              // no split starts before this distance
  BEFORE_FINISH: 300,      // or ends closer to the finish line than this
  APART: 150,              // least plain track between two splits
  CLEAR: 20,               // least plain track between a split and a loop, corkscrew, climb or dive (a split may run around a hairpin)
  RAIL: 0.5,               // meters tall, the glowing rail along the ridge on each side
  SIGN_BEFORE: 30,         // meters before a split that its warning sign hangs
  OPEN: 0.3,               // past this the two sides do not slipstream off each other
};

export const BIKE = {
  SPEED_START: 48,         // m/s, everyone the same
  SPEED_END: 64,           // base speed ramps up over the race
  SPEED_RESPONSE: 2.5,     // how fast speed moves toward its target
  GRAVITY: 24,             // pulls a hopping or jumping bike back onto the deck; it no longer pulls along the deck
  SLOPE: 0.45,             // how much the wall's slope weakens steering up it and strengthens steering down it
  GRIP: 6.8,               // extra sideways friction with the controls let go, so a bike holds its line
  STEER: 38,               // lateral acceleration from holding left or right
  LATERAL_DAMP: 1.3,       // lateral friction
  LAUNCH_KEEP: 0.85,       // share of lateral speed kept when flying off the lip
  LAND_KEEP: 0.6,          // share of vertical speed kept when landing back on the wall
  LIP_BOT_WANT: 2,         // how much a bot likes riding off the lip for its own sake (a deck pickup is worth 25)
  // The bike's body for roadblock hits, so you crash when the model visibly touches one.
  NOSE: 1.55,              // meters ahead of the bike's center
  TAIL: 1.45,              // meters behind it
  HALF_WIDTH: 0.28,
};

// Bumps: a sideways touch on a laser wall or another bike. A light one costs speed and
// leaves the bike unstable; a second one while unstable, or a hard slam, wrecks it.
// Speeds are sideways: into a wall across its own direction, or two bikes closing.
export const BUMP = {
  SLAM: 8,                 // m/s sideways; at or above this the hit wrecks at once
  UNSTABLE: 2,             // seconds a bike stays unstable after a bump
  GRACE: 0.35,             // seconds after a bump in which more touches are the same bump
  SPEED_LOSS: 0.12,        // share of forward speed a bump takes
  BOUNCE: 7,               // m/s sideways a bike leaves a wall at, at least
  BIKE_BOUNCE: 4,          // m/s two bikes part at, at least
  SPRING: 0.6,             // share of a harder hit's sideways speed that comes back as bounce
  STAND_OFF: 0.08,         // meters clear of the wall's wreck distance a bumped bike is put
  BIKE_GAP: 1.4,           // meters between two bikes' centers, side to side, at which they touch
  // Two bikes are far more forgiving of each other than a wall is.
  BIKE_TOUCH: 3,           // m/s closing; two bikes meeting slower than this only rub paint and nudge apart
  BIKE_SLAM: 16,           // m/s closing; at or above this both wreck
  BIKE_UNSTABLE: 1,        // seconds unstable after a firmer rub on a rival
  BIKE_SPEED_LOSS: 0.04,   // share of forward speed it takes
  BOT_SLAM: 0.7,           // bots wreck at this share of SLAM
  BOT_UNSTABLE: 1.5,       // and stay unstable this many times as long
  BOT_ROOM_S: 3.4,         // meters ahead or behind, and
  BOT_ROOM_X: 2.2,         // meters to the side, that a bot plans to keep from another bike
  WOBBLE: 0.06,            // radians the bike rocks side to side while unstable
  WOBBLE_RATE: 13,         // how fast it rocks
  SLIDE: 0.15,             // radians the back wheel steps out to either side, swinging about the front wheel
  SLIDE_RATE: 8,           // how fast it swings
  SLIDE_PIVOT: 1.1,        // meters ahead of the bike's middle that it swings about
  // Sparks thrown where a bike rubs a wall or a rival. Same fields as FX.SPARKS.
  SPARKS: { COUNT: 46, RATE: 1, HEIGHT: 0.9, SPREAD: 1.8, RISE: [1, 7], SIDE: 9, LIFE: [0.3, 0.9], KEEP: 1, TIGHT: true, FALL: 24, TAIL: 0.022, SIZE: 0.026 },
  SHAKE: 0.35,             // camera shake when the bike on screen is bumped
};

export const TRAIL = {
  LIFE: 5,                 // seconds a laser wall stays up
  SAMPLE: 1 / 20,          // seconds between trail points
  HEIGHT: 1.6,             // wall height; an airborne bike above this clears it
  HALF_WIDTH: 0.45,        // touching closer than this to a wall wrecks you
  ARM_AFTER: 3,            // walls switch on this many seconds after GO, so the grid can spread out
};

export const PICKUPS = {
  // With 5 racers there are 4 pickup slots on the track at once; a used one
  // disappears and a new one appears further ahead of the leader. A shield fills
  // a slot alone; boosts fill a slot as a side-by-side pair across the pipe, and
  // a bike can only take one of the pair. Boosts come ~1.7x as often as the old
  // 3-slot / 2.5s setup at 1.5s each, for about the same total boost per race.
  countFor: (racers) => Math.max(2, Math.round((racers - 2) * 1.2)),
  FIRST_AFTER_WALLS: 1,    // the first pickup is at least this many seconds of riding past where walls switch on
  // Every race opens with these deck pickups, in this order up the track: protection
  // first, then speed, then the first shot. After them the mix is random (the chances below).
  OPENING: ['shield', 'shield', 'boost', 'boost', 'boost', 'shot'],
  OPENING_GAP: 70,         // meters from one opening pickup to the next, at least
  OPENING_JITTER: 30,      // and up to this much more
  SPAWN_AHEAD_MIN: 140,
  SPAWN_AHEAD_MAX: 420,
  RADIUS_S: 3,
  RADIUS_X: 2,
  PAIR_SPREAD: 1.4,        // radians between the two boosts of a pair (~15m across the pipe)
  // Boost chains: taking a boost while one is still burning moves up a tier, to a longer
  // and faster burn. When the burn runs out, or a shot lands, the chain is back to nothing.
  // Tier 1 gains about 48 m over plain riding, tier 2 about 80 m, tier 3 about 120 m.
  BOOST_TIERS: [
    { time: 1.5, speed: 32 },
    { time: 2.0, speed: 40 },
    { time: 2.5, speed: 48 },
  ],
  // Shields stack: each one taken adds a layer, up to this many. A crash or a shot
  // takes off one layer.
  SHIELD_MAX: 3,
  SHIELD_INVULN: 1.0,      // seconds of grace after a shield absorbs a crash
  SHIELD_CHANCE: 0.25,     // the rest are boosts
  // The shot: taking one fires a bolt at the nearest living rider ahead. A hit slows
  // them for a moment; it never wrecks them. A shield soaks it up.
  SHOT_CHANCE: 0.2,        // share of new deck pickups that are shots (checked before shield or boost)
  SHOT_RANGE: 450,         // meters ahead it can find a target
  // Bolt speed along the track, m/s. It has to beat the fastest a rider can go, or a bolt
  // never catches a target on a full boost chain: 64 * 1.1 (top base speed at the Mayhem
  // pace) + 48 (tier 3 boost) + 24 (full slipstream) = 142.4 m/s. test/shot.test.js checks it.
  SHOT_SPEED: 200,
  SHOT_TURN: 6,            // how fast the bolt bends across the pipe toward its target, per second
  SLOW_TIME: 1.8,          // seconds a hit rider stays slowed
  SLOW_SPEED: 20,          // m/s taken off their target speed while slowed
  BOT_MISS: 0.2,           // share of deck pickups a bot overlooks: it does not steer for them
  // A bot with a lift from the bet (`wits` in BETS) also lines up early for the next boost
  // or shot, past the end of its look-ahead.
  BOT_LINE_AHEAD: 140,     // meters ahead of the bike that it looks for one
  BOT_LINE_WANT: 3,        // how much each meter nearer to its line is worth, at a full lift
  SHOT_BOT_WANT: 45,       // how much the last-placed bot values a shot pickup; the leader values it 10
  // Floating pickups hang above a lip and can only be taken by a bike in the air
  // off that lip. A plain ride from the bottom of the pipe off the lip tops out near 2.8 m.
  FLOAT_COUNT: 2,          // this many float ahead of the pack at once, on top of the deck pickups
  FLOAT_BOT_WANT: 25,      // how much a bot values one (a deck pickup is worth 25)
  FLOAT_H: 1.8,            // meters above the lip
  FLOAT_RADIUS_H: 1.5,     // taken from this far below or above
  FLOAT_RADIUS_S: 4,       // and this far before or after along the track
  FLOAT_BOT_AHEAD: 40,     // a bot leaving the lip this far or less before one counts on taking it
  JUMP_HINT: 'RIDE OFF THE SIDE: IT IS A JUMP, NOT A CRASH',
  JUMP_HINT_RACES: 6,      // shown in this many races at most, and never again after a first lip jump
};

export const OBSTACLES = {
  FIRST: 380,
  GAP_MIN: 70,
  GAP_MAX: 150,
  FINISH_CLEAR: 500,       // no roadblocks in the last stretch this long before the finish line, at any bet
  HEIGHT: 2.4,
  HALF_ANGLE_MIN: 0.11,    // half-width of a roadblock, in radians around the pipe
  HALF_ANGLE_MAX: 0.25,
  LEN_MIN: 2.5,            // meters along the track
  LEN_MAX: 4.5,
  // Some roadblocks slide from side to side across the pipe, at a steady pace that
  // depends only on the seed and the race clock.
  DOUBLE_SHARE: 0.3,       // share of roadblock spots that get a second roadblock
  MOVE_SHARE: 0.3,         // share of roadblocks that move
  MOVE_FIRST: 900,         // none before this distance, so the first ones a rider meets stand still
  MOVE_REACH_MIN: 2.5,     // meters it travels to each side of its middle
  MOVE_REACH_MAX: 5,
  MOVE_PERIOD_MIN: 2.4,    // seconds for one full trip there and back
  MOVE_PERIOD_MAX: 3.8,
};

// Each color is its own machine. They all ride the same; only the look differs.
// `design` picks the model in src/render/bike.js.
export const COLORS = [
  { name: 'Cyan', hex: '#00f0ff', design: 'spectre', model: 'SPECTRE', tag: 'Hubless light-runner' },
  { name: 'Magenta', hex: '#ff2bd6', design: 'viper', model: 'VIPER', tag: 'Turbine dragster' },
  { name: 'Yellow', hex: '#ffe600', design: 'hornet', model: 'HORNET', tag: 'Winged street stinger' },
  { name: 'Lime', hex: '#39ff14', design: 'mantis', model: 'MANTIS', tag: 'Open-frame reactor bike' },
  { name: 'Orange', hex: '#ff7a00', design: 'juggernaut', model: 'JUGGERNAUT', tag: 'Armored plow hauler' },
  { name: 'Red', hex: '#ff2a3a', design: 'ronin', model: 'RONIN', tag: 'Bannered blade racer' },
  { name: 'Violet', hex: '#a35cff', design: 'phantom', model: 'PHANTOM', tag: 'Anti-grav hover bike' },
  { name: 'White', hex: '#f2f2ff', design: 'seraph', model: 'SERAPH', tag: 'Winged pearl cruiser' },
];

export const BOT_NAMES = ['VOLT', 'NYX', 'RAZOR', 'HEX', 'ZERO', 'KIRA', 'BYTE', 'GLITCH', 'ION', 'RUNE'];

// Steering input. One sensitivity slider (0..1) covers tilt, touch and keys.
// Tilt numbers are the sine of how far the phone is rolled.
export const INPUT = {
  TILT_DEAD: 0.04,          // ignore tiny wobbles (about 2 degrees)
  TILT_FULL_LOW: 0.32,      // full lock with the sensitivity slider at its lowest (about 19 degrees)
  TILT_FULL_HIGH: 0.10,     // full lock with the slider at its highest (about 6 degrees)
  TILT_SENS_DEFAULT: 0.66,  // where the slider starts, 0..1: full lock at about 10 degrees
  // Holding a side (or a key) starts at PRESS_START of full steering and climbs to full.
  // The slider sets how long the climb takes: PRESS_RAMP_LOW seconds at its lowest, none at its highest.
  PRESS_START: 0.5,
  PRESS_RAMP_LOW: 0.3,
  HINT_RACES: 3,            // show the steering hint during the countdown of a player's first races
  HINT_TOUCH: 'HOLD THE LEFT OR RIGHT SIDE TO STEER',
  HINT_FINGER: 'SLIDE ONE FINGER LEFT OR RIGHT TO STEER',
  HINT_BOTH: 'PRESS BOTH SIDES TO JUMP',
  HINT_DOUBLE: 'DOUBLE TAP TO JUMP',
  // One finger steering: slide this many pixels from where the finger landed for full
  // lock (at the lowest and highest sensitivity), with a small dead zone around the start.
  FINGER_FULL_LOW: 110,
  FINGER_FULL_HIGH: 45,
  FINGER_DEAD: 6,
  DOUBLE_TAP: 0.32,         // seconds between two taps that count as a double tap
  DOUBLE_TAP_PX: 90,        // and how far apart on screen they may land
  HINT_TILT: 'TILT STEER IS IN SETTINGS',
};

// The hop: a short jump off the deck on a cooldown. Its top (SPEED^2 / (2 * BIKE.GRAVITY),
// about 2.2 m) is above a laser wall (TRAIL.HEIGHT) and below a roadblock (OBSTACLES.HEIGHT),
// so walls can be hopped and roadblocks cannot.
export const HOP = {
  SPEED: 10.3,             // m/s straight off the deck
  COOLDOWN: 4,             // seconds before the next hop
  COYOTE: 0.15,            // seconds after riding off the lip that a hop still fires, adding to the jump
  BUFFER: 0.12,            // a press this early still fires once the hop is ready (player input only)
  BAR_PX: 88,              // height of the jump bar along the bottom of a phone screen
  BOT_USE: 0.45,           // how often the least skilled bot spots a hop; the best always does
};

// The finish line: past what base speed covers in the 60 seconds, but within reach of a
// bike that uses boosts and slipstream. At base speed a bike covers about 3,360 m (the
// average of BIKE.SPEED_START and SPEED_END, 56 m/s, for 60 s).
export const FINISH = {
  DISTANCE: 4005,          // meters from the start grid to the line. In 142 bot races 107 ended here, at 53 s on average; the rest ended with one rider left.
  BONUS: 2500,             // credits for the first rider across, on top of the normal payout
  LEADER_SHARE: 0.5,       // share of the bonus paid to the living rider in front when a race ends with nobody across
  // After the flag the living bikes ride on (the lap of honour). The track runs on
  // well past the line, and they roll to a stop before it ends.
  STOP_BEFORE: 150,        // meters short of the end of the track where they come to rest
  STOP_RATE: 0.35,         // speed they may still carry, per meter left to that point
};

// The film of the lap of honour: once the race is over the view cuts between these
// shots of the bike on screen, like race coverage. Looks only. Distances are meters
// and times are seconds of real time.
export const FILM = {
  RESULTS_AFTER: 4,        // the film plays this long before the results come up over it (SKIP or Space brings them at once)
  AIM: 0.9,                // how far above the deck the shots aim: the rider's chest
  ORDER: ['pass', 'side', 'heli', 'nose', 'tower', 'low'],
  // A still camera on the lip that pans with the bike as it comes past, like a trackside camera.
  PASS: { LEAD: 1.5, PAST: 0.9, MAX: 4, LIP: 1.3, HEIGHT: 1.5, ZOOM_DIST: 13, ZOOM_MAX: 5 },
  // Close up, riding alongside, sliding from ahead of the front wheel back to the rider.
  SIDE: { TIME: 3.2, AHEAD: [5, -1], OUT: 3.3, HEIGHT: 0.9, ZOOM: 1.1 },
  // From far off and high above the open side of the pipe, flying along with the bike.
  HELI: { TIME: 4.5, BACK: 22, UP: 32, OUT: 15, ZOOM: 2 },
  // On the deck ahead of the bike, looking back at it as it closes in.
  NOSE: { TIME: 3, AHEAD: [9.5, 5], OUT: 1.2, HEIGHT: 1.1, ZOOM: 1.6 },
  // A still camera far off on a tower above the track, on a long lens.
  TOWER: { LEAD: 2.2, PAST: 1.2, MAX: 5, UP: 40, OUT: 18, ZOOM_DIST: 16, ZOOM_MAX: 6 },
  // Just off the deck behind the back wheel.
  LOW: { TIME: 3, BACK: 4.5, OUT: 1.6, HEIGHT: 0.55, ZOOM: 1.2 },
  LOOK_RATE: 18,           // how fast a still camera pans after the bike, per second
  ZOOM_RATE: 5,            // how fast its lens follows, per second
  MIN_SPEED: 25,           // a still camera is set up for at least this speed, so it works on a bike that has stopped
};

// The four bets. The bet sets the ante and what the race lays along the track: the
// bigger the bet, the more there is to grab and the more of it hits back.
//   slots    deck pickup slots on the track at once, for a number of racers (like PICKUPS.countFor)
//   shield   chance a new pickup is a shield; the rest are boost pairs (also used for floating pickups)
//   shot     chance a new deck pickup is a shot, checked before the shield
//   opening  the set deck pickups every race opens with, in order up the track (like PICKUPS.OPENING)
//   first    seconds of riding from the grid to the first pickup (four at the lower bets: past where the walls switch on)
//   surges   race times, in seconds, at which every living rider gets a boost at once, as if from a pickup
//   volley   how many riders one shot pickup fires at: the nearest ones ahead, a bolt each
//   racers   how many riders line up (RACE.RACERS at 1,000)
//   bonus    the finish line bonus at this bet: 2.5 times the ante
// Lower bets are also slower and less hostile, by the nature of the race.
//   pace     share of the normal base speed (BIKE.SPEED_START to SPEED_END). Boosts, slipstream
//            and shots add and take the same m/s at every bet.
//   finish   meters from the start grid to the finish line (FINISH.DISTANCE at 1,000)
//   wallLife seconds a laser wall stays up (TRAIL.LIFE at 1,000)
//   blockGap how far apart roadblocks are, times OBSTACLES.GAP_MIN to GAP_MAX
//   doubles  share of roadblock spots with a second roadblock (OBSTACLES.DOUBLE_SHARE at 1,000)
//   moving   share of roadblocks that slide across the pipe (OBSTACLES.MOVE_SHARE at 1,000)
//   wits     how much sharper the bots ride than their own skill (0..1), as a share of the way
//            to a perfect rider: `all` of the time, and `chase` while the player is ahead of them.
//            Only their judgement changes: a bot gets no extra speed and the same rules.
// With 5 racers that is, on average across the slots: 10 bet 3 slots, 1.8 shields and 1.2 boost pairs;
// 100 bet 5 slots, 2.6 shields, 1.8 boost pairs and 0.6 shots; 1,000 bet 4 slots, 0.8 shields,
// 2.4 boost pairs and 0.8 shots.
// The 1,000 bet is the game as it was before there was a choice, with sharper bots.
// The 10,000 bet is mayhem mode: a sixth rider, 7 slots, a boost for everyone at GO and twice
// more on the way, shots that hit two riders, and more, faster and longer-lasting danger.
const FIRST_PICKUP = TRAIL.ARM_AFTER + PICKUPS.FIRST_AFTER_WALLS;
export const BETS = [
  {
    ante: 10, name: 'Shields', note: 'Slower and calmer. Shields and some boosts, no shots.',
    slots: (racers) => Math.max(2, Math.round((racers - 2) * 0.9)),
    shield: 0.6, shot: 0,
    opening: ['shield', 'shield', 'boost', 'boost'], first: FIRST_PICKUP, surges: [], volley: 1, racers: RACE.RACERS,
    bonus: 25,
    pace: 0.8, finish: 3040, wallLife: 3, blockGap: 1.6, doubles: 0.1, moving: 0,
    wits: { all: 0, chase: 0 },
  },
  {
    ante: 100, name: 'Arsenal', note: 'A bit faster. More shields and boosts, plus some shots.',
    slots: (racers) => Math.max(2, Math.round((racers - 2) * 1.5)),
    shield: 0.6, shot: 0.12,
    opening: ['shield', 'shield', 'boost', 'boost', 'shot'], first: FIRST_PICKUP, surges: [], volley: 1, racers: RACE.RACERS,
    bonus: 250,
    pace: 0.9, finish: 3540, wallLife: 4, blockGap: 1.25, doubles: 0.2, moving: 0.15,
    wits: { all: 0, chase: 0 },
  },
  {
    ante: 1000, name: 'Classic', note: 'Full speed, full danger. Mostly boosts, with shields and shots.',
    slots: PICKUPS.countFor,
    shield: PICKUPS.SHIELD_CHANCE, shot: PICKUPS.SHOT_CHANCE,
    opening: PICKUPS.OPENING, first: FIRST_PICKUP, surges: [], volley: 1, racers: RACE.RACERS,
    bonus: FINISH.BONUS,
    pace: 1, finish: FINISH.DISTANCE, wallLife: TRAIL.LIFE, blockGap: 1, doubles: OBSTACLES.DOUBLE_SHARE, moving: OBSTACLES.MOVE_SHARE,
    wits: { all: 0.05, chase: 0.2 },
  },
  {
    ante: 10000, name: 'Mayhem', note: 'Six riders. Boosts from GO, double shots, more roadblocks. Good luck.',
    slots: (racers) => Math.max(2, Math.round((racers - 2) * 1.75)),
    shield: 0.15, shot: 0.22,
    opening: ['boost', 'boost', 'shot', 'shield', 'boost', 'boost', 'shot'], first: 1, surges: [0, 20, 40], volley: 2, racers: 6,
    bonus: 25000,
    pace: 1.1, finish: 4700, wallLife: 6.5, blockGap: 0.75, doubles: 0.45, moving: 0.5,
    wits: { all: 0.25, chase: 0.45 },
  },
];
// The bet for an ante, or the standard 1,000 bet for anything else.
export const betFor = (ante) => BETS.find((b) => b.ante === ante) || BETS.find((b) => b.ante === ECONOMY.ANTE);

// Slipstream: riding beside a rival's laser wall gives speed, and the closer the more.
// The gain is zero at RANGE and rises smoothly to full just outside the wall's wreck
// distance (TRAIL.HALF_WIDTH). Touching the wall still wrecks.
const BOOST_SHARE = 0.75;
export const SLIP = {
  RANGE: 8,                // meters to the side of a wall where the gain starts (four lanes)
  BOOST_SHARE,             // full gain is this share of a tier 1 boost: the reward for riding right on the wall
  SPEED: BOOST_SHARE * PICKUPS.BOOST_TIERS[0].speed, // m/s added at full gain: 24 m/s
  // Above 1, the last meter is worth more than the first. At 1.4 the gain is about
  // +3.7 m/s at 6 m, +9.9 at 4 m, +17.4 at 2 m, +21.6 at 1 m and the full +24 at the wall.
  CURVE: 1.4,
  // Hold a slipstream and it pays out a boost: HOLD_TIME seconds without a break at
  // HOLD_GAIN or more (a wall within about 5 m) gives one, exactly like a boost pickup.
  // Keep holding and the next one chains a tier higher, as does any boost picked up
  // meanwhile. The charge and the chain persist: leave the slipstream and they wait,
  // paused, for HOLD_GRACE seconds, so coming back in time picks up where it left off.
  // Only a longer break empties the charge and ends the chain.
  HOLD_TIME: 2,
  HOLD_GAIN: 0.25,
  // The payout kicks hard: it starts a tier above a plain boost pickup.
  HOLD_TIER: 2,            // the tier a held slipstream's first boost starts at (2.0 s at +40 m/s)
  HOLD_GRACE: 3,           // seconds out of the slipstream that the charge and the chain are kept
  AIR_HOLD: 1.5,           // seconds in the air that the gain and the charge are held: a hop over a wall does not break them
  MIN_BEHIND: 3.6,         // meters behind a rival before their wall gives anything: a bike length and a half
  BUILD: 8,                // how fast the gain builds, per second: nearly all of it within half a second
  FADE: 0.9,               // how fast it fades after leaving the wall: slow, so the speed carries a rider past the rival whose wall it was
  BOT_MARGIN: 1.3,         // bots chase slipstream but stay at least this far from the wall
  BOT_WANT: 18,            // how much the best bot values full slipstream when choosing a line
  BOT_SEEK: 16,            // meters to the side that a bot notices a wall and starts to drift toward it
  BOT_PULL: 0.5,           // how strongly a wall it has noticed draws it in, as a share of full slipstream
};

// How power-ups look: on the track, when taken and while they are working. Looks
// only; nothing here changes how the game plays. Each kind's shape and colours are
// in POWERUP_LOOKS (src/render/powerups.js); the sizes and timings are here.
// The neon glow: how strongly bright things spill light past their own edges. The slider
// in settings scales it, 0 (no glow) to 1 (STRENGTH in full). The colors stay the same.
export const GLOW = {
  STRENGTH: 0.27,
  DEFAULT: 0.75,           // where the slider starts
};

// The look: light, materials and the last pass over the picture. docs/art-direction.md says
// how it is meant to be used; each circuit's own sun, fill and exposure are in the `light`
// row of THEMES (src/render/themes.js).
export const LOOK = {
  // Things that glow are drawn brighter than white (1), which is what makes them spill light.
  // Keep to 4 at most: past that their edges go jagged.
  NEON: {
    BIKE: 1.7,             // the lit lines, rims and lamps on a bike
    TRACK: 1.5,            // rails, beacons, gate rings, painted chevrons
    WALL: 1.25,            // laser walls
  },
  BLOOM: {
    THRESHOLD: 0.85,       // how bright the brightest channel must be before it glows
    KNEE: 0.5,             // and over how much more it comes up to full
    RADIUS: 0.08,          // 0 tight, 1 wide: a wide one lays a mist of color over the dark parts
    SCALE: 0.5,            // worked out at this share of the picture's size (it is a blur)
    SCALE_PHONE: 0.5,
  },
  // The last pass. `TONE` picks how light past white is folded back into the screen's range:
  // 'vivid' (ours) keeps colors as chosen; 'neutral', 'aces' and 'agx' look more like film.
  FINISH: {
    TONE: 'vivid',
    CONTRAST: 0.3,         // 0 none, 1 a lot
    SATURATION: 1.05,
    VIGNETTE: 0.22,        // how much the corners darken
  },
  // Reflections, from the circuit's own sky.
  ENV: {
    SUN_SIZE: 0.11,        // the sun put into the reflections: its radius, radians,
    SUN_GAIN: 3.5,         // and how much brighter than white it is
    SOFTBOX: 1.25,         // the two soft lights overhead that only reflections see
    HORIZON: 0.2,          // height of the band of light round the horizon, as a share of the way up
  },
  // Skies and roadside scenery (src/render/sky.js, roadside.js). What each circuit's sky
  // holds is its `sky` row in THEMES.
  SKY: {
    CUBE: 1024, CUBE_PHONE: 512,    // pixels across each of the six pictures round the sky
    SHEET: 1024, SHEET_PHONE: 768,  // and across the sheet of planets, moons and landmarks
    DRIFT_RATE: 0.03,      // how fast clouds sway, radians a second
    SHIMMER_RATE: 2,       // and how fast water, lava and street lamps glitter
    WHEEL_GLOW: 1.5,       // windows and running lights on stations and satellites
    WINDOWS: 1.1,          // lit windows in the towers beside the track
    PROPS_STEP: 15,        // meters ridden before working out again which scenery is in view,
    PROPS_TURN: 0.12,      // or radians the camera has turned
  },
  // Level of detail (src/render/detail.js): far things are drawn with fewer triangles once
  // what is left out is this small on the screen.
  DETAIL: {
    PIXELS: 1.3,           // pixels (a slow device goes further: QUALITY.STEPS)
    NEAR: 10,              // but never nearer the camera than this, meters: the bike you ride is always whole
    STICK: 0.12,           // how much further off a thing must get to lose detail than to get it back
    BIKE: [0.03, 0.07, 0.15], // bikes and riders: meters from point to point in each lighter version
    TRACK: 0.15,           // the road and the hull,
    FRAME: [0.1, 0.3],     // and the rails, ribs, gates and signs
    BLOCK: [0.15],          // roadblocks
    PROPS: 0.6,            // scenery beside the track
  },
  // The light that follows the camera, so a bike is never black, whichever way up it is.
  // Where it stands, as seen from the camera: right, up, back.
  FILL_AT: [3, 8, 6],
  // Surfaces a welded bike can wear (`surf` on a paint; see src/render/bike/kit.js).
  // rough: 0 mirror to 1 chalk. metal: 0 or 1. coat: clear lacquer on top, 0 to 1.
  // grain: how strongly the pattern shows, 0 to 1.
  SURFACES: {
    body: { rough: 0.42, metal: 0.35, coat: 1, grain: 0.3 },
    metal: { rough: 0.24, metal: 1, coat: 0, grain: 0.35 },
    soft: { rough: 0.82, metal: 0, coat: 0, grain: 0.45 },
    chrome: { rough: 0.06, metal: 1, coat: 0, grain: 0 },
    rubber: { rough: 0.72, metal: 0, coat: 0, grain: 0.15 },
    leather: { rough: 0.5, metal: 0, coat: 0.15, grain: 0.35 },
    visor: { rough: 0.05, metal: 0.6, coat: 1, grain: 0 },
    matte: { rough: 0.62, metal: 0.1, coat: 0, grain: 0.15 },
  },
  COAT_ROUGH: 0.08,        // how sharp reflections in the lacquer are
  // Light caught round the edge of a rider: this much of their own color, and of white.
  RIDER: { RIM: [0.35, 0.05] },
  // The riding surface and other large areas (`litMaterial`): cheap light, one reflection.
  DECK: {
    GLOSS: 0.95,           // 0 dry, 1 a sheet of water
    FACING: 0.14,         // share of the sky it mirrors looking straight down on it
    EDGE: 0.9,            // and looking along it
    RELIEF: 0.9,           // how much bumps, joints and facets in the road bend its reflection
    GLOW: 2.6,             // how bright lit seams and hot cracks in the road are
    BLUR: 0.28,            // how soft the sky is in it, 0 a mirror to 1
    MIRRORED: 0.7,         // how bright the lip rails are, mirrored in the road
    INSIDE: 0.12,          // how much light is left where the road mirrors the far wall, not the sky
    SPILL: 0.24,           // light the lip rails throw on the road next to them
    SPILL_GUIDE: 0.12,     // and the line down the middle
    WEAR: { DRIFT: 0.07, LINE: 0.16 }, // slow changes of tone, and how dark the riders' line is
  },
  SIGN: 1.5,               // how bright the boards over the track are
  // The garage turntable's light (`studioEnvironment` in src/render/lighting.js).
  STUDIO: {
    REFLECT: 1.1,          // how strongly the soft lights show in the bike
    KEY: 1.0,              // the lamp in front
    RIM: 0.8,              // the one behind, in the bike's color
    TURN: 0.4,             // how fast the bike turns, radians per second
    MIRROR: 0.4,           // how clearly the floor mirrors it, seen from standing height
    WALL: 7,               // the back wall, meters behind the bike
    PAD: 1.75,             // the ring of light set in the floor round it, meters
  },
  // How a machine moves on its springs (animateMachine in src/render/bike/machines.js).
  // Distances are meters at the axles, angles radians.
  RIDE: {
    SPRING: 17,            // how fast the springs answer, radians per second
    DAMPING: 0.38,         // 1 settles without a bounce
    TRAVEL: [-0.075, 0.055], // how far a wheel can hang and how far it can rise
    LANDING: 1.5,          // how hard a full landing drives the body down, meters per second
    DROOP: 0.05,           // wheels hang this far with no weight on them
    CORNER: 0.045,         // how far a hard corner presses the body down, per radian of lean
    SQUAT: 0.022,          // nose up under a boost,
    DIVE: 0.03,            // nose down when slowed by a shot,
    KICK: 0.5,             // and the jerk as a boost lights, radians per second
    STEER: 0.2,            // the front wheel at full steer
    STEER_RATE: 12,
    IDLE: 0.0035,          // engine shake on the grid
  },
  // A soft dark patch under each bike with its neon's light around it. One draw for all.
  GROUND: {
    WIDTH: 3.6, LENGTH: 5,
    SHADOW: 0.7,           // how dark the middle is
    GLOW: 0.28,            // how strong the pool of colored light is
    FADE_AT: 4,            // meters off the deck at which it is gone
  },
};

// How the riders move (src/render/bike/ride.js). Looks only. Angles are radians, lengths
// meters; 1 in a character's row is an ordinary amount.
export const RIDERS = {
  LEAN: 0.85,              // how far the body leans past the bike in a turn, as a share of the bike's lean
  LEAN_MAX: 0.42,
  HANG: 0.2,               // how far the hips slide to the inside, meters per radian of lean
  HANG_MAX: 0.07,
  LEVEL: 0.75,             // how much of the lean the head takes back out, to keep the eyes level
  LOOK: 0.55,              // and how far it turns to look into the bend, per radian of lean
  TUCK: { PITCH: 0.13, DROP: 0.03, NOD: 0.16 },    // down behind the screen on a boost
  RISE: { PITCH: 0.24, LIFT: 0.07, NOD: 0.12 },    // sat up and braced in the air
  LAND: { DROP: 0.1, PITCH: 0.2, NOD: 0.3 },       // soaking up a landing
  FLINCH: { ROLL: 0.3, PITCH: 0.18, HEAD: 0.45 },  // knocked, or hit by a shot
  GLANCE: { YAW: 0.95, NEAR: 0.3, FOR: 0.9, REST: 2.2 }, // a look across at a rival this near, how long, how long until the next
  BREATH: 0.022,           // chest rise, sitting still
  WIND: 0.012,             // the head's buffeting at full speed
  SPRING: { STIFF: 130, DAMP: 15 },   // how the body follows: stiff is quick, damp stops it bouncing
  REV: { EVERY: 1.5, TWIST: 0.5 },    // blips of the throttle on the grid
  CHEER: { WAIT: 0.4, RATE: 6.5 },    // after the flag: seconds until an arm goes up, and how fast it pumps
  // What trails in the wind. `rate` and `sweep` are how fast and how far it flutters.
  TRAIL: { RATE: 9, SWEEP: 0.16, SIDE: 0.5, DROOP: 0.55 },
  // Each character: `move` how much of all the above they show and `speed` how quickly they
  // answer; then their quirks. `sit` leans the trunk back for good, `sway` a slow roll from
  // side to side, `twitch` sudden darts of the head, `drift` floating about, `tuck` which way
  // is down for them, `cheer` how high the arm goes, `pump` how hard it shakes and `bow` a nod.
  WHO: {
    spectre: { move: 1, speed: 1.2, sway: 0, twitch: 0, drift: 0.1, tuck: 0.7, cheer: 0.9, pump: 0.5, bow: 0 },
    viper: { move: 1.1, speed: 0.85, sway: 1, twitch: 0, drift: 0, tuck: 0.3, cheer: 0, pump: 0, bow: 0, rear: 0.34 },
    hornet: { move: 1.05, speed: 1.7, sway: 0, twitch: 1, drift: 0, tuck: 0.8, cheer: 1, pump: 1.4, bow: 0 },
    mantis: { move: 0.95, speed: 1.1, sway: 0.35, twitch: 0.55, drift: 0, tuck: 0.9, cheer: 0.8, pump: 0.25, bow: 0 },
    juggernaut: { move: 0.38, speed: 0.6, sway: 0, twitch: 0, drift: 0, tuck: 1, cheer: 0.85, pump: 0.6, bow: 0 },
    ronin: { move: 0.65, speed: 1.35, sway: 0, twitch: 0, drift: 0, tuck: 0.9, cheer: 0, pump: 0, bow: 0.42 },
    phantom: { move: 0.75, speed: 0.55, sway: 0.25, twitch: 0, drift: 1, tuck: -0.7, cheer: 0.7, pump: 0.12, bow: 0 },
    seraph: { move: 0.7, speed: 0.8, sway: 0, twitch: 0, drift: 0.2, tuck: 0.9, cheer: 1, pump: 0.2, bow: 0, sit: 0.05 },
  },
};

// Frame rate comes before looks. When the frames are slow these are given up one at a time,
// cheapest to lose first, then the picture is drawn smaller (`keepPace` in main.js).
export const QUALITY = {
  SLOW: 1 / 52,            // seconds a frame, on average, that counts as too slow
  HELPED: 0.93,            // a step must bring the average down to this share to be kept
  FRAMES: 60,              // frames averaged before each decision
  RATIO_STEP: 0.25,        // how much the pixel ratio drops at a time, once the rest is gone
  // What each step leaves:
  //   lose     how many pixels of far things may be missing (LOOK.DETAIL.PIXELS at full)
  //   smooth   samples per pixel along edges; a phone never has more than 2
  //   smoke    the share of the puffs of smoke that is drawn
  //   reflect  the sky mirrored in the deck, the rails and the towers
  //   relief   the bumps in the deck and what glows in its seams
  STEPS: [
    { lose: 1.3, smooth: 4, smoke: 1, reflect: true, relief: true },
    { lose: 2.6, smooth: 2, smoke: 0.5, reflect: true, relief: true },
    { lose: 2.6, smooth: 2, smoke: 0.5, reflect: false, relief: true },
    { lose: 4, smooth: 2, smoke: 0.5, reflect: false, relief: false },
  ],
  START: 0,                // the step a computer starts at
  START_PHONE: 1,          // and a phone
};

export const FX = {
  // The one pool that all smoke, fire, sparks and flying bits come out of (src/render/particles.js).
  SOFT: {
    POOL: 1500,            // alive at once, all effects together; the oldest go first
  },
  // The laser walls' look (src/render/wallfx.js). Their height and life are in TRAIL.
  WALL: {
    GAIN: 1,               // brightness of the whole wall, on top of LOOK.NEON.WALL
    SOLID: 0.42,           // how much of what is behind it the sheet hides, so it reads against a bright sky too
    EDGE: 0.028,           // the white-hot top edge: its thickness, as a share of the wall's height and in meters seen from above
    EDGE_ON: [7, 11],      // nearer the camera than this, a wall seen edge on fades out
    // The wall styles' numbers, for the wall itself (wallfx.js) and what goes with it (looks.js):
    // waves a meter along the wall, how fast they run (radians or cycles a second), how white.
    STYLES: { PULSE: { WAVE: 0.42, RATE: 11, WHITE: 0.45 }, PRISM: { WAVE: 0.011, RATE: 0.22 }, EMBER: '#ff4d06' },
    SPILL: 0.95,           // meters of deck to each side that the wall lights up
    SPILL_GAIN: 0.42,      // and how brightly, right beside it
  },
  // Thruster jets: exhausts and hops (src/render/jet.js).
  JET: {
    RADIUS: 0.15,          // of the nozzle, meters
    LENGTH: 2.1,           // of a boost's flame
    BOOST_WIDE: 1.35,      // and how much wider than a slipstream's
    BOOST_FLICKER: 0.16,   // how much a boost's flame flutters in length
    GAIN: 1.15,
    HOP_WIDE: 1.5,         // a hop's thruster against an exhaust
  },
  // Wreck blasts (src/render/blast.js). What each style is made of is WRECK_STYLES in looks.js.
  BLAST: {
    LIFT: 0.8,             // meters off the deck that the middle of it is
    FIRE_LIFE: [0.35, 0.7],
    SMOKE_LIFE: [1.1, 2.2],
    SMOKE_SOLID: 0.7,      // how much of the view a fresh puff of smoke hides
    SPARK_LIFE: [0.5, 1.3],
    SPARK_TAIL: 0.035,     // seconds of flight that a spark's streak covers
    DEBRIS_LIFE: [1, 1.9],
    FALL: 20,              // gravity on sparks and debris, meters per second squared
  },
  // A wrecked machine, scorched and trailing smoke (src/render/wreckage.js).
  SCORCH: {
    SOOT: 0.8,             // how black the worst of it is burnt, 0 to 1
    LIGHTS: 0.3,           // what is left of its neon
    SMOKE: 45,             // puffs a second while it moves
    SMOKE_FOR: 4.5,        // seconds until it has burnt out
    FIRE_FOR: 1.6,         // seconds that flames still come off it
    SPARKS: 26,            // sparks a second while it scrapes along the deck
  },
  // How the race feels through the chase camera (src/render/camera.js). Small on purpose: the
  // road ahead must hold still. Angles are radians.
  FEEL: {
    BOOST: 0.006,          // shake as a boost lights
    BOOST_ZOOM: 0.03,      // and the lens gives way by this share for a moment
    BLAST: 0.014,          // shake from a blast right beside the camera
    BLAST_REACH: 45,       // meters away at which a blast is no longer felt
    BUMP: 0.02,            // shake per meter of jolt asked for by `shake` (BUMP.SHAKE)
    MAX: 0.014,            // never more than this, whatever happens at once
    FADE: 5.5,             // how fast a shake dies, per second
    RATE: 9,               // shakes per second
    DIP: 0.2,              // meters the camera sinks on a hard landing
    DIP_RATE: 11,          // how quickly it comes back up,
    DIP_DAMP: 0.62,        // and how little it bounces (1: not at all)
    ROLL: 0.012,           // radians it leans into a move across the pipe, per radian a second,
    ROLL_MAX: 0.022,       // up to this
    ROLL_RATE: 5,
  },
  // Sparks thrown behind a bike by a wall style that asks for them (Ember).
  SPARKS: {
    POOL: 700,             // sparks alive at once, all bikes together
    RATE: 150,             // sparks a second from each bike
    HEIGHT: 1.5,           // they start anywhere up to this high on the wall
    SPREAD: 1.6,           // and up to this far back along it, meters
    RISE: [1.5, 6],        // meters per second they climb
    SIDE: 5,               // meters per second they scatter sideways, edge to edge
    DRAG: 2.2,             // how fast they slow
    LIFE: [0.35, 0.9],     // seconds
    SIZE: 0.032,           // half the width of the streak, meters
    TAIL: 0.05,            // seconds of flight the streak covers
    FALL: 9,               // meters per second squared back to the deck, where they bounce
    GLOW: 1.9,             // brightness when new; past 1 they glow
    // Sparks off a fire (a burning wall's): small embers of mixed sizes, each a thin streak
    // along its path. They rise on the heat instead of falling, shrink and burn out.
    FIRE: {
      SIZE: [0.012, 0.034], // half the width of the streak, meters; most are near the small end
      TAIL: 0.035,         // seconds of flight the streak covers
      GLOW: 2.6,           // small, so each one burns brighter
      LIFT: 5,             // meters per second gained each second, off the deck
      LIFE: [0.3, 1.0],    // seconds
      END: 0.3,            // its size as it goes out, against its size when new
      WHITE: 0.6,          // the most that a new ember is CORE and not HOT
    },
    CORE: '#ffe9a8',       // a new ember, for an instant; then HOT, then COOL
    HOT: '#ffb43a',
    COOL: '#ff2a00',
    BEHIND: 1.3,           // meters behind the bike's middle where they start
  },
  // Old TV static on a wall whose style asks for it (Pulse). It is part of the wall's own
  // shader (src/render/wallfx.js), and never moves the wall's shape.
  STATIC: {
    RATE: 22,              // times a second the snow is reshuffled
    GRAIN: 0.16,           // meters along the wall each dash of snow covers
    ROWS: 34,              // rows of picture from the wall's foot to its top
    WAVE: 13,              // meters from one wave of static to the next
    WAVE_SPEED: 16,        // meters per second the waves run back down the wall
    CALM: 0.22,            // how bad the picture is between waves, against 1 inside one
    SNOW: 0.34,            // share of the dashes that light up at its worst
    HOLES: 0.3,            // and that drop out
    LIFT: [5, 0.9],        // how far a lit dash outshines the wall round it: at the foot, at the top
    TEAR: 0.4,             // share of the rows that slip sideways at its worst
    TEAR_RATE: 9,          // times a second they slip somewhere else
    ROLL: 0.7,             // bars a second that roll up the wall
  },
  // The garage and shop turntable.
  PREVIEW: {
    CAMERA: 6.2,           // how far back the camera sits
    AIM: 0.8,              // and the height it looks at, meters
    WALL_FROM: 1.0,        // meters behind the bike's middle where its wall starts
    WALL_LENGTH: 3.2,      // meters of wall drawn behind the bike
    WALL_SCALE: 0.8,       // the wall's height against a real one, so it fits the picture
    WALL_METERS: 22,       // meters of real wall pattern squeezed into that length
    WALL_SPEED: 10,        // how fast the pattern streams back, meters per second
    SPARK_DRIFT: 3.2,      // meters per second sparks stream back on the turntable
    SPARK_SCALE: 0.5,      // and their size against the real thing
    POSE_ANGLE: -2.1,      // in the shop the bike stands at this angle: side on, nose toward you
    POSE_SWAY: 0.22,       // and sways this far each way, radians
    POSE_SHIFT: 0.25,      // and stands this far right of centre, so the wall behind it fits
    BLAST_SCALE: 0.2,      // a wreck effect's size on the pad against the real thing
    BLAST_GONE: 1.8,       // seconds the bike stays gone after a wreck effect plays
  },
  PICKUP: {
    SIZE: 1.08,            // scale of the model; the unit models are about 2.2 m tall
    ORB: 1.42,             // radius of the glass round it, before SIZE
    HOVER: 2.15,           // meters above the deck
    HOVER_LIP: 1.3,        // a floating one hangs this far in from the wall's own line
    BOB: 0.16,             // meters it floats up and down
    BOB_SPEED: 2.4,
    ROCK: 0.42,            // it faces the rider, rocking this far each way, radians,
    ROCK_SPEED: 1.9,
    TWIRL_EVERY: 2.6,      // and spins half way round this often, seconds
    TWIRL_TIME: 0.55,      // taking this long
    HOLDER_SPIN: 0.9,      // the claws under it turn by themselves, radians per second
    PULSE: 0.05,           // how much the model swells with each pulse
    PULSE_SPEED: 5.5,
    GLOW_PULSE: 0.22,      // how much the beam and deck glow breathe
    ARRIVE: 0.6,           // seconds a new one takes to pop into place
    ARRIVE_GLOW: 2.5,      // and how much brighter its light is as it does
    BEAM_HEIGHT: 17,       // meters; well above a bike
    BEAM_WIDTH: 0.8,
    BEAM_GLOW: 0.5,
    DECK_GLOW: 3.8,        // radius of the pool of light on the deck
    DECK_GLOW_STRENGTH: 0.5,
    DECK_RING: 1.9,        // radius of the bright ring drawn on the deck under it
    FAR_FROM: 45,          // beyond this many meters a pickup is drawn larger, so its shape still reads
    FAR_MAX: 2.8,          // at most this many times larger
    FAR_GLOW: 0.35,        // how much of that growth the beam and deck glow share
    FAR_RISE: 1.1,         // meters it is lifted for each time larger, to keep it clear of the deck
    FINE_WITHIN: 48,       // nearer than this it is drawn in full detail
    GLASS_GONE: [26, 60],  // its glass fades between these distances, leaving the bare shape
    BEHIND: 12,            // one this far behind the camera is not drawn
  },
  BURST: {
    TIME: 0.42,            // seconds the pickup flash and ring last
    FLASH_SIZE: 5,
    FLASH_STRENGTH: 0.45,
    RING_SIZE: 4,
    GLASS_TIME: 0.36,      // seconds the pickup's glass takes to fly apart
    SHARDS: 44,            // most shards one bike can throw at once
    SHARD_SIZE: 0.14,
    SHARD_TIME: 0.6,
    SHARD_SPIN: 14,        // radians per second they tumble, at most
  },
  BOOST: {
    FADE: 0.18,            // seconds the flame takes to light and die
    REACH: 3.8,            // how far behind the bike its light goes: short of the chase camera
    POOL: 0.7,             // light the flame throws on the deck
    RING_START: 0.24,      // shock rings leave the tail this wide (radius, meters)
    RING_END: 0.62,         // and grow to this
    RING_GLOW: 0.6,
    RING_RATE: 2.1,        // how many times a second each one runs
    FLICKER: 0.3,
    STREAKS: 14,
    STREAK_LENGTH: 24,
    STREAK_WIDTH: 0.04,
    STREAK_GLOW: 1.2,
    STREAK_SPEED: 2.4,     // how many times a second a streak rushes past
    CAM_BACK: 1.5,         // the chase camera drops back this far while boosting
    CAM_UP: 0.3,
    CAM_RATE: 4,
    TIER_LENGTH: 0.2,      // each tier past the first makes the jets this much longer
    TIER_WIDTH: 0.22,      // and this much wider
    TIER_FOV: 3,           // and widens the view by this many degrees more
  },
  // The forward shot: the bolt, where it lands, and the cage on a slowed rider.
  SHOT: {
    HEIGHT: 1.0,           // meters above the deck it flies
    SPIN: 9,               // radians per second it turns about its nose
    GLARE: 2.6,            // size of the light round it
    FLAME: 5,              // meters of flame behind it
    WAKE: 0.24,            // half the width of the ribbon it leaves
    WAKE_POINTS: 14,       // the ribbon is this many frames long
    CAGE: 1.75,            // radius of the hoops on a slowed rider
    CUFF_SPIN: 2.6,        // radians per second they turn
  },
  // Pickups that hang above a lip: the light that leads up to them.
  FLOAT: {
    BEAM_GLOW: 0.6,
    BEAM_OVER: 13,         // the beam goes on this far above the pickup
    RUNWAY: 4,             // the climbing arrows start this many meters down the wall
    CLIMBERS: 4,
    CLIMB: 0.55,           // how many times a second an arrow makes the climb
  },
  // The slipstream arcs: energy jumping between a bike and the wall it is riding. They
  // start as one faint arc the moment the bike is in range, and thicken as the gain builds.
  SLIP_ARC: {
    FAR: 0.22,             // how much of the arc's strength comes from simply being in range; the rest follows the gain
    SECOND: 0.3,           // a second arc joins once the gain passes this
    THIRD: 0.65,           // and a third past this
    FULL: 0.6,             // past this gain the slipstream is "locked in": the arcs burn white-hot
    PULSE: 0.5,            // seconds a flash on the bike lasts, on entering range and on locking in
    PULSE_IN: [0.3, 2],    // that flash's extra brightness and size on entering range
    PULSE_FULL: [0.5, 3.2], // and on locking in
    WIDTH: 0.13,           // half the width of an arc with its glow, meters
    HOLD: [0.03, 0.07],    // seconds an arc keeps its shape before it jumps to another
    WANDER: 0.24,          // how far it strays from straight, as a share of its length
    GLOW: 0.3,             // brightness of the glow on the bike
    AIR: 0.2,              // brightness of the air streaking past the camera at full gain
  },
  // The slipstream jet: the bike's own exhausts light as the gain builds, short and thin
  // at the edge of range and growing past a boost's flame right on the wall.
  SLIP_JET: {
    FROM: 0.04,            // the jet lights once the gain passes this
    LENGTH: [0.3, 1.3],    // its length at no gain and at full gain, where a boost's flame is about 1
    WIDTH: [0.5, 1.1],     // and its width
    FLICKER: 0.25,         // how much it flutters
    RATE: 8,               // how fast it grows and shrinks, per second
  },
  // Stacked power-ups change color. One layer wears the pickup's own color (green
  // boost, gold shield); the second and third layers wear these, the same for both.
  TIERS: [
    null,
    { color: '#9b6bff', hot: '#ece2ff' },
    { color: '#ff4df0', hot: '#ffe2fb' },
  ],
  SHIELD: {
    RADIUS: 1.85,
    STRETCH: 1.2,          // longer front to back, to fit a bike
    HEIGHT: 0.85,          // the bubble's center above the deck
    POP: 0.3,              // seconds to swell into place
    GLOW: 1.15,
    SHATTER_TIME: 0.55,    // seconds its tiles take to fly apart when it saves the rider
    SHATTER_SPEED: 12,     // how fast the splinters fly
    SHATTER_SHARDS: 1.3,   // how much larger they are than a pickup's
    SHATTER_FLASH: 1.25,   // and how much larger the flash and ring
    GRACE_FLICKER: 28,     // flicker rate while the rider is still protected after a save
    LAYER_SIZE: 0.07,      // each layer past the first swells the bubble this much
    LAYER_PULSE: 0.35,     // seconds the bubble flashes when a layer is added or lost
  },
};

// The shop: looks only. Nothing here changes how a bike rides. Each item is one line:
// `kind` is trail, finish or wreck; `look` picks the style in src/render/looks.js.
// The free "standard" item of each kind is what everyone starts with.
export const SHOP = [
  { id: 'trail-standard', kind: 'trail', name: 'Standard wall', look: 'standard', price: 0, blurb: 'A clean wall in your color' },
  { id: 'trail-pulse', kind: 'trail', name: 'Pulse', look: 'pulse', price: 2000, blurb: 'Waves of old TV static tear down the wall' },
  { id: 'trail-ember', kind: 'trail', name: 'Ember', look: 'ember', price: 3000, blurb: 'A burning wall, white-hot on top' },
  { id: 'trail-prism', kind: 'trail', name: 'Prism', look: 'prism', price: 4500, blurb: 'Every color, shifting as you ride' },
  { id: 'finish-standard', kind: 'finish', name: 'Factory', look: 'standard', price: 0, blurb: 'As it left the works' },
  { id: 'finish-midnight', kind: 'finish', name: 'Midnight', look: 'midnight', price: 2500, blurb: 'Blacked out, lights only' },
  { id: 'finish-chrome', kind: 'finish', name: 'Chrome', look: 'chrome', price: 3500, blurb: 'Polished bright metal' },
  { id: 'finish-gold', kind: 'finish', name: 'Gold', look: 'gold', price: 6000, blurb: 'For riders who keep winning' },
  { id: 'wreck-standard', kind: 'wreck', name: 'Standard blast', look: 'standard', price: 0, blurb: 'Sparks and a shockwave' },
  { id: 'wreck-supernova', kind: 'wreck', name: 'Supernova', look: 'supernova', price: 2500, blurb: 'Twice the blast, twin shockwaves' },
  { id: 'wreck-glitch', kind: 'wreck', name: 'Glitch', look: 'glitch', price: 3500, blurb: 'You break up into blocks' },
  { id: 'wreck-fireworks', kind: 'wreck', name: 'Fireworks', look: 'fireworks', price: 5000, blurb: 'Go out with a show' },
];
export const SHOP_KINDS = [
  { kind: 'trail', title: 'Laser wall' },
  { kind: 'finish', title: 'Paint finish' },
  { kind: 'wreck', title: 'Wreck effect' },
];

// Wrecks: how the bike and its rider are thrown (src/render/tumble.js and
// src/render/wreckage.js) and the short film of your own wreck. Looks only.
export const WRECKS = {
  GRAVITY: 24,          // meters per second squared toward the deck
  SLOPE: 0.6,           // share of gravity that pulls a piece down the wall toward the bottom
  SLOPE_AIR: 0.1,       // the same while the piece is in the air
  BOUNCE: 0.42,         // share of its speed a piece keeps when it bounces
  BOUNCE_MIN: 1.6,      // slower than this into the deck and it stays down
  SCRUB: 0.22,          // share of its travelling speed each bounce takes off
  KICK: 0.9,            // how much a bounce knocks the spin about
  FRICTION: 7,          // meters per second lost each second while sliding
  DRAG: 0.5,            // and this share more, each second
  SPIN_DAMP: 5,         // how fast the spin dies on the deck
  SETTLE: 5,            // how fast a sliding piece rolls onto its side
  OFF_UP: 7,            // a piece going over the lip rises at least this fast, meters per second
  OFF_CLEAR: 1.5,       // and comes down at least this far outside the wall
  FALL_GONE: 7,         // seconds a piece that went over the lip falls, touching nothing, before it is put away

  KEEP: 0.55,           // share of the bike's speed its pieces keep
  BIKE_UP: [5, 9],      // meters per second the bike is thrown off the deck
  RIDER_UP: [9, 14],    // the rider goes higher
  BIKE_AHEAD: [1.0, 1.12], // times that forward speed for the machine: heavy, it ploughs on
  RIDER_AHEAD: [0.82, 0.94], // and for the rider, who the air then holds back further still
  // Coming apart. Gravity pulls rider and machine alike; what separates them is the
  // shove between them as the rider comes off, and the air, which slows a light,
  // spread-out rider far more than a heavy machine.
  PART: [6, 10],        // meters per second rider and machine push apart at
  PART_TILT: [0.5, 1.2], // radians from straight up that the push leans, to either side
  RIDER_SHARE: 0.73,    // share of that speed the rider gets (a 220 kg machine and an 80 kg rider)
  RIDER_AIR: 0.008,     // air drag per meter: the rider tops out near 55 m/s falling, as a skydiver does
  BIKE_AIR: 0.003,      // the machine near 90 m/s
  RIDER_OVER: [1.1, 1.4], // going over a lip the rider is flung higher and wider than the throw alone gives: this many times
  BIKE_OVER: [0.75, 1], // and the machine this many
  SIDE: 6,              // sideways throw, up to this many meters per second each way
  OUT: 12,              // more, toward the nearer lip, the further up the wall the wreck was (this much at the lip)
  EDGE: 3,              // a wreck within this many meters of a lip always throws its pieces over it
  CARRY: 0.6,           // share of the bike's own sideways speed its pieces keep
  TUMBLE: [5, 10],      // end-over-end spin, radians per second
  TWIST: 4,             // spin about the other two directions, up to this each way
  // The thrown rider: a jointed body of ten weighted parts (src/render/ragdoll.js).
  RAGDOLL: {
    STEP: 1 / 480,      // seconds per step of the body's physics
    MASS: { torso: 38, head: 6, arm: 3, fore: 2.5, thigh: 8.5, shin: 5 }, // kilograms, each
    // Air drag per meter. Light limbs catch the air more than the trunk, so they stream
    // out behind a fast fall. Weighed together they come to about RIDER_AIR.
    AIR: { torso: 0.006, head: 0.006, arm: 0.012, fore: 0.016, thigh: 0.008, shin: 0.012 },
    HEAD: 0.17,         // meters from the middle of the helmet to the deck when it lies on it
    CHEST: 0.24,        // hands, elbows, knees and feet stay this far from the spine
    LEGS: 0.17,         // and the two knees, and the two feet, this far apart
    BLAST: 5,           // the blast sets each limb spinning, up to this many radians per second
    EASE_IN: 0.4,       // seconds to ease out of the saddle pose where a joint was past its stop
    BOUNCE: 0.28,       // share of its speed a part comes back off the deck with
    BOUNCE_MIN: 2,      // slower than this, meters per second, and it just lands
    GRIP: 0.42,         // friction against the deck
    // A rival's laser wall is solid to a thrown rider, and to the machine: they bounce off
    // it or slide along it.
    WALL: {
      BOUNCE: 0.45,     // share of its speed a part comes back off the wall with
      GRIP: 0.12,       // friction along it
      THICK: 0.06,      // meters a part is kept clear of the wall's middle
      EASE: 5,          // a limb already through it (a wreck on the wall itself) is drawn back out this fast, meters per second
    },
    DAMP: 1.5,          // how fast a joint's swinging dies in the air
    DAMP_DOWN: 9,       // and while the body is on the deck
    STILL: 0.25,        // slower than this, meters per second, for a moment and it lies still
    SETTLE: 5,          // how fast the last slow movement drains away
    // Awake and falling they windmill their arms and kick. Every knock weakens that until
    // they are limp.
    STUN: 0.08,         // seconds after the blast before they react
    KNOCK_MIN: 3,       // a knock softer than this, meters per second, does not count
    KNOCK: 5,           // this much harder than that leaves them about a third of their strength
    FLAIL: {
      ARM_RATE: 9.5,    // radians per second the arms go round at
      ARM_OUT: 1.35,    // radians out from the side,
      ARM_UP: 1.3,      // and forward, that they go round about
      LEG_RATE: 8,      // how fast the legs kick
      DRIFT: 2.3,       // a slower drift on top, so it never repeats
    },
    // `muscle`: how strongly a flailing rider drives the joint. A hinge bends between two
    // stops (`bend`, radians). The others swing up to `swing` from the direction `about`
    // (out to the side, up, back; straight on if there is none) and turn up to `twist`.
    JOINTS: {
      neck: { muscle: 40, swing: 0.75, twist: 0.9 },
      shoulder: { muscle: 70, about: [0.8, -0.3, -0.6], swing: 1.55, twist: 1.3 },
      elbow: { muscle: 35, bend: [0.05, 2.4] },
      hip: { muscle: 150, about: [0.25, -0.75, -0.6], swing: 1.05, twist: 0.6 },
      knee: { muscle: 90, bend: [-2.3, -0.05] },
    },
  },
  // A thrown rider or machine hit by a living bike is sent flying again. The bike that
  // hits it feels nothing.
  RUN_OVER: {
    KEEP: [0.6, 0.8],   // share of the bike's speed the rider is knocked up the track at
    UP: [9, 14],        // meters per second they are thrown off the deck
    SIDE: 5,            // sideways, away from the middle of the bike, up to this fast
    SPIN: 9,            // spin picked up, radians per second, up to this each way
    HEIGHT: 1.2,        // how tall a bike is to a body in its way, meters
    WIDTH: 0.7,         // half its width: wider than the bike itself, so a near miss still counts
    MACHINE: 0.7,       // a heavy machine is thrown at this share of what a rider is
    GRACE: 0.35,        // seconds after the wreck before a bike can hit them
    AGAIN: 0.6,         // seconds before the same bike can hit them again
  },
  // The track as a piece that has left the deck meets it (src/render/hull.js): any stretch
  // of it, inside or out.
  HULL: {
    BOUNCE: 0.32,       // share of its speed a piece comes back off the track with
    GRIP: 0.3,          // friction along it
    SKIN: 0.1,          // how thick the plating outside the pipe is, meters
    LIP: 0.35,          // half the thickness of the barrier along a lip
    EASE: 5,            // a piece already partly through is eased out this fast, meters per second
    LAND: 2.5,          // closer than this to a deck, and in its pipe, a piece is back on the track
  },
  LINGER: 7,            // seconds the wreckage lies there before it fades
  BUMP_MIN: 4,          // a bounce harder than this throws sparks

  // Your own wreck, in seconds of real time.
  CINE: {
    SLOW: 0.28,         // how fast the race runs during the slow motion
    SLOW_END: 2.1,      // slow motion until here...
    SLOW_EASE: 0.7,     // ...then back to full speed over this long
    ORBIT_AT: 1.3,      // shot 1 (low, ahead of the crash) runs until here
    PULL_AT: 2.6,       // shot 2 (orbit) until here, then shot 3 pulls back and up
    END: 6.9,           // then on to spectating
    LOW_AHEAD: 16,      // shot 1 sits this far up the track
    LOW_HEIGHT: 1.0,
    LOW_SIDE: 4.5,      // meters to one side of the line the bike was on
    ZOOM: 1.5,          // the film is shot on a longer lens than the race
    ZOOM_DIST: 16,      // meters; further away than this the lens zooms in to keep the rider the same size
    ZOOM_MAX: 6,        // the longest the lens gets
    ZOOM_RATE: 5,       // how fast the lens follows, per second
    OFF_BACK: 7,        // a rider who goes over the lip is filmed from this far behind them,
    OFF_UP: 2.5,        // this far above
    OFF_OUT: 4.5,       // and this far out past the side of the pipe
    OFF_HOLD: 1.4,      // the camera flies along with them for this long,
    OFF_EASE: 1.0,      // then takes this long to stop and let them fall away
    ORBIT_RADIUS: 6,
    ORBIT_HEIGHT: 2.2,
    ORBIT_TURN: 1.1,    // radians per second
    PULL_BACK: 11,
    PULL_SIDE: 3.5,     // meters to one side of the wreckage
    PULL_HEIGHT: [2.5, 7],
    SHAKE: 0.35,        // meters the view jolts on a hard bounce
    // The director (src/render/camera.js) checks every shot against the track and cuts
    // to another camera when this one cannot see the rider.
    LOST: 0.3,          // seconds the rider may be out of sight before the film cuts to a camera that sees them
    AHEAD: [0.4, 0.9],  // a camera is also judged on whether it will still see the rider this many seconds on
    ROOM: 0.45,         // meters of clear air a camera needs around it, or the deck fills the picture
    NEAR: 2,            // a camera stands at least this far from the rider
    RIDGE: 2.5,         // in a split a camera stands on the rider's own deck, this far back from the ridge
    AIM: 0.6,           // meters off the deck that a rider is taken to be, in guessing where they will be
    CRANE_UP: 4,        // the fallback camera, on a crane: this far above the lips of the pipe
    CRANE_BACK: 16,     // and this far down the track from the rider (or up it)
    OFF_FAR: 130,       // a rider who has fallen this far from the camera gets a new one beside them
  },
  WATCH: 1.8,           // seconds the camera stays on a rival's wreck while spectating
  WATCH_DIST: 22,       // meters; a rival thrown further than this is zoomed in on
  WATCH_ZOOM: 4,        // up to this much
};

// Open Street: a free ride through a city built from a seed, with rivals to wreck for coins.
// The city is flat. Distances are meters, x east and z south; a heading of 0 faces +x.
export const STREET = {
  ANTE: 100,               // what it costs to join
  BOUNTY: 30,              // paid for every rival that wrecks on your laser wall
  CITY: {
    SIZE: 1250,            // about this far across, perimeter road to perimeter road
    BLOCK: [74, 128],      // a block's size, building face to building face
    // How wide a road is between the buildings on each side.
    WIDTH: { alley: 13, street: 20, avenue: 36 },
    AVENUE_EVERY: [2, 4],  // a thoroughfare every this many roads
    ALLEY_SHARE: 0.24,     // of the roads that are not thoroughfares
    MERGED: 0.07,          // share of plain streets built over, joining two blocks
    CLOSED: 0.1,           // share closed off at both ends by barriers
    ROADBLOCKS: 0.2,       // share of open streets with a roadblock part-way along
    BLOCK_COVER: [0.3, 0.45], // how much of the road's width a roadblock takes
    LOT: [40, 66],         // a block is cut into buildings until they are smaller than this
    GAP: 0.02,             // share of lots left open as a small court
    RIM: 44,               // how deep the wall of buildings round the outside is
    CIRCLE: { RADIUS: 76, MONUMENT: 12 }, // the round centre, and the monument in the middle of it
    DIAGONAL: { CHANCE: 0.75, SECOND: 0.4, WIDTH: 30 },
    PLAZAS: [2, 3],        // square plazas, each a whole block
    PARKING: [3, 5],       // parking lots, each a whole block
    FOUNTAIN: 7,           // radius of a plaza's fountain
    TALL: [14, 150],       // the shortest building, and the tallest at the very centre
    CELL: 2,               // meters to a square of the map that says where the buildings are
    BUCKET: 48,            // meters to a square of the index of solid things
  },
  // Riding. The bike drives itself forward; the rider only steers and hops.
  RIDE: {
    SPEED: 42,             // m/s on a straight
    RESPONSE: 2.2,         // how fast speed moves toward its target
    TURN: 1.8,             // radians a second at full lock: a circle about 20 m in radius at cornering speed
    STEER_RATE: 4.5,       // how fast the bars turn in when a side is held, per second: a tap is a nudge
    STEER_BACK: 10,        // and how fast they come back to straight when it is let go
    CORNER: 0.14,          // share of speed given up at full lock
    RADIUS: 0.85,          // the bike as a circle, for hitting buildings
    NOSE: 0.9,             // meters ahead of the bike's middle that circle sits
    SCRAPE: 0.55,          // share of speed lost sliding along a wall, times how squarely it was hit
    HEAD_ON: 0.8,          // hit squarer than this (1 is dead on) and the bike bounces back
    BOUNCE_KEEP: 0.35,     // share of speed kept by a bounce
    DAZE: 0.7,             // seconds a bounce leaves the bike unsteady, with weaker steering
    CLEARS: 0.25,          // a hop clears anything this much lower than the bike is high
  },
  // How much of the city shows mirrored in the wet ground, from 0 (none) to 1 (a mirror):
  // first where the ground is dry, then where water stands on it.
  WET: { ROAD: [0.02, 0.12], PAVING: [0.04, 0.11] },
  // Boosts and shields, lying where the city's seed put them (city.pickups).
  PICKUPS: {
    RADIUS: 2.6,           // meters from one that takes it
    BACK_AFTER: 14,        // seconds before a taken one is back
    // Taking a boost while one is burning moves up a tier, as in a race. Gentler than a
    // race's: there are corners here.
    BOOST_TIERS: [{ time: 1.6, speed: 15 }, { time: 2, speed: 21 }, { time: 2.4, speed: 27 }],
    SHIELD_MAX: 2,         // layers of shield a bike can carry
    SEEN_WITHIN: 230,      // meters from the camera that one is drawn
  },
  // Rivals: who is out there with you, and how they ride (src/sim/streetbot.js).
  RIVALS: {
    COUNT: 5,              // rivals on the streets at once
    SEATS: 7,              // riders they are drawn from: a wrecked one's seat waits while its wall breaks up
    ARM_AFTER: 1,          // seconds after a rival joins before its wall switches on
    HUNTERS: 0.5,          // share of them that come after you; the rest ride their own way
    NEAR: [65, 150],       // meters from you that a rival joins at
    START_CLEAR: 110,      // and no nearer than this when the run begins
    FAR: 300,              // a rival this far from you is brought back nearer
    RESPAWN: 1.5,          // seconds after a wreck before another rival joins in its place
    SEEN_EVERY: 10,        // a rival is in front of you at least this often, in seconds
    SEEN_WITHIN: 150,      // "in front of you": this near, in view, nothing in between
    SEEN_CONE: 0.5,        // and no further off your heading than this (the cosine of the angle)
    BRING_AFTER: 2.5,      // seconds without one in view before one is brought to you
    APART: 28,             // meters a rival joins away from any other bike
    THINK: 4,              // ticks between a rival's decisions
    RAYS: [-1.35, -0.9, -0.5, -0.22, 0, 0.22, 0.5, 0.9, 1.35], // where it looks, in radians off its heading
    SIGHT: 70,             // meters it looks ahead for buildings and roadblocks
    DANGER: 24,            // with less clear road than this it turns away hard
    WALL_SIGHT: [15, 42],  // meters it sees a laser wall from: the least skilled, the most skilled
    SKILL: [0.2, 1],   // the range rivals' skill is drawn from
    TURN_EVERY: [2.5, 6],  // seconds between a wandering rival's changes of mind
    GRACE: 7,              // seconds into a run before hunters start to hunt
    HUNT_WITHIN: 260,      // a hunter further off than this wanders
    LEAD: 0.5,             // a hunter aims this share of the distance ahead of you, to cut across your nose
    STEER_GAIN: 2.4,       // how hard it turns toward where it wants to go
    BUMP: 1.3,             // two bikes closer than this knock each other unsteady
  },
  // Slipstream: riding alongside a living rival's laser wall gives speed, and the closer the
  // more, as in a race (SLIP above). The gain is zero at RANGE and full just outside the
  // distance that wrecks (TRAIL.HALF_WIDTH). Your own wall gives nothing.
  SLIP: {
    RANGE: 8,              // meters to the side of a wall where the gain starts: most of a plain street's half
    SPEED: 11.25,          // m/s added at full gain: three quarters of a tier 1 boost here, the race's share
    CURVE: 1.4,            // above 1, the last meter is worth more than the first: +1.7 m/s at 6 m, +4.6 at 4 m, +8.2 at 2 m
    PARALLEL: 0.7,         // the wall must run this nearly the way the bike is heading (the cosine: within about 45 degrees)
    LEVEL: 1.5,            // meters past the end of a stretch of wall that still count as beside it
    // Hold it and it pays out a boost: HOLD_TIME seconds at HOLD_GAIN or more (a wall
    // within about 5 m) gives one, starting at tier HOLD_TIER (2.0 s at +21 m/s). Keep
    // holding and the next chains a tier higher, as does any boost picked up meanwhile.
    // Away from the wall the charge and the chain wait HOLD_GRACE seconds before they go.
    HOLD_TIME: 2,
    HOLD_GAIN: 0.25,
    HOLD_TIER: 2,
    HOLD_GRACE: 3,
    AIR_HOLD: 1.5,         // seconds in the air that the gain and the charge are held: a hop does not break them
    BUILD: 8,              // how fast the gain builds, per second
    FADE: 0.9,             // and how fast it fades away from the wall: slow, so the speed carries past the rival
    FOV: 7,                // degrees the view widens at full gain
  },
  WALL_LIFE: 3.5,          // seconds a laser wall stays up
  OWN_WALL_AFTER: 0.45,    // a bike's own wall wrecks it too, all but the part laid in the last this many seconds
  WALL_DIES: 0.5,          // seconds a wrecked rider's wall breaks up into static for; it can't hurt anyone from the moment of the wreck
  ARM_AFTER: 3,            // seconds after a rider appears before their wall switches on
  CAMERA: { BACK: 7.5, UP: 3.1, AHEAD: 14, TURN_RATE: 5.5, ROOM: 1.2, FOV_BOOST: 12 },
  // What is felt round the bike (src/streetfx.js). The looks themselves are the race's (FX).
  FX: {
    NEAR: 2.4,             // a laser wall passed closer than this is a near miss: sparks, then a whoosh
    NEAR_SPARKS: 2,        // sparks a tick that jump from a wall to a bike this close to it
    SLIDE_SPARKS: 2,       // sparks each time a bike slides along a building (a hard hit throws BUMP.SPARKS.COUNT)
    NEAR_EVERY: 0.5,       // seconds between near misses that are told
    NEAR_SHAKE: 0.8,       // how hard the closest of them jolts the view (1 is a hard bump)
    PASS: 9,               // a rival going by within this many meters is heard
    HEARD: 220,            // a wreck further off than this is not heard
    HOP_SEEN: 160,         // hops and shield breaks further off than this are not drawn
    SAVE_SHAKE: 2,         // the jolt when a shield takes a hit for you
    SAVE_RING: 10,         // meters the ring of light runs out from a shield that broke
  },
  // Wrecks: the machine and rider are thrown and tumble as in a race (WRECKS), and your own
  // gets the race's film (WRECKS.CINE). These are only what a street needs besides
  // (src/render/streetwrecks.js).
  WRECK: {
    RUN: 900,              // meters of flat ground laid out for a wreck to tumble along; it starts a third of the way in
    NEAR: 70,              // rivals and stretches of laser wall this near the wreckage can hit it
    WALL_REACH: 160,       // a rival this much further off may still have wall near it
    // Buildings, cars and the rest, as wreckage meets them.
    SOLID: { BOUNCE: 0.35, GRIP: 0.25, MACHINE: 0.7, RIDER: 0.4 }, // share of speed it comes back with, share lost along the wall, and how big each piece is, meters
    FILM: { END: 5.6 },    // the film of your own wreck is cut shorter than a race's: the report is waiting
    FREE_FILM: { END: 3.4 }, // and shorter still on a free ride, where you are straight back on the bike
    CAMERA_ROOM: 1.6,      // meters a film camera keeps from anything standing in the street
    CRANE_UP: 13,          // the fallback camera: this far above the street
    CRANE_OUT: 5,          // and about this far to one side of the rider's line
  },
};
