import { ESTATE_ZONES } from '../data/zones';
import { createHybridSpecies } from '../data/species';
import type { GameState } from '../engine/GameState';
import type { ActiveModal, PlantCategory, WrapStyle } from '../types/game';
import { renderFlowerSvg, UI_ICONS } from './FlowerIcon';

export interface PanelsCallbacks {
  onCloseModal: () => void;
  onToast: (msg: string, isError?: boolean) => void;
  onSound: (kind: 'click' | 'water' | 'harvest' | 'fanfare' | 'build') => void;
  onTeleportZone: (zoneId: string) => void;
  onStartTransplant: (plotId: string) => void;
  onEnterClosePhoto: (plotId: string) => void;
  onPlotMutated: (plotId: string, burst?: 'soil' | 'water' | 'harvest' | 'sparkle') => void;
  onZoneUnlocked: (zoneId: string) => void;
  onRequestRenderAll: () => void;
}

export class PanelsController {
  private sheetEl: HTMLElement;
  private backdropEl: HTMLElement;
  private modalEl: HTMLElement;
  private state: GameState;
  private cb: PanelsCallbacks;

  private openSheetPlotId: string | null = null;
  private sheetTab: 'growth' | 'care' | 'log' = 'growth';
  private activeModal: ActiveModal = null;

  // Sub-panel local UI selections
  private shopCategory: PlantCategory = 'all';
  private breedParentA: string | null = null;
  private breedParentB: string | null = null;
  private lastHybridId: string | null = null;
  private bouquetDraft: string[] = [];
  private bouquetWrap: WrapStyle = 'kraft';

  constructor(
    sheetEl: HTMLElement,
    backdropEl: HTMLElement,
    modalEl: HTMLElement,
    state: GameState,
    cb: PanelsCallbacks
  ) {
    this.sheetEl = sheetEl;
    this.backdropEl = backdropEl;
    this.modalEl = modalEl;
    this.state = state;
    this.cb = cb;

    this.backdropEl.addEventListener('click', (e) => {
      if (e.target === this.backdropEl) {
        this.closeModal();
      }
    });
  }

  public openPlantSheet(plotId: string): void {
    const plot = this.state.getPlot(plotId);
    if (!plot || !plot.speciesId) return;
    this.openSheetPlotId = plotId;
    this.sheetTab = 'growth';
    this.sheetEl.classList.remove('hidden');
    this.renderPlantSheet();
  }

  public closePlantSheet(): void {
    this.openSheetPlotId = null;
    this.sheetEl.classList.add('hidden');
  }

  public getOpenSheetPlotId(): string | null {
    return this.openSheetPlotId;
  }

  public openModal(modal: Exclude<ActiveModal, null>): void {
    this.closePlantSheet();
    this.activeModal = modal;
    this.backdropEl.classList.remove('hidden');
    this.renderModal();
  }

  public closeModal(): void {
    this.activeModal = null;
    this.backdropEl.classList.add('hidden');
    this.cb.onCloseModal();
  }

  public getActiveModal(): ActiveModal {
    return this.activeModal;
  }

  public refreshIfVisible(): void {
    if (this.openSheetPlotId) this.renderPlantSheet();
    if (this.activeModal) this.renderModal();
  }

  public refreshLiveStatsOnly(): void {
    if (!this.openSheetPlotId || this.sheetTab !== 'growth') return;
    const plot = this.state.getPlot(this.openSheetPlotId);
    if (!plot || !plot.speciesId) return;
    const stageLabels = {
      untilled: '未开垦',
      tilled: '已开垦',
      growing: `幼苗生长期（${Math.round(plot.growthProgress * 100)}%）`,
      budding: `孕蕾期（${Math.round(plot.growthProgress * 100)}%）`,
      blooming: '盛花期 · 可采收',
      dormant: '休眠期（需浇水或移入温室）',
    };
    const remSec = this.state.getRemainingSeconds(plot);
    const phLabel =
      plot.soilPh < 6.4 ? `微酸性 (${plot.soilPh.toFixed(1)})` : plot.soilPh > 7.1 ? `微碱性 (${plot.soilPh.toFixed(1)})` : `中性 (${plot.soilPh.toFixed(1)})`;

    const stageEl = this.sheetEl.querySelector('#sheet-live-stage');
    if (stageEl) stageEl.textContent = `${stageLabels[plot.stage]}${remSec > 0 ? ` · 约${remSec}秒` : ''}`;
    const healthFill = this.sheetEl.querySelector<HTMLElement>('#sheet-live-health-fill');
    if (healthFill) healthFill.style.width = `${Math.round(plot.health)}%`;
    const healthTxt = this.sheetEl.querySelector('#sheet-live-health-txt');
    if (healthTxt) healthTxt.textContent = `${Math.round(plot.health)}%`;
    const moistEl = this.sheetEl.querySelector('#sheet-live-moisture');
    if (moistEl) moistEl.textContent = `${Math.round(plot.moisture)}% · ${phLabel}`;
  }

  // ===== Plant Detail Half-Sheet =====

  private renderPlantSheet(): void {
    if (!this.openSheetPlotId) return;
    const plot = this.state.getPlot(this.openSheetPlotId);
    if (!plot || !plot.speciesId) {
      this.closePlantSheet();
      return;
    }
    const sp = this.state.getSpecies(plot.speciesId);
    if (!sp) return;

    const stageLabels = {
      untilled: '未开垦',
      tilled: '已开垦',
      growing: `幼苗生长期（${Math.round(plot.growthProgress * 100)}%）`,
      budding: `孕蕾期（${Math.round(plot.growthProgress * 100)}%）`,
      blooming: '盛花期 · 可采收',
      dormant: '休眠期（需浇水或移入温室）',
    };
    const remSec = this.state.getRemainingSeconds(plot);
    const bloomColor = this.state.getPlotBloomColor(plot);
    const phLabel =
      plot.soilPh < 6.4 ? `微酸性 (${plot.soilPh.toFixed(1)})` : plot.soilPh > 7.1 ? `微碱性 (${plot.soilPh.toFixed(1)})` : `中性 (${plot.soilPh.toFixed(1)})`;

    let tabBody = '';
    if (this.sheetTab === 'growth') {
      tabBody = `
        <div class="stat-grid">
          <div class="stat-row">
            <span class="stat-label">生长阶段</span>
            <span id="sheet-live-stage">${stageLabels[plot.stage]}${remSec > 0 ? ` · 约${remSec}秒` : ''}</span>
          </div>
          <div class="stat-row">
            <span class="stat-label">健康度</span>
            <div class="health-bar-wrap">
              <div class="health-track"><div id="sheet-live-health-fill" class="health-fill" style="width:${Math.round(plot.health)}%"></div></div>
              <span id="sheet-live-health-txt">${Math.round(plot.health)}%</span>
            </div>
          </div>
          <div class="stat-row">
            <span class="stat-label">土壤湿度 / 酸碱度</span>
            <span id="sheet-live-moisture">${Math.round(plot.moisture)}% · ${phLabel}</span>
          </div>
          <div class="stat-row">
            <span class="stat-label">光照需求 / 花期</span>
            <span>${sp.sunlight} · ${sp.bloomSeasonText}</span>
          </div>
        </div>
      `;
    } else if (this.sheetTab === 'care') {
      tabBody = `
        <div class="stat-grid">
          <div class="stat-row">
            <span class="stat-label">施肥状态</span>
            <span>${plot.fertilized ? '已施营养肥（生长+55%）' : `未施肥（库存 ${this.state.data.resources.fertilizer}）`}</span>
          </div>
          <div class="stat-row">
            <span class="stat-label">枝叶修剪 / 授粉</span>
            <span>${plot.pruned ? '已修剪' : '待修剪'} · ${plot.pollinated ? '已授粉(+1种子)' : '未授粉'}</span>
          </div>
          <div class="stat-row">
            <span class="stat-label">土壤调色（当前 pH ${plot.soilPh.toFixed(1)}）</span>
            <div style="display:flex;gap:6px;">
              <button class="btn-secondary" data-sheet-act="ph-acid">调酸(${this.state.data.resources.phAcidifier})</button>
              <button class="btn-secondary" data-sheet-act="ph-alk">调碱(${this.state.data.resources.phAlkalizer})</button>
            </div>
          </div>
          <div style="font-size:11px;color:var(--text-secondary);padding:2px 4px;">
            ${sp.description}
          </div>
        </div>
      `;
    } else {
      const logs = plot.logs.length > 0 ? plot.logs : [{ day: this.state.data.day, text: '静静生长中。' }];
      tabBody = `
        <div class="stat-grid">
          ${logs
            .slice()
            .reverse()
            .map(
              (l) => `<div class="stat-row"><span class="stat-label">第 ${l.day} 日</span><span>${l.text}</span></div>`
            )
            .join('')}
        </div>
      `;
    }

    this.sheetEl.innerHTML = `
      <div class="sheet-handle"></div>
      <div class="sheet-top">
        <div class="sheet-flower-frame">${renderFlowerSvg(sp, 46, bloomColor.primary)}</div>
        <div class="sheet-title-wrap">
          <h2 class="sheet-name">
            ${sp.name}
            <span class="stars-text">${'★'.repeat(plot.stars)}</span>
          </h2>
          <div class="sheet-latin">${sp.latinName}</div>
        </div>
        <button class="modal-close" data-sheet-act="close" aria-label="关闭植物详情">×</button>
      </div>
      <div class="sheet-tabs">
        <button class="sheet-tab-btn ${this.sheetTab === 'growth' ? 'active' : ''}" data-sheet-tab="growth">生长</button>
        <button class="sheet-tab-btn ${this.sheetTab === 'care' ? 'active' : ''}" data-sheet-tab="care">养护</button>
        <button class="sheet-tab-btn ${this.sheetTab === 'log' ? 'active' : ''}" data-sheet-tab="log">记录</button>
      </div>
      ${tabBody}
      <div class="sheet-action-grid">
        <button class="sheet-action-btn" data-sheet-act="water">${UI_ICONS.water}<span>浇水</span></button>
        <button class="sheet-action-btn" data-sheet-act="fertilize">${UI_ICONS.fertilize}<span>施肥</span></button>
        <button class="sheet-action-btn" data-sheet-act="prune">${UI_ICONS.prune}<span>修剪</span></button>
        ${
          plot.stage === 'blooming'
            ? `<button class="sheet-action-btn primary" data-sheet-act="harvest">${UI_ICONS.harvest}<span>采收</span></button>`
            : `<button class="sheet-action-btn" data-sheet-act="transplant">${UI_ICONS.transplant}<span>移植</span></button>`
        }
        ${
          plot.stage === 'blooming'
            ? `<button class="sheet-action-btn" data-sheet-act="pollinate">${UI_ICONS.pollinate}<span>授粉</span></button>
               <button class="sheet-action-btn" data-sheet-act="transplant">${UI_ICONS.transplant}<span>移植</span></button>`
            : ''
        }
        <button class="sheet-action-btn" data-sheet-act="photo">${UI_ICONS.camera}<span>近景摄影</span></button>
      </div>
    `;

    this.sheetEl.querySelectorAll<HTMLButtonElement>('[data-sheet-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.sheetTab = btn.dataset.sheetTab as 'growth' | 'care' | 'log';
        this.renderPlantSheet();
      });
    });

    this.sheetEl.querySelectorAll<HTMLButtonElement>('[data-sheet-act]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const act = btn.dataset.sheetAct;
        if (!act || !this.openSheetPlotId) return;
        const pid = this.openSheetPlotId;
        if (act === 'close') {
          this.closePlantSheet();
          return;
        }
        if (act === 'transplant') {
          this.closePlantSheet();
          this.cb.onStartTransplant(pid);
          return;
        }
        if (act === 'photo') {
          this.closePlantSheet();
          this.cb.onEnterClosePhoto(pid);
          return;
        }

        let res;
        let burst: 'soil' | 'water' | 'harvest' | 'sparkle' = 'sparkle';
        if (act === 'water') {
          res = this.state.waterPlot(pid);
          burst = 'water';
          if (res.ok) this.cb.onSound('water');
        } else if (act === 'fertilize') {
          res = this.state.fertilizePlot(pid);
          if (res.ok) this.cb.onSound('click');
        } else if (act === 'prune') {
          res = this.state.prunePlot(pid);
          if (res.ok) this.cb.onSound('click');
        } else if (act === 'pollinate') {
          res = this.state.pollinatePlot(pid);
          if (res.ok) this.cb.onSound('fanfare');
        } else if (act === 'harvest') {
          res = this.state.harvestPlot(pid);
          burst = 'harvest';
          if (res.ok) this.cb.onSound('harvest');
        } else if (act === 'ph-acid') {
          res = this.state.adjustSoilPh(pid, 'acidic');
          if (res.ok) this.cb.onSound('water');
        } else if (act === 'ph-alk') {
          res = this.state.adjustSoilPh(pid, 'alkaline');
          if (res.ok) this.cb.onSound('water');
        }

        if (res) {
          this.cb.onToast(res.message, !res.ok);
          if (res.ok) {
            this.cb.onPlotMutated(pid, burst);
            this.cb.onRequestRenderAll();
            this.renderPlantSheet();
          }
        }
      });
    });
  }

  // ===== Independent Modals =====

  private renderModal(): void {
    if (!this.activeModal) return;
    switch (this.activeModal) {
      case 'shop':
        this.renderShopModal();
        break;
      case 'breed':
        this.renderBreedModal();
        break;
      case 'florist':
        this.renderFloristModal();
        break;
      case 'journal':
        this.renderJournalModal();
        break;
      case 'map':
        this.renderMapModal();
        break;
      case 'warehouse':
        this.renderWarehouseModal();
        break;
      case 'settings':
        this.renderSettingsModal();
        break;
    }
  }

  private wrapModal(title: string, bodyHtml: string): void {
    this.modalEl.innerHTML = `
      <div class="modal-header">
        <h2 class="modal-title">${title}</h2>
        <button class="modal-close" id="btn-modal-close" aria-label="关闭窗口">×</button>
      </div>
      <div class="modal-body">${bodyHtml}</div>
    `;
    this.modalEl.querySelector('#btn-modal-close')?.addEventListener('click', () => this.closeModal());
  }

  private renderShopModal(): void {
    const r = this.state.data.resources;
    const cats: Array<{ id: PlantCategory; label: string }> = [
      { id: 'all', label: '全部种子' },
      { id: 'annual', label: '一年生' },
      { id: 'perennial', label: '多年生' },
      { id: 'bulb', label: '球根' },
      { id: 'shrub', label: '灌木' },
      { id: 'hybrid', label: '杂交珍品' },
    ];
    const speciesList = this.state
      .getAllSpecies()
      .filter((s) => this.shopCategory === 'all' || s.category === this.shopCategory);

    const body = `
      <div style="display:flex;justify-content:space-between;align-items:center;font-size:12px;color:var(--text-secondary);">
        <span>当前金币：<strong style="color:var(--gold-bright)">${r.coins}</strong></span>
        <span>木材 ${r.wood} · 石块 ${r.stone} · 花肥 ${r.fertilizer}</span>
      </div>
      <div class="drawer-tabs">
        ${cats
          .map(
            (c) =>
              `<button class="drawer-tab-btn ${this.shopCategory === c.id ? 'active' : ''}" data-shop-cat="${c.id}">${c.label}</button>`
          )
          .join('')}
      </div>
      <div class="card-grid-2">
        ${speciesList
          .map((sp) => {
            const owned = this.state.data.seeds[sp.id] ?? 0;
            return `
              <div class="item-card">
                <div class="item-card-row">
                  ${renderFlowerSvg(sp, 38)}
                  <div style="min-width:0;">
                    <div style="font-weight:600;font-size:12px;">${sp.name}</div>
                    <div style="font-size:10px;color:var(--text-secondary);">库存 ${owned} · ${sp.sunlight}</div>
                  </div>
                </div>
                <div style="font-size:10px;color:var(--text-muted);">${sp.bloomSeasonText}</div>
                <button class="btn-primary" data-buy-seed="${sp.id}">买 5 粒 · ${sp.seedPrice * 5} 金币</button>
              </div>
            `;
          })
          .join('')}
      </div>
      <div style="font-family:var(--font-serif);color:var(--gold-bright);margin-top:4px;">庄园资材与土壤调理</div>
      <div class="card-grid-2">
        <div class="item-card">
          <div style="font-weight:600;">有机花肥 ×5</div>
          <div style="font-size:10px;color:var(--text-secondary);">加速生长 +55% 并升星</div>
          <button class="btn-secondary" data-buy-supply="fertilizer">80 金币购买</button>
        </div>
        <div class="item-card">
          <div style="font-weight:600;">雪松木材 ×5</div>
          <div style="font-size:10px;color:var(--text-secondary);">用于开垦、建造与扩建</div>
          <button class="btn-secondary" data-buy-supply="wood">50 金币购买</button>
        </div>
        <div class="item-card">
          <div style="font-weight:600;">青石建材 ×5</div>
          <div style="font-size:10px;color:var(--text-secondary);">用于石砌花圃与区域扩建</div>
          <button class="btn-secondary" data-buy-supply="stone">60 金币购买</button>
        </div>
        <div class="item-card">
          <div style="font-weight:600;">土壤调色剂 ×5</div>
          <div style="font-size:10px;color:var(--text-secondary);">绣球调蓝(酸) / 调粉(碱)</div>
          <div style="display:flex;gap:5px;">
            <button class="btn-secondary" style="flex:1;" data-buy-supply="phAcidifier">调蓝 120</button>
            <button class="btn-secondary" style="flex:1;" data-buy-supply="phAlkalizer">调粉 120</button>
          </div>
        </div>
      </div>
    `;

    this.wrapModal('种子与资材商店', body);

    this.modalEl.querySelectorAll<HTMLButtonElement>('[data-shop-cat]').forEach((b) => {
      b.addEventListener('click', () => {
        this.shopCategory = b.dataset.shopCat as PlantCategory;
        this.renderShopModal();
      });
    });
    this.modalEl.querySelectorAll<HTMLButtonElement>('[data-buy-seed]').forEach((b) => {
      b.addEventListener('click', () => {
        const res = this.state.buySeed(b.dataset.buySeed!, 5);
        this.cb.onToast(res.message, !res.ok);
        if (res.ok) {
          this.cb.onSound('click');
          this.cb.onRequestRenderAll();
          this.renderShopModal();
        }
      });
    });
    this.modalEl.querySelectorAll<HTMLButtonElement>('[data-buy-supply]').forEach((b) => {
      b.addEventListener('click', () => {
        const res = this.state.buySupply(
          b.dataset.buySupply as 'fertilizer' | 'wood' | 'stone' | 'phAcidifier' | 'phAlkalizer',
          5
        );
        this.cb.onToast(res.message, !res.ok);
        if (res.ok) {
          this.cb.onSound('click');
          this.cb.onRequestRenderAll();
          this.renderShopModal();
        }
      });
    });
  }

  private renderBreedModal(): void {
    const ownedSpecies = this.state
      .getAllSpecies()
      .filter((s) => (this.state.data.harvested[s.id] ?? 0) > 0);
    const pA = this.state.getSpecies(this.breedParentA);
    const pB = this.state.getSpecies(this.breedParentB);
    const previewHybrid = pA && pB && pA.id !== pB.id ? createHybridSpecies(pA, pB) : null;
    const revealed = this.state.getSpecies(this.lastHybridId);

    const body = `
      <div style="font-size:12px;color:var(--text-secondary);">
        挑选两枝不同的已采收花材进行人工杂交，培育庄园限定双色新品种并获赠 3 粒杂交种子（实验费 80 金币）。
      </div>
      <div class="breed-stage-box">
        <div class="breed-slot">
          ${pA ? `${renderFlowerSvg(pA, 42)}<strong style="font-size:12px;">${pA.name}</strong>` : '<span style="color:var(--text-muted);font-size:11px;">点击下方选择亲本 A</span>'}
        </div>
        <div class="breed-plus">×</div>
        <div class="breed-slot">
          ${pB ? `${renderFlowerSvg(pB, 42)}<strong style="font-size:12px;">${pB.name}</strong>` : '<span style="color:var(--text-muted);font-size:11px;">点击下方选择亲本 B</span>'}
        </div>
      </div>
      ${
        previewHybrid
          ? `<div class="item-card" style="border-color:var(--sage-bright);">
               <div class="item-card-row">
                 ${renderFlowerSvg(previewHybrid, 44)}
                 <div>
                   <div class="tag-chip">基因预览 · ${'★'.repeat(previewHybrid.rarity)}稀有</div>
                   <div style="font-family:var(--font-serif);font-size:14px;color:var(--gold-bright);margin-top:2px;">${previewHybrid.name}</div>
                   <div style="font-size:11px;color:var(--text-secondary);">${previewHybrid.description}</div>
                 </div>
               </div>
               <button class="btn-primary" id="btn-run-breed">开始杂交培育（消耗各 1 枝 + 80 金币）</button>
             </div>`
          : `<button class="btn-primary" disabled>请先选择两种不同花材</button>`
      }
      ${
        revealed
          ? `<div class="item-card" style="background:rgba(93,141,86,0.22);">
               <div style="font-size:11px;color:var(--sage-bright);">最新育种成果已收入种子袋！</div>
               <div class="item-card-row">${renderFlowerSvg(revealed, 36)}<div><strong>${revealed.name}</strong><div style="font-size:10px;color:var(--text-secondary);">${revealed.latinName}</div></div></div>
             </div>`
          : ''
      }
      <div style="font-family:var(--font-serif);color:var(--gold-bright);">可选亲本花材（已采收库存）</div>
      ${
        ownedSpecies.length === 0
          ? '<div style="font-size:12px;color:var(--text-muted);">暂无已采收花材，请先在庄园主场景采收盛花期植物。</div>'
          : `<div class="card-grid-2">
              ${ownedSpecies
                .map((sp) => {
                  const qty = this.state.data.harvested[sp.id] ?? 0;
                  const selA = this.breedParentA === sp.id;
                  const selB = this.breedParentB === sp.id;
                  return `
                    <button class="item-card" style="text-align:left;${selA || selB ? 'border-color:var(--sage-bright);' : ''}" data-pick-parent="${sp.id}">
                      <div class="item-card-row">
                        ${renderFlowerSvg(sp, 34)}
                        <div>
                          <div style="font-weight:600;font-size:12px;">${sp.name}</div>
                          <div style="font-size:10px;color:var(--gold);">库存 ×${qty} ${selA ? '· 亲本A' : selB ? '· 亲本B' : ''}</div>
                        </div>
                      </div>
                    </button>
                  `;
                })
                .join('')}
            </div>`
      }
    `;

    this.wrapModal('杂交育种实验室', body);

    this.modalEl.querySelectorAll<HTMLButtonElement>('[data-pick-parent]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const sid = btn.dataset.pickParent!;
        if (this.breedParentA === sid) this.breedParentA = null;
        else if (this.breedParentB === sid) this.breedParentB = null;
        else if (!this.breedParentA) this.breedParentA = sid;
        else this.breedParentB = sid;
        this.renderBreedModal();
      });
    });

    this.modalEl.querySelector('#btn-run-breed')?.addEventListener('click', () => {
      if (!this.breedParentA || !this.breedParentB) return;
      const res = this.state.breedFlowers(this.breedParentA, this.breedParentB);
      this.cb.onToast(res.message, !res.ok);
      if (res.ok) {
        this.cb.onSound('fanfare');
        this.lastHybridId = res.newHybrid?.id ?? null;
        this.breedParentA = null;
        this.breedParentB = null;
        this.cb.onRequestRenderAll();
        this.renderBreedModal();
      }
    });
  }

  private renderFloristModal(): void {
    const ownedSpecies = this.state
      .getAllSpecies()
      .filter((s) => (this.state.data.harvested[s.id] ?? 0) > 0);
    const wraps: Array<{ id: WrapStyle; label: string }> = [
      { id: 'kraft', label: '牛皮手札纸' },
      { id: 'linen', label: '蕾丝亚麻布' },
      { id: 'velvet', label: '琥珀丝绒带' },
    ];

    const body = `
      <div style="font-family:var(--font-serif);color:var(--gold-bright);">花束制作台（选 3 枝花材）</div>
      <div class="bouquet-slots">
        ${[0, 1, 2]
          .map((idx) => {
            const sid = this.bouquetDraft[idx];
            const sp = sid ? this.state.getSpecies(sid) : null;
            return `
              <button class="breed-slot" style="min-height:74px;" data-remove-draft="${idx}">
                ${sp ? `${renderFlowerSvg(sp, 34)}<span style="font-size:10px;">${sp.name}</span>` : `<span style="font-size:10px;color:var(--text-muted);">花材 ${idx + 1}</span>`}
              </button>
            `;
          })
          .join('')}
      </div>
      <div style="display:flex;gap:6px;">
        ${wraps
          .map(
            (w) =>
              `<button class="drawer-tab-btn ${this.bouquetWrap === w.id ? 'active' : ''}" style="flex:1;" data-wrap="${w.id}">${w.label}</button>`
          )
          .join('')}
      </div>
      <button class="btn-primary" id="btn-craft-bouquet" ${this.bouquetDraft.length < 3 ? 'disabled' : ''}>
        包扎花束（${this.bouquetDraft.length}/3 枝）
      </button>
      <div class="carousel-strip">
        ${
          ownedSpecies.length === 0
            ? '<span style="font-size:11px;color:var(--text-muted);">暂无可用花材，请先去庄园采收盛花。</span>'
            : ownedSpecies
                .map((sp) => {
                  const usedInDraft = this.bouquetDraft.filter((x) => x === sp.id).length;
                  const remain = (this.state.data.harvested[sp.id] ?? 0) - usedInDraft;
                  return `
                    <button class="seed-card" data-add-draft="${sp.id}" ${remain <= 0 || this.bouquetDraft.length >= 3 ? 'disabled' : ''}>
                      ${renderFlowerSvg(sp, 32)}
                      <span class="seed-card-name">${sp.name}</span>
                      <span class="seed-card-count">剩 ${remain}</span>
                    </button>
                  `;
                })
                .join('')
        }
      </div>

      <div style="font-family:var(--font-serif);color:var(--gold-bright);margin-top:4px;">
        庄园委托订单（当前成品花束：${this.state.data.bouquets.length}）
      </div>
      ${this.state.data.orders
        .map((ord) => {
          const reqNames = ord.requiredSpeciesIds
            .map((id) => this.state.getSpecies(id)?.name ?? id)
            .join(' + ');
          const matchingBouquet = this.state.data.bouquets.find(
            (b) =>
              b.harmonyScore >= ord.minHarmony &&
              ord.requiredSpeciesIds.every((req) => b.speciesIds.includes(req))
          );
          return `
            <div class="item-card">
              <div style="display:flex;justify-content:space-between;align-items:center;">
                <strong>${ord.title}</strong>
                <span class="tag-chip">+${ord.rewardCoins}金币 +${ord.rewardPetals}花瓣</span>
              </div>
              <div style="font-size:11px;color:var(--text-secondary);">${ord.clientName}</div>
              <div style="font-size:11px;">需求花材：<strong>${reqNames}</strong> · 契合度 ≥ ${ord.minHarmony}</div>
              <button class="btn-primary" data-fulfill="${ord.id}" data-bouquet="${matchingBouquet?.uid ?? ''}" ${matchingBouquet ? '' : 'disabled'}>
                ${matchingBouquet ? `交付「${matchingBouquet.name}」` : '请先制作符合要求的花束'}
              </button>
            </div>
          `;
        })
        .join('')}
    `;

    this.wrapModal('花艺工坊与委托订单', body);

    this.modalEl.querySelectorAll<HTMLButtonElement>('[data-add-draft]').forEach((b) => {
      b.addEventListener('click', () => {
        if (this.bouquetDraft.length < 3) {
          this.bouquetDraft.push(b.dataset.addDraft!);
          this.renderFloristModal();
        }
      });
    });
    this.modalEl.querySelectorAll<HTMLButtonElement>('[data-remove-draft]').forEach((b) => {
      b.addEventListener('click', () => {
        const idx = Number(b.dataset.removeDraft);
        this.bouquetDraft.splice(idx, 1);
        this.renderFloristModal();
      });
    });
    this.modalEl.querySelectorAll<HTMLButtonElement>('[data-wrap]').forEach((b) => {
      b.addEventListener('click', () => {
        this.bouquetWrap = b.dataset.wrap as WrapStyle;
        this.renderFloristModal();
      });
    });
    this.modalEl.querySelector('#btn-craft-bouquet')?.addEventListener('click', () => {
      if (this.bouquetDraft.length !== 3) return;
      const res = this.state.craftBouquet(
        [this.bouquetDraft[0], this.bouquetDraft[1], this.bouquetDraft[2]],
        this.bouquetWrap
      );
      this.cb.onToast(res.message, !res.ok);
      if (res.ok) {
        this.cb.onSound('fanfare');
        this.bouquetDraft = [];
        this.cb.onRequestRenderAll();
        this.renderFloristModal();
      }
    });
    this.modalEl.querySelectorAll<HTMLButtonElement>('[data-fulfill]').forEach((b) => {
      b.addEventListener('click', () => {
        const res = this.state.fulfillOrder(b.dataset.fulfill!, b.dataset.bouquet!);
        this.cb.onToast(res.message, !res.ok);
        if (res.ok) {
          this.cb.onSound('harvest');
          this.cb.onRequestRenderAll();
          this.renderFloristModal();
        }
      });
    });
  }

  private renderJournalModal(): void {
    const all = this.state.getAllSpecies();
    const discoveredCount = all.filter((s) => this.state.data.journal[s.id]?.discovered).length;
    const body = `
      <div style="display:flex;justify-content:space-between;font-size:12px;color:var(--text-secondary);">
        <span>已收录植物图鉴：<strong style="color:var(--gold-bright)">${discoveredCount} / ${all.length}</strong></span>
        <span>杂交限定品种：${this.state.data.customHybrids.length} 种</span>
      </div>
      <div class="card-grid-2">
        ${all
          .map((sp) => {
            const rec = this.state.data.journal[sp.id];
            const disc = rec?.discovered;
            return `
              <div class="item-card" style="${disc ? '' : 'opacity:0.55;'}">
                <div class="item-card-row">
                  ${renderFlowerSvg(sp, 40)}
                  <div style="min-width:0;">
                    <div style="font-weight:600;font-size:12px;">${disc ? sp.name : '未发现品种'}</div>
                    <div style="font-size:10px;color:var(--gold);font-style:italic;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${disc ? sp.latinName : '种植或杂交以收录'}</div>
                  </div>
                </div>
                <div style="font-size:10px;color:var(--text-secondary);">
                  ${disc ? sp.description : '在商店购入种子种植，或在育种实验室培育后自动点亮手记。'}
                </div>
                ${
                  disc
                    ? `<div style="font-size:10px;color:var(--gold);">采收 ${rec.harvestCount} 次 · 最高 ${'★'.repeat(rec.bestStars)}</div>`
                    : ''
                }
              </div>
            `;
          })
          .join('')}
      </div>
    `;
    this.wrapModal('植物百科手记', body);
  }

  private renderMapModal(): void {
    const body = `
      <div style="font-size:12px;color:var(--text-secondary);">
        整座庄园地图连续互通。点击任意区域可快速移动镜头，或消耗庄园收益扩建未开放花田。
      </div>
      ${ESTATE_ZONES.map((z) => {
        const unlocked = this.state.isZoneUnlocked(z.id);
        const stats = this.state.getZoneStats(z.id);
        return `
          <div class="zone-map-card ${unlocked ? 'unlocked' : ''}">
            <div style="display:flex;justify-content:space-between;align-items:center;">
              <div>
                <div style="font-family:var(--font-serif);font-size:14px;color:var(--gold-bright);">${z.name}</div>
                <div style="font-size:11px;color:var(--text-secondary);">${z.subtitle}</div>
              </div>
              <span class="tag-chip">${unlocked ? '已开放' : `Lv.${z.unlockLevel} 解锁`}</span>
            </div>
            <div style="font-size:11px;color:var(--text-secondary);">${z.description}</div>
            <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-top:2px;">
              <span style="font-size:11px;color:var(--gold);">
                ${unlocked ? `已开垦 ${stats.tilledOrPlanted}/${stats.total} 格 · 盛花 ${stats.blooming}` : `需 ${z.unlockCostCoins}金币 · ${z.unlockCostWood}木 · ${z.unlockCostStone}石`}
              </span>
              <div style="display:flex;gap:6px;">
                <button class="btn-secondary" data-tp-zone="${z.id}">前往查看</button>
                ${unlocked ? '' : `<button class="btn-primary" data-unlock-zone="${z.id}">立即扩建</button>`}
              </div>
            </div>
          </div>
        `;
      }).join('')}
    `;
    this.wrapModal('庄园分区地图', body);

    this.modalEl.querySelectorAll<HTMLButtonElement>('[data-tp-zone]').forEach((b) => {
      b.addEventListener('click', () => {
        this.cb.onTeleportZone(b.dataset.tpZone!);
        this.closeModal();
      });
    });
    this.modalEl.querySelectorAll<HTMLButtonElement>('[data-unlock-zone]').forEach((b) => {
      b.addEventListener('click', () => {
        const zid = b.dataset.unlockZone!;
        const res = this.state.unlockZone(zid);
        this.cb.onToast(res.message, !res.ok);
        if (res.ok) {
          this.cb.onSound('fanfare');
          this.cb.onZoneUnlocked(zid);
          this.cb.onRequestRenderAll();
          this.renderMapModal();
        }
      });
    });
  }

  private renderWarehouseModal(): void {
    const r = this.state.data.resources;
    const harvestedEntries = Object.entries(this.state.data.harvested).filter(([, qty]) => qty > 0);
    const body = `
      <div class="stat-grid">
        <div class="stat-row"><span class="stat-label">雪松木材 / 青石建材</span><span>${r.wood} 木 · ${r.stone} 石</span></div>
        <div class="stat-row"><span class="stat-label">有机花肥 / 调酸 / 调碱</span><span>${r.fertilizer} 肥 · ${r.phAcidifier} 酸 · ${r.phAlkalizer} 碱</span></div>
      </div>

      <div style="font-family:var(--font-serif);color:var(--gold-bright);">已采收花材（可直接出售或用于育种/花艺）</div>
      ${
        harvestedEntries.length === 0
          ? '<div style="font-size:12px;color:var(--text-muted);">暂无花材库存。</div>'
          : `<div class="card-grid-2">
              ${harvestedEntries
                .map(([sid, qty]) => {
                  const sp = this.state.getSpecies(sid);
                  if (!sp) return '';
                  return `
                    <div class="item-card">
                      <div class="item-card-row">
                        ${renderFlowerSvg(sp, 34)}
                        <div>
                          <div style="font-weight:600;font-size:12px;">${sp.name}</div>
                          <div style="font-size:10px;color:var(--gold);">库存 ×${qty}</div>
                        </div>
                      </div>
                      <button class="btn-secondary" data-sell-flower="${sid}">出售 1 枝（约 ${sp.sellPrice} 金币）</button>
                    </div>
                  `;
                })
                .join('')}
            </div>`
      }

      <div style="font-family:var(--font-serif);color:var(--gold-bright);">成品花束（${this.state.data.bouquets.length}）</div>
      ${
        this.state.data.bouquets.length === 0
          ? '<div style="font-size:12px;color:var(--text-muted);">在花艺工坊制作花束后将显示在此处。</div>'
          : this.state.data.bouquets
              .map(
                (b) => `
                <div class="item-card" style="flex-direction:row;align-items:center;justify-content:space-between;">
                  <div>
                    <div style="font-weight:600;">${b.name}</div>
                    <div style="font-size:10px;color:var(--text-secondary);">契合度 ${b.harmonyScore} · 估值 ${b.valueCoins} 金币</div>
                  </div>
                  <button class="btn-secondary" data-sell-bouquet="${b.uid}">直接售出</button>
                </div>
              `
              )
              .join('')
      }
    `;
    this.wrapModal('庄园仓库', body);

    this.modalEl.querySelectorAll<HTMLButtonElement>('[data-sell-flower]').forEach((b) => {
      b.addEventListener('click', () => {
        const res = this.state.sellHarvestedFlower(b.dataset.sellFlower!, 1);
        this.cb.onToast(res.message, !res.ok);
        if (res.ok) {
          this.cb.onSound('click');
          this.cb.onRequestRenderAll();
          this.renderWarehouseModal();
        }
      });
    });
    this.modalEl.querySelectorAll<HTMLButtonElement>('[data-sell-bouquet]').forEach((b) => {
      b.addEventListener('click', () => {
        const res = this.state.sellBouquet(b.dataset.sellBouquet!);
        this.cb.onToast(res.message, !res.ok);
        if (res.ok) {
          this.cb.onSound('harvest');
          this.cb.onRequestRenderAll();
          this.renderWarehouseModal();
        }
      });
    });
  }

  private renderSettingsModal(): void {
    const body = `
      <div style="font-family:var(--font-serif);color:var(--gold-bright);">手机与桌面操作指南</div>
      <div class="stat-grid">
        <div class="stat-row"><span class="stat-label">单指拖动（浏览模式）</span><span>自由平移整座连续庄园</span></div>
        <div class="stat-row"><span class="stat-label">双指张合 / 滚轮</span><span>平滑切换 远景 ↔ 中景 ↔ 近景</span></div>
        <div class="stat-row"><span class="stat-label">点击 / 长按植物</span><span>弹出原地菜单 / 拉起详情半屏</span></div>
        <div class="stat-row"><span class="stat-label">选择工具后单指滑动</span><span>连续播种 / 浇水 / 开垦 / 采收</span></div>
        <div class="stat-row"><span class="stat-label">工具模式下双指拖动</span><span>防误触移动镜头（桌面支持右键拖动）</span></div>
      </div>
      <div style="display:flex;justify-content:space-between;align-items:center;padding-top:6px;">
        <span style="font-size:12px;color:var(--text-secondary);">存档自动保存在本地浏览器中</span>
        <button class="btn-danger" id="btn-reset-save">重置庄园存档</button>
      </div>
    `;
    this.wrapModal('操作指南与设置', body);

    this.modalEl.querySelector('#btn-reset-save')?.addEventListener('click', () => {
      this.state.resetSave();
      this.cb.onToast('已重置《花屿手记》庄园存档');
      this.closeModal();
      this.cb.onRequestRenderAll();
    });
  }
}
