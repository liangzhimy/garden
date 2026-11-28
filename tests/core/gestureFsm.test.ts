import { describe, expect, it, vi } from 'vitest';
import { GestureFSM } from '../../src/core/gestureFsm';

function makeHarness() {
  const cbs = {
    onPan: vi.fn(),
    onPinchZoom: vi.fn(),
    onTap: vi.fn(),
    onLongPress: vi.fn(),
    onToolTap: vi.fn(),
    onBrushPoint: vi.fn(),
    onBrushEnd: vi.fn(),
    onBoxUpdate: vi.fn(),
    onBoxCommit: vi.fn(),
  };
  const fsm = new GestureFSM(cbs, { disambiguateMs: 65, moveThresholdPx: 8, longPressMs: 400 });
  return { fsm, cbs };
}

describe('GestureFSM zero-conflict multi-touch arbitration', () => {
  it('prevents accidental tool sow/harvest when 2nd finger lands 30ms later for pinch-zoom in tool mode', () => {
    vi.useFakeTimers();
    const { fsm, cbs } = makeHarness();
    fsm.setMode('tool');

    // Finger 1 touches down at t=1000
    fsm.onPointerDown(1, 140, 320, 0, 1000);
    expect(fsm.getPhase()).toBe('disambiguating');
    expect(cbs.onToolTap).not.toHaveBeenCalled();
    expect(cbs.onBrushPoint).not.toHaveBeenCalled();

    // 30ms later, Finger 2 lands -> immediately cancels buffered tool stroke and starts 2-finger pinch!
    vi.advanceTimersByTime(30);
    fsm.onPointerDown(2, 240, 320, 0, 1030);
    expect(fsm.getPhase()).toBe('pinch');

    // Advance timers well past disambiguateMs and pinch apart
    vi.advanceTimersByTime(100);
    fsm.onPointerMove(1, 110, 310, 1130);
    fsm.onPointerMove(2, 290, 310, 1130);
    fsm.onPointerUp(1, 110, 310, 1200);
    fsm.onPointerUp(2, 290, 310, 1210);

    expect(cbs.onPinchZoom).toHaveBeenCalled();
    expect(cbs.onPan).toHaveBeenCalled();
    // CRITICAL ASSERTION: ZERO accidental tool executions!
    expect(cbs.onToolTap).not.toHaveBeenCalled();
    expect(cbs.onBrushPoint).not.toHaveBeenCalled();
    expect(fsm.getPhase()).toBe('idle');
    vi.useRealTimers();
  });

  it('commits quick single-finger tap in tool mode and continuous brush stroke on drag without panning', () => {
    vi.useFakeTimers();
    const { fsm, cbs } = makeHarness();
    fsm.setMode('tool');

    // Quick single tap (within 40ms)
    fsm.onPointerDown(1, 180, 400, 0, 1000);
    fsm.onPointerUp(1, 182, 401, 1040);
    expect(cbs.onToolTap).toHaveBeenCalledTimes(1);
    expect(cbs.onToolTap).toHaveBeenCalledWith(180, 400);
    expect(cbs.onPan).not.toHaveBeenCalled();

    // Continuous 1-finger brush drag across multiple plots
    fsm.onPointerDown(2, 120, 300, 0, 2000);
    fsm.onPointerMove(2, 140, 302, 2020); // exceeds 8px -> promotes to brush immediately
    fsm.onPointerMove(2, 185, 305, 2050);
    fsm.onPointerUp(2, 185, 305, 2090);

    expect(cbs.onBrushPoint).toHaveBeenCalledTimes(3); // start point + 2 drag points
    expect(cbs.onBrushEnd).toHaveBeenCalledTimes(1);
    expect(cbs.onPan).not.toHaveBeenCalled();
    vi.useRealTimers();
  });

  it('handles browse mode pan, tap, and 400ms long press cleanly', () => {
    vi.useFakeTimers();
    const { fsm, cbs } = makeHarness();
    fsm.setMode('browse');

    // Short tap
    fsm.onPointerDown(1, 200, 400, 0, 1000);
    fsm.onPointerUp(1, 202, 401, 1100);
    expect(cbs.onTap).toHaveBeenCalledTimes(1);

    // Drag pan cancels long press
    fsm.onPointerDown(2, 200, 400, 0, 2000);
    fsm.onPointerMove(2, 240, 430, 2040);
    vi.advanceTimersByTime(500);
    fsm.onPointerUp(2, 240, 430, 2540);
    expect(cbs.onPan).toHaveBeenCalled();
    expect(cbs.onLongPress).not.toHaveBeenCalled();

    // Stationary long press
    fsm.onPointerDown(3, 150, 350, 0, 3000);
    vi.advanceTimersByTime(420);
    fsm.onPointerUp(3, 150, 350, 3420);
    expect(cbs.onLongPress).toHaveBeenCalledWith(150, 350);
    expect(cbs.onTap).toHaveBeenCalledTimes(1);
    vi.useRealTimers();
  });

  it('supports box-select marquee dragging and cancels cleanly if 2nd finger zooms', () => {
    vi.useFakeTimers();
    const { fsm, cbs } = makeHarness();
    fsm.setMode('boxSelect');

    fsm.onPointerDown(1, 60, 120, 0, 1000);
    fsm.onPointerMove(1, 220, 300, 1040);
    fsm.onPointerUp(1, 220, 300, 1090);
    expect(cbs.onBoxUpdate).toHaveBeenCalled();
    expect(cbs.onBoxCommit).toHaveBeenCalledWith({ x1: 60, y1: 120, x2: 220, y2: 300 });

    // Second finger interrupts box select -> cancels marquee and zooms instead
    fsm.onPointerDown(2, 80, 140, 0, 2000);
    fsm.onPointerDown(3, 200, 140, 0, 2025);
    expect(fsm.getPhase()).toBe('pinch');
    fsm.onPointerMove(2, 60, 140, 2060);
    fsm.onPointerMove(3, 240, 140, 2060);
    fsm.onPointerUp(2, 60, 140, 2100);
    fsm.onPointerUp(3, 240, 140, 2110);
    expect(cbs.onPinchZoom).toHaveBeenCalled();
    expect(cbs.onBoxCommit).toHaveBeenCalledTimes(1);
    vi.useRealTimers();
  });
});
