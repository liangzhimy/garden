// Pure domain types for 《花屿手记 · Flora Atelier》 V2.0 Headless Core (Schema V6)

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
  | 'lantern'
  | 'composter'
  | 'sprinkler'
  | 'beehive';

export type SpeciesCategory = 'annual' | 'perennial' | 'bulb' | 'shrub' | 'hybrid';

export type HarvestMode = 'single' | 'perennial';

export type FlowerPalette = 'warm' | 'cool' | 'pastel' | 'ivory';

/** Spiral Hand-Tied Bouquet structural anatomy role (主花 Focal / 配花 Filler / 叶材 Foliage) */
export type FloralRole = 'focal' | 'filler' | 'foliage';

/** Artisan wrapping paper & ribbon aesthetics for the 2.5D Floral Atelier Workbench */
export type WrapStyle = 'kraft_linen' | 'celadon_silk' | 'twilight_velvet';

export type FlowerColorVariant =
  | 'natural'
  | 'frost_blue'
  | 'sunset_gold'
  | 'twilight_violet'
  | 'blush_sakura'
  | 'lunar_white';

export type FlowerTrait =
  | 'dew_shimmer'
  | 'nocturnal_glow'
  | 'twin_bloom'
  | 'sweet_aroma';

export interface PendingMutation {
  speciesId: string;
  colorVariant: FlowerColorVariant;
  trait: FlowerTrait | null;
  partnerSpeciesId?: string | null;
  soilPh?: number;
  microclimate?: string[];
}

export interface MutantSeedEntry {
  key: string;
  speciesId: string;
  colorVariant: FlowerColorVariant;
  trait: FlowerTrait | null;
  label: string;
  count: number;
}

export interface MutantJournalEntry {
  key: string;
  speciesId: string;
  colorVariant: FlowerColorVariant;
  trait: FlowerTrait | null;
  label: string;
  disc: boolean;
  day: number;
  count: number;
  partnerSpeciesId?: string | null;
  soilPh?: number;
  microclimate?: string[];
}

/** V6 Fresh flower warehouse batch preserving full genetic lineage & star tier */
export interface FlowerLotEntry {
  key: string;
  speciesId: string;
  colorVariant: FlowerColorVariant;
  trait: FlowerTrait | null;
  stars: 1 | 2 | 3;
  count: number;
}

/** Individual stem recorded inside a crafted 3-stem spiral bouquet */
export interface BouquetStemSpec {
  speciesId: string;
  colorVariant: FlowerColorVariant;
  trait: FlowerTrait | null;
  stars: 1 | 2 | 3;
  floralRole: FloralRole;
}

/** Recorded or deduced Mendelian breeding pedigree record */
export interface PedigreeRecord {
  key: string;
  kind: 'mutant' | 'hybrid';
  speciesId: string;
  partnerSpeciesId: string | null;
  colorVariant: FlowerColorVariant;
  trait: FlowerTrait | null;
  soilPh: number;
  microclimate: string[];
  discoveredDay: number;
}

export type OnboardingStage = 'water_bud' | 'swipe_harvest' | 'till_and_sow' | 'complete';

export interface OnboardingState {
  stage: OnboardingStage;
  completed: boolean;
  skipped?: boolean;
}

export type ManorMicroEventKind = 'morning_dew_visitor' | 'petal_breeze' | 'flower_cart_rush';

export interface ManorMicroEvent {
  id: string;
  kind: ManorMicroEventKind;
  title: string;
  subtitle: string;
  u: number;
  v: number;
  remainingSec: number;
  rewardCoins: number;
  rewardPetals: number;
  rewardCatalyst?: number;
  targetSpeciesId?: string;
}

export interface PlayerUpgrades {
  /** Unlocked automation / special building blueprints */
  blueprints: BuiltKind[];
  /** 1 = 初心花匠, 2 = 铜质园艺套 (+care & +sell), 3 = 黄金花匠套 (3x3 splash watering + bonus) */
  toolTier: 1 | 2 | 3;
  /** Flower Spirit assistant: auto-hydrates & auto-harvests perennials offline */
  gardenerUnlocked: boolean;
}

export type ShowMedal = 'bronze' | 'silver' | 'gold' | 'royal';

export interface SeasonShowRecord {
  seasonIndex: number;
  season: Season;
  day: number;
  bouquetName: string;
  totalScore: number;
  medal: ShowMedal;
  coinsAwarded: number;
  petalsAwarded: number;
}

export interface OfflineReport {
  elapsedSec: number;
  bloomedCount: number;
  seedingCount: number;
  mutatedCount: number;
  beePollinatedCount: number;
  honeyCoins: number;
  gardenerHarvestedCount: number;
  sprinklerWateredCount: number;
}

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
  preferredSeasons?: Season[];
  palette?: FlowerPalette;
  /** Spiral bouquet structural role */
  floralRole?: FloralRole;
  /** Johannes Itten 12-hue pigment wheel angle (0..360) */
  ittenHue?: number;
  aromatic?: boolean;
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
  cat: 'farm' | 'decor' | 'auto';
  coins: number;
  wood: number;
  stone: number;
  requiresBlueprint?: boolean;
  blueprintPetals?: number;
  radius?: number;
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

  /** Genetic variation & mutation fields */
  colorVariant?: FlowerColorVariant;
  trait?: FlowerTrait | null;
  catalystApplied?: boolean;
  pendingMutation?: PendingMutation | null;

  /** Agronomic crop rotation / monoculture tracking */
  lastHarvestedSpeciesId?: string | null;
  monocultureStreak?: number;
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
  catalyst?: number;
  level: number;
  exp: number;
}

export type IttenHarmonyKind =
  | 'monochrome'
  | 'analogous'
  | 'complementary'
  | 'triadic'
  | 'lunar_bridge'
  | 'rustic';

export interface BouquetItem {
  uid: string;
  name: string;
  ids: string[];
  score: number;
  val: number;
  avgStars?: number;
  themeLabel?: string;
  stems?: BouquetStemSpec[];
  wrapStyle?: WrapStyle;
  harmonyKind?: IttenHarmonyKind;
  spiralComplete?: boolean;
  traitBonusTotal?: number;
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
  special?: boolean;
  preferredTrait?: FlowerTrait;
  preferredColor?: FlowerColorVariant;
  requireSpiral?: boolean;
}

export interface WeatherForecastItem {
  day: number;
  weather: Weather;
  label: string;
  hint: string;
  isButterflyDay: boolean;
}

export interface SeasonShowInfo {
  season: Season;
  seasonIndex: number;
  dayInSeason: number;
  daysRemaining: number;
  isShowWindow: boolean;
  alreadySubmitted: boolean;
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

export interface GameStateV6 {
  schemaVersion: 6;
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
  /** Total harvested flowers per species (kept in sync with harvestedStars & harvestedLots) */
  harvested: Record<string, number>;
  /** Breakdown of harvested flowers by star tier: [1-star, 2-star, 3-star] */
  harvestedStars: Record<string, [number, number, number]>;
  /** V6 full genetic batch inventory preserving colorVariant + trait + stars */
  harvestedLots: FlowerLotEntry[];
  bouquets: BouquetItem[];
  orders: FloristOrder[];
  quests: QuestItem[];
  hybrids: SpeciesDef[];
  journal: Record<string, JournalEntry>;
  stats: Record<string, number>;

  /** Persistent progression, genetics pedigree, playable cold-open & cozy micro-events */
  upgrades: PlayerUpgrades;
  mutantSeeds: MutantSeedEntry[];
  mutantJournal: Record<string, MutantJournalEntry>;
  pedigreeJournal: Record<string, PedigreeRecord>;
  seasonShows: SeasonShowRecord[];
  autoAccSec: number;
  onboarding: OnboardingState;
  activeEvent: ManorMicroEvent | null;
  eventCooldownSec: number;
}

/** Alias kept for seamless backward compatibility across existing modules & tests */
export type GameState = GameStateV6;
export type GameStateV5 = GameStateV6;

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
  | { kind: 'catalyst'; plotId: string; u: number; v: number }
  | { kind: 'prune'; plotId: string; u: number; v: number }
  | { kind: 'pollinate'; plotId: string; u: number; v: number }
  | { kind: 'bloom'; plotId: string; u: number; v: number; speciesId: string }
  | { kind: 'seeding'; plotId: string; u: number; v: number; speciesId: string; mutated?: boolean }
  | {
      kind: 'harvest_flower';
      plotId: string;
      u: number;
      v: number;
      speciesId: string;
      qty: number;
      stars: 1 | 2 | 3;
      ph: number;
      colorVariant?: FlowerColorVariant;
      trait?: FlowerTrait | null;
      bonusCoins?: number;
      traitLabel?: string;
    }
  | { kind: 'harvest_seed'; plotId: string; u: number; v: number; speciesId: string; qty: number; mutantLabel?: string; firstDiscovery?: boolean }
  | { kind: 'transplant'; fromPlotId: string; toPlotId: string; u: number; v: number; speciesId: string }
  | { kind: 'build'; plotId: string; u: number; v: number; built: BuiltKind }
  | { kind: 'demolish'; plotId: string; u: number; v: number }
  | { kind: 'honey'; plotId: string; u: number; v: number; coins: number }
  | { kind: 'micro_event'; u: number; v: number; eventKind: ManorMicroEventKind; coins: number; petals: number }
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
