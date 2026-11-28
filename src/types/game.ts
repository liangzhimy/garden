export type Season = 'spring' | 'summer' | 'autumn' | 'winter';
export type Weather = 'sunny' | 'mist' | 'rain';
export type TimeOfDay = 'morning' | 'noon' | 'golden' | 'evening';

export type ZoomTier = 'far' | 'medium' | 'close';

export type MainTab = 'plant' | 'build' | 'breed' | 'florist' | 'warehouse';

export type InteractionMode = 'browse' | 'tool' | 'boxSelect' | 'build' | 'photo';

export type PlantTool =
  | 'till'
  | 'sow'
  | 'water'
  | 'fertilize'
  | 'prune'
  | 'harvest'
  | 'transplant'
  | 'boxSelect';

export type PlantCategory = 'all' | 'annual' | 'perennial' | 'bulb' | 'shrub' | 'hybrid';

export type PlotStage =
  | 'untilled'
  | 'tilled'
  | 'growing'
  | 'budding'
  | 'blooming'
  | 'dormant';

export type FlowerSilhouette =
  | 'hydrangea'
  | 'rose'
  | 'lavender'
  | 'sunflower'
  | 'tulip'
  | 'cosmos'
  | 'anemone'
  | 'lilyOfValley';

export interface FlowerSpecies {
  id: string;
  name: string;
  latinName: string;
  category: Exclude<PlantCategory, 'all'>;
  silhouette: FlowerSilhouette;
  primaryColor: string;
  secondaryColor: string;
  foliageColor: string;
  sunlight: '全日照' | '半日照' | '散射光';
  bloomSeasons: Season[];
  bloomSeasonText: string;
  preferredPh: 'acidic' | 'neutral' | 'alkaline';
  growthDurationSec: number; // total seconds from sprout to full bloom
  seedPrice: number;
  sellPrice: number;
  rarity: 1 | 2 | 3 | 4;
  description: string;
  isHybrid?: boolean;
  parents?: [string, string];
  phColorShift?: {
    acidic: string;
    neutral: string;
    alkaline: string;
  };
}

export interface PlotLogEntry {
  day: number;
  text: string;
}

export interface PlotData {
  id: string;
  zoneId: string;
  row: number;
  col: number;
  worldX: number;
  worldY: number;
  worldZ: number;
  stage: PlotStage;
  speciesId: string | null;
  growthProgress: number; // 0 -> 1 (0..0.45 growing, 0.45..0.85 budding, 1.0 blooming)
  plantedDay: number;
  moisture: number; // 0..100
  soilPh: number; // 5.2..7.8 (default 6.8)
  health: number; // 0..100
  fertilized: boolean;
  pruned: boolean;
  pollinated: boolean;
  stars: 1 | 2 | 3;
  logs: PlotLogEntry[];
}

export interface ZoneConfig {
  id: string;
  name: string;
  subtitle: string;
  rows: number;
  cols: number;
  originX: number;
  originZ: number;
  elevationY: number;
  tileSize: number;
  isGreenhouse: boolean;
  growthBonus: number; // e.g., 0.35 in greenhouse
  unlockLevel: number;
  unlockCostCoins: number;
  unlockCostWood: number;
  unlockCostStone: number;
  description: string;
  cameraCenter: { x: number; z: number };
}

export type BuildCategory = 'road' | 'flowerbed' | 'building' | 'decor' | 'plant';

export interface BuildCatalogItem {
  id: string;
  name: string;
  category: BuildCategory;
  width: number; // grid tiles
  depth: number;
  costCoins: number;
  costWood: number;
  costStone: number;
  beautyScore: number;
  accentColor: string;
  description: string;
}

export interface PlacedStructure {
  uid: string;
  itemId: string;
  worldX: number;
  worldY: number;
  worldZ: number;
  rotationQuarter: 0 | 1 | 2 | 3;
}

export interface HarvestedFlowerItem {
  speciesId: string;
  stars: 1 | 2 | 3;
  count: number;
}

export type WrapStyle = 'kraft' | 'velvet' | 'linen';

export interface BouquetItem {
  uid: string;
  name: string;
  speciesIds: [string, string, string];
  wrap: WrapStyle;
  harmonyScore: number;
  valueCoins: number;
  createdDay: number;
}

export interface FloristOrder {
  id: string;
  clientName: string;
  title: string;
  requiredSpeciesIds: string[]; // 1 to 3 required species (or any if empty)
  minHarmony: number;
  rewardCoins: number;
  rewardPetals: number;
  rewardExp: number;
  completed: boolean;
}

export interface QuestItem {
  id: string;
  title: string;
  metric:
    | 'tillCount'
    | 'sowCount'
    | 'waterCount'
    | 'harvestCount'
    | 'breedCount'
    | 'orderCount'
    | 'buildCount'
    | 'unlockZoneCount';
  target: number;
  rewardCoins: number;
  rewardPetals: number;
  rewardExp: number;
  claimed: boolean;
}

export interface JournalRecord {
  speciesId: string;
  discovered: boolean;
  discoveredDay: number;
  harvestCount: number;
  bestStars: 1 | 2 | 3;
}

export interface GameStats {
  tillCount: number;
  sowCount: number;
  waterCount: number;
  harvestCount: number;
  breedCount: number;
  orderCount: number;
  buildCount: number;
  unlockZoneCount: number;
}

export interface PlayerResources {
  coins: number;
  petals: number; // premium floral currency
  wood: number;
  stone: number;
  fertilizer: number;
  phAcidifier: number;
  phAlkalizer: number;
  level: number;
  exp: number;
}

export interface EstateSaveData {
  version: number;
  savedAt: number;
  day: number;
  season: Season;
  weather: Weather;
  timeOfDay: TimeOfDay;
  timeScale: 1 | 2 | 4;
  resources: PlayerResources;
  unlockedZoneIds: string[];
  plots: Record<string, PlotData>;
  seeds: Record<string, number>;
  harvested: Record<string, number>; // key: `${speciesId}` -> total count
  harvestedBestStars: Record<string, 1 | 2 | 3>;
  bouquets: BouquetItem[];
  orders: FloristOrder[];
  quests: QuestItem[];
  structures: PlacedStructure[];
  customHybrids: FlowerSpecies[];
  journal: Record<string, JournalRecord>;
  stats: GameStats;
}

export type ActiveModal =
  | null
  | 'shop'
  | 'breed'
  | 'florist'
  | 'journal'
  | 'map'
  | 'warehouse'
  | 'settings';
