// Progressive 2-Tier Panoramic World Tile Streamer for 《花屿手记 · Flora Atelier》
// - Instant-boot LOD0 overview (600x584, ~113KB) prevents black voids during fast drags
// - 4x4 high-res WebP chunks (each 600x584, total 2400x2336) loaded on-demand by camera frustum
// - Decoded off the main thread via createImageBitmap() for zero frame-drop panning

export const WORLD_WIDTH = 2400;
export const WORLD_HEIGHT = 2336;
export const WORLD_ASPECT = WORLD_WIDTH / WORLD_HEIGHT;
export const TILE_ROWS = 4;
export const TILE_COLS = 4;

type TileStatus = 'idle' | 'loading' | 'ready' | 'error';

interface WorldTile {
  r: number;
  c: number;
  key: string;
  url: string;
  u0: number;
  v0: number;
  u1: number;
  v1: number;
  status: TileStatus;
  source: CanvasImageSource | null;
  priority: number;
}

export interface StreamerStats {
  lod0Ready: boolean;
  readyTiles: number;
  loadingTiles: number;
  totalTiles: number;
  lastVisibleDrawn: number;
}

export class WorldChunkStreamer {
  private lod0: CanvasImageSource | null = null;
  private lod0Ready = false;
  private tiles: WorldTile[] = [];
  private queue: WorldTile[] = [];
  private activeLoads = 0;
  private readonly maxConcurrent = 3;
  private lastVisibleDrawn = 0;

  private readonly lod0Url: string;

  constructor(basePath = '/assets/cine25d/world') {
    const inlineAssets =
      typeof window !== 'undefined'
        ? (window as unknown as { __CINE_ASSETS__?: Record<string, string> }).__CINE_ASSETS__
        : undefined;
    this.lod0Url = inlineAssets?.world_lod0 || `${basePath}/world_lod0.webp`;
    this.loadLod0(this.lod0Url);

    for (let r = 0; r < TILE_ROWS; r++) {
      for (let c = 0; c < TILE_COLS; c++) {
        const inlineTile = inlineAssets?.[`tile_${r}_${c}`] || inlineAssets?.[`world_tile_${r}_${c}`];
        const url = inlineTile || (inlineAssets ? '' : `${basePath}/tile_${r}_${c}.webp`);
        this.tiles.push({
          r,
          c,
          key: `${r}_${c}`,
          url,
          u0: c / TILE_COLS,
          v0: r / TILE_ROWS,
          u1: (c + 1) / TILE_COLS,
          v1: (r + 1) / TILE_ROWS,
          status: url ? 'idle' : 'error',
          source: null,
          priority: 0,
        });
      }
    }

    // Immediately prioritize the 4 central manor courtyard chunks (r=1..2, c=1..2)
    this.requestTilesInRect(0.26, 0.26, 0.74, 0.74, 0, 0);
  }

  private loadLod0(url: string): void {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => {
      if (typeof createImageBitmap === 'function') {
        createImageBitmap(img)
          .then((bmp) => {
            this.lod0 = bmp;
            this.lod0Ready = true;
          })
          .catch(() => {
            this.lod0 = img;
            this.lod0Ready = true;
          });
      } else {
        this.lod0 = img;
        this.lod0Ready = true;
      }
    };
    img.src = url;
  }

  /** Update visible camera UV frustum and schedule on-demand chunk streaming + velocity prefetch */
  public requestTilesInRect(
    u0: number,
    v0: number,
    u1: number,
    v1: number,
    velU = 0,
    velV = 0,
  ): void {
    // Expand frustum slightly in movement direction for seamless predictive prefetching
    const padU = 0.08 + Math.min(0.14, Math.abs(velU) * 0.22);
    const padV = 0.08 + Math.min(0.14, Math.abs(velV) * 0.22);
    const minU = Math.max(0, u0 - (velU < 0 ? padU : 0.06));
    const maxU = Math.min(1, u1 + (velU > 0 ? padU : 0.06));
    const minV = Math.max(0, v0 - (velV < 0 ? padV : 0.06));
    const maxV = Math.min(1, v1 + (velV > 0 ? padV : 0.06));
    const centerU = (u0 + u1) * 0.5;
    const centerV = (v0 + v1) * 0.5;

    let queueChanged = false;
    for (const tile of this.tiles) {
      if (tile.status !== 'idle') continue;
      const intersects =
        tile.u1 >= minU && tile.u0 <= maxU && tile.v1 >= minV && tile.v0 <= maxV;
      if (!intersects) continue;

      const tcu = (tile.u0 + tile.u1) * 0.5;
      const tcv = (tile.v0 + tile.v1) * 0.5;
      const dist = Math.hypot(tcu - centerU, tcv - centerV);
      tile.priority = 10 - dist;
      tile.status = 'loading';
      this.queue.push(tile);
      queueChanged = true;
    }

    if (queueChanged) {
      this.queue.sort((a, b) => b.priority - a.priority);
    }
    this.pumpQueue();
  }

  private pumpQueue(): void {
    while (this.activeLoads < this.maxConcurrent && this.queue.length > 0) {
      const tile = this.queue.shift()!;
      this.activeLoads += 1;
      void this.fetchAndDecodeTile(tile);
    }
  }

  private async fetchAndDecodeTile(tile: WorldTile): Promise<void> {
    try {
      const isDataUri = tile.url.startsWith('data:');
      if (!isDataUri && typeof fetch === 'function' && typeof createImageBitmap === 'function') {
        const res = await fetch(tile.url);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const blob = await res.blob();
        const bmp = await createImageBitmap(blob);
        tile.source = bmp;
        tile.status = 'ready';
      } else {
        await new Promise<void>((resolve, reject) => {
          const im = new Image();
          im.decoding = 'async';
          im.onload = () => {
            if (typeof createImageBitmap === 'function') {
              createImageBitmap(im)
                .then((bmp) => {
                  tile.source = bmp;
                  tile.status = 'ready';
                  resolve();
                })
                .catch(() => {
                  tile.source = im;
                  tile.status = 'ready';
                  resolve();
                });
            } else {
              tile.source = im;
              tile.status = 'ready';
              resolve();
            }
          };
          im.onerror = () => reject(new Error('Image load error'));
          im.src = tile.url;
        });
      }
    } catch {
      tile.status = 'error';
    } finally {
      this.activeLoads = Math.max(0, this.activeLoads - 1);
      this.pumpQueue();
    }
  }

  /**
   * Render visible world background with LOD0 fallback + frustum-culled high-res chunks.
   */
  public draw(
    ctx: CanvasRenderingContext2D,
    tlX: number,
    tlY: number,
    mw: number,
    mh: number,
    viewW: number,
    viewH: number,
    velU = 0,
    velV = 0,
  ): void {
    // Compute visible UV frustum
    const u0 = Math.max(0, (0 - tlX) / mw);
    const v0 = Math.max(0, (0 - tlY) / mh);
    const u1 = Math.min(1, (viewW - tlX) / mw);
    const v1 = Math.min(1, (viewH - tlY) / mh);

    this.requestTilesInRect(u0, v0, u1, v1, velU, velV);

    // Always draw crisp LOD0 overview underneath if any intersecting tile is still streaming
    if (this.lod0 && this.lod0Ready) {
      ctx.drawImage(this.lod0, tlX, tlY, mw, mh);
    }

    // Frustum-culled high-res chunk pass
    let drawn = 0;
    const tileW = mw / TILE_COLS;
    const tileH = mh / TILE_ROWS;

    for (const tile of this.tiles) {
      if (tile.status !== 'ready' || !tile.source) continue;
      if (tile.u1 < u0 || tile.u0 > u1 || tile.v1 < v0 || tile.v0 > v1) continue;

      // Pixel-snap with tiny 0.6px overlap on interior seams to eliminate sub-pixel hairline gaps
      const dx = Math.floor(tlX + tile.c * tileW);
      const dy = Math.floor(tlY + tile.r * tileH);
      const dw = Math.ceil(tlX + (tile.c + 1) * tileW) - dx;
      const dh = Math.ceil(tlY + (tile.r + 1) * tileH) - dy;
      ctx.drawImage(tile.source, dx, dy, dw, dh);
      drawn += 1;
    }
    this.lastVisibleDrawn = drawn;
  }

  public getLod0Url(): string {
    return this.lod0Url;
  }

  public getTileSource(r: number, c: number): CanvasImageSource | null {
    const t = this.tiles[r * TILE_COLS + c];
    return t && t.status === 'ready' ? t.source : null;
  }

  public stats(): StreamerStats {
    let readyTiles = 0;
    let loadingTiles = 0;
    for (const t of this.tiles) {
      if (t.status === 'ready') readyTiles += 1;
      else if (t.status === 'loading') loadingTiles += 1;
    }
    return {
      lod0Ready: this.lod0Ready,
      readyTiles,
      loadingTiles,
      totalTiles: this.tiles.length,
      lastVisibleDrawn: this.lastVisibleDrawn,
    };
  }
}
