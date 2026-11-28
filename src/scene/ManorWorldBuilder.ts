import * as THREE from 'three';
import { ESTATE_ZONES } from '../data/zones';
import type { ProceduralTextures } from './TextureFactory';

export interface AnimatedWorldRefs {
  koiList: Array<{ mesh: THREE.Group; centerX: number; centerZ: number; radiusX: number; radiusZ: number; speed: number; phase: number }>;
  waterfallMeshes: THREE.Mesh[];
  waterSurfaceMesh: THREE.Mesh;
  lanternEmissives: THREE.MeshStandardMaterial[];
  lanternLights: THREE.PointLight[];
  zoneLocks: Map<string, THREE.Group>;
  windTrees: THREE.Group[];
}

export function buildContinuousManorWorld(
  parent: THREE.Group,
  textures: ProceduralTextures
): AnimatedWorldRefs {
  const koiList: AnimatedWorldRefs['koiList'] = [];
  const waterfallMeshes: THREE.Mesh[] = [];
  const lanternEmissives: THREE.MeshStandardMaterial[] = [];
  const lanternLights: THREE.PointLight[] = [];
  const zoneLocks = new Map<string, THREE.Group>();
  const windTrees: THREE.Group[] = [];

  // Shared materials
  const grassMat = new THREE.MeshStandardMaterial({ map: textures.meadowGrass, roughness: 0.92 });
  const stoneMat = new THREE.MeshStandardMaterial({ map: textures.cottageStone, roughness: 0.85 });
  const cobbleMat = new THREE.MeshStandardMaterial({ map: textures.cobblestone, roughness: 0.88 });
  const slateMat = new THREE.MeshStandardMaterial({ map: textures.slateRoof, roughness: 0.78 });
  const woodMat = new THREE.MeshStandardMaterial({ map: textures.woodGrain, roughness: 0.8 });
  const ironMat = new THREE.MeshStandardMaterial({ color: '#2b352f', roughness: 0.48, metalness: 0.52 });
  const glassMat = new THREE.MeshStandardMaterial({
    color: '#dff4f0',
    roughness: 0.14,
    metalness: 0.18,
    transparent: true,
    opacity: 0.32,
    depthWrite: false,
  });

  // 1. Continuous Ground Plane (vast hillside meadow — no harsh edges)
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(240, 220), grassMat);
  ground.rotation.x = -Math.PI / 2;
  ground.position.set(0, -0.04, 2);
  ground.receiveShadow = true;
  ground.name = 'manor_ground';
  parent.add(ground);

  // 2. Distant rolling hills & mountain ring for scenic skyline in Far & Close views
  const hillColors = ['#3c5a46', '#46664e', '#2f4944', '#557359'];
  for (let i = 0; i < 18; i++) {
    const angle = (i / 18) * Math.PI * 2;
    const dist = 68 + (i % 3) * 14;
    const hill = new THREE.Mesh(
      new THREE.ConeGeometry(22 + (i % 4) * 7, 13 + (i % 5) * 4.5, 7),
      new THREE.MeshStandardMaterial({ color: hillColors[i % hillColors.length], roughness: 0.95 })
    );
    hill.position.set(Math.cos(angle) * dist, 5.5, Math.sin(angle) * dist - 12);
    hill.scale.set(1.6, 1, 1.15);
    parent.add(hill);
  }

  // 3. Elevated North Terrace behind Zone A (for Cottage & Greenhouses)
  const terrace = new THREE.Mesh(new THREE.BoxGeometry(58, 1.1, 16), grassMat);
  terrace.position.set(-4, 0.2, -16.0);
  terrace.receiveShadow = true;
  parent.add(terrace);

  const retainingWall = new THREE.Mesh(new THREE.BoxGeometry(58.4, 1.05, 0.85), stoneMat);
  retainingWall.position.set(-4, 0.22, -8.3);
  retainingWall.castShadow = true;
  retainingWall.receiveShadow = true;
  parent.add(retainingWall);

  // Cobblestone pathways connecting all zones continuously
  const addPath = (x: number, y: number, z: number, w: number, d: number, rotY = 0) => {
    const p = new THREE.Mesh(new THREE.BoxGeometry(w, 0.08, d), cobbleMat);
    p.position.set(x, y, z);
    p.rotation.y = rotY;
    p.receiveShadow = true;
    parent.add(p);
  };
  addPath(-1.8, 0.01, -6.8, 24, 2.8); // Main promenade north of Zone A
  addPath(-13.8, 0.02, 4.5, 3.4, 21.5); // Path between Zone A and Zone B
  addPath(10.0, 0.02, 2.5, 3.2, 20.0); // East path beside Zone A toward greenhouse & pond
  addPath(-1.8, 0.01, 16.0, 24, 2.6); // Southern viewing path

  // Stone steps up from promenade to Cottage
  for (let s = 0; s < 4; s++) {
    const step = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.2, 0.65), stoneMat);
    step.position.set(-3.8, 0.08 + s * 0.18, -7.8 - s * 0.58);
    step.receiveShadow = true;
    step.castShadow = true;
    parent.add(step);
  }

  // 4. European Stone Cottage (Hero landmark north of Zone A)
  const cottage = new THREE.Group();
  cottage.position.set(-3.8, 0.72, -12.6);
  const body = new THREE.Mesh(new THREE.BoxGeometry(9.6, 4.6, 6.2), stoneMat);
  body.position.y = 2.3;
  body.castShadow = true;
  body.receiveShadow = true;
  cottage.add(body);

  // Pitched Slate Roof
  const roofLeft = new THREE.Mesh(new THREE.BoxGeometry(10.6, 0.35, 4.4), slateMat);
  roofLeft.position.set(0, 5.55, -1.65);
  roofLeft.rotation.x = -0.62;
  roofLeft.castShadow = true;
  cottage.add(roofLeft);

  const roofRight = new THREE.Mesh(new THREE.BoxGeometry(10.6, 0.35, 4.4), slateMat);
  roofRight.position.set(0, 5.55, 1.65);
  roofRight.rotation.x = 0.62;
  roofRight.castShadow = true;
  cottage.add(roofRight);

  // Clean flush triangular gables on left & right walls
  const gableShape = new THREE.Shape();
  gableShape.moveTo(-3.1, 0);
  gableShape.lineTo(3.1, 0);
  gableShape.lineTo(0, 2.2);
  gableShape.closePath();
  const gableGeo = new THREE.ExtrudeGeometry(gableShape, { depth: 0.32, bevelEnabled: false });
  const gableL = new THREE.Mesh(gableGeo, stoneMat);
  gableL.rotation.y = Math.PI / 2;
  gableL.position.set(-4.8, 4.55, 0);
  cottage.add(gableL);
  const gableR = gableL.clone();
  gableR.position.x = 4.48;
  cottage.add(gableR);

  // Stone Chimney
  const chimney = new THREE.Mesh(new THREE.BoxGeometry(1.15, 2.8, 1.15), stoneMat);
  chimney.position.set(3.2, 6.6, -1.1);
  chimney.castShadow = true;
  cottage.add(chimney);

  // Warm Glowing Windows & Arched Door
  const windowGlow = new THREE.MeshStandardMaterial({
    color: '#ffe5a8',
    emissive: '#ffba52',
    emissiveIntensity: 0.95,
    roughness: 0.2,
  });
  lanternEmissives.push(windowGlow);

  const door = new THREE.Mesh(new THREE.BoxGeometry(1.5, 2.55, 0.2), woodMat);
  door.position.set(-0.2, 1.28, 3.12);
  cottage.add(door);

  for (const wx of [-2.9, 2.45]) {
    const win = new THREE.Mesh(new THREE.BoxGeometry(1.8, 1.45, 0.18), windowGlow);
    win.position.set(wx, 2.25, 3.12);
    cottage.add(win);
    const sill = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.16, 0.32), woodMat);
    sill.position.set(wx, 1.48, 3.2);
    cottage.add(sill);
  }
  const atticWin = new THREE.Mesh(new THREE.BoxGeometry(1.1, 1.1, 0.18), windowGlow);
  atticWin.position.set(-0.2, 4.35, 3.12);
  cottage.add(atticWin);

  // Climbing roses along cottage facade
  const vineBushMat = new THREE.MeshStandardMaterial({ color: '#396840', roughness: 0.85 });
  const rosePinkMat = new THREE.MeshStandardMaterial({ color: '#f28ca8', roughness: 0.6 });
  for (let i = 0; i < 14; i++) {
    const vx = -4.2 + (i % 7) * 1.4;
    const vy = 0.6 + Math.floor(i / 7) * 2.9 + (i % 2) * 0.4;
    const bush = new THREE.Mesh(new THREE.DodecahedronGeometry(0.55, 0), vineBushMat);
    bush.position.set(vx, vy, 3.22);
    cottage.add(bush);
    const fl = new THREE.Mesh(new THREE.SphereGeometry(0.22, 6, 5), rosePinkMat);
    fl.position.set(vx + 0.18, vy + 0.16, 3.55);
    cottage.add(fl);
  }
  parent.add(cottage);

  // 5. Victorian Glass Greenhouse framing Zone Greenhouse (non-blocking translucent roof!)
  const ghZone = ESTATE_ZONES.find((z) => z.id === 'zone_greenhouse')!;
  const ghWidth = ghZone.cols * ghZone.tileSize + 2.2;
  const ghDepth = ghZone.rows * ghZone.tileSize + 2.2;
  const ghGroup = new THREE.Group();
  ghGroup.position.set(ghZone.cameraCenter.x, ghZone.elevationY, ghZone.cameraCenter.z);

  // Base stone plinth walls around perimeter
  const plinthH = 0.55;
  const plinthNorth = new THREE.Mesh(new THREE.BoxGeometry(ghWidth, plinthH, 0.45), stoneMat);
  plinthNorth.position.set(0, plinthH * 0.5, -ghDepth * 0.5);
  ghGroup.add(plinthNorth);
  const plinthSouthL = new THREE.Mesh(new THREE.BoxGeometry(ghWidth * 0.34, plinthH, 0.45), stoneMat);
  plinthSouthL.position.set(-ghWidth * 0.33, plinthH * 0.5, ghDepth * 0.5);
  ghGroup.add(plinthSouthL);
  const plinthSouthR = plinthSouthL.clone();
  plinthSouthR.position.x = ghWidth * 0.33;
  ghGroup.add(plinthSouthR);
  const plinthWest = new THREE.Mesh(new THREE.BoxGeometry(0.45, plinthH, ghDepth), stoneMat);
  plinthWest.position.set(-ghWidth * 0.5, plinthH * 0.5, 0);
  ghGroup.add(plinthWest);
  const plinthEast = plinthWest.clone();
  plinthEast.position.x = ghWidth * 0.5;
  ghGroup.add(plinthEast);

  // Iron pillars & roof rafters (delicate Victorian conservatory frame)
  for (let i = 0; i <= 4; i++) {
    const px = -ghWidth * 0.5 + (i / 4) * ghWidth;
    for (const pz of [-ghDepth * 0.5, ghDepth * 0.5]) {
      if (pz > 0 && i === 2) continue; // front entrance gap
      const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.14, 3.6, 0.14), ironMat);
      pillar.position.set(px, 2.0, pz);
      ghGroup.add(pillar);
    }
    const rafterL = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.12, ghDepth * 0.56), ironMat);
    rafterL.position.set(px, 4.45, -ghDepth * 0.25);
    rafterL.rotation.x = -0.34;
    ghGroup.add(rafterL);
    const rafterR = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.12, ghDepth * 0.56), ironMat);
    rafterR.position.set(px, 4.45, ghDepth * 0.25);
    rafterR.rotation.x = 0.34;
    ghGroup.add(rafterR);
  }
  const ridgeBeam = new THREE.Mesh(new THREE.BoxGeometry(ghWidth + 0.2, 0.16, 0.16), ironMat);
  ridgeBeam.position.set(0, 5.2, 0);
  ghGroup.add(ridgeBeam);

  // Soft translucent glass panels (skip raycast via userData.ignoreRaycast)
  const backGlass = new THREE.Mesh(new THREE.PlaneGeometry(ghWidth, 3.4), glassMat);
  backGlass.position.set(0, 2.2, -ghDepth * 0.5);
  backGlass.userData.ignoreRaycast = true;
  ghGroup.add(backGlass);

  const sideGlassW = new THREE.Mesh(new THREE.PlaneGeometry(ghDepth, 3.4), glassMat);
  sideGlassW.rotation.y = Math.PI / 2;
  sideGlassW.position.set(-ghWidth * 0.5, 2.2, 0);
  sideGlassW.userData.ignoreRaycast = true;
  ghGroup.add(sideGlassW);
  const sideGlassE = sideGlassW.clone();
  sideGlassE.position.x = ghWidth * 0.5;
  sideGlassE.userData.ignoreRaycast = true;
  ghGroup.add(sideGlassE);

  // Interior warm conservatory lamps
  for (const lx of [-2.8, 2.8]) {
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.24, 8, 6), windowGlow);
    bulb.position.set(lx, 4.1, 0);
    ghGroup.add(bulb);
  }
  parent.add(ghGroup);

  // 6. Rose Pergola & Tea Corner west of Cottage
  const pergola = new THREE.Group();
  pergola.position.set(-16.2, 0.05, -8.5);
  const pergFloor = new THREE.Mesh(new THREE.BoxGeometry(5.6, 0.18, 5.2), cobbleMat);
  pergFloor.position.y = 0.09;
  pergFloor.receiveShadow = true;
  pergola.add(pergFloor);
  for (const sx of [-2.3, 2.3]) {
    for (const sz of [-2.1, 2.1]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.24, 3.2, 0.24), woodMat);
      post.position.set(sx, 1.7, sz);
      post.castShadow = true;
      pergola.add(post);
    }
  }
  for (let i = -2; i <= 2; i++) {
    const beam = new THREE.Mesh(new THREE.BoxGeometry(5.2, 0.18, 0.2), woodMat);
    beam.position.set(0, 3.3, i * 0.95);
    pergola.add(beam);
  }
  for (let i = 0; i < 8; i++) {
    const topFlower = new THREE.Mesh(
      new THREE.DodecahedronGeometry(0.65, 0),
      i % 2 === 0 ? rosePinkMat : vineBushMat
    );
    topFlower.position.set(-1.9 + i * 0.55, 3.55, ((i % 3) - 1) * 1.1);
    pergola.add(topFlower);
  }
  const teaTable = new THREE.Mesh(new THREE.CylinderGeometry(0.78, 0.78, 0.1, 14), woodMat);
  teaTable.position.set(0, 0.92, 0);
  pergola.add(teaTable);
  const teaLeg = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.2, 0.85, 8), ironMat);
  teaLeg.position.set(0, 0.48, 0);
  pergola.add(teaLeg);
  parent.add(pergola);

  // 7. Scenic Stream, Waterfall, Stone Arch Bridge, Koi Pond & Wooden Dock (matching image_2.png!)
  const waterMat = new THREE.MeshStandardMaterial({
    map: textures.waterSurface,
    color: '#4ea0a4',
    roughness: 0.16,
    metalness: 0.18,
    transparent: true,
    opacity: 0.9,
  });

  // Main winding stream + pond basin between Zone A and Zone C
  const pond = new THREE.Mesh(new THREE.CylinderGeometry(7.6, 7.2, 0.14, 24), waterMat);
  pond.scale.set(1.1, 1, 1.45);
  pond.position.set(14.6, -0.05, 13.8);
  pond.receiveShadow = true;
  parent.add(pond);

  const stream = new THREE.Mesh(new THREE.BoxGeometry(5.2, 0.14, 14), waterMat);
  stream.position.set(14.8, -0.04, 2.2);
  stream.receiveShadow = true;
  parent.add(stream);

  // Waterfall cliff rocks + animated foam sheets at north end of stream
  const rockMat = new THREE.MeshStandardMaterial({ color: '#787b72', roughness: 0.92 });
  const rockCoords = [
    [13.2, 0.7, -3.5, 1.5],
    [16.5, 0.85, -3.4, 1.7],
    [14.8, 1.1, -4.3, 2.1],
    [11.8, 0.35, 9.2, 1.0],
    [19.6, 0.4, 14.5, 1.2],
    [9.4, 0.32, 17.5, 0.95],
  ];
  for (const [rx, ry, rz, rs] of rockCoords) {
    const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(rs, 0), rockMat);
    rock.scale.set(1.2, 0.72, 1.0);
    rock.position.set(rx, ry, rz);
    rock.castShadow = true;
    parent.add(rock);
  }
  const wfMat = new THREE.MeshStandardMaterial({
    color: '#d8f6f7',
    emissive: '#89c7cc',
    emissiveIntensity: 0.25,
    transparent: true,
    opacity: 0.78,
    roughness: 0.25,
  });
  for (let i = 0; i < 3; i++) {
    const wf = new THREE.Mesh(new THREE.BoxGeometry(0.62, 1.55, 0.18), wfMat);
    wf.position.set(14.2 + i * 0.62, 0.68, -3.6);
    wf.rotation.x = 0.28;
    waterfallMeshes.push(wf);
    parent.add(wf);
  }

  // Stone Arch Bridge spanning stream from Zone A to Zone C
  const bridge = new THREE.Group();
  bridge.position.set(14.8, 0.2, 6.2);
  for (let i = -3; i <= 3; i++) {
    const archY = Math.cos((i / 3.5) * (Math.PI * 0.45)) * 0.65;
    const plank = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.24, 3.2), stoneMat);
    plank.position.set(i * 1.05, archY, 0);
    plank.rotation.z = -i * 0.08;
    plank.castShadow = true;
    plank.receiveShadow = true;
    bridge.add(plank);
    for (const sz of [-1.45, 1.45]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(1.12, 0.62, 0.24), stoneMat);
      rail.position.set(i * 1.05, archY + 0.42, sz);
      bridge.add(rail);
    }
  }
  parent.add(bridge);

  // Wooden lakeside viewing dock
  const dock = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.22, 2.6), woodMat);
  dock.position.set(8.8, 0.14, 15.2);
  dock.castShadow = true;
  dock.receiveShadow = true;
  parent.add(dock);

  // Water lilies & lotus blossoms on Koi pond
  const padMat = new THREE.MeshStandardMaterial({ color: '#3b7d48', roughness: 0.65 });
  const lotusMat = new THREE.MeshStandardMaterial({ color: '#f7a0bd', roughness: 0.45 });
  const lilySpots = [
    [13.4, 14.4, true],
    [14.9, 15.6, true],
    [16.2, 13.8, false],
    [12.3, 12.1, false],
    [15.8, 17.2, true],
    [17.1, 15.5, false],
  ] as const;
  for (const [lx, lz, hasLotus] of lilySpots) {
    const pad = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.62, 0.04, 12), padMat);
    pad.position.set(lx, 0.05, lz);
    parent.add(pad);
    if (hasLotus) {
      const lotus = new THREE.Mesh(new THREE.DodecahedronGeometry(0.24, 0), lotusMat);
      lotus.scale.set(1.1, 0.72, 1.1);
      lotus.position.set(lx, 0.16, lz);
      parent.add(lotus);
    }
  }

  // Animated swimming Koi fish
  const koiColors = ['#f06838', '#f5f2eb', '#f4a83b'];
  koiColors.forEach((col, idx) => {
    const koi = new THREE.Group();
    const kBody = new THREE.Mesh(
      new THREE.SphereGeometry(0.22, 8, 6),
      new THREE.MeshStandardMaterial({ color: col, roughness: 0.3 })
    );
    kBody.scale.set(0.75, 0.5, 2.2);
    koi.add(kBody);
    const tail = new THREE.Mesh(
      new THREE.ConeGeometry(0.14, 0.35, 5),
      new THREE.MeshStandardMaterial({ color: '#fff3e0', roughness: 0.4 })
    );
    tail.rotation.x = Math.PI / 2;
    tail.position.z = -0.52;
    koi.add(tail);
    koi.position.set(14.5, 0.01, 13.8);
    parent.add(koi);
    koiList.push({
      mesh: koi,
      centerX: 14.4 + (idx - 1) * 1.1,
      centerZ: 13.8 + idx * 0.7,
      radiusX: 2.3 + idx * 0.5,
      radiusZ: 3.1 - idx * 0.35,
      speed: 0.45 + idx * 0.12,
      phase: idx * 2.1,
    });
  });

  // 8. Scenic Cherry Blossom & Cypress Trees around the estate perimeter
  const addScenicTree = (x: number, z: number, kind: 'cherry' | 'cypress' | 'oak', scale = 1) => {
    const t = new THREE.Group();
    t.position.set(x, 0, z);
    t.scale.setScalar(scale);

    const trunk = new THREE.Mesh(
      new THREE.CylinderGeometry(0.24, 0.34, 2.8, 7),
      new THREE.MeshStandardMaterial({ color: '#5c4030', roughness: 0.9 })
    );
    trunk.position.y = 1.4;
    trunk.castShadow = true;
    t.add(trunk);

    if (kind === 'cherry') {
      const c1 = new THREE.MeshStandardMaterial({ color: '#f5b7cc', roughness: 0.74 });
      const c2 = new THREE.MeshStandardMaterial({ color: '#fce0ea', roughness: 0.72 });
      [
        [0, 3.6, 0, 1.9],
        [-1.3, 3.0, 0.6, 1.4],
        [1.35, 3.1, -0.5, 1.45],
        [0.3, 2.9, 1.2, 1.3],
      ].forEach(([cx, cy, cz, cr], idx) => {
        const crown = new THREE.Mesh(new THREE.DodecahedronGeometry(cr, 1), idx % 2 === 0 ? c1 : c2);
        crown.scale.set(1.15, 0.76, 1.15);
        crown.position.set(cx, cy, cz);
        crown.castShadow = true;
        t.add(crown);
      });
    } else if (kind === 'cypress') {
      const foliage = new THREE.Mesh(
        new THREE.ConeGeometry(1.15, 5.8, 8),
        new THREE.MeshStandardMaterial({ color: '#33593a', roughness: 0.85 })
      );
      foliage.position.y = 3.6;
      foliage.castShadow = true;
      t.add(foliage);
    } else {
      const leafM = new THREE.MeshStandardMaterial({ color: '#457242', roughness: 0.84 });
      [
        [0, 3.6, 0, 1.75],
        [-1.1, 3.1, 0.5, 1.3],
        [1.1, 3.0, -0.4, 1.35],
      ].forEach(([cx, cy, cz, cr]) => {
        const crown = new THREE.Mesh(new THREE.DodecahedronGeometry(cr, 1), leafM);
        crown.position.set(cx, cy, cz);
        crown.castShadow = true;
        t.add(crown);
      });
    }

    windTrees.push(t);
    parent.add(t);
  };

  addScenicTree(-12.5, -14.2, 'cherry', 1.3);
  addScenicTree(3.2, -16.8, 'cherry', 1.2);
  addScenicTree(24.5, -12.5, 'cherry', 1.15);
  addScenicTree(-22.5, -13.5, 'oak', 1.25);
  addScenicTree(-38.0, -10.0, 'cypress', 1.2);
  addScenicTree(-39.0, 12.0, 'cherry', 1.15);
  addScenicTree(-15.5, 17.8, 'cherry', 1.05);
  addScenicTree(22.0, 18.8, 'oak', 1.1);
  addScenicTree(38.5, -5.0, 'cypress', 1.25);
  addScenicTree(40.5, 14.5, 'cherry', 1.2);
  addScenicTree(-9.0, -20.5, 'cypress', 1.35);
  addScenicTree(6.8, -19.5, 'oak', 1.3);

  // 9. Warm Estate Garden Lanterns (automatically intensify at Golden Hour & Evening!)
  const lanternCoords = [
    [-12.2, -6.5],
    [8.8, -6.5],
    [9.4, 6.2],
    [11.4, 13.5],
    [-12.6, 15.2],
    [20.2, 6.2],
  ];
  for (const [lx, lz] of lanternCoords) {
    const lan = new THREE.Group();
    lan.position.set(lx, 0, lz);
    const ped = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.85, 0.42), stoneMat);
    ped.position.y = 0.42;
    ped.castShadow = true;
    lan.add(ped);
    const bulbMat = new THREE.MeshStandardMaterial({
      color: '#ffebb8',
      emissive: '#ffbc52',
      emissiveIntensity: 0.8,
      roughness: 0.25,
    });
    lanternEmissives.push(bulbMat);
    const bulb = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.36, 0.3), bulbMat);
    bulb.position.y = 1.04;
    lan.add(bulb);
    const roof = new THREE.Mesh(new THREE.ConeGeometry(0.36, 0.24, 4), ironMat);
    roof.rotation.y = Math.PI / 4;
    roof.position.y = 1.34;
    lan.add(roof);
    parent.add(lan);

    const pt = new THREE.PointLight('#ffbe66', 0.5, 9.5, 1.7);
    pt.position.set(lx, 1.35, lz);
    lanternLights.push(pt);
    parent.add(pt);
  }

  // 10. Zone Borders + Locked Zone Misty Fence Overlays
  const fenceMat = new THREE.MeshStandardMaterial({ color: '#7a593d', roughness: 0.88 });
  for (const zone of ESTATE_ZONES) {
    const w = zone.cols * zone.tileSize;
    const d = zone.rows * zone.tileSize;
    const cx = zone.cameraCenter.x;
    const cz = zone.cameraCenter.z;

    // Subtle timber perimeter curb around every zone so plots feel neatly framed
    const borderMat = new THREE.MeshStandardMaterial({ color: '#876342', roughness: 0.85 });
    const curbN = new THREE.Mesh(new THREE.BoxGeometry(w + 0.4, 0.14, 0.2), borderMat);
    curbN.position.set(cx, zone.elevationY + 0.05, zone.originZ - 0.12);
    parent.add(curbN);
    const curbS = curbN.clone();
    curbS.position.z = zone.originZ + d + 0.12;
    parent.add(curbS);
    const curbW = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.14, d + 0.4), borderMat);
    curbW.position.set(zone.originX - 0.12, zone.elevationY + 0.05, cz);
    parent.add(curbW);
    const curbE = curbW.clone();
    curbE.position.x = zone.originX + w + 0.12;
    parent.add(curbE);

    if (zone.id !== 'zone_a') {
      // Soft misty lock overlay — players can see the unexpanded land underneath!
      const lockGroup = new THREE.Group();
      const mistPlane = new THREE.Mesh(
        new THREE.PlaneGeometry(w + 0.6, d + 0.6),
        new THREE.MeshStandardMaterial({
          color: '#dce8dc',
          transparent: true,
          opacity: 0.32,
          roughness: 1,
          depthWrite: false,
        })
      );
      mistPlane.rotation.x = -Math.PI / 2;
      mistPlane.position.set(cx, zone.elevationY + 0.28, cz);
      mistPlane.userData.ignoreRaycast = true;
      lockGroup.add(mistPlane);

      // Rustic corner posts
      for (const sx of [-0.5, 0.5]) {
        for (const sz of [-0.5, 0.5]) {
          const post = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 1.2, 6), fenceMat);
          post.position.set(cx + sx * w, zone.elevationY + 0.6, cz + sz * d);
          lockGroup.add(post);
        }
      }
      zoneLocks.set(zone.id, lockGroup);
      parent.add(lockGroup);
    }
  }

  return {
    koiList,
    waterfallMeshes,
    waterSurfaceMesh: pond,
    lanternEmissives,
    lanternLights,
    zoneLocks,
    windTrees,
  };
}
