import * as THREE from 'three';

function createCanvas(size = 256): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  return [canvas, ctx];
}

function finalizeTexture(canvas: HTMLCanvasElement, repeatX = 1, repeatY = 1): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.needsUpdate = true;
  return tex;
}

export interface ProceduralTextures {
  meadowGrass: THREE.CanvasTexture;
  untilledMeadowTile: THREE.CanvasTexture;
  tilledSoilDry: THREE.CanvasTexture;
  tilledSoilWet: THREE.CanvasTexture;
  cobblestone: THREE.CanvasTexture;
  cottageStone: THREE.CanvasTexture;
  slateRoof: THREE.CanvasTexture;
  woodGrain: THREE.CanvasTexture;
  waterSurface: THREE.CanvasTexture;
  petalSprite: THREE.CanvasTexture;
}

export function createProceduralTextures(): ProceduralTextures {
  // 1. Lush sunlit meadow grass
  const [gCanvas, gCtx] = createCanvas(256);
  gCtx.fillStyle = '#4e7540';
  gCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 900; i++) {
    const x = (i * 73) % 256;
    const y = (i * 137) % 256;
    const r = 4 + (i % 10);
    gCtx.fillStyle = i % 3 === 0 ? 'rgba(112, 148, 74, 0.28)' : i % 3 === 1 ? 'rgba(62, 98, 50, 0.3)' : 'rgba(140, 168, 88, 0.18)';
    gCtx.beginPath();
    gCtx.arc(x, y, r, 0, Math.PI * 2);
    gCtx.fill();
  }
  for (let i = 0; i < 320; i++) {
    const x = (i * 97 + 19) % 256;
    const y = (i * 53 + 11) % 256;
    gCtx.strokeStyle = i % 2 === 0 ? 'rgba(145, 178, 92, 0.45)' : 'rgba(52, 84, 42, 0.4)';
    gCtx.lineWidth = 1.4;
    gCtx.beginPath();
    gCtx.moveTo(x, y);
    gCtx.lineTo(x + ((i % 5) - 2), y - 6 - (i % 5));
    gCtx.stroke();
  }
  const meadowGrass = finalizeTexture(gCanvas, 18, 18);

  // 2. Furrowed tilled soil (dry & wet variants)
  const makeSoil = (base: string, ridgeLight: string, furrowDark: string) => {
    const [c, ctx] = createCanvas(256);
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, 256, 256);
    for (let row = 0; row < 6; row++) {
      const y = row * (256 / 6);
      const grad = ctx.createLinearGradient(0, y, 0, y + 42);
      grad.addColorStop(0, furrowDark);
      grad.addColorStop(0.45, ridgeLight);
      grad.addColorStop(0.75, base);
      grad.addColorStop(1, furrowDark);
      ctx.fillStyle = grad;
      ctx.fillRect(0, y, 256, 43);
    }
    for (let i = 0; i < 550; i++) {
      const x = (i * 61) % 256;
      const y = (i * 109) % 256;
      ctx.fillStyle = i % 2 === 0 ? 'rgba(255,235,205,0.08)' : 'rgba(20,10,5,0.16)';
      ctx.fillRect(x, y, 3 + (i % 3), 2 + (i % 3));
    }
    return finalizeTexture(c, 1, 1);
  };
  const tilledSoilDry = makeSoil('#6d4b31', '#845d3d', '#49301e');
  const tilledSoilWet = makeSoil('#3f2919', '#523622', '#26170d');

  // 3. Cobblestone garden path
  const [cCanvas, cCtx] = createCanvas(256);
  cCtx.fillStyle = '#5c6b4d'; // mossy joints
  cCtx.fillRect(0, 0, 256, 256);
  const stoneColors = ['#b4ab98', '#a39b8b', '#c2b9a7', '#958e80'];
  for (let row = 0; row < 6; row++) {
    const offset = (row % 2) * 22;
    for (let col = -1; col < 6; col++) {
      const x = col * 48 + offset + 3;
      const y = row * 42 + 3;
      cCtx.fillStyle = stoneColors[(row * 7 + col * 3 + 12) % stoneColors.length];
      cCtx.beginPath();
      cCtx.roundRect(x, y, 42, 36, 8);
      cCtx.fill();
      cCtx.strokeStyle = 'rgba(255,250,235,0.22)';
      cCtx.lineWidth = 1.5;
      cCtx.stroke();
    }
  }
  const cobblestone = finalizeTexture(cCanvas, 4, 4);

  // 4. Cottage limestone masonry
  const [sCanvas, sCtx] = createCanvas(256);
  sCtx.fillStyle = '#8d8373';
  sCtx.fillRect(0, 0, 256, 256);
  for (let row = 0; row < 8; row++) {
    const off = (row % 2) * 24;
    for (let col = -1; col < 6; col++) {
      const shade = 165 + ((row * 13 + col * 19 + 40) % 36);
      sCtx.fillStyle = `rgb(${shade}, ${shade - 10}, ${shade - 24})`;
      sCtx.beginPath();
      sCtx.roundRect(col * 50 + off + 2, row * 32 + 2, 46, 28, 4);
      sCtx.fill();
    }
  }
  const cottageStone = finalizeTexture(sCanvas, 2, 2);

  // 5. Slate roof tiles
  const [rCanvas, rCtx] = createCanvas(256);
  rCtx.fillStyle = '#3b4249';
  rCtx.fillRect(0, 0, 256, 256);
  for (let row = 0; row < 10; row++) {
    const off = (row % 2) * 16;
    for (let col = -1; col < 9; col++) {
      const v = 56 + ((row * 11 + col * 7 + 30) % 24);
      rCtx.fillStyle = `rgb(${v}, ${v + 5}, ${v + 12})`;
      rCtx.fillRect(col * 32 + off + 1, row * 26 + 1, 30, 24);
    }
  }
  const slateRoof = finalizeTexture(rCanvas, 3, 2);

  // 6. Warm cedar wood grain
  const [wCanvas, wCtx] = createCanvas(256);
  wCtx.fillStyle = '#7e5435';
  wCtx.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y += 6) {
    wCtx.fillStyle = y % 12 === 0 ? 'rgba(54, 32, 16, 0.25)' : 'rgba(176, 128, 86, 0.16)';
    wCtx.fillRect(0, y, 256, 3);
  }
  const woodGrain = finalizeTexture(wCanvas, 1, 1);

  // 7. Pond water surface
  const [waCanvas, waCtx] = createCanvas(256);
  const wg = waCtx.createLinearGradient(0, 0, 256, 256);
  wg.addColorStop(0, '#2a6b70');
  wg.addColorStop(0.5, '#3b8686');
  wg.addColorStop(1, '#265d64');
  waCtx.fillStyle = wg;
  waCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 60; i++) {
    const x = (i * 47) % 256;
    const y = (i * 83) % 256;
    waCtx.strokeStyle = 'rgba(210, 244, 240, 0.16)';
    waCtx.lineWidth = 1.5;
    waCtx.beginPath();
    waCtx.ellipse(x, y, 26, 6, 0, 0, Math.PI * 2);
    waCtx.stroke();
  }
  const waterSurface = finalizeTexture(waCanvas, 3, 3);

  // 8. Soft radial sprite for cherry petals / glow
  const [pCanvas, pCtx] = createCanvas(64);
  const pg = pCtx.createRadialGradient(32, 32, 4, 32, 32, 28);
  pg.addColorStop(0, 'rgba(255, 242, 248, 1)');
  pg.addColorStop(0.55, 'rgba(248, 192, 214, 0.85)');
  pg.addColorStop(1, 'rgba(248, 192, 214, 0)');
  pCtx.fillStyle = pg;
  pCtx.fillRect(0, 0, 64, 64);
  const petalSprite = finalizeTexture(pCanvas, 1, 1);

  // 1b. Untilled garden plot tile (organic wildflower grass + subtle soil rim + tiny daisies)
  const [uCanvas, uCtx] = createCanvas(128);
  uCtx.fillStyle = '#587e42';
  uCtx.fillRect(0, 0, 128, 128);
  uCtx.strokeStyle = 'rgba(72, 54, 34, 0.32)';
  uCtx.lineWidth = 6;
  uCtx.strokeRect(3, 3, 122, 122);
  for (let i = 0; i < 160; i++) {
    const x = (i * 43 + 7) % 120 + 4;
    const y = (i * 71 + 13) % 120 + 4;
    uCtx.fillStyle = i % 3 === 0 ? 'rgba(130, 166, 82, 0.35)' : 'rgba(54, 88, 42, 0.32)';
    uCtx.beginPath();
    uCtx.arc(x, y, 2.5 + (i % 4), 0, Math.PI * 2);
    uCtx.fill();
  }
  // Tiny sunlit wildflowers & pebbles
  for (let i = 0; i < 8; i++) {
    const x = (i * 37 + 18) % 104 + 12;
    const y = (i * 59 + 21) % 104 + 12;
    uCtx.fillStyle = i % 3 === 0 ? '#f6ecc4' : i % 3 === 1 ? '#f5bfd2' : '#9c9686';
    uCtx.beginPath();
    uCtx.arc(x, y, i % 3 === 2 ? 3 : 2.1, 0, Math.PI * 2);
    uCtx.fill();
  }
  const untilledMeadowTile = finalizeTexture(uCanvas, 1, 1);

  return {
    meadowGrass,
    untilledMeadowTile,
    tilledSoilDry,
    tilledSoilWet,
    cobblestone,
    cottageStone,
    slateRoof,
    woodGrain,
    waterSurface,
    petalSprite,
  };
}
