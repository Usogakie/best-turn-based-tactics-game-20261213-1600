"use strict";
/* Emberline Tactics — engine: campaign state, grid movement with terrain
   costs, forecast combat with counterattacks and crits, abilities with
   cooldowns, status effects, enemy AI, objectives, shop, feats and save. */
const $ = (id) => document.getElementById(id);
const key = (x, y) => `${x},${y}`;
const dist = (a, b) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/* ---------- campaign (persisted) ---------- */
const SAVE_KEY = "emberline-tactics-v1";
function freshCampaign() {
  const heroes = {};
  for (const h of ET.HEROES) heroes[h.id] = { level: 1, xp: 0, bonusHp: 0, bonusAtk: 0, dead: false };
  return { gold: 150, potions: 3, unlocked: 1, cleared: [], heroes, feats: [],
           difficulty: "line", permadeath: false, kills: 0, score: 0, started: false };
}
let camp = freshCampaign();
try {
  const raw = localStorage.getItem(SAVE_KEY);
  if (raw) camp = Object.assign(freshCampaign(), JSON.parse(raw));
} catch (e) { /* private mode: play unsaved */ }
function save() { try { localStorage.setItem(SAVE_KEY, JSON.stringify(camp)); } catch (e) { /* ignore */ } }
function grantFeat(id) {
  if (camp.feats.includes(id)) return;
  camp.feats.push(id);
  const feat = ET.FEATS.find((f) => f.id === id);
  log(`Feat earned: ${feat.name} — ${feat.text}`, "gold");
  ET.sound.play("level");
  save();
}

/* ---------- battle state ---------- */
const B = {
  map: null, mapIndex: 0, units: [], turn: 1, phase: "player",
  selected: null, mode: "idle", moveTiles: null, attackTiles: null,
  abilityTiles: null, cursor: { x: 0, y: 0 }, floaters: [],
  undoFrom: null, pendingTarget: null, busy: false, over: false,
  reinforced: false, heroFell: false,
};
const heroesAlive = () => B.units.filter((u) => u.side === "hero" && u.kind === "hero" && u.hp > 0);
const foesAlive = () => B.units.filter((u) => u.side === "foe" && u.hp > 0);
const unitAt = (x, y) => B.units.find((u) => u.hp > 0 && u.x === x && u.y === y);
const terrainAt = (x, y) => ET.TERRAIN[B.map.grid[y][x]];

function makeHero(def, at) {
  const saved = camp.heroes[def.id];
  const maxHp = def.hp + (saved.level - 1) * 3 + saved.bonusHp;
  return { kind: "hero", side: "hero", id: def.id, name: def.name, role: def.role,
    glyph: def.glyph, color: def.color, x: at[0], y: at[1], hp: maxHp, maxHp,
    atk: def.atk + (saved.level - 1) + saved.bonusAtk, def: def.def + Math.floor((saved.level - 1) / 2),
    spd: def.spd, skl: def.skl, mov: def.mov, range: def.range, weapon: def.weapon,
    ability: def.ability, bio: def.bio, level: saved.level, xp: saved.xp,
    acted: false, burn: 0, stun: 0, shield: 0, cd: 0 };
}
function makeFoe(kind, x, y) {
  const def = ET.FOES[kind];
  const diff = ET.DIFFICULTY[camp.difficulty];
  const maxHp = Math.max(6, def.hp + diff.foeHp);
  return { kind, side: "foe", id: `${kind}-${x}-${y}`, name: def.name, role: def.boss ? "Boss of the Ashen Covenant" : "Ashen Covenant",
    glyph: def.glyph, color: def.color, x, y, hp: maxHp, maxHp,
    atk: def.atk + diff.foeAtk, def: def.def, spd: def.spd, skl: def.skl,
    mov: def.mov, range: def.range, weapon: kind === "archer" ? "Cinder bow" : "Ashen weapon",
    xpValue: def.xp, goldValue: Math.round(def.gold * diff.goldMul),
    fly: !!def.fly, healer: !!def.healer, boss: !!def.boss,
    acted: false, burn: 0, stun: 0, shield: 0, cd: 0 };
}

function startBattle(index) {
  const map = ET.MAPS[index];
  B.map = map; B.mapIndex = index; B.turn = 1; B.phase = "player";
  B.selected = null; B.mode = "idle"; B.moveTiles = null; B.attackTiles = null;
  B.abilityTiles = null; B.floaters = []; B.busy = false; B.over = false;
  B.reinforced = false; B.heroFell = false; B.pendingTarget = null;
  B.units = [];
  ET.HEROES.forEach((def, i) => {
    if (!camp.heroes[def.id].dead) B.units.push(makeHero(def, map.deploy[i]));
  });
  if (map.boiler) B.units.push({ kind: "boiler", side: "hero", id: "boiler", name: "The Boiler",
    role: "Defend it with your lives", glyph: "B", color: "#8a929c",
    x: map.boiler.x, y: map.boiler.y, hp: map.boiler.hp, maxHp: map.boiler.hp,
    atk: 0, def: 6, spd: 0, skl: 0, mov: 0, range: [0, 0], weapon: "—",
    acted: true, burn: 0, stun: 0, shield: 0, cd: 0 });
  if (map.escort) B.units.push({ kind: "escort", side: "hero", id: "pell", name: map.escort.name,
    role: "Engineer — walk him to the gate", glyph: "P", color: "#d8c26a",
    x: map.escort.x, y: map.escort.y, hp: map.escort.hp, maxHp: map.escort.hp,
    atk: 0, def: 3, spd: 5, skl: 5, mov: 4, range: [0, 0], weapon: "Wrench (decorative)",
    acted: false, burn: 0, stun: 0, shield: 0, cd: 0 });
  for (const [kind, x, y] of map.foes) B.units.push(makeFoe(kind, x, y));
  B.cursor = { x: B.units[0].x, y: B.units[0].y };
  $("objective-title").textContent = map.name;
  $("objective-text").textContent = map.objective.text;
  $("log").innerHTML = "";
  log(map.intro, "gold");
  log(`Objective: ${map.objective.text}`);
  log("Player phase 1 — select a hero. Blue tiles are movement, red is weapon range.");
  hideOverlay();
  ET.sound.play("steam");
  refresh();
}

/* ---------- movement ---------- */
function reachable(unit) {
  /* Dijkstra over terrain costs; foes block, allies can be passed through. */
  const best = new Map([[key(unit.x, unit.y), { cost: 0, from: null }]]);
  const queue = [{ x: unit.x, y: unit.y, cost: 0 }];
  while (queue.length) {
    queue.sort((a, b) => a.cost - b.cost);
    const cur = queue.shift();
    if (cur.cost > best.get(key(cur.x, cur.y)).cost) continue;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = cur.x + dx, ny = cur.y + dy;
      if (nx < 0 || ny < 0 || nx >= B.map.cols || ny >= B.map.rows) continue;
      const terr = terrainAt(nx, ny);
      if (terr.wall && !unit.fly) continue;
      const occupant = unitAt(nx, ny);
      if (occupant && occupant.side !== unit.side) continue;
      const step = unit.fly ? 1 : terr.cost;
      const total = cur.cost + step;
      if (total > unit.mov) continue;
      const k = key(nx, ny);
      if (!best.has(k) || total < best.get(k).cost) {
        best.set(k, { cost: total, from: key(cur.x, cur.y) });
        queue.push({ x: nx, y: ny, cost: total });
      }
    }
  }
  /* cannot end on an occupied tile, but paths may pass through allies,
     so keep the parent chain separately for pathTo */
  const parents = new Map([...best.entries()].map(([k, v]) => [k, v.from]));
  for (const k of [...best.keys()]) {
    const [x, y] = k.split(",").map(Number);
    const occupant = unitAt(x, y);
    if (occupant && occupant !== unit) best.delete(k);
  }
  best.parents = parents;
  return best;
}
function pathTo(reach, x, y) {
  const path = [];
  let k = key(x, y);
  while (k) { const [px, py] = k.split(",").map(Number); path.unshift({ x: px, y: py }); k = reach.parents.get(k); }
  return path;
}
async function animateMove(unit, path) {
  ET.sound.play("move");
  for (let i = 1; i < path.length; i++) {
    const from = path[i - 1], to = path[i];
    const steps = 7;
    for (let s = 1; s <= steps; s++) {
      unit.px = from.x + (to.x - from.x) * (s / steps);
      unit.py = from.y + (to.y - from.y) * (s / steps);
      await sleep(26);
    }
  }
  unit.x = path[path.length - 1].x;
  unit.y = path[path.length - 1].y;
  delete unit.px; delete unit.py;
}
function tilesInRange(unit, range, wantSide) {
  const out = new Set();
  for (const other of B.units) {
    if (other.hp <= 0 || other.side !== wantSide) continue;
    const d = dist(unit, other);
    if (d >= range[0] && d <= range[1]) out.add(key(other.x, other.y));
  }
  return out;
}
function rangeDiamond(unit, range) {
  const out = new Set();
  for (let x = 0; x < B.map.cols; x++) for (let y = 0; y < B.map.rows; y++) {
    const d = Math.abs(x - unit.x) + Math.abs(y - unit.y);
    if (d >= range[0] && d <= range[1]) out.add(key(x, y));
  }
  return out;
}

/* ---------- combat ---------- */
function forecast(att, def) {
  const attTerr = terrainAt(att.x, att.y), defTerr = terrainAt(def.x, def.y);
  const highBonus = attTerr.high && !defTerr.high ? 1 : 0;
  const dmg = Math.max(1, att.atk + highBonus - def.def - defTerr.def);
  const hit = clamp(88 + (att.skl - def.skl) * 3 + (attTerr.high ? 10 : 0) - defTerr.avoid - Math.max(0, def.spd - att.spd) * 2, 35, 98);
  const crit = clamp(6 + Math.floor(att.skl / 2), 0, 40);
  const canCounter = def.hp > 0 && def.stun === 0 && def.atk > 0 &&
    dist(att, def) >= def.range[0] && dist(att, def) <= def.range[1];
  let counter = null;
  if (canCounter) {
    const cTerr = terrainAt(att.x, att.y);
    counter = {
      dmg: Math.max(1, def.atk - att.def - cTerr.def),
      hit: clamp(88 + (def.skl - att.skl) * 3 - cTerr.avoid, 35, 98),
    };
  }
  return { dmg, hit, crit, counter };
}
function floater(unit, text, color, big) {
  B.floaters.push({ x: unit.x, y: unit.y, text, color, big: !!big, t0: performance.now() });
}
function applyDamage(target, amount, source) {
  let left = amount;
  if (target.shield > 0) {
    const absorbed = Math.min(target.shield, left);
    target.shield -= absorbed; left -= absorbed;
    if (absorbed > 0) floater(target, `shield -${absorbed}`, "#9fd0ff");
  }
  target.hp = Math.max(0, target.hp - left);
  if (left > 0) floater(target, `-${left}`, target.side === "hero" ? "#ffb0a0" : "#ffd27a", left >= 10);
  if (target.hp <= 0) onDeath(target, source);
  return left;
}
function onDeath(unit, source) {
  floater(unit, "FALLEN", "#ffffff", true);
  log(`${unit.name} has fallen!`, unit.side === "hero" ? "bad" : "good");
  if (unit.side === "foe") {
    camp.kills++;
    camp.score += 100;
    const gold = unit.goldValue || 0;
    camp.gold += gold;
    log(`+${gold} gold from ${unit.name}.`, "gold");
    if (camp.kills === 1) grantFeat("first-blood");
    if (unit.boss) grantFeat("warden");
    if (camp.gold >= 400) grantFeat("rich");
    if (source && source.kind === "hero") gainXp(source, unit.xpValue || 30);
  } else if (unit.kind === "hero") {
    B.heroFell = true;
    if (camp.permadeath) { camp.heroes[unit.id].dead = true; log(`${unit.name} is gone for good. Permadeath is on.`, "bad"); }
    else log(`${unit.name} will be patched up after the battle (casual mode).`);
  }
  save();
}
function gainXp(hero, amount) {
  if (hero.kind !== "hero" || hero.hp <= 0) return;
  hero.xp += amount;
  floater(hero, `+${amount} XP`, "#b7e07a");
  while (hero.xp >= 100) {
    hero.xp -= 100;
    hero.level++;
    hero.maxHp += 3; hero.hp = Math.min(hero.maxHp, hero.hp + 6);
    hero.atk += 1;
    if (hero.level % 2 === 0) hero.def += 1; else hero.spd += 1;
    floater(hero, `LEVEL ${hero.level}!`, "#ffd27a", true);
    log(`${hero.name} reaches level ${hero.level}! +3 max HP, +1 ATK.`, "good");
    ET.sound.play("level");
    if (hero.level >= 3) grantFeat("veteran");
  }
  const saved = camp.heroes[hero.id];
  saved.level = hero.level; saved.xp = hero.xp;
  save();
}
async function resolveAttack(att, def) {
  const f = forecast(att, def);
  log(`${att.name} attacks ${def.name} (${f.dmg} dmg, ${f.hit}% hit).`);
  await sleep(240);
  if (Math.random() * 100 < f.hit) {
    const crit = Math.random() * 100 < f.crit;
    const dmg = crit ? Math.floor(f.dmg * 1.5) : f.dmg;
    if (crit) { floater(def, "CRITICAL!", "#ffcf4d", true); ET.sound.play("crit"); }
    else ET.sound.play("hit");
    applyDamage(def, dmg, att);
    log(crit ? `Critical! ${def.name} takes ${dmg}.` : `${def.name} takes ${dmg} damage.`, att.side === "hero" ? "good" : "bad");
    if (att.kind === "hero" && def.hp > 0) gainXp(att, 12);
  } else {
    floater(def, "MISS", "#ffffff");
    ET.sound.play("miss");
    log(`${att.name} misses ${def.name}.`);
    if (att.kind === "hero") gainXp(att, 5);
  }
  refresh();
  await sleep(380);
  if (def.hp > 0 && f.counter && att.hp > 0) {
    log(`${def.name} counterattacks!`);
    await sleep(240);
    if (Math.random() * 100 < f.counter.hit) {
      ET.sound.play("hit");
      applyDamage(att, f.counter.dmg, def);
      log(`${att.name} takes ${f.counter.dmg} from the counter.`, att.side === "hero" ? "bad" : "good");
    } else {
      floater(att, "MISS", "#ffffff");
      log("The counter misses.");
    }
    refresh();
    await sleep(320);
  }
}

/* ---------- abilities ---------- */
async function useAbility(hero, target) {
  const ab = hero.ability;
  hero.cd = ab.cd;
  log(`${hero.name} uses ${ab.name}!`, "gold");
  if (ab.kind === "stun") {
    ET.sound.play("boom");
    floater(target, "STUNNED", "#c9b8ff", true);
    target.stun = 1;
    applyDamage(target, ab.power, hero);
    gainXp(hero, 18);
  } else if (ab.kind === "slam") {
    ET.sound.play("boom");
    hero.shield += 6;
    floater(hero, "Shield +6", "#9fd0ff");
    for (const foe of foesAlive().filter((f) => dist(hero, f) === 1)) applyDamage(foe, ab.power, hero);
    gainXp(hero, 18);
  } else if (ab.kind === "bomb") {
    ET.sound.play("boom");
    for (const foe of foesAlive().filter((f) => dist(target, f) <= 1)) {
      foe.burn = Math.max(foe.burn, 2);
      floater(foe, "BURNING", "#ffb35c");
      applyDamage(foe, ab.power, hero);
    }
    gainXp(hero, 18);
  } else if (ab.kind === "heal") {
    ET.sound.play("heal");
    target.hp = Math.min(target.maxHp, target.hp + ab.power);
    target.burn = 0; target.stun = 0;
    floater(target, `+${ab.power} HP`, "#b7e07a", true);
    log(`${target.name} restored to ${target.hp} HP.`, "good");
    gainXp(hero, 20);
  } else if (ab.kind === "dash") {
    ET.sound.play("turn");
    hero.shield += 4;
    floater(hero, "SECOND WIND", "#ffd27a", true);
    hero.acted = false;
    B.mode = "idle"; B.selected = hero;
    B.moveTiles = reachable(hero);
    refresh();
    return; /* Fenn acts again instead of ending */
  }
  hero.acted = true;
  clearSelection();
  refresh();
  checkEnd();
}

/* ---------- player flow ---------- */
function clearSelection() {
  B.selected = null; B.mode = "idle";
  B.moveTiles = null; B.attackTiles = null; B.abilityTiles = null;
  B.pendingTarget = null; B.undoFrom = null;
  $("forecast-panel").hidden = true;
}
function selectUnit(unit) {
  B.selected = unit;
  B.cursor = { x: unit.x, y: unit.y };
  B.attackTiles = null; B.abilityTiles = null; B.pendingTarget = null;
  $("forecast-panel").hidden = true;
  if (unit.side === "hero" && !unit.acted && unit.mov > 0 && B.phase === "player" && !B.over) {
    B.mode = "select";
    B.moveTiles = reachable(unit);
    ET.sound.play("select");
  } else {
    B.mode = "inspect";
    B.moveTiles = null;
  }
  refresh();
}
async function moveSelectedTo(x, y) {
  const unit = B.selected;
  const path = pathTo(B.moveTiles, x, y);
  B.undoFrom = { x: unit.x, y: unit.y };
  B.busy = true; B.moveTiles = null;
  refresh();
  await animateMove(unit, path);
  B.busy = false;
  B.mode = "moved";
  log(`${unit.name} moves to ${terrainAt(x, y).name}.`);
  if (unit.kind === "escort" && B.map.grid[y][x] === "X") { winBattle("Pell reaches the refuge gate, wrench held high."); return; }
  refresh();
}
function finishAction(unit) {
  unit.acted = true;
  clearSelection();
  refresh();
  if (!checkEnd()) maybeAutoEnd();
}
function maybeAutoEnd() {
  const pending = B.units.filter((u) => u.side === "hero" && u.hp > 0 && u.mov > 0 && !u.acted);
  if (pending.length === 0 && B.phase === "player" && !B.over) {
    log("Everyone has acted — enemy phase.");
    setTimeout(() => { if (B.phase === "player" && !B.busy && !B.over) endPlayerTurn(); }, 650);
  }
}

async function onTile(x, y) {
  if (B.busy || B.over || B.phase !== "player") return;
  B.cursor = { x, y };
  const clicked = unitAt(x, y);
  if (B.mode === "attack" && B.attackTiles && B.attackTiles.has(key(x, y)) && clicked) {
    B.pendingTarget = clicked;
    showForecast(B.selected, clicked);
    refresh();
    return;
  }
  if (B.mode === "ability" && B.abilityTiles && B.abilityTiles.has(key(x, y)) && clicked) {
    B.busy = true;
    const hero = B.selected;
    B.abilityTiles = null;
    await useAbility(hero, clicked);
    B.busy = false;
    if (!B.over) maybeAutoEnd();
    refresh();
    return;
  }
  if (B.mode === "select" && B.moveTiles && B.moveTiles.has(key(x, y)) &&
      !(x === B.selected.x && y === B.selected.y)) {
    await moveSelectedTo(x, y);
    return;
  }
  if (B.mode === "select" && clicked === B.selected) {
    /* stay put and act from here */
    B.undoFrom = { x, y };
    B.mode = "moved"; B.moveTiles = null;
    refresh();
    return;
  }
  if (clicked) { selectUnit(clicked); return; }
  if (B.mode === "inspect" || B.mode === "idle") { clearSelection(); refresh(); }
}

/* ---------- turns and enemy AI ---------- */
function phaseStartEffects(side) {
  for (const u of B.units.filter((v) => v.side === side && v.hp > 0)) {
    if (u.cd > 0 && side === "hero") u.cd--;
    const terr = terrainAt(u.x, u.y);
    if (terr.burn && u.kind !== "boiler") {
      log(`${u.name} stands in burning peat (-${terr.burn} HP).`, "bad");
      applyDamage(u, terr.burn, null);
    }
    if (u.burn > 0 && u.hp > 0) {
      u.burn--;
      log(`${u.name} burns (-3 HP).`, "bad");
      applyDamage(u, 3, null);
    }
  }
}
async function endPlayerTurn() {
  if (B.busy || B.over || B.phase !== "player") return;
  clearSelection();
  B.phase = "enemy";
  ET.sound.play("foeTurn");
  log(`— Enemy phase, turn ${B.turn} —`, "bad");
  refresh();
  await sleep(550);
  phaseStartEffects("foe");
  refresh();
  if (checkEnd()) return;
  for (const foe of foesAlive()) {
    if (B.over) return;
    if (foe.hp <= 0) continue;
    if (foe.stun > 0) {
      foe.stun--;
      floater(foe, "STUNNED", "#c9b8ff");
      log(`${foe.name} is stunned and loses its turn.`, "good");
      refresh();
      await sleep(420);
      continue;
    }
    await aiAct(foe);
    refresh();
    if (checkEnd()) return;
    await sleep(240);
  }
  if (B.over) return;
  B.turn++;
  /* reinforcements and timed objectives */
  const map = B.map;
  if (map.reinforcements && !B.reinforced && B.turn >= map.reinforcements.turn) {
    B.reinforced = true;
    for (const [kind, x, y] of map.reinforcements.foes) {
      if (!unitAt(x, y)) B.units.push(makeFoe(kind, x, y));
    }
    log("More Covenant shapes come out of the smoke!", "bad");
    ET.sound.play("foeTurn");
  }
  if (map.objective.kind === "defend" && B.turn > map.objective.turns) {
    winBattle("Dawn breaks, the boiler holds pressure, and the Covenant melts into the mire.");
    return;
  }
  if (map.objective.kind === "survive" && B.turn > map.objective.turns) {
    winBattle("A whistle through the cinders — the relief train has arrived!");
    return;
  }
  B.phase = "player";
  for (const u of B.units) if (u.side === "hero") u.acted = u.kind === "boiler";
  phaseStartEffects("hero");
  ET.sound.play("turn");
  log(`— Player phase, turn ${B.turn} —`, "good");
  refresh();
  checkEnd();
}

async function aiAct(foe) {
  B.busy = true;
  const targets = B.units.filter((u) => u.side === "hero" && u.hp > 0);
  if (!targets.length) { B.busy = false; return; }
  /* Pyre Acolytes mend their flock first. */
  if (foe.healer) {
    const wounded = foesAlive().filter((f) => f !== foe && f.hp < f.maxHp - 4)
      .sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp)[0];
    if (wounded && dist(foe, wounded) <= foe.mov + 2) {
      const reach = reachable(foe);
      let bestTile = { x: foe.x, y: foe.y };
      for (const k of reach.keys()) {
        const [x, y] = k.split(",").map(Number);
        if (Math.abs(x - wounded.x) + Math.abs(y - wounded.y) <= 2) { bestTile = { x, y }; break; }
      }
      if (bestTile.x !== foe.x || bestTile.y !== foe.y) await animateMove(foe, pathTo(reach, bestTile.x, bestTile.y));
      wounded.hp = Math.min(wounded.maxHp, wounded.hp + 10);
      floater(wounded, "+10 HP", "#ffb0a0", true);
      log(`${foe.name} mends ${wounded.name} (+10 HP).`, "bad");
      ET.sound.play("heal");
      B.busy = false;
      return;
    }
  }
  /* The Warden rings his bell every third turn. */
  if (foe.boss && B.turn % 3 === 0) {
    const near = heroesAlive().filter((h) => dist(foe, h) <= 2);
    if (near.length) {
      ET.sound.play("boom");
      log("The Covenant Warden rings the station bell — the sound itself wounds!", "bad");
      for (const h of near) { floater(h, "BELL TOLL", "#ffcf4d", true); applyDamage(h, 4, foe); }
      B.busy = false;
      refresh();
      return;
    }
  }
  /* Pick a target: the boiler and Pell draw fire, else the frailest hero in reach. */
  const reach = reachable(foe);
  let best = null;
  for (const k of reach.keys()) {
    const [x, y] = k.split(",").map(Number);
    const terr = terrainAt(x, y);
    for (const target of targets) {
      const d = Math.abs(x - target.x) + Math.abs(y - target.y);
      if (d < foe.range[0] || d > foe.range[1]) continue;
      let score = 100 - target.hp + terr.def * 4 + terr.avoid / 5;
      if (target.kind === "boiler") score += 26;
      if (target.kind === "escort") score += 20;
      if (forecast({ ...foe, x, y }, target).dmg >= target.hp) score += 60;
      if (!best || score > best.score) best = { x, y, target, score };
    }
  }
  if (best) {
    if (best.x !== foe.x || best.y !== foe.y) await animateMove(foe, pathTo(reach, best.x, best.y));
    B.selected = foe;
    refresh();
    await resolveAttack(foe, best.target);
    B.selected = null;
  } else {
    /* advance on the nearest hero, preferring cover */
    const nearest = targets.sort((a, b) => dist(foe, a) - dist(foe, b))[0];
    let bestTile = { x: foe.x, y: foe.y }, bestScore = -Infinity;
    for (const k of reach.keys()) {
      const [x, y] = k.split(",").map(Number);
      const terr = terrainAt(x, y);
      const score = -Math.abs(x - nearest.x) - Math.abs(y - nearest.y) + terr.def * 0.7 + terr.avoid / 40 - (terr.burn ? 4 : 0);
      if (score > bestScore) { bestScore = score; bestTile = { x, y }; }
    }
    if (bestTile.x !== foe.x || bestTile.y !== foe.y) {
      await animateMove(foe, pathTo(reach, bestTile.x, bestTile.y));
      log(`${foe.name} advances through the ${terrainAt(foe.x, foe.y).name.toLowerCase()}.`);
    }
  }
  B.busy = false;
}

/* ---------- win / lose ---------- */
function checkEnd() {
  if (B.over) return true;
  const obj = B.map.objective.kind;
  const boiler = B.units.find((u) => u.kind === "boiler");
  const pell = B.units.find((u) => u.kind === "escort");
  if (boiler && boiler.hp <= 0) { loseBattle("The boiler bursts in a white roar. The line goes dark."); return true; }
  if (pell && pell.hp <= 0) { loseBattle("Pell falls in the mire, and the gate stays shut forever."); return true; }
  if (heroesAlive().length === 0) { loseBattle("The Emberline Company is scattered into the ash."); return true; }
  if (obj === "boss" && !foesAlive().some((f) => f.boss)) { winBattle("The bell cracks. The Warden kneels in the cinders, and the peat-fire dims."); return true; }
  if (foesAlive().length === 0 && (obj === "rout" || obj === "defend" || obj === "survive" || obj === "seize" || obj === "escort")) {
    winBattle("The last Covenant raider flees into the smoke. The line holds!");
    return true;
  }
  return false;
}
function persistHeroes() {
  for (const u of B.units.filter((v) => v.kind === "hero")) {
    camp.heroes[u.id].level = u.level;
    camp.heroes[u.id].xp = u.xp;
  }
}
function winBattle(text) {
  if (B.over) return;
  B.over = true;
  persistHeroes();
  const reward = Math.round(B.map.reward * ET.DIFFICULTY[camp.difficulty].goldMul);
  camp.gold += reward;
  camp.score += 500 + Math.max(0, 12 - B.turn) * 40;
  if (!camp.cleared.includes(B.map.id)) camp.cleared.push(B.map.id);
  camp.unlocked = Math.max(camp.unlocked, Math.min(ET.MAPS.length, B.mapIndex + 2));
  if (!B.heroFell) grantFeat("flawless");
  if (camp.gold >= 400) grantFeat("rich");
  if (camp.cleared.length >= ET.MAPS.length) grantFeat("campaign");
  save();
  ET.sound.play("win");
  log(`Victory! +${reward} gold.`, "gold");
  refresh();
  const finale = camp.cleared.length >= ET.MAPS.length;
  showOverlay(`
    <h2>${finale ? "THE LINE HOLDS" : "VICTORY"}</h2>
    <p class="tagline">${text}</p>
    <div class="title-counts">
      <div><b>${B.turn}</b>turns</div>
      <div><b>+${reward}</b>gold earned</div>
      <div><b>${camp.score}</b>company score</div>
      <div><b>${camp.feats.length}/${ET.FEATS.length}</b>feats</div>
    </div>
    ${finale ? `<div class="feats">${ET.FEATS.map((f) => `${camp.feats.includes(f.id) ? "★" : "☆"} <b>${f.name}</b> — ${f.text}`).join("<br>")}</div>
    <p class="tagline">Six maps cleared, five heroes standing in the cinder-light. The last steam line runs again.</p>` : ""}
    <div class="menu-col">
      ${B.mapIndex + 1 < ET.MAPS.length ? `<button class="primary" data-act="next">Next map: ${ET.MAPS[B.mapIndex + 1].name}</button>` : ""}
      <button data-act="campaign">Campaign map &amp; refit shop</button>
      <button data-act="replay">Replay this map</button>
    </div>`);
}
function loseBattle(text) {
  if (B.over) return;
  B.over = true;
  persistHeroes();
  save();
  ET.sound.play("lose");
  log("Defeat.", "bad");
  refresh();
  showOverlay(`
    <h2>THE LINE BREAKS</h2>
    <p class="tagline">${text}</p>
    <p>Turn ${B.turn} of ${B.map.name}. ${camp.permadeath ? "Fallen heroes stay fallen." : "Casual mode: your heroes will be patched up."}</p>
    <div class="menu-col">
      <button class="primary" data-act="replay">Try this map again</button>
      <button data-act="campaign">Campaign map &amp; refit shop</button>
    </div>`);
}

/* ---------- side panel and log ---------- */
function log(text, cls) {
  const box = $("log");
  const div = document.createElement("div");
  if (cls) div.className = cls;
  div.textContent = text;
  box.appendChild(div);
  while (box.children.length > 70) box.removeChild(box.firstChild);
  box.scrollTop = box.scrollHeight;
}
function refresh() {
  $("top-stats").innerHTML =
    `<span class="stat-chip">Turn <b>${B.turn}</b></span>` +
    `<span class="stat-chip">Gold <b>${camp.gold}</b></span>` +
    `<span class="stat-chip">Potions <b>${camp.potions}</b></span>` +
    `<span class="stat-chip">Score <b>${camp.score}</b></span>` +
    `<span class="stat-chip">Feats <b>${camp.feats.length}/${ET.FEATS.length}</b></span>`;
  const banner = $("phase-banner");
  banner.textContent = B.over ? "BATTLE OVER" : B.phase === "player" ? `PLAYER PHASE · TURN ${B.turn}` : `ENEMY PHASE · TURN ${B.turn}`;
  banner.className = B.phase === "enemy" && !B.over ? "enemy" : "";
  banner.id = "phase-banner";
  $("btn-endturn").disabled = B.phase !== "player" || B.busy || B.over;
  /* objective marker */
  B.objectiveTile = null;
  if (B.map) {
    if (B.map.objective.kind === "seize") {
      outer: for (let y = 0; y < B.map.rows; y++) for (let x = 0; x < B.map.cols; x++)
        if (B.map.grid[y][x] === "T") { B.objectiveTile = { x, y }; break outer; }
    } else if (B.map.objective.kind === "escort") {
      outer2: for (let y = 0; y < B.map.rows; y++) for (let x = 0; x < B.map.cols; x++)
        if (B.map.grid[y][x] === "X") { B.objectiveTile = { x, y }; break outer2; }
    } else if (B.map.boiler) B.objectiveTile = { x: B.map.boiler.x, y: B.map.boiler.y };
  }
  renderUnitPanel();
  renderRoster();
}
function statBox(label, value) { return `<div>${label}<b>${value}</b></div>`; }
function renderUnitPanel() {
  const u = B.selected;
  const row = $("action-row");
  row.innerHTML = "";
  if (!u) {
    $("unit-name").textContent = "No unit selected";
    $("unit-sub").textContent = B.phase === "player" ? "Select a hero to move, or click a foe to inspect it." : "The Ashen Covenant is moving…";
    $("unit-hpfill").style.width = "0%";
    $("unit-hptext").textContent = "";
    $("unit-stats").innerHTML = "";
    $("unit-ability").innerHTML = B.map ? `<b>Terrain:</b> woods +20 avoid, cinder rise +2 def, mire is slow, rails are fast, burning peat hurts. Hover a tile with the cursor to inspect it.` : "";
    return;
  }
  const terr = terrainAt(u.x, u.y);
  $("unit-name").textContent = u.kind === "hero" ? `${u.name} · Lv ${u.level}` : u.name;
  $("unit-sub").textContent = `${u.role} — on ${terr.name}${terr.def ? ` (+${terr.def} def)` : ""}${terr.avoid ? ` (+${terr.avoid} avoid)` : ""}`;
  const frac = clamp(u.hp / u.maxHp, 0, 1);
  $("unit-hpfill").style.width = `${frac * 100}%`;
  $("unit-hpfill").className = frac <= 0.35 ? "low" : "";
  $("unit-hpfill").id = "unit-hpfill";
  $("unit-hptext").textContent = `HP ${u.hp} / ${u.maxHp}${u.shield ? ` · Shield ${u.shield}` : ""}${u.burn ? " · BURNING" : ""}${u.stun ? " · STUNNED" : ""}`;
  $("unit-stats").innerHTML =
    statBox("ATK", u.atk) + statBox("DEF", u.def) + statBox("SPD", u.spd) + statBox("SKL", u.skl) +
    statBox("MOV", u.mov) + statBox("Range", u.range[0] === u.range[1] ? u.range[0] : `${u.range[0]}–${u.range[1]}`) +
    statBox("Weapon", u.weapon.split(" ")[0]) + statBox(u.kind === "hero" ? "XP" : "Gold", u.kind === "hero" ? `${u.xp}/100` : (u.goldValue || 0));
  $("unit-ability").innerHTML = u.ability
    ? `<b>${u.ability.name}</b> ${u.cd > 0 ? `(ready in ${u.cd} turn${u.cd > 1 ? "s" : ""})` : "(ready)"} — ${u.ability.text}<br><i>${u.bio || ""}</i>`
    : (u.boss ? "<b>Station Bell:</b> every 3rd turn, heroes within 2 tiles take 4 damage." :
       u.healer ? "<b>Pyre Mend:</b> heals wounded Covenant allies for 10 HP." :
       u.fly ? "<b>Smoke-born:</b> flies over mire, woods and basalt alike." : "");
  if (B.phase !== "player" || B.over || B.busy || u.side !== "hero" || u.acted) return;
  const addBtn = (label, fn, primary, disabled) => {
    const b = document.createElement("button");
    b.type = "button"; b.textContent = label;
    if (primary) b.className = "primary";
    b.disabled = !!disabled;
    b.addEventListener("click", fn);
    row.appendChild(b);
    return b;
  };
  if (B.mode === "moved") {
    if (u.atk > 0) addBtn("⚔ Attack", () => {
      B.mode = "attack";
      B.attackTiles = tilesInRange(u, u.range, "foe");
      if (!B.attackTiles.size) { log("No foe in weapon range."); B.mode = "moved"; B.attackTiles = null; }
      else log(`Choose a target in red (range ${u.range[0]}–${u.range[1]}).`);
      refresh();
    }, true);
    if (u.ability) addBtn(`✦ ${u.ability.name}`, async () => {
      const ab = u.ability;
      if (ab.kind === "slam" || ab.kind === "dash") {
        B.busy = true;
        await useAbility(u, u);
        B.busy = false;
        if (!B.over) maybeAutoEnd();
        refresh();
      } else {
        B.mode = "ability";
        B.abilityTiles = tilesInRange(u, [ab.kind === "heal" ? 0 : 1, ab.range], ab.kind === "heal" ? "hero" : "foe");
        if (!B.abilityTiles.size) { log("No valid target for that ability."); B.mode = "moved"; B.abilityTiles = null; }
        refresh();
      }
    }, false, u.cd > 0);
    if (B.map.grid[u.y][u.x] === "T" && B.map.objective.kind === "seize")
      addBtn("⚑ Seize the Tower", () => { u.acted = true; winBattle("Wren throws the signal arm wide. Down the valley, answering lamps bloom like slow stars."); }, true);
    addBtn(`🧪 Potion (${camp.potions})`, () => {
      if (camp.potions <= 0 || u.hp >= u.maxHp) return;
      camp.potions--;
      u.hp = Math.min(u.maxHp, u.hp + 12);
      floater(u, "+12 HP", "#b7e07a", true);
      ET.sound.play("heal");
      log(`${u.name} drinks a peat-tonic potion (+12 HP).`, "good");
      save();
      finishAction(u);
    }, false, camp.potions <= 0 || u.hp >= u.maxHp);
    addBtn("Wait", () => finishAction(u));
    if (B.undoFrom && (B.undoFrom.x !== u.x || B.undoFrom.y !== u.y))
      addBtn("↩ Undo Move", () => {
        u.x = B.undoFrom.x; u.y = B.undoFrom.y;
        B.mode = "select"; B.moveTiles = reachable(u); B.undoFrom = null;
        log(`${u.name} steps back. Move undone.`);
        refresh();
      });
  } else if (B.mode === "attack" || B.mode === "ability") {
    addBtn("← Back", () => {
      B.mode = "moved"; B.attackTiles = null; B.abilityTiles = null; B.pendingTarget = null;
      $("forecast-panel").hidden = true;
      refresh();
    });
  }
}
function renderRoster() {
  const list = $("roster");
  list.innerHTML = "";
  const ordered = [...B.units].filter((u) => u.hp > 0)
    .sort((a, b) => (a.side === b.side ? b.spd - a.spd : a.side === "hero" ? -1 : 1));
  for (const u of ordered) {
    const li = document.createElement("li");
    li.className = `${u.side === "foe" ? "foe" : ""} ${u.acted && u.side === "hero" ? "acted" : ""}`;
    li.innerHTML = `<span>${u.side === "hero" ? "◆" : "◇"} ${u.name}${u.kind === "hero" ? ` Lv${u.level}` : ""}${u.acted && u.side === "hero" && u.kind !== "boiler" ? " ✓" : ""}</span><span class="hp">${u.hp}/${u.maxHp}</span>`;
    li.addEventListener("click", () => { if (!B.busy) selectUnit(u); });
    list.appendChild(li);
  }
}
function showForecast(att, def) {
  const f = forecast(att, def);
  $("forecast-body").innerHTML =
    `<div class="vs"><span><b>${att.name}</b><br>${att.weapon}</span>` +
    `<span><span class="num">${f.dmg}</span> dmg · <span class="num">${f.hit}%</span> hit · <span class="num">${f.crit}%</span> crit</span></div>` +
    `<div class="vs"><span><b>${def.name}</b> (${def.hp} HP, ${terrainAt(def.x, def.y).name})</span>` +
    `<span>${f.dmg >= def.hp ? "<span class='num'>LETHAL</span>" : `leaves ${def.hp - f.dmg} HP`}</span></div>` +
    (f.counter
      ? `<div class="vs counter"><span>Counterattack</span><span>${f.counter.dmg} dmg · ${f.counter.hit}% hit</span></div>`
      : `<div class="vs"><span>Counterattack</span><span>none — out of range</span></div>`);
  $("forecast-panel").hidden = false;
}

/* ---------- overlays: title, campaign, shop, help ---------- */
function showOverlay(html) {
  $("overlay-body").innerHTML = html;
  $("overlay").hidden = false;
  for (const btn of $("overlay-body").querySelectorAll("[data-act]")) {
    btn.addEventListener("click", () => overlayAction(btn.dataset.act, btn.dataset.arg));
  }
}
function hideOverlay() { $("overlay").hidden = true; }
let shopHero = "wren";
function overlayAction(act, arg) {
  ET.sound.play("select");
  if (act === "continue") { hideOverlay(); if (!B.map) showCampaign(); }
  else if (act === "new") {
    const keepDiff = camp.difficulty, keepPerma = camp.permadeath;
    camp = freshCampaign();
    camp.difficulty = keepDiff; camp.permadeath = keepPerma; camp.started = true;
    save(); showCampaign();
  }
  else if (act === "campaign") showCampaign();
  else if (act === "help") showHelp();
  else if (act === "title") showTitle();
  else if (act === "map") { camp.started = true; save(); startBattle(Number(arg)); }
  else if (act === "next") startBattle(B.mapIndex + 1);
  else if (act === "replay") startBattle(B.mapIndex);
  else if (act === "diff") { camp.difficulty = arg; save(); if (!$("overlay").hidden) showCampaignOrTitle(); refresh(); }
  else if (act === "perma") { camp.permadeath = !camp.permadeath; save(); showCampaignOrTitle(); }
  else if (act === "shop-hero") { shopHero = arg; showCampaign(); }
  else if (act === "buy") buyItem(arg);
  else if (act === "close") hideOverlay();
}
function showCampaignOrTitle() {
  if ($("overlay-body").querySelector(".map-grid")) showCampaign(); else showTitle();
}
function buyItem(item) {
  const prices = { potion: 40, tonic: 90, whetstone: 120 };
  if (camp.gold < prices[item]) { ET.sound.play("miss"); return; }
  camp.gold -= prices[item];
  if (item === "potion") camp.potions++;
  if (item === "tonic") camp.heroes[shopHero].bonusHp += 2;
  if (item === "whetstone") camp.heroes[shopHero].bonusAtk += 1;
  if (camp.gold >= 400) grantFeat("rich");
  ET.sound.play("coin");
  save();
  showCampaign();
  refresh();
}
function settingsRow() {
  const diffs = Object.entries(ET.DIFFICULTY).map(([id, d]) =>
    `<button data-act="diff" data-arg="${id}" class="${camp.difficulty === id ? "selected" : ""}">${d.name}</button>`).join("");
  return `<div class="toggle-row"><span>Difficulty:</span>${diffs}
    <button data-act="perma" class="${camp.permadeath ? "selected" : ""}">Permadeath: ${camp.permadeath ? "ON" : "OFF (casual)"}</button></div>`;
}
function showTitle() {
  showOverlay(`
    <h1>EMBERLINE</h1>
    <h2 style="letter-spacing:8px">T A C T I C S</h2>
    <p class="tagline">The peat is burning, the Covenant is ringing its bell, and one steam line
    still runs through the mire. Five named heroes hold it — or nobody does.</p>
    <div class="title-counts">
      <div><b>6</b>campaign maps</div>
      <div><b>5</b>named heroes</div>
      <div><b>6</b>enemy kinds</div>
      <div><b>6</b>objectives</div>
      <div><b>1</b>boiler to defend</div>
    </div>
    ${settingsRow()}
    <div class="menu-col">
      ${camp.started ? `<button class="primary" data-act="campaign">Continue — ${camp.cleared.length}/6 maps cleared, ${camp.gold} gold</button>` : ""}
      <button class="${camp.started ? "" : "primary"}" data-act="new">${camp.started ? "New campaign (erases save)" : "Begin the campaign"}</button>
      <button data-act="help">How to play</button>
    </div>
    <p class="tagline" style="font-size:13.5px">Rout · defend the boiler 8 turns · seize the signal tower ·
    escort Pell · survive the cinders · silence the Warden. Progress saves in your browser.</p>`);
}
function showCampaign() {
  const cards = ET.MAPS.map((m, i) => {
    const locked = i >= camp.unlocked;
    const cleared = camp.cleared.includes(m.id);
    return `<div class="map-card ${locked ? "locked" : ""} ${cleared ? "cleared" : ""}">
      <h3>${cleared ? "★ " : ""}${m.name}</h3>
      <p>${m.intro}</p>
      <p class="obj">${m.objective.text}</p>
      <p>${m.cols}×${m.rows} grid · ${m.foes.length} foes · reward ${m.reward} gold</p>
      <button data-act="map" data-arg="${i}" ${locked ? "disabled" : ""} class="${cleared ? "" : "primary"}">
        ${locked ? "🔒 Locked" : cleared ? "Replay map" : "Deploy the Company"}</button>
    </div>`;
  }).join("");
  const heroes = ET.HEROES.map((h) => {
    const s = camp.heroes[h.id];
    return `<button class="hero-chip ${s.dead ? "dead" : ""} ${shopHero === h.id ? "selected" : ""}" data-act="shop-hero" data-arg="${h.id}">
      <b>${h.name}</b>${h.role} · Lv ${s.level}${s.dead ? " · FALLEN" : ""}<br>
      ${h.ability.name}${s.bonusHp ? ` · +${s.bonusHp} HP` : ""}${s.bonusAtk ? ` · +${s.bonusAtk} ATK` : ""}</button>`;
  }).join("");
  const shopName = ET.HEROES.find((h) => h.id === shopHero).name;
  showOverlay(`
    <h2>THE EMBERLINE CAMPAIGN</h2>
    <p class="tagline">Gold <b>${camp.gold}</b> · Potions <b>${camp.potions}</b> · Score <b>${camp.score}</b> ·
    Feats <b>${camp.feats.length}/${ET.FEATS.length}</b> — ${ET.FEATS.map((f) => `${camp.feats.includes(f.id) ? "★" : "☆"} ${f.name}`).join(" · ")}</p>
    <div class="map-grid">${cards}</div>
    <h2 style="font-size:19px">Refit Shop — upgrades go to ${shopName} (click a hero)</h2>
    <div class="hero-strip">${heroes}</div>
    <div class="shop-grid">
      <div class="shop-card"><h3>Peat-Tonic Potion</h3><p>Heal 12 HP in battle. You carry ${camp.potions}.</p>
        <button data-act="buy" data-arg="potion" ${camp.gold < 40 ? "disabled" : ""}>Buy — 40 gold</button></div>
      <div class="shop-card"><h3>Iron Tonic</h3><p>${shopName} gains +2 max HP, forever.</p>
        <button data-act="buy" data-arg="tonic" ${camp.gold < 90 ? "disabled" : ""}>Buy — 90 gold</button></div>
      <div class="shop-card"><h3>Signal Whetstone</h3><p>${shopName} gains +1 ATK, forever.</p>
        <button data-act="buy" data-arg="whetstone" ${camp.gold < 120 ? "disabled" : ""}>Buy — 120 gold</button></div>
    </div>
    ${settingsRow()}
    <div class="menu-col"><button data-act="title">Back to title</button></div>`);
}
function showHelp() {
  showOverlay(`
    <h2>HOW TO PLAY</h2>
    <div class="help-cols">
      <div><b>Your phase.</b> Click a hero (or Tab to cycle), click a blue tile to move,
      then Attack, use their named Ability, drink a Potion, or Wait. Undo Move steps back
      before you act. Space or End Turn hands over to the Covenant.</div>
      <div><b>Forecast first.</b> Choosing a target shows exact damage, hit %, crit % and the
      counterattack before you commit. Woods give +20 avoid, a cinder rise +2 def and
      +10 hit, mire costs 3 to cross, rails are fast, burning peat deals 3 a turn.</div>
      <div><b>The five heroes.</b> Wren stuns with Signal Flare, Bram slams and shields,
      Sable bombs groups and sets them burning, Odile heals, Fenn acts twice with
      Second Wind. Abilities have cooldowns; heroes level up and keep XP between maps.</div>
      <div><b>The Covenant.</b> Thralls swarm, archers shoot from range 2–3, hounds run far,
      wraiths fly, acolytes heal their flock, and the Warden rings his bell every third
      turn. Watch the roster: it is the turn order, heroes first.</div>
      <div><b>Objectives differ.</b> Rout, defend the boiler 8 turns, seize the tower,
      escort Pell to the gate, survive 6 turns, kill the Warden. The gold ring marks
      the objective tile.</div>
      <div><b>Between maps.</b> Spend gold in the refit shop, pick Ember / The Line /
      Inferno difficulty, and toggle permadeath if you are feeling brave. Keys:
      WASD/arrows, Enter, Tab, Space, Esc. Touch works too.</div>
    </div>
    <div class="menu-col">
      <button class="primary" data-act="${B.map && !B.over ? "close" : "campaign"}">${B.map && !B.over ? "Back to battle" : "To the campaign map"}</button>
    </div>`);
}

/* ---------- input ---------- */
const canvas = $("board");
canvas.addEventListener("click", (ev) => {
  if (!B.map) return;
  const rect = canvas.getBoundingClientRect();
  const px = (ev.clientX - rect.left) * (canvas.width / rect.width);
  const py = (ev.clientY - rect.top) * (canvas.height / rect.height);
  const tile = ET.render.tileAt(B.map, px, py);
  if (tile) onTile(tile.x, tile.y);
});
canvas.addEventListener("mousemove", (ev) => {
  if (!B.map || B.busy) return;
  const rect = canvas.getBoundingClientRect();
  const tile = ET.render.tileAt(B.map,
    (ev.clientX - rect.left) * (canvas.width / rect.width),
    (ev.clientY - rect.top) * (canvas.height / rect.height));
  if (tile) B.cursor = tile;
});
document.addEventListener("keydown", (ev) => {
  if (!$("overlay").hidden) { if (ev.key === "Escape" && B.map && !B.over) hideOverlay(); return; }
  if (!B.map || B.busy) return;
  const k = ev.key.toLowerCase();
  const moves = { arrowup: [0, -1], w: [0, -1], arrowdown: [0, 1], s: [0, 1],
                  arrowleft: [-1, 0], a: [-1, 0], arrowright: [1, 0], d: [1, 0] };
  if (moves[k]) {
    ev.preventDefault();
    B.cursor = { x: clamp(B.cursor.x + moves[k][0], 0, B.map.cols - 1),
                 y: clamp(B.cursor.y + moves[k][1], 0, B.map.rows - 1) };
    const u = unitAt(B.cursor.x, B.cursor.y);
    if (u && B.mode !== "attack" && B.mode !== "ability" && B.mode !== "moved") selectUnit(u);
    else refresh();
  } else if (k === "enter") { ev.preventDefault(); onTile(B.cursor.x, B.cursor.y); }
  else if (k === "tab") {
    ev.preventDefault();
    const ready = B.units.filter((u) => u.side === "hero" && u.hp > 0 && u.mov > 0 && !u.acted);
    if (ready.length) {
      const idx = ready.indexOf(B.selected);
      selectUnit(ready[(idx + 1) % ready.length]);
    }
  } else if (k === " ") { ev.preventDefault(); endPlayerTurn(); }
  else if (k === "escape") {
    if (B.mode === "attack" || B.mode === "ability") {
      B.mode = "moved"; B.attackTiles = null; B.abilityTiles = null; B.pendingTarget = null;
      $("forecast-panel").hidden = true;
    } else if (B.mode === "select" || B.mode === "inspect") clearSelection();
    refresh();
  }
});
$("btn-endturn").addEventListener("click", () => endPlayerTurn());
$("btn-help").addEventListener("click", showHelp);
$("btn-campaign").addEventListener("click", showCampaign);
$("btn-sound").addEventListener("click", (ev) => {
  ev.target.textContent = `Sound: ${ET.sound.toggle() ? "On" : "Off"}`;
});
$("btn-cancel-attack").addEventListener("click", () => {
  B.pendingTarget = null;
  $("forecast-panel").hidden = true;
  refresh();
});
$("btn-confirm-attack").addEventListener("click", async () => {
  if (!B.selected || !B.pendingTarget || B.busy) return;
  const att = B.selected, def = B.pendingTarget;
  $("forecast-panel").hidden = true;
  B.attackTiles = null; B.pendingTarget = null; B.busy = true;
  refresh();
  await resolveAttack(att, def);
  B.busy = false;
  if (att.hp > 0) att.acted = true;
  clearSelection();
  refresh();
  if (!checkEnd()) maybeAutoEnd();
});

/* ---------- screenshot staging (?shot=cover|battle|panel|campaign) ---------- */
function stageShot(kind) {
  camp = freshCampaign();
  camp.started = true;
  if (kind === "campaign") {
    camp.unlocked = 3; camp.cleared = ["m1", "m2"]; camp.gold = 340; camp.potions = 4;
    camp.heroes.wren.level = 3; camp.heroes.bram.level = 2;
    startBattle(0);
    showCampaign();
    return;
  }
  if (kind === "battle") {
    startBattle(1);
    B.turn = 4;
    const hurt = { wren: 17, bram: 24, sable: 19, odile: 15, fenn: 20 };
    for (const u of B.units) if (hurt[u.id]) u.hp = hurt[u.id];
    const boiler = B.units.find((u) => u.kind === "boiler");
    if (boiler) boiler.hp = 22;
    log("Turn 4 — the Covenant presses the boiler from the east.", "bad");
    log("Bram holds the rail bed. Wren, take the rise and shoot.", "good");
    selectUnit(B.units.find((u) => u.id === "wren"));
    return;
  }
  if (kind === "panel") {
    startBattle(5);
    B.turn = 3;
    const sable = B.units.find((u) => u.id === "sable");
    const warden = B.units.find((u) => u.boss);
    sable.x = 5; sable.y = 3; sable.level = 4; sable.xp = 64;
    sable.atk = 14; sable.def = 4; sable.maxHp = 28; sable.hp = 28;
    warden.hp = 31;
    log("Sable lines up a cinder flask on the Warden himself.", "gold");
    B.selected = sable; B.mode = "attack";
    B.attackTiles = tilesInRange(sable, sable.range, "foe");
    B.pendingTarget = warden;
    B.cursor = { x: warden.x, y: warden.y };
    showForecast(sable, warden);
    refresh();
    return;
  }
  /* cover: title over a staged first map */
  startBattle(0);
  const bram = B.units.find((u) => u.id === "bram");
  selectUnit(bram);
  showTitle();
}

/* ---------- boot ---------- */
const ctx = canvas.getContext("2d");
function frame(time) {
  ET.render.draw(ctx, B, time);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
const shot = new URLSearchParams(location.search).get("shot");
if (shot) stageShot(shot);
else {
  startBattle(Math.min(camp.unlocked - 1, ET.MAPS.length - 1));
  showTitle();
}
refresh();
