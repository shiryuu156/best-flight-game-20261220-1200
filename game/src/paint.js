// Rendering for Dawn Patrol: one canvas, no images, no libraries. The world is a
// pseudo-3D chase view — the sea and islands are drawn as projected depth bands,
// rings and the runway as projected shapes, the plane as a vector sprite — and
// the HUD is drawn on the same canvas: altitude, speed, heading, vertical speed,
// throttle, fuel, score, rings, time and an artificial horizon, all lit like
// instruments. The whole scene is deterministic for a given plane state.
import { clamp, lerp } from './rng.js';

// Depths of the terrain bands, far to near (metres ahead of the camera).
const DEPTHS = [
  1100, 950, 820, 700, 600, 510, 430, 360, 300, 250, 205, 168, 137, 112, 91, 74,
  60, 48, 38, 30, 24, 19, 15, 12, 9, 7, 5, 3.5, 2.2,
];
const LATERAL = 560; // half-width of a band, metres
const LATERAL_STEP = 40;

function mix(c1, c2, t) {
  return [
    Math.round(lerp(c1[0], c2[0], t)),
    Math.round(lerp(c1[1], c2[1], t)),
    Math.round(lerp(c1[2], c2[2], t)),
  ];
}
function css(c, a) {
  return a === undefined
    ? `rgb(${c[0]},${c[1]},${c[2]})`
    : `rgba(${c[0]},${c[1]},${c[2]},${a})`;
}

const WATER_DEEP = [23, 98, 120];
const WATER_SHALLOW = [64, 172, 162];
const SAND = [224, 192, 143];
const GRASS = [106, 148, 82];
const FOREST = [52, 96, 54];
const ROCK = [138, 122, 106];
const HAZE = [247, 178, 138]; // dawn haze toward the horizon

function groundColor(h, d) {
  let c;
  if (h < 1.5) c = mix(WATER_DEEP, WATER_SHALLOW, clamp(1 - h / 1.5, 0, 1) * 0.45);
  else if (h < 9) c = mix(WATER_SHALLOW, SAND, clamp((h - 1.5) / 7.5, 0, 1));
  else if (h < 34) c = mix(SAND, GRASS, clamp((h - 9) / 25, 0, 1));
  else if (h < 64) c = mix(GRASS, FOREST, clamp((h - 34) / 30, 0, 1));
  else c = mix(FOREST, ROCK, clamp((h - 64) / 40, 0, 1));
  return mix(c, HAZE, clamp(d / 1100, 0, 1) * 0.55);
}

function rr(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function fmtTime(t) {
  const m = Math.floor(t / 60);
  const s = Math.floor(t % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

function fmtHdg(rad) {
  const deg = ((rad * 180) / Math.PI) % 360;
  return Math.round((deg + 360) % 360);
}

export function render(ctx, W, H, p, course, time) {
  const FOCAL = H * 1.05;
  const horizonY = H * 0.46 - p.pitch * FOCAL * 0.5;
  const camX = p.x - Math.cos(p.heading) * 26;
  const camZ = p.z - Math.sin(p.heading) * 26;
  const camY = p.alt + 7.5;
  const dirX = Math.cos(p.heading);
  const dirZ = Math.sin(p.heading);
  const rightX = -dirZ;
  const rightZ = dirX;

  // Project a world point to the screen; null when behind the camera.
  function project(wx, wy, wz) {
    const dx = wx - camX;
    const dy = wy - camY;
    const dz = wz - camZ;
    const f = dx * dirX + dz * dirZ;
    if (f < 2) return null;
    const r = dx * rightX + dz * rightZ;
    return {
      x: W / 2 + (r / f) * FOCAL,
      y: horizonY - (dy / f) * FOCAL,
      s: FOCAL / f,
      f,
    };
  }

  // ---- sky ----
  const sky = ctx.createLinearGradient(0, 0, 0, horizonY + 40);
  sky.addColorStop(0, '#1b2a52');
  sky.addColorStop(0.45, '#7a5a8c');
  sky.addColorStop(0.75, '#e8915a');
  sky.addColorStop(1, '#ffc27a');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, W, horizonY + 40);
  // A few early stars up high.
  ctx.fillStyle = 'rgba(255,255,255,0.7)';
  for (let i = 0; i < 26; i++) {
    const sx = ((i * 173 + 41) % 1280) / 1280 * W;
    const sy = ((i * 97 + 13) % 130) / 130 * H * 0.2;
    ctx.fillRect(sx, sy, 1.6, 1.6);
  }
  // Sea base: the far water colour fills everything below the sky, so no gap
  // ever shows the page behind the canvas between the sky and the farthest band.
  ctx.fillStyle = css(mix(WATER_DEEP, HAZE, 0.32));
  ctx.fillRect(0, horizonY, W, H - horizonY);
  const sunX = W * 0.24;
  const sunY = horizonY - H * 0.075;
  const glow = ctx.createRadialGradient(sunX, sunY, 4, sunX, sunY, H * 0.42);
  glow.addColorStop(0, 'rgba(255,214,140,0.85)');
  glow.addColorStop(0.25, 'rgba(255,170,100,0.35)');
  glow.addColorStop(1, 'rgba(255,170,100,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, W, H * 0.8);
  ctx.fillStyle = '#ffe9b8';
  ctx.beginPath();
  ctx.arc(sunX, sunY, 26, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#fff6d8';
  ctx.beginPath();
  ctx.arc(sunX, sunY, 18, 0, Math.PI * 2);
  ctx.fill();

  // ---- world, rolled with the bank ----
  ctx.save();
  ctx.translate(W / 2, H * 0.52);
  ctx.rotate(-p.roll);
  ctx.translate(-W / 2, -H * 0.52);

  // Sea and islands: projected depth bands, far to near.
  const rows = [];
  for (const d of DEPTHS) {
    const row = [];
    for (let zo = -LATERAL; zo <= LATERAL; zo += LATERAL_STEP) {
      const wx = camX + dirX * d + rightX * zo;
      const wz = camZ + dirZ * d + rightZ * zo;
      const wy = course.heightAt(wx, wz);
      const pr = project(wx, wy, wz);
      row.push({ pr, h: wy, d });
    }
    rows.push(row);
  }
  for (let i = 0; i < rows.length - 1; i++) {
    const far = rows[i];
    const near = rows[i + 1];
    for (let j = 0; j < far.length - 1; j++) {
      const a = far[j].pr;
      const b = far[j + 1].pr;
      const c = near[j + 1].pr;
      const dd = near[j].pr;
      if (!a || !b || !c || !dd) continue;
      const h = (far[j].h + far[j + 1].h + near[j].h + near[j + 1].h) / 4;
      ctx.fillStyle = css(groundColor(h, (far[j].d + near[j].d) / 2));
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.lineTo(c.x, c.y);
      ctx.lineTo(dd.x, dd.y);
      ctx.closePath();
      ctx.fill();
    }
  }

  // Clouds: soft billboards high over the sea.
  for (const cl of course.clouds) {
    const pr = project(cl.x, cl.y, cl.z);
    if (!pr || pr.x < -220 || pr.x > W + 220 || pr.y < -80 || pr.y > horizonY + 60) continue;
    const s = cl.s * pr.s * 0.012;
    if (s < 2) continue;
    ctx.fillStyle = 'rgba(255,240,225,0.5)';
    for (const [ox, oy, r] of [[-0.9, 0.15, 0.55], [0, -0.1, 0.75], [0.9, 0.15, 0.55], [0.4, 0.25, 0.5]]) {
      ctx.beginPath();
      ctx.ellipse(pr.x + ox * s * 2.4, pr.y + oy * s, r * s * 2.4, r * s, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // The coral airstrip, when it is ahead.
  const rw = course.runway;
  const stripDist = rw.x0 - p.x;
  if (stripDist < 1500 && stripDist > -500) {
    const c1 = project(rw.x0, rw.elev, rw.z - rw.halfWidth);
    const c2 = project(rw.x1, rw.elev, rw.z - rw.halfWidth);
    const c3 = project(rw.x1, rw.elev, rw.z + rw.halfWidth);
    const c4 = project(rw.x0, rw.elev, rw.z + rw.halfWidth);
    if (c1 && c2 && c3 && c4) {
      // Dark coral asphalt so the strip reads against sand and grass.
      ctx.fillStyle = '#6e6258';
      ctx.beginPath();
      ctx.moveTo(c1.x, c1.y);
      ctx.lineTo(c2.x, c2.y);
      ctx.lineTo(c3.x, c3.y);
      ctx.lineTo(c4.x, c4.y);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.9)';
      ctx.lineWidth = Math.max(1.5, 3 * c1.s * 0.02);
      ctx.stroke();
      // Centreline dashes and threshold bars.
      ctx.strokeStyle = 'rgba(255,214,110,0.95)';
      ctx.lineWidth = Math.max(1, 2.2 * c1.s * 0.02);
      for (let k = 0; k < 6; k++) {
        const t0 = 0.08 + k * 0.15;
        const a = project(rw.x0 + (rw.x1 - rw.x0) * t0, rw.elev + 0.3, rw.z);
        const b = project(rw.x0 + (rw.x1 - rw.x0) * (t0 + 0.07), rw.elev + 0.3, rw.z);
        if (a && b) {
          ctx.beginPath();
          ctx.moveTo(a.x, a.y);
          ctx.lineTo(b.x, b.y);
          ctx.stroke();
        }
      }
      // Gold beacon over the threshold once every ring is flown.
      if (p.ringsDone >= course.rings.length) {
        const base = project(rw.x0, rw.elev, rw.z);
        const top = project(rw.x0, rw.elev + 170, rw.z);
        if (base && top) {
          const pulse = 0.6 + 0.4 * Math.sin(time * 4);
          // Wide soft halo, then a bright core, so the beacon reads at range.
          ctx.strokeStyle = `rgba(255,200,80,${0.22 * pulse})`;
          ctx.lineWidth = Math.max(6, 14 * base.s * 0.02);
          ctx.beginPath();
          ctx.moveTo(base.x, base.y);
          ctx.lineTo(top.x, top.y);
          ctx.stroke();
          const beam = ctx.createLinearGradient(base.x, base.y, top.x, top.y);
          beam.addColorStop(0, `rgba(255,200,80,${0.7 * pulse})`);
          beam.addColorStop(1, 'rgba(255,200,80,0)');
          ctx.strokeStyle = beam;
          ctx.lineWidth = Math.max(2.5, 5 * base.s * 0.02);
          ctx.beginPath();
          ctx.moveTo(base.x, base.y);
          ctx.lineTo(top.x, top.y);
          ctx.stroke();
          ctx.fillStyle = `rgba(255,210,110,${0.9 * pulse})`;
          ctx.beginPath();
          ctx.arc(top.x, top.y, Math.max(4, 9 * top.s * 0.02), 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
  }

  // Mail rings: glowing hoops standing across the course.
  const flat = clamp(Math.abs(Math.cos(p.heading)), 0.3, 1);
  for (const ring of course.rings) {
    const pr = project(ring.x, ring.y, ring.z);
    if (!pr || pr.f < 20 || pr.x < -160 || pr.x > W + 160) continue;
    const rPx = ring.r * pr.s;
    if (rPx < 2) continue;
    const done = ring.passed;
    const col = done ? '123,228,149' : '255,205,106';
    ctx.save();
    ctx.translate(pr.x, pr.y);
    ctx.scale(1, flat);
    ctx.fillStyle = `rgba(${col},${done ? 0.08 : 0.14})`;
    ctx.beginPath();
    ctx.arc(0, 0, rPx, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = `rgba(${col},0.95)`;
    ctx.lineWidth = Math.max(2, rPx * 0.09);
    ctx.beginPath();
    ctx.arc(0, 0, rPx, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = `rgba(255,255,255,${done ? 0.35 : 0.8})`;
    ctx.lineWidth = Math.max(1, rPx * 0.035);
    ctx.beginPath();
    ctx.arc(0, 0, rPx * 0.82, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
    if (!done && rPx > 9) {
      ctx.fillStyle = 'rgba(255,240,200,0.95)';
      ctx.font = `700 ${Math.max(11, Math.min(20, rPx * 0.34))}px system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('MAIL', pr.x, pr.y - rPx * 0.45);
    }
  }

  // Palms on the near islands.
  let palmsDrawn = 0;
  for (const palm of course.palms) {
    if (palmsDrawn > 70) break;
    const dx = palm.x - p.x;
    const dz = palm.z - p.z;
    const dist = Math.hypot(dx, dz);
    if (dist > 480 || dist < 8) continue;
    const gy = course.heightAt(palm.x, palm.z);
    const base = project(palm.x, gy, palm.z);
    const top = project(palm.x, gy + 9, palm.z);
    if (!base || !top) continue;
    palmsDrawn++;
    ctx.strokeStyle = '#2c4a26';
    ctx.lineWidth = Math.max(1, 1.6 * base.s * 0.02);
    ctx.beginPath();
    ctx.moveTo(base.x, base.y);
    ctx.lineTo(top.x, top.y);
    ctx.stroke();
    ctx.beginPath();
    for (const a of [-2.4, -1.5, -0.6, 0.6, 1.5, 2.4]) {
      const fx = top.x + Math.cos(a) * 7 * base.s * 0.02;
      const fy = top.y + Math.sin(a) * 4 * base.s * 0.02 + 3 * base.s * 0.02;
      ctx.moveTo(top.x, top.y);
      ctx.quadraticCurveTo((top.x + fx) / 2, top.y - 2, fx, fy);
    }
    ctx.stroke();
  }

  // The plane's shadow on the ground below, when it is low enough to matter.
  const groundBelow = course.heightAt(p.x, p.z);
  if (p.alt - groundBelow < 160) {
    const sh = project(p.x, groundBelow + 0.4, p.z);
    if (sh) {
      const a = 0.28 * clamp(1 - (p.alt - groundBelow) / 160, 0.1, 1);
      ctx.fillStyle = `rgba(10,20,25,${a})`;
      ctx.beginPath();
      ctx.ellipse(sh.x, sh.y, 26 * sh.s * 0.06, 7 * sh.s * 0.06, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  ctx.restore(); // un-roll the world

  // ---- the mail plane, chase view, banking with the roll ----
  const px = W / 2;
  const py = H * 0.60 - p.pitch * 90;
  ctx.save();
  ctx.translate(px, py);
  ctx.rotate(p.roll * 0.9);
  const S = 1.18; // sprite scale
  // Wings.
  ctx.fillStyle = '#dfe4e7';
  ctx.strokeStyle = '#9aa4ab';
  ctx.lineWidth = 1.5;
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(side * 16 * S, 8 * S);
    ctx.lineTo(side * 112 * S, -6 * S);
    ctx.lineTo(side * 116 * S, 2 * S);
    ctx.lineTo(side * 108 * S, 12 * S);
    ctx.lineTo(side * 16 * S, 16 * S);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    // Red wingtip.
    ctx.fillStyle = '#d8433c';
    ctx.beginPath();
    ctx.moveTo(side * 100 * S, -4 * S);
    ctx.lineTo(side * 112 * S, -6 * S);
    ctx.lineTo(side * 116 * S, 2 * S);
    ctx.lineTo(side * 108 * S, 12 * S);
    ctx.lineTo(side * 100 * S, 10 * S);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#dfe4e7';
  }
  // Tailplane.
  ctx.fillStyle = '#c9cfd3';
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(side * 12 * S, -26 * S);
    ctx.lineTo(side * 46 * S, -34 * S);
    ctx.lineTo(side * 46 * S, -26 * S);
    ctx.lineTo(side * 12 * S, -20 * S);
    ctx.closePath();
    ctx.fill();
  }
  // Fuselage, seen from behind and slightly above.
  ctx.fillStyle = '#f4f6f7';
  ctx.strokeStyle = '#8b979e';
  ctx.beginPath();
  ctx.ellipse(0, -6 * S, 27 * S, 40 * S, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  // Red cheatline around the fuselage, clipped to its outline.
  ctx.save();
  ctx.beginPath();
  ctx.ellipse(0, -6 * S, 27 * S, 40 * S, 0, 0, Math.PI * 2);
  ctx.clip();
  ctx.fillStyle = '#d8433c';
  ctx.fillRect(-28 * S, -2 * S, 56 * S, 8 * S);
  ctx.restore();
  // Cabin roof windows.
  ctx.fillStyle = '#20303c';
  ctx.beginPath();
  ctx.ellipse(0, -24 * S, 15 * S, 9 * S, 0, 0, Math.PI * 2);
  ctx.fill();
  // Tail fin.
  ctx.fillStyle = '#d8433c';
  ctx.beginPath();
  ctx.moveTo(-13 * S, -34 * S);
  ctx.lineTo(0, -82 * S);
  ctx.lineTo(13 * S, -34 * S);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#f4f6f7';
  ctx.beginPath();
  ctx.moveTo(-6 * S, -52 * S);
  ctx.lineTo(0, -78 * S);
  ctx.lineTo(6 * S, -52 * S);
  ctx.closePath();
  ctx.fill();
  // Registration.
  ctx.fillStyle = '#5a6a72';
  ctx.font = `700 ${11 * S}px monospace`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('PK-DAWN', 0, 18 * S);
  // Nav lights: red port, green starboard, as seen from behind.
  ctx.fillStyle = '#ff4d4d';
  ctx.beginPath();
  ctx.arc(-114 * S, 2 * S, 3.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#4dff88';
  ctx.beginPath();
  ctx.arc(114 * S, 2 * S, 3.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  drawHud(ctx, W, H, p, course, time);
  drawScreens(ctx, W, H, p, course, time);
}

function drawHud(ctx, W, H, p, course, time) {
  const panel = (x, y, w, h) => {
    ctx.fillStyle = 'rgba(8,20,30,0.55)';
    ctx.strokeStyle = 'rgba(140,220,255,0.35)';
    ctx.lineWidth = 1;
    rr(ctx, x, y, w, h, 8);
    ctx.fill();
    ctx.stroke();
  };
  const label = (x, y, text) => {
    ctx.fillStyle = '#8fd8ff';
    ctx.font = '600 10px system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillText(text, x, y);
  };
  const value = (x, y, text, color) => {
    ctx.fillStyle = color || '#ffe9b8';
    ctx.font = '700 22px "SF Mono", Consolas, monospace';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillText(text, x, y);
  };

  // Compass tape across the top.
  const cx = W / 2;
  const tapeW = 440;
  ctx.fillStyle = 'rgba(8,20,30,0.55)';
  rr(ctx, cx - tapeW / 2, 10, tapeW, 34, 8);
  ctx.fill();
  ctx.save();
  ctx.beginPath();
  rr(ctx, cx - tapeW / 2, 10, tapeW, 34, 8);
  ctx.clip();
  const hdg = fmtHdg(p.heading);
  for (let d = -60; d <= 60; d += 5) {
    const deg = ((hdg + d) % 360 + 360) % 360;
    const x = cx + d * 3.4;
    ctx.strokeStyle = d % 15 === 0 ? '#ffe9b8' : 'rgba(190,230,255,0.5)';
    ctx.lineWidth = d % 15 === 0 ? 2 : 1;
    ctx.beginPath();
    ctx.moveTo(x, 14);
    ctx.lineTo(x, d % 15 === 0 ? 26 : 20);
    ctx.stroke();
    if (d % 45 === 0) {
      const names = { 0: 'N', 45: 'NE', 90: 'E', 135: 'SE', 180: 'S', 225: 'SW', 270: 'W', 315: 'NW' };
      ctx.fillStyle = '#ffe9b8';
      ctx.font = '700 11px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(names[deg] || String(deg), x, 40);
    }
  }
  ctx.restore();
  ctx.fillStyle = '#ffb347';
  ctx.beginPath();
  ctx.moveTo(cx - 6, 10);
  ctx.lineTo(cx + 6, 10);
  ctx.lineTo(cx, 20);
  ctx.closePath();
  ctx.fill();

  // Altitude + vertical speed, top left.
  panel(14, 10, 168, 66);
  label(26, 28, 'ALTITUDE · FT');
  value(26, 54, String(Math.round(p.alt * 3.28084)));
  label(120, 28, 'V/S · FPM');
  value(120, 54, (p.vs >= 0 ? '+' : '') + String(Math.round(p.vs * 196.85)), p.vs < -4 ? '#ff8a7a' : '#ffe9b8');

  // Speed + heading, top right.
  panel(W - 182, 10, 168, 66);
  label(W - 170, 28, 'AIRSPEED · KT');
  value(W - 170, 54, String(Math.round(p.speedKt)), p.speedKt < 50 ? '#ff8a7a' : '#ffe9b8');
  label(W - 76, 28, 'HDG');
  value(W - 76, 54, String(fmtHdg(p.heading)).padStart(3, '0'));

  // Throttle + fuel, left middle.
  panel(14, 150, 54, 190);
  label(24, 168, 'THR');
  const thH = 110;
  ctx.fillStyle = 'rgba(255,255,255,0.12)';
  rr(ctx, 26, 176, 14, thH, 4);
  ctx.fill();
  ctx.fillStyle = '#ffb347';
  rr(ctx, 26, 176 + thH * (1 - p.throttle), 14, thH * p.throttle, 4);
  ctx.fill();
  label(24, 308, 'FUEL');
  ctx.fillStyle = 'rgba(255,255,255,0.12)';
  rr(ctx, 26, 314, 14, 12, 4);
  ctx.fill();
  ctx.fillStyle = p.fuel < 0.15 ? '#ff6a5a' : '#7be495';
  rr(ctx, 26, 314, 14 * p.fuel, 12, 4);
  ctx.fill();

  // Score, rings, time, right middle.
  panel(W - 182, 150, 168, 96);
  label(W - 170, 168, 'SCORE');
  value(W - 170, 194, String(p.score));
  label(W - 170, 216, `RINGS  ${p.ringsDone}/${course.rings.length}`);
  label(W - 170, 236, `TIME  ${fmtTime(p.time)}`);

  // Artificial horizon, bottom left.
  const hx = 74;
  const hy = H - 74;
  const hr = 52;
  ctx.save();
  ctx.beginPath();
  ctx.arc(hx, hy, hr, 0, Math.PI * 2);
  ctx.clip();
  ctx.translate(hx, hy);
  ctx.rotate(-p.roll);
  ctx.translate(0, p.pitch * 110);
  ctx.fillStyle = '#e8915a';
  ctx.fillRect(-hr - 4, -hr - 4, hr * 2 + 8, hr + 4);
  ctx.fillStyle = '#3a2c22';
  ctx.fillRect(-hr - 4, 0, hr * 2 + 8, hr + 4);
  ctx.strokeStyle = 'rgba(255,255,255,0.9)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(-hr, 0);
  ctx.lineTo(hr, 0);
  ctx.stroke();
  ctx.restore();
  ctx.strokeStyle = 'rgba(140,220,255,0.5)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(hx, hy, hr, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = '#ffe9b8';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(hx - 26, hy);
  ctx.lineTo(hx - 8, hy);
  ctx.moveTo(hx + 8, hy);
  ctx.lineTo(hx + 26, hy);
  ctx.stroke();
  ctx.fillStyle = '#ffe9b8';
  ctx.beginPath();
  ctx.arc(hx, hy, 3, 0, Math.PI * 2);
  ctx.fill();

  // Centre flight-path marker.
  ctx.strokeStyle = 'rgba(255,233,184,0.85)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(W / 2, H * 0.60, 9, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(W / 2, H * 0.60 - 14);
  ctx.lineTo(W / 2, H * 0.60 - 6);
  ctx.moveTo(W / 2, H * 0.60 + 6);
  ctx.lineTo(W / 2, H * 0.60 + 14);
  ctx.moveTo(W / 2 - 14, H * 0.60);
  ctx.lineTo(W / 2 - 6, H * 0.60);
  ctx.moveTo(W / 2 + 6, H * 0.60);
  ctx.lineTo(W / 2 + 14, H * 0.60);
  ctx.stroke();

  // Message line, bottom centre.
  let msg = '';
  let msgColor = '#ffe9b8';
  if (p.state === 'flying' && p.time - p.messageAt < 3.5 && p.message) {
    msg = p.message;
  } else if (p.state === 'flying') {
    if (p.speedKt < 50) {
      msg = 'STALL WARNING — NOSE DOWN, POWER UP';
      msgColor = '#ff8a7a';
    } else if (p.ringsDone < course.rings.length) {
      const t = nextRingInfo(p, course);
      msg = `NEXT RING ${t.dist} m · ${t.up}`;
    } else {
      msg = 'ALL RINGS FLOWN — FOLLOW THE GOLD BEACON TO THE STRIP';
    }
  } else if (p.state === 'landed') {
    msg = 'TOUCHDOWN — ROLLING OUT…';
  }
  if (msg) {
    ctx.font = '700 19px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    const tw = ctx.measureText(msg).width;
    ctx.fillStyle = 'rgba(8,20,30,0.55)';
    rr(ctx, W / 2 - tw / 2 - 16, H - 44, tw + 32, 32, 8);
    ctx.fill();
    ctx.fillStyle = msgColor;
    ctx.fillText(msg, W / 2, H - 22);
  }
  void time;
}

function nextRingInfo(p, course) {
  for (const ring of course.rings) {
    if (!ring.passed) {
      const dist = Math.max(0, Math.round(Math.hypot(ring.x - p.x, ring.z - p.z)));
      const dy = Math.round((ring.y - p.alt) * 3.28084);
      return { dist, up: dy >= 0 ? `${dy} FT UP` : `${-dy} FT DOWN` };
    }
  }
  return { dist: 0, up: '' };
}

function drawScreens(ctx, W, H, p, course, time) {
  const overlay = (alpha) => {
    ctx.fillStyle = `rgba(6,14,24,${alpha})`;
    ctx.fillRect(0, 0, W, H);
  };
  const title = (text, y, size, color) => {
    ctx.fillStyle = color || '#ffe9b8';
    ctx.font = `800 ${size}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    ctx.fillText(text, W / 2, y);
  };
  const body = (text, y, size, color) => {
    ctx.fillStyle = color || '#d8ecff';
    ctx.font = `${size}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    ctx.fillText(text, W / 2, y);
  };

  if (p.state === 'title') {
    overlay(0.42);
    title('DAWN PATROL', H * 0.17, 64);
    title('ISLAND MAIL RUN', H * 0.17 + 44, 26, '#8fd8ff');
    body('Fly the bush plane through all 8 mail rings over the archipelago,', H * 0.30, 18);
    body('then land her on the coral strip — low, slow and wings level.', H * 0.30 + 26, 18);
    body('← → / A D  bank and turn      ↑ ↓ / W S  climb and descend', H * 0.40, 16);
    body('SHIFT throttle up · CTRL throttle down · drag the mouse to steer', H * 0.40 + 24, 16);
    body('P pause · M mute · R restart', H * 0.40 + 48, 16);
    const pulse = 0.65 + 0.35 * Math.sin(time * 3);
    ctx.fillStyle = `rgba(255,179,71,${pulse})`;
    ctx.font = '800 24px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('ENTER — TAKE OFF', W / 2, H * 0.88);
  } else if (p.state === 'paused') {
    overlay(0.5);
    title('PAUSED', H * 0.44, 48);
    body('P — resume flying', H * 0.44 + 40, 18);
  } else if (p.state === 'crashed') {
    overlay(0.55);
    title('CRASHED', H * 0.36, 52, '#ff8a7a');
    body(p.crashReason, H * 0.36 + 40, 20);
    body(`Score ${p.score} · Rings ${p.ringsDone}/${course.rings.length} · Time ${fmtTime(p.time)}`, H * 0.36 + 74, 17);
    body('R — FLY AGAIN', H * 0.36 + 122, 18, '#ffb347');
  } else if (p.state === 'complete') {
    overlay(0.5);
    title('MAIL DELIVERED', H * 0.3, 48, '#7be495');
    body(`Rings  ${p.ringsDone} × 100  =  ${p.ringsDone * 100}`, H * 0.44, 19);
    body(`Landing bonus  +200`, H * 0.44 + 30, 19);
    body(`Time bonus  +${p.timeBonus}  (${fmtTime(p.time)})`, H * 0.44 + 60, 19);
    title(`TOTAL  ${p.score}`, H * 0.44 + 116, 34);
    body('R — FLY AGAIN', H * 0.44 + 158, 18, '#ffb347');
  }
}
