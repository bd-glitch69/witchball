// Every tunable number in the combat sandbox lives here.
// Units: positions in basin units (about a millimetre each), time in seconds,
// speeds in units per second. y points UP; the floor is y = 0.

export const PARAMS = {
  tick: 60,

  // Looks only (the renderer reads these; the simulation never does).
  fx: {
    blood: 1.6,                // 0 = none, 1 = normal, 2+ = a butcher's tank
    shake: 1.4,                // screen shake on big hits (1 = the alpha)
    poop: 0,                   // the knocked-out one soils the basin on its way up (1 = on; off by the author's call, 7 Dec)
    wobble: 1.6,               // limbs swing from the body's real shoves, bodies wobble and squash on impact (0 = off; >1 = cartoon)
    punch: 1,                  // weight of every landed blow: flash, recoil jolt, shake, hitstop (0 = off)
    bloodColour: [70, 120, 190], // rgb: pale blue, like real crustacean blood. Old red: [150, 14, 26]
    bleedBelow: 0.45,          // a fighter below this share of its health leaks a trail
    stains: 60,                // most blood stains kept on the sand in one bout
    smoothSnap: 16,            // how fast a sudden on-screen jump is eased out (per second)
  },

  arena: {
    w: 1400,
    h: 720,
    wallRestitution: 0.32,
    tumbleRestitution: 0.5,
    surfaceRestitution: 0.15,
    floorFriction: 5.5,      // per second, on the sand
  },

  // The fighting ring for standard bouts: a fighter wholly past either line loses,
  // at once. There are no saves: only ordinary swimming brings a body back.
  ring: {
    left: 150,
    right: 1250,
    outGrace: 0,             // seconds wholly out before the line is called (0 = at once)
    throwOutRange: 120,      // within this of an edge, any throw goes for the line
    throwTravel: 1.2,        // a thrown body carries about this many seconds of its release speed
    sling: 1.35,             // a throw for the line is a full swing: speed times this
    flipTravel: 0.32,        // a tail-flip carries about this many seconds of its launch speed
    huntRange: 420,          // attackers notice an opponent this near the edge
    edgeStruggle: 0.6,       // escape rate bonus when held near the edge
    huntBoost: 0.8,          // throw weight bonus when the throw can reach the line (7 Dec: was 2.2)
    dangerRange: 450,        // 7 Dec: was 300; fighters feel the line sooner
  },

  physics: {
    massRef: 2.0,            // a crayfish; impulses are scaled to this
    knockExp: 0.7,           // knockback velocity ~ (massRef / mass) ^ this
    dragLin: 0.75,
    dragQuad: 0.0016,
    tumbleDragScale: 0.45,   // launched bodies coast: exaggerated momentum (DBZ distances)
    limpSinkScale: 1.8,      // stunned / down bodies sink harder
    koFloat: -120,           // KO'd fighters float belly-up to the surface (7 Dec: was -26, a slow drift)
    spinDrag: 1.4,
    fighterRestitution: 0.3,
  },

  // Damage from hitting the glass, the sand or each other at speed.
  impact: {
    safeVulnerable: 280,     // tumbling / thrown / stunned bodies
    safeControlled: 620,     // a fighter swimming into the glass on purpose
    dmgK: 0.000019,          // damage = dmgK * excess^2 / toughness
    dazeK: 0.00004,
    fxMin: 150,
    knockdownDamage: 12,     // one impact this hard is a knockdown
    thrownMul: 1.25,         // a thrown body hits harder than one that fell
  },

  ram: {
    safe: 220,
    dmgK: 0.024,             // per unit of closing speed beyond safe
    selfShare: 0.1,
    dazeK: 1.3,
  },

  combat: {
    powerExp: 0.6,           // damage scales with (power / toughness) ^ this
    counterMul: 1.35,
    stunnedMul: 1.25,
    blockDmg: 0.2,
    blockImpulse: 0.55,
    blockSta: 0.9,
    blockDaze: 0.35,
    tumbleDv: 250,           // velocity change that launches a fighter
    staggerBase: 0.16,
    staggerPerDv: 1 / 1300,
    recoil: 0.4,             // the attacker bounces back off its own blow (7 Dec: was 0.25)
    torque: 0,               // off-centre blows turn the whole body (0 = off: the struck part takes the knock instead, in the drawing)
    tumbleSpin: 0.5,         // how fast a launched body cartwheels (7 Dec: was 1)
    torqueMax: 1.3,
    stunBase: 40,            // daze threshold, times chin
    stunDur: 1.55,
    stunAfter: 0.1,          // daze left after a stun wears off (low: no stun-locks)
    dazeDecay: 7,
    knockdownHitDmg: 2.0,    // a clean hit this big on a stunned fighter puts it down
    lowHpKd: 0.3,            // below this share of health...
    lowHpKdDmg: 7,           // ...a hit this big...
    lowHpKdChance: 0.45,     // ...puts it down this often
    hitVariance: 0.15,
    // Momentum: hits landed within comboWindow of the last one chain into a combo.
    comboWindow: 1.1,        // seconds
    comboStep: 0.18,         // damage and daze bonus per hit in the chain
    comboMax: 1.9,           // cap on the multiplier
    hitRecoverMul: 0.5,      // a move that lands recovers this much faster (keeps the pressure on)
    juggleDmg: 1.2,          // hitting a body that is already flying...
    juggleImpulse: 1.35,     // ...sends it further
    hitLift: 0.3,            // every hit also knocks the body upward: scraps go up, not just out
    // Knockback grows with the damage a fighter has taken (and its tiredness):
    // early exchanges soften it up, later ones send it flying.
    kbFresh: 0.55,           // knockback factor on a fresh fighter
    kbGrowth: 1.1,           // added at full softness
    // A tumbling body regains control below this speed: fresh, agile fighters
    // right themselves sooner (then swim against the momentum like anyone else).
    tumbleRecover: 190,
    tumbleRecoverFresh: 420, // added for a fresh fighter, times sqrt(agility)
  },

  stamina: {
    regen: 12,               // per second when resting
    swimCost: 4,             // per second at full thrust
    holdCost: 5,
    struggleCost: 6,
    displayBonus: 1.5,
  },

  bout: {
    seconds: 120,            // the bell at two minutes (most bouts end well before)
    tkoKnockdowns: 3,
    countTo: 10,
    countSecond: 0.35,       // sim seconds per count
    getupBase: 3.0,
    getupHp: 7.0,
    getupPerKd: 1.8,
    getupHeart: 4.0,
    getupNoise: 1.5,
    hpRegen: 0.35,
    hpRegenDelay: 5,
    hpCeilLoss: 0.65,        // share of damage that can never be regained
    kdPoints: 12,
    landedPoints: 0.4,
    judgeNoise: 4,
  },

  // Moves. reach is a multiple of the species' claw reach; hitR is the hitbox.
  moves: {
    jab:      { windup: 0.14, active: 0.08, recover: 0.20, whiff: 0.12, reach: 1.0,  hitR: 16, dmg: 5,  impulse: 200, lift: 0.05, sta: 3,  daze: 5,  lunge: 160, big: false },
    haymaker: { windup: 0.38, active: 0.10, recover: 0.36, whiff: 0.34, reach: 1.15, hitR: 20, dmg: 13, impulse: 720, lift: 0.3,  sta: 9,  daze: 17, lunge: 300, big: true },
    uppercut: { windup: 0.44, active: 0.12, recover: 0.44, whiff: 0.40, reach: 0.95, hitR: 26, dmg: 14, impulse: 900, lift: 1.0,  sta: 11, daze: 19, lunge: 220, big: true, low: true },
    snap:     { windup: 0.42, active: 0.06, recover: 0.30, whiff: 0.18, reach: 2.4,  hitR: 30, dmg: 5,  impulse: 170, lift: 0.1,  sta: 9,  daze: 30, lunge: 0,   big: false, ranged: true },
    charge:   { windup: 0.26, dash: 0.55, recover: 0.40, whiff: 0.25, sta: 10, thrustMul: 2.8, minGap: 70, maxGap: 560, big: true, stop: 0.45 },
    // Pounce: a short leap onto the opponent. If it lands, the two roll into a scrap.
    pounce:   { windup: 0.12, active: 0.10, recover: 0.35, whiff: 0.30, reach: 0.7,  hitR: 30, dmg: 0, impulse: 0, lift: 0, sta: 6, daze: 0, lunge: 260, big: true },
    grab:     { windup: 0.16, active: 0.10, recover: 0.32, whiff: 0.32, reach: 1.0,  hitR: 24, dmg: 0, impulse: 0, lift: 0, sta: 5, daze: 0, lunge: 180, big: true },
  },

  // The scrap: two fighters tangled in a rolling ball, claws everywhere, until one
  // is flung out of it. Catfight rules.
  scrap: {
    dur: [0.8, 1.9],         // seconds, stretched by both fighters' aggression
    hitEvery: [0.08, 0.2],   // a blow lands somewhere in the ball this often
    dmg: 3.2,                // per blow, times the usual damage multiplier
    staDrain: 9,             // per second, both fighters
    spin: [7, 12],           // the ball's rotation, radians per second
    wander: 190,             // the ball lurches about at this speed
    fling: 650,              // the loser leaves the ball this fast (knockback rules apply)
    tangle: 0.12,            // per tick: two fighters crashing together while attacking tangle up
  },

  grapple: {
    grip: 0.22,              // seconds to settle the grip before doing something with it
    squeezeDur: [0.6, 1.1],
    squeezeDps: 7,
    squeezeStaDrain: 10,
    spinDur: 0.42,           // a half-turn throw; longer sweeps take proportionally longer
    throwSpeed: 820,
    throwMax: 1600,
    throwCapFresh: 110,      // the most HORIZONTAL speed a fresh body can be thrown at (the rest goes upward); rises to throwMax with softness
    throwCapSoft: 0.95,      // softness times this reaches the full cap (squared: slow at first)
    freshThrow: 0.8,         // a fresh body fights the throw: release speed factor, rising to 1 with softness
    // Throw kinds. speed: release speed factor; impact: damage factor when the body lands.
    kinds: {
      throw:  { speed: 1.0, impact: 1.0, turns: [0, 1] },  // spinning throw (a giant swing at 2 turns)
      suplex: { speed: 0.95, impact: 1.7 },                 // over the top and into the sand behind
      launch: { speed: 1.25, impact: 1.0 },                 // straight up, for an aerial follow-up
    },
    slamRise: 0.5,
    slamDive: 0.7,
    slamThrust: 3.0,
    slamMinLift: 100,        // net upward accel needed to try a slam
    slamBase: 9,
    slamK: 0.026,            // extra damage per unit of dive speed
    escapeBase: 0.6,         // escape progress per second at even strength
    tailflipEscapeChance: 0.2, // per half-second, times agility, for tail-flippers
    maxHold: 2.6,
  },

  ai: {
    reaction: 0.2,           // seconds to notice a wind-up or an opening, divided by agility^0.7
    reactionNoise: 0.06,
    turnTime: 0.3,
    turnCooldown: 0.5,
    turnHysteresis: 0.4,     // times half-length, before deciding to turn
    pitchRate: 4.0,
    maxPitch: 0.65,
    decideTemp: 1.0,
    tailflipSpeed: 820,
    repeatPenalty: 0.5,      // the same move again soon is less attractive
    repeatMemory: 6,         // seconds
    // v0.05 judgement: how the general AI reads a fight. Mistakes come from tendencies.
    urgency: 2.5,            // seconds of nothing happening before attacks get much likelier
    followUp: 1.2,           // seconds after landing during which a fighter presses on
    pursue: 1.6,             // weight of chasing a flying opponent for an aerial follow-up
    spaceWeight: 0.25,       // weight of hanging back at range (times patience)
    rangeEarly: 0.3,         // recklessness starts moves this much (of reach) too early
    decideTime: [0.3, 0.7],  // seconds between reconsiderations (times patience)
    edgeSense: 2,            // 7 Dec: how much a fighter with its back to the line works its way out (0 = the alpha)
  },

  // Encouragement from the corner. Inputs add to a nudge per direction;
  // repeats are worth less, the total is capped, and it fades.
  encouragement: {
    gain: 0.34,
    repeatPenalty: 0.9,      // gain / (1 + penalty * recent presses)
    recentHalfLife: 3.0,
    halfLife: 7.0,
    perDirCap: 1.0,
    totalCap: 1.4,
    effect: 1.2,             // max weight multiplier is 1 + effect * nudge
  },

  species: {
    shrimp: {
      label: 'Shrimp', weightClass: 'Thimbleweight',
      mass: 1.0, r: 15, hl: 30, reach: 34,
      thrust: 1050, vertThrust: 1.0, groundThrust: 0.6, drag: 1.0, sink: 22,
      hp: 100, sta: 115, power: 0.62, tough: 0.82, grip: 0.55, agility: 1.35,
      tailflip: 1.6, armor: 0, signature: 'snap',
      moves: { jab: 1.3, haymaker: 0.35, uppercut: 0, snap: 1.5, charge: 1.15, grab: 0.4, pounce: 1.3 },
      hold: { squeeze: 0.1, slam: 0.4, throw: 1.0, suplex: 0.7, launch: 1.3 },
      tend: { aggression: 0.55, grappling: 0.15, patience: 0.5, recklessness: 0.45, showboat: 0.5, aerial: 0.7 },
    },
    crayfish: {
      label: 'Crayfish', weightClass: 'Bucketweight',
      mass: 2.2, r: 21, hl: 34, reach: 40,
      thrust: 780, vertThrust: 0.85, groundThrust: 1.25, drag: 1.0, sink: 70,
      hp: 108, sta: 105, power: 1.15, tough: 1.12, grip: 1.4, agility: 1.0,
      tailflip: 1.0, armor: 0, signature: 'grab',
      moves: { jab: 1.0, haymaker: 0.9, uppercut: 0.55, snap: 0, charge: 0.75, grab: 2.0, pounce: 2.0 },
      hold: { squeeze: 0.5, slam: 1.4, throw: 1.0, suplex: 1.6, launch: 0.8 },
      tend: { aggression: 0.75, grappling: 0.7, patience: 0.3, recklessness: 0.55, showboat: 0.35, aerial: 0.35 },
    },
    lobster: {
      label: 'Lobster', weightClass: 'Cauldronweight',
      mass: 4.6, r: 28, hl: 52, reach: 56,
      thrust: 540, vertThrust: 0.7, groundThrust: 1.45, drag: 1.05, sink: 150,
      hp: 124, sta: 95, power: 1.35, tough: 1.3, grip: 1.1, agility: 0.72,
      tailflip: 0.6, signature: 'uppercut', armor: 5,  // wind-ups shrug off hits smaller than this
      moves: { jab: 0.6, haymaker: 1.0, uppercut: 1.4, snap: 0, charge: 0.6, grab: 1.2, pounce: 1.4 },
      hold: { squeeze: 0.9, slam: 0.8, throw: 1.4, suplex: 0.7, launch: 0.9 },
      tend: { aggression: 0.5, grappling: 0.4, patience: 0.6, recklessness: 0.35, showboat: 0.45, aerial: 0.1 },
    },
  },

  // Randomised attributes: factor = 1 + N(0, sd), clamped.
  attributes: { sd: 0.11, min: 0.74, max: 1.3, sizeSd: 0.055, sizeMin: 0.88, sizeMax: 1.12, tendSd: 0.16 },

  // Moves v1 (SHRIMP_MOVES.md, ruled by the author 10 Dec 2026). Read only when a bout is created with
  // opts.moves ('tame' | 'asis' | 'crazy'); without it none of this is touched and bouts fight as the tag has them.
  // Throw speeds still come from throwSpeed (the thrower's share of the mass): the physics stays as it is.
  mv1: {
    // The sandbox's three settings: how often the new moves come up (freq) and how big they go (big).
    levels: {
      tame:  { freq: 0.5, big: 0.8,  spins: [2, 3], susan: [6, 7],  chain: 2, juggleLift: 160, dirt: 0.5 },
      asis:  { freq: 1.0, big: 1.0,  spins: [3, 5], susan: [8, 10], chain: 3, juggleLift: 240, dirt: 1.0 },
      crazy: { freq: 1.9, big: 1.25, spins: [4, 7], susan: [10, 14], chain: 3, juggleLift: 330, dirt: 1.8 },
    },
    kinds: {
      hammer:    { speed: 1.15, impact: 1.2 },   // by the tail, three to five turns, a huge arc
      susan:     { speed: 0.9, impact: 1.0 },    // the giant swing that does not stop
      bowl:      { speed: 0.95, impact: 0.6 },   // a curled shrimp bowled along the sand
      breach:    { speed: 1.5, impact: 1.0 },    // out of the water
      chainplex: { speed: 0.95, impact: 1.7 },   // the last of a suplex chain
    },
    // Each hold's appeal, per species (times the old hold weights' scale).
    hold: {
      shrimp:   { hammer: 0.2, susan: 0.15, powerbomb: 0, chain: 0, bowl: 0, breach: 0.6 },
      crayfish: { hammer: 0.6, susan: 0.35, powerbomb: 0.6, chain: 1.3, bowl: 0.9, breach: 0.35 },
      lobster:  { hammer: 0.9, susan: 0.5, powerbomb: 1.1, chain: 0, bowl: 1.1, breach: 0.5 },
    },
    susanDizzy: 0.8,            // daze given to both, times the stun threshold
    susanFall: 0.35,            // the thrower falls over this often
    powerbombHang: 0.35,        // seconds hanging overhead before the drive
    powerbombMul: 1.45,         // slam damage times this
    chainDmg: 7,                // each suplex in a chain, before the usual multipliers
    chainBreak: [0.3, 0.5],     // escape chance after the first suplex, then the second (plus a tail-flip's and the chainer's tiredness)
    chainSta: 12,               // each suplex costs the chainer this much stamina
    bowlBounce: 0.62,           // a bowled shrimp keeps this much of its fall on each bounce
    bowlBounces: 5,
    breachDrag: 0.12,           // a breaching body carries (drag times this until it clears the surface)
    airG: 1300,                 // gravity in the open air (units per second squared)
    // In the air (batch 2).
    juggleFrom: 2,
    leap: 1150,                 // a fighter leaping after a flying body (the juggle, the spike) leaves at this speed
    leapDrag: 0.3,              // and carries (drag times this) for leapTime seconds
    leapTime: 0.4,
    glassBounce: 0.25,          // out of the water, the glass gives back this much, and the body flops              // the second hit before landing is a juggle
    spikeImpact: 1.9,           // a spiked body hits the sand this much harder than a thrown one
    cannonUp: 640,              // a cannonballing shrimp leaves the water at least this fast (times big)
    cannonDash: 0.6,            // seconds of the dive back down
    cannonRam: 1.6,             // the dive's ram damage times this
    cannonThrust: 3.4,
    skyMax: 1400,               // open air only (the author, 10 Dec: no cellar): a safety ceiling far above any breach
    upsetSoft: 0.6,             // a shrimp may throw a lobster only this softened
    // New strikes, alongside params.moves (paced and scaled by BRAWL like them, below).
    moves: {
      // Round 1 (batch 3).
      feint:  { windup: 0.24, active: 0.05, recover: 0.2, whiff: 0.1, reach: 1.15, hitR: 20, dmg: 0, impulse: 0, lift: 0, sta: 3, daze: 0, lunge: 0, big: false },
      cutter: { windup: 0.12, active: 0.42, recover: 0.3, whiff: 0.2, reach: 0.85, hitR: 18, dmg: 2.2, impulse: 90, lift: 0.02, sta: 6, daze: 10, lunge: 130, big: false, multi: 4, every: 0.09 },
      sweep:  { windup: 0.24, active: 0.12, recover: 0.42, whiff: 0.36, reach: 1.1, hitR: 26, dmg: 5, impulse: 260, lift: 0.9, sta: 8, daze: 8, lunge: 150, big: true, low: true, sweep: true },
      swarm:  { windup: 0.1, active: 0.62, recover: 0.4, whiff: 0.3, reach: 0.9, hitR: 22, dmg: 1.6, impulse: 50, lift: 0.04, sta: 10, daze: 4, lunge: 140, big: false, multi: 8, every: 0.07, finisher: true },
      // The dirty moves (dirty: what the ref and the booth call it).
      poke:    { windup: 0.16, active: 0.07, recover: 0.25, whiff: 0.15, reach: 0.95, hitR: 12, dmg: 3, impulse: 120, lift: 0, sta: 3, daze: 14, lunge: 150, big: false, dirty: 'poke' },
      yank:    { windup: 0.18, active: 0.08, recover: 0.3, whiff: 0.2, reach: 0.9, hitR: 16, dmg: 2, impulse: 80, lift: 0, sta: 4, daze: 6, lunge: 120, big: false, dirty: 'yank' },
      legpull: { windup: 0.2, active: 0.1, recover: 0.35, whiff: 0.25, reach: 0.9, hitR: 22, dmg: 3, impulse: 120, lift: 0.4, sta: 5, daze: 6, lunge: 140, big: false, low: true, dirty: 'leg' },
      latehit: { windup: 0.26, active: 0.1, recover: 0.36, whiff: 0.34, reach: 1.1, hitR: 20, dmg: 12, impulse: 650, lift: 0.25, sta: 8, daze: 16, lunge: 300, big: true, dirty: 'late' },
      spike: { windup: 0.2, active: 0.12, recover: 0.4, whiff: 0.3, reach: 1.0, hitR: 34, dmg: 9, impulse: 950, lift: 0, sta: 8, daze: 16, lunge: 320, big: true, air: true },
    },
    // Each new strike's appeal per species (decide() adds these to the species' own move weights).
    weights: {
      shrimp: { feint: 0.5, sweep: 0.35, swarm: 1.6 },
      crayfish: { feint: 0.6, sweep: 0.8 },
      lobster: { feint: 0.45, sweep: 0.6, cutter: 1.3 },
    },
    // Claw-catch: how good each species is at it (the window's width, the guess's accuracy, the appeal). Lobsters best.
    catchSkill: { shrimp: 0.45, crayfish: 0.8, lobster: 1.4 },
    catchWidth: 0.15,           // seconds, times skill
    catchGuess: 0.11,           // the guess's spread (seconds), divided by skill
    catchStagger: 0.85,         // a caught attacker is left open this long
    // Dirty moves: appeal (times the fighter's dirtiness^1.5, times the setting's dirt), and how often each is blatant.
    dirty: { poke: 0.5, yank: 0.45, legpull: 0.5, latehit: 1.2 },
    blatant: { poke: 0.2, yank: 0.2, leg: 0.15, late: 0.3, holdon: 0.2 },
    blindTime: 1.6,             // an eyestalk poke: reactions slow for this long
    yankPull: 420,              // the antenna yank's pull toward the nearer line
    holdOn: 2.0,                // chance (times dirtiness and the setting) a holder keeps holding after the ref calls the break
    holdOnTime: 0.8,            // and for how long
    lateWindow: 0.9,            // a late hit: on a fighter getting up, or this soon after a break
    refSee: 0.32, refSeeBlatant: 0.7, // the ref's chance of seeing it (less from across the tank)
    refSpeed: 40, refCallSpeed: 150, refLazy: 160, // the ref ambles (the author: slower); it only moves once the fight is this far off
  },
};

// Two knobs over everything above (7 Dec: "more fast paced and violent").
// pace: wind-ups, recoveries, reactions and decisions are this much quicker, and
//   fighters swim a little harder. violence: blows, squeezes, slams, rams and
//   crashes do this much more damage. health: every fighter has this much more
//   to take it with (longer bouts). grit: a fresh fighter is this much harder to
//   knock, ram, fling or throw out of the ring; a worn-down one flies as before,
//   so ring-outs finish fights instead of starting them. All 1 = the alpha fights.
export const BRAWL = { pace: 1.3, violence: 1.6, health: 2.6, grit: 2 };
(function () {
  const P = PARAMS, tp = 1 / BRAWL.pace, v = BRAWL.violence;
  for (const m of [...Object.values(P.moves), ...Object.values(P.mv1.moves)]) {
    for (const k of ['windup', 'active', 'recover', 'whiff', 'dash']) if (m[k] != null) m[k] *= tp;
    if (m.dmg) m.dmg *= v;
    if (m.daze) m.daze *= Math.sqrt(v);
  }
  P.ai.reaction *= tp; P.ai.urgency *= tp; P.ai.turnTime *= tp; P.ai.turnCooldown *= tp;
  P.ai.decideTime = P.ai.decideTime.map((t) => t * tp);
  P.ai.spaceWeight *= tp;
  for (const s of Object.values(P.species)) { s.thrust *= Math.pow(BRAWL.pace, 0.25); s.hp *= BRAWL.health; }
  P.stamina.regen *= BRAWL.pace;
  P.scrap.hitEvery = P.scrap.hitEvery.map((t) => t * tp);
  P.scrap.dmg *= v;
  P.grapple.grip *= tp; P.grapple.squeezeDps *= v; P.grapple.slamBase *= v; P.grapple.slamK *= v;
  P.impact.dmgK *= v; P.ram.dmgK *= v;
  P.combat.stunDur *= tp;
  const g = BRAWL.grit, kb0 = P.combat.kbFresh;
  P.combat.kbFresh = kb0 / g; P.combat.kbGrowth += kb0 - kb0 / g; // same knockback at full softness
  P.grapple.throwCapFresh /= g;
})();
