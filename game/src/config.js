// Lantern Route — shared constants.
//
// One place for the numbers every other module agrees on: canvas size,
// flight-model limits, colours, and the seeded random generator that makes
// the screenshot scenes (and the decorative scatter) deterministic.

export const VIEW = {
  width: 1280,
  height: 800,
  horizon: 0.46, // fraction of height where the horizon sits when level
  focal: 780, // perspective focal length in pixels
  cameraBack: 46, // chase camera distance behind the plane, world units
  cameraUp: 13, // chase camera height above the plane, world units
  far: 9000, // nothing beyond this is drawn
};

export const FLIGHT = {
  maxSpeed: 210, // knots-ish, shown on the speed tape
  stallSpeed: 52,
  rotateSpeed: 78, // speed at which the nose can lift off the runway
  maxPitch: 0.52, // radians
  maxRoll: 1.05, // radians
  turnRate: 0.62, // heading change per second at full bank
  climbRate: 46, // world units of altitude per second at full pitch/speed
  gravitySink: 9,
  throttleStep: 0.55, // throttle change per second while a key is held
  ringRadius: 85, // world units; passing this close to a ring centre counts
  groundLevel: 0,
};

export const PALETTE = {
  skyTop: "#2e5f9e",
  skyMid: "#79aede",
  skyLow: "#f6c98b",
  skyGlow: "#ffe3ae",
  sunCore: "#fff3cf",
  sunHalo: "rgba(255, 205, 120, 0.55)",
  seaDeep: "#1d5f86",
  seaLight: "#3d93b8",
  sand: "#e8d29a",
  fieldA: "#7fae4e",
  fieldB: "#a9bf57",
  fieldC: "#d9b95c",
  fieldD: "#5d9248",
  fieldE: "#c98f4e",
  river: "#4fa8c9",
  riverBank: "#8fbf7a",
  road: "#8d8578",
  runway: "#3c4148",
  runwayEdge: "#f2f4f6",
  townRoof: "#b45a41",
  townRoofB: "#8f4a3a",
  townWall: "#e8dcc4",
  mountain: "#5d6f8c",
  mountainShade: "#46587a",
  snow: "#f4f8ff",
  tree: "#2f6b3a",
  treeLight: "#47854c",
  lantern: "#ffb347",
  lanternHot: "#ffd166",
  ringNext: "#ffd166",
  ringWaiting: "rgba(255, 209, 102, 0.45)",
  ringDone: "rgba(120, 230, 170, 0.55)",
  hudPanel: "rgba(10, 22, 40, 0.62)",
  hudEdge: "rgba(160, 205, 255, 0.55)",
  hudText: "#eef6ff",
  hudDim: "#a9c6e8",
  hudAccent: "#ffd166",
  hudGood: "#7be3a8",
  hudBad: "#ff7a6b",
  planeBody: "#e4572e",
  planeBodyShade: "#b93e1f",
  planeCream: "#fdf3e0",
  planeWing: "#f6e7c8",
  planeWingShade: "#d9c49a",
  canopy: "#9fd8ef",
};

// Mulberry32: tiny deterministic PRNG. The same seed always scatters the
// same trees, houses and clouds, so screenshots are reproducible.
export function makeRng(seed) {
  let state = (seed >>> 0) || 1;
  return function next() {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function clamp(value, lo, hi) {
  return value < lo ? lo : value > hi ? hi : value;
}

export function lerp(a, b, t) {
  return a + (b - a) * t;
}

// Shortest signed difference between two headings, in radians.
export function angleDelta(a, b) {
  let d = (a - b) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
}

export function formatTime(seconds) {
  const total = Math.max(0, Math.floor(seconds));
  const minutes = Math.floor(total / 60);
  const rest = total % 60;
  return `${minutes}:${String(rest).padStart(2, "0")}`;
}

export function headingDegrees(heading) {
  const deg = Math.round(((heading * 180) / Math.PI) % 360);
  return (deg + 360) % 360;
}
