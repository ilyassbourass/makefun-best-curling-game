// Polar House Curling — every tuning number and colour in one place.
// The playfield is a fixed 1280x720 logical area; the renderer scales it to the window, so no
// rule below depends on the screen size. Units are pixels and seconds.

export const FIELD = { width: 1280, height: 720 };

/** The simulation's fixed step, in seconds: 60 updates a second whatever the display's rate. */
export const STEP = 1 / 60;

/** The sheet runs left (delivery) to right (house), centred vertically. */
export const SHEET = {
  left: 56,
  right: 1224,
  top: 188,
  bottom: 532,
  centerY: 360,
  startX: 150,
  hogNear: 268,
  hogFar: 938,
  teeX: 1000,
  backX: 1138,
};

/** The house: rings drawn outer to inner, radius in pixels from the button. */
export const HOUSE = { x: 1000, y: 360, radius: 118, rings: [118, 82, 46], button: 16 };

export const STONE = { radius: 19, startX: SHEET.startX };

/** Friction, curl and stone-to-stone bounces. */
export const PHYS = {
  decel: 82, // px/s^2 a stone loses on bare ice
  sweepDecel: 58, // ...while being swept
  curl: 5.2, // px/s^2 sideways drift at full curl
  sweepCurlFactor: 0.4, // sweeping calms the curl
  vMin: 100, // release speed at power 0
  vMax: 470, // release speed at power 1
  stopSpeed: 7, // below this a stone is at rest
  restitution: 0.94, // bounce between two stones of equal mass
  knockEvent: 22, // relative speed above which a hit knocks and clicks
};

/** Aiming and the power meter. */
export const AIM = {
  laneMin: 258,
  laneMax: 462,
  moveSpeed: 150,
  powerRate: 0.9,
  drawPower: 0.74, // reference weight that draws to the button
  takeoutPower: 0.92,
};

export const GAME = {
  ends: 2,
  stonesPerTeam: 4,
  poolSize: 8,
  settleDelay: 0.8,
  scoreDelay: 2.9,
  cpuCharge: 1.15,
};

/** The CPU's habits: noise is lateral aiming error in pixels. */
export const CPU = { noise: 10, takeoutChance: 0.8 };

export const PALETTE = {
  arena: '#0a1120',
  arenaGlow: '#1b2f52',
  board: '#4a3524',
  boardLight: '#7a5a3a',
  ice: '#dfeefb',
  iceEdge: '#b8d4ea',
  line: 'rgba(28, 74, 122, 0.38)',
  hog: 'rgba(196, 60, 54, 0.62)',
  ringOuter: '#2e6fce',
  ringMid: '#f4f8fc',
  ringInner: '#d9484c',
  button: '#f4f8fc',
  panel: 'rgba(8, 18, 34, 0.92)',
  panelEdge: 'rgba(110, 170, 240, 0.35)',
  text: '#eef4fb',
  muted: '#94a7c0',
  accent: '#7fd0ff',
  gold: '#f4c84a',
  you: { base: '#e04a4f', light: '#ff9a86', dark: '#8c1f2a' },
  cpu: { base: '#f0c13c', light: '#ffe9a0', dark: '#9a6b10' },
};

export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';

/** Where wins are kept between visits (this browser only). */
export const WINS_KEY = 'polar-house.wins';
