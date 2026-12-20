// Staged screenshot scenes: ?shot=title|flight|runway|complete freezes the game in
// a posed state so each screenshot is a real render of the game's own code, not a
// mock-up. The sim is paused in every scene, so the frame is stable for the
// headless capture; the plane, rings and HUD are exactly what a player sees.
import { newPlane } from './flight.js';

// Pose the plane for a named scene; returns true when the scene was applied.
export function applyShot(p, course, name) {
  const ring = (i) => course.rings[i];
  if (name === 'title') {
    // Over the open sea west of island 1, the island and ring 1 ahead.
    Object.assign(p, newPlane(), {
      state: 'title',
      x: -450,
      z: 0,
      alt: 115,
      heading: 0.05,
      speedKt: 72,
      throttle: 0.62,
    });
    return true;
  }
  if (name === 'flight') {
    // Mid-course, closing on ring 3 with two rings already flown.
    ring(0).passed = true;
    ring(1).passed = true;
    Object.assign(p, newPlane(), {
      state: 'flying',
      x: ring(2).x - 420,
      z: ring(2).z * 0.4,
      alt: 118,
      heading: Math.atan2(ring(2).z - ring(2).z * 0.4, 420),
      pitch: 0.02,
      roll: -0.12,
      speedKt: 78,
      throttle: 0.74,
      ringsDone: 2,
      score: 200,
      time: 64,
      message: 'RING 2 / 8  +100',
      messageAt: 64,
    });
    p.state = 'flying';
    p.frozen = true; // frozen: the HUD stays live but the sim does not advance
    return true;
  }
  if (name === 'runway') {
    // All rings flown, on final: lined up, low over the water, strip ahead.
    for (const r of course.rings) r.passed = true;
    Object.assign(p, newPlane(), {
      state: 'flying',
      x: course.runway.x0 - 260,
      z: 14,
      alt: 40,
      heading: 0,
      pitch: -0.06,
      roll: 0.02,
      speedKt: 68,
      throttle: 0.5,
      ringsDone: 8,
      score: 800,
      time: 168,
      message: 'ALL RINGS FLOWN — FOLLOW THE GOLD BEACON TO THE STRIP',
      messageAt: 168,
    });
    p.frozen = true;
    return true;
  }
  if (name === 'complete') {
    // Delivered: stopped on the strip, score breakdown on screen.
    for (const r of course.rings) r.passed = true;
    Object.assign(p, newPlane(), {
      state: 'complete',
      x: course.runway.x0 + 260,
      z: 0,
      alt: course.runway.elev + 1.2,
      heading: 0,
      speedKt: 0,
      throttle: 0,
      ringsDone: 8,
      score: 800 + 200 + 132,
      time: 168,
      timeBonus: 132,
    });
    p.frozen = true;
    return true;
  }
  return false;
}
