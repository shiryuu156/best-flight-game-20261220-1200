// The course: a dawn archipelago the mail plane crosses from west to east. The
// world is a heightfield over the sea — a chain of islands (gaussian bumps) with
// beaches, grass and palm-topped hills — plus 8 mail rings and a coral airstrip
// on the last island. Everything derives from the seed, so ?seed=N rebuilds the
// same course; the default seed is the one the screenshots use.
import { makeRng, range, valueNoise, clamp } from './rng.js';

export const COURSE = {
  length: 9200, // metres of course, start to runway far end
  width: 1400, // lateral spread the scenery covers
  ringRadius: 26, // metres, the mail rings' radius
  ringCount: 8,
};

export function buildCourse(seed) {
  const rng = makeRng(seed);

  // Islands: a chain straddling the course line, big enough to fly over and around,
  // plus smaller off-course islets for the view. Each bump: centre, radius, height.
  const islands = [];
  const chainX = [500, 1500, 2500, 3500, 4500, 5500, 6500, 7500, 8700];
  for (let i = 0; i < chainX.length; i++) {
    const x = chainX[i] + range(rng, -120, 120);
    const z = range(rng, -260, 260);
    const r = range(rng, 340, 560);
    const h = i === chainX.length - 1 ? 26 : range(rng, 46, 108); // last isle is low: the strip
    islands.push({ x, z, r, h });
  }
  for (let i = 0; i < 10; i++) {
    islands.push({
      x: range(rng, 300, 9000),
      z: (rng() < 0.5 ? -1 : 1) * range(rng, 520, 780),
      r: range(rng, 130, 300),
      h: range(rng, 12, 46),
    });
  }

  // The coral airstrip sits on the last island, pointing east along the course.
  const runway = {
    x0: 8560, // threshold (west end)
    x1: 8980, // far end
    z: 0, // centreline
    halfWidth: 21,
    elev: 12, // metres above the sea
  };

  // Mail rings: one per kilometre-ish, weaving left and right, 70–150 m up.
  // Each ring is lifted clear of the hill it stands over, so no ring is ever
  // buried in a hillside: the course must be flyable, not just drawable.
  const rings = [];
  for (let i = 0; i < COURSE.ringCount; i++) {
    const x = 950 + i * 950;
    const z = (i % 2 === 0 ? -1 : 1) * range(rng, 90, 210);
    const y = range(rng, 70, 150);
    rings.push({ x, z, y, r: COURSE.ringRadius, passed: false });
  }

  // Clouds drift high over the sea; palms cluster on the islands' grass.
  const clouds = [];
  for (let i = 0; i < 26; i++) {
    clouds.push({
      x: range(rng, -400, 9600),
      z: range(rng, -1100, 1100),
      y: range(rng, 260, 420),
      s: range(rng, 60, 170),
    });
  }
  const palms = [];
  for (let i = 0; i < 90; i++) {
    const isl = islands[Math.floor(rng() * islands.length)];
    const a = rng() * Math.PI * 2;
    const d = Math.sqrt(rng()) * isl.r * 0.62;
    palms.push({ x: isl.x + Math.cos(a) * d, z: isl.z + Math.sin(a) * d });
  }

  // Height of the ground at (x, z) in metres; the sea is 0. Bumps add up; a little
  // value noise roughens the hills. The strip is flattened to its elevation with a
  // smooth edge so a landing there meets level coral, not a hillside.
  function heightAt(x, z) {
    let h = 0;
    for (const isl of islands) {
      const dx = (x - isl.x) / isl.r;
      const dz = (z - isl.z) / isl.r;
      const d2 = dx * dx + dz * dz;
      if (d2 < 4) h += isl.h * Math.exp(-d2 * 1.6);
    }
    h += valueNoise(x * 0.004, z * 0.004) * 3 * Math.min(1, h / 20);
    const rx0 = runway.x0 - 90;
    const rx1 = runway.x1 + 90;
    const rz = runway.halfWidth + 90;
    if (x > rx0 && x < rx1 && Math.abs(z - runway.z) < rz) {
      const ex = Math.min((x - rx0) / 90, (rx1 - x) / 90, 1);
      const ez = Math.min((rz - Math.abs(z - runway.z)) / 90, 1);
      const w = clamp(Math.min(ex, ez), 0, 1);
      const flat = w * w * (3 - 2 * w);
      h = h * (1 - flat) + runway.elev * flat;
    }
    return h;
  }

  for (const ring of rings) {
    ring.y = Math.max(ring.y, heightAt(ring.x, ring.z) + 55);
  }

  return { seed, islands, runway, rings, clouds, palms, heightAt };
}
