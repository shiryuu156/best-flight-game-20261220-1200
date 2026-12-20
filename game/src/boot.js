// Boot: wires the canvas, the input, the sound and the loop together. URL params:
//   ?seed=N        the course seed (default 7, the screenshots' seed)
//   ?shot=title|flight|runway|complete   a staged, frozen screenshot scene
//   ?auto=1        autopilot flies the whole mission (playtest / demo); writes
//                  the result into #auto-result and document.title when it ends
// The loop runs on requestAnimationFrame with a clamped delta so a tab that was
// hidden cannot jump the plane across the map in one step.
import { buildCourse } from './course.js';
import { newPlane, stepPlane, stepRollout, autopilot } from './flight.js';
import { render } from './paint.js';
import { makeSound } from './sound.js';
import { makeInput } from './keys.js';
import { applyShot } from './scenes.js';

const params = new URLSearchParams(location.search);
const seed = Number(params.get('seed') || 7) || 7;
const auto = params.get('auto') === '1';
const shot = params.get('shot') || '';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const W = canvas.width;
const H = canvas.height;

const course = buildCourse(seed);
const plane = newPlane();
const input = makeInput(canvas);
const sound = makeSound();

// Any script error is surfaced in the DOM so a headless playtest can see it.
window.addEventListener('error', (e) => {
  const el = document.getElementById('err');
  if (el) el.textContent = `ERROR: ${e.message} @ ${e.filename}:${e.lineno}`;
  document.title = `ERROR: ${e.message}`;
});

if (shot) {
  if (!applyShot(plane, course, shot)) {
    document.getElementById('err').textContent = `ERROR: unknown shot ${shot}`;
  }
} else if (auto) {
  plane.state = 'flying';
}

let last = performance.now();
let simTime = 0;

function frame(now) {
  const dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000));
  last = now;
  simTime += dt;

  // Edge-triggered keys.
  if (input.wasPressed('Enter')) {
    sound.unlock();
    if (plane.state === 'title') plane.state = 'flying';
  }
  if (input.wasPressed('p') || input.wasPressed('P')) {
    if (plane.state === 'flying') plane.state = 'paused';
    else if (plane.state === 'paused') plane.state = 'flying';
  }
  if (input.wasPressed('m') || input.wasPressed('M')) sound.toggleMute();
  if (input.wasPressed('r') || input.wasPressed('R')) {
    const fresh = newPlane();
    Object.assign(plane, fresh, { state: 'flying' });
    for (const r of course.rings) r.passed = false;
  }
  if (input.wasPressed(' ')) {
    sound.unlock();
    if (plane.state === 'title') plane.state = 'flying';
  }

  // Step the sim unless a staged scene froze it.
  if (!plane.frozen) {
    if (plane.state === 'flying') {
      const ctl = auto
        ? autopilot(plane, course)
        : { bank: input.bank(), pitch: input.pitch(), throttle: input.throttle() };
      const ev = stepPlane(plane, course, ctl, dt);
      if (ev === 'ring') sound.ring();
      if (ev === 'crash') sound.thud();
      if (ev === 'touchdown') sound.fanfare();
    } else if (plane.state === 'landed') {
      const ev = stepRollout(plane, course, dt);
      if (ev === 'complete') sound.fanfare();
    }
  }

  sound.update(plane.throttle, plane.speedKt, plane.state === 'flying');
  render(ctx, W, H, plane, course, simTime);

  // Autopilot playtest report: written once, when the mission ends.
  if (auto && !window.__autoReported && (plane.state === 'complete' || plane.state === 'crashed')) {
    window.__autoReported = true;
    const report = [
      `state=${plane.state}`,
      `score=${plane.score}`,
      `rings=${plane.ringsDone}/${course.rings.length}`,
      `time=${plane.time.toFixed(1)}`,
      `x=${Math.round(plane.x)}`,
      `crash=${plane.crashReason || 'none'}`,
      `timeBonus=${plane.timeBonus}`,
    ].join(' ');
    document.getElementById('auto-result').textContent = report;
    document.title = report;
  }

  input.endFrame();
  requestAnimationFrame(frame);
}

requestAnimationFrame(frame);
