// Natural procedural Web Audio Foley engine for 《花屿手记 · Flora Atelier》
// Features: iOS Safari unlock, visibilitychange auto-mute, swipe pentatonic throttling

const PENTATONIC_HZ = [330, 370, 415, 494, 554, 659, 740, 831];

export class GardenAudio {
  private ctx: AudioContext | null = null;
  private muted = false;
  private hidden = false;
  private ambientStarted = false;
  private ambientGain: GainNode | null = null;
  private lastSwipeAt = 0;

  constructor() {
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', () => {
        this.hidden = document.hidden;
        this.syncAmbientGain();
      });
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public toggleMute(): boolean {
    this.muted = !this.muted;
    this.syncAmbientGain();
    return this.muted;
  }

  private ensureContext(): AudioContext | null {
    if (this.muted || this.hidden) return null;
    try {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AC) return null;
      if (!this.ctx) this.ctx = new AC();
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      return this.ctx;
    } catch {
      return null;
    }
  }

  public unlockAndStartAmbience(): void {
    if (this.ambientStarted || this.muted || this.hidden) return;
    const ac = this.ensureContext();
    if (!ac) return;
    this.ambientStarted = true;
    try {
      // Gentle pink-noise summer garden breeze loop
      const len = ac.sampleRate * 2;
      const buf = ac.createBuffer(1, len, ac.sampleRate);
      const d = buf.getChannelData(0);
      let b0 = 0;
      let b1 = 0;
      let b2 = 0;
      for (let i = 0; i < len; i++) {
        const w = Math.random() * 2 - 1;
        b0 = 0.997 * b0 + w * 0.029;
        b1 = 0.985 * b1 + w * 0.032;
        b2 = 0.950 * b2 + w * 0.048;
        d[i] = (b0 + b1 + b2) * 0.25;
      }
      const src = ac.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      const flt = ac.createBiquadFilter();
      flt.type = 'lowpass';
      flt.frequency.value = 420;
      const g = ac.createGain();
      g.gain.value = 0.024;
      this.ambientGain = g;
      src.connect(flt).connect(g).connect(ac.destination);
      src.start();

      // Occasional distant soft songbird chirp
      setInterval(() => {
        if (this.muted || this.hidden || !this.ctx || this.ctx.state !== 'running') return;
        if (Math.random() > 0.42) return;
        const now = this.ctx.currentTime;
        const base = 1850 + Math.random() * 680;
        for (let k = 0; k < 2; k++) {
          const o = this.ctx.createOscillator();
          const gn = this.ctx.createGain();
          o.type = 'sine';
          const t0 = now + k * 0.14;
          o.frequency.setValueAtTime(base, t0);
          o.frequency.exponentialRampToValueAtTime(base * 1.24, t0 + 0.06);
          o.frequency.exponentialRampToValueAtTime(base * 0.96, t0 + 0.11);
          gn.gain.setValueAtTime(0.0001, t0);
          gn.gain.linearRampToValueAtTime(0.011, t0 + 0.02);
          gn.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.12);
          o.connect(gn).connect(this.ctx.destination);
          o.start(t0);
          o.stop(t0 + 0.13);
        }
      }, 6500);
    } catch {
      // ignore audio init restrictions
    }
  }

  private syncAmbientGain(): void {
    if (!this.ambientGain || !this.ctx) return;
    const target = this.muted || this.hidden ? 0 : 0.024;
    this.ambientGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.18);
  }

  public playTone(
    freqs: number[],
    type: OscillatorType = 'sine',
    dur = 0.12,
    vol = 0.042,
    stepSec = 0.045,
  ): void {
    const ac = this.ensureContext();
    if (!ac) return;
    const now = ac.currentTime;
    freqs.forEach((f, i) => {
      const o = ac.createOscillator();
      const g = ac.createGain();
      o.type = type;
      const t0 = now + i * stepSec;
      o.frequency.setValueAtTime(f, t0);
      g.gain.setValueAtTime(vol, t0);
      g.gain.exponentialRampToValueAtTime(0.0008, t0 + dur);
      o.connect(g).connect(ac.destination);
      o.start(t0);
      o.stop(t0 + dur + 0.02);
    });
  }

  public playNoise(dur = 0.12, freq = 700, vol = 0.04): void {
    const ac = this.ensureContext();
    if (!ac) return;
    const len = Math.max(1, Math.floor(ac.sampleRate * dur));
    const buf = ac.createBuffer(1, len, ac.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      d[i] = (Math.random() * 2 - 1) * (1 - i / len);
    }
    const src = ac.createBufferSource();
    src.buffer = buf;
    const flt = ac.createBiquadFilter();
    flt.type = 'bandpass';
    flt.frequency.value = freq;
    const g = ac.createGain();
    g.gain.value = vol;
    src.connect(flt).connect(g).connect(ac.destination);
    src.start();
  }

  public playTap(): void {
    this.playTone([540], 'sine', 0.04, 0.024);
  }

  public playClear(): void {
    this.playNoise(0.13, 920, 0.042);
    this.playTone([280, 370], 'sine', 0.08, 0.028);
  }

  public playTill(swipeIndex = 0): void {
    const now = performance.now();
    if (swipeIndex > 0) {
      if (now - this.lastSwipeAt < 50) return;
      this.lastSwipeAt = now;
      const hz = 140 + Math.min(8, swipeIndex) * 18;
      this.playNoise(0.08, 360 + Math.min(8, swipeIndex) * 35, 0.044);
      this.playTone([hz, hz * 0.72], 'triangle', 0.075, 0.042, 0.025);
      return;
    }
    this.playNoise(0.11, 340, 0.052);
    this.playTone([160, 96], 'triangle', 0.10, 0.05);
  }

  public playSow(swipeIndex = 0): void {
    const now = performance.now();
    if (swipeIndex > 0) {
      if (now - this.lastSwipeAt < 55) return;
      this.lastSwipeAt = now;
      const hz = PENTATONIC_HZ[Math.min(PENTATONIC_HZ.length - 1, swipeIndex % PENTATONIC_HZ.length)];
      this.playTone([hz], 'sine', 0.07, 0.032);
      return;
    }
    this.playNoise(0.06, 1200, 0.024);
    this.playTone([340, 480, 620], 'sine', 0.09, 0.036);
  }

  public playSprout(): void {
    this.playTone([440, 587, 740], 'sine', 0.11, 0.032, 0.035);
  }

  public playWater(swipeIndex = 0): void {
    const now = performance.now();
    if (now - this.lastSwipeAt < 60) return;
    this.lastSwipeAt = now;
    const climb = Math.min(7, swipeIndex) * 38;
    this.playNoise(0.12, 1750 + climb * 2, 0.034);
    this.playTone([460 + climb, 660 + climb], 'sine', 0.08, 0.028, 0.03);
  }

  public playFertilize(): void {
    this.playTone([520, 659, 784], 'sine', 0.09, 0.032);
  }

  public playPrune(): void {
    this.playNoise(0.05, 2400, 0.03);
    this.playTone([780, 960], 'triangle', 0.055, 0.03);
  }

  public playBloom(): void {
    this.playTone([523, 659, 784, 988], 'triangle', 0.16, 0.032, 0.04);
  }

  public playHarvest(swipeIndex = 0, stars: 1 | 2 | 3 = 1): void {
    const now = performance.now();
    if (swipeIndex > 0) {
      if (now - this.lastSwipeAt < 48) return;
      this.lastSwipeAt = now;
      const idx = Math.min(PENTATONIC_HZ.length - 1, swipeIndex % PENTATONIC_HZ.length);
      const base = PENTATONIC_HZ[idx] * 1.25;
      this.playNoise(0.05, 1900, 0.022);
      if (stars === 3) {
        this.playTone([base, base * 1.25, base * 1.5], 'triangle', 0.11, 0.04, 0.028);
      } else {
        this.playTone([base, base * 1.25], 'sine', 0.085, 0.036, 0.025);
      }
      return;
    }
    this.playNoise(0.07, 1600, 0.026);
    if (stars === 3) {
      this.playTone([587, 740, 880, 1175], 'triangle', 0.14, 0.044, 0.032);
    } else {
      this.playTone([523, 659, 784, 1046], 'sine', 0.12, 0.038, 0.034);
    }
  }

  /** Joyous staggered pentatonic cascade for batch harvests */
  public playHarvestCascade(count: number): void {
    const notes = Math.min(6, Math.max(1, count));
    const freqs: number[] = [];
    for (let i = 0; i < notes; i++) {
      freqs.push(PENTATONIC_HZ[i % PENTATONIC_HZ.length] * 1.35);
    }
    this.playNoise(0.08, 1700, 0.026);
    this.playTone(freqs, 'triangle', 0.11, 0.038, 0.045);
  }

  public playTransplant(): void {
    this.playNoise(0.10, 420, 0.042);
    this.playTone([240, 360, 480], 'triangle', 0.09, 0.036);
  }

  public playSell(): void {
    this.playTone([659, 880, 1175], 'triangle', 0.12, 0.042, 0.04);
  }

  /** Warm celebratory praise chord (Sakurai #095) */
  public playPraise(): void {
    this.playTone([523, 659, 784, 1046, 1318], 'triangle', 0.18, 0.046, 0.042);
  }

  public playFanfare(): void {
    this.playTone([440, 554, 659, 880, 1109], 'triangle', 0.22, 0.048, 0.052);
  }

  public playHearthPuff(): void {
    this.playNoise(0.16, 360, 0.032);
    this.playTone([262, 330, 392], 'sine', 0.14, 0.026, 0.045);
  }

  public playWaterRipple(): void {
    this.playNoise(0.12, 1450, 0.024);
    this.playTone([587, 880, 1175], 'sine', 0.11, 0.026, 0.04);
  }

  public playPetalRustle(): void {
    this.playNoise(0.14, 2100, 0.022);
    this.playTone([659, 784, 988], 'sine', 0.12, 0.022, 0.042);
  }

  public playLampGlow(): void {
    this.playTone([392, 494, 587], 'triangle', 0.18, 0.024, 0.055);
  }
}
