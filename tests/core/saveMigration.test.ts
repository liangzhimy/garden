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

/** Realistic legacy v4 save snapshot matching the pre-upgrade cine25d_preview.ts schema */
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
    { id: 'hyb_hydrangea__rose', name: '星雾绯红绣球', latin: "Hydrangea × 'Starlight Mist'", cat: 'hybrid', sun: '半日照', seasonTxt: '多季常开', dur: 30, seedPrice: 80, sellPrice: 178, rarity: 4, desc: '双色杂交', isHybrid: true },
  ],
  journal: { rose: { disc: true, day: 12, count: 7, best: 3 } },
  stats: { clear: 5, till: 9, sow: 14, water: 22, harvest: 12 },
};

describe('V1.1 Save Manager, Lossless v4->v5 Migration & Reliability', () => {
  it('migrates legacy v4 save losslessly into v5, preserving all resources, plots, hybrids & backing up raw JSON', () => {
    const raw = JSON.stringify(LEGACY_V4_FIXTURE);
    const storage = createMemoryStorage({ [SAVE_KEY]: raw });

    const { state, migratedFromLegacy, recoveredCorrupt } = loadGameState(storage, 5_000_000);
    expect(migratedFromLegacy).toBe(true);
    expect(recoveredCorrupt).toBe(false);
    expect(state.schemaVersion).toBe(SCHEMA_VERSION);
    expect(storage.store[BACKUP_KEY]).toBe(raw);

    // Resources, unlocks, hybrids, bouquets, seeds & harvested all intact
    expect(state.res.coins).toBe(128460);
    expect(state.res.level).toBe(12);
    expect(state.unlocked.length).toBe(6);
    expect(state.hybrids.length).toBe(1);
    expect(state.seeds.hyb_hydrangea__rose).toBe(3);
    expect(state.harvested.rose).toBe(7);
    expect(state.harvestedStars.rose).toEqual([0, 7, 0]);

    // Legacy plots mapped accurately with 4-dim soil fields populated
    const pBloom = state.plots['bed_center_0_0'];
    expect(pBloom.soilState).toBe('tilled');
    expect(pBloom.plantStage).toBe('blooming');
    expect(pBloom.ph).toBe(5.7);
    expect(pBloom.fertility).toBeGreaterThanOrEqual(80);
    expect(pBloom.sunlight).toBe(88);
    expect(pBloom.built).toBe('bed_stone');

    // Legacy `growing` at prog=0.76 maps smoothly to `budding`
    expect(state.plots['bed_center_1_1'].plantStage).toBe('budding');
    expect(state.plots['meadow_south_0_0'].soilState).toBe('wilderness');
    expect(state.plots['meadow_south_0_0'].plantStage).toBeNull();
  });

  it('is idempotent when re-migrating an already v5 state and round-trips through storage', () => {
    const once = migrateSaveData(LEGACY_V4_FIXTURE, 5_000_000)!;
    const twice = migrateSaveData(JSON.parse(JSON.stringify(once)), 5_000_000)!;
    expect(twice).toEqual(once);

    const storage = createMemoryStorage();
    const fresh = createNewHomesteadState(6_000_000);
    fresh.plots['bed_center_2_3'].moisture = 89;
    fresh.plots['bed_center_2_3'].fertility = 94;
    fresh.plots['bed_center_2_3'].ph = 6.1;
    expect(persistGameState(storage, fresh, 6_000_500)).toBe(true);

    const reloaded = loadGameState(storage, 6_000_600);
    expect(reloaded.migratedFromLegacy).toBe(false);
    expect(reloaded.state.plots['bed_center_2_3'].moisture).toBe(89);
    expect(reloaded.state.plots['bed_center_2_3'].fertility).toBe(94);
    expect(reloaded.state.plots['bed_center_2_3'].ph).toBe(6.1);
  });

  it('backs up corrupt JSON instead of silently discarding and falls back cleanly', () => {
    const storage = createMemoryStorage({ [SAVE_KEY]: '{corrupt_json:::' });
    const res = loadGameState(storage, 7_000_000);
    expect(res.recoveredCorrupt).toBe(true);
    expect(storage.store[BACKUP_KEY]).toBe('{corrupt_json:::');
    expect(res.state.schemaVersion).toBe(SCHEMA_VERSION);
    expect(res.state.res.level).toBe(1);
  });
});
