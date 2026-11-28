import {
  BASE_SPECIES,
  BUILD_CATALOG,
  getZoneDef,
  hash2,
  PLANT_STAGE_LABELS,
  sunlightToBand,
  ZONES,
} from './catalog';
import type {
  ActionResult,
  BatchActionKind,
  BatchActionResult,
  BuiltKind,
  FxEvent,
  GameStateV5,
  PlantStage,
  PlotCell,
  Season,
  SpeciesDef,
  TimeOfDay,
} from './types';

export const DAY_DURATION_SEC = 180; // 3 real minutes at 1x = 1 full game day
export const MAX_OFFLINE_SEC = 7200; // Cap offline catch-up at 2 hours
const SEASONS: readonly Season[] = ['spring', 'summer', 'autumn', 'winter'];

export function allSpecies(state: GameStateV5): SpeciesDef[] {
  return [...BASE_SPECIES, ...state.hybrids];
}

export function getSpecies(state: GameStateV5, id: string | null): SpeciesDef | null {
  if (!id) return null;
  return allSpecies(state).find((s) => s.id === id) ?? null;
}

export function isZoneUnlocked(state: GameStateV5, zoneId: string): boolean {
  return state.unlocked.includes(zoneId);
}

export function nextExpForLevel(level: number): number {
  return 100 + (Math.max(1, level) - 1) * 40;
}

export function addExp(state: GameStateV5, amount: number, fx: FxEvent[]): number[] {
  const ups: number[] = [];
  state.res.exp += amount;
  while (state.res.exp >= nextExpForLevel(state.res.level)) {
    state.res.exp -= nextExpForLevel(state.res.level);
    state.res.level += 1;
    state.res.coins += 120;
    state.res.petals += 12;
    ups.push(state.res.level);
    fx.push({ kind: 'level_up', level: state.res.level });
  }
  return ups;
}

/** Map 0..1 normalized progress to stages seed..blooming (seeding is reached via bloomElapsedSec) */
export function progressToPlantStage(prog: number): PlantStage {
  if (prog >= 1.0) return 'blooming';
  if (prog >= 0.70) return 'budding';
  if (prog >= 0.40) return 'growing';
  if (prog >= 0.22) return 'seedling';
  if (prog >= 0.10) return 'sprouting';
  return 'seed';
}

/** Compute effective real-time sunlight (0..100) for a plot considering zone, weather & time of day */
export function getEffectiveSunlight(state: GameStateV5, plot: PlotCell): number {
  const zone = getZoneDef(plot.zoneId);
  const base = plot.sunlight ?? zone?.sunlight ?? 80;
  if (zone?.gh) {
    // Glasshouse moderates extreme weather and dusk softly
    const todMult = state.tod === 'evening' ? 0.85 : 1.0;
    return Math.round(Math.max(55, Math.min(95, base * todMult)));
  }
  const weatherMult = state.weather === 'rain' ? 0.78 : 1.0;
  const todMult =
    state.tod === 'noon'
      ? 1.08
      : state.tod === 'golden'
        ? 1.0
        : state.tod === 'morning'
          ? 0.92
          : 0.62;
  return Math.round(Math.max(15, Math.min(100, base * weatherMult * todMult)));
}

export interface EcologyBreakdown {
  moistureFactor: number;
  fertilityFactor: number;
  sunlightFactor: number;
  phFactor: number;
  zoneFactor: number;
  bedFactor: number;
  fertBoost: number;
  totalRate: number;
  sunMatched: boolean;
  phMatched: boolean;
  moistureMatched: boolean;
}

/** Deterministic ecological growth rate breakdown driven by all 4 independent soil metrics */
export function computePlotEcology(
  state: GameStateV5,
  plot: PlotCell,
  sp: SpeciesDef,
): EcologyBreakdown {
  const zone = getZoneDef(plot.zoneId);

  // 1. Moisture suitability
  const [mMin, mMax] = sp.preferredMoisture;
  let moistureFactor = 1.0;
  let moistureMatched = false;
  if (plot.moisture >= mMin && plot.moisture <= mMax) {
    moistureFactor = 1.18;
    moistureMatched = true;
  } else if (plot.moisture < 24) {
    moistureFactor = 0.40;
  } else if (plot.moisture < mMin) {
    moistureFactor = 0.72;
  } else {
    moistureFactor = 0.94; // slightly over-watered
  }

  // 2. Soil fertility (0..100)
  const fertilityFactor = 0.62 + (Math.max(0, Math.min(100, plot.fertility)) / 100) * 0.63; // 0.62 .. 1.25

  // 3. Sunlight suitability (zone baseline + glasshouse versatility)
  const plotBand = sunlightToBand(plot.sunlight);
  let sunlightFactor = 1.0;
  let sunMatched = false;
  if (zone?.gh || plotBand === sp.preferredSun) {
    sunlightFactor = 1.15;
    sunMatched = true;
  } else if (
    (plotBand === 'partial' && (sp.preferredSun === 'full' || sp.preferredSun === 'shade')) ||
    (sp.preferredSun === 'partial' && (plotBand === 'full' || plotBand === 'shade'))
  ) {
    sunlightFactor = 0.92;
  } else {
    sunlightFactor = 0.75; // full sun vs shade mismatch
  }

  // 4. Soil pH suitability
  const [phMin, phMax] = sp.preferredPh;
  let phFactor = 1.0;
  let phMatched = false;
  if (plot.ph >= phMin && plot.ph <= phMax) {
    phFactor = 1.12;
    phMatched = true;
  } else {
    const dist = plot.ph < phMin ? phMin - plot.ph : plot.ph - phMax;
    phFactor = Math.max(0.75, 1.0 - dist * 0.16);
  }

  const zoneFactor = 1 + (zone?.bonus ?? 0);
  const bedFactor =
    plot.built === 'bed_stone' || plot.built === 'bed_wood' || plot.built === 'trellis_arch'
      ? 1.15
      : 1.0;
  const fertBoost = plot.fert ? 1.40 : 1.0;

  // Winter slows outdoor plots slightly, glasshouse is immune
  const seasonFactor = state.season === 'winter' && !zone?.gh ? 0.72 : 1.0;

  const rawRate =
    moistureFactor *
    fertilityFactor *
    sunlightFactor *
    phFactor *
    zoneFactor *
    bedFactor *
    fertBoost *
    seasonFactor;
  const totalRate = Math.max(0.30, Math.min(2.60, rawRate));

  return {
    moistureFactor,
    fertilityFactor,
    sunlightFactor,
    phFactor,
    zoneFactor,
    bedFactor,
    fertBoost,
    totalRate,
    sunMatched,
    phMatched,
    moistureMatched,
  };
}

function appendLog(plot: PlotCell, day: number, text: string): void {
  plot.logs = [...plot.logs.slice(-6), { day, text }];
}

function recomputeStars(plot: PlotCell): void {
  let score = plot.careScore;
  if (plot.fert) score += 16;
  if (plot.pruned) score += 18;
  if (plot.built === 'bed_stone' || plot.zoneId === 'zone_gh_yard' || plot.zoneId === 'zone_gh') {
    score += 10;
  }
  if (score >= 96 && plot.health >= 85) plot.stars = 3;
  else if (score >= 68 && plot.health >= 70) plot.stars = 2;
  else plot.stars = 1;
}

export function clearWilderness(state: GameStateV5, plotId: string): ActionResult {
  const p = state.plots[plotId];
  if (!p || !isZoneUnlocked(state, p.zoneId)) {
    return { ok: false, message: '该区域尚未开放，可在庄园地图扩建', fx: [] };
  }
  if (p.soilState !== 'wilderness') {
    return { ok: false, message: '该地块已完成清理', fx: [] };
  }
  p.soilState = 'cleared';
  p.moisture = Math.max(p.moisture, 48);
  p.fertility = Math.max(p.fertility, 66);
  appendLog(p, state.day, '清理荒草与碎石，露出自然原土。');
  state.res.stone += 1;
  state.res.wood += 1;
  state.stats.clear = (state.stats.clear || 0) + 1;

  // Gentle organic bonus: deterministic chance to discover a wild cosmos seed when clearing grass
  let seedBonusTxt = '';
  const luck = hash2(p.r + state.stats.clear, p.c + state.day, 19);
  if (luck > 0.72) {
    state.seeds.cosmos = (state.seeds.cosmos || 0) + 1;
    seedBonusTxt = ' +1波斯菊种';
  }

  const fx: FxEvent[] = [{ kind: 'clear', plotId: p.id, u: p.u, v: p.v }];
  const levelUps = addExp(state, 6, fx);
  return {
    ok: true,
    message: `清理荒地完成（+1木 +1石${seedBonusTxt}）`,
    fx,
    levelUps,
  };
}

export function tillPlot(state: GameStateV5, plotId: string): ActionResult {
  const p = state.plots[plotId];
  if (!p || !isZoneUnlocked(state, p.zoneId)) {
    return { ok: false, message: '该区域尚未开放，可在庄园地图扩建', fx: [] };
  }
  if (p.built === 'path_cobble') {
    return { ok: false, message: '请先拆除青石小径再开垦', fx: [] };
  }
  if (p.speciesId) {
    return { ok: false, message: '该地块已种植植物', fx: [] };
  }
  const fx: FxEvent[] = [];
  let levelUps: number[] = [];
  if (p.soilState === 'wilderness') {
    const clr = clearWilderness(state, plotId);
    if (!clr.ok) return clr;
    fx.push(...clr.fx);
    levelUps = [...levelUps, ...(clr.levelUps ?? [])];
  }
  if (p.soilState !== 'cleared') {
    return { ok: false, message: '该地块已是松软可种植土地', fx: [] };
  }
  p.soilState = 'tilled';
  p.moisture = Math.max(p.moisture, 62);
  p.fertility = Math.max(p.fertility, 74);
  appendLog(p, state.day, '翻耕整地，形成疏松透气耕垄。');
  state.stats.till = (state.stats.till || 0) + 1;
  fx.push({ kind: 'till', plotId: p.id, u: p.u, v: p.v });
  levelUps.push(...addExp(state, 8, fx));
  return {
    ok: true,
    message: '开垦筑畦完成，现在可以播种了',
    fx,
    levelUps,
  };
}

/** Restore an empty reclaimed meadow plot (`!preTilled`) back to natural sunlit meadow grass */
export function restoreMeadowPlot(state: GameStateV5, plotId: string): ActionResult {
  const p = state.plots[plotId];
  if (!p || !isZoneUnlocked(state, p.zoneId)) {
    return { ok: false, message: '该区域尚未开放', fx: [] };
  }
  if (p.preTilled) {
    return { ok: false, message: '庄园原生木框主花床无需还原草坪', fx: [] };
  }
  if (p.speciesId) {
    return { ok: false, message: '请先采收或移栽该处花卉', fx: [] };
  }
  if (p.built) {
    return { ok: false, message: '请先拆除地块上的设施', fx: [] };
  }
  if (p.soilState === 'wilderness') {
    return { ok: false, message: '该处已是自然草坪', fx: [] };
  }
  p.soilState = 'wilderness';
  p.moisture = 48;
  p.logs = [];
  return {
    ok: true,
    message: '已还原为自然草坪',
    fx: [{ kind: 'restore_grass', plotId: p.id, u: p.u, v: p.v }],
  };
}

/** Strict sowing: requires already tilled soil (never silently bypasses wilderness clearing/tilling) */
export function sowPlot(state: GameStateV5, plotId: string, speciesId: string): ActionResult {
  const p = state.plots[plotId];
  if (!p || !isZoneUnlocked(state, p.zoneId)) {
    return { ok: false, message: '该区域尚未开放', fx: [] };
  }
  if (p.built === 'path_cobble') {
    return { ok: false, message: '青石小径上无法播种', fx: [] };
  }
  if (p.speciesId) {
    return { ok: false, message: '该地块已种植植物', fx: [] };
  }
  if (p.soilState !== 'tilled') {
    return { ok: false, message: '请先清理并开垦土地后再播种', fx: [] };
  }
  const sp = getSpecies(state, speciesId);
  if (!sp) {
    return { ok: false, message: '未知花种', fx: [] };
  }
  if ((state.seeds[speciesId] || 0) <= 0) {
    return { ok: false, message: `「${sp.name}」种子不足，可前往商店补货`, fx: [] };
  }

  state.seeds[speciesId] -= 1;
  p.speciesId = speciesId;
  p.plantStage = 'seed';
  p.prog = 0.02;
  p.bloomElapsedSec = 0;
  p.dayPlanted = state.day;
  p.health = 98;
  p.careScore = 52;
  p.fert = false;
  p.pruned = false;
  p.poll = false;
  p.stars = 1;
  appendLog(p, state.day, `播下「${sp.name}」花种，等待润土发芽。`);

  if (!state.journal[speciesId]) {
    state.journal[speciesId] = { disc: true, day: state.day, count: 0, best: 1 };
  } else if (!state.journal[speciesId].disc) {
    state.journal[speciesId].disc = true;
    state.journal[speciesId].day = state.day;
  }

  state.stats.sow = (state.stats.sow || 0) + 1;
  const fx: FxEvent[] = [{ kind: 'sow', plotId: p.id, u: p.u, v: p.v, speciesId }];
  const levelUps = addExp(state, 6, fx);
  return {
    ok: true,
    message: `已播下 ${sp.name}（种子入土）`,
    fx,
    levelUps,
  };
}

export function waterPlot(state: GameStateV5, plotId: string): ActionResult {
  const p = state.plots[plotId];
  if (!p || !isZoneUnlocked(state, p.zoneId)) {
    return { ok: false, message: '该区域尚未开放', fx: [] };
  }
  if (p.soilState === 'wilderness' || p.built === 'path_cobble') {
    return { ok: false, message: '请先开垦土地再浇水', fx: [] };
  }
  if (p.moisture >= 96) {
    return { ok: false, message: '土壤已十分湿润', fx: [] };
  }
  p.moisture = 100;
  if (p.speciesId) {
    p.health = Math.min(100, p.health + 8);
    p.careScore = Math.min(100, p.careScore + 8);
    recomputeStars(p);
    appendLog(p, state.day, '细心浇水，泥土润泽深沉。');
  }
  state.stats.water = (state.stats.water || 0) + 1;
  const fx: FxEvent[] = [{ kind: 'water', plotId: p.id, u: p.u, v: p.v }];
  const levelUps = addExp(state, 3, fx);
  return {
    ok: true,
    message: '浇水完成，土壤已充分湿润',
    fx,
    levelUps,
  };
}

export function fertilizePlot(state: GameStateV5, plotId: string): ActionResult {
  const p = state.plots[plotId];
  if (!p || !isZoneUnlocked(state, p.zoneId)) {
    return { ok: false, message: '该区域尚未开放', fx: [] };
  }
  if (p.soilState !== 'tilled' || p.built === 'path_cobble') {
    return { ok: false, message: '请先开垦土地后再施肥', fx: [] };
  }
  if (p.fert && p.fertility >= 95) {
    return { ok: false, message: '土壤肥力已充盈', fx: [] };
  }
  if (state.res.fert <= 0) {
    return { ok: false, message: '有机花肥不足，可在商店购入', fx: [] };
  }
  state.res.fert -= 1;
  p.fertility = Math.min(100, p.fertility + 42);
  if (p.speciesId) {
    p.fert = true;
    p.health = Math.min(100, p.health + 10);
    p.careScore = Math.min(100, p.careScore + 12);
    recomputeStars(p);
    appendLog(p, state.day, `施撒有机花肥，肥沃度升至 ${Math.round(p.fertility)}%。`);
  } else {
    appendLog(p, state.day, `提前施底肥，耕地肥沃度升至 ${Math.round(p.fertility)}%。`);
  }
  state.stats.fertilize = (state.stats.fertilize || 0) + 1;
  const fx: FxEvent[] = [{ kind: 'fertilize', plotId: p.id, u: p.u, v: p.v }];
  const levelUps = addExp(state, 6, fx);
  return {
    ok: true,
    message: `施肥成功（肥沃度 ${Math.round(p.fertility)}%）`,
    fx,
    levelUps,
  };
}

export function adjustSoilPh(
  state: GameStateV5,
  plotId: string,
  dir: 'acid' | 'alk',
): ActionResult {
  const p = state.plots[plotId];
  if (!p || !isZoneUnlocked(state, p.zoneId)) {
    return { ok: false, message: '该区域尚未开放', fx: [] };
  }
  if (p.soilState !== 'tilled') {
    return { ok: false, message: '仅已开垦土地可调节酸碱度', fx: [] };
  }
  if (dir === 'acid') {
    if (state.res.acid <= 0) return { ok: false, message: '调酸剂不足', fx: [] };
    if (p.ph <= 5.2) return { ok: false, message: '土壤已达微酸下限', fx: [] };
    state.res.acid -= 1;
    p.ph = Math.max(5.2, +(p.ph - 0.7).toFixed(1));
  } else {
    if (state.res.alk <= 0) return { ok: false, message: '调碱剂不足', fx: [] };
    if (p.ph >= 7.8) return { ok: false, message: '土壤已达微碱上限', fx: [] };
    state.res.alk -= 1;
    p.ph = Math.min(7.8, +(p.ph + 0.7).toFixed(1));
  }
  appendLog(p, state.day, `土壤酸碱度调至 pH ${p.ph.toFixed(1)}。`);
  return {
    ok: true,
    message: `土壤已调至 pH ${p.ph.toFixed(1)}`,
    fx: [{ kind: 'ph', plotId: p.id, u: p.u, v: p.v, dir }],
  };
}

export function prunePlot(state: GameStateV5, plotId: string): ActionResult {
  const p = state.plots[plotId];
  if (!p || !p.speciesId || !p.plantStage) {
    return { ok: false, message: '请点选已种植的花卉', fx: [] };
  }
  if (p.plantStage === 'seed' || p.plantStage === 'sprouting') {
    return { ok: false, message: '幼芽尚未展叶，暂无需修剪', fx: [] };
  }
  if (p.pruned) {
    return { ok: false, message: '枝叶已修剪整齐', fx: [] };
  }
  p.pruned = true;
  p.health = Math.min(100, p.health + 12);
  p.careScore = Math.min(100, p.careScore + 14);
  recomputeStars(p);
  appendLog(p, state.day, '修剪侧枝残叶，株型舒展通透。');
  state.stats.prune = (state.stats.prune || 0) + 1;
  const fx: FxEvent[] = [{ kind: 'prune', plotId: p.id, u: p.u, v: p.v }];
  const levelUps = addExp(state, 8, fx);
  return {
    ok: true,
    message: `修剪完成，预计花品升至 ${'★'.repeat(p.stars)}`,
    fx,
    levelUps,
  };
}

export function pollinatePlot(state: GameStateV5, plotId: string): ActionResult {
  const p = state.plots[plotId];
  if (!p || p.plantStage !== 'blooming') {
    return { ok: false, message: '仅盛花期可人工授粉', fx: [] };
  }
  if (p.poll) {
    return { ok: false, message: '已完成人工授粉', fx: [] };
  }
  p.poll = true;
  appendLog(p, state.day, '人工授粉完成，结种更快且种子丰产。');
  const fx: FxEvent[] = [{ kind: 'pollinate', plotId: p.id, u: p.u, v: p.v }];
  const levelUps = addExp(state, 10, fx);
  return {
    ok: true,
    message: '授粉成功！将加速结种并提升种子产出',
    fx,
    levelUps,
  };
}

/**
 * Harvests either fresh flowers (in `blooming`) OR flower seeds (in `seeding`).
 * Does NOT directly grant coins — player sells flowers in warehouse for a true economy loop!
 */
export function harvestPlot(state: GameStateV5, plotId: string): ActionResult {
  const p = state.plots[plotId];
  if (!p || !p.speciesId || (p.plantStage !== 'blooming' && p.plantStage !== 'seeding')) {
    return { ok: false, message: '尚未进入盛花期或结种期', fx: [] };
  }
  const sp = getSpecies(state, p.speciesId);
  if (!sp) return { ok: false, message: '未知花卉品种', fx: [] };

  const fx: FxEvent[] = [];
  const wasSeeding = p.plantStage === 'seeding';
  const prevPh = p.ph;
  recomputeStars(p);
  const stars = p.stars;

  // Soil fertility depletion upon harvest
  p.fertility = Math.max(10, Math.round(p.fertility - sp.fertilityCost));

  let message = '';
  if (wasSeeding) {
    const [minS, maxS] = sp.seedHarvestYield;
    const bonus = (p.poll ? 1 : 0) + (stars === 3 ? 1 : 0);
    const seedQty = Math.min(maxS + 1, minS + (stars >= 2 ? 1 : 0) + bonus);
    state.seeds[sp.id] = (state.seeds[sp.id] || 0) + seedQty;
    fx.push({ kind: 'harvest_seed', plotId: p.id, u: p.u, v: p.v, speciesId: sp.id, qty: seedQty });
    message = `采收「${sp.name}」花种 ×${seedQty}（已入种子库）`;
  } else {
    const qty = sp.baseFlowerYield + (stars === 3 ? 1 : 0);
    state.harvested[sp.id] = (state.harvested[sp.id] || 0) + qty;
    if (!state.harvestedStars[sp.id]) state.harvestedStars[sp.id] = [0, 0, 0];
    state.harvestedStars[sp.id][stars - 1] += qty;

    let bonusSeedTxt = '';
    if (p.poll) {
      state.seeds[sp.id] = (state.seeds[sp.id] || 0) + 1;
      bonusSeedTxt = ' +1花种';
    }
    state.journal[sp.id] = state.journal[sp.id] || { disc: true, day: state.day, count: 0, best: 1 };
    state.journal[sp.id].count += qty;
    state.journal[sp.id].best = Math.max(state.journal[sp.id].best, stars);

    fx.push({
      kind: 'harvest_flower',
      plotId: p.id,
      u: p.u,
      v: p.v,
      speciesId: sp.id,
      qty,
      stars,
      ph: prevPh,
    });
    message = `采收 ${sp.name} ×${qty}（${'★'.repeat(stars)}）已入仓库${bonusSeedTxt}`;
  }

  // Post-harvest plant lifecycle transition based on species harvestMode
  if (sp.harvestMode === 'perennial') {
    p.plantStage = 'growing';
    p.prog = 0.44;
    p.bloomElapsedSec = 0;
    p.fert = false;
    p.pruned = false;
    p.poll = false;
    p.careScore = 58;
    p.stars = 1;
    appendLog(p, state.day, '多年生植株保留根茎，进入下一轮复花生长。');
  } else {
    p.speciesId = null;
    p.plantStage = null;
    p.prog = 0;
    p.bloomElapsedSec = 0;
    p.fert = false;
    p.pruned = false;
    p.poll = false;
    p.careScore = 50;
    p.stars = 1;
    p.logs = [];
  }

  state.stats.harvest = (state.stats.harvest || 0) + 1;
  const levelUps = addExp(state, 14 + stars * 4, fx);
  return { ok: true, message, fx, levelUps };
}

/** Transplant an existing plant (preserving species, stage, progress & care) to another tilled empty plot */
export function transplantPlot(
  state: GameStateV5,
  sourceId: string,
  targetId: string,
): ActionResult {
  if (sourceId === targetId) {
    return { ok: false, message: '请选择另一块目标空地', fx: [] };
  }
  const src = state.plots[sourceId];
  const dst = state.plots[targetId];
  if (!src || !dst) return { ok: false, message: '地块无效', fx: [] };
  if (!isZoneUnlocked(state, src.zoneId) || !isZoneUnlocked(state, dst.zoneId)) {
    return { ok: false, message: '目标区域尚未开放', fx: [] };
  }
  if (!src.speciesId || !src.plantStage) {
    return { ok: false, message: '源地块没有可移栽的植物', fx: [] };
  }
  if (dst.soilState !== 'tilled' || dst.built === 'path_cobble') {
    return { ok: false, message: '目标地块须为已开垦空地', fx: [] };
  }
  if (dst.speciesId) {
    return { ok: false, message: '目标地块已种植其他植物', fx: [] };
  }

  const sp = getSpecies(state, src.speciesId);
  const movedSpeciesId = src.speciesId;

  dst.speciesId = src.speciesId;
  dst.plantStage = src.plantStage;
  dst.prog = src.prog;
  dst.bloomElapsedSec = src.bloomElapsedSec;
  dst.dayPlanted = src.dayPlanted;
  dst.health = Math.max(60, src.health - 4);
  dst.careScore = src.careScore;
  dst.fert = src.fert;
  dst.pruned = src.pruned;
  dst.poll = src.poll;
  dst.stars = src.stars;
  dst.moisture = Math.max(25, dst.moisture - 10);
  dst.logs = [...src.logs.slice(-5), { day: state.day, text: `移栽至新花床，缓苗适应中。` }];

  src.speciesId = null;
  src.plantStage = null;
  src.prog = 0;
  src.bloomElapsedSec = 0;
  src.fert = false;
  src.pruned = false;
  src.poll = false;
  src.careScore = 50;
  src.stars = 1;
  src.logs = [];

  state.stats.transplant = (state.stats.transplant || 0) + 1;
  const fx: FxEvent[] = [
    { kind: 'transplant', fromPlotId: src.id, toPlotId: dst.id, u: dst.u, v: dst.v, speciesId: movedSpeciesId },
  ];
  const levelUps = addExp(state, 5, fx);
  return {
    ok: true,
    message: `已将「${sp?.name ?? '花卉'}」移栽至新地块`,
    fx,
    levelUps,
  };
}

export function buildOnPlot(
  state: GameStateV5,
  plotId: string,
  kind: BuiltKind,
  rot = 0,
): ActionResult {
  const p = state.plots[plotId];
  if (!p || !isZoneUnlocked(state, p.zoneId)) {
    return { ok: false, message: '该区域尚未开放', fx: [] };
  }
  const item = BUILD_CATALOG.find((x) => x.id === kind);
  if (!item) return { ok: false, message: '未知设施', fx: [] };
  if (p.built === kind) return { ok: false, message: '此处已建造相同设施', fx: [] };
  if (
    state.res.coins < item.coins ||
    state.res.wood < item.wood ||
    state.res.stone < item.stone
  ) {
    return {
      ok: false,
      message: `建材不足（需 ${item.coins}金 ${item.wood}木 ${item.stone}石）`,
      fx: [],
    };
  }
  if ((kind === 'path_cobble' || kind === 'fence_wood') && p.speciesId) {
    return { ok: false, message: '请先采收或移栽该处花卉', fx: [] };
  }
  state.res.coins -= item.coins;
  state.res.wood -= item.wood;
  state.res.stone -= item.stone;
  p.built = kind;
  p.builtRot = rot % 4;
  if (kind === 'path_cobble') {
    p.soilState = 'cleared';
  } else if (item.cat === 'farm' && p.soilState !== 'tilled') {
    p.soilState = 'tilled';
    p.moisture = Math.max(p.moisture, 70);
    p.fertility = Math.max(p.fertility, 80);
  }
  state.stats.build = (state.stats.build || 0) + 1;
  const fx: FxEvent[] = [{ kind: 'build', plotId: p.id, u: p.u, v: p.v, built: kind }];
  const levelUps = addExp(state, 16, fx);
  return { ok: true, message: `已建造「${item.name}」`, fx, levelUps };
}

export function demolishOnPlot(state: GameStateV5, plotId: string): ActionResult {
  const p = state.plots[plotId];
  if (!p || !p.built) return { ok: false, message: '该地块没有可拆除的设施', fx: [] };
  const item = BUILD_CATALOG.find((x) => x.id === p.built);
  p.built = null;
  if (item) {
    state.res.wood += Math.ceil(item.wood * 0.5);
    state.res.stone += Math.ceil(item.stone * 0.5);
  }
  return {
    ok: true,
    message: `已拆除「${item?.name ?? '设施'}」并回收部分建材`,
    fx: [{ kind: 'demolish', plotId: p.id, u: p.u, v: p.v }],
  };
}

/** Batch area management across multiple selected plots */
export function executeBatchAction(
  state: GameStateV5,
  plotIds: string[],
  action: BatchActionKind,
  options?: { speciesId?: string },
): BatchActionResult {
  const fx: FxEvent[] = [];
  const levelUps: number[] = [];
  const affectedPlotIds: string[] = [];
  let succeeded = 0;
  let skipped = 0;
  const consumed = { seeds: 0, fert: 0 };

  for (const id of plotIds) {
    let res: ActionResult;
    if (action === 'clear_till') {
      res = tillPlot(state, id);
    } else if (action === 'sow') {
      const sid = options?.speciesId ?? 'cosmos';
      res = sowPlot(state, id, sid);
      if (res.ok) consumed.seeds += 1;
    } else if (action === 'water') {
      res = waterPlot(state, id);
    } else if (action === 'fertilize') {
      res = fertilizePlot(state, id);
      if (res.ok) consumed.fert += 1;
    } else if (action === 'prune') {
      res = prunePlot(state, id);
    } else {
      res = harvestPlot(state, id);
    }

    if (res.ok) {
      succeeded += 1;
      affectedPlotIds.push(id);
      fx.push(...res.fx);
      if (res.levelUps) levelUps.push(...res.levelUps);
    } else {
      skipped += 1;
    }
  }

  const labels: Record<BatchActionKind, string> = {
    clear_till: '批量开垦',
    sow: '批量播种',
    water: '批量浇水',
    fertilize: '批量施肥',
    prune: '批量修剪',
    harvest: '批量采收',
  };

  if (succeeded === 0) {
    const emptyHint =
      action === 'sow' && options?.speciesId && (state.seeds[options.speciesId] || 0) <= 0
        ? '种子库存不足，请先前往商店补货'
        : action === 'fertilize' && state.res.fert <= 0
          ? '有机花肥不足，请先前往商店补货'
          : `选区内没有可执行「${labels[action]}」的地块`;
    return {
      ok: false,
      message: emptyHint,
      fx,
      succeeded: 0,
      skipped,
      affectedPlotIds,
      consumed,
    };
  }

  return {
    ok: true,
    message: `${labels[action]}完成：处理 ${succeeded} 块土地`,
    fx,
    levelUps,
    succeeded,
    skipped,
    affectedPlotIds,
    consumed,
  };
}

function clockToTod(dayClockSec: number): TimeOfDay {
  const frac = (dayClockSec % DAY_DURATION_SEC) / DAY_DURATION_SEC;
  if (frac < 0.22) return 'morning';
  if (frac < 0.52) return 'noon';
  if (frac < 0.80) return 'golden';
  return 'evening';
}

/** Deterministic time & ecological simulation step */
export function tickSimulation(state: GameStateV5, dtSec: number): FxEvent[] {
  if (dtSec <= 0) return [];
  const step = dtSec * state.scale;
  const fx: FxEvent[] = [];

  // Advance continuous day clock -> auto TOD & day/season rollover
  state.dayClockSec += step;
  while (state.dayClockSec >= DAY_DURATION_SEC) {
    state.dayClockSec -= DAY_DURATION_SEC;
    state.day += 1;
    state.season = SEASONS[Math.floor((state.day - 1) / 14) % 4];
    // Deterministic natural weather shift on new day
    const wRoll = hash2(state.day, 17, 3);
    state.weather = wRoll > 0.78 ? 'rain' : 'sunny';
  }
  state.tod = clockToTod(state.dayClockSec);

  for (const p of Object.values(state.plots)) {
    if (!isZoneUnlocked(state, p.zoneId)) continue;
    if (p.soilState === 'wilderness' || p.built === 'path_cobble') continue;

    // 1. Moisture evolution
    if (state.weather === 'rain') {
      p.moisture = Math.min(100, p.moisture + step * 1.6);
    } else {
      const evap = p.speciesId ? 0.22 : 0.06;
      p.moisture = Math.max(12, p.moisture - step * evap);
    }

    // 2. Natural fallow fertility recovery on empty tilled soil
    if (!p.speciesId && p.soilState === 'tilled' && p.fertility < 68) {
      p.fertility = Math.min(68, p.fertility + step * 0.14);
    }

    // 3. Plant growth & 7-stage lifecycle progression
    if (!p.speciesId || !p.plantStage) continue;
    const sp = getSpecies(state, p.speciesId);
    if (!sp) continue;

    const eco = computePlotEcology(state, p, sp);

    // Health & careScore update gently over time
    if (p.moisture < 24) {
      p.health = Math.max(40, p.health - step * 0.25);
    } else if (eco.moistureMatched && p.fertility >= 55) {
      p.health = Math.min(100, p.health + step * 0.18);
    }

    const matchBonus =
      (eco.moistureMatched ? 1 : 0) +
      (eco.sunMatched ? 1 : 0) +
      (eco.phMatched ? 1 : 0) +
      (p.fertility >= 70 ? 1 : 0);
    if (matchBonus >= 2) {
      p.careScore = Math.min(100, p.careScore + step * 0.18 * matchBonus);
    }

    if (p.plantStage === 'seeding') {
      continue;
    }

    if (p.plantStage === 'blooming') {
      const speedMult = p.poll ? 2.0 : 1.0;
      p.bloomElapsedSec += step * speedMult;
      if (p.bloomElapsedSec >= sp.bloomToSeedSec) {
        p.plantStage = 'seeding';
        recomputeStars(p);
        appendLog(p, state.day, `花朵成熟结种，可采收「${sp.name}」种子。`);
        fx.push({ kind: 'seeding', plotId: p.id, u: p.u, v: p.v, speciesId: sp.id });
      }
      continue;
    }

    const prevStage = p.plantStage;
    p.prog = Math.min(1.0, p.prog + (step * eco.totalRate) / sp.dur);
    const nextStage = progressToPlantStage(p.prog);
    p.plantStage = nextStage;

    if (nextStage !== prevStage) {
      recomputeStars(p);
      if (nextStage === 'sprouting') {
        appendLog(p, state.day, `「${sp.name}」破土发芽，露出嫩绿芽尖。`);
        fx.push({ kind: 'sprout', plotId: p.id, u: p.u, v: p.v, speciesId: sp.id });
      } else if (nextStage === 'blooming') {
        appendLog(p, state.day, `「${sp.name}」迎来盛花期（${'★'.repeat(p.stars)}）！`);
        fx.push({ kind: 'bloom', plotId: p.id, u: p.u, v: p.v, speciesId: sp.id });
      }
    }
  }

  return fx;
}

/** Manual "进入下一天" fast-forward button */
export function advanceNextDay(state: GameStateV5): ActionResult {
  const fx: FxEvent[] = [];
  state.day += 1;
  state.dayClockSec = DAY_DURATION_SEC * 0.56; // start in golden afternoon
  state.tod = 'golden';
  state.season = SEASONS[Math.floor((state.day - 1) / 14) % 4];
  state.res.wood += 3;
  state.res.stone += 3;

  // Simulate half a day of ecological growth smoothly
  const savedScale = state.scale;
  state.scale = 1;
  const subStep = 12;
  for (let t = 0; t < 48; t += subStep) {
    fx.push(...tickSimulation(state, subStep));
  }
  state.scale = savedScale;

  return {
    ok: true,
    message: `迎来第 ${state.day} 日（+3木 +3石，庄园花卉自然生长）`,
    fx,
  };
}

/** Bounded offline progress catch-up when returning to the game */
export function applyOfflineProgress(
  state: GameStateV5,
  nowMs: number,
  maxCapSec = MAX_OFFLINE_SEC,
): { elapsedSec: number; fx: FxEvent[] } {
  const rawElapsed = Math.max(0, (nowMs - (state.lastSavedAt || nowMs)) / 1000);
  const clamped = Math.min(maxCapSec, rawElapsed);
  if (clamped < 2) return { elapsedSec: 0, fx: [] };

  const fx: FxEvent[] = [];
  const savedScale = state.scale;
  state.scale = 1; // offline ticks run at 1x real-world pace
  let remaining = clamped;
  while (remaining > 0) {
    const chunk = Math.min(15, remaining);
    fx.push(...tickSimulation(state, chunk));
    remaining -= chunk;
  }
  state.scale = savedScale;
  state.lastSavedAt = nowMs;
  return { elapsedSec: clamped, fx };
}

/** Helper summary for contextual UI */
export function describePlotStatus(state: GameStateV5, plot: PlotCell): string {
  if (plot.speciesId && plot.plantStage) {
    const sp = getSpecies(state, plot.speciesId);
    const st = PLANT_STAGE_LABELS[plot.plantStage];
    const pct =
      plot.plantStage === 'blooming' || plot.plantStage === 'seeding'
        ? ''
        : ` ${Math.round(plot.prog * 100)}%`;
    return `${sp?.name ?? '花卉'} · ${st}${pct}`;
  }
  if (plot.built === 'path_cobble') return '青石小径';
  if (plot.soilState === 'wilderness') return '未开垦草地';
  if (plot.soilState === 'cleared') return '已清理原土';
  return '已开垦沃土';
}

export function getUnlockedZoneCount(state: GameStateV5): { open: number; total: number } {
  let open = 0;
  let total = 0;
  for (const z of ZONES) {
    for (const p of Object.values(state.plots)) {
      if (p.zoneId === z.id) {
        total++;
        if (isZoneUnlocked(state, z.id)) open++;
      }
    }
  }
  return { open, total };
}
