// Lantern Route — instruments and overlays.
//
// The HUD is drawn like a friendly glass cockpit: a compass tape across the
// top, round airspeed and altimeter gauges, an artificial horizon, a
// throttle bar, a route minimap, and a guidance arrow that always points
// at the next lantern ring. Title, finish and crash panels live here too,
// so main.js only owns state and the flight model.

import { VIEW, PALETTE, clamp, formatTime, headingDegrees, angleDelta } from "./config.js";
import { RINGS, RUNWAY, coastX, riverX, TOWN } from "./world.js";
import { roundRect } from "./render.js";

function panel(ctx, x, y, w, h, radius = 14) {
  ctx.fillStyle = PALETTE.hudPanel;
  roundRect(ctx, x, y, w, h, radius);
  ctx.fill();
  ctx.strokeStyle = PALETTE.hudEdge;
  ctx.lineWidth = 1.2;
  ctx.stroke();
}

function label(ctx, text, x, y, size = 12, colour = PALETTE.hudDim, align = "center", weight = 600) {
  ctx.fillStyle = colour;
  ctx.font = `${weight} ${size}px 'Segoe UI', system-ui, sans-serif`;
  ctx.textAlign = align;
  ctx.textBaseline = "middle";
  ctx.fillText(text, x, y);
}

export function drawCompass(ctx, plane) {
  const w = 460;
  const x = VIEW.width / 2 - w / 2;
  const y = 18;
  panel(ctx, x, y, w, 46, 12);
  const heading = headingDegrees(plane.heading);
  ctx.save();
  roundRect(ctx, x + 4, y + 4, w - 8, 38, 9);
  ctx.clip();
  const pxPerDeg = 3.1;
  const cardinals = { 0: "N", 45: "NE", 90: "E", 135: "SE", 180: "S", 225: "SW", 270: "W", 315: "NW" };
  const firstTick = Math.floor((heading - 82) / 5) * 5;
  for (let tickDeg = firstTick; tickDeg <= heading + 82; tickDeg += 5) {
    const deg = ((tickDeg % 360) + 360) % 360;
    const offset = tickDeg - heading;
    const sx = VIEW.width / 2 + offset * pxPerDeg;
    if (deg % 45 === 0) {
      label(ctx, cardinals[deg], sx, y + 17, 15, deg === 0 ? PALETTE.hudAccent : PALETTE.hudText, "center", 700);
      ctx.fillStyle = PALETTE.hudAccent;
      ctx.fillRect(sx - 1, y + 30, 2, 8);
    } else if (deg % 30 === 0) {
      label(ctx, String(deg / 10).padStart(2, "0"), sx, y + 16, 11, PALETTE.hudDim);
      ctx.fillStyle = PALETTE.hudDim;
      ctx.fillRect(sx - 0.75, y + 30, 1.5, 6);
    } else {
      ctx.fillStyle = "rgba(169, 198, 232, 0.6)";
      ctx.fillRect(sx - 0.5, y + 33, 1, 5);
    }
  }
  ctx.restore();
  // Fixed lubber marker and digital heading.
  ctx.fillStyle = PALETTE.hudAccent;
  ctx.beginPath();
  ctx.moveTo(VIEW.width / 2 - 8, y + 2);
  ctx.lineTo(VIEW.width / 2 + 8, y + 2);
  ctx.lineTo(VIEW.width / 2, y + 13);
  ctx.closePath();
  ctx.fill();
  label(ctx, `${String(heading).padStart(3, "0")}°`, VIEW.width / 2, y + 58, 14, PALETTE.hudText, "center", 700);
}

function gauge(ctx, cx, cy, radius, title, valueText, unit, fraction, ticks, dangerBelow = null) {
  ctx.fillStyle = "rgba(8, 18, 34, 0.78)";
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = PALETTE.hudEdge;
  ctx.lineWidth = 1.6;
  ctx.stroke();
  ctx.strokeStyle = "rgba(160, 205, 255, 0.25)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.arc(cx, cy, radius - 6, 0, Math.PI * 2);
  ctx.stroke();

  const start = Math.PI * 0.75;
  const sweep = Math.PI * 1.5;
  // Danger arc (stall region on the speed gauge).
  if (dangerBelow !== null) {
    ctx.strokeStyle = "rgba(255, 122, 107, 0.85)";
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.arc(cx, cy, radius - 12, start, start + sweep * dangerBelow);
    ctx.stroke();
  }
  ctx.strokeStyle = "rgba(123, 227, 168, 0.55)";
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.arc(cx, cy, radius - 12, start + sweep * (dangerBelow ?? 0), start + sweep);
  ctx.stroke();

  for (const tick of ticks) {
    const a = start + sweep * tick.at;
    const inner = radius - 20;
    const outer = radius - 13;
    ctx.strokeStyle = PALETTE.hudText;
    ctx.lineWidth = tick.major ? 2 : 1;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * inner, cy + Math.sin(a) * inner);
    ctx.lineTo(cx + Math.cos(a) * outer, cy + Math.sin(a) * outer);
    ctx.stroke();
    if (tick.text) {
      label(
        ctx, tick.text,
        cx + Math.cos(a) * (radius - 32),
        cy + Math.sin(a) * (radius - 32),
        11, PALETTE.hudDim,
      );
    }
  }

  // Needle.
  const needleAngle = start + sweep * clamp(fraction, 0, 1);
  ctx.strokeStyle = PALETTE.hudAccent;
  ctx.lineWidth = 3.4;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(cx - Math.cos(needleAngle) * 10, cy - Math.sin(needleAngle) * 10);
  ctx.lineTo(cx + Math.cos(needleAngle) * (radius - 18), cy + Math.sin(needleAngle) * (radius - 18));
  ctx.stroke();
  ctx.fillStyle = PALETTE.hudText;
  ctx.beginPath();
  ctx.arc(cx, cy, 5, 0, Math.PI * 2);
  ctx.fill();

  label(ctx, title, cx, cy + radius * 0.42, 10.5, PALETTE.hudDim, "center", 700);
  label(ctx, valueText, cx, cy + radius * 0.66, 17, PALETTE.hudText, "center", 800);
  label(ctx, unit, cx, cy + radius * 0.66 + 16, 9.5, PALETTE.hudDim);
}

export function drawGauges(ctx, plane) {
  const speedTicks = [];
  for (let v = 0; v <= 200; v += 20) {
    speedTicks.push({ at: v / 220, major: v % 40 === 0, text: v % 40 === 0 ? String(v) : null });
  }
  gauge(
    ctx, 104, VIEW.height - 118, 82,
    "AIRSPEED", String(Math.round(plane.speed)), "knots",
    plane.speed / 220, speedTicks, 52 / 220,
  );

  const altTicks = [];
  for (let v = 0; v <= 1000; v += 100) {
    altTicks.push({ at: v / 1100, major: v % 200 === 0, text: v % 200 === 0 ? String(v / 100) : null });
  }
  gauge(
    ctx, VIEW.width - 104, VIEW.height - 118, 82,
    "ALTITUDE", String(Math.max(0, Math.round(plane.y))), "feet ×1",
    plane.y / 1100, altTicks, null,
  );

  drawArtificialHorizon(ctx, 252, VIEW.height - 118, 62, plane);
  drawThrottle(ctx, 348, VIEW.height - 196, plane);
  drawVerticalSpeed(ctx, VIEW.width - 252, VIEW.height - 118, plane);
}

function drawArtificialHorizon(ctx, cx, cy, radius, plane) {
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.clip();
  ctx.translate(cx, cy);
  ctx.rotate(-plane.roll);
  const pitchOffset = clamp(plane.pitch, -0.55, 0.55) * radius * 1.15;
  ctx.translate(0, pitchOffset);
  const sky = ctx.createLinearGradient(0, -radius * 1.6, 0, 0);
  sky.addColorStop(0, "#3d7ab8");
  sky.addColorStop(1, "#8fc3e8");
  ctx.fillStyle = sky;
  ctx.fillRect(-radius * 1.7, -radius * 1.7, radius * 3.4, radius * 1.7);
  const ground = ctx.createLinearGradient(0, 0, 0, radius * 1.6);
  ground.addColorStop(0, "#8a6a42");
  ground.addColorStop(1, "#5d4526");
  ctx.fillStyle = ground;
  ctx.fillRect(-radius * 1.7, 0, radius * 3.4, radius * 1.7);
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(-radius * 1.7, -1.2, radius * 3.4, 2.4);
  // Pitch ladder.
  ctx.strokeStyle = "rgba(255,255,255,0.75)";
  ctx.lineWidth = 1.4;
  for (const step of [-2, -1, 1, 2]) {
    const y = step * radius * 0.34;
    const half = radius * (Math.abs(step) === 1 ? 0.42 : 0.28);
    ctx.beginPath();
    ctx.moveTo(-half, y);
    ctx.lineTo(half, y);
    ctx.stroke();
  }
  ctx.restore();

  ctx.strokeStyle = PALETTE.hudEdge;
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.stroke();
  // Fixed aircraft symbol.
  ctx.strokeStyle = PALETTE.hudAccent;
  ctx.lineWidth = 3.4;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(cx - radius * 0.62, cy);
  ctx.lineTo(cx - radius * 0.2, cy);
  ctx.lineTo(cx - radius * 0.2, cy + 7);
  ctx.moveTo(cx + radius * 0.62, cy);
  ctx.lineTo(cx + radius * 0.2, cy);
  ctx.lineTo(cx + radius * 0.2, cy + 7);
  ctx.stroke();
  ctx.fillStyle = PALETTE.hudAccent;
  ctx.beginPath();
  ctx.arc(cx, cy, 3.4, 0, Math.PI * 2);
  ctx.fill();
  label(ctx, "ATTITUDE", cx, cy + radius + 14, 10, PALETTE.hudDim, "center", 700);
}

function drawThrottle(ctx, x, y, plane) {
  const w = 30;
  const h = 148;
  panel(ctx, x - 8, y - 26, w + 16, h + 52, 12);
  label(ctx, "THR", x + w / 2, y - 13, 10.5, PALETTE.hudDim, "center", 700);
  ctx.fillStyle = "rgba(255,255,255,0.10)";
  roundRect(ctx, x, y, w, h, 7);
  ctx.fill();
  const filled = h * clamp(plane.throttle, 0, 1);
  const grad = ctx.createLinearGradient(0, y + h, 0, y);
  grad.addColorStop(0, "#3ddc74");
  grad.addColorStop(0.7, PALETTE.hudAccent);
  grad.addColorStop(1, "#ff7a3c");
  ctx.fillStyle = grad;
  if (filled > 4) {
    roundRect(ctx, x + 2, y + h - filled, w - 4, filled - 2, 6);
    ctx.fill();
  }
  ctx.strokeStyle = "rgba(255,255,255,0.35)";
  ctx.lineWidth = 1;
  for (let i = 1; i < 4; i += 1) {
    ctx.beginPath();
    ctx.moveTo(x + 3, y + (h / 4) * i);
    ctx.lineTo(x + w - 3, y + (h / 4) * i);
    ctx.stroke();
  }
  label(ctx, `${Math.round(plane.throttle * 100)}%`, x + w / 2, y + h + 15, 12, PALETTE.hudText, "center", 700);
}

function drawVerticalSpeed(ctx, cx, cy, plane) {
  const w = 86;
  const h = 124;
  panel(ctx, cx - w / 2, cy - h / 2, w, h, 12);
  label(ctx, "VERT SPEED", cx, cy - h / 2 + 16, 9.5, PALETTE.hudDim, "center", 700);
  const vs = clamp(plane.verticalSpeed || 0, -40, 40);
  const midY = cy + 2;
  const scale = (h / 2 - 26) / 40;
  ctx.strokeStyle = "rgba(169, 198, 232, 0.6)";
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(cx - 26, midY);
  ctx.lineTo(cx + 26, midY);
  ctx.stroke();
  ctx.fillStyle = vs >= 0 ? PALETTE.hudGood : PALETTE.hudBad;
  const barH = Math.abs(vs) * scale;
  if (barH > 1) ctx.fillRect(cx - 13, vs >= 0 ? midY - barH : midY, 26, barH);
  label(ctx, `${vs >= 0 ? "+" : ""}${Math.round(vs * 20)}`, cx, cy + h / 2 - 22, 15, PALETTE.hudText, "center", 800);
  label(ctx, "ft/min ×20", cx, cy + h / 2 - 8, 8.5, PALETTE.hudDim);
}

export function drawScorePanel(ctx, state) {
  const x = 18;
  const y = 18;
  panel(ctx, x, y, 252, 96, 14);
  label(ctx, "LANTERN ROUTE", x + 16, y + 20, 12, PALETTE.hudAccent, "left", 800);
  label(ctx, `Score  ${state.score}`, x + 16, y + 46, 21, PALETTE.hudText, "left", 800);
  const ringText = state.nextRing < RINGS.length
    ? `Ring ${state.nextRing + 1} / ${RINGS.length} · ${RINGS[state.nextRing].label}`
    : "All rings lit — land on the strip";
  label(ctx, ringText, x + 16, y + 72, 12.5, PALETTE.hudDim, "left", 600);
  // Ring pips.
  for (let i = 0; i < RINGS.length; i += 1) {
    const px = x + 18 + i * 22;
    ctx.beginPath();
    ctx.arc(px, y + 88, 6, 0, Math.PI * 2);
    if (i < state.nextRing) {
      ctx.fillStyle = PALETTE.hudGood;
      ctx.fill();
    } else if (i === state.nextRing) {
      ctx.strokeStyle = PALETTE.hudAccent;
      ctx.lineWidth = 2.4;
      ctx.stroke();
    } else {
      ctx.strokeStyle = "rgba(169, 198, 232, 0.5)";
      ctx.lineWidth = 1.4;
      ctx.stroke();
    }
  }
  // Clock, top right of the score panel.
  label(ctx, formatTime(state.elapsed), x + 236, y + 20, 16, PALETTE.hudText, "right", 800);
}

export function drawMinimap(ctx, state) {
  const size = 172;
  const x = VIEW.width - size - 18;
  const y = 18;
  panel(ctx, x, y, size, size + 24, 14);
  label(ctx, "ESTUARY CHART", x + size / 2, y + 14, 10, PALETTE.hudDim, "center", 700);
  const mapX = x + 10;
  const mapY = y + 26;
  const mapW = size - 20;
  const mapH = size - 16;
  // World window: x -2600..2600, z -900..6100.
  const toMap = (wx, wz) => ({
    x: mapX + ((wx + 2600) / 5200) * mapW,
    y: mapY + mapH - ((wz + 900) / 7000) * mapH,
  });
  ctx.save();
  roundRect(ctx, mapX, mapY, mapW, mapH, 8);
  ctx.clip();
  ctx.fillStyle = "#7fae4e";
  ctx.fillRect(mapX, mapY, mapW, mapH);
  // Sea.
  ctx.fillStyle = PALETTE.seaLight;
  ctx.beginPath();
  ctx.moveTo(mapX, mapY);
  for (let z = 6100; z >= -900; z -= 350) {
    const p = toMap(coastX(z), z);
    ctx.lineTo(p.x, p.y);
  }
  ctx.lineTo(mapX, mapY + mapH);
  ctx.closePath();
  ctx.fill();
  // River.
  ctx.strokeStyle = PALETTE.river;
  ctx.lineWidth = 3;
  ctx.beginPath();
  for (let z = -600; z <= 6100; z += 300) {
    const p = toMap(riverX(z), z);
    if (z === -600) ctx.moveTo(p.x, p.y);
    else ctx.lineTo(p.x, p.y);
  }
  ctx.stroke();
  // Town blob.
  const town = toMap(TOWN.x, TOWN.z);
  ctx.fillStyle = "rgba(180, 90, 65, 0.75)";
  ctx.beginPath();
  ctx.arc(town.x, town.y, 13, 0, Math.PI * 2);
  ctx.fill();
  // Route line through the rings.
  ctx.strokeStyle = "rgba(255, 209, 102, 0.65)";
  ctx.lineWidth = 1.6;
  ctx.setLineDash([4, 4]);
  ctx.beginPath();
  const start = toMap(RUNWAY.x, RUNWAY.zStart);
  ctx.moveTo(start.x, start.y);
  for (const ring of RINGS) {
    const p = toMap(ring.x, ring.z);
    ctx.lineTo(p.x, p.y);
  }
  ctx.stroke();
  ctx.setLineDash([]);
  // Rings.
  RINGS.forEach((ring, index) => {
    const p = toMap(ring.x, ring.z);
    ctx.beginPath();
    ctx.arc(p.x, p.y, index === state.nextRing ? 5.5 : 3.6, 0, Math.PI * 2);
    if (index < state.nextRing) {
      ctx.fillStyle = PALETTE.hudGood;
      ctx.fill();
    } else if (index === state.nextRing) {
      ctx.fillStyle = PALETTE.hudAccent;
      ctx.fill();
      ctx.strokeStyle = "#fff6dd";
      ctx.lineWidth = 1.4;
      ctx.stroke();
    } else {
      ctx.strokeStyle = "rgba(255, 233, 189, 0.85)";
      ctx.lineWidth = 1.4;
      ctx.stroke();
    }
  });
  // Runway.
  const r0 = toMap(RUNWAY.x, RUNWAY.zStart);
  const r1 = toMap(RUNWAY.x, RUNWAY.zEnd);
  ctx.strokeStyle = "#f2f4f6";
  ctx.lineWidth = 3.4;
  ctx.beginPath();
  ctx.moveTo(r0.x, r0.y);
  ctx.lineTo(r1.x, r1.y);
  ctx.stroke();
  // Plane arrow.
  const planePos = toMap(state.plane.x, state.plane.z);
  ctx.save();
  ctx.translate(clamp(planePos.x, mapX + 6, mapX + mapW - 6), clamp(planePos.y, mapY + 6, mapY + mapH - 6));
  ctx.rotate(state.plane.heading);
  ctx.fillStyle = "#ffffff";
  ctx.strokeStyle = "#b93e1f";
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(0, -9);
  ctx.lineTo(6, 7);
  ctx.lineTo(0, 3.4);
  ctx.lineTo(-6, 7);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();
  ctx.restore();
  ctx.strokeStyle = PALETTE.hudEdge;
  ctx.lineWidth = 1;
  roundRect(ctx, mapX, mapY, mapW, mapH, 8);
  ctx.stroke();
}

// Arrow at screen centre pointing toward the next ring (or the runway).
export function drawGuidance(ctx, state) {
  const target = state.nextRing < RINGS.length
    ? RINGS[state.nextRing]
    : { x: RUNWAY.x, y: 90, z: RUNWAY.thresholdZ + 200 };
  const dx = target.x - state.plane.x;
  const dz = target.z - state.plane.z;
  const distance = Math.hypot(dx, dz);
  const bearing = Math.atan2(dx, dz);
  const diff = angleDelta(bearing, state.plane.heading);
  const cx = VIEW.width / 2;
  const cy = VIEW.height * 0.302;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(diff);
  ctx.fillStyle = Math.abs(diff) < 0.16 ? PALETTE.hudGood : PALETTE.hudAccent;
  ctx.beginPath();
  ctx.moveTo(0, -17);
  ctx.lineTo(11, 9);
  ctx.lineTo(0, 3);
  ctx.lineTo(-11, 9);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
  const distText = distance >= 1000
    ? `${(distance / 1000).toFixed(1)} km`
    : `${Math.round(distance)} m`;
  label(ctx, distText, cx, cy + 30, 12.5, PALETTE.hudText, "center", 700);
  // Altitude cue: climb or descend toward the ring height.
  if (state.nextRing < RINGS.length) {
    const dy = target.y - state.plane.y;
    if (Math.abs(dy) > 55) {
      label(
        ctx, dy > 0 ? `▲ climb ${Math.round(dy)}` : `▼ descend ${Math.round(-dy)}`,
        cx, cy + 48, 11.5, PALETTE.hudDim, "center", 600,
      );
    }
  }
}

export function drawBanner(ctx, text, subtext, alpha) {
  if (alpha <= 0) return;
  ctx.save();
  ctx.globalAlpha = clamp(alpha, 0, 1);
  const w = 520;
  const x = VIEW.width / 2 - w / 2;
  const y = VIEW.height * 0.16;
  panel(ctx, x, y, w, subtext ? 86 : 62, 16);
  label(ctx, text, VIEW.width / 2, y + (subtext ? 30 : 31), 26, PALETTE.hudAccent, "center", 800);
  if (subtext) label(ctx, subtext, VIEW.width / 2, y + 60, 14, PALETTE.hudText, "center", 600);
  ctx.restore();
}

export function drawWarnings(ctx, state) {
  const warnings = [];
  if (state.phase === "flying" && state.plane.airborne && state.plane.speed < 58) {
    warnings.push({ text: "STALL — nose down, add power", colour: PALETTE.hudBad });
  }
  if (state.phase === "flying" && state.plane.airborne && state.plane.y < 70 && (state.plane.verticalSpeed || 0) < -16) {
    warnings.push({ text: "SINK RATE", colour: PALETTE.hudBad });
  }
  if (state.phase === "flying" && !state.plane.airborne && state.plane.speed > 40 && state.plane.speed < 78) {
    warnings.push({ text: "Rolling… pull up at 78 kt", colour: PALETTE.hudAccent });
  }
  warnings.forEach((warning, index) => {
    const y = VIEW.height * 0.72 + index * 34;
    const blink = 0.72 + Math.sin(state.time * 7) * 0.28;
    ctx.save();
    ctx.globalAlpha = blink;
    ctx.font = "800 19px 'Segoe UI', system-ui, sans-serif";
    const w = ctx.measureText(warning.text).width + 36;
    panel(ctx, VIEW.width / 2 - w / 2, y - 17, w, 34, 10);
    label(ctx, warning.text, VIEW.width / 2, y, 19, warning.colour, "center", 800);
    ctx.restore();
  });
}

function bigTitle(ctx, text, y, size, colour) {
  ctx.save();
  ctx.shadowColor = "rgba(0,0,0,0.45)";
  ctx.shadowBlur = 18;
  ctx.shadowOffsetY = 4;
  label(ctx, text, VIEW.width / 2, y, size, colour, "center", 900);
  ctx.restore();
}

export function drawTitleOverlay(ctx, state) {
  // Soft vignette so the panel text pops over the live scene.
  const grad = ctx.createRadialGradient(
    VIEW.width / 2, VIEW.height * 0.44, 180,
    VIEW.width / 2, VIEW.height * 0.44, 820,
  );
  grad.addColorStop(0, "rgba(8, 18, 36, 0.18)");
  grad.addColorStop(1, "rgba(8, 18, 36, 0.55)");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);

  label(ctx, "✦  ESTUARY FLYING CLUB  ✦", VIEW.width / 2, 108, 15, "#ffe9bd", "center", 700);
  bigTitle(ctx, "LANTERN ROUTE", 168, 76, "#ffffff");
  label(
    ctx, "Thread the lantern rings over coast, fields, river and town — then land her home.",
    VIEW.width / 2, 216, 17, "#eaf3ff", "center", 600,
  );

  const w = 640;
  const x = VIEW.width / 2 - w / 2;
  const y = 472;
  panel(ctx, x, y, w, 218, 18);
  label(ctx, "HOW TO FLY", VIEW.width / 2, y + 30, 14, PALETTE.hudAccent, "center", 800);
  const lines = [
    ["W / S  or  Shift / Ctrl", "throttle up / down"],
    ["← →  or  A / D", "bank and turn"],
    ["↑ / ↓", "climb / descend  (mouse steers too)"],
    ["Space", "wheel brake on the ground"],
    ["R  restart      P  pause      M  mute", ""],
  ];
  lines.forEach(([keys, what], index) => {
    const ly = y + 62 + index * 27;
    label(ctx, keys, x + 42, ly, 15, PALETTE.hudText, "left", 700);
    if (what) label(ctx, what, x + 330, ly, 15, PALETTE.hudDim, "left", 600);
  });
  const pulse = 0.75 + Math.sin(state.time * 3.2) * 0.25;
  ctx.save();
  ctx.globalAlpha = pulse;
  label(ctx, "Press  ENTER  or click to take off", VIEW.width / 2, y + 196, 18, PALETTE.hudAccent, "center", 800);
  ctx.restore();
}

export function drawFinishOverlay(ctx, state) {
  ctx.fillStyle = "rgba(8, 18, 36, 0.42)";
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  const w = 620;
  const x = VIEW.width / 2 - w / 2;
  const y = 150;
  panel(ctx, x, y, w, 430, 20);
  label(ctx, "✦  ROUTE COMPLETE  ✦", VIEW.width / 2, y + 46, 15, PALETTE.hudAccent, "center", 800);
  bigTitle(ctx, "LANDED HOME", y + 98, 52, "#ffffff");
  label(ctx, state.finishNote || "Every lantern lit, wheels on the strip.", VIEW.width / 2, y + 138, 16, PALETTE.hudDim, "center", 600);

  const rows = [
    ["Rings threaded", `${state.ringsHit} / ${RINGS.length}`],
    ["Flight time", formatTime(state.elapsed)],
    ["Best combo", `×${Math.max(1, state.bestCombo)}`],
    ["Landing", state.landingGrade || "Smooth"],
    ["Final score", String(state.score)],
  ];
  rows.forEach(([name, value], index) => {
    const ly = y + 188 + index * 40;
    if (index === rows.length - 1) {
      ctx.strokeStyle = "rgba(255, 209, 102, 0.5)";
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(x + 60, ly - 22);
      ctx.lineTo(x + w - 60, ly - 22);
      ctx.stroke();
    }
    label(ctx, name, x + 70, ly, 16, PALETTE.hudDim, "left", 600);
    label(
      ctx, value, x + w - 70, ly,
      index === rows.length - 1 ? 26 : 17,
      index === rows.length - 1 ? PALETTE.hudAccent : PALETTE.hudText,
      "right", 800,
    );
  });
  // Star rating by rings hit.
  const stars = state.ringsHit >= RINGS.length ? 3 : state.ringsHit >= 7 ? 2 : 1;
  for (let i = 0; i < 3; i += 1) {
    label(
      ctx, i < stars ? "★" : "☆",
      VIEW.width / 2 + (i - 1) * 52, y + 52 + 0, 1, "rgba(0,0,0,0)",
    );
  }
  label(
    ctx, "★ ".repeat(stars).trim() + (stars < 3 ? "  " + "☆ ".repeat(3 - stars).trim() : ""),
    VIEW.width / 2, y + 396, 24, PALETTE.hudAccent, "center", 800,
  );
  label(ctx, "Press  ENTER  or  R  to fly again", VIEW.width / 2, y + 462, 16, PALETTE.hudText, "center", 700);
}

export function drawCrashOverlay(ctx, state) {
  ctx.fillStyle = "rgba(30, 10, 8, 0.45)";
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  const w = 580;
  const x = VIEW.width / 2 - w / 2;
  const y = 210;
  panel(ctx, x, y, w, 300, 20);
  label(ctx, "✦  FLIGHT ENDED  ✦", VIEW.width / 2, y + 44, 15, PALETTE.hudBad, "center", 800);
  bigTitle(ctx, "ROUGH ARRIVAL", y + 94, 46, "#ffffff");
  label(ctx, state.crashReason || "The estuary claims another landing gear.", VIEW.width / 2, y + 134, 16, PALETTE.hudDim, "center", 600);
  label(ctx, `Rings lit  ${state.ringsHit} / ${RINGS.length}      Score  ${state.score}`, VIEW.width / 2, y + 182, 17, PALETTE.hudText, "center", 700);
  label(ctx, `Flight time  ${formatTime(state.elapsed)}`, VIEW.width / 2, y + 212, 15, PALETTE.hudDim, "center", 600);
  label(ctx, "Press  ENTER  or  R  to try again", VIEW.width / 2, y + 262, 17, PALETTE.hudAccent, "center", 800);
}

export function drawPauseOverlay(ctx) {
  ctx.fillStyle = "rgba(8, 18, 36, 0.5)";
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  bigTitle(ctx, "PAUSED", VIEW.height / 2 - 20, 54, "#ffffff");
  label(ctx, "Press  P  to resume", VIEW.width / 2, VIEW.height / 2 + 34, 17, PALETTE.hudDim, "center", 600);
}

export function drawHud(ctx, state) {
  drawCompass(ctx, state.plane);
  drawScorePanel(ctx, state);
  drawMinimap(ctx, state);
  if (state.phase === "flying") drawGuidance(ctx, state);
  drawGauges(ctx, state.plane);
  drawWarnings(ctx, state);
  if (state.banner && state.bannerAlpha > 0) {
    drawBanner(ctx, state.banner, state.bannerSub, state.bannerAlpha);
  }
}
