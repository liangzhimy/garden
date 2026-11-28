import { describe, expect, it } from 'vitest';
import {
  buySeedPack,
  buySupply,
  canClaimStarterRescue,
  claimStarterRescue,
  getFlowerUnitPrice,
  sellAllHarvested,
  sellHarvestedFlower,
  unlockZone,
} from '../../src/core/economy';
import { createNewHomesteadState } from '../../src/core/saveManager';
import { harvestPlot } from '../../src/core/simulation';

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
});
