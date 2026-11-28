import './style.css';
import { AudioEngine } from './engine/AudioEngine';
import { GameState } from './engine/GameState';
import { GestureResolver, type BoxRect } from './engine/GestureResolver';
import { ManorScene } from './scene/ManorScene';
import { HUDController, type HUDViewState } from './ui/HUDController';
import { PanelsController } from './ui/PanelsController';
import type {
  ActiveModal,
  InteractionMode,
  MainTab,
  PlantTool,
  ZoomTier,
} from './types/game';

function main(): void {
  const appEl = document.getElementById('app')!;
  const canvasStageEl = document.getElementById('canvas-stage')!;
  const worldOverlayEl = document.getElementById('world-overlay')!;
  const boxRectEl = document.getElementById('box-select-rect')!;
  const hudTopEl = document.getElementById('hud-top')!;
  const hudSidesEl = document.getElementById('hud-sides')!;
  const hudBottomEl = document.getElementById('hud-bottom')!;
  const radialEl = document.getElementById('plot-radial-menu')!;
  const batchEl = document.getElementById('batch-panel')!;
  const photoBarEl = document.getElementById('photo-bar')!;
  const plantSheetEl = document.getElementById('plant-sheet')!;
  const modalBackdropEl = document.getElementById('modal-backdrop')!;
  const modalContainerEl = document.getElementById('modal-container')!;
  const toastEl = document.getElementById('toast-stack')!;

  const gameState = GameState.loadFromStorage();
  const audio = new AudioEngine();

  const view: HUDViewState = {
    mainTab: 'plant',
    mode: 'browse',
    activeTool: null,
    selectedSeedId: 'hydrangea',
    selectedBuildItemId: 'bed_wood',
    zoomTier: 'medium',
    selectedPlotId: null,
    boxSelectedIds: new Set<string>(),
    transplantSourceId: null,
    muted: false,
  };

  let brushedPlotsInStroke = new Set<string>();
  let scene: ManorScene;
  let hud: HUDController;
  let panels: PanelsController;
  let gesture: GestureResolver;

  const syncShellClasses = () => {
    appEl.classList.toggle('zoom-close', view.zoomTier === 'close');
    appEl.classList.toggle('mode-photo', view.mode === 'photo');
    canvasStageEl.classList.toggle('mode-tool', view.mode === 'tool');
    canvasStageEl.classList.toggle('mode-boxSelect', view.mode === 'boxSelect');
    canvasStageEl.classList.toggle('mode-build', view.mode === 'build');
  };

  const syncSceneVisuals = () => {
    scene.setInteractionVisuals({
      mode: view.mode,
      tool: view.activeTool,
      selectedPlotId: view.selectedPlotId,
      boxSelectedIds: view.boxSelectedIds,
      transplantSourceId: view.transplantSourceId,
    });
  };

  const renderAll = () => {
    syncShellClasses();
    syncSceneVisuals();
    hud.render(view);
    const selectedPlot = view.selectedPlotId ? gameState.getPlot(view.selectedPlotId) ?? null : null;
    hud.renderRadialPlotMenu(view.mode === 'browse' ? selectedPlot : null, scene);
    panels.refreshIfVisible();
  };

  const setMode = (nextMode: InteractionMode) => {
    view.mode = nextMode;
    gesture.setMode(nextMode);
    if (nextMode !== 'browse') {
      view.selectedPlotId = null;
    }
    if (nextMode !== 'boxSelect') {
      view.boxSelectedIds.clear();
    }
    if (nextMode === 'build') {
      scene.setBuildPreviewItem(view.selectedBuildItemId);
    } else {
      scene.setBuildPreviewItem(null);
    }
    renderAll();
  };

  const applyToolToPlot = (plotId: string, isSingleTap: boolean) => {
    const plot = gameState.getPlot(plotId);
    if (!plot) return;
    const tool = view.activeTool;
    if (!tool || tool === 'boxSelect') return;

    if (!gameState.isZoneUnlocked(plot.zoneId)) {
      if (isSingleTap) {
        hud.showToast('该区域尚未开放，请先点击区域标识或打开地图扩建', true);
      }
      return;
    }

    if (tool === 'transplant') {
      if (!view.transplantSourceId) {
        if (!plot.speciesId) {
          if (isSingleTap) hud.showToast('请先点选一株已种植的植物', true);
          return;
        }
        view.transplantSourceId = plotId;
        audio.playSoftClick();
        hud.showToast('已选中待移栽植物，请点击目标已开垦空地');
        renderAll();
      } else {
        const res = gameState.transplantPlot(view.transplantSourceId, plotId);
        hud.showToast(res.message, !res.ok);
        if (res.ok) {
          audio.playSow();
          scene.syncPlot(view.transplantSourceId);
          scene.syncPlot(plotId);
          scene.spawnBurst(plot.worldX, plot.worldY, plot.worldZ, 'soil');
          view.transplantSourceId = null;
          renderAll();
        }
      }
      return;
    }

    let res;
    let burst: 'soil' | 'water' | 'harvest' | 'sparkle' = 'sparkle';
    if (tool === 'till') {
      res = gameState.tillPlot(plotId);
      burst = 'soil';
      if (res.ok) audio.playTill();
    } else if (tool === 'sow') {
      res = gameState.sowPlot(plotId, view.selectedSeedId);
      burst = 'soil';
      if (res.ok) audio.playSow();
    } else if (tool === 'water') {
      res = gameState.waterPlot(plotId);
      burst = 'water';
      if (res.ok) audio.playWater();
    } else if (tool === 'fertilize') {
      res = gameState.fertilizePlot(plotId);
      if (res.ok) audio.playSoftClick();
    } else if (tool === 'prune') {
      res = gameState.prunePlot(plotId);
      if (res.ok) audio.playSoftClick();
    } else if (tool === 'harvest') {
      res = gameState.harvestPlot(plotId);
      burst = 'harvest';
      if (res.ok) audio.playHarvest();
    }

    if (!res) return;
    if (res.ok) {
      scene.syncPlot(plotId);
      scene.spawnBurst(plot.worldX, plot.worldY, plot.worldZ, burst);
      if (isSingleTap || tool === 'harvest') {
        hud.showToast(res.message);
      }
      renderAll();
    } else if (isSingleTap) {
      hud.showToast(res.message, true);
    }
  };

  // Initialize 3D Manor Scene
  scene = new ManorScene(canvasStageEl, gameState, (tier: ZoomTier) => {
    view.zoomTier = tier;
    syncShellClasses();
    hud.render(view);
  });

  // Initialize Panels Controller
  panels = new PanelsController(plantSheetEl, modalBackdropEl, modalContainerEl, gameState, {
    onCloseModal: () => {
      if (view.mainTab === 'breed' || view.mainTab === 'florist' || view.mainTab === 'warehouse') {
        view.mainTab = 'plant';
      }
      renderAll();
    },
    onToast: (msg, isError) => hud.showToast(msg, isError),
    onSound: (kind) => {
      if (kind === 'water') audio.playWater();
      else if (kind === 'harvest') audio.playHarvest();
      else if (kind === 'fanfare') audio.playFanfare();
      else if (kind === 'build') audio.playBuild();
      else audio.playSoftClick();
    },
    onTeleportZone: (zoneId) => {
      const zone = gameState.getZone(zoneId);
      if (!zone) return;
      scene.focusOnWorldPoint(zone.cameraCenter.x, zone.cameraCenter.z, 0.45);
      hud.showToast(`已前往「${zone.name}」`);
    },
    onStartTransplant: (plotId) => {
      view.mainTab = 'plant';
      view.activeTool = 'transplant';
      view.transplantSourceId = plotId;
      setMode('tool');
      hud.showToast('请点击目标已开垦空地完成移栽');
    },
    onEnterClosePhoto: (plotId) => {
      const p = gameState.getPlot(plotId);
      if (p) scene.focusOnWorldPoint(p.worldX, p.worldZ, 0.92);
      view.activeTool = null;
      setMode('photo');
    },
    onPlotMutated: (plotId, burst) => {
      const p = gameState.getPlot(plotId);
      scene.syncPlot(plotId);
      if (p && burst) scene.spawnBurst(p.worldX, p.worldY, p.worldZ, burst);
    },
    onZoneUnlocked: (zoneId) => {
      scene.syncZoneLocks();
      scene.syncAllPlots();
      const z = gameState.getZone(zoneId);
      if (z) scene.focusOnWorldPoint(z.cameraCenter.x, z.cameraCenter.z, 0.42);
    },
    onRequestRenderAll: () => {
      scene.syncAllPlots();
      scene.syncZoneLocks();
      scene.syncStructures();
      scene.applyEnvironment(gameState.data.timeOfDay, gameState.data.weather);
      renderAll();
    },
  });

  // Initialize HUD Controller
  hud = new HUDController(
    {
      top: hudTopEl,
      sides: hudSidesEl,
      bottom: hudBottomEl,
      radial: radialEl,
      batch: batchEl,
      photoBar: photoBarEl,
      worldOverlay: worldOverlayEl,
      toast: toastEl,
    },
    gameState,
    {
      onSelectMainTab: (tab: MainTab) => {
        audio.playSoftClick();
        view.mainTab = tab;
        view.selectedPlotId = null;
        view.transplantSourceId = null;
        if (tab === 'plant') {
          view.activeTool = null;
          setMode('browse');
        } else if (tab === 'build') {
          view.activeTool = null;
          setMode('build');
        } else if (tab === 'breed') {
          panels.openModal('breed');
          renderAll();
        } else if (tab === 'florist') {
          panels.openModal('florist');
          renderAll();
        } else if (tab === 'warehouse') {
          panels.openModal('warehouse');
          renderAll();
        }
      },
      onSelectTool: (tool: PlantTool | null) => {
        audio.playSoftClick();
        panels.closePlantSheet();
        view.activeTool = tool;
        view.transplantSourceId = null;
        if (!tool) {
          setMode('browse');
        } else if (tool === 'boxSelect') {
          setMode('boxSelect');
        } else {
          setMode('tool');
        }
      },
      onSelectSeed: (speciesId: string) => {
        audio.playSoftClick();
        view.selectedSeedId = speciesId;
        renderAll();
      },
      onSelectBuildItem: (itemId: string) => {
        audio.playSoftClick();
        view.selectedBuildItemId = itemId;
        scene.setBuildPreviewItem(itemId);
        renderAll();
      },
      onBuildRotate: () => {
        audio.playSoftClick();
        scene.rotateBuildPreview();
      },
      onBuildConfirm: () => {
        const preview = scene.getBuildPreviewState();
        if (!preview.itemId) return;
        if (!preview.valid) {
          hud.showToast('当前位置与水域冲突，请调整到岸上空地', true);
          return;
        }
        const res = gameState.placeStructure(
          preview.itemId,
          preview.x,
          preview.y,
          preview.z,
          preview.rotationQuarter
        );
        hud.showToast(res.message, !res.ok);
        if (res.ok) {
          audio.playBuild();
          scene.syncStructures();
          scene.spawnBurst(preview.x, preview.y + 0.3, preview.z, 'sparkle');
          renderAll();
        }
      },
      onZoomPreset: (tier: ZoomTier) => {
        audio.playSoftClick();
        const map: Record<ZoomTier, number> = { far: 0.12, medium: 0.52, close: 0.88 };
        scene.setZoom(map[tier]);
      },
      onZoomStep: (delta: number) => {
        scene.adjustZoom(delta);
      },
      onOpenModal: (modal: Exclude<ActiveModal, null>) => {
        audio.playSoftClick();
        panels.openModal(modal);
      },
      onCycleTimeOfDay: () => {
        audio.playSoftClick();
        gameState.cycleTimeOfDay();
        scene.applyEnvironment(gameState.data.timeOfDay, gameState.data.weather);
        renderAll();
      },
      onCycleTimeScale: () => {
        audio.playSoftClick();
        const next: Record<1 | 2 | 4, 1 | 2 | 4> = { 1: 2, 2: 4, 4: 1 };
        gameState.setTimeScale(next[gameState.data.timeScale]);
        hud.showToast(`生长流速切换为 ${gameState.data.timeScale}×`);
        renderAll();
      },
      onAdvanceDay: () => {
        audio.playFanfare();
        const res = gameState.advanceDay();
        scene.applyEnvironment(gameState.data.timeOfDay, gameState.data.weather);
        scene.syncAllPlots();
        hud.showToast(res.message);
        renderAll();
      },
      onToggleMute: () => {
        const muted = audio.toggleMute();
        view.muted = muted;
        hud.showToast(muted ? '已静音' : '已开启庄园音效');
        return muted;
      },
      onClaimQuest: (questId: string) => {
        const res = gameState.claimQuest(questId);
        hud.showToast(res.message, !res.ok);
        if (res.ok) {
          audio.playFanfare();
          renderAll();
        }
      },
      onRadialAction: (plotId: string, action: string) => {
        const plot = gameState.getPlot(plotId);
        if (!plot) return;
        if (action === 'detail') {
          view.selectedPlotId = null;
          renderAll();
          panels.openPlantSheet(plotId);
          return;
        }
        if (action === 'sowQuick') {
          // Enter Sow tool right on the main manor scene without leaving!
          view.selectedPlotId = null;
          view.activeTool = 'sow';
          setMode('tool');
          hud.showToast('请选择底部种子后，点击或滑动淡绿色空地播种');
          return;
        }
        let res;
        let burst: 'soil' | 'water' | 'harvest' | 'sparkle' = 'sparkle';
        if (action === 'till') {
          res = gameState.tillPlot(plotId);
          burst = 'soil';
          if (res.ok) audio.playTill();
        } else if (action === 'water') {
          res = gameState.waterPlot(plotId);
          burst = 'water';
          if (res.ok) audio.playWater();
        } else if (action === 'fertilize') {
          res = gameState.fertilizePlot(plotId);
          if (res.ok) audio.playSoftClick();
        } else if (action === 'prune') {
          res = gameState.prunePlot(plotId);
          if (res.ok) audio.playSoftClick();
        } else if (action === 'harvest') {
          res = gameState.harvestPlot(plotId);
          burst = 'harvest';
          if (res.ok) audio.playHarvest();
        }
        if (res) {
          hud.showToast(res.message, !res.ok);
          if (res.ok) {
            scene.syncPlot(plotId);
            scene.spawnBurst(plot.worldX, plot.worldY, plot.worldZ, burst);
            view.selectedPlotId = null;
            renderAll();
          }
        }
      },
      onBatchExecute: (actions) => {
        const ids = Array.from(view.boxSelectedIds);
        const res = gameState.executeBatch(ids, actions, view.selectedSeedId);
        hud.showToast(res.message, !res.ok);
        if (res.ok && res.changedPlotIds) {
          audio.playHarvest();
          for (const cid of res.changedPlotIds) {
            scene.syncPlot(cid);
            const p = gameState.getPlot(cid);
            if (p) scene.spawnBurst(p.worldX, p.worldY, p.worldZ, 'sparkle');
          }
          view.boxSelectedIds.clear();
          renderAll();
        }
      },
      onBatchClear: () => {
        view.boxSelectedIds.clear();
        renderAll();
      },
      onEnterPhotoMode: () => {
        audio.playSoftClick();
        view.activeTool = null;
        panels.closePlantSheet();
        setMode('photo');
      },
      onTakePhoto: () => {
        audio.playFanfare();
        const url = scene.capturePhotoDataUrl();
        const link = document.createElement('a');
        link.href = url;
        link.download = `flora-atelier-day${gameState.data.day}.png`;
        link.click();
        hud.showToast('庄园摄影留念已保存为 PNG 图片！');
      },
      onExitPhotoMode: () => {
        setMode('browse');
      },
      onZoneBannerClick: (zoneId: string) => {
        audio.playSoftClick();
        if (gameState.isZoneUnlocked(zoneId)) {
          const z = gameState.getZone(zoneId);
          if (z) scene.focusOnWorldPoint(z.cameraCenter.x, z.cameraCenter.z, 0.52);
        } else {
          panels.openModal('map');
        }
      },
    }
  );

  // Initialize Multi-Touch Gesture Resolver
  gesture = new GestureResolver({
    onPan: (dx, dy) => {
      scene.panByPixels(dx, dy);
    },
    onPinchZoom: (deltaZoom) => {
      scene.adjustZoom(deltaZoom);
    },
    onTap: (x, y) => {
      if (view.mode === 'photo') return;
      const plot = scene.pickPlotAtScreen(x, y);
      if (!plot) {
        view.selectedPlotId = null;
        panels.closePlantSheet();
        renderAll();
        return;
      }
      if (!gameState.isZoneUnlocked(plot.zoneId)) {
        hud.showToast('该花田尚未解锁，已为你打开庄园扩建地图');
        panels.openModal('map');
        return;
      }
      audio.playSoftClick();
      view.selectedPlotId = plot.id;
      renderAll();
    },
    onLongPress: (x, y) => {
      if (view.mode !== 'browse') return;
      const plot = scene.pickPlotAtScreen(x, y);
      if (plot && plot.speciesId) {
        if (navigator.vibrate) navigator.vibrate(18);
        audio.playSoftClick();
        view.selectedPlotId = null;
        scene.focusOnWorldPoint(plot.worldX, plot.worldZ, Math.max(scene.getZoom(), 0.78));
        renderAll();
        panels.openPlantSheet(plot.id);
      }
    },
    onBrushPoint: (x, y, isStart) => {
      if (isStart) brushedPlotsInStroke = new Set<string>();
      const plot = scene.pickPlotAtScreen(x, y);
      if (!plot || brushedPlotsInStroke.has(plot.id)) return;
      brushedPlotsInStroke.add(plot.id);
      applyToolToPlot(plot.id, isStart);
    },
    onBrushEnd: () => {
      brushedPlotsInStroke.clear();
    },
    onBoxUpdate: (rect: BoxRect | null) => {
      if (!rect) {
        boxRectEl.classList.add('hidden');
        return;
      }
      const left = Math.min(rect.x1, rect.x2);
      const top = Math.min(rect.y1, rect.y2);
      const width = Math.abs(rect.x2 - rect.x1);
      const height = Math.abs(rect.y2 - rect.y1);
      boxRectEl.classList.remove('hidden');
      boxRectEl.style.left = `${left}px`;
      boxRectEl.style.top = `${top}px`;
      boxRectEl.style.width = `${width}px`;
      boxRectEl.style.height = `${height}px`;
    },
    onBoxCommit: (rect: BoxRect) => {
      const picked = scene.pickPlotsInScreenRect(rect.x1, rect.y1, rect.x2, rect.y2);
      view.boxSelectedIds = new Set(picked);
      if (picked.length > 0) {
        audio.playSoftClick();
        hud.showToast(`已框选 ${picked.length} 块土地，请选择批量操作`);
      } else {
        hud.showToast('未框选到已解锁土地，请拖拽更大的范围', true);
      }
      renderAll();
    },
    onBuildMove: (x, y) => {
      scene.moveBuildPreviewToScreen(x, y);
    },
    onEdgePanVector: (vx, vy) => {
      scene.setEdgePanVector(vx, vy);
    },
  });

  gesture.setViewportSize(window.innerWidth, window.innerHeight);

  // Bind Pointer & Wheel Events to the 3D Canvas Stage
  canvasStageEl.addEventListener('pointerdown', (e) => {
    canvasStageEl.setPointerCapture(e.pointerId);
    gesture.onPointerDown(e.pointerId, e.clientX, e.clientY, e.button);
  });
  canvasStageEl.addEventListener('pointermove', (e) => {
    gesture.onPointerMove(e.pointerId, e.clientX, e.clientY);
  });
  canvasStageEl.addEventListener('pointerup', (e) => {
    gesture.onPointerUp(e.pointerId, e.clientX, e.clientY);
  });
  canvasStageEl.addEventListener('pointercancel', (e) => {
    gesture.onPointerCancel(e.pointerId);
  });
  canvasStageEl.addEventListener('contextmenu', (e) => e.preventDefault());
  canvasStageEl.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      gesture.onWheel(e.deltaY, e.clientX, e.clientY);
    },
    { passive: false }
  );

  window.addEventListener('resize', () => {
    scene.resize();
    gesture.setViewportSize(window.innerWidth, window.innerHeight);
  });

  // Subscribe to simulation growth updates
  gameState.subscribe((reason, changedPlotIds) => {
    if (reason === 'growth_stage_changed' && changedPlotIds) {
      for (const pid of changedPlotIds) {
        scene.syncPlot(pid);
      }
      renderAll();
    }
  });

  // Real-time simulation & lightweight overlay sync interval
  let lastTick = performance.now();
  setInterval(() => {
    const now = performance.now();
    const dt = Math.min(1, (now - lastTick) / 1000);
    lastTick = now;
    gameState.tick(dt);
    const hideOverlays = view.mode === 'photo' || panels.getActiveModal() !== null;
    hud.updateWorldOverlays(scene, view.zoomTier, hideOverlays);
    if (view.selectedPlotId && view.mode === 'browse') {
      const sp = gameState.getPlot(view.selectedPlotId) ?? null;
      hud.renderRadialPlotMenu(sp, scene, true);
    }
    if (panels.getOpenSheetPlotId()) {
      panels.refreshLiveStatsOnly();
    }
  }, 220);

  // Initial render
  renderAll();

  // Expose light inspection API for automated verification
  (window as unknown as Record<string, unknown>).__floraApp = {
    gameState,
    scene,
    view,
    openPlantSheet: (plotId: string) => panels.openPlantSheet(plotId),
    openModal: (m: Exclude<ActiveModal, null>) => panels.openModal(m),
    closeModal: () => panels.closeModal(),
    setZoom: (z: number) => scene.setZoom(z),
    selectTool: (t: PlantTool | null) => {
      view.activeTool = t;
      setMode(t === 'boxSelect' ? 'boxSelect' : t ? 'tool' : 'browse');
    },
    selectMainTab: (tab: MainTab) => {
      view.mainTab = tab;
      setMode(tab === 'build' ? 'build' : 'browse');
    },
  };
}

main();
