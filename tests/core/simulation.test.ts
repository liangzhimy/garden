import { describe, expect, it } from 'vitest';
import { ZONES } from '../../src/core/catalog';
import { createNewHomesteadState } from '../../src/core/saveManager';
import {
  adjustSoilPh,
  applyCatalyst,
  applyOfflineProgress,
  buildOnPlot,
  clearWilderness,
  computePlotEcology,
  DAY_DURATION_SEC,
  executeBatchAction,
  fertilizePlot,
  getSpecies,
  harvestPlot,
  pollinatePlot,
  prunePlot,
  restoreMeadowPlot,
  sowMutantSeed,
  sowPlot,
  tickSimulation,
  tillPlot,
  transplantPlot,
  waterPlot,
} from '../../src/core/simulation';

describe('V1.1 & V1.2 Headless Soil, Reclamation, 7-Stage Lifecycle, Transplant, Batch & Time Simulation', () => {
  it('enforces strict wilderness -> clear -> till -> sow flow and supports meadow restoration', () => {
    const s = createNewHomesteadState(1000);
    expect(ZONES.length).toBe(9);
    expect(Object.keys(s.plots).length).toBe(216);

    // Pre-tilled native wooden flowerbeds always start clean and cannot be reverted to meadow
    expect(s.plots['bed_center_2_4'].soilState).toBe('tilled');
    expect(restoreMeadowPlot(s, 'bed_center_2_4').ok).toBe(false);

    const pid = 'meadow_south_0_0';
    expect(s.plots[pid].soilState).toBe('wilderness');

    // Sow must refuse untilled wilderness
    expect(sowPlot(s, pid, 'cosmos').ok).toBe(false);

    // Clear wilderness -> cleared (+wood +stone)
    const woodBefore = s.res.wood;
    const clearRes = clearWilderness(s, pid);
    expect(clearRes.ok).toBe(true);
    expect(s.plots[pid].soilState).toBe('cleared');
    expect(s.res.wood).toBe(woodBefore + 1);

    // Sow still refuses cleared-but-untilled soil
    expect(sowPlot(s, pid, 'cosmos').ok).toBe(false);

    // Till -> tilled -> can restore to meadow when empty, or sow when tilled
    expect(tillPlot(s, pid).ok).toBe(true);
    expect(s.plots[pid].soilState).toBe('tilled');
    expect(restoreMeadowPlot(s, pid).ok).toBe(true);
    expect(s.plots[pid].soilState).toBe('wilderness');

    // Re-reclaim and sow -> planted plot cannot be reverted to meadow while growing
    expect(clearWilderness(s, pid).ok).toBe(true);
    expect(tillPlot(s, pid).ok).toBe(true);

    const seedsBefore = s.seeds.cosmos;
    const sowRes = sowPlot(s, pid, 'cosmos');
    expect(sowRes.ok).toBe(true);
    expect(s.seeds.cosmos).toBe(seedsBefore - 1);
    expect(s.plots[pid].plantStage).toBe('seed');
    expect(restoreMeadowPlot(s, pid).ok).toBe(false);
  });

  it('tracks independent 4-dimensional soil metrics (moisture, fertility, pH, sunlight) and impacts growth rate', () => {
    const s = createNewHomesteadState(1000);
    s.unlocked.push('zone_meadow_west'); // shade zone (sunlight=42)
    const sunPlot = s.plots['bed_center_2_3']; // full sun (sunlight=88)
    const shadePlot = s.plots['meadow_west_0_0']; // shade (sunlight=42)
    tillPlot(s, shadePlot.id);

    const lily = getSpecies(s, 'lily')!; // prefers shade & acidic pH 5.6..6.8
    const cosmos = getSpecies(s, 'cosmos')!; // prefers full sun

    // Sunlight match: lily prefers shade plot over full-sun plot; cosmos prefers full-sun plot over shade plot
    expect(computePlotEcology(s, shadePlot, lily).sunlightFactor).toBeGreaterThan(
      computePlotEcology(s, sunPlot, lily).sunlightFactor,
    );
    expect(computePlotEcology(s, sunPlot, cosmos).sunlightFactor).toBeGreaterThan(
      computePlotEcology(s, shadePlot, cosmos).sunlightFactor,
    );

    // Dry vs wet moisture & low vs high fertility impact total growth rate
    sunPlot.moisture = 18;
    sunPlot.fertility = 20;
    const poorRate = computePlotEcology(s, sunPlot, cosmos).totalRate;

    waterPlot(s, sunPlot.id);
    fertilizePlot(s, sunPlot.id);
    const richRate = computePlotEcology(s, sunPlot, cosmos).totalRate;
    expect(richRate).toBeGreaterThan(poorRate * 1.8);

    // pH adjustment modifies plot pH independently and consumes soil reagent
    const siblingPlot = s.plots['bed_center_2_4'];
    const phBefore = sunPlot.ph;
    expect(adjustSoilPh(s, sunPlot.id, 'acid').ok).toBe(true);
    expect(sunPlot.ph).toBeLessThan(phBefore);
    expect(siblingPlot.ph).toBe(phBefore);
  });

  it('progresses through all 7 botanical lifecycle stages and distinguishes flower harvest vs seed harvest', () => {
    const s = createNewHomesteadState(1000);
    const annualId = 'bed_center_2_3'; // tilled
    const perennialId = 'bed_center_2_4'; // tilled

    expect(sowPlot(s, annualId, 'cosmos').ok).toBe(true);
    expect(sowPlot(s, perennialId, 'lavender').ok).toBe(true);
    waterPlot(s, annualId);
    waterPlot(s, perennialId);

    const observedStages = new Set<string>();
    observedStages.add(s.plots[annualId].plantStage!);

    // Step in small increments to verify every intermediate stage is visited in order (medium-pace 2-5 min cycle)
    for (let i = 0; i < 220; i++) {
      tickSimulation(s, 1.0);
      if (s.plots[annualId].plantStage) observedStages.add(s.plots[annualId].plantStage!);
      if (s.plots[annualId].plantStage === 'growing' && !s.plots[annualId].pruned) {
        prunePlot(s, annualId);
      }
      if (s.plots[annualId].plantStage === 'blooming') break;
    }

    expect(observedStages.has('seed')).toBe(true);
    expect(observedStages.has('sprouting')).toBe(true);
    expect(observedStages.has('seedling')).toBe(true);
    expect(observedStages.has('growing')).toBe(true);
    expect(observedStages.has('budding')).toBe(true);
    expect(observedStages.has('blooming')).toBe(true);

    // Let cosmos pollinate and advance into `seeding` stage, then harvest seeds!
    expect(pollinatePlot(s, annualId).ok).toBe(true);
    for (let i = 0; i < 240; i++) {
      tickSimulation(s, 1.0);
      if (s.plots[annualId].plantStage === 'seeding') break;
    }
    expect(s.plots[annualId].plantStage).toBe('seeding');

    const cosmosSeedsBefore = s.seeds.cosmos;
    const fertBefore = s.plots[annualId].fertility;
    const seedHarvest = harvestPlot(s, annualId);
    expect(seedHarvest.ok).toBe(true);
    expect(s.seeds.cosmos).toBeGreaterThanOrEqual(cosmosSeedsBefore + 2);
    expect(s.plots[annualId].fertility).toBeLessThan(fertBefore);
    expect(s.plots[annualId].speciesId).toBeNull(); // annual resets to empty tilled soil

    // Advance perennial lavender to blooming and harvest fresh flowers -> regrows at `growing` stage!
    for (let i = 0; i < 240; i++) {
      if (s.plots[perennialId].plantStage === 'blooming') break;
      tickSimulation(s, 1.0);
    }
    expect(s.plots[perennialId].plantStage).toBe('blooming');
    const perHarvest = harvestPlot(s, perennialId);
    expect(perHarvest.ok).toBe(true);
    expect(s.harvested.lavender).toBeGreaterThanOrEqual(1);
    expect(s.plots[perennialId].speciesId).toBe('lavender');
    expect(s.plots[perennialId].plantStage).toBe('growing');
  });

  it('transplants a living plant cleanly to another tilled plot preserving species, stage, progress & care', () => {
    const s = createNewHomesteadState(1000);
    const srcId = 'bed_center_2_2'; // starter budding lavender
    const dstId = 'bed_center_2_4'; // empty tilled bed
    const prevProg = s.plots[srcId].prog;
    const prevStage = s.plots[srcId].plantStage;

    const res = transplantPlot(s, srcId, dstId);
    expect(res.ok).toBe(true);
    expect(s.plots[srcId].speciesId).toBeNull();
    expect(s.plots[srcId].plantStage).toBeNull();
    expect(s.plots[dstId].speciesId).toBe('lavender');
    expect(s.plots[dstId].plantStage).toBe(prevStage);
    expect(s.plots[dstId].prog).toBeCloseTo(prevProg, 4);
  });

  it('executes batch area actions atomically respecting seed and fertilizer stock limits', () => {
    const s = createNewHomesteadState(1000);
    const ids = ['meadow_south_0_0', 'meadow_south_0_1', 'meadow_south_0_2', 'meadow_south_0_3'];

    const batchTill = executeBatchAction(s, ids, 'clear_till');
    expect(batchTill.ok).toBe(true);
    expect(batchTill.succeeded).toBe(4);
    for (const id of ids) expect(s.plots[id].soilState).toBe('tilled');

    // Only give 2 rose seeds -> batch sow across 4 plots should sow exactly 2 and never go negative
    s.seeds.rose = 2;
    const batchSow = executeBatchAction(s, ids, 'sow', { speciesId: 'rose' });
    expect(batchSow.ok).toBe(true);
    expect(batchSow.succeeded).toBe(2);
    expect(batchSow.skipped).toBe(2);
    expect(s.seeds.rose).toBe(0);

    const batchWater = executeBatchAction(s, ids, 'water');
    expect(batchWater.ok).toBe(true);
    expect(batchWater.succeeded).toBe(4);
  });

  it('advances game days automatically and caps offline catch-up progress safely', () => {
    const s = createNewHomesteadState(1_000_000);
    const startDay = s.day;
    tickSimulation(s, DAY_DURATION_SEC + 5);
    expect(s.day).toBe(startDay + 1);

    // Offline catch-up 24 hours later is bounded to maxCapSec (7200s) and advances planted crops
    sowPlot(s, 'bed_center_2_3', 'cosmos');
    s.lastSavedAt = 1_000_000;
    const offline = applyOfflineProgress(s, 1_000_000 + 24 * 3600 * 1000);
    expect(offline.elapsedSec).toBe(7200);
    expect(s.plots['bed_center_2_3'].plantStage).toBe('seeding');
  });

  it('P1: enforces blueprints, runs 3x3 sprinkler/composter/beehive automation, and differentiates beds', () => {
    const s = createNewHomesteadState(1000);
    s.res.coins = 2000;
    s.res.wood = 50;
    s.res.stone = 50;

    // Locked blueprint cannot be built before unlocking
    expect(buildOnPlot(s, 'bed_center_2_3', 'sprinkler').ok).toBe(false);

    // Unlock automation blueprints and place sprinkler + beehive + composter around bed_center_2_2
    s.upgrades.blueprints.push('sprinkler', 'composter', 'beehive', 'trellis_arch', 'bed_stone');
    for (const pid of ['bed_center_2_3', 'bed_center_3_2', 'bed_center_1_3', 'bed_center_2_4', 'bed_center_3_1']) {
      s.plots[pid].speciesId = null;
      s.plots[pid].plantStage = null;
      s.plots[pid].built = null;
    }
    expect(buildOnPlot(s, 'bed_center_2_3', 'sprinkler').ok).toBe(true);
    expect(buildOnPlot(s, 'bed_center_3_2', 'composter').ok).toBe(true);
    expect(buildOnPlot(s, 'bed_center_1_3', 'beehive').ok).toBe(true);

    // Place a dry, low-fertility rose next to sprinkler & composter
    const target = s.plots['bed_center_2_2'];
    target.moisture = 25;
    target.fertility = 30;
    target.plantStage = 'blooming';
    target.prog = 1;

    const coinsBefore = s.res.coins;
    // Tick 65 seconds -> sprinkler waters 3x3, composter fertilizes 3x3, beehive auto-pollinates + honey coins
    for (let i = 0; i < 65; i++) tickSimulation(s, 1.0);
    expect(target.moisture).toBeGreaterThan(45);
    expect(target.fertility).toBeGreaterThan(40);
    expect(s.res.coins).toBeGreaterThan(coinsBefore);

    // Differentiated beds: stone bed halves harvest fertility cost; trellis_arch doubles shrub yield
    const stonePlotId = 'bed_center_2_4';
    const trellisPlotId = 'bed_center_3_1';
    expect(buildOnPlot(s, stonePlotId, 'bed_stone').ok).toBe(true);
    expect(buildOnPlot(s, trellisPlotId, 'trellis_arch').ok).toBe(true);

    const spPlot = s.plots[stonePlotId];
    spPlot.speciesId = 'cosmos';
    spPlot.plantStage = 'blooming';
    spPlot.prog = 1;
    spPlot.fertility = 80;
    harvestPlot(s, stonePlotId);
    // Standard cosmos costs 10 fertility; stone bed halves it to 5
    expect(spPlot.fertility).toBeCloseTo(75, 0);

    const trPlot = s.plots[trellisPlotId];
    trPlot.speciesId = 'hydrangea'; // shrub
    trPlot.plantStage = 'blooming';
    trPlot.prog = 1;
    trPlot.stars = 2;
    const hydBefore = s.harvested.hydrangea || 0;
    harvestPlot(s, trellisPlotId);
    expect((s.harvested.hydrangea || 0) - hydBefore).toBeGreaterThanOrEqual(2);
  });

  it('P2: triggers field cross-breeding mutation into mutant seeds, sows mutant seeds, and awards first-discovery Petals', () => {
    const s = createNewHomesteadState(1000);
    s.res.catalyst = 3;
    s.upgrades.blueprints.push('beehive', 'lantern');
    s.res.coins = 1000;
    s.res.wood = 20;
    s.res.stone = 20;

    // Place beehive & lantern adjacent to bed_center_2_1 (blooming cosmos) and put blooming lavender next to it
    const hostId = 'bed_center_2_1';
    const host = s.plots[hostId];
    const partner = s.plots['bed_center_2_2'];
    partner.speciesId = 'lavender';
    partner.plantStage = 'blooming';
    partner.prog = 1;
    buildOnPlot(s, 'bed_center_2_3', 'beehive');
    buildOnPlot(s, 'bed_center_3_1', 'lantern');

    expect(applyCatalyst(s, hostId).ok).toBe(true);
    // Applying catalyst to a blooming flower automatically pollinates it too!
    expect(host.poll).toBe(true);

    // Advance until host enters seeding (catalyst + partner + beehive + lantern hits 0.90 max mutation cap)
    let mutated = false;
    for (let attempt = 0; attempt < 10 && !mutated; attempt++) {
      host.speciesId = 'cosmos';
      host.plantStage = 'blooming';
      host.prog = 1;
      host.bloomElapsedSec = 149;
      host.poll = true;
      host.catalystApplied = true;
      host.pendingMutation = null;
      s.day += 1;
      tickSimulation(s, 3);
      if (host.plantStage === 'seeding' && host.pendingMutation) {
        mutated = true;
      }
    }
    expect(mutated).toBe(true);

    // Harvest mutant seed pod -> records first discovery & awards +15 Petals + adds mutant seed to inventory
    const petalsBefore = s.res.petals;
    const harvestRes = harvestPlot(s, hostId);
    expect(harvestRes.ok).toBe(true);
    expect(s.res.petals).toBe(petalsBefore + 15);
    expect(s.mutantSeeds.length).toBeGreaterThanOrEqual(1);
    expect(Object.keys(s.mutantJournal).length).toBeGreaterThanOrEqual(1);

    // Sow the newly discovered mutant seed into an empty tilled bed and verify genetic inheritance!
    const mKey = s.mutantSeeds[0].key;
    const sowMut = sowMutantSeed(s, 'bed_center_2_4', mKey);
    expect(sowMut.ok).toBe(true);
    expect(s.plots['bed_center_2_4'].colorVariant).toBe(s.mutantSeeds[0].colorVariant);
  });

  it('P1: generates detailed OfflineReport and runs Flower Spirit offline gardener when unlocked', () => {
    const s = createNewHomesteadState(1_000_000);
    s.upgrades.gardenerUnlocked = true;
    // Plant a perennial hydrangea in blooming stage so Flower Spirit auto-harvests it offline
    const p = s.plots['bed_center_3_3'];
    expect(p.speciesId).toBe('hydrangea');
    expect(p.plantStage).toBe('blooming');

    s.lastSavedAt = 1_000_000;
    const res = applyOfflineProgress(s, 1_000_000 + 3600 * 1000);
    expect(res.elapsedSec).toBe(3600);
    expect(res.report.gardenerHarvestedCount).toBeGreaterThan(0);
    expect(res.report.elapsedSec).toBe(3600);
  });
});

