import * as THREE from 'three';
import { BUILD_CATALOG } from '../data/buildings';
import { PLOT_TILE_SIZE, WORLD_BOUNDS } from '../data/zones';
import type { GameState } from '../engine/GameState';
import type {
  InteractionMode,
  PlantTool,
  PlotData,
  TimeOfDay,
  Weather,
  ZoomTier,
} from '../types/game';
import { buildContinuousManorWorld, type AnimatedWorldRefs } from './ManorWorldBuilder';
import { PlantMeshFactory } from './PlantMeshFactory';
import { createProceduralTextures, type ProceduralTextures } from './TextureFactory';

interface Particle {
  mesh: THREE.Mesh;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
}

export interface ScreenProjection {
  x: number;
  y: number;
  visible: boolean;
}

export class ManorScene {
  public readonly container: HTMLElement;
  public readonly renderer: THREE.WebGLRenderer;
  public readonly scene: THREE.Scene;
  public readonly camera: THREE.PerspectiveCamera;

  private gameState: GameState;
  private textures: ProceduralTextures;
  private factory: PlantMeshFactory;
  private worldGroup = new THREE.Group();
  private plotsGroup = new THREE.Group();
  private structuresGroup = new THREE.Group();
  private gridHighlightGroup = new THREE.Group();
  private particlesGroup = new THREE.Group();
  private worldRefs: AnimatedWorldRefs;

  // Lighting
  private hemiLight: THREE.HemisphereLight;
  private sunLight: THREE.DirectionalLight;
  private fillLight: THREE.DirectionalLight;

  // Plot visual registry
  private plotTileMeshes = new Map<string, THREE.Mesh>();
  private plotPlantGroups = new Map<string, THREE.Group>();
  private plotBorderMeshes = new Map<string, THREE.Mesh>();
  private pickableTileMeshes: THREE.Mesh[] = [];
  private groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);

  // Camera continuous state (zoom 0 = far, 0.5 = medium, 1 = close)
  private targetCenter = new THREE.Vector3(-1.4, 0, 2.2);
  private currentCenter = new THREE.Vector3(-1.4, 0, 2.2);
  private targetZoom = 0.45;
  private currentZoom = 0.45;
  private cameraAzimuth = 0.24; // gentle isometric charm angle
  private edgePanVx = 0;
  private edgePanVy = 0;
  private lastZoomTier: ZoomTier = 'medium';
  private onZoomTierChange?: (tier: ZoomTier, zoom: number) => void;

  // Interactive visual states
  private activeMode: InteractionMode = 'browse';
  private activeTool: PlantTool | null = null;
  private selectedPlotId: string | null = null;
  private boxSelectedIds = new Set<string>();
  private transplantSourceId: string | null = null;

  // Build preview
  private buildGhostGroup = new THREE.Group();
  private buildFootprintMesh: THREE.Mesh;
  private buildPreviewItemId: string | null = null;
  private buildPreviewPos = new THREE.Vector3(-1.65, 0, 4.7);
  private buildRotationQuarter: 0 | 1 | 2 | 3 = 0;
  private buildPlacementValid = true;

  // Particles & ambient drifting petals
  private particles: Particle[] = [];
  private ambientPetals: THREE.Points;
  private petalPositions: Float32Array;
  private raycaster = new THREE.Raycaster();
  private clock = new THREE.Clock();
  private rafId = 0;
  private elapsed = 0;

  // Reusable geometries/materials for plots & borders
  private tileGeo = new THREE.BoxGeometry(PLOT_TILE_SIZE - 0.14, 0.12, PLOT_TILE_SIZE - 0.14);
  private borderGeo = new THREE.RingGeometry(PLOT_TILE_SIZE * 0.41, PLOT_TILE_SIZE * 0.495, 4);
  private particleGeo = new THREE.SphereGeometry(0.075, 5, 4);
  private untilledTileMat: THREE.MeshStandardMaterial;
  private tilledDryMat: THREE.MeshStandardMaterial;
  private tilledWetMat: THREE.MeshStandardMaterial;
  private gridEligibleMat: THREE.MeshBasicMaterial;
  private gridSelectedMat: THREE.MeshBasicMaterial;
  private gridFocusMat: THREE.MeshBasicMaterial;

  constructor(
    container: HTMLElement,
    gameState: GameState,
    onZoomTierChange?: (tier: ZoomTier, zoom: number) => void
  ) {
    this.container = container;
    this.gameState = gameState;
    this.onZoomTierChange = onZoomTierChange;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#d2e4d8');
    this.scene.fog = new THREE.FogExp2('#d2e2d4', 0.0075);

    const w = container.clientWidth || 390;
    const h = container.clientHeight || 844;
    this.camera = new THREE.PerspectiveCamera(44, w / h, 0.5, 220);

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: true, // enables crisp close-up photo snapshots!
    });
    this.renderer.setSize(w, h);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.18;
    container.appendChild(this.renderer.domElement);

    // Lighting
    this.hemiLight = new THREE.HemisphereLight('#fff8e8', '#567850', 1.15);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight('#ffebc4', 1.85);
    this.sunLight.position.set(24, 34, 18);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(1024, 1024);
    this.sunLight.shadow.camera.near = 4;
    this.sunLight.shadow.camera.far = 110;
    const d = 38;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.0005;
    this.scene.add(this.sunLight);

    this.fillLight = new THREE.DirectionalLight('#b5dcf0', 0.55);
    this.fillLight.position.set(-22, 16, -18);
    this.scene.add(this.fillLight);

    // Textures & Factory
    this.textures = createProceduralTextures();
    this.factory = new PlantMeshFactory(this.textures);

    this.untilledTileMat = new THREE.MeshStandardMaterial({
      map: this.textures.untilledMeadowTile,
      roughness: 0.92,
    });
    this.tilledDryMat = new THREE.MeshStandardMaterial({
      map: this.textures.tilledSoilDry,
      roughness: 0.92,
    });
    this.tilledWetMat = new THREE.MeshStandardMaterial({
      map: this.textures.tilledSoilWet,
      roughness: 0.72,
    });
    this.gridEligibleMat = new THREE.MeshBasicMaterial({
      color: '#9aff8a',
      transparent: true,
      opacity: 0.86,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.gridSelectedMat = new THREE.MeshBasicMaterial({
      color: '#6eff9a',
      transparent: true,
      opacity: 0.92,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.gridFocusMat = new THREE.MeshBasicMaterial({
      color: '#ffd978',
      transparent: true,
      opacity: 0.95,
      side: THREE.DoubleSide,
      depthWrite: false,
    });

    this.borderGeo.rotateZ(Math.PI / 4);
    this.borderGeo.rotateX(-Math.PI / 2);

    // Build continuous manor world
    this.scene.add(this.worldGroup);
    this.scene.add(this.plotsGroup);
    this.scene.add(this.structuresGroup);
    this.scene.add(this.gridHighlightGroup);
    this.scene.add(this.particlesGroup);

    this.worldRefs = buildContinuousManorWorld(this.worldGroup, this.textures);

    // Build placement footprint preview
    this.buildFootprintMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(1, 1),
      new THREE.MeshBasicMaterial({
        color: '#7ef78e',
        transparent: true,
        opacity: 0.45,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    this.buildFootprintMesh.rotation.x = -Math.PI / 2;
    this.buildFootprintMesh.position.y = 0.14;
    this.buildGhostGroup.visible = false;
    this.buildGhostGroup.add(this.buildFootprintMesh);
    this.scene.add(this.buildGhostGroup);

    // Ambient drifting cherry blossom petals
    const petalCount = 70;
    this.petalPositions = new Float32Array(petalCount * 3);
    for (let i = 0; i < petalCount; i++) {
      this.petalPositions[i * 3] = (Math.random() - 0.5) * 65;
      this.petalPositions[i * 3 + 1] = 1.5 + Math.random() * 11;
      this.petalPositions[i * 3 + 2] = (Math.random() - 0.5) * 44;
    }
    const petalGeo = new THREE.BufferGeometry();
    petalGeo.setAttribute('position', new THREE.BufferAttribute(this.petalPositions, 3));
    this.ambientPetals = new THREE.Points(
      petalGeo,
      new THREE.PointsMaterial({
        map: this.textures.petalSprite,
        size: 0.42,
        transparent: true,
        opacity: 0.85,
        depthWrite: false,
      })
    );
    this.scene.add(this.ambientPetals);

    // Initialize all plots & structures
    this.initPlotMeshes();
    this.syncAllPlots();
    this.syncZoneLocks();
    this.syncStructures();
    this.applyEnvironment(gameState.data.timeOfDay, gameState.data.weather);
    this.updateCameraTransform(1);
    this.startLoop();
  }

  private initPlotMeshes(): void {
    for (const plot of this.gameState.getAllPlots()) {
      const tile = new THREE.Mesh(this.tileGeo, this.untilledTileMat);
      tile.position.set(plot.worldX, plot.worldY + 0.04, plot.worldZ);
      tile.receiveShadow = true;
      tile.userData.plotId = plot.id;
      this.plotsGroup.add(tile);
      this.plotTileMeshes.set(plot.id, tile);
      this.pickableTileMeshes.push(tile);

      const border = new THREE.Mesh(this.borderGeo, this.gridEligibleMat);
      border.position.set(plot.worldX, plot.worldY + 0.13, plot.worldZ);
      border.visible = false;
      this.gridHighlightGroup.add(border);
      this.plotBorderMeshes.set(plot.id, border);
    }
  }

  public syncAllPlots(): void {
    for (const plot of this.gameState.getAllPlots()) {
      this.syncPlot(plot.id);
    }
    this.refreshPlotHighlights();
  }

  public syncPlot(plotId: string): void {
    const plot = this.gameState.getPlot(plotId);
    if (!plot) return;
    const tile = this.plotTileMeshes.get(plotId);
    if (tile) {
      if (plot.stage === 'untilled') {
        tile.material = this.untilledTileMat;
        tile.position.y = plot.worldY + 0.02;
      } else {
        tile.material = plot.moisture >= 65 ? this.tilledWetMat : this.tilledDryMat;
        tile.position.y = plot.worldY + 0.06;
      }
    }

    const prevPlant = this.plotPlantGroups.get(plotId);
    if (prevPlant) {
      this.plotsGroup.remove(prevPlant);
      this.plotPlantGroups.delete(plotId);
    }

    const sp = this.gameState.getSpecies(plot.speciesId);
    const colors = this.gameState.getPlotBloomColor(plot);
    const seedOffset = ((plot.row * 17 + plot.col * 31) % 100) * 0.06;
    const visual = this.factory.createPlantVisual(
      plot.stage,
      sp?.silhouette ?? 'cosmos',
      colors.primary,
      colors.secondary,
      sp?.foliageColor ?? '#3f6e45',
      seedOffset
    );
    visual.position.set(plot.worldX, plot.worldY + 0.11, plot.worldZ);
    visual.userData.swayPhase = seedOffset * 3;
    visual.userData.isBlooming = plot.stage === 'blooming' || plot.stage === 'budding';
    this.plotsGroup.add(visual);
    this.plotPlantGroups.set(plotId, visual);
  }

  public syncZoneLocks(): void {
    for (const [zoneId, lockGroup] of this.worldRefs.zoneLocks.entries()) {
      lockGroup.visible = !this.gameState.isZoneUnlocked(zoneId);
    }
  }

  public syncStructures(): void {
    while (this.structuresGroup.children.length > 0) {
      this.structuresGroup.remove(this.structuresGroup.children[0]);
    }
    for (const s of this.gameState.data.structures) {
      const mesh = this.factory.createBuildStructure(s.itemId);
      mesh.position.set(s.worldX, s.worldY, s.worldZ);
      mesh.rotation.y = (s.rotationQuarter * Math.PI) / 2;
      mesh.userData.structureUid = s.uid;
      this.structuresGroup.add(mesh);
    }
  }

  // ===== Interaction & Highlight Sync =====

  public setInteractionVisuals(opts: {
    mode: InteractionMode;
    tool: PlantTool | null;
    selectedPlotId: string | null;
    boxSelectedIds: Set<string>;
    transplantSourceId: string | null;
  }): void {
    this.activeMode = opts.mode;
    this.activeTool = opts.tool;
    this.selectedPlotId = opts.selectedPlotId;
    this.boxSelectedIds = opts.boxSelectedIds;
    this.transplantSourceId = opts.transplantSourceId;
    if (opts.mode !== 'build') {
      this.buildGhostGroup.visible = false;
    }
    this.refreshPlotHighlights();
  }

  public refreshPlotHighlights(): void {
    for (const plot of this.gameState.getAllPlots()) {
      const border = this.plotBorderMeshes.get(plot.id);
      if (!border) continue;

      if (!this.gameState.isZoneUnlocked(plot.zoneId)) {
        border.visible = false;
        continue;
      }

      if (this.boxSelectedIds.has(plot.id)) {
        border.visible = true;
        border.material = this.gridSelectedMat;
        continue;
      }

      if (this.selectedPlotId === plot.id || this.transplantSourceId === plot.id) {
        border.visible = true;
        border.material = this.gridFocusMat;
        continue;
      }

      if (this.activeMode === 'tool' && this.activeTool) {
        const eligible = this.isPlotEligibleForTool(plot, this.activeTool);
        border.visible = eligible;
        border.material = this.gridEligibleMat;
      } else {
        border.visible = false;
      }
    }
  }

  private isPlotEligibleForTool(plot: PlotData, tool: PlantTool): boolean {
    switch (tool) {
      case 'till':
        return plot.stage === 'untilled';
      case 'sow':
        return plot.stage === 'tilled';
      case 'water':
        return plot.stage !== 'untilled' && plot.moisture < 95;
      case 'fertilize':
        return Boolean(plot.speciesId) && !plot.fertilized;
      case 'prune':
        return Boolean(plot.speciesId) && !plot.pruned;
      case 'harvest':
        return plot.stage === 'blooming';
      case 'transplant':
        return this.transplantSourceId ? plot.stage === 'tilled' : Boolean(plot.speciesId);
      case 'boxSelect':
        return true;
    }
  }

  // ===== Build Mode Ghost =====

  public setBuildPreviewItem(itemId: string | null): void {
    this.buildPreviewItemId = itemId;
    // Remove previous model child (index >= 1)
    while (this.buildGhostGroup.children.length > 1) {
      this.buildGhostGroup.remove(this.buildGhostGroup.children[1]);
    }
    if (!itemId) {
      this.buildGhostGroup.visible = false;
      return;
    }
    const item = BUILD_CATALOG.find((b) => b.id === itemId);
    if (!item) return;

    const model = this.factory.createBuildStructure(itemId);
    model.traverse((obj) => {
      if (obj instanceof THREE.Mesh && obj.material instanceof THREE.MeshStandardMaterial) {
        obj.material = obj.material.clone();
        obj.material.transparent = true;
        obj.material.opacity = 0.78;
      }
    });
    this.buildGhostGroup.add(model);
    this.buildPreviewPos.set(
      Math.round(this.currentCenter.x / PLOT_TILE_SIZE) * PLOT_TILE_SIZE,
      0,
      Math.round(this.currentCenter.z / PLOT_TILE_SIZE) * PLOT_TILE_SIZE
    );
    this.buildGhostGroup.visible = true;
    this.updateBuildGhostTransform();
  }

  public moveBuildPreviewToScreen(clientX: number, clientY: number): void {
    const worldPt = this.screenToGround(clientX, clientY);
    if (!worldPt) return;
    this.buildPreviewPos.set(
      Math.round(worldPt.x / PLOT_TILE_SIZE) * PLOT_TILE_SIZE,
      0,
      Math.round(worldPt.z / PLOT_TILE_SIZE) * PLOT_TILE_SIZE
    );
    this.updateBuildGhostTransform();
  }

  public rotateBuildPreview(): void {
    this.buildRotationQuarter = ((this.buildRotationQuarter + 1) % 4) as 0 | 1 | 2 | 3;
    this.updateBuildGhostTransform();
  }

  public getBuildPreviewState(): {
    itemId: string | null;
    x: number;
    y: number;
    z: number;
    rotationQuarter: 0 | 1 | 2 | 3;
    valid: boolean;
  } {
    return {
      itemId: this.buildPreviewItemId,
      x: this.buildPreviewPos.x,
      y: this.buildPreviewPos.y,
      z: this.buildPreviewPos.z,
      rotationQuarter: this.buildRotationQuarter,
      valid: this.buildPlacementValid,
    };
  }

  private updateBuildGhostTransform(): void {
    if (!this.buildPreviewItemId) return;
    const item = BUILD_CATALOG.find((b) => b.id === this.buildPreviewItemId);
    if (!item) return;

    const swapped = this.buildRotationQuarter % 2 === 1;
    const w = (swapped ? item.depth : item.width) * PLOT_TILE_SIZE;
    const d = (swapped ? item.width : item.depth) * PLOT_TILE_SIZE;
    this.buildFootprintMesh.scale.set(w, d, 1);

    this.buildGhostGroup.position.copy(this.buildPreviewPos);
    if (this.buildGhostGroup.children[1]) {
      this.buildGhostGroup.children[1].rotation.y = (this.buildRotationQuarter * Math.PI) / 2;
    }

    // Check simple pond water overlap so players don't drop stone flowerbeds underwater
    const inPond =
      Math.hypot((this.buildPreviewPos.x - 14.6) / 7.5, (this.buildPreviewPos.z - 13.8) / 10.5) < 0.92;
    this.buildPlacementValid = !inPond;
    (this.buildFootprintMesh.material as THREE.MeshBasicMaterial).color.set(
      this.buildPlacementValid ? '#7ef78e' : '#f26b6b'
    );
  }

  // ===== Camera Controls (Continuous Far / Medium / Close) =====

  public getZoom(): number {
    return this.currentZoom;
  }

  public getZoomTier(zoom = this.currentZoom): ZoomTier {
    if (zoom < 0.3) return 'far';
    if (zoom > 0.72) return 'close';
    return 'medium';
  }

  public setZoom(zoom: number): void {
    this.targetZoom = THREE.MathUtils.clamp(zoom, 0, 1);
  }

  public adjustZoom(delta: number): void {
    this.targetZoom = THREE.MathUtils.clamp(this.targetZoom + delta, 0, 1);
  }

  public panByPixels(dx: number, dy: number): void {
    // Scale pan speed gracefully with current camera distance
    const dist = this.zoomToDistance(this.currentZoom);
    const speed = (dist / 640) * 1.15;
    const cosA = Math.cos(this.cameraAzimuth);
    const sinA = Math.sin(this.cameraAzimuth);

    const worldDx = (-dx * cosA - dy * sinA) * speed;
    const worldDz = (dx * sinA - dy * cosA) * speed;

    this.targetCenter.x = THREE.MathUtils.clamp(
      this.targetCenter.x + worldDx,
      WORLD_BOUNDS.minX,
      WORLD_BOUNDS.maxX
    );
    this.targetCenter.z = THREE.MathUtils.clamp(
      this.targetCenter.z + worldDz,
      WORLD_BOUNDS.minZ,
      WORLD_BOUNDS.maxZ
    );
  }

  public setEdgePanVector(vx: number, vy: number): void {
    this.edgePanVx = vx;
    this.edgePanVy = vy;
  }

  public focusOnWorldPoint(x: number, z: number, desiredZoom?: number, immediate = false): void {
    this.targetCenter.x = THREE.MathUtils.clamp(x, WORLD_BOUNDS.minX, WORLD_BOUNDS.maxX);
    this.targetCenter.z = THREE.MathUtils.clamp(z, WORLD_BOUNDS.minZ, WORLD_BOUNDS.maxZ);
    if (desiredZoom !== undefined) {
      this.targetZoom = THREE.MathUtils.clamp(desiredZoom, 0, 1);
    }
    if (immediate) {
      this.updateCameraTransform(1);
    }
  }

  private zoomToDistance(z: number): number {
    // 0 -> 46 (far panoramic), 0.45 -> 23 (medium postcard), 1 -> 5.4 (close botanical)
    return 44 * Math.pow(1 - z, 1.45) + 5.4;
  }

  private zoomToPitch(z: number): number {
    // 0 -> 48 deg (scenic estate overview showing cottage & mountains), 0.45 -> 35 deg, 1 -> 19 deg (eye-level flower care)
    const deg = 48 - z * 29;
    return THREE.MathUtils.degToRad(deg);
  }

  private updateCameraTransform(lerpAlpha: number): void {
    this.currentCenter.lerp(this.targetCenter, lerpAlpha);
    this.currentZoom = THREE.MathUtils.lerp(this.currentZoom, this.targetZoom, lerpAlpha);

    const dist = this.zoomToDistance(this.currentZoom);
    const pitch = this.zoomToPitch(this.currentZoom);

    const horiz = Math.cos(pitch) * dist;
    const height = Math.sin(pitch) * dist;

    this.camera.position.set(
      this.currentCenter.x + Math.sin(this.cameraAzimuth) * horiz,
      this.currentCenter.y + height,
      this.currentCenter.z + Math.cos(this.cameraAzimuth) * horiz
    );
    this.camera.lookAt(
      this.currentCenter.x,
      this.currentCenter.y + (this.currentZoom > 0.7 ? 0.38 : 0.45),
      this.currentCenter.z
    );

    const tier = this.getZoomTier(this.currentZoom);
    if (tier !== this.lastZoomTier) {
      this.lastZoomTier = tier;
      this.onZoomTierChange?.(tier, this.currentZoom);
    }
  }

  // ===== Raycasting & Screen Projections =====

  public pickPlotAtScreen(clientX: number, clientY: number): PlotData | null {
    const rect = this.renderer.domElement.getBoundingClientRect();
    const ndc = new THREE.Vector2(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1
    );
    this.raycaster.setFromCamera(ndc, this.camera);
    const hits = this.raycaster.intersectObjects(this.pickableTileMeshes, false);
    if (hits.length === 0) return null;
    const plotId = hits[0].object.userData.plotId as string | undefined;
    return plotId ? this.gameState.getPlot(plotId) ?? null : null;
  }

  public pickPlotsInScreenRect(x1: number, y1: number, x2: number, y2: number): string[] {
    const minX = Math.min(x1, x2);
    const maxX = Math.max(x1, x2);
    const minY = Math.min(y1, y2);
    const maxY = Math.max(y1, y2);
    const result: string[] = [];
    for (const plot of this.gameState.getAllPlots()) {
      if (!this.gameState.isZoneUnlocked(plot.zoneId)) continue;
      const proj = this.projectWorldToScreen(plot.worldX, plot.worldY + 0.15, plot.worldZ);
      if (proj.visible && proj.x >= minX && proj.x <= maxX && proj.y >= minY && proj.y <= maxY) {
        result.push(plot.id);
      }
    }
    return result;
  }

  public screenToGround(clientX: number, clientY: number): THREE.Vector3 | null {
    const rect = this.renderer.domElement.getBoundingClientRect();
    const ndc = new THREE.Vector2(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1
    );
    this.raycaster.setFromCamera(ndc, this.camera);
    const pt = new THREE.Vector3();
    return this.raycaster.ray.intersectPlane(this.groundPlane, pt);
  }

  public projectWorldToScreen(x: number, y: number, z: number): ScreenProjection {
    const v = new THREE.Vector3(x, y, z).project(this.camera);
    const rect = this.renderer.domElement.getBoundingClientRect();
    return {
      x: (v.x * 0.5 + 0.5) * rect.width,
      y: (-v.y * 0.5 + 0.5) * rect.height,
      visible: v.z < 1 && v.z > -1,
    };
  }

  // ===== Dynamic Environment & Lighting =====

  public applyEnvironment(timeOfDay: TimeOfDay, weather: Weather): void {
    const presets: Record<
      TimeOfDay,
      { sky: string; fog: string; sunColor: string; sunInt: number; hemiInt: number; lantern: number; sunPos: [number, number, number] }
    > = {
      morning: {
        sky: '#cde4df',
        fog: '#d5e6dc',
        sunColor: '#fff4d8',
        sunInt: 1.75,
        hemiInt: 1.12,
        lantern: 0.25,
        sunPos: [28, 28, 20],
      },
      noon: {
        sky: '#b9dceb',
        fog: '#cce2e5',
        sunColor: '#fffcf2',
        sunInt: 1.95,
        hemiInt: 1.18,
        lantern: 0.1,
        sunPos: [14, 42, 16],
      },
      golden: {
        sky: '#e5d4be',
        fog: '#dfd0bc',
        sunColor: '#ffd79a',
        sunInt: 1.95,
        hemiInt: 1.08,
        lantern: 0.95,
        sunPos: [24, 24, 20],
      },
      evening: {
        sky: '#2c3d4d',
        fog: '#2c3d4a',
        sunColor: '#98b4dc',
        sunInt: 0.72,
        hemiInt: 0.58,
        lantern: 2.3,
        sunPos: [-18, 22, -16],
      },
    };
    const p = presets[timeOfDay];
    const fogDensity = weather === 'mist' ? 0.0145 : weather === 'rain' ? 0.013 : 0.0085;
    this.scene.background = new THREE.Color(weather === 'rain' ? '#8ea2a6' : p.sky);
    this.scene.fog = new THREE.FogExp2(weather === 'rain' ? '#91a5a8' : p.fog, fogDensity);
    this.sunLight.color.set(p.sunColor);
    this.sunLight.intensity = weather === 'rain' ? p.sunInt * 0.72 : p.sunInt;
    this.sunLight.position.set(...p.sunPos);
    this.hemiLight.intensity = p.hemiInt;

    for (const m of this.worldRefs.lanternEmissives) {
      m.emissiveIntensity = p.lantern;
    }
    for (const l of this.worldRefs.lanternLights) {
      l.intensity = p.lantern * 1.15;
    }
  }

  // ===== Tactile 3D Feedback Particles =====

  public spawnBurst(x: number, y: number, z: number, kind: 'soil' | 'water' | 'harvest' | 'sparkle'): void {
    const colorMap = {
      soil: '#7a5233',
      water: '#7ad4f5',
      harvest: '#ffd966',
      sparkle: '#b6f79c',
    };
    const count = kind === 'harvest' ? 14 : 9;
    const mat = new THREE.MeshBasicMaterial({ color: colorMap[kind] });
    for (let i = 0; i < count; i++) {
      const m = new THREE.Mesh(this.particleGeo, mat);
      m.position.set(x + (Math.random() - 0.5) * 0.5, y + 0.2, z + (Math.random() - 0.5) * 0.5);
      const angle = Math.random() * Math.PI * 2;
      const spd = 0.8 + Math.random() * 1.6;
      this.particlesGroup.add(m);
      this.particles.push({
        mesh: m,
        vx: Math.cos(angle) * spd,
        vy: 1.8 + Math.random() * 2.2,
        vz: Math.sin(angle) * spd,
        life: 0,
        maxLife: 0.55 + Math.random() * 0.3,
      });
    }
  }

  public capturePhotoDataUrl(): string {
    this.renderer.render(this.scene, this.camera);
    return this.renderer.domElement.toDataURL('image/png');
  }

  public resize(): void {
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  }

  // ===== Render Loop =====

  private startLoop(): void {
    const step = () => {
      this.rafId = requestAnimationFrame(step);
      const dt = Math.min(0.05, this.clock.getDelta());
      this.elapsed += dt;

      // Edge panning during tool brush strokes
      if (Math.abs(this.edgePanVx) > 0.01 || Math.abs(this.edgePanVy) > 0.01) {
        this.panByPixels(this.edgePanVx * dt * 260, this.edgePanVy * dt * 260);
      }

      this.updateCameraTransform(Math.min(1, dt * 8.5));

      // Animate swimming Koi
      for (const k of this.worldRefs.koiList) {
        const t = this.elapsed * k.speed + k.phase;
        const nx = k.centerX + Math.cos(t) * k.radiusX;
        const nz = k.centerZ + Math.sin(t * 0.8) * k.radiusZ;
        const dx = nx - k.mesh.position.x;
        const dz = nz - k.mesh.position.z;
        k.mesh.position.set(nx, 0.02, nz);
        k.mesh.rotation.y = Math.atan2(dx, dz);
      }

      // Animate waterfall shimmer & pond ripples
      this.textures.waterSurface.offset.y -= dt * 0.04;
      this.worldRefs.waterfallMeshes.forEach((wf, idx) => {
        wf.position.y = 0.65 + Math.sin(this.elapsed * 7 + idx * 1.4) * 0.08;
      });

      // Gentle botanical wind sway
      const swayBase = Math.sin(this.elapsed * 1.7);
      for (const plant of this.plotPlantGroups.values()) {
        if (plant.userData.isBlooming) {
          plant.rotation.z = Math.sin(this.elapsed * 1.8 + (plant.userData.swayPhase || 0)) * 0.035;
        }
      }
      for (let i = 0; i < this.worldRefs.windTrees.length; i++) {
        this.worldRefs.windTrees[i].rotation.z = swayBase * 0.012 * (i % 2 === 0 ? 1 : -1);
      }

      // Drifting cherry petals
      const posAttr = this.ambientPetals.geometry.getAttribute('position') as THREE.BufferAttribute;
      for (let i = 0; i < posAttr.count; i++) {
        let px = posAttr.getX(i) + dt * 0.65;
        let py = posAttr.getY(i) - dt * 0.42;
        let pz = posAttr.getZ(i) + Math.sin(this.elapsed + i) * dt * 0.35;
        if (py < 0.2) {
          py = 10 + Math.random() * 4;
          px = this.currentCenter.x + (Math.random() - 0.5) * 42;
          pz = this.currentCenter.z + (Math.random() - 0.5) * 34;
        }
        posAttr.setXYZ(i, px, py, pz);
      }
      posAttr.needsUpdate = true;

      // Update burst particles
      for (let i = this.particles.length - 1; i >= 0; i--) {
        const pt = this.particles[i];
        pt.life += dt;
        if (pt.life >= pt.maxLife) {
          this.particlesGroup.remove(pt.mesh);
          this.particles.splice(i, 1);
          continue;
        }
        pt.vy -= 7.2 * dt;
        pt.mesh.position.x += pt.vx * dt;
        pt.mesh.position.y = Math.max(0.08, pt.mesh.position.y + pt.vy * dt);
        pt.mesh.position.z += pt.vz * dt;
        const remain = 1 - pt.life / pt.maxLife;
        pt.mesh.scale.setScalar(remain);
      }

      this.renderer.render(this.scene, this.camera);
    };
    this.rafId = requestAnimationFrame(step);
  }

  public dispose(): void {
    cancelAnimationFrame(this.rafId);
    this.renderer.dispose();
  }
}
