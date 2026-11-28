import { BUILD_CATALOG } from '../data/buildings';
import { INITIAL_ORDERS, INITIAL_QUESTS } from '../data/quests';
import { BASE_SPECIES, createHybridSpecies } from '../data/species';
import { ESTATE_ZONES } from '../data/zones';
import type {
  BouquetItem,
  EstateSaveData,
  FlowerSpecies,
  JournalRecord,
  PlacedStructure,
  PlotData,
  QuestItem,
  Season,
  TimeOfDay,
  Weather,
  WrapStyle,
  ZoneConfig,
} from '../types/game';

const SAVE_STORAGE_KEY = 'flora_atelier_save_v1';
const SAVE_VERSION = 1;

const SEASON_ORDER: Season[] = ['spring', 'summer', 'autumn', 'winter'];
const TIME_ORDER: TimeOfDay[] = ['morning', 'noon', 'golden', 'evening'];
const WEATHER_ORDER: Weather[] = ['sunny', 'sunny', 'mist', 'rain'];

export interface ActionResult {
  ok: boolean;
  message: string;
  changedPlotIds?: string[];
  harvestedSpeciesId?: string;
  harvestedStars?: 1 | 2 | 3;
  newHybrid?: FlowerSpecies;
  earnedCoins?: number;
}

export type StateChangeListener = (reason: string, changedPlotIds?: string[]) => void;

export class GameState {
  public data: EstateSaveData;
  private listeners: Set<StateChangeListener> = new Set();
  private speciesMap: Map<string, FlowerSpecies> = new Map();
  private zoneMap: Map<string, ZoneConfig> = new Map();
  private autoSaveAccumulator = 0;

  constructor(initialSave?: EstateSaveData | null) {
    for (const z of ESTATE_ZONES) {
      this.zoneMap.set(z.id, z);
    }
    this.data = initialSave ? this.hydrateSave(initialSave) : this.createFreshState();
    this.rebuildSpeciesIndex();
  }

  public static loadFromStorage(): GameState {
    if (typeof window === 'undefined' || !window.localStorage) {
      return new GameState(null);
    }
    try {
      const raw = window.localStorage.getItem(SAVE_STORAGE_KEY);
      if (!raw) return new GameState(null);
      const parsed = JSON.parse(raw) as EstateSaveData;
      if (!parsed || parsed.version !== SAVE_VERSION || !parsed.plots) {
        return new GameState(null);
      }
      const gs = new GameState(parsed);
      // Simulate modest offline growth (capped at 5 minutes so returning feels gratifying)
      const elapsedSec = Math.min(300, Math.max(0, (Date.now() - (parsed.savedAt || Date.now())) / 1000));
      if (elapsedSec > 2) {
        gs.tick(elapsedSec * 0.5);
      }
      return gs;
    } catch {
      return new GameState(null);
    }
  }

  public saveToStorage(): void {
    if (typeof window === 'undefined' || !window.localStorage) return;
    try {
      this.data.savedAt = Date.now();
      window.localStorage.setItem(SAVE_STORAGE_KEY, JSON.stringify(this.data));
    } catch {
      // Ignore storage quota errors in restricted sandboxes
    }
  }

  public resetSave(): void {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.removeItem(SAVE_STORAGE_KEY);
    }
    this.data = this.createFreshState();
    this.rebuildSpeciesIndex();
    this.saveToStorage();
    this.emit('reset');
  }

  public subscribe(listener: StateChangeListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private emit(reason: string, changedPlotIds?: string[]): void {
    for (const fn of this.listeners) {
      fn(reason, changedPlotIds);
    }
  }

  private rebuildSpeciesIndex(): void {
    this.speciesMap.clear();
    for (const s of BASE_SPECIES) {
      this.speciesMap.set(s.id, s);
    }
    for (const h of this.data.customHybrids) {
      this.speciesMap.set(h.id, h);
    }
  }

  private hydrateSave(save: EstateSaveData): EstateSaveData {
    // Ensure any missing zone plots are filled in if schema grows
    const fresh = this.createFreshState();
    return {
      ...fresh,
      ...save,
      resources: { ...fresh.resources, ...save.resources },
      stats: { ...fresh.stats, ...save.stats },
      plots: { ...fresh.plots, ...save.plots },
      seeds: { ...fresh.seeds, ...save.seeds },
      journal: { ...fresh.journal, ...save.journal },
    };
  }

  private createFreshState(): EstateSaveData {
    const plots: Record<string, PlotData> = {};
    for (const zone of ESTATE_ZONES) {
      for (let r = 0; r < zone.rows; r++) {
        for (let c = 0; c < zone.cols; c++) {
          const id = `${zone.id}_${r}_${c}`;
          const worldX = zone.originX + (c + 0.5) * zone.tileSize;
          const worldZ = zone.originZ + (r + 0.5) * zone.tileSize;
          plots[id] = {
            id,
            zoneId: zone.id,
            row: r,
            col: c,
            worldX,
            worldY: zone.elevationY,
            worldZ,
            stage: 'untilled',
            speciesId: null,
            growthProgress: 0,
            plantedDay: 0,
            moisture: 40,
            soilPh: 6.8,
            health: 100,
            fertilized: false,
            pruned: false,
            pollinated: false,
            stars: 1,
            logs: [],
          };
        }
      }
    }

    // In Zone A (12x12 = 144 plots), pre-till the central 24 plots (rows 4..7, cols 3..8)
    // Plant 8 starter flowers across lush visual stages so the garden feels alive immediately,
    // leaving 16 rich freshly tilled beds ready for instant sowing!
    const starterPlants: Array<{
      r: number;
      c: number;
      speciesId: string;
      stage: PlotData['stage'];
      progress: number;
      soilPh?: number;
      stars?: 1 | 2 | 3;
    }> = [
      { r: 4, c: 3, speciesId: 'hydrangea', stage: 'blooming', progress: 1, soilPh: 5.9, stars: 2 },
      { r: 4, c: 4, speciesId: 'hydrangea', stage: 'blooming', progress: 1, soilPh: 7.4, stars: 2 },
      { r: 4, c: 5, speciesId: 'rose', stage: 'blooming', progress: 1, stars: 2 },
      { r: 4, c: 6, speciesId: 'lavender', stage: 'blooming', progress: 1, stars: 2 },
      { r: 4, c: 7, speciesId: 'sunflower', stage: 'blooming', progress: 1, stars: 1 },
      { r: 4, c: 8, speciesId: 'tulip', stage: 'blooming', progress: 1, stars: 2 },
      { r: 5, c: 3, speciesId: 'cosmos', stage: 'budding', progress: 0.72, stars: 1 },
      { r: 5, c: 4, speciesId: 'rose', stage: 'growing', progress: 0.34, stars: 1 },
    ];

    for (let r = 4; r <= 7; r++) {
      for (let c = 3; c <= 8; c++) {
        const plot = plots[`zone_a_${r}_${c}`];
        if (!plot) continue;
        plot.stage = 'tilled';
        plot.moisture = 68;
      }
    }

    for (const sp of starterPlants) {
      const plot = plots[`zone_a_${sp.r}_${sp.c}`];
      if (!plot) continue;
      plot.stage = sp.stage;
      plot.speciesId = sp.speciesId;
      plot.growthProgress = sp.progress;
      plot.plantedDay = 1;
      plot.moisture = 82;
      plot.soilPh = sp.soilPh ?? 6.8;
      plot.stars = sp.stars ?? 1;
      plot.logs = [
        { day: 1, text: '在初遇花圃落土生根。' },
        ...(sp.stage === 'blooming' ? [{ day: 3, text: '迎着晨光步入盛花期，可采收或近景养护。' }] : []),
      ];
    }

    const journal: Record<string, JournalRecord> = {};
    for (const s of BASE_SPECIES) {
      const isStarter = starterPlants.some((p) => p.speciesId === s.id);
      journal[s.id] = {
        speciesId: s.id,
        discovered: isStarter,
        discoveredDay: isStarter ? 1 : 0,
        harvestCount: 0,
        bestStars: isStarter ? 2 : 1,
      };
    }

    return {
      version: SAVE_VERSION,
      savedAt: Date.now(),
      day: 14,
      season: 'spring',
      weather: 'sunny',
      timeOfDay: 'golden',
      timeScale: 1,
      resources: {
        coins: 1280,
        petals: 120,
        wood: 28,
        stone: 22,
        fertilizer: 16,
        phAcidifier: 6,
        phAlkalizer: 6,
        level: 2,
        exp: 45,
      },
      unlockedZoneIds: ['zone_a'],
      plots,
      seeds: {
        hydrangea: 12,
        rose: 10,
        lavender: 14,
        sunflower: 10,
        tulip: 12,
        cosmos: 18,
        anemone: 4,
        lilyOfValley: 4,
      },
      harvested: {
        hydrangea: 2,
        rose: 2,
        lavender: 2,
        cosmos: 2,
      },
      harvestedBestStars: {
        hydrangea: 2,
        rose: 2,
        lavender: 2,
        cosmos: 1,
      },
      bouquets: [],
      orders: INITIAL_ORDERS.map((o) => ({ ...o })),
      quests: INITIAL_QUESTS.map((q) => ({ ...q })),
      structures: [
        {
          uid: 'init_lantern_1',
          itemId: 'decor_lantern',
          worldX: 9.2,
          worldY: 0,
          worldZ: -3.5,
          rotationQuarter: 0,
        },
        {
          uid: 'init_bed_1',
          itemId: 'bed_wood',
          worldX: -13.2,
          worldY: 0,
          worldZ: -3.0,
          rotationQuarter: 1,
        },
      ],
      customHybrids: [],
      journal,
      stats: {
        tillCount: 0,
        sowCount: 0,
        waterCount: 0,
        harvestCount: 0,
        breedCount: 0,
        orderCount: 0,
        buildCount: 0,
        unlockZoneCount: 0,
      },
    };
  }

  // ===== Getters =====

  public getAllSpecies(): FlowerSpecies[] {
    return [...BASE_SPECIES, ...this.data.customHybrids];
  }

  public getSpecies(id: string | null): FlowerSpecies | null {
    if (!id) return null;
    return this.speciesMap.get(id) ?? null;
  }

  public getZone(zoneId: string): ZoneConfig | undefined {
    return this.zoneMap.get(zoneId);
  }

  public isZoneUnlocked(zoneId: string): boolean {
    return this.data.unlockedZoneIds.includes(zoneId);
  }

  public getPlot(plotId: string): PlotData | undefined {
    return this.data.plots[plotId];
  }

  public getAllPlots(): PlotData[] {
    return Object.values(this.data.plots);
  }

  public getZoneStats(zoneId: string): { total: number; tilledOrPlanted: number; blooming: number } {
    let total = 0;
    let tilledOrPlanted = 0;
    let blooming = 0;
    for (const p of Object.values(this.data.plots)) {
      if (p.zoneId !== zoneId) continue;
      total++;
      if (p.stage !== 'untilled') tilledOrPlanted++;
      if (p.stage === 'blooming') blooming++;
    }
    return { total, tilledOrPlanted, blooming };
  }

  public getExpForNextLevel(): number {
    return 120 + (this.data.resources.level - 1) * 90;
  }

  public getPlotBloomColor(plot: PlotData): { primary: string; secondary: string } {
    const sp = this.getSpecies(plot.speciesId);
    if (!sp) return { primary: '#f29bc0', secondary: '#ffffff' };
    if (sp.phColorShift) {
      if (plot.soilPh < 6.4) {
        return { primary: sp.phColorShift.acidic, secondary: '#b9d1ff' };
      }
      if (plot.soilPh > 7.1) {
        return { primary: sp.phColorShift.alkaline, secondary: '#ffd1e3' };
      }
      return { primary: sp.phColorShift.neutral, secondary: sp.secondaryColor };
    }
    return { primary: sp.primaryColor, secondary: sp.secondaryColor };
  }

  public getRemainingSeconds(plot: PlotData): number {
    if (!plot.speciesId || plot.stage === 'blooming' || plot.stage === 'dormant') return 0;
    const sp = this.getSpecies(plot.speciesId);
    if (!sp) return 0;
    const zone = this.getZone(plot.zoneId);
    const rate = this.computeGrowthRateMultiplier(plot, zone);
    const remProgress = Math.max(0, 1 - plot.growthProgress);
    return Math.ceil((remProgress * sp.growthDurationSec) / Math.max(0.2, rate));
  }

  private computeGrowthRateMultiplier(plot: PlotData, zone?: ZoneConfig): number {
    let mult = 1;
    if (plot.moisture >= 50) mult *= 1.2;
    else if (plot.moisture < 20) mult *= 0.45;
    if (plot.fertilized) mult *= 1.55;
    if (zone && zone.growthBonus > 0) mult *= 1 + zone.growthBonus;
    if (this.data.weather === 'rain') mult *= 1.1;
    return mult;
  }

  private addExp(amount: number): void {
    this.data.resources.exp += amount;
    while (this.data.resources.exp >= this.getExpForNextLevel()) {
      this.data.resources.exp -= this.getExpForNextLevel();
      this.data.resources.level += 1;
      this.data.resources.coins += 150;
      this.data.resources.petals += 15;
    }
  }

  private recordJournalDiscovery(speciesId: string): void {
    if (!this.data.journal[speciesId]) {
      this.data.journal[speciesId] = {
        speciesId,
        discovered: true,
        discoveredDay: this.data.day,
        harvestCount: 0,
        bestStars: 1,
      };
    } else if (!this.data.journal[speciesId].discovered) {
      this.data.journal[speciesId].discovered = true;
      this.data.journal[speciesId].discoveredDay = this.data.day;
    }
  }

  // ===== Plot Actions (In-place on Manor Map) =====

  public tillPlot(plotId: string): ActionResult {
    const plot = this.data.plots[plotId];
    if (!plot) return { ok: false, message: '未找到地块' };
    if (!this.isZoneUnlocked(plot.zoneId)) return { ok: false, message: '该区域尚未解锁' };
    if (plot.stage !== 'untilled') return { ok: false, message: '该地块已完成开垦' };

    if (this.data.resources.wood >= 1 && this.data.resources.stone >= 1) {
      this.data.resources.wood -= 1;
      this.data.resources.stone -= 1;
    } else if (this.data.resources.coins >= 15) {
      this.data.resources.coins -= 15;
    } else {
      return { ok: false, message: '木材/石块或金币不足（需1木1石或15金币）' };
    }

    plot.stage = 'tilled';
    plot.moisture = 55;
    plot.soilPh = 6.8;
    plot.logs = [{ day: this.data.day, text: '清理杂草与石块，完成翻土开垦。' }];
    this.data.stats.tillCount += 1;
    this.addExp(8);
    this.emit('plot_changed', [plotId]);
    return { ok: true, message: '开垦成功，现在可以播种了', changedPlotIds: [plotId] };
  }

  public sowPlot(plotId: string, speciesId: string): ActionResult {
    const plot = this.data.plots[plotId];
    if (!plot) return { ok: false, message: '未找到地块' };
    if (!this.isZoneUnlocked(plot.zoneId)) return { ok: false, message: '该区域尚未解锁' };
    if (plot.stage !== 'tilled') {
      return {
        ok: false,
        message: plot.stage === 'untilled' ? '请先开垦这片土地' : '该地块已种植植物',
      };
    }
    const sp = this.getSpecies(speciesId);
    if (!sp) return { ok: false, message: '未知花卉品种' };
    const seedCount = this.data.seeds[speciesId] ?? 0;
    if (seedCount <= 0) return { ok: false, message: `「${sp.name}」种子不足，可前往商店购买` };

    this.data.seeds[speciesId] = seedCount - 1;
    plot.speciesId = speciesId;
    plot.stage = 'growing';
    plot.growthProgress = 0.05;
    plot.plantedDay = this.data.day;
    plot.health = 96;
    plot.fertilized = false;
    plot.pruned = false;
    plot.pollinated = false;
    plot.stars = 1;
    plot.logs = [{ day: this.data.day, text: `播下「${sp.name}」种子。` }];

    this.recordJournalDiscovery(speciesId);
    this.data.stats.sowCount += 1;
    this.addExp(6);
    this.emit('plot_changed', [plotId]);
    return { ok: true, message: `已播种 ${sp.name}`, changedPlotIds: [plotId] };
  }

  public waterPlot(plotId: string): ActionResult {
    const plot = this.data.plots[plotId];
    if (!plot) return { ok: false, message: '未找到地块' };
    if (!this.isZoneUnlocked(plot.zoneId)) return { ok: false, message: '该区域尚未解锁' };
    if (plot.stage === 'untilled') return { ok: false, message: '请先开垦土地' };
    if (plot.moisture >= 98) return { ok: false, message: '土壤已经十分湿润' };

    plot.moisture = 100;
    if (plot.speciesId) {
      plot.health = Math.min(100, plot.health + 8);
      if (plot.stage === 'dormant') {
        plot.stage = 'growing';
        plot.growthProgress = Math.max(0.25, plot.growthProgress);
      }
      plot.logs = [...plot.logs.slice(-7), { day: this.data.day, text: '细心浇水，土壤恢复湿润。' }];
    }
    this.data.stats.waterCount += 1;
    this.addExp(3);
    this.emit('plot_changed', [plotId]);
    return { ok: true, message: '浇水完成，土壤湿润度 100%', changedPlotIds: [plotId] };
  }

  public fertilizePlot(plotId: string): ActionResult {
    const plot = this.data.plots[plotId];
    if (!plot || !plot.speciesId) return { ok: false, message: '该地块没有生长中的植物' };
    if (plot.fertilized) return { ok: false, message: '该植物已施过营养肥' };
    if (this.data.resources.fertilizer <= 0) {
      return { ok: false, message: '营养肥不足，可在商店补充' };
    }

    this.data.resources.fertilizer -= 1;
    plot.fertilized = true;
    plot.health = Math.min(100, plot.health + 12);
    if (plot.stars < 3) {
      plot.stars = (plot.stars + 1) as 1 | 2 | 3;
    }
    plot.logs = [...plot.logs.slice(-7), { day: this.data.day, text: '施用有机花肥，长势与品质提升。' }];
    this.addExp(6);
    this.emit('plot_changed', [plotId]);
    return { ok: true, message: '施肥成功，生长加速且品质提升', changedPlotIds: [plotId] };
  }

  public prunePlot(plotId: string): ActionResult {
    const plot = this.data.plots[plotId];
    if (!plot || !plot.speciesId) return { ok: false, message: '该地块没有可修剪的植物' };
    if (plot.pruned) return { ok: false, message: '枝叶已修剪整齐' };

    plot.pruned = true;
    plot.health = 100;
    if (plot.stars < 3) {
      plot.stars = (plot.stars + 1) as 1 | 2 | 3;
    }
    plot.logs = [...plot.logs.slice(-7), { day: this.data.day, text: '修剪侧枝残叶，花型更加饱满。' }];
    this.addExp(8);
    this.emit('plot_changed', [plotId]);
    return { ok: true, message: `修剪完成，品质提升至 ${'★'.repeat(plot.stars)}`, changedPlotIds: [plotId] };
  }

  public pollinatePlot(plotId: string): ActionResult {
    const plot = this.data.plots[plotId];
    if (!plot || !plot.speciesId) return { ok: false, message: '请先选择一株植物' };
    if (plot.stage !== 'blooming') return { ok: false, message: '仅盛花期植物可以进行人工授粉' };
    if (plot.pollinated) return { ok: false, message: '已完成授粉，采收时将额外收获种子' };

    plot.pollinated = true;
    plot.logs = [...plot.logs.slice(-7), { day: this.data.day, text: '轻扫花蕊完成授粉，结籽饱满。' }];
    this.addExp(10);
    this.emit('plot_changed', [plotId]);
    return { ok: true, message: '授粉成功！采收时将必定额外收获 1 粒种子', changedPlotIds: [plotId] };
  }

  public adjustSoilPh(plotId: string, mode: 'acidic' | 'alkaline'): ActionResult {
    const plot = this.data.plots[plotId];
    if (!plot || plot.stage === 'untilled') return { ok: false, message: '请先开垦土地' };
    if (mode === 'acidic') {
      if (this.data.resources.phAcidifier <= 0) return { ok: false, message: '调蓝硫酸铝不足，可在商店购买' };
      this.data.resources.phAcidifier -= 1;
      plot.soilPh = Math.max(5.4, Number((plot.soilPh - 0.9).toFixed(1)));
    } else {
      if (this.data.resources.phAlkalizer <= 0) return { ok: false, message: '调粉草木灰不足，可在商店购买' };
      this.data.resources.phAlkalizer -= 1;
      plot.soilPh = Math.min(7.7, Number((plot.soilPh + 0.9).toFixed(1)));
    }
    plot.logs = [
      ...plot.logs.slice(-7),
      { day: this.data.day, text: `调节土壤酸碱度至 pH ${plot.soilPh.toFixed(1)}。` },
    ];
    this.emit('plot_changed', [plotId]);
    return { ok: true, message: `土壤已调至 pH ${plot.soilPh.toFixed(1)}`, changedPlotIds: [plotId] };
  }

  public harvestPlot(plotId: string): ActionResult {
    const plot = this.data.plots[plotId];
    if (!plot || !plot.speciesId || plot.stage !== 'blooming') {
      return { ok: false, message: '植物尚未进入盛花期' };
    }
    const sp = this.getSpecies(plot.speciesId);
    if (!sp) return { ok: false, message: '未知花卉品种' };

    const zone = this.getZone(plot.zoneId);
    let finalStars = plot.stars;
    if (zone?.id === 'zone_c' && finalStars < 3 && plot.health >= 90) {
      finalStars = (finalStars + 1) as 1 | 2 | 3;
    }
    const yieldCount = finalStars === 3 ? 2 : 1;
    const coinBonus = Math.round(sp.sellPrice * (0.35 + finalStars * 0.15));

    this.data.harvested[sp.id] = (this.data.harvested[sp.id] ?? 0) + yieldCount;
    this.data.harvestedBestStars[sp.id] = Math.max(
      this.data.harvestedBestStars[sp.id] ?? 1,
      finalStars
    ) as 1 | 2 | 3;
    this.data.resources.coins += coinBonus;

    let bonusSeed = false;
    if (plot.pollinated || sp.category === 'perennial' || sp.category === 'shrub') {
      this.data.seeds[sp.id] = (this.data.seeds[sp.id] ?? 0) + 1;
      bonusSeed = true;
    }

    this.recordJournalDiscovery(sp.id);
    const j = this.data.journal[sp.id];
    j.harvestCount += yieldCount;
    j.bestStars = Math.max(j.bestStars, finalStars) as 1 | 2 | 3;

    // Shrubs & perennials keep rootstock and regrow from 35%; annuals/bulbs reset to tilled bed
    if (sp.category === 'perennial' || sp.category === 'shrub') {
      plot.stage = 'growing';
      plot.growthProgress = 0.35;
      plot.fertilized = false;
      plot.pruned = false;
      plot.pollinated = false;
      plot.stars = 1;
      plot.logs = [...plot.logs.slice(-6), { day: this.data.day, text: '采收花枝，多年生宿根保留复花。' }];
    } else {
      plot.stage = 'tilled';
      plot.speciesId = null;
      plot.growthProgress = 0;
      plot.fertilized = false;
      plot.pruned = false;
      plot.pollinated = false;
      plot.stars = 1;
      plot.logs = [];
    }

    this.data.stats.harvestCount += 1;
    this.addExp(14 + finalStars * 4);
    this.emit('plot_changed', [plotId]);
    return {
      ok: true,
      message: `采收 ${sp.name} ×${yieldCount}（${'★'.repeat(finalStars)}）+${coinBonus}金币${bonusSeed ? ' +1种子' : ''}`,
      changedPlotIds: [plotId],
      harvestedSpeciesId: sp.id,
      harvestedStars: finalStars,
      earnedCoins: coinBonus,
    };
  }

  public transplantPlot(fromId: string, toId: string): ActionResult {
    if (fromId === toId) return { ok: false, message: '请选择另一块已开垦空地' };
    const src = this.data.plots[fromId];
    const dst = this.data.plots[toId];
    if (!src || !dst) return { ok: false, message: '地块不存在' };
    if (!this.isZoneUnlocked(dst.zoneId)) return { ok: false, message: '目标区域尚未解锁' };
    if (!src.speciesId) return { ok: false, message: '来源地块没有植物' };
    if (dst.stage !== 'tilled') return { ok: false, message: '目标必须是已开垦的空地' };

    dst.stage = src.stage;
    dst.speciesId = src.speciesId;
    dst.growthProgress = src.growthProgress;
    dst.plantedDay = src.plantedDay;
    dst.health = Math.max(80, src.health - 4);
    dst.fertilized = src.fertilized;
    dst.pruned = src.pruned;
    dst.pollinated = src.pollinated;
    dst.stars = src.stars;
    dst.logs = [...src.logs.slice(-7), { day: this.data.day, text: '小心带土移栽到新的花圃位置。' }];

    src.stage = 'tilled';
    src.speciesId = null;
    src.growthProgress = 0;
    src.fertilized = false;
    src.pruned = false;
    src.pollinated = false;
    src.stars = 1;
    src.logs = [];

    this.emit('plot_changed', [fromId, toId]);
    return { ok: true, message: '植物移植完成', changedPlotIds: [fromId, toId] };
  }

  public executeBatch(
    plotIds: string[],
    actions: Array<'till' | 'sow' | 'water' | 'fertilize' | 'prune' | 'harvest'>,
    sowSpeciesId?: string
  ): ActionResult {
    const changed = new Set<string>();
    let successCount = 0;
    for (const id of plotIds) {
      for (const act of actions) {
        let res: ActionResult = { ok: false, message: '' };
        if (act === 'till') res = this.tillPlot(id);
        else if (act === 'sow' && sowSpeciesId) res = this.sowPlot(id, sowSpeciesId);
        else if (act === 'water') res = this.waterPlot(id);
        else if (act === 'fertilize') res = this.fertilizePlot(id);
        else if (act === 'prune') res = this.prunePlot(id);
        else if (act === 'harvest') res = this.harvestPlot(id);

        if (res.ok) {
          successCount++;
          changed.add(id);
        }
      }
    }
    if (successCount === 0) {
      return { ok: false, message: '选中地块暂无可执行的匹配操作' };
    }
    return {
      ok: true,
      message: `批量执行完成：共处理 ${changed.size} 块地（${successCount} 项操作）`,
      changedPlotIds: Array.from(changed),
    };
  }

  // ===== Real-time Simulation Tick =====

  public tick(dtSeconds: number): string[] {
    const scaledDt = dtSeconds * this.data.timeScale;
    const changedIds: string[] = [];

    for (const plot of Object.values(this.data.plots)) {
      if (plot.stage === 'untilled') continue;

      // Moisture drift
      if (this.data.weather === 'rain') {
        plot.moisture = Math.min(100, plot.moisture + scaledDt * 1.4);
      } else {
        const evap = plot.speciesId ? 0.22 : 0.08;
        plot.moisture = Math.max(10, plot.moisture - scaledDt * evap);
      }

      if (!plot.speciesId || plot.stage === 'blooming' || plot.stage === 'dormant') {
        continue;
      }

      const sp = this.getSpecies(plot.speciesId);
      if (!sp) continue;

      const zone = this.getZone(plot.zoneId);
      const rate = this.computeGrowthRateMultiplier(plot, zone);
      const deltaProgress = (scaledDt * rate) / sp.growthDurationSec;
      plot.growthProgress = Math.min(1, plot.growthProgress + deltaProgress);

      const prevStage = plot.stage;
      if (plot.growthProgress >= 1) {
        plot.stage = 'blooming';
        plot.logs = [...plot.logs.slice(-7), { day: this.data.day, text: '花苞盛放，进入可采收的盛花期！' }];
      } else if (plot.growthProgress >= 0.48) {
        plot.stage = 'budding';
      }

      if (prevStage !== plot.stage) {
        changedIds.push(plot.id);
      }
    }

    this.autoSaveAccumulator += dtSeconds;
    if (this.autoSaveAccumulator >= 12) {
      this.autoSaveAccumulator = 0;
      this.saveToStorage();
    }

    if (changedIds.length > 0) {
      this.emit('growth_stage_changed', changedIds);
    }
    return changedIds;
  }

  public setTimeScale(scale: 1 | 2 | 4): void {
    this.data.timeScale = scale;
    this.emit('time_changed');
  }

  public cycleTimeOfDay(): void {
    const idx = TIME_ORDER.indexOf(this.data.timeOfDay);
    this.data.timeOfDay = TIME_ORDER[(idx + 1) % TIME_ORDER.length];
    this.emit('environment_changed');
  }

  public advanceDay(): ActionResult {
    this.data.day += 1;
    const seasonIndex = Math.floor((this.data.day - 1) / 14) % SEASON_ORDER.length;
    const prevSeason = this.data.season;
    this.data.season = SEASON_ORDER[seasonIndex];
    this.data.weather = WEATHER_ORDER[this.data.day % WEATHER_ORDER.length];

    // Refresh small daily gathering wood/stone + fast-forward plants a bit
    this.data.resources.wood += 4;
    this.data.resources.stone += 3;

    const changedIds: string[] = [];
    for (const plot of Object.values(this.data.plots)) {
      if (!plot.speciesId) continue;
      const sp = this.getSpecies(plot.speciesId);
      const zone = this.getZone(plot.zoneId);
      if (!sp) continue;

      const inSeason = zone?.isGreenhouse || sp.bloomSeasons.includes(this.data.season);
      if (!inSeason && this.data.season === 'winter' && plot.stage !== 'dormant') {
        plot.stage = 'dormant';
        plot.logs = [...plot.logs.slice(-7), { day: this.data.day, text: '寒冬降临，露天植株进入休眠期（浇水或移入温室可唤醒）。' }];
        changedIds.push(plot.id);
      } else if (inSeason && plot.stage === 'dormant') {
        plot.stage = 'growing';
        plot.growthProgress = Math.max(0.35, plot.growthProgress);
        plot.logs = [...plot.logs.slice(-7), { day: this.data.day, text: '暖风回春，植株从休眠中复苏抽芽。' }];
        changedIds.push(plot.id);
      } else if (plot.stage === 'growing' || plot.stage === 'budding') {
        plot.growthProgress = Math.min(1, plot.growthProgress + 0.35);
        if (plot.growthProgress >= 1) plot.stage = 'blooming';
        else if (plot.growthProgress >= 0.48) plot.stage = 'budding';
        changedIds.push(plot.id);
      }
    }

    this.saveToStorage();
    this.emit('day_advanced', changedIds);
    const seasonMsg = prevSeason !== this.data.season ? `，进入新的季节！` : '';
    return {
      ok: true,
      message: `迎来第 ${this.data.day} 日（+4木材 +3石块）${seasonMsg}`,
      changedPlotIds: changedIds,
    };
  }

  // ===== Zone Expansion =====

  public unlockZone(zoneId: string): ActionResult {
    const zone = this.zoneMap.get(zoneId);
    if (!zone) return { ok: false, message: '未知区域' };
    if (this.isZoneUnlocked(zoneId)) return { ok: false, message: '该区域已解锁' };

    const r = this.data.resources;
    if (r.level < zone.unlockLevel) {
      return { ok: false, message: `需庄园等级 Lv.${zone.unlockLevel}（当前 Lv.${r.level}）` };
    }
    if (r.coins < zone.unlockCostCoins || r.wood < zone.unlockCostWood || r.stone < zone.unlockCostStone) {
      return {
        ok: false,
        message: `资源不足（需 ${zone.unlockCostCoins}金币、${zone.unlockCostWood}木材、${zone.unlockCostStone}石块）`,
      };
    }

    r.coins -= zone.unlockCostCoins;
    r.wood -= zone.unlockCostWood;
    r.stone -= zone.unlockCostStone;
    this.data.unlockedZoneIds.push(zoneId);

    // Pre-till 6 starter plots in the newly unlocked zone as a welcome gift!
    const changedIds: string[] = [];
    for (let row = 1; row <= 2; row++) {
      for (let col = 1; col <= 3; col++) {
        const pid = `${zoneId}_${row}_${col}`;
        const p = this.data.plots[pid];
        if (p && p.stage === 'untilled') {
          p.stage = 'tilled';
          p.moisture = 70;
          changedIds.push(pid);
        }
      }
    }

    this.data.stats.unlockZoneCount += 1;
    this.addExp(90);
    this.saveToStorage();
    this.emit('zone_unlocked', changedIds);
    return { ok: true, message: `成功扩建「${zone.name}」！已赠 6 块已开垦土地`, changedPlotIds: changedIds };
  }

  // ===== Shop =====

  public buySeed(speciesId: string, quantity = 5): ActionResult {
    const sp = this.getSpecies(speciesId);
    if (!sp) return { ok: false, message: '商品不存在' };
    const total = sp.seedPrice * quantity;
    if (this.data.resources.coins < total) return { ok: false, message: '金币不足' };

    this.data.resources.coins -= total;
    this.data.seeds[speciesId] = (this.data.seeds[speciesId] ?? 0) + quantity;
    this.saveToStorage();
    this.emit('inventory_changed');
    return { ok: true, message: `购入「${sp.name}」种子 ×${quantity}` };
  }

  public buySupply(
    type: 'fertilizer' | 'wood' | 'stone' | 'phAcidifier' | 'phAlkalizer',
    quantity = 5
  ): ActionResult {
    const prices: Record<typeof type, { cost: number; label: string }> = {
      fertilizer: { cost: 16, label: '有机花肥' },
      wood: { cost: 10, label: '雪松木材' },
      stone: { cost: 12, label: '青石建材' },
      phAcidifier: { cost: 24, label: '调蓝硫酸铝（降pH）' },
      phAlkalizer: { cost: 24, label: '调粉草木灰（升pH）' },
    };
    const item = prices[type];
    const total = item.cost * quantity;
    if (this.data.resources.coins < total) return { ok: false, message: '金币不足' };

    this.data.resources.coins -= total;
    this.data.resources[type] += quantity;
    this.saveToStorage();
    this.emit('inventory_changed');
    return { ok: true, message: `购入 ${item.label} ×${quantity}` };
  }

  public sellHarvestedFlower(speciesId: string, count = 1): ActionResult {
    const owned = this.data.harvested[speciesId] ?? 0;
    const sp = this.getSpecies(speciesId);
    if (!sp || owned < count) return { ok: false, message: '花材数量不足' };
    const stars = this.data.harvestedBestStars[speciesId] ?? 1;
    const earned = Math.round(sp.sellPrice * (0.85 + stars * 0.25)) * count;
    this.data.harvested[speciesId] = owned - count;
    this.data.resources.coins += earned;
    this.saveToStorage();
    this.emit('inventory_changed');
    return { ok: true, message: `售出 ${sp.name} ×${count}，获得 ${earned} 金币`, earnedCoins: earned };
  }

  // ===== Build Mode =====

  public placeStructure(
    itemId: string,
    worldX: number,
    worldY: number,
    worldZ: number,
    rotationQuarter: 0 | 1 | 2 | 3
  ): ActionResult {
    const item = BUILD_CATALOG.find((b) => b.id === itemId);
    if (!item) return { ok: false, message: '未找到建造项' };
    const r = this.data.resources;
    if (r.coins < item.costCoins || r.wood < item.costWood || r.stone < item.costStone) {
      return {
        ok: false,
        message: `建材不足（需 ${item.costCoins}金币 ${item.costWood}木 ${item.costStone}石）`,
      };
    }

    r.coins -= item.costCoins;
    r.wood -= item.costWood;
    r.stone -= item.costStone;

    const structure: PlacedStructure = {
      uid: `str_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
      itemId,
      worldX,
      worldY,
      worldZ,
      rotationQuarter,
    };
    this.data.structures.push(structure);
    this.data.stats.buildCount += 1;
    this.addExp(20);
    this.saveToStorage();
    this.emit('structures_changed');
    return { ok: true, message: `建造「${item.name}」成功（庄园美观 +${item.beautyScore}）` };
  }

  public removeStructure(uid: string): ActionResult {
    const idx = this.data.structures.findIndex((s) => s.uid === uid);
    if (idx === -1) return { ok: false, message: '建筑不存在' };
    const [removed] = this.data.structures.splice(idx, 1);
    const item = BUILD_CATALOG.find((b) => b.id === removed.itemId);
    if (item) {
      this.data.resources.coins += Math.round(item.costCoins * 0.6);
      this.data.resources.wood += Math.floor(item.costWood * 0.5);
      this.data.resources.stone += Math.floor(item.costStone * 0.5);
    }
    this.saveToStorage();
    this.emit('structures_changed');
    return { ok: true, message: '已收回建筑并返还部分建材' };
  }

  // ===== Breeding Lab =====

  public breedFlowers(parentAId: string, parentBId: string): ActionResult {
    if (parentAId === parentBId) {
      return { ok: false, message: '请选择两种不同的亲本花卉进行杂交' };
    }
    const parentA = this.getSpecies(parentAId);
    const parentB = this.getSpecies(parentBId);
    if (!parentA || !parentB) return { ok: false, message: '亲本品种无效' };

    const ownedA = this.data.harvested[parentAId] ?? 0;
    const ownedB = this.data.harvested[parentBId] ?? 0;
    if (ownedA < 1 || ownedB < 1) {
      return { ok: false, message: '每种亲本需要至少 1 枝已采收花材' };
    }
    if (this.data.resources.coins < 80) {
      return { ok: false, message: '育种实验费需 80 金币' };
    }

    this.data.harvested[parentAId] = ownedA - 1;
    this.data.harvested[parentBId] = ownedB - 1;
    this.data.resources.coins -= 80;

    const hybrid = createHybridSpecies(parentA, parentB);
    const alreadyExists = this.data.customHybrids.some((h) => h.id === hybrid.id);
    if (!alreadyExists) {
      this.data.customHybrids.push(hybrid);
      this.rebuildSpeciesIndex();
    }
    this.recordJournalDiscovery(hybrid.id);
    this.data.seeds[hybrid.id] = (this.data.seeds[hybrid.id] ?? 0) + 3;
    this.data.stats.breedCount += 1;
    this.addExp(48);
    this.saveToStorage();
    this.emit('breeding_completed');

    return {
      ok: true,
      message: alreadyExists
        ? `再次培育出「${hybrid.name}」，获得 3 粒杂交种子！`
        : `发现全新杂交品种「${hybrid.name}」！已收录手记并获赠 3 粒种子`,
      newHybrid: hybrid,
    };
  }

  // ===== Florist Workshop & Orders =====

  public craftBouquet(speciesIds: [string, string, string], wrap: WrapStyle): ActionResult {
    const needed: Record<string, number> = {};
    for (const sid of speciesIds) {
      needed[sid] = (needed[sid] ?? 0) + 1;
    }
    for (const [sid, qty] of Object.entries(needed)) {
      if ((this.data.harvested[sid] ?? 0) < qty) {
        const sp = this.getSpecies(sid);
        return { ok: false, message: `花材「${sp?.name ?? sid}」库存不足` };
      }
    }

    for (const [sid, qty] of Object.entries(needed)) {
      this.data.harvested[sid] -= qty;
    }

    const specs = speciesIds.map((id) => this.getSpecies(id)!);
    const uniqueCount = new Set(speciesIds).size;
    const raritySum = specs.reduce((acc, s) => acc + s.rarity, 0);
    const starAvg =
      specs.reduce((acc, s) => acc + (this.data.harvestedBestStars[s.id] ?? 1), 0) / 3;
    const wrapBonus = wrap === 'velvet' ? 9 : wrap === 'linen' ? 6 : 4;
    const harmonyScore = Math.min(
      100,
      Math.round(58 + uniqueCount * 7 + raritySum * 3.2 + starAvg * 4 + wrapBonus)
    );
    const baseValue = specs.reduce((acc, s) => acc + s.sellPrice, 0);
    const valueCoins = Math.round(baseValue * (1.25 + harmonyScore / 200));

    const wrapNames: Record<WrapStyle, string> = {
      kraft: '手札牛皮束',
      velvet: '丝绒礼赞束',
      linen: '亚麻田园束',
    };
    const bouquet: BouquetItem = {
      uid: `bq_${Date.now()}_${Math.floor(Math.random() * 999)}`,
      name: `${specs[0].name.slice(0, 2)}·${wrapNames[wrap]}`,
      speciesIds,
      wrap,
      harmonyScore,
      valueCoins,
      createdDay: this.data.day,
    };
    this.data.bouquets.unshift(bouquet);
    this.addExp(22);
    this.saveToStorage();
    this.emit('inventory_changed');
    return {
      ok: true,
      message: `制作完成「${bouquet.name}」（契合度 ${harmonyScore} 分）`,
    };
  }

  public fulfillOrder(orderId: string, bouquetUid: string): ActionResult {
    const order = this.data.orders.find((o) => o.id === orderId);
    const bIdx = this.data.bouquets.findIndex((b) => b.uid === bouquetUid);
    if (!order || order.completed) return { ok: false, message: '订单已结束' };
    if (bIdx === -1) return { ok: false, message: '未找到选定花束' };

    const bouquet = this.data.bouquets[bIdx];
    const hasAllRequired = order.requiredSpeciesIds.every((req) => bouquet.speciesIds.includes(req));
    if (!hasAllRequired) {
      return { ok: false, message: '该花束未包含订单指定的必需花材' };
    }
    if (bouquet.harmonyScore < order.minHarmony) {
      return { ok: false, message: `花束契合度需达到 ${order.minHarmony} 分以上` };
    }

    this.data.bouquets.splice(bIdx, 1);
    order.completed = true;
    const totalCoins = order.rewardCoins + Math.round(bouquet.valueCoins * 0.3);
    this.data.resources.coins += totalCoins;
    this.data.resources.petals += order.rewardPetals;
    this.data.stats.orderCount += 1;
    this.addExp(order.rewardExp);

    // Replace completed order with a fresh rotating commission
    this.spawnReplacementOrder(orderId);
    this.saveToStorage();
    this.emit('order_completed');
    return {
      ok: true,
      message: `交付订单成功！+${totalCoins}金币 +${order.rewardPetals}花瓣`,
      earnedCoins: totalCoins,
    };
  }

  private spawnReplacementOrder(completedId: string): void {
    const clients = [
      '白露 · 复古书店',
      '陈屿 · 画廊策展人',
      '伊芙琳 · 庄园主厨',
      '顾青 · 香氛调香师',
    ];
    const titles = ['晨雾灵感束', '假日茶席花礼', '油画静物花束', '私藏香氛礼束'];
    const discovered = this.getAllSpecies().filter((s) => this.data.journal[s.id]?.discovered);
    const pool = discovered.length >= 2 ? discovered : BASE_SPECIES.slice(0, 6);
    const seed = this.data.stats.orderCount + this.data.day;
    const a = pool[seed % pool.length];
    const b = pool[(seed + 2) % pool.length];

    const idx = this.data.orders.findIndex((o) => o.id === completedId);
    if (idx !== -1) {
      this.data.orders[idx] = {
        id: `ord_${Date.now()}`,
        clientName: clients[seed % clients.length],
        title: titles[seed % titles.length],
        requiredSpeciesIds: a.id === b.id ? [a.id] : [a.id, b.id],
        minHarmony: 70 + (seed % 3) * 4,
        rewardCoins: 300 + (seed % 4) * 55,
        rewardPetals: 18 + (seed % 3) * 6,
        rewardExp: 75 + (seed % 3) * 15,
        completed: false,
      };
    }
  }

  public sellBouquet(bouquetUid: string): ActionResult {
    const idx = this.data.bouquets.findIndex((b) => b.uid === bouquetUid);
    if (idx === -1) return { ok: false, message: '花束不存在' };
    const [b] = this.data.bouquets.splice(idx, 1);
    this.data.resources.coins += b.valueCoins;
    this.saveToStorage();
    this.emit('inventory_changed');
    return { ok: true, message: `售出「${b.name}」+${b.valueCoins}金币`, earnedCoins: b.valueCoins };
  }

  // ===== Quests =====

  public getQuestProgress(quest: QuestItem): number {
    return this.data.stats[quest.metric] ?? 0;
  }

  public claimQuest(questId: string): ActionResult {
    const q = this.data.quests.find((item) => item.id === questId);
    if (!q) return { ok: false, message: '任务不存在' };
    if (q.claimed) return { ok: false, message: '奖励已领取' };
    if (this.getQuestProgress(q) < q.target) return { ok: false, message: '尚未达成任务目标' };

    q.claimed = true;
    this.data.resources.coins += q.rewardCoins;
    this.data.resources.petals += q.rewardPetals;
    this.addExp(q.rewardExp);
    this.saveToStorage();
    this.emit('quest_claimed');
    return {
      ok: true,
      message: `领取「${q.title}」奖励：+${q.rewardCoins}金币 +${q.rewardPetals}花瓣`,
    };
  }
}
