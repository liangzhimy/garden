// 《花屿手记 · Flora Atelier》 Film-Grade Layered 2.5D Cinematic CG Engine

declare global {
  interface Window {
    __CINE_ASSETS__: Record<string, string>;
    __cine?: any;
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
  zoneId: string;
  quadId: string;
  r: number;
  c: number;
  u: number;
  v: number;
  corners: [number, number][];
  preTilled: boolean;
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
  center: [number, number];
  lvl: number;
  coins: number;
  wood: number;
  stone: number;
  bonus: number;
  gh?: boolean;
  quads: { id: string; rows: number; cols: number; preTilled: boolean; quad: [number, number][] }[];
}

const ASSET_KEYS = [
  'avatar', 'estate_base', 'pl_anemone', 'pl_anemone_v2', 'pl_cosmos', 'pl_cosmos_v2',
  'pl_growing', 'pl_hybrid', 'pl_hydrangea', 'pl_hydrangea_v2', 'pl_hydrangea_pink',
  'pl_hydrangea_pink_v2', 'pl_lavender', 'pl_lavender_v2', 'pl_lily', 'pl_lily_v2',
  'pl_rose', 'pl_rose_v2', 'pl_rose_v3', 'pl_rose_v4', 'pl_rose_v5',
  'pl_seedling', 'pl_sunflower', 'pl_sunflower_v2', 'pl_tulip', 'pl_tulip_v2', 'pl_weeds',
  'pr_bed_stone', 'pr_bed_wood', 'pr_fence_wood', 'pr_lantern', 'pr_trellis_arch',
  'tex_cleared', 'tex_cobble', 'tex_tilled',
] as const;
const ASSETS: Record<string, string> = window.__CINE_ASSETS__
  || Object.fromEntries(ASSET_KEYS.map(k => [k, `/assets/cine25d/${k}.webp`]));
const MAP_ASPECT = 1200 / 1140; // Original 8.5/10 estate with seamless southern meadow extension (~23% zoomed out!)

// Preload all pre-rendered CG WebP assets
const IMGS: Record<string, HTMLImageElement> = {};
for (const [k, src] of Object.entries(ASSETS)) {
  const im = new Image();
  im.src = src;
  IMGS[k] = im;
}

// ===== Botanical & Build Catalogs =====
const BASE_SPECIES: Species[] = [
  { id: 'rose', name: '朱丽叶月季', latin: 'Rosa × hybrida', cat: 'shrub', sun: '全日照', seasonTxt: '4–10月（多季）', dur: 32, seedPrice: 28, sellPrice: 78, rarity: 2, desc: '古典重瓣杏粉月季，暖阳下花瓣呈现柔和丝绒光泽。' },
  { id: 'hydrangea', name: '无尽夏绣球', latin: 'Hydrangea macrophylla', cat: 'shrub', sun: '半日照', seasonTxt: '6–9月（春夏）', dur: 30, seedPrice: 26, sellPrice: 72, rarity: 2, desc: '随土壤 pH 自然变色：微酸呈雾蓝，微碱呈暮粉。' },
  { id: 'lavender', name: '狭叶薰衣草', latin: 'Lavandula angustifolia', cat: 'perennial', sun: '全日照', seasonTxt: '5–9月（多季）', dur: 24, seedPrice: 18, sellPrice: 48, rarity: 1, desc: '蓝紫穗状花序随风轻摇，成片绽放散发普罗旺斯芬芳。' },
  { id: 'sunflower', name: '梵高向日葵', latin: 'Helianthus annuus', cat: 'annual', sun: '全日照', seasonTxt: '6–8月（夏季）', dur: 26, seedPrice: 20, sellPrice: 55, rarity: 1, desc: '温暖琥珀金花盘与深橄榄叶，点亮庄园明媚焦点。' },
  { id: 'tulip', name: '柔雾郁金香', latin: 'Tulipa gesneriana', cat: 'bulb', sun: '全日照', seasonTxt: '3–5月（春季）', dur: 22, seedPrice: 22, sellPrice: 58, rarity: 2, desc: '蜜桃与奶油渐层的优雅球根花，晨露下温润通透。' },
  { id: 'cosmos', name: '白樱百合波斯菊', latin: 'Cosmos & Lilium', cat: 'annual', sun: '全日照', seasonTxt: '5–10月（多季）', dur: 20, seedPrice: 16, sellPrice: 44, rarity: 1, desc: '象牙白与樱粉交织的浪漫田园花境，生长轻盈迅捷。' },
  { id: 'anemone', name: '墨蕊银莲花', latin: 'Anemone coronaria', cat: 'bulb', sun: '半日照', seasonTxt: '春秋冬季', dur: 38, seedPrice: 36, sellPrice: 94, rarity: 3, desc: '丝绒象牙花瓣包裹深蓝墨蕊，高级花艺中的主角花材。' },
  { id: 'lily', name: '晨露铃兰', latin: 'Convallaria majalis', cat: 'perennial', sun: '散射光', seasonTxt: '4–6月（春季）', dur: 42, seedPrice: 44, sellPrice: 116, rarity: 3, desc: '垂挂如风铃的洁白小花，喜树荫与玻璃温室的柔和光线。' },
];

const BUILD_CATALOG: { id: BuiltKind; name: string; imgKey: string; cat: 'farm' | 'decor'; coins: number; wood: number; stone: number; desc: string }[] = [
  { id: 'bed_stone', name: '石砌花坛', imgKey: 'pr_bed_stone', cat: 'farm', coins: 120, wood: 0, stone: 5, desc: '苔藓乡村青石花台，落地自动整地并加速 +15%。' },
  { id: 'trellis_arch', name: '月季花架', imgKey: 'pr_trellis_arch', cat: 'farm', coins: 150, wood: 5, stone: 1, desc: '木质人字攀援花架，为花田增添立体层次与 +15% 增速。' },
  { id: 'bed_wood', name: '木质花箱', imgKey: 'pr_bed_wood', cat: 'farm', coins: 90, wood: 4, stone: 0, desc: '温润雪松矮木花箱，可点缀在任意草坪与庭院。' },
  { id: 'fence_wood', name: '木质围栏', imgKey: 'pr_fence_wood', cat: 'decor', coins: 35, wood: 2, stone: 0, desc: '自然风化乡村矮栏，自由围合花田并可随时拆除。' },
  { id: 'path_cobble', name: '青石小径', imgKey: 'tex_cobble', cat: 'decor', coins: 30, wood: 0, stone: 2, desc: '纤窄苔藓石板小路，与自然草地柔和衔接。' },
  { id: 'lantern', name: '暖光庭灯', imgKey: 'pr_lantern', cat: 'decor', coins: 80, wood: 1, stone: 2, desc: '复古黑铁庭院路灯，暖阳与夜色下散发琥珀柔光。' },
];

// Sub-pixel aligned bilinear quads strictly inside the timber frames & sunlit meadows of our original 8.5/10 estate (1200x1140)
const ZONES: ZoneDef[] = [
  {
    id: 'zone_main', name: '中央主花田', short: '中央主花田', sub: '40格已翻耕木框沃土花床',
    desc: '石径东侧最宽阔的木框沃土主床与向阳条床，土壤肥沃松软，适合大面积打造绣球、月季与向日葵花海。',
    center: [0.605, 0.430], lvl: 1, coins: 0, wood: 0, stone: 0, bonus: 0.05,
    quads: [
      { id: 'bed_center', rows: 5, cols: 6, preTilled: true, quad: [[0.474, 0.351], [0.671, 0.351], [0.706, 0.506], [0.461, 0.506]] },
      { id: 'bed_east_strip', rows: 5, cols: 2, preTilled: true, quad: [[0.680, 0.351], [0.748, 0.351], [0.796, 0.506], [0.715, 0.506]] },
    ],
  },
  {
    id: 'zone_left', name: '西径长条花床', short: '西径花床', sub: '24格石径旁双列木框花床',
    desc: '紧邻石屋小径与暖光路灯的两列狭长花床，最适合种植多形态月季与普罗旺斯薰衣草。',
    center: [0.295, 0.502], lvl: 1, coins: 0, wood: 0, stone: 0, bonus: 0.08,
    quads: [
      { id: 'bed_left_outer', rows: 6, cols: 2, preTilled: true, quad: [[0.276, 0.350], [0.331, 0.350], [0.264, 0.656], [0.180, 0.656]] },
      { id: 'bed_left_inner', rows: 6, cols: 2, preTilled: true, quad: [[0.339, 0.350], [0.404, 0.350], [0.362, 0.656], [0.273, 0.656]] },
    ],
  },
  {
    id: 'zone_gh_yard', name: '温室门前花床', short: '温室前床', sub: '10格暖阳迎宾花床',
    desc: '维多利亚玻璃温室正前方的向阳小花床，采光绝佳，适合珍稀球根与杂交花种。',
    center: [0.722, 0.278], lvl: 1, coins: 0, wood: 0, stone: 0, bonus: 0.12,
    quads: [
      { id: 'bed_gh_front', rows: 2, cols: 5, preTilled: true, quad: [[0.622, 0.258], [0.814, 0.258], [0.829, 0.298], [0.627, 0.298]] },
    ],
  },
  {
    id: 'zone_meadow_south', name: '南侧向阳草坪', short: '南侧草坪', sub: '37格篱笆内外自由开垦草坪',
    desc: '中央花床与木质手推车周围，以及栅栏外辽阔的向阳草坪，可连片自由清理翻土扩种或建造花坛。',
    center: [0.660, 0.720], lvl: 1, coins: 0, wood: 0, stone: 0, bonus: 0.06,
    quads: [
      { id: 'meadow_south', rows: 3, cols: 5, preTilled: false, quad: [[0.525, 0.522], [0.865, 0.522], [0.920, 0.642], [0.465, 0.658]] },
      { id: 'meadow_outer_se', rows: 3, cols: 5, preTilled: false, quad: [[0.452, 0.782], [0.955, 0.782], [0.968, 0.956], [0.445, 0.956]] },
      { id: 'meadow_outer_sw', rows: 3, cols: 3, preTilled: false, quad: [[0.035, 0.782], [0.355, 0.782], [0.345, 0.956], [0.025, 0.956]] },
    ],
  },
  {
    id: 'zone_meadow_west', name: '西翼樱树草甸', short: '樱树草甸', sub: '20格樱树林荫自由开垦区',
    desc: '盛开粉樱树荫下的自然野花草坡，氛围静谧润泽，特别适合铃兰、银莲花与野趣花境。',
    center: [0.130, 0.490], lvl: 1, coins: 0, wood: 0, stone: 0, bonus: 0.10,
    quads: [
      { id: 'meadow_west', rows: 5, cols: 4, preTilled: false, quad: [[0.018, 0.342], [0.252, 0.342], [0.158, 0.646], [0.014, 0.646]] },
    ],
  },
  {
    id: 'zone_meadow_east', name: '东侧微风坡地', short: '东侧坡地', sub: '20格开阔向阳自然草坡',
    desc: '庄园东侧辽阔的无围栏向阳坡地，可连片自由开垦或建造石砌花坛、攀援花架。',
    center: [0.885, 0.465], lvl: 1, coins: 0, wood: 0, stone: 0, bonus: 0.08,
    quads: [
      { id: 'meadow_east', rows: 5, cols: 4, preTilled: false, quad: [[0.768, 0.314], [0.976, 0.314], [0.986, 0.618], [0.818, 0.618]] },
    ],
  },
  {
    id: 'zone_gh', name: '阳光玻璃温室', short: '玻璃温室', sub: '12格四季恒温 · 生长 +35%（扩建）',
    desc: '复古金属框架与通透玻璃暖房，无视寒冬并加速 35% 生长，杂交新品的专属温室。',
    center: [0.700, 0.202], lvl: 2, coins: 1200, wood: 14, stone: 10, bonus: 0.35, gh: true,
    quads: [
      { id: 'bed_gh_in', rows: 3, cols: 4, preTilled: true, quad: [[0.610, 0.166], [0.788, 0.166], [0.796, 0.238], [0.608, 0.238]] },
    ],
  },
];

function zonePlotCount(z: ZoneDef) {
  return z.quads.reduce((s, q) => s + q.rows * q.cols, 0);
}

function bilerp(q: [number, number][], s: number, t: number): [number, number] {
  const [tl, tr, br, bl] = q;
  const tx = tl[0] + (tr[0] - tl[0]) * s, ty = tl[1] + (tr[1] - tl[1]) * s;
  const bx = bl[0] + (br[0] - bl[0]) * s, by = bl[1] + (br[1] - bl[1]) * s;
  return [tx + (bx - tx) * t, ty + (by - ty) * t];
}
function pointInQuad(px: number, py: number, pts: [number, number][]) {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const xi = pts[i][0], yi = pts[i][1], xj = pts[j][0], yj = pts[j][1];
    if (((yi > py) !== (yj > py)) && (px < ((xj - xi) * (py - yi)) / (yj - yi + 1e-9) + xi)) inside = !inside;
  }
  return inside;
}
function hash2(a: number, b: number, salt = 0) {
  const n = Math.sin(a * 127.1 + b * 311.7 + salt * 74.7) * 43758.5453123;
  return n - Math.floor(n);
}

// ===== Web Audio Natural Foley =====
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
function playNoise(dur = 0.12, freq = 700, vol = 0.04) {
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

// Gentle procedural garden ambience (soft breathing wind + occasional distant songbird chirp)
let ambientStarted = false;
let ambientGain: GainNode | null = null;
function ensureAmbientAudio() {
  if (ambientStarted || muted) return;
  const ac = getAudio(); if (!ac) return;
  ambientStarted = true;
  try {
    // Soft pink-ish breeze loop (2s buffer)
    const len = ac.sampleRate * 2;
    const buf = ac.createBuffer(1, len, ac.sampleRate);
    const d = buf.getChannelData(0);
    let b0 = 0, b1 = 0, b2 = 0;
    for (let i = 0; i < len; i++) {
      const w = Math.random() * 2 - 1;
      b0 = 0.997 * b0 + w * 0.029;
      b1 = 0.985 * b1 + w * 0.032;
      b2 = 0.950 * b2 + w * 0.048;
      d[i] = (b0 + b1 + b2) * 0.18;
    }
    const src = ac.createBufferSource(); src.buffer = buf; src.loop = true;
    const lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 340;
    const g = ac.createGain(); g.gain.value = 0.028;
    ambientGain = g;
    src.connect(lp).connect(g).connect(ac.destination);
    src.start();

    // Subtle distant songbird chirp every 8–14 seconds
    const scheduleBird = () => {
      window.setTimeout(() => {
        if (!muted && audioCtx && audioCtx.state === 'running' && S.tod !== 'evening') {
          const now = audioCtx.currentTime;
          const baseF = 2400 + Math.random() * 700;
          [0, 0.11].forEach((dt, i) => {
            const o = audioCtx!.createOscillator();
            const bg = audioCtx!.createGain();
            o.type = 'sine';
            o.frequency.setValueAtTime(baseF + i * 260, now + dt);
            o.frequency.exponentialRampToValueAtTime(baseF + 520 + i * 180, now + dt + 0.06);
            o.frequency.exponentialRampToValueAtTime(baseF - 120, now + dt + 0.10);
            bg.gain.setValueAtTime(0.0001, now + dt);
            bg.gain.linearRampToValueAtTime(0.014, now + dt + 0.025);
            bg.gain.exponentialRampToValueAtTime(0.0001, now + dt + 0.11);
            o.connect(bg).connect(audioCtx!.destination);
            o.start(now + dt); o.stop(now + dt + 0.12);
          });
        }
        scheduleBird();
      }, 8000 + Math.random() * 6000);
    };
    scheduleBird();
  } catch {}
}
function syncAmbientMute() {
  if (ambientGain && audioCtx) {
    ambientGain.gain.setTargetAtTime(muted ? 0 : 0.028, audioCtx.currentTime, 0.2);
  }
}

// ===== Game State & Persistence =====
const SAVE_KEY = 'flora_atelier_cine25d_v1';
function createFreshState() {
  const plots: Record<string, PlotCell> = {};
  for (const z of ZONES) {
    for (const q of z.quads) {
      for (let r = 0; r < q.rows; r++) {
        for (let c = 0; c < q.cols; c++) {
          // Leave the meadow cells directly under the painted wooden wheelbarrow untouched
          if (q.id === 'meadow_south' && (r === 1 || r === 2) && c === 2) continue;
          const id = `${q.id}_${r}_${c}`;
          const center = bilerp(q.quad, (c + 0.5) / q.cols, (r + 0.5) / q.rows);
          const corners: [number, number][] = [
            bilerp(q.quad, c / q.cols, r / q.rows),
            bilerp(q.quad, (c + 1) / q.cols, r / q.rows),
            bilerp(q.quad, (c + 1) / q.cols, (r + 1) / q.rows),
            bilerp(q.quad, c / q.cols, (r + 1) / q.rows),
          ];
          plots[id] = {
            id, zoneId: z.id, quadId: q.id, r, c,
            u: center[0], v: center[1], corners,
            preTilled: q.preTilled,
            state: q.preTilled ? 'tilled' : 'wilderness',
            speciesId: null, prog: 0, dayPlanted: 0,
            moisture: q.preTilled ? 64 : 46, ph: 6.8, health: 100,
            fert: false, pruned: false, poll: false, stars: 1,
            built: null, builtRot: 0, logs: [],
          };
        }
      }
    }
  }

  // Natural airy starter garden on the beloved 8.5/10 estate — 5 varied rose morphologies, breathable spacing & abundant open farmland!
  const starters: [string, string, LandState, number, number][] = [
    // Left Outer Bed: Breezy lavender & ivory cosmos
    ['bed_left_outer_0_0', 'lavender', 'blooming', 1, 7.0],
    ['bed_left_outer_0_1', 'lavender', 'blooming', 1, 7.0],
    ['bed_left_outer_1_0', 'lavender', 'blooming', 1, 7.0],
    ['bed_left_outer_1_1', 'cosmos', 'blooming', 1, 6.8],
    ['bed_left_outer_2_0', 'lavender', 'blooming', 1, 7.0],
    ['bed_left_outer_2_1', 'cosmos', 'blooming', 1, 6.8],
    ['bed_left_outer_3_0', 'cosmos', 'growing', 0.62, 6.8],
    // Left Inner Bed: Organic staggered multi-variant Juliet Roses (5 distinct morphologies + buds & breathing pockets!)
    ['bed_left_inner_0_0', 'rose', 'blooming', 1, 6.8],
    ['bed_left_inner_0_1', 'rose', 'blooming', 1, 6.8],
    ['bed_left_inner_1_0', 'rose', 'blooming', 1, 6.8],
    ['bed_left_inner_1_1', 'cosmos', 'blooming', 1, 6.8],
    ['bed_left_inner_2_0', 'rose', 'blooming', 1, 6.8],
    ['bed_left_inner_2_1', 'rose', 'growing', 0.68, 6.8],
    ['bed_left_inner_3_0', 'rose', 'blooming', 1, 6.8],
    ['bed_left_inner_3_1', 'rose', 'blooming', 1, 6.8],
    ['bed_left_inner_4_0', 'rose', 'growing', 0.54, 6.8],
    ['bed_left_inner_4_1', 'rose', 'blooming', 1, 6.8],
    ['bed_left_inner_5_0', 'rose', 'seedling', 0.22, 6.8],

    // Center Main Bed (5x6): Natural cottage-garden mix in rows 0-2 + generous open plowed soil in rows 3-4!
    ['bed_center_0_0', 'hydrangea', 'blooming', 1, 5.7],
    ['bed_center_0_1', 'hydrangea', 'blooming', 1, 7.3],
    ['bed_center_0_2', 'lavender', 'blooming', 1, 6.8],
    ['bed_center_0_3', 'hydrangea', 'blooming', 1, 5.8],
    ['bed_center_0_4', 'lavender', 'blooming', 1, 6.8],
    ['bed_center_0_5', 'hydrangea', 'blooming', 1, 5.7],
    ['bed_center_1_0', 'anemone', 'blooming', 1, 6.8],
    ['bed_center_1_1', 'rose', 'blooming', 1, 6.8],
    ['bed_center_1_2', 'tulip', 'blooming', 1, 6.8],
    ['bed_center_1_3', 'rose', 'blooming', 1, 6.8],
    ['bed_center_1_4', 'cosmos', 'blooming', 1, 6.8],
    ['bed_center_1_5', 'lily', 'blooming', 1, 6.8],
    ['bed_center_2_0', 'hydrangea', 'growing', 0.64, 5.8],
    ['bed_center_2_1', 'tulip', 'blooming', 1, 6.8],
    ['bed_center_2_2', 'cosmos', 'blooming', 1, 6.8],
    ['bed_center_2_3', 'tulip', 'seedling', 0.22, 6.8],
    ['bed_center_2_4', 'rose', 'growing', 0.56, 6.8],
    ['bed_center_2_5', 'anemone', 'seedling', 0.18, 6.8],

    // East Furrowed Strip: Sunlit golden sunflowers + open plowed furrows below
    ['bed_east_strip_0_0', 'sunflower', 'blooming', 1, 6.8],
    ['bed_east_strip_0_1', 'sunflower', 'blooming', 1, 6.8],
    ['bed_east_strip_1_0', 'sunflower', 'blooming', 1, 6.8],
    ['bed_east_strip_1_1', 'tulip', 'blooming', 1, 6.8],
    ['bed_east_strip_2_0', 'sunflower', 'growing', 0.60, 6.8],
  ];
  for (const [pid, sid, st, pr, ph] of starters) {
    const p = plots[pid];
    if (p) {
      Object.assign(p, {
        state: st, speciesId: sid, prog: pr, ph,
        moisture: 74, dayPlanted: 12, stars: st === 'blooming' ? 2 : 1,
        logs: [{ day: 12, text: '在暖阳庄园花床扎根生长。' }],
      });
    }
  }
  const journal: Record<string, { disc: boolean; day: number; count: number; best: number }> = {};
  for (const s of BASE_SPECIES) {
    const has = starters.some(x => x[1] === s.id);
    journal[s.id] = { disc: has, day: has ? 12 : 0, count: 0, best: has ? 2 : 1 };
  }

  return {
    layoutVer: 4,
    day: 14, season: 'spring' as 'spring' | 'summer' | 'autumn' | 'winter',
    weather: 'sunny' as 'sunny' | 'rain',
    tod: 'golden' as 'morning' | 'noon' | 'golden' | 'evening',
    scale: 1,
    res: { coins: 128460, petals: 120, wood: 48, stone: 42, fert: 22, acid: 6, alk: 6, level: 12, exp: 84 },
    unlocked: ['zone_main', 'zone_left', 'zone_gh_yard', 'zone_meadow_south', 'zone_meadow_west', 'zone_meadow_east'],
    plots,
    seeds: { rose: 18, hydrangea: 16, lavender: 20, sunflower: 16, tulip: 18, cosmos: 22, anemone: 10, lily: 10 } as Record<string, number>,
    harvested: { rose: 4, hydrangea: 3, lavender: 4, sunflower: 2, tulip: 2 } as Record<string, number>,
    bouquets: [] as { uid: string; name: string; ids: string[]; score: number; val: number }[],
    orders: [
      { id: 'o1', client: '林晚 · 咖啡馆主理人', title: '窗边晴日花束', req: ['hydrangea', 'rose'], minH: 70, coins: 320, petals: 18, exp: 75 },
      { id: 'o2', client: '苏哲 · 植物插画师', title: '紫色田园写生束', req: ['lavender', 'rose'], minH: 68, coins: 280, petals: 15, exp: 65 },
      { id: 'o3', client: '安娜夫人 · 庄园茶会', title: '盛夏向阳礼束', req: ['sunflower', 'tulip'], minH: 72, coins: 360, petals: 22, exp: 85 },
    ],
    quests: [
      { id: 'q1', title: '种植3种花卉', m: 'sow', t: 3, coins: 220, petals: 18, exp: 70, done: false },
      { id: 'q2', title: '清理并开垦草坪', m: 'till', t: 4, coins: 180, petals: 15, exp: 60, done: false },
      { id: 'q3', title: '自由建造花坛/花架', m: 'build', t: 2, coins: 300, petals: 25, exp: 100, done: false },
      { id: 'q4', title: '培育杂交新品种', m: 'breed', t: 1, coins: 460, petals: 38, exp: 150, done: false },
      { id: 'q5', title: '扩建阳光玻璃温室', m: 'unlock', t: 1, coins: 800, petals: 60, exp: 240, done: false },
    ],
    hybrids: [] as Species[],
    journal,
    stats: { clear: 0, till: 0, sow: 0, water: 0, harvest: 0, breed: 0, order: 0, build: 0, unlock: 0 } as Record<string, number>,
  };
}

let S: ReturnType<typeof createFreshState> = (() => {
  const fresh = createFreshState();
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (raw) {
      const p = JSON.parse(raw);
      if (p && p.plots && p.layoutVer === 4 && p.plots['bed_left_inner_0_0']?.corners) {
        return p as ReturnType<typeof createFreshState>;
      }
      // Seamless migration from earlier v1/v2 saves: preserve ALL resources, seeds, harvests, hybrids, quests, stats & matching planted plots!
      if (p && p.res && p.seeds) {
        Object.assign(fresh, {
          day: p.day ?? fresh.day,
          season: p.season ?? fresh.season,
          weather: p.weather ?? fresh.weather,
          tod: p.tod ?? fresh.tod,
          res: { ...fresh.res, ...p.res },
          unlocked: Array.isArray(p.unlocked) ? p.unlocked : fresh.unlocked,
          seeds: { ...fresh.seeds, ...p.seeds },
          harvested: { ...fresh.harvested, ...p.harvested },
          bouquets: Array.isArray(p.bouquets) ? p.bouquets : fresh.bouquets,
          hybrids: Array.isArray(p.hybrids) ? p.hybrids : fresh.hybrids,
          journal: { ...fresh.journal, ...(p.journal || {}) },
          quests: Array.isArray(p.quests) ? p.quests : fresh.quests,
          stats: { ...fresh.stats, ...(p.stats || {}) },
        });
        if (p.plots) {
          for (const [id, oldPlot] of Object.entries<any>(p.plots)) {
            if (fresh.plots[id] && oldPlot?.speciesId) {
              Object.assign(fresh.plots[id], {
                state: oldPlot.state, speciesId: oldPlot.speciesId, prog: oldPlot.prog,
                moisture: oldPlot.moisture, ph: oldPlot.ph, health: oldPlot.health,
                fert: oldPlot.fert, pruned: oldPlot.pruned, poll: oldPlot.poll, stars: oldPlot.stars,
              });
            }
          }
        }
        return fresh;
      }
    }
  } catch {}
  return fresh;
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

// Multi-variant morphological CG sprite pools (3-5 natural variations per species!)
const VARIANT_POOLS: Record<string, string[]> = {
  rose: ['pl_rose', 'pl_rose_v2', 'pl_rose_v3', 'pl_rose_v4', 'pl_rose_v5'],
  hydrangea_blue: ['pl_hydrangea', 'pl_hydrangea_v2'],
  hydrangea_pink: ['pl_hydrangea_pink', 'pl_hydrangea_pink_v2'],
  lavender: ['pl_lavender', 'pl_lavender_v2'],
  sunflower: ['pl_sunflower', 'pl_sunflower_v2'],
  tulip: ['pl_tulip', 'pl_tulip_v2'],
  cosmos: ['pl_cosmos', 'pl_cosmos_v2'],
  anemone: ['pl_anemone', 'pl_anemone_v2'],
  lily: ['pl_lily', 'pl_lily_v2'],
};

function speciesSpriteKey(sp: Species | null, ph = 6.8, variantSeed?: number): string {
  if (!sp) return 'pl_seedling';
  if (sp.isHybrid) return 'pl_hybrid';
  const poolKey = sp.id === 'hydrangea' ? (ph > 6.9 ? 'hydrangea_pink' : 'hydrangea_blue') : sp.id;
  const pool = VARIANT_POOLS[poolKey];
  if (!pool || pool.length === 0) return 'pl_' + sp.id;
  if (variantSeed === undefined) return pool[0];
  const idx = Math.abs(Math.floor(variantSeed * pool.length)) % pool.length;
  return pool[idx];
}

function makeHybrid(a: Species, b: Species): Species {
  const key = [a.id, b.id].sort().join('__');
  const named: Record<string, { name: string; latin: string; price: number; desc: string }> = {
    'hydrangea__rose': { name: '星雾绯红绣球', latin: "Hydrangea × 'Starlight Mist'", price: 178, desc: '绣球球形与月季绯粉渐层交融，暖阳下宛如落霞星雾。' },
    'rose__sunflower': { name: '落日琥珀月季', latin: "Rosa × 'Amber Sunset'", price: 152, desc: '向日葵琥珀金光融入古典月季花瓣，温润沉静。' },
    'lavender__lily': { name: '月影银铃穗', latin: "Lavandula × 'Lunar Bell'", price: 192, desc: '银白铃状小花缀满花穗，柔和散发晚风香气。' },
  };
  const n = named[key];
  if (n) return { id: `hyb_${key}`, name: n.name, latin: n.latin, cat: 'hybrid', sun: a.sun, seasonTxt: '多季常开', dur: 30, seedPrice: Math.round(n.price * 0.45), sellPrice: n.price, rarity: 4, desc: n.desc, isHybrid: true };
  const price = Math.round((a.sellPrice + b.sellPrice) * 1.15);
  return { id: `hyb_${key}`, name: `${a.name.slice(0, 2)}雾影${b.name.slice(-2)}`, latin: `${a.latin.split(' ')[0]} × ${b.latin.split(' ')[0].toLowerCase()}`, cat: 'hybrid', sun: a.sun, seasonTxt: '多季杂交', dur: 28, seedPrice: Math.round(price * 0.45), sellPrice: price, rarity: 3, desc: `由「${a.name}」与「${b.name}」杂交培育的限定双色新品。`, isHybrid: true };
}

// ===== UI & Camera State =====
const V = {
  mainTab: 'plant' as 'plant' | 'build' | 'breed' | 'florist',
  tool: null as null | 'sow' | 'water' | 'fertilize' | 'prune' | 'harvest' | 'clear_till' | 'build' | 'demolish',
  seedId: 'rose',
  buildId: 'bed_stone' as BuiltKind,
  buildRot: 0,
  selectedPlotId: null as string | null,
  hoveredPlotId: null as string | null,
  sheetPlotId: null as string | null,
  sheetTab: 'growth' as 'growth' | 'care' | 'log',
  batchIds: new Set<string>(),
  questExpanded: false,
  timePopover: false,
  morePopover: false,
  photoMode: false,
  modal: null as null | 'map' | 'shop' | 'breed' | 'florist' | 'journal' | 'warehouse' | 'settings',
  breedA: null as string | null,
  breedB: null as string | null,
  bqDraft: [] as string[],
};

// Default camera framed ~23% further back on the original 8.5/10 estate: cottage & glasshouse grace upper ~23%, vast flowerbeds & meadows fill ~77%!
const cam = { u: 0.545, v: 0.500, tu: 0.545, tv: 0.500, zoom: 0.0, tzoom: 0.0 };
const canvas = document.getElementById('stage') as HTMLCanvasElement;
const ctx = canvas.getContext('2d')!;
let W = window.innerWidth, H = window.innerHeight, DPR = 1;

function resize() {
  W = window.innerWidth; H = window.innerHeight;
  DPR = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.round(W * DPR);
  canvas.height = Math.round(H * DPR);
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
}
window.addEventListener('resize', resize);
resize();

function getMapDims(z = cam.zoom) {
  // At zoom=0 (default): full 1:1 panoramic estate vertically, ~2.16x horizontal pan, buildings compact at top ~22%!
  // At zoom=1.0 (Close macro): ~3.1x crisp petal-level macro!
  const baseH = Math.max(H * 1.0, (W / MAP_ASPECT) * 1.0);
  const mh = baseH * (1.0 + Math.pow(z, 1.12) * 2.1);
  return { mw: mh * MAP_ASPECT, mh };
}
function uvToScreen(u: number, v: number) {
  const { mw, mh } = getMapDims();
  return { x: W * 0.5 + (u - cam.u) * mw, y: H * 0.5 + (v - cam.v) * mh };
}
function screenToUv(sx: number, sy: number) {
  const { mw, mh } = getMapDims();
  return { u: cam.u + (sx - W * 0.5) / mw, v: cam.v + (sy - H * 0.5) / mh };
}
function clampCam() {
  const { mw, mh } = getMapDims();
  const halfU = Math.min(0.495, (W * 0.5) / mw);
  const halfV = Math.min(0.495, (H * 0.5) / mh);
  cam.tu = Math.max(halfU, Math.min(1 - halfU, cam.tu));
  cam.tv = Math.max(halfV, Math.min(1 - halfV, cam.tv));
  cam.tzoom = Math.max(0, Math.min(1, cam.tzoom));
}

// ===== Pre-Baked Organic Feathered Ground Patch Canvas (Soft Crumbled Dirt Edges!) =====
function makeFeatheredPatch(imgKey: string): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = 160; c.height = 160;
  const g = c.getContext('2d')!;
  const im = IMGS[imgKey];
  if (im && im.complete && im.naturalWidth > 0) {
    g.drawImage(im, 0, 0, 160, 160);
  } else {
    g.fillStyle = imgKey === 'tex_tilled' ? '#4a3220' : imgKey === 'tex_cleared' ? '#7a5a3a' : '#857d6e';
    g.fillRect(0, 0, 160, 160);
  }
  // Apply soft organic irregular radial feather mask so soil blends seamlessly into natural meadow grass!
  g.globalCompositeOperation = 'destination-in';
  const rad = g.createRadialGradient(80, 80, 34, 80, 80, 78);
  rad.addColorStop(0, 'rgba(0,0,0,1)');
  rad.addColorStop(0.68, 'rgba(0,0,0,0.92)');
  rad.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = rad;
  g.fillRect(0, 0, 160, 160);
  return c;
}
const featheredCache: Record<string, HTMLCanvasElement> = {};
function getFeatheredSoil(key: 'tex_cleared' | 'tex_tilled' | 'tex_cobble'): HTMLCanvasElement | null {
  const im = IMGS[key];
  if (!im || !im.complete || im.naturalWidth === 0) return null;
  if (!featheredCache[key]) featheredCache[key] = makeFeatheredPatch(key);
  return featheredCache[key];
}

// ===== Living World Animations (P0: Sow/Sprout, Water Ripple, Harvest Flight | P1: Tree Sway, Glasshouse Sheen, Insects | P2: Smoke & Light) =====
interface ActionParticle { u: number; v: number; vu: number; vv: number; g: number; life: number; max: number; color: string; r: number; kind: 'dot' | 'drop' | 'petal' | 'seed'; }
interface SproutAnim { t: number; dur: number; u: number; v: number; }
interface WaterAnim { t: number; dur: number; u: number; v: number; }
interface HarvestFloat { u: number; v: number; imgKey: string; label: string; t: number; dur: number; }

const actionParts: ActionParticle[] = [];
const sproutAnims = new Map<string, SproutAnim>();
const waterAnims = new Map<string, WaterAnim>();
const harvestFloats: HarvestFloat[] = [];

const smokePuffs = Array.from({ length: 14 }, (_, i) => ({ phase: i / 14, drift: (Math.random() - 0.5) * 0.014 }));
const cherryPetals = Array.from({ length: 22 }, () => ({
  x: Math.random() * 900, y: Math.random() * 900,
  vx: 10 + Math.random() * 14, vy: 11 + Math.random() * 15,
  s: 2.8 + Math.random() * 2.4, a: Math.random() * 6.28,
}));
const sunMotes = Array.from({ length: 18 }, () => ({ x: Math.random(), y: 0.1 + Math.random() * 0.8, p: Math.random() * 6.28, s: 1.3 + Math.random() * 1.8 }));

// Delicate painterly butterflies & golden honeybees visiting the blooming flowerbeds!
const butterflies = [
  { u: 0.56, v: 0.40, tu: 0.34, tv: 0.48, wing: 0, pause: 0, c1: '#fff3cf', c2: '#e6b868', size: 6.4 },
  { u: 0.64, v: 0.38, tu: 0.74, tv: 0.42, wing: 1.8, pause: 0.6, c1: '#d8e8fa', c2: '#89b0e0', size: 5.8 },
  { u: 0.35, v: 0.50, tu: 0.58, tv: 0.44, wing: 3.4, pause: 0, c1: '#fce2e8', c2: '#de98aa', size: 6.0 },
  { u: 0.72, v: 0.42, tu: 0.52, tv: 0.39, wing: 4.9, pause: 1.2, c1: '#fff4d4', c2: '#d9a452', size: 5.6 },
];
const honeybees = Array.from({ length: 6 }, (_, i) => ({
  cu: [0.33, 0.36, 0.53, 0.61, 0.73, 0.57][i],
  cv: [0.42, 0.52, 0.39, 0.43, 0.40, 0.45][i],
  ru: 0.022 + (i % 3) * 0.008,
  rv: 0.014 + (i % 2) * 0.007,
  spd: 1.45 + (i % 3) * 0.35,
  ph: i * 1.35,
}));

// Cached feathered real tree-canopy patches extracted directly from estate_base for authentic P1 breeze sway!
const canopyCache: Record<string, HTMLCanvasElement> = {};
function getCanopyPatch(id: string, u0: number, v0: number, u1: number, v1: number): HTMLCanvasElement | null {
  const bg = IMGS.estate_base;
  if (!bg || !bg.complete || bg.naturalWidth === 0) return null;
  if (canopyCache[id]) return canopyCache[id];
  const sw = bg.naturalWidth, sh = bg.naturalHeight;
  const cw = Math.max(32, Math.round((u1 - u0) * sw));
  const ch = Math.max(32, Math.round((v1 - v0) * sh));
  const c = document.createElement('canvas');
  c.width = cw; c.height = ch;
  const g = c.getContext('2d')!;
  g.drawImage(bg, u0 * sw, v0 * sh, cw, ch, 0, 0, cw, ch);
  g.globalCompositeOperation = 'destination-in';
  const rad = g.createRadialGradient(cw * 0.5, ch * 0.48, Math.min(cw, ch) * 0.12, cw * 0.5, ch * 0.48, Math.min(cw, ch) * 0.48);
  rad.addColorStop(0, 'rgba(0,0,0,0.92)');
  rad.addColorStop(0.62, 'rgba(0,0,0,0.68)');
  rad.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = rad;
  g.fillRect(0, 0, cw, ch);
  canopyCache[id] = c;
  return c;
}

function spawnBurst(u: number, v: number, color: string, count = 10, kind: 'dot' | 'drop' | 'petal' | 'seed' = 'dot') {
  for (let i = 0; i < count; i++) {
    const a = Math.random() * Math.PI * 2;
    const spd = kind === 'drop' || kind === 'seed' ? 0.0012 + Math.random() * 0.0020 : 0.002 + Math.random() * 0.0045;
    actionParts.push({
      u: u + (Math.random() - 0.5) * (kind === 'seed' ? 0.016 : 0.018),
      v: kind === 'drop' ? v - 0.044 - Math.random() * 0.018 : kind === 'seed' ? v - 0.036 - Math.random() * 0.016 : v - 0.006,
      vu: Math.cos(a) * spd * (kind === 'drop' || kind === 'seed' ? 0.35 : 1),
      vv: kind === 'drop' ? 0.0036 + Math.random() * 0.0032 : kind === 'seed' ? 0.0030 + Math.random() * 0.0024 : kind === 'petal' ? -0.0032 - Math.random() * 0.0024 : -0.006 - Math.random() * 0.004,
      g: kind === 'petal' ? 0.00009 : 0.00034,
      life: 0, max: kind === 'petal' ? 1.05 : kind === 'seed' ? 0.42 : 0.58 + Math.random() * 0.2,
      color, r: kind === 'drop' ? 2.5 : kind === 'seed' ? 2.2 : 3.2, kind,
    });
  }
}

// ===== Gameplay Actions (6 Land States + Tactile Feedback + Full Business Logic) =====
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
  if (p.state !== 'wilderness') return [false, '该地块已完成清理'];
  p.state = 'cleared'; p.moisture = 50;
  p.logs = [{ day: S.day, text: '清理荒草与碎石，露出自然原土。' }];
  S.res.stone += 1; S.res.wood += 1; S.stats.clear++; addExp(6);
  if (!silent) {
    spawnBurst(p.u, p.v, '#748254', 7, 'dot');
    spawnBurst(p.u, p.v, '#999488', 5, 'dot');
    playNoise(0.13, 920, 0.045); playTone([280, 380], 'sine', 0.08, 0.03);
  }
  return [true, '清理荒地完成（收集 +1石块 +1木材）'];
}

function tillPlot(id: string, silent = false): [boolean, string] {
  const p = S.plots[id]; if (!p || !isUnlocked(p.zoneId)) return [false, '该区域尚未开放'];
  if (p.built === 'path_cobble') return [false, '请先拆除石板小径'];
  if (p.state === 'wilderness') clearWilderness(id, true);
  if (p.state !== 'cleared') return [false, '已是松软耕地'];
  p.state = 'tilled'; p.moisture = 62;
  p.logs = [...p.logs.slice(-5), { day: S.day, text: '翻土整地，形成松软耕垄。' }];
  S.stats.till++; addExp(8);
  if (!silent) {
    spawnBurst(p.u, p.v, '#634328', 11, 'dot');
    playNoise(0.11, 340, 0.055); playTone([155, 92], 'triangle', 0.1, 0.055);
  }
  return [true, '开垦翻土完成，现在可以播种了'];
}

function sowPlot(id: string, sid: string, silent = false): [boolean, string] {
  const p = S.plots[id]; if (!p || !isUnlocked(p.zoneId)) return [false, '该区域尚未开放'];
  if (p.built === 'path_cobble') return [false, '道路上无法播种'];
  const sp = getSp(sid); if (!sp) return [false, '未知花种'];
  if ((S.seeds[sid] || 0) <= 0) return [false, `「${sp.name}」种子不足，可去商店补货`];
  if (p.state === 'wilderness' || p.state === 'cleared') tillPlot(id, true);
  if (p.state !== 'tilled') return [false, '该地块已种植植物'];

  S.seeds[sid]--;
  p.speciesId = sid; p.state = 'seedling'; p.prog = 0.05; p.dayPlanted = S.day;
  p.health = 98; p.fert = false; p.pruned = false; p.poll = false; p.stars = 1;
  p.logs = [...p.logs.slice(-5), { day: S.day, text: `播下「${sp.name}」花种，冒出细小新芽。` }];
  if (!S.journal[sid]) S.journal[sid] = { disc: true, day: S.day, count: 0, best: 1 };
  else if (!S.journal[sid].disc) { S.journal[sid].disc = true; S.journal[sid].day = S.day; }
  S.stats.sow++; addExp(6);
  sproutAnims.set(p.id, { t: 0, dur: 0.72, u: p.u, v: p.v });
  spawnBurst(p.u, p.v, '#e8cf8e', 6, 'seed');
  if (!silent) {
    spawnBurst(p.u, p.v, '#745032', 6, 'dot');
    spawnBurst(p.u, p.v, '#b3d485', 5, 'dot');
    playTone([340, 480, 620], 'sine', 0.09, 0.04);
  }
  return [true, `已播下 ${sp.name}（新芽破土而出）`];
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
  waterAnims.set(p.id, { t: 0, dur: 0.90, u: p.u, v: p.v });
  spawnBurst(p.u, p.v, '#98daf2', 14, 'drop');
  if (!silent) {
    playNoise(0.15, 1750, 0.035); playTone([460, 680], 'sine', 0.09, 0.03);
  }
  return [true, '浇水完成，土壤逐渐变深湿润'];
}

function fertPlot(id: string, silent = false): [boolean, string] {
  const p = S.plots[id]; if (!p || !p.speciesId) return [false, '请点击已种植的花卉'];
  if (p.fert) return [false, '已施过有机花肥'];
  if (S.res.fert <= 0) return [false, '有机花肥不足'];
  S.res.fert--; p.fert = true; p.health = Math.min(100, p.health + 12); if (p.stars < 3) p.stars++;
  p.logs = [...p.logs.slice(-5), { day: S.day, text: '施撒有机花肥，长势加速。' }];
  addExp(6);
  if (!silent) {
    spawnBurst(p.u, p.v, '#e8d084', 10, 'dot');
    playTone([520, 640], 'sine', 0.08, 0.035);
  }
  return [true, '施肥成功，养分提升且加速生长'];
}

function prunePlot(id: string, silent = false): [boolean, string] {
  const p = S.plots[id]; if (!p || !p.speciesId) return [false, '请点击已种植的花卉'];
  if (p.pruned) return [false, '枝叶已修剪整齐'];
  p.pruned = true; p.health = 100; if (p.stars < 3) p.stars++;
  p.logs = [...p.logs.slice(-5), { day: S.day, text: '修剪侧枝残叶，花型更舒展。' }];
  addExp(8);
  if (!silent) {
    spawnBurst(p.u, p.v, '#7d9b62', 6, 'petal');
    spawnBurst(p.u, p.v, '#f2c4cf', 6, 'petal');
    playTone([780, 920], 'triangle', 0.06, 0.035);
  }
  return [true, `修剪完成，品质升至 ${'★'.repeat(p.stars)}`];
}

function pollPlot(id: string): [boolean, string] {
  const p = S.plots[id]; if (!p || p.state !== 'blooming') return [false, '仅盛花期可人工授粉'];
  if (p.poll) return [false, '已完成授粉'];
  p.poll = true; p.logs = [...p.logs.slice(-5), { day: S.day, text: '人工授粉完成，采收将附赠花种。' }];
  addExp(10); spawnBurst(p.u, p.v, '#f6de8a', 10, 'dot');
  playTone([523, 659, 784], 'triangle', 0.12, 0.04);
  return [true, '授粉成功！采收必定额外获得 1 粒种子'];
}

function harvestPlot(id: string, silent = false): [boolean, string] {
  const p = S.plots[id]; if (!p || !p.speciesId || p.state !== 'blooming') return [false, '尚未进入盛花期'];
  const sp = getSp(p.speciesId)!;
  const imgKey = speciesSpriteKey(sp, p.ph, hash2(p.r, p.c, 9) + p.dayPlanted * 0.13);
  let stars = p.stars;
  if ((p.built === 'bed_stone' || p.zoneId === 'zone_gh_yard') && stars < 3 && p.health >= 90) stars++;
  const qty = stars === 3 ? 2 : 1;
  const coins = Math.round(sp.sellPrice * (0.35 + stars * 0.15));
  S.harvested[sp.id] = (S.harvested[sp.id] || 0) + qty;
  S.res.coins += coins;
  let bonusSeed = false;
  if (p.poll || sp.cat === 'perennial' || sp.cat === 'shrub') { S.seeds[sp.id] = (S.seeds[sp.id] || 0) + 1; bonusSeed = true; }
  S.journal[sp.id] = S.journal[sp.id] || { disc: true, day: S.day, count: 0, best: 1 };
  S.journal[sp.id].count += qty;
  S.journal[sp.id].best = Math.max(S.journal[sp.id].best, stars);

  harvestFloats.push({ u: p.u, v: p.v, imgKey, label: `+${qty} ${sp.name}`, t: 0, dur: 1.05 });

  if (sp.cat === 'perennial' || sp.cat === 'shrub') {
    Object.assign(p, { state: 'growing', prog: 0.42, fert: false, pruned: false, poll: false, stars: 1 });
  } else {
    Object.assign(p, { state: 'tilled', speciesId: null, prog: 0, fert: false, pruned: false, poll: false, stars: 1, logs: [] });
  }
  S.stats.harvest++; addExp(14 + stars * 4);
  spawnBurst(p.u, p.v, '#f4c6d2', 11, 'petal');
  spawnBurst(p.u, p.v, '#f8df8e', 6, 'dot');
  if (!silent) {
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
  if ((kind === 'path_cobble' || kind === 'fence_wood') && p.speciesId) return [false, '请先采收该处花卉'];
  S.res.coins -= item.coins; S.res.wood -= item.wood; S.res.stone -= item.stone;
  p.built = kind; p.builtRot = V.buildRot;
  if (kind === 'path_cobble') p.state = 'cleared';
  else if (item.cat === 'farm' && (p.state === 'wilderness' || p.state === 'cleared')) { p.state = 'tilled'; p.moisture = 74; }
  S.stats.build++; addExp(16);
  spawnBurst(p.u, p.v, '#dec692', 10, 'dot');
  playTone([220, 330], 'triangle', 0.12, 0.05);
  return [true, `已建造「${item.name}」`];
}

function demolishOnPlot(id: string): [boolean, string] {
  const p = S.plots[id]; if (!p || !p.built) return [false, '该地块没有可拆除的设施'];
  const item = BUILD_CATALOG.find(x => x.id === p.built);
  p.built = null;
  if (item) { S.res.wood += Math.ceil(item.wood * 0.5); S.res.stone += Math.ceil(item.stone * 0.5); }
  spawnBurst(p.u, p.v, '#9b8e78', 8, 'dot');
  playNoise(0.1, 420, 0.05);
  return [true, `已拆除「${item?.name || '设施'}」并回收部分建材`];
}

// ===== FILM-GRADE 2.5D LAYERED COMPOSITING RENDERER =====
function drawPoly(cornersUv: [number, number][], fill: string | null, stroke: string | null, lw = 1.1, dash: number[] | null = null) {
  ctx.beginPath();
  cornersUv.forEach((pt, i) => {
    const s = uvToScreen(pt[0], pt[1]);
    if (i === 0) ctx.moveTo(s.x, s.y); else ctx.lineTo(s.x, s.y);
  });
  ctx.closePath();
  if (fill) { ctx.fillStyle = fill; ctx.fill(); }
  if (stroke) {
    if (dash) ctx.setLineDash(dash);
    ctx.strokeStyle = stroke; ctx.lineWidth = lw; ctx.stroke();
    if (dash) ctx.setLineDash([]);
  }
}

function plotSpanPx(p: PlotCell): number {
  const s0 = uvToScreen(p.corners[0][0], p.corners[0][1]);
  const s1 = uvToScreen(p.corners[1][0], p.corners[1][1]);
  const s2 = uvToScreen(p.corners[2][0], p.corners[2][1]);
  const s3 = uvToScreen(p.corners[3][0], p.corners[3][1]);
  const wTop = Math.hypot(s1.x - s0.x, s1.y - s0.y);
  const wBot = Math.hypot(s2.x - s3.x, s2.y - s3.y);
  const hAvg = (Math.hypot(s3.x - s0.x, s3.y - s0.y) + Math.hypot(s2.x - s1.x, s2.y - s1.y)) * 0.5;
  return Math.max(24, (wTop + wBot) * 0.28 + hAvg * 0.44);
}

function drawOrganicGroundPatch(p: PlotCell, key: 'tex_cleared' | 'tex_tilled' | 'tex_cobble') {
  const patch = getFeatheredSoil(key);
  const c = uvToScreen(p.u, p.v);
  const span = plotSpanPx(p);
  if (c.x < -span || c.x > W + span || c.y < -span || c.y > H + span) return;
  const w = span * 1.58, h = span * 1.28;
  ctx.save();
  ctx.globalAlpha = key === 'tex_cobble' ? 0.94 : 0.92;
  if (patch) ctx.drawImage(patch, c.x - w * 0.5, c.y - h * 0.5, w, h);
  if (key !== 'tex_cobble' && p.moisture >= 72) {
    const wetAlpha = Math.min(0.42, ((p.moisture - 66) / 34) * 0.42);
    ctx.globalCompositeOperation = 'multiply';
    const g = ctx.createRadialGradient(c.x, c.y, span * 0.1, c.x, c.y, span * 0.72);
    g.addColorStop(0, `rgba(42, 26, 14, ${wetAlpha})`);
    g.addColorStop(1, 'rgba(42, 26, 14, 0)');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.ellipse(c.x, c.y, span * 0.72, span * 0.52, 0, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
}

// Unified-lighting 50° oblique botanical sprite with TWO-PASS grounded + cast shadows & multi-factor natural variance!
function drawBotanicalSprite(
  imgKey: string, u: number, v: number, span: number,
  sizeMult: number, sway: number, flipX: boolean,
  isProp = false, restTilt = 0, shadeVar = 1.0, hueShift = 0, satVar = 1.0
) {
  const img = IMGS[imgKey];
  if (!img || !img.complete || img.naturalWidth === 0) return;
  const base = uvToScreen(u, v);
  if (base.x < -160 || base.x > W + 160 || base.y < -160 || base.y > H + 160) return;

  const aspect = img.naturalWidth / img.naturalHeight;
  const h = span * sizeMult;
  const w = h * aspect;

  // PASS 1: Grounded Root Ambient Occlusion + Directional Golden-Hour Cast Shadow (multiply blend)
  ctx.save();
  ctx.globalCompositeOperation = 'multiply';
  const sg = ctx.createRadialGradient(base.x + w * 0.12, base.y + h * 0.05, w * 0.04, base.x + w * 0.12, base.y + h * 0.05, w * 0.45);
  sg.addColorStop(0, 'rgba(30, 21, 12, 0.44)');
  sg.addColorStop(0.65, 'rgba(34, 24, 14, 0.20)');
  sg.addColorStop(1, 'rgba(34, 24, 14, 0)');
  ctx.fillStyle = sg;
  ctx.beginPath(); ctx.ellipse(base.x + w * 0.12, base.y + h * 0.05, w * 0.45, h * 0.20, 0.08, 0, Math.PI * 2); ctx.fill();

  const ag = ctx.createRadialGradient(base.x, base.y + h * 0.02, w * 0.03, base.x, base.y + h * 0.02, w * 0.32);
  ag.addColorStop(0, 'rgba(18, 12, 6, 0.54)');
  ag.addColorStop(1, 'rgba(18, 12, 6, 0)');
  ctx.fillStyle = ag;
  ctx.beginPath(); ctx.ellipse(base.x, base.y + h * 0.02, w * 0.32, h * 0.14, 0, 0, Math.PI * 2); ctx.fill();
  ctx.restore();

  // PASS 2: Rooted Botanical Cluster with Organic Tilt, Flip, Traveling Breeze Shear & Per-Plant Hue/Tone Variation
  ctx.save();
  ctx.translate(base.x, base.y + h * 0.11);
  if (restTilt !== 0) ctx.rotate(restTilt);
  if (sway !== 0) ctx.transform(1, 0, sway, 1, 0, 0);
  if (flipX) ctx.scale(-1, 1);

  const todBright = S.tod === 'evening' ? 0.72 : S.tod === 'morning' ? 1.02 : S.weather === 'rain' ? 0.87 : 1.0;
  const finalBright = +(todBright * shadeVar).toFixed(2);
  const todSat = S.tod === 'evening' ? 0.85 : S.weather === 'rain' ? 0.91 : 1.0;
  const finalSat = +(todSat * satVar).toFixed(2);
  const needsFilter = Math.abs(finalBright - 1.0) > 0.015 || Math.abs(finalSat - 1.0) > 0.02 || Math.abs(hueShift) > 0.8;
  if (needsFilter) {
    const huePart = Math.abs(hueShift) > 0.8 ? ` hue-rotate(${hueShift.toFixed(1)}deg)` : '';
    ctx.filter = `brightness(${finalBright}) saturate(${finalSat})${huePart}`;
  }
  ctx.drawImage(img, -w * 0.5, -h * (isProp ? 0.88 : 0.86), w, h);
  ctx.restore();

  if (imgKey === 'pr_lantern') {
    const g = ctx.createRadialGradient(base.x, base.y - h * 0.58, 1, base.x, base.y - h * 0.58, h * 0.65);
    g.addColorStop(0, 'rgba(255, 224, 142, 0.45)');
    g.addColorStop(1, 'rgba(255, 194, 92, 0)');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(base.x, base.y - h * 0.58, h * 0.65, 0, Math.PI * 2); ctx.fill();
  }
}

// P1: Subtle Real Tree-Canopy & Leaf Breeze Sway (Cherry Tree & Right Oak Crown on Original 8.5/10 Estate)
function drawSwayingCanopies(time: number, mw: number, mh: number) {
  const canopies: [string, number, number, number, number, number][] = [
    ['cherry', 0.004, 0.004, 0.460, 0.205, 0.014],
    ['oak_r', 0.680, 0.004, 0.915, 0.140, 0.012],
  ];
  for (const [id, u0, v0, u1, v1, amp] of canopies) {
    const patch = getCanopyPatch(id, u0, v0, u1, v1);
    if (!patch) continue;
    const p0 = uvToScreen(u0, v0);
    const pw = (u1 - u0) * mw, ph = (v1 - v0) * mh;
    if (p0.x + pw < -20 || p0.x > W + 20 || p0.y + ph < -20 || p0.y > H + 20) continue;
    const shear = Math.sin(time * 1.45 + u0 * 5.2) * amp * (0.75 + 0.25 * Math.sin(time * 0.48));
    const bob = Math.cos(time * 1.2 + u0 * 4) * 0.7;
    ctx.save();
    ctx.translate(p0.x + pw * 0.5, p0.y + ph);
    ctx.transform(1, 0, shear, 1, 0, bob);
    ctx.globalAlpha = 0.70;
    ctx.drawImage(patch, -pw * 0.5, -ph, pw, ph);
    ctx.restore();
  }
}

// P1: Victorian Glasshouse Dynamic Specular Sunlight Reflection Sweep & Glint (Original 8.5/10 Glasshouse!)
function drawGlasshouseSheen(time: number, mw: number) {
  if (S.tod === 'evening' || S.weather === 'rain') return;
  const roofPoly: [number, number][] = [[0.602, 0.092], [0.786, 0.092], [0.802, 0.146], [0.596, 0.146]];
  const frontPoly: [number, number][] = [[0.600, 0.146], [0.802, 0.146], [0.802, 0.242], [0.600, 0.242]];
  const cycle = (time * 0.15) % 1;
  const sweepU = 0.575 + cycle * 0.26;

  for (const poly of [roofPoly, frontPoly]) {
    ctx.save();
    ctx.beginPath();
    poly.forEach((pt, i) => {
      const s = uvToScreen(pt[0], pt[1]);
      if (i === 0) ctx.moveTo(s.x, s.y); else ctx.lineTo(s.x, s.y);
    });
    ctx.closePath();
    ctx.clip();

    const sA = uvToScreen(sweepU - 0.048, 0.085);
    const sB = uvToScreen(sweepU + 0.038, 0.245);
    const g = ctx.createLinearGradient(sA.x, sA.y, sB.x, sB.y);
    g.addColorStop(0, 'rgba(255, 250, 232, 0)');
    g.addColorStop(0.45, 'rgba(255, 252, 238, 0.22)');
    g.addColorStop(0.55, 'rgba(255, 255, 248, 0.32)');
    g.addColorStop(1, 'rgba(255, 250, 232, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    ctx.restore();
  }

  // Subtle crystalline diamond sun-glint on the glass ridge
  const glint = Math.pow(0.5 + 0.5 * Math.sin(time * 1.9), 5);
  if (glint > 0.08) {
    const gp = uvToScreen(0.688, 0.094);
    const r = mw * 0.011 * (0.6 + glint * 0.8);
    ctx.save();
    ctx.translate(gp.x, gp.y);
    ctx.fillStyle = `rgba(255, 252, 236, ${0.65 * glint})`;
    ctx.beginPath();
    ctx.moveTo(0, -r); ctx.quadraticCurveTo(0, 0, r * 0.85, 0);
    ctx.quadraticCurveTo(0, 0, 0, r); ctx.quadraticCurveTo(0, 0, -r * 0.85, 0);
    ctx.quadraticCurveTo(0, 0, 0, -r);
    ctx.fill();
    ctx.restore();
  }
}

function updateAndDrawInsects(time: number, dt: number, mw: number) {
  if (S.tod === 'evening' || S.weather === 'rain') return;
  for (const b of butterflies) {
    if (b.pause > 0) {
      b.pause -= dt;
    } else {
      const du = b.tu - b.u, dv = b.tv - b.v;
      const dist = Math.hypot(du, dv);
      if (dist < 0.012) {
        b.pause = 1.4 + Math.random() * 2.2;
        b.tu = 0.24 + Math.random() * 0.54;
        b.tv = 0.45 + Math.random() * 0.20;
      } else {
        const spd = 0.036;
        b.u += (du / dist) * spd * dt + Math.sin(time * 3.1 + b.wing) * 0.008 * dt;
        b.v += (dv / dist) * spd * dt + Math.cos(time * 2.7 + b.wing) * 0.006 * dt;
      }
    }
    const p = uvToScreen(b.u, b.v - 0.018);
    if (p.x < -20 || p.x > W + 20 || p.y < -20 || p.y > H + 20) continue;
    const flapSpeed = b.pause > 0 ? 4.5 : 14.5;
    const wingSpan = Math.max(0.22, Math.abs(Math.cos(time * flapSpeed + b.wing)));
    const sc = b.size * Math.max(0.85, Math.min(1.45, mw / 900));
    const heading = Math.atan2(b.tv - b.v, b.tu - b.u);

    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(heading * 0.35);
    ctx.fillStyle = 'rgba(24,18,10,0.20)';
    ctx.beginPath(); ctx.ellipse(4, 14, sc * 0.65, sc * 0.3, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = b.c1; ctx.strokeStyle = b.c2; ctx.lineWidth = 0.8;
    for (const dir of [-1, 1]) {
      ctx.beginPath();
      ctx.ellipse(dir * sc * 0.48 * wingSpan, -sc * 0.16, sc * 0.56 * wingSpan, sc * 0.42, dir * -0.25, 0, Math.PI * 2);
      ctx.fill(); ctx.stroke();
      ctx.beginPath();
      ctx.ellipse(dir * sc * 0.36 * wingSpan, sc * 0.24, sc * 0.36 * wingSpan, sc * 0.28, dir * 0.2, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = '#3b3022';
    ctx.beginPath(); ctx.ellipse(0, 0, 1.0, sc * 0.38, 0, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }

  for (const hb of honeybees) {
    const a = time * hb.spd + hb.ph;
    const u = hb.cu + Math.sin(a) * hb.ru;
    const v = hb.cv + Math.sin(a * 2) * hb.rv * 0.65;
    const p = uvToScreen(u, v - 0.014);
    if (p.x < -15 || p.x > W + 15 || p.y < -15 || p.y > H + 15) continue;
    ctx.save();
    ctx.translate(p.x, p.y);
    const wf = Math.sin(time * 42 + hb.ph) * 1.4;
    ctx.fillStyle = 'rgba(255,255,255,0.72)';
    ctx.beginPath(); ctx.ellipse(-1.4, -2.0 + wf * 0.3, 2.2, 1.1, -0.4, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.ellipse(1.4, -2.0 - wf * 0.3, 2.2, 1.1, 0.4, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#e5b23c';
    ctx.beginPath(); ctx.ellipse(0, 0, 2.5, 1.7, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#2d2114';
    ctx.fillRect(-0.6, -1.6, 1.2, 3.2);
    ctx.restore();
  }
}

function renderWorld(time: number, dt: number) {
  ctx.fillStyle = '#1b2016';
  ctx.fillRect(0, 0, W, H);
  const { mw, mh } = getMapDims();
  const tl = uvToScreen(0, 0);

  // LAYER 0: Crisp 25% Zoomed-Out Film-Grade 2.5D CG Estate Baseplate
  const bg = IMGS.estate_base;
  if (bg && bg.complete) {
    ctx.drawImage(bg, tl.x, tl.y, mw, mh);
  }
  // P1: Subtle Real Tree-Crown Wind Sway & Victorian Glasshouse Dynamic Sunlight Reflection
  drawSwayingCanopies(time, mw, mh);
  drawGlasshouseSheen(time, mw);

  // LAYER 1: Organic Feathered Ground States & Animated Progressive Moisture Darkening
  const plotList = Object.values(S.plots);
  for (const p of plotList) {
    if (!isUnlocked(p.zoneId)) continue;
    if (p.built === 'path_cobble') {
      drawOrganicGroundPatch(p, 'tex_cobble');
    } else if (!p.preTilled && p.state === 'cleared') {
      drawOrganicGroundPatch(p, 'tex_cleared');
    } else if (!p.preTilled && p.state !== 'wilderness') {
      drawOrganicGroundPatch(p, 'tex_tilled');
    } else if (p.preTilled && p.moisture >= 78) {
      const wa = waterAnims.get(p.id);
      const dampEase = wa ? Math.min(1, wa.t / (wa.dur * 0.65)) : 1;
      const wetAlpha = Math.min(0.44, ((p.moisture - 72) / 28) * 0.44) * (0.35 + 0.65 * dampEase);
      ctx.save();
      ctx.globalCompositeOperation = 'multiply';
      drawPoly(p.corners, `rgba(38, 20, 8, ${wetAlpha})`, null);
      ctx.restore();
    }
  }

  // P0: Expanding Wet-Soil Ripple Rings & Shimmering Water Glints
  for (const [id, wa] of Array.from(waterAnims.entries())) {
    wa.t += dt;
    if (wa.t >= wa.dur) { waterAnims.delete(id); continue; }
    const k = wa.t / wa.dur;
    const sc = uvToScreen(wa.u, wa.v);
    const p = S.plots[id];
    const span = p ? plotSpanPx(p) : 44;
    ctx.save();
    ctx.globalCompositeOperation = 'multiply';
    const rg = ctx.createRadialGradient(sc.x, sc.y, span * 0.05, sc.x, sc.y, span * (0.25 + k * 0.52));
    rg.addColorStop(0, `rgba(28, 16, 6, ${(1 - k) * 0.45})`);
    rg.addColorStop(1, 'rgba(28, 16, 6, 0)');
    ctx.fillStyle = rg;
    ctx.beginPath(); ctx.ellipse(sc.x, sc.y, span * (0.25 + k * 0.52), span * (0.16 + k * 0.34), 0, 0, Math.PI * 2); ctx.fill();
    ctx.restore();

    ctx.save();
    ctx.strokeStyle = `rgba(196, 238, 255, ${(1 - k) * 0.68})`;
    ctx.lineWidth = 1.25;
    ctx.beginPath();
    ctx.ellipse(sc.x, sc.y, span * (0.14 + k * 0.44), span * (0.09 + k * 0.28), 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  // LAYER 2: Natural Ultra-Subtle Planting Grid (Strict Rules: Hairline on Empty, Pastel-Green on Swept/Selected, ZERO on Planted/Locked, Gone on Exit!)
  if (V.tool || V.selectedPlotId || V.batchIds.size > 0) {
    for (const p of plotList) {
      if (!isUnlocked(p.zoneId)) continue;
      const isSwept = V.batchIds.has(p.id) || V.hoveredPlotId === p.id;
      let fill: string | null = null, stroke: string | null = null, lw = 0.85, dash: number[] | null = null;

      if (V.batchIds.has(p.id)) {
        fill = 'rgba(156, 214, 122, 0.34)'; stroke = 'rgba(222, 248, 192, 0.85)'; lw = 1.2;
      } else if (V.selectedPlotId === p.id) {
        fill = 'rgba(244, 224, 162, 0.22)'; stroke = 'rgba(250, 232, 174, 0.88)'; lw = 1.2;
      } else if (V.tool === 'sow') {
        // Already planted or cobble path -> NEVER show grid!
        if (p.speciesId || p.built === 'path_cobble') continue;
        if (isSwept) {
          fill = 'rgba(156, 214, 122, 0.32)'; stroke = 'rgba(222, 248, 192, 0.80)'; lw = 1.15;
        } else if (p.state === 'tilled') {
          stroke = 'rgba(246, 242, 220, 0.26)'; lw = 0.85;
        } else if (p.state === 'wilderness' || p.state === 'cleared') {
          stroke = 'rgba(240, 242, 214, 0.16)'; lw = 0.75; dash = [3, 4];
        }
      } else if (V.tool === 'clear_till') {
        if (p.speciesId || p.built === 'path_cobble' || (p.state !== 'wilderness' && p.state !== 'cleared')) continue;
        if (isSwept) { fill = 'rgba(156, 214, 122, 0.30)'; stroke = 'rgba(226, 248, 194, 0.82)'; lw = 1.15; }
        else { stroke = 'rgba(244, 234, 194, 0.26)'; lw = 0.8; }
      } else if (V.tool === 'water') {
        if (p.state === 'wilderness' || p.built === 'path_cobble' || p.moisture >= 96) continue;
        if (isSwept) { fill = 'rgba(148, 218, 244, 0.30)'; stroke = 'rgba(202, 242, 255, 0.84)'; lw = 1.15; }
        else { stroke = 'rgba(182, 232, 250, 0.28)'; lw = 0.85; }
      } else if (V.tool === 'fertilize') {
        if (!p.speciesId || p.fert) continue;
        if (isSwept) { fill = 'rgba(156, 214, 122, 0.28)'; stroke = 'rgba(248, 232, 172, 0.84)'; lw = 1.15; }
        else { stroke = 'rgba(248, 232, 172, 0.32)'; lw = 0.85; }
      } else if (V.tool === 'prune') {
        if (!p.speciesId || p.pruned) continue;
        if (isSwept) { fill = 'rgba(156, 214, 122, 0.28)'; stroke = 'rgba(218, 248, 192, 0.84)'; lw = 1.15; }
        else { stroke = 'rgba(218, 248, 192, 0.30)'; lw = 0.85; }
      } else if (V.tool === 'harvest') {
        if (p.state !== 'blooming') continue;
        if (isSwept) { fill = 'rgba(246, 218, 146, 0.32)'; stroke = 'rgba(255, 238, 184, 0.90)'; lw = 1.2; }
        else { stroke = 'rgba(255, 232, 178, 0.44)'; lw = 0.95; }
      } else if (V.tool === 'build') {
        if (p.built || p.speciesId) continue;
        if (isSwept) { fill = 'rgba(156, 214, 122, 0.30)'; stroke = 'rgba(218, 248, 190, 0.82)'; lw = 1.15; }
        else { stroke = 'rgba(244, 240, 214, 0.22)'; lw = 0.8; }
      } else if (V.tool === 'demolish') {
        if (!p.built) continue;
        fill = isSwept ? 'rgba(232, 126, 118, 0.34)' : 'rgba(232, 130, 122, 0.16)';
        stroke = 'rgba(248, 164, 156, 0.84)'; lw = 1.1;
      }
      if (fill || stroke) drawPoly(p.corners, fill, stroke, lw, dash);
    }
  }

  // LAYER 3: Back-to-Front Depth-Sorted Multi-Variant Botanical Plants, Wildflower Weeds & Props
  const sorted = [...plotList].sort((a, b) => a.v - b.v);
  for (const p of sorted) {
    const h1 = hash2(p.r, p.c, 1), h2 = hash2(p.r, p.c, 2), h3 = hash2(p.r, p.c, 3), h4 = hash2(p.r, p.c, 4), h5 = hash2(p.r, p.c, 7);
    const span = plotSpanPx(p);
    // Multi-frequency traveling wind gust wave across the estate!
    const wave = Math.sin(time * 1.9 - p.u * 7.8 - p.v * 4.2 + h1 * 1.6);
    const gust = 0.72 + 0.28 * Math.sin(time * 0.62 - p.u * 3.1);
    const sway = wave * gust * 0.040;
    const restTilt = (h4 - 0.5) * 0.11;
    const shadeVar = 0.93 + h1 * 0.13;
    const hueShift = (h5 - 0.5) * 11; // subtle ±5.5° natural floral hue variation!
    const satVar = 0.92 + h2 * 0.16;

    if (p.built === 'bed_stone' || p.built === 'bed_wood') {
      drawBotanicalSprite('pr_' + p.built, p.u, p.v + 0.004, span, 1.32, 0, p.builtRot % 2 === 1, true);
    }

    if (p.state === 'wilderness' && !p.preTilled && p.built !== 'path_cobble' && h1 > 0.66) {
      const wScale = 0.58 + h2 * 0.28;
      drawBotanicalSprite('pl_weeds', p.u + (h2 - 0.5) * 0.015, p.v + (h3 - 0.5) * 0.009, span, wScale, sway * 0.65, h3 > 0.5, false, restTilt * 0.5, shadeVar * 0.86);
    }

    if (p.speciesId) {
      const sp = getSp(p.speciesId);
      const jitterU = (h1 - 0.5) * 0.013;
      const jitterV = (h2 - 0.5) * 0.009;
      // P0 Elastic Sprout Pop-Up Curve when newly planted!
      let popScale = 1.0;
      const sa = sproutAnims.get(p.id);
      if (sa) {
        sa.t += dt;
        if (sa.t >= sa.dur) sproutAnims.delete(p.id);
        else {
          const k = sa.t / sa.dur;
          // Delay 0.14s while seeds drop, then springy elastic sprout rise!
          if (k < 0.20) popScale = 0.08;
          else {
            const u2 = (k - 0.20) / 0.80;
            popScale = Math.max(0.1, 1 + Math.sin(u2 * Math.PI * 1.45) * (1 - u2) * 0.36 - Math.pow(1 - u2, 2.2) * 0.92);
          }
          // Soft green sprout halo ring
          const sc = uvToScreen(p.u, p.v);
          ctx.save();
          ctx.strokeStyle = `rgba(182, 232, 134, ${(1 - k) * 0.65})`;
          ctx.lineWidth = 1.2;
          ctx.beginPath(); ctx.ellipse(sc.x, sc.y, span * (0.12 + k * 0.32), span * (0.08 + k * 0.20), 0, 0, Math.PI * 2); ctx.stroke();
          ctx.restore();
        }
      }

      if (p.state === 'seedling') {
        const sc = (0.56 + Math.min(1, p.prog / 0.35) * 0.24) * (0.88 + h4 * 0.22) * popScale;
        drawBotanicalSprite('pl_seedling', p.u + jitterU, p.v + jitterV, span, sc, sway * 0.75, h3 > 0.5, false, restTilt * 0.4, shadeVar);
      } else if (p.state === 'growing') {
        const sc = (0.82 + Math.max(0, (p.prog - 0.35) / 0.65) * 0.30) * (0.88 + h2 * 0.22) * popScale;
        drawBotanicalSprite('pl_growing', p.u + jitterU, p.v + jitterV, span, sc, sway, h3 > 0.5, false, restTilt * 0.6, shadeVar);
      } else if (p.state === 'blooming') {
        // Select from 3-5 genuine morphological CG variants + fixed per-plot natural diversity (size, fullness, color nuance, tilt)!
        const variantSeed = hash2(p.r, p.c, 9) + p.dayPlanted * 0.13;
        const key = speciesSpriteKey(sp, p.ph, variantSeed);
        // Slightly more airy proportions so flowers breathe naturally inside beds without crowded wall look!
        const tallBonus = p.speciesId === 'sunflower' ? 1.40 : p.speciesId === 'lavender' ? 1.34 : 1.24;
        const sc = tallBonus * (0.84 + h2 * 0.30) * popScale;
        drawBotanicalSprite(key, p.u + jitterU, p.v + jitterV, span, sc, sway, h3 > 0.5, false, restTilt, shadeVar, hueShift, satVar);
      }
    }

    if (p.built === 'fence_wood' || p.built === 'trellis_arch' || p.built === 'lantern') {
      const pm = p.built === 'lantern' ? 1.85 : p.built === 'trellis_arch' ? 1.66 : 1.15;
      drawBotanicalSprite('pr_' + p.built, p.u, p.v + 0.003, span, pm, 0, p.builtRot % 2 === 1, true);
    }
  }

  // LAYER 4: Living Ecosystem (Butterflies & Honeybees!) + Crisp Atmospheric Polish (ZERO milky wash!)
  updateAndDrawInsects(time, dt, mw);

  // Subtle breathing golden sunlight & moving dappled canopy shadows (P2 natural light variation!)
  if (S.tod === 'golden' && S.weather === 'sunny') {
    ctx.save();
    ctx.globalCompositeOperation = 'soft-light';
    const sunBreath = 0.85 + 0.15 * Math.sin(time * 0.35);
    for (let i = 0; i < 3; i++) {
      const sx = W * (0.18 + i * 0.34) + Math.sin(time * 0.28 + i * 2.1) * 34;
      const sy = H * (0.28 + i * 0.22) + Math.cos(time * 0.22 + i * 1.7) * 20;
      const rad = Math.min(W, H) * 0.40;
      const g = ctx.createRadialGradient(sx, sy, 4, sx, sy, rad);
      g.addColorStop(0, `rgba(255, 240, 198, ${(0.22 * sunBreath).toFixed(3)})`);
      g.addColorStop(1, 'rgba(255, 240, 198, 0)');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(sx, sy, rad, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
  } else if (S.tod === 'evening') {
    ctx.fillStyle = 'rgba(16, 26, 46, 0.42)'; ctx.fillRect(0, 0, W, H);
  } else if (S.tod === 'morning') {
    ctx.fillStyle = 'rgba(202, 228, 234, 0.07)'; ctx.fillRect(0, 0, W, H);
  } else if (S.weather === 'rain') {
    ctx.fillStyle = 'rgba(62, 80, 92, 0.16)'; ctx.fillRect(0, 0, W, H);
  }

  // P2: Wispy Chimney Smoke Curling Upward from Stone Cottage Chimney (u=0.533, v=0.036)
  for (const sm of smokePuffs) {
    const life = (time * 0.14 + sm.phase) % 1;
    const sp = uvToScreen(0.533 + life * 0.034 + Math.sin(time * 1.1 + sm.phase * 8) * 0.005, 0.036 - life * 0.068);
    const rad = mw * (0.010 + life * 0.022);
    const alpha = Math.sin(life * Math.PI) * 0.22;
    const g = ctx.createRadialGradient(sp.x, sp.y, 1, sp.x, sp.y, rad);
    g.addColorStop(0, `rgba(250, 246, 240, ${alpha})`);
    g.addColorStop(1, 'rgba(250, 246, 240, 0)');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(sp.x, sp.y, rad, 0, Math.PI * 2); ctx.fill();
  }

  // Restrained warm lantern & window candle halos aligned precisely to original 8.5/10 cottage & garden lamps
  const glowMult = S.tod === 'evening' ? 1.30 : 0.24;
  for (const [lu, lv, r] of [[0.453, 0.216, 0.032], [0.408, 0.318, 0.024], [0.262, 0.268, 0.022], [0.153, 0.585, 0.026], [0.715, 0.203, 0.056]]) {
    const lp = uvToScreen(lu, lv);
    if (lp.x < -80 || lp.x > W + 80 || lp.y < -80 || lp.y > H + 80) continue;
    const pulse = 0.93 + 0.07 * Math.sin(time * 2.8 + lu * 12);
    const g = ctx.createRadialGradient(lp.x, lp.y, 1, lp.x, lp.y, mw * r * pulse);
    g.addColorStop(0, `rgba(255, 224, 146, ${0.42 * glowMult})`);
    g.addColorStop(1, 'rgba(255, 194, 92, 0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(lp.x, lp.y, mw * r * pulse, 0, Math.PI * 2); ctx.fill();
  }

  // P0: Harvested Flower Flight Animation (bloom lifts cleanly with golden label & arcs toward Backpack Orb!)
  for (let i = harvestFloats.length - 1; i >= 0; i--) {
    const hf = harvestFloats[i];
    hf.t += dt;
    if (hf.t >= hf.dur) { harvestFloats.splice(i, 1); continue; }
    const k = hf.t / hf.dur;
    const ease = 1 - Math.pow(1 - k, 3);
    const start = uvToScreen(hf.u, hf.v);
    const endX = W - 40, endY = H - 185;
    const cx = start.x + (endX - start.x) * Math.max(0, (k - 0.22) / 0.78);
    const arcY = start.y - Math.sin(Math.min(1, k * 1.15) * Math.PI) * 58 + (endY - start.y) * Math.max(0, (k - 0.28) / 0.72);
    const im = IMGS[hf.imgKey];
    ctx.save();
    ctx.globalAlpha = k < 0.8 ? 1 : (1 - k) / 0.2;
    const sz = 44 * (1 - k * 0.35);
    if (im && im.complete) ctx.drawImage(im, cx - sz * 0.5, arcY - sz * 0.5, sz, sz);
    // Floating golden harvest label rising cleanly above plot
    ctx.font = '600 12px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(20, 22, 16, 0.72)';
    ctx.fillText(hf.label, start.x + 1, start.y - 26 - ease * 36 + 1);
    ctx.fillStyle = '#fae5a6';
    ctx.fillText(hf.label, start.x, start.y - 26 - ease * 36);
    ctx.restore();
  }

  // Tactile Action Particles (seeds, water droplets, swirling petals, soil puffs)
  for (let i = actionParts.length - 1; i >= 0; i--) {
    const pt = actionParts[i];
    pt.life += dt;
    if (pt.life >= pt.max) { actionParts.splice(i, 1); continue; }
    pt.vv += pt.g; pt.u += pt.vu; pt.v += pt.vv;
    const scr = uvToScreen(pt.u, pt.v);
    ctx.save();
    ctx.globalAlpha = Math.max(0, 1 - pt.life / pt.max);
    ctx.fillStyle = pt.color;
    ctx.beginPath();
    if (pt.kind === 'drop') ctx.ellipse(scr.x, scr.y, pt.r * 0.7, pt.r * 1.55, 0.14, 0, Math.PI * 2);
    else if (pt.kind === 'seed') ctx.ellipse(scr.x, scr.y, pt.r * 1.15, pt.r * 0.7, pt.life * 9, 0, Math.PI * 2);
    else if (pt.kind === 'petal') ctx.ellipse(scr.x, scr.y, pt.r * 1.25, pt.r * 0.65, pt.life * 6, 0, Math.PI * 2);
    else ctx.arc(scr.x, scr.y, pt.r, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  if (S.weather === 'rain') {
    ctx.strokeStyle = 'rgba(215, 235, 246, 0.34)'; ctx.lineWidth = 1;
    ctx.beginPath();
    for (let i = 0; i < 42; i++) {
      const rx = ((i * 97 + time * 140) % (W + 40)) - 20;
      const ry = ((i * 173 + time * 520) % (H + 40)) - 20;
      ctx.moveTo(rx, ry); ctx.lineTo(rx - 5, ry + 16);
    }
    ctx.stroke();
  }

  for (const m of sunMotes) {
    const mx = m.x * W + Math.sin(time * 0.6 + m.p) * 14;
    const my = m.y * H + Math.cos(time * 0.5 + m.p) * 10;
    const a = 0.14 + 0.32 * (0.5 + 0.5 * Math.sin(time * 2.0 + m.p));
    ctx.fillStyle = `rgba(255, 242, 196, ${a})`;
    ctx.beginPath(); ctx.arc(mx, my, m.s, 0, Math.PI * 2); ctx.fill();
  }
  ctx.fillStyle = 'rgba(252, 212, 224, 0.70)';
  for (const cp of cherryPetals) {
    cp.x += cp.vx * 0.016; cp.y += cp.vy * 0.016; cp.a += 0.028;
    if (cp.y > H + 12) { cp.y = -12; cp.x = Math.random() * W; }
    if (cp.x > W + 12) cp.x = -12;
    ctx.beginPath(); ctx.ellipse(cp.x, cp.y, cp.s, cp.s * 0.5, cp.a, 0, Math.PI * 2); ctx.fill();
  }
}

// ===== Hit-Testing & Zero-Conflict Multi-Touch Gestures =====
function pickPlot(sx: number, sy: number): PlotCell | null {
  const { u, v } = screenToUv(sx, sy);
  for (const p of Object.values(S.plots)) {
    if (pointInQuad(u, v, p.corners)) return p;
  }
  return null;
}

const ptrs = new Map<number, { x: number; y: number; sx: number; sy: number; btn: number }>();
let twoFinger = false, prevDist = 0, prevMx = 0, prevMy = 0;
let draggingPan = false, brushing = false, lpTimer: number | null = null, lpFired = false;
let brushedSet = new Set<string>();

function cancelLP() { if (lpTimer) { clearTimeout(lpTimer); lpTimer = null; } }
function panBy(dx: number, dy: number) {
  const { mw, mh } = getMapDims();
  cam.tu -= dx / mw; cam.tv -= dy / mh; clampCam();
}

function canvasXY(e: { clientX: number; clientY: number }) {
  const r = canvas.getBoundingClientRect();
  return { x: e.clientX - r.left, y: e.clientY - r.top };
}

let swipeSowCount = 0;
let lastSowErrorAt = 0;

function applyToolAt(p: PlotCell, isTap: boolean) {
  if (!isUnlocked(p.zoneId)) {
    if (isTap) { toast('阳光玻璃温室尚未开放，已打开庄园地图'); openModal('map'); }
    return;
  }
  if (V.tool === 'sow') {
    if (p.built === 'path_cobble') {
      if (isTap) toast('青石小径上无法播种', true);
      return;
    }
    if (p.speciesId) {
      if (isTap) toast('该地块已种植花卉，请点击空白土地或草坪播种', true);
      return;
    }
    const res = sowPlot(p.id, V.seedId, !isTap);
    if (res[0]) {
      swipeSowCount++;
      V.hoveredPlotId = p.id;
      if (isTap) toast(res[1]);
      else playTone([360 + Math.min(260, swipeSowCount * 24)], 'sine', 0.06, 0.032);
      save(); renderTopHUD(); renderRightOrbs(); renderBottomUI();
    } else {
      const now = performance.now();
      if (isTap || now - lastSowErrorAt > 1200) {
        lastSowErrorAt = now;
        toast(res[1], true);
      }
    }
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
    save(); renderTopHUD(); renderRightOrbs(); renderBottomUI();
  } else if (isTap && res[1]) {
    toast(res[1], true);
  }
}

canvas.addEventListener('pointerdown', (e) => {
  ensureAmbientAudio();
  try { canvas.setPointerCapture(e.pointerId); } catch {}
  const pt = canvasXY(e);
  ptrs.set(e.pointerId, { x: pt.x, y: pt.y, sx: pt.x, sy: pt.y, btn: e.button });
  if (ptrs.size >= 2) {
    cancelLP(); brushing = false; twoFinger = true;
    const [a, b] = Array.from(ptrs.values());
    prevMx = (a.x + b.x) / 2; prevMy = (a.y + b.y) / 2;
    prevDist = Math.hypot(a.x - b.x, a.y - b.y);
    return;
  }
  twoFinger = false; lpFired = false;
  if (e.button === 1 || e.button === 2) { draggingPan = true; return; }

  if (V.timePopover || V.morePopover) { V.timePopover = false; V.morePopover = false; renderTopHUD(); renderBottomUI(); }

  if (!V.tool || V.photoMode) {
    draggingPan = false;
    lpTimer = window.setTimeout(() => {
      const p = pickPlot(pt.x, pt.y);
      if (p && p.speciesId) {
        lpFired = true; V.selectedPlotId = null;
        cam.tu = p.u; cam.tv = p.v; cam.tzoom = Math.max(cam.tzoom, 0.72); clampCam();
        openSheet(p.id); renderContextPill();
      }
    }, 400);
  } else {
    brushing = true; brushedSet = new Set(); swipeSowCount = 0;
    const p = pickPlot(pt.x, pt.y);
    if (p) { brushedSet.add(p.id); applyToolAt(p, true); }
    else if (V.tool === 'sow') toast('请点击木框花床或草坪空地进行播种');
  }
});

canvas.addEventListener('pointermove', (e) => {
  const pt = canvasXY(e);
  if (V.tool && !twoFinger) {
    const hp = pickPlot(pt.x, pt.y);
    V.hoveredPlotId = hp ? hp.id : null;
  } else {
    V.hoveredPlotId = null;
  }
  const ptr = ptrs.get(e.pointerId); if (!ptr) return;
  const dx = pt.x - ptr.x, dy = pt.y - ptr.y;
  ptr.x = pt.x; ptr.y = pt.y;
  if (twoFinger && ptrs.size >= 2) {
    const [a, b] = Array.from(ptrs.values());
    const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2, dist = Math.hypot(a.x - b.x, a.y - b.y);
    panBy(mx - prevMx, my - prevMy);
    if (prevDist > 4) { cam.tzoom += (dist - prevDist) / 240; clampCam(); }
    prevMx = mx; prevMy = my; prevDist = dist; return;
  }
  if (ptr.btn === 1 || ptr.btn === 2) { panBy(dx, dy); return; }
  const moved = Math.hypot(ptr.x - ptr.sx, ptr.y - ptr.sy);
  if (!V.tool || V.photoMode) {
    if (moved > 8) { cancelLP(); draggingPan = true; }
    if (draggingPan) panBy(dx, dy);
  } else if (brushing) {
    const p = pickPlot(pt.x, pt.y);
    if (p && !brushedSet.has(p.id)) { brushedSet.add(p.id); applyToolAt(p, false); }
  }
});

function onPtrEnd(e: PointerEvent) {
  const ptr = ptrs.get(e.pointerId); if (!ptr) return;
  const pt = canvasXY(e);
  cancelLP(); ptrs.delete(e.pointerId);
  V.hoveredPlotId = null;
  if (twoFinger) { if (ptrs.size < 2) twoFinger = false; return; }
  if (ptr.btn === 1 || ptr.btn === 2) { draggingPan = false; return; }
  if (V.tool === 'sow' && swipeSowCount > 1) {
    const sp = getSp(V.seedId);
    toast(`连续播种完成：共播下 ${swipeSowCount} 株${sp ? ` ${sp.name}` : ''}`);
  }
  swipeSowCount = 0;
  const moved = Math.hypot(pt.x - ptr.sx, pt.y - ptr.sy);
  if (!V.tool && !V.photoMode && !draggingPan && !lpFired && moved < 9) {
    const p = pickPlot(pt.x, pt.y);
    if (!p) {
      V.selectedPlotId = null; closeSheet(); renderContextPill();
    } else if (!isUnlocked(p.zoneId)) {
      toast('阳光玻璃温室尚未开放，已打开庄园地图'); openModal('map');
    } else {
      playTone([540], 'sine', 0.04, 0.025);
      V.selectedPlotId = p.id;
      renderContextPill();
    }
  }
  draggingPan = false; brushing = false;
}
canvas.addEventListener('pointerup', onPtrEnd);
canvas.addEventListener('pointercancel', onPtrEnd);
canvas.addEventListener('pointerleave', () => { V.hoveredPlotId = null; });
canvas.addEventListener('contextmenu', e => e.preventDefault());
canvas.addEventListener('wheel', e => {
  e.preventDefault(); cam.tzoom -= Math.sign(e.deltaY) * 0.075; clampCam();
}, { passive: false });

// ===== MINIMALIST FILIGREE UI (1:1 Match to /home/antigravity/image.png!) =====
const IC = {
  sprout: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20v-8.5"/><path d="M12 11.5c0-4 3-6.5 6.5-6.5 0 3.7-2.6 6.5-6.5 6.5Z"/><path d="M12 13.5c0-3.3-2.5-5.5-5.5-5.5 0 3.2 2.2 5.5 5.5 5.5Z"/></svg>`,
  build: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M4 11.5 12 5l8 6.5"/><path d="M6.5 10.5V19h11v-8.5"/><path d="M10.5 19v-4.2h3V19"/></svg>`,
  breed: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="M8 3.5c0 4.5 8 4.5 8 9s-8 4.5-8 8"/><path d="M16 3.5c0 4.5-8 4.5-8 9s8 4.5 8 8"/><path d="M9.5 7.5h5M9.5 16.5h5"/></svg>`,
  florist: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="M9 12 12 20l3-8"/><circle cx="12" cy="7.5" r="2.2"/><circle cx="8.6" cy="9.5" r="1.8"/><circle cx="15.4" cy="9.5" r="1.8"/></svg>`,
  warehouse: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M4.5 9.2 12 5l7.5 4.2v8.6L12 21l-7.5-3.2V9.2Z"/><path d="M4.5 9.2 12 13.4l7.5-4.2M12 13.4V21"/></svg>`,
  menu: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><path d="M5 7h14M5 12h14M5 17h14"/></svg>`,
  bag: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M6.5 9h11l1.2 10a2 2 0 0 1-2 2.2H7.3a2 2 0 0 1-2-2.2L6.5 9Z"/><path d="M9.2 9V7a2.8 2.8 0 0 1 5.6 0v2"/><path d="M10 13.5h4"/></svg>`,
  harvest: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="9.5" r="2.1"/><path d="M12 4.2a2.2 2.2 0 0 1 2 3.3 2.2 2.2 0 0 1 2.1 3.2 2.2 2.2 0 0 1-2.4 3 2.2 2.2 0 0 1-3.4 0 2.2 2.2 0 0 1-2.4-3 2.2 2.2 0 0 1 2.1-3.2 2.2 2.2 0 0 1 2-3.3Z"/><path d="M12 14v6M9.5 18.5c1-.8 4-.8 5 0"/></svg>`,
  sun: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="12" r="4.5" fill="#f5c644" stroke="#ffe58e"/><path d="M12 3v2.2M12 18.8V21M3 12h2.2M18.8 12H21M5.6 5.6l1.6 1.6M16.8 16.8l1.6 1.6M18.4 5.6l-1.6 1.6M7.2 16.8l-1.6 1.6" stroke="#f5cb5c" stroke-linecap="round"/></svg>`,
  rain: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><path d="M6.5 14.5h11a3.5 3.5 0 0 0 .4-7A5 5 0 0 0 8 6.5a3.5 3.5 0 0 0-1.5 8Z"/><path d="M9 17.5l-1 2.5M13 17.5l-1 2.5M17 17.5l-1 2.5" stroke="#8ed4f0"/></svg>`,
  water: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="M7 11h8v7a2 2 0 0 1-2 2H9a2 2 0 0 1-2-2v-7Z"/><path d="M15 13l5-3.5M7 11a4 4 0 0 1 8 0"/></svg>`,
  fert: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="M8.5 7h7l2 4.5v6.5a2 2 0 0 1-2 2h-7a2 2 0 0 1-2-2v-6.5l2-4.5Z"/><path d="M12 15v-3M10.5 13.5h3"/></svg>`,
  prune: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><circle cx="7" cy="17.5" r="2.2"/><circle cx="17" cy="17.5" r="2.2"/><path d="M8.6 15.8 16.5 5.5M15.4 15.8 7.5 5.5"/></svg>`,
  till: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="M15 4 20 9l-7.5 7.5-5-5L15 4Z"/><path d="M9.5 14.5 4.5 19.5"/></svg>`,
  map: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M4 6.5 9.5 4.5l5 2L20 4.5v13l-5.5 2-5-2L4 19.5v-13Z"/><path d="M9.5 4.5v13M14.5 6.5v13"/></svg>`,
  book: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M5 4.5h11a2 2 0 0 1 2 2v13H7a2 2 0 0 0-2 2v-17Z"/><path d="M9 9h6M9 12.5h4"/></svg>`,
  shop: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M4 9.5 6 5h12l2 4.5"/><path d="M5.5 9.5V19h13V9.5"/></svg>`,
  cam: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><rect x="3.5" y="7" width="17" height="12" rx="3"/><path d="M8.5 7 10 4.5h4L15.5 7"/><circle cx="12" cy="13" r="3"/></svg>`,
  gear: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><circle cx="12" cy="12" r="3"/><path d="M12 4v2.2M12 17.8V20M4 12h2.2M17.8 12H20"/></svg>`,
};

const SEASON_TXT = { spring: '春', summer: '夏', autumn: '秋', winter: '冬' };
const TOD_TXT = { morning: '晨曦', noon: '午后', golden: '晴', evening: '灯夜' };

function renderTopHUD() {
  const r = S.res;
  const expPct = Math.min(100, Math.round((r.exp / nextExp()) * 100));
  const pendingQ = S.quests.filter((q: any) => !q.done);
  const temp = S.season === 'summer' ? 28 : S.season === 'winter' ? 6 : S.season === 'autumn' ? 18 : 22;

  document.getElementById('hud-top')!.innerHTML = `
    <div class="top-row">
      <div class="top-left">
        <div class="profile-pill glass" id="b-prof">
          <img class="av" src="${ASSETS.avatar}" alt="庄园主" />
          <div class="prof-meta">
            <div class="prof-title">花屿手记</div>
            <div class="prof-sub">Flora Atelier</div>
            <div class="prof-lvl-row">
              <span>Lv.${r.level}</span>
              <span class="exp-bar"><span class="exp-fill" style="width:${expPct}%"></span></span>
            </div>
          </div>
        </div>
        <div class="quest-pill glass ${V.questExpanded ? 'open' : ''}">
          <button class="q-toggle" id="b-qtog">
            <span class="q-ico">${IC.sprout}</span>
            <span>庄园目标</span>
            <span class="q-arr">${V.questExpanded ? '⌄' : '›'}</span>
          </button>
          ${V.questExpanded ? (pendingQ.length ? pendingQ.slice(0, 4).map((q: any) => {
            const prog = Math.min(q.t, S.stats[q.m] || 0);
            const ready = prog >= q.t;
            return `<button class="q-item ${ready ? 'ready' : ''}" data-q="${q.id}">
              <span class="q-chk">${ready ? '✓' : ''}</span>
              <span class="q-name">${q.title}</span>
              <span class="q-val">${ready ? '领奖' : `(${prog}/${q.t})`}</span>
            </button>`;
          }).join('') : `<div class="q-done">全部阶段目标已达成</div>`) : ''}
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
            <span class="t-meta"><span>${SEASON_TXT[S.season]} · 第${S.day}日</span><span class="t-temp">${temp}°C · ${S.weather === 'rain' ? '细雨' : TOD_TXT[S.tod]}</span></span>
          </button>
          ${V.timePopover ? `
            <div class="time-pop glass">
              <div class="tp-row"><span class="tp-lb">流速</span><div class="tp-seg">${[1, 2, 4].map(n => `<button class="tp-b ${S.scale === n ? 'on' : ''}" data-sc="${n}">${n}×</button>`).join('')}</div></div>
              <div class="tp-row"><span class="tp-lb">光影</span><div class="tp-seg">${(['morning', 'golden', 'evening'] as const).map(t => `<button class="tp-b ${S.tod === t ? 'on' : ''}" data-td="${t}">${t === 'golden' ? '暖阳' : TOD_TXT[t]}</button>`).join('')}</div></div>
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
  document.querySelectorAll('[data-sc]').forEach(b => (b as HTMLElement).onclick = () => { S.scale = Number((b as HTMLElement).dataset.sc); toast(`生长流速 ${S.scale}×`); renderTopHUD(); });
  document.querySelectorAll('[data-td]').forEach(b => (b as HTMLElement).onclick = () => { S.tod = (b as HTMLElement).dataset.td as any; renderTopHUD(); });
  const bw = document.getElementById('b-weath');
  if (bw) bw.onclick = () => { S.weather = S.weather === 'sunny' ? 'rain' : 'sunny'; toast(S.weather === 'rain' ? '庄园飘起润泽细雨' : '云开见晴'); renderTopHUD(); };
  const bn = document.getElementById('b-nextday');
  if (bn) bn.onclick = () => {
    S.day++; const ss: ('spring' | 'summer' | 'autumn' | 'winter')[] = ['spring', 'summer', 'autumn', 'winter'];
    S.season = ss[Math.floor((S.day - 1) / 14) % 4];
    S.res.wood += 4; S.res.stone += 4;
    for (const p of Object.values(S.plots)) {
      if (!p.speciesId || p.state === 'blooming') continue;
      p.prog = Math.min(1, p.prog + 0.42);
      p.state = p.prog >= 1 ? 'blooming' : p.prog >= 0.35 ? 'growing' : 'seedling';
    }
    V.timePopover = false;
    playTone([440, 554, 659], 'triangle', 0.16, 0.045);
    toast(`迎来第 ${S.day} 日（+4木 +4石，花卉自然成长）`);
    save(); renderTopHUD();
  };
}

function renderRightOrbs() {
  const ripeCount = Object.values(S.plots).filter(p => p.state === 'blooming').length;
  document.getElementById('hud-right')!.innerHTML = `
    <button class="quick-orb glass" id="q-bag">${IC.bag}<span>背包</span></button>
    <button class="quick-orb glass ${V.tool === 'harvest' ? 'active' : ''}" id="q-harvest">${IC.harvest}<span>收获</span></button>
  `;
  document.getElementById('q-bag')!.onclick = () => openModal('warehouse');
  document.getElementById('q-harvest')!.onclick = () => {
    if (V.tool === 'harvest') setTool(null);
    else { setTool('harvest'); toast(ripeCount ? `当前有 ${ripeCount} 株盛花期花卉，滑过即可采收` : '暂无盛花期花卉'); }
  };
}

function setTool(t: typeof V.tool) {
  V.tool = t; V.morePopover = false; V.selectedPlotId = null; V.hoveredPlotId = null; V.batchIds.clear();
  if (t === 'build' || t === 'demolish') V.mainTab = 'build';
  else if (t) V.mainTab = 'plant';
  canvas.classList.toggle('tool-cursor', Boolean(t));
  renderContextPill(); renderRightOrbs(); renderBottomUI();
}

function renderBottomUI() {
  const isPlantMode = Boolean(V.tool && ['sow', 'water', 'fertilize', 'prune', 'clear_till', 'harvest'].includes(V.tool));
  const isBuildMode = V.tool === 'build' || V.tool === 'demolish';
  let trayHtml = '';
  let bottomBarHtml = '';

  // Contextual Batch Confirm Bar (when sweeping plots in Sow mode)
  if (V.tool === 'sow' && V.batchIds.size > 0) {
    const sp = getSp(V.seedId);
    trayHtml += `
      <div class="batch-bar glass">
        <span class="batch-txt">已选 ${V.batchIds.size} 格 · ${sp?.name || ''}</span>
        <button class="b-cancel" id="b-bcancel">取消</button>
        <button class="b-ok" id="b-bsow">确认播种</button>
      </div>
    `;
  }

  if (isPlantMode) {
    // STATE B · 种植模式（直接替换原主导航，不叠三层菜单！）
    const shortNames: Record<string, string> = {
      rose: '月季', hydrangea: '绣球', lavender: '薰衣草', sunflower: '向日葵',
      tulip: '郁金香', cosmos: '波斯菊', anemone: '银莲花', lily: '铃兰',
    };
    if (V.tool === 'sow') {
      trayHtml += `
        <div class="sub-drawer glass">
          <div class="strip">${allSpecies().map(sp => `
            <button class="seed-item ${V.seedId === sp.id ? 'active' : ''}" data-sd="${sp.id}">
              <img src="${ASSETS[speciesSpriteKey(sp)] || ASSETS.pl_rose}" alt="${sp.name}" />
              <span class="si-n">${shortNames[sp.id] || sp.name.slice(0, 4)}</span>
              <span class="si-c">×${S.seeds[sp.id] || 0}</span>
            </button>`).join('')}
          </div>
        </div>
      `;
    }
    const pTools: [typeof V.tool, string, string][] = [
      ['sow', '播种', IC.sprout],
      ['water', '浇水', IC.water],
      ['fertilize', '施肥', IC.fert],
      ['prune', '修剪', IC.prune],
      ['clear_till', '开垦', IC.till],
    ];
    bottomBarHtml = `
      <div class="mode-bar glass">
        <button class="mode-back" id="b-exittool">‹ 返回</button>
        <div class="mode-tools">
          ${pTools.map(([id, lb, ic]) => `<button class="mt-btn ${V.tool === id ? 'on' : ''}" data-st="${id}">${ic}<span>${lb}</span></button>`).join('')}
        </div>
      </div>
    `;
  } else if (isBuildMode) {
    // STATE B (建造模式 · 替换原主导航)
    if (V.tool === 'build') {
      trayHtml += `
        <div class="sub-drawer glass">
          <div class="strip">${BUILD_CATALOG.map(b => `
            <button class="seed-item ${V.buildId === b.id ? 'active' : ''}" data-bd="${b.id}">
              <img src="${ASSETS[b.imgKey]}" alt="${b.name}" />
              <span class="si-n">${b.name}</span>
              <span class="si-c">${b.coins}金</span>
            </button>`).join('')}
          </div>
        </div>
      `;
    }
    bottomBarHtml = `
      <div class="mode-bar glass">
        <button class="mode-back" id="b-exittool">‹ 返回</button>
        <div class="mode-tools mode-tools-3">
          <button class="mt-btn ${V.tool === 'build' ? 'on' : ''}" id="b-place">${IC.build}<span>放置</span></button>
          <button class="mt-btn" id="b-rot"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M21 12a9 9 0 1 1-2.64-6.36"/><path d="M21 3v6h-6"/></svg><span>旋转</span></button>
          <button class="mt-btn ${V.tool === 'demolish' ? 'on' : ''}" id="b-demo"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="M6 6l1 14h10l1-14"/></svg><span>拆除</span></button>
        </div>
      </div>
    `;
  } else {
    // STATE A · 正常浏览庄园（极简主导航：种植 / 建造 / 育种 / 花艺 + 更多）
    if (V.morePopover) {
      const items = [
        ['map', '庄园地图', IC.map],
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
    const dock: [typeof V.mainTab, string, string][] = [
      ['plant', '种植', IC.sprout],
      ['build', '建造', IC.build],
      ['breed', '育种', IC.breed],
      ['florist', '花艺', IC.florist],
    ];
    bottomBarHtml = `
      <div class="dock-row">
        <div class="main-dock glass">
          ${dock.map(([id, lb, ic]) => {
            const on = (id === 'plant' && V.mainTab === 'plant') || (V.modal === id);
            return `<button class="dock-item ${on ? 'active' : ''}" data-dk="${id}">${ic}<span>${lb}</span></button>`;
          }).join('')}
        </div>
        <button class="menu-orb glass ${V.morePopover ? 'active' : ''}" id="b-more">${IC.menu}</button>
      </div>
    `;
  }

  const appEl = document.getElementById('app')!;
  appEl.classList.toggle('has-tray', Boolean(trayHtml));
  appEl.classList.toggle('has-batch', Boolean(V.tool === 'sow' && V.batchIds.size > 0));
  const nav = document.getElementById('hud-bottom')!;
  nav.innerHTML = `
    <div class="bottom-col">
      ${trayHtml}
      ${bottomBarHtml}
    </div>
  `;

  nav.querySelectorAll('[data-dk]').forEach(b => (b as HTMLElement).onclick = () => {
    const id = (b as HTMLElement).dataset.dk as typeof V.mainTab;
    V.morePopover = false;
    if (id === 'plant') {
      V.mainTab = 'plant';
      setTool('sow');
    } else if (id === 'build') {
      setTool('build');
    } else {
      openModal(id);
    }
  });
  const bm = document.getElementById('b-more');
  if (bm) bm.onclick = () => {
    V.morePopover = !V.morePopover;
    if (V.morePopover) { V.selectedPlotId = null; renderContextPill(); }
    renderBottomUI();
  };
  nav.querySelectorAll('[data-st]').forEach(b => (b as HTMLElement).onclick = () => setTool((b as HTMLElement).dataset.st as any));
  nav.querySelectorAll('[data-sd]').forEach(b => (b as HTMLElement).onclick = () => { V.seedId = (b as HTMLElement).dataset.sd!; renderBottomUI(); });
  nav.querySelectorAll('[data-bd]').forEach(b => (b as HTMLElement).onclick = () => { V.buildId = (b as HTMLElement).dataset.bd as BuiltKind; renderBottomUI(); });
  nav.querySelectorAll('[data-mi]').forEach(b => (b as HTMLElement).onclick = () => {
    const id = (b as HTMLElement).dataset.mi!;
    V.morePopover = false;
    if (id === 'photo') enterPhotoMode();
    else { openModal(id as any); renderBottomUI(); }
  });
  const ex = document.getElementById('b-exittool');
  if (ex) ex.onclick = () => { V.mainTab = 'plant'; setTool(null); };
  const bp = document.getElementById('b-place');
  if (bp) bp.onclick = () => setTool('build');
  const br = document.getElementById('b-rot');
  if (br) br.onclick = () => { V.buildRot = (V.buildRot + 1) % 4; toast('建造朝向已翻转'); };
  const bd = document.getElementById('b-demo');
  if (bd) bd.onclick = () => setTool(V.tool === 'demolish' ? 'build' : 'demolish');
  const bc = document.getElementById('b-bcancel');
  if (bc) bc.onclick = () => { V.batchIds.clear(); renderBottomUI(); };
  const bs = document.getElementById('b-bsow');
  if (bs) bs.onclick = () => {
    let ok = 0;
    for (const id of V.batchIds) { if (sowPlot(id, V.seedId, true)[0]) ok++; }
    if (ok > 0) {
      const fp = S.plots[Array.from(V.batchIds)[0]];
      if (fp) spawnBurst(fp.u, fp.v, '#b6db88', 12, 'dot');
      playTone([340, 460, 580], 'sine', 0.12, 0.045);
      toast(`批量播种完成：共播下 ${ok} 株（新芽破土而出）`);
      save();
    } else toast('种子不足或无可用地块', true);
    V.batchIds.clear(); renderTopHUD(); renderBottomUI();
  };
}

// Position-only updater for 60fps camera glide (NEVER destroys DOM buttons mid-click!)
function positionContextPill() {
  const el = document.getElementById('ctx-pill')!;
  const p = !V.tool && !V.photoMode && V.selectedPlotId ? S.plots[V.selectedPlotId] : null;
  if (!p) { el.classList.add('hidden'); return; }
  const scr = uvToScreen(p.u, p.v - 0.025);
  el.classList.remove('hidden');
  el.style.left = Math.max(106, Math.min(W - 106, scr.x)) + 'px';
  el.style.top = Math.max(115, Math.min(H - 135, scr.y)) + 'px';
}

// Contextual Floating Action Pill right above tapped plot (ONLY rebuilds DOM on selection/state change!)
function renderContextPill() {
  const el = document.getElementById('ctx-pill')!;
  const p = !V.tool && !V.photoMode && V.selectedPlotId ? S.plots[V.selectedPlotId] : null;
  if (!p) { el.classList.add('hidden'); return; }
  positionContextPill();

  const sp = getSp(p.speciesId);
  let btns: [string, string, boolean][] = [];
  if (p.built === 'path_cobble') btns = [['demolish', '拆除道路', false], ['buildHere', '建造', false]];
  else if (p.state === 'wilderness') btns = [['clear', '清理荒地', true], ['till', '开垦', false], ['buildHere', '建造', false]];
  else if (p.state === 'cleared') btns = [['till', '开垦翻土', true], ['sowHere', '播种', false], ['buildHere', '建造', false]];
  else if (p.state === 'tilled') btns = [['sowHere', '播种', true], ['water', '浇水', false], ['buildHere', '建造', false]];
  else btns = [p.state === 'blooming' ? ['harvest', '采收', true] : ['water', '浇水', true], ['fert', '施肥', false], ['prune', '修剪', false], ['detail', '详情', false]];

  const label = sp
    ? `${sp.name} · ${p.state === 'blooming' ? '盛花期' : p.state === 'growing' ? `生长期 ${Math.round(p.prog * 100)}%` : `幼苗 ${Math.round(p.prog * 100)}%`}`
    : p.built === 'path_cobble' ? '青石小径' : p.state === 'wilderness' ? '未开垦草地' : p.state === 'cleared' ? '已清理原土' : '已开垦沃土';

  el.innerHTML = `
    <div class="ctx-title">${label}</div>
    <div class="ctx-btns glass">${btns.map(([a, lb, pr]) => `<button class="ctx-b ${pr ? 'pri' : ''}" data-ca="${a}">${lb}</button>`).join('')}</div>
  `;
  el.querySelectorAll('[data-ca]').forEach(b => (b as HTMLElement).onclick = (e) => {
    e.stopPropagation();
    const act = (b as HTMLElement).dataset.ca!;
    if (act === 'detail') { V.selectedPlotId = null; renderContextPill(); openSheet(p.id); return; }
    if (act === 'sowHere') {
      V.selectedPlotId = null;
      const r = sowPlot(p.id, V.seedId, false);
      toast(r[1], !r[0]);
      if (r[0]) { save(); renderTopHUD(); renderRightOrbs(); }
      setTool('sow');
      return;
    }
    if (act === 'buildHere') { V.selectedPlotId = null; setTool('build'); return; }
    const r = act === 'clear' ? clearWilderness(p.id) : act === 'till' ? tillPlot(p.id) : act === 'water' ? waterPlot(p.id) : act === 'fert' ? fertPlot(p.id) : act === 'prune' ? prunePlot(p.id) : act === 'demolish' ? demolishOnPlot(p.id) : harvestPlot(p.id);
    toast(r[1], !r[0]);
    if (r[0]) { V.selectedPlotId = null; save(); renderContextPill(); renderTopHUD(); renderRightOrbs(); }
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
  const phTxt = p.ph < 6.4 ? `微酸性 (${p.ph.toFixed(1)})` : p.ph > 7.1 ? `微碱性 (${p.ph.toFixed(1)})` : `适宜 (${p.ph.toFixed(1)})`;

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
      <div class="sr"><span>土壤调色</span><div style="display:flex;gap:6px;"><button class="sbtn" data-sa="acid">调蓝 (${S.res.acid})</button><button class="sbtn" data-sa="alk">调粉 (${S.res.alk})</button></div></div>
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
    if (a === 'photo') { closeSheet(); cam.tu = p.u; cam.tv = p.v; cam.tzoom = 0.85; clampCam(); enterPhotoMode(); return; }
    if (a === 'acid' || a === 'alk') {
      if (a === 'acid' && S.res.acid <= 0) return toast('调酸剂不足', true);
      if (a === 'alk' && S.res.alk <= 0) return toast('调碱剂不足', true);
      if (a === 'acid') { S.res.acid--; p.ph = Math.max(5.4, +(p.ph - 0.9).toFixed(1)); }
      else { S.res.alk--; p.ph = Math.min(7.7, +(p.ph + 0.9).toFixed(1)); }
      toast(`土壤调至 pH ${p.ph.toFixed(1)}`); save(); renderSheet(); return;
    }
    const r = a === 'water' ? waterPlot(p.id) : a === 'fert' ? fertPlot(p.id) : a === 'prune' ? prunePlot(p.id) : a === 'poll' ? pollPlot(p.id) : harvestPlot(p.id);
    toast(r[1], !r[0]); if (r[0]) { save(); renderTopHUD(); renderRightOrbs(); renderSheet(); }
  });
}

// ===== Photo Mode & Modals =====
function enterPhotoMode() {
  V.photoMode = true; V.tool = null; V.selectedPlotId = null; closeSheet();
  document.getElementById('app')!.classList.add('photo-mode');
  const bar = document.getElementById('photo-bar')!;
  bar.classList.remove('hidden');
  bar.innerHTML = `<span style="font-size:12px;color:#f4e6c2;">庄园摄影取景（自由拖动缩放）</span><button class="pbtn" id="p-snap">保存相片</button><button class="sbtn" id="p-exit">退出</button>`;
  document.getElementById('p-snap')!.onclick = () => {
    const a = document.createElement('a'); a.href = canvas.toDataURL('image/png'); a.download = `flora-atelier-day${S.day}.png`; a.click();
    toast('庄园相片已保存！');
  };
  document.getElementById('p-exit')!.onclick = () => { V.photoMode = false; document.getElementById('app')!.classList.remove('photo-mode'); bar.classList.add('hidden'); };
}

function openModal(m: NonNullable<typeof V.modal>) {
  closeSheet(); V.modal = m; V.timePopover = false; V.morePopover = false;
  document.getElementById('backdrop')!.classList.remove('hidden');
  renderModal();
}
function closeModal() {
  V.modal = null; document.getElementById('backdrop')!.classList.add('hidden');
  if (['breed', 'florist', 'warehouse'].includes(V.mainTab)) V.mainTab = 'plant';
  renderTopHUD(); renderRightOrbs(); renderBottomUI();
}
document.getElementById('backdrop')!.addEventListener('click', e => { if ((e.target as HTMLElement).id === 'backdrop') closeModal(); });

function renderModal() {
  const m = document.getElementById('modal')!;
  const wrap = (title: string, html: string) => {
    m.innerHTML = `<div class="m-hd"><h2>${title}</h2><button class="xbtn" id="mc">×</button></div><div class="m-bd">${html}</div>`;
    document.getElementById('mc')!.onclick = closeModal;
  };

  if (V.modal === 'map') {
    const { mw, mh } = getMapDims();
    const vpW = Math.min(100, (W / mw) * 100), vpH = Math.min(100, (H / mh) * 100);
    const vpL = Math.max(0, Math.min(100 - vpW, cam.u * 100 - vpW / 2));
    const vpT = Math.max(0, Math.min(100 - vpH, cam.v * 100 - vpH / 2));
    const total = Object.keys(S.plots).length;
    const open = Object.values(S.plots).filter(p => isUnlocked(p.zoneId)).length;
    wrap('庄园全景地图', `
      <div style="font-size:12px;color:var(--sub);">核心庄园共 <strong style="color:var(--gold)">${total}</strong> 块可种可建土地（已开放 ${open} 格）。点击小地图任意区域移动镜头。</div>
      <div class="mm-box" id="mm-box">
        <img src="${ASSETS.estate_base}" alt="庄园地图" />
        <div class="mm-vp" style="left:${vpL}%;top:${vpT}%;width:${vpW}%;height:${vpH}%;"></div>
        ${ZONES.map(z => `<button class="mm-pin ${isUnlocked(z.id) ? '' : 'lock'}" style="left:${z.center[0] * 100}%;top:${z.center[1] * 100}%;" data-tp="${z.id}">${z.short}${isUnlocked(z.id) ? '' : '🔒'}</button>`).join('')}
      </div>
      ${ZONES.map(z => {
        const unl = isUnlocked(z.id);
        const cnt = zonePlotCount(z);
        const planted = Object.values(S.plots).filter(p => p.zoneId === z.id && Boolean(p.speciesId)).length;
        return `<div class="card ${unl ? 'ok' : ''}">
          <div style="display:flex;justify-content:space-between;align-items:center;">
            <div><strong>${z.name}</strong><div style="font-size:11px;color:var(--sub);">${z.sub}</div></div>
            <span class="tag">${unl ? '已开放' : `Lv.${z.lvl} 扩建`}</span>
          </div>
          <div style="font-size:11px;color:var(--sub);">${z.desc}</div>
          <div style="display:flex;justify-content:space-between;align-items:center;">
            <span style="font-size:11px;color:var(--gold);">${unl ? `在种 ${planted} / ${cnt} 格` : `需 ${z.coins}金 · ${z.wood}木 · ${z.stone}石`}</span>
            <div style="display:flex;gap:6px;">
              <button class="sbtn" data-tp="${z.id}">前往</button>
              ${unl ? '' : `<button class="pbtn" data-uz="${z.id}">立即扩建</button>`}
            </div>
          </div>
        </div>`;
      }).join('')}
    `);
    document.getElementById('mm-box')!.addEventListener('click', e => {
      if ((e.target as HTMLElement).closest('[data-tp]')) return;
      const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
      cam.tu = Math.max(0.08, Math.min(0.92, (e.clientX - rect.left) / rect.width));
      cam.tv = Math.max(0.12, Math.min(0.90, (e.clientY - rect.top) / rect.height));
      clampCam(); closeModal();
    });
    m.querySelectorAll('[data-tp]').forEach(b => (b as HTMLElement).onclick = () => {
      const z = ZONES.find(x => x.id === (b as HTMLElement).dataset.tp)!;
      cam.tu = z.center[0]; cam.tv = z.center[1]; cam.tzoom = 0.20; clampCam();
      closeModal(); toast(`已前往「${z.name}」`);
    });
    m.querySelectorAll('[data-uz]').forEach(b => (b as HTMLElement).onclick = () => {
      const z = ZONES.find(x => x.id === (b as HTMLElement).dataset.uz)!;
      if (S.res.coins < z.coins || S.res.wood < z.wood || S.res.stone < z.stone) return toast('金币或建材不足', true);
      S.res.coins -= z.coins; S.res.wood -= z.wood; S.res.stone -= z.stone;
      S.unlocked.push(z.id); S.stats.unlock++; addExp(90);
      playTone([440, 554, 659, 880], 'triangle', 0.22, 0.05);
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
      <div style="font-size:12px;color:var(--sub);">选择两种已采收花材培育双色新品（80 金币，获赠 3 粒限定种子）。</div>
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
      <div class="sr"><span>单指拖动</span><span>自由平移电影级 2.5D 庄园</span></div>
      <div class="sr"><span>双指捏合 / 滚轮</span><span>无级缩放远景全景 ↔ 近景赏花</span></div>
      <div class="sr"><span>点击空地 / 花卉</span><span>按情境弹出清理 / 开垦 / 播种 / 养护</span></div>
      <div class="sr"><span>选择播种后滑动</span><span>连续多选地块批量确认播种</span></div>
      <div class="sr"><span>长按花卉</span><span>拉近镜头并打开植物养护半屏</span></div>
      <div style="display:flex;gap:8px;margin-top:6px;">
        <button class="sbtn" id="b-mu" style="flex:1">${muted ? '开启音效' : '静音'}</button>
        <button class="sbtn" id="b-rs" style="flex:1;color:#f3a8a2;">重置庄园存档</button>
      </div>
    `);
    document.getElementById('b-mu')!.onclick = () => { muted = !muted; syncAmbientMute(); renderModal(); };
    document.getElementById('b-rs')!.onclick = () => { localStorage.removeItem(SAVE_KEY); S = createFreshState(); closeModal(); toast('庄园存档已重置'); };
  }
}

// ===== Main 60fps Loop =====
let lastT = performance.now(), simAcc = 0;
function frame(now: number) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, (now - lastT) / 1000);
  lastT = now;

  cam.u += (cam.tu - cam.u) * Math.min(1, dt * 10);
  cam.v += (cam.tv - cam.v) * Math.min(1, dt * 10);
  cam.zoom += (cam.tzoom - cam.zoom) * Math.min(1, dt * 10);

  simAcc += dt;
  if (simAcc >= 0.4) {
    const step = simAcc * S.scale; simAcc = 0;
    for (const p of Object.values(S.plots)) {
      if (p.state === 'wilderness' || p.built === 'path_cobble') continue;
      p.moisture = S.weather === 'rain' ? Math.min(100, p.moisture + step * 1.3) : Math.max(15, p.moisture - step * (p.speciesId ? 0.18 : 0.05));
      if (!p.speciesId || p.state === 'blooming') continue;
      const sp = getSp(p.speciesId); if (!sp) continue;
      const z = ZONES.find(x => x.id === p.zoneId);
      const bedMult = (p.built === 'bed_stone' || p.built === 'bed_wood' || p.built === 'trellis_arch') ? 1.15 : 1.0;
      const rate = (p.moisture >= 48 ? 1.2 : 0.55) * (p.fert ? 1.55 : 1) * (1 + (z?.bonus || 0)) * bedMult;
      p.prog = Math.min(1, p.prog + (step * rate) / sp.dur);
      p.state = p.prog >= 1 ? 'blooming' : p.prog >= 0.35 ? 'growing' : 'seedling';
    }
    if (V.sheetPlotId && V.sheetTab === 'growth') {
      const p = S.plots[V.sheetPlotId];
      const stEl = document.getElementById('sh-st'), moEl = document.getElementById('sh-mo');
      if (p && stEl) stEl.textContent = p.state === 'blooming' ? '盛花期 · 可采收' : p.state === 'growing' ? `生长期 · 孕蕾中 (${Math.round(p.prog * 100)}%)` : `幼苗期 (${Math.round(p.prog * 100)}%)`;
      if (p && moEl) moEl.textContent = `${Math.round(p.moisture)}% · pH ${p.ph.toFixed(1)}`;
    }
  }

  if (V.selectedPlotId) positionContextPill();
  renderWorld(now * 0.001, dt);
}

window.__cine = {
  setCam: (u: number, v: number, z: number) => { cam.u = cam.tu = u; cam.v = cam.tv = v; cam.zoom = cam.tzoom = z; clampCam(); },
  selectPlot: (id: string) => { V.selectedPlotId = id; renderContextPill(); },
  setTool, openSheet, openModal, clearWilderness, tillPlot, sowPlot, waterPlot, buildOnPlot, demolishOnPlot,
  stats: () => ({
    totalPlots: Object.keys(S.plots).length,
    states: Object.values(S.plots).reduce((a: any, p) => { a[p.state] = (a[p.state] || 0) + 1; return a; }, {}),
  }),
};

clampCam();
renderTopHUD();
renderRightOrbs();
renderBottomUI();
requestAnimationFrame(frame);
