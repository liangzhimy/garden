// 《花屿手记 · Flora Atelier》 V1.2 Panoramic 2.5D Cinematic CG App Shell
// Features:
// - 4x Area Seamless Panoramic World (2400x2336) with LOD0 + 4x4 Progressive ImageBitmap Tile Streaming
// - Inertial Momentum Camera Panning + Soft Elastic Bounds across all 4 directions
// - Contiguous Auto-Merging Cedar-Framed Garden Bed & Staked Cleared Turf Renderer
// - Headless Gameplay Simulation, Economy, v5 Persistence & Zero-Conflict Multi-Touch GestureFSM

import { GardenAudio } from './cine25d/audio';
import {
  drawContiguousClearedPlot,
  drawContiguousCobblePath,
  drawContiguousTilledBed,
  drawPlotCornerBrackets,
  type ScreenPt,
} from './cine25d/bedRenderer';
import { LivingManorController } from './cine25d/livingWorld';
import { WorldChunkStreamer } from './cine25d/worldStreamer';
import {
  ASSET_KEYS,
  BUILD_CATALOG,
  coreUv,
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
  adjustSoilPh,
  advanceNextDay,
  allSpecies,
  applyOfflineProgress,
  buildOnPlot,
  clearWilderness,
  computePlotEcology,
  DAY_DURATION_SEC,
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
  restoreMeadowPlot,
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
  ReclaimSubMode,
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

// Preload botanical, prop & UI sprites; panoramic terrain streams via WorldChunkStreamer!
const IMGS: Record<string, HTMLImageElement> = {};
for (const [k, src] of Object.entries(ASSETS)) {
  const im = new Image();
  im.decoding = 'async';
  im.src = src;
  IMGS[k] = im;
}

const worldStreamer = new WorldChunkStreamer('/assets/cine25d/world');
const audio = new GardenAudio();
const livingWorld = new LivingManorController();

function createSafeStorage() {
  try {
    const ls = window.localStorage;
    const probe = '__flora_probe__';
    ls.setItem(probe, '1');
    ls.removeItem(probe);
    return ls;
  } catch {
    const mem = new Map<string, string>();
    return {
      getItem: (k: string) => mem.get(k) ?? null,
      setItem: (k: string, v: string) => {
        mem.set(k, v);
      },
      removeItem: (k: string) => {
        mem.delete(k);
      },
    };
  }
}
const safeStorage = createSafeStorage();

// ===== Load Persistent State + Bounded Offline Catch-Up =====
const loaded = loadGameState(safeStorage, Date.now());
let S: GameStateV5 = loaded.state;
const offlineResult = applyOfflineProgress(S, Date.now());

const saveScheduler = new SaveScheduler(safeStorage, () => S);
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
  reclaimMode: 'reclaim' as ReclaimSubMode,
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

// Default camera frames the beloved central cottage & flowerbeds at zoom=0.28,
// while providing ~700px horizontal & ~450px vertical silky panning in ALL 4 directions!
const [INIT_U, INIT_V] = coreUv(0.50, 0.49);
const cam = {
  u: INIT_U,
  v: INIT_V,
  zoom: 0.28,
  tu: INIT_U,
  tv: INIT_V,
  tzoom: 0.28,
  vu: 0,
  vv: 0,
  dragging: false,
};

const canvas = document.getElementById('stage') as HTMLCanvasElement;
const boxMarqueeEl = document.getElementById('box-marquee') as HTMLDivElement;
const ctx = canvas.getContext('2d')!;
let W = 390;
let H = 844;
let dpr = 1;

function getMapDims(zoomVal = cam.zoom) {
  // Even at panoramic zoom=0.0, world is >=1.42x viewport height so all 4 directions pan generously!
  const baseW = Math.max(W * 1.48, H * MAP_ASPECT * 1.42);
  const scale = 1 + zoomVal * 1.65;
  const mw = baseW * scale;
  const mh = mw / MAP_ASPECT;
  return { mw, mh };
}

function getCamBounds(zoomVal = cam.tzoom) {
  const { mw, mh } = getMapDims(zoomVal);
  const hu = Math.min(0.48, W / (2 * mw));
  const hv = Math.min(0.48, H / (2 * mh));
  return { minU: hu, maxU: 1 - hu, minV: hv, maxV: 1 - hv };
}

function clampCam(allowOverscroll = false) {
  cam.tzoom = Math.max(0, Math.min(1, cam.tzoom));
  cam.zoom = Math.max(0, Math.min(1, cam.zoom));
  const { minU, maxU, minV, maxV } = getCamBounds(cam.tzoom);
  const slack = allowOverscroll ? 0.028 : 0;
  cam.tu = Math.max(minU - slack, Math.min(maxU + slack, cam.tu));
  cam.tv = Math.max(minV - slack, Math.min(maxV + slack, cam.tv));
}

function resize() {
  W = Math.max(320, window.innerWidth || document.documentElement.clientWidth || 390);
  H = Math.max(480, window.innerHeight || document.documentElement.clientHeight || 780);
  dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.round(W * dpr);
  canvas.height = Math.round(H * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  clampCam(false);
}
window.addEventListener('resize', resize);

function uvToScreen(u: number, v: number): ScreenPt {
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

const [bf1u, bf1v] = coreUv(0.44, 0.52);
const [bf2u, bf2v] = coreUv(0.64, 0.58);
const [bf3u, bf3v] = coreUv(0.30, 0.58);
const butterflies = [
  { u: bf1u, v: bf1v, tu: bf2u, tv: bf1v, pause: 0, wing: 0, c1: '#fff6da', c2: '#e7c16a', size: 6.4 },
  { u: bf2u, v: bf2v, tu: bf1u, tv: bf2v, pause: 1.2, wing: 2.1, c1: '#ffd9e6', c2: '#e49bb4', size: 5.8 },
  { u: bf3u, v: bf3v, tu: 0.42, tv: 0.78, pause: 0.6, wing: 4.0, c1: '#e4f0ff', c2: '#9abde6', size: 5.4 },
];
const [hb1u, hb1v] = coreUv(0.56, 0.53);
const [hb2u, hb2v] = coreUv(0.36, 0.56);
const [hb3u, hb3v] = coreUv(0.68, 0.55);
const honeybees = [
  { cu: hb1u, cv: hb1v, ru: 0.018, rv: 0.010, spd: 2.2, ph: 0 },
  { cu: hb2u, cv: hb2v, ru: 0.015, rv: 0.009, spd: 2.5, ph: 2.4 },
  { cu: hb3u, cv: hb3v, ru: 0.016, rv: 0.008, spd: 2.0, ph: 4.5 },
];

const actionParts: ActionParticle[] = [];
const waterAnims = new Map<string, PlotAnim>();
const stageAnims = new Map<string, PlotAnim>();
const harvestFloats: HarvestFloat[] = [];
let currentRenderTime = 0;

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
        ? 0.00065 + Math.random() * 0.0010
        : 0.0011 + Math.random() * 0.0022;
    actionParts.push({
      u: u + (Math.random() - 0.5) * 0.009,
      v:
        kind === 'drop'
          ? v - 0.022 - Math.random() * 0.009
          : kind === 'seed'
            ? v - 0.018 - Math.random() * 0.008
            : v - 0.003,
      vu: Math.cos(a) * spd * (kind === 'drop' || kind === 'seed' ? 0.35 : 1),
      vv:
        kind === 'drop'
          ? 0.0018 + Math.random() * 0.0016
          : kind === 'seed'
            ? 0.0015 + Math.random() * 0.0012
            : kind === 'petal'
              ? -0.0016 - Math.random() * 0.0012
              : -0.003 - Math.random() * 0.002,
      g: kind === 'petal' ? 0.000045 : 0.00017,
      life: 0,
      max: kind === 'petal' ? 1.05 : kind === 'seed' ? 0.44 : 0.58 + Math.random() * 0.2,
      color,
      r: kind === 'drop' ? 2.5 : kind === 'seed' ? 2.2 : 3.0,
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

function playFxEvents(fx: FxEvent[], opts?: { silentAudio?: boolean; swipeIndex?: number }) {
  const silent = opts?.silentAudio ?? false;
  let audioPlayed = false;

  for (const ev of fx) {
    if (ev.kind === 'clear') {
      spawnBurst(ev.u, ev.v, '#7d8e5c', 7, 'dot');
      spawnBurst(ev.u, ev.v, '#b8ab92', 5, 'dot');
      if (!silent && !audioPlayed) {
        audio.playClear();
        audioPlayed = true;
      }
    } else if (ev.kind === 'till') {
      spawnBurst(ev.u, ev.v, '#6b472b', 10, 'dot');
      spawnBurst(ev.u, ev.v, '#9e734d', 4, 'dot');
      if (!silent && !audioPlayed) {
        audio.playTill();
        audioPlayed = true;
      }
    } else if (ev.kind === 'restore_grass') {
      spawnBurst(ev.u, ev.v, '#8ab464', 9, 'dot');
      if (!silent && !audioPlayed) {
        audio.playClear();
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
function plotScreenCorners(p: PlotCell): [ScreenPt, ScreenPt, ScreenPt, ScreenPt] {
  return [
    uvToScreen(p.corners[0][0], p.corners[0][1]),
    uvToScreen(p.corners[1][0], p.corners[1][1]),
    uvToScreen(p.corners[2][0], p.corners[2][1]),
    uvToScreen(p.corners[3][0], p.corners[3][1]),
  ];
}

function drawScreenPoly(
  pts: [ScreenPt, ScreenPt, ScreenPt, ScreenPt],
  fill: string | null,
  stroke: string | null,
  lw = 1.1,
) {
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  ctx.lineTo(pts[1].x, pts[1].y);
  ctx.lineTo(pts[2].x, pts[2].y);
  ctx.lineTo(pts[3].x, pts[3].y);
  ctx.closePath();
  if (fill) {
    ctx.fillStyle = fill;
    ctx.fill();
  }
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = lw;
    ctx.stroke();
  }
}

function plotSpanFromCorners(pts: [ScreenPt, ScreenPt, ScreenPt, ScreenPt]): number {
  const wTop = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
  const wBot = Math.hypot(pts[2].x - pts[3].x, pts[2].y - pts[3].y);
  const hAvg =
    (Math.hypot(pts[3].x - pts[0].x, pts[3].y - pts[0].y) +
      Math.hypot(pts[2].x - pts[1].x, pts[2].y - pts[1].y)) *
    0.5;
  return Math.max(20, (wTop + wBot) * 0.28 + hAvg * 0.44);
}

// Pre-baked grounded AO + directional golden-hour cast shadow sprite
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
  anchorRatio?: number,
) {
  const isLantern = imgKey === 'pr_lantern';
  const lanLit = isLantern ? livingWorld.getPlayerLanternIntensity(S, currentRenderTime) : 0;
  const baseImg = isLantern && IMGS.pr_lantern_day?.complete && IMGS.pr_lantern_day.naturalWidth > 0
    ? IMGS.pr_lantern_day
    : IMGS[imgKey];
  if (!baseImg || !baseImg.complete || baseImg.naturalWidth === 0) return;
  const base = uvToScreen(u, v);
  if (base.x < -140 || base.x > W + 140 || base.y < -140 || base.y > H + 140) return;

  const aspect = baseImg.naturalWidth / baseImg.naturalHeight;
  const h = span * sizeMult;
  const w = h * aspect;

  const sh = getShadowSprite();
  ctx.drawImage(sh, base.x - w * 0.52, base.y - h * 0.24, w * 1.18, h * 0.56);

  ctx.save();
  ctx.translate(base.x, base.y + h * 0.11);
  if (restTilt !== 0) ctx.rotate(restTilt);
  if (sway !== 0) ctx.transform(1, 0, sway, 1, 0, 0);
  if (flipX) ctx.scale(-1, 1);

  const yAnchor = anchorRatio ?? (isProp ? 0.88 : 0.86);
  ctx.drawImage(baseImg, -w * 0.5, -h * yAnchor, w, h);
  if (isLantern && lanLit > 0.01 && IMGS.pr_lantern?.complete) {
    ctx.globalAlpha = lanLit;
    ctx.drawImage(IMGS.pr_lantern, -w * 0.5, -h * yAnchor, w, h);
  }
  ctx.restore();

  if (isLantern && lanLit > 0.01) {
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    const g = ctx.createRadialGradient(base.x, base.y - h * 0.58, 1, base.x, base.y - h * 0.58, h * 0.72);
    g.addColorStop(0, `rgba(255, 228, 150, ${(0.56 * lanLit).toFixed(3)})`);
    g.addColorStop(0.5, `rgba(255, 196, 96, ${(0.24 * lanLit).toFixed(3)})`);
    g.addColorStop(1, 'rgba(255, 180, 82, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(base.x, base.y - h * 0.58, h * 0.72, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}

const GH_ROOF_POLY = ([[0.602, 0.092], [0.786, 0.092], [0.802, 0.146], [0.596, 0.146]] as [number, number][]).map(
  ([u, v]) => coreUv(u, v),
);
const GH_FRONT_POLY = ([[0.600, 0.146], [0.802, 0.146], [0.802, 0.242], [0.600, 0.242]] as [number, number][]).map(
  ([u, v]) => coreUv(u, v),
);
const [GH_GLINT_U, GH_GLINT_V] = coreUv(0.688, 0.094);

function drawGlasshouseSheen(time: number, mw: number) {
  if (S.tod === 'evening' || S.weather === 'rain') return;
  const gp = uvToScreen(GH_GLINT_U, GH_GLINT_V);
  if (gp.x < -220 || gp.x > W + 220 || gp.y < -220 || gp.y > H + 220) return;

  const cycle = (time * 0.15) % 1;
  const sweepCu = 0.575 + cycle * 0.26;
  const [swAu, swAv] = coreUv(sweepCu - 0.048, 0.085);
  const [swBu, swBv] = coreUv(sweepCu + 0.038, 0.245);

  for (const poly of [GH_ROOF_POLY, GH_FRONT_POLY]) {
    ctx.save();
    ctx.beginPath();
    poly.forEach((pt, i) => {
      const s = uvToScreen(pt[0], pt[1]);
      if (i === 0) ctx.moveTo(s.x, s.y);
      else ctx.lineTo(s.x, s.y);
    });
    ctx.closePath();
    ctx.clip();

    const sA = uvToScreen(swAu, swAv);
    const sB = uvToScreen(swBu, swBv);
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
    const r = mw * 0.0055 * (0.6 + glint * 0.8);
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
      if (dist < 0.008) {
        b.pause = 1.4 + Math.random() * 2.2;
        const blooms = sortedPlotsCache.filter((p) => p.plantStage === 'blooming' && isZoneUnlocked(S, p.zoneId));
        if (blooms.length > 0 && Math.random() < 0.68) {
          const target = blooms[Math.floor(Math.random() * blooms.length)];
          b.tu = target.u + (Math.random() - 0.5) * 0.012;
          b.tv = target.v + (Math.random() - 0.5) * 0.008;
        } else {
          b.tu = 0.28 + Math.random() * 0.42;
          b.tv = 0.42 + Math.random() * 0.36;
        }
      } else {
        const spd = 0.020;
        b.u += (du / dist) * spd * dt + Math.sin(time * 3.1 + b.wing) * 0.004 * dt;
        b.v += (dv / dist) * spd * dt + Math.cos(time * 2.7 + b.wing) * 0.003 * dt;
      }
    }
    const p = uvToScreen(b.u, b.v - 0.009);
    if (p.x < -20 || p.x > W + 20 || p.y < -20 || p.y > H + 20) continue;
    const flapSpeed = b.pause > 0 ? 4.5 : 14.5;
    const wingSpan = Math.max(0.22, Math.abs(Math.cos(time * flapSpeed + b.wing)));
    const sc = b.size * Math.max(0.85, Math.min(1.40, mw / 1600));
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
    const p = uvToScreen(u, v - 0.008);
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

// Pre-sorted plot cache + O(1) quad grid neighbor index for contiguous bed merging
let sortedPlotsCache: PlotCell[] = [];
const gridPlotIndex = new Map<string, PlotCell>();
function rebuildPlotSortCache() {
  sortedPlotsCache = Object.values(S.plots).sort((a, b) => a.v - b.v);
  gridPlotIndex.clear();
  for (const p of sortedPlotsCache) {
    gridPlotIndex.set(`${p.quadId}_${p.r}_${p.c}`, p);
  }
}
rebuildPlotSortCache();

function renderWorld(time: number, dt: number) {
  currentRenderTime = time;
  livingWorld.update(S, dt, time);

  ctx.fillStyle = '#1b2016';
  ctx.fillRect(0, 0, W, H);
  const { mw, mh } = getMapDims();
  const tl = uvToScreen(0, 0);

  // LAYER 0: Progressive LOD0 + 4x4 Frustum-Culled Panoramic CG World Chunks + Living Terrain Pass
  worldStreamer.draw(ctx, tl.x, tl.y, mw, mh, W, H, cam.vu, cam.vv);
  livingWorld.drawWaterAndRipples(ctx, S, time, mw, W, H, uvToScreen);
  livingWorld.drawPanoramicCanopies(ctx, worldStreamer, time, W, H, uvToScreen);
  drawGlasshouseSheen(time, mw);
  livingWorld.drawPreTintArchitecturalLights(ctx, IMGS.lights_atlas, S, time, W, H, uvToScreen);
  livingWorld.drawCloudShadows(ctx, S, time, mw, mh, W, H, uvToScreen);

  // Compute visible UV frustum (+ generous padding for tall sunflowers/lanterns) for O(1) plot culling!
  const visU0 = cam.u - W / (2 * mw) - 0.055;
  const visU1 = cam.u + W / (2 * mw) + 0.055;
  const visV0 = cam.v - H / (2 * mh) - 0.045;
  const visV1 = cam.v + H / (2 * mh) + 0.075;

  // LAYER 1: Contiguous Cedar-Framed Meadow Flowerbeds, Staked Cleared Plots & Moisture Shading
  for (const p of sortedPlotsCache) {
    if (p.u < visU0 || p.u > visU1 || p.v < visV0 || p.v > visV1) continue;
    if (!isZoneUnlocked(S, p.zoneId)) continue;

    const pts = plotScreenCorners(p);
    const span = plotSpanFromCorners(pts);

    if (p.built === 'path_cobble') {
      drawContiguousCobblePath(ctx, p, pts, IMGS.tex_cobble, gridPlotIndex);
    } else if (!p.preTilled && p.soilState === 'cleared') {
      drawContiguousClearedPlot(ctx, p, pts, span, gridPlotIndex, IMGS.tex_cleared);
    } else if (!p.preTilled && p.soilState === 'tilled') {
      drawContiguousTilledBed(ctx, p, pts, span, gridPlotIndex, IMGS.estate_base, IMGS.tex_tilled);
    } else if (p.preTilled && p.soilState === 'tilled') {
      // Native CG wooden beds: subtle moisture darkening or dry warmth
      if (p.moisture >= 74) {
        const wa = waterAnims.get(p.id);
        const dampEase = wa ? Math.min(1, wa.t / (wa.dur * 0.65)) : 1;
        const wetAlpha = Math.min(0.42, ((p.moisture - 70) / 30) * 0.42) * (0.35 + 0.65 * dampEase);
        ctx.save();
        ctx.globalCompositeOperation = 'multiply';
        drawScreenPoly(pts, `rgba(38, 20, 8, ${wetAlpha})`, null);
        ctx.restore();
      } else if (p.moisture <= 32) {
        const dryAlpha = Math.min(0.20, ((36 - p.moisture) / 36) * 0.20);
        ctx.save();
        ctx.globalCompositeOperation = 'screen';
        drawScreenPoly(pts, `rgba(210, 192, 154, ${dryAlpha})`, null);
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
    const span = p ? plotSpanFromCorners(plotScreenCorners(p)) : 40;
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

  // LAYER 2: Refined Filigree Contextual Plot Guides (ONLY in active tool/selection; ZERO clutter in browse!)
  if (V.tool || V.selectedPlotId || V.batchIds.size > 0 || V.transplantSourceId) {
    for (const p of sortedPlotsCache) {
      if (p.u < visU0 || p.u > visU1 || p.v < visV0 || p.v > visV1) continue;
      if (!isZoneUnlocked(S, p.zoneId)) continue;

      const pts = plotScreenCorners(p);
      const isSwept = V.batchIds.has(p.id) || V.hoveredPlotId === p.id;

      if (V.transplantSourceId === p.id) {
        drawScreenPoly(pts, 'rgba(248, 214, 128, 0.34)', 'rgba(255, 240, 186, 0.95)', 1.5);
      } else if (V.batchIds.has(p.id)) {
        drawScreenPoly(pts, 'rgba(156, 214, 122, 0.30)', 'rgba(222, 248, 192, 0.86)', 1.2);
      } else if (V.selectedPlotId === p.id) {
        drawScreenPoly(pts, 'rgba(244, 224, 162, 0.20)', 'rgba(250, 232, 174, 0.90)', 1.25);
      } else if (V.tool === 'clear_till') {
        if (V.reclaimMode === 'restore_grass') {
          if (p.preTilled || p.speciesId || p.built || p.soilState === 'wilderness') continue;
          if (isSwept) {
            drawScreenPoly(pts, 'rgba(168, 218, 132, 0.30)', 'rgba(224, 248, 196, 0.90)', 1.2);
          } else {
            drawPlotCornerBrackets(ctx, pts, 'rgba(210, 238, 176, 0.52)');
          }
        } else if (V.reclaimMode === 'clear_only') {
          if (p.speciesId || p.built === 'path_cobble' || p.soilState !== 'wilderness') continue;
          if (isSwept) {
            drawScreenPoly(pts, 'rgba(238, 220, 174, 0.26)', 'rgba(248, 236, 198, 0.88)', 1.2);
          } else {
            drawPlotCornerBrackets(ctx, pts, 'rgba(244, 232, 192, 0.36)');
          }
        } else {
          // Default `reclaim` (1-step cedar bed reclamation)
          if (p.speciesId || p.built === 'path_cobble' || p.soilState === 'tilled') continue;
          if (isSwept) {
            drawScreenPoly(pts, 'rgba(212, 168, 114, 0.32)', 'rgba(248, 228, 176, 0.92)', 1.3);
          } else {
            drawPlotCornerBrackets(ctx, pts, 'rgba(244, 228, 184, 0.38)');
          }
        }
      } else if (V.tool === 'sow') {
        if (p.speciesId || p.built === 'path_cobble' || p.soilState !== 'tilled') continue;
        if (isSwept) {
          drawScreenPoly(pts, 'rgba(156, 214, 122, 0.30)', 'rgba(222, 248, 192, 0.84)', 1.2);
        } else {
          drawPlotCornerBrackets(ctx, pts, 'rgba(246, 240, 216, 0.34)');
        }
      } else if (V.tool === 'water') {
        if (p.soilState === 'wilderness' || p.built === 'path_cobble' || p.moisture >= 96) continue;
        if (isSwept) {
          drawScreenPoly(pts, 'rgba(148, 218, 244, 0.30)', 'rgba(202, 242, 255, 0.86)', 1.2);
        } else {
          drawPlotCornerBrackets(ctx, pts, 'rgba(182, 232, 250, 0.34)');
        }
      } else if (V.tool === 'fertilize') {
        if (p.soilState !== 'tilled' || p.built === 'path_cobble' || (p.fert && p.fertility >= 95)) continue;
        if (isSwept) {
          drawScreenPoly(pts, 'rgba(244, 218, 146, 0.28)', 'rgba(248, 232, 172, 0.86)', 1.2);
        } else {
          drawPlotCornerBrackets(ctx, pts, 'rgba(248, 232, 172, 0.34)');
        }
      } else if (V.tool === 'prune') {
        if (!p.speciesId || p.pruned || p.plantStage === 'seed' || p.plantStage === 'sprouting') continue;
        if (isSwept) {
          drawScreenPoly(pts, 'rgba(156, 214, 122, 0.28)', 'rgba(218, 248, 192, 0.86)', 1.2);
        } else {
          drawPlotCornerBrackets(ctx, pts, 'rgba(218, 248, 192, 0.36)');
        }
      } else if (V.tool === 'harvest') {
        if (p.plantStage !== 'blooming' && p.plantStage !== 'seeding') continue;
        if (isSwept) {
          drawScreenPoly(pts, 'rgba(246, 218, 146, 0.34)', 'rgba(255, 238, 184, 0.92)', 1.25);
        } else {
          drawPlotCornerBrackets(ctx, pts, 'rgba(255, 232, 178, 0.56)', null, 1.1);
        }
      } else if (V.tool === 'transplant') {
        if (!V.transplantSourceId) {
          if (!p.speciesId) continue;
          drawPlotCornerBrackets(
            ctx,
            pts,
            isSwept ? 'rgba(255, 238, 180, 0.92)' : 'rgba(244, 224, 162, 0.42)',
            isSwept ? 'rgba(244, 224, 162, 0.22)' : null,
          );
        } else {
          if (p.speciesId || p.soilState !== 'tilled' || p.built === 'path_cobble') continue;
          drawPlotCornerBrackets(
            ctx,
            pts,
            isSwept ? 'rgba(218, 248, 190, 0.92)' : 'rgba(176, 226, 134, 0.42)',
            isSwept ? 'rgba(156, 214, 122, 0.28)' : null,
          );
        }
      } else if (V.tool === 'box_select') {
        if (isSwept) {
          drawScreenPoly(pts, 'rgba(156, 214, 122, 0.22)', 'rgba(222, 248, 192, 0.72)', 1.1);
        }
      } else if (V.tool === 'build') {
        if (p.built || p.speciesId) continue;
        drawPlotCornerBrackets(
          ctx,
          pts,
          isSwept ? 'rgba(218, 248, 190, 0.86)' : 'rgba(244, 240, 214, 0.28)',
          isSwept ? 'rgba(156, 214, 122, 0.28)' : null,
        );
      } else if (V.tool === 'demolish') {
        if (!p.built) continue;
        drawScreenPoly(
          pts,
          isSwept ? 'rgba(232, 126, 118, 0.34)' : 'rgba(232, 130, 122, 0.16)',
          'rgba(248, 164, 156, 0.84)',
          1.1,
        );
      }
    }
  }

  // LAYER 3: Frustum-Culled Back-to-Front 7-Stage Botanical Sprites & Props
  for (const p of sortedPlotsCache) {
    if (p.u < visU0 || p.u > visU1 || p.v < visV0 || p.v > visV1) continue;

    const h1 = hash2(p.r, p.c, 1);
    const h2 = hash2(p.r, p.c, 2);
    const h3 = hash2(p.r, p.c, 3);
    const h4 = hash2(p.r, p.c, 4);
    const pts = plotScreenCorners(p);
    const span = plotSpanFromCorners(pts);
    const valleyGust = livingWorld.sampleWind(p.u, p.v, time);
    const flutter = Math.sin(time * 2.2 - p.u * 14.0 - p.v * 8.0 + h1 * 2.4);
    const sway = (valleyGust * 0.68 + flutter * 0.32) * 0.042;
    const restTilt = (h4 - 0.5) * 0.11;

    if (p.built === 'bed_stone' || p.built === 'bed_wood') {
      drawBotanicalSprite('pr_' + p.built, p.u, p.v + 0.002, span, 1.32, 0, p.builtRot % 2 === 1, true);
    }

    // Subtle wildflower grass tufts ONLY on natural grass meadows (`!preTilled`), sparse & organic
    if (!p.preTilled && p.soilState === 'wilderness' && p.built !== 'path_cobble' && isZoneUnlocked(S, p.zoneId)) {
      if (h1 > 0.76) {
        const wScale = 0.52 + h2 * 0.22;
        drawBotanicalSprite(
          'pl_weeds',
          p.u + (h2 - 0.5) * 0.007,
          p.v + (h3 - 0.5) * 0.004,
          span,
          wScale,
          sway * 0.65,
          h3 > 0.5,
          false,
          restTilt * 0.5,
        );
      }
    }

    if (p.speciesId && p.plantStage) {
      const sp = getSpecies(S, p.speciesId);
      const jitterU = (h1 - 0.5) * 0.006;
      const jitterV = (h2 - 0.5) * 0.004;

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
        drawBotanicalSprite('pl_seed', p.u + jitterU * 0.5, p.v + jitterV * 0.5, span, sc, 0, h3 > 0.5, false, 0, 0.72);
      } else if (p.plantStage === 'sprouting') {
        const sc = 0.52 * (0.90 + h4 * 0.18) * popScale;
        drawBotanicalSprite('pl_sprouting', p.u + jitterU * 0.7, p.v + jitterV * 0.7, span, sc, sway * 0.55, h3 > 0.5, false, restTilt * 0.25, 0.78);
      } else if (p.plantStage === 'seedling') {
        const sc = (0.62 + Math.min(1, (p.prog - 0.22) / 0.18) * 0.18) * (0.88 + h4 * 0.22) * popScale;
        drawBotanicalSprite('pl_seedling', p.u + jitterU, p.v + jitterV, span, sc, sway * 0.75, h3 > 0.5, false, restTilt * 0.4);
      } else if (p.plantStage === 'growing') {
        const sc = (0.82 + Math.min(1, (p.prog - 0.40) / 0.30) * 0.22) * (0.88 + h2 * 0.22) * popScale;
        drawBotanicalSprite('pl_growing', p.u + jitterU, p.v + jitterV, span, sc, sway, h3 > 0.5, false, restTilt * 0.6);
      } else if (p.plantStage === 'budding') {
        const swell = 1 + Math.sin(time * 2.2 + h1 * 5) * 0.018;
        const sc = (0.96 + Math.min(1, (p.prog - 0.70) / 0.30) * 0.18) * (0.88 + h2 * 0.22) * popScale * swell;
        drawBotanicalSprite('pl_budding', p.u + jitterU, p.v + jitterV, span, sc, sway, h3 > 0.5, false, restTilt * 0.7);
      } else if (p.plantStage === 'blooming') {
        const variantSeed = hash2(p.r, p.c, 9) + p.dayPlanted * 0.13;
        const key = speciesSpriteKey(sp, p.ph, variantSeed);
        const tallBonus = p.speciesId === 'sunflower' ? 1.40 : p.speciesId === 'lavender' ? 1.34 : 1.24;
        const sc = tallBonus * (0.84 + h2 * 0.30) * popScale;
        drawBotanicalSprite(key, p.u + jitterU, p.v + jitterV, span, sc, sway, h3 > 0.5, false, restTilt);
      } else if (p.plantStage === 'seeding') {
        const sc = 1.16 * (0.88 + h2 * 0.24) * popScale;
        drawBotanicalSprite('pl_seeding', p.u + jitterU, p.v + jitterV, span, sc, sway * 0.9, h3 > 0.5, false, restTilt * 0.8);
        const bp = uvToScreen(p.u + jitterU, p.v - 0.011);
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
      drawBotanicalSprite('pr_' + p.built, p.u, p.v + 0.002, span, pm, 0, p.builtRot % 2 === 1, true);
    }
  }

  // LAYER 4A: Daytime Ecosystem (Butterflies, Bees, Distant Valley Birds & Cherry Blossom Petals)
  updateAndDrawInsects(time, dt, mw);
  livingWorld.drawDayBirdsAndPetals(ctx, S, time, mw, W, H, uvToScreen);

  // LAYER 4B: Atmospheric Time-of-Day & Weather Color Grading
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
    ctx.fillStyle = 'rgba(14, 24, 46, 0.44)';
    ctx.fillRect(0, 0, W, H);
  } else if (S.tod === 'morning') {
    ctx.fillStyle = 'rgba(202, 228, 234, 0.07)';
    ctx.fillRect(0, 0, W, H);
  }
  if (S.weather === 'rain') {
    ctx.fillStyle = S.tod === 'evening' ? 'rgba(30, 44, 62, 0.12)' : 'rgba(62, 80, 92, 0.16)';
    ctx.fillRect(0, 0, W, H);
  }

  // LAYER 4C: Post-Tint Emissive Warm Window/Lantern Radiance, Volumetric Chimney Smoke & Fireflies
  livingWorld.drawPostTintNightAndSmoke(ctx, S, time, mw, mh, W, H, uvToScreen);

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
  } else if (S.tod !== 'evening') {
    // Warm sunlit dust motes ONLY during clear daytime (never at night or in rain!)
    for (const m of sunMotes) {
      const mx = m.x * W + Math.sin(time * 0.6 + m.p) * 14;
      const my = m.y * H + Math.cos(time * 0.5 + m.p) * 10;
      const a = 0.12 + 0.28 * (0.5 + 0.5 * Math.sin(time * 2.0 + m.p));
      ctx.fillStyle = `rgba(255, 242, 196, ${a})`;
      ctx.beginPath();
      ctx.arc(mx, my, m.s, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

// ===== Hit-Testing, Inertial Pan Physics & GestureFSM =====
function pickPlot(sx: number, sy: number): PlotCell | null {
  const { u, v } = screenToUv(sx, sy);
  for (const p of sortedPlotsCache) {
    if (pointInQuad(u, v, p.corners)) return p;
  }
  return null;
}

let lastPanEventAt = performance.now();
function panBy(dx: number, dy: number) {
  const now = performance.now();
  const dtSec = Math.max(0.008, Math.min(0.08, (now - lastPanEventAt) / 1000));
  lastPanEventAt = now;

  const { mw, mh } = getMapDims();
  const { minU, maxU, minV, maxV } = getCamBounds(cam.tzoom);

  // Soft elastic resistance when dragging near the outer edge of the panoramic estate
  const resistU = cam.tu < minU || cam.tu > maxU ? 0.35 : 1.0;
  const resistV = cam.tv < minV || cam.tv > maxV ? 0.35 : 1.0;
  const du = (-dx / mw) * resistU;
  const dv = (-dy / mh) * resistV;

  cam.tu += du;
  cam.tv += dv;
  cam.vu = cam.vu * 0.45 + (du / dtSec) * 0.55;
  cam.vv = cam.vv * 0.45 + (dv / dtSec) * 0.55;
  clampCam(true);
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
    if (V.reclaimMode === 'restore_grass') {
      res = restoreMeadowPlot(S, p.id);
    } else if (V.reclaimMode === 'clear_only') {
      res = clearWilderness(S, p.id);
    } else {
      // Default `reclaim`: seamless 1-step clear + cedar-bed tilling!
      res = tillPlot(S, p.id);
    }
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

function triggerLandmarkTapAtUv(u: number, v: number): boolean {
  const hit = livingWorld.handleLandmarkTap(u, v, S, performance.now() * 0.001);
  if (!hit.handled) return false;
  if (hit.kind === 'water') {
    spawnBurst(u, v, S.tod === 'evening' ? '#bfe2ff' : '#d8f4ff', 8, 'drop');
    audio.playWaterRipple();
  } else if (hit.kind === 'chimney') {
    audio.playHearthPuff();
  } else if (hit.kind === 'cottage') {
    audio.playLampGlow();
  } else if (hit.kind === 'cherry') {
    audio.playPetalRustle();
  }
  if (hit.message) toast(hit.message);
  return true;
}

const gesture = new GestureFSM({
  onPan: (dx, dy) => panBy(dx, dy),
  onPinchZoom: (dz) => {
    cam.vu = 0;
    cam.vv = 0;
    cam.tzoom += dz;
    clampCam(false);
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
      const { u, v } = screenToUv(x, y);
      triggerLandmarkTapAtUv(u, v);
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
      cam.vu = 0;
      cam.vv = 0;
      cam.tu = p.u;
      cam.tv = p.v;
      cam.tzoom = Math.max(cam.tzoom, 0.75);
      clampCam(false);
      openSheet(p.id);
      renderContextPill();
    }
  },
  onToolTap: (x, y) => {
    const p = pickPlot(x, y);
    if (p) {
      applyToolAt(p, true);
    } else {
      const { u, v } = screenToUv(x, y);
      if (triggerLandmarkTapAtUv(u, v)) return;
      if (V.tool === 'sow') {
        toast('请点击木框花床或已开垦的花畦播种');
      } else if (V.tool === 'clear_till') {
        toast('请点击向阳草坪区域进行开垦筑畦');
      }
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
      const verb =
        V.reclaimMode === 'restore_grass'
          ? '还原草坪'
          : V.reclaimMode === 'clear_only'
            ? '除草平整'
            : '连片开垦筑畦';
      toast(`${verb}完成：共整理 ${swipeActionCount} 块土地`);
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
  cam.dragging = true;
  cam.vu = 0;
  cam.vv = 0;
  lastPanEventAt = performance.now();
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
function handlePointerEnd(e: PointerEvent, isCancel: boolean) {
  const pt = canvasXY(e);
  if (isCancel) {
    cam.vu = 0;
    cam.vv = 0;
    gesture.onPointerCancel(e.pointerId);
  } else {
    // If finger lingered stationary >90ms before release, suppress flick velocity
    if (performance.now() - lastPanEventAt > 90) {
      cam.vu = 0;
      cam.vv = 0;
    }
    gesture.onPointerUp(e.pointerId, pt.x, pt.y, performance.now());
  }
  if (gesture.getPhase() === 'idle') {
    cam.dragging = false;
    clampCam(false);
  }
}
canvas.addEventListener('pointerup', (e) => handlePointerEnd(e, false));
canvas.addEventListener('pointercancel', (e) => handlePointerEnd(e, true));
canvas.addEventListener('pointerleave', () => {
  V.hoveredPlotId = null;
});
canvas.addEventListener('contextmenu', (e) => e.preventDefault());
canvas.addEventListener(
  'wheel',
  (e) => {
    e.preventDefault();
    cam.vu = 0;
    cam.vv = 0;
    cam.tzoom -= Math.sign(e.deltaY) * 0.075;
    clampCam(false);
  },
  { passive: false },
);

// ===== MINIMALIST FILIGREE UI =====
const IC = {
  sprout: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20v-8.5"/><path d="M12 11.5c0-4 3-6.5 6.5-6.5 0 3.7-2.6 6.5-6.5 6.5Z"/><path d="M12 13.5c0-3.3-2.5-5.5-5.5-5.5 0 3.2 2.2 5.5 5.5 5.5Z"/></svg>`,
  build: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M4 11.5 12 5l8 6.5"/><path d="M6.5 10.5V19h11v-8.5"/><path d="M10.5 19v-4.2h3V19"/></svg>`,
  breed: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="M8 3.5c0 4.5 8 4.5 8 9s-8 4.5-8 8"/><path d="M16 3.5c0 4.5-8 4.5-8 9s8 4.5 8 8"/><path d="M9.5 7.5h5M9.5 16.5h5"/></svg>`,
  florist: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="M9 12 12 20l3-8"/><circle cx="12" cy="7.5" r="2.2"/><circle cx="8.6" cy="9.5" r="1.8"/><circle cx="15.4" cy="9.5" r="1.8"/></svg>`,
  menu: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><path d="M5 7h14M5 12h14M5 17h14"/></svg>`,
  bag: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M6.5 9h11l1.2 10a2 2 0 0 1-2 2.2H7.3a2 2 0 0 1-2-2.2L6.5 9Z"/><path d="M9.2 9V7a2.8 2.8 0 0 1 5.6 0v2"/><path d="M10 13.5h4"/></svg>`,
  harvest: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="9.5" r="2.1"/><path d="M12 4.2a2.2 2.2 0 0 1 2 3.3 2.2 2.2 0 0 1 2.1 3.2 2.2 2.2 0 0 1-2.4 3 2.2 2.2 0 0 1-3.4 0 2.2 2.2 0 0 1-2.4-3 2.2 2.2 0 0 1 2.1-3.2 2.2 2.2 0 0 1 2-3.3Z"/><path d="M12 14v6M9.5 18.5c1-.8 4-.8 5 0"/></svg>`,
  sun: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="12" r="4.5" fill="#f5c644" stroke="#ffe58e"/><path d="M12 3v2.2M12 18.8V21M3 12h2.2M18.8 12H21M5.6 5.6l1.6 1.6M16.8 16.8l1.6 1.6M18.4 5.6l-1.6 1.6M7.2 16.8l-1.6 1.6" stroke="#f5cb5c" stroke-linecap="round"/></svg>`,
  moon: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M19.5 14.5A7.5 7.5 0 0 1 9.5 4.5a7.5 7.5 0 1 0 10 10Z" fill="rgba(246,222,152,0.32)" stroke="#f6e09e"/><path d="M17.5 5.5v2.4M16.3 6.7h2.4" stroke="#fff0b8" stroke-width="1.5"/></svg>`,
  rain: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><path d="M6.5 14.5h11a3.5 3.5 0 0 0 .4-7A5 5 0 0 0 8 6.5a3.5 3.5 0 0 0-1.5 8Z"/><path d="M9 17.5l-1 2.5M13 17.5l-1 2.5M17 17.5l-1 2.5" stroke="#8ed4f0"/></svg>`,
  water: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="M7 11h8v7a2 2 0 0 1-2 2H9a2 2 0 0 1-2-2v-7Z"/><path d="M15 13l5-3.5M7 11a4 4 0 0 1 8 0"/></svg>`,
  fert: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="M8.5 7h7l2 4.5v6.5a2 2 0 0 1-2 2h-7a2 2 0 0 1-2-2v-6.5l2-4.5Z"/><path d="M12 15v-3M10.5 13.5h3"/></svg>`,
  prune: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><circle cx="7" cy="17.5" r="2.2"/><circle cx="17" cy="17.5" r="2.2"/><path d="M8.6 15.8 16.5 5.5M15.4 15.8 7.5 5.5"/></svg>`,
  till: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="M15 4 20 9l-7.5 7.5-5-5L15 4Z"/><path d="M9.5 14.5 4.5 19.5"/></svg>`,
  bed: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M4 14.5 12 10l8 4.5-8 4.5-8-4.5Z"/><path d="M4 14.5v3L12 22l8-4.5v-3"/></svg>`,
  rake: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="M5 17h14M7 17v3M12 17v3M17 17v3M12 4v13"/></svg>`,
  grass: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M7 19c0-4-1.5-7-3.5-9M12 19c0-5 1-8.5 3-11M17 19c0-3.5 1.5-6 3.5-7.5M4 19h16"/></svg>`,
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
            <span class="w-ico">${S.weather === 'rain' ? IC.rain : S.tod === 'evening' ? IC.moon : IC.sun}</span>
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
        const nextTod = (b as HTMLElement).dataset.td as GameStateV5['tod'];
        S.tod = nextTod;
        S.dayClockSec =
          nextTod === 'morning'
            ? DAY_DURATION_SEC * 0.05
            : nextTod === 'noon'
              ? DAY_DURATION_SEC * 0.28
              : nextTod === 'golden'
                ? DAY_DURATION_SEC * 0.56
                : DAY_DURATION_SEC * 0.82;
        if (nextTod === 'evening') {
          audio.playLampGlow();
          toast('夜幕轻垂，花房与小筑灯火渐次亮起');
        } else {
          audio.playTap();
        }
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
          ${canTill ? `<button class="b-ok" data-ba="clear_till">连片开垦 (${canTill})</button>` : ''}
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
    if (V.tool === 'clear_till') {
      const hintMap: Record<ReclaimSubMode, string> = {
        reclaim: '点按或滑过草坪，自动连片筑起木框沃土花畦',
        clear_only: '除草平整并拉起木桩麻绳定位线，收集木石',
        restore_grass: '将空闲自建花畦还原为自然向阳草甸',
      };
      trayHtml += `
        <div class="reclaim-drawer">
          <div class="rc-head">
            <span>${hintMap[V.reclaimMode]}</span>
            <strong>木 ${S.res.wood} · 石 ${S.res.stone}</strong>
          </div>
          <div class="rc-seg">
            <button class="rc-btn ${V.reclaimMode === 'reclaim' ? 'active' : ''}" data-rc="reclaim">${IC.bed}<span>筑畦开垦</span></button>
            <button class="rc-btn ${V.reclaimMode === 'clear_only' ? 'active' : ''}" data-rc="clear_only">${IC.rake}<span>除草平整</span></button>
            <button class="rc-btn ${V.reclaimMode === 'restore_grass' ? 'active' : ''}" data-rc="restore_grass">${IC.grass}<span>还原草坪</span></button>
          </div>
        </div>
      `;
    } else if (V.tool === 'sow' || V.tool === 'box_select') {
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
  nav.querySelectorAll('[data-rc]').forEach(
    (b) =>
      ((b as HTMLElement).onclick = () => {
        V.reclaimMode = (b as HTMLElement).dataset.rc as ReclaimSubMode;
        audio.playTap();
        renderBottomUI();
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
  const scr = uvToScreen(p.u, p.v - 0.013);
  el.classList.remove('hidden');
  el.style.left = Math.max(114, Math.min(W - 114, scr.x)) + 'px';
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

  let dotColor = '#b9d888';
  let btns: [string, string, boolean][] = [];
  if (p.built === 'path_cobble') {
    dotColor = '#b8b0a0';
    btns = [
      ['demolish', '拆除小径', false],
      ['buildHere', '建造', false],
    ];
  } else if (p.soilState === 'wilderness') {
    dotColor = '#98c474';
    btns = [
      ['till', '筑畦开垦', true],
      ['clear', '除草平整', false],
      ['buildHere', '建造', false],
    ];
  } else if (p.soilState === 'cleared') {
    dotColor = '#dcc48e';
    btns = [
      ['till', '翻耕筑畦', true],
      ['restore', '还原草坪', false],
      ['buildHere', '建造', false],
    ];
  } else if (!p.speciesId) {
    dotColor = '#b88658';
    btns = [
      ['sowHere', '播种', true],
      ['water', '浇水', false],
      ['fert', '底肥', false],
      ...(!p.preTilled ? ([['restore', '还原草坪', false]] as [string, string, boolean][]) : ([['buildHere', '建造', false]] as [string, string, boolean][])),
    ];
  } else {
    dotColor = p.plantStage === 'blooming' ? '#f4a8be' : p.plantStage === 'seeding' ? '#f0cf78' : '#96d47a';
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
      : ` · ${sunLabel}`;

  el.innerHTML = `
    <div class="ctx-title"><span class="ctx-dot" style="background:${dotColor}"></span><span>${label}${soilHint}</span></div>
    <div class="ctx-btns">${btns.map(([a, lb, pr]) => `<button class="ctx-b ${pr ? 'pri' : ''}" data-ca="${a}">${lb}</button>`).join('')}</div>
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
              : act === 'restore'
                ? restoreMeadowPlot(S, p.id)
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
          cam.vu = 0;
          cam.vv = 0;
          cam.tu = p.u;
          cam.tv = p.v;
          cam.tzoom = 0.85;
          clampCam(false);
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
      '全景花屿地图与扩建',
      `
      <div style="font-size:12px;color:var(--sub);">全景庄园共 <strong style="color:var(--gold)">${total}</strong> 块可种可建土地（已开放 ${open} 格）。点击全景地图任意位置滑翔前往。</div>
      <div class="mm-box" id="mm-box">
        <img src="${worldStreamer.getLod0Url()}" alt="庄园全景地图" />
        <div class="mm-vp" style="left:${vpL}%;top:${vpT}%;width:${vpW}%;height:${vpH}%;"></div>
        ${ZONES.map((z) => {
          const pin = z.pin ?? z.center;
          return `<button class="mm-pin ${isZoneUnlocked(S, z.id) ? '' : 'lock'}" style="left:${pin[0] * 100}%;top:${pin[1] * 100}%;" data-tp="${z.id}">${z.short}${isZoneUnlocked(S, z.id) ? '' : '🔒'}</button>`;
        }).join('')}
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
      cam.vu = 0;
      cam.vv = 0;
      cam.tu = Math.max(0.06, Math.min(0.94, (e.clientX - rect.left) / rect.width));
      cam.tv = Math.max(0.08, Math.min(0.92, (e.clientY - rect.top) / rect.height));
      clampCam(false);
      closeModal();
    });
    m.querySelectorAll('[data-tp]').forEach(
      (b) =>
        ((b as HTMLElement).onclick = () => {
          const z = ZONES.find((x) => x.id === (b as HTMLElement).dataset.tp)!;
          cam.vu = 0;
          cam.vv = 0;
          cam.tu = z.center[0];
          cam.tv = z.center[1];
          cam.tzoom = Math.max(cam.tzoom, 0.34);
          clampCam(false);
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
      <div class="sr"><span>单指拖动 / 轻拂</span><span>全向惯性滑翔浏览全景庄园与山谷溪桥</span></div>
      <div class="sr"><span>双指捏合 / 滚轮</span><span>任意模式下无冲突平滑缩放</span></div>
      <div class="sr"><span>开垦筑畦</span><span>点按或连滑草坪，自动合并为木框沃土花畦</span></div>
      <div class="sr"><span>种植工具栏</span><span>支持连续刷选、移栽、还原草坪与框选批量管理</span></div>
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
      safeStorage.removeItem(SAVE_KEY);
      S = createNewHomesteadState(Date.now());
      rebuildPlotSortCache();
      flushSave();
      closeModal();
      toast('已开启全新庄园存档');
    };
  }
}

// ===== Main 60fps Loop + Inertial Momentum Camera Glide =====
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

  // Inertial momentum coasting after finger lift + smooth elastic spring-back at world bounds
  if (!cam.dragging && (Math.abs(cam.vu) > 0.002 || Math.abs(cam.vv) > 0.002)) {
    cam.tu += cam.vu * dt;
    cam.tv += cam.vv * dt;
    const decay = Math.exp(-5.4 * dt);
    cam.vu *= decay;
    cam.vv *= decay;
    const { minU, maxU, minV, maxV } = getCamBounds(cam.tzoom);
    if (cam.tu < minU || cam.tu > maxU) cam.vu *= 0.5;
    if (cam.tv < minV || cam.tv > maxV) cam.vv *= 0.5;
    clampCam(false);
  } else if (!cam.dragging) {
    clampCam(false);
  }

  cam.u += (cam.tu - cam.u) * Math.min(1, dt * 12);
  cam.v += (cam.tv - cam.v) * Math.min(1, dt * 12);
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
  getCam: () => ({ ...cam, bounds: getCamBounds(cam.tzoom), dims: getMapDims(cam.zoom) }),
  setCam: (u: number, v: number, z: number) => {
    cam.vu = 0;
    cam.vv = 0;
    cam.u = cam.tu = u;
    cam.v = cam.tv = v;
    cam.zoom = cam.tzoom = z;
    clampCam(false);
  },
  selectPlot: (id: string) => {
    V.selectedPlotId = id;
    renderContextPill();
  },
  setTool,
  setReclaimMode: (m: ReclaimSubMode) => {
    V.reclaimMode = m;
    renderBottomUI();
  },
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
  restoreMeadowPlot: (id: string) => {
    const r = restoreMeadowPlot(S, id);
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
  streamerStats: () => worldStreamer.stats(),
  livingStats: () => livingWorld.getStats(),
  snapLighting: () => {
    livingWorld.snapLightingToCurrentState(S);
  },
  setTodWeather: (tod: GameStateV5['tod'], weather: GameStateV5['weather']) => {
    S.tod = tod;
    S.weather = weather;
    S.dayClockSec =
      tod === 'morning'
        ? DAY_DURATION_SEC * 0.05
        : tod === 'noon'
          ? DAY_DURATION_SEC * 0.28
          : tod === 'golden'
            ? DAY_DURATION_SEC * 0.56
            : DAY_DURATION_SEC * 0.82;
    renderTopHUD();
    scheduleSave();
  },
  tapWorldUv: (u: number, v: number) => triggerLandmarkTapAtUv(u, v),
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
    return {
      samples: sorted.length,
      avgMs: +avg.toFixed(2),
      p95Ms: +p95.toFixed(2),
      activeParticles: actionParts.length,
      streamer: worldStreamer.stats(),
    };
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

clampCam(false);
renderTopHUD();
renderRightOrbs();
renderBottomUI();
if (offlineResult.elapsedSec >= 30) {
  toast(`欢迎回到庄园，已结算离线生长 ${Math.round(offlineResult.elapsedSec / 60)} 分钟`);
}
requestAnimationFrame(frame);
