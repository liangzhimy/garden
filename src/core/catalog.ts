import { BALANCE } from './balance';
import type {
  BuildCatalogDef,
  BuiltKind,
  FloralRole,
  FlowerColorVariant,
  FlowerTrait,
  PlantStage,
  SpeciesDef,
  SunlightBand,
  WrapStyle,
  ZoneDef,
} from './types';

export const MAP_ASPECT = 2400 / 2336;

/** Exact sub-pixel placement of original 1200x1140 estate courtyard inside the 2400x2336 panoramic world */
export const CORE_U0 = 598 / 2400;
export const CORE_US = 1200 / 2400;
export const CORE_V0 = 616 / 2336;
export const CORE_VS = 1140 / 2336;

export function coreUv(u: number, v: number): [number, number] {
  return [+(CORE_U0 + u * CORE_US).toFixed(5), +(CORE_V0 + v * CORE_VS).toFixed(5)];
}

function coreQuad(q: [number, number][]): [number, number][] {
  return q.map(([u, v]) => coreUv(u, v));
}

/** Complete CG asset keys (including V1.1 7-stage botanical lifecycle sprites) */
export const ASSET_KEYS = [
  'avatar',
  'estate_base',
  'lights_atlas',
  'pl_anemone',
  'pl_anemone_v2',
  'pl_budding',
  'pl_cosmos',
  'pl_cosmos_v2',
  'pl_growing',
  'pl_hybrid',
  'pl_hydrangea',
  'pl_hydrangea_v2',
  'pl_hydrangea_pink',
  'pl_hydrangea_pink_v2',
  'pl_lavender',
  'pl_lavender_v2',
  'pl_lily',
  'pl_lily_v2',
  'pl_rose',
  'pl_rose_v2',
  'pl_rose_v3',
  'pl_rose_v4',
  'pl_rose_v5',
  'pl_seed',
  'pl_seedling',
  'pl_seeding',
  'pl_sprouting',
  'pl_sunflower',
  'pl_sunflower_v2',
  'pl_tulip',
  'pl_tulip_v2',
  'pl_weeds',
  'pr_bed_stone',
  'pr_bed_wood',
  'pr_fence_wood',
  'pr_lantern',
  'pr_lantern_day',
  'pr_trellis_arch',
  'tex_cleared',
  'tex_cobble',
  'tex_tilled',
] as const;

export const PLANT_STAGE_LABELS: Record<PlantStage, string> = {
  seed: '种子期',
  sprouting: '发芽期',
  seedling: '幼苗期',
  growing: '生长期',
  budding: '花苞期',
  blooming: '盛花期',
  seeding: '结种期',
};

export const SUN_BAND_LABELS: Record<SunlightBand, '全日照' | '半日照' | '散射光'> = {
  full: '全日照',
  partial: '半日照',
  shade: '散射光',
};

export function sunlightToBand(sunlight: number): SunlightBand {
  if (sunlight >= 75) return 'full';
  if (sunlight >= 52) return 'partial';
  return 'shade';
}

export const STAR_PRICE_MULTIPLIERS: readonly [number, number, number] = [1.0, 1.35, 1.8];

export const DEFAULT_BLUEPRINTS: BuiltKind[] = [
  'bed_stone',
  'trellis_arch',
  'bed_wood',
  'fence_wood',
  'path_cobble',
  'lantern',
];

export const FLORAL_ROLE_LABELS: Record<FloralRole, string> = {
  focal: '主花 Focal',
  filler: '配花 Filler',
  foliage: '叶材 Foliage',
};

export interface WrapStyleDef {
  id: WrapStyle;
  name: string;
  paperBack: string;
  paperFront: string;
  paperFold: string;
  ribbon: string;
  ribbonHighlight: string;
  seal: string;
  desc: string;
}

export const WRAP_STYLE_DEFS: Record<WrapStyle, WrapStyleDef> = {
  kraft_linen: {
    id: 'kraft_linen',
    name: '原木牛皮·亚麻结',
    paperBack: '#c8ab82',
    paperFront: '#dfc49d',
    paperFold: '#b39268',
    ribbon: '#8c6d4e',
    ribbonHighlight: '#e8d5b7',
    seal: '#b85a44',
    desc: '质朴温暖的手揉牛皮纸与天然亚麻双耳结，衬托田园本真色泽。',
  },
  celadon_silk: {
    id: 'celadon_silk',
    name: '天青云宣·真丝带',
    paperBack: '#9cb3a8',
    paperFront: '#bfd3c9',
    paperFold: '#7f988c',
    ribbon: '#f2e4c8',
    ribbonHighlight: '#ffffff',
    seal: '#c9a654',
    desc: '温润如玉的宋韵天青宣纸配香槟真丝垂带，极宜冷调与月影花材。',
  },
  twilight_velvet: {
    id: 'twilight_velvet',
    name: '暮紫丝绒·金绶带',
    paperBack: '#4a3b59',
    paperFront: '#645078',
    paperFold: '#382b45',
    ribbon: '#d9b262',
    ribbonHighlight: '#fff0be',
    seal: '#e8c468',
    desc: '高定沙龙级深紫丝绒礼纸与织金绶带，令稀有变异花冠熠熠生辉。',
  },
};

export interface ColorVariantDef {
  id: FlowerColorVariant;
  name: string;
  /** Legacy metadata label; never used on Canvas ctx.filter! */
  filter: string;
  glow: string;
  swatch: string;
  priceMult: number;
  /** Johannes Itten 12-hue wheel angle (null = inherit species hue or achromatic bridge) */
  ittenHue: number | null;
  isAchromatic?: boolean;
  /** Target corolla hue in degrees (0..360) for OKLab/HSL leaf-preserving recolor */
  targetHueDeg: number;
  /** Target chroma scale for offscreen corolla recoloring */
  chromaScale: number;
  /** Subtle lightness lift (-0.2..+0.2) */
  lightnessShift: number;
}

export const COLOR_VARIANT_DEFS: Record<FlowerColorVariant, ColorVariantDef> = {
  natural: {
    id: 'natural',
    name: '原色',
    filter: 'none',
    glow: 'rgba(255,244,200,0.4)',
    swatch: '#f4dfaa',
    priceMult: 1.0,
    ittenHue: null,
    targetHueDeg: 0,
    chromaScale: 1.0,
    lightnessShift: 0,
  },
  frost_blue: {
    id: 'frost_blue',
    name: '冰雾蓝',
    filter: 'none',
    glow: 'rgba(146,214,255,0.65)',
    swatch: '#7ec8f8',
    priceMult: 1.35,
    ittenHue: 204,
    targetHueDeg: 204,
    chromaScale: 1.18,
    lightnessShift: 0.03,
  },
  sunset_gold: {
    id: 'sunset_gold',
    name: '落霞金',
    filter: 'none',
    glow: 'rgba(255,212,118,0.72)',
    swatch: '#f7b955',
    priceMult: 1.40,
    ittenHue: 40,
    targetHueDeg: 40,
    chromaScale: 1.28,
    lightnessShift: 0.04,
  },
  twilight_violet: {
    id: 'twilight_violet',
    name: '暮光紫',
    filter: 'none',
    glow: 'rgba(206,162,255,0.68)',
    swatch: '#b983f6',
    priceMult: 1.45,
    ittenHue: 278,
    targetHueDeg: 278,
    chromaScale: 1.22,
    lightnessShift: 0.01,
  },
  blush_sakura: {
    id: 'blush_sakura',
    name: '绯樱粉',
    filter: 'none',
    glow: 'rgba(255,186,212,0.68)',
    swatch: '#f89cc0',
    priceMult: 1.35,
    ittenHue: 342,
    targetHueDeg: 342,
    chromaScale: 1.22,
    lightnessShift: 0.04,
  },
  lunar_white: {
    id: 'lunar_white',
    name: '月影白',
    filter: 'none',
    glow: 'rgba(242,248,255,0.75)',
    swatch: '#eef4ff',
    priceMult: 1.50,
    ittenHue: null,
    isAchromatic: true,
    targetHueDeg: 220,
    chromaScale: 0.16,
    lightnessShift: 0.14,
  },
};

export const MUTABLE_COLORS: readonly FlowerColorVariant[] = [
  'frost_blue',
  'sunset_gold',
  'twilight_violet',
  'blush_sakura',
  'lunar_white',
];

export interface FlowerTraitDef {
  id: FlowerTrait;
  name: string;
  icon: string;
  priceMult: number;
  extraYield: number;
  bouquetBonus: number;
  desc: string;
}

export const FLOWER_TRAIT_DEFS: Record<FlowerTrait, FlowerTraitDef> = {
  dew_shimmer: {
    id: 'dew_shimmer',
    name: '晨露微光',
    icon: '✨',
    priceMult: 1.4,
    extraYield: 0,
    bouquetBonus: 4,
    desc: '花瓣凝结微光晨露，采收与花束均享清透溢价。',
  },
  nocturnal_glow: {
    id: 'nocturnal_glow',
    name: '夜光花瓣',
    icon: '🌙',
    priceMult: 1.6,
    extraYield: 0,
    bouquetBonus: 8,
    desc: '暮色灯夜下散发柔美荧光，珍藏级高定花材。',
  },
  twin_bloom: {
    id: 'twin_bloom',
    name: '双生重瓣',
    icon: '🌸',
    priceMult: 1.15,
    extraYield: 1,
    bouquetBonus: 4,
    desc: '花茎并蒂双花，采收额外多得 +1 枝鲜花。',
  },
  sweet_aroma: {
    id: 'sweet_aroma',
    name: '沁心香氛',
    icon: '🍃',
    priceMult: 1.25,
    extraYield: 0,
    bouquetBonus: 15,
    desc: '香气馥郁清幽，包扎花束与花展评审大幅提升契合度。',
  },
};

export const ALL_TRAITS: readonly FlowerTrait[] = [
  'dew_shimmer',
  'nocturnal_glow',
  'twin_bloom',
  'sweet_aroma',
];

export function makeMutantKey(
  speciesId: string,
  colorVariant: FlowerColorVariant,
  trait: FlowerTrait | null,
): string {
  return `${speciesId}__${colorVariant}__${trait ?? 'plain'}`;
}

export function makeFlowerLotKey(
  speciesId: string,
  colorVariant: FlowerColorVariant,
  trait: FlowerTrait | null,
  stars: 1 | 2 | 3,
): string {
  return `${speciesId}__${colorVariant}__${trait ?? 'plain'}__s${stars}`;
}

export function formatMutantLabel(
  speciesName: string,
  colorVariant: FlowerColorVariant,
  trait: FlowerTrait | null,
): string {
  const c = colorVariant !== 'natural' ? COLOR_VARIANT_DEFS[colorVariant].name : '';
  const t = trait ? `${FLOWER_TRAIT_DEFS[trait].icon}${FLOWER_TRAIT_DEFS[trait].name}` : '';
  const shortSp = speciesName.length > 4 ? speciesName.slice(-3) : speciesName;
  return [c, t, shortSp].filter(Boolean).join('·');
}

export function formatFlowerLotLabel(
  speciesName: string,
  colorVariant: FlowerColorVariant,
  trait: FlowerTrait | null,
  stars: 1 | 2 | 3,
): string {
  const base =
    colorVariant !== 'natural' || trait
      ? formatMutantLabel(speciesName, colorVariant, trait)
      : speciesName;
  return `${base} ${'★'.repeat(stars)}`;
}

/** Data-driven botanical species catalog with Sakurai #245 sharpened strengths/weaknesses, Spiral Roles & Itten Hues */
export const BASE_SPECIES: SpeciesDef[] = [
  {
    id: 'cosmos',
    name: '白樱百合波斯菊',
    latin: 'Cosmos & Lilium',
    cat: 'annual',
    sun: '全日照',
    preferredSun: 'full',
    preferredMoisture: [45, 82],
    preferredPh: [6.2, 7.3],
    preferredSeasons: ['spring', 'autumn'],
    palette: 'pastel',
    floralRole: 'filler',
    ittenHue: 332,
    seasonTxt: '春秋当令（速生配花）',
    dur: 120,
    bloomToSeedSec: 150,
    fertilityCost: 10,
    harvestMode: 'single',
    baseFlowerYield: 1,
    seedHarvestYield: [2, 3],
    seedPrice: 14,
    sellPrice: 36,
    rarity: 1,
    budHueDeg: -8,
    desc: '轻盈迅捷的 2 分钟速生配花（Filler），开荒回本快，极适合螺旋花束过渡层。',
  },
  {
    id: 'lavender',
    name: '狭叶薰衣草',
    latin: 'Lavandula angustifolia',
    cat: 'perennial',
    sun: '全日照',
    preferredSun: 'full',
    preferredMoisture: [35, 72],
    preferredPh: [6.5, 7.6],
    preferredSeasons: ['spring', 'summer'],
    palette: 'cool',
    floralRole: 'foliage',
    ittenHue: 272,
    aromatic: true,
    seasonTxt: '春夏（耐旱叶穗）',
    dur: 215,
    bloomToSeedSec: 200,
    fertilityCost: 12,
    harvestMode: 'perennial',
    baseFlowerYield: 1,
    seedHarvestYield: [2, 3],
    seedPrice: 24,
    sellPrice: 46,
    rarity: 1,
    budHueDeg: 255,
    desc: '耐旱银绿芳香花穗（Foliage），三茬复花，赋予手绑花束立体香气骨架。',
  },
  {
    id: 'sunflower',
    name: '梵高向日葵',
    latin: 'Helianthus annuus',
    cat: 'annual',
    sun: '全日照',
    preferredSun: 'full',
    preferredMoisture: [50, 86],
    preferredPh: [6.0, 7.4],
    preferredSeasons: ['summer', 'autumn'],
    palette: 'warm',
    floralRole: 'focal',
    ittenHue: 46,
    seasonTxt: '夏秋（重肥主花）',
    dur: 185,
    bloomToSeedSec: 190,
    fertilityCost: 22,
    harvestMode: 'single',
    baseFlowerYield: 1,
    seedHarvestYield: [3, 4],
    seedPrice: 20,
    sellPrice: 68,
    rarity: 1,
    budHueDeg: 38,
    desc: '喜强光重肥的琥珀金主花（Focal），耗肥高但单枝溢价丰厚，与冷蓝花材构成经典伊顿补色。',
  },
  {
    id: 'tulip',
    name: '柔雾郁金香',
    latin: 'Tulipa gesneriana',
    cat: 'bulb',
    sun: '全日照',
    preferredSun: 'full',
    preferredMoisture: [52, 85],
    preferredPh: [6.2, 7.2],
    preferredSeasons: ['spring', 'winter'],
    palette: 'warm',
    floralRole: 'filler',
    ittenHue: 8,
    seasonTxt: '冬春球根（冷凉催花）',
    dur: 150,
    bloomToSeedSec: 160,
    fertilityCost: 15,
    harvestMode: 'single',
    baseFlowerYield: 1,
    seedHarvestYield: [2, 3],
    seedPrice: 22,
    sellPrice: 60,
    rarity: 2,
    budHueDeg: 14,
    desc: '经冬春冷凉春化绽放的丝滑杯状配花（Filler），反季移入温室培育更享丰产。',
  },
  {
    id: 'rose',
    name: '朱丽叶月季',
    latin: 'Rosa × hybrida',
    cat: 'shrub',
    sun: '全日照',
    preferredSun: 'full',
    preferredMoisture: [55, 88],
    preferredPh: [6.0, 7.0],
    preferredSeasons: ['spring', 'autumn'],
    palette: 'pastel',
    floralRole: 'focal',
    ittenHue: 20,
    aromatic: true,
    seasonTxt: '春秋盛放（花架双倍产）',
    dur: 280,
    bloomToSeedSec: 240,
    fertilityCost: 18,
    harvestMode: 'perennial',
    baseFlowerYield: 1,
    seedHarvestYield: [2, 3],
    seedPrice: 36,
    sellPrice: 74,
    rarity: 2,
    budHueDeg: 4,
    desc: '春秋两季最盛的古典重瓣香氛主花（Focal），配「月季花架」可享双倍花量产出。',
  },
  {
    id: 'hydrangea',
    name: '无尽夏绣球',
    latin: 'Hydrangea macrophylla',
    cat: 'shrub',
    sun: '半日照',
    preferredSun: 'partial',
    preferredMoisture: [62, 96],
    preferredPh: [5.4, 7.5],
    preferredSeasons: ['summer'],
    palette: 'cool',
    floralRole: 'focal',
    ittenHue: 215,
    seasonTxt: '盛夏当令（pH 蓝粉变色）',
    dur: 245,
    bloomToSeedSec: 220,
    fertilityCost: 17,
    harvestMode: 'perennial',
    baseFlowerYield: 1,
    seedHarvestYield: [2, 3],
    seedPrice: 34,
    sellPrice: 70,
    rarity: 2,
    budHueDeg: 205,
    desc: '团簇饱满的夏季半日照主花（Focal）：微酸土呈雾蓝、微碱土呈暮粉，是冰雾蓝变异核心亲本。',
  },
  {
    id: 'anemone',
    name: '墨蕊银莲花',
    latin: 'Anemone coronaria',
    cat: 'bulb',
    sun: '半日照',
    preferredSun: 'partial',
    preferredMoisture: [56, 88],
    preferredPh: [6.2, 7.2],
    preferredSeasons: ['autumn', 'winter'],
    palette: 'ivory',
    floralRole: 'focal',
    ittenHue: 245,
    seasonTxt: '秋冬珍品（耐寒主花）',
    dur: 255,
    bloomToSeedSec: 260,
    fertilityCost: 18,
    harvestMode: 'single',
    baseFlowerYield: 1,
    seedHarvestYield: [2, 3],
    seedPrice: 36,
    sellPrice: 98,
    rarity: 3,
    budHueDeg: 225,
    desc: '越冷越挺拔的秋冬耐寒主花（Focal），墨蓝花蕊搭配暖金花材可扎出伊顿补色典藏束。',
  },
  {
    id: 'lily',
    name: '晨露铃兰',
    latin: 'Convallaria majalis',
    cat: 'perennial',
    sun: '散射光',
    preferredSun: 'shade',
    preferredMoisture: [65, 95],
    preferredPh: [5.6, 6.8],
    preferredSeasons: ['spring', 'winter'],
    palette: 'ivory',
    floralRole: 'foliage',
    ittenHue: 132,
    aromatic: true,
    seasonTxt: '冬春林荫（阔叶垂铃）',
    dur: 345,
    bloomToSeedSec: 280,
    fertilityCost: 21,
    harvestMode: 'perennial',
    baseFlowerYield: 1,
    seedHarvestYield: [2, 3],
    seedPrice: 52,
    sellPrice: 96,
    rarity: 3,
    budHueDeg: 92,
    desc: '苛求散射光与微酸湿土的林荫叶材香花（Foliage），阔叶垂铃令螺旋花束灵动通透。',
  },
];

export const BUILD_CATALOG: BuildCatalogDef[] = [
  {
    id: 'bed_stone',
    name: '石砌花坛',
    imgKey: 'pr_bed_stone',
    cat: 'farm',
    coins: 120,
    wood: 0,
    stone: 5,
    desc: '保肥沃土（收获耗肥减半）且养护评分 +15，极易出 3★ 极品花。',
  },
  {
    id: 'trellis_arch',
    name: '月季花架',
    imgKey: 'pr_trellis_arch',
    cat: 'farm',
    coins: 150,
    wood: 5,
    stone: 1,
    desc: '立体攀援花架，月季/绣球/杂交灌木类采收享 2× 双倍产出！',
  },
  {
    id: 'bed_wood',
    name: '木质花箱',
    imgKey: 'pr_bed_wood',
    cat: 'farm',
    coins: 90,
    wood: 4,
    stone: 0,
    desc: '可放于任意草坪直接种花，且锁住土壤 pH（绣球定色神器）。',
  },
  {
    id: 'composter',
    name: '橡木堆肥箱',
    imgKey: 'pr_bed_wood',
    cat: 'auto',
    coins: 140,
    wood: 6,
    stone: 2,
    requiresBlueprint: true,
    blueprintPetals: BALANCE.petalShop.composterBlueprintPetals,
    radius: 1,
    desc: '【3×3 自动回肥】持续滋养周围 9 格沃土，彻底告别地力枯竭。',
  },
  {
    id: 'sprinkler',
    name: '青铜喷淋器',
    imgKey: 'pr_lantern',
    cat: 'auto',
    coins: 220,
    wood: 2,
    stone: 8,
    requiresBlueprint: true,
    blueprintPetals: BALANCE.petalShop.sprinklerBlueprintPetals,
    radius: 1,
    desc: '【3×3 自动保湿】恒定维持周围 9 格最佳湿度，解放双手。',
  },
  {
    id: 'beehive',
    name: '木制蜂箱',
    imgKey: 'pr_bed_stone',
    cat: 'auto',
    coins: 260,
    wood: 8,
    stone: 3,
    requiresBlueprint: true,
    blueprintPetals: BALANCE.petalShop.beehiveBlueprintPetals,
    radius: 1,
    desc: '【3×3 自动授粉+产蜜】盛花自动授粉、田间变异率大增、定时产百花蜜。',
  },
  {
    id: 'lantern',
    name: '暖光庭灯',
    imgKey: 'pr_lantern',
    cat: 'decor',
    coins: 80,
    wood: 1,
    stone: 2,
    radius: 1,
    desc: '【3×3 夜间补光】夜色/阴雨不降光照，招萤火虫提升稀有词条概率。',
  },
  {
    id: 'fence_wood',
    name: '木质围栏',
    imgKey: 'pr_fence_wood',
    cat: 'decor',
    coins: 35,
    wood: 2,
    stone: 0,
    desc: '乡村矮栏，提升庄园景致分并按比例加成所有委托小费。',
  },
  {
    id: 'path_cobble',
    name: '青石小径',
    imgKey: 'tex_cobble',
    cat: 'decor',
    coins: 30,
    wood: 0,
    stone: 2,
    desc: '苔藓石板小路，连片铺设提升庄园景致分与花展评定。',
  },
];

/** Sub-pixel aligned bilinear quads across the 2400x2336 panoramic estate */
export const ZONES: ZoneDef[] = [
  {
    id: 'zone_main',
    name: '中央主花田',
    short: '中央主花田',
    sub: '40格向阳木框主床 · 全日照',
    desc: '石径东侧最宽阔的原生木框主花床与东侧条床，光照充足，适合打造绣球、月季与向日葵花海。',
    center: coreUv(0.605, 0.430),
    pin: [0.555, 0.482],
    lvl: 1,
    coins: 0,
    wood: 0,
    stone: 0,
    bonus: 0.05,
    sunlight: 88,
    sunBand: 'full',
    quads: [
      { id: 'bed_center', rows: 5, cols: 6, preTilled: true, quad: coreQuad([[0.474, 0.351], [0.671, 0.351], [0.706, 0.506], [0.461, 0.506]]) },
      { id: 'bed_east_strip', rows: 5, cols: 2, preTilled: true, quad: coreQuad([[0.680, 0.351], [0.748, 0.351], [0.796, 0.506], [0.715, 0.506]]) },
    ],
  },
  {
    id: 'zone_meadow_south',
    name: '南侧向阳草坪与溪畔',
    short: '南侧草坪',
    sub: '55格自由开垦草甸 · 全日照',
    desc: '从庭院木篱延伸至南溪木桥畔的辽阔向阳草甸，可自由除草平整并筑起连片木框花畦。',
    center: coreUv(0.600, 0.760),
    pin: [0.545, 0.705],
    lvl: 1,
    coins: 0,
    wood: 0,
    stone: 0,
    bonus: 0.06,
    sunlight: 92,
    sunBand: 'full',
    quads: [
      { id: 'meadow_south', rows: 3, cols: 5, preTilled: false, quad: coreQuad([[0.542, 0.530], [0.850, 0.530], [0.882, 0.640], [0.532, 0.642]]) },
      { id: 'meadow_outer_se', rows: 3, cols: 5, preTilled: false, quad: coreQuad([[0.452, 0.782], [0.955, 0.782], [0.968, 0.956], [0.445, 0.956]]) },
      { id: 'meadow_outer_sw', rows: 3, cols: 3, preTilled: false, quad: coreQuad([[0.035, 0.782], [0.355, 0.782], [0.345, 0.956], [0.025, 0.956]]) },
      { id: 'meadow_brook_sw', rows: 4, cols: 5, preTilled: false, quad: [[0.145, 0.748], [0.415, 0.748], [0.445, 0.912], [0.115, 0.912]] },
    ],
  },
  {
    id: 'zone_left',
    name: '西径长条花床',
    short: '西径花床',
    sub: '24格双列木框花床 · 半日照（扩建）',
    desc: '紧邻石屋小径与暖光路灯的两列狭长花床，受屋檐半荫庇护，最适合绣球、银莲花与月季。',
    center: coreUv(0.345, 0.535),
    pin: [0.382, 0.575],
    lvl: 1,
    coins: 240,
    wood: 6,
    stone: 4,
    bonus: 0.08,
    sunlight: 66,
    sunBand: 'partial',
    quads: [
      { id: 'bed_left_outer', rows: 6, cols: 2, preTilled: true, quad: coreQuad([[0.276, 0.350], [0.331, 0.350], [0.264, 0.656], [0.180, 0.656]]) },
      { id: 'bed_left_inner', rows: 6, cols: 2, preTilled: true, quad: coreQuad([[0.339, 0.350], [0.404, 0.350], [0.362, 0.656], [0.273, 0.656]]) },
    ],
  },
  {
    id: 'zone_meadow_west',
    name: '西翼樱树草甸',
    short: '樱树草甸',
    sub: '20格樱树林荫自由开垦区 · 散射光（扩建）',
    desc: '盛开粉樱树荫下的静谧野花草坡，柔和散射光与润泽微酸土壤，是晨露铃兰的理想栖地。',
    center: coreUv(0.065, 0.450),
    pin: [0.235, 0.468],
    lvl: 2,
    coins: 480,
    wood: 10,
    stone: 8,
    bonus: 0.10,
    sunlight: 42,
    sunBand: 'shade',
    quads: [
      { id: 'meadow_west', rows: 5, cols: 4, preTilled: false, quad: coreQuad([[0.018, 0.342], [0.252, 0.342], [0.158, 0.646], [0.014, 0.646]]) },
    ],
  },
  {
    id: 'zone_orchard_nw',
    name: '西苑樱林牧坡',
    short: '樱林牧坡',
    sub: '15格石墙外开阔花坡 · 半日照（扩建）',
    desc: '苔藓矮石墙与粉樱林北侧的开阔草坡，视野舒朗，适合成片栽植薰衣草与银莲花。',
    center: [0.145, 0.235],
    pin: [0.168, 0.238],
    lvl: 2,
    coins: 560,
    wood: 10,
    stone: 8,
    bonus: 0.09,
    sunlight: 70,
    sunBand: 'partial',
    quads: [
      { id: 'meadow_orchard_nw', rows: 3, cols: 5, preTilled: false, quad: [[0.048, 0.192], [0.235, 0.192], [0.228, 0.278], [0.036, 0.278]] },
    ],
  },
  {
    id: 'zone_meadow_east',
    name: '东侧微风坡地',
    short: '东侧坡地',
    sub: '20格开阔自然草坡 · 全日照（扩建）',
    desc: '庄园东侧木篱内的向阳缓坡，可连片自由开垦木框花畦或建造石砌花坛、攀援花架。',
    center: coreUv(0.920, 0.465),
    pin: [0.765, 0.492],
    lvl: 2,
    coins: 680,
    wood: 12,
    stone: 10,
    bonus: 0.08,
    sunlight: 86,
    sunBand: 'full',
    quads: [
      { id: 'meadow_east', rows: 5, cols: 4, preTilled: false, quad: coreQuad([[0.768, 0.314], [0.976, 0.314], [0.986, 0.618], [0.818, 0.618]]) },
    ],
  },
  {
    id: 'zone_hillside_east',
    name: '东麓暖阳草阶',
    short: '东麓草阶',
    sub: '20格远景向阳草甸 · 全日照（扩建）',
    desc: '庄园东侧木篱外沐浴金色夕照的辽阔坡地，适合大面积连片规模化种植向日葵与郁金香。',
    center: [0.855, 0.665],
    pin: [0.848, 0.668],
    lvl: 3,
    coins: 820,
    wood: 12,
    stone: 10,
    bonus: 0.10,
    sunlight: 90,
    sunBand: 'full',
    quads: [
      { id: 'meadow_hill_se', rows: 4, cols: 5, preTilled: false, quad: [[0.758, 0.592], [0.952, 0.592], [0.966, 0.748], [0.765, 0.748]] },
    ],
  },
  {
    id: 'zone_gh_yard',
    name: '温室门前花床',
    short: '温室前床',
    sub: '10格暖阳迎宾花床 · 全日照（扩建）',
    desc: '维多利亚玻璃温室正前方的向阳小花床，采光绝佳，天然提升高星花品率。',
    center: coreUv(0.722, 0.278),
    pin: [0.695, 0.402],
    lvl: 3,
    coins: 920,
    wood: 12,
    stone: 12,
    bonus: 0.12,
    sunlight: 94,
    sunBand: 'full',
    quads: [
      { id: 'bed_gh_front', rows: 2, cols: 5, preTilled: true, quad: coreQuad([[0.622, 0.258], [0.814, 0.258], [0.829, 0.298], [0.627, 0.298]]) },
    ],
  },
  {
    id: 'zone_gh',
    name: '阳光玻璃温室',
    short: '玻璃温室',
    sub: '12格四季恒温 · 生长 +35%（扩建）',
    desc: '复古金属框架与通透玻璃暖房，无视寒冬并加速 35% 生长，兼容全日照与散射光花卉。',
    center: coreUv(0.700, 0.202),
    pin: [0.635, 0.318],
    lvl: 3,
    coins: 1200,
    wood: 14,
    stone: 10,
    bonus: 0.35,
    sunlight: 76,
    sunBand: 'partial',
    gh: true,
    quads: [
      { id: 'bed_gh_in', rows: 3, cols: 4, preTilled: true, quad: coreQuad([[0.610, 0.166], [0.788, 0.166], [0.796, 0.238], [0.608, 0.238]]) },
    ],
  },
];

export const VARIANT_POOLS: Record<string, string[]> = {
  rose: ['pl_rose', 'pl_rose_v2', 'pl_rose_v3', 'pl_rose_v4', 'pl_rose_v5'],
  hydrangea_blue: ['pl_hydrangea', 'pl_hydrangea_v2'],
  hydrangea_pink: ['pl_hydrangea_pink', 'pl_hydrangea_pink_v2'],
  lavender: ['pl_lavender', 'pl_lavender_v2'],
  sunflower: ['pl_sunflower', 'pl_sunflower_v2'],
  tulip: ['pl_tulip', 'pl_tulip_v2'],
  cosmos: ['pl_cosmos', 'pl_cosmos_v2'],
  anemone: ['pl_anemone', 'pl_anemone_v2'],
  lily: ['pl_lily', 'pl_lily_v2'],
};

export function zonePlotCount(z: ZoneDef): number {
  let sum = 0;
  for (const q of z.quads) {
    for (let r = 0; r < q.rows; r++) {
      for (let c = 0; c < q.cols; c++) {
        if (q.id === 'meadow_south' && (r === 1 || r === 2) && (c === 2 || c === 3)) continue;
        sum++;
      }
    }
  }
  return sum;
}

export function getZoneDef(zoneId: string): ZoneDef | undefined {
  return ZONES.find((z) => z.id === zoneId);
}

export function bilerp(q: [number, number][], s: number, t: number): [number, number] {
  const [tl, tr, br, bl] = q;
  const tx = tl[0] + (tr[0] - tl[0]) * s;
  const ty = tl[1] + (tr[1] - tl[1]) * s;
  const bx = bl[0] + (br[0] - bl[0]) * s;
  const by = bl[1] + (br[1] - bl[1]) * s;
  return [tx + (bx - tx) * t, ty + (by - ty) * t];
}

export function pointInQuad(px: number, py: number, pts: [number, number][]): boolean {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const xi = pts[i][0];
    const yi = pts[i][1];
    const xj = pts[j][0];
    const yj = pts[j][1];
    if (yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi + 1e-9) + xi) {
      inside = !inside;
    }
  }
  return inside;
}

export function hash2(a: number, b: number, salt = 0): number {
  const n = Math.sin(a * 127.1 + b * 311.7 + salt * 74.7) * 43758.5453123;
  return n - Math.floor(n);
}

export function speciesSpriteKey(
  sp: SpeciesDef | null,
  ph = 6.8,
  variantSeed?: number,
): string {
  if (!sp) return 'pl_seedling';
  if (sp.isHybrid) return 'pl_hybrid';
  const poolKey =
    sp.id === 'hydrangea' ? (ph > 6.9 ? 'hydrangea_pink' : 'hydrangea_blue') : sp.id;
  const pool = VARIANT_POOLS[poolKey];
  if (!pool || pool.length === 0) return 'pl_' + sp.id;
  if (variantSeed === undefined) return pool[0];
  const idx = Math.abs(Math.floor(variantSeed * pool.length)) % pool.length;
  return pool[idx];
}

export const NAMED_HYBRID_RECIPES: Record<
  string,
  {
    parents: [string, string];
    name: string;
    latin: string;
    price: number;
    role: FloralRole;
    ittenHue: number;
    desc: string;
    clue: string;
  }
> = {
  hydrangea__rose: {
    parents: ['hydrangea', 'rose'],
    name: '星雾绯红绣球',
    latin: "Hydrangea × 'Starlight Mist'",
    price: 178,
    role: 'focal',
    ittenHue: 318,
    desc: '绣球球形与月季绯粉渐层交融，暖阳下宛如落霞星雾。',
    clue: '将夏季团簇灌木与古典三季香氛灌木置入育种台授粉融合。',
  },
  rose__sunflower: {
    parents: ['rose', 'sunflower'],
    name: '落日琥珀月季',
    latin: "Rosa × 'Amber Sunset'",
    price: 152,
    role: 'focal',
    ittenHue: 34,
    desc: '向日葵琥珀金光融入古典月季花瓣，温润沉静。',
    clue: '令重瓣香氛灌木吸纳盛夏喜光金盘花材的暖阳色泽。',
  },
  lavender__lily: {
    parents: ['lavender', 'lily'],
    name: '月影银铃穗',
    latin: "Lavandula × 'Lunar Bell'",
    price: 192,
    role: 'foliage',
    ittenHue: 232,
    desc: '银白铃状小花缀满花穗，柔和散发晚风香气。',
    clue: '结合向阳耐旱银紫花穗与林荫微酸阔叶垂铃，凝练双倍芳香骨架。',
  },
  anemone__tulip: {
    parents: ['anemone', 'tulip'],
    name: '琉璃霜冠银莲',
    latin: "Anemone × 'Frost Goblet'",
    price: 168,
    role: 'filler',
    ittenHue: 292,
    desc: '郁金香丝滑杯盏包裹墨蕊银莲，兼具春寒与秋霜清透质感。',
    clue: '将初春杯状球根与耐寒墨蕊球根跨季杂交，塑造高定过渡配花。',
  },
};

function circularMeanHue(h1: number, h2: number): number {
  const r1 = (h1 * Math.PI) / 180;
  const r2 = (h2 * Math.PI) / 180;
  const x = Math.cos(r1) + Math.cos(r2);
  const y = Math.sin(r1) + Math.sin(r2);
  if (Math.hypot(x, y) < 1e-4) return (h1 + 90) % 360;
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
}

export function makeHybridSpecies(a: SpeciesDef, b: SpeciesDef): SpeciesDef {
  const key = [a.id, b.id].sort().join('__');
  const combinedSeasons = Array.from(
    new Set([...(a.preferredSeasons ?? []), ...(b.preferredSeasons ?? [])]),
  );
  const balancedDur = Math.max(195, Math.round((a.dur + b.dur) * 0.88));
  const balancedSeedSec = Math.max(175, Math.round((a.bloomToSeedSec + b.bloomToSeedSec) * 0.82));
  const inheritedAromatic = Boolean(a.aromatic || b.aromatic);
  const n = NAMED_HYBRID_RECIPES[key];
  if (n) {
    return {
      id: `hyb_${key}`,
      name: n.name,
      latin: n.latin,
      cat: 'hybrid',
      sun: a.sun,
      preferredSun: a.preferredSun,
      preferredMoisture: [52, 88],
      preferredPh: [6.0, 7.2],
      preferredSeasons: combinedSeasons.length > 0 ? combinedSeasons : undefined,
      palette: a.palette ?? b.palette ?? 'pastel',
      floralRole: n.role,
      ittenHue: n.ittenHue,
      aromatic: inheritedAromatic,
      seasonTxt: '多季杂交（高肥珍品）',
      dur: balancedDur,
      bloomToSeedSec: balancedSeedSec,
      fertilityCost: 24,
      harvestMode: 'perennial',
      baseFlowerYield: 1,
      seedHarvestYield: [2, 3],
      seedPrice: Math.round(n.price * 0.52),
      sellPrice: n.price,
      rarity: 4,
      desc: n.desc,
      isHybrid: true,
    };
  }
  const price = Math.round((a.sellPrice + b.sellPrice) * 1.08);
  const role: FloralRole =
    a.floralRole === 'foliage' || b.floralRole === 'foliage'
      ? 'foliage'
      : a.floralRole === 'filler' && b.floralRole === 'filler'
        ? 'filler'
        : 'focal';
  return {
    id: `hyb_${key}`,
    name: `${a.name.slice(0, 2)}雾影${b.name.slice(-2)}`,
    latin: `${a.latin.split(' ')[0]} × ${b.latin.split(' ')[0].toLowerCase()}`,
    cat: 'hybrid',
    sun: a.sun,
    preferredSun: a.preferredSun,
    preferredMoisture: [50, 86],
    preferredPh: [6.0, 7.2],
    preferredSeasons: combinedSeasons.length > 0 ? combinedSeasons : undefined,
    palette: a.palette ?? b.palette ?? 'pastel',
    floralRole: role,
    ittenHue: Math.round(circularMeanHue(a.ittenHue ?? 20, b.ittenHue ?? 220)),
    aromatic: inheritedAromatic,
    seasonTxt: '多季杂交（高肥珍品）',
    dur: balancedDur,
    bloomToSeedSec: balancedSeedSec,
    fertilityCost: 22,
    harvestMode: 'perennial',
    baseFlowerYield: 1,
    seedHarvestYield: [2, 3],
    seedPrice: Math.round(price * 0.52),
    sellPrice: price,
    rarity: 3,
    desc: `由「${a.name}」与「${b.name}」孟德尔杂交培育的限定双色新品。`,
    isHybrid: true,
  };
}
