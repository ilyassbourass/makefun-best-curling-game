// Drawing only: the world's state and the current screen in, pixels out. The 1280x720 field
// is scaled to fit the window and centred, the margin filled with the backdrop colour. The
// arena, sheet, boards and house never change, so they are painted once into an offscreen
// canvas at boot and blitted each frame; stones, the aim guide, sweeping ice, the power meter
// and the panels are drawn on top.
import { AIM, FIELD, FONT, GAME, HOUSE, PALETTE, PHYS, SHEET, STONE } from './config.js';
import { TEAM_CPU, TEAM_YOU } from './world.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_OVER = 'over';

const R = STONE.radius;

function roundRect(g, x, y, w, h, r) {
  const radius = Math.min(r, w / 2, h / 2);
  g.beginPath();
  g.moveTo(x + radius, y);
  g.arcTo(x + w, y, x + w, y + h, radius);
  g.arcTo(x + w, y + h, x, y + h, radius);
  g.arcTo(x, y + h, x, y, radius);
  g.arcTo(x, y, x + w, y, radius);
  g.closePath();
}

/** The static rink: arena, boards, ice, lines and house, painted once. */
function buildBackdrop() {
  const layer = document.createElement('canvas');
  layer.width = FIELD.width;
  layer.height = FIELD.height;
  const g = layer.getContext('2d');

  const arena = g.createLinearGradient(0, 0, 0, FIELD.height);
  arena.addColorStop(0, '#0a1120');
  arena.addColorStop(0.55, '#0f1c33');
  arena.addColorStop(1, '#070e1c');
  g.fillStyle = arena;
  g.fillRect(0, 0, FIELD.width, FIELD.height);
  const glow = g.createRadialGradient(FIELD.width / 2, 60, 40, FIELD.width / 2, 60, 820);
  glow.addColorStop(0, 'rgba(84, 146, 226, 0.30)');
  glow.addColorStop(1, 'rgba(84, 146, 226, 0)');
  g.fillStyle = glow;
  g.fillRect(0, 0, FIELD.width, FIELD.height);
  g.strokeStyle = 'rgba(120, 160, 220, 0.05)';
  g.lineWidth = 1;
  for (let x = -720; x < FIELD.width; x += 48) {
    g.beginPath();
    g.moveTo(x, 0);
    g.lineTo(x + 720, FIELD.height);
    g.stroke();
  }
  const vignette = g.createRadialGradient(640, 360, 250, 640, 360, 880);
  vignette.addColorStop(0, 'rgba(0, 0, 0, 0)');
  vignette.addColorStop(1, 'rgba(0, 0, 0, 0.45)');
  g.fillStyle = vignette;
  g.fillRect(0, 0, FIELD.width, FIELD.height);

  // Boards around the sheet.
  const bx = SHEET.left - 18;
  const by = SHEET.top - 18;
  const bw = SHEET.right - SHEET.left + 36;
  const bh = SHEET.bottom - SHEET.top + 36;
  roundRect(g, bx + 4, by + 7, bw, bh, 24);
  g.fillStyle = 'rgba(0, 0, 0, 0.5)';
  g.fill();
  roundRect(g, bx, by, bw, bh, 22);
  const wood = g.createLinearGradient(0, by, 0, by + bh);
  wood.addColorStop(0, '#74512f');
  wood.addColorStop(0.5, '#4c3420');
  wood.addColorStop(1, '#2d1e12');
  g.fillStyle = wood;
  g.fill();
  g.lineWidth = 2;
  g.strokeStyle = 'rgba(170, 128, 82, 0.75)';
  g.stroke();

  // Ice surface, clipped to the rounded sheet.
  g.save();
  roundRect(g, SHEET.left, SHEET.top, SHEET.right - SHEET.left, SHEET.bottom - SHEET.top, 8);
  g.clip();
  const iceGrad = g.createLinearGradient(SHEET.left, SHEET.top, SHEET.right, SHEET.bottom);
  iceGrad.addColorStop(0, '#f1f9ff');
  iceGrad.addColorStop(0.45, '#dcecfa');
  iceGrad.addColorStop(1, '#c5dcf0');
  g.fillStyle = iceGrad;
  g.fillRect(SHEET.left, SHEET.top, SHEET.right - SHEET.left, SHEET.bottom - SHEET.top);
  // soft sheen bands across the ice
  for (const band of [{ x: 250, w: 140, a: 0.1 }, { x: 560, w: 90, a: 0.08 }, { x: 780, w: 120, a: 0.07 }, { x: 1040, w: 110, a: 0.08 }]) {
    const sheen = g.createLinearGradient(band.x, 0, band.x + band.w, 0);
    sheen.addColorStop(0, 'rgba(255, 255, 255, 0)');
    sheen.addColorStop(0.5, `rgba(255, 255, 255, ${band.a})`);
    sheen.addColorStop(1, 'rgba(255, 255, 255, 0)');
    g.fillStyle = sheen;
    g.fillRect(band.x, SHEET.top, band.w, SHEET.bottom - SHEET.top);
  }
  // pebbled ice: deterministic scratches
  let seed = 987654321;
  const rnd = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  g.lineWidth = 1;
  for (let i = 0; i < 900; i += 1) {
    const x = SHEET.left + rnd() * (SHEET.right - SHEET.left);
    const y = SHEET.top + rnd() * (SHEET.bottom - SHEET.top);
    const len = 3 + rnd() * 10;
    const slant = (rnd() - 0.5) * 0.5;
    g.strokeStyle = rnd() < 0.5 ? 'rgba(255, 255, 255, 0.12)' : 'rgba(96, 136, 176, 0.08)';
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + Math.cos(slant) * len, y + Math.sin(slant) * len);
    g.stroke();
  }
  // frosty inner edges
  const topFrost = g.createLinearGradient(0, SHEET.top, 0, SHEET.top + 30);
  topFrost.addColorStop(0, 'rgba(110, 152, 192, 0.4)');
  topFrost.addColorStop(1, 'rgba(110, 152, 192, 0)');
  g.fillStyle = topFrost;
  g.fillRect(SHEET.left, SHEET.top, SHEET.right - SHEET.left, 30);
  const bottomFrost = g.createLinearGradient(0, SHEET.bottom - 30, 0, SHEET.bottom);
  bottomFrost.addColorStop(0, 'rgba(110, 152, 192, 0)');
  bottomFrost.addColorStop(1, 'rgba(96, 136, 176, 0.32)');
  g.fillStyle = bottomFrost;
  g.fillRect(SHEET.left, SHEET.bottom - 30, SHEET.right - SHEET.left, 30);

  // Sheet markings.
  g.strokeStyle = PALETTE.line;
  g.lineWidth = 2;
  g.beginPath();
  g.moveTo(SHEET.startX - 46, SHEET.centerY);
  g.lineTo(SHEET.backX + 4, SHEET.centerY);
  g.stroke();
  g.beginPath();
  g.moveTo(SHEET.teeX, SHEET.top + 8);
  g.lineTo(SHEET.teeX, SHEET.bottom - 8);
  g.stroke();
  g.beginPath();
  g.moveTo(SHEET.backX, SHEET.top + 14);
  g.lineTo(SHEET.backX, SHEET.bottom - 14);
  g.stroke();
  g.strokeStyle = PALETTE.hog;
  g.lineWidth = 4;
  for (const hx of [SHEET.hogNear, SHEET.hogFar]) {
    g.beginPath();
    g.moveTo(hx, SHEET.top + 5);
    g.lineTo(hx, SHEET.bottom - 5);
    g.stroke();
  }
  // the hack at the delivery end
  g.fillStyle = 'rgba(64, 86, 110, 0.78)';
  g.fillRect(SHEET.startX - 48, SHEET.centerY - 18, 11, 13);
  g.fillRect(SHEET.startX - 48, SHEET.centerY + 5, 11, 13);

  drawHouseStatic(g);
  g.restore();

  // thin highlight along the ice edge
  g.lineWidth = 1.5;
  g.strokeStyle = 'rgba(255, 255, 255, 0.35)';
  roundRect(g, SHEET.left + 1, SHEET.top + 1, SHEET.right - SHEET.left - 2, SHEET.bottom - SHEET.top - 2, 7);
  g.stroke();
  return layer;
}

function drawHouseStatic(g) {
  const { x, y, rings } = HOUSE;
  g.save();
  g.beginPath();
  g.arc(x, y, rings[0] + 3, 0, Math.PI * 2);
  g.fillStyle = 'rgba(22, 54, 96, 0.16)';
  g.fill();
  const fills = [PALETTE.ringOuter, PALETTE.ringMid, PALETTE.ringInner, PALETTE.button];
  const radii = [rings[0], rings[1], rings[2], HOUSE.button];
  for (let i = 0; i < radii.length; i += 1) {
    g.beginPath();
    g.arc(x, y, radii[i], 0, Math.PI * 2);
    g.fillStyle = fills[i];
    g.fill();
  }
  g.lineWidth = 2;
  g.strokeStyle = 'rgba(20, 46, 82, 0.24)';
  for (const r of radii) {
    g.beginPath();
    g.arc(x, y, r, 0, Math.PI * 2);
    g.stroke();
  }
  g.lineWidth = 3;
  g.strokeStyle = 'rgba(255, 255, 255, 0.28)';
  g.beginPath();
  g.arc(x, y, rings[0] - 4, Math.PI * 1.05, Math.PI * 1.55);
  g.stroke();
  g.lineWidth = 1.5;
  g.strokeStyle = 'rgba(20, 46, 82, 0.4)';
  g.beginPath();
  g.moveTo(x - 9, y);
  g.lineTo(x + 9, y);
  g.moveTo(x, y - 9);
  g.lineTo(x, y + 9);
  g.stroke();
  g.restore();
}

export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  const view = { scale: 1, x: 0, y: 0 };
  const backdrop = buildBackdrop();
  const fonts = new Map();

  function resize() {
    const ratio = window.devicePixelRatio || 1;
    const width = Math.round(window.innerWidth * ratio);
    const height = Math.round(window.innerHeight * ratio);
    canvas.width = width;
    canvas.height = height;
    view.scale = Math.min(width / FIELD.width, height / FIELD.height);
    view.x = (width - FIELD.width * view.scale) / 2;
    view.y = (height - FIELD.height * view.scale) / 2;
  }

  function text(value, x, y, size, color, align = 'left', weight = '500', baseline = 'alphabetic') {
    const key = `${weight}|${size}`;
    if (!fonts.has(key)) fonts.set(key, `${weight} ${size}px ${FONT}`);
    ctx.font = fonts.get(key);
    ctx.fillStyle = color;
    ctx.textAlign = align;
    ctx.textBaseline = baseline;
    ctx.fillText(value, x, y);
  }

  function drawStone(s) {
    const team = s.team === TEAM_YOU ? PALETTE.you : PALETTE.cpu;
    // shadow
    ctx.fillStyle = 'rgba(8, 26, 52, 0.30)';
    ctx.beginPath();
    ctx.ellipse(s.x + 2.5, s.y + 4.5, R * 1.02, R * 0.88, 0, 0, Math.PI * 2);
    ctx.fill();
    // granite body in team colours
    const body = ctx.createRadialGradient(s.x - 6, s.y - 8, 2, s.x, s.y, R + 2);
    body.addColorStop(0, team.light);
    body.addColorStop(0.55, team.base);
    body.addColorStop(1, team.dark);
    ctx.beginPath();
    ctx.arc(s.x, s.y, R, 0, Math.PI * 2);
    ctx.fillStyle = body;
    ctx.fill();
    // running band
    ctx.lineWidth = 1.6;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.32)';
    ctx.beginPath();
    ctx.arc(s.x, s.y, R - 3.5, 0, Math.PI * 2);
    ctx.stroke();
    // rim
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = 'rgba(10, 22, 40, 0.45)';
    ctx.beginPath();
    ctx.arc(s.x, s.y, R, 0, Math.PI * 2);
    ctx.stroke();
    // specular highlight
    ctx.lineWidth = 2.6;
    ctx.lineCap = 'round';
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)';
    ctx.beginPath();
    ctx.arc(s.x, s.y, R - 6.5, Math.PI * 1.05, Math.PI * 1.5);
    ctx.stroke();
    // handle cap
    ctx.beginPath();
    ctx.arc(s.x, s.y, 7, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(12, 24, 42, 0.35)';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = 'rgba(240, 248, 255, 0.9)';
    ctx.beginPath();
    ctx.arc(s.x, s.y, 6, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(s.x, s.y, 2.6, 0, Math.PI * 2);
    ctx.fillStyle = team.light;
    ctx.fill();
    ctx.lineCap = 'butt';
  }

  /** Free-path prediction for the aim guide (no collisions, no sweep). */
  function simulatePath(lane, power, curl) {
    const points = [];
    const dt = 1 / 40;
    let x = SHEET.startX;
    let y = lane;
    let v = PHYS.vMin + (PHYS.vMax - PHYS.vMin) * power;
    let vy = 0;
    for (let i = 0; i < 420; i += 1) {
      if (v <= PHYS.stopSpeed) break;
      v = Math.max(0, v - PHYS.decel * dt);
      vy += PHYS.curl * curl * dt;
      x += v * dt;
      y += vy * dt;
      if (x > SHEET.backX + 26 || y < SHEET.top - 12 || y > SHEET.bottom + 12) break;
      if (i % 2 === 0) points.push({ x, y });
    }
    return points;
  }

  function drawAim(state) {
    const isYou = state.phase === 'aim';
    const plan = state.cpuPlan;
    const lane = isYou ? state.aim.lane : (plan ? plan.lane : SHEET.centerY);
    const curl = isYou ? state.aim.curl : (plan ? plan.curl : 1);
    let power = 0;
    if (isYou) power = state.aim.charging ? state.aim.power : 0;
    else if (plan) power = plan.power * Math.max(0, Math.min(1, 1 - state.timer / GAME.cpuCharge));
    const team = isYou ? PALETTE.you : PALETTE.cpu;

    // ghost stone on the delivery line
    ctx.save();
    ctx.setLineDash([6, 5]);
    ctx.lineWidth = 2.4;
    ctx.strokeStyle = isYou ? 'rgba(224, 74, 79, 0.9)' : 'rgba(240, 193, 60, 0.85)';
    ctx.beginPath();
    ctx.arc(SHEET.startX, lane, R, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();

    // dotted predicted path
    if (power > 0.02) {
      const pts = simulatePath(lane, power, curl);
      for (let i = 0; i < pts.length; i += 1) {
        const p = pts[i];
        const fade = 0.85 - 0.35 * (i / Math.max(1, pts.length));
        ctx.beginPath();
        ctx.arc(p.x, p.y, 2.4, 0, Math.PI * 2);
        ctx.fillStyle = isYou ? `rgba(224, 74, 79, ${fade})` : `rgba(240, 193, 60, ${fade})`;
        ctx.fill();
      }
      const last = pts[pts.length - 1];
      if (last) {
        ctx.save();
        ctx.setLineDash([4, 4]);
        ctx.lineWidth = 2;
        ctx.strokeStyle = isYou ? 'rgba(224, 74, 79, 0.7)' : 'rgba(240, 193, 60, 0.65)';
        ctx.beginPath();
        ctx.arc(last.x, last.y, R, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
    } else {
      // straight reference line down the lane before charging
      ctx.save();
      ctx.setLineDash([3, 9]);
      ctx.lineWidth = 2;
      ctx.strokeStyle = 'rgba(30, 70, 120, 0.35)';
      ctx.beginPath();
      ctx.moveTo(SHEET.startX + R + 2, lane);
      ctx.lineTo(SHEET.teeX, lane);
      ctx.stroke();
      ctx.restore();
    }

    // curl tag beside the ghost stone
    const arrow = curl < 0 ? '\u2191' : '\u2193';
    text(`CURL ${arrow}`, SHEET.startX, lane - R - 12, 15, isYou ? 'rgba(255, 170, 160, 0.95)' : 'rgba(255, 230, 150, 0.9)', 'center', '700');
  }

  function drawSweep(state) {
    const s = state.current;
    if (!s || !s.active || !s.moving) return;
    const tick = Math.floor(state.elapsed * 30);
    // The brushed swath: a broad band of clean, bright ice combed behind the stone.
    const swathStart = Math.max(SHEET.startX + 30, s.x - 440);
    if (s.x - swathStart > 40) {
      const swath = ctx.createLinearGradient(swathStart, 0, s.x, 0);
      swath.addColorStop(0, 'rgba(255, 255, 255, 0)');
      swath.addColorStop(0.55, 'rgba(255, 255, 255, 0.22)');
      swath.addColorStop(1, 'rgba(255, 255, 255, 0.42)');
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(swathStart, s.y - 12);
      ctx.quadraticCurveTo((swathStart + s.x) / 2, s.y - 20, s.x - 4, s.y - 15);
      ctx.lineTo(s.x - 4, s.y + 15);
      ctx.quadraticCurveTo((swathStart + s.x) / 2, s.y + 20, swathStart, s.y + 12);
      ctx.closePath();
      ctx.fillStyle = swath;
      ctx.fill();
      // three broom-combed streaks running the length of the swath
      ctx.lineWidth = 2;
      ctx.lineCap = 'round';
      for (const off of [-8, 0, 8]) {
        const wave = Math.sin(state.elapsed * 9 + off) * 2.5;
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.5)';
        ctx.beginPath();
        ctx.moveTo(swathStart + 8, s.y + off * 0.8);
        ctx.quadraticCurveTo((swathStart + s.x) / 2, s.y + off * 1.45 + wave, s.x - 16, s.y + off * 0.7);
        ctx.stroke();
      }
      // frost spray kicked up along the back half of the trail
      for (let i = 0; i < 26; i += 1) {
        const t = ((i * 0.173 + tick * 0.041) % 1);
        const px = swathStart + (s.x - swathStart) * t;
        const spread = 10 + 8 * Math.sin(i * 2.1);
        const py = s.y + ((i % 2 === 0 ? 1 : -1) * spread) + Math.sin(state.elapsed * 21 + i) * 2;
        const alpha = 0.2 + 0.35 * t;
        ctx.beginPath();
        ctx.arc(px, py, 1.6 + (i % 3) * 0.5, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(255, 255, 255, ${alpha})`;
        ctx.fill();
      }
      ctx.restore();
    }
    for (let i = 0; i < 12; i += 1) {
      const angle = (i / 12) * Math.PI * 2 + state.elapsed * 7 * (i % 2 === 0 ? 1 : -1);
      const dist = R + 9 + ((i * 7 + tick) % 13);
      const alpha = 0.22 + 0.3 * (((i + tick) % 3) / 3);
      ctx.beginPath();
      ctx.arc(s.x + Math.cos(angle) * dist * 0.95, s.y + Math.sin(angle) * dist * 0.72, 2.1, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(255, 255, 255, ${alpha})`;
      ctx.fill();
    }
    // little brush flicks trailing behind the stone
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.65)';
    ctx.lineWidth = 2;
    ctx.lineCap = 'round';
    for (let i = 0; i < 3; i += 1) {
      const ox = s.x - 22 - i * 12;
      const oy = s.y + (i - 1) * 10 + Math.sin(state.elapsed * 20 + i) * 3;
      ctx.beginPath();
      ctx.moveTo(ox, oy);
      ctx.lineTo(ox - 11, oy + Math.sin(state.elapsed * 16 + i) * 5);
      ctx.stroke();
    }
    ctx.lineCap = 'butt';
  }

  function drawImpact(state) {
    const imp = state.impact;
    if (imp.ttl <= 0) return;
    const k = imp.ttl / 0.45;
    ctx.beginPath();
    ctx.arc(imp.x, imp.y, R * 0.6 + (1 - k) * 26, 0, Math.PI * 2);
    ctx.strokeStyle = `rgba(255, 255, 255, ${0.55 * k})`;
    ctx.lineWidth = 2.5 * k + 0.5;
    ctx.stroke();
  }

  function drawHud(state) {
    // end and hammer
    const endLabel = state.extra ? 'EXTRA END' : `END ${state.end} / ${state.totalEnds}`;
    text(endLabel, 64, 44, 25, PALETTE.text, 'left', '700');
    const hammer = state.throwOrder[state.throwOrder.length - 1];
    text(`Hammer: ${hammer === TEAM_YOU ? 'You' : 'CPU'}`, 64, 72, 16, PALETTE.muted, 'left', '500');

    // scoreboard pill
    const cx = 640;
    const top = 18;
    const w = 460;
    const h = 72;
    roundRect(ctx, cx - w / 2, top, w, h, 18);
    ctx.fillStyle = 'rgba(8, 18, 34, 0.82)';
    ctx.fill();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = PALETTE.panelEdge;
    ctx.stroke();
    const active = state.phase === 'aim' || state.phase === 'cpuCharge' ? state.turn : null;
    // You side
    ctx.beginPath();
    ctx.arc(cx - 196, top + 26, 7, 0, Math.PI * 2);
    ctx.fillStyle = PALETTE.you.base;
    ctx.fill();
    text('YOU', cx - 180, top + 31, 15, PALETTE.you.light, 'left', '700');
    text(String(state.scoreYou), cx - 118, top + 56, 36, PALETTE.text, 'center', '800');
    if (active === TEAM_YOU) {
      ctx.beginPath();
      ctx.moveTo(cx - 118, top + h + 7);
      ctx.lineTo(cx - 130, top + h + 7);
      ctx.lineTo(cx - 124, top + h - 2);
      ctx.closePath();
      ctx.fillStyle = PALETTE.gold;
      ctx.fill();
    }
    // dash
    text('\u2014', cx, top + 50, 30, PALETTE.muted, 'center', '500');
    // CPU side
    ctx.beginPath();
    ctx.arc(cx + 196, top + 26, 7, 0, Math.PI * 2);
    ctx.fillStyle = PALETTE.cpu.base;
    ctx.fill();
    text('CPU', cx + 180, top + 31, 15, PALETTE.cpu.light, 'right', '700');
    text(String(state.scoreCpu), cx + 118, top + 56, 36, PALETTE.text, 'center', '800');
    if (active === TEAM_CPU) {
      ctx.beginPath();
      ctx.moveTo(cx + 118, top + h + 7);
      ctx.lineTo(cx + 130, top + h + 7);
      ctx.lineTo(cx + 124, top + h - 2);
      ctx.closePath();
      ctx.fillStyle = PALETTE.gold;
      ctx.fill();
    }

    // stones remaining, right side
    text('STONES', 1216, 40, 15, PALETTE.muted, 'right', '700');
    const perTeam = state.extra ? 1 : GAME.stonesPerTeam;
    const dots = perTeam * 2;
    const gapX = 19;
    const startX = 1216 - (dots - 1) * gapX - 8;
    for (let i = 0; i < dots; i += 1) {
      const isYouDot = i < perTeam;
      const used = isYouDot ? perTeam - 1 - i >= state.leftYou : (i - perTeam) >= state.leftCpu;
      const x = startX + i * gapX;
      ctx.beginPath();
      ctx.arc(x, 62, 6.5, 0, Math.PI * 2);
      if (isYouDot) {
        ctx.fillStyle = used ? 'rgba(224, 74, 79, 0.22)' : PALETTE.you.base;
        ctx.fill();
        ctx.lineWidth = 1.5;
        ctx.strokeStyle = 'rgba(255, 170, 160, 0.7)';
        ctx.stroke();
      } else {
        ctx.fillStyle = used ? 'rgba(240, 193, 60, 0.2)' : PALETTE.cpu.base;
        ctx.fill();
        ctx.lineWidth = 1.5;
        ctx.strokeStyle = 'rgba(255, 230, 150, 0.7)';
        ctx.stroke();
      }
    }
  }

  function drawBanner(state) {
    if (!state.banner) return;
    ctx.font = `700 26px ${FONT}`;
    const width = ctx.measureText(state.banner).width + 72;
    const x = FIELD.width / 2 - width / 2;
    const y = 104;
    roundRect(ctx, x, y, width, 52, 26);
    ctx.fillStyle = 'rgba(8, 18, 34, 0.9)';
    ctx.fill();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = 'rgba(244, 200, 74, 0.65)';
    ctx.stroke();
    text(state.banner, FIELD.width / 2, y + 35, 26, PALETTE.gold, 'center', '700');
  }

  function drawPowerMeter(state) {
    const isYou = state.phase === 'aim';
    const w = 420;
    const x = FIELD.width / 2 - w / 2;
    const y = 640;
    const h = 20;
    roundRect(ctx, x - 8, y - 10, w + 16, h + 42, 14);
    ctx.fillStyle = 'rgba(6, 14, 28, 0.72)';
    ctx.fill();
    ctx.lineWidth = 1;
    ctx.strokeStyle = 'rgba(110, 170, 240, 0.25)';
    ctx.stroke();
    // meter track
    roundRect(ctx, x, y, w, h, 10);
    ctx.fillStyle = 'rgba(20, 34, 54, 0.9)';
    ctx.fill();
    // weight zones: draw and takeout
    const zone = (from, to, color) => {
      roundRect(ctx, x + from * w, y + 2, (to - from) * w, h - 4, 6);
      ctx.fillStyle = color;
      ctx.fill();
    };
    zone(0.7, 0.79, 'rgba(110, 220, 150, 0.35)');
    zone(0.87, 0.98, 'rgba(255, 140, 120, 0.32)');
    let power = 0;
    let label = 'POWER';
    let pct = '0%';
    if (isYou) {
      power = state.aim.power;
      pct = `${Math.round(power * 100)}%`;
      if (power > 0.005) {
        const fill = ctx.createLinearGradient(x, 0, x + w, 0);
        fill.addColorStop(0, '#63d6ff');
        fill.addColorStop(0.62, '#7ee6a8');
        fill.addColorStop(0.82, '#f4c84a');
        fill.addColorStop(1, '#ff7a6a');
        roundRect(ctx, x + 2, y + 2, Math.max(8, power * (w - 4)), h - 4, 8);
        ctx.fillStyle = fill;
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(x + 2 + power * (w - 4) - 1.5, y - 3, 3, h + 6);
      }
    } else {
      const plan = state.cpuPlan;
      const target = plan ? plan.power : 0.7;
      const progress = plan ? Math.max(0, Math.min(1, 1 - state.timer / GAME.cpuCharge)) : 1;
      power = target * progress;
      pct = `${Math.round(power * 100)}%`;
      label = 'CPU POWER';
      roundRect(ctx, x + 2, y + 2, Math.max(8, power * (w - 4)), h - 4, 8);
      ctx.fillStyle = PALETTE.cpu.base;
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(x + 2 + power * (w - 4) - 1.5, y - 3, 3, h + 6);
    }
    text(label, x, y - 18, 15, PALETTE.muted, 'left', '700');
    text(pct, x + w, y - 18, 15, PALETTE.text, 'right', '700');
    text('DRAW', x + 0.745 * w, y + h + 18, 12, 'rgba(150, 230, 180, 0.9)', 'center', '700');
    text('TAKEOUT', x + 0.925 * w, y + h + 18, 12, 'rgba(255, 170, 150, 0.9)', 'center', '700');
  }

  function drawHints(state) {
    let hint = '';
    if (state.phase === 'aim') hint = '\u2191 \u2193 aim  \u00b7  A D curl  \u00b7  hold SPACE to charge, release to throw';
    else if (state.phase === 'cpuCharge') hint = 'CPU is lining up the shot\u2026';
    else if (state.phase === 'slide') {
      if (state.turn === TEAM_YOU) hint = state.sweeping ? 'SWEEP!' : 'Hold SPACE to sweep \u2014 carries farther, curls less';
      else hint = "CPU's stone is on its way\u2026";
    }
    if (!hint) return;
    text(hint, FIELD.width / 2, 696, 18, state.sweeping ? PALETTE.accent : PALETTE.muted, 'center', '600');
  }

  function drawPanel(title, lines, prompt, titleColor) {
    const width = 640;
    const lineH = 32;
    const height = 190 + lines.length * lineH + 70;
    const x = (FIELD.width - width) / 2;
    const y = (FIELD.height - height) / 2;
    roundRect(ctx, x, y, width, height, 24);
    ctx.fillStyle = PALETTE.panel;
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = PALETTE.panelEdge;
    ctx.stroke();
    text(title, FIELD.width / 2, y + 84, 46, titleColor || PALETTE.text, 'center', '800');
    for (let i = 0; i < lines.length; i += 1) {
      text(lines[i], FIELD.width / 2, y + 138 + i * lineH, 21, PALETTE.muted, 'center', '500');
    }
    text(prompt, FIELD.width / 2, y + height - 40, 23, PALETTE.gold, 'center', '700');
  }

  function drawTitle(state, wins) {
    // Left panel so the house and stones on the right of the sheet stay visible.
    const width = 736;
    const height = 480;
    const x = 64;
    const y = 120;
    const cx = x + width / 2;
    roundRect(ctx, x, y, width, height, 26);
    ctx.fillStyle = 'rgba(7, 16, 32, 0.94)';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = PALETTE.panelEdge;
    ctx.stroke();
    // emblem: a tiny house with a stone on the button
    const ey = y + 64;
    const emblem = [[PALETTE.ringOuter, 34], [PALETTE.ringMid, 24], [PALETTE.ringInner, 14], [PALETTE.button, 6]];
    for (const [color, r] of emblem) {
      ctx.beginPath();
      ctx.arc(cx, ey, r, 0, Math.PI * 2);
      ctx.fillStyle = color;
      ctx.fill();
    }
    ctx.beginPath();
    ctx.arc(cx, ey, 9, 0, Math.PI * 2);
    ctx.fillStyle = PALETTE.you.base;
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = 'rgba(240, 248, 255, 0.9)';
    ctx.stroke();
    text('POLAR HOUSE', cx, y + 160, 60, PALETTE.text, 'center', '800');
    text('C U R L I N G', cx, y + 196, 21, PALETTE.accent, 'center', '700');
    const lines = [
      'Aim with \u2191 \u2193 (or the mouse)  \u00b7  Curl with A / D',
      'Hold SPACE or click to charge the meter, release to throw',
      'Hold SPACE while sliding to sweep: more weight, less curl',
      '8 stones an end \u00b7 2 ends \u00b7 closest to the button scores',
    ];
    for (let i = 0; i < lines.length; i += 1) {
      text(lines[i], cx, y + 246 + i * 32, 19, PALETTE.muted, 'center', '500');
    }
    text('Press SPACE or click to play', cx, y + height - 58, 24, PALETTE.gold, 'center', '700');
    if (wins > 0) text(`Wins so far: ${wins}`, cx, y + height - 24, 15, PALETTE.muted, 'center', '500');
  }

  function drawOver(state, wins) {
    ctx.fillStyle = 'rgba(4, 10, 22, 0.52)';
    ctx.fillRect(0, 0, FIELD.width, FIELD.height);
    const width = 680;
    const lineH = 32;
    const points = state.endPoints;
    const height = 360 + points.length * lineH;
    const x = (FIELD.width - width) / 2;
    const y = Math.max(30, (FIELD.height - height) / 2);
    roundRect(ctx, x, y, width, height, 26);
    ctx.fillStyle = 'rgba(7, 16, 32, 0.95)';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = PALETTE.panelEdge;
    ctx.stroke();
    const title = state.winner === TEAM_YOU ? 'You win!' : state.winner === TEAM_CPU ? 'CPU wins' : 'Draw';
    const color = state.winner === TEAM_YOU ? PALETTE.gold : state.winner === TEAM_CPU ? PALETTE.you.light : PALETTE.accent;
    text(title, FIELD.width / 2, y + 76, 48, color, 'center', '800');
    // final score with team dots
    const sy = y + 156;
    text(String(state.scoreYou), FIELD.width / 2 - 96, sy, 64, PALETTE.text, 'center', '800');
    text('\u2014', FIELD.width / 2, sy - 4, 44, PALETTE.muted, 'center', '600');
    text(String(state.scoreCpu), FIELD.width / 2 + 96, sy, 64, PALETTE.text, 'center', '800');
    ctx.beginPath();
    ctx.arc(FIELD.width / 2 - 168, sy - 20, 8, 0, Math.PI * 2);
    ctx.fillStyle = PALETTE.you.base;
    ctx.fill();
    ctx.beginPath();
    ctx.arc(FIELD.width / 2 + 168, sy - 20, 8, 0, Math.PI * 2);
    ctx.fillStyle = PALETTE.cpu.base;
    ctx.fill();
    text('YOU', FIELD.width / 2 - 168, sy + 6, 14, PALETTE.you.light, 'center', '700');
    text('CPU', FIELD.width / 2 + 168, sy + 6, 14, PALETTE.cpu.light, 'center', '700');
    // end by end
    for (let i = 0; i < points.length; i += 1) {
      const ep = points[i];
      const label = `${ep.extra ? 'Extra end' : `End ${ep.end}`}   \u2014   You ${ep.you}  \u00b7  CPU ${ep.cpu}`;
      text(label, FIELD.width / 2, y + 228 + i * lineH, 21, PALETTE.muted, 'center', '500');
    }
    text('Press SPACE or click to play again', FIELD.width / 2, y + height - 48, 23, PALETTE.gold, 'center', '700');
    if (wins > 0) text(`Wins: ${wins}`, FIELD.width / 2, y + height - 18, 14, PALETTE.muted, 'center', '500');
  }

  /** Paint one frame. `extra` carries { wins } for the title and over screens. */
  function draw(state, screen, extra) {
    const wins = extra && typeof extra.wins === 'number' ? extra.wins : 0;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = PALETTE.arena;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.setTransform(view.scale, 0, 0, view.scale, view.x, view.y);
    ctx.drawImage(backdrop, 0, 0);

    // resting stones first, the moving stone on top
    const stones = state.stones;
    for (let pass = 0; pass < 2; pass += 1) {
      for (let i = 0; i < stones.length; i += 1) {
        const s = stones[i];
        if (!s.active) continue;
        if ((pass === 1) !== !!s.moving) continue;
        drawStone(s);
      }
    }
    drawImpact(state);
    if (state.sweeping) drawSweep(state);
    if (screen === SCREEN_PLAY && (state.phase === 'aim' || state.phase === 'cpuCharge')) drawAim(state);

    if (screen === SCREEN_TITLE) {
      drawTitle(state, wins);
      return;
    }
    drawHud(state);
    if (screen === SCREEN_PLAY) {
      if (state.phase === 'aim' || state.phase === 'cpuCharge') drawPowerMeter(state);
      drawHints(state);
      drawBanner(state);
    } else if (screen === SCREEN_PAUSED) {
      drawPanel('Paused', ['The ice will wait.'], 'Press P to resume');
    } else if (screen === SCREEN_OVER) {
      drawOver(state, wins);
    }
  }

  /** Canvas clientY -> field y, for mouse aiming. */
  function toFieldY(clientY) {
    const rect = canvas.getBoundingClientRect();
    if (rect.height === 0) return null;
    const ratio = canvas.height / rect.height;
    return ((clientY - rect.top) * ratio - view.y) / view.scale;
  }

  resize();
  window.addEventListener('resize', resize);
  return { draw, toFieldY };
}
