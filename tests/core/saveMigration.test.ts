import { describe, expect, it } from 'vitest';
import {
  BACKUP_KEY,
  createNewHomesteadState,
  loadGameState,
  migrateSaveData,
  persistGameState,
  SAVE_KEY,
  SCHEMA_VERSION,
  type StorageLike,
} from '../../src/core/saveManager';

function createMemoryStorage(initial: Record<string, string> = {}): StorageLike & { store: Record<string, string> } {
  const store: Record<string, string> = { ...initial };
  return {
    store,
    getItem: (k) => (k in store ? store[k] : null),
    setItem: (k, v) => { store[k] = v; },
    removeItem: (k) => { delete store[k]; },
  };
}

/** Realistic legacy v4 save snapshot */
const LEGACY_V4_FIXTURE = {
  layoutVer: 4,
  day: 21,
  season: 'summer',
  weather: 'sunny',
  tod: 'golden',
  scale: 2,
  res: { coins: 128460, petals: 145, wood: 52, stone: 48, fert: 19, acid: 5, alk: 4, level: 12, exp: 90 },
  unlocked: ['zone_main', 'zone_left', 'zone_gh_yard', 'zone_meadow_south', 'zone_meadow_west', 'zone_meadow_east'],
  plots: {
    bed_center_0_0: {
      id: 'bed_center_0_0', zoneId: 'zone_main', quadId: 'bed_center', r: 0, c: 0,
      state: 'blooming', speciesId: 'hydrangea', prog: 1, dayPlanted: 12,
      moisture: 82, ph: 5.7, health: 100, fert: true, pruned: true, poll: false, stars: 3,
      built: 'bed_stone', builtRot: 1, logs: [{ day: 12, text: '种下绣球' }],
    },
    bed_center_1_1: {
      id: 'bed_center_1_1', zoneId: 'zone_main', quadId: 'bed_center', r: 1, c: 1,
      state: 'growing', speciesId: 'rose', prog: 0.76, dayPlanted: 19,
      moisture: 68, ph: 6.8, health: 95, fert: false, pruned: false, poll: false, stars: 1,
      built: null, builtRot: 0, logs: [],
    },
    meadow_south_0_0: {
      id: 'meadow_south_0_0', zoneId: 'zone_meadow_south', quadId: 'meadow_south', r: 0, c: 0,
      state: 'wilderness', speciesId: null, prog: 0, dayPlanted: 0,
      moisture: 46, ph: 6.8, health: 100, fert: false, pruned: false, poll: false, stars: 1,
      built: null, builtRot: 0, logs: [],
    },
  },
  seeds: { rose: 18, hydrangea: 16, hyb_hydrangea__rose: 3 },
  harvested: { rose: 7, hydrangea: 5 },
  bouquets: [{ uid: 'bq1', name: '朱丽·田园花束', ids: ['rose', 'hydrangea', 'lavender'], score: 95, val: 280 }],
  hybrids: [
    { id: 'hyb_hydrangea__rose', name: '星雾绯红绣球', latin: "Hydrangea × 'Starlight Mist'", cat: 'hybrid', sun: '半日照', seasonTxt: '多季常开', dur: 220, seedPrice: 80, sellPrice: 178, rarity: 4, desc: '双色杂交', isHybrid: true },
  ],
  journal: { rose: { disc: true, day: 12, count: 7, best: 3 } },
  stats: { clear: 5, till: 9, sow: 14, water: 22, harvest: 12 },
};

/** Legacy V5 save snapshot with star buckets, mutantJournal & mutantSeeds (pre-V6 harvestedLots) */
const LEGACY_V5_FIXTURE = {
  schemaVersion: 5,
  layoutVer: 4,
  lastSavedAt: 4_000_000,
  dayClockSec: 95,
  day: 32,
  season: 'autumn',
  weather: 'rain',
  tod: 'evening',
  scale: 1,
  res: { coins: 4200, petals: 68, wood: 20, stone: 18, fert: 9, acid: 2, alk: 3, catalyst: 4, level: 8, exp: 55 },
  unlocked: ['zone_main', 'zone_left', 'zone_gh_yard', 'zone_gh'],
  plots: {
    bed_center_0_0: {
      id: 'bed_center_0_0', zoneId: 'zone_main', quadId: 'bed_center', r: 0, c: 0,
      soilState: 'tilled', plantStage: 'blooming', speciesId: 'lavender', prog: 1,
      bloomElapsedSec: 12, dayPlanted: 29, moisture: 86, fertility: 88, ph: 7.2, sunlight: 88,
      health: 100, careScore: 91, fert: true, pruned: true, poll: true, stars: 3,
      colorVariant: 'twilight_violet', trait: 'sweet_aroma', catalystApplied: true,
      built: null, builtRot: 0, logs: [],
    },
  },
  seeds: { lavender: 9, cosmos: 4 },
  harvested: { lavender: 6, cosmos: 3 },
  harvestedStars: { lavender: [1, 2, 3], cosmos: [0, 3, 0] },
  bouquets: [],
  orders: [],
  quests: [],
  hybrids: [],
  journal: { lavender: { disc: true, day: 4, count: 12, best: 3 } },
  mutantSeeds: [
    { key: 'lavender__twilight_violet__sweet_aroma', speciesId: 'lavender', colorVariant: 'twilight_violet', trait: 'sweet_aroma', label: '暮紫·沁香·薰衣草', count: 2 },
  ],
  mutantJournal: {
    lavender__twilight_violet__sweet_aroma: {
      key: 'lavender__twilight_violet__sweet_aroma',
      speciesId: 'lavender',
      colorVariant: 'twilight_violet',
      trait: 'sweet_aroma',
      label: '暮紫·沁香·薰衣草',
      disc: true,
      day: 28,
      count: 2,
    },
  },
  upgrades: { blueprints: ['sprinkler', 'beehive'], toolTier: 2, gardenerUnlocked: true },
  seasonShows: [{ seasonIndex: 0, season: 'spring', day: 14, bouquetName: '春光花束', totalScore: 268, medal: 'royal', coinsAwarded: 780, petalsAwarded: 55 }],
  stats: { harvest: 25, mutate: 2 },
};

describe('V6 Save Manager & 100% Lossless V1..V5 -> V6 Schema Migration', () => {
  it('migrates legacy v4 save losslessly into v6, synthesizing V6 harvestedLots & backing up raw JSON', () => {
    expect(SCHEMA_VERSION).toBe(6);
    const raw = JSON.stringify(LEGACY_V4_FIXTURE);
    const storage = createMemoryStorage({ [SAVE_KEY]: raw });

    const { state, migratedFromLegacy, recoveredCorrupt } = loadGameState(storage, 5_000_000);
    expect(migratedFromLegacy).toBe(true);
    expect(recoveredCorrupt).toBe(false);
    expect(state.schemaVersion).toBe(6);
    expect(storage.store[BACKUP_KEY]).toBe(raw);

    expect(state.res.coins).toBe(128460);
    expect(state.res.level).toBe(12);
    expect(state.unlocked.length).toBe(6);
    expect(state.hybrids.length).toBe(1);
    expect(state.seeds.hyb_hydrangea__rose).toBe(3);
    expect(state.harvested.rose).toBe(7);
    expect(state.harvestedStars.rose).toEqual([0, 7, 0]);

    // V6 harvestedLots synthesized cleanly from harvestedStars
    const roseLots = state.harvestedLots.filter((l) => l.speciesId === 'rose');
    expect(roseLots.reduce((s, l) => s + l.count, 0)).toBe(7);
    expect(state.onboarding.completed).toBe(true); // Veteran player never forced into tutorial!

    const pBloom = state.plots['bed_center_0_0'];
    expect(pBloom.soilState).toBe('tilled');
    expect(pBloom.plantStage).toBe('blooming');
    expect(pBloom.ph).toBe(5.7);
    expect(pBloom.fertility).toBeGreaterThanOrEqual(80);
    expect(pBloom.sunlight).toBe(88);
    expect(pBloom.built).toBe('bed_stone');
    expect(state.plots['bed_center_1_1'].plantStage).toBe('budding');
    expect(state.plots['meadow_south_0_0'].soilState).toBe('wilderness');
  });

  it('migrates V1, V2, V3, and V5 saves losslessly into V6 with zero genetic or star loss', () => {
    for (const ver of [1, 2, 3]) {
      const minimalLegacy = {
        schemaVersion: ver,
        day: 5 + ver,
        res: { coins: 900 + ver * 100, petals: 15, wood: 10, stone: 8, fert: 4, level: 2, exp: 20 },
        seeds: { cosmos: 6, tulip: 3 },
        harvested: { cosmos: 4 },
        plots: {},
      };
      const migrated = migrateSaveData(minimalLegacy, 8_000_000)!;
      expect(migrated.schemaVersion).toBe(6);
      expect(migrated.res.coins).toBe(900 + ver * 100);
      expect(migrated.harvested.cosmos).toBe(4);
      expect(migrated.harvestedLots.reduce((s, l) => s + l.count, 0)).toBe(4);
    }

    // V5 -> V6 migration preserves exact star buckets, plot mutant genes, mutantSeeds & backfills pedigreeJournal
    const v6FromV5 = migrateSaveData(LEGACY_V5_FIXTURE, 9_000_000)!;
    expect(v6FromV5.schemaVersion).toBe(6);
    expect(v6FromV5.harvested.lavender).toBe(6);
    expect(v6FromV5.harvestedStars.lavender).toEqual([1, 2, 3]);
    const lavLots = v6FromV5.harvestedLots.filter((l) => l.speciesId === 'lavender');
    expect(lavLots.find((l) => l.stars === 3)?.count).toBe(3);
    expect(lavLots.find((l) => l.stars === 2)?.count).toBe(2);
    expect(lavLots.find((l) => l.stars === 1)?.count).toBe(1);
    expect(v6FromV5.plots['bed_center_0_0'].colorVariant).toBe('twilight_violet');
    expect(v6FromV5.plots['bed_center_0_0'].trait).toBe('sweet_aroma');
    expect(v6FromV5.mutantSeeds[0].count).toBe(2);
    expect(v6FromV5.pedigreeJournal['lavender__twilight_violet__sweet_aroma']).toBeDefined();
    expect(v6FromV5.upgrades.gardenerUnlocked).toBe(true);
    expect(v6FromV5.seasonShows[0].medal).toBe('royal');
  });

  it('is idempotent when re-migrating an already V6 state and round-trips through storage', () => {
    const once = migrateSaveData(LEGACY_V5_FIXTURE, 5_000_000)!;
    const twice = migrateSaveData(JSON.parse(JSON.stringify(once)), 5_000_000)!;
    expect(twice).toEqual(once);

    const storage = createMemoryStorage();
    const fresh = createNewHomesteadState(6_000_000);
    expect(fresh.onboarding.stage).toBe('water_bud');
    expect(fresh.onboarding.completed).toBe(false);
    fresh.plots['bed_center_2_3'].moisture = 89;
    fresh.plots['bed_center_2_3'].fertility = 94;
    fresh.plots['bed_center_2_3'].ph = 6.1;
    expect(persistGameState(storage, fresh, 6_000_500)).toBe(true);

    const reloaded = loadGameState(storage, 6_000_600);
    expect(reloaded.migratedFromLegacy).toBe(false);
    expect(reloaded.state.schemaVersion).toBe(6);
    expect(reloaded.state.plots['bed_center_2_3'].moisture).toBe(89);
    expect(reloaded.state.plots['bed_center_2_3'].fertility).toBe(94);
    expect(reloaded.state.plots['bed_center_2_3'].ph).toBe(6.1);
  });

  it('backs up corrupt JSON instead of silently discarding and falls back cleanly', () => {
    const storage = createMemoryStorage({ [SAVE_KEY]: '{corrupt_json:::' });
    const res = loadGameState(storage, 7_000_000);
    expect(res.recoveredCorrupt).toBe(true);
    expect(storage.store[BACKUP_KEY]).toBe('{corrupt_json:::');
    expect(res.state.schemaVersion).toBe(6);
    expect(res.state.res.level).toBe(1);
  });
});
