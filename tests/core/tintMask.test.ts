import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  angularHueDiffDeg,
  measureLeafHueProtection,
  recolorCorollaRgba,
  rgbToHsvDeg,
} from '../../src/cine25d/tintMask';
import type { FlowerColorVariant } from '../../src/core/types';

const MUTATED_VARIANTS: FlowerColorVariant[] = [
  'frost_blue',
  'sunset_gold',
  'twilight_violet',
  'blush_sakura',
  'lunar_white',
];

function collectTsFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    const st = statSync(full);
    if (st.isDirectory()) out.push(...collectTsFiles(full));
    else if (full.endsWith('.ts')) out.push(full);
  }
  return out;
}

describe('Leaf-Preserving Offscreen OKLab Recoloring & Zero-ctx.filter Architecture Proof', () => {
  it('strictly preserves chlorophyll leaf hue (Delta H < 8 deg) while recoloring crimson, golden & ivory corollas', () => {
    // Construct a 12x12 botanical test sprite with:
    // - Rows 0..4: Petals (crimson rose, warm sunflower gold, ivory lily white)
    // - Rows 5..9: Chlorophyll green foliage across sunlit olive (50 deg) -> emerald (115 deg) -> cool jade (165 deg)
    // - Rows 10..11: Dark brown soil mound at root base
    const w = 12;
    const h = 12;
    const rgba = new Uint8ClampedArray(w * h * 4);

    const leafSamples: [number, number, number][] = [
      [142, 148, 52],  // sunlit warm olive-green leaf (~64 deg)
      [96, 152, 62],   // meadow leaf green (~97 deg)
      [64, 138, 72],   // deep rose calyx green (~126 deg)
      [52, 128, 96],   // eucalyptus / lavender cool sage leaf (~155 deg)
      [165, 172, 68],  // golden-hour lit leaf tip (~64 deg)
    ];
    const petalSamples: [number, number, number][] = [
      [228, 118, 136], // Juliet rose blush-coral
      [242, 236, 224], // Lily-of-the-valley ivory white
      [238, 186, 62],  // Sunflower golden ray floret
    ];

    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const idx = (y * w + x) * 4;
        if (y <= 4) {
          const [r, g, b] = petalSamples[(x + y) % petalSamples.length];
          rgba[idx] = r;
          rgba[idx + 1] = g;
          rgba[idx + 2] = b;
          rgba[idx + 3] = 255;
        } else if (y <= 9) {
          const [r, g, b] = leafSamples[(x + y) % leafSamples.length];
          rgba[idx] = r;
          rgba[idx + 1] = g;
          rgba[idx + 2] = b;
          rgba[idx + 3] = 255;
        } else {
          rgba[idx] = 88;
          rgba[idx + 1] = 62;
          rgba[idx + 2] = 40;
          rgba[idx + 3] = 255;
        }
      }
    }

    for (const variant of MUTATED_VARIANTS) {
      const recolored = recolorCorollaRgba(rgba, w, h, variant, '#92d2ff');
      const report = measureLeafHueProtection(rgba, recolored);
      expect(report.leafPixelCount).toBe(12 * 5);
      expect(report.maxHueDriftDeg).toBeLessThan(8);
      expect(report.meanHueDriftDeg).toBeLessThan(1);

      // Verify petals actually shifted toward the target variant!
      if (variant === 'frost_blue') {
        const pIdx = 0; // Rose coral pixel -> Frost Blue
        const { hDeg } = rgbToHsvDeg(recolored[pIdx], recolored[pIdx + 1], recolored[pIdx + 2]);
        expect(angularHueDiffDeg(hDeg, 208)).toBeLessThan(32);
      }
    }
  });

  it('verifies Delta H < 8 deg across real decoded public/assets/cine25d/pl_*.webp botanical sprites', () => {
    const assetsDir = join(process.cwd(), 'public/assets/cine25d');
    // Decode downsampled 64x64 RGBA buffers from real production WebP flower sprites via Python PIL
    const pyScript = `
import json, os, base64
from PIL import Image
assets = ${JSON.stringify(assetsDir)}
names = ['pl_rose.webp', 'pl_hydrangea.webp', 'pl_hydrangea_pink.webp', 'pl_sunflower.webp', 'pl_lily.webp', 'pl_cosmos.webp', 'pl_tulip.webp', 'pl_lavender.webp']
out = {}
for n in names:
    p = os.path.join(assets, n)
    if os.path.exists(p):
        im = Image.open(p).convert('RGBA').resize((64, 64), Image.Resampling.BILINEAR)
        out[n] = {'w': 64, 'h': 64, 'b64': base64.b64encode(im.tobytes()).decode('ascii')}
print(json.dumps(out))
`;
    const jsonStr = execFileSync('python3', ['-c', pyScript], { encoding: 'utf8' });
    const decoded = JSON.parse(jsonStr) as Record<string, { w: number; h: number; b64: string }>;
    const spriteNames = Object.keys(decoded);
    expect(spriteNames.length).toBeGreaterThanOrEqual(6);

    for (const name of spriteNames) {
      const { w, h, b64 } = decoded[name];
      const buf = Buffer.from(b64, 'base64');
      const srcRgba = new Uint8ClampedArray(buf.buffer, buf.byteOffset, buf.byteLength);

      for (const variant of MUTATED_VARIANTS) {
        const outRgba = recolorCorollaRgba(srcRgba, w, h, variant);
        const leafReport = measureLeafHueProtection(srcRgba, outRgba);
        expect(leafReport.leafPixelCount).toBeGreaterThan(20);
        expect(leafReport.maxHueDriftDeg).toBeLessThan(8);
      }
    }
  });

  it('asserts ZERO ctx.filter calls in src/, ZERO CSS filter: in UI templates, and ZERO .splice() in VFX pools', () => {
    const srcRoot = join(process.cwd(), 'src');
    const allTs = collectTsFiles(srcRoot);
    expect(allTs.length).toBeGreaterThan(10);

    let ctxFilterCount = 0;
    let inlineCssFilterCount = 0;

    for (const file of allTs) {
      const code = readFileSync(file, 'utf8');
      // Strip single-line and block comments so explanatory comments never false-positive
      const stripped = code
        .replace(/\/\*[\s\S]*?\*\//g, '')
        .replace(/\/\/.*$/gm, '');

      const matches = stripped.match(/\b[a-zA-Z0-9_$]+\.filter\s*=/g);
      if (matches) ctxFilterCount += matches.length;

      const cssFilterMatches = stripped.match(/style="[^"]*filter\s*:/g);
      if (cssFilterMatches) inlineCssFilterCount += cssFilterMatches.length;
    }

    expect(ctxFilterCount).toBe(0);
    expect(inlineCssFilterCount).toBe(0);

    // Assert zero `.splice(` GC churn in rendering & VFX hot-path modules
    const hotPathFiles = [
      join(srcRoot, 'cine25d/feelController.ts'),
      join(srcRoot, 'cine25d/livingWorld.ts'),
      join(srcRoot, 'cine25d/tintMask.ts'),
      join(srcRoot, 'cine25d/bouquetRenderer.ts'),
      join(srcRoot, 'cine25d/accessibilityBadges.ts'),
    ];
    let hotSpliceCount = 0;
    for (const hf of hotPathFiles) {
      const stripped = readFileSync(hf, 'utf8')
        .replace(/\/\*[\s\S]*?\*\//g, '')
        .replace(/\/\/.*$/gm, '');
      const sp = stripped.match(/\.splice\s*\(/g);
      if (sp) hotSpliceCount += sp.length;
    }
    expect(hotSpliceCount).toBe(0);
  });
});
