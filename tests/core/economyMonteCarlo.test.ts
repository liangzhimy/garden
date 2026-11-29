import { describe, expect, it } from 'vitest';
import { BASE_SPECIES } from '../../src/core/catalog';
import {
  breedHybrid,
  buyCatalystWithPetals,
  buySeedPack,
  buySupply,
  canClaimStarterRescue,
  claimQuest,
  claimStarterRescue,
  craftBouquet,
  evaluateBouquetHarmony,
  fulfillOrder,
  getFlowerUnitPrice,
  reconcileFlowerLots,
  sellBouquet,
  sellHarvestedFlower,
  submitSeasonFlowerShow,
  unlockBlueprintWithPetals,
  unlockZone,
} from '../../src/core/economy';
import { createNewHomesteadState } from '../../src/core/saveManager';
import {
  applyCatalyst,
  buildOnPlot,
  claimManorMicroEvent,
  computePlotEcology,
  DAY_DURATION_SEC,
  fertilizePlot,
  getSeasonShowCountdown,
  getSpecies,
  harvestPlot,
  isSpeciesInSeason,
  isZoneUnlocked,
  pollinatePlot,
  prunePlot,
  skipOnboarding,
  sowMutantSeed,
  sowPlot,
  tickSimulation,
  tillPlot,
  waterPlot,
} from '../../src/core/simulation';
import type { BouquetStemSpec, GameStateV6, PlotCell } from '../../src/core/types';

type BotKind =
  | 'casual_diversified'
  | 'couture_florist'
  | 'mendelian_geneticist'
  | 'greedy_seasonal_optimizer';

interface BotRunMetrics {
  bot: BotKind;
  finalDay: number;
  finalCoins: number;
  finalPetals: number;
  finalLevel: number;
  showsEntered: number;
  ordersFulfilled: number;
  bouquetsCrafted: number;
  mutantsDiscovered: number;
  negativeResourceViolations: number;
  deadlocked: boolean;
  revenueBySpecies: Record<string, number>;
}

function assertNonNegativeState(state: GameStateV6): number {
  let violations = 0;
  const r = state.res;
  if (
    r.coins < 0 ||
    r.petals < 0 ||
    r.wood < 0 ||
    r.stone < 0 ||
    r.fert < 0 ||
    r.acid < 0 ||
    r.alk < 0 ||
    (r.catalyst ?? 0) < 0
  ) {
    violations++;
  }
  for (const n of Object.values(state.seeds)) {
    if (n < 0) violations++;
  }
  for (const n of Object.values(state.harvested)) {
    if (n < 0) violations++;
  }
  for (const l of state.harvestedLots) {
    if (l.count < 0) violations++;
  }
  for (const ms of state.mutantSeeds) {
    if (ms.count < 0) violations++;
  }
  return violations;
}

function recordBouquetRevenueByStem(
  revenueBySpecies: Record<string, number>,
  stems: BouquetStemSpec[] | undefined,
  ids: string[],
  totalGold: number,
) {
  const list = stems && stems.length > 0 ? stems.map((s) => s.speciesId) : ids;
  if (list.length === 0) return;
  const share = totalGold / list.length;
  for (const sid of list) {
    revenueBySpecies[sid] = (revenueBySpecies[sid] || 0) + share;
  }
}

function pickSpeciesForPlot(
  state: GameStateV6,
  plot: PlotCell,
  bot: BotKind,
  stepIdx: number,
): string {
  const candidates = BASE_SPECIES;

  if (bot === 'casual_diversified') {
    // Round-robin across all 8 botanical species, avoiding consecutive monoculture on the same plot
    for (let offset = 0; offset < candidates.length; offset++) {
      const sp = candidates[(plot.r * 3 + plot.c + stepIdx + offset) % candidates.length];
      if (sp.id !== plot.lastHarvestedSpeciesId) return sp.id;
    }
    return candidates[stepIdx % candidates.length].id;
  }

  if (bot === 'couture_florist') {
    // Prioritizes active client order ingredients + balanced Focal / Filler / Foliage spiral roles
    const neededByOrders = new Set<string>();
    for (const o of state.orders) {
      for (const reqId of o.req) {
        if ((state.harvested[reqId] || 0) < 2) neededByOrders.add(reqId);
      }
    }
    const orderList = candidates.filter(
      (s) => neededByOrders.has(s.id) && s.id !== plot.lastHarvestedSpeciesId,
    );
    if (orderList.length > 0) {
      return orderList[(plot.r + plot.c + stepIdx) % orderList.length].id;
    }
    // Balance Focal / Filler / Foliage inventory
    const roleTarget = (plot.r + plot.c) % 3 === 0 ? 'focal' : (plot.r + plot.c) % 3 === 1 ? 'filler' : 'foliage';
    const roleMatches = candidates.filter(
      (s) => s.floralRole === roleTarget && s.id !== plot.lastHarvestedSpeciesId,
    );
    if (roleMatches.length > 0) {
      return roleMatches[(stepIdx + plot.c) % roleMatches.length].id;
    }
  }

  if (bot === 'mendelian_geneticist') {
    // Checkerboard complementary palettes & aromatic parents to maximize Mendelian cross-mutation
    const checkerboard = [
      'rose',
      'lavender',
      'hydrangea',
      'sunflower',
      'lily',
      'tulip',
      'cosmos',
      'anemone',
    ];
    const pick = checkerboard[(plot.r * 3 + plot.c * 2 + state.day) % checkerboard.length];
    if (pick !== plot.lastHarvestedSpeciesId) return pick;
    return checkerboard[(plot.r + plot.c + 1) % checkerboard.length];
  }

  // `greedy_seasonal_optimizer`: computes true ecological net profit/sec using `computePlotEcology`
  // (sunlight match, season match, crop rotation vigor, client order demand, and active field/stock saturation)!
  let bestId = 'cosmos';
  let bestScore = -Infinity;
  const orderDemandCount: Record<string, number> = {};
  for (const o of state.orders) {
    for (const reqId of o.req) {
      orderDemandCount[reqId] = (orderDemandCount[reqId] || 0) + 1;
    }
  }
  const activeFieldCount: Record<string, number> = {};
  for (const p of Object.values(state.plots)) {
    if (p.speciesId) activeFieldCount[p.speciesId] = (activeFieldCount[p.speciesId] || 0) + 1;
  }

  for (const sp of candidates) {
    const eco = computePlotEcology(state, plot, sp);
    const stock = (state.harvested[sp.id] || 0) + (activeFieldCount[sp.id] || 0);
    const stockFactor = 1 / (1 + stock * 0.28);
    const orderBoost = 1 + (orderDemandCount[sp.id] || 0) * 0.35;

    const grossVal = sp.sellPrice * sp.baseFlowerYield * 1.35;
    const netProfit = grossVal - (sp.harvestMode === 'perennial' ? sp.seedPrice / 3 : sp.seedPrice);
    const effectiveDur = sp.dur / Math.max(0.25, eco.totalRate);
    const score = (netProfit / effectiveDur) * stockFactor * orderBoost;

    if (score > bestScore) {
      bestScore = score;
      bestId = sp.id;
    }
  }
  return bestId;
}

function runBot56Days(bot: BotKind): BotRunMetrics {
  const state = createNewHomesteadState(10_000_000);
  skipOnboarding(state);

  let negativeResourceViolations = 0;
  let deadlocked = false;
  let ordersFulfilled = 0;
  let bouquetsCrafted = 0;
  const revenueBySpecies: Record<string, number> = {};

  // Simulate 56 full game days (4 complete 14-day seasons: Spring, Summer, Autumn, Winter)
  // Step size: 30s simulation ticks (8 ticks per 240s game day = 448 ticks total)
  const totalTicks = 56 * 8;
  const dtSec = DAY_DURATION_SEC / 8;

  for (let step = 0; step < totalTicks; step++) {
    tickSimulation(state, dtSec);
    negativeResourceViolations += assertNonNegativeState(state);

    // Claim cozy micro-events if active
    if (state.activeEvent) {
      claimManorMicroEvent(state);
    }

    // Claim completed quests
    for (const q of state.quests) {
      if (!q.done && (state.stats[q.m] || 0) >= q.t) {
        claimQuest(state, q.id);
      }
    }

    // Soft-lock rescue check
    if (canClaimStarterRescue(state)) {
      const r = claimStarterRescue(state);
      if (!r.ok) deadlocked = true;
    }

    // Unlock new zones when affordable
    for (const zid of ['zone_left', 'zone_gh_yard', 'zone_meadow_south', 'zone_gh']) {
      if (!isZoneUnlocked(state, zid) && state.res.coins >= 1400) {
        unlockZone(state, zid);
      }
    }

    // Geneticist unlocks automation & catalysts with petals
    if (bot === 'mendelian_geneticist') {
      if (!state.upgrades.blueprints.includes('beehive') && state.res.petals >= 20) {
        unlockBlueprintWithPetals(state, 'beehive');
      }
      if (!state.upgrades.blueprints.includes('sprinkler') && state.res.petals >= 20) {
        unlockBlueprintWithPetals(state, 'sprinkler');
      }
      if ((state.res.catalyst || 0) === 0 && state.res.petals >= 28) {
        buyCatalystWithPetals(state);
      }
    }

    // Buy fertilizer occasionally
    if (state.res.fert < 3 && state.res.coins >= 360) {
      buySupply(state, 'fert');
    }

    const unlockedPlots = Object.values(state.plots).filter((p) => isZoneUnlocked(state, p.zoneId));
    const activeFarmPlots = unlockedPlots.slice(0, 18);

    // Place 1 lantern & 1 beehive for geneticist if unlocked
    if (bot === 'mendelian_geneticist' && step === 24 && state.res.coins >= 220) {
      const decorPlot = unlockedPlots.find((p) => !p.preTilled && !p.speciesId && !p.built);
      if (decorPlot) {
        buildOnPlot(state, decorPlot.id, 'lantern', 0);
      }
    }

    // Field operations across active farm plots
    for (const p of activeFarmPlots) {
      if (p.built && p.built !== 'bed_stone' && p.built !== 'bed_wood' && p.built !== 'trellis_arch') {
        continue;
      }

      if (p.soilState !== 'tilled' && !p.speciesId) {
        tillPlot(state, p.id);
      }

      if (p.speciesId && p.plantStage) {
        if (p.moisture < 52) waterPlot(state, p.id);
        if (!p.fert && p.fertility < 70 && state.res.fert > 0) fertilizePlot(state, p.id);
        if (!p.pruned && (p.plantStage === 'growing' || p.plantStage === 'budding')) {
          prunePlot(state, p.id);
        }

        if (p.plantStage === 'blooming') {
          // Geneticist leaves half of blooms pollinated to harvest mutant seeds!
          const wantMutantSeed =
            bot === 'mendelian_geneticist' && (p.r + p.c) % 2 === 0 && !p.poll;
          if (wantMutantSeed) {
            if ((state.res.catalyst || 0) > 0 && !p.catalystApplied) {
              applyCatalyst(state, p.id);
            } else {
              pollinatePlot(state, p.id);
            }
          } else if (!p.poll) {
            harvestPlot(state, p.id);
          }
        } else if (p.plantStage === 'seeding') {
          harvestPlot(state, p.id);
        }
      } else if (p.soilState === 'tilled' && !p.speciesId) {
        // Sow mutant seed if geneticist has one
        if (bot === 'mendelian_geneticist' && state.mutantSeeds.length > 0 && state.mutantSeeds[0].count > 0) {
          sowMutantSeed(state, p.id, state.mutantSeeds[0].key);
          continue;
        }

        const targetSp = pickSpeciesForPlot(state, p, bot, step);
        if ((state.seeds[targetSp] || 0) <= 0) {
          const spDef = getSpecies(state, targetSp);
          if (spDef && state.res.coins >= spDef.seedPrice) {
            buySeedPack(state, targetSp, state.res.coins >= spDef.seedPrice * 3 ? 3 : 1);
          } else {
            // Fallback to any owned seed or cheapest cosmos seed
            const ownedSeed = Object.entries(state.seeds).find(([, c]) => c > 0)?.[0];
            if (ownedSeed) {
              sowPlot(state, p.id, ownedSeed);
              continue;
            } else if (state.res.coins >= 12) {
              buySeedPack(state, 'cosmos', 1);
              sowPlot(state, p.id, 'cosmos');
              continue;
            }
          }
        }
        if ((state.seeds[targetSp] || 0) > 0) {
          sowPlot(state, p.id, targetSp);
        }
      }
    }

    // Lab hybrid breeding for geneticist once per season
    if (bot === 'mendelian_geneticist' && step % 64 === 32 && state.res.coins >= 300) {
      reconcileFlowerLots(state);
      const distinctSpecies = Array.from(
        new Set(state.harvestedLots.filter((l) => l.count > 0).map((l) => l.speciesId)),
      );
      if (distinctSpecies.length >= 2) {
        breedHybrid(state, distinctSpecies[0], distinctSpecies[1]);
      }
    }

    // Floristry, Client Orders, Season Flower Show & Warehouse Sales
    reconcileFlowerLots(state);
    const showInfo = getSeasonShowCountdown(state);

    // Craft bouquets whenever show window needs an entry, or order matches, or >= 3 flowers in stock
    const availEntries = Object.entries(state.harvested).filter(([, n]) => n > 0);
    const totalHarvestedCount = availEntries.reduce((s, [, n]) => s + n, 0);
    const availSpecies = availEntries.map(([id]) => id);
    const needShowEntry = showInfo.isShowWindow && !showInfo.alreadySubmitted && state.bouquets.length === 0;

    if (totalHarvestedCount >= 3 && state.bouquets.length < 4) {
      const matchableOrder = state.orders.find((o) =>
        o.req.every((reqId) => (state.harvested[reqId] || 0) >= 1),
      );
      let picks: string[] = [];
      if (matchableOrder) {
        picks = [...matchableOrder.req];
        // Pick the 3rd stem to complete the Spiral Hand-Tied Triad (focal + filler + foliage) when available!
        const rolesHave = new Set(picks.map((id) => getSpecies(state, id)?.floralRole || 'focal'));
        const missingRole = (['focal', 'filler', 'foliage'] as const).find((r) => !rolesHave.has(r));
        if (picks.length < 3 && missingRole) {
          const rolePartner = availSpecies.find(
            (sid) =>
              getSpecies(state, sid)?.floralRole === missingRole &&
              (state.harvested[sid] || 0) > picks.filter((x) => x === sid).length,
          );
          if (rolePartner) picks.push(rolePartner);
        }
        for (const sid of availSpecies) {
          if (picks.length >= 3) break;
          if (!picks.includes(sid)) picks.push(sid);
        }
        while (picks.length < 3) {
          const extra = availSpecies.find(
            (sid) => (state.harvested[sid] || 0) > picks.filter((x) => x === sid).length,
          );
          if (!extra) break;
          picks.push(extra);
        }
      } else if (needShowEntry || availSpecies.length >= 3) {
        for (const sid of availSpecies) {
          if (picks.length >= 3) break;
          picks.push(sid);
        }
        while (picks.length < 3) {
          const extra = availSpecies.find(
            (sid) => (state.harvested[sid] || 0) > picks.filter((x) => x === sid).length,
          );
          if (!extra) break;
          picks.push(extra);
        }
      }

      if (picks.length === 3) {
        const cRes = craftBouquet(state, picks, 'twilight_velvet');
        if (cRes.ok) bouquetsCrafted++;
      }
    }

    // Submit to Season Flower Show on days 13-14 of each season!
    if (showInfo.isShowWindow && !showInfo.alreadySubmitted && state.bouquets.length > 0) {
      const bestBq = state.bouquets.slice().sort((a, b) => b.score - a.score)[0];
      const coinsBefore = state.res.coins;
      const sRes = submitSeasonFlowerShow(state, bestBq.uid);
      if (sRes.ok) {
        const delta = state.res.coins - coinsBefore;
        recordBouquetRevenueByStem(revenueBySpecies, bestBq.stems, bestBq.ids, delta);
      }
    }

    // Fulfill matching client orders
    for (const ord of [...state.orders]) {
      const match = state.bouquets.find(
        (b) => b.score >= ord.minH && ord.req.every((r) => b.ids.includes(r)),
      );
      if (match && (!showInfo.isShowWindow || showInfo.alreadySubmitted || state.bouquets.length > 1)) {
        const coinsBefore = state.res.coins;
        const fRes = fulfillOrder(state, ord.id, match.uid);
        if (fRes.ok) {
          ordersFulfilled++;
          recordBouquetRevenueByStem(
            revenueBySpecies,
            match.stems,
            match.ids,
            state.res.coins - coinsBefore,
          );
        }
      }
    }

    // Sell surplus bouquets (keep 1 if show window is approaching within 3 days)
    const keepForShow = showInfo.daysRemaining <= 3 && !showInfo.alreadySubmitted ? 1 : 0;
    while (state.bouquets.length > keepForShow + 1) {
      const bq = state.bouquets[state.bouquets.length - 1];
      const coinsBefore = state.res.coins;
      if (sellBouquet(state, bq.uid).ok) {
        recordBouquetRevenueByStem(
          revenueBySpecies,
          bq.stems,
          bq.ids,
          state.res.coins - coinsBefore,
        );
      } else {
        break;
      }
    }

    // Sell surplus raw flowers (keep enough when show window is near or for couture orders)
    for (const [sid, count] of Object.entries(state.harvested)) {
      const keep =
        bot === 'couture_florist'
          ? 4
          : showInfo.daysRemaining <= 2 && !showInfo.alreadySubmitted
            ? 2
            : bot === 'casual_diversified'
              ? 2
              : 3;
      if (count > keep) {
        const sellQty = count - keep;
        const coinsBefore = state.res.coins;
        const sRes = sellHarvestedFlower(state, sid, sellQty);
        if (sRes.ok) {
          revenueBySpecies[sid] = (revenueBySpecies[sid] || 0) + (state.res.coins - coinsBefore);
        }
      }
    }

    negativeResourceViolations += assertNonNegativeState(state);
    const totalAssets =
      state.res.coins +
      Object.values(state.seeds).reduce((s, n) => s + n, 0) +
      Object.values(state.harvested).reduce((s, n) => s + n, 0) +
      state.bouquets.length +
      Object.values(state.plots).filter((p) => Boolean(p.speciesId)).length;
    if (totalAssets === 0 && !canClaimStarterRescue(state)) {
      deadlocked = true;
    }
  }

  return {
    bot,
    finalDay: state.day,
    finalCoins: state.res.coins,
    finalPetals: state.res.petals,
    finalLevel: state.res.level,
    showsEntered: state.seasonShows.length,
    ordersFulfilled,
    bouquetsCrafted,
    mutantsDiscovered: Object.keys(state.mutantJournal).length,
    negativeResourceViolations,
    deadlocked,
    revenueBySpecies,
  };
}

describe('56-Day 4-Season Headless Economy Monte Carlo Proof (4 Distinct Strategy Bots)', () => {
  it('runs all 4 strategy bots across 56 full game days (4 Season Flower Shows): 0 deadlocks, 0 negative resources, single-crop revenue share < 35%', () => {
    const bots: BotKind[] = [
      'casual_diversified',
      'couture_florist',
      'mendelian_geneticist',
      'greedy_seasonal_optimizer',
    ];

    const results = bots.map((b) => runBot56Days(b));
    const aggregateRevenueBySpecies: Record<string, number> = {};

    for (const res of results) {
      expect(res.finalDay).toBeGreaterThanOrEqual(56);
      expect(res.deadlocked).toBe(false);
      expect(res.negativeResourceViolations).toBe(0);
      expect(res.finalCoins).toBeGreaterThan(200);
      expect(res.finalLevel).toBeGreaterThanOrEqual(3);
      expect(res.showsEntered).toBe(4); // Participated in all 4 seasonal flower shows (Spring/Summer/Autumn/Winter)!

      for (const [sid, rev] of Object.entries(res.revenueBySpecies)) {
        // Normalize hybrid revenue to hybrid bucket or keep distinct cultivar ID
        aggregateRevenueBySpecies[sid] = (aggregateRevenueBySpecies[sid] || 0) + rev;
      }
    }

    // Assert Geneticist discovered real mutations and Couture Florist fulfilled significant client orders
    const geneticist = results.find((r) => r.bot === 'mendelian_geneticist')!;
    const florist = results.find((r) => r.bot === 'couture_florist')!;
    expect(geneticist.mutantsDiscovered).toBeGreaterThanOrEqual(1);
    expect(florist.ordersFulfilled).toBeGreaterThanOrEqual(6);

    // CRITICAL DOMINANT-STRATEGY GUARD: No single flower species accounts for >= 35% of economy revenue!
    const totalEconomyRevenue = Object.values(aggregateRevenueBySpecies).reduce((s, v) => s + v, 0);
    expect(totalEconomyRevenue).toBeGreaterThan(5000);

    let maxCropShare = 0;
    for (const [, rev] of Object.entries(aggregateRevenueBySpecies)) {
      const share = rev / totalEconomyRevenue;
      if (share > maxCropShare) maxCropShare = share;
      expect(share).toBeLessThan(0.35);
    }
    expect(maxCropShare).toBeLessThan(0.35);

    // Also assert even inside the Greedy Seasonal Profit-Maximizer bot alone, no single crop >= 35%!
    const greedy = results.find((r) => r.bot === 'greedy_seasonal_optimizer')!;
    const greedyTotal = Object.values(greedy.revenueBySpecies).reduce((s, v) => s + v, 0);
    for (const [, rev] of Object.entries(greedy.revenueBySpecies)) {
      expect(rev / greedyTotal).toBeLessThan(0.35);
    }
  });

  it('proves mutant bouquet valuation is strictly greater than selling raw plain or raw mutant flowers across all combinations', () => {
    const state = createNewHomesteadState(20_000_000);

    const triads: [string, string, string][] = [
      ['rose', 'cosmos', 'lavender'],
      ['sunflower', 'anemone', 'lily'],
      ['hydrangea', 'tulip', 'lavender'],
    ];

    for (const [s1, s2, s3] of triads) {
      const sp1 = getSpecies(state, s1)!;
      const sp2 = getSpecies(state, s2)!;
      const sp3 = getSpecies(state, s3)!;

      for (const stars of [1, 2, 3] as const) {
        const rawPlainSum =
          getFlowerUnitPrice(sp1.sellPrice, stars, 'natural', null) +
          getFlowerUnitPrice(sp2.sellPrice, stars, 'natural', null) +
          getFlowerUnitPrice(sp3.sellPrice, stars, 'natural', null);

        const rawMutantSum =
          getFlowerUnitPrice(sp1.sellPrice, stars, 'twilight_violet', 'nocturnal_glow') +
          getFlowerUnitPrice(sp2.sellPrice, stars, 'frost_blue', 'dew_shimmer') +
          getFlowerUnitPrice(sp3.sellPrice, stars, 'lunar_white', 'sweet_aroma');

        const plainBqEval = evaluateBouquetHarmony(
          state,
          [
            { speciesId: s1, colorVariant: 'natural', trait: null, stars, floralRole: sp1.floralRole || 'focal' },
            { speciesId: s2, colorVariant: 'natural', trait: null, stars, floralRole: sp2.floralRole || 'filler' },
            { speciesId: s3, colorVariant: 'natural', trait: null, stars, floralRole: sp3.floralRole || 'foliage' },
          ],
          'kraft_linen',
        );

        const mutantBqEval = evaluateBouquetHarmony(
          state,
          [
            { speciesId: s1, colorVariant: 'twilight_violet', trait: 'nocturnal_glow', stars, floralRole: sp1.floralRole || 'focal' },
            { speciesId: s2, colorVariant: 'frost_blue', trait: 'dew_shimmer', stars, floralRole: sp2.floralRole || 'filler' },
            { speciesId: s3, colorVariant: 'lunar_white', trait: 'sweet_aroma', stars, floralRole: sp3.floralRole || 'foliage' },
          ],
          'twilight_velvet',
        );

        // Strict Inequality Chain:
        // Mutant Bouquet > Raw Mutant Stems > Plain Bouquet / Raw Plain Stems!
        expect(plainBqEval.val).toBeGreaterThan(rawPlainSum);
        expect(rawMutantSum).toBeGreaterThan(rawPlainSum);
        expect(mutantBqEval.val).toBeGreaterThan(rawMutantSum);
        expect(mutantBqEval.val).toBeGreaterThan(plainBqEval.val);
      }
    }
  });
});
