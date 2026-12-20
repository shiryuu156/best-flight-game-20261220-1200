// Flight model for the mail plane: a light single-prop bush plane. Speeds are in
// knots (what the HUD shows), distances in metres, angles in radians. The model is
// deliberately simple — bank to turn, pitch to climb or sink, throttle for speed —
// with a stall that makes slow flight sink, so a landing has to be low and slow
// and level, and a ditch in the sea or a hillside ends the run.
import { clamp } from './rng.js';

export const KT = 0.514444; // one knot in m/s
export const G = 9.81;
export const STALL_KT = 46; // below this the wing stops flying and the plane sinks
export const MAX_LAND_KT = 80; // touchdown faster than this is a crash, not a landing
export const RING_POINTS = 100;
export const LANDING_POINTS = 200;

export function newPlane() {
  return {
    state: 'title', // title | flying | paused | crashed | landed | complete
    x: 0,
    z: 0,
    alt: 120, // metres above the sea
    heading: 0, // radians, 0 = east along the course
    pitch: 0,
    roll: 0,
    speedKt: 70,
    throttle: 0.62,
    fuel: 1,
    vs: 0, // vertical speed, m/s
    time: 0, // seconds since takeoff
    score: 0,
    ringsDone: 0,
    crashReason: '',
    landSpeedKt: 0,
    landVs: 0,
    timeBonus: 0,
    message: '',
    messageAt: 0,
  };
}

// One physics step. `ctl` is { bank: -1..1, pitch: -1..1, throttle: -1|0|1 } from
// the keyboard/mouse or the autopilot. Returns an event string when something
// notable happened this step ('ring', 'touchdown', 'crash', 'complete', '').
export function stepPlane(p, course, ctl, dt) {
  if (p.state !== 'flying') return '';
  p.time += dt;

  // Throttle: shift up, ctrl down, eased toward its target.
  p.throttle = clamp(p.throttle + ctl.throttle * dt * 0.55, 0, 1);
  if (p.fuel <= 0) p.throttle = 0;
  p.fuel = Math.max(0, p.fuel - dt * (0.00012 + p.throttle * 0.00016));

  // Roll toward the commanded bank (max ~52 deg), then turn at the coordinated rate.
  const targetRoll = ctl.bank * 0.9;
  p.roll += clamp(targetRoll - p.roll, -2.4 * dt, 2.4 * dt);
  const speedMs = Math.max(8, p.speedKt * KT);
  p.heading += (G * Math.tan(p.roll) / speedMs) * dt;

  // Pitch toward the commanded climb/descent (max ~20 deg).
  const targetPitch = ctl.pitch * 0.34;
  p.pitch += clamp(targetPitch - p.pitch, -1.4 * dt, 1.4 * dt);

  // Speed chases the throttle setting; drag grows with the square of speed.
  const targetSpeed = 38 + p.throttle * 96;
  p.speedKt += clamp(targetSpeed - p.speedKt, -26 * dt, 14 * dt);

  // Vertical speed from pitch, minus the stall sink when slow.
  let vs = Math.sin(p.pitch) * speedMs;
  if (p.speedKt < STALL_KT) vs -= (STALL_KT - p.speedKt) * 0.55;
  p.vs += clamp(vs - p.vs, -6 * dt, 6 * dt);
  p.alt += p.vs * dt;

  // Advance along the heading.
  const prevX = p.x;
  p.x += Math.cos(p.heading) * speedMs * dt;
  p.z += Math.sin(p.heading) * speedMs * dt;

  // Rings: crossing a ring's plane inside its circle collects it.
  for (const ring of course.rings) {
    if (ring.passed) continue;
    if (prevX < ring.x && p.x >= ring.x) {
      const dz = p.z - ring.z;
      const dy = p.alt - ring.y;
      if (dz * dz + dy * dy < ring.r * ring.r) {
        ring.passed = true;
        p.ringsDone++;
        p.score += RING_POINTS;
        p.message = `RING ${p.ringsDone} / ${course.rings.length}  +${RING_POINTS}`;
        p.messageAt = p.time;
        return 'ring';
      }
    }
  }

  // The ground: sea, hillside or the coral strip.
  const ground = course.heightAt(p.x, p.z);
  const rw = course.runway;
  const onStrip =
    p.x > rw.x0 && p.x < rw.x1 && Math.abs(p.z - rw.z) < rw.halfWidth;
  if (p.alt <= ground + 1.2) {
    if (onStrip && Math.abs(p.alt - rw.elev) < 4) {
      return tryTouchdown(p, course);
    }
    p.state = 'crashed';
    p.crashReason =
      ground < 2 ? 'Ditched in the lagoon' : 'Flew into the hillside';
    return 'crash';
  }
  // Below the sea with no ground under the wheels (should not happen: heightAt
  // is 0 over water, so the check above catches it) — kept as a backstop.
  if (p.alt <= 0.5) {
    p.state = 'crashed';
    p.crashReason = 'Ditched in the lagoon';
    return 'crash';
  }
  return '';
}

// Touchdown on the strip: gentle, slow and level lands; anything else wrecks it.
function tryTouchdown(p, course) {
  const rw = course.runway;
  p.landSpeedKt = p.speedKt;
  p.landVs = p.vs;
  if (p.speedKt > MAX_LAND_KT) {
    p.state = 'crashed';
    p.crashReason = `Too fast to land — ${Math.round(p.speedKt)} kt on the strip`;
    return 'crash';
  }
  if (Math.abs(p.roll) > 0.26) {
    p.state = 'crashed';
    p.crashReason = 'Wing strike — wings were not level';
    return 'crash';
  }
  if (p.vs < -6) {
    p.state = 'crashed';
    p.crashReason = 'Slammed into the strip — came down too hard';
    return 'crash';
  }
  p.state = 'landed';
  p.alt = rw.elev + 1.2;
  p.pitch = 0;
  p.roll = 0;
  p.message = 'TOUCHDOWN';
  p.messageAt = p.time;
  return 'touchdown';
}

// Rollout after touchdown: the plane brakes along the strip, then the run ends.
export function stepRollout(p, course, dt) {
  if (p.state !== 'landed') return '';
  p.time += dt;
  p.speedKt = Math.max(0, p.speedKt - 22 * dt);
  p.x += p.speedKt * KT * dt;
  if (p.speedKt <= 8) {
    p.state = 'complete';
    p.timeBonus = Math.max(0, Math.round(300 - p.time));
    p.score += LANDING_POINTS + p.timeBonus;
    return 'complete';
  }
  return '';
}

// The next thing to fly at: the nearest unflown ring, else a point far past the
// far end of the strip, so the final runs straight down the centreline instead
// of circling a point just short of the threshold.
export function nextTarget(p, course) {
  for (const ring of course.rings) {
    if (!ring.passed) return { x: ring.x, z: ring.z, y: ring.y, kind: 'ring' };
  }
  return {
    x: course.runway.x1 + 600,
    z: course.runway.z,
    y: course.runway.elev + 8,
    kind: 'runway',
  };
}

// Autopilot: flies the course hands-off for the ?auto=1 playtest (and as a demo).
// Steers for the target, holds its altitude, eases off the throttle on final.
export function autopilot(p, course) {
  const t = nextTarget(p, course);
  const dx = t.x - p.x;
  const dz = t.z - p.z;
  // Steer for the target — except on final, where the plane flies the strip's
  // centreline instead of chasing a point: the wanted heading points back
  // toward the line, harder the further off it the plane is (300 m lookahead),
  // so the approach converges instead of weaving across it.
  let bank;
  if (t.kind === 'runway') {
    const cross = p.z - course.runway.z;
    const wantHeading = Math.atan2(-cross, 300);
    let err = wantHeading - p.heading;
    while (err > Math.PI) err -= Math.PI * 2;
    while (err < -Math.PI) err += Math.PI * 2;
    bank = clamp(err * 1.6, -1, 1);
  } else {
    const wantHeading = Math.atan2(dz, dx);
    let err = wantHeading - p.heading;
    while (err > Math.PI) err -= Math.PI * 2;
    while (err < -Math.PI) err += Math.PI * 2;
    bank = clamp(err * 1.6, -1, 1);
  }

  // On final, hold 100 m until 600 m out, then ride a steady slope down to a
  // touchdown point 150 m past the threshold: the slope keeps descending past
  // it, so the wheels meet the strip instead of floating over it at 20 m.
  let wantAlt = t.y;
  if (t.kind === 'runway') {
    const dist = Math.max(0, course.runway.x0 - p.x);
    const toTouchdown = Math.max(0, course.runway.x0 + 150 - p.x);
    wantAlt = dist > 600 ? 100 : course.runway.elev + 1 + toTouchdown * 0.1;
  }
  // Altitude by vertical speed, not by pitch directly: ask for the climb or
  // sink rate that closes the height error, then the pitch that gives it at
  // this speed. A plain pitch proportional law lags a moving target by tens of
  // metres at 60 kt and floats the plane over the strip instead of landing it.
  const pitchFor = (target) => {
    const speedMs = Math.max(8, p.speedKt * KT);
    const wantVs = clamp((target - p.alt) * 0.6, -9, 5);
    return clamp(Math.asin(clamp(wantVs / speedMs, -0.6, 0.6)) / 0.34, -1, 1);
  };
  const pitch = pitchFor(wantAlt);

  // Terrain ahead: never fly into a hill between rings. Look 350 m ahead and
  // stay 45 m above whatever is there — but not on short final, where the strip
  // itself is the ground and the slope above is the way down.
  const aheadX = p.x + Math.cos(p.heading) * 350;
  const aheadZ = p.z + Math.sin(p.heading) * 350;
  const groundAhead = course.heightAt(aheadX, aheadZ);
  const onShortFinal = t.kind === 'runway' && course.runway.x0 - p.x < 400;
  if (!onShortFinal) {
    const floor = groundAhead + 45;
    if (floor > wantAlt) {
      // Climb for the hill instead of holding the ring's height.
      return {
        bank,
        pitch: pitchFor(floor),
        throttle: p.throttle < 0.7 ? 1 : 0,
      };
    }
  }

  // Cruise at 0.72 between rings; on final ease to 0.42 (~78 kt) and to 0.25
  // inside 150 m, so the touchdown comes in near 65 kt — under the 80 kt limit
  // and well above the 46 kt stall.
  let cruise = t.kind === 'runway' ? 0.42 : 0.72;
  if (t.kind === 'runway' && course.runway.x0 - p.x < 150) cruise = 0.25;
  let throttle = 0;
  if (p.throttle < cruise - 0.02) throttle = 1;
  else if (p.throttle > cruise + 0.02) throttle = -1;
  return { bank, pitch, throttle };
}
