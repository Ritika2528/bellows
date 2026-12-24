(function () {
  const { LEVELS, PHASES, PHASE_META, soundFX } = window.MyceliumApp;

const WIDTH = 1280;
const HEIGHT = 720;

const canvas = document.getElementById("gameCanvas");
const ctx = canvas.getContext("2d");
const liveStatusEl = document.getElementById("liveStatus");

// Helper math utilities
function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function dist(ax, ay, bx, by) {
  return Math.hypot(bx - ax, by - ay);
}

function quadPoint(p0, cp, p1, t) {
  const mt = 1 - t;
  return {
    x: mt * mt * p0.x + 2 * mt * t * cp.x + t * t * p1.x,
    y: mt * mt * p0.y + 2 * mt * t * cp.y + t * t * p1.y,
  };
}

function quadTangent(p0, cp, p1, t) {
  const mt = 1 - t;
  return {
    x: 2 * mt * (cp.x - p0.x) + 2 * t * (p1.x - cp.x),
    y: 2 * mt * (cp.y - p0.y) + 2 * t * (p1.y - cp.y),
  };
}

function quadApproxLength(p0, cp, p1, steps = 16) {
  let length = 0;
  let prev = p0;
  for (let i = 1; i <= steps; i++) {
    const pt = quadPoint(p0, cp, p1, i / steps);
    length += dist(prev.x, prev.y, pt.x, pt.y);
    prev = pt;
  }
  return Math.max(1, length);
}

class MyceliumBellowsGame {
  constructor() {
    this.gameState = "title"; // 'title' | 'playing' | 'level_complete' | 'victory' | 'gameover'
    this.levelIndex = 0;
    this.level = LEVELS[0];

    // Custom gameplay state variables
    this.elapsed = 0;
    this.phaseIndex = 0;
    this.phaseTimer = 0;
    this.sporeCycleTimer = 0;
    this.sustainProgress = 0;
    this.sporeHits = 0;
    this.loseReason = "";

    // Dynamic entity collections
    this.nodeMap = new Map();
    this.bladders = [];
    this.valves = [];
    this.hearths = [];
    this.spores = [];
    this.conduits = [];
    this.barriers = [];
    this.laneSpores = [];
    this.pulses = [];
    this.particles = [];
    this.floatingTexts = [];
    this.ambientSpores = this._createAmbientSpores();
    this.mushrooms = this._createDecorMushrooms();

    // Input & UI state
    this.selectedValveIdx = 0;
    this.selectedBladderIdx = 0;
    this.hoveredTarget = null;
    this.mousePos = { x: WIDTH / 2, y: HEIGHT / 2 };
    this.activeMouseBladder = null;
    this.heldKeys = new Set();
    this.screenShake = 0;
    this.showHelp = false;
    this.uiButtons = [];

    // Stats per run
    this.stageTime = 0;
    this.pulsesFired = 0;
    this.pulsesDelivered = 0;
    this.barriersBlocked = 0;
    this.bestTimes = this._loadBestTimes();

    this._bindEvents();
    this._loadLevel(0, "title");

    this._lastTime = performance.now();
    requestAnimationFrame((t) => this._loop(t));
  }

  _loadBestTimes() {
    try {
      const raw = window.localStorage.getItem("mycelium_bellows_best");
      return raw ? JSON.parse(raw) : {};
    } catch {
      return {};
    }
  }

  _saveBestTime(stageId, seconds) {
    const prev = this.bestTimes[stageId];
    if (prev == null || seconds < prev) {
      this.bestTimes[stageId] = seconds;
      try {
        window.localStorage.setItem(
          "mycelium_bellows_best",
          JSON.stringify(this.bestTimes)
        );
      } catch {
        // Ignore storage errors in restricted contexts
      }
    }
  }

  _createAmbientSpores() {
    const list = [];
    for (let i = 0; i < 42; i++) {
      list.push({
        x: Math.random() * WIDTH,
        y: Math.random() * HEIGHT,
        r: 1 + Math.random() * 2.2,
        vx: (Math.random() - 0.5) * 10,
        vy: -5 - Math.random() * 12,
        alpha: 0.15 + Math.random() * 0.4,
        phase: Math.random() * Math.PI * 2,
      });
    }
    return list;
  }

  _createDecorMushrooms() {
    return [
      { x: 48, y: 650, scale: 1.15, hue: 174 },
      { x: 96, y: 662, scale: 0.72, hue: 190 },
      { x: 1228, y: 652, scale: 1.1, hue: 170 },
      { x: 1180, y: 665, scale: 0.68, hue: 265 },
      { x: 52, y: 120, scale: 0.85, hue: 185 },
      { x: 1226, y: 126, scale: 0.85, hue: 185 },
    ];
  }

  _loadLevel(index, nextState = "playing") {
    this.levelIndex = clamp(index, 0, LEVELS.length - 1);
    const cfg = LEVELS[this.levelIndex];
    this.level = cfg;
    this.gameState = nextState;

    this.phaseIndex = 0;
    this.phaseTimer = 0;
    this.sporeCycleTimer = 0;
    this.sustainProgress = 0;
    this.sporeHits = 0;
    this.loseReason = "";
    this.pulses = [];
    this.particles = [];
    this.floatingTexts = [];
    this.screenShake = 0;
    this.activeMouseBladder = null;
    this.heldKeys.clear();
    this.selectedValveIdx = 0;
    this.selectedBladderIdx = 0;
    this.stageTime = 0;
    this.pulsesFired = 0;
    this.pulsesDelivered = 0;
    this.barriersBlocked = 0;

    this.nodeMap = new Map();

    this.bladders = cfg.bladders.map((b) => {
      const obj = {
        ...b,
        kind: "bladder",
        compressing: false,
        charge: 0,
        cooldown: 0,
        squishVisual: 0,
        lastTickStep: -1,
      };
      this.nodeMap.set(obj.id, obj);
      return obj;
    });

    this.hearths = cfg.hearths.map((h) => {
      const obj = {
        ...h,
        kind: "hearth",
        temp: cfg.initialTemp,
        pulseFlash: 0,
        lowWarnTimer: 0,
      };
      this.nodeMap.set(obj.id, obj);
      return obj;
    });

    this.spores = cfg.spores.map((s) => {
      const obj = {
        ...s,
        kind: "spore",
        ruptureFlash: 0,
      };
      this.nodeMap.set(obj.id, obj);
      return obj;
    });

    this.valves = cfg.valves.map((v) => {
      const obj = {
        ...v,
        kind: "valve",
        branches: v.branches.map((br) => ({ ...br })),
        flipAnim: 0,
      };
      this.nodeMap.set(obj.id, obj);
      return obj;
    });

    this.conduits = cfg.conduits.map((c) => {
      const p0 = this.nodeMap.get(c.from);
      const p1 = this.nodeMap.get(c.to);
      const cp = { x: c.cx, y: c.cy };
      return {
        ...c,
        p0,
        p1,
        cp,
        length: quadApproxLength(p0, cp, p1),
      };
    });

    this.barriers = cfg.barriers.map((bar) => {
      const conduit = this._findConduit(bar.from, bar.to);
      const pos = quadPoint(conduit.p0, conduit.cp, conduit.p1, bar.t);
      const tan = quadTangent(conduit.p0, conduit.cp, conduit.p1, bar.t);
      const angle = Math.atan2(tan.y, tan.x);
      return {
        ...bar,
        x: pos.x,
        y: pos.y,
        angle,
        hitFlash: 0,
      };
    });

    this.laneSpores = cfg.laneSpores.map((ls) => {
      const conduit = this._findConduit(ls.from, ls.to);
      const pos = quadPoint(conduit.p0, conduit.cp, conduit.p1, ls.t);
      return {
        ...ls,
        x: pos.x,
        y: pos.y,
        active: false,
        warning: false,
        bloomAmount: 0,
        ruptureFlash: 0,
      };
    });
  }

  _findConduit(fromId, toId) {
    return this.conduits.find((c) => c.from === fromId && c.to === toId);
  }

  _canvasCoords(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((clientX - rect.left) / rect.width) * WIDTH,
      y: ((clientY - rect.top) / rect.height) * HEIGHT,
    };
  }

  _handlePointerMove(pt) {
    this.mousePos = pt;
    this._updateHover();
  }

  _handlePointerDown(pt) {
    this.mousePos = pt;

    for (const btn of this.uiButtons) {
      if (
        pt.x >= btn.x &&
        pt.x <= btn.x + btn.w &&
        pt.y >= btn.y &&
        pt.y <= btn.y + btn.h
      ) {
        btn.onClick();
        return;
      }
    }

    if (this.gameState !== "playing") return;

    for (let i = 0; i < this.valves.length; i++) {
      const v = this.valves[i];
      if (dist(pt.x, pt.y, v.x, v.y) <= v.radius + 10) {
        this.selectedValveIdx = i;
        this._flipValve(v);
        return;
      }
    }

    for (let i = 0; i < this.bladders.length; i++) {
      const b = this.bladders[i];
      if (dist(pt.x, pt.y, b.x, b.y) <= b.radius + 12) {
        this.selectedBladderIdx = i;
        this.activeMouseBladder = b;
        this._beginCompress(b);
        return;
      }
    }
  }

  _handlePointerUp() {
    if (this.activeMouseBladder) {
      this._releaseCompress(this.activeMouseBladder);
      this.activeMouseBladder = null;
    }
  }

  _bindEvents() {
    canvas.addEventListener("mousemove", (e) => {
      this._handlePointerMove(this._canvasCoords(e.clientX, e.clientY));
    });

    canvas.addEventListener("mousedown", (e) => {
      if (e.button !== 0) return;
      this._handlePointerDown(this._canvasCoords(e.clientX, e.clientY));
    });

    window.addEventListener("mouseup", () => {
      this._handlePointerUp();
    });

    canvas.addEventListener(
      "touchstart",
      (e) => {
        if (e.touches.length === 0) return;
        e.preventDefault();
        const t = e.touches[0];
        this._handlePointerDown(this._canvasCoords(t.clientX, t.clientY));
      },
      { passive: false }
    );

    canvas.addEventListener(
      "touchmove",
      (e) => {
        if (e.touches.length === 0) return;
        e.preventDefault();
        const t = e.touches[0];
        this._handlePointerMove(this._canvasCoords(t.clientX, t.clientY));
      },
      { passive: false }
    );

    window.addEventListener("touchend", () => {
      this._handlePointerUp();
    });

    window.addEventListener("touchcancel", () => {
      this._handlePointerUp();
    });

    window.addEventListener("blur", () => {
      this.heldKeys.clear();
      if (this.activeMouseBladder) {
        this._releaseCompress(this.activeMouseBladder);
        this.activeMouseBladder = null;
      }
      for (const b of this.bladders) {
        if (b.compressing) this._releaseCompress(b);
      }
    });

    window.addEventListener("keydown", (e) => {
      const code = e.code;
      if (
        [
          "Space",
          "ArrowLeft",
          "ArrowRight",
          "ArrowUp",
          "ArrowDown",
          "Tab",
        ].includes(code)
      ) {
        e.preventDefault();
      }

      if (code === "KeyM") {
        soundFX.toggleMute();
        return;
      }

      if (code === "KeyH") {
        this.showHelp = !this.showHelp;
        return;
      }

      if (code === "KeyP" || code === "Escape") {
        if (this.gameState === "playing" || this.gameState === "paused") {
          this._togglePause();
        }
        return;
      }

      if (code === "KeyR") {
        if (this.gameState === "title") {
          this._loadLevel(0, "playing");
        } else {
          this._loadLevel(this.levelIndex, "playing");
        }
        return;
      }

      if (this.gameState === "title") {
        if (code === "Enter" || code === "Space") {
          this._loadLevel(0, "playing");
        }
        return;
      }

      if (this.gameState === "level_complete") {
        if (code === "Enter" || code === "Space") {
          this._loadLevel(this.levelIndex + 1, "playing");
        }
        return;
      }

      if (this.gameState === "victory" || this.gameState === "gameover") {
        if (code === "Enter" || code === "Space") {
          const nextIdx = this.gameState === "victory" ? 0 : this.levelIndex;
          this._loadLevel(nextIdx, "playing");
        }
        return;
      }

      if (this.gameState !== "playing") return;
      if (this.heldKeys.has(code)) return;
      this.heldKeys.add(code);

      // Valve navigation & toggling
      if (code === "ArrowLeft" || code === "KeyA") {
        this.selectedValveIdx =
          (this.selectedValveIdx - 1 + this.valves.length) % this.valves.length;
      } else if (code === "ArrowRight" || code === "KeyD") {
        this.selectedValveIdx = (this.selectedValveIdx + 1) % this.valves.length;
      } else if (code === "ArrowUp" || code === "KeyW" || code === "Enter") {
        const v = this.valves[this.selectedValveIdx];
        if (v) this._flipValve(v);
      } else if (code === "Tab") {
        if (this.bladders.length > 1) {
          this.selectedBladderIdx =
            (this.selectedBladderIdx + 1) % this.bladders.length;
        }
      } else if (code === "Space") {
        const b = this.bladders[this.selectedBladderIdx];
        if (b) this._beginCompress(b);
      } else if (code === "KeyQ" || code === "Digit1") {
        if (this.bladders[0]) {
          this.selectedBladderIdx = 0;
          this._beginCompress(this.bladders[0]);
        }
      } else if (code === "KeyE" || code === "Digit2") {
        if (this.bladders[1]) {
          this.selectedBladderIdx = 1;
          this._beginCompress(this.bladders[1]);
        }
      }
    });

    window.addEventListener("keyup", (e) => {
      const code = e.code;
      this.heldKeys.delete(code);
      if (this.gameState !== "playing") return;

      if (code === "Space") {
        const b = this.bladders[this.selectedBladderIdx];
        if (b && b.compressing) this._releaseCompress(b);
      } else if (code === "KeyQ" || code === "Digit1") {
        if (this.bladders[0] && this.bladders[0].compressing) {
          this._releaseCompress(this.bladders[0]);
        }
      } else if (code === "KeyE" || code === "Digit2") {
        if (this.bladders[1] && this.bladders[1].compressing) {
          this._releaseCompress(this.bladders[1]);
        }
      }
    });
  }

  _updateHover() {
    const pt = this.mousePos;
    this.hoveredTarget = null;
    for (const btn of this.uiButtons) {
      if (
        pt.x >= btn.x &&
        pt.x <= btn.x + btn.w &&
        pt.y >= btn.y &&
        pt.y <= btn.y + btn.h
      ) {
        this.hoveredTarget = btn;
        return;
      }
    }
    if (this.gameState !== "playing") return;
    for (const v of this.valves) {
      if (dist(pt.x, pt.y, v.x, v.y) <= v.radius + 10) {
        this.hoveredTarget = v;
        return;
      }
    }
    for (const b of this.bladders) {
      if (dist(pt.x, pt.y, b.x, b.y) <= b.radius + 12) {
        this.hoveredTarget = b;
        return;
      }
    }
  }

  _announce(message) {
    if (liveStatusEl) liveStatusEl.textContent = message;
  }

  _togglePause() {
    if (this.gameState === "playing") {
      this.gameState = "paused";
      this._handlePointerUp();
      this.heldKeys.clear();
      soundFX.playPause(true);
      this._announce("Game paused");
    } else if (this.gameState === "paused") {
      this.gameState = "playing";
      soundFX.playPause(false);
      this._announce("Game resumed");
    }
  }

  _flipValve(valve) {
    valve.activeBranch = (valve.activeBranch + 1) % valve.branches.length;
    valve.flipAnim = 1;
    soundFX.playValveFlip();
    this._spawnParticles(valve.x, valve.y, "#5eead4", 8, 70);
  }

  _beginCompress(bladder) {
    if (bladder.cooldown > 0) return;
    bladder.compressing = true;
    bladder.charge = Math.max(bladder.charge, 0.12);
    bladder.lastTickStep = -1;
  }

  _releaseCompress(bladder) {
    if (!bladder.compressing) return;
    const charge = clamp(bladder.charge, 0.15, 1.0);
    bladder.compressing = false;
    bladder.charge = 0;
    bladder.cooldown = 0.42;
    bladder.squishVisual = 0.35;

    const conduit = this._findConduit(bladder.id, bladder.targetNode);
    if (!conduit) return;

    this.pulsesFired += 1;
    this.pulses.push({
      conduit,
      t: 0,
      charge,
      radius: 10 + charge * 6,
      x: conduit.p0.x,
      y: conduit.p0.y,
      trail: [],
      passedBarriers: new Set(),
      alive: true,
    });

    soundFX.playPulseRelease(charge);
    this._spawnParticles(bladder.x, bladder.y - 26, "#67e8f9", 10, 95);
  }

  _spawnParticles(x, y, color, count, speed) {
    for (let i = 0; i < count; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = (0.3 + Math.random() * 0.7) * speed;
      this.particles.push({
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        r: 2 + Math.random() * 3.5,
        color,
        life: 0.45 + Math.random() * 0.45,
        maxLife: 0.9,
      });
    }
  }

  _spawnFloatingText(x, y, text, color) {
    this.floatingTexts.push({
      x,
      y,
      text,
      color,
      life: 1.1,
      maxLife: 1.1,
    });
  }

  _loop(now) {
    const dt = Math.min(0.05, (now - this._lastTime) / 1000);
    this._lastTime = now;
    this.elapsed += dt;

    this._update(dt);
    this._render();

    requestAnimationFrame((t) => this._loop(t));
  }

  _update(dt) {
    // Ambient cavern spores
    for (const s of this.ambientSpores) {
      s.x += s.vx * dt + Math.sin(this.elapsed * 0.8 + s.phase) * 4 * dt;
      s.y += s.vy * dt;
      if (s.y < -10) {
        s.y = HEIGHT + 10;
        s.x = Math.random() * WIDTH;
      }
      if (s.x < -10) s.x = WIDTH + 10;
      if (s.x > WIDTH + 10) s.x = -10;
    }

    // Particles & floating texts update even during end screens
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= 0.95;
      p.vy *= 0.95;
      p.life -= dt;
      if (p.life <= 0) this.particles.splice(i, 1);
    }

    for (let i = this.floatingTexts.length - 1; i >= 0; i--) {
      const ft = this.floatingTexts[i];
      ft.y -= 28 * dt;
      ft.life -= dt;
      if (ft.life <= 0) this.floatingTexts.splice(i, 1);
    }

    this.screenShake = Math.max(0, this.screenShake - dt * 24);

    if (this.gameState !== "playing") return;

    this.stageTime += dt;

    // 1. Update Phase Cycle (Red -> Amber -> Cyan)
    if (this.level.hasPhaseBarriers) {
      this.phaseTimer += dt;
      if (this.phaseTimer >= this.level.phaseDuration) {
        this.phaseTimer -= this.level.phaseDuration;
        this.phaseIndex = (this.phaseIndex + 1) % PHASES.length;
        soundFX.playPhaseShift(this.phaseIndex);
      }
    }

    // 2. Update Cycling Dormant Spore Dead-Ends (Level 2)
    if (this.level.sporeCycleDuration > 0 && this.laneSpores.length > 0) {
      this.sporeCycleTimer += dt;
      const cycleDur = this.level.sporeCycleDuration;
      const fullPeriod = cycleDur * 2;
      const posInPeriod = this.sporeCycleTimer % fullPeriod;
      const activeGroup = posInPeriod < cycleDur ? 0 : 1;
      const timeInHalf = posInPeriod % cycleDur;
      const nextGroup = activeGroup === 0 ? 1 : 0;
      const telegraphWindow = 1.8;

      for (const ls of this.laneSpores) {
        ls.ruptureFlash = Math.max(0, ls.ruptureFlash - dt * 2.5);
        if (ls.group === activeGroup) {
          ls.active = true;
          ls.warning = false;
          ls.bloomAmount = lerp(ls.bloomAmount, 1, dt * 8);
        } else if (ls.group === nextGroup && timeInHalf >= cycleDur - telegraphWindow) {
          ls.active = false;
          ls.warning = true;
          ls.bloomAmount = lerp(ls.bloomAmount, 0.35, dt * 6);
        } else {
          ls.active = false;
          ls.warning = false;
          ls.bloomAmount = lerp(ls.bloomAmount, 0, dt * 8);
        }
      }
    }

    // 3. Update Bladders (compression charge & spring rebound)
    for (const b of this.bladders) {
      if (b.cooldown > 0) {
        b.cooldown = Math.max(0, b.cooldown - dt);
      }
      if (b.compressing) {
        b.charge = clamp(b.charge + dt * 1.15, 0, 1);
        b.squishVisual = lerp(b.squishVisual, b.charge, dt * 14);
        const step = Math.floor(b.charge * 4);
        if (step > b.lastTickStep) {
          b.lastTickStep = step;
          soundFX.playCompressTick(b.charge);
        }
      } else {
        b.squishVisual = lerp(b.squishVisual, 0, dt * 10);
      }
    }

    for (const v of this.valves) {
      v.flipAnim = Math.max(0, v.flipAnim - dt * 5);
    }

    for (const bar of this.barriers) {
      bar.hitFlash = Math.max(0, bar.hitFlash - dt * 3);
    }

    for (const sp of this.spores) {
      sp.ruptureFlash = Math.max(0, sp.ruptureFlash - dt * 2.5);
    }

    // 4. Update Air Pulses & Sprite Collisions
    const activePhaseName = PHASES[this.phaseIndex];
    for (let i = this.pulses.length - 1; i >= 0; i--) {
      const p = this.pulses[i];
      const dtParam = (this.level.pulseSpeed * dt) / p.conduit.length;
      p.t += dtParam;

      const pos = quadPoint(p.conduit.p0, p.conduit.cp, p.conduit.p1, clamp(p.t, 0, 1));
      p.x = pos.x;
      p.y = pos.y;
      p.trail.push({ x: pos.x, y: pos.y });
      if (p.trail.length > 10) p.trail.shift();

      // Sprite collision check: Color-Coded Barriers
      if (this.level.hasPhaseBarriers) {
        for (const bar of this.barriers) {
          if (p.passedBarriers.has(bar.id)) continue;
          if (dist(p.x, p.y, bar.x, bar.y) <= p.radius + bar.radius) {
            if (bar.color === activePhaseName) {
              p.passedBarriers.add(bar.id);
              this._spawnParticles(bar.x, bar.y, PHASE_META[bar.color].color, 7, 70);
            } else {
              // Blocked by closed barrier!
              bar.hitFlash = 1;
              p.alive = false;
              this.barriersBlocked += 1;
              soundFX.playBarrierBlock();
              this._spawnParticles(bar.x, bar.y, PHASE_META[bar.color].color, 14, 120);
              this._spawnFloatingText(
                bar.x,
                bar.y - 18,
                `BLOCKED (${PHASE_META[bar.color].name})`,
                PHASE_META[bar.color].color
              );
              break;
            }
          }
        }
      }

      if (!p.alive) {
        this.pulses.splice(i, 1);
        continue;
      }

      // Sprite collision check: Cycling Lane Spore Dead-Ends (Level 2)
      for (const ls of this.laneSpores) {
        if (ls.active && dist(p.x, p.y, ls.x, ls.y) <= p.radius + ls.radius) {
          ls.ruptureFlash = 1;
          p.alive = false;
          this._triggerSporeRupture(ls.x, ls.y);
          break;
        }
      }

      if (!p.alive) {
        this.pulses.splice(i, 1);
        continue;
      }

      // Check arrival at destination node
      const target = p.conduit.p1;
      if (p.t >= 1 || dist(p.x, p.y, target.x, target.y) <= p.radius + target.radius * 0.45) {
        if (target.kind === "valve") {
          const chosenBranch = target.branches[target.activeBranch];
          const nextConduit = this._findConduit(target.id, chosenBranch.to);
          if (nextConduit) {
            p.conduit = nextConduit;
            p.t = 0;
            this._spawnParticles(target.x, target.y, "#5eead4", 5, 55);
          } else {
            this.pulses.splice(i, 1);
          }
        } else if (target.kind === "hearth") {
          const heatGain = 17 + p.charge * 17; // +17% to +34% heat
          target.temp = clamp(target.temp + heatGain, 0, 100);
          target.pulseFlash = 1;
          this.pulsesDelivered += 1;
          soundFX.playHearthFeed(target.temp / 100);
          this._spawnParticles(target.x, target.y, "#ff9e44", 16, 130);
          this._spawnFloatingText(
            target.x,
            target.y - 46,
            `+${Math.round(heatGain)}°`,
            "#ffcf70"
          );
          this.pulses.splice(i, 1);
        } else if (target.kind === "spore") {
          target.ruptureFlash = 1;
          this._triggerSporeRupture(target.x, target.y);
          this.pulses.splice(i, 1);
        } else {
          this.pulses.splice(i, 1);
        }
      }
    }

    // 5. Update Linked Hearths cooling & win/lose evaluation
    let allAboveTarget = true;
    for (const h of this.hearths) {
      h.pulseFlash = Math.max(0, h.pulseFlash - dt * 2.5);
      h.lowWarnTimer = Math.max(0, h.lowWarnTimer - dt);
      h.temp = Math.max(0, h.temp - this.level.coolingRate * dt);
      if (h.temp > 0 && h.temp < 25 && h.lowWarnTimer <= 0) {
        soundFX.playLowHeatWarn();
        h.lowWarnTimer = 2.4;
      }
      if (h.temp < this.level.sustainTarget) {
        allAboveTarget = false;
      }
      if (h.temp <= 0) {
        this._triggerGameOver(`${h.label} Extinguished!`);
        return;
      }
    }

    // Slight thermal equalization across linked hearths when connected
    if (this.hearths.length === 2) {
      const diff = this.hearths[0].temp - this.hearths[1].temp;
      const transfer = diff * 0.045 * dt;
      this.hearths[0].temp -= transfer;
      this.hearths[1].temp += transfer;
    }

    if (allAboveTarget) {
      this.sustainProgress = Math.min(
        this.level.sustainDuration,
        this.sustainProgress + dt
      );
      if (this.sustainProgress >= this.level.sustainDuration) {
        this._triggerWin();
        return;
      }
    } else {
      // Gentle decay if one hearth drops below target
      this.sustainProgress = Math.max(0, this.sustainProgress - dt * 0.65);
    }
  }

  _triggerSporeRupture(x, y) {
    this.sporeHits += 1;
    this.screenShake = 11;
    soundFX.playSporeRupture();
    this._spawnParticles(x, y, "#c084fc", 24, 150);
    this._spawnFloatingText(x, y - 24, "SPORE RUPTURE!", "#e879f9");

    // Toxic spore chill cools hearths slightly
    for (const h of this.hearths) {
      h.temp = Math.max(4, h.temp - 8);
    }

    if (this.sporeHits >= this.level.maxSporeHits) {
      this._triggerGameOver("Dormant Spores Overran the Grove!");
    }
  }

  _triggerWin() {
    this._saveBestTime(this.level.id, this.stageTime);
    soundFX.playVictory();
    this._announce(`${this.level.code} complete`);
    for (const h of this.hearths) {
      this._spawnParticles(h.x, h.y, "#fde047", 28, 160);
    }
    if (this.levelIndex < LEVELS.length - 1) {
      this.gameState = "level_complete";
    } else {
      this.gameState = "victory";
    }
  }

  _triggerGameOver(reason) {
    this.loseReason = reason;
    this.gameState = "gameover";
    soundFX.playGameOver();
    this._announce(`${this.level.code} failed: ${reason}`);
  }

  // ==================== RENDERING ====================
  _render() {
    this.uiButtons = [];
    ctx.save();

    if (this.screenShake > 0.2) {
      const sx = (Math.random() - 0.5) * this.screenShake;
      const sy = (Math.random() - 0.5) * this.screenShake;
      ctx.translate(sx, sy);
    }

    this._drawBackground();
    this._drawHearthLink();
    this._drawConduits();
    this._drawBarriers();
    this._drawLaneSpores();
    this._drawSpores();
    this._drawValves();
    this._drawHearths();
    this._drawBladders();
    this._drawPulses();
    this._drawParticles();
    this._drawFloatingTexts();
    this._drawHUD();

    if (this.gameState !== "playing") {
      this._drawOverlay();
    } else if (this.showHelp) {
      this._drawHelpOverlay();
    }

    ctx.restore();
  }

  _drawBackground() {
    // Subterranean fungal cavern gradient
    const bg = ctx.createRadialGradient(
      WIDTH / 2,
      HEIGHT * 0.42,
      80,
      WIDTH / 2,
      HEIGHT / 2,
      780
    );
    bg.addColorStop(0, "#13222e");
    bg.addColorStop(0.6, "#0c151f");
    bg.addColorStop(1, "#060a10");
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);

    // Subtle organic mycelial backdrop strands
    ctx.save();
    ctx.strokeStyle = "rgba(45, 212, 191, 0.045)";
    ctx.lineWidth = 2;
    for (let i = 0; i < 10; i++) {
      ctx.beginPath();
      const yBase = 110 + i * 62;
      ctx.moveTo(0, yBase);
      ctx.bezierCurveTo(
        WIDTH * 0.3,
        yBase - 40 + Math.sin(i * 1.4) * 30,
        WIDTH * 0.7,
        yBase + 40 + Math.cos(i * 1.1) * 30,
        WIDTH,
        yBase
      );
      ctx.stroke();
    }
    ctx.restore();

    // Decorative glowing mushrooms at cavern corners
    for (const m of this.mushrooms) {
      this._drawDecorMushroom(m.x, m.y, m.scale, m.hue);
    }

    // Drifting ambient cave spores
    for (const s of this.ambientSpores) {
      ctx.fillStyle = `rgba(110, 231, 183, ${s.alpha})`;
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  _drawDecorMushroom(x, y, scale, hue) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(scale, scale);

    // Stem
    ctx.strokeStyle = "rgba(148, 163, 184, 0.25)";
    ctx.lineWidth = 6;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(0, 20);
    ctx.quadraticCurveTo(-4, 4, 0, -10);
    ctx.stroke();

    // Bioluminescent cap
    const glow = ctx.createRadialGradient(0, -12, 2, 0, -12, 30);
    glow.addColorStop(0, `hsla(${hue}, 85%, 65%, 0.45)`);
    glow.addColorStop(1, `hsla(${hue}, 85%, 50%, 0)`);
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(0, -12, 30, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = `hsla(${hue}, 70%, 55%, 0.55)`;
    ctx.beginPath();
    ctx.arc(0, -10, 16, Math.PI, 0);
    ctx.closePath();
    ctx.fill();

    ctx.restore();
  }

  _drawHearthLink() {
    if (this.hearths.length < 2) return;
    const h1 = this.hearths[0];
    const h2 = this.hearths[1];
    const midX = (h1.x + h2.x) / 2;
    const midY = (h1.y + h2.y) / 2;

    const bothHot =
      h1.temp >= this.level.sustainTarget && h2.temp >= this.level.sustainTarget;
    const sustainRatio = this.sustainProgress / this.level.sustainDuration;

    // Heat-link bridge filament
    ctx.save();
    ctx.strokeStyle = bothHot
      ? "rgba(251, 191, 36, 0.72)"
      : "rgba(148, 163, 184, 0.25)";
    ctx.lineWidth = bothHot ? 6 : 4;
    ctx.setLineDash(bothHot ? [] : [8, 8]);
    ctx.beginPath();
    ctx.moveTo(h1.x, h1.y);
    ctx.lineTo(h2.x, h2.y);
    ctx.stroke();
    ctx.restore();

    // Central Linked Forge Sustain Ring
    ctx.save();
    ctx.translate(midX, midY);

    if (bothHot) {
      const wave = (this.elapsed * 0.9) % 1;
      ctx.strokeStyle = `rgba(251, 191, 36, ${(1 - wave) * 0.55})`;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(0, 0, 38 + wave * 18, 0, Math.PI * 2);
      ctx.stroke();
    }

    ctx.fillStyle = "#0e1722";
    ctx.beginPath();
    ctx.arc(0, 0, 38, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = "rgba(255, 255, 255, 0.14)";
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.arc(0, 0, 32, 0, Math.PI * 2);
    ctx.stroke();

    if (sustainRatio > 0) {
      ctx.strokeStyle = bothHot ? "#fbbf24" : "#38bdf8";
      ctx.lineWidth = 6;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.arc(
        0,
        0,
        32,
        -Math.PI / 2,
        -Math.PI / 2 + Math.PI * 2 * sustainRatio
      );
      ctx.stroke();
    }

    ctx.fillStyle = bothHot ? "#fde68a" : "#94a3b8";
    ctx.font = "700 13px 'Segoe UI', sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    const pct = Math.round(sustainRatio * 100);
    ctx.fillText(`${pct}%`, 0, -5);

    ctx.font = "600 9px 'Segoe UI', sans-serif";
    ctx.fillStyle = bothHot ? "#fbbf24" : "#64748b";
    ctx.fillText(bothHot ? "LINKED!" : "SUSTAIN", 0, 12);
    ctx.restore();
  }

  _drawConduits() {
    // Determine active route conduits (those selected by current valve alignment)
    const activeEdges = new Set();
    for (const b of this.bladders) {
      activeEdges.add(`${b.id}->${b.targetNode}`);
    }
    for (const v of this.valves) {
      const br = v.branches[v.activeBranch];
      if (br) activeEdges.add(`${v.id}->${br.to}`);
    }

    for (const c of this.conduits) {
      const isSelectedPath = activeEdges.has(`${c.from}->${c.to}`);
      const isSporeBranch = c.p1.kind === "spore";

      // Outer hyphae wall
      ctx.save();
      ctx.lineCap = "round";
      ctx.strokeStyle = isSelectedPath
        ? isSporeBranch
          ? "rgba(192, 132, 252, 0.45)"
          : "rgba(45, 212, 191, 0.42)"
        : "rgba(51, 65, 85, 0.45)";
      ctx.lineWidth = 16;
      ctx.beginPath();
      ctx.moveTo(c.p0.x, c.p0.y);
      ctx.quadraticCurveTo(c.cp.x, c.cp.y, c.p1.x, c.p1.y);
      ctx.stroke();

      // Inner lumen
      ctx.strokeStyle = "#0b141e";
      ctx.lineWidth = 9;
      ctx.beginPath();
      ctx.moveTo(c.p0.x, c.p0.y);
      ctx.quadraticCurveTo(c.cp.x, c.cp.y, c.p1.x, c.p1.y);
      ctx.stroke();

      // Animated directional flow vein if selected by a valve
      if (isSelectedPath) {
        ctx.strokeStyle = isSporeBranch
          ? "rgba(216, 180, 254, 0.78)"
          : "rgba(94, 234, 212, 0.8)";
        ctx.lineWidth = 3;
        ctx.setLineDash([10, 14]);
        ctx.lineDashOffset = -this.elapsed * 44;
        ctx.beginPath();
        ctx.moveTo(c.p0.x, c.p0.y);
        ctx.quadraticCurveTo(c.cp.x, c.cp.y, c.p1.x, c.p1.y);
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  _drawBarriers() {
    if (!this.level.hasPhaseBarriers) return;
    const activePhase = PHASES[this.phaseIndex];

    for (const bar of this.barriers) {
      const meta = PHASE_META[bar.color];
      const isOpen = bar.color === activePhase;

      ctx.save();
      ctx.translate(bar.x, bar.y);

      // Halo glow
      const glowRadius = isOpen ? 30 : 25;
      const g = ctx.createRadialGradient(0, 0, 4, 0, 0, glowRadius);
      g.addColorStop(0, isOpen ? meta.bg : meta.glow);
      g.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(0, 0, glowRadius, 0, Math.PI * 2);
      ctx.fill();

      // Outer barrier ring
      ctx.strokeStyle = meta.color;
      ctx.lineWidth = isOpen ? 2.5 : 4;
      if (isOpen) ctx.setLineDash([5, 5]);
      ctx.beginPath();
      ctx.arc(0, 0, bar.radius, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);

      // Shield fill if closed
      if (!isOpen) {
        ctx.fillStyle = bar.hitFlash > 0 ? "rgba(255,255,255,0.45)" : meta.bg;
        ctx.beginPath();
        ctx.arc(0, 0, bar.radius - 2, 0, Math.PI * 2);
        ctx.fill();

        // Cross-bar perpendicular to conduit
        ctx.save();
        ctx.rotate(bar.angle + Math.PI / 2);
        ctx.strokeStyle = meta.color;
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(-bar.radius + 3, 0);
        ctx.lineTo(bar.radius - 3, 0);
        ctx.stroke();
        ctx.restore();
      }

      // Color/shape badge
      ctx.fillStyle = isOpen ? meta.color : "#ffffff";
      ctx.font = "700 12px 'Segoe UI', sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(meta.symbol, 0, 1);

      // Tiny status caption
      ctx.font = "700 9px 'Segoe UI', sans-serif";
      ctx.fillStyle = meta.color;
      ctx.fillText(isOpen ? "OPEN" : meta.name, 0, bar.radius + 11);

      ctx.restore();
    }
  }

  _drawLaneSpores() {
    for (const ls of this.laneSpores) {
      if (!ls.active && !ls.warning && ls.bloomAmount < 0.05) continue;

      ctx.save();
      ctx.translate(ls.x, ls.y);

      if (ls.warning && !ls.active) {
        // Telegraph warning ring
        const pulse = 0.5 + 0.5 * Math.sin(this.elapsed * 14);
        ctx.strokeStyle = `rgba(216, 180, 254, ${0.4 + pulse * 0.55})`;
        ctx.lineWidth = 2.5;
        ctx.setLineDash([4, 4]);
        ctx.beginPath();
        ctx.arc(0, 0, ls.radius + 6, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);

        ctx.fillStyle = "#e9d5ff";
        ctx.font = "700 10px 'Segoe UI', sans-serif";
        ctx.textAlign = "center";
        ctx.fillText("BLOOMING!", 0, -ls.radius - 10);
      }

      const r = ls.radius * Math.max(0.2, ls.bloomAmount);
      const grad = ctx.createRadialGradient(0, 0, 2, 0, 0, r + 10);
      grad.addColorStop(0, ls.active ? "#c084fc" : "rgba(192,132,252,0.5)");
      grad.addColorStop(1, "rgba(126, 34, 206, 0)");
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(0, 0, r + 10, 0, Math.PI * 2);
      ctx.fill();

      if (ls.active) {
        ctx.fillStyle = ls.ruptureFlash > 0 ? "#ffffff" : "#7e22ce";
        ctx.strokeStyle = "#e879f9";
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(0, 0, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = "#fae8ff";
        ctx.font = "700 13px 'Segoe UI', sans-serif";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText("☠", 0, 1);
      }
      ctx.restore();
    }
  }

  _drawSpores() {
    for (const s of this.spores) {
      const pulse = 0.5 + 0.5 * Math.sin(this.elapsed * 3.2 + s.x);
      ctx.save();
      ctx.translate(s.x, s.y);

      const halo = ctx.createRadialGradient(0, 0, 6, 0, 0, s.radius + 18);
      halo.addColorStop(0, `rgba(192, 132, 252, ${0.28 + pulse * 0.16})`);
      halo.addColorStop(1, "rgba(88, 28, 135, 0)");
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(0, 0, s.radius + 18, 0, Math.PI * 2);
      ctx.fill();

      // Spore pod body
      ctx.fillStyle = s.ruptureFlash > 0 ? "#f5d0fe" : "#3b0764";
      ctx.strokeStyle = "#c084fc";
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(0, 0, s.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Inner dormant nodules
      for (let i = 0; i < 4; i++) {
        const ang = (i * Math.PI) / 2 + this.elapsed * 0.5;
        ctx.fillStyle = "#e879f9";
        ctx.beginPath();
        ctx.arc(Math.cos(ang) * 11, Math.sin(ang) * 11, 3.5, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.fillStyle = "#e9d5ff";
      ctx.font = "700 10px 'Segoe UI', sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("DORMANT SPORE", 0, s.radius + 15);
      ctx.fillStyle = "#a855f7";
      ctx.font = "600 9px 'Segoe UI', sans-serif";
      ctx.fillText("DEAD-END", 0, s.radius + 27);

      ctx.restore();
    }
  }

  _drawValves() {
    for (let i = 0; i < this.valves.length; i++) {
      const v = this.valves[i];
      const isSelected = i === this.selectedValveIdx;
      const isHovered = this.hoveredTarget === v;
      const branch = v.branches[v.activeBranch];
      const targetNode = this.nodeMap.get(branch.to);
      const conduit = this._findConduit(v.id, branch.to);

      // Angle toward initial tangent of active conduit
      let dirAngle = -Math.PI / 2;
      if (conduit) {
        const tan = quadTangent(conduit.p0, conduit.cp, conduit.p1, 0.05);
        dirAngle = Math.atan2(tan.y, tan.x);
      } else if (targetNode) {
        dirAngle = Math.atan2(targetNode.y - v.y, targetNode.x - v.x);
      }

      const pointsToSpore = targetNode && targetNode.kind === "spore";

      ctx.save();
      ctx.translate(v.x, v.y);

      // Keyboard selection / hover halo
      if (isSelected || isHovered) {
        ctx.strokeStyle = isHovered
          ? "rgba(255, 255, 255, 0.7)"
          : "rgba(94, 234, 212, 0.65)";
        ctx.lineWidth = 2;
        ctx.setLineDash([4, 4]);
        ctx.beginPath();
        ctx.arc(0, 0, v.radius + 8, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
      }

      // Valve body
      const scale = 1 + v.flipAnim * 0.14;
      ctx.scale(scale, scale);

      ctx.fillStyle = pointsToSpore ? "#2e1042" : "#112833";
      ctx.strokeStyle = pointsToSpore ? "#e879f9" : "#2dd4bf";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(0, 0, v.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Directional nozzle arrow
      ctx.save();
      ctx.rotate(dirAngle);
      ctx.fillStyle = pointsToSpore ? "#f0abfc" : "#5eead4";
      ctx.beginPath();
      ctx.moveTo(v.radius - 4, 0);
      ctx.lineTo(-7, -9);
      ctx.lineTo(-3, 0);
      ctx.lineTo(-7, 9);
      ctx.closePath();
      ctx.fill();
      ctx.restore();

      ctx.restore();

      // Label below valve
      ctx.save();
      ctx.fillStyle = pointsToSpore ? "#f5d0fe" : "#cbd5e1";
      ctx.font = "700 10px 'Segoe UI', sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(
        `${v.label} → ${branch.label}`,
        v.x,
        v.y + v.radius + 17
      );

      if (pointsToSpore) {
        const bx = v.x + v.radius * 0.78;
        const by = v.y - v.radius * 0.78;
        ctx.fillStyle = "#c026d3";
        ctx.strokeStyle = "#fdf4ff";
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(bx, by, 8, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = "#ffffff";
        ctx.font = "900 10px 'Segoe UI', sans-serif";
        ctx.textBaseline = "middle";
        ctx.fillText("!", bx, by + 0.5);
      }
      ctx.restore();
    }
  }

  _drawHearths() {
    for (const h of this.hearths) {
      const ratio = clamp(h.temp / 100, 0, 1);
      const isSafe = h.temp >= this.level.sustainTarget;
      const isDanger = h.temp < 25;

      ctx.save();
      ctx.translate(h.x, h.y);

      // Subtle bioluminescent root tendrils anchoring the hearth
      ctx.strokeStyle = isSafe
        ? "rgba(251, 191, 36, 0.28)"
        : "rgba(94, 234, 212, 0.18)";
      ctx.lineWidth = 2;
      for (let t = 0; t < 6; t++) {
        const ang = (t * Math.PI) / 3 + 0.35;
        const rStart = h.radius - 2;
        const rEnd = h.radius + 16 + (t % 2) * 5;
        ctx.beginPath();
        ctx.moveTo(Math.cos(ang) * rStart, Math.sin(ang) * rStart);
        ctx.quadraticCurveTo(
          Math.cos(ang + 0.2) * (rStart + 9),
          Math.sin(ang + 0.2) * (rStart + 9),
          Math.cos(ang) * rEnd,
          Math.sin(ang) * rEnd
        );
        ctx.stroke();
      }

      // Ambient fire glow
      const glowR = h.radius + 26 + ratio * 18;
      const glow = ctx.createRadialGradient(0, 0, 8, 0, 0, glowR);
      if (isSafe) {
        glow.addColorStop(0, "rgba(251, 191, 36, 0.55)");
        glow.addColorStop(1, "rgba(234, 88, 12, 0)");
      } else if (isDanger) {
        glow.addColorStop(0, "rgba(239, 68, 68, 0.5)");
        glow.addColorStop(1, "rgba(239, 68, 68, 0)");
      } else {
        glow.addColorStop(0, "rgba(249, 115, 22, 0.4)");
        glow.addColorStop(1, "rgba(249, 115, 22, 0)");
      }
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(0, 0, glowR, 0, Math.PI * 2);
      ctx.fill();

      // Hearth crucible
      ctx.fillStyle = h.pulseFlash > 0 ? "#451a03" : "#1c1917";
      ctx.strokeStyle = isSafe ? "#fbbf24" : isDanger ? "#ef4444" : "#fb923c";
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.arc(0, 0, h.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Animated inner flame core
      const flicker = Math.sin(this.elapsed * 9 + h.x) * 3;
      const flameR = (h.radius - 10) * (0.35 + ratio * 0.65);
      const flameGrad = ctx.createRadialGradient(0, 4, 2, 0, 0, flameR + 4);
      flameGrad.addColorStop(0, "#fef08a");
      flameGrad.addColorStop(0.55, "#f97316");
      flameGrad.addColorStop(1, "rgba(220, 38, 38, 0)");
      ctx.fillStyle = flameGrad;
      ctx.beginPath();
      ctx.arc(0, flicker * 0.3, Math.max(6, flameR), 0, Math.PI * 2);
      ctx.fill();

      // Temperature readout inside hearth
      ctx.fillStyle = "#ffffff";
      ctx.font = "800 17px 'Segoe UI', sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(`${Math.round(h.temp)}°`, 0, 0);

      // Vertical Temperature Gauge beside hearth
      const gx = h.x < WIDTH / 2 ? -h.radius - 24 : h.radius + 14;
      const gy = -42;
      const gw = 10;
      const gh = 84;
      ctx.fillStyle = "rgba(15, 23, 42, 0.9)";
      ctx.strokeStyle = "rgba(148, 163, 184, 0.35)";
      ctx.lineWidth = 1.5;
      ctx.fillRect(gx, gy, gw, gh);
      ctx.strokeRect(gx, gy, gw, gh);

      const fillH = gh * ratio;
      ctx.fillStyle = isSafe ? "#fbbf24" : isDanger ? "#ef4444" : "#fb923c";
      ctx.fillRect(gx + 1.5, gy + gh - fillH + 1, gw - 3, Math.max(0, fillH - 2));

      // Target threshold line (65°)
      const targetY = gy + gh * (1 - this.level.sustainTarget / 100);
      ctx.strokeStyle = "#fde047";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(gx - 3, targetY);
      ctx.lineTo(gx + gw + 3, targetY);
      ctx.stroke();

      // Hearth Label
      ctx.fillStyle = isSafe ? "#fde68a" : isDanger ? "#fca5a5" : "#e2e8f0";
      ctx.font = "700 11px 'Segoe UI', sans-serif";
      ctx.fillText(h.label, 0, -h.radius - 14);

      if (isDanger) {
        const warnAlpha = 0.45 + 0.45 * Math.sin(this.elapsed * 12);
        ctx.strokeStyle = `rgba(239, 68, 68, ${warnAlpha})`;
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(0, 0, h.radius + 9, 0, Math.PI * 2);
        ctx.stroke();
      }

      ctx.restore();
    }
  }

  _drawBladders() {
    for (let i = 0; i < this.bladders.length; i++) {
      const b = this.bladders[i];
      const isSelected = i === this.selectedBladderIdx;
      const isHovered = this.hoveredTarget === b;
      const scaleX = 1 + b.squishVisual * 0.24;
      const scaleY = 1 - b.squishVisual * 0.32;

      ctx.save();
      ctx.translate(b.x, b.y);

      // Selection / hover ring
      if (isSelected || isHovered) {
        ctx.strokeStyle = isHovered
          ? "rgba(255,255,255,0.65)"
          : "rgba(56, 242, 230, 0.45)";
        ctx.lineWidth = 2;
        ctx.setLineDash([5, 5]);
        ctx.beginPath();
        ctx.arc(0, 0, b.radius + 11, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
      }

      // High-pressure aura when nearing max compression
      if (b.compressing && b.charge >= 0.75) {
        const auraR = b.radius + 18 + Math.sin(this.elapsed * 16) * 3;
        const aura = ctx.createRadialGradient(0, 0, b.radius * 0.5, 0, 0, auraR);
        aura.addColorStop(0, "rgba(253, 224, 71, 0.35)");
        aura.addColorStop(1, "rgba(56, 242, 230, 0)");
        ctx.fillStyle = aura;
        ctx.beginPath();
        ctx.arc(0, 0, auraR, 0, Math.PI * 2);
        ctx.fill();
      }

      // Compression charge arc
      if (b.compressing || b.cooldown > 0) {
        ctx.strokeStyle = b.compressing ? "#38f2e6" : "rgba(148, 163, 184, 0.35)";
        ctx.lineWidth = 5;
        ctx.lineCap = "round";
        const val = b.compressing ? b.charge : 1 - b.cooldown / 0.42;
        ctx.beginPath();
        ctx.arc(
          0,
          0,
          b.radius + 6,
          -Math.PI / 2,
          -Math.PI / 2 + Math.PI * 2 * clamp(val, 0, 1)
        );
        ctx.stroke();
      }

      // Squishy organic air bladder body
      ctx.save();
      ctx.scale(scaleX, scaleY);

      const grad = ctx.createRadialGradient(-8, -10, 6, 0, 0, b.radius);
      grad.addColorStop(0, b.compressing ? "#a5f3fc" : "#5eead4");
      grad.addColorStop(0.55, b.compressing ? "#06b6d4" : "#0f766e");
      grad.addColorStop(1, "#134e4a");

      ctx.fillStyle = grad;
      ctx.strokeStyle = b.charge >= 0.95 ? "#fde047" : "#67e8f9";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(0, 0, b.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Fungal ribs on bladder
      ctx.strokeStyle = "rgba(255,255,255,0.22)";
      ctx.lineWidth = 2;
      for (const offset of [-14, 0, 14]) {
        ctx.beginPath();
        ctx.moveTo(offset, -b.radius * 0.65);
        ctx.quadraticCurveTo(offset * 1.3, 0, offset, b.radius * 0.65);
        ctx.stroke();
      }
      ctx.restore();

      // Label & prompt
      ctx.fillStyle = "#ecfeff";
      ctx.font = "800 11px 'Segoe UI', sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(
        b.compressing
          ? `PRESSURE ${Math.round(b.charge * 100)}%`
          : "COMPRESS",
        0,
        4
      );

      ctx.fillStyle = "#94a3b8";
      ctx.font = "700 10px 'Segoe UI', sans-serif";
      ctx.fillText(`${b.label} [${b.hotkey}]`, 0, b.radius + 20);

      ctx.restore();
    }
  }

  _drawPulses() {
    for (const p of this.pulses) {
      // Motion trail
      for (let i = 0; i < p.trail.length; i++) {
        const pt = p.trail[i];
        const frac = (i + 1) / p.trail.length;
        ctx.fillStyle = `rgba(103, 232, 249, ${frac * 0.38})`;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, p.radius * frac * 0.78, 0, Math.PI * 2);
        ctx.fill();
      }

      // Main glowing Air Pulse sprite
      const glow = ctx.createRadialGradient(p.x, p.y, 2, p.x, p.y, p.radius + 10);
      glow.addColorStop(0, "#ffffff");
      glow.addColorStop(0.4, "#67e8f9");
      glow.addColorStop(1, "rgba(6, 182, 212, 0)");
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.radius + 10, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = "#ecfeff";
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.radius * 0.6, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  _drawParticles() {
    for (const p of this.particles) {
      const alpha = clamp(p.life / p.maxLife, 0, 1);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  _drawFloatingTexts() {
    for (const ft of this.floatingTexts) {
      const alpha = clamp(ft.life / ft.maxLife, 0, 1);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.fillStyle = ft.color;
      ctx.font = "800 13px 'Segoe UI', sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(ft.text, ft.x, ft.y);
      ctx.restore();
    }
  }

  _drawHUD() {
    // Top translucent bar
    ctx.fillStyle = "rgba(9, 15, 24, 0.86)";
    ctx.fillRect(0, 0, WIDTH, 68);
    ctx.strokeStyle = "rgba(94, 234, 212, 0.18)";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(0, 68);
    ctx.lineTo(WIDTH, 68);
    ctx.stroke();

    // Left: Title & Stage info
    ctx.fillStyle = "#5eead4";
    ctx.font = "800 15px 'Segoe UI', sans-serif";
    ctx.textAlign = "left";
    ctx.fillText(`${this.level.code}: ${this.level.title.toUpperCase()}`, 22, 27);

    ctx.fillStyle = "#94a3b8";
    ctx.font = "500 12px 'Segoe UI', sans-serif";
    ctx.fillText(
      `Keep both hearths ≥ ${this.level.sustainTarget}° for ${this.level.sustainDuration}s`,
      22,
      48
    );

    // Stage Elapsed Timer
    ctx.fillStyle = "#cbd5e1";
    ctx.font = "700 11px 'Segoe UI', sans-serif";
    ctx.fillText("TIME", 282, 24);
    ctx.fillStyle = "#f8fafc";
    ctx.font = "800 15px 'Segoe UI', sans-serif";
    ctx.fillText(`${this.stageTime.toFixed(1)}s`, 282, 47);

    // Center-Left: Spore Integrity Seals
    const sealStartX = 365;
    ctx.fillStyle = "#cbd5e1";
    ctx.font = "700 11px 'Segoe UI', sans-serif";
    ctx.fillText("SPORE SEALS", sealStartX, 24);
    for (let i = 0; i < this.level.maxSporeHits; i++) {
      const intact = i < this.level.maxSporeHits - this.sporeHits;
      ctx.fillStyle = intact ? "#c084fc" : "rgba(100, 116, 139, 0.25)";
      ctx.beginPath();
      ctx.arc(sealStartX + 14 + i * 26, 44, 8, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = intact ? "#f0abfc" : "#475569";
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }

    // Center: Phase Cycle Indicator (for Level 2) or Tutorial Status (Level 1)
    if (this.level.hasPhaseBarriers) {
      const activePhase = PHASES[this.phaseIndex];
      const meta = PHASE_META[activePhase];
      const rem = Math.max(0, this.level.phaseDuration - this.phaseTimer);

      ctx.fillStyle = "#cbd5e1";
      ctx.font = "700 11px 'Segoe UI', sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("BARRIER PHASE CYCLE", WIDTH / 2, 21);

      PHASES.forEach((ph, idx) => {
        const pm = PHASE_META[ph];
        const px = WIDTH / 2 - 84 + idx * 84;
        const py = 44;
        const active = idx === this.phaseIndex;

        ctx.fillStyle = active ? pm.color : "rgba(30, 41, 59, 0.8)";
        ctx.strokeStyle = pm.color;
        ctx.lineWidth = active ? 2 : 1;
        this._roundRect(px - 36, py - 13, 72, 26, 7, true, true);

        ctx.fillStyle = active ? "#071018" : pm.color;
        ctx.font = "800 11px 'Segoe UI', sans-serif";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(
          active ? `${pm.symbol} ${rem.toFixed(1)}s` : `${pm.symbol} ${pm.name}`,
          px,
          py
        );
      });
      ctx.textBaseline = "alphabetic";
    } else {
      ctx.fillStyle = "#5eead4";
      ctx.font = "700 12px 'Segoe UI', sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("TUTORIAL GROVE — NO BARRIER CYCLES YET", WIDTH / 2, 38);
    }

    // Right HUD buttons: Stage Switch, Pause, Mute, Restart
    this._drawButton(
      845,
      17,
      78,
      34,
      "STAGE 1",
      () => this._loadLevel(0, "playing"),
      this.levelIndex === 0 ? "#0f766e" : "#1e293b",
      "#5eead4"
    );
    this._drawButton(
      931,
      17,
      78,
      34,
      "STAGE 2",
      () => this._loadLevel(1, "playing"),
      this.levelIndex === 1 ? "#0f766e" : "#1e293b",
      "#5eead4"
    );
    this._drawButton(
      1017,
      17,
      82,
      34,
      this.gameState === "paused" ? "RESUME [P]" : "PAUSE [P]",
      () => this._togglePause(),
      this.gameState === "paused" ? "#0d9488" : "#1e293b",
      "#e2e8f0"
    );
    this._drawButton(
      1107,
      17,
      72,
      34,
      soundFX.muted ? "SFX: OFF" : "SFX: ON",
      () => soundFX.toggleMute(),
      "#1e293b",
      "#cbd5e1"
    );
    this._drawButton(
      1187,
      17,
      75,
      34,
      "RESTART",
      () => this._loadLevel(this.levelIndex, "playing"),
      "#334155",
      "#f8fafc"
    );

    // Bottom hint strip
    ctx.fillStyle = "rgba(9, 15, 24, 0.84)";
    ctx.fillRect(0, HEIGHT - 34, WIDTH, 34);
    ctx.fillStyle = "#94a3b8";
    ctx.font = "600 12px 'Segoe UI', sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(
      `${this.level.tutorialHint}   |   [H] Help   |   [P] Pause   |   [R] Restart`,
      WIDTH / 2,
      HEIGHT - 12
    );
  }

  _drawHelpOverlay() {
    const w = 440;
    const h = 210;
    const x = WIDTH - w - 24;
    const y = 82;

    ctx.save();
    ctx.fillStyle = "rgba(12, 22, 34, 0.94)";
    ctx.strokeStyle = "#5eead4";
    ctx.lineWidth = 2;
    this._roundRect(x, y, w, h, 12, true, true);

    ctx.fillStyle = "#5eead4";
    ctx.font = "800 13px 'Segoe UI', sans-serif";
    ctx.textAlign = "left";
    ctx.fillText("QUICK CONTROLS [H to close]", x + 18, y + 28);

    const lines = [
      "• Click Valve or [A/D] + [W]: Flip airflow direction",
      "• Hold & Release Bladder or [SPACE]: Pump oxygen pulse",
      "• Stage 2 Bladders: [Q/1] West, [E/2] East, [TAB] Switch",
      "• Match active Barrier color (RED / AMBER / CYAN)",
      "• Avoid purple Dormant Spore pods & blooms (3 max hits)",
      "• [P / ESC] Pause  •  [M] Mute SFX  •  [R] Instant Restart",
    ];
    ctx.fillStyle = "#e2e8f0";
    ctx.font = "500 12px 'Segoe UI', sans-serif";
    lines.forEach((line, idx) => {
      ctx.fillText(line, x + 18, y + 58 + idx * 24);
    });
    ctx.restore();
  }

  _drawOverlay() {
    ctx.fillStyle = "rgba(4, 8, 14, 0.78)";
    ctx.fillRect(0, 0, WIDTH, HEIGHT);

    const cardW = 640;
    const cardH = 380;
    const cx = (WIDTH - cardW) / 2;
    const cy = (HEIGHT - cardH) / 2;

    ctx.fillStyle = "#0f1a26";
    ctx.strokeStyle =
      this.gameState === "gameover"
        ? "#f87171"
        : this.gameState === "victory" || this.gameState === "level_complete"
        ? "#fbbf24"
        : "#2dd4bf";
    ctx.lineWidth = 2.5;
    this._roundRect(cx, cy, cardW, cardH, 16, true, true);

    ctx.textAlign = "center";

    if (this.gameState === "title") {
      ctx.fillStyle = "#5eead4";
      ctx.font = "800 13px 'Segoe UI', sans-serif";
      ctx.fillText("G1563 • SUBTERRANEAN PUZZLE", WIDTH / 2, cy + 44);

      ctx.fillStyle = "#f8fafc";
      ctx.font = "900 38px 'Segoe UI', sans-serif";
      ctx.fillText("MYCELIUM BELLOWS", WIDTH / 2, cy + 92);

      ctx.fillStyle = "#cbd5e1";
      ctx.font = "500 15px 'Segoe UI', sans-serif";
      ctx.fillText(
        "Compress air bladders to pulse oxygen through hyphae bellows arrays.",
        WIDTH / 2,
        cy + 138
      );
      ctx.fillText(
        "Sustain linked forge hearths ≥ 65°, match Red/Amber/Cyan barrier phases,",
        WIDTH / 2,
        cy + 164
      );
      ctx.fillText(
        "and steer clear of dormant spore dead-ends.",
        WIDTH / 2,
        cy + 190
      );

      ctx.fillStyle = "#94a3b8";
      ctx.font = "600 13px 'Segoe UI', sans-serif";
      ctx.fillText(
        "Mouse: Click Valves to align, Hold & Release Bladders to compress",
        WIDTH / 2,
        cy + 238
      );
      ctx.fillText(
        "Keyboard: [A/D] Select Valve • [W] Flip • [SPACE / Q / E] Compress • [R] Restart",
        WIDTH / 2,
        cy + 262
      );

      this._drawButton(
        WIDTH / 2 - 205,
        cy + 298,
        195,
        46,
        "PLAY STAGE 1",
        () => this._loadLevel(0, "playing"),
        "#0d9488",
        "#ffffff",
        15
      );
      this._drawButton(
        WIDTH / 2 + 10,
        cy + 298,
        195,
        46,
        "PLAY STAGE 2",
        () => this._loadLevel(1, "playing"),
        "#1e293b",
        "#5eead4",
        15
      );
    } else if (this.gameState === "level_complete") {
      ctx.fillStyle = "#fbbf24";
      ctx.font = "800 14px 'Segoe UI', sans-serif";
      ctx.fillText("STAGE 1 COMPLETE", WIDTH / 2, cy + 54);

      ctx.fillStyle = "#f8fafc";
      ctx.font = "900 34px 'Segoe UI', sans-serif";
      ctx.fillText("TUTORIAL GROVE STABILIZED", WIDTH / 2, cy + 102);

      const best1 = this.bestTimes[this.level.id];
      const bestLabel = best1 != null ? `${best1.toFixed(1)}s` : `${this.stageTime.toFixed(1)}s`;
      const acc1 = Math.round((this.pulsesDelivered / Math.max(1, this.pulsesFired)) * 100);
      ctx.fillStyle = "#cbd5e1";
      ctx.font = "500 15px 'Segoe UI', sans-serif";
      ctx.fillText(
        `Time: ${this.stageTime.toFixed(1)}s   •   Best: ${bestLabel}   •   Accuracy: ${acc1}% (${this.pulsesFired} fired)`,
        WIDTH / 2,
        cy + 162
      );
      ctx.fillText(
        "Next: Stage 2 introduces Split Lanes, Cycling Red/Amber/Cyan Barriers,",
        WIDTH / 2,
        cy + 206
      );
      ctx.fillText(
        "and Cycling Dormant Spore Dead-Ends under tighter timing.",
        WIDTH / 2,
        cy + 232
      );

      this._drawButton(
        WIDTH / 2 - 115,
        cy + 286,
        230,
        48,
        "ENTER STAGE 2 [ENTER]",
        () => this._loadLevel(1, "playing"),
        "#d97706",
        "#ffffff",
        15
      );
    } else if (this.gameState === "victory") {
      ctx.fillStyle = "#fde047";
      ctx.font = "800 14px 'Segoe UI', sans-serif";
      ctx.fillText("ALL STAGES COMPLETE", WIDTH / 2, cy + 54);

      ctx.fillStyle = "#f8fafc";
      ctx.font = "900 34px 'Segoe UI', sans-serif";
      ctx.fillText("FORGE GROVES SUSTAINED!", WIDTH / 2, cy + 104);

      const best2 = this.bestTimes[this.level.id];
      const bestLabel2 = best2 != null ? `${best2.toFixed(1)}s` : `${this.stageTime.toFixed(1)}s`;
      const acc2 = Math.round((this.pulsesDelivered / Math.max(1, this.pulsesFired)) * 100);
      ctx.fillStyle = "#cbd5e1";
      ctx.font = "500 15px 'Segoe UI', sans-serif";
      ctx.fillText(
        "You mastered the hyphae-network bellows across both subterranean stages.",
        WIDTH / 2,
        cy + 152
      );
      ctx.fillText(
        `Stage 2 Time: ${this.stageTime.toFixed(1)}s (Best: ${bestLabel2})   •   Par ${this.level.parPulses} Pulses`,
        WIDTH / 2,
        cy + 186
      );
      ctx.fillStyle = "#94a3b8";
      ctx.font = "600 13px 'Segoe UI', sans-serif";
      ctx.fillText(
        `Accuracy: ${acc2}% (${this.pulsesDelivered}/${this.pulsesFired})   •   Barriers Blocked: ${this.barriersBlocked}   •   Spore Hits: ${this.sporeHits}`,
        WIDTH / 2,
        cy + 218
      );

      this._drawButton(
        WIDTH / 2 - 205,
        cy + 280,
        195,
        46,
        "REPLAY STAGE 1",
        () => this._loadLevel(0, "playing"),
        "#0d9488",
        "#ffffff",
        14
      );
      this._drawButton(
        WIDTH / 2 + 10,
        cy + 280,
        195,
        46,
        "REPLAY STAGE 2",
        () => this._loadLevel(1, "playing"),
        "#d97706",
        "#ffffff",
        14
      );
    } else if (this.gameState === "gameover") {
      ctx.fillStyle = "#f87171";
      ctx.font = "800 14px 'Segoe UI', sans-serif";
      ctx.fillText(`${this.level.code} FAILED`, WIDTH / 2, cy + 58);

      ctx.fillStyle = "#f8fafc";
      ctx.font = "900 32px 'Segoe UI', sans-serif";
      ctx.fillText(this.loseReason || "FORGE LOST", WIDTH / 2, cy + 108);

      ctx.fillStyle = "#cbd5e1";
      ctx.font = "500 15px 'Segoe UI', sans-serif";
      ctx.fillText(
        "Keep valves aligned away from purple dormant spores and maintain hearth heat.",
        WIDTH / 2,
        cy + 170
      );

      this._drawButton(
        WIDTH / 2 - 115,
        cy + 276,
        230,
        48,
        "INSTANT RESTART [R]",
        () => this._loadLevel(this.levelIndex, "playing"),
        "#dc2626",
        "#ffffff",
        15
      );
    } else if (this.gameState === "paused") {
      ctx.fillStyle = "#5eead4";
      ctx.font = "800 14px 'Segoe UI', sans-serif";
      ctx.fillText(`${this.level.code} • ${this.level.title.toUpperCase()}`, WIDTH / 2, cy + 58);

      ctx.fillStyle = "#f8fafc";
      ctx.font = "900 36px 'Segoe UI', sans-serif";
      ctx.fillText("GROVE PAUSED", WIDTH / 2, cy + 112);

      ctx.fillStyle = "#cbd5e1";
      ctx.font = "500 15px 'Segoe UI', sans-serif";
      ctx.fillText(
        "Air flow and thermal cooling are suspended.",
        WIDTH / 2,
        cy + 166
      );
      ctx.fillText(
        "Press [P] or [ESC] to resume, or [R] to restart the stage.",
        WIDTH / 2,
        cy + 194
      );

      this._drawButton(
        WIDTH / 2 - 205,
        cy + 278,
        195,
        46,
        "RESUME [P]",
        () => this._togglePause(),
        "#0d9488",
        "#ffffff",
        15
      );
      this._drawButton(
        WIDTH / 2 + 10,
        cy + 278,
        195,
        46,
        "RESTART [R]",
        () => this._loadLevel(this.levelIndex, "playing"),
        "#334155",
        "#f8fafc",
        15
      );
    }
  }

  _drawButton(x, y, w, h, label, onClick, bgColor, textColor, fontSize = 11) {
    const btn = { x, y, w, h, onClick };
    this.uiButtons.push(btn);

    const pt = this.mousePos;
    const hovered =
      pt.x >= x && pt.x <= x + w && pt.y >= y && pt.y <= y + h;

    ctx.save();
    ctx.fillStyle = bgColor;
    ctx.strokeStyle = hovered ? "#ffffff" : "rgba(255, 255, 255, 0.25)";
    ctx.lineWidth = hovered ? 2 : 1.2;
    this._roundRect(x, y, w, h, 8, true, true);

    ctx.fillStyle = textColor;
    ctx.font = `700 ${fontSize}px 'Segoe UI', sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(label, x + w / 2, y + h / 2 + 0.5);
    ctx.restore();
  }

  _roundRect(x, y, w, h, r, fill, stroke) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
    if (fill) ctx.fill();
    if (stroke) ctx.stroke();
  }
}

  window.myceliumGame = new MyceliumBellowsGame();
})();
