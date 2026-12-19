// Lantern Route — the estuary world.
//
// Coordinates: x grows east, z grows north, y is altitude. The home strip
// sits on flat farmland at the origin, heading north. The sea is to the
// west (negative x), a river winds down from the northern hills through a
// small town, and the lantern rings form a circuit that takes the pilot
// over coast, fields, river, town and the mountain shoulder before
// returning to the strip for landing.

import { makeRng, PALETTE } from "./config.js";

// The home runway: a north-facing strip. Landing checks and the renderer
// both read this, so they can never disagree about where the tarmac is.
export const RUNWAY = {
  x: 0,
  zStart: -420,
  zEnd: 520,
  halfWidth: 34,
  heading: 0, // radians, 0 = north
  thresholdZ: -330,
};

// The ring circuit. Each ring is a glowing hoop the pilot must thread;
// `label` is shown on the HUD so the route reads like a story.
export const RINGS = [
  { x: 0, y: 210, z: 1250, label: "Departure Gate" },
  { x: -520, y: 300, z: 2050, label: "Estuary Light" },
  { x: -1150, y: 340, z: 2850, label: "Harbour Lantern" },
  { x: -900, y: 430, z: 3850, label: "Cliff Beacon" },
  { x: 150, y: 500, z: 4600, label: "River Bend" },
  { x: 1150, y: 540, z: 4300, label: "Town Spire" },
  { x: 1650, y: 620, z: 3300, label: "Mountain Shoulder" },
  { x: 1250, y: 520, z: 2150, label: "Orchard Ring" },
  { x: 620, y: 380, z: 1150, label: "Homeward Lantern" },
  { x: 180, y: 240, z: 250, label: "Final Approach" },
];

// Coastline: sea west of this x (with a gentle curve by z).
export function coastX(z) {
  return -1500 + Math.sin(z * 0.00045) * 420 + Math.sin(z * 0.0013 + 1.7) * 130;
}

// River centreline x for a given z; the river runs south from the hills,
// passes east of the town, and meets the estuary near the strip.
export function riverX(z) {
  return 780 + Math.sin(z * 0.0009) * 520 + Math.sin(z * 0.0021 + 0.6) * 180;
}

export const TOWN = { x: 1180, z: 3950, radius: 620 };
export const HARBOUR = { x: -1420, z: 2900 };

// Mountain peaks along the north-east shoulder. Drawn as shaded cones with
// snow caps; purely decorative, but the ring route skirts them.
export const PEAKS = [
  { x: 2500, z: 5200, height: 980, radius: 1150 },
  { x: 3300, z: 4400, height: 1240, radius: 1400 },
  { x: 2650, z: 3400, height: 860, radius: 980 },
  { x: 3600, z: 5600, height: 1420, radius: 1600 },
  { x: 1750, z: 5800, height: 760, radius: 900 },
  { x: -2400, z: 5200, height: 820, radius: 1050 },
  { x: -3100, z: 4200, height: 640, radius: 900 },
];

// Field colours cycle deterministically by tile coordinates so the patchwork
// is stable frame to frame without storing a giant map.
const FIELD_COLOURS = [
  PALETTE.fieldA,
  PALETTE.fieldB,
  PALETTE.fieldC,
  PALETTE.fieldD,
  PALETTE.fieldE,
  "#8fbc5a",
  "#c2a84f",
  "#6da354",
];

export function fieldColour(tileX, tileZ) {
  const hash = Math.abs((tileX * 73856093) ^ (tileZ * 19349663)) % FIELD_COLOURS.length;
  return FIELD_COLOURS[hash];
}

export const FIELD_TILE = 380; // world units per farmland tile

// Decorative scatter, generated once from a fixed seed: trees along the
// river and field edges, houses in the town, boats in the harbour, and
// clouds drifting over everything. Regenerated identically every load.
export function buildScatter(seed = 20261219) {
  const rng = makeRng(seed);
  const trees = [];
  for (let i = 0; i < 420; i += 1) {
    const z = -900 + rng() * 7200;
    const nearRiver = rng() < 0.55;
    const x = nearRiver
      ? riverX(z) + (rng() - 0.5) * 340
      : coastX(z) + 180 + rng() * 3400;
    if (Math.abs(x - RUNWAY.x) < 130 && z > RUNWAY.zStart - 160 && z < RUNWAY.zEnd + 220) continue;
    const dxTown = x - TOWN.x;
    const dzTown = z - TOWN.z;
    if (dxTown * dxTown + dzTown * dzTown < TOWN.radius * TOWN.radius * 0.55) continue;
    trees.push({ x, z, size: 14 + rng() * 20, tone: rng() });
  }

  const houses = [];
  for (let i = 0; i < 130; i += 1) {
    const angle = rng() * Math.PI * 2;
    const dist = Math.sqrt(rng()) * TOWN.radius;
    houses.push({
      x: TOWN.x + Math.cos(angle) * dist,
      z: TOWN.z + Math.sin(angle) * dist * 0.82,
      w: 34 + rng() * 40,
      d: 30 + rng() * 34,
      h: 22 + rng() * 38,
      roof: rng() < 0.6 ? PALETTE.townRoof : PALETTE.townRoofB,
      turn: (rng() - 0.5) * 0.5,
    });
  }
  // The church spire the Town Spire ring is named for.
  houses.push({ x: TOWN.x + 60, z: TOWN.z + 40, w: 44, d: 44, h: 150, roof: "#5d6f8c", turn: 0, spire: true });

  const boats = [];
  for (let i = 0; i < 26; i += 1) {
    boats.push({
      x: HARBOUR.x - rng() * 700 + 120,
      z: HARBOUR.z + (rng() - 0.5) * 1100,
      size: 16 + rng() * 22,
      tone: rng(),
    });
  }

  const clouds = [];
  for (let i = 0; i < 46; i += 1) {
    clouds.push({
      x: -4200 + rng() * 8400,
      y: 780 + rng() * 520,
      z: -1200 + rng() * 8200,
      size: 260 + rng() * 420,
      puffs: 4 + Math.floor(rng() * 4),
      seed: rng() * 100,
    });
  }

  const lamps = [];
  // Runway edge lamps, lit amber — the "lanterns" that give the route its name.
  for (let z = RUNWAY.zStart; z <= RUNWAY.zEnd; z += 94) {
    lamps.push({ x: RUNWAY.x - RUNWAY.halfWidth - 12, z });
    lamps.push({ x: RUNWAY.x + RUNWAY.halfWidth + 12, z });
  }

  return { trees, houses, boats, clouds, lamps };
}

// Is a point over the runway tarmac (used by landing and crash checks)?
export function overRunway(x, z, margin = 0) {
  return (
    Math.abs(x - RUNWAY.x) <= RUNWAY.halfWidth + margin &&
    z >= RUNWAY.zStart - margin &&
    z <= RUNWAY.zEnd + margin
  );
}

// Terrain height is flat farmland except at the peaks; only used to keep
// the plane from flying through a mountain unnoticed.
export function terrainHeight(x, z) {
  let height = 0;
  for (const peak of PEAKS) {
    const dx = x - peak.x;
    const dz = z - peak.z;
    const dist = Math.sqrt(dx * dx + dz * dz);
    if (dist < peak.radius) {
      height = Math.max(height, peak.height * (1 - dist / peak.radius));
    }
  }
  return height;
}

export function describeRoute() {
  return RINGS.map((ring, index) => `${index + 1}. ${ring.label}`).join(" · ");
}
