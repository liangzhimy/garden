import { BALANCE } from './balance';
import {
  BASE_SPECIES,
  BUILD_CATALOG,
  FLOWER_TRAIT_DEFS,
  formatMutantLabel,
  getZoneDef,
  hash2,
  makeFlowerLotKey,
  makeMutantKey,
  PLANT_STAGE_LABELS,
  sunlightToBand,
  ZONES,
} from './catalog';
import { mixHashU01, rollMendelianFieldMutation } from './genetics';
import type {
  ActionResult,
  BatchActionKind,
  BatchActionResult,
  BuiltKind,
  FlowerColorVariant,
  FlowerTrait,
  FxEvent,
  GameStateV5,
  ManorMicroEvent,
  ManorMicroEventKind,
  OfflineReport,
  PendingMutation,
  PlantStage,
  PlotCell,
  Season,
  SeasonShowInfo,
  SpeciesDef,
  TimeOfDay,
  Weather,
  WeatherForecastItem,
} from './types';

export const DAY_DURATION_SEC = BALANCE.dayDurationSec; // 3 real minutes at 1x = 1 full game day
export const MAX_OFFLINE_SEC = BALANCE.maxOfflineSec; // Cap offline catch-up at 2 hours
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

export function isPlotPlantableBuilding(built: BuiltKind | null): boolean {
  return (
    built === null ||
    built === 'bed_stone' ||
    built === 'bed_wood' ||
    built === 'trellis_arch'
  );
}

export interface NearbyFacilitiesInfo {
  hasSprinkler: boolean;
  hasComposter: boolean;
  hasBeehive: boolean;
  hasLantern: boolean;
  adjacentDifferentBlooms: PlotCell[];
  adjacentMutantBlooms: PlotCell[];
}

/** O(9) grid lookup for 3x3 automation facility coverage and 4-neighbor cross-breeding blooms */
export function getNearbyFacilities(state: GameStateV5, plot: PlotCell): NearbyFacilitiesInfo {
  let hasSprinkler = false;
  let hasComposter = false;
  let hasBeehive = false;
  let hasLantern = false;
  const adjacentDifferentBlooms: PlotCell[] = [];
  const adjacentMutantBlooms: PlotCell[] = [];

  for (let dr = -1; dr <= 1; dr++) {
    for (let dc = -1; dc <= 1; dc++) {
      const nb = state.plots[`${plot.quadId}_${plot.r + dr}_${plot.c + dc}`];
      if (!nb || !isZoneUnlocked(state, nb.zoneId)) continue;
      if (nb.built === 'sprinkler') hasSprinkler = true;
      else if (nb.built === 'composter') hasComposter = true;
      else if (nb.built === 'beehive') hasBeehive = true;
      else if (nb.built === 'lantern') hasLantern = true;

      if (
        Math.abs(dr) + Math.abs(dc) === 1 &&
        nb.speciesId &&
        plot.speciesId &&
        (nb.plantStage === 'blooming' || nb.plantStage === 'seeding')
      ) {
        if (nb.speciesId !== plot.speciesId) {
          adjacentDifferentBlooms.push(nb);
        }
        if ((nb.colorVariant && nb.colorVariant !== 'natural') || nb.trait) {
          adjacentMutantBlooms.push(nb);
        }
      }
    }
  }
  return {
    hasSprinkler,
    hasComposter,
    hasBeehive,
    hasLantern,
    adjacentDifferentBlooms,
    adjacentMutantBlooms,
  };
}

export function isSpeciesInSeason(state: GameStateV5, sp: SpeciesDef): boolean {
  if (!sp.preferredSeasons || sp.preferredSeasons.length === 0) return true;
  return sp.preferredSeasons.includes(state.season);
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

/** Compute effective real-time sunlight (0..100) for a plot considering zone, lantern 3x3, weather & time of day */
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
  let eff = Math.round(Math.max(15, Math.min(100, base * weatherMult * todMult)));
  const nearby = getNearbyFacilities(state, plot);
  if (nearby.hasLantern) {
    eff = Math.max(eff, BALANCE.automation.lanternMinSunlight);
  }
  return eff;
}

export interface EcologyBreakdown {
  moistureFactor: number;
  fertilityFactor: number;
  sunlightFactor: number;
  phFactor: number;
  zoneFactor: number;
  bedFactor: number;
  fertBoost: number;
  seasonFactor: number;
  totalRate: number;
  sunMatched: boolean;
  phMatched: boolean;
  moistureMatched: boolean;
  inSeason: boolean;
}

/** Deterministic ecological growth rate breakdown driven by all 4 independent soil metrics + season + facilities */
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
  // Differentiated bed roles: stone=care+fertility save, trellis=2x shrub yield, wood=pH lock
  const bedFactor =
    plot.built === 'trellis_arch'
      ? 1.12
      : plot.built === 'bed_stone'
        ? 1.08
        : plot.built === 'bed_wood'
          ? 1.05
          : 1.0;
  const fertBoost = plot.fert ? 1.40 : 1.0;

  // Real seasonal affinity (gentle off-season slowdown outdoors; glasshouse thrives year-round!)
  const inSeason = isSpeciesInSeason(state, sp);
  let seasonFactor = 1.0;
  if (zone?.gh) {
    seasonFactor = 1.15;
  } else if (inSeason) {
    seasonFactor = BALANCE.seasons.inSeasonGrowthMult;
  } else {
    seasonFactor = state.season === 'winter' ? 0.70 : BALANCE.seasons.offSeasonOutdoorMult;
  }

  // Agronomic crop rotation bonus vs continuous monoculture soil fatigue (Sakurai #245)
  let rotationFactor = 1.0;
  if (plot.lastHarvestedSpeciesId) {
    if (plot.lastHarvestedSpeciesId !== sp.id) {
      rotationFactor = BALANCE.seasons.rotationGrowthBonus;
    } else if ((plot.monocultureStreak || 0) >= BALANCE.seasons.monocultureThreshold) {
      rotationFactor = BALANCE.seasons.monocultureGrowthMult;
    }
  }

  const rawRate =
    moistureFactor *
    fertilityFactor *
    sunlightFactor *
    phFactor *
    zoneFactor *
    bedFactor *
    fertBoost *
    seasonFactor *
    rotationFactor;
  const totalRate = Math.max(0.30, Math.min(2.85, rawRate));

  return {
    moistureFactor,
    fertilityFactor,
    sunlightFactor,
    phFactor,
    zoneFactor,
    bedFactor,
    fertBoost,
    seasonFactor,
    totalRate,
    sunMatched,
    phMatched,
    moistureMatched,
    inSeason,
  };
}

function appendLog(plot: PlotCell, day: number, text: string): void {
  plot.logs = [...plot.logs.slice(-6), { day, text }];
}

/** Deposit harvested fresh flowers into V6 genetic lot inventory while syncing aggregate maps */
export function depositFlowerLot(
  state: GameStateV5,
  speciesId: string,
  colorVariant: FlowerColorVariant,
  trait: FlowerTrait | null,
  stars: 1 | 2 | 3,
  qty: number,
): void {
  if (qty <= 0) return;
  state.harvested[speciesId] = (state.harvested[speciesId] || 0) + qty;
  if (!state.harvestedStars[speciesId]) state.harvestedStars[speciesId] = [0, 0, 0];
  state.harvestedStars[speciesId][stars - 1] += qty;

  if (!Array.isArray(state.harvestedLots)) state.harvestedLots = [];
  const key = makeFlowerLotKey(speciesId, colorVariant, trait, stars);
  const existing = state.harvestedLots.find((l) => l.key === key);
  if (existing) {
    existing.count += qty;
  } else {
    state.harvestedLots.push({
      key,
      speciesId,
      colorVariant,
      trait,
      stars,
      count: qty,
    });
  }
}

/** One-click skip for Playable Cold Open (Sakurai #178: always skippable without friction) */
export function skipOnboarding(state: GameStateV5): ActionResult {
  state.onboarding = { stage: 'complete', completed: true, skipped: true };
  return { ok: true, message: '已展开全部庄园功能台', fx: [] };
}

function advanceOnboardingProgress(
  state: GameStateV5,
  kind: 'water' | 'harvest' | 'till_or_sow',
): void {
  if (!state.onboarding || state.onboarding.completed) return;
  if (kind === 'water' && state.onboarding.stage === 'water_bud') {
    state.onboarding.stage = 'swipe_harvest';
  } else if (
    kind === 'harvest' &&
    (state.onboarding.stage === 'water_bud' || state.onboarding.stage === 'swipe_harvest') &&
    (state.stats.harvest || 0) >= 2
  ) {
    state.onboarding.stage = 'till_and_sow';
  } else if (
    kind === 'till_or_sow' &&
    (state.onboarding.stage === 'till_and_sow' ||
      (state.stats.sow || 0) + (state.stats.till || 0) >= 2)
  ) {
    state.onboarding.stage = 'complete';
    state.onboarding.completed = true;
  }
}

function recomputeStars(plot: PlotCell, state?: GameStateV5): void {
  let score = plot.careScore;
  if (plot.fert) score += 16;
  if (plot.pruned) score += 18;
  if (plot.built === 'bed_stone') score += BALANCE.automation.stoneBedCareBonus;
  if (plot.zoneId === 'zone_gh_yard' || plot.zoneId === 'zone_gh') score += 10;
  if (plot.lastHarvestedSpeciesId && plot.speciesId && plot.lastHarvestedSpeciesId !== plot.speciesId) {
    score += BALANCE.seasons.rotationCareBonus;
  }
  if (state) {
    const tier = state.upgrades?.toolTier ?? 1;
    if (tier >= 2) score += 8;
    if (tier >= 3) score += 8;
    const sp = getSpecies(state, plot.speciesId);
    if (sp && isSpeciesInSeason(state, sp)) score += BALANCE.seasons.inSeasonCareBonus;
  }
  if ((plot.colorVariant && plot.colorVariant !== 'natural') || plot.trait) {
    score += 18;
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
  advanceOnboardingProgress(state, 'till_or_sow');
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
  if (!isPlotPlantableBuilding(p.built)) {
    return { ok: false, message: '该设施地块上无法播种', fx: [] };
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
  p.colorVariant = 'natural';
  p.trait = null;
  p.catalystApplied = false;
  p.pendingMutation = null;
  appendLog(p, state.day, `播下「${sp.name}」花种，等待润土发芽。`);

  if (!state.journal[speciesId]) {
    state.journal[speciesId] = { disc: true, day: state.day, count: 0, best: 1 };
  } else if (!state.journal[speciesId].disc) {
    state.journal[speciesId].disc = true;
    state.journal[speciesId].day = state.day;
  }

  state.stats.sow = (state.stats.sow || 0) + 1;
  advanceOnboardingProgress(state, 'till_or_sow');
  const fx: FxEvent[] = [{ kind: 'sow', plotId: p.id, u: p.u, v: p.v, speciesId }];
  const levelUps = addExp(state, 6, fx);
  return {
    ok: true,
    message: `已播下 ${sp.name}（种子入土）`,
    fx,
    levelUps,
  };
}

/** Sow a discovered genetically mutated seed (preserving colorVariant + rare trait) */
export function sowMutantSeed(state: GameStateV5, plotId: string, mutantKey: string): ActionResult {
  const p = state.plots[plotId];
  if (!p || !isZoneUnlocked(state, p.zoneId)) {
    return { ok: false, message: '该区域尚未开放', fx: [] };
  }
  if (!isPlotPlantableBuilding(p.built)) {
    return { ok: false, message: '该设施地块上无法播种', fx: [] };
  }
  if (p.speciesId) {
    return { ok: false, message: '该地块已种植植物', fx: [] };
  }
  if (p.soilState !== 'tilled') {
    return { ok: false, message: '请先清理并开垦土地后再播种', fx: [] };
  }
  const idx = state.mutantSeeds.findIndex((m) => m.key === mutantKey && m.count > 0);
  if (idx === -1) {
    return { ok: false, message: '该变异花种库存不足', fx: [] };
  }
  const entry = state.mutantSeeds[idx];
  const sp = getSpecies(state, entry.speciesId);
  if (!sp) return { ok: false, message: '未知花卉品种', fx: [] };

  entry.count -= 1;
  if (entry.count <= 0) state.mutantSeeds.splice(idx, 1);

  p.speciesId = entry.speciesId;
  p.plantStage = 'seed';
  p.prog = 0.02;
  p.bloomElapsedSec = 0;
  p.dayPlanted = state.day;
  p.health = 100;
  p.careScore = 62;
  p.fert = false;
  p.pruned = false;
  p.poll = false;
  p.colorVariant = entry.colorVariant;
  p.trait = entry.trait;
  p.catalystApplied = false;
  p.pendingMutation = null;
  recomputeStars(p, state);
  appendLog(p, state.day, `播下稀有变异种「${entry.label}」！`);

  state.stats.sow = (state.stats.sow || 0) + 1;
  advanceOnboardingProgress(state, 'till_or_sow');
  const fx: FxEvent[] = [{ kind: 'sow', plotId: p.id, u: p.u, v: p.v, speciesId: entry.speciesId }];
  const levelUps = addExp(state, 10, fx);
  return {
    ok: true,
    message: `已播下变异种「${entry.label}」`,
    fx,
    levelUps,
  };
}

export function waterPlot(state: GameStateV5, plotId: string): ActionResult {
  const p = state.plots[plotId];
  if (!p || !isZoneUnlocked(state, p.zoneId)) {
    return { ok: false, message: '该区域尚未开放', fx: [] };
  }
  if (p.soilState === 'wilderness' || !isPlotPlantableBuilding(p.built)) {
    return { ok: false, message: '请先开垦土地再浇水', fx: [] };
  }
  if (p.moisture >= 96) {
    return { ok: false, message: '土壤已十分湿润', fx: [] };
  }
  const wasColdOpenBud =
    state.onboarding &&
    !state.onboarding.completed &&
    state.onboarding.stage === 'water_bud' &&
    p.id === 'bed_center_3_2' &&
    p.plantStage === 'budding' &&
    p.prog >= 0.90;

  p.moisture = 100;
  const fx: FxEvent[] = [{ kind: 'water', plotId: p.id, u: p.u, v: p.v }];
  if (p.speciesId) {
    p.health = Math.min(100, p.health + 8);
    p.careScore = Math.min(100, p.careScore + 8);
    if (wasColdOpenBud) {
      p.prog = 1.0;
      p.plantStage = 'blooming';
      recomputeStars(p, state);
      appendLog(p, state.day, '清泉润泽，含苞花穗应声绽放！');
      fx.push({ kind: 'bloom', plotId: p.id, u: p.u, v: p.v, speciesId: p.speciesId });
    } else {
      recomputeStars(p, state);
      appendLog(p, state.day, '细心浇水，泥土润泽深沉。');
    }
  }

  // Tool Tier 3 (黄金花匠套): splash hydrates orthogonal tilled neighbors!
  let splashed = 0;
  if ((state.upgrades?.toolTier ?? 1) >= 3) {
    const dirs = [[-1, 0], [1, 0], [0, -1], [0, 1]];
    for (const [dr, dc] of dirs) {
      const nb = state.plots[`${p.quadId}_${p.r + dr}_${p.c + dc}`];
      if (!nb || !isZoneUnlocked(state, nb.zoneId) || nb.soilState === 'wilderness' || !isPlotPlantableBuilding(nb.built)) continue;
      if (nb.moisture < 95) {
        nb.moisture = Math.min(100, nb.moisture + 38);
        splashed++;
        fx.push({ kind: 'water', plotId: nb.id, u: nb.u, v: nb.v });
      }
    }
  }

  state.stats.water = (state.stats.water || 0) + 1;
  advanceOnboardingProgress(state, 'water');
  const levelUps = addExp(state, 3, fx);
  return {
    ok: true,
    message: wasColdOpenBud
      ? '清泉润泽！首株花苞欢欣盛放，单指滑过花丛即可连收'
      : splashed > 0
        ? `黄金洒水完成，并润泽邻近 ${splashed} 格土壤`
        : '浇水完成，土壤已充分湿润',
    fx,
    levelUps,
  };
}

export function fertilizePlot(state: GameStateV5, plotId: string): ActionResult {
  const p = state.plots[plotId];
  if (!p || !isZoneUnlocked(state, p.zoneId)) {
    return { ok: false, message: '该区域尚未开放', fx: [] };
  }
  if (p.soilState !== 'tilled' || !isPlotPlantableBuilding(p.built)) {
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
    recomputeStars(p, state);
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

/** Apply Petal-crafted Gene Catalyst Dew to boost field cross-breeding mutation rate (+35%) */
export function applyCatalyst(state: GameStateV5, plotId: string): ActionResult {
  const p = state.plots[plotId];
  if (!p || !p.speciesId || !p.plantStage) {
    return { ok: false, message: '请对已种植的花卉施用基因催化露', fx: [] };
  }
  if (p.plantStage === 'seeding') {
    return { ok: false, message: '花朵已结种，请留待下一轮花期施用', fx: [] };
  }
  if (p.catalystApplied) {
    return { ok: false, message: '该植株已浸润基因催化露', fx: [] };
  }
  if ((state.res.catalyst || 0) <= 0) {
    return { ok: false, message: '基因催化露不足，可在花瓣工坊兑换', fx: [] };
  }
  state.res.catalyst = (state.res.catalyst || 0) - 1;
  p.catalystApplied = true;
  if (p.plantStage === 'blooming') p.poll = true;
  appendLog(p, state.day, '滴入基因催化露，结种时田间变异概率大幅提升！');
  const fx: FxEvent[] = [{ kind: 'catalyst', plotId: p.id, u: p.u, v: p.v }];
  const levelUps = addExp(state, 10, fx);
  return {
    ok: true,
    message: '基因催化成功！结种期将大幅提升稀有变异率',
    fx,
    levelUps,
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
  recomputeStars(p, state);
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
  appendLog(p, state.day, '人工授粉完成，结种更快且可能触发邻株田间杂交。');
  const fx: FxEvent[] = [{ kind: 'pollinate', plotId: p.id, u: p.u, v: p.v }];
  const levelUps = addExp(state, 10, fx);
  return {
    ok: true,
    message: '授粉成功！将加速结种并开启田间变异机会',
    fx,
    levelUps,
  };
}

/**
 * Harvests either fresh flowers (in `blooming`) OR flower seeds / mutant seeds (in `seeding`).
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
  const prevTrait = p.trait ?? null;
  const prevColor = p.colorVariant ?? 'natural';
  const pendingMut = p.pendingMutation ?? null;
  recomputeStars(p, state);
  const stars = p.stars;

  // Differentiated bed_stone: halves harvest soil fertility depletion!
  const nextStreak = p.lastHarvestedSpeciesId === sp.id ? (p.monocultureStreak || 0) + 1 : 1;
  const monoExtra =
    nextStreak >= BALANCE.seasons.monocultureThreshold
      ? BALANCE.seasons.monocultureExtraFertCost
      : 0;
  const baseFertCost =
    p.built === 'bed_stone'
      ? Math.round(sp.fertilityCost * BALANCE.automation.stoneBedFertilityCostMult)
      : sp.fertilityCost;
  p.fertility = Math.max(10, Math.round(p.fertility - baseFertCost - monoExtra));
  p.lastHarvestedSpeciesId = sp.id;
  p.monocultureStreak = nextStreak;

  let message = '';
  let extraExp = 0;

  if (wasSeeding) {
    const [minS, maxS] = sp.seedHarvestYield;
    const bonus = (p.poll ? 1 : 0) + (stars === 3 ? 1 : 0);
    const seedQty = Math.min(maxS + 1, minS + (stars >= 2 ? 1 : 0) + bonus);
    state.seeds[sp.id] = (state.seeds[sp.id] || 0) + seedQty;

    let mutantLabel: string | undefined;
    let firstDiscovery = false;
    if (pendingMut) {
      const mSp = getSpecies(state, pendingMut.speciesId) ?? sp;
      const mKey = makeMutantKey(mSp.id, pendingMut.colorVariant, pendingMut.trait);
      mutantLabel = formatMutantLabel(mSp.name, pendingMut.colorVariant, pendingMut.trait);
      const existing = state.mutantSeeds.find((m) => m.key === mKey);
      const mQty = p.catalystApplied ? 2 : 1;
      if (existing) {
        existing.count += mQty;
      } else {
        state.mutantSeeds.unshift({
          key: mKey,
          speciesId: mSp.id,
          colorVariant: pendingMut.colorVariant,
          trait: pendingMut.trait,
          label: mutantLabel,
          count: mQty,
        });
      }
      if (!state.mutantJournal[mKey]) {
        firstDiscovery = true;
        state.mutantJournal[mKey] = {
          key: mKey,
          speciesId: mSp.id,
          colorVariant: pendingMut.colorVariant,
          trait: pendingMut.trait,
          label: mutantLabel,
          disc: true,
          day: state.day,
          count: mQty,
          partnerSpeciesId: pendingMut.partnerSpeciesId ?? null,
          soilPh: pendingMut.soilPh ?? prevPh,
          microclimate: pendingMut.microclimate ?? [],
        };
        state.res.petals += BALANCE.genetics.firstDiscoveryPetals;
        extraExp += BALANCE.genetics.firstDiscoveryExp;
      } else {
        state.mutantJournal[mKey].count += mQty;
      }
      if (!state.pedigreeJournal) state.pedigreeJournal = {};
      if (!state.pedigreeJournal[mKey]) {
        state.pedigreeJournal[mKey] = {
          key: mKey,
          kind: 'mutant',
          speciesId: mSp.id,
          partnerSpeciesId: pendingMut.partnerSpeciesId ?? null,
          colorVariant: pendingMut.colorVariant,
          trait: pendingMut.trait,
          soilPh: pendingMut.soilPh ?? prevPh,
          microclimate: pendingMut.microclimate ?? [],
          discoveredDay: state.day,
        };
      }
      state.stats.mutate = (state.stats.mutate || 0) + 1;
      state.stats.breed = (state.stats.breed || 0) + 1;
      message = firstDiscovery
        ? `✦ 发现新变异种「${mutantLabel}」×${mQty}！首次收录 +${BALANCE.genetics.firstDiscoveryPetals}瓣`
        : `采收变异种「${mutantLabel}」×${mQty} + 常规种 ×${seedQty}`;
    } else {
      message = `采收「${sp.name}」花种 ×${seedQty}（已入种子库）`;
    }

    fx.push({
      kind: 'harvest_seed',
      plotId: p.id,
      u: p.u,
      v: p.v,
      speciesId: sp.id,
      qty: seedQty,
      mutantLabel,
      firstDiscovery,
    });
  } else {
    let baseYield = sp.baseFlowerYield;
    // Differentiated trellis_arch: 2x yield for shrub/hybrid climbing blooms!
    if (p.built === 'trellis_arch' && (sp.cat === 'shrub' || sp.cat === 'hybrid')) {
      baseYield *= BALANCE.automation.trellisYieldMultiplier;
    }
    const traitExtra = prevTrait ? FLOWER_TRAIT_DEFS[prevTrait].extraYield : 0;
    const zone = getZoneDef(p.zoneId);
    const offSeasonGhBonus = zone?.gh && !isSpeciesInSeason(state, sp) ? 1 : 0;
    const qty = baseYield + (stars === 3 ? 1 : 0) + traitExtra + offSeasonGhBonus;

    // Deposit full genetic lineage (colorVariant + trait + stars) into V6 warehouse!
    depositFlowerLot(state, sp.id, prevColor, prevTrait, stars, qty);

    let bonusSeedTxt = '';
    if (p.poll) {
      state.seeds[sp.id] = (state.seeds[sp.id] || 0) + 1;
      bonusSeedTxt = ' +1花种';
    }
    // Mutated flowers award extra rare Petals upon harvest!
    let petalBonusTxt = '';
    if (prevColor !== 'natural' || prevTrait) {
      const bonusPetals = (prevColor !== 'natural' ? 3 : 0) + (prevTrait ? 4 : 0);
      state.res.petals += bonusPetals;
      petalBonusTxt = ` +${bonusPetals}瓣`;
    }

    state.journal[sp.id] = state.journal[sp.id] || { disc: true, day: state.day, count: 0, best: 1 };
    state.journal[sp.id].count += qty;
    state.journal[sp.id].best = Math.max(state.journal[sp.id].best, stars);

    const traitLabel = prevTrait ? `${FLOWER_TRAIT_DEFS[prevTrait].icon}${FLOWER_TRAIT_DEFS[prevTrait].name}` : undefined;
    fx.push({
      kind: 'harvest_flower',
      plotId: p.id,
      u: p.u,
      v: p.v,
      speciesId: sp.id,
      qty,
      stars,
      ph: prevPh,
      colorVariant: prevColor,
      trait: prevTrait,
      traitLabel,
    });
    const ghTxt = offSeasonGhBonus > 0 ? '（温室反季+1）' : '';
    const displayName =
      prevColor !== 'natural' || prevTrait
        ? formatMutantLabel(sp.name, prevColor, prevTrait)
        : sp.name;
    message = `采收 ${displayName} ×${qty}（${'★'.repeat(stars)}）${ghTxt}已入花篮${bonusSeedTxt}${petalBonusTxt}`;
  }

  // Post-harvest plant lifecycle transition:
  // Perennials enjoy 3 full blooming flushes per planting (`nextStreak < 3`), then naturally clear
  // the bed (returning +1 division cutting) so seasonal crop rotation & soil rest take place!
  if (sp.harvestMode === 'perennial' && nextStreak < 3) {
    p.plantStage = 'growing';
    p.prog = 0.32;
    p.bloomElapsedSec = 0;
    p.fert = false;
    p.pruned = false;
    p.poll = false;
    p.catalystApplied = false;
    p.pendingMutation = null;
    p.careScore = 56;
    p.stars = 1;
    appendLog(p, state.day, `多年生植株保留根茎，进入第 ${nextStreak + 1}/3 茬复花生长。`);
  } else {
    p.speciesId = null;
    p.plantStage = null;
    p.prog = 0;
    p.bloomElapsedSec = 0;
    p.fert = false;
    p.pruned = false;
    p.poll = false;
    p.colorVariant = 'natural';
    p.trait = null;
    p.catalystApplied = false;
    p.pendingMutation = null;
    p.careScore = 50;
    p.stars = 1;
    p.logs = [];
  }

  state.stats.harvest = (state.stats.harvest || 0) + 1;
  advanceOnboardingProgress(state, 'harvest');
  const levelUps = addExp(state, 14 + stars * 4 + extraExp, fx);
  return { ok: true, message, fx, levelUps };
}

/** Transplant an existing plant (preserving species, stage, progress, care & genetics) to another tilled empty plot */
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
  if (dst.soilState !== 'tilled' || !isPlotPlantableBuilding(dst.built)) {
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
  dst.colorVariant = src.colorVariant;
  dst.trait = src.trait;
  dst.catalystApplied = src.catalystApplied;
  dst.pendingMutation = src.pendingMutation;
  dst.moisture = Math.max(25, dst.moisture - 10);
  dst.logs = [...src.logs.slice(-5), { day: state.day, text: `移栽至新花床，缓苗适应中。` }];

  src.speciesId = null;
  src.plantStage = null;
  src.prog = 0;
  src.bloomElapsedSec = 0;
  src.fert = false;
  src.pruned = false;
  src.poll = false;
  src.colorVariant = 'natural';
  src.trait = null;
  src.catalystApplied = false;
  src.pendingMutation = null;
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
  if (item.requiresBlueprint && !state.upgrades.blueprints.includes(kind)) {
    return {
      ok: false,
      message: `请先在花瓣工坊解锁「${item.name}」蓝图（需 ${item.blueprintPetals ?? 20} 花瓣）`,
      fx: [],
    };
  }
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
  if (!isPlotPlantableBuilding(kind) && p.speciesId) {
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
  } else if (item.cat === 'auto' && p.soilState === 'wilderness') {
    p.soilState = 'cleared';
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

/** Roll a deterministic Mendelian field cross-breeding mutation when a pollinated bloom enters seeding */
export function rollFieldMutation(
  state: GameStateV5,
  plot: PlotCell,
  sp: SpeciesDef,
  nearby: NearbyFacilitiesInfo,
): PendingMutation | null {
  const todayForecast = predictDayWeather(state.day);
  return rollMendelianFieldMutation(state, plot, sp, nearby, todayForecast.isButterflyDay);
}

const MICRO_EVENT_KINDS: readonly ManorMicroEventKind[] = [
  'morning_dew_visitor',
  'petal_breeze',
  'flower_cart_rush',
];

/** Spawn a non-destructive, delight-only cozy manor micro-event */
export function spawnManorMicroEvent(
  state: GameStateV5,
  forceKind?: ManorMicroEventKind,
): ManorMicroEvent {
  const idx =
    Math.floor(mixHashU01(state.day * 13, (state.stats.event || 0) + 7, 19, 31) * 3) % 3;
  const kind = forceKind ?? MICRO_EVENT_KINDS[idx];
  const openPlots = Object.values(state.plots).filter((p) => isZoneUnlocked(state, p.zoneId));
  const bloomingPlots = openPlots.filter((p) => p.plantStage === 'blooming' || p.plantStage === 'budding');
  const pool = bloomingPlots.length > 0 ? bloomingPlots : openPlots;
  const anchor =
    pool[Math.floor(mixHashU01(state.day, pool.length, idx + 3, 59) * pool.length) % Math.max(1, pool.length)];
  const u = anchor ? anchor.u : 0.56;
  const v = anchor ? anchor.v : 0.48;

  let ev: ManorMicroEvent;
  if (kind === 'morning_dew_visitor') {
    ev = {
      id: `mev_${state.day}_${(state.stats.event || 0) + 1}`,
      kind,
      title: '✨ 晨露访客 · 翠羽花灵',
      subtitle: '轻触花田翠鸟，润泽周遭花畦并获基因催化露与花瓣',
      u,
      v,
      remainingSec: BALANCE.microEvents.durationSec,
      rewardCoins: 24,
      rewardPetals: BALANCE.microEvents.dewVisitorPetals,
      rewardCatalyst: 1,
    };
  } else if (kind === 'petal_breeze') {
    ev = {
      id: `mev_${state.day}_${(state.stats.event || 0) + 1}`,
      kind,
      title: '🌸 花瓣阵风 · 暖谷花吹雪',
      subtitle: '轻触漫天樱瓣旋风，收集飘落珍藏花瓣与暖阳金币',
      u,
      v,
      remainingSec: BALANCE.microEvents.durationSec,
      rewardCoins: BALANCE.microEvents.petalBreezeCoins,
      rewardPetals: BALANCE.microEvents.petalBreezePetals,
    };
  } else {
    const seasonalPool = BASE_SPECIES.filter((s) => isSpeciesInSeason(state, s));
    const pickSp =
      seasonalPool[Math.floor(mixHashU01(state.day + 5, 11, 23, 73) * seasonalPool.length) % Math.max(1, seasonalPool.length)] ??
      BASE_SPECIES[0];
    ev = {
      id: `mev_${state.day}_${(state.stats.event || 0) + 1}`,
      kind: 'flower_cart_rush',
      title: '🚲 限时花车急单 · 驿站礼访',
      subtitle: `花礼马车驻足庭前，互动即赠急单赏金与当季「${pickSp.name.slice(-3)}」花种`,
      u,
      v,
      remainingSec: BALANCE.microEvents.durationSec,
      rewardCoins: Math.round(pickSp.sellPrice * BALANCE.microEvents.cartRushMult),
      rewardPetals: BALANCE.microEvents.cartRushPetals,
      targetSpeciesId: pickSp.id,
    };
  }
  state.activeEvent = ev;
  return ev;
}

/** Interact with active cozy manor micro-event for instant petals/dew/coins reward */
export function claimManorMicroEvent(state: GameStateV5): ActionResult {
  const ev = state.activeEvent;
  if (!ev) {
    return { ok: false, message: '当前暂无庄园微事件', fx: [] };
  }
  state.activeEvent = null;
  state.eventCooldownSec = 0;
  state.stats.event = (state.stats.event || 0) + 1;

  let coins = ev.rewardCoins;
  const petals = ev.rewardPetals;
  let extraTxt = '';

  if (ev.kind === 'morning_dew_visitor') {
    state.res.catalyst = (state.res.catalyst || 0) + (ev.rewardCatalyst || 1);
    // Gently hydrate nearby planted plots without harming anything
    for (const p of Object.values(state.plots)) {
      if (isZoneUnlocked(state, p.zoneId) && Math.hypot(p.u - ev.u, p.v - ev.v) < 0.12) {
        if (p.soilState !== 'wilderness') {
          p.moisture = Math.min(100, p.moisture + 30);
          if (p.speciesId) p.careScore = Math.min(100, p.careScore + 6);
        }
      }
    }
    extraTxt = ' +1催化露（周遭花畦已润泽）';
  } else if (ev.kind === 'petal_breeze') {
    for (const p of Object.values(state.plots)) {
      if (isZoneUnlocked(state, p.zoneId) && p.speciesId && p.plantStage && p.plantStage !== 'blooming' && p.plantStage !== 'seeding') {
        p.prog = Math.min(0.99, p.prog + 0.08);
      }
    }
    extraTxt = '（暖风轻拂全园生长提速）';
  } else if (ev.kind === 'flower_cart_rush') {
    const sid = ev.targetSpeciesId || 'cosmos';
    const hasStock = (state.harvested[sid] || 0) > 0;
    if (!hasStock) {
      coins = BALANCE.microEvents.cartGiftCoins;
    }
    state.seeds[sid] = (state.seeds[sid] || 0) + 2;
    extraTxt = hasStock ? '（现货品鉴双倍赏金 +2当季种）' : ' +2当季花种';
  }

  state.res.coins += coins;
  state.res.petals += petals;
  const fx: FxEvent[] = [
    { kind: 'micro_event', u: ev.u, v: ev.v, eventKind: ev.kind, coins, petals },
  ];
  const levelUps = addExp(state, 20, fx);
  return {
    ok: true,
    message: `${ev.title}：+${coins}金 +${petals}瓣${extraTxt}`,
    fx,
    levelUps,
  };
}

/** Deterministic time, 3x3 automation, field cross-breeding & ecological simulation step */
export function tickSimulation(state: GameStateV5, dtSec: number): FxEvent[] {
  if (dtSec <= 0) return [];
  const step = dtSec * state.scale;
  const fx: FxEvent[] = [];

  // Cozy non-destructive manor micro-event lifecycle
  if (state.activeEvent) {
    state.activeEvent.remainingSec -= dtSec;
    if (state.activeEvent.remainingSec <= 0) {
      state.activeEvent = null;
      state.eventCooldownSec = 0;
    }
  } else {
    state.eventCooldownSec = (state.eventCooldownSec || 0) + step;
    if (state.eventCooldownSec >= BALANCE.microEvents.spawnIntervalSec) {
      state.eventCooldownSec = 0;
      spawnManorMicroEvent(state);
    }
  }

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

  // Periodic beehive honey harvest counter
  state.autoAccSec = (state.autoAccSec || 0) + step;
  const honeyTicks = Math.floor(state.autoAccSec / BALANCE.automation.beehiveHoneyIntervalSec);
  if (honeyTicks > 0) {
    state.autoAccSec -= honeyTicks * BALANCE.automation.beehiveHoneyIntervalSec;
  }

  for (const p of Object.values(state.plots)) {
    if (!isZoneUnlocked(state, p.zoneId)) continue;

    // Beehive periodic honey coin revenue
    if (p.built === 'beehive' && honeyTicks > 0) {
      const earned = honeyTicks * BALANCE.automation.beehiveHoneyCoins;
      state.res.coins += earned;
      state.stats.honey = (state.stats.honey || 0) + honeyTicks;
      fx.push({ kind: 'honey', plotId: p.id, u: p.u, v: p.v, coins: earned });
      continue;
    }

    if (p.soilState === 'wilderness' || !isPlotPlantableBuilding(p.built)) continue;

    const nearby = getNearbyFacilities(state, p);

    // 1. Moisture evolution (rain & 3x3 bronze sprinkler automation)
    if (state.weather === 'rain') {
      p.moisture = Math.min(100, p.moisture + step * 1.6);
    } else if (nearby.hasSprinkler && p.moisture < BALANCE.automation.sprinklerTargetMoisture) {
      p.moisture = Math.min(
        BALANCE.automation.sprinklerTargetMoisture,
        p.moisture + step * BALANCE.automation.sprinklerRatePerSec,
      );
    } else {
      const evap = p.speciesId ? 0.16 : 0.05;
      p.moisture = Math.max(12, p.moisture - step * evap);
    }

    // 2. Fertility evolution (natural fallow + 3x3 oak composter automation)
    if (nearby.hasComposter && p.soilState === 'tilled' && p.fertility < BALANCE.automation.composterMaxFertility) {
      p.fertility = Math.min(
        BALANCE.automation.composterMaxFertility,
        p.fertility + step * BALANCE.automation.composterRatePerSec,
      );
    } else if (!p.speciesId && p.soilState === 'tilled' && p.fertility < 68) {
      p.fertility = Math.min(68, p.fertility + step * 0.14);
    }

    // 3. Plant growth & 7-stage lifecycle progression
    if (!p.speciesId || !p.plantStage) continue;
    const sp = getSpecies(state, p.speciesId);
    if (!sp) continue;

    const eco = computePlotEcology(state, p, sp);

    // Health & careScore update gently over time
    if (p.moisture < 24) {
      p.health = Math.max(40, p.health - step * 0.22);
    } else if (eco.moistureMatched && p.fertility >= 55) {
      p.health = Math.min(100, p.health + step * 0.18);
    }

    const matchBonus =
      (eco.moistureMatched ? 1 : 0) +
      (eco.sunMatched ? 1 : 0) +
      (eco.phMatched ? 1 : 0) +
      (p.fertility >= 70 ? 1 : 0);
    if (matchBonus >= 2) {
      p.careScore = Math.min(100, p.careScore + step * 0.12 * matchBonus);
    }

    if (p.plantStage === 'seeding') {
      continue;
    }

    if (p.plantStage === 'blooming') {
      // 3x3 Beehive auto-pollinates blooming flowers!
      if (nearby.hasBeehive && !p.poll) {
        p.poll = true;
        appendLog(p, state.day, '蜂箱蜜蜂轻盈访花，自动完成授粉！');
        fx.push({ kind: 'pollinate', plotId: p.id, u: p.u, v: p.v });
      }

      const speedMult = p.poll ? 2.0 : 1.0;
      p.bloomElapsedSec += step * speedMult;
      if (p.bloomElapsedSec >= sp.bloomToSeedSec) {
        p.plantStage = 'seeding';
        recomputeStars(p, state);
        const mutation = rollFieldMutation(state, p, sp, nearby);
        if (mutation) {
          p.pendingMutation = mutation;
          const mLabel = formatMutantLabel(sp.name, mutation.colorVariant, mutation.trait);
          appendLog(p, state.day, `✦ 田间自然变异！结出稀有「${mLabel}」花种！`);
          fx.push({ kind: 'seeding', plotId: p.id, u: p.u, v: p.v, speciesId: sp.id, mutated: true });
        } else {
          appendLog(p, state.day, `花朵成熟结种，可采收「${sp.name}」种子。`);
          fx.push({ kind: 'seeding', plotId: p.id, u: p.u, v: p.v, speciesId: sp.id });
        }
      }
      continue;
    }

    const prevStage = p.plantStage;
    p.prog = Math.min(1.0, p.prog + (step * eco.totalRate) / sp.dur);
    const nextStage = progressToPlantStage(p.prog);
    p.plantStage = nextStage;

    if (nextStage !== prevStage) {
      recomputeStars(p, state);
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

/** Manual "进入下一天" fast-forward button (developer debug helper) */
export function advanceNextDay(state: GameStateV5): ActionResult {
  const fx: FxEvent[] = [];
  state.day += 1;
  state.dayClockSec = DAY_DURATION_SEC * 0.56; // start in golden afternoon
  state.tod = 'golden';
  state.season = SEASONS[Math.floor((state.day - 1) / 14) % 4];
  state.res.wood += 3;
  state.res.stone += 3;

  // Simulate ecological growth smoothly
  const savedScale = state.scale;
  state.scale = 1;
  const subStep = 15;
  for (let t = 0; t < 90; t += subStep) {
    fx.push(...tickSimulation(state, subStep));
  }
  state.scale = savedScale;

  return {
    ok: true,
    message: `迎来第 ${state.day} 日（+3木 +3石，庄园花卉自然生长）`,
    fx,
  };
}

/** Bounded offline progress catch-up with rich Morning Report & Flower Spirit offline gardener */
export function applyOfflineProgress(
  state: GameStateV5,
  nowMs: number,
  maxCapSec = MAX_OFFLINE_SEC,
): { elapsedSec: number; fx: FxEvent[]; report: OfflineReport } {
  const emptyReport: OfflineReport = {
    elapsedSec: 0,
    bloomedCount: 0,
    seedingCount: 0,
    mutatedCount: 0,
    beePollinatedCount: 0,
    honeyCoins: 0,
    gardenerHarvestedCount: 0,
    sprinklerWateredCount: 0,
  };
  const rawElapsed = Math.max(0, (nowMs - (state.lastSavedAt || nowMs)) / 1000);
  const clamped = Math.min(maxCapSec, rawElapsed);
  if (clamped < 2) return { elapsedSec: 0, fx: [], report: emptyReport };

  const fx: FxEvent[] = [];
  const report: OfflineReport = { ...emptyReport, elapsedSec: clamped };
  const savedScale = state.scale;
  state.scale = 1; // offline ticks run at 1x real-world pace

  // Count plots covered by sprinklers
  for (const p of Object.values(state.plots)) {
    if (isZoneUnlocked(state, p.zoneId) && p.speciesId && getNearbyFacilities(state, p).hasSprinkler) {
      report.sprinklerWateredCount++;
    }
  }

  let remaining = clamped;
  while (remaining > 0) {
    const chunk = Math.min(15, remaining);
    // Flower Spirit assistant keeps planted flowers hydrated offline
    if (state.upgrades?.gardenerUnlocked) {
      for (const p of Object.values(state.plots)) {
        if (isZoneUnlocked(state, p.zoneId) && p.speciesId && p.moisture < 65) {
          p.moisture = 82;
        }
      }
    }
    const stepFx = tickSimulation(state, chunk);
    for (const ev of stepFx) {
      if (ev.kind === 'bloom') report.bloomedCount++;
      else if (ev.kind === 'seeding') {
        report.seedingCount++;
        if (ev.mutated) report.mutatedCount++;
      } else if (ev.kind === 'pollinate') report.beePollinatedCount++;
      else if (ev.kind === 'honey') report.honeyCoins += ev.coins;
    }
    fx.push(...stepFx);

    // Flower Spirit assistant auto-harvests unpollinated perennial blooms into Flower Basket
    if (state.upgrades?.gardenerUnlocked) {
      for (const p of Object.values(state.plots)) {
        if (!isZoneUnlocked(state, p.zoneId) || p.plantStage !== 'blooming' || !p.speciesId) continue;
        if (p.catalystApplied || p.poll) continue; // preserve blooms the player wants to cross-breed!
        const sp = getSpecies(state, p.speciesId);
        if (sp && sp.harvestMode === 'perennial') {
          const hr = harvestPlot(state, p.id);
          if (hr.ok) {
            report.gardenerHarvestedCount++;
            fx.push(...hr.fx);
          }
        }
      }
    }
    remaining -= chunk;
  }

  state.scale = savedScale;
  state.lastSavedAt = nowMs;
  return { elapsedSec: clamped, fx, report };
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
    const baseName =
      plot.colorVariant && plot.colorVariant !== 'natural'
        ? formatMutantLabel(sp?.name ?? '花卉', plot.colorVariant, plot.trait ?? null)
        : plot.trait
          ? `${FLOWER_TRAIT_DEFS[plot.trait].icon}${sp?.name ?? '花卉'}`
          : sp?.name ?? '花卉';
    const mutTag = plot.plantStage === 'seeding' && plot.pendingMutation ? ' ★变异' : '';
    return `${baseName} · ${st}${pct}${mutTag}`;
  }
  if (plot.built) {
    const def = BUILD_CATALOG.find((b) => b.id === plot.built);
    if (def && !isPlotPlantableBuilding(plot.built)) return def.name;
  }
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

/** Deterministic weather prediction aligned with tickSimulation day rollover */
export function predictDayWeather(day: number): WeatherForecastItem {
  const wRoll = hash2(day, 17, 3);
  if (wRoll > 0.78) {
    return {
      day,
      weather: 'rain',
      label: '润泽细雨',
      hint: '室外自动回湿 · 省水日',
      isButterflyDay: false,
    };
  }
  if (wRoll < 0.24) {
    return {
      day,
      weather: 'sunny',
      label: '蝶舞花信',
      hint: '田间变异率 +20% · 授粉良机',
      isButterflyDay: true,
    };
  }
  return {
    day,
    weather: 'sunny',
    label: '晴朗微风',
    hint: '光照充足 · 适合开垦播种',
    isButterflyDay: false,
  };
}

export function getWeatherForecast(state: GameStateV5, days = 3): WeatherForecastItem[] {
  const list: WeatherForecastItem[] = [];
  for (let i = 0; i < days; i++) {
    const targetDay = state.day + i;
    const pred = predictDayWeather(targetDay);
    if (i === 0) {
      const actualWeather: Weather = state.weather;
      if (actualWeather === 'rain') {
        list.push({
          day: targetDay,
          weather: 'rain',
          label: '润泽细雨',
          hint: '室外自动回湿 · 省水日',
          isButterflyDay: false,
        });
      } else {
        list.push({ ...pred, weather: 'sunny' });
      }
    } else {
      list.push(pred);
    }
  }
  return list;
}

/** 14-day seasonal cycle flower show countdown */
export function getSeasonShowCountdown(state: GameStateV5): SeasonShowInfo {
  const seasonIndex = Math.floor((Math.max(1, state.day) - 1) / 14);
  const dayInSeason = ((Math.max(1, state.day) - 1) % 14) + 1;
  const daysRemaining = 14 - dayInSeason;
  const alreadySubmitted = (state.seasonShows || []).some((s) => s.seasonIndex === seasonIndex);
  return {
    season: state.season,
    seasonIndex,
    dayInSeason,
    daysRemaining,
    isShowWindow: dayInSeason >= 13,
    alreadySubmitted,
  };
}

/** Tangible manor scenic prestige score (Sakurai #198: meaningful scale for progress) */
export function computeScenicScore(state: GameStateV5): number {
  let score = state.unlocked.length * 40;
  let bloomingCount = 0;
  let threeStarCount = 0;
  let builtDecor = 0;
  let autoCount = 0;
  for (const p of Object.values(state.plots)) {
    if (!isZoneUnlocked(state, p.zoneId)) continue;
    if (p.plantStage === 'blooming' || p.plantStage === 'seeding') {
      bloomingCount++;
      if (p.stars === 3) threeStarCount++;
    }
    if (p.built === 'sprinkler' || p.built === 'beehive' || p.built === 'composter') autoCount++;
    else if (p.built) builtDecor++;
  }
  const discovered = Object.values(state.journal).filter((j) => j.disc).length;
  const mutants = Object.values(state.mutantJournal || {}).filter((j) => j.disc).length;
  score +=
    bloomingCount * 12 +
    threeStarCount * 18 +
    builtDecor * 22 +
    autoCount * 28 +
    discovered * 30 +
    mutants * 35;
  return score;
}

