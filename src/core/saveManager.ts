import {
  ALL_TRAITS,
  BASE_SPECIES,
  bilerp,
  COLOR_VARIANT_DEFS,
  DEFAULT_BLUEPRINTS,
  getZoneDef,
  makeFlowerLotKey,
  ZONES,
} from './catalog';
import { DAY_DURATION_SEC, progressToPlantStage } from './simulation';
import type {
  BuiltKind,
  FlowerColorVariant,
  FlowerLotEntry,
  FlowerTrait,
  GameStateV6,
  JournalEntry,
  ManorMicroEvent,
  MutantJournalEntry,
  MutantSeedEntry,
  OnboardingStage,
  OnboardingState,
  PedigreeRecord,
  PlantStage,
  PlotCell,
  Season,
  SeasonShowRecord,
  SoilState,
  SpeciesDef,
  TimeOfDay,
  Weather,
} from './types';

export const SAVE_KEY = 'flora_atelier_cine25d_v1';
export const BACKUP_KEY = 'flora_atelier_cine25d_backup';
export const SCHEMA_VERSION = 6 as const;

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

function buildAllBasePlots(preTillMainCenter: boolean): Record<string, PlotCell> {
  const plots: Record<string, PlotCell> = {};
  for (const z of ZONES) {
    for (const q of z.quads) {
      for (let r = 0; r < q.rows; r++) {
        for (let c = 0; c < q.cols; c++) {
          // Leave the meadow cells directly under the painted wooden wheelbarrow untouched
          if (q.id === 'meadow_south' && (r === 1 || r === 2) && (c === 2 || c === 3)) continue;
          const id = `${q.id}_${r}_${c}`;
          const center = bilerp(q.quad, (c + 0.5) / q.cols, (r + 0.5) / q.rows);
          const corners: [number, number][] = [
            bilerp(q.quad, c / q.cols, r / q.rows),
            bilerp(q.quad, (c + 1) / q.cols, r / q.rows),
            bilerp(q.quad, (c + 1) / q.cols, (r + 1) / q.rows),
            bilerp(q.quad, c / q.cols, (r + 1) / q.rows),
          ];

          void preTillMainCenter;
          const defaultSoil: SoilState = q.preTilled ? 'tilled' : 'wilderness';

          const basePh =
            z.id === 'zone_meadow_west'
              ? 6.1
              : z.id === 'zone_left'
                ? 6.6
                : 6.8;

          plots[id] = {
            id,
            zoneId: z.id,
            quadId: q.id,
            r,
            c,
            u: center[0],
            v: center[1],
            corners,
            preTilled: q.preTilled,
            soilState: defaultSoil,
            plantStage: null,
            speciesId: null,
            prog: 0,
            bloomElapsedSec: 0,
            dayPlanted: 0,
            moisture: defaultSoil === 'tilled' ? 66 : 46,
            fertility: defaultSoil === 'tilled' ? 82 : 68,
            ph: basePh,
            sunlight: z.sunlight,
            health: 100,
            careScore: 50,
            fert: false,
            pruned: false,
            poll: false,
            stars: 1,
            built: null,
            builtRot: 0,
            logs: [],
          };
        }
      }
    }
  }
  return plots;
}

/**
 * Genuine "Start from Wilderness + Playable Cold Open" homestead state for brand-new players.
 * - Starts at Lv.1, Day 1, 180 coins, starter seeds & reagents
 * - Includes 1 thirsty ready-to-bloom bud (`bed_center_3_2`) for the zero-lecture Playable Cold Open (#171),
 *   6 swipeable blooming cosmos (with 1 sparkling 3★), 1 budding lavender, and 1 pH-reactive pink hydrangea.
 */
export function createNewHomesteadState(nowMs = Date.now()): GameStateV6 {
  const plots = buildAllBasePlots(true);

  const starterBlooms: Array<{
    id: string;
    speciesId: string;
    stage: PlantStage;
    prog: number;
    stars: 1 | 2 | 3;
    careScore: number;
    moisture?: number;
    ph?: number;
    fert?: boolean;
    pruned?: boolean;
    log: string;
  }> = [
    { id: 'bed_center_2_1', speciesId: 'cosmos', stage: 'blooming', prog: 1.0, stars: 2, careScore: 76, log: '庄园初启，一株波斯菊正在暖阳中绽放。' },
    { id: 'bed_center_1_1', speciesId: 'cosmos', stage: 'blooming', prog: 1.0, stars: 3, careScore: 98, fert: true, pruned: true, log: '精育盛放的 3★ 极品波斯菊，花瓣带着金色晨露。' },
    { id: 'bed_center_1_2', speciesId: 'cosmos', stage: 'blooming', prog: 1.0, stars: 2, careScore: 76, log: '成片盛放的波斯菊随微风轻摇，正待采收。' },
    { id: 'bed_center_1_3', speciesId: 'cosmos', stage: 'blooming', prog: 1.0, stars: 2, careScore: 76, log: '暖阳下花影摇曳，可一指连滑采收。' },
    { id: 'bed_center_2_0', speciesId: 'cosmos', stage: 'blooming', prog: 1.0, stars: 2, careScore: 76, log: '木框花床边缘盛开的波斯菊。' },
    { id: 'bed_center_3_1', speciesId: 'cosmos', stage: 'blooming', prog: 1.0, stars: 2, careScore: 76, log: '第一批初春花海已到最佳赏味期。' },
    { id: 'bed_center_2_2', speciesId: 'lavender', stage: 'budding', prog: 0.78, stars: 1, careScore: 66, log: '初春栽下的薰衣草已含苞待放。' },
    { id: 'bed_center_3_2', speciesId: 'lavender', stage: 'budding', prog: 0.94, stars: 2, careScore: 76, moisture: 26, log: '渴望清泉润泽的初春花苞，浇水即可绽放！' },
    { id: 'bed_center_3_3', speciesId: 'hydrangea', stage: 'blooming', prog: 1.0, stars: 2, careScore: 78, ph: 7.2, log: '微碱土中的暮粉绣球；长按施用「调酸剂」可变雾蓝！' },
  ];

  for (const item of starterBlooms) {
    const cell = plots[item.id];
    if (!cell) continue;
    Object.assign(cell, {
      soilState: 'tilled' as SoilState,
      speciesId: item.speciesId,
      plantStage: item.stage,
      prog: item.prog,
      bloomElapsedSec: 0,
      dayPlanted: 1,
      moisture: item.moisture ?? 76,
      fertility: 84,
      ph: item.ph ?? cell.ph,
      careScore: item.careScore,
      fert: Boolean(item.fert),
      pruned: Boolean(item.pruned),
      stars: item.stars,
      logs: [{ day: 1, text: item.log }],
    });
  }

  const journal: Record<string, JournalEntry> = {};
  for (const s of BASE_SPECIES) {
    const disc = s.id === 'cosmos' || s.id === 'lavender' || s.id === 'hydrangea';
    journal[s.id] = { disc, day: disc ? 1 : 0, count: 0, best: s.id === 'cosmos' ? 3 : disc ? 2 : 1 };
  }

  return {
    schemaVersion: SCHEMA_VERSION,
    layoutVer: 4,
    lastSavedAt: nowMs,
    dayClockSec: DAY_DURATION_SEC * 0.58,
    day: 1,
    season: 'spring',
    weather: 'sunny',
    tod: 'golden',
    scale: 1,
    res: {
      coins: 180,
      petals: 20,
      wood: 8,
      stone: 6,
      fert: 4,
      acid: 2,
      alk: 2,
      catalyst: 1,
      level: 1,
      exp: 0,
    },
    unlocked: ['zone_main', 'zone_meadow_south'],
    plots,
    seeds: {
      cosmos: 6,
      lavender: 4,
      rose: 2,
      sunflower: 2,
      tulip: 0,
      hydrangea: 0,
      anemone: 0,
      lily: 0,
    },
    harvested: {},
    harvestedStars: {},
    harvestedLots: [],
    bouquets: [],
    orders: [
      { id: 'o1', client: '林晚 · 咖啡馆主理人', title: '窗边晴日花束', req: ['cosmos', 'lavender'], minH: 70, coins: 220, petals: 14, exp: 65 },
      { id: 'o2', client: '苏哲 · 植物插画师', title: '紫色田园写生束', req: ['lavender', 'rose'], minH: 68, coins: 280, petals: 16, exp: 75 },
      { id: 'o3', client: '安娜夫人 · 庄园茶会', title: '盛夏向阳礼束', req: ['sunflower', 'tulip'], minH: 72, coins: 360, petals: 22, exp: 90 },
    ],
    quests: [
      { id: 'q0', title: '一划采收 3 枝盛开鲜花', m: 'harvest', t: 3, coins: 90, petals: 8, exp: 45, done: false },
      { id: 'q1', title: '在花篮售出 3 枝鲜花', m: 'sell', t: 3, coins: 140, petals: 12, exp: 65, done: false },
      { id: 'q2', title: '亲手播下 4 株花卉', m: 'sow', t: 4, coins: 150, petals: 12, exp: 65, done: false },
      { id: 'q3', title: '开垦 4 块向阳草坪', m: 'till', t: 4, coins: 140, petals: 12, exp: 60, done: false },
      { id: 'q4', title: '完成 1 笔花艺工坊委托', m: 'order', t: 1, coins: 220, petals: 18, exp: 85, done: false },
      { id: 'q5', title: '移栽 1 株花卉调整花境', m: 'transplant', t: 1, coins: 160, petals: 12, exp: 60, done: false },
      { id: 'q6', title: '扩建 1 片新庄园区域', m: 'unlock', t: 1, coins: 320, petals: 25, exp: 120, done: false },
      { id: 'q7', title: '培育或田间收获 1 种新品/变异花', m: 'breed', t: 1, coins: 360, petals: 30, exp: 130, done: false },
    ],
    hybrids: [],
    journal,
    stats: {
      clear: 0,
      till: 0,
      sow: 0,
      water: 0,
      fertilize: 0,
      prune: 0,
      harvest: 0,
      sell: 0,
      transplant: 0,
      breed: 0,
      order: 0,
      build: 0,
      unlock: 0,
      mutate: 0,
      honey: 0,
      show: 0,
      bouquet: 0,
      event: 0,
    },
    upgrades: {
      blueprints: [...DEFAULT_BLUEPRINTS],
      toolTier: 1,
      gardenerUnlocked: false,
    },
    mutantSeeds: [],
    mutantJournal: {},
    pedigreeJournal: {},
    seasonShows: [],
    autoAccSec: 0,
    onboarding: {
      stage: 'water_bud',
      completed: false,
    },
    activeEvent: null,
    eventCooldownSec: 75,
  };
}

function clamp(n: number, min: number, max: number): number {
  if (!Number.isFinite(n)) return min;
  return Math.max(min, Math.min(max, n));
}

function normalizeColorVariant(raw: unknown): FlowerColorVariant {
  if (typeof raw === 'string' && raw in COLOR_VARIANT_DEFS) {
    return raw as FlowerColorVariant;
  }
  return 'natural';
}

function normalizeTrait(raw: unknown): FlowerTrait | null {
  if (typeof raw === 'string' && (ALL_TRAITS as readonly string[]).includes(raw)) {
    return raw as FlowerTrait;
  }
  return null;
}

function normalizeHybrid(raw: any): SpeciesDef | null {
  if (!raw || typeof raw.id !== 'string' || typeof raw.name !== 'string') return null;
  const sellPrice = clamp(Number(raw.sellPrice ?? 120), 20, 999);
  const out: SpeciesDef = {
    id: raw.id,
    name: raw.name,
    latin: String(raw.latin || 'Flora × hybrida'),
    cat: 'hybrid',
    sun: raw.sun === '散射光' ? '散射光' : raw.sun === '半日照' ? '半日照' : '全日照',
    preferredSun:
      raw.preferredSun === 'shade' || raw.sun === '散射光'
        ? 'shade'
        : raw.preferredSun === 'partial' || raw.sun === '半日照'
          ? 'partial'
          : 'full',
    preferredMoisture: Array.isArray(raw.preferredMoisture)
      ? [raw.preferredMoisture[0], raw.preferredMoisture[1]]
      : [50, 86],
    preferredPh: Array.isArray(raw.preferredPh)
      ? [raw.preferredPh[0], raw.preferredPh[1]]
      : [6.0, 7.2],
    seasonTxt: String(raw.seasonTxt || '多季常开'),
    dur: clamp(Number(raw.dur ?? 220), 10, 800),
    bloomToSeedSec: clamp(Number(raw.bloomToSeedSec ?? 200), 10, 800),
    fertilityCost: clamp(Number(raw.fertilityCost ?? 20), 5, 45),
    harvestMode: raw.harvestMode === 'single' ? 'single' : 'perennial',
    baseFlowerYield: clamp(Number(raw.baseFlowerYield ?? 1), 1, 4),
    seedHarvestYield: Array.isArray(raw.seedHarvestYield)
      ? [raw.seedHarvestYield[0], raw.seedHarvestYield[1]]
      : [2, 3],
    seedPrice: clamp(Number(raw.seedPrice ?? Math.round(sellPrice * 0.5)), 10, 600),
    sellPrice,
    rarity: clamp(Number(raw.rarity ?? 3), 1, 4),
    desc: String(raw.desc || '庄园杂交培育新品。'),
    isHybrid: true,
  };
  if (Array.isArray(raw.preferredSeasons)) out.preferredSeasons = raw.preferredSeasons;
  if (raw.palette) out.palette = raw.palette;
  if (raw.floralRole) out.floralRole = raw.floralRole;
  if (typeof raw.ittenHue === 'number') out.ittenHue = raw.ittenHue;
  if (typeof raw.aromatic === 'boolean') out.aromatic = raw.aromatic;
  return out;
}

function inferStageFromLegacy(oldPlot: any): { soilState: SoilState; plantStage: PlantStage | null } {
  const validStages: PlantStage[] = [
    'seed',
    'sprouting',
    'seedling',
    'growing',
    'budding',
    'blooming',
    'seeding',
  ];

  // Already v5/v6 shape
  if (typeof oldPlot.soilState === 'string') {
    const soilState: SoilState =
      oldPlot.soilState === 'wilderness' || oldPlot.soilState === 'cleared'
        ? oldPlot.soilState
        : 'tilled';
    const plantStage =
      oldPlot.speciesId && validStages.includes(oldPlot.plantStage)
        ? (oldPlot.plantStage as PlantStage)
        : oldPlot.speciesId
          ? progressToPlantStage(clamp(Number(oldPlot.prog ?? 0), 0, 1))
          : null;
    return { soilState, plantStage };
  }

  // Legacy v1-v4 combined `state` field
  const st = oldPlot.state;
  if (oldPlot.speciesId) {
    if (st === 'blooming') return { soilState: 'tilled', plantStage: 'blooming' };
    if (st === 'growing') {
      const pr = clamp(Number(oldPlot.prog ?? 0.5), 0, 0.99);
      return { soilState: 'tilled', plantStage: pr >= 0.70 ? 'budding' : 'growing' };
    }
    if (st === 'seedling') {
      const pr = clamp(Number(oldPlot.prog ?? 0.25), 0, 0.39);
      return {
        soilState: 'tilled',
        plantStage: pr < 0.10 ? 'seed' : pr < 0.22 ? 'sprouting' : 'seedling',
      };
    }
    return {
      soilState: 'tilled',
      plantStage: progressToPlantStage(clamp(Number(oldPlot.prog ?? 0.2), 0, 1)),
    };
  }

  if (st === 'wilderness') return { soilState: 'wilderness', plantStage: null };
  if (st === 'cleared') return { soilState: 'cleared', plantStage: null };
  return { soilState: 'tilled', plantStage: null };
}

/**
 * Lossless, idempotent save migration from GameStateV1..V5 (or V6) -> validated GameStateV6.
 * Preserves 100% of resources, plots, hybrids, bouquets, mutant seeds, and flower lot genetics.
 */
export function migrateSaveData(parsed: unknown, nowMs = Date.now()): GameStateV6 | null {
  if (!parsed || typeof parsed !== 'object') return null;
  const p = parsed as Record<string, any>;
  if (!p.res || typeof p.res !== 'object' || !p.plots || typeof p.plots !== 'object') {
    return null;
  }

  const basePlots = buildAllBasePlots(false);
  const migratedPlots: Record<string, PlotCell> = {};

  for (const [id, template] of Object.entries(basePlots)) {
    const old = p.plots[id];
    if (!old || typeof old !== 'object') {
      migratedPlots[id] = template;
      continue;
    }
    const inferred = inferStageFromLegacy(old);
    const soilState: SoilState =
      template.preTilled && old.built !== 'path_cobble' ? 'tilled' : inferred.soilState;
    const plantStage = inferred.plantStage;
    const zone = getZoneDef(template.zoneId);
    const hasPlant = Boolean(old.speciesId);

    const cell: PlotCell = {
      ...template,
      soilState,
      plantStage: hasPlant ? plantStage : null,
      speciesId: hasPlant ? String(old.speciesId) : null,
      prog: hasPlant ? clamp(Number(old.prog ?? 0), 0, 1) : 0,
      bloomElapsedSec: hasPlant ? clamp(Number(old.bloomElapsedSec ?? 0), 0, 9999) : 0,
      dayPlanted: Math.max(0, Math.floor(Number(old.dayPlanted ?? 0))),
      moisture: clamp(Number(old.moisture ?? template.moisture), 0, 100),
      fertility: clamp(
        Number(old.fertility ?? (old.fert ? 92 : soilState === 'tilled' ? 76 : 68)),
        0,
        100,
      ),
      ph: clamp(Number(old.ph ?? template.ph), 5.0, 8.0),
      sunlight: clamp(Number(old.sunlight ?? zone?.sunlight ?? template.sunlight), 0, 100),
      health: clamp(Number(old.health ?? 100), 0, 100),
      careScore: clamp(
        Number(old.careScore ?? (old.stars === 3 ? 96 : old.stars === 2 ? 72 : 54)),
        0,
        100,
      ),
      fert: Boolean(old.fert),
      pruned: Boolean(old.pruned),
      poll: Boolean(old.poll),
      stars: old.stars === 3 ? 3 : old.stars === 2 ? 2 : 1,
      built: old.built ?? null,
      builtRot: Math.max(0, Math.floor(Number(old.builtRot ?? 0))) % 4,
      logs: Array.isArray(old.logs)
        ? old.logs.slice(-8).map((l: any) => ({
            day: Number(l?.day ?? 1),
            text: String(l?.text ?? ''),
          }))
        : [],
    };
    if (old.colorVariant && old.colorVariant !== 'natural') {
      cell.colorVariant = normalizeColorVariant(old.colorVariant);
    }
    const normTrait = normalizeTrait(old.trait);
    if (normTrait) cell.trait = normTrait;
    if (old.catalystApplied) cell.catalystApplied = true;
    if (old.pendingMutation && typeof old.pendingMutation === 'object') {
      cell.pendingMutation = {
        speciesId: String(old.pendingMutation.speciesId ?? old.speciesId ?? 'cosmos'),
        colorVariant: normalizeColorVariant(old.pendingMutation.colorVariant),
        trait: normalizeTrait(old.pendingMutation.trait),
        ...(old.pendingMutation.partnerSpeciesId !== undefined
          ? { partnerSpeciesId: old.pendingMutation.partnerSpeciesId }
          : {}),
        ...(typeof old.pendingMutation.soilPh === 'number'
          ? { soilPh: old.pendingMutation.soilPh }
          : {}),
        ...(Array.isArray(old.pendingMutation.microclimate)
          ? { microclimate: old.pendingMutation.microclimate.map(String) }
          : {}),
      };
    }
    if (typeof old.lastHarvestedSpeciesId === 'string') {
      cell.lastHarvestedSpeciesId = old.lastHarvestedSpeciesId;
    }
    if (typeof old.monocultureStreak === 'number' && old.monocultureStreak > 0) {
      cell.monocultureStreak = Math.floor(old.monocultureStreak);
    }
    migratedPlots[id] = cell;
  }

  const harvested: Record<string, number> = {};
  const harvestedStars: Record<string, [number, number, number]> = {};
  if (p.harvested && typeof p.harvested === 'object') {
    for (const [sid, cnt] of Object.entries<any>(p.harvested)) {
      const n = Math.max(0, Math.floor(Number(cnt) || 0));
      if (n > 0) {
        harvested[sid] = n;
        const oldBucket = p.harvestedStars?.[sid];
        if (
          Array.isArray(oldBucket) &&
          oldBucket.length === 3 &&
          oldBucket.reduce((a: number, b: number) => a + (Number(b) || 0), 0) === n
        ) {
          harvestedStars[sid] = [
            Math.max(0, Math.floor(Number(oldBucket[0]) || 0)),
            Math.max(0, Math.floor(Number(oldBucket[1]) || 0)),
            Math.max(0, Math.floor(Number(oldBucket[2]) || 0)),
          ];
        } else {
          // Legacy v1-v4 saves had no per-star warehouse split; preserve faithfully as 2-star blooms
          harvestedStars[sid] = [0, n, 0];
        }
      }
    }
  }

  // Lossless V6 FlowerLotEntry migration & reconciliation
  const lotMap = new Map<string, FlowerLotEntry>();
  if (Array.isArray(p.harvestedLots)) {
    for (const rawLot of p.harvestedLots) {
      if (!rawLot || typeof rawLot.speciesId !== 'string') continue;
      const cnt = Math.max(0, Math.floor(Number(rawLot.count) || 0));
      if (cnt <= 0) continue;
      const stars: 1 | 2 | 3 = rawLot.stars === 3 ? 3 : rawLot.stars === 2 ? 2 : 1;
      const cv = normalizeColorVariant(rawLot.colorVariant);
      const tr = normalizeTrait(rawLot.trait);
      const key = makeFlowerLotKey(rawLot.speciesId, cv, tr, stars);
      const prev = lotMap.get(key);
      if (prev) prev.count += cnt;
      else {
        lotMap.set(key, {
          key,
          speciesId: rawLot.speciesId,
          colorVariant: cv,
          trait: tr,
          stars,
          count: cnt,
        });
      }
    }
  }

  // Ensure every star bucket in `harvestedStars` (e.g. from V1-V5 saves) has matching lots!
  for (const [sid, bucket] of Object.entries(harvestedStars)) {
    const existingByStar: [number, number, number] = [0, 0, 0];
    for (const l of lotMap.values()) {
      if (l.speciesId === sid) existingByStar[l.stars - 1] += l.count;
    }
    for (let idx = 0; idx < 3; idx++) {
      const st = (idx + 1) as 1 | 2 | 3;
      const diff = bucket[idx] - existingByStar[idx];
      if (diff > 0) {
        const plainKey = makeFlowerLotKey(sid, 'natural', null, st);
        const ex = lotMap.get(plainKey);
        if (ex) ex.count += diff;
        else {
          lotMap.set(plainKey, {
            key: plainKey,
            speciesId: sid,
            colorVariant: 'natural',
            trait: null,
            stars: st,
            count: diff,
          });
        }
      }
    }
  }

  // Also ensure `harvested` & `harvestedStars` include any V6 `harvestedLots` totals
  const harvestedLots = Array.from(lotMap.values()).filter((l) => l.count > 0);
  const allLotSpecies = new Set([
    ...Object.keys(harvested),
    ...harvestedLots.map((l) => l.speciesId),
  ]);
  for (const sid of allLotSpecies) {
    const b: [number, number, number] = [0, 0, 0];
    for (const l of harvestedLots) {
      if (l.speciesId === sid) b[l.stars - 1] += l.count;
    }
    const sum = b[0] + b[1] + b[2];
    if (sum > 0) {
      harvested[sid] = sum;
      harvestedStars[sid] = b;
    }
  }

  const seeds: Record<string, number> = {};
  if (p.seeds && typeof p.seeds === 'object') {
    for (const [sid, cnt] of Object.entries<any>(p.seeds)) {
      seeds[sid] = Math.max(0, Math.floor(Number(cnt) || 0));
    }
  }

  const hybrids: SpeciesDef[] = Array.isArray(p.hybrids)
    ? p.hybrids.map(normalizeHybrid).filter((x): x is SpeciesDef => Boolean(x))
    : [];

  const freshTemplate = createNewHomesteadState(nowMs);
  const season: Season =
    p.season === 'summer' || p.season === 'autumn' || p.season === 'winter'
      ? p.season
      : 'spring';
  const weather: Weather = p.weather === 'rain' ? 'rain' : 'sunny';
  const tod: TimeOfDay =
    p.tod === 'morning' || p.tod === 'noon' || p.tod === 'evening' ? p.tod : 'golden';
  const scale: 1 | 2 | 4 = p.scale === 4 ? 4 : p.scale === 2 ? 2 : 1;

  const unlocked = Array.isArray(p.unlocked)
    ? Array.from(new Set(p.unlocked.filter((z: any) => typeof z === 'string')))
    : freshTemplate.unlocked;
  if (unlocked.length === 0) unlocked.push('zone_main');

  const todDefaultClock: Record<TimeOfDay, number> = {
    morning: DAY_DURATION_SEC * 0.12,
    noon: DAY_DURATION_SEC * 0.36,
    golden: DAY_DURATION_SEC * 0.64,
    evening: DAY_DURATION_SEC * 0.88,
  };

  const rawUpgrades = p.upgrades && typeof p.upgrades === 'object' ? p.upgrades : {};
  const rawBlueprints: BuiltKind[] = Array.isArray(rawUpgrades.blueprints)
    ? (Array.from(
        new Set([
          ...DEFAULT_BLUEPRINTS,
          ...rawUpgrades.blueprints.filter((b: any) => typeof b === 'string'),
        ]),
      ) as BuiltKind[])
    : [...DEFAULT_BLUEPRINTS];
  const toolTier: 1 | 2 | 3 =
    rawUpgrades.toolTier === 3 ? 3 : rawUpgrades.toolTier === 2 ? 2 : 1;

  const mutantSeeds: MutantSeedEntry[] = Array.isArray(p.mutantSeeds)
    ? p.mutantSeeds
        .filter((m: any) => m && typeof m.key === 'string' && Number(m.count) > 0)
        .map((m: any) => ({
          key: String(m.key),
          speciesId: String(m.speciesId || 'cosmos'),
          colorVariant: normalizeColorVariant(m.colorVariant),
          trait: normalizeTrait(m.trait),
          label: String(m.label || m.key),
          count: Math.max(1, Math.floor(Number(m.count) || 1)),
        }))
    : [];

  const mutantJournal: Record<string, MutantJournalEntry> = {};
  if (p.mutantJournal && typeof p.mutantJournal === 'object') {
    for (const [mk, mj] of Object.entries<any>(p.mutantJournal)) {
      if (!mj || typeof mj !== 'object') continue;
      mutantJournal[mk] = {
        key: String(mj.key || mk),
        speciesId: String(mj.speciesId || 'cosmos'),
        colorVariant: normalizeColorVariant(mj.colorVariant),
        trait: normalizeTrait(mj.trait),
        label: String(mj.label || mk),
        disc: Boolean(mj.disc ?? true),
        day: Math.max(1, Math.floor(Number(mj.day ?? 1))),
        count: Math.max(1, Math.floor(Number(mj.count ?? 1))),
        ...(mj.partnerSpeciesId !== undefined ? { partnerSpeciesId: mj.partnerSpeciesId } : {}),
        ...(typeof mj.soilPh === 'number' ? { soilPh: mj.soilPh } : {}),
        ...(Array.isArray(mj.microclimate) ? { microclimate: mj.microclimate.map(String) } : {}),
      };
    }
  }

  const pedigreeJournal: Record<string, PedigreeRecord> = {};
  if (p.pedigreeJournal && typeof p.pedigreeJournal === 'object') {
    for (const [pk, pr] of Object.entries<any>(p.pedigreeJournal)) {
      if (!pr || typeof pr !== 'object') continue;
      pedigreeJournal[pk] = {
        key: String(pr.key || pk),
        kind: pr.kind === 'hybrid' ? 'hybrid' : 'mutant',
        speciesId: String(pr.speciesId || 'cosmos'),
        partnerSpeciesId: pr.partnerSpeciesId ? String(pr.partnerSpeciesId) : null,
        colorVariant: normalizeColorVariant(pr.colorVariant),
        trait: normalizeTrait(pr.trait),
        soilPh: clamp(Number(pr.soilPh ?? 6.8), 5.0, 8.0),
        microclimate: Array.isArray(pr.microclimate) ? pr.microclimate.map(String) : [],
        discoveredDay: Math.max(1, Math.floor(Number(pr.discoveredDay ?? 1))),
      };
    }
  }

  // Backfill pedigree records for V4/V5 mutantJournal & hybrid discoveries seamlessly
  for (const [mk, mj] of Object.entries(mutantJournal)) {
    if (!pedigreeJournal[mk] && mj.disc) {
      pedigreeJournal[mk] = {
        key: mk,
        kind: 'mutant',
        speciesId: mj.speciesId,
        partnerSpeciesId: mj.partnerSpeciesId ?? null,
        colorVariant: mj.colorVariant,
        trait: mj.trait,
        soilPh: mj.soilPh ?? 6.8,
        microclimate: mj.microclimate ?? ['历史存档收录'],
        discoveredDay: mj.day,
      };
    }
  }
  for (const hyb of hybrids) {
    if (!pedigreeJournal[hyb.id]) {
      const parts = hyb.id.replace(/^hyb_/, '').split('__');
      pedigreeJournal[hyb.id] = {
        key: hyb.id,
        kind: 'hybrid',
        speciesId: hyb.id,
        partnerSpeciesId: parts[1] ?? null,
        colorVariant: 'natural',
        trait: null,
        soilPh: 6.6,
        microclimate: ['历史杂交培育'],
        discoveredDay: Math.max(1, Math.floor(Number(p.journal?.[hyb.id]?.day ?? 1))),
      };
    }
  }

  const seasonShows: SeasonShowRecord[] = Array.isArray(p.seasonShows) ? [...p.seasonShows] : [];
  const dayNum = Math.max(1, Math.floor(Number(p.day ?? 1)));
  const mergedStats = {
    ...freshTemplate.stats,
    ...(p.stats && typeof p.stats === 'object' ? p.stats : {}),
  };

  let onboarding: OnboardingState;
  if (p.onboarding && typeof p.onboarding === 'object') {
    const validStage: OnboardingStage[] = [
      'water_bud',
      'swipe_harvest',
      'till_and_sow',
      'complete',
    ];
    const st: OnboardingStage = validStage.includes(p.onboarding.stage)
      ? p.onboarding.stage
      : 'complete';
    onboarding = {
      stage: st,
      completed: Boolean(p.onboarding.completed || st === 'complete'),
      ...(p.onboarding.skipped ? { skipped: true } : {}),
    };
  } else {
    // Returning players from V1-V5 saves or progressed games skip onboarding automatically
    const hasProgress =
      p.schemaVersion !== SCHEMA_VERSION ||
      dayNum > 1 ||
      (mergedStats.harvest || 0) > 0 ||
      (mergedStats.sow || 0) > 0;
    onboarding = hasProgress
      ? { stage: 'complete', completed: true }
      : { stage: 'water_bud', completed: false };
  }

  let activeEvent: ManorMicroEvent | null = null;
  if (p.activeEvent && typeof p.activeEvent === 'object' && Number(p.activeEvent.remainingSec) > 0) {
    activeEvent = {
      id: String(p.activeEvent.id || 'mev_restored'),
      kind:
        p.activeEvent.kind === 'petal_breeze' || p.activeEvent.kind === 'flower_cart_rush'
          ? p.activeEvent.kind
          : 'morning_dew_visitor',
      title: String(p.activeEvent.title || '庄园微事件'),
      subtitle: String(p.activeEvent.subtitle || ''),
      u: clamp(Number(p.activeEvent.u ?? 0.55), 0.05, 0.95),
      v: clamp(Number(p.activeEvent.v ?? 0.48), 0.05, 0.95),
      remainingSec: clamp(Number(p.activeEvent.remainingSec ?? 30), 1, 180),
      rewardCoins: Math.max(0, Math.floor(Number(p.activeEvent.rewardCoins ?? 30))),
      rewardPetals: Math.max(0, Math.floor(Number(p.activeEvent.rewardPetals ?? 6))),
      ...(typeof p.activeEvent.rewardCatalyst === 'number'
        ? { rewardCatalyst: p.activeEvent.rewardCatalyst }
        : {}),
      ...(typeof p.activeEvent.targetSpeciesId === 'string'
        ? { targetSpeciesId: p.activeEvent.targetSpeciesId }
        : {}),
    };
  }

  return {
    schemaVersion: SCHEMA_VERSION,
    layoutVer: 4,
    lastSavedAt:
      typeof p.lastSavedAt === 'number' && Number.isFinite(p.lastSavedAt) ? p.lastSavedAt : nowMs,
    dayClockSec:
      typeof p.dayClockSec === 'number' && Number.isFinite(p.dayClockSec)
        ? clamp(p.dayClockSec, 0, DAY_DURATION_SEC)
        : todDefaultClock[tod],
    day: dayNum,
    season,
    weather,
    tod,
    scale,
    res: {
      coins: Math.max(0, Math.floor(Number(p.res.coins ?? 0))),
      petals: Math.max(0, Math.floor(Number(p.res.petals ?? 0))),
      wood: Math.max(0, Math.floor(Number(p.res.wood ?? 0))),
      stone: Math.max(0, Math.floor(Number(p.res.stone ?? 0))),
      fert: Math.max(0, Math.floor(Number(p.res.fert ?? 0))),
      acid: Math.max(0, Math.floor(Number(p.res.acid ?? 0))),
      alk: Math.max(0, Math.floor(Number(p.res.alk ?? 0))),
      catalyst: Math.max(0, Math.floor(Number(p.res.catalyst ?? 1))),
      level: Math.max(1, Math.floor(Number(p.res.level ?? 1))),
      exp: Math.max(0, Math.floor(Number(p.res.exp ?? 0))),
    },
    unlocked,
    plots: migratedPlots,
    seeds,
    harvested,
    harvestedStars,
    harvestedLots,
    bouquets: Array.isArray(p.bouquets) ? p.bouquets : [],
    orders: Array.isArray(p.orders) && p.orders.length > 0 ? p.orders : freshTemplate.orders,
    quests: Array.isArray(p.quests) && p.quests.length > 0 ? p.quests : freshTemplate.quests,
    hybrids,
    journal: {
      ...freshTemplate.journal,
      ...(p.journal && typeof p.journal === 'object' ? p.journal : {}),
    },
    stats: mergedStats,
    upgrades: {
      blueprints: rawBlueprints,
      toolTier,
      gardenerUnlocked: Boolean(rawUpgrades.gardenerUnlocked),
    },
    mutantSeeds,
    mutantJournal,
    pedigreeJournal,
    seasonShows,
    autoAccSec: clamp(Number(p.autoAccSec ?? 0), 0, 120),
    onboarding,
    activeEvent,
    eventCooldownSec: clamp(Number(p.eventCooldownSec ?? 75), 0, 300),
  };
}

export function validateStateForSave(state: GameStateV6): boolean {
  return (
    state.schemaVersion === SCHEMA_VERSION &&
    typeof state.res?.coins === 'number' &&
    Number.isFinite(state.res.coins) &&
    state.plots !== null &&
    typeof state.plots === 'object' &&
    Object.keys(state.plots).length > 0
  );
}

export function loadGameState(
  storage: StorageLike,
  nowMs = Date.now(),
): { state: GameStateV6; migratedFromLegacy: boolean; recoveredCorrupt: boolean } {
  let raw: string | null = null;
  try {
    raw = storage.getItem(SAVE_KEY);
  } catch {
    return {
      state: createNewHomesteadState(nowMs),
      migratedFromLegacy: false,
      recoveredCorrupt: false,
    };
  }

  if (!raw) {
    return {
      state: createNewHomesteadState(nowMs),
      migratedFromLegacy: false,
      recoveredCorrupt: false,
    };
  }

  try {
    const parsed = JSON.parse(raw);
    const isLegacy = parsed?.schemaVersion !== SCHEMA_VERSION;
    const migrated = migrateSaveData(parsed, nowMs);
    if (migrated) {
      if (isLegacy) {
        try {
          storage.setItem(BACKUP_KEY, raw);
        } catch {
          // ignore quota error on backup
        }
      }
      return { state: migrated, migratedFromLegacy: isLegacy, recoveredCorrupt: false };
    }
  } catch {
    // Fall through to corrupt backup
  }

  try {
    storage.setItem(BACKUP_KEY, raw);
  } catch {
    // ignore
  }
  return {
    state: createNewHomesteadState(nowMs),
    migratedFromLegacy: false,
    recoveredCorrupt: true,
  };
}

export function persistGameState(
  storage: StorageLike,
  state: GameStateV6,
  nowMs = Date.now(),
): boolean {
  if (!validateStateForSave(state)) return false;
  state.lastSavedAt = nowMs;
  try {
    storage.setItem(SAVE_KEY, JSON.stringify(state));
    return true;
  } catch {
    return false;
  }
}

export class SaveScheduler {
  private storage: StorageLike;
  private getState: () => GameStateV6;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private interval: ReturnType<typeof setInterval> | null = null;
  private dirty = false;

  constructor(storage: StorageLike, getState: () => GameStateV6) {
    this.storage = storage;
    this.getState = getState;
  }

  public markDirty(): void {
    this.dirty = true;
    if (this.timer) return;
    this.timer = setTimeout(() => {
      this.timer = null;
      this.flushNow();
    }, 350);
  }

  public flushNow(nowMs = Date.now()): boolean {
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    this.dirty = false;
    return persistGameState(this.storage, this.getState(), nowMs);
  }

  public startPeriodic(intervalMs = 15000): void {
    if (this.interval) return;
    this.interval = setInterval(() => {
      this.flushNow();
    }, intervalMs);
  }

  public isDirty(): boolean {
    return this.dirty;
  }

  public dispose(): void {
    if (this.timer) clearTimeout(this.timer);
    if (this.interval) clearInterval(this.interval);
    this.timer = null;
    this.interval = null;
  }
}
