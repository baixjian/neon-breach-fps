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
    rifle: { name: 'VK-7 脉冲步枪', damage: 34, critMul: 2.2, interval: 7, mag: 30, reserve: 180, reloadTicks: 95, spread: 0.011, auto: true, range: 90 },
    pistol: { name: 'P9 侧臂', damage: 26, critMul: 2.6, interval: 14, mag: 12, reserve: 96, reloadTicks: 70, spread: 0.006, auto: false, range: 70 },
  };

  const ENEMY_TYPES = {
    drone:   { hp: 68,  speed: 2.25, radius: 0.55, cy: 1.38, melee: 9,  score: 100, ranged: true },
    stinger: { hp: 38,  speed: 3.55, radius: 0.42, cy: 1.62, melee: 7,  score: 150, ranged: false },
    brute:   { hp: 240, speed: 1.35, radius: 0.85, cy: 1.12, melee: 20, score: 300, ranged: false },
  };

  function waveComposition(wave) {
    const list = [];
    const drones = 3 + wave * 2;
    const stingers = wave >= 2 ? (wave - 1) * 2 : 0;
    const brutes = wave >= 3 ? Math.floor((wave - 1) / 2) : 0;
    for (let i = 0; i < drones; i++) list.push('drone');
    for (let i = 0; i < stingers; i++) list.push('stinger');
    for (let i = 0; i < brutes; i++) list.push('brute');
    return list;
  }

  // mulberry32 — small deterministic PRNG, state kept inside the game state.
  function rngNext(state) {
    state.rng = (state.rng + 0x6D2B79F5) >>> 0;
    let t = state.rng;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  function createGame(seed) {
    const state = {
      seed: seed >>> 0,
      rng: seed >>> 0,
      tick: 0,
      phase: 'playing', // playing | intermission | dead
      wave: 0,
      intermission: 0,
      spawnQueue: [],
      spawnTimer: 0,
      player: {
        x: 0, z: 17, y: 0, vy: 0, yaw: Math.PI, pitch: 0,
        hp: 100, maxHp: 100, armor: 50, radius: 0.45,
        weapon: 'rifle',
        ammo: { rifle: { mag: WEAPONS.rifle.mag, reserve: WEAPONS.rifle.reserve },
                pistol: { mag: WEAPONS.pistol.mag, reserve: WEAPONS.pistol.reserve } },
        cooldown: 0, reload: 0, lastHurtTick: -9999, sprinting: false, ads: false, moving: false,
      },
      enemies: [],
      bolts: [],   // enemy projectiles
      pickups: [],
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
    const hpMul = 1 + (state.wave - 1) * 0.12;
    state.enemies.push({
      id: state.nextId++, kind,
      x: gate.x + (rngNext(state) - 0.5) * 2,
      z: gate.z + (rngNext(state) - 0.5) * 2,
      hp: Math.round(t.hp * hpMul), maxHp: Math.round(t.hp * hpMul),
      phase: rngNext(state) * Math.PI * 2,
      attackCd: 30, shootCd: 120 + Math.floor(rngNext(state) * 90),
      flash: 0,
    });
    state.events.push({ type: 'spawn', x: gate.x, z: gate.z });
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
    if (state.phase === 'dead') return;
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
    p.cooldown = w.interval;
    state.shots++;

    let spread = w.spread * (p.ads ? 0.35 : 1) * (p.moving ? 1.7 : 1) * (p.sprinting ? 2.4 : 1);
    const yaw = p.yaw + (rngNext(state) - 0.5) * 2 * spread;
    const pitch = p.pitch + (rngNext(state) - 0.5) * 2 * spread;
    const cp = Math.cos(pitch);
    const dx = -Math.sin(yaw) * cp, dy = Math.sin(pitch), dz = -Math.cos(yaw) * cp;
    const ox = p.x, oy = EYE + p.y, oz = p.z;

    let wallDist = w.range;
    for (const o of OBSTACLES) wallDist = Math.min(wallDist, rayBox(ox, oy, oz, dx, dy, dz, o));

    let best = null, bestDist = wallDist, crit = false;
    for (const e of state.enemies) {
      const t = ENEMY_TYPES[e.kind];
      const d = raySphere(ox, oy, oz, dx, dy, dz, e.x, t.cy, e.z, t.radius);
      if (d < bestDist) {
        // weak point: the glowing eye, a smaller sphere at centre height
        const eyeD = raySphere(ox, oy, oz, dx, dy, dz, e.x, t.cy + 0.08, e.z, t.radius * 0.42);
        best = e; bestDist = d; crit = eyeD !== Infinity;
      }
    }

    const endDist = Math.min(bestDist, wallDist);
    state.events.push({
      type: 'shot', weapon: p.weapon,
      x: ox + dx * endDist, y: oy + dy * endDist, z: oz + dz * endDist,
      hitWall: !best && wallDist < w.range,
    });

    if (best) {
      state.hits++;
      const falloff = bestDist > 26 ? Math.max(0.55, 1 - (bestDist - 26) * 0.012) : 1;
      const dmg = Math.round(w.damage * falloff * (crit ? w.critMul : 1));
      best.hp -= dmg;
      best.flash = 6;
      if (crit) state.headshots++;
      state.events.push({ type: 'hitEnemy', id: best.id, damage: dmg, crit, x: best.x, z: best.z, cy: ENEMY_TYPES[best.kind].cy });
      if (best.hp <= 0) killEnemy(state, best, crit);
    }
  }

  function killEnemy(state, e, crit) {
    const t = ENEMY_TYPES[e.kind];
    state.kills++;
    state.score += t.score + (crit ? 50 : 0);
    state.events.push({ type: 'kill', id: e.id, kind: e.kind, x: e.x, z: e.z, cy: t.cy, crit });
    e.dead = true;
    const roll = rngNext(state);
    if (roll < 0.16) state.pickups.push({ id: state.nextId++, kind: 'health', x: e.x, z: e.z, ttl: 60 * 20 });
    else if (roll < 0.34) state.pickups.push({ id: state.nextId++, kind: 'ammo', x: e.x, z: e.z, ttl: 60 * 20 });
    else if (roll < 0.42) state.pickups.push({ id: state.nextId++, kind: 'armor', x: e.x, z: e.z, ttl: 60 * 20 });
  }

  function startReload(state) {
    const p = state.player;
    const w = WEAPONS[p.weapon];
    const ammo = p.ammo[p.weapon];
    if (p.reload > 0 || ammo.mag >= w.mag || ammo.reserve <= 0) return;
    p.reload = w.reloadTicks;
    state.events.push({ type: 'reloadStart', weapon: p.weapon });
  }

  function step(state, input) {
    state.events.length = 0;
    if (state.phase === 'dead') { state.tick++; return state; }
    const p = state.player;
    state.tick++;

    // --- look ---
    if (typeof input.yaw === 'number') p.yaw = input.yaw;
    if (typeof input.pitch === 'number') p.pitch = Math.max(-1.45, Math.min(1.45, input.pitch));
    p.ads = !!input.ads;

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
        const w = WEAPONS[p.weapon], ammo = p.ammo[p.weapon];
        const take = Math.min(w.mag - ammo.mag, ammo.reserve);
        ammo.mag += take; ammo.reserve -= take;
        state.events.push({ type: 'reloadDone', weapon: p.weapon });
      }
    }
    if (p.cooldown > 0) p.cooldown--;

    // --- move ---
    const f = (input.forward ? 1 : 0) - (input.back ? 1 : 0);
    const s = (input.right ? 1 : 0) - (input.left ? 1 : 0);
    p.moving = f !== 0 || s !== 0;
    p.sprinting = !!input.sprint && f > 0 && !p.ads;
    let speed = p.ads ? 2.6 : p.sprinting ? 7.4 : 5.1;
    if (p.moving) {
      const len = Math.hypot(f, s);
      const sin = Math.sin(p.yaw), cos = Math.cos(p.yaw);
      // forward vector is (-sin yaw, -cos yaw); right is (cos yaw, -sin yaw)
      const dx = (-sin * f + cos * s) / len * speed * TICK;
      const dz = (-cos * f - sin * s) / len * speed * TICK;
      moveCircle(p, dx, dz, p.radius);
    }
    // jump / gravity
    if (input.jump && p.y === 0) p.vy = 6.4;
    if (p.y > 0 || p.vy > 0) {
      p.y += p.vy * TICK;
      p.vy -= 19 * TICK;
      if (p.y <= 0) { p.y = 0; p.vy = 0; state.events.push({ type: 'land' }); }
    }

    // --- fire ---
    if (input.fire && p.cooldown === 0 && p.reload === 0 && !p.sprinting) fireWeapon(state);

    // --- health regen after 5s without damage ---
    if (state.tick - p.lastHurtTick > 300 && p.hp > 0 && p.hp < p.maxHp) {
      p.hp = Math.min(p.maxHp, p.hp + 14 * TICK);
    }

    // --- spawning ---
    if (state.phase === 'intermission') {
      if (--state.intermission <= 0) startWave(state, state.wave + 1);
    } else if (state.spawnQueue.length > 0) {
      if (state.enemies.length < 9 && --state.spawnTimer <= 0) {
        spawnEnemy(state, state.spawnQueue.shift());
        state.spawnTimer = 55;
      }
    } else if (state.enemies.length === 0 && state.phase === 'playing') {
      state.phase = 'intermission';
      state.intermission = 240;
      state.score += 250;
      p.armor = Math.min(50, p.armor + 25);
      state.events.push({ type: 'waveClear', wave: state.wave });
    }

    // --- enemies ---
    for (const e of state.enemies) {
      const t = ENEMY_TYPES[e.kind];
      if (e.flash > 0) e.flash--;
      const dx = p.x - e.x, dz = p.z - e.z;
      const dist = Math.hypot(dx, dz) || 0.001;
      const ux = dx / dist, uz = dz / dist;
      // strafe so they are not trivially predictable, more at mid range
      const strafe = Math.sin(state.tick * 0.03 + e.phase) * (dist > 4 && dist < 16 ? 0.55 : 0.12);
      let mx = ux + -uz * strafe, mz = uz + ux * strafe;
      const ml = Math.hypot(mx, mz) || 1;
      const stopAt = t.radius + p.radius + 0.55;
      if (dist > stopAt) moveCircle(e, mx / ml * t.speed * TICK, mz / ml * t.speed * TICK, t.radius * 0.8);
      // separation
      for (const o of state.enemies) {
        if (o === e) continue;
        const sx = e.x - o.x, sz = e.z - o.z;
        const sd = Math.hypot(sx, sz);
        const min = t.radius + ENEMY_TYPES[o.kind].radius;
        if (sd > 0.001 && sd < min) moveCircle(e, sx / sd * (min - sd) * 0.5, sz / sd * (min - sd) * 0.5, t.radius * 0.8);
      }
      // melee
      if (e.attackCd > 0) e.attackCd--;
      if (dist < stopAt + 0.5 && e.attackCd === 0) {
        e.attackCd = 55;
        damagePlayer(state, t.melee, e.x, e.z);
      }
      // ranged bolt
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
    }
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
      if (Math.hypot(pk.x - p.x, pk.z - p.z) < 1.1) {
        let used = true;
        if (pk.kind === 'health') { if (p.hp >= p.maxHp) used = false; else p.hp = Math.min(p.maxHp, p.hp + 40); }
        if (pk.kind === 'armor') { if (p.armor >= 50) used = false; else p.armor = Math.min(50, p.armor + 50); }
        if (pk.kind === 'ammo') { p.ammo.rifle.reserve += 60; p.ammo.pistol.reserve += 24; }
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
  function replay(seed, inputs) {
    const state = createGame(seed);
    for (const input of inputs) step(state, input);
    return {
      hash: hashState(state),
      tick: state.tick, wave: state.wave, score: state.score,
      kills: state.kills, headshots: state.headshots,
      shots: state.shots, hits: state.hits,
      hp: Math.round(state.player.hp), phase: state.phase,
    };
  }

  return {
    TICK, ARENA, EYE, OBSTACLES, SPAWN_GATES, WEAPONS, ENEMY_TYPES,
    waveComposition, createGame, step, hashState, replay,
    collides, segmentBlocked,
  };
});
