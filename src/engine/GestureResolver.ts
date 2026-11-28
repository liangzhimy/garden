import type { InteractionMode } from '../types/game';

export interface PointerSnapshot {
  id: number;
  x: number;
  y: number;
  startX: number;
  startY: number;
  downAt: number;
  button: number;
}

export interface BoxRect {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

export interface GestureCallbacks {
  onPan: (dx: number, dy: number) => void;
  onPinchZoom: (deltaZoom: number, centerX: number, centerY: number) => void;
  onTap: (x: number, y: number) => void;
  onLongPress: (x: number, y: number) => void;
  onBrushPoint: (x: number, y: number, isStart: boolean) => void;
  onBrushEnd: () => void;
  onBoxUpdate: (rect: BoxRect | null) => void;
  onBoxCommit: (rect: BoxRect) => void;
  onBuildMove: (x: number, y: number) => void;
  onEdgePanVector?: (vx: number, vy: number) => void;
}

const TAP_MAX_DIST = 10;
const LONG_PRESS_MS = 430;
const EDGE_MARGIN_PX = 52;

/**
 * Pure multi-touch / pointer gesture conflict resolver.
 * - Browse mode: 1-finger pan / tap / long-press; 2-finger pan + pinch zoom.
 * - Tool mode: 1-finger brush paint across plots (no accidental camera pan); 2-finger pan + pinch zoom!
 * - BoxSelect mode: 1-finger rectangular selection; 2-finger pan + pinch zoom!
 * - Build mode: 1-finger positions structure footprint; 2-finger pan + pinch zoom!
 * - Desktop convenience: right/middle button drag always pans camera; wheel always zooms.
 */
export class GestureResolver {
  private mode: InteractionMode = 'browse';
  private pointers: Map<number, PointerSnapshot> = new Map();
  private callbacks: GestureCallbacks;
  private isTwoFingerActive = false;
  private isPanningSingle = false;
  private isBrushing = false;
  private isBoxSelecting = false;
  private longPressFired = false;
  private longPressTimer: ReturnType<typeof setTimeout> | null = null;
  private prevPinchDist = 0;
  private prevMidX = 0;
  private prevMidY = 0;
  private viewportWidth = 390;
  private viewportHeight = 844;

  constructor(callbacks: GestureCallbacks) {
    this.callbacks = callbacks;
  }

  public setMode(mode: InteractionMode): void {
    this.mode = mode;
    this.cancelLongPress();
    if (mode !== 'boxSelect') {
      this.isBoxSelecting = false;
      this.callbacks.onBoxUpdate(null);
    }
    this.isBrushing = false;
    this.callbacks.onEdgePanVector?.(0, 0);
  }

  public getMode(): InteractionMode {
    return this.mode;
  }

  public setViewportSize(width: number, height: number): void {
    this.viewportWidth = Math.max(1, width);
    this.viewportHeight = Math.max(1, height);
  }

  public onPointerDown(id: number, x: number, y: number, button = 0, now = Date.now()): void {
    this.pointers.set(id, { id, x, y, startX: x, startY: y, downAt: now, button });

    if (this.pointers.size >= 2) {
      // Immediately escalate to 2-finger camera pan + pinch zoom; cancel any single-finger tool action
      this.cancelLongPress();
      if (this.isBrushing) {
        this.isBrushing = false;
        this.callbacks.onBrushEnd();
      }
      if (this.isBoxSelecting) {
        this.isBoxSelecting = false;
        this.callbacks.onBoxUpdate(null);
      }
      this.isPanningSingle = false;
      this.isTwoFingerActive = true;
      this.callbacks.onEdgePanVector?.(0, 0);
      this.captureTwoFingerBaseline();
      return;
    }

    // Single pointer down
    this.isTwoFingerActive = false;
    this.longPressFired = false;

    // Right or middle mouse button always pans camera in any mode (desktop ergonomic shortcut)
    if (button === 1 || button === 2) {
      this.isPanningSingle = true;
      return;
    }

    if (this.mode === 'browse' || this.mode === 'photo') {
      this.isPanningSingle = false;
      this.scheduleLongPress(id);
    } else if (this.mode === 'tool') {
      this.isBrushing = true;
      this.callbacks.onBrushPoint(x, y, true);
    } else if (this.mode === 'boxSelect') {
      this.isBoxSelecting = true;
      this.callbacks.onBoxUpdate({ x1: x, y1: y, x2: x, y2: y });
    } else if (this.mode === 'build') {
      this.callbacks.onBuildMove(x, y);
    }
  }

  public onPointerMove(id: number, x: number, y: number): void {
    const ptr = this.pointers.get(id);
    if (!ptr) return;

    const dx = x - ptr.x;
    const dy = y - ptr.y;
    ptr.x = x;
    ptr.y = y;

    if (this.isTwoFingerActive && this.pointers.size >= 2) {
      const [a, b] = Array.from(this.pointers.values());
      const midX = (a.x + b.x) * 0.5;
      const midY = (a.y + b.y) * 0.5;
      const dist = Math.hypot(a.x - b.x, a.y - b.y);

      const panDx = midX - this.prevMidX;
      const panDy = midY - this.prevMidY;
      if (Math.abs(panDx) > 0.1 || Math.abs(panDy) > 0.1) {
        this.callbacks.onPan(panDx, panDy);
      }

      if (this.prevPinchDist > 4) {
        const pinchDelta = (dist - this.prevPinchDist) / 260;
        if (Math.abs(pinchDelta) > 0.001) {
          this.callbacks.onPinchZoom(pinchDelta, midX, midY);
        }
      }

      this.prevMidX = midX;
      this.prevMidY = midY;
      this.prevPinchDist = dist;
      return;
    }

    if (this.pointers.size !== 1) return;

    // Right/middle mouse pan
    if (ptr.button === 1 || ptr.button === 2) {
      this.callbacks.onPan(dx, dy);
      return;
    }

    const totalDist = Math.hypot(ptr.x - ptr.startX, ptr.y - ptr.startY);

    if (this.mode === 'browse' || this.mode === 'photo') {
      if (totalDist >= TAP_MAX_DIST) {
        this.cancelLongPress();
        this.isPanningSingle = true;
      }
      if (this.isPanningSingle) {
        this.callbacks.onPan(dx, dy);
      }
    } else if (this.mode === 'tool' && this.isBrushing) {
      this.callbacks.onBrushPoint(x, y, false);
      this.updateEdgePan(x, y);
    } else if (this.mode === 'boxSelect' && this.isBoxSelecting) {
      this.callbacks.onBoxUpdate({
        x1: ptr.startX,
        y1: ptr.startY,
        x2: ptr.x,
        y2: ptr.y,
      });
    } else if (this.mode === 'build') {
      if (totalDist >= TAP_MAX_DIST) {
        this.callbacks.onBuildMove(x, y);
      }
    }
  }

  public onPointerUp(id: number, x: number, y: number, now = Date.now()): void {
    const ptr = this.pointers.get(id);
    if (!ptr) return;

    this.cancelLongPress();
    this.pointers.delete(id);
    this.callbacks.onEdgePanVector?.(0, 0);

    if (this.isTwoFingerActive) {
      if (this.pointers.size < 2) {
        this.isTwoFingerActive = false;
      }
      return;
    }

    if (ptr.button === 1 || ptr.button === 2) {
      this.isPanningSingle = false;
      return;
    }

    const totalDist = Math.hypot(x - ptr.startX, y - ptr.startY);
    const duration = now - ptr.downAt;

    if (this.mode === 'browse' || this.mode === 'photo') {
      if (!this.isPanningSingle && !this.longPressFired && totalDist < TAP_MAX_DIST && duration < 600) {
        this.callbacks.onTap(x, y);
      }
      this.isPanningSingle = false;
    } else if (this.mode === 'tool') {
      if (this.isBrushing) {
        this.isBrushing = false;
        this.callbacks.onBrushEnd();
      }
    } else if (this.mode === 'boxSelect') {
      if (this.isBoxSelecting) {
        this.isBoxSelecting = false;
        const rect: BoxRect = {
          x1: Math.min(ptr.startX, x),
          y1: Math.min(ptr.startY, y),
          x2: Math.max(ptr.startX, x),
          y2: Math.max(ptr.startY, y),
        };
        this.callbacks.onBoxUpdate(null);
        this.callbacks.onBoxCommit(rect);
      }
    } else if (this.mode === 'build') {
      this.callbacks.onBuildMove(x, y);
    }
  }

  public onPointerCancel(id: number): void {
    this.cancelLongPress();
    this.pointers.delete(id);
    this.callbacks.onEdgePanVector?.(0, 0);
    if (this.pointers.size < 2) this.isTwoFingerActive = false;
    if (this.isBrushing) {
      this.isBrushing = false;
      this.callbacks.onBrushEnd();
    }
    if (this.isBoxSelecting) {
      this.isBoxSelecting = false;
      this.callbacks.onBoxUpdate(null);
    }
    this.isPanningSingle = false;
  }

  public onWheel(deltaY: number, x: number, y: number): void {
    const zoomStep = -Math.sign(deltaY) * Math.min(0.11, Math.abs(deltaY) / 900);
    this.callbacks.onPinchZoom(zoomStep, x, y);
  }

  private captureTwoFingerBaseline(): void {
    const [a, b] = Array.from(this.pointers.values());
    if (!a || !b) return;
    this.prevMidX = (a.x + b.x) * 0.5;
    this.prevMidY = (a.y + b.y) * 0.5;
    this.prevPinchDist = Math.hypot(a.x - b.x, a.y - b.y);
  }

  private scheduleLongPress(id: number): void {
    this.cancelLongPress();
    this.longPressTimer = setTimeout(() => {
      const p = this.pointers.get(id);
      if (!p || this.pointers.size !== 1 || this.isPanningSingle) return;
      if (Math.hypot(p.x - p.startX, p.y - p.startY) < TAP_MAX_DIST) {
        this.longPressFired = true;
        this.callbacks.onLongPress(p.x, p.y);
      }
    }, LONG_PRESS_MS);
  }

  private cancelLongPress(): void {
    if (this.longPressTimer !== null) {
      clearTimeout(this.longPressTimer);
      this.longPressTimer = null;
    }
  }

  private updateEdgePan(x: number, y: number): void {
    if (!this.callbacks.onEdgePanVector) return;
    let vx = 0;
    let vy = 0;
    if (x < EDGE_MARGIN_PX) vx = 1 - x / EDGE_MARGIN_PX;
    else if (x > this.viewportWidth - EDGE_MARGIN_PX) {
      vx = -((x - (this.viewportWidth - EDGE_MARGIN_PX)) / EDGE_MARGIN_PX);
    }
    if (y < EDGE_MARGIN_PX + 56) vy = 1 - Math.max(0, y - 56) / EDGE_MARGIN_PX;
    else if (y > this.viewportHeight - EDGE_MARGIN_PX - 120) {
      vy = -((y - (this.viewportHeight - EDGE_MARGIN_PX - 120)) / EDGE_MARGIN_PX);
    }
    this.callbacks.onEdgePanVector(vx, vy);
  }
}
