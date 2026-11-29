import { BALANCE } from './balance';
import {
  ALL_TRAITS,
  BASE_SPECIES,
  BUILD_CATALOG,
  COLOR_VARIANT_DEFS,
  FLOWER_TRAIT_DEFS,
  formatMutantLabel,
  getZoneDef,
  makeFlowerLotKey,
  makeHybridSpecies,
  makeMutantKey,
  MUTABLE_COLORS,
  STAR_PRICE_MULTIPLIERS,
} from './catalog';
import { mixHashU01, predictLabBreeding, stringHashInt } from './genetics';
import {
  addExp,
  allSpecies,
  computeScenicScore,
  getSeasonShowCountdown,
  getSpecies,
  isSpeciesInSeason,
  isZoneUnlocked,
} from './simulation';
import type {
  ActionResult,
  BouquetStemSpec,
  BuiltKind,
  FloristOrder,
  FlowerColorVariant,
  FlowerLotEntry,
  FlowerTrait,
  FxEvent,
  GameStateV5,
  IttenHarmonyKind,
  ShowMedal,
  WrapStyle,
} from './types';

function ensureStarBucket(state: GameStateV5, speciesId: string): [number, number, number] {
  const total = Math.max(0, state.harvested[speciesId] || 0);
  if (!state.harvestedStars[speciesId]) {
    state.harvestedStars[speciesId] = [0, total, 0];
  }
  const bucket = state.harvestedStars[speciesId];
  const sum = bucket[0] + bucket[1] + bucket[2];
  if (sum !== total) {
    const diff = total - sum;
    if (diff > 0) bucket[1] += diff;
    else {
      let rem = -diff;
      for (let i = 0; i < 3 && rem > 0; i++) {
        const take = Math.min(bucket[i], rem);
        bucket[i] -= take;
        rem -= take;
      }
    }
  }
  return bucket;
}

/**
 * Keeps `state.harvestedLots` 100% synchronized with `state.harvested` and `state.harvestedStars`.
 * Preserves all mutant/trait lots while seamlessly materializing plain lots if legacy callers mutated `harvested`.
 */
export function reconcileFlowerLots(state: GameStateV5, targetSpeciesId?: string): FlowerLotEntry[] {
  if (!Array.isArray(state.harvestedLots)) {
    state.harvestedLots = [];
  }
  const speciesKeys = targetSpeciesId
    ? [targetSpeciesId]
    : Array.from(
        new Set([
          ...Object.keys(state.harvested),
          ...state.harvestedLots.map((l) => l.speciesId),
        ]),
      );

  for (const sid of speciesKeys) {
    const bucket = ensureStarBucket(state, sid);
    const lotStarSums: [number, number, number] = [0, 0, 0];
    for (const l of state.harvestedLots) {
      if (l.speciesId === sid && l.count > 0) {
        lotStarSums[l.stars - 1] += l.count;
      }
    }

    for (let idx = 0; idx < 3; idx++) {
      const st = (idx + 1) as 1 | 2 | 3;
      const diff = bucket[idx] - lotStarSums[idx];
      if (diff > 0) {
        const plainKey = makeFlowerLotKey(sid, 'natural', null, st);
        const existing = state.harvestedLots.find((l) => l.key === plainKey);
        if (existing) existing.count += diff;
        else {
          state.harvestedLots.push({
            key: plainKey,
            speciesId: sid,
            colorVariant: 'natural',
            trait: null,
            stars: st,
            count: diff,
          });
        }
      } else if (diff < 0) {
        let rem = -diff;
        // Trim plain lots first so rare mutant/trait lots are never accidentally trimmed
        const candidates = state.harvestedLots
          .filter((l) => l.speciesId === sid && l.stars === st && l.count > 0)
          .sort((a, b) => {
            const aMut = a.colorVariant !== 'natural' || a.trait ? 1 : 0;
            const bMut = b.colorVariant !== 'natural' || b.trait ? 1 : 0;
            return aMut - bMut;
          });
        for (const c of candidates) {
          if (rem <= 0) break;
          const take = Math.min(c.count, rem);
          c.count -= take;
          rem -= take;
        }
      }
    }
  }

  state.harvestedLots = state.harvestedLots.filter((l) => l.count > 0);
  return state.harvestedLots;
}

function syncSpeciesCountsFromLots(state: GameStateV5, speciesId: string): void {
  const bucket: [number, number, number] = [0, 0, 0];
  for (const l of state.harvestedLots) {
    if (l.speciesId === speciesId && l.count > 0) {
      bucket[l.stars - 1] += l.count;
    }
  }
  state.harvestedStars[speciesId] = bucket;
  state.harvested[speciesId] = bucket[0] + bucket[1] + bucket[2];
}

/**
 * Compute single-stem market sell price incorporating star quality, `colorVariant.priceMult`, AND `trait.priceMult`.
 */
export function getFlowerUnitPrice(
  baseSellPrice: number,
  stars: 1 | 2 | 3,
  colorVariant: FlowerColorVariant = 'natural',
  trait: FlowerTrait | null = null,
): number {
  const starMult = STAR_PRICE_MULTIPLIERS[stars - 1];
  const colorMult = COLOR_VARIANT_DEFS[colorVariant]?.priceMult ?? 1.0;
  const traitMult = trait ? (FLOWER_TRAIT_DEFS[trait]?.priceMult ?? 1.0) : 1.0;
  return Math.round(baseSellPrice * starMult * colorMult * traitMult);
}

/** Consume harvested flowers from inventory (lowest value/stars first for breeding unless `lotKey` specified) */
export function consumeHarvestedFlower(
  state: GameStateV5,
  speciesId: string,
  qty = 1,
  lotKey?: string,
): FlowerLotEntry | null {
  reconcileFlowerLots(state, speciesId);
  const total = state.harvested[speciesId] || 0;
  if (qty <= 0 || total < qty) return null;

  if (lotKey) {
    const target = state.harvestedLots.find(
      (l) => l.key === lotKey && l.speciesId === speciesId && l.count >= qty,
    );
    if (!target) return null;
    const snap: FlowerLotEntry = { ...target, count: qty };
    target.count -= qty;
    state.harvestedLots = state.harvestedLots.filter((l) => l.count > 0);
    syncSpeciesCountsFromLots(state, speciesId);
    return snap;
  }

  const sp = getSpecies(state, speciesId);
  const basePrice = sp?.sellPrice ?? 40;
  const lots = state.harvestedLots
    .filter((l) => l.speciesId === speciesId && l.count > 0)
    .sort(
      (a, b) =>
        getFlowerUnitPrice(basePrice, a.stars, a.colorVariant, a.trait) -
        getFlowerUnitPrice(basePrice, b.stars, b.colorVariant, b.trait),
    );

  let rem = qty;
  let firstPicked: FlowerLotEntry | null = null;
  for (const l of lots) {
    if (rem <= 0) break;
    const take = Math.min(l.count, rem);
    if (!firstPicked) firstPicked = { ...l, count: take };
    l.count -= take;
    rem -= take;
  }
  state.harvestedLots = state.harvestedLots.filter((l) => l.count > 0);
  syncSpeciesCountsFromLots(state, speciesId);
  return firstPicked;
}

/** Consume 1 harvested flower using highest bouquet utility (trait + color + stars) or exact `lotKey` */
function consumeBestLotForBouquet(
  state: GameStateV5,
  speciesOrLotKey: string,
): FlowerLotEntry | null {
  reconcileFlowerLots(state);
  const exactLot = state.harvestedLots.find((l) => l.key === speciesOrLotKey && l.count > 0);
  if (exactLot) {
    const snap: FlowerLotEntry = { ...exactLot, count: 1 };
    exactLot.count -= 1;
    state.harvestedLots = state.harvestedLots.filter((l) => l.count > 0);
    syncSpeciesCountsFromLots(state, snap.speciesId);
    return snap;
  }

  const sp = getSpecies(state, speciesOrLotKey);
  if (!sp) return null;
  const candidates = state.harvestedLots
    .filter((l) => l.speciesId === speciesOrLotKey && l.count > 0)
    .sort((a, b) => {
      const scoreA =
        getFlowerUnitPrice(sp.sellPrice, a.stars, a.colorVariant, a.trait) +
        (a.trait ? FLOWER_TRAIT_DEFS[a.trait].bouquetBonus * 8 : 0);
      const scoreB =
        getFlowerUnitPrice(sp.sellPrice, b.stars, b.colorVariant, b.trait) +
        (b.trait ? FLOWER_TRAIT_DEFS[b.trait].bouquetBonus * 8 : 0);
      return scoreB - scoreA;
    });

  const best = candidates[0];
  if (!best) return null;
  const snap: FlowerLotEntry = { ...best, count: 1 };
  best.count -= 1;
  state.harvestedLots = state.harvestedLots.filter((l) => l.count > 0);
  syncSpeciesCountsFromLots(state, snap.speciesId);
  return snap;
}

/** Sell harvested flowers of a specific species or exact `lotKey` */
export function sellHarvestedFlower(
  state: GameStateV5,
  speciesId: string,
  qty = 1,
  starTier?: 1 | 2 | 3,
  lotKey?: string,
): ActionResult {
  reconcileFlowerLots(state, speciesId);
  const sp = getSpecies(state, speciesId);
  if (!sp) return { ok: false, message: '未知花材', fx: [] };
  const total = state.harvested[speciesId] || 0;
  if (total <= 0 || qty <= 0) {
    return { ok: false, message: `「${sp.name}」库存不足`, fx: [] };
  }

  const pool = state.harvestedLots
    .filter(
      (l) =>
        l.speciesId === speciesId &&
        l.count > 0 &&
        (!starTier || l.stars === starTier) &&
        (!lotKey || l.key === lotKey),
    )
    .sort(
      (a, b) =>
        getFlowerUnitPrice(sp.sellPrice, b.stars, b.colorVariant, b.trait) -
        getFlowerUnitPrice(sp.sellPrice, a.stars, a.colorVariant, a.trait),
    );

  if (pool.length === 0) {
    return { ok: false, message: `所选批次「${sp.name}」库存不足`, fx: [] };
  }

  let rem = qty;
  let sold = 0;
  let coinsEarned = 0;
  for (const lot of pool) {
    if (rem <= 0) break;
    const take = Math.min(lot.count, rem);
    lot.count -= take;
    rem -= take;
    sold += take;
    coinsEarned += take * getFlowerUnitPrice(sp.sellPrice, lot.stars, lot.colorVariant, lot.trait);
  }

  state.harvestedLots = state.harvestedLots.filter((l) => l.count > 0);
  syncSpeciesCountsFromLots(state, speciesId);

  state.res.coins += coinsEarned;
  state.stats.sell = (state.stats.sell || 0) + sold;

  const fx: FxEvent[] = [{ kind: 'sell', coins: coinsEarned }];
  const levelUps = addExp(state, Math.min(30, sold * 3), fx);
  return {
    ok: true,
    message: `售出 ${sp.name} ×${sold}，获得 +${coinsEarned} 金币`,
    fx,
    levelUps,
  };
}

/** One-click sell all harvested flowers in the warehouse (honoring all mutant & trait multipliers!) */
export function sellAllHarvested(state: GameStateV5): ActionResult {
  reconcileFlowerLots(state);
  let totalSold = 0;
  let totalCoins = 0;

  for (const lot of state.harvestedLots) {
    if (lot.count <= 0) continue;
    const sp = getSpecies(state, lot.speciesId);
    if (!sp) continue;
    totalSold += lot.count;
    totalCoins +=
      lot.count * getFlowerUnitPrice(sp.sellPrice, lot.stars, lot.colorVariant, lot.trait);
    lot.count = 0;
  }

  if (totalSold === 0) {
    return { ok: false, message: '仓库暂无可出售的鲜花', fx: [] };
  }

  state.harvestedLots = [];
  for (const k of Object.keys(state.harvested)) {
    state.harvested[k] = 0;
    state.harvestedStars[k] = [0, 0, 0];
  }

  state.res.coins += totalCoins;
  state.stats.sell = (state.stats.sell || 0) + totalSold;
  const fx: FxEvent[] = [{ kind: 'sell', coins: totalCoins }];
  const levelUps = addExp(state, Math.min(50, totalSold * 3), fx);
  return {
    ok: true,
    message: `一键售出 ${totalSold} 枝鲜花，共得 +${totalCoins} 金币`,
    fx,
    levelUps,
  };
}

export function buySeedPack(
  state: GameStateV5,
  speciesId: string,
  count: number,
): ActionResult {
  const sp = getSpecies(state, speciesId);
  if (!sp || count <= 0) return { ok: false, message: '无效花种', fx: [] };
  const cost = sp.seedPrice * count;
  if (state.res.coins < cost) {
    return { ok: false, message: `金币不足（需要 ${cost} 金币）`, fx: [] };
  }
  state.res.coins -= cost;
  state.seeds[speciesId] = (state.seeds[speciesId] || 0) + count;
  return {
    ok: true,
    message: `购入 ${sp.name} 种子 ×${count}（-${cost} 金币）`,
    fx: [],
  };
}

export function buySupply(
  state: GameStateV5,
  kind: 'fert' | 'acid' | 'alk' | 'mat',
): ActionResult {
  if (kind === 'fert') {
    if (state.res.coins < 60) return { ok: false, message: '金币不足（需 60 金币）', fx: [] };
    state.res.coins -= 60;
    state.res.fert += 5;
    return { ok: true, message: '购入有机花肥 ×5', fx: [] };
  }
  if (kind === 'acid') {
    if (state.res.coins < 45) return { ok: false, message: '金币不足（需 45 金币）', fx: [] };
    state.res.coins -= 45;
    state.res.acid += 3;
    return { ok: true, message: '购入蓝调酸土剂 ×3', fx: [] };
  }
  if (kind === 'alk') {
    if (state.res.coins < 45) return { ok: false, message: '金币不足（需 45 金币）', fx: [] };
    state.res.coins -= 45;
    state.res.alk += 3;
    return { ok: true, message: '购入粉调碱土剂 ×3', fx: [] };
  }
  if (state.res.coins < 120) return { ok: false, message: '金币不足（需 120 金币）', fx: [] };
  state.res.coins -= 120;
  state.res.wood += 8;
  state.res.stone += 8;
  return { ok: true, message: '购入木石建材各 ×8', fx: [] };
}

export function unlockZone(state: GameStateV5, zoneId: string): ActionResult {
  const z = getZoneDef(zoneId);
  if (!z) return { ok: false, message: '未知区域', fx: [] };
  if (isZoneUnlocked(state, zoneId)) {
    return { ok: false, message: `「${z.name}」已开放`, fx: [] };
  }
  if (state.res.level < z.lvl) {
    return { ok: false, message: `需庄园等级达到 Lv.${z.lvl} 才可扩建`, fx: [] };
  }
  if (
    state.res.coins < z.coins ||
    state.res.wood < z.wood ||
    state.res.stone < z.stone
  ) {
    return {
      ok: false,
      message: `资源不足（需 ${z.coins}金 · ${z.wood}木 · ${z.stone}石）`,
      fx: [],
    };
  }
  state.res.coins -= z.coins;
  state.res.wood -= z.wood;
  state.res.stone -= z.stone;
  state.unlocked.push(z.id);
  state.stats.unlock = (state.stats.unlock || 0) + 1;
  const fx: FxEvent[] = [{ kind: 'unlock', zoneId: z.id }];
  const levelUps = addExp(state, 90, fx);
  return {
    ok: true,
    message: `成功扩建「${z.name}」！`,
    fx,
    levelUps,
  };
}

/** Soft-lock protection: detects when player cannot afford cheapest seed and holds zero seeds/flowers/plants */
export function canClaimStarterRescue(state: GameStateV5): boolean {
  const minSeedPrice = Math.min(...BASE_SPECIES.map((s) => s.seedPrice));
  if (state.res.coins >= minSeedPrice) return false;
  const totalSeeds =
    Object.values(state.seeds).reduce((s, n) => s + (n || 0), 0) +
    (state.mutantSeeds || []).reduce((s, m) => s + (m.count || 0), 0);
  if (totalSeeds > 0) return false;
  const totalFlowers =
    Object.values(state.harvested).reduce((s, n) => s + (n || 0), 0) +
    state.bouquets.length;
  if (totalFlowers > 0) return false;
  const planted = Object.values(state.plots).some((p) => Boolean(p.speciesId));
  if (planted) return false;
  return true;
}

export function claimStarterRescue(state: GameStateV5): ActionResult {
  if (!canClaimStarterRescue(state)) {
    return { ok: false, message: '当前庄园仍有可用花种或花材，无需领取救济', fx: [] };
  }
  state.seeds.cosmos = (state.seeds.cosmos || 0) + 3;
  return {
    ok: true,
    message: '花农互助站赠予「白樱百合波斯菊」种子 ×3，重新出发吧！',
    fx: [],
  };
}

export function breedHybrid(
  state: GameStateV5,
  speciesA: string,
  speciesB: string,
  lotKeyA?: string,
  lotKeyB?: string,
): ActionResult {
  if (speciesA === speciesB) return { ok: false, message: '请选择两种不同亲本', fx: [] };
  reconcileFlowerLots(state);
  const a = getSpecies(state, speciesA);
  const b = getSpecies(state, speciesB);
  if (!a || !b) return { ok: false, message: '亲本品种无效', fx: [] };
  if ((state.harvested[a.id] || 0) <= 0 || (state.harvested[b.id] || 0) <= 0) {
    return { ok: false, message: '亲本花材库存不足', fx: [] };
  }
  if (state.res.coins < 80) return { ok: false, message: '金币不足（需 80 金币）', fx: [] };

  const pickedA = consumeHarvestedFlower(state, a.id, 1, lotKeyA);
  const pickedB = consumeHarvestedFlower(state, b.id, 1, lotKeyB);
  if (!pickedA || !pickedB) {
    return { ok: false, message: '所选亲本批次库存不足', fx: [] };
  }

  state.res.coins -= 80;
  const hyb = makeHybridSpecies(a, b);
  if (!state.hybrids.some((h) => h.id === hyb.id)) state.hybrids.push(hyb);
  state.journal[hyb.id] = state.journal[hyb.id] || { disc: true, day: state.day, count: 0, best: 1 };
  state.seeds[hyb.id] = (state.seeds[hyb.id] || 0) + 3;
  state.stats.breed = (state.stats.breed || 0) + 1;

  if (!state.pedigreeJournal) state.pedigreeJournal = {};
  if (!state.pedigreeJournal[hyb.id]) {
    state.pedigreeJournal[hyb.id] = {
      key: hyb.id,
      kind: 'hybrid',
      speciesId: hyb.id,
      partnerSpeciesId: b.id,
      colorVariant: pickedA.colorVariant !== 'natural' ? pickedA.colorVariant : pickedB.colorVariant,
      trait: pickedA.trait ?? pickedB.trait ?? null,
      soilPh: 6.6,
      microclimate: [`亲本：${a.name} × ${b.name}`],
      discoveredDay: state.day,
    };
  }

  // Mendelian F1 Bonus: parent genetics deterministically bias an extra Mutant Hybrid Seed!
  const pred = predictLabBreeding(a, b, pickedA, pickedB);
  const roll = mixHashU01(
    state.day * 19 + (state.stats.breed || 0),
    stringHashInt(a.id),
    stringHashInt(b.id),
    607,
  );
  let bonusMutTxt = '';
  if (roll < pred.bonusMutantSeedChance) {
    const mKey = makeMutantKey(hyb.id, pred.dominantColor, pred.dominantTrait);
    const mLabel = formatMutantLabel(hyb.name, pred.dominantColor, pred.dominantTrait);
    const existing = state.mutantSeeds.find((m) => m.key === mKey);
    if (existing) existing.count += 1;
    else {
      state.mutantSeeds.unshift({
        key: mKey,
        speciesId: hyb.id,
        colorVariant: pred.dominantColor,
        trait: pred.dominantTrait,
        label: mLabel,
        count: 1,
      });
    }
    if (!state.mutantJournal[mKey]) {
      state.mutantJournal[mKey] = {
        key: mKey,
        speciesId: hyb.id,
        colorVariant: pred.dominantColor,
        trait: pred.dominantTrait,
        label: mLabel,
        disc: true,
        day: state.day,
        count: 1,
        partnerSpeciesId: b.id,
        soilPh: 6.6,
        microclimate: ['育种台孟德尔定向杂交'],
      };
    } else {
      state.mutantJournal[mKey].count += 1;
    }
    state.pedigreeJournal[mKey] = {
      key: mKey,
      kind: 'mutant',
      speciesId: hyb.id,
      partnerSpeciesId: b.id,
      colorVariant: pred.dominantColor,
      trait: pred.dominantTrait,
      soilPh: 6.6,
      microclimate: [`孟德尔亲本：${a.name} × ${b.name}`],
      discoveredDay: state.day,
    };
    bonusMutTxt = ` + ★孟德尔变异种「${mLabel}」×1`;
  }

  const fx: FxEvent[] = [];
  const levelUps = addExp(state, 48, fx);
  return {
    ok: true,
    message: `培育成功「${hyb.name}」！获赠 3 粒杂交种子${bonusMutTxt}`,
    fx,
    levelUps,
  };
}

function circularHueDist(hA: number, hB: number): number {
  const diff = Math.abs(hA - hB) % 360;
  return diff > 180 ? 360 - diff : diff;
}

export interface BouquetEvaluation {
  score: number;
  val: number;
  rawStemSum: number;
  avgStars: number;
  themeLabel: string;
  harmonyKind: IttenHarmonyKind;
  spiralComplete: boolean;
  traitBonusTotal: number;
}

/**
 * Pure botanical & floristry evaluation combining:
 * 1. Spiral Hand-Tied Bouquet Anatomy (`focal` + `filler` + `foliage`)
 * 2. Johannes Itten 12-Part Color Wheel Harmony
 * 3. `COLOR_VARIANT_DEFS` & `FLOWER_TRAIT_DEFS` (`priceMult` + `bouquetBonus`)
 */
export function evaluateBouquetHarmony(
  state: GameStateV5,
  stems: BouquetStemSpec[],
  wrapStyle: WrapStyle = 'kraft_linen',
): BouquetEvaluation {
  const sps = stems.map((s) => getSpecies(state, s.speciesId)!);
  const uniqueSpeciesCnt = new Set(stems.map((s) => s.speciesId)).size;
  const avgStars = +(stems.reduce((sum, s) => sum + s.stars, 0) / Math.max(1, stems.length)).toFixed(1);

  // 1. Spiral Hand-Tied Structural Anatomy (Focal + Filler + Foliage)
  const roles = new Set(stems.map((s) => s.floralRole));
  const spiralComplete = roles.has('focal') && roles.has('filler') && roles.has('foliage');
  const spiralScore = spiralComplete
    ? BALANCE.bouquet.spiralTriadBonusScore
    : roles.has('focal') && roles.size >= 2
      ? BALANCE.bouquet.spiralPairBonusScore
      : 0;

  // 2. Johannes Itten Color Wheel Harmony
  const hasLunar = stems.some((s) => COLOR_VARIANT_DEFS[s.colorVariant]?.isAchromatic);
  const chromaticHues: number[] = [];
  stems.forEach((st, idx) => {
    const cDef = COLOR_VARIANT_DEFS[st.colorVariant];
    if (cDef?.isAchromatic) return;
    const h = cDef?.ittenHue ?? sps[idx]?.ittenHue ?? 20;
    chromaticHues.push(((h % 360) + 360) % 360);
  });

  const palettes = stems.map((st, idx) =>
    st.colorVariant === 'frost_blue' || st.colorVariant === 'twilight_violet'
      ? 'cool'
      : st.colorVariant === 'sunset_gold'
        ? 'warm'
        : st.colorVariant === 'blush_sakura'
          ? 'pastel'
          : st.colorVariant === 'lunar_white'
            ? 'ivory'
            : (sps[idx]?.palette ?? 'pastel'),
  );
  const uniquePalettes = new Set(palettes).size;

  let colorScore = 0;
  let harmonyKind: IttenHarmonyKind = 'rustic';
  let colorTag = '田园随心';

  if (hasLunar && chromaticHues.length >= 1) {
    colorScore = BALANCE.bouquet.ittenLunarBridgeScore;
    harmonyKind = 'lunar_bridge';
    colorTag = '月影留白';
  } else if (chromaticHues.length === 3) {
    const d01 = circularHueDist(chromaticHues[0], chromaticHues[1]);
    const d12 = circularHueDist(chromaticHues[1], chromaticHues[2]);
    const d02 = circularHueDist(chromaticHues[0], chromaticHues[2]);
    const maxD = Math.max(d01, d12, d02);
    const minD = Math.min(d01, d12, d02);

    if (maxD <= 24 || uniquePalettes === 1) {
      colorScore = 10;
      harmonyKind = 'monochrome';
      colorTag = '同色雅集';
    } else if (minD >= 92) {
      colorScore = BALANCE.bouquet.ittenTriadicScore;
      harmonyKind = 'triadic';
      colorTag = '伊顿三角弦';
    } else if (maxD >= 142) {
      colorScore = BALANCE.bouquet.ittenComplementaryScore;
      harmonyKind = 'complementary';
      colorTag = '伊顿补色束';
    } else if (maxD <= 65) {
      colorScore = BALANCE.bouquet.ittenAnalogousScore;
      harmonyKind = 'analogous';
      colorTag = '邻近色渐层';
    } else if (uniquePalettes === 3) {
      colorScore = 8;
      harmonyKind = 'complementary';
      colorTag = '暖阳撞色';
    }
  } else if (uniquePalettes === 1) {
    colorScore = 10;
    harmonyKind = 'monochrome';
    colorTag = '月华纯白';
  }

  // 3. Fragrance & Genetic Trait Bonuses (`FLOWER_TRAIT_DEFS[trait].bouquetBonus`)
  const aromaticCnt = stems.filter(
    (st, idx) => sps[idx]?.aromatic || st.trait === 'sweet_aroma',
  ).length;
  let aromaBonus = 0;
  if (aromaticCnt >= 2) {
    aromaBonus = 6;
    colorTag = aromaticCnt === 3 ? '沁心芳香' : `${colorTag}·芳`;
  }
  if (spiralComplete) {
    colorTag = `螺旋·${colorTag}`;
  }

  const traitBonusTotal = stems.reduce(
    (sum, st) => sum + (st.trait ? FLOWER_TRAIT_DEFS[st.trait].bouquetBonus : 0),
    0,
  );
  const mutantColorCount = stems.filter((st) => st.colorVariant !== 'natural').length;
  const wrapSynergy =
    (wrapStyle === 'twilight_velvet' && (mutantColorCount > 0 || traitBonusTotal > 0)) ||
    (wrapStyle === 'celadon_silk' && (harmonyKind === 'lunar_bridge' || harmonyKind === 'analogous'))
      ? 3
      : 0;

  const starBonusScore = Math.round((avgStars - 1) * 5);
  const rawScore =
    64 +
    uniqueSpeciesCnt * 5 +
    starBonusScore +
    spiralScore +
    colorScore +
    aromaBonus +
    traitBonusTotal +
    mutantColorCount * 2 +
    wrapSynergy;
  const score = Math.min(BALANCE.bouquet.maxHarmonyScore, rawScore);

  const rawStemSum = stems.reduce((sum, st, idx) => {
    const baseP = sps[idx]?.sellPrice ?? 40;
    return sum + getFlowerUnitPrice(baseP, st.stars, st.colorVariant, st.trait);
  }, 0);

  const spiralMult = spiralComplete ? BALANCE.bouquet.spiralTriadValMult : 1.0;
  const harmonyMult = 1 + (colorScore + aromaBonus + wrapSynergy) * 0.011 + traitBonusTotal * 0.015;
  const toolValMult = 1 + ((state.upgrades?.toolTier ?? 1) - 1) * 0.12;
  const val = Math.max(
    rawStemSum + 24,
    Math.round(rawStemSum * BALANCE.bouquet.baseCraftMultiplier * spiralMult * harmonyMult * toolValMult),
  );

  return {
    score,
    val,
    rawStemSum,
    avgStars,
    themeLabel: colorTag,
    harmonyKind,
    spiralComplete,
    traitBonusTotal,
  };
}

/**
 * Craft a 3-stem spiral bouquet from either `speciesIds` (`['cosmos', 'lavender', 'rose']`)
 * or explicit V6 `FlowerLotEntry.key`s (`['cosmos__frost_blue__sweet_aroma__s3', ...]`).
 */
export function craftBouquet(
  state: GameStateV5,
  speciesIdsOrLotKeys: string[],
  wrapStyle: WrapStyle = 'kraft_linen',
): ActionResult {
  if (speciesIdsOrLotKeys.length !== 3) {
    return { ok: false, message: '请选满 3 枝花材', fx: [] };
  }
  reconcileFlowerLots(state);

  // Pre-validate availability without mutating state
  const needByLotKey: Record<string, number> = {};
  const needBySpecies: Record<string, number> = {};
  for (const token of speciesIdsOrLotKeys) {
    const exact = state.harvestedLots.find((l) => l.key === token);
    if (exact) {
      needByLotKey[token] = (needByLotKey[token] || 0) + 1;
      needBySpecies[exact.speciesId] = (needBySpecies[exact.speciesId] || 0) + 1;
    } else {
      if (!getSpecies(state, token)) return { ok: false, message: '未知花材品种', fx: [] };
      needBySpecies[token] = (needBySpecies[token] || 0) + 1;
    }
  }

  for (const [lk, cnt] of Object.entries(needByLotKey)) {
    const found = state.harvestedLots.find((l) => l.key === lk);
    if (!found || found.count < cnt) {
      return { ok: false, message: '所选稀有批次库存不足', fx: [] };
    }
  }
  for (const [sid, cnt] of Object.entries(needBySpecies)) {
    if ((state.harvested[sid] || 0) < cnt) {
      return { ok: false, message: '所选花材库存不足', fx: [] };
    }
  }

  const pickedLots: FlowerLotEntry[] = [];
  for (const token of speciesIdsOrLotKeys) {
    const picked = consumeBestLotForBouquet(state, token);
    if (!picked) return { ok: false, message: '花材批次读取异常', fx: [] };
    pickedLots.push(picked);
  }

  const stems: BouquetStemSpec[] = pickedLots.map((lot) => {
    const sp = getSpecies(state, lot.speciesId)!;
    return {
      speciesId: lot.speciesId,
      colorVariant: lot.colorVariant,
      trait: lot.trait,
      stars: lot.stars,
      floralRole: sp.floralRole ?? 'focal',
    };
  });

  const evalRes = evaluateBouquetHarmony(state, stems, wrapStyle);
  const sps = stems.map((s) => getSpecies(state, s.speciesId)!);
  const uniqueCnt = new Set(stems.map((s) => s.speciesId)).size;
  const hasMutant = stems.some((s) => s.colorVariant !== 'natural' || Boolean(s.trait));
  const styleTag =
    evalRes.score >= 100 || hasMutant
      ? '高定典藏束'
      : evalRes.score >= 92
        ? '典藏花束'
        : uniqueCnt === 3
          ? '繁花艺束'
          : '田园花束';

  const ids = stems.map((s) => s.speciesId);
  state.bouquets.unshift({
    uid: 'bq_' + Date.now() + '_' + Math.floor(Math.random() * 999),
    name: `${sps[0].name.slice(0, 2)}·${styleTag}`,
    ids,
    score: evalRes.score,
    val: evalRes.val,
    avgStars: evalRes.avgStars,
    themeLabel: evalRes.themeLabel,
    stems,
    wrapStyle,
    harmonyKind: evalRes.harmonyKind,
    spiralComplete: evalRes.spiralComplete,
    traitBonusTotal: evalRes.traitBonusTotal,
  });

  state.stats.bouquet = (state.stats.bouquet || 0) + 1;
  const fx: FxEvent[] = [];
  const levelUps = addExp(state, 22, fx);
  return {
    ok: true,
    message: `花束制作完成（${evalRes.themeLabel} · ${evalRes.score}分 · 估值 ${evalRes.val}金）`,
    fx,
    levelUps,
  };
}

/** Direct sale for crafted bouquets so unwanted or surplus bouquets never get stuck */
export function sellBouquet(state: GameStateV5, bouquetUid: string): ActionResult {
  const bi = state.bouquets.findIndex((b) => b.uid === bouquetUid);
  if (bi === -1) return { ok: false, message: '未找到该成品花束', fx: [] };
  const [bq] = state.bouquets.splice(bi, 1);
  state.res.coins += bq.val;
  state.stats.sell = (state.stats.sell || 0) + 1;
  const fx: FxEvent[] = [{ kind: 'sell', coins: bq.val }];
  const levelUps = addExp(state, 12, fx);
  return {
    ok: true,
    message: `售出花束「${bq.name}」，获得 +${bq.val} 金币`,
    fx,
    levelUps,
  };
}

const ORDER_CLIENTS = [
  { client: '林晚 · 咖啡馆主理人', titles: ['窗边晴日花束', '午后手冲伴花', '木桌微风花礼'] },
  { client: '苏哲 · 植物插画师', titles: ['紫色田园写生束', '手账色彩标本束', '晨雾素描花材'] },
  { client: '安娜夫人 · 庄园茶会', titles: ['盛夏向阳礼束', '英式茶席桌花', '花园沙龙主题束'] },
  { client: '陆遥 · 书店店主', titles: ['静谧书页花束', '雨天橱窗花礼', '旧书香氛小束'] },
  { client: '顾清 · 瓷器匠人', titles: ['青瓷插花主材', '素雅瓶插花礼', '山谷窑变配色束'] },
  { client: '白露 · 音乐厅花艺顾问', titles: ['独奏会谢幕花束', '金色大厅礼花', '暮光弦乐花束'] },
];

/** Generate a fresh dynamic florist order scaled to season, progression & Haute Couture preferences */
export function generateDynamicOrder(state: GameStateV5, seedNum = 1): FloristOrder {
  const level = Math.max(1, state.res.level);
  const maxRarity = level >= 3 ? 4 : level >= 2 ? 2 : 1;
  const basePool = allSpecies(state).filter(
    (s) =>
      isSpeciesInSeason(state, s) ||
      s.rarity <= maxRarity ||
      state.journal[s.id]?.disc ||
      (state.harvested[s.id] || 0) > 0,
  );
  const pool = basePool.length >= 2 ? basePool : BASE_SPECIES.slice(0, 4);

  const existingPairs = new Set(state.orders.map((o) => [...o.req].sort().join('+')));
  let pickA = pool[0];
  let pickB = pool[Math.min(1, pool.length - 1)];

  for (let attempt = 0; attempt < 10; attempt++) {
    const r1 = mixHashU01(state.day + seedNum * 3, attempt + 11, pool.length, 5);
    const r2 = mixHashU01(state.day + seedNum * 7, attempt + 29, pool.length, 13);
    const i1 = Math.floor(r1 * pool.length) % pool.length;
    let i2 = Math.floor(r2 * pool.length) % pool.length;
    if (i2 === i1) i2 = (i1 + 1) % pool.length;
    const candA = pool[i1];
    const candB = pool[i2];
    const pairKey = [candA.id, candB.id].sort().join('+');
    pickA = candA;
    pickB = candB;
    if (!existingPairs.has(pairKey)) break;
  }

  const clientIdx =
    Math.floor(mixHashU01(seedNum, state.day + 5, 1, 23) * ORDER_CLIENTS.length) %
    ORDER_CLIENTS.length;
  const entry = ORDER_CLIENTS[clientIdx];
  const titleIdx =
    Math.floor(mixHashU01(state.day, seedNum + 17, 2, 31) * entry.titles.length) %
    entry.titles.length;

  const isSpecial = seedNum > 0 && seedNum % 3 === 0;
  const baseVal = pickA.sellPrice + pickB.sellPrice + 40;
  const coins = Math.round(baseVal * (isSpecial ? 2.55 : 2.15) + level * 18);
  const petals = (isSpecial ? 22 : 12) + Math.min(14, (pickA.rarity + pickB.rarity) * 2);
  const exp = (isSpecial ? 95 : 65) + level * 8;
  const minH = isSpecial ? 84 : 74;

  const preferredTrait = isSpecial
    ? ALL_TRAITS[Math.floor(mixHashU01(seedNum, state.day, 3, 79) * ALL_TRAITS.length) % ALL_TRAITS.length]
    : undefined;
  const preferredColor =
    isSpecial && level >= 2
      ? MUTABLE_COLORS[Math.floor(mixHashU01(seedNum, state.day, 4, 83) * MUTABLE_COLORS.length) % MUTABLE_COLORS.length]
      : undefined;

  const distinctRoles = (pickA.floralRole || 'focal') !== (pickB.floralRole || 'focal');

  return {
    id: `ord_${state.day}_${seedNum}_${Math.floor(mixHashU01(seedNum, state.day, 5, 41) * 9000 + 1000)}`,
    client: isSpecial ? `★ 高定客 · ${entry.client}` : entry.client,
    title: isSpecial ? `高定·${entry.titles[titleIdx]}` : entry.titles[titleIdx],
    req: [pickA.id, pickB.id],
    minH,
    coins,
    petals,
    exp,
    special: isSpecial,
    preferredTrait,
    preferredColor,
    requireSpiral: isSpecial && distinctRoles,
  };
}

export function fulfillOrder(
  state: GameStateV5,
  orderId: string,
  bouquetUid: string,
): ActionResult {
  const oi = state.orders.findIndex((o) => o.id === orderId);
  const bi = state.bouquets.findIndex((b) => b.uid === bouquetUid);
  if (oi === -1 || bi === -1) return { ok: false, message: '未找到匹配花束或委托', fx: [] };
  const o = state.orders[oi];
  const bq = state.bouquets[bi];
  if (bq.score < o.minH || !o.req.every((r) => bq.ids.includes(r))) {
    return { ok: false, message: '该花束不符合委托要求', fx: [] };
  }
  state.bouquets.splice(bi, 1);
  state.orders.splice(oi, 1);

  // 1. Scenic score guest tip bonus (up to +25%)
  const scenic = computeScenicScore(state);
  const scenicTipPct = Math.min(25, Math.floor(scenic / 60));
  const tipCoins = Math.round((o.coins * scenicTipPct) / 100);

  // 2. Haute Couture Genetic & Spiral Appraisal (`priceMult` + `bouquetBonus` from bouquet stems!)
  let coutureCoins = 0;
  let couturePetals = 0;
  if (bq.stems && bq.stems.length > 0) {
    let geneticMultAcc = 0;
    let traitPts = 0;
    for (const st of bq.stems) {
      if (st.colorVariant !== 'natural') {
        geneticMultAcc += (COLOR_VARIANT_DEFS[st.colorVariant]?.priceMult ?? 1) - 1;
        couturePetals += BALANCE.bouquet.coutureMutantPetalBonus;
      }
      if (st.trait) {
        const tDef = FLOWER_TRAIT_DEFS[st.trait];
        geneticMultAcc += tDef.priceMult - 1;
        traitPts += tDef.bouquetBonus;
        couturePetals += 3;
      }
      if (o.preferredTrait && st.trait === o.preferredTrait) {
        traitPts += 10;
        couturePetals += 5;
      }
      if (o.preferredColor && st.colorVariant === o.preferredColor) {
        geneticMultAcc += 0.25;
        couturePetals += 5;
      }
    }
    if (bq.spiralComplete && o.requireSpiral) {
      geneticMultAcc += 0.15;
      couturePetals += 4;
    }
    if (geneticMultAcc > 0 || traitPts > 0) {
      // Ensure fulfilling a couture order with mutant stems ALSO beats raw bouquet value!
      const geneticBoost = geneticMultAcc * 0.42 + traitPts * BALANCE.bouquet.coutureTraitCoinBonusPerPt;
      coutureCoins = Math.max(
        Math.max(0, bq.val - o.coins) + 35,
        Math.round(o.coins * geneticBoost),
      );
    }
  }

  const totalCoins = o.coins + tipCoins + coutureCoins;
  const totalPetals = o.petals + couturePetals;

  state.res.coins += totalCoins;
  state.res.petals += totalPetals;
  state.stats.order = (state.stats.order || 0) + 1;

  // Keep order board fresh with 3 active dynamic commissions
  while (state.orders.length < 3) {
    state.orders.push(generateDynamicOrder(state, state.stats.order + state.orders.length));
  }

  const fx: FxEvent[] = [{ kind: 'sell', coins: totalCoins }];
  const levelUps = addExp(state, o.exp, fx);
  const bonusTags: string[] = [];
  if (tipCoins > 0) bonusTags.push(`景致小费+${tipCoins}`);
  if (coutureCoins > 0) bonusTags.push(`高定基因溢价+${coutureCoins}`);
  const tipTxt = bonusTags.length > 0 ? `（${bonusTags.join(' · ')}）` : '';
  return {
    ok: true,
    message: `订单交付成功！+${totalCoins}金${tipTxt} +${totalPetals}瓣`,
    fx,
    levelUps,
  };
}

export function claimQuest(state: GameStateV5, questId: string): ActionResult {
  const q = state.quests.find((x) => x.id === questId);
  if (!q || q.done) return { ok: false, message: '目标已领取或不存在', fx: [] };
  if ((state.stats[q.m] || 0) < q.t) return { ok: false, message: '目标尚未达成', fx: [] };
  q.done = true;
  state.res.coins += q.coins;
  state.res.petals += q.petals;
  const fx: FxEvent[] = [{ kind: 'sell', coins: q.coins }];
  const levelUps = addExp(state, q.exp, fx);
  return {
    ok: true,
    message: `领奖「${q.title}」+${q.coins}金 +${q.petals}瓣`,
    fx,
    levelUps,
  };
}

// ===== PETAL ATELIER SHOP (BLUEPRINTS · CATALYST · TOOLS · FLOWER SPIRIT) =====

export function unlockBlueprintWithPetals(state: GameStateV5, kind: BuiltKind): ActionResult {
  const def = BUILD_CATALOG.find((b) => b.id === kind);
  if (!def || !def.requiresBlueprint) {
    return { ok: false, message: '该设施无需蓝图或不存在', fx: [] };
  }
  if (state.upgrades.blueprints.includes(kind)) {
    return { ok: false, message: `已掌握「${def.name}」蓝图`, fx: [] };
  }
  const cost = def.blueprintPetals ?? 20;
  if (state.res.petals < cost) {
    return { ok: false, message: `花瓣不足（需 ${cost} 花瓣）`, fx: [] };
  }
  state.res.petals -= cost;
  state.upgrades.blueprints.push(kind);
  const fx: FxEvent[] = [];
  const levelUps = addExp(state, 35, fx);
  return {
    ok: true,
    message: `解锁蓝图「${def.name}」！前往建造模式即可放置`,
    fx,
    levelUps,
  };
}

export function buyCatalystWithPetals(state: GameStateV5): ActionResult {
  const cost = BALANCE.petalShop.catalystPackPetals;
  const qty = BALANCE.petalShop.catalystPackQty;
  if (state.res.petals < cost) {
    return { ok: false, message: `花瓣不足（需 ${cost} 花瓣）`, fx: [] };
  }
  state.res.petals -= cost;
  state.res.catalyst = (state.res.catalyst || 0) + qty;
  return {
    ok: true,
    message: `兑换「基因催化露」×${qty}（-${cost} 花瓣）`,
    fx: [],
  };
}

export function upgradeToolTier(state: GameStateV5): ActionResult {
  const cur = state.upgrades.toolTier;
  if (cur >= 3) {
    return { ok: false, message: '园艺工具已达最高「黄金花匠套」', fx: [] };
  }
  const nextTier = (cur + 1) as 2 | 3;
  const coinsCost = nextTier === 2 ? BALANCE.petalShop.toolTier2Coins : BALANCE.petalShop.toolTier3Coins;
  const petalsCost = nextTier === 2 ? BALANCE.petalShop.toolTier2Petals : BALANCE.petalShop.toolTier3Petals;
  if (state.res.coins < coinsCost || state.res.petals < petalsCost) {
    return {
      ok: false,
      message: `升级需 ${coinsCost} 金币 + ${petalsCost} 花瓣`,
      fx: [],
    };
  }
  state.res.coins -= coinsCost;
  state.res.petals -= petalsCost;
  state.upgrades.toolTier = nextTier;
  const fx: FxEvent[] = [];
  const levelUps = addExp(state, 45, fx);
  const title = nextTier === 2 ? '铜质园艺套（养护升星+花束溢价）' : '黄金花匠套（十字溅射浇水+双倍加成）';
  return {
    ok: true,
    message: `工具晋升「${title}」！`,
    fx,
    levelUps,
  };
}

export function unlockGardenerAssistant(state: GameStateV5): ActionResult {
  if (state.upgrades.gardenerUnlocked) {
    return { ok: false, message: '花灵小助手已在庄园驻守', fx: [] };
  }
  const { gardenerCoins, gardenerPetals } = BALANCE.petalShop;
  if (state.res.coins < gardenerCoins || state.res.petals < gardenerPetals) {
    return {
      ok: false,
      message: `邀请花灵小助手需 ${gardenerCoins} 金币 + ${gardenerPetals} 花瓣`,
      fx: [],
    };
  }
  state.res.coins -= gardenerCoins;
  state.res.petals -= gardenerPetals;
  state.upgrades.gardenerUnlocked = true;
  const fx: FxEvent[] = [];
  const levelUps = addExp(state, 60, fx);
  return {
    ok: true,
    message: '「花灵小助手」入驻庄园！离线自动润土并采收多年生鲜花',
    fx,
    levelUps,
  };
}

// ===== 14-DAY SEASON FLOWER SHOW EXHIBITION (WITH GENETIC TRAIT & SPIRAL JUDGING) =====

export function submitSeasonFlowerShow(
  state: GameStateV5,
  bouquetUid: string,
): ActionResult {
  const showInfo = getSeasonShowCountdown(state);
  if (!showInfo.isShowWindow) {
    return {
      ok: false,
      message: `距本季花展评审还剩 ${showInfo.daysRemaining} 日（第 13–14 日开放参展）`,
      fx: [],
    };
  }
  if (showInfo.alreadySubmitted) {
    return { ok: false, message: '本季庄园花展已完成评审，期待下一季！', fx: [] };
  }
  const bi = state.bouquets.findIndex((b) => b.uid === bouquetUid);
  if (bi === -1) return { ok: false, message: '请选择一束成品花束参展', fx: [] };

  const [bq] = state.bouquets.splice(bi, 1);
  const scenic = computeScenicScore(state);
  const discCount = Object.values(state.journal).filter((j) => j.disc).length;
  const mutCount = Object.values(state.mutantJournal || {}).filter((j) => j.disc).length;

  // Evaluate stem-level genetic prestige (`priceMult` & `bouquetBonus`) on the show stage!
  let stemGeneticScore = 0;
  let stemPrizeBonusMult = 1.0;
  if (bq.stems && bq.stems.length > 0) {
    for (const st of bq.stems) {
      if (st.colorVariant !== 'natural') {
        const cMult = COLOR_VARIANT_DEFS[st.colorVariant]?.priceMult ?? 1;
        stemGeneticScore += Math.round((cMult - 1) * 26);
        stemPrizeBonusMult += (cMult - 1) * 0.25;
      }
      if (st.trait) {
        const tDef = FLOWER_TRAIT_DEFS[st.trait];
        stemGeneticScore += Math.round(tDef.bouquetBonus * BALANCE.bouquet.showMutantScorePerPt);
        stemPrizeBonusMult += (tDef.priceMult - 1) * 0.28;
      }
    }
  }
  if (bq.spiralComplete) {
    stemGeneticScore += 8;
  }

  const totalScore = Math.round(
    bq.score + scenic / 8 + discCount * 4 + mutCount * 8 + stemGeneticScore,
  );

  let medal: ShowMedal = 'bronze';
  let baseCoins = 260;
  let basePetals = 22;
  let medalName = '青铜园艺奖';
  if (totalScore >= 220) {
    medal = 'royal';
    baseCoins = 720;
    basePetals = 65;
    medalName = '皇家金冠大奖';
  } else if (totalScore >= 165) {
    medal = 'gold';
    baseCoins = 520;
    basePetals = 45;
    medalName = '金穗花艺奖';
  } else if (totalScore >= 120) {
    medal = 'silver';
    baseCoins = 380;
    basePetals = 32;
    medalName = '银露花境奖';
  }

  const coinsAwarded = Math.max(bq.val + 80, Math.round(baseCoins * stemPrizeBonusMult));
  const petalsAwarded = Math.round(basePetals * Math.min(1.65, stemPrizeBonusMult));

  state.res.coins += coinsAwarded;
  state.res.petals += petalsAwarded;
  state.stats.show = (state.stats.show || 0) + 1;
  state.seasonShows.unshift({
    seasonIndex: showInfo.seasonIndex,
    season: showInfo.season,
    day: state.day,
    bouquetName: bq.name,
    totalScore,
    medal,
    coinsAwarded,
    petalsAwarded,
  });

  const fx: FxEvent[] = [{ kind: 'sell', coins: coinsAwarded }];
  const levelUps = addExp(state, 110, fx);
  return {
    ok: true,
    message: `花展评审荣获「${medalName}」（总分 ${totalScore}）！+${coinsAwarded}金 +${petalsAwarded}瓣`,
    fx,
    levelUps,
  };
}
