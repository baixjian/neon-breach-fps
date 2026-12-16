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
