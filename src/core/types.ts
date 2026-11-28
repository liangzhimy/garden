// Pure domain types for 《花屿手记 · Flora Atelier》 V1.1 Headless Core

export type Season = 'spring' | 'summer' | 'autumn' | 'winter';
export type Weather = 'sunny' | 'rain';
export type TimeOfDay = 'morning' | 'noon' | 'golden' | 'evening';

/** Orthogonal soil state (independent from plant lifecycle stage) */
export type SoilState = 'wilderness' | 'cleared' | 'tilled';

/** Complete 7-stage botanical lifecycle */
export type PlantStage =
  | 'seed'
  | 'sprouting'
  | 'seedling'
  | 'growing'
  | 'budding'
  | 'blooming'
  | 'seeding';

/** Legacy v1-v4 combined plot state (used for lossless migration & UI shims) */
export type LegacyLandState =
  | 'wilderness'
  | 'cleared'
  | 'tilled'
  | 'seedling'
  | 'growing'
  | 'blooming';

export type SunlightBand = 'full' | 'partial' | 'shade';

export type BuiltKind =
  | 'fence_wood'
  | 'path_cobble'
  | 'bed_wood'
  | 'bed_stone'
  | 'trellis_arch'
  | 'lantern';

export type SpeciesCategory = 'annual' | 'perennial' | 'bulb' | 'shrub' | 'hybrid';

export type HarvestMode = 'single' | 'perennial';

export type ActiveTool =
  | null
  | 'sow'
  | 'water'
  | 'fertilize'
  | 'prune'
  | 'harvest'
  | 'clear_till'
  | 'transplant'
  | 'box_select'
  | 'build'
  | 'demolish';

export type BatchActionKind =
  | 'clear_till'
  | 'sow'
  | 'water'
  | 'fertilize'
  | 'prune'
  | 'harvest';

export interface SpeciesDef {
  id: string;
  name: string;
  latin: string;
  cat: SpeciesCategory;
  sun: '全日照' | '半日照' | '散射光';
  preferredSun: SunlightBand;
  preferredMoisture: [number, number];
  preferredPh: [number, number];
  seasonTxt: string;
  /** Seconds to grow from seed (0.0) to full bloom (1.0) at 1.0x ecological rate */
  dur: number;
  /** Seconds spent in blooming before transitioning to seeding (halved when pollinated) */
  bloomToSeedSec: number;
  /** Fertility consumed from plot soil upon harvest */
  fertilityCost: number;
  harvestMode: HarvestMode;
  baseFlowerYield: number;
  seedHarvestYield: [number, number];
  seedPrice: number;
  sellPrice: number;
  rarity: number;
  desc: string;
  /** Subtle tint hue (degrees) for budding/seeding visual differentiation */
  budHueDeg?: number;
  isHybrid?: boolean;
}

export interface BuildCatalogDef {
  id: BuiltKind;
  name: string;
  imgKey: string;
  cat: 'farm' | 'decor';
  coins: number;
  wood: number;
  stone: number;
  desc: string;
}

export interface PlotLogEntry {
  day: number;
  text: string;
}

export interface PlotCell {
  id: string;
  zoneId: string;
  quadId: string;
  r: number;
  c: number;
  u: number;
  v: number;
  corners: [number, number][];
  preTilled: boolean;

  /** Orthogonal soil state */
  soilState: SoilState;
  /** Plant lifecycle stage (null when no plant is growing) */
  plantStage: PlantStage | null;

  speciesId: string | null;
  /** 0.0 -> 1.0 across seed..blooming; stays 1.0 in blooming & seeding */
  prog: number;
  /** Seconds accumulated while in blooming stage toward seeding */
  bloomElapsedSec: number;
  dayPlanted: number;

  /** Independent 4-dimensional per-plot soil ecology */
  moisture: number; // 0..100
  fertility: number; // 0..100
  ph: number; // 5.0..8.0
  sunlight: number; // 0..100 (zone baseline)

  health: number; // 0..100
  careScore: number; // 0..100 cumulative ecological care quality
  fert: boolean; // active fertilizer growth boost on current cycle
  pruned: boolean;
  poll: boolean;
  stars: 1 | 2 | 3;
  built: BuiltKind | null;
  builtRot: number;
  logs: PlotLogEntry[];
}

export interface ZoneQuadDef {
  id: string;
  rows: number;
  cols: number;
  preTilled: boolean;
  quad: [number, number][];
}

export interface ZoneDef {
  id: string;
  name: string;
  short: string;
  sub: string;
  desc: string;
  center: [number, number];
  /** Optional separated pin coordinate on the panoramic mini-map so clustered courtyard zones never overlap */
  pin?: [number, number];
  lvl: number;
  coins: number;
  wood: number;
  stone: number;
  bonus: number;
  sunlight: number; // 0..100
  sunBand: SunlightBand;
  gh?: boolean;
  quads: ZoneQuadDef[];
}

export interface PlayerResources {
  coins: number;
  petals: number;
  wood: number;
  stone: number;
  fert: number;
  acid: number;
  alk: number;
  level: number;
  exp: number;
}

export interface BouquetItem {
  uid: string;
  name: string;
  ids: string[];
  score: number;
  val: number;
}

export interface FloristOrder {
  id: string;
  client: string;
  title: string;
  req: string[];
  minH: number;
  coins: number;
  petals: number;
  exp: number;
}

export interface QuestItem {
  id: string;
  title: string;
  m: string;
  t: number;
  coins: number;
  petals: number;
  exp: number;
  done: boolean;
}

export interface JournalEntry {
  disc: boolean;
  day: number;
  count: number;
  best: number;
}

export interface GameStateV5 {
  schemaVersion: 5;
  layoutVer: 4;
  lastSavedAt: number;
  dayClockSec: number;
  day: number;
  season: Season;
  weather: Weather;
  tod: TimeOfDay;
  scale: 1 | 2 | 4;
  res: PlayerResources;
  unlocked: string[];
  plots: Record<string, PlotCell>;
  seeds: Record<string, number>;
  /** Total harvested flowers per species (kept in sync with harvestedStars) */
  harvested: Record<string, number>;
  /** Breakdown of harvested flowers by star tier: [1-star, 2-star, 3-star] */
  harvestedStars: Record<string, [number, number, number]>;
  bouquets: BouquetItem[];
  orders: FloristOrder[];
  quests: QuestItem[];
  hybrids: SpeciesDef[];
  journal: Record<string, JournalEntry>;
  stats: Record<string, number>;
}

export type ReclaimSubMode = 'reclaim' | 'clear_only' | 'restore_grass';

export type FxEvent =
  | { kind: 'clear'; plotId: string; u: number; v: number }
  | { kind: 'till'; plotId: string; u: number; v: number }
  | { kind: 'restore_grass'; plotId: string; u: number; v: number }
  | { kind: 'sow'; plotId: string; u: number; v: number; speciesId: string }
  | { kind: 'sprout'; plotId: string; u: number; v: number; speciesId: string }
  | { kind: 'water'; plotId: string; u: number; v: number }
  | { kind: 'fertilize'; plotId: string; u: number; v: number }
  | { kind: 'ph'; plotId: string; u: number; v: number; dir: 'acid' | 'alk' }
  | { kind: 'prune'; plotId: string; u: number; v: number }
  | { kind: 'pollinate'; plotId: string; u: number; v: number }
  | { kind: 'bloom'; plotId: string; u: number; v: number; speciesId: string }
  | { kind: 'seeding'; plotId: string; u: number; v: number; speciesId: string }
  | { kind: 'harvest_flower'; plotId: string; u: number; v: number; speciesId: string; qty: number; stars: 1 | 2 | 3; ph: number }
  | { kind: 'harvest_seed'; plotId: string; u: number; v: number; speciesId: string; qty: number }
  | { kind: 'transplant'; fromPlotId: string; toPlotId: string; u: number; v: number; speciesId: string }
  | { kind: 'build'; plotId: string; u: number; v: number; built: BuiltKind }
  | { kind: 'demolish'; plotId: string; u: number; v: number }
  | { kind: 'sell'; coins: number }
  | { kind: 'unlock'; zoneId: string }
  | { kind: 'level_up'; level: number };

export interface ActionResult {
  ok: boolean;
  message: string;
  fx: FxEvent[];
  levelUps?: number[];
}

export interface BatchActionResult extends ActionResult {
  succeeded: number;
  skipped: number;
  affectedPlotIds: string[];
  consumed: {
    seeds?: number;
    fert?: number;
  };
}
