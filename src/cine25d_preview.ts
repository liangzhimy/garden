// 《花屿手记 · Flora Atelier》 V1.1 Film-Grade Layered 2.5D Cinematic CG App Shell
// Headless gameplay simulation, economy, persistence & multi-touch gesture FSM live in src/core/

import { GardenAudio } from './cine25d/audio';
import {
  ASSET_KEYS,
  BUILD_CATALOG,
  hash2,
  makeHybridSpecies,
  MAP_ASPECT,
  PLANT_STAGE_LABELS,
  pointInQuad,
  speciesSpriteKey,
  SUN_BAND_LABELS,
  sunlightToBand,
  zonePlotCount,
  ZONES,
} from './core/catalog';
import {
  breedHybrid,
  buySeedPack,
  buySupply,
  canClaimStarterRescue,
  claimQuest,
  claimStarterRescue,
  craftBouquet,
  fulfillOrder,
  getFlowerUnitPrice,
  sellAllHarvested,
  sellHarvestedFlower,
  unlockZone,
} from './core/economy';
import { type BoxRect, GestureFSM } from './core/gestureFsm';
import {
  createNewHomesteadState,
  loadGameState,
  SAVE_KEY,
  SaveScheduler,
} from './core/saveManager';
import {
  advanceNextDay,
  adjustSoilPh,
  allSpecies,
  applyOfflineProgress,
  buildOnPlot,
  clearWilderness,
  computePlotEcology,
  demolishOnPlot,
  describePlotStatus,
  executeBatchAction,
  fertilizePlot,
  getEffectiveSunlight,
  getSpecies,
  harvestPlot,
  isZoneUnlocked,
  nextExpForLevel,
  pollinatePlot,
  prunePlot,
  sowPlot,
  tickSimulation,
  tillPlot,
  transplantPlot,
  waterPlot,
} from './core/simulation';
import type {
  ActiveTool,
  BatchActionKind,
  BuiltKind,
  FxEvent,
  GameStateV5,
  PlotCell,
  SpeciesDef,
} from './core/types';

declare global {
  interface Window {
    __CINE_ASSETS__?: Record<string, string>;
    __cine?: Record<string, unknown>;
  }
}

const ASSETS: Record<string, string> =
  window.__CINE_ASSETS__ ||
  Object.fromEntries(ASSET_KEYS.map((k) => [k, `/assets/cine25d/${k}.webp`]));

// Preload all pre-rendered CG WebP assets (including 7-stage botanical sprites)
const IMGS: Record<string, HTMLImageElement> = {};
for (const [k, src] of Object.entries(ASSETS)) {
  const im = new Image();
  im.src = src;
  IMGS[k] = im;
}

const audio = new GardenAudio();

// ===== Load Persistent State + Bounded Offline Catch-Up =====
const loaded = loadGameState(localStorage, Date.now());
let S: GameStateV5 = loaded.state;
const offlineResult = applyOfflineProgress(S, Date.now());

const saveScheduler = new SaveScheduler(localStorage, () => S);
saveScheduler.startPeriodic(15000);
if (loaded.migratedFromLegacy || offlineResult.elapsedSec > 0) {
  saveScheduler.flushNow();
}
window.addEventListener('visibilitychange', () => {
  if (document.hidden) saveScheduler.flushNow();
});
window.addEventListener('pagehide', () => {
  saveScheduler.flushNow();
});
window.addEventListener('beforeunload', () => {
  saveScheduler.flushNow();
});

const scheduleSave = () => saveScheduler.markDirty();
const flushSave = () => saveScheduler.flushNow();

// ===== UI & Camera State =====
const V = {
  mainTab: 'plant' as 'plant' | 'build' | 'breed' | 'florist',
  tool: null as ActiveTool,
  seedId: 'cosmos',
  buildId: 'bed_stone' as BuiltKind,
  buildRot: 0,
  selectedPlotId: null as string | null,
  transplantSourceId: null as string | null,
  hoveredPlotId: null as string | null,
  batchIds: new Set<string>(),
  sheetPlotId: null as string | null,
  sheetTab: 'growth' as 'growth' | 'care' | 'log',
  modal: null as null | 'map' | 'shop' | 'breed' | 'florist' | 'journal' | 'warehouse' | 'settings',
  questExpanded: false,
  timePopover: false,
  morePopover: false,
  photoMode: false,
  breedA: null as string | null,
  breedB: null as string | null,
  bqDraft: [] as string[],
};

// Camera framing locked 1:1 to baseline 2.5D estate composition
const cam = { u: 0.50, v: 0.49, zoom: 0.0, tu: 0.50, tv: 0.49, tzoom: 0.0 };
const canvas = document.getElementById('stage') as HTMLCanvasElement;
const boxMarqueeEl = document.getElementById('box-marquee') as HTMLDivElement;
const ctx = canvas.getContext('2d')!;
let W = 390;
let H = 844;
let dpr = 1;

function resize() {
  W = window.innerWidth;
  H = window.innerHeight;
  dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.round(W * dpr);
  canvas.height = Math.round(H * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  clampCam();
}
window.addEventListener('resize', resize);

function getMapDims() {
  const minW = Math.max(W, H * MAP_ASPECT);
  const scale = 1 + cam.zoom * 1.35;
  const mw = minW * scale;
  const mh = mw / MAP_ASPECT;
  return { mw, mh };
}
function clampCam() {
  cam.tzoom = Math.max(0, Math.min(1, cam.tzoom));
  cam.zoom = Math.max(0, Math.min(1, cam.zoom));
  const minW = Math.max(W, H * MAP_ASPECT);
  const mw = minW * (1 + cam.tzoom * 1.35);
  const mh = mw / MAP_ASPECT;
  const hu = Math.min(0.49, W / (2 * mw));
  const hv = Math.min(0.49, H / (2 * mh));
  cam.tu = Math.max(hu, Math.min(1 - hu, cam.tu));
  cam.tv = Math.max(hv, Math.min(1 - hv, cam.tv));
}
function uvToScreen(u: number, v: number) {
  const { mw, mh } = getMapDims();
  return { x: W * 0.5 + (u - cam.u) * mw, y: H * 0.5 + (v - cam.v) * mh };
}
function screenToUv(x: number, y: number) {
  const { mw, mh } = getMapDims();
  return { u: cam.u + (x - W * 0.5) / mw, v: cam.v + (y - H * 0.5) / mh };
}
resize();

// ===== Ambient Living Ecosystem & Pooled Action VFX =====
const MAX_PARTICLES = 240;
interface ActionParticle {
  u: number;
  v: number;
  vu: number;
  vv: number;
  g: number;
  life: number;
  max: number;
  color: string;
  r: number;
  kind: 'dot' | 'drop' | 'petal' | 'seed';
}
interface HarvestFloat {
  u: number;
  v: number;
  imgKey: string;
  label: string;
  t: number;
  dur: number;
}
interface PlotAnim {
  t: number;
  dur: number;
  u: number;
  v: number;
  kind?: 'sprout' | 'bloom' | 'seeding';
}

const sunMotes = Array.from({ length: 18 }, () => ({
  x: Math.random(),
  y: Math.random(),
  s: 1.0 + Math.random() * 1.8,
  p: Math.random() * 6.28,
}));
const cherryPetals = Array.from({ length: 14 }, () => ({
  x: Math.random() * 440,
  y: Math.random() * 900,
  vx: 9 + Math.random() * 13,
  vy: 13 + Math.random() * 17,
  a: Math.random() * 6.28,
  s: 2.0 + Math.random() * 1.8,
}));
const smokePuffs = Array.from({ length: 6 }, (_, i) => ({ phase: i / 6 }));
const butterflies = [
  { u: 0.44, v: 0.52, tu: 0.58, tv: 0.54, pause: 0, wing: 0, c1: '#fff6da', c2: '#e7c16a', size: 6.4 },
  { u: 0.64, v: 0.58, tu: 0.52, tv: 0.61, pause: 1.2, wing: 2.1, c1: '#ffd9e6', c2: '#e49bb4', size: 5.8 },
  { u: 0.30, v: 0.58, tu: 0.40, tv: 0.55, pause: 0.6, wing: 4.0, c1: '#e4f0ff', c2: '#9abde6', size: 5.4 },
];
const honeybees = [
  { cu: 0.56, cv: 0.53, ru: 0.036, rv: 0.020, spd: 2.2, ph: 0 },
  { cu: 0.36, cv: 0.56, ru: 0.030, rv: 0.018, spd: 2.5, ph: 2.4 },
  { cu: 0.68, cv: 0.55, ru: 0.032, rv: 0.016, spd: 2.0, ph: 4.5 },
];

const actionParts: ActionParticle[] = [];
const waterAnims = new Map<string, PlotAnim>();
const stageAnims = new Map<string, PlotAnim>();
const harvestFloats: HarvestFloat[] = [];

// Offscreen caches for feathered soil patches & tree canopies
const soilCache: Record<string, HTMLCanvasElement> = {};
function getFeatheredSoil(key: 'tex_cleared' | 'tex_tilled' | 'tex_cobble'): HTMLCanvasElement | null {
  if (soilCache[key]) return soilCache[key];
  const img = IMGS[key];
  if (!img || !img.complete || img.naturalWidth === 0) return null;
  const c = document.createElement('canvas');
  const sz = 160;
  c.width = sz;
  c.height = sz;
  const g = c.getContext('2d')!;
  g.drawImage(img, 0, 0, sz, sz);
  g.globalCompositeOperation = 'destination-in';
  const rad = g.createRadialGradient(sz * 0.5, sz * 0.5, sz * 0.14, sz * 0.5, sz * 0.5, sz * 0.49);
  rad.addColorStop(0, 'rgba(0,0,0,1)');
  rad.addColorStop(0.68, 'rgba(0,0,0,0.92)');
  rad.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = rad;
  g.fillRect(0, 0, sz, sz);
  soilCache[key] = c;
  return c;
}

const canopyCache: Record<string, HTMLCanvasElement> = {};
function getCanopyPatch(id: string, u0: number, v0: number, u1: number, v1: number): HTMLCanvasElement | null {
  if (canopyCache[id]) return canopyCache[id];
  const bg = IMGS.estate_base;
  if (!bg || !bg.complete || bg.naturalWidth === 0) return null;
  const sw = bg.naturalWidth;
  const sh = bg.naturalHeight;
  const cw = Math.max(32, Math.round((u1 - u0) * sw));
  const ch = Math.max(32, Math.round((v1 - v0) * sh));
  const c = document.createElement('canvas');
  c.width = cw;
  c.height = ch;
  const g = c.getContext('2d')!;
  g.drawImage(bg, u0 * sw, v0 * sh, cw, ch, 0, 0, cw, ch);
  g.globalCompositeOperation = 'destination-in';
  const rad = g.createRadialGradient(cw * 0.5, ch * 0.48, Math.min(cw, ch) * 0.12, cw * 0.5, ch * 0.48, Math.min(cw, ch) * 0.48);
  rad.addColorStop(0, 'rgba(0,0,0,0.92)');
  rad.addColorStop(0.62, 'rgba(0,0,0,0.68)');
  rad.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = rad;
  g.fillRect(0, 0, cw, ch);
  canopyCache[id] = c;
  return c;
}

function spawnBurst(
  u: number,
  v: number,
  color: string,
  count = 10,
  kind: 'dot' | 'drop' | 'petal' | 'seed' = 'dot',
) {
  const budget = Math.max(0, MAX_PARTICLES - actionParts.length);
  const n = Math.min(count, budget);
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2;
    const spd =
      kind === 'drop' || kind === 'seed'
        ? 0.0012 + Math.random() * 0.0020
        : 0.002 + Math.random() * 0.0045;
    actionParts.push({
      u: u + (Math.random() - 0.5) * (kind === 'seed' ? 0.016 : 0.018),
      v:
        kind === 'drop'
          ? v - 0.044 - Math.random() * 0.018
          : kind === 'seed'
            ? v - 0.036 - Math.random() * 0.016
            : v - 0.006,
      vu: Math.cos(a) * spd * (kind === 'drop' || kind === 'seed' ? 0.35 : 1),
      vv:
        kind === 'drop'
          ? 0.0036 + Math.random() * 0.0032
          : kind === 'seed'
            ? 0.0030 + Math.random() * 0.0024
            : kind === 'petal'
              ? -0.0032 - Math.random() * 0.0024
              : -0.006 - Math.random() * 0.004,
      g: kind === 'petal' ? 0.00009 : 0.00034,
      life: 0,
      max: kind === 'petal' ? 1.05 : kind === 'seed' ? 0.44 : 0.58 + Math.random() * 0.2,
      color,
      r: kind === 'drop' ? 2.5 : kind === 'seed' ? 2.2 : 3.1,
      kind,
    });
  }
}

function toast(msg: string, err = false) {
  const stack = document.getElementById('toasts');
  if (!stack) return;
  const el = document.createElement('div');
  el.className = 'toast' + (err ? ' err' : '');
  el.textContent = msg;
  stack.appendChild(el);
  while (stack.children.length > 2) stack.firstElementChild?.remove();
  setTimeout(() => el.remove(), 2200);
}

/** Dispatch headless simulation FxEvents into visual particles, animations & natural Foley audio */
function playFxEvents(fx: FxEvent[], opts?: { silentAudio?: boolean; swipeIndex?: number }) {
  const silent = opts?.silentAudio ?? false;
  let audioPlayed = false;

  for (const ev of fx) {
    if (ev.kind === 'clear') {
      spawnBurst(ev.u, ev.v, '#748254', 7, 'dot');
      spawnBurst(ev.u, ev.v, '#999488', 5, 'dot');
      if (!silent && !audioPlayed) {
        audio.playClear();
        audioPlayed = true;
      }
    } else if (ev.kind === 'till') {
      spawnBurst(ev.u, ev.v, '#634328', 11, 'dot');
      if (!silent && !audioPlayed) {
        audio.playTill();
        audioPlayed = true;
      }
    } else if (ev.kind === 'sow') {
      stageAnims.set(ev.plotId, { t: 0, dur: 0.60, u: ev.u, v: ev.v, kind: 'sprout' });
      spawnBurst(ev.u, ev.v, '#e8cf8e', 6, 'seed');
      spawnBurst(ev.u, ev.v, '#745032', 5, 'dot');
      if (!silent && !audioPlayed) {
        audio.playSow(opts?.swipeIndex ?? 0);
        audioPlayed = true;
      }
    } else if (ev.kind === 'sprout') {
      stageAnims.set(ev.plotId, { t: 0, dur: 0.72, u: ev.u, v: ev.v, kind: 'sprout' });
      spawnBurst(ev.u, ev.v, '#b3d485', 6, 'dot');
      if (!silent && !audioPlayed) {
        audio.playSprout();
        audioPlayed = true;
      }
    } else if (ev.kind === 'water') {
      waterAnims.set(ev.plotId, { t: 0, dur: 0.90, u: ev.u, v: ev.v });
      spawnBurst(ev.u, ev.v, '#98daf2', 12, 'drop');
      if (!silent && !audioPlayed) {
        audio.playWater();
        audioPlayed = true;
      }
    } else if (ev.kind === 'fertilize') {
      spawnBurst(ev.u, ev.v, '#e8d084', 10, 'dot');
      if (!silent && !audioPlayed) {
        audio.playFertilize();
        audioPlayed = true;
      }
    } else if (ev.kind === 'ph') {
      spawnBurst(ev.u, ev.v, ev.dir === 'acid' ? '#8ec8f2' : '#f2a8c2', 10, 'dot');
      if (!silent && !audioPlayed) {
        audio.playFertilize();
        audioPlayed = true;
      }
    } else if (ev.kind === 'prune') {
      spawnBurst(ev.u, ev.v, '#7d9b62', 6, 'petal');
      spawnBurst(ev.u, ev.v, '#f2c4cf', 5, 'petal');
      if (!silent && !audioPlayed) {
        audio.playPrune();
        audioPlayed = true;
      }
    } else if (ev.kind === 'pollinate') {
      spawnBurst(ev.u, ev.v, '#f6de8a', 10, 'dot');
      if (!silent && !audioPlayed) {
        audio.playBloom();
        audioPlayed = true;
      }
    } else if (ev.kind === 'bloom') {
      stageAnims.set(ev.plotId, { t: 0, dur: 0.95, u: ev.u, v: ev.v, kind: 'bloom' });
      spawnBurst(ev.u, ev.v, '#fae29e', 9, 'petal');
      if (!silent && !audioPlayed) {
        audio.playBloom();
        audioPlayed = true;
      }
    } else if (ev.kind === 'seeding') {
      stageAnims.set(ev.plotId, { t: 0, dur: 0.85, u: ev.u, v: ev.v, kind: 'seeding' });
      spawnBurst(ev.u, ev.v, '#f5d47a', 8, 'seed');
    } else if (ev.kind === 'harvest_flower') {
      const sp = getSpecies(S, ev.speciesId);
      const p = S.plots[ev.plotId];
      const imgKey = speciesSpriteKey(sp, ev.ph, p ? hash2(p.r, p.c, 9) : 0);
      harvestFloats.push({
        u: ev.u,
        v: ev.v,
        imgKey,
        label: `+${ev.qty} ${sp?.name ?? '鲜花'}`,
        t: 0,
        dur: 1.05,
      });
      spawnBurst(ev.u, ev.v, '#f4c6d2', 10, 'petal');
      spawnBurst(ev.u, ev.v, '#f8df8e', 5, 'dot');
      if (!silent && !audioPlayed) {
        audio.playHarvest();
        audioPlayed = true;
      }
    } else if (ev.kind === 'harvest_seed') {
      const sp = getSpecies(S, ev.speciesId);
      harvestFloats.push({
        u: ev.u,
        v: ev.v,
        imgKey: 'pl_seeding',
        label: `+${ev.qty} ${sp?.name ?? ''}种`,
        t: 0,
        dur: 1.05,
      });
      spawnBurst(ev.u, ev.v, '#f0d07a', 10, 'seed');
      if (!silent && !audioPlayed) {
        audio.playHarvest();
        audioPlayed = true;
      }
    } else if (ev.kind === 'transplant') {
      stageAnims.set(ev.toPlotId, { t: 0, dur: 0.65, u: ev.u, v: ev.v, kind: 'sprout' });
      spawnBurst(ev.u, ev.v, '#745032', 9, 'dot');
      spawnBurst(ev.u, ev.v, '#b3d485', 6, 'dot');
      if (!silent && !audioPlayed) {
        audio.playTransplant();
        audioPlayed = true;
      }
    } else if (ev.kind === 'build') {
      spawnBurst(ev.u, ev.v, '#dec692', 10, 'dot');
      if (!silent && !audioPlayed) {
        audio.playTone([220, 330], 'triangle', 0.12, 0.05);
        audioPlayed = true;
      }
    } else if (ev.kind === 'demolish') {
      spawnBurst(ev.u, ev.v, '#9b8e78', 8, 'dot');
      if (!silent && !audioPlayed) {
        audio.playNoise(0.1, 420, 0.05);
        audioPlayed = true;
      }
    } else if (ev.kind === 'sell') {
      if (!silent && !audioPlayed) {
        audio.playSell();
        audioPlayed = true;
      }
    } else if (ev.kind === 'unlock') {
      if (!silent && !audioPlayed) {
        audio.playFanfare();
        audioPlayed = true;
      }
    } else if (ev.kind === 'level_up') {
      toast(`庄园升级至 Lv.${ev.level}！获赠 120 金币 + 12 花瓣`);
      if (!silent) audio.playFanfare();
    }
  }
}

// ===== FILM-GRADE 2.5D LAYERED COMPOSITING RENDERER =====
function drawPoly(
  cornersUv: [number, number][],
  fill: string | null,
  stroke: string | null,
  lw = 1.1,
  dash: number[] | null = null,
) {
  ctx.beginPath();
  cornersUv.forEach((pt, i) => {
    const s = uvToScreen(pt[0], pt[1]);
    if (i === 0) ctx.moveTo(s.x, s.y);
    else ctx.lineTo(s.x, s.y);
  });
  ctx.closePath();
  if (fill) {
    ctx.fillStyle = fill;
    ctx.fill();
  }
  if (stroke) {
    if (dash) ctx.setLineDash(dash);
    ctx.strokeStyle = stroke;
    ctx.lineWidth = lw;
    ctx.stroke();
    if (dash) ctx.setLineDash([]);
  }
}

function plotSpanPx(p: PlotCell): number {
  const s0 = uvToScreen(p.corners[0][0], p.corners[0][1]);
  const s1 = uvToScreen(p.corners[1][0], p.corners[1][1]);
  const s2 = uvToScreen(p.corners[2][0], p.corners[2][1]);
  const s3 = uvToScreen(p.corners[3][0], p.corners[3][1]);
  const wTop = Math.hypot(s1.x - s0.x, s1.y - s0.y);
  const wBot = Math.hypot(s2.x - s3.x, s2.y - s3.y);
  const hAvg = (Math.hypot(s3.x - s0.x, s3.y - s0.y) + Math.hypot(s2.x - s1.x, s2.y - s1.y)) * 0.5;
  return Math.max(24, (wTop + wBot) * 0.28 + hAvg * 0.44);
}

function drawOrganicGroundPatch(p: PlotCell, key: 'tex_cleared' | 'tex_tilled' | 'tex_cobble') {
  const patch = getFeatheredSoil(key);
  const c = uvToScreen(p.u, p.v);
  const span = plotSpanPx(p);
  if (c.x < -span || c.x > W + span || c.y < -span || c.y > H + span) return;
  const w = span * 1.58;
  const h = span * 1.28;
  ctx.save();
  ctx.globalAlpha = key === 'tex_cobble' ? 0.94 : 0.92;
  if (patch) ctx.drawImage(patch, c.x - w * 0.5, c.y - h * 0.5, w, h);

  // Ecological soil readability without noisy numbers: wet=deep rich brown, dry=soft pale warmth
  if (key !== 'tex_cobble') {
    if (p.moisture >= 72) {
      const wetAlpha = Math.min(0.42, ((p.moisture - 66) / 34) * 0.42);
      ctx.globalCompositeOperation = 'multiply';
      const g = ctx.createRadialGradient(c.x, c.y, span * 0.1, c.x, c.y, span * 0.72);
      g.addColorStop(0, `rgba(42, 26, 14, ${wetAlpha})`);
      g.addColorStop(1, 'rgba(42, 26, 14, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.ellipse(c.x, c.y, span * 0.72, span * 0.52, 0, 0, Math.PI * 2);
      ctx.fill();
    } else if (p.moisture <= 32) {
      const dryAlpha = Math.min(0.24, ((36 - p.moisture) / 36) * 0.24);
      ctx.globalCompositeOperation = 'screen';
      const g = ctx.createRadialGradient(c.x, c.y, span * 0.08, c.x, c.y, span * 0.62);
      g.addColorStop(0, `rgba(218, 198, 162, ${dryAlpha})`);
      g.addColorStop(1, 'rgba(218, 198, 162, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.ellipse(c.x, c.y, span * 0.62, span * 0.44, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
}

// Pre-baked grounded AO + directional golden-hour cast shadow sprite (avoids 300+ gradient allocations/frame)
let shadowSpriteCache: HTMLCanvasElement | null = null;
function getShadowSprite(): HTMLCanvasElement {
  if (shadowSpriteCache) return shadowSpriteCache;
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 64;
  const g = c.getContext('2d')!;
  const sg = g.createRadialGradient(74, 34, 4, 74, 34, 48);
  sg.addColorStop(0, 'rgba(30, 21, 12, 0.42)');
  sg.addColorStop(0.65, 'rgba(34, 24, 14, 0.19)');
  sg.addColorStop(1, 'rgba(34, 24, 14, 0)');
  g.fillStyle = sg;
  g.beginPath();
  g.ellipse(74, 34, 48, 22, 0.08, 0, Math.PI * 2);
  g.fill();

  const ag = g.createRadialGradient(60, 32, 3, 60, 32, 34);
  ag.addColorStop(0, 'rgba(18, 12, 6, 0.50)');
  ag.addColorStop(1, 'rgba(18, 12, 6, 0)');
  g.fillStyle = ag;
  g.beginPath();
  g.ellipse(60, 32, 34, 16, 0, 0, Math.PI * 2);
  g.fill();
  shadowSpriteCache = c;
  return c;
}

function drawBotanicalSprite(
  imgKey: string,
  u: number,
  v: number,
  span: number,
  sizeMult: number,
  sway: number,
  flipX: boolean,
  isProp = false,
  restTilt = 0,
  _shadeVar = 1.0,
  _hueShift = 0,
  _satVar = 1.0,
  anchorRatio?: number,
) {
  const img = IMGS[imgKey];
  if (!img || !img.complete || img.naturalWidth === 0) return;
  const base = uvToScreen(u, v);
  if (base.x < -160 || base.x > W + 160 || base.y < -160 || base.y > H + 160) return;

  const aspect = img.naturalWidth / img.naturalHeight;
  const h = span * sizeMult;
  const w = h * aspect;

  // PASS 1: Pre-baked Grounded Root AO + Golden-Hour Cast Shadow
  const sh = getShadowSprite();
  ctx.drawImage(sh, base.x - w * 0.52, base.y - h * 0.24, w * 1.18, h * 0.56);

  // PASS 2: Rooted Botanical Cluster with Organic Tilt, Flip & Breeze Shear (zero per-sprite ctx.filter flush!)
  ctx.save();
  ctx.translate(base.x, base.y + h * 0.11);
  if (restTilt !== 0) ctx.rotate(restTilt);
  if (sway !== 0) ctx.transform(1, 0, sway, 1, 0, 0);
  if (flipX) ctx.scale(-1, 1);

  const yAnchor = anchorRatio ?? (isProp ? 0.88 : 0.86);
  ctx.drawImage(img, -w * 0.5, -h * yAnchor, w, h);
  ctx.restore();

  if (imgKey === 'pr_lantern') {
    const g = ctx.createRadialGradient(base.x, base.y - h * 0.58, 1, base.x, base.y - h * 0.58, h * 0.65);
    g.addColorStop(0, 'rgba(255, 224, 142, 0.45)');
    g.addColorStop(1, 'rgba(255, 194, 92, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(base.x, base.y - h * 0.58, h * 0.65, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawSwayingCanopies(time: number, mw: number, mh: number) {
  const canopies: [string, number, number, number, number, number][] = [
    ['cherry', 0.004, 0.004, 0.460, 0.205, 0.014],
    ['oak_r', 0.680, 0.004, 0.915, 0.140, 0.012],
  ];
  for (const [id, u0, v0, u1, v1, amp] of canopies) {
    const patch = getCanopyPatch(id, u0, v0, u1, v1);
    if (!patch) continue;
    const p0 = uvToScreen(u0, v0);
    const pw = (u1 - u0) * mw;
    const ph = (v1 - v0) * mh;
    if (p0.x + pw < -20 || p0.x > W + 20 || p0.y + ph < -20 || p0.y > H + 20) continue;
    const shear = Math.sin(time * 1.45 + u0 * 5.2) * amp * (0.75 + 0.25 * Math.sin(time * 0.48));
    const bob = Math.cos(time * 1.2 + u0 * 4) * 0.7;
    ctx.save();
    ctx.translate(p0.x + pw * 0.5, p0.y + ph);
    ctx.transform(1, 0, shear, 1, 0, bob);
    ctx.globalAlpha = 0.70;
    ctx.drawImage(patch, -pw * 0.5, -ph, pw, ph);
    ctx.restore();
  }
}

function drawGlasshouseSheen(time: number, mw: number) {
  if (S.tod === 'evening' || S.weather === 'rain') return;
  const roofPoly: [number, number][] = [[0.602, 0.092], [0.786, 0.092], [0.802, 0.146], [0.596, 0.146]];
  const frontPoly: [number, number][] = [[0.600, 0.146], [0.802, 0.146], [0.802, 0.242], [0.600, 0.242]];
  const cycle = (time * 0.15) % 1;
  const sweepU = 0.575 + cycle * 0.26;

  for (const poly of [roofPoly, frontPoly]) {
    ctx.save();
    ctx.beginPath();
    poly.forEach((pt, i) => {
      const s = uvToScreen(pt[0], pt[1]);
      if (i === 0) ctx.moveTo(s.x, s.y);
      else ctx.lineTo(s.x, s.y);
    });
    ctx.closePath();
    ctx.clip();

    const sA = uvToScreen(sweepU - 0.048, 0.085);
    const sB = uvToScreen(sweepU + 0.038, 0.245);
    const g = ctx.createLinearGradient(sA.x, sA.y, sB.x, sB.y);
    g.addColorStop(0, 'rgba(255, 250, 232, 0)');
    g.addColorStop(0.45, 'rgba(255, 252, 238, 0.22)');
    g.addColorStop(0.55, 'rgba(255, 255, 248, 0.32)');
    g.addColorStop(1, 'rgba(255, 250, 232, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    ctx.restore();
  }

  const glint = Math.pow(0.5 + 0.5 * Math.sin(time * 1.9), 5);
  if (glint > 0.08) {
    const gp = uvToScreen(0.688, 0.094);
    const r = mw * 0.011 * (0.6 + glint * 0.8);
    ctx.save();
    ctx.translate(gp.x, gp.y);
    ctx.fillStyle = `rgba(255, 252, 236, ${0.65 * glint})`;
    ctx.beginPath();
    ctx.moveTo(0, -r);
    ctx.quadraticCurveTo(0, 0, r * 0.85, 0);
    ctx.quadraticCurveTo(0, 0, 0, r);
    ctx.quadraticCurveTo(0, 0, -r * 0.85, 0);
    ctx.quadraticCurveTo(0, 0, 0, -r);
    ctx.fill();
    ctx.restore();
  }
}

function updateAndDrawInsects(time: number, dt: number, mw: number) {
  if (S.tod === 'evening' || S.weather === 'rain') return;
  for (const b of butterflies) {
    if (b.pause > 0) {
      b.pause -= dt;
    } else {
      const du = b.tu - b.u;
      const dv = b.tv - b.v;
      const dist = Math.hypot(du, dv);
      if (dist < 0.012) {
        b.pause = 1.4 + Math.random() * 2.2;
        b.tu = 0.24 + Math.random() * 0.54;
        b.tv = 0.45 + Math.random() * 0.20;
      } else {
        const spd = 0.036;
        b.u += (du / dist) * spd * dt + Math.sin(time * 3.1 + b.wing) * 0.008 * dt;
        b.v += (dv / dist) * spd * dt + Math.cos(time * 2.7 + b.wing) * 0.006 * dt;
      }
    }
    const p = uvToScreen(b.u, b.v - 0.018);
    if (p.x < -20 || p.x > W + 20 || p.y < -20 || p.y > H + 20) continue;
    const flapSpeed = b.pause > 0 ? 4.5 : 14.5;
    const wingSpan = Math.max(0.22, Math.abs(Math.cos(time * flapSpeed + b.wing)));
    const sc = b.size * Math.max(0.85, Math.min(1.45, mw / 900));
    const heading = Math.atan2(b.tv - b.v, b.tu - b.u);

    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(heading * 0.35);
    ctx.fillStyle = 'rgba(24,18,10,0.20)';
    ctx.beginPath();
    ctx.ellipse(4, 14, sc * 0.65, sc * 0.3, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = b.c1;
    ctx.strokeStyle = b.c2;
    ctx.lineWidth = 0.8;
    for (const dir of [-1, 1]) {
      ctx.beginPath();
      ctx.ellipse(dir * sc * 0.48 * wingSpan, -sc * 0.16, sc * 0.56 * wingSpan, sc * 0.42, dir * -0.25, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.ellipse(dir * sc * 0.36 * wingSpan, sc * 0.24, sc * 0.36 * wingSpan, sc * 0.28, dir * 0.2, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = '#3b3022';
    ctx.beginPath();
    ctx.ellipse(0, 0, 1.0, sc * 0.38, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  for (const hb of honeybees) {
    const a = time * hb.spd + hb.ph;
    const u = hb.cu + Math.sin(a) * hb.ru;
    const v = hb.cv + Math.sin(a * 2) * hb.rv * 0.65;
    const p = uvToScreen(u, v - 0.014);
    if (p.x < -15 || p.x > W + 15 || p.y < -15 || p.y > H + 15) continue;
    ctx.save();
    ctx.translate(p.x, p.y);
    const wf = Math.sin(time * 42 + hb.ph) * 1.4;
    ctx.fillStyle = 'rgba(255,255,255,0.72)';
    ctx.beginPath();
    ctx.ellipse(-1.4, -2.0 + wf * 0.3, 2.2, 1.1, -0.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(1.4, -2.0 - wf * 0.3, 2.2, 1.1, 0.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#e5b23c';
    ctx.beginPath();
    ctx.ellipse(0, 0, 2.5, 1.7, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#2d2114';
    ctx.fillRect(-0.6, -1.6, 1.2, 3.2);
    ctx.restore();
  }
}

// Pre-sorted plot cache to avoid per-frame array allocations
let sortedPlotsCache: PlotCell[] = [];
function rebuildPlotSortCache() {
  sortedPlotsCache = Object.values(S.plots).sort((a, b) => a.v - b.v);
}
rebuildPlotSortCache();

function renderWorld(time: number, dt: number) {
  ctx.fillStyle = '#1b2016';
  ctx.fillRect(0, 0, W, H);
  const { mw, mh } = getMapDims();
  const tl = uvToScreen(0, 0);

  // LAYER 0: Film-Grade 2.5D CG Estate Baseplate
  const bg = IMGS.estate_base;
  if (bg && bg.complete) {
    ctx.drawImage(bg, tl.x, tl.y, mw, mh);
  }
  drawSwayingCanopies(time, mw, mh);
  drawGlasshouseSheen(time, mw);

  // LAYER 1: Organic Feathered Ground States & 4-Dim Soil Visual Readability
  for (const p of sortedPlotsCache) {
    if (!isZoneUnlocked(S, p.zoneId)) continue;
    if (p.built === 'path_cobble') {
      drawOrganicGroundPatch(p, 'tex_cobble');
    } else if (!p.preTilled && p.soilState === 'cleared') {
      drawOrganicGroundPatch(p, 'tex_cleared');
    } else if (!p.preTilled && p.soilState === 'tilled') {
      drawOrganicGroundPatch(p, 'tex_tilled');
    } else if (p.preTilled && p.soilState === 'tilled') {
      // Pre-tilled wooden beds: progressive wet darkening OR dry pale tint
      if (p.moisture >= 74) {
        const wa = waterAnims.get(p.id);
        const dampEase = wa ? Math.min(1, wa.t / (wa.dur * 0.65)) : 1;
        const wetAlpha = Math.min(0.44, ((p.moisture - 70) / 30) * 0.44) * (0.35 + 0.65 * dampEase);
        ctx.save();
        ctx.globalCompositeOperation = 'multiply';
        drawPoly(p.corners, `rgba(38, 20, 8, ${wetAlpha})`, null);
        ctx.restore();
      } else if (p.moisture <= 32) {
        const dryAlpha = Math.min(0.22, ((36 - p.moisture) / 36) * 0.22);
        ctx.save();
        ctx.globalCompositeOperation = 'screen';
        drawPoly(p.corners, `rgba(210, 192, 154, ${dryAlpha})`, null);
        ctx.restore();
      }
    }
  }

  // Wet-Soil Expanding Ripple Rings
  for (const [id, wa] of Array.from(waterAnims.entries())) {
    wa.t += dt;
    if (wa.t >= wa.dur) {
      waterAnims.delete(id);
      continue;
    }
    const k = wa.t / wa.dur;
    const sc = uvToScreen(wa.u, wa.v);
    const p = S.plots[id];
    const span = p ? plotSpanPx(p) : 44;
    ctx.save();
    ctx.globalCompositeOperation = 'multiply';
    const rg = ctx.createRadialGradient(sc.x, sc.y, span * 0.05, sc.x, sc.y, span * (0.25 + k * 0.52));
    rg.addColorStop(0, `rgba(28, 16, 6, ${(1 - k) * 0.45})`);
    rg.addColorStop(1, 'rgba(28, 16, 6, 0)');
    ctx.fillStyle = rg;
    ctx.beginPath();
    ctx.ellipse(sc.x, sc.y, span * (0.25 + k * 0.52), span * (0.16 + k * 0.34), 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    ctx.save();
    ctx.strokeStyle = `rgba(196, 238, 255, ${(1 - k) * 0.68})`;
    ctx.lineWidth = 1.25;
    ctx.beginPath();
    ctx.ellipse(sc.x, sc.y, span * (0.14 + k * 0.44), span * (0.09 + k * 0.28), 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  // LAYER 2: Subtle Contextual Grid (ONLY visible in active tool/selection; ZERO clutter in browse!)
  if (V.tool || V.selectedPlotId || V.batchIds.size > 0 || V.transplantSourceId) {
    for (const p of sortedPlotsCache) {
      if (!isZoneUnlocked(S, p.zoneId)) continue;
      const isSwept = V.batchIds.has(p.id) || V.hoveredPlotId === p.id;
      let fill: string | null = null;
      let stroke: string | null = null;
      let lw = 0.85;
      let dash: number[] | null = null;

      if (V.transplantSourceId === p.id) {
        fill = 'rgba(248, 214, 128, 0.36)';
        stroke = 'rgba(255, 240, 186, 0.95)';
        lw = 1.6;
      } else if (V.batchIds.has(p.id)) {
        fill = 'rgba(156, 214, 122, 0.32)';
        stroke = 'rgba(222, 248, 192, 0.86)';
        lw = 1.2;
      } else if (V.selectedPlotId === p.id) {
        fill = 'rgba(244, 224, 162, 0.22)';
        stroke = 'rgba(250, 232, 174, 0.88)';
        lw = 1.2;
      } else if (V.tool === 'sow') {
        if (p.speciesId || p.built === 'path_cobble' || p.soilState !== 'tilled') continue;
        if (isSwept) {
          fill = 'rgba(156, 214, 122, 0.32)';
          stroke = 'rgba(222, 248, 192, 0.82)';
          lw = 1.15;
        } else {
          stroke = 'rgba(246, 242, 220, 0.28)';
          lw = 0.85;
        }
      } else if (V.tool === 'clear_till') {
        if (p.speciesId || p.built === 'path_cobble' || p.soilState === 'tilled') continue;
        if (isSwept) {
          fill = 'rgba(156, 214, 122, 0.30)';
          stroke = 'rgba(226, 248, 194, 0.82)';
          lw = 1.15;
        } else {
          stroke = 'rgba(244, 234, 194, 0.24)';
          lw = 0.8;
          dash = [3, 4];
        }
      } else if (V.tool === 'water') {
        if (p.soilState === 'wilderness' || p.built === 'path_cobble' || p.moisture >= 96) continue;
        if (isSwept) {
          fill = 'rgba(148, 218, 244, 0.30)';
          stroke = 'rgba(202, 242, 255, 0.84)';
          lw = 1.15;
        } else {
          stroke = 'rgba(182, 232, 250, 0.28)';
          lw = 0.85;
        }
      } else if (V.tool === 'fertilize') {
        if (p.soilState !== 'tilled' || p.built === 'path_cobble' || (p.fert && p.fertility >= 95)) continue;
        if (isSwept) {
          fill = 'rgba(156, 214, 122, 0.28)';
          stroke = 'rgba(248, 232, 172, 0.84)';
          lw = 1.15;
        } else {
          stroke = 'rgba(248, 232, 172, 0.32)';
          lw = 0.85;
        }
      } else if (V.tool === 'prune') {
        if (!p.speciesId || p.pruned || p.plantStage === 'seed' || p.plantStage === 'sprouting') continue;
        if (isSwept) {
          fill = 'rgba(156, 214, 122, 0.28)';
          stroke = 'rgba(218, 248, 192, 0.84)';
          lw = 1.15;
        } else {
          stroke = 'rgba(218, 248, 192, 0.30)';
          lw = 0.85;
        }
      } else if (V.tool === 'harvest') {
        if (p.plantStage !== 'blooming' && p.plantStage !== 'seeding') continue;
        if (isSwept) {
          fill = 'rgba(246, 218, 146, 0.34)';
          stroke = 'rgba(255, 238, 184, 0.92)';
          lw = 1.2;
        } else {
          stroke = 'rgba(255, 232, 178, 0.48)';
          lw = 0.95;
        }
      } else if (V.tool === 'transplant') {
        if (!V.transplantSourceId) {
          if (!p.speciesId) continue;
          stroke = isSwept ? 'rgba(255, 238, 180, 0.9)' : 'rgba(244, 224, 162, 0.36)';
          if (isSwept) fill = 'rgba(244, 224, 162, 0.22)';
        } else {
          if (p.speciesId || p.soilState !== 'tilled' || p.built === 'path_cobble') continue;
          stroke = isSwept ? 'rgba(218, 248, 190, 0.9)' : 'rgba(176, 226, 134, 0.40)';
          if (isSwept) fill = 'rgba(156, 214, 122, 0.30)';
        }
      } else if (V.tool === 'box_select') {
        if (isSwept) {
          fill = 'rgba(156, 214, 122, 0.22)';
          stroke = 'rgba(222, 248, 192, 0.72)';
        }
      } else if (V.tool === 'build') {
        if (p.built || p.speciesId) continue;
        if (isSwept) {
          fill = 'rgba(156, 214, 122, 0.30)';
          stroke = 'rgba(218, 248, 190, 0.82)';
          lw = 1.15;
        } else {
          stroke = 'rgba(244, 240, 214, 0.22)';
          lw = 0.8;
        }
      } else if (V.tool === 'demolish') {
        if (!p.built) continue;
        fill = isSwept ? 'rgba(232, 126, 118, 0.34)' : 'rgba(232, 130, 122, 0.16)';
        stroke = 'rgba(248, 164, 156, 0.84)';
        lw = 1.1;
      }
      if (fill || stroke) drawPoly(p.corners, fill, stroke, lw, dash);
    }
  }

  // LAYER 3: Back-to-Front Depth-Sorted 7-Stage Botanical Sprites, Wild Weeds & Built Props
  for (const p of sortedPlotsCache) {
    const h1 = hash2(p.r, p.c, 1);
    const h2 = hash2(p.r, p.c, 2);
    const h3 = hash2(p.r, p.c, 3);
    const h4 = hash2(p.r, p.c, 4);
    const h5 = hash2(p.r, p.c, 7);
    const span = plotSpanPx(p);
    const wave = Math.sin(time * 1.9 - p.u * 7.8 - p.v * 4.2 + h1 * 1.6);
    const gust = 0.72 + 0.28 * Math.sin(time * 0.62 - p.u * 3.1);
    const sway = wave * gust * 0.040;
    const restTilt = (h4 - 0.5) * 0.11;
    const shadeVar = 0.93 + h1 * 0.13;
    const hueShift = (h5 - 0.5) * 11;
    const satVar = 0.92 + h2 * 0.16;

    if (p.built === 'bed_stone' || p.built === 'bed_wood') {
      drawBotanicalSprite('pr_' + p.built, p.u, p.v + 0.004, span, 1.32, 0, p.builtRot % 2 === 1, true);
    }

    // Wild grass tufts on unlocked outdoor wilderness plots (never inside glasshouse or locked zones)
    if (p.soilState === 'wilderness' && p.built !== 'path_cobble' && p.zoneId !== 'zone_gh' && isZoneUnlocked(S, p.zoneId)) {
      const threshold = p.preTilled ? 0.52 : 0.66;
      if (h1 > threshold) {
        const wScale = (p.preTilled ? 0.52 : 0.58) + h2 * 0.26;
        drawBotanicalSprite(
          'pl_weeds',
          p.u + (h2 - 0.5) * 0.014,
          p.v + (h3 - 0.5) * 0.008,
          span,
          wScale,
          sway * 0.65,
          h3 > 0.5,
          false,
          restTilt * 0.5,
          shadeVar * 0.86,
        );
      }
    }

    if (p.speciesId && p.plantStage) {
      const sp = getSpecies(S, p.speciesId);
      const jitterU = (h1 - 0.5) * 0.012;
      const jitterV = (h2 - 0.5) * 0.008;

      let popScale = 1.0;
      const sa = stageAnims.get(p.id);
      if (sa) {
        sa.t += dt;
        if (sa.t >= sa.dur) {
          stageAnims.delete(p.id);
        } else {
          const k = sa.t / sa.dur;
          if (sa.kind === 'sprout') {
            popScale =
              k < 0.18
                ? 0.22
                : Math.max(0.2, 1 + Math.sin(((k - 0.18) / 0.82) * Math.PI * 1.45) * (1 - k) * 0.34);
          } else {
            popScale = 1 + Math.sin(k * Math.PI) * 0.14;
          }
          const sc = uvToScreen(p.u, p.v);
          ctx.save();
          ctx.strokeStyle =
            sa.kind === 'bloom'
              ? `rgba(252, 224, 146, ${(1 - k) * 0.72})`
              : sa.kind === 'seeding'
                ? `rgba(244, 206, 114, ${(1 - k) * 0.68})`
                : `rgba(182, 232, 134, ${(1 - k) * 0.65})`;
          ctx.lineWidth = 1.25;
          ctx.beginPath();
          ctx.ellipse(sc.x, sc.y, span * (0.12 + k * 0.38), span * (0.08 + k * 0.24), 0, 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
        }
      }

      if (p.plantStage === 'seed') {
        const sc = 0.46 * (0.92 + h4 * 0.16) * popScale;
        drawBotanicalSprite('pl_seed', p.u + jitterU * 0.5, p.v + jitterV * 0.5, span, sc, 0, h3 > 0.5, false, 0, shadeVar, 0, 1.0, 0.72);
      } else if (p.plantStage === 'sprouting') {
        const sc = 0.52 * (0.90 + h4 * 0.18) * popScale;
        drawBotanicalSprite('pl_sprouting', p.u + jitterU * 0.7, p.v + jitterV * 0.7, span, sc, sway * 0.55, h3 > 0.5, false, restTilt * 0.25, shadeVar, 0, 1.0, 0.78);
      } else if (p.plantStage === 'seedling') {
        const sc = (0.62 + Math.min(1, (p.prog - 0.22) / 0.18) * 0.18) * (0.88 + h4 * 0.22) * popScale;
        drawBotanicalSprite('pl_seedling', p.u + jitterU, p.v + jitterV, span, sc, sway * 0.75, h3 > 0.5, false, restTilt * 0.4, shadeVar);
      } else if (p.plantStage === 'growing') {
        const sc = (0.82 + Math.min(1, (p.prog - 0.40) / 0.30) * 0.22) * (0.88 + h2 * 0.22) * popScale;
        drawBotanicalSprite('pl_growing', p.u + jitterU, p.v + jitterV, span, sc, sway, h3 > 0.5, false, restTilt * 0.6, shadeVar);
      } else if (p.plantStage === 'budding') {
        const swell = 1 + Math.sin(time * 2.2 + h1 * 5) * 0.018;
        const sc = (0.96 + Math.min(1, (p.prog - 0.70) / 0.30) * 0.18) * (0.88 + h2 * 0.22) * popScale * swell;
        drawBotanicalSprite('pl_budding', p.u + jitterU, p.v + jitterV, span, sc, sway, h3 > 0.5, false, restTilt * 0.7, shadeVar, (sp?.budHueDeg ?? 0) * 0.12, satVar);
      } else if (p.plantStage === 'blooming') {
        const variantSeed = hash2(p.r, p.c, 9) + p.dayPlanted * 0.13;
        const key = speciesSpriteKey(sp, p.ph, variantSeed);
        const tallBonus = p.speciesId === 'sunflower' ? 1.40 : p.speciesId === 'lavender' ? 1.34 : 1.24;
        const sc = tallBonus * (0.84 + h2 * 0.30) * popScale;
        drawBotanicalSprite(key, p.u + jitterU, p.v + jitterV, span, sc, sway, h3 > 0.5, false, restTilt, shadeVar, hueShift, satVar);
      } else if (p.plantStage === 'seeding') {
        const sc = 1.16 * (0.88 + h2 * 0.24) * popScale;
        drawBotanicalSprite('pl_seeding', p.u + jitterU, p.v + jitterV, span, sc, sway * 0.9, h3 > 0.5, false, restTilt * 0.8, shadeVar, hueShift * 0.5, 1.05);
        // Subtle warm golden aura on ready-to-collect seed heads
        const bp = uvToScreen(p.u + jitterU, p.v - 0.022);
        const pulse = 0.5 + 0.5 * Math.sin(time * 3.0 + h1 * 6);
        ctx.save();
        const gg = ctx.createRadialGradient(bp.x, bp.y, 1, bp.x, bp.y, span * 0.45);
        gg.addColorStop(0, `rgba(255, 232, 152, ${(0.28 * pulse).toFixed(3)})`);
        gg.addColorStop(1, 'rgba(255, 232, 152, 0)');
        ctx.fillStyle = gg;
        ctx.beginPath();
        ctx.arc(bp.x, bp.y, span * 0.45, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }

    if (p.built === 'fence_wood' || p.built === 'trellis_arch' || p.built === 'lantern') {
      const pm = p.built === 'lantern' ? 1.85 : p.built === 'trellis_arch' ? 1.66 : 1.15;
      drawBotanicalSprite('pr_' + p.built, p.u, p.v + 0.003, span, pm, 0, p.builtRot % 2 === 1, true);
    }
  }

  // LAYER 4: Living Ecosystem & Atmospheric Cinema Polish
  updateAndDrawInsects(time, dt, mw);

  if (S.tod === 'golden' && S.weather === 'sunny') {
    ctx.save();
    ctx.globalCompositeOperation = 'soft-light';
    const sunBreath = 0.85 + 0.15 * Math.sin(time * 0.35);
    for (let i = 0; i < 3; i++) {
      const sx = W * (0.18 + i * 0.34) + Math.sin(time * 0.28 + i * 2.1) * 34;
      const sy = H * (0.28 + i * 0.22) + Math.cos(time * 0.22 + i * 1.7) * 20;
      const rad = Math.min(W, H) * 0.40;
      const g = ctx.createRadialGradient(sx, sy, 4, sx, sy, rad);
      g.addColorStop(0, `rgba(255, 240, 198, ${(0.22 * sunBreath).toFixed(3)})`);
      g.addColorStop(1, 'rgba(255, 240, 198, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(sx, sy, rad, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  } else if (S.tod === 'evening') {
    ctx.fillStyle = 'rgba(16, 26, 46, 0.42)';
    ctx.fillRect(0, 0, W, H);
  } else if (S.tod === 'morning') {
    ctx.fillStyle = 'rgba(202, 228, 234, 0.07)';
    ctx.fillRect(0, 0, W, H);
  } else if (S.weather === 'rain') {
    ctx.fillStyle = 'rgba(62, 80, 92, 0.16)';
    ctx.fillRect(0, 0, W, H);
  }

  // Wispy Cottage Chimney Smoke
  for (const sm of smokePuffs) {
    const life = (time * 0.14 + sm.phase) % 1;
    const sp = uvToScreen(0.533 + life * 0.034 + Math.sin(time * 1.1 + sm.phase * 8) * 0.005, 0.036 - life * 0.068);
    const rad = mw * (0.010 + life * 0.022);
    const alpha = Math.sin(life * Math.PI) * 0.22;
    const g = ctx.createRadialGradient(sp.x, sp.y, 1, sp.x, sp.y, rad);
    g.addColorStop(0, `rgba(250, 246, 240, ${alpha})`);
    g.addColorStop(1, 'rgba(250, 246, 240, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(sp.x, sp.y, rad, 0, Math.PI * 2);
    ctx.fill();
  }

  // Warm Lantern & Window Halos
  const glowMult = S.tod === 'evening' ? 1.30 : 0.24;
  for (const [lu, lv, r] of [
    [0.453, 0.216, 0.032],
    [0.408, 0.318, 0.024],
    [0.262, 0.268, 0.022],
    [0.153, 0.585, 0.026],
    [0.715, 0.203, 0.056],
  ]) {
    const lp = uvToScreen(lu, lv);
    if (lp.x < -80 || lp.x > W + 80 || lp.y < -80 || lp.y > H + 80) continue;
    const pulse = 0.93 + 0.07 * Math.sin(time * 2.8 + lu * 12);
    const g = ctx.createRadialGradient(lp.x, lp.y, 1, lp.x, lp.y, mw * r * pulse);
    g.addColorStop(0, `rgba(255, 224, 146, ${0.42 * glowMult})`);
    g.addColorStop(1, 'rgba(255, 194, 92, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(lp.x, lp.y, mw * r * pulse, 0, Math.PI * 2);
    ctx.fill();
  }

  // Harvested Flower/Seed Flight Animation
  for (let i = harvestFloats.length - 1; i >= 0; i--) {
    const hf = harvestFloats[i];
    hf.t += dt;
    if (hf.t >= hf.dur) {
      harvestFloats.splice(i, 1);
      continue;
    }
    const k = hf.t / hf.dur;
    const ease = 1 - Math.pow(1 - k, 3);
    const start = uvToScreen(hf.u, hf.v);
    const endX = W - 40;
    const endY = H - 185;
    const cx = start.x + (endX - start.x) * Math.max(0, (k - 0.22) / 0.78);
    const arcY = start.y - Math.sin(Math.min(1, k * 1.15) * Math.PI) * 58 + (endY - start.y) * Math.max(0, (k - 0.28) / 0.72);
    const im = IMGS[hf.imgKey];
    ctx.save();
    ctx.globalAlpha = k < 0.8 ? 1 : (1 - k) / 0.2;
    const sz = 42 * (1 - k * 0.35);
    if (im && im.complete) ctx.drawImage(im, cx - sz * 0.5, arcY - sz * 0.5, sz, sz);
    ctx.font = '600 12px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(20, 22, 16, 0.72)';
    ctx.fillText(hf.label, start.x + 1, start.y - 26 - ease * 36 + 1);
    ctx.fillStyle = '#fae5a6';
    ctx.fillText(hf.label, start.x, start.y - 26 - ease * 36);
    ctx.restore();
  }

  // Action Particles
  for (let i = actionParts.length - 1; i >= 0; i--) {
    const pt = actionParts[i];
    pt.life += dt;
    if (pt.life >= pt.max) {
      actionParts.splice(i, 1);
      continue;
    }
    pt.vv += pt.g;
    pt.u += pt.vu;
    pt.v += pt.vv;
    const scr = uvToScreen(pt.u, pt.v);
    ctx.save();
    ctx.globalAlpha = Math.max(0, 1 - pt.life / pt.max);
    ctx.fillStyle = pt.color;
    ctx.beginPath();
    if (pt.kind === 'drop') ctx.ellipse(scr.x, scr.y, pt.r * 0.7, pt.r * 1.55, 0.14, 0, Math.PI * 2);
    else if (pt.kind === 'seed') ctx.ellipse(scr.x, scr.y, pt.r * 1.15, pt.r * 0.7, pt.life * 9, 0, Math.PI * 2);
    else if (pt.kind === 'petal') ctx.ellipse(scr.x, scr.y, pt.r * 1.25, pt.r * 0.65, pt.life * 6, 0, Math.PI * 2);
    else ctx.arc(scr.x, scr.y, pt.r, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  if (S.weather === 'rain') {
    ctx.strokeStyle = 'rgba(215, 235, 246, 0.34)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let i = 0; i < 42; i++) {
      const rx = ((i * 97 + time * 140) % (W + 40)) - 20;
      const ry = ((i * 173 + time * 520) % (H + 40)) - 20;
      ctx.moveTo(rx, ry);
      ctx.lineTo(rx - 5, ry + 16);
    }
    ctx.stroke();
  }

  for (const m of sunMotes) {
    const mx = m.x * W + Math.sin(time * 0.6 + m.p) * 14;
    const my = m.y * H + Math.cos(time * 0.5 + m.p) * 10;
    const a = 0.14 + 0.32 * (0.5 + 0.5 * Math.sin(time * 2.0 + m.p));
    ctx.fillStyle = `rgba(255, 242, 196, ${a})`;
    ctx.beginPath();
    ctx.arc(mx, my, m.s, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = 'rgba(252, 212, 224, 0.70)';
  for (const cp of cherryPetals) {
    cp.x += cp.vx * 0.016;
    cp.y += cp.vy * 0.016;
    cp.a += 0.028;
    if (cp.y > H + 12) {
      cp.y = -12;
      cp.x = Math.random() * W;
    }
    if (cp.x > W + 12) cp.x = -12;
    ctx.beginPath();
    ctx.ellipse(cp.x, cp.y, cp.s, cp.s * 0.5, cp.a, 0, Math.PI * 2);
    ctx.fill();
  }
}

// ===== Hit-Testing & GestureFSM Integration =====
function pickPlot(sx: number, sy: number): PlotCell | null {
  const { u, v } = screenToUv(sx, sy);
  for (const p of sortedPlotsCache) {
    if (pointInQuad(u, v, p.corners)) return p;
  }
  return null;
}

function panBy(dx: number, dy: number) {
  const { mw, mh } = getMapDims();
  cam.tu -= dx / mw;
  cam.tv -= dy / mh;
  clampCam();
}

function canvasXY(e: { clientX: number; clientY: number }) {
  const r = canvas.getBoundingClientRect();
  return { x: e.clientX - r.left, y: e.clientY - r.top };
}

let brushedSet = new Set<string>();
let swipeActionCount = 0;
let lastToolErrorAt = 0;

function applyToolAt(p: PlotCell, isTap: boolean) {
  if (!isZoneUnlocked(S, p.zoneId)) {
    if (isTap) {
      toast('该区域尚未开放，已打开庄园地图');
      openModal('map');
    }
    return;
  }

  if (V.tool === 'transplant') {
    if (!V.transplantSourceId) {
      if (!p.speciesId) {
        if (isTap) toast('请先点选一株已种植的花卉', true);
        return;
      }
      V.transplantSourceId = p.id;
      audio.playTap();
      toast('已选中待移栽花卉，请点击目标已开垦空地');
      renderBottomUI();
      return;
    }
    if (V.transplantSourceId === p.id) {
      V.transplantSourceId = null;
      toast('已取消移栽选中');
      renderBottomUI();
      return;
    }
    const res = transplantPlot(S, V.transplantSourceId, p.id);
    if (res.ok) {
      playFxEvents(res.fx);
      toast(res.message);
      V.transplantSourceId = null;
      scheduleSave();
      renderTopHUD();
      renderRightOrbs();
      renderBottomUI();
    } else if (isTap) {
      toast(res.message, true);
    }
    return;
  }

  let res;
  if (V.tool === 'sow') {
    res = sowPlot(S, p.id, V.seedId);
  } else if (V.tool === 'water') {
    res = waterPlot(S, p.id);
  } else if (V.tool === 'fertilize') {
    res = fertilizePlot(S, p.id);
  } else if (V.tool === 'prune') {
    res = prunePlot(S, p.id);
  } else if (V.tool === 'harvest') {
    res = harvestPlot(S, p.id);
  } else if (V.tool === 'clear_till') {
    res = p.soilState === 'wilderness' ? clearWilderness(S, p.id) : tillPlot(S, p.id);
  } else if (V.tool === 'build') {
    res = buildOnPlot(S, p.id, V.buildId, V.buildRot);
  } else if (V.tool === 'demolish') {
    res = demolishOnPlot(S, p.id);
  } else {
    return;
  }

  if (res.ok) {
    swipeActionCount++;
    V.hoveredPlotId = p.id;
    playFxEvents(res.fx, { swipeIndex: isTap ? 0 : swipeActionCount });
    if (isTap || V.tool === 'harvest' || V.tool === 'build') {
      toast(res.message);
    }
    scheduleSave();
    renderTopHUD();
    renderRightOrbs();
    renderBottomUI();
  } else {
    const now = performance.now();
    if (isTap || now - lastToolErrorAt > 1200) {
      lastToolErrorAt = now;
      toast(res.message, true);
    }
  }
}

function renderMarquee(rect: BoxRect | null) {
  if (!rect) {
    boxMarqueeEl.classList.add('hidden');
    return;
  }
  const left = Math.min(rect.x1, rect.x2);
  const top = Math.min(rect.y1, rect.y2);
  const width = Math.abs(rect.x2 - rect.x1);
  const height = Math.abs(rect.y2 - rect.y1);
  boxMarqueeEl.classList.remove('hidden');
  boxMarqueeEl.style.left = left + 'px';
  boxMarqueeEl.style.top = top + 'px';
  boxMarqueeEl.style.width = width + 'px';
  boxMarqueeEl.style.height = height + 'px';
}

const gesture = new GestureFSM({
  onPan: (dx, dy) => panBy(dx, dy),
  onPinchZoom: (dz) => {
    cam.tzoom += dz;
    clampCam();
  },
  onHover: (x, y) => {
    if (V.tool) {
      const hp = pickPlot(x, y);
      V.hoveredPlotId = hp ? hp.id : null;
    } else {
      V.hoveredPlotId = null;
    }
  },
  onTap: (x, y) => {
    const p = pickPlot(x, y);
    if (!p) {
      V.selectedPlotId = null;
      closeSheet();
      renderContextPill();
    } else if (!isZoneUnlocked(S, p.zoneId)) {
      toast('该区域尚未开放，已打开庄园地图');
      openModal('map');
    } else {
      audio.playTap();
      V.selectedPlotId = p.id;
      renderContextPill();
    }
  },
  onLongPress: (x, y) => {
    const p = pickPlot(x, y);
    if (p && p.speciesId) {
      V.selectedPlotId = null;
      cam.tu = p.u;
      cam.tv = p.v;
      cam.tzoom = Math.max(cam.tzoom, 0.72);
      clampCam();
      openSheet(p.id);
      renderContextPill();
    }
  },
  onToolTap: (x, y) => {
    const p = pickPlot(x, y);
    if (p) {
      applyToolAt(p, true);
    } else if (V.tool === 'sow') {
      toast('请点击已开垦的空耕地进行播种');
    } else if (V.tool === 'clear_till') {
      toast('请点击草坪或荒地进行清理开垦');
    }
  },
  onBrushPoint: (x, y, isStart) => {
    if (isStart) {
      brushedSet = new Set();
      swipeActionCount = 0;
    }
    const p = pickPlot(x, y);
    if (p && !brushedSet.has(p.id)) {
      brushedSet.add(p.id);
      applyToolAt(p, isStart);
    }
  },
  onBrushEnd: () => {
    if (V.tool === 'sow' && swipeActionCount > 1) {
      const sp = getSpecies(S, V.seedId);
      toast(`连续播种完成：共播下 ${swipeActionCount} 株${sp ? ` ${sp.name}` : ''}`);
    } else if (V.tool === 'clear_till' && swipeActionCount > 1) {
      toast(`连续开垦完成：共整理 ${swipeActionCount} 块土地`);
    } else if (V.tool === 'water' && swipeActionCount > 1) {
      toast(`连续浇水完成：共浇润 ${swipeActionCount} 块土地`);
    }
    swipeActionCount = 0;
    V.hoveredPlotId = null;
  },
  onBoxUpdate: (rect) => renderMarquee(rect),
  onBoxCommit: (rect) => {
    renderMarquee(null);
    const minX = Math.min(rect.x1, rect.x2);
    const maxX = Math.max(rect.x1, rect.x2);
    const minY = Math.min(rect.y1, rect.y2);
    const maxY = Math.max(rect.y1, rect.y2);
    V.batchIds.clear();
    for (const p of sortedPlotsCache) {
      if (!isZoneUnlocked(S, p.zoneId)) continue;
      const sc = uvToScreen(p.u, p.v);
      if (sc.x >= minX && sc.x <= maxX && sc.y >= minY && sc.y <= maxY) {
        V.batchIds.add(p.id);
      }
    }
    if (V.batchIds.size === 0) {
      const single = pickPlot((minX + maxX) * 0.5, (minY + maxY) * 0.5);
      if (single && isZoneUnlocked(S, single.zoneId)) V.batchIds.add(single.id);
    }
    if (V.batchIds.size > 0) {
      audio.playTap();
      toast(`已框选 ${V.batchIds.size} 块土地，请选择批量操作`);
    }
    renderBottomUI();
  },
});

canvas.addEventListener('pointerdown', (e) => {
  audio.unlockAndStartAmbience();
  try {
    canvas.setPointerCapture(e.pointerId);
  } catch {
    // ignore
  }
  if (V.timePopover || V.morePopover) {
    V.timePopover = false;
    V.morePopover = false;
    renderTopHUD();
    renderBottomUI();
  }
  const pt = canvasXY(e);
  gesture.onPointerDown(e.pointerId, pt.x, pt.y, e.button, performance.now());
});
canvas.addEventListener('pointermove', (e) => {
  const pt = canvasXY(e);
  gesture.onPointerMove(e.pointerId, pt.x, pt.y, performance.now());
});
canvas.addEventListener('pointerup', (e) => {
  const pt = canvasXY(e);
  gesture.onPointerUp(e.pointerId, pt.x, pt.y, performance.now());
});
canvas.addEventListener('pointercancel', (e) => {
  gesture.onPointerCancel(e.pointerId);
});
canvas.addEventListener('pointerleave', () => {
  V.hoveredPlotId = null;
});
canvas.addEventListener('contextmenu', (e) => e.preventDefault());
canvas.addEventListener(
  'wheel',
  (e) => {
    e.preventDefault();
    cam.tzoom -= Math.sign(e.deltaY) * 0.075;
    clampCam();
  },
  { passive: false },
);

// ===== MINIMALIST FILIGREE UI (Locked 1:1 Baseline Layout) =====
const IC = {
  sprout: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20v-8.5"/><path d="M12 11.5c0-4 3-6.5 6.5-6.5 0 3.7-2.6 6.5-6.5 6.5Z"/><path d="M12 13.5c0-3.3-2.5-5.5-5.5-5.5 0 3.2 2.2 5.5 5.5 5.5Z"/></svg>`,
  build: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M4 11.5 12 5l8 6.5"/><path d="M6.5 10.5V19h11v-8.5"/><path d="M10.5 19v-4.2h3V19"/></svg>`,
  breed: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="M8 3.5c0 4.5 8 4.5 8 9s-8 4.5-8 8"/><path d="M16 3.5c0 4.5-8 4.5-8 9s8 4.5 8 8"/><path d="M9.5 7.5h5M9.5 16.5h5"/></svg>`,
  florist: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="M9 12 12 20l3-8"/><circle cx="12" cy="7.5" r="2.2"/><circle cx="8.6" cy="9.5" r="1.8"/><circle cx="15.4" cy="9.5" r="1.8"/></svg>`,
  menu: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><path d="M5 7h14M5 12h14M5 17h14"/></svg>`,
  bag: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M6.5 9h11l1.2 10a2 2 0 0 1-2 2.2H7.3a2 2 0 0 1-2-2.2L6.5 9Z"/><path d="M9.2 9V7a2.8 2.8 0 0 1 5.6 0v2"/><path d="M10 13.5h4"/></svg>`,
  harvest: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="9.5" r="2.1"/><path d="M12 4.2a2.2 2.2 0 0 1 2 3.3 2.2 2.2 0 0 1 2.1 3.2 2.2 2.2 0 0 1-2.4 3 2.2 2.2 0 0 1-3.4 0 2.2 2.2 0 0 1-2.4-3 2.2 2.2 0 0 1 2.1-3.2 2.2 2.2 0 0 1 2-3.3Z"/><path d="M12 14v6M9.5 18.5c1-.8 4-.8 5 0"/></svg>`,
  sun: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="12" r="4.5" fill="#f5c644" stroke="#ffe58e"/><path d="M12 3v2.2M12 18.8V21M3 12h2.2M18.8 12H21M5.6 5.6l1.6 1.6M16.8 16.8l1.6 1.6M18.4 5.6l-1.6 1.6M7.2 16.8l-1.6 1.6" stroke="#f5cb5c" stroke-linecap="round"/></svg>`,
  rain: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><path d="M6.5 14.5h11a3.5 3.5 0 0 0 .4-7A5 5 0 0 0 8 6.5a3.5 3.5 0 0 0-1.5 8Z"/><path d="M9 17.5l-1 2.5M13 17.5l-1 2.5M17 17.5l-1 2.5" stroke="#8ed4f0"/></svg>`,
  water: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="M7 11h8v7a2 2 0 0 1-2 2H9a2 2 0 0 1-2-2v-7Z"/><path d="M15 13l5-3.5M7 11a4 4 0 0 1 8 0"/></svg>`,
  fert: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="M8.5 7h7l2 4.5v6.5a2 2 0 0 1-2 2h-7a2 2 0 0 1-2-2v-6.5l2-4.5Z"/><path d="M12 15v-3M10.5 13.5h3"/></svg>`,
  prune: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><circle cx="7" cy="17.5" r="2.2"/><circle cx="17" cy="17.5" r="2.2"/><path d="M8.6 15.8 16.5 5.5M15.4 15.8 7.5 5.5"/></svg>`,
  till: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="M15 4 20 9l-7.5 7.5-5-5L15 4Z"/><path d="M9.5 14.5 4.5 19.5"/></svg>`,
  transplant: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M7 17v-5a4 4 0 0 1 4-4h6"/><path d="m14 5 3 3-3 3"/><path d="M5 17h4"/></svg>`,
  box: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-dasharray="3 2.5"><rect x="4.5" y="5.5" width="15" height="13" rx="2.5"/></svg>`,
  map: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M4 6.5 9.5 4.5l5 2L20 4.5v13l-5.5 2-5-2L4 19.5v-13Z"/><path d="M9.5 4.5v13M14.5 6.5v13"/></svg>`,
  book: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M5 4.5h11a2 2 0 0 1 2 2v13H7a2 2 0 0 0-2 2v-17Z"/><path d="M9 9h6M9 12.5h4"/></svg>`,
  shop: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M4 9.5 6 5h12l2 4.5"/><path d="M5.5 9.5V19h13V9.5"/></svg>`,
  cam: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><rect x="3.5" y="7" width="17" height="12" rx="3"/><path d="M8.5 7 10 4.5h4L15.5 7"/><circle cx="12" cy="13" r="3"/></svg>`,
  gear: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><circle cx="12" cy="12" r="3"/><path d="M12 4v2.2M12 17.8V20M4 12h2.2M17.8 12H20"/></svg>`,
};

const SEASON_TXT = { spring: '春', summer: '夏', autumn: '秋', winter: '冬' };
const TOD_TXT = { morning: '晨曦', noon: '午后', golden: '晴', evening: '灯夜' };

function renderTopHUD() {
  const r = S.res;
  const expPct = Math.min(100, Math.round((r.exp / nextExpForLevel(r.level)) * 100));
  const pendingQ = S.quests.filter((q) => !q.done);
  const temp = S.season === 'summer' ? 28 : S.season === 'winter' ? 6 : S.season === 'autumn' ? 18 : 22;

  document.getElementById('hud-top')!.innerHTML = `
    <div class="top-row">
      <div class="top-left">
        <div class="profile-pill glass" id="b-prof">
          <img class="av" src="${ASSETS.avatar}" alt="庄园主" />
          <div class="prof-meta">
            <div class="prof-title">花屿手记</div>
            <div class="prof-sub">Flora Atelier</div>
            <div class="prof-lvl-row">
              <span>Lv.${r.level}</span>
              <span class="exp-bar"><span class="exp-fill" style="width:${expPct}%"></span></span>
            </div>
          </div>
        </div>
        <div class="quest-pill glass ${V.questExpanded ? 'open' : ''}">
          <button class="q-toggle" id="b-qtog">
            <span class="q-ico">${IC.sprout}</span>
            <span>庄园目标</span>
            <span class="q-arr">${V.questExpanded ? '⌄' : '›'}</span>
          </button>
          ${V.questExpanded
            ? pendingQ.length
              ? pendingQ
                  .slice(0, 4)
                  .map((q) => {
                    const prog = Math.min(q.t, S.stats[q.m] || 0);
                    const ready = prog >= q.t;
                    return `<button class="q-item ${ready ? 'ready' : ''}" data-q="${q.id}">
                      <span class="q-chk">${ready ? '✓' : ''}</span>
                      <span class="q-name">${q.title}</span>
                      <span class="q-val">${ready ? '领奖' : `(${prog}/${q.t})`}</span>
                    </button>`;
                  })
                  .join('')
              : `<div class="q-done">全部阶段目标已达成</div>`
            : ''}
        </div>
      </div>

      <div class="top-right">
        <div class="cur-row">
          <button class="cur-pill glass" id="b-coins"><span class="coin-dot"></span><span>${r.coins.toLocaleString()}</span><span class="plus">+</span></button>
          <button class="cur-pill glass" id="b-petals"><span class="petal-dot"></span><span>${r.petals}</span><span class="plus">+</span></button>
        </div>
        <div style="position:relative;display:flex;justify-content:flex-end;">
          <button class="time-pill glass" id="b-time">
            <span class="w-ico">${S.weather === 'rain' ? IC.rain : IC.sun}</span>
            <span class="t-meta"><span>${SEASON_TXT[S.season]} · 第${S.day}日</span><span class="t-temp">${temp}°C · ${S.weather === 'rain' ? '细雨' : TOD_TXT[S.tod]}</span></span>
          </button>
          ${V.timePopover
            ? `
            <div class="time-pop glass">
              <div class="tp-row"><span class="tp-lb">流速</span><div class="tp-seg">${([1, 2, 4] as const)
                .map((n) => `<button class="tp-b ${S.scale === n ? 'on' : ''}" data-sc="${n}">${n}×</button>`)
                .join('')}</div></div>
              <div class="tp-row"><span class="tp-lb">光影</span><div class="tp-seg">${(['morning', 'golden', 'evening'] as const)
                .map((t) => `<button class="tp-b ${S.tod === t ? 'on' : ''}" data-td="${t}">${t === 'golden' ? '暖阳' : TOD_TXT[t]}</button>`)
                .join('')}</div></div>
              <div class="tp-row">
                <button class="tp-b" id="b-weath" style="flex:1">${S.weather === 'rain' ? '切换晴天' : '切换细雨'}</button>
                <button class="tp-b on" id="b-nextday" style="flex:1">进入下一天</button>
              </div>
            </div>
          `
            : ''}
        </div>
      </div>
    </div>
  `;

  document.getElementById('b-prof')!.onclick = () => openModal('warehouse');
  document.getElementById('b-qtog')!.onclick = () => {
    V.questExpanded = !V.questExpanded;
    renderTopHUD();
  };
  document.getElementById('b-coins')!.onclick = () => openModal('shop');
  document.getElementById('b-petals')!.onclick = () => openModal('shop');
  document.getElementById('b-time')!.onclick = () => {
    V.timePopover = !V.timePopover;
    renderTopHUD();
  };
  document.querySelectorAll('[data-q]').forEach(
    (b) =>
      ((b as HTMLElement).onclick = () => {
        const res = claimQuest(S, (b as HTMLElement).dataset.q!);
        if (!res.ok) return;
        playFxEvents(res.fx);
        toast(res.message);
        scheduleSave();
        renderTopHUD();
      }),
  );
  document.querySelectorAll('[data-sc]').forEach(
    (b) =>
      ((b as HTMLElement).onclick = () => {
        const sc = Number((b as HTMLElement).dataset.sc);
        S.scale = sc === 4 ? 4 : sc === 2 ? 2 : 1;
        toast(`生长流速 ${S.scale}×`);
        scheduleSave();
        renderTopHUD();
      }),
  );
  document.querySelectorAll('[data-td]').forEach(
    (b) =>
      ((b as HTMLElement).onclick = () => {
        S.tod = (b as HTMLElement).dataset.td as GameStateV5['tod'];
        scheduleSave();
        renderTopHUD();
      }),
  );
  const bw = document.getElementById('b-weath');
  if (bw) {
    bw.onclick = () => {
      S.weather = S.weather === 'sunny' ? 'rain' : 'sunny';
      toast(S.weather === 'rain' ? '庄园飘起润泽细雨' : '云开见晴');
      scheduleSave();
      renderTopHUD();
    };
  }
  const bn = document.getElementById('b-nextday');
  if (bn) {
    bn.onclick = () => {
      const res = advanceNextDay(S);
      V.timePopover = false;
      playFxEvents(res.fx);
      audio.playTone([440, 554, 659], 'triangle', 0.16, 0.042);
      toast(res.message);
      flushSave();
      renderTopHUD();
      renderRightOrbs();
    };
  }
}

function renderRightOrbs() {
  const ripeCount = sortedPlotsCache.filter(
    (p) => isZoneUnlocked(S, p.zoneId) && (p.plantStage === 'blooming' || p.plantStage === 'seeding'),
  ).length;
  document.getElementById('hud-right')!.innerHTML = `
    <button class="quick-orb glass" id="q-bag">${IC.bag}<span>背包</span></button>
    <button class="quick-orb glass ${V.tool === 'harvest' ? 'active' : ''}" id="q-harvest">${IC.harvest}<span>收获</span></button>
  `;
  document.getElementById('q-bag')!.onclick = () => openModal('warehouse');
  document.getElementById('q-harvest')!.onclick = () => {
    if (V.tool === 'harvest') setTool(null);
    else {
      setTool('harvest');
      toast(ripeCount ? `当前有 ${ripeCount} 株可采收花卉/花种，滑过即可采收` : '暂无成熟可采收花卉');
    }
  };
}

function setTool(t: ActiveTool) {
  V.tool = t;
  V.morePopover = false;
  V.selectedPlotId = null;
  V.hoveredPlotId = null;
  V.transplantSourceId = null;
  V.batchIds.clear();
  renderMarquee(null);

  if (t === 'build' || t === 'demolish') V.mainTab = 'build';
  else if (t) V.mainTab = 'plant';

  if (V.photoMode) gesture.setMode('photo');
  else if (t === 'box_select') gesture.setMode('boxSelect');
  else if (t) gesture.setMode('tool');
  else gesture.setMode('browse');

  canvas.classList.toggle('tool-cursor', Boolean(t));
  renderContextPill();
  renderRightOrbs();
  renderBottomUI();
}

function renderBottomUI() {
  const plantTools: ActiveTool[] = ['sow', 'water', 'fertilize', 'prune', 'clear_till', 'transplant', 'box_select', 'harvest'];
  const isPlantMode = Boolean(V.tool && plantTools.includes(V.tool));
  const isBuildMode = V.tool === 'build' || V.tool === 'demolish';
  let trayHtml = '';
  let bottomBarHtml = '';

  // Contextual Area Batch Action Bar (when plots are box-selected)
  if (V.tool === 'box_select' && V.batchIds.size > 0) {
    const ids = Array.from(V.batchIds);
    const plots = ids.map((id) => S.plots[id]).filter(Boolean);
    const canTill = plots.filter((p) => !p.speciesId && p.soilState !== 'tilled' && p.built !== 'path_cobble').length;
    const canSow = plots.filter((p) => !p.speciesId && p.soilState === 'tilled' && p.built !== 'path_cobble').length;
    const canWater = plots.filter((p) => p.soilState !== 'wilderness' && p.built !== 'path_cobble' && p.moisture < 96).length;
    const canFert = plots.filter((p) => p.soilState === 'tilled' && p.built !== 'path_cobble' && !(p.fert && p.fertility >= 95)).length;
    const canHarvest = plots.filter((p) => p.plantStage === 'blooming' || p.plantStage === 'seeding').length;
    const sp = getSpecies(S, V.seedId);

    trayHtml += `
      <div class="batch-bar glass">
        <div class="batch-top">
          <span class="batch-txt">已框选 ${V.batchIds.size} 块土地</span>
          <button class="b-cancel" id="b-bcancel">清空</button>
        </div>
        <div class="batch-acts">
          ${canTill ? `<button class="b-ok" data-ba="clear_till">批量开垦 (${canTill})</button>` : ''}
          ${canSow ? `<button class="b-ok" data-ba="sow">播${sp?.name.slice(0, 3) ?? '种'} (${Math.min(canSow, S.seeds[V.seedId] || 0)})</button>` : ''}
          ${canWater ? `<button class="b-ok" data-ba="water">批量浇水 (${canWater})</button>` : ''}
          ${canFert ? `<button class="b-ok" data-ba="fertilize">批量施肥 (${Math.min(canFert, S.res.fert)})</button>` : ''}
          ${canHarvest ? `<button class="b-ok" data-ba="harvest">批量采收 (${canHarvest})</button>` : ''}
        </div>
      </div>
    `;
  }

  if (isPlantMode) {
    const shortNames: Record<string, string> = {
      rose: '月季',
      hydrangea: '绣球',
      lavender: '薰衣草',
      sunflower: '向日葵',
      tulip: '郁金香',
      cosmos: '波斯菊',
      anemone: '银莲花',
      lily: '铃兰',
    };
    if (V.tool === 'sow' || V.tool === 'box_select') {
      trayHtml += `
        <div class="sub-drawer glass">
          <div class="strip">${allSpecies(S)
            .map(
              (sp) => `
            <button class="seed-item ${V.seedId === sp.id ? 'active' : ''}" data-sd="${sp.id}">
              <img src="${ASSETS[speciesSpriteKey(sp)] || ASSETS.pl_rose}" alt="${sp.name}" />
              <span class="si-n">${shortNames[sp.id] || sp.name.slice(0, 4)}</span>
              <span class="si-c">×${S.seeds[sp.id] || 0}</span>
            </button>`,
            )
            .join('')}
          </div>
        </div>
      `;
    }
    const pTools: [ActiveTool, string, string][] = [
      ['clear_till', '开垦', IC.till],
      ['sow', '播种', IC.sprout],
      ['water', '浇水', IC.water],
      ['fertilize', '施肥', IC.fert],
      ['prune', '修剪', IC.prune],
      ['transplant', '移栽', IC.transplant],
      ['box_select', '框选', IC.box],
    ];
    bottomBarHtml = `
      <div class="mode-bar glass">
        <button class="mode-back" id="b-exittool">‹ 返回</button>
        <div class="mode-tools mode-tools-scroll">
          ${pTools.map(([id, lb, ic]) => `<button class="mt-btn ${V.tool === id ? 'on' : ''}" data-st="${id}">${ic}<span>${lb}</span></button>`).join('')}
        </div>
      </div>
    `;
  } else if (isBuildMode) {
    if (V.tool === 'build') {
      trayHtml += `
        <div class="sub-drawer glass">
          <div class="strip">${BUILD_CATALOG.map(
            (b) => `
            <button class="seed-item ${V.buildId === b.id ? 'active' : ''}" data-bd="${b.id}">
              <img src="${ASSETS[b.imgKey]}" alt="${b.name}" />
              <span class="si-n">${b.name}</span>
              <span class="si-c">${b.coins}金</span>
            </button>`,
          ).join('')}
          </div>
        </div>
      `;
    }
    bottomBarHtml = `
      <div class="mode-bar glass">
        <button class="mode-back" id="b-exittool">‹ 返回</button>
        <div class="mode-tools mode-tools-3">
          <button class="mt-btn ${V.tool === 'build' ? 'on' : ''}" id="b-place">${IC.build}<span>放置</span></button>
          <button class="mt-btn" id="b-rot"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M21 12a9 9 0 1 1-2.64-6.36"/><path d="M21 3v6h-6"/></svg><span>旋转</span></button>
          <button class="mt-btn ${V.tool === 'demolish' ? 'on' : ''}" id="b-demo"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="M6 6l1 14h10l1-14"/></svg><span>拆除</span></button>
        </div>
      </div>
    `;
  } else {
    // STATE A · Locked Minimalist Browse Dock (exact 4 tabs + 1 menu orb = 5 buttons)
    if (V.morePopover) {
      const items = [
        ['map', '庄园地图', IC.map],
        ['journal', '植物手记', IC.book],
        ['shop', '种子商店', IC.shop],
        ['photo', '近景摄影', IC.cam],
        ['settings', '设置指南', IC.gear],
      ];
      trayHtml += `
        <div class="more-drawer glass">
          ${items.map(([id, lb, ic]) => `<button class="more-btn" data-mi="${id}">${ic}<span>${lb}</span></button>`).join('')}
        </div>
      `;
    }
    const dock: [typeof V.mainTab, string, string][] = [
      ['plant', '种植', IC.sprout],
      ['build', '建造', IC.build],
      ['breed', '育种', IC.breed],
      ['florist', '花艺', IC.florist],
    ];
    bottomBarHtml = `
      <div class="dock-row">
        <div class="main-dock glass">
          ${dock
            .map(([id, lb, ic]) => {
              const on = (id === 'plant' && V.mainTab === 'plant') || V.modal === id;
              return `<button class="dock-item ${on ? 'active' : ''}" data-dk="${id}">${ic}<span>${lb}</span></button>`;
            })
            .join('')}
        </div>
        <button class="menu-orb glass ${V.morePopover ? 'active' : ''}" id="b-more">${IC.menu}</button>
      </div>
    `;
  }

  const appEl = document.getElementById('app')!;
  appEl.classList.toggle('has-tray', Boolean(trayHtml));
  appEl.classList.toggle('has-batch', Boolean(V.tool === 'box_select' && V.batchIds.size > 0));
  const nav = document.getElementById('hud-bottom')!;
  nav.innerHTML = `<div class="bottom-col">${trayHtml}${bottomBarHtml}</div>`;

  nav.querySelectorAll('[data-dk]').forEach(
    (b) =>
      ((b as HTMLElement).onclick = () => {
        const id = (b as HTMLElement).dataset.dk as typeof V.mainTab;
        V.morePopover = false;
        if (id === 'plant') {
          V.mainTab = 'plant';
          setTool('sow');
        } else if (id === 'build') {
          setTool('build');
        } else {
          openModal(id);
        }
      }),
  );
  const bm = document.getElementById('b-more');
  if (bm) {
    bm.onclick = () => {
      V.morePopover = !V.morePopover;
      if (V.morePopover) {
        V.selectedPlotId = null;
        renderContextPill();
      }
      renderBottomUI();
    };
  }
  nav.querySelectorAll('[data-st]').forEach(
    (b) =>
      ((b as HTMLElement).onclick = () => {
        const next = (b as HTMLElement).dataset.st as ActiveTool;
        setTool(next);
        if (next === 'box_select') toast('单指拖动框选多块土地，双指可缩放平移');
        else if (next === 'transplant') toast('点击一株已种花卉，再点击空耕地完成移栽');
      }),
  );
  nav.querySelectorAll('[data-sd]').forEach(
    (b) =>
      ((b as HTMLElement).onclick = () => {
        V.seedId = (b as HTMLElement).dataset.sd!;
        renderBottomUI();
      }),
  );
  nav.querySelectorAll('[data-bd]').forEach(
    (b) =>
      ((b as HTMLElement).onclick = () => {
        V.buildId = (b as HTMLElement).dataset.bd as BuiltKind;
        renderBottomUI();
      }),
  );
  nav.querySelectorAll('[data-mi]').forEach(
    (b) =>
      ((b as HTMLElement).onclick = () => {
        const id = (b as HTMLElement).dataset.mi!;
        V.morePopover = false;
        if (id === 'photo') enterPhotoMode();
        else {
          openModal(id as NonNullable<typeof V.modal>);
          renderBottomUI();
        }
      }),
  );
  const ex = document.getElementById('b-exittool');
  if (ex) {
    ex.onclick = () => {
      V.mainTab = 'plant';
      setTool(null);
    };
  }
  const bp = document.getElementById('b-place');
  if (bp) bp.onclick = () => setTool('build');
  const br = document.getElementById('b-rot');
  if (br) {
    br.onclick = () => {
      V.buildRot = (V.buildRot + 1) % 4;
      toast('建造朝向已翻转');
    };
  }
  const bd = document.getElementById('b-demo');
  if (bd) bd.onclick = () => setTool(V.tool === 'demolish' ? 'build' : 'demolish');
  const bc = document.getElementById('b-bcancel');
  if (bc) {
    bc.onclick = () => {
      V.batchIds.clear();
      renderBottomUI();
    };
  }
  nav.querySelectorAll('[data-ba]').forEach(
    (b) =>
      ((b as HTMLElement).onclick = () => {
        const act = (b as HTMLElement).dataset.ba as BatchActionKind;
        const res = executeBatchAction(S, Array.from(V.batchIds), act, { speciesId: V.seedId });
        toast(res.message, !res.ok);
        if (res.ok) {
          playFxEvents(res.fx);
          scheduleSave();
          renderTopHUD();
          renderRightOrbs();
        }
        renderBottomUI();
      }),
  );
}

// ===== Contextual Floating Plot Pill =====
function positionContextPill() {
  const el = document.getElementById('ctx-pill')!;
  const p = !V.tool && !V.photoMode && V.selectedPlotId ? S.plots[V.selectedPlotId] : null;
  if (!p) {
    el.classList.add('hidden');
    return;
  }
  const scr = uvToScreen(p.u, p.v - 0.025);
  el.classList.remove('hidden');
  el.style.left = Math.max(106, Math.min(W - 106, scr.x)) + 'px';
  el.style.top = Math.max(115, Math.min(H - 135, scr.y)) + 'px';
}

function renderContextPill() {
  const el = document.getElementById('ctx-pill')!;
  const p = !V.tool && !V.photoMode && V.selectedPlotId ? S.plots[V.selectedPlotId] : null;
  if (!p) {
    el.classList.add('hidden');
    return;
  }
  positionContextPill();

  let btns: [string, string, boolean][] = [];
  if (p.built === 'path_cobble') {
    btns = [
      ['demolish', '拆除道路', false],
      ['buildHere', '建造', false],
    ];
  } else if (p.soilState === 'wilderness') {
    btns = [
      ['clear', '清理荒地', true],
      ['till', '开垦', false],
      ['buildHere', '建造', false],
    ];
  } else if (p.soilState === 'cleared') {
    btns = [
      ['till', '开垦翻土', true],
      ['buildHere', '建造', false],
    ];
  } else if (!p.speciesId) {
    btns = [
      ['sowHere', '播种', true],
      ['water', '浇水', false],
      ['fert', '底肥', false],
      ['buildHere', '建造', false],
    ];
  } else {
    const harvestLabel = p.plantStage === 'seeding' ? '采种' : '采收';
    const isReady = p.plantStage === 'blooming' || p.plantStage === 'seeding';
    btns = [
      isReady ? ['harvest', harvestLabel, true] : ['water', '浇水', true],
      ['fert', '施肥', false],
      ['move', '移栽', false],
      ['detail', '详情', false],
    ];
  }

  const label = describePlotStatus(S, p);
  const sunLabel = SUN_BAND_LABELS[sunlightToBand(p.sunlight)];
  const soilHint =
    p.soilState === 'tilled'
      ? ` · 湿${Math.round(p.moisture)}% 肥${Math.round(p.fertility)}% ${sunLabel}`
      : '';

  el.innerHTML = `
    <div class="ctx-title">${label}${soilHint}</div>
    <div class="ctx-btns glass">${btns.map(([a, lb, pr]) => `<button class="ctx-b ${pr ? 'pri' : ''}" data-ca="${a}">${lb}</button>`).join('')}</div>
  `;
  el.querySelectorAll('[data-ca]').forEach(
    (b) =>
      ((b as HTMLElement).onclick = (e) => {
        e.stopPropagation();
        const act = (b as HTMLElement).dataset.ca!;
        if (act === 'detail') {
          V.selectedPlotId = null;
          renderContextPill();
          openSheet(p.id);
          return;
        }
        if (act === 'move') {
          V.selectedPlotId = null;
          setTool('transplant');
          V.transplantSourceId = p.id;
          toast('已选中待移栽花卉，请点击目标空耕地');
          renderBottomUI();
          return;
        }
        if (act === 'sowHere') {
          V.selectedPlotId = null;
          const r = sowPlot(S, p.id, V.seedId);
          toast(r.message, !r.ok);
          if (r.ok) {
            playFxEvents(r.fx);
            scheduleSave();
            renderTopHUD();
            renderRightOrbs();
          }
          setTool('sow');
          return;
        }
        if (act === 'buildHere') {
          V.selectedPlotId = null;
          setTool('build');
          return;
        }
        const r =
          act === 'clear'
            ? clearWilderness(S, p.id)
            : act === 'till'
              ? tillPlot(S, p.id)
              : act === 'water'
                ? waterPlot(S, p.id)
                : act === 'fert'
                  ? fertilizePlot(S, p.id)
                  : act === 'demolish'
                    ? demolishOnPlot(S, p.id)
                    : harvestPlot(S, p.id);
        toast(r.message, !r.ok);
        if (r.ok) {
          playFxEvents(r.fx);
          V.selectedPlotId = null;
          scheduleSave();
          renderContextPill();
          renderTopHUD();
          renderRightOrbs();
        }
      }),
  );
}

// ===== Plant Detail Half-Sheet (with 4-Dim Soil Ecology Readout) =====
function openSheet(pid: string) {
  V.sheetPlotId = pid;
  V.sheetTab = 'growth';
  document.getElementById('sheet')!.classList.remove('hidden');
  renderSheet();
}
function closeSheet() {
  V.sheetPlotId = null;
  document.getElementById('sheet')!.classList.add('hidden');
}
function renderSheet() {
  const el = document.getElementById('sheet')!;
  const p = V.sheetPlotId ? S.plots[V.sheetPlotId] : null;
  if (!p || !p.speciesId || !p.plantStage) {
    closeSheet();
    return;
  }
  const sp = getSpecies(S, p.speciesId)!;
  const eco = computePlotEcology(S, p, sp);
  const effSun = getEffectiveSunlight(S, p);
  const sunBandTxt = SUN_BAND_LABELS[sunlightToBand(p.sunlight)];
  const stageName = PLANT_STAGE_LABELS[p.plantStage];
  const stTxt =
    p.plantStage === 'blooming'
      ? `${stageName} · 可采鲜花（或留花结种）`
      : p.plantStage === 'seeding'
        ? `${stageName} · 可采收花种`
        : `${stageName} (${Math.round(p.prog * 100)}%) · ${eco.totalRate.toFixed(2)}×`;

  let body = '';
  if (V.sheetTab === 'growth') {
    body = `
      <div class="sr"><span>当前阶段</span><strong id="sh-st">${stTxt}</strong></div>
      <div class="sr"><span>植株健康</span><span style="display:flex;align-items:center;gap:8px;"><span class="htrack"><span class="hfill" style="width:${Math.round(p.health)}%"></span></span>${Math.round(p.health)}%</span></div>
      <div class="soil-grid">
        <div class="soil-card"><span>土壤湿度</span><strong id="sh-mo">${Math.round(p.moisture)}%</strong><span class="${eco.moistureMatched ? 'match' : 'warn'}">${eco.moistureMatched ? '湿润适宜' : `喜 ${sp.preferredMoisture[0]}–${sp.preferredMoisture[1]}%`}</span></div>
        <div class="soil-card"><span>土壤肥沃度</span><strong id="sh-fe">${Math.round(p.fertility)}%</strong><span class="${p.fertility >= 65 ? 'match' : 'warn'}">${p.fertility >= 65 ? '养分充盈' : '建议施肥'}</span></div>
        <div class="soil-card"><span>土壤酸碱度</span><strong>pH ${p.ph.toFixed(1)}</strong><span class="${eco.phMatched ? 'match' : 'warn'}">${eco.phMatched ? '酸碱适生' : `喜 ${sp.preferredPh[0]}–${sp.preferredPh[1]}`}</span></div>
        <div class="soil-card"><span>地块光照</span><strong>${sunBandTxt} (${effSun})</strong><span class="${eco.sunMatched ? 'match' : 'warn'}">${eco.sunMatched ? '光照契合' : `喜${sp.sun}`}</span></div>
      </div>
    `;
  } else if (V.sheetTab === 'care') {
    body = `
      <div class="sr"><span>当前养护</span><span>${p.fert ? '已施肥' : '未施肥'} · ${p.pruned ? '已修剪' : '待修剪'} · ${p.poll ? '已授粉' : '未授粉'}</span></div>
      <div class="sr"><span>收获习性</span><span>${sp.harvestMode === 'perennial' ? '多年生复花' : '一年生/球根'} · 耗肥 ${sp.fertilityCost}</span></div>
      <div class="sr"><span>酸碱改良</span><div style="display:flex;gap:6px;"><button class="sbtn" data-sa="acid">调酸 (${S.res.acid})</button><button class="sbtn" data-sa="alk">调碱 (${S.res.alk})</button></div></div>
      <div style="font-size:11.5px;color:var(--sub);line-height:1.5;padding:4px 2px;">${sp.desc}</div>
    `;
  } else {
    body = (p.logs.length ? p.logs : [{ day: S.day, text: '在暖阳微风中自然生长。' }])
      .slice()
      .reverse()
      .map((l) => `<div class="sr"><span>第 ${l.day} 日</span><span>${l.text}</span></div>`)
      .join('');
  }

  const isHarvestable = p.plantStage === 'blooming' || p.plantStage === 'seeding';
  el.innerHTML = `
    <div class="sh-handle"></div>
    <div class="sh-head">
      <img class="sh-img" src="${ASSETS[speciesSpriteKey(sp, p.ph)]}" alt="${sp.name}" />
      <div style="flex:1;min-width:0;">
        <div class="sh-name">${sp.name} <span style="color:#f2d178;font-size:12px;">${'★'.repeat(p.stars)}</span></div>
        <div class="sh-latin">${sp.latin}</div>
      </div>
      <button class="xbtn" data-sa="close">×</button>
    </div>
    <div class="sh-tabs">
      <button class="stab ${V.sheetTab === 'growth' ? 'on' : ''}" data-st="growth">生态</button>
      <button class="stab ${V.sheetTab === 'care' ? 'on' : ''}" data-st="care">养护</button>
      <button class="stab ${V.sheetTab === 'log' ? 'on' : ''}" data-st="log">手记</button>
    </div>
    <div class="sh-body">${body}</div>
    <div class="sh-acts">
      <button class="act-b" data-sa="water">浇水</button>
      <button class="act-b" data-sa="fert">施肥</button>
      <button class="act-b" data-sa="prune">修剪</button>
      ${isHarvestable ? `<button class="act-b pri" data-sa="harvest">${p.plantStage === 'seeding' ? '采收花种' : '采收鲜花'}</button>` : `<button class="act-b" data-sa="move">移栽</button>`}
      ${p.plantStage === 'blooming' ? `<button class="act-b" data-sa="poll">人工授粉</button>` : ''}
      <button class="act-b" data-sa="photo">近景摄影</button>
    </div>
  `;

  el.querySelectorAll('[data-st]').forEach(
    (b) =>
      ((b as HTMLElement).onclick = () => {
        V.sheetTab = (b as HTMLElement).dataset.st as typeof V.sheetTab;
        renderSheet();
      }),
  );
  el.querySelectorAll('[data-sa]').forEach(
    (b) =>
      ((b as HTMLElement).onclick = () => {
        const a = (b as HTMLElement).dataset.sa!;
        if (a === 'close') {
          closeSheet();
          return;
        }
        if (a === 'photo') {
          closeSheet();
          cam.tu = p.u;
          cam.tv = p.v;
          cam.tzoom = 0.85;
          clampCam();
          enterPhotoMode();
          return;
        }
        if (a === 'move') {
          closeSheet();
          setTool('transplant');
          V.transplantSourceId = p.id;
          toast('已选中待移栽花卉，请点击目标空耕地');
          renderBottomUI();
          return;
        }
        const r =
          a === 'acid' || a === 'alk'
            ? adjustSoilPh(S, p.id, a)
            : a === 'water'
              ? waterPlot(S, p.id)
              : a === 'fert'
                ? fertilizePlot(S, p.id)
                : a === 'prune'
                  ? prunePlot(S, p.id)
                  : a === 'poll'
                    ? pollinatePlot(S, p.id)
                    : harvestPlot(S, p.id);
        toast(r.message, !r.ok);
        if (r.ok) {
          playFxEvents(r.fx);
          scheduleSave();
          renderTopHUD();
          renderRightOrbs();
          renderSheet();
        }
      }),
  );
}

// ===== Photo Mode & Modals =====
function enterPhotoMode() {
  V.photoMode = true;
  V.tool = null;
  V.selectedPlotId = null;
  gesture.setMode('photo');
  closeSheet();
  document.getElementById('app')!.classList.add('photo-mode');
  const bar = document.getElementById('photo-bar')!;
  bar.classList.remove('hidden');
  bar.innerHTML = `<span style="font-size:12px;color:#f4e6c2;">庄园摄影取景（自由拖动缩放）</span><button class="pbtn" id="p-snap">保存相片</button><button class="sbtn" id="p-exit">退出</button>`;
  document.getElementById('p-snap')!.onclick = () => {
    const a = document.createElement('a');
    a.href = canvas.toDataURL('image/png');
    a.download = `flora-atelier-day${S.day}.png`;
    a.click();
    toast('庄园相片已保存！');
  };
  document.getElementById('p-exit')!.onclick = () => {
    V.photoMode = false;
    gesture.setMode('browse');
    document.getElementById('app')!.classList.remove('photo-mode');
    bar.classList.add('hidden');
  };
}

function openModal(m: NonNullable<typeof V.modal>) {
  closeSheet();
  V.modal = m;
  V.timePopover = false;
  V.morePopover = false;
  document.getElementById('backdrop')!.classList.remove('hidden');
  renderModal();
}
function closeModal() {
  V.modal = null;
  document.getElementById('backdrop')!.classList.add('hidden');
  if (['breed', 'florist', 'warehouse'].includes(V.mainTab)) V.mainTab = 'plant';
  renderTopHUD();
  renderRightOrbs();
  renderBottomUI();
}
document.getElementById('backdrop')!.addEventListener('click', (e) => {
  if ((e.target as HTMLElement).id === 'backdrop') closeModal();
});

function renderModal() {
  const m = document.getElementById('modal')!;
  const wrap = (title: string, html: string) => {
    m.innerHTML = `<div class="m-hd"><h2>${title}</h2><button class="xbtn" id="mc">×</button></div><div class="m-bd">${html}</div>`;
    document.getElementById('mc')!.onclick = closeModal;
  };

  if (V.modal === 'map') {
    const { mw, mh } = getMapDims();
    const vpW = Math.min(100, (W / mw) * 100);
    const vpH = Math.min(100, (H / mh) * 100);
    const vpL = Math.max(0, Math.min(100 - vpW, cam.u * 100 - vpW / 2));
    const vpT = Math.max(0, Math.min(100 - vpH, cam.v * 100 - vpH / 2));
    const total = sortedPlotsCache.length;
    const open = sortedPlotsCache.filter((p) => isZoneUnlocked(S, p.zoneId)).length;
    wrap(
      '庄园全景与土地扩建',
      `
      <div style="font-size:12px;color:var(--sub);">庄园共 <strong style="color:var(--gold)">${total}</strong> 块可种可建土地（已开放 ${open} 格）。点击小地图移动镜头，或使用收益扩建新区域。</div>
      <div class="mm-box" id="mm-box">
        <img src="${ASSETS.estate_base}" alt="庄园地图" />
        <div class="mm-vp" style="left:${vpL}%;top:${vpT}%;width:${vpW}%;height:${vpH}%;"></div>
        ${ZONES.map((z) => `<button class="mm-pin ${isZoneUnlocked(S, z.id) ? '' : 'lock'}" style="left:${z.center[0] * 100}%;top:${z.center[1] * 100}%;" data-tp="${z.id}">${z.short}${isZoneUnlocked(S, z.id) ? '' : '🔒'}</button>`).join('')}
      </div>
      ${ZONES.map((z) => {
        const unl = isZoneUnlocked(S, z.id);
        const cnt = zonePlotCount(z);
        const planted = sortedPlotsCache.filter((p) => p.zoneId === z.id && Boolean(p.speciesId)).length;
        return `<div class="card ${unl ? 'ok' : ''}">
          <div style="display:flex;justify-content:space-between;align-items:center;">
            <div><strong>${z.name}</strong><div style="font-size:11px;color:var(--sub);">${z.sub}</div></div>
            <span class="tag">${unl ? '已开放' : `Lv.${z.lvl} 扩建`}</span>
          </div>
          <div style="font-size:11px;color:var(--sub);">${z.desc}</div>
          <div style="display:flex;justify-content:space-between;align-items:center;">
            <span style="font-size:11px;color:var(--gold);">${unl ? `在种 ${planted} / ${cnt} 格` : `需 ${z.coins}金 · ${z.wood}木 · ${z.stone}石`}</span>
            <div style="display:flex;gap:6px;">
              <button class="sbtn" data-tp="${z.id}">前往</button>
              ${unl ? '' : `<button class="pbtn" data-uz="${z.id}">立即扩建</button>`}
            </div>
          </div>
        </div>`;
      }).join('')}
    `,
    );
    document.getElementById('mm-box')!.addEventListener('click', (e) => {
      if ((e.target as HTMLElement).closest('[data-tp]')) return;
      const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
      cam.tu = Math.max(0.08, Math.min(0.92, (e.clientX - rect.left) / rect.width));
      cam.tv = Math.max(0.12, Math.min(0.90, (e.clientY - rect.top) / rect.height));
      clampCam();
      closeModal();
    });
    m.querySelectorAll('[data-tp]').forEach(
      (b) =>
        ((b as HTMLElement).onclick = () => {
          const z = ZONES.find((x) => x.id === (b as HTMLElement).dataset.tp)!;
          cam.tu = z.center[0];
          cam.tv = z.center[1];
          cam.tzoom = 0.20;
          clampCam();
          closeModal();
          toast(`已前往「${z.name}」`);
        }),
    );
    m.querySelectorAll('[data-uz]').forEach(
      (b) =>
        ((b as HTMLElement).onclick = () => {
          const res = unlockZone(S, (b as HTMLElement).dataset.uz!);
          toast(res.message, !res.ok);
          if (res.ok) {
            playFxEvents(res.fx);
            flushSave();
            renderTopHUD();
            renderModal();
          }
        }),
    );
  } else if (V.modal === 'shop') {
    const rescueReady = canClaimStarterRescue(S);
    wrap(
      '种子与园艺商店',
      `
      <div style="display:flex;justify-content:space-between;font-size:12px;color:var(--sub);">
        <span>金币 <strong style="color:var(--gold)">${S.res.coins.toLocaleString()}</strong></span>
        <span>木 ${S.res.wood} · 石 ${S.res.stone} · 肥 ${S.res.fert}</span>
      </div>
      ${rescueReady ? `<div class="card ok"><div style="font-size:12px;">花农互助站：检测到庄园资金与种子耗尽，可免费领取 3 粒波斯菊种子重新起盘。</div><button class="pbtn" id="b-rescue">免费领取新手互助种子 ×3</button></div>` : ''}
      <div class="g2">${allSpecies(S)
        .map(
          (sp) => `
        <div class="card">
          <div style="display:flex;align-items:center;gap:8px;"><img class="mini-im" src="${ASSETS[speciesSpriteKey(sp)]}" /><div><strong>${sp.name}</strong><div style="font-size:10.5px;color:var(--sub);">库存 ${S.seeds[sp.id] || 0} · ${sp.sun}</div></div></div>
          <div style="display:flex;gap:5px;">
            <button class="sbtn" style="flex:1" data-bs1="${sp.id}">买1 · ${sp.seedPrice}金</button>
            <button class="pbtn" style="flex:1" data-bs5="${sp.id}">买5 · ${sp.seedPrice * 5}金</button>
          </div>
        </div>`,
        )
        .join('')}
      </div>
      <div class="g2">
        <div class="card"><strong>有机花肥 ×5</strong><div style="font-size:10.5px;color:var(--sub);">恢复肥沃度并加速</div><button class="sbtn" data-sup="fert">60 金币</button></div>
        <div class="card"><strong>木材×8 + 石块×8</strong><div style="font-size:10.5px;color:var(--sub);">土地扩建与花坛建造</div><button class="sbtn" data-sup="mat">120 金币</button></div>
        <div class="card"><strong>蓝调酸土剂 ×3</strong><div style="font-size:10.5px;color:var(--sub);">降低 pH · 雾蓝绣球</div><button class="sbtn" data-sup="acid">45 金币</button></div>
        <div class="card"><strong>粉调碱土剂 ×3</strong><div style="font-size:10.5px;color:var(--sub);">提高 pH · 暮粉绣球</div><button class="sbtn" data-sup="alk">45 金币</button></div>
      </div>
    `,
    );
    const br = document.getElementById('b-rescue');
    if (br) {
      br.onclick = () => {
        const res = claimStarterRescue(S);
        toast(res.message, !res.ok);
        if (res.ok) {
          flushSave();
          renderModal();
        }
      };
    }
    m.querySelectorAll('[data-bs1]').forEach(
      (b) =>
        ((b as HTMLElement).onclick = () => {
          const res = buySeedPack(S, (b as HTMLElement).dataset.bs1!, 1);
          toast(res.message, !res.ok);
          if (res.ok) {
            audio.playTap();
            flushSave();
            renderTopHUD();
            renderModal();
          }
        }),
    );
    m.querySelectorAll('[data-bs5]').forEach(
      (b) =>
        ((b as HTMLElement).onclick = () => {
          const res = buySeedPack(S, (b as HTMLElement).dataset.bs5!, 5);
          toast(res.message, !res.ok);
          if (res.ok) {
            audio.playTap();
            flushSave();
            renderTopHUD();
            renderModal();
          }
        }),
    );
    m.querySelectorAll('[data-sup]').forEach(
      (b) =>
        ((b as HTMLElement).onclick = () => {
          const res = buySupply(S, (b as HTMLElement).dataset.sup as 'fert' | 'acid' | 'alk' | 'mat');
          toast(res.message, !res.ok);
          if (res.ok) {
            audio.playTap();
            flushSave();
            renderTopHUD();
            renderModal();
          }
        }),
    );
  } else if (V.modal === 'breed') {
    const owned = allSpecies(S).filter((s) => (S.harvested[s.id] || 0) > 0);
    const pA = getSpecies(S, V.breedA);
    const pB = getSpecies(S, V.breedB);
    const prev = pA && pB && pA.id !== pB.id ? makeHybridSpecies(pA, pB) : null;
    wrap(
      '杂交育种实验室',
      `
      <div style="font-size:12px;color:var(--sub);">选择两种已采收花材培育双色新品（80 金币，获赠 3 粒限定种子）。</div>
      <div class="g2">
        <div class="slot">${pA ? `<img class="mini-im" src="${ASSETS[speciesSpriteKey(pA)]}" /><strong>${pA.name}</strong>` : '<span style="color:var(--sub)">亲本 A</span>'}</div>
        <div class="slot">${pB ? `<img class="mini-im" src="${ASSETS[speciesSpriteKey(pB)]}" /><strong>${pB.name}</strong>` : '<span style="color:var(--sub)">亲本 B</span>'}</div>
      </div>
      ${prev ? `<div class="card ok"><div style="display:flex;align-items:center;gap:10px;"><img class="mini-im" src="${ASSETS.pl_hybrid}" /><div><span class="tag">新品预览 · ${'★'.repeat(prev.rarity)}</span><div style="font-weight:700;color:var(--gold);">${prev.name}</div><div style="font-size:11px;color:var(--sub);">${prev.desc}</div></div></div><button class="pbtn" id="b-br">开始培育（各1枝 + 80金）</button></div>` : `<button class="pbtn" disabled>请选择两种不同亲本</button>`}
      <div class="g2">${owned.map((sp) => `<button class="card ${V.breedA === sp.id || V.breedB === sp.id ? 'ok' : ''}" style="text-align:left" data-pp="${sp.id}"><div style="display:flex;align-items:center;gap:8px;"><img class="mini-im" src="${ASSETS[speciesSpriteKey(sp)]}" /><div><strong>${sp.name}</strong><div style="font-size:10.5px;color:var(--gold);">库存 ×${S.harvested[sp.id]}</div></div></div></button>`).join('')}</div>
    `,
    );
    m.querySelectorAll('[data-pp]').forEach(
      (b) =>
        ((b as HTMLElement).onclick = () => {
          const id = (b as HTMLElement).dataset.pp!;
          if (V.breedA === id) V.breedA = null;
          else if (V.breedB === id) V.breedB = null;
          else if (!V.breedA) V.breedA = id;
          else V.breedB = id;
          renderModal();
        }),
    );
    const bb = document.getElementById('b-br');
    if (bb && pA && pB) {
      bb.onclick = () => {
        const res = breedHybrid(S, pA.id, pB.id);
        toast(res.message, !res.ok);
        if (res.ok) {
          V.breedA = null;
          V.breedB = null;
          audio.playFanfare();
          flushSave();
          renderTopHUD();
          renderModal();
        }
      };
    }
  } else if (V.modal === 'florist') {
    const owned = allSpecies(S).filter((s) => (S.harvested[s.id] || 0) > 0);
    wrap(
      '花艺工坊与委托订单',
      `
      <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:8px;">${[0, 1, 2]
        .map((i) => {
          const sp = getSpecies(S, V.bqDraft[i] || null);
          return `<button class="slot" data-rmd="${i}">${sp ? `<img class="mini-im" src="${ASSETS[speciesSpriteKey(sp)]}" /><span style="font-size:10.5px;">${sp.name}</span>` : `<span style="color:var(--sub);font-size:11px;">花材 ${i + 1}</span>`}</button>`;
        })
        .join('')}</div>
      <button class="pbtn" id="b-crf" ${V.bqDraft.length < 3 ? 'disabled' : ''}>包扎花束（${V.bqDraft.length}/3 枝）</button>
      <div class="strip">${owned
        .map((sp) => {
          const rem = (S.harvested[sp.id] || 0) - V.bqDraft.filter((x) => x === sp.id).length;
          return `<button class="seed-item" data-ad="${sp.id}" ${rem <= 0 || V.bqDraft.length >= 3 ? 'disabled' : ''}><img src="${ASSETS[speciesSpriteKey(sp)]}" /><span class="si-n">${sp.name}</span><span class="si-c">剩 ${rem}</span></button>`;
        })
        .join('')}</div>
      <div style="font-weight:600;color:var(--gold);margin-top:4px;">庄园委托（成品花束：${S.bouquets.length}）</div>
      ${S.orders
        .map((o) => {
          const req = o.req.map((id) => getSpecies(S, id)?.name || id).join(' + ');
          const match = S.bouquets.find((b) => b.score >= o.minH && o.req.every((r) => b.ids.includes(r)));
          return `<div class="card"><div style="display:flex;justify-content:space-between;"><strong>${o.title}</strong><span class="tag">+${o.coins}金 +${o.petals}瓣</span></div><div style="font-size:11px;color:var(--sub);">${o.client} · 需求：${req}</div><button class="pbtn" data-fo="${o.id}" data-bq="${match?.uid || ''}" ${match ? '' : 'disabled'}>${match ? `交付「${match.name}」` : '请先包扎匹配花束'}</button></div>`;
        })
        .join('')}
    `,
    );
    m.querySelectorAll('[data-ad]').forEach(
      (b) =>
        ((b as HTMLElement).onclick = () => {
          if (V.bqDraft.length < 3) {
            V.bqDraft.push((b as HTMLElement).dataset.ad!);
            renderModal();
          }
        }),
    );
    m.querySelectorAll('[data-rmd]').forEach(
      (b) =>
        ((b as HTMLElement).onclick = () => {
          V.bqDraft.splice(Number((b as HTMLElement).dataset.rmd), 1);
          renderModal();
        }),
    );
    document.getElementById('b-crf')!.onclick = () => {
      const res = craftBouquet(S, V.bqDraft);
      toast(res.message, !res.ok);
      if (res.ok) {
        V.bqDraft = [];
        audio.playBloom();
        flushSave();
        renderTopHUD();
        renderModal();
      }
    };
    m.querySelectorAll('[data-fo]').forEach(
      (b) =>
        ((b as HTMLElement).onclick = () => {
          const res = fulfillOrder(S, (b as HTMLElement).dataset.fo!, (b as HTMLElement).dataset.bq!);
          toast(res.message, !res.ok);
          if (res.ok) {
            playFxEvents(res.fx);
            flushSave();
            renderTopHUD();
            renderModal();
          }
        }),
    );
  } else if (V.modal === 'journal') {
    const list = allSpecies(S);
    const disc = list.filter((s) => S.journal[s.id]?.disc).length;
    wrap(
      '植物百科手记',
      `
      <div style="font-size:12px;color:var(--sub);">已收录 <strong style="color:var(--gold)">${disc} / ${list.length}</strong> 种花卉</div>
      <div class="g2">${list
        .map((sp: SpeciesDef) => {
          const j = S.journal[sp.id];
          return `<div class="card" style="${j?.disc ? '' : 'opacity:0.45'}"><div style="display:flex;align-items:center;gap:8px;"><img class="mini-im" src="${ASSETS[speciesSpriteKey(sp)]}" /><div><strong>${j?.disc ? sp.name : '未发现'}</strong><div style="font-size:10px;color:var(--gold);font-style:italic;">${j?.disc ? sp.latin : '待培育收录'}</div></div></div><div style="font-size:10.5px;color:var(--sub);">${j?.disc ? `${sp.sun} · pH ${sp.preferredPh[0]}–${sp.preferredPh[1]} · ${sp.desc}` : '播种或杂交解锁'}</div></div>`;
        })
        .join('')}</div>
    `,
    );
  } else if (V.modal === 'warehouse') {
    const hv = Object.entries(S.harvested).filter(([, n]) => n > 0);
    const totalFlowers = hv.reduce((s, [, n]) => s + n, 0);
    wrap(
      '庄园仓库与鲜花出售',
      `
      <div class="sr"><span>基础建材与耗材</span><strong>木 ${S.res.wood} · 石 ${S.res.stone} · 肥 ${S.res.fert}</strong></div>
      <div style="display:flex;justify-content:space-between;align-items:center;">
        <span style="font-size:12px;color:var(--sub);">已采收鲜花共 <strong style="color:var(--gold)">${totalFlowers}</strong> 枝（高星品质享更高售价）</span>
        ${totalFlowers > 0 ? `<button class="pbtn" id="b-sellall">一键售出全部</button>` : ''}
      </div>
      <div class="g2">${hv
        .map(([id, n]) => {
          const sp = getSpecies(S, id);
          if (!sp) return '';
          const bucket = S.harvestedStars[id] || [0, n, 0];
          const topStar: 1 | 2 | 3 = bucket[2] > 0 ? 3 : bucket[1] > 0 ? 2 : 1;
          const unitPrice = getFlowerUnitPrice(sp.sellPrice, topStar);
          const starDetail = [
            bucket[2] ? `3★×${bucket[2]}` : '',
            bucket[1] ? `2★×${bucket[1]}` : '',
            bucket[0] ? `1★×${bucket[0]}` : '',
          ]
            .filter(Boolean)
            .join(' ');
          return `<div class="card">
            <div style="display:flex;align-items:center;gap:8px;"><img class="mini-im" src="${ASSETS[speciesSpriteKey(sp)]}" /><div><strong>${sp.name}</strong><div style="font-size:10px;color:var(--gold);">×${n} ${starDetail ? `(${starDetail})` : ''}</div></div></div>
            <div style="display:flex;gap:5px;">
              <button class="sbtn" style="flex:1" data-sf1="${id}">售1 (+${unitPrice}金)</button>
              ${n > 1 ? `<button class="pbtn" style="flex:1" data-sfa="${id}">全售</button>` : ''}
            </div>
          </div>`;
        })
        .join('') || '<div style="color:var(--sub);font-size:12px;">暂无已采收花材，请先种植并采收盛花期花卉</div>'}</div>
    `,
    );
    const bsa = document.getElementById('b-sellall');
    if (bsa) {
      bsa.onclick = () => {
        const res = sellAllHarvested(S);
        toast(res.message, !res.ok);
        if (res.ok) {
          playFxEvents(res.fx);
          flushSave();
          renderTopHUD();
          renderModal();
        }
      };
    }
    m.querySelectorAll('[data-sf1]').forEach(
      (b) =>
        ((b as HTMLElement).onclick = () => {
          const res = sellHarvestedFlower(S, (b as HTMLElement).dataset.sf1!, 1);
          toast(res.message, !res.ok);
          if (res.ok) {
            playFxEvents(res.fx);
            flushSave();
            renderTopHUD();
            renderModal();
          }
        }),
    );
    m.querySelectorAll('[data-sfa]').forEach(
      (b) =>
        ((b as HTMLElement).onclick = () => {
          const id = (b as HTMLElement).dataset.sfa!;
          const res = sellHarvestedFlower(S, id, S.harvested[id] || 0);
          toast(res.message, !res.ok);
          if (res.ok) {
            playFxEvents(res.fx);
            flushSave();
            renderTopHUD();
            renderModal();
          }
        }),
    );
  } else if (V.modal === 'settings') {
    wrap(
      '操作指南与设置',
      `
      <div class="sr"><span>单指拖动</span><span>自由平移电影级 2.5D 庄园</span></div>
      <div class="sr"><span>双指捏合 / 滚轮</span><span>任意模式下无冲突平滑缩放</span></div>
      <div class="sr"><span>点击空地 / 花卉</span><span>情境式清理、开垦、播种、移栽与采收</span></div>
      <div class="sr"><span>种植工具栏</span><span>支持连续刷选、移栽与区域框选批量管理</span></div>
      <div class="sr"><span>长按花卉</span><span>拉近镜头并查看 4 维土壤生态与手记</span></div>
      <div style="display:flex;gap:8px;margin-top:6px;">
        <button class="sbtn" id="b-mu" style="flex:1">${audio.isMuted() ? '开启音效' : '静音'}</button>
        <button class="sbtn" id="b-rs" style="flex:1;color:#f3a8a2;">重新荒地开局</button>
      </div>
    `,
    );
    document.getElementById('b-mu')!.onclick = () => {
      audio.toggleMute();
      renderModal();
    };
    document.getElementById('b-rs')!.onclick = () => {
      localStorage.removeItem(SAVE_KEY);
      S = createNewHomesteadState(Date.now());
      rebuildPlotSortCache();
      flushSave();
      closeModal();
      toast('已开启全新荒地庄园存档');
    };
  }
}

// ===== Main 60fps Loop + Frame Timing Telemetry =====
let lastT = performance.now();
let simAcc = 0;
const frameDurations: number[] = [];

function frame(now: number) {
  requestAnimationFrame(frame);
  const rawMs = now - lastT;
  const dt = Math.min(0.05, rawMs / 1000);
  lastT = now;

  if (frameDurations.length >= 120) frameDurations.shift();
  frameDurations.push(rawMs);

  cam.u += (cam.tu - cam.u) * Math.min(1, dt * 10);
  cam.v += (cam.tv - cam.v) * Math.min(1, dt * 10);
  cam.zoom += (cam.tzoom - cam.zoom) * Math.min(1, dt * 10);

  simAcc += dt;
  if (simAcc >= 0.4) {
    const prevDay = S.day;
    const prevTod = S.tod;
    const fx = tickSimulation(S, simAcc);
    simAcc = 0;
    if (fx.length > 0) {
      playFxEvents(fx);
      renderRightOrbs();
    }
    if (S.day !== prevDay || S.tod !== prevTod) {
      renderTopHUD();
      scheduleSave();
    }
    if (V.sheetPlotId && V.sheetTab === 'growth') {
      const p = S.plots[V.sheetPlotId];
      const stEl = document.getElementById('sh-st');
      const moEl = document.getElementById('sh-mo');
      const feEl = document.getElementById('sh-fe');
      if (p && p.speciesId && p.plantStage && stEl) {
        const sp = getSpecies(S, p.speciesId)!;
        const eco = computePlotEcology(S, p, sp);
        const stageName = PLANT_STAGE_LABELS[p.plantStage];
        stEl.textContent =
          p.plantStage === 'blooming'
            ? `${stageName} · 可采鲜花（或留花结种）`
            : p.plantStage === 'seeding'
              ? `${stageName} · 可采收花种`
              : `${stageName} (${Math.round(p.prog * 100)}%) · ${eco.totalRate.toFixed(2)}×`;
      }
      if (p && moEl) moEl.textContent = `${Math.round(p.moisture)}%`;
      if (p && feEl) feEl.textContent = `${Math.round(p.fertility)}%`;
    }
  }

  if (V.selectedPlotId) positionContextPill();
  renderWorld(now * 0.001, dt);
}

// ===== Verification & Debug Inspection Bridge =====
window.__cine = {
  getState: () => S,
  setCam: (u: number, v: number, z: number) => {
    cam.u = cam.tu = u;
    cam.v = cam.tv = v;
    cam.zoom = cam.tzoom = z;
    clampCam();
  },
  selectPlot: (id: string) => {
    V.selectedPlotId = id;
    renderContextPill();
  },
  setTool,
  openSheet,
  openModal,
  closeModal,
  clearWilderness: (id: string) => {
    const r = clearWilderness(S, id);
    if (r.ok) { playFxEvents(r.fx, { silentAudio: true }); flushSave(); renderTopHUD(); }
    return r;
  },
  tillPlot: (id: string) => {
    const r = tillPlot(S, id);
    if (r.ok) { playFxEvents(r.fx, { silentAudio: true }); flushSave(); renderTopHUD(); }
    return r;
  },
  sowPlot: (id: string, sid: string) => {
    const r = sowPlot(S, id, sid);
    if (r.ok) { playFxEvents(r.fx, { silentAudio: true }); flushSave(); renderTopHUD(); }
    return r;
  },
  waterPlot: (id: string) => {
    const r = waterPlot(S, id);
    if (r.ok) { playFxEvents(r.fx, { silentAudio: true }); flushSave(); }
    return r;
  },
  fertilizePlot: (id: string) => {
    const r = fertilizePlot(S, id);
    if (r.ok) { playFxEvents(r.fx, { silentAudio: true }); flushSave(); renderTopHUD(); }
    return r;
  },
  harvestPlot: (id: string) => {
    const r = harvestPlot(S, id);
    if (r.ok) { playFxEvents(r.fx, { silentAudio: true }); flushSave(); renderTopHUD(); renderRightOrbs(); }
    return r;
  },
  transplantPlot: (fromId: string, toId: string) => {
    const r = transplantPlot(S, fromId, toId);
    if (r.ok) { playFxEvents(r.fx, { silentAudio: true }); flushSave(); renderTopHUD(); }
    return r;
  },
  executeBatchAction: (ids: string[], act: BatchActionKind, sid?: string) => {
    const r = executeBatchAction(S, ids, act, { speciesId: sid });
    if (r.ok) { playFxEvents(r.fx, { silentAudio: true }); flushSave(); renderTopHUD(); renderRightOrbs(); }
    return r;
  },
  sellAll: () => {
    const r = sellAllHarvested(S);
    if (r.ok) { flushSave(); renderTopHUD(); }
    return r;
  },
  buySeed: (sid: string, cnt: number) => {
    const r = buySeedPack(S, sid, cnt);
    if (r.ok) { flushSave(); renderTopHUD(); }
    return r;
  },
  unlockZone: (zid: string) => {
    const r = unlockZone(S, zid);
    if (r.ok) { flushSave(); renderTopHUD(); }
    return r;
  },
  tickSim: (sec: number) => {
    const fx = tickSimulation(S, sec);
    playFxEvents(fx, { silentAudio: true });
    flushSave();
    renderTopHUD();
    renderRightOrbs();
    return fx;
  },
  flushSave,
  assetReport: () =>
    Object.entries(IMGS).map(([k, im]) => ({
      key: k,
      complete: im.complete,
      w: im.naturalWidth,
      h: im.naturalHeight,
    })),
  perfReport: () => {
    const sorted = [...frameDurations].sort((a, b) => a - b);
    const p95 = sorted.length ? sorted[Math.floor(sorted.length * 0.95)] : 0;
    const avg = sorted.length ? sorted.reduce((a, b) => a + b, 0) / sorted.length : 0;
    return { samples: sorted.length, avgMs: +avg.toFixed(2), p95Ms: +p95.toFixed(2), activeParticles: actionParts.length };
  },
  stats: () => ({
    schemaVersion: S.schemaVersion,
    totalPlots: sortedPlotsCache.length,
    soilStates: sortedPlotsCache.reduce<Record<string, number>>((a, p) => {
      a[p.soilState] = (a[p.soilState] || 0) + 1;
      return a;
    }, {}),
    plantStages: sortedPlotsCache.reduce<Record<string, number>>((a, p) => {
      if (p.plantStage) a[p.plantStage] = (a[p.plantStage] || 0) + 1;
      return a;
    }, {}),
  }),
};

clampCam();
renderTopHUD();
renderRightOrbs();
renderBottomUI();
if (offlineResult.elapsedSec >= 30) {
  toast(`欢迎回到庄园，已结算离线生长 ${Math.round(offlineResult.elapsedSec / 60)} 分钟`);
}
requestAnimationFrame(frame);
