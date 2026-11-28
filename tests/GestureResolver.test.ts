import { describe, expect, it, vi } from 'vitest';
import { GestureResolver } from '../src/engine/GestureResolver';

describe('GestureResolver mobile touch conflict prevention', () => {
  function createHarness() {
    const onPan = vi.fn();
    const onPinchZoom = vi.fn();
    const onTap = vi.fn();
    const onLongPress = vi.fn();
    const onBrushPoint = vi.fn();
    const onBrushEnd = vi.fn();
    const onBoxUpdate = vi.fn();
    const onBoxCommit = vi.fn();
    const onBuildMove = vi.fn();

    const resolver = new GestureResolver({
      onPan,
      onPinchZoom,
      onTap,
      onLongPress,
      onBrushPoint,
      onBrushEnd,
      onBoxUpdate,
      onBoxCommit,
      onBuildMove,
    });
    return {
      resolver,
      onPan,
      onPinchZoom,
      onTap,
      onLongPress,
      onBrushPoint,
      onBrushEnd,
      onBoxUpdate,
      onBoxCommit,
      onBuildMove,
    };
  }

  it('pans camera on 1-finger drag in browse mode and fires tap on short click', () => {
    const h = createHarness();
    h.resolver.setMode('browse');

    // Short tap
    h.resolver.onPointerDown(1, 100, 200, 0, 1000);
    h.resolver.onPointerUp(1, 102, 201, 1120);
    expect(h.onTap).toHaveBeenCalledTimes(1);
    expect(h.onPan).not.toHaveBeenCalled();

    // Drag pan
    h.resolver.onPointerDown(2, 100, 200, 0, 2000);
    h.resolver.onPointerMove(2, 140, 220);
    h.resolver.onPointerUp(2, 140, 220, 2200);
    expect(h.onPan).toHaveBeenCalledWith(40, 20);
    expect(h.onTap).toHaveBeenCalledTimes(1);
  });

  it('brushes plots on 1-finger drag in tool mode WITHOUT panning camera', () => {
    const h = createHarness();
    h.resolver.setMode('tool');

    h.resolver.onPointerDown(1, 120, 300);
    h.resolver.onPointerMove(1, 160, 310);
    h.resolver.onPointerMove(1, 200, 320);
    h.resolver.onPointerUp(1, 200, 320);

    expect(h.onBrushPoint).toHaveBeenCalledTimes(3);
    expect(h.onBrushEnd).toHaveBeenCalledTimes(1);
    expect(h.onPan).not.toHaveBeenCalled();
  });

  it('switches immediately to 2-finger pan & pinch zoom in tool mode to prevent accidental sowing', () => {
    const h = createHarness();
    h.resolver.setMode('tool');

    h.resolver.onPointerDown(1, 100, 200);
    expect(h.onBrushPoint).toHaveBeenCalledTimes(1);

    // Second finger lands -> cancels brush, starts 2-finger camera pan/zoom
    h.resolver.onPointerDown(2, 200, 200);
    expect(h.onBrushEnd).toHaveBeenCalledTimes(1);

    // Move both fingers apart & right
    h.resolver.onPointerMove(1, 110, 220);
    h.resolver.onPointerMove(2, 260, 220);

    expect(h.onPan).toHaveBeenCalled();
    expect(h.onPinchZoom).toHaveBeenCalled();
    // No extra brush points fired while 2 fingers active
    expect(h.onBrushPoint).toHaveBeenCalledTimes(1);
  });

  it('commits box selection rectangle cleanly in boxSelect mode', () => {
    const h = createHarness();
    h.resolver.setMode('boxSelect');

    h.resolver.onPointerDown(1, 80, 120);
    h.resolver.onPointerMove(1, 260, 340);
    h.resolver.onPointerUp(1, 260, 340);

    expect(h.onBoxCommit).toHaveBeenCalledWith({ x1: 80, y1: 120, x2: 260, y2: 340 });
    expect(h.onPan).not.toHaveBeenCalled();
  });
});
