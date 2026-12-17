// Game data: fighters, moves, items, market conditions and deal breaks.
// Units: meters and seconds. Frames run at 60 per second.

export const FPS = 60;
export const DT = 1 / FPS;

// Fights happen side-on on one plane (z = PZ), like a classic platform fighter.
// The office around it is full 3D scenery.
export const PZ = 0;
export const ARENA = {
  // Main stage: a floating slab (top surface at y = 0) with grabbable ledges at both ends.
  floor: { minX: -9, maxX: 9, minZ: -6.5, maxZ: 6.5 },
  // The office around and behind the stage (scenery only)
  room: { minX: -16, maxX: 16, minZ: -3, maxZ: 10 },
  // One-way platforms in the fight plane: land from above, pass through from below
  platforms: [
    { id: 'lightL', x: -4.7, z: PZ, w: 3.9, d: 1.3, y: 3.0 },  // hanging light panels
    { id: 'lightR', x: 4.7, z: PZ, w: 3.9, d: 1.3, y: 3.0 },
    { id: 'lightTop', x: 0, z: PZ, w: 3.9, d: 1.3, y: 5.8 },
  ],
  // Furniture behind the fight plane (scenery only)
  decor: [
    { id: 'table', x: 0, z: 6.2, w: 6.0, d: 1.9, y: 1.0 },
    { id: 'island', x: -9.4, z: 6.4, w: 3.0, d: 1.1, y: 1.05 },
    { id: 'copy', x: 9.4, z: 6.3, w: 2.8, d: 1.0, y: 1.0 },
  ],
  blast: { out: 10, low: -9, high: 16 }, // distance past the stage edge, fall depth, ceiling
  spawns: [[-4.5, 0, PZ], [4.5, 0, PZ], [-1.8, 0, PZ], [1.8, 0, PZ]],
};

export const PHYS = {
  gravity: 46,
  maxFall: 14,
  fastFall: 22,
  walkSpeed: 4.2,
  runSpeed: 9.6,
  airSpeed: 7.4,
  groundAccel: 75,
  groundFriction: 60,
  airAccel: 36,
  jumpV: 19.4,        // full hop clears a platform
  hopV: 13.2,
  doubleJumpV: 18.2,
  launchDrag: 0.972, // per frame, on launch velocity
  dashSpeed: 12.5,    // initial dash burst
  dashFrames: 11,
  jumpSquat: 4,       // frames before leaving the ground; release early for a short hop
  dodgeSpeed: 11,
  landLag: 8,         // aerial landing lag
  kbToSpeed: 0.132,
};

// Hitbox fields: f = forward offset, u = height, r = radius, dmg, base, grow, ang (launch angle in degrees)
// frames: s = startup, a = active, e = endlag
export const CHARS = {
  SBH: {
    id: 'SBH',
    name: 'SBH',
    title: 'The Solo Staffer',
    tagline: 'Star reporter for The Bullpen Crier. Best modeler on the floor.',
    weight: 95,
    speed: 1.04,
    colors: { shirt: '#9cc8ef', pants: '#4a4f57', skin: '#d9a47c', hair: '#18110d', shoes: '#15171a', accent: '#ffe14a' },
    stats: { Power: 6, Speed: 7, Range: 8, Weight: 5, Recovery: 6 },
    lines: {
      select: 'One thing about me: I build the model, I build the deck, and I ask the follow-up.',
      win: 'Quick follow-up: how does it feel to lose?',
      taunt: 'Notes of cherry, oak, and your defeat.',
    },
    moves: {
      jab1: { anim: 'jab', s: 3, a: 3, e: 8, hb: [{ f: 0.75, u: 1.2, r: 0.5, dmg: 3, base: 8, grow: 10, ang: 30 }], next: 'jab2' },
      jab2: { anim: 'jab2', s: 3, a: 3, e: 9, hb: [{ f: 0.8, u: 1.2, r: 0.5, dmg: 3, base: 10, grow: 10, ang: 30 }], next: 'jab3' },
      jab3: { anim: 'jab3', s: 5, a: 4, e: 16, hb: [{ f: 0.9, u: 1.1, r: 0.65, dmg: 5, base: 30, grow: 70, ang: 40 }], fx: 'zap' },
      reach: { anim: 'swipe', s: 7, a: 4, e: 16, lunge: 4, hb: [{ f: 1.3, u: 1.0, r: 0.7, dmg: 8, base: 26, grow: 85, ang: 35 }], fx: 'zap' },
      smash: { anim: 'smash', s: 14, a: 4, e: 26, chargeable: true, hb: [{ f: 1.25, u: 1.0, r: 0.9, dmg: 16, base: 32, grow: 100, ang: 40 }], fx: 'news', publish: true },
      upsmash: { anim: 'upsmash', s: 9, a: 6, e: 22, hb: [{ f: 0.3, u: 2.1, r: 0.95, dmg: 14, base: 30, grow: 98, ang: 88 }], fx: 'flash' },
      nair: { anim: 'nair', s: 5, a: 8, e: 10, air: true, hb: [{ f: 0, u: 0.9, r: 1.0, dmg: 8, base: 20, grow: 80, ang: 45 }], fx: 'cells' },
      fair: { anim: 'fair', s: 8, a: 4, e: 14, air: true, hb: [{ f: 1.0, u: 0.9, r: 0.75, dmg: 11, base: 26, grow: 92, ang: 38 }], fx: 'zap' },
      dair: { anim: 'dair', s: 11, a: 4, e: 18, air: true, hb: [{ f: 0.2, u: -0.1, r: 0.7, dmg: 12, base: 22, grow: 80, ang: -70 }], fx: 'zap' },
      nspec: { anim: 'cast', s: 12, a: 1, e: 18, proj: 'formula' },
      sspec: { anim: 'throw', s: 10, a: 1, e: 20, proj: 'paper' },
      uspec: { anim: 'upB', s: 4, a: 18, e: 0, recovery: { vy: 21.5, fwd: 7.5 }, hb: [{ f: 0.4, u: 1.0, r: 0.8, dmg: 7, base: 30, grow: 60, ang: 70 }], spawnBar: true, fx: 'bars' },
      dspec: { anim: 'counter', s: 3, a: 26, e: 18, counter: true },
      utilt: { anim: 'utilt', s: 5, a: 5, e: 12, hb: [{ f: 0.3, u: 2.0, r: 0.8, dmg: 7, base: 24, grow: 92, ang: 86 }], fx: 'zap' },
      dtilt: { anim: 'dtilt', s: 5, a: 3, e: 10, hb: [{ f: 1.0, u: 0.25, r: 0.55, dmg: 6, base: 16, grow: 60, ang: 22 }], fx: 'zap' },
      dashatk: { anim: 'dash', s: 6, a: 8, e: 18, lunge: 9, hb: [{ f: 0.8, u: 0.9, r: 0.75, dmg: 9, base: 30, grow: 72, ang: 50 }], fx: 'zap' },
      dsmash: { anim: 'dsmash', s: 10, a: 5, e: 26, chargeable: true, hb: [{ f: 1.1, u: 0.3, r: 0.75, dmg: 14, base: 30, grow: 96, ang: 24 }, { f: -1.1, u: 0.3, r: 0.75, dmg: 14, base: 30, grow: 96, ang: 24 }], fx: 'zap' },
      bair: { anim: 'bair', s: 7, a: 4, e: 12, air: true, hb: [{ f: -1.0, u: 0.95, r: 0.75, dmg: 12, base: 28, grow: 96, ang: 38 }], fx: 'zap' },
      uair: { anim: 'uair', s: 6, a: 5, e: 12, air: true, hb: [{ f: 0.1, u: 2.0, r: 0.85, dmg: 9, base: 24, grow: 86, ang: 88 }], fx: 'zap' },
      grab: { anim: 'grab', s: 5, a: 4, e: 20, grab: true, hb: [{ f: 0.8, u: 1.0, r: 0.6 }] },
      throw: { anim: 'throw', s: 6, a: 2, e: 16, hb: [{ f: 0.8, u: 1.0, r: 1.0, dmg: 9, base: 50, grow: 65, ang: 40 }], fx: 'zap' },
      superm: { anim: 'super', s: 40, a: 1, e: 40, superMove: 'specialEdition' },
    },
    nspecName: 'Live Formula', sspecName: 'Breaking News', uspecName: 'Up and to the Right', dspecName: 'Follow-up Question', superName: 'Special Edition', smashName: 'Exposé',
  },
  AGR: {
    id: 'AGR',
    name: 'AGR',
    title: 'The Infrastructure Engineer',
    tagline: 'Builds bridges, runs servers, refills the candy bowl. Ope.',
    weight: 98,
    speed: 0.98,
    colors: { shirt: '#17191d', pants: '#111214', skin: '#d6a07a', hair: '#1f140e', shoes: '#f4f4f2', accent: '#33d6e8', belt: '#c9a13a' },
    stats: { Power: 5, Speed: 6, Range: 6, Weight: 5, Recovery: 8 },
    lines: {
      select: "Ope! Grab a gummy, it's already in prod.",
      win: 'Ope. Zero downtime.',
      taunt: 'Have you tried restarting?',
    },
    moves: {
      jab1: { anim: 'jab', s: 3, a: 3, e: 8, hb: [{ f: 0.75, u: 1.2, r: 0.5, dmg: 2.5, base: 8, grow: 10, ang: 30 }], next: 'jab2', fx: 'ping' },
      jab2: { anim: 'jab2', s: 3, a: 3, e: 9, hb: [{ f: 0.8, u: 1.2, r: 0.5, dmg: 2.5, base: 10, grow: 10, ang: 30 }], next: 'jab3', fx: 'ping' },
      jab3: { anim: 'jab3', s: 5, a: 4, e: 15, hb: [{ f: 0.95, u: 1.1, r: 0.7, dmg: 5, base: 32, grow: 70, ang: 40 }], fx: 'ping' },
      reach: { anim: 'whip', s: 8, a: 5, e: 16, hb: [{ f: 1.0, u: 1.0, r: 0.5, dmg: 7, base: 24, grow: 80, ang: 32 }, { f: 2.0, u: 1.0, r: 0.55, dmg: 8, base: 28, grow: 85, ang: 32 }], fx: 'tape' },
      smash: { anim: 'beam', s: 18, a: 5, e: 30, chargeable: true, hb: [{ f: 1.0, u: 1.1, r: 0.8, dmg: 17, base: 34, grow: 100, ang: 38 }, { f: 2.1, u: 1.0, r: 0.8, dmg: 18, base: 36, grow: 102, ang: 38 }], fx: 'steel', goodwill: true },
      upsmash: { anim: 'column', s: 11, a: 6, e: 24, hb: [{ f: 0.9, u: 1.6, r: 0.9, dmg: 15, base: 32, grow: 98, ang: 85 }], fx: 'column' },
      nair: { anim: 'nair', s: 5, a: 9, e: 10, air: true, hb: [{ f: 0, u: 0.9, r: 1.05, dmg: 8, base: 20, grow: 78, ang: 45 }], fx: 'packets' },
      fair: { anim: 'fair', s: 9, a: 4, e: 14, air: true, hb: [{ f: 1.05, u: 0.9, r: 0.75, dmg: 11, base: 26, grow: 92, ang: 38 }], fx: 'steel' },
      dair: { anim: 'dair', s: 12, a: 4, e: 18, air: true, hb: [{ f: 0.2, u: -0.1, r: 0.7, dmg: 12, base: 22, grow: 80, ang: -70 }], fx: 'steel' },
      nspec: { anim: 'cast', s: 14, a: 1, e: 16, spawn: 'node' },
      sspec: { anim: 'build', s: 8, a: 6, e: 14, spawn: 'bridge', hb: [{ f: 2.8, u: 0.5, r: 0.7, dmg: 9, base: 30, grow: 70, ang: 35 }] },
      uspec: { anim: 'crane', s: 6, a: 34, e: 0, crane: { vy: 11.5 }, hb: [{ f: 0.3, u: 2.2, r: 0.8, dmg: 6, base: 30, grow: 50, ang: 80 }], fx: 'crane' },
      dspec: { anim: 'bowl', s: 8, a: 1, e: 14, spawn: 'bowl' },
      utilt: { anim: 'utilt', s: 5, a: 5, e: 12, hb: [{ f: 0.3, u: 2.0, r: 0.8, dmg: 7.5, base: 24, grow: 92, ang: 86 }], fx: 'steel' },
      dtilt: { anim: 'dtilt', s: 5, a: 3, e: 10, hb: [{ f: 1.0, u: 0.25, r: 0.55, dmg: 6, base: 16, grow: 60, ang: 22 }], fx: 'steel' },
      dashatk: { anim: 'dash', s: 6, a: 8, e: 18, lunge: 9, hb: [{ f: 0.8, u: 0.9, r: 0.75, dmg: 9, base: 30, grow: 72, ang: 50 }], fx: 'steel' },
      dsmash: { anim: 'dsmash', s: 10, a: 5, e: 26, chargeable: true, hb: [{ f: 1.1, u: 0.3, r: 0.75, dmg: 14, base: 30, grow: 96, ang: 24 }, { f: -1.1, u: 0.3, r: 0.75, dmg: 14, base: 30, grow: 96, ang: 24 }], fx: 'steel' },
      bair: { anim: 'bair', s: 7, a: 4, e: 12, air: true, hb: [{ f: -1.0, u: 0.95, r: 0.75, dmg: 12, base: 28, grow: 96, ang: 38 }], fx: 'steel' },
      uair: { anim: 'uair', s: 6, a: 5, e: 12, air: true, hb: [{ f: 0.1, u: 2.0, r: 0.85, dmg: 9, base: 24, grow: 86, ang: 88 }], fx: 'steel' },
      grab: { anim: 'grab', s: 5, a: 4, e: 20, grab: true, hb: [{ f: 1.1, u: 1.0, r: 0.7 }] },
      throw: { anim: 'throw', s: 6, a: 2, e: 16, hb: [{ f: 0.8, u: 1.0, r: 1.0, dmg: 9, base: 50, grow: 65, ang: 40 }], fx: 'steel' },
      superm: { anim: 'super', s: 40, a: 1, e: 40, superMove: 'zeroDowntime' },
    },
    nspecName: 'Deploy Node', sspecName: 'Cantilever', uspecName: 'Crane Lift', dspecName: 'Candy Bowl', superName: 'Zero-Downtime Deployment', smashName: 'I-Beam',
  },
  APTR: {
    id: 'APTR',
    name: 'APTR',
    title: 'The Earnings Hawk',
    tagline: 'Two laptops, two phones, AirPods in. Knew the print before you did. Fair enough.',
    weight: 92,
    speed: 1.08,
    colors: { shirt: '#f4f5f7', pants: '#4a4f57', skin: '#d9a47c', hair: '#5c3d28', shoes: '#15171a', accent: '#35e08a' },
    stats: { Power: 5, Speed: 8, Range: 7, Weight: 4, Recovery: 7 },
    lines: {
      select: 'Fair enough. I already read the transcript.',
      win: 'Beat and raise. Fair enough.',
      taunt: 'Did you see what just crossed the tape?',
    },
    moves: {
      jab1: { anim: 'jab', s: 3, a: 3, e: 8, hb: [{ f: 0.75, u: 1.2, r: 0.5, dmg: 3, base: 8, grow: 10, ang: 30 }], next: 'jab2' },
      jab2: { anim: 'jab2', s: 3, a: 3, e: 9, hb: [{ f: 0.8, u: 1.2, r: 0.5, dmg: 3, base: 10, grow: 10, ang: 30 }], next: 'jab3' },
      jab3: { anim: 'jab3', s: 5, a: 4, e: 16, hb: [{ f: 0.9, u: 1.1, r: 0.65, dmg: 5, base: 30, grow: 70, ang: 40 }], fx: 'ping' },
      reach: { anim: 'swipe', s: 7, a: 4, e: 16, lunge: 4, hb: [{ f: 1.3, u: 1.0, r: 0.7, dmg: 8, base: 26, grow: 85, ang: 35 }], fx: 'ping' },
      smash: { anim: 'smash', s: 15, a: 4, e: 27, chargeable: true, hb: [{ f: 1.3, u: 1.0, r: 0.95, dmg: 17, base: 32, grow: 100, ang: 40 }], fx: 'candle', beat: true },
      upsmash: { anim: 'upsmash', s: 9, a: 6, e: 22, hb: [{ f: 0.3, u: 2.1, r: 0.95, dmg: 14, base: 30, grow: 98, ang: 88 }], fx: 'candle' },
      nair: { anim: 'nair', s: 5, a: 8, e: 10, air: true, hb: [{ f: 0, u: 0.9, r: 1.0, dmg: 8, base: 20, grow: 80, ang: 45 }], fx: 'feed' },
      fair: { anim: 'fair', s: 8, a: 4, e: 14, air: true, hb: [{ f: 1.0, u: 0.9, r: 0.75, dmg: 11, base: 26, grow: 92, ang: 38 }], fx: 'ping' },
      dair: { anim: 'dair', s: 11, a: 4, e: 18, air: true, hb: [{ f: 0.2, u: -0.1, r: 0.7, dmg: 12, base: 22, grow: 80, ang: -70 }], fx: 'ping' },
      nspec: { anim: 'cast', s: 12, a: 1, e: 18, proj: 'notif' },
      sspec: { anim: 'throw', s: 10, a: 1, e: 20, proj: 'take' },
      uspec: { anim: 'upB', s: 4, a: 18, e: 0, recovery: { vy: 22.5, fwd: 6.5 }, hb: [{ f: 0.4, u: 1.0, r: 0.8, dmg: 7, base: 30, grow: 60, ang: 70 }], fx: 'candle' },
      dspec: { anim: 'counter', s: 3, a: 26, e: 18, counter: true },
      utilt: { anim: 'utilt', s: 5, a: 5, e: 12, hb: [{ f: 0.3, u: 2.0, r: 0.8, dmg: 7, base: 24, grow: 92, ang: 86 }], fx: 'ping' },
      dtilt: { anim: 'dtilt', s: 5, a: 3, e: 10, hb: [{ f: 1.0, u: 0.25, r: 0.55, dmg: 6, base: 16, grow: 60, ang: 22 }], fx: 'ping' },
      dashatk: { anim: 'dash', s: 6, a: 8, e: 18, lunge: 9, hb: [{ f: 0.8, u: 0.9, r: 0.75, dmg: 9, base: 30, grow: 72, ang: 50 }], fx: 'ping' },
      dsmash: { anim: 'dsmash', s: 10, a: 5, e: 26, chargeable: true, hb: [{ f: 1.1, u: 0.3, r: 0.75, dmg: 14, base: 30, grow: 96, ang: 24 }, { f: -1.1, u: 0.3, r: 0.75, dmg: 14, base: 30, grow: 96, ang: 24 }], fx: 'ping' },
      bair: { anim: 'bair', s: 7, a: 4, e: 12, air: true, hb: [{ f: -1.0, u: 0.95, r: 0.75, dmg: 12, base: 28, grow: 96, ang: 38 }], fx: 'ping' },
      uair: { anim: 'uair', s: 6, a: 5, e: 12, air: true, hb: [{ f: 0.1, u: 2.0, r: 0.85, dmg: 9, base: 24, grow: 86, ang: 88 }], fx: 'ping' },
      grab: { anim: 'grab', s: 5, a: 4, e: 20, grab: true, hb: [{ f: 0.8, u: 1.0, r: 0.6 }] },
      throw: { anim: 'throw', s: 6, a: 2, e: 16, hb: [{ f: 0.8, u: 1.0, r: 1.0, dmg: 9, base: 50, grow: 65, ang: 40 }], fx: 'ping' },
      superm: { anim: 'super', s: 40, a: 1, e: 40, superMove: 'earningsCall' },
    },
    nspecName: 'Push Notification', sspecName: 'Hot Take', uspecName: 'Earnings Pop', dspecName: 'Noise Cancelling', superName: 'Earnings Call', smashName: 'Dual Laptop Slam',
  },
};

export const ITEMS = {
  coldbrew: { name: 'Cold Brew', kind: 'boost', weight: 10, desc: 'Faster for 8 seconds' },
  dinner: { name: 'Late-Night Dinner', kind: 'heal', weight: 9, desc: '-30% Stress' },
  pitchbook: { name: 'Pitchbook', kind: 'throw', weight: 10, desc: 'Next attack throws it' },
  stapler: { name: 'Stapler', kind: 'throw', weight: 8, desc: '3 staple shots' },
  dealtoy: { name: 'Deal Toy', kind: 'boost', weight: 7, desc: 'Armor for 3 hits' },
  rogo: { name: 'Rogo Pull', kind: 'gamble', weight: 8, desc: 'Sourced? Or wrong?' },
  refinitiv: { name: 'Refinitiv Terminal', kind: 'boost', weight: 8, desc: '+10% damage, see everything' },
  alphasense: { name: 'AlphaSense Login', kind: 'legendary', weight: 2, desc: 'Nobody has a login...' },
  nocomments: { name: 'No Comments', kind: 'rare', weight: 2, desc: 'The dream email' },
  vp: { name: 'VP in the Backup', kind: 'assist', weight: 4, desc: 'Saves you from one KO' },
  pto: { name: 'PTO Approved', kind: 'rare', weight: 1.5, desc: 'Invincible 6 seconds' },
};

export const CONDITIONS = {
  bull: { name: 'Bull Market', desc: 'Double items' },
  bear: { name: 'Bear Market', desc: 'Everyone is heavier and falls faster' },
  earnings: { name: 'Earnings Season', desc: 'Super meters fill twice as fast' },
  lowfee: { name: 'Low Fee', desc: 'Knockback 15% weaker. Long, scrappy grind' },
  casual: { name: 'Casual Friday', desc: 'Casual outfits, everyone 10% faster' },
  quiet: { name: 'Quiet Period', desc: 'No items. Pure skill' },
  busy: { name: 'Busy Season', desc: 'Two conditions at once' },
};

export const BREAKS = {
  dealdies: { name: 'Deal Dies', good: false, desc: 'Every super meter wiped. RIP.' },
  pitchmoved: { name: 'Pitch Moved', good: null, desc: 'Deadline moved and the lights flip' },
  printshop: { name: 'Print Shop Closed', good: false, desc: 'No item drops for 20 seconds' },
  comments: { name: 'More Comments Incoming', good: false, desc: 'MD markups raining from the ceiling' },
  rogue: { name: 'Rogue Staffing', good: null, desc: 'Staffer swapped everyone. 10 seconds' },
  mdwalk: { name: 'The MD Walks By', good: false, desc: "Don't attack. Look busy." },
  nocomments: { name: 'No Comments', good: true, desc: 'The rarest email just dropped. Race for it' },
  vpbackup: { name: 'VP in the Backup', good: true, desc: 'Bottom bucket gets a VP' },
  signed: { name: 'Deal Signed', good: true, desc: 'Cash raining. Grab it for super meter' },
};

// Personnel file copy: what each fighter is about and what the buttons do.
export const DOSSIER = {
  SBH: {
    bio: 'Solo staffed because the model never breaks. Runs The Bullpen Crier on the side and always has a follow-up question. Sommelier after hours.',
    passive: ['Notes', 'Every hit is a note on that rival. At three notes the next Exposé publishes the story for a huge launch.'],
    powers: { nspec: 'A live formula that curves toward the nearest rival.', sspec: 'A front page that flies out and comes back.', uspec: 'Rides a rising bar chart. Leaves a platform behind.', dspec: 'Counters the next hit with a follow-up question.', smash: 'Swings the full print edition.', superm: 'Every rival nearby makes the front page.' },
  },
  AGR: {
    bio: 'Infrastructure software specialist and former civil engineer. Builds the bridge, racks the server, and keeps the candy bowl full for the whole floor. Ope.',
    passive: ['Goodwill', 'Rivals who eat from her candy bowl give Goodwill. Three Goodwill powers up the next I-Beam.'],
    powers: { nspec: 'Deploys a server node that zaps rivals. Two nodes link up.', sspec: 'Throws out a steel bridge you can stand on.', uspec: 'A crane hook lifts her straight up.', dspec: 'Sets down the candy bowl. Anyone can snack to cool off.', smash: 'A full steel beam swing.', superm: 'A bridge across the whole floor that launches everyone under it.' },
  },
  APTR: {
    bio: 'Lives in tech and earnings. Work laptop, personal laptop, work phone, personal phone, AirPods always in, and a feed that never sleeps. Says "fair enough" and means it.',
    passive: ['Beat Streak', 'Landing Push Notifications and Hot Takes builds a streak. At three, the next Dual Laptop Slam is an earnings beat with extra launch.'],
    powers: { nspec: 'Both phones buzz: two fast pings in a row.', sspec: 'Posts a take that gets bigger the further it travels.', uspec: 'Rides a green candle on the earnings pop.', dspec: 'AirPods in. The next hit bounces off. Fair enough.', smash: 'Work laptop and personal laptop, closed on you at once.', superm: 'Dials everyone into the call. Guidance raised, rivals launched.' },
  },
};
export const ROSTER = ['SBH', 'AGR', 'APTR'];
export const LOCKED = ['RHLL', 'SAKH', 'MSDQ', 'DSCHW'];
