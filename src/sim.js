/*
 * NEON BREACH — deterministic simulation core.
 *
 * This file has zero dependencies and zero rendering code. The same file runs
 * in the browser (window.FPSSim) and in Node (require) for tests / replay
 * verification. Given the same seed and the same per-tick inputs, step()
 * always produces the same state, so a recorded run can be re-simulated and
 * checked against a hash (see tools/verify.js).
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.FPSSim = api;
})(typeof self !== 'undefined' ? self : globalThis, function () {
  'use strict';

  const TICK = 1 / 60;
  const ARENA = 22; // playable square is [-ARENA, ARENA] on x and z
  const EYE = 1.62;

  // Obstacles: axis-aligned boxes. x/z = centre, w/d = footprint, h = height.
  // The renderer builds exactly these boxes, so what you see is what collides.
  const OBSTACLES = [
    // central reactor block (with a gap on each side)
    { x: 0, z: 0, w: 6, d: 2.4, h: 3.2, type: 'reactor' },
    { x: 0, z: -6.5, w: 2.4, d: 5, h: 3.2, type: 'reactor' },
    { x: 0, z: 6.5, w: 2.4, d: 5, h: 3.2, type: 'reactor' },
    // pillars
    { x: -10, z: -10, w: 1.6, d: 1.6, h: 5, type: 'pillar' },
    { x: 10, z: -10, w: 1.6, d: 1.6, h: 5, type: 'pillar' },
    { x: -10, z: 10, w: 1.6, d: 1.6, h: 5, type: 'pillar' },
    { x: 10, z: 10, w: 1.6, d: 1.6, h: 5, type: 'pillar' },
    { x: -16, z: 0, w: 1.6, d: 1.6, h: 5, type: 'pillar' },
    { x: 16, z: 0, w: 1.6, d: 1.6, h: 5, type: 'pillar' },
    // cover walls
    { x: -7, z: -15, w: 6, d: 0.8, h: 1.35, type: 'cover' },
    { x: 7, z: 15, w: 6, d: 0.8, h: 1.35, type: 'cover' },
    { x: -15, z: 7, w: 0.8, d: 6, h: 1.35, type: 'cover' },
    { x: 15, z: -7, w: 0.8, d: 6, h: 1.35, type: 'cover' },
    // crates (low cover you can shoot over)
    { x: -5, z: 5, w: 1.5, d: 1.5, h: 1.0, type: 'crate' },
    { x: 5, z: -5, w: 1.5, d: 1.5, h: 1.0, type: 'crate' },
    { x: -13, z: -5, w: 1.5, d: 1.5, h: 1.0, type: 'crate' },
    { x: 13, z: 5, w: 1.5, d: 1.5, h: 1.0, type: 'crate' },
    { x: -5, z: -13, w: 1.5, d: 1.5, h: 1.0, type: 'crate' },
    { x: 5, z: 13, w: 1.5, d: 1.5, h: 1.0, type: 'crate' },
    { x: 18, z: 14, w: 2.2, d: 2.2, h: 1.6, type: 'crate' },
    { x: -18, z: -14, w: 2.2, d: 2.2, h: 1.6, type: 'crate' },
  ];

  const SPAWN_GATES = [
    { x: -19, z: -19 }, { x: 19, z: -19 }, { x: -19, z: 19 }, { x: 19, z: 19 },
    { x: 0, z: -19 }, { x: 0, z: 19 }, { x: -19, z: 0 }, { x: 19, z: 0 },
  ];

  const WEAPONS = {
    rifle: { name: 'VK-7 脉冲步枪', damage: 34, critMul: 2.2, interval: 7, mag: 30, reserve: 240, reloadTicks: 95, spread: 0.011, auto: true, range: 90, pellets: 1 },
    shotgun: { name: 'M870 破门霰弹', damage: 12, critMul: 1.8, interval: 50, mag: 6, reserve: 48, reloadTicks: 150, spread: 0.05, auto: false, range: 42, pellets: 8 },
    pistol: { name: 'P9 侧臂', damage: 28, critMul: 2.6, interval: 13, mag: 12, reserve: 120, reloadTicks: 70, spread: 0.006, auto: false, range: 70, pellets: 1 },
  };

  const DIFFICULTY = {
    easy: { name: '简单', hp: 0.72, dmg: 0.6, score: 0.8 },
    normal: { name: '普通', hp: 1, dmg: 1, score: 1 },
    hard: { name: '地狱', hp: 1.35, dmg: 1.45, score: 1.6 },
  };

  const JUMP_PADS = [{ x: -14, z: 14 }, { x: 14, z: -14 }];

  // Roguelite upgrade pool: after each cleared wave the player picks 1 of 3.
  const UPGRADES = [
    { id: 'damage', name: '超频弹头', desc: '全部武器伤害 +15%' },
    { id: 'fireRate', name: '射速过载', desc: '射速 +12%' },
    { id: 'vitality', name: '纳米修复', desc: '生命上限 +25 并回复 50' },
    { id: 'speed', name: '疾行伺服', desc: '移动速度 +10%' },
    { id: 'mag', name: '扩容弹匣', desc: '弹匣容量 +35% 并装满' },
    { id: 'crit', name: '弱点解析', desc: '暴击倍率 +0.5' },
    { id: 'dash', name: '相位冷却', desc: '冲刺冷却 -35%' },
    { id: 'grenade', name: '爆破专家', desc: '手雷 +2，手雷伤害 +40%' },
    { id: 'armor', name: '复合装甲', desc: '护甲上限 +30 并补满' },
  ];

  const ENEMY_TYPES = {
    drone:   { hp: 68,  speed: 2.25, radius: 0.55, cy: 1.38, melee: 9,  score: 100, ranged: true },
    stinger: { hp: 38,  speed: 3.55, radius: 0.42, cy: 1.62, melee: 7,  score: 150, ranged: false },
    brute:   { hp: 240, speed: 1.35, radius: 0.85, cy: 1.12, melee: 20, score: 300, ranged: false },
    exploder:{ hp: 36,  speed: 3.95, radius: 0.42, cy: 0.92, melee: 0,  score: 175, ranged: false, exploder: true },
    sniper:  { hp: 58,  speed: 1.95, radius: 0.5,  cy: 1.78, melee: 6,  score: 250, ranged: false, sniper: true },
    boss:    { hp: 1650,speed: 1.12, radius: 1.35, cy: 1.55, melee: 32, score: 2500, ranged: false, boss: true },
  };

  function waveComposition(wave) {
    const list = [];
    if (wave % 5 === 0) list.push('boss');
    const drones = 3 + wave * 2;
    const stingers = wave >= 2 ? (wave - 1) * 2 : 0;
    const exploders = wave >= 2 ? wave : 0;
    const brutes = wave >= 3 ? Math.floor((wave - 1) / 2) : 0;
    const snipers = wave >= 4 ? Math.floor(wave / 2) : 0;
    for (let i = 0; i < drones; i++) list.push('drone');
    for (let i = 0; i < stingers; i++) list.push('stinger');
    for (let i = 0; i < exploders; i++) list.push('exploder');
    for (let i = 0; i < brutes; i++) list.push('brute');
    for (let i = 0; i < snipers; i++) list.push('sniper');
    return list;
  }

  function effectiveMag(state, weapon) {
    return Math.round(WEAPONS[weapon].mag * state.mods.mag);
  }

  // mulberry32 — small deterministic PRNG, state kept inside the game state.
  function rngNext(state) {
    state.rng = (state.rng + 0x6D2B79F5) >>> 0;
    let t = state.rng;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  function createGame(seed, difficulty) {
    const state = {
      seed: seed >>> 0,
      difficulty: DIFFICULTY[difficulty] ? difficulty : 'normal',
      rng: seed >>> 0,
      tick: 0,
      phase: 'playing', // playing | intermission | upgrade | dead
      wave: 0,
      intermission: 0,
      spawnQueue: [],
      spawnTimer: 0,
      player: {
        x: 0, z: 16, y: 0, vy: 0, yaw: 0, pitch: 0,
        hp: 100, maxHp: 100, armor: 50, maxArmor: 50, radius: 0.45,
        grenades: 3, grenadeCd: 0,
        dashCd: 0, dashTicks: 0, dashDirX: 0, dashDirZ: -1,
        slideTicks: 0, slideCd: 0, slideDirX: 0, slideDirZ: -1,
        invulnTicks: 0, powerRapid: 0, powerDouble: 0,
        weapon: 'rifle',
        ammo: { rifle: { mag: WEAPONS.rifle.mag, reserve: WEAPONS.rifle.reserve },
                shotgun: { mag: WEAPONS.shotgun.mag, reserve: WEAPONS.shotgun.reserve },
                pistol: { mag: WEAPONS.pistol.mag, reserve: WEAPONS.pistol.reserve } },
        cooldown: 0, reload: 0, lastHurtTick: -9999, sprinting: false, ads: false, moving: false,
      },
      enemies: [],
      bolts: [],   // enemy projectiles
      grenades: [],
      pickups: [],
      mods: { damage: 1, fireRate: 1, speed: 1, mag: 1, critBonus: 0, dashCdMul: 1, grenadeDamage: 1 },
      combo: { chain: 0, timer: 0, max: 0 },
      upgradeChoices: null,
      pellets: 0, pelletHits: 0,
      nextId: 1,
      score: 0, kills: 0, headshots: 0, shots: 0, hits: 0,
      events: [],
    };
    startWave(state, 1);
    return state;
  }

  function startWave(state, wave) {
    state.wave = wave;
    state.phase = 'playing';
    state.spawnQueue = waveComposition(wave);
    state.spawnTimer = 0;
    state.events.push({ type: 'waveStart', wave });
  }

  function spawnEnemy(state, kind) {
    const p = state.player;
    let gate = SPAWN_GATES[0], best = -1;
    for (let i = 0; i < 4; i++) {
      const g = SPAWN_GATES[Math.floor(rngNext(state) * SPAWN_GATES.length)];
      const d = (g.x - p.x) ** 2 + (g.z - p.z) ** 2;
      if (d > best) { best = d; gate = g; }
    }
    const t = ENEMY_TYPES[kind];
    const hpMul = (1 + (state.wave - 1) * 0.12) * DIFFICULTY[state.difficulty].hp * (kind === 'boss' ? 1 + (state.wave / 5 - 1) * 0.55 : 1);
    state.enemies.push({
      id: state.nextId++, kind,
      x: gate.x + (rngNext(state) - 0.5) * 2,
      z: gate.z + (rngNext(state) - 0.5) * 2,
      hp: Math.round(t.hp * hpMul), maxHp: Math.round(t.hp * hpMul),
      phase: rngNext(state) * Math.PI * 2,
      attackCd: 30, shootCd: 120 + Math.floor(rngNext(state) * 90),
      flash: 0, fuse: -1, telegraph: 0, snipeCd: 200 + Math.floor(rngNext(state) * 120),
      burstCd: 300, phaseFlags: 0,
    });
    state.events.push({ type: 'spawn', x: gate.x, z: gate.z, kind });
    if (kind === 'boss') state.events.push({ type: 'bossSpawn', wave: state.wave });
  }

  function collides(x, z, r) {
    if (x < -ARENA + r || x > ARENA - r || z < -ARENA + r || z > ARENA - r) return true;
    for (const o of OBSTACLES) {
      if (Math.abs(x - o.x) < o.w / 2 + r && Math.abs(z - o.z) < o.d / 2 + r) return true;
    }
    return false;
  }

  // Move a circle with axis separation so it slides along walls.
  function moveCircle(ent, dx, dz, r) {
    if (!collides(ent.x + dx, ent.z, r)) ent.x += dx;
    if (!collides(ent.x, ent.z + dz, r)) ent.z += dz;
  }

  function segmentBlocked(x1, z1, x2, z2) {
    for (const o of OBSTACLES) {
      if (o.h < 1.5) continue; // low cover does not block sight at eye height
      const minX = o.x - o.w / 2, maxX = o.x + o.w / 2;
      const minZ = o.z - o.d / 2, maxZ = o.z + o.d / 2;
      const dx = x2 - x1, dz = z2 - z1;
      let t0 = 0, t1 = 1;
      if (Math.abs(dx) < 1e-9) { if (x1 < minX || x1 > maxX) continue; }
      else {
        let ta = (minX - x1) / dx, tb = (maxX - x1) / dx;
        if (ta > tb) [ta, tb] = [tb, ta];
        t0 = Math.max(t0, ta); t1 = Math.min(t1, tb);
        if (t0 > t1) continue;
      }
      if (Math.abs(dz) < 1e-9) { if (z1 < minZ || z1 > maxZ) continue; }
      else {
        let ta = (minZ - z1) / dz, tb = (maxZ - z1) / dz;
        if (ta > tb) [ta, tb] = [tb, ta];
        t0 = Math.max(t0, ta); t1 = Math.min(t1, tb);
        if (t0 > t1) continue;
      }
      return true;
    }
    return false;
  }

  // 3D ray vs AABB (slab method). Returns distance or Infinity.
  function rayBox(ox, oy, oz, dx, dy, dz, o) {
    const min = [o.x - o.w / 2, 0, o.z - o.d / 2];
    const max = [o.x + o.w / 2, o.h, o.z + o.d / 2];
    const org = [ox, oy, oz], dir = [dx, dy, dz];
    let tmin = 0, tmax = Infinity;
    for (let i = 0; i < 3; i++) {
      if (Math.abs(dir[i]) < 1e-9) {
        if (org[i] < min[i] || org[i] > max[i]) return Infinity;
      } else {
        let ta = (min[i] - org[i]) / dir[i], tb = (max[i] - org[i]) / dir[i];
        if (ta > tb) [ta, tb] = [tb, ta];
        tmin = Math.max(tmin, ta); tmax = Math.min(tmax, tb);
        if (tmin > tmax) return Infinity;
      }
    }
    return tmin;
  }

  function raySphere(ox, oy, oz, dx, dy, dz, cx, cy, cz, r) {
    const lx = cx - ox, ly = cy - oy, lz = cz - oz;
    const tca = lx * dx + ly * dy + lz * dz;
    if (tca < 0) return Infinity;
    const d2 = lx * lx + ly * ly + lz * lz - tca * tca;
    if (d2 > r * r) return Infinity;
    return tca - Math.sqrt(r * r - d2);
  }

  function damagePlayer(state, amount, fromX, fromZ) {
    const p = state.player;
    if (state.phase === 'dead' || p.invulnTicks > 0) return;
    amount = amount * DIFFICULTY[state.difficulty].dmg;
    const absorbed = Math.min(p.armor, amount * 0.6);
    p.armor -= absorbed;
    p.hp -= (amount - absorbed);
    p.lastHurtTick = state.tick;
    state.events.push({ type: 'playerHurt', amount, fromX, fromZ });
    if (p.hp <= 0) {
      p.hp = 0;
      state.phase = 'dead';
      state.events.push({ type: 'playerDead', score: state.score, wave: state.wave });
    }
  }

  function fireWeapon(state) {
    const p = state.player;
    const w = WEAPONS[p.weapon];
    const ammo = p.ammo[p.weapon];
    if (ammo.mag <= 0) {
      state.events.push({ type: 'emptyClick' });
      p.cooldown = 18;
      if (ammo.reserve > 0) startReload(state);
      return;
    }
    ammo.mag--;
    const rapidMul = p.powerRapid > 0 ? 1.9 : 1;
    p.cooldown = Math.max(2, Math.round(w.interval / state.mods.fireRate / rapidMul));
    state.shots++;

    const pellets = w.pellets || 1;
    for (let pellet = 0; pellet < pellets; pellet++) {
      state.pellets++;
      let spread = w.spread * (p.ads ? 0.35 : 1) * (p.moving ? 1.7 : 1) * (p.sprinting ? 2.4 : 1);
      if (pellets > 1) spread = w.spread * (p.ads ? 0.55 : 1);
      const yaw = p.yaw + (rngNext(state) - 0.5) * 2 * spread;
      const pitch = p.pitch + (rngNext(state) - 0.5) * 2 * spread;
      const cp = Math.cos(pitch);
      const dx = -Math.sin(yaw) * cp, dy = Math.sin(pitch), dz = -Math.cos(yaw) * cp;
      const ox = p.x, oy = EYE + p.y, oz = p.z;

      let wallDist = w.range;
      for (const o of OBSTACLES) wallDist = Math.min(wallDist, rayBox(ox, oy, oz, dx, dy, dz, o));

      let best = null, bestDist = wallDist, crit = false;
      for (const e of state.enemies) {
        if (e.dead) continue;
        const t = ENEMY_TYPES[e.kind];
        const d = raySphere(ox, oy, oz, dx, dy, dz, e.x, t.cy, e.z, t.radius);
        if (d < bestDist) {
          const eyeD = raySphere(ox, oy, oz, dx, dy, dz, e.x, t.cy + 0.08, e.z, t.radius * 0.42);
          best = e; bestDist = d; crit = eyeD !== Infinity;
        }
      }

      const endDist = Math.min(bestDist, wallDist);
      state.events.push({
        type: 'shot', weapon: p.weapon, primary: pellet === 0,
        x: ox + dx * endDist, y: oy + dy * endDist, z: oz + dz * endDist,
        hitWall: !best && wallDist < w.range,
      });

      if (best) {
        state.hits++;
        state.pelletHits++;
        const falloff = bestDist > 26 ? Math.max(0.55, 1 - (bestDist - 26) * 0.012) : 1;
        const dmg = Math.max(1, Math.round(
          w.damage * state.mods.damage * (p.powerDouble > 0 ? 2 : 1) * falloff *
          (crit ? w.critMul + state.mods.critBonus : 1)));
        best.hp -= dmg;
        best.flash = 6;
        if (crit) state.headshots++;
        state.events.push({ type: 'hitEnemy', id: best.id, damage: dmg, crit, x: best.x, z: best.z, cy: ENEMY_TYPES[best.kind].cy });
        if (best.hp <= 0 && !best.dead) killEnemy(state, best, crit);
      }
    }
  }

  function explode(state, x, y, z, radius, maxDamage, hurtPlayerAmount) {
    state.events.push({ type: 'explosion', x, y, z, radius });
    for (const e of state.enemies) {
      if (e.dead) continue;
      const t = ENEMY_TYPES[e.kind];
      const d = Math.hypot(e.x - x, t.cy - y, e.z - z);
      if (d < radius + t.radius) {
        const dmg = Math.round(maxDamage * Math.max(0.18, 1 - d / (radius + t.radius)));
        e.hp -= dmg;
        e.flash = 6;
        state.events.push({ type: 'hitEnemy', id: e.id, damage: dmg, crit: false, x: e.x, z: e.z, cy: t.cy });
        if (e.hp <= 0 && !e.dead) killEnemy(state, e, false);
      }
    }
    const p = state.player;
    const pd = Math.hypot(p.x - x, (EYE + p.y) - y, p.z - z);
    if (hurtPlayerAmount > 0 && pd < radius) {
      damagePlayer(state, hurtPlayerAmount * Math.max(0.15, 1 - pd / radius), x, z);
    }
  }

  function killEnemy(state, e, crit) {
    const t = ENEMY_TYPES[e.kind];
    state.kills++;
    const combo = state.combo;
    combo.chain = combo.timer > 0 ? combo.chain + 1 : 1;
    combo.timer = 240;
    combo.max = Math.max(combo.max, combo.chain);
    const mult = Math.min(2, 1 + (combo.chain - 1) * 0.1);
    const gained = Math.round((t.score + (crit ? 50 : 0)) * mult * DIFFICULTY[state.difficulty].score);
    state.score += gained;
    state.events.push({ type: 'kill', id: e.id, kind: e.kind, x: e.x, z: e.z, cy: t.cy, crit, gained, combo: combo.chain, mult });
    e.dead = true;
    const roll = rngNext(state);
    if (roll < 0.14) state.pickups.push({ id: state.nextId++, kind: 'health', x: e.x, z: e.z, ttl: 60 * 20 });
    else if (roll < 0.30) state.pickups.push({ id: state.nextId++, kind: 'ammo', x: e.x, z: e.z, ttl: 60 * 20 });
    else if (roll < 0.38) state.pickups.push({ id: state.nextId++, kind: 'armor', x: e.x, z: e.z, ttl: 60 * 20 });
    else if (roll < 0.43) state.pickups.push({ id: state.nextId++, kind: 'rapid', x: e.x, z: e.z, ttl: 60 * 20 });
    else if (roll < 0.48) state.pickups.push({ id: state.nextId++, kind: 'double', x: e.x, z: e.z, ttl: 60 * 20 });
  }

  function startReload(state) {
    const p = state.player;
    const w = WEAPONS[p.weapon];
    const ammo = p.ammo[p.weapon];
    if (p.reload > 0 || ammo.mag >= effectiveMag(state, p.weapon) || ammo.reserve <= 0) return;
    p.reload = w.reloadTicks;
    state.events.push({ type: 'reloadStart', weapon: p.weapon });
  }

  function applyUpgrade(state, id) {
    const p = state.player, m = state.mods;
    if (id === 'damage') m.damage *= 1.15;
    else if (id === 'fireRate') m.fireRate *= 1.12;
    else if (id === 'vitality') { p.maxHp += 25; p.hp = Math.min(p.maxHp, p.hp + 50); }
    else if (id === 'speed') m.speed *= 1.10;
    else if (id === 'mag') {
      m.mag *= 1.35;
      for (const key of Object.keys(p.ammo)) p.ammo[key].mag = effectiveMag(state, key);
    }
    else if (id === 'crit') m.critBonus += 0.5;
    else if (id === 'dash') m.dashCdMul *= 0.65;
    else if (id === 'grenade') { p.grenades += 2; m.grenadeDamage *= 1.4; }
    else if (id === 'armor') { p.maxArmor += 30; p.armor = p.maxArmor; }
    state.events.push({ type: 'upgradeChosen', id });
  }

  function offerUpgrades(state) {
    const pool = UPGRADES.slice();
    const choices = [];
    for (let i = 0; i < 3; i++) {
      choices.push(pool.splice(Math.floor(rngNext(state) * pool.length), 1)[0]);
    }
    state.upgradeChoices = choices;
    state.events.push({ type: 'upgradeOffer', choices: choices.map(c => c.id) });
  }

  function step(state, input) {
    state.events.length = 0;
    if (state.phase === 'dead') { state.tick++; return state; }
    const p = state.player;
    state.tick++;

    // --- upgrade choice pauses the action (roguelite between-wave decision) ---
    if (state.phase === 'upgrade') {
      if (typeof input.yaw === 'number') p.yaw = input.yaw;
      if (typeof input.pitch === 'number') p.pitch = Math.max(-1.45, Math.min(1.45, input.pitch));
      const idx = input.upgradeChoice;
      if (typeof idx === 'number' && state.upgradeChoices && state.upgradeChoices[idx]) {
        applyUpgrade(state, state.upgradeChoices[idx].id);
        state.upgradeChoices = null;
        state.phase = 'intermission';
        state.intermission = 150;
      }
      return state;
    }

    // --- look ---
    if (typeof input.yaw === 'number') p.yaw = input.yaw;
    if (typeof input.pitch === 'number') p.pitch = Math.max(-1.45, Math.min(1.45, input.pitch));
    p.ads = !!input.ads;

    // --- timers ---
    if (p.dashCd > 0) p.dashCd--;
    if (p.slideCd > 0) p.slideCd--;
    if (p.grenadeCd > 0) p.grenadeCd--;
    if (p.invulnTicks > 0) p.invulnTicks--;
    if (p.powerRapid > 0) p.powerRapid--;
    if (p.powerDouble > 0) p.powerDouble--;
    if (state.combo.timer > 0 && --state.combo.timer === 0) state.combo.chain = 0;

    // --- weapon switch / reload ---
    if (input.weapon && WEAPONS[input.weapon] && input.weapon !== p.weapon && p.reload === 0) {
      p.weapon = input.weapon;
      p.cooldown = Math.max(p.cooldown, 16);
      state.events.push({ type: 'weaponSwitch', weapon: p.weapon });
    }
    if (input.reload) startReload(state);
    if (p.reload > 0) {
      p.reload--;
      if (p.reload === 0) {
        const ammo = p.ammo[p.weapon];
        const take = Math.min(effectiveMag(state, p.weapon) - ammo.mag, ammo.reserve);
        ammo.mag += take; ammo.reserve -= take;
        state.events.push({ type: 'reloadDone', weapon: p.weapon });
      }
    }
    if (p.cooldown > 0) p.cooldown--;

    // --- move (walk / sprint / slide / dash) ---
    const f = (input.forward ? 1 : 0) - (input.back ? 1 : 0);
    const s = (input.right ? 1 : 0) - (input.left ? 1 : 0);
    p.moving = f !== 0 || s !== 0;
    p.sprinting = !!input.sprint && f > 0 && !p.ads && p.slideTicks === 0;
    const sin = Math.sin(p.yaw), cos = Math.cos(p.yaw);
    let wishX = -sin, wishZ = -cos;
    if (p.moving) {
      const len = Math.hypot(f, s);
      wishX = (-sin * f + cos * s) / len;
      wishZ = (-cos * f - sin * s) / len;
    }
    if (input.dash && p.dashCd === 0 && p.dashTicks === 0) {
      p.dashTicks = 12;
      p.dashCd = Math.round(175 * state.mods.dashCdMul);
      p.invulnTicks = Math.max(p.invulnTicks, 16);
      p.dashDirX = wishX; p.dashDirZ = wishZ;
      p.slideTicks = 0;
      state.events.push({ type: 'dash' });
    }
    if (input.slide && p.moving && p.y === 0 && p.slideCd === 0 && p.slideTicks === 0 && p.dashTicks === 0) {
      p.slideTicks = 40;
      p.slideCd = 85;
      p.slideDirX = wishX; p.slideDirZ = wishZ;
      state.events.push({ type: 'slide' });
    }
    let speed = (p.ads ? 2.6 : p.sprinting ? 7.6 : 5.3) * state.mods.speed;
    if (p.dashTicks > 0) {
      p.dashTicks--;
      moveCircle(p, p.dashDirX * 16.5 * TICK, p.dashDirZ * 16.5 * TICK, p.radius);
      p.moving = true;
    } else if (p.slideTicks > 0) {
      const slideSpeed = 11 * (0.45 + 0.55 * p.slideTicks / 40) * state.mods.speed;
      p.slideTicks--;
      moveCircle(p, p.slideDirX * slideSpeed * TICK, p.slideDirZ * slideSpeed * TICK, p.radius);
      p.moving = true;
    } else if (p.moving) {
      moveCircle(p, wishX * speed * TICK, wishZ * speed * TICK, p.radius);
    }
    // jump / gravity / jump pads
    if (input.jump && p.y === 0) p.vy = 6.6;
    if (p.y === 0) {
      for (const pad of JUMP_PADS) {
        if (Math.hypot(p.x - pad.x, p.z - pad.z) < 1.25) {
          p.vy = 11.8;
          state.events.push({ type: 'jumpPad', x: pad.x, z: pad.z });
          break;
        }
      }
    }
    if (p.y > 0 || p.vy > 0) {
      p.y += p.vy * TICK;
      p.vy -= 19 * TICK;
      if (p.y <= 0) { p.y = 0; p.vy = 0; state.events.push({ type: 'land' }); }
    }

    // --- fire / grenade ---
    if (input.fire && p.cooldown === 0 && p.reload === 0 && !p.sprinting) fireWeapon(state);
    if (input.grenade && p.grenades > 0 && p.grenadeCd === 0) {
      p.grenades--;
      p.grenadeCd = 45;
      const cp = Math.cos(p.pitch + 0.14);
      const dx = -Math.sin(p.yaw) * cp, dy = Math.sin(p.pitch + 0.14), dz = -Math.cos(p.yaw) * cp;
      state.grenades.push({
        id: state.nextId++, x: p.x, y: EYE + p.y, z: p.z,
        vx: dx * 17, vy: dy * 17 + 2.2, vz: dz * 17, fuse: 115,
      });
      state.events.push({ type: 'grenadeThrow' });
    }

    // --- health regen after 5s without damage ---
    if (state.tick - p.lastHurtTick > 300 && p.hp > 0 && p.hp < p.maxHp) {
      p.hp = Math.min(p.maxHp, p.hp + 14 * TICK);
    }

    // --- spawning / wave flow ---
    if (state.phase === 'intermission') {
      if (--state.intermission <= 0) startWave(state, state.wave + 1);
    } else if (state.spawnQueue.length > 0) {
      if (state.enemies.length < 10 && --state.spawnTimer <= 0) {
        spawnEnemy(state, state.spawnQueue.shift());
        state.spawnTimer = 48;
      }
    } else if (state.enemies.length === 0 && state.phase === 'playing') {
      state.score += Math.round(250 * DIFFICULTY[state.difficulty].score);
      p.armor = Math.min(p.maxArmor, p.armor + 25);
      p.grenades = Math.min(5, p.grenades + 1);
      state.events.push({ type: 'waveClear', wave: state.wave });
      state.phase = 'upgrade';
      offerUpgrades(state);
    }

    // --- enemies ---
    for (const e of state.enemies) {
      if (e.dead) continue;
      const t = ENEMY_TYPES[e.kind];
      if (e.flash > 0) e.flash--;
      const dx = p.x - e.x, dz = p.z - e.z;
      const dist = Math.hypot(dx, dz) || 0.001;
      const ux = dx / dist, uz = dz / dist;
      const strafe = Math.sin(state.tick * 0.03 + e.phase) * (dist > 4 && dist < 16 ? 0.55 : 0.12);
      let mx = ux + -uz * strafe, mz = uz + ux * strafe;
      if (t.sniper) {
        // keep long range: back off when rushed, close in when too far
        if (dist < 13) { mx = -ux + -uz * strafe; mz = -uz + ux * strafe; }
        else if (dist > 22) { mx = ux; mz = uz; }
        else { mx = -uz * Math.sign(strafe || 1); mz = ux * Math.sign(strafe || 1); }
      }
      const ml = Math.hypot(mx, mz) || 1;
      const stopAt = t.radius + p.radius + 0.55;
      const bossSpeedMul = t.boss && e.hp < e.maxHp * 0.35 ? 1.45 : 1;
      if (dist > stopAt || t.sniper) {
        moveCircle(e, mx / ml * t.speed * bossSpeedMul * TICK, mz / ml * t.speed * bossSpeedMul * TICK, t.radius * 0.8);
      }
      for (const o of state.enemies) {
        if (o === e || o.dead) continue;
        const sx = e.x - o.x, sz = e.z - o.z;
        const sd = Math.hypot(sx, sz);
        const min = t.radius + ENEMY_TYPES[o.kind].radius;
        if (sd > 0.001 && sd < min) moveCircle(e, sx / sd * (min - sd) * 0.5, sz / sd * (min - sd) * 0.5, t.radius * 0.8);
      }
      // exploder: arm the fuse up close, then detonate
      if (t.exploder) {
        if (e.fuse < 0 && dist < 2.7) { e.fuse = 34; state.events.push({ type: 'exploderArm', id: e.id }); }
        if (e.fuse >= 0) {
          if (e.fuse % 8 === 0) state.events.push({ type: 'exploderBeep', id: e.id, x: e.x, z: e.z });
          if (--e.fuse < 0) {
            e.dead = true;
            explode(state, e.x, t.cy, e.z, 4.4, 0, 42);
            continue;
          }
        }
      }
      // melee
      if (e.attackCd > 0) e.attackCd--;
      if (!t.exploder && dist < stopAt + 0.5 && e.attackCd === 0) {
        e.attackCd = 55;
        damagePlayer(state, t.melee, e.x, e.z);
      }
      // drone ranged bolt
      if (t.ranged) {
        if (e.shootCd > 0) e.shootCd--;
        if (e.shootCd === 0 && dist > 5 && dist < 19 && !segmentBlocked(e.x, e.z, p.x, p.z)) {
          e.shootCd = 170 + Math.floor(rngNext(state) * 70);
          const ty = EYE + p.y - 0.15;
          const vx = dx, vy = ty - t.cy, vz = dz;
          const vl = Math.hypot(vx, vy, vz) || 1;
          const bs = 13;
          state.bolts.push({ id: state.nextId++, x: e.x, y: t.cy, z: e.z, vx: vx / vl * bs, vy: vy / vl * bs, vz: vz / vl * bs, ttl: 240 });
          state.events.push({ type: 'enemyShoot', x: e.x, z: e.z });
        }
      }
      // sniper: telegraphed laser, then a near-instant shot you must break
      if (t.sniper) {
        if (e.telegraph > 0) {
          if (--e.telegraph === 0) {
            e.snipeCd = 230 + Math.floor(rngNext(state) * 80);
            const blocked = segmentBlocked(e.x, e.z, p.x, p.z);
            const hit = !blocked && dist < 32 && p.invulnTicks === 0;
            state.events.push({ type: 'sniperShot', x: e.x, y: t.cy, z: e.z, hit });
            if (hit) damagePlayer(state, 25, e.x, e.z);
          }
        } else if (e.snipeCd > 0) {
          e.snipeCd--;
        } else if (dist > 8 && dist < 30 && !segmentBlocked(e.x, e.z, p.x, p.z)) {
          e.telegraph = 55;
          state.events.push({ type: 'sniperTelegraph', id: e.id, x: e.x, z: e.z });
        }
      }
      // boss: radial bolt bursts + minion calls at phase thresholds
      if (t.boss) {
        if (e.burstCd > 0) e.burstCd--;
        if (e.burstCd === 0 && dist < 26) {
          e.burstCd = e.hp < e.maxHp * 0.35 ? 190 : 270;
          const n = 12;
          for (let i = 0; i < n; i++) {
            const a = (i / n) * Math.PI * 2 + state.tick * 0.01;
            state.bolts.push({
              id: state.nextId++, x: e.x, y: t.cy, z: e.z,
              vx: Math.cos(a) * 10.5, vy: -0.4, vz: Math.sin(a) * 10.5, ttl: 220,
            });
          }
          state.events.push({ type: 'bossBurst', x: e.x, z: e.z });
        }
        const frac = e.hp / e.maxHp;
        const stage = frac < 0.35 ? 2 : frac < 0.68 ? 1 : 0;
        if (stage > e.phaseFlags) {
          e.phaseFlags = stage;
          for (let i = 0; i < 3; i++) state.spawnQueue.push(i === 0 ? 'exploder' : 'drone');
          state.events.push({ type: 'bossPhase', stage, x: e.x, z: e.z });
        }
      }
    }
    state.enemies = state.enemies.filter(e => !e.dead);

    // --- grenades ---
    for (const g of state.grenades) {
      g.vy -= 17 * TICK;
      g.x += g.vx * TICK; g.y += g.vy * TICK; g.z += g.vz * TICK;
      if (g.y < 0.14) { g.y = 0.14; g.vy = Math.abs(g.vy) * 0.42; g.vx *= 0.72; g.vz *= 0.72; }
      if (Math.abs(g.x) > ARENA - 0.2) { g.x = Math.sign(g.x) * (ARENA - 0.2); g.vx *= -0.5; }
      if (Math.abs(g.z) > ARENA - 0.2) { g.z = Math.sign(g.z) * (ARENA - 0.2); g.vz *= -0.5; }
      for (const o of OBSTACLES) {
        if (Math.abs(g.x - o.x) < o.w / 2 && Math.abs(g.z - o.z) < o.d / 2 && g.y < o.h) {
          g.y = o.h + 0.14; g.vy = Math.abs(g.vy) * 0.35; g.vx *= 0.7; g.vz *= 0.7;
        }
      }
      if (--g.fuse <= 0) {
        g.done = true;
        explode(state, g.x, g.y, g.z, 5.6, 165 * state.mods.grenadeDamage, 30);
      }
    }
    state.grenades = state.grenades.filter(g => !g.done);
    state.enemies = state.enemies.filter(e => !e.dead);

    // --- bolts ---
    for (const b of state.bolts) {
      b.x += b.vx * TICK; b.y += b.vy * TICK; b.z += b.vz * TICK; b.ttl--;
      const pd = Math.hypot(b.x - p.x, b.y - (EYE + p.y - 0.2), b.z - p.z);
      if (pd < 0.55) { b.ttl = 0; damagePlayer(state, 11, b.x - b.vx, b.z - b.vz); }
      else if (b.y < 0.05 || Math.abs(b.x) > ARENA || Math.abs(b.z) > ARENA) b.ttl = 0;
      else {
        for (const o of OBSTACLES) {
          if (Math.abs(b.x - o.x) < o.w / 2 && Math.abs(b.z - o.z) < o.d / 2 && b.y < o.h) { b.ttl = 0; break; }
        }
      }
    }
    state.bolts = state.bolts.filter(b => b.ttl > 0);

    // --- pickups ---
    for (const pk of state.pickups) {
      pk.ttl--;
      if (Math.hypot(pk.x - p.x, pk.z - p.z) < 1.15) {
        let used = true;
        if (pk.kind === 'health') { if (p.hp >= p.maxHp) used = false; else p.hp = Math.min(p.maxHp, p.hp + 40); }
        if (pk.kind === 'armor') { if (p.armor >= p.maxArmor) used = false; else p.armor = Math.min(p.maxArmor, p.armor + 50); }
        if (pk.kind === 'ammo') { p.ammo.rifle.reserve += 70; p.ammo.shotgun.reserve += 10; p.ammo.pistol.reserve += 28; }
        if (pk.kind === 'rapid') p.powerRapid = 600;
        if (pk.kind === 'double') p.powerDouble = 600;
        if (used) { pk.ttl = 0; state.events.push({ type: 'pickup', kind: pk.kind }); }
      }
    }
    state.pickups = state.pickups.filter(pk => pk.ttl > 0);

    return state;
  }

  function hashState(state) {
    const parts = [
      state.tick, state.wave, state.score, state.kills, state.shots, state.hits,
      Math.round(state.player.x * 1000), Math.round(state.player.z * 1000),
      Math.round(state.player.hp * 10), Math.round(state.player.yaw * 1000),
      state.player.ammo.rifle.mag, state.player.ammo.rifle.reserve,
      state.player.grenades, state.combo.max, Math.round(state.mods.damage * 1000),
      state.enemies.length,
    ];
    for (const e of state.enemies) {
      parts.push(e.id, Math.round(e.x * 100), Math.round(e.z * 100), e.hp);
    }
    let h = 0x811c9dc5;
    const str = parts.join(',');
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 0x01000193) >>> 0;
    }
    return h.toString(16).padStart(8, '0');
  }

  // Re-simulate a recorded run: inputs is an array of per-tick input objects.
  function replay(seed, inputs, difficulty) {
    const state = createGame(seed, difficulty);
    for (const input of inputs) step(state, input);
    return {
      hash: hashState(state),
      tick: state.tick, wave: state.wave, score: state.score,
      kills: state.kills, headshots: state.headshots,
      shots: state.shots, hits: state.hits,
      hp: Math.round(state.player.hp), phase: state.phase, maxCombo: state.combo.max, pellets: state.pellets, pelletHits: state.pelletHits,
    };
  }

  return {
    TICK, ARENA, EYE, OBSTACLES, SPAWN_GATES, WEAPONS, ENEMY_TYPES, DIFFICULTY, JUMP_PADS, UPGRADES, effectiveMag,
    waveComposition, createGame, step, hashState, replay,
    collides, segmentBlocked,
  };
});
