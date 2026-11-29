// Colorblind-Safe Geometric Silhouette Dual-Coding Badges (Sakurai #055 & #016)
// Every critical plant status has a distinct, dark-rimmed geometric outline so players can distinguish:
// - 1★ (Circle Dot), 2★ (Twin Lozenges), 3★ (Royal 3-Spire Crown + Polaris Star)
// - Thirsty (Pointed Teardrop + Meniscus Wave + Downward Chevron)
// - Blooming Ready (4-Petal Scalloped Rosette)
// - Seeding Pod (Acorn Capsule) vs Mutant Seeding (Hexagonal Faceted Prism Crystal + 4-Ray Star)
// even in 100% monochrome / deuteranopia / protanopia!

export function drawDualCodedBloomCrest(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  stars: 1 | 2 | 3,
  isMutant: boolean,
  glowColor: string,
  scale: number,
  pulse: number,
): void {
  const s = Math.max(0.75, Math.min(1.3, scale));
  ctx.save();
  ctx.translate(x, y);

  // Soft ambient halo behind crest
  if (stars === 3 || isMutant) {
    const rad = 16 * s;
    const g = ctx.createRadialGradient(0, 0, 1, 0, 0, rad);
    g.addColorStop(0, glowColor);
    g.addColorStop(1, 'rgba(255, 240, 180, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, rad, 0, Math.PI * 2);
    ctx.fill();
  }

  // Distinct Geometric Silhouettes by Star Tier (dark outer stroke + bright inner fill)
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  if (stars === 1 && !isMutant) {
    // 1★ Blooming: 4-Petal Scalloped Blossom Rosette + Single Center Circle
    const rP = 3.2 * s;
    ctx.fillStyle = 'rgba(24, 22, 16, 0.72)';
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2;
      ctx.beginPath();
      ctx.arc(Math.cos(a) * rP * 0.72, Math.sin(a) * rP * 0.72, rP * 0.65, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = `rgba(255, 246, 206, ${(0.72 + 0.25 * pulse).toFixed(2)})`;
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2;
      ctx.beginPath();
      ctx.arc(Math.cos(a) * rP * 0.72, Math.sin(a) * rP * 0.72, rP * 0.44, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = '#fff9e6';
    ctx.beginPath();
    ctx.arc(0, 0, 1.5 * s, 0, Math.PI * 2);
    ctx.fill();
  } else if (stars === 2 && !isMutant) {
    // 2★ Blooming: Twin Faceted Diamond Lozenges (◆◆)
    for (const dx of [-3.8 * s, 3.8 * s]) {
      const rw = 2.8 * s;
      const rh = 4.2 * s;
      ctx.fillStyle = 'rgba(22, 20, 14, 0.78)';
      ctx.beginPath();
      ctx.moveTo(dx, -rh - 0.9);
      ctx.lineTo(dx + rw + 0.9, 0);
      ctx.lineTo(dx, rh + 0.9);
      ctx.lineTo(dx - rw - 0.9, 0);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = '#ffefb0';
      ctx.beginPath();
      ctx.moveTo(dx, -rh);
      ctx.lineTo(dx + rw, 0);
      ctx.lineTo(dx, rh);
      ctx.lineTo(dx - rw, 0);
      ctx.closePath();
      ctx.fill();
    }
  } else {
    // 3★ or Mutant Blooming: Royal 3-Spire Crown Silhouette + Orbiting Polaris Rays
    const cw = 6.6 * s;
    const ch = 4.8 * s;
    ctx.fillStyle = 'rgba(22, 18, 12, 0.82)';
    ctx.strokeStyle = 'rgba(22, 18, 12, 0.86)';
    ctx.lineWidth = 2.0;
    ctx.beginPath();
    ctx.moveTo(-cw, ch * 0.55);
    ctx.lineTo(-cw * 0.88, -ch * 0.45);
    ctx.lineTo(-cw * 0.36, ch * 0.08);
    ctx.lineTo(0, -ch * 0.85);
    ctx.lineTo(cw * 0.36, ch * 0.08);
    ctx.lineTo(cw * 0.88, -ch * 0.45);
    ctx.lineTo(cw, ch * 0.55);
    ctx.closePath();
    ctx.stroke();

    ctx.fillStyle = isMutant ? '#f4deff' : '#ffe88c';
    ctx.fill();

    // Crown jewel dots on the 3 spires
    ctx.fillStyle = '#ffffff';
    for (const [jx, jy] of [
      [-cw * 0.88, -ch * 0.55],
      [0, -ch * 0.98],
      [cw * 0.88, -ch * 0.55],
    ]) {
      ctx.beginPath();
      ctx.arc(jx, jy, 1.2 * s, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  ctx.restore();
}

export function drawDualCodedSeedingBadge(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  isMutant: boolean,
  scale: number,
  pulse: number,
): void {
  const s = Math.max(0.8, Math.min(1.3, scale));
  ctx.save();
  ctx.translate(x, y);

  if (isMutant) {
    // Mutant Seeding: Faceted Hexagonal Prism Crystal (`⬡` + `✦` inner cross)
    const r = (7.4 + pulse * 1.2) * s;
    ctx.fillStyle = 'rgba(26, 16, 38, 0.85)';
    ctx.beginPath();
    for (let i = 0; i < 6; i++) {
      const a = (i * Math.PI) / 3 - Math.PI / 2;
      const px = Math.cos(a) * (r + 1.4);
      const py = Math.sin(a) * (r + 1.4);
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#e5beff';
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    for (let i = 0; i < 6; i++) {
      const a = (i * Math.PI) / 3 - Math.PI / 2;
      const px = Math.cos(a) * r;
      const py = Math.sin(a) * r;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Inner 4-point star facet
    const sr = r * 0.58;
    ctx.fillStyle = '#fff9d6';
    ctx.beginPath();
    ctx.moveTo(0, -sr);
    ctx.quadraticCurveTo(0, 0, sr, 0);
    ctx.quadraticCurveTo(0, 0, 0, sr);
    ctx.quadraticCurveTo(0, 0, -sr, 0);
    ctx.quadraticCurveTo(0, 0, 0, -sr);
    ctx.fill();

    ctx.font = '700 11px -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(20, 14, 28, 0.85)';
    ctx.fillText('⬡变异', 1, -r - 5);
    ctx.fillStyle = '#fff3c4';
    ctx.fillText('⬡变异', 0, -r - 6);
  } else {
    // Normal Seeding: Acorn / Seed Capsule Silhouette (oval body + horizontal cap dome)
    const rw = 4.2 * s;
    const rh = 5.0 * s;
    ctx.fillStyle = 'rgba(28, 22, 12, 0.78)';
    ctx.beginPath();
    ctx.ellipse(0, 1, rw + 1.1, rh + 1.1, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#edd082';
    ctx.beginPath();
    ctx.ellipse(0, 1.2, rw, rh * 0.85, 0, 0, Math.PI * 2);
    ctx.fill();

    // Distinct cap + stem
    ctx.fillStyle = '#7d582e';
    ctx.beginPath();
    ctx.ellipse(0, -rh * 0.42, rw * 1.08, rh * 0.36, 0, Math.PI, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#fff3c4';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.moveTo(0, -rh * 0.78);
    ctx.lineTo(0, -rh * 1.18);
    ctx.stroke();
  }

  ctx.restore();
}

export function drawDualCodedThirstyBadge(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  scale: number,
  pulse: number,
): void {
  const s = Math.max(0.85, Math.min(1.3, scale));
  ctx.save();
  ctx.translate(x, y);
  ctx.globalAlpha = 0.72 + 0.28 * pulse;

  // Pointed Teardrop Silhouette with dark high-contrast outline
  ctx.fillStyle = '#8ad8f8';
  ctx.strokeStyle = 'rgba(16, 36, 52, 0.88)';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(0, -8.2 * s);
  ctx.quadraticCurveTo(6.2 * s, -0.5 * s, 0, 4.4 * s);
  ctx.quadraticCurveTo(-6.2 * s, -0.5 * s, 0, -8.2 * s);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Internal Meniscus Wave Line (shape cue independent of blue hue!)
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(-3.0 * s, 0.4 * s);
  ctx.quadraticCurveTo(0, -1.2 * s, 3.0 * s, 0.6 * s);
  ctx.stroke();

  // Small downward chevron below droplet
  ctx.strokeStyle = 'rgba(255, 250, 230, 0.92)';
  ctx.lineWidth = 1.3;
  ctx.beginPath();
  ctx.moveTo(-2.6 * s, 6.4 * s);
  ctx.lineTo(0, 8.8 * s);
  ctx.lineTo(2.6 * s, 6.4 * s);
  ctx.stroke();

  ctx.restore();
}
