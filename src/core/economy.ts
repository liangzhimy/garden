import { BALANCE } from './balance';
import {
  BASE_SPECIES,
  BUILD_CATALOG,
  getZoneDef,
  hash2,
  makeHybridSpecies,
  STAR_PRICE_MULTIPLIERS,
} from './catalog';
import {
  addExp,
  allSpecies,
  computeScenicScore,
  getSeasonShowCountdown,
  getSpecies,
  isZoneUnlocked,
} from './simulation';
import type { ActionResult, BuiltKind, FloristOrder, FxEvent, GameStateV5, ShowMedal } from './types';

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

/** Consume harvested flowers from inventory (lowest stars first for breeding) */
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

/** Consume 1 harvested flower using highest star first for bouquet crafting and return its star tier */
function consumeBestFlowerForBouquet(state: GameStateV5, speciesId: string): 1 | 2 | 3 | null {
  const total = state.harvested[speciesId] || 0;
  if (total <= 0) return null;
  const bucket = ensureStarBucket(state, speciesId);
  for (let i = 2; i >= 0; i--) {
    if (bucket[i] > 0) {
      bucket[i] -= 1;
      state.harvested[speciesId] = Math.max(0, total - 1);
      return (i + 1) as 1 | 2 | 3;
    }
  }
  return null;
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
  const starTiers: number[] = [];
  for (const id of speciesIds) {
    const st = consumeBestFlowerForBouquet(state, id);
    starTiers.push(st ?? 1);
  }
  const avgStars = +(starTiers.reduce((a, b) => a + b, 0) / 3).toFixed(1);
  const sps = speciesIds.map((id) => getSpecies(state, id)!);
  const uniqueCnt = new Set(speciesIds).size;

  // Color palette & fragrance harmony theme bonus
  const palettes = sps.map((s) => s.palette ?? 'pastel');
  const uniquePalettes = new Set(palettes).size;
  const aromaticCnt = sps.filter((s) => s.aromatic).length;

  let themeBonus = 0;
  let themeLabel = '田园随心';
  if (uniquePalettes === 1) {
    themeBonus = 10;
    themeLabel = '同色雅集';
  } else if (uniquePalettes === 3) {
    themeBonus = 8;
    themeLabel = '暖阳撞色';
  }
  if (aromaticCnt >= 2) {
    themeBonus += 6;
    themeLabel = aromaticCnt === 3 ? '沁心芳香' : `${themeLabel}·芳`;
  }

  const starBonusScore = Math.round((avgStars - 1) * 5);
  const score = Math.min(100, 66 + uniqueCnt * 6 + starBonusScore + themeBonus);
  const starValMult = 1 + (avgStars - 1) * 0.16 + themeBonus * 0.012;
  const toolValMult = 1 + ((state.upgrades?.toolTier ?? 1) - 1) * 0.12;
  const val = Math.round(sps.reduce((sum, s) => sum + s.sellPrice, 0) * 1.6 * starValMult * toolValMult);
  const styleTag = score >= 95 ? '典藏花束' : uniqueCnt === 3 ? '繁花艺束' : '田园花束';
  state.bouquets.unshift({
    uid: 'bq_' + Date.now() + '_' + Math.floor(Math.random() * 999),
    name: `${sps[0].name.slice(0, 2)}·${styleTag}`,
    ids: [...speciesIds],
    score,
    val,
    avgStars,
    themeLabel,
  });
  const fx: FxEvent[] = [];
  const levelUps = addExp(state, 22, fx);
  return {
    ok: true,
    message: `花束制作完成（${themeLabel} · ${score}分 · 估值 ${val}金）`,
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

/** Generate a fresh dynamic florist order scaled to player progression & discovered pool */
export function generateDynamicOrder(state: GameStateV5, seedNum = 1): FloristOrder {
  const level = Math.max(1, state.res.level);
  const maxRarity = level >= 3 ? 4 : level >= 2 ? 2 : 1;
  const basePool = allSpecies(state).filter(
    (s) => s.rarity <= maxRarity || state.journal[s.id]?.disc || (state.harvested[s.id] || 0) > 0,
  );
  const pool = basePool.length >= 2 ? basePool : BASE_SPECIES.slice(0, 4);

  const existingPairs = new Set(state.orders.map((o) => [...o.req].sort().join('+')));
  let pickA = pool[0];
  let pickB = pool[Math.min(1, pool.length - 1)];

  for (let attempt = 0; attempt < 8; attempt++) {
    const r1 = hash2(state.day + seedNum * 3, attempt + 11, 5);
    const r2 = hash2(state.day + seedNum * 7, attempt + 29, 13);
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

  const clientIdx = Math.floor(hash2(seedNum, state.day + 5, 23) * ORDER_CLIENTS.length) % ORDER_CLIENTS.length;
  const entry = ORDER_CLIENTS[clientIdx];
  const titleIdx = Math.floor(hash2(state.day, seedNum + 17, 31) * entry.titles.length) % entry.titles.length;

  const isSpecial = seedNum > 0 && seedNum % 3 === 0;
  const baseVal = pickA.sellPrice + pickB.sellPrice + 40;
  const coins = Math.round(baseVal * (isSpecial ? 2.6 : 2.15) + level * 18);
  const petals = (isSpecial ? 22 : 12) + Math.min(14, (pickA.rarity + pickB.rarity) * 2);
  const exp = (isSpecial ? 95 : 65) + level * 8;
  const minH = isSpecial ? 84 : 74;

  return {
    id: `ord_${state.day}_${seedNum}_${Math.floor(hash2(seedNum, state.day, 41) * 9000 + 1000)}`,
    client: isSpecial ? `★ 珍藏客 · ${entry.client}` : entry.client,
    title: isSpecial ? `限定·${entry.titles[titleIdx]}` : entry.titles[titleIdx],
    req: [pickA.id, pickB.id],
    minH,
    coins,
    petals,
    exp,
    special: isSpecial,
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

  // Scenic score awards up to +25% guest tip bonus!
  const scenic = computeScenicScore(state);
  const scenicTipPct = Math.min(25, Math.floor(scenic / 60));
  const tipCoins = Math.round((o.coins * scenicTipPct) / 100);
  const totalCoins = o.coins + tipCoins;

  state.res.coins += totalCoins;
  state.res.petals += o.petals;
  state.stats.order = (state.stats.order || 0) + 1;

  // Keep order board fresh with 3 active dynamic commissions
  while (state.orders.length < 3) {
    state.orders.push(generateDynamicOrder(state, state.stats.order + state.orders.length));
  }

  const fx: FxEvent[] = [{ kind: 'sell', coins: totalCoins }];
  const levelUps = addExp(state, o.exp, fx);
  const tipTxt = tipCoins > 0 ? `（含景致小费+${tipCoins}）` : '';
  return {
    ok: true,
    message: `订单交付成功！+${totalCoins}金${tipTxt} +${o.petals}瓣`,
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

// ===== P1 PETAL ATELIER SHOP (BLUEPRINTS · CATALYST · TOOLS · FLOWER SPIRIT) =====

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

// ===== P2 14-DAY SEASON FLOWER SHOW EXHIBITION =====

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
  const totalScore = Math.round(bq.score + scenic / 8 + discCount * 4 + mutCount * 8);

  let medal: ShowMedal = 'bronze';
  let coinsAwarded = 260;
  let petalsAwarded = 22;
  let medalName = '青铜园艺奖';
  if (totalScore >= 220) {
    medal = 'royal';
    coinsAwarded = 720;
    petalsAwarded = 65;
    medalName = '皇家金冠大奖';
  } else if (totalScore >= 165) {
    medal = 'gold';
    coinsAwarded = 520;
    petalsAwarded = 45;
    medalName = '金穗花艺奖';
  } else if (totalScore >= 120) {
    medal = 'silver';
    coinsAwarded = 380;
    petalsAwarded = 32;
    medalName = '银露花境奖';
  }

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
