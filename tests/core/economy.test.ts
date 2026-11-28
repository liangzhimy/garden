import { describe, expect, it } from 'vitest';
import {
  buyCatalystWithPetals,
  buySeedPack,
  buySupply,
  canClaimStarterRescue,
  claimStarterRescue,
  craftBouquet,
  fulfillOrder,
  getFlowerUnitPrice,
  sellAllHarvested,
  sellBouquet,
  sellHarvestedFlower,
  submitSeasonFlowerShow,
  unlockBlueprintWithPetals,
  unlockGardenerAssistant,
  unlockZone,
  upgradeToolTier,
} from '../../src/core/economy';
import { createNewHomesteadState } from '../../src/core/saveManager';
import {
  computeScenicScore,
  getSeasonShowCountdown,
  getWeatherForecast,
  harvestPlot,
} from '../../src/core/simulation';

describe('V1.1 Economy Loop, Star Pricing, Expansion & Soft-Lock Protection', () => {
  it('harvesting ONLY deposits into warehouse without double-granting coins; selling yields star-scaled revenue', () => {
    const s = createNewHomesteadState(1000);
    const pid = 'bed_center_2_1'; // starter 2-star blooming cosmos
    const coinsBefore = s.res.coins;

    const hv = harvestPlot(s, pid);
    expect(hv.ok).toBe(true);
    // Strict decoupling: harvest does NOT grant coins directly!
    expect(s.res.coins).toBe(coinsBefore);
    expect(s.harvested.cosmos).toBeGreaterThanOrEqual(1);

    const sellRes = sellHarvestedFlower(s, 'cosmos', 1);
    expect(sellRes.ok).toBe(true);
    expect(s.harvested.cosmos).toBe(0);
    expect(s.res.coins).toBe(coinsBefore + getFlowerUnitPrice(36, 2));

    // Selling again when empty fails and never creates negative stock
    expect(sellHarvestedFlower(s, 'cosmos', 1).ok).toBe(false);
    expect(s.harvested.cosmos).toBe(0);
  });

  it('supports one-click sellAllHarvested across multiple species and star tiers', () => {
    const s = createNewHomesteadState(1000);
    s.harvested = { cosmos: 3, rose: 2 };
    s.harvestedStars = { cosmos: [1, 1, 1], rose: [0, 1, 1] };
    const expectedCoins =
      getFlowerUnitPrice(36, 1) +
      getFlowerUnitPrice(36, 2) +
      getFlowerUnitPrice(36, 3) +
      getFlowerUnitPrice(74, 2) +
      getFlowerUnitPrice(74, 3);

    const before = s.res.coins;
    const res = sellAllHarvested(s);
    expect(res.ok).toBe(true);
    expect(s.res.coins).toBe(before + expectedCoins);
    expect(s.harvested.cosmos).toBe(0);
    expect(s.harvested.rose).toBe(0);
  });

  it('enforces coins & resource checks for shop purchases and zone expansion', () => {
    const s = createNewHomesteadState(1000);
    s.res.coins = 100;

    expect(buySeedPack(s, 'lily', 5).ok).toBe(false); // 48*5=240 > 100
    expect(buySeedPack(s, 'cosmos', 2).ok).toBe(true); // 14*2=28
    expect(s.res.coins).toBe(72);

    expect(buySupply(s, 'fert').ok).toBe(true); // -60 coins -> 12
    expect(s.res.coins).toBe(12);
    expect(buySupply(s, 'fert').ok).toBe(false);

    // Zone expansion requires coins + wood + stone + level
    expect(unlockZone(s, 'zone_left').ok).toBe(false);
    s.res.coins = 300;
    s.res.wood = 10;
    s.res.stone = 10;
    const expRes = unlockZone(s, 'zone_left');
    expect(expRes.ok).toBe(true);
    expect(s.unlocked).toContain('zone_left');
    expect(s.res.coins).toBe(60);
  });

  it('activates soft-lock bankruptcy rescue when player has no coins, seeds, flowers, or crops', () => {
    const s = createNewHomesteadState(1000);
    expect(canClaimStarterRescue(s)).toBe(false);

    s.res.coins = 0;
    for (const k of Object.keys(s.seeds)) s.seeds[k] = 0;
    for (const p of Object.values(s.plots)) {
      p.speciesId = null;
      p.plantStage = null;
    }
    expect(canClaimStarterRescue(s)).toBe(true);

    const rescue = claimStarterRescue(s);
    expect(rescue.ok).toBe(true);
    expect(s.seeds.cosmos).toBe(3);
    expect(canClaimStarterRescue(s)).toBe(false);
  });

  it('P0: refreshes fulfilled florist orders dynamically, scales bouquets by star quality, and supports direct bouquet sale', () => {
    const s = createNewHomesteadState(1000);
    // Low-star vs high-star bouquet comparison
    s.harvested = { cosmos: 2, lavender: 2, rose: 2 };
    s.harvestedStars = { cosmos: [1, 0, 1], lavender: [1, 0, 1], rose: [1, 0, 1] };

    // First bouquet consumes highest stars (3★ each)
    expect(craftBouquet(s, ['cosmos', 'lavender', 'rose']).ok).toBe(true);
    // Second bouquet consumes remaining 1★ flowers
    expect(craftBouquet(s, ['cosmos', 'lavender', 'rose']).ok).toBe(true);
    expect(s.bouquets.length).toBe(2);
    const lowStarBq = s.bouquets[0];
    const highStarBq = s.bouquets[1];
    expect(highStarBq.score).toBeGreaterThan(lowStarBq.score);
    expect(highStarBq.val).toBeGreaterThan(lowStarBq.val);

    // Direct bouquet sale removes bouquet and pays its full val
    const coinsBeforeSell = s.res.coins;
    const sellBqRes = sellBouquet(s, lowStarBq.uid);
    expect(sellBqRes.ok).toBe(true);
    expect(s.res.coins).toBe(coinsBeforeSell + lowStarBq.val);
    expect(s.bouquets.length).toBe(1);

    // Fulfilling order o1 removes o1 and replenishes a fresh dynamic order (total stays 3)
    const oldOrderId = s.orders[0].id;
    const petalsBefore = s.res.petals;
    const fulRes = fulfillOrder(s, oldOrderId, highStarBq.uid);
    expect(fulRes.ok).toBe(true);
    expect(s.res.petals).toBeGreaterThan(petalsBefore);
    expect(s.orders.length).toBe(3);
    expect(s.orders.some((o) => o.id === oldOrderId)).toBe(false);
    // Cannot re-fulfill same old order ID
    expect(fulfillOrder(s, oldOrderId, highStarBq.uid).ok).toBe(false);
  });

  it('P0: provides opening swipeable bloom cluster, 3-day weather forecast, season show countdown, and scenic score', () => {
    const s = createNewHomesteadState(1000);
    const bloomingCount = Object.values(s.plots).filter((p) => p.plantStage === 'blooming').length;
    const threeStarCount = Object.values(s.plots).filter((p) => p.plantStage === 'blooming' && p.stars === 3).length;
    expect(bloomingCount).toBeGreaterThanOrEqual(6);
    expect(threeStarCount).toBeGreaterThanOrEqual(1);
    expect(s.quests.length).toBeGreaterThanOrEqual(8);

    const forecast = getWeatherForecast(s, 3);
    expect(forecast.length).toBe(3);
    expect(forecast[0].day).toBe(s.day);
    expect(forecast[1].day).toBe(s.day + 1);

    const show = getSeasonShowCountdown(s);
    expect(show.dayInSeason).toBe(1);
    expect(show.daysRemaining).toBe(13);
    expect(show.isShowWindow).toBe(false);

    s.day = 13;
    expect(getSeasonShowCountdown(s).isShowWindow).toBe(true);
    expect(computeScenicScore(s)).toBeGreaterThan(100);
  });

  it('P1: supports Petal Atelier Shop purchases (blueprints, catalyst, tool tiers, Flower Spirit)', () => {
    const s = createNewHomesteadState(1000);
    s.res.petals = 200;

    // Unlock sprinkler blueprint
    expect(unlockBlueprintWithPetals(s, 'sprinkler').ok).toBe(true);
    expect(s.upgrades.blueprints).toContain('sprinkler');
    expect(unlockBlueprintWithPetals(s, 'sprinkler').ok).toBe(false); // idempotent guard

    // Buy genetic catalyst pack (+3)
    const catBefore = s.res.catalyst || 0;
    expect(buyCatalystWithPetals(s).ok).toBe(true);
    expect(s.res.catalyst).toBe(catBefore + 3);

    // Upgrade tool tier 1 -> 2 -> 3
    s.res.coins = 3000;
    expect(s.upgrades.toolTier).toBe(1);
    expect(upgradeToolTier(s).ok).toBe(true);
    expect(s.upgrades.toolTier).toBe(2);
    expect(upgradeToolTier(s).ok).toBe(true);
    expect(s.upgrades.toolTier).toBe(3);
    expect(upgradeToolTier(s).ok).toBe(false); // capped at tier 3

    // Unlock Flower Spirit offline gardener
    expect(s.upgrades.gardenerUnlocked).toBe(false);
    expect(unlockGardenerAssistant(s).ok).toBe(true);
    expect(s.upgrades.gardenerUnlocked).toBe(true);
  });

  it('P2: recognizes bouquet palette/aroma themes and awards Season Flower Show medals & rewards', () => {
    const s = createNewHomesteadState(1000);
    // Craft an aromatic + cool-toned bouquet (lavender + hydrangea + lily)
    s.harvested = { lavender: 1, hydrangea: 1, lily: 1 };
    s.harvestedStars = { lavender: [0, 0, 1], hydrangea: [0, 0, 1], lily: [0, 0, 1] };
    expect(craftBouquet(s, ['lavender', 'hydrangea', 'lily']).ok).toBe(true);
    const bq = s.bouquets[0];
    expect(bq.themeLabel).toBeTruthy();
    expect(bq.score).toBeGreaterThanOrEqual(90);
    expect(bq.val).toBeGreaterThan(220);

    // Outside Day 13-14 show window -> blocked
    expect(submitSeasonFlowerShow(s, bq.uid).ok).toBe(false);

    // Inside Day 13-14 show window -> submits bouquet, awards medal, coins & petals, prevents double submit
    s.day = 13;
    const coinsBefore = s.res.coins;
    const petalsBefore = s.res.petals;
    const showRes = submitSeasonFlowerShow(s, bq.uid);
    expect(showRes.ok).toBe(true);
    expect(s.seasonShows.length).toBe(1);
    expect(s.res.coins).toBeGreaterThan(coinsBefore);
    expect(s.res.petals).toBeGreaterThan(petalsBefore);
    expect(s.bouquets.length).toBe(0);
    expect(getSeasonShowCountdown(s).alreadySubmitted).toBe(true);
    expect(submitSeasonFlowerShow(s, bq.uid).ok).toBe(false);
  });
});
