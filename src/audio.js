/*
 * NEON BREACH — synthesized audio. Every sound is generated with Web Audio
 * oscillators / filtered noise at runtime; there are no audio files.
 */
(function () {
  'use strict';
  let ctx = null, master = null, ambientNodes = null;

  function ensure() {
    if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return true; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = 0.5;
    const comp = ctx.createDynamicsCompressor();
    master.connect(comp); comp.connect(ctx.destination);
    startAmbient();
    return true;
  }

  function noiseBuffer(seconds) {
    const len = Math.floor(ctx.sampleRate * seconds);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    return buf;
  }
  let sharedNoise = null;

  function burst({ dur = 0.15, freq = 1800, q = 0.7, gain = 0.5, type = 'bandpass', sweepTo = null }) {
    if (!ctx) return;
    if (!sharedNoise) sharedNoise = noiseBuffer(1);
    const src = ctx.createBufferSource(); src.buffer = sharedNoise;
    src.playbackRate.value = 0.9 + Math.random() * 0.2;
    const filter = ctx.createBiquadFilter(); filter.type = type; filter.frequency.value = freq; filter.Q.value = q;
    if (sweepTo) filter.frequency.exponentialRampToValueAtTime(sweepTo, ctx.currentTime + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(gain, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + dur);
    src.connect(filter); filter.connect(g); g.connect(master);
    src.start(); src.stop(ctx.currentTime + dur + 0.02);
  }

  function tone({ freq = 440, dur = 0.15, gain = 0.2, type = 'sine', sweepTo = null, delay = 0 }) {
    if (!ctx) return;
    const t0 = ctx.currentTime + delay;
    const osc = ctx.createOscillator(); osc.type = type; osc.frequency.setValueAtTime(freq, t0);
    if (sweepTo) osc.frequency.exponentialRampToValueAtTime(sweepTo, t0 + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(gain, t0);
    g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
    osc.connect(g); g.connect(master);
    osc.start(t0); osc.stop(t0 + dur + 0.02);
  }

  function startAmbient() {
    // low facility hum + slow filtered noise wash
    const osc = ctx.createOscillator(); osc.type = 'sawtooth'; osc.frequency.value = 55;
    const osc2 = ctx.createOscillator(); osc2.type = 'sine'; osc2.frequency.value = 110.5;
    const filter = ctx.createBiquadFilter(); filter.type = 'lowpass'; filter.frequency.value = 220;
    const g = ctx.createGain(); g.gain.value = 0.035;
    osc.connect(filter); osc2.connect(filter); filter.connect(g); g.connect(master);
    osc.start(); osc2.start();
    ambientNodes = { osc, osc2, g };
  }

  const SFX = {
    shootRifle() {
      burst({ dur: 0.16, freq: 2600, sweepTo: 500, gain: 0.55 });
      tone({ freq: 160, sweepTo: 45, dur: 0.13, gain: 0.5, type: 'triangle' });
      burst({ dur: 0.05, freq: 5200, gain: 0.18, type: 'highpass' });
    },
    shootPistol() {
      burst({ dur: 0.11, freq: 3200, sweepTo: 700, gain: 0.45 });
      tone({ freq: 200, sweepTo: 60, dur: 0.09, gain: 0.35, type: 'triangle' });
    },
    emptyClick() { burst({ dur: 0.04, freq: 2400, gain: 0.16, q: 4 }); },
    reloadStart() {
      burst({ dur: 0.05, freq: 1400, gain: 0.2, q: 3 });
      burst({ dur: 0.05, freq: 900, gain: 0.22, q: 3, });
      tone({ freq: 320, dur: 0.05, gain: 0.08, type: 'square', delay: 0.28 });
    },
    reloadDone() {
      burst({ dur: 0.05, freq: 1800, gain: 0.26, q: 3 });
      tone({ freq: 520, dur: 0.06, gain: 0.1, type: 'square', delay: 0.07 });
    },
    hit(crit) { tone({ freq: crit ? 1560 : 1180, dur: 0.06, gain: 0.14, type: 'square' }); },
    kill() {
      burst({ dur: 0.4, freq: 900, sweepTo: 120, gain: 0.5, type: 'lowpass' });
      tone({ freq: 220, sweepTo: 38, dur: 0.42, gain: 0.45, type: 'sawtooth' });
      tone({ freq: 880, sweepTo: 1320, dur: 0.12, gain: 0.1, type: 'sine', delay: 0.03 });
    },
    hurt() { tone({ freq: 140, sweepTo: 70, dur: 0.18, gain: 0.4, type: 'sawtooth' }); burst({ dur: 0.12, freq: 500, gain: 0.25, type: 'lowpass' }); },
    enemyShoot() { tone({ freq: 1240, sweepTo: 380, dur: 0.22, gain: 0.12, type: 'sawtooth' }); },
    spawn() { tone({ freq: 300, sweepTo: 900, dur: 0.3, gain: 0.07, type: 'sine' }); },
    pickup() { tone({ freq: 660, dur: 0.09, gain: 0.16 }); tone({ freq: 990, dur: 0.12, gain: 0.16, delay: 0.08 }); },
    waveStart() {
      tone({ freq: 196, dur: 0.35, gain: 0.22, type: 'sawtooth' });
      tone({ freq: 294, dur: 0.35, gain: 0.2, type: 'sawtooth', delay: 0.16 });
      tone({ freq: 392, dur: 0.5, gain: 0.22, type: 'sawtooth', delay: 0.32 });
    },
    waveClear() {
      [523, 659, 784, 1046].forEach((f, i) => tone({ freq: f, dur: 0.28, gain: 0.16, delay: i * 0.11 }));
    },
    land() { burst({ dur: 0.08, freq: 300, gain: 0.18, type: 'lowpass' }); },
    step(sprint) { burst({ dur: 0.05, freq: sprint ? 700 : 520, gain: sprint ? 0.1 : 0.06, type: 'lowpass' }); },
    death() { tone({ freq: 320, sweepTo: 40, dur: 1.4, gain: 0.4, type: 'sawtooth' }); },
    uiClick() { tone({ freq: 880, dur: 0.05, gain: 0.1, type: 'square' }); },
    shootShotgun() {
      burst({ dur: 0.28, freq: 1700, sweepTo: 260, gain: 0.75 });
      tone({ freq: 110, sweepTo: 36, dur: 0.24, gain: 0.65, type: 'triangle' });
    },
    dash() { burst({ dur: 0.22, freq: 700, sweepTo: 2600, gain: 0.22, q: 1.4 }); },
    slide() { burst({ dur: 0.4, freq: 480, sweepTo: 180, gain: 0.2, type: 'lowpass' }); },
    explosion(big) {
      burst({ dur: big ? 0.85 : 0.55, freq: 1000, sweepTo: 70, gain: 0.8, type: 'lowpass' });
      tone({ freq: 130, sweepTo: 30, dur: big ? 0.8 : 0.55, gain: 0.65, type: 'sawtooth' });
    },
    grenadeThrow() { burst({ dur: 0.14, freq: 900, sweepTo: 1800, gain: 0.12, q: 2 }); },
    jumpPad() { tone({ freq: 240, sweepTo: 980, dur: 0.32, gain: 0.22, type: 'sine' }); },
    upgrade() { [660, 880, 1100, 1320].forEach((f, i) => tone({ freq: f, dur: 0.22, gain: 0.15, delay: i * 0.08 })); },
    bossAlarm() {
      for (let i = 0; i < 3; i++) {
        tone({ freq: 392, dur: 0.24, gain: 0.24, type: 'sawtooth', delay: i * 0.42 });
        tone({ freq: 311, dur: 0.24, gain: 0.24, type: 'sawtooth', delay: i * 0.42 + 0.21 });
      }
    },
    sniperWarn() { tone({ freq: 1560, dur: 0.09, gain: 0.13, type: 'square' }); tone({ freq: 1560, dur: 0.09, gain: 0.13, type: 'square', delay: 0.14 }); },
    sniperShot() { burst({ dur: 0.2, freq: 3400, sweepTo: 600, gain: 0.5 }); tone({ freq: 900, sweepTo: 120, dur: 0.24, gain: 0.3, type: 'sawtooth' }); },
    exploderBeep() { tone({ freq: 1900, dur: 0.05, gain: 0.1, type: 'square' }); },
    comboKill(chain) { tone({ freq: 700 + Math.min(chain, 12) * 60, dur: 0.1, gain: 0.12, type: 'square' }); },
  };

  function setMuted(muted) { if (master) master.gain.value = muted ? 0 : 0.5; }
  window.FPSAudio = { ensure, SFX, setMuted };
})();
