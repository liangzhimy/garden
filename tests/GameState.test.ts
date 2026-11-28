import { describe, expect, it } from 'vitest';
import { GameState } from '../src/engine/GameState';

describe('GameState core manor simulation', () => {
  it('initializes all 4 zones with 144 plots in Zone A and exactly 24 pre-tilled/planted plots', () => {
    const gs = new GameState(null);
    const zoneAPlots = gs.getAllPlots().filter((p) => p.zoneId === 'zone_a');
    expect(zoneAPlots.length).toBe(144);

    const readyOrPlanted = zoneAPlots.filter((p) => p.stage !== 'untilled');
    expect(readyOrPlanted.length).toBe(24);
    expect(gs.isZoneUnlocked('zone_a')).toBe(true);
    expect(gs.isZoneUnlocked('zone_b')).toBe(false);
    expect(gs.isZoneUnlocked('zone_greenhouse')).toBe(false);
  });

  it('runs complete in-place till -> sow -> water -> fertilize -> prune -> bloom -> harvest cycle', () => {
    const gs = new GameState(null);
    const targetId = 'zone_a_0_0'; // initially untilled
    expect(gs.getPlot(targetId)?.stage).toBe('untilled');

    const tillRes = gs.tillPlot(targetId);
    expect(tillRes.ok).toBe(true);
    expect(gs.getPlot(targetId)?.stage).toBe('tilled');

    const sowRes = gs.sowPlot(targetId, 'cosmos');
    expect(sowRes.ok).toBe(true);
    expect(gs.getPlot(targetId)?.stage).toBe('growing');

    const waterRes = gs.waterPlot(targetId);
    expect(waterRes.ok).toBe(true);
    expect(gs.getPlot(targetId)?.moisture).toBe(100);

    expect(gs.fertilizePlot(targetId).ok).toBe(true);
    expect(gs.prunePlot(targetId).ok).toBe(true);
    expect(gs.getPlot(targetId)?.stars).toBe(3);

    // Advance simulation until full bloom
    gs.tick(30);
    expect(gs.getPlot(targetId)?.stage).toBe('blooming');

    // Pollinate then harvest
    expect(gs.pollinatePlot(targetId).ok).toBe(true);
    const seedsBefore = gs.data.seeds['cosmos'];
    const harvestRes = gs.harvestPlot(targetId);
    expect(harvestRes.ok).toBe(true);
    expect(gs.data.seeds['cosmos']).toBe(seedsBefore + 1);
    expect(gs.getPlot(targetId)?.stage).toBe('tilled'); // annual resets to tilled bed
  });

  it('shifts Hydrangea bloom color dynamically with soil pH adjustments', () => {
    const gs = new GameState(null);
    const pid = 'zone_a_4_3'; // starter hydrangea
    const plot = gs.getPlot(pid)!;
    plot.soilPh = 5.8;
    const blue = gs.getPlotBloomColor(plot).primary;
    gs.adjustSoilPh(pid, 'alkaline');
    gs.adjustSoilPh(pid, 'alkaline');
    const pink = gs.getPlotBloomColor(plot).primary;
    expect(blue).not.toBe(pink);
  });

  it('executes batch operations across multiple plots cleanly', () => {
    const gs = new GameState(null);
    const ids = ['zone_a_0_1', 'zone_a_0_2', 'zone_a_0_3'];
    const res = gs.executeBatch(ids, ['till', 'sow', 'water'], 'lavender');
    expect(res.ok).toBe(true);
    for (const id of ids) {
      const p = gs.getPlot(id)!;
      expect(p.stage).toBe('growing');
      expect(p.speciesId).toBe('lavender');
      expect(p.moisture).toBe(100);
    }
  });

  it('unlocks Zone B when player has sufficient level and resources', () => {
    const gs = new GameState(null);
    gs.data.resources.level = 2;
    gs.data.resources.coins = 2000;
    gs.data.resources.wood = 20;
    gs.data.resources.stone = 20;
    const res = gs.unlockZone('zone_b');
    expect(res.ok).toBe(true);
    expect(gs.isZoneUnlocked('zone_b')).toBe(true);
    expect(gs.getZoneStats('zone_b').tilledOrPlanted).toBe(6);
  });

  it('breeds a named hybrid cultivar and crafts + fulfills a floral order', () => {
    const gs = new GameState(null);
    gs.data.harvested['hydrangea'] = 4;
    gs.data.harvested['rose'] = 4;
    const breedRes = gs.breedFlowers('hydrangea', 'rose');
    expect(breedRes.ok).toBe(true);
    expect(breedRes.newHybrid?.id).toBe('hybrid_starlight_hydrangea');
    expect(gs.data.seeds['hybrid_starlight_hydrangea']).toBe(3);

    const craftRes = gs.craftBouquet(['hydrangea', 'rose', 'lavender'], 'velvet');
    expect(craftRes.ok).toBe(true);
    const bouquet = gs.data.bouquets[0];
    expect(bouquet).toBeDefined();
    expect(bouquet.harmonyScore).toBeGreaterThanOrEqual(70);

    const orderRes = gs.fulfillOrder('ord_1', bouquet.uid);
    expect(orderRes.ok).toBe(true);
    expect(gs.data.stats.orderCount).toBe(1);
  });
});
