import { describe, expect, it, vi } from 'vitest';
import { type BoxRect, GestureFSM } from '../../src/core/gestureFsm';

function makeHarness(viewportWidth = 390, viewportHeight = 844) {
  let lastBox: BoxRect | null = null;
  const cbs = {
    onPan: vi.fn(),
    onPinchZoom: vi.fn(),
    onTap: vi.fn(),
    onLongPress: vi.fn(),
    onToolTap: vi.fn(),
    onBrushPoint: vi.fn(),
    onBrushEnd: vi.fn(),
    onBoxUpdate: vi.fn((r: BoxRect | null) => {
      lastBox = r ? { ...r } : null;
    }),
    onBoxCommit: vi.fn(),
    onEdgeAutoPan: vi.fn(),
  };
  const fsm = new GestureFSM(cbs, {
    disambiguateMs: 65,
    moveThresholdPx: 8,
    earlySwipePromotePx: 18,
    longPressMs: 400,
    edgeMarginPx: 48,
    edgeMaxSpeedPxPerSec: 340,
    edgeDamping: 11,
    viewportWidth,
    viewportHeight,
  });
  return { fsm, cbs, getLastBox: () => lastBox };
}

describe('GestureFSM zero-conflict multi-touch arbitration & 48px Edge Auto-Pan', () => {
  it('prevents accidental tool sow/harvest when 2nd finger lands 30ms later for pinch-zoom in tool mode', () => {
    vi.useFakeTimers();
    const { fsm, cbs } = makeHarness();
    fsm.setMode('tool');

    fsm.onPointerDown(1, 140, 320, 0, 1000);
    expect(fsm.getPhase()).toBe('disambiguating');
    expect(cbs.onToolTap).not.toHaveBeenCalled();
    expect(cbs.onBrushPoint).not.toHaveBeenCalled();

    vi.advanceTimersByTime(30);
    fsm.onPointerDown(2, 240, 320, 0, 1030);
    expect(fsm.getPhase()).toBe('pinch');

    vi.advanceTimersByTime(100);
    fsm.onPointerMove(1, 110, 310, 1130);
    fsm.onPointerMove(2, 290, 310, 1130);
    fsm.onPointerUp(1, 110, 310, 1200);
    fsm.onPointerUp(2, 290, 310, 1210);

    expect(cbs.onPinchZoom).toHaveBeenCalled();
    expect(cbs.onPan).toHaveBeenCalled();
    expect(cbs.onToolTap).not.toHaveBeenCalled();
    expect(cbs.onBrushPoint).not.toHaveBeenCalled();
    expect(fsm.getPhase()).toBe('idle');
    vi.useRealTimers();
  });

  it('stress-tests 0..60ms staggered two-finger landings with realistic capacitive pad roll: falseTriggers === 0', () => {
    vi.useFakeTimers();
    let falseTriggers = 0;

    for (const mode of ['tool', 'boxSelect'] as const) {
      for (let delayMs = 0; delayMs <= 60; delayMs += 5) {
        for (const padRollPx of [0, 6, 12, 16]) {
          const { fsm, cbs } = makeHarness();
          fsm.setMode(mode);

          const t0 = 10_000;
          fsm.onPointerDown(1, 130, 420, 0, t0);

          // Simulate realistic thumb pad roll before Finger 2 touches down
          if (delayMs > 0 && padRollPx > 0) {
            const half = Math.floor(delayMs * 0.5);
            vi.advanceTimersByTime(half);
            fsm.onPointerMove(1, 130 + padRollPx, 420 + 2, t0 + half);
            vi.advanceTimersByTime(delayMs - half);
          } else if (delayMs > 0) {
            vi.advanceTimersByTime(delayMs);
          }

          // Finger 2 lands at t0 + delayMs
          fsm.onPointerDown(2, 260, 420, 0, t0 + delayMs);
          expect(fsm.getPhase()).toBe('pinch');

          // Pinch zoom & two-finger pan
          vi.advanceTimersByTime(80);
          fsm.onPointerMove(1, 100, 405, t0 + delayMs + 80);
          fsm.onPointerMove(2, 295, 405, t0 + delayMs + 80);
          fsm.onPointerUp(1, 100, 405, t0 + delayMs + 120);
          fsm.onPointerUp(2, 295, 405, t0 + delayMs + 135);

          falseTriggers +=
            cbs.onToolTap.mock.calls.length +
            cbs.onBrushPoint.mock.calls.length +
            cbs.onBoxCommit.mock.calls.length;
        }
      }
    }

    expect(falseTriggers).toBe(0);
    vi.useRealTimers();
  });

  it('handles OS pointercancel interrupts cleanly across disambiguating, brush, and boxSelect with 0 false commits', () => {
    vi.useFakeTimers();
    const { fsm, cbs } = makeHarness();

    // 1. Pointer cancel during tool disambiguation -> 0 tool taps
    fsm.setMode('tool');
    fsm.onPointerDown(1, 195, 420, 0, 1000);
    vi.advanceTimersByTime(25);
    fsm.onPointerCancel(1);
    vi.advanceTimersByTime(100);
    expect(cbs.onToolTap).not.toHaveBeenCalled();
    expect(cbs.onBrushPoint).not.toHaveBeenCalled();
    expect(fsm.getPhase()).toBe('idle');

    // 2. Pointer cancel during active boxSelect -> marquee cleared, 0 box commits
    fsm.setMode('boxSelect');
    fsm.onPointerDown(2, 80, 200, 0, 2000);
    vi.advanceTimersByTime(70);
    fsm.onPointerMove(2, 210, 360, 2080);
    expect(fsm.getPhase()).toBe('boxSelect');
    fsm.onPointerCancel(2);
    expect(cbs.onBoxCommit).not.toHaveBeenCalled();
    expect(fsm.getPhase()).toBe('idle');

    // 3. Pointer cancel during active brush -> ends brush cleanly and resets to idle
    fsm.setMode('tool');
    fsm.onPointerDown(3, 100, 300, 0, 3000);
    fsm.onPointerMove(3, 130, 300, 3020); // >= 18px deliberate fast swipe
    expect(fsm.getPhase()).toBe('brush');
    fsm.onPointerCancel(3);
    expect(cbs.onBrushEnd).toHaveBeenCalledTimes(1);
    expect(fsm.getPhase()).toBe('idle');
    vi.useRealTimers();
  });

  it('commits quick single-finger tap in tool mode and continuous brush stroke on drag without panning', () => {
    vi.useFakeTimers();
    const { fsm, cbs } = makeHarness();
    fsm.setMode('tool');

    fsm.onPointerDown(1, 180, 400, 0, 1000);
    fsm.onPointerUp(1, 182, 401, 1040);
    expect(cbs.onToolTap).toHaveBeenCalledTimes(1);
    expect(cbs.onToolTap).toHaveBeenCalledWith(180, 400);
    expect(cbs.onPan).not.toHaveBeenCalled();

    fsm.onPointerDown(2, 120, 300, 0, 2000);
    fsm.onPointerMove(2, 140, 302, 2020); // 20px >= earlySwipePromotePx (18px) -> promotes immediately
    fsm.onPointerMove(2, 185, 305, 2050);
    fsm.onPointerUp(2, 185, 305, 2090);

    expect(cbs.onBrushPoint).toHaveBeenCalledTimes(3);
    expect(cbs.onBrushEnd).toHaveBeenCalledTimes(1);
    expect(cbs.onPan).not.toHaveBeenCalled();
    vi.useRealTimers();
  });

  it('drives smooth damped 48px Edge Auto-Pan during continuous brush and world-pinned boxSelect', () => {
    vi.useFakeTimers();
    const { fsm, cbs, getLastBox } = makeHarness(390, 844);

    // Part A: Brush dragged into right 48px margin (x = 376 on 390px screen)
    fsm.setMode('tool');
    fsm.onPointerDown(1, 200, 420, 0, 1000);
    fsm.onPointerMove(1, 376, 420, 1030);
    expect(fsm.getPhase()).toBe('brush');

    const dt = 1 / 60;
    const brushCallsBeforeHold = cbs.onBrushPoint.mock.calls.length;
    let totalPanX = 0;
    const frameDeltas: number[] = [];
    for (let f = 0; f < 18; f++) {
      const step = fsm.tickEdgeAutoPan(dt);
      const dx = step.vx * dt;
      frameDeltas.push(dx);
      totalPanX += dx;
    }

    // Smooth damped ramp: frame 5 pan is strictly larger than frame 0 pan, pushing camera right (> 0)
    expect(frameDeltas[0]).toBeGreaterThan(0);
    expect(frameDeltas[5]).toBeGreaterThan(frameDeltas[0]);
    expect(totalPanX).toBeGreaterThan(25);
    expect(cbs.onEdgeAutoPan).toHaveBeenCalled();
    // Holding finger stationary in the edge zone keeps brushing newly scrolled plots!
    expect(cbs.onBrushPoint.mock.calls.length).toBeGreaterThan(brushCallsBeforeHold);
    fsm.onPointerUp(1, 376, 420, 1400);

    // Part B: BoxSelect dragged into bottom-left 48px corner (x = 14, y = 828 on 390x844 screen)
    fsm.setMode('boxSelect');
    fsm.onPointerDown(2, 180, 500, 0, 2000);
    vi.advanceTimersByTime(70);
    fsm.onPointerMove(2, 14, 828, 2080);
    expect(fsm.getPhase()).toBe('boxSelect');

    let boxPanX = 0;
    let boxPanY = 0;
    for (let f = 0; f < 14; f++) {
      const step = fsm.tickEdgeAutoPan(dt);
      boxPanX += step.vx * dt;
      boxPanY += step.vy * dt;
    }
    // Left edge -> negative panX; Bottom edge -> positive panY
    expect(boxPanX).toBeLessThan(-12);
    expect(boxPanY).toBeGreaterThan(12);

    // World-pinned box anchor (sx, sy) shifts opposite to camera pan so marquee expands cleanly in world space!
    const box = getLastBox()!;
    expect(box.x1).toBeCloseTo(180 - boxPanX, 1);
    expect(box.y1).toBeCloseTo(500 - boxPanY, 1);
    expect(box.x2).toBe(14);
    expect(box.y2).toBe(828);

    fsm.onPointerUp(2, 14, 828, 2300);
    expect(cbs.onBoxCommit).toHaveBeenCalledTimes(1);
    vi.useRealTimers();
  });

  it('handles browse mode pan, tap, and 400ms long press cleanly', () => {
    vi.useFakeTimers();
    const { fsm, cbs } = makeHarness();
    fsm.setMode('browse');

    fsm.onPointerDown(1, 200, 400, 0, 1000);
    fsm.onPointerUp(1, 202, 401, 1100);
    expect(cbs.onTap).toHaveBeenCalledTimes(1);

    fsm.onPointerDown(2, 200, 400, 0, 2000);
    fsm.onPointerMove(2, 240, 430, 2040);
    vi.advanceTimersByTime(500);
    fsm.onPointerUp(2, 240, 430, 2540);
    expect(cbs.onPan).toHaveBeenCalled();
    expect(cbs.onLongPress).not.toHaveBeenCalled();

    fsm.onPointerDown(3, 150, 350, 0, 3000);
    vi.advanceTimersByTime(420);
    fsm.onPointerUp(3, 150, 350, 3420);
    expect(cbs.onLongPress).toHaveBeenCalledWith(150, 350);
    expect(cbs.onTap).toHaveBeenCalledTimes(1);
    vi.useRealTimers();
  });
});
