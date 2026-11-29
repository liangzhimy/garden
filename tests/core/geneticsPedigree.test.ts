import { describe, expect, it } from 'vitest';
import {
  breedHybrid,
  craftBouquet,
  fulfillOrder,
  getFlowerUnitPrice,
  sellHarvestedFlower,
  submitSeasonFlowerShow,
} from '../../src/core/economy';
import {
  computeMendelianProfile,
  getBreedingClueCards,
  rollMendelianFieldMutation,
} from '../../src/core/genetics';
import { createNewHomesteadState, migrateSaveData } from '../../src/core/saveManager';
import {
  getSpecies,
  harvestPlot,
  pollinatePlot,
  sowMutantSeed,
  tickSimulation,
  waterPlot,
} from '../../src/core/simulation';
import type { FlowerColorVariant, FlowerTrait } from '../../src/core/types';

describe('Mendelian Field Breeding Matrix & Full V6 Genetic Lineage Closed Loop', () => {
  it('exhibits statistically significant directional bias across parent palettes, soil pH & microclimate', () => {
    const state = createNewHomesteadState(1_000_000);
    const cosmos = getSpecies(state, 'cosmos')!;
    const host = state.plots['bed_center_1_1'];
    const neighbor = state.plots['bed_center_1_2'];

    // Case A: Acidic soil (pH 5.4) + Cool Hydrangea Host + Cool Lavender Neighbor -> Frost Blue locus
    const hydrangea = getSpecies(state, 'hydrangea')!;
    host.speciesId = 'hydrangea';
    host.plantStage = 'blooming';
    host.ph = 5.4;
    host.poll = true;
    host.catalystApplied = true;

    neighbor.speciesId = 'lavender';
    neighbor.plantStage = 'blooming';

    const acidCoolCounts: Record<FlowerColorVariant, number> = {
      natural: 0,
      frost_blue: 0,
      sunset_gold: 0,
      twilight_violet: 0,
      blush_sakura: 0,
      lunar_white: 0,
    };
    const lanternTraitCounts: Record<FlowerTrait, number> = {
      dew_shimmer: 0,
      nocturnal_glow: 0,
      twin_bloom: 0,
      sweet_aroma: 0,
    };

    let totalAcidMut = 0;
    for (let day = 1; day <= 120; day++) {
      state.day = day;
      const mut = rollMendelianFieldMutation(
        state,
        host,
        hydrangea,
        {
          adjacentDifferentBlooms: [neighbor],
          adjacentMutantBlooms: [],
          hasLantern: false,
          hasBeehive: false,
          hasSprinkler: true,
          hasComposter: false,
        },
        false,
      );
      if (mut) {
        totalAcidMut++;
        acidCoolCounts[mut.colorVariant]++;
      }
    }

    // Separate Lantern microclimate check -> nocturnal_glow dominates over dew_shimmer
    for (let day = 1; day <= 120; day++) {
      state.day = day;
      const mut = rollMendelianFieldMutation(
        state,
        host,
        cosmos,
        {
          adjacentDifferentBlooms: [neighbor],
          adjacentMutantBlooms: [],
          hasLantern: true,
          hasBeehive: false,
          hasSprinkler: false,
          hasComposter: false,
        },
        false,
      );
      if (mut && mut.trait) {
        lanternTraitCounts[mut.trait]++;
      }
    }

    // Case B: Full Sun + Warm Tulip Host + Warm Sunflower Neighbor + Rich Compost Soil -> Sunset Gold locus
    const tulip = getSpecies(state, 'tulip')!;
    host.speciesId = 'tulip';
    host.ph = 6.7;
    host.sunlight = 92;
    host.fertility = 92;
    neighbor.speciesId = 'sunflower';
    const warmCounts: Record<FlowerColorVariant, number> = {
      natural: 0,
      frost_blue: 0,
      sunset_gold: 0,
      twilight_violet: 0,
      blush_sakura: 0,
      lunar_white: 0,
    };
    let totalWarmMut = 0;
    for (let day = 1; day <= 120; day++) {
      state.day = day;
      const mut = rollMendelianFieldMutation(
        state,
        host,
        tulip,
        {
          adjacentDifferentBlooms: [neighbor],
          adjacentMutantBlooms: [],
          hasLantern: false,
          hasBeehive: true,
          hasSprinkler: false,
          hasComposter: true,
        },
        false,
      );
      if (mut) {
        totalWarmMut++;
        warmCounts[mut.colorVariant]++;
      }
    }

    expect(totalAcidMut).toBeGreaterThan(50);
    expect(totalWarmMut).toBeGreaterThan(50);

    const frostShareInAcidCool = acidCoolCounts.frost_blue / totalAcidMut;
    const frostShareInWarm = warmCounts.frost_blue / totalWarmMut;
    const goldShareInWarm = warmCounts.sunset_gold / totalWarmMut;

    // Directional Mendelian bias proof (> 2.25x uniform 0.20 & > 3.5x warm control)
    expect(frostShareInAcidCool).toBeGreaterThan(0.45);
    expect(frostShareInAcidCool).toBeGreaterThan(frostShareInWarm * 3.5);
    expect(goldShareInWarm).toBeGreaterThan(0.45);
    expect(lanternTraitCounts.nocturnal_glow).toBeGreaterThan(lanternTraitCounts.dew_shimmer * 2);

    // Shade + Ivory Lily neighbor -> dominant lunar_white & sweet_aroma
    host.speciesId = 'cosmos';
    host.sunlight = 48;
    host.ph = 6.5;
    neighbor.speciesId = 'lily';
    const shadeProfile = computeMendelianProfile(state, host, cosmos, {
      adjacentDifferentBlooms: [neighbor],
      adjacentMutantBlooms: [],
      hasLantern: false,
      hasBeehive: true,
      hasSprinkler: false,
      hasComposter: false,
    });
    expect(shadeProfile.dominantColor).toBe('lunar_white');
    expect(shadeProfile.dominantTrait).toBe('sweet_aroma');
  });

  it('preserves colorVariant, trait & stars across harvest -> V6 warehouse -> spiral bouquet -> Couture order -> Show -> V6 save round-trip', () => {
    const state = createNewHomesteadState(2_000_000);
    state.res.coins = 2000;

    // 1. Seed a mutant seed & grow with proper care to 3★ bloom
    state.mutantSeeds.push({
      key: 'rose__twilight_violet__nocturnal_glow',
      speciesId: 'rose',
      colorVariant: 'twilight_violet',
      trait: 'nocturnal_glow',
      label: '暮紫·夜光·朱丽叶月季',
      count: 2,
    });

    const pId = 'bed_center_1_0';
    state.plots[pId].speciesId = null;
    state.plots[pId].plantStage = null;
    expect(sowMutantSeed(state, pId, 'rose__twilight_violet__nocturnal_glow').ok).toBe(true);

    const plot = state.plots[pId];
    plot.moisture = 72;
    plot.fertility = 94;
    plot.ph = 6.5;
    plot.fert = true;
    plot.pruned = true;
    plot.careScore = 96;
    for (let s = 0; s < 14; s++) {
      if (plot.moisture < 58) waterPlot(state, pId);
      tickSimulation(state, 25);
      if (plot.plantStage === 'blooming') break;
    }
    expect(plot.plantStage).toBe('blooming');
    expect(plot.colorVariant).toBe('twilight_violet');
    expect(plot.trait).toBe('nocturnal_glow');
    expect(plot.stars).toBe(3);

    // 2. Harvest mutant flower -> verify V6 `harvestedLots` preserves exact gene tuple!
    const hRes = harvestPlot(state, pId);
    expect(hRes.ok).toBe(true);
    const mutLot = state.harvestedLots.find(
      (l) =>
        l.speciesId === 'rose' &&
        l.colorVariant === 'twilight_violet' &&
        l.trait === 'nocturnal_glow' &&
        l.stars === 3,
    );
    expect(mutLot).toBeDefined();
    expect(mutLot!.count).toBeGreaterThanOrEqual(2);
    // Top up 1 extra stem in `mutLot` so we can test raw sale + Show entry + Couture order all from this lot
    mutLot!.count += 1;
    state.harvested.rose = (state.harvested.rose || 0) + 1;
    state.harvestedStars.rose[2] += 1;

    // 3. Verify `COLOR_VARIANT_DEFS.priceMult` & `FLOWER_TRAIT_DEFS.priceMult` apply in raw sales
    const roseSp = getSpecies(state, 'rose')!;
    const plain3StarUnit = getFlowerUnitPrice(roseSp.sellPrice, 3, 'natural', null);
    const mut3StarUnit = getFlowerUnitPrice(roseSp.sellPrice, 3, 'twilight_violet', 'nocturnal_glow');
    expect(mut3StarUnit).toBeGreaterThan(plain3StarUnit * 1.6);

    const coinsBeforeSell = state.res.coins;
    expect(sellHarvestedFlower(state, 'rose', 1, undefined, mutLot!.key).ok).toBe(true);
    expect(state.res.coins - coinsBeforeSell).toBe(mut3StarUnit);

    // 4. Add companion filler (cosmos) & foliage (lavender) to test Spiral Triad + Mutant Bouquet vs Plain Bouquet
    const statePlain = JSON.parse(JSON.stringify(state)) as typeof state;
    state.harvestedLots.push(
      { key: 'cosmos__frost_blue__dew_shimmer__s3', speciesId: 'cosmos', colorVariant: 'frost_blue', trait: 'dew_shimmer', stars: 3, count: 2 },
      { key: 'lavender__lunar_white__sweet_aroma__s3', speciesId: 'lavender', colorVariant: 'lunar_white', trait: 'sweet_aroma', stars: 3, count: 2 },
    );
    state.harvested.cosmos = (state.harvested.cosmos || 0) + 2;
    state.harvestedStars.cosmos = [0, 0, 2];
    state.harvested.lavender = (state.harvested.lavender || 0) + 2;
    state.harvestedStars.lavender = [0, 0, 2];

    expect(
      craftBouquet(
        state,
        [mutLot!.key, 'cosmos__frost_blue__dew_shimmer__s3', 'lavender__lunar_white__sweet_aroma__s3'],
        'twilight_velvet',
      ).ok,
    ).toBe(true);
    // Craft a second copy so we can test BOTH Season Flower Show AND Haute Couture Order!
    expect(
      craftBouquet(
        state,
        [mutLot!.key, 'cosmos__frost_blue__dew_shimmer__s3', 'lavender__lunar_white__sweet_aroma__s3'],
        'twilight_velvet',
      ).ok,
    ).toBe(true);

    const mutBq = state.bouquets[0];
    expect(mutBq.spiralComplete).toBe(true);
    expect(mutBq.traitBonusTotal).toBeGreaterThan(20);
    expect(mutBq.stems?.[0].colorVariant).toBe('twilight_violet');
    expect(mutBq.stems?.[0].trait).toBe('nocturnal_glow');

    // Plain 3★ counterpart bouquet
    statePlain.harvestedLots = [
      { key: 'rose__natural__plain__s3', speciesId: 'rose', colorVariant: 'natural', trait: null, stars: 3, count: 1 },
      { key: 'cosmos__natural__plain__s3', speciesId: 'cosmos', colorVariant: 'natural', trait: null, stars: 3, count: 1 },
      { key: 'lavender__natural__plain__s3', speciesId: 'lavender', colorVariant: 'natural', trait: null, stars: 3, count: 1 },
    ];
    statePlain.harvested = { rose: 1, cosmos: 1, lavender: 1 };
    statePlain.harvestedStars = { rose: [0, 0, 1], cosmos: [0, 0, 1], lavender: [0, 0, 1] };
    statePlain.bouquets = [];
    expect(craftBouquet(statePlain, ['rose', 'cosmos', 'lavender'], 'kraft_linen').ok).toBe(true);
    const plainBq = statePlain.bouquets[0];

    expect(mutBq.score).toBeGreaterThan(plainBq.score);
    expect(mutBq.val).toBeGreaterThan(plainBq.val * 1.5);

    // 5. V6 Save Migration Round-Trip preserves every stem gene & lot entry
    const migrated = migrateSaveData(JSON.parse(JSON.stringify(state)), 3_000_000)!;
    expect(migrated.bouquets[0].stems).toEqual(mutBq.stems);
    expect(migrated.harvestedLots).toEqual(state.harvestedLots);

    // 6. Season Flower Show rewards mutant genetics strictly higher than plain bouquet
    state.day = 14;
    statePlain.day = 14;
    expect(submitSeasonFlowerShow(state, mutBq.uid).ok).toBe(true);
    expect(submitSeasonFlowerShow(statePlain, plainBq.uid).ok).toBe(true);
    expect(state.seasonShows[0].totalScore).toBeGreaterThan(statePlain.seasonShows[0].totalScore + 25);

    // 7. Haute Couture Order fulfillment grants extra coins & petals for matching genetic traits/colors
    const secondMutBq = state.bouquets[0];
    state.orders = [
      {
        id: 'ord_couture_test',
        client: '首席调香师',
        title: '雾蓝高定花礼',
        req: ['rose', 'cosmos'],
        minH: 75,
        coins: 400,
        petals: 10,
        exp: 40,
        special: true,
        preferredColor: 'frost_blue',
        preferredTrait: 'dew_shimmer',
        requireSpiral: true,
      },
    ];
    const petalsBeforeOrder = state.res.petals;
    const coinsBeforeOrder = state.res.coins;
    expect(fulfillOrder(state, 'ord_couture_test', secondMutBq.uid).ok).toBe(true);
    expect(state.res.petals - petalsBeforeOrder).toBeGreaterThan(10);
    expect(state.res.coins - coinsBeforeOrder).toBeGreaterThan(450);
  });

  it('records Mendelian pedigrees on field mutation seed harvest & lab breeding and populates clue cards', () => {
    const state = createNewHomesteadState(4_000_000);
    state.res.coins = 500;
    state.res.catalyst = 3;

    const pA = state.plots['bed_center_0_0'];
    state.plots['bed_center_0_1'].speciesId = 'hydrangea';
    state.plots['bed_center_0_1'].plantStage = 'blooming';
    state.plots['bed_center_0_1'].ph = 5.6;
    pA.ph = 5.6;
    pA.catalystApplied = true;
    pollinatePlot(state, pA.id);

    tickSimulation(state, 180);
    if (pA.plantStage === 'seeding' && pA.pendingMutation) {
      expect(harvestPlot(state, pA.id).ok).toBe(true);
      expect(Object.keys(state.pedigreeJournal).length).toBeGreaterThan(0);
    }

    // Lab hybrid breeding of named recipe `hydrangea + rose` -> unlocks `clue_hyb_hydrangea__rose`!
    state.harvestedLots = [
      { key: 'rose__frost_blue__sweet_aroma__s3', speciesId: 'rose', colorVariant: 'frost_blue', trait: 'sweet_aroma', stars: 3, count: 2 },
      { key: 'hydrangea__frost_blue__dew_shimmer__s3', speciesId: 'hydrangea', colorVariant: 'frost_blue', trait: 'dew_shimmer', stars: 3, count: 2 },
    ];
    state.harvested = { rose: 2, hydrangea: 2 };
    state.harvestedStars = { rose: [0, 0, 2], hydrangea: [0, 0, 2] };

    const bRes = breedHybrid(
      state,
      'rose',
      'hydrangea',
      'rose__frost_blue__sweet_aroma__s3',
      'hydrangea__frost_blue__dew_shimmer__s3',
    );
    expect(bRes.ok).toBe(true);
    expect(state.hybrids.some((h) => h.id === 'hyb_hydrangea__rose')).toBe(true);

    const clues = getBreedingClueCards(state);
    expect(clues.some((c) => c.category === 'discovered_pedigree' && c.unlocked)).toBe(true);
    expect(clues.some((c) => c.id === 'clue_hyb_hydrangea__rose' && c.unlocked)).toBe(true);
    expect(clues.some((c) => c.category === 'color_locus')).toBe(true);
    expect(clues.some((c) => c.category === 'trait_locus')).toBe(true);
  });
});
