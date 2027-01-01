// Headless rules checks for Polar House Curling: no browser, no canvas, just the world.
// Run with: node --test test/sim.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { createWorld, TEAM_YOU, TEAM_CPU, EVENT_OVER, EVENT_SCORE } from '../game/src/world.js';
import { createRandom } from '../game/src/random.js';
import { HOUSE, PHYS, SHEET } from '../game/src/config.js';

const STEP = 1 / 60;

function planDraw(state) {
  const idx = state.end * 16 + state.throwIndex;
  const curl = idx % 2 === 0 ? 1 : -1;
  const targetX = HOUSE.x + ((idx % 3) - 1) * 16;
  const targetY = HOUSE.y + ((idx % 4) - 1.5) * 18;
  const v0 = Math.sqrt(2 * PHYS.decel * Math.max(200, targetX - SHEET.startX));
  const tStop = v0 / PHYS.decel;
  const lane = Math.min(462, Math.max(258, targetY - 0.5 * PHYS.curl * curl * tStop * tStop));
  return { lane, power: (v0 - PHYS.vMin) / (PHYS.vMax - PHYS.vMin), curl };
}

function autoControls(state) {
  if (state.phase === 'aim' && state.turn === TEAM_YOU) {
    const plan = planDraw(state);
    const a = state.aim;
    const curl = a.curl === plan.curl ? 0 : plan.curl;
    if (Math.abs(a.lane - plan.lane) > 2.5) return { move: a.lane < plan.lane ? 1 : -1, space: false, curl };
    if (a.charging && a.power >= plan.power && a.dir === 1) return { move: 0, space: false, curl: 0 };
    return { move: 0, space: true, curl };
  }
  return { move: 0, space: false, curl: 0 };
}

function playMatch(seed, maxSteps = 150000) {
  const world = createWorld(createRandom(seed));
  const state = world.state;
  let steps = 0;
  let scoreEvents = 0;
  let overEvents = 0;
  while (steps < maxSteps && state.phase !== 'over') {
    const events = world.step(STEP, autoControls(state), false);
    if (events & EVENT_SCORE) scoreEvents += 1;
    if (events & EVENT_OVER) overEvents += 1;
    steps += 1;
  }
  return { state, steps, scoreEvents, overEvents };
}

test('a match finishes and scores add up, for many seeds', () => {
  for (const seed of [1, 2, 3, 7, 42, 99, 1234]) {
    const { state, steps, scoreEvents, overEvents } = playMatch(seed);
    assert.equal(state.phase, 'over', `seed ${seed} reached over (steps ${steps})`);
    assert.equal(overEvents, 1, 'one EVENT_OVER');
    assert.equal(scoreEvents, state.endPoints.length, 'one EVENT_SCORE per scored end');
    assert.ok(state.endPoints.length >= 2 && state.endPoints.length <= 3);
    let you = 0;
    let cpu = 0;
    for (const ep of state.endPoints) {
      assert.ok(ep.you === 0 || ep.cpu === 0, 'only one team scores an end');
      assert.ok(ep.you >= 0 && ep.you <= 4 && ep.cpu >= 0 && ep.cpu <= 4);
      you += ep.you;
      cpu += ep.cpu;
    }
    assert.equal(state.scoreYou, you);
    assert.equal(state.scoreCpu, cpu);
    if (state.winner === 'draw') assert.equal(state.scoreYou, state.scoreCpu);
    else if (state.winner === TEAM_YOU) assert.ok(state.scoreYou > state.scoreCpu);
    else assert.ok(state.scoreCpu > state.scoreYou);
  }
});

test('the same seed gives the same match', () => {
  const a = playMatch(2027);
  const b = playMatch(2027);
  assert.equal(a.state.scoreYou, b.state.scoreYou);
  assert.equal(a.state.scoreCpu, b.state.scoreCpu);
  assert.equal(a.state.winner, b.state.winner);
  assert.deepEqual(a.state.endPoints, b.state.endPoints);
  assert.equal(a.steps, b.steps);
});

test('stones stay on the sheet or are removed, never NaN', () => {
  const world = createWorld(createRandom(5));
  const state = world.state;
  for (let i = 0; i < 40000 && state.phase !== 'over'; i += 1) {
    world.step(STEP, autoControls(state), false);
    for (const s of state.stones) {
      if (!s.active) continue;
      assert.ok(Number.isFinite(s.x) && Number.isFinite(s.y), 'finite position');
      assert.ok(s.x <= SHEET.backX + 40 && s.x >= SHEET.startX - 10, 'x inside the sheet');
      assert.ok(s.y >= SHEET.top - 6 && s.y <= SHEET.bottom + 6, 'y inside the sheet');
      if (!s.moving) assert.ok(s.x >= SHEET.hogNear, 'a stone at rest never stays behind the hog line');
    }
  }
});

test('a stone released at zero power is hogged and removed', () => {
  const world = createWorld(createRandom(11));
  const state = world.state;
  world.step(STEP, { move: 0, space: true, curl: 0 }, false);
  world.step(STEP, { move: 0, space: false, curl: 0 }, false);
  assert.equal(state.phase, 'slide');
  let guard = 0;
  while (state.phase === 'slide' && guard < 600) {
    world.step(STEP, { move: 0, space: false, curl: 0 }, false);
    guard += 1;
  }
  assert.equal(state.phase, 'settle');
  assert.equal(state.stones.filter((s) => s.active).length, 0, 'the weak stone was removed');
  assert.equal(state.turn, TEAM_YOU);
});

test('the CPU gets at least one stone in the house when the player throws nothing at it', () => {
  // With the player's throws deliberately weak, the CPU's draws should score.
  const world = createWorld(createRandom(21));
  const state = world.state;
  let steps = 0;
  while (steps < 120000 && state.phase !== 'over') {
    let controls = { move: 0, space: false, curl: 0 };
    if (state.phase === 'aim') {
      // tap space for a single frame: near-zero power, hogged every time
      controls = { move: 0, space: state.aim.charging === false && state.aim.power === 0, curl: 0 };
    }
    world.step(STEP, controls, false);
    steps += 1;
  }
  assert.equal(state.phase, 'over');
  assert.ok(state.scoreCpu >= 1, `CPU scored something (${state.scoreCpu})`);
});
