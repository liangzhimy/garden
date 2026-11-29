// Natural procedural Web Audio Foley & Mix Engine for 《花屿手记 · Flora Atelier》 V2.0
// Features:
// - Sakurai #032/#165 Priority Voice Limiter (max 12 voices, click-free voice stealing)
// - Master DynamicsCompressorNode preventing multi-swipe harmonic clipping
// - Priority Audio Ducking (reward fanfares & 3★/mutant harvests duck ambience & foley smoothly)

import { BALANCE } from '../core/balance';

const PENTATONIC_HZ = [330, 370, 415, 494, 554, 659, 740, 831];

export type AudioPriority = 1 | 2 | 3 | 4 | 5;

interface ActiveVoice {
  priority: AudioPriority;
  startAt: number;
  endAt: number;
  gain: GainNode;
}

export class GardenAudio {
  private ctx: AudioContext | null = null;
  private compressor: DynamicsCompressorNode | null = null;
  private duckableBus: GainNode | null = null;
  private priorityBus: GainNode | null = null;
  private ambientGain: GainNode | null = null;
  private activeVoices: ActiveVoice[] = [];
  private readonly maxVoices = BALANCE.feel.maxAudioVoices;

  private muted = false;
  private hidden = false;
  private ambientStarted = false;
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

  public hasCompressor(): boolean {
    return Boolean(this.compressor);
  }

  public toggleMute(): boolean {
    this.muted = !this.muted;
    this.syncAmbientGain();
    return this.muted;
  }

  private ensureContext(): AudioContext | null {
    if (this.muted || this.hidden) return null;
    try {
      const AC =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AC) return null;
      if (!this.ctx) {
        this.ctx = new AC();
        this.setupMasterGraph(this.ctx);
      }
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      return this.ctx;
    } catch {
      return null;
    }
  }

  private setupMasterGraph(ac: AudioContext): void {
    const comp = ac.createDynamicsCompressor();
    comp.threshold.setValueAtTime(-16, ac.currentTime);
    comp.knee.setValueAtTime(18, ac.currentTime);
    comp.ratio.setValueAtTime(4, ac.currentTime);
    comp.attack.setValueAtTime(0.003, ac.currentTime);
    comp.release.setValueAtTime(0.16, ac.currentTime);
    comp.connect(ac.destination);
    this.compressor = comp;

    const duckBus = ac.createGain();
    duckBus.gain.setValueAtTime(1.0, ac.currentTime);
    duckBus.connect(comp);
    this.duckableBus = duckBus;

    const priBus = ac.createGain();
    priBus.gain.setValueAtTime(1.0, ac.currentTime);
    priBus.connect(comp);
    this.priorityBus = priBus;
  }

  /** Prune finished voices and enforce polyphony cap via Sakurai #032 priority stealing */
  private acquireVoiceSlot(
    ac: AudioContext,
    priority: AudioPriority,
    startAt: number,
    endAt: number,
  ): GainNode | null {
    const now = ac.currentTime;
    // Swap-and-pop expired voices
    let i = 0;
    while (i < this.activeVoices.length) {
      if (this.activeVoices[i].endAt <= now) {
        const last = this.activeVoices.pop()!;
        if (i < this.activeVoices.length) this.activeVoices[i] = last;
        continue;
      }
      i += 1;
    }

    if (this.activeVoices.length >= this.maxVoices) {
      // Find lowest-priority, oldest voice
      let victimIdx = -1;
      let lowestPri: number = priority;
      let oldestStart = Infinity;
      for (let k = 0; k < this.activeVoices.length; k++) {
        const v = this.activeVoices[k];
        if (
          v.priority < lowestPri ||
          (v.priority === lowestPri && v.priority < 5 && v.startAt < oldestStart)
        ) {
          lowestPri = v.priority;
          oldestStart = v.startAt;
          victimIdx = k;
        }
      }
      if (victimIdx === -1) {
        return null; // All active voices outrank this incoming sound
      }
      const victim = this.activeVoices[victimIdx];
      try {
        victim.gain.gain.cancelScheduledValues(now);
        victim.gain.gain.setTargetAtTime(0.0001, now, 0.004);
      } catch {
        // ignore
      }
      const last = this.activeVoices.pop()!;
      if (victimIdx < this.activeVoices.length) {
        this.activeVoices[victimIdx] = last;
      }
    }

    const g = ac.createGain();
    const targetBus =
      priority >= 4
        ? (this.priorityBus ?? ac.destination)
        : (this.duckableBus ?? ac.destination);
    g.connect(targetBus);
    this.activeVoices.push({ priority, startAt, endAt, gain: g });
    return g;
  }

  /** Duck background ambience & low-priority foley so high-priority praise/3★ chords shine */
  private triggerDucking(holdSec = 0.22, releaseSec = 0.42): void {
    if (!this.ctx || !this.duckableBus) return;
    const now = this.ctx.currentTime;
    try {
      const param = this.duckableBus.gain;
      param.cancelScheduledValues(now);
      param.setTargetAtTime(0.25, now, 0.012);
      param.setTargetAtTime(1.0, now + holdSec, releaseSec * 0.35);
    } catch {
      // ignore
    }
  }

  public unlockAndStartAmbience(): void {
    if (this.ambientStarted || this.muted || this.hidden) return;
    const ac = this.ensureContext();
    if (!ac) return;
    this.ambientStarted = true;
    try {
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
        b2 = 0.95 * b2 + w * 0.048;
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
      src.connect(flt).connect(g).connect(this.duckableBus ?? ac.destination);
      src.start();

      // Occasional distant soft songbird chirp (lowest priority = 1)
      setInterval(() => {
        if (this.muted || this.hidden || !this.ctx || this.ctx.state !== 'running') return;
        if (Math.random() > 0.42) return;
        const now = this.ctx.currentTime;
        const base = 1850 + Math.random() * 680;
        for (let k = 0; k < 2; k++) {
          const t0 = now + k * 0.14;
          const gn = this.acquireVoiceSlot(this.ctx, 1, t0, t0 + 0.14);
          if (!gn) return;
          const o = this.ctx.createOscillator();
          o.type = 'sine';
          o.frequency.setValueAtTime(base, t0);
          o.frequency.exponentialRampToValueAtTime(base * 1.24, t0 + 0.06);
          o.frequency.exponentialRampToValueAtTime(base * 0.96, t0 + 0.11);
          gn.gain.setValueAtTime(0.0001, t0);
          gn.gain.linearRampToValueAtTime(0.011, t0 + 0.02);
          gn.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.12);
          o.connect(gn);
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
    priority: AudioPriority = 2,
  ): void {
    const ac = this.ensureContext();
    if (!ac) return;
    const now = ac.currentTime;
    if (priority >= 4) {
      this.triggerDucking(freqs.length * stepSec + dur * 0.6, 0.44);
    }
    freqs.forEach((f, i) => {
      const t0 = now + i * stepSec;
      const g = this.acquireVoiceSlot(ac, priority, t0, t0 + dur + 0.03);
      if (!g) return;
      const o = ac.createOscillator();
      o.type = type;
      o.frequency.setValueAtTime(f, t0);
      // Sakurai #165: fast crisp attack (2ms) + controlled moderate decay
      g.gain.setValueAtTime(0.0008, t0);
      g.gain.linearRampToValueAtTime(vol, t0 + 0.003);
      g.gain.exponentialRampToValueAtTime(0.0008, t0 + dur);
      o.connect(g);
      o.start(t0);
      o.stop(t0 + dur + 0.02);
    });
  }

  public playNoise(
    dur = 0.12,
    freq = 700,
    vol = 0.04,
    priority: AudioPriority = 2,
  ): void {
    const ac = this.ensureContext();
    if (!ac) return;
    const now = ac.currentTime;
    const g = this.acquireVoiceSlot(ac, priority, now, now + dur + 0.02);
    if (!g) return;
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
    g.gain.setValueAtTime(vol, now);
    src.connect(flt).connect(g);
    src.start();
  }

  public playTap(): void {
    this.playTone([540], 'sine', 0.04, 0.024, 0.03, 2);
  }

  public playClear(): void {
    this.playNoise(0.12, 920, 0.042, 3);
    this.playTone([280, 370], 'sine', 0.08, 0.028, 0.035, 3);
  }

  public playTill(swipeIndex = 0): void {
    const now = performance.now();
    if (swipeIndex > 0) {
      if (now - this.lastSwipeAt < 50) return;
      this.lastSwipeAt = now;
      const hz = 140 + Math.min(8, swipeIndex) * 18;
      this.playNoise(0.075, 360 + Math.min(8, swipeIndex) * 35, 0.044, 3);
      this.playTone([hz, hz * 0.72], 'triangle', 0.07, 0.042, 0.024, 3);
      return;
    }
    this.playNoise(0.10, 340, 0.052, 3);
    this.playTone([160, 96], 'triangle', 0.095, 0.05, 0.03, 3);
  }

  public playSow(swipeIndex = 0): void {
    const now = performance.now();
    if (swipeIndex > 0) {
      if (now - this.lastSwipeAt < 55) return;
      this.lastSwipeAt = now;
      const hz = PENTATONIC_HZ[Math.min(PENTATONIC_HZ.length - 1, swipeIndex % PENTATONIC_HZ.length)];
      this.playTone([hz], 'sine', 0.068, 0.032, 0.03, 2);
      return;
    }
    this.playNoise(0.055, 1200, 0.024, 2);
    this.playTone([340, 480, 620], 'sine', 0.085, 0.036, 0.035, 2);
  }

  public playSprout(): void {
    this.playTone([440, 587, 740], 'sine', 0.11, 0.032, 0.035, 3);
  }

  public playWater(swipeIndex = 0): void {
    const now = performance.now();
    if (now - this.lastSwipeAt < 60) return;
    this.lastSwipeAt = now;
    const climb = Math.min(7, swipeIndex) * 38;
    this.playNoise(0.11, 1750 + climb * 2, 0.034, 2);
    this.playTone([460 + climb, 660 + climb], 'sine', 0.078, 0.028, 0.028, 2);
  }

  public playFertilize(): void {
    this.playTone([520, 659, 784], 'sine', 0.09, 0.032, 0.038, 2);
  }

  public playPrune(): void {
    this.playNoise(0.045, 2500, 0.034, 3);
    this.playTone([820, 1040], 'triangle', 0.052, 0.034, 0.024, 3);
  }

  public playBloom(): void {
    this.playTone([523, 659, 784, 988], 'triangle', 0.15, 0.034, 0.04, 3);
  }

  public playHarvest(swipeIndex = 0, stars: 1 | 2 | 3 = 1): void {
    const now = performance.now();
    const pri: AudioPriority = stars === 3 ? 4 : 3;
    if (swipeIndex > 0) {
      if (now - this.lastSwipeAt < 48) return;
      this.lastSwipeAt = now;
      const idx = Math.min(PENTATONIC_HZ.length - 1, swipeIndex % PENTATONIC_HZ.length);
      const base = PENTATONIC_HZ[idx] * 1.25;
      this.playNoise(0.045, 1950, 0.024, pri);
      if (stars === 3) {
        this.playTone([base, base * 1.25, base * 1.5], 'triangle', 0.105, 0.042, 0.026, 4);
      } else {
        this.playTone([base, base * 1.25], 'sine', 0.08, 0.036, 0.024, 3);
      }
      return;
    }
    this.playNoise(0.06, 1750, 0.028, pri);
    if (stars === 3) {
      this.playTone([587, 740, 880, 1175], 'triangle', 0.135, 0.046, 0.03, 4);
    } else {
      this.playTone([523, 659, 784, 1046], 'sine', 0.115, 0.038, 0.032, 3);
    }
  }

  /** Joyous staggered pentatonic cascade for batch harvests */
  public playHarvestCascade(count: number): void {
    const notes = Math.min(6, Math.max(1, count));
    const freqs: number[] = [];
    for (let i = 0; i < notes; i++) {
      freqs.push(PENTATONIC_HZ[i % PENTATONIC_HZ.length] * 1.35);
    }
    this.playNoise(0.075, 1750, 0.026, 4);
    this.playTone(freqs, 'triangle', 0.105, 0.04, 0.042, 4);
  }

  public playTransplant(): void {
    this.playNoise(0.095, 420, 0.042, 3);
    this.playTone([240, 360, 480], 'triangle', 0.085, 0.036, 0.035, 3);
  }

  public playSell(): void {
    this.playTone([659, 880, 1175], 'triangle', 0.115, 0.042, 0.038, 3);
  }

  /** Warm celebratory praise chord with priority audio ducking (Sakurai #095 & #032) */
  public playPraise(): void {
    this.playTone([523, 659, 784, 1046, 1318], 'triangle', 0.17, 0.048, 0.04, 4);
  }

  public playFanfare(): void {
    this.playTone([440, 554, 659, 880, 1109], 'triangle', 0.21, 0.052, 0.048, 5);
  }

  public playHearthPuff(): void {
    this.playNoise(0.15, 360, 0.03, 1);
    this.playTone([262, 330, 392], 'sine', 0.13, 0.024, 0.045, 1);
  }

  public playWaterRipple(): void {
    this.playNoise(0.11, 1450, 0.022, 1);
    this.playTone([587, 880, 1175], 'sine', 0.10, 0.024, 0.04, 1);
  }

  public playPetalRustle(): void {
    this.playNoise(0.13, 2100, 0.02, 1);
    this.playTone([659, 784, 988], 'sine', 0.11, 0.022, 0.04, 1);
  }

  public playLampGlow(): void {
    this.playTone([392, 494, 587], 'triangle', 0.16, 0.022, 0.05, 1);
  }

  public activeVoiceCount(): number {
    return this.activeVoices.length;
  }
}
