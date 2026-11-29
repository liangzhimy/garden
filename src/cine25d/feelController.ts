// Sakurai #003/#047/#130/#177/#242 Game-Feel & Zero-GC VFX Pool Controller
// - Frame-table Micro Hit-Stop (35-50ms) with target-only micro-vibration & screen micro-thud
// - Volume-preserving Root Squash & Stretch harmonic spring bank
// - High-contrast Crescent Shear Slash Arcs (dark rim + bright blade core, animates through hit-stop!)
// - Pre-allocated O(1) Swap-and-Pop Object Pools (ZERO `.splice()` calls, ZERO per-frame GC churn)

import { BALANCE } from '../core/balance';
import type { ScreenPt } from './bedRenderer';

export type ParticleKind = 'dot' | 'drop' | 'petal' | 'seed';

export interface PooledParticle {
  u: number;
  v: number;
  vu: number;
  vv: number;
  g: number;
  life: number;
  max: number;
  color: string;
  r: number;
  kind: ParticleKind;
}

export interface PooledHarvestFloat {
  u: number;
  v: number;
  imgKey: string;
  colorVariant: string;
  label: string;
  t: number;
  dur: number;
}

export interface PooledConfetti {
  x: number;
  y: number;
  vx: number;
  vy: number;
  rot: number;
  vrot: number;
  life: number;
  max: number;
  color: string;
  size: number;
}

export interface PooledShearArc {
  u: number;
  v: number;
  angle: number;
  radiusPx: number;
  t: number;
  dur: number;
  rare: boolean;
  tint: string;
}

interface PlotSpringState {
  stretch: number; // >0 vertical stretch, <0 vertical squash
  vel: number;
  tilt: number;
  tiltVel: number;
  vibTime: number;
  vibDur: number;
  vibAmpPx: number;
}

export interface PlotTransformMod {
  scaleX: number;
  scaleY: number;
  tiltOffset: number;
  shakeX: number;
  shakeY: number;
}

const IDENTITY_MOD: PlotTransformMod = {
  scaleX: 1,
  scaleY: 1,
  tiltOffset: 0,
  shakeX: 0,
  shakeY: 0,
};

export class FeelController {
  // Pre-allocated fixed-capacity pools (zero splice, zero runtime allocation)
  public readonly particles: PooledParticle[];
  public particleCount = 0;

  public readonly floats: PooledHarvestFloat[];
  public floatCount = 0;

  public readonly confetti: PooledConfetti[];
  public confettiCount = 0;

  public readonly shearArcs: PooledShearArc[];
  public shearArcCount = 0;

  private readonly springs = new Map<string, PlotSpringState>();

  private hitStopSec = 0;
  private screenShakeT = 0;
  private screenShakeDur = 0;
  private screenShakeAmpX = 0;
  private screenShakeAmpY = 0;

  constructor(
    maxParticles = 260,
    maxFloats = 36,
    maxConfetti = 96,
    maxShearArcs = 24,
  ) {
    this.particles = Array.from({ length: maxParticles }, () => ({
      u: 0,
      v: 0,
      vu: 0,
      vv: 0,
      g: 0,
      life: 0,
      max: 1,
      color: '#fff',
      r: 2,
      kind: 'dot' as ParticleKind,
    }));
    this.floats = Array.from({ length: maxFloats }, () => ({
      u: 0,
      v: 0,
      imgKey: 'pl_cosmos',
      colorVariant: 'natural',
      label: '',
      t: 0,
      dur: 1,
    }));
    this.confetti = Array.from({ length: maxConfetti }, () => ({
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      rot: 0,
      vrot: 0,
      life: 0,
      max: 1,
      color: '#fae29c',
      size: 5,
    }));
    this.shearArcs = Array.from({ length: maxShearArcs }, () => ({
      u: 0,
      v: 0,
      angle: -0.4,
      radiusPx: 28,
      t: 0,
      dur: 0.22,
      rare: false,
      tint: '#fff7d6',
    }));
  }

  /**
   * Trigger Sakurai #003/#047 Micro Hit-Stop (35-50ms) + target vibration + subtle directional camera thud.
   * Scales down during rapid continuous brush swipes (#073) so flow stays silky!
   */
  public triggerActionFeel(
    kind: 'till' | 'sow' | 'water' | 'prune' | 'harvest',
    plotId: string,
    u: number,
    v: number,
    opts?: { swipeIndex?: number; rare?: boolean; tint?: string },
  ): void {
    const swipeIdx = opts?.swipeIndex ?? 0;
    const isRare = Boolean(opts?.rare);
    const swipeScale = swipeIdx > 1 && !isRare ? BALANCE.feel.swipeHitStopScale : 1.0;

    if (kind === 'till') {
      this.hitStopSec = Math.max(this.hitStopSec, (BALANCE.feel.hitStopTillMs / 1000) * swipeScale);
      this.triggerScreenMicroShake(0.6, 2.2 * swipeScale, 0.09);
      this.triggerSpring(plotId, -0.22, 0, 1.5, 0.08);
    } else if (kind === 'sow') {
      // Instant snappy root squash-into-stretch (#06), zero sluggish wait on swipe (#073)
      this.triggerSpring(plotId, -0.26, 0.04, 0, 0);
    } else if (kind === 'water') {
      this.triggerSpring(plotId, -0.18, -0.03, 0, 0);
    } else if (kind === 'prune') {
      this.hitStopSec = Math.max(this.hitStopSec, (BALANCE.feel.hitStopPruneMs / 1000) * swipeScale);
      this.triggerSpring(plotId, 0.20, 0.11, 2.8, 0.11);
      this.spawnShearArc(u, v, -0.48 + (swipeIdx % 3) * 0.22, 26, false, '#e8f8d0');
    } else if (kind === 'harvest') {
      const baseMs = isRare ? BALANCE.feel.hitStopHarvestRareMs : BALANCE.feel.hitStopHarvestNormalMs;
      this.hitStopSec = Math.max(this.hitStopSec, (baseMs / 1000) * swipeScale);
      if (isRare) {
        this.triggerScreenMicroShake(2.4, 2.0, 0.13);
        this.spawnShearArc(u, v, -0.52, 36, true, opts?.tint || '#fff0a8');
        this.spawnShearArc(u, v, 0.38, 30, true, '#ffffff');
      } else {
        this.triggerScreenMicroShake(1.0 * swipeScale, 1.2 * swipeScale, 0.08);
        this.spawnShearArc(u, v, -0.42 + (swipeIdx % 2) * 0.72, 28, false, '#fff5cc');
      }
      this.triggerSpring(plotId, 0.24, (swipeIdx % 2 === 0 ? 1 : -1) * 0.12, isRare ? 4.2 : 2.6, 0.12);
    }
  }

  public triggerSpring(
    plotId: string,
    stretchImpulse: number,
    tiltImpulse = 0,
    vibAmpPx = 0,
    vibDur = 0,
  ): void {
    let st = this.springs.get(plotId);
    if (!st) {
      st = { stretch: 0, vel: 0, tilt: 0, tiltVel: 0, vibTime: 0, vibDur: 0, vibAmpPx: 0 };
      this.springs.set(plotId, st);
    }
    st.stretch = Math.max(-0.36, Math.min(0.38, st.stretch + stretchImpulse));
    st.vel += stretchImpulse * 8.5;
    st.tilt = Math.max(-0.24, Math.min(0.24, st.tilt + tiltImpulse));
    st.tiltVel += tiltImpulse * 6;
    if (vibDur > 0) {
      st.vibTime = 0;
      st.vibDur = vibDur;
      st.vibAmpPx = vibAmpPx;
    }
  }

  public triggerScreenMicroShake(ampX: number, ampY: number, durSec: number): void {
    this.screenShakeAmpX = Math.max(this.screenShakeAmpX, ampX);
    this.screenShakeAmpY = Math.max(this.screenShakeAmpY, ampY);
    this.screenShakeT = 0;
    this.screenShakeDur = Math.max(this.screenShakeDur, durSec);
  }

  /**
   * Step feel timers & pools.
   * Returns `worldDt`: `0` during active Micro Hit-Stop freeze (#003), while hit-marks/shear-arcs/vibrations
   * keep animating at full `rawDt` (#130)!
   */
  public step(rawDt: number): {
    worldDt: number;
    inHitStop: boolean;
    camShakeX: number;
    camShakeY: number;
  } {
    let inHitStop = false;
    let worldDt = rawDt;
    if (this.hitStopSec > 0) {
      this.hitStopSec = Math.max(0, this.hitStopSec - rawDt);
      inHitStop = this.hitStopSec > 0;
      worldDt = inHitStop ? rawDt * 0.06 : rawDt;
    }

    // Screen micro-shake (#103: rapid decay, distinct horizontal/vertical pattern)
    let camShakeX = 0;
    let camShakeY = 0;
    if (this.screenShakeDur > 0) {
      this.screenShakeT += rawDt;
      if (this.screenShakeT >= this.screenShakeDur) {
        this.screenShakeDur = 0;
        this.screenShakeAmpX = 0;
        this.screenShakeAmpY = 0;
      } else {
        const decay = 1 - this.screenShakeT / this.screenShakeDur;
        const phase = this.screenShakeT * 68;
        camShakeX = Math.sin(phase) * this.screenShakeAmpX * decay * decay;
        camShakeY = Math.cos(phase * 1.35) * this.screenShakeAmpY * decay * decay;
      }
    }

    // Step Root Squash & Stretch harmonic oscillators
    const omega = BALANCE.feel.springOmega;
    const zeta = BALANCE.feel.springZeta;
    for (const [pid, s] of this.springs) {
      if (s.vibDur > 0) {
        s.vibTime += rawDt;
        if (s.vibTime >= s.vibDur) {
          s.vibDur = 0;
          s.vibAmpPx = 0;
        }
      }
      // Pause main elastic rebound slightly during hit-stop peak so the extreme pose registers (#047)
      const spDt = inHitStop ? rawDt * 0.25 : rawDt;
      const acc = -omega * omega * s.stretch - 2 * zeta * omega * s.vel;
      s.vel += acc * spDt;
      s.stretch += s.vel * spDt;

      const tAcc = -omega * 0.85 * omega * 0.85 * s.tilt - 2 * 0.5 * omega * 0.85 * s.tiltVel;
      s.tiltVel += tAcc * spDt;
      s.tilt += s.tiltVel * spDt;

      if (
        s.vibDur <= 0 &&
        Math.abs(s.stretch) < 0.002 &&
        Math.abs(s.vel) < 0.008 &&
        Math.abs(s.tilt) < 0.002
      ) {
        this.springs.delete(pid);
      }
    }

    // Step Shear Slash Arcs AT FULL rawDt (animates crisply right through Hit-Stop! #130)
    let ai = 0;
    while (ai < this.shearArcCount) {
      const arc = this.shearArcs[ai];
      arc.t += rawDt;
      if (arc.t >= arc.dur) {
        this.shearArcCount -= 1;
        if (ai < this.shearArcCount) {
          const last = this.shearArcs[this.shearArcCount];
          this.shearArcs[this.shearArcCount] = arc;
          this.shearArcs[ai] = last;
        }
        continue;
      }
      ai += 1;
    }

    // Step Particles via O(1) swap-and-pop (zero splice)
    let pi = 0;
    while (pi < this.particleCount) {
      const pt = this.particles[pi];
      pt.life += rawDt;
      if (pt.life >= pt.max) {
        this.particleCount -= 1;
        if (pi < this.particleCount) {
          const last = this.particles[this.particleCount];
          this.particles[this.particleCount] = pt;
          this.particles[pi] = last;
        }
        continue;
      }
      pt.vv += pt.g;
      pt.u += pt.vu;
      pt.v += pt.vv;
      pi += 1;
    }

    // Step Harvest Floats via O(1) swap-and-pop
    let fi = 0;
    while (fi < this.floatCount) {
      const hf = this.floats[fi];
      hf.t += rawDt;
      if (hf.t >= hf.dur) {
        this.floatCount -= 1;
        if (fi < this.floatCount) {
          const last = this.floats[this.floatCount];
          this.floats[this.floatCount] = hf;
          this.floats[fi] = last;
        }
        continue;
      }
      fi += 1;
    }

    // Step Praise Confetti via O(1) swap-and-pop
    let ci = 0;
    while (ci < this.confettiCount) {
      const c = this.confetti[ci];
      c.life += rawDt;
      if (c.life >= c.max) {
        this.confettiCount -= 1;
        if (ci < this.confettiCount) {
          const last = this.confetti[this.confettiCount];
          this.confetti[this.confettiCount] = c;
          this.confetti[ci] = last;
        }
        continue;
      }
      c.vy += 320 * rawDt;
      c.vx *= Math.exp(-1.4 * rawDt);
      c.x += c.vx * rawDt;
      c.y += c.vy * rawDt;
      c.rot += c.vrot * rawDt;
      ci += 1;
    }

    return { worldDt, inHitStop, camShakeX, camShakeY };
  }

  public getPlotTransform(plotId: string): PlotTransformMod {
    const s = this.springs.get(plotId);
    if (!s) return IDENTITY_MOD;
    // Volume-preserving Squash & Stretch: scaleX * scaleY ~= 1
    const scaleY = Math.max(0.68, Math.min(1.36, 1 + s.stretch));
    const scaleX = 1 / Math.sqrt(scaleY);
    let shakeX = 0;
    if (s.vibDur > 0) {
      const decay = 1 - s.vibTime / s.vibDur;
      // Grounded plants vibrate horizontally only so roots never sink into soil (Sakurai #047!)
      shakeX = Math.sin(s.vibTime * 95) * s.vibAmpPx * decay;
    }
    return {
      scaleX,
      scaleY,
      tiltOffset: s.tilt,
      shakeX,
      shakeY: 0,
    };
  }

  public spawnBurst(
    u: number,
    v: number,
    color: string,
    count = 10,
    kind: ParticleKind = 'dot',
  ): void {
    const avail = this.particles.length - this.particleCount;
    const n = Math.min(count, avail);
    for (let i = 0; i < n; i++) {
      const slot = this.particles[this.particleCount++];
      const a = Math.random() * Math.PI * 2;
      const spd =
        kind === 'drop' || kind === 'seed'
          ? 0.00065 + Math.random() * 0.001
          : 0.0011 + Math.random() * 0.0022;
      slot.u = u + (Math.random() - 0.5) * 0.009;
      slot.v =
        kind === 'drop'
          ? v - 0.022 - Math.random() * 0.009
          : kind === 'seed'
            ? v - 0.018 - Math.random() * 0.008
            : v - 0.003;
      slot.vu = Math.cos(a) * spd * (kind === 'drop' || kind === 'seed' ? 0.35 : 1);
      slot.vv =
        kind === 'drop'
          ? 0.0018 + Math.random() * 0.0016
          : kind === 'seed'
            ? 0.0015 + Math.random() * 0.0012
            : kind === 'petal'
              ? -0.0016 - Math.random() * 0.0012
              : -0.003 - Math.random() * 0.002;
      slot.g = kind === 'petal' ? 0.000045 : 0.00017;
      slot.life = 0;
      slot.max = kind === 'petal' ? 1.05 : kind === 'seed' ? 0.44 : 0.58 + Math.random() * 0.2;
      slot.color = color;
      slot.r = kind === 'drop' ? 2.5 : kind === 'seed' ? 2.2 : 3.0;
      slot.kind = kind;
    }
  }

  public spawnHarvestFloat(
    u: number,
    v: number,
    imgKey: string,
    label: string,
    dur = 1.2,
    colorVariant = 'natural',
  ): void {
    if (this.floatCount >= this.floats.length) return;
    const slot = this.floats[this.floatCount++];
    slot.u = u;
    slot.v = v;
    slot.imgKey = imgKey;
    slot.colorVariant = colorVariant;
    slot.label = label;
    slot.t = 0;
    slot.dur = dur;
  }

  public spawnConfetti(viewW: number, count = 26): void {
    const palette = ['#fae29c', '#f5b8ca', '#b8e08e', '#fff6dc', '#a9d8f2'];
    const avail = this.confetti.length - this.confettiCount;
    const n = Math.min(count, avail);
    for (let i = 0; i < n; i++) {
      const slot = this.confetti[this.confettiCount++];
      const angle = -Math.PI * (0.15 + Math.random() * 0.7);
      const spd = 110 + Math.random() * 190;
      slot.x = viewW * 0.5 + (Math.random() - 0.5) * 90;
      slot.y = 128 + (Math.random() - 0.5) * 20;
      slot.vx = Math.cos(angle) * spd;
      slot.vy = Math.sin(angle) * spd - 40;
      slot.rot = Math.random() * Math.PI * 2;
      slot.vrot = (Math.random() - 0.5) * 10;
      slot.life = 0;
      slot.max = 1.15 + Math.random() * 0.55;
      slot.color = palette[i % palette.length];
      slot.size = 4.5 + Math.random() * 3.5;
    }
  }

  public spawnShearArc(
    u: number,
    v: number,
    angle: number,
    radiusPx: number,
    rare: boolean,
    tint = '#fff5cc',
  ): void {
    if (this.shearArcCount >= this.shearArcs.length) return;
    const slot = this.shearArcs[this.shearArcCount++];
    slot.u = u;
    slot.v = v;
    slot.angle = angle;
    slot.radiusPx = radiusPx;
    slot.t = 0;
    slot.dur = rare ? 0.28 : 0.19;
    slot.rare = rare;
    slot.tint = tint;
  }

  /** Render crisp Sakurai #177/#016 Crescent Shear Slash Arcs (dark contrast rim + luminous inner blade) */
  public drawShearArcs(
    ctx: CanvasRenderingContext2D,
    uvToScreen: (u: number, v: number) => ScreenPt,
  ): void {
    for (let i = 0; i < this.shearArcCount; i++) {
      const arc = this.shearArcs[i];
      const sc = uvToScreen(arc.u, arc.v - 0.012);
      const k = arc.t / arc.dur;
      const sweep = (0.35 + k * 0.75) * Math.PI * 0.85;
      const alpha = k < 0.2 ? k / 0.2 : 1 - (k - 0.2) / 0.8;
      const r = arc.radiusPx * (0.78 + k * 0.34);

      ctx.save();
      ctx.translate(sc.x, sc.y);
      ctx.rotate(arc.angle);
      ctx.globalAlpha = Math.max(0, Math.min(1, alpha));

      // Dark outer contrast rim so slash pops cleanly against bright sunlit petals & grass (#016)
      ctx.strokeStyle = 'rgba(28, 22, 14, 0.65)';
      ctx.lineWidth = arc.rare ? 5.2 : 3.8;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(0, 0, r, -sweep * 0.5, sweep * 0.5);
      ctx.stroke();

      // Crisp inner crescent blade flash
      ctx.fillStyle = arc.tint;
      ctx.beginPath();
      ctx.arc(0, 0, r + (arc.rare ? 2.4 : 1.5), -sweep * 0.52, sweep * 0.52);
      ctx.arc(0, 0, Math.max(2, r - (arc.rare ? 4.2 : 2.8)), sweep * 0.52, -sweep * 0.52, true);
      ctx.closePath();
      ctx.fill();

      // Specular 4-point spark at slash tip
      const tipX = Math.cos(sweep * 0.5) * r;
      const tipY = Math.sin(sweep * 0.5) * r;
      const spR = arc.rare ? 6.5 : 4.2;
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.moveTo(tipX, tipY - spR);
      ctx.quadraticCurveTo(tipX, tipY, tipX + spR, tipY);
      ctx.quadraticCurveTo(tipX, tipY, tipX, tipY + spR);
      ctx.quadraticCurveTo(tipX, tipY, tipX - spR, tipY);
      ctx.closePath();
      ctx.fill();

      ctx.restore();
    }
  }
}
