import { describe, expect, it } from 'vitest';
import {
  buySeedPack,
  buySupply,
  canClaimStarterRescue,
  claimQuest,
  sellAllHarvested,
  unlockZone,
} from '../../src/core/economy';
import { createNewHomesteadState } from '../../src/core/saveManager';
import {
  fertilizePlot,
  harvestPlot,
  isZoneUnlocked,
  prunePlot,
  sowPlot,
  tickSimulation,
  tillPlot,
  transplantPlot,
  waterPlot,
} from '../../src/core/simulation';

/**
 * Headless Playthrough Proof:
 * Simulates a brand-new player starting from wilderness (`createNewHomesteadState`),
 * using ONLY legal player actions to reclaim land, plant, tend, harvest, sell, buy seeds,
 * and expand into 2+ new manor zones without soft-locking or negative inventory.
 */
describe('Headless Economy Loop Playthrough Proof (Wilderness -> Expansion)', () => {
  it('completes full core loop from wilderness homestead to unlocking 2 new zones with positive ROI', () => {
    const s = createNewHomesteadState(1_000_000);
    expect(s.res.level).toBe(1);
    expect(s.res.coins).toBe(180);
    expect(s.unlocked).toEqual(['zone_main', 'zone_meadow_south']);

    const wildernessPool = Object.values(s.plots)
      .filter((p) => isZoneUnlocked(s, p.zoneId) && p.soilState === 'wilderness')
      .map((p) => p.id);
    expect(wildernessPool.length).toBeGreaterThanOrEqual(50);

    // 1. Reclaim 10 wilderness plots into tilled farmland
    let reclaimed = 0;
    for (const pid of wildernessPool.slice(0, 10)) {
      const r = tillPlot(s, pid);
      if (r.ok) reclaimed++;
    }
    expect(reclaimed).toBe(10);

    let totalHarvested = 0;
    let totalSoldCycles = 0;
    let didTransplant = false;

    // 2. Run 10 full growth-harvest-sell-reinvest cycles (~500 simulated seconds at 1x)
    for (let cycle = 0; cycle < 10; cycle++) {
      // Plant empty tilled plots using best available seeds
      const openPlots = Object.values(s.plots).filter(
        (p) => isZoneUnlocked(s, p.zoneId) && p.soilState === 'tilled' && !p.speciesId,
      );

      for (const p of openPlots.slice(0, 12)) {
        const pick = ['tulip', 'rose', 'lavender', 'sunflower', 'cosmos'].find(
          (id) => (s.seeds[id] || 0) > 0,
        );
        if (!pick) break;
        const r = sowPlot(s, p.id, pick);
        if (r.ok) {
          waterPlot(s, p.id);
          if (s.res.fert > 0 && p.fertility < 75) fertilizePlot(s, p.id);
        }
      }

      // Advance time smoothly while tending crops
      for (let step = 0; step < 36; step++) {
        tickSimulation(s, 1.5);
        for (const p of Object.values(s.plots)) {
          if (!isZoneUnlocked(s, p.zoneId) || !p.speciesId) continue;
          if (p.moisture < 55) waterPlot(s, p.id);
          if (p.plantStage === 'growing' && !p.pruned) prunePlot(s, p.id);
          // Perform at least one transplant mid-run to verify quest & transplant continuity
          if (!didTransplant && p.plantStage === 'seedling') {
            const emptyTarget = Object.values(s.plots).find(
              (t) => isZoneUnlocked(s, t.zoneId) && t.soilState === 'tilled' && !t.speciesId,
            );
            if (emptyTarget && transplantPlot(s, p.id, emptyTarget.id).ok) {
              didTransplant = true;
            }
          }
          if (p.plantStage === 'blooming') {
            if (harvestPlot(s, p.id).ok) totalHarvested++;
          }
        }
      }

      // Sell all harvested flowers in warehouse
      const sellRes = sellAllHarvested(s);
      if (sellRes.ok) totalSoldCycles++;

      // Claim any completed quests
      for (const q of s.quests) {
        if (!q.done && (s.stats[q.m] || 0) >= q.t) claimQuest(s, q.id);
      }

      // Expand into locked zones as soon as affordable
      for (const zid of ['zone_left', 'zone_meadow_west', 'zone_meadow_east']) {
        if (!isZoneUnlocked(s, zid)) {
          unlockZone(s, zid);
        }
      }

      // Reinvest profits into more seeds & fertilizer
      const totalSeeds = Object.values(s.seeds).reduce((a, b) => a + (b || 0), 0);
      if (totalSeeds < 10 && s.res.coins >= 120) {
        buySeedPack(s, 'tulip', 5);
      } else if (totalSeeds < 8 && s.res.coins >= 70) {
        buySeedPack(s, 'cosmos', 5);
      }
      if (s.res.fert < 3 && s.res.coins >= 220) {
        buySupply(s, 'fert');
      }

      // Invariants: zero negative coins/seeds/flowers and never soft-locked
      expect(s.res.coins).toBeGreaterThanOrEqual(0);
      expect(canClaimStarterRescue(s)).toBe(false);
      for (const n of Object.values(s.seeds)) expect(n).toBeGreaterThanOrEqual(0);
      for (const n of Object.values(s.harvested)) expect(n).toBeGreaterThanOrEqual(0);
    }

    // Objective Proof Assertions
    expect(totalHarvested).toBeGreaterThanOrEqual(15);
    expect(totalSoldCycles).toBeGreaterThanOrEqual(5);
    expect(didTransplant).toBe(true);
    expect(s.unlocked).toContain('zone_left');
    expect(s.unlocked.length).toBeGreaterThanOrEqual(4); // started with 2 -> expanded at least 2 new zones!
    expect(s.res.level).toBeGreaterThanOrEqual(2);
  });
});
