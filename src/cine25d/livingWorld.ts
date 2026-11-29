// 《花屿手记 · Flora Atelier》 V1.3 Living Manor Atmospheric & Ecological Renderer
// - Organic Volumetric Chimney Smoke (multi-lobed pre-baked cloud stamps + wind curl + hearth puffs)
// - Day/Night & Rain Responsive Cottage Windows, Porch Lamp, Glasshouse & Lanterns (9 independent fixtures)
// - Flowing Upper Valley River & Southern Wooden-Bridge Brook (current ribbons, sun/moon glints & ripples)
// - Nighttime Bioluminescent Fireflies & Clear-Day Distant Valley Birds
// - Panoramic Swaying Tree Canopies, World-Space Cherry Blossom Petals & Drifting Valley Cloud Shadows
// - Delightful Non-Intrusive Scene Tap Easter Eggs (cottage/chimney smoke, water ripples, cherry petal shower)

import type { ScreenPt } from './bedRenderer';
import { TILE_COLS, TILE_ROWS, type WorldChunkStreamer } from './worldStreamer';
import { pointInQuad } from '../core/catalog';
import type { GameStateV5 } from '../core/types';

export type UvToScreenFn = (u: number, v: number) => ScreenPt;

interface LightFixtureDef {
  id: string;
  kind: 'window' | 'door' | 'glasshouse' | 'lantern';
  sx: number;
  sy: number;
  sw: number;
  sh: number;
  u0: number;
  v0: number;
  u1: number;
  v1: number;
  /** Exact inner bulb/glass center for post-tint emissive glow */
  glowU: number;
  glowV: number;
  glowRadU: number;
  /** Optional warm ground pool cast onto stone porch / garden path */
  spillU?: number;
  spillV?: number;
  spillRx?: number;
  spillRy?: number;
  /** Staggered delay (sec) when evening begins so rooms & lamps turn on sequentially */
  eveningDelay: number;
  flickerPhase: number;
}

const FIXTURE_DEFS: readonly LightFixtureDef[] = [
  {
    id: 'win_ground_l',
    kind: 'window',
    sx: 106, sy: 4, sw: 46, sh: 50,
    u0: 0.425, v0: 0.349315, u1: 0.444167, v1: 0.370719,
    glowU: 0.4348, glowV: 0.3600, glowRadU: 0.014,
    spillU: 0.4348, spillV: 0.3835, spillRx: 0.016, spillRy: 0.007,
    eveningDelay: 0.08,
    flickerPhase: 0.4,
  },
  {
    id: 'win_door_porch',
    kind: 'door',
    sx: 158, sy: 4, sw: 82, sh: 104,
    u0: 0.460833, v0: 0.347603, u1: 0.495, v1: 0.392123,
    glowU: 0.4785, glowV: 0.3615, glowRadU: 0.020,
    spillU: 0.4768, spillV: 0.3885, spillRx: 0.026, spillRy: 0.011,
    eveningDelay: 0.36,
    flickerPhase: 1.7,
  },
  {
    id: 'win_ground_r',
    kind: 'window',
    sx: 246, sy: 4, sw: 44, sh: 54,
    u0: 0.4925, v0: 0.349315, u1: 0.510833, v1: 0.372432,
    glowU: 0.5013, glowV: 0.3600, glowRadU: 0.013,
    spillU: 0.5015, spillV: 0.3845, spillRx: 0.015, spillRy: 0.0065,
    eveningDelay: 0.58,
    flickerPhase: 2.9,
  },
  {
    id: 'win_attic_r',
    kind: 'window',
    sx: 56, sy: 4, sw: 44, sh: 44,
    u0: 0.470833, v0: 0.320205, u1: 0.489167, v1: 0.339041,
    glowU: 0.4798, glowV: 0.3292, glowRadU: 0.012,
    eveningDelay: 0.88,
    flickerPhase: 4.1,
  },
  {
    id: 'light_gh',
    kind: 'glasshouse',
    sx: 4, sy: 112, sw: 236, sh: 140,
    u0: 0.544167, v0: 0.330479, u1: 0.6425, v1: 0.390411,
    glowU: 0.5940, glowV: 0.3635, glowRadU: 0.044,
    spillU: 0.5940, spillV: 0.3915, spillRx: 0.042, spillRy: 0.011,
    eveningDelay: 1.15,
    flickerPhase: 5.0,
  },
  {
    id: 'lan_path_top',
    kind: 'lantern',
    sx: 298, sy: 112, sw: 44, sh: 60,
    u0: 0.444167, v0: 0.400685, u1: 0.4625, v1: 0.42637,
    glowU: 0.4529, glowV: 0.4131, glowRadU: 0.018,
    spillU: 0.4535, spillV: 0.4315, spillRx: 0.022, spillRy: 0.010,
    eveningDelay: 1.38,
    flickerPhase: 0.9,
  },
  {
    id: 'lan_cherry',
    kind: 'lantern',
    sx: 246, sy: 112, sw: 46, sh: 60,
    u0: 0.371667, v0: 0.377568, u1: 0.390833, v1: 0.403253,
    glowU: 0.3804, glowV: 0.3904, glowRadU: 0.017,
    spillU: 0.3810, spillV: 0.4095, spillRx: 0.020, spillRy: 0.009,
    eveningDelay: 1.54,
    flickerPhase: 2.3,
  },
  {
    id: 'lan_bed_left',
    kind: 'lantern',
    sx: 348, sy: 112, sw: 52, sh: 68,
    u0: 0.314167, v0: 0.535103, u1: 0.335833, v1: 0.564212,
    glowU: 0.3250, glowV: 0.5505, glowRadU: 0.019,
    spillU: 0.3255, spillV: 0.5765, spillRx: 0.024, spillRy: 0.011,
    eveningDelay: 1.68,
    flickerPhase: 3.6,
  },
  {
    id: 'win_attic_l',
    kind: 'window',
    sx: 4, sy: 4, sw: 46, sh: 46,
    u0: 0.426667, v0: 0.315925, u1: 0.445833, v1: 0.335616,
    glowU: 0.4363, glowV: 0.3258, glowRadU: 0.0125,
    eveningDelay: 1.92,
    flickerPhase: 5.7,
  },
];

// Exact chimney flue mouth in 2400x2336 panoramic UV
export const CHIMNEY_U = 1234 / 2400;
export const CHIMNEY_V = 648 / 2336;

// Water clip polygons in normalized world UV (2400x2336)
const UPPER_RIVER_POLY: [number, number][] = [
  [1225 / 2400, 360 / 2336],
  [1155 / 2400, 392 / 2336],
  [1118 / 2400, 412 / 2336],
  [1142 / 2400, 434 / 2336],
  [1260 / 2400, 454 / 2336],
  [1395 / 2400, 484 / 2336],
  [1490 / 2400, 522 / 2336],
  [1492 / 2400, 545 / 2336],
  [1422 / 2400, 580 / 2336],
  [1342 / 2400, 625 / 2336],
  [1325 / 2400, 648 / 2336],
  [1445 / 2400, 650 / 2336],
  [1492 / 2400, 616 / 2336],
  [1565 / 2400, 568 / 2336],
  [1590 / 2400, 535 / 2336],
  [1535 / 2400, 498 / 2336],
  [1390 / 2400, 466 / 2336],
  [1250 / 2400, 432 / 2336],
  [1206 / 2400, 405 / 2336],
  [1292 / 2400, 382 / 2336],
];

const BROOK_EAST_POLY: [number, number][] = [
  [1635 / 2400, 1995 / 2336],
  [1745 / 2400, 1982 / 2336],
  [1890 / 2400, 1976 / 2336],
  [2055 / 2400, 1960 / 2336],
  [2215 / 2400, 1922 / 2336],
  [2350 / 2400, 1882 / 2336],
  [2398 / 2400, 1875 / 2336],
  [2398 / 2400, 1978 / 2336],
  [2285 / 2400, 1998 / 2336],
  [2115 / 2400, 2032 / 2336],
  [1940 / 2400, 2048 / 2336],
  [1780 / 2400, 2075 / 2336],
  [1650 / 2400, 2115 / 2336],
  [1592 / 2400, 2065 / 2336],
];

const BROOK_SW_POLY: [number, number][] = [
  [1320 / 2400, 2095 / 2336],
  [1440 / 2400, 2165 / 2336],
  [1535 / 2400, 2255 / 2336],
  [1470 / 2400, 2310 / 2336],
  [1395 / 2400, 2335 / 2336],
  [1135 / 2400, 2335 / 2336],
  [1175 / 2400, 2245 / 2336],
  [1265 / 2400, 2185 / 2336],
];

// Streamline spines for flowing water ribbons
const UPPER_RIVER_SPINE: [number, number, number][] = [
  [1245 / 2400, 370 / 2336, 0.008],
  [1168 / 2400, 412 / 2336, 0.012],
  [1245 / 2400, 442 / 2336, 0.011],
  [1415 / 2400, 476 / 2336, 0.013],
  [1538 / 2400, 524 / 2336, 0.018],
  [1495 / 2400, 578 / 2336, 0.024],
  [1395 / 2400, 636 / 2336, 0.026],
];

const BROOK_EAST_SPINE: [number, number, number][] = [
  [2385 / 2400, 1924 / 2336, 0.019],
  [2235 / 2400, 1962 / 2336, 0.020],
  [2065 / 2400, 1995 / 2336, 0.021],
  [1885 / 2400, 2014 / 2336, 0.022],
  [1735 / 2400, 2036 / 2336, 0.022],
  [1615 / 2400, 2056 / 2336, 0.020],
];

const BROOK_SW_SPINE: [number, number, number][] = [
  [1395 / 2400, 2152 / 2336, 0.022],
  [1325 / 2400, 2212 / 2336, 0.026],
  [1255 / 2400, 2278 / 2336, 0.030],
  [1205 / 2400, 2328 / 2336, 0.032],
];

// Panoramic tree crowns for gentle multi-layered breeze sway
const PANORAMIC_CANOPIES: readonly {
  id: string;
  u0: number;
  v0: number;
  u1: number;
  v1: number;
  amp: number;
  phase: number;
}[] = [
  { id: 'cherry_main', u0: 0.250, v0: 0.202, u1: 0.476, v1: 0.365, amp: 0.014, phase: 0.0 },
  { id: 'cherry_west_top', u0: 0.006, v0: 0.262, u1: 0.238, v1: 0.432, amp: 0.015, phase: 1.4 },
  { id: 'cherry_west_low', u0: 0.004, v0: 0.418, u1: 0.188, v1: 0.602, amp: 0.016, phase: 2.7 },
  { id: 'oak_gh', u0: 0.592, v0: 0.212, u1: 0.785, v1: 0.336, amp: 0.012, phase: 3.8 },
  { id: 'oak_east', u0: 0.872, v0: 0.256, u1: 0.996, v1: 0.438, amp: 0.013, phase: 5.1 },
  { id: 'oak_valley', u0: 0.822, v0: 0.142, u1: 0.968, v1: 0.252, amp: 0.010, phase: 2.1 },
];

// Cherry blossom spawn zones in world UV
const CHERRY_SPAWN_ZONES: readonly [number, number, number, number][] = [
  [0.265, 0.215, 0.455, 0.355], // main courtyard cherry
  [0.018, 0.275, 0.215, 0.415], // upper-left cherry grove
  [0.012, 0.435, 0.165, 0.575], // lower-left cherry grove
];

interface SmokeWisp {
  u: number;
  v: number;
  vu: number;
  vv: number;
  age: number;
  life: number;
  r0: number;
  r1: number;
  rot: number;
  vrot: number;
  curlFreq: number;
  curlAmp: number;
  phase: number;
  alphaPeak: number;
  boosted: boolean;
}

interface WaterRipple {
  u: number;
  v: number;
  age: number;
  dur: number;
  maxRadU: number;
  rings: number;
  strength: number;
}

interface WorldPetal {
  u: number;
  v: number;
  fallDist: number;
  maxFall: number;
  vx: number;
  vy: number;
  spin: number;
  spinSpd: number;
  tilt: number;
  size: number;
  tint: string;
  burst: boolean;
}

interface Firefly {
  u: number;
  v: number;
  tu: number;
  tv: number;
  spd: number;
  pulsePh: number;
  pulseSpd: number;
  size: number;
  scatterT: number;
}

interface ValleyBirdFlock {
  active: boolean;
  cooldown: number;
  u: number;
  v: number;
  vu: number;
  vv: number;
  count: number;
  scale: number;
  seed: number;
}

function pointInPolygon(u: number, v: number, poly: readonly [number, number][]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i][0];
    const yi = poly[i][1];
    const xj = poly[j][0];
    const yj = poly[j][1];
    const intersect = yi > v !== yj > v && u < ((xj - xi) * (v - yi)) / (yj - yi + 1e-9) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

function sampleSpine(spine: readonly [number, number, number][], t: number): {
  u: number;
  v: number;
  du: number;
  dv: number;
  widthU: number;
} {
  const clamped = Math.max(0, Math.min(0.9999, t));
  const segs = spine.length - 1;
  const pos = clamped * segs;
  const idx = Math.min(segs - 1, Math.floor(pos));
  const f = pos - idx;
  const a = spine[idx];
  const b = spine[idx + 1];
  return {
    u: a[0] + (b[0] - a[0]) * f,
    v: a[1] + (b[1] - a[1]) * f,
    du: b[0] - a[0],
    dv: b[1] - a[1],
    widthU: a[2] + (b[2] - a[2]) * f,
  };
}

export interface TapInteractionResult {
  handled: boolean;
  kind?: 'chimney' | 'cottage' | 'water' | 'cherry';
  message?: string;
}

export interface LivingManorStats {
  smokeCount: number;
  rippleCount: number;
  petalCount: number;
  fireflyAlpha: number;
  avgWindowLight: number;
  avgLanternLight: number;
  fixtureLevels: Record<string, number>;
  canopyCachedCount: number;
}

export class LivingManorController {
  private smokeWisps: SmokeWisp[] = [];
  private smokeAcc = 0;
  private hearthBoost = 0;
  private lampTwinkleBoost = 0;
  private smokeStamps: Record<'day' | 'rain' | 'night', HTMLCanvasElement> | null = null;

  private fixtureLevels: number[] = FIXTURE_DEFS.map(() => 0);
  private lastTod: GameStateV5['tod'] | null = null;
  private eveningStartedAt = -10;
  private simTime = 0;

  private ripples: WaterRipple[] = [];
  private rainRippleAcc = 0;

  private petals: WorldPetal[] = [];
  private fireflies: Firefly[] = [];
  private fireflyMasterAlpha = 0;

  private flocks: ValleyBirdFlock[] = [
    { active: true, cooldown: 0, u: 0.16, v: 0.11, vu: 0.022, vv: -0.0022, count: 3, scale: 1.0, seed: 0.7 },
    { active: false, cooldown: 6.5, u: 0.88, v: 0.08, vu: -0.019, vv: 0.0018, count: 2, scale: 0.82, seed: 3.1 },
  ];

  private cloudSeeds = [
    { u: 0.18, v: 0.24, rx: 0.22, ry: 0.09, spd: 0.0068, alpha: 0.072 },
    { u: 0.62, v: 0.48, rx: 0.26, ry: 0.11, spd: 0.0056, alpha: 0.065 },
    { u: 0.36, v: 0.78, rx: 0.24, ry: 0.10, spd: 0.0062, alpha: 0.068 },
    { u: 0.84, v: 0.18, rx: 0.20, ry: 0.08, spd: 0.0074, alpha: 0.060 },
  ];

  private canopyCache = new Map<string, HTMLCanvasElement>();
  private lastEasterToastAt = -10;

  constructor() {
    this.initPetals();
    this.initFireflies();
    this.prewarmSmoke(6.8);
  }

  /** Continuous travelling valley breeze used across trees, flowers, smoke & petals */
  public sampleWind(u: number, v: number, time: number): number {
    const wave = Math.sin(time * 1.35 - u * 7.5 - v * 3.2);
    const gust = 0.68 + 0.32 * Math.sin(time * 0.44 - u * 4.2 + 0.8);
    return wave * gust;
  }

  private getSmokeStamps(): Record<'day' | 'rain' | 'night', HTMLCanvasElement> {
    if (this.smokeStamps) return this.smokeStamps;
    const makeStamp = (r: number, g: number, b: number) => {
      const c = document.createElement('canvas');
      c.width = 96;
      c.height = 96;
      const gx = c.getContext('2d')!;
      // 4 organic overlapping cloud lobes for natural hand-painted volume
      const lobes: [number, number, number, number][] = [
        [48, 50, 34, 0.52],
        [36, 46, 26, 0.38],
        [60, 44, 27, 0.36],
        [49, 36, 24, 0.32],
      ];
      for (const [cx, cy, rad, a] of lobes) {
        const grad = gx.createRadialGradient(cx, cy, 2, cx, cy, rad);
        grad.addColorStop(0, `rgba(${r}, ${g}, ${b}, ${a})`);
        grad.addColorStop(0.55, `rgba(${r}, ${g}, ${b}, ${a * 0.46})`);
        grad.addColorStop(1, `rgba(${r}, ${g}, ${b}, 0)`);
        gx.fillStyle = grad;
        gx.beginPath();
        gx.arc(cx, cy, rad, 0, Math.PI * 2);
        gx.fill();
      }
      return c;
    };
    this.smokeStamps = {
      day: makeStamp(252, 248, 241),
      rain: makeStamp(226, 235, 242),
      night: makeStamp(208, 218, 238),
    };
    return this.smokeStamps;
  }

  private spawnSmokeWisp(state: GameStateV5 | null, boosted = false): void {
    if (this.smokeWisps.length >= 58) return;
    const isCozy =
      boosted ||
      !state ||
      state.tod === 'evening' ||
      state.tod === 'morning' ||
      state.weather === 'rain' ||
      state.season === 'winter';

    const life = boosted ? 6.4 + Math.random() * 1.6 : 5.8 + Math.random() * 2.0;
    this.smokeWisps.push({
      u: CHIMNEY_U + (Math.random() - 0.5) * 0.0022,
      v: CHIMNEY_V + (Math.random() - 0.5) * 0.0014,
      vu: 0.0044 + Math.random() * 0.0024,
      vv: -(0.0150 + Math.random() * 0.0042) * (boosted ? 1.12 : 1.0),
      age: 0,
      life,
      r0: boosted ? 0.0056 : 0.0045 + Math.random() * 0.0012,
      r1: (boosted ? 0.029 : 0.023) + Math.random() * 0.005,
      rot: Math.random() * Math.PI * 2,
      vrot: (Math.random() - 0.5) * 0.40,
      curlFreq: 0.85 + Math.random() * 0.60,
      curlAmp: 0.0022 + Math.random() * 0.0016,
      phase: Math.random() * Math.PI * 2,
      alphaPeak: boosted ? 0.68 : isCozy ? 0.54 : 0.45,
      boosted,
    });
  }

  private prewarmSmoke(seconds: number): void {
    const step = 0.2;
    for (let t = 0; t < seconds; t += step) {
      this.stepSmoke(step, t, null);
    }
  }

  private stepSmoke(dt: number, time: number, state: GameStateV5 | null): void {
    const cozyMult =
      !state || state.tod === 'evening' || state.tod === 'morning' || state.weather === 'rain' || state.season === 'winter'
        ? 1.28
        : 1.04;
    // Natural hearth breathing cadence (not robotic metronome)
    const breath = 0.74 + 0.26 * Math.sin(time * 0.55) * Math.cos(time * 0.23 + 1.1);
    const interval = 0.27 / (cozyMult * breath);
    this.smokeAcc += dt;
    while (this.smokeAcc >= interval) {
      this.smokeAcc -= interval;
      this.spawnSmokeWisp(state, false);
    }

    if (this.hearthBoost > 0) {
      this.hearthBoost = Math.max(0, this.hearthBoost - dt * 0.65);
    }

    for (let i = this.smokeWisps.length - 1; i >= 0; i--) {
      const w = this.smokeWisps[i];
      w.age += dt;
      if (w.age >= w.life) {
        const last = this.smokeWisps.pop()!;
        if (i < this.smokeWisps.length) this.smokeWisps[i] = last;
        continue;
      }
      const k = w.age / w.life;
      // Buoyancy slows gently with altitude while catching the upper-right valley breeze
      const wind = 0.0068 + 0.0024 * Math.sin(time * 0.48 + w.phase * 0.5);
      const liftFactor = 1 - k * 0.46;
      const curl = Math.cos(w.age * w.curlFreq * 2.4 + w.phase) * w.curlAmp;
      w.u += (w.vu * (0.45 + k * 0.95) + wind * k + curl) * dt;
      w.v += w.vv * liftFactor * dt;
      w.rot += w.vrot * dt;
    }
  }

  private initPetals(): void {
    const tints = [
      'rgba(255, 224, 234, 0.88)',
      'rgba(252, 204, 220, 0.84)',
      'rgba(255, 238, 242, 0.90)',
      'rgba(246, 188, 210, 0.80)',
    ];
    for (let i = 0; i < 28; i++) {
      const p = this.makePetal(false, tints[i % tints.length]);
      p.fallDist = Math.random() * p.maxFall;
      p.u += p.vx * (p.fallDist / 0.018);
      p.v += p.fallDist;
      this.petals.push(p);
    }
  }

  private makePetal(burst: boolean, tint = 'rgba(255, 218, 230, 0.88)', customUv?: [number, number]): WorldPetal {
    const z = CHERRY_SPAWN_ZONES[Math.floor(Math.random() * CHERRY_SPAWN_ZONES.length)];
    const u = customUv ? customUv[0] + (Math.random() - 0.5) * 0.045 : z[0] + Math.random() * (z[2] - z[0]);
    const v = customUv ? customUv[1] + (Math.random() - 0.5) * 0.035 : z[1] + Math.random() * (z[3] - z[1]);
    return {
      u,
      v,
      fallDist: 0,
      maxFall: burst ? 0.14 + Math.random() * 0.11 : 0.12 + Math.random() * 0.16,
      vx: 0.011 + Math.random() * 0.010,
      vy: (burst ? 0.022 : 0.015) + Math.random() * 0.010,
      spin: Math.random() * Math.PI * 2,
      spinSpd: 2.2 + Math.random() * 2.6,
      tilt: Math.random() * Math.PI,
      size: 2.3 + Math.random() * 1.9,
      tint,
      burst,
    };
  }

  private initFireflies(): void {
    // Cluster fireflies naturally near the wooden bridge brook, cherry rocks, and flowerbeds
    const anchors: [number, number, number, number][] = [
      [0.54, 0.80, 0.88, 0.94], // southern wooden bridge & brook
      [0.50, 0.83, 0.78, 0.96], // extra bridge stream cluster
      [0.24, 0.36, 0.45, 0.62], // cherry tree & west lantern meadow
      [0.44, 0.44, 0.68, 0.68], // central & east flowerbeds
      [0.48, 0.20, 0.64, 0.29], // upper river bend
    ];
    for (let i = 0; i < 35; i++) {
      const a = anchors[i % anchors.length];
      const u = a[0] + Math.random() * (a[2] - a[0]);
      const v = a[1] + Math.random() * (a[3] - a[1]);
      this.fireflies.push({
        u,
        v,
        tu: a[0] + Math.random() * (a[2] - a[0]),
        tv: a[1] + Math.random() * (a[3] - a[1]),
        spd: 0.007 + Math.random() * 0.008,
        pulsePh: Math.random() * Math.PI * 2,
        pulseSpd: 1.45 + Math.random() * 1.15,
        size: 1.35 + Math.random() * 0.85,
        scatterT: 0,
      });
    }
  }

  /** Advance all living-world simulation states once per frame */
  public update(state: GameStateV5, dt: number, time: number): void {
    this.simTime = time;

    // Detect transition into evening so lights turn on sequentially
    if (this.lastTod !== state.tod) {
      if (state.tod === 'evening') {
        this.eveningStartedAt = time;
      }
      this.lastTod = state.tod;
    }

    if (this.lampTwinkleBoost > 0) {
      this.lampTwinkleBoost = Math.max(0, this.lampTwinkleBoost - dt * 0.9);
    }

    // 1. Update per-fixture light intensities:
    //    - Sunny daytime (morning / noon / golden): 0.0 (completely OFF!)
    //    - Rainy daytime: soft indoor shelter warmth (0.45 rooms/gh, 0.32 lanterns)
    //    - Evening (灯夜): sequential staggered warm-up to 1.0
    const sinceEvening = time - this.eveningStartedAt;
    for (let i = 0; i < FIXTURE_DEFS.length; i++) {
      const def = FIXTURE_DEFS[i];
      let target = 0;
      if (state.tod === 'evening') {
        target = sinceEvening >= def.eveningDelay ? 1.0 : 0.0;
      } else if (state.weather === 'rain') {
        target = def.kind === 'lantern' ? 0.32 : 0.46;
      } else {
        target = 0.0;
      }
      const rate = target > this.fixtureLevels[i] ? 2.4 : 2.0;
      this.fixtureLevels[i] += (target - this.fixtureLevels[i]) * Math.min(1, dt * rate);
      if (this.fixtureLevels[i] < 0.002 && target === 0) this.fixtureLevels[i] = 0;
    }

    // 2. Chimney smoke
    this.stepSmoke(dt, time, state);

    // 3. Water ripples + automatic raindrop splashes on both water bodies
    if (state.weather === 'rain') {
      this.rainRippleAcc += dt;
      while (this.rainRippleAcc >= 0.11) {
        this.rainRippleAcc -= 0.11;
        if (this.ripples.length < 34) {
          const pick = Math.random();
          let s;
          if (pick < 0.52) s = sampleSpine(BROOK_EAST_SPINE, Math.random());
          else if (pick < 0.78) s = sampleSpine(BROOK_SW_SPINE, Math.random());
          else s = sampleSpine(UPPER_RIVER_SPINE, Math.random());
          this.ripples.push({
            u: s.u + (Math.random() - 0.5) * s.widthU * 0.9,
            v: s.v + (Math.random() - 0.5) * s.widthU * 0.65,
            age: 0,
            dur: 0.75 + Math.random() * 0.35,
            maxRadU: 0.0055 + Math.random() * 0.0045,
            rings: 2,
            strength: 0.55,
          });
        }
      }
    }
    for (let i = this.ripples.length - 1; i >= 0; i--) {
      const rp = this.ripples[i];
      rp.age += dt;
      if (rp.age >= rp.dur) {
        const last = this.ripples.pop()!;
        if (i < this.ripples.length) this.ripples[i] = last;
      }
    }

    // 4. World-space cherry blossom petals
    for (let i = this.petals.length - 1; i >= 0; i--) {
      const p = this.petals[i];
      const wind = 0.75 + 0.45 * this.sampleWind(p.u, p.v, time);
      const swayU = Math.sin(time * 2.1 + p.tilt * 3) * 0.0045;
      p.u += (p.vx * wind + swayU) * dt;
      const dv = p.vy * dt;
      p.v += dv;
      p.fallDist += dv;
      p.spin += p.spinSpd * dt;
      if (p.fallDist >= p.maxFall || p.u > 1.02 || p.v > 1.02) {
        if (p.burst) {
          const last = this.petals.pop()!;
          if (i < this.petals.length) this.petals[i] = last;
        } else {
          Object.assign(p, this.makePetal(false, p.tint));
        }
      }
    }

    // 5. Nighttime fireflies
    const ffTarget = state.tod === 'evening' ? (state.weather === 'rain' ? 0.38 : 1.0) : 0.0;
    this.fireflyMasterAlpha += (ffTarget - this.fireflyMasterAlpha) * Math.min(1, dt * 1.6);
    if (this.fireflyMasterAlpha > 0.01) {
      for (const f of this.fireflies) {
        if (f.scatterT > 0) f.scatterT = Math.max(0, f.scatterT - dt);
        const du = f.tu - f.u;
        const dv = f.tv - f.v;
        const dist = Math.hypot(du, dv);
        if (dist < 0.008) {
          f.tu = Math.max(0.16, Math.min(0.94, f.u + (Math.random() - 0.5) * 0.14));
          f.tv = Math.max(0.18, Math.min(0.96, f.v + (Math.random() - 0.5) * 0.12));
        } else {
          const boost = f.scatterT > 0 ? 2.6 : 1.0;
          f.u += ((du / dist) * f.spd * boost + Math.sin(time * 1.9 + f.pulsePh) * 0.003) * dt;
          f.v += ((dv / dist) * f.spd * boost + Math.cos(time * 1.6 + f.pulsePh) * 0.0025) * dt;
        }
      }
    }

    // 6. Clear-day distant valley bird flocks
    const birdsAllowed = state.tod !== 'evening' && state.weather === 'sunny';
    for (const fl of this.flocks) {
      if (!fl.active) {
        if (!birdsAllowed) continue;
        fl.cooldown -= dt;
        if (fl.cooldown <= 0) {
          const fromLeft = Math.random() > 0.42;
          fl.active = true;
          fl.u = fromLeft ? -0.04 : 1.04;
          fl.v = 0.055 + Math.random() * 0.155;
          const spd = 0.018 + Math.random() * 0.008;
          fl.vu = fromLeft ? spd : -spd;
          fl.vv = (Math.random() - 0.5) * 0.003;
          fl.count = 2 + (Math.random() > 0.45 ? 1 : 0);
          fl.scale = 0.78 + Math.random() * 0.36;
          fl.seed = Math.random() * 10;
        }
      } else {
        fl.u += fl.vu * dt;
        fl.v += (fl.vv + Math.sin(time * 0.7 + fl.seed) * 0.0012) * dt;
        if (fl.u < -0.08 || fl.u > 1.08) {
          fl.active = false;
          fl.cooldown = 7 + Math.random() * 8;
        }
      }
    }
  }

  /** Instantly settle light transitions (useful for deterministic snapshot verification) */
  public snapLightingToCurrentState(state: GameStateV5): void {
    this.lastTod = state.tod;
    this.eveningStartedAt = this.simTime - 10;
    for (let i = 0; i < FIXTURE_DEFS.length; i++) {
      const def = FIXTURE_DEFS[i];
      if (state.tod === 'evening') this.fixtureLevels[i] = 1.0;
      else if (state.weather === 'rain') this.fixtureLevels[i] = def.kind === 'lantern' ? 0.32 : 0.46;
      else this.fixtureLevels[i] = 0.0;
    }
    this.fireflyMasterAlpha = state.tod === 'evening' ? (state.weather === 'rain' ? 0.38 : 1.0) : 0.0;
  }

  /** Effective 0..1 intensity for player-built `pr_lantern` props */
  public getPlayerLanternIntensity(state: GameStateV5, time: number): number {
    // Mirror the courtyard lanterns (`lan_path_top`, index 5) so player lanterns light up in sync!
    const base = this.fixtureLevels[5] ?? (state.tod === 'evening' ? 1 : state.weather === 'rain' ? 0.32 : 0);
    if (base <= 0.005) return 0;
    const breath = 0.93 + 0.07 * Math.sin(time * 3.1 + 1.4);
    return Math.min(1, base * breath);
  }

  private fixtureFlicker(def: LightFixtureDef, time: number): number {
    // Gentle hearth/candle warmth modulation + occasional subtle study-lamp dim in attic
    const wave =
      0.93 +
      0.045 * Math.sin(time * 2.6 + def.flickerPhase) +
      0.025 * Math.sin(time * 6.1 + def.flickerPhase * 2.1);
    let lifeDip = 1.0;
    if (def.id === 'win_attic_l') {
      const cycle = (time * 0.045 + 0.3) % 1;
      if (cycle > 0.78 && cycle < 0.92) {
        const k = Math.sin(((cycle - 0.78) / 0.14) * Math.PI);
        lifeDip = 1 - k * 0.24;
      }
    }
    const twinkle = 1 + this.lampTwinkleBoost * 0.16 * Math.sin(time * 14 + def.flickerPhase);
    return Math.max(0.65, Math.min(1.15, wave * lifeDip * twinkle));
  }

  /** LAYER 0.2: Flowing river & brook water shimmer + rain/tap ripples */
  public drawWaterAndRipples(
    ctx: CanvasRenderingContext2D,
    state: GameStateV5,
    time: number,
    mw: number,
    viewW: number,
    viewH: number,
    uvToScreen: UvToScreenFn,
  ): void {
    const isNight = state.tod === 'evening';
    const isRain = state.weather === 'rain';

    const waterBodies: {
      poly: [number, number][];
      spine: [number, number, number][];
      ribbons: number;
      flowDir: 1 | -1;
      glintCount: number;
    }[] = [
      { poly: UPPER_RIVER_POLY, spine: UPPER_RIVER_SPINE, ribbons: 9, flowDir: 1, glintCount: 12 },
      { poly: BROOK_EAST_POLY, spine: BROOK_EAST_SPINE, ribbons: 12, flowDir: 1, glintCount: 16 },
      { poly: BROOK_SW_POLY, spine: BROOK_SW_SPINE, ribbons: 9, flowDir: 1, glintCount: 10 },
    ];

    for (const wb of waterBodies) {
      // Quick bounding frustum check in screen space
      let minX = Infinity;
      let maxX = -Infinity;
      let minY = Infinity;
      let maxY = -Infinity;
      const scrPoly = wb.poly.map(([u, v]) => {
        const s = uvToScreen(u, v);
        if (s.x < minX) minX = s.x;
        if (s.x > maxX) maxX = s.x;
        if (s.y < minY) minY = s.y;
        if (s.y > maxY) maxY = s.y;
        return s;
      });
      if (maxX < -40 || minX > viewW + 40 || maxY < -40 || minY > viewH + 40) continue;

      ctx.save();
      ctx.beginPath();
      scrPoly.forEach((pt, idx) => {
        if (idx === 0) ctx.moveTo(pt.x, pt.y);
        else ctx.lineTo(pt.x, pt.y);
      });
      ctx.closePath();
      ctx.clip();

      // 1. Flowing current ribbons gliding downstream along the spine
      ctx.lineCap = 'round';
      for (let i = 0; i < wb.ribbons; i++) {
        const lane = ((i * 0.618) % 1) - 0.5; // -0.5 .. +0.5 across channel width
        const prog = (time * (0.11 + (i % 3) * 0.025) * wb.flowDir + i / wb.ribbons) % 1;
        const pA = sampleSpine(wb.spine, Math.max(0.02, prog - 0.06));
        const pB = sampleSpine(wb.spine, Math.min(0.98, prog + 0.06));
        const len = Math.hypot(pA.du, pA.dv) || 1;
        const nx = -pA.dv / len;
        const ny = pA.du / len;
        const lat = lane * pA.widthU * 0.85;
        const sA = uvToScreen(pA.u + nx * lat, pA.v + ny * lat);
        const sB = uvToScreen(pB.u + nx * lat, pB.v + ny * lat);

        const fade = Math.sin(prog * Math.PI);
        const alpha = (isNight ? 0.16 : isRain ? 0.18 : 0.24) * fade;
        ctx.strokeStyle = isNight
          ? `rgba(182, 214, 248, ${alpha.toFixed(3)})`
          : `rgba(255, 252, 238, ${alpha.toFixed(3)})`;
        ctx.lineWidth = Math.max(1.0, mw * 0.0011);
        ctx.beginPath();
        ctx.moveTo(sA.x, sA.y);
        ctx.quadraticCurveTo(
          (sA.x + sB.x) * 0.5 + Math.sin(time * 2.2 + i) * 2.5,
          (sA.y + sB.y) * 0.5 + Math.cos(time * 1.9 + i) * 1.8,
          sB.x,
          sB.y,
        );
        ctx.stroke();
      }

      // 2. Twinkling sun/moonlight water glints
      if (!isRain) {
        for (let g = 0; g < wb.glintCount; g++) {
          const tPos = ((g * 0.381966 + time * 0.028) % 0.94) + 0.03;
          const lane = Math.sin(g * 4.7 + time * 0.45) * 0.42;
          const sp = sampleSpine(wb.spine, tPos);
          const len = Math.hypot(sp.du, sp.dv) || 1;
          const gu = sp.u + (-sp.dv / len) * sp.widthU * lane;
          const gv = sp.v + (sp.du / len) * sp.widthU * lane;
          const twinkle = Math.pow(0.5 + 0.5 * Math.sin(time * 3.4 + g * 2.3), 4);
          if (twinkle < 0.18) continue;
          const pt = uvToScreen(gu, gv);
          const rx = Math.max(1.5, mw * 0.0019 * (0.6 + twinkle * 0.7));
          const ry = rx * 0.42;
          ctx.fillStyle = isNight
            ? `rgba(205, 228, 255, ${(0.42 * twinkle).toFixed(3)})`
            : `rgba(255, 250, 224, ${(0.62 * twinkle).toFixed(3)})`;
          ctx.beginPath();
          ctx.ellipse(pt.x, pt.y, rx, ry, -0.18, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // 3. Expanding concentric water ripples (from rain or user tap!)
      for (const rp of this.ripples) {
        if (!pointInPolygon(rp.u, rp.v, wb.poly)) continue;
        const sc = uvToScreen(rp.u, rp.v);
        const k = rp.age / rp.dur;
        for (let ring = 0; ring < rp.rings; ring++) {
          const rk = Math.max(0, k - ring * 0.18) / (1 - ring * 0.18);
          if (rk <= 0 || rk >= 1) continue;
          const radPx = Math.max(2, mw * rp.maxRadU * (0.15 + rk * 0.85));
          const alpha = (1 - rk) * 0.56 * rp.strength;
          ctx.strokeStyle = isNight
            ? `rgba(198, 226, 255, ${alpha.toFixed(3)})`
            : `rgba(255, 254, 246, ${alpha.toFixed(3)})`;
          ctx.lineWidth = ring === 0 ? 1.35 : 0.95;
          ctx.beginPath();
          ctx.ellipse(sc.x, sc.y, radPx, radPx * 0.58, 0, 0, Math.PI * 2);
          ctx.stroke();
        }
      }

      ctx.restore();
    }
  }

  private getPanoramicCanopy(
    def: (typeof PANORAMIC_CANOPIES)[number],
    streamer: WorldChunkStreamer,
  ): HTMLCanvasElement | null {
    const cached = this.canopyCache.get(def.id);
    if (cached) return cached;

    // Verify all intersecting tiles in worldStreamer are ready before baking patch
    const c0 = Math.max(0, Math.floor(def.u0 * TILE_COLS));
    const c1 = Math.min(TILE_COLS - 1, Math.floor(def.u1 * TILE_COLS));
    const r0 = Math.max(0, Math.floor(def.v0 * TILE_ROWS));
    const r1 = Math.min(TILE_ROWS - 1, Math.floor(def.v1 * TILE_ROWS));
    for (let r = r0; r <= r1; r++) {
      for (let c = c0; c <= c1; c++) {
        if (!streamer.getTileSource(r, c)) return null;
      }
    }

    const cw = Math.max(48, Math.round((def.u1 - def.u0) * 2400 * 0.5));
    const ch = Math.max(48, Math.round((def.v1 - def.v0) * 2336 * 0.5));
    const canvas = document.createElement('canvas');
    canvas.width = cw;
    canvas.height = ch;
    const g = canvas.getContext('2d')!;

    // Blit intersecting high-res tiles into canopy patch space
    const spanU = def.u1 - def.u0;
    const spanV = def.v1 - def.v0;
    for (let r = r0; r <= r1; r++) {
      for (let c = c0; c <= c1; c++) {
        const src = streamer.getTileSource(r, c)!;
        const tu0 = c / TILE_COLS;
        const tv0 = r / TILE_ROWS;
        const dx = ((tu0 - def.u0) / spanU) * cw;
        const dy = ((tv0 - def.v0) / spanV) * ch;
        const dw = (1 / TILE_COLS / spanU) * cw;
        const dh = (1 / TILE_ROWS / spanV) * ch;
        g.drawImage(src, dx, dy, dw, dh);
      }
    }

    // Soft radial alpha feathering so swaying crowns blend invisibly with trunks/background
    g.globalCompositeOperation = 'destination-in';
    const rad = g.createRadialGradient(
      cw * 0.5,
      ch * 0.48,
      Math.min(cw, ch) * 0.12,
      cw * 0.5,
      ch * 0.48,
      Math.min(cw, ch) * 0.49,
    );
    rad.addColorStop(0, 'rgba(0,0,0,0.88)');
    rad.addColorStop(0.62, 'rgba(0,0,0,0.62)');
    rad.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = rad;
    g.fillRect(0, 0, cw, ch);

    this.canopyCache.set(def.id, canvas);
    return canvas;
  }

  /** LAYER 0.4: Panoramic swaying tree crowns across cherry groves & valley oaks */
  public drawPanoramicCanopies(
    ctx: CanvasRenderingContext2D,
    streamer: WorldChunkStreamer,
    time: number,
    viewW: number,
    viewH: number,
    uvToScreen: UvToScreenFn,
  ): void {
    for (const def of PANORAMIC_CANOPIES) {
      const p0 = uvToScreen(def.u0, def.v0);
      const p1 = uvToScreen(def.u1, def.v1);
      const pw = p1.x - p0.x;
      const ph = p1.y - p0.y;
      if (p0.x + pw < -30 || p0.x > viewW + 30 || p0.y + ph < -30 || p0.y > viewH + 30) continue;

      const patch = this.getPanoramicCanopy(def, streamer);
      if (!patch) continue;

      const cu = (def.u0 + def.u1) * 0.5;
      const cv = (def.v0 + def.v1) * 0.5;
      const shear = this.sampleWind(cu, cv, time + def.phase * 0.3) * def.amp;
      const bob = Math.cos(time * 1.15 + def.phase) * 0.85;

      ctx.save();
      ctx.translate(p0.x + pw * 0.5, p0.y + ph);
      ctx.transform(1, 0, shear, 1, 0, bob);
      ctx.globalAlpha = 0.72;
      ctx.drawImage(patch, -pw * 0.5, -ph, pw, ph);
      ctx.restore();
    }
  }

  /** LAYER 0.6: Pre-tint cottage window, door, glasshouse & lantern lit patches + daytime window glint */
  public drawPreTintArchitecturalLights(
    ctx: CanvasRenderingContext2D,
    lightsAtlas: HTMLImageElement | undefined,
    state: GameStateV5,
    time: number,
    viewW: number,
    viewH: number,
    uvToScreen: UvToScreenFn,
  ): void {
    // Subtle daytime sky reflection shimmer across unlit cottage windows in sunny weather
    if (state.tod !== 'evening' && state.weather === 'sunny') {
      const sheen = Math.pow(0.5 + 0.5 * Math.sin(time * 0.65), 6);
      if (sheen > 0.06) {
        for (const def of FIXTURE_DEFS) {
          if (def.kind !== 'window') continue;
          const c = uvToScreen(def.glowU, def.glowV);
          if (c.x < -30 || c.x > viewW + 30 || c.y < -30 || c.y > viewH + 30) continue;
          const p0 = uvToScreen(def.u0, def.v0);
          const p1 = uvToScreen(def.u1, def.v1);
          const w = (p1.x - p0.x) * 0.42;
          const h = (p1.y - p0.y) * 0.44;
          ctx.save();
          ctx.fillStyle = `rgba(226, 240, 255, ${(0.16 * sheen).toFixed(3)})`;
          ctx.fillRect(c.x - w * 0.5, c.y - h * 0.5, w, h);
          ctx.restore();
        }
      }
    }

    if (!lightsAtlas || !lightsAtlas.complete || lightsAtlas.naturalWidth === 0) return;

    for (let i = 0; i < FIXTURE_DEFS.length; i++) {
      const baseAlpha = this.fixtureLevels[i];
      if (baseAlpha <= 0.004) continue;

      const def = FIXTURE_DEFS[i];
      const p0 = uvToScreen(def.u0, def.v0);
      const p1 = uvToScreen(def.u1, def.v1);
      const dw = p1.x - p0.x;
      const dh = p1.y - p0.y;
      if (p1.x < -20 || p0.x > viewW + 20 || p1.y < -20 || p0.y > viewH + 20) continue;

      const flick = this.fixtureFlicker(def, time);
      ctx.save();
      ctx.globalAlpha = Math.min(1, baseAlpha * flick);
      ctx.drawImage(lightsAtlas, def.sx, def.sy, def.sw, def.sh, p0.x, p0.y, dw, dh);
      ctx.restore();
    }
  }

  /** LAYER 0.8: Drifting soft valley cloud shadows during sunny daytime */
  public drawCloudShadows(
    ctx: CanvasRenderingContext2D,
    state: GameStateV5,
    time: number,
    mw: number,
    mh: number,
    viewW: number,
    viewH: number,
    uvToScreen: UvToScreenFn,
  ): void {
    if (state.tod === 'evening' || state.weather === 'rain') return;

    ctx.save();
    ctx.globalCompositeOperation = 'multiply';
    for (const cl of this.cloudSeeds) {
      const u = ((cl.u + time * cl.spd) % 1.44) - 0.22;
      const v = cl.v + Math.sin(time * 0.12 + cl.u * 5) * 0.025;
      const sc = uvToScreen(u, v);
      const rx = cl.rx * mw;
      const ry = cl.ry * mh;
      if (sc.x + rx < 0 || sc.x - rx > viewW || sc.y + ry < 0 || sc.y - ry > viewH) continue;

      const g = ctx.createRadialGradient(sc.x, sc.y, rx * 0.1, sc.x, sc.y, rx);
      g.addColorStop(0, `rgba(198, 206, 188, ${cl.alpha * 1.4})`);
      g.addColorStop(0.6, `rgba(218, 224, 210, ${cl.alpha * 0.7})`);
      g.addColorStop(1, 'rgba(255, 255, 255, 0)');
      ctx.fillStyle = g;
      ctx.save();
      ctx.translate(sc.x, sc.y);
      ctx.scale(1, ry / rx);
      ctx.beginPath();
      ctx.arc(0, 0, rx, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    ctx.restore();
  }

  /** LAYER 4A: Distant valley birds & world-space cherry blossom petals */
  public drawDayBirdsAndPetals(
    ctx: CanvasRenderingContext2D,
    state: GameStateV5,
    time: number,
    mw: number,
    viewW: number,
    viewH: number,
    uvToScreen: UvToScreenFn,
  ): void {
    // 1. Graceful distant bird flocks gliding over the upper river & pine ridges
    if (state.tod !== 'evening' && state.weather === 'sunny') {
      for (const fl of this.flocks) {
        if (!fl.active) continue;
        const dir = fl.vu >= 0 ? 1 : -1;
        for (let b = 0; b < fl.count; b++) {
          const bu = fl.u - dir * b * 0.013;
          const bv = fl.v + (b % 2 === 0 ? 1 : -1) * b * 0.0055;
          const sc = uvToScreen(bu, bv);
          if (sc.x < -30 || sc.x > viewW + 30 || sc.y < -30 || sc.y > viewH + 30) continue;

          // Alternate between gentle wingbeats and peaceful soaring glide
          const flapCycle = (time * 0.85 + fl.seed + b * 0.3) % 1;
          const wingY = flapCycle < 0.58 ? Math.sin(flapCycle * (Math.PI * 4 / 0.58)) * 2.8 : -1.1;
          const sz = Math.max(3.2, mw * 0.0032 * fl.scale * (1 - b * 0.08));

          ctx.save();
          ctx.translate(sc.x, sc.y);
          ctx.strokeStyle = 'rgba(58, 52, 44, 0.58)';
          ctx.lineWidth = 1.15;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(-sz, wingY);
          ctx.quadraticCurveTo(-sz * 0.42, -sz * 0.45 + wingY * 0.35, 0, 0);
          ctx.quadraticCurveTo(sz * 0.42, -sz * 0.45 + wingY * 0.35, sz, wingY);
          ctx.stroke();
          ctx.restore();
        }
      }
    }

    // 2. World-space cherry petals drifting from the cherry blossom trees
    const isNight = state.tod === 'evening';
    for (const p of this.petals) {
      const sc = uvToScreen(p.u, p.v);
      if (sc.x < -18 || sc.x > viewW + 18 || sc.y < -18 || sc.y > viewH + 18) continue;

      const lifeK = p.fallDist / p.maxFall;
      const fade = lifeK < 0.12 ? lifeK / 0.12 : lifeK > 0.82 ? (1 - lifeK) / 0.18 : 1.0;
      const sz = p.size * Math.max(0.85, Math.min(1.45, mw / 1500));
      const flipW = Math.max(0.28, Math.abs(Math.cos(p.spin)));

      // Soft ground shadow as petal nears the grass/cobblestone
      if (!isNight && lifeK > 0.45) {
        const shDist = (1 - lifeK) * 16 + 2;
        ctx.fillStyle = `rgba(28, 22, 16, ${(0.14 * fade).toFixed(3)})`;
        ctx.beginPath();
        ctx.ellipse(sc.x + shDist * 0.5, sc.y + shDist, sz * 0.75, sz * 0.35, 0, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.save();
      ctx.globalAlpha = fade * (isNight ? 0.48 : 0.92);
      ctx.translate(sc.x, sc.y);
      ctx.rotate(p.spin * 0.45 + p.tilt);
      ctx.fillStyle = isNight ? 'rgba(218, 206, 232, 0.85)' : p.tint;
      ctx.beginPath();
      ctx.ellipse(0, 0, sz * flipW, sz * 0.56, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  /** LAYER 4C: Post-tint warm emissive window/lantern glow, ground spill, chimney smoke & fireflies */
  public drawPostTintNightAndSmoke(
    ctx: CanvasRenderingContext2D,
    state: GameStateV5,
    time: number,
    mw: number,
    mh: number,
    viewW: number,
    viewH: number,
    uvToScreen: UvToScreenFn,
  ): void {
    const isNight = state.tod === 'evening';
    const isRain = state.weather === 'rain';

    // 1. Morning valley mist ribbon hovering softly over the distant river bend
    if (state.tod === 'morning') {
      ctx.save();
      for (let m = 0; m < 3; m++) {
        const mu = 0.48 + m * 0.08 + Math.sin(time * 0.18 + m * 2) * 0.025;
        const mv = 0.185 + m * 0.024;
        const mp = uvToScreen(mu, mv);
        const rx = mw * 0.14;
        const ry = mh * 0.036;
        const g = ctx.createRadialGradient(mp.x, mp.y, 4, mp.x, mp.y, rx);
        g.addColorStop(0, 'rgba(238, 248, 250, 0.20)');
        g.addColorStop(1, 'rgba(238, 248, 250, 0)');
        ctx.fillStyle = g;
        ctx.save();
        ctx.translate(mp.x, mp.y);
        ctx.scale(1, ry / rx);
        ctx.beginPath();
        ctx.arc(0, 0, rx, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
      ctx.restore();
    }

    // 2. Post-tint warm emissive window cores, lantern halos & ground light pools (`screen` blend)
    //    Punches rich golden-amber light cleanly through the evening twilight indigo tint!
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    for (let i = 0; i < FIXTURE_DEFS.length; i++) {
      const base = this.fixtureLevels[i];
      if (base <= 0.01) continue;

      const def = FIXTURE_DEFS[i];
      const gp = uvToScreen(def.glowU, def.glowV);
      if (gp.x < -120 || gp.x > viewW + 120 || gp.y < -120 || gp.y > viewH + 120) continue;

      const flick = this.fixtureFlicker(def, time);
      const strength = base * flick * (isNight ? 1.0 : 0.42);
      const rad = mw * def.glowRadU * (0.94 + 0.06 * flick);

      // Warm core & halo around window pane / lantern bulb
      const g = ctx.createRadialGradient(gp.x, gp.y, 1, gp.x, gp.y, rad);
      if (def.kind === 'window' || def.kind === 'door') {
        g.addColorStop(0, `rgba(255, 222, 138, ${(0.76 * strength).toFixed(3)})`);
        g.addColorStop(0.42, `rgba(255, 186, 86, ${(0.38 * strength).toFixed(3)})`);
        g.addColorStop(1, 'rgba(255, 168, 64, 0)');
      } else if (def.kind === 'glasshouse') {
        g.addColorStop(0, `rgba(255, 228, 152, ${(0.46 * strength).toFixed(3)})`);
        g.addColorStop(0.55, `rgba(255, 198, 102, ${(0.22 * strength).toFixed(3)})`);
        g.addColorStop(1, 'rgba(255, 180, 82, 0)');
      } else {
        g.addColorStop(0, `rgba(255, 236, 168, ${(0.82 * strength).toFixed(3)})`);
        g.addColorStop(0.38, `rgba(255, 202, 106, ${(0.40 * strength).toFixed(3)})`);
        g.addColorStop(1, 'rgba(255, 178, 76, 0)');
      }
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(gp.x, gp.y, rad, 0, Math.PI * 2);
      ctx.fill();

      // Warm ground light pool cast onto stone porch & garden path at night
      if (def.spillU !== undefined && def.spillV !== undefined && def.spillRx && def.spillRy) {
        const sp = uvToScreen(def.spillU, def.spillV);
        const srx = mw * def.spillRx;
        const sry = mh * def.spillRy;
        const sg = ctx.createRadialGradient(sp.x, sp.y, 1, sp.x, sp.y, srx);
        sg.addColorStop(0, `rgba(255, 206, 118, ${(0.40 * strength).toFixed(3)})`);
        sg.addColorStop(0.6, `rgba(255, 182, 84, ${(0.16 * strength).toFixed(3)})`);
        sg.addColorStop(1, 'rgba(255, 168, 72, 0)');
        ctx.fillStyle = sg;
        ctx.save();
        ctx.translate(sp.x, sp.y);
        ctx.scale(1, sry / srx);
        ctx.beginPath();
        ctx.arc(0, 0, srx, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }
    ctx.restore();

    // 3. Organic Volumetric Chimney Smoke (multi-lobed pre-baked stamps + hearth ember glow at flue)
    const fluePt = uvToScreen(CHIMNEY_U, CHIMNEY_V);
    if (fluePt.x > -180 && fluePt.x < viewW + 180 && fluePt.y > -80 && fluePt.y < viewH + 260) {
      // Subtle warm hearth glow right inside the chimney mouth at night or during hearth boost
      if (isNight || this.hearthBoost > 0.05) {
        const ember = (isNight ? 0.36 : 0) + this.hearthBoost * 0.45;
        const eg = ctx.createRadialGradient(fluePt.x, fluePt.y + 1, 1, fluePt.x, fluePt.y - 2, mw * 0.009);
        eg.addColorStop(0, `rgba(255, 192, 108, ${Math.min(0.65, ember).toFixed(3)})`);
        eg.addColorStop(1, 'rgba(255, 152, 72, 0)');
        ctx.save();
        ctx.globalCompositeOperation = 'screen';
        ctx.fillStyle = eg;
        ctx.beginPath();
        ctx.arc(fluePt.x, fluePt.y - 1, mw * 0.009, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }

    const stamps = this.getSmokeStamps();
    const stamp = isNight ? stamps.night : isRain ? stamps.rain : stamps.day;
    for (const w of this.smokeWisps) {
      const sp = uvToScreen(w.u, w.v);
      if (sp.x < -120 || sp.x > viewW + 120 || sp.y < -120 || sp.y > viewH + 120) continue;

      const k = w.age / w.life;
      // Smooth bell-curve fade: gentle emerge from flue (0..0.14), billowy rise, soft dissolve (0.4..1.0)
      const env = k < 0.14 ? k / 0.14 : Math.pow(1 - (k - 0.14) / 0.86, 1.45);
      const alpha = w.alphaPeak * env * (isNight ? 0.78 : 1.0);
      if (alpha <= 0.006) continue;

      const rad = mw * (w.r0 + (w.r1 - w.r0) * Math.pow(k, 0.78));
      const stretchX = 1 + k * 0.34;
      const stretchY = 1 - k * 0.08;

      ctx.save();
      ctx.globalAlpha = Math.min(0.85, alpha);
      ctx.translate(sp.x, sp.y);
      ctx.rotate(w.rot);
      ctx.scale(stretchX, stretchY);
      ctx.drawImage(stamp, -rad, -rad, rad * 2, rad * 2);
      ctx.restore();
    }

    // 4. Nighttime Bioluminescent Fireflies
    if (this.fireflyMasterAlpha > 0.01) {
      ctx.save();
      ctx.globalCompositeOperation = 'screen';
      for (const f of this.fireflies) {
        const fp = uvToScreen(f.u, f.v);
        if (fp.x < -24 || fp.x > viewW + 24 || fp.y < -24 || fp.y > viewH + 24) continue;

        // Authentic firefly flash envelope: warm glow swells smoothly and rests dimly between pulses
        const raw = 0.5 + 0.5 * Math.sin(time * f.pulseSpd + f.pulsePh);
        const pulse = Math.pow(raw, 2.2);
        const a = this.fireflyMasterAlpha * (0.18 + 0.82 * pulse);
        if (a < 0.04) continue;

        const rCore = f.size * Math.max(0.9, Math.min(1.30, mw / 1600));
        const rHalo = rCore * (2.6 + pulse * 1.6);
        const hg = ctx.createRadialGradient(fp.x, fp.y, 0.4, fp.x, fp.y, rHalo);
        hg.addColorStop(0, `rgba(248, 255, 176, ${(0.95 * a).toFixed(3)})`);
        hg.addColorStop(0.38, `rgba(186, 244, 96, ${(0.45 * a).toFixed(3)})`);
        hg.addColorStop(1, 'rgba(132, 214, 64, 0)');
        ctx.fillStyle = hg;
        ctx.beginPath();
        ctx.arc(fp.x, fp.y, rHalo, 0, Math.PI * 2);
        ctx.fill();

        // Crisp luminous firefly pinpoint center
        ctx.fillStyle = `rgba(255, 254, 214, ${(0.92 * a).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(fp.x, fp.y, Math.max(1.0, rCore * 0.72), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  /** Trigger extra billowy smoke puffs from the cottage chimney */
  public triggerChimneyPuff(state: GameStateV5): void {
    this.hearthBoost = 1.0;
    for (let i = 0; i < 5; i++) {
      this.spawnSmokeWisp(state, true);
      const last = this.smokeWisps[this.smokeWisps.length - 1];
      if (last) {
        last.age = i * 0.14;
        last.u += i * 0.0014;
        last.v -= i * 0.0032;
      }
    }
  }

  /** Trigger concentric water ripples at (u, v) */
  public triggerWaterRipple(u: number, v: number): void {
    this.ripples.push({
      u,
      v,
      age: 0,
      dur: 1.35,
      maxRadU: 0.016,
      rings: 3,
      strength: 1.0,
    });
    for (const f of this.fireflies) {
      if (Math.hypot(f.u - u, f.v - v) < 0.09) {
        f.scatterT = 1.2;
        f.tu = Math.max(0.15, Math.min(0.95, f.u + (Math.random() - 0.5) * 0.12));
        f.tv = Math.max(0.18, Math.min(0.95, f.v - 0.04 - Math.random() * 0.06));
      }
    }
  }

  /** Trigger a fluttering shower of pink cherry blossom petals */
  public triggerCherryShower(u: number, v: number): void {
    const tints = [
      'rgba(255, 224, 234, 0.92)',
      'rgba(252, 200, 218, 0.90)',
      'rgba(255, 240, 244, 0.94)',
    ];
    for (let i = 0; i < 10; i++) {
      if (this.petals.length >= 64) break;
      this.petals.push(this.makePetal(true, tints[i % tints.length], [u, v]));
    }
  }

  /** Handle non-plot ambient landmark taps (chimney/cottage, stream/river, cherry trees) */
  public handleLandmarkTap(u: number, v: number, state: GameStateV5, nowSec: number): TapInteractionResult {
    const canToast = nowSec - this.lastEasterToastAt > 4.5;

    // 1. Chimney & Cottage Roof / Windows (`u = 0.415..0.530, v = 0.265..0.392`)
    if (u >= 0.415 && u <= 0.530 && v >= 0.265 && v <= 0.392) {
      this.triggerChimneyPuff(state);
      const onWindow = v >= 0.315 && u <= 0.512;
      if (onWindow && (state.tod === 'evening' || state.weather === 'rain')) {
        this.lampTwinkleBoost = 1.0;
        if (canToast) this.lastEasterToastAt = nowSec;
        return {
          handled: true,
          kind: 'cottage',
          message: canToast ? '花房小屋灯火摇曳，壁炉添上一缕暖烟' : undefined,
        };
      }
      if (canToast) this.lastEasterToastAt = nowSec;
      return {
        handled: true,
        kind: 'chimney',
        message: canToast ? '烟囱升起一缕温润炊烟，随山谷微风飘散' : undefined,
      };
    }

    // 2. Water bodies: Southern Brook (east & southwest of bridge) or Upper Valley River
    if (
      pointInPolygon(u, v, BROOK_EAST_POLY) ||
      pointInPolygon(u, v, BROOK_SW_POLY) ||
      pointInPolygon(u, v, UPPER_RIVER_POLY)
    ) {
      this.triggerWaterRipple(u, v);
      if (canToast) this.lastEasterToastAt = nowSec;
      return {
        handled: true,
        kind: 'water',
        message: canToast ? '轻触清澈溪水，荡开圈圈涟漪' : undefined,
      };
    }

    // 3. Cherry Blossom Canopies (courtyard cherry crown & west cherry grove)
    const onCherry = CHERRY_SPAWN_ZONES.some(
      ([u0, v0, u1, v1]) => u >= u0 && u <= u1 && v >= v0 && v <= v1,
    );
    if (onCherry) {
      this.triggerCherryShower(u, v);
      if (canToast) this.lastEasterToastAt = nowSec;
      return {
        handled: true,
        kind: 'cherry',
        message: canToast ? '微风拂过樱树冠，花瓣纷纷扬扬飘落' : undefined,
      };
    }

    // Suppress unused helper warning if pointInQuad imported for future quad checks
    void pointInQuad;
    return { handled: false };
  }

  public getStats(): LivingManorStats {
    const levels: Record<string, number> = {};
    let winSum = 0;
    let winCnt = 0;
    let lanSum = 0;
    let lanCnt = 0;
    FIXTURE_DEFS.forEach((d, idx) => {
      const v = +this.fixtureLevels[idx].toFixed(3);
      levels[d.id] = v;
      if (d.kind === 'window' || d.kind === 'door') {
        winSum += v;
        winCnt += 1;
      } else if (d.kind === 'lantern') {
        lanSum += v;
        lanCnt += 1;
      }
    });
    return {
      smokeCount: this.smokeWisps.length,
      rippleCount: this.ripples.length,
      petalCount: this.petals.length,
      fireflyAlpha: +this.fireflyMasterAlpha.toFixed(3),
      avgWindowLight: winCnt ? +(winSum / winCnt).toFixed(3) : 0,
      avgLanternLight: lanCnt ? +(lanSum / lanCnt).toFixed(3) : 0,
      fixtureLevels: levels,
      canopyCachedCount: this.canopyCache.size,
    };
  }
}
