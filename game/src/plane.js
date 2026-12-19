// Lantern Route — the aeroplane, drawn with canvas paths.
//
// A cheerful orange high-wing monoplane seen from a rear three-quarter
// chase view: tapered fuselage, cream wings with orange tips, striped
// tail, glass canopy, spinning propeller blur, fixed gear with spats, and
// a soft shadow blob on the ground far below. Banking and pitching the
// sprite sells the flight model without any image assets.

import { PALETTE, clamp } from "./config.js";

function roundedPath(ctx, points) {
  ctx.beginPath();
  ctx.moveTo(points[0][0], points[0][1]);
  for (let i = 1; i < points.length; i += 1) {
    const [x, y] = points[i];
    const [nx, ny] = points[(i + 1) % points.length];
    ctx.quadraticCurveTo(x, y, (x + nx) / 2, (y + ny) / 2);
  }
  ctx.closePath();
}

// Draw the plane centred at (cx, cy). `scale` is roughly pixels per world
// unit at the plane; `roll`/`pitch` tilt the sprite; `propAngle` spins the
// propeller; `time` drives the gentle idle bob and beacon blink.
export function drawPlane(ctx, cx, cy, scale, roll, pitch, propAngle, time, throttle) {
  const s = scale;
  const bob = Math.sin(time * 2.1) * 2.2 * s;
  ctx.save();
  ctx.translate(cx, cy + bob);
  ctx.rotate(clamp(roll, -1.1, 1.1) * 0.92);
  ctx.scale(s, s);
  // Pitch foreshortens the fuselage slightly and lifts/drops the nose.
  const noseLift = clamp(pitch, -0.55, 0.55) * -26;

  // --- main wing (behind fuselage, drawn first) ---
  const wingDroop = Math.abs(roll) * 6;
  ctx.fillStyle = PALETTE.planeWingShade;
  roundedPath(ctx, [
    [-168, 6 + wingDroop], [-158, -12 + wingDroop], [-38, -22],
    [38, -22], [158, -12 + wingDroop], [168, 6 + wingDroop],
    [150, 18 + wingDroop], [-150, 18 + wingDroop],
  ]);
  ctx.fill();
  ctx.fillStyle = PALETTE.planeWing;
  roundedPath(ctx, [
    [-168, 2 + wingDroop], [-156, -14 + wingDroop], [-36, -24],
    [36, -24], [156, -14 + wingDroop], [168, 2 + wingDroop],
    [148, 12 + wingDroop], [-148, 12 + wingDroop],
  ]);
  ctx.fill();
  // Orange wingtips.
  ctx.fillStyle = PALETTE.planeBody;
  roundedPath(ctx, [[-168, 2 + wingDroop], [-156, -14 + wingDroop], [-118, -19], [-116, 10 + wingDroop], [-148, 12 + wingDroop]]);
  ctx.fill();
  roundedPath(ctx, [[168, 2 + wingDroop], [156, -14 + wingDroop], [118, -19], [116, 10 + wingDroop], [148, 12 + wingDroop]]);
  ctx.fill();
  // Wing panel lines and aileron hints.
  ctx.strokeStyle = "rgba(120, 90, 50, 0.35)";
  ctx.lineWidth = 1.6;
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(side * 58, -21);
    ctx.lineTo(side * 60, 10 + wingDroop);
    ctx.moveTo(side * 104, -19);
    ctx.lineTo(side * 104, 10 + wingDroop);
    ctx.stroke();
  }
  // Navigation lights: red left, green right, blinking strobe.
  const strobe = (time % 1.1) < 0.09;
  ctx.fillStyle = "#ff4d4d";
  ctx.beginPath(); ctx.arc(-166, 0 + wingDroop, 4.5, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = "#3ddc74";
  ctx.beginPath(); ctx.arc(166, 0 + wingDroop, 4.5, 0, Math.PI * 2); ctx.fill();
  if (strobe) {
    ctx.fillStyle = "rgba(255,255,255,0.9)";
    ctx.beginPath(); ctx.arc(-166, 0 + wingDroop, 9, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(166, 0 + wingDroop, 9, 0, Math.PI * 2); ctx.fill();
  }

  // --- tailplane ---
  ctx.fillStyle = PALETTE.planeWingShade;
  roundedPath(ctx, [[-62, 58], [-54, 44], [54, 44], [62, 58], [48, 66], [-48, 66]]);
  ctx.fill();
  ctx.fillStyle = PALETTE.planeBody;
  roundedPath(ctx, [[-62, 56], [-54, 44], [-34, 44], [-34, 62], [-48, 65]]);
  ctx.fill();
  roundedPath(ctx, [[62, 56], [54, 44], [34, 44], [34, 62], [48, 65]]);
  ctx.fill();

  // --- fuselage ---
  const bodyGrad = ctx.createLinearGradient(0, -70 + noseLift, 0, 72);
  bodyGrad.addColorStop(0, "#f07a45");
  bodyGrad.addColorStop(0.45, PALETTE.planeBody);
  bodyGrad.addColorStop(1, PALETTE.planeBodyShade);
  ctx.fillStyle = bodyGrad;
  roundedPath(ctx, [
    [0, -78 + noseLift],
    [17, -58 + noseLift * 0.7],
    [21, -18],
    [18, 30],
    [10, 64],
    [0, 72],
    [-10, 64],
    [-18, 30],
    [-21, -18],
    [-17, -58 + noseLift * 0.7],
  ]);
  ctx.fill();
  // Cream cheatline down the spine.
  ctx.fillStyle = PALETTE.planeCream;
  roundedPath(ctx, [[-6, -52 + noseLift * 0.7], [6, -52 + noseLift * 0.7], [7, 34], [3, 62], [-3, 62], [-7, 34]]);
  ctx.fill();

  // --- vertical fin with lantern stripe ---
  ctx.fillStyle = PALETTE.planeBodyShade;
  roundedPath(ctx, [[-3, 30], [3, 30], [5, 70], [-5, 70]]);
  ctx.fill();
  ctx.fillStyle = PALETTE.planeCream;
  ctx.beginPath();
  ctx.moveTo(-4, 44);
  ctx.lineTo(4, 44);
  ctx.lineTo(4.6, 56);
  ctx.lineTo(-4.6, 56);
  ctx.closePath();
  ctx.fill();
  // Anti-collision beacon on the fin.
  if ((time % 1.4) < 0.55) {
    ctx.fillStyle = "rgba(255, 70, 60, 0.95)";
    ctx.beginPath(); ctx.arc(0, 34, 4, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "rgba(255, 70, 60, 0.28)";
    ctx.beginPath(); ctx.arc(0, 34, 10, 0, Math.PI * 2); ctx.fill();
  }

  // --- canopy ---
  const canopyGrad = ctx.createLinearGradient(-14, -46, 14, -6);
  canopyGrad.addColorStop(0, "#d8f3ff");
  canopyGrad.addColorStop(0.5, PALETTE.canopy);
  canopyGrad.addColorStop(1, "#5d9fc4");
  ctx.fillStyle = canopyGrad;
  roundedPath(ctx, [
    [0, -50 + noseLift * 0.6],
    [13, -36 + noseLift * 0.4],
    [14, -12],
    [8, 2],
    [-8, 2],
    [-14, -12],
    [-13, -36 + noseLift * 0.4],
  ]);
  ctx.fill();
  ctx.strokeStyle = "rgba(70, 50, 40, 0.45)";
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.moveTo(-13, -24 + noseLift * 0.4);
  ctx.lineTo(13, -24 + noseLift * 0.4);
  ctx.stroke();
  // Canopy glint.
  ctx.fillStyle = "rgba(255,255,255,0.55)";
  ctx.beginPath();
  ctx.ellipse(-5, -34 + noseLift * 0.45, 3.4, 9, 0.35, 0, Math.PI * 2);
  ctx.fill();

  // --- engine cowling and propeller blur ---
  ctx.fillStyle = "#8c2f16";
  ctx.beginPath();
  ctx.ellipse(0, -72 + noseLift, 13, 9, 0, 0, Math.PI * 2);
  ctx.fill();
  if (throttle > 0.03) {
    // Translucent prop disc, wider than the cowling, seen edge-on-ish.
    ctx.save();
    ctx.translate(0, -80 + noseLift);
    ctx.scale(1, 0.16);
    const disc = ctx.createRadialGradient(0, 0, 4, 0, 0, 52);
    disc.addColorStop(0, "rgba(240,240,240,0.05)");
    disc.addColorStop(0.75, `rgba(230,230,230,${0.10 + throttle * 0.14})`);
    disc.addColorStop(1, "rgba(230,230,230,0)");
    ctx.fillStyle = disc;
    ctx.beginPath(); ctx.arc(0, 0, 52, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
    // Two blade ghosts at the current angle.
    ctx.strokeStyle = `rgba(60, 45, 40, ${0.25 + throttle * 0.3})`;
    ctx.lineWidth = 3.4;
    ctx.lineCap = "round";
    for (const offset of [0, Math.PI]) {
      const a = propAngle + offset;
      ctx.beginPath();
      ctx.moveTo(0, -80 + noseLift);
      ctx.lineTo(Math.cos(a) * 50, -80 + noseLift + Math.sin(a) * 8);
      ctx.stroke();
    }
  }
  ctx.fillStyle = PALETTE.planeCream;
  ctx.beginPath(); ctx.arc(0, -80 + noseLift, 4.6, 0, Math.PI * 2); ctx.fill();

  // --- fixed gear with wheel spats ---
  for (const side of [-1, 1]) {
    ctx.strokeStyle = "#6b4a35";
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(side * 12, 8);
    ctx.lineTo(side * 30, 34);
    ctx.stroke();
    ctx.fillStyle = PALETTE.planeBody;
    ctx.beginPath();
    ctx.ellipse(side * 32, 40, 7, 13, side * 0.12, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#2b2b30";
    ctx.beginPath();
    ctx.ellipse(side * 32, 50, 5.5, 6, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  // Tail wheel.
  ctx.fillStyle = "#2b2b30";
  ctx.beginPath(); ctx.arc(0, 74, 4.5, 0, Math.PI * 2); ctx.fill();

  ctx.restore();
}

// Soft elliptical shadow projected on the ground beneath the plane.
export function drawPlaneShadow(ctx, sx, sy, size, alpha) {
  if (alpha <= 0.01 || size <= 0) return;
  ctx.save();
  ctx.translate(sx, sy);
  ctx.scale(1, 0.32);
  const grad = ctx.createRadialGradient(0, 0, 2, 0, 0, size);
  grad.addColorStop(0, `rgba(20, 30, 20, ${alpha})`);
  grad.addColorStop(1, "rgba(20, 30, 20, 0)");
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(0, 0, size, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}
