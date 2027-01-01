// Synthesised sound: no audio files, no network, and nothing starts until the first click or
// key press (browsers block sound before a gesture). Every call is wrapped so a browser
// without Web Audio, or with sound blocked, simply stays silent.

export function createAudio() {
  let ctx = null;
  let master = null;
  let noiseBuffer = null;
  let sweepSource = null;
  let sweepGain = null;
  let sweepOn = false;

  function ensure() {
    if (ctx) return ctx;
    try {
      const Ctor = window.AudioContext || window.webkitAudioContext;
      if (!Ctor) return null;
      ctx = new Ctor();
      master = ctx.createGain();
      master.gain.value = 0.5;
      master.connect(ctx.destination);
      const length = Math.floor(ctx.sampleRate * 1.5);
      noiseBuffer = ctx.createBuffer(1, length, ctx.sampleRate);
      const data = noiseBuffer.getChannelData(0);
      let seed = 1234567;
      for (let i = 0; i < length; i += 1) {
        seed = (seed * 1664525 + 1013904223) >>> 0;
        data[i] = (seed / 2147483648 - 1) * 0.6;
      }
    } catch {
      ctx = null;
    }
    return ctx;
  }

  function resume() {
    const c = ensure();
    if (c && c.state === 'suspended') c.resume().catch(() => {});
  }

  function tone(freq, endFreq, seconds, type, volume) {
    const c = ensure();
    if (!c) return;
    try {
      const osc = c.createOscillator();
      const gain = c.createGain();
      const now = c.currentTime;
      osc.type = type;
      osc.frequency.setValueAtTime(freq, now);
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + seconds);
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(volume, now + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + seconds);
      osc.connect(gain);
      gain.connect(master);
      osc.start(now);
      osc.stop(now + seconds + 0.03);
    } catch {
      /* silent */
    }
  }

  function noiseBurst(seconds, volume, frequency) {
    const c = ensure();
    if (!c || !noiseBuffer) return;
    try {
      const src = c.createBufferSource();
      const filter = c.createBiquadFilter();
      const gain = c.createGain();
      const now = c.currentTime;
      src.buffer = noiseBuffer;
      filter.type = 'bandpass';
      filter.frequency.value = frequency;
      filter.Q.value = 0.8;
      gain.gain.setValueAtTime(volume, now);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + seconds);
      src.connect(filter);
      filter.connect(gain);
      gain.connect(master);
      src.start(now);
      src.stop(now + seconds + 0.03);
    } catch {
      /* silent */
    }
  }

  return {
    unlock() {
      resume();
    },
    throwStone() {
      resume();
      noiseBurst(0.28, 0.22, 720);
      tone(180, 120, 0.18, 'sine', 0.16);
    },
    knock(power) {
      const p = Math.max(0.15, Math.min(1, power || 0.5));
      tone(150 + 60 * p, 62, 0.14, 'triangle', 0.28 * p + 0.08);
      noiseBurst(0.09, 0.16 * p + 0.04, 1400);
    },
    sweep(on) {
      if (on === sweepOn) return;
      sweepOn = on;
      const c = ensure();
      if (!c || !noiseBuffer) return;
      try {
        if (on) {
          if (!sweepSource) {
            sweepSource = c.createBufferSource();
            sweepSource.buffer = noiseBuffer;
            sweepSource.loop = true;
            const filter = c.createBiquadFilter();
            filter.type = 'bandpass';
            filter.frequency.value = 1900;
            filter.Q.value = 0.7;
            sweepGain = c.createGain();
            sweepGain.gain.value = 0.0001;
            sweepSource.connect(filter);
            filter.connect(sweepGain);
            sweepGain.connect(master);
            sweepSource.start();
          }
          const now = c.currentTime;
          sweepGain.gain.cancelScheduledValues(now);
          sweepGain.gain.setValueAtTime(Math.max(0.0001, sweepGain.gain.value), now);
          sweepGain.gain.exponentialRampToValueAtTime(0.14, now + 0.08);
        } else if (sweepGain) {
          const now = c.currentTime;
          sweepGain.gain.cancelScheduledValues(now);
          sweepGain.gain.setValueAtTime(Math.max(0.0001, sweepGain.gain.value), now);
          sweepGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.12);
        }
      } catch {
        /* silent */
      }
    },
    score() {
      resume();
      tone(660, 660, 0.16, 'sine', 0.2);
      setTimeout(() => tone(880, 880, 0.22, 'sine', 0.2), 130);
    },
    win() {
      resume();
      [523, 659, 784, 1047].forEach((f, i) => setTimeout(() => tone(f, f, 0.24, 'triangle', 0.2), i * 130));
    },
    lose() {
      resume();
      tone(392, 262, 0.5, 'sine', 0.18);
    },
    hush() {
      this.sweep(false);
    },
  };
}
