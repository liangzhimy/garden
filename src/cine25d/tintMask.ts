// Botanical Corolla-Masked OKLab Recoloring & Pre-Baked ImageBitmap Cache
// - Strictly preserves chlorophyll green leaves/stems (Delta H < 8 deg; 0 deg in core foliage band!)
// - Zero `ctx.filter` usage anywhere in the rendering pipeline
// - Pure RGBA buffer core (`recolorCorollaRgba`) runs deterministically in both Browser & Node/Vitest

import { COLOR_VARIANT_DEFS } from '../core/catalog';
import type { FlowerColorVariant } from '../core/types';

export interface RgbColor {
  r: number; // 0..255
  g: number; // 0..255
  b: number; // 0..255
}

export interface OklabColor {
  L: number;
  a: number;
  b: number;
}

function srgbChannelToLinear(c255: number): number {
  const c = c255 / 255;
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}

function linearChannelToSrgb255(lin: number): number {
  const c = Math.max(0, Math.min(1, lin));
  const s = c <= 0.0031308 ? 12.92 * c : 1.055 * Math.pow(c, 1 / 2.4) - 0.055;
  return Math.max(0, Math.min(255, Math.round(s * 255)));
}

export function srgbToOklab(r255: number, g255: number, b255: number): OklabColor {
  const r = srgbChannelToLinear(r255);
  const g = srgbChannelToLinear(g255);
  const b = srgbChannelToLinear(b255);

  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);

  return {
    L: 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    a: 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    b: 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  };
}

export function oklabToSrgb(L: number, a: number, b: number): RgbColor {
  const l_ = L + 0.3963377774 * a + 0.2158037573 * b;
  const m_ = L - 0.1055613458 * a - 0.0638541728 * b;
  const s_ = L - 0.0894841775 * a - 1.291485548 * b;

  const l = l_ * l_ * l_;
  const m = m_ * m_ * m_;
  const s = s_ * s_ * s_;

  const rLin = +4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s;
  const gLin = -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s;
  const bLin = -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s;

  return {
    r: linearChannelToSrgb255(rLin),
    g: linearChannelToSrgb255(gLin),
    b: linearChannelToSrgb255(bLin),
  };
}

export function rgbToHsvDeg(r255: number, g255: number, b255: number): {
  hDeg: number;
  s: number;
  v: number;
} {
  const r = r255 / 255;
  const g = g255 / 255;
  const b = b255 / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const d = max - min;
  const v = max;
  const s = max <= 1e-6 ? 0 : d / max;
  let h = 0;
  if (d > 1e-6) {
    if (max === r) h = ((g - b) / d + (g < b ? 6 : 0)) * 60;
    else if (max === g) h = ((b - r) / d + 2) * 60;
    else h = ((r - g) / d + 4) * 60;
  }
  return { hDeg: h, s, v };
}

export function angularHueDiffDeg(h1: number, h2: number): number {
  const d = Math.abs(h1 - h2) % 360;
  return d > 180 ? 360 - d : d;
}

function parseHexSwatch(hex: string): RgbColor {
  const clean = hex.replace('#', '');
  return {
    r: parseInt(clean.slice(0, 2), 16) || 240,
    g: parseInt(clean.slice(2, 4), 16) || 220,
    b: parseInt(clean.slice(4, 6), 16) || 200,
  };
}

/**
 * Determine whether a pixel belongs to botanical green foliage/calyx/stem (`true` = strictly protected).
 */
export function isFoliageLeafPixel(r255: number, g255: number, b255: number): boolean {
  const { hDeg, s, v } = rgbToHsvDeg(r255, g255, b255);
  if (v < 0.08 || s < 0.09) return false;
  // Core chlorophyll band (54..174 deg) with green dominance over red/blue
  if (hDeg >= 54 && hDeg <= 174 && g255 >= r255 * 0.86 && g255 >= b255 * 0.94) {
    return true;
  }
  // Golden-hour sunlit warm olive-green leaf highlights (48..54 deg where green >= red * 0.95)
  if (hDeg >= 48 && hDeg < 54 && g255 >= r255 * 0.95 && g255 > b255 * 1.15) {
    return true;
  }
  return false;
}

/**
 * Compute botanical corolla mask weight [0..1] for pixel (r, g, b, a) at vertical coordinate `y / height`.
 * Returns 0.0 for leaves, stems, soil mound, and dark seed-disk centers.
 */
export function computeCorollaMaskWeight(
  r255: number,
  g255: number,
  b255: number,
  a255: number,
  yNorm = 0.35,
): number {
  if (a255 < 10) return 0;
  if (isFoliageLeafPixel(r255, g255, b255)) return 0;

  const { hDeg, s, v } = rgbToHsvDeg(r255, g255, b255);
  // Deep shadow / dark stamen or capitulum center disk
  if (v < 0.27) return 0;
  // Earthy brown soil mound / bark / sunflower dark center disk
  if (hDeg >= 14 && hDeg <= 55 && v < 0.52 && s < 0.68) return 0;
  // Root-ball soil base at bottom of botanical sprite
  if (yNorm > 0.80 && hDeg >= 12 && hDeg <= 175 && v < 0.68) return 0;

  // Smooth transition near dark shadow threshold
  return Math.max(0, Math.min(1, (v - 0.27) / 0.15));
}

/**
 * Pure RGBA pixel-buffer recoloring with strict chlorophyll leaf protection (Delta H < 8 deg).
 * Also supports optional bi-color gradient for hybrid cultivars (`secondarySwatchHex`).
 */
export function recolorCorollaRgba(
  src: Uint8ClampedArray,
  width: number,
  height: number,
  variant: FlowerColorVariant,
  secondarySwatchHex?: string,
): Uint8ClampedArray {
  if (variant === 'natural' && !secondarySwatchHex) {
    return new Uint8ClampedArray(src);
  }

  const out = new Uint8ClampedArray(src);
  const def = COLOR_VARIANT_DEFS[variant] ?? COLOR_VARIANT_DEFS.frost_blue;
  const swRgb = parseHexSwatch(def.swatch);
  const swLab = srgbToOklab(swRgb.r, swRgb.g, swRgb.b);
  const swChroma = Math.max(0.02, Math.hypot(swLab.a, swLab.b));
  const uA = swLab.a / swChroma;
  const uB = swLab.b / swChroma;

  let secUA = uA;
  let secUB = uB;
  let secChroma = swChroma;
  if (secondarySwatchHex) {
    const secRgb = parseHexSwatch(secondarySwatchHex);
    const secLab = srgbToOklab(secRgb.r, secRgb.g, secRgb.b);
    secChroma = Math.max(0.02, Math.hypot(secLab.a, secLab.b));
    secUA = secLab.a / secChroma;
    secUB = secLab.b / secChroma;
  }

  const invH = height > 0 ? 1 / height : 0;
  const invW = width > 0 ? 1 / width : 0;

  for (let y = 0; y < height; y++) {
    const yNorm = y * invH;
    const rowOff = y * width * 4;
    for (let x = 0; x < width; x++) {
      const i = rowOff + x * 4;
      const a = src[i + 3];
      if (a < 10) continue;

      const r = src[i];
      const g = src[i + 1];
      const b = src[i + 2];

      const w = computeCorollaMaskWeight(r, g, b, a, yNorm);
      if (w <= 0.001) continue;

      const lab = srgbToOklab(r, g, b);
      const origC = Math.hypot(lab.a, lab.b);

      let targetL = lab.L;
      let targetA = lab.a;
      let targetB = lab.b;

      if (def.isAchromatic) {
        // Lunar White: luminous pearl-silver petals while preserving delicate shadow folds
        targetL = Math.min(0.97, lab.L + def.lightnessShift * (1 - lab.L * 0.65));
        const silverC = origC * def.chromaScale + 0.01;
        targetA = -0.004;
        targetB = -silverC;
      } else {
        // Blend primary vs optional hybrid secondary hue across petal radial/vertical gradient
        let dirA = uA;
        let dirB = uB;
        let refC = swChroma;
        if (secondarySwatchHex) {
          const xNorm = x * invW;
          const gradT = Math.max(0, Math.min(1, (1 - yNorm) * 0.65 + Math.abs(xNorm - 0.5) * 0.7));
          if (variant === 'natural') {
            // Hybrid bi-color accent on natural hybrid sprite
            dirA = secUA;
            dirB = secUB;
            refC = secChroma;
          } else {
            dirA = uA * (1 - gradT * 0.45) + secUA * (gradT * 0.45);
            dirB = uB * (1 - gradT * 0.45) + secUB * (gradT * 0.45);
            const norm = Math.hypot(dirA, dirB) || 1;
            dirA /= norm;
            dirB /= norm;
          }
        }

        const toneCurve = Math.sin(Math.PI * Math.max(0.08, Math.min(0.94, lab.L)));
        const infusedC = refC * 0.82 * toneCurve;
        const newC =
          origC >= 0.045
            ? Math.min(0.24, Math.max(origC * def.chromaScale, infusedC * 0.85))
            : infusedC * 0.88;

        targetL = Math.max(0.18, Math.min(0.96, lab.L + def.lightnessShift * (1 - lab.L * 0.5)));
        targetA = dirA * newC;
        targetB = dirB * newC;
      }

      const finL = lab.L + (targetL - lab.L) * w;
      const finA = lab.a + (targetA - lab.a) * w;
      const finB = lab.b + (targetB - lab.b) * w;
      const rgb = oklabToSrgb(finL, finA, finB);

      out[i] = rgb.r;
      out[i + 1] = rgb.g;
      out[i + 2] = rgb.b;
    }
  }

  return out;
}

/**
 * Diagnostic helper for `tintMask.test.ts`: measures max and mean hue drift (degrees) across all leaf pixels.
 */
export function measureLeafHueProtection(
  originalRgba: Uint8ClampedArray,
  recoloredRgba: Uint8ClampedArray,
): { leafPixelCount: number; maxHueDriftDeg: number; meanHueDriftDeg: number } {
  let leafPixelCount = 0;
  let maxHueDriftDeg = 0;
  let sumDrift = 0;

  for (let i = 0; i < originalRgba.length; i += 4) {
    const a = originalRgba[i + 3];
    if (a < 25) continue;
    const r0 = originalRgba[i];
    const g0 = originalRgba[i + 1];
    const b0 = originalRgba[i + 2];
    if (!isFoliageLeafPixel(r0, g0, b0)) continue;

    leafPixelCount += 1;
    const h0 = rgbToHsvDeg(r0, g0, b0).hDeg;
    const h1 = rgbToHsvDeg(recoloredRgba[i], recoloredRgba[i + 1], recoloredRgba[i + 2]).hDeg;
    const drift = angularHueDiffDeg(h0, h1);
    sumDrift += drift;
    if (drift > maxHueDriftDeg) maxHueDriftDeg = drift;
  }

  return {
    leafPixelCount,
    maxHueDriftDeg,
    meanHueDriftDeg: leafPixelCount > 0 ? sumDrift / leafPixelCount : 0,
  };
}

/**
 * Offscreen `ImageBitmap` + Canvas cache for zero-`ctx.filter` 60fps botanical sprite rendering.
 */
export class SpriteTintCache {
  private bitmapCache = new Map<string, CanvasImageSource>();
  private iconUrlCache = new Map<string, string>();
  private pendingBitmapKeys = new Set<string>();

  public getTintedSprite(
    imgKey: string,
    baseImg: HTMLImageElement | undefined,
    variant: FlowerColorVariant = 'natural',
    secondarySwatchHex?: string,
  ): CanvasImageSource | null {
    if (!baseImg || !baseImg.complete || baseImg.naturalWidth === 0) return null;
    if (variant === 'natural' && !secondarySwatchHex) return baseImg;

    const cacheKey = `${imgKey}__${variant}__${secondarySwatchHex ?? ''}`;
    const hit = this.bitmapCache.get(cacheKey);
    if (hit) return hit;

    const w = baseImg.naturalWidth;
    const h = baseImg.naturalHeight;
    const off = document.createElement('canvas');
    off.width = w;
    off.height = h;
    const g = off.getContext('2d', { willReadFrequently: true });
    if (!g) return baseImg;

    g.drawImage(baseImg, 0, 0, w, h);
    try {
      const imgData = g.getImageData(0, 0, w, h);
      const recolored = recolorCorollaRgba(imgData.data, w, h, variant, secondarySwatchHex);
      const outData = new ImageData(new Uint8ClampedArray(recolored), w, h);
      g.putImageData(outData, 0, 0);
    } catch {
      // Fallback if tainted canvas in exotic environment
      this.bitmapCache.set(cacheKey, baseImg);
      return baseImg;
    }

    // Store offscreen canvas immediately so current frame renders with zero flicker,
    // then promote to GPU-backed ImageBitmap asynchronously!
    this.bitmapCache.set(cacheKey, off);
    if (typeof createImageBitmap === 'function' && !this.pendingBitmapKeys.has(cacheKey)) {
      this.pendingBitmapKeys.add(cacheKey);
      createImageBitmap(off)
        .then((bmp) => {
          this.bitmapCache.set(cacheKey, bmp);
        })
        .catch(() => {
          // keep offscreen canvas
        })
        .finally(() => {
          this.pendingBitmapKeys.delete(cacheKey);
        });
    }

    return off;
  }

  /** Returns a cached leaf-protected Data URL for HTML `<img>` thumbnails (eliminating CSS filter too!) */
  public getTintedIconUrl(
    imgKey: string,
    baseImg: HTMLImageElement | undefined,
    fallbackSrc: string,
    variant: FlowerColorVariant = 'natural',
  ): string {
    if (variant === 'natural' || !baseImg || !baseImg.complete || baseImg.naturalWidth === 0) {
      return fallbackSrc;
    }
    const cacheKey = `ico_${imgKey}__${variant}`;
    const hit = this.iconUrlCache.get(cacheKey);
    if (hit) return hit;

    const src = this.getTintedSprite(imgKey, baseImg, variant);
    if (!src) return fallbackSrc;

    const thumb = document.createElement('canvas');
    const maxDim = 96;
    const scale = Math.min(1, maxDim / Math.max(baseImg.naturalWidth, baseImg.naturalHeight));
    thumb.width = Math.max(16, Math.round(baseImg.naturalWidth * scale));
    thumb.height = Math.max(16, Math.round(baseImg.naturalHeight * scale));
    const tg = thumb.getContext('2d');
    if (!tg) return fallbackSrc;
    tg.drawImage(src, 0, 0, thumb.width, thumb.height);
    const url = thumb.toDataURL('image/png');
    this.iconUrlCache.set(cacheKey, url);
    return url;
  }

  public stats(): { cachedCount: number; iconCount: number } {
    return { cachedCount: this.bitmapCache.size, iconCount: this.iconUrlCache.size };
  }
}
