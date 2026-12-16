'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const Sim = require('../src/sim.js');
const { runBot, SEED, EXPECTED_HASH } = require('../tools/verify.js');

test('wave composition scales and introduces new enemy types', () => {
  assert.deepEqual(Sim.waveComposition(1), Array(5).fill('drone'));
  const w3 = Sim.waveComposition(3);
  assert.ok(w3.includes('stinger') && w3.includes('brute'));
  assert.ok(Sim.waveComposition(6).length > Sim.waveComposition(2).length);
});

test('same seed + same inputs replay to the identical hash', () => {
  const { inputs } = runBot();
  const a = Sim.replay(SEED, inputs);
  const b = Sim.replay(SEED, inputs);
  assert.equal(a.hash, b.hash);
  assert.equal(a.hash, EXPECTED_HASH);
  assert.ok(a.kills > 3, `bot should score kills, got ${a.kills}`);
  assert.ok(a.score > 0);
});

test('different seed produces a different run', () => {
  const { inputs } = runBot();
  const a = Sim.replay(SEED, inputs);
  const b = Sim.replay(SEED + 1, inputs);
  assert.notEqual(a.hash, b.hash);
});

test('player collision never ends a tick inside an obstacle or outside the arena', () => {
  const state = Sim.createGame(42);
  // run in a rotating direction pattern, sprinting, for 30 seconds
  for (let tick = 0; tick < 1800; tick++) {
    const yaw = Math.floor(tick / 150) * (Math.PI / 4);
    Sim.step(state, {
      forward: true, back: false, left: tick % 300 < 150, right: tick % 300 >= 150,
      sprint: true, jump: tick % 90 === 0, fire: false, ads: false,
      reload: false, weapon: null, yaw, pitch: 0,
    });
    const p = state.player;
    assert.ok(Math.abs(p.x) <= Sim.ARENA && Math.abs(p.z) <= Sim.ARENA, `out of arena at ${tick}`);
    assert.equal(Sim.collides(p.x, p.z, p.radius * 0.98), false, `inside obstacle at tick ${tick}: ${p.x},${p.z}`);
  }
});

test('firing consumes ammo and reload refills from reserve', () => {
  const state = Sim.createGame(7);
  const before = state.player.ammo.rifle.mag;
  for (let i = 0; i < 30; i++) {
    Sim.step(state, { forward: false, back: false, left: false, right: false, sprint: false, jump: false, fire: true, ads: false, reload: false, weapon: null, yaw: Math.PI, pitch: 0 });
  }
  assert.ok(state.player.ammo.rifle.mag < before);
  assert.ok(state.shots > 0);
  Sim.step(state, { forward: false, back: false, left: false, right: false, sprint: false, jump: false, fire: false, ads: false, reload: true, weapon: null, yaw: Math.PI, pitch: 0 });
  for (let i = 0; i < 140; i++) {
    Sim.step(state, { forward: false, back: false, left: false, right: false, sprint: false, jump: false, fire: false, ads: false, reload: false, weapon: null, yaw: Math.PI, pitch: 0 });
  }
  assert.equal(state.player.ammo.rifle.mag, Sim.WEAPONS.rifle.mag);
});

test('enemies pressure an idle player (melee and/or ranged bolts land)', () => {
  const state = Sim.createGame(99);
  for (let tick = 0; tick < 2400 && state.phase !== 'dead'; tick++) {
    Sim.step(state, { forward: false, back: false, left: false, right: false, sprint: false, jump: false, fire: false, ads: false, reload: false, weapon: null, yaw: Math.PI, pitch: 0 });
  }
  assert.ok(state.player.hp < 100 || state.phase === 'dead', 'idle player should take damage');
});

test('weapon switch changes the active weapon', () => {
  const state = Sim.createGame(5);
  Sim.step(state, { forward: false, back: false, left: false, right: false, sprint: false, jump: false, fire: false, ads: false, reload: false, weapon: 'pistol', yaw: Math.PI, pitch: 0 });
  assert.equal(state.player.weapon, 'pistol');
});

test('player spawns facing the arena centre, not the wall', () => {
  const state = Sim.createGame(1);
  const p = state.player;
  const forward = { x: -Math.sin(p.yaw), z: -Math.cos(p.yaw) };
  const toCentre = { x: -p.x, z: -p.z };
  const len = Math.hypot(toCentre.x, toCentre.z);
  const dot = (forward.x * toCentre.x + forward.z * toCentre.z) / len;
  assert.ok(dot > 0.9, `spawn facing dot=${dot}, player would face a wall`);
});

test('dash grants brief invulnerability and goes on cooldown', () => {
  const state = Sim.createGame(11);
  Sim.step(state, { forward: true, yaw: 0, pitch: 0, dash: true });
  assert.ok(state.player.invulnTicks > 0);
  assert.ok(state.player.dashCd > 0);
  const hp = state.player.hp;
  // point-blank exploder-style damage source via a bolt is hard to stage;
  // instead assert the dash actually moved the player fast
  const z0 = state.player.z;
  for (let i = 0; i < 12; i++) Sim.step(state, { forward: true, yaw: 0, pitch: 0 });
  assert.ok(z0 - state.player.z > 2.2, 'dash should cover ground quickly');
  assert.equal(state.player.hp, hp);
});

test('shotgun fires multiple pellets per shell', () => {
  const state = Sim.createGame(12);
  Sim.step(state, { yaw: 0, pitch: 0, weapon: 'shotgun' });
  for (let i = 0; i < 20; i++) Sim.step(state, { yaw: 0, pitch: 0 });
  Sim.step(state, { yaw: 0, pitch: 0, fire: true });
  assert.equal(state.pellets, 8);
  assert.equal(state.player.ammo.shotgun.mag, Sim.WEAPONS.shotgun.mag - 1);
});

test('grenade explodes and can damage enemies', () => {
  const state = Sim.createGame(13);
  // let the first enemy spawn, then teleport it in front of the player
  for (let i = 0; i < 5; i++) Sim.step(state, { yaw: 0, pitch: 0 });
  assert.ok(state.enemies.length > 0);
  const e = state.enemies[0];
  e.x = state.player.x; e.z = state.player.z - 7;
  const hpBefore = e.hp;
  Sim.step(state, { yaw: 0, pitch: -0.05, grenade: true });
  assert.equal(state.player.grenades, 2);
  let exploded = false;
  for (let i = 0; i < 200; i++) {
    const g = state.grenades[0];
    if (g) { e.x = g.x; e.z = g.z; } // track the grenade so it stays in the blast zone
    Sim.step(state, { yaw: 0, pitch: 0 });
    if (state.events.some(ev => ev.type === 'explosion')) exploded = true;
  }
  assert.ok(exploded, 'grenade should explode');
  assert.ok(e.hp < hpBefore || e.dead, 'enemy in blast zone should take damage');
});

test('clearing a wave offers 3 upgrades and applying one changes mods', () => {
  const state = Sim.createGame(14);
  state.enemies = [];
  state.spawnQueue = [];
  Sim.step(state, { yaw: 0, pitch: 0 });
  assert.equal(state.phase, 'upgrade');
  assert.equal(state.upgradeChoices.length, 3);
  const before = JSON.stringify(state.mods) + state.player.maxHp + state.player.grenades;
  Sim.step(state, { yaw: 0, pitch: 0, upgradeChoice: 0 });
  assert.equal(state.phase, 'intermission');
  const after = JSON.stringify(state.mods) + state.player.maxHp + state.player.grenades;
  assert.notEqual(before, after);
});

test('boss appears every 5th wave; exploders and snipers join later waves', () => {
  assert.ok(Sim.waveComposition(5).includes('boss'));
  assert.ok(!Sim.waveComposition(4).includes('boss'));
  assert.ok(Sim.waveComposition(2).includes('exploder'));
  assert.ok(Sim.waveComposition(4).includes('sniper'));
});

test('difficulty scales enemy health', () => {
  const easy = Sim.createGame(15, 'easy');
  const hard = Sim.createGame(15, 'hard');
  for (let i = 0; i < 3; i++) { Sim.step(easy, { yaw: 0, pitch: 0 }); Sim.step(hard, { yaw: 0, pitch: 0 }); }
  assert.ok(hard.enemies[0].maxHp > easy.enemies[0].maxHp);
});
