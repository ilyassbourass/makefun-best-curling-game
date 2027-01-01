// Polar House Curling — the rules and the state, with no drawing and no browser in it.
// A match is two ends of four stones a side (plus an extra end if tied). The player throws
// first in end 1 so the CPU has the hammer; end 2 reverses the order. Every throw is one of:
// aim -> charge (power bounces 0..1 while Space is held) -> slide (hold Space to sweep: the
// stone runs farther and curls less) -> settle -> next throw. Stones that stop before the near
// hog line or leave the sheet are out; the team with the stone closest to the button scores one
// point for each of its stones that is closer than the other team's closest.
//
// step(dt, controls, harmless) advances one fixed step and returns EVENT_* bit flags, so the
// caller can react (sound, announcements) without the world knowing about screens.
// controls: { move: -1|0|1, space: boolean, curl: -1|0|1, pointerLane: number|null }
import { AIM, CPU, GAME, HOUSE, PHYS, SHEET, STONE } from './config.js';

export const TEAM_YOU = 'you';
export const TEAM_CPU = 'cpu';

export const EVENT_THROW = 1;
export const EVENT_KNOCK = 2;
export const EVENT_SETTLE = 4;
export const EVENT_TURN = 8;
export const EVENT_SCORE = 16;
export const EVENT_END = 32;
export const EVENT_OVER = 64;

const START_X = STONE.startX;
const R = STONE.radius;
const DIAMETER_SQ = (R * 2) * (R * 2);

function houseDistance(stone) {
  const dx = stone.x - HOUSE.x;
  const dy = stone.y - HOUSE.y;
  return Math.sqrt(dx * dx + dy * dy);
}

/** The order of throws for an end: first team listed throws stones 1, 3, 5, 7. */
function orderFor(end, extra) {
  if (extra) return [TEAM_YOU, TEAM_CPU];
  const first = end === 1 ? TEAM_YOU : TEAM_CPU;
  const second = first === TEAM_YOU ? TEAM_CPU : TEAM_YOU;
  const order = [];
  for (let i = 0; i < GAME.stonesPerTeam * 2; i += 1) order.push(i % 2 === 0 ? first : second);
  return order;
}

export function createWorld(random) {
  const pool = [];
  for (let i = 0; i < GAME.poolSize; i += 1) {
    pool.push({ active: false, team: TEAM_YOU, x: 0, y: 0, vx: 0, vy: 0, curl: 1, moving: false, sweeping: false, id: 0 });
  }
  const state = {
    phase: 'aim', // aim | cpuCharge | slide | settle | score | over
    turn: TEAM_YOU,
    end: 1,
    totalEnds: GAME.ends,
    extra: false,
    scoreYou: 0,
    scoreCpu: 0,
    endPoints: [],
    throwOrder: [],
    throwIndex: 0,
    stones: pool,
    nextSlot: 0,
    current: null,
    aim: { lane: SHEET.centerY, curl: 1, power: 0, dir: 1, charging: false },
    cpuPlan: null,
    sweeping: false,
    timer: 0,
    elapsed: 0,
    banner: '',
    lastEnd: null,
    winner: null,
    leftYou: GAME.stonesPerTeam,
    leftCpu: GAME.stonesPerTeam,
    impact: { x: 0, y: 0, power: 0, ttl: 0 },
  };

  function beginAim() {
    state.turn = TEAM_YOU;
    state.phase = 'aim';
    state.cpuPlan = null;
    state.aim.power = 0;
    state.aim.dir = 1;
    state.aim.charging = false;
  }

  /** Pick the CPU's next throw: take out the player's shot stone or draw to the house. */
  function planCpu() {
    const inHouse = (s) => houseDistance(s) <= HOUSE.radius;
    const nearest = (list) => list.slice().sort((a, b) => houseDistance(a) - houseDistance(b))[0] || null;
    const yours = pool.filter((s) => s.active && s.team === TEAM_YOU);
    const ours = pool.filter((s) => s.active && s.team === TEAM_CPU);
    const youShot = nearest(yours.filter(inHouse));
    const cpuShot = nearest(ours.filter(inHouse));
    const goTakeout = youShot !== null && (cpuShot === null || houseDistance(youShot) < houseDistance(cpuShot)) && random() < CPU.takeoutChance;
    let curl = random() < 0.5 ? 1 : -1;
    let lane = 0;
    let power = 0;
    if (goTakeout) {
      // Hit the player's shot stone: enough weight to still be moving fast at the hit.
      const vHit = 235 + random() * 55;
      const distance = Math.max(120, youShot.x - START_X);
      const v0 = Math.min(PHYS.vMax, Math.sqrt(vHit * vHit + 2 * PHYS.decel * distance));
      const vAt = Math.sqrt(Math.max(1, v0 * v0 - 2 * PHYS.decel * distance));
      const tHit = (v0 - vAt) / PHYS.decel;
      lane = youShot.y - 0.5 * PHYS.curl * curl * tHit * tHit;
      if (lane < AIM.laneMin || lane > AIM.laneMax) {
        curl = -curl;
        lane = youShot.y - 0.5 * PHYS.curl * curl * tHit * tHit;
      }
      power = (v0 - PHYS.vMin) / (PHYS.vMax - PHYS.vMin);
    } else {
      // Draw: land around the button (a touch either side) with a little weight error.
      const targetX = HOUSE.x + (random() * 2 - 1) * 12;
      const targetY = HOUSE.y + (random() * 2 - 1) * 26;
      const v0 = Math.sqrt(2 * PHYS.decel * Math.max(200, targetX - START_X));
      const tStop = v0 / PHYS.decel;
      lane = targetY - 0.5 * PHYS.curl * curl * tStop * tStop;
      if (lane < AIM.laneMin || lane > AIM.laneMax) {
        curl = -curl;
        lane = targetY - 0.5 * PHYS.curl * curl * tStop * tStop;
      }
      power = (v0 - PHYS.vMin) / (PHYS.vMax - PHYS.vMin);
    }
    lane += (random() * 2 - 1) * CPU.noise;
    state.cpuPlan = {
      lane: Math.min(AIM.laneMax, Math.max(AIM.laneMin, lane)),
      power: Math.min(0.99, Math.max(0.05, power)),
      curl,
    };
  }

  function beginCpuCharge() {
    state.turn = TEAM_CPU;
    planCpu();
    state.phase = 'cpuCharge';
    state.timer = GAME.cpuCharge;
  }

  function startEnd(end, extra) {
    state.end = end;
    state.extra = !!extra;
    state.throwOrder = orderFor(end, extra);
    state.throwIndex = 0;
    for (const s of pool) {
      s.active = false;
      s.moving = false;
      s.vx = 0;
      s.vy = 0;
    }
    state.nextSlot = 0;
    state.current = null;
    state.cpuPlan = null;
    state.sweeping = false;
    state.timer = 0;
    state.banner = '';
    const perTeam = extra ? 1 : GAME.stonesPerTeam;
    state.leftYou = perTeam;
    state.leftCpu = perTeam;
    if (state.throwOrder[0] === TEAM_YOU) beginAim();
    else beginCpuCharge();
  }

  function reset() {
    state.endPoints.length = 0;
    state.scoreYou = 0;
    state.scoreCpu = 0;
    state.winner = null;
    state.lastEnd = null;
    state.impact.ttl = 0;
    state.aim.lane = SHEET.centerY;
    state.aim.curl = 1;
    startEnd(1, false);
  }

  function spawnStone(team, lane, power, curl) {
    const v0 = PHYS.vMin + (PHYS.vMax - PHYS.vMin) * power;
    const stone = pool[state.nextSlot % pool.length];
    state.nextSlot += 1;
    stone.active = true;
    stone.team = team;
    stone.x = START_X;
    stone.y = lane;
    stone.vx = v0;
    stone.vy = 0;
    stone.curl = curl;
    stone.moving = v0 > PHYS.stopSpeed;
    stone.sweeping = false;
    stone.id = state.nextSlot;
    state.current = stone;
    if (team === TEAM_YOU) state.leftYou = Math.max(0, state.leftYou - 1);
    else state.leftCpu = Math.max(0, state.leftCpu - 1);
    return stone;
  }

  function stepAim(dt, controls) {
    const a = state.aim;
    if (controls) {
      if (typeof controls.pointerLane === 'number') a.lane = controls.pointerLane;
      else if (controls.move) a.lane += controls.move * AIM.moveSpeed * dt;
      if (controls.curl === -1 || controls.curl === 1) a.curl = controls.curl;
    }
    a.lane = Math.min(AIM.laneMax, Math.max(AIM.laneMin, a.lane));
    if (controls && controls.space) {
      a.charging = true;
      a.power += a.dir * AIM.powerRate * dt;
      if (a.power >= 1) {
        a.power = 1;
        a.dir = -1;
      } else if (a.power <= 0) {
        a.power = 0;
        a.dir = 1;
      }
    } else if (a.charging) {
      // Released: throw with whatever the meter reads.
      a.charging = false;
      const power = a.power;
      spawnStone(TEAM_YOU, a.lane, power, a.curl);
      state.phase = 'slide';
      state.sweeping = false;
      a.power = 0;
      a.dir = 1;
      return EVENT_THROW;
    }
    return 0;
  }

  function integrate(stone, dt) {
    const speed = Math.sqrt(stone.vx * stone.vx + stone.vy * stone.vy);
    if (speed > 0) {
      const decel = stone.sweeping ? PHYS.sweepDecel : PHYS.decel;
      const next = Math.max(0, speed - decel * dt);
      const scale = next / speed;
      stone.vx *= scale;
      stone.vy *= scale;
      stone.vy += PHYS.curl * stone.curl * (stone.sweeping ? PHYS.sweepCurlFactor : 1) * dt;
    }
    stone.x += stone.vx * dt;
    stone.y += stone.vy * dt;
  }

  /** Equal-mass stone collisions: separate overlaps, exchange normal velocity. */
  function collide() {
    let events = 0;
    for (let pass = 0; pass < 2; pass += 1) {
      for (let i = 0; i < pool.length; i += 1) {
        const a = pool[i];
        if (!a.active) continue;
        for (let j = i + 1; j < pool.length; j += 1) {
          const b = pool[j];
          if (!b.active) continue;
          const dx = b.x - a.x;
          const dy = b.y - a.y;
          const d2 = dx * dx + dy * dy;
          if (d2 >= DIAMETER_SQ || d2 <= 1e-6) continue;
          const d = Math.sqrt(d2);
          const nx = dx / d;
          const ny = dy / d;
          const overlap = R * 2 - d;
          a.x -= nx * overlap * 0.5;
          a.y -= ny * overlap * 0.5;
          b.x += nx * overlap * 0.5;
          b.y += ny * overlap * 0.5;
          const rel = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
          if (rel < 0) {
            const impulse = -(1 + PHYS.restitution) * rel * 0.5;
            a.vx -= impulse * nx;
            a.vy -= impulse * ny;
            b.vx += impulse * nx;
            b.vy += impulse * ny;
            a.moving = Math.sqrt(a.vx * a.vx + a.vy * a.vy) > PHYS.stopSpeed;
            b.moving = Math.sqrt(b.vx * b.vx + b.vy * b.vy) > PHYS.stopSpeed;
            const knock = -rel;
            if (pass === 0 && knock > PHYS.knockEvent) {
              state.impact.x = a.x + nx * R;
              state.impact.y = a.y + ny * R;
              state.impact.power = Math.min(1, knock / 320);
              state.impact.ttl = 0.45;
              events |= EVENT_KNOCK;
            }
          }
        }
      }
    }
    return events;
  }

  function stepSlide(dt, controls) {
    let events = 0;
    const cur = state.current;
    let sweeping = false;
    if (cur && cur.active && cur.moving && cur.team === TEAM_YOU) sweeping = !!(controls && controls.space);
    state.sweeping = sweeping;
    for (const stone of pool) {
      if (!stone.active || !stone.moving) continue;
      stone.sweeping = stone === cur && sweeping;
      integrate(stone, dt);
    }
    events |= collide();
    let anyMoving = false;
    for (const stone of pool) {
      if (!stone.active) continue;
      if (stone.x > SHEET.backX || stone.y < SHEET.top + 2 || stone.y > SHEET.bottom - 2) {
        stone.active = false;
        stone.moving = false;
        stone.vx = 0;
        stone.vy = 0;
        continue;
      }
      if (stone.moving) {
        if (Math.sqrt(stone.vx * stone.vx + stone.vy * stone.vy) <= PHYS.stopSpeed) {
          stone.moving = false;
          stone.vx = 0;
          stone.vy = 0;
          if (stone.x < SHEET.hogNear) stone.active = false; // hogged: never crossed the line
        } else anyMoving = true;
      }
    }
    if (!anyMoving) {
      state.phase = 'settle';
      state.timer = GAME.settleDelay;
      state.sweeping = false;
      events |= EVENT_SETTLE;
    }
    return events;
  }

  function stepSettle(dt) {
    state.timer -= dt;
    if (state.timer > 0) return 0;
    state.throwIndex += 1;
    if (state.throwIndex >= state.throwOrder.length) return beginScore();
    if (state.throwOrder[state.throwIndex] === TEAM_YOU) beginAim();
    else beginCpuCharge();
    return EVENT_TURN;
  }

  function computeEndScore() {
    const inside = [];
    for (const stone of pool) {
      if (!stone.active) continue;
      const d = houseDistance(stone);
      if (d <= HOUSE.radius) inside.push({ team: stone.team, d });
    }
    inside.sort((a, b) => a.d - b.d);
    if (inside.length === 0) return { you: 0, cpu: 0 };
    const team = inside[0].team;
    let points = 0;
    for (const entry of inside) {
      if (entry.team !== team) break;
      points += 1;
    }
    return team === TEAM_YOU ? { you: points, cpu: 0 } : { you: 0, cpu: points };
  }

  function beginScore() {
    const points = computeEndScore();
    state.scoreYou += points.you;
    state.scoreCpu += points.cpu;
    state.endPoints.push({ end: state.end, extra: state.extra, you: points.you, cpu: points.cpu });
    state.lastEnd = { end: state.end, extra: state.extra, you: points.you, cpu: points.cpu };
    if (points.you > 0) state.banner = state.extra ? `You steal the extra end with ${points.you}!` : `You score ${points.you}!`;
    else if (points.cpu > 0) state.banner = state.extra ? `CPU steals the extra end with ${points.cpu}.` : `CPU scores ${points.cpu}.`;
    else state.banner = 'Blank end — nothing on the board.';
    state.phase = 'score';
    state.timer = GAME.scoreDelay;
    state.sweeping = false;
    return EVENT_SCORE;
  }

  function stepScore(dt) {
    state.timer -= dt;
    if (state.timer > 0) return 0;
    state.banner = '';
    if (state.end < state.totalEnds) {
      startEnd(state.end + 1, false);
      return EVENT_END;
    }
    if (!state.extra) {
      if (state.scoreYou === state.scoreCpu) {
        startEnd(state.totalEnds + 1, true);
        state.banner = 'Tied — extra end!';
        return EVENT_END;
      }
    } else if (state.scoreYou === state.scoreCpu) {
      state.winner = 'draw';
      state.phase = 'over';
      return EVENT_OVER;
    }
    state.winner = state.scoreYou > state.scoreCpu ? TEAM_YOU : TEAM_CPU;
    state.phase = 'over';
    return EVENT_OVER;
  }

  function step(dt, controls, harmless) {
    state.elapsed += dt;
    if (harmless) return 0;
    if (state.impact.ttl > 0) state.impact.ttl = Math.max(0, state.impact.ttl - dt);
    switch (state.phase) {
      case 'aim':
        return stepAim(dt, controls);
      case 'cpuCharge':
        state.timer -= dt;
        if (state.timer <= 0 && state.cpuPlan) {
          const plan = state.cpuPlan;
          spawnStone(TEAM_CPU, plan.lane, plan.power, plan.curl);
          state.phase = 'slide';
          state.sweeping = false;
          return EVENT_THROW;
        }
        return 0;
      case 'slide':
        return stepSlide(dt, controls);
      case 'settle':
        return stepSettle(dt);
      case 'score':
        return stepScore(dt);
      default:
        return 0;
    }
  }

  reset();
  return { state, reset, step };
}
