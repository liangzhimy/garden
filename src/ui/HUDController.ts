import { BUILD_CATALOG } from '../data/buildings';
import { ESTATE_ZONES } from '../data/zones';
import type { GameState } from '../engine/GameState';
import type { ManorScene } from '../scene/ManorScene';
import type {
  ActiveModal,
  BuildCategory,
  InteractionMode,
  MainTab,
  PlantCategory,
  PlantTool,
  PlotData,
  ZoomTier,
} from '../types/game';
import { renderFlowerSvg, UI_ICONS } from './FlowerIcon';

export interface HUDCallbacks {
  onSelectMainTab: (tab: MainTab) => void;
  onSelectTool: (tool: PlantTool | null) => void;
  onSelectSeed: (speciesId: string) => void;
  onSelectBuildItem: (itemId: string) => void;
  onBuildRotate: () => void;
  onBuildConfirm: () => void;
  onZoomPreset: (tier: ZoomTier) => void;
  onZoomStep: (delta: number) => void;
  onOpenModal: (modal: Exclude<ActiveModal, null>) => void;
  onCycleTimeOfDay: () => void;
  onCycleTimeScale: () => void;
  onAdvanceDay: () => void;
  onToggleMute: () => boolean;
  onClaimQuest: (questId: string) => void;
  onRadialAction: (plotId: string, action: string) => void;
  onBatchExecute: (actions: Array<'till' | 'sow' | 'water' | 'fertilize' | 'prune' | 'harvest'>) => void;
  onBatchClear: () => void;
  onEnterPhotoMode: () => void;
  onTakePhoto: () => void;
  onExitPhotoMode: () => void;
  onZoneBannerClick: (zoneId: string) => void;
}

export interface HUDViewState {
  mainTab: MainTab;
  mode: InteractionMode;
  activeTool: PlantTool | null;
  selectedSeedId: string;
  selectedBuildItemId: string;
  zoomTier: ZoomTier;
  selectedPlotId: string | null;
  boxSelectedIds: Set<string>;
  transplantSourceId: string | null;
  muted: boolean;
}

const SEASON_LABEL = { spring: '春', summer: '夏', autumn: '秋', winter: '冬' };
const WEATHER_LABEL = { sunny: '晴 22°C', mist: '晨雾 18°C', rain: '微雨 16°C' };
const TIME_LABEL = { morning: '晨曦', noon: '午后', golden: '暮金', evening: '灯夜' };

export class HUDController {
  private topEl: HTMLElement;
  private sidesEl: HTMLElement;
  private bottomEl: HTMLElement;
  private radialEl: HTMLElement;
  private batchEl: HTMLElement;
  private photoBarEl: HTMLElement;
  private worldOverlayEl: HTMLElement;
  private toastEl: HTMLElement;
  private state: GameState;
  private cb: HUDCallbacks;

  private questCollapsed = false;
  private seedFilter: PlantCategory = 'all';
  private buildCat: BuildCategory = 'flowerbed';
  private batchChecked = new Set<'till' | 'sow' | 'water' | 'fertilize' | 'prune' | 'harvest'>([
    'water',
    'harvest',
  ]);

  constructor(
    els: {
      top: HTMLElement;
      sides: HTMLElement;
      bottom: HTMLElement;
      radial: HTMLElement;
      batch: HTMLElement;
      photoBar: HTMLElement;
      worldOverlay: HTMLElement;
      toast: HTMLElement;
    },
    state: GameState,
    cb: HUDCallbacks
  ) {
    this.topEl = els.top;
    this.sidesEl = els.sides;
    this.bottomEl = els.bottom;
    this.radialEl = els.radial;
    this.batchEl = els.batch;
    this.photoBarEl = els.photoBar;
    this.worldOverlayEl = els.worldOverlay;
    this.toastEl = els.toast;
    this.state = state;
    this.cb = cb;
  }

  public showToast(msg: string, isError = false): void {
    const item = document.createElement('div');
    item.className = `toast-item${isError ? ' error' : ''}`;
    item.textContent = msg;
    this.toastEl.appendChild(item);
    while (this.toastEl.children.length > 3) {
      this.toastEl.firstElementChild?.remove();
    }
    setTimeout(() => {
      item.remove();
    }, 2600);
  }

  public render(view: HUDViewState): void {
    this.renderTop(view);
    this.renderSides(view);
    this.renderBottom(view);
    this.renderBatchPanel(view);
    this.renderPhotoBar(view);
  }

  private renderTop(view: HUDViewState): void {
    const d = this.state.data;
    const r = d.resources;
    const nextExp = this.state.getExpForNextLevel();
    const expPct = Math.min(100, Math.round((r.exp / nextExp) * 100));
    const activeQuests = d.quests.filter((q) => !q.claimed).slice(0, 3);
    const tierText =
      view.zoomTier === 'far'
        ? '远景 · 庄园管理'
        : view.zoomTier === 'close'
          ? '近景 · 植物养护'
          : '中景 · 日常种植';

    this.topEl.innerHTML = `
      <div class="top-bar">
        <div class="brand-block">
          <div class="brand-crest">${UI_ICONS.logo}</div>
          <div>
            <h1 class="brand-title">花屿手记</h1>
            <div class="brand-sub">FLORA ATELIER</div>
          </div>
        </div>
        <button class="env-pill" id="btn-env-cycle" title="切换庄园光影时刻">
          <span>${SEASON_LABEL[d.season]} · 第${d.day}日</span>
          <span>|</span>
          <span>${TIME_LABEL[d.timeOfDay]} · ${WEATHER_LABEL[d.weather]}</span>
        </button>
        <div class="currency-group">
          <div class="currency-chip"><span class="coin-dot"></span>${r.coins.toLocaleString()}</div>
          <div class="currency-chip"><span class="petal-dot"></span>${r.petals}</div>
        </div>
      </div>

      <div class="hud-top-secondary">
        <div class="profile-quest-col">
          <div class="level-pill">
            <span class="level-badge">Lv.${r.level}</span>
            <div class="exp-track"><div class="exp-fill" style="width:${expPct}%"></div></div>
            <span class="materials-mini">木${r.wood} 石${r.stone}</span>
          </div>
          <div class="quest-card">
            <div class="quest-header">
              <span>庄园目标</span>
              <button id="btn-toggle-quest" style="color:var(--text-secondary);font-size:11px;">${this.questCollapsed ? '展开' : '收起'}</button>
            </div>
            ${
              this.questCollapsed
                ? ''
                : `<div class="quest-list">
                    ${
                      activeQuests.length === 0
                        ? '<div style="font-size:11px;color:var(--sage-bright);">全部阶段目标已达成</div>'
                        : activeQuests
                            .map((q) => {
                              const prog = Math.min(q.target, this.state.getQuestProgress(q));
                              const ready = prog >= q.target;
                              return `
                                <button class="quest-row ${ready ? 'ready' : ''}" data-claim-quest="${q.id}">
                                  <span>${ready ? '✓ ' : ''}${q.title}</span>
                                  <span class="quest-prog">${ready ? '领奖' : `${prog}/${q.target}`}</span>
                                </button>
                              `;
                            })
                            .join('')
                    }
                  </div>`
            }
          </div>
        </div>

        <div class="top-right-controls">
          <div class="zoom-tier-pill">
            <span class="zoom-tier-dot"></span>
            <span>${tierText}</span>
          </div>
          <div class="zoom-presets" role="group" aria-label="镜头距离切换">
            <button class="zoom-preset-btn ${view.zoomTier === 'far' ? 'active' : ''}" data-zoom-tier="far">远景</button>
            <button class="zoom-preset-btn ${view.zoomTier === 'medium' ? 'active' : ''}" data-zoom-tier="medium">中景</button>
            <button class="zoom-preset-btn ${view.zoomTier === 'close' ? 'active' : ''}" data-zoom-tier="close">近景</button>
          </div>
          <div class="time-controls">
            <button class="mini-pill-btn" id="btn-time-scale">流速 ${d.timeScale}×</button>
            <button class="mini-pill-btn" id="btn-next-day">下一天</button>
          </div>
        </div>
      </div>
    `;

    this.topEl.querySelector('#btn-env-cycle')?.addEventListener('click', () => this.cb.onCycleTimeOfDay());
    this.topEl.querySelector('#btn-time-scale')?.addEventListener('click', () => this.cb.onCycleTimeScale());
    this.topEl.querySelector('#btn-next-day')?.addEventListener('click', () => this.cb.onAdvanceDay());
    this.topEl.querySelector('#btn-toggle-quest')?.addEventListener('click', () => {
      this.questCollapsed = !this.questCollapsed;
      this.renderTop(view);
    });
    this.topEl.querySelectorAll<HTMLButtonElement>('[data-zoom-tier]').forEach((b) => {
      b.addEventListener('click', () => this.cb.onZoomPreset(b.dataset.zoomTier as ZoomTier));
    });
    this.topEl.querySelectorAll<HTMLButtonElement>('[data-claim-quest]').forEach((b) => {
      b.addEventListener('click', () => this.cb.onClaimQuest(b.dataset.claimQuest!));
    });
  }

  private renderSides(view: HUDViewState): void {
    const isBuild = view.mode === 'build';
    this.sidesEl.innerHTML = `
      <div class="hud-sides-left">
        <button class="side-orb-btn" id="btn-side-map" title="庄园分区地图">${UI_ICONS.map}<span>地图</span></button>
        <button class="side-orb-btn" id="btn-side-journal" title="植物百科手记">${UI_ICONS.journal}<span>手记</span></button>
        <button class="side-orb-btn" id="btn-side-shop" title="种子商店">${UI_ICONS.shop}<span>商店</span></button>
        <button class="side-orb-btn" id="btn-side-photo" title="摄影留念">${UI_ICONS.camera}<span>摄影</span></button>
      </div>
      <div class="hud-sides-right">
        ${
          isBuild
            ? `
              <button class="side-orb-btn" id="btn-build-rotate">${UI_ICONS.rotate}<span>旋转</span></button>
              <button class="side-orb-btn" id="btn-side-zoom-in">${UI_ICONS.zoomIn}<span>放大</span></button>
              <button class="side-orb-btn" id="btn-side-zoom-out">${UI_ICONS.zoomOut}<span>缩小</span></button>
              <button class="side-orb-btn confirm-btn" id="btn-build-confirm">${UI_ICONS.check}<span>确认</span></button>
            `
            : `
              <button class="side-orb-btn" id="btn-side-zoom-in" title="拉近视角">${UI_ICONS.zoomIn}<span>放大</span></button>
              <button class="side-orb-btn" id="btn-side-zoom-out" title="拉远视角">${UI_ICONS.zoomOut}<span>缩小</span></button>
              <button class="side-orb-btn" id="btn-side-sound" title="切换音效">${view.muted ? UI_ICONS.soundOff : UI_ICONS.soundOn}<span>${view.muted ? '静音' : '音效'}</span></button>
              <button class="side-orb-btn" id="btn-side-settings" title="操作指南与设置">${UI_ICONS.info}<span>指南</span></button>
            `
        }
      </div>
    `;

    this.sidesEl.querySelector('#btn-side-map')?.addEventListener('click', () => this.cb.onOpenModal('map'));
    this.sidesEl.querySelector('#btn-side-journal')?.addEventListener('click', () => this.cb.onOpenModal('journal'));
    this.sidesEl.querySelector('#btn-side-shop')?.addEventListener('click', () => this.cb.onOpenModal('shop'));
    this.sidesEl.querySelector('#btn-side-photo')?.addEventListener('click', () => this.cb.onEnterPhotoMode());
    this.sidesEl.querySelector('#btn-side-zoom-in')?.addEventListener('click', () => this.cb.onZoomStep(0.16));
    this.sidesEl.querySelector('#btn-side-zoom-out')?.addEventListener('click', () => this.cb.onZoomStep(-0.16));
    this.sidesEl.querySelector('#btn-side-sound')?.addEventListener('click', () => {
      const m = this.cb.onToggleMute();
      this.renderSides({ ...view, muted: m });
    });
    this.sidesEl.querySelector('#btn-side-settings')?.addEventListener('click', () => this.cb.onOpenModal('settings'));
    this.sidesEl.querySelector('#btn-build-rotate')?.addEventListener('click', () => this.cb.onBuildRotate());
    this.sidesEl.querySelector('#btn-build-confirm')?.addEventListener('click', () => this.cb.onBuildConfirm());
  }

  private renderBottom(view: HUDViewState): void {
    const tools: Array<{ id: PlantTool; label: string; icon: string }> = [
      { id: 'till', label: '开垦', icon: UI_ICONS.till },
      { id: 'sow', label: '播种', icon: UI_ICONS.sow },
      { id: 'water', label: '浇水', icon: UI_ICONS.water },
      { id: 'fertilize', label: '施肥', icon: UI_ICONS.fertilize },
      { id: 'prune', label: '修剪', icon: UI_ICONS.prune },
      { id: 'harvest', label: '采收', icon: UI_ICONS.harvest },
      { id: 'transplant', label: '移植', icon: UI_ICONS.transplant },
      { id: 'boxSelect', label: '框选', icon: UI_ICONS.boxSelect },
    ];

    let modeBannerHtml = '';
    if (view.mode === 'tool' && view.activeTool) {
      const toolLabel = tools.find((t) => t.id === view.activeTool)?.label ?? '';
      const hint =
        view.activeTool === 'transplant'
          ? view.transplantSourceId
            ? '点击目标已开垦空地完成移栽'
            : '点击一株已种植的植物准备移栽'
          : '单指点划连续操作 · 双指拖动移动镜头';
      modeBannerHtml = `
        <div class="mode-status-banner">
          <span>当前工具：<strong>${toolLabel}</strong>（${hint}）</span>
          <button class="mode-exit-btn" id="btn-exit-mode">返回浏览</button>
        </div>
      `;
    } else if (view.mode === 'boxSelect') {
      modeBannerHtml = `
        <div class="mode-status-banner">
          <span>批量框选模式：单指拖拽框选地块 · 双指移镜</span>
          <button class="mode-exit-btn" id="btn-exit-mode">返回浏览</button>
        </div>
      `;
    } else if (view.mode === 'build') {
      modeBannerHtml = `
        <div class="mode-status-banner">
          <span>建造模式：轻触或拖动调整位置，右侧点击确认放置</span>
          <button class="mode-exit-btn" id="btn-exit-mode">退出建造</button>
        </div>
      `;
    }

    // Seed drawer when Sow tool is active
    let drawerHtml = '';
    if (view.mode === 'tool' && view.activeTool === 'sow') {
      const cats: Array<{ id: PlantCategory; label: string }> = [
        { id: 'all', label: '全部' },
        { id: 'annual', label: '一年生' },
        { id: 'perennial', label: '多年生' },
        { id: 'bulb', label: '球根' },
        { id: 'shrub', label: '灌木' },
        { id: 'hybrid', label: '杂交' },
      ];
      const list = this.state
        .getAllSpecies()
        .filter((s) => this.seedFilter === 'all' || s.category === this.seedFilter);
      drawerHtml = `
        <div class="seed-drawer">
          <div class="drawer-tabs">
            ${cats
              .map(
                (c) =>
                  `<button class="drawer-tab-btn ${this.seedFilter === c.id ? 'active' : ''}" data-seed-filter="${c.id}">${c.label}</button>`
              )
              .join('')}
          </div>
          <div class="carousel-strip">
            ${list
              .map((sp) => {
                const count = this.state.data.seeds[sp.id] ?? 0;
                return `
                  <button class="seed-card ${view.selectedSeedId === sp.id ? 'active' : ''}" data-pick-seed="${sp.id}">
                    ${renderFlowerSvg(sp, 34)}
                    <span class="seed-card-name">${sp.name}</span>
                    <span class="seed-card-count">×${count}</span>
                  </button>
                `;
              })
              .join('')}
          </div>
        </div>
      `;
    } else if (view.mode === 'build') {
      const bCats: Array<{ id: BuildCategory; label: string }> = [
        { id: 'road', label: '道路' },
        { id: 'flowerbed', label: '花圃' },
        { id: 'building', label: '建筑' },
        { id: 'decor', label: '装饰' },
        { id: 'plant', label: '植物' },
      ];
      const items = BUILD_CATALOG.filter((b) => b.category === this.buildCat);
      drawerHtml = `
        <div class="build-drawer">
          <div class="drawer-tabs">
            ${bCats
              .map(
                (c) =>
                  `<button class="drawer-tab-btn ${this.buildCat === c.id ? 'active' : ''}" data-build-cat="${c.id}">${c.label}</button>`
              )
              .join('')}
          </div>
          <div class="carousel-strip">
            ${items
              .map(
                (item) => `
                  <button class="build-item-card ${view.selectedBuildItemId === item.id ? 'active' : ''}" data-pick-build="${item.id}">
                    <div class="build-swatch" style="background:${item.accentColor};">${item.width}×${item.depth}</div>
                    <span class="build-item-name">${item.name}</span>
                    <span class="build-item-cost">${item.costCoins}金</span>
                  </button>
                `
              )
              .join('')}
          </div>
        </div>
      `;
    }

    const secondaryBarHtml =
      view.mainTab === 'plant' && view.mode !== 'build'
        ? `
          <div class="secondary-toolbar" role="toolbar" aria-label="种植工具栏">
            ${tools
              .map(
                (t) => `
                  <button class="tool-btn ${view.activeTool === t.id ? 'active' : ''}" data-tool="${t.id}">
                    ${t.icon}
                    <span>${t.label}</span>
                  </button>
                `
              )
              .join('')}
          </div>
        `
        : '';

    const tabs: Array<{ id: MainTab; label: string; icon: string }> = [
      { id: 'plant', label: '种植', icon: UI_ICONS.plant },
      { id: 'build', label: '建造', icon: UI_ICONS.build },
      { id: 'breed', label: '育种', icon: UI_ICONS.breed },
      { id: 'florist', label: '花艺', icon: UI_ICONS.florist },
      { id: 'warehouse', label: '仓库', icon: UI_ICONS.warehouse },
    ];

    this.bottomEl.innerHTML = `
      <div style="position:relative;width:min(460px,100%);display:flex;flex-direction:column;align-items:center;gap:7px;">
        ${modeBannerHtml}
        ${drawerHtml}
        ${secondaryBarHtml}
        <div class="main-dock">
          ${tabs
            .map(
              (t) => `
                <button class="dock-tab ${view.mainTab === t.id ? 'active' : ''}" data-main-tab="${t.id}">
                  ${t.icon}
                  <span>${t.label}</span>
                </button>
              `
            )
            .join('')}
        </div>
      </div>
    `;

    this.bottomEl.querySelector('#btn-exit-mode')?.addEventListener('click', () => {
      if (view.mode === 'build') this.cb.onSelectMainTab('plant');
      else this.cb.onSelectTool(null);
    });
    this.bottomEl.querySelectorAll<HTMLButtonElement>('[data-main-tab]').forEach((b) => {
      b.addEventListener('click', () => this.cb.onSelectMainTab(b.dataset.mainTab as MainTab));
    });
    this.bottomEl.querySelectorAll<HTMLButtonElement>('[data-tool]').forEach((b) => {
      b.addEventListener('click', () => {
        const t = b.dataset.tool as PlantTool;
        this.cb.onSelectTool(view.activeTool === t ? null : t);
      });
    });
    this.bottomEl.querySelectorAll<HTMLButtonElement>('[data-seed-filter]').forEach((b) => {
      b.addEventListener('click', () => {
        this.seedFilter = b.dataset.seedFilter as PlantCategory;
        this.renderBottom(view);
      });
    });
    this.bottomEl.querySelectorAll<HTMLButtonElement>('[data-pick-seed]').forEach((b) => {
      b.addEventListener('click', () => this.cb.onSelectSeed(b.dataset.pickSeed!));
    });
    this.bottomEl.querySelectorAll<HTMLButtonElement>('[data-build-cat]').forEach((b) => {
      b.addEventListener('click', () => {
        this.buildCat = b.dataset.buildCat as BuildCategory;
        const first = BUILD_CATALOG.find((x) => x.category === this.buildCat);
        if (first) this.cb.onSelectBuildItem(first.id);
        this.renderBottom(view);
      });
    });
    this.bottomEl.querySelectorAll<HTMLButtonElement>('[data-pick-build]').forEach((b) => {
      b.addEventListener('click', () => this.cb.onSelectBuildItem(b.dataset.pickBuild!));
    });
  }

  private renderBatchPanel(view: HUDViewState): void {
    const count = view.boxSelectedIds.size;
    if (count === 0) {
      this.batchEl.classList.add('hidden');
      return;
    }
    this.batchEl.classList.remove('hidden');
    const items: Array<{ id: 'till' | 'sow' | 'water' | 'fertilize' | 'prune' | 'harvest'; label: string }> = [
      { id: 'till', label: '开垦' },
      { id: 'sow', label: '播种' },
      { id: 'water', label: '浇水' },
      { id: 'fertilize', label: '施肥' },
      { id: 'prune', label: '修剪' },
      { id: 'harvest', label: '采收' },
    ];
    this.batchEl.innerHTML = `
      <div class="batch-header">
        <span>批量管理（已框选 ${count} 块地）</span>
        <button id="btn-batch-close" style="color:var(--text-secondary);font-size:15px;">×</button>
      </div>
      <div class="batch-checks">
        ${items
          .map(
            (it) => `
              <label class="batch-check-item">
                <input type="checkbox" data-batch-opt="${it.id}" ${this.batchChecked.has(it.id) ? 'checked' : ''} />
                <span>${it.label}</span>
              </label>
            `
          )
          .join('')}
      </div>
      <button class="btn-primary" style="width:100%;" id="btn-batch-exec">执行（${count} 块地）</button>
    `;

    this.batchEl.querySelector('#btn-batch-close')?.addEventListener('click', () => this.cb.onBatchClear());
    this.batchEl.querySelectorAll<HTMLInputElement>('[data-batch-opt]').forEach((inp) => {
      inp.addEventListener('change', () => {
        const key = inp.dataset.batchOpt as 'till' | 'sow' | 'water' | 'fertilize' | 'prune' | 'harvest';
        if (inp.checked) this.batchChecked.add(key);
        else this.batchChecked.delete(key);
      });
    });
    this.batchEl.querySelector('#btn-batch-exec')?.addEventListener('click', () => {
      this.cb.onBatchExecute(Array.from(this.batchChecked));
    });
  }

  private renderPhotoBar(view: HUDViewState): void {
    if (view.mode !== 'photo') {
      this.photoBarEl.classList.add('hidden');
      return;
    }
    this.photoBarEl.classList.remove('hidden');
    this.photoBarEl.innerHTML = `
      <span style="font-family:var(--font-serif);color:var(--gold-bright);font-size:12px;">庄园取景模式（自由拖动缩放构图）</span>
      <button class="btn-primary" id="btn-snap-photo">拍摄留念</button>
      <button class="btn-secondary" id="btn-exit-photo">退出</button>
    `;
    this.photoBarEl.querySelector('#btn-snap-photo')?.addEventListener('click', () => this.cb.onTakePhoto());
    this.photoBarEl.querySelector('#btn-exit-photo')?.addEventListener('click', () => this.cb.onExitPhotoMode());
  }

  // ===== Contextual Radial Plot Menu & 3D Floating Overlays =====

  private lastRadialKey = '';

  public renderRadialPlotMenu(plot: PlotData | null, scene: ManorScene, positionOnly = false): void {
    if (!plot) {
      this.lastRadialKey = '';
      this.radialEl.classList.add('hidden');
      return;
    }
    const proj = scene.projectWorldToScreen(plot.worldX, plot.worldY + 0.8, plot.worldZ);
    if (!proj.visible) {
      this.radialEl.classList.add('hidden');
      return;
    }

    this.radialEl.classList.remove('hidden');
    const clampedX = Math.max(96, Math.min(window.innerWidth - 96, proj.x));
    const clampedY = Math.max(125, Math.min(window.innerHeight - 190, proj.y));
    this.radialEl.style.left = `${clampedX}px`;
    this.radialEl.style.top = `${clampedY}px`;

    const key = `${plot.id}_${plot.stage}_${Math.round(plot.growthProgress * 100)}`;
    if (positionOnly && key === this.lastRadialKey) return;
    this.lastRadialKey = key;

    const sp = this.state.getSpecies(plot.speciesId);
    const title = sp
      ? `${sp.name} · ${plot.stage === 'blooming' ? '盛花期' : plot.stage === 'dormant' ? '休眠' : `${Math.round(plot.growthProgress * 100)}%`}`
      : plot.stage === 'untilled'
        ? '未开垦土地'
        : '已开垦空地';

    const buttons: Array<{ act: string; label: string; icon: string; primary?: boolean }> = [];
    if (plot.stage === 'untilled') {
      buttons.push({ act: 'till', label: '开垦', icon: UI_ICONS.till, primary: true });
    } else if (plot.stage === 'tilled') {
      buttons.push({ act: 'sowQuick', label: '播种', icon: UI_ICONS.sow, primary: true });
      buttons.push({ act: 'water', label: '浇水', icon: UI_ICONS.water });
    } else {
      buttons.push({ act: 'detail', label: '详情', icon: UI_ICONS.info });
      if (plot.stage === 'blooming') {
        buttons.push({ act: 'harvest', label: '采收', icon: UI_ICONS.harvest, primary: true });
      } else {
        buttons.push({ act: 'water', label: '浇水', icon: UI_ICONS.water, primary: true });
      }
      buttons.push({ act: 'fertilize', label: '施肥', icon: UI_ICONS.fertilize });
      buttons.push({ act: 'prune', label: '修剪', icon: UI_ICONS.prune });
    }

    this.radialEl.innerHTML = `
      <div class="plot-radial-header">${title}</div>
      <div class="plot-radial-actions">
        ${buttons
          .map(
            (b) => `
              <button class="radial-btn ${b.primary ? 'primary' : ''}" data-rad-act="${b.act}">
                ${b.icon}
                <span>${b.label}</span>
              </button>
            `
          )
          .join('')}
      </div>
    `;

    this.radialEl.querySelectorAll<HTMLButtonElement>('[data-rad-act]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        this.cb.onRadialAction(plot.id, btn.dataset.radAct!);
      });
    });
  }

  public updateWorldOverlays(scene: ManorScene, zoomTier: ZoomTier, hideAll: boolean): void {
    if (hideAll) {
      this.worldOverlayEl.innerHTML = '';
      return;
    }

    const fragments: string[] = [];

    // 1. Zone banners: always show for locked zones, and show all zone names in Far zoom tier
    for (const zone of ESTATE_ZONES) {
      const unlocked = this.state.isZoneUnlocked(zone.id);
      if (unlocked && zoomTier !== 'far') continue;
      const proj = scene.projectWorldToScreen(zone.cameraCenter.x, zone.elevationY + 1.4, zone.cameraCenter.z);
      if (!proj.visible || proj.x < -60 || proj.x > window.innerWidth + 60 || proj.y < 60 || proj.y > window.innerHeight - 120) {
        continue;
      }
      const stats = this.state.getZoneStats(zone.id);
      fragments.push(`
        <button class="zone-banner ${unlocked ? '' : 'locked'}" style="left:${proj.x.toFixed(1)}px;top:${proj.y.toFixed(1)}px;" data-zone-banner="${zone.id}">
          <div class="zone-banner-title">${zone.name}</div>
          <div class="zone-banner-sub">${unlocked ? `已开垦 ${stats.tilledOrPlanted}/${stats.total} 格` : `Lv.${zone.unlockLevel} · 点击扩建`}</div>
        </button>
      `);
    }

    // 2. Growth countdown / harvest-ready floating pills in Medium zoom tier (capped to keep HUD airy!)
    if (zoomTier === 'medium') {
      let shown = 0;
      for (const plot of this.state.getAllPlots()) {
        if (shown >= 8 || !plot.speciesId) continue;
        if (plot.stage !== 'growing' && plot.stage !== 'budding' && plot.stage !== 'blooming') continue;
        const proj = scene.projectWorldToScreen(plot.worldX, plot.worldY + 1.15, plot.worldZ);
        if (!proj.visible || proj.x < 35 || proj.x > window.innerWidth - 35 || proj.y < 110 || proj.y > window.innerHeight - 180) {
          continue;
        }
        shown++;
        if (plot.stage === 'blooming') {
          fragments.push(`
            <div class="plot-timer-pill bloom-ready" style="left:${proj.x.toFixed(1)}px;top:${proj.y.toFixed(1)}px;">可采收</div>
          `);
        } else {
          const sec = this.state.getRemainingSeconds(plot);
          fragments.push(`
            <div class="plot-timer-pill" style="left:${proj.x.toFixed(1)}px;top:${proj.y.toFixed(1)}px;">${sec}秒</div>
          `);
        }
      }
    }

    this.worldOverlayEl.innerHTML = fragments.join('');
    this.worldOverlayEl.querySelectorAll<HTMLButtonElement>('[data-zone-banner]').forEach((b) => {
      b.addEventListener('click', (e) => {
        e.stopPropagation();
        this.cb.onZoneBannerClick(b.dataset.zoneBanner!);
      });
    });
  }
}
