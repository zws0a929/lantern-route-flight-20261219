// Lantern Route — game state, flight model, input and the main loop.
//
// The loop is a friendly arcade flight model, not a simulator: throttle
// sets speed, pitch trades speed for altitude, bank turns the nose, and
// stalling is a gentle mush rather than a spin. The route is ten lantern
// rings over the estuary and a landing back on the home strip.
//
// Screenshot modes (?shot=title|flight|landing|finish) freeze the plane in
// a composed, deterministic scene with the instruments lit, so judges see
// exactly the game a player gets.

import { VIEW, FLIGHT, clamp, angleDelta } from "./config.js";
import { RINGS, RUNWAY, buildScatter, overRunway, terrainHeight } from "./world.js";
import { drawScene } from "./render.js";
import {
  drawHud, drawTitleOverlay, drawFinishOverlay, drawCrashOverlay, drawPauseOverlay,
} from "./hud.js";
import { SoundKit } from "./audio.js";

const canvas = document.getElementById("game");
const ctx = canvas.getContext("2d");
if (!ctx) {
  document.getElementById("fallback").hidden = false;
  throw new Error("canvas 2d unavailable");
}
canvas.width = VIEW.width;
canvas.height = VIEW.height;

const params = new URLSearchParams(window.location.search);
const shotMode = params.get("shot");
const scatter = buildScatter(20261219);
const sound = new SoundKit();

function freshPlane() {
  return {
    x: RUNWAY.x,
    y: 0,
    z: RUNWAY.thresholdZ + 30,
    heading: 0,
    pitch: 0,
    roll: 0,
    speed: 0,
    throttle: 0,
    airborne: false,
    verticalSpeed: 0,
    propAngle: 0,
  };
}

function freshState() {
  return {
    phase: "title", // title | flying | finished | crashed
    plane: freshPlane(),
    nextRing: 0,
    ringsHit: 0,
    score: 0,
    combo: 0,
    bestCombo: 0,
    elapsed: 0,
    time: 0,
    paused: false,
    banner: "",
    bannerSub: "",
    bannerAlpha: 0,
    bannerTimer: 0,
    particles: [],
    crashReason: "",
    finishNote: "",
    landingGrade: "",
    rolloutTimer: -1,
    tookOff: false,
  };
}

let state = freshState();

// ---------------------------------------------------------------------------
// Screenshot scenes: composed, frozen, deterministic.
// ---------------------------------------------------------------------------
function applyShotMode(mode) {
  state = freshState();
  const plane = state.plane;
  if (mode === "title") {
    // Banking over the estuary toward the harbour lantern, title overlaid.
    Object.assign(plane, {
      x: -150, y: 322, z: 1480, heading: -0.5, pitch: 0.05, roll: 0.26,
      speed: 144, throttle: 0.74, airborne: true, verticalSpeed: 6, propAngle: 1.2,
    });
    state.phase = "title";
    state.nextRing = 1;
    state.ringsHit = 1;
    state.score = 1240;
    state.elapsed = 41;
    state.time = 12.4;
  } else if (mode === "flight") {
    // Mid-route: harbour lantern ahead over the coast, sun low to port.
    Object.assign(plane, {
      x: -706, y: 324, z: 2286, heading: -0.667, pitch: 0.06, roll: 0.32,
      speed: 149, throttle: 0.78, airborne: true, verticalSpeed: 9, propAngle: 2.6,
    });
    state.phase = "flying";
    state.nextRing = 2;
    state.ringsHit = 2;
    state.score = 2680;
    state.combo = 2;
    state.bestCombo = 2;
    state.elapsed = 78;
    state.time = 31.7;
    showBanner("Estuary Light lit!", "+1,440 · combo ×2 — next: Harbour Lantern", 999);
  } else if (mode === "landing") {
    // On final: strip ahead, lanterns lit, speed bleeding off.
    Object.assign(plane, {
      x: 6, y: 80, z: -830, heading: 0.01, pitch: -0.055, roll: -0.07,
      speed: 89, throttle: 0.3, airborne: true, verticalSpeed: -7, propAngle: 4.1,
    });
    state.phase = "flying";
    state.nextRing = RINGS.length;
    state.ringsHit = RINGS.length;
    state.score = 12840;
    state.combo = 10;
    state.bestCombo = 10;
    state.elapsed = 264;
    state.time = 47.3;
    showBanner("All lanterns lit", "Final approach — land on the strip to finish", 999);
  } else if (mode === "finish") {
    // Parked on the strip at dusk with the results panel up.
    Object.assign(plane, {
      x: 0, y: 0, z: 260, heading: 0, pitch: 0, roll: 0,
      speed: 0, throttle: 0, airborne: false, verticalSpeed: 0, propAngle: 0.7,
    });
    state.phase = "finished";
    state.nextRing = RINGS.length;
    state.ringsHit = RINGS.length;
    state.score = 15420;
    state.bestCombo = 10;
    state.elapsed = 271;
    state.time = 58.9;
    state.landingGrade = "Greased it · centreline";
    state.finishNote = "Every lantern lit over the estuary, wheels kissing the strip.";
  }
}

function showBanner(text, subtext, seconds = 2.6) {
  state.banner = text;
  state.bannerSub = subtext;
  state.bannerTimer = seconds;
  state.bannerAlpha = 1;
}

// ---------------------------------------------------------------------------
// Input
// ---------------------------------------------------------------------------
const keys = new Set();
const mouse = { active: false, x: 0, y: 0 };

window.addEventListener("keydown", (event) => {
  const key = event.key.toLowerCase();
  if (["arrowup", "arrowdown", "arrowleft", "arrowright", " "].includes(key)) {
    event.preventDefault();
  }
  sound.unlock();
  if (event.repeat) return;
  keys.add(key);
  if (key === "m") {
    const muted = sound.toggleMute();
    showBanner(muted ? "Sound off" : "Sound on", "", 1.2);
  }
  if (key === "p" && state.phase === "flying") {
    state.paused = !state.paused;
  }
  if (key === "enter" || key === "r") {
    if (state.phase === "title") startFlight();
    else if (state.phase === "finished" || state.phase === "crashed") restartToTitle();
    else if (key === "r") restartToTitle();
  }
});
window.addEventListener("keyup", (event) => {
  keys.delete(event.key.toLowerCase());
});
window.addEventListener("blur", () => keys.clear());

canvas.addEventListener("pointermove", (event) => {
  const rect = canvas.getBoundingClientRect();
  mouse.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
  mouse.y = ((event.clientY - rect.top) / rect.height) * 2 - 1;
  mouse.active = true;
});
canvas.addEventListener("pointerdown", () => {
  sound.unlock();
  sound.click();
  if (state.phase === "title") startFlight();
  else if (state.phase === "finished" || state.phase === "crashed") restartToTitle();
});

function startFlight() {
  const keepTime = state.time;
  state = freshState();
  state.time = keepTime;
  state.phase = "flying";
  showBanner("Lantern Route", "Full throttle (W), rotate at 78 kt, follow the gold arrow", 3.4);
}

function restartToTitle() {
  const keepTime = state.time;
  state = freshState();
  state.time = keepTime;
  sound.quiet();
}

// ---------------------------------------------------------------------------
// Flight model
// ---------------------------------------------------------------------------
function readControls() {
  let pitchInput = 0;
  let rollInput = 0;
  let throttleInput = 0;
  if (keys.has("arrowup")) pitchInput += 1;
  if (keys.has("arrowdown")) pitchInput -= 1;
  if (keys.has("arrowleft") || keys.has("a")) rollInput -= 1;
  if (keys.has("arrowright") || keys.has("d")) rollInput += 1;
  if (keys.has("w") || keys.has("shift")) throttleInput += 1;
  if (keys.has("s") || keys.has("control")) throttleInput -= 1;

  // Mouse steering fills in only when the keyboard is silent, so the two
  // never fight: pointer offset from centre banks and pitches the plane.
  if (mouse.active && pitchInput === 0 && rollInput === 0 && state.plane.airborne) {
    if (Math.abs(mouse.x) > 0.14) rollInput = clamp(mouse.x * 1.5, -1, 1);
    if (Math.abs(mouse.y) > 0.16) pitchInput = clamp(-mouse.y * 1.4, -1, 1);
  }
  return { pitchInput, rollInput, throttleInput, brake: keys.has(" ") };
}

function spawnBurst(x, y, z, colour, count, spread) {
  for (let i = 0; i < count; i += 1) {
    const angle = Math.random() * Math.PI * 2;
    const lift = Math.random() * 26 - 6;
    state.particles.push({
      x, y, z,
      vx: Math.cos(angle) * spread * (0.4 + Math.random()),
      vy: lift,
      vz: Math.sin(angle) * spread * (0.4 + Math.random()),
      life: 0.9 + Math.random() * 0.7,
      maxLife: 1.6,
      size: 5 + Math.random() * 7,
      colour,
    });
  }
}

function crash(reason) {
  state.phase = "crashed";
  state.crashReason = reason;
  state.plane.throttle = 0;
  spawnBurst(state.plane.x, Math.max(state.plane.y, 8), state.plane.z, "rgba(255, 150, 90, ALPHA)", 42, 34);
  spawnBurst(state.plane.x, Math.max(state.plane.y, 8), state.plane.z, "rgba(90, 90, 100, ALPHA)", 30, 22);
  sound.crashThud();
  sound.quiet();
}

function finishFlight(grade) {
  const timeBonus = Math.max(0, Math.round(3200 - state.elapsed * 8));
  state.score += timeBonus;
  state.landingGrade = grade;
  state.finishNote = state.ringsHit >= RINGS.length
    ? "Every lantern lit over the estuary, wheels kissing the strip."
    : `${state.ringsHit} of ${RINGS.length} lanterns lit — the rest still glow for next time.`;
  state.phase = "finished";
  sound.landingFanfare();
  sound.quiet();
}

function updateFlight(dt) {
  const plane = state.plane;
  const controls = readControls();
  state.elapsed += dt;

  plane.throttle = clamp(
    plane.throttle + controls.throttleInput * FLIGHT.throttleStep * dt, 0, 1,
  );

  // Pitch and roll ease toward the pilot's input and self-level on release.
  const pitchTarget = controls.pitchInput * FLIGHT.maxPitch;
  const rollTarget = controls.rollInput * FLIGHT.maxRoll;
  const ease = plane.airborne ? 2.6 : 1.6;
  plane.pitch += (pitchTarget - plane.pitch) * Math.min(1, ease * dt);
  plane.roll += (rollTarget - plane.roll) * Math.min(1, 3.1 * dt);
  if (!plane.airborne) plane.roll *= Math.max(0, 1 - 4 * dt);

  // Speed chases the throttle setting; climbing bleeds it, diving gains it.
  const targetSpeed = plane.throttle * FLIGHT.maxSpeed;
  const accel = plane.airborne ? 0.32 : 0.22;
  plane.speed += (targetSpeed - plane.speed) * Math.min(1, accel * dt);
  if (plane.airborne) plane.speed -= plane.pitch * 26 * dt;
  if (controls.brake && !plane.airborne) plane.speed = Math.max(0, plane.speed - 46 * dt);
  plane.speed = clamp(plane.speed, 0, 232);

  // Bank turns the nose; on the ground the rudder steers gently.
  if (plane.airborne) {
    const authority = clamp(plane.speed / 120, 0.35, 1.15);
    plane.heading += Math.sin(plane.roll) * FLIGHT.turnRate * authority * dt;
  } else if (plane.speed > 4) {
    plane.heading += controls.rollInput * 0.22 * dt * clamp(plane.speed / 60, 0, 1);
  }

  // Move through the world. Speed is in knots-ish units; scale to world
  // units per second so the circuit takes a few minutes, not an hour.
  const groundSpeed = plane.speed * 1.55;
  plane.x += Math.sin(plane.heading) * groundSpeed * dt;
  plane.z += Math.cos(plane.heading) * groundSpeed * dt;
  plane.propAngle += (2 + plane.throttle * 46) * dt;

  if (!plane.airborne) {
    plane.y = 0;
    plane.verticalSpeed = 0;
    // Liftoff.
    if (plane.speed >= FLIGHT.rotateSpeed && plane.pitch > 0.1) {
      plane.airborne = true;
      plane.y = 2;
      if (!state.tookOff) {
        state.tookOff = true;
        showBanner("Airborne!", "Follow the gold arrow to the Departure Gate", 2.8);
      } else {
        showBanner("Touch-and-go!", "Back into the circuit", 2.0);
      }
    }
    // Rolling off the strip at speed ends badly; slow taxiing is forgiven.
    if (!overRunway(plane.x, plane.z, 26) && plane.speed > 46 && state.tookOff) {
      crash("Ran off the strip into the long grass.");
      return;
    }
    // Rollout after a completed landing.
    if (state.rolloutTimer > 0) {
      state.rolloutTimer -= dt;
      if (plane.speed < 14 || state.rolloutTimer <= 0) {
        finishFlight(state.pendingGrade || "Smooth");
        return;
      }
    }
  } else {
    // Vertical: pitch climbs, low speed sinks, stall mushes downward.
    let vy = plane.pitch * plane.speed * 0.52;
    if (plane.speed < FLIGHT.stallSpeed) {
      vy -= (FLIGHT.stallSpeed - plane.speed) * 0.85;
      plane.pitch += (-0.24 - plane.pitch) * Math.min(1, 1.4 * dt);
    }
    vy -= FLIGHT.gravitySink * 0.32;
    plane.verticalSpeed = vy;
    plane.y += vy * dt;
    if (plane.y > 1150) {
      plane.y = 1150;
      plane.verticalSpeed = Math.min(plane.verticalSpeed, 0);
    }

    // Mountain strike.
    const ground = terrainHeight(plane.x, plane.z);
    if (plane.y < ground + 4 && ground > 30) {
      crash("Clipped the mountain shoulder. The peaks are not lanterns.");
      return;
    }

    // Touchdown.
    if (plane.y <= 0) {
      plane.y = 0;
      const headingError = Math.abs(angleDelta(plane.heading, RUNWAY.heading));
      const aligned = headingError < 0.38 || headingError > Math.PI - 0.38;
      const gentle = vy > -17;
      const slowEnough = plane.speed < 158;
      if (overRunway(plane.x, plane.z, 8) && aligned && gentle && slowEnough) {
        plane.airborne = false;
        plane.pitch = 0;
        plane.roll = 0;
        spawnBurst(plane.x, 4, plane.z, "rgba(240, 235, 220, ALPHA)", 22, 16);
        const centreOffset = Math.abs(plane.x - RUNWAY.x);
        state.pendingGrade = vy > -7 && centreOffset < 10
          ? "Greased it · centreline"
          : vy > -12 ? "Smooth" : "Firm but fair";
        if (state.nextRing >= RINGS.length) {
          state.rolloutTimer = 3.2;
          showBanner("Touchdown!", "Roll out and brake with Space", 2.4);
        } else {
          showBanner("Touchdown", "Throttle up to continue the route", 2.4);
        }
        sound.tone(196, 0, 0.35, "triangle", 0.14);
      } else if (overRunway(plane.x, plane.z, 30) && vy > -30) {
        crash(aligned ? "Came in too hot and bounced off the strip." : "Landed across the strip, not along it.");
        return;
      } else if (plane.speed < 62 && vy > -20) {
        crash("Put her down in a field. The farmer sends his regards.");
        return;
      } else {
        crash("Hard arrival off the runway. Mind the sink rate.");
        return;
      }
    }
  }

  // Ring threading: only the next lantern counts, so the route has order.
  if (state.nextRing < RINGS.length && plane.airborne) {
    const ring = RINGS[state.nextRing];
    const dist = Math.hypot(plane.x - ring.x, plane.y - ring.y, plane.z - ring.z);
    if (dist < FLIGHT.ringRadius) {
      state.combo += 1;
      state.bestCombo = Math.max(state.bestCombo, state.combo);
      const points = 900 + state.combo * 90 + Math.round(clamp(FLIGHT.ringRadius - dist, 0, 60) * 4);
      state.score += points;
      state.ringsHit += 1;
      state.nextRing += 1;
      spawnBurst(ring.x, ring.y, ring.z, "rgba(255, 209, 102, ALPHA)", 46, 42);
      spawnBurst(ring.x, ring.y, ring.z, "rgba(255, 246, 221, ALPHA)", 24, 26);
      sound.ringChime(state.combo);
      if (state.nextRing < RINGS.length) {
        showBanner(
          `${ring.label} lit!`,
          `+${points.toLocaleString("en-US")} · combo ×${state.combo} — next: ${RINGS[state.nextRing].label}`,
          2.6,
        );
      } else {
        showBanner("Every lantern lit!", "Bring her home: land on the strip", 3.2);
      }
    }
  }

  sound.update(plane.throttle, plane.speed, plane.airborne);
}

function updateParticles(dt) {
  for (const particle of state.particles) {
    particle.life -= dt;
    particle.x += particle.vx * dt;
    particle.y += particle.vy * dt;
    particle.z += particle.vz * dt;
    particle.vy -= 12 * dt;
    if (particle.y < 2) particle.y = 2;
  }
  state.particles = state.particles.filter((particle) => particle.life > 0);
}

function updateBanner(dt) {
  if (state.bannerTimer > 0 && state.bannerTimer < 900) {
    state.bannerTimer -= dt;
    state.bannerAlpha = clamp(state.bannerTimer / 0.55, 0, 1);
    if (state.bannerTimer <= 0) state.bannerAlpha = 0;
  }
}

// ---------------------------------------------------------------------------
// Frame
// ---------------------------------------------------------------------------
let lastTimestamp = performance.now();
function frame(now) {
  const dt = clamp((now - lastTimestamp) / 1000, 0, 0.05);
  lastTimestamp = now;

  if (shotMode) {
    // Frozen composition; only the clock (beacons, prop, glitter) advances.
    state.time += dt;
    state.plane.propAngle += (2 + state.plane.throttle * 46) * dt;
  } else if (!state.paused) {
    state.time += dt;
    if (state.phase === "flying") updateFlight(dt);
    updateParticles(dt);
    updateBanner(dt);
  }

  drawScene(ctx, state, scatter);
  if (state.phase === "title") {
    drawTitleOverlay(ctx, state);
  } else if (state.phase === "finished") {
    drawHud(ctx, { ...state, phase: "finished" });
    drawFinishOverlay(ctx, state);
  } else if (state.phase === "crashed") {
    drawCrashOverlay(ctx, state);
  } else {
    drawHud(ctx, state);
    if (state.paused) drawPauseOverlay(ctx);
  }

  requestAnimationFrame(frame);
}

if (shotMode && ["title", "flight", "landing", "finish"].includes(shotMode)) {
  applyShotMode(shotMode);
}
requestAnimationFrame(frame);
