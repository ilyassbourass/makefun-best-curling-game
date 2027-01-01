// The screenshot scenes behind ?shot=start|play|end. Each plays the real rules forward from a
// fresh world with a simple autopilot that throws at the house, so the frame is what a real
// game looks like and the same seed always gives the same frame. The scenes paint twice and
// set window.__shotReady, like the kit's starter.
import { HOUSE, PHYS, SHEET, STEP } from './config.js';
import { TEAM_YOU } from './world.js';
import { SCREEN_OVER, SCREEN_PLAY, SCREEN_TITLE } from './render.js';

/** Deterministic plan for a staged player throw: draw weight toward the button. */
function drawPlan(state) {
  const idx = state.end * 16 + state.throwIndex;
  const curl = idx % 2 === 0 ? 1 : -1;
  const targetX = HOUSE.x + ((idx % 3) - 1) * 16;
  const targetY = HOUSE.y + ((idx % 4) - 1.5) * 18;
  const v0 = Math.sqrt(2 * PHYS.decel * Math.max(200, targetX - SHEET.startX));
  const tStop = v0 / PHYS.decel;
  let lane = targetY - 0.5 * PHYS.curl * curl * tStop * tStop;
  lane = Math.min(462, Math.max(258, lane));
  return { lane, power: (v0 - PHYS.vMin) / (PHYS.vMax - PHYS.vMin), curl };
}

/** From an aiming state, line up the draw plan and hold the meter at draw weight. */
function chargeToDraw(world, state) {
  const plan = drawPlan(state);
  for (let i = 0; i < 1200 && state.phase === 'aim'; i += 1) {
    const a = state.aim;
    const curl = a.curl === plan.curl ? 0 : plan.curl;
    if (Math.abs(a.lane - plan.lane) > 2) {
      world.step(STEP, { move: a.lane < plan.lane ? 1 : -1, space: false, curl }, false);
      continue;
    }
    if (a.power < 0.705) {
      world.step(STEP, { move: 0, space: true, curl: 0 }, false);
      continue;
    }
    break;
  }
}

/** Autopilot for the player's turns: steer the lane, set curl, charge and release on weight. */
function autoControls(state) {
  if (state.phase === 'aim' && state.turn === TEAM_YOU) {
    const plan = drawPlan(state);
    const a = state.aim;
    const curl = a.curl === plan.curl ? 0 : plan.curl;
    if (Math.abs(a.lane - plan.lane) > 2.5) return { move: a.lane < plan.lane ? 1 : -1, space: false, curl };
    if (a.charging && a.power >= plan.power && a.dir === 1) return { move: 0, space: false, curl: 0 };
    return { move: 0, space: true, curl };
  }
  return { move: 0, space: false, curl: 0 };
}

/**
 * Set `world` to the named scene (start, play or end; any other name is start) and return the
 * screen to draw over it and the wins number to show.
 */
export function stageShot(name, world) {
  const state = world.state;
  world.reset();

  if (name === 'end') {
    // Play a whole match with the autopilot until someone has won.
    let guard = 0;
    while (guard < 120000 && state.phase !== 'over') {
      world.step(STEP, autoControls(state), false);
      guard += 1;
    }
    return { screen: SCREEN_OVER, wins: 2 };
  }

  if (name === 'play') {
    // Six stones down, the player's turn to aim; charge the meter to a draw weight and hold.
    let guard = 0;
    while (guard < 40000 && !(state.throwIndex === 6 && state.phase === 'aim')) {
      world.step(STEP, autoControls(state), false);
      guard += 1;
    }
    chargeToDraw(world, state);
    return { screen: SCREEN_PLAY, wins: 1 };
  }

  if (name === 'sweep') {
    // Second end, the player's hammer: simulate to the last throw, deliver a draw and sweep
    // it through the house so the frame shows the brush trail, both teams' stones and the score.
    let guard = 0;
    while (guard < 80000 && !(state.end === 2 && state.throwIndex === 7 && state.phase === 'aim')) {
      world.step(STEP, autoControls(state), false);
      guard += 1;
    }
    chargeToDraw(world, state);
    world.step(STEP, { move: 0, space: false, curl: 0 }, false); // release the stone
    for (let i = 0; i < 900 && state.phase === 'slide'; i += 1) {
      const cur = state.current;
      const x = cur ? cur.x : 0;
      const sweepNow = !!(cur && cur.active && cur.moving && cur.team === TEAM_YOU && x > 800);
      world.step(STEP, { move: 0, space: sweepNow, curl: 0 }, false);
      if (sweepNow && cur && cur.active && cur.moving && cur.x >= 930) break;
    }
    return { screen: SCREEN_PLAY, wins: 1 };
  }

  // start: a few stones already in the house behind the title panel.
  let guard = 0;
  while (guard < 12000 && !(state.throwIndex === 3 && state.phase !== 'slide')) {
    world.step(STEP, autoControls(state), false);
    guard += 1;
  }
  return { screen: SCREEN_TITLE, wins: 2 };
}
