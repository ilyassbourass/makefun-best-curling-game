// Boot and the one loop: input is read every frame, the world advances in fixed 1/60 s steps
// (several in a slow frame, none in a fast one), and the renderer paints what is there. The
// game moves between four screens: title, play, paused and game over.
//
// ?seed=N fixes the CPU's misses and the backdrop texture. ?shot=start|play|end (with &seed=N)
// stages that scene instead of running the loop, paints it twice and sets window.__shotReady
// for a screenshot.
import { STEP, WINS_KEY } from './config.js';
import { createRandom } from './random.js';
import {
  createWorld,
  EVENT_KNOCK,
  EVENT_OVER,
  EVENT_SCORE,
  EVENT_THROW,
  EVENT_TURN,
  TEAM_CPU,
  TEAM_YOU,
} from './world.js';
import { createInput } from './input.js';
import { createAudio } from './audio.js';
import { createRenderer, SCREEN_OVER, SCREEN_PAUSED, SCREEN_PLAY, SCREEN_TITLE } from './render.js';
import { stageShot } from './shots.js';

/** The longest frame the loop catches up on; a longer stall (a hidden tab) is dropped. */
const MAX_FRAME = 0.25;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const world = createWorld(createRandom(seed));
const renderer = createRenderer(canvas);
const audio = createAudio();

function readWins() {
  try {
    return Number.parseInt(window.localStorage.getItem(WINS_KEY) ?? '0', 10) || 0;
  } catch {
    return 0;
  }
}

function saveWins(value) {
  try {
    window.localStorage.setItem(WINS_KEY, String(value));
  } catch {
    // Storage can be off (private windows): wins then last this visit only.
  }
}

let wins = readWins();

function runShot(name) {
  const scene = stageShot(name, world);
  wins = scene.wins;
  // Paint twice right away so the frame is complete even in a background tab where
  // requestAnimationFrame is throttled, then mark the shot ready.
  renderer.draw(world.state, scene.screen, { wins });
  renderer.draw(world.state, scene.screen, { wins });
  window.__shotReady = true;
  requestAnimationFrame(() => renderer.draw(world.state, scene.screen, { wins }));
}

function runGame() {
  const input = createInput(canvas);
  let screen = SCREEN_TITLE;
  let accumulator = 0;
  let last = performance.now();
  let sweptLast = false;

  // Screen readers (and anyone watching the page's text) hear the screen changes and results.
  function announce(message) {
    status.textContent = message;
  }

  function startMatch() {
    world.reset();
    accumulator = 0;
    screen = SCREEN_PLAY;
    input.suppressHold();
    audio.unlock();
    announce('End 1. Your turn. Aim with up and down, curl with A or D, hold Space to charge, release to throw.');
  }

  function finishMatch() {
    screen = SCREEN_OVER;
    audio.hush();
    const st = world.state;
    if (st.winner === TEAM_YOU) {
      wins += 1;
      saveWins(wins);
      audio.win();
      announce(`You win ${st.scoreYou} to ${st.scoreCpu}. Press Space or click to play again.`);
    } else if (st.winner === TEAM_CPU) {
      audio.lose();
      announce(`CPU wins ${st.scoreCpu} to ${st.scoreYou}. Press Space or click to play again.`);
    } else {
      announce(`A draw at ${st.scoreYou} all. Press Space or click to play again.`);
    }
  }

  function handleActions() {
    const confirm = input.takeConfirm();
    const pause = input.takePause();
    if (screen === SCREEN_TITLE || screen === SCREEN_OVER) {
      if (confirm) startMatch();
      return;
    }
    if (pause) {
      if (screen === SCREEN_PLAY) {
        screen = SCREEN_PAUSED;
        audio.hush();
        announce('Paused.');
      } else if (screen === SCREEN_PAUSED) {
        screen = SCREEN_PLAY;
        announce('Playing.');
      }
    } else if (confirm && screen === SCREEN_PAUSED) {
      screen = SCREEN_PLAY;
      announce('Playing.');
    }
  }

  function controls() {
    const pointerY = input.pointerY();
    let pointerLane = null;
    if (pointerY !== null) {
      const y = renderer.toFieldY(pointerY);
      if (typeof y === 'number' && Number.isFinite(y)) pointerLane = y;
    }
    return { move: input.move(), space: input.space(), curl: input.takeCurl(), pointerLane };
  }

  function step() {
    const events = world.step(STEP, controls(), false);
    const st = world.state;
    if (events & EVENT_THROW) {
      audio.throwStone();
      announce(st.turn === TEAM_YOU ? 'Stone away.' : 'CPU throws.');
    }
    if (events & EVENT_KNOCK) audio.knock(st.impact.power);
    if (events & EVENT_SCORE) {
      audio.score();
      announce(st.banner);
    }
    if (events & EVENT_TURN) {
      if (st.turn === TEAM_YOU) announce('Your turn. Aim with up and down, curl with A or D, hold Space to charge.');
      else announce('CPU is lining up the shot.');
    }
    if (st.sweeping !== sweptLast) {
      audio.sweep(st.sweeping);
      sweptLast = st.sweeping;
    }
    if (events & EVENT_OVER) finishMatch();
  }

  function frame(now) {
    requestAnimationFrame(frame);
    accumulator += Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    handleActions();
    if (screen === SCREEN_PLAY) {
      while (accumulator >= STEP && screen === SCREEN_PLAY) {
        step();
        accumulator -= STEP;
      }
    } else {
      accumulator = 0;
    }
    renderer.draw(world.state, screen, { wins });
  }

  // Leaving the tab pauses a running end rather than letting the CPU throw unseen.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      audio.hush();
      announce('Paused.');
    }
  });

  announce('Polar House Curling. Press Space or click to play.');
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
