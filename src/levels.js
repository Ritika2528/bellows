// Level definitions for G1563: Mycelium Bellows
// Logical canvas coordinates: 1280 x 720
// Each stage defines bladders, hearths, static/cycling spores, valves, conduits, and phase barriers.
(function () {
  window.MyceliumApp = window.MyceliumApp || {};

  const PHASES = ["red", "amber", "cyan"];

  const PHASE_META = {
  red: {
    name: "RED",
    color: "#ff5a67",
    glow: "rgba(255, 90, 103, 0.55)",
    bg: "rgba(255, 90, 103, 0.16)",
    symbol: "▲",
  },
  amber: {
    name: "AMBER",
    color: "#ffb84d",
    glow: "rgba(255, 184, 77, 0.55)",
    bg: "rgba(255, 184, 77, 0.16)",
    symbol: "◆",
  },
  cyan: {
    name: "CYAN",
    color: "#38f2e6",
    glow: "rgba(56, 242, 230, 0.55)",
    bg: "rgba(56, 242, 230, 0.16)",
    symbol: "●",
  },
};

  const LEVELS = [
  {
    id: 1,
    code: "STAGE 1",
    title: "Tutorial Grove",
    subtitle: "Align bellows valves away from dormant spore dead-ends to sustain both linked hearths.",
    sustainTarget: 65,       // % temperature required on ALL hearths simultaneously
    sustainDuration: 10.0,   // seconds to hold sustain
    initialTemp: 58,         // starting hearth temperature
    coolingRate: 2.0,        // % per second natural cooling
    maxSporeHits: 3,         // dormant spore ruptures before grove fails
    hasPhaseBarriers: false, // Level 1 focuses on alignment & static spore dead-ends
    phaseDuration: 3.5,
    sporeCycleDuration: 0,   // static in Level 1
    pulseSpeed: 310,         // px/sec along hyphae conduits
    parPulses: 6,
    tutorialHint: "1) Click Valves (or A/D + W) to aim away from purple Spore Pods. 2) Hold/Release Bladder (or SPACE) to pump air!",

    bladders: [
      {
        id: "b1",
        label: "MAIN BLADDER",
        hotkey: "SPACE",
        x: 640,
        y: 590,
        radius: 46,
        targetNode: "vA",
      },
    ],

    hearths: [
      {
        id: "h1",
        label: "WEST HEARTH",
        x: 410,
        y: 175,
        radius: 42,
      },
      {
        id: "h2",
        label: "EAST HEARTH",
        x: 870,
        y: 175,
        radius: 42,
      },
    ],

    spores: [
      {
        id: "s1",
        label: "DORMANT SPORE",
        x: 185,
        y: 255,
        radius: 30,
        cyclingGroup: null, // always active dead-end
      },
      {
        id: "s2",
        label: "DORMANT SPORE",
        x: 1095,
        y: 255,
        radius: 30,
        cyclingGroup: null,
      },
    ],

    valves: [
      {
        id: "vA",
        label: "VALVE A",
        x: 640,
        y: 455,
        radius: 26,
        activeBranch: 0,
        branches: [
          { to: "vB", label: "WEST" },
          { to: "vC", label: "EAST" },
        ],
      },
      {
        id: "vB",
        label: "VALVE B",
        x: 375,
        y: 345,
        radius: 25,
        activeBranch: 0, // starts misaligned toward spore s1!
        branches: [
          { to: "s1", label: "SPORE" },
          { to: "h1", label: "HEARTH" },
        ],
      },
      {
        id: "vC",
        label: "VALVE C",
        x: 905,
        y: 345,
        radius: 25,
        activeBranch: 1, // starts misaligned toward spore s2!
        branches: [
          { to: "h2", label: "HEARTH" },
          { to: "s2", label: "SPORE" },
        ],
      },
    ],

    // Conduit visual control points (quadratic bezier curve control offset)
    conduits: [
      { from: "b1", to: "vA", cx: 640, cy: 525 },
      { from: "vA", to: "vB", cx: 500, cy: 430 },
      { from: "vA", to: "vC", cx: 780, cy: 430 },
      { from: "vB", to: "s1", cx: 265, cy: 315 },
      { from: "vB", to: "h1", cx: 365, cy: 255 },
      { from: "vC", to: "h2", cx: 915, cy: 255 },
      { from: "vC", to: "s2", cx: 1015, cy: 315 },
    ],

    barriers: [],
    laneSpores: [],
  },

  {
    id: 2,
    code: "STAGE 2",
    title: "Split-Lane Forge",
    subtitle: "Time red, amber & cyan phase barriers across split lanes while dodging cycling spore blooms.",
    sustainTarget: 65,
    sustainDuration: 12.0,
    initialTemp: 62,
    coolingRate: 3.3,        // tighter timing!
    maxSporeHits: 3,
    hasPhaseBarriers: true,
    phaseDuration: 2.9,      // Red -> Amber -> Cyan every 2.9s
    sporeCycleDuration: 6.5, // cycling dormant spore dead-ends alternate every 6.5s
    pulseSpeed: 350,
    parPulses: 10,
    tutorialHint: "Q / E (or Click) compresses Left & Right Bladders. Match active Phase color (RED / AMBER / CYAN) & avoid purple Spore Blooms!",

    bladders: [
      {
        id: "bL",
        label: "WEST BLADDER",
        hotkey: "Q / 1",
        x: 340,
        y: 595,
        radius: 44,
        targetNode: "vL1",
      },
      {
        id: "bR",
        label: "EAST BLADDER",
        hotkey: "E / 2",
        x: 940,
        y: 595,
        radius: 44,
        targetNode: "vR1",
      },
    ],

    hearths: [
      {
        id: "h1",
        label: "WEST HEARTH",
        x: 390,
        y: 175,
        radius: 42,
      },
      {
        id: "h2",
        label: "EAST HEARTH",
        x: 890,
        y: 175,
        radius: 42,
      },
    ],

    spores: [
      {
        id: "sL",
        label: "SPORE DEAD-END",
        x: 105,
        y: 230,
        radius: 28,
        cyclingGroup: null,
      },
      {
        id: "sR",
        label: "SPORE DEAD-END",
        x: 1175,
        y: 230,
        radius: 28,
        cyclingGroup: null,
      },
    ],

    valves: [
      {
        id: "vL1",
        label: "WEST SPLIT",
        x: 340,
        y: 480,
        radius: 25,
        activeBranch: 0,
        branches: [
          { to: "vL2", label: "OUTER" },
          { to: "vC", label: "CENTER" },
        ],
      },
      {
        id: "vL2",
        label: "WEST UPPER",
        x: 205,
        y: 315,
        radius: 24,
        activeBranch: 0, // starts misaligned toward sL!
        branches: [
          { to: "sL", label: "SPORE" },
          { to: "h1", label: "HEARTH" },
        ],
      },
      {
        id: "vC",
        label: "CORE MIXER",
        x: 640,
        y: 330,
        radius: 27,
        activeBranch: 0,
        branches: [
          { to: "h1", label: "WEST" },
          { to: "h2", label: "EAST" },
        ],
      },
      {
        id: "vR2",
        label: "EAST UPPER",
        x: 1075,
        y: 315,
        radius: 24,
        activeBranch: 1, // starts misaligned toward sR!
        branches: [
          { to: "h2", label: "HEARTH" },
          { to: "sR", label: "SPORE" },
        ],
      },
      {
        id: "vR1",
        label: "EAST SPLIT",
        x: 940,
        y: 480,
        radius: 25,
        activeBranch: 1,
        branches: [
          { to: "vC", label: "CENTER" },
          { to: "vR2", label: "OUTER" },
        ],
      },
    ],

    conduits: [
      { from: "bL", to: "vL1", cx: 340, cy: 540 },
      { from: "bR", to: "vR1", cx: 940, cy: 540 },
      { from: "vL1", to: "vL2", cx: 250, cy: 410 },
      { from: "vL1", to: "vC", cx: 495, cy: 430 },
      { from: "vR1", to: "vC", cx: 785, cy: 430 },
      { from: "vR1", to: "vR2", cx: 1030, cy: 410 },
      { from: "vL2", to: "sL", cx: 145, cy: 280 },
      { from: "vL2", to: "h1", cx: 285, cy: 225 },
      { from: "vR2", to: "h2", cx: 995, cy: 225 },
      { from: "vR2", to: "sR", cx: 1135, cy: 280 },
      { from: "vC", to: "h1", cx: 510, cy: 270 },
      { from: "vC", to: "h2", cx: 770, cy: 270 },
    ],

    // Color-coded barriers placed at t along specific conduits
    barriers: [
      { id: "barRed", from: "vL1", to: "vL2", t: 0.48, color: "red", radius: 22 },
      { id: "barAmbL", from: "vL1", to: "vC", t: 0.48, color: "amber", radius: 22 },
      { id: "barAmbR", from: "vR1", to: "vC", t: 0.48, color: "amber", radius: 22 },
      { id: "barCyn", from: "vR1", to: "vR2", t: 0.48, color: "cyan", radius: 22 },
    ],

    // Cycling dormant spore dead-ends on outer hearth approaches (group 0 vs group 1 alternate)
    laneSpores: [
      { id: "lsL", from: "vL2", to: "h1", t: 0.52, group: 1, radius: 23 },
      { id: "lsR", from: "vR2", to: "h2", t: 0.52, group: 0, radius: 23 },
    ],
  },
];

  window.MyceliumApp.PHASES = PHASES;
  window.MyceliumApp.PHASE_META = PHASE_META;
  window.MyceliumApp.LEVELS = LEVELS;
})();
