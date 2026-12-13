"use strict";
/* Emberline Tactics — campaign data: terrain, the five named heroes of the
   Emberline Company, the six kinds of Ashen Covenant foe, and six maps
   along the last steam line through the burning peat. */
const ET = window.ET = {};

/* Terrain legend used by every map string below.
   cost: movement points to enter (99 = impassable). def/avoid: combat bonus
   for a unit standing there. burn: fire damage at the start of its phase. */
ET.TERRAIN = {
  ".": { name: "Peat flats",    cost: 1,  def: 0, avoid: 0,  tint: "#6d5a33" },
  "F": { name: "Char-pine wood", cost: 2, def: 1, avoid: 20, tint: "#3d5a2e" },
  "~": { name: "Mire water",    cost: 3,  def: 0, avoid: 10, tint: "#2e5a66" },
  "=": { name: "Rail bed",      cost: 1,  def: 0, avoid: 5,  tint: "#7a6a55", rail: true },
  "^": { name: "Cinder rise",   cost: 2,  def: 2, avoid: 15, tint: "#8a6a45", high: true },
  "*": { name: "Burning peat",  cost: 2,  def: 0, avoid: 0,  tint: "#a83c10", burn: 3 },
  "#": { name: "Basalt outcrop", cost: 99, def: 0, avoid: 0, tint: "#4a423c", wall: true },
  "T": { name: "Signal tower",  cost: 1,  def: 2, avoid: 20, tint: "#9a7a3d", tower: true },
  "X": { name: "Refuge gate",   cost: 1,  def: 1, avoid: 10, tint: "#c9a44d", exit: true },
};

/* The five heroes. range is [min, max] Manhattan distance for the weapon.
   ability.kind drives the engine: stun / slam / bomb / heal / dash. */
ET.HEROES = [
  { id: "wren", name: "Wren Halloway", role: "Signal Ranger", glyph: "W", color: "#57b7e8",
    hp: 22, atk: 8, def: 4, spd: 8, skl: 9, mov: 5, range: [2, 3], weapon: "Signal bow",
    ability: { name: "Signal Flare", kind: "stun", cd: 3, range: 3, power: 3,
      text: "Fire a white flare: 3 damage and Stun to one foe within 3 tiles. Cooldown 3." },
    bio: "Reads semaphore arms through smoke the way other people read faces." },
  { id: "bram", name: "Bram Tallow", role: "Boiler-Knight", glyph: "B", color: "#e8a13c",
    hp: 32, atk: 10, def: 8, spd: 4, skl: 6, mov: 4, range: [1, 1], weapon: "Rivet maul",
    ability: { name: "Boiler Slam", kind: "slam", cd: 3, range: 1, power: 5,
      text: "Vent the boiler: 5 damage to every foe beside Bram and Shield him for 6. Cooldown 3." },
    bio: "Wears a locomotive's spare boiler as a cuirass. It still ticks as it cools." },
  { id: "sable", name: "Sable Quist", role: "Ember Alchemist", glyph: "S", color: "#c86ae8",
    hp: 19, atk: 11, def: 3, spd: 6, skl: 8, mov: 5, range: [1, 2], weapon: "Cinder flask",
    ability: { name: "Cinder Bomb", kind: "bomb", cd: 4, range: 3, power: 6,
      text: "Lob a cinder bomb: 6 damage and Burn to a foe and its neighbours. Cooldown 4." },
    bio: "Bottles the peat-fire, labels it, and argues it is safer that way." },
  { id: "odile", name: "Odile March", role: "Field Chirurgeon", glyph: "O", color: "#7fc24a",
    hp: 21, atk: 6, def: 5, spd: 7, skl: 7, mov: 5, range: [1, 2], weapon: "Bone saw",
    ability: { name: "Triage", kind: "heal", cd: 2, range: 2, power: 12,
      text: "Restore 12 HP to an ally within 2 tiles and clear Burn and Stun. Cooldown 2." },
    bio: "Has stitched the whole company at least once. Keeps the tally in pencil." },
  { id: "fenn", name: "Fenn Corvath", role: "Rail Runner", glyph: "F", color: "#e85a7a",
    hp: 24, atk: 9, def: 5, spd: 11, skl: 8, mov: 7, range: [1, 1], weapon: "Switchblade",
    ability: { name: "Second Wind", kind: "dash", cd: 3, range: 0, power: 0,
      text: "Catch a second wind: Fenn may move and act again this turn, with Shield 4. Cooldown 3." },
    bio: "Runs the rails ahead of the train, tapping each sleeper twice for luck." },
];

/* The six kinds of Ashen Covenant foe. */
ET.FOES = {
  thrall:  { name: "Ash Thrall",      glyph: "t", color: "#b0563a", hp: 18, atk: 8,  def: 4, spd: 5, skl: 5, mov: 4, range: [1, 1], xp: 30, gold: 12 },
  archer:  { name: "Cinder Archer",   glyph: "a", color: "#d97c2b", hp: 15, atk: 8,  def: 3, spd: 6, skl: 8, mov: 4, range: [2, 3], xp: 36, gold: 16 },
  hound:   { name: "Mire Hound",      glyph: "h", color: "#8a5aa8", hp: 16, atk: 9,  def: 3, spd: 10, skl: 6, mov: 7, range: [1, 1], xp: 34, gold: 14 },
  wraith:  { name: "Smoke Wraith",    glyph: "w", color: "#9aa7b5", hp: 17, atk: 10, def: 2, spd: 9, skl: 8, mov: 6, range: [1, 2], xp: 44, gold: 22, fly: true },
  acolyte: { name: "Pyre Acolyte",    glyph: "p", color: "#e04a3a", hp: 16, atk: 9,  def: 3, spd: 5, skl: 7, mov: 4, range: [1, 2], xp: 42, gold: 20, healer: true },
  warden:  { name: "Covenant Warden", glyph: "W", color: "#ffcf4d", hp: 46, atk: 13, def: 7, spd: 6, skl: 8, mov: 4, range: [1, 2], xp: 120, gold: 150, boss: true },
};

/* Six maps. deploy: hero start tiles (Wren, Bram, Sable, Odile, Fenn).
   foes: [kind, x, y]. objective kinds: rout / defend / seize / escort /
   survive / boss. */
ET.MAPS = [
  { id: "m1", name: "1 · Ashes on the Siding", cols: 10, rows: 8, reward: 120,
    objective: { kind: "rout", text: "Rout the Ashen Covenant raiders." },
    intro: "The Covenant cut the water crane at Pallow Siding. Take it back before the peat-fire does.",
    grid: [
      "....FF....",
      ".F......F.",
      "..~~==....",
      ".F.~~==.F.",
      "....==....",
      "..F.==.*..",
      "....==..F.",
      ".F....*...",
    ],
    deploy: [[1, 6], [2, 5], [1, 7], [3, 7], [2, 7]],
    foes: [["thrall", 7, 1], ["thrall", 8, 3], ["archer", 9, 1], ["hound", 7, 5], ["thrall", 6, 2]],
  },
  { id: "m2", name: "2 · Defend the Boiler", cols: 11, rows: 8, reward: 160,
    objective: { kind: "defend", turns: 8, text: "Defend the boiler for 8 turns (or rout them sooner)." },
    intro: "The engine is cold and the Covenant knows it. Bram swears the boiler is family now.",
    grid: [
      "...F....F..",
      ".F....~~...",
      "....F.~~.F.",
      "=====**====",
      "....F......",
      ".F.....*.F.",
      "...~~......",
      ".F.~~...F..",
    ],
    deploy: [[2, 2], [3, 4], [2, 5], [1, 4], [4, 3]],
    boiler: { x: 1, y: 3, hp: 30 },
    foes: [["thrall", 9, 2], ["thrall", 10, 4], ["archer", 10, 1], ["hound", 9, 6],
           ["acolyte", 10, 6], ["thrall", 8, 4], ["hound", 10, 3]],
  },
  { id: "m3", name: "3 · The Signal Tower", cols: 11, rows: 9, reward: 180,
    objective: { kind: "seize", text: "Seize the signal tower: end a hero's action on the tower tile." },
    intro: "Wren's old tower still stands above the mire. Light it and the valley answers.",
    grid: [
      "F....#...FT",
      "...F.#..F..",
      "..~~.#.....",
      ".F~~...F.^.",
      "....==.....",
      ".F..==..*..",
      "....==.F...",
      "..F.==....F",
      "....==.....",
    ],
    deploy: [[3, 8], [4, 7], [3, 7], [5, 8], [4, 8]],
    foes: [["archer", 9, 0], ["thrall", 8, 2], ["wraith", 6, 3], ["thrall", 7, 5],
           ["hound", 9, 6], ["acolyte", 8, 4], ["thrall", 6, 2]],
  },
  { id: "m4", name: "4 · Escort the Engineer", cols: 12, rows: 8, reward: 200,
    objective: { kind: "escort", text: "Escort engineer Pell to the refuge gate (gold X). Pell moves with your phase." },
    intro: "Pell can fix anything except his own sense of direction. Walk him to the gate.",
    grid: [
      "..F.....F...",
      ".F..~~....F.",
      "....~~..#...",
      "===========X",
      "..F.....*...",
      "....F...#..F",
      ".F....~~....",
      "...F..~~..F.",
    ],
    deploy: [[1, 2], [2, 4], [1, 5], [0, 4], [2, 2]],
    escort: { x: 0, y: 3, hp: 16, name: "Pell the Engineer" },
    foes: [["hound", 6, 1], ["thrall", 7, 4], ["archer", 10, 1], ["wraith", 8, 6],
           ["thrall", 9, 4], ["acolyte", 11, 6], ["hound", 5, 6]],
  },
  { id: "m5", name: "5 · Night of Cinders", cols: 11, rows: 9, reward: 240,
    objective: { kind: "survive", turns: 6, text: "Survive 6 turns until the relief train arrives." },
    intro: "The peat-fire turns with the wind and the Covenant comes with it. Hold the cutting.",
    grid: [
      ".F...**...F",
      "....*..F...",
      "..F....~~..",
      "....^^.~~F.",
      ".F.^^^^....",
      "....^^..*..",
      "..~~....F..",
      ".F~~..*....",
      "....F...F..",
    ],
    deploy: [[4, 4], [5, 5], [4, 5], [6, 4], [5, 3]],
    foes: [["thrall", 1, 1], ["hound", 9, 2], ["archer", 10, 0], ["wraith", 0, 6],
           ["thrall", 9, 7], ["acolyte", 10, 8]],
    reinforcements: { turn: 3, foes: [["hound", 0, 0], ["thrall", 10, 4], ["wraith", 5, 0]] },
  },
  { id: "m6", name: "6 · The Covenant Warden", cols: 12, rows: 9, reward: 400,
    objective: { kind: "boss", text: "Defeat the Covenant Warden and break the Ashen Covenant." },
    intro: "At the peat-heart the Warden waits, bell in hand, to ring the line's last station.",
    grid: [
      "F...#....#.F",
      "...F#..F.#..",
      "..~~...~~...",
      ".F.**.**.F..",
      "....=^^=....",
      ".F..=^^=..F.",
      "..~~....~~..",
      "...F.**..F..",
      ".F...==...F.",
    ],
    deploy: [[4, 8], [5, 7], [4, 7], [6, 8], [7, 7]],
    foes: [["warden", 5, 1], ["acolyte", 4, 2], ["acolyte", 7, 2], ["wraith", 2, 4],
           ["wraith", 9, 4], ["archer", 1, 1], ["archer", 10, 1], ["thrall", 5, 4], ["thrall", 6, 4]],
  },
];

ET.DIFFICULTY = {
  ember:   { name: "Ember (gentle)", foeHp: -3, foeAtk: -1, goldMul: 1 },
  line:    { name: "The Line (fair)", foeHp: 0, foeAtk: 0, goldMul: 1.25 },
  inferno: { name: "Inferno (hard)", foeHp: 4, foeAtk: 2, goldMul: 1.6 },
};

ET.FEATS = [
  { id: "first-blood", name: "First Blood", text: "Defeat your first foe." },
  { id: "flawless", name: "Unscorched", text: "Win a map with no hero falling." },
  { id: "veteran", name: "Seasoned Crew", text: "Bring a hero to level 3." },
  { id: "rich", name: "Company Purse", text: "Hold 400 gold at once." },
  { id: "warden", name: "Bell Silenced", text: "Defeat the Covenant Warden." },
  { id: "campaign", name: "The Line Holds", text: "Clear all six maps." },
];
