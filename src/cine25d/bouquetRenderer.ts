// 2.5D Floral Atelier Workbench Renderer (Procedural Pleated Paper + Ribbon + Tinted Sprite Composite)
// Renders the exact 3 chosen flower stems (with true leaf-preserving colorVariant, star sheen,
// trait aura, spiral hand-tied geometry, wrapping paper & satin bow) on HTML5 Canvas — zero ctx.filter!

import {
  COLOR_VARIANT_DEFS,
  FLORAL_ROLE_LABELS,
  FLOWER_TRAIT_DEFS,
  speciesSpriteKey,
  WRAP_STYLE_DEFS,
} from '../core/catalog';
import type { BouquetEvaluation } from '../core/economy';
import { getSpecies } from '../core/simulation';
import type { BouquetStemSpec, GameStateV6, WrapStyle } from '../core/types';
import type { SpriteTintCache } from './tintMask';

export function renderBouquetWorkbenchCanvas(
  canvas: HTMLCanvasElement,
  state: GameStateV6,
  stems: BouquetStemSpec[],
  wrapStyle: WrapStyle,
  evaluation: BouquetEvaluation | null,
  imgs: Record<string, HTMLImageElement>,
  tintCache: SpriteTintCache,
): void {
  const dpr = Math.min(typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1, 2);
  const cssW = canvas.clientWidth || 348;
  const cssH = canvas.clientHeight || 216;
  canvas.width = Math.round(cssW * dpr);
  canvas.height = Math.round(cssH * dpr);

  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  const wrap = WRAP_STYLE_DEFS[wrapStyle] ?? WRAP_STYLE_DEFS.kraft_linen;
  const cx = cssW * 0.5;
  const tieY = cssH * 0.76;

  // 1. Warm Atelier Oak Workbench Backdrop + Vignette
  const bg = ctx.createLinearGradient(0, 0, 0, cssH);
  bg.addColorStop(0, '#23281e');
  bg.addColorStop(0.68, '#2d261d');
  bg.addColorStop(1, '#3b2e20');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, cssW, cssH);

  // Subtle wooden workbench surface grain line
  ctx.fillStyle = 'rgba(244, 222, 174, 0.07)';
  ctx.fillRect(0, cssH * 0.73, cssW, 1.2);

  // Soft studio spotlight halo behind bouquet
  const spot = ctx.createRadialGradient(cx, cssH * 0.44, 8, cx, cssH * 0.44, cssW * 0.38);
  spot.addColorStop(0, 'rgba(255, 240, 198, 0.18)');
  spot.addColorStop(1, 'rgba(255, 240, 198, 0)');
  ctx.fillStyle = spot;
  ctx.beginPath();
  ctx.arc(cx, cssH * 0.44, cssW * 0.38, 0, Math.PI * 2);
  ctx.fill();

  // 2. Back Layer of Pleated Artisan Wrapping Paper Fan
  ctx.save();
  ctx.fillStyle = 'rgba(12, 10, 8, 0.38)';
  ctx.beginPath();
  ctx.ellipse(cx, cssH * 0.90, 56, 10, 0, 0, Math.PI * 2);
  ctx.fill();

  // Left & right back pleated wings
  ctx.fillStyle = wrap.paperBack;
  ctx.strokeStyle = 'rgba(255,255,255,0.22)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(cx, tieY + 6);
  ctx.lineTo(cx - 86, cssH * 0.28);
  ctx.lineTo(cx - 42, cssH * 0.16);
  ctx.lineTo(cx, cssH * 0.22);
  ctx.lineTo(cx + 42, cssH * 0.16);
  ctx.lineTo(cx + 86, cssH * 0.28);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Inner darker fold crease
  ctx.fillStyle = wrap.paperFold;
  ctx.beginPath();
  ctx.moveTo(cx, tieY + 4);
  ctx.lineTo(cx - 54, cssH * 0.24);
  ctx.lineTo(cx, cssH * 0.28);
  ctx.lineTo(cx + 54, cssH * 0.24);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  // 3. Botanical Eucalyptus / Fern Collar Sprigs (framing behind stems)
  ctx.save();
  for (const side of [-1, 1]) {
    ctx.save();
    ctx.translate(cx + side * 12, tieY - 18);
    ctx.rotate(side * 0.56);
    ctx.strokeStyle = '#536e46';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.quadraticCurveTo(side * 8, -42, side * 18, -82);
    ctx.stroke();
    for (let lf = 1; lf <= 4; lf++) {
      const ly = -lf * 17;
      const lx = side * lf * 3.5;
      ctx.fillStyle = lf % 2 === 0 ? '#739864' : '#5f8252';
      ctx.beginPath();
      ctx.ellipse(lx - side * 6, ly, 6.5, 3.6, -side * 0.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(lx + side * 6, ly - 3, 6.5, 3.6, side * 0.5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
  ctx.restore();

  // 4. Spiral Hand-Tied Crossed Stems Below Tie Point
  const stemAngles = [-0.36, 0.36, 0];
  stems.forEach((_, idx) => {
    const ang = stemAngles[idx] ?? 0;
    ctx.save();
    ctx.translate(cx, tieY);
    ctx.rotate(ang);
    ctx.strokeStyle = '#4f703b';
    ctx.lineWidth = 3.4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(0, -18);
    ctx.lineTo(0, 32);
    ctx.stroke();
    ctx.restore();
  });

  // 5. Render Chosen 1..3 Flower Stems in Authentic Spiral Geometry!
  //    Order back-to-front: slot 1 (left angled), slot 2 (right angled), slot 0 (center focal hero)
  const slotLayout: { idx: number; dx: number; dy: number; rot: number; scale: number }[] = [
    { idx: 1, dx: -40, dy: -56, rot: -0.30, scale: 0.92 },
    { idx: 2, dx: 40, dy: -56, rot: 0.30, scale: 0.92 },
    { idx: 0, dx: 0, dy: -68, rot: 0.0, scale: 1.08 },
  ];

  if (stems.length === 0) {
    ctx.save();
    ctx.fillStyle = 'rgba(248, 238, 212, 0.52)';
    ctx.font = '500 12px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('点选下方花篮批次（建议：主花 + 配花 + 叶材）', cx, cssH * 0.44);
    ctx.restore();
  }

  for (const slot of slotLayout) {
    const stem = stems[slot.idx];
    if (!stem) continue;
    const sp = getSpecies(state, stem.speciesId);
    if (!sp) continue;

    const imgKey = speciesSpriteKey(sp, 6.6, slot.idx * 0.37);
    const baseImg = imgs[imgKey] || imgs.pl_rose;
    const sprite = tintCache.getTintedSprite(imgKey, baseImg, stem.colorVariant);
    const cDef = COLOR_VARIANT_DEFS[stem.colorVariant] ?? COLOR_VARIANT_DEFS.natural;

    const fx = cx + slot.dx;
    const fy = tieY + slot.dy;

    ctx.save();
    ctx.translate(fx, fy);
    ctx.rotate(slot.rot);

    // Trait & Mutant Glow Halo behind flower corolla
    if (stem.colorVariant !== 'natural' || stem.trait) {
      const aura = ctx.createRadialGradient(0, -12, 2, 0, -12, 42 * slot.scale);
      aura.addColorStop(
        0,
        stem.trait === 'nocturnal_glow' ? 'rgba(166, 226, 255, 0.65)' : cDef.glow,
      );
      aura.addColorStop(1, 'rgba(255, 240, 200, 0)');
      ctx.fillStyle = aura;
      ctx.beginPath();
      ctx.arc(0, -12, 42 * slot.scale, 0, Math.PI * 2);
      ctx.fill();
    }

    const sz = 78 * slot.scale;
    if (sprite && baseImg && baseImg.naturalWidth > 0) {
      const aspect = baseImg.naturalWidth / baseImg.naturalHeight;
      const w = sz * aspect;
      const h = sz;
      // Twin-bloom trait renders a charming offset companion blossom!
      if (stem.trait === 'twin_bloom') {
        ctx.save();
        ctx.translate(12, -6);
        ctx.rotate(0.24);
        ctx.scale(0.74, 0.74);
        ctx.drawImage(sprite, -w * 0.5, -h * 0.62, w, h);
        ctx.restore();
      }
      ctx.drawImage(sprite, -w * 0.5, -h * 0.62, w, h);
    } else {
      // Pure procedural botanical fallback if image is still decoding
      ctx.fillStyle = cDef.swatch;
      for (let p = 0; p < 6; p++) {
        const a = (p * Math.PI) / 3;
        ctx.beginPath();
        ctx.ellipse(Math.cos(a) * 12, -16 + Math.sin(a) * 12, 11, 8, a, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Sweet aroma rising scent ribbon
    if (stem.trait === 'sweet_aroma' || sp.aromatic) {
      ctx.strokeStyle = 'rgba(218, 248, 198, 0.62)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(-4, -32);
      ctx.bezierCurveTo(-12, -44, 8, -52, 2, -64);
      ctx.stroke();
    }

    // Dew shimmer crystalline droplets & 3★ star sparkles
    if (stem.stars >= 2 || stem.trait === 'dew_shimmer') {
      const starCnt = stem.stars === 3 ? 3 : 1;
      for (let si = 0; si < starCnt; si++) {
        const sx = (si - 1) * 14;
        const sy = -36 - (si % 2) * 8;
        const r = stem.stars === 3 ? 4.2 : 3.0;
        ctx.fillStyle = '#fff9d6';
        ctx.beginPath();
        ctx.moveTo(sx, sy - r);
        ctx.quadraticCurveTo(sx, sy, sx + r * 0.75, sy);
        ctx.quadraticCurveTo(sx, sy, sx, sy + r);
        ctx.quadraticCurveTo(sx, sy, sx - r * 0.75, sy);
        ctx.closePath();
        ctx.fill();
      }
    }

    ctx.restore();
  }

  // 6. Front Folded Wrapping Paper Collar + Satin Bow & Wax Seal
  ctx.save();
  // Lower cone body
  ctx.fillStyle = wrap.paperFront;
  ctx.strokeStyle = 'rgba(255,255,255,0.28)';
  ctx.lineWidth = 1.1;
  ctx.beginPath();
  ctx.moveTo(cx - 56, tieY - 30);
  ctx.quadraticCurveTo(cx, tieY - 12, cx + 56, tieY - 30);
  ctx.lineTo(cx + 22, tieY + 28);
  ctx.quadraticCurveTo(cx, tieY + 34, cx - 22, tieY + 28);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Asymmetric artisan lapel fold
  ctx.fillStyle = wrap.paperFold;
  ctx.beginPath();
  ctx.moveTo(cx - 56, tieY - 30);
  ctx.lineTo(cx - 8, tieY + 4);
  ctx.lineTo(cx - 22, tieY + 28);
  ctx.closePath();
  ctx.fill();

  // Satin Ribbon Waistband + Twin Loops + Trailing Tails
  ctx.strokeStyle = wrap.ribbon;
  ctx.lineWidth = 4.6;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(cx - 24, tieY + 3);
  ctx.quadraticCurveTo(cx, tieY + 7, cx + 24, tieY + 3);
  ctx.stroke();

  // Bow loops
  ctx.fillStyle = wrap.ribbon;
  ctx.strokeStyle = wrap.ribbonHighlight;
  ctx.lineWidth = 1;
  for (const dir of [-1, 1]) {
    ctx.beginPath();
    ctx.ellipse(cx + dir * 13, tieY + 3, 12, 6.2, dir * -0.22, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Trailing ribbon tail
    ctx.strokeStyle = wrap.ribbon;
    ctx.lineWidth = 3.4;
    ctx.beginPath();
    ctx.moveTo(cx + dir * 3, tieY + 5);
    ctx.quadraticCurveTo(cx + dir * 14, tieY + 20, cx + dir * 20, tieY + 34);
    ctx.stroke();
  }

  // Wax / Gold Foil Atelier Seal at Bow Knot
  ctx.fillStyle = wrap.seal;
  ctx.beginPath();
  ctx.arc(cx, tieY + 4, 5.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = wrap.ribbonHighlight;
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.restore();

  // 7. Top-Left Spiral Anatomy Checklist & Top-Right Live Itten Harmony Pill
  const hasFocal = stems.some((s) => s.floralRole === 'focal');
  const hasFiller = stems.some((s) => s.floralRole === 'filler');
  const hasFoliage = stems.some((s) => s.floralRole === 'foliage');
  const roleBadges: [string, boolean][] = [
    [FLORAL_ROLE_LABELS.focal.split(' ')[0], hasFocal],
    [FLORAL_ROLE_LABELS.filler.split(' ')[0], hasFiller],
    [FLORAL_ROLE_LABELS.foliage.split(' ')[0], hasFoliage],
  ];

  ctx.save();
  ctx.font = '600 11px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
  let rx = 10;
  for (const [label, active] of roleBadges) {
    const bw = 44;
    ctx.fillStyle = active ? 'rgba(138, 184, 96, 0.32)' : 'rgba(255, 255, 255, 0.08)';
    ctx.strokeStyle = active ? 'rgba(206, 242, 166, 0.85)' : 'rgba(255, 255, 255, 0.18)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(rx, 10, bw, 20, 999);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = active ? '#e9fad2' : 'rgba(245, 239, 226, 0.55)';
    ctx.textAlign = 'center';
    ctx.fillText(`${active ? '✓' : '·'}${label}`, rx + bw * 0.5, 24);
    rx += bw + 5;
  }

  if (evaluation) {
    const rightTxt = `${evaluation.themeLabel} · ${evaluation.score}分 · ${evaluation.val}金`;
    const tw = Math.min(188, ctx.measureText(rightTxt).width + 18);
    ctx.fillStyle = 'rgba(26, 24, 18, 0.86)';
    ctx.strokeStyle = 'rgba(244, 222, 166, 0.72)';
    ctx.beginPath();
    ctx.roundRect(cssW - tw - 10, 10, tw, 22, 999);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#fae29c';
    ctx.textAlign = 'center';
    ctx.fillText(rightTxt, cssW - tw * 0.5 - 10, 25);
  }
  ctx.restore();

  // Bottom stem chips showing exact genetic color/trait per slot
  if (stems.length > 0) {
    ctx.save();
    ctx.font = '500 10.5px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
    stems.forEach((st, idx) => {
      const sp = getSpecies(state, st.speciesId);
      const tIcon = st.trait ? FLOWER_TRAIT_DEFS[st.trait].icon : '';
      const cName = st.colorVariant !== 'natural' ? COLOR_VARIANT_DEFS[st.colorVariant].name : '';
      const txt = `${idx + 1}.${cName}${tIcon}${sp?.name.slice(-3) ?? ''} ${'★'.repeat(st.stars)}`;
      ctx.fillStyle = 'rgba(245, 239, 226, 0.82)';
      ctx.textAlign = idx === 0 ? 'left' : idx === 1 ? 'center' : 'right';
      const tx = idx === 0 ? 12 : idx === 1 ? cx : cssW - 12;
      ctx.fillText(txt, tx, cssH - 8);
    });
    ctx.restore();
  }
}
