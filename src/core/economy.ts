import {
  BASE_SPECIES,
  getZoneDef,
  makeHybridSpecies,
  STAR_PRICE_MULTIPLIERS,
} from './catalog';
import { addExp, getSpecies, isZoneUnlocked } from './simulation';
import type { ActionResult, FxEvent, GameStateV5 } from './types';

function ensureStarBucket(state: GameStateV5, speciesId: string): [number, number, number] {
  const total = Math.max(0, state.harvested[speciesId] || 0);
  if (!state.harvestedStars[speciesId]) {
    state.harvestedStars[speciesId] = [0, total, 0];
  }
  const bucket = state.harvestedStars[speciesId];
  const sum = bucket[0] + bucket[1] + bucket[2];
  if (sum !== total) {
    // Reconcile smoothly if legacy code modified harvested directly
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

export function getFlowerUnitPrice(baseSellPrice: number, stars: 1 | 2 | 3): number {
  return Math.round(baseSellPrice * STAR_PRICE_MULTIPLIERS[stars - 1]);
}

/** Consume harvested flowers from inventory (lowest stars first when crafting/breeding) */
export function consumeHarvestedFlower(
  state: GameStateV5,
  speciesId: string,
  qty = 1,
): boolean {
  const total = state.harvested[speciesId] || 0;
  if (qty <= 0 || total < qty) return false;
  const bucket = ensureStarBucket(state, speciesId);
  let rem = qty;
  for (let i = 0; i < 3 && rem > 0; i++) {
    const take = Math.min(bucket[i], rem);
    bucket[i] -= take;
    rem -= take;
  }
  state.harvested[speciesId] = Math.max(0, total - qty);
  return true;
}

/** Sell harvested flowers of a specific species (optionally targeting a star tier or selling all) */
export function sellHarvestedFlower(
  state: GameStateV5,
  speciesId: string,
  qty = 1,
  starTier?: 1 | 2 | 3,
): ActionResult {
  const sp = getSpecies(state, speciesId);
  if (!sp) return { ok: false, message: '未知花材', fx: [] };
  const total = state.harvested[speciesId] || 0;
  if (total <= 0 || qty <= 0) {
    return { ok: false, message: `「${sp.name}」库存不足`, fx: [] };
  }
  const bucket = ensureStarBucket(state, speciesId);

  let sold = 0;
  let coinsEarned = 0;
  if (starTier) {
    const idx = starTier - 1;
    const take = Math.min(bucket[idx], qty);
    if (take <= 0) return { ok: false, message: `该星级「${sp.name}」库存不足`, fx: [] };
    bucket[idx] -= take;
    sold = take;
    coinsEarned = take * getFlowerUnitPrice(sp.sellPrice, starTier);
  } else {
    // Sell highest-star flowers first for player-friendly revenue
    let rem = Math.min(qty, total);
    for (let i = 2; i >= 0 && rem > 0; i--) {
      const take = Math.min(bucket[i], rem);
      if (take > 0) {
        bucket[i] -= take;
        rem -= take;
        sold += take;
        coinsEarned += take * getFlowerUnitPrice(sp.sellPrice, (i + 1) as 1 | 2 | 3);
      }
    }
  }

  state.harvested[speciesId] = Math.max(0, bucket[0] + bucket[1] + bucket[2]);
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

/** One-click sell all harvested flowers in the warehouse */
export function sellAllHarvested(state: GameStateV5): ActionResult {
  let totalSold = 0;
  let totalCoins = 0;
  for (const [id, count] of Object.entries(state.harvested)) {
    if (!count || count <= 0) continue;
    const sp = getSpecies(state, id);
    if (!sp) continue;
    const bucket = ensureStarBucket(state, id);
    for (let i = 0; i < 3; i++) {
      const n = bucket[i];
      if (n > 0) {
        totalSold += n;
        totalCoins += n * getFlowerUnitPrice(sp.sellPrice, (i + 1) as 1 | 2 | 3);
        bucket[i] = 0;
      }
    }
    state.harvested[id] = 0;
  }
  if (totalSold === 0) {
    return { ok: false, message: '仓库暂无可出售的鲜花', fx: [] };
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
  const totalSeeds = Object.values(state.seeds).reduce((s, n) => s + (n || 0), 0);
  if (totalSeeds > 0) return false;
  const totalFlowers = Object.values(state.harvested).reduce((s, n) => s + (n || 0), 0);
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
): ActionResult {
  if (speciesA === speciesB) return { ok: false, message: '请选择两种不同亲本', fx: [] };
  const a = getSpecies(state, speciesA);
  const b = getSpecies(state, speciesB);
  if (!a || !b) return { ok: false, message: '亲本品种无效', fx: [] };
  if ((state.harvested[a.id] || 0) <= 0 || (state.harvested[b.id] || 0) <= 0) {
    return { ok: false, message: '亲本花材库存不足', fx: [] };
  }
  if (state.res.coins < 80) return { ok: false, message: '金币不足（需 80 金币）', fx: [] };

  consumeHarvestedFlower(state, a.id, 1);
  consumeHarvestedFlower(state, b.id, 1);
  state.res.coins -= 80;
  const hyb = makeHybridSpecies(a, b);
  if (!state.hybrids.some((h) => h.id === hyb.id)) state.hybrids.push(hyb);
  state.journal[hyb.id] = state.journal[hyb.id] || { disc: true, day: state.day, count: 0, best: 1 };
  state.seeds[hyb.id] = (state.seeds[hyb.id] || 0) + 3;
  state.stats.breed = (state.stats.breed || 0) + 1;
  const fx: FxEvent[] = [];
  const levelUps = addExp(state, 48, fx);
  return {
    ok: true,
    message: `培育成功「${hyb.name}」！获赠 3 粒杂交种子`,
    fx,
    levelUps,
  };
}

export function craftBouquet(state: GameStateV5, speciesIds: string[]): ActionResult {
  if (speciesIds.length !== 3) return { ok: false, message: '请选满 3 枝花材', fx: [] };
  const need: Record<string, number> = {};
  for (const id of speciesIds) need[id] = (need[id] || 0) + 1;
  for (const [id, n] of Object.entries(need)) {
    if ((state.harvested[id] || 0) < n) {
      return { ok: false, message: '所选花材库存不足', fx: [] };
    }
  }
  for (const id of speciesIds) consumeHarvestedFlower(state, id, 1);
  const sps = speciesIds.map((id) => getSpecies(state, id)!);
  const score = Math.min(100, 74 + new Set(speciesIds).size * 7);
  const val = Math.round(sps.reduce((sum, s) => sum + s.sellPrice, 0) * 1.6);
  state.bouquets.unshift({
    uid: 'bq_' + Date.now() + '_' + Math.floor(Math.random() * 999),
    name: `${sps[0].name.slice(0, 2)}·田园花束`,
    ids: [...speciesIds],
    score,
    val,
  });
  const fx: FxEvent[] = [];
  const levelUps = addExp(state, 22, fx);
  return { ok: true, message: `花束制作完成（契合度 ${score} 分）`, fx, levelUps };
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
  state.res.coins += o.coins;
  state.res.petals += o.petals;
  state.stats.order = (state.stats.order || 0) + 1;
  const fx: FxEvent[] = [{ kind: 'sell', coins: o.coins }];
  const levelUps = addExp(state, o.exp, fx);
  return {
    ok: true,
    message: `订单交付成功！+${o.coins}金 +${o.petals}瓣`,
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
