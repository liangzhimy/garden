// Film-Grade Contiguous CG Garden Bed & Cleared Turf Renderer (Photographic CG Texture Edition)
// - Samples REAL hand-painted golden-hour furrowed loam & weathered timber directly from estate_base.webp / tex_cleared.webp
// - Perspective-warps each plot quad via horizontal strip subdivision so furrows follow exact ground perspective
// - Auto-merges adjacent cells into seamless unified garden beds with organic grass-blended edges

import { hash2 } from '../core/catalog';
import type { PlotCell } from '../core/types';

export interface ScreenPt {
  x: number;
  y: number;
}

interface NeighborEdges {
  topOpen: boolean;
  rightOpen: boolean;
  bottomOpen: boolean;
  leftOpen: boolean;
}

let cachedBedSoilPatch: HTMLCanvasElement | null = null;
let cachedClearedSoilPatch: HTMLCanvasElement | null = null;

/**
 * Extract the actual hand-painted golden-hour furrowed soil from `estate_base.webp`'s central bed,
 * ortho-rectify its perspective trapezoid so furrows run strictly vertical, and mirror-tile vertically
 * (`0..180` + flipped `180..360`) so multi-row & multi-column beds have 100% unbroken continuous furrows!
 */
function getRealFurrowSoilPatch(estateBaseImg?: HTMLImageElement, texTilledImg?: HTMLImageElement): HTMLCanvasElement | null {
  if (cachedBedSoilPatch) return cachedBedSoilPatch;
  if (estateBaseImg && estateBaseImg.complete && estateBaseImg.naturalWidth > 0) {
    const sw = estateBaseImg.naturalWidth;
    const sh = estateBaseImg.naturalHeight;
    // Rectify 6 clean golden-hour furrows inside bed_center (left of the center divider plank at u=0.674)
    const half = document.createElement('canvas');
    half.width = 320;
    half.height = 160;
    const hg = half.getContext('2d')!;
    const rectStrips = 12;
    const vTop = 0.364;
    const vBot = 0.494;
    for (let i = 0; i < rectStrips; i++) {
      const t0 = i / rectStrips;
      const t1 = (i + 1) / rectStrips;
      const tMid = (t0 + t1) * 0.5;
      // Follow bed_center's exact left/right perspective edges in estate_base.webp
      const uL = 0.481 + (0.468 - 0.481) * tMid;
      const uR = 0.664 + (0.696 - 0.664) * tMid;
      const sx = uL * sw;
      const swStrip = (uR - uL) * sw;
      const sy = (vTop + (vBot - vTop) * t0) * sh;
      const shStrip = Math.max(1, (vBot - vTop) * (t1 - t0) * sh + 1.2);
      const dy = Math.floor(t0 * 160);
      const dh = Math.ceil((t1 - t0) * 160) + 1;
      hg.drawImage(estateBaseImg, sx, sy, swStrip, shStrip, 0, dy, 320, dh);
    }

    const c = document.createElement('canvas');
    c.width = 320;
    c.height = 320;
    const g = c.getContext('2d')!;
    // Top half (row even): rectified furrows 0..160
    g.drawImage(half, 0, 0, 320, 160);
    // Bottom half (row odd): vertically mirrored 160..320 -> exact C0 continuity at both y=160 and y=320!
    g.save();
    g.translate(0, 320);
    g.scale(1, -1);
    g.drawImage(half, 0, 0, 320, 160);
    g.restore();

    cachedBedSoilPatch = c;
    return c;
  }
  if (texTilledImg && texTilledImg.complete && texTilledImg.naturalWidth > 0) {
    const c = document.createElement('canvas');
    c.width = 320;
    c.height = 320;
    const g = c.getContext('2d')!;
    g.drawImage(texTilledImg, 0, 0, 256, 256, 0, 0, 320, 320);
    cachedBedSoilPatch = c;
    return c;
  }
  return null;
}

function getRealClearedPatch(texClearedImg?: HTMLImageElement): HTMLCanvasElement | null {
  if (cachedClearedSoilPatch) return cachedClearedSoilPatch;
  if (!texClearedImg || !texClearedImg.complete || texClearedImg.naturalWidth === 0) return null;
  const c = document.createElement('canvas');
  c.width = 320;
  c.height = 320;
  const g = c.getContext('2d')!;
  g.drawImage(texClearedImg, 0, 0, 320, 320, 0, 0, 160, 160);
  g.save();
  g.translate(320, 0);
  g.scale(-1, 1);
  g.drawImage(texClearedImg, 0, 0, 320, 320, 0, 0, 160, 160);
  g.restore();
  g.save();
  g.translate(0, 320);
  g.scale(1, -1);
  g.drawImage(c, 0, 0, 320, 160, 0, 0, 320, 160);
  g.restore();
  // Warm olive-earth tint so it harmonizes naturally with golden meadow grass
  g.globalCompositeOperation = 'multiply';
  g.fillStyle = 'rgba(196, 188, 152, 0.78)';
  g.fillRect(0, 0, 320, 320);
  cachedClearedSoilPatch = c;
  return c;
}

function lerpPt(a: ScreenPt, b: ScreenPt, t: number): ScreenPt {
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
}

function expandMergedCorners(
  pts: [ScreenPt, ScreenPt, ScreenPt, ScreenPt],
  edges: NeighborEdges,
  expandPx = 0.75,
): [ScreenPt, ScreenPt, ScreenPt, ScreenPt] {
  const cx = (pts[0].x + pts[1].x + pts[2].x + pts[3].x) * 0.25;
  const cy = (pts[0].y + pts[1].y + pts[2].y + pts[3].y) * 0.25;
  const out = pts.map((p) => ({ x: p.x, y: p.y })) as [ScreenPt, ScreenPt, ScreenPt, ScreenPt];

  const nudgeEdge = (i0: number, i1: number, px: number) => {
    for (const idx of [i0, i1]) {
      const dx = out[idx].x - cx;
      const dy = out[idx].y - cy;
      const len = Math.hypot(dx, dy) || 1;
      out[idx].x += (dx / len) * px;
      out[idx].y += (dy / len) * px;
    }
  };
  if (!edges.topOpen) nudgeEdge(0, 1, expandPx);
  if (!edges.rightOpen) nudgeEdge(1, 2, expandPx);
  if (!edges.bottomOpen) nudgeEdge(2, 3, expandPx);
  if (!edges.leftOpen) nudgeEdge(3, 0, expandPx);
  return out;
}

function traceQuad(ctx: CanvasRenderingContext2D, pts: [ScreenPt, ScreenPt, ScreenPt, ScreenPt]): void {
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  ctx.lineTo(pts[1].x, pts[1].y);
  ctx.lineTo(pts[2].x, pts[2].y);
  ctx.lineTo(pts[3].x, pts[3].y);
  ctx.closePath();
}

function getNeighborEdges(
  p: PlotCell,
  gridIndex: Map<string, PlotCell>,
  predicate: (other: PlotCell) => boolean,
): NeighborEdges {
  const check = (dr: number, dc: number): boolean => {
    const nb = gridIndex.get(`${p.quadId}_${p.r + dr}_${p.c + dc}`);
    return Boolean(nb && predicate(nb));
  };
  return {
    topOpen: !check(-1, 0),
    rightOpen: !check(0, 1),
    bottomOpen: !check(1, 0),
    leftOpen: !check(0, -1),
  };
}

/**
 * Perspective-warp sub-rect `[u0..u1, v0..v1]` of `tex` into an arbitrary oblique quad `pts[0..3]`
 * using 6 affine horizontal scan-strips (fast, zero WebGL overhead, true perspective convergence!).
 */
function drawPerspectiveQuadTexture(
  ctx: CanvasRenderingContext2D,
  tex: HTMLCanvasElement,
  pts: [ScreenPt, ScreenPt, ScreenPt, ScreenPt],
  alpha = 1.0,
  u0 = 0,
  u1 = 1,
  v0 = 0,
  v1 = 1,
): void {
  const strips = 6;
  const sx0 = u0 * tex.width;
  const sw = Math.max(2, (u1 - u0) * tex.width);
  const syBase = v0 * tex.height;
  const shTotal = Math.max(2, (v1 - v0) * tex.height);
  ctx.save();
  if (alpha < 0.999) ctx.globalAlpha = alpha;

  for (let i = 0; i < strips; i++) {
    const t0 = i / strips;
    const t1 = (i + 1) / strips;
    const tl = lerpPt(pts[0], pts[3], t0);
    const tr = lerpPt(pts[1], pts[2], t0);
    const bl = lerpPt(pts[0], pts[3], t1);

    // Expand strip clip slightly vertically to prevent inter-strip hairlines
    const blPad = lerpPt(pts[0], pts[3], Math.min(1, t1 + 0.025));
    const brPad = lerpPt(pts[1], pts[2], Math.min(1, t1 + 0.025));

    ctx.save();
    ctx.beginPath();
    ctx.moveTo(tl.x - 0.5, tl.y - 0.5);
    ctx.lineTo(tr.x + 0.5, tr.y - 0.5);
    ctx.lineTo(brPad.x + 0.5, brPad.y + 0.6);
    ctx.lineTo(blPad.x - 0.5, blPad.y + 0.6);
    ctx.closePath();
    ctx.clip();

    const sy = syBase + t0 * shTotal;
    const sh = Math.max(1, (t1 - t0) * shTotal);
    const ux = (tr.x - tl.x) / sw;
    const uy = (tr.y - tl.y) / sw;
    const vx = (bl.x - tl.x) / sh;
    const vy = (bl.y - tl.y) / sh;

    ctx.transform(ux, uy, vx, vy, tl.x - ux * sx0 - vx * sy, tl.y - uy * sx0 - vy * sy);
    const syCrop = Math.max(0, sy - 1);
    const shCrop = Math.min(tex.height - syCrop, sh + 2);
    ctx.drawImage(tex, sx0, syCrop, sw, shCrop, sx0, syCrop, sw, shCrop);
    ctx.restore();
  }
  ctx.restore();
}

/**
 * Draw an organic, painterly rustic weathered timber plank border along (a -> b)
 * matching the rough-hewn mossy oak/cedar borders of `bed_center` in `estate_base.webp`!
 */
function drawPainterlyTimberBorder(
  ctx: CanvasRenderingContext2D,
  a: ScreenPt,
  b: ScreenPt,
  thickness: number,
  isSunlitTopOrLeft: boolean,
  seed: number,
): void {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.hypot(dx, dy);
  if (len < 1) return;
  const angle = Math.atan2(dy, dx);

  ctx.save();
  ctx.translate(a.x, a.y);
  ctx.rotate(angle);

  // 1. Soft dappled grass ambient shadow outside the plank
  ctx.fillStyle = 'rgba(26, 20, 10, 0.42)';
  ctx.beginPath();
  ctx.roundRect(-1, -thickness * 0.35 + 1.5, len + 2, thickness + 2.6, 2);
  ctx.fill();

  // 2. Weathered dark oak side bark
  ctx.fillStyle = '#48301e';
  ctx.beginPath();
  ctx.roundRect(-0.5, -thickness * 0.45 + 0.7, len + 1, thickness + 0.6, 1.5);
  ctx.fill();

  // 3. Sunlit weathered cedar plank body with organic wood-knot tonal variation
  ctx.fillStyle = isSunlitTopOrLeft ? '#846042' : '#6e4e34';
  ctx.beginPath();
  ctx.roundRect(0, -thickness * 0.5, len, Math.max(2, thickness - 0.6), 1.4);
  ctx.fill();

  // Subtle wood-grain streaks & warm sunlight highlight along top bevel
  ctx.fillStyle = isSunlitTopOrLeft ? 'rgba(214, 182, 136, 0.52)' : 'rgba(186, 152, 108, 0.34)';
  ctx.fillRect(1, -thickness * 0.48, Math.max(1, len - 2), 1.1);

  // 4. Tiny organic grass-tuft & moss flecks overlapping the outer edge so timber sits IN the lawn!
  const tufts = Math.max(2, Math.floor(len / 14));
  for (let i = 0; i < tufts; i++) {
    const h = hash2(i, Math.round(seed * 97), 5);
    const gx = (i + 0.25 + h * 0.5) * (len / tufts);
    const gy = (h > 0.5 ? 1 : -1) * (thickness * 0.48);
    ctx.fillStyle = h > 0.45 ? 'rgba(116, 128, 68, 0.58)' : 'rgba(148, 156, 86, 0.48)';
    ctx.beginPath();
    ctx.ellipse(gx, gy, 2.2 + h * 1.4, 1.3, (h - 0.5) * 0.5, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
}

function drawRusticPeg(ctx: CanvasRenderingContext2D, pt: ScreenPt, size: number): void {
  const r = size * 0.5;
  ctx.save();
  ctx.fillStyle = 'rgba(24, 16, 8, 0.44)';
  ctx.beginPath();
  ctx.arc(pt.x + 0.8, pt.y + 1.4, r + 0.8, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#563922';
  ctx.beginPath();
  ctx.roundRect(pt.x - r, pt.y - r, size, size, 1.4);
  ctx.fill();

  ctx.fillStyle = '#9c7650';
  ctx.beginPath();
  ctx.roundRect(pt.x - r + 0.6, pt.y - r + 0.5, Math.max(1.4, size - 1.2), Math.max(1.4, size - 1.4), 1.0);
  ctx.fill();
  ctx.restore();
}

/**
 * Render `cleared` (除草平整) meadow plot:
 * Real painterly CG cleared topsoil softly blended into the golden grass + staked gardener's twine!
 */
export function drawContiguousClearedPlot(
  ctx: CanvasRenderingContext2D,
  p: PlotCell,
  pts: [ScreenPt, ScreenPt, ScreenPt, ScreenPt],
  span: number,
  gridIndex: Map<string, PlotCell>,
  texClearedImg?: HTMLImageElement,
): void {
  const edges = getNeighborEdges(
    p,
    gridIndex,
    (nb) => !nb.preTilled && nb.built !== 'path_cobble' && (nb.soilState === 'cleared' || nb.soilState === 'tilled'),
  );
  const expPts = expandMergedCorners(pts, edges, 0.75);
  const patch = getRealClearedPatch(texClearedImg);

  const cu0 = (p.c % 2) * 0.5;
  const rv0 = (p.r % 2) * 0.5;

  ctx.save();
  traceQuad(ctx, expPts);
  ctx.clip();
  if (patch) {
    drawPerspectiveQuadTexture(ctx, patch, expPts, 0.74, cu0, cu0 + 0.5, rv0, rv0 + 0.5);
  } else {
    ctx.fillStyle = 'rgba(112, 92, 60, 0.56)';
    ctx.fill();
  }
  // Soft inner grass-cut shadow along outer perimeter
  ctx.strokeStyle = 'rgba(38, 28, 14, 0.34)';
  ctx.lineWidth = 2.6;
  if (edges.topOpen) { ctx.beginPath(); ctx.moveTo(pts[0].x, pts[0].y); ctx.lineTo(pts[1].x, pts[1].y); ctx.stroke(); }
  if (edges.leftOpen) { ctx.beginPath(); ctx.moveTo(pts[3].x, pts[3].y); ctx.lineTo(pts[0].x, pts[0].y); ctx.stroke(); }
  ctx.restore();

  // Taut gardener's linen twine & wooden corner stakes on outer perimeter
  const drawTwine = (a: ScreenPt, b: ScreenPt) => {
    ctx.save();
    ctx.strokeStyle = 'rgba(92, 104, 56, 0.45)';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(242, 228, 190, 0.66)';
    ctx.lineWidth = 1.0;
    ctx.setLineDash([4, 3]);
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
    ctx.restore();
  };

  if (edges.topOpen) drawTwine(pts[0], pts[1]);
  if (edges.rightOpen) drawTwine(pts[1], pts[2]);
  if (edges.bottomOpen) drawTwine(pts[2], pts[3]);
  if (edges.leftOpen) drawTwine(pts[3], pts[0]);

  const pegSz = Math.max(3.4, Math.min(5.2, span * 0.088));
  if (edges.topOpen && edges.leftOpen) drawRusticPeg(ctx, pts[0], pegSz);
  if (edges.topOpen && edges.rightOpen) drawRusticPeg(ctx, pts[1], pegSz);
  if (edges.bottomOpen && edges.rightOpen) drawRusticPeg(ctx, pts[2], pegSz);
  if (edges.bottomOpen && edges.leftOpen) drawRusticPeg(ctx, pts[3], pegSz);
}

/**
 * Render `tilled` (已开垦木框沃土花畦) meadow plot:
 * Uses genuine hand-painted CG furrowed soil sampled from `estate_base.webp`'s central bed,
 * perspective-warped into each quad and framed by weathered, moss-flecked cedar planks!
 */
export function drawContiguousTilledBed(
  ctx: CanvasRenderingContext2D,
  p: PlotCell,
  pts: [ScreenPt, ScreenPt, ScreenPt, ScreenPt],
  span: number,
  gridIndex: Map<string, PlotCell>,
  estateBaseImg?: HTMLImageElement,
  texTilledImg?: HTMLImageElement,
): void {
  const edges = getNeighborEdges(
    p,
    gridIndex,
    (nb) => !nb.preTilled && nb.built !== 'path_cobble' && nb.soilState === 'tilled',
  );
  const expPts = expandMergedCorners(pts, edges, 0.85);
  const soilPatch = getRealFurrowSoilPatch(estateBaseImg, texTilledImg);
  const cu0 = (p.c % 2) * 0.5;
  const rv0 = (p.r % 2) * 0.5;

  ctx.save();
  traceQuad(ctx, expPts);
  ctx.clip();

  if (soilPatch) {
    drawPerspectiveQuadTexture(ctx, soilPatch, expPts, 0.96, cu0, cu0 + 0.5, rv0, rv0 + 0.5);
  } else {
    ctx.fillStyle = '#5c3d26';
    ctx.fill();
  }

  // Ecological moisture shading (wet = rich dark umber, dry = warm sunlit dust)
  if (p.moisture >= 72) {
    const wetAlpha = Math.min(0.36, ((p.moisture - 68) / 32) * 0.36);
    ctx.globalCompositeOperation = 'multiply';
    ctx.fillStyle = `rgba(38, 22, 10, ${wetAlpha})`;
    ctx.fill();
  } else if (p.moisture <= 32) {
    const dryAlpha = Math.min(0.18, ((36 - p.moisture) / 36) * 0.18);
    ctx.globalCompositeOperation = 'screen';
    ctx.fillStyle = `rgba(212, 188, 148, ${dryAlpha})`;
    ctx.fill();
  }

  // Recessed soil AO shadow cast inward by top/left wooden plank borders
  ctx.globalCompositeOperation = 'multiply';
  ctx.strokeStyle = 'rgba(28, 16, 6, 0.52)';
  ctx.lineWidth = Math.max(2.6, span * 0.085);
  if (edges.topOpen) {
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y + 1.2);
    ctx.lineTo(pts[1].x, pts[1].y + 1.2);
    ctx.stroke();
  }
  if (edges.leftOpen) {
    ctx.beginPath();
    ctx.moveTo(pts[3].x + 1.2, pts[3].y);
    ctx.lineTo(pts[0].x + 1.2, pts[0].y);
    ctx.stroke();
  }
  ctx.restore();

  // Outer Weathered Cedar Plank Frame + Moss/Grass Blending (ONLY on outer boundary!)
  const beamThick = Math.max(3.0, Math.min(5.4, span * 0.082));
  const seedBase = p.r * 7.3 + p.c * 13.1;
  if (edges.topOpen) drawPainterlyTimberBorder(ctx, pts[0], pts[1], beamThick, true, seedBase + 1);
  if (edges.leftOpen) drawPainterlyTimberBorder(ctx, pts[3], pts[0], beamThick, true, seedBase + 2);
  if (edges.rightOpen) drawPainterlyTimberBorder(ctx, pts[1], pts[2], beamThick, false, seedBase + 3);
  if (edges.bottomOpen) drawPainterlyTimberBorder(ctx, pts[2], pts[3], beamThick, false, seedBase + 4);

  const postSz = beamThick * 1.28;
  if (edges.topOpen && edges.leftOpen) drawRusticPeg(ctx, pts[0], postSz);
  if (edges.topOpen && edges.rightOpen) drawRusticPeg(ctx, pts[1], postSz);
  if (edges.bottomOpen && edges.rightOpen) drawRusticPeg(ctx, pts[2], postSz);
  if (edges.bottomOpen && edges.leftOpen) drawRusticPeg(ctx, pts[3], postSz);
}

/** Perspective-aligned contiguous cobblestone path tile */
export function drawContiguousCobblePath(
  ctx: CanvasRenderingContext2D,
  p: PlotCell,
  pts: [ScreenPt, ScreenPt, ScreenPt, ScreenPt],
  cobbleImg: HTMLImageElement | undefined,
  gridIndex: Map<string, PlotCell>,
): void {
  const edges = getNeighborEdges(p, gridIndex, (nb) => nb.built === 'path_cobble');
  const expPts = expandMergedCorners(pts, edges, 0.75);
  ctx.save();
  traceQuad(ctx, expPts);
  ctx.clip();
  const minX = Math.min(expPts[0].x, expPts[1].x, expPts[2].x, expPts[3].x);
  const maxX = Math.max(expPts[0].x, expPts[1].x, expPts[2].x, expPts[3].x);
  const minY = Math.min(expPts[0].y, expPts[1].y, expPts[2].y, expPts[3].y);
  const maxY = Math.max(expPts[0].y, expPts[1].y, expPts[2].y, expPts[3].y);
  if (cobbleImg && cobbleImg.complete && cobbleImg.naturalWidth > 0) {
    ctx.globalAlpha = 0.92;
    ctx.drawImage(cobbleImg, minX, minY, Math.max(8, maxX - minX), Math.max(8, maxY - minY));
  } else {
    ctx.fillStyle = '#9c9282';
    ctx.fill();
  }
  ctx.restore();

  ctx.save();
  ctx.strokeStyle = 'rgba(56, 52, 34, 0.45)';
  ctx.lineWidth = 1.8;
  if (edges.topOpen) { ctx.beginPath(); ctx.moveTo(pts[0].x, pts[0].y); ctx.lineTo(pts[1].x, pts[1].y); ctx.stroke(); }
  if (edges.rightOpen) { ctx.beginPath(); ctx.moveTo(pts[1].x, pts[1].y); ctx.lineTo(pts[2].x, pts[2].y); ctx.stroke(); }
  if (edges.bottomOpen) { ctx.beginPath(); ctx.moveTo(pts[2].x, pts[2].y); ctx.lineTo(pts[3].x, pts[3].y); ctx.stroke(); }
  if (edges.leftOpen) { ctx.beginPath(); ctx.moveTo(pts[3].x, pts[3].y); ctx.lineTo(pts[0].x, pts[0].y); ctx.stroke(); }
  ctx.restore();
}

/** Subtle warm-gold filigree corner L-brackets for clean tool-mode plot guidance */
export function drawPlotCornerBrackets(
  ctx: CanvasRenderingContext2D,
  pts: [ScreenPt, ScreenPt, ScreenPt, ScreenPt],
  strokeColor: string,
  fillColor: string | null = null,
  lw = 1.15,
): void {
  ctx.save();
  if (fillColor) {
    traceQuad(ctx, pts);
    ctx.fillStyle = fillColor;
    ctx.fill();
  }
  ctx.strokeStyle = strokeColor;
  ctx.lineWidth = lw;
  ctx.lineCap = 'round';
  const r = 0.24;
  for (let i = 0; i < 4; i++) {
    const curr = pts[i];
    const prev = pts[(i + 3) % 4];
    const next = pts[(i + 1) % 4];
    const pA = lerpPt(curr, prev, r);
    const pB = lerpPt(curr, next, r);
    ctx.beginPath();
    ctx.moveTo(pA.x, pA.y);
    ctx.lineTo(curr.x, curr.y);
    ctx.lineTo(pB.x, pB.y);
    ctx.stroke();
  }
  ctx.restore();
}
