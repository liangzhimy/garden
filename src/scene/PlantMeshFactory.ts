import * as THREE from 'three';
import type { FlowerSilhouette, PlotStage } from '../types/game';
import type { ProceduralTextures } from './TextureFactory';

/**
 * Shared geometry & material cache for crisp, lightweight multi-stage 3D plants and buildable structures.
 */
export class PlantMeshFactory {
  private sphereGeo = new THREE.SphereGeometry(1, 10, 8);
  private coneGeo = new THREE.ConeGeometry(1, 1, 8);
  private cylGeo = new THREE.CylinderGeometry(1, 1, 1, 8);
  private boxGeo = new THREE.BoxGeometry(1, 1, 1);
  private dodecaGeo = new THREE.DodecahedronGeometry(1, 0);
  private leafGeo = new THREE.SphereGeometry(1, 7, 5);
  private matCache = new Map<string, THREE.MeshStandardMaterial>();
  private textures: ProceduralTextures;

  constructor(textures: ProceduralTextures) {
    this.textures = textures;
  }

  private mat(color: string, roughness = 0.72, metalness = 0.04, emissive?: string, emissiveIntensity = 0): THREE.MeshStandardMaterial {
    const key = `${color}_${roughness}_${metalness}_${emissive ?? ''}_${emissiveIntensity}`;
    let m = this.matCache.get(key);
    if (!m) {
      m = new THREE.MeshStandardMaterial({
        color,
        roughness,
        metalness,
        ...(emissive ? { emissive, emissiveIntensity } : {}),
      });
      this.matCache.set(key, m);
    }
    return m;
  }

  public createPlantVisual(
    stage: PlotStage,
    silhouette: FlowerSilhouette,
    primaryColor: string,
    secondaryColor: string,
    foliageColor: string,
    seedOffset = 0
  ): THREE.Group {
    const group = new THREE.Group();
    if (stage === 'tilled') return group;

    if (stage === 'untilled') {
      // Lightweight accent only on sparse tiles; base grass/clovers are baked in untilledMeadowTile texture
      if (Math.floor(seedOffset * 100) % 9 === 0) {
        const tuft = new THREE.Mesh(this.coneGeo, this.mat('#628d4b', 0.85));
        tuft.scale.set(0.11, 0.22, 0.11);
        tuft.position.set(0.18, 0.11, -0.14);
        group.add(tuft);
      }
      return group;
    }

    if (stage === 'dormant') {
      const twigMat = this.mat('#7b6246', 0.9);
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2 + seedOffset;
        const twig = new THREE.Mesh(this.cylGeo, twigMat);
        twig.scale.set(0.025, 0.36 + (i % 2) * 0.1, 0.025);
        twig.position.set(Math.cos(a) * 0.14, 0.18, Math.sin(a) * 0.14);
        twig.rotation.z = Math.cos(a) * 0.32;
        twig.rotation.x = Math.sin(a) * 0.32;
        group.add(twig);
      }
      return group;
    }

    const leafMat = this.mat(foliageColor, 0.72);
    const stemMat = this.mat('#3f6b3a', 0.76);

    if (stage === 'growing') {
      // Fresh lively twin-sprout cluster
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * Math.PI * 2 + seedOffset;
        const dx = Math.cos(a) * 0.18;
        const dz = Math.sin(a) * 0.18;
        const stem = new THREE.Mesh(this.cylGeo, stemMat);
        stem.scale.set(0.024, 0.24, 0.024);
        stem.position.set(dx, 0.12, dz);
        group.add(stem);

        for (const side of [-1, 1]) {
          const leaf = new THREE.Mesh(this.leafGeo, leafMat);
          leaf.scale.set(0.11, 0.032, 0.065);
          leaf.position.set(dx + side * 0.08, 0.22, dz);
          leaf.rotation.z = side * -0.45;
          leaf.rotation.y = a;
          group.add(leaf);
        }
      }
      return group;
    }

    if (stage === 'budding') {
      // Fuller foliage mound with closed colorful buds
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2 + seedOffset;
        const leaf = new THREE.Mesh(this.leafGeo, leafMat);
        leaf.scale.set(0.24, 0.09, 0.16);
        leaf.position.set(Math.cos(a) * 0.22, 0.15, Math.sin(a) * 0.22);
        leaf.rotation.y = -a;
        leaf.rotation.z = -0.3;
        group.add(leaf);
      }
      const budMat = this.mat(primaryColor, 0.6);
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * Math.PI * 2 + seedOffset;
        const r = i === 0 ? 0.04 : 0.18;
        const h = 0.36 + (i % 2) * 0.09;
        const stem = new THREE.Mesh(this.cylGeo, stemMat);
        stem.scale.set(0.025, h, 0.025);
        stem.position.set(Math.cos(a) * r, h * 0.5, Math.sin(a) * r);
        group.add(stem);

        const bud = new THREE.Mesh(this.sphereGeo, budMat);
        bud.scale.set(0.085, 0.12, 0.085);
        bud.position.set(Math.cos(a) * r, h + 0.04, Math.sin(a) * r);
        group.add(bud);
      }
      return group;
    }

    // ===== Full Blooming Stage: Distinct Botanical Silhouettes =====
    const pMat = this.mat(primaryColor, 0.56);
    const sMat = this.mat(secondaryColor, 0.58);

    // Base lush foliage cushion
    const foliageCount = silhouette === 'sunflower' ? 5 : 7;
    for (let i = 0; i < foliageCount; i++) {
      const a = (i / foliageCount) * Math.PI * 2 + seedOffset;
      const leaf = new THREE.Mesh(this.leafGeo, leafMat);
      leaf.scale.set(0.28, 0.11, 0.2);
      leaf.position.set(Math.cos(a) * 0.26, 0.18, Math.sin(a) * 0.26);
      leaf.rotation.y = -a;
      leaf.rotation.z = -0.22;
      leaf.castShadow = true;
      group.add(leaf);
    }

    switch (silhouette) {
      case 'hydrangea': {
        // 3 lush rounded multi-floret hydrangea globes
        const centers = [
          [0, 0.54, 0, 0.28],
          [-0.25, 0.43, 0.16, 0.22],
          [0.24, 0.45, -0.15, 0.23],
          [0.14, 0.40, 0.23, 0.20],
        ];
        centers.forEach(([cx, cy, cz, rad], idx) => {
          const core = new THREE.Mesh(this.dodecaGeo, idx % 2 === 0 ? pMat : sMat);
          core.scale.setScalar(rad * 0.85);
          core.position.set(cx, cy, cz);
          core.castShadow = true;
          group.add(core);
          for (let f = 0; f < 6; f++) {
            const fa = (f / 6) * Math.PI * 2 + idx;
            const floret = new THREE.Mesh(this.sphereGeo, f % 2 === 0 ? pMat : sMat);
            floret.scale.setScalar(rad * 0.45);
            floret.position.set(
              cx + Math.cos(fa) * rad * 0.65,
              cy + (f % 2 === 0 ? 0.06 : -0.02),
              cz + Math.sin(fa) * rad * 0.65
            );
            group.add(floret);
          }
        });
        break;
      }

      case 'rose': {
        // 5 layered romantic cup roses on sturdy stems
        const spots = [
          [0, 0.66, 0, 1.1],
          [-0.26, 0.52, 0.18, 0.9],
          [0.25, 0.56, 0.14, 0.95],
          [-0.14, 0.54, -0.24, 0.88],
          [0.2, 0.48, -0.22, 0.85],
        ];
        spots.forEach(([x, y, z, sc]) => {
          const stem = new THREE.Mesh(this.cylGeo, stemMat);
          stem.scale.set(0.024, y, 0.024);
          stem.position.set(x, y * 0.5, z);
          group.add(stem);

          const outer = new THREE.Mesh(this.dodecaGeo, pMat);
          outer.scale.set(0.15 * sc, 0.12 * sc, 0.15 * sc);
          outer.position.set(x, y + 0.04, z);
          outer.castShadow = true;
          group.add(outer);

          const inner = new THREE.Mesh(this.sphereGeo, sMat);
          inner.scale.set(0.095 * sc, 0.095 * sc, 0.095 * sc);
          inner.position.set(x, y + 0.08, z);
          group.add(inner);
        });
        break;
      }

      case 'lavender': {
        // 9 slender fragrant purple flower spikes
        for (let i = 0; i < 9; i++) {
          const a = (i / 9) * Math.PI * 2 + seedOffset;
          const r = i === 0 ? 0.02 : 0.15 + (i % 2) * 0.14;
          const h = 0.58 + (i % 3) * 0.11;
          const x = Math.cos(a) * r;
          const z = Math.sin(a) * r;
          const stem = new THREE.Mesh(this.cylGeo, stemMat);
          stem.scale.set(0.018, h, 0.018);
          stem.position.set(x, h * 0.5, z);
          stem.rotation.z = -x * 0.5;
          stem.rotation.x = z * 0.5;
          group.add(stem);

          const spike = new THREE.Mesh(this.coneGeo, i % 2 === 0 ? pMat : sMat);
          spike.scale.set(0.068, 0.28, 0.068);
          spike.position.set(x * 1.15, h + 0.06, z * 1.15);
          spike.rotation.z = -x * 0.5;
          spike.rotation.x = z * 0.5;
          spike.castShadow = true;
          group.add(spike);
        }
        break;
      }

      case 'sunflower': {
        // 3 tall golden sunflowers facing sunlit angle
        const spots = [
          [0, 0.96, 0, 1.05],
          [-0.24, 0.76, 0.18, 0.82],
          [0.24, 0.80, -0.14, 0.86],
        ];
        spots.forEach(([x, y, z, sc]) => {
          const stem = new THREE.Mesh(this.cylGeo, stemMat);
          stem.scale.set(0.036 * sc, y, 0.036 * sc);
          stem.position.set(x, y * 0.5, z);
          stem.castShadow = true;
          group.add(stem);

          const head = new THREE.Group();
          head.position.set(x, y + 0.04, z);
          head.rotation.x = 0.55;
          const disc = new THREE.Mesh(this.cylGeo, sMat);
          disc.scale.set(0.14 * sc, 0.05 * sc, 0.14 * sc);
          head.add(disc);

          for (let p = 0; p < 10; p++) {
            const pa = (p / 10) * Math.PI * 2;
            const petal = new THREE.Mesh(this.leafGeo, pMat);
            petal.scale.set(0.08 * sc, 0.025 * sc, 0.14 * sc);
            petal.position.set(Math.cos(pa) * 0.18 * sc, 0, Math.sin(pa) * 0.18 * sc);
            petal.rotation.y = -pa + Math.PI / 2;
            head.add(petal);
          }
          group.add(head);
        });
        break;
      }

      case 'tulip': {
        // 6 graceful cup tulips
        for (let i = 0; i < 6; i++) {
          const a = (i / 6) * Math.PI * 2 + seedOffset;
          const r = i === 0 ? 0.03 : 0.22;
          const h = 0.52 + (i % 2) * 0.12;
          const x = Math.cos(a) * r;
          const z = Math.sin(a) * r;
          const stem = new THREE.Mesh(this.cylGeo, stemMat);
          stem.scale.set(0.022, h, 0.022);
          stem.position.set(x, h * 0.5, z);
          group.add(stem);

          const cup = new THREE.Mesh(this.sphereGeo, i % 3 === 0 ? sMat : pMat);
          cup.scale.set(0.095, 0.15, 0.095);
          cup.position.set(x, h + 0.07, z);
          cup.castShadow = true;
          group.add(cup);
        }
        break;
      }

      case 'cosmos': {
        // 6 airy dancing star-blooms with warm gold centers
        for (let i = 0; i < 6; i++) {
          const a = (i / 6) * Math.PI * 2 + seedOffset;
          const r = i === 0 ? 0.03 : 0.24;
          const h = 0.56 + (i % 3) * 0.1;
          const x = Math.cos(a) * r;
          const z = Math.sin(a) * r;
          const stem = new THREE.Mesh(this.cylGeo, stemMat);
          stem.scale.set(0.017, h, 0.017);
          stem.position.set(x, h * 0.5, z);
          group.add(stem);

          const blossom = new THREE.Group();
          blossom.position.set(x, h + 0.02, z);
          blossom.rotation.x = 0.2;
          const center = new THREE.Mesh(this.sphereGeo, sMat);
          center.scale.set(0.06, 0.04, 0.06);
          blossom.add(center);
          for (let p = 0; p < 6; p++) {
            const pa = (p / 6) * Math.PI * 2;
            const pet = new THREE.Mesh(this.leafGeo, pMat);
            pet.scale.set(0.065, 0.016, 0.11);
            pet.position.set(Math.cos(pa) * 0.1, 0, Math.sin(pa) * 0.1);
            pet.rotation.y = -pa + Math.PI / 2;
            blossom.add(pet);
          }
          group.add(blossom);
        }
        break;
      }

      case 'anemone': {
        // 5 velvet ivory blossoms with bold ink-dark centers
        for (let i = 0; i < 5; i++) {
          const a = (i / 5) * Math.PI * 2 + seedOffset;
          const r = i === 0 ? 0.04 : 0.23;
          const h = 0.44 + (i % 2) * 0.1;
          const x = Math.cos(a) * r;
          const z = Math.sin(a) * r;
          const stem = new THREE.Mesh(this.cylGeo, stemMat);
          stem.scale.set(0.022, h, 0.022);
          stem.position.set(x, h * 0.5, z);
          group.add(stem);

          const dish = new THREE.Mesh(this.cylGeo, pMat);
          dish.scale.set(0.15, 0.035, 0.15);
          dish.position.set(x, h + 0.03, z);
          dish.castShadow = true;
          group.add(dish);

          const eye = new THREE.Mesh(this.sphereGeo, sMat);
          eye.scale.set(0.068, 0.055, 0.068);
          eye.position.set(x, h + 0.055, z);
          group.add(eye);
        }
        break;
      }

      case 'lilyOfValley': {
        // Broad upright leaves + arching stems with hanging pearly bells
        for (let i = 0; i < 4; i++) {
          const a = (i / 4) * Math.PI * 2 + seedOffset;
          const stem = new THREE.Mesh(this.cylGeo, stemMat);
          stem.scale.set(0.018, 0.52, 0.018);
          stem.position.set(Math.cos(a) * 0.16, 0.26, Math.sin(a) * 0.16);
          stem.rotation.z = -Math.cos(a) * 0.38;
          stem.rotation.x = Math.sin(a) * 0.38;
          group.add(stem);

          for (let b = 0; b < 3; b++) {
            const bell = new THREE.Mesh(this.sphereGeo, pMat);
            bell.scale.set(0.055, 0.065, 0.055);
            bell.position.set(
              Math.cos(a) * (0.2 + b * 0.07),
              0.48 - b * 0.07,
              Math.sin(a) * (0.2 + b * 0.07)
            );
            group.add(bell);
          }
        }
        break;
      }
    }

    return group;
  }

  public createBuildStructure(itemId: string): THREE.Group {
    const g = new THREE.Group();
    const woodMat = new THREE.MeshStandardMaterial({ map: this.textures.woodGrain, roughness: 0.78 });
    const stoneMat = new THREE.MeshStandardMaterial({ map: this.textures.cottageStone, roughness: 0.86 });
    const cobbleMat = new THREE.MeshStandardMaterial({ map: this.textures.cobblestone, roughness: 0.88 });
    const soilMat = new THREE.MeshStandardMaterial({ map: this.textures.tilledSoilWet, roughness: 0.92 });
    const glassMat = new THREE.MeshStandardMaterial({
      color: '#d8f0ee',
      roughness: 0.15,
      metalness: 0.2,
      transparent: true,
      opacity: 0.45,
    });
    const ironMat = this.mat('#2f3932', 0.45, 0.55);

    const addFlowerCluster = (x: number, y: number, z: number, c1: string, c2: string, r = 0.22) => {
      const bush = new THREE.Mesh(this.dodecaGeo, this.mat('#3d6d43', 0.78));
      bush.scale.set(r * 1.4, r * 0.85, r * 1.4);
      bush.position.set(x, y, z);
      g.add(bush);
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * Math.PI * 2;
        const fl = new THREE.Mesh(this.sphereGeo, this.mat(i % 2 === 0 ? c1 : c2, 0.55));
        fl.scale.setScalar(r * 0.52);
        fl.position.set(x + Math.cos(a) * r * 0.65, y + r * 0.5, z + Math.sin(a) * r * 0.65);
        g.add(fl);
      }
    };

    switch (itemId) {
      case 'bed_wood':
      case 'bed_stone': {
        const frameMat = itemId === 'bed_wood' ? woodMat : stoneMat;
        const box = new THREE.Mesh(this.boxGeo, frameMat);
        box.scale.set(3.0, 0.55, 1.45);
        box.position.y = 0.275;
        box.castShadow = true;
        box.receiveShadow = true;
        g.add(box);
        const dirt = new THREE.Mesh(this.boxGeo, soilMat);
        dirt.scale.set(2.74, 0.14, 1.2);
        dirt.position.y = 0.54;
        g.add(dirt);
        addFlowerCluster(-0.85, 0.68, 0, '#eb86a2', '#f8d2dc', 0.26);
        addFlowerCluster(0, 0.72, 0.05, '#7e93eb', '#d5d0fb', 0.28);
        addFlowerCluster(0.88, 0.68, -0.05, '#f2c155', '#fbe4a4', 0.25);
        break;
      }

      case 'bed_arch': {
        const base = new THREE.Mesh(this.boxGeo, stoneMat);
        base.scale.set(3.0, 0.45, 2.8);
        base.position.y = 0.225;
        base.castShadow = true;
        g.add(base);
        for (const sx of [-1.25, 1.25]) {
          const post = new THREE.Mesh(this.boxGeo, woodMat);
          post.scale.set(0.18, 2.4, 0.18);
          post.position.set(sx, 1.4, 0);
          post.castShadow = true;
          g.add(post);
        }
        const beam = new THREE.Mesh(this.boxGeo, woodMat);
        beam.scale.set(2.9, 0.2, 0.42);
        beam.position.set(0, 2.6, 0);
        g.add(beam);
        addFlowerCluster(-1.1, 2.55, 0, '#ee8aa6', '#f9ceda', 0.36);
        addFlowerCluster(0, 2.7, 0, '#f3a6bc', '#ffffff', 0.38);
        addFlowerCluster(1.1, 2.55, 0, '#ee8aa6', '#f9ceda', 0.36);
        addFlowerCluster(-0.7, 0.6, 0.7, '#9b7ce8', '#d2c2fb', 0.3);
        addFlowerCluster(0.7, 0.6, -0.6, '#eb7f95', '#f8c3b8', 0.3);
        break;
      }

      case 'bed_round': {
        const ring = new THREE.Mesh(this.cylGeo, stoneMat);
        ring.scale.set(1.45, 0.5, 1.45);
        ring.position.y = 0.25;
        ring.castShadow = true;
        g.add(ring);
        const dirt = new THREE.Mesh(this.cylGeo, soilMat);
        dirt.scale.set(1.25, 0.54, 1.25);
        dirt.position.y = 0.27;
        g.add(dirt);
        addFlowerCluster(0, 0.72, 0, '#f398b4', '#fff2f7', 0.38);
        for (let i = 0; i < 5; i++) {
          const a = (i / 5) * Math.PI * 2;
          addFlowerCluster(Math.cos(a) * 0.72, 0.62, Math.sin(a) * 0.72, '#8299ec', '#b69af0', 0.24);
        }
        break;
      }

      case 'bed_terrace': {
        const lower = new THREE.Mesh(this.boxGeo, stoneMat);
        lower.scale.set(4.5, 0.5, 2.9);
        lower.position.y = 0.25;
        lower.castShadow = true;
        g.add(lower);
        const upper = new THREE.Mesh(this.boxGeo, woodMat);
        upper.scale.set(3.4, 0.55, 1.65);
        upper.position.set(0, 0.75, -0.35);
        upper.castShadow = true;
        g.add(upper);
        addFlowerCluster(-1.2, 1.15, -0.35, '#8a72df', '#c6b3fa', 0.32);
        addFlowerCluster(0, 1.2, -0.35, '#ee8ca6', '#ffd2df', 0.35);
        addFlowerCluster(1.2, 1.15, -0.35, '#7e9ee8', '#c4d8fc', 0.32);
        addFlowerCluster(-1.3, 0.65, 0.85, '#f4c04e', '#ffe49e', 0.26);
        addFlowerCluster(1.3, 0.65, 0.85, '#f29bc0', '#fff0f7', 0.26);
        break;
      }

      case 'road_cobble': {
        const tile = new THREE.Mesh(this.boxGeo, cobbleMat);
        tile.scale.set(1.58, 0.08, 1.58);
        tile.position.y = 0.04;
        tile.receiveShadow = true;
        g.add(tile);
        break;
      }

      case 'road_wood_deck': {
        const deck = new THREE.Mesh(this.boxGeo, woodMat);
        deck.scale.set(3.15, 0.14, 1.56);
        deck.position.y = 0.07;
        deck.receiveShadow = true;
        deck.castShadow = true;
        g.add(deck);
        break;
      }

      case 'build_pergola': {
        const floor = new THREE.Mesh(this.boxGeo, cobbleMat);
        floor.scale.set(4.4, 0.16, 4.4);
        floor.position.y = 0.08;
        floor.receiveShadow = true;
        g.add(floor);
        for (const sx of [-1.85, 1.85]) {
          for (const sz of [-1.85, 1.85]) {
            const p = new THREE.Mesh(this.boxGeo, woodMat);
            p.scale.set(0.22, 2.7, 0.22);
            p.position.set(sx, 1.45, sz);
            p.castShadow = true;
            g.add(p);
          }
        }
        for (let i = -2; i <= 2; i++) {
          const rafter = new THREE.Mesh(this.boxGeo, woodMat);
          rafter.scale.set(4.3, 0.16, 0.18);
          rafter.position.set(0, 2.85, i * 0.82);
          g.add(rafter);
        }
        const table = new THREE.Mesh(this.cylGeo, woodMat);
        table.scale.set(0.7, 0.82, 0.7);
        table.position.y = 0.55;
        g.add(table);
        addFlowerCluster(-1.4, 3.0, 1.4, '#ef8ba7', '#ffd6e2', 0.55);
        addFlowerCluster(1.2, 3.02, -1.2, '#f29eb6', '#fff2f6', 0.52);
        addFlowerCluster(0, 3.05, 0.4, '#e57c9c', '#ffc7d9', 0.48);
        break;
      }

      case 'build_mini_glasshouse': {
        const plinth = new THREE.Mesh(this.boxGeo, stoneMat);
        plinth.scale.set(4.4, 0.45, 3.0);
        plinth.position.y = 0.225;
        g.add(plinth);
        const body = new THREE.Mesh(this.boxGeo, glassMat);
        body.scale.set(4.2, 2.1, 2.8);
        body.position.y = 1.5;
        g.add(body);
        const roof = new THREE.Mesh(this.coneGeo, glassMat);
        roof.scale.set(2.9, 1.2, 2.1);
        roof.rotation.y = Math.PI / 4;
        roof.position.y = 3.15;
        g.add(roof);
        const frame = new THREE.Mesh(this.boxGeo, ironMat);
        frame.scale.set(4.3, 0.12, 2.9);
        frame.position.y = 2.55;
        g.add(frame);
        const lamp = new THREE.Mesh(this.sphereGeo, this.mat('#ffe2a8', 0.2, 0, '#ffcb6b', 1.4));
        lamp.scale.setScalar(0.22);
        lamp.position.y = 2.1;
        g.add(lamp);
        break;
      }

      case 'decor_lantern': {
        const ped = new THREE.Mesh(this.boxGeo, stoneMat);
        ped.scale.set(0.45, 0.75, 0.45);
        ped.position.y = 0.375;
        ped.castShadow = true;
        g.add(ped);
        const glow = new THREE.Mesh(this.boxGeo, this.mat('#ffe7b0', 0.25, 0, '#ffbe55', 1.3));
        glow.scale.set(0.32, 0.38, 0.32);
        glow.position.y = 0.96;
        g.add(glow);
        const cap = new THREE.Mesh(this.coneGeo, ironMat);
        cap.scale.set(0.38, 0.26, 0.38);
        cap.rotation.y = Math.PI / 4;
        cap.position.y = 1.28;
        g.add(cap);
        break;
      }

      case 'decor_bench': {
        const seat = new THREE.Mesh(this.boxGeo, woodMat);
        seat.scale.set(2.2, 0.12, 0.65);
        seat.position.y = 0.56;
        seat.castShadow = true;
        g.add(seat);
        const back = new THREE.Mesh(this.boxGeo, woodMat);
        back.scale.set(2.2, 0.52, 0.1);
        back.position.set(0, 0.95, -0.28);
        g.add(back);
        for (const sx of [-0.9, 0.9]) {
          const leg = new THREE.Mesh(this.boxGeo, ironMat);
          leg.scale.set(0.1, 0.56, 0.6);
          leg.position.set(sx, 0.28, 0);
          g.add(leg);
        }
        break;
      }

      case 'decor_fountain': {
        const basin = new THREE.Mesh(this.cylGeo, stoneMat);
        basin.scale.set(1.35, 0.48, 1.35);
        basin.position.y = 0.24;
        basin.castShadow = true;
        g.add(basin);
        const water = new THREE.Mesh(this.cylGeo, this.mat('#5cb4ba', 0.18, 0.1));
        water.scale.set(1.18, 0.52, 1.18);
        water.position.y = 0.25;
        g.add(water);
        const pillar = new THREE.Mesh(this.cylGeo, stoneMat);
        pillar.scale.set(0.28, 1.1, 0.28);
        pillar.position.y = 0.78;
        g.add(pillar);
        const topBowl = new THREE.Mesh(this.cylGeo, stoneMat);
        topBowl.scale.set(0.68, 0.22, 0.68);
        topBowl.position.y = 1.3;
        g.add(topBowl);
        break;
      }

      case 'plant_cherry_tree': {
        const trunk = new THREE.Mesh(this.cylGeo, this.mat('#614434', 0.88));
        trunk.scale.set(0.22, 2.3, 0.26);
        trunk.position.y = 1.15;
        trunk.castShadow = true;
        g.add(trunk);
        const puffs = [
          [0, 2.8, 0, 1.25],
          [-0.85, 2.45, 0.45, 0.9],
          [0.9, 2.5, -0.35, 0.95],
          [0.2, 2.4, 0.85, 0.85],
        ];
        puffs.forEach(([x, y, z, r], i) => {
          const crown = new THREE.Mesh(
            this.dodecaGeo,
            this.mat(i % 2 === 0 ? '#f6bfd2' : '#fce0ea', 0.75)
          );
          crown.scale.set(r, r * 0.78, r);
          crown.position.set(x, y, z);
          crown.castShadow = true;
          g.add(crown);
        });
        break;
      }

      case 'plant_wisteria_arch': {
        for (const sx of [-1.25, 1.25]) {
          const post = new THREE.Mesh(this.boxGeo, woodMat);
          post.scale.set(0.18, 2.6, 0.18);
          post.position.set(sx, 1.3, 0);
          post.castShadow = true;
          g.add(post);
        }
        const top = new THREE.Mesh(this.boxGeo, woodMat);
        top.scale.set(2.9, 0.2, 0.85);
        top.position.y = 2.65;
        g.add(top);
        for (let i = -3; i <= 3; i++) {
          const drop = new THREE.Mesh(
            this.coneGeo,
            this.mat(i % 2 === 0 ? '#b48ef2' : '#d2bbf9', 0.65)
          );
          drop.scale.set(0.16, 0.85 + Math.abs(i % 2) * 0.3, 0.16);
          drop.rotation.x = Math.PI;
          drop.position.set(i * 0.36, 2.15, (i % 2) * 0.18);
          g.add(drop);
        }
        break;
      }
    }

    return g;
  }
}
