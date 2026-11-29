// 《花屿手记 · Flora Atelier》 V2.0 Panoramic 2.5D Master Edition
// Features:
// - 4x Area Seamless Panoramic World (2400x2336) with LOD0 + 4x4 Progressive ImageBitmap Tile Streaming
// - Leaf-Preserving OKLab Corolla Recoloring & Offscreen ImageBitmap Cache (ZERO `ctx.filter`)
// - Sakurai #003/#047 Micro Hit-Stop, Crescent Shear Arcs, Root Squash & Stretch, Zero-GC Object Pools
// - Headless V6 Genetic Lot Lineage, Mendelian Breeding Matrix, 2.5D Floral Atelier Workbench & 48px Edge Auto-Pan

import {
  drawDualCodedBloomCrest,
  drawDualCodedSeedingBadge,
  drawDualCodedThirstyBadge,
} from './cine25d/accessibilityBadges';
import { GardenAudio } from './cine25d/audio';
import {
  drawContiguousClearedPlot,
  drawContiguousCobblePath,
  drawContiguousTilledBed,
  drawPlotCornerBrackets,
  type ScreenPt,
} from './cine25d/bedRenderer';
import { renderBouquetWorkbenchCanvas } from './cine25d/bouquetRenderer';
import { FeelController } from './cine25d/feelController';
import { LivingManorController } from './cine25d/livingWorld';
import { SpriteTintCache } from './cine25d/tintMask';
import { WorldChunkStreamer } from './cine25d/worldStreamer';
import { BALANCE } from './core/balance';
import {
  ASSET_KEYS,
  BUILD_CATALOG,
  COLOR_VARIANT_DEFS,
  coreUv,
  FLORAL_ROLE_LABELS,
  FLOWER_TRAIT_DEFS,
  formatFlowerLotLabel,
  hash2,
  makeHybridSpecies,
  MAP_ASPECT,
  PLANT_STAGE_LABELS,
  pointInQuad,
  speciesSpriteKey,
  SUN_BAND_LABELS,
  sunlightToBand,
  WRAP_STYLE_DEFS,
  zonePlotCount,
  ZONES,
} from './core/catalog';
import {
  breedHybrid,
  buyCatalystWithPetals,
  buySeedPack,
  buySupply,
  canClaimStarterRescue,
  claimQuest,
  claimStarterRescue,
  craftBouquet,
  evaluateBouquetHarmony,
  fulfillOrder,
  getFlowerUnitPrice,
  reconcileFlowerLots,
  sellAllHarvested,
  sellBouquet,
  sellHarvestedFlower,
  submitSeasonFlowerShow,
  unlockBlueprintWithPetals,
  unlockGardenerAssistant,
  unlockZone,
  upgradeToolTier,
} from './core/economy';
import { getBreedingClueCards, predictLabBreeding } from './core/genetics';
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
  applyCatalyst,
  applyOfflineProgress,
  buildOnPlot,
  claimManorMicroEvent,
  clearWilderness,
  computePlotEcology,
  computeScenicScore,
  DAY_DURATION_SEC,
  demolishOnPlot,
  describePlotStatus,
  executeBatchAction,
  fertilizePlot,
  getEffectiveSunlight,
  getSeasonShowCountdown,
  getSpecies,
  getWeatherForecast,
  harvestPlot,
  isPlotPlantableBuilding,
  isSpeciesInSeason,
  isZoneUnlocked,
  nextExpForLevel,
  pollinatePlot,
  prunePlot,
  restoreMeadowPlot,
  skipOnboarding,
  sowMutantSeed,
  sowPlot,
  spawnManorMicroEvent,
  tickSimulation,
  tillPlot,
  transplantPlot,
  waterPlot,
} from './core/simulation';
import type {
  ActiveTool,
  BatchActionKind,
  BouquetStemSpec,
  BuiltKind,
  FlowerColorVariant,
  FxEvent,
  GameStateV5,
  OfflineReport,
  PlotCell,
  ReclaimSubMode,
  SpeciesDef,
  WrapStyle,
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
const tintCache = new SpriteTintCache();
const feel = new FeelController();

function getTintedIcon(sp: SpeciesDef | null, colorVariant: FlowerColorVariant = 'natural', ph = 6.8): string {
  const key = speciesSpriteKey(sp, ph);
  const fallback = ASSETS[key] || ASSETS.pl_rose;
  return tintCache.getTintedIconUrl(key, IMGS[key], fallback, colorVariant);
}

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

// ===== Load Persistent V6 State + Bounded Offline Catch-Up =====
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
  mutantSeedKey: null as string | null,
  buildId: 'bed_stone' as BuiltKind,
  buildRot: 0,
  selectedPlotId: null as string | null,
  transplantSourceId: null as string | null,
  hoveredPlotId: null as string | null,
  batchIds: new Set<string>(),
  sheetPlotId: null as string | null,
  sheetTab: 'growth' as 'growth' | 'care' | 'log',
  modal: null as null | 'map' | 'shop' | 'petals' | 'morning' | 'breed' | 'florist' | 'journal' | 'warehouse' | 'settings',
  morningReport: null as OfflineReport | null,
  questExpanded: false,
  timePopover: false,
  morePopover: false,
  photoMode: false,
  photoFilter: null as null | 'morning' | 'golden' | 'evening',
  breedA: null as string | null,
  breedB: null as string | null,
  breedLotA: null as string | null,
  breedLotB: null as string | null,
  bqDraft: [] as string[],
  bqWrap: 'kraft_linen' as WrapStyle,
};

let dispCoins = S.res.coins;
let dispPetals = S.res.petals;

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
  shakeX: 0,
  shakeY: 0,
};

const canvas = document.getElementById('stage') as HTMLCanvasElement;
const boxMarqueeEl = document.getElementById('box-marquee') as HTMLDivElement;
const ctx = canvas.getContext('2d')!;
let W = 390;
let H = 844;
let dpr = 1;
let gestureViewportHook: ((w: number, h: number) => void) | null = null;

function getMapDims(zoomVal = cam.zoom) {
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
  gestureViewportHook?.(W, H);
  clampCam(false);
}
window.addEventListener('resize', resize);

function uvToScreen(u: number, v: number): ScreenPt {
  const { mw, mh } = getMapDims();
  return {
    x: W * 0.5 + (u - cam.u) * mw + cam.shakeX,
    y: H * 0.5 + (v - cam.v) * mh + cam.shakeY,
  };
}
function screenToUv(x: number, y: number) {
  const { mw, mh } = getMapDims();
  return { u: cam.u + (x - W * 0.5) / mw, v: cam.v + (y - H * 0.5) / mh };
}
resize();

// ===== Ambient Living Ecosystem & Pooled Action VFX (Zero-GC Swap-and-Pop) =====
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

const waterAnims = new Map<string, PlotAnim>();
const stageAnims = new Map<string, PlotAnim>();
let currentRenderTime = 0;

function spawnBurst(
  u: number,
  v: number,
  color: string,
  count = 10,
  kind: 'dot' | 'drop' | 'petal' | 'seed' = 'dot',
) {
  feel.spawnBurst(u, v, color, count, kind);
}

function showPraise(title: string, sub = '', confettiCount = 24) {
  const layer = document.getElementById('praise-layer');
  if (!layer) return;
  const el = document.createElement('div');
  el.className = 'praise-card';
  el.innerHTML = `<div class="praise-title">${title}</div>${sub ? `<div class="praise-sub">${sub}</div>` : ''}`;
  layer.innerHTML = '';
  layer.appendChild(el);
  if (confettiCount > 0) feel.spawnConfetti(W, confettiCount);
  setTimeout(() => {
    if (el.parentElement === layer) el.remove();
  }, 2450);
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
  const swipeIdx = opts?.swipeIndex ?? 0;
  let audioPlayed = false;

  const harvestEvCount = fx.filter((e) => e.kind === 'harvest_flower' || e.kind === 'harvest_seed').length;
  if (!silent && harvestEvCount > 1) {
    audio.playHarvestCascade(harvestEvCount);
    audioPlayed = true;
  }

  for (const ev of fx) {
    if (ev.kind === 'clear') {
      feel.triggerSpring(ev.plotId, -0.16, 0, 1.2, 0.06);
      spawnBurst(ev.u, ev.v, '#7d8e5c', 7, 'dot');
      spawnBurst(ev.u, ev.v, '#b8ab92', 5, 'dot');
      if (!silent && !audioPlayed) {
        audio.playClear();
        audioPlayed = true;
      }
    } else if (ev.kind === 'till') {
      feel.triggerActionFeel('till', ev.plotId, ev.u, ev.v, { swipeIndex: swipeIdx });
      spawnBurst(ev.u, ev.v, '#6b472b', 10, 'dot');
      spawnBurst(ev.u, ev.v, '#9e734d', 4, 'dot');
      if (!silent && !audioPlayed) {
        audio.playTill(swipeIdx);
        audioPlayed = true;
      }
    } else if (ev.kind === 'restore_grass') {
      spawnBurst(ev.u, ev.v, '#8ab464', 9, 'dot');
      if (!silent && !audioPlayed) {
        audio.playClear();
        audioPlayed = true;
      }
    } else if (ev.kind === 'sow') {
      feel.triggerActionFeel('sow', ev.plotId, ev.u, ev.v, { swipeIndex: swipeIdx });
      stageAnims.set(ev.plotId, { t: 0, dur: 0.60, u: ev.u, v: ev.v, kind: 'sprout' });
      spawnBurst(ev.u, ev.v, '#e8cf8e', 6, 'seed');
      spawnBurst(ev.u, ev.v, '#745032', 5, 'dot');
      if (!silent && !audioPlayed) {
        audio.playSow(swipeIdx);
        audioPlayed = true;
      }
    } else if (ev.kind === 'sprout') {
      feel.triggerSpring(ev.plotId, 0.18, 0, 0, 0);
      stageAnims.set(ev.plotId, { t: 0, dur: 0.72, u: ev.u, v: ev.v, kind: 'sprout' });
      spawnBurst(ev.u, ev.v, '#b3d485', 6, 'dot');
      if (!silent && !audioPlayed) {
        audio.playSprout();
        audioPlayed = true;
      }
    } else if (ev.kind === 'water') {
      feel.triggerActionFeel('water', ev.plotId, ev.u, ev.v, { swipeIndex: swipeIdx });
      waterAnims.set(ev.plotId, { t: 0, dur: 0.90, u: ev.u, v: ev.v });
      spawnBurst(ev.u, ev.v, '#98daf2', 12, 'drop');
      if (!silent && !audioPlayed) {
        audio.playWater(swipeIdx);
        audioPlayed = true;
      }
    } else if (ev.kind === 'fertilize') {
      feel.triggerSpring(ev.plotId, 0.15, 0, 0, 0);
      spawnBurst(ev.u, ev.v, '#e8d084', 10, 'dot');
      if (!silent && !audioPlayed) {
        audio.playFertilize();
        audioPlayed = true;
      }
    } else if (ev.kind === 'ph') {
      feel.triggerSpring(ev.plotId, -0.14, 0, 0, 0);
      spawnBurst(ev.u, ev.v, ev.dir === 'acid' ? '#8ec8f2' : '#f2a8c2', 12, 'dot');
      if (!silent && !audioPlayed) {
        audio.playFertilize();
        audioPlayed = true;
      }
    } else if (ev.kind === 'catalyst') {
      feel.triggerSpring(ev.plotId, 0.22, 0.06, 2.0, 0.09);
      spawnBurst(ev.u, ev.v, '#d2a8ff', 12, 'petal');
      spawnBurst(ev.u, ev.v, '#ffe694', 8, 'dot');
      if (!silent && !audioPlayed) {
        audio.playBloom();
        audioPlayed = true;
      }
    } else if (ev.kind === 'prune') {
      feel.triggerActionFeel('prune', ev.plotId, ev.u, ev.v, { swipeIndex: swipeIdx });
      spawnBurst(ev.u, ev.v, '#7d9b62', 6, 'petal');
      spawnBurst(ev.u, ev.v, '#f2c4cf', 5, 'petal');
      if (!silent && !audioPlayed) {
        audio.playPrune();
        audioPlayed = true;
      }
    } else if (ev.kind === 'pollinate') {
      feel.triggerSpring(ev.plotId, 0.16, -0.05, 0, 0);
      spawnBurst(ev.u, ev.v, '#f6de8a', 10, 'dot');
      if (!silent && !audioPlayed) {
        audio.playBloom();
        audioPlayed = true;
      }
    } else if (ev.kind === 'bloom') {
      feel.triggerSpring(ev.plotId, 0.24, 0, 0, 0);
      stageAnims.set(ev.plotId, { t: 0, dur: 0.95, u: ev.u, v: ev.v, kind: 'bloom' });
      spawnBurst(ev.u, ev.v, '#fae29e', 9, 'petal');
      if (!silent && !audioPlayed) {
        audio.playBloom();
        audioPlayed = true;
      }
    } else if (ev.kind === 'seeding') {
      feel.triggerSpring(ev.plotId, 0.18, 0, ev.mutated ? 2.5 : 0, ev.mutated ? 0.10 : 0);
      stageAnims.set(ev.plotId, { t: 0, dur: 0.85, u: ev.u, v: ev.v, kind: 'seeding' });
      spawnBurst(ev.u, ev.v, ev.mutated ? '#d8b4ff' : '#f5d47a', ev.mutated ? 14 : 8, 'seed');
      if (ev.mutated && !silent) {
        toast('✦ 花田诞生了孟德尔变异花苞！采收结种即可收录谱系');
      }
    } else if (ev.kind === 'harvest_flower') {
      const sp = getSpecies(S, ev.speciesId);
      const p = S.plots[ev.plotId];
      const imgKey = speciesSpriteKey(sp, ev.ph, p ? hash2(p.r, p.c, 9) : 0);
      const cVar = ev.colorVariant ?? 'natural';
      const cDef = COLOR_VARIANT_DEFS[cVar] ?? COLOR_VARIANT_DEFS.natural;
      const isRare = ev.stars === 3 || cVar !== 'natural' || Boolean(ev.trait);
      feel.triggerActionFeel('harvest', ev.plotId, ev.u, ev.v, {
        swipeIndex: swipeIdx,
        rare: isRare,
        tint: cVar !== 'natural' ? cDef.swatch : '#fff0a8',
      });
      const starMark = ev.stars === 3 ? ' ★★★' : ev.stars === 2 ? ' ★★' : '';
      const traitTxt = ev.traitLabel ? ` ${ev.traitLabel}` : '';
      feel.spawnHarvestFloat(
        ev.u,
        ev.v,
        imgKey,
        `+${ev.qty} ${sp?.name ?? '鲜花'}${starMark}${traitTxt}`,
        1.18,
        cVar,
      );
      spawnBurst(ev.u, ev.v, cVar !== 'natural' ? cDef.swatch : '#f4c6d2', isRare ? 14 : 10, 'petal');
      spawnBurst(ev.u, ev.v, '#f8df8e', isRare ? 10 : 5, 'dot');
      if (ev.stars === 3 && !silent) {
        showPraise(`★★★ 极品${sp?.name ?? '鲜花'}${traitTxt}！`, `基因批次 ×${ev.qty} 已入花篮，包扎高定花束享溢价`, 18);
      }
      if (!silent && !audioPlayed) {
        audio.playHarvest(swipeIdx, isRare ? 3 : ev.stars);
        audioPlayed = true;
      }
    } else if (ev.kind === 'harvest_seed') {
      const sp = getSpecies(S, ev.speciesId);
      const isMut = Boolean(ev.mutantLabel);
      feel.triggerActionFeel('harvest', ev.plotId, ev.u, ev.v, {
        swipeIndex: swipeIdx,
        rare: isMut,
        tint: isMut ? '#e5beff' : '#fff2b6',
      });
      feel.spawnHarvestFloat(
        ev.u,
        ev.v,
        'pl_seeding',
        ev.mutantLabel ? `⬡ ${ev.mutantLabel}种` : `+${ev.qty} ${sp?.name ?? ''}种`,
        1.25,
        'natural',
      );
      spawnBurst(ev.u, ev.v, isMut ? '#d6b0ff' : '#f0d07a', isMut ? 16 : 10, 'seed');
      if (ev.firstDiscovery && ev.mutantLabel && !silent) {
        showPraise(`✦ 新变异谱系破译 · ${ev.mutantLabel} ✦`, `获赠 +${BALANCE.genetics.firstDiscoveryPetals} 花瓣！已写入植物手记谱系卡`, 34);
        audio.playFanfare();
        audioPlayed = true;
      } else if (!silent && !audioPlayed) {
        audio.playHarvest(swipeIdx, isMut ? 3 : 1);
        audioPlayed = true;
      }
    } else if (ev.kind === 'honey') {
      feel.spawnHarvestFloat(ev.u, ev.v, 'pr_bed_stone', `🍯 百花蜜 +${ev.coins}金`, 1.2, 'natural');
      spawnBurst(ev.u, ev.v, '#f6cf66', 8, 'dot');
    } else if (ev.kind === 'micro_event') {
      feel.spawnHarvestFloat(
        ev.u,
        ev.v,
        'pl_cosmos',
        `✦ 奇遇 +${ev.coins}金 +${ev.petals}瓣`,
        1.32,
        'sunset_gold',
      );
      spawnBurst(ev.u, ev.v, '#ffe89a', 14, 'petal');
      spawnBurst(ev.u, ev.v, '#f6b8d0', 10, 'dot');
      if (!silent) {
        audio.playPraise();
        audioPlayed = true;
      }
    } else if (ev.kind === 'transplant') {
      feel.triggerSpring(ev.toPlotId, -0.24, 0.06, 0, 0);
      stageAnims.set(ev.toPlotId, { t: 0, dur: 0.65, u: ev.u, v: ev.v, kind: 'sprout' });
      spawnBurst(ev.u, ev.v, '#745032', 9, 'dot');
      spawnBurst(ev.u, ev.v, '#b3d485', 6, 'dot');
      if (!silent && !audioPlayed) {
        audio.playTransplant();
        audioPlayed = true;
      }
    } else if (ev.kind === 'build') {
      feel.triggerSpring(ev.plotId, -0.20, 0, 1.4, 0.07);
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
      const z = ZONES.find((x) => x.id === ev.zoneId);
      if (!silent) {
        showPraise(`庄园新境开放 · ${z?.short ?? ''}`, '更多沃土与独特微气候等你探索', 32);
        if (!audioPlayed) {
          audio.playFanfare();
          audioPlayed = true;
        }
      }
    } else if (ev.kind === 'level_up') {
      if (!silent) {
        showPraise(`✦ 庄园升至 Lv.${ev.level} ✦`, '获赠 +120 金币 · +12 花瓣', 34);
        audio.playFanfare();
      }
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
  colorVariant: FlowerColorVariant = 'natural',
  plotId?: string,
  secondarySwatchHex?: string,
) {
  const isLantern = imgKey === 'pr_lantern';
  const lanLit = isLantern ? livingWorld.getPlayerLanternIntensity(S, currentRenderTime) : 0;
  const baseImg = isLantern && IMGS.pr_lantern_day?.complete && IMGS.pr_lantern_day.naturalWidth > 0
    ? IMGS.pr_lantern_day
    : IMGS[imgKey];
  if (!baseImg || !baseImg.complete || baseImg.naturalWidth === 0) return;
  const base = uvToScreen(u, v);
  if (base.x < -140 || base.x > W + 140 || base.y < -140 || base.y > H + 140) return;

  const spriteSource = isProp
    ? baseImg
    : (tintCache.getTintedSprite(imgKey, baseImg, colorVariant, secondarySwatchHex) ?? baseImg);

  const aspect = baseImg.naturalWidth / baseImg.naturalHeight;
  const h = span * sizeMult;
  const w = h * aspect;

  const mod = plotId ? feel.getPlotTransform(plotId) : null;
  const shScaleX = mod ? mod.scaleX : 1;

  const sh = getShadowSprite();
  ctx.drawImage(
    sh,
    base.x - w * 0.52 * shScaleX,
    base.y - h * 0.24,
    w * 1.18 * shScaleX,
    h * 0.56,
  );

  ctx.save();
  ctx.translate(base.x + (mod ? mod.shakeX : 0), base.y + h * 0.11);
  const totalTilt = restTilt + (mod ? mod.tiltOffset : 0);
  if (totalTilt !== 0) ctx.rotate(totalTilt);
  if (sway !== 0) ctx.transform(1, 0, sway, 1, 0, 0);
  if (mod && (mod.scaleX !== 1 || mod.scaleY !== 1)) {
    ctx.scale(flipX ? -mod.scaleX : mod.scaleX, mod.scaleY);
  } else if (flipX) {
    ctx.scale(-1, 1);
  }

  const yAnchor = anchorRatio ?? (isProp ? 0.88 : 0.86);
  ctx.drawImage(spriteSource, -w * 0.5, -h * yAnchor, w, h);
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

/** Procedural 2.5D art for P1 3x3 automation facilities (bronze sprinkler, cedar beehive, oak composter) */
function drawAutoFacility(kind: 'sprinkler' | 'beehive' | 'composter', u: number, v: number, span: number, time: number) {
  const base = uvToScreen(u, v);
  if (base.x < -120 || base.x > W + 120 || base.y < -120 || base.y > H + 120) return;
  const sh = getShadowSprite();
  ctx.drawImage(sh, base.x - span * 0.52, base.y - span * 0.2, span * 1.04, span * 0.48);

  ctx.save();
  ctx.translate(base.x, base.y);
  const s = span * 0.46;

  if (kind === 'sprinkler') {
    // Bronze garden pedestal & rotating brass spray nozzle + animated mist droplets
    ctx.fillStyle = '#5c4d3a';
    ctx.beginPath();
    ctx.ellipse(0, s * 0.14, s * 0.46, s * 0.22, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#9c7d48';
    ctx.fillRect(-s * 0.12, -s * 0.82, s * 0.24, s * 0.96);
    ctx.fillStyle = '#dcb86c';
    ctx.beginPath();
    ctx.arc(0, -s * 0.84, s * 0.2, 0, Math.PI * 2);
    ctx.fill();
    // Animated twin water mist arcs
    const ang = time * 3.8;
    ctx.strokeStyle = 'rgba(154, 226, 252, 0.72)';
    ctx.lineWidth = 1.6;
    for (const dir of [-1, 1]) {
      const reach = s * (0.95 + 0.22 * Math.sin(ang + dir));
      ctx.beginPath();
      ctx.moveTo(0, -s * 0.84);
      ctx.quadraticCurveTo(dir * reach * 0.65, -s * 1.26, dir * reach, -s * 0.25);
      ctx.stroke();
    }
  } else if (kind === 'beehive') {
    // Warm cedar stacked honeybee hive + tiny orbiting honeybees
    ctx.fillStyle = '#7c562c';
    ctx.fillRect(-s * 0.46, -s * 0.76, s * 0.92, s * 0.88);
    ctx.fillStyle = '#c89b4a';
    ctx.fillRect(-s * 0.42, -s * 0.72, s * 0.84, s * 0.24);
    ctx.fillRect(-s * 0.42, -s * 0.42, s * 0.84, s * 0.24);
    ctx.fillStyle = '#4e351a';
    ctx.beginPath();
    ctx.arc(0, -s * 0.08, s * 0.14, Math.PI, 0);
    ctx.fill();
    // Pitched roof
    ctx.fillStyle = '#5e4324';
    ctx.beginPath();
    ctx.moveTo(-s * 0.58, -s * 0.72);
    ctx.lineTo(0, -s * 1.12);
    ctx.lineTo(s * 0.58, -s * 0.72);
    ctx.closePath();
    ctx.fill();
    // 2 tiny orbiting bees
    for (let bi = 0; bi < 2; bi++) {
      const a = time * 3.2 + bi * 3.14;
      const bx = Math.cos(a) * s * 0.85;
      const by = -s * 0.65 + Math.sin(a * 2) * s * 0.25;
      ctx.fillStyle = '#f6cc46';
      ctx.beginPath();
      ctx.ellipse(bx, by, 2.6, 1.8, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  } else {
    // Oak slatted composter bin + rich organic soil + subtle vitality leaf
    ctx.fillStyle = '#624428';
    ctx.fillRect(-s * 0.52, -s * 0.68, s * 1.04, s * 0.80);
    ctx.strokeStyle = '#9a7448';
    ctx.lineWidth = 1.4;
    for (let row = 0; row < 3; row++) {
      const ry = -s * 0.58 + row * s * 0.24;
      ctx.beginPath();
      ctx.moveTo(-s * 0.48, ry);
      ctx.lineTo(s * 0.48, ry);
      ctx.stroke();
    }
    ctx.fillStyle = '#3d2816';
    ctx.beginPath();
    ctx.ellipse(0, -s * 0.66, s * 0.48, s * 0.18, 0, 0, Math.PI * 2);
    ctx.fill();
    const glow = 0.5 + 0.5 * Math.sin(time * 2.4);
    ctx.fillStyle = `rgba(164, 224, 122, ${(0.55 + 0.35 * glow).toFixed(2)})`;
    ctx.beginPath();
    ctx.arc(0, -s * 0.84 - glow * 2, 3.2, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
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
        const hoverPlot = V.hoveredPlotId ? S.plots[V.hoveredPlotId] : null;
        const buildDef = BUILD_CATALOG.find((b) => b.id === V.buildId);
        const inRadius =
          hoverPlot &&
          buildDef?.radius &&
          p.zoneId === hoverPlot.zoneId &&
          Math.abs(p.r - hoverPlot.r) <= buildDef.radius &&
          Math.abs(p.c - hoverPlot.c) <= buildDef.radius &&
          p.id !== hoverPlot.id;
        if (inRadius) {
          const fillCol =
            V.buildId === 'sprinkler'
              ? 'rgba(136, 212, 246, 0.24)'
              : V.buildId === 'beehive'
                ? 'rgba(248, 216, 120, 0.24)'
                : V.buildId === 'composter'
                  ? 'rgba(164, 218, 126, 0.24)'
                  : 'rgba(255, 224, 148, 0.24)';
          const strokeCol =
            V.buildId === 'sprinkler'
              ? 'rgba(168, 232, 255, 0.72)'
              : 'rgba(255, 234, 168, 0.72)';
          drawScreenPoly(pts, fillCol, strokeCol, 1.05);
        }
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
        drawBotanicalSprite('pl_seed', p.u + jitterU * 0.5, p.v + jitterV * 0.5, span, sc, 0, h3 > 0.5, false, 0, 0.72, 'natural', p.id);
      } else if (p.plantStage === 'sprouting') {
        const sc = 0.52 * (0.90 + h4 * 0.18) * popScale;
        drawBotanicalSprite('pl_sprouting', p.u + jitterU * 0.7, p.v + jitterV * 0.7, span, sc, sway * 0.55, h3 > 0.5, false, restTilt * 0.25, 0.78, 'natural', p.id);
      } else if (p.plantStage === 'seedling') {
        const sc = (0.62 + Math.min(1, (p.prog - 0.22) / 0.18) * 0.18) * (0.88 + h4 * 0.22) * popScale;
        drawBotanicalSprite('pl_seedling', p.u + jitterU, p.v + jitterV, span, sc, sway * 0.75, h3 > 0.5, false, restTilt * 0.4, undefined, 'natural', p.id);
      } else if (p.plantStage === 'growing') {
        const sc = (0.82 + Math.min(1, (p.prog - 0.40) / 0.30) * 0.22) * (0.88 + h2 * 0.22) * popScale;
        drawBotanicalSprite('pl_growing', p.u + jitterU, p.v + jitterV, span, sc, sway, h3 > 0.5, false, restTilt * 0.6, undefined, 'natural', p.id);
      } else if (p.plantStage === 'budding') {
        const swell = 1 + Math.sin(time * 2.2 + h1 * 5) * 0.018;
        const sc = (0.96 + Math.min(1, (p.prog - 0.70) / 0.30) * 0.18) * (0.88 + h2 * 0.22) * popScale * swell;
        drawBotanicalSprite('pl_budding', p.u + jitterU, p.v + jitterV, span, sc, sway, h3 > 0.5, false, restTilt * 0.7, undefined, 'natural', p.id);
        // Playable Cold Open Stage 1: warm breathing invitation ring around starter thirsty bud!
        if (!V.photoMode && S.onboarding && !S.onboarding.completed && S.onboarding.stage === 'water_bud' && p.id === 'bed_center_3_2') {
          const bp = uvToScreen(p.u, p.v);
          const pulse = 0.5 + 0.5 * Math.sin(time * 3.8);
          ctx.save();
          ctx.strokeStyle = `rgba(154, 228, 255, ${(0.55 + 0.38 * pulse).toFixed(2)})`;
          ctx.lineWidth = 2.0;
          ctx.beginPath();
          ctx.ellipse(bp.x, bp.y, span * (0.44 + pulse * 0.08), span * (0.28 + pulse * 0.05), 0, 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
        }
      } else if (p.plantStage === 'blooming') {
        const variantSeed = hash2(p.r, p.c, 9) + p.dayPlanted * 0.13;
        const key = speciesSpriteKey(sp, p.ph, variantSeed);
        const tallBonus = p.speciesId === 'sunflower' ? 1.40 : p.speciesId === 'lavender' ? 1.34 : 1.24;
        const sc = tallBonus * (0.84 + h2 * 0.30) * popScale;
        const cVar = p.colorVariant || 'natural';
        const colorDef = COLOR_VARIANT_DEFS[cVar] ?? COLOR_VARIANT_DEFS.natural;
        const hybAccent = sp?.isHybrid
          ? sp.palette === 'cool'
            ? '#92d2ff'
            : sp.palette === 'warm'
              ? '#ffd06b'
              : '#f4b0d2'
          : undefined;
        drawBotanicalSprite(
          key,
          p.u + jitterU,
          p.v + jitterV,
          span,
          sc,
          sway,
          h3 > 0.5,
          false,
          restTilt,
          undefined,
          cVar,
          p.id,
          hybAccent,
        );

        // Twin-bloom rare trait companion blossom offset
        if (p.trait === 'twin_bloom') {
          drawBotanicalSprite(
            key,
            p.u + jitterU + 0.0045,
            p.v + jitterV + 0.001,
            span,
            sc * 0.72,
            sway * 1.15,
            !(h3 > 0.5),
            false,
            restTilt + 0.18,
            undefined,
            cVar,
            p.id,
            hybAccent,
          );
        }

        // Bioluminescent nocturnal_glow trait aura (gorgeous even in photo mode!)
        if (p.trait === 'nocturnal_glow') {
          const bp = uvToScreen(p.u + jitterU, p.v + jitterV);
          const nightBoost = S.tod === 'evening' || V.photoFilter === 'evening' ? 0.58 : 0.28;
          const pulse = 0.78 + 0.22 * Math.sin(time * 2.4 + h1 * 6);
          ctx.save();
          const ng = ctx.createRadialGradient(bp.x, bp.y - span * 0.35, 2, bp.x, bp.y - span * 0.35, span * 0.72);
          ng.addColorStop(0, `rgba(176, 228, 255, ${(nightBoost * pulse).toFixed(3)})`);
          ng.addColorStop(1, 'rgba(176, 228, 255, 0)');
          ctx.fillStyle = ng;
          ctx.beginPath();
          ctx.arc(bp.x, bp.y - span * 0.35, span * 0.72, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }

        // Colorblind-safe Dual-Coded Geometric Bloom Crest (1★ Rosette / 2★ Twin Lozenges / 3★ Royal Crown)
        if (!V.photoMode) {
          const bp = uvToScreen(p.u + jitterU, p.v + jitterV);
          const bob = Math.sin(time * 2.6 + h1 * 6.28) * 2.2;
          const topY = bp.y - span * sc * 0.74 + bob;
          const pulse = 0.5 + 0.5 * Math.sin(time * 3.2 + h1 * 5);
          drawDualCodedBloomCrest(
            ctx,
            bp.x,
            topY,
            p.stars,
            cVar !== 'natural' || Boolean(p.trait),
            colorDef.glow,
            span / 46,
            pulse,
          );
        }
      } else if (p.plantStage === 'seeding') {
        const sc = 1.16 * (0.88 + h2 * 0.24) * popScale;
        drawBotanicalSprite('pl_seeding', p.u + jitterU, p.v + jitterV, span, sc, sway * 0.9, h3 > 0.5, false, restTilt * 0.8, undefined, 'natural', p.id);
        const bp = uvToScreen(p.u + jitterU, p.v - 0.011);
        const pulse = 0.5 + 0.5 * Math.sin(time * 3.0 + h1 * 6);
        const hasMut = Boolean(p.pendingMutation);
        ctx.save();
        const gg = ctx.createRadialGradient(bp.x, bp.y, 1, bp.x, bp.y, span * (hasMut ? 0.62 : 0.45));
        gg.addColorStop(
          0,
          hasMut
            ? `rgba(218, 174, 255, ${(0.48 * pulse).toFixed(3)})`
            : `rgba(255, 232, 152, ${(0.28 * pulse).toFixed(3)})`,
        );
        gg.addColorStop(1, 'rgba(255, 232, 152, 0)');
        ctx.fillStyle = gg;
        ctx.beginPath();
        ctx.arc(bp.x, bp.y, span * (hasMut ? 0.62 : 0.45), 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
        if (!V.photoMode) {
          drawDualCodedSeedingBadge(
            ctx,
            bp.x,
            bp.y - span * 0.42 - pulse * 2.5,
            hasMut,
            span / 46,
            pulse,
          );
        }
      }

      // Colorblind-safe Dual-Coded Thirsty Teardrop + Meniscus Wave + Chevron when moisture < 30%
      if (!V.photoMode && p.moisture < 30 && p.plantStage !== 'seeding') {
        const dp = uvToScreen(p.u + jitterU, p.v + jitterV);
        const pulse = 0.5 + 0.5 * Math.sin(time * 3.8 + h1 * 4);
        const dy = dp.y - span * 0.64 - Math.sin(time * 3.2 + h2 * 4) * 2;
        drawDualCodedThirstyBadge(ctx, dp.x, dy, span / 46, pulse);
      }
    }

    if (p.built === 'fence_wood' || p.built === 'trellis_arch' || p.built === 'lantern') {
      const pm = p.built === 'lantern' ? 1.85 : p.built === 'trellis_arch' ? 1.66 : 1.15;
      drawBotanicalSprite('pr_' + p.built, p.u, p.v + 0.002, span, pm, 0, p.builtRot % 2 === 1, true, 0, undefined, 'natural', p.id);
    } else if (p.built === 'sprinkler' || p.built === 'beehive' || p.built === 'composter') {
      drawAutoFacility(p.built, p.u, p.v + 0.002, span, time);
    }
  }

  // LAYER 4A: Daytime Ecosystem (Butterflies, Bees, Distant Valley Birds & Cherry Blossom Petals)
  updateAndDrawInsects(time, dt, mw);
  livingWorld.drawDayBirdsAndPetals(ctx, S, time, mw, W, H, uvToScreen);

  // Cozy Non-Destructive Manor Micro-Event World Beacon
  if (!V.photoMode && S.activeEvent) {
    const evPos = uvToScreen(S.activeEvent.u, S.activeEvent.v);
    if (evPos.x > -60 && evPos.x < W + 60 && evPos.y > -60 && evPos.y < H + 60) {
      const bob = Math.sin(time * 3.4) * 5;
      const pulse = 0.55 + 0.45 * Math.sin(time * 4.2);
      ctx.save();
      const hg = ctx.createRadialGradient(evPos.x, evPos.y - 16 + bob, 2, evPos.x, evPos.y - 16 + bob, 32);
      hg.addColorStop(0, `rgba(255, 236, 158, ${(0.72 * pulse).toFixed(2)})`);
      hg.addColorStop(1, 'rgba(255, 224, 130, 0)');
      ctx.fillStyle = hg;
      ctx.beginPath();
      ctx.arc(evPos.x, evPos.y - 16 + bob, 32, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = 'rgba(28, 22, 14, 0.85)';
      ctx.strokeStyle = '#ffe596';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(evPos.x, evPos.y - 16 + bob, 14, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.font = '700 13px -apple-system, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#fff8dc';
      const icon =
        S.activeEvent.kind === 'morning_dew_visitor'
          ? '🦋'
          : S.activeEvent.kind === 'petal_breeze'
            ? '🌸'
            : '💐';
      ctx.fillText(icon, evPos.x, evPos.y - 15.5 + bob);
      ctx.restore();
    }
  }

  // LAYER 4B: Atmospheric Time-of-Day & Weather Color Grading
  const activeTod = V.photoMode && V.photoFilter ? V.photoFilter : S.tod;
  if (activeTod === 'golden' && S.weather === 'sunny') {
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
  } else if (activeTod === 'evening') {
    ctx.fillStyle = 'rgba(14, 24, 46, 0.44)';
    ctx.fillRect(0, 0, W, H);
  } else if (activeTod === 'morning') {
    ctx.fillStyle = 'rgba(202, 228, 234, 0.07)';
    ctx.fillRect(0, 0, W, H);
  }
  if (S.weather === 'rain') {
    ctx.fillStyle = S.tod === 'evening' ? 'rgba(30, 44, 62, 0.12)' : 'rgba(62, 80, 92, 0.16)';
    ctx.fillRect(0, 0, W, H);
  }

  // LAYER 4C: Post-Tint Emissive Warm Window/Lantern Radiance, Volumetric Chimney Smoke & Fireflies
  livingWorld.drawPostTintNightAndSmoke(ctx, S, time, mw, mh, W, H, uvToScreen);

  // Sakurai #177 Crescent Shear Slash Arcs (animates crisply right through Micro Hit-Stop!)
  feel.drawShearArcs(ctx, uvToScreen);

  // Pooled Harvested Flower/Seed Flight Animation (zero splice)
  for (let i = 0; i < feel.floatCount; i++) {
    const hf = feel.floats[i];
    const k = hf.t / hf.dur;
    const ease = 1 - Math.pow(1 - k, 3);
    const start = uvToScreen(hf.u, hf.v);
    const endX = W - 40;
    const endY = H - 185;
    const cx = start.x + (endX - start.x) * Math.max(0, (k - 0.22) / 0.78);
    const arcY = start.y - Math.sin(Math.min(1, k * 1.15) * Math.PI) * 58 + (endY - start.y) * Math.max(0, (k - 0.28) / 0.72);
    const baseImg = IMGS[hf.imgKey];
    const imSource = tintCache.getTintedSprite(
      hf.imgKey,
      baseImg,
      (hf.colorVariant as FlowerColorVariant) || 'natural',
    ) ?? baseImg;
    ctx.save();
    ctx.globalAlpha = k < 0.8 ? 1 : (1 - k) / 0.2;
    const sz = 42 * (1 - k * 0.35);
    if (imSource && baseImg?.complete) ctx.drawImage(imSource, cx - sz * 0.5, arcY - sz * 0.5, sz, sz);
    ctx.font = '600 12px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(20, 22, 16, 0.72)';
    ctx.fillText(hf.label, start.x + 1, start.y - 26 - ease * 36 + 1);
    ctx.fillStyle = '#fae5a6';
    ctx.fillText(hf.label, start.x, start.y - 26 - ease * 36);
    ctx.restore();
  }

  // Pooled Action Particles (zero splice)
  for (let i = 0; i < feel.particleCount; i++) {
    const pt = feel.particles[i];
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

  // Pooled Celebratory Praise Confetti Petals (zero splice, Sakurai #095)
  for (let i = 0; i < feel.confettiCount; i++) {
    const c = feel.confetti[i];
    ctx.save();
    ctx.globalAlpha = Math.max(0, 1 - c.life / c.max);
    ctx.translate(c.x, c.y);
    ctx.rotate(c.rot);
    ctx.fillStyle = c.color;
    ctx.beginPath();
    ctx.ellipse(0, 0, c.size, c.size * 0.52, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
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

function tryClaimWorldMicroEventAt(x: number, y: number): boolean {
  if (!S.activeEvent) return false;
  const evPos = uvToScreen(S.activeEvent.u, S.activeEvent.v);
  if (Math.hypot(x - evPos.x, y - (evPos.y - 14)) > 46) return false;
  const res = claimManorMicroEvent(S);
  if (res.ok) {
    playFxEvents(res.fx);
    showPraise('✦ 庄园奇遇收获 ✦', res.message, 22);
    scheduleSave();
    renderTopHUD();
    renderRightOrbs();
    renderBottomUI();
    return true;
  }
  return false;
}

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

  const prevStage = S.onboarding?.stage;
  let res;
  if (V.tool === 'sow') {
    if (V.mutantSeedKey) {
      res = sowMutantSeed(S, p.id, V.mutantSeedKey);
      if (!S.mutantSeeds.some((m) => m.key === V.mutantSeedKey && m.count > 0)) {
        V.mutantSeedKey = null;
      }
    } else {
      res = sowPlot(S, p.id, V.seedId);
    }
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
    if (prevStage !== S.onboarding?.stage) {
      if (S.onboarding?.stage === 'swipe_harvest') {
        setTool('harvest');
        toast('✦ 晨露润泽绽放！单指滑过花床体验一划连收');
      } else if (S.onboarding?.stage === 'till_and_sow') {
        setTool('clear_till');
        toast('✦ 丰收落袋！滑过草甸筑畦开垦并播下新花种');
      } else if (prevStage && S.onboarding?.completed) {
        showPraise('✦ 花屿序章圆满开启 ✦', '全功能工坊已解锁，自由培育孟德尔奇花与高定花束吧！', 28);
      }
    } else if (isTap || V.tool === 'harvest' || V.tool === 'build') {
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
  onEdgeAutoPan: (panWorldX, panWorldY) => {
    panBy(-panWorldX, -panWorldY);
  },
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
    if (tryClaimWorldMicroEventAt(x, y)) return;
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
    } else if (
      S.onboarding &&
      !S.onboarding.completed &&
      S.onboarding.stage === 'water_bud' &&
      p.moisture < 45 &&
      p.speciesId
    ) {
      // Sakurai #171 Playable Cold Open: 1-tap instant watering on thirsty bud -> instant bloom!
      const wRes = waterPlot(S, p.id);
      if (wRes.ok) {
        // Trigger immediate bloom joy for the 0.94-prog starter bud!
        const bFx = tickSimulation(S, 14);
        playFxEvents([...wRes.fx, ...bFx]);
        setTool('harvest');
        toast('✦ 晨露润泽花苞盛放！单指滑过花海一划连收吧');
        scheduleSave();
        renderTopHUD();
        renderRightOrbs();
        renderBottomUI();
      }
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
    if (tryClaimWorldMicroEventAt(x, y)) return;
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
    } else if (V.tool === 'harvest' && swipeActionCount >= 3) {
      showPraise(`✦ 一划丰收 ×${swipeActionCount} ✦`, '鲜花已入右侧「花篮」，可一键售出或包扎花束', 20);
      audio.playPraise();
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
gestureViewportHook = (w, h) => gesture.setViewport(w, h);
gesture.setViewport(W, H);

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
  const readyCount = pendingQ.filter((q) => (S.stats[q.m] || 0) >= q.t).length;
  const temp = S.season === 'summer' ? 28 : S.season === 'winter' ? 6 : S.season === 'autumn' ? 18 : 22;
  const scenic = computeScenicScore(S);
  const forecast = getWeatherForecast(S, 3);
  const showInfo = getSeasonShowCountdown(S);
  const inColdOpen = Boolean(S.onboarding && !S.onboarding.completed);

  const visibleQuests = V.questExpanded ? pendingQ.slice(0, 4) : pendingQ.slice(0, 1);

  const coldOpenMsg =
    S.onboarding?.stage === 'water_bud'
      ? '💧 轻点花田中央微渴的花苞，晨露润泽即刻绽放'
      : S.onboarding?.stage === 'swipe_harvest'
        ? '✂️ 单指滑过盛开花床，体验丝滑一划连收'
        : '🌱 滑过草甸筑畦开垦，切换「播种」种下新花籽';

  const ev = S.activeEvent;
  const evIcon =
    ev?.kind === 'morning_dew_visitor' ? '🦋' : ev?.kind === 'petal_breeze' ? '🌸' : '💐';

  document.getElementById('hud-top')!.innerHTML = `
    <div class="top-row">
      <div class="top-left">
        <div class="profile-pill glass" id="b-prof">
          <img class="av" src="${ASSETS.avatar}" alt="庄园主" />
          <div class="prof-meta">
            <div class="prof-title">花屿手记</div>
            <div class="prof-sub">景致 ${scenic}</div>
            <div class="prof-lvl-row">
              <span>Lv.${r.level}</span>
              <span class="exp-bar"><span class="exp-fill" style="width:${expPct}%"></span></span>
            </div>
          </div>
        </div>
        ${!inColdOpen
          ? `<div class="quest-pill glass ${V.questExpanded ? 'open' : ''} ${readyCount > 0 ? 'has-ready' : ''}">
          <button class="q-toggle" id="b-qtog">
            <span class="q-ico">${IC.sprout}</span>
            <span>${readyCount > 0 ? `可领奖 (${readyCount})` : '庄园指引'}</span>
            <span class="q-arr">${V.questExpanded ? '⌄' : '›'}</span>
          </button>
          ${visibleQuests.length
            ? visibleQuests
                .map((q) => {
                  const prog = Math.min(q.t, S.stats[q.m] || 0);
                  const pct = Math.min(100, Math.round((prog / Math.max(1, q.t)) * 100));
                  const ready = prog >= q.t;
                  return `<button class="q-item ${ready ? 'ready' : ''}" data-q="${q.id}" style="flex-direction:column;align-items:stretch;gap:2px;">
                    <div style="display:flex;align-items:center;gap:5px;width:100%;">
                      <span class="q-chk">${ready ? '✓' : ''}</span>
                      <span class="q-name">${q.title}</span>
                      <span class="q-val">${ready ? '领奖' : `${prog}/${q.t}`}</span>
                    </div>
                    <div class="q-progress"><span class="q-progress-fill" style="width:${pct}%"></span></div>
                    <div class="q-reward-hint">奖励 +${q.coins}金 +${q.petals}瓣</div>
                  </button>`;
                })
                .join('')
            : `<div class="q-done">全部指引已达成，自由经营花屿！</div>`}
        </div>`
          : ''}
      </div>

      <div class="top-right">
        <div class="cur-row">
          <button class="cur-pill glass" id="b-coins"><span class="coin-dot"></span><span id="coin-val">${Math.round(dispCoins).toLocaleString()}</span><span class="plus">+</span></button>
          <button class="cur-pill glass" id="b-petals"><span class="petal-dot"></span><span id="petal-val">${Math.round(dispPetals)}</span><span class="plus">+</span></button>
        </div>
        <div style="position:relative;display:flex;justify-content:flex-end;">
          <button class="time-pill glass" id="b-time">
            <span class="w-ico">${S.weather === 'rain' ? IC.rain : S.tod === 'evening' ? IC.moon : IC.sun}</span>
            <span class="t-meta"><span>${SEASON_TXT[S.season]} · 第${S.day}日</span><span class="t-temp">${temp}°C · ${forecast[0]?.label ?? (S.weather === 'rain' ? '细雨' : TOD_TXT[S.tod])}</span></span>
          </button>
          ${V.timePopover
            ? `
            <div class="time-pop glass">
              <div style="font-size:11.5px;font-weight:600;color:var(--gold);">花屿气象预报</div>
              <div class="forecast-list">
                ${forecast
                  .map(
                    (f, idx) => `<div class="fc-row ${idx === 0 ? 'today' : ''}">
                    <div>
                      <div class="fc-day">${idx === 0 ? '今日' : idx === 1 ? '明日' : '后日'} · <span class="fc-lbl">${f.label}</span></div>
                      <div class="fc-hint">${f.hint}</div>
                    </div>
                    <span class="w-ico" style="width:18px;height:18px;">${f.weather === 'rain' ? IC.rain : IC.sun}</span>
                  </div>`,
                  )
                  .join('')}
              </div>
              <div class="show-banner">
                <span>${SEASON_TXT[showInfo.season]}季花展</span>
                <strong>${showInfo.isShowWindow ? '筹备窗口中！' : `还剩 ${showInfo.daysRemaining} 日`}</strong>
              </div>
            </div>
          `
            : ''}
        </div>
      </div>
    </div>
    ${inColdOpen
      ? `<div class="cold-open-bar glass">
          <span class="co-step">${coldOpenMsg}</span>
          <button class="co-skip" id="b-skip-co">跳过引导</button>
        </div>`
      : ''}
    ${ev
      ? `<button class="micro-event-pill glass" id="b-claim-mev">
          <span>${evIcon} <strong>${ev.title}</strong> · ${ev.subtitle}</span>
          <span class="mev-cta">互动领奖 (${Math.max(1, Math.ceil(ev.remainingSec))}s)</span>
        </button>`
      : ''}
  `;

  document.getElementById('b-prof')!.onclick = () => openModal('warehouse');
  const qtog = document.getElementById('b-qtog');
  if (qtog) {
    qtog.onclick = () => {
      V.questExpanded = !V.questExpanded;
      renderTopHUD();
    };
  }
  const skipBtn = document.getElementById('b-skip-co');
  if (skipBtn) {
    skipBtn.onclick = () => {
      skipOnboarding(S);
      setTool(null);
      audio.playTap();
      toast('已跳过新手序章，全功能工坊已开放');
      scheduleSave();
      renderTopHUD();
      renderRightOrbs();
      renderBottomUI();
    };
  }
  const mevBtn = document.getElementById('b-claim-mev');
  if (mevBtn) {
    mevBtn.onclick = () => {
      const res = claimManorMicroEvent(S);
      if (res.ok) {
        playFxEvents(res.fx);
        showPraise('✦ 庄园奇遇收获 ✦', res.message, 22);
        scheduleSave();
        renderTopHUD();
        renderRightOrbs();
        renderBottomUI();
      }
    };
  }
  document.getElementById('b-coins')!.onclick = () => openModal('shop');
  document.getElementById('b-petals')!.onclick = () => openModal('petals');
  document.getElementById('b-time')!.onclick = () => {
    V.timePopover = !V.timePopover;
    renderTopHUD();
  };
  document.querySelectorAll('[data-q]').forEach(
    (b) =>
      ((b as HTMLElement).onclick = () => {
        const res = claimQuest(S, (b as HTMLElement).dataset.q!);
        if (!res.ok) {
          toast('继续完成目标进度即可领取奖励');
          return;
        }
        playFxEvents(res.fx);
        audio.playPraise();
        showPraise('✦ 指引目标达成 ✦', res.message, 22);
        scheduleSave();
        renderTopHUD();
        renderBottomUI();
      }),
  );
}

function renderRightOrbs() {
  const ripeCount = sortedPlotsCache.filter(
    (p) => isZoneUnlocked(S, p.zoneId) && (p.plantStage === 'blooming' || p.plantStage === 'seeding'),
  ).length;
  const basketCount =
    Object.values(S.harvested).reduce((sum, n) => sum + (n || 0), 0) + S.bouquets.length;
  const hideBag = S.onboarding && !S.onboarding.completed && S.onboarding.stage === 'water_bud';

  document.getElementById('hud-right')!.innerHTML = `
    ${hideBag
      ? ''
      : `<button class="quick-orb glass ${basketCount > 0 ? 'pulse' : ''}" id="q-bag">
      ${IC.bag}<span>花篮</span>
      ${basketCount > 0 ? `<span class="orb-badge">${basketCount > 99 ? '99+' : basketCount}</span>` : ''}
    </button>`}
    <button class="quick-orb glass ${V.tool === 'harvest' ? 'active' : ripeCount > 0 ? 'pulse' : ''}" id="q-harvest">
      ${IC.harvest}<span>收获</span>
      ${ripeCount > 0 ? `<span class="orb-badge gold">${ripeCount > 99 ? '99+' : ripeCount}</span>` : ''}
    </button>
  `;
  const qBag = document.getElementById('q-bag');
  if (qBag) qBag.onclick = () => openModal('warehouse');
  document.getElementById('q-harvest')!.onclick = () => {
    if (V.tool === 'harvest') setTool(null);
    else {
      setTool('harvest');
      toast(ripeCount ? `当前有 ${ripeCount} 株可采收花卉/花种，单指滑过即可连收` : '暂无成熟可采收花卉');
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
  const coStage = S.onboarding && !S.onboarding.completed ? S.onboarding.stage : 'complete';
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
      const mutHtml =
        V.tool === 'sow'
          ? S.mutantSeeds
              .map((ms) => {
                const sp = getSpecies(S, ms.speciesId);
                return `<button class="seed-item ${V.mutantSeedKey === ms.key ? 'active' : ''}" data-msd="${ms.key}" style="border-color:${V.mutantSeedKey === ms.key ? 'var(--gold-ring)' : 'rgba(214,176,255,0.45)'};">
                  <img src="${getTintedIcon(sp, ms.colorVariant)}" alt="${ms.label}" />
                  <span class="si-n" style="color:#f4dbff;">⬡${ms.label}</span>
                  <span class="si-c">×${ms.count}</span>
                </button>`;
              })
              .join('')
          : '';
      trayHtml += `
        <div class="sub-drawer glass">
          <div class="strip">${mutHtml}${allSpecies(S)
            .map(
              (sp) => `
            <button class="seed-item ${!V.mutantSeedKey && V.seedId === sp.id ? 'active' : ''}" data-sd="${sp.id}">
              <img src="${getTintedIcon(sp, 'natural')}" alt="${sp.name}" />
              <span class="si-n">${shortNames[sp.id] || sp.name.slice(0, 4)}</span>
              <span class="si-c">×${S.seeds[sp.id] || 0}</span>
            </button>`,
            )
            .join('')}
          </div>
        </div>
      `;
    }
    const allPTools: [ActiveTool, string, string][] = [
      ['clear_till', '开垦', IC.till],
      ['sow', '播种', IC.sprout],
      ['water', '浇水', IC.water],
      ['fertilize', '施肥', IC.fert],
      ['prune', '修剪', IC.prune],
      ['transplant', '移栽', IC.transplant],
      ['box_select', '框选', IC.box],
    ];
    const pTools =
      coStage === 'water_bud'
        ? allPTools.filter(([id]) => id === 'water')
        : coStage === 'swipe_harvest'
          ? ([['harvest', '连收', IC.harvest], ['water', '浇水', IC.water]] as [ActiveTool, string, string][])
          : coStage === 'till_and_sow'
            ? allPTools.filter(([id]) => id === 'clear_till' || id === 'sow' || id === 'water')
            : allPTools;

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
          <div class="strip">${BUILD_CATALOG.map((b) => {
            const locked = Boolean(b.requiresBlueprint && !S.upgrades.blueprints.includes(b.id));
            return `
            <button class="seed-item ${!locked && V.buildId === b.id ? 'active' : ''}" data-bd="${b.id}" data-locked="${locked ? '1' : '0'}" style="${locked ? 'opacity:0.65;' : ''}">
              <img src="${ASSETS[b.imgKey]}" alt="${b.name}" />
              <span class="si-n">${b.name}</span>
              <span class="si-c">${locked ? `🔒${b.blueprintPetals}瓣` : `${b.coins}金`}</span>
            </button>`;
          }).join('')}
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
  } else if (coStage === 'water_bud') {
    // Sakurai #171 Playable Cold Open: minimal single-focus prompt bar during first 15 seconds
    bottomBarHtml = `
      <div class="mode-bar glass" style="justify-content:center;">
        <button class="mt-btn on" id="b-co-water" style="padding:0 18px;flex-direction:row;gap:8px;min-height:44px;">
          ${IC.water}<span>点选浇水壶（或直接轻点微渴花苞）</span>
        </button>
      </div>
    `;
  } else {
    // STATE A · Locked Minimalist Browse Dock (exact 4 tabs + 1 menu orb = 5 buttons)
    if (V.morePopover) {
      const items = [
        ['map', '庄园地图', IC.map],
        ['journal', '植物手记', IC.book],
        ['petals', '花瓣工坊', IC.harvest],
        ['shop', '种子商店', IC.shop],
        ['settings', '设置摄影', IC.gear],
      ];
      trayHtml += `
        <div class="more-drawer glass">
          ${items.map(([id, lb, ic]) => `<button class="more-btn" data-mi="${id}">${ic}<span>${lb}</span></button>`).join('')}
        </div>
      `;
    }
    const canFulfillAnyOrder = S.orders.some((o) =>
      S.bouquets.some((b) => b.score >= o.minH && o.req.every((r) => b.ids.includes(r))),
    );
    const totalHarvestedFlowers = Object.values(S.harvested).reduce((sum, n) => sum + (n || 0), 0);
    const canCraftAnyOrder =
      totalHarvestedFlowers >= 3 &&
      S.orders.some((o) => o.req.every((r) => (S.harvested[r] || 0) >= 1));
    const showReady = getSeasonShowCountdown(S).isShowWindow && !getSeasonShowCountdown(S).alreadySubmitted;
    const floristAlert = canFulfillAnyOrder || canCraftAnyOrder || showReady;

    const fullDock: [typeof V.mainTab, string, string][] = [
      ['plant', '种植', IC.sprout],
      ['build', '建造', IC.build],
      ['breed', '育种', IC.breed],
      ['florist', '花艺', IC.florist],
    ];
    const dock = coStage !== 'complete' ? fullDock.filter(([id]) => id === 'plant') : fullDock;

    bottomBarHtml = `
      <div class="dock-row">
        <div class="main-dock glass" style="${dock.length === 1 ? 'grid-template-columns:1fr;' : ''}">
          ${dock
            .map(([id, lb, ic]) => {
              const on = (id === 'plant' && V.mainTab === 'plant') || V.modal === id;
              const dot = id === 'florist' && floristAlert ? `<span class="dock-dot"></span>` : '';
              return `<button class="dock-item ${on ? 'active' : ''}" data-dk="${id}">${ic}<span>${lb}</span>${dot}</button>`;
            })
            .join('')}
        </div>
        ${coStage === 'complete' ? `<button class="menu-orb glass ${V.morePopover ? 'active' : ''}" id="b-more">${IC.menu}</button>` : ''}
      </div>
    `;
  }

  const appEl = document.getElementById('app')!;
  appEl.classList.toggle('has-tray', Boolean(trayHtml));
  appEl.classList.toggle('has-batch', Boolean(V.tool === 'box_select' && V.batchIds.size > 0));
  const nav = document.getElementById('hud-bottom')!;
  nav.innerHTML = `<div class="bottom-col">${trayHtml}${bottomBarHtml}</div>`;

  const coWater = document.getElementById('b-co-water');
  if (coWater) {
    coWater.onclick = () => setTool('water');
  }

  nav.querySelectorAll('[data-dk]').forEach(
    (b) =>
      ((b as HTMLElement).onclick = () => {
        const id = (b as HTMLElement).dataset.dk as typeof V.mainTab;
        V.morePopover = false;
        if (id === 'plant') {
          V.mainTab = 'plant';
          setTool(coStage === 'till_and_sow' ? 'clear_till' : 'sow');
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
        if (next === 'box_select') toast('单指拖动框选多块土地（移至边缘 48px 自动推镜）');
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
  nav.querySelectorAll('[data-msd]').forEach(
    (b) =>
      ((b as HTMLElement).onclick = () => {
        V.mutantSeedKey = (b as HTMLElement).dataset.msd!;
        renderBottomUI();
      }),
  );
  nav.querySelectorAll('[data-sd]').forEach(
    (b) =>
      ((b as HTMLElement).onclick = () => {
        V.mutantSeedKey = null;
        V.seedId = (b as HTMLElement).dataset.sd!;
        renderBottomUI();
      }),
  );
  nav.querySelectorAll('[data-bd]').forEach(
    (b) =>
      ((b as HTMLElement).onclick = () => {
        if ((b as HTMLElement).dataset.locked === '1') {
          toast('需先在「花瓣工坊」解锁该自动化蓝图');
          openModal('petals');
          return;
        }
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
  if (p.built && !isPlotPlantableBuilding(p.built)) {
    dotColor = '#d4bc84';
    btns = [
      ['demolish', '拆除设施', false],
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
    const harvestLabel = p.plantStage === 'seeding' ? (p.pendingMutation ? '采变异种' : '采种') : '采收';
    const isReady = p.plantStage === 'blooming' || p.plantStage === 'seeding';
    btns = [
      isReady ? ['harvest', harvestLabel, true] : ['water', '浇水', true],
      p.plantStage === 'blooming' && !p.poll ? ['poll', '授粉', false] : ['fert', '施肥', false],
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
          const r = V.mutantSeedKey ? sowMutantSeed(S, p.id, V.mutantSeedKey) : sowPlot(S, p.id, V.seedId);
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
                    : act === 'poll'
                      ? pollinatePlot(S, p.id)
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

// ===== Plant Detail Half-Sheet (with 4-Dim Soil Ecology & Rotation Readout) =====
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
      ? `${stageName} · 可采鲜花（或授粉留种博变异）`
      : p.plantStage === 'seeding'
        ? p.pendingMutation
          ? `${stageName} · ⬡ 结出孟德尔变异花种！`
          : `${stageName} · 可采收花种`
        : `${stageName} (${Math.round(p.prog * 100)}%) · ${eco.totalRate.toFixed(2)}×`;

  const cVar = p.colorVariant || 'natural';
  const colorDef = COLOR_VARIANT_DEFS[cVar] ?? COLOR_VARIANT_DEFS.natural;
  const traitDef = p.trait ? FLOWER_TRAIT_DEFS[p.trait] : null;
  const inSeason = isSpeciesInSeason(S, sp);
  const seasonBadge =
    p.zoneId === 'zone_gh'
      ? inSeason
        ? '温室恒温 +15%'
        : '温室反季丰产 +1枝'
      : inSeason
        ? '当季适生 +25%'
        : '非当季（略缓）';

  const rotBadge =
    p.lastHarvestedSpeciesId && p.lastHarvestedSpeciesId !== p.speciesId
      ? '轮作休养 +12%'
      : (p.monocultureStreak || 0) >= 3
        ? `连作疲乏 ×${p.monocultureStreak}`
        : '首茬沃土';

  let body = '';
  if (V.sheetTab === 'growth') {
    body = `
      <div class="sr"><span>当前阶段</span><strong id="sh-st">${stTxt}</strong></div>
      <div class="sr"><span>时令与轮作</span><strong>${seasonBadge} · ${rotBadge}</strong></div>
      ${cVar !== 'natural' || traitDef ? `<div class="sr"><span>基因表现型</span><strong style="color:#efd4ff;">${colorDef.name}${traitDef ? ` · ${traitDef.icon}${traitDef.name}` : ''}</strong></div>` : ''}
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
      <div class="sr"><span>当前养护</span><span>${p.fert ? '已施肥' : '未施肥'} · ${p.pruned ? '已修剪' : '待修剪'} · ${p.poll ? '已授粉' : '未授粉'}${p.catalystApplied ? ' · 已催化' : ''}</span></div>
      <div class="sr"><span>花材角色</span><span>${FLORAL_ROLE_LABELS[sp.floralRole || 'focal']} · ${sp.harvestMode === 'perennial' ? '多年生复花' : '一年生/球根'} · ${sp.seasonTxt}</span></div>
      <div class="sr"><span>酸碱改良</span><div style="display:flex;gap:6px;"><button class="sbtn" data-sa="acid">调酸 (${S.res.acid})</button><button class="sbtn" data-sa="alk">调碱 (${S.res.alk})</button></div></div>
      <div class="sr"><span>田间育种催化</span><button class="sbtn" data-sa="catalyst">基因催化露 (${S.res.catalyst || 0})</button></div>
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
      <img class="sh-img" src="${getTintedIcon(sp, cVar, p.ph)}" alt="${sp.name}" />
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
      ${isHarvestable ? `<button class="act-b pri" data-sa="harvest">${p.plantStage === 'seeding' ? (p.pendingMutation ? '采变异种' : '采收花种') : '采收鲜花'}</button>` : `<button class="act-b" data-sa="move">移栽</button>`}
      ${p.plantStage === 'blooming' ? `<button class="act-b" data-sa="poll">人工授粉</button>` : ''}
      ${p.plantStage !== 'seeding' ? `<button class="act-b" data-sa="catalyst">催化 (${S.res.catalyst || 0})</button>` : ''}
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
            : a === 'catalyst'
              ? applyCatalyst(S, p.id)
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
function renderPhotoBar() {
  const bar = document.getElementById('photo-bar')!;
  const filters: [null | 'morning' | 'golden' | 'evening', string][] = [
    [null, '原境'],
    ['morning', '晨曦'],
    ['golden', '暖阳'],
    ['evening', '灯夜'],
  ];
  bar.innerHTML = `
    <div style="display:flex;gap:4px;">
      ${filters
        .map(
          ([id, lb]) =>
            `<button class="tp-b ${V.photoFilter === id ? 'on' : ''}" data-pf="${id ?? ''}">${lb}</button>`,
        )
        .join('')}
    </div>
    <button class="pbtn" id="p-snap">保存相片</button>
    <button class="sbtn" id="p-exit">退出</button>
  `;
  bar.querySelectorAll('[data-pf]').forEach(
    (b) =>
      ((b as HTMLElement).onclick = () => {
        const val = (b as HTMLElement).dataset.pf;
        V.photoFilter = val === 'morning' || val === 'golden' || val === 'evening' ? val : null;
        renderPhotoBar();
      }),
  );
  document.getElementById('p-snap')!.onclick = () => {
    const a = document.createElement('a');
    a.href = canvas.toDataURL('image/png');
    a.download = `flora-atelier-day${S.day}.png`;
    a.click();
    toast('庄园相片已保存！');
  };
  document.getElementById('p-exit')!.onclick = () => {
    V.photoMode = false;
    V.photoFilter = null;
    gesture.setMode('browse');
    document.getElementById('app')!.classList.remove('photo-mode');
    bar.classList.add('hidden');
  };
}

function enterPhotoMode() {
  V.photoMode = true;
  V.photoFilter = null;
  V.tool = null;
  V.selectedPlotId = null;
  gesture.setMode('photo');
  closeSheet();
  document.getElementById('app')!.classList.add('photo-mode');
  const bar = document.getElementById('photo-bar')!;
  bar.classList.remove('hidden');
  renderPhotoBar();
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
  } else if (V.modal === 'petals') {
    const autoDefs = BUILD_CATALOG.filter((b) => b.requiresBlueprint);
    const tier = S.upgrades.toolTier;
    const nextTierCoins = tier === 1 ? BALANCE.petalShop.toolTier2Coins : BALANCE.petalShop.toolTier3Coins;
    const nextTierPetals = tier === 1 ? BALANCE.petalShop.toolTier2Petals : BALANCE.petalShop.toolTier3Petals;
    const tierName = tier === 1 ? '初心花匠' : tier === 2 ? '铜质园艺套' : '黄金花匠套';
    const nextTierDesc =
      tier === 1
        ? '铜质园艺套：养护升星 +8 · 花束估值 +12%'
        : '黄金花匠套：十字溅射浇水 · 养护升星 +16 · 花束估值 +24%';
    wrap(
      '花瓣工坊 · 自动化与升级',
      `
      <div class="sr"><span>当前珍藏花瓣</span><strong style="color:#f5adc4;">🌸 ${S.res.petals} 瓣 · 金币 ${S.res.coins.toLocaleString()}</strong></div>
      <div style="font-weight:600;color:var(--gold);">3×3 庄园自动化蓝图（一次解锁永久建造）</div>
      <div style="display:flex;flex-direction:column;gap:8px;">
        ${autoDefs
          .map((b) => {
            const owned = S.upgrades.blueprints.includes(b.id);
            return `<div class="card ${owned ? 'ok' : ''}">
              <div style="display:flex;justify-content:space-between;align-items:center;">
                <strong>${b.name}</strong>
                <span class="tag">${owned ? '已掌握' : `${b.blueprintPetals} 花瓣`}</span>
              </div>
              <div style="font-size:11px;color:var(--sub);">${b.desc}</div>
              ${owned ? `<button class="sbtn" data-gobuild="${b.id}">前往建造放置</button>` : `<button class="pbtn" data-ubp="${b.id}">解锁蓝图（${b.blueprintPetals}瓣）</button>`}
            </div>`;
          })
          .join('')}
      </div>
      <div style="font-weight:600;color:var(--gold);margin-top:4px;">工具晋升与离线管家</div>
      <div class="card ${tier >= 3 ? 'ok' : ''}">
        <div style="display:flex;justify-content:space-between;"><strong>园艺工具 · ${tierName}</strong><span class="tag">Lv.${tier}/3</span></div>
        <div style="font-size:11px;color:var(--sub);">${tier >= 3 ? '已达最高黄金品质，享十字溅射浇水与满额加成！' : `下一阶：${nextTierDesc}`}</div>
        ${tier < 3 ? `<button class="pbtn" id="b-uptool">晋升工具（${nextTierCoins}金 + ${nextTierPetals}瓣）</button>` : ''}
      </div>
      <div class="card ${S.upgrades.gardenerUnlocked ? 'ok' : ''}">
        <div style="display:flex;justify-content:space-between;"><strong>花灵小助手（离线托管）</strong><span class="tag">${S.upgrades.gardenerUnlocked ? '已入驻' : `${BALANCE.petalShop.gardenerPetals}瓣`}</span></div>
        <div style="font-size:11px;color:var(--sub);">离线期间自动保持花卉湿润，并将成熟多年生鲜花收进花篮（保留变异授粉株）。</div>
        ${S.upgrades.gardenerUnlocked ? '' : `<button class="pbtn" id="b-gardener">邀请入驻（${BALANCE.petalShop.gardenerCoins}金 + ${BALANCE.petalShop.gardenerPetals}瓣）</button>`}
      </div>
      <div style="font-weight:600;color:var(--gold);margin-top:4px;">田间基因育种秘药</div>
      <div class="card">
        <div style="display:flex;justify-content:space-between;"><strong>基因催化露 ×${BALANCE.petalShop.catalystPackQty}</strong><span class="tag">库存 ${S.res.catalyst || 0}</span></div>
        <div style="font-size:11px;color:var(--sub);">滴在开花株上可自动授粉并将田间自然变异率大幅提升 +35%（保底附带稀有词条）。</div>
        <button class="pbtn" id="b-cat">兑换催化露（${BALANCE.petalShop.catalystPackPetals} 花瓣）</button>
      </div>
    `,
    );
    m.querySelectorAll('[data-ubp]').forEach(
      (b) =>
        ((b as HTMLElement).onclick = () => {
          const res = unlockBlueprintWithPetals(S, (b as HTMLElement).dataset.ubp as BuiltKind);
          toast(res.message, !res.ok);
          if (res.ok) {
            audio.playPraise();
            showPraise('✦ 自动化蓝图已解锁 ✦', res.message, 26);
            flushSave();
            renderTopHUD();
            renderModal();
          }
        }),
    );
    m.querySelectorAll('[data-gobuild]').forEach(
      (b) =>
        ((b as HTMLElement).onclick = () => {
          V.buildId = (b as HTMLElement).dataset.gobuild as BuiltKind;
          closeModal();
          setTool('build');
        }),
    );
    const ut = document.getElementById('b-uptool');
    if (ut) {
      ut.onclick = () => {
        const res = upgradeToolTier(S);
        toast(res.message, !res.ok);
        if (res.ok) {
          audio.playFanfare();
          showPraise('✦ 园艺工具晋升 ✦', res.message, 28);
          flushSave();
          renderTopHUD();
          renderModal();
        }
      };
    }
    const gb = document.getElementById('b-gardener');
    if (gb) {
      gb.onclick = () => {
        const res = unlockGardenerAssistant(S);
        toast(res.message, !res.ok);
        if (res.ok) {
          audio.playFanfare();
          showPraise('✦ 花灵小助手入驻 ✦', res.message, 32);
          flushSave();
          renderTopHUD();
          renderModal();
        }
      };
    }
    const cb = document.getElementById('b-cat');
    if (cb) {
      cb.onclick = () => {
        const res = buyCatalystWithPetals(S);
        toast(res.message, !res.ok);
        if (res.ok) {
          audio.playTap();
          flushSave();
          renderTopHUD();
          renderModal();
        }
      };
    }
  } else if (V.modal === 'morning') {
    const rep = V.morningReport;
    const mins = rep ? Math.max(1, Math.round(rep.elapsedSec / 60)) : 0;
    wrap(
      '庄园晨报 · 离线手记',
      `
      <div style="font-size:12px;color:var(--sub);">在你离开庄园的 <strong style="color:var(--gold)">${mins} 分钟</strong> 里，微风与晨露替你照料了花田：</div>
      <div class="sr"><span>新绽放鲜花</span><strong style="color:#f5b8ca;">${rep?.bloomedCount ?? 0} 株</strong></div>
      <div class="sr"><span>成熟结种花苞</span><strong style="color:var(--gold);">${rep?.seedingCount ?? 0} 株${rep?.mutatedCount ? `（含 ★${rep.mutatedCount} 株稀有变异！）` : ''}</strong></div>
      <div class="sr"><span>蜂箱自动授粉 / 百花蜜</span><strong>${rep?.beePollinatedCount ?? 0} 株 · +${rep?.honeyCoins ?? 0} 金币</strong></div>
      <div class="sr"><span>喷淋保湿 / 花灵离线采收</span><strong>${rep?.sprinklerWateredCount ?? 0} 格 · 收花 ${rep?.gardenerHarvestedCount ?? 0} 次</strong></div>
      <button class="pbtn" id="b-mgo">收下晨报，去巡视花海</button>
    `,
    );
    document.getElementById('b-mgo')!.onclick = () => {
      V.morningReport = null;
      closeModal();
    };
  } else if (V.modal === 'breed') {
    reconcileFlowerLots(S);
    const lots = S.harvestedLots.filter((l) => l.count > 0);
    const lotA = lots.find((l) => l.key === V.breedLotA) || null;
    const lotB = lots.find((l) => l.key === V.breedLotB) || null;
    if (V.breedLotA && !lotA) {
      V.breedLotA = null;
      V.breedA = null;
    }
    if (V.breedLotB && !lotB) {
      V.breedLotB = null;
      V.breedB = null;
    }
    const pA = getSpecies(S, lotA?.speciesId ?? V.breedA);
    const pB = getSpecies(S, lotB?.speciesId ?? V.breedB);
    const prev = pA && pB && pA.id !== pB.id ? makeHybridSpecies(pA, pB) : null;
    const mendel = pA && pB && pA.id !== pB.id ? predictLabBreeding(pA, pB, lotA, lotB) : null;
    const domColorDef = mendel ? COLOR_VARIANT_DEFS[mendel.dominantColor] : null;
    const domTraitDef = mendel ? FLOWER_TRAIT_DEFS[mendel.dominantTrait] : null;

    wrap(
      '孟德尔杂交育种实验室',
      `
      <div style="font-size:12px;color:var(--sub);">选两批不同品种鲜花培育名品杂交种（80金得3粒）。<strong style="color:#e5c2ff;">孟德尔遗传偏置</strong>：投入异色/带词条/3★亲本批次，将定向遗传显性色系与词条并高概率附赠 1 粒稀有变异杂交种！</div>
      <div class="g2">
        <button class="slot" id="b-rm-ba" style="flex-direction:column;gap:4px;">${
          pA
            ? `<div style="display:flex;align-items:center;gap:6px;"><img class="mini-im" src="${getTintedIcon(pA, lotA?.colorVariant || 'natural')}" /><strong>${lotA ? formatFlowerLotLabel(pA.name, lotA.colorVariant, lotA.trait, lotA.stars) : pA.name}</strong></div><span style="font-size:10px;color:var(--sub);">点击卸下亲本 A</span>`
            : '<span style="color:var(--sub)">亲本批次 A</span>'
        }</button>
        <button class="slot" id="b-rm-bb" style="flex-direction:column;gap:4px;">${
          pB
            ? `<div style="display:flex;align-items:center;gap:6px;"><img class="mini-im" src="${getTintedIcon(pB, lotB?.colorVariant || 'natural')}" /><strong>${lotB ? formatFlowerLotLabel(pB.name, lotB.colorVariant, lotB.trait, lotB.stars) : pB.name}</strong></div><span style="font-size:10px;color:var(--sub);">点击卸下亲本 B</span>`
            : '<span style="color:var(--sub)">亲本批次 B</span>'
        }</button>
      </div>
      ${
        prev && mendel && domColorDef && domTraitDef
          ? `<div class="card ok">
              <div style="display:flex;align-items:center;gap:10px;">
                <img class="mini-im" src="${getTintedIcon(prev, mendel.dominantColor)}" />
                <div style="flex:1;">
                  <span class="tag">F1 孟德尔预测 · ${'★'.repeat(prev.rarity)}</span>
                  <div style="font-weight:700;color:var(--gold);">${prev.name}</div>
                  <div style="font-size:11px;color:var(--sub);">${prev.desc}</div>
                  <div style="font-size:10.5px;color:#efd4ff;margin-top:3px;">显性偏置：<span style="display:inline-block;width:8px;height:8px;border-radius:50%;background:${domColorDef.swatch};margin-right:3px;"></span>${domColorDef.name} · ${domTraitDef.icon}${domTraitDef.name}（附赠变异种概率 ${Math.round(mendel.bonusMutantSeedChance * 100)}%）</div>
                </div>
              </div>
              <button class="pbtn" id="b-br">开始定向培育（各1枝 + 80金）</button>
            </div>`
          : `<button class="pbtn" disabled>请选择两批不同品种的鲜花作为亲本</button>`
      }
      <div class="g2">${
        lots
          .map((lot) => {
            const sp = getSpecies(S, lot.speciesId);
            if (!sp) return '';
            const selected = V.breedLotA === lot.key || V.breedLotB === lot.key;
            const sameSpeciesBlocked =
              !selected &&
              ((pA && pA.id === sp.id && !pB) || (pB && pB.id === sp.id && !pA));
            const label = formatFlowerLotLabel(sp.name, lot.colorVariant, lot.trait, lot.stars);
            return `<button class="card ${selected ? 'ok' : ''}" style="text-align:left;${sameSpeciesBlocked ? 'opacity:0.5;' : ''}" data-pplot="${lot.key}" data-ppsp="${sp.id}">
              <div style="display:flex;align-items:center;gap:8px;">
                <img class="mini-im" src="${getTintedIcon(sp, lot.colorVariant)}" />
                <div>
                  <strong style="font-size:11.5px;">${label}</strong>
                  <div style="font-size:10px;color:var(--gold);">批次库存 ×${lot.count}</div>
                </div>
              </div>
            </button>`;
          })
          .join('') || '<div style="font-size:11.5px;color:var(--sub);">花篮暂无鲜花，请先采收两株不同品种鲜花</div>'
      }</div>
    `,
    );
    const rmA = document.getElementById('b-rm-ba');
    if (rmA) {
      rmA.onclick = () => {
        V.breedLotA = null;
        V.breedA = null;
        renderModal();
      };
    }
    const rmB = document.getElementById('b-rm-bb');
    if (rmB) {
      rmB.onclick = () => {
        V.breedLotB = null;
        V.breedB = null;
        renderModal();
      };
    }
    m.querySelectorAll('[data-pplot]').forEach(
      (b) =>
        ((b as HTMLElement).onclick = () => {
          const lKey = (b as HTMLElement).dataset.pplot!;
          const spId = (b as HTMLElement).dataset.ppsp!;
          if (V.breedLotA === lKey) {
            V.breedLotA = null;
            V.breedA = null;
          } else if (V.breedLotB === lKey) {
            V.breedLotB = null;
            V.breedB = null;
          } else if (!V.breedA || V.breedA === spId) {
            V.breedLotA = lKey;
            V.breedA = spId;
          } else {
            V.breedLotB = lKey;
            V.breedB = spId;
          }
          renderModal();
        }),
    );
    const bb = document.getElementById('b-br');
    if (bb && pA && pB) {
      bb.onclick = () => {
        const res = breedHybrid(
          S,
          pA.id,
          pB.id,
          V.breedLotA || undefined,
          V.breedLotB || undefined,
        );
        toast(res.message, !res.ok);
        if (res.ok) {
          V.breedA = null;
          V.breedB = null;
          V.breedLotA = null;
          V.breedLotB = null;
          audio.playFanfare();
          flushSave();
          renderTopHUD();
          renderRightOrbs();
          renderModal();
        }
      };
    }
  } else if (V.modal === 'florist') {
    reconcileFlowerLots(S);
    const lots = S.harvestedLots.filter((l) => l.count > 0);
    // Clean any stale draft tokens whose lot count dropped to 0
    const usedPerKey: Record<string, number> = {};
    V.bqDraft = V.bqDraft.filter((tok) => {
      const exact = lots.find((l) => l.key === tok);
      if (exact) {
        usedPerKey[tok] = (usedPerKey[tok] || 0) + 1;
        return usedPerKey[tok] <= exact.count;
      }
      const spAvail = S.harvested[tok] || 0;
      usedPerKey[tok] = (usedPerKey[tok] || 0) + 1;
      return usedPerKey[tok] <= spAvail;
    });

    const draftStems: BouquetStemSpec[] = V.bqDraft
      .map((tok) => {
        const exact = lots.find((l) => l.key === tok);
        if (exact) {
          const sp = getSpecies(S, exact.speciesId);
          return sp
            ? {
                speciesId: sp.id,
                colorVariant: exact.colorVariant,
                trait: exact.trait,
                stars: exact.stars,
                floralRole: sp.floralRole || 'focal',
              }
            : null;
        }
        const sp = getSpecies(S, tok);
        return sp
          ? {
              speciesId: sp.id,
              colorVariant: 'natural' as FlowerColorVariant,
              trait: null,
              stars: 2 as 1 | 2 | 3,
              floralRole: sp.floralRole || 'focal',
            }
          : null;
      })
      .filter((x): x is BouquetStemSpec => Boolean(x));

    const draftEval =
      draftStems.length === 3 ? evaluateBouquetHarmony(S, draftStems, V.bqWrap) : null;

    const showInfo = getSeasonShowCountdown(S);
    const bestBq = S.bouquets.slice().sort((a, b) => b.score - a.score)[0];
    const medalLabels = { bronze: '青铜园艺奖', silver: '银露花境奖', gold: '金穗花艺奖', royal: '皇家金冠大奖' };
    const wraps: WrapStyle[] = ['kraft_linen', 'celadon_silk', 'twilight_velvet'];

    wrap(
      '2.5D 花艺工坊 · 螺旋手绑与花展',
      `
      <div class="card ${showInfo.isShowWindow && !showInfo.alreadySubmitted ? 'ok' : ''}">
        <div style="display:flex;justify-content:space-between;align-items:center;">
          <strong>🏆 ${SEASON_TXT[showInfo.season]}季庄园花展评审</strong>
          <span class="tag">${showInfo.alreadySubmitted ? '本季已获奖' : showInfo.isShowWindow ? '开放参展中！' : `还剩 ${showInfo.daysRemaining} 日`}</span>
        </div>
        <div style="font-size:11px;color:var(--sub);">每季第 13–14 日开放：综合「压轴花束分 + 异色/词条基因加分 + 景致分 (${computeScenicScore(S)})」颁发勋章与花瓣！</div>
        ${showInfo.isShowWindow && !showInfo.alreadySubmitted
          ? `<button class="pbtn" id="b-show" ${bestBq ? '' : 'disabled'}>${bestBq ? `提交最高分「${bestBq.name}」(${bestBq.score}分) 参展` : '请先包扎 1 束花束参展'}</button>`
          : S.seasonShows.length > 0
            ? `<div style="font-size:10.5px;color:var(--gold);">最近荣誉：${SEASON_TXT[S.seasonShows[0].season]}季 · ${medalLabels[S.seasonShows[0].medal]}（${S.seasonShows[0].totalScore}分）</div>`
            : ''}
      </div>

      <div class="workbench-wrap">
        <canvas id="bouquet-workbench" width="348" height="216"></canvas>
      </div>

      <div class="wrap-seg">
        ${wraps
          .map((ws) => {
            const wDef = WRAP_STYLE_DEFS[ws];
            return `<button class="wrap-btn ${V.bqWrap === ws ? 'on' : ''}" data-ws="${ws}">
              <span class="wrap-sw" style="background:${wDef.paperFront};border-color:${wDef.ribbon}"></span>
              <span>${wDef.name}</span>
            </button>`;
          })
          .join('')}
      </div>

      <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:8px;">${[0, 1, 2]
        .map((i) => {
          const st = draftStems[i];
          const sp = st ? getSpecies(S, st.speciesId) : null;
          const roleHint = i === 0 ? '主花 Focal' : i === 1 ? '配花 Filler' : '叶材 Foliage';
          return `<button class="slot" data-rmd="${i}" style="flex-direction:column;gap:2px;padding:6px;">${
            st && sp
              ? `<img class="mini-im" style="width:28px;height:28px;" src="${getTintedIcon(sp, st.colorVariant)}" />
                 <span style="font-size:10px;font-weight:600;">${formatFlowerLotLabel(sp.name.slice(-3), st.colorVariant, st.trait, st.stars)}</span>
                 <span style="font-size:9.5px;color:var(--gold);">${FLORAL_ROLE_LABELS[st.floralRole]}</span>`
              : `<span style="color:var(--sub);font-size:10.5px;">槽位 ${i + 1}</span><span style="font-size:9.5px;color:rgba(248,242,226,0.45);">${roleHint}</span>`
          }</button>`;
        })
        .join('')}</div>

      <button class="pbtn" id="b-crf" ${draftStems.length < 3 ? 'disabled' : ''}>${
        draftEval
          ? `包扎「${draftEval.themeLabel}」(${draftEval.score}分 · 估值 ${draftEval.val}金)`
          : `选满 3 枝包扎（集齐 主花+配花+叶材 享螺旋结构与伊顿色环大奖）`
      }</button>

      <div class="strip">${
        lots
          .map((lot) => {
            const sp = getSpecies(S, lot.speciesId);
            if (!sp) return '';
            const rem = lot.count - V.bqDraft.filter((x) => x === lot.key).length;
            const roleTxt = FLORAL_ROLE_LABELS[sp.floralRole || 'focal'];
            const shortLbl = formatFlowerLotLabel(sp.name.slice(-3), lot.colorVariant, lot.trait, lot.stars);
            return `<button class="seed-item" data-ad="${lot.key}" ${rem <= 0 || V.bqDraft.length >= 3 ? 'disabled' : ''}>
              <img src="${getTintedIcon(sp, lot.colorVariant)}" alt="${shortLbl}" />
              <span class="si-n">${shortLbl}</span>
              <span class="si-c">${roleTxt}·剩${rem}</span>
            </button>`;
          })
          .join('') || '<div style="font-size:11.5px;color:var(--sub);padding:4px 0;">花篮暂无鲜花，先去花田一划采收吧</div>'
      }</div>

      ${S.bouquets.length > 0
        ? `
        <div style="font-weight:600;color:var(--gold);margin-top:4px;">成品花束（${S.bouquets.length} · 可交付高定委托或零售）</div>
        <div style="display:flex;flex-direction:column;gap:6px;">
          ${S.bouquets
            .map(
              (b) => `<div class="sr">
                <div>
                  <strong>${b.name}</strong>
                  <div style="font-size:10px;color:var(--sub);">${b.themeLabel ? `${b.themeLabel} · ` : ''}${b.score}分${b.avgStars ? ` · ${b.avgStars}★` : ''}${b.traitBonusTotal ? ` · 词条+${b.traitBonusTotal}` : ''}</div>
                </div>
                <button class="sbtn" data-sbq="${b.uid}">直售 +${b.val}金</button>
              </div>`,
            )
            .join('')}
        </div>`
        : ''}
      <div style="font-weight:600;color:var(--gold);margin-top:4px;">高定花艺委托（契合异色/词条/螺旋结构享额外花瓣与金币！）</div>
      ${S.orders
        .map((o) => {
          const req = o.req.map((id) => getSpecies(S, id)?.name || id).join(' + ');
          const prefBadges = [
            o.requireSpiral ? '螺旋结构' : '',
            o.preferredColor ? `偏爱:${COLOR_VARIANT_DEFS[o.preferredColor].name}` : '',
            o.preferredTrait ? `偏爱:${FLOWER_TRAIT_DEFS[o.preferredTrait].icon}${FLOWER_TRAIT_DEFS[o.preferredTrait].name}` : '',
          ]
            .filter(Boolean)
            .join(' · ');
          const match = S.bouquets.find(
            (b) => b.score >= o.minH && o.req.every((r) => b.ids.includes(r)),
          );
          return `<div class="card ${o.special ? 'ok' : ''}">
            <div style="display:flex;justify-content:space-between;gap:6px;"><strong>${o.title}</strong><span class="tag">+${o.coins}金 +${o.petals}瓣</span></div>
            <div style="font-size:11px;color:var(--sub);">${o.client} · 需求：${req}（≥${o.minH}分）</div>
            ${prefBadges ? `<div style="font-size:10.5px;color:#efd4ff;">✦ 高定审美加赏：${prefBadges}</div>` : ''}
            <button class="pbtn" data-fo="${o.id}" data-bq="${match?.uid || ''}" ${match ? '' : 'disabled'}>${match ? `交付「${match.name}」` : '请先包扎匹配花束'}</button>
          </div>`;
        })
        .join('')}
    `,
    );

    const wbCanvas = document.getElementById('bouquet-workbench') as HTMLCanvasElement | null;
    if (wbCanvas) {
      renderBouquetWorkbenchCanvas(wbCanvas, S, draftStems, V.bqWrap, draftEval, IMGS, tintCache);
    }

    m.querySelectorAll('[data-ws]').forEach(
      (b) =>
        ((b as HTMLElement).onclick = () => {
          V.bqWrap = (b as HTMLElement).dataset.ws as WrapStyle;
          audio.playTap();
          renderModal();
        }),
    );

    const bShow = document.getElementById('b-show');
    if (bShow && bestBq) {
      bShow.onclick = () => {
        const res = submitSeasonFlowerShow(S, bestBq.uid);
        toast(res.message, !res.ok);
        if (res.ok) {
          playFxEvents(res.fx);
          audio.playFanfare();
          showPraise('🏆 四季花展荣膺勋章！', res.message, 40);
          flushSave();
          renderTopHUD();
          renderRightOrbs();
          renderBottomUI();
          renderModal();
        }
      };
    }
    m.querySelectorAll('[data-ad]').forEach(
      (b) =>
        ((b as HTMLElement).onclick = () => {
          if (V.bqDraft.length < 3) {
            V.bqDraft.push((b as HTMLElement).dataset.ad!);
            audio.playTap();
            renderModal();
          }
        }),
    );
    m.querySelectorAll('[data-rmd]').forEach(
      (b) =>
        ((b as HTMLElement).onclick = () => {
          const idx = Number((b as HTMLElement).dataset.rmd);
          if (idx < V.bqDraft.length) {
            V.bqDraft.splice(idx, 1);
            audio.playTap();
            renderModal();
          }
        }),
    );
    document.getElementById('b-crf')!.onclick = () => {
      const res = craftBouquet(S, V.bqDraft, V.bqWrap);
      toast(res.message, !res.ok);
      if (res.ok) {
        V.bqDraft = [];
        audio.playBloom();
        flushSave();
        renderTopHUD();
        renderRightOrbs();
        renderBottomUI();
        renderModal();
      }
    };
    m.querySelectorAll('[data-sbq]').forEach(
      (b) =>
        ((b as HTMLElement).onclick = () => {
          const res = sellBouquet(S, (b as HTMLElement).dataset.sbq!);
          toast(res.message, !res.ok);
          if (res.ok) {
            playFxEvents(res.fx);
            flushSave();
            renderTopHUD();
            renderRightOrbs();
            renderBottomUI();
            renderModal();
          }
        }),
    );
    m.querySelectorAll('[data-fo]').forEach(
      (b) =>
        ((b as HTMLElement).onclick = () => {
          const res = fulfillOrder(S, (b as HTMLElement).dataset.fo!, (b as HTMLElement).dataset.bq!);
          toast(res.message, !res.ok);
          if (res.ok) {
            playFxEvents(res.fx);
            audio.playPraise();
            showPraise('✦ 花艺委托圆满交付 ✦', res.message, 28);
            flushSave();
            renderTopHUD();
            renderRightOrbs();
            renderBottomUI();
            renderModal();
          }
        }),
    );
  } else if (V.modal === 'journal') {
    const list = allSpecies(S);
    const disc = list.filter((s) => S.journal[s.id]?.disc).length;
    const mutList = Object.values(S.mutantJournal || {});
    const clueCards = getBreedingClueCards(S);
    wrap(
      '植物百科与孟德尔育种谱系手记',
      `
      <div style="font-size:12px;color:var(--sub);">基础与杂交品种 <strong style="color:var(--gold)">${disc} / ${list.length}</strong> · 基因变异收录 <strong style="color:#e5c2ff;">${mutList.length}</strong> 株</div>
      <div class="g2">${list
        .map((sp: SpeciesDef) => {
          const j = S.journal[sp.id];
          return `<div class="card" style="${j?.disc ? '' : 'opacity:0.45'}">
            <div style="display:flex;align-items:center;gap:8px;">
              <img class="mini-im" src="${getTintedIcon(sp, 'natural')}" alt="${sp.name}" />
              <div>
                <strong>${j?.disc ? sp.name : '未发现'}</strong>
                <div style="font-size:10px;color:var(--gold);">${j?.disc ? FLORAL_ROLE_LABELS[sp.floralRole || 'focal'] : '待培育收录'}</div>
              </div>
            </div>
            <div style="font-size:10.5px;color:var(--sub);">${j?.disc ? `${sp.sun} · ${sp.seasonTxt} · ${sp.desc}` : '播种或育种台杂交解锁'}</div>
          </div>`;
        })
        .join('')}</div>

      <div style="font-weight:600;color:#e5c2ff;margin-top:6px;">⬡ 已收录田间基因变异株（首次破译 +${BALANCE.genetics.firstDiscoveryPetals}瓣）</div>
      ${mutList.length > 0
        ? `<div class="g2">${mutList
            .map((mj) => {
              const sp = getSpecies(S, mj.speciesId);
              const cDef = COLOR_VARIANT_DEFS[mj.colorVariant];
              const tDef = mj.trait ? FLOWER_TRAIT_DEFS[mj.trait] : null;
              return `<div class="card ok">
                <div style="display:flex;align-items:center;gap:8px;">
                  <img class="mini-im" src="${getTintedIcon(sp, mj.colorVariant)}" alt="${mj.label}" />
                  <div><strong style="color:#f5dfff;">${mj.label}</strong><div style="font-size:10px;color:var(--gold);">第${mj.day}日发现 · 累计×${mj.count}</div></div>
                </div>
                <div style="font-size:10px;color:var(--sub);">花色：${cDef.name}${tDef ? ` · 词条：${tDef.icon}${tDef.name}` : ''}</div>
              </div>`;
            })
            .join('')}</div>`
        : `<div class="card" style="font-size:11px;color:var(--sub);">暂未收录田间变异种：参考下方「育种谱系线索卡」调控邻株色系、土壤酸碱度与庭灯/蜂箱微气候即可定向培育！</div>`}

      <div style="font-weight:600;color:var(--gold);margin-top:6px;">🧬 育种谱系线索卡（亲本条件与微气候破译）</div>
      <div style="display:flex;flex-direction:column;gap:7px;">
        ${clueCards
          .map(
            (cc) => `<div class="clue-card ${cc.unlocked ? 'unlocked' : ''}">
              <div class="clue-top">
                <strong>${cc.swatch ? `<span style="display:inline-block;width:9px;height:9px;border-radius:50%;background:${cc.swatch};margin-right:5px;"></span>` : ''}${cc.title}</strong>
                <span class="tag">${cc.badge}</span>
              </div>
              <div class="clue-parents">亲本组合：${cc.parentsLabel}</div>
              <div class="clue-hint">${cc.conditionHint}</div>
            </div>`,
          )
          .join('')}
      </div>
    `,
    );
  } else if (V.modal === 'warehouse') {
    reconcileFlowerLots(S);
    const lots = S.harvestedLots.filter((l) => l.count > 0);
    const totalFlowers = lots.reduce((s, l) => s + l.count, 0);
    wrap(
      '庄园基因花篮与鲜花出售',
      `
      <div class="sr"><span>基础建材与耗材</span><strong>木 ${S.res.wood} · 石 ${S.res.stone} · 肥 ${S.res.fert} · 催化 ${S.res.catalyst || 0}</strong></div>
      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
        <span style="font-size:12px;color:var(--sub);">已采收鲜花 <strong style="color:var(--gold)">${totalFlowers}</strong> 枝（保留异色/词条/星级批次，包扎花束享更高溢价）</span>
        ${totalFlowers > 0 ? `<button class="pbtn" id="b-sellall">一键全售</button>` : ''}
      </div>
      <div class="g2">${
        lots
          .map((lot) => {
            const sp = getSpecies(S, lot.speciesId);
            if (!sp) return '';
            const unitPrice = getFlowerUnitPrice(sp.sellPrice, lot.stars, lot.colorVariant, lot.trait);
            const fullLbl = formatFlowerLotLabel(sp.name, lot.colorVariant, lot.trait, lot.stars);
            const isMut = lot.colorVariant !== 'natural' || Boolean(lot.trait);
            return `<div class="card ${isMut ? 'ok' : ''}">
              <div style="display:flex;align-items:center;gap:8px;">
                <img class="mini-im" src="${getTintedIcon(sp, lot.colorVariant)}" alt="${fullLbl}" />
                <div>
                  <strong style="font-size:11.5px;">${fullLbl}</strong>
                  <div style="font-size:10px;color:var(--gold);">库存 ×${lot.count} · 单枝 ${unitPrice}金</div>
                </div>
              </div>
              <div style="display:flex;gap:5px;">
                <button class="sbtn" style="flex:1" data-sf1="${lot.speciesId}" data-sflk="${lot.key}">售1 (+${unitPrice}金)</button>
                ${lot.count > 1 ? `<button class="pbtn" style="flex:1" data-sfa="${lot.speciesId}" data-sflk="${lot.key}" data-sfcnt="${lot.count}">全售</button>` : ''}
              </div>
            </div>`;
          })
          .join('') || '<div style="color:var(--sub);font-size:12px;">暂无已采收花材，请先点右下角「收获」滑过盛开花海</div>'
      }</div>
      ${S.bouquets.length > 0
        ? `
        <div style="font-weight:600;color:var(--gold);margin-top:4px;">成品花束库存（${S.bouquets.length}）</div>
        <div style="display:flex;flex-direction:column;gap:6px;">
          ${S.bouquets
            .map(
              (b) => `<div class="sr">
                <div><strong>${b.name}</strong><div style="font-size:10px;color:var(--sub);">${b.themeLabel ? `${b.themeLabel} · ` : ''}契合度 ${b.score} 分</div></div>
                <button class="sbtn" data-wsbq="${b.uid}">出售 +${b.val}金</button>
              </div>`,
            )
            .join('')}
        </div>`
        : ''}
    `,
    );
    const bsa = document.getElementById('b-sellall');
    if (bsa) {
      bsa.onclick = () => {
        const res = sellAllHarvested(S);
        toast(res.message, !res.ok);
        if (res.ok) {
          playFxEvents(res.fx);
          if (totalFlowers >= 3) {
            audio.playPraise();
            showPraise('✦ 鲜花满载售出 ✦', res.message, 24);
          }
          flushSave();
          renderTopHUD();
          renderRightOrbs();
          renderBottomUI();
          renderModal();
        }
      };
    }
    m.querySelectorAll('[data-sf1]').forEach(
      (b) =>
        ((b as HTMLElement).onclick = () => {
          const el = b as HTMLElement;
          const res = sellHarvestedFlower(S, el.dataset.sf1!, 1, undefined, el.dataset.sflk);
          toast(res.message, !res.ok);
          if (res.ok) {
            playFxEvents(res.fx);
            flushSave();
            renderTopHUD();
            renderRightOrbs();
            renderBottomUI();
            renderModal();
          }
        }),
    );
    m.querySelectorAll('[data-sfa]').forEach(
      (b) =>
        ((b as HTMLElement).onclick = () => {
          const el = b as HTMLElement;
          const cnt = Number(el.dataset.sfcnt) || 1;
          const res = sellHarvestedFlower(S, el.dataset.sfa!, cnt, undefined, el.dataset.sflk);
          toast(res.message, !res.ok);
          if (res.ok) {
            playFxEvents(res.fx);
            flushSave();
            renderTopHUD();
            renderRightOrbs();
            renderBottomUI();
            renderModal();
          }
        }),
    );
    m.querySelectorAll('[data-wsbq]').forEach(
      (b) =>
        ((b as HTMLElement).onclick = () => {
          const res = sellBouquet(S, (b as HTMLElement).dataset.wsbq!);
          toast(res.message, !res.ok);
          if (res.ok) {
            playFxEvents(res.fx);
            flushSave();
            renderTopHUD();
            renderRightOrbs();
            renderBottomUI();
            renderModal();
          }
        }),
    );
  } else if (V.modal === 'settings') {
    wrap(
      '庄园摄影与设置指南',
      `
      <button class="pbtn" id="b-enterphoto">📷 进入庄园近景摄影（含晨曦/暖阳/灯夜滤镜）</button>
      <div class="sr"><span>一划连收 / 边缘推镜</span><span>单指滑过花床，移至屏幕边缘 48px 自动平滑推镜</span></div>
      <div class="sr"><span>2.5D 螺旋手绑花艺台</span><span>集齐 主花+配花+叶材 搭配伊顿色相环赢高定加赏</span></div>
      <div class="sr"><span>孟德尔定向育种</span><span>邻株色系、土壤酸碱与庭灯/蜂箱定向偏置异色词条</span></div>
      <div class="sr"><span>色觉无障碍双编码</span><span>1★花瓣 · 2★双菱 · 3★皇冠 · ⬡六方晶变异苞 · 液面水滴</span></div>
      <div style="display:flex;gap:8px;margin-top:4px;">
        <button class="sbtn" id="b-mu" style="flex:1">${audio.isMuted() ? '开启音效' : '静音'}</button>
        <button class="sbtn" id="b-rs" style="flex:1;color:#f3a8a2;">重新荒地开局</button>
      </div>
      <div class="sr" style="margin-top:4px;opacity:0.78;">
        <span>开发者调试（测试用）</span>
        <div style="display:flex;gap:5px;">
          <button class="tp-b ${S.scale === 1 ? 'on' : ''}" data-dsc="1">1×</button>
          <button class="tp-b ${S.scale === 2 ? 'on' : ''}" data-dsc="2">2×</button>
          <button class="tp-b" id="b-devday">+1日</button>
          <button class="tp-b" id="b-devev">奇遇</button>
        </div>
      </div>
    `,
    );
    document.getElementById('b-enterphoto')!.onclick = () => {
      closeModal();
      enterPhotoMode();
    };
    document.getElementById('b-mu')!.onclick = () => {
      audio.toggleMute();
      renderModal();
    };
    document.getElementById('b-rs')!.onclick = () => {
      safeStorage.removeItem(SAVE_KEY);
      S = createNewHomesteadState(Date.now());
      dispCoins = S.res.coins;
      dispPetals = S.res.petals;
      rebuildPlotSortCache();
      flushSave();
      closeModal();
      toast('已开启全新庄园存档（含可玩序章）');
    };
    m.querySelectorAll('[data-dsc]').forEach(
      (b) =>
        ((b as HTMLElement).onclick = () => {
          S.scale = Number((b as HTMLElement).dataset.dsc) === 2 ? 2 : 1;
          toast(`调试流速 ${S.scale}×`);
          scheduleSave();
          renderModal();
        }),
    );
    const devDayBtn = document.getElementById('b-devday');
    if (devDayBtn) {
      devDayBtn.onclick = () => {
        const res = advanceNextDay(S);
        playFxEvents(res.fx);
        toast(res.message);
        flushSave();
        renderTopHUD();
        renderRightOrbs();
      };
    }
    const devEvBtn = document.getElementById('b-devev');
    if (devEvBtn) {
      devEvBtn.onclick = () => {
        spawnManorMicroEvent(S);
        closeModal();
        renderTopHUD();
        toast('已生成一桩治愈庄园奇遇，点击世界微光或顶部条领取！');
      };
    }
  }
}

// ===== Main 60fps Loop + Sakurai Micro Hit-Stop + Edge Auto-Pan + Inertial Glide =====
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

  // Step Sakurai Micro Hit-Stop, Root Squash & Stretch Springs, Shear Arcs & Zero-GC Pools
  const feelStep = feel.step(dt);
  cam.shakeX = feelStep.camShakeX;
  cam.shakeY = feelStep.camShakeY;

  // Step 48px Viewport Edge Auto-Pan during continuous `brush` or `boxSelect`
  gesture.tickEdgeAutoPan(dt);

  // Smooth rolling coin & petal counters (Sakurai #198)
  if (Math.abs(S.res.coins - dispCoins) > 0.4) {
    dispCoins += (S.res.coins - dispCoins) * Math.min(1, dt * 14);
    if (Math.abs(S.res.coins - dispCoins) <= 0.6) dispCoins = S.res.coins;
    const el = document.getElementById('coin-val');
    if (el) el.textContent = Math.round(dispCoins).toLocaleString();
  }
  if (Math.abs(S.res.petals - dispPetals) > 0.25) {
    dispPetals += (S.res.petals - dispPetals) * Math.min(1, dt * 14);
    if (Math.abs(S.res.petals - dispPetals) <= 0.4) dispPetals = S.res.petals;
    const el = document.getElementById('petal-val');
    if (el) el.textContent = String(Math.round(dispPetals));
  }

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

  simAcc += feelStep.worldDt;
  if (simAcc >= 0.4) {
    const prevDay = S.day;
    const prevTod = S.tod;
    const hadEvent = Boolean(S.activeEvent);
    const fx = tickSimulation(S, simAcc);
    simAcc = 0;
    if (fx.length > 0) {
      playFxEvents(fx);
      renderRightOrbs();
      renderTopHUD();
    } else if (Boolean(S.activeEvent) !== hadEvent || S.activeEvent) {
      renderTopHUD();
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
  renderWorld(now * 0.001, feelStep.worldDt);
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
  skipOnboarding: () => {
    skipOnboarding(S);
    renderTopHUD();
    renderRightOrbs();
    renderBottomUI();
  },
  spawnMicroEvent: () => {
    const ev = spawnManorMicroEvent(S);
    renderTopHUD();
    return ev;
  },
  claimMicroEvent: () => {
    const r = claimManorMicroEvent(S);
    if (r.ok) {
      playFxEvents(r.fx, { silentAudio: true });
      renderTopHUD();
      renderRightOrbs();
    }
    return r;
  },
  craftBouquet: (tokens: string[], wrapStyle: WrapStyle = 'kraft_linen') => {
    const r = craftBouquet(S, tokens, wrapStyle);
    if (r.ok) { flushSave(); renderTopHUD(); renderRightOrbs(); }
    return r;
  },
  breedHybrid: (spA: string, spB: string, lkA?: string, lkB?: string) => {
    const r = breedHybrid(S, spA, spB, lkA, lkB);
    if (r.ok) { flushSave(); renderTopHUD(); renderRightOrbs(); }
    return r;
  },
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
      activeParticles: feel.particleCount,
      activeShearArcs: feel.shearArcCount,
      tintedSpriteCacheSize: tintCache.stats().cachedCount,
      hasAudioCompressor: audio.hasCompressor(),
      streamer: worldStreamer.stats(),
    };
  },
  stats: () => ({
    schemaVersion: S.schemaVersion,
    onboarding: S.onboarding,
    totalPlots: sortedPlotsCache.length,
    harvestedLots: S.harvestedLots.length,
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
if (offlineResult.elapsedSec >= BALANCE.morningReportThresholdSec) {
  V.morningReport = offlineResult.report;
  openModal('morning');
} else if (offlineResult.elapsedSec >= 30) {
  toast(`欢迎回到庄园，已结算离线生长 ${Math.max(1, Math.round(offlineResult.elapsedSec / 60))} 分钟`);
}
requestAnimationFrame(frame);
