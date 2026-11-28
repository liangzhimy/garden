import type { FlowerSpecies } from '../types/game';

export const BASE_SPECIES: FlowerSpecies[] = [
  {
    id: 'hydrangea',
    name: '无尽夏绣球',
    latinName: 'Hydrangea macrophylla',
    category: 'shrub',
    silhouette: 'hydrangea',
    primaryColor: '#7b8fe8',
    secondaryColor: '#c3b5f5',
    foliageColor: '#3e6e48',
    sunlight: '半日照',
    bloomSeasons: ['spring', 'summer'],
    bloomSeasonText: '6–9月（春夏）',
    preferredPh: 'acidic',
    growthDurationSec: 42,
    seedPrice: 28,
    sellPrice: 68,
    rarity: 2,
    description: '花色会随土壤酸碱度微妙变幻：微酸性呈梦幻雾蓝，碱性则绽放温柔樱粉。',
    phColorShift: {
      acidic: '#6f92f0',
      neutral: '#9b82e0',
      alkaline: '#e486b0',
    },
  },
  {
    id: 'rose',
    name: '朱丽叶月季',
    latinName: "Rosa 'Juliet'",
    category: 'shrub',
    silhouette: 'rose',
    primaryColor: '#eb7f95',
    secondaryColor: '#f8c3b8',
    foliageColor: '#366040',
    sunlight: '全日照',
    bloomSeasons: ['spring', 'summer', 'autumn'],
    bloomSeasonText: '4–10月（三季）',
    preferredPh: 'neutral',
    growthDurationSec: 36,
    seedPrice: 25,
    sellPrice: 62,
    rarity: 2,
    description: '层叠饱满的经典杯状切花月季，散发清甜茶香，是花艺订单中最受欢迎的主花。',
  },
  {
    id: 'lavender',
    name: '狭叶薰衣草',
    latinName: 'Lavandula angustifolia',
    category: 'perennial',
    silhouette: 'lavender',
    primaryColor: '#8d6bd8',
    secondaryColor: '#b79cf0',
    foliageColor: '#5a7a68',
    sunlight: '全日照',
    bloomSeasons: ['spring', 'summer'],
    bloomSeasonText: '5–8月（春夏）',
    preferredPh: 'alkaline',
    growthDurationSec: 32,
    seedPrice: 20,
    sellPrice: 52,
    rarity: 1,
    description: '银灰叶片映衬纤细紫穗，微风拂过便涌起阵阵芳香，极适合大片花田成排种植。',
  },
  {
    id: 'sunflower',
    name: '梵高向日葵',
    latinName: 'Helianthus annuus',
    category: 'annual',
    silhouette: 'sunflower',
    primaryColor: '#f5b82e',
    secondaryColor: '#693d1c',
    foliageColor: '#4a7a3f',
    sunlight: '全日照',
    bloomSeasons: ['summer', 'autumn'],
    bloomSeasonText: '7–10月（夏秋）',
    preferredPh: 'neutral',
    growthDurationSec: 30,
    seedPrice: 18,
    sellPrice: 48,
    rarity: 1,
    description: '高挺明亮的金黄花盘，仿佛把庄园午后的阳光都收藏在了花瓣之间。',
  },
  {
    id: 'tulip',
    name: '柔雾郁金香',
    latinName: 'Tulipa gesneriana',
    category: 'bulb',
    silhouette: 'tulip',
    primaryColor: '#e95d62',
    secondaryColor: '#f8b97c',
    foliageColor: '#4c7a57',
    sunlight: '全日照',
    bloomSeasons: ['spring'],
    bloomSeasonText: '3–5月（春季）',
    preferredPh: 'neutral',
    growthDurationSec: 26,
    seedPrice: 22,
    sellPrice: 58,
    rarity: 2,
    description: '优雅挺拔的郁金香球根花卉，清晨微含露珠时花瓣泛出琥珀般的光泽。',
  },
  {
    id: 'cosmos',
    name: '樱粉波斯菊',
    latinName: 'Cosmos bipinnatus',
    category: 'annual',
    silhouette: 'cosmos',
    primaryColor: '#f29bc0',
    secondaryColor: '#f7d55e',
    foliageColor: '#4f854d',
    sunlight: '全日照',
    bloomSeasons: ['spring', 'summer', 'autumn'],
    bloomSeasonText: '5–10月（多季）',
    preferredPh: 'neutral',
    growthDurationSec: 22,
    seedPrice: 14,
    sellPrice: 38,
    rarity: 1,
    description: '轻盈灵动的羽状叶与舒展花瓣，生长迅速，最适合作为新手开垦后的第一片花海。',
  },
  {
    id: 'anemone',
    name: '墨蕊银莲花',
    latinName: 'Anemone coronaria',
    category: 'bulb',
    silhouette: 'anemone',
    primaryColor: '#f5f1e8',
    secondaryColor: '#22273a',
    foliageColor: '#3f6c4b',
    sunlight: '半日照',
    bloomSeasons: ['spring', 'autumn', 'winter'],
    bloomSeasonText: '3–5月、10–12月',
    preferredPh: 'neutral',
    growthDurationSec: 46,
    seedPrice: 36,
    sellPrice: 92,
    rarity: 3,
    description: '象牙白丝绒花瓣包裹着深蓝墨色花蕊，清冷雅致，在高级花束中极具辨识度。',
  },
  {
    id: 'lilyOfValley',
    name: '晨露铃兰',
    latinName: 'Convallaria majalis',
    category: 'perennial',
    silhouette: 'lilyOfValley',
    primaryColor: '#fbfaf3',
    secondaryColor: '#d7edd8',
    foliageColor: '#2f683c',
    sunlight: '散射光',
    bloomSeasons: ['spring'],
    bloomSeasonText: '4–6月（春季）',
    preferredPh: 'acidic',
    growthDurationSec: 52,
    seedPrice: 44,
    sellPrice: 115,
    rarity: 3,
    description: '垂挂如风铃的洁白小花，在荫凉或玻璃温室中长势极佳，象征归来的幸福。',
  },
];

interface NamedHybridRecipe {
  pair: [string, string];
  id: string;
  name: string;
  latinName: string;
  silhouette: FlowerSpecies['silhouette'];
  primaryColor: string;
  secondaryColor: string;
  foliageColor: string;
  rarity: 3 | 4;
  sellPrice: number;
  description: string;
}

export const NAMED_HYBRID_RECIPES: NamedHybridRecipe[] = [
  {
    pair: ['hydrangea', 'rose'],
    id: 'hybrid_starlight_hydrangea',
    name: '星雾绯红绣球',
    latinName: "Hydrangea × 'Starlight Mist'",
    silhouette: 'hydrangea',
    primaryColor: '#d678b8',
    secondaryColor: '#7ca7f5',
    foliageColor: '#34664a',
    rarity: 4,
    sellPrice: 175,
    description: '兼具绣球的繁盛球形与月季的绯粉渐层，黄昏灯光下宛如落霞星雾。',
  },
  {
    pair: ['rose', 'sunflower'],
    id: 'hybrid_amber_rose',
    name: '落日琥珀月季',
    latinName: "Rosa × 'Amber Sunset'",
    silhouette: 'rose',
    primaryColor: '#f28b42',
    secondaryColor: '#fadb78',
    foliageColor: '#3b643b',
    rarity: 3,
    sellPrice: 148,
    description: '将向日葵的炽金光晕融入月季花瓣，绽放如焦糖蜜橘般温润色泽。',
  },
  {
    pair: ['lavender', 'lilyOfValley'],
    id: 'hybrid_moonbell_lavender',
    name: '月影银铃穗',
    latinName: "Lavandula × 'Lunar Bell'",
    silhouette: 'lavender',
    primaryColor: '#c7b8f7',
    secondaryColor: '#f7f8ff',
    foliageColor: '#4c776b',
    rarity: 4,
    sellPrice: 190,
    description: '银白铃状小花缀满纤细花穗，微风中泛起月光般的珍珠质感。',
  },
  {
    pair: ['tulip', 'anemone'],
    id: 'hybrid_aurora_tulip',
    name: '霜墨极光郁金香',
    latinName: "Tulipa × 'Aurora Ink'",
    silhouette: 'tulip',
    primaryColor: '#f7e9dc',
    secondaryColor: '#c94068',
    foliageColor: '#3b6e52',
    rarity: 4,
    sellPrice: 182,
    description: '象牙瓣缘晕染深绯焰纹，带有银莲花般深邃沉静的花心。',
  },
  {
    pair: ['hydrangea', 'lavender'],
    id: 'hybrid_wisteria_hydrangea',
    name: '紫藤海蓝绣球',
    latinName: "Hydrangea × 'Wisteria Sea'",
    silhouette: 'hydrangea',
    primaryColor: '#7a68e0',
    secondaryColor: '#9dd6f5',
    foliageColor: '#426e58',
    rarity: 3,
    sellPrice: 155,
    description: '清冽海蓝与淡紫交织的梦幻花球，散发淡淡薰衣草冷香。',
  },
  {
    pair: ['cosmos', 'sunflower'],
    id: 'hybrid_honey_cosmos',
    name: '蜜桃朝阳波斯菊',
    latinName: "Cosmos × 'Honey Dawn'",
    silhouette: 'cosmos',
    primaryColor: '#f7a474',
    secondaryColor: '#ffe066',
    foliageColor: '#4c8048',
    rarity: 3,
    sellPrice: 128,
    description: '轻盈花瓣染上蜜桃与晨曦金边，花期持久且极具田园活力。',
  },
];

function mixHexColors(hexA: string, hexB: string, ratio = 0.5): string {
  const parse = (h: string) => {
    const clean = h.replace('#', '');
    return [
      parseInt(clean.slice(0, 2), 16),
      parseInt(clean.slice(2, 4), 16),
      parseInt(clean.slice(4, 6), 16),
    ];
  };
  const a = parse(hexA);
  const b = parse(hexB);
  const r = Math.round(a[0] * (1 - ratio) + b[0] * ratio);
  const g = Math.round(a[1] * (1 - ratio) + b[1] * ratio);
  const bl = Math.round(a[2] * (1 - ratio) + b[2] * ratio);
  return `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${bl.toString(16).padStart(2, '0')}`;
}

export function createHybridSpecies(parentA: FlowerSpecies, parentB: FlowerSpecies): FlowerSpecies {
  const sortedKey = [parentA.id, parentB.id].sort();
  const named = NAMED_HYBRID_RECIPES.find((r) => {
    const rp = [...r.pair].sort();
    return rp[0] === sortedKey[0] && rp[1] === sortedKey[1];
  });

  if (named) {
    return {
      id: named.id,
      name: named.name,
      latinName: named.latinName,
      category: 'hybrid',
      silhouette: named.silhouette,
      primaryColor: named.primaryColor,
      secondaryColor: named.secondaryColor,
      foliageColor: named.foliageColor,
      sunlight: parentA.sunlight,
      bloomSeasons: Array.from(new Set([...parentA.bloomSeasons, ...parentB.bloomSeasons])),
      bloomSeasonText: '多季花期（温室常开）',
      preferredPh: parentA.preferredPh,
      growthDurationSec: Math.round((parentA.growthDurationSec + parentB.growthDurationSec) * 0.55),
      seedPrice: Math.round(named.sellPrice * 0.45),
      sellPrice: named.sellPrice,
      rarity: named.rarity,
      description: named.description,
      isHybrid: true,
      parents: [parentA.id, parentB.id],
    };
  }

  const hybridId = `hybrid_${sortedKey[0]}__${sortedKey[1]}`;
  const prefix = parentA.name.slice(0, 2);
  const suffix = parentB.name.slice(-2);
  const primaryColor = mixHexColors(parentA.primaryColor, parentB.primaryColor, 0.42);
  const secondaryColor = mixHexColors(parentB.primaryColor, parentA.secondaryColor, 0.55);
  const baseSell = Math.round((parentA.sellPrice + parentB.sellPrice) * 1.15);

  return {
    id: hybridId,
    name: `${prefix}云锦${suffix}`,
    latinName: `${parentA.latinName.split(' ')[0]} × ${parentB.latinName.split(' ')[0].toLowerCase()}`,
    category: 'hybrid',
    silhouette: parentA.silhouette,
    primaryColor,
    secondaryColor,
    foliageColor: mixHexColors(parentA.foliageColor, parentB.foliageColor, 0.5),
    sunlight: parentA.sunlight,
    bloomSeasons: Array.from(new Set([...parentA.bloomSeasons, ...parentB.bloomSeasons])),
    bloomSeasonText: '多季花期（杂交改良）',
    preferredPh: 'neutral',
    growthDurationSec: Math.round((parentA.growthDurationSec + parentB.growthDurationSec) * 0.52),
    seedPrice: Math.round(baseSell * 0.45),
    sellPrice: baseSell,
    rarity: Math.min(4, Math.max(parentA.rarity, parentB.rarity) + 1) as 1 | 2 | 3 | 4,
    description: `由「${parentA.name}」与「${parentB.name}」杂交培育而成的庄园限定新品种，花色交融出柔和双色渐变。`,
    isHybrid: true,
    parents: [parentA.id, parentB.id],
  };
}
