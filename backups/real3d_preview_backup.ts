import * as THREE from 'three';

declare global {
  interface Window {
    __REAL3D_ASSETS__: Record<string, string>;
    __real3d?: any;
  }
}

type LandState = 'wilderness' | 'cleared' | 'tilled' | 'seedling' | 'growing' | 'blooming';
type BuiltKind = 'fence_wood' | 'path_cobble' | 'bed_wood' | 'bed_stone' | 'trellis_arch' | 'lantern';

interface Species {
  id: string;
  name: string;
  latin: string;
  cat: 'annual' | 'perennial' | 'bulb' | 'shrub' | 'hybrid';
  sun: string;
  seasonTxt: string;
  dur: number;
  seedPrice: number;
  sellPrice: number;
  rarity: number;
  desc: string;
  isHybrid?: boolean;
}

interface PlotCell {
  id: string;
  col: number;
  row: number;
  x: number;
  z: number;
  y: number;
  zoneId: string;
  state: LandState;
  speciesId: string | null;
  prog: number;
  dayPlanted: number;
  moisture: number;
  ph: number;
  health: number;
  fert: boolean;
  pruned: boolean;
  poll: boolean;
  stars: number;
  built: BuiltKind | null;
  builtRot: number;
  logs: { day: number; text: string }[];
}

interface ZoneDef {
  id: string;
  name: string;
  short: string;
  sub: string;
  desc: string;
  xMin: number;
  xMax: number;
  zMin: number;
  zMax: number;
  cx: number;
  cz: number;
  lvl: number;
  coins: number;
  wood: number;
  stone: number;
  bonus: number;
  gh?: boolean;
}

const ASSETS = window.__REAL3D_ASSETS__ || {};

const BASE_SPECIES: Species[] = [
  { id: 'rose', name: '朱丽叶月季', latin: 'Rosa × hybrida', cat: 'shrub', sun: '全日照', seasonTxt: '4–10月（多季）', dur: 32, seedPrice: 28, sellPrice: 78, rarity: 2, desc: '柔粉杏色重瓣古典月季，花型丰盈，在暖阳下呈现丝绒质感。' },
  { id: 'hydrangea', name: '无尽夏绣球', latin: 'Hydrangea macrophylla', cat: 'shrub', sun: '半日照', seasonTxt: '6–9月（春夏）', dur: 30, seedPrice: 26, sellPrice: 72, rarity: 2, desc: '随土壤 pH 自然变色：微酸呈雾蓝，微碱呈暮粉。' },
  { id: 'lavender', name: '狭叶薰衣草', latin: 'Lavandula angustifolia', cat: 'perennial', sun: '全日照', seasonTxt: '5–9月（多季）', dur: 24, seedPrice: 18, sellPrice: 48, rarity: 1, desc: '蓝紫穗状花序轻柔摇曳，成片种植可形成普罗旺斯花海。' },
  { id: 'tulip', name: '柔雾郁金香', latin: 'Tulipa gesneriana', cat: 'bulb', sun: '全日照', seasonTxt: '3–5月（春季）', dur: 22, seedPrice: 22, sellPrice: 58, rarity: 2, desc: '蜜桃与奶油色渐层的球根郁金香，清晨露光下温润雅致。' },
  { id: 'sunflower', name: '梵高向日葵', latin: 'Helianthus annuus', cat: 'annual', sun: '全日照', seasonTxt: '6–8月（夏季）', dur: 26, seedPrice: 20, sellPrice: 55, rarity: 1, desc: '沉静琥珀金花盘与深橄榄叶，点亮庄园暖阳气息。' },
  { id: 'cosmos', name: '白樱波斯菊', latin: 'Cosmos bipinnatus', cat: 'annual', sun: '全日照', seasonTxt: '5–10月（多季）', dur: 18, seedPrice: 14, sellPrice: 38, rarity: 1, desc: '轻盈野趣的素白淡粉花瓣，生长迅速，最易铺展自然花境。' },
  { id: 'anemone', name: '墨蕊银莲花', latin: 'Anemone coronaria', cat: 'bulb', sun: '半日照', seasonTxt: '春秋冬季', dur: 38, seedPrice: 36, sellPrice: 94, rarity: 3, desc: '象牙白花瓣衬深蓝墨蕊，高级花束中极具辨识度的主角花材。' },
  { id: 'lily', name: '晨露铃兰', latin: 'Convallaria majalis', cat: 'perennial', sun: '散射光', seasonTxt: '4–6月（春季）', dur: 42, seedPrice: 44, sellPrice: 116, rarity: 3, desc: '垂挂如风铃的洁白小花，喜树荫与玻璃温室的柔和散射光。' },
];

const BUILD_CATALOG: { id: BuiltKind; name: string; cat: 'farm' | 'decor'; coins: number; wood: number; stone: number; desc: string }[] = [
  { id: 'fence_wood', name: '木质围栏', cat: 'decor', coins: 35, wood: 2, stone: 0, desc: '自然风化雪松矮栏，可自由围合花田或随时拆除。' },
  { id: 'path_cobble', name: '青石小径', cat: 'decor', coins: 30, wood: 0, stone: 2, desc: '纤窄苔藓石板小路，与草地边缘自然过渡，不占多余耕地。' },
  { id: 'bed_wood', name: '木质花圃', cat: 'farm', coins: 90, wood: 4, stone: 0, desc: '矮木围边花床，落地自动整地为沃土并提升生长速度 +15%。' },
  { id: 'bed_stone', name: '石砌花坛', cat: 'farm', coins: 120, wood: 0, stone: 5, desc: '乡村青石围砌花台，保水润泽并提升花朵星级概率。' },
  { id: 'trellis_arch', name: '木质花架', cat: 'farm', coins: 150, wood: 5, stone: 1, desc: '经典人字形攀援月季木架，赋予花田立体层次与 +15% 增速。' },
  { id: 'lantern', name: '暖光庭灯', cat: 'decor', coins: 80, wood: 1, stone: 2, desc: '黄昏与夜色亮起真实琥珀暖光的铁艺田园路灯。' },
];

// World Grid: 24 columns x 20 rows (tile = 1.9m => 45.6m x 38m playable continuous rolling landscape + outer hills & lake)
const COLS = 24;
const ROWS = 20;
const TILE = 1.9;
const ORIGIN_X = -(COLS * TILE) / 2;
const ORIGIN_Z = -10.5; // z goes from -10.5 (right in front of cottage/glasshouse) to +27.5 (sprawling valley)

const ZONES: ZoneDef[] = [
  { id: 'center', name: '中央庄园花谷', short: '中央花谷', sub: '初始核心花田与开阔荒地', desc: '石屋门前的向阳缓坡花谷，包含初始花圃与大片可自由清理开垦的自然草地。', xMin: -10, xMax: 10, zMin: -9, zMax: 11, cx: 0, cz: 1, lvl: 1, coins: 0, wood: 0, stone: 0, bonus: 0.05 },
  { id: 'west', name: '西翼林间草坡', short: '西翼草坡', sub: '广袤荒野草甸 · 自由规划', desc: '延伸至西侧树林的微起伏草坡，无围栏束缚，可连片开垦成超大玫瑰与薰衣草花海。', xMin: -23, xMax: -10, zMin: -9, zMax: 13, cx: -16, cz: 2, lvl: 1, coins: 0, wood: 0, stone: 0, bonus: 0.08 },
  { id: 'east', name: '东侧古井缓坡', short: '东侧缓坡', sub: '水井与向阳高坡花田', desc: '靠近石砌水井与山湖微风的开阔坡地，土壤润泽，适合向日葵、绣球与花架造型。', xMin: 10, xMax: 23, zMin: -9, zMax: 13, cx: 16, cz: 2, lvl: 1, coins: 0, wood: 0, stone: 0, bonus: 0.10 },
  { id: 'south', name: '南谷远景花海', short: '南谷花海', sub: '超大连续种植谷地', desc: '庄园南侧最宽广的连片开阔田野，远景俯瞰时可规划数百株成片花海。', xMin: -23, xMax: 23, zMin: 11, zMax: 28, cx: 0, cz: 19, lvl: 1, coins: 0, wood: 0, stone: 0, bonus: 0.06 },
  { id: 'glasshouse', name: '阳光玻璃温室', short: '玻璃温室', sub: '四季恒温 · 生长 +35%（扩建）', desc: '维多利亚锻铁玻璃暖房，无视季节与寒冬，培育珍稀杂交花卉的理想空间。', xMin: 2, xMax: 11, zMin: -16, zMax: -9, cx: 6.2, cz: -12.6, lvl: 2, coins: 1200, wood: 14, stone: 10, bonus: 0.35, gh: true },
];

// Deterministic pseudo-random hash for organic per-plant variation
function hash2(c: number, r: number, salt = 0): number {
  const n = Math.sin(c * 127.1 + r * 311.7 + salt * 74.7) * 43758.5453123;
  return n - Math.floor(n);
}

// Smooth organic rolling terrain heightfield
function terrainHeight(x: number, z: number): number {
  let h = 0;
  // Gentle rise toward the northern stone cottage & glasshouse terrace
  if (z < -7.5) {
    const t = Math.min(1, (-7.5 - z) / 11.0);
    h += t * t * (3 - 2 * t) * 1.15;
  }
  // Natural subtle rural hillside undulation across the estate
  h += Math.sin(x * 0.11 + 0.5) * Math.cos(z * 0.10 - 0.3) * 0.28;
  h += Math.sin((x - z) * 0.085) * 0.18;
  // Gentle slope down toward the eastern alpine lake beyond x > 21
  if (x > 20.5) {
    const t = Math.min(1, (x - 20.5) / 11.0);
    h -= t * t * 1.55;
  }
  // Outer western gentle hill rise
  if (x < -21.5) {
    const t = Math.min(1, (-21.5 - x) / 14.0);
    h += t * t * 2.2;
  }
  return h;
}

function zoneForCoord(x: number, z: number): string {
  if (z < -9.2 && x >= 1.8 && x <= 11.2) return 'glasshouse';
  if (z >= 11.5) return 'south';
  if (x < -9.5) return 'west';
  if (x > 9.5) return 'east';
  return 'center';
}

// ===== Audio Foley Synth =====
let audioCtx: AudioContext | null = null;
let muted = false;
function getAudio() {
  if (muted) return null;
  try {
    audioCtx = audioCtx || new (window.AudioContext || (window as any).webkitAudioContext)();
    if (audioCtx.state === 'suspended') audioCtx.resume();
    return audioCtx;
  } catch { return null; }
}
function playTone(freqs: number[], type: OscillatorType = 'sine', dur = 0.12, vol = 0.045) {
  const ac = getAudio(); if (!ac) return;
  const now = ac.currentTime;
  freqs.forEach((f, i) => {
    const o = ac.createOscillator(), g = ac.createGain();
    o.type = type; o.frequency.setValueAtTime(f, now + i * 0.045);
    g.gain.setValueAtTime(vol, now + i * 0.045);
    g.gain.exponentialRampToValueAtTime(0.0008, now + i * 0.045 + dur);
    o.connect(g).connect(ac.destination);
    o.start(now + i * 0.045); o.stop(now + i * 0.045 + dur + 0.02);
  });
}
function playNoise(dur = 0.12, freq = 600, vol = 0.04) {
  const ac = getAudio(); if (!ac) return;
  const len = Math.floor(ac.sampleRate * dur);
  const buf = ac.createBuffer(1, len, ac.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = ac.createBufferSource(); src.buffer = buf;
  const flt = ac.createBiquadFilter(); flt.type = 'bandpass'; flt.frequency.value = freq;
  const g = ac.createGain(); g.gain.value = vol;
  src.connect(flt).connect(g).connect(ac.destination);
  src.start();
}

// ===== Game State =====
const SAVE_KEY = 'flora_atelier_real3d_v1';
function createFreshState() {
  const plots: Record<string, PlotCell> = {};
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      const x = ORIGIN_X + (c + 0.5) * TILE;
      const z = ORIGIN_Z + (r + 0.5) * TILE;
      // Leave cottage porch footprint (x in [-11.5, 1.5], z < -8.8) & stone well footprint (x in [13.2, 16.2], z in [-7.6, -4.6]) non-plot
      if (z < -8.8 && x < 1.5) continue;
      if (z < -8.8 && x > 11.2) continue;
      if (Math.hypot(x - 14.5, z + 6.2) < 2.2) continue;

      const id = `p_${c}_${r}`;
      const y = terrainHeight(x, z);
      const zoneId = zoneForCoord(x, z);
      plots[id] = {
        id, col: c, row: r, x, z, y, zoneId,
        state: zoneId === 'glasshouse' ? 'tilled' : 'wilderness',
        speciesId: null, prog: 0, dayPlanted: 0,
        moisture: zoneId === 'glasshouse' ? 72 : 46,
        ph: 6.8, health: 100,
        fert: false, pruned: false, poll: false, stars: 1,
        built: null, builtRot: 0, logs: [],
      };
    }
  }

  // Narrow rustic cobblestone path from cottage porch curving gracefully south (width 1 tile, leaving ~92% farmable!)
  const pathCells: [number, number][] = [
    [9, 1], [9, 2], [9, 3], [9, 4], [9, 5], [9, 6], [9, 7], [9, 8], [9, 9],
    [10, 4], [11, 4], [12, 4], [13, 4],
  ];
  for (const [c, r] of pathCells) {
    const p = plots[`p_${c}_${r}`];
    if (p) { p.state = 'cleared'; p.built = 'path_cobble'; }
  }

  // Starter cozy lush flower beds in central valley (matching image.png's iconic rose/hydrangea/lavender/sunflower harmony!)
  // Plus open tilled beds & cleared dirt right beside them so the player immediately sees ALL 6 land states!
  const starterPlants: [number, number, string, LandState, number, number, BuiltKind | null][] = [
    // Lush Rose bed (right-front, matching image.png!)
    [11, 6, 'rose', 'blooming', 1, 6.8, 'bed_wood'],
    [12, 6, 'rose', 'blooming', 1, 6.8, 'bed_wood'],
    [13, 6, 'rose', 'blooming', 1, 6.8, 'bed_wood'],
    [11, 7, 'rose', 'blooming', 1, 6.8, 'bed_wood'],
    [12, 7, 'rose', 'blooming', 1, 6.8, 'bed_wood'],
    [13, 7, 'rose', 'growing', 0.68, 6.8, 'bed_wood'],
    // Soft blue Hydrangea bed right behind roses
    [11, 5, 'hydrangea', 'blooming', 1, 5.7, 'bed_wood'],
    [12, 5, 'hydrangea', 'blooming', 1, 5.8, 'bed_wood'],
    [13, 5, 'hydrangea', 'blooming', 1, 5.9, 'bed_wood'],
    // Purple Lavender bed on left of path
    [7, 5, 'lavender', 'blooming', 1, 7.0, 'bed_wood'],
    [8, 5, 'lavender', 'blooming', 1, 7.0, 'bed_wood'],
    [7, 6, 'lavender', 'blooming', 1, 7.0, 'bed_wood'],
    [8, 6, 'lavender', 'blooming', 1, 7.0, 'bed_wood'],
    // Golden Sunflowers on east side
    [14, 5, 'sunflower', 'blooming', 1, 6.8, null],
    [15, 5, 'sunflower', 'blooming', 1, 6.8, null],
    [14, 6, 'sunflower', 'blooming', 1, 6.8, null],
    // Trellis climbing roses behind
    [10, 3, 'rose', 'blooming', 1, 6.8, 'trellis_arch'],
    [11, 3, 'tulip', 'blooming', 1, 6.8, null],
    [12, 3, 'cosmos', 'blooming', 1, 6.8, null],
    // Live seedlings & growing stages on open tilled beds so player sees true lifecycle!
    [7, 7, 'tulip', 'seedling', 0.18, 6.8, null],
    [8, 7, 'cosmos', 'seedling', 0.24, 6.8, null],
    [10, 6, 'hydrangea', 'growing', 0.58, 7.3, null],
    [10, 7, 'anemone', 'growing', 0.52, 6.8, null],
  ];
  for (const [c, r, sid, st, pr, ph, built] of starterPlants) {
    const p = plots[`p_${c}_${r}`];
    if (p) {
      Object.assign(p, {
        state: st, speciesId: sid, prog: pr, ph, built,
        moisture: 78, dayPlanted: 12, stars: st === 'blooming' ? 2 : 1,
        logs: [{ day: 12, text: '在中央花谷自然扎根生长。' }],
      });
    }
  }

  // Open freshly tilled soil plots ready to sow right away (no fence forcing!)
  const openTilled: [number, number][] = [
    [6, 6], [6, 7], [6, 8], [7, 8], [8, 8], [10, 8], [11, 8], [12, 8], [13, 8], [14, 7], [14, 8], [15, 6], [15, 7],
  ];
  for (const [c, r] of openTilled) {
    const p = plots[`p_${c}_${r}`];
    if (p && p.state === 'wilderness') { p.state = 'tilled'; p.moisture = 62; }
  }

  // A few already-cleared raw-earth patches transitioning naturally into the wilderness!
  const openCleared: [number, number][] = [[5, 7], [5, 8], [6, 9], [7, 9], [15, 8], [16, 7]];
  for (const [c, r] of openCleared) {
    const p = plots[`p_${c}_${r}`];
    if (p && p.state === 'wilderness') { p.state = 'cleared'; p.moisture = 50; }
  }

  // One cozy lantern by the path
  if (plots['p_6_4']) plots['p_6_4'].built = 'lantern';

  const journal: Record<string, { disc: boolean; day: number; count: number; best: number }> = {};
  for (const s of BASE_SPECIES) {
    const has = starterPlants.some(x => x[2] === s.id);
    journal[s.id] = { disc: has, day: has ? 12 : 0, count: 0, best: has ? 2 : 1 };
  }

  return {
    day: 14, season: 'spring' as 'spring' | 'summer' | 'autumn' | 'winter',
    weather: 'sunny' as 'sunny' | 'rain',
    tod: 'golden' as 'morning' | 'noon' | 'golden' | 'evening',
    scale: 1,
    res: { coins: 128460, petals: 120, wood: 48, stone: 42, fert: 20, acid: 6, alk: 6, level: 12, exp: 84 },
    unlocked: ['center', 'west', 'east', 'south'],
    plots,
    seeds: { rose: 18, hydrangea: 16, lavender: 22, tulip: 18, sunflower: 16, cosmos: 24, anemone: 10, lily: 10 },
    harvested: { rose: 4, hydrangea: 3, lavender: 4, sunflower: 2, tulip: 2 },
    bouquets: [] as { uid: string; name: string; ids: string[]; score: number; val: number }[],
    orders: [
      { id: 'o1', client: '林晚 · 咖啡馆主理人', title: '窗边晴日花束', req: ['hydrangea', 'rose'], minH: 70, coins: 320, petals: 18, exp: 75 },
      { id: 'o2', client: '苏哲 · 植物插画师', title: '紫色田园写生束', req: ['lavender', 'rose'], minH: 68, coins: 280, petals: 15, exp: 65 },
      { id: 'o3', client: '安娜夫人 · 庄园茶会', title: '盛夏向阳礼束', req: ['sunflower', 'tulip'], minH: 72, coins: 360, petals: 22, exp: 85 },
    ],
    quests: [
      { id: 'q1', title: '种植3种花卉', m: 'sow', t: 3, coins: 220, petals: 18, exp: 70, done: false },
      { id: 'q2', title: '清理并开垦荒地', m: 'till', t: 4, coins: 180, petals: 15, exp: 60, done: false },
      { id: 'q3', title: '自由建造花圃/围栏', m: 'build', t: 2, coins: 300, petals: 25, exp: 100, done: false },
      { id: 'q4', title: '培育杂交新品种', m: 'breed', t: 1, coins: 460, petals: 38, exp: 150, done: false },
      { id: 'q5', title: '扩建阳光玻璃温室', m: 'unlock', t: 1, coins: 800, petals: 60, exp: 240, done: false },
    ],
    hybrids: [] as Species[],
    journal,
    stats: { clear: 0, till: 0, sow: 0, water: 0, harvest: 0, breed: 0, order: 0, build: 0, unlock: 0 },
  };
}

let S = (() => {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && parsed.plots && parsed.plots['p_11_6']) return parsed;
    }
  } catch {}
  return createFreshState();
})();
const save = () => { try { localStorage.setItem(SAVE_KEY, JSON.stringify(S)); } catch {} };

const allSpecies = (): Species[] => [...BASE_SPECIES, ...S.hybrids];
const getSp = (id: string | null) => (id ? allSpecies().find(x => x.id === id) || null : null);
const isUnlocked = (zid: string) => S.unlocked.includes(zid);
const nextExp = () => 120 + (S.res.level - 1) * 40;
function addExp(n: number) {
  S.res.exp += n;
  while (S.res.exp >= nextExp()) {
    S.res.exp -= nextExp(); S.res.level++; S.res.coins += 200; S.res.petals += 15;
    toast(`庄园升级至 Lv.${S.res.level}！获赠 200 金币 + 15 花瓣`);
  }
}

function speciesSpriteKey(sp: Species | null, ph = 6.8): string {
  if (!sp) return 'pl_seedling';
  if (sp.isHybrid) return 'pl_hybrid';
  if (sp.id === 'hydrangea') return ph > 6.9 ? 'pl_hydrangea_pink' : 'pl_hydrangea';
  return 'pl_' + sp.id;
}

function makeHybrid(a: Species, b: Species): Species {
  const key = [a.id, b.id].sort().join('__');
  const named: Record<string, { name: string; latin: string; price: number; desc: string }> = {
    'hydrangea__rose': { name: '星雾绯红绣球', latin: "Hydrangea × 'Starlight Mist'", price: 178, desc: '绣球球形与月季绯粉渐层交融，暮金光影下宛如落霞星雾。' },
    'rose__sunflower': { name: '落日琥珀月季', latin: "Rosa × 'Amber Sunset'", price: 152, desc: '向日葵琥珀金光融入古典月季花瓣，温润沉静。' },
    'lavender__lily': { name: '月影银铃穗', latin: "Lavandula × 'Lunar Bell'", price: 192, desc: '银白铃状小花缀满花穗，柔和散发晚风香气。' },
  };
  const n = named[key];
  if (n) {
    return { id: `hyb_${key}`, name: n.name, latin: n.latin, cat: 'hybrid', sun: a.sun, seasonTxt: '多季常开', dur: 30, seedPrice: Math.round(n.price * 0.45), sellPrice: n.price, rarity: 4, desc: n.desc, isHybrid: true };
  }
  const price = Math.round((a.sellPrice + b.sellPrice) * 1.15);
  return {
    id: `hyb_${key}`, name: `${a.name.slice(0, 2)}雾影${b.name.slice(-2)}`,
    latin: `${a.latin.split(' ')[0]} × ${b.latin.split(' ')[0].toLowerCase()}`,
    cat: 'hybrid', sun: a.sun, seasonTxt: '多季杂交', dur: 28,
    seedPrice: Math.round(price * 0.45), sellPrice: price, rarity: 3,
    desc: `由「${a.name}」与「${b.name}」杂交培育而成的庄园限定双色新品。`, isHybrid: true,
  };
}

// ===== UI / View State =====
const V = {
  tool: null as null | 'sow' | 'water' | 'fertilize' | 'prune' | 'harvest' | 'clear_till' | 'build' | 'demolish',
  seedId: 'rose',
  seedFilter: 'all',
  buildId: 'bed_wood' as BuiltKind,
  buildRot: 0,
  selectedPlotId: null as string | null,
  sheetPlotId: null as string | null,
  sheetTab: 'growth' as 'growth' | 'care' | 'log',
  batchIds: new Set<string>(),
  questExpanded: false,
  timePopover: false,
  moreTray: false,
  photoMode: false,
  modal: null as null | 'map' | 'shop' | 'breed' | 'florist' | 'journal' | 'warehouse' | 'settings',
  breedA: null as string | null,
  breedB: null as string | null,
  bqDraft: [] as string[],
  bqWrap: 'kraft',
};

// ===== THREE.JS REAL-TIME 3D ENGINE =====
const canvas = document.getElementById('stage') as HTMLCanvasElement;
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance', preserveDrawingBuffer: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.08;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0xcfd8cb);
scene.fog = new THREE.FogExp2(0xd5dccb, 0.0085);

const camera = new THREE.PerspectiveCamera(42, window.innerWidth / window.innerHeight, 0.4, 220);

// True 3D Continuous Camera State:
// zoom 0.0 = Far Management (pitch 64deg, dist 46m -> 250+ tiles!)
// zoom 0.46 = Medium Planting (pitch 33deg, dist 20.5m -> exact hero composition of image.png with cottage, glasshouse & alpine castle!)
// zoom 1.0 = Close Macro Care (pitch 18deg, dist 5.2m -> intimate petal-level macro!)
const cam = {
  x: 0.6, z: -2.4, tx: 0.6, tz: -2.4,
  zoom: 0.38, tzoom: 0.38,
  yaw: 0.04, tyaw: 0.04,
  tier: 'medium' as 'far' | 'medium' | 'close',
};

function getCamTier(z = cam.zoom): 'far' | 'medium' | 'close' {
  return z < 0.20 ? 'far' : z > 0.76 ? 'close' : 'medium';
}

function updateCameraTransform() {
  const z = cam.zoom;
  const dist = THREE.MathUtils.lerp(46.0, 5.2, Math.pow(z, 0.76));
  const pitchDeg = THREE.MathUtils.lerp(64.0, 18.0, Math.pow(z, 0.68));
  const pitch = THREE.MathUtils.degToRad(pitchDeg);
  const groundY = terrainHeight(cam.x, cam.z);
  const targetY = groundY + THREE.MathUtils.lerp(0.2, 0.85, z);

  const horiz = Math.cos(pitch) * dist;
  const vert = Math.sin(pitch) * dist;
  camera.position.set(
    cam.x + Math.sin(cam.yaw) * horiz,
    targetY + vert,
    cam.z + Math.cos(cam.yaw) * horiz
  );
  camera.lookAt(cam.x, targetY + THREE.MathUtils.lerp(0.0, 0.9, z < 0.7 ? z : 0.7), cam.z);
}

// Unified Golden-Hour Lighting (Sun from upper-right-back matching image.png!)
const hemiLight = new THREE.HemisphereLight(0xd2e4f6, 0x6b6048, 1.32);
scene.add(hemiLight);

const sunLight = new THREE.DirectionalLight(0xffebd0, 2.45);
sunLight.position.set(28, 30, -14);
sunLight.castShadow = true;
sunLight.shadow.mapSize.set(1024, 1024);
sunLight.shadow.camera.near = 4;
sunLight.shadow.camera.far = 92;
const sc = 28;
sunLight.shadow.camera.left = -sc; sunLight.shadow.camera.right = sc;
sunLight.shadow.camera.top = sc; sunLight.shadow.camera.bottom = -sc;
sunLight.shadow.bias = -0.0006;
sunLight.shadow.normalBias = 0.03;
scene.add(sunLight);

const fillLight = new THREE.DirectionalLight(0xc2d4ea, 0.55);
fillLight.position.set(-22, 16, 20);
scene.add(fillLight);

// Texture Loader from embedded WebP Data URIs
const texLoader = new THREE.TextureLoader();
const TEX: Record<string, THREE.Texture> = {};
function loadTex(key: string, repeat = false, repX = 1, repY = 1): THREE.Texture {
  if (TEX[key]) return TEX[key];
  const src = ASSETS[key] || '';
  const t = texLoader.load(src);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  if (repeat) {
    t.wrapS = THREE.RepeatWrapping;
    t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(repX, repY);
  }
  TEX[key] = t;
  return t;
}

const tGrass = loadTex('tex_grass', true, 1, 1);
const tCleared = loadTex('tex_cleared', true, 1, 1);
const tTilled = loadTex('tex_tilled', true, 1, 1);
const tCobble = loadTex('tex_cobble', true, 1, 1);
const tStone = loadTex('tex_stone', true, 2, 2);
const tSlate = loadTex('tex_slate', true, 3, 2);
const tWood = loadTex('tex_wood', true, 2, 1);
const tWindow = loadTex('tex_window', false);
const tSky = loadTex('tex_sky', false);

// Soft radial AO contact shadow texture (procedural 64x64)
const aoCanvas = document.createElement('canvas');
aoCanvas.width = 64; aoCanvas.height = 64;
const aoCtx = aoCanvas.getContext('2d')!;
const aoG = aoCtx.createRadialGradient(32, 32, 4, 32, 32, 30);
aoG.addColorStop(0, 'rgba(20, 14, 8, 0.62)');
aoG.addColorStop(0.55, 'rgba(22, 16, 10, 0.34)');
aoG.addColorStop(1, 'rgba(22, 16, 10, 0)');
aoCtx.fillStyle = aoG; aoCtx.fillRect(0, 0, 64, 64);
const aoTex = new THREE.CanvasTexture(aoCanvas);

// ===== 1. Alpine Mountain Castle & Lake Panorama Sky Backdrop =====
// Draw zenith sky dome FIRST (renderOrder -2), then alpine valley panorama cylinder ON TOP (renderOrder -1) so distant castle & peaks shine behind the cottage!
const domeGeo = new THREE.SphereGeometry(96, 20, 14);
const domeMat = new THREE.MeshBasicMaterial({ color: 0xdce4e8, side: THREE.BackSide, fog: false, depthWrite: false });
const domeMesh = new THREE.Mesh(domeGeo, domeMat);
domeMesh.renderOrder = -2;
scene.add(domeMesh);

const skyGeo = new THREE.CylinderGeometry(82, 82, 52, 48, 1, true, Math.PI * 0.55, Math.PI * 0.90);
const skyMat = new THREE.MeshBasicMaterial({ map: tSky, side: THREE.BackSide, fog: false, depthWrite: false });
const skyMesh = new THREE.Mesh(skyGeo, skyMat);
skyMesh.position.set(0, 13.5, -4);
skyMesh.renderOrder = -1;
scene.add(skyMesh);

// ===== 2. Organic Multi-Texture Rolling 3D Terrain with GLSL Splatting =====
const SPLAT_RES = 64;
const splatData = new Uint8Array(SPLAT_RES * SPLAT_RES * 4);
const splatTex = new THREE.DataTexture(splatData, SPLAT_RES, SPLAT_RES, THREE.RGBAFormat);
splatTex.magFilter = THREE.LinearFilter;
splatTex.minFilter = THREE.LinearFilter;
splatTex.wrapS = THREE.ClampToEdgeWrapping;
splatTex.wrapT = THREE.ClampToEdgeWrapping;
splatTex.needsUpdate = true;

const SPLAT_MIN_X = ORIGIN_X - 2.0;
const SPLAT_MAX_X = ORIGIN_X + COLS * TILE + 2.0;
const SPLAT_MIN_Z = ORIGIN_Z - 6.0;
const SPLAT_MAX_Z = ORIGIN_Z + ROWS * TILE + 2.0;

function updateSplatMap() {
  splatData.fill(0);
  const sw = SPLAT_MAX_X - SPLAT_MIN_X;
  const sh = SPLAT_MAX_Z - SPLAT_MIN_Z;

  // Rasterize each plot cleanly into splat texels with soft organic transitions
  for (let py = 0; py < SPLAT_RES; py++) {
    for (let px = 0; px < SPLAT_RES; px++) {
      const wx = SPLAT_MIN_X + ((px + 0.5) / SPLAT_RES) * sw;
      const wz = SPLAT_MIN_Z + ((py + 0.5) / SPLAT_RES) * sh;
      const col = Math.floor((wx - ORIGIN_X) / TILE);
      const row = Math.floor((wz - ORIGIN_Z) / TILE);
      const idx = (py * SPLAT_RES + px) * 4;

      // Natural porch cobble apron right in front of cottage door
      if (wz < -8.2 && wz > -11.5 && wx > -9.2 && wx < 2.2) {
        splatData[idx + 2] = 225;
        continue;
      }

      const p = S.plots[`p_${col}_${row}`];
      if (!p) continue;

      if (p.built === 'path_cobble') {
        splatData[idx + 2] = 255;
      } else if (p.state === 'cleared') {
        splatData[idx + 0] = 255;
        splatData[idx + 3] = Math.round(Math.max(0, (p.moisture - 45) / 55) * 140);
      } else if (p.state !== 'wilderness') {
        // tilled / seedling / growing / blooming => rich dark-loam furrows!
        splatData[idx + 1] = 255;
        splatData[idx + 3] = Math.round(Math.max(0, (p.moisture - 40) / 60) * 255);
      }
    }
  }
  splatTex.needsUpdate = true;
}

const TERRAIN_SIZE = 120;
const terrainGeo = new THREE.PlaneGeometry(TERRAIN_SIZE, TERRAIN_SIZE, 72, 72);
terrainGeo.rotateX(-Math.PI / 2);
const posAttr = terrainGeo.attributes.position;
for (let i = 0; i < posAttr.count; i++) {
  const vx = posAttr.getX(i);
  const vz = posAttr.getZ(i);
  posAttr.setY(i, terrainHeight(vx, vz));
}
terrainGeo.computeVertexNormals();

const terrainMat = new THREE.MeshStandardMaterial({
  color: 0xffffff,
  roughness: 0.92,
  metalness: 0.0,
});

terrainMat.onBeforeCompile = (shader) => {
  shader.uniforms.uGrass = { value: tGrass };
  shader.uniforms.uCleared = { value: tCleared };
  shader.uniforms.uTilled = { value: tTilled };
  shader.uniforms.uCobble = { value: tCobble };
  shader.uniforms.uSplat = { value: splatTex };
  shader.uniforms.uSplatBounds = { value: new THREE.Vector4(SPLAT_MIN_X, SPLAT_MIN_Z, SPLAT_MAX_X - SPLAT_MIN_X, SPLAT_MAX_Z - SPLAT_MIN_Z) };

  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', `#include <common>\nvarying vec3 vWorldPos;`)
    .replace('#include <begin_vertex>', `#include <begin_vertex>\nvec4 wp4 = modelMatrix * vec4(transformed, 1.0); vWorldPos = wp4.xyz;`);

  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', `
      #include <common>
      varying vec3 vWorldPos;
      uniform sampler2D uGrass;
      uniform sampler2D uCleared;
      uniform sampler2D uTilled;
      uniform sampler2D uCobble;
      uniform sampler2D uSplat;
      uniform vec4 uSplatBounds;
      float hash21(vec2 p) {
        p = fract(p * vec2(123.34, 456.21));
        p += dot(p, p + 45.32);
        return fract(p.x * p.y);
      }
      float vnoise(vec2 p) {
        vec2 i = floor(p), f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x),
          mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), f.x),
          f.y
        );
      }
    `)
    .replace('#include <map_fragment>', `
      vec2 suv = (vWorldPos.xz - uSplatBounds.xy) / uSplatBounds.zw;
      // Organic crumbly dirt-to-grass border perturbation so edges never look like stiff squares!
      float nEdge = (vnoise(vWorldPos.xz * 2.4) - 0.5) * 0.015 + (vnoise(vWorldPos.xz * 6.5) - 0.5) * 0.006;
      vec2 pSuv = suv + vec2(nEdge, -nEdge * 0.85);
      float inBounds = step(0.0, pSuv.x) * step(pSuv.x, 1.0) * step(0.0, pSuv.y) * step(pSuv.y, 1.0);
      vec4 sp = texture2D(uSplat, clamp(pSuv, 0.0, 1.0)) * inBounds;

      vec2 uvGrass = vWorldPos.xz * 0.22;
      vec2 uvSoil = vWorldPos.xz * 0.44;
      vec2 uvCob = vWorldPos.xz * 0.48;

      // Subtle macro color variation across the countryside so grass never looks tiled or plastic!
      float macro = 0.90 + 0.20 * vnoise(vWorldPos.xz * 0.09);
      vec3 cGrass = texture2D(uGrass, uvGrass).rgb * macro;
      vec3 cClear = texture2D(uCleared, uvSoil).rgb * (0.94 + 0.12 * vnoise(vWorldPos.xz * 0.35));
      vec3 cTill  = texture2D(uTilled, uvSoil).rgb;
      vec3 cCob   = texture2D(uCobble, uvCob).rgb;

      float wClear = smoothstep(0.18, 0.68, sp.r);
      float wTill  = smoothstep(0.18, 0.65, sp.g);
      float wCob   = smoothstep(0.22, 0.68, sp.b);

      vec3 ground = cGrass;
      // Add subtle warm earthen edge ring around tilled/cleared earth
      float dirtHalo = clamp((sp.r + sp.g) * 1.45, 0.0, 1.0);
      ground = mix(ground, cClear * 0.92, smoothstep(0.08, 0.45, dirtHalo) * 0.55);
      ground = mix(ground, cClear, wClear);
      ground = mix(ground, cTill, wTill);
      // Darken moist watered soil authentically!
      float wet = sp.a * clamp(wTill + wClear * 0.5, 0.0, 1.0);
      ground *= mix(1.0, 0.54, wet);
      ground = mix(ground, cCob, wCob);

      diffuseColor.rgb *= ground;
    `)
    .replace('#include <roughnessmap_fragment>', `
      #include <roughnessmap_fragment>
      vec2 rSuv = (vWorldPos.xz - uSplatBounds.xy) / uSplatBounds.zw;
      float rIn = step(0.0, rSuv.x) * step(rSuv.x, 1.0) * step(0.0, rSuv.y) * step(rSuv.y, 1.0);
      float rWet = texture2D(uSplat, clamp(rSuv, 0.0, 1.0)).a * rIn;
      roughnessFactor = mix(0.93, 0.54, rWet);
    `);
};

const terrainMesh = new THREE.Mesh(terrainGeo, terrainMat);
terrainMesh.receiveShadow = true;
scene.add(terrainMesh);

// Shimmering Eastern Alpine Lake
const lakeGeo = new THREE.PlaneGeometry(46, 90);
lakeGeo.rotateX(-Math.PI / 2);
const lakeMat = new THREE.MeshStandardMaterial({
  color: 0x5c7c88, roughness: 0.18, metalness: 0.25, transparent: true, opacity: 0.88,
});
const lakeMesh = new THREE.Mesh(lakeGeo, lakeMat);
lakeMesh.position.set(42, -0.52, -4);
lakeMesh.receiveShadow = true;
scene.add(lakeMesh);

// ===== 3. Crisp 3D Hero Architecture (Stone Cottage, Victorian Glasshouse, Stone Well, Wheelbarrow, Trees) =====
const matStone = new THREE.MeshStandardMaterial({ map: tStone, roughness: 0.92 });
const matSlate = new THREE.MeshStandardMaterial({ map: tSlate, roughness: 0.85 });
const matWood = new THREE.MeshStandardMaterial({ map: tWood, roughness: 0.88 });
const matIron = new THREE.MeshStandardMaterial({ color: 0x2a332b, roughness: 0.45, metalness: 0.55 });
const matWin = new THREE.MeshStandardMaterial({ map: tWindow, emissiveMap: tWindow, emissive: new THREE.Color(0xffb85c), emissiveIntensity: 0.85, roughness: 0.35 });
const matGlass = new THREE.MeshPhysicalMaterial({ color: 0xdff0e8, transparent: true, opacity: 0.32, roughness: 0.12, metalness: 0.1, side: THREE.DoubleSide });

function createCrossedPlantGeo(w: number, h: number, cards = 3, withCanopy = true, splay = 0.14): THREE.BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  let base = 0;

  for (let i = 0; i < cards; i++) {
    const a = (i / cards) * Math.PI;
    const ca = Math.cos(a), sa = Math.sin(a);
    const hw = w * 0.5;
    const lean = splay * w;
    positions.push(
      -ca * hw, 0, -sa * hw,
       ca * hw, 0,  sa * hw,
       ca * hw - sa * lean, h, sa * hw + ca * lean,
      -ca * hw - sa * lean, h, -sa * lean + ca * lean,
    );
    // Fix typo & keep smooth upward botanical normals
    positions[positions.length - 1] = -sa * hw + ca * lean;
    for (let k = 0; k < 4; k++) normals.push(0, 1, 0);
    uvs.push(0, 0, 1, 0, 1, 1, 0, 1);
    indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
    base += 4;
  }

  // Add a softly angled top-facing crown card so plants look lush & full from 64deg Far View (ZERO thin '+' cross slits!)
  if (withCanopy) {
    const cw = w * 0.48, cy = h * 0.54;
    const tilt = h * 0.24;
    positions.push(
      -cw, cy - tilt,  cw,
       cw, cy - tilt,  cw,
       cw, cy + tilt, -cw,
      -cw, cy + tilt, -cw,
    );
    for (let k = 0; k < 4; k++) normals.push(0, 1, 0);
    uvs.push(0.06, 0.18, 0.94, 0.18, 0.94, 0.98, 0.06, 0.98);
    indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
    base += 4;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  return geo;
}

const PLANT_MATS: Record<string, THREE.MeshStandardMaterial> = {};
function getPlantMat(key: string): THREE.MeshStandardMaterial {
  if (PLANT_MATS[key]) return PLANT_MATS[key];
  const tex = loadTex(key, false);
  const m = new THREE.MeshStandardMaterial({
    map: tex, alphaTest: 0.50, side: THREE.DoubleSide,
    roughness: 0.84, metalness: 0.0,
  });
  // CRITICAL AAA FOLIAGE FIX: Never invert normal on gl_FrontFacing==false!
  // Real petals & leaves transmit warm golden sunlight smoothly on BOTH sides (eliminating black backfaces completely!).
  m.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <normal_fragment_begin>',
      `
      #include <normal_fragment_begin>
      normal = normalize(vNormal);
      nonPerturbedNormal = normal;
      `
    );
  };
  PLANT_MATS[key] = m;
  return m;
}

function buildStoneCottage() {
  const g = new THREE.Group();
  const cx = -5.4, cz = -13.8;
  const cy = terrainHeight(cx, cz);
  g.position.set(cx, cy - 0.15, cz);

  // Main rustic stone walls
  const body = new THREE.Mesh(new THREE.BoxGeometry(8.6, 4.6, 6.2), matStone);
  body.position.set(0, 2.3, 0); body.castShadow = true; body.receiveShadow = true;
  g.add(body);

  // Gabled pitched slate roof
  const roofShape = new THREE.Shape();
  roofShape.moveTo(-4.8, 0); roofShape.lineTo(0, 3.6); roofShape.lineTo(4.8, 0); roofShape.closePath();
  const roofExtrude = new THREE.ExtrudeGeometry(roofShape, { depth: 7.0, bevelEnabled: false });
  roofExtrude.translate(0, 4.45, -3.5);
  const roof = new THREE.Mesh(roofExtrude, matSlate);
  roof.castShadow = true; roof.receiveShadow = true;
  g.add(roof);

  // Front cross-gable porch dormer (matching image.png!)
  const gable = new THREE.Mesh(new THREE.BoxGeometry(3.4, 3.8, 2.0), matStone);
  gable.position.set(0.8, 2.1, 3.1); gable.castShadow = true; gable.receiveShadow = true;
  g.add(gable);
  const gRoof = new THREE.Mesh(new THREE.ConeGeometry(2.8, 2.4, 4), matSlate);
  gRoof.rotation.y = Math.PI / 4; gRoof.position.set(0.8, 5.1, 3.1); gRoof.castShadow = true;
  g.add(gRoof);

  // Stone chimney
  const chim = new THREE.Mesh(new THREE.BoxGeometry(1.1, 3.4, 1.1), matStone);
  chim.position.set(-2.5, 6.4, -0.8); chim.castShadow = true;
  g.add(chim);

  // Warm wooden balcony + arched front door + glowing mullion windows
  const door = new THREE.Mesh(new THREE.BoxGeometry(1.3, 2.3, 0.2), matWood);
  door.position.set(0.8, 1.25, 4.12); g.add(door);
  const balc = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.22, 1.1), matWood);
  balc.position.set(0.8, 3.2, 4.2); g.add(balc);

  const winPositions: [number, number, number][] = [[-2.4, 2.0, 3.14], [-2.4, 3.7, 3.14], [0.8, 3.9, 4.14], [3.1, 2.0, 3.14]];
  for (const [wx, wy, wz] of winPositions) {
    const win = new THREE.Mesh(new THREE.PlaneGeometry(1.15, 1.35), matWin);
    win.position.set(wx, wy, wz); g.add(win);
  }
  const porchLight = new THREE.PointLight(0xffbe68, 2.2, 13, 1.6);
  porchLight.position.set(0.8, 2.8, 4.8); g.add(porchLight);

  // Climbing pink roses hugging cottage stone walls & porch eaves!
  const roseGeo = createCrossedPlantGeo(2.3, 2.1, 2, true, 0.12);
  const roseMat = getPlantMat('pl_rose');
  for (const [rx, ry, rz, sc] of [[-3.6, 0.1, 3.4, 1.25], [-1.2, 0.1, 3.5, 1.1], [2.6, 0.1, 3.5, 1.15], [-0.4, 2.8, 4.2, 0.85], [2.0, 2.7, 4.2, 0.8]]) {
    const rm = new THREE.Mesh(roseGeo, roseMat);
    rm.position.set(rx, ry, rz); rm.scale.setScalar(sc); rm.castShadow = true;
    g.add(rm);
  }

  scene.add(g);
}

function buildVictorianGlasshouse() {
  const g = new THREE.Group();
  const gx = 6.4, gz = -12.6;
  const gy = terrainHeight(gx, gz);
  g.position.set(gx, gy - 0.12, gz);

  const W = 8.4, D = 6.2, H = 3.2;
  const f1 = new THREE.Mesh(new THREE.BoxGeometry(W, 0.75, 0.3), matStone); f1.position.set(0, 0.37, -D / 2); g.add(f1);
  const f2 = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.75, D), matStone); f2.position.set(-W / 2, 0.37, 0); g.add(f2);
  const f3 = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.75, D), matStone); f3.position.set(W / 2, 0.37, 0); g.add(f3);

  for (let i = 0; i <= 5; i++) {
    const px = -W / 2 + (i / 5) * W;
    const pBack = new THREE.Mesh(new THREE.BoxGeometry(0.11, H, 0.11), matIron); pBack.position.set(px, H / 2, -D / 2); g.add(pBack);
    const pFront = new THREE.Mesh(new THREE.BoxGeometry(0.11, H, 0.11), matIron); pFront.position.set(px, H / 2, D / 2); g.add(pFront);
    const rL = new THREE.Mesh(new THREE.BoxGeometry(0.1, 3.6, 0.1), matIron);
    rL.position.set(px, H + 0.8, -D * 0.25); rL.rotation.x = Math.PI * 0.34; g.add(rL);
    const rR = new THREE.Mesh(new THREE.BoxGeometry(0.1, 3.6, 0.1), matIron);
    rR.position.set(px, H + 0.8, D * 0.25); rR.rotation.x = -Math.PI * 0.34; g.add(rR);
  }
  const ridge = new THREE.Mesh(new THREE.BoxGeometry(W + 0.2, 0.14, 0.14), matIron);
  ridge.position.set(0, H + 1.62, 0); g.add(ridge);

  const glassWallBack = new THREE.Mesh(new THREE.PlaneGeometry(W, H - 0.6), matGlass);
  glassWallBack.position.set(0, H / 2 + 0.3, -D / 2); g.add(glassWallBack);
  const glassSideL = new THREE.Mesh(new THREE.PlaneGeometry(D, H - 0.6), matGlass);
  glassSideL.rotation.y = Math.PI / 2; glassSideL.position.set(-W / 2, H / 2 + 0.3, 0); g.add(glassSideL);
  const glassSideR = new THREE.Mesh(new THREE.PlaneGeometry(D, H - 0.6), matGlass);
  glassSideR.rotation.y = Math.PI / 2; glassSideR.position.set(W / 2, H / 2 + 0.3, 0); g.add(glassSideR);

  const roofGlassL = new THREE.Mesh(new THREE.PlaneGeometry(W, 3.6), matGlass);
  roofGlassL.position.set(0, H + 0.8, -D * 0.25); roofGlassL.rotation.x = -Math.PI * 0.16; g.add(roofGlassL);
  const roofGlassR = new THREE.Mesh(new THREE.PlaneGeometry(W, 3.6), matGlass);
  roofGlassR.position.set(0, H + 0.8, D * 0.25); roofGlassR.rotation.x = Math.PI * 0.16; g.add(roofGlassR);

  const ghLight = new THREE.PointLight(0xffdd9c, 1.8, 12, 1.5);
  ghLight.position.set(0, 2.8, 0); g.add(ghLight);
  scene.add(g);
}

function buildEstateProps() {
  // 1. Rustic Stone Wishing Well (matching image.png right side!)
  const well = new THREE.Group();
  const wx = 14.5, wz = -6.2;
  well.position.set(wx, terrainHeight(wx, wz) - 0.05, wz);
  const base = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 1.25, 1.0, 14), matStone);
  base.position.y = 0.5; base.castShadow = true; base.receiveShadow = true; well.add(base);
  const water = new THREE.Mesh(new THREE.CircleGeometry(0.92, 12), new THREE.MeshStandardMaterial({ color: 0x334d56, roughness: 0.15 }));
  water.rotation.x = -Math.PI / 2; water.position.y = 0.88; well.add(water);
  for (const sx of [-0.95, 0.95]) {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.16, 2.0, 0.16), matWood);
    post.position.set(sx, 1.7, 0); post.castShadow = true; well.add(post);
  }
  const wRoof = new THREE.Mesh(new THREE.ConeGeometry(1.85, 1.25, 4), matSlate);
  wRoof.rotation.y = Math.PI / 4; wRoof.position.y = 3.1; wRoof.castShadow = true; well.add(wRoof);
  scene.add(well);

  // 2. Vintage Wooden Wheelbarrow & Metal Watering Can by the central garden path
  const wb = new THREE.Group();
  const bx = -2.6, bz = 5.4;
  wb.position.set(bx, terrainHeight(bx, bz), bz);
  wb.rotation.y = 0.55;
  const tray = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.42, 0.68), matWood);
  tray.position.set(0, 0.48, 0); tray.castShadow = true; wb.add(tray);
  const wheel = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.05, 8, 16), matIron);
  wheel.position.set(0.62, 0.25, 0); wheel.castShadow = true; wb.add(wheel);
  for (const hz of [-0.26, 0.26]) {
    const hnd = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.06, 0.06), matWood);
    hnd.position.set(-0.15, 0.44, hz); wb.add(hnd);
  }
  const can = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.22, 0.36, 12), new THREE.MeshStandardMaterial({ color: 0x7e8784, roughness: 0.38, metalness: 0.68 }));
  can.position.set(0.95, 0.18, 0.35); can.castShadow = true; wb.add(can);
  scene.add(wb);

  // 2b. Cozy rustic garden bench & courtyard blooms between cottage & glasshouse (matching image.png!)
  const bench = new THREE.Group();
  bench.position.set(0.55, terrainHeight(0.55, -12.2), -12.2);
  bench.rotation.y = -0.14;
  const seat = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.1, 0.52), matWood); seat.position.y = 0.48; seat.castShadow = true; bench.add(seat);
  const back = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.48, 0.08), matWood); back.position.set(0, 0.78, -0.24); back.rotation.x = -0.14; back.castShadow = true; bench.add(back);
  for (const lx of [-0.72, 0.72]) {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.48, 0.46), matWood); leg.position.set(lx, 0.24, 0); bench.add(leg);
  }
  scene.add(bench);
  const bushGeo = createCrossedPlantGeo(1.9, 1.5, 3, true, 0.14);
  for (const [fx, fz, fk, sc] of [[0.4, -14.2, 'pl_hydrangea_pink', 1.15], [1.8, -13.6, 'pl_rose', 1.0], [-0.8, -13.0, 'pl_cosmos', 0.95], [11.6, -11.8, 'pl_hydrangea', 1.1]]) {
    const bm = new THREE.Mesh(bushGeo, getPlantMat(fk));
    bm.position.set(fx, terrainHeight(fx, fz) - 0.04, fz); bm.scale.setScalar(sc); bm.castShadow = true;
    scene.add(bm);
  }

  // 3. Framing Cherry Blossom Tree + Perimeter Pine & Oak Trees
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x4c3c2f, roughness: 0.95 });
  const cherryMat = new THREE.MeshStandardMaterial({ color: 0xe3bcc4, roughness: 0.88 });
  const pineMat = new THREE.MeshStandardMaterial({ color: 0x3b4d37, roughness: 0.92 });
  const oakMat = new THREE.MeshStandardMaterial({ color: 0x56643f, roughness: 0.90 });

  const chTree = new THREE.Group();
  chTree.position.set(-12.2, terrainHeight(-12.2, -13.2), -13.2);
  const chTrunk = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.55, 5.4, 8), trunkMat);
  chTrunk.position.y = 2.7; chTrunk.rotation.z = -0.22; chTrunk.castShadow = true; chTree.add(chTrunk);
  for (const [ox, oy, oz, r] of [[1.6, 5.4, 1.4, 2.4], [3.8, 5.9, 2.2, 2.2], [-0.8, 5.1, 0.4, 2.0], [1.8, 6.4, -0.4, 1.9]]) {
    const puff = new THREE.Mesh(new THREE.DodecahedronGeometry(r, 1), cherryMat);
    puff.position.set(ox, oy, oz); puff.scale.set(1.18, 0.72, 1.1); puff.castShadow = true; chTree.add(puff);
  }
  scene.add(chTree);

  const treeCoords: [number, number, boolean][] = [
    [-25, -16, true], [-28, -9, true], [-26, -1, false], [-27, 8, true], [-25, 18, false], [-22, 27, true],
    [-16, -19, true], [-8, -21, true], [14, -17, false], [19, -14, true], [23, -10, false], [24, 16, false],
    [18, 27, true], [-10, 29, false], [6, 29, true],
  ];
  for (const [tx, tz, isPine] of treeCoords) {
    const t = new THREE.Group();
    const s = 0.85 + hash2(tx, tz, 3) * 0.5;
    t.position.set(tx, terrainHeight(tx, tz) - 0.1, tz);
    t.scale.setScalar(s);
    const tr = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.38, 3.0, 7), trunkMat);
    tr.position.y = 1.5; tr.castShadow = true; t.add(tr);
    if (isPine) {
      for (let i = 0; i < 3; i++) {
        const cn = new THREE.Mesh(new THREE.ConeGeometry(2.1 - i * 0.45, 2.9, 8), pineMat);
        cn.position.y = 3.2 + i * 1.55; cn.castShadow = true; t.add(cn);
      }
    } else {
      const cr = new THREE.Mesh(new THREE.DodecahedronGeometry(2.2, 1), oakMat);
      cr.position.y = 4.0; cr.scale.set(1.15, 0.82, 1.1); cr.castShadow = true; t.add(cr);
    }
    scene.add(t);
  }
}

buildStoneCottage();
buildVictorianGlasshouse();
buildEstateProps();

// ===== 4. Dynamic 3D Plot Meshes + InstancedMesh Wilderness Batching (10x Faster Mobile Performance!) =====
const plotGroup = new THREE.Group();
scene.add(plotGroup);
const plotNodes = new Map<string, THREE.Group>();
const swayRefs: { obj: THREE.Object3D; phase: number; amp: number }[] = [];

const geoPlantSingle = createCrossedPlantGeo(1.75, 1.58, 3, true, 0.14);
const geoPlantSeedling = createCrossedPlantGeo(1.15, 0.72, 2, false, 0.10);
const geoPlantGrowing = createCrossedPlantGeo(1.48, 1.20, 3, true, 0.12);
const geoWeed = createCrossedPlantGeo(1.38, 0.72, 2, true, 0.34); // splayed low rosette tuft!
const geoAoDisc = new THREE.PlaneGeometry(1.62, 1.62);
geoAoDisc.rotateX(-Math.PI / 2);
const matAoDisc = new THREE.MeshBasicMaterial({ map: aoTex, transparent: true, depthWrite: false, opacity: 0.68 });
const geoPebble = new THREE.DodecahedronGeometry(0.16, 0);
const matPebble = new THREE.MeshStandardMaterial({ color: 0x817e73, roughness: 0.94 });

// 2 Single-Draw-Call InstancedMeshes for ALL wilderness weeds & stones across the entire 456-plot estate!
const MAX_WILD = COLS * ROWS;
const weedInst = new THREE.InstancedMesh(geoWeed, getPlantMat('pl_weeds'), MAX_WILD);
weedInst.frustumCulled = false;
scene.add(weedInst);
const rockInst = new THREE.InstancedMesh(geoPebble, matPebble, MAX_WILD);
rockInst.castShadow = true; rockInst.receiveShadow = true; rockInst.frustumCulled = false;
scene.add(rockInst);

const _dummy = new THREE.Object3D();
function refreshWildernessInstances() {
  let wi = 0, ri = 0;
  for (const p of Object.values(S.plots)) {
    if (!isUnlocked(p.zoneId) || p.built === 'path_cobble') continue;
    const h1 = hash2(p.col, p.row, 1), h2 = hash2(p.col, p.row, 2), h3 = hash2(p.col, p.row, 3);
    if (p.state === 'wilderness') {
      if (h1 > 0.38 && wi < MAX_WILD) {
        const sc = 0.55 + h2 * 0.48;
        _dummy.position.set(p.x + (h2 - 0.5) * 0.55, p.y - 0.03, p.z + (h3 - 0.5) * 0.55);
        _dummy.rotation.set(0, h1 * Math.PI * 2, 0);
        _dummy.scale.set(sc, sc * (0.75 + h3 * 0.35), sc);
        _dummy.updateMatrix();
        weedInst.setMatrixAt(wi++, _dummy.matrix);
      }
      if (h2 > 0.58 && ri < MAX_WILD) {
        const rs = 0.65 + h3 * 0.85;
        _dummy.position.set(p.x + (h1 - 0.5) * 0.9, p.y + 0.04, p.z + (h3 - 0.5) * 0.9);
        _dummy.rotation.set(h1, h2 * 3, h3);
        _dummy.scale.set(rs * 1.25, rs * 0.62, rs);
        _dummy.updateMatrix();
        rockInst.setMatrixAt(ri++, _dummy.matrix);
      }
    } else if (p.state === 'cleared' && h3 > 0.62 && ri < MAX_WILD) {
      _dummy.position.set(p.x + (h1 - 0.5) * 0.7, p.y + 0.02, p.z + (h2 - 0.5) * 0.7);
      _dummy.rotation.set(h1, h2 * 3, h3);
      _dummy.scale.set(0.42, 0.25, 0.38);
      _dummy.updateMatrix();
      rockInst.setMatrixAt(ri++, _dummy.matrix);
    }
  }
  weedInst.count = wi; weedInst.instanceMatrix.needsUpdate = true;
  rockInst.count = ri; rockInst.instanceMatrix.needsUpdate = true;
}

function buildPlotStructureMesh(p: PlotCell): THREE.Group {
  const kind = p.built!;
  const g = new THREE.Group();
  const half = TILE * 0.49;
  if (kind === 'fence_wood') {
    g.rotation.y = (p.builtRot * Math.PI) / 2;
    for (const px of [-0.65, 0, 0.65]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.68, 0.11), matWood);
      post.position.set(px, 0.34, 0); post.castShadow = true; g.add(post);
    }
    for (const ry of [0.22, 0.48]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(TILE * 0.98, 0.07, 0.05), matWood);
      rail.position.set(0, ry, 0); rail.castShadow = true; g.add(rail);
    }
  } else if (kind === 'bed_wood' || kind === 'bed_stone') {
    // Smart auto-connecting borders: omit internal walls between adjacent plots with the same bed kind so multi-tile beds merge seamlessly (matching image.png!)
    const m = kind === 'bed_stone' ? matStone : matWood;
    const h = kind === 'bed_stone' ? 0.22 : 0.19;
    const t = kind === 'bed_stone' ? 0.13 : 0.08;
    const hasN = S.plots[`p_${p.col}_${p.row - 1}`]?.built === kind;
    const hasS = S.plots[`p_${p.col}_${p.row + 1}`]?.built === kind;
    const hasW = S.plots[`p_${p.col - 1}_${p.row}`]?.built === kind;
    const hasE = S.plots[`p_${p.col + 1}_${p.row}`]?.built === kind;
    if (!hasN) { const w = new THREE.Mesh(new THREE.BoxGeometry(TILE, h, t), m); w.position.set(0, h / 2, -half); w.castShadow = true; w.receiveShadow = true; g.add(w); }
    if (!hasS) { const w = new THREE.Mesh(new THREE.BoxGeometry(TILE, h, t), m); w.position.set(0, h / 2, half); w.castShadow = true; w.receiveShadow = true; g.add(w); }
    if (!hasW) { const w = new THREE.Mesh(new THREE.BoxGeometry(t, h, TILE), m); w.position.set(-half, h / 2, 0); w.castShadow = true; w.receiveShadow = true; g.add(w); }
    if (!hasE) { const w = new THREE.Mesh(new THREE.BoxGeometry(t, h, TILE), m); w.position.set(half, h / 2, 0); w.castShadow = true; w.receiveShadow = true; g.add(w); }
  } else if (kind === 'trellis_arch') {
    g.rotation.y = (p.builtRot * Math.PI) / 2;
    for (const sx of [-0.72, 0.72]) {
      const p1 = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.05, 1.95, 6), matWood);
      p1.position.set(sx, 0.92, -0.42); p1.rotation.x = 0.24; p1.castShadow = true; g.add(p1);
      const p2 = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.05, 1.95, 6), matWood);
      p2.position.set(sx, 0.92, 0.42); p2.rotation.x = -0.24; p2.castShadow = true; g.add(p2);
    }
    const topBar = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 1.65, 6), matWood);
    topBar.rotation.z = Math.PI / 2; topBar.position.set(0, 1.82, 0); topBar.castShadow = true; g.add(topBar);
    for (const hy of [0.65, 1.25]) {
      const bar1 = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.04, 0.04), matWood);
      bar1.position.set(0, hy, -0.3 + hy * 0.14); g.add(bar1);
      const bar2 = bar1.clone(); bar2.position.z = -bar1.position.z; g.add(bar2);
    }
  } else if (kind === 'lantern') {
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.07, 1.65, 6), matIron);
    pole.position.y = 0.82; pole.castShadow = true; g.add(pole);
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.34, 0.28), new THREE.MeshStandardMaterial({ color: 0xffdf99, emissive: 0xffb347, emissiveIntensity: 1.6 }));
    head.position.y = 1.72; g.add(head);
    const cap = new THREE.Mesh(new THREE.ConeGeometry(0.26, 0.2, 4), matIron);
    cap.rotation.y = Math.PI / 4; cap.position.y = 1.98; g.add(cap);
    const pt = new THREE.PointLight(0xffbc62, 1.4, 7.5, 1.8);
    pt.position.y = 1.7; g.add(pt);
  }
  return g;
}

function rebuildPlotVisual(p: PlotCell, refreshWild = true) {
  const prev = plotNodes.get(p.id);
  if (prev) { plotGroup.remove(prev); plotNodes.delete(p.id); }

  if (refreshWild) refreshWildernessInstances();

  // Only create individual scene node if this plot has a planted flower OR a built 3D structure!
  const hasStruct = Boolean(p.built && p.built !== 'path_cobble');
  const hasPlant = Boolean(p.speciesId && (p.state === 'seedling' || p.state === 'growing' || p.state === 'blooming'));
  if (!hasStruct && !hasPlant) return;

  const g = new THREE.Group();
  g.position.set(p.x, p.y, p.z);

  const h1 = hash2(p.col, p.row, 1);
  const h2 = hash2(p.col, p.row, 2);
  const h3 = hash2(p.col, p.row, 3);

  if (hasStruct) g.add(buildPlotStructureMesh(p));

  if (p.state === 'seedling' && p.speciesId) {
    const ao = new THREE.Mesh(geoAoDisc, matAoDisc);
    ao.scale.setScalar(0.55); ao.position.y = 0.02; g.add(ao);
    const sp = new THREE.Mesh(geoPlantSeedling, getPlantMat('pl_seedling'));
    const growSc = 0.65 + Math.min(1, p.prog / 0.35) * 0.42;
    sp.scale.setScalar(growSc * (0.88 + h1 * 0.24));
    sp.rotation.y = h2 * Math.PI * 2;
    sp.position.set((h1 - 0.5) * 0.16, -0.02, (h3 - 0.5) * 0.16);
    sp.castShadow = true;
    g.add(sp);
    swayRefs.push({ obj: sp, phase: h1 * 6.28, amp: 0.032 });
  } else if (p.state === 'growing' && p.speciesId) {
    const ao = new THREE.Mesh(geoAoDisc, matAoDisc);
    ao.scale.setScalar(0.88); ao.position.y = 0.02; g.add(ao);
    const gr = new THREE.Mesh(geoPlantGrowing, getPlantMat('pl_growing'));
    const t = Math.max(0, Math.min(1, (p.prog - 0.35) / 0.65));
    const sc = (0.72 + t * 0.36) * (0.88 + h1 * 0.24);
    gr.scale.set(sc, sc * (0.9 + h2 * 0.2), sc);
    gr.rotation.y = h3 * Math.PI * 2;
    gr.castShadow = true;
    g.add(gr);
    swayRefs.push({ obj: gr, phase: h2 * 6.28, amp: 0.028 });
  } else if (p.state === 'blooming' && p.speciesId) {
    const spObj = getSp(p.speciesId);
    const mat = getPlantMat(speciesSpriteKey(spObj, p.ph));
    const ao = new THREE.Mesh(geoAoDisc, matAoDisc);
    ao.scale.setScalar(1.22); ao.position.y = 0.02; g.add(ao);

    const offsets: [number, number, number][] = [
      [(h1 - 0.5) * 0.28, (h2 - 0.5) * 0.28, 0.96 + h3 * 0.22],
      [(0.5 - h2) * 0.38, (0.5 - h1) * 0.38, 0.78 + h1 * 0.20],
    ];
    offsets.forEach(([ox, oz, baseSc], i) => {
      const m = new THREE.Mesh(geoPlantSingle, mat);
      const tallBonus = p.speciesId === 'sunflower' ? 1.24 : p.speciesId === 'lavender' ? 0.96 : 1.0;
      m.scale.set(baseSc, baseSc * tallBonus, baseSc);
      m.rotation.y = (h3 + i * 0.37) * Math.PI * 2;
      m.position.set(ox, -0.04, oz);
      m.castShadow = true;
      g.add(m);
      swayRefs.push({ obj: m, phase: (h1 + i) * 6.28, amp: 0.026 });
    });
  }

  plotNodes.set(p.id, g);
  plotGroup.add(g);
}

function rebuildAllPlots() {
  swayRefs.length = 0;
  updateSplatMap();
  refreshWildernessInstances();
  for (const p of Object.values(S.plots)) rebuildPlotVisual(p, false);
}
rebuildAllPlots();

// ===== 5. Contextual Subtle Grid Overlay (HIDDEN in normal browse! Only visible in Sow / Tool / Build / Select!) =====
const overlayGroup = new THREE.Group();
scene.add(overlayGroup);
const selRingGeo = new THREE.RingGeometry(0.76, 0.88, 4);
selRingGeo.rotateX(-Math.PI / 2);
selRingGeo.rotateY(Math.PI / 4);
const selRingMat = new THREE.MeshBasicMaterial({ color: 0xf4dca0, transparent: true, opacity: 0.92, side: THREE.DoubleSide, depthWrite: false });
const selRing = new THREE.Mesh(selRingGeo, selRingMat);
selRing.visible = false;
scene.add(selRing);

const hintTileGeo = new THREE.PlaneGeometry(TILE * 0.92, TILE * 0.92);
hintTileGeo.rotateX(-Math.PI / 2);
const matHintGreen = new THREE.MeshBasicMaterial({ color: 0xcbe8a6, transparent: true, opacity: 0.22, depthWrite: false });
const matHintGold = new THREE.MeshBasicMaterial({ color: 0xf6db92, transparent: true, opacity: 0.34, depthWrite: false });
const matHintRed = new THREE.MeshBasicMaterial({ color: 0xe68a84, transparent: true, opacity: 0.32, depthWrite: false });

function refreshGridOverlay() {
  while (overlayGroup.children.length) overlayGroup.remove(overlayGroup.children[0]);

  if (V.selectedPlotId && S.plots[V.selectedPlotId]) {
    const p = S.plots[V.selectedPlotId];
    selRing.position.set(p.x, p.y + 0.05, p.z);
    selRing.visible = true;
  } else {
    selRing.visible = false;
  }

  // Strictly NO grids in normal Browse mode! Only show contextual hints when actively planting/tending/building or batch-selecting!
  if (!V.tool && V.batchIds.size === 0) return;

  for (const p of Object.values(S.plots)) {
    if (!isUnlocked(p.zoneId)) continue;
    let mat: THREE.Material | null = null;
    if (V.batchIds.has(p.id)) {
      mat = matHintGold;
    } else if (V.tool === 'sow') {
      if (p.state === 'tilled' && !p.speciesId) mat = matHintGreen;
    } else if (V.tool === 'clear_till') {
      if (p.state === 'wilderness' || p.state === 'cleared') mat = matHintGreen;
    } else if (V.tool === 'water') {
      if (p.state !== 'wilderness' && p.built !== 'path_cobble' && p.moisture < 95) mat = matHintGreen;
    } else if (V.tool === 'fertilize') {
      if (p.speciesId && !p.fert) mat = matHintGreen;
    } else if (V.tool === 'prune') {
      if (p.speciesId && !p.pruned) mat = matHintGreen;
    } else if (V.tool === 'harvest') {
      if (p.state === 'blooming') mat = matHintGold;
    } else if (V.tool === 'demolish') {
      if (p.built) mat = matHintRed;
    }
    if (mat) {
      const m = new THREE.Mesh(hintTileGeo, mat);
      m.position.set(p.x, p.y + 0.035, p.z);
      overlayGroup.add(m);
    }
  }
}

// ===== 6. 3D Tactile Feedback Particles (Dirt Clods, Water Droplets, Falling Petals, Stone Shards, Sun Motes) =====
interface Particle3D {
  mesh: THREE.Mesh;
  vx: number; vy: number; vz: number;
  grav: number; life: number; max: number;
}
const particles3D: Particle3D[] = [];
const partGeo = new THREE.DodecahedronGeometry(0.08, 0);

function spawn3DBurst(x: number, y: number, z: number, color: number, count = 12, mode: 'soil' | 'water' | 'petal' | 'spark' = 'soil') {
  const mat = new THREE.MeshStandardMaterial({ color, roughness: mode === 'water' ? 0.15 : 0.85, emissive: mode === 'spark' ? color : 0x000000, emissiveIntensity: 0.4 });
  for (let i = 0; i < count; i++) {
    const m = new THREE.Mesh(partGeo, mat);
    const ang = Math.random() * Math.PI * 2;
    const spd = mode === 'water' ? 0.6 + Math.random() * 1.1 : 1.0 + Math.random() * 1.8;
    const startY = mode === 'water' ? y + 1.45 + Math.random() * 0.4 : y + 0.25 + Math.random() * 0.3;
    m.position.set(x + (Math.random() - 0.5) * 0.5, startY, z + (Math.random() - 0.5) * 0.5);
    m.scale.setScalar(mode === 'petal' ? 0.9 : 0.6 + Math.random() * 0.7);
    scene.add(m);
    particles3D.push({
      mesh: m,
      vx: Math.cos(ang) * spd * (mode === 'water' ? 0.45 : 1),
      vy: mode === 'water' ? -1.4 - Math.random() * 0.8 : mode === 'petal' ? 0.9 + Math.random() * 0.7 : 2.1 + Math.random() * 1.8,
      vz: Math.sin(ang) * spd * (mode === 'water' ? 0.45 : 1),
      grav: mode === 'petal' ? 1.4 : mode === 'spark' ? -0.8 : 7.8,
      life: 0,
      max: mode === 'petal' ? 1.15 : 0.65 + Math.random() * 0.25,
    });
  }
}

// Gentle drifting blossom petals & warm golden sun motes
const ambientPetals: { mesh: THREE.Mesh; vx: number; vy: number; vz: number; phase: number }[] = [];
const petGeo = new THREE.PlaneGeometry(0.14, 0.09);
const petMat = new THREE.MeshBasicMaterial({ color: 0xf4cdd6, side: THREE.DoubleSide, transparent: true, opacity: 0.75 });
for (let i = 0; i < 34; i++) {
  const m = new THREE.Mesh(petGeo, petMat);
  m.position.set((Math.random() - 0.5) * 34, 1.5 + Math.random() * 8, (Math.random() - 0.5) * 28);
  scene.add(m);
  ambientPetals.push({ mesh: m, vx: 0.45 + Math.random() * 0.35, vy: -0.35 - Math.random() * 0.25, vz: 0.2 + Math.random() * 0.25, phase: Math.random() * 6.28 });
}

// ===== 7. Gameplay Actions (All 6 Land States + Real Tactile Feedback!) =====
function toast(msg: string, err = false) {
  const stack = document.getElementById('toasts')!;
  const el = document.createElement('div');
  el.className = 'toast' + (err ? ' err' : '');
  el.textContent = msg;
  stack.appendChild(el);
  while (stack.children.length > 2) stack.firstElementChild?.remove();
  setTimeout(() => el.remove(), 2200);
}

function clearWilderness(id: string, silent = false): [boolean, string] {
  const p = S.plots[id]; if (!p || !isUnlocked(p.zoneId)) return [false, '该区域尚未开放'];
  if (p.state !== 'wilderness') return [false, '已清理完毕'];
  p.state = 'cleared'; p.moisture = 50;
  p.logs = [{ day: S.day, text: '清理杂草与碎石，露出自然原土。' }];
  S.res.stone += 1; S.res.wood += 1; S.stats.clear++; addExp(6);
  updateSplatMap(); rebuildPlotVisual(p);
  if (!silent) {
    spawn3DBurst(p.x, p.y, p.z, 0x727c54, 8, 'soil');
    spawn3DBurst(p.x, p.y, p.z, 0x8b867d, 5, 'soil');
    playNoise(0.14, 950, 0.05); playTone([280, 380], 'sine', 0.08, 0.03);
  }
  return [true, '清理荒地完成（收集 +1石块 +1木材）'];
}

function tillPlot(id: string, silent = false): [boolean, string] {
  const p = S.plots[id]; if (!p || !isUnlocked(p.zoneId)) return [false, '该区域尚未开放'];
  if (p.built === 'path_cobble') return [false, '请先拆除石板小径再翻土'];
  if (p.state === 'wilderness') {
    clearWilderness(id, true);
  }
  if (p.state !== 'cleared') return [false, '已是松软沃土'];
  p.state = 'tilled'; p.moisture = 60;
  p.logs = [...p.logs.slice(-5), { day: S.day, text: '翻土整地，形成松软耕垄。' }];
  S.stats.till++; addExp(8);
  updateSplatMap(); rebuildPlotVisual(p);
  if (!silent) {
    spawn3DBurst(p.x, p.y, p.z, 0x5c3e26, 12, 'soil');
    playNoise(0.11, 320, 0.06); playTone([150, 92], 'triangle', 0.1, 0.06);
  }
  return [true, '开垦翻土完成，现在可以播种了'];
}

function sowPlot(id: string, sid: string, silent = false): [boolean, string] {
  const p = S.plots[id]; if (!p || !isUnlocked(p.zoneId)) return [false, '该区域尚未开放'];
  if (p.built === 'path_cobble') return [false, '道路上无法直接播种'];
  const sp = getSp(sid); if (!sp) return [false, '未知花种'];
  if ((S.seeds[sid] || 0) <= 0) return [false, `「${sp.name}」种子不足，可去商店补货`];
  if (p.state === 'wilderness' || p.state === 'cleared') tillPlot(id, true);
  if (p.state !== 'tilled') return [false, '该地块已种植植物'];

  S.seeds[sid]--;
  // TRUE LIFECYCLE: Sowing ALWAYS starts at tiny 'seedling' stage (prog = 0.04), NEVER instant full blooms!
  p.speciesId = sid; p.state = 'seedling'; p.prog = 0.04; p.dayPlanted = S.day;
  p.health = 98; p.fert = false; p.pruned = false; p.poll = false; p.stars = 1;
  p.logs = [...p.logs.slice(-5), { day: S.day, text: `播下「${sp.name}」花种，冒出细小新芽。` }];
  if (!S.journal[sid]) S.journal[sid] = { disc: true, day: S.day, count: 0, best: 1 };
  else if (!S.journal[sid].disc) { S.journal[sid].disc = true; S.journal[sid].day = S.day; }
  S.stats.sow++; addExp(6);
  updateSplatMap(); rebuildPlotVisual(p);
  if (!silent) {
    spawn3DBurst(p.x, p.y, p.z, 0x745032, 7, 'soil');
    spawn3DBurst(p.x, p.y, p.z, 0xa8cf7c, 4, 'spark');
    playTone([340, 480], 'sine', 0.09, 0.04);
  }
  return [true, `已播下 ${sp.name}（幼苗生长中）`];
}

function waterPlot(id: string, silent = false): [boolean, string] {
  const p = S.plots[id]; if (!p || !isUnlocked(p.zoneId)) return [false, '该区域尚未开放'];
  if (p.state === 'wilderness' || p.built === 'path_cobble') return [false, '请先开垦土地'];
  if (p.moisture >= 98) return [false, '土壤已十分湿润'];
  p.moisture = 100;
  if (p.speciesId) {
    p.health = Math.min(100, p.health + 8);
    p.logs = [...p.logs.slice(-5), { day: S.day, text: '细心浇水，泥土润泽深沉。' }];
  }
  S.stats.water++; addExp(3);
  updateSplatMap();
  if (!silent) {
    spawn3DBurst(p.x, p.y, p.z, 0x9bd4ec, 14, 'water');
    playNoise(0.16, 1800, 0.035); playTone([460, 680], 'sine', 0.09, 0.03);
  }
  return [true, '浇水完成，土壤湿润度 100%'];
}

function fertPlot(id: string, silent = false): [boolean, string] {
  const p = S.plots[id]; if (!p || !p.speciesId) return [false, '请点击已种植的植物'];
  if (p.fert) return [false, '已施过有机花肥'];
  if (S.res.fert <= 0) return [false, '有机花肥不足'];
  S.res.fert--; p.fert = true; p.health = Math.min(100, p.health + 12); if (p.stars < 3) p.stars++;
  p.logs = [...p.logs.slice(-5), { day: S.day, text: '施撒有机花肥，长势加速。' }];
  addExp(6);
  if (!silent) {
    spawn3DBurst(p.x, p.y, p.z, 0xd9c27a, 12, 'spark');
    playTone([520, 640], 'sine', 0.08, 0.035);
  }
  return [true, '施肥成功，养分提升且加速生长'];
}

function prunePlot(id: string, silent = false): [boolean, string] {
  const p = S.plots[id]; if (!p || !p.speciesId) return [false, '请点击已种植的植物'];
  if (p.pruned) return [false, '枝叶已修剪整齐'];
  p.pruned = true; p.health = 100; if (p.stars < 3) p.stars++;
  p.logs = [...p.logs.slice(-5), { day: S.day, text: '修剪侧枝残叶，花型更舒展。' }];
  addExp(8);
  if (!silent) {
    spawn3DBurst(p.x, p.y, p.z, 0x6f8c56, 7, 'petal');
    spawn3DBurst(p.x, p.y, p.z, 0xebb9c4, 6, 'petal');
    playTone([780, 920], 'triangle', 0.06, 0.035);
  }
  return [true, `修剪完成，品质升至 ${'★'.repeat(p.stars)}`];
}

function pollPlot(id: string): [boolean, string] {
  const p = S.plots[id]; if (!p || p.state !== 'blooming') return [false, '仅盛花期可人工授粉'];
  if (p.poll) return [false, '已完成授粉'];
  p.poll = true; p.logs = [...p.logs.slice(-5), { day: S.day, text: '人工授粉完成，采收将附赠花种。' }];
  addExp(10); spawn3DBurst(p.x, p.y, p.z, 0xf6de8a, 10, 'spark');
  playTone([523, 659, 784], 'triangle', 0.12, 0.04);
  return [true, '授粉成功！采收必定额外获得 1 粒种子'];
}

function harvestPlot(id: string, silent = false): [boolean, string] {
  const p = S.plots[id]; if (!p || !p.speciesId || p.state !== 'blooming') return [false, '尚未进入盛花期'];
  const sp = getSp(p.speciesId)!;
  let stars = p.stars;
  if ((p.built === 'bed_stone' || p.zoneId === 'east') && stars < 3 && p.health >= 90) stars++;
  const qty = stars === 3 ? 2 : 1;
  const coins = Math.round(sp.sellPrice * (0.35 + stars * 0.15));
  S.harvested[sp.id] = (S.harvested[sp.id] || 0) + qty;
  S.res.coins += coins;
  let bonusSeed = false;
  if (p.poll || sp.cat === 'perennial' || sp.cat === 'shrub') { S.seeds[sp.id] = (S.seeds[sp.id] || 0) + 1; bonusSeed = true; }
  S.journal[sp.id] = S.journal[sp.id] || { disc: true, day: S.day, count: 0, best: 1 };
  S.journal[sp.id].count += qty;
  S.journal[sp.id].best = Math.max(S.journal[sp.id].best, stars);

  if (sp.cat === 'perennial' || sp.cat === 'shrub') {
    Object.assign(p, { state: 'growing', prog: 0.42, fert: false, pruned: false, poll: false, stars: 1 });
  } else {
    Object.assign(p, { state: 'tilled', speciesId: null, prog: 0, fert: false, pruned: false, poll: false, stars: 1, logs: [] });
  }
  S.stats.harvest++; addExp(14 + stars * 4);
  rebuildPlotVisual(p);
  if (!silent) {
    spawn3DBurst(p.x, p.y, p.z, 0xf2c2cd, 10, 'petal');
    spawn3DBurst(p.x, p.y, p.z, 0xf8df8e, 6, 'spark');
    playTone([523, 659, 784, 1046], 'sine', 0.15, 0.04);
  }
  return [true, `采收 ${sp.name} ×${qty}（${'★'.repeat(stars)}）+${coins}金${bonusSeed ? ' +1种子' : ''}`];
}

function buildOnPlot(id: string, kind: BuiltKind): [boolean, string] {
  const p = S.plots[id]; if (!p || !isUnlocked(p.zoneId)) return [false, '该区域尚未开放'];
  const item = BUILD_CATALOG.find(x => x.id === kind); if (!item) return [false, '未知设施'];
  if (p.built === kind) return [false, '此处已建造相同设施'];
  if (S.res.coins < item.coins || S.res.wood < item.wood || S.res.stone < item.stone) {
    return [false, `建材不足（需 ${item.coins}金 ${item.wood}木 ${item.stone}石）`];
  }
  if ((kind === 'path_cobble' || kind === 'fence_wood') && p.speciesId) {
    return [false, '请先采收或移走该处的花卉'];
  }
  S.res.coins -= item.coins; S.res.wood -= item.wood; S.res.stone -= item.stone;
  p.built = kind; p.builtRot = V.buildRot;
  if (kind === 'path_cobble') {
    p.state = 'cleared';
  } else if (item.cat === 'farm' && (p.state === 'wilderness' || p.state === 'cleared')) {
    p.state = 'tilled'; p.moisture = 74;
  }
  S.stats.build++; addExp(16);
  updateSplatMap();
  rebuildPlotVisual(p);
  for (const [dc, dr] of [[0, -1], [0, 1], [-1, 0], [1, 0]]) {
    const nb = S.plots[`p_${p.col + dc}_${p.row + dr}`];
    if (nb && nb.built === kind) rebuildPlotVisual(nb, false);
  }
  spawn3DBurst(p.x, p.y, p.z, 0xd8c28e, 10, 'soil');
  playTone([220, 330], 'triangle', 0.12, 0.05);
  return [true, `已建造「${item.name}」`];
}

function demolishOnPlot(id: string): [boolean, string] {
  const p = S.plots[id]; if (!p || !p.built) return [false, '该地块没有可拆除的设施'];
  const oldKind = p.built;
  const item = BUILD_CATALOG.find(x => x.id === oldKind);
  p.built = null;
  if (item) { S.res.wood += Math.ceil(item.wood * 0.5); S.res.stone += Math.ceil(item.stone * 0.5); }
  updateSplatMap();
  rebuildPlotVisual(p);
  for (const [dc, dr] of [[0, -1], [0, 1], [-1, 0], [1, 0]]) {
    const nb = S.plots[`p_${p.col + dc}_${p.row + dr}`];
    if (nb && nb.built === oldKind) rebuildPlotVisual(nb, false);
  }
  spawn3DBurst(p.x, p.y, p.z, 0x9b8e78, 8, 'soil');
  playNoise(0.1, 420, 0.05);
  return [true, `已拆除「${item?.name || '设施'}」并回收部分建材`];
}

// ===== 8. Raycasting & Multi-Touch Zero-Conflict Mobile Gestures =====
const raycaster = new THREE.Raycaster();
const ndc = new THREE.Vector2();

function pickPlotAt(clientX: number, clientY: number): PlotCell | null {
  ndc.x = (clientX / window.innerWidth) * 2 - 1;
  ndc.y = -(clientY / window.innerHeight) * 2 + 1;
  raycaster.setFromCamera(ndc, camera);
  const hits = raycaster.intersectObject(terrainMesh, false);
  if (!hits.length) return null;
  const pt = hits[0].point;
  const col = Math.floor((pt.x - ORIGIN_X) / TILE);
  const row = Math.floor((pt.z - ORIGIN_Z) / TILE);
  return S.plots[`p_${col}_${row}`] || null;
}

function projectToScreen(x: number, y: number, z: number) {
  const v = new THREE.Vector3(x, y, z).project(camera);
  return {
    x: (v.x * 0.5 + 0.5) * window.innerWidth,
    y: (-v.y * 0.5 + 0.5) * window.innerHeight,
    visible: v.z < 1,
  };
}

function clampCam() {
  cam.tx = Math.max(-20, Math.min(20, cam.tx));
  cam.tz = Math.max(-11, Math.min(23, cam.tz));
  cam.tzoom = Math.max(0, Math.min(1, cam.tzoom));
}

function panScreenDelta(dx: number, dy: number) {
  const dist = THREE.MathUtils.lerp(43.0, 5.2, Math.pow(cam.zoom, 0.78));
  const sens = dist * 0.00145;
  const cy = Math.cos(cam.yaw), sy = Math.sin(cam.yaw);
  cam.tx -= (dx * cy + dy * sy) * sens;
  cam.tz -= (-dx * sy + dy * cy) * sens;
  clampCam();
}

const ptrs = new Map<number, { x: number; y: number; sx: number; sy: number; btn: number }>();
let twoFinger = false, prevDist = 0, prevMx = 0, prevMy = 0;
let draggingPan = false, brushing = false, lpTimer: number | null = null, lpFired = false;
let brushedSet = new Set<string>();

function cancelLP() { if (lpTimer) { clearTimeout(lpTimer); lpTimer = null; } }

function applyToolSwipe(p: PlotCell, isTap: boolean) {
  if (!isUnlocked(p.zoneId)) {
    if (isTap) { toast('该区域尚未开放，已打开庄园地图'); openModal('map'); }
    return;
  }
  if (V.tool === 'sow') {
    if (p.built === 'path_cobble' || p.speciesId) return;
    V.batchIds.add(p.id);
    refreshGridOverlay();
    renderBottomUI();
    return;
  }
  let res: [boolean, string] = [false, ''];
  if (V.tool === 'water') res = waterPlot(p.id);
  else if (V.tool === 'fertilize') res = fertPlot(p.id);
  else if (V.tool === 'prune') res = prunePlot(p.id);
  else if (V.tool === 'harvest') res = harvestPlot(p.id);
  else if (V.tool === 'clear_till') res = p.state === 'wilderness' ? clearWilderness(p.id) : tillPlot(p.id);
  else if (V.tool === 'build') res = buildOnPlot(p.id, V.buildId);
  else if (V.tool === 'demolish') res = demolishOnPlot(p.id);

  if (res[0]) {
    if (isTap || V.tool === 'harvest' || V.tool === 'build') toast(res[1]);
    save(); refreshGridOverlay(); renderTopHUD(); renderBottomUI();
  } else if (isTap && res[1]) {
    toast(res[1], true);
  }
}

canvas.addEventListener('pointerdown', (e) => {
  canvas.setPointerCapture(e.pointerId);
  ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, btn: e.button });
  if (ptrs.size >= 2) {
    cancelLP(); brushing = false; twoFinger = true;
    const [a, b] = Array.from(ptrs.values());
    prevMx = (a.x + b.x) / 2; prevMy = (a.y + b.y) / 2;
    prevDist = Math.hypot(a.x - b.x, a.y - b.y);
    return;
  }
  twoFinger = false; lpFired = false;
  if (e.button === 1 || e.button === 2) { draggingPan = true; return; }

  // Close transient popovers on canvas touch
  if (V.timePopover || V.moreTray) { V.timePopover = false; V.moreTray = false; renderTopHUD(); renderBottomUI(); }

  if (!V.tool || V.photoMode) {
    draggingPan = false;
    lpTimer = window.setTimeout(() => {
      const p = pickPlotAt(e.clientX, e.clientY);
      if (p && p.speciesId) {
        lpFired = true; V.selectedPlotId = null;
        cam.tx = p.x; cam.tz = p.z; cam.tzoom = Math.max(cam.tzoom, 0.84); clampCam();
        openSheet(p.id); refreshGridOverlay(); renderContextPill();
      }
    }, 400);
  } else {
    brushing = true; brushedSet = new Set();
    const p = pickPlotAt(e.clientX, e.clientY);
    if (p) { brushedSet.add(p.id); applyToolSwipe(p, true); }
  }
});

canvas.addEventListener('pointermove', (e) => {
  const ptr = ptrs.get(e.pointerId); if (!ptr) return;
  const dx = e.clientX - ptr.x, dy = e.clientY - ptr.y;
  ptr.x = e.clientX; ptr.y = e.clientY;
  if (twoFinger && ptrs.size >= 2) {
    const [a, b] = Array.from(ptrs.values());
    const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2, dist = Math.hypot(a.x - b.x, a.y - b.y);
    panScreenDelta(mx - prevMx, my - prevMy);
    if (prevDist > 4) { cam.tzoom += (dist - prevDist) / 240; clampCam(); }
    prevMx = mx; prevMy = my; prevDist = dist; return;
  }
  if (ptr.btn === 1 || ptr.btn === 2) { panScreenDelta(dx, dy); return; }
  const moved = Math.hypot(ptr.x - ptr.sx, ptr.y - ptr.sy);
  if (!V.tool || V.photoMode) {
    if (moved > 8) { cancelLP(); draggingPan = true; }
    if (draggingPan) panScreenDelta(dx, dy);
  } else if (brushing) {
    const p = pickPlotAt(e.clientX, e.clientY);
    if (p && !brushedSet.has(p.id)) { brushedSet.add(p.id); applyToolSwipe(p, false); }
  }
});

function onPtrEnd(e: PointerEvent) {
  const ptr = ptrs.get(e.pointerId); if (!ptr) return;
  cancelLP(); ptrs.delete(e.pointerId);
  if (twoFinger) { if (ptrs.size < 2) twoFinger = false; return; }
  if (ptr.btn === 1 || ptr.btn === 2) { draggingPan = false; return; }
  const moved = Math.hypot(e.clientX - ptr.sx, e.clientY - ptr.sy);
  if (!V.tool && !V.photoMode && !draggingPan && !lpFired && moved < 9) {
    const p = pickPlotAt(e.clientX, e.clientY);
    if (!p) {
      V.selectedPlotId = null; closeSheet(); refreshGridOverlay(); renderContextPill();
    } else if (!isUnlocked(p.zoneId)) {
      toast('阳光玻璃温室尚未开放，点击地图即可扩建'); openModal('map');
    } else {
      playTone([540], 'sine', 0.04, 0.025);
      V.selectedPlotId = p.id;
      refreshGridOverlay(); renderContextPill();
    }
  }
  draggingPan = false; brushing = false;
}
canvas.addEventListener('pointerup', onPtrEnd);
canvas.addEventListener('pointercancel', onPtrEnd);
canvas.addEventListener('contextmenu', e => e.preventDefault());
canvas.addEventListener('wheel', e => {
  e.preventDefault();
  cam.tzoom -= Math.sign(e.deltaY) * 0.075;
  clampCam();
}, { passive: false });

// ===== 9. Ultra-Clean Minimalist Contextual UI (Exact Match to image.png!) =====
const IC = {
  sprout: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20v-8.5"/><path d="M12 11.5c0-4 3-6.5 6.5-6.5 0 3.7-2.6 6.5-6.5 6.5Z"/><path d="M12 13.5c0-3.3-2.5-5.5-5.5-5.5 0 3.2 2.2 5.5 5.5 5.5Z"/></svg>`,
  water: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M7 11h8v7a2 2 0 0 1-2 2H9a2 2 0 0 1-2-2v-7Z"/><path d="M15 13l5-3.5M19 8.5l2 2"/><path d="M7 11a4 4 0 0 1 8 0"/><path d="M7 12.5H5a1.5 1.5 0 0 0 0 3h2"/></svg>`,
  fert: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M8.5 7h7l2 4.5v6.5a2 2 0 0 1-2 2h-7a2 2 0 0 1-2-2v-6.5l2-4.5Z"/><path d="M9.5 7 8 4h8l-1.5 3"/><path d="M12 15v-3M10.5 13.5h3"/></svg>`,
  prune: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><circle cx="7" cy="17.5" r="2.2"/><circle cx="17" cy="17.5" r="2.2"/><path d="M8.6 15.8 16.5 5.5"/><path d="M15.4 15.8 7.5 5.5"/></svg>`,
  more: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round"><rect x="4.5" y="4.5" width="6" height="6" rx="1.4"/><rect x="13.5" y="4.5" width="6" height="6" rx="1.4"/><rect x="4.5" y="13.5" width="6" height="6" rx="1.4"/><rect x="13.5" y="13.5" width="6" height="6" rx="1.4"/></svg>`,
  harvest: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="10" r="2.2"/><path d="M12 4.5a2.3 2.3 0 0 1 2 3.4 2.3 2.3 0 0 1 2.2 3.3 2.3 2.3 0 0 1-2.5 3.1 2.3 2.3 0 0 1-3.4 0 2.3 2.3 0 0 1-2.5-3.1A2.3 2.3 0 0 1 10 7.9a2.3 2.3 0 0 1 2-3.4Z"/><path d="M12 14.5V20"/></svg>`,
  bag: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round"><path d="M7.5 9h9l1.5 9.5a2 2 0 0 1-2 2.2H8a2 2 0 0 1-2-2.2L7.5 9Z"/><path d="M9.5 9V7a2.5 2.5 0 0 1 5 0v2"/><path d="M12 13v4M10 15h4"/></svg>`,
  sun: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="12" r="4.5" fill="#f5c644" stroke="#ffe58e"/><path d="M12 3v2.2M12 18.8V21M3 12h2.2M18.8 12H21M5.6 5.6l1.6 1.6M16.8 16.8l1.6 1.6M18.4 5.6l-1.6 1.6M7.2 16.8l-1.6 1.6" stroke="#f5cb5c" stroke-linecap="round"/></svg>`,
  rain: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><path d="M6.5 14.5h11a3.5 3.5 0 0 0 .4-7A5 5 0 0 0 8 6.5a3.5 3.5 0 0 0-1.5 8Z"/><path d="M9 17.5l-1 2.5M13 17.5l-1 2.5M17 17.5l-1 2.5" stroke="#8ed4f0"/></svg>`,
  till: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round"><path d="M15 4 20 9l-7.5 7.5-5-5L15 4Z"/><path d="M9.5 14.5 4.5 19.5"/></svg>`,
  build: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round"><path d="M4 11.5 12 5l8 6.5"/><path d="M6.5 10.5V19h11v-8.5"/></svg>`,
  map: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round"><path d="M4 6.5 9.5 4.5l5 2L20 4.5v13l-5.5 2-5-2L4 19.5v-13Z"/><path d="M9.5 4.5v13M14.5 6.5v13"/></svg>`,
  breed: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round"><path d="M8 3.5c0 4.5 8 4.5 8 9s-8 4.5-8 8"/><path d="M16 3.5c0 4.5-8 4.5-8 9s8 4.5 8 8"/></svg>`,
  florist: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round"><path d="M9 12 12 20l3-8"/><circle cx="12" cy="7.5" r="2.2"/><circle cx="8.6" cy="9.5" r="1.8"/><circle cx="15.4" cy="9.5" r="1.8"/></svg>`,
  book: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round"><path d="M5 4.5h11a2 2 0 0 1 2 2v13H7a2 2 0 0 0-2 2v-17Z"/><path d="M9 9h6M9 12.5h4"/></svg>`,
  shop: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round"><path d="M4 9.5 6 5h12l2 4.5"/><path d="M5.5 9.5V19h13V9.5"/></svg>`,
  cam: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round"><rect x="3.5" y="7" width="17" height="12" rx="3"/><path d="M8.5 7 10 4.5h4L15.5 7"/><circle cx="12" cy="13" r="3"/></svg>`,
  gear: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round"><circle cx="12" cy="12" r="3"/><path d="M12 4v2.2M12 17.8V20M4 12h2.2M17.8 12H20M6.3 6.3l1.6 1.6M16.1 16.1l1.6 1.6M17.7 6.3l-1.6 1.6M7.9 16.1l-1.6 1.6"/></svg>`,
  demolish: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round"><path d="M5 7h14M9 7V5h6v2M8 7l.8 12.5h6.4L16 7"/></svg>`,
};

const SEASON_TXT = { spring: '春', summer: '夏', autumn: '秋', winter: '冬' };
const TOD_TXT = { morning: '晨曦', noon: '午后', golden: '暖阳', evening: '灯夜' };

function renderTopHUD() {
  const r = S.res;
  const expPct = Math.min(100, Math.round((r.exp / nextExp()) * 100));
  const pendingQ = S.quests.filter((q: any) => !q.done);
  const firstQ = pendingQ[0];
  const temp = S.season === 'summer' ? 28 : S.season === 'winter' ? 6 : S.season === 'autumn' ? 18 : 22;

  document.getElementById('hud-top')!.innerHTML = `
    <div class="top-row">
      <div class="top-left">
        <div class="profile-pill glass" id="b-prof">
          <img class="av" src="${ASSETS.avatar}" alt="庄园主" />
          <div class="prof-meta">
            <div class="prof-title">花屿手记</div>
            <div class="prof-lvl">Lv.${r.level}</div>
            <div class="exp-bar"><div class="exp-fill" style="width:${expPct}%"></div></div>
          </div>
        </div>
        <div class="quest-pill glass ${V.questExpanded ? 'open' : ''}">
          <button class="q-toggle" id="b-qtog">
            <span class="q-ico">${IC.sprout}</span>
            <span>庄园目标</span>
            <span class="q-arr">${V.questExpanded ? '⌄' : '›'}</span>
          </button>
          ${firstQ ? (() => {
            const list = V.questExpanded ? pendingQ.slice(0, 4) : [firstQ];
            return list.map((q: any) => {
              const prog = Math.min(q.t, S.stats[q.m] || 0);
              const ready = prog >= q.t;
              return `<button class="q-item ${ready ? 'ready' : ''}" data-q="${q.id}">
                <span class="q-chk">${ready ? '✓' : ''}</span>
                <span class="q-name">${q.title}</span>
                <span class="q-val">${ready ? '领奖' : `(${prog}/${q.t})`}</span>
              </button>`;
            }).join('');
          })() : `<div class="q-done">全部目标已达成</div>`}
        </div>
      </div>

      <div class="top-right">
        <div class="cur-row">
          <button class="cur-pill glass" id="b-coins"><span class="coin-dot"></span><span>${r.coins.toLocaleString()}</span><span class="plus">+</span></button>
          <button class="cur-pill glass" id="b-petals"><span class="petal-dot"></span><span>${r.petals}</span><span class="plus">+</span></button>
        </div>
        <div style="position:relative;display:flex;justify-content:flex-end;">
          <button class="time-pill glass" id="b-time">
            <span class="w-ico">${S.weather === 'rain' ? IC.rain : IC.sun}</span>
            <span class="t-meta"><span>${SEASON_TXT[S.season]} · 第${S.day}日</span><span class="t-temp">${temp}°C · ${TOD_TXT[S.tod]}</span></span>
          </button>
          ${V.timePopover ? `
            <div class="time-pop glass">
              <div class="tp-row">
                <span class="tp-lb">流速</span>
                <div class="tp-seg">${[1, 2, 4].map(n => `<button class="tp-b ${S.scale === n ? 'on' : ''}" data-sc="${n}">${n}×</button>`).join('')}</div>
              </div>
              <div class="tp-row">
                <span class="tp-lb">时段</span>
                <div class="tp-seg">${(['morning', 'golden', 'evening'] as const).map(t => `<button class="tp-b ${S.tod === t ? 'on' : ''}" data-td="${t}">${TOD_TXT[t]}</button>`).join('')}</div>
              </div>
              <div class="tp-row">
                <button class="tp-b" id="b-weath" style="flex:1">${S.weather === 'rain' ? '切换晴天' : '切换细雨'}</button>
                <button class="tp-b on" id="b-nextday" style="flex:1">进入下一天</button>
              </div>
            </div>
          ` : ''}
        </div>
      </div>
    </div>
  `;

  document.getElementById('b-prof')!.onclick = () => openModal('warehouse');
  document.getElementById('b-qtog')!.onclick = () => { V.questExpanded = !V.questExpanded; renderTopHUD(); };
  document.getElementById('b-coins')!.onclick = () => openModal('shop');
  document.getElementById('b-petals')!.onclick = () => openModal('shop');
  document.getElementById('b-time')!.onclick = () => { V.timePopover = !V.timePopover; renderTopHUD(); };
  document.querySelectorAll('[data-q]').forEach(b => (b as HTMLElement).onclick = () => {
    const q = S.quests.find((x: any) => x.id === (b as HTMLElement).dataset.q);
    if (!q || (S.stats[q.m] || 0) < q.t) return;
    q.done = true; S.res.coins += q.coins; S.res.petals += q.petals; addExp(q.exp);
    playTone([523, 659, 784], 'triangle', 0.16, 0.05);
    toast(`领奖「${q.title}」+${q.coins}金 +${q.petals}瓣`);
    save(); renderTopHUD();
  });
  document.querySelectorAll('[data-sc]').forEach(b => (b as HTMLElement).onclick = () => {
    S.scale = Number((b as HTMLElement).dataset.sc); toast(`生长流速 ${S.scale}×`); renderTopHUD();
  });
  document.querySelectorAll('[data-td]').forEach(b => (b as HTMLElement).onclick = () => {
    S.tod = (b as HTMLElement).dataset.td as any; applyTimeAtmosphere(); renderTopHUD();
  });
  const bw = document.getElementById('b-weath');
  if (bw) bw.onclick = () => { S.weather = S.weather === 'sunny' ? 'rain' : 'sunny'; applyTimeAtmosphere(); toast(S.weather === 'rain' ? '庄园下起润泽细雨' : '云开见晴'); renderTopHUD(); };
  const bn = document.getElementById('b-nextday');
  if (bn) bn.onclick = () => {
    S.day++; const ss: ('spring' | 'summer' | 'autumn' | 'winter')[] = ['spring', 'summer', 'autumn', 'winter'];
    S.season = ss[Math.floor((S.day - 1) / 14) % 4];
    S.res.wood += 4; S.res.stone += 4;
    for (const p of Object.values(S.plots)) {
      if (!p.speciesId || p.state === 'blooming') continue;
      p.prog = Math.min(1, p.prog + 0.42);
      p.state = p.prog >= 1 ? 'blooming' : p.prog >= 0.35 ? 'growing' : 'seedling';
      rebuildPlotVisual(p);
    }
    V.timePopover = false;
    playTone([440, 554, 659], 'triangle', 0.16, 0.045);
    toast(`迎来第 ${S.day} 日（+4木 +4石，花卉自然成长）`);
    save(); renderTopHUD();
  };
}

function renderRightQuickOrbs() {
  const ripeCount = Object.values(S.plots).filter(p => p.state === 'blooming').length;
  document.getElementById('hud-right')!.innerHTML = `
    <button class="quick-orb glass ${V.tool === 'harvest' ? 'active' : ''}" id="q-harvest">
      ${IC.harvest}<span>收获</span>
    </button>
    <button class="quick-orb glass" id="q-bag">
      ${IC.bag}<span>背包</span>
    </button>
  `;
  document.getElementById('q-harvest')!.onclick = () => {
    if (ripeCount > 0 && V.tool !== 'harvest') {
      // One-tap harvest mode OR quick sweep
      setTool('harvest');
      toast(`当前有 ${ripeCount} 株盛花期花卉，滑过即可采收`);
    } else {
      setTool(V.tool === 'harvest' ? null : 'harvest');
    }
  };
  document.getElementById('q-bag')!.onclick = () => openModal('warehouse');
}

function setTool(t: typeof V.tool) {
  V.tool = t; V.moreTray = false; V.selectedPlotId = null; V.batchIds.clear();
  canvas.classList.toggle('tool-cursor', Boolean(t));
  refreshGridOverlay(); renderContextPill(); renderRightQuickOrbs(); renderBottomUI();
}

function renderBottomUI() {
  let trayHtml = '';

  // 1. Contextual Batch-Confirm Pill (when swiping plots in Sow mode!)
  if (V.tool === 'sow' && V.batchIds.size > 0) {
    const sp = getSp(V.seedId);
    trayHtml += `
      <div class="batch-bar glass">
        <span class="batch-txt">已选 ${V.batchIds.size} 格 · ${sp?.name || ''}</span>
        <button class="b-cancel" id="b-bcancel">取消</button>
        <button class="b-ok" id="b-bsow">确认播种</button>
      </div>
    `;
  } else if (V.tool && V.tool !== 'sow' && V.tool !== 'build') {
    const names: Record<string, string> = { water: '浇水模式 · 滑过地块润湿土壤', fertilize: '施肥模式 · 点划已种花卉', prune: '修剪模式 · 点划花卉提升品质', harvest: '收获模式 · 滑过盛花期花田', clear_till: '清理/开垦 · 滑过荒地变沃土', demolish: '拆除模式 · 点击已有围栏/石径/花圃' };
    trayHtml += `<div class="mode-chip glass"><span>${names[V.tool]}</span><button id="b-exittool">完成</button></div>`;
  }

  // 2. Dynamic Seed Drawer (ONLY when '种植' is active!)
  if (V.tool === 'sow') {
    const list = allSpecies();
    trayHtml += `
      <div class="sub-drawer glass">
        <div class="strip">${list.map(sp => `
          <button class="seed-item ${V.seedId === sp.id ? 'active' : ''}" data-sd="${sp.id}">
            <img src="${ASSETS[speciesSpriteKey(sp)] || ASSETS.pl_rose}" alt="${sp.name}" />
            <span class="si-n">${sp.name}</span>
            <span class="si-c">×${S.seeds[sp.id] || 0}</span>
          </button>`).join('')}
        </div>
      </div>
    `;
  }

  // 3. Dynamic Build Drawer (ONLY when Build Mode is opened from More or Empty Land!)
  if (V.tool === 'build') {
    trayHtml += `
      <div class="mode-chip glass">
        <span>建造模式 · 点击任意空地放置</span>
        <div style="display:flex;gap:6px;">
          <button id="b-rot">旋转</button>
          <button id="b-to-demo">拆除</button>
          <button id="b-exittool">完成</button>
        </div>
      </div>
      <div class="sub-drawer glass">
        <div class="strip">${BUILD_CATALOG.map(b => `
          <button class="seed-item ${V.buildId === b.id ? 'active' : ''}" data-bd="${b.id}">
            <span class="bi-tag">${b.cat === 'farm' ? '耕作' : '景致'}</span>
            <span class="si-n" style="margin-top:6px;">${b.name}</span>
            <span class="si-c">${b.coins}金</span>
          </button>`).join('')}
        </div>
      </div>
    `;
  }

  // 4. Sleek '更多' Menu Drawer (Houses secondary features so main screen stays 90% pure garden!)
  if (V.moreTray) {
    const items = [
      ['clear_till', '开垦荒地', IC.till],
      ['build', '建造设施', IC.build],
      ['demolish', '拆除设施', IC.demolish],
      ['map', '庄园地图', IC.map],
      ['breed', '杂交育种', IC.breed],
      ['florist', '花艺工坊', IC.florist],
      ['journal', '植物手记', IC.book],
      ['shop', '种子商店', IC.shop],
      ['photo', '近景摄影', IC.cam],
      ['settings', '设置指南', IC.gear],
    ];
    trayHtml += `
      <div class="more-drawer glass">
        ${items.map(([id, lb, ic]) => `<button class="more-btn" data-mi="${id}">${ic}<span>${lb}</span></button>`).join('')}
      </div>
    `;
  }

  // 5. Single Main 5-Button Floating Translucent Dock (1:1 match to image.png!)
  const dock = [
    ['sow', '种植', IC.sprout],
    ['water', '浇水', IC.water],
    ['fertilize', '施肥', IC.fert],
    ['prune', '修剪', IC.prune],
    ['more', '更多', IC.more],
  ];

  document.getElementById('hud-bottom')!.innerHTML = `
    <div class="bottom-col">
      ${trayHtml}
      <div class="main-dock glass">
        ${dock.map(([id, lb, ic]) => {
          const on = (id === 'more' && (V.moreTray || V.tool === 'build' || V.tool === 'clear_till' || V.tool === 'demolish')) || (id !== 'more' && V.tool === id);
          return `<button class="dock-item ${on ? 'active' : ''}" data-dk="${id}">${ic}<span>${lb}</span></button>`;
        }).join('')}
      </div>
    </div>
  `;

  document.querySelectorAll('[data-dk]').forEach(b => (b as HTMLElement).onclick = () => {
    const id = (b as HTMLElement).dataset.dk!;
    if (id === 'more') {
      V.moreTray = !V.moreTray;
      if (V.moreTray) { V.tool = null; V.selectedPlotId = null; V.batchIds.clear(); refreshGridOverlay(); renderContextPill(); }
      renderBottomUI();
    } else {
      setTool(V.tool === id ? null : (id as any));
    }
  });
  document.querySelectorAll('[data-sd]').forEach(b => (b as HTMLElement).onclick = () => {
    V.seedId = (b as HTMLElement).dataset.sd!; renderBottomUI();
  });
  document.querySelectorAll('[data-bd]').forEach(b => (b as HTMLElement).onclick = () => {
    V.buildId = (b as HTMLElement).dataset.bd as BuiltKind; renderBottomUI();
  });
  document.querySelectorAll('[data-mi]').forEach(b => (b as HTMLElement).onclick = () => {
    const id = (b as HTMLElement).dataset.mi!;
    V.moreTray = false;
    if (id === 'clear_till' || id === 'build' || id === 'demolish') setTool(id as any);
    else if (id === 'photo') enterPhotoMode();
    else { openModal(id as any); renderBottomUI(); }
  });
  const ex = document.getElementById('b-exittool');
  if (ex) ex.onclick = () => setTool(null);
  const br = document.getElementById('b-rot');
  if (br) br.onclick = () => { V.buildRot = (V.buildRot + 1) % 4; toast('建造朝向已旋转 90°'); };
  const btd = document.getElementById('b-to-demo');
  if (btd) btd.onclick = () => setTool('demolish');
  const bc = document.getElementById('b-bcancel');
  if (bc) bc.onclick = () => { V.batchIds.clear(); refreshGridOverlay(); renderBottomUI(); };
  const bs = document.getElementById('b-bsow');
  if (bs) bs.onclick = () => {
    let ok = 0;
    for (const id of V.batchIds) { if (sowPlot(id, V.seedId, true)[0]) ok++; }
    if (ok > 0) {
      const firstId = Array.from(V.batchIds)[0];
      const fp = S.plots[firstId];
      if (fp) spawn3DBurst(fp.x, fp.y, fp.z, 0x9ec872, 14, 'spark');
      playTone([340, 460, 580], 'sine', 0.12, 0.045);
      toast(`批量播种完成：共播下 ${ok} 株（幼苗生长中）`);
      save();
    } else {
      toast('种子不足或无可用地块', true);
    }
    V.batchIds.clear(); refreshGridOverlay(); renderTopHUD(); renderBottomUI();
  };
}

// Contextual Floating Action Pill right above selected plot (ONLY appears on tap!)
function renderContextPill() {
  const el = document.getElementById('ctx-pill')!;
  const p = !V.tool && !V.photoMode && V.selectedPlotId ? S.plots[V.selectedPlotId] : null;
  if (!p) { el.classList.add('hidden'); return; }
  const scr = projectToScreen(p.x, p.y + 0.9, p.z);
  if (!scr.visible) { el.classList.add('hidden'); return; }

  el.classList.remove('hidden');
  el.style.left = Math.max(105, Math.min(window.innerWidth - 105, scr.x)) + 'px';
  el.style.top = Math.max(118, Math.min(window.innerHeight - 140, scr.y)) + 'px';

  const sp = getSp(p.speciesId);
  let btns: [string, string, boolean][] = [];
  if (p.built === 'path_cobble') {
    btns = [['demolish', '拆除道路', false], ['buildHere', '替换建造', false]];
  } else if (p.state === 'wilderness') {
    btns = [['clear', '清理荒地', true], ['till', '直接开垦', false], ['buildHere', '建造', false]];
  } else if (p.state === 'cleared') {
    btns = [['till', '开垦翻土', true], ['sowHere', '播种', false], ['buildHere', '建造', false]];
  } else if (p.state === 'tilled') {
    btns = [['sowHere', '播种', true], ['water', '浇水', false], ['buildHere', '建造', false]];
  } else {
    btns = [
      p.state === 'blooming' ? ['harvest', '采收', true] : ['water', '浇水', true],
      ['fert', '施肥', false],
      ['prune', '修剪', false],
      ['detail', '详情', false],
    ];
  }

  const label = sp
    ? `${sp.name} · ${p.state === 'blooming' ? '盛花期' : p.state === 'growing' ? `生长期 ${Math.round(p.prog * 100)}%` : `幼苗 ${Math.round(p.prog * 100)}%`}`
    : p.built === 'path_cobble' ? '青石小径'
    : p.state === 'wilderness' ? '未开垦荒地' : p.state === 'cleared' ? '已清理原土' : '已开垦沃土';

  el.innerHTML = `
    <div class="ctx-title">${label}</div>
    <div class="ctx-btns glass">${btns.map(([a, lb, pr]) => `<button class="ctx-b ${pr ? 'pri' : ''}" data-ca="${a}">${lb}</button>`).join('')}</div>
  `;
  el.querySelectorAll('[data-ca]').forEach(b => (b as HTMLElement).onclick = (e) => {
    e.stopPropagation();
    const act = (b as HTMLElement).dataset.ca!;
    if (act === 'detail') { V.selectedPlotId = null; refreshGridOverlay(); renderContextPill(); openSheet(p.id); return; }
    if (act === 'sowHere') { V.selectedPlotId = null; setTool('sow'); V.batchIds.add(p.id); refreshGridOverlay(); renderBottomUI(); return; }
    if (act === 'buildHere') { V.selectedPlotId = null; setTool('build'); return; }
    const r = act === 'clear' ? clearWilderness(p.id) : act === 'till' ? tillPlot(p.id) : act === 'water' ? waterPlot(p.id) : act === 'fert' ? fertPlot(p.id) : act === 'prune' ? prunePlot(p.id) : act === 'demolish' ? demolishOnPlot(p.id) : harvestPlot(p.id);
    toast(r[1], !r[0]);
    if (r[0]) { V.selectedPlotId = null; save(); refreshGridOverlay(); renderContextPill(); renderTopHUD(); renderRightQuickOrbs(); }
  });
}

// ===== Plant Detail Half-Sheet =====
function openSheet(pid: string) { V.sheetPlotId = pid; V.sheetTab = 'growth'; document.getElementById('sheet')!.classList.remove('hidden'); renderSheet(); }
function closeSheet() { V.sheetPlotId = null; document.getElementById('sheet')!.classList.add('hidden'); }
function renderSheet() {
  const el = document.getElementById('sheet')!;
  const p = V.sheetPlotId ? S.plots[V.sheetPlotId] : null;
  if (!p || !p.speciesId) { closeSheet(); return; }
  const sp = getSp(p.speciesId)!;
  const stTxt = p.state === 'blooming' ? '盛花期 · 可采收' : p.state === 'growing' ? `生长期 · 孕蕾中 (${Math.round(p.prog * 100)}%)` : `幼苗期 · 刚发新芽 (${Math.round(p.prog * 100)}%)`;
  const phTxt = p.ph < 6.4 ? `微酸性 (${p.ph.toFixed(1)})` : p.ph > 7.1 ? `微碱性 (${p.ph.toFixed(1)})` : `中性 (${p.ph.toFixed(1)})`;

  let body = '';
  if (V.sheetTab === 'growth') {
    body = `
      <div class="sr"><span>生长阶段</span><strong id="sh-st">${stTxt}</strong></div>
      <div class="sr"><span>健康状态</span><span style="display:flex;align-items:center;gap:8px;"><span class="htrack"><span class="hfill" style="width:${Math.round(p.health)}%"></span></span>${Math.round(p.health)}%</span></div>
      <div class="sr"><span>土壤湿度 / pH</span><strong id="sh-mo">${Math.round(p.moisture)}% · ${phTxt}</strong></div>
      <div class="sr"><span>光照与花期</span><span>${sp.sun} · ${sp.seasonTxt}</span></div>
    `;
  } else if (V.sheetTab === 'care') {
    body = `
      <div class="sr"><span>当前养护</span><span>${p.fert ? '已施肥' : '未施肥'} · ${p.pruned ? '已修剪' : '待修剪'} · ${p.poll ? '已授粉' : '未授粉'}</span></div>
      <div class="sr"><span>调色酸碱剂</span><div style="display:flex;gap:6px;"><button class="sbtn" data-sa="acid">调蓝 (${S.res.acid})</button><button class="sbtn" data-sa="alk">调粉 (${S.res.alk})</button></div></div>
      <div style="font-size:11.5px;color:var(--sub);line-height:1.5;padding:4px 2px;">${sp.desc}</div>
    `;
  } else {
    body = (p.logs.length ? p.logs : [{ day: S.day, text: '在暖阳微风中自然生长。' }]).slice().reverse().map(l => `<div class="sr"><span>第 ${l.day} 日</span><span>${l.text}</span></div>`).join('');
  }

  el.innerHTML = `
    <div class="sh-handle"></div>
    <div class="sh-head">
      <img class="sh-img" src="${ASSETS[speciesSpriteKey(sp, p.ph)]}" alt="${sp.name}" />
      <div style="flex:1;min-width:0;">
        <div class="sh-name">${sp.name} <span style="color:#f2d178;font-size:12px;">${'★'.repeat(p.stars)}</span></div>
        <div class="sh-latin">${sp.latin}</div>
      </div>
      <button class="xbtn" data-sa="close">×</button>
    </div>
    <div class="sh-tabs">
      <button class="stab ${V.sheetTab === 'growth' ? 'on' : ''}" data-st="growth">生长</button>
      <button class="stab ${V.sheetTab === 'care' ? 'on' : ''}" data-st="care">养护</button>
      <button class="stab ${V.sheetTab === 'log' ? 'on' : ''}" data-st="log">手记</button>
    </div>
    <div class="sh-body">${body}</div>
    <div class="sh-acts">
      <button class="act-b" data-sa="water">浇水</button>
      <button class="act-b" data-sa="fert">施肥</button>
      <button class="act-b" data-sa="prune">修剪</button>
      ${p.state === 'blooming' ? `<button class="act-b pri" data-sa="harvest">采收</button>` : ''}
      ${p.state === 'blooming' ? `<button class="act-b" data-sa="poll">授粉</button>` : ''}
      <button class="act-b" data-sa="photo">近景摄影</button>
    </div>
  `;
  el.querySelectorAll('[data-st]').forEach(b => (b as HTMLElement).onclick = () => { V.sheetTab = (b as HTMLElement).dataset.st as any; renderSheet(); });
  el.querySelectorAll('[data-sa]').forEach(b => (b as HTMLElement).onclick = () => {
    const a = (b as HTMLElement).dataset.sa!;
    if (a === 'close') { closeSheet(); return; }
    if (a === 'photo') { closeSheet(); cam.tx = p.x; cam.tz = p.z; cam.tzoom = 0.94; clampCam(); enterPhotoMode(); return; }
    if (a === 'acid' || a === 'alk') {
      if (a === 'acid' && S.res.acid <= 0) return toast('调酸剂不足', true);
      if (a === 'alk' && S.res.alk <= 0) return toast('调碱剂不足', true);
      if (a === 'acid') { S.res.acid--; p.ph = Math.max(5.4, +(p.ph - 0.9).toFixed(1)); }
      else { S.res.alk--; p.ph = Math.min(7.7, +(p.ph + 0.9).toFixed(1)); }
      rebuildPlotVisual(p); toast(`土壤调至 pH ${p.ph.toFixed(1)}`); save(); renderSheet(); return;
    }
    const r = a === 'water' ? waterPlot(p.id) : a === 'fert' ? fertPlot(p.id) : a === 'prune' ? prunePlot(p.id) : a === 'poll' ? pollPlot(p.id) : harvestPlot(p.id);
    toast(r[1], !r[0]); if (r[0]) { save(); renderTopHUD(); renderRightQuickOrbs(); renderSheet(); }
  });
}

// ===== Photo Mode =====
function enterPhotoMode() {
  V.photoMode = true; V.tool = null; V.selectedPlotId = null; closeSheet();
  document.getElementById('app')!.classList.add('photo-mode');
  const bar = document.getElementById('photo-bar')!;
  bar.classList.remove('hidden');
  bar.innerHTML = `<span style="font-size:12px;color:#f4e6c2;">近景取景（双指自由缩放移动）</span><button class="pbtn" id="p-snap">保存相片</button><button class="sbtn" id="p-exit">退出</button>`;
  document.getElementById('p-snap')!.onclick = () => {
    renderer.render(scene, camera);
    const a = document.createElement('a'); a.href = canvas.toDataURL('image/png'); a.download = `flora-atelier-day${S.day}.png`; a.click();
    toast('已保存庄园相片！');
  };
  document.getElementById('p-exit')!.onclick = () => {
    V.photoMode = false; document.getElementById('app')!.classList.remove('photo-mode');
    bar.classList.add('hidden');
  };
}

// ===== Modals (Map, Shop, Breed, Florist, Journal, Warehouse, Settings) =====
function openModal(m: NonNullable<typeof V.modal>) {
  closeSheet(); V.modal = m; V.timePopover = false; V.moreTray = false;
  document.getElementById('backdrop')!.classList.remove('hidden');
  renderModal();
}
function closeModal() {
  V.modal = null; document.getElementById('backdrop')!.classList.add('hidden');
  renderTopHUD(); renderRightQuickOrbs(); renderBottomUI();
}
document.getElementById('backdrop')!.addEventListener('click', e => { if ((e.target as HTMLElement).id === 'backdrop') closeModal(); });

function renderModal() {
  const m = document.getElementById('modal')!;
  const wrap = (title: string, html: string) => {
    m.innerHTML = `<div class="m-hd"><h2>${title}</h2><button class="xbtn" id="mc">×</button></div><div class="m-bd">${html}</div>`;
    document.getElementById('mc')!.onclick = closeModal;
  };

  if (V.modal === 'map') {
    const total = Object.keys(S.plots).length;
    const open = Object.values(S.plots).filter(p => isUnlocked(p.zoneId)).length;
    wrap('庄园全景地图', `
      <div style="font-size:12px;color:var(--sub);">全庄园共 <strong style="color:var(--gold)">${total}</strong> 块连续 3D 土地（已开放 ${open} 格）。点击区域快速移动镜头或扩建温室。</div>
      ${ZONES.map(z => {
        const unl = isUnlocked(z.id);
        const list = Object.values(S.plots).filter(p => p.zoneId === z.id);
        const planted = list.filter(p => Boolean(p.speciesId)).length;
        return `<div class="card ${unl ? 'ok' : ''}">
          <div style="display:flex;justify-content:space-between;align-items:center;">
            <div><strong>${z.name}</strong><div style="font-size:11px;color:var(--sub);">${z.sub}</div></div>
            <span class="tag">${unl ? '已开放' : `Lv.${z.lvl} 扩建`}</span>
          </div>
          <div style="font-size:11.5px;color:var(--sub);">${z.desc}</div>
          <div style="display:flex;justify-content:space-between;align-items:center;">
            <span style="font-size:11px;color:var(--gold);">${unl ? `在种 ${planted} / 总计 ${list.length} 格` : `需 ${z.coins}金 · ${z.wood}木 · ${z.stone}石`}</span>
            <div style="display:flex;gap:6px;">
              <button class="sbtn" data-tp="${z.id}">前往</button>
              ${unl ? '' : `<button class="pbtn" data-uz="${z.id}">立即扩建</button>`}
            </div>
          </div>
        </div>`;
      }).join('')}
    `);
    m.querySelectorAll('[data-tp]').forEach(b => (b as HTMLElement).onclick = () => {
      const z = ZONES.find(x => x.id === (b as HTMLElement).dataset.tp)!;
      cam.tx = z.cx; cam.tz = z.cz; cam.tzoom = 0.42; clampCam();
      closeModal(); toast(`镜头已移至「${z.name}」`);
    });
    m.querySelectorAll('[data-uz]').forEach(b => (b as HTMLElement).onclick = () => {
      const z = ZONES.find(x => x.id === (b as HTMLElement).dataset.uz)!;
      if (S.res.coins < z.coins || S.res.wood < z.wood || S.res.stone < z.stone) return toast('金币或建材不足', true);
      S.res.coins -= z.coins; S.res.wood -= z.wood; S.res.stone -= z.stone;
      S.unlocked.push(z.id); S.stats.unlock++; addExp(90);
      rebuildAllPlots(); playTone([440, 554, 659, 880], 'triangle', 0.22, 0.05);
      toast(`成功扩建「${z.name}」！`); save(); renderModal();
    });
  } else if (V.modal === 'shop') {
    wrap('种子与园艺商店', `
      <div style="display:flex;justify-content:space-between;font-size:12px;color:var(--sub);">
        <span>金币 <strong style="color:var(--gold)">${S.res.coins.toLocaleString()}</strong></span>
        <span>木 ${S.res.wood} · 石 ${S.res.stone} · 肥 ${S.res.fert}</span>
      </div>
      <div class="g2">${allSpecies().map(sp => `
        <div class="card">
          <div style="display:flex;align-items:center;gap:8px;"><img class="mini-im" src="${ASSETS[speciesSpriteKey(sp)]}" /><div><strong>${sp.name}</strong><div style="font-size:10.5px;color:var(--sub);">库存 ${S.seeds[sp.id] || 0}</div></div></div>
          <button class="pbtn" data-bs="${sp.id}">买 5 粒 · ${sp.seedPrice * 5}金</button>
        </div>`).join('')}
      </div>
      <div class="g2">
        <div class="card"><strong>有机花肥 ×5</strong><button class="sbtn" data-sup="fert">80 金币</button></div>
        <div class="card"><strong>木材×10 + 石块×10</strong><button class="sbtn" data-sup="mat">150 金币</button></div>
      </div>
    `);
    m.querySelectorAll('[data-bs]').forEach(b => (b as HTMLElement).onclick = () => {
      const sp = getSp((b as HTMLElement).dataset.bs!)!, cost = sp.seedPrice * 5;
      if (S.res.coins < cost) return toast('金币不足', true);
      S.res.coins -= cost; S.seeds[sp.id] = (S.seeds[sp.id] || 0) + 5;
      toast(`购入 ${sp.name} 种子 ×5`); save(); renderTopHUD(); renderModal();
    });
    m.querySelectorAll('[data-sup]').forEach(b => (b as HTMLElement).onclick = () => {
      if ((b as HTMLElement).dataset.sup === 'fert') {
        if (S.res.coins < 80) return toast('金币不足', true);
        S.res.coins -= 80; S.res.fert += 5; toast('购入有机花肥 ×5');
      } else {
        if (S.res.coins < 150) return toast('金币不足', true);
        S.res.coins -= 150; S.res.wood += 10; S.res.stone += 10; toast('购入木石建材各 ×10');
      }
      save(); renderTopHUD(); renderModal();
    });
  } else if (V.modal === 'breed') {
    const owned = allSpecies().filter(s => (S.harvested[s.id] || 0) > 0);
    const pA = getSp(V.breedA), pB = getSp(V.breedB);
    const prev = pA && pB && pA.id !== pB.id ? makeHybrid(pA, pB) : null;
    wrap('杂交育种实验室', `
      <div style="font-size:12px;color:var(--sub);">任选两种已采收花材进行杂交（80 金币，获赠 3 粒限定杂交种子）。</div>
      <div class="g2">
        <div class="slot">${pA ? `<img class="mini-im" src="${ASSETS[speciesSpriteKey(pA)]}" /><strong>${pA.name}</strong>` : '<span style="color:var(--sub)">亲本 A</span>'}</div>
        <div class="slot">${pB ? `<img class="mini-im" src="${ASSETS[speciesSpriteKey(pB)]}" /><strong>${pB.name}</strong>` : '<span style="color:var(--sub)">亲本 B</span>'}</div>
      </div>
      ${prev ? `<div class="card ok"><div style="display:flex;align-items:center;gap:10px;"><img class="mini-im" src="${ASSETS.pl_hybrid}" /><div><span class="tag">新品预览 · ${'★'.repeat(prev.rarity)}</span><div style="font-weight:700;color:var(--gold);">${prev.name}</div><div style="font-size:11px;color:var(--sub);">${prev.desc}</div></div></div><button class="pbtn" id="b-br">开始培育（各1枝 + 80金）</button></div>` : `<button class="pbtn" disabled>请选择两种不同亲本</button>`}
      <div class="g2">${owned.map(sp => `<button class="card ${(V.breedA === sp.id || V.breedB === sp.id) ? 'ok' : ''}" style="text-align:left" data-pp="${sp.id}"><div style="display:flex;align-items:center;gap:8px;"><img class="mini-im" src="${ASSETS[speciesSpriteKey(sp)]}" /><div><strong>${sp.name}</strong><div style="font-size:10.5px;color:var(--gold);">库存 ×${S.harvested[sp.id]}</div></div></div></button>`).join('')}</div>
    `);
    m.querySelectorAll('[data-pp]').forEach(b => (b as HTMLElement).onclick = () => {
      const id = (b as HTMLElement).dataset.pp!;
      if (V.breedA === id) V.breedA = null; else if (V.breedB === id) V.breedB = null;
      else if (!V.breedA) V.breedA = id; else V.breedB = id;
      renderModal();
    });
    const bb = document.getElementById('b-br');
    if (bb && prev && pA && pB) bb.onclick = () => {
      if (S.res.coins < 80) return toast('金币不足', true);
      S.harvested[pA.id]--; S.harvested[pB.id]--; S.res.coins -= 80;
      if (!S.hybrids.some((h: Species) => h.id === prev.id)) S.hybrids.push(prev);
      S.journal[prev.id] = { disc: true, day: S.day, count: 0, best: 1 };
      S.seeds[prev.id] = (S.seeds[prev.id] || 0) + 3;
      S.stats.breed++; addExp(48); V.breedA = null; V.breedB = null;
      playTone([440, 554, 659, 880], 'triangle', 0.22, 0.05);
      toast(`培育成功「${prev.name}」！获赠 3 粒杂交种子`); save(); renderTopHUD(); renderModal();
    };
  } else if (V.modal === 'florist') {
    const owned = allSpecies().filter(s => (S.harvested[s.id] || 0) > 0);
    wrap('花艺工坊与委托订单', `
      <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:8px;">${[0, 1, 2].map(i => { const sp = getSp(V.bqDraft[i] || null); return `<button class="slot" data-rmd="${i}">${sp ? `<img class="mini-im" src="${ASSETS[speciesSpriteKey(sp)]}" /><span style="font-size:10.5px;">${sp.name}</span>` : `<span style="color:var(--sub);font-size:11px;">花材 ${i + 1}</span>`}</button>`; }).join('')}</div>
      <button class="pbtn" id="b-crf" ${V.bqDraft.length < 3 ? 'disabled' : ''}>包扎花束（${V.bqDraft.length}/3 枝）</button>
      <div class="strip">${owned.map(sp => { const rem = (S.harvested[sp.id] || 0) - V.bqDraft.filter(x => x === sp.id).length; return `<button class="seed-item" data-ad="${sp.id}" ${rem <= 0 || V.bqDraft.length >= 3 ? 'disabled' : ''}><img src="${ASSETS[speciesSpriteKey(sp)]}" /><span class="si-n">${sp.name}</span><span class="si-c">剩 ${rem}</span></button>`; }).join('')}</div>
      <div style="font-weight:600;color:var(--gold);margin-top:4px;">庄园委托（成品花束：${S.bouquets.length}）</div>
      ${S.orders.map((o: any) => {
        const req = o.req.map((id: string) => getSp(id)?.name || id).join(' + ');
        const match = S.bouquets.find((b: any) => b.score >= o.minH && o.req.every((r: string) => b.ids.includes(r)));
        return `<div class="card"><div style="display:flex;justify-content:space-between;"><strong>${o.title}</strong><span class="tag">+${o.coins}金 +${o.petals}瓣</span></div><div style="font-size:11px;color:var(--sub);">${o.client} · 需求：${req}</div><button class="pbtn" data-fo="${o.id}" data-bq="${match?.uid || ''}" ${match ? '' : 'disabled'}>${match ? `交付「${match.name}」` : '请先包扎匹配花束'}</button></div>`;
      }).join('')}
    `);
    m.querySelectorAll('[data-ad]').forEach(b => (b as HTMLElement).onclick = () => { if (V.bqDraft.length < 3) { V.bqDraft.push((b as HTMLElement).dataset.ad!); renderModal(); } });
    m.querySelectorAll('[data-rmd]').forEach(b => (b as HTMLElement).onclick = () => { V.bqDraft.splice(Number((b as HTMLElement).dataset.rmd), 1); renderModal(); });
    document.getElementById('b-crf')!.onclick = () => {
      if (V.bqDraft.length !== 3) return;
      for (const id of V.bqDraft) S.harvested[id]--;
      const sps = V.bqDraft.map(id => getSp(id)!);
      const score = Math.min(100, 74 + new Set(V.bqDraft).size * 7);
      const val = Math.round(sps.reduce((a, s) => a + s.sellPrice, 0) * 1.6);
      S.bouquets.unshift({ uid: 'bq' + Date.now(), name: `${sps[0].name.slice(0, 2)}·田园花束`, ids: [...V.bqDraft], score, val });
      V.bqDraft = []; addExp(22); playTone([523, 659, 784], 'triangle', 0.14, 0.04);
      toast(`花束制作完成（契合度 ${score} 分）`); save(); renderModal();
    };
    m.querySelectorAll('[data-fo]').forEach(b => (b as HTMLElement).onclick = () => {
      const oi = S.orders.findIndex((x: any) => x.id === (b as HTMLElement).dataset.fo);
      const bi = S.bouquets.findIndex((x: any) => x.uid === (b as HTMLElement).dataset.bq);
      if (oi === -1 || bi === -1) return;
      const o = S.orders[oi]; S.bouquets.splice(bi, 1);
      S.res.coins += o.coins; S.res.petals += o.petals; S.stats.order++; addExp(o.exp);
      toast(`订单交付成功！+${o.coins}金 +${o.petals}瓣`); playTone([523, 659, 784, 1046], 'sine', 0.18, 0.045);
      save(); renderTopHUD(); renderModal();
    });
  } else if (V.modal === 'journal') {
    const list = allSpecies(), disc = list.filter(s => S.journal[s.id]?.disc).length;
    wrap('植物百科手记', `
      <div style="font-size:12px;color:var(--sub);">已收录 <strong style="color:var(--gold)">${disc} / ${list.length}</strong> 种花卉</div>
      <div class="g2">${list.map(sp => {
        const j = S.journal[sp.id];
        return `<div class="card" style="${j?.disc ? '' : 'opacity:0.45'}"><div style="display:flex;align-items:center;gap:8px;"><img class="mini-im" src="${ASSETS[speciesSpriteKey(sp)]}" /><div><strong>${j?.disc ? sp.name : '未发现'}</strong><div style="font-size:10px;color:var(--gold);font-style:italic;">${j?.disc ? sp.latin : '待培育收录'}</div></div></div><div style="font-size:10.5px;color:var(--sub);">${j?.disc ? sp.desc : '播种或杂交解锁'}</div></div>`;
      }).join('')}</div>
    `);
  } else if (V.modal === 'warehouse') {
    const hv = Object.entries(S.harvested).filter(([, n]) => (n as number) > 0);
    wrap('庄园背包与仓库', `
      <div class="sr"><span>基础建材</span><strong>木材 ${S.res.wood} · 石块 ${S.res.stone} · 花肥 ${S.res.fert}</strong></div>
      <div class="g2">${hv.map(([id, n]) => {
        const sp = getSp(id); if (!sp) return '';
        return `<div class="card"><div style="display:flex;align-items:center;gap:8px;"><img class="mini-im" src="${ASSETS[speciesSpriteKey(sp)]}" /><div><strong>${sp.name}</strong><div style="font-size:10.5px;color:var(--gold);">×${n}</div></div></div><button class="sbtn" data-sf="${id}">售出 1 枝 (+${sp.sellPrice}金)</button></div>`;
      }).join('') || '<div style="color:var(--sub)">暂无已采收花材</div>'}</div>
    `);
    m.querySelectorAll('[data-sf]').forEach(b => (b as HTMLElement).onclick = () => {
      const sp = getSp((b as HTMLElement).dataset.sf!)!;
      if (!sp || (S.harvested[sp.id] || 0) <= 0) return;
      S.harvested[sp.id]--; S.res.coins += sp.sellPrice;
      toast(`售出 ${sp.name} +${sp.sellPrice}金`); save(); renderTopHUD(); renderModal();
    });
  } else if (V.modal === 'settings') {
    wrap('操作指南与设置', `
      <div class="sr"><span>单指拖动</span><span>平移连续 3D 庄园</span></div>
      <div class="sr"><span>双指捏合 / 滚轮</span><span>66°远景 ↔ 45°中景 ↔ 22°近景无级切换</span></div>
      <div class="sr"><span>点击任意土地</span><span>按土地状态弹出清理 / 开垦 / 播种 / 养护</span></div>
      <div class="sr"><span>播种滑动多选</span><span>连续划过土地批量确认播种</span></div>
      <div class="sr"><span>长按植物</span><span>拉近镜头并展开植物养护半屏</span></div>
      <div style="display:flex;gap:8px;margin-top:6px;">
        <button class="sbtn" id="b-mu" style="flex:1">${muted ? '开启环境音效' : '静音'}</button>
        <button class="sbtn" id="b-rs" style="flex:1;color:#f3a8a2;">重置庄园存档</button>
      </div>
    `);
    document.getElementById('b-mu')!.onclick = () => { muted = !muted; renderModal(); };
    document.getElementById('b-rs')!.onclick = () => { localStorage.removeItem(SAVE_KEY); S = createFreshState(); rebuildAllPlots(); closeModal(); toast('庄园存档已重置'); };
  }
}

// ===== Time-of-Day & Weather Lighting =====
function applyTimeAtmosphere() {
  if (S.tod === 'morning') {
    sunLight.color.setHex(0xfff1dc); sunLight.intensity = 2.3; sunLight.position.set(32, 22, -12);
    hemiLight.color.setHex(0xd4e6f6); hemiLight.intensity = 1.2;
    (scene.fog as THREE.FogExp2).color.setHex(0xdbe4dc);
  } else if (S.tod === 'evening') {
    sunLight.color.setHex(0xc4b0d8); sunLight.intensity = 0.85; sunLight.position.set(-22, 24, -18);
    hemiLight.color.setHex(0x526586); hemiLight.intensity = 0.72;
    (scene.fog as THREE.FogExp2).color.setHex(0x364354);
  } else {
    sunLight.color.setHex(0xffe7c2); sunLight.intensity = S.weather === 'rain' ? 1.55 : 2.55; sunLight.position.set(28, 30, -16);
    hemiLight.color.setHex(S.weather === 'rain' ? 0x9cb0bd : 0xc8dcf0); hemiLight.intensity = 1.15;
    (scene.fog as THREE.FogExp2).color.setHex(S.weather === 'rain' ? 0xb5c0be : 0xd5dccb);
  }
  scene.background = (scene.fog as THREE.FogExp2).color;
}
applyTimeAtmosphere();

// Far-View-Only Floating Zone Badges (ZERO badges in Medium/Close view!)
function updateFarZoneLabels() {
  const host = document.getElementById('far-labels')!;
  if (cam.tier !== 'far' || V.photoMode || V.modal) {
    if (host.innerHTML) host.innerHTML = '';
    return;
  }
  const html = ZONES.map(z => {
    const scr = projectToScreen(z.cx, terrainHeight(z.cx, z.cz) + 1.4, z.cz);
    if (!scr.visible || scr.x < 56 || scr.x > window.innerWidth - 56 || scr.y < 110 || scr.y > window.innerHeight - 130) return '';
    const unl = isUnlocked(z.id);
    return `<div class="far-tag glass ${unl ? '' : 'lock'}" style="left:${scr.x}px;top:${scr.y}px;">${z.short}${unl ? '' : ' · 扩建'}</div>`;
  }).join('');
  host.innerHTML = html;
}

// ===== Resize & Main Loop =====
window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

let lastT = performance.now(), simAcc = 0;
function animate(now: number) {
  requestAnimationFrame(animate);
  const dt = Math.min(0.05, (now - lastT) / 1000);
  lastT = now;
  const t = now * 0.001;

  // Smooth camera damping
  cam.x += (cam.tx - cam.x) * Math.min(1, dt * 8.5);
  cam.z += (cam.tz - cam.z) * Math.min(1, dt * 8.5);
  cam.zoom += (cam.tzoom - cam.zoom) * Math.min(1, dt * 8.5);
  cam.yaw += (cam.tyaw - cam.yaw) * Math.min(1, dt * 8.5);
  cam.tier = getCamTier();
  updateCameraTransform();

  // Organic wind sway on plants & weeds
  for (let i = 0; i < swayRefs.length; i++) {
    const s = swayRefs[i];
    s.obj.rotation.z = Math.sin(t * 1.65 + s.phase) * s.amp;
  }

  // Drifting ambient cherry blossom petals
  for (const pt of ambientPetals) {
    pt.mesh.position.x += pt.vx * dt;
    pt.mesh.position.y += pt.vy * dt;
    pt.mesh.position.z += pt.vz * dt;
    pt.mesh.rotation.x += dt * 1.4;
    pt.mesh.rotation.z = Math.sin(t * 2 + pt.phase) * 0.8;
    if (pt.mesh.position.y < 0.2) {
      pt.mesh.position.set(cam.x + (Math.random() - 0.5) * 28, 7 + Math.random() * 5, cam.z + (Math.random() - 0.5) * 22);
    }
  }

  // Tactile 3D action particles
  for (let i = particles3D.length - 1; i >= 0; i--) {
    const p = particles3D[i];
    p.life += dt;
    if (p.life >= p.max) { scene.remove(p.mesh); particles3D.splice(i, 1); continue; }
    p.vy -= p.grav * dt;
    p.mesh.position.x += p.vx * dt;
    p.mesh.position.y += p.vy * dt;
    p.mesh.position.z += p.vz * dt;
    p.mesh.rotation.x += dt * 4;
    p.mesh.scale.setScalar(Math.max(0.01, (1 - p.life / p.max) * 0.85));
  }

  // Real-time independent plant growth & soil moisture simulation
  simAcc += dt;
  if (simAcc >= 0.45) {
    const step = simAcc * S.scale; simAcc = 0;
    let splatDirty = false;
    for (const p of Object.values(S.plots)) {
      if (p.state === 'wilderness' || p.built === 'path_cobble') continue;
      const oldM = p.moisture;
      p.moisture = S.weather === 'rain' ? Math.min(100, p.moisture + step * 1.4) : Math.max(15, p.moisture - step * (p.speciesId ? 0.18 : 0.05));
      if (Math.abs(oldM - p.moisture) > 1.5) splatDirty = true;
      if (!p.speciesId || p.state === 'blooming') continue;
      const sp = getSp(p.speciesId); if (!sp) continue;
      const z = ZONES.find(x => x.id === p.zoneId);
      const bedMult = (p.built === 'bed_wood' || p.built === 'bed_stone' || p.built === 'trellis_arch') ? 1.15 : 1.0;
      const rate = (p.moisture >= 48 ? 1.2 : 0.55) * (p.fert ? 1.55 : 1) * (1 + (z?.bonus || 0)) * bedMult;
      const prevState = p.state;
      p.prog = Math.min(1, p.prog + (step * rate) / sp.dur);
      p.state = p.prog >= 1 ? 'blooming' : p.prog >= 0.35 ? 'growing' : 'seedling';
      if (p.state !== prevState) rebuildPlotVisual(p);
    }
    if (splatDirty) updateSplatMap();
    if (V.sheetPlotId && V.sheetTab === 'growth') {
      const p = S.plots[V.sheetPlotId];
      const stEl = document.getElementById('sh-st'), moEl = document.getElementById('sh-mo');
      if (p && stEl) stEl.textContent = p.state === 'blooming' ? '盛花期 · 可采收' : p.state === 'growing' ? `生长期 · 孕蕾中 (${Math.round(p.prog * 100)}%)` : `幼苗期 (${Math.round(p.prog * 100)}%)`;
      if (p && moEl) moEl.textContent = `${Math.round(p.moisture)}% · pH ${p.ph.toFixed(1)}`;
    }
  }

  if (V.selectedPlotId) renderContextPill();
  updateFarZoneLabels();
  renderer.render(scene, camera);
}

// Verification hook
window.__real3d = {
  setCam: (x: number, z: number, zoom: number) => { cam.x = cam.tx = x; cam.z = cam.tz = z; cam.zoom = cam.tzoom = zoom; clampCam(); updateCameraTransform(); },
  selectPlot: (id: string) => { V.selectedPlotId = id; refreshGridOverlay(); renderContextPill(); },
  setTool, openSheet, openModal, clearWilderness, tillPlot, sowPlot, waterPlot, buildOnPlot,
  stats: () => ({
    totalPlots: Object.keys(S.plots).length,
    states: Object.values(S.plots).reduce((acc: any, p) => { acc[p.state] = (acc[p.state] || 0) + 1; return acc; }, {}),
  }),
};

renderTopHUD();
renderRightQuickOrbs();
renderBottomUI();
requestAnimationFrame(animate);
