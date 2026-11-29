// Deterministic Mendelian & Epigenetic Field Breeding Matrix + Pedigree Clue System
// Replaces uniform modulo lottery with botanically deducible parent/pH/microclimate inheritance

import { BALANCE } from './balance';
import {
  ALL_TRAITS,
  BASE_SPECIES,
  COLOR_VARIANT_DEFS,
  FLOWER_TRAIT_DEFS,
  getZoneDef,
  MUTABLE_COLORS,
  NAMED_HYBRID_RECIPES,
} from './catalog';
import type {
  FlowerColorVariant,
  FlowerLotEntry,
  FlowerTrait,
  GameStateV6,
  PendingMutation,
  PlotCell,
  SpeciesDef,
} from './types';

export interface NearbyGeneticsContext {
  hasSprinkler: boolean;
  hasComposter: boolean;
  hasBeehive: boolean;
  hasLantern: boolean;
  adjacentDifferentBlooms: PlotCell[];
  adjacentMutantBlooms?: PlotCell[];
}

export interface MendelianProfile {
  mutationChance: number;
  colorWeights: Record<FlowerColorVariant, number>;
  colorProbs: Record<FlowerColorVariant, number>;
  dominantColor: FlowerColorVariant;
  traitWeights: Record<FlowerTrait, number>;
  traitProbs: Record<FlowerTrait, number>;
  dominantTrait: FlowerTrait;
  primaryPartnerId: string | null;
  microclimate: string[];
}

export interface BreedingClueCard {
  id: string;
  category: 'discovered_pedigree' | 'color_locus' | 'trait_locus' | 'hybrid_recipe';
  title: string;
  unlocked: boolean;
  badge: string;
  parentsLabel: string;
  conditionHint: string;
  swatch?: string;
}

/** High-entropy SplitMix32/Murmur3 avalanche hash -> uniform [0, 1) with zero sine-modulo aliasing */
export function mixHashU01(a: number, b: number, c = 0, salt = 0): number {
  let h = (Math.imul(Math.floor(a) | 0, 0x9e3779b1) ^ Math.imul(Math.floor(b) | 0, 0x85ebca6b)) >>> 0;
  h ^= Math.imul((Math.floor(c) | 0) + 0x27d4eb2d, 0xc2b2ae35) >>> 0;
  h ^= Math.imul((Math.floor(salt) | 0) + 0x165667b1, 0x9e3779b9) >>> 0;
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b) >>> 0;
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35) >>> 0;
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

export function stringHashInt(str: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}

function lookupSpeciesAny(state: GameStateV6, speciesId: string | null | undefined): SpeciesDef | null {
  if (!speciesId) return null;
  return (
    BASE_SPECIES.find((s) => s.id === speciesId) ??
    state.hybrids.find((s) => s.id === speciesId) ??
    null
  );
}

/**
 * Compute deterministic Mendelian & Epigenetic probability distributions for field cross-breeding.
 * Pure function: inspectable by UI, tests, and simulation alike.
 */
export function computeMendelianProfile(
  state: GameStateV6,
  plot: PlotCell,
  sp: SpeciesDef,
  nearby: NearbyGeneticsContext,
  isButterflyDay = false,
): MendelianProfile {
  const partners = nearby.adjacentDifferentBlooms;
  const mutantNeighbors = nearby.adjacentMutantBlooms ?? [];
  const hasPartner = partners.length > 0 || mutantNeighbors.length > 0;

  let chance = 0;
  if (plot.poll && (hasPartner || plot.catalystApplied || nearby.hasBeehive || nearby.hasLantern)) {
    chance = BALANCE.genetics.baseFieldMutationChance;
    if (hasPartner) chance += BALANCE.genetics.partnerMutationBonus;
    if (nearby.hasBeehive) chance += BALANCE.automation.beehiveMutationBonus;
    if (nearby.hasLantern) chance += BALANCE.automation.lanternMutationBonus;
    if (isButterflyDay) chance += BALANCE.genetics.butterflyDayBonus;
    if (plot.catalystApplied) chance += BALANCE.genetics.catalystBonus;
    chance = Math.min(BALANCE.genetics.maxMutationChance, chance);
  }

  const colorWeights: Record<FlowerColorVariant, number> = {
    natural: 0,
    frost_blue: 1.0,
    sunset_gold: 1.0,
    twilight_violet: 1.0,
    blush_sakura: 1.0,
    lunar_white: 1.0,
  };

  const partnerSpecs = partners
    .map((nb) => lookupSpeciesAny(state, nb.speciesId))
    .filter((x): x is SpeciesDef => Boolean(x));

  const primaryPartnerId = partnerSpecs[0]?.id ?? mutantNeighbors[0]?.speciesId ?? null;
  const palettes = new Set<string>([sp.palette ?? 'pastel']);
  for (const pSp of partnerSpecs) {
    palettes.add(pSp.palette ?? 'pastel');
    const bias = BALANCE.genetics.dominantParentBias;
    if (pSp.palette === 'cool') {
      colorWeights.frost_blue += bias * 0.85;
      colorWeights.twilight_violet += bias * 0.45;
    } else if (pSp.palette === 'warm') {
      colorWeights.sunset_gold += bias;
    } else if (pSp.palette === 'pastel') {
      colorWeights.blush_sakura += bias * 0.88;
    } else if (pSp.palette === 'ivory') {
      colorWeights.lunar_white += bias * 1.05;
    }
  }

  // Co-dominant anthocyanin x carotenoid / rosein cross -> Royal Twilight Violet!
  if (palettes.has('cool') && (palettes.has('warm') || palettes.has('pastel'))) {
    colorWeights.twilight_violet += BALANCE.genetics.dominantParentBias * 0.92;
  }

  // Epigenetic Soil pH & Microclimate Bias (real Hydrangea/Delphinium aluminum-anthocyanin chemistry)
  const microclimate: string[] = [];
  if (plot.ph <= 6.2) {
    colorWeights.frost_blue += BALANCE.genetics.phColorBias;
    microclimate.push(`微酸土 pH ${plot.ph.toFixed(1)}`);
  } else if (plot.ph >= 7.1) {
    colorWeights.blush_sakura += BALANCE.genetics.phColorBias;
    microclimate.push(`微碱土 pH ${plot.ph.toFixed(1)}`);
  } else {
    microclimate.push(`中性土 pH ${plot.ph.toFixed(1)}`);
  }

  const zone = getZoneDef(plot.zoneId);
  if (zone?.gh) {
    colorWeights.lunar_white += 2.4;
    microclimate.push('阳光玻璃温室');
  } else if (plot.sunlight <= 55) {
    colorWeights.lunar_white += 2.8;
    microclimate.push('林荫散射光');
  } else if (plot.sunlight >= 86 && state.tod !== 'evening') {
    colorWeights.sunset_gold += 2.0;
  }

  if (nearby.hasLantern || state.tod === 'evening') {
    colorWeights.twilight_violet += 2.8;
    if (nearby.hasLantern) microclimate.push('暖光庭灯');
  }
  if (nearby.hasBeehive) microclimate.push('木制蜂箱');
  if (nearby.hasSprinkler) microclimate.push('青铜喷淋器');
  if (nearby.hasComposter) microclimate.push('橡木堆肥箱');
  if (plot.catalystApplied) microclimate.push('基因催化露');

  // Direct Mendelian F1 Clonal Inheritance from already-mutated host or neighbor
  for (const src of [plot, ...partners, ...mutantNeighbors]) {
    if (src.colorVariant && src.colorVariant !== 'natural') {
      colorWeights[src.colorVariant] += 5.5;
    }
  }

  let colorSum = 0;
  let dominantColor: FlowerColorVariant = 'frost_blue';
  let bestColorW = -1;
  for (const c of MUTABLE_COLORS) {
    colorSum += colorWeights[c];
    if (colorWeights[c] > bestColorW) {
      bestColorW = colorWeights[c];
      dominantColor = c;
    }
  }
  const colorProbs: Record<FlowerColorVariant, number> = {
    natural: 0,
    frost_blue: colorWeights.frost_blue / colorSum,
    sunset_gold: colorWeights.sunset_gold / colorSum,
    twilight_violet: colorWeights.twilight_violet / colorSum,
    blush_sakura: colorWeights.blush_sakura / colorSum,
    lunar_white: colorWeights.lunar_white / colorSum,
  };

  // Trait Locus Weights
  const tb = BALANCE.genetics.microclimateTraitBias;
  const traitWeights: Record<FlowerTrait, number> = {
    dew_shimmer: 1.0,
    nocturnal_glow: 1.0,
    twin_bloom: 1.0,
    sweet_aroma: 1.0,
  };

  if (nearby.hasLantern) traitWeights.nocturnal_glow += tb * 1.15;
  if (state.tod === 'evening') traitWeights.nocturnal_glow += tb * 0.65;

  if (sp.aromatic) traitWeights.sweet_aroma += tb * 0.7;
  for (const pSp of partnerSpecs) {
    if (pSp.aromatic) traitWeights.sweet_aroma += tb * 0.95;
  }
  if (nearby.hasBeehive) traitWeights.sweet_aroma += tb * 0.48;

  if (plot.fertility >= 80 || plot.fert) traitWeights.twin_bloom += tb * 0.92;
  if (nearby.hasComposter || plot.built === 'trellis_arch' || plot.built === 'bed_stone') {
    traitWeights.twin_bloom += tb * 0.62;
  }

  if (plot.moisture >= 80 || state.weather === 'rain' || nearby.hasSprinkler) {
    traitWeights.dew_shimmer += tb * 0.92;
  }
  if (state.tod === 'morning') traitWeights.dew_shimmer += tb * 0.5;

  for (const src of [plot, ...partners, ...mutantNeighbors]) {
    if (src.trait) {
      traitWeights[src.trait] += 5.0;
    }
  }

  let traitSum = 0;
  let dominantTrait: FlowerTrait = 'dew_shimmer';
  let bestTraitW = -1;
  for (const t of ALL_TRAITS) {
    traitSum += traitWeights[t];
    if (traitWeights[t] > bestTraitW) {
      bestTraitW = traitWeights[t];
      dominantTrait = t;
    }
  }
  const traitProbs: Record<FlowerTrait, number> = {
    dew_shimmer: traitWeights.dew_shimmer / traitSum,
    nocturnal_glow: traitWeights.nocturnal_glow / traitSum,
    twin_bloom: traitWeights.twin_bloom / traitSum,
    sweet_aroma: traitWeights.sweet_aroma / traitSum,
  };

  return {
    mutationChance: chance,
    colorWeights,
    colorProbs,
    dominantColor,
    traitWeights,
    traitProbs,
    dominantTrait,
    primaryPartnerId,
    microclimate,
  };
}

/** Deterministic Mendelian field cross-breeding sampler invoked when a pollinated bloom enters seeding */
export function rollMendelianFieldMutation(
  state: GameStateV6,
  plot: PlotCell,
  sp: SpeciesDef,
  nearby: NearbyGeneticsContext,
  isButterflyDay = false,
): PendingMutation | null {
  const profile = computeMendelianProfile(state, plot, sp, nearby, isButterflyDay);
  if (profile.mutationChance <= 0) return null;

  const spHash = stringHashInt(sp.id) ^ stringHashInt(profile.primaryPartnerId ?? 'self');
  const mutCount = state.stats.mutate || 0;
  const occurRoll = mixHashU01(
    plot.r * 31 + state.day * 17,
    plot.c * 37 + mutCount * 13,
    spHash,
    101,
  );
  if (occurRoll >= profile.mutationChance) return null;

  // Sample colorVariant from Mendelian CDF
  const colorRoll = mixHashU01(plot.r + state.day * 23, plot.c * 41 + mutCount, spHash, 211);
  let accC = 0;
  let chosenColor: FlowerColorVariant = profile.dominantColor;
  for (const c of MUTABLE_COLORS) {
    accC += profile.colorProbs[c];
    if (colorRoll <= accC + 1e-9) {
      chosenColor = c;
      break;
    }
  }

  // Sample rare trait from Microclimate CDF
  const guaranteeTrait = Boolean(plot.catalystApplied || nearby.hasLantern || nearby.hasBeehive);
  const traitGateRoll = mixHashU01(plot.c * 29 + state.day, plot.r * 47 + mutCount, spHash, 307);
  let chosenTrait: FlowerTrait | null = null;
  if (guaranteeTrait || traitGateRoll < 0.68) {
    const traitCdfRoll = mixHashU01(state.day * 19 + plot.r, plot.c * 53 + mutCount, spHash, 401);
    let accT = 0;
    chosenTrait = profile.dominantTrait;
    for (const t of ALL_TRAITS) {
      accT += profile.traitProbs[t];
      if (traitCdfRoll <= accT + 1e-9) {
        chosenTrait = t;
        break;
      }
    }
  }

  return {
    speciesId: sp.id,
    colorVariant: chosenColor,
    trait: chosenTrait,
    partnerSpeciesId: profile.primaryPartnerId,
    soilPh: +plot.ph.toFixed(1),
    microclimate: profile.microclimate,
  };
}

/** Predict Mendelian inheritance when cross-breeding two harvested flower lots in the Breeding Lab */
export function predictLabBreeding(
  spA: SpeciesDef,
  spB: SpeciesDef,
  lotA?: Pick<FlowerLotEntry, 'colorVariant' | 'trait' | 'stars'> | null,
  lotB?: Pick<FlowerLotEntry, 'colorVariant' | 'trait' | 'stars'> | null,
): {
  dominantColor: FlowerColorVariant;
  dominantTrait: FlowerTrait;
  bonusMutantSeedChance: number;
} {
  const weights: Record<FlowerColorVariant, number> = {
    natural: 0,
    frost_blue: 1,
    sunset_gold: 1,
    twilight_violet: 1,
    blush_sakura: 1,
    lunar_white: 1,
  };
  for (const sp of [spA, spB]) {
    if (sp.palette === 'cool') {
      weights.frost_blue += 3.2;
      weights.twilight_violet += 2.2;
    } else if (sp.palette === 'warm') {
      weights.sunset_gold += 3.8;
    } else if (sp.palette === 'pastel') {
      weights.blush_sakura += 3.4;
    } else if (sp.palette === 'ivory') {
      weights.lunar_white += 4.0;
    }
  }
  if (
    (spA.palette === 'cool' && (spB.palette === 'warm' || spB.palette === 'pastel')) ||
    (spB.palette === 'cool' && (spA.palette === 'warm' || spA.palette === 'pastel'))
  ) {
    weights.twilight_violet += 3.6;
  }
  for (const lot of [lotA, lotB]) {
    if (lot?.colorVariant && lot.colorVariant !== 'natural') {
      weights[lot.colorVariant] += 6.0;
    }
  }

  let dominantColor: FlowerColorVariant = 'twilight_violet';
  let bestW = -1;
  for (const c of MUTABLE_COLORS) {
    if (weights[c] > bestW) {
      bestW = weights[c];
      dominantColor = c;
    }
  }

  const tWeights: Record<FlowerTrait, number> = {
    dew_shimmer: 1.2,
    nocturnal_glow: 1.0,
    twin_bloom: 1.5,
    sweet_aroma: (spA.aromatic ? 3.5 : 1) + (spB.aromatic ? 3.5 : 0),
  };
  for (const lot of [lotA, lotB]) {
    if (lot?.trait) tWeights[lot.trait] += 5.5;
    if (lot?.stars === 3) tWeights.dew_shimmer += 1.8;
  }

  let dominantTrait: FlowerTrait = 'sweet_aroma';
  let bestTW = -1;
  for (const t of ALL_TRAITS) {
    if (tWeights[t] > bestTW) {
      bestTW = tWeights[t];
      dominantTrait = t;
    }
  }

  let bonusMutantSeedChance = 0.35;
  for (const lot of [lotA, lotB]) {
    if (!lot) continue;
    if (lot.colorVariant !== 'natural') bonusMutantSeedChance += 0.35;
    if (lot.trait) bonusMutantSeedChance += 0.35;
    if (lot.stars === 3) bonusMutantSeedChance += 0.15;
  }
  bonusMutantSeedChance = Math.min(1.0, bonusMutantSeedChance);

  return { dominantColor, dominantTrait, bonusMutantSeedChance };
}

/** Generate structured Breeding Pedigree Clue Cards for the Botanical Journal */
export function getBreedingClueCards(state: GameStateV6): BreedingClueCard[] {
  const cards: BreedingClueCard[] = [];

  // 1. Discovered Pedigrees (from pedigreeJournal & mutantJournal)
  for (const rec of Object.values(state.pedigreeJournal || {})) {
    const hostSp = lookupSpeciesAny(state, rec.speciesId);
    const partSp = lookupSpeciesAny(state, rec.partnerSpeciesId);
    const cDef = COLOR_VARIANT_DEFS[rec.colorVariant];
    const tDef = rec.trait ? FLOWER_TRAIT_DEFS[rec.trait] : null;
    cards.push({
      id: `ped_${rec.key}`,
      category: 'discovered_pedigree',
      title:
        rec.kind === 'hybrid'
          ? `杂交谱系 · ${hostSp?.name ?? rec.speciesId}`
          : `变异谱系 · ${cDef.name}${tDef ? `·${tDef.name}` : ''}·${hostSp?.name.slice(-3) ?? ''}`,
      unlocked: true,
      badge: `第${rec.discoveredDay}日破译`,
      parentsLabel: partSp
        ? `${hostSp?.name ?? rec.speciesId} × ${partSp.name}`
        : `${hostSp?.name ?? rec.speciesId}（自花催化）`,
      conditionHint:
        rec.microclimate.length > 0
          ? `记录环境：${rec.microclimate.join(' · ')}`
          : `记录酸碱度：pH ${rec.soilPh.toFixed(1)}`,
      swatch: cDef.swatch,
    });
  }

  // 2. Mendelian Color Locus Clue Cards (Unlocked count vs Ecological Hint)
  const colorHints: Record<FlowerColorVariant, { parents: string; hint: string }> = {
    natural: { parents: '原生花种', hint: '自然培育' },
    frost_blue: {
      parents: '任意母本 × 冷调邻株（绣球 / 薰衣草）',
      hint: '铝离子花青素络合：调酸土壤至 pH ≤ 6.1 并与冷色系盛开花相邻授粉。',
    },
    sunset_gold: {
      parents: '任意母本 × 暖阳邻株（向日葵 / 郁金香）',
      hint: '类胡萝卜素显性富集：在全日照暖阳花床与暖色系花卉相邻授粉。',
    },
    twilight_violet: {
      parents: '冷调花材 × 暖调/粉调花材',
      hint: '双色素共显性：冷暖色系跨色相邻，辅以暖光庭灯或暮色灯夜授粉。',
    },
    blush_sakura: {
      parents: '任意母本 × 柔粉邻株（月季 / 波斯菊）',
      hint: '微碱花色苷偏移：调碱土壤至 pH ≥ 7.1 并与柔粉色系花卉相邻授粉。',
    },
    lunar_white: {
      parents: '任意母本 × 素白邻株（铃兰 / 银莲花）',
      hint: '林荫隐性纯化：在樱树散射光林荫或玻璃温室中与素白花材相邻授粉。',
    },
  };

  for (const c of MUTABLE_COLORS) {
    const cDef = COLOR_VARIANT_DEFS[c];
    const matched = Object.values(state.mutantJournal || {}).filter(
      (m) => m.disc && m.colorVariant === c,
    );
    cards.push({
      id: `clue_color_${c}`,
      category: 'color_locus',
      title: `色系基因 · ${cDef.name}`,
      unlocked: matched.length > 0,
      badge: matched.length > 0 ? `已收录 ${matched.length} 种` : '未破译 · 生态线索',
      parentsLabel: colorHints[c].parents,
      conditionHint: colorHints[c].hint,
      swatch: cDef.swatch,
    });
  }

  // 3. Rare Trait Locus Clue Cards
  const traitHints: Record<FlowerTrait, { parents: string; hint: string }> = {
    dew_shimmer: {
      parents: '高湿润土 / 细雨晨曦花株',
      hint: '保持土壤湿度 ≥ 80%（或配青铜喷淋器 / 晨曦细雨天）结种易凝结晨露微光。',
    },
    nocturnal_glow: {
      parents: '暖光庭灯 3×3 覆盖花株',
      hint: '在花床旁安置「暖光庭灯」招引萤火，于灯夜授粉结种大幅偏置夜光花瓣。',
    },
    twin_bloom: {
      parents: '沃土高肥 / 花架攀援花株',
      hint: '保持肥沃度 ≥ 80%（施肥或橡木堆肥箱 / 石砌花坛）激发并蒂双生重瓣。',
    },
    sweet_aroma: {
      parents: '芳香亲本（薰衣草 / 月季 / 铃兰）+ 蜂箱',
      hint: '与自带香氛的花卉相邻并配置「木制蜂箱」访花授粉，定向遗传沁心香氛。',
    },
  };

  for (const t of ALL_TRAITS) {
    const tDef = FLOWER_TRAIT_DEFS[t];
    const matched = Object.values(state.mutantJournal || {}).filter(
      (m) => m.disc && m.trait === t,
    );
    cards.push({
      id: `clue_trait_${t}`,
      category: 'trait_locus',
      title: `词条基因 · ${tDef.icon}${tDef.name}`,
      unlocked: matched.length > 0,
      badge: matched.length > 0 ? `已收录 ${matched.length} 种` : `未破译 · 花束+${tDef.bouquetBonus}`,
      parentsLabel: traitHints[t].parents,
      conditionHint: traitHints[t].hint,
    });
  }

  // 4. Named Hybrid Pedigree Clues
  for (const [key, rec] of Object.entries(NAMED_HYBRID_RECIPES)) {
    const hybId = `hyb_${key}`;
    const unlocked = Boolean(state.journal[hybId]?.disc || state.hybrids.some((h) => h.id === hybId));
    const spA = BASE_SPECIES.find((s) => s.id === rec.parents[0]);
    const spB = BASE_SPECIES.find((s) => s.id === rec.parents[1]);
    cards.push({
      id: `clue_hyb_${key}`,
      category: 'hybrid_recipe',
      title: unlocked ? `名品杂交 · ${rec.name}` : '名品杂交 · 未知秘谱',
      unlocked,
      badge: unlocked ? '已收录配方' : '育种台线索',
      parentsLabel: unlocked
        ? `${spA?.name ?? rec.parents[0]} × ${spB?.name ?? rec.parents[1]}`
        : `${spA?.sun ?? ''}花卉 × ${spB?.sun ?? ''}花卉`,
      conditionHint: unlocked ? rec.desc : rec.clue,
    });
  }

  return cards;
}
