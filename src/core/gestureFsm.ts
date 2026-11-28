// Zero-conflict multi-touch Gesture Arbitration FSM for mobile portrait & desktop
// Solves the classic 20-60ms two-finger landing race in tool mode (zero accidental sowing/harvesting!)

export type GestureMode = 'browse' | 'tool' | 'boxSelect' | 'photo';

export type GesturePhase =
  | 'idle'
  | 'browsePending'
  | 'disambiguating'
  | 'pan'
  | 'pinch'
  | 'brush'
  | 'boxSelect';

export interface BoxRect {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

export interface GestureCallbacks {
  onPan: (dx: number, dy: number) => void;
  onPinchZoom: (deltaZoom: number, midX: number, midY: number) => void;
  onTap: (x: number, y: number) => void;
  onLongPress: (x: number, y: number) => void;
  onToolTap: (x: number, y: number) => void;
  onBrushPoint: (x: number, y: number, isStart: boolean) => void;
  onBrushEnd: () => void;
  onBoxUpdate: (rect: BoxRect | null) => void;
  onBoxCommit: (rect: BoxRect) => void;
  onHover?: (x: number, y: number) => void;
}

interface PointerEntry {
  id: number;
  x: number;
  y: number;
  sx: number;
  sy: number;
  downAt: number;
  btn: number;
}

export interface GestureConfig {
  disambiguateMs: number;
  moveThresholdPx: number;
  longPressMs: number;
  pinchDivisor: number;
}

const DEFAULT_CONFIG: GestureConfig = {
  disambiguateMs: 65,
  moveThresholdPx: 8,
  longPressMs: 400,
  pinchDivisor: 240,
};

export class GestureFSM {
  private mode: GestureMode = 'browse';
  private phase: GesturePhase = 'idle';
  private pointers: Map<number, PointerEntry> = new Map();
  private callbacks: GestureCallbacks;
  private config: GestureConfig;

  private prevMx = 0;
  private prevMy = 0;
  private prevDist = 0;

  private pendingStart: { id: number; x: number; y: number; downAt: number } | null = null;
  private disambigTimer: ReturnType<typeof setTimeout> | null = null;
  private lpTimer: ReturnType<typeof setTimeout> | null = null;
  private lpFired = false;

  constructor(callbacks: GestureCallbacks, config?: Partial<GestureConfig>) {
    this.callbacks = callbacks;
    this.config = { ...DEFAULT_CONFIG, ...config };
  }

  public getMode(): GestureMode {
    return this.mode;
  }

  public getPhase(): GesturePhase {
    return this.phase;
  }

  public setMode(next: GestureMode): void {
    this.mode = next;
    this.cancelTimers();
    if (this.phase === 'boxSelect') {
      this.callbacks.onBoxUpdate(null);
    }
    if (this.phase === 'brush') {
      this.callbacks.onBrushEnd();
    }
    this.pendingStart = null;
    if (this.pointers.size === 0) {
      this.phase = 'idle';
    }
  }

  public reset(): void {
    this.cancelTimers();
    if (this.phase === 'boxSelect') this.callbacks.onBoxUpdate(null);
    if (this.phase === 'brush') this.callbacks.onBrushEnd();
    this.pointers.clear();
    this.pendingStart = null;
    this.lpFired = false;
    this.phase = 'idle';
  }

  public onPointerDown(id: number, x: number, y: number, btn = 0, now = Date.now()): void {
    this.pointers.set(id, { id, x, y, sx: x, sy: y, downAt: now, btn });

    // 2+ fingers ALWAYS escalate cleanly to 2-finger pan + pinch zoom
    if (this.pointers.size >= 2) {
      this.cancelTimers();
      // Discard any buffered single-finger tool/box intent -> ZERO accidental sow/harvest!
      this.pendingStart = null;
      if (this.phase === 'brush') {
        this.callbacks.onBrushEnd();
      } else if (this.phase === 'boxSelect') {
        this.callbacks.onBoxUpdate(null);
      }
      this.phase = 'pinch';
      this.captureTwoFingerBaseline();
      return;
    }

    this.lpFired = false;

    // Right or middle mouse button always pans camera (desktop ergonomic shortcut)
    if (btn === 1 || btn === 2) {
      this.phase = 'pan';
      return;
    }

    if (this.mode === 'browse' || this.mode === 'photo') {
      this.phase = 'browsePending';
      if (this.mode === 'browse') {
        this.lpTimer = setTimeout(() => {
          this.lpTimer = null;
          if (this.phase === 'browsePending' && this.pointers.size === 1) {
            this.lpFired = true;
            this.callbacks.onLongPress(x, y);
          }
        }, this.config.longPressMs);
      }
      return;
    }

    // Tool or BoxSelect mode: enter short disambiguation window before committing tool stroke
    this.phase = 'disambiguating';
    this.pendingStart = { id, x, y, downAt: now };
    this.disambigTimer = setTimeout(() => {
      this.disambigTimer = null;
      this.promotePendingToActive(now + this.config.disambiguateMs);
    }, this.config.disambiguateMs);
  }

  public onPointerMove(id: number, x: number, y: number, now = Date.now()): void {
    const ptr = this.pointers.get(id);
    if (!ptr) {
      if (this.pointers.size === 0) {
        this.callbacks.onHover?.(x, y);
      }
      return;
    }

    const dx = x - ptr.x;
    const dy = y - ptr.y;
    ptr.x = x;
    ptr.y = y;

    if (this.phase === 'pinch' && this.pointers.size >= 2) {
      const [a, b] = Array.from(this.pointers.values());
      const mx = (a.x + b.x) * 0.5;
      const my = (a.y + b.y) * 0.5;
      const dist = Math.hypot(a.x - b.x, a.y - b.y);
      this.callbacks.onPan(mx - this.prevMx, my - this.prevMy);
      if (this.prevDist > 4) {
        const dz = (dist - this.prevDist) / this.config.pinchDivisor;
        if (Math.abs(dz) > 0.0005) {
          this.callbacks.onPinchZoom(dz, mx, my);
        }
      }
      this.prevMx = mx;
      this.prevMy = my;
      this.prevDist = dist;
      return;
    }

    if (this.pointers.size !== 1) return;

    if (this.phase === 'pan') {
      this.callbacks.onPan(dx, dy);
      return;
    }

    const moved = Math.hypot(ptr.x - ptr.sx, ptr.y - ptr.sy);

    if (this.phase === 'browsePending') {
      if (moved >= this.config.moveThresholdPx) {
        this.cancelLongPress();
        this.phase = 'pan';
        this.callbacks.onPan(dx, dy);
      }
      return;
    }

    if (this.phase === 'disambiguating' && this.pendingStart) {
      const elapsed = now - this.pendingStart.downAt;
      if (moved >= this.config.moveThresholdPx || elapsed >= this.config.disambiguateMs) {
        this.promotePendingToActive(now);
      } else {
        return;
      }
    }

    if (this.phase === 'brush') {
      this.callbacks.onBrushPoint(x, y, false);
    } else if (this.phase === 'boxSelect') {
      this.callbacks.onBoxUpdate({
        x1: ptr.sx,
        y1: ptr.sy,
        x2: ptr.x,
        y2: ptr.y,
      });
    }
  }

  public onPointerUp(id: number, x: number, y: number, now = Date.now()): void {
    const ptr = this.pointers.get(id);
    if (!ptr) return;

    this.cancelTimers();
    this.pointers.delete(id);

    if (this.phase === 'pinch') {
      if (this.pointers.size === 0) {
        this.phase = 'idle';
      }
      return;
    }

    if (this.phase === 'pan') {
      if (this.pointers.size === 0) this.phase = 'idle';
      return;
    }

    const moved = Math.hypot(x - ptr.sx, y - ptr.sy);

    if (this.phase === 'browsePending') {
      this.phase = 'idle';
      if (!this.lpFired && moved < this.config.moveThresholdPx && now - ptr.downAt < 600) {
        this.callbacks.onTap(x, y);
      }
      return;
    }

    if (this.phase === 'disambiguating') {
      const start = this.pendingStart;
      this.pendingStart = null;
      this.phase = 'idle';
      if (start) {
        if (this.mode === 'tool') {
          this.callbacks.onToolTap(start.x, start.y);
        } else if (this.mode === 'boxSelect') {
          // Single tap in boxSelect creates a minimal selection box around tap point
          this.callbacks.onBoxCommit({ x1: x - 4, y1: y - 4, x2: x + 4, y2: y + 4 });
        }
      }
      return;
    }

    if (this.phase === 'brush') {
      this.phase = 'idle';
      this.callbacks.onBrushEnd();
      return;
    }

    if (this.phase === 'boxSelect') {
      this.phase = 'idle';
      const rect: BoxRect = {
        x1: Math.min(ptr.sx, x),
        y1: Math.min(ptr.sy, y),
        x2: Math.max(ptr.sx, x),
        y2: Math.max(ptr.sy, y),
      };
      this.callbacks.onBoxUpdate(null);
      this.callbacks.onBoxCommit(rect);
      return;
    }

    this.phase = 'idle';
  }

  public onPointerCancel(id: number): void {
    if (!this.pointers.has(id)) return;
    this.cancelTimers();
    this.pointers.delete(id);
    this.pendingStart = null;
    if (this.phase === 'brush') this.callbacks.onBrushEnd();
    if (this.phase === 'boxSelect') this.callbacks.onBoxUpdate(null);
    if (this.pointers.size === 0) {
      this.phase = 'idle';
    }
  }

  private promotePendingToActive(_now: number): void {
    if (this.phase !== 'disambiguating' || !this.pendingStart) return;
    if (this.pointers.size !== 1) return;
    const start = this.pendingStart;
    this.pendingStart = null;
    this.cancelDisambig();

    if (this.mode === 'tool') {
      this.phase = 'brush';
      this.callbacks.onBrushPoint(start.x, start.y, true);
    } else if (this.mode === 'boxSelect') {
      this.phase = 'boxSelect';
      const ptr = this.pointers.get(start.id);
      this.callbacks.onBoxUpdate({
        x1: start.x,
        y1: start.y,
        x2: ptr ? ptr.x : start.x,
        y2: ptr ? ptr.y : start.y,
      });
    }
  }

  private captureTwoFingerBaseline(): void {
    const [a, b] = Array.from(this.pointers.values());
    if (!a || !b) return;
    this.prevMx = (a.x + b.x) * 0.5;
    this.prevMy = (a.y + b.y) * 0.5;
    this.prevDist = Math.hypot(a.x - b.x, a.y - b.y);
  }

  private cancelDisambig(): void {
    if (this.disambigTimer) {
      clearTimeout(this.disambigTimer);
      this.disambigTimer = null;
    }
  }

  private cancelLongPress(): void {
    if (this.lpTimer) {
      clearTimeout(this.lpTimer);
      this.lpTimer = null;
    }
  }

  private cancelTimers(): void {
    this.cancelDisambig();
    this.cancelLongPress();
  }
}
