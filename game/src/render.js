// Lantern Route — pseudo-3D renderer.
//
// A chase camera sits behind and above the plane. Every world point is
// rotated into camera space (heading, then pitch, then screen roll) and
// perspective-divided, so plain canvas polygons become a recognisable
// estuary: sea and harbour to the west, patchwork fields, a winding river,
// a roof-tiled town, snow-capped peaks, and the home strip with its amber
// edge lanterns. Painter's algorithm throughout: far things first.

import { VIEW, PALETTE, clamp, angleDelta } from "./config.js";
import {
  RINGS, RUNWAY, PEAKS, TOWN, coastX, riverX, fieldColour, FIELD_TILE,
} from "./world.js";
import { drawPlane, drawPlaneShadow } from "./plane.js";

export function makeProjector(plane) {
  const sinH = Math.sin(plane.heading);
  const cosH = Math.cos(plane.heading);
  const camX = plane.x - sinH * VIEW.cameraBack;
  const camZ = plane.z - cosH * VIEW.cameraBack;
  const camY = plane.y + VIEW.cameraUp + Math.max(0, 26 - plane.y) * 0.4;
  const cosP = Math.cos(plane.pitch);
  const sinP = Math.sin(plane.pitch);
  const cx = VIEW.width / 2;
  const cy = VIEW.height * VIEW.horizon;
  const roll = plane.roll * 0.82; // world counter-rolls a little less than the plane
  const cosR = Math.cos(roll);
  const sinR = Math.sin(roll);

  function project(wx, wy, wz, clampDepth = false) {
    const dx = wx - camX;
    const dz = wz - camZ;
    const dy = wy - camY;
    const forward = dx * sinH + dz * cosH;
    const right = dx * cosH - dz * sinH;
    let f2 = forward * cosP + dy * sinP;
    const up = dy * cosP - forward * sinP;
    if (f2 < 4) {
      // Ground polygons clamp instead of vanishing, so the fields under
      // and beside the camera still fill the lower frame.
      if (!clampDepth) return null;
      f2 = 14;
    }
    const scale = VIEW.focal / f2;
    let sx = cx + right * scale;
    let sy = cy - up * scale;
    // Roll the whole world around the screen centre.
    const ox = sx - cx;
    const oy = sy - cy;
    sx = cx + ox * cosR + oy * sinR;
    sy = cy - ox * sinR + oy * cosR;
    return { x: sx, y: sy, depth: f2, scale };
  }

  // Depth only, for culling and sorting without full projection.
  function depthOf(wx, wz) {
    return (wx - camX) * sinH + (wz - camZ) * cosH;
  }

  const projectGround = (wx, wy, wz) => project(wx, wy, wz, true);
  return { project, projectGround, depthOf, camX, camY, camZ, cx, cy };
}

function polygon(ctx, points, fill) {
  if (points.length < 3 || points.some((p) => !p)) return false;
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.moveTo(points[0].x, points[0].y);
  for (let i = 1; i < points.length; i += 1) ctx.lineTo(points[i].x, points[i].y);
  ctx.closePath();
  ctx.fill();
  return true;
}

function drawSky(ctx, plane, time) {
  const { width, height } = VIEW;
  const horizonY = height * VIEW.horizon + Math.sin(plane.pitch) * 620;
  const grad = ctx.createLinearGradient(0, 0, 0, Math.max(horizonY, 60));
  grad.addColorStop(0, PALETTE.skyTop);
  grad.addColorStop(0.45, PALETTE.skyMid);
  grad.addColorStop(0.82, "#cfe3f2");
  grad.addColorStop(1, PALETTE.skyLow);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, height);
  // Warm wash low in the sky, strongest toward the sun side.
  const wash = ctx.createLinearGradient(0, horizonY - 260, 0, horizonY + 40);
  wash.addColorStop(0, "rgba(255, 190, 110, 0)");
  wash.addColorStop(1, "rgba(255, 190, 110, 0.35)");
  ctx.fillStyle = wash;
  ctx.fillRect(0, Math.max(0, horizonY - 260), width, 300);

  // Sun: fixed over the western sea, so it swings across the view as the
  // pilot turns. Azimuth about -52 degrees (north-west).
  const sunAzimuth = -0.91;
  const diff = angleDelta(sunAzimuth, plane.heading);
  if (Math.abs(diff) < 1.25) {
    const sx = width / 2 + Math.tan(diff) * VIEW.focal;
    const sy = horizonY - 118 + Math.sin(plane.pitch) * 300;
    const halo = ctx.createRadialGradient(sx, sy, 8, sx, sy, 240);
    halo.addColorStop(0, "rgba(255, 236, 190, 0.95)");
    halo.addColorStop(0.25, PALETTE.sunHalo);
    halo.addColorStop(1, "rgba(255, 205, 120, 0)");
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(sx, sy, 240, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = PALETTE.sunCore;
    ctx.beginPath();
    ctx.arc(sx, sy, 34, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "rgba(255, 255, 255, 0.85)";
    ctx.beginPath();
    ctx.arc(sx, sy, 25, 0, Math.PI * 2);
    ctx.fill();
  }

  // Distant birds, drifting slowly — cheap life in the sky.
  ctx.strokeStyle = "rgba(40, 60, 90, 0.55)";
  ctx.lineWidth = 2;
  ctx.lineCap = "round";
  for (let i = 0; i < 5; i += 1) {
    const bx = ((i * 317 + time * (14 + i * 3)) % (width + 160)) - 80;
    const by = 120 + i * 34 + Math.sin(time * 1.7 + i * 2.1) * 7;
    const flap = Math.sin(time * 6 + i * 1.9) * 4;
    ctx.beginPath();
    ctx.moveTo(bx - 11, by + flap);
    ctx.quadraticCurveTo(bx - 4, by - 4, bx, by);
    ctx.quadraticCurveTo(bx + 4, by - 4, bx + 11, by + flap);
    ctx.stroke();
  }
  return horizonY;
}

function drawClouds(ctx, proj, scatter, plane) {
  const sorted = scatter.clouds
    .map((cloud) => ({ cloud, depth: proj.depthOf(cloud.x, cloud.z) }))
    .filter((entry) => entry.depth > 950 && entry.depth < VIEW.far)
    .sort((a, b) => b.depth - a.depth);
  const horizonY = VIEW.height * VIEW.horizon + Math.sin(plane.pitch) * 620;
  for (const { cloud } of sorted) {
    const centre = proj.project(cloud.x, cloud.y, cloud.z);
    if (!centre) continue;
    if (centre.x < -420 || centre.x > VIEW.width + 420) continue;
    if (centre.y > horizonY - 96) continue; // never let a cloud sit on the fields
    const size = clamp(cloud.size * centre.scale, 18, 148);
    ctx.fillStyle = "rgba(255, 252, 246, 0.8)";
    for (let i = 0; i < cloud.puffs; i += 1) {
      const t = cloud.puffs === 1 ? 0 : i / (cloud.puffs - 1) - 0.5;
      const px = centre.x + t * size * 1.5;
      const py = centre.y + Math.sin(cloud.seed + i * 2.4) * size * 0.12;
      const r = size * (0.34 - Math.abs(t) * 0.22);
      ctx.beginPath();
      ctx.ellipse(px, py, r * 1.35, r * 0.62, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    // Warm underlight from the low sun.
    ctx.fillStyle = "rgba(255, 205, 150, 0.35)";
    ctx.beginPath();
    ctx.ellipse(centre.x, centre.y + size * 0.2, size * 0.78, size * 0.16, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  void plane;
}

function drawPeaks(ctx, proj) {
  const sorted = [...PEAKS].sort((a, b) => proj.depthOf(b.x, b.z) - proj.depthOf(a.x, a.z));
  for (const peak of sorted) {
    if (proj.depthOf(peak.x, peak.z) < -peak.radius) continue;
    const left = proj.project(peak.x - peak.radius, 0, peak.z);
    const right = proj.project(peak.x + peak.radius, 0, peak.z);
    const mid = proj.project(peak.x, 0, peak.z + peak.radius * 0.35);
    const apex = proj.project(peak.x, peak.height, peak.z);
    if (!left || !right || !apex) continue;
    polygon(ctx, [left, apex, mid || right], PALETTE.mountainShade);
    polygon(ctx, [apex, right, mid || left], PALETTE.mountain);
    // Snow cap: interpolate down both faces from the apex.
    const capL = {
      x: apex.x + (left.x - apex.x) * 0.24,
      y: apex.y + (left.y - apex.y) * 0.24,
    };
    const capR = {
      x: apex.x + (right.x - apex.x) * 0.24,
      y: apex.y + (right.y - apex.y) * 0.24,
    };
    const capM = { x: apex.x, y: apex.y + (Math.max(capL.y, capR.y) - apex.y) * 1.15 };
    polygon(ctx, [capL, apex, capM], "#e8f0fa");
    polygon(ctx, [apex, capR, capM], PALETTE.snow);
  }
}

function drawGroundBase(ctx, proj, plane) {
  // Farmland-green sheet from the (tilted) horizon down, so gaps between
  // the detailed tiles near the camera never show sky. A projected ground
  // polygon would wrap over the sky when corners fall behind the camera,
  // so the sheet is drawn in screen space along the horizon line instead.
  const horizonY = VIEW.height * VIEW.horizon + Math.sin(plane.pitch) * 620;
  const slope = Math.tan(plane.roll * 0.82);
  const leftY = horizonY + slope * (VIEW.width / 2);
  const rightY = horizonY - slope * (VIEW.width / 2);
  ctx.fillStyle = "#6f9e4e";
  ctx.beginPath();
  ctx.moveTo(-40, leftY);
  ctx.lineTo(VIEW.width + 40, rightY);
  ctx.lineTo(VIEW.width + 40, VIEW.height + 40);
  ctx.lineTo(-40, VIEW.height + 40);
  ctx.closePath();
  ctx.fill();
  void proj;
}

function drawSea(ctx, proj, plane, time) {
  // Sea strip west of the coastline, sampled along z.
  const zMin = plane.z - 2600;
  const zMax = plane.z + 8600;
  const step = 340;
  for (let z = zMin; z < zMax; z += step) {
    const c0 = coastX(z);
    const c1 = coastX(z + step);
    const shore0 = proj.projectGround(c0, 0, z);
    const shore1 = proj.projectGround(c1, 0, z + step);
    const far0 = proj.projectGround(c0 - 6200, 0, z - 500);
    const far1 = proj.projectGround(c1 - 6200, 0, z + step + 500);
    if (!shore0 || !shore1 || !far0 || !far1) continue;
    const depth = proj.depthOf(c0, z);
    const shade = clamp(1 - depth / 9000, 0.25, 1);
    polygon(ctx, [shore0, shore1, far1, far0], depth > 2600 ? PALETTE.seaLight : PALETTE.seaDeep);
    void shade;
    // Sandy beach ribbon hugging the shore.
    const beach0 = proj.projectGround(c0 + 85, 0, z);
    const beach1 = proj.projectGround(c1 + 85, 0, z + step);
    if (beach0 && beach1) polygon(ctx, [shore0, shore1, beach1, beach0], PALETTE.sand);
    // Sun glitter: short bright dashes on the water, twinkling with time.
    if (depth > 300 && depth < 5200) {
      ctx.strokeStyle = "rgba(255, 230, 180, 0.5)";
      ctx.lineWidth = Math.max(1, 260 / depth);
      for (let i = 0; i < 3; i += 1) {
        const gz = z + step * ((i + 0.5) / 3);
        const gx = coastX(gz) - 260 - i * 420 - Math.sin(time * 1.3 + gz * 0.01 + i) * 90;
        const p = proj.project(gx, 0, gz);
        if (!p) continue;
        const len = clamp(9000 / depth, 4, 34);
        ctx.beginPath();
        ctx.moveTo(p.x - len / 2, p.y);
        ctx.lineTo(p.x + len / 2, p.y);
        ctx.stroke();
      }
    }
  }
}

function drawFields(ctx, proj, plane) {
  const range = 4300;
  const tileX0 = Math.floor((plane.x - range) / FIELD_TILE);
  const tileX1 = Math.floor((plane.x + range) / FIELD_TILE);
  const tileZ0 = Math.floor((plane.z - 900) / FIELD_TILE);
  const tileZ1 = Math.floor((plane.z + range + 2800) / FIELD_TILE);
  const tiles = [];
  for (let tz = tileZ0; tz <= tileZ1; tz += 1) {
    for (let tx = tileX0; tx <= tileX1; tx += 1) {
      const cx = tx * FIELD_TILE + FIELD_TILE / 2;
      const cz = tz * FIELD_TILE + FIELD_TILE / 2;
      const depth = proj.depthOf(cx, cz);
      if (depth < -FIELD_TILE || depth > 8600) continue;
      if (cx < coastX(cz) + 60) continue; // sea, not farmland
      tiles.push({ tx, tz, depth });
    }
  }
  tiles.sort((a, b) => b.depth - a.depth);
  for (const { tx, tz } of tiles) {
    const x0 = tx * FIELD_TILE;
    const z0 = tz * FIELD_TILE;
    const corners = [
      proj.projectGround(x0, 0, z0),
      proj.projectGround(x0 + FIELD_TILE, 0, z0),
      proj.projectGround(x0 + FIELD_TILE, 0, z0 + FIELD_TILE),
      proj.projectGround(x0, 0, z0 + FIELD_TILE),
    ];
    if (corners.some((p) => !p)) continue;
    polygon(ctx, corners, fieldColour(tx, tz));
    // Hedgerow edge on the near side of each field.
    ctx.strokeStyle = "rgba(46, 84, 40, 0.35)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(corners[0].x, corners[0].y);
    ctx.lineTo(corners[1].x, corners[1].y);
    ctx.lineTo(corners[2].x, corners[2].y);
    ctx.stroke();
  }
}

function ribbon(ctx, proj, points, halfWidth, fill) {
  for (let i = 0; i < points.length - 1; i += 1) {
    const a = points[i];
    const b = points[i + 1];
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const len = Math.hypot(dx, dz) || 1;
    const nx = (-dz / len) * halfWidth;
    const nz = (dx / len) * halfWidth;
    const quad = [
      proj.projectGround(a.x + nx, 0, a.z + nz),
      proj.projectGround(a.x - nx, 0, a.z - nz),
      proj.projectGround(b.x - nx, 0, b.z - nz),
      proj.projectGround(b.x + nx, 0, b.z + nz),
    ];
    if (quad.some((p) => !p)) continue;
    polygon(ctx, quad, fill);
  }
}

function drawRiverAndRoads(ctx, proj, plane) {
  const riverPoints = [];
  for (let z = plane.z - 900; z <= plane.z + 6600; z += 260) {
    if (z < -700 || z > 6600) continue;
    riverPoints.push({ x: riverX(z), z });
  }
  ribbon(ctx, proj, riverPoints, 78, PALETTE.riverBank);
  ribbon(ctx, proj, riverPoints, 58, PALETTE.river);

  // Road from the strip to the town, and a coast road past the harbour.
  const townRoad = [
    { x: 90, z: -240 }, { x: 340, z: 700 }, { x: 560, z: 1700 },
    { x: 820, z: 2700 }, { x: TOWN.x - 120, z: TOWN.z - 260 },
  ];
  ribbon(ctx, proj, townRoad, 17, PALETTE.road);
  const coastRoad = [];
  for (let z = -500; z <= 5200; z += 420) {
    coastRoad.push({ x: coastX(z) + 300, z });
  }
  ribbon(ctx, proj, coastRoad, 15, PALETTE.road);
}

function drawRunway(ctx, proj, time) {
  const { x, zStart, zEnd, halfWidth } = RUNWAY;
  // Grass apron, then tarmac.
  const apron = [
    proj.projectGround(x - halfWidth - 90, 0, zStart - 90),
    proj.projectGround(x + halfWidth + 90, 0, zStart - 90),
    proj.projectGround(x + halfWidth + 90, 0, zEnd + 90),
    proj.projectGround(x - halfWidth - 90, 0, zEnd + 90),
  ];
  polygon(ctx, apron, "#86b45c");
  const strip = [
    proj.projectGround(x - halfWidth, 0, zStart),
    proj.projectGround(x + halfWidth, 0, zStart),
    proj.projectGround(x + halfWidth, 0, zEnd),
    proj.projectGround(x - halfWidth, 0, zEnd),
  ];
  if (!polygon(ctx, strip, PALETTE.runway)) return;
  // Edge lines.
  ctx.strokeStyle = PALETTE.runwayEdge;
  ctx.lineWidth = 2;
  for (const side of [-1, 1]) {
    const a = proj.project(x + side * (halfWidth - 3), 0, zStart + 8);
    const b = proj.project(x + side * (halfWidth - 3), 0, zEnd - 8);
    if (a && b) {
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    }
  }
  // Threshold piano keys at both ends.
  for (const endZ of [zStart + 26, zEnd - 26]) {
    if (proj.depthOf(x, endZ) < 110) continue;
    for (let i = -2; i <= 2; i += 1) {
      const key = [
        proj.project(x + i * 12 - 3.4, 0, endZ - 34),
        proj.project(x + i * 12 + 3.4, 0, endZ - 34),
        proj.project(x + i * 12 + 3.4, 0, endZ + 34),
        proj.project(x + i * 12 - 3.4, 0, endZ + 34),
      ];
      polygon(ctx, key, "#f7f9fb");
    }
  }
  // Centreline dashes (culled when they pass under the camera).
  for (let z = zStart + 120; z < zEnd - 90; z += 96) {
    if (proj.depthOf(x, z) < 110) continue;
    const dash = [
      proj.project(x - 2.2, 0, z),
      proj.project(x + 2.2, 0, z),
      proj.project(x + 2.2, 0, z + 46),
      proj.project(x - 2.2, 0, z + 46),
    ];
    polygon(ctx, dash, "#f7f9fb");
  }
  // Touchdown zone marks.
  for (const side of [-1, 1]) {
    const mark = [
      proj.project(x + side * 15 - 3, 0, RUNWAY.thresholdZ + 120),
      proj.project(x + side * 15 + 3, 0, RUNWAY.thresholdZ + 120),
      proj.project(x + side * 15 + 3, 0, RUNWAY.thresholdZ + 190),
      proj.project(x + side * 15 - 3, 0, RUNWAY.thresholdZ + 190),
    ];
    polygon(ctx, mark, "#ffd166");
  }
  void time;
}

function drawHangars(ctx, proj) {
  const hangars = [
    { x: 150, z: -120, w: 110, d: 90, h: 42, colour: "#9a5a44" },
    { x: 170, z: 60, w: 90, d: 76, h: 36, colour: "#7d8aa0" },
    { x: -160, z: 180, w: 84, d: 70, h: 32, colour: "#a87b52" },
  ];
  for (const hangar of hangars) drawBox(ctx, proj, hangar, hangar.colour, "#e8dcc4");
  // Windsock pole beside the threshold.
  const base = proj.project(-86, 0, RUNWAY.thresholdZ + 40);
  const top = proj.project(-86, 46, RUNWAY.thresholdZ + 40);
  if (base && top) {
    ctx.strokeStyle = "#e8eef4";
    ctx.lineWidth = clamp(2.4 * top.scale, 1.5, 5);
    ctx.beginPath();
    ctx.moveTo(base.x, base.y);
    ctx.lineTo(top.x, top.y);
    ctx.stroke();
    const sockLen = 44 * top.scale;
    ctx.fillStyle = "#ff7a3c";
    ctx.beginPath();
    ctx.moveTo(top.x, top.y);
    ctx.lineTo(top.x + sockLen, top.y + sockLen * 0.16);
    ctx.lineTo(top.x + sockLen * 0.92, top.y + sockLen * 0.34);
    ctx.lineTo(top.x, top.y + sockLen * 0.3);
    ctx.closePath();
    ctx.fill();
  }
}

// Axis-aligned box: roof plus the two faces turned toward the camera.
export function drawBox(ctx, proj, box, roofColour, wallColour) {
  const { x, z, w, d, h } = box;
  const hw = w / 2;
  const hd = d / 2;
  const t = [
    proj.project(x - hw, h, z - hd),
    proj.project(x + hw, h, z - hd),
    proj.project(x + hw, h, z + hd),
    proj.project(x - hw, h, z + hd),
  ];
  const b = [
    proj.project(x - hw, 0, z - hd),
    proj.project(x + hw, 0, z - hd),
    proj.project(x + hw, 0, z + hd),
    proj.project(x - hw, 0, z + hd),
  ];
  if (t.some((p) => !p) || b.some((p) => !p)) return;
  const camSouth = proj.camZ < z;
  const camWest = proj.camX < x;
  // South or north face.
  if (camSouth) polygon(ctx, [b[0], b[1], t[1], t[0]], wallColour);
  else polygon(ctx, [b[3], b[2], t[2], t[3]], shade(wallColour, 0.88));
  // West or east face.
  if (camWest) polygon(ctx, [b[3], b[0], t[0], t[3]], shade(wallColour, 0.8));
  else polygon(ctx, [b[1], b[2], t[2], t[1]], shade(wallColour, 0.94));
  // Roof with a ridge line.
  polygon(ctx, t, roofColour);
  ctx.strokeStyle = "rgba(0,0,0,0.18)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo((t[0].x + t[3].x) / 2, (t[0].y + t[3].y) / 2);
  ctx.lineTo((t[1].x + t[2].x) / 2, (t[1].y + t[2].y) / 2);
  ctx.stroke();
  if (box.spire) {
    const apex = proj.project(x, h + 74, z);
    if (apex) {
      polygon(ctx, [t[0], t[1], apex], "#46587a");
      polygon(ctx, [t[1], t[2], apex], "#5d6f8c");
      polygon(ctx, [t[2], t[3], apex], "#3d4e6e");
      polygon(ctx, [t[3], t[0], apex], "#52668a");
    }
  }
}

function shade(hex, factor) {
  const n = parseInt(hex.slice(1), 16);
  const r = Math.round(((n >> 16) & 255) * factor);
  const g = Math.round(((n >> 8) & 255) * factor);
  const b = Math.round((n & 255) * factor);
  return `rgb(${r},${g},${b})`;
}

function drawScatter(ctx, proj, scatter, time) {
  const items = [];
  for (const tree of scatter.trees) {
    const depth = proj.depthOf(tree.x, tree.z);
    if (depth > 150 && depth < 4600) items.push({ kind: "tree", item: tree, depth });
  }
  for (const house of scatter.houses) {
    const depth = proj.depthOf(house.x, house.z);
    if (depth > 110 && depth < 6200) items.push({ kind: "house", item: house, depth });
  }
  for (const boat of scatter.boats) {
    const depth = proj.depthOf(boat.x, boat.z);
    if (depth > 120 && depth < 5200) items.push({ kind: "boat", item: boat, depth });
  }
  items.sort((a, b) => b.depth - a.depth);

  for (const { kind, item } of items) {
    if (kind === "house") {
      drawBox(ctx, proj, item, item.roof, PALETTE.townWall);
    } else if (kind === "tree") {
      const base = proj.project(item.x, 0, item.z);
      const top = proj.project(item.x, item.size * 1.9, item.z);
      if (!base || !top) continue;
      const w = clamp(item.size * base.scale, 1.5, 30);
      ctx.fillStyle = item.tone < 0.5 ? PALETTE.tree : PALETTE.treeLight;
      ctx.beginPath();
      ctx.moveTo(base.x - w, base.y);
      ctx.lineTo(top.x, top.y);
      ctx.lineTo(base.x + w, base.y);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = "rgba(255,255,255,0.14)";
      ctx.beginPath();
      ctx.moveTo(base.x, base.y);
      ctx.lineTo(top.x, top.y);
      ctx.lineTo(base.x + w, base.y);
      ctx.closePath();
      ctx.fill();
    } else {
      const p = proj.project(item.x, 0, item.z);
      if (!p) continue;
      const w = clamp(item.size * p.scale, 2, 34);
      ctx.fillStyle = item.tone < 0.5 ? "#f2ede2" : "#c9573f";
      ctx.beginPath();
      ctx.moveTo(p.x - w, p.y);
      ctx.lineTo(p.x + w, p.y);
      ctx.lineTo(p.x + w * 0.55, p.y + w * 0.34);
      ctx.lineTo(p.x - w * 0.55, p.y + w * 0.34);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = "rgba(70, 50, 40, 0.8)";
      ctx.lineWidth = Math.max(1, w * 0.07);
      ctx.beginPath();
      ctx.moveTo(p.x, p.y);
      ctx.lineTo(p.x, p.y - w * 1.15);
      ctx.stroke();
      ctx.fillStyle = "rgba(255, 252, 244, 0.95)";
      ctx.beginPath();
      ctx.moveTo(p.x, p.y - w * 1.12);
      ctx.lineTo(p.x + w * 0.62, p.y - w * 0.12);
      ctx.lineTo(p.x, p.y - w * 0.12);
      ctx.closePath();
      ctx.fill();
    }
  }

  // Runway edge lanterns: warm glowing dots, brighter as dusk deepens.
  for (const lamp of scatter.lamps) {
    const p = proj.project(lamp.x, 7, lamp.z);
    if (!p || p.depth < 24 || p.depth > 3400) continue;
    const r = clamp(300 / p.depth, 1.4, 6.5);
    const flicker = 0.86 + Math.sin(time * 5 + lamp.z * 0.11) * 0.14;
    ctx.fillStyle = `rgba(255, 179, 71, ${0.28 * flicker})`;
    ctx.beginPath();
    ctx.arc(p.x, p.y, r * 2.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = `rgba(255, 214, 130, ${0.95 * flicker})`;
    ctx.beginPath();
    ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
    ctx.fill();
  }
}

// Ring orientation: the hoop faces along the route, so threading it means
// flying the circuit rather than clipping it sideways.
function ringBasis(index) {
  const ring = RINGS[index];
  const prev = index === 0 ? { x: RUNWAY.x, y: 120, z: RUNWAY.zEnd } : RINGS[index - 1];
  const next = index === RINGS.length - 1 ? { x: RUNWAY.x, y: 60, z: RUNWAY.thresholdZ } : RINGS[index + 1];
  let nx = next.x - prev.x;
  let nz = next.z - prev.z;
  const len = Math.hypot(nx, nz) || 1;
  nx /= len;
  nz /= len;
  return { ring, rightX: nz, rightZ: -nx };
}

export function drawRings(ctx, proj, nextIndex, time) {
  const order = RINGS.map((ring, index) => ({ index, depth: proj.depthOf(ring.x, ring.z) }))
    .filter((entry) => {
      if (entry.depth < -260) return false;
      if (entry.index < nextIndex) return entry.depth < 1900; // done rings fade away
      if (entry.index === nextIndex) return entry.depth < 9000;
      return entry.depth < 6200;
    })
    .sort((a, b) => b.depth - a.depth);
  for (const { index } of order) {
    const { ring, rightX, rightZ } = ringBasis(index);
    const isNext = index === nextIndex;
    const done = index < nextIndex;
    const radius = 86;
    const points = [];
    const segments = 44;
    for (let i = 0; i <= segments; i += 1) {
      const a = (i / segments) * Math.PI * 2;
      const px = ring.x + Math.cos(a) * radius * rightX;
      const pz = ring.z + Math.cos(a) * radius * rightZ;
      const py = ring.y + Math.sin(a) * radius;
      points.push(proj.project(px, py, pz));
    }
    if (points.some((p) => !p)) continue;
    const centre = proj.project(ring.x, ring.y, ring.z);
    if (!centre) continue;
    const pulse = isNext ? 0.82 + Math.sin(time * 3.4) * 0.18 : 1;

    // Light pillar under the next ring so it can be found from afar.
    if (isNext) {
      const foot = proj.project(ring.x, 0, ring.z);
      if (foot) {
        const grad = ctx.createLinearGradient(centre.x, centre.y, foot.x, foot.y);
        grad.addColorStop(0, "rgba(255, 209, 102, 0.30)");
        grad.addColorStop(1, "rgba(255, 209, 102, 0)");
        ctx.strokeStyle = grad;
        ctx.lineWidth = clamp(9000 / centre.depth, 3, 26);
        ctx.beginPath();
        ctx.moveTo(centre.x, centre.y);
        ctx.lineTo(foot.x, foot.y);
        ctx.stroke();
      }
    }

    const strokeRing = (width, style) => {
      ctx.strokeStyle = style;
      ctx.lineWidth = width;
      ctx.lineJoin = "round";
      ctx.beginPath();
      ctx.moveTo(points[0].x, points[0].y);
      for (let i = 1; i < points.length; i += 1) ctx.lineTo(points[i].x, points[i].y);
      ctx.stroke();
    };
    const baseWidth = clamp(1500 / centre.depth, 1.6, 13);
    if (done) {
      strokeRing(baseWidth * 2.2, "rgba(120, 230, 170, 0.16)");
      strokeRing(baseWidth, PALETTE.ringDone);
    } else if (isNext) {
      strokeRing(baseWidth * 3.4, `rgba(255, 179, 71, ${0.30 * pulse})`);
      strokeRing(baseWidth * 1.7, `rgba(255, 209, 102, ${0.95 * pulse})`);
      strokeRing(baseWidth * 0.8, "#fff6dd");
    } else {
      strokeRing(baseWidth * 2.0, "rgba(255, 209, 102, 0.12)");
      strokeRing(baseWidth, PALETTE.ringWaiting);
    }

    // Lantern bulbs strung around the hoop.
    const bulbs = 14;
    for (let i = 0; i < bulbs; i += 1) {
      const a = (i / bulbs) * Math.PI * 2 + time * (isNext ? 0.5 : 0.08);
      const px = ring.x + Math.cos(a) * radius * rightX;
      const pz = ring.z + Math.cos(a) * radius * rightZ;
      const py = ring.y + Math.sin(a) * radius;
      const p = proj.project(px, py, pz);
      if (!p) continue;
      const r = clamp(520 / p.depth, 1.2, 6);
      ctx.fillStyle = done ? "rgba(160, 240, 195, 0.9)" : `rgba(255, 214, 130, ${isNext ? pulse : 0.75})`;
      ctx.beginPath();
      ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
      ctx.fill();
    }

    // Number pennant at the top of the next ring.
    if (isNext && centre.depth < 4200) {
      const top = proj.project(ring.x, ring.y + radius + 26, ring.z);
      if (top) {
        ctx.fillStyle = "rgba(10, 22, 40, 0.72)";
        const label = `${index + 1} · ${ring.label}`;
        ctx.font = "600 15px 'Segoe UI', system-ui, sans-serif";
        const w = ctx.measureText(label).width + 22;
        roundRect(ctx, top.x - w / 2, top.y - 15, w, 28, 14);
        ctx.fill();
        ctx.strokeStyle = "rgba(255, 209, 102, 0.8)";
        ctx.lineWidth = 1.2;
        ctx.stroke();
        ctx.fillStyle = "#ffe9bd";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(label, top.x, top.y);
      }
    }
  }
}

export function roundRect(ctx, x, y, w, h, r) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

function drawParticles(ctx, proj, particles) {
  for (const particle of particles) {
    const p = proj.project(particle.x, particle.y, particle.z);
    if (!p) continue;
    const alpha = clamp(particle.life / particle.maxLife, 0, 1);
    const r = clamp(particle.size * p.scale, 1, 12) * (1.6 - alpha * 0.6);
    ctx.fillStyle = particle.colour.replace("ALPHA", String(alpha * 0.9));
    ctx.beginPath();
    ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
    ctx.fill();
  }
}

// Full scene: sky to plane. HUD and overlays are drawn by hud.js / main.js.
export function drawScene(ctx, state, scatter) {
  const { plane, time, nextRing, particles } = state;
  const proj = makeProjector(plane);
  drawSky(ctx, plane, time);
  drawClouds(ctx, proj, scatter, plane);
  drawPeaks(ctx, proj);
  drawGroundBase(ctx, proj, plane);
  drawSea(ctx, proj, plane, time);
  drawFields(ctx, proj, plane);
  drawRiverAndRoads(ctx, proj, plane);
  drawRunway(ctx, proj, time);
  drawHangars(ctx, proj);
  drawScatter(ctx, proj, scatter, time);
  drawRings(ctx, proj, nextRing, time);
  drawParticles(ctx, proj, particles || []);

  // Plane shadow on the ground, shrinking and fading with altitude.
  const shadowPoint = proj.project(plane.x + 26, 0, plane.z + 14);
  if (shadowPoint && plane.y < 900) {
    const size = clamp(3400 / Math.max(shadowPoint.depth, 60), 14, 92) * clamp(1.25 - plane.y / 1100, 0.35, 1.2);
    drawPlaneShadow(ctx, shadowPoint.x, shadowPoint.y, size, clamp(0.42 - plane.y / 2400, 0.05, 0.42));
  }

  // The plane itself, large in frame at the chase position. When the pilot
  // pitches, the nose leads the view a little.
  const planeCx = VIEW.width / 2 + Math.sin(plane.roll) * -34;
  const planeCy = VIEW.height * 0.60 - plane.pitch * 90;
  drawPlane(
    ctx, planeCx, planeCy, 1.18,
    plane.roll, plane.pitch,
    plane.propAngle || 0, time, plane.throttle,
  );
  return proj;
}
