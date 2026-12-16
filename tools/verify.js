/*
 * Replay verification: a scripted bot plays 60 seconds of game time against
 * the deterministic core. Anyone can run `node tools/verify.js` and must get
 * exactly the same hash. If the hash differs, the simulation code changed.
 */
'use strict';
const Sim = require('../src/sim.js');

const SEED = 20261216;
const TICKS = 5400; // 90 seconds at 60 ticks/s
// Golden hash for the current simulation code. Update only with a changelog entry.
const EXPECTED_HASH = '10d070c3';

function botInput(state, tick) {
  const p = state.player;
  let target = null, best = Infinity;
  for (const e of state.enemies) {
    const d = Math.hypot(e.x - p.x, e.z - p.z);
    if (d < best) { best = d; target = e; }
  }
  const input = {
    forward: false, back: false, left: false, right: false,
    sprint: false, jump: tick % 240 === 120,
    fire: false, ads: best < 20, reload: false, weapon: null,
    dash: tick % 420 === 200, slide: tick % 540 === 300,
    grenade: tick % 900 === 450 && best < 16,
    upgradeChoice: state.phase === 'upgrade' ? Math.floor(tick / 60) % 3 : null,
    yaw: p.yaw, pitch: 0,
  };
  if (target) {
    const dx = target.x - p.x, dz = target.z - p.z;
    input.yaw = Math.atan2(-dx, -dz);
    input.pitch = Math.atan2(Sim.ENEMY_TYPES[target.kind].cy + 0.08 - Sim.EYE, Math.max(best, 0.1));
    input.forward = best > 13;
    input.back = best < 6.5;
    if (Math.floor(tick / 90) % 2 === 0) input.left = true; else input.right = true;
    input.fire = !Sim.segmentBlocked(p.x, p.z, target.x, target.z);
  } else {
    input.forward = true;
    input.yaw = p.yaw + 0.01;
  }
  if (p.ammo[p.weapon].mag === 0) input.reload = true;
  if (tick === 1100) input.weapon = 'shotgun';
  if (tick === 1700) input.weapon = 'pistol';
  if (tick === 2300) input.weapon = 'rifle';
  return input;
}

function runBot() {
  const state = Sim.createGame(SEED);
  const inputs = [];
  for (let tick = 0; tick < TICKS; tick++) {
    const input = botInput(state, tick);
    inputs.push(input);
    Sim.step(state, input);
  }
  return { state, inputs };
}

if (require.main === module) {
  const { state, inputs } = runBot();
  const replayed = Sim.replay(SEED, inputs);
  const liveHash = Sim.hashState(state);
  console.log('NEON BREACH replay verification');
  console.log(`  seed        ${SEED}`);
  console.log(`  ticks       ${TICKS} (90s of game time)`);
  console.log(`  wave        ${replayed.wave}`);
  console.log(`  score       ${replayed.score}`);
  console.log(`  kills       ${replayed.kills} (weak-point crit hits: ${replayed.headshots})`);
  console.log(`  accuracy    ${replayed.pellets ? Math.round(replayed.pelletHits / replayed.pellets * 100) : 0}% (${replayed.pelletHits}/${replayed.pellets} pellets, ${replayed.shots} trigger pulls)`);
  console.log(`  max combo   x${replayed.maxCombo}`);
  console.log(`  player hp   ${replayed.hp}`);
  console.log(`  live hash   ${liveHash}`);
  console.log(`  replay hash ${replayed.hash}`);
  console.log(`  golden hash ${EXPECTED_HASH}`);
  const ok = liveHash === replayed.hash && replayed.hash === EXPECTED_HASH && replayed.kills > 0;
  console.log(ok ? 'PASS — deterministic replay matches the golden hash.' : 'FAIL — hash mismatch.');
  process.exit(ok ? 0 : 1);
}

module.exports = { botInput, runBot, SEED, TICKS, EXPECTED_HASH };
